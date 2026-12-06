"use client";

import { useRef, useState } from "react";
import { Check, ChevronDown, ListChecks, Download, Pencil, RefreshCw, Search, Ticket, Trash2, X } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";
import { browserClient } from "@/lib/supabase/client";
import { TicketActions } from "@/components/layout/PageActions";
import { Empty, PageTitle } from "@/components/ui/Controls";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { summarize } from "@/utils/analytics";
import { amountWithUnits, formatUnits, getUnitValue } from "@/utils/units";
import { useBetStatus } from "@/hooks/useBetStatus";
import { BetStatusBadge } from "./BetStatusBadge";
import { CashOutDialog } from "./CashOutDialog";
import { BulkDeleteDialog } from "./BulkDeleteDialog";
import { STATUSES, sum } from "@/utils/bets";
import { downloadBets } from "@/utils/csv";
import { money, normalize, number, shortDate, sign } from "@/utils/format";

function TicketCard({ bet, house, bankroll, onEdit, onDelete, onChange, selectable, selected, onSelect }) {
  const status = useBetStatus(bet, onChange);

  return <article className="panel bet-card">
    <div className="bet-top">
      <div className="bet-title">
        {selectable ? <input type="checkbox" className="ticket-checkbox" aria-label={"Selecionar " + bet.match_title}
          checked={selected} onChange={() => onSelect(bet.id)} /> : <span className="empty-icon"><Ticket size={20} /></span>}
        <div><h2>{bet.match_title}</h2><p>{[house || "Sem casa", bet.sport, bet.competition, shortDate(bet.created_at)].filter(Boolean).join(" · ")}</p></div>
      </div>
      <div className="bet-status"><BetStatusBadge status={bet.status} disabled={status.busy} onChoose={status.choose} />
        {!selectable && <><button type="button" className="button icon-button" onClick={() => onEdit(bet)} disabled={status.busy} aria-label={"Editar " + bet.match_title}><Pencil size={16} /></button>
        <button type="button" className="button icon-button danger" onClick={() => onDelete(bet)} disabled={status.busy}
          aria-label={"Excluir " + bet.match_title} title="Excluir bilhete"><Trash2 size={16} /></button></>}
      </div>
    </div>
    <div className="bet-values">
      <div>Stake<strong>{amountWithUnits(bet.stake, bankroll)}</strong></div>
      <div>Odd total<strong>{number(bet.odds, 4)}</strong></div>
      <div>Retorno potencial<strong>{amountWithUnits(bet.potential_return, bankroll)}</strong></div>
      <div>Lucro líquido<strong className={sign(bet.net_profit)}>{bet.status === "pendente" ? "—" : amountWithUnits(bet.net_profit, bankroll, { showSign: true })}</strong></div>
    </div>
    <details className="bet-details arrow-details">
      <summary><ChevronDown size={15} className="chevron-motion" aria-hidden="true" />{bet.selections.length} {bet.selections.length === 1 ? "seleção" : "seleções"}</summary>
      <ul>{bet.selections.map((row, index) => <li key={index}>
        {[row.partida, row.mercado, row.palpite, row.odd && "@" + number(row.odd, 4), row.data_hora && shortDate(row.data_hora)].filter(Boolean).join(" · ")}
      </li>)}</ul>
      {bet.tipster && <p>Tipster {bet.tipster}</p>}{bet.notes && <p>{bet.notes}</p>}
    </details>
    {!selectable && bet.status === "pendente" && <div className="quick-settle">
      <button type="button" className="button success" disabled={status.busy} onClick={() => status.choose("ganha")}><Check size={16} /> Ganha</button>
      <button type="button" className="button danger" disabled={status.busy} onClick={() => status.choose("perdida")}><X size={16} /> Perdida</button>
      <button type="button" className="button" disabled={status.busy} onClick={() => status.choose("anulada")}>Anular</button>
    </div>}
    {status.cashOutBet ? <CashOutDialog bet={status.cashOutBet} bankroll={bankroll} busy={status.busy} error={status.error}
      onClose={status.closeCashOut} onConfirm={status.confirmCashOut} /> :
      status.error && <p className="notice error" role="alert">{status.error}</p>}
  </article>;
}

const resultReasons = {
  ao_vivo: "Ao vivo", agendada: "Agendada", interrompida: "Interrompida ou adiada",
  esporte_sem_cobertura: "Esporte sem cobertura", credencial_placar_ausente: "Chave do provedor ausente",
  credencial_gemini_ausente: "Chave do Gemini ausente", dados_incompletos: "Dados do bilhete incompletos",
  partida_nao_identificada: "Partida não identificada com segurança", erro_placar: "Placar indisponível",
  data_fora_do_plano: "Data fora da cobertura do plano", status_desconhecido: "Status do jogo desconhecido",
  placar_incompleto: "Placar incompleto", erro_gemini: "Gemini indisponível",
  resultado_final_nao_confirmado: "Resultado final sem confirmação",
  liquidacao_indeterminada: "Mercado exige revisão manual", limite_execucao: "Aguardando próxima verificação",
  registro_alterado: "Bilhete atualizado em outra sessão", erro_ao_gravar: "Falha ao salvar a baixa",
};

