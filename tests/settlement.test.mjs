import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { checkResults } from "../src/lib/sports/checkResults.js";
import { ticketOutcome } from "../src/lib/sports/grading.js";
import { normalizeFixture, providerFor } from "../src/lib/sports/providers.js";
import { confirmsWebScore, searchMatchScoreWeb } from "../src/lib/sports/webScore.js";

function setApiSportsKey(t, value) {
  const previous = process.env.API_SPORTS_KEY;
  if (value === undefined) delete process.env.API_SPORTS_KEY;
  else process.env.API_SPORTS_KEY = value;
  t.after(() => {
    if (previous === undefined) delete process.env.API_SPORTS_KEY;
    else process.env.API_SPORTS_KEY = previous;
  });
}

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
  assert.equal(confirmsWebScore({ ...source, snippet: "Dec 06, 2026 — Final: 3-2" }, match, "3-2"), true);
  assert.equal(confirmsWebScore({ ...source, snippet: "Dec 4, 2026 — Final: 3-2" }, match, "3-2"), false);
  assert.equal(confirmsWebScore({ ...source, snippet: "Dec 16, 2026 — Final: 3-2" }, match, "3-2"), false);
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
  for (const host of ["flashscore.com.br", "aiscore.com", "livescore.com", "vhlru.ru"]) {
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

test("uses each API-Sports endpoint, shares requests and accepts final scores on the next date", async (t) => {
  setApiSportsKey(t, "api-sports-test");
  t.mock.method(console, "info", () => {});
  const cases = [
    ["Futebol", "v3.football", "fixtures", "AET", { home: 0, away: 4 }],
    ["Hóquei", "v1.hockey", "games", "AP", { home: 0, away: 4 }],
    ["Basquete", "v1.basketball", "games", "FT", { home: { total: 0 }, away: { total: 4 } }],
    ["Vôlei", "v1.volleyball", "games", "PEN", { home: 0, away: 4 }],
    ["Handebol", "v1.handball", "games", "AOT", { home: 0, away: 4 }],
  ];
  let active;
  const fetchMock = t.mock.method(globalThis, "fetch", async (input, options) => {
    const [, host, endpoint, status, score] = active;
    const url = new URL(input);
    assert.equal(url.hostname, host + ".api-sports.io");
    assert.equal(url.pathname, "/" + endpoint);
    assert.deepEqual(options.headers, { "x-apisports-key": "api-sports-test" });
    if (url.searchParams.get("date") === "2026-12-05") return Response.json({ response: [], errors: [] });

    const teams = { home: { name: "HK Búran Voronézh" }, away: { name: "SC Támbov" } };
    const event = { id: 7, status: { short: status } };
    const row = endpoint === "fixtures" ? { fixture: event, teams, goals: score } : { ...event, teams, scores: score };
    return Response.json({ response: [row], errors: {} });
  });

  for (const entry of cases) {
    active = entry;
    const [sport, host, endpoint, status] = entry;
    const from = fetchMock.mock.calls.length;
    const scoreboards = new Map();
    const results = await Promise.all(["23:50:00", "20:30:00"].map((time) =>
      searchMatchScoreWeb("HC Tambov", "Buran Voronezh", sport, "2026-12-05T" + time + "-03:00", undefined, scoreboards)));
    for (const { sources: [result] } of results) {
      assert.equal(result.source, "API-Sports");
      assert.equal(result.date, "2026-12-06");
      assert.equal(result.status, status);
      assert.equal(result.title, "HC Tambov 4 - 0 Buran Voronezh (FINAL)");
    }
    assert.deepEqual(fetchMock.mock.calls.slice(from).map(({ arguments: [url] }) => url), [
      "https://" + host + ".api-sports.io/" + endpoint + "?date=2026-12-05",
      "https://" + host + ".api-sports.io/" + endpoint + "?date=2026-12-06",
    ]);
  }
});

test("queries both LiveScore dates and recognizes final status codes", async (t) => {
  setApiSportsKey(t, undefined);
  t.mock.method(console, "info", () => {});
  const date = "2026-12-05T23:50:00-03:00";
  const cases = [
    ["Futebol", "soccer", "FT"], ["Hoquei", "hockey", "AOT"], ["Hóquei", "hockey", "OT"],
    ["Hóquei", "hockey", "SO"], ["Futebol", "soccer", "AP"], ["Basquete", "basketball", "Finished"],
    ["Tênis", "tennis", "Finished"],
  ];
  let eps;
  const fetchMock = t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.deepEqual(options.headers, {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      Accept: "application/json",
      Origin: "https://www.livescore.com",
      Referer: "https://www.livescore.com/",
    });
    return Response.json({ Stages: [
      { Events: [] },
      { Events: [{ Eid: 7, T1: [{ Nm: "HC Támbov" }], T2: [{ Nm: "Buran Voronezh" }], Tr1: 0, Tr2: "4", Eps: eps }] },
    ] });
  });
  for (const [sport, slug, code] of cases) {
    eps = code;
    const from = fetchMock.mock.calls.length;
    const { sources, diagnostics } = await searchMatchScoreWeb("Tambov", "Buran Voronezh", sport, date);
    assert.equal(sources[0].score, "0-4");
    assert.equal(sources[0].title, "Tambov 0 - 4 Buran Voronezh (" + code + ")");
    assert.deepEqual(diagnostics, [
      ...(slug === "tennis" ? [] : ["API-Sports: API_SPORTS_KEY ausente nas variáveis de ambiente"]),
      "LiveScore [" + slug + " 20261205]: HTTP 200, 1 jogos",
      "LiveScore [" + slug + " 20261206]: HTTP 200, 1 jogos",
    ]);
    assert.deepEqual(fetchMock.mock.calls.slice(from).map(({ arguments: [url] }) => url), [
      "https://prod-public-api.livescore.com/v1/api/app/date/" + slug + "/20261205/-3?countryCode=BR&locale=en",
      "https://prod-public-api.livescore.com/v1/api/app/date/" + slug + "/20261206/-3?countryCode=BR&locale=en",
    ]);
  }
});

