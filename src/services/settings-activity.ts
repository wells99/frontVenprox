import type {Client} from './client';
export type SettingsActivity={state:'running'|'pending'|'done'|'attention';message:string;context:Client['context']};
const values=new WeakMap<Client,SettingsActivity>(),listeners=new WeakMap<Client,Set<()=>void>>();
export const settingsActivity=(client:Client)=>{const value=values.get(client);return value?.context===client.context?value:undefined;};
export function subscribeSettingsActivity(client:Client,listener:()=>void){const set=listeners.get(client)??new Set();listeners.set(client,set);set.add(listener);return ()=>{set.delete(listener);};}
export function reportSettingsActivity(client:Client,state:SettingsActivity['state'],message:string){values.set(client,{state,message,context:client.context});for(const listener of listeners.get(client)??[])listener();}
export const settingsSuccessDuration=8000;
export function dismissSettingsActivity(client:Client,expected:SettingsActivity){if(values.get(client)!==expected)return;values.delete(client);for(const listener of listeners.get(client)??[])listener();}
