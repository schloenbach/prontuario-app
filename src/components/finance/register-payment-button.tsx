"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { registerPayment } from "@/app/(app)/financeiro/actions";
import { Alert, Button, cn, Field, Input } from "@/components/ui";
import { formatDate, formatMoney, moneyInputValue, parseMoney } from "@/lib/format";
import { allocatePayment } from "@/lib/payments";

export type PayablePatient = {
  id: string;
  fullName: string;
  open: { id: string; description: string; serviceDate: string; amountCents: number }[];
};

const METHODS = ["Pix", "Dinheiro", "Cartão", "Transferência", "Outro"];
const selectClass =
  "h-11 w-full rounded-xl border border-border bg-surface px-3 text-base sm:text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

/** Registra um pagamento (ex.: o mês) e dá baixa nas sessões em aberto, das mais antigas para as mais novas. */
export function RegisterPaymentButton({
  patients,
  today,
  className,
  label = "Registrar pagamento",
  variant = "primary",
}: {
  patients: PayablePatient[];
  today: string;
  className?: string;
  label?: string;
  variant?: "primary" | "secondary";
}) {
  // Guarda a lista do momento em que o diálogo abre: após o pagamento ela pode ficar vazia
  const [snapshot, setSnapshot] = useState<PayablePatient[] | null>(null);
  const payable = patients.filter((p) => p.open.length);
  if (!payable.length && !snapshot) return null;
  return (
    <>
      {payable.length > 0 && (
        <Button variant={variant} className={cn("h-10", className)} onClick={() => setSnapshot(payable)}>
          {label}
        </Button>
      )}
      {snapshot && <Dialog patients={snapshot} today={today} onClose={() => setSnapshot(null)} />}
    </>
  );
}

function Dialog({ patients, today, onClose }: { patients: PayablePatient[]; today: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [patientId, setPatientId] = useState(patients[0].id);
  const patient = patients.find((p) => p.id === patientId) ?? patients[0];
  const total = patient.open.reduce((s, c) => s + c.amountCents, 0);
  const [amount, setAmount] = useState(moneyInputValue(total));
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => ref.current?.showModal(), []);

  const cents = parseMoney(amount);
  const alloc = useMemo(() => allocatePayment(patient.open, cents ?? 0), [patient, cents]);
  const fullSet = new Set(alloc.full);
  const remaining = total - (cents ?? 0);
  const invalid = !cents || alloc.excessCents > 0;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-surface p-0 text-foreground backdrop:bg-black/40"
    >
      {done ? (
        <div className="flex flex-col gap-4 p-6">
          <h2 className="text-lg font-semibold">Pagamento registrado</h2>
          <p className="text-sm">{done}</p>
          <div className="flex justify-end">
            <Button onClick={() => ref.current?.close()}>Fechar</Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (invalid) return;
            const fd = new FormData(e.currentTarget);
            fd.set("patientId", patient.id);
            start(async () => {
              const r = await registerPayment(fd);
              if (!r.ok) return setError(r.error);
              const parts = [`${r.settled} ${r.settled === 1 ? "sessão quitada" : "sessões quitadas"}`];
              if (r.partialCents) parts.push(`${formatMoney(r.partialCents)} abatidos de outra sessão`);
              setDone(`${patient.fullName}: ${parts.join(" e ")}.`);
            });
          }}
          className="flex flex-col gap-4 p-6"
        >
          <div>
            <h2 className="text-lg font-semibold">Registrar pagamento</h2>
            <p className="text-sm text-muted">O valor é abatido das sessões em aberto, das mais antigas para as mais novas.</p>
          </div>
          {error && <Alert>{error}</Alert>}

          {patients.length > 1 && (
            <Field label="Paciente">
              <select
                className={selectClass}
                value={patient.id}
                onChange={(e) => {
                  const p = patients.find((x) => x.id === e.target.value)!;
                  setPatientId(p.id);
                  setAmount(moneyInputValue(p.open.reduce((s, c) => s + c.amountCents, 0)));
                  setError(null);
                }}
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <div className="rounded-xl border border-border">
            <div className="flex items-center justify-between border-b border-border px-3 py-2 text-[13px] text-muted">
              <span>
                {patient.open.length} {patient.open.length === 1 ? "sessão em aberto" : "sessões em aberto"}
              </span>
              <span className="font-semibold text-foreground">{formatMoney(total)}</span>
            </div>
            <ul className="max-h-56 overflow-y-auto">
              {patient.open.map((c) => {
                const full = fullSet.has(c.id);
                const partial = alloc.partial?.id === c.id ? alloc.partial : null;
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 text-sm last:border-0">
                    <span className={cn("min-w-0", !full && !partial && "text-muted")}>
                      <span className="font-medium">{formatDate(c.serviceDate)}</span> · {c.description}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className={cn(full && "text-subtle line-through")}>{formatMoney(c.amountCents)}</span>
                      {full ? (
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">Quitada</span>
                      ) : partial ? (
                        <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                          −{formatMoney(partial.paidCents)}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Field label="Valor pago">
                <Input
                  name="amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="text-lg font-semibold"
                  required
                />
              </Field>
              <p className={cn("mt-1 text-[13px]", alloc.excessCents > 0 ? "text-danger" : "text-muted")}>
                {!cents
                  ? "Informe o valor recebido."
                  : alloc.excessCents > 0
                    ? `Passa do total em aberto em ${formatMoney(alloc.excessCents)}.`
                    : remaining === 0
                      ? "Quita tudo o que está em aberto."
                      : `Continuam em aberto ${formatMoney(remaining)}.`}
              </p>
            </div>
            <Field label="Data">
              <Input name="paidAt" type="date" defaultValue={today} max={today} required />
            </Field>
            <Field label="Forma">
              <select name="method" className={selectClass} defaultValue="Pix">
                {METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || invalid}>
              {pending ? "Salvando…" : "Dar baixa"}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
