"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { markAttendance } from "@/app/(app)/agenda/actions";
import { cn } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { AppointmentEditor } from "./appointment-editor";

export type AppointmentView = {
  id: string;
  patientId: string;
  patientName: string;
  date: string; // local YYYY-MM-DD
  time: string; // local HH:MM
  endTime: string;
  durationMin: number;
  status: "scheduled" | "attended" | "missed" | "cancelled";
  chargeOnMiss: boolean | null;
  priceCents: number | null;
  online: boolean;
  meetingUrl: string | null;
  chargeStatus: "pending" | "paid" | "waived" | null;
  isPast: boolean;
};

const STATUS_LABEL = {
  scheduled: "Agendada",
  attended: "Realizada",
  missed: "Faltou",
  cancelled: "Desmarcada",
} as const;

const STATUS_STYLE = {
  scheduled: "bg-background text-muted",
  attended: "bg-success/10 text-success",
  missed: "bg-danger/10 text-danger",
  cancelled: "bg-warning/10 text-warning",
} as const;

export function AppointmentCard({
  appt,
  showDate = false,
  showPatient = true,
}: {
  appt: AppointmentView;
  showDate?: boolean;
  showPatient?: boolean;
}) {
  const [pending, start] = useTransition();
  const [askCharge, setAskCharge] = useState<"missed" | "cancelled" | null>(null);
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mark = (status: AppointmentView["status"], charge: boolean | null) =>
    start(async () => {
      setError(null);
      const r = await markAttendance(appt.id, status, charge);
      if (!r.ok) setError(r.error);
      setAskCharge(null);
      setChanging(false);
    });

  const needsAttendance = appt.status === "scheduled" && appt.isPast;
  // Botões de presença só a partir do horário da sessão; antes disso, só "Desmarcar"
  const showActions = (appt.status === "scheduled" && appt.isPast) || changing;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-surface p-4",
        needsAttendance ? "border-warning/50" : "border-border",
        appt.status === "cancelled" && "opacity-70",
        pending && "opacity-60",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm text-muted">
            {showDate && `${appt.date.split("-").reverse().slice(0, 2).join("/")} · `}
            {appt.time}–{appt.endTime}
            {appt.online && " · online"}
          </div>
          {showPatient && (
            <Link href={`/pacientes/${appt.patientId}`} className="block truncate font-medium hover:underline">
              {appt.patientName}
            </Link>
          )}
          <div className="text-sm text-muted">
            {formatMoney(appt.priceCents)}
            {appt.chargeStatus === "paid" && " · pago"}
            {appt.chargeStatus === "pending" && " · a receber"}
            {(appt.status === "missed" || appt.status === "cancelled") && appt.chargeOnMiss === false && " · não cobrada"}
          </div>
        </div>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLE[appt.status])}>
          {needsAttendance ? "Confirmar presença" : STATUS_LABEL[appt.status]}
        </span>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {askCharge ? (
        <div className="flex flex-col gap-2 rounded-lg bg-background p-3">
          <p className="text-sm font-medium">
            {askCharge === "missed" ? "Paciente faltou." : "Sessão desmarcada."} Cobrar esta sessão?
          </p>
          <div className="grid grid-cols-3 gap-2">
            <ActionButton onClick={() => mark(askCharge, true)} disabled={pending}>
              Cobrar
            </ActionButton>
            <ActionButton onClick={() => mark(askCharge, false)} disabled={pending}>
              Não cobrar
            </ActionButton>
            <ActionButton onClick={() => setAskCharge(null)} disabled={pending} subtle>
              Voltar
            </ActionButton>
          </div>
        </div>
      ) : showActions ? (
        <div className="grid grid-cols-3 gap-2">
          <ActionButton onClick={() => mark("attended", null)} disabled={pending} tone="success">
            Realizada
          </ActionButton>
          <ActionButton onClick={() => setAskCharge("missed")} disabled={pending}>
            Faltou
          </ActionButton>
          <ActionButton onClick={() => setAskCharge("cancelled")} disabled={pending}>
            Desmarcar
          </ActionButton>
          {changing && (
            <ActionButton onClick={() => mark("scheduled", null)} disabled={pending} subtle className="col-span-3">
              Voltar para agendada
            </ActionButton>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {appt.online && appt.meetingUrl && appt.status === "scheduled" && (
          <a href={appt.meetingUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
            Abrir chamada ↗
          </a>
        )}
        {appt.status === "scheduled" && !appt.isPast && !askCharge && (
          <button onClick={() => setAskCharge("cancelled")} className="text-muted hover:text-foreground">
            Desmarcar
          </button>
        )}
        {appt.status !== "scheduled" && !changing && (
          <button onClick={() => setChanging(true)} className="text-muted hover:text-foreground">
            Alterar presença
          </button>
        )}
        <button onClick={() => setEditing(true)} className="text-muted hover:text-foreground">
          Remarcar / editar
        </button>
        {showPatient && (
          <Link href={`/pacientes/${appt.patientId}/prontuario?sessao=${appt.id}`} className="text-muted hover:text-foreground">
            Prontuário
          </Link>
        )}
      </div>

      {editing && <AppointmentEditor appt={appt} onClose={() => setEditing(false)} />}
    </div>
  );
}

function ActionButton({
  tone,
  subtle,
  className,
  ...props
}: React.ComponentProps<"button"> & { tone?: "success"; subtle?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "h-10 rounded-lg border text-sm font-medium transition disabled:opacity-50",
        subtle ? "border-transparent text-muted hover:bg-background" : "border-border bg-surface hover:bg-background",
        tone === "success" && "border-success/40 text-success",
        className,
      )}
      {...props}
    />
  );
}
