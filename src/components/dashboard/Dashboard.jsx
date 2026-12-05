"use client";

import { useState } from "react";
import { Activity, Banknote, Building2, ChartNoAxesCombined, ChevronRight, CircleDot, Coins, Percent, ShieldAlert, Target, Ticket, TrendingUp, Trophy, UserRound, Wallet } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";
import { Empty, PageTitle } from "@/components/ui/Controls";
import { TicketActions } from "@/components/layout/PageActions";
import { groups, monthSeries, settledDays, shiftMonth, summarize } from "@/utils/analytics";
import { roundMoney, sum } from "@/utils/bets";
import { dayKey, number, sign } from "@/utils/format";
import { amountWithUnits, formatUnits, getUnitValue, unitDescription } from "@/utils/units";
import { ProfitChart } from "./ProfitChart";
import { Calendar } from "./Calendar";
import { RiskDialog } from "./RiskDialog";

function Metric({ icon: Icon, label, value, detail, tone = "", featured = false, children }) {
  return <article className={"metric " + (featured ? "metric-featured" : "")}>
    <div className="metric-top"><span>{label}</span><i><Icon size={17} strokeWidth={1.8} /></i></div>
    <strong className={tone}>{value}</strong>
    {detail && <small>{detail}</small>}
    {children}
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
  const { bankroll, bets, filtered, bookmakers, loading, loadError, dates, refresh, openBank } = useBankroll();
  const [riskBank, setRiskBank] = useState(null);
  const today = dayKey();
  const month = today.slice(0, 7);
  const days = settledDays(bets);
  const chart = monthSeries(days, today);
  const monthForCalendar = (dates[1] || today).slice(0, 7);
  const monthOf = (prefix) => roundMoney([...days].reduce((total, [day, row]) =>
    day.startsWith(prefix) ? total + row.profit : total, 0));
  const monthlyProfit = monthOf(month);
  const deltaProfit = roundMoney(monthlyProfit - monthOf(shiftMonth(month, -1)));
  const generalProfit = sum(bets, "net_profit");

  const metrics = summarize(filtered);
  const pending = bets.filter((bet) => bet.status === "pendente");
  const initial = bankroll ? Number(bankroll.initial_balance) : null;
  const change = bankroll ? roundMoney(Number(bankroll.current_balance) - initial) : null;
  const growth = initial > 0 ? 100 * change / initial : null;
  const unitValue = getUnitValue(bankroll);
  const monetary = (value, options) => amountWithUnits(value, bankroll, options);
  const numeric = (value, suffix = "") => value == null ? "—" : number(value) + suffix;
  const monthlyComparison = unitValue ? formatUnits(deltaProfit, unitValue, true) : monetary(deltaProfit, { showSign: true });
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
      <div className="metrics-grid primary-metrics">
        <Metric icon={Wallet} label="Saldo atual" featured value={monetary(bankroll?.current_balance)}
          detail={bankroll ? "Saldo inicial " + monetary(initial) : "Saldo disponível"}>
          {bankroll && <><div><span className={"badge metric-delta " + sign(change)}>
            {monetary(change, { showSign: true })}
            {growth !== null && " (" + (growth > 0 ? "+" : "") + number(growth, 1) + "%)"}
          </span></div><small>Valor atual da unidade · {unitDescription(bankroll)}</small></>}
        </Metric>
        <Metric icon={TrendingUp} label="Lucro mensal" value={monetary(monthlyProfit, { showSign: true })} tone={sign(monthlyProfit)}
          detail={monthlyComparison + " vs. mês anterior"}>
          <small>Lucro geral · {monetary(generalProfit, { showSign: true, unitsFirst: true })}</small>
        </Metric>
        <Metric icon={Percent} label="ROI" value={numeric(metrics.roi, "%")} tone={sign(metrics.roi)}
          detail="Sobre o volume liquidado no período" />
        <button type="button" className="metric risk-metric" aria-haspopup="dialog" disabled={!bankroll}
          onClick={() => setRiskBank(bankroll.id)}>
          <span className="metric-top"><span>Saldo em risco</span><i><ShieldAlert size={17} strokeWidth={1.8} /></i></span>
          <strong>{monetary(sum(pending, "stake"), { unitsFirst: true })}</strong>
          <small>{monetary(sum(pending, "potential_return"))} de retorno em aberto</small>
          <span className="risk-link">Gerenciar apostas em aberto <ChevronRight size={15} /></span>
        </button>
      </div>

      {bankroll && riskBank === bankroll.id && <RiskDialog bank={bankroll} pending={pending} refresh={refresh} onClose={() => setRiskBank(null)} />}
      <div className="analytics-grid">
        <ProfitChart data={chart} bankroll={bankroll} />
        <Calendar key={monthForCalendar} initialMonth={monthForCalendar} days={days} bankroll={bankroll} />
      </div>

      <div className="section-heading dashboard-heading"><h2>Métricas do período</h2></div>
      <div className="metrics-grid extra-metrics">
        <Metric icon={Target} label="Taxa de acerto" value={numeric(metrics.winRate, "%")}
          detail={metrics.green + " greens · " + metrics.red + " reds · " + metrics.voids + " voids"} />
        <Metric icon={Ticket} label="Total de apostas" value={numeric(metrics.total)} detail={"Odd média " + numeric(metrics.averageOdds)} />
        <Metric icon={CircleDot} label="Stake média" value={monetary(metrics.averageStake, { unitsFirst: true })} detail="Por aposta registrada" />
        <Metric icon={Activity} label="Fator de lucro" value={metrics.profitFactor === Infinity ? "∞" : numeric(metrics.profitFactor)} detail="Ganhos brutos / perdas brutas" />
        <Metric icon={Coins} label="Lucro médio por aposta" value={monetary(metrics.averageProfit, { showSign: true })} detail="Por aposta liquidada" />
        <Metric icon={Trophy} label="Maior odd batida" value={numeric(metrics.bestOdds)} detail="Entre os bilhetes vencedores" />
        <Metric icon={Banknote} label="Volume total apostado" value={monetary(metrics.volume, { unitsFirst: true })} detail="Soma das stakes do período" />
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
