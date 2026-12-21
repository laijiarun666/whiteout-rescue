// main.js — Whiteout Rescue. One orange ski-plane, five stranded climbers,

import { WEATHER, terrainHeight, onStrip, stripFrame } from './world.js';
import { newPlane, stepFlight, hurt } from './flight.js';
import { MISSIONS, gateCrossing, dropScore, gradeFor } from './missions.js';
import { CONTRACTS, FREE_FLIGHT } from './contracts.js';
import { REFITS, MEDALS, MAX_REFITS, applyRefits, loadLog, saveLog, jobGrade } from './hangar.js';
import { makeCamera, renderScene } from './render.js';
import { drawHud, drawMenu, drawDebrief, drawPause } from './hud.js';
import { RescueAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const audio = new RescueAudio();

const log = loadLog();
const state = {
  mode: 'menu', // menu | flying | paused | debrief | shot
  tab: 'sorties', focus: 'board', boardIndex: 0, hangarIndex: 0,
  contracts: CONTRACTS, freeFlight: FREE_FLIGHT, refits: REFITS, medals: MEDALS,
  contractMeta: CONTRACTS.map((c) => `${WEATHER[c.weather].label} · ${Math.floor(c.timeLimit / 60)}:${String(c.timeLimit % 60).padStart(2, '0')}`),
  log, fitted: log.fitted,
  time: 0,
  plane: newPlane({ x: -500, y: 760, z: 900, heading: -0.4, speed: 52, throttle: 0.6 }),
  weather: WEATHER.dawn,
  camera: 'chase', camHeading: -0.4, camBack: 40, camHigh: 13.5,
  missions: MISSIONS,
  weatherLabels: MISSIONS.map((m) => WEATHER[m.weather].label),
  menuIndex: 0, missionIndex: 0, mission: null, objective: null, objectiveIndex: 0,
  score: 0, campaignScore: 0, campaignDone: [false, false, false, false],
  timer: 0, crates: [], cratesLeft: null, passengers: 0,
  banner: null, boarding: 0, failed: false, hasNext: false,
  rec: null, lastLanding: null, diverted: false, divertOffered: false, pushOn: false,
  bestDrop: Infinity, newMedals: [],
  resultTitle: '', resultLines: [], scenicAngle: 0, light: false, trail: [],
};

function banner(text, sub = '', seconds = 4.2) {
  state.banner = { text, sub, until: state.time + seconds };
}

// One launcher for story sorties, contracts and free flight: same aeroplane,
function startJob(job, keepCampaign = true) {
  state.mission = job;
  state.missionIndex = MISSIONS.indexOf(job);
  state.weather = job.wind ? { ...WEATHER[job.weather], wind: job.wind } : WEATHER[job.weather];
  state.plane = newPlane({ ...job.start, hull: 100 });
  const mods = applyRefits(state.plane, state.fitted);
  state.objectiveIndex = 0;
  state.objective = job.objectives[0] || null;
  state.score = 0;
  state.timer = job.timeLimit;
  state.crates = [];
  state.cratesLeft = job.crates != null ? job.crates + mods.crateBonus : null;
  state.passengers = job.start.passengers ?? 0;
  state.boarding = 0;
  state.failed = false;
  state.camera = 'chase';
  state.camHeading = state.plane.heading;
  state.camBack = 40; state.camHigh = 7.5; state.camPitch = 0.02;
  state.light = job.weather === 'storm' || job.weather === 'dusk' || state.fitted.includes('light');
  state.trail = [];
  state.diverted = false; state.divertOffered = false; state.pushOn = false;
  state.bestDrop = Infinity; state.lastLanding = null; state.newMedals = [];
  state.rec = {
    maxAlt: state.plane.y, dist: 0, fuel0: state.plane.fuel, time: 0,
    hardestSink: 0, landings: 0, bestLanding: 0, maxIce: 0,
  };
  state.mode = 'flying';
  if (!keepCampaign) { state.campaignScore = 0; state.campaignDone = [false, false, false, false]; }
  banner(job.title, job.brief, 7);
  audio.wake();
  audio.chirp();
}

function startMission(index, keepCampaign = true) {
  startJob(MISSIONS[index], keepCampaign);
}

// Restart whatever job is on the clipboard (sortie, contract or free flight).
function restartJob() {
  if (state.mission) startJob(state.mission);
}

function completeObjective(points, message, sub = '') {
  state.score += points;
  audio.success();
  state.objectiveIndex += 1;
  if (state.objectiveIndex >= state.mission.objectives.length) {
    finishMission(false);
    return;
  }
  state.objective = state.mission.objectives[state.objectiveIndex];
  banner(message, sub || `Next: ${state.objective.label}`, 4.6);
}

function recorderLines() {
  const plane = state.plane, rec = state.rec;
  const d = plane.damage;
  const lines = [
    ['Flight recorder · max altitude', `${Math.round(rec.maxAlt * 3.281).toLocaleString()} ft`],
    ['Distance flown / time', `${(rec.dist / 1000).toFixed(1)} km · ${Math.floor(rec.time / 60)}:${String(Math.floor(rec.time % 60)).padStart(2, '0')}`],
    ['Fuel used / worst wing ice', `${Math.round(rec.fuel0 - plane.fuel)}% · ${Math.round(rec.maxIce * 100)}%`],
    ['Touchdowns / hardest sink', rec.landings
      ? `${rec.landings} · ${Math.abs(rec.hardestSink).toFixed(1)} m/s · best landing ${rec.bestLanding}/100`
      : 'none — she stayed up'],
    ['Damage · eng / wing / ski / fuse',
      `${Math.round(d.engine)} / ${Math.round(d.wing)} / ${Math.round(d.skis)} / ${Math.round(d.fuselage)}`],
  ];
  if (state.lastLanding) {
    const L = state.lastLanding;
    lines.push(['Last landing breakdown',
      `sink ${L.sinkPts} · centreline ${L.centrePts} · touchdown ${L.spotPts} · crosswind ${L.windPts} = ${L.total}/100`]);
  }
  return lines;
}

function awardMedals() {
  const job = state.mission, rec = state.rec;
  const earned = [];
  const give = (id, ok) => { if (ok && !state.log.medals.includes(id)) earned.push(id); };
  give('first', true);
  give('greaser', rec.bestLanding >= 85);
  give('deadcentre', state.bestDrop <= 20);
  give('icewalker', job.weather === 'storm');
  give('nightowl', job.weather === 'dusk');
  give('feather', state.plane.hull >= 95);
  if (job.kind === 'contract' && !state.log.contractsDone.includes(job.id)) {
    state.log.contractsDone.push(job.id);
  }
  give('pro', state.log.contractsDone.length >= 3);
  give('fullboard', state.log.contractsDone.length >= CONTRACTS.length);
  state.log.medals.push(...earned);
  state.newMedals = earned.map((id) => MEDALS.find((m) => m.id === id).name);
}

function finishMission(failed, reason = '') {
  state.failed = failed;
  state.mode = 'debrief';
  const plane = state.plane, job = state.mission;
  if (failed) {
    state.resultTitle = reason;
    state.hasNext = false;
    state.resultLines = [
      ['Job', job.title],
      ['Objectives flown', `${state.objectiveIndex} / ${job.objectives.length}`],
      ['Score', String(state.score)],
      ...recorderLines(),
    ];
    audio.thud();
    return;
  }
  const timeBonus = Number.isFinite(state.timer) ? Math.round(state.timer) * 4 : 0;
  const careBonus = Math.round(plane.hull) * 3 + Math.round(plane.fuel) * 2;
  const pay = state.diverted ? Math.round((job.pay || 0) / 3) : (job.pay || 0);
  const pushBonus = state.pushOn ? 400 : 0;
  state.score += timeBonus + careBonus + pay + pushBonus;
  const grade = jobGrade(state.score, job);
  const prevBest = state.log.best[job.id];
  if (!prevBest || 'SABCD'.indexOf(grade) < 'SABCD'.indexOf(prevBest)) state.log.best[job.id] = grade;
  awardMedals();
  saveLog(state.log);
  const isStory = state.missionIndex >= 0;
  if (isStory) {
    state.campaignDone[state.missionIndex] = true;
    state.campaignScore += state.score;
  }
  state.hasNext = isStory && state.missionIndex < MISSIONS.length - 1;
  state.resultTitle = state.diverted
    ? 'Diverted and down safe. The mountain will offer another chance.'
    : isStory
      ? (state.hasNext
        ? 'The radio crackles: "Copy that. They can hear you coming."'
        : 'Five climbers, one orange aeroplane, everybody home for supper.')
      : 'Contract settled. The kettle is on at Kestrel Base.';
  state.resultLines = [
    ['Score', String(state.score)],
    ...(pay ? [['Contract pay', `+${pay}${state.diverted ? ' (diverted — third pay)' : ''}`]] : []),
    ...(pushBonus ? [['Pushed on through the ice', `+${pushBonus}`]] : []),
    ['Time to spare', `${Math.floor(state.timer / 60)}:${String(Math.floor(state.timer % 60)).padStart(2, '0')}  (+${timeBonus})`],
    ['Airframe / fuel', `${Math.round(plane.hull)}% / ${Math.round(plane.fuel)}%  (+${careBonus})`],
    ...(isStory ? [['Campaign score', String(state.campaignScore)],
      ['Campaign grade', gradeFor(state.campaignScore, plane.hull, plane.fuel)]] : []),
    ['Job grade', `${grade}  (best ${state.log.best[job.id]})`],
    ...recorderLines(),
    ...(state.newMedals.length ? [['★ Medal earned', state.newMedals.join(' · ')]] : []),
  ];
  audio.success();
}

function dropCrate() {
  const plane = state.plane;
  if (state.mode !== 'flying' || plane.onGround || !state.cratesLeft) return;
  state.cratesLeft -= 1;
  const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
  state.crates.push({
    x: plane.x + fx * 4, y: plane.y - 4, z: plane.z + fz * 4,
    vx: fx * plane.speed * 0.92, vz: fz * plane.speed * 0.92, vy: plane.vy - 2,
    spin: plane.heading, landed: false,
  });
  audio.crateAway();
  banner('Crate away!', `${state.cratesLeft} left aboard — watch the drift.`, 2.4);
}

function updateCrates(dt) {
  for (const crate of state.crates) {
    if (crate.landed) continue;
    crate.vy = Math.max(crate.vy - 22 * dt, -10.5); // parachute opens
    crate.vx += (state.weather.wind[0] - crate.vx) * dt * 0.55;
    crate.vz += (state.weather.wind[1] - crate.vz) * dt * 0.55;
    crate.x += crate.vx * dt;
    crate.y += crate.vy * dt;
    crate.z += crate.vz * dt;
    crate.spin += dt * 0.4;
    const ground = terrainHeight(crate.x, crate.z);
    if (crate.y <= ground + 3.5) {
      crate.y = ground + 3.5;
      crate.landed = true;
      audio.thud();
      const obj = state.objective;
      if (obj && obj.kind === 'drop') {
        const dist = Math.hypot(crate.x - obj.x, crate.z - obj.z);
        state.bestDrop = Math.min(state.bestDrop, dist);
        const points = dropScore(dist, obj.r);
        if (points > 0) {
          completeObjective(points, dist < 34 ? 'Dead centre — a feast in the snow!'
            : 'Supplies down, close enough to cheer about.',
          `${Math.round(dist)} m from the tents · +${points}`);
        } else {
          banner('Wide of the camp.', `${Math.round(dist)} m out — lead the wind more.`, 3.6);
          audio.alarm();
        }
      }
    }
  }
  if (state.objective?.kind === 'drop' && state.cratesLeft === 0
    && state.crates.every((c) => c.landed) && state.mode === 'flying') {
    finishMission(true, 'The crates are gone and a camp is still hungry. The valley keeps its secrets tonight.');
  }
}

function handleFlightEvents(events, prevSink) {
  const plane = state.plane;
  for (const event of events) {
    if (event === 'liftoff') {
      banner('Airborne.', 'Climb out over the pines — mind the ridge wind.', 3);
      audio.chirp();
    } else if (event === 'crash') {
      finishMission(true, 'She met the mountain harder than the mountain allows. The party waits for another dawn.');
    } else if (event === 'rough' || event === 'hard' || event === 'touchdown') {
      // Landing score, split the way a check pilot would: sink rate,
      const strip = onStrip(plane.x, plane.z, 60);
      const frame = strip ? stripFrame(strip, plane.x, plane.z) : null;
      const sinkPts = Math.round(40 * Math.max(0, 1 - Math.abs(prevSink) / 5.2));
      const centrePts = frame ? Math.round(25 * Math.max(0, 1 - Math.abs(frame.across) / 48)) : 4;
      const spotPts = frame
        ? Math.round(20 * Math.max(0, 1 - Math.abs(frame.along + strip.length * 0.22) / (strip.length * 0.55))) : 2;
      const wind = state.weather.wind;
      const cross = Math.abs(wind[0] * Math.cos(plane.heading) + wind[1] * Math.sin(plane.heading));
      const windPts = Math.round(15 * Math.min(1, cross / 11));
      const total = sinkPts + centrePts + spotPts + windPts;
      state.lastLanding = { sinkPts, centrePts, spotPts, windPts, total };
      state.rec.landings += 1;
      state.rec.hardestSink = Math.min(state.rec.hardestSink, prevSink);
      state.rec.bestLanding = Math.max(state.rec.bestLanding, total);
      const points = total * 5;
      state.score += points;
      audio.thud();
      const quality = event === 'rough' ? 'Rough snow landing — skis screaming!'
        : total >= 85 ? 'Greased it — barely a whisper on the skis.'
          : total >= 60 ? 'Firm, honest touchdown.' : 'Heavy arrival. The skis forgive you, this once.';
      const detail = `Landing ${total}/100 · sink ${sinkPts} centre ${centrePts} spot ${spotPts} wind ${windPts} · +${points}`;
      const obj = state.objective;
      if (obj?.kind === 'land' && strip && Math.hypot(obj.x - strip.x, obj.z - strip.z) < 500) {
        completeObjective(0, quality, detail);
      } else {
        banner(quality, `${detail} · B brakes, W roll again.`, 4);
      }
    }
  }
}

function updateObjectives(prev, dt) {
  const plane = state.plane, obj = state.objective;
  if (!obj || state.mode !== 'flying') return;
  if (obj.kind === 'gate') {
    const hit = gateCrossing(prev, plane, obj);
    if (hit) {
      completeObjective(hit.points,
        hit.offset < 18 ? 'Threaded the needle!' : 'Through the ring.',
        `${Math.round(hit.offset)} m off centre · +${hit.points}`);
    }
  } else if (obj.kind === 'board') {
    const near = Math.hypot(plane.x - obj.x, plane.z - obj.z) < obj.r;
    if (plane.onGround && plane.speed < 2.6 && near) {
      state.boarding += dt;
      const people = obj.people ?? 5;
      if (state.boarding > 0.4 && state.boarding < 3.4) {
        banner('Loading the party…', 'Souls scrambling aboard — hold her still.', 0.8);
      }
      if (state.boarding >= 3.4) {
        state.passengers = people;
        state.boarding = 0;
        completeObjective(600, people === 5 ? 'All five aboard!' : `${people} aboard!`,
          'Full throttle, skis light, climb for the exit ring. +600');
      }
    } else {
      state.boarding = Math.max(0, state.boarding - dt * 2);
      if (plane.onGround && plane.speed < 2.6 && !near) {
        banner('Not here — taxi to the lit zone.', 'The party is waving from the green-lit snow.', 2.2);
      }
    }
  } else if (obj.kind === 'stop') {
    if (plane.onGround && plane.speed < 2.2
      && Math.hypot(plane.x - obj.x, plane.z - obj.z) < obj.r) {
      completeObjective(500, 'Stopped. Home.', 'Engines off. Somebody put the kettle on.');
    }
  } else if (obj.kind === 'land') {
    // Already down and stopped on the right strip counts too.
    const strip = onStrip(plane.x, plane.z, 40);
    if (plane.onGround && strip && Math.hypot(obj.x - strip.x, obj.z - strip.z) < 500
      && plane.speed < 3) {
      completeObjective(0, 'Down and stopped on the strip.', '');
    }
  }
}

// ---- Input: keyboard discipline, mouse for those who steer by feel. ----
const keys = new Set();
const mouse = { down: false, x: 0, y: 0 };

function readInput() {
  const input = { pitch: 0, bank: 0, throttle: 0 };
  if (keys.has('KeyW') || keys.has('ShiftLeft')) input.throttle += 1;
  if (keys.has('KeyS') || keys.has('ControlLeft')) input.throttle -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.bank -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.bank += 1;
  if (keys.has('ArrowUp')) input.pitch += 1;
  if (keys.has('ArrowDown')) input.pitch -= 1;
  if (mouse.down && state.mode === 'flying') {
    input.bank += clampMouse((mouse.x / canvas.clientWidth - 0.5) * 2.6);
    input.pitch += clampMouse((0.46 - mouse.y / canvas.clientHeight) * 2.6);
  }
  input.bank = Math.max(-1, Math.min(1, input.bank));
  input.pitch = Math.max(-1, Math.min(1, input.pitch));
  return input;
}
const clampMouse = (v) => Math.max(-1, Math.min(1, v));

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  audio.wake();
  const plane = state.plane;
  if (state.mode === 'menu') {
    const jobs = [...CONTRACTS, FREE_FLIGHT];
    if (e.code === 'ArrowRight' || e.code === 'KeyD') state.tab = 'board';
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') state.tab = 'sorties';
    if (state.tab === 'sorties') {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') state.menuIndex = (state.menuIndex + 3) % 4;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') state.menuIndex = (state.menuIndex + 1) % 4;
      if (e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5)) - 1;
        if (n >= 0 && n < 4) { state.menuIndex = n; startMission(n, n !== 0); }
      }
      if (e.code === 'Enter' || e.code === 'Space') startMission(state.menuIndex, state.menuIndex !== 0);
    } else {
      if (e.code === 'Tab') { e.preventDefault(); state.focus = state.focus === 'board' ? 'hangar' : 'board'; }
      if (state.focus === 'board') {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') state.boardIndex = (state.boardIndex + jobs.length - 1) % jobs.length;
        if (e.code === 'ArrowDown' || e.code === 'KeyS') state.boardIndex = (state.boardIndex + 1) % jobs.length;
        if (e.code === 'Enter' || e.code === 'Space') startJob(jobs[state.boardIndex]);
      } else {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') state.hangarIndex = (state.hangarIndex + REFITS.length - 1) % REFITS.length;
        if (e.code === 'ArrowDown' || e.code === 'KeyS') state.hangarIndex = (state.hangarIndex + 1) % REFITS.length;
        if (e.code === 'Space') toggleRefit(REFITS[state.hangarIndex].id);
        if (e.code === 'Enter') startJob(jobs[state.boardIndex]);
      }
    }
  } else if (state.mode === 'flying') {
    if (e.code === 'Space') dropCrate();
    if (e.code === 'KeyF') { plane.flaps = !plane.flaps; banner(plane.flaps ? 'Flaps down.' : 'Flaps up.', plane.flaps ? 'Slower, draggier, kinder at the stall.' : '', 1.8); }
    if (e.code === 'KeyB') plane.brakes = !plane.brakes;
    if (e.code === 'KeyC') state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    if (e.code === 'KeyL') { state.light = !state.light; banner(state.light ? 'Searchlight on.' : 'Searchlight off.', state.light ? 'Read the snow ahead of the nose.' : '', 1.8); }
    if (e.code === 'KeyP' || e.code === 'Escape') state.mode = 'paused';
    if (e.code === 'KeyR') restartJob();
    if (state.divertOffered && !state.diverted && !state.pushOn) {
      if (e.code === 'Digit1') {
        state.pushOn = true;
        banner('Pushing on.', 'Ice, fuel and nerve — the shelf or nothing. +400 if you make it.', 4);
        audio.chirp();
      }
      if (e.code === 'Digit2') divertHome();
    } else if (state.mission?.kind === 'free') {
      const skies = ['dawn', 'noon', 'storm', 'dusk'];
      if (e.code.startsWith('Digit')) {
        const sky = skies[Number(e.code.slice(5)) - 1];
        if (sky) {
          state.weather = WEATHER[sky];
          state.light = sky === 'storm' || sky === 'dusk';
          banner(WEATHER[sky].label, 'Free flight — the range is yours.', 2.6);
        }
      }
      if (e.code === 'KeyQ') toMenu();
    }
    if (e.code === 'KeyM') banner(audio.toggleMute() ? 'Sound off.' : 'Sound on.', '', 1.6);
  } else if (state.mode === 'paused') {
    if (e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Enter') state.mode = 'flying';
    if (e.code === 'KeyR') restartJob();
    if (e.code === 'KeyQ') toMenu();
  } else if (state.mode === 'debrief') {
    if (e.code === 'Enter' || e.code === 'Space') {
      if (state.failed) restartJob();
      else if (state.hasNext) startMission(state.missionIndex + 1);
      else restartJob();
    }
    if (e.code === 'Escape' || e.code === 'KeyQ') toMenu();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  audio.wake();
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY;
  if (state.mode === 'menu') {
    const x = e.clientX * 1280 / canvas.clientWidth;
    const y = e.clientY * 720 / canvas.clientHeight;
    if (state.tab === 'sorties') {
      if (x >= 314 && x <= 614 && y >= 228 && y <= 264) state.tab = 'board';
      for (let i = 0; i < 4; i++) {
        const cy = 280 + i * 62;
        if (x >= 50 && x <= 614 && y >= cy && y <= cy + 52) {
          if (state.menuIndex === i) startMission(i, i !== 0);
          else state.menuIndex = i;
        }
      }
    } else {
      if (x < 220 && y >= 76 && y <= 108) state.tab = 'sorties';
      const jobs = [...CONTRACTS, FREE_FLIGHT];
      for (let i = 0; i < jobs.length; i++) {
        const cy = 112 + i * 54;
        if (x >= 64 && x <= 712 && y >= cy && y <= cy + 46) {
          state.focus = 'board';
          if (state.boardIndex === i) startJob(jobs[i]);
          else state.boardIndex = i;
        }
      }
      for (let i = 0; i < REFITS.length; i++) {
        const cy = 140 + i * 62;
        if (x >= 748 && x <= 1216 && y >= cy && y <= cy + 54) {
          state.focus = 'hangar'; state.hangarIndex = i;
          toggleRefit(REFITS[i].id);
        }
      }
    }
  }
});
window.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  if (state.mode === 'flying') {
    state.plane.throttle = Math.max(0, Math.min(1, state.plane.throttle - Math.sign(e.deltaY) * 0.07));
  }
}, { passive: true });

