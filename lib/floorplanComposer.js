/**
 * floorplanComposer.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Multi-room architectural 2D floorplan generator for Orbinest° / Livnest-360.
 *
 * Takes a property project (flat/house) and all its captured rooms, computes
 * an architectural spatial layout with shared walls and door openings, and
 * renders a responsive, interactive SVG blueprint suitable for:
 *   1. Floorplan mini-map overlay inside the 360° tour (Google Street View style)
 *   2. High-res architectural floorplan export & client presentation
 *   3. Authoring workspace & property project showcase
 */

// ─── Standard BHK Typology Configurations ────────────────────────────────────
// 1BHK = 1 Bedroom + 1 Hall + 1 Kitchen
// 2BHK = 2 Bedrooms (Master + Bed 2) + 1 Hall + 1 Kitchen
// 3BHK = 3 Bedrooms (Master + Bed 2 + Bed 3) + 1 Hall + 1 Kitchen
// 4BHK = 4 Bedrooms (Master + Bed 2 + Bed 3 + Bed 4) + 1 Hall + 1 Kitchen
// Villa = 4-5+ Bedrooms + Grand Hall + Kitchen + Dining + Foyer + Terrace/Lawn
export const BHK_CONFIGS = {
  Studio: {
    label: "Studio Apartment",
    expectedBedrooms: 0,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "350 - 550 sq ft",
    roomSuggestions: ["Studio Living / Bed Space", "Open Kitchenette", "Bathroom", "Balcony"],
  },
  "1BHK": {
    label: "1 BHK Residence (1B + 1H + 1K)",
    expectedBedrooms: 1,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "550 - 750 sq ft",
    roomSuggestions: ["Living Room (Hall)", "Kitchen", "Master Bedroom", "Bathroom", "Balcony"],
  },
  "2BHK": {
    label: "2 BHK Residence (2B + 1H + 1K)",
    expectedBedrooms: 2,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "850 - 1,200 sq ft",
    roomSuggestions: ["Living Room (Hall)", "Kitchen & Utility", "Master Bedroom", "Bedroom 2", "Attached Bath", "Common Bath", "Balcony"],
  },
  "3BHK": {
    label: "3 BHK Residence (3B + 1H + 1K)",
    expectedBedrooms: 3,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "1,350 - 1,950 sq ft",
    roomSuggestions: ["Living & Dining Hall", "Modular Kitchen", "Master Bedroom", "Bedroom 2", "Bedroom 3 (Guest / Kids)", "Master Bath", "Common Bath", "Balcony"],
  },
  "4BHK": {
    label: "4 BHK Residence (4B + 1H + 1K)",
    expectedBedrooms: 4,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "2,200 - 3,200 sq ft",
    roomSuggestions: ["Grand Living Hall", "Formal Dining Room", "Gourmet Kitchen", "Master Bedroom Suite", "Bedroom 2", "Bedroom 3", "Bedroom 4 (Study / Guest)", "Ensuite Bathrooms", "Balcony Terrace"],
  },
  Villa: {
    label: "Luxury Villa (4-5+ Beds + Lawns)",
    expectedBedrooms: 5,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "3,500 - 7,000+ sq ft",
    roomSuggestions: ["Grand Living Hall", "Formal Dining", "Chef's Kitchen", "Master Suite", "Bedroom 2", "Bedroom 3", "Bedroom 4", "Bedroom 5 (Guest Suite)", "Family Lounge / Foyer", "Private Terrace / Deck"],
  },
  Penthouse: {
    label: "Premium Penthouse",
    expectedBedrooms: 3,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "2,500 - 5,000 sq ft",
    roomSuggestions: ["Sky Lounge & Living", "Dining & Bar", "Designer Kitchen", "Master Penthouse Suite", "Bedroom 2", "Bedroom 3", "Panoramic Open Terrace"],
  },
  Duplex: {
    label: "Luxury Duplex",
    expectedBedrooms: 3,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "2,000 - 3,800 sq ft",
    roomSuggestions: ["Lower Level Living Hall", "Dining & Kitchen", "Upper Family Lounge", "Master Bedroom", "Bedroom 2", "Bedroom 3", "Balconies"],
  },
  Office: {
    label: "Bespoke Office Suite",
    expectedBedrooms: 0,
    expectedHalls: 1,
    expectedKitchens: 1,
    typicalArea: "1,000 - 5,000 sq ft",
    roomSuggestions: ["Reception / Foyer", "Main Work Hall", "Executive Cabin", "Conference Room", "Pantry / Cafe"],
  },
  Commercial: {
    label: "Commercial Space",
    expectedBedrooms: 0,
    expectedHalls: 1,
    expectedKitchens: 0,
    typicalArea: "800 - 10,000 sq ft",
    roomSuggestions: ["Main Showroom / Floor", "Client Lounge", "Back Office", "Storage / Utility"],
  },
};

