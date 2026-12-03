import { z } from "zod";

export type NoteCard = {
  id: string;
  title: string;
  file_path: string;
  visibility: "shared" | "private";
  score: number;
  my_vote: number | null;
  is_mine: boolean;
  contributor: string;
  contributor_reputation: number;
  created_at: string;
  /** Uploaded by a verified teacher (change request #17): listed first, no voting. */
  by_teacher?: boolean;
  /** What the note covers: this topic, its whole module or the whole subject. */
  covers?: "topic" | "module" | "subject";
};

/** Clicking your current vote again removes it; otherwise it becomes the new vote. */
export function nextVote(current: number | null, clicked: 1 | -1): 1 | -1 | null {
  return current === clicked ? null : clicked;
}

/** Score after changing my vote from `before` to `after` (optimistic update). */
export function scoreAfter(score: number, before: number | null, after: number | null): number {
  return score - (before ?? 0) + (after ?? 0);
}

export const noteFormSchema = z.object({
  title: z.string().trim().min(3, "Give the note a title (3+ characters)").max(120, "Keep the title under 120 characters"),
  /** A module's id, or "all" for notes on the whole subject. */
  unitId: z.string().refine((v) => v === "all" || z.guid().safeParse(v).success, "Choose the module these notes cover, or the whole subject"),
  /** Optional: "" means the notes cover the whole module. */
  topicId: z.union([z.literal(""), z.guid()]),
  copyright: z.literal(true, { error: "Confirm these are your own notes or a question paper" }),
});

export type NoteFormErrors = Partial<Record<"title" | "unitId" | "topicId" | "copyright" | "file" | "form", string>>;

export const REPORT_REASONS = [
  "Copyrighted material (textbook or paid notes)",
  "Wrong subject or topic",
  "Spam or offensive",
  "Not readable",
] as const;
