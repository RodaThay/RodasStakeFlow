import { dayKey, toInput } from "./format.js";
import { isGreen, isRed, roundMoney, sum } from "./bets.js";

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

export const CHART_HOUR = 60 * 60 * 1000;
export const CHART_DAY_END = 24 * CHART_HOUR - 1;

function timeOfDay(value) {
  const [, hours, minutes] = /T(\d{2}):(\d{2})$/.exec(toInput(value));
  return Number(hours) * CHART_HOUR + Number(minutes) * 60_000 + value % 60_000;
}

export function chartTimeLabel(time) {
  const hours = String(Math.floor(time / CHART_HOUR)).padStart(2, "0");
  const minutes = String(Math.floor(time % CHART_HOUR / 60_000)).padStart(2, "0");
  return hours + ":" + minutes;
}

export function intradaySeries(bets, now = Date.now()) {
  const today = dayKey(now);
  const yesterday = shiftDay(today, -1);
  const until = Math.max(1, timeOfDay(now));
  const changes = new Map([0, CHART_DAY_END, until].map((time) => [time, { current: 0, previous: 0 }]));

  for (const bet of bets) {
    if (bet.status === "pendente") continue;
    const timestamp = Date.parse(bet.settled_at ?? bet.created_at);
    if (!Number.isFinite(timestamp) || timestamp > now) continue;
    const date = dayKey(timestamp);
    if (date !== today && date !== yesterday) continue;

    // Leave a zero baseline at midnight, including when a result is recorded at that instant.
    const time = Math.max(1, timeOfDay(timestamp));
    const point = changes.get(time) ?? { current: 0, previous: 0 };
    point[date === today ? "current" : "previous"] += Number(bet.net_profit ?? 0);
    changes.set(time, point);
  }

  let current = 0;
  let previous = 0;
  return [...changes.entries()].sort(([a], [b]) => a - b).map(([time, change]) => {
    current = roundMoney(current + change.current);
    previous = roundMoney(previous + change.previous);
    return { time, current: time <= until ? current : null, previous };
  });
}

export function weekSeries(days, today = dayKey()) {
  let current = 0;
  let previous = 0;
  return Array.from({ length: 7 }, (_, index) => {
    const date = shiftDay(today, index - 6);
    const comparisonDate = shiftDay(date, -7);
    current = roundMoney(current + (days.get(date)?.profit ?? 0));
    previous = roundMoney(previous + (days.get(comparisonDate)?.profit ?? 0));
    return { day: date.slice(8) + "/" + date.slice(5, 7), current, previous };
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
