import { describe, expect, it } from "vitest";
import { checkIdToken, finishGoogleLogin, safeNext, startGoogleLogin } from "@/lib/auth/google";
import { authConfig, base64url, signPayload, signSession, verifySession } from "@/lib/auth/session";

const SECRET = "0123456789abcdef0123456789abcdef";
const config = { email: "leo@example.fr", secret: SECRET };
const google = { ...config, googleClientId: "client.apps.googleusercontent.com", googleClientSecret: "secret-client" };
const ORIGIN = "https://sololmnp.example";

describe("session signée", () => {
  it("accepte un jeton valide et refuse les altérations", async () => {
    const token = await signSession(config.email, SECRET);
    expect(await verifySession(token, config)).toBe(true);
    expect(await verifySession(`${token}x`, config)).toBe(false);
    expect(await verifySession(token, { ...config, secret: `${SECRET}!` })).toBe(false);
    expect(await verifySession(token, { ...config, email: "autre@example.fr" })).toBe(false);
    expect(await verifySession(undefined, config)).toBe(false);
    const [, signature] = token.split(".");
    const forged = `${btoa(JSON.stringify({ typ: "session", sub: config.email, exp: Date.now() + 1e12 })).replace(/=+$/, "")}.${signature}`;
    expect(await verifySession(forged, config)).toBe(false);
  });

  it("expire après 30 jours", async () => {
    const token = await signSession(config.email, SECRET, Date.now() - 31 * 86_400_000);
    expect(await verifySession(token, config)).toBe(false);
  });

  it("refuse un autre jeton signé utilisé comme session", async () => {
    const oauth = await signPayload({ typ: "oauth", sub: config.email, exp: Date.now() + 60_000 }, SECRET);
    expect(await verifySession(oauth, config)).toBe(false);
  });
});

describe("configuration", () => {
  const full = { AUTH_EMAIL: "Leo@Example.fr", AUTH_SECRET: SECRET, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", DATABASE_URL: "postgres://x" };

  it("impose la connexion quand tout est défini", () => {
    expect(authConfig(full)).toMatchObject({ mode: "enforced", email: "leo@example.fr", missing: [] });
  });

  it("ouvre l'accès au seul mode démo, sans base", () => {
    expect(authConfig({ VERCEL_ENV: "preview" })).toMatchObject({ mode: "open" });
    expect(authConfig({})).toMatchObject({ mode: "open" });
  });

  it("bloque une base réelle sans connexion configurée, même en preview", () => {
    expect(authConfig({ VERCEL_ENV: "preview", DATABASE_URL: "postgres://x" })).toMatchObject({
      mode: "misconfigured",
      missing: ["AUTH_EMAIL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "AUTH_SECRET"],
    });
    expect(authConfig({ ...full, GOOGLE_CLIENT_SECRET: "" }).mode).toBe("misconfigured");
  });

  it("bloque la production incomplète", () => {
    expect(authConfig({ VERCEL_ENV: "production" }).mode).toBe("misconfigured");
    expect(authConfig({ ...full, VERCEL_ENV: "production", DATABASE_URL: undefined })).toMatchObject({ mode: "misconfigured", missing: ["DATABASE_URL"] });
    expect(authConfig({ ...full, AUTH_SECRET: "court", VERCEL_ENV: "production" }).missing).toEqual(["AUTH_SECRET"]);
  });
});

function idToken(claims: Record<string, unknown>): string {
  const part = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));
  return `${part({ alg: "RS256" })}.${part(claims)}.signature`;
}

async function begin(next = "/liasse") {
  const start = await startGoogleLogin(google, ORIGIN, next);
  const url = new URL(start.url);
  return { cookie: start.cookie, url, state: url.searchParams.get("state")!, nonce: url.searchParams.get("nonce")! };
}

function tokenEndpoint(claims: Record<string, unknown>, calls: URLSearchParams[] = []): typeof fetch {
  return (async (_url: string, init?: RequestInit) => {
    calls.push(init!.body as URLSearchParams);
    return new Response(JSON.stringify({ id_token: idToken(claims) }), { status: 200 });
  }) as typeof fetch;
}

describe("connexion Google", () => {
  it("construit une autorisation PKCE vers Google", async () => {
    const { url } = await begin();
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toBe("openid email");
    expect(url.searchParams.get("login_hint")).toBe("leo@example.fr");
  });

  it("ouvre la session pour l'adresse autorisée et revient à la page demandée", async () => {
    const { cookie, state, nonce } = await begin();
    const calls: URLSearchParams[] = [];
    const claims = { iss: "https://accounts.google.com", aud: google.googleClientId, exp: Date.now() / 1000 + 600, nonce, email: "Leo@Example.fr", email_verified: true };
    const result = await finishGoogleLogin({ config: google, origin: ORIGIN, params: new URLSearchParams({ code: "abc", state }), cookie, fetcher: tokenEndpoint(claims, calls) });
    expect(result).toEqual({ ok: true, email: "leo@example.fr", next: "/liasse" });
    expect(calls[0]!.get("code_verifier")).toMatch(/^[\w-]{43}$/);
    expect(calls[0]!.get("client_secret")).toBe("secret-client");
  });

  it("refuse un autre compte, un state falsifié ou un cookie absent", async () => {
    const { cookie, state, nonce } = await begin();
    const base = { iss: "accounts.google.com", aud: google.googleClientId, exp: Date.now() / 1000 + 600, nonce, email_verified: true };
    const run = (params: Record<string, string>, claims: Record<string, unknown>, withCookie = true) =>
      finishGoogleLogin({ config: google, origin: ORIGIN, params: new URLSearchParams(params), cookie: withCookie ? cookie : undefined, fetcher: tokenEndpoint(claims) });
    expect(await run({ code: "abc", state }, { ...base, email: "intrus@gmail.com" })).toEqual({ ok: false, error: "refuse" });
    expect(await run({ code: "abc", state: "autre" }, { ...base, email: "leo@example.fr" })).toEqual({ ok: false, error: "expire" });
    expect(await run({ code: "abc", state }, { ...base, email: "leo@example.fr" }, false)).toEqual({ ok: false, error: "expire" });
    expect(await run({ error: "access_denied", state }, {})).toEqual({ ok: false, error: "annule" });
  });

  it("contrôle émetteur, audience, expiration, nonce et adresse vérifiée", () => {
    const now = Date.now();
    const ok = { iss: "https://accounts.google.com", aud: "id", exp: now / 1000 + 60, nonce: "n", email: "leo@example.fr", email_verified: true };
    const expected = { clientId: "id", email: "leo@example.fr", nonce: "n", now };
    expect(checkIdToken(ok, expected)).toBeNull();
    expect(checkIdToken({ ...ok, iss: "https://evil.example" }, expected)).toBe("google");
    expect(checkIdToken({ ...ok, aud: "autre" }, expected)).toBe("google");
    expect(checkIdToken({ ...ok, exp: now / 1000 - 1 }, expected)).toBe("expire");
    expect(checkIdToken({ ...ok, nonce: "x" }, expected)).toBe("expire");
    expect(checkIdToken({ ...ok, email_verified: false }, expected)).toBe("refuse");
    expect(checkIdToken(null, expected)).toBe("google");
  });

  it("n'accepte qu'un retour interne", () => {
    expect(safeNext("/transactions?q=x")).toBe("/transactions?q=x");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
  });
});
