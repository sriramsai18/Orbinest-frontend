/**
 * useCoBrowse.js
 * -------------
 * React hook for E-Visits (co-browsing / synchronized tours).
 * Per Section 5.6 of master_prompt_v1.md
 *
 * Supports both WebSocket (if available) and polling fallback.
 * Throttles to 10 Hz per Section 6.3.
 */

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * @typedef {Object} CoBrowseState
 * @property {string} sessionId - Current session ID
 * @property {'disconnected' | 'connecting' | 'connected' | 'reconnecting'} connectionStatus
 * @property {'host' | 'guest' | null} role - User's role in session
 * @property {number} participantCount - Number of participants
 * @property {Object|null} cameraState - Current camera state { yaw, pitch, fov }
 */

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 16000, 30000]; // Exponential backoff
const SYNC_INTERVAL_MS = 100; // 10 Hz
const POLL_INTERVAL_MS = 500; // Fallback polling at 2 Hz for guests

/**
 * useCoBrowse
 * ----------
 * Hook for managing co-browsing session and camera synchronization.
 *
 * @param {Object} props
 * @param {string} props.captureId - The capture/tour ID
 * @param {Function} props.onCameraUpdate - Callback when receiving camera updates from host
 * @param {Function} props.onParticipantChange - Callback when participant count changes
 */
export function useCoBrowse({ captureId, onCameraUpdate, onParticipantChange }) {
  const [state, setState] = useState({
    sessionId: null,
    connectionStatus: "disconnected",
    role: null,
    participantCount: 0,
    cameraState: null,
  });

  const reconnectAttemptRef = useRef(0);
  const syncIntervalRef = useRef(null);
  const pollIntervalRef = useRef(null);
  const lastBroadcastRef = useRef(0);
  const isHostRef = useRef(false);
  const sessionIdRef = useRef(null);
  // Mirror state into a ref so long-lived intervals (poll, sync) read the
  // *current* role/connectionStatus instead of the value captured at the
  // render where the interval was started. Without this, guests join with
  // role=null captured into the closure and the poll exits on its first
  // guard — guests never receive camera updates.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  /**
   * Create a new co-browse session (host)
   */
  const createSession = useCallback(async () => {
    try {
      setState((s) => ({ ...s, connectionStatus: "connecting" }));

      const response = await fetch(`/api/captures/${captureId}/cobrowse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        throw new Error("Failed to create session");
      }

      const data = await response.json();
      sessionIdRef.current = data.session_id;
      isHostRef.current = true;

      setState((s) => ({
        ...s,
        sessionId: data.session_id,
        connectionStatus: "connected",
        role: "host",
        participantCount: 1,
      }));

      // Start sync interval for host
      startSyncInterval();

      return data.session_id;
    } catch (err) {
      console.error("[CoBrowse] Failed to create session:", err);
      setState((s) => ({ ...s, connectionStatus: "disconnected" }));
      return null;
    }
  }, [captureId]);

  /**
   * Join an existing session (guest)
   */
  const joinSession = useCallback(async (sessionId) => {
    try {
      setState((s) => ({ ...s, connectionStatus: "connecting" }));

      const response = await fetch(`/api/captures/${captureId}/cobrowse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", session_id: sessionId }),
      });

      if (!response.ok) {
        throw new Error("Failed to join session");
      }

      const data = await response.json();
      sessionIdRef.current = sessionId;
      isHostRef.current = false;

      setState((s) => ({
        ...s,
        sessionId,
        connectionStatus: "connected",
        role: "guest",
        participantCount: data.participant_count || 1,
      }));

      // Start polling for guest
      startPollInterval();

      return true;
    } catch (err) {
      console.error("[CoBrowse] Failed to join session:", err);
      setState((s) => ({ ...s, connectionStatus: "disconnected" }));
      return false;
    }
  }, [captureId]);

  /**
   * Leave current session
   */
  const leaveSession = useCallback(async () => {
    if (!sessionIdRef.current) return;

    try {
      await fetch(`/api/captures/${captureId}/cobrowse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "leave", session_id: sessionIdRef.current }),
      });
    } catch (err) {
      console.warn("[CoBrowse] Failed to notify leave:", err);
    }

    stopSyncInterval();
    stopPollInterval();

    sessionIdRef.current = null;
    isHostRef.current = false;
    reconnectAttemptRef.current = 0;

    setState((s) => ({
      ...s,
      sessionId: null,
      connectionStatus: "disconnected",
      role: null,
      participantCount: 0,
    }));
  }, [captureId]);

  /**
   * Broadcast camera state (host only)
   */
  const broadcastCamera = useCallback((cameraState) => {
    if (stateRef.current.role !== "host" || !sessionIdRef.current) return;

    const now = Date.now();
    if (now - lastBroadcastRef.current < SYNC_INTERVAL_MS) return;
    lastBroadcastRef.current = now;

    // Store locally for immediate feedback
    setState((s) => ({ ...s, cameraState }));

    // Send to server
    fetch(`/api/captures/${captureId}/cobrowse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "broadcast_camera",
        session_id: sessionIdRef.current,
        camera_state: cameraState,
      }),
    }).catch((err) => {
      console.warn("[CoBrowse] Failed to broadcast camera:", err);
    });
  }, [captureId]);

  /**
   * Start sync interval for host (10 Hz)
   */
  function startSyncInterval() {
    stopSyncInterval();
    // Host doesn't need to poll - camera state is updated directly
  }

  /**
   * Stop sync interval
   */
  function stopSyncInterval() {
    if (syncIntervalRef.current) {
      clearInterval(syncIntervalRef.current);
      syncIntervalRef.current = null;
    }
  }

  /**
   * Start polling interval for guest
   */
  function startPollInterval() {
    stopPollInterval();

    pollIntervalRef.current = setInterval(async () => {
      // Read role/connectionStatus from the ref so we see the current values,
      // not the ones captured at the render where this interval was started.
      if (!sessionIdRef.current || stateRef.current.role !== "guest") return;

      try {
        const response = await fetch(
          `/api/captures/${captureId}/cobrowse?session_id=${sessionIdRef.current}`
        );

        if (!response.ok) {
          throw new Error("Poll failed");
        }

        const data = await response.json();

        if (data.camera_state && stateRef.current.connectionStatus === "connected") {
          setState((s) => ({ ...s, cameraState: data.camera_state }));
          onCameraUpdate?.(data.camera_state);
        }

        if (data.participant_count !== undefined) {
          setState((s) => ({ ...s, participantCount: data.participant_count }));
          onParticipantChange?.(data.participant_count);
        }
      } catch (err) {
        console.warn("[CoBrowse] Poll failed:", err);
      }
    }, POLL_INTERVAL_MS);
  }

  /**
   * Stop polling interval
   */
  function stopPollInterval() {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }

  /**
   * Attempt reconnection with exponential backoff
   */
  const attemptReconnect = useCallback(async () => {
    if (reconnectAttemptRef.current >= RECONNECT_DELAYS.length) {
      setState((s) => ({ ...s, connectionStatus: "disconnected" }));
      return;
    }

    setState((s) => ({ ...s, connectionStatus: "reconnecting" }));

    const delay = RECONNECT_DELAYS[reconnectAttemptRef.current];
    reconnectAttemptRef.current++;

    await new Promise((resolve) => setTimeout(resolve, delay));

    if (isHostRef.current && sessionIdRef.current) {
      // Host tries to restore session
      try {
        const response = await fetch(
          `/api/captures/${captureId}/cobrowse?session_id=${sessionIdRef.current}`
        );
        if (response.ok) {
          setState((s) => ({ ...s, connectionStatus: "connected" }));
          reconnectAttemptRef.current = 0;
          return;
        }
      } catch (err) {
        console.warn("[CoBrowse] Reconnect probe failed:", err);
      }
      // Schedule the next attempt via setTimeout so retries don't chain
      // off the previous failed fetch's promise — keeps state coherent
      // and avoids deeply nested promise chains when the server is down.
      setTimeout(() => attemptReconnect(), 0);
    } else if (sessionIdRef.current) {
      await joinSession(sessionIdRef.current);
    }
  }, [captureId, joinSession]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopSyncInterval();
      stopPollInterval();
      if (sessionIdRef.current) {
        leaveSession();
      }
    };
  }, [leaveSession]);

  return {
    ...state,
    createSession,
    joinSession,
    leaveSession,
    broadcastCamera,
    reconnect: attemptReconnect,
  };
}

