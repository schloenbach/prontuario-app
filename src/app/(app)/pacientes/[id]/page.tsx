import { and, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentCard } from "@/components/agenda/appointment-card";
import { toAppointmentView } from "@/components/agenda/to-view";
import { ChargeList } from "@/components/finance/charge-list";
import { RegisterPaymentButton } from "@/components/finance/register-payment-button";
import { Avatar, Card, cn, Icon, iconButtonClass, Pill, SectionLabel } from "@/components/ui";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { ensureAppointmentsUntil, listAppointments } from "@/lib/data/agenda";
import { listOpenCharges, listPatientCharges } from "@/lib/data/finance";
import { getPatient, listActiveSchedules } from "@/lib/data/patients";
import { listRecordEntries } from "@/lib/data/records";
import { ageFrom, formatCpf, formatDate, formatMoney, formatTime, INTERVAL_LABEL, MONTH_NAMES, monthYear, WEEKDAYS } from "@/lib/format";
import { addDays, instantToLocal, localToInstant, todayIn, weekdayOf } from "@/lib/schedule";

const STATUS: Record<string, string> = { active: "Em atendimento", paused: "Pausado", discharged: "Alta" };
const TABS = [
  { key: "evolucoes", label: "Evoluções" },
  { key: "sessoes", label: "Sessões" },
  { key: "pagamentos", label: "Pagamentos" },
  { key: "dados", label: "Dados" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function PatientPage({ params, searchParams }: PageProps<"/pacientes/[id]">) {
  const { id } = await params;
  const { aba } = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === aba) ? (aba as Tab) : "evolucoes";
  const user = await requireUser();
  const patient = await getPatient(user.id, id);
  if (!patient) notFound();
  await audit("patient.view", { userId: user.id, entity: "patient", entityId: id });

  const tz = user.timezone;
  const today = todayIn(tz);
  const now = new Date();
  const [schedules, [balance]] = await Promise.all([
    listActiveSchedules(user.id, id),
    db
      .select({
        pending: sql<number>`coalesce(sum(${schema.charges.amountCents}) filter (where ${schema.charges.status} = 'pending'), 0)::int`,
        overdue: sql<number>`coalesce(sum(${schema.charges.amountCents}) filter (where ${schema.charges.status} = 'pending' and ${schema.charges.dueDate} < ${today}), 0)::int`,
        paid: sql<number>`coalesce(sum(${schema.charges.amountCents}) filter (where ${schema.charges.status} = 'paid'), 0)::int`,
      })
      .from(schema.charges)
      .where(and(eq(schema.charges.userId, user.id), eq(schema.charges.patientId, id))),
  ]);

  const age = ageFrom(patient.birthDate, today);
  const birthdaySoon =
    patient.birthDate &&
    Array.from({ length: 8 }, (_, i) => addDays(today, i).slice(5)).includes(patient.birthDate.slice(5));
  const subtitle = [
    age != null && `${age} anos`,
    patient.startDate && `desde ${monthYear(patient.startDate)}`,
    patient.status !== "active" && STATUS[patient.status],
    birthdaySoon && "🎂 aniversário esta semana",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 pb-36 sm:pb-32">
      <div className="flex items-center justify-between">
        <Link href="/pacientes" className={iconButtonClass()} aria-label="Voltar para pacientes">
          <Icon name="back" />
        </Link>
        <Link href={`/pacientes/${id}/editar`} className="inline-flex h-11 items-center gap-2 rounded-[14px] border border-border bg-surface px-4 text-sm font-semibold hover:bg-lavender">
          <Icon name="edit" size={16} />
          Editar
        </Link>
      </div>

      <div className="flex items-center gap-3.5">
        <Avatar name={patient.fullName} />
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold leading-tight">{patient.fullName}</h1>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-[13px] font-medium">
        {schedules.map((s) => (
          <Chip key={s.id}>
            {WEEKDAYS[weekdayOf(s.startsOn)]} · {formatTime(s.startTime)}
            {s.intervalWeeks > 1 && ` · ${INTERVAL_LABEL[s.intervalWeeks].toLowerCase()}`}
          </Chip>
        ))}
        <Chip>{patient.online ? "Online" : "Presencial"}</Chip>
        {patient.sessionPriceCents != null && (
          <Chip>
            {formatMoney(patient.sessionPriceCents)} por sessão
          </Chip>
        )}
        {balance.overdue > 0 ? (
          <Pill tone="danger" className="px-2.5 py-1.5 text-[13px]">
            {formatMoney(balance.overdue)} em atraso
          </Pill>
        ) : balance.pending > 0 ? (
          <Pill tone="warning" className="px-2.5 py-1.5 text-[13px]">
            {formatMoney(balance.pending)} a receber
          </Pill>
        ) : (
          <Pill tone="success" className="px-2.5 py-1.5 text-[13px]">
            ✓ Em dia
          </Pill>
        )}
      </div>

      <nav className="grid grid-cols-4 rounded-[14px] bg-track p-1" aria-label="Seções da ficha">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "evolucoes" ? `/pacientes/${id}` : `/pacientes/${id}?aba=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "flex h-10 items-center justify-center rounded-[10px] text-[13px] font-semibold sm:text-sm",
              tab === t.key ? "bg-surface text-foreground" : "text-muted hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "evolucoes" && <Records userId={user.id} patientId={id} tz={tz} />}
      {tab === "sessoes" && <Sessions userId={user.id} patientId={id} tz={tz} today={today} now={now} />}
      {tab === "pagamentos" && <Payments userId={user.id} patientId={id} patientName={patient.fullName} today={today} paid={balance.paid} pending={balance.pending} />}
      {tab === "dados" && (
        <Card className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <Info label="CPF" value={patient.document ? formatCpf(patient.document) : "—"} />
          <Info label="Nascimento" value={formatDate(patient.birthDate)} />
          <Info label="Início" value={formatDate(patient.startDate)} />
          <Info label="Telefone" value={patient.phone ?? "—"} />
          <Info label="E-mail" value={patient.email ?? "—"} />
          <Info label="Situação" value={STATUS[patient.status]} />
          <Info label="Valor da sessão" value={formatMoney(patient.sessionPriceCents)} />
          <Info label="Dia de pagamento" value={patient.paymentDay ? `Dia ${patient.paymentDay}` : "Na sessão"} />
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
      )}

      {/* Ação principal fixa no rodapé, acima da navegação do celular */}
      <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 bg-gradient-to-t from-background from-70% to-transparent px-4 pt-6 pb-3 sm:bottom-0 sm:pb-5 print:hidden">
        <div className="mx-auto flex max-w-2xl flex-col gap-2.5">
          <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
            <Icon name="lock" size={14} />
            Prontuário criptografado · só você acessa
          </p>
          <Link
            href={`/pacientes/${id}/prontuario#nova`}
            className="flex h-14 items-center justify-center gap-2.5 rounded-2xl bg-night text-base font-semibold text-primary-foreground hover:bg-black"
          >
            <span className="size-2.5 rounded-full bg-signal" />
            Nova evolução
          </Link>
        </div>
      </div>
    </div>
  );
}

async function Records({ userId, patientId, tz }: { userId: string; patientId: string; tz: string }) {
  const entries = await listRecordEntries(userId, patientId);
  await audit("record.view", { userId, entity: "patient", entityId: patientId, meta: { entries: Math.min(entries.length, 5), via: "ficha" } });
  if (!entries.length) {
    return <Card className="text-center text-sm text-muted">Nenhuma evolução registrada ainda.</Card>;
  }
  // Numeração das sessões registradas (mais antiga = 1ª), ignorando correções
  const originals = entries.filter((e) => !e.amendsId);
  const number = new Map(originals.map((e, i) => [e.id, originals.length - i]));
  return (
    <div className="flex flex-col gap-2.5">
      {entries.slice(0, 5).map((e) => {
        const [, m, d] = e.entryDate.split("-");
        const time = e.appointmentStartsAt ? instantToLocal(e.appointmentStartsAt, tz).time : null;
        return (
          <Link
            key={e.id}
            href={`/pacientes/${patientId}/prontuario#registro-${e.id}`}
            className="flex flex-col gap-1.5 rounded-2xl border border-border bg-surface px-4 py-3.5 hover:border-[#B5AE9F]"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-muted">
                {d} {MONTH_NAMES[Number(m) - 1].slice(0, 3)}
                {e.amendsId ? " · correção" : ` · ${number.get(e.id)}ª`}
                {time && ` · ${time}`}
              </span>
              {e.kind === "transcribed" ? (
                <span className="text-[13px] text-muted">Ditado</span>
              ) : (
                <span className="text-[13px] text-muted">Texto</span>
              )}
            </span>
            <span className="line-clamp-3 text-[15px] leading-normal text-[#33302B]">{e.content}</span>
          </Link>
        );
      })}
      <Link href={`/pacientes/${patientId}/prontuario`} className="py-2 text-center text-sm font-semibold text-primary">
        {entries.length > 5 ? `Ver prontuário completo (${entries.length})` : "Abrir prontuário"}
      </Link>
    </div>
  );
}

async function Sessions({ userId, patientId, tz, today, now }: { userId: string; patientId: string; tz: string; today: string; now: Date }) {
  await ensureAppointmentsUntil(userId, tz, addDays(today, 28));
  const [upcoming, past] = await Promise.all([
    listAppointments(userId, now, localToInstant(addDays(today, 29), "00:00", tz), { patientId }),
    listAppointments(userId, localToInstant(addDays(today, -90), "00:00", tz), now, { patientId }),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2.5">
        <SectionLabel>Próximas</SectionLabel>
        {upcoming.length ? (
          upcoming.slice(0, 4).map((a) => <AppointmentCard key={a.id} appt={toAppointmentView(a, tz, now)} showPatient={false} />)
        ) : (
          <p className="text-sm text-muted">Nenhuma sessão agendada.</p>
        )}
      </section>
      {past.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Recentes</SectionLabel>
          {past
            .slice(-10)
            .reverse()
            .map((a) => (
              <AppointmentCard key={a.id} appt={toAppointmentView(a, tz, now)} showPatient={false} />
            ))}
        </section>
      )}
    </div>
  );
}

async function Payments({
  userId,
  patientId,
  patientName,
  today,
  paid,
  pending,
}: {
  userId: string;
  patientId: string;
  patientName: string;
  today: string;
  paid: number;
  pending: number;
}) {
  const [charges, open] = await Promise.all([listPatientCharges(userId, patientId), listOpenCharges(userId, patientId)]);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Kpi label="Recebido" value={formatMoney(paid)} tone="text-success" />
        <Kpi label="A receber" value={formatMoney(pending)} tone="text-warning" />
      </div>
      <RegisterPaymentButton
        patients={[{ id: patientId, fullName: patientName, open }]}
        today={today}
        label={`Registrar pagamento · ${open.length} ${open.length === 1 ? "sessão em aberto" : "sessões em aberto"}`}
        className="h-12 w-full"
      />
      <ChargeList charges={charges} today={today} hidePatient />
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cn("text-2xl font-bold", tone)}>{value}</div>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-[#DDD8CC] bg-surface px-2.5 py-1.5">{children}</span>;
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div className="break-words">{value}</div>
    </div>
  );
}
