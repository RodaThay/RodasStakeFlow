"use client";

import { Plus, ScanLine } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";

export function TicketActions() {
  const { openNew, openPrint, reading, loading, bankroll, printQuota } = useBankroll();
  return <>
    <span className="print-actions">
      <button type="button" className="button" onClick={openPrint} disabled={!bankroll || reading}>
        <ScanLine size={17} /> Colar / Enviar print
      </button>
      {printQuota && <small className="print-counter" aria-live="polite">{printQuota.used}/{printQuota.limit} prints hoje</small>}
    </span>
    <button type="button" className="button primary" onClick={openNew} disabled={loading || reading}>
      <Plus size={19} /> Nova aposta
    </button>
  </>;
}
