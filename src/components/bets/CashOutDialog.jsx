"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Controls";
import { netProfit, ticketReturn } from "@/utils/bets";
import { sign } from "@/utils/format";
import { amountWithUnits } from "@/utils/units";

const maxCashOut = 999999999999.99;

export function CashOutDialog({ bet, bankroll, busy, error, onClose, onConfirm }) {
  const [amount, setAmount] = useState(() => bet.status === "cashout" ? String(bet.payout_override ?? "") : "");
  const received = Number(amount);
  const valid = amount !== "" && Number.isFinite(received) && received >= 0 && received <= maxCashOut;
  const potential = ticketReturn(bet.stake, bet.odds, bet.potential_return);
  const potentialProfit = potential - Number(bet.stake);
  const realized = valid ? netProfit({ ...bet, status: "cashout", payout_override: received }) : null;
  const monetary = (value, showSign = false) => amountWithUnits(value, bankroll, { showSign });

  function submit(event) {
    event.preventDefault();
    if (valid && !busy) void onConfirm(received);
  }

  return <Modal title="Registrar Cash out" subtitle={bet.match_title} compact onClose={onClose}>
    <form className="modal-body form-stack cashout-form" onSubmit={submit} aria-busy={busy}>
      <label>Valor recebido no cash out
        <input type="number" min="0" max={maxCashOut} step="0.01" inputMode="decimal" autoFocus data-initial-focus required
          value={amount} onChange={(event) => setAmount(event.target.value)} disabled={busy} />
      </label>
      <dl className="cashout-summary" aria-live="polite">
        <div><dt>Retorno se bater</dt><dd>{monetary(potential)}</dd></div>
        <div><dt>Lucro potencial</dt><dd className={sign(potentialProfit)}>{monetary(potentialProfit, true)}</dd></div>
        <div><dt>Lucro líquido</dt><dd className={realized == null ? undefined : realized < 0 ? "negative" : "positive"}>
          {monetary(realized, true)}
        </dd></div>
      </dl>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancelar</button>
        <button className="button primary" disabled={busy || !valid}>{busy ? "Salvando…" : "Confirmar Cash out"}</button>
      </div>
    </form>
  </Modal>;
}
