import type { SupabaseClient } from "@supabase/supabase-js";

import type { Announcement } from "./announcements";

type Row = {
  id: string;
  by_teacher?: boolean;
  title: string;
  body: string | null;
  deadline: string | null;
  source: Announcement["source"];
  kind: Announcement["kind"];
  state: Announcement["state"];
  author_id: string | null;
  subject: { code: string } | { code: string }[] | null;
  confirmations: { user_id: string; value: number }[];
};

/** Announcements of the student's college (RLS limits it), newest deadlines first. */
export async function loadAnnouncements(
  supabase: SupabaseClient,
  userId: string,
  subjectId?: string,
): Promise<Announcement[] | null> {
  let query = supabase
    .from("announcements")
    .select("id, title, body, deadline, source, kind, state, author_id, by_teacher, subject:subjects(code), confirmations(user_id, value)")
    .order("deadline", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (subjectId) query = query.eq("subject_id", subjectId);
  const { data, error } = await query;
  if (error) return null;
  return (data as Row[]).map((r) => {
    const subject = Array.isArray(r.subject) ? r.subject[0] : r.subject;
    return {
      id: r.id, title: r.title, body: r.body, deadline: r.deadline, source: r.source, kind: r.kind ?? "deadline", state: r.state,
      subject_code: subject?.code ?? null,
      is_mine: r.author_id === userId,
      by_teacher: r.by_teacher ?? false,
      upvotes: r.confirmations.filter((c) => c.value === 1).length,
      downvotes: r.confirmations.filter((c) => c.value === -1).length,
      my_vote: (r.confirmations.find((c) => c.user_id === userId)?.value ?? null) as Announcement["my_vote"],
    };
  });
}
