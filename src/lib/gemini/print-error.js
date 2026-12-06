export async function geminiPrintError(response) {
  const body = await response.json().catch(() => null);
  const error = body?.error;
  const details = Array.isArray(error?.details) ? error.details : [];
  const message = typeof error?.message === "string" ? error.message : "";

  if (response.status === 401 || details.some((item) => item?.reason?.startsWith?.("API_KEY_")) ||
      /api key (?:is )?(?:not valid|invalid|expired|blocked|was reported as leaked)/i.test(message)) {
    return { status: 502, code: "gemini_api_key", message: "O Gemini rejeitou a chave de API. Confira a configuração do servidor." };
  }
  if (response.status === 429) {
    const quotas = details.flatMap((item) => Array.isArray(item?.violations) ? item.violations : []);
    const evidence = [message, ...quotas.flatMap((quota) => [quota?.quotaId, quota?.quotaMetric])].join(" ");
    if (/requests[_ -]?per[_ -]?minute|\brpm\b/i.test(evidence)) {
      return { status: 429, code: "gemini_rpm", message: "O Gemini atingiu o limite de requisições por minuto. Aguarde um minuto e tente de novo." };
    }
    if (/requests[_ -]?per[_ -]?day|\brpd\b/i.test(evidence)) {
      return { status: 429, code: "gemini_rpd", message: "A cota diária do projeto no Gemini foi atingida. Tente novamente após a renovação da cota do Gemini." };
    }
    return { status: 429, code: "gemini_quota", message: "O Gemini informou cota excedida. Aguarde e tente de novo ou confira a cota do projeto." };
  }
  if (response.status === 400 && /\b(?:image|mime|media)\b|inline[_ ]?data/i.test(message)) {
    return { status: 422, code: "gemini_image", message: "O Gemini rejeitou a imagem. Envie outro print em PNG, JPEG ou WebP." };
  }

  const reasons = {
    400: "O Gemini rejeitou a configuração da requisição de leitura.",
    403: "O projeto configurado no Gemini não tem permissão para ler o print.",
    404: "O modelo configurado para leitura de prints não está disponível no Gemini.",
  };
  return { status: 502, code: "gemini_failure", message: reasons[response.status] ?? "O Gemini está indisponível. Tente novamente mais tarde." };
}
