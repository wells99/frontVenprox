function dateInZone(value: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  return ["year", "month", "day"]
    .map((type) => parts.find((p) => p.type === type)!.value)
    .join("-");
}
export function startOfZonedDay(day: string, timeZone: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    new Date(day + "T00:00:00.000Z").toISOString().slice(0, 10) !== day
  )
    throw new Error("Informe uma data válida.");
  const center = Date.parse(day + "T00:00:00.000Z");
  let lo = center - 36 * 3600000,
    hi = center + 36 * 3600000;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (dateInZone(mid, timeZone) < day) lo = mid + 1;
    else hi = mid;
  }
  if (dateInZone(lo, timeZone) !== day)
    throw new Error("Esta data não existe no fuso escolhido.");
  return new Date(lo).toISOString();
}
export function periodForDays(from: string, to: string, time_zone: string) {
  if (from > to)
    throw new Error("A data final deve ser igual ou posterior à inicial.");
  const next = new Date(Date.parse(to + "T00:00:00.000Z") + 86400000)
    .toISOString()
    .slice(0, 10);
  return {
    from: startOfZonedDay(from, time_zone),
    to: startOfZonedDay(next, time_zone),
    time_zone,
  };
}
