/** What the stitcher is doing (projects.stage), in the words people see. */
export const STAGES = [
  { id: "features", label: "Feature Extraction", detail: "Finding the same corners and edges in neighbouring photos" },
  { id: "alignment", label: "Alignment", detail: "Working out where each photo points" },
  { id: "blending", label: "Blending", detail: "Evening out light and hiding the seams" },
  { id: "ready", label: "Ready", detail: "The room is finished" },
];
export const stageLabel = (id) => (id === "queued" ? "Waiting for the stitcher" : STAGES.find((s) => s.id === id)?.label || "Stitching");
