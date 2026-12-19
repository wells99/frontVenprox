// Real connected checkout with an isolated native bridge; no operational store is opened.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {preview} from 'vite';
const require=createRequire(new URL('../../backVenprox/package.json',import.meta.url)),{chromium}=require('playwright-core');
const evidence=resolve('../artifacts/venda-politica-2026-12-19');await mkdir(evidence,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}}),port=server.httpServer.address().port;let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const legacy of [false,true]){
  const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
  await page.addInitScript(({legacy})=>{
   const context={store_id:'qa-store',device_id:'qa-terminal',user_id:'qa-admin',permissions:['catalog.read','sales.create','sales.read','settings.manage'],authorization_origin:'online',expires_at:'2099-01-01T00:00:00Z'};
   const key=`venprox:${context.store_id}:${context.device_id}:${context.user_id}`,line={id:crypto.randomUUID(),product_id:'product',expected_product_version:1,description:'Xerox QA',price_cents:50,quantity_milli:1000};
   const draft={id:crypto.randomUUID(),version:1,status:'draft',items:[{...line,unit:'unit',product_version:1}],customer_id:null,note:null,discount_cents:0,totals:{subtotal_cents:50,discount_cents:0,total_cents:50}};
   const session={id:'qa-cash',device_id:context.device_id,operator_id:context.user_id,version:1,status:'open',opening_cents:0,business_date:'2026-12-19',time_zone:'America/Sao_Paulo',opened_at:'2026-12-19T12:00:00Z',expected_by_method:{cash:0,credit:0,debit:0,pix:0}};
   const old={type:'sales.complete',key:'sale-complete',body:{intention_id:crypto.randomUUID(),input:{sale_id:draft.id,session_id:session.id,expected_draft_version:1,expected_settings_version:1,payments:[{id:crypto.randomUUID(),method:'cash',applied_cents:50,tendered_cents:50,change_cents:0}]}}};
   localStorage.setItem(key+':draft-ui',JSON.stringify({id:draft.id,lines:[line],customer:'',note:'',discount:'0,00',version:1}));if(legacy)localStorage.setItem(key+':intents',JSON.stringify([old]));
   const q=window.__salePolicyQA={key,context,session,draft,store:{id:'qa-store',version:legacy?2:1,stock_policy:legacy?'require_stock':'permissive',strict_scope:'local_terminal',images_enabled:false},calls:[],results:{},committed:0,stock:10,cash:0};
   window.venprox=new Proxy({},{get:(_target,type)=>async body=>{
    q.calls.push({type,body:structuredClone(body)});let data={};
    if(type==='auth.getContext')data={context,session_expires_at:context.expires_at};
    if(type==='auth.getRemembered')data={remember:false};
    if(type==='device.getStatus')data={paired:true,code:'CX-QA',offline_enabled:false};
    if(type==='cash.getCurrent')data={session};
    if(type==='settings.get')data={store:q.store,terminal:{version:1,session_hours:24,automatic_printing:false},requests:{items:[],has_more:false}};
    if(type==='reminders.list')data={rules:[],occurrences:[]};
    if(type==='catalog.search'||type==='sync.terminals')data={items:[],next_cursor:null};
    if(type==='sales.getDraft')data={draft:q.draft};
    if(type==='sales.updateDraft'){if(body.expected_version!==q.draft.version)return {error:{code:'VERSION_CONFLICT',retryable:false}};q.draft={...q.draft,...body.input,version:q.draft.version+1};data={draft:q.draft};}
    if(type==='sales.complete'){
     if(q.results[body.intention_id])return {data:structuredClone(q.results[body.intention_id]),meta:{request_id:'qa'}};
     if(body.input.expected_settings_version!==q.store.version)return {error:{code:'SALE_POLICY_CHANGED',retryable:false}};
     if(body.input.expected_draft_version!==q.draft.version)return {error:{code:'VERSION_CONFLICT',retryable:false}};
     q.committed++;q.stock--;q.cash+=50;q.draft.status='completed';
     q.sale={id:q.draft.id,number:'CX-QA-000001',device_id:context.device_id,device_code:'CX-QA',operator_id:context.user_id,session_id:session.id,local_commit_at:'2026-12-19T15:00:00Z',total_cents:50,discount_cents:0,customer_name:null,note:null,status:'completed',sync_status:'pending',items:q.draft.items,payments:body.input.payments};
     data=q.results[body.intention_id]={completion:{sale:q.sale}};
    }
    if(type==='sales.getCompletionResult')data=q.results[body.intention_id]??{completion:null};
    if(type==='query.sales')data={items:q.sale?[q.sale]:[],next_cursor:null,scope:'local_terminal'};
    if(type==='query.sale')data={sale:q.sale,reversal:null,scope:'local_terminal',as_of:'2026-12-19T15:00:00Z'};
    return {data:structuredClone(data),meta:{request_id:'qa'}};
   }});
  },{legacy});
  await page.goto(`http://127.0.0.1:${port}/#/vendas/nova`);try{await page.getByLabel('Quantidade de Xerox QA',{exact:true}).waitFor();}catch(error){console.log(await page.locator('body').innerText(),errors);await page.screenshot({path:join(evidence,'failure.png')});throw error;}
  await page.getByRole('button',{name:/Conferir pagamento/}).click();
  if(!legacy){await page.getByRole('dialog',{name:'Conferência de pagamento',exact:true}).waitFor();await page.evaluate(()=>{const q=window.__salePolicyQA;q.store={...q.store,version:2,stock_policy:'require_stock'};});await page.getByRole('dialog').getByRole('button',{name:/Concluir venda/}).click();await page.getByRole('dialog').waitFor({state:'hidden'});}
  await page.getByText(/A venda não foi concluída porque a política de estoque mudou/).waitFor();
  assert.equal(await page.evaluate(()=>window.__salePolicyQA.committed),0);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(window.__salePolicyQA.key+':intents')).length),0);
  await page.getByLabel('Quantidade de Xerox QA',{exact:true}).waitFor();await page.screenshot({path:join(evidence,legacy?'tentativa-legada-liberada.png':'politica-mudou-pagamento.png')});
  await page.getByRole('button',{name:/Conferir pagamento/}).click();await page.getByRole('dialog',{name:'Conferência de pagamento',exact:true}).waitFor();await page.getByRole('dialog').getByRole('button',{name:/Concluir venda/}).click();
  await page.waitForFunction(()=>window.__salePolicyQA.committed===1);
  const state=await page.evaluate(()=>({committed:window.__salePolicyQA.committed,cash:window.__salePolicyQA.cash,stock:window.__salePolicyQA.stock,attempts:window.__salePolicyQA.calls.filter(call=>call.type==='sales.complete').map(call=>call.body)}));
  assert.equal(state.cash,50);assert.equal(state.stock,9);assert.equal(state.attempts[0].input.expected_settings_version,1);assert.equal(state.attempts.at(-1).input.expected_settings_version,2);assert.notEqual(state.attempts[0].intention_id,state.attempts.at(-1).intention_id);assert.deepEqual(errors,[]);
  await writeFile(join(evidence,legacy?'legada.json':'transicao.json'),JSON.stringify({passed:true,legacy,...state},null,2));await page.close();
 }
 console.log('Checkout aprovado: mudança durante pagamento e tentativa legada preservam itens, liberam rejeição definitiva e concluem uma vez após revisão.');
}finally{await browser?.close();await new Promise(done=>server.httpServer.close(done));}
