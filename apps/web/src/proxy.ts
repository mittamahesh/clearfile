import { type NextRequest, NextResponse } from "next/server";
import { currentAuthConfig, SIGN_IN_NOT_SET_UP } from "./lib/auth/config";
import { type AccessDecision, decideAccess, isPageRequest, securityHeaders } from "./lib/auth/gate";
import { sessionLookup } from "./lib/auth/live-directory";
import {
  extendedSession,
  isSecure,
  resolveSessionWith,
  SESSION_COOKIE,
  type Session,
  sessionCookieSettings,
  signSession,
} from "./lib/auth/session";
import { readLiveSetup } from "./lib/live-mode";

const TEXT = { "Content-Type": "text/plain; charset=utf-8" };

/** A plain 503 page. The message is one of our own fixed sentences: it never repeats a setting. */
function unavailablePage(message: string): NextResponse {
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Clearfile</title></head><body><main><h1>Clearfile</h1><p>${message}</p></main></body></html>`;
  const response = new NextResponse(page, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "60" },
  });
  for (const [name, value] of securityHeaders({ private: true, clientLink: false })) {
    response.headers.set(name, value);
  }
  return response;
}

function answer(decision: AccessDecision, request: NextRequest): NextResponse {
  switch (decision.kind) {
    case "allow":
      return NextResponse.next();
    case "redirect":
      return NextResponse.redirect(new URL(decision.to, request.url));
    case "unauthorized":
      return new NextResponse("Sign in to continue.", { status: 401, headers: TEXT });
    case "unavailable":
      return new NextResponse(SIGN_IN_NOT_SET_UP, { status: 503, headers: TEXT });
  }
}

/**
 * The front door. With sign-in off it does nothing at all (the local demo is unchanged). With
 * sign-in on it turns away anyone without a valid session, extends the session of anyone who is
 * active, and adds the security headers. In a live workspace it asks the current list of people on
 * every request (people added in the app are in the database), so a person who was removed is
 * turned away at once. It is a first lock only: every server action and every screen that reads
 * the actor checks the session again (lib/auth/current.ts).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  // A live workspace that cannot start answers 503 everywhere (the health check says why, in a
  // word). It never falls back to the demo, so real work cannot land where it would be lost.
  const live = readLiveSetup(process.env);
  if (live.mode === "unavailable" && request.nextUrl.pathname !== "/api/health") {
    return unavailablePage(live.message);
  }
  const auth = currentAuthConfig();
  if (auth.mode === "off") return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  const now = Date.now();
  const session: Session | null =
    auth.mode === "password"
      ? await resolveSessionWith(
          request.cookies.get(SESSION_COOKIE)?.value,
          auth.secret,
          sessionLookup(auth),
          now,
        )
      : null;
  const decision = decideAccess(auth, {
    pathname,
    pathAndQuery: `${pathname}${search}`,
    method: request.method,
    wantsPage: isPageRequest(
      request.method,
      request.headers.get("accept"),
      request.headers.get("rsc"),
    ),
    signedIn: session !== null,
  });
  const response = answer(decision, request);

  const publicClientLink = pathname.startsWith("/status/") && session === null;
  const privateReply = decision.kind !== "allow" || session !== null || pathname === "/login";
  for (const [name, value] of securityHeaders({
    private: privateReply,
    clientLink: publicClientLink,
  })) {
    response.headers.set(name, value);
  }

  // A server action may set a session cookie of its own (a password change starts a new one), and
  // an older cookie sent along with it must not win. Actions never extend; the next page does.
  const extended =
    session === null || request.headers.has("next-action")
      ? null
      : extendedSession(session.payload, now);
  if (extended !== null && auth.mode === "password" && decision.kind === "allow") {
    const protocol =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? request.nextUrl.protocol;
    response.cookies.set(
      SESSION_COOKIE,
      signSession(extended, auth.secret),
      sessionCookieSettings(extended, now, isSecure({ nodeEnv: process.env.NODE_ENV, protocol })),
    );
  }
  return response;
}

export const config = {
  // Everything except the framework's built files and the tab icons. Paths with a dot are NOT
  // skipped: a dynamic route such as /files/x.png is still a page, so it is still gated.
  matcher: ["/((?!_next/static|_next/image|(?:favicon\\.ico|icon\\.svg|apple-icon\\.png)$).*)"],
};
