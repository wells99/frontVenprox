import { ManualSync } from "./ManualSync";
import { ReceiptPanel } from "./ReceiptPanel";
import { SaleSuccessDialog } from "./SaleSuccessDialog";
import { canConfirmCatalog, confirmCatalogProposal, saveCatalogChange } from "../services/catalog-save";
import { RecoveryPanel } from "./RecoveryPanel";
import { useData } from "./useData";
import { periodForDays } from "../services/period";
import { useEffect, useRef, useState } from "react";
import { ServiceError } from "../services/client";
import type { Reversal } from "../services/models";
import { AdminSettings } from "./AdminSettings";
import { SessionSettings } from "./SessionSettings";
import { ReportDetails } from "./ReportDetails";
import type { Client } from "../services/client";
import type {
  Sale,
  Session,
  Product,
  Customer,
  Category,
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
import { Load, Coverage, FormDialog, type Field } from "./shared";
const methodNames = {
  cash: "Dinheiro",
  credit: "Crédito",
  debit: "Débito",
  pix: "Pix",
};
const currency = (n: number | null | undefined) =>
  n == null ? "" : (n / 100).toFixed(2).replace(".", ",");
export function SalesView({
  client,
  route,
}: {
  client: Client;
  route: string;
}) {
  const [saved] = useState(() =>
    client.remember<{ after?: string; period: string; device: string }>(
      "sales-filters",
    ),
  );
  const confirmed = route.includes("/confirmacao/"),
    id = route.startsWith("/vendas/detalhe/")
      ? route.split("/")[3]
      : route.startsWith("/vendas/nova/confirmacao/")
        ? route.split("/")[4]
        : undefined,
    detailId = confirmed ? undefined : id,
    [after, setAfter] = useState<string | undefined>(saved?.after),
    [period, setPeriod] = useState(saved?.period ?? ""),
    [device, setDevice] = useState(saved?.device ?? ""),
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
                ...(after ? { after } : {}),
                ...(period
                  ? {
                      from: period + "T00:00:00.000Z",
                      to: new Date(
                        Date.parse(period + "T00:00:00.000Z") + 86400000,
                      ).toISOString(),
                    }
                  : {}),
                ...(device ? { device_id: device } : {}),
              },
            }),
      route + ":" + after + ":" + period + ":" + device,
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
  useEffect(() => {
    client.remember("sales-filters", { after, period, device });
  }, [client, after, period, device]);
  const result = data.data,
    detail = result && "sale" in result ? result : undefined,
    list = result && "items" in result ? result : undefined,
    completedSale = completed.data?.sale;
  useEffect(() => {
    if (!id && list) {
      const focus = client.remember<{ focus?: string }>("sale-origin")?.focus;
      if (focus) document.getElementById(focus)?.focus();
    }
  }, [client, id, list]);
  return (
    <section className="real-page">
      <header className="real-heading">
        <h1>
          {confirmed ? "Vendas" : id ? "Detalhe da venda" : "Vendas"}
        </h1>
        {!id &&
          client.local &&
          client.context?.permissions.includes("sales.create") && (
            <a
              className="sales-primary"
              id="new-sale-button"
              href="#/vendas/nova"
            >
              Nova venda
            </a>
          )}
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
      {!client.local && !id && (
        <p className="real-notice">
          As vendas são realizadas no aplicativo Windows.
        </p>
      )}
      <Load {...data} />
      {id && !confirmed && detail && client.local && <ReceiptPanel key={id} client={client} saleId={id} />}
      {result && <Coverage scope={result.scope} as_of={result.as_of} />}
      <div className="real-filters">
        {!id && (
          <>
            <label>
              Data UTC da venda
              <input
                type="date"
                value={period}
                onChange={(e) => {
                  setAfter(undefined);
                  setPeriod(e.target.value);
                }}
              />
            </label>
            {!client.local && (
              <label>
                Terminal (UUID, opcional)
                <input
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
        <button onClick={data.reload}>Atualizar</button>
      </div>
      {list && (
        <>
          <table className="real-table">
            <thead>
              <tr>
                <th>Venda</th>
                <th>Data</th>
                <th>Cliente</th>
                <th>Total</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((sale) => (
                <tr key={sale.id}>
                  <td>
                    <a
                      id={"sale-link-" + sale.id}
                      href={"#/vendas/detalhe/" + sale.id}
                      onClick={() =>
                        client.remember("sale-origin", {
                          route: "/vendas",
                          focus: "sale-link-" + sale.id,
                        })
                      }
                    >
                      {sale.number}
                    </a>
                  </td>
                  <td>{formatTime(sale.local_commit_at)}</td>
                  <td>{sale.customer_name ?? "Sem cliente"}</td>
                  <td>{money(sale.total_cents)}</td>
                  <td>
                    {sale.status === "reversed" ? "Revertida" : "Concluída"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.items.length && <p>Nenhuma venda nesta abrangência.</p>}
          <div className="real-actions">
            <button disabled={!after} onClick={() => setAfter(undefined)}>
              Primeira página
            </button>
            <button
              disabled={!list.next_cursor}
              onClick={() => setAfter(list.next_cursor!)}
            >
              Próxima página
            </button>
          </div>
        </>
      )}
      {detail && (
        <>
          <h2>{detail.sale.number}</h2>
          <dl className="real-details">
            <div>
              <dt>Terminal</dt>
              <dd>{detail.sale.device_code}</dd>
            </div>
            <div>
              <dt>Operador</dt>
              <dd>{detail.sale.operator_name ?? detail.sale.operator_id}</dd>
            </div>
            <div>
              <dt>Sessão</dt>
              <dd>{detail.sale.session_id}</dd>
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
          {detail.sale.payments?.map((p) => (
            <p key={p.id}>
              {methodNames[p.method]}: {money(p.applied_cents)} · entregue{" "}
              {money(p.tendered_cents)} · troco {money(p.change_cents)}
            </p>
          ))}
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
          sale={completedSale}
          onClose={() => window.location.replace("#/vendas")}
          onNewSale={() => window.location.replace("#/vendas/nova")}
          onReceipt={() => window.location.replace("#/vendas/detalhe/" + completedSale.id)}
        />
      )}
    </section>
  );
}
export function CashView({ client, route }: { client: Client; route: string }) {
  const openingForSale = useRef(false);
  const [after, setAfter] = useState<string>(),
    [selected, setSelected] = useState<string | undefined>(() =>
      route.startsWith("/caixa/movimentos/") ? route.split("/")[3] : undefined,
    ),
    [originId, setOriginId] = useState<string | undefined>(() =>
      route.startsWith("/caixa/movimentos/") ? route.split("/")[4] : undefined,
    ),
    [movementAfter, setMovementAfter] = useState<string>(),
    [kind, setKind] = useState(""),
    [method, setMethod] = useState(""),
    [actionError, setActionError] = useState(""),
    [action, setAction] = useState<
      "opening" | "supply" | "withdrawal" | "closing"
    >(),
    [preview, setPreview] = useState<{
      session_version: number;
      previous_device_seq: string;
      expected_by_method: Totals;
    }>(),
    data = useData(
      async () => {
        const page = await client.call<Page<Session>>("cash.listSessions", {
            query: { limit: 50, ...(after ? { after } : {}) },
          }),
          current = client.local
            ? (
                await client.call<{ session: Session | null }>(
                  "cash.getCurrent",
                )
              ).session
            : null;
        const id = selected ?? current?.id ?? page.items[0]?.id;
        const movements = id
            ? await client.call<
                Page<{
                  id: string;
                  kind: string;
                  method: keyof Totals;
                  amount_cents: number;
                  occurred_at: string;
                  reason: string;
                }>
              >("cash.getMovements", {
                id,
                query: {
                  limit: 100,
                  ...(movementAfter ? { after: movementAfter } : {}),
                  ...(kind ? { kind } : {}),
                  ...(method ? { method } : {}),
                  ...(originId ? { origin_id: originId } : {}),
                },
              })
            : undefined,
          closure = id
            ? await client.call<{
                closure: null | {
                  expected_by_method: Totals;
                  counted_by_method: Totals;
                  difference_by_method: Totals;
                  reconciliation: string;
                };
              }>("query.closure", { id })
            : undefined;
        return { page, current, id, movements, closure };
      },
      route +
        ":" +
        after +
        ":" +
        selected +
        ":" +
        movementAfter +
        ":" +
        kind +
        ":" +
        method +
        ":" +
        originId,
    ),
    opening = action === "opening" || route.startsWith("/caixa/abertura"),
    d = data.data;
  return (
    <section className="real-page">
      <header className="real-heading">
        <h1 id="cash-title" tabIndex={-1}>
          Caixa
        </h1>
        <button onClick={data.reload}>Atualizar</button>
      </header>
      <Load {...data} />
      {d && (
        <>
          {actionError && (
            <p className="real-error" role="alert">
              {actionError}
            </p>
          )}
          <Coverage scope={d.page.scope} as_of={d.page.as_of} />
          {client.local ? (
            <div className="real-actions">
              {!d.current ? (
                <button
                  className="sales-primary"
                  id="open-cash-button"
                  disabled={!client.context?.permissions.includes("cash.open")}
                  onClick={() => setAction("opening")}
                >
                  Abrir caixa
                </button>
              ) : (
                <>
                  <strong>Sessão atual: {d.current.id.slice(0, 8)}</strong>
                  {client.context?.permissions.includes("cash.adjust") && (
                    <>
                      <button onClick={() => setAction("supply")}>
                        Suprimento
                      </button>
                      <button onClick={() => setAction("withdrawal")}>
                        Sangria
                      </button>
                    </>
                  )}
                  {client.context?.permissions.includes("cash.close") && (
                    <button
                      onClick={() => {
                        void client
                          .call<{ preview: NonNullable<typeof preview> }>(
                            "cash.previewClose",
                            { session_id: d.current!.id },
                          )
                          .then((p) => {
                            setPreview(p.preview);
                            setAction("closing");
                          })
                          .catch((error: Error) =>
                            setActionError(error.message),
                          );
                      }}
                    >
                      Conferir e fechar
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <p className="real-notice">
              A abertura, os movimentos e o fechamento são realizados no
              terminal Windows.
            </p>
          )}
          <table className="real-table">
            <thead>
              <tr>
                <th>Sessão</th>
                <th>Terminal</th>
                <th>Data comercial</th>
                <th>Estado</th>
                <th>Dinheiro esperado</th>
              </tr>
            </thead>
            <tbody>
              {d.page.items.map((s) => (
                <tr key={s.id}>
                  <td>
                    <button
                      onClick={() => {
                        setSelected(s.id);
                        setMovementAfter(undefined);
                        setOriginId(undefined);
                      }}
                    >
                      {s.id.slice(0, 8)}
                    </button>
                  </td>
                  <td>{s.device_id}</td>
                  <td>{s.business_date}</td>
                  <td>
                    {s.status === "open" ? "Aberta" : "Fechada"}
                  </td>
                  <td>{money(s.expected_by_method.cash)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!d.page.items.length && <p>Nenhuma sessão.</p>}
          <button
            disabled={!d.page.next_cursor}
            onClick={() => setAfter(d.page.next_cursor!)}
          >
            Próximas sessões
          </button>
          {d.id && (
            <>
              <h2>Livro da sessão {d.id.slice(0, 8)}</h2>
              {originId && (
                <p>
                  Movimentos da venda selecionada.{" "}
                  <button
                    onClick={() => {
                      setOriginId(undefined);
                      setMovementAfter(undefined);
                    }}
                  >
                    Ver toda a sessão
                  </button>
                </p>
              )}
              <div className="real-filters">
                <label>
                  Tipo de movimento
                  <select
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value);
                      setMovementAfter(undefined);
                    }}
                  >
                    <option value="">Todos</option>
                    {Object.entries({
                      opening: "Abertura",
                      supply: "Suprimento",
                      withdrawal: "Sangria",
                      sale: "Venda",
                      refund: "Restituição",
                      credit_receipt: "Recebimento de fiado",
                    }).map(([key, label]) => (
                      <option value={key} key={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Meio
                  <select
                    value={method}
                    onChange={(e) => {
                      setMethod(e.target.value);
                      setMovementAfter(undefined);
                    }}
                  >
                    <option value="">Todos</option>
                    {Object.entries(methodNames).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <table className="real-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Tipo</th>
                    <th>Meio</th>
                    <th>Valor</th>
                    <th>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {d.movements?.items.map((m) => (
                    <tr key={m.id}>
                      <td>{formatTime(m.occurred_at)}</td>
                      <td>{m.kind}</td>
                      <td>{methodNames[m.method]}</td>
                      <td>{money(m.amount_cents)}</td>
                      <td>{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="real-actions">
                <button
                  disabled={!movementAfter}
                  onClick={() => setMovementAfter(undefined)}
                >
                  Primeiros movimentos
                </button>
                <button
                  disabled={!d.movements?.next_cursor}
                  onClick={() => setMovementAfter(d.movements!.next_cursor!)}
                >
                  Próximos movimentos
                </button>
              </div>
              {d.closure?.closure && (
                <>
                  <h3>Fechamento preservado</h3>
                  {Object.entries(methodNames).map(([k, label]) => (
                    <p key={k}>
                      {label}: esperado{" "}
                      {money(
                        d.closure!.closure!.expected_by_method[
                          k as keyof Totals
                        ],
                      )}
                      , contado{" "}
                      {money(
                        d.closure!.closure!.counted_by_method[
                          k as keyof Totals
                        ],
                      )}
                      , diferença{" "}
                      {money(
                        d.closure!.closure!.difference_by_method[
                          k as keyof Totals
                        ],
                      )}
                    </p>
                  ))}
                </>
              )}
            </>
          )}
        </>
      )}
      {opening && client.local && (
        <FormDialog
          title="Abrir caixa"
          fields={[
            { key: "amount", label: "Dinheiro inicial (R$)", value: "0,00", selectOnFocus: true },
          ]}
          onClose={() => {
            setAction(undefined);
            window.location.hash = route.includes("retorno=venda")
              ? openingForSale.current ? "/vendas/nova" : "/vendas"
              : "/caixa";
            openingForSale.current = false;
          }}
          onSubmit={async (v) => {
            const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
              business_date = new Intl.DateTimeFormat("en-CA", {
                timeZone: time_zone,
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
              }).format(new Date());
            await client.mutate(
              "cash.open",
              {
                input: {
                  opening_cents: cents(v.amount),
                  business_date,
                  time_zone,
                },
              },
              "cash-open",
            );
            openingForSale.current = route.includes("retorno=venda");
            setAction(undefined);
            data.reload();
          }}
        />
      )}
      {(action === "supply" || action === "withdrawal") && d?.current && (
        <FormDialog
          title={action === "supply" ? "Suprimento" : "Sangria"}
          fields={[
            { key: "amount", label: "Valor em dinheiro (R$)" },
            { key: "reason", label: "Motivo" },
          ]}
          onClose={() => setAction(undefined)}
          onSubmit={async (v) => {
            await client.mutate(
              action === "supply"
                ? "cash.registerSupply"
                : "cash.registerWithdrawal",
              {
                input: {
                  session_id: d.current!.id,
                  amount_cents: cents(v.amount),
                  reason: v.reason,
                },
              },
              "cash-movement",
            );
            data.reload();
          }}
        />
      )}
      {action === "closing" && d?.current && preview && (
        <FormDialog
          title="Conferência e fechamento"
          description={Object.entries(methodNames)
            .map(
              ([k, l]) =>
                l +
                ": esperado " +
                money(preview.expected_by_method[k as keyof Totals]),
            )
            .join(" · ")}
          fields={[
            ...Object.entries(methodNames).map(([key, label]) => ({
              key,
              label: label + " contado (R$)",
              value: currency(preview.expected_by_method[key as keyof Totals]),
            })),
            {
              key: "reason",
              label: "Motivo da diferença (se houver)",
              optional: true,
            },
          ]}
          onClose={() => setAction(undefined)}
          onSubmit={async (v) => {
            await client.mutate(
              "cash.close",
              {
                input: {
                  session_id: d.current!.id,
                  expected_version: preview.session_version,
                  expected_device_seq: preview.previous_device_seq,
                  counted_by_method: Object.fromEntries(
                    Object.keys(methodNames).map((m) => [m, cents(v[m])]),
                  ),
                  reason: v.reason || null,
                },
              },
              "cash-close:" + d.current!.id,
            );
            data.reload();
          }}
        />
      )}
    </section>
  );
}
export function CatalogView({
  client,
  kind,
}: {
  client: Client;
  kind: "products" | "customers" | "categories";
}) {
  const [saved, setSaved] = useState("");
  const [query, setQuery] = useState(""),
    [after, setAfter] = useState<string>(),
    [edit, setEdit] = useState<Product | Customer | Category | "new">(),
    data = useData(
      () =>
        client.call<Page<Product | Customer | Category>>("catalog.search", {
          entity_type: kind,
          query: { q: query, limit: 50, ...(after ? { after } : {}) },
        }),
      kind + ":" + query + ":" + after,
    ),
    title =
      kind === "products"
        ? "Produtos"
        : kind === "customers"
          ? "Clientes"
          : "Categorias",
    canWrite = client.context?.permissions.includes(
      kind === "customers" && client.local ? "sales.create" : "catalog.write",
    ),
    row = edit && edit !== "new" ? edit : undefined;
  const fields: Field[] = [
    { key: "name", label: "Nome", value: row?.name },
    ...(kind === "products"
      ? [
          {
            key: "internal_code",
            label: "Código interno",
            value: (row as Product)?.internal_code,
          },
          {
            key: "price",
            label: "Preço (R$)",
            value: currency((row as Product)?.price_cents),
          },
          ...(client.context?.permissions.includes("costs.read")
            ? [
                {
                  key: "cost",
                  label: "Custo (R$) — vazio significa desconhecido",
                  optional: true,
                  value: currency((row as Product)?.cost_cents),
                },
              ]
            : []),
          {
            key: "barcode",
            label: "Códigos de barras separados por vírgula (opcional)",
            optional: true,
            value: (row as Product)?.barcodes?.join(", ") ?? "",
          },
        ]
      : kind === "customers"
        ? [
            {
              key: "phone",
              label: "Telefone (opcional)",
              type: "tel",
              optional: true,
              digitsOnly: true,
              value: (row as Customer)?.phone ?? "",
            },
            {
              key: "email",
              label: "E-mail (opcional)",
              type: "email",
              optional: true,
              value: (row as Customer)?.email ?? "",
            },
          ]
        : []),
    {
      key: "active",
      label: "Situação",
      value: row?.active === false ? "false" : "true",
      options: [
        { value: "true", label: "Ativo" },
        { value: "false", label: "Inativo" },
      ],
    },
  ];
  return (
    <section className="real-page">
      <header className="real-heading">
        <h1>{title}</h1>
        {canWrite && !(client.local && kind === "categories") && (
          <button className="sales-primary" onClick={() => setEdit("new")}>
            Novo{" "}
            {kind === "products"
              ? "produto"
              : kind === "customers"
                ? "cliente"
                : "cadastro"}
          </button>
        )}
        {kind === "products" && <a href="#/produtos/categorias">Categorias</a>}
      </header>
      <div className="real-filters">
        <label>
          Buscar
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAfter(undefined);
            }}
          />
        </label>
        <button onClick={data.reload}>Atualizar</button>
      </div>
      <Load {...data} />
      {saved && <p role="status">{saved}</p>}
      {data.data && (
        <>
          <Coverage scope={data.data.scope} as_of={data.data.as_of} />
          <table className="real-table">
            <thead>
              <tr>
                <th>Nome</th>
                {kind === "products" && (
                  <>
                    <th>Código</th>
                    <th>Preço</th>
                    {client.context?.permissions.includes("costs.read") && (
                      <th>Custo</th>
                    )}
                  </>
                )}
                <th>Versão</th>
                <th>Situação</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {data.data.items.map((item) => (
                <tr key={item.id}>
                  <td>{item.name}</td>
                  {"price_cents" in item && (
                    <>
                      <td>{item.internal_code}</td>
                      <td>{money(item.price_cents)}</td>
                      {client.context?.permissions.includes("costs.read") && (
                        <td>{money(item.cost_cents)}</td>
                      )}
                    </>
                  )}
                  <td>{item.version}</td>
                  <td>{item.active ? "Ativo" : "Inativo"}</td>
                  <td>
                    <button
                      disabled={
                        !client.context?.permissions.includes("catalog.write")
                      }
                      onClick={() => setEdit(item)}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.data.items.length && <p>Nenhum cadastro encontrado.</p>}
          <button
            disabled={!data.data.next_cursor}
            onClick={() => setAfter(data.data!.next_cursor!)}
          >
            Próxima página
          </button>
        </>
      )}
      {edit && (
        <FormDialog
          key={row?.id ?? "new"}
          title={edit === "new" ? "Novo cadastro" : "Editar cadastro"}
          fields={fields}
          onClose={() => setEdit(undefined)}
          onSubmit={async (v) => {
            const input: Record<string, unknown> = {
              name: v.name,
              active: v.active === "true",
              ...(row ? { expected_version: row.version } : {}),
            };
            if (kind === "products")
              Object.assign(input, {
                internal_code: v.internal_code,
                price_cents: cents(v.price),
                ...(client.context?.permissions.includes("costs.read")
                  ? { cost_cents: v.cost ? cents(v.cost) : null }
                  : {}),
                ...(row ? {} : { unit: "unit" }),
                barcodes: v.barcode
                  ? v.barcode
                      .split(",")
                      .map((value) => value.trim())
                      .filter(Boolean)
                  : [],
              });
            if (kind === "customers")
              Object.assign(input, {
                phone: v.phone || null,
                email: v.email || null,
              });
            setSaved(await saveCatalogChange(client, kind,
              { ...(row ? { id: row.id } : {}), input },
              "catalog:" + kind + ":" + (row?.id ?? "new")));
            data.reload();
          }}
        />
      )}
    </section>
  );
}
export function StockView({ client }: { client: Client }) {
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
          { query: { limit: 50, ...(after ? { after } : {}) } },
        ),
      tab + ":" + after,
    );
  return (
    <section className="real-page">
      <header className="real-heading">
        <h1>Estoque</h1>
        <button onClick={data.reload}>Atualizar</button>
      </header>
      <div className="real-actions">
        <button
          onClick={() => {
            setTab("balances");
            setAfter(undefined);
          }}
        >
          Saldos
        </button>
        <button
          onClick={() => {
            setTab("movements");
            setAfter(undefined);
          }}
        >
          Movimentos
        </button>
      </div>
      <Load {...data} />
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
                  <td>{String(r.name ?? r.product_id)}</td>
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
                      <button onClick={() => setMove(r as typeof move)}>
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
            {
              key: "cost",
              label: "Custo unitário da entrada (R$), se conhecido",
              optional: true,
            },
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
  const [savedFilter] = useState(() =>
    client.remember<{
      from: string;
      to: string;
      time_zone: string;
      group?: "day" | "hour";
    }>("report-filter"),
  );
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
  );
  const [from, setFrom] = useState(() =>
      savedFilter
        ? new Intl.DateTimeFormat("en-CA", {
            timeZone: savedFilter.time_zone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date(savedFilter.from))
        : today,
    ),
    [to, setTo] = useState(() =>
      savedFilter
        ? new Intl.DateTimeFormat("en-CA", {
            timeZone: savedFilter.time_zone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date(Date.parse(savedFilter.to) - 1))
        : today,
    ),
    [zone, setZone] = useState(
      savedFilter?.time_zone ??
        Intl.DateTimeFormat().resolvedOptions().timeZone,
    ),
    [filter, setFilter] = useState(
      () => savedFilter ?? periodForDays(today, today, zone),
    ),
    [group, setGroup] = useState<"day" | "hour">(savedFilter?.group ?? "day"),
    [periodError, setPeriodError] = useState(""),
    data = useData(
      () =>
        client.call<Report>("query.summary", { query: { ...filter, group } }),
      JSON.stringify(filter) + group,
    );
  useEffect(() => {
    client.remember("report-filter", { ...filter, group });
  }, [client, filter, group]);
  return (
    <section className="real-page">
      <header className="real-heading">
        <h1>Relatórios</h1>
      </header>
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
          <input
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
      <Load {...data} />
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
          <div className="real-cards">
            {[
              ["Vendas brutas", data.data.gross_sales_cents],
              ["Estornos no período", data.data.refunds_cents],
              ["Líquido do movimento", data.data.net_movement_cents],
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
            {data.data.sale_count} vendas. Venda pela data do commit; estorno
            pela própria data. O ticket usa o total bruto e a quantidade das
            mesmas vendas. A gaveta inclui abertura/suprimento/sangria e somente
            dinheiro.
          </p>
          <table className="real-table">
            <thead>
              <tr>
                <th>Meio</th>
                <th>Recebido em vendas</th>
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
                  </td>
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
export function SettingsView({
  client,
  route,
}: {
  client: Client;
  route: string;
}) {
  const [edit, setEdit] = useState(false),
    [saved, setSaved] = useState(""),
    data = useData(() => client.call<Settings>("settings.get"), "settings", {keepPreviousData:true});
  return route.includes("/envios") ? (
    <SyncView client={client} />
  ) : (
    <section className="real-page">
      <header className="real-heading">
        <h1>Configurações</h1>
        <a href="#/configuracoes/envios">Envios e suporte</a>
      </header>
      <Load {...data} />
      {saved && <p role="status">{saved}</p>}
      {client.local&&data.data?.terminal&&<SessionSettings client={client} terminal={data.data.terminal} onSaved={data.reload} />}
      {data.data && (
        <>
          <p>
            Política confirmada:{" "}
            {data.data.store.stock_policy === "permissive"
              ? "estoque permissivo"
              : "estoque estrito somente local"}{" "}
            · versão {data.data.store.version}
          </p>
          {client.context?.permissions.includes("settings.manage") && (
            <button className="sales-primary" onClick={() => setEdit(true)}>
              Alterar política de estoque
            </button>
          )}
          <p>
            Fotos e impressão automática permanecem desligadas. Os detalhes de conexão e das tentativas de envio estão em Envios e suporte.
          </p>
        </>
      )}
      <AdminSettings client={client} />
      {edit && data.data && (
        <FormDialog
          title="Política de estoque"
          description="O modo estrito verifica apenas o terminal local; não garante saldo global entre caixas offline. O administrador conectado salva e aplica a alteração nesta ação. Sem confirmação, a proposta fica preservada."
          fields={[
            {
              key: "stock_policy",
              label: "Política",
              value: data.data.store.stock_policy,
              options: [
                { value: "permissive", label: "Permissivo" },
                {
                  value: "require_stock",
                  label: "Estrito somente neste terminal",
                },
              ],
            },
          ]}
          onClose={() => setEdit(false)}
          onSubmit={async (v) => {
            setSaved(await saveCatalogChange(
              client, "settings",
              {
                input: {
                  expected_version: data.data!.store.version,
                  stock_policy: v.stock_policy,
                  strict_scope: "local_terminal",
                },
              },
              "settings",
            ));
            data.reload();
          }}
        />
      )}
    </section>
  );
}
function SyncView({ client }: { client: Client }) {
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
            }
          : {
              local: false as const,
              terminals: (await client.call<Page<Terminal>>("sync.terminals"))
                .items,
            },
      "sync",
    ),
    [message, setMessage] = useState(""),
    [confirming, setConfirming] = useState<string>(),
    [retrying, setRetrying] = useState<string>();
  const d = data.data;
  return (
    <section className="real-page">
      <header className="real-heading">
        <h1>Envios e suporte</h1>
        <button onClick={data.reload}>Atualizar</button>
      </header>
      <Load {...data} />
      <RecoveryPanel client={client} />
      {message && <p role="status">{message}</p>}
      {d?.local ? (
        <>
          <h2>Tentativas locais sem resposta</h2>
          <p>Estas operações mantêm o mesmo identificador ao retomar; confira o resultado antes de repetir o cadastro.</p>
          {!client.visiblePending().length && <p>Nenhuma tentativa local precisa de conferência.</p>}
          {client.visiblePending().map((item) => (
            <article className="real-notice" key={String(item.body.intention_id)}>
              <p>{item.type} · {String(item.body.intention_id)}</p>
              <button disabled={Boolean(retrying)} onClick={() => {
                const id=String(item.body.intention_id);setRetrying(id);
                void client.retry(item).then(()=>{setMessage("Resultado recuperado.");data.reload();})
                  .catch((error:unknown)=>setMessage(error instanceof Error?error.message:"Não foi possível conferir o resultado."))
                  .finally(()=>setRetrying(undefined));
              }}>{retrying===item.body.intention_id?"Conferindo…":"Conferir resultado"}</button>
            </article>
          ))}
          <dl className="real-details">
            <div>
              <dt>Pendentes</dt>
              <dd>{d.status.pending}</dd>
            </div>
            <div>
              <dt>Confirmadas</dt>
              <dd>{d.status.acknowledged}</dd>
            </div>
            <div>
              <dt>Impedimentos</dt>
              <dd>{d.status.conflicts}</dd>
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
              <dt>Estado</dt>
              <dd>
                {d.status.phase} ·{" "}
                {d.status.last_code ?? "sem impedimento informado"}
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
          <ManualSync client={client} onFinished={data.reload} />
          <p>
            O envio manual não ativa a agenda automática. Operações e IDs são
            preservados.
          </p>
          <h2>Operações impedidas</h2>
          {!d.conflicts.length && <p>Nenhum impedimento conhecido.</p>}
          {d.conflicts.map((c) => (
            <article className="real-notice" key={c.operation_id}>
              <p>
                {c.event_type} · sequência {c.device_seq} · {c.code}
              </p>
              <code>{c.operation_id}</code>
              {client.context?.permissions.includes("recovery.manage") &&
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
              {canConfirmCatalog(client, p.entity_type) && (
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
