import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { checkResults } from "../src/lib/sports/checkResults.js";
import { ticketOutcome } from "../src/lib/sports/grading.js";
import { normalizeFixture, providerFor } from "../src/lib/sports/providers.js";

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

test("checks adjacent dates, isolates sessions, leaves live games pending, and uses optimistic updates", async (t) => {
  const previousFetch = globalThis.fetch;
  const previousEnv = { API_SPORTS_KEY: process.env.API_SPORTS_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY };
  process.env.API_SPORTS_KEY = "sports-test";
  process.env.GEMINI_API_KEY = "gemini-test";
  t.after(() => {
    globalThis.fetch = previousFetch;
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const now = new Date("2026-12-06T05:00:00Z");
  const matchDate = "2026-12-05T23:50:00Z";
  const ticket = (id, sport, title, owner = "user-A") => ({
    id, user_id: owner, updated_at: "2026-12-04T15:00:00Z", status: "pendente", bet_type: "simples",
    sport, match_date: matchDate, match_title: title, stake: 20, potential_return: 50,
    selections: [{ mercado: "Vencedor", palpite: "Mandante", odd: null }],
  });
  const bets = [ticket("won", "Hóquei", "Alpha x Bravo"), ticket("live", "Hóquei", "Charlie x Delta"),
    ticket("conflict", "Hóquei", "Echo x Foxtrot"), ticket("private", "Hóquei", "Alpha x Bravo", "user-B")];
  const updates = [];
  const fixtureDays = [];
  const cache = new Map();
  let modelCalls = 0;

  function game(id, names, status) {
    return {
      id, date: "2026-12-06T00:10:00Z", status: { short: status }, scores: { home: 3, away: 2 },
      periods: { overtime: "1-0" }, teams: { home: { name: names[0] }, away: { name: names[1] } },
    };
  }

  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    const method = options?.method ?? "GET";
    const payload = options?.body && JSON.parse(options.body);
    if (url.hostname === "v1.hockey.api-sports.io") {
      const day = url.searchParams.get("date");
      fixtureDays.push(day);
      const rows = day === "2026-12-06" ? [
        game(1, ["Alpha", "Bravo"], "AOT"),
        game(2, ["Charlie", "Delta"], "P3"),
        game(3, ["Echo", "Foxtrot"], "FT"),
      ] : [];
      return Response.json({ response: rows, errors: [] });
    }
    if (url.hostname === "generativelanguage.googleapis.com") {
      assert.match(url.pathname, /gemini-3\.5-flash-lite/);
      modelCalls++;
      const [leg] = JSON.parse(payload.contents[0].parts[0].text);
      assert.equal(leg.result.data.periods.overtime, "1-0");
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"outcomes":[{"selection_index":1,"status":"ganha"}]}' }] } }] });
    }
    if (url.pathname.endsWith("/rpc/claim_sports_result")) {
      const prior = cache.get(payload.result_key);
      if (prior) return Response.json({ load: false, payload: prior });
      return Response.json({ load: true, lease: "2026-12-06T05:01:00Z" });
    }
    if (url.pathname.endsWith("/sports_result_cache")) {
      cache.set(url.searchParams.get("cache_key").slice(3), payload.payload);
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith("/bets")) {
      if (method === "GET") {
        assert.equal(url.searchParams.get("user_id"), "eq.user-A");
        return Response.json(bets.filter((bet) => bet.user_id === "user-A"));
      }
      const id = url.searchParams.get("id").slice(3);
      assert.equal(url.searchParams.get("updated_at"), "eq.2026-12-04T15:00:00Z");
      assert.equal(url.searchParams.get("status"), "eq.pendente");
      assert.equal(url.searchParams.get("user_id"), "eq.user-A");
      if (id === "conflict") return Response.json([]);
      updates.push({ id, ...payload });
      return Response.json([{ id }]);
    }
    assert.fail("Unexpected endpoint " + url.pathname);
  };

  const db = createClient("https://supabase.example", "test", { auth: { persistSession: false, autoRefreshToken: false } });
  const simulation = await checkResults({ db, userId: "user-A", now, dryRun: true });
  assert.equal(simulation.checked, 3);
  assert.equal(simulation.green, 2);
  assert.equal(updates.length, 0);

  const result = await checkResults({ db, userId: "user-A", now });
  assert.equal(result.checked, 3);
  assert.equal(result.green, 1);
  assert.equal(result.live[0].id, "live");
  assert.equal(result.pending.find((bet) => bet.id === "conflict").reason, "registro_alterado");
  assert.deepEqual(updates, [{ id: "won", status: "ganha", payout_override: null }]);
  assert.equal(modelCalls, 2);
  assert.deepEqual(fixtureDays.sort(), ["2026-12-04", "2026-12-05", "2026-12-06"]);
});
