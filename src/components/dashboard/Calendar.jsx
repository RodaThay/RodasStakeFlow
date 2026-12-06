"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { daysInMonth, shiftMonth } from "@/utils/analytics";
import { roundMoney, STATUSES } from "@/utils/bets";
import { dayKey, sign } from "@/utils/format";
import { amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";
import styles from "./Calendar.module.css";

const labelMonth = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const labelDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const extraStatuses = ["meia_ganha", "meia_perdida", "anulada", "cashout"];

function cash(profit, bankroll) {
  return amountWithUnits(profit, null, { showSign: true, currency: bankroll?.currency });
}

export function Calendar({ days, pending, bankroll, initialMonth }) {
  const [chosenMonth, setMonth] = useState("");
  const [active, setActive] = useState("");
  const month = chosenMonth || initialMonth;
  const first = new Date(month + "-01T00:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const today = dayKey();
  const selectedDate = active.startsWith(month) ? active : today.startsWith(month) ? today : month + "-01";
  const selected = days.get(selectedDate);
  const unitValue = getUnitValue(bankroll);
  const pendingByDay = new Map();
  for (const bet of pending) {
    const date = dayKey(bet.created_at);
    pendingByDay.set(date, (pendingByDay.get(date) ?? 0) + 1);
  }
  const selectedPending = pendingByDay.get(selectedDate) ?? 0;

  const monthDays = Array.from({ length: daysInMonth(month) }, (_, index) => {
    const day = index + 1;
    const key = month + "-" + String(day).padStart(2, "0");
    return { day, key, info: days.get(key) };
  });
  const trailing = (7 - (offset + monthDays.length) % 7) % 7;

  let profit = 0;
  let greens = 0;
  let reds = 0;
  for (const { info } of monthDays) {
    if (!info) continue;
    profit += info.profit;
    greens += info.green;
    reds += info.red;
  }
  const monthlyProfit = roundMoney(profit);
  const dailyProfit = roundMoney(selected?.profit ?? 0);
  const dailyUnits = formatUnits(dailyProfit, unitValue, true);

  function navigate(count) {
    setMonth(shiftMonth(month, count));
    setActive("");
  }

  return <section className={"panel " + styles.panel} aria-labelledby="calendar-title">
    <div className="panel-head">
      <div>
        <h2 id="calendar-title">Calendário de resultados</h2>
        <time className={styles.month} dateTime={month}>{labelMonth.format(first)}</time>
      </div>
      <div className={styles.navigation}>
        <button className="button icon-button arrow-button" type="button" aria-label="Mês anterior" onClick={() => navigate(-1)}><ChevronLeft className="chevron-motion arrow-left" size={18} /></button>
        <button className="button icon-button arrow-button" type="button" aria-label="Próximo mês" onClick={() => navigate(1)}><ChevronRight className="chevron-motion arrow-right" size={18} /></button>
      </div>
    </div>
    <div className={styles.summaryRow}>
      <div className={styles.summary}>
        <span>Lucro: <strong className={sign(monthlyProfit)}>{amountWithUnits(monthlyProfit, bankroll, { showSign: true })}</strong></span>
        <div className={styles.summaryCounts}>
          <span aria-hidden="true">•</span>
          <span className="badge status-ganha">{greens} {greens === 1 ? "Green" : "Greens"}</span>
          <span className="badge status-perdida">{reds} {reds === 1 ? "Red" : "Reds"}</span>
        </div>
      </div>
    </div>

    <p className={styles.scrollHint}>Deslize para ver todos os dias da semana.</p>
    <div className={styles.viewport} role="region" tabIndex={0} aria-label={"Dias de " + labelMonth.format(first)}>
      <div className={styles.grid}>
        {weekdays.map((label) => <span className={styles.weekday} key={label}>{label}</span>)}
        {Array.from({ length: offset }, (_, index) => <span className={styles.empty} key={"before-" + index} aria-hidden="true" />)}
        {monthDays.map(({ day, key, info }) => {
          const count = (info?.total ?? 0) + (pendingByDay.get(key) ?? 0);
          const countLabel = count === 1 ? "1 aposta" : count + " apostas";
          const result = roundMoney(info?.profit ?? 0);
          const text = count ? countLabel + ", " + amountWithUnits(result, bankroll, { showSign: true }) : "sem apostas";
          return <button key={key} type="button" className={styles.day} data-result={sign(result)}
            aria-label={labelDate.format(new Date(key + "T00:00:00Z")) + ", " + text}
            aria-current={key === today ? "date" : undefined} aria-pressed={selectedDate === key}
            onClick={() => setActive(key)}>
            <span className={styles.dayHeader}>
              <span className={styles.date}>{day}</span>
              {count > 0 && <span className={styles.count}>{countLabel}</span>}
            </span>
            {result !== 0 ? <span className={styles.result}>
              <strong>{cash(result, bankroll)}</strong>
              {unitValue && <span className={styles.units}>({formatUnits(result, unitValue, true)})</span>}
            </span> : count > 0 && <span className={styles.zero}>0.00</span>}
          </button>;
        })}
        {Array.from({ length: trailing }, (_, index) => <span className={styles.empty} key={"after-" + index} aria-hidden="true" />)}
      </div>
    </div>

    <div className={styles.foot} aria-live="polite">
      <div>
        <time dateTime={selectedDate}>{labelDate.format(new Date(selectedDate + "T00:00:00Z"))}</time>
        <p className={sign(dailyProfit)}>
          {cash(dailyProfit, bankroll)}{dailyUnits !== "—" && " · " + dailyUnits}
        </p>
      </div>
      <div className={styles.statuses}>
        <span className="badge status-ganha">{selected?.green ?? 0} {selected?.green === 1 ? "Green" : "Greens"}</span>
        <span className="badge status-perdida">{selected?.red ?? 0} {selected?.red === 1 ? "Red" : "Reds"}</span>
        {selectedPending > 0 && <span className="badge status-pendente">{selectedPending} {selectedPending === 1 ? "Pendente" : "Pendentes"}</span>}
        {extraStatuses.filter((status) => selected?.statuses?.[status]).map((status) =>
          <span key={status} className={"badge status-" + status}>{selected.statuses[status]} · {STATUSES[status]}</span>)}
      </div>
    </div>
  </section>;
}
