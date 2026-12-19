import {useEffect,useState} from 'react';
import type {Client} from '../services/client';
import {refreshProductPhotos} from '../services/product-photos';

interface Status {configured:boolean;connected:boolean;connecting:boolean;email:string|null;message:string;pending:number}
export function DriveSettings({client}:{client:Client}){
  const [status,setStatus]=useState<Status>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{if(!client.local)return;let active=true;const refresh=()=>{void client.call<Status>('media.status').then(value=>{if(active){setStatus(value);if(value.connected)refreshProductPhotos();}}).catch((error:Error)=>{if(active)setError(error.message);});};refresh();const timer=setInterval(refresh,4000);return()=>{active=false;clearInterval(timer);};},[client]);
  function run(type:string){setBusy(true);setError('');void client.call<Status>(type).then(value=>{setStatus(value);refreshProductPhotos();}).catch((error:Error)=>setError(error.message)).finally(()=>setBusy(false));}
  const manage=client.context?.permissions.includes('settings.manage');
  return <section className="settings-card"><h2>Fotos pelo Google Drive</h2><p>As fotos ficam na conta Google da loja e aparecem em Produtos, Estoque e Nova venda. Fotos já baixadas ficam disponíveis sem internet.</p>{client.local?<>
    {status&&!status.configured&&<p role="status">A conexão Google precisa ser habilitada nesta versão pelo suporte. Depois disso, basta conectar sua conta.</p>}
    {status?.email&&<p>Conta conectada: <strong>{status.email}</strong></p>}
    <div className="real-actions"><button className="sales-primary" disabled={!manage||busy||!status?.configured||status.connecting} onClick={()=>run('media.connect')}>{status?.connected?'Trocar conta Google':'Conectar conta Google'}</button>{status?.connected&&<button className="sales-secondary" disabled={!manage||busy||status.connecting} onClick={()=>run('media.disconnect')}>Desconectar deste computador</button>}{Boolean(status?.pending)&&<button className="sales-secondary" disabled={!manage||busy||!status?.connected} onClick={()=>run('media.sync')}>Enviar fotos pendentes ({status?.pending})</button>}</div>
    {status?.message&&<p role="status">{status.message}</p>}<p>Use a mesma conta Google nos computadores da loja para acessar as mesmas fotos. A conexão é independente do login no Venprox e pode ser refeita após recuperar um backup.</p>
  </>:<p>A conexão com a conta Google e o envio das fotos são feitos no aplicativo Windows.</p>}{error&&<p role="alert">{error}</p>}</section>;
}
