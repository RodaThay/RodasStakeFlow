import assert from "node:assert/strict";
import { test } from "node:test";
import { CHART_DAY_END, chartTimeLabel, intradaySeries, weekSeries } from "../src/utils/analytics.js";

test("intraday profit follows settlements in Brasília time and holds the last result until now", () => {
  const now = Date.parse("2026-12-05T16:12:30Z");
  const bets = [
    { status: "perdida", settled_at: "2026-12-05T14:10:50Z", net_profit: -2.25 },
    { status: "ganha", settled_at: "2026-12-05T14:10:15Z", net_profit: 10 },
    { status: "ganha", settled_at: "2026-12-05T02:30:00Z", net_profit: 9 },
    { status: "cashout", created_at: "2026-12-05T14:11:00Z", net_profit: 0.5 },
    { status: "pendente", created_at: "2026-12-05T15:00:00Z", net_profit: 60 },
    { status: "ganha", settled_at: "2026-12-05T23:45:00Z", net_profit: 20 },
  ];
  const points = intradaySeries(bets, now);
  assert.deepEqual(points.map(({ time, current, previous }) => [chartTimeLabel(time), current, previous]), [
    ["00:00", 0, 0], ["11:10", 10, 0], ["11:10", 7.75, 0], ["11:11", 8.25, 0],
    ["13:12", 8.25, 0], ["23:30", null, 9], ["23:59", null, 9],
  ]);
  assert.equal(points.at(-1).time, CHART_DAY_END);
});

test("intraday data includes a zero baseline and a horizontal segment with no settlements", () => {
  const now = Date.parse("2026-12-05T12:00:00Z");
  assert.deepEqual(intradaySeries([], now).map(({ current, previous }) => [current, previous]), [[0, 0], [0, 0], [null, 0]]);
  const points = intradaySeries([{ status: "ganha", settled_at: "2026-12-05T03:00:00Z", net_profit: 15 }], now);
  assert.deepEqual(points.slice(0, 2).map(({ current }) => current), [0, 15]);
});

test("seven days use consecutive Brasília dates and compare with the preceding seven dates", () => {
  const days = new Map([
    ["2026-11-22", { profit: 3 }], ["2026-11-28", { profit: -1 }],
    ["2026-11-29", { profit: 5 }], ["2026-12-01", { profit: -2 }],
    ["2026-12-05", { profit: 8 }], ["2026-12-06", { profit: 40 }],
  ]);
  const series = weekSeries(days, "2026-12-05");
  assert.deepEqual(series.map(({ day }) => day), ["29/11", "30/11", "01/12", "02/12", "03/12", "04/12", "05/12"]);
  assert.deepEqual(series.map(({ current }) => current), [5, 5, 3, 3, 3, 3, 11]);
  assert.deepEqual(series.map(({ previous }) => previous), [3, 3, 3, 3, 3, 3, 2]);
});
