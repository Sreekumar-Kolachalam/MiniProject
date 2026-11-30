"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { isProtectedPath } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { isActive, NAV_ITEMS } from "./nav-items";

/**
 * One top bar for the whole app (change request #1): logo, the four main places with icons
 * (labels hidden on small screens), the theme switch and log out. Signed-out pages
 * (login, privacy) get just the logo and the theme switch.
 */
export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const signedIn = isProtectedPath(pathname);

  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 px-3 sm:px-6">
        <Link href={signedIn ? "/dashboard" : "/"} className="mr-auto rounded-md focus-visible:outline-2" aria-label="StudyPilot home">
          <Logo />
        </Link>
        {signedIn && (
          <nav aria-label="Main" className="flex items-center gap-0.5 sm:gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  title={label}
                  className={cn(
                    "inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-muted",
                    active ? "bg-foreground text-background hover:bg-foreground/90" : "text-foreground/80",
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden />
                  <span className="sr-only lg:not-sr-only">{label}</span>
                </Link>
              );
            })}
          </nav>
        )}
        <ThemeToggle />
        {signedIn && (
          <form action="/auth/signout" method="post">
            <Button type="submit" variant="ghost" size="icon" aria-label="Log out" title="Log out">
              <LogOut className="size-5" aria-hidden />
            </Button>
          </form>
        )}
      </div>
    </header>
  );
}
