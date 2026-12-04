/** Pages that need a logged-in user. */
export const PROTECTED_PREFIXES = ["/dashboard", "/onboarding", "/subjects", "/admin", "/plan", "/settings", "/announcements", "/search", "/questions", "/assistant", "/study", "/tutor", "/progress", "/teacher", "/papers", "/uploads"] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Only allow same-site relative redirects (blocks "//evil.com" and absolute URLs). */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
