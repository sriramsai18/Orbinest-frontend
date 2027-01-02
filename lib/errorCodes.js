/**
 * lib/errorCodes.js
 *
 * Error codes of Orbinest°, and the words people see for each.
 * Every user-facing error gets a unique code for support/debugging (§6.7.5).
 * Each code maps to a non-technical message suitable for display.
 */

export const ERR = Object.freeze({
  // ── Capture: Hardware & Permissions ────────────────────────────────
  CAPTURE_NO_GYROSCOPE:       'ERR_CAPTURE_NO_GYROSCOPE',
  CAPTURE_PERM_DENIED:        'ERR_CAPTURE_PERM_DENIED',
  CAPTURE_STREAM_LOST:        'ERR_CAPTURE_STREAM_LOST',
  CAPTURE_STREAM_INIT_FAIL:   'ERR_CAPTURE_STREAM_INIT_FAIL',
  CAPTURE_OVERCONSTRAINED:    'ERR_CAPTURE_OVERCONSTRAINED',
  CAPTURE_HTTPS_REQUIRED:     'ERR_CAPTURE_HTTPS_REQUIRED',

  // ── Capture: Sensor ───────────────────────────────────────────────
  SENSOR_DROPOUT:             'ERR_SENSOR_DROPOUT',
  SENSOR_NAN_VALUES:          'ERR_SENSOR_NAN_VALUES',

  // ── Capture: Frame Acquisition ────────────────────────────────────
  FRAME_BLOB_FAIL:            'ERR_FRAME_BLOB_FAIL',
  FRAME_CANVAS_TAINTED:       'ERR_FRAME_CANVAS_TAINTED',
  FRAME_SKIP_RETRY:           'ERR_FRAME_SKIP_RETRY',
  FRAME_CONSECUTIVE_FAIL:     'ERR_FRAME_CONSECUTIVE_FAIL',

  // ── Upload ────────────────────────────────────────────────────────
  UPLOAD_TIMEOUT:             'ERR_UPLOAD_TIMEOUT',
  UPLOAD_NETWORK_LOST:        'ERR_UPLOAD_NETWORK_LOST',
  UPLOAD_PARTIAL:             'ERR_UPLOAD_PARTIAL',
  UPLOAD_FRAME_FAIL:          'ERR_UPLOAD_FRAME_FAIL',
  UPLOAD_AUTH_EXPIRED:        'ERR_UPLOAD_AUTH_EXPIRED',

  // ── Stitch Worker ─────────────────────────────────────────────────
  STITCH_DISPATCH_FAIL:       'ERR_STITCH_DISPATCH_FAIL',
  STITCH_WORKER_UNREACHABLE:  'ERR_STITCH_WORKER_UNREACHABLE',
  STITCH_TIMEOUT:             'ERR_STITCH_TIMEOUT',
  STITCH_OOM:                 'ERR_STITCH_OOM',

  // ── Viewer ────────────────────────────────────────────────────────
  VIEWER_WEBGL_CONTEXT_LOST:  'ERR_VIEWER_WEBGL_CONTEXT_LOST',
  VIEWER_TEXTURE_LOAD_FAIL:   'ERR_VIEWER_TEXTURE_LOAD_FAIL',
  VIEWER_WEBXR_UNSUPPORTED:   'ERR_VIEWER_WEBXR_UNSUPPORTED',

  // ── General ───────────────────────────────────────────────────────
  UNKNOWN:                    'ERR_UNKNOWN',
});

/**
 * Map error codes to user-friendly messages.
 * These are plain-language descriptions per §6.7 — never show stack traces.
 */
const USER_MESSAGES = {
  [ERR.CAPTURE_NO_GYROSCOPE]: "This device has no motion sensor. Capture the room with a phone.",
  [ERR.CAPTURE_PERM_DENIED]: "Camera and motion access are off. Allow both in your browser settings, then try again.",
  [ERR.CAPTURE_STREAM_LOST]: "The camera stopped. The photos you took are still here.",
  [ERR.CAPTURE_STREAM_INIT_FAIL]: "The camera did not start. Close other apps that use it, then try again.",
  [ERR.CAPTURE_OVERCONSTRAINED]: "This camera needs a lower resolution. Trying again.",
  [ERR.CAPTURE_HTTPS_REQUIRED]: "Browsers only open the camera on a secure page. Use an https address, or localhost.",
  [ERR.SENSOR_DROPOUT]: "The motion sensor went quiet. Hold the phone still for a moment.",
  [ERR.SENSOR_NAN_VALUES]: "Waiting for the motion sensor.",
  [ERR.FRAME_BLOB_FAIL]: "That photo did not save. Aim at the same point again.",
  [ERR.FRAME_CANVAS_TAINTED]: "That photo did not save. Aim at the same point again.",
  [ERR.FRAME_SKIP_RETRY]: "That photo was skipped. Aim at the same point again.",
  [ERR.FRAME_CONSECUTIVE_FAIL]: "Several photos in a row did not save. Restart the capture.",
  [ERR.UPLOAD_TIMEOUT]: "The upload is slow. Trying again.",
  [ERR.UPLOAD_NETWORK_LOST]: "You are offline. Keep this page open and the upload will go on when you are back.",
  [ERR.UPLOAD_PARTIAL]: "Some photos did not arrive. Send them again.",
  [ERR.UPLOAD_FRAME_FAIL]: "A photo did not arrive. Send it again.",
  [ERR.UPLOAD_AUTH_EXPIRED]: "Your sign-in ran out. Sign in again in another tab, then come back and press Start Stitch.",
  [ERR.STITCH_DISPATCH_FAIL]: "Your photos are saved, but the room could not be queued. Try again from the project page.",
  [ERR.STITCH_WORKER_UNREACHABLE]: "Your photos are saved. Stitching starts when the stitcher is switched on.",
  [ERR.STITCH_TIMEOUT]: "This room is taking longer than usual. The project page shows when it is done.",
  [ERR.STITCH_OOM]: "The stitcher ran out of memory on this room.",
  [ERR.VIEWER_WEBGL_CONTEXT_LOST]: "The view paused. It will be back in a moment.",
  [ERR.VIEWER_TEXTURE_LOAD_FAIL]: "The panorama did not load. Refresh the page.",
  [ERR.VIEWER_WEBXR_UNSUPPORTED]: "This device cannot show VR.",
  [ERR.UNKNOWN]: "Something went wrong. Try again.",
};

/**
 * Get a user-friendly message for an error code.
 * @param {string} code - One of the ERR.* constants.
 * @returns {string}
 */
export function getUserMessage(code) {
  return USER_MESSAGES[code] ?? USER_MESSAGES[ERR.UNKNOWN];
}

/**
 * Create a structured error log entry for telemetry.
 * @param {string} code
 * @param {Object} [context]
 * @returns {Object}
 */
export function createErrorEvent(code, context = {}) {
  return {
    code,
    message: getUserMessage(code),
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'SSR',
    url: typeof window !== 'undefined' ? window.location.href : '',
    ...context,
  };
}
