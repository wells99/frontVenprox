import { useEffect, useState } from "react";
import type { Client } from "../services/client";
import type { Page, Report } from "../services/models";
import { formatMoney } from "../services/models";
import { useData } from "./useData";
import { Coverage, Load } from "./shared";
import "../features/reports/reports.css";
type Event = {
  id: string;
  sale_id: string;
  number: string;
  occurred_at: string;
  kind: "sale" | "reversal";
  amount_cents: number;
};
export function ReportDetails({
  client,
  report,
  group,
  onGroup,
}: {
  client: Client;
  report: Report;
  group: "day" | "hour";
  onGroup: (group: "day" | "hour") => void;
}) {
  const periodKey = JSON.stringify(report.period);
  const [saved] = useState(() =>
    client.remember<{
      periodKey: string;
      bucket?: Report["buckets"][number];
      after?: string;
    }>("report-detail"),
  );
  const [bucket, setBucket] = useState<Report["buckets"][number] | undefined>(
      () => (saved?.periodKey === periodKey ? saved.bucket : undefined),
    ),
    [after, setAfter] = useState<string | undefined>(() =>
      saved?.periodKey === periodKey ? saved.after : undefined,
    ),
    [stock, setStock] = useState(false),
    [stockAfter, setStockAfter] = useState<string>();
  useEffect(() => {
    client.remember("report-detail", { periodKey, bucket, after });
  }, [client, periodKey, bucket, after]);
  const query = {
    from: bucket?.from ?? report.period.from,
    to: bucket?.to ?? report.period.to,
    time_zone: report.period.time_zone,
    ...(after ? { after } : {}),
    limit: 50,
  };
  const events = useData(
      () => client.call<Page<Event>>("query.reportEvents", { query }),
      JSON.stringify(query) + report.as_of,
    ),
    balances = useData(
      () =>
        stock
          ? client.call<
              Page<{
                product_id: string;
                name: string;
                quantity_milli: number;
                unit: string;
              }>
            >("stock.getBalances", {
              query: {
                limit: 50,
                ...(stockAfter ? { after: stockAfter } : {}),
              },
            })
          : Promise.resolve(undefined),
      String(stock) + stockAfter,
    );
  useEffect(() => {
    const focus = client.remember<{ focus?: string }>("sale-origin")?.focus;
    if (focus) document.getElementById(focus)?.focus();
  }, [client, events.data]);
  const max = Math.max(1, ...report.buckets.map((b) => Math.abs(b.net_cents)));
  return (
    <>
      <section className="report-chart">
        <div className="real-heading">
          <h2>Movimento por {group === "day" ? "dia" : "hora"}</h2>
          <label className="report-grouping">
            Agrupar
            <select
              aria-label="Agrupar"
              value={group}
              onChange={(e) => {
                setBucket(undefined);
                setAfter(undefined);
                onGroup(e.target.value as "day" | "hour");
              }}
            >
              <option value="day">Dia</option>
              <option value="hour">Hora</option>
            </select>
          </label>
        </div>
        <p>
          Selecione uma faixa para consultar suas vendas e restituições.
          Horários seguem {report.period.time_zone}; o estorno não muda a data
          original da venda.
        </p>
        {report.bucket_coverage === "limit_exceeded" ? (
          <p role="status">
            O gráfico excedeu o limite de detalhamento. Reduza o período; os
            totais acima continuam completos.
          </p>
        ) : !report.buckets.length ? (
          <p>Nenhum movimento neste período.</p>
        ) : (
          <div className="report-chart-scroll">
            <div className="report-bars">
              {report.buckets.map((b) => (
                <button
                  key={b.key}
                  aria-label={b.label + ": " + formatMoney(b.net_cents)}
                  aria-pressed={bucket?.key === b.key}
                  onClick={() => {
                    setBucket(bucket?.key === b.key ? undefined : b);
                    setAfter(undefined);
                  }}
                >
                  <strong>{formatMoney(b.net_cents)}</strong>
                  <span className="report-bar-track" aria-hidden="true">
                    <span className="report-positive-track">
                      <i
                        style={{
                          height:
                            b.net_cents > 0
                              ? (b.net_cents / max) * 100 + "%"
                              : "0",
                        }}
                      />
                    </span>
                    <span className="report-negative-track">
                      <i
                        style={{
                          height:
                            b.net_cents < 0
                              ? (-b.net_cents / max) * 100 + "%"
                              : "0",
                        }}
                      />
                    </span>
                  </span>
                  <small>{b.label}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      <section>
        <h2>
          Vendas e restituições {bucket ? "da faixa selecionada" : "do período"}
        </h2>
        <Load {...events} />
        {events.data && (
          <>
            <Coverage scope={events.data.scope} as_of={events.data.as_of} />
            <table className="real-table">
              <thead>
                <tr>
                  <th>Data do movimento</th>
                  <th>Tipo</th>
                  <th>Venda original</th>
                  <th>Valor</th>
                </tr>
              </thead>
              <tbody>
                {events.data.items.map((e) => (
                  <tr key={e.kind + e.id}>
                    <td>
                      {new Date(e.occurred_at).toLocaleString("pt-BR", {
                        timeZone: report.period.time_zone,
                      })}
                    </td>
                    <td>{e.kind === "sale" ? "Venda" : "Restituição"}</td>
                    <td>
                      <a
                        id={"report-event-" + e.kind + e.id}
                        href={"#/vendas/detalhe/" + e.sale_id}
                        onClick={() =>
                          client.remember("sale-origin", {
                            route: "/relatorios",
                            focus: "report-event-" + e.kind + e.id,
                          })
                        }
                      >
                        {e.number}
                      </a>
                    </td>
                    <td>{formatMoney(e.amount_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!events.data.items.length && <p>Nenhum evento nesta faixa.</p>}
            <div className="real-actions">
              <button disabled={!after} onClick={() => setAfter(undefined)}>
                Primeiros eventos
              </button>
              <button
                disabled={!events.data.next_cursor}
                onClick={() => setAfter(events.data!.next_cursor!)}
              >
                Próximos eventos
              </button>
            </div>
          </>
        )}
      </section>
      <section>
        <h2>Estoque atual</h2>
        <p>
          Saldo conhecido atual; não é uma reconstrução histórica do período do
          relatório.
        </p>
        <button onClick={() => setStock(!stock)}>
          {stock ? "Ocultar estoque" : "Consultar estoque atual"}
        </button>
        {stock && (
          <>
            <Load {...balances} />
            {balances.data && (
              <>
                <Coverage
                  scope={balances.data.scope}
                  as_of={balances.data.as_of}
                />
                <table className="real-table">
                  <thead>
                    <tr>
                      <th>Produto</th>
                      <th>Saldo</th>
                      <th>Unidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {balances.data.items.map((p) => (
                      <tr key={p.product_id}>
                        <td>{p.name}</td>
                        <td>{p.quantity_milli / 1000}</td>
                        <td>{p.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button
                  disabled={!balances.data.next_cursor}
                  onClick={() => setStockAfter(balances.data!.next_cursor!)}
                >
                  Próximos saldos
                </button>
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}
