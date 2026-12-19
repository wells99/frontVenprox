import {useNotice} from './useFeedback';
import { useRef, useState } from 'react';
import type { Client } from '../services/client';
import type { Settings, SettingsRequest } from '../services/models';
import { canConfirmCatalog } from '../services/catalog-save';
import { finishSettingsRequest } from '../services/settings-policy';
import { stockPolicyLabel } from '../services/settings-state';
import { FormDialog } from './shared';

export function SettingsRequestActions({client,settings,request,onChanged,initialReview=false}:{client:Client;settings:Settings;request:SettingsRequest;onChanged:()=>void;initialReview?:boolean}) {
  const [review,setReview]=useState<Settings['store']|null>(initialReview&&canConfirmCatalog(client,'settings')?{...settings.store}:null),[busy,setBusy]=useState(false),[notice,setNotice]=useNotice();
  const lock=useRef(false);
  if(['confirmed','rejected'].includes(request.state))return null;
  const allowed=canConfirmCatalog(client,'settings');
  const run=async(work:()=>Promise<string>)=>{
    if(lock.current)return;lock.current=true;setBusy(true);
    try{setNotice(await work());}catch(error){setNotice(error instanceof Error?error.message:'Não foi possível concluir. Atualize a consulta.');}finally{lock.current=false;setBusy(false);onChanged();}
  };
  return <div>{notice&&<p role="status">{notice}</p>}{!allowed&&<p>A conclusão exige conexão e login online de administrador autorizado.</p>}
    <button className="sales-secondary" disabled={!allowed||busy} onClick={()=>void run(()=>finishSettingsRequest(client,request.intention_id,undefined,{background:true}))}>Concluir solicitação</button>
    <button className="sales-secondary" disabled={!allowed||busy} onClick={()=>setReview({...settings.store})}>Revisar proposta de estoque</button>
    {review&&<FormDialog title="Revisar proposta de estoque" description="O modo estrito considera somente o saldo local de cada terminal. A operação original e os fatos financeiros serão preservados. Uma tentativa ainda sem resposta será retomada com a decisão original." preview={()=> <table><thead><tr><th>Vigente na consulta</th><th>Solicitada</th></tr></thead><tbody><tr><td>{stockPolicyLabel(review.stock_policy)} · versão {review.version}</td><td>{stockPolicyLabel(request.requested_policy)} · base {request.base_version}</td></tr></tbody></table>} fields={[
      {key:'action',label:'Decisão',value:'reject_proposal',options:[{value:'reject_proposal',label:'Manter política confirmada e rejeitar esta proposta'},{value:'reapply_proposal',label:'Reaplicar a política escolhida na versão consultada'}]},
      {key:'stock_policy',label:'Política para reaplicação',value:request.requested_policy??review.stock_policy,options:[{value:'permissive',label:'Permissivo'},{value:'require_stock',label:'Estrito — saldo deste terminal'}]},
      {key:'reason',label:'Justificativa da decisão'},
    ]} onClose={()=>setReview(null)} onSubmit={async values=>{await run(()=>finishSettingsRequest(client,request.intention_id,{action:values.action==='reapply_proposal'?'reapply_proposal':'reject_proposal',reason:values.reason,policy:values.stock_policy as Settings['store']['stock_policy'],version:review.version},{background:true}));}}/>}
  </div>;
}
