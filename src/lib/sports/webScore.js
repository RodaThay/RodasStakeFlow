import { shiftDay } from "../../utils/analytics.js";
import { normalize } from "../../utils/format.js";
import { normalizeFixture, providerFor } from "./providers.js";

const espnLeagues = new Map([
  ["baseball", "baseball/mlb"],
  ["rugby", "rugby/270559"],
  ["mma", "mma/ufc"],
  ["futebolamericano", "football/nfl"],
  ["nfl", "football/nfl"],
]);
const espnHost = "https://site.api.espn.com";
const apiSportsEndpoints = new Map([
  ["football", "https://v3.football.api-sports.io/fixtures"],
  ["hockey", "https://v1.hockey.api-sports.io/games"],
  ["basketball", "https://v1.basketball.api-sports.io/games"],
  ["volleyball", "https://v1.volleyball.api-sports.io/games"],
  ["handball", "https://v1.handball.api-sports.io/games"],
]);
const apiSportsFootballFinals = new Set(["FT", "AET", "PEN"]);
const apiSportsGameFinals = new Set(["FT", "AOT", "AP", "PEN"]);
const liveScoreSlugs = new Map([
  ["football", "soccer"], ["hockey", "hockey"], ["basketball", "basketball"], ["tennis", "tennis"],
]);
const liveScoreHeaders = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  Accept: "application/json",
  Origin: "https://www.livescore.com",
  Referer: "https://www.livescore.com/",
};
const liveScoreFinals = new Set(["FT", "AOT", "AET", "AP", "OT", "SO", "FINISHED", "FULL TIME", "FINAL", "ENDED"]);
const liveScoreScheduled = /^(?:NS|NOT STARTED|SCHED\.?|SCHEDULED)$/;
const liveScoreInPlay = /^(?:LIVE|HT|[12]H|P[1-3]|[1-3]P|BT|[1-5](?:ST|ND|RD|TH) (?:SET|PERIOD)|SET [1-5]|\d+(?:\+\d+)?['’]?)$/;
const liveScoreInterrupted = /^(?:POSTP\.?|POSTPONED|CANC\.?|CANCELLED|CANCELED|SUSP\.?|SUSPENDED|ABANDONED)$/;
const genericClubWords = new Set(["atletico", "athletic", "city", "dinamo", "dynamo", "inter", "lokomotiv", "real", "sporting", "united"]);
const esportsAliases = new Set(["esports", "cs", "cs2", "csgo", "counterstrike", "lol", "leagueoflegends", "valorant"]);
const mobileRoutes = new Map([
  ["football", "/"], ["hockey", "/hockey/"], ["basketball", "/basketball/"],
  ["tennis", "/tennis/"], ["volleyball", "/volleyball/"], ["handball", "/handball/"],
  ["baseball", "/baseball/"], ["rugby", "/rugby-union/"], ["futebolamericano", "/american-football/"],
  ["nfl", "/american-football/"], ["esports", "/esports/"],
]);
const mobileHeaders = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  Accept: "text/html",
  "Accept-Language": "en-US,en;q=0.9",
};
const englishSports = new Map([
  ["football", "soccer"], ["hockey", "ice hockey"], ["volleyball", "volleyball"],
  ["mma", "mixed martial arts"], ["futebolamericano", "American football"], ["nfl", "American football"],
  ["esports", "esports"],
]);
const finalLabel = /(?:\b(?:final(?:izado|izada)?|finished|full[ -]?time|FT|encerrad[oa]|terminad[oa])\b|(?<!\p{L})(?:заверш[её]н[ао]?|окончен[ао]?)(?!\p{L}))/iu;
const nonFinalLabel = /\b(?:live(?!\s+scores?\b)|[123](?:st|nd|rd)\s+period|HT|in progress|scheduled|postponed|cancelled|canceled|suspended|ao vivo|em andamento|agendad[oa]|adiad[oa])\b/i;
const scorePattern = /\b(\d{1,3})\s*[-–—:]\s*(\d{1,3})\b/g;
const dateFormatters = ["en-US", "en-GB", "pt-BR", "ru-RU"].flatMap((locale) =>
  ["short", "long"].map((month) => new Intl.DateTimeFormat(locale, {
    day: "numeric", month, year: "numeric", timeZone: "UTC",
  })));

const normalizeWords = (value) => String(value ?? "").normalize("NFD")
  .replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const normalizeParticipant = (value) => normalizeWords(value).replaceAll(" ", "");
const cleanClubName = (name) => name.trim().replace(/^(?:(?:HC|HK|FC|SC|SK|BK|AC|EC)[.\s-]+)+(?=\S)/i, "");

async function request(url, signal, options) {
  const timeout = AbortSignal.timeout(6_000);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store", redirect: "error", ...options,
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new Error("HTTP " + response.status);
  }
  return response;
}

