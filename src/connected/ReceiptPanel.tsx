import { useEffect,useState } from 'react';
import { DemoDialog } from '../features/sales/DemoDialog';
import type { Client } from '../services/client';
type Job = { id:string; state:'submitted'|'uncertain'|'dispatching' };
export function ReceiptPanel({client,saleId}:{client:Client;saleId:string}) {
  const key='receipt:'+saleId;
  const [profile,setProfile]=useState(client.remember<string>('receipt-profile')??'A4');
  const [intention,setIntention]=useState(client.remember<string>(key)??'');
  const [text,setText]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [checking,setChecking]=useState(client.local&&!intention);
  // A native completion may populate storage between render and this effect.
  // Synchronize that external intention before enabling a new manual copy.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{let active=true;if(!client.local){setChecking(false);return;}const saved=client.remember<string>(key);if(saved){setIntention(saved);setChecking(false);return;}void client.call<{automatic:boolean;job:{id:string;profile:string;state:string}|null}>('receipts.getAutomatic',{sale_id:saleId}).then(result=>{if(active)setChecking(false);if(result.automatic&&result.job){client.remember(key,result.job.id);if(active){setIntention(result.job.id);setProfile(result.job.profile);setNotice(result.job.state==='submitted'?'O comprovante automático já foi entregue ao driver. Confira o papel antes de solicitar outra via.':'Há uma tentativa automática registrada. Confira a impressora antes de solicitar outra via.');}}}).catch((error:Error)=>{if(active){setChecking(false);setNotice(error.message+' Confira a impressora antes de solicitar outra via.');}});return()=>{active=false;};},[client,saleId,key]);

  async function run(print:boolean) {
    setBusy(true);setNotice('');
    try {
      if (!print) {const result=await client.call<{text:string}>('receipts.getPreview',{sale_id:saleId});setText(result.text);return;}
      if (intention) {
        const result=await client.call<{job:Job|null}>('receipts.getJob',{sale_id:saleId,intention_id:intention});
        setNotice(result.job?.state==='submitted'?'Trabalho entregue ao driver. Confira o papel antes de solicitar outra via.':result.job?'Resultado físico incerto. Confira a impressora antes de solicitar outra via.':'Esta tentativa não tem registro de despacho. Use Nova via para iniciar outra solicitação.');
      } else {
        const id=crypto.randomUUID();client.remember(key,id);setIntention(id);client.remember('receipt-profile',profile);
        const result=await client.call<{job:Job}>('receipts.requestPrint',{sale_id:saleId,intention_id:id,profile});
        setNotice(result.job.state==='submitted'?'Trabalho entregue ao driver. Confira a impressão.':'Impressão cancelada, falhou ou ficou incerta. Confira a impressora antes de solicitar outra via.');
      }
    } catch(error){setNotice((error instanceof Error?error.message:'Falha ao imprimir.')+' A venda continua gravada. Consulte a tentativa antes de solicitar outra via.');}
    finally{setBusy(false);}
  }
  return <section aria-label="Comprovante não fiscal" className="real-card receipt-panel"><h2>Comprovante não fiscal</h2><p>A impressão usa a venda gravada neste terminal. Selecione a impressora e o papel no diálogo do Windows.</p><label>Papel <select value={profile} disabled={busy||checking||Boolean(intention)} onChange={e=>setProfile(e.target.value)}><option>A4</option><option>80mm</option><option>58mm</option></select></label><div className="receipt-actions"><button disabled={busy||checking} onClick={()=>void run(false)}>Ver comprovante</button><button disabled={busy||checking} onClick={()=>void run(true)}>{intention?'Consultar tentativa':'Imprimir comprovante'}</button>{intention&&<button disabled={busy||checking} onClick={()=>{if(window.confirm('Solicitar outra via pode repetir uma impressão já entregue ao driver. Conferiu a impressora e deseja continuar?')){client.forget(key);setIntention('');setNotice('Nova via liberada. Clique em Imprimir comprovante.');}}}>Nova via</button>}</div>{checking&&<p role="status">Conferindo tentativa automática…</p>}{notice&&<p role="status">{notice}</p>}{text&&<DemoDialog title="Prévia do comprovante" eyebrow="Venda gravada · não fiscal" onClose={()=>setText('')}><pre className="receipt-preview">{text}</pre><footer><button data-initial-focus onClick={()=>setText('')}>Fechar prévia</button></footer></DemoDialog>}</section>;
}