function toggleRefit(id) {
  const at = state.fitted.indexOf(id);
  if (at >= 0) state.fitted.splice(at, 1);
  else if (state.fitted.length < MAX_REFITS) state.fitted.push(id);
  else return;
  state.log.fitted = state.fitted;
  saveLog(state.log);
  audio.chirp();
}

// Divert: abandon the shelf, take the aeroplane home, settle for third pay.
function divertHome() {
  state.diverted = true;
  const job = state.mission;
  state.mission = {
    ...job,
    objectives: [...job.objectives.slice(0, state.objectiveIndex),
      { kind: 'land', x: 0, y: 185, z: 1500, r: 330, label: 'DIVERT — land at Kestrel Base' },
      { kind: 'stop', x: 0, y: 185, z: 1500, r: 380, label: 'Roll to a stop — safe, if not glorious' }],
  };
  state.objective = state.mission.objectives[state.objectiveIndex];
  banner('Diverting home.', 'Kestrel Base, searchlight on. Third pay, whole aeroplane.', 5);
  audio.alarm();
}

function toMenu() {
  state.mode = 'menu';
  state.mission = null;
  state.objective = null;
  state.weather = WEATHER.dawn;
  state.camera = 'chase';
  state.crates = [];
  state.banner = null;
}

// Remember where the wingtips have been, for the vapour trails.
function recordTrail() {
  const p = state.plane;
  const lastPt = state.trail[state.trail.length - 1];
  if (!p.onGround && p.speed > 26
    && (!lastPt || Math.hypot(p.x - lastPt.x, p.z - lastPt.z) > 7)) {
    state.trail.push({ x: p.x, y: p.y, z: p.z, heading: p.heading, bank: p.bank, t: state.time });
  }
  while (state.trail.length && state.time - state.trail[0].t > 2.4) state.trail.shift();
  if (state.trail.length > 110) state.trail.splice(0, state.trail.length - 110);
}

