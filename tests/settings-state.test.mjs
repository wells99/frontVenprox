import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
let state,StockPolicyStatus;
try{state=await vite.ssrLoadModule('/src/services/settings-state.ts');({StockPolicyStatus}=await vite.ssrLoadModule('/src/connected/StockPolicyStatus.tsx'));}finally{await vite.close();}
const status={pending:0,acknowledged:28,conflicts:0,phase:'idle',last_code:null};
const request={intention_id:'proposal',base_version:1,requested_policy:'require_stock',state:'awaiting_confirmation',delivery_state:'acknowledged',device_seq:'19',code:null,resolution_id:null};

test('mensagem de salvamento distingue proposta, conflito, aplicação real e retorno incompleto',()=>{
  const proposal={intention_id:'original',entity_type:'settings',status:'pending',proposal:{stock_policy:'require_stock'}};
  assert.match(state.settingsSaveMessage(proposal),/solicitação.*|Solicitação/);
  assert.match(state.settingsSaveMessage(proposal),/política vigente foi mantida/);
  assert.match(state.settingsSaveMessage({...proposal,status:'conflict'}),/com conflito/);
  assert.match(state.settingsSaveMessage({id:'store',version:2,stock_policy:'require_stock'}),/aplicada na loja/);
  assert.match(state.settingsSaveMessage({id:'store'}),/ainda não foi comprovada/);
});

test('zero na fila e last_code vazio não ocultam conflito da sequência 19',()=>{
  const conflict={operation_id:'proposal',device_seq:'19',event_type:'settings.proposal.v1',state:'conflict',code:'CATALOG_VERSION_CONFLICT'};
  assert.equal(state.knownImpediments(status,[conflict],[{...request,state:'conflict'}]),1);
  const summary=state.syncSummary(status,[conflict]);assert.match(summary,/1 impedimento/);assert.match(summary,/não significa que as propostas foram aplicadas/);
  assert.match(state.conflictExplanation(conflict.code,conflict.event_type),/avançou de versão/);
});

test('tentativa local de venda conta como impedimento mesmo com fila e conflitos remotos zerados',()=>{
 const local=[{body:{intention_id:'sale-pending'}}];assert.equal(state.knownImpediments(status,[],[],local),1);assert.match(state.syncSummary(status,[],[],local),/tentativa local sem confirmação/);assert.doesNotMatch(state.syncSummary(status,[],[],local),/Nenhum impedimento/);assert.match(state.syncCycleMessage(status,1),/Conferir resultado/);
 const conflict={operation_id:'sale-pending',code:'QA'};assert.equal(state.knownImpediments({...status,conflicts:1},[conflict],[],local),1);
});

test('recebimento de transporte sem desfecho continua aguardando confirmação',()=>{
  assert.match(state.syncSummary(status,[],[request]),/sem desfecho/);
  assert.doesNotMatch(state.syncCycleMessage(status),/Catálogo atualizado|configuração aplicada/i);
  assert.match(state.syncCycleMessage({...status,conflicts:1}),/continua aberto/);
  assert.match(state.syncCycleMessage({...status,conflicts:2}),/impedimentos continuam abertos/);
  assert.match(state.syncCycleMessage({...status,pending:3}),/3 operações/);
});

test('cartão distingue política vigente, solicitada e todos os desfechos com identificadores de suporte',()=>{
  for(const [phase,label]of Object.entries(state.requestLabels)){
    const settings={store:{stock_policy:'permissive',version:2},requests:{items:[{...request,state:phase,code:'CATALOG_VERSION_CONFLICT'}],has_more:false}};
    const html=renderToStaticMarkup(createElement(StockPolicyStatus,{settings,local:true}));
    assert.ok(html.includes(label));assert.ok(html.includes('Política vigente'));assert.ok(html.includes('Permissivo'));assert.ok(html.includes('Estrito'));assert.ok(html.includes('sequência 19'));assert.ok(html.includes('proposal'));
  }
});

test('metadados ausentes e histórico limitado são explícitos sem presumir confirmação',()=>{
  const settings={store:{stock_policy:'permissive',version:1}};
  assert.match(renderToStaticMarkup(createElement(StockPolicyStatus,{settings,local:true})),/não é possível presumir uma confirmação/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(StockPolicyStatus,{settings,local:false})),/Solicitações de alteração/);
  assert.match(renderToStaticMarkup(createElement(StockPolicyStatus,{settings:{...settings,requests:{items:[request],has_more:true}},local:true})),/100 solicitações/);
});
