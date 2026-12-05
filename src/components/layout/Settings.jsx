"use client";

import { LogOut, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useBankroll } from "@/hooks/useBankroll";
import { browserClient } from "@/lib/supabase/client";
import { Empty, PageTitle } from "@/components/ui/Controls";
import { riskLabel } from "@/utils/bets";
import { money, number } from "@/utils/format";

export function Settings() {
  const { bankrolls, bankroll, email, loading, openBank } = useBankroll();
  async function signOut() {
    await browserClient().auth.signOut({ scope: "local" });
    location.assign("/login");
  }

  return <>
    <PageTitle title="Configurações" description="Gerencie as bancas e as unidades de aposta.">
      <button className="button primary" type="button" onClick={() => openBank("new")}><Plus size={18} /> Nova banca</button>
    </PageTitle>
    {bankrolls.length ? <div className="entity-grid">
      {bankrolls.map((bank) => <article className="panel entity" key={bank.id}>
        <div className="section-heading"><span className="empty-icon"><Wallet size={20} /></span>
          <div className="bank-actions">
            <button className="button icon-button" type="button" onClick={() => openBank("edit", bank)} aria-label={"Editar " + bank.name}><Pencil size={16} /></button>
            <button className="button icon-button danger" type="button" onClick={() => openBank("delete", bank)} aria-label={"Apagar " + bank.name}><Trash2 size={16} /></button>
          </div>
        </div>
        <h2>{bank.name} {bankroll?.id === bank.id && <span className="badge">Selecionada</span>}</h2>
        <p>Saldo disponível</p><strong>{money(bank.current_balance, bank.currency)}</strong>
        <p>Saldo inicial {money(bank.initial_balance, bank.currency)}</p>
        {Number(bank.balance_adjustment) !== 0 && bank.balance_adjustment != null && <p>Ajuste manual {money(bank.balance_adjustment, bank.currency)}</p>}
        <p>1 unidade · {riskLabel(bank.initial_balance, bank.unit_type, bank.unit_value, bank.currency)}
          {bank.unit_type === "percentage" && " (" + number(bank.unit_value) + "% do saldo inicial)"}</p>
      </article>)}
    </div> : <div className="panel"><Empty icon={Wallet} title={loading ? "Carregando bancas…" : "Nenhuma banca cadastrada"} /></div>}
    <section className="panel account-panel"><div><h2>Conta</h2><p>{email}</p></div>
      <button type="button" className="button" onClick={signOut}><LogOut size={17} /> Sair da conta</button></section>
  </>;
}
