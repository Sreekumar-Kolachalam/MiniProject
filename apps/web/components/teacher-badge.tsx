import { BadgeCheck } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * "By teacher" (change request #17): shown on anything a verified teacher posted. The label
 * comes from the database (set from the author's role by a trigger), never from the browser.
 */
export function TeacherBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-white dark:bg-emerald-400 dark:text-emerald-950",
        className,
      )}
    >
      <BadgeCheck className="size-3.5" aria-hidden />
      By teacher
    </span>
  );
}
