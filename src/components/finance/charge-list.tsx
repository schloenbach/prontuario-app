"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  deleteManualCharge,
  markPaid,
  markPending,
  setReceiptIssued,
  waiveCharge,
  type ActionResult,
} from "@/app/(app)/financeiro/actions";
import { cn, Pill } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";

export type ChargeView = {
  id: string;
  patientId: string;
  patientName: string;
  appointmentId: string | null;
  description: string;
  amountCents: number;
  serviceDate: string;
  dueDate: string | null;
  status: "pending" | "paid" | "waived";
  paidAt: string | null;
  paymentMethod: string | null;
  receiptIssued: boolean;
};

const METHODS = ["Pix", "Dinheiro", "Cartão", "Transferência", "Outro"];

export function ChargeList({ charges, today, hidePatient = false }: { charges: ChargeView[]; today: string; hidePatient?: boolean }) {
  if (!charges.length) {
    return <p className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted">Nenhum lançamento.</p>;
  }
  return (
    <ul className="flex flex-col gap-2.5">
      {charges.map((c) => (
        <ChargeRow key={c.id} charge={c} today={today} hidePatient={hidePatient} />
      ))}
    </ul>
  );
}

function ChargeRow({ charge: c, today, hidePatient }: { charge: ChargeView; today: string; hidePatient: boolean }) {
  const [pending, start] = useTransition();
  const [paying, setPaying] = useState(false);
  const [paidAt, setPaidAt] = useState(today);
  const [method, setMethod] = useState("Pix");
  const [error, setError] = useState<string | null>(null);
  // Atualiza a caixa na hora; o servidor confirma em seguida
  const [receipt, setReceipt] = useState(c.receiptIssued);
  const overdue = c.status === "pending" && c.dueDate != null && c.dueDate < today;

  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error);
      else setPaying(false);
    });

  return (
    <li className={cn("flex flex-col gap-2 rounded-2xl border border-border bg-surface px-3.5 py-3", pending && "opacity-60")}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {hidePatient ? (
            <div className="truncate text-base font-semibold">{c.description}</div>
          ) : (
            <Link href={`/pacientes/${c.patientId}`} className="block truncate text-base font-semibold hover:underline">
              {c.patientName}
            </Link>
          )}
          <div className={cn("text-[13px]", overdue ? "text-danger" : "text-muted")}>
            {!hidePatient && `${c.description} · `}
            {formatDate(c.serviceDate)}
            {c.status === "pending" && c.dueDate && ` · ${overdue ? "venceu" : "vence"} ${formatDate(c.dueDate)}`}
            {c.status === "paid" && ` · pago em ${formatDate(c.paidAt)}${c.paymentMethod ? ` (${c.paymentMethod})` : ""}`}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex flex-col items-end gap-1">
            <span className={cn("whitespace-nowrap font-bold", c.status === "waived" && "text-muted line-through")}>
              {formatMoney(c.amountCents)}
            </span>
            <StatusBadge status={c.status} overdue={overdue} />
          </div>
          {c.status === "pending" && !paying && (
            <button
              onClick={() => setPaying(true)}
              className="h-10 whitespace-nowrap rounded-[10px] border border-foreground bg-surface px-3 text-sm font-semibold hover:bg-lavender"
            >
              Marcar pago
            </button>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {paying ? (
        <div className="grid grid-cols-2 items-end gap-2 rounded-xl bg-background p-3">
          <label className="flex flex-col gap-1 text-xs">
            Data do pagamento
            <input
              type="date"
              value={paidAt}
              max={today}
              onChange={(e) => setPaidAt(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-base"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            Forma
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-base"
            >
              {METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <button
            onClick={() => run(() => markPaid(c.id, paidAt, method))}
            disabled={pending}
            className="h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            Confirmar
          </button>
          <button onClick={() => setPaying(false)} className="h-11 rounded-xl px-2 text-sm font-semibold text-muted">
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {c.status === "pending" && (
            <>
              <button onClick={() => run(() => waiveCharge(c.id))} className="text-muted hover:text-foreground">
                Isentar
              </button>
            </>
          )}
          {c.status === "paid" && (
            <>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={receipt}
                  onChange={(e) => {
                    const v = e.target.checked;
                    setReceipt(v);
                    run(async () => {
                      const r = await setReceiptIssued(c.id, v);
                      if (!r.ok) setReceipt(!v);
                      return r;
                    });
                  }}
                />
                Recibo emitido (Receita Saúde)
              </label>
              <button onClick={() => run(() => markPending(c.id))} className="text-muted hover:text-foreground">
                Desfazer pagamento
              </button>
            </>
          )}
          {c.status === "waived" && (
            <button onClick={() => run(() => markPending(c.id))} className="text-muted hover:text-foreground">
              Voltar a cobrar
            </button>
          )}
          {!c.appointmentId && c.status !== "paid" && (
            <button onClick={() => run(() => deleteManualCharge(c.id))} className="text-danger hover:underline">
              Excluir
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function StatusBadge({ status, overdue }: { status: ChargeView["status"]; overdue: boolean }) {
  // Status sempre com texto (nunca só cor)
  if (overdue) return <Pill tone="danger">Em atraso</Pill>;
  if (status === "paid") return <Pill tone="success">✓ Pago</Pill>;
  if (status === "waived") return <Pill tone="neutral">Isento</Pill>;
  return <Pill tone="warning">A receber</Pill>;
}
