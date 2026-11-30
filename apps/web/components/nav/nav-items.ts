import { CalendarDays, Megaphone, MessageCircleQuestion, Search, type LucideIcon } from "lucide-react";

/** The four main places in the app (change requests #1 and #4). */
export type NavItem = { href: string; label: string; hint: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { href: "/plan", label: "My plan", hint: "What to study today and this week", icon: CalendarDays },
  { href: "/announcements", label: "Announcements", hint: "Deadlines and changes from your class", icon: Megaphone },
  { href: "/search", label: "Search", hint: "Questions, notes and topics in one place", icon: Search },
  { href: "/assistant", label: "Ask the college", hint: "Answers from your college's documents", icon: MessageCircleQuestion },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