/**
 * Check BHK completion status for a project
 * @param {string} propertyType
 * @param {Array} rooms
 * @returns {Object}
 */
export function getBhkCompletionStatus(propertyType = "2BHK", rooms = []) {
  const config = BHK_CONFIGS[propertyType] || BHK_CONFIGS["2BHK"];
  const readyRooms = rooms.filter((r) => r.status === "ready");

  let bedroomsCount = 0;
  let hallsCount = 0;
  let kitchensCount = 0;
  let bathsCount = 0;
  let balconiesCount = 0;

  readyRooms.forEach((r) => {
    const type = classifyRoomType(r);
    if (["master", "bedroom", "guest"].includes(type)) bedroomsCount++;
    else if (["living", "hall", "foyer"].includes(type)) hallsCount++;
    else if (["kitchen", "dining"].includes(type)) kitchensCount++;
    else if (["bath", "toilet"].includes(type)) bathsCount++;
    else if (["balcony", "terrace"].includes(type)) balconiesCount++;
  });

  const isBhkComplete =
    bedroomsCount >= config.expectedBedrooms &&
    hallsCount >= config.expectedHalls &&
    kitchensCount >= config.expectedKitchens;

  return {
    propertyType,
    config,
    bedroomsCount,
    hallsCount,
    kitchensCount,
    bathsCount,
    balconiesCount,
    totalReady: readyRooms.length,
    isBhkComplete,
    summary: `${bedroomsCount}B + ${hallsCount}H + ${kitchensCount}K (${readyRooms.length} room${readyRooms.length !== 1 ? "s" : ""} total)`,
  };
}

/**
 * Floorplans are hidden. This composer fills in typical sizes for rooms nobody
 * measured and guesses how rooms connect, so its drawing and its total area are
 * not facts about the home. Turn this on only when every room has real
 * measurements.
 */
export const FLOORPLANS_ENABLED = false;

/**
 * The area somebody typed in, or null if the floorplan generator replaced it
 * with its own guess (it always sets floorplan_data when it does).
 */
export function enteredArea(propertyProject) {
  return propertyProject?.floorplan_data ? null : propertyProject?.total_area_sqft || null;
}

