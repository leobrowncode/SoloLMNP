import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { getDb } from "@/lib/db/client";
import { CORS_HEADERS, handleMcp } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function handle(request: NextRequest): Promise<Response> {
  return handleMcp(request, request.nextUrl.origin, getDb, () => revalidatePath("/", "layout"));
}

export { handle as GET, handle as POST, handle as DELETE };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
