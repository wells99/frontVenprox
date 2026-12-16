// Connected application with an isolated bridge and clock; no operational data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {preview} from 'vite';

const require=createRequire(new URL('../../backVenprox/package.json',import.meta.url));
const {chromium}=require('playwright-core');
const evidence=resolve(process.env.VENPROX_REPORT_EVIDENCE??'../artifacts/relatorios-periodo');
await mkdir(evidence,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}});
let browser;
try {
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const context=await browser.newContext({viewport:{width:1366,height:900},timezoneId:'America/Sao_Paulo'});
  const page=await context.newPage(),errors=[],checks=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.addInitScript(()=>{
    const auth={store_id:'00000001-0000-4000-8000-000000000000',device_id:'00000002-0000-4000-8000-000000000000',user_id:'00000003-0000-4000-8000-000000000000',authorization_origin:'online',expires_at:'2099-01-01T00:00:00Z',permissions:['sales.read','reports.read','catalog.read']};
    const prefix=`venprox:${auth.store_id}:${auth.device_id}:${auth.user_id}`;
    if(!localStorage.getItem('report-qa-seeded')){
      localStorage.setItem(prefix+':report-filter',JSON.stringify({from:'2026-12-11T00:00:00.000Z',to:'2026-12-13T00:00:00.000Z',time_zone:'UTC',group:'hour'}));
      // A saved chart selection must not narrow the fresh daily report either.
      localStorage.setItem(prefix+':report-detail',JSON.stringify({periodKey:JSON.stringify({from:'2026-12-15T03:00:00.000Z',to:'2026-12-16T03:00:00.000Z',time_zone:'America/Sao_Paulo'}),bucket:{from:'2026-12-15T10:00:00.000Z',to:'2026-12-15T11:00:00.000Z'},after:'old-page'}));
      localStorage.setItem('report-qa-seeded','true');
    }
    const qa={prefix,calls:[]};window.__reportQA=qa;
    window.venprox=new Proxy({},{get:(_target,type)=>async body=>{
      qa.calls.push({type,body:structuredClone(body)});
      let data={};
      if(type==='auth.getContext')data={context:auth,session_expires_at:auth.expires_at};
      else if(type==='device.getStatus')data={paired:true,code:'CX01',offline_enabled:false};
      else if(type==='reminders.list')data={rules:[],occurrences:[]};
      else if(type==='query.summary'){
        const by={cash:0,pix:0,debit:0,credit:0};
        data={period:{from:body.query.from,to:body.query.to,time_zone:body.query.time_zone},bucket_coverage:'complete',buckets:[],gross_sales_cents:0,refunds_cents:0,net_movement_cents:0,sale_count:0,average_ticket_cents:null,receipts_by_method:by,refunds_by_method:by,drawer_movement_cents:0,coverage:{}};
      }
      else if(type==='query.reportEvents'||type==='catalog.list')data={items:[]};
      else if(!['auth.getRemembered','auth.warmup'].includes(type))throw Error('Unexpected QA call: '+String(type));
      return {data,meta:{request_id:'report-qa',scope:'local_terminal',as_of:new Date().toISOString(),next_cursor:null}};
    }});
  });
  // UTC is already Dec 16; the terminal in Sao Paulo is still on Dec 15.
  await page.clock.install({time:new Date('2026-12-16T01:30:00.000Z')});
  const url=`http://127.0.0.1:${server.httpServer.address().port}`;
  const from=page.getByLabel('Data inicial no fuso escolhido',{exact:true});
  const to=page.getByLabel('Data final no fuso escolhido (inclusiva)',{exact:true});
  const calls=type=>page.evaluate(type=>window.__reportQA.calls.filter(c=>c.type===type),type);
  const waitReport=()=>page.getByText('Vendas e restituições do período',{exact:true}).waitFor();
  const assertDay=async(day,start,end)=>{
    await waitReport();
    assert.equal(await from.inputValue(),day);
    assert.equal(await to.inputValue(),day);
    const summaries=await calls('query.summary');
    assert.deepEqual(summaries.at(-1).body.query,{from:start,to:end,time_zone:'America/Sao_Paulo',group:'day'});
    await page.waitForFunction(()=>window.__reportQA.calls.some(c=>c.type==='query.reportEvents'));
    const events=await calls('query.reportEvents');
    assert.equal(events.at(-1).body.query.from,start);
    assert.equal(events.at(-1).body.query.to,end);
    assert.equal(events.at(-1).body.query.after,undefined);
  };
  await page.goto(url+'/#/relatorios');
  await assertDay('2026-12-15','2026-12-15T03:00:00.000Z','2026-12-16T03:00:00.000Z');
  assert.equal((await calls('query.summary')).some(c=>c.body.query.from.startsWith('2026-12-11')),false);
  assert.equal(await page.evaluate(()=>localStorage.getItem(window.__reportQA.prefix+':report-filter')),null);
  checks.push('Old saved Dec 11-12 range is ignored and cleared; initial query and dates use today in terminal timezone, not UTC; saved chart/page cannot narrow it.');
  const before=await calls('query.summary');
  await from.fill('2026-12-11');await to.fill('2026-12-12');
  assert.equal((await calls('query.summary')).length,before.length);
  await page.getByRole('button',{name:'Consultar',exact:true}).click();
  await page.waitForFunction(()=>window.__reportQA.calls.some(c=>c.type==='query.summary'&&c.body.query.from==='2026-12-11T03:00:00.000Z'));
  await waitReport();
  assert.equal((await calls('query.summary')).at(-1).body.query.to,'2026-12-13T03:00:00.000Z');
  await from.fill('2026-12-13');
  const validCount=(await calls('query.summary')).length;
  await page.getByRole('button',{name:'Consultar',exact:true}).click();
  await page.getByRole('alert').getByText('A data final deve ser igual ou posterior à inicial.',{exact:true}).waitFor();
  assert.equal((await calls('query.summary')).length,validCount);
  checks.push('Manual inclusive date range queries only after Consultar; invalid reversed range sends no request.');
  await page.getByRole('link',{name:'Produtos',exact:true}).click();
  await page.getByRole('heading',{name:'Produtos',exact:true}).waitFor();
  await page.getByRole('link',{name:'Relatórios',exact:true}).click();
  await assertDay('2026-12-15','2026-12-15T03:00:00.000Z','2026-12-16T03:00:00.000Z');
  checks.push('Returning from another section starts a fresh report for today.');
  await from.fill('2026-12-11');await to.fill('2026-12-12');
  await page.getByRole('button',{name:'Consultar',exact:true}).click();await waitReport();
  await page.reload();
  await assertDay('2026-12-15','2026-12-15T03:00:00.000Z','2026-12-16T03:00:00.000Z');
  checks.push('Reload does not restore a manually selected historical period.');
  await page.getByRole('link',{name:'Produtos',exact:true}).click();
  await page.getByRole('heading',{name:'Produtos',exact:true}).waitFor();
  await page.clock.setSystemTime(new Date('2026-12-16T03:10:00.000Z'));
  await page.getByRole('link',{name:'Relatórios',exact:true}).click();
  await assertDay('2026-12-16','2026-12-16T03:00:00.000Z','2026-12-17T03:00:00.000Z');
  checks.push('Entering reports after local midnight initializes both dates to the new day.');
  await page.screenshot({path:join(evidence,'relatorios-dia-atual.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  const proof={passed:true,scope:'Connected application, isolated bridge and clock; no operational database',checks};
  await writeFile(join(evidence,'interface.json'),JSON.stringify(proof,null,2));
  console.log(JSON.stringify(proof,null,2));
} finally {
  await browser?.close();await server.close();
}
