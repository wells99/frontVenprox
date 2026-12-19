export type Context = {
  store_id: string;
  device_id: string | null;
  user_id: string;
  permissions: string[];
  expires_at: string;
  authorization_origin: "online" | "offline";
};
export type Product = {
  id: string;
  name: string;
  internal_code: string;
  unit: string;
  price_cents: number;
  cost_cents?: number | null;
  category_id: string | null;
  barcodes: string[];
  active: boolean;
  version: number;
};
export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  active: boolean;
  version: number;
  confirmation_state: string;
};
export type Category = {
  id: string;
  name: string;
  active: boolean;
  version: number;
};
export type Item = {
  id: string;
  product_id: string | null;
  description: string;
  quantity_milli: number;
  price_cents: number;
  product_version: number | null;
  unit_cost_cents?: number | null;
  total_cents?: number;
};
export type DraftInput = {
  items: (
    | {
        id: string;
        product_id: string;
        expected_product_version: number;
        quantity_milli: number;
      }
    | {
        id: string;
        product_id: null;
        description: string;
        price_cents: number;
        quantity_milli: number;
      }
  )[];
  customer_id: string | null;
  note: string | null;
  discount_cents: number;
};
export type Draft = {
  id: string;
  version: number;
  items: Item[];
  customer_id: string | null;
  note: string | null;
  discount_cents: number;
  totals: {
    subtotal_cents: number;
    discount_cents: number;
    total_cents: number;
  };
};
export type Method = "cash" | "credit" | "debit" | "pix";
export type Payment = {
  id: string;
  method: Method;
  applied_cents: number;
  tendered_cents: number;
  change_cents: number;
};
export type Sale = {
  customer_id?: string | null;
  credit_entry_id?: string;
  payment_methods?: Method[];
  item_preview?: {description:string;quantity_milli:number}[];
  item_count?: number;
  id: string;
  number: string;
  device_id: string;
  device_code: string;
  operator_id: string;
  operator_name?: string | null;
  session_id: string;
  local_commit_at: string;
  credit_sale?: boolean;
  total_cents: number;
  discount_cents: number;
  customer_name: string | null;
  note?: string | null;
  items?: Item[];
  payments?: Payment[];
  status?: "completed" | "reversed";
  reversed?: boolean;
  sync_status: "pending" | "acknowledged" | "received" | "unknown";
};
export type Reversal = {
  reversal: {
    id: string;
    sale_id: string;
    session_id: string;
    operator_id: string;
    reason: string;
    total_cents: number;
    occurred_at: string;
  };
  payments: { id: string; method: Method; amount_cents: number }[];
  items: unknown[];
};
export type Totals = Record<Method, number>;
export type Session = {
  operator_name?:string;last_movement_at?:string|null;exceptional_closed_at?:string|null;exceptional_closed_by?:string|null;exceptional_close_reason?:string|null;exceptional_intention_id?:string|null;
  id: string;
  device_id: string;
  operator_id: string;
  business_date: string;
  time_zone: string;
  opening_cents: number;
  opened_at: string;
  status: "open" | "closed";
  version: number;
  expected_by_method: Totals;
  pending_sync: boolean;
  gross_sales_cents?: number;
  sale_count?: number;
  closed_at?: string | null;
};
export type CashMovement = {
  id:string; session_id:string; device_id:string; operator_id:string; operation_id:string;
  origin_id:string; component_id:string;
  kind:'opening'|'supply'|'withdrawal'|'sale'|'refund'|'credit_receipt'|'credit_reversal';
  method:Method; amount_cents:number; reason:string; occurred_at:string;
};
export type Page<T> = {
  items: T[];
  next_cursor?: string | null;
  scope?: string;
  as_of?: string;
};
export type Sync = {
  pending: number;
  acknowledged: number;
  conflicts: number;
  phase: string;
  automatic_sync_enabled: boolean;
  oldest_pending_at: string | null;
  last_contact_at: string | null;
  last_receipt_at: string | null;
  last_code: string | null;
  download_cursor: string;
};
export type Conflict = {
  operation_id: string;
  device_seq: string;
  event_type: string;
  state: string;
  code: string;
};
export type Proposal = {
  intention_id: string;
  entity_id: string;
  entity_type: string;
  base_version: number;
  status: string;
  base: unknown;
  proposal: Record<string, unknown>;
};
export type SettingsRequest = {
  intention_id: string; base_version: number; requested_policy: "permissive" | "require_stock" | null;
  state: "awaiting_send" | "awaiting_confirmation" | "confirmed" | "rejected" | "conflict" | "unknown";
  delivery_state: string; device_seq: string | null; code: string | null; resolution_id: string | null;
};
export type Settings = {
  store: {
    id: string;
    version: number;
    stock_policy: "permissive" | "require_stock";
    strict_scope: "local_terminal";
    images_enabled: false;
  };
  terminal?: { version: number; automatic_printing: false; session_hours?:number };
  requests?: { items: SettingsRequest[]; has_more: boolean };
};
export type Report = {
  bucket_coverage: "complete" | "limit_exceeded";
  buckets: {
    key: string;
    label: string;
    from: string;
    to: string;
    sales_cents: number;
    refunds_cents: number;
    net_cents: number;
  }[];
  scope: string;
  as_of: string;
  period: { from: string; to: string; time_zone: string };
  gross_sales_cents: number;
  refunds_cents: number;
  net_movement_cents: number;
  sale_count: number;
  average_ticket_cents: number | null;
  net_receipts_cents?: number;
  other_receipts_by_method?: Totals;
  receipts_by_method: Totals;
  refunds_by_method: Totals;
  drawer_movement_cents: number;
  cost_coverage?: {
    known_item_count: number;
    unknown_item_count: number;
    known_revenue_cents: number;
    known_cost_cents: number;
    known_refund_cents: number;
    refunded_cost_cents: number;
    estimated_gross_result_cents: number | null;
  };
  coverage: { terminals?: Terminal[]; device_id?: string };
};
export type Terminal = {
  device_id: string;
  code: string;
  active: boolean;
  last_report_at: string | null;
  last_contact_at: string | null;
  received_seq: string;
  impeded_operations: number;
  queue_state: "unknown" | "stale" | "reported";
  report: Sync | null;
};
export const formatMoney = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "Desconhecido"
    : new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
      }).format(value / 100);
export const formatTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString("pt-BR") : "Sem informação";
export const cents = (value: string) => {
  if (!/^\d+([,.]\d{1,2})?$/.test(value))
    throw new Error("Informe um valor com até duas casas decimais.");
  const [whole, decimal = ""] = value.replace(",", ".").split(".");
  const result = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
  if (!Number.isSafeInteger(result))
    throw new Error("Valor fora da faixa suportada.");
  return result;
};
