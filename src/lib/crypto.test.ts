import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  _setKeyRingForTests,
  decryptBytes,
  decryptString,
  DecryptionError,
  encryptString,
  keyVersionOf,
} from "./crypto";

const k1 = randomBytes(32).toString("base64");
const k2 = randomBytes(32).toString("base64");

describe("crypto (envelope AES-256-GCM)", () => {
  beforeAll(() => _setKeyRingForTests({ MASTER_KEY_V1: k1 }));
  afterAll(() => _setKeyRingForTests(null));

  it("faz ida e volta com acentos e textos longos", () => {
    const text = "Paciente relata ansiedade. Sessão produtiva — evolução positiva. ".repeat(200);
    const blob = encryptString(text, "record:p1:e1");
    expect(decryptString(blob, "record:p1:e1")).toBe(text);
    expect(blob.toString("utf8")).not.toContain("ansiedade");
  });

  it("gera blobs diferentes para o mesmo texto", () => {
    expect(encryptString("x", "c").equals(encryptString("x", "c"))).toBe(false);
  });

  it("falha se o contexto (AAD) for outro: blob não pode ser movido entre registros", () => {
    const blob = encryptString("segredo", "record:p1:e1");
    expect(() => decryptString(blob, "record:p2:e1")).toThrow(DecryptionError);
  });

  it("detecta adulteração", () => {
    const blob = encryptString("segredo", "c");
    blob[blob.length - 1] ^= 1;
    expect(() => decryptBytes(blob, "c")).toThrow(DecryptionError);
  });

  it("suporta rotação de chave mestra", () => {
    const old = encryptString("antigo", "c");
    _setKeyRingForTests({ MASTER_KEY_V1: k1, MASTER_KEY_V2: k2 });
    const fresh = encryptString("novo", "c");
    expect(keyVersionOf(old)).toBe(1);
    expect(keyVersionOf(fresh)).toBe(2);
    expect(decryptString(old, "c")).toBe("antigo");
    expect(decryptString(fresh, "c")).toBe("novo");
  });

  it("falha com chave mestra errada", () => {
    _setKeyRingForTests({ MASTER_KEY_V1: k1 });
    const blob = encryptString("segredo", "c");
    _setKeyRingForTests({ MASTER_KEY_V1: k2 });
    expect(() => decryptString(blob, "c")).toThrow(DecryptionError);
  });
});
