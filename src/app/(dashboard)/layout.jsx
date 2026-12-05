import { redirect } from "next/navigation";
import { serverClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/AppShell";

export default async function DashboardLayout({ children }) {
  const supabase = await serverClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  return <AppShell userId={data.claims.sub} email={data.claims.email ?? ""}>{children}</AppShell>;
}
