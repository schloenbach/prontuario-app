import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  addDays,
  dueDateFor,
  instantToLocal,
  localToInstant,
  occurrenceDates,
  todayIn,
  type DateStr,
} from "@/lib/schedule";

const { appointments, appointmentSeries, patients, charges } = schema;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Db = typeof db | Tx;

/** Quantas semanas à frente a agenda é gerada ao salvar um horário fixo. */
export const DEFAULT_HORIZON_WEEKS = 8;

export type ScheduleInput = {
  id?: string;
  intervalWeeks: number;
  startsOn: DateStr;
  startTime: string; // HH:MM
  durationMin: number;
  endsOn: DateStr | null;
  occurrences: number | null;
};

/**
 * Gera as sessões das regras ativas do profissional até `until`.
 * Idempotente: o índice único (series_id, original_starts_at) impede duplicatas.
 */
export async function ensureAppointmentsUntil(userId: string, tz: string, until: DateStr, conn: Db = db) {
  const series = await conn
    .select({
      s: appointmentSeries,
      priceCents: patients.sessionPriceCents,
      online: patients.online,
      meetingUrl: patients.meetingUrl,
    })
    .from(appointmentSeries)
    .innerJoin(patients, eq(patients.id, appointmentSeries.patientId))
    .where(
      and(
        eq(appointmentSeries.userId, userId),
        isNull(appointmentSeries.endedAt),
        isNull(patients.archivedAt),
        eq(patients.status, "active"),
        or(isNull(appointmentSeries.generatedUntil), lt(appointmentSeries.generatedUntil, until)),
      ),
    );

  for (const { s, priceCents, online, meetingUrl } of series) {
    const dates = occurrenceDates(s, s.generatedUntil, until);
    if (dates.length) {
      await conn
        .insert(appointments)
        .values(
          dates.map((d) => {
            const startsAt = localToInstant(d, s.startTime, tz);
            return {
              userId,
              patientId: s.patientId,
              seriesId: s.id,
              originalStartsAt: startsAt,
              startsAt,
              durationMin: s.durationMin,
              priceCents,
              online,
              meetingUrl,
            };
          }),
        )
        .onConflictDoNothing();
    }
    await conn.update(appointmentSeries).set({ generatedUntil: until }).where(eq(appointmentSeries.id, s.id));
  }
}

function sameRule(a: typeof appointmentSeries.$inferSelect, b: ScheduleInput) {
  return (
    a.intervalWeeks === b.intervalWeeks &&
    a.startsOn === b.startsOn &&
    a.startTime.slice(0, 5) === b.startTime &&
    a.durationMin === b.durationMin &&
    (a.endsOn ?? null) === b.endsOn &&
    (a.occurrences ?? null) === b.occurrences
  );
}

/** Remove sessões futuras ainda não realizadas nem alteradas manualmente de uma regra. */
async function dropFutureGenerated(conn: Db, seriesIds: string[]) {
  if (!seriesIds.length) return;
  await conn
    .delete(appointments)
    .where(
      and(
        inArray(appointments.seriesId, seriesIds),
        eq(appointments.status, "scheduled"),
        eq(appointments.rescheduled, false),
        gte(appointments.startsAt, new Date()),
      ),
    );
}

/**
 * Sincroniza os horários fixos do paciente com o formulário: regras
 * removidas ou alteradas são encerradas (as sessões passadas ficam), novas
 * regras são criadas, e a agenda é gerada para as próximas semanas.
 */
export async function syncPatientSchedules(
  conn: Tx,
  userId: string,
  patientId: string,
  tz: string,
  inputs: ScheduleInput[],
) {
  const current = await conn
    .select()
    .from(appointmentSeries)
    .where(
      and(
        eq(appointmentSeries.userId, userId),
        eq(appointmentSeries.patientId, patientId),
        isNull(appointmentSeries.endedAt),
      ),
    );

  const keep = new Set<string>();
  const toCreate: ScheduleInput[] = [];
  for (const input of inputs) {
    const existing = input.id ? current.find((c) => c.id === input.id) : undefined;
    if (existing && sameRule(existing, input)) keep.add(existing.id);
    else toCreate.push(input);
  }

  const toEnd = current.filter((c) => !keep.has(c.id)).map((c) => c.id);
  if (toEnd.length) {
    await dropFutureGenerated(conn, toEnd);
    await conn.update(appointmentSeries).set({ endedAt: new Date() }).where(inArray(appointmentSeries.id, toEnd));
  }

  const today = todayIn(tz);
  for (const input of toCreate) {
    await conn.insert(appointmentSeries).values({
      userId,
      patientId,
      intervalWeeks: input.intervalWeeks,
      startsOn: input.startsOn,
      startTime: input.startTime,
      durationMin: input.durationMin,
      endsOn: input.endsOn,
      occurrences: input.occurrences,
      // Regra nova respeita a data informada (permite lançar sessões passadas ao migrar do papel);
      // regra alterada vale só de hoje em diante, para não duplicar o histórico.
      generatedUntil: input.id && input.startsOn < today ? addDays(today, -1) : null,
    });
  }

  await ensureAppointmentsUntil(userId, tz, addDays(today, DEFAULT_HORIZON_WEEKS * 7), conn);
}