function ticketDay(date) {
  return /^\d{4}-\d{2}-\d{2}/.exec(date)?.[0] ?? new Date(date).toISOString().slice(0, 10);
}

async function apiSportsMatch(homeTeam, awayTeam, provider, date, key, signal, scoreboards) {
  if (!key) return { diagnostics: ["API-Sports: API_SPORTS_KEY ausente nas variáveis de ambiente"] };

  const sport = provider.code;
  const endpoint = apiSportsEndpoints.get(sport);
  const day = ticketDay(date);
  const schedules = await Promise.all([day, shiftDay(day, 1)].map(async (eventDay) => {
    const url = endpoint + "?date=" + eventDay;
    const prefix = "API-Sports [" + sport + " " + eventDay + "]: ";
    if (!scoreboards.has(url)) {
      scoreboards.set(url, request(url, signal, { headers: { "x-apisports-key": key } }).then(async (response) => {
        const data = await response.json().catch(() => null);
        if (Object.keys(data?.errors ?? {}).length) {
          throw new Error("HTTP " + response.status + ", " + JSON.stringify(data.errors));
        }
        if (!Array.isArray(data?.response)) throw new Error("HTTP " + response.status + ", resposta sem lista de jogos");
        const diagnostic = prefix + "HTTP " + response.status + ", " + data.response.length + " jogos";
        console.info(diagnostic);
        return { rows: data.response, diagnostic };
      }).catch((error) => {
        const cause = error.cause?.code;
        const message = error.message.replaceAll(key, "[chave omitida]").slice(0, 300);
        const diagnostic = prefix + message + (cause ? " (" + cause + ")" : "");
        console.warn(diagnostic);
        return { rows: [], diagnostic };
      }));
    }
    const { rows, diagnostic } = await scoreboards.get(url);
    return { rows, eventDay, url, diagnostic };
  }));

  const diagnostics = schedules.map(({ diagnostic }) => diagnostic);
  const teams = [homeTeam, awayTeam].map((name) => normalizeParticipant(cleanClubName(name)));
  const football = sport === "football";
  const finals = football ? apiSportsFootballFinals : apiSportsGameFinals;
  const matches = new Map();
  for (const { rows, eventDay, url } of schedules) {
    for (const [index, row] of rows.entries()) {
      if (!row || typeof row !== "object") continue;
      const fixture = normalizeFixture(provider, row);
      const names = fixture.names.map((name) => typeof name === "string" ? normalizeParticipant(cleanClubName(name)) : "");
      const direct = teams.every((team, side) => team === names[side]);
      const reverse = teams.every((team, side) => team === names[1 - side]);
      if (direct === reverse) continue;
      const status = String(fixture.status ?? "").trim().toUpperCase();
      const id = fixture.id == null ? eventDay + ":" + index : String(fixture.id);
      const prior = matches.get(id);
      if (prior && finals.has(prior.status) && !finals.has(status)) continue;
      matches.set(id, { fixture, status, reverse, eventDay, url });
    }
  }

  if (matches.size !== 1) {
    diagnostics.push(matches.size ? "API-Sports: mais de uma partida compatível" : "API-Sports: partida não localizada");
    return { diagnostics };
  }
  const { fixture, status, reverse, eventDay, url } = matches.values().next().value;
  if (!finals.has(status)) {
    diagnostics.push("API-Sports: partida sem status final (" + (status || "desconhecido") + ")");
    return { diagnostics };
  }

  const rawScore = football ? fixture.data.goals : fixture.data.score;
  const score = [rawScore?.home, rawScore?.away].map((value) => value?.total ?? value);
  if (!score.every((value) => /^\d+$/.test(value ?? ""))) {
    diagnostics.push("API-Sports: placar final incompleto (" + status + ")");
    return { diagnostics };
  }
  const [home, away] = reverse ? [...score].reverse() : score;
  return {
    match: {
      source: "API-Sports", url, date: fixture.date ?? eventDay, status, state: "final", score: home + "-" + away,
      title: homeTeam + " " + home + " - " + away + " " + awayTeam + " (FINAL)",
      participants: fixture.names.map((name, index) => ({ name, side: index === 0 ? "home" : "away", score: score[index] })),
      scoreDetails: fixture.data.score, periods: fixture.data.periods,
    },
    diagnostics,
  };
}

