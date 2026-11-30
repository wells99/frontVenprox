import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  lazy,
  Suspense,
  Component,
  type ReactNode,
} from "react";
import { useListNavigation } from "./useListNavigation";
import { navigation } from "../navigation";
import { AppIcon } from "../ui/AppIcon";
import { UpcomingFeature } from "./presentation";
import { Client } from "../services/client";
import type { Context } from "../services/models";
import { Checkout } from "./Checkout";
import { ConnectedBillsArea } from "./ConnectedBillsArea";
import { RemindersProvider } from "./ConnectedReminders";
import {
  SalesView,
  CashView,
  CatalogView,
  StockView,
  ReportsView,
  SettingsView,
} from "./Views";
import "../App.css";
import "../features/sales/sales.css";
import "../features/sales/detail.css";
import "../features/sales/checkout.css";
import "../features/cash/cash.css";
import "./connected.css";
const DemoApp = lazy(() => import("../App"));
class InterfaceBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="real-login" role="alert">
        <h1>Interface indisponível</h1>
        <p>
          Não foi possível recuperar o estado da interface. Os dados do terminal
          e as intenções anteriores devem ser preservados. Solicite suporte
          antes de remover qualquer dado.
        </p>
        <button onClick={() => window.location.reload()}>
          Tentar carregar novamente
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
export default function ConnectedApp() {
  const demo =
    new URLSearchParams(window.location.search).get("mode") === "demo";
  return demo ? (
    <Suspense fallback={<p>Carregando demonstração…</p>}>
      <DemoApp />
    </Suspense>
  ) : (
    <InterfaceBoundary>
      <OperationalApp />
    </InterfaceBoundary>
  );
}
function OperationalApp() {
  useListNavigation();
  const loginEdited=useRef(false);
  const [remember,setRemember]=useState(false);
  const [client] = useState(() => new Client({ native: window.venprox })),
    [context, setContext] = useState<Context | null>(null),
    [starting, setStarting] = useState(true),
    [failure, setFailure] = useState(""),
    [login, setLogin] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [invitation, setInvitation] = useState(""),
    [paired, setPaired] = useState(true),
    [collapsed, setCollapsed] = useState(false),
    [notice, setNotice] = useState("");
  useSyncExternalStore(client.subscribeIntentions, client.intentionSnapshot);
  const route = useSyncExternalStore(
      subscribe,
      () => window.location.hash.slice(1) || "/vendas",
    ),
    section = route.replace(/^\//, "").split("/")[0],
    active = navigation.find((n) => n.id === section) ?? navigation[0];
  useEffect(() => {
    client.setAuthenticationHandler(() => setContext(null));
    let alive = true;
    void client
      .boot()
      .then((c) => {
        if (alive) setContext(c);
      })
      .catch((e: unknown) => {
        if (alive)
          setFailure(e instanceof Error ? e.message : "Serviço indisponível.");
      })
      .finally(() => {
        if (alive) setStarting(false);
      });
    if (client.local)
      void client
        .call<{ paired: boolean }>("device.getStatus")
        .then((d) => {
          if (alive) setPaired(d.paired);
        })
        .catch(() => {});
    return () => {
      alive = false;
      client.setAuthenticationHandler(undefined);
    };
  }, [client]);
  useEffect(()=>{
    if(context){loginEdited.current=false;return;}
    if(!client.local)return;
    let alive=true;
    void client.call('auth.warmup').catch(()=>{});
    void client.call<{remember:boolean;login?:string;password?:string}>('auth.getRemembered').then(saved=>{
      if(alive&&!loginEdited.current){setRemember(saved.remember);setLogin(saved.login??'');setPassword(saved.password??'')}
    }).catch(()=>{});
    return()=>{alive=false};
  },[client,context]);
  useEffect(() => {
    document.title = "Venprox — " + active.label;
  }, [active.label]);
  if (starting)
    return (
      <main className="real-login">
        <h1>Venprox</h1>
        <p role="status">Conectando ao serviço…</p>
      </main>
    );
  if (!context)
    return (
      <main className="real-login">
        <h1>Venprox</h1>
        <p>{client.local ? "Entrar no terminal Windows" : "Entrar na loja"}</p>
        {!client.local&&<p className="real-coverage">A web consulta o consolidado recebido e administra cadastros. Venda e caixa são operados no terminal.</p>}
        {failure && (
          <p role="alert" className="real-error">
            {failure}
          </p>
        )}
        <form
            onSubmit={(e) => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setFailure("");
              void client
                .login(login, password)
                .then(async (c) => {
                  if(client.local&&c.authorization_origin==='online'&&!client.offlineExpiresAt)setNotice('Entrada online concluída, mas o acesso offline não foi preparado. Mantenha a conexão e entre novamente para renovar a autorização. Confira a validade em Configurações → Terminal.');
                  if(client.local)try{await client.call('auth.saveRemembered',remember?{remember:true,login,password}:{remember:false})}catch{setNotice('Entrada concluída, mas não foi possível atualizar os dados lembrados neste computador.')}
                  setPassword("");
                  setContext(c);
                })
                .catch((error: Error) => setFailure(error.message))
                .finally(() => setBusy(false));
            }}
          >
            <label>
              Login
              <input
                autoFocus
                autoComplete="username"
                value={login}
                onChange={(e) => {loginEdited.current=true;setLogin(e.target.value)}}
                required
              />
            </label>
            <label>
              Senha
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {loginEdited.current=true;setPassword(e.target.value)}}
                required
                maxLength={128}
              />
            </label>
            {client.local&&<label className="remember-login"><input type="checkbox" checked={remember} onChange={event=>{loginEdited.current=true;const checked=event.target.checked;setRemember(checked);if(!checked)void client.call('auth.saveRemembered',{remember:false}).catch(()=>{setRemember(true);setFailure('Não foi possível apagar os dados lembrados. Tente novamente.')})}}/>Lembrar neste computador</label>}
            <button className="sales-primary" disabled={busy}>
              {busy ? "Entrando…" : paired || !client.local ? "Entrar" : "Entrar e preparar primeiro terminal"}
            </button>
        </form>
        {!paired && client.local && (
          <details className="first-terminal-invitation">
            <summary>Esta loja já tem outro PDV? Parear com convite</summary>
            <p>Em terminais adicionais, um administrador deve gerar o convite no PDV já autorizado.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setBusy(true);
                void client
                  .call("device.enroll", { invitation_token: invitation })
                  .then(() => {
                    setPaired(true);
                    setInvitation("");
                    setFailure("");
                  })
                  .catch((error: Error) => setFailure(error.message))
                  .finally(() => setBusy(false));
              }}
            >
              <label>
                Convite de pareamento emitido pelo administrador
                <input
                  value={invitation}
                  onChange={(e) => setInvitation(e.target.value)}
                  required
                  autoComplete="off"
                />
              </label>
              <button className="sales-primary" disabled={busy}>
                Parear terminal
              </button>
            </form>
          </details>
        )}
        {!client.local && (
          <a href="?mode=demo#/vendas">Abrir demonstração explicitamente</a>
        )}
      </main>
    );
  const has = (p: string) => context.permissions.includes(p);
  let content;
  if (active.id === "vendas")
    content =
      route.startsWith("/vendas/nova") && !route.includes("/confirmacao/") ? (
        client.local && has("sales.create") ? (
          <Checkout
            key="checkout"
            client={client}
            route={route}
            onDone={(id) => {
              client.remember("sale-origin", {route:"/vendas",focus:"new-sale-button"});
              window.location.replace("#/vendas/nova/confirmacao/" + id);
            }}
          />
        ) : (
          <p className="real-notice">
            Conclua vendas no terminal Windows autorizado.
          </p>
        )
      ) : (
        <SalesView key={route} client={client} route={route} />
      );
  else if (active.id === "caixa")
    content = <CashView key={route} client={client} route={route} />;
  else if (active.id === "produtos")
    content = (
      <CatalogView
        key={route}
        client={client}
        kind={route.includes("/categorias") ? "categories" : "products"}
      />
    );
  else if (active.id === "clientes")
    content = route.includes("/fiado") ? (
      <section className="real-page"><header className="real-heading"><h1>Fiado do cliente</h1><a href="#/clientes">Voltar aos clientes</a></header><p className="real-coverage">O controle de fiado está em preparação.</p><UpcomingFeature name="Fiado" description="O histórico, os ajustes e os recebimentos de fiado ainda não estão disponíveis nesta versão. Nenhum saldo ou movimento será registrado."/></section>
    ) : (
      <CatalogView client={client} kind="customers" />
    );
  else if (active.id === "contas-a-pagar")
    content = client.local ? (
      <ConnectedBillsArea client={client} active route={route} />
    ) : (
      <p className="real-notice">
        A agenda de contas é operada no terminal Windows e sincronizada com a loja.
      </p>
    );
  else if (active.id === "estoque") content = <StockView client={client} />;
  else if (active.id === "relatorios")
    content = <ReportsView client={client} />;
  else if (active.id === "configuracoes")
    content = route.includes("/recuperacao") ? (
      <section className="real-page"><header className="real-heading"><h1>Recuperação de dados</h1><a href="#/configuracoes/envios">Voltar ao suporte</a></header><p className="real-coverage">As ferramentas de cópia e validação continuam disponíveis em Envios e suporte.</p><UpcomingFeature name="Assistente de recuperação" description="O assistente completo de recuperação ainda está em preparação. As ferramentas atuais de inspeção, cópia e validação isolada continuam disponíveis em Envios e suporte."/></section>
    ) : (
      <SettingsView client={client} route={route} />
    );
  else
    content = (
      <p className="real-notice">
        Lembretes serão conectados na B16. Esta área não lança despesas nem
        movimentos financeiros.
      </p>
    );
  const dedicatedSale=client.local&&has('sales.create')&&(route.startsWith('/vendas/nova')||route==='/caixa/abertura?retorno=venda');
  return (
    <RemindersProvider client={client} route={route}>
    <div className={"app-shell" + (dedicatedSale ? " app-shell--sale" : collapsed ? " app-shell--collapsed" : "")}>
      <a
        className="skip-link"
        href="#conteudo"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("conteudo")?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      {!dedicatedSale&&<aside className="sidebar">
        <div className="sidebar-header">
          <button
            className="menu-toggle"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!collapsed}
          >
            <AppIcon name="menu" />
          </button>
          <span className="wordmark">Venprox</span>
        </div>
        <nav className="navigation" aria-label="Menu principal">
          {navigation.map((n) => (
            <a
              href={"#/" + n.id}
              onClick={()=>window.scrollTo(0,0)}
              key={n.id}
              className={
                "navigation-link" +
                (active.id === n.id ? " is-active" : "") +
                (n.id === "configuracoes" ? " navigation-link--settings" : "")
              }
              aria-current={active.id === n.id ? "page" : undefined}
              title={n.label}
            >
              <AppIcon name={n.icon} />
              <span className="navigation-label">{n.label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="brand-symbol">V</span>
          <span className="brand-caption" title={(client.deviceCode||'')+' · '+(client.label||'Usuário autenticado')}><strong>{client.label||"Usuário autenticado"}</strong><small>{client.local?"Terminal Windows":"Consolidado da loja"}{client.deviceCode?" · "+client.deviceCode:""}</small></span>
          <button className="sidebar-logout" title="Sair" onClick={()=>{void client.logout().then(()=>setContext(null)).catch((e:Error)=>setNotice(e.message))}}>Sair</button>
        </div>
      </aside>}
      <main className="workspace" id="conteudo" tabIndex={-1}>
        {notice && (
          <p className="real-notice" role="status">
            {notice}
          </p>
        )}
        <div>{content}</div>
      </main>
    </div>
    </RemindersProvider>
  );
}
