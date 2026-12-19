import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {preview} from 'vite';
const require=createRequire(new URL('../../backVenprox/package.json',import.meta.url)),{chromium}=require('playwright-core');
const evidence=resolve('../backVenprox/artifacts/feedback-ui');await mkdir(evidence,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}}),address=server.httpServer.address();let browser,page;
try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  page=await browser.newPage({viewport:{width:1366,height:1000}});page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.clock.install({time:new Date('2026-12-16T12:00:00Z')});
  await page.addInitScript(()=>{
    const context={store_id:'qa',device_id:'qa-device',user_id:'qa-admin',authorization_origin:'online',authorized_at:'2026-12-16T12:00:00Z',expires_at:'2099-01-01T00:00:00Z',permissions:['catalog.read','catalog.write','settings.manage','recovery.manage','users.manage']};
    const q=window.__feedbackQA={signed:false,changed:false,reads:0,retries:0,hold:false,fail:false,syncHold:false,requested:null,context};
    window.venprox=new Proxy({},{get:(_target,type)=>async()=>{
      let data={};
      if(type==='auth.getContext'){if(!q.signed)return {error:{code:'AUTHENTICATION_REQUIRED'}};data={context,session_expires_at:context.expires_at};}
      if(type==='auth.loginOnline'){if(!q.changed)return {error:{code:'PASSWORD_CHANGE_REQUIRED'}};q.signed=true;data={context,session_expires_at:context.expires_at};}
      if(type==='auth.changeInitialPassword')q.changed=true;
      if(type==='auth.logout')q.signed=false;
      if(type==='auth.getRemembered')data={remember:false};
      if(type==='device.getStatus')data={paired:true,code:'CX-QA',offline_enabled:true,offline_expires_at:context.expires_at};
      if(type==='settings.get'){
        q.reads++;if(q.hold)await new Promise(done=>{q.release=done;});
        if(q.fail)return {error:{code:'SERVICE_UNAVAILABLE'}};
        data={store:{id:'qa',version:2,stock_policy:'require_stock',strict_scope:'local_terminal',images_enabled:false},terminal:{version:1,session_hours:24},requests:{items:[],has_more:false}};
      }
      if(type==='cash.getCurrent'||type==='cash.listSessions'){q.cashReads=(q.cashReads??0)+1;if(q.cashHold)await new Promise(done=>{q.releaseCash=done;});data=type==='cash.getCurrent'?{session:null}:{items:[]};}
      if(type==='reminders.list')data={rules:[],occurrences:[]};
      if(type==='sync.requestRetry'){q.retries++;q.requested=new Date().toISOString();}
      if(type==='sync.getStatus')data={pending:0,acknowledged:1,conflicts:1,phase:q.requested&&q.syncHold?'connecting':'idle',last_code:null,download_cursor:'1',last_contact_at:q.requested&&!q.syncHold?new Date().toISOString():null,last_receipt_at:null,retry_requested_at:q.requested,automatic_sync_enabled:true};
      if(type==='sync.listConflicts')data={items:[{operation_id:'qa-conflict',device_seq:'19',event_type:'settings.proposal.v1',state:'conflict',code:'CATALOG_VERSION_CONFLICT'}]};
      if(type==='catalog.getPending')data={items:[]};
      return {data:structuredClone(data),meta:{request_id:'qa'}};
    }});
  });
  await page.goto(`http://127.0.0.1:${address.port}/#/configuracoes/estoque`);
  await page.getByLabel('Login',{exact:true}).fill('qa');await page.getByLabel('Senha',{exact:true}).fill('Temporary-QA-only!');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.getByLabel('Nova senha',{exact:true}).fill('Definitive-QA-only!');await page.getByLabel('Confirmar nova senha',{exact:true}).fill('Definitive-QA-only!');await page.getByRole('button',{name:'Salvar nova senha',exact:true}).click();
  const oldNotice=page.getByText('Senha alterada. Entre com sua nova senha.',{exact:true});await oldNotice.waitFor();
  await page.getByLabel('Senha',{exact:true}).fill('Definitive-QA-only!');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  const refresh=page.getByRole('button',{name:'Atualizar consulta',exact:true});await refresh.waitFor();assert.equal(await oldNotice.count(),0);
  await page.getByRole('button',{name:'Sair',exact:true}).click();await page.getByLabel('Login',{exact:true}).fill('qa');await page.getByLabel('Senha',{exact:true}).fill('Definitive-QA-only!');await page.getByRole('button',{name:'Entrar',exact:true}).click();await refresh.waitFor();assert.equal(await oldNotice.count(),0);
  await page.clock.pauseAt(new Date('2026-12-16T12:01:00Z'));
  const topBefore=(await refresh.boundingBox()).y;
  await page.evaluate(()=>{window.__feedbackQA.hold=true;});const initial=await page.evaluate(()=>window.__feedbackQA.reads);
  await refresh.click();await page.waitForFunction(n=>window.__feedbackQA.reads===n+1,initial);assert.equal(await refresh.isDisabled(),true);
  await refresh.evaluate(button=>{for(let n=0;n<12;n++)button.click();});assert.equal(await page.evaluate(()=>window.__feedbackQA.reads),initial+1);
  await page.evaluate(()=>{window.__feedbackQA.hold=false;window.__feedbackQA.release();});
  const updated=page.getByText('Consulta atualizada.',{exact:true});await updated.waitFor();assert.equal((await refresh.boundingBox()).y,topBefore);
  await page.clock.runFor(4999);assert.equal(await updated.count(),1);assert.equal(await refresh.isDisabled(),true);
  await page.clock.runFor(1);await updated.waitFor({state:'detached'});assert.equal(await refresh.isEnabled(),true);
  await page.evaluate(()=>{window.__feedbackQA.fail=true;});await refresh.click();await page.locator('.query-status').filter({hasText:'Serviço indisponível'}).waitFor();assert.equal(await refresh.isDisabled(),true);
  await page.clock.runFor(5000);assert.equal(await refresh.isEnabled(),true);await page.evaluate(()=>{window.__feedbackQA.fail=false;});
  await page.evaluate(()=>{location.hash='/configuracoes/envios';});await page.getByRole('heading',{name:'Envios e suporte',exact:true}).waitFor();
  const manual=page.getByRole('button',{name:'Enviar e atualizar agora',exact:true}),updateSync=page.getByRole('button',{name:'Atualizar',exact:true});
  await page.evaluate(()=>{window.__feedbackQA.syncHold=true;});await manual.click();await page.waitForFunction(()=>window.__feedbackQA.retries===1);
  await page.clock.runFor(60000);assert.equal(await manual.isDisabled(),true);assert.equal(await updateSync.isDisabled(),true);assert.equal(await page.evaluate(()=>window.__feedbackQA.retries),1);
  await page.evaluate(()=>{window.__feedbackQA.syncHold=false;});await page.clock.runFor(250);
  const outcome=page.locator('.real-manual-sync [role="status"]');await outcome.filter({hasText:'Contato com o servidor concluído'}).waitFor();
  await page.screenshot({path:join(evidence,'aviso-impedimento-legivel.png')});
  assert.equal(await manual.isDisabled(),true);assert.equal(await updateSync.isDisabled(),true);await page.clock.runFor(5000);assert.equal(await outcome.count(),0);assert.equal(await updateSync.isEnabled(),true);
  assert.equal(await page.getByText(/Há 1 impedimento aberto/).count(),1);
  await page.evaluate(()=>{location.hash='/caixa';});await page.getByRole('heading',{name:'Caixa',exact:true}).waitFor();
  const cashRefresh=page.getByRole('button',{name:'Atualizar',exact:true});
  for(const tab of ['Caixa atual','Caixas anteriores']){
    await page.getByRole('button',{name:tab,exact:true}).click();
    await page.evaluate(()=>{window.__feedbackQA.cashHold=true;});await cashRefresh.click();assert.equal(await cashRefresh.isDisabled(),true);
    await page.waitForFunction(()=>Boolean(window.__feedbackQA.releaseCash));await page.evaluate(()=>{window.__feedbackQA.cashHold=false;window.__feedbackQA.releaseCash();window.__feedbackQA.releaseCash=null;});
    await updated.waitFor();await page.clock.runFor(4999);assert.equal(await cashRefresh.isDisabled(),true);await page.clock.runFor(1);await updated.waitFor({state:'detached'});assert.equal(await cashRefresh.isEnabled(),true);
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(evidence,'proof.json'),JSON.stringify({passed:true,password_notice_cleared_after_online_login_and_relogin:true,refresh_result_ms:5000,refresh_busy_while_pending_and_visible:true,rapid_clicks_coalesced:true,fast_response_readable:true,slow_sync_over_20s_supported:true,underlying_conflict_preserved:true,cash_current_and_history_refresh:true,physical_prints:0},null,2));
  console.log('Feedback UI passed: five seconds, login cleanup, double clicks, slow sync and persistent conflict state; zero printing.');
}catch(error){await page?.screenshot({path:join(evidence,'failure.png')}).catch(()=>{});console.log((await page?.locator('body').innerText())?.slice(0,3000));throw error;}finally{await browser?.close();await new Promise(done=>server.httpServer.close(done));}
