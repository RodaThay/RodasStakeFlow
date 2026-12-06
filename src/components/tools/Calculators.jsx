"use client";

import { useState } from "react";
import { Calculator, Crosshair } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";
import { PageTitle } from "@/components/ui/Controls";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { expectedValue, kellyFraction } from "@/utils/analytics";
import { number, sign } from "@/utils/format";
import { amountWithUnits } from "@/utils/units";

export function Calculators() {
  const { bankroll } = useBankroll();
  const [odds, setOdds] = useState("");
  const [probability, setProbability] = useState("");
  const [stake, setStake] = useState("");
  const [balance, setBalance] = useState("");
  const [multiplier, setMultiplier] = useState("0.25");
  const valid = Number(odds) > 1 && probability !== "" && Number(probability) >= 0 && Number(probability) <= 100;
  const estimated = Number(probability) / 100;
  const ev = valid ? expectedValue(Number(odds), estimated) : null;
  const kelly = valid ? kellyFraction(Number(odds), estimated) * Number(multiplier) : null;
  const funds = balance === "" ? Math.max(0, Number(bankroll?.current_balance ?? 0)) : Number(balance);
  const amount = Number(stake);
  const percent = (value) => value === null ? "—" : number(value * 100) + "%";

  return <>
    <PageTitle title="Calculadoras" description="Calcule o valor esperado e a fração de Kelly com suas próprias estimativas." />
    <section className="panel tool-inputs">
      <label>Odd decimal<input type="number" min="1.01" step="0.01" placeholder="Ex. 2,10" value={odds} onChange={(event) => setOdds(event.target.value)} /></label>
      <label>Probabilidade estimada (%)<input type="number" min="0" max="100" step="0.01" placeholder="Ex. 52" value={probability} onChange={(event) => setProbability(event.target.value)} /></label>
    </section>
    <div className="tool-grid">
      <section className="panel tool-card">
        <span className="empty-icon"><Calculator size={21} /></span>
        <h2>Valor esperado (+EV)</h2><p>Resultado esperado por unidade apostada.</p>
        <label>Stake para simulação<input type="number" min="0" step="0.01" value={stake} onChange={(event) => setStake(event.target.value)} /></label>
        <dl className="tool-results"><div><dt>Valor esperado</dt><dd className={sign(ev)}>{percent(ev)}</dd></div>
          <div><dt>Probabilidade de equilíbrio</dt><dd>{Number(odds) > 1 ? percent(1 / Number(odds)) : "—"}</dd></div>
          <div><dt>Valor esperado da stake</dt><dd>{ev === null || !stake || amount < 0 ? "—" : amountWithUnits(ev * amount, bankroll, { showSign: true })}</dd></div></dl>
      </section>
      <section className="panel tool-card">
        <span className="empty-icon"><Crosshair size={21} /></span>
        <h2>Critério de Kelly</h2><p>Fração calculada com a odd e a probabilidade informadas.</p>
        <div className="form-grid">
          <label>Saldo de referência<input type="number" min="0" step="0.01" value={balance} placeholder={String(funds)} onChange={(event) => setBalance(event.target.value)} /></label>
          <CustomSelect label="Fração de Kelly" value={multiplier} onValueChange={setMultiplier}
            options={[{ value: "0.25", label: "¼ de Kelly" }, { value: "0.5", label: "½ Kelly" }, { value: "1", label: "Kelly integral" }]} />
        </div>
        <dl className="tool-results"><div><dt>Percentual da banca</dt><dd>{percent(kelly)}</dd></div>
          <div><dt>Valor calculado</dt><dd>{kelly === null || funds < 0 ? "—" : amountWithUnits(kelly * funds, bankroll)}</dd></div></dl>
      </section>
    </div>
  </>;
}
