"use client";

import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_DAY_END, CHART_HOUR, chartTimeLabel, intradaySeries, monthSeries, weekSeries } from "@/utils/analytics";
import { dayKey, number } from "@/utils/format";
import { amountWithUnits } from "@/utils/units";

const periods = {
  today: { label: "Hoje", subtitle: "Resultado líquido acumulado hoje", current: "Hoje", previous: "Ontem" },
  week: { label: "7 dias", subtitle: "Resultado líquido acumulado nos últimos 7 dias", current: "Últimos 7 dias", previous: "7 dias anteriores" },
  month: { label: "Mês", subtitle: "Resultado líquido acumulado por dia", current: "Mês atual", previous: "Mês anterior" },
};
const hourTicks = [0, 4, 8, 12, 16, 20].map((hour) => hour * CHART_HOUR).concat(CHART_DAY_END);
const axisLabel = { fill: "var(--muted)", fontSize: 12 };

export function ProfitChart({ bets, days, bankroll }) {
  const [period, setPeriod] = useState("month");
  const [now, setNow] = useState(Date.now);
  const isToday = period === "today";
  const today = dayKey(now);
  const { current, previous, subtitle } = periods[period];

  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);

  const data = useMemo(() => {
    if (period === "today") return intradaySeries(bets, now);
    return period === "week" ? weekSeries(days, today) : monthSeries(days, today);
  }, [period, bets, days, now, today]);

  const xAxis = isToday
    ? { dataKey: "time", type: "number", domain: [0, CHART_DAY_END], ticks: hourTicks, tickFormatter: chartTimeLabel }
    : { dataKey: "day", ticks: period === "month" ? ["01", "05", "10", "15", "20", "25", data.at(-1).day] : undefined };
  const formatTooltipLabel = (value) => isToday ? chartTimeLabel(value) : period === "month" ? "Dia " + value : value;

  return <section className="panel chart-panel" aria-labelledby="profit-chart">
    <div className="panel-head flex-wrap">
      <div><h2 id="profit-chart">Evolução do lucro</h2><p>{subtitle}</p></div>
      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-3 max-sm:ml-0 max-sm:justify-start">
        <div className="legend max-sm:justify-start"><span><i /> {current}</span><span><i /> {previous}</span></div>
        <div className="inline-flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Período da evolução do lucro">
          {Object.entries(periods).map(([value, { label }]) => <button key={value} type="button" aria-pressed={period === value}
            className="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm dark:text-slate-300 dark:hover:text-white dark:aria-pressed:bg-slate-900 dark:aria-pressed:text-emerald-400"
            onClick={() => { setNow(Date.now()); setPeriod(value); }}>{label}</button>)}
        </div>
      </div>
    </div>
    <div className="chart" aria-label={"Gráfico de lucro acumulado: " + current + " e " + previous}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 550, height: 245 }}>
        <LineChart key={period} data={data} margin={{ top: 14, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 5" />
          <XAxis {...xAxis} axisLine={false} tickLine={false} tick={axisLabel} tickMargin={10}
            interval={period === "week" ? 0 : "preserveStartEnd"} minTickGap={16} />
          <YAxis axisLine={false} tickLine={false} width={55} domain={([min, max]) => min === max ? [-1, 1] : [Math.min(0, min), Math.max(0, max)]}
            tick={axisLabel} tickFormatter={(value) => Math.abs(value) < 1000 ? number(value) : number(value / 1000, 1) + "k"} />
          <Tooltip labelFormatter={formatTooltipLabel} filterNull={false} itemSorter={(item) => item.dataKey === "current" ? 0 : 1}
            formatter={(value) => amountWithUnits(value, bankroll, { showSign: true })}
            contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}
            itemStyle={{ color: "var(--ink)" }} />
          <Line name={previous} dataKey="previous" type={isToday ? "stepAfter" : "linear"} stroke="var(--chart-secondary)"
            strokeWidth={2} strokeDasharray="5 5" dot={false} isAnimationActive={false} />
          <Line name={current} dataKey="current" type={isToday ? "stepAfter" : "linear"} stroke="var(--green)"
            strokeWidth={3} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  </section>;
}
