"use client";

import { useCallback, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useSettlement } from "@/hooks/useSettlement";
import { LoaderCircle } from "lucide-react";
import { BankrollContext, useBankrollState } from "@/hooks/useBankroll";
import { usePasteBilhete } from "@/hooks/usePasteBilhete";
import { BetEditor } from "@/components/bets/BetEditor";
import { DeleteBetDialog } from "@/components/bets/DeleteBetDialog";
import { Sidebar } from "./Sidebar";
import { Navbar } from "./Navbar";
import { BankrollDialog } from "./BankrollDialog";

export function AppShell({ email, userId, children }) {
  const state = useBankrollState();
  const path = usePathname();
  const showTicketActions = path === "/dashboard" || path === "/history";
  const settlement = useSettlement({
    userId, enabled: showTicketActions, refresh: state.refresh,
  });
  const [editor, setEditor] = useState(null);
  const [bankDialog, setBankDialog] = useState(null);
  const [deleteTicket, setDeleteTicket] = useState(null);
  const fileInput = useRef(null);
  const received = useCallback((ticket) => setEditor({ mode: "print", ticket }), []);
  const { reading, printError, printQuota, importImage, clearPrintError } = usePasteBilhete(
    received, Boolean(state.bankroll) && !editor && !bankDialog, showTicketActions,
  );
  const openNew = () => setEditor({ mode: "new" });
  const openEdit = (ticket) => setEditor({ mode: "edit", ticket });

  function openBank(mode, bank = undefined) {
    setBankDialog({ mode, bank });
  }

  async function onBankSaved(id, editing) {
    if (!editing) state.selectBankroll(id);
    await state.refresh();
    setBankDialog(null);
  }

  async function onBankDeleted(id) {
    const latest = await state.refresh();
    const remaining = latest?.bankrolls ?? state.bankrolls.filter((bank) => bank.id !== id);
    if (state.bankroll?.id === id || !remaining.length) state.selectBankroll(remaining[0]?.id ?? "");
    setBankDialog(remaining.length ? null : { mode: "new" });
  }

  async function onBetDeleted(id) {
    await state.deleteBet(id);
    setEditor((current) => current?.ticket?.id === id ? null : current);
    setDeleteTicket(null);
  }

  return <BankrollContext.Provider value={{
    ...state, ...settlement, email, openNew, openEdit, openBank, openDelete: setDeleteTicket, reading, printQuota, openPrint: () => fileInput.current?.click(),
  }}>
    <div className="app-shell">
      <a href="#conteudo" className="skip">Pular para o conteúdo</a>
      <Sidebar email={email} />
      <div className="app-main">
        <Navbar />
        <main id="conteudo" className="main-content">
          {state.loadError && <div className="notice error" role="alert">{state.loadError} <button type="button" className="text-button" onClick={state.refresh}>Tentar novamente</button></div>}
          {reading && <div className="notice loading" role="status"><LoaderCircle className="spin" size={18} /> Lendo bilhete…</div>}
          {printError && <div className="notice error" role="alert">{printError} <button type="button" className="text-button" onClick={clearPrintError}>Fechar</button></div>}
          {children}
        </main>
      </div>
      <input className="sr-only" tabIndex={-1} aria-label="Arquivo do print" ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const image = event.target.files?.[0];
          event.target.value = "";
          importImage(image);
        }} />
      {bankDialog && <BankrollDialog dialog={bankDialog} close={() => setBankDialog(null)} onSaved={onBankSaved} onDeleted={onBankDeleted} />}
      {editor && <BetEditor mode={editor.mode} ticket={editor.ticket} onClose={() => setEditor(null)} onDelete={setDeleteTicket} />}
      {deleteTicket && <DeleteBetDialog ticket={deleteTicket} onClose={() => setDeleteTicket(null)} onDelete={onBetDeleted} />}
    </div>
  </BankrollContext.Provider>;
}
