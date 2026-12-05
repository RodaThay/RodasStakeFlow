"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Calculator, LayoutDashboard, LogOut, Menu, Settings2, Ticket, X } from "lucide-react";
import { browserClient } from "@/lib/supabase/client";

const items = [
  ["/dashboard", "Visão geral", LayoutDashboard],
  ["/history", "Apostas", Ticket],
  ["/bookmakers", "Casas de apostas", Building2],
  ["/tools", "Calculadoras", Calculator],
  ["/settings", "Configurações", Settings2],
];

function Navigation({ onNavigate }) {
  const current = usePathname();
  return <nav className="sidebar-nav" aria-label="Navegação principal">
    {items.map(([href, label, Icon]) => <Link href={href} key={href}
      aria-current={current === href ? "page" : undefined} onNavigate={onNavigate}>
      <span className="sidebar-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>
      <span className="sidebar-label">{label}</span>
    </Link>)}
  </nav>;
}

function Account({ email }) {
  async function signOut() {
    await browserClient().auth.signOut({ scope: "local" });
    location.assign("/login");
  }

  return <div className="sidebar-account">
    <span className="sidebar-icon" aria-hidden="true">
      <span className="avatar">{email.slice(0, 2).toUpperCase() || "RF"}</span>
    </span>
    <span className="account-email sidebar-label" title={email}>{email}</span>
    <button className="button sidebar-signout" type="button" onClick={signOut}>
      <LogOut size={16} aria-hidden="true" /> Sair
    </button>
  </div>;
}

export function Sidebar({ email }) {
  return <aside className="sidebar">
    <Navigation />
    <Account email={email} />
  </aside>;
}

export function MobileNavigation({ email }) {
  const drawer = useRef(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const mobile = matchMedia("(max-width: 760px)");
    function closeOnDesktop(event) {
      if (!event.matches) drawer.current?.close();
    }
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, []);

  const close = () => drawer.current?.close();
  return <>
    <button className="button icon-button mobile-menu-toggle" type="button" aria-label="Abrir menu"
      aria-haspopup="dialog" aria-controls={id} aria-expanded={open} onClick={() => {
        drawer.current.showModal();
        setOpen(true);
      }}><Menu size={21} aria-hidden="true" /></button>
    <dialog ref={drawer} id={id} className="mobile-drawer" aria-labelledby={id + "-title"}
      onClose={() => setOpen(false)} onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}>
      <div className="mobile-drawer-body">
        <div className="section-heading">
          <h2 id={id + "-title"}>Menu</h2>
          <button className="button icon-button" type="button" onClick={close} aria-label="Fechar menu"><X size={19} /></button>
        </div>
        <Navigation onNavigate={close} />
        <Account email={email} />
      </div>
    </dialog>
  </>;
}
