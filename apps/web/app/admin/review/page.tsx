import { connection } from "next/server";
import { Suspense } from "react";

import { groupTopics, type QueueItem } from "@/lib/review";
import { createClient } from "@/lib/supabase/server";

import { fixTag } from "./actions";
import { ReviewRow } from "./review-row";

export const metadata = { title: "Tag review · StudyPilot" };

export default function ReviewPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tag review queue</h1>
        <p className="text-sm text-muted-foreground">
          Questions the tagger couldn&apos;t place confidently. Pick the right topic; adding a
          keyword helps it get similar questions right next time.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <ReviewQueue />
      </Suspense>
    </main>
  );
}

async function ReviewQueue() {
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  const { data: profile } = userId
    ? await supabase.from("profiles").select("role").eq("id", userId).maybeSingle()
    : { data: null };
  if (profile?.role !== "admin") {
    return <p role="alert" className="text-sm">This page is for admins only.</p>;
  }

  const { data: queue, error } = await supabase.rpc("review_queue", { p_limit: 100 });
  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Could not load the queue. Refresh to try again.
      </p>
    );
  }
  const items = (queue ?? []) as QueueItem[];
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing to review. 🎉</p>;
  }

  const subjectIds = [...new Set(items.map((i) => i.subject_id))];
  const { data: units } = await supabase
    .from("syllabus_units")
    .select("id, subject_id, unit_no, title, syllabus_topics(id, name)")
    .in("subject_id", subjectIds);
  const topicsBySubject = groupTopics(units ?? []);

  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <ReviewRow
          key={item.question_id}
          item={item}
          units={topicsBySubject[item.subject_id] ?? []}
          save={fixTag}
        />
      ))}
    </ul>
  );
}
