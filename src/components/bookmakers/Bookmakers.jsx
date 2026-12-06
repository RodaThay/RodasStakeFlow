"use client";

import { useState } from "react";
import { Building2, Pencil, Plus } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";
import { browserClient } from "@/lib/supabase/client";
import { Empty, Modal, PageTitle } from "@/components/ui/Controls";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { normalize } from "@/utils/format";
import { amountWithUnits } from "@/utils/units";

function HouseEditor({ house, close }) {
  const { refresh, currency } = useBankroll();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    const aliases = new Map();
    for (const label of String(form.get("aliases")).split(/[,\n]/).map((alias) => alias.trim())) {
      const key = normalize(label);
      if (key && !aliases.has(key)) aliases.set(key, label);
    }
    if (!name) { setError("Informe o nome da casa."); return; }
    setBusy(true);
    setError("");
    try {
      const payload = { name, aliases: [...aliases.values()], initial_balance: Number(form.get("initial")), currency: form.get("currency") };
      const table = browserClient().from("bookmakers");
      const { error } = house ? await table.update(payload).eq("id", house.id) : await table.insert(payload);
      if (error) throw error;
      await refresh();
      close();
    } catch (failure) {
      setError(failure.code === "23505" ? "Já existe uma casa com esse nome." :
        failure.code === "23503" ? "A moeda está vinculada a apostas desta casa." : "Não foi possível salvar a casa.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={house ? "Editar casa de apostas" : "Nova casa de apostas"} onClose={() => !busy && close()}>
    <form className="modal-body form-stack" onSubmit={submit}>
      <label>Nome da casa<input name="name" defaultValue={house?.name} placeholder="Ex. Bet365" required maxLength={120} /></label>
      <label>Aliases<textarea name="aliases" defaultValue={house?.aliases.join(", ")} rows="3" maxLength={800} placeholder="Ex. 365, Bet 365, B365" />
        <small>Separe as variações do nome por vírgula ou linha.</small></label>
      <div className="form-grid">
        <label>Saldo inicial<input name="initial" type="number" min="0" max="999999999999.99" step="0.01" required defaultValue={house?.initial_balance ?? 0} /></label>
        <CustomSelect label="Moeda" name="currency" defaultValue={house?.currency ?? currency}
          options={["BRL", "USD", "EUR"].map((code) => ({ value: code, label: code }))} />
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="modal-actions"><button className="button" type="button" onClick={close} disabled={busy}>Cancelar</button><button className="button primary" disabled={busy}>Salvar casa</button></div>
    </form>
  </Modal>;
}

export function Bookmakers() {
  const { bankroll, bookmakers, loading } = useBankroll();
  const [editor, setEditor] = useState(null);
  return <>
    <PageTitle title="Casas de apostas" description="Gerencie saldos e aliases usados na leitura dos bilhetes.">
      <button className="button primary" type="button" onClick={() => setEditor({})}><Plus size={18} /> Nova casa</button>
    </PageTitle>
    {bookmakers.length ? <div className="entity-grid">
      {bookmakers.map((house) => <article className="panel entity" key={house.id}>
        <div className="section-heading"><span className="empty-icon"><Building2 size={20} /></span>
          <button className="button icon-button" type="button" onClick={() => setEditor({ house })} aria-label={"Editar " + house.name}><Pencil size={16} /></button></div>
        <h2>{house.name}</h2><p>Saldo disponível</p><strong>{amountWithUnits(house.balance, bankroll?.currency === house.currency ? bankroll : null, { currency: house.currency })}</strong>
        <div className="tags">{house.aliases.map((alias) => <span className="badge" key={alias}>{alias}</span>)}
          {!house.aliases.length && <small>Sem aliases</small>}</div>
      </article>)}
    </div> : <div className="panel"><Empty icon={Building2} title={loading ? "Carregando casas…" : "Nenhuma casa cadastrada"} /></div>}
    {editor && <HouseEditor house={editor.house} close={() => setEditor(null)} />}
  </>;
}
