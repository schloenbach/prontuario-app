import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigserial,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Dados criptografados pela aplicação (envelope AES-256-GCM). Ver src/lib/crypto.ts */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------------------
// Usuários (profissionais) e sessões
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  /** Registro profissional (CRP), exibido em relatórios/recibos */
  crp: text("crp"),
  /** Fuso usado para gerar a agenda (horários fixos são em hora local) */
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  /** Vazio para contas que entram só pelo Google */
  passwordHash: text("password_hash"),
  /** Identificador estável da conta Google vinculada (declaração "sub") */
  googleSub: text("google_sub"),
  /** Segredo TOTP, criptografado */
  totpSecretEnc: bytea("totp_secret_enc"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  /** Último passo TOTP aceito, para impedir reuso do mesmo código */
  totpLastStep: integer("totp_last_step"),
  /** Hashes (argon2) dos códigos de recuperação ainda não usados */
  recoveryCodeHashes: jsonb("recovery_code_hashes").$type<string[]>().notNull().default([]),
  failedLoginCount: smallint("failed_login_count").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("users_email_uq").on(sql`lower(${t.email})`),
  uniqueIndex("users_google_sub_uq").on(t.googleSub),
]);

export const sessions = pgTable("sessions", {
  /** SHA-256 do token do cookie: o token em si nunca é salvo */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** false até o segundo fator ser validado */
  mfaVerified: boolean("mfa_verified").notNull().default(false),
  /** Tentativas erradas do 2º fator nesta sessão; acima do limite a sessão é encerrada */
  mfaFailedCount: smallint("mfa_failed_count").notNull().default(0),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

// ---------------------------------------------------------------------------
// Pacientes
// ---------------------------------------------------------------------------

export const patientStatus = pgEnum("patient_status", ["active", "paused", "discharged"]);

export const patients = pgTable("patients", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  fullName: text("full_name").notNull(),
  /** CPF (ou outro documento), criptografado */
  documentEnc: bytea("document_enc"),
  /** HMAC do documento normalizado, para detectar duplicidade sem descriptografar */
  documentHmac: text("document_hmac"),
  birthDate: date("birth_date"),
  startDate: date("start_date"),
  /** Dia do mês de vencimento (1-31) */
  paymentDay: smallint("payment_day"),
  /** Valor da sessão em centavos (cobrança por sessão) */
  sessionPriceCents: integer("session_price_cents"),
  /** Duração padrão das sessões */
  sessionDurationMin: smallint("session_duration_min").notNull().default(50),
  /** Atendimento online por padrão, e link fixo da chamada */
  online: boolean("online").notNull().default(false),
  meetingUrl: text("meeting_url"),
  phone: text("phone"),
  email: text("email"),
  /** Contato de emergência e observações administrativas, criptografados */
  notesEnc: bytea("notes_enc"),
  status: patientStatus("status").notNull().default("active"),
  /** Arquivamento lógico: prontuário deve ser mantido por no mínimo 5 anos (CFP 001/2009) */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("patients_user_idx").on(t.userId),
  uniqueIndex("patients_user_document_uq").on(t.userId, t.documentHmac),
]);

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

/**
 * Horário fixo do paciente (ex.: toda terça às 14h). As sessões concretas são
 * geradas em `appointments` aos poucos (até `generatedUntil`), e cada uma pode
 * ser alterada individualmente sem afetar a regra.
 */
export const appointmentSeries = pgTable("appointment_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  /** 1 = semanal, 2 = quinzenal, 4 = mensal (a cada 4 semanas) */
  intervalWeeks: smallint("interval_weeks").notNull().default(1),
  /** Data da primeira sessão; o dia da semana da regra é o desta data */
  startsOn: date("starts_on").notNull(),
  /** Hora local, no fuso do profissional */
  startTime: time("start_time").notNull(),
  durationMin: smallint("duration_min").notNull().default(50),
  /** Limite opcional: data final e/ou quantidade de sessões */
  endsOn: date("ends_on"),
  occurrences: smallint("occurrences"),
  /** Até que data as sessões já foram geradas */
  generatedUntil: date("generated_until"),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("appointment_series_patient_idx").on(t.patientId)]);

