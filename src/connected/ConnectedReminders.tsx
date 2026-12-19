import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import type { Client } from '../services/client';
import { useData } from './useData';
import { ReminderNotice } from '../features/bills/ReminderNotice';
import { localReminderNow } from '../features/bills/reminderDemo';
import type { ReminderState } from '../features/bills/reminderDemo';
import { ReminderContext, type ApiState } from './reminder-context';
import '../features/bills/bills.css';

export function RemindersProvider({client,route,children}:{client:Client;route:string;children:ReactNode}) {
  const data = useData(() => client.local&&client.context?.permissions.includes('settings.manage') ? client.call<ApiState>('reminders.list') : Promise.resolve({rules:[],occurrences:[]}), 'global-reminders', {keepPreviousData:true});
  const [now,setNow] = useState(localReminderNow), [reveal,setReveal] = useState<{id:string;version:number}>();
  const revision = useRef(0), refresh = useEffectEvent(() => { setNow(localReminderNow()); data.reload(); });
  useEffect(() => {
    if (!client.local) return;
    const timer = window.setInterval(refresh,10000);
    const focus = () => refresh(); window.addEventListener('focus',focus);
    return () => { clearInterval(timer); window.removeEventListener('focus',focus); };
  }, [client]);
  const value = data.data;
  const state:ReminderState = {rules:(value?.rules??[]).map(r=>({id:r.id,description:r.description,amountCents:r.amount_cents,anchorAt:r.anchor_at,frequency:r.frequency,interval:r.interval,active:r.active,generation:r.generation,version:r.version})),
    occurrences:(value?.occurrences??[]).map(o=>({id:o.id,ruleId:o.rule_id,description:o.description,amountCents:o.amount_cents,scheduledAt:o.scheduled_at,dueAt:o.due_at,generation:o.generation,sequence:o.sequence,status:o.status,...(o.resolved_at?{resolvedAt:o.resolved_at}:{}),version:o.version}))};
  const revealOccurrence = (id:string) => { setReveal({id,version:++revision.current}); };
  const identity=client.context;
  return <ReminderContext.Provider value={{data,state,now,...(reveal?{reveal}:{}),revealOccurrence}}>
    {children}
    {client.local&&client.context?.permissions.includes('settings.manage')&&<ReminderNotice occurrences={state.occurrences} route={route}
      storageKey={`venprox:reminders-seen:${identity?.store_id}:${identity?.device_id}:${identity?.user_id}`}
      onView={id=>{revealOccurrence(id);window.location.hash='/contas-a-pagar/ocorrencia/'+id}} />}
  </ReminderContext.Provider>;
}