// Standard realistic default room dimensions (in feet) if depth-derived dims are missing
const DEFAULT_ROOM_SPECS = {
  living:   { w: 16.0, l: 13.0, label: "Living Room (Hall)", category: "social",   color: "#1F1C18" },
  hall:     { w: 15.0, l: 12.0, label: "Living Hall",        category: "social",   color: "#1F1C18" },
  dining:   { w: 12.0, l: 10.0, label: "Dining Area",        category: "social",   color: "#1E1C1A" },
  kitchen:  { w: 10.5, l: 8.5,  label: "Kitchen",            category: "utility",  color: "#1B1917" },
  master:   { w: 14.5, l: 12.5, label: "Master Bedroom",     category: "private",  color: "#1C1B20" },
  bedroom:  { w: 12.5, l: 11.0, label: "Bedroom",            category: "private",  color: "#1A1A22" },
  guest:    { w: 11.5, l: 10.0, label: "Guest Bedroom",      category: "private",  color: "#1A1B20" },
  bath:     { w: 7.5,  l: 5.5,  label: "Bathroom",           category: "bath",     color: "#161B1E" },
  toilet:   { w: 6.5,  l: 5.0,  label: "Powder Room",        category: "bath",     color: "#161B1E" },
  balcony:  { w: 10.0, l: 4.5,  label: "Balcony",            category: "outdoor",  color: "#181B16" },
  terrace:  { w: 12.0, l: 6.0,  label: "Terrace",            category: "outdoor",  color: "#181B16" },
  foyer:    { w: 7.0,  l: 5.0,  label: "Foyer / Entry",      category: "entry",    color: "#1E1C1A" },
  study:    { w: 10.5, l: 9.0,  label: "Study / Office",     category: "work",     color: "#1A1C1D" },
  other:    { w: 11.0, l: 10.0, label: "Room",               category: "generic",  color: "#1C1A18" },
};

/**
 * Infer room type key from room title or AI room classification
 * @param {Object} room
 * @returns {string}
 */
export function classifyRoomType(room) {
  const text = `${room.title || ""} ${room.room_type || ""} ${room.style_category || ""}`.toLowerCase();
  
  if (text.includes("master") && text.includes("bed")) return "master";
  if (text.includes("guest") && text.includes("bed")) return "guest";
  if (text.includes("bed") || text.includes("bhk")) return "bedroom";
  if (text.includes("living") || text.includes("hall") || text.includes("lounge") || text.includes("drawing")) return "living";
  if (text.includes("kitchen") || text.includes("pantry") || text.includes("cook")) return "kitchen";
  if (text.includes("dining")) return "dining";
  if (text.includes("bath") || text.includes("wash") || text.includes("toilet") || text.includes("powder") || text.includes("ensuite")) return "bath";
  if (text.includes("balcony") || text.includes("terrace") || text.includes("deck") || text.includes("patio")) return "balcony";
  if (text.includes("foyer") || text.includes("entry") || text.includes("entrance") || text.includes("lobby")) return "foyer";
  if (text.includes("study") || text.includes("office") || text.includes("work")) return "study";
  return "other";
}

/**
 * Get dimensional specs for a room, prioritizing AI depth estimation
 * @param {Object} room
 * @returns {{ width: number, length: number, area: number, typeKey: string, label: string, color: string }}
 */
function getRoomDimensions(room) {
  const typeKey = classifyRoomType(room);
  const spec = DEFAULT_ROOM_SPECS[typeKey] || DEFAULT_ROOM_SPECS.other;

  let width = spec.w;
  let length = spec.l;
  let area = Math.round(width * length);

  const dims = room.floorplan_dimensions || room.metadata?.floorplan_dimensions;
  if (dims && typeof dims === "object") {
    if (Number(dims.width) > 0 && Number(dims.length) > 0) {
      width = Math.max(5.0, Math.min(35.0, Number(dims.width)));
      length = Math.max(4.0, Math.min(35.0, Number(dims.length)));
      area = Number(dims.area_sqft) || Math.round(width * length);
    }
  }

  return {
    width: Math.round(width * 10) / 10,
    length: Math.round(length * 10) / 10,
    area: Math.round(area),
    typeKey,
    label: room.title || spec.label,
    color: spec.color,
    category: spec.category,
  };
}

/**
 * Generate spatial layout placements for all rooms in a property project
 * @param {Array} rooms
 * @returns {Array<Object>} Placed rooms with { x, y, width, length, ... }
 */
