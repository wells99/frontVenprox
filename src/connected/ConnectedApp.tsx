import {useNotice} from './useFeedback';
import {RecoveryPanel} from './RecoveryPanel';
import { CreditView } from './CreditView';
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
import { Client, ServiceError } from "../services/client";
import { watchTerminalSession } from "../services/session-expiry";
import type { Context } from "../services/models";
import { Checkout } from "./Checkout";
import { ConnectedBillsArea } from "./ConnectedBillsArea";
import { RemindersProvider } from "./ConnectedReminders";
import { SettingsActivity } from './SettingsActivity';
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
  const [leaving,setLeaving]=useState(false);
  const [remember,setRemember]=useState(false);
  const [initialPassword,setInitialPassword]=useState(false),[newPassword,setNewPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState(''),[activationCode,setActivationCode]=useState(''),[activationOpen,setActivationOpen]=useState(false);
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
    [notice, setNotice] = useNotice();
  useSyncExternalStore(client.subscribeIntentions, client.intentionSnapshot);
  const route = useSyncExternalStore(
      subscribe,
      () => window.location.hash.slice(1) || "/vendas",
    ),
    section = route.split("?")[0]!.replace(/^\//, "").split("/")[0],
    active = navigation.find((n) => n.id === section) ?? navigation[0];
  useEffect(() => {
    client.setAuthenticationHandler((error) => { setNotice('');setContext(null); if (error) setFailure(error.message); });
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
  }, [client,setNotice]);
  useEffect(() => {
    if (context) return watchTerminalSession(client);
  }, [client, context]);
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
        {notice&&<p role="status">{notice}</p>}
        {initialPassword&&<p>Defina sua senha para continuar. A senha temporária ou inicial precisa ser trocada antes de usar o sistema.</p>}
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
              if(initialPassword){
                if(newPassword!==confirmPassword){setFailure('As novas senhas precisam ser iguais.');setBusy(false);return;}
                void client.call('auth.changeInitialPassword',{login,password,new_password:newPassword}).then(()=>{setInitialPassword(false);setPassword('');setNewPassword('');setConfirmPassword('');setNotice('Senha alterada. Entre com sua nova senha.');if(client.local)void client.call('auth.saveRemembered',{remember:false}).catch(()=>{});}).catch((error:Error)=>setFailure(error.message)).finally(()=>setBusy(false));
                return;
              }
              void client
                .login(login, password)
                .then(async (c) => {
                  setNotice('');
                  if(client.local&&c.authorization_origin==='online'&&!client.offlineExpiresAt)setNotice('Entrada online concluída, mas o acesso offline não foi preparado. Mantenha a conexão e entre novamente para renovar a autorização. Confira a validade em Configurações → Terminal.');
                  if(client.local)try{await client.call('auth.saveRemembered',remember?{remember:true,login,password}:{remember:false})}catch{setNotice('Entrada concluída, mas não foi possível atualizar os dados lembrados neste computador.')}
                  setPassword("");
                  setContext(c);
                })
                .catch((error: Error) => {setFailure(error.message);if(error instanceof ServiceError&&error.code==='PASSWORD_CHANGE_REQUIRED'){setInitialPassword(true);setNotice('');setFailure('');}if(error instanceof ServiceError&&error.code==='STORE_ACTIVATION_REQUIRED')setActivationOpen(true);})
                .finally(() => setBusy(false));
            }}
          >
            <label>
              Login
              <input maxLength={120}
                autoFocus
                autoComplete="username"
                value={login}
                disabled={initialPassword}
                onChange={(e) => {loginEdited.current=true;setLogin(e.target.value)}}
                required
              />
            </label>
            <label>
              {initialPassword ? 'Senha inicial' : 'Senha'}
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {loginEdited.current=true;setPassword(e.target.value)}}
                required
                maxLength={128}
              />
            </label>
            {initialPassword&&<><label>Nova senha<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={newPassword} onChange={event=>setNewPassword(event.target.value)}/></label><label>Confirmar nova senha<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)}/></label></>}
            {client.local&&!initialPassword&&<label className="remember-login"><input type="checkbox" checked={remember} onChange={event=>{loginEdited.current=true;const checked=event.target.checked;setRemember(checked);if(!checked)void client.call('auth.saveRemembered',{remember:false}).catch(()=>{setRemember(true);setFailure('Não foi possível apagar os dados lembrados. Tente novamente.')})}}/>Lembrar neste computador</label>}
            <button className="sales-primary" disabled={busy}>
              {busy ? "Aguarde…" : initialPassword?'Salvar nova senha':paired || !client.local ? "Entrar" : "Entrar e preparar primeiro terminal"}
            </button>
            {initialPassword&&<button type="button" className="sales-secondary" disabled={busy} onClick={()=>{setInitialPassword(false);setPassword('');setNewPassword('');setConfirmPassword('');setFailure('');}}>Voltar ao login</button>}
        </form>
        {!client.local&&!initialPassword&&<details open={activationOpen} onToggle={event=>setActivationOpen(event.currentTarget.open)} className="first-terminal-invitation"><summary>Ativar nova loja</summary><p>Informe o código entregue pela administração Venprox. Após ativar, entre com admin / admin e defina sua senha.</p><form onSubmit={event=>{event.preventDefault();setBusy(true);setFailure('');void client.call('setup.activateCode',{installation_token:activationCode.trim()}).then(()=>{setActivationCode('');setActivationOpen(false);setLogin('admin');setNotice('Loja ativada. Entre com admin / admin para definir sua senha.');}).catch((error:Error)=>setFailure(error.message)).finally(()=>setBusy(false));}}><label>Código de ativação<input autoComplete="off" required minLength={32} maxLength={256} value={activationCode} onChange={event=>setActivationCode(event.target.value)}/></label><button className="sales-primary" disabled={busy}>Ativar loja</button></form></details>}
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
                <input maxLength={256}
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
      <CreditView key={route} client={client} customerId={route.split('/')[2]??''}/>
    ) : (
      <CatalogView client={client} kind="customers" />
    );
  else if (active.id === "contas-a-pagar")
    content = client.local&&has('settings.manage') ? (
      <ConnectedBillsArea client={client} active route={route} />
    ) : (
      <p className="real-notice">
        A agenda de contas é operada no terminal Windows e sincronizada com a loja.
      </p>
    );
  else if (active.id === "estoque") content = <StockView client={client} />;
  else if (active.id === "relatorios")
    content = has('cash.adjust')?<ReportsView client={client}/>:<p>Relatórios da loja exigem gerente ou administrador.</p>;
  else if (active.id === "configuracoes")
    content = route.includes("/recuperacao") ? (
      <section className="real-page"><header className="real-heading"><h1>Recuperação de dados</h1><a href="#/configuracoes/envios">Voltar ao suporte</a></header><RecoveryPanel client={client}/></section>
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
  async function logout(){
    try{if(client.local){const result=await client.call<{session:{id:string}|null}>('cash.getCurrent');if(result.session){setLeaving(true);return;}}await client.logout();setNotice('');setContext(null);}catch(e){setNotice(e instanceof Error?e.message:'Não foi possível consultar seu caixa. Tente novamente.');}
  }
  const dedicatedSale=client.local&&has('sales.create')&&(route.startsWith('/vendas/nova')||route==='/caixa/abertura?retorno=venda');
  return (
    <RemindersProvider client={client} route={route}>
    {leaving&&<div className="real-dialog-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="logout-cash-title" className="real-dialog"><h2 id="logout-cash-title">Seu caixa continua aberto</h2><p>Os movimentos permanecem em seu nome até concluir a conferência. Você poderá retomá-lo neste terminal após entrar novamente.</p><button className="sales-primary" onClick={()=>{setLeaving(false);window.location.hash='/caixa?fechar-e-sair=sim';}}>Fechar meu caixa e sair</button><button className="sales-secondary" onClick={()=>{void client.logout().then(()=>{setLeaving(false);setContext(null);}).catch((e:Error)=>setNotice(e.message));}}>Sair e manter meu caixa aberto</button><button className="sales-secondary" onClick={()=>setLeaving(false)}>Continuar trabalhando</button></section></div>}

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
          {navigation.filter(n=>(n.id!=='relatorios'||has('cash.adjust'))&&(n.id!=='contas-a-pagar'||has('settings.manage'))).map((n) => (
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
          <button className="sidebar-logout" title="Sair" onClick={()=>void logout()}>Sair</button>
        </div>
      </aside>}
      <main className="workspace" id="conteudo" tabIndex={-1}>
        <SettingsActivity client={client}/>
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
