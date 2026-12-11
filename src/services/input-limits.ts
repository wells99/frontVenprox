// Keep aligned with the backend contracts and application validation.
export const INPUT_LIMITS = {
  name: 100,
  phone: 15,
  email: 254,
  internal_code: 64,
  barcode: 53, // GS1-128: ceil(48 * 1.10).
  barcodeList: 548, // Ten codes of 53 characters and nine comma/space separators.
  search: 120,
  login: 120,
  password: 128,
  note: 2000,
  reason: 500,
  time_zone: 100,
  token: 256,
  money: 20,
} as const;

export function fieldLimit(key: string, type?: string): number {
  if (type === 'password') return INPUT_LIMITS.password;
  if (type === 'email') return INPUT_LIMITS.email;
  if (type === 'tel') return INPUT_LIMITS.phone;
  if (key === 'barcode') return INPUT_LIMITS.barcodeList;
  if (key === 'description' || key === 'title') return INPUT_LIMITS.name;
  if (key === 'zone') return INPUT_LIMITS.time_zone;
  if (key in INPUT_LIMITS) return INPUT_LIMITS[key as keyof typeof INPUT_LIMITS];
  if (/price|cost|amount|cash|credit|debit|pix|count|quantity|discount|opening|withdrawal|supply/.test(key)) return INPUT_LIMITS.money;
  return INPUT_LIMITS.name;
}

// Store digits only. Brazilian national numbers use the DDD mask (15 characters).
// Longer international numbers keep their digits, up to the backend's 15-digit limit.
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, INPUT_LIMITS.phone);
  if (!digits || digits.length > 11) return digits;
  if (digits.length <= 2) return '(' + digits;
  const local = digits.slice(2), split = local.length > 8 ? 5 : 4;
  return '(' + digits.slice(0, 2) + ') ' + local.slice(0, split) + (local.length > split ? '-' + local.slice(split) : '');
}
