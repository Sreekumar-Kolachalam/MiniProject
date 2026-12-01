import { aiChosen, aiStatusSchema, AI_PREFS_DEFAULT, effectiveLlm, type AiPrefs, type LlmSettings } from "./ai-features";
import { aiRequest } from "./ai";
import { createClient } from "./supabase/server";

/** The student's saved AI choices, exactly as stored (both off until they change them). */
export async function loadAiPrefsRaw(): Promise<AiPrefs> {
  const supabase = await createClient();
  const { data } = await supabase.from("ai_prefs").select("ai_features, never_send_content").maybeSingle();
  return data ?? AI_PREFS_DEFAULT;
}

async function loadLlmRow(): Promise<LlmSettings | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("llm_settings").select("mode, provider, model, key_hint").maybeSingle();
  return (data as LlmSettings | null) ?? null;
}

/** Which AI the student chose (#11, #15). Never includes the key. */
export async function loadLlmSettings(): Promise<LlmSettings> {
  const [prefs, llm] = await Promise.all([loadAiPrefsRaw(), loadLlmRow()]);
  return effectiveLlm(llm, prefs);
}

/** For showing AI buttons: on when the student chose built-in AI or their own key. */
export async function loadAiPrefs(): Promise<AiPrefs> {
  const [prefs, llm] = await Promise.all([loadAiPrefsRaw(), loadLlmRow()]);
  return { ...prefs, ai_features: aiChosen(llm, prefs) };
}

/** Is StudyPilot's built-in AI set up on the server? (false if the AI service can't be reached) */
export async function builtinAiReady(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getSession();
    const status = await aiRequest("/ai/status", data.session?.access_token ?? "", aiStatusSchema);
    return status.server;
  } catch {
    return false;
  }
}
