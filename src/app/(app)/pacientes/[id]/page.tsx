import { and, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentCard } from "@/components/agenda/appointment-card";
import { toAppointmentView } from "@/components/agenda/to-view";
import { Card } from "@/components/ui";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { ensureAppointmentsUntil, listAppointments } from "@/lib/data/agenda";
import { getPatient, listActiveSchedules } from "@/lib/data/patients";
import { recordSummary } from "@/lib/data/records";
import { ageFrom, formatCpf, formatDate, formatMoney, formatTime, INTERVAL_LABEL, WEEKDAYS } from "@/lib/format";
import { addDays, localToInstant, todayIn, weekdayOf } from "@/lib/schedule";

const STATUS: Record<string, string> = { active: "Em atendimento", paused: "Pausado", discharged: "Alta" };

export default async function PatientPage({ params }: PageProps<"/pacientes/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const patient = await getPatient(user.id, id);
  if (!patient) notFound();
  await audit("patient.view", { userId: user.id, entity: "patient", entityId: id });

  const tz = user.timezone;
  const today = todayIn(tz);
  await ensureAppointmentsUntil(user.id, tz, addDays(today, 28));
  const now = new Date();
  const [schedules, upcoming, past, [balance], records] = await Promise.all([
    listActiveSchedules(user.id, id),
    listAppointments(user.id, now, localToInstant(addDays(today, 29), "00:00", tz), { patientId: id }),
    listAppointments(user.id, localToInstant(addDays(today, -90), "00:00", tz), now, { patientId: id }),
    db
      .select({
        pending: sql<number>`coalesce(sum(${schema.charges.amountCents}) filter (where ${schema.charges.status} = 'pending'), 0)::int`,
        paid: sql<number>`coalesce(sum(${schema.charges.amountCents}) filter (where ${schema.charges.status} = 'paid'), 0)::int`,
      })
      .from(schema.charges)
      .where(and(eq(schema.charges.userId, user.id), eq(schema.charges.patientId, id))),
    recordSummary(user.id, id),
  ]);

  const age = ageFrom(patient.birthDate, today);
  const birthdaySoon =
    patient.birthDate &&
    Array.from({ length: 8 }, (_, i) => addDays(today, i).slice(5)).includes(patient.birthDate.slice(5));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/pacientes" className="text-sm text-muted hover:text-foreground">
            ← Pacientes
          </Link>
          <h1 className="text-2xl font-semibold">{patient.fullName}</h1>
          <p className="text-sm text-muted">
            {STATUS[patient.status]}
            {age != null && ` · ${age} anos`}
            {patient.online && " · online"}
            {birthdaySoon && " · 🎂 aniversário esta semana"}
          </p>
        </div>
        <Link
          href={`/pacientes/${id}/editar`}
          className="inline-flex h-10 items-center rounded-lg border border-border bg-surface px-4 text-sm font-medium"
        >
          Editar
        </Link>
      </div>

      <Card className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
        <Info label="CPF" value={patient.document ? formatCpf(patient.document) : "—"} />
        <Info label="Nascimento" value={formatDate(patient.birthDate)} />
        <Info label="Início" value={formatDate(patient.startDate)} />
        <Info label="Telefone" value={patient.phone ?? "—"} />
        <Info label="E-mail" value={patient.email ?? "—"} />
        <Info label="Valor da sessão" value={formatMoney(patient.sessionPriceCents)} />
        <Info label="Dia de pagamento" value={patient.paymentDay ? `Dia ${patient.paymentDay}` : "Na sessão"} />
        <Info label="A receber" value={formatMoney(balance.pending)} />
        <Info label="Recebido" value={formatMoney(balance.paid)} />
        <div className="col-span-2 sm:col-span-3">
          <Info
            label="Horário fixo"
            value={
              schedules.length
                ? schedules
                    .map(
                      (s) =>
                        `${INTERVAL_LABEL[s.intervalWeeks]}, ${WEEKDAYS[weekdayOf(s.startsOn)].toLowerCase()} às ${formatTime(s.startTime)}${s.occurrences ? ` (${s.occurrences} sessões)` : ""}`,
                    )
                    .join(" · ")
                : "Nenhum"
            }
          />
        </div>
        {patient.notes && (
          <div className="col-span-2 sm:col-span-3">
            <Info label="Observações" value={patient.notes} />
          </div>
        )}
      </Card>

      <section id="prontuario" className="flex flex-col gap-2">
        <h2 className="font-semibold">Prontuário</h2>
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {records.count
              ? `${records.count} ${records.count === 1 ? "registro" : "registros"} · último em ${formatDate(records.last)}`
              : "Nenhum registro ainda."}
          </p>
          <Link
            href={`/pacientes/${id}/prontuario`}
            className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Abrir prontuário
          </Link>
        </Card>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Próximas sessões</h2>
        {upcoming.length ? (
          upcoming.slice(0, 4).map((a) => <AppointmentCard key={a.id} appt={toAppointmentView(a, tz, now)} showDate showPatient={false} />)
        ) : (
          <p className="text-sm text-muted">Nenhuma sessão agendada.</p>
        )}
      </section>

      {past.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Sessões recentes</h2>
          {past
            .slice(-10)
            .reverse()
            .map((a) => (
              <AppointmentCard key={a.id} appt={toAppointmentView(a, tz, now)} showDate showPatient={false} />
            ))}
        </section>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div className="break-words">{value}</div>
    </div>
  );
}
