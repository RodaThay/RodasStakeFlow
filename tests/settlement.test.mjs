import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { checkResults } from "../src/lib/sports/checkResults.js";
import { ticketOutcome } from "../src/lib/sports/grading.js";
import { normalizeFixture, providerFor } from "../src/lib/sports/providers.js";
import { confirmsWebScore, firstMatchPage } from "../src/lib/sports/webScore.js";
import { fetchMatchPageText, matchPageUrl } from "../src/lib/sports/matchPage.js";

test("recognizes only terminal results and preserves scoring details for supported sports", () => {
  const fixtures = [
    ["Futebol", "FT", "HT"], ["Hóquei", "AOT", "P3"], ["Basquete", "AOT", "OT"],
    ["Vôlei", "FT", "SET3"], ["Handebol", "FT", "2H"],
    ["Baseball", "FT", "IN7"], ["Rugby", "AET", "ET"],
  ];
  for (const [sport, final, active] of fixtures) {
    const provider = providerFor(sport);
    const row = { id: 1, scores: { home: 3, away: 2 }, periods: { first: "1-0" } };
    assert.equal(normalizeFixture(provider, { ...row, status: { short: final } }).state, "finished");
    assert.equal(normalizeFixture(provider, { ...row, status: { short: active } }).state, "live");
    assert.equal(normalizeFixture(provider, { ...row, status: { short: "UNRECOGNIZED" } }).state, "unknown");
    assert.deepEqual(normalizeFixture(provider, row).data.periods, row.periods);
  }
  const fight = normalizeFixture(providerFor("MMA"), {
    id: 2, status: { short: "FT" }, fighters: { first: { name: "Alpha", winner: false }, second: { name: "Bravo", winner: true } },
  });
  assert.deepEqual(fight.data.winners, ["Bravo"]);
  const tennis = normalizeFixture(providerFor("Tênis"), {
    event_key: 3, event_status: "Finished", event_date: "2026-12-05", event_time: "19:00",
    event_first_player: "A. Silva", event_second_player: "B. Reis", event_winner: "First Player",
    event_final_result: "2 - 0", scores: [{ score_first: "6", score_second: "4" }],
  });
  assert.equal(tennis.state, "finished");
  assert.equal(tennis.date, "2026-12-05T19:00:00Z");
  assert.equal(tennis.data.setScores.length, 1);
});

test("preserves explicit payouts and rejects inconsistent or unverifiable settlement", () => {
  const football = { sport: "football", market: "1X2", pick: "Casa", odds: 2,
    result: { id: 1, names: ["Alpha", "Bravo"], data: { score: { fulltime: { home: 2, away: 1 } } } } };
  const basketball = { sport: "basketball", market: "Mais de 200 pontos", pick: "Mais de 200", odds: 2, result: { id: 2 } };
  const bet = { stake: 50, potential_return: 200 };
  assert.deepEqual(ticketOutcome(bet, [football, basketball], ["ganha", "anulada"]), { status: "ganha", payout_override: 100 });
  assert.equal(ticketOutcome({ ...bet, potential_return: 205 }, [football, basketball], ["ganha", "anulada"]), null);
  assert.deepEqual(ticketOutcome(bet, [football, basketball], ["perdida", "ganha"]), { status: "ganha", payout_override: null });
  assert.equal(ticketOutcome(bet, [football, basketball], ["ganha", "pendente"]), null);
});

test("rejects web evidence from another date, an ambiguous prediction, or a different score", () => {
  const match = { homeTeam: "HC Tambov", awayTeam: "Buran Voronezh", date: "2026-12-05T23:50:00Z" };
  const source = { source: "Serper", title: "HC Tambov vs Buran Voronezh", snippet: "Dec 5, 2026 — Final: 3-2" };
  assert.equal(confirmsWebScore(source, match, "3-2"), true);
  assert.equal(confirmsWebScore({ ...source, title: "Tambov vs Buran Voronezh" }, match, "3-2"), true);
  assert.equal(confirmsWebScore(source, match, "2-3"), false);
  assert.equal(confirmsWebScore({ ...source, snippet: "Dec 5, 2025 — Final: 3-2" }, match, "3-2"), false);
  assert.equal(confirmsWebScore({ ...source, snippet: "Dec 5, 2026 — Final score prediction: 3-2" }, match, "3-2"), false);
  assert.equal(confirmsWebScore({ ...source, snippet: "2026-12-05 — Final: 3-2" }, match, "12-05"), false);
  assert.equal(confirmsWebScore({ ...source, title: "HC Tambovsk vs Buran Voronezh" }, match, "3-2"), false);
  assert.equal(confirmsWebScore({
    ...source, title: "Тамбов — Буран", snippet: "05.12.2026 — матч завершён 3-2",
  }, { ...match, homeTeam: "Тамбов", awayTeam: "Буран" }, "3-2"), true);
});

