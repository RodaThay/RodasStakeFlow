import { prompt, responseSchema } from "./ticket.js";

const defaultModel = "gemini-3.5-flash-lite";

export async function generateTicket({ mimeType, image }) {
  const model = process.env.GEMINI_MODEL?.trim() || defaultModel;
  const generationConfig = { responseMimeType: "application/json", responseSchema, maxOutputTokens: 8192 };
  if ([defaultModel, "gemini-3.1-flash-lite"].includes(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "MINIMAL" };
  }

  return fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data: image } }] }],
      generationConfig,
    }),
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
}