// Menu backdrop: she circles the valley at first light, waiting for orders.
function scenicFlight(dt) {
  state.scenicAngle += dt * 0.055;
  const a = state.scenicAngle;
  const x = Math.sin(a) * 1150 - 250, z = Math.cos(a) * 1150 + 250;
  const plane = state.plane;
  plane.x = x; plane.z = z;
  plane.y = Math.max(terrainHeight(x, z) + 260, 820 + Math.sin(a * 2) * 70);
  plane.heading = a + Math.PI / 2 + Math.PI;
  plane.bank = 0.34;
  plane.pitch = 0.03;
  plane.speed = 54; plane.throttle = 0.62;
  plane.propAngle += dt * 34;
  plane.fuel = 100; plane.hull = 100; plane.onGround = false; plane.stalled = false; plane.icing = 0;
  state.camHeading = plane.heading;
}

// Screenshot poses (?shot=1..4): the game's own renderer, frozen mid-sortie
function setupShot(n) {
  // Shot 3 is the contract board itself, staged over the dawn valley.
  if (n === 3) {
    state.tab = 'board'; state.focus = 'board'; state.boardIndex = 4;
    state.fitted = ['deice', 'skis', 'light'];
    state.log = { ...state.log, medals: ['first', 'icewalker', 'nightowl'],
      contractsDone: ['c1', 'c2'], best: { c1: 'A', c2: 'B' } };
    state.weather = WEATHER.dawn;
    state.time = 14.35;
    state.mode = 'menu';
    return true;
  }
  const poses = {
    // Cover: low three-quarter chase, sky and aurora owning the top of the
    1: { mission: 0, objective: 1, camera: 'chase', score: 940, timer: 238, camPitch: 0.3, camBack: 36, camHigh: 2, camYaw: -0.42,
      plane: { x: -100, y: 452, z: 1100, heading: 0.7, bank: -0.28, pitch: 0.07, speed: 54, throttle: 0.68, fuel: 88 },
      objectiveObj: { kind: 'gate', x: 30, y: 492, z: 648, heading: 0.28, r: 62, label: 'Search ring — valley mouth' },
      banner: null },
    // Cockpit: final approach to the Glacier Shelf in the blizzard, ice on
    2: { mission: 2, objective: 0, camera: 'cockpit', score: 860, timer: 244, light: true, icing: 0.58,
      plane: { x: -1191, y: 668, z: -609, heading: 0.5, bank: 0.04, pitch: -0.06, speed: 44, throttle: 0.42, fuel: 58, flaps: true },
      banner: ['Shelf strip in sight — through the whiteout.', 'Wing ice 58% · flaps down · amber lights ahead'] },
    // Dusk return: five souls aboard, aurora overhead, base lights ahead.
    4: { mission: 3, objective: 3, camera: 'chase', score: 2180, timer: 196, passengers: 5, camPitch: 0.2, camBack: 34, camHigh: 1, camYaw: 0.45, light: true,
      plane: { x: -350, y: 472, z: 450, heading: 2.9, bank: 0.24, pitch: -0.03, speed: 50, throttle: 0.48, fuel: 54, flaps: true },
      banner: ['Kestrel Base ahead — bring them home.', 'Five souls aboard. Grease this one.'] },
  };
  const pose = poses[n];
  if (!pose) return false;
  state.missionIndex = pose.mission;
  state.mission = pose.objectiveObj
    ? { ...MISSIONS[pose.mission],
      objectives: MISSIONS[pose.mission].objectives.map((o, i) => (i === pose.objective ? pose.objectiveObj : o)) }
    : MISSIONS[pose.mission];
  state.weather = WEATHER[state.mission.weather];
  state.objectiveIndex = pose.objective;
  state.objective = pose.objectiveObj || state.mission.objectives[pose.objective];
  state.camera = pose.camera;
  state.score = pose.score;
  state.timer = pose.timer;
  state.cratesLeft = pose.cratesLeft ?? null;
  state.passengers = pose.passengers ?? 0;
  state.plane = newPlane({ ...pose.plane, hull: 96 });
  applyRefits(state.plane, ['deice', 'skis', 'light']);
  state.plane.fuel = pose.plane.fuel;
  state.plane.bank = pose.plane.bank;
  state.plane.pitch = pose.plane.pitch;
  state.plane.flaps = !!pose.plane.flaps;
  state.plane.icing = pose.icing || 0;
  state.plane.propAngle = 0.7;
  state.plane.vy = pose.plane.speed * Math.sin(pose.plane.pitch);
  state.plane.sink = state.plane.vy;
  state.rec = { maxAlt: pose.plane.y, dist: 4200, fuel0: 100, time: 180, hardestSink: -2.1, landings: 1, bestLanding: 88, maxIce: pose.icing || 0 };
  state.camHeading = pose.plane.heading + (pose.camYaw || 0);
  state.camBack = pose.camBack ?? 44; state.camHigh = pose.camHigh ?? 10; state.camPitch = pose.camPitch || 0;
  state.light = !!pose.light;
  // Pre-fly the last two seconds of arc so the wingtip trails are real.
  state.trail = [];
  {
    const turn = Math.tan(pose.plane.bank) * 9.81 / Math.max(pose.plane.speed, 16);
    let { x, y, z } = pose.plane;
    let heading = pose.plane.heading;
    const pts = [];
    for (let i = 0; i < 42; i++) {
      pts.push({ x, y, z, heading, bank: pose.plane.bank, t: 14.35 - i * 0.055 });
      heading -= turn * 0.055;
      x -= Math.sin(heading) * pose.plane.speed * 0.055;
      z += Math.cos(heading) * pose.plane.speed * 0.055;
      y -= pose.plane.speed * Math.sin(pose.plane.pitch) * 0.055;
    }
    state.trail = pts.reverse();
  }
  state.crates = [];
  state.time = 14.35;
  state.banner = null;
  if (pose.banner) banner(pose.banner[0], pose.banner[1], 60);
  state.mode = 'shot';
  return true;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) setupShot(Number(shotParam));

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);

