// Mounted UI smoke test with a synthetic native bridge; never opens a real store.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {preview} from 'vite';
const require=createRequire(new URL('../../backVenprox/package.json',import.meta.url));
const {chromium}=require('playwright-core');
const evidence=resolve('../plano-2026-12-12/evidencias/parte-02');
await mkdir(evidence,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}});
const address=server.httpServer.address();
assert.ok(address&&typeof address==='object');
let browser;
try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-12T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-12T12:00:00Z'));
  await page.addInitScript(()=>{
    const context={store_id:'qa-store',device_id:'qa-terminal',user_id:'qa-operator',permissions:['settings.manage','catalog.read'],authorization_origin:'online',expires_at:'2026-12-13T12:00:00.000Z'};
    window.__sessionQA={hours:24,version:1,saved:[]};
    window.venprox=new Proxy({}, {get:(_target,type)=>async body=>{
      let data={};const state=window.__sessionQA;
      if(type==='auth.getContext')return {error:{code:'AUTHENTICATION_REQUIRED',retryable:false}};
      if(type==='auth.loginOnline')data={context,session_expires_at:context.expires_at};
      if(type==='auth.getRemembered')data={remember:false};
      if(type==='device.getStatus')data={paired:true,code:'CX-QA',offline_enabled:false};
      if(type==='settings.get')data={store:{id:'qa-store',version:1,stock_policy:'permissive',strict_scope:'local_terminal',images_enabled:false},terminal:{version:state.version,session_hours:state.hours,automatic_printing:false}};
      if(type==='settings.changeTerminal'){state.saved.push(body);state.hours=body.session_hours;state.version++;data={version:state.version};}
      if(type==='reminders.list')data={rules:[],occurrences:[]};
      return {data,meta:{request_id:'qa'}};
    }});
  });
  await page.goto(`http://127.0.0.1:${address.port}/#/configuracoes`);
  await page.getByLabel('Login',{exact:true}).fill('operator');
  await page.getByLabel('Senha',{exact:true}).fill('Synthetic-test-only');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.getByRole('button',{name:'Terminal',exact:true}).click();
  const duration=page.getByLabel('Duração do login',{exact:true});
  assert.equal(await duration.inputValue(),'24');
  await duration.selectOption('1');await page.getByRole('button',{name:'Salvar duração',exact:true}).click();
  await page.getByText('Duração salva. Será usada no próximo login.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__sessionQA.saved[0].session_hours),1);
  await page.clock.fastForward(86400000-1);
  assert.equal(await duration.isVisible(),true);
  await page.screenshot({path:join(evidence,'windows-preferencia.png')});
  await page.clock.fastForward(1);
  await page.getByText(/O prazo deste login terminou/).waitFor();
  await page.getByRole('button',{name:'Entrar',exact:true}).waitFor();
  await page.screenshot({path:join(evidence,'windows-login-vencido.png')});
  assert.deepEqual(errors,[]);
  const proof={captured_at:new Date().toISOString(),passed:true,scope:'Chrome headless, interface conectada montada, relógio controlado e bridge nativa sintética; sem conexão ao ambiente operacional',checks:['Formulário inicia com 24 horas.','Seleção de 1 hora é enviada e confirmada para o próximo login.','Mudança de preferência não reduz o prazo da sessão em andamento.','Interface permanece autenticada 1 ms antes de 24 horas.','Tela de login e motivo de vencimento aparecem exatamente no prazo, sem ação do operador.','Sem erros de execução na página.']};
  await writeFile(join(evidence,'interface.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));
}finally{
  await browser?.close();await new Promise(done=>server.httpServer.close(done));
}
