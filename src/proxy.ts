import { NextResponse, type NextRequest } from "next/server";
import { authConfig, SESSION_COOKIE, verifySession } from "@/lib/auth/session";

/** Le connecteur MCP et son OAuth vérifient eux-mêmes leur jeton Bearer. */
const PUBLIC = ["/connexion", "/api/health", "/api/auth/google", "/api/auth/google/callback", "/api/mcp", "/api/oauth/register", "/api/oauth/token"];
const PUBLIC_PREFIXES = ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const config = authConfig();
  if (config.mode === "misconfigured") {
    if (pathname === "/api/health") return NextResponse.next();
    return new NextResponse(`Configuration incomplète : ${config.missing.join(", ")}.`, {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  if (config.mode === "open" || PUBLIC.includes(pathname) || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return NextResponse.next();
  if (await verifySession(request.cookies.get(SESSION_COOKIE)?.value, config)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const url = request.nextUrl.clone();
  url.pathname = "/connexion";
  url.search = pathname === "/" ? "" : `?suite=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|exemples/).*)"],
};
