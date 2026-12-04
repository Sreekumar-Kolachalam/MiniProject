import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ClassList, type ClassStudent } from "@/components/teacher/class-list";
import { summary, type CheckinRow } from "@/lib/progress";
import { createClient } from "@/lib/supabase/server";
import { findByUsn, usnQuery } from "@/lib/teacher-search";

export const metadata = { title: "Your class · StudyPilot" };

/** Change request #16: a teacher's view of the students who share their progress. */
export default function TeacherPage({ searchParams }: PageProps<"/teacher">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Your class</h1>
        <p className="text-sm text-muted-foreground">
          Students at your college who chose to share their progress. &quot;Improving&quot; means later sessions take
          less time than planned (or understanding went up); &quot;Needs help&quot; means they take longer or understanding
          is low. Open a student to see their graphs, or find one by USN.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your class…</p>}>
        <ClassLoader searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type Student = { id: string; name: string | null; branch: string | null; semester: number | null };

async function ClassLoader({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const query = usnQuery((await searchParams).usn);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/teacher");
  const { data: me } = await supabase.from("profiles").select("role, college_id").eq("id", userId).maybeSingle();
  if (me?.role !== "faculty") {
    return <p role="alert" className="text-sm">This page is for teachers. Choose &quot;Teacher&quot; in your details and an admin will check it.</p>;
  }
  const { data: students } = await supabase
    .from("profiles")
    .select("id, name, branch, semester")
    .eq("college_id", me.college_id)
    .eq("share_progress", true)
    .neq("id", userId)
    .order("name");
  const list = (students ?? []) as Student[];
  if (!list.length) {
    return <p className="text-sm text-muted-foreground">No students have shared their progress yet. They can switch it on in My progress or Settings.</p>;
  }
  const ids = list.map((s) => s.id);
  // RLS: check-ins and USNs only of students at this college who share their progress (#16, #21).
  const [{ data: rows }, { data: usns }] = await Promise.all([
    supabase
      .from("task_checkins")
      .select("user_id, topic_id, kind, planned_minutes, actual_minutes, understanding, created_at")
      .in("user_id", ids)
      .order("created_at")
      .limit(5000),
    supabase.from("student_usns").select("user_id, usn").in("user_id", ids),
  ]);
  const byStudent = new Map<string, CheckinRow[]>();
  for (const r of rows ?? []) {
    const all = byStudent.get(r.user_id) ?? [];
    all.push({ ...r, topic: null, subject: null });
    byStudent.set(r.user_id, all);
  }
  const usnOf = new Map((usns ?? []).map((u) => [u.user_id, u.usn]));
  const all: ClassStudent[] = list.map((s) => {
    const checkins = byStudent.get(s.id) ?? [];
    return { ...s, usn: usnOf.get(s.id) ?? null, summary: summary(checkins), lastAt: checkins.at(-1)?.created_at ?? null };
  });
  return <ClassList students={findByUsn(all, query)} query={query} total={all.length} />;
}
