"use client";

import { useState } from "react";
import { Activity, Banknote, Building2, ChartNoAxesCombined, ChevronRight, CircleDot, Coins, ShieldAlert, Trophy, UserRound, Wallet } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";
import { Empty, PageTitle } from "@/components/ui/Controls";
import { TicketActions } from "@/components/layout/PageActions";
import { groups, settledDays, summarize } from "@/utils/analytics";
import { sum } from "@/utils/bets";
import { dayKey, number, sign } from "@/utils/format";
import { amountWithUnits } from "@/utils/units";
import { BalanceCard } from "./BalanceCard";
import { PeriodMetrics } from "./PeriodMetrics";
import { ProfitChart } from "./ProfitChart";
import { Calendar } from "./Calendar";
import { RiskDialog } from "./RiskDialog";

function Metric({ icon: Icon, label, value, detail }) {
  return <article className="metric">
    <div className="metric-top"><span>{label}</span><i><Icon size={17} strokeWidth={1.8} /></i></div>
    <strong>{value}</strong>
    <small>{detail}</small>
  </article>;
}

function Breakdown({ title, icon: Icon, rows, bankroll }) {
  return <section className="panel breakdown">
    <div className="panel-head"><h2><Icon size={18} /> {title}</h2></div>
    {rows.length ? <div className="table-scroll"><table><thead><tr><th>Nome</th><th>Apostas</th><th>ROI</th><th>Lucro</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.name}>
        <td>{row.name}</td><td>{row.total}</td><td>{row.roi == null ? "—" : number(row.roi) + "%"}</td>
        <td className={sign(row.profit)}>{amountWithUnits(row.profit, bankroll, { showSign: true })}</td>
      </tr>)}</tbody>
    </table></div> : <p className="breakdown-empty">Sem apostas no período.</p>}
  </section>;
}

export function Dashboard() {
  const { bankroll, bets, filtered, bookmakers, loading, loadError, period, dates, refresh, openBank } = useBankroll();
  const [riskBank, setRiskBank] = useState(null);
  const today = dayKey();
  const days = settledDays(bets);
  const monthForCalendar = (dates[1] || today).slice(0, 7);
  const metrics = summarize(filtered);
  const noGrossLosses = metrics.profitFactor === Infinity;
  const pending = bets.filter((bet) => bet.status === "pendente");
  const monetary = (value, options) => amountWithUnits(value, bankroll, options);
  const numeric = (value) => value == null ? "—" : number(value);
  const sportMarket = groups(filtered, (bet) => bet.selections.map((selection) =>
    (bet.sport || "Esporte não informado") + " · " + (selection.mercado || "Mercado não informado")));

  return <>
    <PageTitle title="Visão geral" description="Acompanhe o desempenho da sua banca."><TicketActions /></PageTitle>
    {loading ? <div className="panel"><Empty title="Carregando sua banca…" /></div> : <>
      {!bankroll && !loadError && <section className="panel onboarding">
        <span className="empty-icon"><Wallet size={22} /></span>
        <div><h2>Configure sua primeira banca</h2><p>Defina o saldo inicial e o valor de uma unidade para começar.</p></div>
        <button className="button primary" type="button" onClick={() => openBank("new")}>Criar banca</button>
      </section>}
      {bankroll && <>
        <BalanceCard bankroll={bankroll} />
        <PeriodMetrics bets={bets} bankroll={bankroll} period={period} dates={dates} />
      </>}

      {bankroll && riskBank === bankroll.id && <RiskDialog bank={bankroll} pending={pending} refresh={refresh} onClose={() => setRiskBank(null)} />}
      <div className="mt-4 grid min-w-0 gap-3.5">
        <ProfitChart bets={bets} days={days} bankroll={bankroll} />
        <Calendar key={monthForCalendar} initialMonth={monthForCalendar} days={days} pending={pending} bankroll={bankroll} />
      </div>

      <div className="section-heading dashboard-heading"><h2>Métricas do período</h2></div>
      <div className="metrics-grid extra-metrics">
        <button type="button" className="metric risk-metric arrow-button" aria-haspopup="dialog" disabled={!bankroll}
          onClick={() => setRiskBank(bankroll.id)}>
          <span className="metric-top"><span>Saldo em risco</span><i><ShieldAlert size={17} strokeWidth={1.8} /></i></span>
          <strong>{monetary(sum(pending, "stake"), { unitsFirst: true })}</strong>
          <small>{monetary(sum(pending, "potential_return"))} de retorno em aberto</small>
          <span className="risk-link">Gerenciar apostas em aberto <ChevronRight className="chevron-motion arrow-right" size={15} /></span>
        </button>
        <Metric icon={CircleDot} label="Stake média" value={monetary(metrics.averageStake, { unitsFirst: true })} detail="Por aposta registrada" />
        <Metric icon={Banknote} label="Volume total apostado" value={monetary(metrics.volume, { unitsFirst: true })} detail="Soma das stakes do período" />
        <Metric icon={Activity} label="Fator de lucro"
          value={metrics.profitFactor == null || noGrossLosses ? "—" : metrics.profitFactor.toFixed(2)}
          detail={noGrossLosses ? "Sem perdas no período" : "Ganhos brutos / perdas brutas"} />
        <Metric icon={Coins} label="Lucro médio por aposta" value={monetary(metrics.averageProfit, { showSign: true })} detail="Por aposta liquidada" />
        <Metric icon={Trophy} label="Maior odd batida" value={numeric(metrics.bestOdds)} detail="Entre os bilhetes vencedores" />
      </div>

      <div className="section-heading dashboard-heading"><h2>Desempenho por categoria</h2></div>
      <div className="breakdown-grid">
        <Breakdown title="Casas de apostas" icon={Building2} bankroll={bankroll}
          rows={groups(filtered, (bet) => [bookmakers.find((house) => house.id === bet.bookmaker_id)?.name || bet.bookmaker_raw || "Sem casa"])} />
        <Breakdown title="Esporte e mercado" icon={ChartNoAxesCombined} bankroll={bankroll} rows={sportMarket} />
        <Breakdown title="Tipsters" icon={UserRound} bankroll={bankroll} rows={groups(filtered, (bet) => [bet.tipster || "Sem tipster"])} />
      </div>
    </>}
  </>;
}