test("accepts past scores from result sites without a final label and rejects live or scheduled scores", () => {
  const match = { homeTeam: "HC Tambov", awayTeam: "Buran Voronezh", date: "2026-12-05T18:00:00Z" };
  const now = new Date("2026-12-06T05:00:00Z");
  const source = { source: "Serper", title: "Tambov 3:2 Buran Voronezh", snippet: "December 5, 2026" };
  for (const host of ["flashscore.com.br", "sofascore.com", "aiscore.com", "livescore.com", "vhlru.ru"]) {
    assert.equal(confirmsWebScore({ ...source, url: "https://www." + host + "/game" }, match, "3-2", now), true);
  }
  const flashscore = { ...source, url: "https://www.flashscore.com/game" };
  for (const status of ["Live", "1st Period", "2nd Period", "HT", "Scheduled", "Postponed"]) {
    assert.equal(confirmsWebScore({ ...flashscore, attributes: status }, match, "3-2", now), false, status);
  }
  assert.equal(confirmsWebScore({ ...flashscore, title: "Tambov 3:2 Buran Voronezh live score" }, match, "3-2", now), true);
  assert.equal(confirmsWebScore(flashscore, match, "3-2", new Date("2026-12-04")), false);
  assert.equal(confirmsWebScore({ ...flashscore, url: "https://flashscore.com.example.org/game" }, match, "3-2", now), false);
  assert.equal(confirmsWebScore({ ...flashscore, title: "Tambov vs Buran Voronezh", snippet: "December 5, 2026 at 03:20" },
    match, "03-20", now), false);
  assert.equal(confirmsWebScore({
    ...flashscore, snippet: "December 5, 2026. Toros 4-1 Ryazan.",
  }, match, "4-1", now), false);
  assert.equal(confirmsWebScore({
    ...flashscore, title: "Tambov vs Buran Voronezh", snippet: "December 5, 2026. Toros 4-1 Ryazan.",
  }, match, "4-1", now), false);
  assert.equal(confirmsWebScore({
    ...flashscore, title: "Tambov vs Buran Voronezh", snippet: "December 5, 2026 — 3:2",
  }, match, "3-2", now), true);
  assert.equal(confirmsWebScore({
    ...flashscore, title: "Tambov", snippet: "",
    sitelinks: [{ title: "Tambov 3-2 Buran Voronezh", snippet: "December 5, 2026", url: flashscore.url }],
  }, match, "3-2", now), true);
});

test("validates rendered scores within one day and selects only safe organic match URLs", () => {
  const match = { homeTeam: "HC Tambov", awayTeam: "Buran Voronezh", date: "2026-12-05T23:50:00Z" };
  const now = new Date("2026-12-06T15:00:00Z");
  const url = "https://www.flashscore.com/match/hockey/tambov/buran-voronezh/";
  const source = { source: "Serper", kind: "organic", url, title: "Tambov vs Buran Voronezh", snippet: "December 5, 2026 — Scheduled" };
  const scorecard = "[Buran Voronezh](/team/buran/)\n4 - 2\n[Tambov](/team/tambov/)";
  assert.equal(confirmsWebScore({ ...source, matchPage: scorecard + "\nFINISHED\nDecember 6, 2026" }, match, "2-4", now), true);
  assert.equal(confirmsWebScore({ ...source, matchPage: scorecard + "\nDecember 4, 2026" }, match, "2-4", now), true);
  assert.equal(confirmsWebScore({ ...source, matchPage: scorecard + "\nDecember 7, 2026" }, match, "2-4", now), false);
  assert.equal(confirmsWebScore({
    ...source,
    matchPage: "December 5, 2026\n" + "Menu\n".repeat(6) + scorecard + "\nFINISHED\nDecember 7, 2026",
  }, match, "2-4", now), false);
  assert.equal(confirmsWebScore({ ...source, matchPage: scorecard }, match, "2-4", now), true);
  assert.equal(confirmsWebScore({ ...source, matchPage: scorecard + "\nDecember 6, 2026 — 2nd Period" }, match, "2-4", now), false);
  assert.equal(confirmsWebScore({ ...source, matchPage: scorecard }, match, "4-2", now), false);
  assert.deepEqual(firstMatchPage([
    { ...source, url: "https://www.flashscore.com.example.org/match/hockey/tambov/buran-voronezh/" },
    { ...source, snippet: "December 1, 2026" },
    source,
  ], match, now), { index: 2, url });
  assert.equal(firstMatchPage([{ ...source, matchPage: scorecard }], match, now), null);
  assert.equal(matchPageUrl("https://www.flashscore.com:8443/match/hockey/game"), null);
  assert.equal(matchPageUrl("https://www.sofascore.com/ice-hockey/team/tambov/1"), null);
});

