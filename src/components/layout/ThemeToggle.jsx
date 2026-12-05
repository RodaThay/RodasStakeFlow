"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    function sync() { setTheme(document.documentElement.dataset.theme || "light"); }
    sync();
    window.addEventListener("stakeflow-theme", sync);
    return () => window.removeEventListener("stakeflow-theme", sync);
  }, []);

  function change() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("stakeflow-theme", next); } catch {}
    window.dispatchEvent(new Event("stakeflow-theme"));
  }

  return <button className="button icon-button" type="button" onClick={change} aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}>
    {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
  </button>;
}
