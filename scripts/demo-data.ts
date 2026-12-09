/**
 * Dados de demonstração para testar a interface com volume (pacientes, agenda,
 * presenças, cobranças, pagamentos e evoluções). Tudo é fictício.
 *
 * Os pacientes criados têm e-mail em "@exemplo.invalid": é por ele que o
 * script os reconhece para remover depois. Nada fora disso é alterado.
 *
 * Uso (dentro do container do app, que já tem as chaves e o banco):
 *   node demo/demo-data.mjs criar   <e-mail do profissional>
 *   node demo/demo-data.mjs remover <e-mail do profissional>
 */
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../src/db/schema";
import { blindIndex, ctx, encryptString } from "../src/lib/crypto";
import { addDays, dueDateFor, localToInstant, occurrenceDates, todayIn, type DateStr } from "../src/lib/schedule";

const { users, patients, appointmentSeries, appointments, charges, recordEntries } = schema;
const MARK = "@exemplo.invalid";

const [mode, email] = process.argv.slice(2);
if (!["criar", "remover"].includes(mode) || !email?.includes("@")) {
  console.error("uso: node demo/demo-data.mjs criar|remover <e-mail>");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const db = drizzle(pool, { schema });
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Aleatório reprodutível
let seed = 20261209;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];

function cpf() {
  const d = Array.from({ length: 9 }, () => Math.floor(rand() * 10));
  for (const n of [9, 10]) {
    const s = d.reduce((acc, v, i) => acc + v * (n + 1 - i), 0);
    d.push(((s * 10) % 11) % 10);
  }
  return d.join("");
}

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]+/g, ".");

type Profile = {
  name: string;
  weekday: number; // 1 = segunda
  time: string;
  interval: 1 | 2;
  price: number;
  online: boolean;
  monthsAgo: number;
  /** comportamento de pagamento */
  pays: "em_dia" | "atrasa" | "deve";
  status?: "paused" | "discharged";
};

const PROFILES: Profile[] = [
  { name: "Ana Beatriz Moura", weekday: 1, time: "08:00", interval: 1, price: 200, online: false, monthsAgo: 7, pays: "em_dia" },
  { name: "Bruno Carvalho", weekday: 1, time: "09:00", interval: 1, price: 200, online: true, monthsAgo: 5, pays: "atrasa" },
  { name: "Camila Ferreira Lopes", weekday: 1, time: "14:00", interval: 2, price: 180, online: false, monthsAgo: 4, pays: "em_dia" },
  { name: "Daniel Rocha", weekday: 1, time: "18:00", interval: 1, price: 220, online: true, monthsAgo: 3, pays: "deve" },
  { name: "Eduarda Nogueira", weekday: 2, time: "08:00", interval: 1, price: 200, online: false, monthsAgo: 6, pays: "em_dia" },
  { name: "Felipe Andrade Santos", weekday: 2, time: "10:00", interval: 1, price: 150, online: false, monthsAgo: 2, pays: "em_dia" },
  { name: "Gabriela Pires", weekday: 2, time: "15:00", interval: 2, price: 200, online: true, monthsAgo: 5, pays: "atrasa" },
  { name: "Heitor Barbosa", weekday: 2, time: "19:00", interval: 1, price: 250, online: true, monthsAgo: 8, pays: "em_dia" },
  { name: "Isabela Martins", weekday: 3, time: "09:00", interval: 1, price: 200, online: false, monthsAgo: 4, pays: "em_dia" },
  { name: "João Pedro Almeida", weekday: 3, time: "11:00", interval: 1, price: 180, online: false, monthsAgo: 3, pays: "deve" },
  { name: "Larissa Teixeira", weekday: 3, time: "17:00", interval: 1, price: 200, online: true, monthsAgo: 6, pays: "em_dia" },
  { name: "Marcelo Vieira", weekday: 4, time: "08:00", interval: 2, price: 200, online: false, monthsAgo: 5, pays: "em_dia" },
  { name: "Natália Ribeiro Costa", weekday: 4, time: "13:00", interval: 1, price: 220, online: false, monthsAgo: 2, pays: "atrasa" },
  { name: "Otávio Mendes", weekday: 4, time: "16:00", interval: 1, price: 200, online: true, monthsAgo: 7, pays: "em_dia" },
  { name: "Paula Cristina Dias", weekday: 4, time: "18:30", interval: 1, price: 200, online: false, monthsAgo: 4, pays: "em_dia" },
  { name: "Rafael Gomes", weekday: 5, time: "09:00", interval: 1, price: 170, online: false, monthsAgo: 3, pays: "em_dia" },
  { name: "Sofia Azevedo", weekday: 5, time: "14:00", interval: 1, price: 200, online: true, monthsAgo: 5, pays: "deve" },
  { name: "Thiago Moreira", weekday: 5, time: "16:00", interval: 2, price: 200, online: false, monthsAgo: 6, pays: "em_dia" },
  { name: "Vitória Campos", weekday: 2, time: "13:00", interval: 1, price: 200, online: false, monthsAgo: 6, pays: "em_dia", status: "paused" },
  { name: "Lucas Cardoso", weekday: 3, time: "14:00", interval: 1, price: 180, online: false, monthsAgo: 8, pays: "em_dia", status: "discharged" },
];

