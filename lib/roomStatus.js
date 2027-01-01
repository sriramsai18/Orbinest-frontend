/**
 * Room (projects.status) helpers shared by the admin pages.
 *
 * The worker saves a finished panorama as "ready", or as "pending_alignment_review"
 * when some photos could not be aligned with confidence. Both have a panorama to
 * look at; only "ready" rooms are listed on the public tour and in the floorplan.
 */
export const NEEDS_REVIEW = "pending_alignment_review";

export function needsReview(room) {
  return room?.status === NEEDS_REVIEW;
}

export function isStitched(room) {
  return room?.status === "ready" || needsReview(room);
}
