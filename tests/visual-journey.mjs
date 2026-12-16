import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdtemp, writeFile, rm, readFile, mkdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { checkPaymentCatalog } from './payment-catalog-ux.mjs';
import { checkCredit } from './credit-ux.mjs';
import { checkCatalog, checkSalesReset } from './catalog-ux.mjs';
const requireBackend = createRequire(new URL('../../backVenprox/package.json', import.meta.url));
const { _electron } = requireBackend('playwright-core');
const backendRoot = fileURLToPath(new URL('../../backVenprox/', import.meta.url));
process.chdir(backendRoot);
const electron = requireBackend('electron');
const Database = requireBackend('better-sqlite3');
import { SqliteStore } from '../../backVenprox/dist/packages/infrastructure/sqlite/src/store.js';
import { sqliteBusinessUnitOfWork } from '../../backVenprox/dist/packages/infrastructure/sqlite/src/business.js';
import { sqliteAuthCache } from '../../backVenprox/dist/packages/infrastructure/sqlite/src/auth-cache.js';
import { windowsSecretProtector } from '../../backVenprox/dist/packages/infrastructure/native/src/dpapi.js';
import { businessHash } from '../../backVenprox/dist/packages/infrastructure/persistence/src/business-repository.js';
import { CashService } from '../../backVenprox/dist/packages/application/src/cash-service.js';
import { ReminderService } from '../../backVenprox/dist/packages/application/src/reminder-service.js';
import { permissions } from '../../backVenprox/dist/packages/domain/src/authorization.js';
import { syncHashValue } from '../../backVenprox/dist/packages/infrastructure/security/src/sync-validation.js';
import { generateAuthKeys, createAuthCrypto } from '../../backVenprox/dist/packages/infrastructure/security/src/crypto.js';
import { createGetCompatibility } from '../../backVenprox/dist/packages/application/src/get-compatibility.js';
import { createCompatibilityPolicy } from '../../backVenprox/dist/packages/domain/src/compatibility.js';