const NOTES = [
  "Paciente chega pontual, relata semana mais tranquila no trabalho. Retomamos o tema da organização da rotina e combinamos registrar horários de sono até o próximo encontro.",
  "Sessão centrada na relação com a família. Traz lembranças da infância e percebe repetição de padrões nas discussões atuais. Bom vínculo terapêutico.",
  "Relata aumento de ansiedade antes de apresentações. Trabalhamos técnicas de respiração e identificação de pensamentos automáticos. Tarefa: diário de pensamentos.",
  "Revisão do diário da semana. Nota que os episódios de irritação acontecem em dias de pouco descanso. Discutimos estratégias de pausa.",
  "Paciente mais introspectivo hoje. Fala sobre o término recente e a sensação de recomeço. Acolhimento e validação das emoções.",
  "Sessão de retomada após feriado. Atualiza mudanças no emprego e na rotina; demonstra maior autonomia nas decisões.",
  "Traz conflito com colega de trabalho. Ensaio de comunicação assertiva com role-play. Paciente sai motivado a conversar durante a semana.",
  "Comenta melhora no sono e na alimentação. Reforçamos os ganhos e combinamos manter as atividades físicas três vezes por semana.",
];

async function create(tx: Tx, userId: string, tz: string) {
  const today = todayIn(tz);
  const until = addDays(today, 56);
  const counts = { patients: 0, appointments: 0, charges: 0, records: 0 };

  for (const [i, p] of PROFILES.entries()) {
    const doc = cpf();
    const startsOn = (() => {
      // primeira ocorrência do dia da semana a partir de N meses atrás
      let d = addDays(today, -Math.round(p.monthsAgo * 30.4));
      while (new Date(`${d}T12:00:00Z`).getUTCDay() !== p.weekday) d = addDays(d, 1);
      return d;
    })();
    const endsOn = p.status ? addDays(today, -21 - i) : null;
    const birthYear = 1975 + Math.floor(rand() * 30);

    const [pat] = await tx
      .insert(patients)
      .values({
        userId,
        fullName: p.name,
        birthDate: `${birthYear}-${String(1 + Math.floor(rand() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`,
        startDate: startsOn,
        paymentDay: pick([5, 10, null, 10, 5]),
        sessionPriceCents: p.price * 100,
        online: p.online,
        meetingUrl: p.online ? `https://meet.google.com/demo-${i}` : null,
        phone: `(11) 9${String(8000 + i * 37).padStart(4, "0")}-${String(1000 + i * 211).slice(0, 4)}`,
        email: `${slug(p.name)}${MARK}`,
        status: p.status ?? "active",
      })
      .returning({ id: patients.id, paymentDay: patients.paymentDay });
    await tx
      .update(patients)
      .set({ documentEnc: encryptString(doc, ctx.patientDocument(pat.id)), documentHmac: blindIndex(doc, "cpf") })
      .where(eq(patients.id, pat.id));
    counts.patients++;

    const [series] = await tx
      .insert(appointmentSeries)
      .values({
        userId,
        patientId: pat.id,
        intervalWeeks: p.interval,
        startsOn,
        startTime: p.time,
        endsOn,
        generatedUntil: endsOn ?? until,
        endedAt: endsOn ? new Date() : null,
      })
      .returning({ id: appointmentSeries.id });

    const dates = occurrenceDates({ intervalWeeks: p.interval, startsOn, endsOn, occurrences: null }, null, endsOn ?? until);
    for (const d of dates) {
      const startsAt = localToInstant(d, p.time, tz);
      const past = d < today;
      const recent = past && d >= addDays(today, -6);
      // Passadas: maioria realizada; algumas faltas; as da última semana às vezes ficam por confirmar
      let status: "scheduled" | "attended" | "missed" | "cancelled" = "scheduled";
      let chargeOnMiss: boolean | null = null;
      if (past && !(recent && rand() < 0.5)) {
        const r = rand();
        status = r < 0.86 ? "attended" : r < 0.94 ? "missed" : "cancelled";
        if (status !== "attended") chargeOnMiss = rand() < 0.5;
      }
      const [appt] = await tx
        .insert(appointments)
        .values({
          userId,
          patientId: pat.id,
          seriesId: series.id,
          originalStartsAt: startsAt,
          startsAt,
          status,
          chargeOnMiss,
          attendanceMarkedAt: status === "scheduled" ? null : startsAt,
          priceCents: p.price * 100,
          online: p.online,
          meetingUrl: p.online ? `https://meet.google.com/demo-${i}` : null,
        })
        .returning({ id: appointments.id });
      counts.appointments++;

      const charged = status === "attended" || chargeOnMiss === true;
      if (charged) {
        // Pago no começo do mês seguinte, conforme o perfil
        const nextMonth = addDays(`${d.slice(0, 7)}-01`, 32).slice(0, 7);
        const payDay = `${nextMonth}-${String(3 + Math.floor(rand() * 8)).padStart(2, "0")}` as DateStr;
        const ageDays = (Date.parse(today) - Date.parse(d)) / 86400000;
        const paid =
          payDay <= today &&
          (p.pays === "em_dia" ? true : p.pays === "atrasa" ? ageDays > 60 : ageDays > 100);
        await tx.insert(charges).values({
          userId,
          patientId: pat.id,
          appointmentId: appt.id,
          description: status === "attended" ? "Sessão" : status === "missed" ? "Falta" : "Desmarcação",
          amountCents: p.price * 100,
          serviceDate: d,
          dueDate: dueDateFor(d, pat.paymentDay),
          status: paid ? "paid" : "pending",
          paidAt: paid ? payDay : null,
          paymentMethod: paid ? pick(["Pix", "Pix", "Pix", "Transferência", "Dinheiro"]) : null,
          receiptIssued: paid && rand() < 0.7,
        });
        counts.charges++;
      }

    }
  }
  return counts;
}

