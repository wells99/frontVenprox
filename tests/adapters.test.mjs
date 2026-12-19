import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createServer} from 'vite'
const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
let Client,ServiceError,periodForDays
try{({Client,ServiceError}=await vite.ssrLoadModule('/src/services/client.ts'));({periodForDays}=await vite.ssrLoadModule('/src/services/period.ts'))}finally{await vite.close()}
function storage(){const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),values}}
const context={store_id:'store',device_id:'terminal',user_id:'user',permissions:['sales.read','sales.create'],expires_at:'2027-01-01',authorization_origin:'online'}

test('venda recusada sem saldo libera a tentativa anterior; troca de produto e nova venda usam outra intenção',async()=>{
  const sent=[],client=new Client({storage:storage(),native:{'sales.complete':async body=>{
    sent.push(structuredClone(body));
    if(body.input.expected_draft_version===1)return {error:{code:'INSUFFICIENT_LOCAL_STOCK',retryable:false}};
    return {data:{completion:{sale:{id:body.input.sale_id}}},meta:{request_id:'stock-test'}};
  }}});client.context=context;
  const input={sale_id:'draft',expected_draft_version:1};
  await assert.rejects(client.mutate('sales.complete',{input},'sale-complete'),e=>e.code==='INSUFFICIENT_LOCAL_STOCK');
  assert.equal(client.pending().length,0);
  await client.mutate('sales.complete',{input:{...input,expected_draft_version:2}},'sale-complete');
  assert.notEqual(sent[0].intention_id,sent[1].intention_id);assert.equal(sent[1].input.expected_draft_version,2);
  // Also recover attempts persisted by the previous release.
  client.remember('intents',[{type:'sales.complete',body:sent[0],key:'sale-complete'}]);
  await assert.rejects(client.retry(client.pending()[0]),e=>e.code==='INSUFFICIENT_LOCAL_STOCK');assert.equal(client.pending().length,0);
});

test('venda com resposta incerta mantém corpo e intenção originais, inclusive erro de estoque retryable',async()=>{
  for(const mode of ['network','retryable','unrelated']){
    let fail=true;const sent=[],client=new Client({storage:storage(),native:{'sales.complete':async body=>{
      sent.push(structuredClone(body));if(fail){if(mode==='network')throw Error('lost');return {error:{code:mode==='retryable'?'INSUFFICIENT_LOCAL_STOCK':'VERSION_CONFLICT',retryable:mode==='retryable'}};}
      return {data:{completion:{sale:{id:'sale'}}},meta:{request_id:'stock-test'}};
    }}});client.context=context;
    await assert.rejects(client.mutate('sales.complete',{input:{sale_id:'sale'}},'sale-complete'));assert.equal(client.pending().length,1);
    const frozen=structuredClone(client.pending()[0]);fail=false;await client.retry(frozen);assert.deepEqual(sent[0],sent[1]);assert.equal(client.pending().length,0);
  }
});

test('mudança de política libera somente a rejeição definitiva, recupera tentativa legada e exige nova versão',async()=>{
  for(const type of ['sales.complete','sales.completeCredit']){
    const cache=storage(),sent=[];
    const bridge={[type]:async body=>{
      sent.push(structuredClone(body));
      if(body.input.expected_settings_version===1)return {error:{code:'SALE_POLICY_CHANGED',retryable:false}};
      return {data:{completion:{sale:{id:body.input.sale_id}}},meta:{request_id:'policy-test'}};
    }};
    const client=new Client({storage:cache,native:bridge});client.context=context;
    await assert.rejects(client.mutate(type,{input:{sale_id:'sale',expected_settings_version:1}},'sale-complete'),error=>error.code==='SALE_POLICY_CHANGED'&&/política de estoque mudou/.test(error.message));
    assert.equal(client.pending().length,0);
    client.remember('intents',[{type,key:'sale-complete',body:sent[0]}]);
    const restarted=new Client({storage:cache,native:bridge});restarted.context=context;await assert.rejects(restarted.retry(restarted.pending()[0]),error=>error.code==='SALE_POLICY_CHANGED');assert.equal(restarted.pending().length,0);
    await restarted.mutate(type,{input:{sale_id:'sale',expected_settings_version:2}},'sale-complete');assert.notEqual(sent[0].intention_id,sent[2].intention_id);assert.equal(sent[2].input.expected_settings_version,2);
  }
});
test('política sem resposta definitiva mantém ID, versão e pagamento originais',async()=>{
  const client=new Client({storage:storage(),native:{'sales.complete':async()=>({error:{code:'SALE_POLICY_CHANGED',retryable:true}})}});client.context=context;
  await assert.rejects(client.mutate('sales.complete',{input:{sale_id:'sale',expected_settings_version:1,payments:[{applied_cents:50}]}},'sale-complete'));const frozen=structuredClone(client.pending()[0]);
  await assert.rejects(client.mutate('sales.complete',{input:{sale_id:'sale',expected_settings_version:2,payments:[{applied_cents:50}]}},'sale-complete'),error=>error.code==='INTENTION_PENDING');assert.deepEqual(client.pending()[0],frozen);
});
test('item avulso recusado pela política estrita libera a tentativa para revisar os itens',async()=>{
 const client=new Client({storage:storage(),native:{'sales.complete':async()=>({error:{code:'PRODUCT_REQUIRED',retryable:false}})}});client.context=context;
 await assert.rejects(client.mutate('sales.complete',{input:{sale_id:'sale',expected_settings_version:2}},'sale-complete'),error=>/itens avulsos/.test(error.message));assert.equal(client.pending().length,0);
});

