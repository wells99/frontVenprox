import {DemoDialog} from '../features/sales/DemoDialog';
import {ProductPhoto} from './ProductPhoto';
import { useData, useDebouncedValue } from "./useData";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import type { Client } from "../services/client";
import { ServiceError, saleNeedsReview } from "../services/client";
import { settingsActivity, subscribeSettingsActivity } from '../services/settings-activity';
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
import { AppIcon } from "../ui/AppIcon";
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
const completionPending=(client:Client)=>client.pending().find(p=>p.type==='sales.complete'||p.type==='sales.completeCredit');
async function checkoutContext(client:Client){
  const [current,settings]=await Promise.all([client.call<{session:Session|null}>('cash.getCurrent'),client.call<Settings>('settings.get')]);
  return {session:current.session,settings};
}
export function Checkout({
  client,
  route,
  onDone,
}: {
  client: Client;
  route: string;
  onDone: (id: string) => void;
}) {
  const [creditPreview,setCreditPreview]=useState<{name:string;balance:number;version:number;draft:Draft;sessionId:string;settingsVersion:number}>(),creditLock=useRef(false);
  const [query, setQuery] = useState(""),
    [customerQuery, setCustomerQuery] = useState("");
  const customerSearch = useRef<HTMLDetailsElement>(null);
  const productTerm = useDebouncedValue(query.trim(), 250),
    customerTerm = useDebouncedValue(customerQuery.trim(), 250);
  const products = useData(
    () =>
      client.call<Page<Product>>("catalog.search", {
        entity_type: "products",
        query: { active: true, limit: 30, q: productTerm },
      }),
    productTerm,
    { enabled: query.trim().length >= 3 && productTerm === query.trim() },
  );
  const customers = useData(
    () =>
      client.call<Page<Customer>>("catalog.search", {
        entity_type: "customers",
        query: {
          active: true,
          limit: 100,
          q: customerTerm,
        },
      }),
    customerTerm,
    { enabled: customerQuery.trim().length >= 3 && customerTerm === customerQuery.trim() },
  );
  const data = useData(()=>checkoutContext(client), "checkout:context",{keepPreviousData:true}),
    [selected, setSelected] = useState(0),
    [quantity, setQuantity] = useState("1"),
    [manual, setManual] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [payment, setPayment] = useState(route.endsWith("/pagamento"));
  const reviewedContext=useRef<Awaited<ReturnType<typeof checkoutContext>>|undefined>(undefined);
  const activity=useSyncExternalStore(listener=>subscribeSettingsActivity(client,listener),()=>settingsActivity(client));
  const refreshPolicy=useEffectEvent(()=>data.reload());
  useEffect(()=>{if(activity?.state==='done')refreshPolicy()},[activity]);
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
    if (!data.loading && !data.error && data.data?.session === null && route === "/vendas/nova") {
      window.location.hash = "/caixa/abertura?retorno=venda";
    }
  }, [data.loading, data.error, data.data?.session, route]);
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
      payment || creditPreview || busy ||
      Boolean(completionPending(client))
    )
      return;
    const timer = setTimeout(() => {
      void saveForEffect().catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Rascunho não salvo."),
      );
    }, 450);
    return () => clearTimeout(timer);
  }, [lines, customer, note, discount, client, payment,creditPreview,busy]);
  async function pay() {
    if (busy || !lines.length || data.loading) return;
    if(data.error||!data.data){setError(data.error??'Aguarde a consulta do caixa.');return;}
    const pending = completionPending(client);
    if (pending) {
      setBusy(true);
      try {
        const result = await client.retry<{ completion: { sale: Sale } }>(
          pending,
        );
        client.forget("draft-ui");
        onDone(result.completion.sale.id);
        return;
      } catch (error) {
        // Older releases persisted even a rolled-back stock rejection. Once
        // that rejection is confirmed, save the visible items and review their
        // payment instead of making the operator repeat the stale attempt.
        if (!saleNeedsReview(error)) {
          setError(
            error instanceof Error
              ? error.message
              : "Resultado ainda não confirmado.",
          );
          return;
        }
        if(error instanceof ServiceError&&error.code==='SALE_POLICY_CHANGED'){setError(error.message);reviewedContext.current=undefined;data.reload();return;}
      } finally {
        setBusy(false);
      }
    }
    if (!data.data?.session) {
      window.location.hash = "/caixa/abertura?retorno=venda";
      return;
    }
    setBusy(true);
    setError("");
    try {
      const current=await checkoutContext(client);
      if(!current.session){window.location.hash='/caixa/abertura?retorno=venda';return;}
      reviewedContext.current=current;
      if(current.settings.store.version!==data.data?.settings.store.version)data.reload();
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
  async function prepareCredit(){
    if(creditLock.current||busy)return;
    if(!customer){setError('Selecione um cliente para vender fiado.');customerSearch.current?.setAttribute('open','');return;}
    if(data.loading||data.error||!data.data){setError(data.error??'Aguarde a consulta do caixa.');return;}
    if(!data.data.session){window.location.hash='/caixa/abertura?retorno=venda';return;}
    creditLock.current=true;setBusy(true);setError('');
    try{
      const pending=completionPending(client);if(pending){const result=await client.retry<{completion:{sale:Sale}}>(pending);client.forget('draft-ui');onDone(result.completion.sale.id);return;}
      const current=await checkoutContext(client);if(!current.session){window.location.hash='/caixa/abertura?retorno=venda';return;}
      const latest=await save(),history=await client.call<{customer:{name:string};balance_cents:number;version:number}>('credit.history',{customer_id:customer,query:{limit:1}});
      setCreditPreview({name:history.customer.name,balance:history.balance_cents,version:history.version,draft:latest,sessionId:current.session.id,settingsVersion:current.settings.store.version});
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível conferir o fiado.');if(e instanceof ServiceError&&e.code==='SALE_POLICY_CHANGED')data.reload();}finally{creditLock.current=false;setBusy(false);}
  }
  async function confirmCredit(){
    if(creditLock.current||!creditPreview||!data.data?.session)return;
    creditLock.current=true;setBusy(true);setError('');
    try{const latest=await save();if(latest.totals.total_cents!==creditPreview.draft.totals.total_cents)throw new ServiceError('SALE_PRICE_CHANGED');const result=await client.mutate<{completion:{sale:Sale}}>('sales.completeCredit',{input:{sale_id:saleId.current,session_id:creditPreview.sessionId,expected_draft_version:latest.version,expected_settings_version:creditPreview.settingsVersion,expected_credit_version:creditPreview.version}},'sale-complete');client.forget('draft-ui');onDone(result.completion.sale.id);}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível confirmar a venda fiado.');setCreditPreview(undefined);if(e instanceof ServiceError&&e.code==='SALE_POLICY_CHANGED')data.reload();}
    finally{creditLock.current=false;setBusy(false);}
  }
  async function complete(payments: DemoPayment[]) {
    const pendingOriginal = completionPending(client);
    if (pendingOriginal) {
      const recovered = await client.retry<{ completion: { sale: Sale } }>(
        pendingOriginal,
      );
      client.forget("draft-ui");
      onDone(recovered.completion.sale.id);
      return;
    }
    const latest = await save(),
      context=reviewedContext.current??data.data,
      session = context?.session;
    if (!session) throw new ServiceError("CASH_SESSION_REQUIRED");
    const old = completionPending(client),
      body = old?.body ?? {
        input: {
          sale_id: saleId.current,
          session_id: session.id,
          expected_draft_version: latest.version,
          expected_settings_version: context!.settings.store.version,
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
      if(e instanceof ServiceError&&e.code==='SALE_POLICY_CHANGED'&&!e.retryable){
        reviewedContext.current=undefined;setPayment(false);setError(e.message);data.reload();window.location.hash='/vendas/nova';
      }
      const pending = completionPending(client);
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
          <a href="#/vendas"><AppIcon name="arrowLeft" size={18}/>Voltar ao histórico</a>
        </header>
        <Load {...data} />
        <form
          className="product-search product-search-actions"
          onSubmit={(e) => {
            e.preventDefault();
            if (found[highlight]) add(found[highlight]);
          }}
        >
          <label>
            Buscar produto
            <input maxLength={120}
              ref={search}
              type="search"
              placeholder="Nome, código ou código de barras"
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
          <button type="submit" className="sales-primary" disabled={!found[highlight] || products.loading}>
            <AppIcon name="add" size={16}/> Adicionar
          </button>
        </form>
        <div className="checkout-search-footer">
        <div
          className="checkout-search-status"
          role="status"
          aria-live="polite"
        >
          {query.trim().length < 3 ? "Digite pelo menos 3 caracteres para buscar produtos." : products.error ? (
            <span role="alert">
              {products.error}{" "}
              <button type="button" onClick={products.reload}>
                Tentar busca novamente
              </button>
            </span>
          ) : products.loading || productTerm !== query.trim() ? (
            "Buscando produtos…"
          ) : found.length ? (
            ""
          ) : (
            "Nenhum produto confirmado encontrado."
          )}
        </div>
          {data.data?.settings.store.stock_policy === "permissive" && <button
            type="button"
            className="sales-secondary checkout-manual-item"
            onClick={() => setManual(true)}
          >
            <AppIcon name="add" size={16}/> Item avulso
          </button>}
        </div>
        {error && (
          <p className="real-error" role="alert">
            {error}
          </p>
        )}
        {query.trim().length >= 3 && <div className="catalog-list">
          <div className="catalog-list-heading"><span>Produtos disponíveis neste terminal</span><span>Duplo clique ou Enter adiciona · ↑ ↓ selecionam</span></div>
          {found.slice(0, 30).map((p, i) => (
            <button
              type="button"
              key={p.id}
              className={
                "catalog-result operational-result" + (i === highlight ? " highlighted" : "")
              }
              onClick={() => setSelected(i)}
              onDoubleClick={() => add(p)}
              onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();add(p)}else if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();const next=Math.max(0,Math.min(found.length-1,i+(event.key==="ArrowDown"?1:-1)));setSelected(next);(event.currentTarget.parentElement?.querySelectorAll("button")[next] as HTMLButtonElement)?.focus()}}}
            >
              <span>
                <span className="product-with-photo"><ProductPhoto client={client} id={p.id} name={p.name}/><strong>{p.name}</strong></span>
                <small>{p.internal_code}</small>
              </span>
              <b>{formatMoney(p.price_cents)}</b>
              <AppIcon name="add" size={18}/>
            </button>
          ))}
        </div>}
        {products.data?.next_cursor && (
          <p>Refine a busca no catálogo para localizar outros produtos.</p>
        )}
        <div className="cart-heading"><h2>Itens da venda <span>{lines.length}</span></h2></div>
        {lines.length>0&&<div className="cart-scroll"><table className="cart-table">
          <thead>
            <tr>
              <th>Produto</th>
              <th>Quantidade</th>
              <th>Preço unitário</th>
              <th>Total</th>
              <th>Ação</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>
                  <span className="product-with-photo">{l.product_id&&<ProductPhoto client={client} id={l.product_id} name={l.description}/>}{l.description}</span>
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
                <td>{formatMoney(Math.round(l.price_cents*l.quantity_milli/1000))}</td>
                <td>
                  <button
                    className="remove-item"
                    aria-label={'Remover '+l.description}
                    onClick={() => setLines(lines.filter((v) => v.id !== l.id))}
                  >
                    <AppIcon name="close" size={16}/>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>}
        {!lines.length&&<div className="cart-empty"><AppIcon name="cart" size={42}/><h3>Sua venda começa aqui</h3><p>{data.data?.settings.store.stock_policy === "permissive" ? 'Busque um produto ou adicione um item avulso.' : 'Busque um produto cadastrado para adicionar à venda.'}</p></div>}
      </div>
      <aside className="checkout-summary" aria-label="Resumo da venda">
        <p className="real-coverage">
          {data.data?.settings.store.stock_policy === "require_stock"
            ? "Estoque estrito somente neste terminal."
            : data.data?.settings.store.stock_policy === "permissive" ? "Estoque permissivo; avulsos permitidos." : "Consultando política de estoque…"}
        </p>
        <div className="draft-heading"><strong>{lines.length} {lines.length===1?'item':'itens'}</strong><span>{lines.reduce((sum,line)=>sum+line.quantity_milli/1000,0)} unidades</span><small>{data.data?.session
            ? "Sessão " + data.data.session.id.slice(0, 8)
            : "Abra o caixa para continuar"}</small></div>
        <label>
          Cliente opcional <kbd>F5</kbd>
          <select
            ref={customerRef}
            value={customer}
            onChange={(e) => {setCustomer(e.target.value);if(customerSearch.current)customerSearch.current.open=false}}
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
        <details ref={customerSearch} className="checkout-customer-search"><summary>Buscar cliente pelo nome</summary>
          <label>Nome do cliente<input maxLength={120} value={customerQuery} onChange={event=>{setCustomerQuery(event.target.value)}}/></label>
          {customerQuery.trim().length < 3 ? <p>Digite pelo menos 3 caracteres para buscar clientes.</p> : <><Load {...customers}/>
          {customers.data && <><table className="real-table customer-search-results"><caption>Clientes encontrados</caption><tbody>{customers.data.items.map(c=><tr key={c.id}><td>{c.name}</td><td><button className="sales-secondary" data-row-open aria-label={'Selecionar cliente '+c.name} onClick={()=>{setCustomer(c.id);if(customerSearch.current)customerSearch.current.open=false;customerRef.current?.focus()}}>Selecionar</button></td></tr>)}</tbody></table>{!customers.data.items.length&&<p>Nenhum cliente encontrado.</p>}</>}
          </>}
        </details>
        <label>
          Observações <kbd>F4</kbd>
          <textarea
            placeholder="Adicionar uma observação"
            rows={3}
            ref={noteRef}
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label>
          Desconto (R$) <kbd>F3</kbd>
          <input maxLength={20}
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
            <span>Subtotal</span>
            <strong>{lines.length&&!draft?'Calculando…':formatMoney(lines.length?draft?.totals.subtotal_cents:0)}</strong>
          </div>
          <div><span>Desconto</span><span>− {formatMoney(lines.length?draft?.totals.discount_cents:0)}</span></div>
          <div className="draft-grand-total">
            <span>Total</span>
            <strong>{lines.length&&!draft?'Calculando…':formatMoney(lines.length?draft?.totals.total_cents:0)}</strong>
          </div>
        </div>
        <button
          className="sales-primary checkout-conclude"
          disabled={busy || !lines.length || data.loading}
          onClick={() => void pay()}
        >
          Conferir pagamento <kbd>F2</kbd>
        </button>
        {client.context?.permissions.includes('credit.charge')&&<button className="sales-secondary checkout-conclude" disabled={busy||!lines.length||data.loading||Boolean(data.error)} onClick={()=>void prepareCredit()}>Vender fiado</button>}
        <p className="real-coverage">
          Confira os itens e os valores antes de concluir.
        </p>
      </aside>
      {creditPreview&&<DemoDialog title="Confirmar venda fiado" eyebrow="Pagamento posterior" locked={busy} onClose={()=>setCreditPreview(undefined)}><div className="sale-dialog-body"><p>Cliente: <strong>{creditPreview.name}</strong></p><p>Venda: <strong>{formatMoney(creditPreview.draft.totals.total_cents)}</strong></p><p>Dívida após a venda: <strong>{formatMoney(creditPreview.balance+creditPreview.draft.totals.total_cents)}</strong></p><p>Os produtos sairão do estoque. Nenhum valor entrará no caixa agora; registre o recebimento na data em que o cliente pagar.</p></div><footer><button className="sales-secondary" disabled={busy} onClick={()=>setCreditPreview(undefined)}>Voltar à venda</button><button className="sales-primary" disabled={busy} onClick={()=>void confirmCredit()}>Confirmar venda fiado</button></footer></DemoDialog>}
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

