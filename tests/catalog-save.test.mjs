import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
let Client,saveProduct,saveCatalogChange,confirmCatalogProposal;
try {
  ({Client}=await vite.ssrLoadModule('/src/services/client.ts'));
  ({saveProduct,saveCatalogChange,confirmCatalogProposal}=await vite.ssrLoadModule('/src/services/catalog-save.ts'));
} finally {await vite.close();}
const context={store_id:'store',device_id:'terminal',user_id:'admin',authorization_origin:'online',expires_at:'2099-01-01',permissions:['catalog.write','users.manage','recovery.manage']};
function fixture(){
  const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const state={calls:[],saved:[],remote:new Map(),offline:false,loseResponse:false,loseSaveResponse:false,replicaStuck:false,proposal:undefined,confirmed:false,customerMinimal:false,proposalStatus:'pending'};
  const bridge={
    'products.proposeCreate':async body=>save(body,0),
    'products.proposeUpdate':async body=>save(body,body.input.expected_version),
    'customers.createMinimal':async body=>{state.customerMinimal=true;return save(body,0,'customers');},
    'customers.proposeUpdate':async body=>save(body,body.input.expected_version,'customers'),
    'categories.proposeUpdate':async body=>save(body,body.input.expected_version,'categories'),
    'settings.change':async body=>save(body,body.input.expected_version,'settings'),
    'sync.requestRetry':async()=>{state.calls.push('sync');if(state.offline)throw Error('unavailable');if((state.remote.size||state.customerMinimal)&&!state.replicaStuck)state.confirmed=true;return {};},
    'sync.getStatus':async()=>({phase:'idle',retry_requested_at:'2026-11-26T12:00:00.000Z',last_contact_at:'2026-11-26T12:00:00.000Z'}),
    'sync.submitResolution':async body=>{state.calls.push('confirm');const previous=state.remote.get(body.intention_id);if(previous)assert.deepEqual(body,previous);else state.remote.set(body.intention_id,structuredClone(body));if(state.loseResponse){state.loseResponse=false;throw Error('response lost');}return {id:body.intention_id};},
    'catalog.getPending':async()=>({items:state.confirmed?[]:[state.proposal]}),
    'catalog.get':async()=>({id:state.proposal.entity_id,version:state.proposal.base_version+1,...(state.proposal.entity_type==='customers'?{confirmation_state:state.confirmed?'confirmed':'local_pending'}:{})}),
    'settings.get':async()=>({store:{id:state.proposal.entity_id,version:state.proposal.base_version+1,stock_policy:state.proposal.proposal.stock_policy}}),
  };
  function save(body,base,kind='products'){state.calls.push('save');const previous=state.saved.find(item=>item.intention_id===body.intention_id);if(previous){assert.deepEqual(body,previous);return state.proposal;}state.saved.push(structuredClone(body));state.proposal={intention_id:body.intention_id,entity_id:body.id??'new-product',entity_type:kind,base_version:base,status:state.proposalStatus,base:null,proposal:{...body.input,id:body.id??'new-product'}};if(state.loseSaveResponse){state.loseSaveResponse=false;throw Error('save response lost');}return state.proposal;}
  const native=Object.fromEntries(Object.entries(bridge).map(([key,fn])=>[key,async body=>({data:await fn(body),meta:{request_id:'test'}})]));
  const client=new Client({native,storage});client.context={...context};
  return {state,client,native,storage};
}
const input={name:'Água',internal_code:'AGUA',price_cents:1000,unit:'unit',active:true};
test('administrador online salva, confirma e recebe o produto no terminal numa ação',async()=>{
  const {client,state}=fixture();const message=await saveProduct(client,{input},'catalog:products:new');
  assert.match(message,/Já está disponível para venda/);assert.deepEqual(state.calls,['save','sync','confirm','sync']);
  assert.equal(state.saved.length,1);assert.equal(state.remote.size,1);assert.equal(client.pending().length,0);assert.equal(state.confirmed,true);
});
test('edição preserva ID e versão e só anuncia sucesso depois de atualizar a réplica',async()=>{
  const {client,state}=fixture();await saveProduct(client,{id:'existing-product',input:{...input,expected_version:4}},'catalog:products:existing-product');
  assert.equal(state.saved[0].id,'existing-product');assert.equal(state.saved[0].input.expected_version,4);assert.equal(state.proposal.base_version,4);assert.equal(state.confirmed,true);
});
test('queda de conexão após a gravação local mantém proposta e não anuncia disponibilidade',async()=>{
  const {client,state}=fixture();state.offline=true;
  const message=await saveProduct(client,{input},'catalog:products:new');
  assert.match(message,/Produto salvo neste terminal/);assert.match(message,/ainda não foi concluída/);assert.doesNotMatch(message,/Já está disponível/);
  assert.equal(state.saved.length,1);assert.equal(state.remote.size,0);assert.equal(state.proposal.status,'pending');
});
test('resposta perdida preserva confirmação original e a revisão retoma o mesmo ID/conteúdo',async()=>{
  const {client,state,native,storage}=fixture();state.loseResponse=true;
  assert.match(await saveProduct(client,{input},'catalog:products:new'),/ainda não foi concluída/);
  const pending=structuredClone(client.pending()[0]);assert.equal(pending.type,'sync.submitResolution');
  const restarted=new Client({native,storage});restarted.context={...context};
  await confirmCatalogProposal(restarted,state.proposal,'Outro texto que não deve substituir a tentativa original','new-resolution-id');
  assert.equal(state.remote.size,1);assert.deepEqual([...state.remote.values()][0],pending.body);assert.equal(state.saved.length,1);assert.equal(restarted.pending().length,0);
});
test('publicação remota sem réplica atualizada continua pendente no terminal',async()=>{
  const {client,state}=fixture();state.replicaStuck=true;
  assert.doesNotMatch(await saveProduct(client,{input},'catalog:products:new'),/Já está disponível/);assert.equal(state.remote.size,1);assert.equal(state.confirmed,false);
});
test('usuário sem revisão administrativa, offline ou expirado mantém o fluxo de proposta',async()=>{
  for(const change of [{permissions:['catalog.write']},{authorization_origin:'offline'},{expires_at:'2000-01-01'}]){
    const {client,state}=fixture();client.context={...context,...change};
    assert.match(await saveProduct(client,{input},'catalog:products:new'),/confirmação de um administrador conectado/);assert.deepEqual(state.calls,['save']);
  }
});
test('produto inativo é confirmado sem anunciar disponibilidade para venda',async()=>{
  const {client}=fixture();const message=await saveProduct(client,{input:{...input,active:false}},'catalog:products:new');
  assert.match(message,/confirmado como inativo/);assert.doesNotMatch(message,/disponível para venda/);
});
test('web grava diretamente com idempotência e sem comandos exclusivos do terminal',async()=>{
  const requests=[];const client=new Client({storage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetcher:async(url,options)=>{
    requests.push({url,options});return new Response(JSON.stringify({data:{id:'web-product'},meta:{request_id:'test'}}));
  }});client.context=context;
  assert.equal(await saveProduct(client,{input},'catalog:products:new'),'Cadastro salvo.');assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/v1/products');assert.ok(requests[0].options.headers['idempotency-key']);
});