test("prefers exact LiveScore matches and rejects ambiguous club names or unconfirmed statuses", async (t) => {
  setApiSportsKey(t, undefined);
  t.mock.method(console, "info", () => {});
  const date = "2026-12-06T10:00:00Z";
  const event = (id, opponent, status = "FT", phase) => ({
    Eid: id, T1: [{ Nm: "BK Tambov" }], T2: [{ Nm: opponent }],
    Eps: status, Epr: phase, Tr1: 0, Tr2: 4,
  });
  let matches = [];
  t.mock.method(globalThis, "fetch", async () => Response.json({ Stages: [{ Events: matches }] }));
  const find = () => searchMatchScoreWeb("HC Tambov", "Buran Voronezh", "Hóquei", date);

  matches = [event(1, "HK Buran"), event(2, "Buran Voronezh")];
  assert.equal((await find()).sources[0].participants[1].name, "Buran Voronezh");
  matches = [event(1, "HK Buran"), event(3, "Buran VHL")];
  assert.equal((await find()).sources[0].participants[1].name, "HK Buran");
  matches = [event(1, "Buran VHL"), event(3, "Buran Hockey")];
  assert.deepEqual((await find()).sources, []);
  matches = [event(1, "SC Buran VHL", "ENDED")];
  assert.equal((await find()).sources[0].score, "0-4");
  matches = [event(1, "HK Buran", "Completed", 2)];
  assert.equal((await find()).sources[0].score, "0-4");

  for (const status of ["NS", "1P", "2P", "3P", "HT", "Live", "Postp.", "Canc.", "Unknown"]) {
    matches = [event(1, "HK Buran", status)];
    assert.notEqual((await find()).sources[0].state, "final", status);
  }
  matches = [event(1, "HK Buran", "Postp.", 2)];
  assert.equal((await find()).sources[0].state, "pending");
});

