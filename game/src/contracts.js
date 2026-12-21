// contracts.js — the rescue board pinned up in the hangar. Eight paid

import { WORLD, campElevation } from './world.js';

const camp = (id) => WORLD.camps.find((c) => c.id === id);
const gate = (x, y, z, heading, label) => ({ kind: 'gate', x, y, z, heading, r: 62, label });
const drop = (id) => {
  const c = camp(id);
  return { kind: 'drop', x: c.x, y: campElevation(c), z: c.z, r: 120, label: `Drop supplies — ${c.name}`, camp: id };
};
const landShelf = { kind: 'land', x: -880, y: 545, z: -1180, r: 230, label: 'Land on the Glacier Shelf strip' };
const boardShelf = (people) => ({
  kind: 'board', x: -845, y: 545, z: -1120, r: 150, people,
  label: `Stop in the lit zone — load ${people} ${people === 1 ? 'soul' : 'souls'}`,
});
const landBase = { kind: 'land', x: 0, y: 185, z: 1500, r: 330, label: 'Land at Kestrel Base' };
const stopBase = { kind: 'stop', x: 0, y: 185, z: 1500, r: 380, label: 'Roll to a stop at Kestrel Base' };
const exitRing = gate(-560, 840, -1250, 1.1, 'Exit ring — climb out of the whiteout');

export const CONTRACTS = [
  {
    id: 'c1', kind: 'contract', stars: 1, pay: 600, weather: 'dawn', timeLimit: 300, wind: [2, 0],
    title: 'Contract 1 · First-Light Post',
    brief: 'Weather-station mail up the valley before the sun clears the ridge. Three rings, then home for tea.',
    start: { x: 0, y: 460, z: 1500, heading: 0, speed: 52, throttle: 0.62 },
    objectives: [
      gate(-60, 430, 820, 0, 'Search ring — valley mouth'),
      gate(-420, 560, 180, -0.35, 'Search ring — pine bend'),
      gate(180, 520, 900, 2.6, 'Home ring — over the pines'),
      landBase, stopBase,
    ],
  },
  {
    id: 'c2', kind: 'contract', stars: 2, pay: 900, weather: 'noon', timeLimit: 360, wind: [8, -3],
    title: 'Contract 2 · Two Camps Fed',
    brief: 'Moraine Camp and Pine Hollow are both out of food, and the valley wind is feeling playful. Four crates aboard.',
    start: { x: -150, y: 780, z: 1050, heading: -0.25, speed: 52, throttle: 0.62 }, crates: 4,
    objectives: [drop('moraine'), drop('pine'), landBase, stopBase],
  },
  {
    id: 'c3', kind: 'contract', stars: 2, pay: 1000, weather: 'noon', timeLimit: 330, wind: [5, 2],
    title: 'Contract 3 · Frozen Lake Survey',
    brief: 'The ice road crew wants the lake checked for pressure cracks. Four low rings around the shore, then land.',
    start: { x: 0, y: 520, z: 1750, heading: 0.5, speed: 52, throttle: 0.6 },
    objectives: [
      gate(300, 480, 1250, 0.9, 'Survey ring — west shore'),
      gate(1250, 540, 700, -0.4, 'Survey ring — north ice'),
      gate(1550, 600, 1150, 2.4, 'Survey ring — east shore'),
      gate(700, 470, 1500, -1.6, 'Survey ring — south ice'),
      landBase, stopBase,
    ],
  },
  {
    id: 'c4', kind: 'contract', stars: 3, pay: 1300, weather: 'dusk', timeLimit: 330, wind: [-6, -2],
    title: 'Contract 4 · Saddle Drop & Dash',
    brief: 'Two climbers on Saddle Col need a stove before dark. Drop it true, ride the ring home, land in the last light.',
    start: { x: -250, y: 860, z: 350, heading: 0.55, speed: 54, throttle: 0.62 }, crates: 3,
    objectives: [drop('col'), gate(180, 760, -60, 2.9, 'Home ring — over the pines'), landBase, stopBase],
  },
  {
    id: 'c5', kind: 'contract', stars: 4, pay: 1800, weather: 'storm', timeLimit: 450, wind: [-12, 5],
    title: 'Contract 5 · Shelf Medivac',
    brief: 'A guide with a broken ankle and her partner are on the Glacier Shelf. Land in the whiteout, load both, bring them all the way home. Watch the wing ice.',
    start: { x: 350, y: 1150, z: 150, heading: -0.85, speed: 54, throttle: 0.6 },
    objectives: [landShelf, boardShelf(2), exitRing,
      gate(180, 760, -60, 2.9, 'Home ring — over the pines'), landBase, stopBase],
  },
  {
    id: 'c6', kind: 'contract', stars: 4, pay: 1900, weather: 'storm', timeLimit: 420, wind: [-14, 7],
    title: 'Contract 6 · Storm Search',
    brief: 'A beacon is pinging somewhere on the high cols and nobody knows which. Four rings through the murk — ice will build on the wing, so keep her fast or get out.',
    start: { x: -600, y: 1020, z: 700, heading: -0.4, speed: 55, throttle: 0.64 },
    objectives: [
      gate(-1080, 920, -120, -0.8, 'Search ring — moraine flare'),
      gate(-240, 1060, -560, 0.9, 'Search ring — the saddle'),
      gate(760, 1080, -680, 1.2, 'Search ring — col flare sighted'),
      gate(180, 880, 250, 2.9, 'Home ring — dropping out of the murk'),
      landBase, stopBase,
    ],
  },
  {
    id: 'c7', kind: 'contract', stars: 3, pay: 1400, weather: 'dusk', timeLimit: 360, wind: [-5, -3],
    title: 'Contract 7 · Dusk Ferry',
    brief: 'Three skiers are already aboard at the shelf and the light is going. Rings down the valley, searchlight on, grease it at base.',
    start: { x: -480, y: 990, z: -1180, heading: 0.75, speed: 55, throttle: 0.6, passengers: 3 },
    objectives: [
      gate(-100, 860, -500, 0.5, 'Home ring — leaving the shelf'),
      gate(650, 640, 350, -0.2, 'Home ring — frozen lake turn'),
      landBase, stopBase,
    ],
  },
  {
    id: 'c8', kind: 'contract', stars: 5, pay: 2500, weather: 'storm', timeLimit: 540, wind: [-13, 6],
    title: 'Contract 8 · Before the Range Closes',
    brief: 'The whole job in one flight: feed Saddle Col, land on the shelf in the blizzard, load five, and beat the storm home before it closes the Kestrel Range.',
    start: { x: -200, y: 820, z: 900, heading: 0.3, speed: 54, throttle: 0.62 }, crates: 2,
    objectives: [drop('col'), landShelf, boardShelf(5), exitRing,
      gate(180, 760, -60, 2.9, 'Home ring — over the pines'), landBase, stopBase],
  },
];

export const FREE_FLIGHT = {
  id: 'free', kind: 'free', weather: 'dawn', timeLimit: Infinity,
  title: 'Free Flight · The Whole Range',
  brief: 'No clock, no orders. Keys 1–4 change the weather and light; Q returns to the hangar.',
  start: { x: 0, y: 187, z: 1780, heading: 0, speed: 0, onGround: true, throttle: 0 },
  crates: 6, objectives: [],
};