export const appointmentStatus = pgEnum("appointment_status", [
  "scheduled",
  "attended",
  "missed",
  "cancelled",
]);

export const appointments = pgTable("appointments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  seriesId: uuid("series_id").references(() => appointmentSeries.id),
  /** Horário original previsto pela regra (evita gerar a mesma sessão duas vezes) */
  originalStartsAt: timestamp("original_starts_at", { withTimezone: true }),
  /** Alterada manualmente: não é sobrescrita quando a regra muda */
  rescheduled: boolean("rescheduled").notNull().default(false),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  durationMin: smallint("duration_min").notNull().default(50),
  status: appointmentStatus("status").notNull().default("scheduled"),
  /** Em caso de falta ou desmarcação: cobrar ou não */
  chargeOnMiss: boolean("charge_on_miss"),
  attendanceMarkedAt: timestamp("attendance_marked_at", { withTimezone: true }),
  priceCents: integer("price_cents"),
  online: boolean("online").notNull().default(false),
  meetingUrl: text("meeting_url"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("appointments_user_starts_idx").on(t.userId, t.startsAt),
  index("appointments_patient_idx").on(t.patientId, t.startsAt),
  uniqueIndex("appointments_series_original_uq").on(t.seriesId, t.originalStartsAt),
]);

// ---------------------------------------------------------------------------
// Financeiro
// ---------------------------------------------------------------------------

export const chargeStatus = pgEnum("charge_status", ["pending", "paid", "waived"]);

export const charges = pgTable("charges", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  /** Lançamento gerado a partir de uma sessão (1:1). Nulo para lançamentos avulsos. */
  appointmentId: uuid("appointment_id").references(() => appointments.id),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  /** Data de competência (data da sessão) */
  serviceDate: date("service_date").notNull(),
  dueDate: date("due_date"),
  status: chargeStatus("status").notNull().default("pending"),
  paidAt: date("paid_at"),
  paymentMethod: text("payment_method"),
  /** Recibo emitido no Receita Saúde */
  receiptIssued: boolean("receipt_issued").notNull().default(false),
  /** Pagamento parcial: a cobrança da qual este valor foi abatido */
  partialOf: uuid("partial_of").references((): AnyPgColumn => charges.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("charges_user_service_idx").on(t.userId, t.serviceDate),
  uniqueIndex("charges_appointment_uq").on(t.appointmentId),
]);

// ---------------------------------------------------------------------------
// Prontuário (append-only: correções são novas entradas, nunca edição)
// ---------------------------------------------------------------------------

/** Origem do texto: digitado ou transcrito de áudio */
export const recordEntryKind = pgEnum("record_entry_kind", ["typed", "transcribed"]);

export const recordEntries = pgTable("record_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  appointmentId: uuid("appointment_id").references(() => appointments.id),
  kind: recordEntryKind("kind").notNull(),
  /** Data a que o registro se refere (normalmente a data da sessão) */
  entryDate: date("entry_date").notNull(),
  /** Texto da evolução, criptografado. O áudio só é usado para transcrição e não é guardado. */
  contentEnc: bytea("content_enc").notNull(),
  /** Entrada que esta corrige, se houver */
  amendsId: uuid("amends_id"),
  createdAt: createdAt(),
}, (t) => [index("record_entries_patient_idx").on(t.patientId, t.entryDate)]);

// ---------------------------------------------------------------------------
// Auditoria
// ---------------------------------------------------------------------------

export const auditLogs = pgTable("audit_logs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id"),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  meta: jsonb("meta"),
  createdAt: createdAt(),
}, (t) => [index("audit_logs_user_idx").on(t.userId, t.createdAt)]);
