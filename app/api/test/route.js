import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET() {
  try {
    const adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
    
    const { data: project } = await adminClient.from("projects").select("*").eq("id", "e98b1f29-0a79-4985-bc33-89e7fdd45ada").single();
    
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json({ error: err.message });
  }
}
