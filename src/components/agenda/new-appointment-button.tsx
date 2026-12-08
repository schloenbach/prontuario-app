"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { AppointmentEditor } from "./appointment-editor";

type PatientOption = React.ComponentProps<typeof AppointmentEditor> extends infer P
  ? P extends { patients: infer T } ? T : never
  : never;

export function NewAppointmentButton({ patients, defaultDate }: { patients: PatientOption; defaultDate: string }) {
  const [open, setOpen] = useState(false);
  if (!patients.length) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>+ Sessão avulsa</Button>
      {open && <AppointmentEditor patients={patients} defaultDate={defaultDate} onClose={() => setOpen(false)} />}
    </>
  );
}
