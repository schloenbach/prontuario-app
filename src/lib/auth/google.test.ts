import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { validateIdToken } = await import("./google");

const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (claims: object) => `${enc({ alg: "RS256" })}.${enc(claims)}.assinatura`;
const now = Date.UTC(2026, 11, 8, 12);
const base = {
  iss: "https://accounts.google.com",
  aud: "cliente-teste",
  sub: "1234567890",
  email: "Ana@Gmail.com",
  email_verified: true,
  name: "Ana Souza",
  nonce: "n1",
  exp: now / 1000 + 3600,
};

describe("validateIdToken", () => {
  beforeAll(() => {
    process.env.GOOGLE_CLIENT_ID = "cliente-teste";
  });

  it("aceita um token válido e normaliza o e-mail", () => {
    expect(validateIdToken(token(base), "n1", now)).toEqual({ sub: "1234567890", email: "ana@gmail.com", name: "Ana Souza" });
  });

  it.each([
    ["emissor", { iss: "https://evil.example" }],
    ["público", { aud: "outro-cliente" }],
    ["validade", { exp: now / 1000 - 3600 }],
    ["nonce", { nonce: "outro" }],
    ["e-mail não verificado", { email_verified: false }],
  ])("rejeita %s inválido", (_, override) => {
    expect(() => validateIdToken(token({ ...base, ...override }), "n1", now)).toThrow();
  });
});
