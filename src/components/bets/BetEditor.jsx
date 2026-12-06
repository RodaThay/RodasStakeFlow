"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { Modal, Select } from "@/components/ui/Controls";
import { useBankroll } from "@/hooks/useBankroll";
import { browserClient } from "@/lib/supabase/client";
import { blankSelection, explicitReturn, netProfit, STATUSES, ticketReturn } from "@/utils/bets";
import { fromInput, sign, toInput } from "@/utils/format";
import { amountFromUnits, amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";

const stakeUnits = [0.5, 1, 1.5, 2];
const maxStake = 999999999999.99;

function initialValues(ticket, mode, bankroll, bookmakers) {
  const type = ticket?.bet_type ?? "simples";
  const selections = (ticket?.selections ?? []).map((row) => ({
    ...blankSelection, ...row, odd: row.odd ?? "", data_hora: toInput(row.data_hora),
  }));
  while (selections.length < (type === "multipla" ? 2 : 1)) selections.push({ ...blankSelection });
  const matchedHouse = mode !== "print" || bookmakers.some((house) => house.id === ticket?.bookmaker_id && house.currency === bankroll?.currency);
  return {
    match_title: ticket?.match_title ?? "", bankroll_id: ticket?.bankroll_id ?? bankroll?.id ?? "",
    bookmaker_id: matchedHouse ? ticket?.bookmaker_id ?? "" : "", bookmaker_raw: ticket?.bookmaker_raw ?? "",
    sport: ticket?.sport ?? "", competition: ticket?.competition ?? "", tipster: ticket?.tipster ?? "",
    bet_type: type, selections, created_at: toInput(ticket?.created_at ?? Date.now()),
    match_date: toInput(ticket?.match_date), stake: ticket?.stake ?? "", odds: ticket?.odds ?? "",
    potential_return: (mode === "print" ? ticket?.explicit_return : ticket && explicitReturn(ticket) ? ticket.potential_return : null) ?? "",
    status: ticket?.status ?? "pendente", payout_override: ticket?.cashout_value ?? ticket?.payout_override ?? "", notes: ticket?.notes ?? "",
  };
}

export function BetEditor({ mode, ticket, onClose, onDelete }) {
  const { bankroll, bankrolls, bookmakers, refresh } = useBankroll();
  const [draft, setDraft] = useState(() => initialValues(ticket, mode, bankroll, bookmakers));
  const [enteredUnits, setEnteredUnits] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selectedBank = bankrolls.find((bank) => bank.id === draft.bankroll_id);
  const currency = selectedBank?.currency ?? "BRL";
  const unitValue = getUnitValue(selectedBank);
  const formattedUnits = formatUnits(draft.stake, unitValue);
  const shownUnits = enteredUnits?.bankId === draft.bankroll_id && enteredUnits?.rate === unitValue
    ? enteredUnits.value : formattedUnits === "—" ? "" : formattedUnits.slice(0, -1);
  const returned = ticketReturn(draft.stake, draft.odds, draft.potential_return);
  const potentialProfit = returned - Number(draft.stake);
  const reportPayout = draft.status === "cashout" || (draft.bet_type === "multipla" && ["ganha", "meia_ganha", "meia_perdida"].includes(draft.status));
  const realized = netProfit({
    ...draft, potential_return: returned,
    payout_override: reportPayout ? draft.payout_override : null,
  });
  const title = mode === "edit" ? "Editar aposta" : mode === "print" ? "Revisar bilhete do print" : "Nova aposta";
  const close = () => { if (!busy) onClose(); };

  function set(field, value) {
    setDraft((previous) => ({ ...previous, [field]: value }));
  }

  function changeCash(value) {
    setEnteredUnits(null);
    set("stake", value);
  }

  function changeUnits(value) {
    setEnteredUnits({ bankId: draft.bankroll_id, rate: unitValue, value });
    const amount = amountFromUnits(value, unitValue);
    set("stake", amount == null ? "" : amount.toFixed(2));
  }

  function selectionAt(index, field, value) {
    set("selections", draft.selections.map((selection, position) =>
      position === index ? { ...selection, [field]: value } : selection));
  }

  function changeType(type) {
    const selections = type === "simples" ? draft.selections.slice(0, 1) :
      draft.selections.length > 1 ? draft.selections : [...draft.selections, { ...blankSelection }];
    setDraft({ ...draft, bet_type: type, selections });
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const selections = draft.selections.map((row) => ({
      partida: row.partida.trim(), mercado: row.mercado.trim(), palpite: row.palpite.trim(),
      odd: row.odd === "" ? null : Number(row.odd), data_hora: fromInput(row.data_hora),
    }));
    if (!draft.match_title.trim() || selections.some((row) => !row.partida || !row.mercado || !row.palpite)) {
      setError("Preencha o título e os dados de cada seleção.");
      return;
    }
    const selectionDates = selections.map((row) => row.data_hora).filter(Boolean).sort();
    const formDate = fromInput(draft.match_date);
    const matchDate = [formDate, selectionDates.at(-1)].filter(Boolean).sort().at(-1) ?? null;
    const payload = {
      ...draft, currency, match_title: draft.match_title.trim(), bookmaker_id: draft.bookmaker_id || null, selections,
      bookmaker_raw: draft.bookmaker_raw.trim() || bookmakers.find((house) => house.id === draft.bookmaker_id)?.name || "",
      tipster: draft.tipster.trim() || null, notes: draft.notes.trim() || null,
      created_at: mode === "edit" && draft.created_at === toInput(ticket.created_at) ? ticket.created_at : fromInput(draft.created_at),
      match_date: matchDate, stake: Number(draft.stake), odds: Number(draft.odds), potential_return: returned,
      potential_return_explicit: draft.potential_return !== "",
      payout_override: !reportPayout || draft.payout_override === "" ? null : Number(draft.payout_override),
    };

    setBusy(true);
    setError("");
    try {
      const db = browserClient().from("bets");
      const result = mode === "edit"
        ? await db.update(payload).eq("id", ticket.id).eq("updated_at", ticket.updated_at).select("id").maybeSingle()
        : await db.insert(payload).select("id").single();
      if (result.error) throw result.error;
      if (!result.data) {
        await refresh();
        setError("O bilhete foi alterado em outra sessão. Feche o formulário e abra a versão atual.");
        return;
      }
      await refresh();
      onClose();
    } catch {
      setError("Não foi possível salvar. Confira os valores e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={title} onClose={close} wide>
    {!bankrolls.length ? <div className="modal-body"><p>Crie uma banca para registrar seus bilhetes.</p>
      <Link href="/settings" className="button primary" onClick={onClose}>Criar banca</Link></div> :
      <form onSubmit={save} className="modal-body form-stack bet-editor">
        {mode === "print" && <p className="notice">Revise os dados extraídos da imagem antes de salvar.</p>}
        <label>Jogo ou título do bilhete<input value={draft.match_title} onChange={(event) => {
          const title = event.target.value;
          const changesTitle = draft.bet_type === "simples" && (!draft.selections[0].partida || draft.selections[0].partida === draft.match_title);
          setDraft({ ...draft, match_title: title, selections: changesTitle ? [{ ...draft.selections[0], partida: title }] : draft.selections });
        }} maxLength={400} required /></label>
        <div className="form-grid">
          <label>Banca<Select value={draft.bankroll_id} onChange={(event) => {
            setEnteredUnits(null);
            setDraft({ ...draft, bankroll_id: event.target.value, bookmaker_id: "" });
          }} required>
            {bankrolls.map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}
          </Select></label>
          <label>Casa de apostas<Select value={draft.bookmaker_id} onChange={(event) => set("bookmaker_id", event.target.value)}>
            <option value="">Sem vínculo</option>
            {bookmakers.filter((house) => house.currency === currency).map((house) => <option key={house.id} value={house.id}>{house.name}</option>)}
          </Select></label>
          <label>Nome da casa no bilhete<input value={draft.bookmaker_raw} onChange={(event) => set("bookmaker_raw", event.target.value)} maxLength={400} /></label>
          <label>Esporte<input list="sports" value={draft.sport} onChange={(event) => set("sport", event.target.value)} maxLength={120} />
            <datalist id="sports"><option>Futebol</option><option>Hóquei</option><option>Basquete</option><option>Tênis</option>
              <option>Vôlei</option><option>Handebol</option><option>Beisebol</option><option>MMA</option><option>Rugby</option></datalist>
          </label>
          <label>Competição<input value={draft.competition} onChange={(event) => set("competition", event.target.value)} maxLength={200} /></label>
          <label>Tipster<input value={draft.tipster} onChange={(event) => set("tipster", event.target.value)} maxLength={120} /></label>
          <label>Tipo de aposta<Select value={draft.bet_type} onChange={(event) => changeType(event.target.value)}>
            <option value="simples">Simples</option><option value="multipla">Múltipla</option>
          </Select></label>
          <label>Status<Select value={draft.status} onChange={(event) => {
            setDraft({ ...draft, status: event.target.value, payout_override: "" });
          }}>
            {Object.entries(STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select></label>
          <label>Registro da aposta<input type="datetime-local" step="60" value={draft.created_at} onChange={(event) => set("created_at", event.target.value)} required /></label>
          <label>Último jogo (horário de Brasília)<input type="datetime-local" value={draft.match_date} onChange={(event) => set("match_date", event.target.value)} /></label>
          <div className="stake-field stake-editor">
            <div className="unit-shortcuts" role="group" aria-label="Atalhos de unidades para o valor apostado">
              {stakeUnits.map((units) => {
                const suggested = amountFromUnits(units, unitValue);
                return <button key={units} className="button" type="button" disabled={suggested == null || suggested < 0.01 || suggested > maxStake}
                  title={unitValue ? amountWithUnits(suggested, selectedBank) : "Configure a unidade da banca"}
                  onClick={() => changeCash(suggested.toFixed(2))}>{units}u</button>;
              })}
            </div>
            <div className="form-grid">
              <label>Valor apostado ({currency === "BRL" ? "R$" : currency})
                <input type="number" min="0.01" max={maxStake} step="0.01" value={draft.stake}
                  onChange={(event) => changeCash(event.target.value)} required />
              </label>
              <label>Unidades (u)
                <input type="number" min="0" step="any" value={shownUnits} disabled={!unitValue}
                  onChange={(event) => changeUnits(event.target.value)} onBlur={() => setEnteredUnits(null)} />
              </label>
            </div>
            {!unitValue && <small>Defina um saldo inicial positivo ou uma unidade de valor fixo.</small>}
          </div>
          <label>Odd total<input type="number" min="1" max="99999999.9999" step="0.0001" value={draft.odds} onChange={(event) => set("odds", event.target.value)} required /></label>
          <label>Retorno se bater<input type="number" min="0" step="0.01" placeholder={String(returned)} value={draft.potential_return} onChange={(event) => set("potential_return", event.target.value)} /></label>
          {reportPayout &&
            <label>{draft.status === "cashout" ? "Valor recebido no cash out" : "Retorno bruto ajustado"}<input type="number" min="0" step="0.01" value={draft.payout_override} onChange={(event) => set("payout_override", event.target.value)} required={draft.status === "cashout"} /></label>}
        </div>

        <div className="editor-totals">
          <div>Retorno se bater<strong>{amountWithUnits(returned, selectedBank)}</strong></div>
          <div>Lucro potencial<strong className={sign(potentialProfit)}>{amountWithUnits(potentialProfit, selectedBank, { showSign: true })}</strong></div>
          {draft.status !== "pendente" && <div>Lucro líquido<strong className={sign(realized)}>{realized == null ? "—" : amountWithUnits(realized, selectedBank, { showSign: true })}</strong></div>}
        </div>

        <div className="section-heading">
          <h3>Seleções</h3>
          {draft.bet_type === "multipla" && draft.selections.length < 30 && <button className="button" type="button" onClick={() => set("selections", [...draft.selections, { ...blankSelection }])}><Plus size={16} /> Adicionar seleção</button>}
        </div>
        {draft.selections.map((selection, index) => <fieldset className="selection" key={index}>
          <legend>Seleção {index + 1}</legend>
          <div className="form-grid">
            <label>Partida<input value={selection.partida} onChange={(event) => selectionAt(index, "partida", event.target.value)} required maxLength={400} /></label>
            <label>Mercado<input value={selection.mercado} onChange={(event) => selectionAt(index, "mercado", event.target.value)} placeholder="Ex. Resultado final" required maxLength={200} /></label>
            <label>Palpite<input value={selection.palpite} onChange={(event) => selectionAt(index, "palpite", event.target.value)} required maxLength={200} /></label>
            <label>Odd da seleção<input type="number" min="1" step="0.0001" value={selection.odd} onChange={(event) => selectionAt(index, "odd", event.target.value)} /></label>
            <label>Data e horário<input type="datetime-local" value={selection.data_hora} onChange={(event) => selectionAt(index, "data_hora", event.target.value)} /></label>
            {draft.selections.length > 2 && <button className="button danger" type="button" onClick={() => set("selections", draft.selections.filter((_, position) => index !== position))}>
              <Trash2 size={16} /> Remover seleção
            </button>}
          </div>
        </fieldset>)}
        <label>Notas<textarea rows="2" maxLength={2000} value={draft.notes} onChange={(event) => set("notes", event.target.value)} /></label>
        {error && <p className="notice error" role="alert">{error}</p>}
        <div className="modal-actions bet-editor-actions">
          {mode === "edit" && <button type="button" className="button danger" disabled={busy} onClick={() => onDelete(ticket)}>
            <Trash2 size={16} /> Excluir bilhete
          </button>}
          <button type="button" className="button" onClick={close}>Cancelar</button>
          <button className="button primary" disabled={busy}>{busy ? "Salvando…" : "Salvar aposta"}</button></div>
      </form>}
  </Modal>;
}