test('cliente novo é confirmado pelo envio normal, sem uma resolução administrativa duplicada',async()=>{
  const {client,state}=fixture();const message=await saveCatalogChange(client,'customers',{input:{name:'Ana'}},'catalog:customers:new');
  assert.match(message,/Cliente salvo e confirmado/);assert.equal(state.proposal.entity_type,'customers');assert.ok(state.saved[0].id);assert.deepEqual(state.calls,['save','sync']);assert.equal(state.remote.size,0);assert.equal(state.confirmed,true);
});
test('cliente editado e categoria editada ficam confirmados na mesma ação',async()=>{
  for(const kind of ['customers','categories']){
    const {client,state}=fixture();const message=await saveCatalogChange(client,kind,{id:'entity',input:{name:'Atualizado',expected_version:2}},'edit:'+kind);
    assert.match(message,/confirmad/);assert.equal(state.proposal.base_version,2);assert.equal(state.proposal.entity_type,kind);assert.deepEqual(state.calls,['save','sync','confirm','sync']);
  }
});
test('política de estoque é confirmada e conferida por settings.get',async()=>{
  const {client,state}=fixture();client.context.permissions=[...context.permissions,'settings.manage'];
  const message=await saveCatalogChange(client,'settings',{input:{stock_policy:'require_stock',strict_scope:'local_terminal',expected_version:1}},'settings');
  assert.match(message,/Configuração salva e confirmada/);assert.equal(state.proposal.entity_type,'settings');assert.equal(state.confirmed,true);assert.equal(state.remote.size,1);
});
test('sem settings.manage não se confirma uma configuração automaticamente',async()=>{
  const {client,state}=fixture();assert.match(await saveCatalogChange(client,'settings',{input:{expected_version:1}},'settings'),/administrador conectado/);assert.deepEqual(state.calls,['save']);
});
test('resposta perdida ao criar cliente preserva UUID e intenção ao tentar novamente',async()=>{
  const {client,state}=fixture();state.loseSaveResponse=true;const body={input:{name:'Ana'}};
  await assert.rejects(saveCatalogChange(client,'customers',body,'catalog:customers:new'));const frozen=structuredClone(client.pending()[0]);
  assert.match(await saveCatalogChange(client,'customers',body,'catalog:customers:new'),/Cliente salvo e confirmado/);
  assert.equal(state.saved.length,1);assert.equal(state.proposal.entity_id,frozen.body.id);assert.equal(state.proposal.intention_id,frozen.body.intention_id);
});
test('conflitos reais e falhas de rede preservam as propostas dos outros cadastros',async()=>{
  for(const kind of ['customers','categories','settings']){
    const {client,state}=fixture();client.context.permissions=[...context.permissions,'settings.manage'];state.offline=true;
    assert.match(await saveCatalogChange(client,kind,{id:'entity',input:{expected_version:2}},'edit:'+kind),/ainda não foi concluída/);assert.equal(state.remote.size,0);assert.equal(state.saved.length,1);
  }
  const {client,state}=fixture();state.proposalStatus='conflict';assert.match(await saveProduct(client,{input},'catalog:products:new'),/como proposta/);assert.deepEqual(state.calls,['save']);
});