function liveScoreTeamMatch(team, name) {
  const fullName = typeof team?.[0]?.Nm === "string" ? normalizeWords(cleanClubName(team[0].Nm)) : "";
  if (!fullName || !name) return 0;
  if (fullName === name) return 3;

  const squad = /\b(?:w|women|feminino|feminina|reserves?|u\d{2}|ii|iii)\b/g;
  if (String(fullName.match(squad)) !== String(name.match(squad))) return 0;
  if ((" " + fullName + " ").includes(" " + name + " ") || (" " + name + " ").includes(" " + fullName + " ")) return 2;

  const [mainWord] = name.split(" ");
  const clubSuffix = /\b(?:city|united)\b/;
  const nameSuffix = name.match(clubSuffix)?.[0];
  const resultSuffix = fullName.match(clubSuffix)?.[0];
  if (nameSuffix && resultSuffix && nameSuffix !== resultSuffix) return 0;
  return mainWord.length >= 3 && !genericClubWords.has(mainWord) && fullName.startsWith(mainWord + " ") ? 1 : 0;
}

function liveScoreIsFinal(event) {
  const code = String(event.Eps ?? "").trim().toUpperCase();
  return Boolean(code) && Number(event.Epr) !== 1 &&
    !liveScoreScheduled.test(code) && !liveScoreInPlay.test(code) && !liveScoreInterrupted.test(code) &&
    (liveScoreFinals.has(code) || Number(event.Epr) === 2);
}

