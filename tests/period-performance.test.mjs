import assert from "node:assert/strict";
import { test } from "node:test";
import { periodPerformance, periodRange, previousPeriodRange } from "../src/utils/analytics.js";

test("compares monthly results against the previous complete month", () => {
  const now = "2026-12-05";
  assert.deepEqual(previousPeriodRange("month", periodRange("month", "", "", now)), ["2026-11-01", "2026-11-30"]);
  assert.deepEqual(previousPeriodRange("previous", periodRange("previous", "", "", now)), ["2026-10-01", "2026-10-31"]);
  assert.deepEqual(previousPeriodRange("custom", ["2026-12-01", "2026-12-03"]), ["2026-11-28", "2026-11-30"]);
  assert.equal(previousPeriodRange("all", ["", ""]), null);
});

test("aggregates results by settlement and tickets by registration in Brasilia time", () => {
  const bets = [
    { stake: 10, odds: 2, net_profit: 10, status: "ganha", created_at: "2026-11-30T20:00:00Z", settled_at: "2026-12-01T18:00:00Z" },
    { stake: 10, odds: 3, net_profit: -10, status: "perdida", created_at: "2026-12-01T18:00:00Z", settled_at: "2026-12-02T02:00:00Z" },
    { stake: 5, odds: 1.8, net_profit: 0, status: "pendente", created_at: "2026-12-01T21:00:00Z" },
    { stake: 5, odds: 2, net_profit: 5, status: "ganha", created_at: "2026-11-30T21:00:00Z", settled_at: "2026-12-01T02:00:00Z" },
  ];
  assert.deepEqual(periodPerformance(bets, ["2026-12-01", "2026-12-01"]),
    { profit: 0, roi: 0, winRate: 50, total: 2, averageOdds: 2.4 });
  assert.deepEqual(periodPerformance(bets, ["", ""]),
    { profit: 5, roi: 20, winRate: 100 * 2 / 3, total: 4, averageOdds: 2.2 });
});
