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
    'categories.proposeCreate':async body=>save(body,0,'categories'),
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

test('D37 grava produto local sem aguardar ou anunciar confirmação remota',async()=>{
  const {client,state}=fixture();
  assert.equal(await saveProduct(client,{input},'catalog:products:new'),'Produto salvo neste terminal.');
  assert.deepEqual(state.calls,['save']);assert.equal(state.saved.length,1);assert.equal(state.remote.size,0);assert.equal(state.confirmed,false);assert.equal(client.pending().length,0);
});

test('D37 edição mantém ID, versão esperada, unidade, categoria e códigos de barras',async()=>{
  const {client,state}=fixture();
  await saveProduct(client,{id:'existing-product',input:{...input,expected_version:4,unit:'kg',category_id:'category',barcodes:['000123','000456']}},'catalog:products:existing-product');
  assert.equal(state.saved[0].id,'existing-product');assert.equal(state.saved[0].input.expected_version,4);assert.equal(state.saved[0].input.unit,'kg');assert.deepEqual(state.saved[0].input.barcodes,['000123','000456']);assert.equal(state.saved[0].input.category_id,'category');assert.deepEqual(state.calls,['save']);
});

test('D37 indisponibilidade remota não bloqueia o salvamento local nem executa resolução',async()=>{
  const {client,state}=fixture();state.offline=true;
  assert.equal(await saveProduct(client,{input},'new'),'Produto salvo neste terminal.');
  assert.deepEqual(state.calls,['save']);assert.equal(state.saved.length,1);assert.equal(state.remote.size,0);assert.equal(state.proposal.status,'pending');
});

test('revisão explícita de conflito com resposta perdida retoma o mesmo ID/conteúdo após recarga',async()=>{
  const {client,state,native,storage}=fixture();await saveProduct(client,{input},'new');state.loseResponse=true;
  await assert.rejects(confirmCatalogProposal(client,state.proposal,'Revisão explícita','original-resolution'));
  const frozen=structuredClone(client.pending()[0]);assert.equal(frozen.type,'sync.submitResolution');
  const restarted=new Client({native,storage});restarted.context={...context};
  await confirmCatalogProposal(restarted,state.proposal,'Outro motivo','different-id');
  assert.deepEqual([...state.remote.values()][0],frozen.body);assert.equal(state.remote.size,1);assert.equal(state.saved.length,1);assert.equal(restarted.pending().length,0);
});

test('revisão explícita não anuncia confirmação com réplica ainda pendente',async()=>{
  const {client,state}=fixture();await saveProduct(client,{input},'new');state.replicaStuck=true;
  await assert.rejects(confirmCatalogProposal(client,state.proposal,'Revisão explícita'),error=>error.code==='CATALOG_CONFIRMATION_PENDING');
  assert.equal(state.confirmed,false);assert.equal(state.remote.size,1);assert.equal(state.proposal.status,'pending');
});

test('D37 salvamento local não inicia revisão administrativa por origem da sessão',async()=>{
  for(const change of [{permissions:['catalog.write']},{authorization_origin:'offline'},{expires_at:'2000-01-01'}]){
    const {client,state}=fixture();client.context={...context,...change};
    if (change.expires_at) {
      await assert.rejects(saveProduct(client,{input},'new'),error=>error.code==='AUTHENTICATION_REQUIRED');
      assert.deepEqual(state.calls,[]);
      continue;
    }
    // Permission checks remain the service's responsibility; expiry also gates the client.
    assert.equal(await saveProduct(client,{input},'new'),'Produto salvo neste terminal.');assert.deepEqual(state.calls,['save']);
  }
});

test('produto inativo preserva estado sem anunciar disponibilidade para venda',async()=>{
  const {client,state}=fixture();const message=await saveProduct(client,{input:{...input,active:false}},'new');
  assert.equal(state.saved[0].input.active,false);assert.doesNotMatch(message,/disponível|confirmad/);assert.deepEqual(state.calls,['save']);
});

