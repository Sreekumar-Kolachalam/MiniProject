import Link from "next/link";

import { cn } from "@/lib/utils";

export type TabLink = { href: string; label: string; active: boolean; icon?: React.ReactNode };

/**
 * Tabs as plain links (work without JavaScript, keep the URL shareable).
 * Used by Notes (change request #2) and Announcements (#5).
 */
export function TabLinks({ label, tabs }: { label: string; tabs: TabLink[] }) {
  return (
    <nav aria-label={label} className="flex w-full rounded-xl border bg-muted/60 p-1 sm:w-fit sm:self-start">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors sm:flex-none",
            t.active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t.icon}
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
