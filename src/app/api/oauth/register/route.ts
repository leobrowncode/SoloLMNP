import { authConfig } from "@/lib/auth/session";
import { CORS_HEADERS, registerClient } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const config = authConfig();
  if (config.mode === "misconfigured") return Response.json({ error: "server_error" }, { status: 503, headers: CORS_HEADERS });
  const result = await registerClient(await request.json().catch(() => null), config);
  const status = "error" in result ? 400 : 201;
  return Response.json(result, { status, headers: { ...CORS_HEADERS, "cache-control": "no-store" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
