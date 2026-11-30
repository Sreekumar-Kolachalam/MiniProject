import { Suspense } from "react";

import { LogoMark } from "@/components/brand/logo";

import { LoginForm } from "./login-form";

export const metadata = { title: "Log in · StudyPilot" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <LogoMark className="size-14" />
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Log in to StudyPilot</h1>
        <p className="text-sm text-muted-foreground">
          New here? Logging in creates your account.
        </p>
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
