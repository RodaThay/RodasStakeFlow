"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { daysInMonth, shiftMonth } from "@/utils/analytics";
import { SETTLED_STATUSES, STATUSES } from "@/utils/bets";
import { dayKey, sign } from "@/utils/format";
import { amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";

const labelMonth = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const special = ["meia_ganha", "meia_perdida", "anulada", "cashout"];
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export function Calendar({ days, bankroll, initialMonth }) {
  const [chosenMonth, setMonth] = useState("");
  const [active, setActive] = useState("");
  const month = chosenMonth || initialMonth;
  const first = new Date(month + "-01T00:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const selected = active.startsWith(month) ? days.get(active) : null;
  const today = dayKey();
  const unitValue = getUnitValue(bankroll);

  return <section className="panel calendar-panel" aria-labelledby="calendar-title">
    <div className="panel-head">
      <div><h2 id="calendar-title">Calendário de resultados</h2><p className="month-caption">{labelMonth.format(first)}</p></div>
      <div className="calendar-buttons">
        <button className="button icon-button" type="button" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></button>
        <button className="button icon-button" type="button" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></button>
      </div>
    </div>
    <div className="calendar-grid">
      {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((label) => <span className="weekday" key={label}>{label}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={"pad" + index} />)}
      {Array.from({ length: daysInMonth(month) }, (_, index) => {
        const key = month + "-" + String(index + 1).padStart(2, "0");
        const info = days.get(key);
        const text = info ? amountWithUnits(info.profit, bankroll, { showSign: true }) + ", " + info.green + " greens, " + info.red + " reds" : "sem liquidações";
        const types = special.filter((status) => info?.statuses?.[status]);
        return <button key={key} type="button" className={"calendar-day " + sign(info?.profit)}
          aria-label={key + ", " + text} aria-current={key === today ? "date" : undefined} aria-pressed={active === key}
          title={text} onClick={() => setActive(key)}>
          <span>{index + 1}</span>{info && <><small>{compact.format(info.profit)}</small>{unitValue && <small className="calendar-count">{formatUnits(info.profit, unitValue)}</small>}<small className="calendar-count">{info.green}G · {info.red}R</small>
            {types.length > 0 && <span className="calendar-markers" aria-hidden="true">{types.map((status) =>
              <i key={status} className={"status-" + status} />)}</span>}</>}
        </button>;
      })}
    </div>
    <p className="calendar-foot" aria-live="polite">{active.startsWith(month)
      ? selected ? active.slice(-2) + "/" + month.slice(-2) + " · " + amountWithUnits(selected.profit, bankroll, { showSign: true }) + " · " + selected.green + " G / " + selected.red + " R" : "Sem liquidações neste dia."
      : "Selecione um dia para ver o resultado."}</p>
    {selected && <div className="calendar-statuses" aria-label="Status das apostas do dia">
      {SETTLED_STATUSES.filter((status) => selected.statuses?.[status]).map((status) =>
        <span key={status} className={"badge status-" + status}>{selected.statuses[status]} · {STATUSES[status]}</span>)}
    </div>}
  </section>;
}
