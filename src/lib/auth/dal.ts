import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { getSession } from "./session";

export type CurrentUser = { id: string; name: string; email: string; crp: string | null; timezone: string };

/**
 * Camada de acesso: toda página/ação protegida chama `requireUser()`.
 * Garante sessão válida + 2º fator verificado. O proxy faz só um
 * redirecionamento otimista; a verificação real é esta.
 */
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const [user] = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      crp: schema.users.crp,
      timezone: schema.users.timezone,
      totpEnabled: schema.users.totpEnabled,
    })
    .from(schema.users)
    .where(eq(schema.users.id, session.userId))
    .limit(1);
  if (!user) redirect("/entrar");
  if (!user.totpEnabled) redirect("/seguranca/configurar-2fa");
  if (!session.mfaVerified) redirect("/entrar/verificacao");
  return { id: user.id, name: user.name, email: user.email, crp: user.crp, timezone: user.timezone };
});

/** Para as telas do fluxo de login: sessão parcial (senha ok, 2º fator pendente). */
export async function requirePendingSession() {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, session.userId)).limit(1);
  if (!user) redirect("/entrar");
  return { session, user };
}
