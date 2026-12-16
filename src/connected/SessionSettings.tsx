import { useState } from 'react';
import type { Client } from '../services/client';
import type { Settings } from '../services/models';
export function SessionSettings({client,terminal,onSaved}:{client:Client;terminal:NonNullable<Settings['terminal']>;onSaved:()=>void}) {
  const [hours,setHours]=useState(String(terminal.session_hours??24)),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const manage=client.context?.permissions.includes('settings.manage');
  return <section className="session-settings" aria-labelledby="session-settings-title">
    <h2 id="session-settings-title">Acesso neste terminal</h2>
    <p>O padrão no Windows é 24 horas. Escolha um prazo menor para solicitar login com mais frequência. A alteração vale no próximo login.</p>
    <p>A entrada offline usa a autorização emitida no último login online. A administração da loja define sua validade. Cada sessão respeita a duração abaixo e o vencimento dessa autorização.</p>
    <p>{client.offlineExpiresAt ? `Seu acesso offline está preparado neste computador até ${new Date(client.offlineExpiresAt).toLocaleString('pt-BR')}.` : 'Seu acesso offline precisa ser preparado ou renovado. Faça uma entrada online com o servidor disponível.'}</p>
    <p>Sair ou entrar novamente sem internet não renova a autorização. Cada usuário precisa fazer sua própria entrada online neste computador.</p>
    <form onSubmit={event=>{event.preventDefault();if(busy||!manage)return;setBusy(true);setMessage('');
      void client.mutate('settings.changeTerminal',{expected_version:terminal.version,automatic_printing:false,session_hours:Number(hours)},'terminal-session-duration')
        .then(()=>{setMessage('Duração salva. Será usada no próximo login.');onSaved()})
        .catch((error:unknown)=>setMessage(error instanceof Error?error.message:'Não foi possível salvar a duração.'))
        .finally(()=>setBusy(false));}}>
      <label>Duração do login
        <select aria-label="Duração do login" value={hours} onChange={event=>setHours(event.target.value)} disabled={!manage||busy}>
          {Array.from({length:24},(_,index)=><option key={index+1} value={index+1}>{index+1} {index===0?'hora':'horas'}</option>)}
        </select>
      </label>
      {manage&&<button className="sales-secondary" disabled={busy}>{busy?'Salvando…':'Salvar duração'}</button>}
    </form>
    {message&&<p role="status">{message}</p>}
  </section>;
}
