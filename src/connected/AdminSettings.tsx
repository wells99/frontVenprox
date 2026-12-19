import { useRef, useState } from "react";
import type { Client } from "../services/client";
import { useData } from "./useData";
import { FormDialog, Load } from "./shared";
import { formatTime } from "../services/models";
type User = {
  id: string;
  login: string;
  name: string;
  role: "admin" | "manager" | "operator";
  active: boolean;
  version: number;
};
type Device = { id: string; code: string; active: boolean; version: number };
type Action =
  { kind: "user"; user?: User } | { kind: "revoke"; device: Device };
export function AdminSettings({ client }: { client: Client }) {
  const users = client.context?.permissions.includes("users.manage"),
    devices = client.context?.permissions.includes("devices.manage");
  if (!users && !devices) return null;
  if(client.local&&client.context?.authorization_origin!=='online')return <p>Entre online como administrador para criar ou alterar usuários. Essas ações não são enfileiradas offline.</p>;
  return <WebAdmin client={client} users={Boolean(users)} devices={!client.local&&Boolean(devices)}/>;
}
function WebAdmin({
  client,
  users,
  devices,
}: {
  client: Client;
  users: boolean;
  devices: boolean;
}) {
  const data = useData(
      async () => ({
        users: users
          ? (await client.call<{ items: User[] }>("admin.users")).items
          : [],
        devices: devices
          ? (await client.call<{ items: Device[] }>("admin.devices")).items
          : [],
      }),
      "administration",
    ),
    [action, setAction] = useState<Action>(),
    operation = useRef(""),
    [invitation, setInvitation] = useState<{
      invitation_token: string;
      expires_at: string;
    }>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    lock = useRef(false);
  const open = (next: Action) => {
    operation.current = crypto.randomUUID();
    setAction(next);
  };
  return (
    <section aria-label="Usuários e terminais">
      <h2>Usuários e terminais</h2>
      <Load {...data} />
      {users && (
        <>
          <button onClick={() => open({ kind: "user" })}>Criar usuário</button>
          <table className="real-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Login</th>
                <th>Papel</th>
                <th>Situação</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {data.data?.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{u.login}</td>
                  <td>{u.role === "admin" ? "Administrador" : u.role === "manager" ? "Gerente" : "Operador"}</td>
                  <td>{u.active ? "Ativo" : "Inativo"}</td>
                  <td>
                    <button onClick={() => open({ kind: "user", user: u })}>
                      Editar {u.login}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {devices && (
        <>
          <h3>Pareamento</h3>
          <p>
            Gere um convite e cole na tela de pareamento do Windows. Ele expira
            em dez minutos e só pode ser usado uma vez.
          </p>
          <button
            disabled={busy}
            onClick={() => {
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              setError("");
              void client
                .call<{ invitation_token: string; expires_at: string }>(
                  "admin.invitation",
                )
                .then(setInvitation)
                .catch((e: Error) => setError(e.message))
                .finally(() => {
                  lock.current = false;
                  setBusy(false);
                });
            }}
          >
            Gerar convite de terminal
          </button>
          {invitation && (
            <div className="real-notice">
              <label>
                Convite de uso único
                <input maxLength={256}
                  readOnly
                  value={invitation.invitation_token}
                  autoComplete="off"
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <p>Expira em {formatTime(invitation.expires_at)}</p>
              <button onClick={() => setInvitation(undefined)}>
                Ocultar convite
              </button>
            </div>
          )}
          <table className="real-table">
            <thead>
              <tr>
                <th>Terminal</th>
                <th>Situação</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {data.data?.devices.map((d) => (
                <tr key={d.id}>
                  <td>{d.code}</td>
                  <td>{d.active ? "Ativo" : "Revogado"}</td>
                  <td>
                    {d.active && (
                      <button
                        onClick={() => open({ kind: "revoke", device: d })}
                      >
                        Revogar {d.code}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {action?.kind === "user" && (
        <FormDialog
          title={action.user ? "Editar usuário" : "Criar usuário"}
          description="Senhas ficam apenas neste formulário durante a tentativa. Mudanças de acesso revogam sessões; o último administrador ativo é protegido pelo servidor."
          fields={[
            ...(!action.user
              ? [{ key: "login", label: "Login", autoComplete: "off" }]
              : []),
            { key: "name", label: "Nome", value: action.user?.name },
            {
              key: "role",
              label: "Papel",
              value: action.user?.role ?? "operator",
              options: [
                { value: "operator", label: "Operador" },
                {value:"manager",label:"Gerente"},
                { value: "admin", label: "Administrador" },
              ],
            },
            ...(action.user
              ? [
                  {
                    key: "active",
                    label: "Situação",
                    value: String(action.user.active),
                    options: [
                      { value: "true", label: "Ativo" },
                      { value: "false", label: "Inativo" },
                    ],
                  },
                ]
              : []),
            {
              key: "password",
              label: action.user
                ? "Nova senha temporária (opcional, mínimo 12 caracteres)"
                : "Senha temporária (mínimo 12 caracteres)",
              type: "password",
              optional: Boolean(action.user),
              autoComplete: "new-password",
            },
          ]}
          onClose={() => setAction(undefined)}
          onSubmit={async (v) => {
            if (v.password && v.password.length < 12)
              throw new Error("A senha deve ter pelo menos 12 caracteres.");
            const input = {
              operation_id: operation.current,
              name: v.name,
              role: v.role,
              ...(v.password ? { password: v.password,require_password_change:true } : {}),
              ...(action.user
                ? {
                    expected_version: action.user.version,
                    active: v.active === "true",
                  }
                : { login: v.login }),
            };
            await client.call(
              action.user ? "admin.updateUser" : "admin.createUser",
              { ...(action.user ? { id: action.user.id } : {}), input },
            );
            if(action.user?.id===client.context?.user_id){void client.boot().catch(()=>{});return;}
            setAction(undefined);data.reload();
          }}
        />
      )}
      {action?.kind === "revoke" && (
        <FormDialog
          title={"Revogar " + action.device.code}
          description="O servidor bloqueará novos acessos deste terminal. Fatos financeiros e pendências serão preservados; um terminal offline não recebe esta decisão instantaneamente."
          fields={[
            {
              key: "code",
              label: "Digite " + action.device.code + " para confirmar",
            },
          ]}
          onClose={() => setAction(undefined)}
          onSubmit={async (v) => {
            if (v.code !== action.device.code)
              throw new Error("O código informado não coincide.");
            await client.call("admin.revokeDevice", {
              id: action.device.id,
              input: {
                operation_id: operation.current,
                expected_version: action.device.version,
              },
            });
            data.reload();
          }}
        />
      )}
    </section>
  );
}