test("looks up web scores before Gemini and only settles with matching final evidence", async (t) => {
  setApiSportsKey(t, "api-sports-test");
  const geminiLogs = t.mock.method(console, "log", () => {});
  const geminiErrorLogs = t.mock.method(console, "error", () => {});
  const sourceWarnings = t.mock.method(console, "warn", () => {});
  const sourceLogs = t.mock.method(console, "info", () => {});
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
  const hockeySchedule = "/v1/api/app/date/hockey/";
  const ticket = (id, title, owner = "user-A") => ({
    id, user_id: owner, updated_at: "2026-12-04T15:00:00Z", status: "pendente", bet_type: "simples",
    sport: "Hóquei", match_date: matchDate, match_title: title, stake: 20, odds: 2.5, potential_return: 50,
    selections: [{ mercado: "Vencedor", palpite: "Mandante", odd: null }],
  });
  const bets = [
    ticket("won", "HC Tambov x Buran Voronezh"),
    { ...ticket("api-won", "Metro x River"), sport: "Futebol" },
    ticket("live", "Charlie x Delta"),
    ticket("conflict", "Echo x Foxtrot"),
    ticket("private", "Alpha x Bravo", "user-B"),
    { ...ticket("future", "Alpha x Bravo"), match_date: "2026-12-07T00:00:00Z" },
    ticket("unconfirmed", "Mike x November"),
    { ...ticket("mobile", "Vítkovice x Plzen"), sport: "Vôlei" },
    { ...ticket("unconfirmed-tennis", "No tennis x No results"), sport: "Tênis" },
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
    if (url.hostname.endsWith(".api-sports.io")) {
      assert.equal(options.headers["x-apisports-key"], "api-sports-test");
      const date = url.searchParams.get("date");
      if (url.hostname === "v3.football.api-sports.io" && date === "2026-12-07") {
        return Response.json({ response: [{
          fixture: { id: 100, status: { short: "PEN" } },
          teams: { home: { name: "FC Metro" }, away: { name: "River" } },
          goals: { home: 3, away: 2 }, score: { fulltime: { home: 2, away: 2 } },
        }] });
      }
      if (url.hostname === "v1.hockey.api-sports.io") {
        if (date === "2026-12-06") return Response.json({ errors: { plan: "Data fora da cobertura do plano" }, response: [] });
        return Response.json({ response: [{
          id: 102, status: { short: "P2" },
          teams: { home: { name: "Mike" }, away: { name: "November" } }, scores: { home: 1, away: 0 },
        }] });
      }
      return Response.json({ response: [] });
    }
    if (url.hostname === "prod-public-api.livescore.com") {
      assert.equal(method, "GET");
      assert.equal(options.headers["User-Agent"], "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36");
      assert.equal(options.headers.Accept, "application/json");
      assert.equal(options.headers.Origin, "https://www.livescore.com");
      assert.equal(options.headers.Referer, "https://www.livescore.com/");
      assert.equal(url.search, "?countryCode=BR&locale=en");
      if (url.pathname.startsWith("/v1/api/app/date/tennis/")) {
        return new Response(null, { status: 403 });
      }
      if (url.pathname === hockeySchedule + "20261207/-3") {
        return Response.json({ Stages: [{ Events: [{
          Eid: 7, T1: [{ Nm: "HK Búran" }], T2: [{ Nm: "SK Támbov" }], Eps: "AOT", Tr1: 2, Tr2: 3,
        }] }] });
      }
      assert.equal(url.pathname, hockeySchedule + "20261206/-3");
      return Response.json({ Stages: [{ Events: [
        { Eid: 1, T1: [{ Nm: "Charlie" }], T2: [{ Nm: "Delta" }], Eps: "OT", Epr: 1, Tr1: 3, Tr2: 2 },
        { Eid: 2, T1: [{ Nm: "Echo" }], T2: [{ Nm: "Foxtrot" }], Eps: "FT", Tr1: 3, Tr2: 2 },
      ] }] });
    }
    if (url.hostname === "www.flashscore.mobi") {
      assert.equal(method, "GET");
      assert.match(options.headers["User-Agent"], /Android.*Mobile/);
      assert.equal(url.searchParams.get("d"), "0");
      assert.equal(url.searchParams.get("s"), "3");
      assert.equal(url.pathname, "/volleyball/");
      return new Response(`<h2>Volleyball &raquo; Today &raquo; Finished</h2><div id="score-data">
        <h4>CZECH REPUBLIC: Extraliga</h4>
        <span>10:00</span> V&#237;tkovice - Plzen <a href="/match/123/" class="fin">2-4ot</a><br />
        <span>2nd Period</span> Mike - November <a href="/match/234/" class="live">1-0</a><br />
        </div>`);
    }
    if (url.hostname === "google.serper.dev") {
      assert.equal(url.pathname, "/search");
      assert.equal(method, "POST");
      assert.equal(options.headers["X-API-KEY"], "serper-test");
      assert.equal(options.headers["Content-Type"], "application/json");
      assert.equal(payload.num, 8);
      const query = payload.q;
      webSearches.push(query);
      const primary = /^"([^"]+)" "([^"]+)" result$/.exec(query);
      const queryTeams = primary ?? /^(.*?) vs (.*?) (?:ice hockey|tennis) result$/.exec(query);
      assert.ok(queryTeams, query);
      const [, homeTeam, awayTeam] = queryTeams;
      if (["No games", "No tennis"].includes(homeTeam)) return Response.json({ organic: [] });
      const result = { title: homeTeam + " vs " + awayTeam, link: "https://league.example/results",
        snippet: "Dec 6, 2026 — Final: 3-2" };
      if (!primary) {
        if (homeTeam === "Mike") return Response.json({ organic: [{ ...result, snippet: "Dec 6, 2025 — Final: 3-2" }] });
        return Response.json({ organic: [] });
      }
      if (homeTeam === "Mike") return Response.json({
        organic: ["results", "calendar", "news"].map((path) => ({
          ...result, link: "https://league.example/" + path,
          snippet: "Dec 6, 2026 — Partida em andamento",
        })),
      });
      if (homeTeam === "India") {
        return Response.json({ answerBox: { title: result.title, link: result.link, answer: "Dec 7, 2026 — Final: 3-2" } });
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
        assert.equal(sources.length, 1);
      }
      if (homeTeam === "Metro") {
        assert.equal(sources[0].source, "API-Sports");
        assert.equal(sources[0].date, "2026-12-07");
        assert.equal(sources[0].title, "Metro 3 - 2 River (FINAL)");
        assert.deepEqual(sources[0].scoreDetails.fulltime, { home: 2, away: 2 });
      } else if (["HC Tambov", "Echo"].includes(homeTeam)) {
        assert.equal(sources[0].source, "LiveScore");
        assert.equal(sources[0].state, "final");
        assert.equal(sources[0].score, "3-2");
        if (homeTeam === "HC Tambov") {
          assert.equal(sources[0].date, "2026-12-07");
          assert.equal(sources[0].title, "HC Tambov 3 - 2 Buran Voronezh (AOT)");
          assert.equal(sources[0].participants[0].side, "away");
        }
      } else if (homeTeam === "Vítkovice") {
        assert.deepEqual(sources, [{
          source: "Flashscore Mobile", url: "https://www.flashscore.mobi/volleyball/?d=0&s=3", date: "2026-12-06",
          state: "final", score: "2-4", snippet: "10:00 Vítkovice - Plzen 2-4ot", completion: "ot",
        }]);
      } else {
        assert.equal(sources[0].url, "https://league.example/results");
        assert.match(sources[0].snippet, homeTeam === "India" ? /^Dec 7, 2026 — / : /^Dec 6, 2026 — /);
        assert.equal(sources[0].kind, homeTeam === "India" ? "answerBox" : "organic");
      }
      if (homeTeam === "Sierra") {
        return Response.json({ error: {
          status: "RESOURCE_EXHAUSTED", message: "Quota exceeded for key gemini-test.",
        } }, { status: 429 });
      }

      const awaitingScore = homeTeam === "Mike" && sources.length === 3;
      const status = awaitingScore ? "pending" : { India: "half_won", Vítkovice: "lost" }[homeTeam] ?? "won";
      const score = status === "pending" ? "" : homeTeam === "Vítkovice" ? "2-4" : "3-2";
      const sourceIndex = homeTeam === "Mike" ? 4 : 1;
      const reason = awaitingScore ? "Placar final ausente." : "Final: " + score + ". [" + sourceIndex + "] A linha foi confirmada.";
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
  assert.equal(simulation.checked, 12);
  assert.equal(simulation.settled, 5);
  assert.deepEqual(updates, []);

  const report = await checkResults({ db, userId: "user-A", now });
  assert.equal(report.settled, 4);
  assert.equal(report.errors, 2);
  assert.equal(report.halfWon, 1);
  assert.deepEqual(updates.sort((a, b) => a.id.localeCompare(b.id)), [
    { id: "api-won", status: "ganha", payout_override: null },
    { id: "mixed", status: "meia_ganha", payout_override: 75 },
    { id: "mobile", status: "perdida", payout_override: null },
    { id: "won", status: "ganha", payout_override: null },
  ]);
  assert.equal(report.live[0].id, "live");
  assert.match(report.live[0].detail, /^LiveScore: OT · API-Sports/);
  const pending = (id) => report.pending.find((bet) => bet.id === id);
  const liveScoreDiagnostics = "LiveScore [hockey 20261206]: HTTP 200, 2 jogos · LiveScore [hockey 20261207]: HTTP 200, 1 jogos";
  const apiSportsDiagnostics = 'API-Sports [hockey 2026-12-06]: HTTP 200, {"plan":"Data fora da cobertura do plano"} · API-Sports [hockey 2026-12-07]: HTTP 200, 1 jogos';
  const mikeDiagnostics = apiSportsDiagnostics + " · API-Sports: partida sem status final (P2) · " + liveScoreDiagnostics;
  assert.equal(pending("future").reason, "agendada");
  assert.equal(pending("conflict").reason, "registro_alterado");
  assert.equal(pending("unconfirmed").detail, "Gemini: Placar final ausente. · " + mikeDiagnostics);
  assert.equal(pending("unconfirmed-tennis").detail,
    "Busca na web: jogo não encontrado ou sem placar final confirmado · LiveScore [tennis 20261206]: HTTP 403 · LiveScore [tennis 20261207]: HTTP 403");
  assert.deepEqual(sourceWarnings.mock.calls.map(({ arguments: args }) => args[0]).sort(), [
    'API-Sports [hockey 2026-12-06]: HTTP 200, {"plan":"Data fora da cobertura do plano"}',
    "LiveScore [tennis 20261206]: HTTP 403", "LiveScore [tennis 20261207]: HTTP 403",
  ]);
  assert.deepEqual(sourceLogs.mock.calls.map(({ arguments: args }) => args[0]).filter((log) => log.startsWith("LiveScore")).sort(),
    liveScoreDiagnostics.split(" · "));
  assert.equal(pending("no-results").reason, "resultado_final_nao_confirmado");
  assert.equal(pending("quota").detail,
    "Gemini fallback falhou: HTTP 429 RESOURCE_EXHAUSTED. Quota exceeded for key [chave omitida]. · " +
    apiSportsDiagnostics + " · API-Sports: partida não localizada · " + liveScoreDiagnostics);
  assert.match(pending("invalid-json").detail, /^Gemini fallback falhou: O objeto JSON retornado é inválido\. .+/);

  assert.deepEqual(searches.find(({ homeTeam }) => homeTeam === "HC Tambov"), {
    homeTeam: "HC Tambov", awayTeam: "Buran Voronezh", sport: "Hóquei", date: matchDate,
    market: "Vencedor", pick: "Mandante", odd: 2.5,
  });
  assert.deepEqual(searches.find(({ homeTeam }) => homeTeam === "India"), {
    homeTeam: "India", awayTeam: "Juliet", sport: "Tênis", date: matchDate,
    market: "Total de games", pick: "Mais de 22.75", odd: 2,
  });
  assert.equal(searches.length, 9);
  assert.equal(searches.filter(({ homeTeam }) => homeTeam === "Mike").length, 2);
  assert.equal(webSearches.some((query) => /Tambov|Charlie|Echo|Vítkovice|Metro/.test(query)), false);
  assert.deepEqual(webSearches.filter((query) => query.includes("Mike")), [
    '"Mike" "November" result',
    "Mike vs November ice hockey result",
  ]);
  const schedules = fetchMock.mock.calls.map(({ arguments: [input] }) => new URL(input))
    .filter((url) => url.hostname === "prod-public-api.livescore.com").map(({ pathname }) => pathname).sort();
  assert.deepEqual(schedules, [
    hockeySchedule + "20261206/-3", hockeySchedule + "20261207/-3",
    "/v1/api/app/date/tennis/20261206/-3", "/v1/api/app/date/tennis/20261207/-3",
  ]);
  assert.ok(fetchMock.mock.calls.every(({ arguments: [input] }) =>
    ["supabase.example", "prod-public-api.livescore.com", "www.flashscore.mobi", "google.serper.dev", "generativelanguage.googleapis.com",
      "v1.hockey.api-sports.io", "v1.volleyball.api-sports.io", "v3.football.api-sports.io"]
      .includes(new URL(input).hostname)));
  assert.equal(fetchMock.mock.calls.filter(({ arguments: [input] }) => new URL(input).hostname === "www.flashscore.mobi").length, 1);
  assert.ok(geminiLogs.mock.calls.some(({ arguments: [tag, raw] }) =>
    tag === "[Gemini placar] HTTP 200" && raw.includes("Final: 3-2.")));
  assert.deepEqual(geminiErrorLogs.mock.calls.map(({ arguments: args }) => args), [[
    "[Gemini placar] HTTP 429",
    '{"error":{"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for key [chave omitida]."}}',
  ]]);

  const webSearchCount = webSearches.length;
  delete process.env.SERPER_API_KEY;
  const noSerper = await checkResults({ db, userId: "user-A", now });
  assert.equal(noSerper.pending.find(({ id }) => id === "unconfirmed")?.detail,
    "SERPER_API_KEY ausente nas variáveis de ambiente · " + mikeDiagnostics);
  assert.equal(noSerper.pending.find(({ id }) => id === "conflict")?.reason, "registro_alterado");
  assert.equal(webSearches.length, webSearchCount);

  delete process.env.GEMINI_API_KEY;
  const noGemini = await checkResults({ db, userId: "user-A", now });
  assert.equal(noGemini.settled, 0);
  assert.equal(noGemini.pending[0].detail, "Gemini fallback falhou: GEMINI_API_KEY ausente no servidor.");
  assert.equal(searches.length, 9);
});
