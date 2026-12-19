import { useRef, useState } from 'react';
import type { Client } from '../services/client';
import { useReminders } from './reminder-context';
import { BillsPage } from '../features/bills/BillsPage';
import { ReminderEditor } from '../features/bills/ReminderEditor';
import { ReminderActionDialog } from '../features/bills/ReminderActionDialog';
import type { ReminderOccurrence, ReminderRule, SaveReminderCommand, ReminderAction } from '../features/bills/reminderDemo';
import type { ReminderEditorMode } from '../features/bills/BillsPage';
import './connected.css';
type ApiRule={id:string;store_id:string;description:string;amount_cents:number;anchor_at:string;time_zone:string;frequency:ReminderRule['frequency'];interval:number;active:boolean;generation:number;version:number};
type ApiOccurrence={id:string;store_id:string;rule_id:string;description:string;amount_cents:number;scheduled_at:string;due_at:string;time_zone:string;generation:number;sequence:number;status:ReminderOccurrence['status'];resolved_at:string|null;version:number};
export function ConnectedBillsArea({client,active,route}:{client:Client;active:boolean;route:string}){
  const {data,state,now,reveal,revealOccurrence}=useReminders();
  const [editor,setEditor]=useState<{occurrence?:ReminderOccurrence;mode:ReminderEditorMode}|null>(null),
    [action,setAction]=useState<{kind:ReminderAction['kind'];occurrence:ReminderOccurrence}|null>(null),[notice,setNotice]=useState(''),
    returnFocus=useRef<HTMLElement|null>(null);
  const manage=client.context?.permissions.includes('settings.manage')??false;
  function close(){setAction(null);setEditor(null);requestAnimationFrame(()=>{const target=returnFocus.current;if(target?.isConnected&&!target.matches(':disabled'))target.focus();else document.getElementById('bills-title')?.focus()})}
  function edit(occurrence?:ReminderOccurrence,mode:ReminderEditorMode='edit'){returnFocus.current=document.activeElement as HTMLElement;setNotice('');setEditor({occurrence,mode})}
  async function save(command:SaveReminderCommand){
    const result=await client.mutate<{rule?:ApiRule;occurrence?:ApiOccurrence}>('reminders.save',{input:{mode:command.mode,scope:command.scope,rule_id:command.ruleId,...(command.occurrenceId?{occurrence_id:command.occurrenceId}:{}),...(command.expectedVersion?{expected_version:command.expectedVersion}:{}),...(command.expectedRuleVersion?{expected_rule_version:command.expectedRuleVersion}:{}),description:command.description,amount_cents:command.amountCents,due_at:command.dueAt,frequency:command.frequency,interval:command.interval,at:command.at}},'reminder-save:'+command.ruleId);
    data.reload();if(result.occurrence)revealOccurrence(result.occurrence.id);setNotice(command.mode==='postpone'?'Lembrete adiado e salvo no terminal.':'Lembrete salvo no terminal.');close();return undefined;
  }
  async function confirm(command:ReminderAction){
    if(command.kind==='resolve')await client.mutate('reminders.resolve',{occurrence_id:command.occurrenceId,expected_version:command.expectedVersion,expected_rule_version:command.expectedRuleVersion,at:command.at},'reminder-resolve:'+command.occurrenceId);
    else{const rule=state.rules.find((item)=>item.id===action?.occurrence.ruleId);if(!rule)throw new Error('Lembrete não encontrado.');await client.mutate('reminders.stop',{rule_id:rule.id,expected_version:rule.version},'reminder-stop:'+rule.id)}
    data.reload();setNotice(command.kind==='resolve'?'Ocorrência resolvida. Nenhum pagamento ou movimento de caixa foi criado.':'Série interrompida. Histórico e ocorrência atual preservados.');close();return undefined;
  }
  const actionRule=state.rules.find((item)=>item.id===action?.occurrence.ruleId);
  return <>
    {active&&notice&&<p className="sale-feedback" role="status">{notice}</p>}
    {active&&data.loading&&!data.data&&<p role="status">Carregando agenda…</p>}
    {active&&data.error&&<div className="real-error" role="alert"><p>{data.error}</p><button disabled={data.refreshDisabled} onClick={data.refresh}>Tentar novamente</button></div>}
    <BillsPage active={active} route={route} state={state} now={now} reveal={reveal} blocked={action!==null||editor!==null} demo={false} onEdit={manage?edit:undefined} onAction={(kind,occurrence)=>{if(!manage)return;returnFocus.current=document.activeElement as HTMLElement;setNotice('');setAction({kind,occurrence})}} />
    {active&&editor&&<ReminderEditor simulation={false} state={state} occurrence={editor.occurrence} rule={state.rules.find((item)=>item.id===editor.occurrence?.ruleId)} mode={editor.mode} onClose={close} onSave={save} />}
    {active&&action&&actionRule&&<ReminderActionDialog simulation={false} kind={action.kind} occurrence={action.occurrence} rule={actionRule} onClose={close} onConfirm={confirm} />}
  </>;
}
