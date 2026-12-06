import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { normalize } from "../../utils/format.js";
import { createResultCache } from "./resultCache.js";
import { providerFor } from "./providers.js";
import { ticketOutcome } from "./grading.js";
import { gradeWebResult, groundedStatuses } from "./groundedResult.js";
import { normalizeParticipant, searchMatchScoreWeb, searchSerperScores } from "./webScore.js";

export function settlementClient() {
  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Configure a URL e a chave de serviço do Supabase (SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_URL, e SUPABASE_SERVICE_ROLE_KEY).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

const columns = "id,user_id,updated_at,sport,bet_type,selections,match_date,match_title,stake,odds,potential_return";

async function pendingTickets(db, userId, signal) {
  const tickets = [];
  const pageSize = 500;
  // Snapshot the rows before writing any results so pagination is independent of our updates.
  for (let offset = 0; ; offset += pageSize) {
    let query = db.from("bets").select(columns).eq("status", "pendente");
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query.order("match_date", { ascending: false, nullsFirst: false })
      .order("id").range(offset, offset + pageSize - 1).abortSignal(signal);
    if (error) {
      if (["PGRST205", "42P01"].includes(error.code)) {
        throw new Error("Aplique supabase/schema.sql no Supabase para disponibilizar a tabela bets.");
      }
      throw new Error("Não foi possível consultar as apostas pendentes.");
    }
    tickets.push(...data);
    if (data.length < pageSize) return tickets;
  }
}

function selectionInputs(ticket) {
  if (!Array.isArray(ticket.selections) || !ticket.selections.length || ticket.selections.length > 30) return null;
  return ticket.selections.map((selection) => {
    const single = ticket.selections.length === 1;
    const title = selection?.partida || (single ? ticket.match_title : "");
    const names = String(title).trim().split(/\s+(?:x|×|versus|vs\.?|v|contra)\s+/i);
    const time = selection?.data_hora || (single ? ticket.match_date : null);
    const market = typeof selection?.mercado === "string" ? selection.mercado.trim().slice(0, 400) : "";
    const pick = typeof selection?.palpite === "string" ? selection.palpite.trim().slice(0, 400) : "";
    const sport = selection?.sport || selection?.esporte || ticket.sport;
    return {
      names, time, market, pick, sport,
      odds: selection?.odd ?? (single ? ticket.odds : null) ?? null,
    };
  });
}

function emptySummary(tickets) {
  return { total: tickets.length, checked: 0, settled: 0, green: 0, red: 0, halfWon: 0, halfLost: 0, void: 0, cashout: 0, errors: 0, live: [], pending: [] };
}

export async function checkResults({
  db = settlementClient(), cacheDb = db, userId, dryRun = false, timeoutMs = 48_000, now = new Date(),
} = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  const tickets = await pendingTickets(db, userId, signal);
  const cache = createResultCache(cacheDb);
  const scoreboards = new Map();
  const summary = emptySummary(tickets);

  async function resolveWithWebScore(selection) {
    const { sport, names, time, market, pick, odds } = selection;
    if (names.length !== 2 || !names.every(normalizeParticipant) || !normalize(sport) ||
        !Number.isFinite(Date.parse(time)) || !market || !pick) return { reason: "dados_incompletos" };
    if (Date.parse(time) > now.valueOf()) return { reason: "agendada" };
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      return { reason: "credencial_gemini_ausente", detail: "Gemini fallback falhou: GEMINI_API_KEY ausente no servidor." };
    }

    const [homeTeam, awayTeam] = names;
    const input = { homeTeam, awayTeam, sport, date: time, market, pick, odd: odds };
    const matchHash = createHash("sha256").update(JSON.stringify([homeTeam, awayTeam, sport, time])).digest("hex");
    const apiSportsConfigured = process.env.API_SPORTS_KEY?.trim() ? "api-sports" : "no-api-sports";
    const evidence = await cache("web-score:v10:" + apiSportsConfigured + ":" + matchHash,
      ({ sources }) => sources.some((source) => source.state === "final" && source.source !== "Flashscore Mobile") ? 3600 : 120,
      () => searchMatchScoreWeb(homeTeam, awayTeam, sport, time, signal, scoreboards, now), signal);
    if (signal.aborted) return { reason: "limite_execucao" };
    if (evidence.error === "consulta_em_andamento") return { reason: evidence.error };
    if (evidence.error) return { reason: evidence.error, detail: evidence.detail };

    async function grade(sources) {
      if (!sources.length) return { value: null };
      const hash = createHash("sha256").update(JSON.stringify([input, sources])).digest("hex");
      return cache("gemini-web-grade:v10:" + hash, (value) => value && value.status !== "pending" ? 3600 : 285,
        () => gradeWebResult(input, sources, key, signal, now), signal);
    }

    const { sources, diagnostics } = evidence.value;
    const unresolved = (reason, detail) => ({ reason, detail: [detail, ...diagnostics].filter(Boolean).join(" · ") || undefined });
    const liveScore = sources.find((source) => source.source === "LiveScore");
    if (liveScore && liveScore.state !== "final") {
      const reason = { inprogress: "ao_vivo", notstarted: "agendada" }[liveScore.state] ?? "resultado_final_nao_confirmado";
      const detail = liveScore.status ? "LiveScore: " + liveScore.status : undefined;
      return unresolved(reason, detail);
    }
    const hasDirectResult = sources.some((source) => ["API-Sports", "LiveScore", "ESPN"].includes(source.source) &&
      (source.state === "live" || (source.state === "final" && source.score)));
    let search = await grade(sources);
    let searchError;
    if (!signal.aborted && !hasDirectResult && !search.error &&
        (!search.value || search.value.status === "pending")) {
      const fallback = process.env.SERPER_API_KEY?.trim() ? "serper" : "no-serper";
      const primary = await cache("web-score-serper:v1:" + fallback + ":" + matchHash, 285,
        () => searchSerperScores(homeTeam, awayTeam, sport, signal), signal);
      if (signal.aborted) return { reason: "limite_execucao" };
      if (primary.error) {
        searchError = primary;
      } else {
        const primarySources = [...sources, ...primary.value];
        if (primary.value.filter((source) => source.kind === "organic").length >= 3) {
          const result = await grade(primarySources);
          if (result.value || result.error || !search.value) search = result;
        }
        if (!signal.aborted && !search.error && (!search.value || search.value.status === "pending")) {
          const broad = await cache("web-score-broad:v2:" + matchHash, 285,
            () => searchSerperScores(homeTeam, awayTeam, sport, signal, true), signal);
          if (signal.aborted) return { reason: "limite_execucao" };
          if (broad.error) searchError = broad;
          const merged = new Map([...primarySources, ...(broad.value ?? [])].map((source) => [JSON.stringify(source), source]));
          const retry = await grade([...merged.values()]);
          if (retry.value || retry.error || !search.value) search = retry;
        }
      }
    }

    if (signal.aborted) return { reason: "limite_execucao" };
    if (search.error === "consulta_em_andamento") return unresolved(search.error, "Consulta em andamento");
    if (search.error) {
      return unresolved("erro_gemini", "Gemini fallback falhou: " + (search.detail ?? search.error));
    }
    if (search.value?.status === "pending") {
      const reason = search.value.reason.startsWith("Ao vivo:") ? "ao_vivo" : "resultado_final_nao_confirmado";
      return unresolved(reason, "Gemini: " + search.value.reason.replaceAll(key, "[chave omitida]"));
    }
    if (!search.value) {
      if (searchError) return unresolved(searchError.error, searchError.detail);
      return unresolved("resultado_final_nao_confirmado", "Busca na web: jogo não encontrado ou sem placar final confirmado");
    }

    const id = "search:" + JSON.stringify([new Date(time).toISOString().slice(0, 10), ...names.map(normalizeParticipant).sort()]);
    return {
      sport: providerFor(sport)?.code ?? normalize(sport), market, pick, odds,
      result: { id, names, state: "finished", data: { score: search.value.score } },
      groundedStatus: groundedStatuses.get(search.value.status),
    };
  }

  async function examine(ticket) {
    const selections = selectionInputs(ticket);
    if (!selections) return { reason: "dados_incompletos" };
    const ordered = selections.map((selection, index) => ({ selection, index })).sort((a, b) =>
      (Date.parse(b.selection.time) || 0) - (Date.parse(a.selection.time) || 0));
    const legs = [];
    let waiting;
    let failure;
    for (const { selection, index } of ordered) {
      if (signal.aborted) return { reason: "limite_execucao" };
      const leg = await resolveWithWebScore(selection);
      if (leg.reason) {
        waiting ??= leg;
        if (leg.reason.startsWith("erro_") || leg.reason.startsWith("credencial_")) failure ??= leg;
      } else legs[index] = leg;
    }
    const ready = legs.filter(Boolean);
    if (!ready.length) return failure ?? waiting;

    if (signal.aborted) return { reason: "limite_execucao" };
    const outcome = ticketOutcome(ticket, ready, ready.map((leg) => leg.groundedStatus), Boolean(waiting));
    if (!outcome) return failure ?? waiting ?? { reason: "liquidacao_indeterminada" };
    if (dryRun) return outcome;

    const { data, error } = await db.from("bets").update(outcome)
      .eq("id", ticket.id).eq("user_id", ticket.user_id).eq("status", "pendente")
      .eq("updated_at", ticket.updated_at).select("id").maybeSingle().abortSignal(signal);
    if (error) return { reason: signal.aborted ? "limite_execucao" : "erro_ao_gravar" };
    return data ? outcome : { reason: "registro_alterado" };
  }

  let cursor = 0;
  const reports = new Array(tickets.length);
  async function worker() {
    while (!signal.aborted && cursor < tickets.length) {
      const index = cursor++;
      reports[index] = await examine(tickets[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(tickets.length, 4) }, worker));

  for (const [index, ticket] of tickets.entries()) {
    const report = reports[index] ?? { reason: "limite_execucao" };
    if (report.reason !== "limite_execucao") summary.checked++;
    if (report.status) {
      summary.settled++;
      if (["ganha", "meia_ganha"].includes(report.status)) summary.green++;
      if (["perdida", "meia_perdida"].includes(report.status)) summary.red++;
      if (report.status === "meia_ganha") summary.halfWon++;
      if (report.status === "meia_perdida") summary.halfLost++;
      if (report.status === "cashout") summary.cashout++;
      if (report.status === "anulada") summary.void++;
    } else {
      const pending = { id: ticket.id, title: ticket.match_title, sport: ticket.sport, reason: report.reason };
      if (report.detail) pending.detail = report.detail;
      summary.pending.push(pending);
      if (report.reason === "ao_vivo") summary.live.push(pending);
      if (report.reason.startsWith("erro_") || report.reason.startsWith("credencial_")) summary.errors++;
    }
  }
  return summary;
}
