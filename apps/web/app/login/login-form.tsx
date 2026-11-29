"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeNextPath } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";

const emailSchema = z.email("Enter a valid email address");

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent"; email: string }
  | { kind: "error"; message: string };

function callbackUrl(next: string): string {
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

export function LoginForm() {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const linkError = params.get("error") === "link";
  const deleted = params.get("deleted") === "1";
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function sendMagicLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(email.trim());
    if (!parsed.success) {
      setStatus({ kind: "error", message: parsed.error.issues[0].message });
      return;
    }
    setStatus({ kind: "sending" });
    const { error } = await createClient().auth.signInWithOtp({
      email: parsed.data,
      options: { emailRedirectTo: callbackUrl(next) },
    });
    setStatus(
      error
        ? { kind: "error", message: error.message }
        : { kind: "sent", email: parsed.data },
    );
  }

  async function signInWithGoogle() {
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl(next) },
    });
    if (error) setStatus({ kind: "error", message: `Google login: ${error.message}` });
  }

  if (status.kind === "sent") {
    return (
      <p role="status" className="rounded-lg border p-4 text-sm">
        Check <strong>{status.email}</strong> for a login link. You can close this tab.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {deleted && (
        <p role="status" className="text-sm text-muted-foreground">Your account has been deleted.</p>
      )}
      {linkError && (
        <p role="alert" className="text-sm text-destructive">
          That login link has expired or was already used. Send a new one.
        </p>
      )}
      <Button type="button" variant="outline" size="lg" onClick={signInWithGoogle}>
        Continue with Google
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
      <form onSubmit={sendMagicLink} className="flex flex-col gap-3" noValidate>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@college.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <Button type="submit" size="lg" disabled={status.kind === "sending"}>
          {status.kind === "sending" ? "Sending…" : "Email me a login link"}
        </Button>
        {status.kind === "error" && (
          <p role="alert" className="text-sm text-destructive">
            {status.message}
          </p>
        )}
      </form>
    </div>
  );
}
