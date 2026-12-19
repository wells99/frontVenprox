import {useEffect,useSyncExternalStore} from 'react';
import type {Client} from '../services/client';
import {dismissSettingsActivity,reportSettingsActivity,settingsActivity,settingsSuccessDuration,subscribeSettingsActivity} from '../services/settings-activity';
import type {Settings} from '../services/models';
export function SettingsActivity({client}:{client:Client}){
  const activity=useSyncExternalStore(listener=>subscribeSettingsActivity(client,listener),()=>settingsActivity(client));
  useEffect(()=>{
    if(!client.local||!client.context?.permissions.includes('settings.manage')||settingsActivity(client))return;
    let alive=true;
    void client.call<Settings>('settings.get').then(settings=>{if(alive&&!settingsActivity(client)&&settings.requests?.items.some(r=>!['confirmed','rejected'].includes(r.state)))reportSettingsActivity(client,'pending','Há uma solicitação de política aguardando conclusão. Confira a regra vigente e conclua em Configurações → Estoque.');}).catch(()=>{});
    return ()=>{alive=false;};
  },[client]);
  useEffect(()=>{
    if(activity?.state!=='done')return;
    const timer=setTimeout(()=>dismissSettingsActivity(client,activity),settingsSuccessDuration);
    return ()=>clearTimeout(timer);
  },[client,activity]);
  if(!activity)return null;
  const label={running:'Confirmando configuração…',pending:'Configuração pendente',done:'Configuração confirmada',attention:'Revisar configuração'}[activity.state];
  return <div className={'settings-activity settings-activity--'+activity.state}><div className="settings-activity-pill"><a href="#/configuracoes/estoque" aria-label={label+'. '+activity.message} aria-describedby="settings-activity-summary"><span className="settings-activity-dot" aria-hidden="true"/>{label}</a>{activity.state==='done'&&<button type="button" className="settings-activity-close" aria-label="Fechar aviso de configuração" onClick={()=>dismissSettingsActivity(client,activity)}>×</button>}</div><span id="settings-activity-summary" role="tooltip">{activity.message}</span><span className="visually-hidden" role="status">{label}</span></div>;
}