async function liveScoreMatch(homeTeam, awayTeam, slug, date, signal, scoreboards) {
  const day = ticketDay(date);
  const schedules = await Promise.all([day, shiftDay(day, 1)].map(async (eventDay) => {
    const yyyymmdd = eventDay.replaceAll("-", "");
    const prefix = "LiveScore [" + slug + " " + yyyymmdd + "]: ";
    const url = "https://prod-public-api.livescore.com/v1/api/app/date/" + slug + "/" + yyyymmdd + "/-3?countryCode=BR&locale=en";
    if (!scoreboards.has(url)) {
      scoreboards.set(url, request(url, signal, { headers: liveScoreHeaders }).then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!Array.isArray(data?.Stages)) throw new Error("HTTP " + response.status + ", resposta sem lista de estágios");
        const events = data.Stages.flatMap((stage) => Array.isArray(stage?.Events) ? stage.Events : []);
        const diagnostic = prefix + "HTTP " + response.status + ", " + events.length + " jogos";
        console.info(diagnostic);
        return { events, diagnostic };
      }).catch((error) => {
        const cause = error.cause?.code;
        const diagnostic = prefix + error.message + (cause ? " (" + cause + ")" : "");
        console.warn(diagnostic);
        return { events: [], diagnostic };
      }));
    }
    const { events, diagnostic } = await scoreboards.get(url);
    return { matches: events.map((event) => ({ event, url, eventDay })), diagnostic };
  }));
  const diagnostics = schedules.map(({ diagnostic }) => diagnostic).filter(Boolean);

  const home = normalizeWords(cleanClubName(homeTeam));
  const away = normalizeWords(cleanClubName(awayTeam));
  function matchStrength(event, first, second) {
    const homeMatch = liveScoreTeamMatch(event?.T1, first);
    const awayMatch = liveScoreTeamMatch(event?.T2, second);
    return homeMatch && awayMatch ? homeMatch + awayMatch : 0;
  }
  const matches = new Map();
  for (const [index, { event, url, eventDay }] of schedules.flatMap(({ matches }) => matches).entries()) {
    const direct = matchStrength(event, home, away);
    const reverse = matchStrength(event, away, home);
    if (direct === reverse) continue;
    const strength = Math.max(direct, reverse);
    const id = event.Eid == null ? "row:" + index : String(event.Eid);
    const prior = matches.get(id);
    if (prior && (prior.strength > strength || liveScoreIsFinal(prior.event) && !liveScoreIsFinal(event))) continue;
    matches.set(id, { event, url, eventDay, reverse: reverse > direct, strength });
  }
  const ranked = [...matches.values()].sort((a, b) => b.strength - a.strength);
  if (!ranked[0] || ranked[0].strength === ranked[1]?.strength) return { diagnostics };

  const { event, url, eventDay, reverse } = ranked[0];
  const status = String(event.Eps ?? "").trim();
  const code = status.toUpperCase();
  const isLive = Number(event.Epr) === 1 || liveScoreInPlay.test(code);
  if (!code && !isLive) return { diagnostics };
  if (!liveScoreIsFinal(event)) {
    const state = isLive ? "inprogress" : liveScoreScheduled.test(code) ? "notstarted" : "pending";
    return { match: { source: "LiveScore", state, status }, diagnostics };
  }

  const participants = [
    { name: event.T1[0].Nm, side: "home", score: event.Tr1, halftime: event.Trh1, regulation: event.Tr1OR },
    { name: event.T2[0].Nm, side: "away", score: event.Tr2, halftime: event.Trh2, regulation: event.Tr2OR },
  ];
  if (reverse) participants.reverse();
  const scores = participants.map(({ score }) => score);
  if (!scores.every((score) => /^\d+$/.test(score ?? ""))) return { diagnostics };

  const match = {
    source: "LiveScore", url, date: eventDay, status, state: "final", score: scores.join("-"), participants,
    title: homeTeam + " " + scores[0] + " - " + scores[1] + " " + awayTeam + " (" + status + ")",
  };
  return { match, diagnostics };
}

const htmlEntities = { amp: "&", nbsp: " ", quot: '"', apos: "'", ndash: "–", mdash: "—", raquo: "»" };

function mobileText(html) {
  return html.replace(/<\/span\s*>/gi, " ").replace(/<[^>]*>/g, "").replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
    if (name.startsWith("#")) {
      const code = name[1]?.toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return Object.hasOwn(htmlEntities, name.toLowerCase()) ? htmlEntities[name.toLowerCase()] : entity;
  }).replace(/\s+/g, " ").trim();
}

