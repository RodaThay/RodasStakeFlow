import { dayKey } from "./format.js";
import { isGreen, isRed, sum } from "./bets.js";

export const PERIODS = {
  today: "Hoje", yesterday: "Ontem", week: "Últimos 7 dias", month: "Mês atual",
  previous: "Mês anterior", all: "Geral", custom: "Personalizado",
};

function isoDate(date) { return date.toISOString().slice(0, 10); }
export function shiftDay(day, count) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + count);
  return isoDate(date);
}
export function shiftMonth(month, count) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + count);
  return isoDate(date).slice(0, 7);
}
export function periodRange(period, start, end, today = dayKey()) {
  const month = today.slice(0, 7);
  const previous = shiftMonth(month, -1);
  switch (period) {
    case "today": return [today, today];
    case "yesterday": {
      const yesterday = shiftDay(today, -1);
      return [yesterday, yesterday];
    }
    case "week": return [shiftDay(today, -6), today];
    case "month": return [month + "-01", today];
    case "previous": return [previous + "-01", shiftDay(month + "-01", -1)];
    case "custom": return [start, end];
    default: return ["", ""];
  }
}

export function previousPeriodRange(period, [from, to]) {
  if (!from || !to || from > to) return null;
  if (period === "month" || period === "previous") {
    const currentMonth = from.slice(0, 7);
    return [shiftMonth(currentMonth, -1) + "-01", shiftDay(currentMonth + "-01", -1)];
  }
  const length = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000 + 1;
  return [shiftDay(from, -length), shiftDay(from, -1)];
}

export function inRange(value, [from, to]) {
  if (!value) return false;
  const key = dayKey(value);
  return (!from || key >= from) && (!to || key <= to);
}

export function summarize(bets) {
  const closed = bets.filter((bet) => bet.status !== "pendente");
  const green = closed.filter(isGreen);
  const red = closed.filter(isRed);
  const profit = sum(closed, "net_profit");
  const volume = sum(bets, "stake");
  const settledVolume = sum(closed, "stake");
  const grossWins = sum(closed.filter((bet) => bet.net_profit > 0), "net_profit");
  const grossLosses = -sum(closed.filter((bet) => bet.net_profit < 0), "net_profit");

  return {
    total: bets.length, green: green.length, red: red.length,
    voids: closed.filter((bet) => bet.status === "anulada").length,
    volume, profit, averageStake: bets.length ? volume / bets.length : null,
    averageOdds: bets.length ? sum(bets, "odds") / bets.length : null,
    roi: settledVolume ? 100 * profit / settledVolume : null,
    winRate: green.length + red.length ? 100 * green.length / (green.length + red.length) : null,
    profitFactor: grossLosses ? grossWins / grossLosses : grossWins ? Infinity : null,
    averageProfit: closed.length ? profit / closed.length : null,
    bestOdds: green.length ? Math.max(...green.map((bet) => Number(bet.odds))) : null,
  };
}

export function periodPerformance(bets, dates) {
  const results = summarize(bets.filter((bet) =>
    bet.status !== "pendente" && inRange(bet.settled_at ?? bet.created_at, dates)));
  const registered = bets.filter((bet) => inRange(bet.created_at, dates));
  return { profit: results.profit, roi: results.roi, winRate: results.winRate, total: registered.length,
    averageOdds: registered.length ? sum(registered, "odds") / registered.length : null };
}

export function settledDays(bets) {
  const days = new Map();
  for (const bet of bets) {
    if (bet.status === "pendente") continue;
    const date = dayKey(bet.settled_at ?? bet.created_at);
    const day = days.get(date) ?? { profit: 0, green: 0, red: 0, total: 0, statuses: {} };
    day.profit += Number(bet.net_profit);
    day.green += Number(isGreen(bet));
    day.red += Number(isRed(bet));
    day.total += 1;
    day.statuses[bet.status] = (day.statuses[bet.status] ?? 0) + 1;
    days.set(date, day);
  }
  return days;
}

export function daysInMonth(month) {
  return Number(shiftDay(shiftMonth(month, 1) + "-01", -1).slice(-2));
}

export function monthSeries(days, today = dayKey()) {
  const current = today.slice(0, 7);
  const previous = shiftMonth(current, -1);
  let currentTotal = 0;
  let previousTotal = 0;
  return Array.from({ length: Math.max(daysInMonth(current), daysInMonth(previous)) }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    const currentDate = current + "-" + day;
    const previousDate = previous + "-" + day;
    currentTotal += days.get(currentDate)?.profit ?? 0;
    previousTotal += days.get(previousDate)?.profit ?? 0;
    return {
      day,
      current: currentDate <= today ? currentTotal : null,
      previous: index < daysInMonth(previous) ? previousTotal : null,
    };
  });
}

export function groups(bets, namesFor) {
  const grouped = new Map();
  for (const bet of bets) {
    for (const name of new Set(namesFor(bet))) {
      if (!grouped.has(name)) grouped.set(name, []);
      grouped.get(name).push(bet);
    }
  }
  return [...grouped].map(([name, rows]) => ({ name, ...summarize(rows) }))
    .sort((a, b) => b.profit - a.profit || b.total - a.total || a.name.localeCompare(b.name));
}

export function expectedValue(odds, probability) {
  return odds * probability - 1;
}

export function kellyFraction(odds, probability) {
  return Math.max(0, expectedValue(odds, probability) / (odds - 1));
}
