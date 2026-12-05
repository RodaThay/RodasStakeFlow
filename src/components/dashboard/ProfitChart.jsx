"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { number } from "@/utils/format";
import { amountWithUnits } from "@/utils/units";

export function ProfitChart({ data, bankroll }) {
  return <section className="panel chart-panel" aria-labelledby="profit-chart">
    <div className="panel-head">
      <div><h2 id="profit-chart">Evolução do lucro</h2><p>Resultado líquido acumulado por dia</p></div>
      <div className="legend"><span><i /> Mês atual</span><span><i /> Mês anterior</span></div>
    </div>
    <div className="chart" aria-label="Gráfico de linhas do lucro acumulado nos dois meses">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 550, height: 245 }}>
        <LineChart data={data} margin={{ top: 14, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 5" />
          <XAxis dataKey="day" axisLine={false} tickLine={false} ticks={["01", "05", "10", "15", "20", "25", "30"]}
            tick={{ fill: "var(--muted)", fontSize: 12 }} tickMargin={10} />
          <YAxis axisLine={false} tickLine={false} width={55} domain={([min, max]) => min === max ? [-1, 1] : [Math.min(0, min), Math.max(0, max)]}
            tick={{ fill: "var(--muted)", fontSize: 12 }} tickFormatter={(value) => Math.abs(value) < 1000 ? number(value) : number(value / 1000, 1) + "k"} />
          <Tooltip labelFormatter={(value) => "Dia " + value} formatter={(value) => amountWithUnits(value, bankroll, { showSign: true })}
            contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--ink)" }} />
          <Line name="Mês anterior" dataKey="previous" type="linear" stroke="var(--chart-secondary)" strokeWidth={2} strokeDasharray="5 5" dot={false} />
          <Line name="Mês atual" dataKey="current" type="linear" stroke="var(--green)" strokeWidth={3} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  </section>;
}
