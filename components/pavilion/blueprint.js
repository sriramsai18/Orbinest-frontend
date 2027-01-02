import * as THREE from "three";
import { DOOR, ROOM, WINDOW } from "@/lib/pavilion/plan";

const ORANGE = "#F97316", PAPER = "#09090B", INK = "#F4F4F5", QUIET = "#A1A1AA";
export const SHEET = { width: 11.6, depth: 9.2 }; // metres of drawing around the room

/** The floor plan as a CAD sheet, drawn to scale. */
export function drawBlueprint(resolution = 4096) {
  const canvas = document.createElement("canvas");
  const s = resolution / SHEET.width;
  canvas.width = resolution;
  canvas.height = Math.round(SHEET.depth * s);
  const g = canvas.getContext("2d");
  const X = (x) => (x + SHEET.width / 2) * s, Y = (z) => (z + SHEET.depth / 2) * s;
  const px = s / 353; // line width of one pixel on a 4096 sheet
  const line = (x0, z0, x1, z1, color = INK, width = 2, dash) => {
    g.strokeStyle = color; g.lineWidth = width * px; g.setLineDash(dash ? dash.map((d) => d * px) : []);
    g.beginPath(); g.moveTo(X(x0), Y(z0)); g.lineTo(X(x1), Y(z1)); g.stroke();
  };
  const text = (label, x, z, size, color = INK, { align = "center", turn = 0, weight = 400, gap = 0.06 } = {}) => {
    g.save(); g.translate(X(x), Y(z)); g.rotate(turn);
    g.font = `${weight} ${size * s}px "Viewer Mono", "JetBrains Mono", ui-monospace, monospace`;
    if ("letterSpacing" in g) g.letterSpacing = `${size * s * gap}px`;
    g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = color; g.fillText(label, 0, 0); g.restore();
  };
  g.fillStyle = PAPER;
  g.fillRect(0, 0, canvas.width, canvas.height);
  // drafting grid
  for (let x = -5.5; x <= 5.5; x += 0.5) line(x, -4.6, x, 4.6, x % 1 ? "rgba(244,244,245,0.028)" : "rgba(244,244,245,0.055)", 1.2);
  for (let z = -4.5; z <= 4.5; z += 0.5) line(-5.8, z, 5.8, z, z % 1 ? "rgba(244,244,245,0.028)" : "rgba(244,244,245,0.055)", 1.2);

  const hx = ROOM.width / 2, hz = ROOM.depth / 2, w = ROOM.wall;
  // walls, hatched
  const walls = [
    [-hx - w, -hz - w, hx + w, -hz], [-hx - w, -hz, -hx, hz + w], [hx, -hz, hx + w, DOOR.from], [hx, DOOR.to, hx + w, hz + w],
    [-hx, hz, WINDOW.from, hz + w], [WINDOW.to, hz, hx, hz + w],
  ];
  walls.forEach(([x0, z0, x1, z1]) => {
    g.save();
    g.beginPath(); g.rect(X(x0), Y(z0), (x1 - x0) * s, (z1 - z0) * s); g.clip();
    g.fillStyle = "#131316"; g.fillRect(X(x0), Y(z0), (x1 - x0) * s, (z1 - z0) * s);
    for (let k = x0 + z0 - 10; k < x1 + z1 + 10; k += 0.075) line(k - z0, z0, k - z1, z1, "rgba(249,115,22,0.5)", 1.5);
    g.restore();
  });
  const outline = (pts, width, color) => { g.strokeStyle = color; g.lineWidth = width * px; g.setLineDash([]); g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.stroke(); };
  outline([[hx, DOOR.from], [hx, -hz], [-hx, -hz], [-hx, hz], [WINDOW.from, hz], [WINDOW.from, hz + w], [-hx - w, hz + w], [-hx - w, -hz - w], [hx + w, -hz - w], [hx + w, DOOR.from], [hx, DOOR.from]], 4, INK);
  outline([[hx, DOOR.to], [hx, hz], [WINDOW.to, hz], [WINDOW.to, hz + w], [hx + w, hz + w], [hx + w, DOOR.to], [hx, DOOR.to]], 4, INK);
  // glazing with its bays
  const zg = hz + 0.16;
  [-0.05, 0, 0.05].forEach((d) => line(WINDOW.from, zg + d, WINDOW.to, zg + d, d ? INK : ORANGE, d ? 1.8 : 1.4));
  for (let i = 0; i <= WINDOW.bays; i++) { const x = WINDOW.from + ((WINDOW.to - WINDOW.from) * i) / WINDOW.bays; line(x, zg - 0.09, x, zg + 0.09, INK, 5); }
  // pivot door and its swing
  const leaf = DOOR.to - DOOR.from;
  line(hx, DOOR.from, hx - leaf, DOOR.from, INK, 3);
  g.strokeStyle = QUIET; g.lineWidth = 1.4 * px; g.setLineDash([10 * px, 8 * px]); g.beginPath(); g.arc(X(hx), Y(DOOR.from), leaf * s, Math.PI / 2, Math.PI); g.stroke(); g.setLineDash([]);
  // furniture, dashed
  const ghost = (x, z, a, b, r = 0.08) => { g.strokeStyle = "rgba(161,161,170,0.55)"; g.lineWidth = 1.5 * px; g.setLineDash([12 * px, 9 * px]); g.beginPath(); g.roundRect(X(x), Y(z), a * s, b * s, r * s); g.stroke(); g.setLineDash([]); };
  ghost(-3.42, -1.72, 1.08, 3.34); ghost(-2.34, -1.72, 0.86, 1.03); ghost(-1.45, -0.3, 0.86, 1.36, 0.16); ghost(-2.75, -1.45, 3.6, 3.0, 0.02); ghost(-1.75, -2.54, 3.3, 0.44, 0.01);
  [[0.98, 1.12], [1.28, -0.42]].forEach(([x, z]) => { g.strokeStyle = "rgba(161,161,170,0.55)"; g.lineWidth = 1.5 * px; g.setLineDash([12 * px, 9 * px]); g.beginPath(); g.arc(X(x), Y(z), 0.4 * s, 0, 7); g.stroke(); });
  // dimensions
  const dim = (x0, z0, x1, z1, label, side) => {
    const flat = z0 === z1;
    line(x0, z0, x1, z1, ORANGE, 1.8);
    [[x0, z0], [x1, z1]].forEach(([x, z]) => {
      line(x - 0.055, z + 0.055, x + 0.055, z - 0.055, ORANGE, 3.5);
      if (flat) line(x, z - 0.14, x, z + 0.14, ORANGE, 1.4); else line(x - 0.14, z, x + 0.14, z, ORANGE, 1.4);
    });
    if (flat) text(label, (x0 + x1) / 2, z0 + side * 0.17, 0.13, ORANGE); else text(label, x0 + side * 0.17, (z0 + z1) / 2, 0.13, ORANGE, { turn: -Math.PI / 2 });
  };
  dim(-hx, -3.35, hx, -3.35, "7400", -1); dim(-4.5, -hz, -4.5, hz, "5200", -1);
  const bay = (WINDOW.to - WINDOW.from) / WINDOW.bays;
  for (let i = 0; i < WINDOW.bays; i++) dim(WINDOW.from + bay * i, 3.3, WINDOW.from + bay * (i + 1), 3.3, "1408", 1);
  dim(4.5, DOOR.from, 4.5, DOOR.to, "1050", 1); dim(4.5, DOOR.to, 4.5, hz, "3550", 1); dim(4.5, -hz, 4.5, DOOR.from, "600", 1);
  text("LIVING PAVILION // 7.4m × 5.2m", 0.42, 2.12, 0.19, INK, { weight: 500 });
  text("CLG +3.20  ·  38.5 m²", 0.42, 2.4, 0.115, QUIET);
  text("PLAN 1:50", -5.55, 4.25, 0.12, QUIET, { align: "left" });
  // north point
  g.strokeStyle = QUIET; g.lineWidth = 1.8 * px; g.beginPath(); g.arc(X(5.2), Y(3.95), 0.24 * s, 0, 7); g.stroke();
  g.fillStyle = ORANGE; g.beginPath(); g.moveTo(X(5.2), Y(3.71)); g.lineTo(X(5.11), Y(4.05)); g.lineTo(X(5.2), Y(3.99)); g.fill(); text("N", 5.2, 3.55, 0.13, QUIET);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
