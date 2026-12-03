import { connection } from "next/server";
import { Suspense } from "react";

import { createClient } from "@/lib/supabase/server";

import { decideTeacher } from "./actions";
import { TeacherRow, type TeacherRequest } from "./teacher-row";

export const metadata = { title: "Teacher requests · StudyPilot" };

/** Change request #17: admins approve teacher accounts. */
export default function TeacherRequestsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Teacher requests</h1>
      <p className="text-sm text-muted-foreground">
        People who said &quot;I am a teacher&quot; at sign-up. Approve only staff you can confirm: a
        teacher&apos;s announcements, notes, papers and example answers are marked &quot;By teacher&quot;
        and confirmed straight away, and teachers can see the progress of students who share it.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Queue />
      </Suspense>
    </main>
  );
}

async function Queue() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("teacher_request_queue");
  if (error?.code === "42501") return <p role="alert" className="text-sm">This page is for admins only.</p>;
  if (error) return <p role="alert" className="text-sm text-destructive">Could not load requests.</p>;
  const requests = (data ?? []) as TeacherRequest[];
  if (!requests.length) return <p className="text-sm text-muted-foreground">No teacher requests waiting.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {requests.map((r) => (
        <TeacherRow key={r.user_id} request={r} decide={decideTeacher} />
      ))}
    </ul>
  );
}
