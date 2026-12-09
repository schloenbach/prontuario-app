import Link from "next/link";
import { AppointmentCard, type AppointmentView } from "@/components/agenda/appointment-card";
import { NewAppointmentButton } from "@/components/agenda/new-appointment-button";
import { toAppointmentView } from "@/components/agenda/to-view";
import { Card, SectionLabel } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { ensureAppointmentsUntil, listAppointments } from "@/lib/data/agenda";
import { patientOptions } from "@/lib/data/session-options";
import { formatLongDate } from "@/lib/format";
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
          <SectionLabel>Dias anteriores · confirmar presença</SectionLabel>
          <p className="-mt-1 text-sm text-muted">Sessões anteriores sem registro. A confirmação gera o lançamento no financeiro.</p>
          {pendingItems.map((a) => (
            <AppointmentCard key={a.id} appt={a} showDate />
          ))}
        </section>
      )}

      {rest.length > 0 && (
        <section className="flex flex-col gap-2.5">
          {pendingItems.length > 0 && <SectionLabel>Hoje</SectionLabel>}
          {rest.map((a) => (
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

/** Cartão escuro da sessão atual (ou próxima). O ponto laranja marca o "agora". */
function Spotlight({ appt }: { appt: AppointmentView }) {
  const call = appt.online && appt.meetingUrl && appt.status === "scheduled";
  return (
    <div className="flex flex-col gap-3.5 rounded-[20px] bg-night p-5 text-primary-foreground">
      <div className="flex items-center gap-2 text-[13px] font-semibold">
        <span className={appt.isOngoing ? "size-2.5 rounded-full bg-signal" : "size-2.5 rounded-full bg-subtle"} />
        {appt.isOngoing ? "Agora" : "Próxima"} · {appt.time}
      </div>
      <div>
        <Link href={`/pacientes/${appt.patientId}`} className="text-[22px] font-bold hover:underline">
          {appt.patientName}
        </Link>
        <div className="text-[15px] text-[#D9D4C8]">
          {appt.online ? "Online" : "Presencial"} · {appt.durationMin} min
        </div>
      </div>
      <div className="flex gap-2.5">
        {call && (
          <a
            href={appt.meetingUrl!}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 flex-1 items-center justify-center rounded-xl bg-primary-foreground text-[15px] font-semibold text-foreground hover:bg-white"
          >
            Entrar na chamada
          </a>
        )}
        <Link
          href={`/pacientes/${appt.patientId}/prontuario?sessao=${appt.id}#nova`}
          className={
            call
              ? "flex h-11 flex-1 items-center justify-center rounded-xl border border-primary-foreground text-[15px] font-semibold hover:bg-white/10"
              : "flex h-11 flex-1 items-center justify-center rounded-xl bg-primary-foreground text-[15px] font-semibold text-foreground hover:bg-white"
          }
        >
          Ditar evolução
        </Link>
      </div>
    </div>
  );
}
