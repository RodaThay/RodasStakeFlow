import { checkResults, settlementClient } from "../src/lib/sports/checkResults.js";

const dryRun = process.argv.includes("--dry-run");

async function run() {
  const db = settlementClient();
  const summary = await checkResults({ db, dryRun, timeoutMs: 230_000 });
  const reasons = {};
  const geminiErrors = new Set();
  for (const { reason, detail } of summary.pending) {
    reasons[reason] = (reasons[reason] ?? 0) + 1;
    if (detail && (reason === "erro_gemini" || reason === "credencial_gemini_ausente")) geminiErrors.add(detail);
  }
  console.log(JSON.stringify({
    dryRun, checked: summary.checked, total: summary.total, settled: summary.settled,
    green: summary.green, red: summary.red, halfWon: summary.halfWon, halfLost: summary.halfLost,
    void: summary.void, cashout: summary.cashout,
    live: summary.live.length, pending: summary.pending.length, errors: summary.errors, reasons,
    ...(geminiErrors.size && { geminiErrors: [...geminiErrors] }),
  }, null, 2));
  if (!dryRun) {
    const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const cleanup = await db.from("sports_result_cache").delete().lt("expires_at", cutoff)
      .abortSignal(AbortSignal.timeout(8_000));
    if (cleanup.error) {
      console.warn("Não foi possível limpar as entradas de cache expiradas.");
      process.exitCode = 1;
    }
  }
  if (summary.errors) process.exitCode = 1;
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