/** Ao mudar valor/online do paciente, atualiza as sessões futuras ainda não realizadas. */
export async function propagatePatientDefaults(
  conn: Tx,
  patientId: string,
  values: { priceCents: number | null; online: boolean; meetingUrl: string | null },
) {
  await conn
    .update(appointments)
    .set({ priceCents: values.priceCents, online: values.online, meetingUrl: values.meetingUrl })
    .where(
      and(
        eq(appointments.patientId, patientId),
        eq(appointments.status, "scheduled"),
        eq(appointments.rescheduled, false),
        gte(appointments.startsAt, new Date()),
      ),
    );
}

/** Ao arquivar/pausar o paciente: encerra horários e libera a agenda futura. */
export async function endPatientSchedules(conn: Tx, userId: string, patientId: string) {
  const active = await conn
    .select({ id: appointmentSeries.id })
    .from(appointmentSeries)
    .where(
      and(
        eq(appointmentSeries.userId, userId),
        eq(appointmentSeries.patientId, patientId),
        isNull(appointmentSeries.endedAt),
      ),
    );
  const ids = active.map((a) => a.id);
  await dropFutureGenerated(conn, ids);
  if (ids.length) {
    await conn.update(appointmentSeries).set({ endedAt: new Date() }).where(inArray(appointmentSeries.id, ids));
  }
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

export type AgendaItem = Awaited<ReturnType<typeof listAppointments>>[number];

export async function listAppointments(
  userId: string,
  from: Date,
  to: Date,
  opts: { patientId?: string; status?: AttendanceStatus } = {},
) {
  return db
    .select({
      id: appointments.id,
      patientId: appointments.patientId,
      patientName: patients.fullName,
      startsAt: appointments.startsAt,
      durationMin: appointments.durationMin,
      status: appointments.status,
      chargeOnMiss: appointments.chargeOnMiss,
      priceCents: appointments.priceCents,
      online: appointments.online,
      meetingUrl: appointments.meetingUrl,
      seriesId: appointments.seriesId,
      rescheduled: appointments.rescheduled,
      chargeStatus: charges.status,
    })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .leftJoin(charges, eq(charges.appointmentId, appointments.id))
    .where(
      and(
        eq(appointments.userId, userId),
        gte(appointments.startsAt, from),
        lt(appointments.startsAt, to),
        opts.patientId ? eq(appointments.patientId, opts.patientId) : undefined,
        opts.status ? eq(appointments.status, opts.status) : undefined,
      ),
    )
    .orderBy(asc(appointments.startsAt));
}

// ---------------------------------------------------------------------------
// Presença → financeiro
// ---------------------------------------------------------------------------

export type AttendanceStatus = "scheduled" | "attended" | "missed" | "cancelled";

export class ChargeAlreadyPaidError extends Error {}

const DESCRIPTION: Record<AttendanceStatus, string> = {
  scheduled: "Sessão",
  attended: "Sessão",
  missed: "Falta",
  cancelled: "Desmarcação",
};

/**
 * Registra presença e mantém o lançamento financeiro em sincronia:
 *  - realizada → gera cobrança
 *  - falta/desmarcada → gera cobrança só se `charge` = true
 *  - voltar para agendada ou não cobrar → remove a cobrança pendente
 * Cobranças já pagas não são removidas silenciosamente.
 */
export async function setAttendance(
  userId: string,
  tz: string,
  appointmentId: string,
  status: AttendanceStatus,
  charge: boolean | null,
) {
  return db.transaction(async (tx) => {
    const [appt] = await tx
      .select({ a: appointments, paymentDay: patients.paymentDay })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(and(eq(appointments.id, appointmentId), eq(appointments.userId, userId)))
      .limit(1);
    if (!appt) throw new Error("Sessão não encontrada");
    const { a, paymentDay } = appt;

    const shouldCharge = status === "attended" || ((status === "missed" || status === "cancelled") && charge === true);
    const [existing] = await tx.select().from(charges).where(eq(charges.appointmentId, a.id)).limit(1);
    // Valores já abatidos desta sessão por pagamentos parciais
    const partials = existing
      ? await tx.select({ amountCents: charges.amountCents }).from(charges).where(eq(charges.partialOf, existing.id))
      : [];
    const partiallyPaid = partials.reduce((sum, p) => sum + p.amountCents, 0);

    if (!shouldCharge && existing) {
      if (existing.status === "paid" || partials.length) throw new ChargeAlreadyPaidError();
      await tx.delete(charges).where(eq(charges.id, existing.id));
    }

    if (shouldCharge) {
      const serviceDate = instantToLocal(a.startsAt, tz).date;
      const values = {
        description: DESCRIPTION[status],
        amountCents: a.priceCents ?? 0,
        serviceDate,
        dueDate: dueDateFor(serviceDate, paymentDay),
      };
      if (existing) {
        // Não altera valor de cobrança já paga
        if (existing.status !== "paid")
          await tx
            .update(charges)
            .set({ ...values, amountCents: Math.max(0, values.amountCents - partiallyPaid) })
            .where(eq(charges.id, existing.id));
        else await tx.update(charges).set({ description: values.description }).where(eq(charges.id, existing.id));
      } else {
        await tx.insert(charges).values({ userId, patientId: a.patientId, appointmentId: a.id, ...values });
      }
    }

    await tx
      .update(appointments)
      .set({
        status,
        chargeOnMiss: status === "missed" || status === "cancelled" ? charge : null,
        attendanceMarkedAt: status === "scheduled" ? null : new Date(),
      })
      .where(eq(appointments.id, a.id));

    return { patientId: a.patientId };
  });
}
