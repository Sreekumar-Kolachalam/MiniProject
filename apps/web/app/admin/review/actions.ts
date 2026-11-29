"use server";

import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

const fixSchema = z.object({
  questionId: z.guid(),
  topicId: z.guid("Choose a topic"),
  keyword: z.string().trim().max(60, "Keep the keyword under 60 characters").optional(),
});

export type FixResult = { ok: true } | { ok: false; message: string };

/** Save an admin's topic fix. The database function checks the caller is an admin. */
export async function fixTag(input: {
  questionId: string;
  topicId: string;
  keyword?: string;
}): Promise<FixResult> {
  const parsed = fixSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("fix_question_tag", {
    p_question_id: parsed.data.questionId,
    p_topic_id: parsed.data.topicId,
    p_keyword: parsed.data.keyword || null,
  });
  if (error) {
    return {
      ok: false,
      message: error.code === "42501" ? "Only admins can fix tags." : "Could not save. Try again.",
    };
  }
  return { ok: true };
}
