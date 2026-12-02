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

/** Tutor text as blocks: headings, paragraphs, bullet items and the "Check:" question. */
export type Block = { kind: "heading" | "check" | "text" | "item"; text: string };

const HEADING = /^#{1,4}\s+(.*)$/;
const CHECK = /^\**check:\**\s*(.*)$/i;
const BULLET = /^[-*•]\s+(.*)$/;

export function blocks(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "text", text: para.join("\n").trim() });
    para = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const heading = HEADING.exec(line);
    const check = CHECK.exec(line);
    const bullet = BULLET.exec(line);
    if (heading) {
      flush();
      out.push({ kind: "heading", text: heading[1].replace(/\*\*/g, "") });
    } else if (check && check[1]) {
      flush();
      out.push({ kind: "check", text: check[1] });
    } else if (bullet) {
      flush();
      out.push({ kind: "item", text: bullet[1] });
    } else if (!line) {
      flush();
    } else {
      para.push(raw);
    }
  }
  flush();
  return out.filter((b) => b.text);
}

/** Inline **bold**, *italic* and `code` as pieces (rendered as React elements, never as HTML). */
export type Span = { kind: "plain" | "bold" | "italic" | "code"; text: string };

export function spans(text: string): Span[] {
  const out: Span[] = [];
  const pattern = /\*\*([^*]+)\*\*|`([^`]+)`|(?<![*\w])\*([^*\s][^*]*?)\*(?![*\w])/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) out.push({ kind: "plain", text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: "code", text: m[2] });
    else out.push({ kind: "italic", text: m[3] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "plain", text: text.slice(last) });
  return out;
}

export const CHECK_RESULT: Record<number, string> = {
  2: "Correct ✓",
  1: "Partly right",
  0: "Not quite: here's another way",
};
