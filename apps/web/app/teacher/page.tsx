import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TrendLabel } from "@/components/progress/progress-view";
import { shortDate, summary, type CheckinRow } from "@/lib/progress";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Your class · StudyPilot" };

/** Change request #16: a teacher's view of the students who share their progress. */
export default function TeacherPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Your class</h1>
        <p className="text-sm text-muted-foreground">
          Students at your college who chose to share their progress. &quot;Improving&quot; means later sessions take
          less time than planned (or understanding went up); &quot;Needs help&quot; means they take longer or understanding
          is low. Open a student to see their graphs.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your class…</p>}>
        <ClassList />
      </Suspense>
    </main>
  );
}

type Student = { id: string; name: string | null; branch: string | null; semester: number | null };

async function ClassList() {
  await connection();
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
  const { data: rows } = await supabase
    .from("task_checkins")
    .select("user_id, topic_id, kind, planned_minutes, actual_minutes, understanding, created_at")
    .in("user_id", list.map((s) => s.id))
    .order("created_at")
    .limit(5000);
  const byStudent = new Map<string, CheckinRow[]>();
  for (const r of rows ?? []) {
    const all = byStudent.get(r.user_id) ?? [];
    all.push({ ...r, topic: null, subject: null });
    byStudent.set(r.user_id, all);
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {list.map((s) => {
        const checkins = byStudent.get(s.id) ?? [];
        const sum = summary(checkins);
        const last = checkins.at(-1);
        return (
          <li key={s.id}>
            <Link href={`/progress?student=${s.id}`} className="flex flex-col gap-1 rounded-xl border p-4 hover:bg-muted">
              <span className="font-medium">{s.name ?? "Student (no name set)"}</span>
              <span className="text-xs text-muted-foreground">
                {[s.branch, s.semester ? `Sem ${s.semester}` : null].filter(Boolean).join(" · ")}
              </span>
              <TrendLabel trend={sum.trend} />
              <span className="text-xs text-muted-foreground">
                {sum.sessions} sessions · {sum.fasterTopics} of {sum.topics} topics now faster
                {last ? ` · last ${shortDate(last.created_at)}` : ""}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
