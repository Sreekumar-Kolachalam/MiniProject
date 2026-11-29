"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export type ModerationItem = {
  flag_id: string;
  target_type: "paper" | "note" | "question" | "announcement";
  target_id: string;
  title: string | null;
  owner_id: string | null;
  owner_name: string | null;
  owner_banned: boolean;
  reports: number;
  reasons: string[];
};

type Actions = {
  resolve: (flagId: string, valid: boolean) => Promise<boolean>;
  ban: (userId: string, banned: boolean) => Promise<boolean>;
};

const defaultActions: Actions = {
  async resolve(flagId, valid) {
    return !(await createClient().rpc("resolve_flag", { p_flag_id: flagId, p_valid: valid })).error;
  },
  async ban(userId, banned) {
    return !(await createClient().rpc("set_ban", { p_user: userId, p_banned: banned })).error;
  },
};

const TAKE_DOWN: Record<ModerationItem["target_type"], string> = {
  note: "Take note down",
  announcement: "Remove announcement",
  paper: "Mark report valid",
  question: "Mark report valid",
};

export function ModerationRow({ item, actions = defaultActions }: { item: ModerationItem; actions?: Actions }) {
  const [done, setDone] = useState<string | null>(null);
  const [banned, setBanned] = useState(item.owner_banned);
  const [error, setError] = useState<string | null>(null);

  async function resolve(valid: boolean) {
    if (await actions.resolve(item.flag_id, valid)) setDone(valid ? "Taken down" : "Report rejected");
    else setError("Couldn't save. Try again.");
  }
  async function toggleBan() {
    if (!item.owner_id) return;
    if (await actions.ban(item.owner_id, !banned)) setBanned(!banned);
    else setError("Couldn't change the ban.");
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        {item.target_type} · reported {item.reports}× · {item.reasons.join(", ")}
      </p>
      <p className="font-medium">{item.title ?? "(deleted)"}</p>
      <p className="text-xs text-muted-foreground">
        By {item.owner_name ?? "unknown"}{banned && " · banned"}
      </p>
      {done ? (
        <p role="status" className="text-xs">{done}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="destructive" onClick={() => resolve(true)}>{TAKE_DOWN[item.target_type]}</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => resolve(false)}>Reject report</Button>
          {item.owner_id && (
            <Button type="button" size="sm" variant="ghost" onClick={toggleBan}>{banned ? "Unban user" : "Ban user"}</Button>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </li>
  );
}
