"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { blindIndex, ctx, encryptString } from "@/lib/crypto";
import {
  endPatientSchedules,
  propagatePatientDefaults,
  syncPatientSchedules,
  type ScheduleInput,
} from "@/lib/data/agenda";
import { isValidCpf, onlyDigits, parseMoney } from "@/lib/format";
import { nextWeekday, todayIn } from "@/lib/schedule";

const { patients } = schema;

export type PatientFormState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined> }
  | undefined;

const optionalDate = z
  .string()
  .trim()
  .default("")
  .transform((v) => v || null)
  .refine((v) => v == null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida");

const optionalText = z
  .string()
  .trim()
  .default("")
  .transform((v) => v || null);

const patientSchema = z.object({
  id: z.string().optional(),
  fullName: z.string().trim().min(2, "Informe o nome"),
  document: z
    .string()
    .trim()
    .default("")
    .transform((v) => (v ? onlyDigits(v) : null))
    .refine((v) => v == null || isValidCpf(v), "CPF inválido"),
  birthDate: optionalDate,
  startDate: optionalDate,
  phone: optionalText,
  email: z
    .string()
    .trim()
    .default("")
    .transform((v) => v || null)
    .refine((v) => v == null || z.email().safeParse(v).success, "E-mail inválido"),
  sessionPrice: z
    .string()
    .trim()
    .default("")
    .transform((v) => (v ? parseMoney(v) : null))
    .refine((v) => v !== undefined, "Valor inválido"),
  paymentDay: z
    .string()
    .trim()
    .default("")
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v == null || (Number.isInteger(v) && v >= 1 && v <= 31), "Dia entre 1 e 31"),
  sessionDurationMin: z.coerce.number().int().min(10).max(240),
  online: z.string().optional().transform((v) => v === "on"),
  meetingUrl: z
    .string()
    .trim()
    .default("")
    .transform((v) => v || null)
    .refine((v) => v == null || /^https:\/\//.test(v), "Use um link https://"),
  notes: optionalText,
  status: z.enum(["active", "paused", "discharged"]).default("active"),
});

function parseSchedules(formData: FormData, defaultDuration: number, today: string) {
  const ids = formData.getAll("schedule_id").map(String);
  const intervals = formData.getAll("schedule_interval").map(Number);
  const weekdays = formData.getAll("schedule_weekday").map(Number);
  const times = formData.getAll("schedule_time").map(String);
  const froms = formData.getAll("schedule_from").map(String);
  const counts = formData.getAll("schedule_count").map(String);

  const schedules: ScheduleInput[] = [];
  const errors: string[] = [];
  weekdays.forEach((weekday, i) => {
    const time = times[i];
    if (!/^\d{2}:\d{2}$/.test(time ?? "")) return errors.push(`Horário ${i + 1}: informe a hora`);
    if (![1, 2, 4].includes(intervals[i])) return errors.push(`Horário ${i + 1}: frequência inválida`);
    if (!(weekday >= 0 && weekday <= 6)) return errors.push(`Horário ${i + 1}: dia inválido`);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(froms[i] ?? "") ? froms[i] : today;
    const count = counts[i] ? Number(counts[i]) : null;
    if (count != null && !(Number.isInteger(count) && count > 0 && count <= 500)) {
      return errors.push(`Horário ${i + 1}: quantidade de sessões inválida`);
    }
    schedules.push({
      id: ids[i] || undefined,
      intervalWeeks: intervals[i],
      startsOn: nextWeekday(from, weekday),
      startTime: time,
      durationMin: defaultDuration,
      endsOn: null,
      occurrences: count,
    });
  });
  return { schedules, errors };
}

export async function savePatient(_prev: PatientFormState, formData: FormData): Promise<PatientFormState> {
  const user = await requireUser();
  const parsed = patientSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message, fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }
  const d = parsed.data;
  if (d.sessionPrice === null && formData.get("sessionPrice")) {
    return { fieldErrors: { sessionPrice: ["Valor inválido"] } };
  }

  const today = todayIn(user.timezone);
  const { schedules, errors } = parseSchedules(formData, d.sessionDurationMin, today);
  if (errors.length) return { error: errors[0] };

  const documentHmac = d.document ? blindIndex(d.document, "cpf") : null;
  if (documentHmac) {
    const [dup] = await db
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.userId, user.id), eq(patients.documentHmac, documentHmac)))
      .limit(1);
    if (dup && dup.id !== d.id) return { fieldErrors: { document: ["Já existe um paciente com este CPF"] } };
  }

  const patientId = await db.transaction(async (tx) => {
    let id = d.id;
    if (id) {
      const [owned] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.id, id), eq(patients.userId, user.id)))
        .limit(1);
      if (!owned) throw new Error("Paciente não encontrado");
    } else {
      const [created] = await tx
        .insert(patients)
        .values({ userId: user.id, fullName: d.fullName })
        .returning({ id: patients.id });
      id = created.id;
    }

    await tx
      .update(patients)
      .set({
        fullName: d.fullName,
        documentEnc: d.document ? encryptString(d.document, ctx.patientDocument(id)) : null,
        documentHmac,
        birthDate: d.birthDate,
        startDate: d.startDate,
        phone: d.phone,
        email: d.email,
        sessionPriceCents: d.sessionPrice,
        paymentDay: d.paymentDay,
        sessionDurationMin: d.sessionDurationMin,
        online: d.online,
        meetingUrl: d.meetingUrl,
        notesEnc: d.notes ? encryptString(d.notes, ctx.patientNotes(id)) : null,
        status: d.status,
      })
      .where(eq(patients.id, id));

    if (d.status === "active") {
      await syncPatientSchedules(tx, user.id, id, user.timezone, schedules);
      await propagatePatientDefaults(tx, id, {
        priceCents: d.sessionPrice,
        online: d.online,
        meetingUrl: d.meetingUrl,
      });
    } else {
      await endPatientSchedules(tx, user.id, id);
    }
    return id;
  });

  await audit(d.id ? "patient.update" : "patient.create", { userId: user.id, entity: "patient", entityId: patientId });
  redirect(`/pacientes/${patientId}`);
}
