// Connected UI + real Client, isolated native bridge. Financial rollback is tested in the backend.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {preview} from 'vite';
const require=createRequire(new URL('../../backVenprox/package.json',import.meta.url)),{chromium}=require('playwright-core');
const output=resolve(process.env.VENPROX_UX_EVIDENCE??'../artifacts/ajustes-vendas-estoque');await mkdir(output,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}}),address=server.httpServer.address();
let browser,page;const checks=[],errors=[];
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const context=await browser.newContext({viewport:{width:1920,height:1080},timezoneId:'America/Sao_Paulo'});page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const uid=n=>String(n).padStart(8,'0')+'-0000-4000-8000-000000000000',store=uid(1),device=uid(2),actor=uid(3);
  const auth={store_id:store,device_id:device,user_id:actor,authorization_origin:'online',expires_at:'2099-01-01T00:00:00Z',permissions:['sales.read','sales.create','sales.discount','catalog.read','stock.adjust','cash.open','cash.adjust','cash.close','settings.manage']};
  const session={id:uid(4),device_id:device,operator_id:actor,opened_at:'2026-12-12T12:00:00Z',business_date:'2026-12-12',time_zone:'America/Sao_Paulo',opening_cents:10000,status:'open',version:1,expected_by_method:{cash:10000,pix:0,debit:0,credit:0}};
  const products=[{id:uid(10),name:'Impressora multifuncional',internal_code:'INFO-DEMO-025',barcodes:['7891234567890'],stock:2000},{id:uid(11),name:'Xerox sem saldo',internal_code:'ZERO',barcodes:[],stock:0},{id:uid(12),name:'Café especial',internal_code:'CAFE',barcodes:['7890000000001'],stock:10000},...Array.from({length:51},(_,n)=>({id:uid(100+n),name:'Produto '+String(n).padStart(2,'0'),internal_code:'P'+n,barcodes:[],stock:100000}))].map(p=>({...p,version:1,active:true,unit:'unit',price_cents:100,cost_cents:null}));
  const qa={calls:[],products,session,draft:null,sales:[],policy:'require_stock',failStock:false,failSearch:false};window.__salesStockQA=qa;
  const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),matches=(p,q)=>[p.name,p.internal_code,...p.barcodes].some(v=>fold(v).includes(fold(q??'')));
  window.venprox=new Proxy({},{get:(_target,type)=>async body=>{
   qa.calls.push({type,body:structuredClone(body)});if(type==='stock.getBalances'&&qa.stockGate)await qa.stockGate;if(type==='settings.get'&&qa.settingsGate)await qa.settingsGate;let data={},cursor=null;const fail=code=>({error:{code,retryable:false}});
   if(type==='auth.getContext')data={context:auth,session_expires_at:auth.expires_at};
   else if(type==='device.getStatus')data={paired:true,code:'CX01',offline_enabled:false};
   else if(type==='auth.getRemembered')data={remember:false};
   else if(type==='reminders.list')data={rules:[],occurrences:[]};
   else if(type==='cash.getCurrent')data={session};
   else if(type==='settings.get')data={store:{version:2,stock_policy:qa.policy,strict_scope:'local_terminal'},terminal:{version:1},requests:{items:[],has_more:false}};
   else if(type==='catalog.search'){if(qa.failSearch)return fail('SERVICE_UNAVAILABLE');await new Promise(r=>setTimeout(r,150));data={items:body.entity_type==='products'?products.filter(p=>matches(p,body.query.q)).slice(0,30):[]};}
   else if(type==='stock.getBalances'){
    if(qa.failStock)return fail('SERVICE_UNAVAILABLE');const q=body.query,filtered=products.filter(p=>matches(p,q.q)),offset=Number(q.after??0),rows=filtered.slice(offset,offset+q.limit);cursor=filtered.length>offset+q.limit?String(offset+q.limit):null;
    data={items:rows.map(p=>({product_id:p.id,name:p.name,quantity_milli:p.stock,version:p.version,active:true,unit:'unit'}))};
   }
   else if(type==='stock.getMovements')data={items:[]};
   else if(type==='stock.registerEntry'){const p=products.find(p=>p.id===body.input.product_id);p.stock+=body.input.quantity_milli;p.version++;data={balance:{product_id:p.id,quantity_milli:p.stock,version:p.version}};}
   else if(type==='sales.createDraft'||type==='sales.updateDraft'){
    const previous=qa.draft,items=body.input.items.map(i=>{const p=products.find(p=>p.id===i.product_id);return {...i,description:p?.name??i.description,price_cents:p?.price_cents??i.price_cents};}),subtotal=items.reduce((n,i)=>n+i.quantity_milli/1000*i.price_cents,0);
    qa.draft={...body.input,id:body.sale_id,version:type==='sales.createDraft'?1:previous.version+1,status:'draft',items,totals:{subtotal_cents:subtotal,discount_cents:body.input.discount_cents,total_cents:subtotal-body.input.discount_cents}};data={draft:qa.draft};
   }
   else if(type==='sales.getDraft')data={draft:qa.draft};
   else if(type==='sales.complete'){
    if(qa.draft.items.some(i=>i.product_id&&products.find(p=>p.id===i.product_id).stock<i.quantity_milli))return fail('INSUFFICIENT_LOCAL_STOCK');
    const sale={...qa.draft,id:body.input.sale_id,number:'CX01-000001',device_id:device,device_code:'CX01',operator_id:actor,session_id:session.id,local_commit_at:new Date().toISOString(),subtotal_cents:qa.draft.totals.subtotal_cents,total_cents:qa.draft.totals.total_cents,discount_cents:0,change_cents:0,items:qa.draft.items,payments:body.input.payments,status:'completed',sync_status:'pending'};
    qa.sales.push(sale);data={completion:{sale}};
   }
   else if(type==='query.sale')data={sale:qa.sales.at(-1),reversal:null};
   else if(type==='query.sales')data={items:qa.sales};
   else if(type==='cash.listSessions')data={items:[session]};
   return {data:structuredClone(data),meta:{request_id:'sales-stock-qa',scope:'local_terminal',as_of:new Date().toISOString(),next_cursor:cursor}};
  }});
 });
 const go=async route=>{await page.evaluate(route=>{location.hash=route},route);};
 await page.goto(`http://127.0.0.1:${address.port}/#/vendas/nova`);const search=page.getByLabel('Buscar produto',{exact:true}),add=page.getByRole('button',{name:'Adicionar',exact:true}),manual=page.getByRole('button',{name:'Item avulso',exact:true});
 await search.waitFor();assert.equal(await add.isDisabled(),true);assert.equal(await manual.count(),0);assert.equal(await page.getByText('Busque um produto ou adicione um item avulso.',{exact:true}).count(),0);
 await page.screenshot({path:join(output,'venda-vazia.png'),fullPage:true});
 await search.fill('inexistente');await page.getByText('Nenhum produto confirmado encontrado.',{exact:true}).waitFor();assert.equal(await add.isDisabled(),true);
 await search.fill('Impressora');assert.equal(await add.isDisabled(),true);await page.getByRole('button',{name:/Impressora multifuncional.*INFO-DEMO/}).waitFor();await page.getByLabel('Quantidade',{exact:true}).fill('2');await add.click();assert.equal(await page.getByLabel('Quantidade de Impressora multifuncional',{exact:true}).inputValue(),'2');assert.equal(await search.evaluate(e=>document.activeElement===e),true);
 await page.getByRole('button',{name:'Remover Impressora multifuncional',exact:true}).click();
 await search.fill('Produto');await page.getByRole('button',{name:/Produto 00/}).waitFor();await search.press('ArrowDown');await search.press('Enter');await page.getByLabel('Quantidade de Produto 01',{exact:true}).waitFor();await page.getByRole('button',{name:'Remover Produto 01',exact:true}).click();
 await search.fill('7891234567890');await page.getByRole('button',{name:/Impressora multifuncional.*INFO-DEMO/}).dblclick();await page.getByLabel('Quantidade de Impressora multifuncional',{exact:true}).waitFor();await page.getByRole('button',{name:'Remover Impressora multifuncional',exact:true}).click();checks.push('Adicionar explícito, avulso compacto/alinhado/mesma largura, vazio e espera desabilitados, quantidade, foco, setas, Enter e duplo clique');
 // A known stock rejection must not pin the old draft after the product is replaced.
 await search.fill('Xerox');await page.getByRole('button',{name:/Xerox sem saldo.*ZERO/}).waitFor();await add.click();await page.getByRole('button',{name:/Conferir pagamento/}).click();await page.getByLabel('Valor em Dinheiro',{exact:true}).waitFor();await page.getByRole('button',{name:'Concluir venda — F2',exact:true}).click();await page.getByRole('alert').filter({hasText:'Saldo local insuficiente'}).waitFor();
 assert.equal(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.endsWith(':intents')).flatMap(([,v])=>JSON.parse(v)).length),0);
 // Simulate an old installation that kept the rejected command on disk.
 await page.evaluate(()=>{const old=window.__salesStockQA.calls.filter(c=>c.type==='sales.complete').at(-1),key=Object.keys(localStorage).find(k=>k.endsWith(':intents'));localStorage.setItem(key,JSON.stringify([{type:'sales.complete',body:old.body,key:'sale-complete'}]));});
 await page.getByRole('button',{name:'Voltar à venda',exact:true}).click();await page.getByRole('button',{name:'Remover Xerox sem saldo',exact:true}).click();await search.fill('INFO-DEMO-025');await page.getByRole('button',{name:/Impressora multifuncional.*INFO-DEMO/}).waitFor();await add.click();await page.getByRole('button',{name:/Conferir pagamento/}).click();await page.getByLabel('Valor em Dinheiro',{exact:true}).waitFor();await page.getByRole('button',{name:'Concluir venda — F2',exact:true}).click();await page.waitForFunction(()=>window.__salesStockQA.sales.length===1);
 assert.equal(await page.evaluate(()=>window.__salesStockQA.sales[0].items[0].description),'Impressora multifuncional');checks.push('recusa sem saldo, volta, remoção, troca por impressora com saldo e nova conclusão usam os itens exibidos');
 await go('/estoque');const stock=page.getByLabel('Buscar no estoque',{exact:true});await stock.waitFor();await page.getByRole('button',{name:'Próxima página',exact:true}).click();
 for(const term of ['cafe','INFO-DEMO-025','7891234567890']){
  const handle=await stock.elementHandle();await stock.fill(term);await stock.focus();await page.waitForFunction(term=>{const calls=window.__salesStockQA.calls.filter(c=>c.type==='stock.getBalances');return calls.at(-1)?.body.query.q===term},term);
  await page.getByRole('cell',{name:term==='cafe'?'Café especial':'Impressora multifuncional',exact:true}).waitFor();assert.equal(await stock.evaluate((e,old)=>e===old,handle),true);assert.equal(await stock.evaluate(e=>document.activeElement===e),true);assert.equal(await page.evaluate(()=>window.__salesStockQA.calls.filter(c=>c.type==='stock.getBalances').at(-1).body.query.after),undefined);
 }
 const tableBefore=await page.locator('.real-table').boundingBox();const stockHandle=await page.locator('.real-table').elementHandle();
 await page.evaluate(()=>{const q=window.__salesStockQA;q.stockGate=new Promise(resolve=>q.releaseStock=resolve);});
 await page.getByRole('button',{name:'Atualizar',exact:true}).click();await page.getByText('Carregando dados…',{exact:true}).waitFor();
 assert.equal(await page.locator('.real-table').evaluate((node,old)=>node===old,stockHandle),true);assert.equal((await page.locator('.real-table').boundingBox()).y,tableBefore.y);
 assert.equal(await page.getByRole('button',{name:'Entrada ou contagem',exact:true}).isDisabled(),true);
 await page.evaluate(()=>{const q=window.__salesStockQA;q.releaseStock();q.stockGate=null;});await page.waitForFunction(()=>!document.querySelector('.real-table button').disabled);
 assert.equal((await page.locator('.real-table').boundingBox()).y,tableBefore.y);checks.push('stock refresh retains the same table and vertical position; edits blocked until fresh query');
 await page.screenshot({path:join(output,'estoque-pesquisa.png'),fullPage:true});await page.getByRole('button',{name:'Entrada ou contagem',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByLabel('Quantidade inteira',{exact:true}).fill('2');await dialog.getByLabel('Motivo',{exact:true}).fill('Entrada QA');await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();await dialog.waitFor({state:'hidden'});await page.getByRole('cell',{name:'4',exact:true}).waitFor();
 await page.evaluate(()=>{window.__salesStockQA.failStock=true});await page.getByRole('button',{name:'Atualizar',exact:true}).click();await page.getByRole('alert').waitFor();assert.equal(await stock.inputValue(),'7891234567890');await page.evaluate(()=>{window.__salesStockQA.failStock=false});await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();await page.getByRole('cell',{name:'Impressora multifuncional',exact:true}).waitFor();
 await stock.fill('inexistente');await page.getByText('Nenhum registro encontrado.',{exact:true}).waitFor();await page.getByRole('button',{name:'Limpar busca',exact:true}).click();await page.getByRole('cell',{name:'Impressora multifuncional',exact:true}).waitFor();await page.getByRole('button',{name:'Movimentos',exact:true}).click();await page.getByText('Nenhum registro encontrado.',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__salesStockQA.calls.filter(c=>c.type==='stock.getMovements').at(-1).body.query.q),undefined);checks.push('estoque por nome sem acento, código e barcode; paginação reiniciada, foco, entrada refletida, erro recuperável, vazio, limpeza e histórico sem filtro inválido');
 await page.evaluate(()=>{window.__salesStockQA.policy='permissive'});await go('/vendas/nova');await search.waitFor();await page.waitForFunction(()=>!document.querySelector('.checkout-manual-item').disabled);await manual.click();await page.getByRole('dialog',{name:'Adicionar item avulso',exact:true}).waitFor();await page.getByRole('button',{name:'Voltar',exact:true}).click();const top=await add.boundingBox(),bottom=await manual.boundingBox(),status=await page.locator('.checkout-search-status').boundingBox();assert.equal(top.width,bottom.width);assert.ok(bottom.height<top.height);assert.ok(bottom.y>top.y+top.height);assert.ok(Math.abs(bottom.y+bottom.height/2-status.y-status.height/2)<2);checks.push('item avulso visível no permissivo, ausente no estrito; orientação da venda vazia e alinhamento corretos');
 await go('/configuracoes/estoque');await page.getByText(/No modo permissivo, além de vender produtos sem saldo/).waitFor();
 const policyBefore=await page.getByLabel('Acompanhamento da política de estoque').boundingBox();
 await page.evaluate(()=>{const q=window.__salesStockQA;q.settingsGate=new Promise(resolve=>q.releaseSettings=resolve);});
 await page.getByRole('button',{name:'Atualizar consulta',exact:true}).click();await page.getByText('Atualizando a política de estoque…',{exact:true}).waitFor();
 assert.equal((await page.getByLabel('Acompanhamento da política de estoque').boundingBox()).y,policyBefore.y);
 await page.evaluate(()=>{const q=window.__salesStockQA;q.releaseSettings();q.settingsGate=null;});await page.waitForFunction(()=>!document.querySelector('.settings-card > button').disabled);
 assert.equal((await page.getByLabel('Acompanhamento da política de estoque').boundingBox()).y,policyBefore.y);
 await page.getByRole('button',{name:'Alterar política de estoque',exact:true}).click();await page.getByRole('dialog').getByText(/é possível vender produtos sem saldo e itens sem cadastro/).waitFor();await page.getByRole('dialog').getByRole('button',{name:'Voltar',exact:true}).click();
 checks.push('configurações preservam posição na atualização e explicam avulso no cartão e no diálogo de política');await go('/vendas/nova');await manual.waitFor();
 for(const [width,height] of [[1366,768],[900,700],[375,812]]){await page.setViewportSize({width,height});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:join(output,`venda-${width}.png`),fullPage:true});}
 checks.push('layout em 1920, 1366, 900 e 375 pixels sem rolagem horizontal da página');assert.deepEqual(errors,[]);
 const proof={at:new Date().toISOString(),passed:true,scope:'UI conectada e Client reais, bridge isolada; sem banco operacional',checks};await writeFile(join(output,'interface.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));
}catch(error){if(page)await page.screenshot({path:join(output,'falha.png'),fullPage:true});throw error;}
finally{await browser?.close();await server.close();}
