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
    // The shelf party camps beside the strip, so their bench shares its height.
    { id: 'shelf', name: 'Glacier Shelf party', x: -820, z: -1040, people: 5, elev: 558 },
  ],
  lake: { x: 820, z: 980, rx: 620, rz: 420, elev: 172 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Fast integer hash + value noise. This is where the mountain stops being a
// stack of smooth bells: ridged octaves carve aretes and gullies into the
// high ground, gentler octaves roll the valley floor, and the same fields
// later decide where rock shows through snow and where the pines clump, so
// geometry, colour and forest all tell the same story.
function hashi(x, z) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hashi(xi, zi), b = hashi(xi + 1, zi), c = hashi(xi, zi + 1), d = hashi(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const ridge = (x, z) => 1 - Math.abs(2 * noise2(x, z) - 1);

// Where the pine forest wants to be: broad stands with ragged edges and
// clearings inside them. The tree seeder and the ground colour both read
// this, so distant forest still reads as dark ground after the individual
// trees have shrunk below a pixel.
export function forestDensity(x, z) {
  const stand = noise2(x / 460 + 31, z / 460 - 7);
  const rag = noise2(x / 135 - 3, z / 135 + 17);
  return clamp((stand * 0.7 + rag * 0.44 - 0.2) / 0.7, 0, 1);
}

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

// Peaks and foothills with the detail carved in. Ruggedness grows with
// height: the valley stays soft enough to land in, the high faces get
// aretes, gullies and wind lips. Strips, lake and camps flatten afterwards,
// so nothing playable inherits a cliff.
function baseHeight(x, z) {
  let h = foothills(x, z);
  for (const [px, pz, ph, pr] of WORLD.peaks) {
    const dx = x - px, dz = z - pz;
    const d2 = (dx * dx + dz * dz) / (pr * pr);
    if (d2 < 9) h += ph * Math.exp(-d2 * 1.55);
  }
  const rugged = clamp((h - 270) / 600, 0, 1);
  const aretes = (ridge(x / 660 + 9, z / 660) ** 2 - 0.47) * 168
    + (ridge(x / 225 - 4, z / 225 + 6) - 0.64) * 60
    + (ridge(x / 82 + 2, z / 82 + 21) - 0.64) * 15;
  const rolling = (noise2(x / 350, z / 350 + 8) - 0.5) * 30
    + (noise2(x / 98 + 40, z / 98) - 0.5) * 11;
  return h + rugged * rugged * aretes + (1 - rugged * rugged) * rolling;
}

// The one height function: renderer, physics and shadow all call this.
export function terrainHeight(x, z) {
  let h = baseHeight(x, z);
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

// Height without camp benches (used once to seat each camp on its own snow).
function terrainHeightRaw(x, z) {
  return baseHeight(x, z);
}

export function campElevation(camp) {
  return camp.elev ??= terrainHeightRaw(camp.x, camp.z);
}

// Deterministic hash so the forest is the same on every machine and frame.
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

// Pine forest: seeded once on a jittered grid, but the forestDensity field
// decides where stands actually grow — dense dark woods in the sheltered
// valley, ragged edges, clearings, then stunted loners giving up at the
// treeline. Steep faces stay bare; pines don't cling to cliffs here.
export const TREES = (() => {
  const trees = [];
  const L = WORLD.lake;
  for (let gx = -3000; gx <= 3000; gx += 46) {
    for (let gz = -3000; gz <= 3000; gz += 46) {
      const x = gx + (hash2(gx, gz) - 0.5) * 42;
      const z = gz + (hash2(gz, gx * 1.3) - 0.5) * 42;
      const h = terrainHeight(x, z);
      if (h > 800 || h < 150) continue;
      // Treeline thins rather than stops: full forest below ~560, scattered
      // krummholz up to 800.
      const altitude = 1 - smooth(560, 800, h) * 0.92;
      const density = forestDensity(x, z);
      if (hash2(x * 3.1, z * 2.7) > density ** 1.4 * altitude * 1.25) continue;
      const gx2 = (terrainHeight(x + 26, z) - terrainHeight(x - 26, z)) / 52;
      const gz2 = (terrainHeight(x, z + 26) - terrainHeight(x, z - 26)) / 52;
      if (Math.hypot(gx2, gz2) > 0.5) continue;
      if (onStrip(x, z, 120)) continue;
      if (((x - L.x) / (L.rx + 50)) ** 2 + ((z - L.z) / (L.rz + 50)) ** 2 < 1) continue;
      if (WORLD.camps.some((c) => Math.hypot(x - c.x, z - c.z) < 140)) continue;
      const stunted = 1 - smooth(600, 800, h) * 0.45;
      trees.push({
        x, z, y: h,
        s: (0.7 + hash2(z, x) * 1.05) * stunted,
        lean: (hash2(x, z * 5) - 0.5) * 0.13,
        tint: hash2(x * 7.3, z * 3.9),
      });
    }
  }
  return trees;
})();

// Boulders and moraine blocks where the snow would otherwise be a clean
// sheet: talus fans under the steeps, erratics in the valley, dark ribs
// poking through the high snowfields.
export const ROCKS = (() => {
  const rocks = [];
  const L = WORLD.lake;
  for (let gx = -3000; gx <= 3000; gx += 78) {
    for (let gz = -3000; gz <= 3000; gz += 78) {
      const x = gx + (hash2(gx * 1.7, gz) - 0.5) * 70;
      const z = gz + (hash2(gz * 1.3, gx) - 0.5) * 70;
      const h = terrainHeight(x, z);
      const gx2 = (terrainHeight(x + 30, z) - terrainHeight(x - 30, z)) / 60;
      const gz2 = (terrainHeight(x, z + 30) - terrainHeight(x, z - 30)) / 60;
      const slope = Math.hypot(gx2, gz2);
      if (slope > 0.95) continue;
      const want = clamp((slope - 0.22) * 0.9, 0, 0.6) * (1 - clamp((slope - 0.6) * 2, 0, 0.7))
        + (noise2(x / 300 + 55, z / 300) > 0.66 ? 0.4 : 0); // moraine bands
      if (hash2(x * 5.1, z * 4.3) > want) continue;
      if (onStrip(x, z, 90)) continue;
      if (((x - L.x) / L.rx) ** 2 + ((z - L.z) / L.rz) ** 2 < 1) continue;
      if (WORLD.camps.some((c) => Math.hypot(x - c.x, z - c.z) < 80)) continue;
      rocks.push({
        x, z, y: h,
        s: 2.6 + hash2(z * 3, x) ** 2 * 8.5,
        rot: hash2(x, z * 9) * 6.28,
        tint: hash2(x * 2.9, z * 6.1),
      });
    }
  }
  return rocks;
})();

// Clouds: slow rafts drifting over the range, some low enough to snag on
// the peaks, most sailing well above them.
export const CLOUDS = Array.from({ length: 64 }, (_, i) => ({
  x: (hash2(i, 7) - 0.5) * 8600,
  z: (hash2(3, i) - 0.5) * 8600,
  y: 1250 + hash2(i, 11) ** 1.4 * 950,
  r: 300 + hash2(i, 13) * 560,
  drift: 2 + hash2(i, 17) * 4,
  shape: i % 3,
}));

// Weather is a character in this game: each sortie flies in different light.
// sun: azimuth/elevation for shading; wind: m/s vector the air mass moves at.
//
// The light rig matters as much as the geometry. `sunLight` and `skyLight`
// are the two colours every slope is lit by — warm direct sun against blue
// sky bounce — so dawn snow goes pink-gold on the east faces and violet in
// the shadow without anyone hand-painting a facet. Fog distances are tuned
// to the mesh that actually exists (a few kilometres, not nine), because
// aerial perspective is what separates the ridge you're over from the one
// behind it. `fogSun` warms the haze toward the sun's side of the sky.
export const WEATHER = {
  dawn: {
    label: 'First light, calm', skyTop: '#22335c', skyMid: '#5f7cab', skyLow: '#c99a92', horizon: '#f8c384',
    fog: [182, 192, 220], fogSun: [246, 206, 170], fogNear: 850, fogFar: 4600, sunAz: 1.95, sunEl: 0.34,
    sunColor: [255, 196, 140], sunLight: [0.86, 0.58, 0.38], skyLight: [0.52, 0.58, 0.75],
    wind: [1.5, 0.5], gust: 0.6, snow: 0, stars: 0.55, mist: 0.26, aurora: 0.7,
    cloudLit: [255, 205, 172], cloudShade: [128, 138, 178],
  },
  noon: {
    label: 'Bright, valley wind', skyTop: '#1f5fae', skyMid: '#5ea0da', skyLow: '#a8cfe9', horizon: '#d9edf7',
    fog: [178, 208, 236], fogSun: [210, 232, 248], fogNear: 950, fogFar: 4900, sunAz: 2.85, sunEl: 0.98,
    sunColor: [255, 246, 225], sunLight: [0.52, 0.52, 0.5], skyLight: [0.62, 0.68, 0.85],
    wind: [6.5, -2.5], gust: 2.2, snow: 0, stars: 0, mist: 0.06, aurora: 0,
    cloudLit: [255, 255, 255], cloudShade: [158, 180, 206],
  },
  storm: {
    label: 'Blizzard, whiteout', skyTop: '#4c5a68', skyMid: '#7d8d9b', skyLow: '#a9b6bf', horizon: '#c9d3da',
    fog: [196, 206, 214], fogSun: [206, 214, 220], fogNear: 190, fogFar: 1350, sunAz: 2.4, sunEl: 0.5,
    sunColor: [210, 220, 230], sunLight: [0.18, 0.2, 0.24], skyLight: [0.76, 0.82, 0.9],
    wind: [-11, 5], gust: 6.5, snow: 1, stars: 0, mist: 0, aurora: 0,
    cloudLit: [196, 206, 216], cloudShade: [120, 134, 150],
  },
  dusk: {
    label: 'Storm clearing, last light', skyTop: '#1d2950', skyMid: '#55659c', skyLow: '#b57a7e', horizon: '#f6a25e',
    fog: [164, 156, 190], fogSun: [244, 182, 130], fogNear: 800, fogFar: 4400, sunAz: -1.98, sunEl: 0.24,
    sunColor: [255, 166, 105], sunLight: [1.0, 0.58, 0.34], skyLight: [0.52, 0.56, 0.74],
    wind: [-4, -1.5], gust: 1.6, snow: 0.25, stars: 0.7, mist: 0.16, aurora: 0.9,
    cloudLit: [255, 182, 140], cloudShade: [106, 104, 152],
  },
};