/** Evoluções: o contexto de cifra usa o id da entrada, então o id é gerado antes do INSERT. */
async function createRecords(tx: Tx, userId: string) {
  const rows = await tx
    .select({ id: appointments.id, patientId: appointments.patientId, startsAt: appointments.startsAt })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(eq(appointments.userId, userId), eq(appointments.status, "attended"), like(patients.email, `%${MARK}`)));
  let n = 0;
  for (const a of rows) {
    if (rand() > 0.8) continue;
    const id = crypto.randomUUID();
    await tx.insert(recordEntries).values({
      id,
      userId,
      patientId: a.patientId,
      appointmentId: a.id,
      kind: rand() < 0.4 ? "transcribed" : "typed",
      entryDate: a.startsAt.toISOString().slice(0, 10),
      contentEnc: encryptString(pick(NOTES), ctx.recordContent(a.patientId, id)),
      createdAt: a.startsAt,
    });
    n++;
  }
  return n;
}

async function remove(tx: Tx, userId: string) {
  const ids = (
    await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.userId, userId), like(patients.email, `%${MARK}`)))
  ).map((r) => r.id);
  if (!ids.length) return 0;
  // O prontuário é somente acréscimo; a trava é suspensa só nesta transação e só para os pacientes de demonstração
  await tx.execute(sql`ALTER TABLE record_entries DISABLE TRIGGER record_entries_append_only`);
  await tx.delete(recordEntries).where(inArray(recordEntries.patientId, ids));
  await tx.execute(sql`ALTER TABLE record_entries ENABLE TRIGGER record_entries_append_only`);
  await tx.update(charges).set({ partialOf: null }).where(inArray(charges.patientId, ids));
  await tx.delete(charges).where(inArray(charges.patientId, ids));
  await tx.delete(appointments).where(inArray(appointments.patientId, ids));
  await tx.delete(appointmentSeries).where(inArray(appointmentSeries.patientId, ids));
  await tx.delete(patients).where(inArray(patients.id, ids));
  return ids.length;
}

const [user] = await db
  .select({ id: users.id, timezone: users.timezone })
  .from(users)
  .where(sql`lower(${users.email}) = lower(${email})`)
  .limit(1);
if (!user) {
  console.error("usuário não encontrado");
  process.exit(1);
}

if (mode === "remover") {
  const n = await db.transaction((tx) => remove(tx, user.id));
  console.log(`removidos ${n} pacientes de demonstração e tudo ligado a eles`);
} else {
  const [existing] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(patients)
    .where(and(eq(patients.userId, user.id), like(patients.email, `%${MARK}`)));
  if (existing.n > 0) {
    console.error(`já existem ${existing.n} pacientes de demonstração; rode "remover" antes`);
    process.exit(1);
  }
  const counts = await db.transaction(async (tx) => {
    const c = await create(tx, user.id, user.timezone);
    c.records = await createRecords(tx, user.id);
    return c;
  });
  console.log(
    `criados: ${counts.patients} pacientes, ${counts.appointments} sessões, ${counts.charges} cobranças, ${counts.records} evoluções`,
  );
}
await pool.end();
