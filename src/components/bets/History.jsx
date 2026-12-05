"use client";

import { useState } from "react";
import { Check, Download, Pencil, RefreshCw, Search, Ticket, Trash2, X } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";
import { browserClient } from "@/lib/supabase/client";
import { TicketActions } from "@/components/layout/PageActions";
import { Empty, PageTitle, Select } from "@/components/ui/Controls";
import { STATUSES } from "@/utils/bets";
import { downloadBets } from "@/utils/csv";
import { money, normalize, number, shortDate, sign } from "@/utils/format";

function TicketCard({ bet, house, currency, onEdit, onDelete, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function settle(status) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: failure } = await browserClient().from("bets").update({ status, payout_override: null })
        .eq("id", bet.id).eq("status", "pendente").eq("updated_at", bet.updated_at).select("id").maybeSingle();
      if (failure) throw failure;
      await onChange();
      if (!data) setError("O bilhete foi alterado em outra sessão.");
    } catch {
      setError("Não foi possível liquidar a aposta.");
    } finally {
      setBusy(false);
    }
  }

  return <article className="panel bet-card">
    <div className="bet-top">
      <div className="bet-title">
        <span className="empty-icon"><Ticket size={20} /></span>
        <div><h2>{bet.match_title}</h2><p>{[house || "Sem casa", bet.sport, bet.competition, shortDate(bet.created_at)].filter(Boolean).join(" · ")}</p></div>
      </div>
      <div className="bet-status"><span className={"badge status-" + bet.status}>{STATUSES[bet.status]}</span>
        <button type="button" className="button icon-button" onClick={() => onEdit(bet)} aria-label={"Editar " + bet.match_title}><Pencil size={16} /></button>
        <button type="button" className="button icon-button danger" onClick={() => onDelete(bet)} disabled={busy}
          aria-label={"Excluir " + bet.match_title} title="Excluir bilhete"><Trash2 size={16} /></button>
      </div>
    </div>
    <div className="bet-values">
      <div>Stake<strong>{money(bet.stake, currency)}</strong></div>
      <div>Odd total<strong>{number(bet.odds, 4)}</strong></div>
      <div>Retorno potencial<strong>{money(bet.potential_return, currency)}</strong></div>
      <div>Lucro líquido<strong className={sign(bet.net_profit)}>{bet.status === "pendente" ? "—" : money(bet.net_profit, currency)}</strong></div>
    </div>
    <details className="bet-details">
      <summary>{bet.selections.length} {bet.selections.length === 1 ? "seleção" : "seleções"}</summary>
      <ul>{bet.selections.map((row, index) => <li key={index}>
        {[row.partida, row.mercado, row.palpite, row.odd && "@" + number(row.odd, 4), row.data_hora && shortDate(row.data_hora)].filter(Boolean).join(" · ")}
      </li>)}</ul>
      {bet.tipster && <p>Tipster {bet.tipster}</p>}{bet.notes && <p>{bet.notes}</p>}
    </details>
    {bet.status === "pendente" && <div className="quick-settle">
      <button type="button" className="button success" disabled={busy} onClick={() => settle("ganha")}><Check size={16} /> Ganha</button>
      <button type="button" className="button danger" disabled={busy} onClick={() => settle("perdida")}><X size={16} /> Perdida</button>
      <button type="button" className="button" disabled={busy} onClick={() => settle("anulada")}>Anular</button>
    </div>}
    {error && <p className="notice error" role="alert">{error}</p>}
  </article>;
}

const resultReasons = {
  ao_vivo: "Ao vivo", agendada: "Agendada", interrompida: "Interrompida ou adiada",
  esporte_sem_cobertura: "Esporte sem cobertura", credencial_placar_ausente: "Chave do provedor ausente",
  credencial_gemini_ausente: "Chave do Gemini ausente", dados_incompletos: "Dados do bilhete incompletos",
  partida_nao_identificada: "Partida não identificada com segurança", erro_placar: "Placar indisponível",
  data_fora_do_plano: "Data fora da cobertura do plano", status_desconhecido: "Status do jogo desconhecido",
  placar_incompleto: "Placar incompleto", erro_gemini: "Gemini indisponível",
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
    {remaining.length > 0 && <details className="settlement-details">
      <summary>{remaining.length} bilhetes aguardando</summary>
      <ul>{remaining.map((bet) => <li key={bet.id}>
        <strong>{bet.title}</strong> · {resultReasons[bet.reason] ?? "Aguardando verificação"}
      </li>)}</ul>
    </details>}
  </section>;
}

export function History() {
  const { filtered, bookmakers, currency, loading, openEdit, openDelete, refresh, settling, runSettlement } = useBankroll();
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(24);
  const [report, setReport] = useState(null);

  async function verifyResults() {
    setReport(null);
    const result = await runSettlement({ manual: true });
    if (result) setReport(result);
  }
  const nameFor = (bet) => bookmakers.find((house) => house.id === bet.bookmaker_id)?.name ?? bet.bookmaker_raw;
  const key = normalize(query);
  const rows = filtered.filter((bet) => (!status || bet.status === status) &&
    (!key || normalize([bet.match_title, nameFor(bet), bet.sport, bet.competition, bet.tipster].join(" ")).includes(key)));

  return <>
    <PageTitle title="Histórico de apostas" description="Consulte seus bilhetes, edite os registros e dê baixa nas apostas."><TicketActions /></PageTitle>
    <div className="panel table-tools">
      <label className="search-field"><Search size={18} /><input type="search" aria-label="Buscar aposta" placeholder="Buscar por jogo, casa ou tipster" value={query}
        onChange={(event) => { setQuery(event.target.value); setLimit(24); }} /></label>
      <Select aria-label="Status da aposta" value={status} onChange={(event) => { setStatus(event.target.value); setLimit(24); }}>
        <option value="">Todos os status</option>
        {Object.entries(STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select>
      <button type="button" className="button" disabled={!rows.length} onClick={() => downloadBets(rows, bookmakers, currency)}><Download size={17} /> Exportar CSV</button>
      <button type="button" className="button" onClick={verifyResults} disabled={settling} aria-busy={settling}>
        <RefreshCw size={17} className={settling ? "spin" : undefined} /> {settling ? "Verificando…" : "Verificar Resultados"}
      </button>
    </div>
    <SettlementNotice report={report} />
    <div className="bet-list">
      {rows.slice(0, limit).map((bet) => <TicketCard key={bet.id} bet={bet} house={nameFor(bet)} currency={currency} onEdit={openEdit} onDelete={openDelete} onChange={refresh} />)}
      {!rows.length && <div className="panel"><Empty icon={Ticket} title={loading ? "Carregando apostas…" : "Nenhuma aposta neste período"} /></div>}
      {rows.length > limit && <button type="button" className="button" onClick={() => setLimit(limit + 24)}>Mostrar mais apostas</button>}
    </div>
  </>;
}
