import { AI_PREFS_DEFAULT, LLM_DEFAULT, type AiPrefs, type LlmSettings } from "./ai-features";
import { createClient } from "./supabase/server";

/** The student's saved AI choices, exactly as stored (both off until they change them). */
export async function loadAiPrefsRaw(): Promise<AiPrefs> {
  const supabase = await createClient();
  const { data } = await supabase.from("ai_prefs").select("ai_features, never_send_content").maybeSingle();
  return data ?? AI_PREFS_DEFAULT;
}

/** Which AI the student chose (change request #11). Never includes the key. */
export async function loadLlmSettings(): Promise<LlmSettings> {
  const supabase = await createClient();
  const { data } = await supabase.from("llm_settings").select("mode, provider, model, key_hint").maybeSingle();
  return (data as LlmSettings | null) ?? LLM_DEFAULT;
}

/** For showing "Ask AI" buttons: on if the student opted in, or uses their own key. */
export async function loadAiPrefs(): Promise<AiPrefs> {
  const [prefs, llm] = await Promise.all([loadAiPrefsRaw(), loadLlmSettings()]);
  return { ...prefs, ai_features: prefs.ai_features || llm.mode === "own_key" };
}
