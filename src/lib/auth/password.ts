import "server-only";
import { hash, verify } from "@node-rs/argon2";

// argon2id com parâmetros recomendados pela OWASP (m=19 MiB, t=2, p=1)
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const PASSWORD_MIN_LENGTH = 12;

export function hashPassword(password: string) {
  return hash(password, OPTIONS);
}

export async function verifyPassword(hashed: string, password: string) {
  try {
    return await verify(hashed, password);
  } catch {
    return false;
  }
}

/** Hash fixo para comparar quando o e-mail não existe (evita revelar contas pelo tempo de resposta). */
let dummyHash: Promise<string> | null = null;
export function getDummyHash() {
  return (dummyHash ??= hashPassword("senha-inexistente-para-timing"));
}
