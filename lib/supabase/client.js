"use client";

import { createBrowserClient } from "@supabase/ssr";

/**
 * Creates a Supabase client for use inside Client Components. Safe to call
 * on every render — `createBrowserClient` reuses a single underlying
 * connection, so this is cheap even without memoizing the result.
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to be
 * set in the environment.
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase environment variables: NEXT_PUBLIC_SUPABASE_URL and " +
      "NEXT_PUBLIC_SUPABASE_ANON_KEY must be set."
    );
  }

  return createBrowserClient(url, anonKey);
}

/**
 * Transforms a public Supabase Storage URL into a signed URL using the
 * browser-side Supabase client. This is the client-side counterpart of
 * `getSignedUrlIfPrivate` in `lib/supabase/server.js`.
 *
 * Use this in Client Components whenever a `panorama_url` is fetched
 * directly from the database (e.g. via polling) and needs to be passed
 * to <img>, THREE.TextureLoader, or any other asset loader. If the
 * `panoramas` bucket is private, the raw public URL will return HTTP 403
 * and the asset will fail to load.
 *
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} publicUrl
 * @param {number} [expiresIn=3600]
 * @returns {Promise<string>} Signed URL, or the original URL on failure.
 */
export async function signPanoramaUrl(supabase, publicUrl, expiresIn = 3600) {
  if (!publicUrl) return publicUrl;

  const searchString = "/object/public/panoramas/";
  if (!publicUrl.includes(searchString)) return publicUrl;

  const pathMatch = publicUrl.split(searchString)[1]?.split("?")[0];
  if (!pathMatch) return publicUrl;

  try {
    const { data, error } = await supabase.storage
      .from("panoramas")
      .createSignedUrl(pathMatch, expiresIn);

    if (data?.signedUrl) {
      return data.signedUrl;
    }
    console.warn("[signPanoramaUrl] Failed to sign URL:", error);
  } catch (err) {
    console.warn("[signPanoramaUrl] Exception while signing URL:", err);
  }

  return publicUrl;
}
