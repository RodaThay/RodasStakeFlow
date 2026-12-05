import { Wallet } from "lucide-react";
import { roundMoney } from "@/utils/bets";
import { money, number } from "@/utils/format";
import { amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";
import { TrendBadge } from "./TrendBadge";

export function BalanceCard({ bankroll }) {
  const initial = Number(bankroll.initial_balance);
  const change = roundMoney(Number(bankroll.current_balance) - initial);
  const growth = initial > 0 ? 100 * change / initial : null;
  const unitValue = getUnitValue(bankroll);
  const unitBasis = bankroll.unit_type === "fixed" ? "Valor Fixo" : number(bankroll.unit_value) + "% Porcentagem da Banca";

  return <section className="panel balance-hero" aria-labelledby="current-balance">
    <div className="balance-heading">
      <h2 id="current-balance">Saldo Atual</h2>
      <span aria-hidden="true"><Wallet size={20} strokeWidth={1.8} /></span>
    </div>
    <div className="balance-main">
      <strong>{money(bankroll.current_balance, bankroll.currency)}</strong>
      {unitValue && <span>({formatUnits(bankroll.current_balance, unitValue)})</span>}
    </div>
    <p className="balance-initial">Saldo Inicial: {amountWithUnits(initial, bankroll)}</p>
    <div className="balance-change">
      <TrendBadge direction={change} balance>
        {amountWithUnits(change, bankroll, { showSign: true })}
        {growth !== null && " (" + (growth > 0 ? "+" : "") + number(growth, 1) + "%)"}
      </TrendBadge>
    </div>
    <div className="balance-unit">
      <small>Valor Atual da Unidade</small>
      {unitValue ? <p><strong>{money(unitValue, bankroll.currency)}</strong> <span>({unitBasis})</span></p> :
        <p><strong>—</strong> <span>Informe um saldo inicial positivo.</span></p>}
    </div>
  </section>;
}
