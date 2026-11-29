import { connection } from "next/server";
import { Suspense } from "react";

import { createClient } from "@/lib/supabase/server";

import { AiKillSwitch } from "./ai-kill-switch";
import { ModerationRow, type ModerationItem } from "./moderation-row";

export const metadata = { title: "Moderation · StudyPilot" };

export default function ModerationPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Moderation</h1>
      <p className="text-sm text-muted-foreground">
        Open reports, most-reported first. Taking something down costs its author 1 reputation point.
        Banned users can still study but can&apos;t post, confirm, vote or report.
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
  const { data, error } = await supabase.rpc("moderation_queue");
  if (error?.code === "42501") return <p role="alert" className="text-sm">This page is for admins only.</p>;
  if (error) return <p role="alert" className="text-sm text-destructive">Could not load reports.</p>;
  const items = (data ?? []) as ModerationItem[];
  const { data: flag } = await supabase.from("app_flags").select("enabled").eq("key", "ai").maybeSingle();
  return (
    <>
      <AiKillSwitch initial={flag?.enabled ?? true} />
      {items.length ? (
        <ul className="flex flex-col gap-2">{items.map((i) => <ModerationRow key={i.flag_id} item={i} />)}</ul>
      ) : (
        <p className="text-sm text-muted-foreground">No open reports.</p>
      )}
    </>
  );
}
