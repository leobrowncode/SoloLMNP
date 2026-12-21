/** Session signée HMAC-SHA256, lisible par le proxy et par le serveur (Web Crypto). */
export const SESSION_COOKIE = "sololmnp_session";
export const SESSION_DAYS = 30;

export type AuthMode = "enforced" | "open" | "misconfigured";

export interface AuthConfig {
  mode: AuthMode;
  email: string;
  googleClientId: string;
  googleClientSecret: string;
  secret: string;
  missing: string[];
}

export function authConfig(env: Record<string, string | undefined> = process.env): AuthConfig {
  const email = (env.AUTH_EMAIL ?? "").trim().toLowerCase();
  const googleClientId = (env.GOOGLE_CLIENT_ID ?? "").trim();
  const googleClientSecret = (env.GOOGLE_CLIENT_SECRET ?? "").trim();
  const secret = env.AUTH_SECRET ?? "";
  const missing = [
    !email && "AUTH_EMAIL",
    !googleClientId && "GOOGLE_CLIENT_ID",
    !googleClientSecret && "GOOGLE_CLIENT_SECRET",
    secret.length < 32 && "AUTH_SECRET",
    env.VERCEL_ENV === "production" && !env.DATABASE_URL && "DATABASE_URL",
  ].filter((item): item is string => Boolean(item));
  // Accès ouvert réservé à la démo en mémoire : une vraie base exige toujours la connexion.
  const realData = env.VERCEL_ENV === "production" || Boolean(env.DATABASE_URL);
  let mode: AuthMode = "enforced";
  if (missing.length > 0) mode = realData ? "misconfigured" : "open";
  return { mode, email, googleClientId, googleClientSecret, secret, missing };
}

const encoder = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** Jeton `charge.signature` : la charge est du JSON lisible, seule la signature le protège. */
export async function signPayload(payload: object, secret: string): Promise<string> {
  const body = base64url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body)));
  return `${body}.${base64url(signature)}`;
}

export async function readPayload(token: string | undefined, secret: string): Promise<Record<string, unknown> | null> {
  if (!token || !secret) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const bytes = fromBase64url(signature);
  if (!bytes) return null;
  if (!(await crypto.subtle.verify("HMAC", await hmacKey(secret), bytes, encoder.encode(body)))) return null;
  const decoded = fromBase64url(body);
  if (!decoded) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(decoded));
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function signSession(email: string, secret: string, now = Date.now()): Promise<string> {
  return signPayload({ typ: "session", sub: email, exp: now + SESSION_DAYS * 86_400_000 }, secret);
}

export async function verifySession(token: string | undefined, config: Pick<AuthConfig, "email" | "secret">, now = Date.now()): Promise<boolean> {
  const claims = await readPayload(token, config.secret);
  return claims?.typ === "session" && claims.sub === config.email && typeof claims.exp === "number" && claims.exp > now;
}
