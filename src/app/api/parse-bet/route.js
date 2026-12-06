import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { normalizeTicket } from "@/lib/gemini/ticket";
import { generateTicket } from "@/lib/gemini/client";
import { geminiPrintError } from "@/lib/gemini/print-error";
import { matchBookmaker } from "@/utils/bets";

export const maxDuration = 40;
const maxBase64 = 4_000_000;

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function fail(error, status, code, quota) { return json({ error, code, quota }, status); }

async function authenticatedClient() {
  const supabase = await serverClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

async function printQuota(supabase, consume) {
  const { data, error } = await supabase.rpc("print_request_quota", { consume });
  if (error?.code === "PGRST202") {
    return { failure: fail("A cota de prints precisa ser atualizada no Supabase.", 503, "print_quota_migration_required") };
  }
  if (error || typeof data?.allowed !== "boolean" || !Number.isInteger(data.limit) ||
      data.limit <= 0 || !Number.isInteger(data.used) || data.used < 0) {
    return { failure: fail("Não foi possível consultar a cota de prints. Tente novamente.", 503, "print_quota_unavailable") };
  }
  const quota = { used: data.used, limit: data.limit };
  if (consume && !data.allowed) {
    return data.used >= data.limit
      ? { failure: fail("Você atingiu o limite diário de " + data.limit + " leituras de print.", 429, "print_daily_limit", quota) }
      : { failure: fail("Não foi possível registrar a leitura do print. Tente novamente.", 503, "print_quota_unavailable", quota) };
  }
  return { quota };
}

function validImage({ mimeType, image } = {}) {
  if (typeof image !== "string" || image.length > maxBase64 || image.length < 16 ||
      image.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(image)) return false;
  const header = Buffer.from(image.slice(0, 20), "base64");
  if (mimeType === "image/png") return header.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  if (mimeType === "image/jpeg") return header.subarray(0, 3).toString("hex") === "ffd8ff";
  if (mimeType === "image/webp") return header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
  return false;
}

export async function GET() {
  const supabase = await authenticatedClient();
  if (!supabase) return fail("Entre para consultar sua cota de prints.", 401, "print_sign_in");
  const { quota, failure } = await printQuota(supabase, false);
  return failure ?? json({ quota });
}

export async function POST(request) {
  const supabase = await authenticatedClient();
  if (!supabase) return fail("Entre para importar um bilhete.", 401, "print_sign_in");
  if (!process.env.GEMINI_API_KEY) return fail("A leitura de prints precisa da chave do Gemini.", 503, "gemini_key_missing");

  if (Number(request.headers.get("content-length")) > maxBase64 + 1000) return fail("O print deve ter até 3 MB.", 413, "print_size");
  const body = await request.json().catch(() => null);
  if (!body || !validImage(body)) return fail("Use uma imagem PNG, JPEG ou WebP de até 3 MB.", 400, "print_invalid_image");

  const { quota, failure } = await printQuota(supabase, true);
  if (failure) return failure;

  try {
    const response = await generateTicket(body);
    if (!response.ok) {
      const { message, status, code } = await geminiPrintError(response);
      return fail(message, status, code, quota);
    }

    const result = await response.json().catch(() => null);
    const output = result?.candidates?.[0]?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? "").join("");
    let parsed;
    try { parsed = JSON.parse(output); } catch {
      return fail("O Gemini não conseguiu ler os dados do print. Tente uma imagem mais nítida.", 422, "print_unreadable", quota);
    }
    const ticket = normalizeTicket(parsed);
    if (!ticket) return fail("A imagem não foi reconhecida como um bilhete de aposta.", 422, "print_unrecognized", quota);

    const { data: houses, error } = await supabase.from("bookmakers").select("id,name,aliases");
    if (error) return fail("Não foi possível consultar suas casas de apostas.", 503, "print_bookmakers", quota);
    return json({ ...ticket, bookmaker_id: matchBookmaker(ticket.bookmaker_raw, houses), quota });
  } catch (error) {
    if (error?.name === "TimeoutError") {
      return fail("O Gemini demorou demais para ler o print. Tente novamente.", 504, "gemini_timeout", quota);
    }
    return fail("A leitura do print falhou. Tente novamente ou cadastre o bilhete manualmente.", 502, "print_failure", quota);
  }
}
