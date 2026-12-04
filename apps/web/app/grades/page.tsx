import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { GradesForm } from "@/components/grades/grades-form";
import { OTHER_COURSES, type Entry, type Grade, type Past } from "@/lib/grades";
import { loadStudentSubjects } from "@/lib/my-subjects-server";
import { createClient } from "@/lib/supabase/server";

import { saveGrades } from "./actions";

export const metadata = { title: "Grades & SGPA · StudyPilot" };

/** Change request #18: SGPA / CGPA and what's needed in the exam. */
export default function GradesPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Grades &amp; SGPA</h1>
        <p className="text-sm text-muted-foreground">
          Enter your internal (CIE) marks to see what you need in each exam, and your exam marks when results come
          out. Rules from the VTU 2022 regulations: CIE out of 50 (at least 20 to sit the exam), the exam paper out of
          100 counts as 50 (at least 35 to pass), and at least 40 of 100 overall. Only you can see your marks.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your courses…</p>}>
        <Grades />
      </Suspense>
    </main>
  );
}

type Saved = {
  subject_id: string | null;
  course_code: string | null;
  cie: number | null;
  see: number | null;
  target_grade: Grade | null;
};

async function Grades() {
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/grades");

  const ctx = await loadStudentSubjects(supabase, userId);
  const { data: profile } = await supabase.from("profiles").select("semester").eq("id", userId).maybeSingle();
  const semester = profile?.semester ?? 5;
  const subjects = ctx?.chosen ?? [];
  const [{ data: credits }, { data: saved }, { data: past }] = await Promise.all([
    subjects.length ? supabase.from("subjects").select("id, credits").in("id", subjects.map((s) => s.id)) : Promise.resolve({ data: [] }),
    supabase.from("grade_entries").select("subject_id, course_code, cie, see, target_grade").eq("semester", semester),
    supabase.from("past_semesters").select("semester, sgpa, credits").order("semester"),
  ]);
  const creditOf = new Map((credits ?? []).map((c: { id: string; credits: number | null }) => [c.id, c.credits ?? 0]));
  const savedRows = (saved ?? []) as Saved[];
  const find = (key: string) => savedRows.find((r) => r.subject_id === key || r.course_code === key);
  const fill = (base: Omit<Entry, "cie" | "see" | "target">): Entry => {
    const s = find(base.key);
    return { ...base, cie: s?.cie !== null && s?.cie !== undefined ? Number(s.cie) : null, see: s?.see !== null && s?.see !== undefined ? Number(s.see) : null, target: s?.target_grade ?? null };
  };
  const entries: Entry[] = [
    ...subjects.map((s) => fill({ key: s.id, code: s.code, name: s.name, credits: creditOf.get(s.id) ?? 0, cieOnly: false })),
    ...(OTHER_COURSES[semester] ?? []).map((c) => fill({ key: c.code, code: c.code, name: c.name, credits: c.credits, cieOnly: c.cieOnly })),
  ];
  const earlier = ((past ?? []) as { semester: number; sgpa: number; credits: number | null }[]).map(
    (p): Past => ({ semester: p.semester, sgpa: Number(p.sgpa), credits: p.credits ?? 0 }),
  );
  if (!entries.length) {
    return <p className="text-sm text-muted-foreground">Choose your subjects first (account menu → My subjects).</p>;
  }
  return <GradesForm semester={semester} initial={entries} initialPast={earlier} save={saveGrades} />;
}