test('web mantém gravação direta com idempotência e sem comando exclusivo do terminal',async()=>{
  const requests=[];const client=new Client({storage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetcher:async(url,options)=>{
    requests.push({url,options});return new Response(JSON.stringify({data:{id:'web-product'},meta:{request_id:'test'}}));
  }});client.context=context;
  assert.equal(await saveProduct(client,{input},'new'),'Cadastro salvo.');assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/v1/products');assert.ok(requests[0].options.headers['idempotency-key']);
});

test('cliente mínimo usa UUID próprio sem resolver nem reenviar sincronamente',async()=>{
  const {client,state}=fixture();assert.equal(await saveCatalogChange(client,'customers',{input:{name:'Ana'}},'new'),'Cliente salvo neste terminal.');
  assert.ok(state.saved[0].id);assert.equal(state.proposal.entity_type,'customers');assert.equal(state.customerMinimal,true);assert.deepEqual(state.calls,['save']);assert.equal(state.remote.size,0);
});

test('edições de cliente e categoria preservam versão e salvam somente localmente',async()=>{
  for(const kind of ['customers','categories']){
    const {client,state}=fixture();await saveCatalogChange(client,kind,{id:'entity',input:{name:'Atualizado',expected_version:2}},'edit:'+kind);
    assert.equal(state.saved[0].id,'entity');assert.equal(state.proposal.base_version,2);assert.equal(state.proposal.entity_type,kind);assert.deepEqual(state.calls,['save']);
  }
});

test('política de estoque mantém versão e escopo local sem confirmação síncrona',async()=>{
  const {client,state}=fixture();const change={stock_policy:'require_stock',strict_scope:'local_terminal',expected_version:1};
  assert.equal(await saveCatalogChange(client,'settings',{input:change},'settings'),'Solicitação de configuração registrada neste terminal. Ela ainda precisa de envio e confirmação; a política vigente foi mantida. Acompanhe em Envios e suporte.');
  assert.deepEqual(state.saved[0].input,change);assert.deepEqual(state.calls,['save']);assert.equal(state.remote.size,0);
});

test('política web só anuncia aplicação quando o retorno contém a configuração efetiva',async()=>{
  const calls=[];
  const client=new Client({storage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetcher:async(url,options)=>{
    calls.push({url,options});return new Response(JSON.stringify({data:{id:'store',version:2,stock_policy:'require_stock',strict_scope:'local_terminal',images_enabled:false},meta:{request_id:'web-settings'}}));
  }});client.context=context;
  const message=await saveCatalogChange(client,'settings',{input:{expected_version:1,stock_policy:'require_stock',strict_scope:'local_terminal'}},'settings');
  assert.match(message,/Política de estoque aplicada na loja/);assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/v1/settings');assert.equal(calls[0].options.method,'PATCH');
});

test('categoria local salva offline com intenção estável após resposta perdida',async()=>{
  const {client,state}=fixture();state.offline=true;state.loseSaveResponse=true;
  await assert.rejects(saveCatalogChange(client,'categories',{input:{name:'Nova'}},'new'));
  const frozen=structuredClone(client.pending()[0]);
  assert.equal(await saveCatalogChange(client,'categories',{input:{name:'Nova'}},'new'),'Categoria salva neste terminal.');
  assert.equal(state.saved.length,1);assert.equal(state.saved[0].intention_id,frozen.body.intention_id);assert.equal(client.pending().length,0);
});

test('cliente com resposta perdida mantém UUID e intenção na nova tentativa',async()=>{
  const {client,state}=fixture();state.loseSaveResponse=true;const body={input:{name:'Ana'}};
  await assert.rejects(saveCatalogChange(client,'customers',body,'new'));const frozen=structuredClone(client.pending()[0]);
  assert.equal(await saveCatalogChange(client,'customers',body,'new'),'Cliente salvo neste terminal.');
  assert.equal(state.saved.length,1);assert.equal(state.proposal.entity_id,frozen.body.id);assert.equal(state.proposal.intention_id,frozen.body.intention_id);assert.equal(client.pending().length,0);
});

test('proposta em conflito é preservada sem autoaceite ao salvar',async()=>{
  const {client,state}=fixture();state.proposalStatus='conflict';await saveProduct(client,{input},'new');
  assert.equal(state.proposal.status,'conflict');assert.equal(state.remote.size,0);assert.deepEqual(state.calls,['save']);
});
