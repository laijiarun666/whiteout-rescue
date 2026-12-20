// world.js — the Kestrel Range: snow peaks, pine valleys, a frozen lake,
// two ski strips and the stranded camps. Everything is a few numbers; the
// heightfield is analytic so terrain, collision and the minimap all agree.

export const WORLD = {
  name: 'Kestrel Range',
  // [x, z, height, radius] — the white giants that frame every sortie.
  peaks: [
    [-1900, -1650, 1560, 1150], [1850, -1750, 1680, 1250], [650, -2250, 1460, 1050],
    [-2350, 350, 1240, 1000], [2300, 950, 1320, 1050], [-450, -2350, 1180, 900],
    [1450, -250, 820, 620], [-1550, -650, 940, 700], [250, -950, 640, 520],
    [-900, 1750, 980, 850], [1750, 1950, 1080, 900], [-2650, -900, 1380, 1000],
    [2750, -650, 1420, 1050], [0, -3050, 1750, 1300],
  ],
  // Ski strips: centre, heading (rad, 0 = north), length, width, elevation.
  strips: [
    { id: 'base', name: 'Kestrel Base', x: 0, z: 1500, heading: 0, length: 760, width: 96, elev: 185 },
    { id: 'rescue', name: 'Glacier Shelf', x: -880, z: -1180, heading: 0.5, length: 640, width: 88, elev: 545 },
  ],
  // Stranded parties: orange tents, a flare, and people waiting on you.
  camps: [
    { id: 'moraine', name: 'Moraine Camp', x: -1150, z: 80, people: 3 },
    { id: 'col', name: 'Saddle Col', x: 850, z: -520, people: 2 },
    { id: 'pine', name: 'Pine Hollow', x: 1350, z: 650, people: 4 },
    { id: 'shelf', name: 'Glacier Shelf party', x: -820, z: -1040, people: 5 },
  ],
  lake: { x: 820, z: 980, rx: 620, rz: 420, elev: 172 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Rolling foothills under the peaks.
function foothills(x, z) {
  return 210
    + 95 * Math.sin(x * 0.0011 + 1.7) * Math.cos(z * 0.0009 - 0.6)
    + 55 * Math.sin(x * 0.0027 - z * 0.0019)
    + 26 * Math.sin(x * 0.006 + z * 0.0045);
}

// Distance from a point to a strip's centreline segment, and along-track t.
export function stripFrame(strip, x, z) {
  const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
  const rx = Math.cos(strip.heading), rz = Math.sin(strip.heading);
  const dx = x - strip.x, dz = z - strip.z;
  return { along: dx * fx + dz * fz, across: dx * rx + dz * rz };
}

export function onStrip(x, z, pad = 0) {
  for (const s of WORLD.strips) {
    const f = stripFrame(s, x, z);
    if (Math.abs(f.along) <= s.length / 2 + pad && Math.abs(f.across) <= s.width / 2 + pad) return s;
  }
  return null;
}

// The one height function: renderer, physics and shadow all call this.
export function terrainHeight(x, z) {
  let h = foothills(x, z);
  for (const [px, pz, ph, pr] of WORLD.peaks) {
    const dx = x - px, dz = z - pz;
    const d2 = (dx * dx + dz * dz) / (pr * pr);
    if (d2 < 9) h += ph * Math.exp(-d2 * 1.55);
  }
  // A carved valley running north from the base so departures feel guided.
  const valley = Math.exp(-((x + 120) * (x + 120)) / (520 * 520)) * smooth(1900, 200, z);
  h = h * (1 - valley * 0.55) + 190 * valley * 0.55;
  // Frozen lake: dead flat, pale as glass.
  const L = WORLD.lake;
  const ld = ((x - L.x) / L.rx) ** 2 + ((z - L.z) / L.rz) ** 2;
  if (ld < 1.6) h = h * smooth(0.75, 1.6, ld) + L.elev * (1 - smooth(0.75, 1.6, ld));
  // Strips are graded flat, with a soft apron blending into the snowfield.
  for (const s of WORLD.strips) {
    const f = stripFrame(s, x, z);
    const da = Math.max(0, Math.abs(f.along) - s.length / 2);
    const dc = Math.max(0, Math.abs(f.across) - s.width / 2);
    const d = Math.hypot(da, dc);
    if (d < 340) { const t = smooth(0, 340, d); h = s.elev * (1 - t) + h * t; }
  }
  // Camp clearings sit on small flattened snow benches.
  for (const c of WORLD.camps) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < 190) { const t = smooth(60, 190, d); h = (c.elev ??= terrainHeightRaw(c.x, c.z)) * (1 - t) + h * t; }
  }
  return h;
}

