import type { SupabaseClient } from "@supabase/supabase-js";

import type { Announcement } from "./announcements";

type Row = {
  id: string;
  title: string;
  body: string | null;
  deadline: string | null;
  source: Announcement["source"];
  state: Announcement["state"];
  author_id: string | null;
  subject: { code: string } | { code: string }[] | null;
  confirmations: { user_id: string }[];
};

/** Announcements of the student's college (RLS limits it), newest deadlines first. */
export async function loadAnnouncements(
  supabase: SupabaseClient,
  userId: string,
  subjectId?: string,
): Promise<Announcement[] | null> {
  let query = supabase
    .from("announcements")
    .select("id, title, body, deadline, source, state, author_id, subject:subjects(code), confirmations(user_id)")
    .order("deadline", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (subjectId) query = query.eq("subject_id", subjectId);
  const { data, error } = await query;
  if (error) return null;
  return (data as Row[]).map((r) => {
    const subject = Array.isArray(r.subject) ? r.subject[0] : r.subject;
    return {
      id: r.id, title: r.title, body: r.body, deadline: r.deadline, source: r.source, state: r.state,
      subject_code: subject?.code ?? null,
      is_mine: r.author_id === userId,
      confirmations: r.confirmations.length,
      confirmed_by_me: r.confirmations.some((c) => c.user_id === userId),
    };
  });
}
