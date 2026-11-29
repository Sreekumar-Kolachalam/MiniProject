import { z } from "zod";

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
    throw new AiServiceError(`AI service ${path} failed (${response.status})`, response.status);
  }
  return schema.parse(await response.json());
}

export function getMe(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<Me> {
  return aiRequest("/me", accessToken, meSchema, { method: "GET" }, fetchImpl);
}