export function computeFlatSpatialLayout(rooms = []) {
  if (!rooms || rooms.length === 0) return [];

  // Parse room specs
  const parsedRooms = rooms.map((room) => ({
    raw: room,
    id: room.id,
    ...getRoomDimensions(room),
  }));

  // Sort logically:
  // Foyer/Entry first -> Living/Dining -> Kitchen -> Master Bed -> Other Beds -> Baths -> Balconies
  const sortPriority = {
    foyer: 1,
    living: 2,
    hall: 3,
    dining: 4,
    kitchen: 5,
    study: 6,
    master: 7,
    bedroom: 8,
    guest: 9,
    bath: 10,
    toilet: 11,
    balcony: 12,
    terrace: 13,
    other: 14,
  };

  parsedRooms.sort((a, b) => (sortPriority[a.typeKey] || 99) - (sortPriority[b.typeKey] || 99));

  // Partition into columns / architectural wings
  // Layout strategy:
  // Column 1 (West): Kitchen, Dining, Utility
  // Column 2 (Center): Living Room, Foyer, Balcony
  // Column 3 (East): Master Bedroom, Bedroom 2, Bathrooms
  const placed = [];
  const count = parsedRooms.length;

  if (count === 1) {
    // Single room center
    const r = parsedRooms[0];
    placed.push({ ...r, x: 0, y: 0 });
    return placed;
  }

  if (count === 2) {
    // Side by side
    const r1 = parsedRooms[0];
    const r2 = parsedRooms[1];
    placed.push({ ...r1, x: 0, y: 0 });
    placed.push({ ...r2, x: r1.width, y: 0 });
    return placed;
  }

  // 3+ rooms: Standard 2-column or 3-column architectural floorplan
  let westY = 0;
  let centerColX = 0;
  let eastColX = 0;
  let centerColY = 0;
  let eastColY = 0;

  // Group rooms
  const socialRooms = parsedRooms.filter((r) => ["living", "hall", "foyer", "balcony", "terrace"].includes(r.typeKey));
  const utilityRooms = parsedRooms.filter((r) => ["kitchen", "dining"].includes(r.typeKey));
  const bedRooms = parsedRooms.filter((r) => ["master", "bedroom", "guest", "study"].includes(r.typeKey));
  const bathRooms = parsedRooms.filter((r) => ["bath", "toilet"].includes(r.typeKey));
  const remaining = parsedRooms.filter((r) => !socialRooms.includes(r) && !utilityRooms.includes(r) && !bedRooms.includes(r) && !bathRooms.includes(r));

  // Determine column widths
  const maxWestWidth = utilityRooms.length > 0 ? Math.max(...utilityRooms.map((r) => r.width), 10.0) : 0;
  const maxCenterWidth = socialRooms.length > 0 ? Math.max(...socialRooms.map((r) => r.width), 14.0) : 14.0;
  
  centerColX = maxWestWidth;
  eastColX = centerColX + maxCenterWidth;

  // Place West Column (Kitchen / Dining)
  utilityRooms.forEach((r) => {
    placed.push({ ...r, x: 0, y: westY, width: maxWestWidth || r.width });
    westY += r.length;
  });

  // Place Center Column (Living Room, Foyer, Balcony)
  socialRooms.forEach((r) => {
    placed.push({ ...r, x: centerColX, y: centerColY, width: maxCenterWidth });
    centerColY += r.length;
  });

  // Place East Column (Bedrooms + Bathrooms)
  const privateStack = [...bedRooms, ...bathRooms, ...remaining];
  privateStack.forEach((r) => {
    placed.push({ ...r, x: eastColX, y: eastColY });
    eastColY += r.length;
  });

  return placed;
}

/**
 * Compose a complete multi-room architectural floorplan SVG string
 * @param {Object} params
 * @param {Object} params.propertyProject - Parent flat/house object
 * @param {Array<Object>} params.rooms - List of ready room objects
 * @param {string} [params.activeRoomId] - ID of the currently viewed room (for live tour highlight)
 * @returns {{ svg: string, totalArea: number, roomCount: number, bounds: Object }}
 */
