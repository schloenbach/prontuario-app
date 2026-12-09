import "server-only";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ctx, decryptString } from "@/lib/crypto";

const { charges, patients } = schema;

export type Month = string; // YYYY-MM

export function monthRange(month: Month) {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { start: `${month}-01`, end: `${next}-01` };
}

export function addMonths(month: Month, n: number): Month {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_LONG = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
export function monthLabel(month: Month, long = false) {
  const [y, m] = month.split("-").map(Number);
  if (!long) return `${MONTHS[m - 1]}/${String(y).slice(2)}`;
  const name = MONTHS_LONG[m - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} de ${y}`;
}

const sumWhere = (cond: ReturnType<typeof sql>) =>
  sql<number>`coalesce(sum(${charges.amountCents}) filter (where ${cond}), 0)::int`;

/** Indicadores do mês. */
export async function monthSummary(userId: string, month: Month, today: string) {
  const { start, end } = monthRange(month);
  const [byService] = await db
    .select({
      billed: sumWhere(sql`${charges.status} <> 'waived'`),
      paid: sumWhere(sql`${charges.status} = 'paid'`),
      pending: sumWhere(sql`${charges.status} = 'pending'`),
      sessions: sql<number>`count(*) filter (where ${charges.status} <> 'waived')::int`,
    })
    .from(charges)
    .where(and(eq(charges.userId, userId), gte(charges.serviceDate, start), lt(charges.serviceDate, end)));

  // Pela data do pagamento (regime de caixa: base do carnê-leão)
  const [received] = await db
    .select({ total: sumWhere(sql`true`) })
    .from(charges)
    .where(
      and(
        eq(charges.userId, userId),
        eq(charges.status, "paid"),
        gte(charges.paidAt, start),
        lt(charges.paidAt, end),
      ),
    );

  const [overdue] = await db
    .select({ total: sumWhere(sql`true`), count: sql<number>`count(*)::int` })
    .from(charges)
    .where(and(eq(charges.userId, userId), eq(charges.status, "pending"), lt(charges.dueDate, today)));

  return { ...byService, receivedInMonth: received.total, overdue: overdue.total, overdueCount: overdue.count };
}

/** Faturamento dos últimos `count` meses (por mês da sessão), separado em pago e a receber. */
export async function monthlySeries(userId: string, lastMonth: Month, count = 6) {
  const first = addMonths(lastMonth, -(count - 1));
  const rows = await db
    .select({
      month: sql<string>`to_char(${charges.serviceDate}, 'YYYY-MM')`,
      paid: sumWhere(sql`${charges.status} = 'paid'`),
      pending: sumWhere(sql`${charges.status} = 'pending'`),
    })
    .from(charges)
    .where(
      and(
        eq(charges.userId, userId),
        gte(charges.serviceDate, monthRange(first).start),
        lt(charges.serviceDate, monthRange(lastMonth).end),
      ),
    )
    .groupBy(sql`1`);
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(first, i);
    const r = rows.find((x) => x.month === month);
    return { month, label: monthLabel(month), paid: r?.paid ?? 0, pending: r?.pending ?? 0 };
  });
}

export type ChargeFilter = "todos" | "pendentes" | "pagos" | "atrasados";

const chargeFields = {
  id: charges.id,
  patientId: charges.patientId,
  patientName: patients.fullName,
  appointmentId: charges.appointmentId,
  description: charges.description,
  amountCents: charges.amountCents,
  serviceDate: charges.serviceDate,
  dueDate: charges.dueDate,
  status: charges.status,
  paidAt: charges.paidAt,
  paymentMethod: charges.paymentMethod,
  receiptIssued: charges.receiptIssued,
};

export async function listCharges(userId: string, month: Month, filter: ChargeFilter, today: string) {
  const { start, end } = monthRange(month);
  const conds = [eq(charges.userId, userId)];
  if (filter === "atrasados") {
    // Atrasados: qualquer mês
    conds.push(eq(charges.status, "pending"), lt(charges.dueDate, today));
  } else {
    conds.push(gte(charges.serviceDate, start), lt(charges.serviceDate, end));
    if (filter === "pendentes") conds.push(eq(charges.status, "pending"));
    if (filter === "pagos") conds.push(eq(charges.status, "paid"));
  }
  return db
    .select(chargeFields)
    .from(charges)
    .innerJoin(patients, eq(patients.id, charges.patientId))
    .where(and(...conds))
    .orderBy(filter === "pagos" ? desc(charges.paidAt) : asc(charges.serviceDate), asc(patients.fullName));
}

/** Últimos lançamentos de um paciente (mais recentes primeiro). */
export async function listPatientCharges(userId: string, patientId: string, limit = 24) {
  return db
    .select(chargeFields)
    .from(charges)
    .innerJoin(patients, eq(patients.id, charges.patientId))
    .where(and(eq(charges.userId, userId), eq(charges.patientId, patientId)))
    .orderBy(desc(charges.serviceDate))
    .limit(limit);
}

/**
 * Relatório do mês: recebimentos pela data do pagamento, com CPF do paciente
 * (necessário para o recibo no Receita Saúde / carnê-leão).
 */
export async function receiptsReport(userId: string, month: Month) {
  const { start, end } = monthRange(month);
  const rows = await db
    .select({
      id: charges.id,
      patientId: patients.id,
      patientName: patients.fullName,
      documentEnc: patients.documentEnc,
      description: charges.description,
      serviceDate: charges.serviceDate,
      paidAt: charges.paidAt,
      paymentMethod: charges.paymentMethod,
      amountCents: charges.amountCents,
      receiptIssued: charges.receiptIssued,
    })
    .from(charges)
    .innerJoin(patients, eq(patients.id, charges.patientId))
    .where(
      and(eq(charges.userId, userId), eq(charges.status, "paid"), gte(charges.paidAt, start), lt(charges.paidAt, end)),
    )
    .orderBy(asc(charges.paidAt), asc(patients.fullName));
  return rows.map(({ documentEnc, ...r }) => ({
    ...r,
    document: documentEnc ? decryptString(documentEnc, ctx.patientDocument(r.patientId)) : null,
  }));
}

export const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão", "Transferência", "Outro"] as const;

export type OpenChargeRow = {
  id: string;
  patientId: string;
  patientName: string;
  description: string;
  serviceDate: string;
  amountCents: number;
};

/** Cobranças em aberto, da mais antiga para a mais nova (ordem do abatimento). */
export async function listOpenCharges(userId: string, patientId?: string): Promise<OpenChargeRow[]> {
  return db
    .select({
      id: charges.id,
      patientId: charges.patientId,
      patientName: patients.fullName,
      description: charges.description,
      serviceDate: charges.serviceDate,
      amountCents: charges.amountCents,
    })
    .from(charges)
    .innerJoin(patients, eq(patients.id, charges.patientId))
    .where(
      and(
        eq(charges.userId, userId),
        eq(charges.status, "pending"),
        patientId ? eq(charges.patientId, patientId) : undefined,
      ),
    )
    .orderBy(asc(charges.serviceDate), asc(charges.createdAt));
}

/** Agrupa as cobranças em aberto por paciente, em ordem alfabética. */
export function groupOpenByPatient(rows: OpenChargeRow[]) {
  const map = new Map<string, { id: string; fullName: string; open: OpenChargeRow[] }>();
  for (const r of rows) {
    const g = map.get(r.patientId) ?? { id: r.patientId, fullName: r.patientName, open: [] };
    g.open.push(r);
    map.set(r.patientId, g);
  }
  return [...map.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR"));
}
