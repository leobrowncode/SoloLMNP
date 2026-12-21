import type { NextRequest } from "next/server";
import { authConfig } from "@/lib/auth/session";
import { CORS_HEADERS, exchangeToken } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const config = authConfig();
  if (config.mode === "misconfigured") return Response.json({ error: "server_error" }, { status: 503, headers: CORS_HEADERS });
  const params = new URLSearchParams(await request.text());
  const result = await exchangeToken(params, request.nextUrl.origin, config);
  const status = "error" in result ? (result.error === "invalid_client" ? 401 : 400) : 200;
  return Response.json(result, { status, headers: { ...CORS_HEADERS, "cache-control": "no-store", pragma: "no-cache" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