export function composeFlatFloorplan({
  propertyProject = {},
  rooms = [],
  activeRoomId = null,
}) {
  if (!rooms || rooms.length === 0) {
    return {
      svg: "",
      totalArea: 0,
      roomCount: 0,
      bounds: { width: 0, height: 0 },
    };
  }

  const placedRooms = computeFlatSpatialLayout(rooms);

  // Calculate bounding box in feet
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let totalArea = 0;

  placedRooms.forEach((r) => {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.length);
    totalArea += r.area;
  });

  const flatWidthFt = Math.max(maxX - minX, 10);
  const flatLengthFt = Math.max(maxY - minY, 10);

  // Scale: 1 foot = 24 SVG pixels
  const SCALE = 24;
  const planWidthPx = flatWidthFt * SCALE;
  const planHeightPx = flatLengthFt * SCALE;

  // Margins for Title Card (top), Dimension Lines, and Scale Bar (bottom)
  const PAD_LEFT = 70;
  const PAD_RIGHT = 70;
  const PAD_TOP = 95;
  const PAD_BOTTOM = 85;

  const totalSvgWidth = Math.round(planWidthPx + PAD_LEFT + PAD_RIGHT);
  const totalSvgHeight = Math.round(planHeightPx + PAD_TOP + PAD_BOTTOM);

  const projectName = propertyProject.name || "Architectural Residence";
  const propertyType = propertyProject.property_type || "2BHK Residence";
  const clientName = propertyProject.client_name ? ` · Client: ${propertyProject.client_name}` : "";
  const location = propertyProject.location ? ` · ${propertyProject.location}` : "";

  // Compose SVG Elements
  let roomsSvg = "";
  let doorSwingsSvg = "";
  let dimensionsSvg = "";

  placedRooms.forEach((r, idx) => {
    const rx = Math.round(PAD_LEFT + (r.x - minX) * SCALE);
    const ry = Math.round(PAD_TOP + (r.y - minY) * SCALE);
    const rw = Math.round(r.width * SCALE);
    const rh = Math.round(r.length * SCALE);

    const isActive = r.id === activeRoomId;
    const fillColor = isActive ? "rgba(185, 151, 91, 0.28)" : r.color;
    const strokeColor = isActive ? "#E2C37E" : "#383430";
    const strokeWidth = isActive ? 2.5 : 1.5;

    // Room Box with interactive metadata
    roomsSvg += `
    <!-- Room ${idx + 1}: ${r.label} -->
    <g class="room-node" data-room-id="${r.id}" style="cursor: pointer;">
      <!-- Floor Surface -->
      <rect 
        x="${rx}" 
        y="${ry}" 
        width="${rw}" 
        height="${rh}" 
        fill="${fillColor}" 
        stroke="${strokeColor}" 
        stroke-width="${strokeWidth}"
        rx="2"
        class="room-floor"
      >
        <title>${r.label} (${r.area} sq ft) — Click to enter 360° view</title>
      </rect>

      <!-- Hover Glow Overlay -->
      <rect 
        x="${rx}" 
        y="${ry}" 
        width="${rw}" 
        height="${rh}" 
        fill="white" 
        opacity="0"
        class="room-hover-highlight"
      />

      <!-- Room Pin / Camera Node -->
      <circle 
        cx="${rx + rw / 2}" 
        cy="${ry + rh / 2 - 16}" 
        r="7" 
        fill="${isActive ? "#B9975B" : "#44403C"}" 
        stroke="#FFFFFF" 
        stroke-width="1.5"
        class="room-pin-circle"
      />
      <circle 
        cx="${rx + rw / 2}" 
        cy="${ry + rh / 2 - 16}" 
        r="3" 
        fill="#FFFFFF"
      />

      <!-- Room Title -->
      <text 
        x="${rx + rw / 2}" 
        y="${ry + rh / 2 + 6}" 
        text-anchor="middle" 
        fill="${isActive ? "#F3EDE4" : "#FFFFFF"}" 
        font-size="13" 
        font-weight="600"
        letter-spacing="0.3"
      >${r.label}</text>

      <!-- Area & Dimensions -->
      <text 
        x="${rx + rw / 2}" 
        y="${ry + rh / 2 + 22}" 
        text-anchor="middle" 
        fill="#B9975B" 
        font-size="11" 
        font-weight="500"
      >${r.area} sq ft</text>
      <text 
        x="${rx + rw / 2}" 
        y="${ry + rh / 2 + 36}" 
        text-anchor="middle" 
        fill="#78716C" 
        font-size="9.5"
      >${r.width}' × ${r.length}'</text>
    </g>
    `;

    // Door Swing Arc (Connecting doorway)
    const doorW = Math.min(22, rw * 0.28);
    const doorX = rx + rw * 0.5 - doorW / 2;
    const doorY = ry + rh;

    doorSwingsSvg += `
    <!-- Door Swing for ${r.label} -->
    <g opacity="0.75">
      <path 
        d="M ${doorX} ${doorY} A ${doorW} ${doorW} 0 0 1 ${doorX + doorW} ${doorY - doorW * 0.7}" 
        fill="none" 
        stroke="#B9975B" 
        stroke-width="1" 
        stroke-dasharray="2 2"
      />
      <line 
        x1="${doorX}" 
        y1="${doorY}" 
        x2="${doorX}" 
        y2="${doorY - doorW * 0.7}" 
        stroke="#E2C37E" 
        stroke-width="1.5"
      />
    </g>
    `;
  });

  // Exterior Boundary Walls (Thick double architectural line)
  const extX = PAD_LEFT;
  const extY = PAD_TOP;
  const extW = planWidthPx;
  const extH = planHeightPx;

  // Exterior Overall Dimension Lines
  dimensionsSvg = `
    <!-- Overall Width (Top) -->
    <g opacity="0.6">
      <line x1="${extX}" y1="${extY - 14}" x2="${extX + extW}" y2="${extY - 14}" stroke="#78716C" stroke-width="1" />
      <line x1="${extX}" y1="${extY - 20}" x2="${extX}" y2="${extY - 8}" stroke="#78716C" stroke-width="1" />
      <line x1="${extX + extW}" y1="${extY - 20}" x2="${extX + extW}" y2="${extY - 8}" stroke="#78716C" stroke-width="1" />
      <text x="${extX + extW / 2}" y="${extY - 20}" text-anchor="middle" fill="#A8A29E" font-size="10.5">${flatWidthFt.toFixed(1)} ft</text>
    </g>

    <!-- Overall Length (Right) -->
    <g opacity="0.6">
      <line x1="${extX + extW + 16}" y1="${extY}" x2="${extX + extW + 16}" y2="${extY + extH}" stroke="#78716C" stroke-width="1" />
      <line x1="${extX + extW + 10}" y1="${extY}" x2="${extX + extW + 22}" y2="${extY}" stroke="#78716C" stroke-width="1" />
      <line x1="${extX + extW + 10}" y1="${extY + extH}" x2="${extX + extW + 22}" y2="${extY + extH}" stroke="#78716C" stroke-width="1" />
      <text x="${extX + extW + 26}" y="${extY + extH / 2 + 4}" text-anchor="start" fill="#A8A29E" font-size="10.5">${flatLengthFt.toFixed(1)} ft</text>
    </g>
  `;

  // Assembled Master SVG
  const svg = `
<svg 
  xmlns="http://www.w3.org/2000/svg" 
  viewBox="0 0 ${totalSvgWidth} ${totalSvgHeight}" 
  width="100%" 
  height="100%" 
  style="background-color: #0E0D0C; border-radius: 16px; font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; overflow: visible;"
>
  <defs>
    <!-- Blueprint Grid -->
    <pattern id="flatGrid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#1A1816" stroke-width="0.75"/>
    </pattern>

    <!-- Drop Shadow for Active Node -->
    <filter id="goldGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3" result="blur" />
      <feComposite in="SourceGraphic" in2="blur" operator="over" />
    </filter>

    <style>
      .room-node:hover .room-hover-highlight { opacity: 0.08; transition: opacity 0.2s; }
      .room-node:hover .room-pin-circle { transform: scale(1.15); transition: transform 0.2s; }
      .room-node { transition: transform 0.2s; }
    </style>
  </defs>

  <!-- Canvas Background -->
  <rect width="${totalSvgWidth}" height="${totalSvgHeight}" fill="#0E0D0C" rx="16" />
  <rect width="${totalSvgWidth}" height="${totalSvgHeight}" fill="url(#flatGrid)" opacity="0.7" rx="16" />

  <!-- ── Header Banner & Title Card ──────────────────────────────── -->
  <g transform="translate(${PAD_LEFT}, 32)">
    <!-- Property Title -->
    <text x="0" y="0" fill="#F3EDE4" font-size="16" font-weight="600" letter-spacing="0.5">${projectName}</text>
    <text x="0" y="18" fill="#B9975B" font-size="11" font-weight="600" letter-spacing="1" text-transform="uppercase">${propertyType}${clientName}${location}</text>
    <text x="0" y="34" fill="#78716C" font-size="10">Total Estimated Area: <tspan fill="#F3EDE4" font-weight="500">~${totalArea.toLocaleString()} sq ft</tspan> · ${rooms.length} Room Node${rooms.length !== 1 ? "s" : ""}</text>
  </g>

  <!-- ── North Compass Rose (Top Right) ─────────────────────────── -->
  <g transform="translate(${totalSvgWidth - PAD_RIGHT + 10}, 38)">
    <circle cx="0" cy="0" r="14" fill="#171513" stroke="#383430" stroke-width="1"/>
    <!-- North Arrow -->
    <polygon points="0,-10 4,2 0,0" fill="#B9975B" />
    <polygon points="0,-10 -4,2 0,0" fill="#78716C" />
    <text x="0" y="-14" text-anchor="middle" fill="#B9975B" font-size="8" font-weight="700">N</text>
  </g>

  <!-- ── Exterior Outer Boundary Wall ───────────────────────────── -->
  <rect 
    x="${extX - 4}" 
    y="${extY - 4}" 
    width="${extW + 8}" 
    height="${extH + 8}" 
    fill="none" 
    stroke="#F3EDE4" 
    stroke-width="3" 
    rx="4"
    opacity="0.85"
  />

  <!-- ── Interior Rooms & Partition Walls ──────────────────────── -->
  ${roomsSvg}

  <!-- ── Door Swings ────────────────────────────────────────────── -->
  ${doorSwingsSvg}

  <!-- ── Dimensions & Annotations ───────────────────────────────── -->
  ${dimensionsSvg}

  <!-- ── Scale Bar & Footer (Bottom) ────────────────────────────── -->
  <g transform="translate(${PAD_LEFT}, ${totalSvgHeight - 24})">
    <text x="0" y="0" fill="#57534E" font-size="9" letter-spacing="0.4">Orbinest° AI Multi-Room Spatial Map · Google Street View Ready</text>
  </g>

  <g transform="translate(${totalSvgWidth - PAD_RIGHT - 80}, ${totalSvgHeight - 24})">
    <!-- 10 ft scale bar -->
    <line x1="0" y1="-4" x2="${10 * SCALE * 0.33}" y2="-4" stroke="#78716C" stroke-width="1.5" />
    <line x1="0" y1="-8" x2="0" y2="0" stroke="#78716C" stroke-width="1.5" />
    <line x1="${10 * SCALE * 0.33}" y1="-8" x2="${10 * SCALE * 0.33}" y2="0" stroke="#78716C" stroke-width="1.5" />
    <text x="${(10 * SCALE * 0.33) / 2}" y="-8" text-anchor="middle" fill="#78716C" font-size="8.5">10 ft</text>
  </g>
</svg>
  `.trim();

  return {
    svg,
    totalArea,
    roomCount: rooms.length,
    bounds: {
      widthFt: flatWidthFt,
      lengthFt: flatLengthFt,
      widthPx: totalSvgWidth,
      heightPx: totalSvgHeight,
    },
  };
}
