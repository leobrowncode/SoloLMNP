/** Session signée HMAC-SHA256, lisible par le proxy et par le serveur (Web Crypto). */
export const SESSION_COOKIE = "sololmnp_session";
export const SESSION_DAYS = 30;

export type AuthMode = "enforced" | "open" | "misconfigured";

export interface AuthConfig {
  mode: AuthMode;
  email: string;
  passwordHash: string;
  secret: string;
  missing: string[];
}

export function authConfig(env: Record<string, string | undefined> = process.env): AuthConfig {
  const email = (env.AUTH_EMAIL ?? "").trim().toLowerCase();
  const passwordHash = (env.AUTH_PASSWORD_HASH ?? "").trim();
  const secret = env.AUTH_SECRET ?? "";
  const missing = [
    !email && "AUTH_EMAIL",
    !passwordHash && "AUTH_PASSWORD_HASH",
    secret.length < 32 && "AUTH_SECRET",
    env.VERCEL_ENV === "production" && !env.DATABASE_URL && "DATABASE_URL",
  ].filter((item): item is string => Boolean(item));
  // Accès ouvert réservé à la démo en mémoire : une vraie base exige toujours la connexion.
  const realData = env.VERCEL_ENV === "production" || Boolean(env.DATABASE_URL);
  let mode: AuthMode = "enforced";
  if (missing.length > 0) mode = realData ? "misconfigured" : "open";
  return { mode, email, passwordHash, secret, missing };
}

const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): Uint8Array<ArrayBuffer> | null {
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

export async function signSession(email: string, secret: string, now = Date.now()): Promise<string> {
  const payload = base64url(encoder.encode(JSON.stringify({ sub: email, exp: now + SESSION_DAYS * 86_400_000 })));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload)));
  return `${payload}.${base64url(signature)}`;
}

export async function verifySession(token: string | undefined, config: Pick<AuthConfig, "email" | "secret">, now = Date.now()): Promise<boolean> {
  if (!token || !config.secret) return false;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return false;
  const bytes = fromBase64url(signature);
  if (!bytes) return false;
  const valid = await crypto.subtle.verify("HMAC", await hmacKey(config.secret), bytes, encoder.encode(payload));
  if (!valid) return false;
  const decoded = fromBase64url(payload);
  if (!decoded) return false;
  try {
    const claims = JSON.parse(new TextDecoder().decode(decoded)) as { sub?: unknown; exp?: unknown };
    return claims.sub === config.email && typeof claims.exp === "number" && claims.exp > now;
  } catch {
    return false;
  }
}
