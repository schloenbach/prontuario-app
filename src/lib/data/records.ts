import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ctx, decryptString } from "@/lib/crypto";

const { recordEntries, appointments } = schema;

export type RecordEntryView = {
  id: string;
  kind: "typed" | "transcribed";
  entryDate: string;
  content: string;
  createdAt: Date;
  amendsId: string | null;
  appointmentStartsAt: Date | null;
};

/** Histórico completo do prontuário (mais recente primeiro), descriptografado. */
export async function listRecordEntries(userId: string, patientId: string): Promise<RecordEntryView[]> {
  const rows = await db
    .select({
      id: recordEntries.id,
      kind: recordEntries.kind,
      entryDate: recordEntries.entryDate,
      contentEnc: recordEntries.contentEnc,
      createdAt: recordEntries.createdAt,
      amendsId: recordEntries.amendsId,
      appointmentStartsAt: appointments.startsAt,
    })
    .from(recordEntries)
    .leftJoin(appointments, eq(appointments.id, recordEntries.appointmentId))
    .where(and(eq(recordEntries.userId, userId), eq(recordEntries.patientId, patientId)))
    .orderBy(desc(recordEntries.entryDate), desc(recordEntries.createdAt));
  return rows.map(({ contentEnc, ...r }) => ({
    ...r,
    content: decryptString(contentEnc, ctx.recordContent(patientId, r.id)),
  }));
}

/** Resumo sem descriptografar nada (para a página do paciente). */
export async function recordSummary(userId: string, patientId: string) {
  const [r] = await db
    .select({ count: sql<number>`count(*)::int`, last: sql<string | null>`max(${recordEntries.entryDate})::text` })
    .from(recordEntries)
    .where(and(eq(recordEntries.userId, userId), eq(recordEntries.patientId, patientId)));
  return r;
}

/** IDs das sessões que já têm evolução registrada. */
export async function appointmentsWithRecord(userId: string, patientId: string) {
  const rows = await db
    .selectDistinct({ id: recordEntries.appointmentId })
    .from(recordEntries)
    .where(and(eq(recordEntries.userId, userId), eq(recordEntries.patientId, patientId)));
  return new Set(rows.map((r) => r.id).filter(Boolean) as string[]);
}
