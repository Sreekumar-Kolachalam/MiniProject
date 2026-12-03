"use server";

import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

export type DecideResult = { ok: true } | { ok: false; message: string };

/** Approve or decline a teacher request. The database function checks the caller is an admin. */
export async function decideTeacher(userId: string, approve: boolean): Promise<DecideResult> {
  if (!z.guid().safeParse(userId).success) return { ok: false, message: "Unknown request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_teacher_request", { p_user: userId, p_approve: approve });
  if (!error) return { ok: true };
  if (error.code === "42501") return { ok: false, message: "Only admins can do this." };
  if (error.code === "P0002") return { ok: false, message: "This request was already decided." };
  return { ok: false, message: "Could not save. Try again." };
}
