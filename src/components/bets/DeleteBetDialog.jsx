"use client";

import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Controls";

export function DeleteBetDialog({ ticket, onClose, onDelete }) {
  const deleting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm(event) {
    event.preventDefault();
    if (deleting.current) return;
    deleting.current = true;
    setBusy(true);
    setError("");
    try {
      await onDelete(ticket.id);
    } catch {
      setError("Não foi possível excluir o bilhete. Tente novamente.");
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  }

  return <Modal title="Excluir bilhete" onClose={() => { if (!deleting.current) onClose(); }}>
    <form className="modal-body form-stack" onSubmit={confirm}>
      <p>Excluir <strong>{ticket.match_title}</strong> permanentemente?</p>
      <p>A exclusão recalcula o saldo da banca e, se houver vínculo, o saldo da casa de apostas.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="button" type="button" autoFocus onClick={onClose} disabled={busy}>Cancelar</button>
        <button className="button danger" type="submit" disabled={busy}>
          <Trash2 size={16} /> {busy ? "Excluindo…" : "Excluir bilhete"}
        </button>
      </div>
    </form>
  </Modal>;
}
