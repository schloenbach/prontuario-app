"use client";

import { Button } from "@/components/ui";

export function PrintButton({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  return (
    <Button variant={variant} onClick={() => window.print()}>
      Imprimir / PDF
    </Button>
  );
}
