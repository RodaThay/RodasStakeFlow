import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { shiftDay } from "../../utils/analytics.js";
import { normalize } from "../../utils/format.js";
import { createResultCache } from "./resultCache.js";
import { fetchFightResult, fetchFixtures, hasProviderKey, providerFor } from "./providers.js";
import { gradeWithGemini, ticketOutcome } from "./grading.js";
import { findGroundedResult, groundedStatuses } from "./groundedResult.js";

export function settlementClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Configure a URL e a chave de serviço do Supabase.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

const columns = "id,user_id,updated_at,sport,bet_type,selections,match_date,match_title,stake,potential_return";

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
      odds: selection?.odd,
      provider: providerFor(sport),
    };
  });
}

function samePerson(first, second, tennis) {
  if (normalize(first) === normalize(second)) return true;
  if (!tennis) return false;
  const words = (text) => String(text).trim().split(/\s+/).map(normalize).filter(Boolean);
  const left = words(first);
  const right = words(second);
  return left.length > 1 && right.length > 1 && (left[0].length === 1 || right[0].length === 1) &&
    left[0][0] === right[0][0] && left.slice(1).join("") === right.slice(1).join("");
}

function findMatch(selection, rows) {
  const start = Date.parse(selection.time);
  const day = new Date(start).toISOString().slice(0, 10);
  const tolerance = (selection.provider.code === "mma" ? 8 : 3) * 3_600_000;
  const unique = new Map();
  for (const row of rows) {
    const tennis = selection.provider.code === "tennis";
    const direct = selection.names.every((name, index) => samePerson(name, row.names[index], tennis));
    const reversed = selection.names.every((name, index) => samePerson(name, row.names[1 - index], tennis));
    if (!direct && !reversed) continue;
    if (row.date && Number.isFinite(Date.parse(row.date))) {
      if (Math.abs(Date.parse(row.date) - start) > tolerance) continue;
    } else if (row.day !== day) continue;
    unique.set(String(row.id), row);
  }
  return unique.size === 1 ? unique.values().next().value : null;
}

