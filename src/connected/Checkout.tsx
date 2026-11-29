import { useData, useDebouncedValue } from "./useData";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Client } from "../services/client";
import { ServiceError } from "../services/client";
import type {
  Product,
  Customer,
  Draft,
  DraftInput,
  Session,
  Settings,
  Page,
  Sale,
} from "../services/models";
import { cents, formatMoney } from "../services/models";
import {
  PaymentDialog,
  type DemoPayment,
} from "../features/sales/PaymentDialog";
import { Load, FormDialog } from "./shared";
type Line = {
  id: string;
  product_id: string | null;
  expected_product_version?: number;
  description: string;
  price_cents: number;
  quantity_milli: number;
};
const methods = {
  Dinheiro: "cash",
  Crédito: "credit",
  Débito: "debit",
  Pix: "pix",
} as const;
export function Checkout({
  client,
  route,
  onDone,
}: {
  client: Client;
  route: string;
  onDone: (id: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [customerQuery, setCustomerQuery] = useState(""),
    [customerAfter, setCustomerAfter] = useState<string>();
  const productTerm = useDebouncedValue(query),
    customerTerm = useDebouncedValue(customerQuery);
  const products = useData(
    () =>
      client.call<Page<Product>>("catalog.search", {
        entity_type: "products",
        query: { active: true, limit: 100, q: productTerm },
      }),
    productTerm,
    { keepPreviousData: true },
  );
  const customers = useData(
    () =>
      client.call<Page<Customer>>("catalog.search", {
        entity_type: "customers",
        query: {
          active: true,
          limit: 100,
          q: customerTerm,
          ...(customerAfter ? { after: customerAfter } : {}),
        },
      }),
    customerTerm + ":" + customerAfter,
    { keepPreviousData: true },
  );
  const data = useData(async () => {
      const [current, settings] = await Promise.all([
        client.call<{ session: Session | null }>("cash.getCurrent"),
        client.call<Settings>("settings.get"),
      ]);
      return { session: current.session, settings };
    }, "checkout:context"),
    [selected, setSelected] = useState(0),
    [quantity, setQuantity] = useState("1"),
    [manual, setManual] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [payment, setPayment] = useState(route.endsWith("/pagamento"));
  const [cached] = useState(() =>
    client.remember<{
      id: string;
      lines: Line[];
      customer: string;
      note: string;
      discount: string;
      version?: number;
    }>("draft-ui"),
  );
  const [lines, setLines] = useState<Line[]>(cached?.lines ?? []),
    [customer, setCustomer] = useState(cached?.customer ?? ""),
    [note, setNote] = useState(cached?.note ?? ""),
    [discount, setDiscount] = useState(cached?.discount ?? "0,00"),
    [draft, setDraft] = useState<Draft>(),
    saleId = useRef(cached?.id ?? crypto.randomUUID()),
    version = useRef(cached?.version),
    tail = useRef<Promise<unknown>>(Promise.resolve()),
    search = useRef<HTMLInputElement>(null),
    discountRef = useRef<HTMLInputElement>(null),
    quantityRef = useRef<HTMLInputElement>(null),
    noteRef = useRef<HTMLTextAreaElement>(null),
    customerRef = useRef<HTMLSelectElement>(null),
    initialized = useRef(false);
  const chosenCustomer = useData(
    () =>
      customer
        ? client.call<Customer>("catalog.get", {
            entity_type: "customers",
            id: customer,
          })
        : Promise.resolve(undefined),
    customer,
  );
  const input = (): DraftInput => ({
    items: lines.map((l) =>
      l.product_id
        ? {
            id: l.id,
            product_id: l.product_id,
            expected_product_version: l.expected_product_version!,
            quantity_milli: l.quantity_milli,
          }
        : {
            id: l.id,
            product_id: null,
            description: l.description,
            price_cents: l.price_cents,
            quantity_milli: l.quantity_milli,
          },
    ),
    customer_id: customer || null,
    note: note.trim() || null,
    discount_cents: cents(discount),
  });
  async function save() {
    if (
      lines.some(
        (l) =>
          !Number.isSafeInteger(l.quantity_milli) ||
          l.quantity_milli < 1000 ||
          l.quantity_milli % 1000 !== 0,
      )
    )
      throw new Error("Informe quantidades inteiras positivas.");
    const body = input(),
      run = tail.current
        .catch(() => {})
        .then(async () => {
          const previous = client.pending().find((p) => p.key === "draft-save");
          if (previous) {
            try {
              const recovered = await client.retry<{ draft: Draft }>(previous);
              version.current = recovered.draft.version;
            } catch (error) {
              if (
                error instanceof ServiceError &&
                !error.retryable &&
                ![
                  "AUTHENTICATION_REQUIRED",
                  "CSRF_REJECTED",
                  "CONTRACT_INVALID",
                ].includes(error.code)
              )
                await client.reconcileDraftFailure();
              throw error;
            }
          }
          const result = await client.mutate<{ draft: Draft }>(
            version.current ? "sales.updateDraft" : "sales.createDraft",
            {
              sale_id: saleId.current,
              ...(version.current ? { expected_version: version.current } : {}),
              input: body,
            },
            "draft-save",
          );
          version.current = result.draft.version;
          setDraft(result.draft);
          client.remember("draft-ui", {
            id: saleId.current,
            lines,
            customer,
            note,
            discount,
            version: version.current,
          });
          return result.draft;
        });
    tail.current = run;
    return run;
  }
  const completedForEffect = useEffectEvent(onDone);
  useEffect(() => {
    if (!data.loading && !data.data?.session && route === "/vendas/nova") {
      window.location.hash = "/caixa/abertura?retorno=venda";
    }
  }, [data.loading, data.data?.session, route]);
  useEffect(() => {
    search.current?.focus();
    if (!cached?.id) {
      initialized.current = true;
      return;
    }
    let active = true;
    void client
      .call<{ draft: Draft & { status: string } }>("sales.getDraft", {
        sale_id: saleId.current,
      })
      .then(async (r) => {
        if (active) {
          if (r.draft.status === "completed") {
            const result = await client.call<{ sale: Sale }>("query.sale", {
              id: saleId.current,
            });
            client.forget("draft-ui");
            completedForEffect(result.sale.id);
            return;
          }
          version.current = r.draft.version;
          setDraft(r.draft);
        }
      })
      .catch((e: unknown) => {
        if (
          active &&
          !(e instanceof ServiceError && e.code === "DRAFT_NOT_FOUND")
        )
          setError(e instanceof Error ? e.message : "Rascunho indisponível.");
      })
      .finally(() => {
        initialized.current = true;
      });
    return () => {
      active = false;
    };
  }, [client, cached?.id]);
  const saveForEffect = useEffectEvent(save);
  useEffect(() => {
    client.remember("draft-ui", {
      id: saleId.current,
      lines,
      customer,
      note,
      discount,
      version: version.current,
    });
    if (
      !initialized.current ||
      !lines.length ||
      payment ||
      client.pending().some((p) => p.type === "sales.complete")
    )
      return;
    const timer = setTimeout(() => {
      void saveForEffect().catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Rascunho não salvo."),
      );
    }, 450);
    return () => clearTimeout(timer);
  }, [lines, customer, note, discount, client, payment]);
  async function pay() {
    if (busy || !lines.length || data.loading) return;
    const pending = client.pending().find((p) => p.type === "sales.complete");
    if (pending) {
      setBusy(true);
      try {
        const result = await client.retry<{ completion: { sale: Sale } }>(
          pending,
        );
        client.forget("draft-ui");
        onDone(result.completion.sale.id);
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : "Resultado ainda não confirmado.",
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!data.data?.session) {
      window.location.hash = "/caixa/abertura?retorno=venda";
      return;
    }
    setBusy(true);
    setError("");
    try {
      await save();
      setPayment(true);
      window.location.hash = "/vendas/nova/pagamento";
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível conferir a venda.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat || manual || payment)
        return;
      const refs: Record<string, HTMLElement | null> = {
        F3: discountRef.current,
        F4: noteRef.current,
        F5: customerRef.current,
        F12: quantityRef.current,
      };
      if (e.key === "F2") {
        e.preventDefault();
        void pay();
      } else if (refs[e.key]) {
        e.preventDefault();
        refs[e.key]?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  const normalize = (text: string) =>
    text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const found = (products.data?.items ?? []).filter((p) =>
      [p.name, p.internal_code, ...p.barcodes].some((s) =>
        normalize(s).includes(normalize(query)),
      ),
    ),
    highlight = Math.min(selected, Math.max(0, found.length - 1));
  function add(p: Product) {
    const n = Number(quantity);
    if (!Number.isSafeInteger(n) || n < 1 || n > 999) {
      setError("Informe uma quantidade inteira de 1 a 999.");
      return;
    }
    setLines((prev) => {
      const old = prev.find((l) => l.product_id === p.id);
      return old
        ? prev.map((l) =>
            l.id === old.id
              ? { ...l, quantity_milli: l.quantity_milli + n * 1000 }
              : l,
          )
        : [
            ...prev,
            {
              id: crypto.randomUUID(),
              product_id: p.id,
              expected_product_version: p.version,
              description: p.name,
              price_cents: p.price_cents,
              quantity_milli: n * 1000,
            },
          ];
    });
    setQuery("");
    setQuantity("1");
    setSelected(0);
    setError("");
    search.current?.focus();
  }
  async function complete(payments: DemoPayment[]) {
    const pendingOriginal = client
      .pending()
      .find((p) => p.type === "sales.complete");
    if (pendingOriginal) {
      const recovered = await client.retry<{ completion: { sale: Sale } }>(
        pendingOriginal,
      );
      client.forget("draft-ui");
      onDone(recovered.completion.sale.id);
      return;
    }
    const latest = await save(),
      session = data.data?.session;
    if (!session) throw new ServiceError("CASH_SESSION_REQUIRED");
    const old = client.pending().find((p) => p.type === "sales.complete"),
      body = old?.body ?? {
        input: {
          sale_id: saleId.current,
          session_id: session.id,
          expected_draft_version: latest.version,
          expected_settings_version: data.data!.settings.store.version,
          payments: payments.map((p) => ({
            id: crypto.randomUUID(),
            method: methods[p.method],
            applied_cents: p.appliedCents,
            tendered_cents: p.tenderedCents,
            change_cents: p.changeCents,
          })),
        },
      };
    try {
      const result = await client.mutate<{ completion: { sale: Sale } }>(
        "sales.complete",
        body,
        "sale-complete",
      );
      if (!result.completion?.sale?.id)
        throw new ServiceError("CONTRACT_INVALID");
      client.forget("draft-ui");
      onDone(result.completion.sale.id);
    } catch (e) {
      const pending = client.pending().find((p) => p.type === "sales.complete");
      if (pending) {
        try {
          const checked = await client.call<{
            completion: { sale: Sale } | null;
          }>("sales.getCompletionResult", {
            intention_id: pending.body.intention_id,
          });
          if (checked.completion) {
            await client.retry(pending);
            client.forget("draft-ui");
            onDone(checked.completion.sale.id);
            return;
          }
        } catch {
          /* Keep the same intention when the result cannot be established. */
        }
      }
      throw e;
    }
  }
  return (
    <section className="checkout-page">
      <div className="checkout-main">
        <header className="checkout-header">
          <h1>Nova venda</h1>
          <a href="#/vendas">Voltar ao histórico</a>
        </header>
        <Load {...data} />
        <form
          className="product-search"
          onSubmit={(e) => {
            e.preventDefault();
            if (found[highlight]) add(found[highlight]);
          }}
        >
          <label>
            Buscar produto
            <input
              ref={search}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (!e.repeat && found[highlight]) add(found[highlight]);
                  return;
                }
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setSelected(
                    Math.max(
                      0,
                      Math.min(
                        found.length - 1,
                        highlight + (e.key === "ArrowDown" ? 1 : -1),
                      ),
                    ),
                  );
                }
              }}
            />
          </label>
          <label>
            Quantidade
            <input
              ref={quantityRef}
              type="number"
              min="1"
              max="999"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="sales-secondary"
            disabled={
              data.data?.settings.store.stock_policy === "require_stock"
            }
            onClick={() => setManual(true)}
          >
            Item avulso
          </button>
        </form>
        <div
          className="checkout-search-status"
          role="status"
          aria-live="polite"
        >
          {products.error ? (
            <span role="alert">
              {products.error}{" "}
              <button type="button" onClick={products.reload}>
                Tentar busca novamente
              </button>
            </span>
          ) : products.loading || productTerm !== query ? (
            "Buscando produtos…"
          ) : found.length ? (
            ""
          ) : (
            "Nenhum produto confirmado encontrado."
          )}
        </div>
        {error && (
          <p className="real-error" role="alert">
            {error}
          </p>
        )}
        <div className="catalog-list">
          {found.slice(0, 30).map((p, i) => (
            <button
              type="button"
              key={p.id}
              className={
                "catalog-result" + (i === highlight ? " highlighted" : "")
              }
              onClick={() => add(p)}
            >
              <span>
                <strong>{p.name}</strong>
                <small>{p.internal_code}</small>
              </span>
              <b>{formatMoney(p.price_cents)}</b>
            </button>
          ))}
        </div>
        {products.data?.next_cursor && (
          <p>Refine a busca no catálogo para localizar outros produtos.</p>
        )}
        <h2>Itens da venda</h2>
        <table className="real-table">
          <thead>
            <tr>
              <th>Produto</th>
              <th>Quantidade</th>
              <th>Preço unitário</th>
              <th>Ação</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>
                  {l.description}
                  {!l.product_id && <small>Avulso</small>}
                </td>
                <td>
                  <input
                    aria-label={"Quantidade de " + l.description}
                    type="number"
                    min="1"
                    max="999"
                    value={l.quantity_milli / 1000}
                    onChange={(e) =>
                      setLines(
                        lines.map((v) =>
                          v.id === l.id
                            ? {
                                ...v,
                                quantity_milli: Number(e.target.value) * 1000,
                              }
                            : v,
                        ),
                      )
                    }
                  />
                </td>
                <td>{formatMoney(l.price_cents)}</td>
                <td>
                  <button
                    onClick={() => setLines(lines.filter((v) => v.id !== l.id))}
                  >
                    Remover
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lines.length && <p>Busque um produto ou adicione um item avulso.</p>}
      </div>
      <aside className="checkout-summary">
        <p className="real-coverage">
          {data.data?.settings.store.stock_policy === "require_stock"
            ? "Estoque estrito somente neste terminal."
            : "Estoque permissivo; avulsos permitidos."}
        </p>
        <p>
          {data.data?.session
            ? "Sessão " + data.data.session.id.slice(0, 8)
            : "Abra o caixa para continuar"}
        </p>
        <label>
          Buscar cliente pelo nome
          <input
            value={customerQuery}
            onChange={(e) => {
              setCustomerQuery(e.target.value);
              setCustomerAfter(undefined);
            }}
          />
        </label>
        <Load {...customers} />
        <label>
          Cliente opcional <kbd>F5</kbd>
          <select
            ref={customerRef}
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
          >
            <option value="">Sem cliente</option>
            {customer &&
              !customers.data?.items.some((c) => c.id === customer) && (
                <option value={customer}>
                  {chosenCustomer.data?.name ??
                    "Cliente selecionado · " + customer}
                </option>
              )}
            {customers.data?.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="real-actions">
          <button
            disabled={!customerAfter}
            onClick={() => setCustomerAfter(undefined)}
          >
            Primeiros clientes
          </button>
          <button
            disabled={!customers.data?.next_cursor}
            onClick={() => setCustomerAfter(customers.data!.next_cursor!)}
          >
            Próximos clientes
          </button>
        </div>
        <label>
          Observações <kbd>F4</kbd>
          <textarea
            ref={noteRef}
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label>
          Desconto (R$) <kbd>F3</kbd>
          <input
            ref={discountRef}
            disabled={!client.context?.permissions.includes("sales.discount")}
            value={discount}
            onFocus={(e) => e.currentTarget.select()}
            inputMode="decimal"
            onChange={(e) => {
              const raw = e.target.value.replace(/[^0-9,.]/g, "").replace(/\./g, ","),
                comma = raw.indexOf(","),
                value = comma < 0 ? raw : raw.slice(0, comma + 1) + raw.slice(comma + 1).replace(/,/g, "").slice(0, 2);
              setDiscount(value);
            }}
          />
        </label>
        <div className="draft-totals">
          <div>
            <span>Subtotal confirmado</span>
            <strong>{formatMoney(draft?.totals.subtotal_cents)}</strong>
          </div>
          <div>
            <span>Total confirmado</span>
            <strong>{formatMoney(draft?.totals.total_cents)}</strong>
          </div>
        </div>
        <button
          className="sales-primary"
          disabled={busy || !lines.length}
          onClick={() => void pay()}
        >
          Conferir pagamento <kbd>F2</kbd>
        </button>
        <p className="real-coverage">
          Confira os itens e os valores antes de concluir.
        </p>
      </aside>
      {manual && (
        <FormDialog
          title="Adicionar item avulso"
          fields={[
            { key: "description", label: "Descrição" },
            { key: "price", label: "Preço unitário (R$)" },
          ]}
          onClose={() => setManual(false)}
          onSubmit={async (v) => {
            setLines([
              ...lines,
              {
                id: crypto.randomUUID(),
                product_id: null,
                description: v.description,
                price_cents: cents(v.price),
                quantity_milli: 1000,
              },
            ]);
          }}
        />
      )}
      {payment && draft && (
        <PaymentDialog
          demo={false}
          total={draft.totals.total_cents}
          onBack={() => {
            setPayment(false);
            window.location.hash = "/vendas/nova";
            requestAnimationFrame(() => search.current?.focus());
          }}
          onConfirm={complete}
        />
      )}
    </section>
  );
}
