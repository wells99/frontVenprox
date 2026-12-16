import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
let Client,watchTerminalSession;
try{({Client}=await vite.ssrLoadModule('/src/services/client.ts'));({watchTerminalSession}=await vite.ssrLoadModule('/src/services/session-expiry.ts'));}finally{await vite.close();}
function fixture({offline=false,grantHours=168,sessionHours=24}={}){
  let now=Date.parse('2026-12-12T12:00:00Z'),sent=0,expiry;
  const start=now,values=new Map(),surface=new EventTarget(),documentSurface=new EventTarget();
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const context={store_id:'store',device_id:'terminal',user_id:'operator',permissions:['sales.create'],authorization_origin:offline?'offline':'online',expires_at:new Date(start+(offline?grantHours:sessionHours)*3600000).toISOString()};
  const received=new Map();let lose=true;
  const native={
    'sales.complete':async body=>{sent++;received.set(body.intention_id,body);if(lose)throw Error('Resposta perdida');return {data:{completion:{sale:{id:'sale'}}},meta:{request_id:'test'}};},
    'query.sales':async()=>{sent++;return {data:{items:[]},meta:{request_id:'test'}};},
    'auth.loginOnline':async()=>({data:{context,session_expires_at:new Date(now+sessionHours*3600000).toISOString()},meta:{request_id:'test'}}),
    'device.getStatus':async()=>({data:{code:'CX01'},meta:{request_id:'test'}}),
  };
  const client=new Client({native,storage,clock:()=>now});client.context=context;client.sessionExpiresAt=new Date(start+Math.min(sessionHours,offline?grantHours:sessionHours)*3600000).toISOString();
  client.setAuthenticationHandler(error=>{expiry=error.code;});
  const timers=new Map();let sequence=0;
  const stop=watchTerminalSession(client,{windowTarget:surface,documentTarget:documentSurface,now:()=>now,setTimer:(fn,delay)=>{const id=++sequence;timers.set(id,{fn,at:now+delay});return id;},clearTimer:id=>timers.delete(id)});
  return {client,context,start,surface,documentSurface,values,timers,stop,received,setTime:value=>{now=value;},tick:()=>{for(const [id,t]of [...timers])if(t.at<=now){timers.delete(id);t.fn();}},expiry:()=>expiry,sent:()=>sent,allowResponse:()=>{lose=false;}};
}

test('tela parada vence exatamente em 24 horas; atividade e consultas não renovam o prazo',async()=>{
  const f=fixture();try{
    const deadline=f.client.sessionExpiresAt;
    f.setTime(f.start+86400000-1);f.tick();
    f.surface.dispatchEvent(new Event('pointerdown'));await f.client.call('query.sales');
    assert.ok(f.client.context);assert.equal(f.client.sessionExpiresAt,deadline);
    f.setTime(f.start+86400000);f.tick();
    assert.equal(f.client.context,null);assert.equal(f.expiry(),'SESSION_EXPIRED');
    const sent=f.sent();await assert.rejects(f.client.call('query.sales'),e=>e.code==='AUTHENTICATION_REQUIRED');assert.equal(f.sent(),sent);
    f.setTime(f.start+86400001);assert.equal(f.client.expireSession(),false);
  }finally{f.stop();}
});

test('retorno de suspensão verifica foco, visibilidade e ação antes de chamar o serviço',async()=>{
  for(const event of ['focus','pageshow','pointerdown','keydown','click','visibilitychange']){
    const f=fixture();try{
      f.setTime(f.start+86400001);
      const action=new Event(event,{cancelable:true});
      (event==='visibilitychange'?f.documentSurface:f.surface).dispatchEvent(action);
      assert.equal(f.expiry(),'SESSION_EXPIRED');assert.equal(action.defaultPrevented,true);
      await assert.rejects(f.client.call('query.sales'),e=>e.code==='AUTHENTICATION_REQUIRED');assert.equal(f.sent(),0);
    }finally{f.stop();}
  }
});

test('expiração preserva rascunho e a intenção original sem repetir uma venda após novo login',async()=>{
  const f=fixture();try{
    f.client.remember('draft-ui',{id:'draft',lines:[{description:'Produto',quantity_milli:1000}]});
    await assert.rejects(f.client.mutate('sales.complete',{input:{sale_id:'draft'}},'sale-complete'));
    const pending=structuredClone(f.client.pending()[0]),saved=new Map(f.values);
    f.setTime(f.start+86400000);f.tick();assert.deepEqual(f.values,saved);
    f.setTime(f.start);await f.client.login('operator','Test-only-password');
    assert.equal(f.client.remember('draft-ui').id,'draft');assert.deepEqual(f.client.pending()[0],pending);
    f.allowResponse();await f.client.retry(pending);
    assert.equal(f.received.size,1);assert.equal(f.client.pending().length,0);
  }finally{f.stop();}
});

test('autorização offline menor e duração explícita menor exibem motivos distintos',()=>{
  const grant=fixture({offline:true,grantHours:2});try{grant.setTime(grant.start+7200000);grant.tick();assert.equal(grant.expiry(),'OFFLINE_AUTHORIZATION_EXPIRED');}finally{grant.stop();}
  const session=fixture({offline:true,sessionHours:1});try{session.setTime(session.start+3600000);session.tick();assert.equal(session.expiry(),'SESSION_EXPIRED');}finally{session.stop();}
});

test('mudança de relógio é reavaliada antes de mutação; encerrar observação remove timers e listeners',async()=>{
  const f=fixture();f.stop();assert.equal(f.timers.size,0);
  f.setTime(f.start+86400000);f.surface.dispatchEvent(new Event('focus'));assert.ok(f.client.context);
  await assert.rejects(f.client.mutate('sales.complete',{input:{}},'sale-complete'),e=>e.code==='AUTHENTICATION_REQUIRED');
  assert.equal(f.sent(),0);assert.equal(f.expiry(),'SESSION_EXPIRED');
});

test('observação e bloqueio de prazo local não alteram a gestão web',async()=>{
  const client=new Client({storage:{getItem:()=>null},fetcher:async()=>new Response(JSON.stringify({data:{items:[]},meta:{request_id:'web'}}))});
  client.context={expires_at:'2000-01-01T00:00:00Z'};client.sessionExpiresAt=client.context.expires_at;
  assert.equal(client.expireSession(),false);
  const stop=watchTerminalSession(client);await client.call('catalog.search',{entity_type:'products',query:{}});stop();assert.ok(client.context);
});
