import Link from "next/link";
/** Change request #17: where a teacher account stands. */
export function TeacherStatus({ role, request }: { role: string | null; request: string | null }) {
  if (role === "faculty") {
    return (
      <p className="text-sm">
        <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-semibold text-background">Teacher</span>{" "}
        What you post is marked &quot;By teacher&quot;.{" "}
        <Link href="/teacher" className="underline">See your class&apos;s progress</Link>
      </p>
    );
  }
  if (request === "pending") {
    return <p className="text-sm text-muted-foreground">Teacher request sent: an admin will check it soon. Until then you use StudyPilot as a student.</p>;
  }
  if (request === "declined") {
    return <p className="text-sm text-muted-foreground">Your teacher request was not approved. Ask your college admin if this is a mistake.</p>;
  }
  return null;
}
