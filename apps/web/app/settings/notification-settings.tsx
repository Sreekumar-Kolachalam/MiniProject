"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

export type Prefs = {
  email_enabled: boolean;
  telegram_enabled: boolean;
  plan_reminders: boolean;
  deadline_reminders: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  telegram_linked: boolean;
};

type Actions = {
  save: (prefs: Omit<Prefs, "telegram_linked">) => Promise<boolean>;
  linkCode: () => Promise<string | null>;
};

const defaultActions: Actions = {
  async save(prefs) {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return false;
    const { error } = await supabase
      .from("notification_prefs")
      .upsert({ user_id: data.user.id, ...prefs }, { onConflict: "user_id" });
    return !error;
  },
  async linkCode() {
    const { data, error } = await createClient().rpc("create_telegram_link_code");
    return error ? null : (data as string);
  },
};

const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "";

export function NotificationSettings({ initial, actions = defaultActions }: { initial: Prefs; actions?: Actions }) {
  const [prefs, setPrefs] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);

  function toggle(key: "email_enabled" | "telegram_enabled" | "plan_reminders" | "deadline_reminders") {
    setPrefs((p) => ({ ...p, [key]: !p[key] }));
  }

  async function save() {
    const { telegram_linked: _linked, ...values } = prefs;
    void _linked;
    const cleaned = {
      ...values,
      quiet_hours_start: values.quiet_hours_start || null,
      quiet_hours_end: values.quiet_hours_end || null,
    };
    setStatus((await actions.save(cleaned)) ? "Saved." : "Couldn't save. Try again.");
  }

  async function getCode() {
    setCode((await actions.linkCode()) ?? "error");
  }

  const box = (key: "email_enabled" | "telegram_enabled" | "plan_reminders" | "deadline_reminders", label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4" checked={prefs[key]} onChange={() => toggle(key)} />
      {label}
    </label>
  );

  return (
    <section aria-labelledby="notify-title" className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 id="notify-title" className="font-semibold">Reminders</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {box("plan_reminders", "Today's plan at 7 AM")}
        {box("deadline_reminders", "Deadlines and new confirmed announcements")}
        {box("email_enabled", "By email")}
        {box("telegram_enabled", "On Telegram")}
      </div>
      <fieldset className="flex flex-wrap items-end gap-3">
        <legend className="mb-1 text-sm">Quiet hours (no messages)</legend>
        <div className="flex flex-col gap-1">
          <Label htmlFor="quiet-start">From</Label>
          <Input id="quiet-start" type="time" value={prefs.quiet_hours_start ?? ""} onChange={(e) => setPrefs((p) => ({ ...p, quiet_hours_start: e.target.value }))} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="quiet-end">To</Label>
          <Input id="quiet-end" type="time" value={prefs.quiet_hours_end ?? ""} onChange={(e) => setPrefs((p) => ({ ...p, quiet_hours_end: e.target.value }))} />
        </div>
      </fieldset>
      <Button type="button" onClick={save} className="w-fit">Save reminders</Button>
      {status && <p role="status" className="text-xs text-muted-foreground">{status}</p>}

      <div className="flex flex-col gap-2 border-t pt-3 text-sm">
        <p className="font-medium">Telegram {prefs.telegram_linked ? "· linked ✓" : ""}</p>
        {!code && (
          <Button type="button" variant="outline" className="w-fit" onClick={getCode}>
            {prefs.telegram_linked ? "Link a different chat" : "Link Telegram"}
          </Button>
        )}
        {code === "error" && <p role="alert" className="text-xs text-destructive">Couldn&apos;t create a code. Try again.</p>}
        {code && code !== "error" && (
          <p role="status">
            Open Telegram{BOT ? <> and find <strong>@{BOT}</strong></> : " and find the StudyPilot bot"}, then send{" "}
            <code className="rounded bg-muted px-1">/start {code}</code> within 15 minutes.
          </p>
        )}
      </div>
    </section>
  );
}
