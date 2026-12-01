import { z } from "zod";

import { aiRequest } from "./ai";

/** The AI tutor (change request #14). */

export const tutorReplySchema = z.object({
  available: z.boolean(),
  text: z.string().nullable(),
  reason: z.string().nullable(),
  chat_id: z.string().nullable(),
  level_label: z.string().nullable(),
  check: z.number().nullable(),
});
export type TutorReply = z.infer<typeof tutorReplySchema>;

export function explainQuestion(token: string, questionId: string, fetchImpl: typeof fetch = fetch): Promise<TutorReply> {
  return aiRequest("/tutor/explain", token, tutorReplySchema, { method: "POST", body: JSON.stringify({ question_id: questionId }) }, fetchImpl);
}

export type TutorMessageBody = { text: string; chat_id?: string; subject_id?: string; topic_id?: string };

export function sendTutorMessage(token: string, body: TutorMessageBody, fetchImpl: typeof fetch = fetch): Promise<TutorReply> {
  return aiRequest("/tutor/message", token, tutorReplySchema, { method: "POST", body: JSON.stringify(body) }, fetchImpl);
}

export type ChatMessage = { role: "student" | "tutor"; content: string };

/** Tutor text as blocks: "## Heading" lines become headings, "Check: ..." becomes a check question. */
export type Block = { kind: "heading" | "check" | "text"; text: string };

export function blocks(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "text", text: para.join("\n").trim() });
    para = [];
  };
  for (const line of text.split("\n")) {
    const heading = /^#{1,4}\s+(.*)$/.exec(line.trim());
    const check = /^\**check:\**\s*(.*)$/i.exec(line.trim());
    if (heading) {
      flush();
      out.push({ kind: "heading", text: heading[1] });
    } else if (check && check[1]) {
      flush();
      out.push({ kind: "check", text: check[1] });
    } else if (!line.trim()) {
      flush();
    } else {
      para.push(line);
    }
  }
  flush();
  return out.filter((b) => b.text);
}

export const CHECK_RESULT: Record<number, string> = {
  2: "Correct ✓",
  1: "Partly right",
  0: "Not quite: here's another way",
};
