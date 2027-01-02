import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";



/**
 * Creates a Supabase client for use inside Server Components, Server
 * Actions, and Route Handlers. Must be called fresh on every request (it
 * reads the current request's cookie jar), so do not cache the returned
 * client across requests.
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to be
 * set in the environment.
 */
export async function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase environment variables: NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY must be set."
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // `setAll` is called from a Server Component in some render
          // paths, where cookies are read-only. This is safe to ignore as
          // long as session refresh is also handled in middleware.
        }
      },
    },
  });
}

/**
 * Transforms a public Supabase URL into a signed URL if it belongs to a private bucket.
 * Designed to be used in server components to securely pass URLs to the frontend.
 */
export async function getSignedUrlIfPrivate(publicUrl, bucket = "panoramas", expiresIn = 3600) {
  if (!publicUrl) return publicUrl;

  const searchString = `/object/public/${bucket}/`;
  if (!publicUrl.includes(searchString)) return publicUrl;

  const pathMatch = publicUrl.split(searchString)[1]?.split("?")[0];
  if (!pathMatch) return publicUrl;

  // Reuse the env-validated admin client. This throws a clear error if
  // SUPABASE_SERVICE_ROLE_KEY is missing, instead of constructing a client
  // that crashes inside the SDK with a less useful message.
  const adminClient = createAdminClient();

  const { data, error } = await adminClient.storage
    .from(bucket)
    .createSignedUrl(pathMatch, expiresIn);

  if (data?.signedUrl) return data.signedUrl;

  console.error("[getSignedUrlIfPrivate] Failed to generate signed URL:", error);
  return publicUrl;
}

