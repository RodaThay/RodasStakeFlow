import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeTicket, responseSchema } from "../src/lib/gemini/ticket.js";
import { ticketOutcome } from "../src/lib/sports/grading.js";
import { normalizeFixture, providerFor } from "../src/lib/sports/providers.js";
import { settledDays } from "../src/utils/analytics.js";
import { explicitReturn, netProfit, STATUSES } from "../src/utils/bets.js";

const bet = { bet_type: "simples", stake: 100, odds: 1.8, potential_return: 215 };
const data = { ...bet, is_ticket: true };

test("prices every status and extracts only an executed cashout", () => {
  const pairs = { pendente: 0, ganha: 115, perdida: -100, meia_ganha: 40, meia_perdida: -50, anulada: 0, cashout: -25 };
  for (const [status, value] of Object.entries(pairs)) {
    assert.equal(netProfit({ ...bet, status, payout_override: 75 }), value);
    assert.equal(normalizeTicket({ ...data, status, cashout_value: 75 }).net_profit, value);
  }
  assert.equal(netProfit({ ...bet, stake: 0.01, status: "meia_perdida" }), -0.01);
  assert.equal(netProfit({ ...bet, status: "cashout" }), null);
  assert.equal(normalizeTicket({ ...data, status: "cashout", cashout_value: 0 }).payout_override, 0);
  assert.equal(normalizeTicket({ ...data, status: "pendente", cashout_value: 75 }).cashout_value, null);
  assert.equal(normalizeTicket({ ...data, status: "cashout" }).net_profit, null);
  assert.deepEqual(responseSchema.properties.status.enum, Object.keys(STATUSES));
  assert.ok(!responseSchema.required.includes("cashout_value"));
  assert.equal(explicitReturn(bet), true);
  assert.equal(explicitReturn({ ...bet, potential_return: 180 }), false);
  assert.equal(explicitReturn({ ...bet, potential_return: 180, potential_return_explicit: true }), true);
});

function football(market, pick, home, away, id = 1, odds = 2) {
  return { sport: "football", market, pick, odds, result: {
    id, state: "finished", names: ["Alpha", "Bravo"],
    data: { score: { fulltime: { home, away }, extratime: { home: 9, away: 9 } } },
  } };
}

test("validates adjacent half-lines, draw no bet and the regulation score", () => {
  const cases = [
    [football("Handicap Asiático", "Alpha -0,25", 0, 0), "meia_perdida", "meia_ganha"],
    [football("Handicap Asiático", "Bravo +0.25", 0, 0), "meia_ganha", "ganha"],
    [football("Handicap Asiático", "Alpha −0.75", 1, 0), "meia_ganha", "perdida"],
    [football("Handicap 0.0", "Alpha", 0, 0), "anulada", "meia_ganha"],
    [football("Empate Anula", "Alpha", 1, 1), "anulada", "perdida"],
    [football("Total asiático de gols", "Mais de 2,25", 1, 1), "meia_perdida", "ganha"],
    [football("Linha de gols asiática", "Under 2.75", 2, 1), "meia_perdida", "anulada"],
    [football("Total de gols", "Over 2.75", 2, 1), "meia_ganha", "ganha"],
    [football("Total de gols", "Over 2.0", 1, 1), "anulada", "perdida"],
  ];
  for (const [leg, expected, incorrect] of cases) {
    assert.deepEqual(ticketOutcome(bet, [leg], [expected]), { status: expected, payout_override: null });
    assert.deepEqual(ticketOutcome(bet, [leg], [incorrect]), { status: expected, payout_override: null });
    assert.deepEqual(ticketOutcome(bet, [leg], undefined), { status: expected, payout_override: null });
  }
});

test("multiplies partial returns and voids, protects unknown payouts and rejects score-based cashout", () => {
  const legs = [
    football("Total de gols", "Over 2.75", 2, 1, 1, 1.8),
    football("Resultado final", "Alpha", 1, 0, 2, 2),
    football("Empate Anula", "Alpha", 1, 1, 3, 1.6),
  ];
  const multi = { stake: 100, bet_type: "multipla", potential_return: 576 };
  const outcome = ticketOutcome(multi, legs, ["meia_ganha", "ganha", "anulada"]);
  assert.deepEqual(outcome, { status: "meia_ganha", payout_override: 280 });
  assert.equal(netProfit({ ...multi, ...outcome }), 180);
  assert.equal(ticketOutcome({ ...multi, potential_return: 580 }, legs, ["meia_ganha", "ganha", "anulada"]), null);
  assert.equal(ticketOutcome(bet, [legs[1]], ["cashout"]), null);
  assert.deepEqual(ticketOutcome(multi, [football("Resultado final", "Alpha", 0, 1)], ["perdida"], true),
    { status: "perdida", payout_override: null });
});

test("requires an official void status and groups each calendar badge", () => {
  const provider = providerFor("Futebol");
  assert.equal(normalizeFixture(provider, { fixture: { status: { short: "PST" } } }).state, "void");
  assert.equal(normalizeFixture(provider, { fixture: { status: { short: "CANC" } } }).state, "void");
  assert.equal(normalizeFixture(provider, { fixture: { status: { short: "SUSP" } } }).state, "interrupted");
  const cancelled = { ...football("Resultado final", "Alpha", 1, 0), result: { state: "void" } };
  assert.deepEqual(ticketOutcome(bet, [cancelled], ["anulada"]), { status: "anulada", payout_override: null });
  assert.deepEqual(ticketOutcome(bet, [cancelled], ["ganha"]), { status: "anulada", payout_override: null });

  const statuses = ["meia_ganha", "meia_perdida", "anulada", "cashout"];
  const date = "2026-12-05T20:00:00Z";
  const day = settledDays(statuses.map((status) => ({ status, settled_at: date, net_profit: 0 }))).get("2026-12-05");
  assert.deepEqual(day.statuses, { meia_ganha: 1, meia_perdida: 1, anulada: 1, cashout: 1 });
});
