export function createResultCache(db) {
  const pending = new Map();

  async function load(key, seconds, lookup, signal) {
    const claim = await db.rpc("claim_sports_result", { result_key: key }).abortSignal(signal);
    if (signal.aborted) return { error: "limite_execucao" };
    if (claim.error) {
      if (["PGRST202", "42P01"].includes(claim.error.code)) {
        throw new Error("Aplique supabase/schema.sql para habilitar a conferência de resultados.");
      }
      throw new Error("Não foi possível consultar o cache de resultados.");
    }
    if (!claim.data?.load) return claim.data?.payload ?? { error: "consulta_em_andamento" };

    let payload;
    try {
      payload = { value: await lookup() };
    } catch (error) {
      payload = { error: error.resultReason ?? "erro_provedor" };
      if (error.resultDetail) payload.detail = error.resultDetail;
    }
    const successSeconds = typeof seconds === "function" && !payload.error ? seconds(payload.value) : seconds;
    const duration = payload.error === "data_fora_do_plano" ? 3600 : payload.error ? 300 : successSeconds;
    const expiration = new Date(Date.now() + 1000 * duration).toISOString();
    const save = await db.from("sports_result_cache").update({ payload, expires_at: expiration })
      .eq("cache_key", key).eq("expires_at", claim.data.lease).abortSignal(signal);
    if (save.error && !signal.aborted) throw new Error("Não foi possível gravar o cache de resultados.");
    return payload;
  }

  return (key, seconds, lookup, signal) => {
    if (!pending.has(key)) pending.set(key, load(key, seconds, lookup, signal));
    return pending.get(key);
  };
}
