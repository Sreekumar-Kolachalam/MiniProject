import { Bot, GraduationCap, LineChart, Megaphone, MessageCircleQuestion, Search, type LucideIcon } from "lucide-react";

/** The main places in the app (change requests #1, #4, #14 and #16). */
export type NavItem = { href: string; label: string; hint: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { href: "/study", label: "Study for exam", hint: "Pick a subject, get a day-by-day plan", icon: GraduationCap },
  { href: "/tutor", label: "AI Tutor", hint: "Explains topics at your level, then checks you got it", icon: Bot },
  { href: "/progress", label: "Progress", hint: "Graphs of how you're improving", icon: LineChart },
  { href: "/announcements", label: "Announcements", hint: "Deadlines and changes from your class", icon: Megaphone },
  { href: "/search", label: "Search", hint: "Find questions, notes and topics, or upload notes and papers", icon: Search },
  { href: "/assistant", label: "Ask the college", hint: "Answers from your college's documents", icon: MessageCircleQuestion },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
