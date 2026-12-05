"use client";

import { Plus, ScanLine } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";

export function TicketActions() {
  const { openNew, openPrint, reading, loading, bankroll } = useBankroll();
  return <>
    <button type="button" className="button" onClick={openPrint} disabled={!bankroll || reading}>
      <ScanLine size={17} /> Colar / Enviar print
    </button>
    <button type="button" className="button primary" onClick={openNew} disabled={loading || reading}>
      <Plus size={19} /> Nova aposta
    </button>
  </>;
}
