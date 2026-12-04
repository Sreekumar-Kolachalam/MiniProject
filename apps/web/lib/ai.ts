import { z } from "zod";

import { analysisSchema, type Analysis } from "./analysis";

/** Typed client for the FastAPI AI service. Always sends the user's access token. */

export const meSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  role: z.enum(["student", "rep", "faculty", "admin"]),
  branch: z.string().nullable(),
  semester: z.number().int().nullable(),
  reputation: z.number().int(),
  college: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type Me = z.infer<typeof meSchema>;

export class AiServiceError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AiServiceError";
  }
}

export function aiBaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_AI_SERVICE_URL;
  if (!url) throw new Error("Missing NEXT_PUBLIC_AI_SERVICE_URL (see apps/web/.env.example)");
  return url.replace(/\/+$/, "");
}

export async function aiRequest<T>(
  path: string,
  accessToken: string,
  schema: z.ZodType<T>,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (init.body) headers.set("Content-Type", "application/json");

  const response = await fetchImpl(`${aiBaseUrl()}${path}`, { ...init, headers });
  if (!response.ok) {
    throw new AiServiceError(await errorMessage(response, path), response.status);
  }
  return schema.parse(await response.json());
}

/** FastAPI puts a readable message in `detail`; fall back to the status code. */
async function errorMessage(response: Response, path: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "detail" in body && typeof body.detail === "string") {
      return body.detail;
    }
  } catch {
    // not JSON
  }
  return `AI service ${path} failed (${response.status})`;
}

