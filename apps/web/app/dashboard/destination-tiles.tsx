import Link from "next/link";

import { NAV_ITEMS } from "@/components/nav/nav-items";

/** The four main places as big tiles on the dashboard (change request #4). 2×2 on phones. */
export function DestinationTiles() {
  return (
    <nav aria-label="Go to" className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
      {NAV_ITEMS.map(({ href, label, hint, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className="group flex flex-col gap-3 rounded-xl border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-foreground/30 hover:shadow-md focus-visible:outline-2"
        >
          <span className="flex size-10 items-center justify-center rounded-lg bg-foreground text-background transition-transform group-hover:scale-105">
            <Icon className="size-5" aria-hidden />
          </span>
          <span className="space-y-0.5">
            <span className="block font-semibold">{label}</span>
            <span className="block text-xs leading-snug text-muted-foreground">{hint}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
