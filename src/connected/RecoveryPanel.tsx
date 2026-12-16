import {useState} from 'react';
import type {Client} from '../services/client';
import {formatTime} from '../services/models';
type Summary={pending:number;local_seq:string;sequence_valid:boolean;schema_version:number};
type Copy={copy_id:string;created_at:string;status:string;summary:Summary};
type Portable={created_at:string;file_name:string;summary:Summary};
export function RecoveryPanel({client}:{client:Client}){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[copy,setCopy]=useState<Copy>(),[summary,setSummary]=useState<Summary>();
  const [remote,setRemote]=useState<{last_backup:{created_at:string;verified:boolean}|null}>();
  const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[portable,setPortable]=useState<Portable>();
  if(!client.context?.permissions.includes('recovery.manage')||!client.context.permissions.includes('users.manage'))return null;
  const run=(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setMessage('');void action().catch((e:Error)=>setMessage(e.message)).finally(()=>setBusy(false));};
  return <section className="real-notice" aria-label="Cópias e recuperação"><h2>Cópias e recuperação</h2>
    <p>Guarde um arquivo de recuperação fora deste computador. Ele inclui os dados persistidos até a cópia e as operações ainda não enviadas. Você precisará do arquivo e da senha para recuperar os dados em outro Windows.</p>
    {client.local?<>
      <form className="portable-backup-form" onSubmit={event=>{event.preventDefault();run(async()=>{
        if(password!==confirmation)throw new Error('As senhas de recuperação devem ser iguais.');
        const result=await client.call<Portable&{canceled?:boolean}>('recovery.exportPortable',{password,confirmation});
        if(result.canceled){setMessage('Gravação cancelada.');return;}
        setPortable(result);setPassword('');setConfirmation('');
      });}}>
        <label>Senha de recuperação<input type="password" minLength={12} maxLength={128} required autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <label>Confirmar senha de recuperação<input type="password" minLength={12} maxLength={128} required autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
        <p>Use de 12 a 128 caracteres e guarde a senha em um local seguro. Ela não será salva pelo aplicativo.</p>
        <button className="sales-primary" disabled={busy}>Salvar arquivo de backup</button>
      </form>
      {portable&&<p role="status">Arquivo {portable.file_name} salvo e verificado em {formatTime(portable.created_at)} · {portable.summary.pending} operações pendentes incluídas. Guarde o arquivo fora deste computador.</p>}
      <div className="real-actions"><button className="sales-secondary" disabled={busy} onClick={()=>run(async()=>{await client.call('recovery.openWizard');})}>Restaurar arquivo de backup</button></div>
      <p>A restauração confere a cópia antes de substituir a instalação. A ativação exige internet e um administrador da loja; a instalação anterior é preservada.</p>
      <details><summary>Diagnóstico e cópias locais de suporte</summary>
        <p>As cópias automáticas locais continuam disponíveis. Elas dependem da chave desta instalação e não substituem o arquivo portátil guardado fora do computador.</p>
        <button disabled={busy} onClick={()=>run(async()=>setSummary(await client.call<Summary>('recovery.inspect')))}>Inspecionar base local</button>
        <button disabled={busy} onClick={()=>run(async()=>setCopy(await client.call<Copy>('recovery.prepareCopy')))}>Gerar cópia local de suporte</button>
        {summary&&<p>Schema {summary.schema_version} · sequência {summary.local_seq} · {summary.pending} pendências · contador {summary.sequence_valid?'coerente':'exige recuperação'}.</p>}
        {copy&&<div><p>Cópia {formatTime(copy.created_at)} · {copy.status==='validated'?'restauração isolada conferida':'preparada; validar restauração'}.</p><button disabled={busy} onClick={()=>run(async()=>setCopy(await client.call<Copy>('recovery.validateCopy',{copy_id:copy.copy_id})))}>Validar em área isolada</button></div>}
      </details>
    </>:<>
      <button disabled={busy} onClick={()=>run(async()=>setRemote(await client.call('recovery.backupStatus')))}>Consultar backup remoto</button>
      {remote&&<p>{remote.last_backup?'Última cópia registrada: '+formatTime(remote.last_backup.created_at)+(remote.last_backup.verified?' · restauração verificada.':' · restauração ainda não comprovada.'):'Nenhuma cópia registrada por este sistema. O backup da hospedagem não pode ser confirmado por esta tela.'} A cópia externa permanece desconhecida até conferência operacional.</p>}
    </>}
    {message&&<p role="alert">{message}</p>}{busy&&<p role="status">Preparando ou verificando cópia…</p>}
  </section>;
}
