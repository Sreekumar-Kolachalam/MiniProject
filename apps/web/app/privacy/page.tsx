import Link from "next/link";

export const metadata = { title: "Privacy · StudyPilot" };

/** DRAFT privacy notice: the team must review it before launch (see docs/launch.md). */
export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-6 text-sm leading-relaxed">
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950">
        Draft, to be reviewed by the StudyPilot team before launch.
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
      <p>StudyPilot is a student project that helps you plan exam study. We keep this short and plain.</p>

      <h2 className="text-lg font-semibold">What we store</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Your email (to log you in), name, college, branch and semester.</li>
        <li>Your exam dates, how confident you feel about each topic, and your study plan and ticks.</li>
        <li>Question papers you upload, and the questions we read from them.</li>
        <li>Feedback you send us.</li>
        <li>If analytics is switched on: which buttons you use (e.g. &ldquo;plan created&rdquo;), tied to a random id. Never your name, email or papers.</li>
      </ul>

      <h2 className="text-lg font-semibold">Who can see what</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Your plans, exam dates and confidence ratings: only you.</li>
        <li>Papers you mark <strong>private</strong>: only you.</li>
        <li>Papers you <strong>share</strong>: students of the same subject at your university, to build their analysis. Please only share question papers, never textbook pages or paid material.</li>
        <li>Your name may appear next to announcements you post, for students of your college.</li>
      </ul>

      <h2 className="text-lg font-semibold">AI</h2>
      <p>The core app runs without sending your data to any AI company. Any optional AI feature will be off by default and will never receive your name, email or roll number.</p>

      <h2 className="text-lg font-semibold">Deleting your account</h2>
      <p>
        You can delete your account any time in <Link href="/settings" className="underline">Settings</Link>.
        We delete your profile, plans, exam dates, ratings and private papers. Papers you shared stay in the
        shared pool with your name removed, so your classmates&apos; analyses keep working.
      </p>

      <h2 className="text-lg font-semibold">Where data lives</h2>
      <p>Data is stored with Supabase (database and files). We aim to follow India&apos;s Digital Personal Data Protection Act, 2023.</p>

      <h2 className="text-lg font-semibold">Contact</h2>
      <p>Questions or a takedown request: use the Feedback button, or contact the StudyPilot team.</p>
    </main>
  );
}
