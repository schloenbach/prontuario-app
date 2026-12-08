import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { db, schema } from "@/db";

const { sessions } = schema;

const isProd = process.env.NODE_ENV === "production";
// Prefixo __Host- exige HTTPS, path=/ e impede que subdomínios sobrescrevam o cookie
export const SESSION_COOKIE = isProd ? "__Host-session" : "session";

/** Sessão completa expira em 12h; sem uso por 2h, expira antes. */
const ABSOLUTE_TTL_MS = 12 * 60 * 60 * 1000;
const IDLE_TTL_MS = 2 * 60 * 60 * 1000;
/** Sessão parcial (senha ok, aguardando 2º fator) dura 10 min. */
const PENDING_MFA_TTL_MS = 10 * 60 * 1000;

const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

export async function requestMeta() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent")?.slice(0, 300) || null,
  };
}

async function setCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function createSession(userId: string, mfaVerified: boolean) {
  await io();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (mfaVerified ? ABSOLUTE_TTL_MS : PENDING_MFA_TTL_MS));
  const meta = await requestMeta();
  await db.insert(sessions).values({ id: hashToken(token), userId, mfaVerified, expiresAt, ...meta });
  await setCookie(token, expiresAt);
}

/** Após o 2º fator: descarta a sessão parcial e emite um token novo (evita session fixation). */
export async function upgradeSessionAfterMfa(currentSessionId: string, userId: string) {
  await db.delete(sessions).where(eq(sessions.id, currentSessionId));
  await createSession(userId, true);
}

export type SessionRow = typeof sessions.$inferSelect;

export async function getSession(): Promise<SessionRow | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const id = hashToken(token);
  await io(); // leitura do relógio: sempre em tempo de requisição
  const now = new Date();
  const [row] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, now)))
    .limit(1);
  if (!row) return null;
  if (row.mfaVerified && now.getTime() - row.lastSeenAt.getTime() > IDLE_TTL_MS) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  // Atualiza "visto por último" no máximo 1x por minuto
  if (now.getTime() - row.lastSeenAt.getTime() > 60_000) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, id));
  }
  return row;
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  store.delete(SESSION_COOKIE);
}

export async function destroyAllSessions(userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
