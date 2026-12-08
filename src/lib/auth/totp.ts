import "server-only";
import { randomBytes } from "node:crypto";
import { generateSecret, generateURI, verify } from "otplib";
import QRCode from "qrcode";
import { hashPassword, verifyPassword } from "./password";

export function newTotpSecret() {
  return generateSecret();
}

export async function totpQrCodeDataUrl(secret: string, accountLabel: string) {
  const uri = generateURI({
    issuer: process.env.TOTP_ISSUER || "Prontuario",
    label: accountLabel,
    secret,
  });
  return QRCode.toDataURL(uri, { margin: 1, width: 240 });
}

/**
 * Verifica o código de 6 dígitos. Aceita ±30s de diferença de relógio e
 * rejeita códigos já usados (afterTimeStep).
 * Retorna o timeStep aceito (para salvar) ou null.
 */
export async function verifyTotp(
  secret: string,
  token: string,
  lastStep: number | null,
): Promise<number | null> {
  const clean = token.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  try {
    const result = await verify({
      secret,
      token: clean,
      epochTolerance: 30,
      ...(lastStep != null ? { afterTimeStep: lastStep } : {}),
    });
    return result.valid && "timeStep" in result ? result.timeStep : null;
  } catch {
    return null;
  }
}

const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** 10 códigos de uso único no formato xxxxx-xxxxx */
export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(10);
    const chars = Array.from(bytes, (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
    return `${chars.slice(0, 5).join("")}-${chars.slice(5).join("")}`;
  });
}

export function normalizeRecoveryCode(code: string) {
  return code.trim().toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^(.{5})(.{5})$/, "$1-$2");
}

export function hashRecoveryCodes(codes: string[]) {
  return Promise.all(codes.map((c) => hashPassword(c)));
}

/** Retorna o índice do código que bateu, ou -1. */
export async function matchRecoveryCode(hashes: string[], code: string) {
  const normalized = normalizeRecoveryCode(code);
  for (let i = 0; i < hashes.length; i++) {
    if (await verifyPassword(hashes[i], normalized)) return i;
  }
  return -1;
}