function resultPresent(fixture, sport) {
  const { data } = fixture;
  if (sport === "mma") return data.winners.length === 1 || Boolean(data.details?.method);
  if (sport === "tennis") return /^(first|second) player$/i.test(data.winner ?? "") || /^\d+\s*-\s*\d+$/.test(data.sets ?? "");
  const score = data.score?.fulltime ?? data.score ?? data.goals;
  const total = (value) => Number.isFinite(value?.total ?? value);
  return total(score?.home) && total(score?.away);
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
  const summary = emptySummary(tickets);
  const today = now.toISOString().slice(0, 10);

  async function resolveWithGeminiSearch(selection) {
    const { sport, names, time, market, pick, odds, provider } = selection;
    if (Date.parse(time) > now.valueOf()) return { reason: "agendada" };
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      return { reason: "credencial_gemini_ausente", detail: "Gemini fallback falhou: GEMINI_API_KEY ausente no servidor." };
    }

    const input = { sport, names, time, market, pick };
    const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const seconds = (value) => value && value.status !== "pending" ? 3600 : 285;
    const search = await cache("gemini-search:v3:" + hash, seconds, () => findGroundedResult(input, key, signal), signal);

    if (signal.aborted) return { reason: "limite_execucao" };
    if (search.error === "consulta_em_andamento") return { reason: search.error };
    if (search.error) {
      return { reason: "erro_gemini", detail: "Gemini fallback falhou: " + (search.detail ?? search.error) };
    }
    if (!search.value || search.value.status === "pending") {
      return { reason: "resultado_final_nao_confirmado", detail: "Gemini Search: jogo não encontrado ou sem placar final na web" };
    }

    const id = "search:" + JSON.stringify([new Date(time).toISOString().slice(0, 10), ...names.map(normalize).sort()]);
    return {
      sport: provider?.code ?? normalize(sport), market, pick, odds,
      result: { id, names, state: "finished", data: { score: search.value.score } },
      groundedStatus: groundedStatuses.get(search.value.status),
    };
  }

  async function inspect(selection) {
    const { provider, sport, time } = selection;
    if (selection.names.length !== 2 || !selection.names.every(normalize) ||
        !normalize(sport) || !Number.isFinite(Date.parse(time)) || !selection.market || !selection.pick) return { reason: "dados_incompletos" };
    if (Date.parse(time) > now.valueOf() + 86_400_000) return { reason: "agendada" };
    if (!provider || !hasProviderKey(provider)) return resolveWithGeminiSearch(selection);
    const day = new Date(time).toISOString().slice(0, 10);
    const days = [day, shiftDay(day, -1), shiftDay(day, 1)];
    const feeds = await Promise.all(days.map((date) => {
      const seconds = (fixtures) => {
        if (date === today) return 285;
        if (date > today) return 1800;
        const recent = now.valueOf() - 8 * 3_600_000;
        return fixtures.some((fixture) =>
          ["live", "scheduled"].includes(fixture.state) && Date.parse(fixture.date) >= recent) ? 285 : 3600;
      };
      return cache("games:v1:" + provider.code + ":" + date, seconds, () => fetchFixtures(provider, date, signal), signal);
    }));

    if (signal.aborted) return { reason: "limite_execucao" };
    const match = findMatch(selection, feeds.flatMap((feed) => feed.value ?? []));
    if (!match || match.state === "unknown") return resolveWithGeminiSearch(selection);
    if (match.state === "void") return { sport: provider.code, market: selection.market, pick: selection.pick, odds: selection.odds, result: match };
    if (match.state !== "finished") {
      return { reason: { live: "ao_vivo", scheduled: "agendada", interrupted: "interrompida" }[match.state] ?? "status_desconhecido" };
    }

    let result = match;
    if (provider.code === "mma") {
      const details = await cache("mma-result:v1:" + match.id, 900, () => fetchFightResult(match.id, signal), signal);
      if (signal.aborted) return { reason: "limite_execucao" };
      if (details.error) return resolveWithGeminiSearch(selection);
      result = { ...match, data: { ...match.data, details: details.value } };
    }
    if (!resultPresent(result, provider.code)) return resolveWithGeminiSearch(selection);

    return { sport: provider.code, market: selection.market, pick: selection.pick, odds: selection.odds, result };
  }

  async function examine(ticket) {
    const selections = selectionInputs(ticket);
    if (!selections) return { reason: "dados_incompletos" };
    // Check the latest selections first. Earlier legs are only needed when the latest have finished.
    const ordered = selections.map((selection, index) => ({ selection, index })).sort((a, b) =>
      (Date.parse(b.selection.time) || 0) - (Date.parse(a.selection.time) || 0));
    const legs = [];
    let waiting;
    let failure;
    for (const { selection, index } of ordered) {
      if (signal.aborted) return { reason: "limite_execucao" };
      const leg = await inspect(selection);
      if (leg.reason) {
        waiting ??= leg;
        if (leg.reason === "erro_gemini" || leg.reason === "credencial_gemini_ausente") failure ??= leg;
      } else legs[index] = leg;
    }
    const ready = legs.filter(Boolean);
    if (!ready.length) return failure ?? waiting;

    const content = ready.filter((leg) => !leg.groundedStatus).map(({ odds, ...leg }) => leg);
    let verdict = {};
    if (content.length) {
      const hash = createHash("sha256").update(JSON.stringify(content)).digest("hex");
      verdict = process.env.GEMINI_API_KEY
        ? await cache("gemini-grade:v3:" + hash, 3600, () => gradeWithGemini(content, signal), signal)
        : { error: "credencial_gemini_ausente" };
    }
    if (signal.aborted) return { reason: "limite_execucao" };
    let providerIndex = 0;
    const decisions = ready.map((leg) => leg.groundedStatus ?? verdict.value?.[providerIndex++]);
    const outcome = ticketOutcome(ticket, ready, decisions, Boolean(waiting));
    if (!outcome) {
      const reason = verdict.error === "credencial_gemini_ausente" ? verdict.error :
        verdict.error ? "erro_gemini" : "liquidacao_indeterminada";
      return failure ?? waiting ?? { reason };
    }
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
