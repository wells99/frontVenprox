import { ServiceError, type Client } from './client';
import { canConfirmCatalog } from './catalog-save';
import { syncManually } from './manual-sync';
import type { Proposal, Settings, SettingsRequest } from './models';
import { settingsSaveMessage } from './settings-state';
import {reportSettingsActivity} from './settings-activity';

type Policy = Settings['store']['stock_policy'];
type Decision = {action:'accept_proposal'|'reject_proposal'|'reapply_proposal';reason:string;policy?:Policy;version?:number};
type Marker = {resolution_id:string};
const active = new WeakSet<Client>();
const jobs = new WeakMap<Client,Promise<void>>();
const unresolved = (request:SettingsRequest) => !['confirmed','rejected'].includes(request.state);
export const hasSettingsRequest = (settings:Settings) => !settings.requests || settings.requests.items.some(unresolved);
const pendingMessage = 'Solicitação preservada. A política vigente continua valendo; use Concluir solicitação quando houver conexão e autorização online.';
const conflictMessage = 'A versão da loja mudou. Revise a política vigente e a solicitada antes de decidir.';
async function exclusive<T>(client:Client,work:()=>Promise<T>) {
  if(active.has(client)||jobs.has(client)) throw new ServiceError('SETTINGS_ACTION_BUSY');
  active.add(client);try{return await work();}finally{active.delete(client);}
}
const sync = (client:Client) => syncManually(client,new AbortController().signal);
function completed(settings:Settings,id:string,marker?:Marker) {
  const request=settings.requests?.items.find(r=>r.intention_id===id);
  if(!request||unresolved(request)||marker&&request.resolution_id!==marker.resolution_id)return null;
  return request.state==='confirmed'?'Política confirmada e recebida neste terminal.':'Proposta rejeitada. A política confirmada da loja foi mantida.';
}
async function conclude(client:Client,id:string,decision:Decision,progress?:(message:string)=>void) {
  const context=client.context;
  const check=()=>{if(!context||client.context!==context)throw new ServiceError('AUTHENTICATION_REQUIRED');};
  if(!canConfirmCatalog(client,'settings'))return pendingMessage;
  const markers=()=>client.remember<Record<string,Marker>>('settings-decisions')??{};
  try {
    // Recover a lost local save response before creating any administrative decision.
    const save=client.pending().find(item=>item.type==='settings.change'&&item.body.intention_id===id);
    if(save)await client.retry(save);
    check();progress?.('Enviando a solicitação de política. A regra vigente continua valendo.');
    await sync(client);
    check();progress?.('Conferindo a versão da loja e a autorização.');
    const key='settings-resolution:'+id;
    const frozen=client.pending().find(item=>item.key===key);
    if(frozen){
      const result=await client.retry<{id:string}>(frozen);
      check();
      client.remember('settings-decisions',{...markers(),[id]:{resolution_id:result.id}});
    }
    const settings=await client.call<Settings>('settings.get');
    check();
    const marker=markers()[id],done=completed(settings,id,marker);
    if(done){const next=markers();delete next[id];client.remember('settings-decisions',next);return done;}
    if(!marker) {
      const request=settings.requests?.items.find(r=>r.intention_id===id);
      if(!request)throw new ServiceError('SETTINGS_STATUS_UNAVAILABLE');
      if(decision.action==='accept_proposal'&&(request.state==='conflict'||settings.store.version!==request.base_version))return conflictMessage;
      if(decision.action==='reapply_proposal'&&settings.store.version!==decision.version)return conflictMessage;
      if(!decision.reason.trim())throw new ServiceError('SYNC_RESOLUTION_REASON_REQUIRED');
      const result=await client.mutate<{id:string}>('sync.submitResolution',{
        operation_id:id,expected_version:1,action:decision.action,reason:decision.reason.trim(),
        ...(decision.action==='reapply_proposal'?{expected_entity_version:decision.version,patch:{stock_policy:decision.policy,strict_scope:'local_terminal'}}:{}),
      },key);
      check();
      // A receipt is not proof of application. Remember it across reloads until the replica proves the outcome.
      client.remember('settings-decisions',{...markers(),[id]:{resolution_id:result.id}});
    }
    progress?.('Decisão enviada. Aguardando receber a política confirmada neste terminal.');
    await sync(client);check();
    const settingsResult=await client.call<Settings>('settings.get');check();
    const result=completed(settingsResult,id,markers()[id]);
    if(result){const next=markers();delete next[id];client.remember('settings-decisions',next);return result;}
    return 'Decisão enviada. Aguardando receber o desfecho neste terminal; use Concluir solicitação para consultar novamente.';
  }catch(error){
    if(error instanceof ServiceError&&['CATALOG_VERSION_CONFLICT','SYNC_RESOLUTION_VERSION_CONFLICT'].includes(error.code))return conflictMessage;
    // Frozen intentions and acknowledged decision markers survive all uncertain responses.
    return pendingMessage;
  }
}
function inBackground(client:Client,id:string,decision:Decision){
  const context=client.context;
  reportSettingsActivity(client,'running','Solicitação salva neste terminal. Enviando e confirmando em segundo plano.');
  const job=conclude(client,id,decision,message=>{if(client.context===context)reportSettingsActivity(client,'running',message);}).then(message=>{
    if(client.context!==context)return;
    reportSettingsActivity(client,message.startsWith('Política confirmada')||message.startsWith('Proposta rejeitada')?'done':message===conflictMessage?'attention':'pending',message);
  }).catch(()=>{if(client.context===context)reportSettingsActivity(client,'pending',pendingMessage);}).finally(()=>{if(jobs.get(client)===job)jobs.delete(client);});
  jobs.set(client,job);
  return 'Solicitação salva. A confirmação continua em segundo plano; acompanhe no canto superior direito. A política vigente continua valendo.';
}
export function finishSettingsRequest(client:Client,id:string,decision:Decision={action:'accept_proposal',reason:'Confirmação administrativa da política solicitada em Configurações.'},options:{background?:boolean}={}) {
  return exclusive(client,()=>options.background?Promise.resolve(inBackground(client,id,decision)):conclude(client,id,decision));
}
export function saveSettingsPolicy(client:Client,policy:Policy,version:number,options:{background?:boolean}={}) {
  const context=client.context;
  const check=()=>{if(!context||client.context!==context)throw new ServiceError('AUTHENTICATION_REQUIRED');};
  return exclusive(client,async()=>{
    const frozen=client.pending().find(item=>item.key==='settings'&&item.type==='settings.change');
    if(!frozen&&client.local){
      const current=await client.call<Settings>('settings.get');
      check();
      if(hasSettingsRequest(current))throw new ServiceError('SETTINGS_PROPOSAL_PENDING');
      if(current.store.version!==version)throw new ServiceError('VERSION_CONFLICT');
      if(current.store.stock_policy===policy)return 'A política escolhida já está vigente.';
    }
    const result=frozen?await client.retry<Proposal>(frozen):await client.mutate<Proposal>('settings.change',{input:{expected_version:version,stock_policy:policy,strict_scope:'local_terminal'}},'settings');
    check();
    if(!client.local)return settingsSaveMessage(result);
    const decision:Decision={action:'accept_proposal',reason:'Confirmação administrativa da política '+result.proposal.stock_policy+' em Configurações.'};
    return options.background?inBackground(client,result.intention_id,decision):conclude(client,result.intention_id,decision);
  });
}
