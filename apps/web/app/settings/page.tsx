import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ShareProgress } from "@/components/progress/share-progress";
import { builtinAiReady, loadAiPrefsRaw, loadLlmSettings } from "@/lib/ai-features-server";
import { createClient } from "@/lib/supabase/server";

import { AiModeSettings } from "./ai-mode-settings";
import { AiSettings } from "./ai-settings";
import { DeleteAccount } from "./delete-account";
import { NotificationSettings, type Prefs } from "./notification-settings";

export const metadata = { title: "Settings · StudyPilot" };

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">← Your subjects</Link>
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Reminders />
      </Suspense>
      <Suspense fallback={null}>
        <AiChoices />
      </Suspense>
      <Suspense fallback={null}>
        <Sharing />
      </Suspense>
      <p className="text-sm">
        Read how we use your data in the <Link href="/privacy" className="underline">privacy notice</Link>.
      </p>
      <DeleteAccount />
    </main>
  );
}

async function Reminders() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.from("notification_prefs").select("*").maybeSingle();
  const prefs: Prefs = {
    email_enabled: data?.email_enabled ?? true,
    telegram_enabled: data?.telegram_enabled ?? true,
    plan_reminders: data?.plan_reminders ?? true,
    deadline_reminders: data?.deadline_reminders ?? true,
    quiet_hours_start: data?.quiet_hours_start?.slice(0, 5) ?? null,
    quiet_hours_end: data?.quiet_hours_end?.slice(0, 5) ?? null,
    telegram_linked: Boolean(data?.telegram_chat_id),
  };
  return <NotificationSettings initial={prefs} />;
}

async function AiChoices() {
  await connection();
  const [prefs, llm, ready] = await Promise.all([loadAiPrefsRaw(), loadLlmSettings(), builtinAiReady()]);
  return (
    <>
      <AiModeSettings initial={llm} builtinReady={ready} />
      <AiSettings initial={prefs} />
    </>
  );
}

/** Change request #16: whether teachers see this student's progress graphs. */
async function Sharing() {
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;
  const { data } = await supabase.from("profiles").select("share_progress").eq("id", userId).maybeSingle();
  return <ShareProgress initial={data?.share_progress ?? false} />;
}
