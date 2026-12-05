import assert from "node:assert/strict";
import { test } from "node:test";
import { amountFromUnits, amountWithUnits, formatUnits, getUnitValue, unitDescription } from "../src/utils/units.js";

const bank = { currency: "BRL", initial_balance: "10000.00", current_balance: "12593.48", unit_type: "percentage", unit_value: "1" };

test("percentage units are based exclusively on the opening balance", () => {
  assert.equal(getUnitValue(bank), 100);
  assert.equal(getUnitValue({ ...bank, initial_balance: 0, current_balance: "450" }), null);
  assert.equal(getUnitValue({ ...bank, initial_balance: 0, current_balance: -15 }), null);
  assert.equal(getUnitValue(null), null);
  const smallBank = { ...bank, initial_balance: 100, unit_value: 2, current_balance: 112 };
  assert.equal(getUnitValue(smallBank), 2);
  assert.equal(getUnitValue({ ...smallBank, current_balance: 50 }), 2);
  assert.equal(formatUnits(smallBank.initial_balance, getUnitValue(smallBank)), "50.00u");
});

test("fixed units work independently of bank balances", () => {
  assert.equal(getUnitValue({ ...bank, unit_type: "fixed", unit_value: "25.50", current_balance: 0 }), 25.5);
  assert.equal(getUnitValue({ ...bank, unit_type: "fixed", unit_value: 0 }), null);
});

test("formats signs, rounded values and unavailable conversions", () => {
  assert.equal(formatUnits(bank.current_balance, getUnitValue(bank)), "125.93u");
  assert.equal(formatUnits(100, 100), "1.00u");
  assert.equal(formatUnits(1717, 100, true), "+17.17u");
  assert.equal(formatUnits(-250, 100, true), "-2.50u");
  assert.equal(formatUnits(-0.1, 100, true), "0.00u");
  assert.equal(formatUnits(100, 0), "—");
  assert.equal(formatUnits(null, 100), "—");
});

test("renders cash and units in either order without changing the currency", () => {
  const plain = (value) => value.replace(/\s/g, " ");
  assert.equal(plain(amountWithUnits(bank.current_balance, bank)), "R$ 12.593,48 (125.93u)");
  assert.equal(plain(amountWithUnits(1500, bank, { unitsFirst: true })), "15.00u (R$ 1.500,00)");
  assert.equal(plain(amountWithUnits(2593.48, bank, { showSign: true })), "+R$ 2.593,48 (+25.93u)");
  assert.equal(plain(amountWithUnits(10, null, { currency: "USD" })), "US$ 10,00");
  assert.equal(plain(unitDescription(bank)), "R$ 100,00 (1% da banca)");
});

test("converts units back to money and rounds to the nearest cent", () => {
  assert.equal(amountFromUnits("1.5", 2), 3);
  assert.equal(amountFromUnits("0.5", 2.05), 1.03);
  assert.equal(amountFromUnits("", 2), null);
  assert.equal(amountFromUnits("1.5", null), null);
});
