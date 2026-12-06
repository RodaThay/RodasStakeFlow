import { shiftDay } from "../../utils/analytics.js";
import { normalize } from "../../utils/format.js";
import { providerFor } from "./providers.js";

const espnLeagues = new Map([
  ["football", "soccer/all"],
  ["hockey", "hockey/nhl"],
  ["basketball", "basketball/nba"],
  ["baseball", "baseball/mlb"],
  ["rugby", "rugby/270559"],
  ["mma", "mma/ufc"],
  ["futebolamericano", "football/nfl"],
  ["nfl", "football/nfl"],
]);
const espnHost = "https://site.api.espn.com";
const englishSports = new Map([
  ["football", "soccer"], ["hockey", "ice hockey"], ["volleyball", "volleyball"],
  ["mma", "mixed martial arts"], ["futebolamericano", "American football"], ["nfl", "American football"],
  ["esports", "esports"],
]);
const searchDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const finalLabel = /(?:\b(?:final(?:izado|izada)?|finished|full[ -]?time|FT|encerrad[oa]|terminad[oa])\b|(?<!\p{L})(?:заверш[её]н[ао]?|окончен[ао]?)(?!\p{L}))/iu;
const scorePattern = /\b(\d{1,3})\s*[-–—:]\s*(\d{1,3})\b/g;
const dateFormatters = ["en-US", "en-GB", "pt-BR", "ru-RU"].flatMap((locale) =>
  ["short", "long"].map((month) => new Intl.DateTimeFormat(locale, {
    day: "numeric", month, year: "numeric", timeZone: "UTC",
  })));

const normalizeWords = (value) => String(value ?? "").normalize("NFD")
  .replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const normalizeParticipant = (value) => normalizeWords(value).replaceAll(" ", "");
const cleanClubName = (name) => name.trim().replace(/^(?:(?:HC|FC|SC|AC|EC)[.\s-]+)+(?=\S)/i, "");

async function request(url, signal, options) {
  const timeout = AbortSignal.timeout(6_000);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store", redirect: "error", ...options,
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response;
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

function serperSource(item, kind) {
  if (!item || typeof item !== "object") return null;
  const title = typeof item.title === "string" ? item.title.trim().slice(0, 300) : "";
  const snippet = kind === "sportsResults" ? JSON.stringify(item).slice(0, 2000) :
    [item.snippet, item.answer, item.date].filter((value) => typeof value === "string").join(" ").trim().slice(0, 1000);
  if (!title && !snippet) return null;
  const url = typeof item.link === "string" && /^https?:\/\//i.test(item.link) ? item.link : undefined;
  return { source: "Serper", kind, url, title, snippet };
}

function webSearchError(detail) {
  return Object.assign(new Error(detail), { resultReason: "erro_busca_placar", resultDetail: detail });
}

export async function searchSerperScores(homeTeam, awayTeam, sport, date, signal, broad = false) {
  const key = process.env.SERPER_API_KEY?.trim();
  if (!key) throw webSearchError("SERPER_API_KEY ausente nas variáveis de ambiente");
  const sportCode = providerFor(sport)?.code;
  const sportEnglish = englishSports.get(sportCode ?? normalize(sport)) ?? sportCode ?? sport;
  const [home, away] = [homeTeam, awayTeam].map((name) => cleanClubName(name).replaceAll('"', ""));
  const q = broad ? home + " vs " + away + " " + sportEnglish + " result" :
    '"' + home + '" "' + away + '" ' + sportEnglish + " score " + searchDate.format(new Date(date));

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

export async function searchMatchScoreWeb(homeTeam, awayTeam, sport, date, signal, scoreboards = new Map()) {
  const league = espnLeagues.get(providerFor(sport)?.code ?? normalize(sport));
  let espn;
  if (league) {
    espn = await espnScore(homeTeam, awayTeam, league, date, signal, scoreboards).catch(() => null);
    if ((espn?.state === "final" && espn.score) || espn?.state === "live") return [espn];
  }
  const results = await searchSerperScores(homeTeam, awayTeam, sport, date, signal);
  return espn ? [espn, ...results] : results;
}

export function confirmsWebScore(source, { homeTeam, awayTeam, date }, score) {
  if (source?.source === "ESPN") return source.state === "final" && source.score === score;
  if (source?.source !== "Serper") return false;
  const text = source.title + " " + source.snippet;
  const words = normalizeParticipant(text);
  const teamText = " " + normalizeWords(text) + " ";
  const teams = [homeTeam, awayTeam].map((name) => normalizeWords(cleanClubName(name)));
  const day = new Date(date);
  const iso = day.toISOString().slice(0, 10);
  const [year, month, dayOfMonth] = iso.split("-");
  const dates = [iso, dayOfMonth + "." + month + "." + year,
    ...dateFormatters.map((formatter) => formatter.format(day).replace(/\s+г\.$/u, ""))];
  if (Number(dayOfMonth) > 12 || dayOfMonth === month) {
    dates.push(dayOfMonth + "/" + month + "/" + year, month + "/" + dayOfMonth + "/" + year);
  }
  const scores = text.replace(/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/g, "");
  return teams.every((team) => team && teamText.includes(" " + team + " ")) &&
    dates.some((value) => words.includes(normalizeParticipant(value))) && finalLabel.test(scores) &&
    !/\b(?:predictions?|progn[oó]stico|scheduled|upcoming|previa|pr[eé]via)\b/i.test(text) &&
    [...scores.matchAll(scorePattern)].some(([, first, second]) => first + "-" + second === score);
}
