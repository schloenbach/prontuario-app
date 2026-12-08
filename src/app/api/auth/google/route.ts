import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { GOOGLE_FLOW_COOKIE, googleEnabled, startGoogleFlow } from "@/lib/auth/google";

/** Início do login com Google: guarda state/PKCE/nonce num cookie curto e redireciona. */
export async function GET(request: Request) {
  if (!googleEnabled()) return NextResponse.redirect(new URL("/entrar", process.env.APP_URL ?? request.url));
  const { url, flow } = startGoogleFlow();
  (await cookies()).set(GOOGLE_FLOW_COOKIE, JSON.stringify(flow), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // precisa voltar no redirecionamento do Google
    path: "/api/auth/google",
    maxAge: 600,
  });
  return NextResponse.redirect(url);
}