/**
 * useCoBrowseCamera
 * -----------------
 * Hook that syncs camera state between host and guest with interpolation.
 */
export function useCoBrowseCamera(coBrowseState, focusOn, initialView) {
  const [interpolatedCamera, setInterpolatedCamera] = useState(initialView || { yaw: 0, pitch: 0, fov: 75 });
  const animationFrameRef = useRef(null);
  const targetRef = useRef(null);

  // Update target when receiving camera state
  useEffect(() => {
    if (coBrowseState.role === "guest" && coBrowseState.cameraState) {
      targetRef.current = coBrowseState.cameraState;
    }
  }, [coBrowseState.role, coBrowseState.cameraState]);

  // Interpolate to target
  useEffect(() => {
    if (coBrowseState.role !== "guest" || !targetRef.current) return;

    function animate() {
      const target = targetRef.current;
      if (!target) return;

      setInterpolatedCamera((current) => {
        const lerpFactor = 0.15; // Smooth interpolation

        const newYaw = current.yaw + (target.yaw - current.yaw) * lerpFactor;
        const newPitch = current.pitch + (target.pitch - current.pitch) * lerpFactor;
        const newFov = current.fov + (target.fov - current.fov) * lerpFactor;

        // Apply to viewer
        focusOn?.(newPitch, newYaw, newFov);

        return { yaw: newYaw, pitch: newPitch, fov: newFov };
      });

      animationFrameRef.current = requestAnimationFrame(animate);
    }

    animationFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [coBrowseState.role, focusOn]);

  return interpolatedCamera;
}

export default useCoBrowse;
