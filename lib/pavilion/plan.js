/** The Living Pavilion, in metres. x = east, z = south, y = up; the origin is the middle of the floor. */
export const ROOM = { width: 7.4, depth: 5.2, height: 3.2, wall: 0.25 };
export const WINDOW = { from: -3.52, to: 3.52, top: 2.98, bays: 5 };
export const DOOR = { from: -2.0, to: -0.95 }; // on the east wall, along z
export const EYE = [0.1, 1.65, -0.35]; // where the 360° panorama was taken

/** Furniture, in the order it arrives. `at` is the scroll position where a piece starts, 0..1. */
export const ASSEMBLY = {
  fluted: 0.265, curtain: 0.275, rug: 0.285, console: 0.3, art: 0.315, sofaBase: 0.32, table: 0.335, lamp: 0.35, lampGlow: 0.35,
  sofaSeats: 0.35, consoleDecor: 0.36, chairs: 0.37, sofaBacks: 0.375, decor: 0.39, plant: 0.4, pillows: 0.41,
};

/** Labels that appear while the materials settle, and stay as marks in the 360° view. */
export const MATERIALS = [
  { id: "walnut", name: "Fluted Walnut", detail: "American walnut, 42 mm flutes, matt oil", point: [0.35, 2.15, -2.54], show: [0.29, 0.36] },
  { id: "travertine", name: "Honed Travertine", detail: "Unfilled travertine, honed, 80 mm top", point: [-0.85, 0.37, 0.05], pin: [-1.45, 0.37, 0.42], show: [0.35, 0.415] },
  { id: "boucle", name: "Belgian Bouclé", detail: "Oat bouclé over feather-wrapped foam, piped seams", point: [-1.62, 0.43, -0.8], pin: [-3.3, 0.72, 0.19], show: [0.41, 0.485] },
  { id: "glazing", name: "Steel-framed glazing", detail: "Anodised black frames, clear double glazing", point: [0.72, 1.55, 2.7], show: null },
];

/** The same room for the floor plan radar (y = north). */
export const RADAR = {
  name: "Living Pavilion",
  rooms: [{ id: "pavilion", name: "Living Pavilion", rect: { x: -3.7, y: -2.6, w: 7.4, d: 5.2 }, camera: { x: EYE[0], y: -EYE[2] } }],
  doors: [
    { rooms: ["pavilion", "door"], x: 3.7, y: 1.475, width: 1.05, wall: "y" },
    { rooms: ["pavilion", "glass"], x: 0, y: -2.6, width: 7.04, wall: "x" },
  ],
};
