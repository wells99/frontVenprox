import type { Settings } from '../services/models';
import type { ReactNode } from 'react';
import type { SettingsRequest } from '../services/models';
import { stockPolicyLabel, requestLabels, requestExplanations } from '../services/settings-state';

export function StockPolicyStatus({settings,local,actions}:{settings:Settings;local:boolean;actions?:(request:SettingsRequest)=>ReactNode}) {
  return <div className="stock-policy-status" aria-label="Acompanhamento da política de estoque">
    <h3>Política vigente</h3>
    <p><strong>{stockPolicyLabel(settings.store.stock_policy)}</strong> · versão {settings.store.version}</p>
    <p>{settings.store.stock_policy==='permissive'?'Vendas sem saldo e itens avulsos são permitidos.':'Produtos cadastrados e saldo local disponível são necessários.'} O modo estrito considera o saldo do terminal e não garante o saldo de outros caixas desconectados.</p>
    <p>No modo permissivo, além de vender produtos sem saldo, você pode vender itens sem cadastro pelo botão “Item avulso” em Nova venda. No modo estrito, esse botão fica oculto.</p>
    {local&&<><h3>Solicitações de alteração</h3>
      {!settings.requests?<p>As etapas de cada solicitação não estão disponíveis nesta versão do serviço. Confira Envios e suporte; não é possível presumir uma confirmação.</p>
      :!settings.requests.items.length?<p>Nenhuma solicitação de configuração registrada nesta consulta.</p>
      :settings.requests.items.map(request=><article className="real-notice settings-request" key={request.intention_id}>
        <h4>Política solicitada: {stockPolicyLabel(request.requested_policy)}</h4>
        <p><strong>{requestLabels[request.state]}</strong> · versão base {request.base_version}{request.device_seq?` · sequência ${request.device_seq}`:''}</p>
        <p>{requestExplanations[request.state]}</p>
        {actions?.(request)}
        <details><summary>Identificadores para suporte</summary><p>Solicitação: <code>{request.intention_id}</code></p><p>Transporte: <code>{request.delivery_state}</code>{request.code&&<> · código: <code>{request.code}</code></>}</p>{request.resolution_id&&<p>Resolução: <code>{request.resolution_id}</code></p>}</details>
      </article>)}
      {settings.requests?.has_more&&<p>Mostrando as 100 solicitações mais recentes deste terminal; há registros anteriores.</p>}
      <a href="#/configuracoes/envios">Acompanhar em Envios e suporte</a>
    </>}
  </div>;
}
