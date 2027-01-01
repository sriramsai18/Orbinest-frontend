/**
 * The sample flat: four rooms modelled on a computer, so its plan, doorways
 * and sizes are exact. Positions are in metres on the plan: x = east, y = north.
 * Every panorama looks north in its centre, so a heading means the same thing
 * in every room.
 *
 * To show a real flat, pass the same shape with your own panoramas. Leave out
 * `rect` and `camera` if they were not measured: the radar, the dimensions and
 * the portals that need them are then not drawn.
 */
export const DEMO_FLAT = {
  name: "Sample Residence",
  rooms: [
    {
      id: "lounge", name: "Living Lounge", short: "Lounge",
      panorama: "/demo/lounge.webp",
      rect: { x: 0, y: 0, w: 7.32, d: 4.88 }, camera: { x: 3.75, y: 2.25 },
      view: { yaw: 4, pitch: -5 },
    },
    {
      id: "kitchen", name: "Modular Kitchen", short: "Kitchen",
      panorama: "/demo/kitchen.webp",
      rect: { x: 7.47, y: 0, w: 3.96, d: 3.35 }, camera: { x: 9.05, y: 1.7 },
      view: { yaw: 96, pitch: -5 },
    },
    {
      id: "suite", name: "Master Suite", short: "Suite",
      panorama: "/demo/suite.webp",
      rect: { x: 0, y: 5.03, w: 4.88, d: 4.27 }, camera: { x: 3.15, y: 6.75 },
      view: { yaw: -52, pitch: -6 },
    },
    {
      id: "balcony", name: "Sky Balcony", short: "Balcony",
      panorama: "/demo/balcony.webp", outdoor: true,
      rect: { x: 0, y: -1.98, w: 7.32, d: 1.83 }, camera: { x: 4.1, y: -1.05 },
      view: { yaw: -146, pitch: -3 },
    },
  ],
  // Centre of each doorway, its width, and the wall it is in.
  doors: [
    { rooms: ["lounge", "kitchen"], x: 7.395, y: 1.65, width: 1.2, wall: "y" },
    { rooms: ["lounge", "suite"], x: 3.85, y: 4.955, width: 1.0, wall: "x" },
    { rooms: ["lounge", "balcony"], x: 3.7, y: -0.075, width: 3.2, wall: "x" },
  ],
};
