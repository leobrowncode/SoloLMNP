/**
 * Connexion Google (OpenID Connect, flux code avec PKCE, state et nonce).
 * L'ID token arrive directement du point de jeton de Google, authentifié par le secret client
 * et TLS : OIDC Core 3.1.3.7 autorise alors à valider l'émetteur sans vérifier la signature.
 */
import { base64url, fromBase64url, readPayload, signPayload, type AuthConfig } from "./session";

export const OAUTH_COOKIE = "sololmnp_oauth";
export const OAUTH_COOKIE_PATH = "/api/auth/google";
const OAUTH_MINUTES = 10;
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export type LoginError = "annule" | "expire" | "google" | "refuse";

type GoogleConfig = Pick<AuthConfig, "email" | "googleClientId" | "googleClientSecret" | "secret">;

export function redirectUri(origin: string): string {
  return `${origin}/api/auth/google/callback`;
}

export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function challenge(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

/** URL d'autorisation Google et cookie signé qui garde state, nonce et vérificateur PKCE. */
export async function startGoogleLogin(config: GoogleConfig, origin: string, next: string, now = Date.now()): Promise<{ url: string; cookie: string }> {
  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken();
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email",
    state,
    nonce,
    code_challenge: await challenge(verifier),
    code_challenge_method: "S256",
    login_hint: config.email,
    prompt: "select_account",
  }).toString();
  const cookie = await signPayload({ typ: "oauth", state, nonce, verifier, next: safeNext(next), exp: now + OAUTH_MINUTES * 60_000 }, config.secret);
  return { url: url.toString(), cookie };
}

export function decodeJwtClaims(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const bytes = fromBase64url(parts[1]!);
  if (!bytes) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Contrôle des revendications de l'ID token ; renvoie la cause du refus, ou null. */
export function checkIdToken(claims: Record<string, unknown> | null, expected: { clientId: string; email: string; nonce: string; now: number }): LoginError | null {
  if (!claims) return "google";
  if (!ISSUERS.includes(String(claims.iss))) return "google";
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(expected.clientId)) return "google";
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= expected.now) return "expire";
  if (claims.nonce !== expected.nonce) return "expire";
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (!verified || typeof claims.email !== "string" || claims.email.toLowerCase() !== expected.email) return "refuse";
  return null;
}

export async function finishGoogleLogin(input: {
  config: GoogleConfig;
  origin: string;
  params: URLSearchParams;
  cookie: string | undefined;
  fetcher?: typeof fetch;
  now?: number;
}): Promise<{ ok: true; email: string; next: string } | { ok: false; error: LoginError }> {
  const { config, params } = input;
  const now = input.now ?? Date.now();
  const saved = await readPayload(input.cookie, config.secret);
  if (params.get("error")) return { ok: false, error: params.get("error") === "access_denied" ? "annule" : "google" };
  if (!saved || saved.typ !== "oauth" || typeof saved.exp !== "number" || saved.exp <= now) return { ok: false, error: "expire" };
  const code = params.get("code");
  if (!code || params.get("state") !== saved.state) return { ok: false, error: "expire" };

  const response = await (input.fetcher ?? fetch)(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: redirectUri(input.origin),
      grant_type: "authorization_code",
      code_verifier: String(saved.verifier),
    }),
  });
  if (!response.ok) return { ok: false, error: "google" };
  const body = (await response.json().catch(() => null)) as { id_token?: unknown } | null;
  if (typeof body?.id_token !== "string") return { ok: false, error: "google" };
  const claims = decodeJwtClaims(body.id_token);
  const error = checkIdToken(claims, { clientId: config.googleClientId, email: config.email, nonce: String(saved.nonce), now });
  if (error) return { ok: false, error };
  return { ok: true, email: config.email, next: safeNext(saved.next) };
}
