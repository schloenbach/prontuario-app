"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createManualCharge } from "@/app/(app)/financeiro/actions";
import { Alert, Button, Field, Input } from "@/components/ui";

export function ManualChargeButton({ patients, today }: { patients: { id: string; fullName: string }[]; today: string }) {
  const [open, setOpen] = useState(false);
  if (!patients.length) return null;
  return (
    <>
      <Button variant="secondary" className="h-10" onClick={() => setOpen(true)}>
        + Lançamento
      </Button>
      {open && <Dialog patients={patients} today={today} onClose={() => setOpen(false)} />}
    </>
  );
}

function Dialog({ patients, today, onClose }: { patients: { id: string; fullName: string }[]; today: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-surface p-0 text-foreground backdrop:bg-black/40"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          start(async () => {
            const r = await createManualCharge(fd);
            if (r.ok) ref.current?.close();
            else setError(r.error);
          });
        }}
        className="flex flex-col gap-4 p-6"
      >
        <div>
          <h2 className="text-lg font-semibold">Lançamento avulso</h2>
          <p className="text-sm text-muted">Para cobranças fora da agenda, como relatórios ou avaliações.</p>
        </div>
        {error && <Alert>{error}</Alert>}
        <Field label="Paciente">
          <select name="patientId" className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-base sm:text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20" required>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Descrição">
          <Input name="description" placeholder="Ex.: Relatório psicológico" required />
        </Field>
        <Field label="Valor">
          <Input name="amount" inputMode="decimal" placeholder="R$ 0,00" required />
        </Field>
        <Field label="Data">
          <Input name="serviceDate" type="date" defaultValue={today} required />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
