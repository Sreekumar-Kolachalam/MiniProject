import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ProgressView } from "@/components/progress/progress-view";
import { ShareProgress } from "@/components/progress/share-progress";
import { loadProgress } from "@/lib/progress-server";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Progress · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Params = Promise<Record<string, string | string[] | undefined>>;

/** Change request #16: how a student is improving, from their check-ins. */
export default function ProgressPage({ searchParams }: { searchParams: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading progress…</p>}>
        <Progress searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Progress({ searchParams }: { searchParams: Params }) {
  await connection();
  const params = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/progress");

  const asked = typeof params.student === "string" && UUID.test(params.student) ? params.student : null;
  const studentId = asked && asked !== userId ? asked : userId;
  const own = studentId === userId;
  const [{ data: me }, { data: student }, data] = await Promise.all([
    supabase.from("profiles").select("role, share_progress").eq("id", userId).maybeSingle(),
    own ? Promise.resolve({ data: null }) : supabase.from("profiles").select("name, share_progress").eq("id", studentId).maybeSingle(),
    loadProgress(supabase, studentId),
  ]);

  if (!own && (me?.role !== "faculty" || !student?.share_progress)) {
    return (
      <p role="alert" className="text-sm">
        This student&apos;s progress isn&apos;t shared with you. <Link href="/teacher" className="underline">Back to your class</Link>
      </p>
    );
  }

  return (
    <>
      <div className="space-y-1">
        {!own && <Link href="/teacher" className="text-sm text-muted-foreground underline">← Your class</Link>}
        <h1 className="text-2xl font-semibold tracking-tight">{own ? "My progress" : `${student?.name ?? "Student"}'s progress`}</h1>
        <p className="text-sm text-muted-foreground">
          How study time, pace and understanding change from session to session. A topic that took 60 minutes and
          then 30 shows up here as 50% faster.
        </p>
      </div>
      {data === null ? (
        <p role="alert" className="text-sm text-destructive">Could not load progress. Refresh to try again.</p>
      ) : (
        <ProgressView checkins={data.checkins} checks={data.checks} who={own ? "you" : (student?.name ?? "this student")} />
      )}
      {own && <ShareProgress initial={me?.share_progress ?? false} />}
    </>
  );
}
