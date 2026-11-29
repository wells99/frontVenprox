import { createContext, useContext } from 'react';
import type { useData } from './useData';
import type { ReminderRule, ReminderState } from '../features/bills/reminderDemo';
export type ApiRule = { id:string; description:string; amount_cents:number; anchor_at:string; frequency:ReminderRule['frequency']; interval:number; active:boolean; generation:number; version:number };
export type ApiOccurrence = { id:string; rule_id:string; description:string; amount_cents:number; scheduled_at:string; due_at:string; generation:number; sequence:number; status:'pending'|'resolved'; resolved_at:string|null; version:number };
export type ApiState = { rules:ApiRule[]; occurrences:ApiOccurrence[] };
type ReminderContext = {
  data: ReturnType<typeof useData<ApiState>>; state:ReminderState; now:string;
  reveal?:{id:string;version:number}; revealOccurrence:(id:string)=>void;
};
export const ReminderContext = createContext<ReminderContext | null>(null);
export function useReminders() {
  const value = useContext(ReminderContext);
  if (!value) throw new Error('Agenda indisponível.');
  return value;
}
