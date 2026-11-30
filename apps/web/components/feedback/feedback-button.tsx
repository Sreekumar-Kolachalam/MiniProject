"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type Props = {
  /** Injected in tests. Returns an error message or null. */
  send?: (page: string, message: string) => Promise<string | null>;
  /** Start with the form open (used inside the account menu). */
  startOpen?: boolean;
  /** Called when the form is closed (Cancel), e.g. to go back to the menu. */
  onClose?: () => void;
};

async function sendFeedback(page: string, message: string): Promise<string | null> {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "Log in to send feedback.";
  const { error } = await supabase.from("feedback").insert({ user_id: data.user.id, page, message });
  return error ? "Couldn't send that. Try again." : null;
}

export function FeedbackButton({ send = sendFeedback, startOpen = false, onClose }: Props) {
  const page = usePathname() ?? "";
  const [open, setOpen] = useState(startOpen);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | { error: string }>("idle");

  async function submit() {
    const text = message.trim();
    if (!text) {
      setStatus({ error: "Write a few words first." });
      return;
    }
    setStatus("sending");
    const error = await send(page, text.slice(0, 2000));
    setStatus(error ? { error } : "sent");
    if (!error) setMessage("");
  }

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => { setOpen(true); setStatus("idle"); }}>
        Feedback
      </Button>
    );
  }
  return (
    <div className="flex w-full flex-col gap-2 rounded-lg border p-3 sm:max-w-sm">
      <label htmlFor="feedback" className="text-sm font-medium">What should we improve?</label>
      <textarea
        id="feedback"
        rows={3}
        maxLength={2000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        className="rounded-lg border border-input bg-background p-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {typeof status === "object" && <p role="alert" className="text-xs text-destructive">{status.error}</p>}
      {status === "sent" && <p role="status" className="text-xs text-muted-foreground">Thanks! We read every message.</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={submit} disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Send"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { setOpen(false); onClose?.(); }}>Close</Button>
      </div>
    </div>
  );
}
