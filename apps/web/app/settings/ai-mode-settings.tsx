"use client";

import { KeyRound, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  deleteLlmKey,
  LLM_PROVIDERS,
  providerLabel,
  saveLlmKey,
  type LlmMode,
  type LlmSettings,
} from "@/lib/ai-features";
import { createClient } from "@/lib/supabase/client";

export type ModeActions = {
  save: (body: { provider: string; model: string; api_key: string }) => Promise<{ provider: string; model: string; key_hint: string }>;
  remove: () => Promise<boolean>;
  setMode: (mode: LlmMode) => Promise<boolean>;
};

const defaultActions: ModeActions = {
  async save(body) {
    const { data } = await createClient().auth.getSession();
    return saveLlmKey(data.session?.access_token ?? "", body);
  },
  async remove() {
    const { data } = await createClient().auth.getSession();
    return deleteLlmKey(data.session?.access_token ?? "");
  },
  async setMode(mode) {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    const userId = data.user?.id ?? "";
    const updated_at = new Date().toISOString();
    const { data: rows, error } = await supabase.from("llm_settings").update({ mode, updated_at }).eq("user_id", userId).select("user_id");
    if (error) return false;
    if (rows.length) return true;
    // First choice ever (standard or built-in): create the row. "Own key" rows are made by saving a key.
    const { error: insertError } = await supabase.from("llm_settings").insert({ user_id: userId, mode, updated_at });
    return !insertError;
  },
};

const SWITCHED: Record<LlmMode, string> = {
  standard: "Switched to standard (no AI).",
  builtin: "Using StudyPilot's built-in AI.",
  own_key: "Using your own AI again.",
};

/**
 * "Standard (no AI)", "StudyPilot AI (built-in)" (#15) or "AI with my own key" (#11, decisions 0016-0017).
 * A key is sent once to our AI service, tested, stored encrypted, and never shown again.
 */
export function AiModeSettings({
  initial,
  builtinReady = true,
  actions = defaultActions,
}: {
  initial: LlmSettings;
  builtinReady?: boolean;
  actions?: ModeActions;
}) {
  const [settings, setSettings] = useState(initial);
  const [choice, setChoice] = useState<LlmMode>(initial.mode);
  const [provider, setProvider] = useState(initial.provider ?? "gemini");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [editing, setEditing] = useState(!initial.key_hint);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const info = LLM_PROVIDERS.find((p) => p.id === provider) ?? LLM_PROVIDERS[0];

  async function pick(mode: LlmMode) {
    setChoice(mode);
    setMessage(null);
    if (mode === "own_key" && !settings.key_hint) return; // no key yet: choosing "own key" just opens the form
    if (await actions.setMode(mode)) {
      setSettings({ ...settings, mode });
      const keyNote = mode !== "own_key" && settings.key_hint ? " Your key stays saved." : "";
      setMessage({ ok: true, text: SWITCHED[mode] + keyNote });
    } else {
      setMessage({ ok: false, text: "Couldn't switch. Try again." });
    }
  }

  async function testAndSave(event: React.FormEvent) {
    event.preventDefault();
    if (apiKey.trim().length < 10) return setMessage({ ok: false, text: "Paste your full API key." });
    setBusy(true);
    setMessage(null);
    try {
      const saved = await actions.save({ provider, model: model.trim(), api_key: apiKey.trim() });
      setSettings({ mode: "own_key", provider: saved.provider, model: saved.model, key_hint: saved.key_hint });
      setChoice("own_key");
      setEditing(false);
      setMessage({ ok: true, text: "Key works and is saved. StudyPilot will use it for AI answers." });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Couldn't check the key." });
    } finally {
      setApiKey(""); // never keep the key around in the page
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    const ok = await actions.remove();
    setBusy(false);
    if (!ok) return setMessage({ ok: false, text: "Couldn't remove the key. Try again." });
    setSettings({ mode: "standard", provider: null, model: null, key_hint: null });
    setChoice("standard");
    setEditing(true);
    setMessage({ ok: true, text: "Key removed. StudyPilot is back to standard." });
  }

  const option = (mode: LlmMode, title: string, text: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-3 has-[:checked]:border-foreground">
      <input type="radio" name="ai-mode" className="mt-1 size-4" checked={choice === mode} onChange={() => pick(mode)} />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{text}</span>
      </span>
    </label>
  );

  return (
    <section aria-labelledby="ai-mode-title" className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 id="ai-mode-title" className="font-semibold">Which AI should StudyPilot use?</h2>
      <div className="grid gap-2">
        {option("standard", "Standard (no AI)", "Plans, analysis, search and answers come from rules and your college's documents. Free and the same every time.")}
        {option(
          "builtin",
          "StudyPilot AI (built-in)",
          builtinReady
            ? "Free, no key needed. Explains topics, answers questions and runs the AI tutor, up to 20 times a day."
            : "Free, no key needed. Not switched on by your college yet: choose it now and it works as soon as it is.",
        )}
        {option("own_key", "AI with my own key", "Paste a key from an AI provider. No daily limit from us; you pay the provider. Marks and plans stay calculated.")}
      </div>

      {choice === "own_key" && (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed p-3">
          {settings.key_hint && !editing ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="inline-flex items-center gap-2">
                <KeyRound className="size-4" aria-hidden />
                {providerLabel(settings.provider)} · <span className="font-mono">{settings.model}</span> · key ending <span className="font-mono">{settings.key_hint}</span>
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)} disabled={busy}>Replace key</Button>
                <Button type="button" variant="destructive" size="sm" onClick={remove} disabled={busy}>Remove key</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={testAndSave} className="flex flex-col gap-3" autoComplete="off">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="llm-provider">Provider</Label>
                  <select id="llm-provider" value={provider} onChange={(e) => setProvider(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm">
                    {LLM_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="llm-model">Model (optional)</Label>
                  <Input id="llm-model" value={model} onChange={(e) => setModel(e.target.value)} placeholder={info.example} maxLength={100} />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="llm-key">API key</Label>
                <Input id="llm-key" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={info.keyHint} autoComplete="off" spellCheck={false} />
              </div>
              <p className="inline-flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                We test the key with one tiny request, then store it encrypted. It&apos;s never shown again (only its last 4
                characters), only used for your own requests, and deleted with your account. Your name, email and USN are
                never sent to the AI. Set a spending limit with your provider.
              </p>
              <div className="flex gap-2">
                <Button type="submit" disabled={busy}>{busy ? "Testing…" : "Test & save key"}</Button>
                {settings.key_hint && <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
              </div>
            </form>
          )}
        </div>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm" : "text-sm text-destructive"}>{message.text}</p>
      )}
    </section>
  );
}
