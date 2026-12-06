"use client";

import { useRef, useState } from "react";
import { browserClient } from "@/lib/supabase/client";
import { STATUSES } from "@/utils/bets";

export function useBetStatus(bet, refresh, notify) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cashOutBet, setCashOutBet] = useState(null);

  function reportError(message) {
    setError(message);
    notify?.({ error: message });
  }

  async function save(ticket, status, value = null) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError("");
    notify?.(null);
    try {
      const { data, error: failure } = await browserClient().from("bets")
        .update({ status, payout_override: value })
        .eq("id", ticket.id).eq("bankroll_id", ticket.bankroll_id)
        .eq("status", ticket.status).eq("updated_at", ticket.updated_at).select("id").maybeSingle();
      if (failure) throw failure;
      await refresh();
      if (!data) {
        reportError("O bilhete foi alterado em outra sessão. Confira o status atualizado.");
        return false;
      }
      notify?.({ message: "Status atualizado para " + STATUSES[status] + "." });
      return true;
    } catch {
      reportError("Não foi possível atualizar o status. Tente novamente.");
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function choose(status) {
    if (inFlight.current) return;
    if (status === "cashout") {
      setError("");
      notify?.(null);
      setCashOutBet(bet);
    } else if (status !== bet.status) {
      void save(bet, status);
    }
  }

  function closeCashOut() {
    if (inFlight.current) return;
    setCashOutBet(null);
    setError("");
  }

  async function confirmCashOut(value) {
    if (cashOutBet && await save(cashOutBet, "cashout", value)) setCashOutBet(null);
  }

  return { busy, error, cashOutBet, choose, closeCashOut, confirmCashOut };
}
