import { needsReview } from "@/lib/roomStatus";
import { STAGES, stageLabel } from "@/lib/stitchStages";

/** What a room's status is called, and how its light looks. */
export function roomStatus(room) {
  if (needsReview(room)) return { light: "ask", label: "Check Alignment" };
  if (room.status === "ready") return { light: "on", label: "Ready" };
  if (room.status === "failed") return { light: "ask", label: "Not Stitched" };
  if (room.status === "capturing") return { light: "off", label: "Needs Photos" };
  if (!room.stage || room.stage === "queued") return { light: "off", label: "In the Queue" };
  return { light: "busy", label: `${stageLabel(room.stage)} ${room.progress || 0}%` };
}

/** The status of a room in words, with a small light. */
export function StatusPill({ room, plain = false, percent = true, className = "" }) {
  const { light, label: full } = roomStatus(room);
  const label = percent ? full : full.replace(/ \d+%$/, "");
  return <span className={`pill ${plain ? "" : "glass"} ${className}`} data-light={light}><i aria-hidden="true" />{label}</span>;
}

/** One short line per room: orange when it is ready. */
export function RoomTicks({ rooms }) {
  if (!rooms.length) return null;
  return <span className="ticks" aria-hidden="true">{rooms.slice(0, 24).map((r) => <i key={r.id} data-light={roomStatus(r).light} />)}</span>;
}

/** The four steps of stitching as one line that fills up. */
export function StitchBar({ room }) {
  const at = Math.max(-1, STAGES.findIndex((s) => s.id === room.stage)), waiting = at < 0;
  return (
    <div className="stitch" role="progressbar" aria-label={`${room.title}: ${stageLabel(room.stage || "queued")}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={waiting ? 0 : room.progress || 0}>
      <i style={{ transform: `scaleX(${waiting ? 0 : (room.progress || 0) / 100})` }} />
    </div>
  );
}
