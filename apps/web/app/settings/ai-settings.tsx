"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { AiPrefs } from "@/lib/ai-features";
import { createClient } from "@/lib/supabase/client";

type Save = (prefs: AiPrefs) => Promise<boolean>;

const defaultSave: Save = async (prefs) => {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return false;
  const { error } = await supabase
    .from("ai_prefs")
    .upsert({ user_id: data.user.id, ...prefs, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  return !error;
};

export function AiSettings({ initial, save = defaultSave }: { initial: AiPrefs; save?: Save }) {
  const [prefs, setPrefs] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);

  const box = (key: keyof AiPrefs, label: string, hint: string) => (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-4"
        checked={prefs[key]}
        onChange={() => setPrefs((p) => ({ ...p, [key]: !p[key] }))}
      />
      <span>
        {label}
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );

  return (
    <section aria-labelledby="ai-title" className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 id="ai-title" className="font-semibold">AI features and privacy</h2>
      <p className="text-sm text-muted-foreground">
        Optional. Everything in StudyPilot works without AI. Your name, email and USN are never sent.
      </p>
      {box("ai_features", "Turn on AI features", "Uses the app's own AI, when the college has set one up (up to 20 a day). Not needed if you use your own key above.")}
      {box("never_send_content", "Never send my content to AI", "Applies to the app's AI and your own key: your plan and uploaded papers are never sent. Syllabus and shared questions still can be.")}
      <div className="flex items-center gap-3">
        <Button type="button" onClick={async () => setStatus((await save(prefs)) ? "Saved." : "Couldn't save. Try again.")}>
          Save AI settings
        </Button>
        {status && <p role="status" className="text-sm">{status}</p>}
      </div>
    </section>
  );
}
