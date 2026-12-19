import {useNotice} from './useFeedback';
import {DriveSettings} from './DriveSettings'
import {PrintingSettings} from './PrintingSettings'
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'
import { settingsActivity, subscribeSettingsActivity } from '../services/settings-activity'
import type { Client } from '../services/client'
import type { Settings } from '../services/models'
import { AppIcon, type IconName } from '../ui/AppIcon'
import { saveSettingsPolicy, hasSettingsRequest } from '../services/settings-policy'
import { SettingsRequestActions } from './SettingsRequestActions'
import { useData } from './useData'
import { Load, FormDialog } from './shared'
import { SessionSettings } from './SessionSettings'
import { AdminSettings } from './AdminSettings'
import { PageHeading } from './presentation'
import { StockPolicyStatus } from './StockPolicyStatus'

const sections:[string,string,IconName][]=[['user','Usuário e permissões','customers'],['terminal','Terminal','settings'],['stock','Estoque','stock'],['printing','Impressão','printer'],['data','Envio e dados','reports']]
export function SettingsPanel({client}:{client:Client}) {
  const [section,setSection]=useState(typeof window!=='undefined'&&window.location.hash.startsWith('#/configuracoes/estoque')?'stock':client.remember<string>('settings-section')??'user')
  const [edit,setEdit]=useState<Settings['store']|null>(null),[saved,setSaved]=useNotice()
  const data=useData(()=>client.call<Settings>('settings.get'),'settings',{keepPreviousData:true})
  const activity=useSyncExternalStore(listener=>subscribeSettingsActivity(client,listener),()=>settingsActivity(client))
  const refreshSettings=useEffectEvent(()=>data.reload())
  useEffect(()=>{if(activity&&activity.state!=='running')refreshSettings()},[activity])
  const manage=client.context?.permissions.includes('settings.manage')
  return <section className="real-page settings-page"><PageHeading title="Configurações" description="Preferências e recursos disponíveis para este terminal."><a className="sales-text-button" href="#/configuracoes/envios">Envios e suporte</a></PageHeading><Load {...data}/>{saved&&<p role="status">{saved}</p>}<div className="settings-layout"><nav aria-label="Seções das configurações">{sections.map(([id,label,icon])=><button className="sales-secondary" key={id} aria-pressed={section===id} onClick={()=>{setSection(id);client.remember('settings-section',id)}}><AppIcon name={icon} size={18}/>{label}</button>)}</nav><div className="settings-content">
    {section==='user'&&<section className="settings-card"><h2>Usuário e permissões</h2><dl><div><dt>Operador</dt><dd>{client.label||'Usuário autenticado'}</dd></div><div><dt>Autenticação</dt><dd>Login {client.context?.authorization_origin==='offline'?'offline':'online'} · sessão válida até {client.sessionExpiresAt?new Date(client.sessionExpiresAt).toLocaleString('pt-BR'):'—'}</dd></div></dl><p>As ações disponíveis seguem as permissões do seu usuário. Cancelamentos e movimentos continuam exigindo as validações do sistema.</p><AdminSettings client={client}/></section>}
    {section==='terminal'&&<section className="settings-card"><h2>Terminal</h2><dl><div><dt>Identificação</dt><dd>{client.deviceCode??'Acesso pela web'}</dd></div><div><dt>Ambiente</dt><dd>{client.local?'Aplicativo Windows':'Consolidado recebido pela loja'}</dd></div></dl>{client.local&&data.data?.terminal&&<SessionSettings client={client} terminal={data.data.terminal} onSaved={data.reload}/>}</section>}
    {section==='stock'&&<section className="settings-card"><h2>Política de estoque</h2><button className="sales-secondary" disabled={data.refreshDisabled} onClick={data.refresh}>Atualizar consulta</button>{data.data?<><StockPolicyStatus settings={data.data} local={client.local} actions={request=><SettingsRequestActions client={client} settings={data.data!} request={request} initialReview={new URLSearchParams(window.location.hash.split('?')[1]).get('solicitacao')===request.intention_id} onChanged={data.reload}/>}/></>:<p>Política vigente indisponível. Aguarde a consulta ou tente novamente.</p>}{manage&&data.data&&<button className="sales-primary" disabled={data.loading||Boolean(data.error)||client.local&&hasSettingsRequest(data.data)} onClick={()=>setEdit({...data.data!.store})}>Alterar política de estoque</button>}</section>}
    {section==='printing'&&<PrintingSettings client={client}/>}
    {section==='data'&&<><section className="settings-card"><h2>Envio e sincronização</h2><p>Consulte os envios, as tentativas e os impedimentos em um único lugar.</p><a className="sales-primary" href="#/configuracoes/envios">Detalhes de envio e suporte</a></section><DriveSettings client={client}/><section className="settings-card"><h2>Recuperação de dados</h2><p>Inspeção, cópia criptografada e validação isolada já estão disponíveis em Envios e suporte, conforme suas permissões.</p><a className="sales-secondary" href="#/configuracoes/recuperacao">Cópias e recuperação</a></section></>}
  </div></div>{edit&&data.data&&<FormDialog title="Política de estoque" description={(client.local?"A solicitação será salva neste terminal e o modal será fechado. O envio e a confirmação continuam em segundo plano; acompanhe no canto superior direito. A política vigente continua valendo até a confirmação.":"A política será salva na loja e disponibilizada para os terminais pela sincronização.")+' No modo permissivo, é possível vender produtos sem saldo e itens sem cadastro pelo botão “Item avulso” em Nova venda.'} fields={[{key:'stock_policy',label:'Política',value:edit.stock_policy,options:[{value:'permissive',label:'Permissivo'},{value:'require_stock',label:'Estrito somente neste terminal'}]}]} onClose={()=>setEdit(null)} onSubmit={async values=>{try{setSaved(await saveSettingsPolicy(client,values.stock_policy as Settings['store']['stock_policy'],edit.version,{background:true}))}finally{data.reload()}}}/>}</section>
}


