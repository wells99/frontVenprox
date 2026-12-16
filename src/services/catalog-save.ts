import { ServiceError, type Client } from "./client";
import { syncManually } from "./manual-sync";
import type { Page, Proposal, Settings } from "./models";
import { settingsSaveMessage } from './settings-state';

type CatalogKind = "products" | "customers" | "categories" | "settings";
type SaveBody = { id?: string; input: Record<string, unknown> };

export function canConfirmCatalog(client: Client, kind?: string) {
  const context = client.context;
  return Boolean(
    client.local && context?.authorization_origin === "online" &&
    Date.parse(context.expires_at) > Date.now() &&
    ["catalog.write", "users.manage", "recovery.manage"].every(permission => context.permissions.includes(permission)),
  ) && (kind !== "settings" || Boolean(context?.permissions.includes("settings.manage")));
}

async function confirmedEntity(client: Client, proposal: Proposal) {
  return proposal.entity_type === "settings"
    ? (await client.call<Settings>("settings.get")).store
    : client.call<{ id: string; version: number; confirmation_state?: string }>("catalog.get", {
      entity_type: proposal.entity_type, id: proposal.entity_id,
    });
}

export async function confirmCatalogProposal(
  client: Client,
  proposal: Proposal,
  reason: string,
  resolutionId: string = crypto.randomUUID(),
) {
  // Deliver earlier operations before asking the server to approve this one.
  // Approval and publication still use the existing authenticated, audited API.
  await syncManually(client, new AbortController().signal);
  const key = "resolution:" + proposal.intention_id;
  const previous = client.pending().find(item => item.key === key);
  if (previous) await client.retry(previous);
  else {
    // A new minimal customer is already accepted by the normal sync handler.
    // Do not create a redundant administrative resolution for that operation.
    if (proposal.entity_type === "customers" && proposal.base_version === 0) {
      const pending = await client.call<Page<Proposal>>("catalog.getPending", { entity_type: "customers" });
      if (!pending.items.some(item => item.intention_id === proposal.intention_id)) {
        const customer = await confirmedEntity(client, proposal);
        if (customer.id === proposal.entity_id && customer.version >= 1 &&
          "confirmation_state" in customer && customer.confirmation_state === "confirmed") return;
      }
    }
    await client.mutate("sync.submitResolution", {
    intention_id: resolutionId,
    operation_id: proposal.intention_id,
    expected_version: 1,
    action: "accept_proposal",
    reason,
    }, key);
  }
  await syncManually(client, new AbortController().signal);
  const pending = await client.call<Page<Proposal>>("catalog.getPending", { entity_type: proposal.entity_type });
  if (pending.items.some(item => item.intention_id === proposal.intention_id))
    throw new ServiceError("CATALOG_CONFIRMATION_PENDING", true);
  const entity = await confirmedEntity(client, proposal);
  if (entity.id !== proposal.entity_id || entity.version < proposal.base_version + 1)
    throw new ServiceError("CATALOG_CONFIRMATION_PENDING", true);
}

export async function saveCatalogChange(
  client: Client,
  kind: CatalogKind,
  body: SaveBody,
  key: string,
) {
  const creating = !body.id && kind !== "settings";
  if (client.local && kind === "customers" && creating) {
    const previous = client.pending().find(item => item.key === key);
    body = { ...body, id: typeof previous?.body.id === "string" ? previous.body.id : crypto.randomUUID() };
  }
  const type = kind === "settings" ? "settings.change"
    : !client.local ? kind + (creating ? ".create" : ".update")
    : kind === "customers" && creating ? "customers.createMinimal"
    : kind + ".propose" + (creating ? "Create" : "Update");
  const result = await client.mutate(type, body, key);
  if (kind === 'settings') return settingsSaveMessage(result);
  if (!client.local) return "Cadastro salvo.";
  const label = { products: "Produto salvo", customers: "Cliente salvo", categories: "Categoria salva", settings: "Configuração salva" }[kind];
  return label + " neste terminal.";
}

export const saveProduct = (client: Client, body: SaveBody, key: string) => saveCatalogChange(client, "products", body, key);
