import { useState } from 'react';
import type { Client } from '../services/client';
import type { Settings } from '../services/models';
export function SessionSettings({client,terminal,onSaved}:{client:Client;terminal:NonNullable<Settings['terminal']>;onSaved:()=>void}) {
  const [hours,setHours]=useState(String(terminal.session_hours??1)),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const manage=client.context?.permissions.includes('settings.manage');
  return <section className="session-settings" aria-labelledby="session-settings-title">
    <h2 id="session-settings-title">Acesso neste terminal</h2>
    <p>O login offline permanece desativado. Conecte-se para entrar. Após o login, você pode continuar trabalhando sem conexão até o vencimento da sessão.</p>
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
