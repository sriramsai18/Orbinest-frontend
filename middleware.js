import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Runs on every request under /admin/**. Two jobs:
 *   1. Refresh the Supabase session cookie (needed with @supabase/ssr).
 *   2. Send people who are not signed in to /admin/login.
 * What a signed-in person can see is decided in Postgres: every project, room
 * and capture has a user_id, and the row rules only return your own (0016).
 */
export async function middleware(request) {
  const { pathname, search, searchParams } = request.nextUrl;

  // If Supabase falls back to the Site URL root ("/") with an auth code or
  // recovery token_hash, forward it to /auth/callback to complete the flow.
  if (pathname === "/") {
    if (searchParams.has("code") || searchParams.has("token_hash")) {
      return NextResponse.redirect(new URL(`/auth/callback${search}`, request.url));
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLoginRoute = pathname === "/admin/login";

  if (!user && !isLoginRoute) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }
  if (user && isLoginRoute) {
    // Already signed in, so there is no reason to show the login form.
    return NextResponse.redirect(new URL("/admin/projects", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/", "/admin/:path*"],
};