// A small handle for automated flight checks; harmless in the browser.
window.__whiteout = { state, startJob, startMission, CONTRACTS, FREE_FLIGHT };
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const W = canvas.width, H = canvas.height;
  if (W === 0 || H === 0) return;

  if (state.mode === 'menu') {
    state.time += dt;
    scenicFlight(dt);
    recordTrail();
    audio.fly(state.plane, state.weather, false);
    audio.music(dt, true);
  } else if (state.mode === 'flying') {
    state.time += dt;
    if (Number.isFinite(state.timer)) state.timer -= dt;
    if (state.timer <= 0) {
      finishMission(true, 'The light is gone and the valley has closed its doors. Tomorrow, at first light, again.');
    }
    const input = readInput();
    const prev = { x: state.plane.x, y: state.plane.y, z: state.plane.z };
    const prevSink = state.plane.sink;
    // Two physics substeps keep the skis honest at low frame rates.
    let events = [];
    for (let i = 0; i < 2; i++) {
      events = events.concat(stepFlight(state.plane, input, state.weather, dt / 2, state.time));
    }
    // The flight recorder never blinks.
    const rec = state.rec, pl = state.plane;
    rec.time += dt;
    rec.maxAlt = Math.max(rec.maxAlt, pl.y);
    rec.dist += Math.hypot(pl.x - prev.x, pl.z - prev.z);
    rec.maxIce = Math.max(rec.maxIce, pl.icing);
    // The storm asks its question once: ice or fuel running out on the way
    if (!state.divertOffered && state.mission?.weather === 'storm'
      && (state.objective?.kind === 'land' || state.objective?.kind === 'board')
      && state.objective.x < -500 && (pl.icing > 0.5 || pl.fuel < 28)) {
      state.divertOffered = true;
      banner('Ice on the wing, shelf ahead.', 'Decide: 1 push on · 2 divert home.', 6);
      audio.alarm();
    }
    if (state.mode === 'flying') {
      handleFlightEvents(events, prevSink);
      updateCrates(dt);
      updateObjectives(prev, dt);
      if (state.plane.fuel <= 0 && state.plane.onGround && state.plane.speed < 2
        && state.objective?.kind !== 'stop' && state.objective?.kind !== 'board') {
        finishMission(true, 'Tanks dry on the snow, short of home. The rescue becomes the rescued.');
      }
      if ((state.plane.hull <= 12 || state.plane.damage.engine <= 5 || state.plane.damage.wing <= 5) && state.mode === 'flying') {
        finishMission(true, 'The airframe has given all it has. She will fly again — after the mechanics forgive you.');
      }
    }
    // Camera heading eases after her, never fighting the pilot.
    let diff = state.plane.heading - state.camHeading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.camHeading += diff * Math.min(1, dt * 3.4);
    recordTrail();
    audio.fly(state.plane, state.weather, true);
  } else if (state.mode === 'debrief') {
    state.time += dt;
    state.plane.propAngle += dt * (state.failed ? 1.5 : 9);
    audio.fly(state.plane, state.weather, false);
    audio.music(dt, !state.failed);
  }

  const frameStart = performance.now();
  const cam = makeCamera(state, W, H);
  renderScene(ctx, W, H, state, cam);
  if (state.mode === 'menu') drawMenu(ctx, W, H, state);
  else if (state.mode === 'paused') { drawHud(ctx, W, H, state, cam); drawPause(ctx, W, H); }
  else if (state.mode === 'debrief') { drawHud(ctx, W, H, state, cam); drawDebrief(ctx, W, H, state); }
  else drawHud(ctx, W, H, state, cam);
  // The range is worth its triangles, but not at the cost of the flying.
  if (state.mode !== 'shot' && !state.lowDetail) {
    const cost = performance.now() - frameStart;
    frameCost = frameCost === null ? cost : frameCost * 0.95 + cost * 0.05;
    if (++frameCount > 150 && frameCost > 26) state.lowDetail = true;
  }
}
let frameCost = null, frameCount = 0;
requestAnimationFrame(frame);
