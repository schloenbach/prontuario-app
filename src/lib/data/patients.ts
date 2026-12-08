import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { ctx, decryptString } from "@/lib/crypto";

const { patients, appointmentSeries } = schema;

export async function listPatients(userId: string) {
  return db
    .select({
      id: patients.id,
      fullName: patients.fullName,
      status: patients.status,
      birthDate: patients.birthDate,
      sessionPriceCents: patients.sessionPriceCents,
      online: patients.online,
      phone: patients.phone,
    })
    .from(patients)
    .where(and(eq(patients.userId, userId), isNull(patients.archivedAt)))
    .orderBy(asc(patients.fullName));
}

export async function listActiveSchedules(userId: string, patientId?: string) {
  return db
    .select()
    .from(appointmentSeries)
    .where(
      and(
        eq(appointmentSeries.userId, userId),
        isNull(appointmentSeries.endedAt),
        patientId ? eq(appointmentSeries.patientId, patientId) : undefined,
      ),
    )
    .orderBy(asc(appointmentSeries.startsOn));
}

export type PatientDetail = NonNullable<Awaited<ReturnType<typeof getPatient>>>;

/** Busca um paciente do profissional e descriptografa os campos sensíveis. */
export async function getPatient(userId: string, patientId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(patientId)) return null;
  const [p] = await db
    .select()
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.userId, userId)))
    .limit(1);
  if (!p) return null;
  const { documentEnc, notesEnc, ...rest } = p;
  return {
    ...rest,
    documentHmac: undefined,
    document: documentEnc ? decryptString(documentEnc, ctx.patientDocument(p.id)) : null,
    notes: notesEnc ? decryptString(notesEnc, ctx.patientNotes(p.id)) : null,
  };
}
