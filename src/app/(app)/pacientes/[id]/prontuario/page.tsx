import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/records/record-form";
import { RecordTimeline, type EntryView } from "@/components/records/record-timeline";
import { Card, cn, Icon, iconButtonClass, SectionLabel } from "@/components/ui";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { listAppointments } from "@/lib/data/agenda";
import { getPatient } from "@/lib/data/patients";
import { appointmentsWithRecord, listRecordEntries } from "@/lib/data/records";
import { formatDate, WEEKDAYS_SHORT } from "@/lib/format";
import { addDays, instantToLocal, localToInstant, todayIn, weekdayOf } from "@/lib/schedule";
import { transcriptionAvailable } from "@/lib/transcription";
import { PrintButton } from "../../../financeiro/relatorio/print-button";

export default async function RecordPage({ params, searchParams }: PageProps<"/pacientes/[id]/prontuario">) {
  const { id } = await params;
  const { sessao } = await searchParams;
  const user = await requireUser();
  const patient = await getPatient(user.id, id);
  if (!patient) notFound();

  const tz = user.timezone;
  const today = todayIn(tz);
  const [entries, sessions, withRecord, dictation] = await Promise.all([
    listRecordEntries(user.id, id),
    // Sessões dos últimos 60 dias até o fim de hoje (realizadas ou ainda sem presença)
    listAppointments(user.id, localToInstant(addDays(today, -60), "00:00", tz), localToInstant(addDays(today, 1), "00:00", tz), {
      patientId: id,
    }),
    appointmentsWithRecord(user.id, id),
    transcriptionAvailable(),
  ]);
  await audit("record.view", { userId: user.id, entity: "patient", entityId: id, meta: { entries: entries.length } });

  const sessionLabel = (d: Date) => {
    const l = instantToLocal(d, tz);
    return `${WEEKDAYS_SHORT[weekdayOf(l.date)]} ${formatDate(l.date).slice(0, 5)} ${l.time}`;
  };
  const sessionOptions = sessions
    .filter((s) => s.status === "attended" || s.status === "scheduled")
    .reverse()
    .map((s) => ({ id: s.id, label: sessionLabel(s.startsAt), hasRecord: withRecord.has(s.id) }));
  const requested = typeof sessao === "string" ? sessionOptions.find((s) => s.id === sessao)?.id : undefined;
  // Padrão: sessão pedida → sessão mais recente sem registro → nenhuma
  const defaultSessionId = requested ?? sessionOptions.find((s) => !s.hasRecord)?.id;

  const created = (d: Date) => {
    const l = instantToLocal(d, tz);
    return `${formatDate(l.date)} às ${l.time}`;
  };
  const byId = new Map(entries.map((e) => [e.id, e]));
  const view: EntryView[] = entries.map((e) => ({
    id: e.id,
    kind: e.kind,
    dateLabel: formatDate(e.entryDate),
    sessionLabel: e.appointmentStartsAt ? instantToLocal(e.appointmentStartsAt, tz).time : null,
    createdLabel: created(e.createdAt),
    content: e.content,
    amendsId: e.amendsId,
    amendsLabel: e.amendsId && byId.get(e.amendsId) ? created(byId.get(e.amendsId)!.createdAt) : null,
    correctedBy: entries.filter((x) => x.amendsId === e.id).map((x) => created(x.createdAt)),
  }));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 print:max-w-none">
      <div className="flex items-center gap-3">
        <Link href={`/pacientes/${id}`} className={cn(iconButtonClass(), "border-0 print:hidden")} aria-label={`Voltar para ${patient.fullName}`}>
          <Icon name="back" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{patient.fullName}</h1>
          <p className="text-sm text-muted">
            Prontuário · {entries.length} {entries.length === 1 ? "registro" : "registros"}
          </p>
        </div>
        <div className="hidden sm:block print:hidden">
          <PrintButton variant="secondary" />
        </div>
      </div>

      <p className="flex items-center gap-2 rounded-xl bg-lavender px-3 py-2.5 text-[13px] text-primary-strong print:hidden">
        <Icon name="lock" size={16} />
        Só você pode ler este prontuário. Tudo é criptografado.
      </p>

      <Card id="nova" className="scroll-mt-20 print:hidden">
        <h2 className="mb-4 text-lg font-bold">Nova evolução</h2>
        <RecordForm
          patientId={id}
          sessions={sessionOptions}
          defaultSessionId={defaultSessionId}
          today={today}
          dictationAvailable={dictation}
        />
      </Card>

      <section className="flex flex-col gap-3">
        <SectionLabel>Histórico</SectionLabel>
        <RecordTimeline entries={view} patientId={id} today={today} dictationAvailable={dictation} />
      </section>

      <p className="text-xs text-muted">
        Registros criptografados e imutáveis: correções são adicionadas sem apagar o original. Guarda mínima de 5 anos
        (Resolução CFP 001/2009).
        <span className="hidden print:inline">
          {" "}
          Documento sigiloso. {user.name}
          {user.crp && `, CRP ${user.crp}`}. Impresso em {formatDate(today)}.
        </span>
      </p>
    </div>
  );
}
