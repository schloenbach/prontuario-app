import Link from "next/link";
import { AppointmentCard, type AppointmentView } from "@/components/agenda/appointment-card";
import { NewAppointmentButton } from "@/components/agenda/new-appointment-button";
import { toAppointmentView } from "@/components/agenda/to-view";
import { Card, SectionLabel } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { ensureAppointmentsUntil, listAppointments } from "@/lib/data/agenda";
import { patientOptions } from "@/lib/data/session-options";
import { formatLongDate, hourLabel } from "@/lib/format";
import { addDays, localToInstant, todayIn } from "@/lib/schedule";

export default async function TodayPage() {
  const user = await requireUser();
  const tz = user.timezone;
  const today = todayIn(tz);
  await ensureAppointmentsUntil(user.id, tz, addDays(today, 14));

  const now = new Date();
  const startOfToday = localToInstant(today, "00:00", tz);
  const [todayRows, pendingRows, options] = await Promise.all([
    listAppointments(user.id, startOfToday, localToInstant(addDays(today, 1), "00:00", tz)),
    // Sessões dos dias anteriores (até 60 dias) ainda sem presença registrada
    listAppointments(user.id, localToInstant(addDays(today, -60), "00:00", tz), startOfToday, { status: "scheduled" }),
    patientOptions(user.id),
  ]);
  const items = todayRows.map((r) => toAppointmentView(r, tz, now));
  const pendingItems = pendingRows.map((r) => toAppointmentView(r, tz, now));

  // Destaque: a sessão em andamento; se não houver, a próxima do dia
  const active = items.filter((a) => a.status !== "cancelled");
  const spotlight = active.find((a) => a.isOngoing) ?? active.find((a) => a.status === "scheduled" && !a.isPast);
  const rest = items.filter((a) => a.id !== spotlight?.id);
  const before = rest.filter((a) => a.isPast);
  const after = rest.filter((a) => !a.isPast);
  const count = active.length;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{formatLongDate(today)}</p>
          <h1 className="mt-1 text-[28px] font-bold leading-tight">
            {count ? `Hoje, ${count} ${count === 1 ? "sessão" : "sessões"}` : "Hoje, sem sessões"}
          </h1>
        </div>
        <NewAppointmentButton patients={options} defaultDate={today} variant="icon" />
      </div>

      {spotlight && <Spotlight appt={spotlight} />}

      {pendingItems.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Confirmar presença · {pendingItems.length}</SectionLabel>
          <p className="-mt-1 text-sm text-muted">Sessões anteriores sem registro. A confirmação gera o lançamento no financeiro.</p>
          {pendingItems.map((a) => (
            <AppointmentCard key={a.id} appt={a} showDate />
          ))}
        </section>
      )}

      {before.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Antes</SectionLabel>
          {before.map((a) => (
            <AppointmentCard key={a.id} appt={a} />
          ))}
        </section>
      )}

      {after.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Depois</SectionLabel>
          {after.map((a) => (
            <AppointmentCard key={a.id} appt={a} />
          ))}
        </section>
      )}

      {!items.length && (
        <Card className="text-sm text-muted">
          Nenhuma sessão hoje.{" "}
          {options.length ? (
            <Link href="/agenda" className="font-semibold text-primary hover:underline">
              Ver a semana
            </Link>
          ) : (
            <Link href="/pacientes/novo" className="font-semibold text-primary hover:underline">
              Cadastrar o primeiro paciente
            </Link>
          )}
        </Card>
      )}
    </div>
  );
}

/** Cartão escuro da sessão atual (ou próxima). A bolinha menta marca o "agora". */
function Spotlight({ appt }: { appt: AppointmentView }) {
  const call = appt.online && appt.meetingUrl && appt.status === "scheduled";
  return (
    <div className="flex flex-col gap-3.5 rounded-[20px] bg-night p-5 text-white">
      <div className="font-mono text-xs font-medium uppercase tracking-[0.08em] text-signal">
        {appt.isOngoing ? "● Agora" : "Próxima"} · <span className="normal-case">{hourLabel(appt.time)}</span>
      </div>
      <div>
        <Link href={`/pacientes/${appt.patientId}`} className="text-[22px] font-bold hover:underline">
          {appt.patientName}
        </Link>
        <div className="text-[15px] text-white/90">
          {appt.online ? "Online" : "Presencial"} · {appt.durationMin} min
        </div>
      </div>
      <div className="flex gap-2.5">
        {call && (
          <a
            href={appt.meetingUrl!}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 flex-1 items-center justify-center rounded-xl bg-primary text-[15px] font-semibold hover:bg-primary-strong"
          >
            Entrar na chamada
          </a>
        )}
        <Link
          href={`/pacientes/${appt.patientId}/prontuario?sessao=${appt.id}`}
          className={
            call
              ? "flex h-11 flex-1 items-center justify-center rounded-xl border border-white text-[15px] font-semibold hover:bg-white/10"
              : "flex h-11 flex-1 items-center justify-center rounded-xl bg-primary text-[15px] font-semibold hover:bg-primary-strong"
          }
        >
          Registrar evolução
        </Link>
      </div>
    </div>
  );
}
