import type { Context } from "./models";
type Body = Record<string, unknown>;
type Envelope = {
  data?: Body;
  meta?: {
    request_id: string;
    scope?: string;
    as_of?: string;
    next_cursor?: string | null;
  };
  error?: { code: string; retryable: boolean; field_errors?: unknown[] };
};
export class ServiceError extends Error {
  code: string;
  retryable: boolean;
  constructor(code: string, retryable = false) {
    super(
      messages[code] ??
        "Não foi possível concluir. Os dados e a intenção foram preservados; confira a conexão e tente novamente.",
    );
    this.code = code;
    this.retryable = retryable;
  }
}
export const saleNeedsReview = (error:unknown) => error instanceof ServiceError && !error.retryable && ['INSUFFICIENT_LOCAL_STOCK','SALE_POLICY_CHANGED','PRODUCT_REQUIRED'].includes(error.code);
const messages: Record<string, string> = {
  SALE_POLICY_CHANGED:'A venda não foi concluída porque a política de estoque mudou. Seus itens foram mantidos; confira a regra atual e o pagamento novamente.',
  PRODUCT_REQUIRED:'A política atual exige produtos cadastrados. Volte à venda, remova ou substitua os itens avulsos e confira o pagamento novamente.',
  CASH_OPENING_CANCELLED:'A tentativa anterior foi cancelada sem abrir caixa. Informe o valor para uma nova abertura.',
  INVALID_OPENING_AMOUNT:'Informe um valor inicial válido, igual ou maior que zero.',
  INVALID_BUSINESS_DATE:'A data da tentativa de abertura não é mais a atual. Confira a tentativa anterior e inicie uma nova abertura.',
  CASH_RESULT_NOT_FOUND:'Nenhum resultado confirmado foi encontrado. Repita a solicitação com o gerente e os mesmos valores.',
  CASH_MANAGER_AUTHORIZATION_EXPIRED:'O gerente precisa renovar a própria autorização online. Seu usuário continua conectado.',
  IMPORT_CONFIRMATION_MISMATCH:'O lote não corresponde à simulação confirmada. Simule novamente.',
  IMPORT_FROZEN:'Este lote já foi simulado. Use Retomar lote salvo ou inicie outro lote.',
  IMPORT_EXPLICIT_CONFIRMATION_REQUIRED:'Revise as alterações e confirme o lote antes de aplicar.',
  CASH_AUTHORIZATION_INVALID:'A autorização não corresponde a esta operação ou venceu. Solicite outra autorização.',
  GOOGLE_NOT_CONFIGURED: 'A conexão Google precisa ser habilitada nesta versão pelo suporte.',
  GOOGLE_RECONNECT_REQUIRED: 'Conecte sua conta Google em Configurações → Envio e dados.',
  GOOGLE_ACCESS_DENIED: 'A conexão Google foi cancelada ou não recebeu a permissão para fotos.',
  GOOGLE_UNAVAILABLE: 'O Google não respondeu. As fotos locais foram preservadas para envio posterior.',
  GOOGLE_DRIVE_UNAVAILABLE: 'Não foi possível acessar as fotos no Drive. Confira a conexão e o espaço disponível.',
  IMAGE_TOO_LARGE: 'Escolha uma foto JPG, PNG ou WebP de até 10 MB.',
  IMAGE_INVALID: 'Esta imagem é inválida ou muito grande. Escolha outra foto.',
  PRINTER_NOT_AVAILABLE: 'Selecione uma impressora instalada neste computador.',
  LAST_ADMIN_REQUIRED:'A loja precisa manter pelo menos um administrador ativo.',
  PASSWORD_CHANGE_REQUIRED: 'Troque a senha inicial antes de entrar na loja.',
  STORE_ACTIVATION_REQUIRED: 'Ative a loja na página web usando o código recebido.',
  INITIAL_PASSWORD_ALREADY_CHANGED: 'A senha inicial já foi trocada. Entre com a senha atual.',
  INVALID_NEW_PASSWORD: 'Use uma nova senha de 12 a 128 caracteres.',
  SETUP_UNAVAILABLE: 'Código inválido, expirado ou já utilizado.',
  AUTH_RATE_LIMITED: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.',
  CREDIT_PAYMENT_REVERSAL_REQUIRED: "Reverta este pagamento pelo histórico de fiado do cliente para restaurar também a dívida.",
  CREDIT_VERSION_CONFLICT: "O histórico mudou. Feche o formulário e confira o saldo atualizado.",
  CREDIT_INSUFFICIENT_BALANCE: "O lançamento não pode deixar a dívida negativa nem exceder o limite.",
  CREDIT_ALREADY_REVERSED: "O lançamento não pode ser revertido ou já possui reversão.",
  CREDIT_REASON_REQUIRED: "Informe um motivo de até 300 caracteres.",
  INVALID_CREDIT_VALUE: "Informe um valor válido maior que zero.",
  INVALID_CREDIT_METHOD: "Informe o meio do recebimento.",
  INVALID_CREDIT_CASH: "Confira o registro no caixa; reversões devem compensar o movimento original.",

  AUTHENTICATION_REQUIRED: "Entre novamente para continuar.",
  SESSION_EXPIRED: "O prazo deste login terminou. Entre novamente para continuar. Seus rascunhos e tentativas pendentes foram preservados.",
  INVALID_CREDENTIALS: "Login ou senha inválidos.",
  REMOTE_AUTH_FAILED: "Não foi possível entrar. Confira a conexão e tente novamente.",
  IDENTITY_SERVER_UNAVAILABLE: "Não foi possível entrar. Confira a conexão e tente novamente.",
  OFFLINE_DISABLED:
    "Este terminal ainda não recebeu uma autorização offline. Conecte-se e entre online para prepará-lo.",
  DEVICE_NOT_PAIRED: "Este computador precisa ser preparado com uma primeira entrada online.",
  INVALID_OFFLINE_CREDENTIALS: "Login ou senha offline inválidos, ou usuário ainda não autorizado neste computador. Entre online para renovar o acesso.",
  OFFLINE_AUTHORIZATION_EXPIRED: "A autorização offline venceu. Conecte-se e entre online para renovar o acesso conforme a validade definida pela administração.",
  OFFLINE_AUTHORIZATION_INVALID: "Não foi possível validar a autorização deste terminal. Entre online para renovar o acesso.",
  OFFLINE_RATE_LIMITED: "Muitas tentativas de entrada. Aguarde 5 minutos antes de tentar novamente.",
  CLOCK_ROLLBACK_DETECTED: "Confira a data e a hora do Windows antes de entrar novamente.",
  REMOTE_CONTRACT_INVALID: "O servidor retornou uma resposta inválida. Tente novamente ou solicite suporte.",
  PERMISSION_DENIED: "Seu usuário não tem permissão para esta ação.",
  DEVICE_INVITATION_REQUIRED: "Esta loja já possui outro PDV. Solicite um convite de pareamento ao administrador.",
  DEVICE_RECOVERY_REQUIRED: "Este computador já foi registrado. Consulte o administrador para recuperar o pareamento.",
  SYNC_REMOTE_UNAVAILABLE:
    "Servidor indisponível. A operação local continua preservada.",
  SERVICE_UNAVAILABLE:
    "Serviço indisponível. Nenhum dado de exemplo foi carregado.",
  PRODUCT_CODE_IN_USE:
    "Este código interno já está cadastrado. Informe outro código.",
  BARCODE_IN_USE: "Este código de barras já pertence a outro produto.",
  UNIT_HAS_MOVEMENTS: "A unidade de um produto com movimentos de estoque não pode ser alterada.",
  CATEGORY_UNAVAILABLE: "A categoria selecionada não está disponível. Atualize o cadastro e selecione uma categoria ativa.",
  INVALID_COMMAND: "Confira os campos informados e tente novamente.",
  VERSION_CONFLICT:
    "O cadastro mudou. Seus valores foram mantidos; revise a versão atual.",
  PRODUCT_VERSION_CONFLICT:
    "O produto mudou. Revise o catálogo antes de confirmar.",
  CASH_SESSION_REQUIRED: "Abra o caixa deste terminal antes de vender.",
  CATALOG_CONFIRMATION_PENDING: "A alteração ainda não foi atualizada neste terminal. Envie e atualize para conferir a confirmação.",
  SETTINGS_PROPOSAL_PENDING: "Já existe uma solicitação de estoque pendente. Conclua ou revise a existente antes de criar outra.",
  SETTINGS_ACTION_BUSY: "Uma ação de estoque está em andamento. Aguarde o resultado antes de continuar.",
  SETTINGS_STATUS_UNAVAILABLE: "Não foi possível comprovar o desfecho desta configuração. Atualize o aplicativo e confira a solicitação antes de tentar outra alteração.",
  CATALOG_VERSION_CONFLICT: "A política mudou de versão. Atualize a consulta e revise a solicitação sobre a versão atual.",
  LOCAL_CATEGORY_CREATION_NOT_SUPPORTED: "Crie novas categorias na web. As categorias existentes podem ser editadas neste terminal.",
  CASH_SESSION_CLOSED: "A sessão de caixa foi fechada. Confira o caixa atual.",
  CASH_SESSION_MISMATCH: "A consulta retornou outra sessão ou terminal. Os dados não foram exibidos; atualize o caixa.",
  CLOSURE_STALE: "O caixa mudou após a prévia. Feche esta conferência e confira os valores novamente.",
  INSUFFICIENT_LOCAL_STOCK: "Saldo local insuficiente. Confira as quantidades dos itens e o saldo em Estoque antes de tentar novamente.",
  INTENTION_PENDING:
    "Existe uma tentativa anterior pendente. Retome essa tentativa antes de alterar os valores.",
  REPORT_OUT_OF_RANGE:
    "O total ultrapassa a faixa suportada. Reduza o período.",
};
declare global {
  interface Window {
    venprox?: Readonly<Record<string, (body: Body) => Promise<Envelope>>>;
  }
}
const queryString = (body: Body) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(body))
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  return q.size ? "?" + q : "";
};
export class Client {
  private inFlight = new Map<string, number>();
  visiblePending() {
    return this.pending().filter(
      (p) => !this.inFlight.has(String(p.body.intention_id)),
    );
  }
  private beginIntention(id: string) {
    this.inFlight.set(id, (this.inFlight.get(id) ?? 0) + 1);
    this.intentionsChanged();
  }
  private endIntention(id: string) {
    const left = (this.inFlight.get(id) ?? 1) - 1;
    if (left) this.inFlight.set(id, left);
    else this.inFlight.delete(id);
    this.intentionsChanged();
  }
  private intentionVersion = 0;
  private intentionListeners = new Set<() => void>();
  private mutationListeners=new Set<(type:string)=>void>();
  subscribeMutations=(listener:(type:string)=>void)=>{
    this.mutationListeners.add(listener);
    return ()=>{this.mutationListeners.delete(listener);};
  };
  subscribeIntentions = (listener: () => void) => {
    this.intentionListeners.add(listener);
    return () => {
      this.intentionListeners.delete(listener);
    };
  };
  intentionSnapshot = () => this.intentionVersion;
  private intentionsChanged() {
    this.intentionVersion++;
    for (const listener of this.intentionListeners) listener();
  }
  label = "";
  deviceCode = "";
  sessionExpiresAt = "";
  offlineExpiresAt = "";
  offlineEnabled = false;
  private async deviceStatus() {
    const status = await this.call<{ code?: string; offline_enabled?: boolean; offline_expires_at?: string }>("device.getStatus");
    this.deviceCode = status.code ?? "";
    this.offlineEnabled = status.offline_enabled ?? false;
    this.offlineExpiresAt = status.offline_expires_at ?? "";
  }
  private onAuthenticationRequired?: (error?: ServiceError) => void;
  private terminalSessionExpired = false;
  setAuthenticationHandler(handler: ((error?: ServiceError) => void) | undefined) {
    this.onAuthenticationRequired = handler;
  }
  expireSession(now = this.clock()) {
    if (!this.local || !this.context) return false;
    const deadline = Math.min(Date.parse(this.sessionExpiresAt || this.context.expires_at), Date.parse(this.context.expires_at));
    if (!Number.isFinite(deadline) || now < deadline) return false;
    const code = this.context.authorization_origin === "offline" && now >= Date.parse(this.context.expires_at)
      ? "OFFLINE_AUTHORIZATION_EXPIRED" : "SESSION_EXPIRED";
    this.context = null;
    this.sessionExpiresAt = "";
    this.terminalSessionExpired = true;
    this.onAuthenticationRequired?.(new ServiceError(code));
    return true;
  }
  async reconcileDraftFailure() {
    const item = this.pending().find((p) => p.key === "draft-save");
    if (
      !item ||
      !["sales.createDraft", "sales.updateDraft"].includes(item.type)
    )
      return;
    try {
      const current = await this.call<{ draft: { version: number } }>(
        "sales.getDraft",
        { sale_id: item.body.sale_id },
      );
      if (
        item.type === "sales.updateDraft" &&
        current.draft.version === item.body.expected_version
      )
        this.remember(
          "intents",
          this.pending().filter(
            (p) => p !== item && p.body.intention_id !== item.body.intention_id,
          ),
        );
    } catch (error) {
      if (
        error instanceof ServiceError &&
        error.code === "DRAFT_NOT_FOUND" &&
        item.type === "sales.createDraft"
      )
        this.remember(
          "intents",
          this.pending().filter(
            (p) => p.body.intention_id !== item.body.intention_id,
          ),
        );
    }
  }
  readonly local: boolean;
  context: Context | null = null;
  private csrf = "";
  private storage: Storage;
  private native?: Window["venprox"];
  private fetcher: typeof fetch;
  private clock: () => number;
  constructor(
    options: {
      native?: Window["venprox"];
      storage?: Storage;
      fetcher?: typeof fetch;
      clock?: () => number;
    } = {},
  ) {
    this.native = options.native;
    this.local = Boolean(options.native);
    this.storage = options.storage ?? window.localStorage;
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
    this.clock = options.clock ?? Date.now;
    this.csrf = this.storage.getItem("venprox.csrf") ?? "";
  }
  private key() {
    if (!this.context) throw new ServiceError("AUTHENTICATION_REQUIRED");
    return `venprox:${this.context.store_id}:${this.context.device_id ?? "web"}:${this.context.user_id}`;
  }
  remember<T>(key: string, value?: T): T | undefined {
    const name = this.key() + ":" + key;
    if (value !== undefined) {
      this.storage.setItem(name, JSON.stringify(value));
      if (key === "intents") this.intentionsChanged();
    }
    const raw = this.storage.getItem(name);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }
  forget(key: string) {
    this.storage.removeItem(this.key() + ":" + key);
  }
  async call<T = Body>(type: string, body: Body = {}): Promise<T> {
    if (this.local && !type.startsWith("auth.") && !type.startsWith("device.") && (this.terminalSessionExpired || this.expireSession()))
      throw new ServiceError("AUTHENTICATION_REQUIRED");
    const authenticatedContext = this.context;
    let response: Envelope;
    if (this.native) {
      const fn = this.native[type];
      if (!fn) throw new ServiceError("COMMAND_UNAVAILABLE");
      try {
        response = await fn(body);
      } catch {
        throw new ServiceError("SERVICE_UNAVAILABLE", true);
      }
    } else {
      const route = this.route(type, body);
      let r: Response;
      try {
        r = await this.fetcher(route.url, {
          method: route.method,
          credentials: "same-origin",
          redirect: "error",
          headers: {
            ...(typeof location !== 'undefined' && /^\/loja\/([0-9a-f-]{36})\/?$/.test(location.pathname)
              ? { 'x-venprox-store-id': location.pathname.split('/')[2]! } : {}),
            ...(route.body ? { "content-type": "application/json" } : {}),
            ...(route.method === "GET" ? {} : { "x-csrf-token": this.csrf }),
            ...(typeof body.intention_id === "string"
              ? { "idempotency-key": body.intention_id }
              : {}),
          },
          ...(route.body ? { body: JSON.stringify(route.body) } : {}),
          signal: AbortSignal.timeout(15000),
        });
        response = (await r.json()) as Envelope;
      } catch {
        throw new ServiceError("SERVICE_UNAVAILABLE", true);
      }
      if (!r.ok && !response.error)
        throw new ServiceError("SERVICE_UNAVAILABLE", r.status >= 500);
    }
    if (response.error) {
      if (
        ["AUTHENTICATION_REQUIRED", "CSRF_REJECTED", ...(this.local ? ["OFFLINE_AUTHORIZATION_EXPIRED"] : [])].includes(
          response.error.code,
        ) &&
        this.context === authenticatedContext
      ) {
        this.context = null;
        if (this.local) this.terminalSessionExpired = true;
        this.onAuthenticationRequired?.(new ServiceError(response.error.code));
      }
      throw new ServiceError(response.error.code, response.error.retryable);
    }
    if (
      !response.data ||
      typeof response.data !== "object" ||
      !response.meta?.request_id
    )
      throw new ServiceError("CONTRACT_INVALID");
    if (type === "sales.complete"||type === "sales.completeCredit") {
      const completion = response.data.completion as
        { sale?: { id?: unknown } } | undefined;
      if (typeof completion?.sale?.id !== "string")
        throw new ServiceError("CONTRACT_INVALID");
    }
    if (["cash.open", "cash.close", "sales.reverse"].includes(type)) {
      const key =
        type === "cash.open"
          ? "session"
          : type === "cash.close"
            ? "closure"
            : "reversal";
      const entity = response.data[key] as { id?: unknown } | undefined;
      if (typeof entity?.id !== "string")
        throw new ServiceError("CONTRACT_INVALID");
    }
    return {
      ...response.data,
      ...(response.meta.scope ? { scope: response.meta.scope } : {}),
      ...(response.meta.as_of ? { as_of: response.meta.as_of } : {}),
      ...(response.meta.next_cursor !== undefined
        ? { next_cursor: response.meta.next_cursor }
        : {}),
    } as T;
  }
  async boot() {
    if (!this.local && !this.csrf)
      throw new ServiceError("AUTHENTICATION_REQUIRED");
    const result = await this.call<{ context: Context; session_expires_at?: string }>(
      this.local ? "auth.getContext" : "auth.me",
    );
    this.context = result.context;
    this.terminalSessionExpired = false;
    this.sessionExpiresAt = result.session_expires_at ?? result.context.expires_at;
    const profile = this.remember<{ label?: unknown }>("profile");
    this.label = typeof profile?.label === "string" ? profile.label : "";
    if (this.local) await this.deviceStatus();
    return result.context;
  }
  async login(login: string, password: string) {
    type LoginResult = {
      context: Context;
      session_expires_at?: string;
      csrf_token?: string;
      user?: { name: string };
    };
    let result: LoginResult;
    try { result = await this.call<LoginResult>("auth.loginOnline", { login, password }); }
    catch (error) {
      if (!this.local || !(error instanceof ServiceError) || error.code !== "IDENTITY_SERVER_UNAVAILABLE") throw error;
      result = await this.call<LoginResult>("auth.loginOffline", { login, password });
    }
    this.context = result.context;
    this.terminalSessionExpired = false;
    this.sessionExpiresAt = result.session_expires_at ?? result.context.expires_at;
    this.label = result.user?.name ?? login.trim();
    this.remember("profile", { label: this.label });
    if (this.local) await this.deviceStatus();
    if (result.csrf_token) {
      this.csrf = result.csrf_token;
      this.storage.setItem("venprox.csrf", this.csrf);
    }
    return result.context;
  }
  async logout() {
    await this.call("auth.logout");
    this.context = null;
    this.sessionExpiresAt = "";
    this.offlineExpiresAt = "";
    this.csrf = "";
    this.storage.removeItem("venprox.csrf");
    this.onAuthenticationRequired?.();
  }
  pending() {
    return (
      this.remember<{ type: string; body: Body; key: string }[]>("intents") ??
      []
    );
  }
  async resolveCashOpening(item: {type:string;body:Body;key:string}) {
    if(!this.local||item.type!=='cash.open'||this.inFlight.has(String(item.body.intention_id)))throw new ServiceError('INTENTION_PENDING');
    const context=this.context;
    const result=await this.call<{opening_status:'confirmed'|'cancelled';session?:{id:string;status:string}}>('cash.resolveOpening',{intention_id:item.body.intention_id,input:item.body.input,cancel_if_absent:true});
    if(this.context!==context||!['confirmed','cancelled'].includes(result.opening_status)||result.opening_status==='confirmed'&&!result.session?.id)throw new ServiceError('CONTRACT_INVALID');
    this.remember('intents',this.pending().filter(p=>p.body.intention_id!==item.body.intention_id));
    return result;
  }
  async mutate<T = Body>(type: string, body: Body, key = type): Promise<T> {
    const sensitive = (value: unknown): boolean =>
      Boolean(
        value &&
        typeof value === "object" &&
        Object.entries(value).some(
          ([key, v]) =>
            /password|credential|token|authorization/i.test(key) ||
            sensitive(v),
        ),
      );
    if (
      type.startsWith("auth.") ||
      type.startsWith("device.") ||
      sensitive(body)
    )
      throw new ServiceError("SENSITIVE_INTENTION_REJECTED");
    const list = this.pending(),
      old = list.find((r) => r.key === key),
      command = {
        ...body,
        ...(body.intention_id ? {} : { intention_id: crypto.randomUUID() }),
      };
    if (old) {
      const { intention_id: _a, ...a } = old.body,
        { intention_id: _b, ...b } = command;
      if (old.type !== type || JSON.stringify(a) !== JSON.stringify(b))
        throw new ServiceError("INTENTION_PENDING");
      return this.retry<T>(old);
    }
    const item = { type, body: command, key };
    const id = String(item.body.intention_id);
    this.beginIntention(id);
    try {
      this.remember("intents", [...list, item]);
      return await this.retry<T>(item);
    } finally {
      this.endIntention(id);
    }
  }
  async retry<T = Body>(item: { type: string; body: Body; key: string }) {
    const id = String(item.body.intention_id);
    this.beginIntention(id);
    try {
      const result = await this.call<T>(item.type, item.body);
      this.remember(
        "intents",
        this.pending().filter(
          (r) => r.body.intention_id !== item.body.intention_id,
        ),
      );
      for(const listener of this.mutationListeners){try{listener(item.type);}catch{/* A view refresh cannot invalidate an acknowledged commit. */}}
      return result;
    } catch (error) {
      const catalog =
        /^(products|categories|customers)\.(create|update|proposeCreate|proposeUpdate|createMinimal)$/.test(
          item.type,
        );
      const rejected = [
        "INVALID_COMMAND",
        "INVALID_TEXT",
        "INVALID_PRODUCT_VALUE",
        "INVALID_BARCODE",
        "INVALID_EMAIL",
        "PRODUCT_CODE_IN_USE",
        "BARCODE_IN_USE",
        "CATEGORY_UNAVAILABLE",
        "VERSION_CONFLICT",
      ];
      // These explicit catalog rejections occur before commit or roll the complete transaction back.
      // Credit and explicit insufficient-stock rejections also guarantee rollback.
      // Uncertain responses retain their original ID/body.
      if (
        error instanceof ServiceError &&
        (['sales.complete','sales.completeCredit'].includes(item.type)&&saleNeedsReview(error)
          || item.type==='sales.completeCredit'&&!error.retryable&&['VERSION_CONFLICT','CREDIT_VERSION_CONFLICT','CREDIT_CUSTOMER_REQUIRED','INVALID_CREDIT_VALUE','SALE_PRICE_CHANGED','SALE_POLICY_CHANGED','CUSTOMER_UNAVAILABLE','CASH_SESSION_CLOSED','CASH_SESSION_REQUIRED','PERMISSION_DENIED'].includes(error.code)
          || item.type==='cash.open'&&!error.retryable&&['PERMISSION_DENIED','INVALID_OPENING_AMOUNT','INVALID_BUSINESS_DATE','CASH_ALREADY_OPEN','INVALID_COMMAND','CASH_OPENING_CANCELLED'].includes(error.code)
          || item.type==='cash.close'&&error.code==='CLOSURE_STALE'
          || item.type==='settings.change'&&['SETTINGS_PROPOSAL_PENDING','VERSION_CONFLICT','INVALID_COMMAND','INVALID_STOCK_POLICY','STRICT_SCOPE_ACKNOWLEDGEMENT_REQUIRED'].includes(error.code)
          || item.type==='sync.submitResolution'&&item.key==='settings-resolution:'+item.body.operation_id&&['CATALOG_VERSION_CONFLICT','SYNC_RESOLUTION_VERSION_CONFLICT','SYNC_RESOLUTION_PATCH_REQUIRED','SYNC_RESOLUTION_ACTION_INVALID','INVALID_COMMAND'].includes(error.code)
          || item.type==='sales.reverse'&&error.code==='CREDIT_PAYMENT_REVERSAL_REQUIRED' || catalog && rejected.includes(error.code) || item.type==='credit.record' && ['CREDIT_VERSION_CONFLICT','CREDIT_INSUFFICIENT_BALANCE','CREDIT_ALREADY_REVERSED','CREDIT_SALE_REVERSAL_REQUIRED','CREDIT_REASON_REQUIRED','INVALID_CREDIT_VALUE','INVALID_CREDIT_METHOD','INVALID_CREDIT_CASH','INVALID_CREDIT_REVERSAL','CASH_SESSION_REQUIRED','PERMISSION_DENIED','ENTITY_NOT_FOUND'].includes(error.code)) &&
        this.context
      )
        this.remember(
          "intents",
          this.pending().filter(
            (r) => r.body.intention_id !== item.body.intention_id,
          ),
        );
      throw error;
    } finally {
      this.endIntention(id);
    }
  }
  private route(
    type: string,
    b: Body,
  ): { url: string; method: string; body?: Body } {
    const get = (url: string, q: Body = {}) => ({
        url: "/api/v1" + url + queryString(q),
        method: "GET",
      }),
      post = (url: string, body: Body, method = "POST") => ({
        url: "/api/v1" + url,
        method,
        body,
      });
    if(type.startsWith('csv.'))return post('/product-import',{...b,type,request_id:crypto.randomUUID()});
    if (type === "auth.loginOnline") return post("/auth/login", b);
    if (type === 'auth.changeInitialPassword') return post('/auth/initial-password',b);
    if (type === 'setup.activateCode') return post('/setup/activate-code',b);
    if (type === "auth.me") return get("/auth/me");
    if (type === "auth.logout") return post("/auth/logout", {});
    if (type === "admin.users") return get("/admin/users");
    if (type === "admin.devices") return get("/admin/devices");
    if (type === "admin.invitation")
      return post("/admin/devices/invitations", {});
    if (type === "admin.createUser")
      return post("/admin/users", b.input as Body);
    if (type === "admin.updateUser")
      return post("/admin/users/" + b.id, b.input as Body, "PATCH");
    if (type === "admin.revokeDevice")
      return post("/admin/devices/" + b.id + "/revoke", b.input as Body);
    if (type === "query.cashSummary") return get(`/cash-sessions/${b.id}/summary`);
    if (type === "query.cashRanking") return get("/reports/cash-ranking");
    if (type === "query.sales") return get("/sales", b.query as Body);
    if (type === "query.sale") return get("/sales/" + b.id);
    if (type === "query.reversals") return get(`/sales/${b.id}/reversals`);
    if (type === "query.closure") return get(`/cash-sessions/${b.id}/closure`);
    if (type === "query.summary")
      return get("/reports/summary", b.query as Body);
    if (type === "query.reportEvents")
      return get("/reports/movements", b.query as Body);
    if (type === "catalog.search")
      return get("/" + b.entity_type, b.query as Body);
    if (type === "credit.history") return get(`/customers/${b.customer_id}/credit`, b.query as Body);
    if (type === "catalog.get") return get("/" + b.entity_type + "/" + b.id);
    if (type === "cash.listSessions")
      return get("/cash-sessions", b.query as Body);
    if (type === "cash.getSession") return get("/cash-sessions/" + b.id);
    if (type === "cash.getMovements")
      return get(`/cash-sessions/${b.id}/movements`, b.query as Body);
    if (type === "stock.getBalances")
      return get("/stock/balances", b.query as Body);
    if (type === "stock.getMovements")
      return get("/stock/movements", b.query as Body);
    if (type === "settings.get") return get("/settings");
    if (type === "recovery.backupStatus") return get("/admin/backups/status");
    if (type === "sync.terminals") return get("/admin/sync-status");
    if (type === "settings.change")
      return post("/settings", b.input as Body, "PATCH");
    const match = /^(products|categories|customers)\.(create|update)$/.exec(
      type,
    );
    if (match)
      return post(
        "/" + match[1] + (match[2] === "update" ? "/" + b.id : ""),
        b.input as Body,
        match[2] === "update" ? "PATCH" : "POST",
      );
    throw new ServiceError("LOCAL_OPERATION_ONLY");
  }
}