export function getMe(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<Me> {
  return aiRequest("/me", accessToken, meSchema, { method: "GET" }, fetchImpl);
}

// -- papers ---------------------------------------------------------------------
export const paperStatusValues = ["queued", "processing", "done", "failed", "review"] as const;
export type PaperStatus = (typeof paperStatusValues)[number];

export const registeredSchema = z.object({
  paper_id: z.string(),
  status: z.enum(paperStatusValues),
  duplicate: z.boolean(),
});
export type Registered = z.infer<typeof registeredSchema>;

export const paperStatusSchema = z.object({
  paper_id: z.string(),
  status: z.enum(paperStatusValues),
  reason: z.string().nullable(),
  job: z
    .object({ status: z.string(), attempts: z.number().int(), error: z.string().nullable() })
    .nullable(),
});
export type PaperStatusInfo = z.infer<typeof paperStatusSchema>;

export type RegisterPaperBody = {
  subject_id: string;
  year: number;
  exam_type: "regular" | "makeup" | "model";
  share: boolean;
  file_path: string;
};

export function registerPaper(
  accessToken: string,
  body: RegisterPaperBody,
  fetchImpl: typeof fetch = fetch,
): Promise<Registered> {
  return aiRequest(
    "/papers",
    accessToken,
    registeredSchema,
    { method: "POST", body: JSON.stringify(body) },
    fetchImpl,
  );
}

export function getPaperStatus(
  accessToken: string,
  paperId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PaperStatusInfo> {
  return aiRequest(
    `/papers/${encodeURIComponent(paperId)}/status`,
    accessToken,
    paperStatusSchema,
    { method: "GET" },
    fetchImpl,
  );
}

/** A status that will not change any more without someone acting. */
export function isFinalStatus(status: PaperStatus): boolean {
  return status === "done" || status === "failed" || status === "review";
}

// -- analysis and plans -----------------------------------------------------------

export function getAnalysis(
  accessToken: string,
  subjectId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Analysis> {
  return aiRequest(
    `/subjects/${encodeURIComponent(subjectId)}/analysis`,
    accessToken,
    analysisSchema,
    { method: "GET", cache: "no-store" },
    fetchImpl,
  );
}

const planResultSchema = z.object({ notes: z.array(z.string()).default([]) }).passthrough();

export function createPlan(
  accessToken: string,
  hoursPerDay: number,
  fetchImpl: typeof fetch = fetch,
): Promise<z.infer<typeof planResultSchema>> {
  return aiRequest(
    "/plans",
    accessToken,
    planResultSchema,
    { method: "POST", body: JSON.stringify({ hours_per_day: hoursPerDay }) },
    fetchImpl,
  );
}

export function replanPlan(
  accessToken: string,
  planId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<z.infer<typeof planResultSchema>> {
  return aiRequest(
    `/plans/${encodeURIComponent(planId)}/replan`,
    accessToken,
    planResultSchema,
    { method: "POST" },
    fetchImpl,
  );
}

/** DELETE /me: permanently delete the caller's account (decision 0010). */
export async function deleteAccount(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const response = await fetchImpl(`${aiBaseUrl()}/me`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: "DELETE" }),
  });
  if (!response.ok) throw new AiServiceError(`Account deletion failed (${response.status})`, response.status);
}

const registeredNoteSchema = z.object({ note_id: z.string(), duplicate: z.boolean() });

export function registerNote(
  accessToken: string,
  /** topic_id and unit_id are null for notes on a whole module (unit only) or subject (neither). */
  body: { subject_id: string; topic_id: string | null; unit_id: string | null; title: string; share: boolean; file_path: string },
  fetchImpl: typeof fetch = fetch,
): Promise<z.infer<typeof registeredNoteSchema>> {
  return aiRequest("/notes", accessToken, registeredNoteSchema, { method: "POST", body: JSON.stringify(body) }, fetchImpl);
}

const preparedSchema = z.object({
  deadline: z.string().nullable(),
  matched: z.string().nullable(),
  duplicates: z.array(z.object({ id: z.string(), title: z.string(), state: z.string(), similarity: z.number() })),
});
export type PreparedAnnouncement = z.infer<typeof preparedSchema>;

export function prepareAnnouncement(
  accessToken: string,
  body: { title: string; body: string; subject_id?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<PreparedAnnouncement> {
  return aiRequest("/announcements/prepare", accessToken, preparedSchema, { method: "POST", body: JSON.stringify(body) }, fetchImpl);
}

export const searchResultSchema = z.object({
  kind: z.enum(["question", "note", "topic"]),
  id: z.string(),
  title: z.string(),
  snippet: z.string().nullable(),
  subject_id: z.string(),
  subject_code: z.string(),
  unit_no: z.number().nullable(),
  topic_name: z.string().nullable(),
  year: z.number().nullable(),
  source: z.string().nullable(),
  votes: z.number(),
  score: z.number(),
});
export type SearchResult = z.infer<typeof searchResultSchema>;
const searchResponseSchema = z.object({ query: z.string(), results: z.array(searchResultSchema) });

export function searchContent(
  accessToken: string,
  params: { q: string; subject_id?: string; unit_no?: number; type?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<z.infer<typeof searchResponseSchema>> {
  const qs = new URLSearchParams({ q: params.q });
  if (params.subject_id) qs.set("subject_id", params.subject_id);
  if (params.unit_no) qs.set("unit_no", String(params.unit_no));
  if (params.type) qs.set("type", params.type);
  return aiRequest(`/search?${qs}`, accessToken, searchResponseSchema, { method: "GET", cache: "no-store" }, fetchImpl);
}

const notePagesSchema = z.object({ status: z.enum(["done", "reading"]) });

/** Change request #22: ask the AI service to read a note the student chose for a plan. */
export function readNotePages(accessToken: string, noteId: string, fetchImpl: typeof fetch = fetch): Promise<z.infer<typeof notePagesSchema>> {
  return aiRequest(`/notes/${encodeURIComponent(noteId)}/pages`, accessToken, notePagesSchema, { method: "POST" }, fetchImpl);
}

const indexSchema = z.object({ indexed: z.number(), failed: z.number() });

/** Ask the college: index the admin's new documents now (the live site has no background worker). */
export function indexCollegeDocuments(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<z.infer<typeof indexSchema>> {
  return aiRequest("/assistant/documents/index", accessToken, indexSchema, { method: "POST" }, fetchImpl);
}
