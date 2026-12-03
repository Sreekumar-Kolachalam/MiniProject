"use client";

import { BookMarked, Calculator, ChevronLeft, LogOut, MessageSquare, School, Settings, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { FeedbackButton } from "@/components/feedback/feedback-button";
import { cn } from "@/lib/utils";

/** Account things in one place in the top bar (user request): settings, subjects, college, privacy, feedback, log out. */
export const ACCOUNT_LINKS = [
  { href: "/grades", label: "Grades & SGPA", hint: "SGPA, CGPA and what you need in the exam", icon: Calculator },
  { href: "/settings", label: "Settings", hint: "Reminders, AI, account", icon: Settings },
  { href: "/onboarding/subjects", label: "My subjects", hint: "Choose subjects and elective", icon: BookMarked },
  { href: "/onboarding", label: "College, branch & semester", hint: "Change where you study", icon: School },
  { href: "/privacy", label: "Privacy", hint: "How we use your data", icon: ShieldCheck },
] as const;

const item = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none";

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "feedback">("menu");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    setView("menu");
    setOpen((o) => !o);
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account and settings"
        title="Account and settings"
        className={cn("inline-flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-muted", open && "bg-muted")}
      >
        <UserRound className="size-5" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg">
          {view === "menu" ? (
            <nav aria-label="Account" className="flex flex-col">
              {ACCOUNT_LINKS.map(({ href, label, hint, icon: Icon }) => (
                <Link key={href} href={href} className={item} onClick={() => setOpen(false)}>
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span>
                    <span className="block font-medium">{label}</span>
                    <span className="block text-xs text-muted-foreground">{hint}</span>
                  </span>
                </Link>
              ))}
              <button type="button" className={item} onClick={() => setView("feedback")}>
                <MessageSquare className="size-4 shrink-0" aria-hidden />
                <span>
                  <span className="block font-medium">Send feedback</span>
                  <span className="block text-xs text-muted-foreground">Tell us what to improve</span>
                </span>
              </button>
              <div className="my-1 h-px bg-border" />
              <form action="/auth/signout" method="post">
                <button type="submit" className={cn(item, "text-destructive")}>
                  <LogOut className="size-4 shrink-0" aria-hidden />
                  <span className="font-medium">Log out</span>
                </button>
              </form>
            </nav>
          ) : (
            <div className="flex flex-col gap-2 p-1">
              <button type="button" className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => setView("menu")}>
                <ChevronLeft className="size-3.5" aria-hidden /> Back
              </button>
              <FeedbackButton startOpen onClose={() => setView("menu")} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
