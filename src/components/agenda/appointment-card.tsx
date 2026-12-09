"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { markAttendance } from "@/app/(app)/agenda/actions";
import { cn, Pill } from "@/components/ui";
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
  isOngoing: boolean;
};

function StatusPill({ appt }: { appt: AppointmentView }) {
  const charged = appt.chargeOnMiss === true;
  switch (appt.status) {
    case "attended":
      return <Pill tone="success">✓ Veio</Pill>;
    case "missed":
      return <Pill tone="danger">× Faltou{charged ? " · cobrar" : ""}</Pill>;
    case "cancelled":
      return <Pill tone="neutral">Desmarcada{charged ? " · cobrar" : ""}</Pill>;
    default:
      if (appt.isOngoing) return <Pill tone="brand">Agora</Pill>;
      if (appt.isPast) return <Pill tone="warning">Confirmar presença</Pill>;
      return <span className="shrink-0 text-[13px] text-muted">Agendada</span>;
  }
}

/**
 * Sessão em forma de linha (caminho E): nome, horário e status.
 * Sessões passadas sem presença mostram "Veio / Faltou" na própria linha; tocar no nome abre o resto.
 * layout="timeline": usado na agenda, com o horário fora do cartão e a faixa do tipo de atendimento.
 */
export function AppointmentCard({
  appt,
  showDate = false,
  showPatient = true,
  layout = "row",
}: {
  appt: AppointmentView;
  showDate?: boolean;
  showPatient?: boolean;
  layout?: "row" | "timeline";
}) {
  const [pending, start] = useTransition();
  const [askCharge, setAskCharge] = useState<"missed" | "cancelled" | null>(null);
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsAttendance = appt.status === "scheduled" && appt.isPast && !appt.isOngoing;
  const [open, setOpen] = useState(false);

  const mark = (status: AppointmentView["status"], charge: boolean | null) =>
    start(async () => {
      setError(null);
      const r = await markAttendance(appt.id, status, charge);
      if (!r.ok) setError(r.error);
      setAskCharge(null);
      setChanging(false);
    });

  // Botões de presença só a partir do horário da sessão; antes disso, só "Desmarcar"
  const showActions = (appt.status === "scheduled" && appt.isPast) || changing;
  const day = appt.date.split("-").reverse().slice(0, 2).join("/");
  const mode = appt.online ? "online" : "presencial";
  const title = showPatient ? appt.patientName : `${day} · ${appt.time}`;
  const subtitle =
    layout === "timeline"
      ? `${appt.durationMin} min`
      : showPatient
        ? `${showDate ? `${day} · ` : ""}${appt.time} · ${mode}`
        : `${appt.durationMin} min · ${mode}`;
  const timeline = layout === "timeline";

  return (
    <div
      className={cn(
        "flex flex-col rounded-2xl border",
        timeline && !appt.online ? "border-lavender bg-lavender" : "border-border bg-surface",
        appt.status === "cancelled" && "opacity-70",
        pending && "opacity-60",
      )}
    >
      <div className="flex items-center justify-between gap-2.5 py-1.5 pr-3.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="min-h-11 min-w-0 flex-1 rounded-2xl py-1.5 pl-3.5 text-left"
        >
          <span className="block truncate text-base font-semibold">{title}</span>
          <span className="block truncate text-sm text-muted">{subtitle}</span>
        </button>
        {needsAttendance && !open ? (
          <span className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => mark("attended", null)}
              disabled={pending}
              className="h-10 rounded-[10px] border border-foreground bg-surface px-3 text-sm font-semibold"
            >
              Veio
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(true);
                setAskCharge("missed");
              }}
              disabled={pending}
              className="h-10 rounded-[10px] border border-[#DDD8CC] bg-surface px-3 text-sm font-semibold text-muted"
            >
              Faltou
            </button>
          </span>
        ) : timeline && appt.status === "scheduled" && !appt.isPast ? (
          <span className="shrink-0 text-[13px] text-muted">{appt.online ? "Online" : "Presencial"}</span>
        ) : (
          <StatusPill appt={appt} />
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-3 border-t border-border px-3.5 pt-3 pb-3.5">
          <div className="text-sm text-muted">
            {appt.time}–{appt.endTime} · {formatMoney(appt.priceCents)}
            {appt.chargeStatus === "paid" && " · pago"}
            {appt.chargeStatus === "pending" && " · a receber"}
            {(appt.status === "missed" || appt.status === "cancelled") && appt.chargeOnMiss === false && " · não cobrada"}
          </div>

          {error && <p className="text-sm text-danger">{error}</p>}

          {askCharge ? (
            <div className="flex flex-col gap-2 rounded-xl bg-background p-3">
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
                ✓ Veio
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

          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {appt.online && appt.meetingUrl && appt.status === "scheduled" && (
              <a href={appt.meetingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                Entrar na chamada ↗
              </a>
            )}
            <Link href={`/pacientes/${appt.patientId}/prontuario?sessao=${appt.id}`} className="font-semibold text-primary hover:underline">
              Evolução
            </Link>
            {showPatient && (
              <Link href={`/pacientes/${appt.patientId}`} className="text-muted hover:text-foreground">
                Ficha
              </Link>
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
              Remarcar
            </button>
          </div>
        </div>
      )}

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
        "h-11 rounded-[10px] border text-sm font-semibold transition disabled:opacity-50",
        subtle ? "border-transparent text-muted hover:bg-background" : "border-border bg-surface hover:bg-background",
        tone === "success" && "border-foreground",
        className,
      )}
      {...props}
    />
  );
}
