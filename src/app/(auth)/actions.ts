"use server";

import { timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { requirePendingSession, requireUser } from "@/lib/auth/dal";
import { getDummyHash, hashPassword, PASSWORD_MIN_LENGTH, verifyPassword } from "@/lib/auth/password";
import { GOOGLE_SIGNUP_CONTEXT, GOOGLE_SIGNUP_COOKIE, type GoogleIdentity } from "@/lib/auth/google";
import { beginSession } from "@/lib/auth/login";
import { destroySession, getSession, upgradeSessionAfterMfa } from "@/lib/auth/session";
import {
  generateRecoveryCodes,
  hashRecoveryCodes,
  matchRecoveryCode,
  verifyTotp,
} from "@/lib/auth/totp";
import { ctx, decryptString } from "@/lib/crypto";
import { cookies } from "next/headers";

const { users, sessions } = schema;

const MAX_LOGIN_FAILURES = 5;
const LOCK_MINUTES = 15;
const MAX_MFA_FAILURES = 5;

export type FormState =
  | {
      error?: string;
      fieldErrors?: Record<string, string[] | undefined>;
      /** Valores enviados (nunca senhas), para repreencher o formulário após erro */
      values?: Record<string, string>;
    }
  | undefined;

function keepValues(formData: FormData, fields: string[]) {
  return Object.fromEntries(fields.map((f) => [f, String(formData.get(f) ?? "")]));
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// ---------------------------------------------------------------------------
// Cadastro
// ---------------------------------------------------------------------------

const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Informe seu nome"),
    email: z.email("E-mail inválido").trim().toLowerCase(),
    crp: z.string().trim().max(30).optional(),
    password: z.string().min(PASSWORD_MIN_LENGTH, `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres`).max(200),
    confirm: z.string(),
    invite: z.string().trim(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "As senhas não conferem" });

export async function signup(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = keepValues(formData, ["name", "email", "crp", "invite"]);
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const { name, email, crp, password, invite } = parsed.data;

  const expected = process.env.SIGNUP_INVITE_CODE;
  if (!expected || !safeEqual(invite, expected)) {
    return { fieldErrors: { invite: ["Código de convite inválido"] }, values };
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.email})`, email))
    .limit(1);
  if (existing) return { fieldErrors: { email: ["Já existe uma conta com este e-mail"] }, values };

  const [user] = await db
    .insert(users)
    .values({ name, email, crp: crp || null, passwordHash: await hashPassword(password) })
    .returning({ id: users.id });

  await audit("auth.signup", { userId: user.id });
  redirect(await beginSession({ id: user.id, totpEnabled: false }, "password"));
}

// ---------------------------------------------------------------------------
// Cadastro pelo Google (depois de voltar do Google sem conta existente)
// ---------------------------------------------------------------------------

/** Lê a identidade Google guardada (criptografada) no cookie temporário do cadastro. */
export async function readPendingGoogleSignup(): Promise<GoogleIdentity | null> {
  const raw = (await cookies()).get(GOOGLE_SIGNUP_COOKIE)?.value;
  if (!raw) return null;
  try {
    const data = JSON.parse(decryptString(Buffer.from(raw, "base64url"), GOOGLE_SIGNUP_CONTEXT)) as GoogleIdentity & { exp: number };
    if (data.exp < Date.now()) return null;
    return { sub: data.sub, email: data.email, name: data.name };
  } catch {
    return null; // cookie adulterado, expirado ou de outra chave
  }
}

const googleSignupSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome"),
  crp: z.string().trim().max(30).optional(),
  invite: z.string().trim(),
});

export async function signupWithGoogle(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = keepValues(formData, ["name", "crp", "invite"]);
  const identity = await readPendingGoogleSignup();
  if (!identity) return { error: "O tempo para concluir o cadastro acabou. Entre com o Google de novo." };

  const parsed = googleSignupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const { name, crp, invite } = parsed.data;

  const expected = process.env.SIGNUP_INVITE_CODE;
  if (!expected || !safeEqual(invite, expected)) {
    return { fieldErrors: { invite: ["Código de convite inválido"] }, values };
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.email})`, identity.email))
    .limit(1);
  if (existing) return { error: "Já existe uma conta com este e-mail. Volte e entre com o Google." };

  const [user] = await db
    .insert(users)
    .values({ name, email: identity.email, crp: crp || null, googleSub: identity.sub })
    .returning({ id: users.id });

  (await cookies()).delete(GOOGLE_SIGNUP_COOKIE);
  await audit("auth.signup", { userId: user.id, meta: { via: "google" } });
  redirect(await beginSession({ id: user.id, totpEnabled: false }, "google"));
}

// ---------------------------------------------------------------------------
// Login (1º fator)
// ---------------------------------------------------------------------------

const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().min(1).max(200),
});

