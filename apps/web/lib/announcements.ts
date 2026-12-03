import { z } from "zod";

export type AnnouncementState = "unverified" | "confirmed" | "official" | "disputed";
export type Source = "class" | "notice_board" | "group_message" | "other";
/** What kind of class update it is (change request #8). */
export type Kind = "deadline" | "test" | "cancelled" | "event" | "notice";
export type Vote = 1 | -1;

export type Announcement = {
  id: string;
  title: string;
  body: string | null;
  deadline: string | null; // ISO
  source: Source;
  kind: Kind;
  state: AnnouncementState;
  subject_code: string | null;
  is_mine: boolean;
  upvotes: number;
  downvotes: number;
  my_vote: Vote | null;
  /** Posted by a verified teacher (change request #17): confirmed at once, no voting. */
  by_teacher?: boolean;
};

export const KINDS: Kind[] = ["deadline", "test", "cancelled", "event", "notice"];

/** Label, the date field's wording, and whether a date is needed, per kind. */
export const KIND_INFO: Record<Kind, { label: string; dateLabel: string; needsDate: boolean }> = {
  deadline: { label: "Deadline", dateLabel: "Due", needsDate: true },
  test: { label: "Test / exam", dateLabel: "On", needsDate: true },
  cancelled: { label: "Class cancelled / holiday", dateLabel: "On", needsDate: false },
  event: { label: "Event", dateLabel: "On", needsDate: false },
  notice: { label: "General notice", dateLabel: "Date", needsDate: false },
};

export const SOURCE_LABEL: Record<Source, string> = {
  class: "Said in class",
  notice_board: "Notice board",
  group_message: "Group message",
  other: "Other",
};

export const STATE_BADGE: Record<AnnouncementState, { label: string; className: string }> = {
  unverified: { label: "Unconfirmed", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  confirmed: { label: "Confirmed by classmates", className: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200" },
  official: { label: "Official", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  disputed: { label: "Disputed", className: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
};

/** Trust rule (decision 0011): 5 upvotes -> confirmed; 3+ downvotes and more down than up -> disputed. */
export const UPVOTES_NEEDED = 5;
export const DOWNVOTES_TO_DISPUTE = 3;

/** Students vote on others' posts; official posts are already trusted. */
export function canVote(a: Announcement): boolean {
  return !a.is_mine && a.state !== "official" && !a.by_teacher;
}

/** Same rule as the database trigger, used to update the card straight after a vote. */
export function stateAfterVotes(a: Pick<Announcement, "state" | "upvotes" | "downvotes">): AnnouncementState {
  if (a.state === "official") return "official";
  if (a.downvotes >= DOWNVOTES_TO_DISPUTE && a.downvotes > a.upvotes) return "disputed";
  if (a.upvotes >= UPVOTES_NEEDED) return "confirmed";
  return "unverified";
}

/** Pressing a vote: the same arrow again removes it, the other arrow switches it. */
export function applyVote(a: Announcement, pressed: Vote): Announcement {
  const next: Vote | null = a.my_vote === pressed ? null : pressed;
  let { upvotes, downvotes } = a;
  if (a.my_vote === 1) upvotes -= 1;
  if (a.my_vote === -1) downvotes -= 1;
  if (next === 1) upvotes += 1;
  if (next === -1) downvotes += 1;
  const updated = { ...a, upvotes, downvotes, my_vote: next };
  return { ...updated, state: stateAfterVotes(updated) };
}

/** Upcoming dated posts split by trust: only confirmed/official ones count on plans; disputed ones never. */
export function splitDeadlines(items: Announcement[], now: Date = new Date()) {
  const upcoming = items
    .filter((a) => a.deadline && new Date(a.deadline) >= now)
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!));
  return {
    trusted: upcoming.filter((a) => a.state === "confirmed" || a.state === "official"),
    unconfirmed: upcoming.filter((a) => a.state === "unverified"),
  };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const IST_OFFSET_MS = 5.5 * 3600 * 1000;

/**
 * Date parts in India time, computed by hand (not toLocaleString) so the server and every
 * browser produce exactly the same text: no "am"/"AM" or "Sep"/"Sept" differences.
 */
function istParts(iso: string) {
  const d = new Date(new Date(iso).getTime() + IST_OFFSET_MS);
  const h24 = d.getUTCHours();
  const hour = h24 % 12 === 0 ? 12 : h24 % 12;
  const minute = String(d.getUTCMinutes()).padStart(2, "0");
  return {
    weekday: WEEKDAYS[d.getUTCDay()],
    day: String(d.getUTCDate()),
    month: MONTHS[d.getUTCMonth()],
    time: `${hour}:${minute} ${h24 < 12 ? "am" : "pm"}`,
  };
}

/** "Fri, 11 Dec, 10:00 am" in India time. */
export function formatDeadline(iso: string): string {
  const p = istParts(iso);
  return `${p.weekday}, ${p.day} ${p.month}, ${p.time}`;
}

/** Big calendar-style date for a card: { month: "Dec", day: "11", time: "10:00 am" } in India time. */
export function deadlineParts(iso: string): { month: string; day: string; time: string } {
  const { month, day, time } = istParts(iso);
  return { month, day, time };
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
  kind: z.enum(["deadline", "test", "cancelled", "event", "notice"]).default("deadline"),
  deadline: z.string().nullable(),
});
