import "server-only";
import { audit } from "@/lib/audit";
import { mfaRequired } from "./policy";
import { createSession } from "./session";

/**
 * Depois do 1º fator (senha ou Google): decide se ainda falta o app autenticador.
 * - Quem ativou o app autenticador sempre passa por ele.
 * - Com senha e MFA obrigatório, é preciso ativar o app.
 * - O login com Google conta com a segurança da conta Google.
 * Devolve o caminho para onde redirecionar.
 */
export async function beginSession(
  user: { id: string; totpEnabled: boolean },
  via: "password" | "google",
): Promise<string> {
  if (user.totpEnabled) {
    await createSession(user.id, false);
    return "/entrar/verificacao";
  }
  if (via === "password" && mfaRequired()) {
    await createSession(user.id, false);
    return "/seguranca/configurar-2fa";
  }
  await createSession(user.id, true);
  await audit("auth.login", { userId: user.id, meta: { via } });
  return "/painel";
}
