import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Runs on every request under /admin/**. Two jobs:
 *   1. Refresh the Supabase auth session cookie (required whenever you use
 *      @supabase/ssr — session refresh cannot happen reliably in Server
 *      Components alone).
 *   2. Gate access: unauthenticated visitors are sent to /admin/login;
 *      signed-in people without an organization are sent to /admin/login with
 *      an error flag. This is a UX-level convenience — the real security
 *      boundary is the per-organization RLS policies in Postgres (0013).
 *
 * Performance: the `current_org_id()` RPC result is cached in a short-lived
 * cookie (5 min TTL) to avoid a second network round-trip on every
 * navigation. The cache is per-user (keyed by user.id) and invalidated
 * on sign-out (the cookie is scoped to /admin).
 */
const ADMIN_CACHE_COOKIE = "sb-admin-cache";
const ADMIN_CACHE_TTL_SEC = 300; // 5 minutes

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

  if (!isLoginRoute) {
    if (!user) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    // Check the cached admin flag first to avoid a second round-trip.
    const cachedAdmin = request.cookies.get(ADMIN_CACHE_COOKIE)?.value;
    const expectedCacheValue = `${user.id}:1`;
    let isAdmin = cachedAdmin === expectedCacheValue;

    if (!isAdmin) {
      // Cache miss or mismatched user — do the RPC and cache the result.
      const { data: rpcResult } = await supabase.rpc("current_org_id");
      isAdmin = !!rpcResult;
      if (isAdmin) {
        response.cookies.set(ADMIN_CACHE_COOKIE, expectedCacheValue, {
          path: "/admin",
          maxAge: ADMIN_CACHE_TTL_SEC,
          httpOnly: true,
          sameSite: "lax",
        });
      }
    }

    if (!isAdmin) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("error", "not_authorized");
      return NextResponse.redirect(loginUrl);
    }
  } else if (user) {
    // Already signed in — no reason to show the login form.
    const cachedAdmin = request.cookies.get(ADMIN_CACHE_COOKIE)?.value;
    const expectedCacheValue = `${user.id}:1`;
    let isAdmin = cachedAdmin === expectedCacheValue;

    if (!isAdmin) {
      const { data: rpcResult } = await supabase.rpc("current_org_id");
      isAdmin = !!rpcResult;
      if (isAdmin) {
        response.cookies.set(ADMIN_CACHE_COOKIE, expectedCacheValue, {
          path: "/admin",
          maxAge: ADMIN_CACHE_TTL_SEC,
          httpOnly: true,
          sameSite: "lax",
        });
      }
    }

    if (isAdmin) {
      return NextResponse.redirect(new URL("/admin/projects", request.url));
    }
  }

  return response;
}

export const config = {
  matcher: ["/", "/admin/:path*"],
};
