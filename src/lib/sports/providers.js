import { normalize } from "../../utils/format.js";

const definitions = [
  ["football", "futebol football soccer", "FT AET PEN"],
  ["hockey", "hoquei hockey hoqueinogelo icehockey nhl", "FT AOT AP"],
  ["basketball", "basquete basquetebol basketball nba", "FT AOT"],
  ["volleyball", "volei voleibol volleyball", "FT AP"],
  ["handball", "handebol handball", "FT AET AP"],
  ["baseball", "baseball beisebol mlb", "FT"],
  ["mma", "mma ufc artesmarciaismistas", "FT"],
  ["rugby", "rugby rugbi", "FT AET"],
  ["tennis", "tenis tennis atp wta", "FINISHED"],
];
const byAlias = new Map();
for (const [code, aliases, finals] of definitions) {
  const provider = { code, finals: new Set([...finals.split(" "), "FINISHED", "GAMEFINISHED", "MATCHFINISHED", "FIGHTFINISHED"]) };
  for (const alias of aliases.split(" ")) byAlias.set(alias, provider);
}
export const providerFor = (sport) => byAlias.get(normalize(sport));

const liveCodes = new Set(["1H", "2H", "HT", "ET", "BT", "P", "PT", "OT", "LIVE", "INPLAY", "INPROGRESS", "EOR", "PLAYING"]);
const scheduledCodes = new Set(["NS", "TBD", "NOTSTARTED", "SCHEDULED", "PF", "IN", ""]);
const voidCodes = new Set(["CANC", "CANCELLED", "CANCELED", "POST", "PST", "POSTPONED"]);
const breakCodes = new Set(["ABD", "ABDND", "SUSP", "INTR", "INT", "WO", "AWD", "AW", "RETIRED", "WALKOVER", "DEFAULTED"]);

function stateFor(provider, status) {
  const code = normalize(status).toUpperCase();
  if (provider.finals.has(code)) return "finished";
  if (voidCodes.has(code)) return "void";
  if (breakCodes.has(code)) return "interrupted";
  if (scheduledCodes.has(code)) return "scheduled";
  if (liveCodes.has(code) || /^(?:P|Q|IN|SET|S)[1-9][0-9]*$/.test(code) || /^[1-5](?:ST|ND|RD|TH)SET$/.test(code)) return "live";
  return "unknown";
}

function namesFromFighters(value) {
  const entries = Array.isArray(value) ? value : [value?.first ?? value?.home, value?.second ?? value?.away];
  return entries.map((entry) => ({
    name: entry?.name,
    won: entry?.winner === true,
  }));
}

export function normalizeFixture(provider, row) {
  const { code } = provider;
  if (code === "tennis") {
    const time = /^\d{2}:\d{2}$/.test(row.event_time ?? "") ? row.event_time : null;
    return {
      id: row.event_key, date: time ? row.event_date + "T" + time + ":00Z" : null, day: row.event_date,
      names: [row.event_first_player, row.event_second_player],
      status: row.event_status, state: stateFor(provider, row.event_status),
      data: { winner: row.event_winner, sets: row.event_final_result, setScores: row.scores },
    };
  }

  const fixture = row.fixture ?? row;
  const status = fixture.status?.short ?? fixture.status?.long ?? fixture.status;
  const start = new Date(fixture.timestamp * 1000);
  const date = fixture.date ?? (Number.isFinite(fixture.timestamp) && Number.isFinite(start.valueOf()) ? start.toISOString() : null);
  const fighters = code === "mma" ? namesFromFighters(row.fighters) : null;
  return {
    id: fixture.id, date, day: /^\d{4}-\d{2}-\d{2}/.exec(date ?? "")?.[0],
    names: fighters ? fighters.map((fighter) => fighter.name) : [row.teams?.home?.name, row.teams?.away?.name],
    status, state: stateFor(provider, status),
    data: fighters ? { winners: fighters.filter((fighter) => fighter.won).map((fighter) => fighter.name) } : {
      score: row.scores ?? row.score,
      goals: row.goals,
      periods: row.periods,
      winner: row.teams?.home?.winner === true ? "home" : row.teams?.away?.winner === true ? "away" : null,
    },
  };
}
