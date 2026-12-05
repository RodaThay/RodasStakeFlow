import { refreshSession } from "@/lib/supabase/middleware";

export function proxy(request) {
  return refreshSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.[^/]+$).*)"],
};
