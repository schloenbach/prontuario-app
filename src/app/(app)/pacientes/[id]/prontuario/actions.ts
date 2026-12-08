"use server";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { ctx, encryptString } from "@/lib/crypto";
import { instantToLocal } from "@/lib/schedule";

const { recordEntries, patients, appointments } = schema;

export type RecordFormState = { error?: string; savedAt?: number } | undefined;

const MAX_LENGTH = 50_000;

const schemaIn = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().trim().default(""),
  entryDate: z.string().trim().default(""),
  content: z.string().trim().min(1, "Escreva ou dite a evolução").max(MAX_LENGTH, "Texto muito longo"),
  kind: z.enum(["typed", "transcribed"]).default("typed"),
  amendsId: z.string().trim().default(""),
});

/** Registra uma nova evolução. Não existe edição: correções são novas entradas ligadas à original. */
export async function createRecordEntry(_prev: RecordFormState, formData: FormData): Promise<RecordFormState> {
  const user = await requireUser();
  const parsed = schemaIn.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const [patient] = await db
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, d.patientId), eq(patients.userId, user.id)))
    .limit(1);
  if (!patient) return { error: "Paciente não encontrado" };

  let entryDate = /^\d{4}-\d{2}-\d{2}$/.test(d.entryDate) ? d.entryDate : null;
  let appointmentId: string | null = null;
  if (d.appointmentId) {
    const [appt] = await db
      .select({ id: appointments.id, startsAt: appointments.startsAt })
      .from(appointments)
      .where(
        and(eq(appointments.id, d.appointmentId), eq(appointments.patientId, patient.id), eq(appointments.userId, user.id)),
      )
      .limit(1);
    if (!appt) return { error: "Sessão não encontrada" };
    appointmentId = appt.id;
    entryDate = instantToLocal(appt.startsAt, user.timezone).date;
  }
  let amendsId: string | null = null;
  if (d.amendsId) {
    const [orig] = await db
      .select({ id: recordEntries.id, entryDate: recordEntries.entryDate, appointmentId: recordEntries.appointmentId })
      .from(recordEntries)
      .where(and(eq(recordEntries.id, d.amendsId), eq(recordEntries.patientId, patient.id), eq(recordEntries.userId, user.id)))
      .limit(1);
    if (!orig) return { error: "Registro original não encontrado" };
    amendsId = orig.id;
    // A correção se refere à mesma data/sessão do registro original
    entryDate = orig.entryDate;
    appointmentId = orig.appointmentId;
  }

  if (!entryDate) return { error: "Informe a data" };

  const id = randomUUID();
  await db.insert(recordEntries).values({
    id,
    userId: user.id,
    patientId: patient.id,
    appointmentId,
    kind: d.kind,
    entryDate,
    contentEnc: encryptString(d.content, ctx.recordContent(patient.id, id)),
    amendsId,
  });
  await audit(amendsId ? "record.amend" : "record.create", {
    userId: user.id,
    entity: "record_entry",
    entityId: id,
    meta: { patientId: patient.id, kind: d.kind },
  });
  revalidatePath(`/pacientes/${patient.id}`, "layout");
  return { savedAt: Date.now() };
}
