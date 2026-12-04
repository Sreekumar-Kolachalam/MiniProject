/**
 * Change request #21: a teacher finds a student by USN. The database only lets a teacher read
 * the USNs of students at their college who share their progress, so this search can never
 * find anyone else, whatever is typed.
 */

import { normaliseUsn } from "./onboarding";

/** Whole or part of a USN, any case or spacing: "cs045" matches 1RY22CS045. Empty matches all. */
export function usnMatches(usn: string | null, query: string): boolean {
  const q = normaliseUsn(query);
  if (!q) return true;
  return Boolean(usn && usn.includes(q));
}

/** The students whose USN matches the search, keeping their order. */
export function findByUsn<T extends { usn: string | null }>(students: T[], query: string): T[] {
  return students.filter((s) => usnMatches(s.usn, query));
}

/** The search box's value from the address bar (?usn=…), tidied, at most 12 characters. */
export function usnQuery(raw: string | string[] | undefined): string {
  return typeof raw === "string" ? normaliseUsn(raw).slice(0, 12) : "";
}
