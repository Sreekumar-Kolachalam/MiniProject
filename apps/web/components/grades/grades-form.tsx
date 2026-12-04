"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  bestPossible,
  cgpa,
  neededPaper,
  PASS_GRADES,
  planForSgpa,
  result,
  sgpa,
  type Entry,
  type Grade,
  type Past,
} from "@/lib/grades";

export type SaveGrades = (semester: number, entries: Entry[], past: Past[]) => Promise<boolean>;

const input = "h-9 w-20 rounded-lg border border-input bg-background px-2 text-sm tabular-nums";
const num = (v: string, max: number): number | null => {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : null;
};

/** SGPA / CGPA calculator and "what do I need in the exam?" (change request #18). */
export function GradesForm({
  semester,
  initial,
  initialPast,
  save,
}: {
  semester: number;
  initial: Entry[];
  initialPast: Past[];
  save: SaveGrades;
}) {
  const [entries, setEntries] = useState(initial);
  const [past, setPast] = useState<Past[]>(
    Array.from({ length: Math.max(0, semester - 1) }, (_, i) => initialPast.find((p) => p.semester === i + 1) ?? { semester: i + 1, sgpa: 0, credits: 0 }),
  );
  const [target, setTarget] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const now = sgpa(entries);
  // Saved: every semester with an SGPA (one typed at sign-up may have no credits yet, #20).
  // The CGPA counts only semesters with credits.
  const savedPast = past.filter((p) => p.sgpa > 0);
  const filledPast = savedPast.filter((p) => p.credits > 0);
  const needCredits = savedPast.filter((p) => p.credits <= 0).map((p) => p.semester);
  const overall = cgpa(filledPast, now);
  const targetValue = num(target, 10);
  const plan = targetValue ? planForSgpa(entries, targetValue) : null;

  const update = (key: string, change: Partial<Entry>) =>
    setEntries((all) => all.map((e) => (e.key === key ? { ...e, ...change } : e)));

  async function onSave() {
    setBusy(true);
    const ok = await save(semester, entries, savedPast);
    setBusy(false);
    setStatus(ok ? "Saved. Only you can see your marks." : "Couldn't save. Try again.");
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Your courses" className="flex flex-col gap-2">
        <h2 className="font-semibold">Semester {semester}</h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Course</th>
                <th className="p-2 font-medium">Credits</th>
                <th className="p-2 font-medium">Internal (CIE)</th>
                <th className="p-2 font-medium">Exam paper (/100)</th>
                <th className="p-2 font-medium">Aiming for</th>
                <th className="p-2 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.key} className="border-t align-top">
                  <td className="p-2">
                    <span className="font-mono text-xs">{e.code}</span>
                    <span className="block">{e.name}</span>
                  </td>
                  <td className="p-2 tabular-nums">{e.credits}</td>
                  <td className="p-2">
                    <input
                      aria-label={`${e.code} internal marks out of ${e.cieOnly ? 100 : 50}`}
                      className={input}
                      inputMode="decimal"
                      value={e.cie ?? ""}
                      onChange={(ev) => update(e.key, { cie: num(ev.target.value, e.cieOnly ? 100 : 50) })}
                    />
                    <span className="ml-1 text-xs text-muted-foreground">/{e.cieOnly ? 100 : 50}</span>
                  </td>
                  <td className="p-2">
                    {e.cieOnly ? (
                      <span className="text-xs text-muted-foreground">No exam</span>
                    ) : (
                      <input
                        aria-label={`${e.code} exam marks out of 100`}
                        className={input}
                        inputMode="decimal"
                        placeholder="not yet"
                        value={e.see ?? ""}
                        onChange={(ev) => update(e.key, { see: num(ev.target.value, 100) })}
                      />
                    )}
                  </td>
                  <td className="p-2">
                    <select
                      aria-label={`${e.code} target grade`}
                      className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
                      value={e.target ?? ""}
                      onChange={(ev) => update(e.key, { target: (ev.target.value || null) as Grade | null })}
                    >
                      <option value="">—</option>
                      {PASS_GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </td>
                  <td className="p-2 text-xs"><Outcome entry={e} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="SGPA and CGPA" className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border p-4">
          <p className="text-xs text-muted-foreground">SGPA, semester {semester}{now?.projected ? " (with your targets)" : ""}</p>
          <p className="text-3xl font-semibold tabular-nums">{now ? now.value.toFixed(2) : "—"}</p>
          {now?.missing.length ? <p className="text-xs text-muted-foreground">Not counted yet (no marks or target): {now.missing.join(", ")}</p> : null}
        </div>
        <div className="rounded-xl border p-4">
          <p className="text-xs text-muted-foreground">CGPA so far</p>
          <p className="text-3xl font-semibold tabular-nums">{overall !== null ? overall.toFixed(2) : "—"}</p>
          {semester > 1 && !filledPast.length && <p className="text-xs text-muted-foreground">Add earlier semesters below.</p>}
        </div>
      </section>

      <section aria-label="Aim for an SGPA" className="flex flex-col gap-2 rounded-xl border p-4">
        <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
          I want an SGPA of
          <input aria-label="Target SGPA" className={input} inputMode="decimal" placeholder="8.5" value={target} onChange={(e) => setTarget(e.target.value)} />
        </label>
        {targetValue && !plan && <p className="text-sm text-muted-foreground">Every course already has its result, so the SGPA can&apos;t change.</p>}
        {plan && (
          <div className="text-sm">
            {plan.possible ? (
              <p>Aim for an average of {plan.averagePoints} grade points in the courses still to come:</p>
            ) : (
              <p className="font-medium">That SGPA isn&apos;t reachable with these internal marks. The closest plan:</p>
            )}
            <ul className="mt-1 list-disc pl-5">
              {plan.courses.map((c) => (
                <li key={c.code}>
                  <span className="font-mono text-xs">{c.code}</span>: {c.grade}
                  {c.paper !== null && (c.possible ? `, at least ${c.paper}/100 in the exam` : `, would need ${c.paper}/100 (not possible)`)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {semester > 1 && (
        <section aria-label="Earlier semesters" className="flex flex-col gap-2">
          <h2 className="font-semibold">Earlier semesters (for the CGPA)</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {past.map((p, i) => (
              <div key={p.semester} className="flex items-center gap-2 text-sm">
                <span className="w-14">Sem {p.semester}</span>
                <input aria-label={`Semester ${p.semester} SGPA`} className={input} inputMode="decimal" placeholder="SGPA" value={p.sgpa || ""}
                  onChange={(e) => setPast((all) => all.map((x, j) => (j === i ? { ...x, sgpa: num(e.target.value, 10) ?? 0 } : x)))} />
                <input aria-label={`Semester ${p.semester} credits`} className={input} inputMode="numeric" placeholder="credits" value={p.credits || ""}
                  onChange={(e) => setPast((all) => all.map((x, j) => (j === i ? { ...x, credits: Math.round(num(e.target.value, 40) ?? 0) } : x)))} />
              </div>
            ))}
          </div>
          {needCredits.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Add the credits for semester {needCredits.join(", ")} to count {needCredits.length === 1 ? "it" : "them"} in your CGPA.
            </p>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void onSave()} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      </div>
    </div>
  );
}

function Outcome({ entry: e }: { entry: Entry }) {
  const r = result(e);
  if (r.kind === "graded") {
    return (
      <span>
        <span className="font-semibold">{r.grade}</span> ({r.points} points) · total {r.total}
        {r.note && <span className="block text-muted-foreground">{r.note}</span>}
      </span>
    );
  }
  if (r.kind === "not eligible") return <span className="text-destructive">{r.note}</span>;
  if (e.cie === null) return <span className="text-muted-foreground">Enter your internal marks</span>;
  if (e.cieOnly) return null;
  const goal = e.target ?? "P";
  const need = neededPaper(e.cie, goal);
  return need.possible ? (
    <span>
      For {goal === "P" ? "a pass" : `grade ${goal}`}: <span className="font-semibold">{need.paper}/100</span> in the exam
    </span>
  ) : (
    <span>
      {goal} isn&apos;t reachable; the best now is {bestPossible(e.cie)}
    </span>
  );
}
