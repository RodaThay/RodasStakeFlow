import { STATUSES } from "./bets.js";

export function downloadBets(bets, bookmakers, currency) {
  const escape = (value) => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const rows = [["Bilhete", "Casa", "Esporte", "Competição", "Tipster", "Registro", "Data do jogo", "Status", "Moeda", "Stake", "Odd", "Retorno potencial", "Lucro líquido", "Seleções", "Notas"]];
  for (const bet of bets) {
    rows.push([bet.match_title, bookmakers.find((house) => house.id === bet.bookmaker_id)?.name ?? bet.bookmaker_raw,
      bet.sport, bet.competition, bet.tipster, bet.created_at, bet.match_date, STATUSES[bet.status], currency,
      bet.stake, bet.odds, bet.potential_return, bet.net_profit, JSON.stringify(bet.selections), bet.notes]);
  }
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((row) => row.map(escape).join(";")).join("\r\n")],
    { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "rodasflow-apostas.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
