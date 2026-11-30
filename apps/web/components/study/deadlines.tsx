import Link from "next/link";

import { formatDeadline, splitDeadlines, type Announcement } from "@/lib/announcements";

/** Confirmed/official deadlines count; unconfirmed ones are shown but marked. */
export function Deadlines({ items }: { items: Announcement[] }) {
  const { trusted, unconfirmed } = splitDeadlines(items);
  if (!trusted.length && !unconfirmed.length) return null;
  return (
    <section aria-label="Deadlines" className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Deadlines</h2>
        <Link href="/announcements" className="text-xs text-muted-foreground underline">All announcements</Link>
      </div>
      <ul className="flex flex-col gap-1">
        {trusted.map((a) => (
          <li key={a.id}>
            <span className="font-medium">{formatDeadline(a.deadline!)}</span> · {a.title}
            {a.subject_code && <span className="text-muted-foreground"> · {a.subject_code}</span>}
            <span className="ml-1 text-xs text-emerald-700">{a.state === "official" ? "official" : "confirmed"}</span>
          </li>
        ))}
        {unconfirmed.map((a) => (
          <li key={a.id} className="text-muted-foreground">
            {formatDeadline(a.deadline!)} · {a.title} <span className="text-xs">(unconfirmed)</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
