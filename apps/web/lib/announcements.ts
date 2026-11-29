import { z } from "zod";

export type AnnouncementState = "unverified" | "confirmed" | "official";
export type Source = "class" | "notice_board" | "group_message" | "other";

export type Announcement = {
  id: string;
  title: string;
  body: string | null;
  deadline: string | null; // ISO
  source: Source;
  state: AnnouncementState;
  subject_code: string | null;
  is_mine: boolean;
  confirmations: number;
  confirmed_by_me: boolean;
};

export const SOURCE_LABEL: Record<Source, string> = {
  class: "Said in class",
  notice_board: "Notice board",
  group_message: "Group message",
  other: "Other",
};

export const STATE_BADGE: Record<AnnouncementState, { label: string; className: string }> = {
  unverified: { label: "Unconfirmed", className: "bg-muted text-muted-foreground" },
  confirmed: { label: "Confirmed by classmates", className: "bg-blue-100 text-blue-900" },
  official: { label: "Official", className: "bg-emerald-100 text-emerald-900" },
};

export const CONFIRMATIONS_NEEDED = 3;

export function canConfirm(a: Announcement): boolean {
  return a.state === "unverified" && !a.is_mine && !a.confirmed_by_me;
}

/** Upcoming deadlines split by trust: only confirmed/official ones count on plans. */
export function splitDeadlines(items: Announcement[], now: Date = new Date()) {
  const upcoming = items
    .filter((a) => a.deadline && new Date(a.deadline) >= now)
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!));
  return {
    trusted: upcoming.filter((a) => a.state !== "unverified"),
    unconfirmed: upcoming.filter((a) => a.state === "unverified"),
  };
}

export function formatDeadline(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}

/** ISO (any zone) -> value for <input type="datetime-local"> in India time. */
export function toLocalInput(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value (India time) -> ISO with +05:30. */
export function fromLocalInput(value: string): string {
  return `${value}:00+05:30`;
}

export const postSchema = z.object({
  title: z.string().trim().min(3, "Write a short title").max(200, "Keep the title under 200 characters"),
  body: z.string().max(4000, "Keep it under 4000 characters"),
  source: z.enum(["class", "notice_board", "group_message", "other"]),
  deadline: z.string().nullable(),
});
