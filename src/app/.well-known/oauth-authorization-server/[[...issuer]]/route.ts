import type { NextRequest } from "next/server";
import { CORS_HEADERS, authorizationServerMetadata } from "@/lib/mcp/oauth";

export function GET(request: NextRequest) {
  return Response.json(authorizationServerMetadata(request.nextUrl.origin), { headers: CORS_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
