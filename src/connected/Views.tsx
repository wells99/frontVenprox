import {useNotice} from './useFeedback';
import {ProductPhoto} from './ProductPhoto';
import { CatalogPanel } from "./CatalogPanel";
import { ManualSync } from "./ManualSync";
import { ReceiptPanel } from "./ReceiptPanel";
import { SaleSuccessDialog } from "./SaleSuccessDialog";
import { canConfirmCatalog, confirmCatalogProposal } from "../services/catalog-save";
import { RecoveryPanel } from "./RecoveryPanel";
import { useData, useDebouncedValue } from "./useData";
import { periodForDays } from "../services/period";
import { syncManually } from "../services/manual-sync";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { ServiceError } from "../services/client";
import type { Reversal } from "../services/models";
import { SettingsPanel } from "./SettingsPanel";
import { StockPolicyStatus } from './StockPolicyStatus';
import { SettingsRequestActions } from './SettingsRequestActions';
import { conflictExplanation, knownImpediments, syncSummary, syncCycleMessage } from '../services/settings-state';

import { ReportDetails } from "./ReportDetails";
import { HistoryTable } from "./HistoryTable";
import { AppIcon } from "../ui/AppIcon";
import { DemoDialog } from "../features/sales/DemoDialog";
import { PageHeading } from "./presentation";
import "../features/settings/settings.css";
import "../features/products/products.css";
import type { Client } from "../services/client";
import type {
  Sale,
  Session,
  Page,
  Settings,
  Sync,
  Terminal,
  Report,
  Proposal,
  Conflict,
  Totals,
} from "../services/models";
import { cents, formatMoney as money, formatTime } from "../services/models";
import { Load, Coverage, FormDialog, QueryStatus } from "./shared";
const methodNames = {
  cash: "Dinheiro",
  credit: "Crédito",
  debit: "Débito",
  pix: "Pix",
};
function historyPeriod(from:string,to:string){if(!from&&!to)return {};const period=periodForDays(from||to,to||from,'UTC');return {from:period.from,to:period.to}}
export function SalesView({
  client,
  route,
}: {
  client: Client;
  route: string;
}) {
  const [refreshing,setRefreshing]=useState(false),[syncNotice,setSyncNotice]=useState('');
  const refreshController=useRef<AbortController|undefined>(undefined);
  useEffect(()=>()=>refreshController.current?.abort(),[]);
  const [search,setSearch]=useState(''),[paymentFilter,setPaymentFilter]=useState(''),[order,setOrder]=useState('newest');
  useEffect(() => { client.forget('sales-filters'); }, [client]);
  const searchTerm=useDebouncedValue(search.trim(),250);
  const restoredHistoryFocus=useRef(false);
  const confirmed = route.includes("/confirmacao/"),
    id = route.startsWith("/vendas/detalhe/")
      ? route.split("/")[3]
      : route.startsWith("/vendas/nova/confirmacao/")
        ? route.split("/")[4]
        : undefined,
    detailId = confirmed ? undefined : id,
    [after, setAfter] = useState<string | undefined>(undefined),
    [period, setPeriod] = useState(""),
    [until,setUntil]=useState(''),
    [device, setDevice] = useState(""),
    [status,setStatus]=useState(''),
    [session,setSession]=useState(''),
    [reverse, setReverse] = useState(false),
    data = useData<
      | Page<Sale>
      | { sale: Sale; reversal: Reversal | null; scope: string; as_of: string }
    >(
      () =>
        detailId
          ? client.call<{
              sale: Sale;
              reversal: Reversal | null;
              scope: string;
              as_of: string;
            }>("query.sale", { id: detailId })
          : client.call<Page<Sale>>("query.sales", {
              query: {
                limit: 50,
                ...(searchTerm.length>=3?{q:searchTerm}:{}),...(paymentFilter?{payment:paymentFilter}:{}),sort:order,
                ...(after ? { after } : {}),
                ...historyPeriod(period,until),
                ...(device ? { device_id: device } : {}),
                ...(status ? {status} : {}),
                ...(session ? {session_id:session} : {}),
              },
            }),
      route + ":" + after + ":" + period + ":" + until + ":" + device + ":" + status + ":" + session+":"+searchTerm+":"+paymentFilter+":"+order,
      {keepPreviousData:!detailId,enabled:Boolean(detailId)||search.trim()===''||search.trim().length>=3&&searchTerm===search.trim()},
    ),
    completed = useData<{
      sale: Sale;
      reversal: Reversal | null;
      scope: string;
      as_of: string;
    } | null>(
      () => confirmed && id
        ? client.call<{
            sale: Sale;
            reversal: Reversal | null;
            scope: string;
            as_of: string;
          }>("query.sale", { id })
        : Promise.resolve(null),
      confirmed ? "completed:" + id : "completed:none",
    );
  const sessions=useData(()=>!id&&client.context?.permissions.includes('sales.read')?client.call<Page<Session>>('cash.listSessions',{query:{limit:100}}):Promise.resolve({items:[]} as Page<Session>),'history:sessions:'+id);
  useEffect(()=>{
    if(id)return;
    function newSale(event:KeyboardEvent){if(event.key==='F3'&&!event.repeat&&!document.querySelector('dialog[open]')){const button=document.getElementById('new-sale-button');if(button){event.preventDefault();button.click()}}}
    window.addEventListener('keydown',newSale);return()=>window.removeEventListener('keydown',newSale)
  },[id]);
  const result = data.data,
    detail = result && "sale" in result ? result : undefined,
    list = result && "items" in result ? result : undefined,
    completedSale = completed.data?.sale;
  const reloadHistory=useEffectEvent(()=>data.reload());
  const pendingVisible=Boolean(list?.items.some(sale=>sale.sync_status==='pending'));
  useEffect(()=>{
    if(id||!client.local||!pendingVisible)return;
    const timer=window.setInterval(()=>reloadHistory(),5000);return()=>window.clearInterval(timer);
  },[client,id,pendingVisible]);
  function refreshHistory(){
    data.reload();
    if(!client.local||id||refreshing)return;
    const controller=new AbortController();refreshController.current=controller;setRefreshing(true);setSyncNotice('');
    void syncManually(client,controller.signal).then(status=>{if(!controller.signal.aborted)setSyncNotice(syncCycleMessage(status));}).catch((error:unknown)=>{if(!controller.signal.aborted)setSyncNotice(error instanceof Error?error.message:'Não foi possível conferir o envio.');}).finally(()=>{if(!controller.signal.aborted){setRefreshing(false);data.reload();}});
  }
  useEffect(() => {
    if (!id && list && !restoredHistoryFocus.current) {
      restoredHistoryFocus.current=true;
      const focus = client.remember<{ focus?: string }>("sale-origin")?.focus;
      if (focus) document.getElementById(focus)?.focus();
    }
  }, [client, id, list]);
  const view = (
    <section className={'real-page operational-history'+(detailId?' operational-sale-detail':'')}>
      <header className="real-heading">
        <h1>
          {confirmed ? "Vendas" : id ? "Detalhe da venda" : "Vendas"}
        </h1>
        {id && (
          <a
            href={
              "#" +
              (client.remember<{ route: string }>("sale-origin")?.route ??
                "/vendas")
            }
          >
            {client.remember<{ route: string }>("sale-origin")?.route ===
            "/relatorios"
              ? "Voltar ao relatório"
              : "Voltar ao histórico"}
          </a>
        )}
      </header>
      {!id&&<><div className="sales-actions">{client.local&&client.context?.permissions.includes('sales.create')&&<a className="sales-primary" id="new-sale-button" aria-label="Nova venda" aria-keyshortcuts="F3" href="#/vendas/nova"><AppIcon name="add" size={16}/>Nova venda<kbd>F3</kbd></a>}<p>Consulte e acompanhe o histórico de vendas.</p></div><div className="sales-tabs"><span>Histórico</span></div></>}
      {!client.local && !id && (
        <p className="real-notice">
          As vendas são realizadas no aplicativo Windows.
        </p>
      )}
      <Load {...data} loading={data.loading && !data.data} />
      {result && <Coverage scope={result.scope} as_of={result.as_of} />}
      <div className="real-filters">
        {!id && (
          <>
            <label>Caixa<select aria-label="Caixa do histórico" value={session} onChange={event=>{setAfter(undefined);setSession(event.target.value)}}><option value="">Todos os caixas</option>{session&&!sessions.data?.items.some(item=>item.id===session)&&<option value={session}>Caixa selecionado · {session.slice(0,8)}</option>}{sessions.data?.items.map(item=><option key={item.id} value={item.id}>{item.business_date} · {item.id.slice(0,8)} · {item.status==='open'?'Aberto':'Fechado'}</option>)}</select></label>
            <label>
              De (UTC)
              <input
                type="date"
                value={period}
                onChange={(e) => {
                  setAfter(undefined);
                  setPeriod(e.target.value);
                }}
              />
            </label>
            <label>Até (UTC)<input type="date" value={until} onChange={event=>{setAfter(undefined);setUntil(event.target.value)}}/></label>
            <label>Situação<select aria-label="Situação das vendas" value={status} onChange={event=>{setAfter(undefined);setStatus(event.target.value)}}><option value="">Todas</option><option value="completed">Concluída</option><option value="reversed">Cancelada</option></select></label>
            <label className="history-search">Buscar venda<span className="search-field"><AppIcon name="search" size={18}/><input type="search" aria-label="Buscar venda" placeholder="Número, produto, cliente ou operador" maxLength={120} value={search} onChange={event=>{setSearch(event.target.value);setAfter(undefined)}}/></span></label>
            <label>Pagamento<select aria-label="Pagamento das vendas" value={paymentFilter} onChange={event=>{setPaymentFilter(event.target.value);setAfter(undefined)}}><option value="">Todos os meios</option><option value="cash">Dinheiro</option><option value="pix">Pix</option><option value="credit">Crédito</option><option value="debit">Débito</option><option value="mixed">Misto</option></select></label>
            {search.trim().length>0&&search.trim().length<3&&<p role="status">Digite pelo menos 3 caracteres para buscar vendas.</p>}
            {!client.local && (
              <label>
                Terminal (UUID, opcional)
                <input maxLength={36}
                  value={device}
                  onChange={(e) => {
                    setAfter(undefined);
                    setDevice(e.target.value);
                  }}
                />
              </label>
            )}
          </>
        )}
        <button disabled={refreshing} onClick={refreshHistory}>{refreshing?'Atualizando…':'Atualizar'}</button>
      </div>
      {syncNotice&&<p role="status">{syncNotice}{client.local&&<>{' '}<a href="#/configuracoes/envios">Envios e suporte</a></>}</p>}
      {list && <HistoryTable order={order} onOrder={value=>{setOrder(value);setAfter(undefined)}} client={client} list={list} after={after} onAfter={setAfter} />}
      {detail && (
        <>
          <h2 className="visually-hidden">{detail.sale.number}</h2>
          <p className="detail-status">{detail.sale.status==='reversed'||detail.reversal?'Cancelada':'Concluída'} · {formatTime(detail.sale.local_commit_at)}</p>
          <dl className="real-details">
            <div>
              <dt>Terminal</dt>
              <dd>{detail.sale.device_code}</dd>
            </div>
            <div>
              <dt>Operador</dt>
              <dd>{detail.sale.operator_name ?? (detail.sale.operator_id===client.context?.user_id?client.label:'Identificação no suporte')}</dd>
            </div>
            <div>
              <dt>Sessão</dt>
              <dd title={detail.sale.session_id}>{detail.sale.session_id.slice(0,8)}</dd>
            </div>
            <div>
              <dt>Total original</dt>
              <dd>{money(detail.sale.total_cents)}</dd>
            </div>
          </dl>
          <table className="real-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Quantidade</th>
                <th>Preço</th>
                <th>Total do item</th>
              </tr>
            </thead>
            <tbody>
              {detail.sale.items?.map((item) => (
                <tr key={item.id}>
                  <td>{item.description}</td>
                  <td>{item.quantity_milli / 1000}</td>
                  <td>{money(item.price_cents)}</td>
                  <td>{money(item.total_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Pagamentos informados manualmente</h3>
          {detail.sale.credit_sale&&<p className="real-notice">Venda fiado: valor lançado na dívida do cliente, sem entrada no caixa. O recebimento será registrado na data do pagamento.</p>}<div className="detail-payment-cards">{detail.sale.payments?.map((p) => (
            <p key={p.id}>
              {methodNames[p.method]}: {money(p.applied_cents)} · entregue{" "}
              {money(p.tendered_cents)} · troco {money(p.change_cents)}
            </p>
          ))}</div>
          {detail.sale.note&&<div className="real-notice"><h3>Observações</h3><p>{detail.sale.note}</p></div>}
          <details className="real-coverage"><summary>Identificadores para suporte</summary><p>Venda: {detail.sale.id}</p><p>Sessão: {detail.sale.session_id}</p><p>Operador: {detail.sale.operator_id}</p></details>
          <p>
            <a
              href={
                "#/caixa/movimentos/" +
                detail.sale.session_id +
                "/" +
                detail.sale.id
              }
            >
              Ver movimentos desta venda no caixa
            </a>
          </p>
          {detail.reversal ? (
            <div className="real-notice">
              <h3>Restituição integral</h3>
              <p>
                {formatTime(detail.reversal.reversal.occurred_at)} ·{" "}
                {money(detail.reversal.reversal.total_cents)} ·{" "}
                {detail.reversal.reversal.reason}
              </p>
              {detail.reversal.payments.map((p) => (
                <p key={p.id}>
                  {methodNames[p.method]}: {money(p.amount_cents)}
                </p>
              ))}
              <a
                href={
                  "#/caixa/movimentos/" +
                  detail.reversal.reversal.session_id +
                  "/" +
                  detail.reversal.reversal.id
                }
              >
                Ver movimentos da restituição no caixa
              </a>
            </div>
          ) : detail.sale.credit_entry_id && detail.sale.customer_id ? (
            <a className="sales-secondary" href={'#/clientes/'+detail.sale.customer_id+'/fiado'}>{detail.sale.credit_sale?'Consultar fiado do cliente':'Reverter pelo fiado do cliente'}</a>
          ) : (
            client.local &&
            client.context?.permissions.includes("sales.reverse") && (
              <button
                className="sales-secondary"
                onClick={() => setReverse(true)}
              >
                Cancelar integralmente e restituir
              </button>
            )
          )}
          <p className="real-coverage">
            A impressão do comprovante é manual e não altera a venda gravada.
          </p>
        </>
      )}
      {id && !confirmed && detail && client.local && <ReceiptPanel key={id} client={client} saleId={id} />}
      {reverse && detail && (
        <FormDialog
          title="Restituição integral"
          description="Informe o motivo e os meios em que o valor foi devolvido. O total deve coincidir com a venda original; o caixa atual recebe a restituição."
          fields={[
            { key: "reason", label: "Motivo" },
            ...Object.entries(methodNames).map(([key, label]) => ({
              key,
              label: label + " (R$)",
              value: "0,00",
            })),
          ]}
          onClose={() => setReverse(false)}
          onSubmit={async (v) => {
            const session = (
              await client.call<{ session: Session | null }>("cash.getCurrent")
            ).session;
            if (!session)
              throw new Error(
                "Abra uma sessão de caixa neste terminal antes de restituir.",
              );
            await client.mutate(
              "sales.reverse",
              {
                input: {
                  sale_id: detail.sale.id,
                  session_id: session.id,
                  reason: v.reason,
                  payments: Object.keys(methodNames)
                    .filter((k) => cents(v[k]) > 0)
                    .map((method) => ({
                      id: crypto.randomUUID(),
                      method,
                      amount_cents: cents(v[method]),
                    })),
                },
              },
              "reverse:" + detail.sale.id,
            );
            data.reload();
          }}
        />
      )}
      {confirmed && completedSale && (
        <SaleSuccessDialog
          client={client}
          sale={completedSale}
          onClose={() => window.location.replace("#/vendas")}
          onNewSale={() => window.location.replace("#/vendas/nova")}
          onReceipt={() => window.location.replace("#/vendas/detalhe/" + completedSale.id)}
        />
      )}
    </section>
  );
  const origin=client.remember<{route:string}>('sale-origin')?.route??'/vendas';
  return detailId?<DemoDialog title={detail?'Venda '+detail.sale.number:'Detalhe da venda'} eyebrow="Histórico / detalhe" className="sale-detail-panel operational-detail-dialog" onClose={()=>{window.location.hash=origin}}>{view}<footer><a className="sales-secondary" href={'#'+origin}>{origin==='/relatorios'?'Voltar ao relatório':'Voltar ao histórico'}</a></footer></DemoDialog>:view;
}
export {CashView} from './CashPanel';
export function CatalogView({client,kind}:{client:Client;kind:'products'|'customers'|'categories'}) {
 const panel=<CatalogPanel key={kind} client={client} kind={kind}/>;
 return kind==='categories'?<DemoDialog title="Gerenciar categorias" eyebrow="Catálogo" className="operational-category-dialog" onClose={()=>{window.location.hash='/produtos'}}>{panel}<footer><button data-initial-focus className="sales-primary" onClick={()=>{window.location.hash='/produtos'}}>Concluir</button></footer></DemoDialog>:panel;
}
export function StockView({ client }: { client: Client }) {
  const [query,setQuery]=useState('');
  const term=useDebouncedValue(query.trim(),250);
  const [tab, setTab] = useState<"balances" | "movements">("balances"),
    [after, setAfter] = useState<string>(),
    [move, setMove] = useState<{
      product_id: string;
      name: string;
      quantity_milli: number;
      version: number;
    }>(),
    data = useData(
      () =>
        client.call<Page<Record<string, unknown>>>(
          "stock." + (tab === "balances" ? "getBalances" : "getMovements"),
          { query: { limit: 50, ...(after ? { after } : {}), ...(tab==='balances'&&term?{q:term}:{}) } },
        ),
      tab + ":" + after + ':' + (tab==='balances'?term:''),
      {enabled:tab!=='balances'||query.trim()===term},
    );
  return (
    <section className="real-page operational-stock">
      <header className="real-heading">
        <h1>Estoque</h1>
        <button disabled={data.refreshDisabled} onClick={data.refresh}>Atualizar</button>
      </header>
      <div className="real-actions operational-tabs">
        <button aria-pressed={tab === "balances"}
          onClick={() => {
            setTab("balances");
            setAfter(undefined);
          }}
        >
          Saldos
        </button>
        <button aria-pressed={tab === "movements"}
          onClick={() => {
            setTab("movements");
            setAfter(undefined);
          }}
        >
          Movimentos
        </button>
      </div>
      {tab==='balances'&&<div className="real-filters stock-search-filters"><label className="stock-search">Buscar no estoque<span className="search-field"><AppIcon name="search" size={18}/><input type="search" maxLength={120} placeholder="Nome, código ou código de barras" value={query} onChange={event=>{setQuery(event.target.value);setAfter(undefined)}}/></span></label>{query&&<button className="sales-text-button" onClick={()=>{setQuery('');setAfter(undefined)}}>Limpar busca</button>}</div>}
      <Load {...data} loading={data.loading || tab==='balances'&&query.trim()!==term} />
      {data.data && (
        <>
          <Coverage scope={data.data.scope} as_of={data.data.as_of} />
          <p className="real-coverage">
            Saldo conhecido por movimentos recebidos e pendências locais.
            Estoque estrito garante somente o terminal local.
          </p>
          <table className="real-table">
            <thead>
              <tr>
                <th>Produto</th>
                <th>{tab === "balances" ? "Saldo" : "Variação"}</th>
                <th>{tab === "balances" ? "Versão" : "Data"}</th>
                <th>Ação / motivo</th>
              </tr>
            </thead>
            <tbody>
              {data.data.items.map((r) => (
                <tr key={String(r.id ?? r.product_id)}>
                  <td><span className="product-with-photo"><ProductPhoto client={client} id={String(r.product_id)} name={String(r.name??r.product_id)}/>{String(r.name ?? r.product_id)}</span></td>
                  <td>{Number(r.quantity_milli ?? r.delta_milli) / 1000}</td>
                  <td>
                    {tab === "balances"
                      ? String(r.version)
                      : formatTime(String(r.occurred_at))}
                  </td>
                  <td>
                    {tab === "balances" &&
                    client.local &&
                    client.context?.permissions.includes("stock.adjust") ? (
                      <button disabled={data.loading||Boolean(data.error)} onClick={() => setMove(r as typeof move)}>
                        Entrada ou contagem
                      </button>
                    ) : (
                      String(r.reason ?? "")
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.data.items.length && <p>Nenhum registro encontrado.</p>}
          <button
            disabled={!data.data.next_cursor}
            onClick={() => setAfter(data.data!.next_cursor!)}
          >
            Próxima página
          </button>
        </>
      )}
      {move && (
        <FormDialog
          title={"Movimento — " + move.name}
          description="Registre uma entrada ou informe o saldo contado. Confira a prévia antes de confirmar."
          preview={values=>{const amount=Number(values.quantity);const valid=values.quantity!==''&&Number.isSafeInteger(amount)&&amount>=0;return <div className="stock-movement-preview"><p>Saldo atual: <strong>{move.quantity_milli/1000}</strong></p><p>Após {values.kind==='count'?'a contagem':'a entrada'}: <strong>{valid?(values.kind==='count'?amount:move.quantity_milli/1000+amount):'Informe a quantidade'}</strong></p></div>}}
          fields={[
            {
              key: "kind",
              label: "Tipo",
              options: [
                { value: "entry", label: "Entrada" },
                { value: "count", label: "Contagem física" },
              ],
            },
            { key: "quantity", label: "Quantidade inteira" },
            ...(client.context?.permissions.includes('costs.read')?[{
              key: "cost",
              label: "Custo unitário da entrada (R$), se conhecido",
              optional: true,
            }]:[]),
            { key: "reason", label: "Motivo" },
          ]}
          onClose={() => setMove(undefined)}
          onSubmit={async (v) => {
            const n = Number(v.quantity);
            if (!Number.isSafeInteger(n) || n < 0)
              throw new Error("Informe uma quantidade inteira válida.");
            await client.mutate(
              v.kind === "entry" ? "stock.registerEntry" : "stock.adjustCount",
              {
                input: {
                  product_id: move.product_id,
                  ...(v.kind === "entry"
                    ? {
                        quantity_milli: n * 1000,
                        unit_cost_cents: v.cost ? cents(v.cost) : null,
                      }
                    : {
                        counted_milli: n * 1000,
                        expected_quantity_milli: move.quantity_milli,
                        expected_version: move.version,
                      }),
                  reason: v.reason,
                },
              },
              "stock:" + move.product_id,
            );
            data.reload();
          }}
        />
      )}
    </section>
  );
}
export function ReportsView({ client }: { client: Client }) {
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
  );
  const [from, setFrom] = useState(today),
    [to, setTo] = useState(today),
    [zone, setZone] = useState(
      () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    ),
    [filter, setFilter] = useState(
      () => periodForDays(today, today, zone),
    ),
    [group, setGroup] = useState<"day" | "hour">("day"),
    [periodError, setPeriodError] = useState(""),
    data = useData(
      () =>
        client.call<Report>("query.summary", { query: { ...filter, group } }),
      JSON.stringify(filter) + group,
    );
  useEffect(() => {
    client.forget("report-filter");
    client.forget("report-detail");
  }, [client]);
  return (
    <section className="real-page operational-reports">
      <PageHeading title="Relatórios" description="Consulte vendas, estornos e resultados do período."/>
      <form
        className="real-filters"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            setFilter(periodForDays(from, to, zone));
            data.reload();
            setPeriodError("");
          } catch (error) {
            setPeriodError(
              error instanceof Error ? error.message : "Período inválido.",
            );
          }
        }}
      >
        <label>
          Data inicial no fuso escolhido
          <input
            type="date"
            required
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Data final no fuso escolhido (inclusiva)
          <input
            type="date"
            required
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <label>
          Fuso do período
          <input maxLength={100}
            required
            value={zone}
            onChange={(e) => setZone(e.target.value)}
          />
        </label>
        <button className="sales-primary">Consultar</button>
      </form>
      {periodError && (
        <p className="real-error" role="alert">
          {periodError}
        </p>
      )}
      <Load {...data} loading={data.loading && !data.data} />
      {data.data && (
        <>
          <Coverage scope={data.data.scope} as_of={data.data.as_of} />
          <p>
            {new Date(data.data.period.from).toLocaleString("pt-BR", {
              timeZone: data.data.period.time_zone,
            })}{" "}
            até{" "}
            {new Date(data.data.period.to).toLocaleString("pt-BR", {
              timeZone: data.data.period.time_zone,
            })}{" "}
            (fim exclusivo) · {data.data.period.time_zone}
          </p>
          <div className="report-cards">
            {[
              ["Recebimentos líquidos", data.data.net_receipts_cents??Object.keys(methodNames).reduce((total,key)=>{const method=key as keyof Totals;return total+data.data!.receipts_by_method[method]-data.data!.refunds_by_method[method]+(data.data!.other_receipts_by_method?.[method]??0);},0)],
              ["Vendas pagas", data.data.gross_sales_cents],
              ["Estornos no período", data.data.refunds_cents],
              ["Vendas pagas menos estornos", data.data.net_movement_cents],
              ["Ticket médio das vendas", data.data.average_ticket_cents],
              [
                "Movimento da gaveta (dinheiro)",
                data.data.drawer_movement_cents,
              ],
            ].map(([label, value]) => (
              <article key={String(label)}>
                <h2>{label}</h2>
                <strong>{money(value as number | null)}</strong>
              </article>
            ))}
          </div>
          <p>
            {data.data.sale_count} vendas pagas. Fiado sem pagamento fica fora dos totais recebidos. Cada parcela entra como recebimento de fiado na data em que foi paga. Venda paga pela data do commit; estorno
            pela própria data. O ticket usa o total bruto e a quantidade das
            mesmas vendas. A gaveta inclui abertura/suprimento/sangria e somente
            dinheiro.
          </p>
          <table className="real-table">
            <thead>
              <tr>
                <th>Meio</th>
                <th>Recebido em vendas pagas</th><th>Fiado recebido (líquido)</th>
                <th>Restituído</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(methodNames).map(([method, label]) => (
                <tr key={method}>
                  <td>{label}</td>
                  <td>
                    {money(
                      data.data!.receipts_by_method[method as keyof Totals],
                    )}
                  </td><td>{money(data.data!.other_receipts_by_method?.[method as keyof Totals]??0)}</td>
                  <td>
                    {money(
                      data.data!.refunds_by_method[method as keyof Totals],
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.data.cost_coverage && (
            <div className="real-notice">
              <h2>Custo histórico conhecido</h2>
              <p>
                {data.data.cost_coverage.known_item_count} itens com custo ·{" "}
                {data.data.cost_coverage.unknown_item_count} com custo
                desconhecido.
              </p>
              <p>
                Receita coberta:{" "}
                {money(data.data.cost_coverage.known_revenue_cents)} · custo
                conhecido: {money(data.data.cost_coverage.known_cost_cents)}
              </p>
              <p>
                Resultado bruto estimado da parte conhecida:{" "}
                {money(data.data.cost_coverage.estimated_gross_result_cents)}.
                Não representa lucro líquido.
              </p>
            </div>
          )}
          <ReportDetails
            key={JSON.stringify(filter) + group}
            client={client}
            report={data.data}
            group={group}
            onGroup={setGroup}
          />
          {data.data.coverage.terminals && (
            <p>
              {
                data.data.coverage.terminals.filter(
                  (t) => t.queue_state !== "reported",
                ).length
              }{" "}
              terminais sem relato recente; o consolidado pode estar incompleto.
            </p>
          )}
        </>
      )}
    </section>
  );
}
export function SettingsView({client,route}:{client:Client;route:string}) {
  return route.includes('/envios') ? <SyncView client={client}/> : <SettingsPanel client={client}/>;
}
function SyncView({ client }: { client: Client }) {
  useSyncExternalStore(client.subscribeIntentions,client.intentionSnapshot);
  const [review, setReview] = useState<
      (Conflict | Proposal) & {
        current_version?: number;
        current?: Record<string, unknown>;
        sale?: Sale;
      }
    >(),
    data = useData(
      async () =>
        client.local
          ? {
              local: true as const,
              status: await client.call<Sync>("sync.getStatus"),
              conflicts: (
                await client.call<Page<Conflict>>("sync.listConflicts")
              ).items,
              proposals: (
                await client.call<Page<Proposal>>("catalog.getPending", {})
              ).items,
              settings: await client.call<Settings>('settings.get'),
            }
          : {
              local: false as const,
              terminals: (await client.call<Page<Terminal>>("sync.terminals"))
                .items,
            },
      "sync",
      {keepPreviousData:true},
    ),
    [message, setMessage] = useNotice(),
    [confirming, setConfirming] = useState<string>(),
    [retrying, setRetrying] = useState<string>();
  const [syncBusy,setSyncBusy]=useState(false);
  const d = data.data;
  const visibleAttempts=new Set(client.local?client.visiblePending().map(item=>String(item.body.intention_id)):[]);
  const localAttempts=client.local?client.pending().filter(item=>visibleAttempts.has(String(item.body.intention_id))||String(item.body.intention_id)===retrying):[];
  return (
    <section className="real-page">
      <header className="real-heading">
        <h1>Envios e suporte</h1>
          <div className="real-actions"><a href="#/configuracoes">Voltar às configurações</a><button disabled={data.refreshDisabled||syncBusy} onClick={data.refresh}>Atualizar</button></div>
      </header>
        <p className="operational-section-description">Acompanhe os envios e consulte informações para suporte. As operações salvas neste terminal são preservadas.</p>
      <Load {...data} loading={data.loading && !data.data} />
      <QueryStatus loading={Boolean(d)&&data.loading} stale={Boolean(d&&data.error)} loadingText="Atualizando envios e impedimentos…" staleText="Mostrando a última consulta; os impedimentos conhecidos permanecem visíveis até uma nova leitura bem-sucedida."/>
      <RecoveryPanel client={client} />
      {message && <p role="status">{message}</p>}
      {d?.local ? (
        <>
          <h2>Tentativas locais sem confirmação</h2>
          <p>Estas operações mantêm o mesmo identificador ao retomar; confira o resultado antes de repetir o cadastro.</p>
          {!localAttempts.length && <p>Nenhuma tentativa local precisa de conferência.</p>}
          {localAttempts.map((item) => (
            <article className="real-notice" key={String(item.body.intention_id)}>
              <p>{item.type==='sales.complete'?'Venda paga aguardando conferência':item.type==='sales.completeCredit'?'Venda fiado aguardando conferência':item.type==='cash.open'?'Abertura de caixa aguardando conferência':'Operação local aguardando conferência'}</p>
              <details><summary>Identificador para suporte</summary><code>{String(item.body.intention_id)}</code></details>
              {item.type.startsWith('sales.complete')&&<p>A confirmação dessa venda precisa ser conferida antes de iniciar outra tentativa. O estado dos envios não comprova a conclusão dela.</p>}
              <button disabled={Boolean(retrying)} onClick={() => {
                const id=String(item.body.intention_id);setRetrying(id);
                void client.retry(item).then(()=>{setMessage("Resultado recuperado.");data.reload();})
                  .catch((error:unknown)=>setMessage(error instanceof Error?error.message:"Não foi possível conferir o resultado."))
                  .finally(()=>{setRetrying(undefined);data.reload();});
              }}>{retrying===item.body.intention_id?"Conferindo…":"Conferir resultado"}</button>
            </article>
          ))}
          <dl className="real-details">
            <div>
              <dt>Aguardando envio</dt>
              <dd>{d.status.pending}</dd>
            </div>
            <div>
              <dt>Envios recebidos</dt>
              <dd>{d.status.acknowledged}</dd>
            </div>
            <div>
              <dt>Impedimentos</dt>
              <dd>{knownImpediments(d.status,d.conflicts,d.settings.requests?.items,localAttempts)}</dd>
            </div>
            <div>
              <dt>Último contato</dt>
              <dd>{formatTime(d.status.last_contact_at)}</dd>
            </div>
            <div>
              <dt>Último recibo</dt>
              <dd>{formatTime(d.status.last_receipt_at)}</dd>
            </div>
            <div>
              <dt>Estado do transporte</dt>
              <dd>
                {d.status.phase} ·{" "}
                {d.status.last_code ?? "sem código de transporte"}
              </dd>
            </div>
          </dl>
          <p>
            Envio automático:{" "}
            {d.status.automatic_sync_enabled
              ? "ativado"
              : "desativado na configuração desta instalação"}
            .
          </p>
          <ManualSync client={client} onFinished={data.reload} disabled={data.refreshDisabled} onBusyChange={setSyncBusy}/>
          <p role="status">{syncSummary(d.status,d.conflicts,d.settings.requests?.items,localAttempts)}</p>
          <p>Envios recebidos contam recibos de transporte. Uma proposta de configuração pode continuar aguardando confirmação ou em conflito mesmo com zero operações aguardando envio.</p>
          <section className="settings-card"><h2>Configurações de estoque</h2><StockPolicyStatus settings={d.settings} local actions={request=><SettingsRequestActions client={client} settings={d.settings} request={request} onChanged={data.reload}/>}/><a href="#/configuracoes/estoque">Ver nas configurações</a></section>
          <p>
            O envio manual não ativa a agenda automática. Operações e IDs são
            preservados.
          </p>
          <h2>Operações impedidas</h2>
          {!d.conflicts.length && <p>{knownImpediments(d.status,d.conflicts,d.settings.requests?.items,localAttempts)?'Confira as tentativas locais e as solicitações de configuração acima para resolver os impedimentos informados.':'Nenhum impedimento listado nesta consulta.'}</p>}
          {d.conflicts.map((c) => (
            <article className="real-notice" key={c.operation_id}>
              <p>
                {c.event_type} · sequência {c.device_seq} · {c.code}
              </p>
              <code>{c.operation_id}</code>
              <p>{conflictExplanation(c.code,c.event_type)}</p>
              {c.event_type.startsWith('settings.')?<a href={'#/configuracoes/estoque?solicitacao='+encodeURIComponent(c.operation_id)}>Revisar original</a>:client.context?.permissions.includes("recovery.manage") &&
                client.context.permissions.includes("users.manage") && (
                  <button
                    onClick={() => {
                      void client
                        .call<Page<Sale>>("query.sales", {
                          query: { operation_id: c.operation_id, limit: 1 },
                        })
                        .then((r) => setReview({ ...c, sale: r.items[0] }))
                        .catch((e: Error) => setMessage(e.message));
                    }}
                  >
                    Revisar original
                  </button>
                )}
            </article>
          ))}
          <h2>Propostas de cadastro</h2>
          {d.proposals.map((p) => (
            <article className="real-notice" key={p.intention_id}>
              <p>
                {String(p.proposal.name ?? p.entity_type)} · base{" "}
                {p.base_version} · {p.status}
              </p>
              {p.entity_type==='settings'?<a href={'#/configuracoes/estoque?solicitacao='+encodeURIComponent(p.intention_id)}>Revisar proposta de estoque</a>:canConfirmCatalog(client, p.entity_type) && (
                  <button
                    disabled={Boolean(confirming)}
                    onClick={() => {
                      setConfirming(p.intention_id);
                      void (async () => {
                        try {
                          if (p.status === "pending") {
                            await confirmCatalogProposal(client, p, "Salvamento pendente concluído pelo administrador.");
                            setMessage("Cadastro confirmado e atualizado neste terminal.");
                            data.reload();
                            return;
                          }
                          const current =
                            p.entity_type === "settings"
                              ? (await client.call<Settings>("settings.get"))
                                  .store
                              : await client.call<Record<string, unknown>>(
                                  "catalog.get",
                                  {
                                    entity_type: p.entity_type,
                                    id: p.entity_id,
                                  },
                                );
                          setReview({
                            ...p,
                            current_version: Number(current.version),
                            current,
                          });
                        } catch (error) {
                          if (
                            error instanceof ServiceError &&
                            error.code === "ENTITY_NOT_FOUND"
                          )
                            setReview({ ...p, current_version: 0 });
                          else
                            setMessage(
                              error instanceof Error
                                ? error.message
                                : "Não foi possível conferir o cadastro atual.",
                            );
                        } finally { setConfirming(undefined); }
                      })();
                    }}
                  >
                    {confirming === p.intention_id ? "Concluindo…" : p.status === "pending" ? "Concluir salvamento" : "Revisar conflito"}
                  </button>
                )}
            </article>
          ))}
        </>
      ) : d && !d.local ? (
        <>
          <Coverage scope="server_received" />
          {d.terminals.map((t) => (
            <article className="real-notice" key={t.device_id}>
              <h2>{t.code}</h2>
              <p>
                Recebido até sequência {t.received_seq} · impedidos no servidor:{" "}
                {t.impeded_operations}
              </p>
              <p>
                Último contato: {formatTime(t.last_contact_at)} · relato:{" "}
                {formatTime(t.last_report_at)}
              </p>
              <p>
                {t.queue_state === "unknown"
                  ? "Pendências locais desconhecidas."
                  : `Último relato: ${t.report?.pending} pendências, ${t.report?.conflicts} conflitos.`}
                {t.queue_state === "stale"
                  ? " Relato antigo; o terminal pode estar offline."
                  : ""}
              </p>
            </article>
          ))}
        </>
      ) : null}
      {review && !("intention_id" in review) && review.sale && (
        <p>
          <a href={"#/vendas/detalhe/" + review.sale.id}>
            Conferir {review.sale.number} � {money(review.sale.total_cents)}
          </a>
        </p>
      )}
      {review && (
        <FormDialog
          title={
            "intention_id" in review
              ? "Revisar proposta"
              : "Confirmar fato original"
          }
          description={
            "intention_id" in review
              ? `Proposto: ${String(review.proposal.name ?? review.entity_type)}; preço ${typeof review.proposal.price_cents === "number" ? money(review.proposal.price_cents) : "não aplicável"}. Confirmado: ${String(review.current?.name ?? "sem cadastro confirmado")}; preço ${typeof review.current?.price_cents === "number" ? money(review.current.price_cents) : "não aplicável"}. Escolha os campos a reaplicar; os demais campos confirmados serão mantidos.`
              : `Confira no histórico o fato pago original da operação ${review.operation_id}. A confirmação mantém IDs e conteúdo e não descarta a venda.`
          }
          fields={[
            ...("intention_id" in review
              ? [
                  {
                    key: "action",
                    label: "Decisão",
                    options: [
                      { value: "accept_proposal", label: "Aceitar proposta" },
                      {
                        value: "reject_proposal",
                        label: "Manter servidor e rejeitar proposta",
                      },
                      {
                        value: "reapply_proposal",
                        label: "Reaplicar preço/nome sobre versão atual",
                      },
                    ],
                  },
                  {
                    key: "name",
                    label: "Novo nome (opcional ao reaplicar)",
                    optional: true,
                  },
                  {
                    key: "price",
                    label: "Novo preço (opcional ao reaplicar)",
                    optional: true,
                  },
                ]
              : []),
            { key: "reason", label: "Justificativa da revisão" },
          ]}
          onClose={() => setReview(undefined)}
          onSubmit={async (v) => {
            const proposal = "intention_id" in review,
              patch = {
                ...(v.name ? { name: v.name } : {}),
                ...(v.price ? { price_cents: cents(v.price) } : {}),
              };
            await client.mutate(
              "sync.submitResolution",
              {
                operation_id: proposal
                  ? review.intention_id
                  : review.operation_id,
                expected_version: 1,
                action: proposal ? v.action : "confirm_original",
                reason: v.reason,
                ...(v.action === "reapply_proposal"
                  ? {
                      expected_entity_version: review.current_version ?? 0,
                      patch,
                    }
                  : {}),
              },
              "resolution:" +
                (proposal ? review.intention_id : review.operation_id),
            );
            data.reload();
          }}
        />
      )}
    </section>
  );
}





