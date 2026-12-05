import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { checkResults, settlementClient } from "@/lib/sports/checkResults";

export const runtime = "nodejs";
export const maxDuration = 60;

const digest = (value) => createHash("sha256").update(value).digest();
const json = (value, status = 200) => NextResponse.json(value, {
  status, headers: { "Cache-Control": "no-store" },
});

function sameOrigin(request) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return false;
  const origin = request.headers.get("origin");
  if (!origin || origin === request.nextUrl.origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(request) {
  const supplied = request.headers.get("x-cron-secret");
  const secret = process.env.CRON_SECRET;
  const cron = supplied !== null && Boolean(secret) && timingSafeEqual(digest(supplied), digest(secret));
  if (supplied !== null && !cron) return json({ error: "Acesso não autorizado." }, 401);
  if (!cron && !sameOrigin(request)) return json({ error: "Origem não autorizada." }, 403);

  try {
    let db;
    let userId;
    if (!cron) {
      db = await serverClient();
      const { data } = await db.auth.getClaims();
      userId = data?.claims?.sub;
      if (!userId) return json({ error: "Entre para verificar seus resultados." }, 401);
    }

    const admin = settlementClient();
    const summary = await checkResults({ db: db ?? admin, cacheDb: admin, userId });
    return json(summary);
  } catch (error) {
    const details = error.message ?? "";
    const message = /^(Aplique supabase\/schema\.sql|Configure a URL e a chave de serviço)/.test(details)
      ? details : "Não foi possível verificar os resultados agora.";
    return json({ error: message }, 503);
  }
}
