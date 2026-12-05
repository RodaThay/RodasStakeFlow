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

export function usePasteBilhete(onTicket, enabled) {
  const busy = useRef(false);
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
    setReading(true);
    try {
      const response = await fetch("/api/parse-bet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mimeType: file.type, image: await encode(file) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onTicket(data);
    } catch (error) {
      setPrintError(error instanceof SyntaxError ? "A leitura do print está indisponível." : error.message);
    } finally {
      busy.current = false;
      setReading(false);
    }
  }, [onTicket]);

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

  return { reading, printError, importImage, clearPrintError: () => setPrintError("") };
}