async function flashscoreMobile(homeTeam, awayTeam, route, date, now, signal, scoreboards) {
  const day = new Date(date).toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  const offset = day === today ? 0 : day === shiftDay(today, -1) ? -1 : null;
  if (offset === null) return null;

  const url = "https://www.flashscore.mobi" + route + "?d=" + offset + "&s=3";
  if (!scoreboards.has(url)) {
    scoreboards.set(url, request(url, signal, { headers: mobileHeaders }).then((response) => response.text()).catch(() => null));
  }
  const html = await scoreboards.get(url);
  if (!html) return null;
  const heading = /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/gi;
  const dayLabel = offset === 0 ? "Today" : "Yesterday";
  if (![...html.matchAll(heading)].some(([, label]) => normalizeWords(mobileText(label)).endsWith(dayLabel.toLowerCase() + " finished"))) return null;

  const teams = [homeTeam, awayTeam].map((name) => normalizeParticipant(cleanClubName(name)));
  const matches = new Map();
  const content = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
  for (const row of content.split(/<br\b[^>]*>|<\/(?:h[1-6]|div|li|tr)>/gi)) {
    const link = /<a\b[^>]*\bhref=["'](\/match\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(row);
    if (!link) continue;
    const line = mobileText(row.slice(0, link.index));
    if (nonFinalLabel.test(mobileText(row))) continue;
    const names = line.replace(/^\d{1,2}:\d{2}\s*/, "").split(/\s+[-–—]\s+/).map((name) => normalizeParticipant(cleanClubName(name)));
    if (names.length !== 2) continue;
    const direct = teams.every((team, index) => team === names[index]);
    const reverse = teams.every((team, index) => team === names[1 - index]);
    const score = /^(\d+)[-:](\d+)(?:\s*(ot|pen|aet))?$/i.exec(mobileText(link[2]).replace(/\s*([-:])\s*/g, "$1"));
    if (direct === reverse || !score) continue;
    matches.set(link[1], {
      source: "Flashscore Mobile", url, date: day, state: "final",
      score: reverse ? score[2] + "-" + score[1] : score[1] + "-" + score[2],
      snippet: mobileText(row), completion: score[3],
    });
  }
  return matches.size === 1 ? matches.values().next().value : null;
}

function espnCompetitor(competitor, name) {
  const team = competitor?.team ?? competitor?.athlete;
  return [team?.displayName, team?.shortDisplayName, team?.name].some((value) => normalizeParticipant(value) === name);
}

async function espnScore(homeTeam, awayTeam, league, date, signal, scoreboards) {
  const time = Date.parse(date);
  const day = new Date(time).toISOString().slice(0, 10);
  const range = [shiftDay(day, -1), shiftDay(day, 1)].map((value) => value.replaceAll("-", "")).join("-");
  const url = new URL("/apis/site/v2/sports/" + league + "/scoreboard", espnHost);
  url.searchParams.set("dates", range);
  url.searchParams.set("limit", "300");
  if (!scoreboards.has(url.href)) {
    scoreboards.set(url.href, request(url, signal).then((response) => response.json()));
  }
  const data = await scoreboards.get(url.href);
  const matches = [];
  const home = normalizeParticipant(homeTeam);
  const away = normalizeParticipant(awayTeam);
  for (const event of data.events ?? []) {
    for (const competition of event.competitions ?? []) {
      const eventDate = competition.date ?? event.date;
      if (!Number.isFinite(Date.parse(eventDate)) || Math.abs(Date.parse(eventDate) - time) > 12 * 3_600_000) continue;
      const competitors = competition.competitors ?? [];
      const first = competitors.find((entry) => espnCompetitor(entry, home));
      const second = competitors.find((entry) => espnCompetitor(entry, away));
      if (!first || !second || first === second) continue;
      const status = competition.status?.type ?? event.status?.type;
      const scores = [first.score, second.score];
      const score = scores.every((value) => /^\d+$/.test(value ?? "")) ? scores.join("-") : "";
      const state = status?.state === "in" ? "live" :
        status?.state === "post" && status.completed === true &&
        !/cancel|postpon|suspend|abandon|forfeit/i.test([status.name, status.description, status.detail].join(" ")) ? "final" : "pending";
      matches.push({
        source: "ESPN", url: (event.links ?? []).find((link) => /^https:\/\/[^/]+\.espn\.com\//i.test(link?.href))?.href ?? url.href,
        title: event.name, date: eventDate, state, score,
        status: status?.detail,
        participants: [first, second].map((entry) => ({
          name: entry.team?.displayName ?? entry.athlete?.displayName,
          side: entry.homeAway, winner: entry.winner, shootoutScore: entry.shootoutScore,
          periods: entry.linescores,
        })),
      });
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

function serperText(item, kind) {
  if (!item || typeof item !== "object") return null;
  const title = typeof item.title === "string" ? item.title.trim().slice(0, 300) : "";
  const snippet = kind === "sportsResults" ? JSON.stringify(item).slice(0, 2000) :
    [item.snippet, item.answer, item.date].filter((value) => typeof value === "string").join(" ").trim().slice(0, 1000);
  const url = typeof item.link === "string" && /^https?:\/\//i.test(item.link) ? item.link : undefined;
  const richSnippet = item.richSnippet == null ? undefined : JSON.stringify(item.richSnippet).slice(0, 2000);
  const attributes = item.attributes == null ? undefined : JSON.stringify(item.attributes).slice(0, 1500);
  return { url, title, snippet, richSnippet, attributes };
}

function serperSource(item, kind) {
  const text = serperText(item, kind);
  if (!text) return null;
  const sitelinks = Array.isArray(item.sitelinks) ? item.sitelinks.slice(0, 6).map((link) => serperText(link)).filter(Boolean) : [];
  if (!text.title && !text.snippet && !text.richSnippet && !text.attributes && !sitelinks.length) return null;
  return { source: "Serper", kind, ...text, ...(sitelinks.length ? { sitelinks } : {}) };
}

function webSearchError(detail) {
  return Object.assign(new Error(detail), { resultReason: "erro_busca_placar", resultDetail: detail });
}

export async function searchSerperScores(homeTeam, awayTeam, sport, signal, broad = false) {
  const key = process.env.SERPER_API_KEY?.trim();
  if (!key) throw webSearchError("SERPER_API_KEY ausente nas variáveis de ambiente");
  const sportCode = providerFor(sport)?.code;
  const sportEnglish = englishSports.get(sportCode ?? normalize(sport)) ?? sportCode ?? sport;
  const [home, away] = [homeTeam, awayTeam].map((name) => cleanClubName(name).replaceAll('"', ""));
  const q = broad ? home + " vs " + away + " " + sportEnglish + " result" :
    '"' + home + '" "' + away + '" result';

  try {
    const response = await request("https://google.serper.dev/search", signal, {
      method: "POST",
      headers: { "X-API-KEY": key, "Content-Type": "application/json" },
      body: JSON.stringify({ q, num: 8 }),
    });
    const data = await response.json();
    const organic = Array.isArray(data?.organic) ? data.organic.slice(0, 8) : [];
    const sports = data?.sportsResults?.games ?? data?.sportsResults?.matches ?? data?.sportsResults;
    const events = Array.isArray(sports) ? sports.slice(0, 5) : [sports];
    return [
      ...organic.map((item) => serperSource(item, "organic")),
      serperSource(data?.answerBox, "answerBox"),
      ...events.map((item) => serperSource(item, "sportsResults")),
    ].filter(Boolean);
  } catch (error) {
    throw webSearchError("Busca de placar indisponível. Serper: " + error.message.replaceAll(key, "[chave omitida]"));
  }
}

export async function searchMatchScoreWeb(homeTeam, awayTeam, sport, date, signal, scoreboards = new Map(), now = new Date()) {
  const provider = providerFor(sport);
  const sportCode = provider?.code ?? normalize(sport);
  let diagnostics = [];
  if (apiSportsEndpoints.has(sportCode)) {
    const result = await apiSportsMatch(homeTeam, awayTeam, provider, date, process.env.API_SPORTS_KEY?.trim(), signal, scoreboards);
    if (result.match) return { sources: [result.match], diagnostics: result.diagnostics };
    diagnostics = result.diagnostics;
  }
  const slug = liveScoreSlugs.get(sportCode);
  if (slug) {
    const result = await liveScoreMatch(homeTeam, awayTeam, slug, date, signal, scoreboards);
    return { sources: result.match ? [result.match] : [], diagnostics: [...diagnostics, ...result.diagnostics] };
  }
  const league = espnLeagues.get(sportCode);
  let espn;
  if (league) {
    espn = await espnScore(homeTeam, awayTeam, league, date, signal, scoreboards).catch(() => null);
    if ((espn?.state === "final" && espn.score) || espn?.state === "live") return { sources: [espn], diagnostics };
  }
  const route = mobileRoutes.get(esportsAliases.has(sportCode) ? "esports" : sportCode);
  const mobile = route && await flashscoreMobile(homeTeam, awayTeam, route, date, now, signal, scoreboards);
  return { sources: [mobile, espn].filter(Boolean), diagnostics };
}

function isScoreSite(url) {
  if (!url) return false;
  try {
    const { hostname } = new URL(url);
    return /(?:^|\.)(?:(?:flashscore|aiscore|livescore)\.(?:com|net|co|[a-z]{2})(?:\.[a-z]{2})?|vhlru\.ru)$/i.test(hostname);
  } catch {
    return false;
  }
}

function namesFor({ homeTeam, awayTeam }) {
  return [homeTeam, awayTeam].map((name) => normalizeWords(cleanClubName(name)));
}

function includesTeams(text, teams) {
  const words = " " + normalizeWords(text) + " ";
  return teams.every((team) => team && words.includes(" " + team + " "));
}

function resultFields(entry) {
  return [entry.title, entry.snippet, entry.richSnippet, entry.attributes].filter(Boolean);
}

function dateVariants(iso) {
  const day = new Date(iso);
  const [year, month, dayOfMonth] = iso.split("-");
  const dates = [iso, dayOfMonth + "." + month + "." + year,
    ...dateFormatters.map((formatter) => formatter.format(day).replace(/\s+г\.$/u, ""))];
  if (Number(dayOfMonth) > 12 || dayOfMonth === month) {
    dates.push(dayOfMonth + "/" + month + "/" + year, month + "/" + dayOfMonth + "/" + year);
  }
  return dates;
}

function matchDateVariants(date) {
  const day = ticketDay(date);
  return [day, shiftDay(day, 1)].flatMap(dateVariants);
}

function mentionsDate(text, dates) {
  const dateWords = (value) => normalizeWords(value.replace(/(\d{4}-\d{2}-\d{2})T(?=\d)/g, "$1 "))
    .replace(/\b0+(?=\d)/g, "");
  const words = " " + dateWords(text) + " ";
  return dates.some((value) => words.includes(" " + dateWords(value) + " "));
}

function verifiedScores(source, match, now) {
  if (["API-Sports", "LiveScore", "Flashscore Mobile", "ESPN"].includes(source?.source)) return source.state === "final" && source.score ? [source.score] : [];
  if (source?.source !== "Serper") return [];
  const teams = namesFor(match);
  const day = new Date(match.date);
  const dates = matchDateVariants(match.date);
  const entries = [source, ...(source.sitelinks ?? [])].map((entry) => ({
    url: entry.url ?? source.url, fields: resultFields(entry),
  }));
  return entries.flatMap(({ url, fields }) => {
    const text = fields.join(" ");
    if (!includesTeams(text, teams) || !mentionsDate(text, dates) ||
        nonFinalLabel.test(text) || /\b(?:predictions?|progn[oó]stico|upcoming|pr[eé]via)\b/i.test(text)) return [];

    const scores = text.replace(/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\b/g, "");
    const explicitFinal = finalLabel.test(scores);
    if (!explicitFinal && !(day < now && isScoreSite(url))) return [];

    const matches = [...scores.matchAll(scorePattern)];
    const uniqueScores = new Set(matches.map(([, first, second]) => first + "-" + second));
    return matches.flatMap((match) => {
      const [value, first, second] = match;
      const offset = match.index;
      const before = scores.slice(0, offset);
      const after = scores.slice(offset + value.length);
      const beforeWords = " " + normalizeWords(before);
      const afterWords = normalizeWords(after) + " ";
      const order = teams.findIndex((team, index) =>
        beforeWords.endsWith(" " + team) && afterWords.startsWith(teams[1 - index] + " "));
      const betweenTeams = order >= 0;
      const ambiguousClock = value.includes(":") && second.length === 2 && Number(first) < 24 && Number(second) < 60;
      const labelledScore = /\b(?:final|score|placar|result(?:ado)?)["'\s:=]*$/i.test(before);
      if (ambiguousClock && !betweenTeams && !labelledScore) return [];
      if (betweenTeams) return [order === 0 ? first + "-" + second : second + "-" + first];
      if (explicitFinal) return [first + "-" + second];
      if (uniqueScores.size !== 1) return [];
      const standalone = fields.some((field) => {
        const content = dates.reduce((value, dateText) => value.replace(" " + normalizeWords(dateText) + " ", " "),
          " " + normalizeWords(field) + " ");
        return content.trim() === normalizeWords(value);
      });
      return labelledScore || standalone ? [first + "-" + second] : [];
    });
  });
}

export function confirmsWebScore(source, match, score, now = new Date()) {
  return verifiedScores(source, match, now).includes(score);
}
