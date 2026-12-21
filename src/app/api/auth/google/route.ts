import { NextResponse, type NextRequest } from "next/server";
import { OAUTH_COOKIE, OAUTH_COOKIE_PATH, startGoogleLogin } from "@/lib/auth/google";
import { authConfig } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const config = authConfig();
  if (config.mode !== "enforced") return NextResponse.redirect(new URL("/", request.url));
  const { url, cookie } = await startGoogleLogin(config, request.nextUrl.origin, request.nextUrl.searchParams.get("suite") ?? "/");
  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_COOKIE, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: OAUTH_COOKIE_PATH,
    maxAge: 600,
  });
  return response;
}
