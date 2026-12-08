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
import { cn } from "@/components/ui";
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

export function ChargeList({ charges, today }: { charges: ChargeView[]; today: string }) {
  if (!charges.length) {
    return <p className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted">Nenhum lançamento.</p>;
  }
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
      {charges.map((c) => (
        <ChargeRow key={c.id} charge={c} today={today} />
      ))}
    </ul>
  );
}

function ChargeRow({ charge: c, today }: { charge: ChargeView; today: string }) {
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
    <li className={cn("flex flex-col gap-2 px-4 py-3", pending && "opacity-60")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/pacientes/${c.patientId}`} className="block truncate font-medium hover:underline">
            {c.patientName}
          </Link>
          <div className="text-sm text-muted">
            {c.description} · {formatDate(c.serviceDate)}
            {c.status === "pending" && c.dueDate && ` · vence ${formatDate(c.dueDate)}`}
            {c.status === "paid" && ` · pago em ${formatDate(c.paidAt)}${c.paymentMethod ? ` (${c.paymentMethod})` : ""}`}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className={cn("font-medium tabular-nums", c.status === "waived" && "text-muted line-through")}>
            {formatMoney(c.amountCents)}
          </div>
          <StatusBadge status={c.status} overdue={overdue} />
        </div>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {paying ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-background p-3">
          <label className="flex flex-col gap-1 text-xs">
            Data do pagamento
            <input
              type="date"
              value={paidAt}
              max={today}
              onChange={(e) => setPaidAt(e.target.value)}
              className="h-10 rounded-lg border border-border bg-surface px-2 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            Forma
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="h-10 rounded-lg border border-border bg-surface px-2 text-sm"
            >
              {METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <button
            onClick={() => run(() => markPaid(c.id, paidAt, method))}
            disabled={pending}
            className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Confirmar
          </button>
          <button onClick={() => setPaying(false)} className="h-10 px-2 text-sm text-muted">
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {c.status === "pending" && (
            <>
              <button onClick={() => setPaying(true)} className="font-medium text-primary hover:underline">
                Marcar como pago
              </button>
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
  const [label, style] = overdue
    ? ["Em atraso", "bg-danger/10 text-danger"]
    : status === "paid"
      ? ["Pago", "bg-success/10 text-success"]
      : status === "waived"
        ? ["Isento", "bg-background text-muted"]
        : ["A receber", "bg-warning/10 text-warning"];
  return <span className={cn("mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium", style)}>{label}</span>;
}
