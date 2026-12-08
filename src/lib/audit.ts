import "server-only";
import { db, schema } from "@/db";
import { requestMeta } from "./auth/session";

export type AuditAction =
  | "auth.signup"
  | "auth.login"
  | "auth.login_failed"
  | "auth.locked"
  | "auth.mfa_enabled"
  | "auth.mfa_verified"
  | "auth.mfa_failed"
  | "auth.recovery_code_used"
  | "auth.recovery_codes_generated"
  | "auth.logout"
  | "auth.google_linked"
  | "auth.google_failed"
  | "patient.create"
  | "patient.update"
  | "patient.view"
  | "patient.archive"
  | "patient.export"
  | "record.view"
  | "record.create"
  | "record.amend"
  | "record.transcribe"
  | "appointment.create"
  | "appointment.update"
  | "appointment.attendance"
  | "charge.update"
  | "finance.report";

/** Registra quem fez o quê. Nunca inclua conteúdo clínico em `meta`. */
export async function audit(
  action: AuditAction,
  opts: { userId?: string | null; entity?: string; entityId?: string; meta?: Record<string, unknown> } = {},
) {
  const meta = await requestMeta();
  await db.insert(schema.auditLogs).values({
    action,
    userId: opts.userId ?? null,
    entity: opts.entity,
    entityId: opts.entityId,
    meta: opts.meta,
    ...meta,
  });
}
