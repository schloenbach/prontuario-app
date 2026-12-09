"use client";

import { useState } from "react";
import { Button, Icon, iconButtonClass } from "@/components/ui";
import { AppointmentEditor } from "./appointment-editor";

type PatientOption = React.ComponentProps<typeof AppointmentEditor> extends infer P
  ? P extends { patients: infer T } ? T : never
  : never;

export function NewAppointmentButton({
  patients,
  defaultDate,
  variant = "button",
}: {
  patients: PatientOption;
  defaultDate: string;
  variant?: "button" | "icon" | "dashed";
}) {
  const [open, setOpen] = useState(false);
  if (!patients.length) return null;
  return (
    <>
      {variant === "icon" ? (
        <button type="button" onClick={() => setOpen(true)} aria-label="Nova sessão" className={iconButtonClass("primary")}>
          <Icon name="plus" />
        </button>
      ) : variant === "dashed" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-12 w-full rounded-[14px] border-[1.5px] border-dashed border-[#B5AE9F] px-4 text-[15px] font-semibold text-foreground hover:bg-lavender/60"
        >
          + Marcar sessão
        </button>
      ) : (
        <Button onClick={() => setOpen(true)}>+ Sessão avulsa</Button>
      )}
      {open && <AppointmentEditor patients={patients} defaultDate={defaultDate} onClose={() => setOpen(false)} />}
    </>
  );
}
