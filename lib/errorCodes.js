/**
 * lib/errorCodes.js
 *
 * Centralized error code registry for Orbinest° V1.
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
  [ERR.CAPTURE_NO_GYROSCOPE]:       'This device doesn\'t have the motion sensors needed for guided capture. Please use a mobile phone with a gyroscope.',
  [ERR.CAPTURE_PERM_DENIED]:        'Camera and motion sensor access is required. Please allow access in your browser settings and try again.',
  [ERR.CAPTURE_STREAM_LOST]:        'The camera connection was lost. Your captured frames are saved safely.',
  [ERR.CAPTURE_STREAM_INIT_FAIL]:   'Could not start the camera. Please close other apps using the camera and try again.',
  [ERR.CAPTURE_OVERCONSTRAINED]:    'Your camera doesn\'t support the required resolution. Trying a lower resolution…',
  [ERR.CAPTURE_HTTPS_REQUIRED]:     'Camera and sensors require a secure connection (HTTPS). Please use HTTPS or localhost.',

  [ERR.SENSOR_DROPOUT]:             'Motion sensor signal lost. Please hold the device steady.',
  [ERR.SENSOR_NAN_VALUES]:          'Received invalid sensor data. Waiting for a clean reading…',

  [ERR.FRAME_BLOB_FAIL]:            'Frame capture failed. Will retry on next alignment.',
  [ERR.FRAME_CANVAS_TAINTED]:       'Could not process the camera image. Retrying…',
  [ERR.FRAME_SKIP_RETRY]:           'Frame skipped — will retry.',
  [ERR.FRAME_CONSECUTIVE_FAIL]:     'Multiple frames failed consecutively. Consider restarting the capture.',

  [ERR.UPLOAD_TIMEOUT]:             'Upload timed out. Retrying…',
  [ERR.UPLOAD_NETWORK_LOST]:        'Connection lost — uploads paused. They\'ll resume automatically when you\'re back online.',
  [ERR.UPLOAD_PARTIAL]:             'Some frames couldn\'t be uploaded. You can retry the failed ones.',
  [ERR.UPLOAD_FRAME_FAIL]:          'A frame failed to upload after multiple attempts.',
  [ERR.UPLOAD_AUTH_EXPIRED]:        'Your session expired. Please sign in again to continue.',

  [ERR.STITCH_DISPATCH_FAIL]:       'Frames saved, but the stitching service couldn\'t be reached. It can be retried from the dashboard.',
  [ERR.STITCH_WORKER_UNREACHABLE]:  'The processing server is not responding. Your capture is saved and will be processed automatically.',
  [ERR.STITCH_TIMEOUT]:             'Processing is taking longer than expected. Check the dashboard for status.',
  [ERR.STITCH_OOM]:                 'Processing ran out of memory. The system will retry at a lower resolution.',

  [ERR.VIEWER_WEBGL_CONTEXT_LOST]:  'Rendering paused — restoring…',
  [ERR.VIEWER_TEXTURE_LOAD_FAIL]:   'Could not load the panorama image. Please try refreshing.',
  [ERR.VIEWER_WEBXR_UNSUPPORTED]:   'VR mode is not supported on this device.',

  [ERR.UNKNOWN]:                    'Something went wrong. Your data is safe.',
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
