"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { PAYMENT_METHODS } from "@/lib/data/finance";
import { parseMoney } from "@/lib/format";
import { dueDateFor } from "@/lib/schedule";

const { charges, patients } = schema;

export type ActionResult = { ok: true } | { ok: false; error: string };

async function ownedCharge(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [c] = await db
    .select()
    .from(charges)
    .where(and(eq(charges.id, id), eq(charges.userId, userId)))
    .limit(1);
  return c ?? null;
}

async function done(userId: string, chargeId: string, change: string): Promise<ActionResult> {
  await audit("charge.update", { userId, entity: "charge", entityId: chargeId, meta: { change } });
  revalidatePath("/", "layout");
  return { ok: true };
}

const paySchema = z.object({
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
  method: z.enum(PAYMENT_METHODS),
});

export async function markPaid(chargeId: string, paidAt: string, method: string): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = paySchema.safeParse({ paidAt, method });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const c = await ownedCharge(user.id, chargeId);
  if (!c) return { ok: false, error: "Lançamento não encontrado" };
  await db
    .update(charges)
    .set({ status: "paid", paidAt: parsed.data.paidAt, paymentMethod: parsed.data.method })
    .where(eq(charges.id, c.id));
  return done(user.id, c.id, "paid");
}

/** Volta para "a receber" (desfaz pagamento ou isenção). */
export async function markPending(chargeId: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = await ownedCharge(user.id, chargeId);
  if (!c) return { ok: false, error: "Lançamento não encontrado" };
  await db
    .update(charges)
    .set({ status: "pending", paidAt: null, paymentMethod: null, receiptIssued: false })
    .where(eq(charges.id, c.id));
  return done(user.id, c.id, "pending");
}

export async function waiveCharge(chargeId: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = await ownedCharge(user.id, chargeId);
  if (!c) return { ok: false, error: "Lançamento não encontrado" };
  if (c.status === "paid") return { ok: false, error: "Desfaça o pagamento antes de isentar" };
  await db.update(charges).set({ status: "waived" }).where(eq(charges.id, c.id));
  return done(user.id, c.id, "waived");
}

export async function setReceiptIssued(chargeId: string, issued: boolean): Promise<ActionResult> {
  const user = await requireUser();
  const c = await ownedCharge(user.id, chargeId);
  if (!c) return { ok: false, error: "Lançamento não encontrado" };
  await db.update(charges).set({ receiptIssued: issued }).where(eq(charges.id, c.id));
  return done(user.id, c.id, issued ? "receipt_issued" : "receipt_unissued");
}

/** Remove um lançamento avulso. Lançamentos de sessão são controlados pela presença na agenda. */
export async function deleteManualCharge(chargeId: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = await ownedCharge(user.id, chargeId);
  if (!c) return { ok: false, error: "Lançamento não encontrado" };
  if (c.appointmentId) return { ok: false, error: "Lançamentos de sessão são alterados pela agenda" };
  if (c.status === "paid") return { ok: false, error: "Desfaça o pagamento antes de excluir" };
  await db.delete(charges).where(eq(charges.id, c.id));
  return done(user.id, c.id, "deleted");
}

const manualSchema = z.object({
  patientId: z.string().uuid("Escolha o paciente"),
  description: z.string().trim().min(2, "Descreva o lançamento").max(120),
  amount: z.string(),
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
});

/** Lançamento avulso (ex.: relatório, avaliação, sessão extra fora da agenda). */
export async function createManualCharge(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = manualSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const amountCents = parseMoney(parsed.data.amount);
  if (!amountCents) return { ok: false, error: "Valor inválido" };
  const [p] = await db
    .select({ id: patients.id, paymentDay: patients.paymentDay })
    .from(patients)
    .where(and(eq(patients.id, parsed.data.patientId), eq(patients.userId, user.id)))
    .limit(1);
  if (!p) return { ok: false, error: "Paciente não encontrado" };
  const [c] = await db
    .insert(charges)
    .values({
      userId: user.id,
      patientId: p.id,
      description: parsed.data.description,
      amountCents,
      serviceDate: parsed.data.serviceDate,
      dueDate: dueDateFor(parsed.data.serviceDate, p.paymentDay),
    })
    .returning({ id: charges.id });
  return done(user.id, c.id, "created");
}
