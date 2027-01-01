import { getSignedUrlIfPrivate } from "@/lib/supabase/server";
import { createClient } from "@supabase/supabase-js";

export default async function TestPage() {
  const url = "https://ioiqqjzulanphfmsbqel.supabase.co/storage/v1/object/public/panoramas/e98b1f29-0a79-4985-bc33-89e7fdd45ada.webp";
  
  // Test directly
  const adminClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  
  const { data, error } = await adminClient.storage.from("panoramas").createSignedUrl("e98b1f29-0a79-4985-bc33-89e7fdd45ada.webp", 3600);
  
  return (
    <pre>
      {JSON.stringify({
        data,
        error,
        signed: await getSignedUrlIfPrivate(url)
      }, null, 2)}
    </pre>
  );
}