test("gives Jina Reader eight seconds and treats a timeout as missing match text", async (t) => {
  const signal = AbortSignal.abort(new DOMException("Reader timed out", "TimeoutError"));
  const timeout = t.mock.method(AbortSignal, "timeout", () => signal);
  const fetchMock = t.mock.method(globalThis, "fetch", async (_url, options) => {
    options.signal.throwIfAborted();
    assert.fail("Expected the reader to time out");
  });
  assert.equal(await fetchMatchPageText("https://www.sofascore.com/ice-hockey/match/tambov-buran/123"), null);
  assert.deepEqual(timeout.mock.calls.map(({ arguments: args }) => args), [[8_000]]);
  assert.equal(fetchMock.mock.calls[0].arguments[1].signal, signal);
});

test("looks up web scores before Gemini and only settles with matching final evidence", async (t) => {
  const geminiLogs = t.mock.method(console, "log", () => {});
  const geminiErrorLogs = t.mock.method(console, "error", () => {});
  const previousEnv = {
    SERPER_API_KEY: process.env.SERPER_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  process.env.SERPER_API_KEY = "serper-test";
  process.env.GEMINI_API_KEY = "gemini-test";
  t.after(() => {
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const now = new Date("2026-12-06T15:00:00Z");
  const matchDate = "2026-12-06T10:00:00Z";
  const flashscoreUrl = "https://www.flashscore.com/match/hockey/tambov/buran-voronezh/";
  const blockedMatchUrl = "https://www.sofascore.com/ice-hockey/match/mike-november/123";
  const readerUrl = "https://r.jina.ai/" + flashscoreUrl;
  const readerContent = "Title: Tambov vs Buran Voronezh live score\nURL Source: " + flashscoreUrl +
    "\nMarkdown Content:\n\nDecember 5, 2026\n[Tambov](/team/tambov/)\n3 - 2\n" +
    "[Buran Voronezh](/team/buran-voronezh/)\nFINISHED\n\n" + "x".repeat(3200);
  const ticket = (id, title, owner = "user-A") => ({
    id, user_id: owner, updated_at: "2026-12-04T15:00:00Z", status: "pendente", bet_type: "simples",
    sport: "Hóquei", match_date: matchDate, match_title: title, stake: 20, odds: 2.5, potential_return: 50,
    selections: [{ mercado: "Vencedor", palpite: "Mandante", odd: null }],
  });
  const bets = [
    ticket("won", "HC Tambov x Buran Voronezh"),
    ticket("live", "Charlie x Delta"),
    ticket("conflict", "Echo x Foxtrot"),
    ticket("private", "Alpha x Bravo", "user-B"),
    { ...ticket("future", "Alpha x Bravo"), match_date: "2026-12-07T00:00:00Z" },
    ticket("unconfirmed", "Mike x November"),
    {
      ...ticket("mixed", "Múltipla"), bet_type: "multipla", potential_return: 100,
      selections: [
        { partida: "India x Juliet", data_hora: matchDate, esporte: "Tênis", mercado: "Total de games", palpite: "Mais de 22.75", odd: 2 },
        { partida: "HC Tambov x Buran Voronezh", data_hora: matchDate, mercado: "Vencedor", palpite: "Mandante", odd: 2.5 },
      ],
    },
    ticket("quota", "Sierra x Tango"),
    ticket("invalid-json", "Quebec x Romeo"),
    ticket("no-results", "No games x No results"),
  ];
  const updates = [];
  const cache = new Map();
  const searches = [];
  const webSearches = [];

  const fetchMock = t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    const method = options?.method ?? "GET";
    const payload = options?.body && JSON.parse(options.body);
    if (url.hostname === "r.jina.ai") {
      assert.equal(method, "GET");
      assert.equal(options.headers.Accept, "text/plain");
      assert.equal(options.redirect, "error");
      if (url.href === "https://r.jina.ai/" + blockedMatchUrl) return new Response(null, { status: 403 });
      assert.equal(url.href, readerUrl);
      return new Response(readerContent);
    }
    if (url.hostname === "site.api.espn.com") {
      assert.equal(url.pathname, "/apis/site/v2/sports/hockey/nhl/scoreboard");
      assert.equal(url.searchParams.get("dates"), "20261205-20261207");
      const event = (home, away, live) => ({
        name: home + " vs " + away, date: matchDate,
        competitions: [{
          status: { type: { state: live ? "in" : "post", completed: !live } },
          competitors: [away, home].map((team, index) => ({
            homeAway: index === 0 ? "away" : "home", team: { displayName: team }, score: index === 0 ? "2" : "3",
          })),
        }],
      });
      return Response.json({ events: [event("Charlie", "Delta", true), event("Echo", "Foxtrot", false)] });
    }
    if (url.hostname === "google.serper.dev") {
      assert.equal(url.pathname, "/search");
      assert.equal(method, "POST");
      assert.equal(options.headers["X-API-KEY"], "serper-test");
      assert.equal(options.headers["Content-Type"], "application/json");
      assert.equal(payload.num, 8);
      const query = payload.q;
      webSearches.push(query);
      const primary = /^"([^"]+)" "([^"]+)" \("final" OR "FT" OR "score" OR "placar" OR "flashscore"\)$/.exec(query);
      const queryTeams = primary ?? /^(.*?) vs (.*?) (?:ice hockey|tennis) result$/.exec(query);
      assert.ok(queryTeams, query);
      const [, homeTeam, awayTeam] = queryTeams;
      if (homeTeam === "No games") return Response.json({ organic: [] });
      const result = { title: homeTeam + " vs " + awayTeam, link: "https://league.example/results",
        snippet: "Dec 6, 2026 — Final: 3-2" };
      if (!primary) {
        if (homeTeam === "Tambov") return Response.json({ organic: [{
          ...result, link: "https://www.sofascore.com/ice-hockey/match/tambov-buran/123", snippet: "Dec 6, 2026",
          richSnippet: { top: { extensions: ["Tambov vs Buran Voronezh"] } },
          attributes: { competition: "VHL" },
          sitelinks: [{ title: "Match summary", link: "https://www.sofascore.com/ice-hockey/match/tambov-buran/123" }],
        }] });
        if (homeTeam === "Mike") return Response.json({ organic: [{ ...result, snippet: "Dec 6, 2025 — Final: 3-2" }] });
        return Response.json({ organic: [] });
      }
      if (homeTeam === "Mike") return Response.json({
        organic: ["results", "calendar", "news"].map((path) => ({
          ...result, link: path === "results" ? blockedMatchUrl : "https://league.example/" + path,
          snippet: "Dec 6, 2026 — Partida em andamento",
        })),
      });
      if (homeTeam === "India") {
        return Response.json({ answerBox: { title: result.title, link: result.link, answer: result.snippet } });
      }
      if (homeTeam === "Tambov") {
        const preview = { ...result, link: flashscoreUrl, snippet: "Dec 6, 2026 — Prévia do jogo" };
        return Response.json({
          organic: [preview], answerBox: { title: preview.title, answer: preview.snippet },
          sportsResults: { games: [{ title: preview.title, date: "2026-12-06", status: "Scheduled" }] },
        });
      }
      return Response.json({ organic: [result] });
    }
    if (url.hostname === "generativelanguage.googleapis.com") {
      assert.equal(url.pathname, "/v1beta/models/gemini-3.5-flash-lite:generateContent");
      assert.equal(options.headers["x-goog-api-key"], "gemini-test");
      assert.equal(payload.tools, undefined);
      assert.equal(payload.generationConfig?.responseMimeType, undefined);
      assert.equal(payload.generationConfig?.responseSchema, undefined);
      assert.equal(payload.systemInstruction.parts[0].text.split("\n")[0], "Data/hora atual (UTC): 2026-12-06T15:00:00.000Z");
      const { selection, sources } = JSON.parse(payload.contents[0].parts[0].text);
      searches.push(selection);
      const { homeTeam } = selection;
      if (homeTeam === "Mike") {
        assert.ok([3, 4].includes(sources.length));
      } else {
        assert.equal(sources.length, homeTeam === "HC Tambov" ? 4 : 1);
      }
      if (["Charlie", "Echo"].includes(homeTeam)) {
        assert.equal(sources[0].source, "ESPN");
        assert.equal(sources[0].state, homeTeam === "Charlie" ? "live" : "final");
        assert.equal(sources[0].score, "3-2");
      } else {
        assert.equal(sources[0].url, homeTeam === "HC Tambov" ? flashscoreUrl :
          homeTeam === "Mike" ? blockedMatchUrl : "https://league.example/results");
        assert.match(sources[0].snippet, /^Dec 6, 2026 — /);
        assert.equal(sources[0].kind, homeTeam === "India" ? "answerBox" : "organic");
        if (homeTeam === "HC Tambov") {
          assert.equal(sources[1].kind, "answerBox");
          assert.equal(sources[2].kind, "sportsResults");
          assert.equal(JSON.parse(sources[2].snippet).status, "Scheduled");
          assert.equal(sources[3].title, "Tambov vs Buran Voronezh");
          assert.match(sources[3].richSnippet, /Tambov vs Buran Voronezh/);
          assert.match(sources[3].attributes, /VHL/);
          assert.equal(sources[3].sitelinks[0].title, "Match summary");
          assert.equal(sources[0].matchPage, readerContent.slice(0, 3000));
        } else if (homeTeam === "Mike") {
          assert.equal(sources[0].matchPage, undefined);
        }
      }
      if (homeTeam === "Sierra") {
        return Response.json({ error: {
          status: "RESOURCE_EXHAUSTED", message: "Quota exceeded for key gemini-test.",
        } }, { status: 429 });
      }

      const awaitingScore = homeTeam === "Mike" && sources.length === 3;
      const status = awaitingScore ? "pending" : { Charlie: "pending", India: "half_won" }[homeTeam] ?? "won";
      const score = status === "pending" ? "" : "3-2";
      const sourceIndex = homeTeam === "Mike" ? 4 : 1;
      const reason = awaitingScore ? "Placar final ausente." : status === "pending" ?
        "Ao vivo: O jogo está em andamento." : "Final: 3-2. [" + sourceIndex + "] A linha foi confirmada.";
      const part = { text: JSON.stringify({ status, score, reason }) };
      if (homeTeam === "Quebec") part.text = '{"status":"won",}';
      if (homeTeam === "HC Tambov") part.text = "Resultado encontrado:\n```json\n" + part.text + "\n```";
      const candidate = { finishReason: "STOP", content: { parts: [part] } };
      return Response.json({ candidates: [candidate] });
    }
    assert.equal(url.hostname, "supabase.example");
    if (url.pathname.endsWith("/rpc/claim_sports_result")) {
      const prior = cache.get(payload.result_key);
      if (prior) return Response.json({ load: false, payload: prior });
      return Response.json({ load: true, lease: "2026-12-06T15:01:00Z" });
    }
    if (url.pathname.endsWith("/sports_result_cache")) {
      cache.set(url.searchParams.get("cache_key").slice(3), payload.payload);
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith("/bets")) {
      assert.equal(url.searchParams.get("status"), "eq.pendente");
      assert.equal(url.searchParams.get("user_id"), "eq.user-A");
      if (method === "GET") return Response.json(bets.filter((bet) => bet.user_id === "user-A"));
      const id = url.searchParams.get("id").slice(3);
      assert.equal(url.searchParams.get("updated_at"), "eq.2026-12-04T15:00:00Z");
      if (id === "conflict") return Response.json([]);
      updates.push({ id, ...payload });
      return Response.json([{ id }]);
    }
    assert.fail("Unexpected endpoint " + url.pathname);
  });

  const db = createClient("https://supabase.example", "test", { auth: { persistSession: false, autoRefreshToken: false } });
  const simulation = await checkResults({ db, userId: "user-A", now, dryRun: true });
  assert.equal(simulation.checked, 9);
  assert.equal(simulation.settled, 3);
  assert.deepEqual(updates, []);

  const report = await checkResults({ db, userId: "user-A", now });
  assert.equal(report.settled, 2);
  assert.equal(report.errors, 2);
  assert.equal(report.halfWon, 1);
  assert.deepEqual(updates.sort((a, b) => a.id.localeCompare(b.id)), [
    { id: "mixed", status: "meia_ganha", payout_override: 75 },
    { id: "won", status: "ganha", payout_override: null },
  ]);
  assert.equal(report.live[0].id, "live");
  assert.equal(report.live[0].detail, "Gemini: Ao vivo: O jogo está em andamento.");
  const pending = (id) => report.pending.find((bet) => bet.id === id);
  assert.equal(pending("future").reason, "agendada");
  assert.equal(pending("conflict").reason, "registro_alterado");
  assert.equal(pending("unconfirmed").detail, "Gemini: Placar final ausente.");
  assert.equal(pending("no-results").reason, "resultado_final_nao_confirmado");
  assert.equal(pending("quota").detail, "Gemini fallback falhou: HTTP 429 RESOURCE_EXHAUSTED. Quota exceeded for key [chave omitida].");
  assert.match(pending("invalid-json").detail, /^Gemini fallback falhou: O objeto JSON retornado é inválido\. .+/);

  assert.deepEqual(searches.find(({ homeTeam }) => homeTeam === "HC Tambov"), {
    homeTeam: "HC Tambov", awayTeam: "Buran Voronezh", sport: "Hóquei", date: matchDate,
    market: "Vencedor", pick: "Mandante", odd: 2.5,
  });
  assert.deepEqual(searches.find(({ homeTeam }) => homeTeam === "India"), {
    homeTeam: "India", awayTeam: "Juliet", sport: "Tênis", date: matchDate,
    market: "Total de games", pick: "Mais de 22.75", odd: 2,
  });
  assert.equal(searches.length, 8);
  assert.equal(searches.filter(({ homeTeam }) => homeTeam === "Mike").length, 2);
  assert.deepEqual(webSearches.filter((query) => query.includes("Tambov")), [
    '"Tambov" "Buran Voronezh" ("final" OR "FT" OR "score" OR "placar" OR "flashscore")',
    "Tambov vs Buran Voronezh ice hockey result",
  ]);
  assert.deepEqual(webSearches.filter((query) => query.includes("Mike")), [
    '"Mike" "November" ("final" OR "FT" OR "score" OR "placar" OR "flashscore")',
    "Mike vs November ice hockey result",
  ]);
  assert.equal(webSearches.some((query) => query.startsWith("Echo")), false);
  assert.equal(fetchMock.mock.calls.filter(({ arguments: [input] }) => new URL(input).hostname === "site.api.espn.com").length, 1);
  assert.equal(fetchMock.mock.calls.filter(({ arguments: [input] }) => new URL(input).href === readerUrl).length, 1);
  assert.equal(fetchMock.mock.calls.filter(({ arguments: [input] }) => new URL(input).href === "https://r.jina.ai/" + blockedMatchUrl).length, 1);
  assert.ok(fetchMock.mock.calls.every(({ arguments: [input] }) =>
    ["supabase.example", "site.api.espn.com", "google.serper.dev", "generativelanguage.googleapis.com", "r.jina.ai"]
      .includes(new URL(input).hostname)));
  assert.ok(geminiLogs.mock.calls.some(({ arguments: [tag, raw] }) =>
    tag === "[Gemini placar] HTTP 200" && raw.includes("Final: 3-2.")));
  assert.deepEqual(geminiErrorLogs.mock.calls.map(({ arguments: args }) => args), [[
    "[Gemini placar] HTTP 429",
    '{"error":{"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for key [chave omitida]."}}',
  ]]);

  const webSearchCount = webSearches.length;
  delete process.env.SERPER_API_KEY;
  const noSerper = await checkResults({ db, userId: "user-A", now });
  assert.equal(noSerper.pending.find(({ id }) => id === "won")?.detail, "SERPER_API_KEY ausente nas variáveis de ambiente");
  assert.equal(noSerper.pending.find(({ id }) => id === "conflict")?.reason, "registro_alterado");
  assert.equal(webSearches.length, webSearchCount);

  delete process.env.GEMINI_API_KEY;
  const noGemini = await checkResults({ db, userId: "user-A", now });
  assert.equal(noGemini.settled, 0);
  assert.equal(noGemini.pending[0].detail, "Gemini fallback falhou: GEMINI_API_KEY ausente no servidor.");
  assert.equal(searches.length, 8);
});
