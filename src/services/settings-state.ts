import type { Conflict, SettingsRequest, Sync } from './models';

export const stockPolicyLabel = (policy: unknown) => policy === 'permissive' ? 'Permissivo' : policy === 'require_stock' ? 'Estrito — saldo deste terminal' : 'Política não informada';
export const requestLabels: Record<SettingsRequest['state'],string> = {
  awaiting_send:'Aguardando envio',awaiting_confirmation:'Aguardando confirmação',confirmed:'Confirmada',rejected:'Rejeitada',conflict:'Em conflito',unknown:'Envio não confirmado',
};
export const requestExplanations: Record<SettingsRequest['state'],string> = {
  awaiting_send:'A solicitação está neste terminal; o recebimento pelo servidor ainda não foi confirmado. A política vigente continua valendo.',
  awaiting_confirmation:'O servidor recebeu a proposta. Isso ainda não confirma sua aplicação; a política vigente continua valendo.',
  confirmed:'O desfecho de aceitação foi recebido neste terminal. A política vigente acima mostra a versão em uso agora.',
  rejected:'O desfecho recebido rejeitou esta solicitação. A política vigente acima continua sendo a referência.',
  conflict:'Esta solicitação exige revisão. Envio recebido não resolve a divergência e não altera a política vigente por si só.',
  unknown:'Esta consulta não comprova o envio nem a aplicação. Confira os detalhes em Envios e suporte.',
};
export function settingsSaveMessage(value: unknown) {
  const result = value && typeof value === 'object' ? value as Record<string,unknown> : {};
  if (result.entity_type === 'settings' && result.proposal && typeof result.intention_id === 'string')
    return result.status === 'conflict'
      ? 'Solicitação de configuração registrada com conflito. A política vigente foi mantida. Acompanhe em Envios e suporte.'
      : 'Solicitação de configuração registrada neste terminal. Ela ainda precisa de envio e confirmação; a política vigente foi mantida. Acompanhe em Envios e suporte.';
  if (typeof result.id === 'string' && typeof result.version === 'number' && ['permissive','require_stock'].includes(String(result.stock_policy)))
    return 'Política de estoque aplicada na loja. Os terminais recebem essa versão pela sincronização.';
  return 'Resposta recebida, mas a aplicação da configuração ainda não foi comprovada. Atualize a consulta e confira Envios e suporte.';
}
export function knownImpediments(status: Sync, conflicts: Conflict[], requests: SettingsRequest[] = []) {
  const ids = new Set([...conflicts.map(c=>c.operation_id),...requests.filter(r=>r.state==='conflict').map(r=>r.intention_id)]);
  return Math.max(status.conflicts,ids.size);
}
export function syncSummary(status: Sync, conflicts: Conflict[], requests: SettingsRequest[] = []) {
  const impediments=knownImpediments(status,conflicts,requests);
  if (impediments) return `Há ${impediments} ${impediments===1?'impedimento aberto':'impedimentos abertos'}. ${status.pending===0?'Nenhuma operação aguarda envio, mas isso não significa que as propostas foram aplicadas.':'As operações e solicitações continuam preservadas.'}`;
  if (requests.some(r=>['awaiting_send','awaiting_confirmation','unknown'].includes(r.state))) return 'Há solicitação de configuração sem desfecho. O recebimento dos envios não comprova a aplicação da política.';
  if (status.last_code) return 'O transporte informa um problema. Confira o código e os detalhes antes de considerar o ciclo concluído.';
  return 'Nenhum impedimento informado nesta consulta. O estado do envio não substitui a confirmação de cada configuração.';
}
export function syncCycleMessage(status: Sync) {
  if (status.conflicts) return `Contato com o servidor concluído; ${status.conflicts} ${status.conflicts===1?'impedimento continua aberto':'impedimentos continuam abertos'}. Confira Envios e suporte.`;
  if (status.pending) return `Ciclo consultado; ${status.pending} ${status.pending===1?'operação ainda aguarda envio':'operações ainda aguardam envio'}. Confira Envios e suporte.`;
  return 'Consulta ao servidor concluída. Não há operações aguardando envio. A aplicação de configurações deve ser conferida separadamente.';
}
export function conflictExplanation(code: string, event: string) {
  if (code==='CATALOG_VERSION_CONFLICT') return event.startsWith('settings.')
    ? 'A configuração da loja avançou de versão e esta proposta ficou desatualizada. Confira a política vigente e a solicitada; a revisão precisa preservar a operação original.'
    : 'O cadastro avançou de versão. A proposta precisa de revisão antes de ser aplicada.';
  if (code==='ORIGIN_AUTHORIZATION_UNPROVEN'||code==='ORIGIN_PROOF_REQUIRED') return 'A origem ou autorização da operação precisa de conferência. A operação foi preservada.';
  return 'Esta operação exige conferência de suporte. O código e o identificador abaixo permitem localizar o impedimento sem criar outra operação.';
}