// Isolated renderer/SQLite/IPC regression, derived from the existing offline journey.
// No installer is generated. No configured account or database is accessed.
const phase = process.argv.includes('--baseline') ? 'antes' : 'depois';
const networkCut=process.argv.includes('--network-cut');
const historyUX=process.argv.includes('--history-ux');
const paymentCatalogUX=process.argv.includes('--payment-catalog-ux');
const creditUX=process.argv.includes('--credit-ux');
const catalogUX=process.argv.includes('--catalog-ux');
const loginUX=process.argv.includes('--login-ux')||networkCut||historyUX;
let proxyId;let loginCalls=0;let grantCallsSlow=0;
const searchLists=process.argv.includes('--search-lists')||loginUX;
const offlineLogin=process.argv.includes('--offline-login')||searchLists;
const dpi=Number(process.argv.find(value=>value.startsWith('--scale='))?.split('=')[1]??1);
assert.ok([1,1.25,1.5].includes(dpi),'Unsupported test scale');
const output = paymentCatalogUX ? resolve('../front-Venprox/artifacts/fiado-categorias-interface-2026-11-30',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : process.argv.includes('--sales-sync') ? resolve('../front-Venprox/artifacts/sales-sync-2026-11-30',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : creditUX ? resolve('../front-Venprox/artifacts/fiado-2026-11-30',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : catalogUX ? resolve('../front-Venprox/artifacts/catalogo-clientes-limites-2026-11-30',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : historyUX ? resolve('../front-Venprox/artifacts/vendas-2026-11-30',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : networkCut ? resolve('../front-Venprox/artifacts/correcao-login-offline-2026-11-29',process.argv.includes('--old-behavior')?'baseline':process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : loginUX ? resolve('../front-Venprox/artifacts/clientes-login-2026-11-29',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : searchLists ? resolve('../front-Venprox/artifacts/buscas-listas-2026-11-29',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : offlineLogin ? resolve('../front-Venprox/artifacts/login-offline-2026-11-29',process.env.VENPROX_PACKAGE_DIRECTORY?'installed':'source') : resolve('../front-Venprox/artifacts/interface-demo-2026-11-29', phase+(dpi===1?'':'-dpi-'+dpi));
await mkdir(output, { recursive: true });
const screenshots = [];
const checks = [];

const base=await mkdtemp(join(tmpdir(),'venprox-offline-experience-')),identity={store_id:randomUUID(),device_id:randomUUID()},userId=randomUUID();
const dbPath=join(base,'terminal.db'),keys=generateAuthKeys(),crypto=createAuthCrypto(keys.privateKey,keys.fingerprintKey);
const category={id:randomUUID(),store_id:identity.store_id,name:'Bebidas QA',search_key:'bebidas qa',active:true,version:1};
const customer={id:randomUUID(),store_id:identity.store_id,name:'Cliente QA',search_key:'cliente qa',phone:'11999999999',email:'cliente@example.test',active:true,version:1,confirmation_state:'confirmed'};
const product={id:randomUUID(),store_id:identity.store_id,name:'Café teste offline',search_key:'cafe teste offline',internal_code:'QA-COFFEE',code_key:'QA-COFFEE',unit:'unit',price_cents:100,cost_cents:5,category_id:category.id,active:true,version:1,barcodes:[]};
let apiAvailable=true,syncAvailable=false,frontier='0',offlineGrantCalls=0,application,page,origin,seed;
let grantedPermissions=permissions;
let healthCalls=0;let pendingHealth;
let displayMetrics;
const resize=async(width,height,zoom=1)=>{
  await application.evaluate(({BrowserWindow},{width,height,zoom})=>{const win=BrowserWindow.getAllWindows()[0];win.setContentSize(width,height);win.webContents.setZoomFactor(zoom)},{width,height,zoom});
  if(displayMetrics)await displayMetrics.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpi,mobile:false});
};
const receipts=new Map(),storeSettings={id:identity.store_id,store_id:identity.store_id,version:1,stock_policy:'permissive',strict_scope:'local_terminal',images_enabled:0};
const records=[{table:'categories',value:category},{table:'customers',value:customer},{table:'products',value:product},{table:'store_settings',value:storeSettings},{table:'stock_balances',value:{store_id:identity.store_id,product_id:product.id,quantity_milli:10000,version:1}}];
const snapshotPage={page:0,records,checksum:syncHashValue(records)},snapshotId=randomUUID();
const manifest={id:snapshotId,...identity,kind:'initial',state:'ready',cut_cursor:'0',created_at:new Date().toISOString(),expires_at:new Date(Date.now()+3600000).toISOString(),schema_version:17,protocol_version:1,event_version:2,device_received_seq:'0',modules:{catalog:1,identity_references:1,stock:1,credit:0,reminders:1},counts:{categories:1,customers:1,products:1,store_settings:1,stock_balances:1},pages:[{page:0,records:records.length,checksum:snapshotPage.checksum}],checksum:syncHashValue([snapshotPage.checksum]),bytes:Buffer.byteLength(JSON.stringify([snapshotPage])),capture_ms:1};
const server=createServer(async(request,response)=>{
  try {
    const path=new URL(request.url,'http://localhost').pathname;
    if(path==='/health'&&loginUX){healthCalls++;if(!pendingHealth){pendingHealth=response;return;}response.writeHead(200,{'content-type':'application/json'});response.end('{}');return;}
    if(path==='/api/v1/auth/offline-grant')offlineGrantCalls++;
    if(!apiAvailable||(!syncAvailable&&!path.startsWith('/api/v1/auth/'))){response.writeHead(503,{'content-type':'application/json'});response.end(JSON.stringify({error:{code:'API_UNAVAILABLE',message:'Teste de indisponibilidade.',request_id:randomUUID(),field_errors:[],retryable:true}}));return;}
    let raw='';for await(const chunk of request)raw+=chunk;const body=raw?JSON.parse(raw):{};
    const wrap=data=>{response.writeHead(200,{'content-type':'application/json'});response.end(JSON.stringify({data,meta:{request_id:randomUUID()}}));};
    if(path==='/api/v1/auth/login'){
      if(networkCut&&++loginCalls===1)await new Promise(done=>setTimeout(done,8000));
      const now=Date.now(),context={...identity,user_id:userId,permissions:grantedPermissions,permissions_version:1,authorization_id:randomUUID(),authorization_origin:'online',authorized_at:new Date(now).toISOString(),expires_at:new Date(now+(body.session_hours??1)*3600000).toISOString()};
      response.setHeader('set-cookie',['venprox_access='+crypto.token()+'; Path=/; HttpOnly','venprox_refresh='+crypto.token()+'; Path=/; HttpOnly']);
      wrap({user:{id:userId,login:'qa',name:'Operador de teste',role:grantedPermissions.includes('users.manage')?'admin':'operator',active:true,permissions_version:1,version:1},context,csrf_token:crypto.token()});
    } else if(path==='/api/v1/auth/offline-grant'){
      if(networkCut&&++grantCallsSlow===1)await new Promise(done=>setTimeout(done,14000));
      if(offlineLogin){const now=Date.now(),context={...identity,user_id:userId,permissions:grantedPermissions,permissions_version:1,authorization_id:randomUUID(),authorization_origin:'offline',authorized_at:new Date(now).toISOString(),expires_at:new Date(now+7*86400000).toISOString()};wrap({authorization:crypto.signGrant(context),expires_at:context.expires_at});}
      else {response.writeHead(409,{'content-type':'application/json'});response.end(JSON.stringify({error:{code:'OFFLINE_DISABLED',retryable:false}}));}
    } else if(path==='/api/v1/auth/logout')wrap({ok:true});
    else if(path==='/api/v1/compatibility')wrap(createGetCompatibility(createCompatibilityPolicy('0.1.0',[1]),'0.1.0')());
    else if(path==='/api/v1/sync/device-state')wrap({...identity,received_seq:frontier,accepted_protocols:[1],sync_enabled:true,local_pending:'unknown'});
    else if(path==='/api/v1/sync/snapshots')wrap(manifest);
    else if(path.endsWith('/pages/0'))wrap(snapshotPage);
    else if(path==='/api/v1/sync/changes')wrap({items:[],next_cursor:'0',retention_floor:'0',has_more:false,protocol_version:1,event_version:2});
    else if(path==='/api/v1/sync/push'){
      const items=body.items.map(event=>{if(receipts.has(event.operation_id))return {...receipts.get(event.operation_id),status:'duplicate',code:'DUPLICATE'};
        const receipt={operation_id:event.operation_id,device_id:event.device_id,device_seq:event.device_seq,payload_hash:event.payload_hash,status:'applied',code:'APPLIED',result:{entity_id:event.payload.sale?.id??event.payload.rule?.id??null,received_at:new Date().toISOString(),reconciliation:'not_applicable'}};
        receipts.set(event.operation_id,receipt);frontier=event.device_seq;return receipt;});wrap({items});
    } else if(path==='/api/v1/sync/status')wrap({accepted:true});
    else {response.writeHead(404);response.end();}
  } catch {response.writeHead(500);response.end();}
});
const until=async(condition,label)=>{const end=Date.now()+25000;while(!await condition()){if(Date.now()>end)throw new Error(label);await new Promise(done=>setTimeout(done,150));}};
const inspect=sql=>{const db=new Database(dbPath,{readonly:true,fileMustExist:true});try{return db.prepare(sql).get();}finally{db.close();}};
const capture=async(name,target=page)=>{
  await target.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await target.getByText('Carregando dados…',{exact:true}).waitFor({state:'hidden'});
  await target.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const handle=await application.browserWindow(target);let png;
  // A resize can invalidate Chromium's first offscreen surface. Retry capture only,
  // never an input or a business command, while the replacement surface is painted.
  for(let attempt=0;attempt<3;attempt++){
    try {png=await handle.evaluate(async win=>(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG().toString('base64'));break;}
    catch(error){if(attempt===2)throw error;await new Promise(done=>setTimeout(done,300));}
  }
  await writeFile(join(output,name),Buffer.from(png,'base64'));
  screenshots.push({name,url:target.url(),viewport:await target.evaluate(()=>({width:innerWidth,height:innerHeight,scale:devicePixelRatio}))});
};
const settle=async()=>{await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));await page.waitForFunction(()=>![...document.querySelectorAll('[role="status"]')].some(node=>node.textContent==='Carregando dados…'));};
try {
  await new Promise(done=>server.listen(0,networkCut?'0.0.0.0':'127.0.0.1',done));origin='http://127.0.0.1:'+server.address().port;
  if(networkCut){
    const name='venprox-offline-proxy-'+randomUUID();
    proxyId=execFileSync('docker',['run','-d','--rm','--name',name,'-p','127.0.0.1::8080','alpine/socat@sha256:c95c67c1b4860a195bb2ea1351cb8388e1ec1bf4636633ccac7e0d19661ed5fe','TCP-LISTEN:8080,fork,reuseaddr','TCP:host.docker.internal:'+server.address().port],{encoding:'utf8',windowsHide:true}).trim();
    const port=execFileSync('docker',['port',proxyId,'8080/tcp'],{encoding:'utf8',windowsHide:true}).trim().split(':').at(-1);
    origin='http://127.0.0.1:'+port;
  }
  seed=SqliteStore.open(dbPath,identity,true);await seed.migrate();await seed.provisionIdentity();
  if(historyUX)seed.database.prepare('INSERT INTO sync_received_rows VALUES(?,?,?)').run('auth_users',userId,JSON.stringify({id:userId,store_id:identity.store_id,name:'Operador QA',active:true,role:'admin',permissions_version:1,version:1}));
  const uow=sqliteBusinessUnitOfWork(seed),clock={now:()=>new Date()},context={...identity,user_id:userId,permissions,permissions_version:1,authorization_origin:'online',authorization_id:randomUUID(),authorized_at:new Date(Date.now()-1000).toISOString(),expires_at:new Date(Date.now()+86400000).toISOString()};
  const deps={unitOfWork:uow,storeId:identity.store_id,deviceId:identity.device_id,local:true,remoteWritesEnabled:false,clock,ids:{generate:randomUUID},hash:businessHash};
  await uow.run(async tx=>{await tx.business.saveCategory(category);await tx.business.saveCustomer(customer);await tx.business.saveProduct(product);await tx.business.saveBalance({store_id:identity.store_id,product_id:product.id,quantity_milli:10000,version:1});});
  await new CashService(deps).open(context,randomUUID(),{opening_cents:0,business_date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),time_zone:'America/Sao_Paulo'});
  await new ReminderService(deps).save(context,randomUUID(),{mode:'create',scope:'future',rule_id:randomUUID(),description:'Conta vencida de teste',amount_cents:1234,due_at:'2026-01-01T10:00',frequency:'once',interval:1,at:'2026-01-01T10:00'});
  await sqliteAuthCache(seed,windowsSecretProtector(`venprox-auth-v1:${identity.store_id}:${identity.device_id}`)).saveDevice({...identity,code:'CX99',device_credential:crypto.token(),grant_public_key:crypto.publicKey(),offline_enabled:false});
  await seed.close();seed=undefined;
  await writeFile(join(base,'backup.key'),randomBytes(32).toString('hex'));
  const config=join(base,'local.env');await writeFile(config,Object.entries({...identity,STORE_ID:identity.store_id,DEVICE_ID:identity.device_id,LOCAL_DATABASE_PATH:dbPath,AUTH_API_ORIGIN:origin,RECOVERY_KEY_FILE:join(base,'backup.key'),LOCAL_BACKUP_DIRECTORY:join(base,'backups'),LOCAL_RECOVERY_DIRECTORY:join(base,'recovery'),LOCAL_SYNC_ENABLED:'true',LOCAL_SYNC_POLL_MS:'1000',NODE_ENV:'test',LOG_LEVEL:'silent'}).filter(([key])=>key!=='store_id'&&key!=='device_id').map(([key,value])=>key+'='+JSON.stringify(value.replaceAll('\\','/'))).join('\n')+'\n');
  const bundle=process.env.VENPROX_PACKAGE_DIRECTORY;
  const clean=Object.fromEntries(Object.entries(process.env).filter(([key])=>! /^(MYSQL_|AUTH_|LOCAL_|VENPROX_|ELECTRON_)/.test(key)));
  const launch=async()=>{
    application=await _electron.launch({executablePath:bundle?join(bundle,'runtime/electron/Venprox.exe'):electron,args:[...(dpi===1?[]:['--force-device-scale-factor='+dpi]),...(bundle?[]:[resolve('dist/apps/native/src/main.js')])],env:{...clean,LOCALAPPDATA:base,...Object.fromEntries(Object.entries((await import('node:util')).parseEnv(await readFile(config,'utf8')))),VENPROX_LOCAL_ENV:config,VENPROX_NODE_PATH:process.execPath,VENPROX_QA_HIDDEN:'true',VENPROX_UI_DATA_DIRECTORY:join(base,'interface')},timeout:25000});
    page=await application.firstWindow();page.setDefaultTimeout(networkCut?65000:15000);
    if(searchLists)await application.evaluate(({ipcMain})=>{
      globalThis.qaSearchCalls=[];
      const original=ipcMain._invokeHandlers.get('venprox:command');
      ipcMain.removeHandler('venprox:command');
      ipcMain.handle('venprox:command',(event,value)=>{if(value?.type==='catalog.search')globalThis.qaSearchCalls.push({entity:value.entity_type,q:value.query?.q??''});return original(event,value)});
    });
  };
  await launch();
  await page.getByLabel('Login',{exact:true}).waitFor();
  if(loginUX){const denied=await page.evaluate(()=>window.venprox['auth.saveRemembered']({remember:true,login:'qa',password:'Unauthorized-secret!'}));assert.equal(denied.error.code,'AUTHENTICATION_REQUIRED');assert.equal((await import('node:fs')).existsSync(join(base,'interface','remembered-login.bin')),false);checks.push('credentials_not_saved_before_authentication');assert.ok(healthCalls>=1);assert.ok(pendingHealth&&!pendingHealth.writableEnded);pendingHealth.writeHead(200,{'content-type':'application/json'});pendingHealth.end('{}');await page.getByLabel('Lembrar neste computador',{exact:true}).check();checks.push('health_started_before_login_and_did_not_block_form');}
  await capture('T00-login.png');
  // Window stays hidden; capturePage verifies the Electron renderer without affecting the user's desktop.
  const login=async()=>{await page.getByLabel('Login',{exact:true}).fill('qa');await page.getByLabel('Senha',{exact:true}).fill('QA-lab-password-only!');await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.getByRole('navigation',{name:'Menu principal'}).waitFor();};
  const firstLoginAt=Date.now();await login();await page.locator('.reminder-toast').waitFor();
  if(networkCut){const status=await page.evaluate(()=>window.venprox['device.getStatus']({}));assert.equal(status.data.offline_enabled,true,'Offline grant must be prepared even when issuance takes 14 seconds');assert.ok(status.data.offline_expires_at);assert.ok(Date.now()-firstLoginAt>=20000);checks.push('slow_grant_14s_and_login_over_20s_prepared_offline');}

  if(loginUX){const encrypted=await readFile(join(base,'interface','remembered-login.bin'),'utf8');assert.equal(encrypted.includes('QA-lab-password-only!'),false);checks.push('remembered_credentials_encrypted_after_successful_login');}

  if(dpi!==1){displayMetrics=await page.context().newCDPSession(page);await resize(1366,768);}
  const actualDpi=await page.evaluate(()=>devicePixelRatio);
  assert.ok(Math.abs(actualDpi-dpi)<0.02,'Renderer scale: expected '+dpi+', received '+actualDpi);
  checks.push('renderer_device_scale_'+dpi);
  assert.ok(Math.abs((await page.locator('.sidebar').boundingBox()).width-228.8)<1);
  await resize(1366,768);
  await capture('T01-vendas.png');
  for(const [name,label] of [['T15-clientes','Clientes'],['T10-produtos','Produtos'],['T13-estoque','Estoque'],['T19-contas','Contas a Pagar'],['T07-caixa','Caixa'],['T21-relatorios','Relatórios'],['T22-configuracoes','Configurações']]){
    await page.getByRole('link',{name:label,exact:true}).click();await settle();await capture(name+'.png');
  }
  await page.getByRole('link',{name:'Envios e suporte',exact:true}).click();await settle();await capture('T23-envios.png');
  await page.getByRole('link',{name:'Produtos',exact:true}).click();await settle();
  await page.getByRole('button',{name:'Novo produto',exact:true}).click();await capture('T11-produto.png');await page.getByRole('dialog').press('Escape');
  await page.getByRole('link',{name:'Clientes',exact:true}).click();await settle();
  await page.getByRole('button',{name:'Novo cliente',exact:true}).click();await capture('T16-cliente.png');await page.getByRole('dialog').press('Escape');
  if(phase==='depois'){
    await page.getByRole('link',{name:'Produtos',exact:true}).click();await settle();
    await page.getByRole('row').filter({hasText:'Café teste offline'}).click();await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowUp');await page.getByRole('row').filter({hasText:'Café teste offline'}).dblclick();await page.getByRole('dialog',{name:'Editar produto',exact:true}).waitFor();await page.getByRole('dialog').press('Escape');checks.push('catalog_f2_edits_selected_product');
    await page.getByRole('button',{name:'Novo produto',exact:true}).click();
    await page.getByLabel('Nome',{exact:true}).fill('Produto unidade QA');
    await page.getByLabel('Código interno',{exact:true}).fill('QA-UNIT');
    await page.getByLabel('Unidade',{exact:true}).selectOption('kg');
    await page.getByRole('dialog').getByLabel('Categoria',{exact:true}).selectOption(category.id);
    await page.getByLabel('Preço (R$)',{exact:true}).fill('2,50');
    await page.getByLabel('Códigos de barras separados por vírgula (opcional)',{exact:true}).fill('000123, 000456');
    await capture('T11-produto-preenchido.png');
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    const created=inspect("SELECT unit,category_id,price_cents FROM products WHERE internal_code='QA-UNIT'");
    assert.equal(created.unit,'kg');assert.equal(created.category_id,category.id);assert.equal(created.price_cents,250);checks.push('product_unit_category_price_persisted');
    await page.getByRole('link',{name:'Gerenciar categorias',exact:true}).click();await settle();await capture('T12-categorias.png');
    const countBefore=inspect('SELECT COUNT(*) AS n FROM operation_outbox').n;
    const future=page.getByRole('button',{name:/^Nova categoria/});await future.click();await page.getByRole('dialog',{name:'Nova categoria',exact:true}).waitFor();
    await capture('T12-categoria-formulario.png');await page.getByRole('dialog',{name:'Nova categoria',exact:true}).getByRole('button',{name:'Voltar',exact:true}).click();await future.waitFor();
    assert.equal(await future.evaluate(element=>element===document.activeElement),true);
    assert.equal(inspect('SELECT COUNT(*) AS n FROM operation_outbox').n,countBefore);checks.push('category_form_cancel_no_mutation_focus_restored');
    await page.getByRole('button',{name:'Concluir',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    await page.getByRole('link',{name:'Clientes',exact:true}).click();await settle();
    if(searchLists){await page.getByLabel('Buscar cliente',{exact:true}).fill('Cl');await page.waitForTimeout(400);assert.equal(await page.getByRole('row').filter({hasText:'Cliente QA'}).count(),0);await page.getByLabel('Buscar cliente',{exact:true}).fill('Cliente');await page.getByRole('row').filter({hasText:'Cliente QA'}).waitFor();await capture('foco-composto-cliente.png');await page.getByLabel('Buscar cliente',{exact:true}).fill('');await page.getByRole('row').filter({hasText:'Cliente QA'}).waitFor();}
    await page.getByRole('button',{name:'Editar',exact:true}).click();await page.getByLabel('Telefone (opcional)',{exact:true}).fill('11abc988887777');
    assert.equal(await page.getByLabel('Telefone (opcional)',{exact:true}).inputValue(),'(11) 98888-7777');
    await page.getByLabel('E-mail (opcional)',{exact:true}).fill('atualizado@example.test');
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(inspect('SELECT phone,email FROM customers LIMIT 1').phone,'11988887777');checks.push('customer_phone_email_preserved');
    if(catalogUX)await checkCatalog({page,capture,settle,checks});
    await page.getByRole('button',{name:'Fiado',exact:true}).click();await page.getByRole('heading',{name:'Fiado manual',exact:true}).waitFor();await capture('T17-fiado.png');
    await page.getByRole('link',{name:'Estoque',exact:true}).click();await settle();
    await page.getByRole('row').filter({hasText:'Café teste offline'}).getByRole('button',{name:'Entrada ou contagem',exact:true}).click();
    assert.equal(await page.getByRole('dialog').getByLabel('Tipo',{exact:true}).inputValue(),'entry');
    await page.getByLabel('Quantidade inteira',{exact:true}).fill('2');await page.getByLabel('Motivo',{exact:true}).fill('Entrada de QA visual');await capture('T14-entrada.png');
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(inspect("SELECT quantity_milli FROM stock_balances WHERE product_id='"+product.id+"'").quantity_milli,12000);checks.push('stock_entry_default_matches_visible_selection');
    await page.getByRole('link',{name:'Caixa',exact:true}).click();await settle();
    for(const [label,amount] of [['Suprimento','1,23'],['Sangria','0,23']]){
      await page.getByRole('button',{name:label,exact:true}).click();
      await page.getByLabel('Valor em dinheiro (R$)',{exact:true}).fill(amount);await page.getByLabel('Motivo',{exact:true}).fill('Movimento de QA visual');
      await capture('T08-'+label.toLowerCase()+'.png');await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    }
    checks.push('cash_supply_withdrawal_persisted');
    await page.getByRole('link',{name:'Contas a Pagar',exact:true}).click();await settle();
    await page.getByRole('button',{name:'Nova conta para lembrar',exact:true}).click();await capture('T20-lembrete.png');await page.getByRole('dialog').press('Escape');
    await page.getByRole('link',{name:'Configurações',exact:true}).click();await page.getByRole('button',{name:'Impressão',exact:true}).click();
    await page.getByLabel('Papel para impressão manual',{exact:true}).selectOption('58mm');await capture('T22-impressao.png');
    for(const featureName of ['Imprimir comprovante após cada venda']){
      await page.getByRole('button',{name:new RegExp('^'+featureName)}).click();await page.getByRole('dialog').waitFor();await page.getByRole('button',{name:'Entendi',exact:true}).click();
    }
    await page.getByRole('button',{name:'Envio e dados',exact:true}).click();await capture('T22-envio-dados.png');
    await page.getByRole('button',{name:/^Abrir assistente de recuperação/}).click();await capture('T24-assistente-futuro.png');await page.getByRole('button',{name:'Entendi',exact:true}).click();
    checks.push('printing_recovery_future_not_executed');
  }
  await page.getByRole('link',{name:'Vendas',exact:true}).click();await settle();
  await capture('experience-sales-toast.png');
  await page.getByRole('link',{name:'Configurações',exact:true}).click();await page.locator('.reminder-toast').waitFor();
  if(phase==='depois')await page.getByRole('button',{name:'Terminal',exact:true}).click();
  await page.getByLabel('Duração do login',{exact:true}).selectOption('24');await page.getByRole('button',{name:'Salvar duração',exact:true}).click();
  await until(()=>inspect('SELECT session_hours FROM terminal_settings').session_hours===24,'Duração não persistiu');
  await page.getByLabel('Duração do login',{exact:true}).waitFor();
  await capture('experience-session-settings.png');
  await page.getByRole('link',{name:'Vendas',exact:true}).click();if(!networkCut)apiAvailable=false;
  if(offlineLogin){
    if(!networkCut){await page.getByRole('button',{name:'Sair',exact:true}).click();await page.getByLabel('Login',{exact:true}).waitFor();}
    await application.close();
    if(networkCut){execFileSync('docker',['pause',proxyId],{windowsHide:true});checks.push('docker_tcp_connection_cut_after_full_app_close');}
    await launch();await page.getByLabel('Login',{exact:true}).waitFor();
    if(loginUX){await until(async()=>await page.getByLabel('Senha',{exact:true}).inputValue()==='QA-lab-password-only!','Remembered password not restored');assert.equal(await page.getByLabel('Login',{exact:true}).inputValue(),'qa');await page.getByLabel('Lembrar neste computador',{exact:true}).uncheck();await until(async()=>!(await import('node:fs')).existsSync(join(base,'interface','remembered-login.bin')),'Remembered file not removed');checks.push('remember_restored_after_restart_and_uncheck_deleted_credentials');}

    await page.getByLabel('Login',{exact:true}).fill('qa');await page.getByLabel('Senha',{exact:true}).fill('Wrong-password-only!');await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByText(/Login ou senha offline inválidos/).waitFor();assert.equal(await page.locator('.sidebar').count(),0);
    await capture('offline-senha-incorreta.png');await login();
    const session=await page.evaluate(()=>window.venprox['auth.getContext']({}));
    assert.equal(session.data.context.authorization_origin,'offline');assert.ok(Date.parse(session.data.session_expires_at)<Date.parse(session.data.context.expires_at));
    await page.getByRole('link',{name:'Configurações',exact:true}).click();await page.getByRole('button',{name:'Usuário e permissões',exact:true}).click();await page.getByText(/Login offline · sessão válida até/).waitFor();await capture('offline-sessao.png');
    await page.getByRole('button',{name:'Terminal',exact:true}).click();await page.getByText(/Seu acesso offline está preparado neste computador até/).waitFor();await capture('offline-prazos.png');
    await page.getByRole('link',{name:'Vendas',exact:true}).click();
    checks.push('offline_login_after_full_restart_wrong_password_denied_session_and_grant_deadlines_separate');
  }
  if(searchLists)await application.evaluate(()=>{globalThis.qaSearchCalls=[]});
  await page.getByRole('link',{name:'Nova venda',exact:true}).click();await page.getByLabel('Buscar produto',{exact:true}).waitFor();
  if(searchLists){
    assert.equal(await page.getByText('Produtos disponíveis neste terminal',{exact:true}).count(),0);
    await page.getByLabel('Buscar produto',{exact:true}).fill('QA');
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.catalog-result').count(),0);
    await page.getByLabel('Buscar produto',{exact:true}).fill('');
    assert.deepEqual(await application.evaluate(()=>globalThis.qaSearchCalls),[]);
    await capture('venda-sem-consulta-inicial.png');
    checks.push('checkout_no_initial_products_and_two_characters_no_results');
  }
  assert.equal(await page.locator('.sidebar').count(),0);
  if(offlineLogin){assert.equal(await page.locator('.reminder-toast').count(),0);checks.push('delivered_reminder_not_repeated_after_restart');}
  else await page.locator('.reminder-toast').waitFor();
  await capture('experience-dedicated-sale.png');
  if(phase==='depois'){
    assert.ok(await page.getByRole('complementary').getByText('R$ 0,00',{exact:true}).count()>0);
    await page.getByText('Buscar cliente pelo nome',{exact:true}).click();await page.getByLabel('Nome do cliente',{exact:true}).fill('Cliente QA');
    if(searchLists){await page.getByRole('button',{name:'Selecionar cliente Cliente QA',exact:true}).waitFor();if(loginUX){const button=page.getByRole('button',{name:'Selecionar cliente Cliente QA',exact:true});assert.equal(await button.innerText(),'Selecionar');assert.equal(await page.getByRole('button',{name:'Primeiros clientes',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Próximos clientes',exact:true}).count(),0);await capture('clientes-resultados-compactos.png');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await button.click();assert.equal(await page.locator('.checkout-customer-search').evaluate(node=>node.open),false);checks.push('compact_customer_button_no_pagination_selection_closes_search');}else await page.getByRole('row').filter({hasText:'Cliente QA'}).dblclick();assert.equal(await page.getByRole('combobox').inputValue(),customer.id);checks.push('customer_search_results_visible_and_double_click_selects')}else await page.getByRole('combobox').selectOption(customer.id);
    await page.getByLabel('Buscar produto',{exact:true}).fill('QA-COFFEE');await page.getByRole('button',{name:/Café teste offline/}).waitFor();await page.getByLabel('Buscar produto',{exact:true}).press('Enter');
    checks.push('customer_search_selection_keyboard_product_entry');
  }else await page.getByRole('button',{name:/Café teste offline/}).click();
  await page.getByRole('cell',{name:'Café teste offline',exact:true}).waitFor();
  if(loginUX){const remove=page.getByRole('button',{name:'Remover Café teste offline',exact:true});await remove.hover();assert.equal(await remove.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(237, 240, 242)');await capture('remover-hover.png');checks.push('remove_hover_light_gray_rounded');}

  await page.getByLabel('Buscar produto',{exact:true}).press('F2');await page.getByLabel('Valor em Dinheiro',{exact:true}).waitFor();
  if(phase==='depois'){await page.getByLabel('Valor em Dinheiro',{exact:true}).fill('0,50');await page.getByLabel('Valor em Pix',{exact:true}).fill('0,50');}
  await capture('T03-pagamento.png');
  await page.getByLabel('Valor em Dinheiro',{exact:true}).press('F2');await page.getByRole('heading',{name:'Venda feita com sucesso!!',exact:true}).waitFor();
  await capture('T04-confirmacao.png');
  assert.equal(inspect('SELECT COUNT(*) AS n FROM sales').n,1);
  if(phase==='depois'){assert.equal(inspect('SELECT COUNT(*) AS n FROM sale_payments').n,2);checks.push('mixed_cash_pix_payment_committed_once');}
  assert.ok(inspect("SELECT COUNT(*) AS n FROM operation_outbox WHERE state='pending'").n>0);
  assert.equal(await page.locator('.sidebar').count(),0);
  await page.getByRole('button',{name:'Voltar ao histórico',exact:true}).click();await page.locator('.sidebar').waitFor();
  if(phase==='depois'){
    await page.locator('a[id^="sale-link-"]').first().waitFor();await capture('T01-historico-preenchido.png');
    if(catalogUX)await checkSalesReset({page,capture,settle,checks});
    if(historyUX){
      const number=inspect('SELECT number FROM sales').number;
      const search=page.getByLabel('Buscar venda',{exact:true});
      await search.fill(number);await page.getByRole('link',{name:number,exact:true}).waitFor();
      assert.equal(await search.evaluate(node=>node===document.activeElement),true);
      await page.getByLabel('Pagamento das vendas',{exact:true}).selectOption('mixed');await settle();await page.getByRole('link',{name:number,exact:true}).waitFor();
      await page.getByRole('cell',{name:'Misto',exact:true}).waitFor();assert.ok(await page.getByRole('cell',{name:'Misto',exact:true}).locator('svg').count());
      assert.ok(await page.locator('tbody').getByText('Café teste offline',{exact:false}).count());
      await capture('vendas-busca-pagamento-misto.png');
      await page.getByLabel('Pagamento das vendas',{exact:true}).selectOption('credit');await page.getByRole('heading',{name:'Nenhuma venda encontrada',exact:true}).waitFor();
      await page.getByLabel('Pagamento das vendas',{exact:true}).selectOption('');await page.getByRole('link',{name:number,exact:true}).waitFor();
      await search.fill('Operador QA');await page.getByRole('link',{name:number,exact:true}).waitFor();await search.fill('Café teste');await page.getByRole('link',{name:number,exact:true}).waitFor();
      await search.fill('');await page.getByLabel('Ordenar vendas',{exact:true}).selectOption('oldest');await settle();await page.getByLabel('Ordenar vendas',{exact:true}).selectOption('newest');await settle();
      checks.push('history_global_search_payment_mixed_icon_and_order');
    }

    if(searchLists)await page.locator('tbody tr').filter({has:page.locator('a[id^="sale-link-"]')}).first().dblclick();else await page.locator('a[id^="sale-link-"]').first().click();await settle();await capture('T05-detalhe.png');
    if(historyUX){const panel=page.getByRole('region',{name:'Comprovante não fiscal'});const select=panel.getByRole('combobox');const actions=panel.locator('.receipt-actions');const a=await select.boundingBox(),b=await actions.boundingBox();assert.ok(b.y-a.y-a.height>=3);assert.ok(parseFloat(await select.evaluate(node=>getComputedStyle(node).paddingRight))>=30);await select.scrollIntoViewIfNeeded();assert.ok((await select.evaluate(node=>getComputedStyle(node).backgroundImage)).includes('svg'));await capture('comprovante-espaco-papel.png');checks.push('receipt_vertical_gap_and_select_chevron_padding');}
    await page.getByRole('button',{name:'Ver comprovante',exact:true}).click();await page.getByRole('dialog',{name:'Prévia do comprovante',exact:true}).waitFor();await capture('T05-comprovante.png');
    assert.ok((await page.locator('.receipt-preview').innerText()).includes('Café teste offline'));await page.getByRole('button',{name:'Fechar prévia',exact:true}).click();checks.push('receipt_preview_from_saved_sale');
    await page.getByRole('link',{name:'Voltar ao histórico',exact:true}).click();
    await page.locator('a[id^="sale-link-"]').first().waitFor();assert.equal(await page.locator('a[id^="sale-link-"]').first().evaluate(element=>element===document.activeElement),true);checks.push('sale_detail_restores_focus');
  }
  assert.equal(await page.locator('.real-error').count(),0);
  await page.getByRole('button',{name:'Sair',exact:true}).click();await page.getByLabel('Login',{exact:true}).waitFor();
  await page.getByLabel('Login',{exact:true}).fill('qa');await page.getByLabel('Senha',{exact:true}).fill('QA-lab-password-only!');await page.getByRole('button',{name:'Entrar',exact:true}).click();
  if(offlineLogin){
    await page.getByRole('navigation',{name:'Menu principal'}).waitFor();
    await page.getByRole('button',{name:'Sair',exact:true}).click();await page.getByLabel('Login',{exact:true}).waitFor();
  } else {
    await page.getByText(phase==='antes'?'Não foi possível entrar. Confira a conexão e tente novamente.':'Este terminal ainda não recebeu uma autorização offline. Conecte-se e entre online para prepará-lo.',{exact:true}).waitFor();assert.equal(await page.locator('.sidebar').count(),0);
  }
  if(networkCut){execFileSync('docker',['unpause',proxyId],{windowsHide:true});checks.push('docker_tcp_connection_restored_after_offline_login_and_sale');}
  apiAvailable=true;syncAvailable=true;await login();
  const auth=await page.evaluate(()=>window.venprox['auth.getContext']({}));
  assert.equal(Date.parse(auth.data.context.expires_at)-Date.parse(auth.data.context.authorized_at),86400000);
  await until(()=>inspect("SELECT COUNT(*) AS n FROM operation_outbox WHERE state='pending'").n===0,'Retentativa automática não confirmou a fila');
  assert.equal(inspect('SELECT COUNT(*) AS n FROM sales').n,1);assert.ok(phase==='antes'?offlineGrantCalls===0:offlineGrantCalls>=2);
  if(offlineLogin){const saleOrigin=JSON.parse(inspect("SELECT authorization_context FROM operation_outbox WHERE event_type='sale.completed'").authorization_context);assert.equal(saleOrigin.authorization_origin,'offline');checks.push('sale_committed_with_signed_offline_origin_and_synchronized_once');}
  if(phase==='antes'){
    // Finish the same operational baseline with the unchanged, archived package.
    await page.getByRole('link',{name:'Vendas',exact:true}).click();await settle();if(searchLists)await page.locator('tbody tr').filter({has:page.locator('a[id^="sale-link-"]')}).first().dblclick();else await page.locator('a[id^="sale-link-"]').first().click();await settle();await capture('T05-detalhe.png');
    await page.getByRole('button',{name:'Ver comprovante',exact:true}).click();await page.getByRole('dialog',{name:'Prévia do comprovante',exact:true}).waitFor();await capture('T05-comprovante.png');await page.getByRole('button',{name:'Fechar prévia',exact:true}).click();
    await page.getByRole('button',{name:'Cancelar integralmente e restituir',exact:true}).click();await page.getByLabel('Motivo',{exact:true}).fill('Revisão da base estável');await page.getByLabel('Dinheiro (R$)',{exact:true}).fill('1,00');await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    await page.getByRole('link',{name:'Caixa',exact:true}).click();await settle();
    for(const [label,amount] of [['Suprimento','1,23'],['Sangria','0,23']]){await page.getByRole('button',{name:label,exact:true}).click();await page.getByLabel('Valor em dinheiro (R$)',{exact:true}).fill(amount);await page.getByLabel('Motivo',{exact:true}).fill('Base estável de QA');await capture('T08-'+label.toLowerCase()+'.png');await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});}
    await page.getByRole('button',{name:'Conferir e fechar',exact:true}).click();await capture('T09-fechamento.png');await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(inspect('SELECT COUNT(*) AS n FROM cash_closures').n,1);assert.equal(inspect('SELECT COUNT(*) AS n FROM sale_reversals').n,1);
    await page.getByRole('link',{name:'Vendas',exact:true}).click();await settle();await page.getByRole('link',{name:'Nova venda',exact:true}).click();await page.getByLabel('Dinheiro inicial (R$)',{exact:true}).waitFor();await capture('T06-abertura-antes-venda.png');await page.getByRole('button',{name:'Voltar',exact:true}).click();
    await page.getByRole('link',{name:'Relatórios',exact:true}).click();await settle();await capture('T21-relatorio-apos-estorno.png');
    await page.getByRole('link',{name:'Configurações',exact:true}).click();await page.getByRole('link',{name:'Envios e suporte',exact:true}).click();await page.getByRole('button',{name:'Gerar cópia criptografada',exact:true}).click();await page.getByRole('button',{name:'Validar em área isolada',exact:true}).click();await page.getByText(/restauração isolada conferida/).waitFor();await capture('T24-copia-validada.png');
    checks.push('stable_baseline_receipt_reversal_cash_stock_views_and_recovery');
    await until(()=>inspect("SELECT COUNT(*) AS n FROM operation_outbox WHERE state='pending'").n===0,'Stable baseline final synchronization');
  }
  if(phase==='depois'){
    await page.getByRole('link',{name:'Configurações',exact:true}).click();await settle();
    await page.getByRole('link',{name:'Envios e suporte',exact:true}).click();await settle();
    await page.getByRole('button',{name:'Inspecionar base local',exact:true}).click();await page.getByText(/contador coerente/).waitFor();
    await page.getByRole('button',{name:'Gerar cópia criptografada',exact:true}).click();
    await page.getByRole('button',{name:'Validar em área isolada',exact:true}).click();await page.getByText(/restauração isolada conferida/).waitFor();await capture('T24-copia-validada.png');checks.push('encrypted_copy_validated_without_replacing_database');
    await page.getByRole('link',{name:'Vendas',exact:true}).click();await settle();
    await page.locator('a[id^="sale-link-"]').first().click();await settle();
    await page.getByRole('button',{name:'Cancelar integralmente e restituir',exact:true}).click();
    await page.getByLabel('Motivo',{exact:true}).fill('Cancelamento de QA visual');await page.getByLabel('Dinheiro (R$)',{exact:true}).fill('0,50');await page.getByLabel('Pix (R$)',{exact:true}).fill('0,50');
    await capture('T05-cancelamento.png');await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog',{name:'Restituição integral',exact:true}).waitFor({state:'hidden'});
    assert.equal(inspect('SELECT COUNT(*) AS n FROM sale_reversals').n,1);checks.push('authorized_reversal_preserves_original_sale');
    await page.getByRole('link',{name:'Voltar ao histórico',exact:true}).click();await settle();
    await page.getByRole('link',{name:'Caixa',exact:true}).click();await settle();
    await page.getByRole('button',{name:'Conferir e fechar',exact:true}).click();await page.getByRole('dialog').waitFor();await capture('T09-fechamento.png');
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(inspect('SELECT COUNT(*) AS n FROM cash_closures').n,1);await capture('T07-caixa-fechado.png');checks.push('cash_closure_preserved');
    await page.getByRole('link',{name:'Vendas',exact:true}).click();await settle();await page.getByRole('link',{name:'Nova venda',exact:true}).click();
    await page.getByLabel('Dinheiro inicial (R$)',{exact:true}).waitFor();await capture('T06-abertura-antes-venda.png');
    await page.getByLabel('Dinheiro inicial (R$)',{exact:true}).fill('0,00');await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.getByLabel('Buscar produto',{exact:true}).waitFor();checks.push('closed_cash_opens_before_checkout');
    await page.getByRole('link',{name:'Voltar ao histórico',exact:true}).click();await settle();
    await page.getByRole('link',{name:'Relatórios',exact:true}).click();await settle();
    await page.getByLabel('Agrupar',{exact:true}).selectOption('hour');await page.getByRole('heading',{name:'Movimento por hora',exact:true}).waitFor();await capture('T21-relatorio-apos-estorno.png');
    const report=await page.evaluate(async()=>window.venprox['query.summary']({query:{from:new Date(Date.now()-86400000).toISOString(),to:new Date(Date.now()+86400000).toISOString(),time_zone:'America/Sao_Paulo',group:'day'}}));
    assert.equal(report.data.gross_sales_cents,100);assert.equal(report.data.refunds_cents,100);assert.equal(report.data.net_movement_cents,0);checks.push('report_gross_refund_net_preserved');
    if(creditUX){apiAvailable=false;syncAvailable=false;await checkCredit({page,capture,settle,inspect,checks});apiAvailable=true;syncAvailable=true;}
    if(paymentCatalogUX){apiAvailable=false;syncAvailable=false;await checkPaymentCatalog({page,capture,settle,inspect,checks,resize});apiAvailable=true;syncAvailable=true;}
    for(const [width,height,zoom] of [[1366,768,1],[1920,1080,1],[1366,768,1.25],[1366,768,1.5],[1000,700,1]]){
      await resize(width,height,zoom);
      await capture('resolucao-'+width+'x'+height+'-zoom-'+zoom+'.png');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal page overflow at '+width+'x'+height+' / '+zoom);
    }
    checks.push('layout_1366_1920_minimum_and_zoom_100_125_150_no_page_overflow');
    await resize(1366,768);
    await until(()=>inspect("SELECT COUNT(*) AS n FROM operation_outbox WHERE state='pending'").n===0,'Final operations were not synchronized');
    await page.getByRole('button',{name:'Sair',exact:true}).click();await page.getByLabel('Login',{exact:true}).waitFor();
    grantedPermissions=permissions.filter(permission=>!['catalog.write','costs.read','settings.manage','users.manage','recovery.manage','devices.manage','sales.reverse','cash.close','cash.adjust','stock.adjust'].includes(permission));
    await login();await page.getByRole('link',{name:'Produtos',exact:true}).click();await settle();
    assert.equal(await page.getByRole('button',{name:'Novo produto',exact:true}).count(),0);assert.equal(await page.getByRole('columnheader',{name:'Custo',exact:true}).count(),0);
    await page.getByRole('link',{name:'Configurações',exact:true}).click();await page.getByRole('button',{name:'Estoque',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Alterar política de estoque',exact:true}).count(),0);
    const denied=await page.evaluate(async()=>{const settings=await window.venprox['settings.get']({});return window.venprox['settings.change']({intention_id:crypto.randomUUID(),input:{expected_version:settings.data.store.version,stock_policy:'require_stock',strict_scope:'local_terminal'}})});
    assert.equal(denied.error.code,'PERMISSION_DENIED');await capture('T22-operador-sem-permissao.png');checks.push('operator_ui_and_service_permissions_preserved');
  }
  await page.getByRole('link',{name:'Produtos',exact:true}).click();assert.equal(await page.locator('.reminder-toast').count(),0);
  await writeFile(join(output,'journey-proof.json'),JSON.stringify({tested_at:new Date().toISOString(),phase,packaged:Boolean(bundle),package_directory:bundle??null,global_toast_before_bills_route:true,toast_survives_navigation_and_checkout:true,sidebar_width:228.8,dedicated_checkout:true,history_restores_sidebar:true,session_hours_persisted:24,new_online_session_hours:24,offline_login_blocked:!offlineLogin,offline_login_enabled:offlineLogin,offline_grant_days:offlineLogin?7:0,offline_grant_requests:offlineGrantCalls,sale_committed_offline:true,automatic_retry_confirmed:true,sales_after_retry:1,server_receipts:receipts.size,checks,screenshots},null,2));
  console.log('Experiência aprovada: toast global, barra 30%, checkout dedicado, sessão 24h, venda offline e reenvio sem duplicar.');
} catch(error) {if(page&&!page.isClosed()){
  console.error('UI_FAILURE_DETAILS',await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.endsWith(':intents')).flatMap(key=>JSON.parse(localStorage.getItem(key)??'[]').map(item=>({type:item.type})))).catch(()=>[]));
  console.error((await page.locator('body').innerText()).slice(0,4500));await capture('experience-failure.png').catch(()=>{});}throw error;}
finally {if(proxyId){try{execFileSync('docker',['unpause',proxyId],{windowsHide:true,stdio:'ignore'})}catch{}try{execFileSync('docker',['rm','-f',proxyId],{windowsHide:true,stdio:'ignore'})}catch{}}await application?.close().catch(()=>{});await seed?.close();server.closeAllConnections();await new Promise(done=>server.close(done));const target=await realpath(base);assert.ok(target.toLowerCase().startsWith(resolve(tmpdir(),'venprox-offline-experience-').toLowerCase()),'Cleanup outside isolated QA directory refused');await rm(target,{recursive:true,force:true});}


