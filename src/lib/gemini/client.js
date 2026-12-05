import { prompt, responseSchema } from "./ticket.js";

const legacyModel = "gemini-2.5-flash";
const currentModel = "gemini-3.5-flash-lite";

export async function generateTicket({ mimeType, image }) {
  const signal = AbortSignal.timeout(30_000);
  const model = process.env.GEMINI_MODEL || legacyModel;

  function generate(name) {
    const generationConfig = { responseMimeType: "application/json", responseSchema, maxOutputTokens: 8192 };
    if (["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"].includes(name)) {
      generationConfig.thinkingConfig = { thinkingLevel: "MINIMAL" };
    }

    return fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(name) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data: image } }] }],
        generationConfig,
      }),
      signal,
      redirect: "error",
    });
  }

  const response = await generate(model);
  if (response.status === 404 && model === legacyModel) {
    await response.body?.cancel();
    return generate(currentModel);
  }
  return response;
}
