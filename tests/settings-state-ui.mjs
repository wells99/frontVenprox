// Connected UI with a synthetic native bridge. No production store is opened.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {preview} from 'vite';
const require=createRequire(new URL('../../backVenprox/package.json',import.meta.url));
const {chromium}=require('playwright-core');
const evidence=resolve(process.env.VENPROX_PART5_EVIDENCE??process.env.VENPROX_PART3_EVIDENCE??'../artifacts/parte-05');
await mkdir(evidence,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}});
const address=server.httpServer.address();assert.ok(address&&typeof address==='object');
let browser;
try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const first='11111111-1111-4111-8111-111111111111',second='22222222-2222-4222-8222-222222222222';
    const request={intention_id:second,base_version:1,requested_policy:'require_stock',state:'awaiting_send',delivery_state:'pending',device_seq:'19',code:null,resolution_id:null};
    const context={store_id:'qa-store',device_id:'qa-terminal',user_id:'qa-admin',permissions:['catalog.read','catalog.write','settings.manage','recovery.manage','users.manage'],authorization_origin:'online',expires_at:'2099-01-01T00:00:00Z'};
    window.__settingsQA={first,second,context,store:{id:'qa-store',version:1,stock_policy:'permissive',strict_scope:'local_terminal',images_enabled:false},requests:[request],decisions:[],pending:1,conflicts:[],writes:[],reads:[],fail:false};
    window.venprox=new Proxy({},{get:(_target,type)=>async body=>{
      const q=window.__settingsQA;
      const readonly=['auth.getContext','auth.getRemembered','auth.warmup','device.getStatus','settings.get','sync.getStatus','sync.listConflicts','catalog.getPending','reminders.list'];
      if(readonly.includes(type))q.reads.push(type);else q.writes.push({type,body});
      if(q.fail&&type==='settings.get')return {error:{code:'SERVICE_UNAVAILABLE',retryable:true}};
      if(type==='sales.complete')return {error:{code:'SALE_POLICY_CHANGED',retryable:false}};
      let data={};
      if(type==='auth.getContext')data={context:q.context,session_expires_at:q.context.expires_at};
      if(type==='auth.getRemembered')data={remember:false};
      if(type==='device.getStatus')data={paired:true,code:'CX-QA',offline_enabled:false};
      if(type==='settings.get')data={store:q.store,terminal:{version:1,session_hours:24,automatic_printing:false},requests:{items:q.requests,has_more:false}};
      if(type==='sync.getStatus')data={pending:q.pending,acknowledged:28,conflicts:q.conflicts.length,phase:'idle',last_code:null,download_cursor:'63',last_contact_at:'2026-12-12T12:00:00.000Z',last_receipt_at:'2026-12-12T12:00:00.000Z',retry_requested_at:'2026-12-12T12:00:00.000Z',automatic_sync_enabled:true};
      if(type==='sync.listConflicts')data={items:q.conflicts};
      if(type==='catalog.getPending')data={items:q.requests.filter(r=>!['confirmed','rejected'].includes(r.state)).map(r=>({intention_id:r.intention_id,entity_id:'qa-store',entity_type:'settings',base_version:r.base_version,status:r.state==='conflict'?'conflict':'pending',proposal:{stock_policy:r.requested_policy},base:null}))};
      if(type==='reminders.list')data={rules:[],occurrences:[]};
      if(type==='catalog.search')data={items:[],next_cursor:null,scope:'local_terminal'};
      if(type==='sync.submitResolution'){
        q.decisions.push(structuredClone(body));data={id:body.intention_id};
      }
      if(type==='sync.requestRetry'){
        while(q.holdSync)await new Promise(resolve=>setTimeout(resolve,25));
        for(const decision of q.decisions){const r=q.requests.find(r=>r.intention_id===decision.operation_id);if(r&&!r.resolution_id){r.state=decision.action==='reject_proposal'?'rejected':'confirmed';r.resolution_id=decision.intention_id;r.code=null;r.delivery_state='acknowledged';if(r.state==='confirmed'){q.store.stock_policy=decision.patch?.stock_policy??r.requested_policy;q.store.version++;}q.conflicts=q.conflicts.filter(c=>c.operation_id!==r.intention_id);q.pending=0;}}
      }
      if(type==='settings.change'){
        const proposal={intention_id:body.intention_id,entity_id:'qa-store',entity_type:'settings',base_version:body.input.expected_version,status:'pending',proposal:{stock_policy:body.input.stock_policy},base:q.store};
        q.requests.unshift({...request,state:"awaiting_send",resolution_id:null,delivery_state:"pending",intention_id:body.intention_id,requested_policy:body.input.stock_policy,base_version:body.input.expected_version});data=proposal;
      }
      return {data:structuredClone(data),meta:{request_id:'qa'}};
    }});
  });
  await page.goto(`http://127.0.0.1:${address.port}/#/configuracoes/estoque`);
  await page.getByText('Aguardando envio',{exact:true}).waitFor();
  assert.ok((await page.locator('.stock-policy-status').innerText()).includes('Permissivo'));
  assert.ok((await page.locator('.settings-request').innerText()).includes('Estrito'));
  assert.equal(await page.evaluate(()=>window.__settingsQA.writes.length),0);
  await page.evaluate(()=>{const q=window.__settingsQA;q.requests[0].state='awaiting_confirmation';q.requests[0].delivery_state='acknowledged';q.pending=0;});
  await page.getByRole('button',{name:'Atualizar consulta',exact:true}).click();
  await page.getByText('Aguardando confirmação',{exact:true}).waitFor();
  await page.evaluate(()=>{
    const q=window.__settingsQA;q.store.stock_policy='require_stock';q.store.version=2;
    q.requests[0].state='conflict';q.requests[0].code='CATALOG_VERSION_CONFLICT';
    q.requests.push({...q.requests[0],intention_id:q.first,state:'confirmed',code:null,device_seq:'17',resolution_id:'33333333-3333-4333-8333-333333333333'});
    q.conflicts=[{operation_id:q.second,device_seq:'19',event_type:'settings.proposal.v1',state:'conflict',code:'CATALOG_VERSION_CONFLICT'}];
  });
  await page.getByRole('button',{name:'Atualizar consulta',exact:true}).click();
  await page.getByText('Confirmada',{exact:true}).waitFor();await page.getByText('Em conflito',{exact:true}).waitFor();
  await page.screenshot({path:join(evidence,'politica-vigente-e-solicitada.png')});
  await page.getByRole('link',{name:'Acompanhar em Envios e suporte',exact:true}).click();
  await page.getByRole('heading',{name:'Envios e suporte',exact:true}).waitFor();
  await page.getByText(/Há 1 impedimento aberto/).waitFor();
  assert.equal(await page.locator('dl.real-details > div').filter({has:page.getByText('Aguardando envio',{exact:true})}).locator('dd').innerText(),'0');
  assert.equal(await page.locator('dl.real-details > div').filter({has:page.getByText('Impedimentos',{exact:true})}).locator('dd').innerText(),'1');
  assert.equal(await page.getByText('sem impedimento informado',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Revisar original',exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>window.__settingsQA.writes.length),0);
  await page.screenshot({path:join(evidence,'zero-envios-um-conflito.png')});
  await page.evaluate(()=>{window.__settingsQA.fail=true;});
  await page.getByRole('button',{name:'Atualizar',exact:true}).click();
  await page.getByText(/os impedimentos conhecidos permanecem visíveis/).waitFor();
  await page.getByText('Em conflito',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__settingsQA.writes.length),0);
  await page.evaluate(()=>{window.__settingsQA.fail=false;});
  await page.getByRole('button',{name:'Atualizar',exact:true}).click();
  await page.getByRole('button',{name:'Enviar e atualizar agora',exact:true}).click();
  await page.getByText(/Contato com o servidor concluído; 1 impedimento/).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__settingsQA.writes.map(w=>w.type)),['sync.requestRetry']);
  await page.getByRole('link',{name:'Revisar original',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Alterar política de estoque',exact:true}).isDisabled(),true);
  const review=page.getByRole('dialog');
  await review.getByRole('heading',{name:'Revisar proposta de estoque',exact:true}).waitFor();
  assert.match(await review.locator('table').innerText(),/versão 2/);
  assert.equal(await review.getByLabel('Nome',{exact:true}).count(),0);assert.equal(await review.getByLabel('Preço',{exact:true}).count(),0);
  await review.getByLabel('Decisão',{exact:true}).selectOption('reapply_proposal');
  await review.getByLabel('Política para reaplicação',{exact:true}).selectOption('permissive');
  await review.getByLabel('Justificativa da decisão',{exact:true}).fill('Conferência de estoque em homologação');
  await page.screenshot({path:join(evidence,'revisao-especifica.png')});
  await review.getByRole('button',{name:'Confirmar',exact:true}).click();
  await page.getByText('Confirmada',{exact:true}).first().waitFor();
  await page.waitForFunction(()=>window.__settingsQA.store.version===3);
  await page.getByRole('button',{name:'Fechar aviso de configuração',exact:true}).click();
  assert.equal(await page.locator('.settings-activity').count(),0);
  await page.getByRole('button',{name:'Alterar política de estoque',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Política',{exact:true}).selectOption('require_stock');
  await page.evaluate(()=>{window.__settingsQA.holdSync=true;});
  await page.getByRole('dialog').getByRole('button',{name:'Confirmar',exact:true}).dblclick();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByRole('link',{name:/^Confirmando configuração/}).waitFor();
  assert.equal(await page.evaluate(()=>window.__settingsQA.store.stock_policy),'permissive');
  await page.getByRole('link',{name:'Produtos',exact:true}).click();
  await page.getByRole('heading',{name:'Produtos',exact:true}).waitFor();
  await page.getByRole('link',{name:/^Confirmando configuração/}).hover();
  await page.getByRole('tooltip').waitFor();
  await page.screenshot({path:join(evidence,'politica-segundo-plano.png')});
  await page.evaluate(()=>{window.__settingsQA.holdSync=false;});
  await page.getByRole('link',{name:/^Configuração confirmada/}).waitFor();
  await page.getByRole('link',{name:/^Configuração confirmada/}).click();
  await page.getByRole('link',{name:/^Configuração confirmada/}).waitFor();
  await page.waitForFunction(()=>window.__settingsQA.store.stock_policy==='require_stock');
  assert.equal(await page.evaluate(()=>window.__settingsQA.writes.filter(w=>w.type==='settings.change').length),1);
  await page.screenshot({path:join(evidence,'confirmacao-integrada.png')});
  const badge=await page.locator('.settings-activity-pill').boundingBox(),viewport=page.viewportSize();assert.ok(badge.y>=16&&viewport.width-badge.x-badge.width>=24);
  await page.locator('.settings-activity').waitFor({state:'hidden',timeout:10000});
  await page.evaluate(()=>{const c=window.__settingsQA.context;localStorage.setItem(`venprox:${c.store_id}:${c.device_id}:${c.user_id}:intents`,JSON.stringify([{type:'sales.complete',key:'sale-complete',body:{intention_id:'44444444-4444-4444-8444-444444444444',input:{sale_id:'qa-draft',expected_settings_version:1}}}]));window.location.hash='/configuracoes/envios';});
  const impediment=page.locator('dl.real-details > div').filter({has:page.getByText('Impedimentos',{exact:true})}).locator('dd');await impediment.getByText('1',{exact:true}).waitFor();
  await page.getByText(/Há 1 tentativa local sem confirmação/).waitFor();
  await impediment.scrollIntoViewIfNeeded();await page.screenshot({path:join(evidence,'venda-local-no-resumo.png')});
  await page.getByRole('button',{name:'Conferir resultado',exact:true}).click();
  await impediment.getByText('0',{exact:true}).waitFor();
  await page.getByText(/A venda não foi concluída porque a política de estoque mudou/).waitFor();
  const final=await page.evaluate(()=>({store:window.__settingsQA.store,writes:window.__settingsQA.writes}));
  const resolution=final.writes.find(w=>w.type==='sync.submitResolution');
  assert.equal(resolution.body.expected_entity_version,2);assert.deepEqual(resolution.body.patch,{stock_policy:'permissive',strict_scope:'local_terminal'});
  assert.deepEqual(errors,[]);
  const proof={at:new Date().toISOString(),passed:true,scope:'Interface conectada com bridge sintética, sem acesso operacional',checks:['Vigente e solicitada distintas; aguardando envio e confirmação.','Zero envios, um conflito, last_code nulo: impedimento explicado.','Falha de atualização conserva impedimentos conhecidos.','Leituras não reenviam nem resolvem operações.','Nova proposta bloqueada enquanto há uma pendente.','Revisão exclusiva de estoque mostra vigente/proposta e versões, sem campos de cadastro.','Reaplicação preserva versão e escopo local.','Modal fecha durante espera remota; navegação para Produtos e tooltip continuam disponíveis; política anterior preservada até confirmação; clique duplicado não duplica proposta.','Sem erro de execução da página.']};
  await writeFile(join(evidence,'interface.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));
}finally{await browser?.close();await new Promise(done=>server.httpServer.close(done));}
