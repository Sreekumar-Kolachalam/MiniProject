"use server";

import { z } from "zod";

import { PASS_GRADES, type Entry, type Past } from "@/lib/grades";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const entrySchema = z.object({
  key: z.string().min(1).max(40),
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(120),
  credits: z.number().int().min(0).max(20),
  cieOnly: z.boolean(),
  cie: z.number().min(0).max(100).nullable(),
  see: z.number().min(0).max(100).nullable(),
  target: z.enum(PASS_GRADES).nullable(),
});
const pastSchema = z.object({
  semester: z.number().int().min(1).max(8),
  sgpa: z.number().min(0).max(10),
  credits: z.number().int().min(0).max(40), // 0: not known yet (an SGPA typed at sign-up, #20)
});

/**
 * Save the semester's marks (change request #18). Owner-only RLS on both tables; the rows for
 * this semester are replaced as a whole, so clearing a mark removes it.
 */
export async function saveGrades(semester: number, entries: Entry[], past: Past[]): Promise<boolean> {
  const sem = z.number().int().min(1).max(8).safeParse(semester);
  const list = z.array(entrySchema).max(20).safeParse(entries);
  const earlier = z.array(pastSchema).max(7).safeParse(past);
  if (!sem.success || !list.success || !earlier.success) return false;

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return false;

  const rows = list.data
    .map((e) => {
      const subject = UUID.test(e.key);
      return {
        user_id: userId,
        semester: sem.data,
        subject_id: subject ? e.key : null,
        course_code: subject ? null : e.code,
        course_name: subject ? null : e.name,
        credits: e.credits,
        cie_only: e.cieOnly,
        cie: e.cie,
        see: e.cieOnly ? null : e.see,
        target_grade: e.target,
      };
    })
    .filter((r) => r.cie !== null || r.see !== null || r.target_grade !== null);

  const removed = await supabase.from("grade_entries").delete().eq("user_id", userId).eq("semester", sem.data);
  if (removed.error) return false;
  if (rows.length && (await supabase.from("grade_entries").insert(rows)).error) return false;

  const removedPast = await supabase.from("past_semesters").delete().eq("user_id", userId);
  if (removedPast.error) return false;
  if (earlier.data.length) {
    const insertedPast = await supabase.from("past_semesters").insert(earlier.data.map((p) => ({ ...p, credits: p.credits || null, user_id: userId })));
    if (insertedPast.error) return false;
  }
  return true;
}
