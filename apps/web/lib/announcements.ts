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
  unverified: { label: "Unconfirmed", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  confirmed: { label: "Confirmed by classmates", className: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200" },
  official: { label: "Official", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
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
  deadline: z.string().nullable(),
});