// Height without camp benches (used once to seat each camp).
function terrainHeightRaw(x, z) {
  let h = foothills(x, z);
  for (const [px, pz, ph, pr] of WORLD.peaks) {
    const dx = x - px, dz = z - pz;
    const d2 = (dx * dx + dz * dz) / (pr * pr);
    if (d2 < 9) h += ph * Math.exp(-d2 * 1.55);
  }
  return h;
}

export function campElevation(camp) {
  return camp.elev ??= terrainHeightRaw(camp.x, camp.z);
}

// Deterministic hash so the forest is the same on every machine and frame.
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

// Pine forest: seeded once on a jittered grid, only where pines can live —
// low, gentle, off the strips and the lake. Dark green against the snow is
// half the game's look, so the treeline matters.
export const TREES = (() => {
  const trees = [];
  for (let gx = -2900; gx <= 2900; gx += 92) {
    for (let gz = -2900; gz <= 2900; gz += 92) {
      const x = gx + (hash2(gx, gz) - 0.5) * 74;
      const z = gz + (hash2(gz, gx * 1.3) - 0.5) * 74;
      const h = terrainHeight(x, z);
      if (h > 700 || h < 150) continue;
      const slope = Math.abs(terrainHeight(x + 40, z) - h) + Math.abs(terrainHeight(x, z + 40) - h);
      if (slope > 46) continue;
      if (onStrip(x, z, 130)) continue;
      const L = WORLD.lake;
      if (((x - L.x) / (L.rx + 60)) ** 2 + ((z - L.z) / (L.rz + 60)) ** 2 < 1) continue;
      if (WORLD.camps.some((c) => Math.hypot(x - c.x, z - c.z) < 150)) continue;
      if (hash2(x * 3.1, z * 2.7) < 0.24) continue;
      trees.push({ x, z, y: h, s: 0.75 + hash2(z, x) * 0.9, lean: (hash2(x, z * 5) - 0.5) * 0.14 });
    }
  }
  return trees;
})();

// Clouds: slow white rafts drifting over the range.
export const CLOUDS = Array.from({ length: 46 }, (_, i) => ({
  x: (hash2(i, 7) - 0.5) * 7200,
  z: (hash2(3, i) - 0.5) * 7200,
  y: 1500 + hash2(i, 11) * 700,
  r: 260 + hash2(i, 13) * 420,
  drift: 2 + hash2(i, 17) * 4,
}));

// Weather is a character in this game: each sortie flies in different light.
// sun: azimuth/elevation for shading; wind: m/s vector the air mass moves at.
export const WEATHER = {
  dawn: {
    label: 'First light, calm', skyTop: '#2e4a7d', skyMid: '#7fa6c9', horizon: '#f6c48b',
    fog: [246, 205, 168], fogNear: 3300, fogFar: 8800, sunAz: 1.15, sunEl: 0.32,
    sunColor: [255, 196, 140], ambient: 0.52, wind: [1.5, 0.5], gust: 0.6, snow: 0,
    cloudTint: 'rgba(255,214,190,', groundTint: [1.0, 0.97, 0.95],
  },
  noon: {
    label: 'Bright, valley wind', skyTop: '#2b6cb8', skyMid: '#79b4e2', horizon: '#dceef8',
    fog: [205, 228, 244], fogNear: 3400, fogFar: 9000, sunAz: 0.5, sunEl: 0.95,
    sunColor: [255, 246, 225], ambient: 0.62, wind: [6.5, -2.5], gust: 2.2, snow: 0,
    cloudTint: 'rgba(255,255,255,', groundTint: [1, 1, 1],
  },
  storm: {
    label: 'Blizzard, whiteout', skyTop: '#5d6b7a', skyMid: '#93a3b1', horizon: '#cfd8de',
    fog: [203, 213, 220], fogNear: 420, fogFar: 2400, sunAz: 0.8, sunEl: 0.5,
    sunColor: [210, 220, 230], ambient: 0.78, wind: [-11, 5], gust: 6.5, snow: 1,
    cloudTint: 'rgba(190,200,210,', groundTint: [0.92, 0.96, 1.02],
  },
  dusk: {
    label: 'Storm clearing, last light', skyTop: '#27355e', skyMid: '#6d7fae', horizon: '#f2a56b',
    fog: [238, 178, 138], fogNear: 3000, fogFar: 8200, sunAz: -1.25, sunEl: 0.2,
    sunColor: [255, 166, 105], ambient: 0.46, wind: [-4, -1.5], gust: 1.6, snow: 0.25,
    cloudTint: 'rgba(255,196,168,', groundTint: [1.02, 0.95, 0.9],
  },
};
