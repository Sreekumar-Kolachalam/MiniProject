"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  canConfirm,
  CONFIRMATIONS_NEEDED,
  deadlineParts,
  formatDeadline,
  SOURCE_LABEL,
  STATE_BADGE,
  type Announcement,
} from "@/lib/announcements";
import { createClient } from "@/lib/supabase/client";

type Actions = {
  confirm: (id: string) => Promise<boolean>;
  report: (id: string, reason: string) => Promise<boolean>;
};

const defaultActions: Actions = {
  async confirm(id) {
    const { error } = await createClient().from("confirmations").insert({ announcement_id: id });
    return !error;
  },
  async report(id, reason) {
    const { error } = await createClient().from("flags").insert({ target_type: "announcement", target_id: id, reason });
    return !error || error.code === "23505";
  },
};

export function AnnouncementCard({ item, actions = defaultActions }: { item: Announcement; actions?: Actions }) {
  const [a, setA] = useState(item);
  const [message, setMessage] = useState<string | null>(null);
  const badge = STATE_BADGE[a.state];

  async function confirm() {
    if (!(await actions.confirm(a.id))) return setMessage("Couldn't confirm. Try again.");
    const count = a.confirmations + 1;
    setA({ ...a, confirmed_by_me: true, confirmations: count, state: count >= CONFIRMATIONS_NEEDED ? "confirmed" : a.state });
  }

  async function report(reason: string) {
    setMessage((await actions.report(a.id, reason)) ? "Thanks, an admin will check it." : "Couldn't send the report.");
  }

  return (
    <li className="flex gap-4 rounded-xl border bg-card p-4">
      {a.deadline ? <DateBlock iso={a.deadline} unconfirmed={a.state === "unverified"} /> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>
        {a.subject_code && <span className="rounded-full border px-2 py-0.5 font-mono text-xs text-muted-foreground">{a.subject_code}</span>}
        <span className="text-xs text-muted-foreground">{SOURCE_LABEL[a.source]}</span>
      </div>
      <p className="font-semibold leading-snug">{a.title}</p>
      {a.body && <p className="text-sm text-muted-foreground">{a.body}</p>}
      {a.deadline && (
        <p className="text-sm">
          <span className="text-muted-foreground">Deadline: </span>
          {formatDeadline(a.deadline)}
          {a.state === "unverified" && <span className="text-muted-foreground"> (unconfirmed)</span>}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {a.state === "unverified" && <span>{a.confirmations}/{CONFIRMATIONS_NEEDED} classmates confirmed</span>}
        {canConfirm(a) && (
          <Button type="button" size="sm" variant="outline" onClick={confirm}>I can confirm this</Button>
        )}
        {a.confirmed_by_me && <span>You confirmed this</span>}
        {!a.is_mine && (
          <details>
            <summary className="cursor-pointer">Report</summary>
            <div className="mt-1 flex flex-wrap gap-1">
              {["Wrong date or details", "Fake or spam", "Duplicate"].map((r) => (
                <Button key={r} type="button" size="sm" variant="ghost" onClick={() => report(r)}>{r}</Button>
              ))}
            </div>
          </details>
        )}
      </div>
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
      </div>
    </li>
  );
}

/** The deadline as a big calendar block, so it stands out (change request #5). */
function DateBlock({ iso, unconfirmed }: { iso: string; unconfirmed: boolean }) {
  const { month, day } = deadlineParts(iso);
  return (
    <div
      aria-hidden
      className={`flex size-16 shrink-0 flex-col items-center justify-center rounded-xl leading-none ${unconfirmed ? "border-2 border-dashed border-foreground/40" : "bg-foreground text-background"}`}
    >
      <span className="text-[11px] font-medium uppercase tracking-wide opacity-80">{month}</span>
      <span className="mt-1 text-2xl font-bold">{day}</span>
    </div>
  );
}
