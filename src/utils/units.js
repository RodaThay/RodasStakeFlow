import { roundMoney } from "./bets.js";
import { money, number } from "./format.js";

export function getUnitValue(bankroll) {
  if (!bankroll) return null;
  const configured = Number(bankroll.unit_value);
  let value;
  if (bankroll.unit_type === "fixed") value = configured;
  if (bankroll.unit_type === "percentage") value = Number(bankroll.initial_balance) * (configured / 100);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function formatUnits(amount, unitValue, showSign = false) {
  if (amount == null || amount === "" || !Number.isFinite(Number(unitValue)) || Number(unitValue) <= 0) return "—";
  const value = Number(amount) / Number(unitValue);
  if (!Number.isFinite(value)) return "—";
  const rounded = roundMoney(value);
  return (showSign && rounded > 0 ? "+" : "") + rounded.toFixed(2) + "u";
}

export function amountFromUnits(units, unitValue) {
  if (units == null || units === "" || !Number.isFinite(unitValue) || unitValue <= 0) return null;
  const amount = Number(units) * unitValue;
  return Number.isFinite(amount) ? roundMoney(amount) : null;
}

export function amountWithUnits(amount, bankroll, { showSign = false, unitsFirst = false, currency = bankroll?.currency } = {}) {
  if (amount == null || amount === "" || !Number.isFinite(Number(amount))) return "—";
  const value = roundMoney(Number(amount));
  const cash = (showSign && value > 0 ? "+" : "") + money(value, currency);
  const units = formatUnits(amount, getUnitValue(bankroll), showSign);
  if (units === "—") return cash;
  return unitsFirst ? units + " (" + cash + ")" : cash + " (" + units + ")";
}

export function unitDescription(bankroll) {
  const value = getUnitValue(bankroll);
  if (value === null) return "—";
  const basis = bankroll.unit_type === "fixed" ? "valor fixo" : number(bankroll.unit_value) + "% da banca";
  return money(value, bankroll.currency) + " (" + basis + ")";
}
