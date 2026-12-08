"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { ChargeAlreadyPaidError, setAttendance, type AttendanceStatus } from "@/lib/data/agenda";
import { parseMoney } from "@/lib/format";
import { localToInstant } from "@/lib/schedule";

const { appointments, patients } = schema;

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function markAttendance(
  appointmentId: string,
  status: AttendanceStatus,
  charge: boolean | null,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!["scheduled", "attended", "missed", "cancelled"].includes(status)) return { ok: false, error: "Status inválido" };
  try {
    await setAttendance(user.id, user.timezone, appointmentId, status, charge);
  } catch (e) {
    if (e instanceof ChargeAlreadyPaidError) {
      return { ok: false, error: "Esta sessão já foi paga. Desfaça o pagamento no financeiro antes de alterar." };
    }
    throw e;
  }
  await audit("appointment.attendance", {
    userId: user.id,
    entity: "appointment",
    entityId: appointmentId,
    meta: { status, charge },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

const appointmentSchema = z.object({
  id: z.string().optional(),
  patientId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido"),
  durationMin: z.coerce.number().int().min(10).max(240),
  price: z.string().trim().default(""),
  online: z.string().optional().transform((v) => v === "on"),
  meetingUrl: z
    .string()
    .trim()
    .default("")
    .transform((v) => v || null)
    .refine((v) => v == null || /^https:\/\//.test(v), "Use um link https://"),
});

/** Cria sessão avulsa (sem `id`) ou altera uma sessão específica. */
export async function saveAppointment(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = appointmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  const priceCents = d.price ? parseMoney(d.price) : null;
  if (d.price && priceCents == null) return { ok: false, error: "Valor inválido" };
  const startsAt = localToInstant(d.date, d.time, user.timezone);
  const values = { startsAt, durationMin: d.durationMin, priceCents, online: d.online, meetingUrl: d.online ? d.meetingUrl : null };

  if (d.id) {
    const [appt] = await db
      .select()
      .from(appointments)
      .where(and(eq(appointments.id, d.id), eq(appointments.userId, user.id)))
      .limit(1);
    if (!appt) return { ok: false, error: "Sessão não encontrada" };
    await db
      .update(appointments)
      .set({ ...values, rescheduled: appt.rescheduled || appt.startsAt.getTime() !== startsAt.getTime() })
      .where(eq(appointments.id, appt.id));
    // Mantém a cobrança em sincronia se a sessão já foi marcada
    if (appt.status !== "scheduled") {
      try {
        await setAttendance(user.id, user.timezone, appt.id, appt.status, appt.chargeOnMiss);
      } catch (e) {
        if (!(e instanceof ChargeAlreadyPaidError)) throw e;
      }
    }
    await audit("appointment.update", { userId: user.id, entity: "appointment", entityId: appt.id });
  } else {
    if (!d.patientId) return { ok: false, error: "Escolha o paciente" };
    const [p] = await db
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, d.patientId), eq(patients.userId, user.id)))
      .limit(1);
    if (!p) return { ok: false, error: "Paciente não encontrado" };
    const [created] = await db
      .insert(appointments)
      .values({ userId: user.id, patientId: p.id, ...values })
      .returning({ id: appointments.id });
    await audit("appointment.create", { userId: user.id, entity: "appointment", entityId: created.id });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
