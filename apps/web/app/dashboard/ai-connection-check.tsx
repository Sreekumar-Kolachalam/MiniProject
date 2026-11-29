"use client";

import { useEffect, useState } from "react";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMe, type Me } from "@/lib/ai";
import { createClient } from "@/lib/supabase/client";

type State = { kind: "loading" } | { kind: "ok"; me: Me } | { kind: "error" };

/** Calls the AI service's GET /me with the user's token: proves web -> AI -> Supabase works. */
export function AiConnectionCheck() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const { data } = await createClient().auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error("not logged in");
        const me = await getMe(token);
        if (active) setState({ kind: "ok", me });
      } catch {
        if (active) setState({ kind: "error" });
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, []);

  return (
    <Card size="sm" aria-live="polite">
      <CardHeader>
        <CardTitle className="text-sm">AI service connection</CardTitle>
        <CardDescription>
          {state.kind === "loading" && "Checking…"}
          {state.kind === "ok" &&
            `Connected. The AI service sees you as ${state.me.name ?? state.me.email ?? "you"} (${state.me.role}, ${state.me.college?.name ?? "no college"}).`}
          {state.kind === "error" && "Can't reach the AI service right now."}
        </CardDescription>
      </CardHeader>
    </Card>
  );
}
