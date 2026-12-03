"use client";

import { ArrowBigDown, ArrowBigUp } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  applyVote,
  canVote,
  deadlineParts,
  DOWNVOTES_TO_DISPUTE,
  formatDeadline,
  KIND_INFO,
  SOURCE_LABEL,
  STATE_BADGE,
  UPVOTES_NEEDED,
  type Announcement,
  type Vote,
} from "@/lib/announcements";
import { createClient } from "@/lib/supabase/client";
import { TeacherBadge } from "@/components/teacher-badge";
import { cn } from "@/lib/utils";

type Actions = {
  /** Save the student's vote: +1, -1, or null to remove it. */
  vote: (id: string, value: Vote | null, hadVote: boolean) => Promise<boolean>;
  report: (id: string, reason: string) => Promise<boolean>;
};

const defaultActions: Actions = {
  async vote(id, value, hadVote) {
    const supabase = createClient();
    if (value === null) {
      const { data } = await supabase.auth.getUser();
      const { error } = await supabase.from("confirmations").delete().eq("announcement_id", id).eq("user_id", data.user?.id ?? "");
      return !error;
    }
    const { error } = hadVote
      ? await supabase.from("confirmations").update({ value, updated_at: new Date().toISOString() }).eq("announcement_id", id)
      : await supabase.from("confirmations").insert({ announcement_id: id, value });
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
  const [busy, setBusy] = useState(false);
  const badge = STATE_BADGE[a.state];
  const kind = KIND_INFO[a.kind];

  async function vote(pressed: Vote) {
    const next = applyVote(a, pressed);
    setBusy(true);
    const ok = await actions.vote(a.id, next.my_vote, a.my_vote !== null);
    setBusy(false);
    if (!ok) return setMessage("Couldn't save your vote. Try again.");
    setMessage(null);
    setA(next);
  }

  async function report(reason: string) {
    setMessage((await actions.report(a.id, reason)) ? "Thanks, an admin will check it." : "Couldn't send the report.");
  }

  return (
    <li className={cn("flex gap-4 rounded-xl border bg-card p-4", a.state === "disputed" && "opacity-75")}>
      {a.deadline ? <DateBlock iso={a.deadline} unconfirmed={a.state !== "confirmed" && a.state !== "official"} /> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-medium text-background">{kind.label}</span>
          {a.by_teacher ? <TeacherBadge /> : <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>}
          {a.subject_code && <span className="rounded-full border px-2 py-0.5 font-mono text-xs text-muted-foreground">{a.subject_code}</span>}
          <span className="text-xs text-muted-foreground">{SOURCE_LABEL[a.source]}</span>
        </div>
        <p className="font-semibold leading-snug">{a.title}</p>
        {a.body && <p className="text-sm text-muted-foreground">{a.body}</p>}
        {a.deadline && (
          <p className="text-sm">
            <span className="text-muted-foreground">{kind.dateLabel}: </span>
            {formatDeadline(a.deadline)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <div className="inline-flex items-center rounded-lg border" role="group" aria-label="Is this true?">
            <VoteButton
              label={`This is true (${a.upvotes})`}
              count={a.upvotes}
              active={a.my_vote === 1}
              disabled={!canVote(a) || busy}
              onClick={() => vote(1)}
              icon={<ArrowBigUp className="size-4" aria-hidden />}
              activeClass="text-emerald-700 dark:text-emerald-300"
            />
            <span className="h-5 w-px bg-border" aria-hidden />
            <VoteButton
              label={`This is false (${a.downvotes})`}
              count={a.downvotes}
              active={a.my_vote === -1}
              disabled={!canVote(a) || busy}
              onClick={() => vote(-1)}
              icon={<ArrowBigDown className="size-4" aria-hidden />}
              activeClass="text-red-700 dark:text-red-300"
            />
          </div>
          {a.state === "unverified" && <span>{a.upvotes}/{UPVOTES_NEEDED} upvotes to confirm</span>}
          {a.state === "disputed" && <span>Many classmates say this is wrong ({DOWNVOTES_TO_DISPUTE}+ downvotes). Not added to plans.</span>}
          {a.is_mine && <span>Your post</span>}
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

function VoteButton(props: {
  label: string;
  count: number;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  activeClass: string;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      aria-pressed={props.active}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1 px-2.5 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent",
        props.active ? props.activeClass : "text-muted-foreground",
      )}
    >
      {props.icon}
      {props.count}
    </button>
  );
}

/** The date as a big calendar block, so it stands out (change request #5). Dashed until trusted. */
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