test('fiado: rejeição transacional permite corrigir, resposta incerta preserva intenção',async()=>{
  const cache=storage();let reject=true,lose=false;const received=new Map();
  const bridge={'credit.record':async body=>{if(reject)return {error:{code:'CREDIT_INSUFFICIENT_BALANCE',retryable:false}};received.set(body.intention_id,structuredClone(body));if(lose)throw Error('response lost');return {data:{entry:{id:body.intention_id},balance_cents:0,version:1},meta:{request_id:'test'}}}};
  const client=new Client({native:bridge,storage:cache});client.context=context;
  await assert.rejects(client.mutate('credit.record',{input:{amount_cents:200}},'credit'),e=>e.code==='CREDIT_INSUFFICIENT_BALANCE');assert.equal(client.pending().length,0);
  reject=false;lose=true;await assert.rejects(client.mutate('credit.record',{input:{amount_cents:100}},'credit'));
  const frozen=structuredClone(client.pending()[0]);assert.equal(client.pending().length,1);
  lose=false;await client.retry(frozen);assert.equal(client.pending().length,0);assert.equal(received.size,1);assert.deepEqual([...received.values()][0],frozen.body);
});
test('B14 adaptador preserva intenção e conteúdo após resposta perdida e recarga',async()=>{const cache=storage(),received=new Map();let lose=true;const bridge={'sales.complete':async(body)=>{const original=received.get(body.intention_id);if(original)assert.deepEqual(body,original);else received.set(body.intention_id,structuredClone(body));if(lose){lose=false;throw new Error('response lost')}return {data:{completion:{sale:{id:'sale',number:'CX01-000003'}}},meta:{request_id:'test'}}}};const a=new Client({native:bridge,storage:cache});a.context=context;await assert.rejects(a.mutate('sales.complete',{input:{sale_id:'sale',payments:[{id:'payment',applied_cents:100}]}},'sale-complete'),e=>e instanceof ServiceError&&e.retryable);assert.equal(a.pending().length,1);const frozen=structuredClone(a.pending()[0]);const restarted=new Client({native:bridge,storage:cache});restarted.context=context;assert.deepEqual(restarted.pending()[0],frozen);assert.equal((await restarted.retry(frozen)).completion.sale.id,'sale');assert.equal(received.size,1);assert.equal(restarted.pending().length,0);restarted.context={...context,user_id:'other'};assert.equal(restarted.pending().length,0);assert.equal([...cache.values.values()].some(v=>v.includes('password')||v.includes('cookie')),false)})
test('B14 web recusa mutação financeira e falha sem fallback para demonstração',async()=>{let calls=0;const client=new Client({storage:storage(),fetcher:async()=>{calls++;throw new Error('down')}});await assert.rejects(client.call('sales.complete',{input:{}}),e=>e.code==='LOCAL_OPERATION_ONLY');assert.equal(calls,0);await assert.rejects(client.call('query.sales',{query:{}}),e=>e.code==='SERVICE_UNAVAILABLE');assert.equal(calls,1)})
test('B14 adaptação HTTP usa cookies da origem, nonce CSRF e filtros codificados',async()=>{let requested;const client=new Client({storage:storage(),fetcher:async(url,options)=>{requested={url,options};return new Response(JSON.stringify({data:{items:[]},meta:{request_id:'test',scope:'server_received',next_cursor:'123'}}),{status:200})}});const result=await client.call('catalog.search',{entity_type:'products',query:{q:"D'Ávila; SELECT 1",after:'123',limit:50}});assert.equal(result.scope,'server_received');assert.equal(result.next_cursor,'123');assert.equal(requested.options.credentials,'same-origin');assert.ok(requested.url.includes('after=123'));assert.ok(requested.url.includes('q=D%27%C3%81vila%3B+SELECT+1'));await assert.rejects(client.call('sql',{query:'SELECT'}),e=>e.code==='LOCAL_OPERATION_ONLY')})
test('B14 erros usam código estável e contrato inválido não confirma intenção',async()=>{const client=new Client({native:{'sales.complete':async()=>({data:null,meta:{request_id:'test'}})},storage:storage()});client.context=context;await assert.rejects(client.mutate('sales.complete',{input:{}},'complete'),e=>e.code==='CONTRACT_INVALID');assert.equal(client.pending().length,1);const denied=new Client({native:{'query.sales':async()=>({error:{code:'PERMISSION_DENIED',message:'arbitrary private text',retryable:false}})},storage:storage()});await assert.rejects(denied.call('query.sales',{query:{}}),e=>e.message==='Seu usuário não tem permissão para esta ação.')})
test('B14 período por fuso converte dias civis para UTC inclusive nas mudanças de horário',()=>{const brazil=periodForDays('2026-11-25','2026-11-25','America/Sao_Paulo');assert.equal(brazil.from,'2026-11-25T03:00:00.000Z');assert.equal(brazil.to,'2026-11-26T03:00:00.000Z');const spring=periodForDays('2026-03-08','2026-03-08','America/New_York'),fall=periodForDays('2026-11-01','2026-11-01','America/New_York');assert.equal(Date.parse(spring.to)-Date.parse(spring.from),23*3600000);assert.equal(Date.parse(fall.to)-Date.parse(fall.from),25*3600000);assert.throws(()=>periodForDays('2026-02-30','2026-02-30','UTC'));assert.throws(()=>periodForDays('2026-11-26','2026-11-25','UTC'));assert.throws(()=>periodForDays('2026-11-25','2026-11-25','Mars/None'))})
test('B14 resposta sem confirmação financeira não reconhece intenção',async()=>{const client=new Client({native:{'sales.complete':async()=>({data:{ok:true},meta:{request_id:'test'}})},storage:storage()});client.context=context;await assert.rejects(client.mutate('sales.complete',{input:{}},'complete'),e=>e.code==='CONTRACT_INVALID');assert.equal(client.pending().length,1);await client.reconcileDraftFailure();assert.equal(client.pending().length,1)})
test('B14 rejeição de rascunho é reconciliada por versão e não apaga fato financeiro',async()=>{const client=new Client({native:{'sales.updateDraft':async()=>({error:{code:'PRODUCT_VERSION_CONFLICT',retryable:false}}),'sales.getDraft':async()=>({data:{draft:{id:'draft',version:1}},meta:{request_id:'test'}})},storage:storage()});client.context=context;await assert.rejects(client.mutate('sales.updateDraft',{sale_id:'draft',expected_version:1,input:{items:[]}},'draft-save'));assert.equal(client.pending().length,1);await client.reconcileDraftFailure();assert.equal(client.pending().length,0)})

