"use client";

import { useState } from "react";
import Link from "next/link";
import { ChartNoAxesCombined, LockKeyhole, ScanLine } from "lucide-react";
import { browserClient } from "@/lib/supabase/client";
import { ThemeToggle } from "./ThemeToggle";
import { BrandLogo } from "./BrandLogo";

export function AuthForm({ signup = false, confirmationFailed = false }) {
  const [message, setMessage] = useState(confirmationFailed ? "O link de confirmação expirou ou foi aberto em outro navegador." : "");
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const credentials = { email: String(form.get("email")).trim(), password: String(form.get("password")) };
    try {
      const supabase = browserClient();
      const { data, error } = signup
        ? await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: location.origin + "/auth/callback" } })
        : await supabase.auth.signInWithPassword(credentials);
      if (error) {
        setMessage(error.message === "Invalid login credentials" ? "E-mail ou senha inválidos." :
          error.message === "Email not confirmed" ? "Confirme o e-mail antes de entrar." : error.message);
      } else if (data.session) location.assign("/dashboard");
      else setMessage("Confira seu e-mail para confirmar o cadastro.");
    } catch {
      setMessage("Falha de conexão. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return <main className="auth-shell">
    <section className="auth-intro">
      <BrandLogo />
      <div className="auth-story">
        <div className="auth-emblem"><ChartNoAxesCombined size={44} strokeWidth={1.5} /></div>
        <h2>Gestão de banca<br />para apostas esportivas</h2>
        <p>Organize seus bilhetes, acompanhe o desempenho e veja quanto da banca está em jogo.</p>
        <div className="auth-features"><span><ScanLine size={17} /> Leitura de bilhetes por imagem</span><span><LockKeyhole size={17} /> Acesso privado à sua banca</span></div>
      </div>
    </section>
    <section className="auth-main">
      <div className="auth-top"><ThemeToggle /></div>
      <form className="auth-form" onSubmit={submit}>
        <h1>{signup ? "Crie sua conta" : "Entre no RodasFlow"}</h1>
        <p>{signup ? "Comece a registrar suas apostas." : "Acesse sua banca com seu e-mail e senha."}</p>
        <label>E-mail<input type="email" name="email" autoComplete="email" placeholder="voce@exemplo.com" required /></label>
        <label>Senha<input type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} minLength={6} required /></label>
        {message && <p className="notice" role="status">{message}</p>}
        <button className="button primary" disabled={pending}>{pending ? "Aguarde…" : signup ? "Criar conta" : "Entrar"}</button>
        <p>{signup ? "Já tem cadastro?" : "Ainda não tem uma conta?"} <Link href={signup ? "/login" : "/cadastro"}>{signup ? "Entrar" : "Cadastre-se"}</Link></p>
      </form>
    </section>
  </main>;
}