const GENERIC_LOGIN_ERROR = "E-mail ou senha incorretos";

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = keepValues(formData, ["email"]);
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: GENERIC_LOGIN_ERROR, values };
  const { email, password } = parsed.data;

  const [user] = await db.select().from(users).where(eq(sql`lower(${users.email})`, email)).limit(1);

  if (!user) {
    await verifyPassword(await getDummyHash(), password); // tempo de resposta constante
    await audit("auth.login_failed", { meta: { reason: "unknown_email" } });
    return { error: GENERIC_LOGIN_ERROR, values };
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { error: "Muitas tentativas. Tente novamente em alguns minutos.", values };
  }

  if (!user.passwordHash) {
    // Conta criada pelo Google: não tem senha
    await verifyPassword(await getDummyHash(), password);
    await audit("auth.login_failed", { userId: user.id, meta: { reason: "no_password" } });
    return { error: "Esta conta entra pelo Google. Use o botão “Entrar com Google”.", values };
  }

  if (!(await verifyPassword(user.passwordHash, password))) {
    const failures = user.failedLoginCount + 1;
    const lock = failures >= MAX_LOGIN_FAILURES;
    await db
      .update(users)
      .set({
        failedLoginCount: lock ? 0 : failures,
        lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : user.lockedUntil,
      })
      .where(eq(users.id, user.id));
    await audit(lock ? "auth.locked" : "auth.login_failed", { userId: user.id });
    return { error: lock ? "Muitas tentativas. Conta bloqueada por 15 minutos." : GENERIC_LOGIN_ERROR, values };
  }

  await db.update(users).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, user.id));
  redirect(await beginSession(user, "password"));
}

// ---------------------------------------------------------------------------
// Login (2º fator)
// ---------------------------------------------------------------------------

async function registerMfaFailure(sessionId: string, failedCount: number, userId: string) {
  await audit("auth.mfa_failed", { userId });
  if (failedCount + 1 >= MAX_MFA_FAILURES) {
    await destroySession();
    redirect("/entrar?motivo=tentativas");
  }
  await db.update(sessions).set({ mfaFailedCount: failedCount + 1 }).where(eq(sessions.id, sessionId));
}

export async function verifyMfa(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, user } = await requirePendingSession();
  if (!user.totpEnabled || !user.totpSecretEnc) redirect("/seguranca/configurar-2fa");
  if (session.mfaVerified) redirect("/painel");

  const code = String(formData.get("code") ?? "");
  const useRecovery = formData.get("mode") === "recovery";

  if (useRecovery) {
    const idx = await matchRecoveryCode(user.recoveryCodeHashes, code);
    if (idx < 0) {
      await registerMfaFailure(session.id, session.mfaFailedCount, user.id);
      return { error: "Código de recuperação inválido" };
    }
    const remaining = user.recoveryCodeHashes.filter((_, i) => i !== idx);
    await db.update(users).set({ recoveryCodeHashes: remaining }).where(eq(users.id, user.id));
    await audit("auth.recovery_code_used", { userId: user.id, meta: { remaining: remaining.length } });
  } else {
    const secret = decryptString(user.totpSecretEnc, ctx.totpSecret(user.id));
    const step = await verifyTotp(secret, code, user.totpLastStep);
    if (step == null) {
      await registerMfaFailure(session.id, session.mfaFailedCount, user.id);
      return { error: "Código inválido ou expirado" };
    }
    await db.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id));
  }

  await upgradeSessionAfterMfa(session.id, user.id);
  await audit("auth.login", { userId: user.id, meta: { via: useRecovery ? "recovery" : "totp" } });
  redirect("/painel");
}

// ---------------------------------------------------------------------------
// Ativação do 2FA
// ---------------------------------------------------------------------------

export async function enableMfa(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, user } = await requirePendingSession();
  if (user.totpEnabled) redirect(session.mfaVerified ? "/painel" : "/entrar/verificacao");
  if (!user.totpSecretEnc) return { error: "Recarregue a página e tente novamente" };

  const secret = decryptString(user.totpSecretEnc, ctx.totpSecret(user.id));
  const step = await verifyTotp(secret, String(formData.get("code") ?? ""), null);
  if (step == null) return { error: "Código inválido. Confira se o horário do celular está correto." };

  await db
    .update(users)
    .set({ totpEnabled: true, totpLastStep: step, recoveryCodeHashes: [] })
    .where(eq(users.id, user.id));

  await upgradeSessionAfterMfa(session.id, user.id);
  await audit("auth.mfa_enabled", { userId: user.id });
  redirect("/seguranca/codigos-recuperacao");
}

/** Gera (ou substitui) os códigos de recuperação. Exibidos uma única vez. */
export async function regenerateRecoveryCodes(): Promise<{ recoveryCodes: string[] }> {
  const user = await requireUser();
  const recoveryCodes = generateRecoveryCodes();
  await db
    .update(users)
    .set({ recoveryCodeHashes: await hashRecoveryCodes(recoveryCodes) })
    .where(eq(users.id, user.id));
  await audit("auth.recovery_codes_generated", { userId: user.id });
  return { recoveryCodes };
}

// ---------------------------------------------------------------------------
// Sair
// ---------------------------------------------------------------------------

export async function logout() {
  const s = await getSession();
  await destroySession();
  if (s) await audit("auth.logout", { userId: s.userId });
  redirect("/entrar");
}
