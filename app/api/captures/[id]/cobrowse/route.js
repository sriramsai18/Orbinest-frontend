import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// In-memory session store (use Redis in production)
const sessions = new Map();

/**
 * GET /api/captures/[id]/cobrowse
 *
 * Polling endpoint for guests to get camera state updates.
 * Per Section 5.6 of master_prompt_v1.md
 */
export async function GET(request, { params }) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("session_id");

  if (!sessionId) {
    return NextResponse.json({ error: "session_id required" }, { status: 400 });
  }

  const session = sessions.get(sessionId);

  if (!session || session.capture_id !== id) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json({
    camera_state: session.camera_state,
    participant_count: session.participants.size,
    host_id: session.host_id,
  });
}

/**
 * POST /api/captures/[id]/cobrowse
 *
 * Create, join, leave, or broadcast to a co-browse session.
 * Per Section 5.6 of master_prompt_v1.md
 */
export async function POST(request, { params }) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const body = await request.json();
  const { action, session_id, camera_state } = body;

  switch (action) {
    case "create": {
      // Create new session
      const sessionId = `cobrowse_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

      const session = {
        capture_id: id,
        host_id: user.id,
        participants: new Set([user.id]),
        camera_state: { yaw: 0, pitch: 0, fov: 75 },
        created_at: Date.now(),
      };

      sessions.set(sessionId, session);

      return NextResponse.json({
        session_id: sessionId,
        participant_count: 1,
      });
    }

    case "join": {
      // Join existing session
      if (!session_id) {
        return NextResponse.json({ error: "session_id required" }, { status: 400 });
      }

      const session = sessions.get(session_id);

      if (!session || session.capture_id !== id) {
        return NextResponse.json({ error: "Session not found" }, { status: 404 });
      }

      session.participants.add(user.id);

      return NextResponse.json({
        session_id,
        participant_count: session.participants.size,
        camera_state: session.camera_state,
      });
    }

    case "leave": {
      // Leave session
      if (!session_id) {
        return NextResponse.json({ error: "session_id required" }, { status: 400 });
      }

      const session = sessions.get(session_id);

      if (session) {
        session.participants.delete(user.id);

        // Clean up empty sessions after 5 minutes
        if (session.participants.size === 0) {
          setTimeout(() => {
            const s = sessions.get(session_id);
            if (s && s.participants.size === 0) {
              sessions.delete(session_id);
            }
          }, 5 * 60 * 1000);
        }

        // If host leaves, promote first participant or close
        if (session.host_id === user.id && session.participants.size > 0) {
          const newHost = session.participants.values().next().value;
          session.host_id = newHost;
        }
      }

      return NextResponse.json({ success: true });
    }

    case "broadcast_camera": {
      // Host broadcasts camera state
      if (!session_id) {
        return NextResponse.json({ error: "session_id required" }, { status: 400 });
      }

      const session = sessions.get(session_id);

      if (!session) {
        return NextResponse.json({ error: "Session not found" }, { status: 404 });
      }

      // Only host can broadcast
      if (session.host_id !== user.id) {
        return NextResponse.json({ error: "Only host can broadcast camera" }, { status: 403 });
      }

      // Validate camera state
      if (!camera_state ||
          typeof camera_state.yaw !== "number" ||
          typeof camera_state.pitch !== "number") {
        return NextResponse.json({ error: "Invalid camera_state" }, { status: 400 });
      }

      // Clamp values
      session.camera_state = {
        yaw: Math.max(-180, Math.min(180, camera_state.yaw)),
        pitch: Math.max(-80, Math.min(80, camera_state.pitch)),
        fov: Math.max(30, Math.min(120, camera_state.fov || 75)),
      };

      return NextResponse.json({
        session_id,
        participant_count: session.participants.size,
      });
    }

    default:
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }
}
