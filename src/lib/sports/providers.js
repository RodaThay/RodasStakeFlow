import { normalize } from "../../utils/format.js";

const definitions = [
  ["football", "v3.football", "fixtures", "futebol football soccer", "FT AET PEN"],
  ["hockey", "v1.hockey", "games", "hoquei hockey hoqueinogelo icehockey nhl", "FT AOT AP"],
  ["basketball", "v1.basketball", "games", "basquete basquetebol basketball nba", "FT AOT"],
  ["volleyball", "v1.volleyball", "games", "volei voleibol volleyball", "FT AP"],
  ["handball", "v1.handball", "games", "handebol handball", "FT AET AP"],
  ["baseball", "v1.baseball", "games", "baseball beisebol mlb", "FT"],
  ["mma", "v1.mma", "fights", "mma ufc artesmarciaismistas", "FT"],
  ["rugby", "v1.rugby", "games", "rugby rugbi", "FT AET"],
  ["tennis", null, null, "tenis tennis atp wta", "FINISHED"],
];
const byAlias = new Map();
for (const [code, host, endpoint, aliases, finals] of definitions) {
  const provider = { code, host, endpoint, finals: new Set([...finals.split(" "), "FINISHED", "GAMEFINISHED", "MATCHFINISHED", "FIGHTFINISHED"]) };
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
  const date = fixture.date ?? (Number.isFinite(fixture.timestamp) ? new Date(fixture.timestamp * 1000).toISOString() : null);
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

async function requestResults(url, key, signal, tennis = false) {
  const response = await fetch(url, {
    headers: tennis ? {} : { "x-apisports-key": key },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new Error("Falha no provedor de placares.");
  const data = await response.json();
  if (tennis ? Number(data.success) !== 1 || !Array.isArray(data.result) :
    data.error || Object.keys(data.errors ?? {}).length > 0 || !Array.isArray(data.response)) {
    const reason = !tennis && data.errors?.plan ? "data_fora_do_plano" : "erro_placar";
    throw Object.assign(new Error("Placar indisponível no provedor."), { resultReason: reason });
  }
  return tennis ? data.result : data.response;
}

export function hasProviderKey(provider) {
  return Boolean(provider.code === "tennis" ? process.env.API_TENNIS_KEY : process.env.API_SPORTS_KEY);
}

export async function fetchFixtures(provider, day, signal) {
  const tennis = provider.code === "tennis";
  const url = tennis
    ? new URL("https://api.api-tennis.com/tennis/")
    : new URL("https://" + provider.host + ".api-sports.io/" + provider.endpoint);
  url.searchParams.set("timezone", "UTC");
  if (tennis) {
    url.searchParams.set("method", "get_fixtures");
    url.searchParams.set("APIkey", process.env.API_TENNIS_KEY);
    url.searchParams.set("date_start", day);
    url.searchParams.set("date_stop", day);
  } else {
    url.searchParams.set("date", day);
  }
  const rows = await requestResults(url, process.env.API_SPORTS_KEY, signal, tennis);
  return rows.map((row) => normalizeFixture(provider, row)).filter((row) => row.id != null && row.names.length === 2 && row.names.every(normalize));
}

export async function fetchFightResult(id, signal) {
  const url = new URL("https://v1.mma.api-sports.io/fights/results");
  url.searchParams.set("id", String(id));
  const rows = await requestResults(url, process.env.API_SPORTS_KEY, signal);
  const fight = rows.find((row) => String(row.fight?.id) === String(id));
  return fight ? { method: fight.won_type, round: fight.round, time: fight.minute, judges: fight.score, type: fight.sub_type ?? fight.ko_type } : null;
}
