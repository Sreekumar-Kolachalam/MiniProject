import { AI_PREFS_DEFAULT, type AiPrefs } from "./ai-features";
import { createClient } from "./supabase/server";

/** The signed-in student's AI choices (both off until they change them). */
export async function loadAiPrefs(): Promise<AiPrefs> {
  const supabase = await createClient();
  const { data } = await supabase.from("ai_prefs").select("ai_features, never_send_content").maybeSingle();
  return data ?? AI_PREFS_DEFAULT;
}