function SettlementNotice({ report }) {
  if (!report) return null;
  if (report.error) return <p className="notice error" role="alert">{report.error}</p>;
  const remaining = report.pending ?? [];
  return <section className="notice">
    <p role="status" className="settlement-message">
      {report.checked} verificadas de {report.total} · {report.green} greens ({report.halfWon ?? 0} parciais) · {report.red} reds ({report.halfLost ?? 0} parciais) · {report.void} anuladas · {report.live?.length ?? 0} ao vivo
      {report.errors > 0 && " · " + report.errors + " com falha na consulta"}
    </p>
    {remaining.length > 0 && <details className="settlement-details arrow-details">
      <summary><ChevronDown size={15} className="chevron-motion" aria-hidden="true" />{remaining.length} bilhetes aguardando</summary>
      <ul>{remaining.map((bet) => <li key={bet.id}>
        <strong>{bet.title}</strong> · {resultReasons[bet.reason] ?? "Aguardando verificação"}
      </li>)}</ul>
    </details>}
  </section>;
}

function HistorySummary({ rows, bankroll }) {
  const { profit, roi, volume } = summarize(rows);
  const unitValue = getUnitValue(bankroll);
  const monetaryProfit = (profit > 0 ? "+" : "") + money(profit, bankroll.currency);
  return <section className="history-summary" aria-label="Resumo das apostas filtradas">
    <article className="metric">
      <div className="metric-top">Pendente</div>
      <strong>{amountWithUnits(sum(rows.filter((bet) => bet.status === "pendente"), "stake"), bankroll, { unitsFirst: true })}</strong>
    </article>
    <article className="metric">
      <div className="metric-top">Lucro</div>
      <strong className={sign(profit)}>{unitValue ? formatUnits(profit, unitValue, true) : monetaryProfit}</strong>
      {unitValue && <small>{monetaryProfit}</small>}
    </article>
    <article className="metric">
      <div className="metric-top">ROI &amp; Vol</div>
      <strong className={sign(roi)}>{roi == null ? "—" : number(roi) + "%"}</strong>
      <small>Vol: {amountWithUnits(volume, bankroll, { unitsFirst: true })}</small>
    </article>
  </section>;
}

