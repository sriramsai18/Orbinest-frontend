import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERS_PER_PAGE = 1000;
const MAX_PAGES = 50;

/**
 * Checks whether an email belongs to a registered user in Supabase Auth.
 * Only registered users are allowed to trigger a password reset email.
 */
async function findRegisteredUserByEmail(adminClient, normalizedEmail) {
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage: USERS_PER_PAGE,
    });

    if (error) {
      throw error;
    }

    const users = data?.users || [];
    const match = users.find(
      (user) => user.email && user.email.toLowerCase() === normalizedEmail
    );
    if (match) {
      return match;
    }

    if (users.length < USERS_PER_PAGE) {
      break;
    }
  }

  return null;
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !EMAIL_REGEX.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  try {
    const adminClient = createAdminClient();
    const user = await findRegisteredUserByEmail(adminClient, email);

    if (!user) {
      return NextResponse.json(
        { error: "No registered user found with this email address." },
        { status: 404 }
      );
    }

    return NextResponse.json({ registered: true });
  } catch (err) {
    console.error("[api/auth/reset-password] User lookup failed:", err);
    return NextResponse.json(
      { error: "Unable to verify account registration right now." },
      { status: 500 }
    );
  }
}
