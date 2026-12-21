// hangar.js — the refit bench and the pilot's log. Six bolt-on refits, room

export const MAX_REFITS = 3;

export const REFITS = [
  {
    id: 'skis', name: 'Reinforced Skis',
    desc: 'Rough and hard landings hurt half as much',
    trade: 'heavier — a touch more drag',
    mods: { skiArmor: 0.5, drag: 0.25 },
  },
  {
    id: 'engine', name: 'Engine Tune',
    desc: 'More thrust for the climb out of the whiteout',
    trade: 'drinks fuel 25% faster',
    mods: { thrust: 1.18, burn: 1.25 },
  },
  {
    id: 'light', name: 'Searchlight Array',
    desc: 'A wider, brighter pool of light on the snow',
    trade: 'the alternator steals a little power',
    mods: { light: 1.7, thrust: 0.97 },
  },
  {
    id: 'tank', name: 'Extra Fuel Tank',
    desc: '130% fuel for the long contracts',
    trade: 'weight raises the stall speed',
    mods: { fuelCap: 130, stallAdd: 1.6 },
  },
  {
    id: 'deice', name: 'De-Ice Boots',
    desc: 'Wing ice builds 70% slower and sheds fast',
    trade: 'boot drag in cruise',
    mods: { deice: 0.3, drag: 0.35 },
  },
  {
    id: 'cargo', name: 'Cargo Pod',
    desc: 'Two extra supply crates aboard',
    trade: 'a belly pod is not slippery',
    mods: { crateBonus: 2, drag: 0.5 },
  },
];

const DEFAULT_MODS = {
  thrust: 1, burn: 1, drag: 0, stallAdd: 0, skiArmor: 1,
  deice: 1, light: 1, fuelCap: 100, crateBonus: 0,
};

// Fold the fitted refits into one set of flight modifiers on the plane.
export function applyRefits(plane, fitted) {
  const mods = { ...DEFAULT_MODS };
  for (const refit of REFITS) {
    if (!fitted.includes(refit.id)) continue;
    for (const [key, value] of Object.entries(refit.mods)) {
      if (key === 'fuelCap' || key === 'crateBonus' || key === 'stallAdd') mods[key] += value - (key === 'fuelCap' ? 100 : 0);
      else if (key === 'drag') mods.drag += value;
      else mods[key] *= value;
    }
  }
  plane.mods = mods;
  plane.fuel = mods.fuelCap;
  plane.fuelMax = mods.fuelCap;
  return mods;
}

// Eight medals for the logbook — each one a thing a rescue pilot brags about.
export const MEDALS = [
  { id: 'first', name: 'First Rescue', desc: 'Complete any sortie or contract' },
  { id: 'greaser', name: 'Greaser', desc: 'A landing scored 85 or better' },
  { id: 'deadcentre', name: 'Dead Centre', desc: 'A crate within 20 m of the tents' },
  { id: 'icewalker', name: 'Ice Walker', desc: 'Complete a blizzard job' },
  { id: 'pro', name: 'Contract Pro', desc: 'Complete 3 contracts' },
  { id: 'fullboard', name: 'Full Board', desc: 'Complete all 8 contracts' },
  { id: 'feather', name: 'Feather Touch', desc: 'Finish with the airframe at 95%+' },
  { id: 'nightowl', name: 'Last Light', desc: 'Complete a dusk job' },
];

const SAVE_KEY = 'whiteout-rescue-log-v1';

export function loadLog() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const log = JSON.parse(raw);
      return {
        best: log.best || {}, medals: log.medals || [],
        fitted: (log.fitted || []).filter((id) => REFITS.some((r) => r.id === id)).slice(0, MAX_REFITS),
        contractsDone: log.contractsDone || [],
      };
    }
  } catch { /* private mode — fly without a logbook */ }
  return { best: {}, medals: [], fitted: ['deice'], contractsDone: [] };
}

export function saveLog(log) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(log)); } catch { /* see above */ }
}

// Letter grade for one job, scaled by what the job could have paid.
export function jobGrade(score, job) {
  const par = 900 * Math.max(job.objectives.length, 1) + (job.pay || 0);
  const ratio = score / par;
  if (ratio >= 0.92) return 'S';
  if (ratio >= 0.74) return 'A';
  if (ratio >= 0.55) return 'B';
  if (ratio >= 0.36) return 'C';
  return 'D';
}
