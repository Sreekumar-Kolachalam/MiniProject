import { NextResponse, type NextRequest } from "next/server";

import { capture } from "@/lib/analytics";
import { safeNextPath } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

/** Magic-link and Google logins land here with a one-time code. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const user = data.user;
      const isNew = user && Date.now() - new Date(user.created_at).getTime() < 10 * 60 * 1000;
      if (user && isNew) await capture("signup", user.id);
      return NextResponse.redirect(`${origin}${next}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
