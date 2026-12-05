import { money, normalize } from "./format.js";

export const STATUSES = {
  pendente: "Pendente", ganha: "Ganha", perdida: "Perdida", meia_ganha: "Meia ganha",
  meia_perdida: "Meia perdida", anulada: "Anulada", cashout: "Cash out",
};

export const blankSelection = { partida: "", mercado: "", palpite: "", odd: "", data_hora: "" };
export const isGreen = (bet) => ["ganha", "meia_ganha"].includes(bet.status);
export const isRed = (bet) => ["perdida", "meia_perdida"].includes(bet.status);
export const sum = (rows, field) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
export function roundMoney(value) {
  const absolute = Math.abs(value);
  const rounded = Math.round((absolute + Number.EPSILON * Math.max(1, absolute)) * 100) / 100;
  return value < 0 && rounded !== 0 ? -rounded : rounded;
}

export const SETTLED_STATUSES = Object.keys(STATUSES).filter((status) => status !== "pendente");

export function explicitReturn(bet) {
  return bet.potential_return_explicit ?? (roundMoney(Number(bet.potential_return)) !== ticketReturn(bet.stake, bet.odds));
}

export function netProfit({ status, stake, odds, potential_return, bet_type, payout_override }) {
  const invested = Number(stake);
  if (status === "pendente" || status === "anulada") return 0;
  if (stake == null || stake === "" || !Number.isFinite(invested)) return null;
  if (status === "perdida") return -invested;
  if (status === "cashout" || (bet_type === "multipla" && payout_override != null && payout_override !== "")) {
    return payout_override == null || payout_override === "" ? null : roundMoney(Number(payout_override) - invested);
  }
  if (status === "ganha") return potential_return == null ? null : roundMoney(Number(potential_return) - invested);
  if (status === "meia_ganha") return odds == null || odds === "" ? null : roundMoney(invested * (Number(odds) - 1) / 2);
  if (status === "meia_perdida") return roundMoney(-invested / 2);
  return null;
}

export function matchBookmaker(raw, houses) {
  const key = normalize(raw);
  if (!key) return "";
  const exactNames = houses.filter((house) => normalize(house.name) === key);
  if (exactNames.length === 1) return exactNames[0].id;
  if (exactNames.length > 1) return "";
  const matches = houses.filter((house) => house.aliases.some((alias) => normalize(alias) === key));
  return matches.length === 1 ? matches[0].id : "";
}

export function ticketReturn(stake, odds, explicitReturn) {
  return roundMoney(explicitReturn !== "" && explicitReturn != null ? Number(explicitReturn) : Number(stake) * Number(odds));
}

export function riskLabel(balance, type, value, currency) {
  const unit = type === "fixed" ? Number(value) : Number(balance) * Number(value) / 100;
  return unit > 0 ? money(unit, currency) : "—";
}
