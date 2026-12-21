import { authConfig } from "@/lib/auth/session";
import { isDemo } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export function GET() {
  const auth = authConfig();
  return Response.json({ ok: auth.mode !== "misconfigured", database: isDemo() ? "demo" : "neon", auth: auth.mode });
}