test('B14 senha/credencial nunca entra na intenção persistida',async()=>{const cache=storage(),client=new Client({storage:cache});client.context=context;for(const body of [{password:'Laboratory-only-123!'},{input:{device_credential:'Laboratory-only-123!'}}])await assert.rejects(client.mutate('admin.createUser',body),e=>e.code==='SENSITIVE_INTENTION_REJECTED');assert.equal(client.pending().length,0);assert.equal(cache.values.size,0)})

test('entrada offline automática somente na indisponibilidade da identidade nativa; senha não é persistida',async()=>{
  const cache=storage(),calls=[],offline={...context,authorization_origin:'offline'};
  const client=new Client({storage:cache,native:{
    'auth.loginOnline':async()=>{calls.push('online');return {error:{code:'IDENTITY_SERVER_UNAVAILABLE',retryable:true}}},
    'auth.loginOffline':async body=>{calls.push('offline');assert.equal(body.password,'Unstored-password-123!');return {data:{context:offline,session_expires_at:'2026-11-29T20:00:00.000Z'},meta:{request_id:'test'}}},
    'device.getStatus':async()=>({data:{code:'CX01',offline_enabled:true,offline_expires_at:'2026-12-06T19:00:00.000Z'},meta:{request_id:'test'}}),
  }});
  assert.equal((await client.login('qa','Unstored-password-123!')).authorization_origin,'offline');
  assert.deepEqual(calls,['online','offline']);assert.equal(client.sessionExpiresAt,'2026-11-29T20:00:00.000Z');assert.equal(client.offlineExpiresAt,'2026-12-06T19:00:00.000Z');
  assert.equal([...cache.values.values()].some(value=>value.includes('Unstored-password')||value.includes('authorization')),false);
})

