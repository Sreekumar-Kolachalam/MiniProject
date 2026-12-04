import { Search } from "lucide-react";
import Link from "next/link";

import { TrendLabel } from "@/components/progress/progress-view";
import { buttonVariants } from "@/components/ui/button";
import { shortDate, type Summary } from "@/lib/progress";

export type ClassStudent = {
  id: string;
  name: string | null;
  usn: string | null;
  branch: string | null;
  semester: number | null;
  summary: Summary;
  lastAt: string | null;
};

/** "Find a student by USN" (#21): a plain GET form, so the search is in the address bar. */
function UsnSearch({ query }: { query: string }) {
  return (
    <form method="get" role="search" className="flex flex-wrap items-end gap-2">
      <label className="flex flex-1 flex-col gap-1.5 text-sm">
        <span className="font-medium">Find a student by USN</span>
        <input
          name="usn"
          defaultValue={query}
          maxLength={14}
          autoComplete="off"
          placeholder="e.g. 1RY22CS045 or CS045"
          className="h-10 rounded-lg border border-input bg-background px-3 text-sm uppercase placeholder:normal-case"
        />
      </label>
      <button type="submit" className={buttonVariants({ size: "lg" })}>
        <Search className="size-4" aria-hidden /> Find
      </button>
      {query && <Link href="/teacher" className="text-sm underline">Show everyone</Link>}
    </form>
  );
}

/** Change request #16 + #21: the students who share their progress, findable by USN. */
export function ClassList({ students, query, total }: { students: ClassStudent[]; query: string; total: number }) {
  return (
    <div className="flex flex-col gap-4">
      <UsnSearch query={query} />
      {query && (
        <p role="status" className="text-sm text-muted-foreground">
          {students.length === 0
            ? `No student with USN “${query}” shares their progress with you. Only students at your college who switch on “Share my progress” can be found.`
            : `${students.length} of ${total} student${total === 1 ? "" : "s"} match “${query}”.`}
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {students.map((s) => (
          <li key={s.id}>
            <Link href={`/progress?student=${s.id}`} className="flex flex-col gap-1 rounded-xl border p-4 hover:bg-muted">
              <span className="font-medium">{s.name ?? "Student (no name set)"}</span>
              <span className="text-xs text-muted-foreground">
                {[s.usn ?? "No USN given", s.branch, s.semester ? `Sem ${s.semester}` : null].filter(Boolean).join(" · ")}
              </span>
              <TrendLabel trend={s.summary.trend} />
              <span className="text-xs text-muted-foreground">
                {s.summary.sessions} sessions · {s.summary.fasterTopics} of {s.summary.topics} topics now faster
                {s.lastAt ? ` · last ${shortDate(s.lastAt)}` : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
