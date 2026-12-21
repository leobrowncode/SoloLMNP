import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { authConfig, signSession, verifySession } from "@/lib/auth/session";

const SECRET = "0123456789abcdef0123456789abcdef";
const config = { email: "leo@example.fr", secret: SECRET };

describe("session signée", () => {
  it("accepte un jeton valide et refuse les altérations", async () => {
    const token = await signSession(config.email, SECRET);
    expect(await verifySession(token, config)).toBe(true);
    expect(await verifySession(`${token}x`, config)).toBe(false);
    expect(await verifySession(token, { ...config, secret: `${SECRET}!` })).toBe(false);
    expect(await verifySession(token, { ...config, email: "autre@example.fr" })).toBe(false);
    expect(await verifySession(undefined, config)).toBe(false);
    const [, signature] = token.split(".");
    const forged = `${btoa(JSON.stringify({ sub: config.email, exp: Date.now() + 1e12 })).replace(/=+$/, "")}.${signature}`;
    expect(await verifySession(forged, config)).toBe(false);
  });

  it("expire après 30 jours", async () => {
    const token = await signSession(config.email, SECRET, Date.now() - 31 * 86_400_000);
    expect(await verifySession(token, config)).toBe(false);
  });
});

describe("mot de passe", () => {
  it("vérifie une empreinte scrypt", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash).toMatch(/^scrypt:16384:8:1:[\w-]+:[\w-]+$/);
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("correct horse batterie", hash)).toBe(false);
    expect(await verifyPassword("x", "n'importe quoi")).toBe(false);
  });
});

describe("configuration", () => {
  const full = { AUTH_EMAIL: "Leo@Example.fr", AUTH_PASSWORD_HASH: "scrypt:1:1:1:a:b", AUTH_SECRET: SECRET, DATABASE_URL: "postgres://x" };

  it("impose la connexion quand tout est défini", () => {
    expect(authConfig(full)).toMatchObject({ mode: "enforced", email: "leo@example.fr", missing: [] });
  });

  it("ouvre l'accès au seul mode démo, sans base", () => {
    expect(authConfig({ VERCEL_ENV: "preview" })).toMatchObject({ mode: "open" });
    expect(authConfig({})).toMatchObject({ mode: "open" });
  });

  it("bloque une base réelle sans connexion configurée, même en preview", () => {
    expect(authConfig({ VERCEL_ENV: "preview", DATABASE_URL: "postgres://x" })).toMatchObject({ mode: "misconfigured", missing: ["AUTH_EMAIL", "AUTH_PASSWORD_HASH", "AUTH_SECRET"] });
    expect(authConfig({ DATABASE_URL: "postgres://x", AUTH_EMAIL: "a@b.fr" }).mode).toBe("misconfigured");
  });

  it("bloque la production incomplète", () => {
    expect(authConfig({ VERCEL_ENV: "production" }).mode).toBe("misconfigured");
    expect(authConfig({ ...full, VERCEL_ENV: "production", DATABASE_URL: undefined })).toMatchObject({ mode: "misconfigured", missing: ["DATABASE_URL"] });
    expect(authConfig({ ...full, AUTH_SECRET: "court", VERCEL_ENV: "production" }).missing).toEqual(["AUTH_SECRET"]);
  });
});
