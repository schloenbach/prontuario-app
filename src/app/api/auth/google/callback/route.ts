import { timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import {
  finishGoogleFlow,
  GOOGLE_FLOW_COOKIE,
  GOOGLE_SIGNUP_CONTEXT,
  GOOGLE_SIGNUP_COOKIE,
  googleEnabled,
  type GoogleFlow,
} from "@/lib/auth/google";
import { beginSession } from "@/lib/auth/login";
import { encryptString } from "@/lib/crypto";

const { users } = schema;
const SIGNUP_TTL_MS = 15 * 60 * 1000;

function sameString(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Volta do Google: valida, entra na conta vinculada ou leva ao cadastro (com convite). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const go = (path: string) => NextResponse.redirect(new URL(path, process.env.APP_URL ?? url.origin));
  const fail = async (reason: string) => {
    await audit("auth.google_failed", { meta: { reason } });
    return go("/entrar?motivo=google");
  };

  if (!googleEnabled()) return go("/entrar");
  const store = await cookies();
  const raw = store.get(GOOGLE_FLOW_COOKIE)?.value;
  store.delete({ name: GOOGLE_FLOW_COOKIE, path: "/api/auth/google" });

  if (url.searchParams.get("error")) return go("/entrar"); // pessoa cancelou no Google
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  let flow: GoogleFlow | null = null;
  try {
    flow = raw ? (JSON.parse(raw) as GoogleFlow) : null;
  } catch {
    flow = null;
  }
  if (!flow || !code || !state || !sameString(state, flow.state)) return fail("state");

  let identity;
  try {
    identity = await finishGoogleFlow(code, flow);
  } catch (e) {
    return fail(e instanceof Error ? e.message.slice(0, 80) : "erro");
  }

  // 1) Conta já vinculada a este Google
  let [user] = await db.select().from(users).where(eq(users.googleSub, identity.sub)).limit(1);

  // 2) Conta existente com o mesmo e-mail (verificado pelo Google): vincula
  if (!user) {
    const [byEmail] = await db.select().from(users).where(eq(sql`lower(${users.email})`, identity.email)).limit(1);
    if (byEmail) {
      if (byEmail.googleSub) return fail("email_vinculado_a_outro_google");
      await db.update(users).set({ googleSub: identity.sub }).where(eq(users.id, byEmail.id));
      await audit("auth.google_linked", { userId: byEmail.id });
      user = byEmail;
    }
  }

  if (user) {
    if (user.lockedUntil && user.lockedUntil > new Date()) return go("/entrar?motivo=bloqueado");
    return go(await beginSession(user, "google"));
  }

  // 3) Sem conta: cadastro precisa do código de convite
  const payload = encryptString(JSON.stringify({ ...identity, exp: Date.now() + SIGNUP_TTL_MS }), GOOGLE_SIGNUP_CONTEXT);
  store.set(GOOGLE_SIGNUP_COOKIE, payload.toString("base64url"), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SIGNUP_TTL_MS / 1000,
  });
  return go("/cadastro/google");
}
