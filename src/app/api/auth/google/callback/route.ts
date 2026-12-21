import { NextResponse, type NextRequest } from "next/server";
import { finishGoogleLogin, OAUTH_COOKIE, OAUTH_COOKIE_PATH } from "@/lib/auth/google";
import { authConfig, SESSION_COOKIE, SESSION_DAYS, signSession } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const config = authConfig();
  if (config.mode !== "enforced") return NextResponse.redirect(new URL("/", request.url));
  const result = await finishGoogleLogin({
    config,
    origin: request.nextUrl.origin,
    params: request.nextUrl.searchParams,
    cookie: request.cookies.get(OAUTH_COOKIE)?.value,
  });
  const response = NextResponse.redirect(new URL(result.ok ? result.next : `/connexion?erreur=${result.error}`, request.url));
  response.cookies.set(OAUTH_COOKIE, "", { path: OAUTH_COOKIE_PATH, maxAge: 0 });
  if (result.ok) {
    response.cookies.set(SESSION_COOKIE, await signSession(result.email, config.secret), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DAYS * 86_400,
    });
  }
  return response;
}
