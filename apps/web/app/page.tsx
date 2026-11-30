import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 p-6">
      <h1>
        <Logo size="lg" />
      </h1>
      <Card>
        <CardHeader>
          <CardTitle>Study smarter for your exams</CardTitle>
          <CardDescription>
            See which topics your past papers ask most, then get a day-by-day
            plan for the time you have.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/login" className={buttonVariants({ size: "lg" })}>
            Get started
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
