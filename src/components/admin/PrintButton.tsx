"use client";
import { Button, PrinterIcon } from "@/components/ui";

export function PrintButton() {
  return (
    <Button icon={<PrinterIcon size={20} />} onClick={() => window.print()}>
      Drucken
    </Button>
  );
}