test('negações online, resposta inválida e falha de IPC não permitem entrada offline',async()=>{
  for(const code of ['INVALID_CREDENTIALS','PERMISSION_DENIED','REMOTE_AUTH_FAILED','REMOTE_CONTRACT_INVALID','SERVICE_UNAVAILABLE']){
    let offlineCalls=0;
    const client=new Client({storage:storage(),native:{'auth.loginOnline':async()=>({error:{code,retryable:false}}),'auth.loginOffline':async()=>{offlineCalls++;return {data:{context},meta:{request_id:'test'}}}}});
    await assert.rejects(client.login('qa','wrong'),error=>error.code===code);assert.equal(offlineCalls,0);assert.equal(client.context,null);
  }
  let calls=0;const web=new Client({storage:storage(),fetcher:async()=>{calls++;throw new Error('down')}});
  await assert.rejects(web.login('qa','password'),error=>error.code==='SERVICE_UNAVAILABLE');assert.equal(calls,1);
})

test('cadastro rejeitado por código duplicado preserva campos e permite nova intenção corrigida; rede incerta preserva a original',async()=>{let reject=true,uncertain=false;const sent=[],client=new Client({native:{'products.proposeCreate':async body=>{sent.push(structuredClone(body));if(uncertain)throw new Error('lost');if(reject)return {error:{code:'PRODUCT_CODE_IN_USE',retryable:false}};return {data:{intention_id:body.intention_id},meta:{request_id:'test'}}}},storage:storage()});client.context=context;await assert.rejects(client.mutate('products.proposeCreate',{input:{internal_code:'USED'}},'catalog:products:new'),e=>e.code==='PRODUCT_CODE_IN_USE');assert.equal(client.pending().length,0);reject=false;await client.mutate('products.proposeCreate',{input:{internal_code:'NEW'}},'catalog:products:new');assert.notEqual(sent[0].intention_id,sent[1].intention_id);uncertain=true;await assert.rejects(client.mutate('products.proposeCreate',{input:{internal_code:'UNCERTAIN'}},'catalog:products:new'));assert.equal(client.pending().length,1);const saved=structuredClone(client.pending()[0]);await assert.rejects(client.mutate('products.proposeCreate',{input:{internal_code:'CHANGED'}},'catalog:products:new'),e=>e.code==='INTENTION_PENDING');assert.deepEqual(client.pending()[0],saved)})

test('intenção em voo fica durável sem deslocar o checkout; falha incerta torna visível a mesma tentativa',async()=>{let release;const client=new Client({native:{'sales.complete':()=>new Promise((_,reject)=>{release=()=>reject(new Error('lost'))})},storage:storage()});client.context=context;const attempt=client.mutate('sales.complete',{input:{}},'sale-complete');assert.equal(client.pending().length,1);assert.equal(client.visiblePending().length,0);release();await assert.rejects(attempt);assert.equal(client.visiblePending().length,1);assert.deepEqual(client.visiblePending(),client.pending())})


test('gestão central envia o ID da loja da URL em cada chamada autenticada',async()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'location'),id='7eeb4ead-7746-4d76-846f-77cda1ca4d18';let requested;
  Object.defineProperty(globalThis,'location',{configurable:true,value:{pathname:'/loja/'+id}});
  try{const client=new Client({storage:storage(),fetcher:async(url,options)=>{requested={url,options};return new Response(JSON.stringify({data:{items:[]},meta:{request_id:'test'}}),{status:200})}});await client.call('catalog.search',{entity_type:'products',query:{}});assert.equal(requested.options.headers['x-venprox-store-id'],id);}
  finally{if(descriptor)Object.defineProperty(globalThis,'location',descriptor);else delete globalThis.location;}
});
