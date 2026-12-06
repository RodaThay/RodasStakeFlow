"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function encode(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
    reader.readAsDataURL(file);
  });
}

export function usePasteBilhete(onTicket, enabled, showQuota) {
  const busy = useRef(false);
  const quotaRequest = useRef(null);
  const [printQuota, setPrintQuota] = useState(null);
  const [reading, setReading] = useState(false);
  const [printError, setPrintError] = useState("");

  const importImage = useCallback(async (file) => {
    if (!file || busy.current) return;
    setPrintError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 3_000_000) {
      setPrintError("Use PNG, JPEG ou WebP de até 3 MB.");
      return;
    }
    busy.current = true;
    quotaRequest.current?.abort();
    setReading(true);
    try {
      const response = await fetch("/api/parse-bet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mimeType: file.type, image: await encode(file) }),
      });
      const data = await response.json().catch(() => null);
      if (data?.quota) setPrintQuota(data.quota);
      if (!response.ok || !data) throw new Error(data?.error ?? "A leitura do print está indisponível.");
      const { quota, ...ticket } = data;
      onTicket(ticket);
    } catch (error) {
      setPrintError(error instanceof TypeError ? "Não foi possível conectar ao serviço de leitura de prints." : error.message);
    } finally {
      busy.current = false;
      setReading(false);
    }
  }, [onTicket]);

  useEffect(() => {
    if (!showQuota) return;

    async function refreshQuota() {
      if (busy.current || document.hidden) return;
      quotaRequest.current?.abort();
      const request = new AbortController();
      quotaRequest.current = request;
      try {
        const response = await fetch("/api/parse-bet", { signal: request.signal, cache: "no-store" });
        const data = response.ok ? await response.json() : null;
        if (!request.signal.aborted) setPrintQuota(data?.quota ?? null);
      } catch {
        if (!request.signal.aborted) setPrintQuota(null);
      }
    }

    refreshQuota();
    window.addEventListener("focus", refreshQuota);
    document.addEventListener("visibilitychange", refreshQuota);
    const timer = window.setInterval(refreshQuota, 60_000);
    return () => {
      quotaRequest.current?.abort();
      window.removeEventListener("focus", refreshQuota);
      document.removeEventListener("visibilitychange", refreshQuota);
      window.clearInterval(timer);
    };
  }, [showQuota]);

  useEffect(() => {
    if (!enabled) return;
    function paste(event) {
      if (document.querySelector("dialog[open]")) return;
      const file = [...(event.clipboardData?.items ?? [])].find((item) => item.type.startsWith("image/"))?.getAsFile();
      if (file) {
        event.preventDefault();
        importImage(file);
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [enabled, importImage]);

  return { reading, printError, printQuota, importImage, clearPrintError: () => setPrintError("") };
}
