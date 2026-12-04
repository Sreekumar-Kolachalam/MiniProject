"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

/** "Print or save as PDF": the browser's print dialog can save the page as a PDF. */
export function PrintButton() {
  return (
    <Button type="button" variant="outline" onClick={() => window.print()} className="print:hidden">
      <Printer className="size-4" aria-hidden /> Print or save as PDF
    </Button>
  );
}
