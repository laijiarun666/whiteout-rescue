// missions.js — one rescue, four sorties. A climbing party is stranded as a
// storm comes in: find them at first light, feed them from the air, put the
// skis down on the glacier shelf in the whiteout, then bring them home.

import { WORLD, campElevation } from './world.js';

const camp = (id) => WORLD.camps.find((c) => c.id === id);
const gate = (x, y, z, heading, label) => ({ kind: 'gate', x, y, z, heading, r: 62, label });
const drop = (id) => {
  const c = camp(id);
  return { kind: 'drop', x: c.x, y: campElevation(c), z: c.z, r: 120, label: `Drop supplies — ${c.name}`, camp: id };
};

export const MISSIONS = [
  {
    id: 'search', title: 'Sortie 1 · First Light Search', weather: 'dawn', timeLimit: 300,
    brief: 'Take off from Kestrel Base and thread the search rings up the valley. '
      + 'Somewhere under that snowline, five climbers are waiting for a sound in the sky.',
    start: { x: 0, y: 187, z: 1780, heading: 0, speed: 0, onGround: true, throttle: 0 },
    objectives: [
      gate(-60, 430, 820, 0, 'Search ring — valley mouth'),
      gate(-420, 560, 180, -0.35, 'Search ring — pine bend'),
      gate(-1080, 700, -120, -0.8, 'Search ring — moraine flare'),
      gate(-240, 880, -560, 0.9, 'Search ring — the saddle'),
      gate(760, 940, -680, 1.2, 'Search ring — col flare sighted'),
    ],
  },
  {
    id: 'supply', title: 'Sortie 2 · Bread From the Sky', weather: 'noon', timeLimit: 360,
    brief: 'Six crates aboard, three camps below, and a valley wind that wants every one of them. '
      + 'Lead your drops, mind the drift — SPACE lets a crate go.',
    start: { x: -150, y: 780, z: 1050, heading: -0.25, speed: 52, throttle: 0.62 },
    crates: 6,
    objectives: [drop('moraine'), drop('col'), drop('pine')],
  },
  {
    id: 'pickup', title: 'Sortie 3 · Whiteout Pickup', weather: 'storm', timeLimit: 360,
    brief: 'The storm is on the shelf and the party cannot walk out. Land on the Glacier Shelf strip, '
      + 'stop in the lit zone to load them, then climb away through the exit ring.',
    start: { x: 350, y: 1150, z: 150, heading: -0.85, speed: 54, throttle: 0.6 },
    objectives: [
      { kind: 'land', x: -880, y: 545, z: -1180, r: 230, label: 'Land on the Glacier Shelf strip' },
      { kind: 'board', x: -845, y: 545, z: -1120, r: 150, label: 'Stop in the lit zone — load the party' },
      gate(-1500, 980, -1750, -0.7, 'Exit ring — climb out of the whiteout'),
    ],
  },
  {
    id: 'home', title: 'Sortie 4 · Bring Them Home', weather: 'dusk', timeLimit: 360,
    brief: 'Five souls aboard, the storm breaking gold behind you. Ride the rings down the valley '
      + 'and grease the landing at Kestrel Base before the light goes.',
    start: { x: -1350, y: 1080, z: -1620, heading: 0.75, speed: 55, throttle: 0.6, passengers: 5 },
    objectives: [
      gate(-520, 920, -820, 0.55, 'Home ring — leaving the shelf'),
      gate(180, 760, -60, 0.15, 'Home ring — over the pines'),
      gate(420, 560, 760, -0.3, 'Home ring — frozen lake turn'),
      { kind: 'land', x: 0, y: 185, z: 1500, r: 330, label: 'Land at Kestrel Base' },
      { kind: 'stop', x: 0, y: 185, z: 1500, r: 380, label: 'Roll to a stop — everyone home' },
    ],
  },
];

// Distance from the plane to an objective, in metres (3D for rings, flat for
// ground targets so the marker reads like a pilot would judge it).
export function objectiveDistance(plane, obj) {
  const dx = plane.x - obj.x, dz = plane.z - obj.z;
  return obj.kind === 'gate' ? Math.hypot(dx, plane.y - obj.y, dz) : Math.hypot(dx, dz);
}

// A gate counts when she crosses its plane inside the ring; the score pays
// for threading the middle, not just clipping the rim.
export function gateCrossing(prev, plane, obj) {
  const fx = Math.sin(obj.heading), fz = -Math.cos(obj.heading);
  const before = (prev.x - obj.x) * fx + (prev.z - obj.z) * fz;
  const after = (plane.x - obj.x) * fx + (plane.z - obj.z) * fz;
  if (before === 0 || Math.sign(before) === Math.sign(after)) return null;
  const t = Math.abs(before) / (Math.abs(before) + Math.abs(after));
  const cx = prev.x + (plane.x - prev.x) * t;
  const cy = prev.y + (plane.y - prev.y) * t;
  const cz = prev.z + (plane.z - prev.z) * t;
  const off = Math.hypot(cx - obj.x, cy - obj.y, cz - obj.z);
  return off <= obj.r ? { offset: off, points: Math.round(300 + 700 * (1 - off / obj.r)) } : null;
}

// Crate-drop scoring: dead centre is a feast, the rim is a long walk in snow.
export function dropScore(distance, radius) {
  if (distance > radius) return 0;
  return Math.round(250 + 750 * (1 - distance / radius));
}

export function gradeFor(score, hull, fuel) {
  const total = score + hull * 6 + Math.round(fuel) * 4;
  if (total >= 5200) return 'S — the range will tell this story';
  if (total >= 4200) return 'A — a rescue flown like a promise';
  if (total >= 3200) return 'B — everyone home, mostly gracefully';
  if (total >= 2000) return 'C — home, with stories to hide';
  return 'D — the mountain keeps the receipt';
}
