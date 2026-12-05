"use client";

import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase/client";
import { Modal, Select } from "@/components/ui/Controls";
import { money } from "@/utils/format";
import { amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";

const limit = "999999999999.99";
const missingSchema = (failure) => failure.code === "PGRST202";

function BankEditor({ bank, close, onSaved }) {
  const [unit, setUnit] = useState(bank?.unit_type ?? "percentage");
  const [unitAmount, setUnitAmount] = useState(bank?.unit_value ?? 2);
  const [currency, setCurrency] = useState(bank?.currency ?? "BRL");
  const [opening, setOpening] = useState(String(bank?.initial_balance ?? 0));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const projected = Number(bank?.current_balance ?? 0) + Number(opening) - Number(bank?.initial_balance ?? 0);

  const previewBank = { initial_balance: Number(opening), currency, unit_type: unit, unit_value: unitAmount };
  const previewUnit = getUnitValue(previewBank);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    if (!name) { setError("Informe o nome da banca."); return; }
    setBusy(true);
    setError("");

    try {
      const desired = form.get("target");
      const { data, error: failure } = await browserClient().rpc("save_bankroll", {
        bank_id: bank?.id ?? null, bank_name: name, opening: Number(opening), new_currency: currency,
        unit_kind: unit, unit_amount: Number(form.get("unit_value")),
        target_balance: desired === "" ? null : Number(desired),
      });
      if (failure) throw failure;
      await onSaved(data, Boolean(bank));
    } catch (failure) {
      setError(missingSchema(failure) ? "Atualize o banco com supabase/schema.sql para gerenciar bancas." :
        "Não foi possível salvar a banca. Confira os valores e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={bank ? "Editar banca" : "Nova banca"} onClose={() => !busy && close()}>
    <form className="modal-body form-stack" onSubmit={submit}>
      <label>Nome da banca<input name="name" defaultValue={bank?.name} placeholder="Ex. Banca principal" required maxLength={120} /></label>
      <div className="form-grid">
        <label>Saldo inicial<input type="number" min="0" max={limit} step="0.01" required value={opening} onChange={(event) => setOpening(event.target.value)} /></label>
        <label>Moeda<Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
          {[...new Set(["BRL", "USD", "EUR", bank?.currency].filter(Boolean))].map((code) => <option key={code}>{code}</option>)}
        </Select></label>
        <label>Tipo de unidade<Select value={unit} onChange={(event) => setUnit(event.target.value)}>
          <option value="percentage">Percentual da banca</option><option value="fixed">Valor fixo</option>
        </Select></label>
        <label>{unit === "percentage" ? "Percentual por unidade" : "Valor por unidade"}<input name="unit_value" type="number" min="0.01"
          max={unit === "percentage" ? 100 : limit} step="0.01" required value={unitAmount} onChange={(event) => setUnitAmount(event.target.value)} /></label>
      </div>
      <section className="editor-totals bank-unit-preview" aria-label="Prévia da unidade" aria-live="polite">
        <div>Valor de 1 Unidade<strong>{previewUnit === null ? "—" : money(previewUnit, currency)}</strong></div>
        <div>Banca Inicial<strong>{formatUnits(opening, previewUnit)}</strong></div>
        {previewUnit === null && unit === "percentage" && <small>O percentual é calculado sobre o saldo inicial positivo.</small>}
      </section>
      <label>Saldo disponível desejado<input name="target" type="number" min={"-" + limit} max={limit} step="0.01" />
        <small>Deixe em branco para manter o cálculo automático. Saldo previsto {amountWithUnits(projected, previewBank)}.</small></label>
      {bank && currency !== bank.currency && <p className="notice">
        Os valores serão mantidos na nova moeda, sem conversão. Vínculos com casas de outra moeda serão removidos e os saldos dessas casas serão ajustados.
      </p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="modal-actions"><button className="button" type="button" onClick={close} disabled={busy}>Cancelar</button>
        <button className="button primary" disabled={busy}>{busy ? "Salvando…" : "Salvar banca"}</button></div>
    </form>
  </Modal>;
}

function DeleteBankroll({ bank, close, onDeleted }) {
  const [count, setCount] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadCount() {
      const { count: total, error: failure } = await browserClient().from("bets")
        .select("id", { count: "exact", head: true }).eq("bankroll_id", bank.id);
      if (!active) return;
      if (failure) setError("Não foi possível contar as apostas vinculadas.");
      else setCount(total ?? 0);
    }
    void loadCount();
    return () => { active = false; };
  }, [bank.id, revision]);

  async function remove() {
    if (busy || count === null) return;
    setBusy(true);
    setError("");
    try {
      const { error: failure } = await browserClient().rpc("delete_bankroll", { bank_id: bank.id, expected_count: count });
      if (failure) throw failure;
      await onDeleted(bank.id);
    } catch (failure) {
      if (failure.message === "BANKROLL_COUNT_CHANGED") {
        setError("A quantidade de apostas mudou. Confira a nova contagem antes de confirmar.");
        setCount(null);
        setRevision((version) => version + 1);
      } else {
        setError(missingSchema(failure) ? "Atualize o banco com supabase/schema.sql para apagar bancas." :
          "Não foi possível apagar a banca. Tente novamente.");
      }
    } finally {
      setBusy(false);
    }
  }

  return <Modal title="Apagar banca" onClose={() => !busy && close()}>
    <div className="modal-body form-stack">
      <p>Apagar <strong>{bank.name}</strong>?</p>
      {count === null ? <p role="status">Consultando apostas vinculadas…</p> :
        <p>{count === 1 ? "1 aposta vinculada será apagada" : count + " apostas vinculadas serão apagadas"} junto com a banca. A exclusão é permanente.</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="button" type="button" onClick={close} disabled={busy}>Cancelar</button>
        <button className="button danger" type="button" onClick={remove} disabled={busy || count === null}>{busy ? "Apagando…" : "Apagar banca"}</button>
      </div>
    </div>
  </Modal>;
}

export function BankrollDialog({ dialog, close, onSaved, onDeleted }) {
  return dialog.mode === "delete"
    ? <DeleteBankroll bank={dialog.bank} close={close} onDeleted={onDeleted} />
    : <BankEditor bank={dialog.bank} close={close} onSaved={onSaved} />;
}
