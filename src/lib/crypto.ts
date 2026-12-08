/**
 * Criptografia de dados sensíveis na aplicação (envelope encryption).
 *
 * Cada valor recebe uma chave própria aleatória (DEK, 256 bits). O conteúdo é
 * cifrado com AES-256-GCM usando a DEK, e a DEK é cifrada ("embrulhada") com a
 * chave mestra (KEK). Só a versão embrulhada da DEK vai para o banco.
 *
 * Consequências:
 *  - Um dump do banco sozinho não revela nada: a chave mestra fica fora dele
 *    (variável de ambiente local / AWS SSM Parameter Store em produção).
 *  - O AAD (dados associados) amarra o texto cifrado ao seu contexto
 *    (ex.: "record:<id do paciente>"); copiar um blob para outro registro
 *    faz a descriptografia falhar.
 *  - O byte de versão da chave permite rotacionar a chave mestra sem
 *    recriptografar tudo de uma vez.
 *
 * Formato do blob:
 *   [0]      formato (1)
 *   [1]      versão da chave mestra
 *   [2..14)  IV usado para embrulhar a DEK
 *   [14..30) tag GCM da DEK embrulhada
 *   [30..62) DEK embrulhada (32 bytes)
 *   [62..74) IV do conteúdo
 *   [74..90) tag GCM do conteúdo
 *   [90..)   conteúdo cifrado
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

const FORMAT = 1;
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;
const HEADER_LEN = 2 + IV_LEN + TAG_LEN + KEY_LEN + IV_LEN + TAG_LEN;

export class DecryptionError extends Error {
  constructor(message = "Falha ao descriptografar dados") {
    super(message);
    this.name = "DecryptionError";
  }
}

type KeyRing = { current: number; keys: Map<number, Buffer> };

let cachedRing: KeyRing | null = null;

/** Lê MASTER_KEY_V1, MASTER_KEY_V2... A maior versão presente é usada para cifrar. */
function loadKeyRing(env: Record<string, string | undefined> = process.env): KeyRing {
  const keys = new Map<number, Buffer>();
  for (const [name, value] of Object.entries(env)) {
    const m = /^MASTER_KEY_V(\d+)$/.exec(name);
    if (!m || !value) continue;
    const version = Number(m[1]);
    if (version < 1 || version > 255) throw new Error(`${name}: versão inválida`);
    const key = Buffer.from(value, "base64");
    if (key.length !== KEY_LEN) throw new Error(`${name} deve ter 32 bytes em base64`);
    keys.set(version, key);
  }
  if (keys.size === 0) throw new Error("Nenhuma chave mestra configurada (MASTER_KEY_V1)");
  return { current: Math.max(...keys.keys()), keys };
}

function ring(): KeyRing {
  return (cachedRing ??= loadKeyRing());
}

/** Apenas para testes. */
export function _setKeyRingForTests(env: Record<string, string | undefined> | null) {
  cachedRing = env ? loadKeyRing(env) : null;
}

function gcmEncrypt(key: Buffer, plaintext: Buffer, aad: Buffer) {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { iv, tag: cipher.getAuthTag(), ct };
}

function gcmDecrypt(key: Buffer, iv: Buffer, tag: Buffer, ct: Buffer, aad: Buffer) {
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

export function encryptBytes(plaintext: Buffer, context: string): Buffer {
  const { current, keys } = ring();
  const kek = keys.get(current)!;
  const aad = Buffer.from(context, "utf8");
  const dek = randomBytes(KEY_LEN);
  try {
    const wrapped = gcmEncrypt(kek, dek, aad);
    const body = gcmEncrypt(dek, plaintext, aad);
    return Buffer.concat([
      Buffer.from([FORMAT, current]),
      wrapped.iv,
      wrapped.tag,
      wrapped.ct,
      body.iv,
      body.tag,
      body.ct,
    ]);
  } finally {
    dek.fill(0);
  }
}

export function decryptBytes(blob: Buffer, context: string): Buffer {
  if (blob.length < HEADER_LEN || blob[0] !== FORMAT) {
    throw new DecryptionError("Formato de dado criptografado desconhecido");
  }
  const kek = ring().keys.get(blob[1]);
  if (!kek) throw new DecryptionError(`Chave mestra v${blob[1]} indisponível`);
  const aad = Buffer.from(context, "utf8");
  let o = 2;
  const take = (n: number) => blob.subarray(o, (o += n));
  const wIv = take(IV_LEN);
  const wTag = take(TAG_LEN);
  const wCt = take(KEY_LEN);
  const iv = take(IV_LEN);
  const tag = take(TAG_LEN);
  const ct = blob.subarray(o);
  let dek: Buffer | undefined;
  try {
    dek = gcmDecrypt(kek, wIv, wTag, wCt, aad);
    return gcmDecrypt(dek, iv, tag, ct, aad);
  } catch {
    throw new DecryptionError();
  } finally {
    dek?.fill(0);
  }
}

export function encryptString(plaintext: string, context: string): Buffer {
  return encryptBytes(Buffer.from(plaintext, "utf8"), context);
}

export function decryptString(blob: Buffer, context: string): string {
  return decryptBytes(blob, context).toString("utf8");
}

/** Versão da chave mestra usada num blob (para rotação). */
export function keyVersionOf(blob: Buffer): number {
  return blob[1];
}

/** HMAC determinístico para busca/unicidade sem descriptografar (ex.: CPF). */
export function blindIndex(value: string, purpose: string): string {
  const key = process.env.HMAC_KEY;
  if (!key) throw new Error("HMAC_KEY não configurada");
  return createHmac("sha256", Buffer.from(key, "base64"))
    .update(`${purpose}:${value}`)
    .digest("base64url");
}

/** Contextos (AAD) padronizados. */
export const ctx = {
  totpSecret: (userId: string) => `user:${userId}:totp`,
  patientDocument: (patientId: string) => `patient:${patientId}:document`,
  patientNotes: (patientId: string) => `patient:${patientId}:notes`,
  recordContent: (patientId: string, entryId: string) => `record:${patientId}:${entryId}`,
  recordAudio: (patientId: string, entryId: string) => `audio:${patientId}:${entryId}`,
};
