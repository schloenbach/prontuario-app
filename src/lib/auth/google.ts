import "server-only";
import { createHash, randomBytes } from "node:crypto";

/**
 * Login com Google (OpenID Connect, fluxo "authorization code" com PKCE).
 * O id_token vem direto do endpoint de token do Google por HTTPS, então
 * validamos as declarações (emissor, público, validade, nonce) sem baixar chaves.
 */
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export const GOOGLE_FLOW_COOKIE = "google_oauth";
export const GOOGLE_SIGNUP_COOKIE = "google_signup";
export const GOOGLE_SIGNUP_CONTEXT = "auth:google-signup";

export function googleEnabled() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.APP_URL);
}

function redirectUri() {
  return `${process.env.APP_URL!.replace(/\/$/, "")}/api/auth/google/callback`;
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export type GoogleFlow = { state: string; verifier: string; nonce: string };

export function startGoogleFlow(): { url: string; flow: GoogleFlow } {
  const flow = { state: b64url(randomBytes(24)), verifier: b64url(randomBytes(48)), nonce: b64url(randomBytes(24)) };
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: b64url(createHash("sha256").update(flow.verifier).digest()),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return { url: `${AUTH_URL}?${params}`, flow };
}

export type GoogleIdentity = { sub: string; email: string; name: string };

export class GoogleAuthError extends Error {}

export async function finishGoogleFlow(code: string, flow: GoogleFlow): Promise<GoogleIdentity> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
      code_verifier: flow.verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new GoogleAuthError(`token endpoint ${res.status}`);
  const { id_token: idToken } = (await res.json()) as { id_token?: string };
  if (!idToken) throw new GoogleAuthError("sem id_token");
  return validateIdToken(idToken, flow.nonce);
}

/** Exportada para testes. */
export function validateIdToken(idToken: string, nonce: string, now = Date.now()): GoogleIdentity {
  const part = idToken.split(".")[1];
  if (!part) throw new GoogleAuthError("id_token malformado");
  const c = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!ISSUERS.has(String(c.iss))) throw new GoogleAuthError("emissor inválido");
  if (!aud.includes(process.env.GOOGLE_CLIENT_ID)) throw new GoogleAuthError("público inválido");
  if (typeof c.exp !== "number" || c.exp * 1000 < now - 60_000) throw new GoogleAuthError("token expirado");
  if (c.nonce !== nonce) throw new GoogleAuthError("nonce inválido");
  if (c.email_verified !== true || typeof c.email !== "string") throw new GoogleAuthError("e-mail não verificado");
  if (typeof c.sub !== "string" || !c.sub) throw new GoogleAuthError("sem sub");
  return {
    sub: c.sub,
    email: c.email.trim().toLowerCase(),
    name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : c.email.split("@")[0],
  };
}
