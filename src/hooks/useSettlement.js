"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const intervalMs = 5 * 60 * 1000;

export function useSettlement({ enabled, userId, refresh }) {
  const [settling, setSettling] = useState(false);
  const running = useRef(false);
  const lastRun = useRef(0);
  const storageKey = "rodasflow:resultados:" + userId;

  const runSettlement = useCallback(async ({ manual = false } = {}) => {
    if (running.current) return null;
    let last = lastRun.current;
    try { last = Math.max(last, Number(localStorage.getItem(storageKey)) || 0); } catch {}
    if (!manual && Date.now() - last < intervalMs) return null;

    running.current = true;
    lastRun.current = Date.now();
    try { localStorage.setItem(storageKey, String(lastRun.current)); } catch {}
    setSettling(true);
    try {
      const response = await fetch("/api/settle-bets", { method: "POST", cache: "no-store" });
      const summary = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(summary.error || "Não foi possível verificar os resultados agora.");
      await refresh();
      return summary;
    } catch (error) {
      if (manual) return { error: error instanceof TypeError ? "Falha de conexão ao verificar os resultados." : error.message };
      return null;
    } finally {
      running.current = false;
      setSettling(false);
    }
  }, [refresh, storageKey]);

  useEffect(() => {
    if (!enabled) return;
    function check() { void runSettlement(); }
    function recheckVisible() { if (!document.hidden) check(); }
    check();
    const timer = window.setInterval(check, intervalMs);
    document.addEventListener("visibilitychange", recheckVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", recheckVisible);
    };
  }, [enabled, runSettlement]);

  return { settling, runSettlement };
}
