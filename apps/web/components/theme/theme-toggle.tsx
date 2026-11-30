"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { applyTheme, THEME_KEY, type Theme } from "@/lib/theme";

/** Watches the "dark" class on <html> (set before paint by THEME_SCRIPT, changed by flip()). */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const currentTheme = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");
const serverTheme = (): Theme => "light";

/** Sun/moon button that switches the white and black themes and remembers the choice. */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, currentTheme, serverTheme);

  function flip() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // private browsing: the switch still works for this visit
    }
  }

  const label = theme === "dark" ? "Switch to the white theme" : "Switch to the black theme";
  return (
    <Button type="button" variant="ghost" size="icon" onClick={flip} aria-label={label} title={label}>
      <Sun className="hidden size-5 dark:block" aria-hidden />
      <Moon className="size-5 dark:hidden" aria-hidden />
    </Button>
  );
}
