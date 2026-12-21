/**
 * Serveur d'autorisation OAuth 2.1 du connecteur MCP, sans état : clients (RFC 7591), codes et jetons
 * sont des charges signées avec AUTH_SECRET. L'utilisateur s'identifie par la connexion Google existante.
 * Révoquer tous les accès : changer AUTH_SECRET.
 */
import { base64url, readPayload, signPayload, type AuthConfig } from "@/lib/auth/session";

export const MCP_PATH = "/api/mcp";
export const AUTHORIZE_PATH = "/oauth/autoriser";
export const TOKEN_PATH = "/api/oauth/token";
export const REGISTER_PATH = "/api/oauth/register";

const CODE_SECONDS = 120;
const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 30;
const CLIENT_REDIRECT_ORIGINS = ["https://claude.ai", "https://claude.com"];

type Secret = Pick<AuthConfig, "secret">;

export const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id",
};

export function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}


export interface OAuthClient {
  id: string;
  name: string;
  redirectUris: string[];
}

export type OAuthError = { error: string; error_description: string };

function fail(error: string, description: string): OAuthError {
  return { error, error_description: description };
}

export function resourceUrl(origin: string): string {
  return `${origin}${MCP_PATH}`;
}

export function protectedResourceMetadata(origin: string) {
  return { resource: resourceUrl(origin), authorization_servers: [origin], bearer_methods_supported: ["header"], resource_name: "SoloLMNP" };
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${AUTHORIZE_PATH}`,
    token_endpoint: `${origin}${TOKEN_PATH}`,
    registration_endpoint: `${origin}${REGISTER_PATH}`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["dossier"],
  };
}

/** Claude (web, Desktop) et les clients locaux (boucle locale), plus MCP_REDIRECT_ORIGINS. */
export function redirectAllowed(uri: string, env: Record<string, string | undefined> = process.env): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === "http:") return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:") return false;
  const extra = (env.MCP_REDIRECT_ORIGINS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return [...CLIENT_REDIRECT_ORIGINS, ...extra].includes(url.origin);
}

export async function registerClient(body: unknown, config: Secret, now = Date.now()) {
  const input = (body && typeof body === "object" ? body : {}) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris.filter((item): item is string => typeof item === "string") : [];
  if (uris.length === 0 || uris.length > 5) return fail("invalid_redirect_uri", "Une à cinq URI de redirection.");
  const refused = uris.find((uri) => !redirectAllowed(uri));
  if (refused) return fail("invalid_redirect_uri", `URI de redirection non autorisée : ${refused}`);
  const name = typeof input.client_name === "string" && input.client_name.trim() ? input.client_name.trim().slice(0, 80) : "Client MCP";
  const id = base64url(crypto.getRandomValues(new Uint8Array(12)));
  const clientId = await signPayload({ typ: "mcp_client", id, name, uris }, config.secret);
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(now / 1000),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

export async function readClient(clientId: string | null | undefined, config: Secret): Promise<OAuthClient | null> {
  const claims = await readPayload(clientId ?? undefined, config.secret);
  if (claims?.typ !== "mcp_client" || typeof claims.id !== "string" || !Array.isArray(claims.uris)) return null;
  return { id: claims.id, name: String(claims.name ?? "Client MCP"), redirectUris: claims.uris.filter((item): item is string => typeof item === "string") };
}

export interface AuthorizeRequest {
  client: OAuthClient;
  clientId: string;
  redirectUri: string;
  state: string | null;
  challenge: string;
  resource: string;
}

/**
 * Vérifie une demande d'autorisation. `redirect` indique si l'erreur peut être renvoyée au client :
 * jamais quand le client ou son URI de redirection ne sont pas reconnus.
 */
export async function checkAuthorize(
  params: Record<string, string | undefined>,
  origin: string,
  config: Secret,
): Promise<{ ok: true; request: AuthorizeRequest } | { ok: false; error: OAuthError; redirect: string | null }> {
  const client = await readClient(params.client_id, config);
  if (!client) return { ok: false, error: fail("invalid_client", "Client inconnu."), redirect: null };
  const redirectUri = params.redirect_uri ?? (client.redirectUris.length === 1 ? client.redirectUris[0]! : "");
  if (!client.redirectUris.includes(redirectUri)) return { ok: false, error: fail("invalid_request", "URI de redirection inconnue."), redirect: null };
  const back = (error: OAuthError) => ({ ok: false as const, error, redirect: errorRedirect(redirectUri, error, params.state ?? null) });
  if (params.response_type !== "code") return back(fail("unsupported_response_type", "Seul response_type=code est accepté."));
  if (!params.code_challenge || params.code_challenge_method !== "S256") return back(fail("invalid_request", "PKCE S256 obligatoire."));
  const resource = (params.resource || resourceUrl(origin)).replace(/\/+$/, "");
  if (resource !== resourceUrl(origin)) return back(fail("invalid_target", "Ressource inconnue."));
  return {
    ok: true,
    request: { client, clientId: params.client_id!, redirectUri, state: params.state ?? null, challenge: params.code_challenge, resource },
  };
}

export function errorRedirect(redirectUri: string, error: OAuthError, state: string | null): string {
  const url = new URL(redirectUri);
  url.searchParams.set("error", error.error);
  url.searchParams.set("error_description", error.error_description);
  if (state !== null) url.searchParams.set("state", state);
  return url.toString();
}

/** Code sans état : rejouable jusqu'à expiration, mais inutilisable sans le vérificateur PKCE. */
export async function issueCode(request: AuthorizeRequest, config: Pick<AuthConfig, "secret" | "email">, now = Date.now()): Promise<string> {
  const code = await signPayload(
    { typ: "mcp_code", cid: request.client.id, ru: request.redirectUri, cc: request.challenge, aud: request.resource, sub: config.email, exp: now + CODE_SECONDS * 1000 },
    config.secret,
  );
  const url = new URL(request.redirectUri);
  url.searchParams.set("code", code);
  if (request.state !== null) url.searchParams.set("state", request.state);
  return url.toString();
}

async function s256(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

async function tokens(claims: { sub: string; cid: string; aud: string }, config: Secret, now: number): Promise<TokenResponse> {
  return {
    access_token: await signPayload({ typ: "mcp_access", ...claims, exp: now + ACCESS_SECONDS * 1000 }, config.secret),
    token_type: "Bearer",
    expires_in: ACCESS_SECONDS,
    refresh_token: await signPayload({ typ: "mcp_refresh", ...claims, exp: now + REFRESH_DAYS * 86_400_000 }, config.secret),
    scope: "dossier",
  };
}

export async function exchangeToken(
  params: URLSearchParams,
  origin: string,
  config: Pick<AuthConfig, "secret" | "email">,
  now = Date.now(),
): Promise<TokenResponse | OAuthError> {
  const client = await readClient(params.get("client_id"), config);
  if (!client) return fail("invalid_client", "Client inconnu.");
  const audience = (params.get("resource") || resourceUrl(origin)).replace(/\/+$/, "");
  if (audience !== resourceUrl(origin)) return fail("invalid_target", "Ressource inconnue.");
  const grant = params.get("grant_type");
  if (grant === "authorization_code") {
    const code = await readPayload(params.get("code") ?? undefined, config.secret);
    if (code?.typ !== "mcp_code" || typeof code.exp !== "number" || code.exp <= now) return fail("invalid_grant", "Code invalide ou expiré.");
    if (code.cid !== client.id || code.ru !== params.get("redirect_uri") || code.aud !== audience || code.sub !== config.email) {
      return fail("invalid_grant", "Code émis pour un autre client.");
    }
    const verifier = params.get("code_verifier");
    if (!verifier || (await s256(verifier)) !== code.cc) return fail("invalid_grant", "Vérificateur PKCE incorrect.");
    return tokens({ sub: config.email, cid: client.id, aud: audience }, config, now);
  }
  if (grant === "refresh_token") {
    const refresh = await readPayload(params.get("refresh_token") ?? undefined, config.secret);
    if (refresh?.typ !== "mcp_refresh" || typeof refresh.exp !== "number" || refresh.exp <= now) return fail("invalid_grant", "Jeton de rafraîchissement invalide.");
    if (refresh.cid !== client.id || refresh.aud !== audience || refresh.sub !== config.email) return fail("invalid_grant", "Jeton émis pour un autre client.");
    return tokens({ sub: config.email, cid: client.id, aud: audience }, config, now);
  }
  return fail("unsupported_grant_type", "authorization_code ou refresh_token.");
}

export async function verifyAccessToken(header: string | null, origin: string, config: Pick<AuthConfig, "secret" | "email">, now = Date.now()): Promise<boolean> {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  const claims = await readPayload(match?.[1], config.secret);
  return (
    claims?.typ === "mcp_access" &&
    claims.sub === config.email &&
    claims.aud === resourceUrl(origin) &&
    typeof claims.exp === "number" &&
    claims.exp > now
  );
}
