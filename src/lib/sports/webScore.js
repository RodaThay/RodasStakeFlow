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
const duckHost = "https://html.duckduckgo.com";
const browserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36";
const finalLabel = /(?:\b(?:final(?:izado|izada)?|finished|full[ -]?time|FT|encerrad[oa]|terminad[oa])\b|(?<!\p{L})(?:заверш[её]н[ао]?|окончен[ао]?)(?!\p{L}))/iu;
const scorePattern = /\b(\d{1,3})\s*[-–—:]\s*(\d{1,3})\b/g;
const dateFormatters = ["en-US", "en-GB", "pt-BR", "ru-RU"].flatMap((locale) =>
  ["short", "long"].map((month) => new Intl.DateTimeFormat(locale, {
    day: "numeric", month, year: "numeric", timeZone: "UTC",
  })));

const normalizeWords = (value) => String(value ?? "").normalize("NFD")
  .replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const normalizeParticipant = (value) => normalizeWords(value).replaceAll(" ", "");

async function request(url, signal, headers) {
  const timeout = AbortSignal.timeout(6_000);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store", redirect: "error", headers,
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

function htmlText(text) {
  const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—" };
  return text.replace(/<[^>]*>/g, "").replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, value) => {
    if (!value.startsWith("#")) {
      const name = value.toLowerCase();
      return Object.hasOwn(named, name) ? named[name] : entity;
    }
    const code = value[1]?.toLowerCase() === "x" ? Number.parseInt(value.slice(2), 16) : Number(value.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  }).replace(/\s+/g, " ").trim();
}

function resultLink(href) {
  try {
    const link = new URL(htmlText(href), duckHost);
    const target = new URL(link.pathname === "/l/" ? link.searchParams.get("uddg") : link.href);
    return ["http:", "https:"].includes(target.protocol) && !target.username && !target.password ? target.href : null;
  } catch {
    return null;
  }
}

async function duckScores(homeTeam, awayTeam, day, signal) {
  const url = duckHost + "/html/?q=" + encodeURIComponent(homeTeam + " vs " + awayTeam + " " + day + " score result");
  const html = await (await request(url, signal, { "User-Agent": browserAgent })).text();
  const results = [];
  let current;
  const elements = /<(a|div)\b([^>]*\bclass\s*=\s*["'][^"']*\bresult__(a|snippet)\b[^"']*["'][^>]*)>([\s\S]*?)<\/\1\s*>/gi;
  for (const [, , attributes, kind, content] of html.matchAll(elements)) {
    if (kind === "a") {
      const href = /\bhref\s*=\s*(["'])(.*?)\1/i.exec(attributes)?.[2];
      const link = href && resultLink(href);
      current = link ? { source: "DuckDuckGo", url: link, title: htmlText(content).slice(0, 300) } : null;
    } else if (current) {
      const snippet = htmlText(content).slice(0, 700);
      if (snippet && !results.some((result) => result.url === current.url)) results.push({ ...current, snippet });
      current = null;
    }
    if (results.length === 5) break;
  }
  if (!results.length && /anomaly-modal|challenge-form/i.test(html)) throw new Error("desafio de acesso");
  return results;
}

export async function searchMatchScoreWeb(homeTeam, awayTeam, sport, date, signal, scoreboards = new Map()) {
  const league = espnLeagues.get(providerFor(sport)?.code ?? normalize(sport));
  const day = new Date(date).toISOString().slice(0, 10);
  let espn;
  if (league) {
    espn = await espnScore(homeTeam, awayTeam, league, date, signal, scoreboards).catch(() => null);
    if ((espn?.state === "final" && espn.score) || espn?.state === "live") return [espn];
  }
  try {
    const results = await duckScores(homeTeam, awayTeam, day, signal);
    return espn ? [espn, ...results] : results;
  } catch (error) {
    if (espn) return [espn];
    throw Object.assign(new Error("DuckDuckGo: " + error.message), {
      resultReason: "erro_busca_placar", resultDetail: "Busca de placar indisponível. DuckDuckGo: " + error.message,
    });
  }
}

export function confirmsWebScore(source, { homeTeam, awayTeam, date }, score) {
  if (source?.source === "ESPN") return source.state === "final" && source.score === score;
  if (source?.source !== "DuckDuckGo") return false;
  const text = source.title + " " + source.snippet;
  const words = normalizeParticipant(text);
  const teamText = " " + normalizeWords(text) + " ";
  const teams = [homeTeam, awayTeam].map(normalizeWords);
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
