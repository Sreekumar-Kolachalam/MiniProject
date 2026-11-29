import Link from "next/link";

import { DeleteAccount } from "./delete-account";

export const metadata = { title: "Settings · StudyPilot" };

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">← Your subjects</Link>
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="text-sm">
        Read how we use your data in the <Link href="/privacy" className="underline">privacy notice</Link>.
      </p>
      <DeleteAccount />
    </main>
  );
}
