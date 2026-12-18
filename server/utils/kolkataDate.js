export function kolkataDateKey(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type) => parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function kolkataDayBounds(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const start = new Date(`${dateKey}T00:00:00+05:30`);
  if (Number.isNaN(start.getTime())) return null;
  const [year, month, day] = dateKey.split("-").map(Number);
  const supplied = new Date(Date.UTC(year, month - 1, day));
  if (
    supplied.getUTCFullYear() !== year ||
    supplied.getUTCMonth() !== month - 1 ||
    supplied.getUTCDate() !== day
  ) return null;
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const end = new Date(`${next.toISOString().slice(0, 10)}T00:00:00+05:30`);
  return { start, end };
}

