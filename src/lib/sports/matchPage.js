const maxCharacters = 3000;
const pageDomains = /^(?:www\.|m\.)?(?:flashscore\.(?:com(?:\.(?:br|au|ar|mx|tr))?|co\.uk|pt|es|fr|de|it|pl|ro|cz|sk|hu|nl|se|no|dk|fi)|sofascore\.com)$/i;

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

export async function fetchMatchPageText(value, signal) {
  const url = matchPageUrl(value);
  if (!url) return null;
  try {
    const timeout = AbortSignal.timeout(8_000);
    const response = await fetch("https://r.jina.ai/" + url.href, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: "error", cache: "no-store", headers: { Accept: "text/plain" },
    });
    if (!response.ok || !response.body) {
      void response.body?.cancel().catch(() => {});
      return null;
    }

    const decoder = new TextDecoder();
    let text = "";
    for await (const chunk of response.body) {
      text += decoder.decode(chunk.subarray(0, (maxCharacters - text.length) * 4), { stream: true });
      if (text.length >= maxCharacters) break;
    }
    return (text + decoder.decode()).slice(0, maxCharacters) || null;
  } catch {
    return null;
  }
}
