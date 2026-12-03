"use client";

import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

type Save = (share: boolean) => Promise<boolean>;

const defaultSave: Save = async (share) => {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return false;
  const { error } = await supabase.from("profiles").update({ share_progress: share }).eq("id", data.user.id);
  return !error;
};

/**
 * "Share my progress with my teachers" (change request #16). Off by default. Teachers of the
 * student's own college then see the check-in and quick-check graphs, nothing else.
 */
export function ShareProgress({ initial, save = defaultSave }: { initial: boolean; save?: Save }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setBusy(true);
    setOn(next);
    const ok = await save(next);
    setBusy(false);
    if (!ok) {
      setOn(!next);
      setMessage("Couldn't save. Try again.");
    } else {
      setMessage(next ? "Your teachers can now see these graphs." : "Your teachers can no longer see your progress.");
    }
  }

  return (
    <div className="flex flex-col gap-1 rounded-xl border p-4 text-sm">
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-4" checked={on} disabled={busy} onChange={(e) => void toggle(e.target.checked)} />
        <span>
          <span className="font-medium">Share my progress with my teachers</span>
          <span className="block text-muted-foreground">
            Teachers at your college see these graphs (time per session, pace, understanding and quick-check
            scores). Not your marks, plans or AI chats. You can switch this off any time.
          </span>
        </span>
      </label>
      {message && <p role="status" className="pl-7 text-muted-foreground">{message}</p>}
    </div>
  );
}
