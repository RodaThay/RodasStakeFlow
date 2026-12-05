import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";

export async function GET(request) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await serverClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.redirect(new URL("/login?confirmacao=erro", request.url));
}
