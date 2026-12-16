import { ServiceError, type Client } from './client';
import { canConfirmCatalog } from './catalog-save';
import { syncManually } from './manual-sync';
import type { Proposal, Settings, SettingsRequest } from './models';
import { settingsSaveMessage } from './settings-state';

type Policy = Settings['store']['stock_policy'];
type Decision = {action:'accept_proposal'|'reject_proposal'|'reapply_proposal';reason:string;policy?:Policy;version?:number};
type Marker = {resolution_id:string};
const active = new WeakSet<Client>();
const unresolved = (request:SettingsRequest) => !['confirmed','rejected'].includes(request.state);
export const hasSettingsRequest = (settings:Settings) => !settings.requests || settings.requests.items.some(unresolved);
const pendingMessage = 'Solicitação preservada. A política vigente continua valendo; use Concluir solicitação quando houver conexão e autorização online.';
const conflictMessage = 'A versão da loja mudou. Revise a política vigente e a solicitada antes de decidir.';
async function exclusive<T>(client:Client,work:()=>Promise<T>) {
  if(active.has(client)) throw new ServiceError('SETTINGS_ACTION_BUSY');
  active.add(client);try{return await work();}finally{active.delete(client);}
}
const sync = (client:Client) => syncManually(client,new AbortController().signal);
function completed(settings:Settings,id:string,marker?:Marker) {
  const request=settings.requests?.items.find(r=>r.intention_id===id);
  if(!request||unresolved(request)||marker&&request.resolution_id!==marker.resolution_id)return null;
  return request.state==='confirmed'?'Política confirmada e recebida neste terminal.':'Proposta rejeitada. A política confirmada da loja foi mantida.';
}
async function conclude(client:Client,id:string,decision:Decision) {
  if(!canConfirmCatalog(client,'settings'))return pendingMessage;
  const markers=()=>client.remember<Record<string,Marker>>('settings-decisions')??{};
  try {
    // Recover a lost local save response before creating any administrative decision.
    const save=client.pending().find(item=>item.type==='settings.change'&&item.body.intention_id===id);
    if(save)await client.retry(save);
    await sync(client);
    const key='settings-resolution:'+id;
    const frozen=client.pending().find(item=>item.key===key);
    if(frozen){
      const result=await client.retry<{id:string}>(frozen);
      client.remember('settings-decisions',{...markers(),[id]:{resolution_id:result.id}});
    }
    const settings=await client.call<Settings>('settings.get');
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
      // A receipt is not proof of application. Remember it across reloads until the replica proves the outcome.
      client.remember('settings-decisions',{...markers(),[id]:{resolution_id:result.id}});
    }
    await sync(client);
    const result=completed(await client.call<Settings>('settings.get'),id,markers()[id]);
    if(result){const next=markers();delete next[id];client.remember('settings-decisions',next);return result;}
    return 'Decisão enviada. Aguardando receber o desfecho neste terminal; use Concluir solicitação para consultar novamente.';
  }catch(error){
    if(error instanceof ServiceError&&['CATALOG_VERSION_CONFLICT','SYNC_RESOLUTION_VERSION_CONFLICT'].includes(error.code))return conflictMessage;
    // Frozen intentions and acknowledged decision markers survive all uncertain responses.
    return pendingMessage;
  }
}
export function finishSettingsRequest(client:Client,id:string,decision:Decision={action:'accept_proposal',reason:'Confirmação administrativa da política solicitada em Configurações.'}) {
  return exclusive(client,()=>conclude(client,id,decision));
}
export function saveSettingsPolicy(client:Client,policy:Policy,version:number) {
  return exclusive(client,async()=>{
    const frozen=client.pending().find(item=>item.key==='settings'&&item.type==='settings.change');
    if(!frozen&&client.local){
      const current=await client.call<Settings>('settings.get');
      if(hasSettingsRequest(current))throw new ServiceError('SETTINGS_PROPOSAL_PENDING');
      if(current.store.version!==version)throw new ServiceError('VERSION_CONFLICT');
      if(current.store.stock_policy===policy)return 'A política escolhida já está vigente.';
    }
    const result=frozen?await client.retry<Proposal>(frozen):await client.mutate<Proposal>('settings.change',{input:{expected_version:version,stock_policy:policy,strict_scope:'local_terminal'}},'settings');
    if(!client.local)return settingsSaveMessage(result);
    return conclude(client,result.intention_id,{action:'accept_proposal',reason:'Confirmação administrativa da política '+result.proposal.stock_policy+' em Configurações.'});
  });
}
