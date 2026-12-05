"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Controls";
import { browserClient } from "@/lib/supabase/client";

export function BulkDeleteDialog({ bank, ids, onDelete, onClose }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const count = ids?.length ?? result?.count;

  useEffect(() => {
    if (ids !== null) return;
    let active = true;
    browserClient().from("bets").select("id", { head: true, count: "exact" })
      .eq("bankroll_id", bank.id).then(({ count: total, error: failure }) => {
        if (active) setResult(failure || total == null ? { error: true } : { count: total });
      });
    return () => { active = false; };
  }, [bank.id, ids]);

  async function confirm(event) {
    event.preventDefault();
    if (pending.current || !count) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await onDelete({ bankId: bank.id, operation: "delete", ids, expectedCount: ids === null ? count : null });
      onClose();
    } catch (failure) {
      if (failure.message === "BANKROLL_COUNT_CHANGED") {
        setResult({ error: true });
        setError("A quantidade mudou em outra sessão. Feche e abra a confirmação para conferir a nova contagem.");
      } else if (failure.code === "PGRST202") {
        setError("Aplique supabase/schema.sql para habilitar a exclusão em lote.");
      } else setError("Não foi possível excluir os bilhetes. Tente novamente.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <Modal title={ids === null ? "Deletar Todas" : "Excluir selecionadas"} onClose={() => { if (!pending.current) onClose(); }}>
    <form className="modal-body form-stack" onSubmit={confirm}>
      <p>Banca <strong>{bank.name}</strong></p>
      {count != null ? <p>{count === 1 ? "1 aposta será excluída permanentemente." : count + " apostas serão excluídas permanentemente."}</p>
        : !result && <p role="status">Contando apostas vinculadas…</p>}
      {ids === null && <p>A exclusão inclui todos os status e períodos da banca.</p>}
      <p>Os saldos da banca e das casas vinculadas serão recalculados.</p>
      {(error || result?.error) && <p className="notice error" role="alert">{error || "Não foi possível confirmar quantas apostas serão excluídas."}</p>}
      <div className="modal-actions">
        <button className="button" type="button" autoFocus onClick={onClose} disabled={busy}>Cancelar</button>
        <button className="button danger" type="submit" disabled={busy || !count}><Trash2 size={16} /> {busy ? "Excluindo…" : "Excluir apostas"}</button>
      </div>
    </form>
  </Modal>;
}