export function History() {
  const { bankroll, bets, filtered, bookmakers, currency, loading, openEdit, openDelete, refresh, settling, runSettlement } = useBankroll();
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(24);
  const [report, setReport] = useState(null);
  const [selection, setSelection] = useState(null);
  const [deleteBatch, setDeleteBatch] = useState(null);
  const [batchNotice, setBatchNotice] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const batchInFlight = useRef(false);

  async function verifyResults() {
    setReport(null);
    const result = await runSettlement({ manual: true });
    if (result) setReport(result);
  }
  const nameFor = (bet) => bookmakers.find((house) => house.id === bet.bookmaker_id)?.name ?? bet.bookmaker_raw;
  const key = normalize(query);
  const rows = filtered.filter((bet) => (!status || bet.status === status) &&
    (!key || normalize([bet.match_title, nameFor(bet), bet.sport, bet.competition, bet.tipster].join(" ")).includes(key)));

  const selecting = Boolean(bankroll && selection?.bankId === bankroll.id);
  const selectedRows = selecting ? rows.filter((bet) => selection.ids.has(bet.id)) : [];
  const selectedPending = selectedRows.filter((bet) => bet.status === "pendente");
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  function toggleBet(id) {
    setSelection((previous) => {
      if (previous?.bankId !== bankroll?.id) return previous;
      const ids = new Set(previous.ids);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      return { ...previous, ids };
    });
  }

  async function mutate({ bankId, operation, ids, expectedCount = null }) {
    if (batchInFlight.current) throw new Error("Operação em andamento.");
    batchInFlight.current = true;
    setBulkBusy(true);
    setBatchNotice(null);
    try {
      const { data, error } = await browserClient().rpc("mutate_bankroll_bets", {
        bank_id: bankId, operation, bet_ids: ids, expected_count: expectedCount,
      });
      if (error) throw error;
      await refresh();
      setSelection((previous) => previous?.bankId === bankId ? { ...previous, ids: new Set() } : previous);
      setReport(null);
      const count = Number(data);
      const message = operation === "delete"
        ? (count === 1 ? "1 aposta excluída." : count + " apostas excluídas.")
        : (count === 1 ? "1 aposta liquidada." : count + " apostas liquidadas.");
      setBatchNotice({ message, bankId });
    } finally {
      setBulkBusy(false);
      batchInFlight.current = false;
    }
  }

  async function settleSelected(operation) {
    try {
      await mutate({ bankId: bankroll.id, operation, ids: selectedPending.map((bet) => bet.id) });
    } catch (error) {
      setBatchNotice({ error: error.code === "PGRST202" ? "Aplique supabase/schema.sql para habilitar a baixa em lote." :
        "Não foi possível liquidar as apostas selecionadas.", bankId: bankroll.id });
    }
  }

  return <>
    <PageTitle title="Histórico de apostas" description="Consulte seus bilhetes, edite os registros e dê baixa nas apostas."><TicketActions /></PageTitle>
    {bankroll && <HistorySummary rows={rows} bankroll={bankroll} />}
    <div className="panel table-tools">
      <label className="search-field"><Search size={18} /><input type="search" aria-label="Buscar aposta" placeholder="Buscar por jogo, casa ou tipster" value={query}
        onChange={(event) => { setQuery(event.target.value); setLimit(24); if (selecting) setSelection({ bankId: bankroll.id, ids: new Set() }); }} /></label>
      <CustomSelect aria-label="Status da aposta" value={status} onValueChange={(value) => { setStatus(value); setLimit(24); if (selecting) setSelection({ bankId: bankroll.id, ids: new Set() }); }}
        options={[{ value: "", label: "Todos os status" }, ...Object.entries(STATUSES).map(([value, label]) => ({ value, label }))]} />
      <button type="button" className="button" disabled={!rows.length} onClick={() => downloadBets(rows, bookmakers, currency)}><Download size={17} /> Exportar CSV</button>
      <button type="button" className="button" onClick={verifyResults} disabled={settling} aria-busy={settling}>
        <RefreshCw size={17} className={settling ? "spin" : undefined} /> {settling ? "Verificando…" : "Verificar Resultados"}
      </button>
    </div>
    <div className="history-actions">
      <button type="button" className="button" aria-pressed={selecting} disabled={!bankroll || loading || bulkBusy}
        onClick={() => setSelection(selecting ? null : { bankId: bankroll.id, ids: new Set() })}>
        <ListChecks size={17} /> {selecting ? "Sair do modo seleção" : "Modo Seleção"}
      </button>
      <button type="button" className="button danger" disabled={!bankroll || !bets.length || bulkBusy}
        onClick={() => setDeleteBatch({ bank: bankroll, ids: null })}><Trash2 size={17} /> Deletar Todas</button>
    </div>
    {selecting && <div className="panel table-tools bulk-tools">
      <span role="status">{selectedRows.length} selecionadas · {selectedPending.length} pendentes para baixa</span>
      <button type="button" className="button" disabled={bulkBusy || !rows.length}
        onClick={() => setSelection({ bankId: bankroll.id, ids: new Set(allSelected ? [] : rows.map((bet) => bet.id)) })}>
        {allSelected ? "Limpar seleção" : "Selecionar filtradas"}
      </button>
      <button type="button" className="button success" disabled={bulkBusy || !selectedPending.length} onClick={() => settleSelected("ganha")}>Marcar ganhas</button>
      <button type="button" className="button danger" disabled={bulkBusy || !selectedPending.length} onClick={() => settleSelected("perdida")}>Marcar perdidas</button>
      <button type="button" className="button danger" disabled={bulkBusy || !selectedRows.length}
        onClick={() => setDeleteBatch({ bank: bankroll, ids: selectedRows.map((bet) => bet.id) })}>Excluir selecionadas</button>
    </div>}
    {batchNotice?.bankId === bankroll?.id && batchNotice &&
      <p className={"notice" + (batchNotice.error ? " error" : "")} role={batchNotice.error ? "alert" : "status"}>{batchNotice.error ?? batchNotice.message}</p>}
    <SettlementNotice report={report} />
    <div className="bet-list">
      {rows.slice(0, limit).map((bet) => <TicketCard key={bet.id} bet={bet} house={nameFor(bet)} bankroll={bankroll} onEdit={openEdit} onDelete={openDelete} onChange={refresh}
        selectable={selecting} selected={selecting && selection.ids.has(bet.id)} onSelect={toggleBet} />)}
      {!rows.length && <div className="panel"><Empty icon={Ticket} title={loading ? "Carregando apostas…" : "Nenhuma aposta neste período"} /></div>}
      {rows.length > limit && <button type="button" className="button" onClick={() => setLimit(limit + 24)}>Mostrar mais apostas</button>}
    </div>
    {deleteBatch && <BulkDeleteDialog bank={deleteBatch.bank} ids={deleteBatch.ids} onDelete={mutate} onClose={() => setDeleteBatch(null)} />}
  </>;
}
