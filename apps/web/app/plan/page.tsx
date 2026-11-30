import { redirect } from "next/navigation";

/** "My plan" became "Study for exam" (change request #9); old links still work. */
export default function PlanPage() {
  redirect("/study");
}
