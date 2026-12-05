import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { normalizeTicket } from "@/lib/gemini/ticket";
import { generateTicket } from "@/lib/gemini/client";
import { matchBookmaker } from "@/utils/bets";

export const maxDuration = 40;
const maxBase64 = 4_000_000;

function fail(error, status) { return NextResponse.json({ error }, { status }); }

function validImage({ mimeType, image } = {}) {
  if (typeof image !== "string" || image.length > maxBase64 || image.length < 16 ||
      image.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(image)) return false;
  const header = Buffer.from(image.slice(0, 20), "base64");
  if (mimeType === "image/png") return header.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  if (mimeType === "image/jpeg") return header.subarray(0, 3).toString("hex") === "ffd8ff";
  if (mimeType === "image/webp") return header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
  return false;
}

export async function POST(request) {
  const supabase = await serverClient();
  const { data: identity } = await supabase.auth.getClaims();
  if (!identity?.claims?.sub) return fail("Entre para importar um bilhete.", 401);
  if (!process.env.GEMINI_API_KEY) return fail("A leitura de prints precisa da chave do Gemini.", 503);

  if (Number(request.headers.get("content-length")) > maxBase64 + 1000) return fail("O print deve ter até 3 MB.", 413);
  let body;
  try { body = await request.json(); } catch { return fail("Envie uma imagem válida.", 400); }
  if (!body || !validImage(body)) return fail("Use uma imagem PNG, JPEG ou WebP de até 3 MB.", 400);

  const quota = await supabase.rpc("claim_print_request");
  if (quota.error) return fail("A leitura de prints está indisponível.", 503);
  if (!quota.data) return fail("Você atingiu o limite diário de 10 leituras de print.", 429);

  try {
    const response = await generateTicket(body);

    if (response.status === 429) return fail("Cota do Gemini atingida. Tente novamente mais tarde.", 429);
    if (!response.ok) return fail("O Gemini está indisponível para esta configuração. Você pode cadastrar o bilhete manualmente.", 502);

    const result = await response.json();
    const output = result.candidates?.[0]?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? "").join("");
    if (!output) return fail("Não foi possível ler esse print. Tente uma imagem mais nítida.", 422);
    const ticket = normalizeTicket(JSON.parse(output));
    if (!ticket) return fail("A imagem não foi reconhecida como um bilhete de aposta.", 422);

    const { data: houses, error } = await supabase.from("bookmakers").select("id,name,aliases");
    if (error) return fail("Não foi possível consultar suas casas de apostas.", 503);
    return NextResponse.json({ ...ticket, bookmaker_id: matchBookmaker(ticket.bookmaker_raw, houses) });
  } catch {
    return fail("A leitura do print falhou. Tente novamente ou cadastre o bilhete manualmente.", 502);
  }
}
