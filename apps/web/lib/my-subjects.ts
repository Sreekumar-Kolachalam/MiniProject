import type { Subject } from "./onboarding";

/**
 * Each student's own subject list (change request #10): all core subjects of their
 * branch + semester, plus at most one elective per elective group.
 */

export type SubjectGroups = { core: Subject[]; electives: { group: string; subjects: Subject[] }[] };

export function groupSubjects(subjects: Subject[]): SubjectGroups {
  const sorted = [...subjects].sort((a, b) => a.code.localeCompare(b.code));
  const core = sorted.filter((s) => (s.kind ?? "core") === "core");
  const byGroup = new Map<string, Subject[]>();
  for (const s of sorted.filter((x) => x.kind === "elective")) {
    const group = s.elective_group ?? "Elective";
    byGroup.set(group, [...(byGroup.get(group) ?? []), s]);
  }
  return { core, electives: [...byGroup].map(([group, list]) => ({ group, subjects: list })) };
}

/** What a new student starts with: every core subject ticked, no elective chosen yet. */
export function defaultSelection(subjects: Subject[]): string[] {
  return groupSubjects(subjects).core.map((s) => s.id);
}

/** The chosen ids if they make sense for this list, else a message for the student. */
export function checkSelection(
  selected: string[],
  subjects: Subject[],
): { ok: true; ids: string[] } | { ok: false; message: string } {
  const known = new Map(subjects.map((s) => [s.id, s]));
  const ids = [...new Set(selected)].filter((id) => known.has(id));
  if (ids.length !== new Set(selected).size) return { ok: false, message: "Some of those subjects aren't offered for your semester." };
  if (ids.length === 0) return { ok: false, message: "Pick at least one subject." };
  const perGroup = new Map<string, number>();
  for (const id of ids) {
    const s = known.get(id)!;
    if (s.kind === "elective") {
      const g = s.elective_group ?? "Elective";
      perGroup.set(g, (perGroup.get(g) ?? 0) + 1);
    }
  }
  const twice = [...perGroup].find(([, n]) => n > 1);
  if (twice) return { ok: false, message: `Pick only one elective from ${twice[0]}.` };
  return { ok: true, ids };
}

/** Rows to add and remove to go from the saved list to the new one. */
export function selectionDiff(saved: string[], next: string[]): { add: string[]; remove: string[] } {
  const before = new Set(saved);
  const after = new Set(next);
  return { add: next.filter((id) => !before.has(id)), remove: saved.filter((id) => !after.has(id)) };
}

/** "PE-1" -> "Professional elective 1"; anything else is shown as it is. */
export function electiveGroupLabel(group: string): string {
  const m = /^PE-(\d+)$/.exec(group);
  return m ? `Professional elective ${m[1]}` : group;
}
