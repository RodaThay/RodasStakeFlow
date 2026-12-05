"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { browserClient } from "@/lib/supabase/client";
import { inRange, periodRange } from "@/utils/analytics";
import { roundMoney } from "@/utils/bets";
import { dayKey } from "@/utils/format";

export const BankrollContext = createContext(null);
export function useBankroll() { return useContext(BankrollContext); }

async function list(table, orderColumn, ascending) {
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await browserClient().from(table).select("*")
      .order(orderColumn, { ascending }).order("id", { ascending }).range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

export function useBankrollState() {
  const [data, setData] = useState({ bankrolls: [], bookmakers: [], bets: [] });
  const [selected, setSelected] = useState("");
  const [period, setPeriod] = useState("month");
  const [start, setStart] = useState(() => dayKey().slice(0, 7) + "-01");
  const [end, setEnd] = useState(() => dayKey());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const newest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++newest.current;
    try {
      const [bankrolls, bookmakers, bets] = await Promise.all([
        list("bankrolls", "created_at", true), list("bookmakers", "created_at", true), list("bets", "created_at", false),
      ]);
      const latest = { bankrolls, bookmakers, bets };
      if (request === newest.current) {
        setData(latest);
        setLoadError("");
      }
      return latest;
    } catch (error) {
      if (request === newest.current) setLoadError(error.code === "PGRST205"
        ? "O banco ainda precisa do schema do RodasFlow."
        : "Não foi possível carregar os dados da sua conta.");
      return null;
    } finally {
      if (request === newest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    try { setSelected(localStorage.getItem("stakeflow-bankroll") ?? ""); } catch {}
    refresh();
    return () => { newest.current++; };
  }, [refresh]);

  function selectBankroll(id) {
    setSelected(id);
    try { localStorage.setItem("stakeflow-bankroll", id); } catch {}
  }

  async function deleteBet(id) {
    const { error } = await browserClient().from("bets").delete().eq("id", id);
    if (error) throw error;

    setData((previous) => {
      const deleted = previous.bets.find((bet) => bet.id === id);
      if (!deleted) return previous;
      const contribution = deleted.status === "pendente" ? -Number(deleted.stake) : Number(deleted.net_profit);
      return {
        bets: previous.bets.filter((bet) => bet.id !== id),
        bankrolls: previous.bankrolls.map((bank) => bank.id === deleted.bankroll_id
          ? { ...bank, current_balance: roundMoney(Number(bank.current_balance) - contribution) } : bank),
        bookmakers: previous.bookmakers.map((house) => house.id === deleted.bookmaker_id
          ? { ...house, balance: roundMoney(Number(house.balance) - contribution) } : house),
      };
    });
    void refresh();
  }

  const bankroll = data.bankrolls.find((row) => row.id === selected) ?? data.bankrolls[0];
  const bets = data.bets.filter((bet) => bet.bankroll_id === bankroll?.id);
  const dates = periodRange(period, start, end);

  return {
    ...data, allBets: data.bets, bets, bankroll, currency: bankroll?.currency ?? "BRL",
    period, setPeriod, start, setStart, end, setEnd, dates,
    filtered: bets.filter((bet) => inRange(bet.created_at, dates)),
    selectBankroll, refresh, deleteBet, loading, loadError,
  };
}
