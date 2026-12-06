const browserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const pageDomains = /^(?:www\.|m\.)?(?:flashscore\.(?:com(?:\.(?:br|au|ar|mx|tr))?|co\.uk|pt|es|fr|de|it|pl|ro|cz|sk|hu|nl|se|no|dk|fi)|sofascore\.com)$/i;
const namedEntities = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—" };

export function matchPageUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !pageDomains.test(url.hostname) || !/\/(?:match|jogo|game)\/[^/]/i.test(url.pathname)) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function cleanText(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, value) => {
    if (value.startsWith("#")) {
      const code = value[1]?.toLowerCase() === "x" ? Number.parseInt(value.slice(2), 16) : Number(value.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    const name = value.toLowerCase();
    return Object.hasOwn(namedEntities, name) ? namedEntities[name] : entity;
  }).replace(/\s+/g, " ").trim().slice(0, 1200);
}

async function readHead(body) {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const limit = 512 * 1024;
  let html = "";
  let bytes = 0;
  try {
    while (bytes < limit) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, limit - bytes);
      bytes += chunk.byteLength;
      html += decoder.decode(chunk, { stream: true });
      const end = /<\/head\s*>/i.exec(html);
      if (end) return html.slice(0, end.index);
    }
    return html + decoder.decode();
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export async function fetchMatchPageMetadata(value, signal) {
  const url = matchPageUrl(value);
  if (!url) return null;
  try {
    const timeout = AbortSignal.timeout(5_000);
    const response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: "error", cache: "no-store", headers: { "User-Agent": browserAgent, Accept: "text/html" },
    });
    if (!response.ok || !/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
      void response.body?.cancel().catch(() => {});
      return null;
    }

    const html = (await readHead(response.body)).replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
    const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html)?.[1];
    const metadata = {};
    if (title) metadata.title = cleanText(title);
    for (const [tag] of html.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
      const attributes = new Map([...tag.matchAll(/\s([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
        .map(([, name, quoted, single, unquoted]) => [name.toLowerCase(), quoted ?? single ?? unquoted]));
      const name = (attributes.get("property") ?? attributes.get("name"))?.toLowerCase();
      const content = attributes.get("content");
      if (["og:title", "og:description", "description"].includes(name) && content && !metadata[name]) {
        metadata[name] = cleanText(content);
      }
    }
    return Object.keys(metadata).length ? metadata : null;
  } catch {
    return null;
  }
}
