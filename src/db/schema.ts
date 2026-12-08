import { sql } from "drizzle-orm";
import {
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
  passwordHash: text("password_hash").notNull(),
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
}, (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)]);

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
  /** Valor padrão da sessão em centavos */
  sessionPriceCents: integer("session_price_cents"),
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

export const recurrenceFrequency = pgEnum("recurrence_frequency", ["weekly", "biweekly", "monthly"]);

/** Regra de recorrência. As sessões individuais são geradas em `appointments`. */
export const appointmentSeries = pgTable("appointment_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  frequency: recurrenceFrequency("frequency").notNull(),
  /** Primeira sessão (data + hora local) */
  firstStartsAt: timestamp("first_starts_at", { withTimezone: true }).notNull(),
  durationMin: smallint("duration_min").notNull().default(50),
  /** Quantidade total de sessões, ou nulo se usar `endsOn` */
  occurrences: smallint("occurrences"),
  endsOn: date("ends_on"),
  priceCents: integer("price_cents"),
  online: boolean("online").notNull().default(false),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  createdAt: createdAt(),
});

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
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  durationMin: smallint("duration_min").notNull().default(50),
  status: appointmentStatus("status").notNull().default("scheduled"),
  /** Em caso de falta: cobrar ou não */
  chargeOnMiss: boolean("charge_on_miss"),
  priceCents: integer("price_cents"),
  online: boolean("online").notNull().default(false),
  meetingUrl: text("meeting_url"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("appointments_user_starts_idx").on(t.userId, t.startsAt),
  index("appointments_patient_idx").on(t.patientId),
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
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("charges_user_service_idx").on(t.userId, t.serviceDate),
  uniqueIndex("charges_appointment_uq").on(t.appointmentId),
]);

// ---------------------------------------------------------------------------
// Prontuário (append-only: correções são novas entradas, nunca edição)
// ---------------------------------------------------------------------------

export const recordEntryKind = pgEnum("record_entry_kind", ["text", "audio"]);

export const recordEntries = pgTable("record_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  appointmentId: uuid("appointment_id").references(() => appointments.id),
  kind: recordEntryKind("kind").notNull(),
  /** Data a que o registro se refere (normalmente a data da sessão) */
  entryDate: date("entry_date").notNull(),
  /** Texto (ou transcrição/nota do áudio), criptografado */
  contentEnc: bytea("content_enc"),
  /** Chave do objeto de áudio (já criptografado) no storage */
  audioKey: text("audio_key"),
  audioMime: text("audio_mime"),
  audioDurationSec: integer("audio_duration_sec"),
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
