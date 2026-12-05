import { Percent, Target, Ticket, TrendingUp } from "lucide-react";
import { PERIODS, periodPerformance, previousPeriodRange } from "@/utils/analytics";
import { roundMoney } from "@/utils/bets";
import { number, sign } from "@/utils/format";
import { amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";
import { TrendBadge } from "./TrendBadge";

function formattedNumber(value, digits, showSign = false, suffix = "") {
  if (value == null) return "—";
  const factor = 10 ** digits;
  const rounded = Math.round(Math.abs(value) * factor) / factor * (value < 0 ? -1 : 1);
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
    signDisplay: showSign ? "exceptZero" : "auto",
  }).format(rounded === 0 ? 0 : rounded) + suffix;
}

function difference(current, previous, key) {
  if (current[key] == null || previous?.[key] == null) return null;
  return roundMoney(current[key] - previous[key]);
}

function ComparisonCard({ icon: Icon, label, value, note, direction, comparison, general, tone }) {
  return <article className="metric period-metric">
    <div className="metric-top"><span>{label}</span><i><Icon size={17} strokeWidth={1.8} /></i></div>
    <div className="period-metric-value"><strong className={tone}>{value}</strong>{note && <small>{note}</small>}</div>
    <div className="period-metric-footer">
      {direction == null ? <small>— vs anterior</small> : <TrendBadge direction={direction}>{comparison} vs anterior</TrendBadge>}
      <small>Geral: <span>{general}</span></small>
    </div>
  </article>;
}

export function PeriodMetrics({ bets, bankroll, period, dates }) {
  const previousDates = previousPeriodRange(period, dates);
  const current = periodPerformance(bets, dates);
  const previous = previousDates && periodPerformance(bets, previousDates);
  const general = periodPerformance(bets, ["", ""]);
  const profitChange = difference(current, previous, "profit");
  const roiChange = difference(current, previous, "roi");
  const winRateChange = difference(current, previous, "winRate");
  const countChange = difference(current, previous, "total");
  const unitValue = getUnitValue(bankroll);
  const monetary = (value) => amountWithUnits(value, bankroll, { showSign: true });
  const scope = PERIODS[period];

  return <section className="metrics-grid period-metrics" aria-label="Comparativo de desempenho">
    <ComparisonCard icon={TrendingUp} label={period === "month" ? "Lucro mensal" : "Lucro (" + scope + ")"}
      value={monetary(current.profit)} tone={sign(current.profit)} direction={profitChange}
      comparison={unitValue ? formatUnits(profitChange, unitValue, true) : monetary(profitChange)} general={monetary(general.profit)} />
    <ComparisonCard icon={Percent} label={"ROI (" + scope + ")"} value={formattedNumber(current.roi, 2, true, "%")}
      tone={sign(current.roi)} direction={roiChange} comparison={formattedNumber(roiChange, 1, true, " p.p.")}
      general={formattedNumber(general.roi, 2, true, "%")} />
    <ComparisonCard icon={Target} label={"Taxa de acerto (" + (period === "month" ? "mês" : scope) + ")"}
      value={formattedNumber(current.winRate, 1, false, "%")} direction={winRateChange}
      comparison={formattedNumber(winRateChange, 1, true, " p.p.")} general={formattedNumber(general.winRate, 1, false, "%")} />
    <ComparisonCard icon={Ticket} label={"Número de apostas (" + (period === "month" ? "mês" : scope) + ")"}
      value={number(current.total)} note={current.averageOdds == null ? null : "(Odd méd. " + formattedNumber(current.averageOdds, 2) + ")"}
      direction={countChange} comparison={(countChange > 0 ? "+" : "") + number(countChange) + " apostas"} general={number(general.total)} />
  </section>;
}
