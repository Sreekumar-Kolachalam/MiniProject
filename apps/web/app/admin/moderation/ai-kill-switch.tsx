"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type Save = (enabled: boolean) => Promise<boolean>;

const defaultSave: Save = async (enabled) => {
  const { data, error } = await createClient()
    .from("app_flags")
    .update({ enabled, updated_at: new Date().toISOString() })
    .eq("key", "ai")
    .select("key");
  return !error && (data?.length ?? 0) === 1;
};

/** Admins switch every AI feature off (or back on) at once, without a redeploy. */
export function AiKillSwitch({ initial, save = defaultSave }: { initial: boolean; save?: Save }) {
  const [enabled, setEnabled] = useState(initial);
  const [error, setError] = useState(false);

  async function flip() {
    const next = !enabled;
    const ok = await save(next);
    setError(!ok);
    if (ok) setEnabled(next);
  }

  return (
    <section aria-labelledby="ai-switch" className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
      <h2 id="ai-switch" className="font-semibold">AI features</h2>
      <p className="text-sm">{enabled ? "On for students who opted in." : "Switched off for everyone."}</p>
      <Button type="button" variant={enabled ? "destructive" : "default"} onClick={flip}>
        {enabled ? "Switch AI off" : "Switch AI on"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">Couldn&apos;t change it (admins only).</p>}
    </section>
  );
}
