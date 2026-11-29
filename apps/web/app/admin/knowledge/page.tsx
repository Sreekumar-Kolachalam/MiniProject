import { connection } from "next/server";
import { Suspense } from "react";

import { todayIST } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

import { DocumentEditor, type KbDocument } from "./document-editor";

export const metadata = { title: "College documents · StudyPilot" };

export default function KnowledgePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">College documents</h1>
      <p className="text-sm text-muted-foreground">
        The assistant answers only from these documents and trusted announcements. Saving a document marks you as
        the person who verified it.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Documents />
      </Suspense>
    </main>
  );
}

async function Documents() {
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { data: me } = await supabase.from("profiles").select("role, college_id").eq("id", claims?.claims?.sub ?? "").maybeSingle();
  if (me?.role !== "admin") return <p role="alert" className="text-sm">This page is for admins only.</p>;
  if (!me.college_id) return <p className="text-sm">Choose your college in onboarding first.</p>;
  const { data } = await supabase
    .from("kb_documents")
    .select("id, title, source_url, last_updated, body, status")
    .eq("college_id", me.college_id)
    .order("title");
  return <DocumentEditor collegeId={me.college_id} documents={(data ?? []) as KbDocument[]} today={todayIST()} />;
}
