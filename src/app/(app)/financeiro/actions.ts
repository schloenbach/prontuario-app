"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { PAYMENT_METHODS } from "@/lib/data/finance";
import { formatDate, formatMoney, parseMoney } from "@/lib/format";
import { allocatePayment } from "@/lib/payments";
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
  if (c.partialOf) {
    // Pagamento parcial: o valor volta para a sessão de onde foi abatido
    const origin = await ownedCharge(user.id, c.partialOf);
    if (origin && origin.status !== "pending")
      return { ok: false, error: "Desfaça antes o pagamento do restante desta sessão" };
    await db.transaction(async (tx) => {
      if (origin)
        await tx
          .update(charges)
          .set({ amountCents: origin.amountCents + c.amountCents })
          .where(eq(charges.id, origin.id));
      await tx.delete(charges).where(eq(charges.id, c.id));
    });
    return done(user.id, c.id, "partial_undone");
  }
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
  const [partial] = await db.select({ id: charges.id }).from(charges).where(eq(charges.partialOf, c.id)).limit(1);
  if (partial) return { ok: false, error: "Desfaça antes o pagamento parcial deste lançamento" };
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

const batchSchema = z.object({
  patientId: z.string().uuid("Escolha o paciente"),
  amount: z.string(),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
  method: z.enum(PAYMENT_METHODS),
});

export type PaymentResult =
  | { ok: true; settled: number; partialCents: number }
  | { ok: false; error: string };

/**
 * Registra um pagamento do paciente (ex.: o mês inteiro) e dá baixa nas sessões em
 * aberto, da mais antiga para a mais nova. Uma sobra que não cobre a sessão seguinte
 * vira um pagamento parcial dela: o restante continua a receber.
 */
export async function registerPayment(formData: FormData): Promise<PaymentResult> {
  const user = await requireUser();
  const parsed = batchSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const amountCents = parseMoney(parsed.data.amount);
  if (!amountCents) return { ok: false, error: "Valor inválido" };
  const { patientId, paidAt, method } = parsed.data;

  const result = await db.transaction(async (tx) => {
    const open = await tx
      .select()
      .from(charges)
      .where(and(eq(charges.userId, user.id), eq(charges.patientId, patientId), eq(charges.status, "pending")))
      .orderBy(asc(charges.serviceDate), asc(charges.createdAt))
      .for("update");
    if (!open.length) return { ok: false as const, error: "Nenhuma sessão em aberto para este paciente" };
    const total = open.reduce((s, c) => s + c.amountCents, 0);
    const alloc = allocatePayment(open, amountCents);
    if (alloc.excessCents > 0)
      return { ok: false as const, error: `O valor passa do total em aberto (${formatMoney(total)})` };

    if (alloc.full.length)
      await tx
        .update(charges)
        .set({ status: "paid", paidAt, paymentMethod: method })
        .where(and(eq(charges.userId, user.id), inArray(charges.id, alloc.full)));

    if (alloc.partial) {
      const c = open.find((o) => o.id === alloc.partial!.id)!;
      await tx.update(charges).set({ amountCents: alloc.partial.remainingCents }).where(eq(charges.id, c.id));
      await tx.insert(charges).values({
        userId: user.id,
        patientId,
        description: `Pagamento parcial · ${c.description} ${formatDate(c.serviceDate)}`,
        amountCents: alloc.partial.paidCents,
        serviceDate: c.serviceDate,
        dueDate: c.dueDate,
        status: "paid",
        paidAt,
        paymentMethod: method,
        partialOf: c.id,
      });
    }
    return { ok: true as const, settled: alloc.full.length, partialCents: alloc.partial?.paidCents ?? 0 };
  });

  if (!result.ok) return result;
  await audit("charge.update", {
    userId: user.id,
    entity: "patient",
    entityId: patientId,
    meta: { change: "payment", settled: result.settled, partial: result.partialCents > 0 },
  });
  revalidatePath("/", "layout");
  return result;
}
