import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Creates a Supabase client using the **service role key**, which bypasses
 * Row Level Security entirely.
 *
 * USE WITH CARE — only call from trusted server-side code (API routes) after
 * you have already verified the caller is authenticated and authorized.
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY (server-only, never prefixed with
 * NEXT_PUBLIC_) in the environment.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing Supabase admin environment variables: NEXT_PUBLIC_SUPABASE_URL and " +
        "SUPABASE_SERVICE_ROLE_KEY must be set."
    );
  }

  return createSupabaseClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
