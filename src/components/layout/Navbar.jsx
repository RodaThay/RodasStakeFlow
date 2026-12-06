"use client";

import { CalendarDays, ChevronRight, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBankroll } from "@/hooks/useBankroll";
import { PERIODS } from "@/utils/analytics";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ThemeToggle } from "./ThemeToggle";
import { BrandLogo } from "./BrandLogo";
import { MobileNavigation } from "./Sidebar";

const titles = {
  "/dashboard": "Visão geral", "/history": "Apostas", "/bookmakers": "Casas de apostas",
  "/tools": "Calculadoras", "/settings": "Configurações",
};

export function Navbar() {
  const { bankroll, bankrolls, selectBankroll, openBank, period, setPeriod, start, setStart, end, setEnd, email } = useBankroll();
  const path = usePathname();
  return <header className="topbar">
    <div className="breadcrumb">
      <MobileNavigation email={email} />
      <Link href="/dashboard" aria-label="RodasFlow, visão geral"><BrandLogo /></Link>
      <ChevronRight size={14} aria-hidden />
      <strong>{titles[path]}</strong>
    </div>
    <div className="global-filters" data-select-group>
      <CustomSelect icon={Wallet} aria-label="Banca" value={bankroll?.id ?? ""} onValueChange={selectBankroll}
        options={bankrolls.length ? bankrolls.map((bank) => ({ value: bank.id, label: bank.name })) : [{ value: "", label: "Sem banca" }]} />
      <div className="bank-actions header-bank-actions">
        <button className="button icon-button" type="button" aria-label="Criar nova banca" title="Criar nova banca" onClick={() => openBank("new")}><Plus size={17} /></button>
        <button className="button icon-button" type="button" aria-label="Editar banca atual" title="Editar banca atual" disabled={!bankroll}
          onClick={() => openBank("edit", bankroll)}><Pencil size={17} /></button>
        <button className="button icon-button danger" type="button" aria-label="Apagar banca atual" title="Apagar banca atual" disabled={!bankroll}
          onClick={() => openBank("delete", bankroll)}><Trash2 size={17} /></button>
      </div>
      <CustomSelect icon={CalendarDays} aria-label="Período" value={period} onValueChange={setPeriod}
        options={Object.entries(PERIODS).map(([value, label]) => ({ value, label }))} />
      <ThemeToggle />
    </div>
    {period === "custom" && <div className="custom-dates">
      <label>De<input type="date" value={start} max={end || undefined} onChange={(event) => {
        const value = event.target.value;
        setStart(value);
        if (value && end && value > end) setEnd(value);
      }} /></label>
      <label>Até<input type="date" value={end} min={start || undefined} onChange={(event) => {
        const value = event.target.value;
        setEnd(value);
        if (value && start && value < start) setStart(value);
      }} /></label>
    </div>}
  </header>;
}
