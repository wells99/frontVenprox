import {useEffect,useState} from 'react';
import type {Client} from '../services/client';
import { DemoDialog } from "../features/sales/DemoDialog";
import { formatMoney, type Sale } from "../services/models";
import { AppIcon } from "../ui/AppIcon";

export function SaleSuccessDialog({
  client,
  sale,
  onClose,
  onNewSale,
  onReceipt,
}: {
  client: Client;
  sale: Sale;
  onClose: () => void;
  onNewSale: () => void;
  onReceipt: () => void;
}) {
  const [automatic,setAutomatic]=useState(false),[printing,setPrinting]=useState('');
  useEffect(()=>{let active=true;if(!client.local)return;void client.call<{enabled:boolean;available:boolean}>('printing.getSettings').then(async settings=>{
    if(!active)return;setAutomatic(settings.enabled&&settings.available);
    if(!settings.enabled)return;
    if(!settings.available){setPrinting('A impressora configurada está indisponível. A venda continua gravada.');return;}
    setPrinting('Preparando impressão do comprovante…');
    const result=await client.call<{enabled:boolean;available:boolean;automatic:boolean;job:{id:string;state:string}|null}>('receipts.getAutomatic',{sale_id:sale.id});
    if(result.automatic&&result.job)client.remember('receipt:'+sale.id,result.job.id);
    if(active){setAutomatic(result.enabled&&result.available&&result.automatic);if(!result.automatic){setPrinting('');return;}setPrinting(result.job?.state==='submitted'?'Comprovante entregue à fila da impressora. Confira a impressão.':'A impressão não foi confirmada. Confira a impressora antes de solicitar outra via no histórico.');}
  }).catch((error:Error)=>{if(active)setPrinting(error.message+' A venda continua gravada; consulte o comprovante no histórico.');});return()=>{active=false;};},[client,sale.id]);
  return (
    <DemoDialog
      title="Venda feita com sucesso!!"
      eyebrow={sale.credit_sale?"Fiado registrado · pagamento posterior":"Pagamento confirmado · venda gravada"}
      onClose={onClose}
    >
      <div className="sale-dialog-body connected-confirmation">
        <AppIcon name="check" size={28}/>
        <strong>{formatMoney(sale.total_cents)}</strong>
        <p>Venda {sale.number}</p>
        <p>{sale.credit_sale?"Valor adicionado à dívida do cliente, sem entrada no caixa.":"Venda gravada neste computador."}</p>
        {printing&&<p role="status" className="automatic-print-status">{printing}</p>}
      </div>
      <footer className={"connected-sale-success-actions"+(automatic?" is-automatic":"")}>
        <button data-initial-focus className="sales-primary" onClick={onNewSale}>
          Iniciar nova venda
        </button>
        {!automatic&&<><button onClick={onReceipt}>Comprovante não fiscal</button><button onClick={onClose}>Voltar ao histórico</button></>}
      </footer>
    </DemoDialog>
  );
}
