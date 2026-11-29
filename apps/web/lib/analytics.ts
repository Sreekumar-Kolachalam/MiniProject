/**
 * Minimal PostHog event sender (HTTP capture API, no extra package). Decision 0010.
 * Does nothing unless NEXT_PUBLIC_POSTHOG_KEY is set. Sends only a random user id and
 * small counts: never names, emails, paper text or college.
 */
export type AnalyticsEvent =
  | "signup"
  | "onboarding_done"
  | "paper_uploaded"
  | "plan_created"
  | "task_done"
  | "replan";

export async function capture(
  event: AnalyticsEvent,
  userId: string,
  properties: Record<string, string | number | boolean> = {},
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key || !userId) return;
  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com").replace(/\/+$/, "");
  try {
    await fetchImpl(`${host}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, event, distinct_id: userId, properties }),
      keepalive: true,
    });
  } catch {
    // Analytics must never break the app.
  }
}
