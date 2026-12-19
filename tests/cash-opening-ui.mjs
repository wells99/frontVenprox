import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {preview} from 'vite';
const require=createRequire(new URL('../../backVenprox/package.json',import.meta.url));
const {chromium}=require('playwright-core');
const output=resolve('artifacts/cash-opening-fix');await mkdir(output,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
  for(const mode of ['cancelled','confirmed','unavailable']){
    const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(12000);
    await page.addInitScript(mode=>{
      const id=n=>String(n).padStart(8,'0')+'-0000-4000-8000-000000000000',actor=id(3),device=id(2),store=id(1);
      const auth={store_id:store,device_id:device,user_id:actor,permissions:['sales.read','sales.create','cash.open','cash.close','catalog.read'],permissions_version:1,authorization_origin:'online',authorized_at:'2026-01-01T00:00:00Z',expires_at:'2099-01-01T00:00:00Z'};
      const key=`venprox:${store}:${device}:${actor}:intents`;
      if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,JSON.stringify([{type:'cash.open',key:'cash-open',body:{intention_id:id(4),input:{opening_cents:1234,business_date:'2026-12-17',time_zone:'America/Sao_Paulo'}}}]));sessionStorage.setItem('seeded','yes');}
      const totals={cash:1234,credit:0,debit:0,pix:0};
      const session={id:id(5),operator_id:actor,device_id:device,opening_cents:1234,opened_at:'2026-12-18T12:00:00Z',business_date:'2026-12-18',time_zone:'America/Sao_Paulo',status:'open',version:1,expected_by_method:totals,pending_sync:false};
      const qa=window.__openingQA={opens:0,resolutions:0,current:mode==='confirmed'?session:null};
      window.venprox=new Proxy({},{get:(_target,type)=>async body=>{
        let data={};
        if(type==='auth.getContext')data={context:auth,session_expires_at:auth.expires_at};
        else if(type==='device.getStatus')data={paired:true,code:'CX01',offline_enabled:false};
        else if(type==='auth.getRemembered')data={remember:false};
        else if(type==='reminders.list')data={rules:[],occurrences:[]};
        else if(type==='cash.getCurrent')data={session:qa.current};
        else if(type==='cash.resolveOpening'){
          qa.resolutions++;if(mode==='unavailable')return {error:{code:'SERVICE_UNAVAILABLE',retryable:true}};
          data={opening_status:mode,...(mode==='confirmed'?{session}: {})};
        }else if(type==='cash.open'){
          qa.opens++;qa.current={...session,opening_cents:body.input.opening_cents,expected_by_method:{...totals,cash:body.input.opening_cents}};data={session:qa.current};
        }else if(type==='query.cashSummary')data={session:qa.current,gross_sales_cents:0,sale_count:0,net_sales_cents:0,net_receipts_cents:0,refunds_cents:0,refund_count:0,sales_receipts_by_method:totals,refunds_by_method:totals,credit_receipts_by_method:totals,credit_reversals_by_method:totals,net_receipts_by_method:totals,adjustments_by_method:totals,expected_by_method:totals};
        else if(type==='cash.getMovements'||type==='cash.listSessions')data={items:[]};
        return {data,meta:{request_id:'opening-ui',scope:'local_terminal',as_of:new Date().toISOString()}};
      }});
    },mode);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/#/caixa`);
    await page.getByRole('heading',{name:'Abertura anterior aguardando conferência',exact:true}).waitFor();
    const recoveryButton=page.getByRole('button',{name:'Conferir e liberar tentativa anterior',exact:true}),bounds=await recoveryButton.boundingBox();assert.ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=720,'Recovery must be visible before scrolling');
    await recoveryButton.click();
    if(mode==='unavailable'){
      await page.locator('.real-error').waitFor();await page.reload();await page.getByRole('heading',{name:'Abertura anterior aguardando conferência',exact:true}).waitFor();
    }else{
      await page.getByRole('heading',{name:'Abertura anterior aguardando conferência',exact:true}).waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>window.__openingQA.opens),0);
      if(mode==='cancelled'){
        await page.getByRole('button',{name:'Abrir caixa',exact:true}).click();await page.getByLabel('Dinheiro inicial (R$)',{exact:true}).fill('50,00');
        await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
        assert.equal(await page.evaluate(()=>window.__openingQA.current.opening_cents),5000);assert.equal(await page.evaluate(()=>window.__openingQA.opens),1);
      }
    }
    assert.deepEqual(errors,[]);await page.screenshot({path:resolve(output,mode+'.png')});await page.close();
  }
  await writeFile(resolve(output,'proof.json'),JSON.stringify({passed:true,legacy_pending_visible_to_operator:true,uncommitted_cancel_creates_no_cash:true,new_amount_allowed_after_confirmation:true,committed_result_recovered_without_duplicate:true,unavailable_response_preserves_pending_after_reload:true},null,2));
  console.log('Abertura pendente: interface real aprovada nos cenários cancelado, confirmado e indisponível.');
}finally{await browser.close();await server.httpServer.close();}
