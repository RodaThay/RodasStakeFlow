"use client";

import { useState } from "react";
import { Pencil, Ticket, Trash2 } from "lucide-react";
import { browserClient } from "@/lib/supabase/client";
import { Empty, Modal } from "@/components/ui/Controls";
import { explicitReturn, netProfit, SETTLED_STATUSES, STATUSES, sum, ticketReturn } from "@/utils/bets";
import { number } from "@/utils/format";
import { amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";

const moneyLimit = "999999999999.99";

function RiskTicket({ bet, bank, refresh, notify }) {
  const [mode, setMode] = useState("");
  const [stake, setStake] = useState(String(bet.stake));
  const [odds, setOdds] = useState(String(bet.odds));
  const [gross, setGross] = useState(() => explicitReturn(bet) ? String(bet.potential_return) : "");
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);
  const potential = ticketReturn(stake, odds, gross);
  const unitValue = getUnitValue(bank);

  async function change(payload, message) {
    if (busy) return;
    setBusy(true);
    notify(null);
    try {
      const table = browserClient().from("bets");
      const action = payload ? table.update(payload) : table.delete();
      const { data, error } = await action.eq("id", bet.id).eq("bankroll_id", bet.bankroll_id)
        .eq("status", "pendente").eq("updated_at", bet.updated_at).select("id").maybeSingle();
      if (error) throw error;
      await refresh();
      notify(data ? { message } : { error: "A aposta mudou em outra sessão. A lista foi atualizada." });
      if (data) setMode("");
    } catch {
      notify({ error: "Não foi possível atualizar a aposta. Tente novamente." });
    } finally {
      setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();
    if (!Number.isFinite(potential) || potential > Number(moneyLimit)) {
      notify({ error: "O retorno calculado excede o valor permitido." });
      return;
    }
    const payload = { stake: Number(stake), odds: Number(odds), potential_return: potential, potential_return_explicit: gross !== "" };
    if (bet.bet_type === "simples" && bet.selections.length === 1 && Number(odds) !== Number(bet.odds)) {
      payload.selections = [{ ...bet.selections[0], odd: Number(odds) }];
    }
    void change(payload, "Valores da aposta atualizados.");
  }

  function settle(status, payout_override = null) {
    void change({ status, payout_override }, "Aposta liquidada como " + STATUSES[status].toLowerCase() + ".");
  }

  function edit() {
    setStake(String(bet.stake));
    setOdds(String(bet.odds));
    setGross(explicitReturn(bet) ? String(bet.potential_return) : "");
    setMode("edit");
  }

  return <article className="panel risk-ticket">
    <div className="section-heading">
      <div><h3>{bet.match_title}</h3><p>{amountWithUnits(bet.stake, bank)} apostados · Odd {number(bet.odds, 4)} · Retorno {amountWithUnits(bet.potential_return, bank)}</p></div>
      {!mode && <div className="bank-actions">
        <button className="button icon-button" type="button" aria-label={"Editar valores de " + bet.match_title} disabled={busy} onClick={edit}><Pencil size={16} /></button>
        <button className="button icon-button danger" type="button" aria-label={"Excluir " + bet.match_title} disabled={busy} onClick={() => setMode("remove")}><Trash2 size={16} /></button>
      </div>}
    </div>
    {!mode && <div className="quick-settle" aria-label={"Liquidar " + bet.match_title}>
      {SETTLED_STATUSES.map((status) => {
        const profit = netProfit({ ...bet, status, payout_override: null });
        return <button key={status} type="button" className={"button status-" + status} disabled={busy}
          title={profit == null ? undefined : "Lucro líquido " + amountWithUnits(profit, bank, { showSign: true })}
          onClick={() => {
            if (status === "cashout") { setReceived(""); setMode("cashout"); }
            else settle(status);
          }}>{STATUSES[status]}</button>;
      })}
    </div>}
    {mode === "edit" && <form onSubmit={save} className="form-stack">
      <div className="risk-fields">
        <label>Valor apostado<input type="number" min="0.01" max={moneyLimit} step="0.01" value={stake} required onChange={(event) => setStake(event.target.value)} />{unitValue && Number(stake) > 0 && <small>Equivale a {formatUnits(stake, unitValue)}</small>}</label>
        <label>Odd total<input type="number" min="1" max="99999999.9999" step="0.0001" value={odds} required onChange={(event) => setOdds(event.target.value)} /></label>
        <label>Retorno potencial<input type="number" min="0" max={moneyLimit} step="0.01" value={gross}
          placeholder={String(potential)} onChange={(event) => setGross(event.target.value)} /><small>Em branco, usa valor apostado × odd.</small></label>
      </div>
      <div className="modal-actions"><button type="button" className="button" disabled={busy} onClick={() => setMode("")}>Cancelar</button>
        <button className="button primary" disabled={busy}>Salvar valores</button></div>
    </form>}
    {mode === "cashout" && <form className="form-stack" onSubmit={(event) => { event.preventDefault(); settle("cashout", Number(received)); }}>
      <label>Valor recebido no cash out<input type="number" min="0" max={moneyLimit} step="0.01" required value={received} onChange={(event) => setReceived(event.target.value)} />
        {received !== "" && <small>Lucro líquido {amountWithUnits(netProfit({ ...bet, status: "cashout", payout_override: received }), bank, { showSign: true })}.</small>}</label>
      <div className="modal-actions"><button className="button" type="button" disabled={busy} onClick={() => setMode("")}>Cancelar</button>
        <button className="button status-cashout" disabled={busy}>Registrar cash out</button></div>
    </form>}
    {mode === "remove" && <div className="form-stack">
      <p>Excluir esta aposta e devolver {amountWithUnits(bet.stake, bank)} ao saldo disponível?</p>
      <div className="modal-actions"><button className="button" type="button" disabled={busy} onClick={() => setMode("")}>Cancelar</button>
        <button className="button danger" type="button" disabled={busy} onClick={() => change(null, "Aposta excluída.")}>Excluir aposta</button></div>
    </div>}
  </article>;
}

export function RiskDialog({ bank, pending, refresh, onClose }) {
  const [notice, notify] = useState(null);

  return <Modal title={"Apostas em risco · " + bank.name} wide onClose={onClose}>
    <div className="modal-body form-stack">
      <div className="editor-totals">
        <div>Saldo em risco<strong>{amountWithUnits(sum(pending, "stake"), bank, { unitsFirst: true })}</strong></div>
        <div>Retorno potencial em aberto<strong>{amountWithUnits(sum(pending, "potential_return"), bank)}</strong></div>
      </div>
      {notice && <p className={"notice" + (notice.error ? " error" : "")} role={notice.error ? "alert" : "status"}>{notice.error ?? notice.message}</p>}
      {pending.length ? <div className="risk-list">{pending.map((bet) =>
        <RiskTicket key={bet.id + ":" + bet.updated_at} bet={bet} bank={bank} refresh={refresh} notify={notify} />)}</div> :
        <Empty icon={Ticket} title="Nenhuma aposta em aberto" />}
    </div>
  </Modal>;
}
