export const ZONE = "America/Sao_Paulo";
const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const dateTimeKey = new Intl.DateTimeFormat("sv-SE", {
  timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export const dayKey = (value = new Date()) => dateKey.format(new Date(value));
export const toInput = (value) => value ? dateTimeKey.format(new Date(value)).replace(" ", "T") : "";
export const fromInput = (value) => value ? new Date(value + "-03:00").toISOString() : null;
export const number = (value, max = 2) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: max }).format(value);
export const money = (value, currency = "BRL") => new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);
export const shortDate = (value) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: ZONE }).format(new Date(value)) : "—";
export const sign = (value) => value > 0 ? "positive" : value < 0 ? "negative" : "";
export const normalize = (value) => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
