// main.js — Whiteout Rescue. One orange ski-plane, five stranded climbers,
// four sorties from first light to last. This file runs the hangar, the
// input, the mission logic and the frame loop; the flying, the mountain,
// the instruments and the sounds each live in their own module.

import { WEATHER, terrainHeight, onStrip } from './world.js';
import { newPlane, stepFlight } from './flight.js';
import { MISSIONS, gateCrossing, dropScore, gradeFor } from './missions.js';
import { makeCamera, renderScene } from './render.js';
import { drawHud, drawMenu, drawDebrief, drawPause } from './hud.js';
import { RescueAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const audio = new RescueAudio();

const state = {
  mode: 'menu', // menu | flying | paused | debrief | shot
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
  resultTitle: '', resultLines: [], scenicAngle: 0, light: false, trail: [],
};

function banner(text, sub = '', seconds = 4.2) {
  state.banner = { text, sub, until: state.time + seconds };
}

function startMission(index, keepCampaign = true) {
  const mission = MISSIONS[index];
  state.missionIndex = index;
  state.mission = mission;
  state.weather = WEATHER[mission.weather];
  state.plane = newPlane({ ...mission.start, fuel: 100, hull: 100 });
  state.objectiveIndex = 0;
  state.objective = mission.objectives[0];
  state.score = 0;
  state.timer = mission.timeLimit;
  state.crates = [];
  state.cratesLeft = mission.crates ?? null;
  state.passengers = mission.start.passengers ?? 0;
  state.boarding = 0;
  state.failed = false;
  state.camera = 'chase';
  state.camHeading = state.plane.heading;
  state.camBack = 40; state.camHigh = 7.5; state.camPitch = 0.02;
  state.light = mission.weather === 'storm' || mission.weather === 'dusk';
  state.trail = [];
  state.mode = 'flying';
  if (!keepCampaign) { state.campaignScore = 0; state.campaignDone = [false, false, false, false]; }
  banner(mission.title, mission.brief, 7);
  audio.wake();
  audio.chirp();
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

function finishMission(failed, reason = '') {
  state.failed = failed;
  state.mode = 'debrief';
  const plane = state.plane;
  if (failed) {
    state.resultTitle = reason;
    state.resultLines = [
      ['Sortie', state.mission.title],
      ['Objectives flown', `${state.objectiveIndex} / ${state.mission.objectives.length}`],
      ['Score', String(state.score)],
      ['Airframe', `${Math.round(plane.hull)}%`],
    ];
    audio.thud();
    return;
  }
  const timeBonus = Math.round(state.timer) * 4;
  const careBonus = Math.round(plane.hull) * 3 + Math.round(plane.fuel) * 2;
  state.score += timeBonus + careBonus;
  state.campaignDone[state.missionIndex] = true;
  state.campaignScore += state.score;
  state.hasNext = state.missionIndex < MISSIONS.length - 1;
  state.resultTitle = state.hasNext
    ? 'The radio crackles: "Copy that. They can hear you coming."'
    : 'Five climbers, one orange aeroplane, everybody home for supper.';
  state.resultLines = [
    ['Sortie score', String(state.score)],
    ['Time to spare', `${Math.floor(state.timer / 60)}:${String(Math.floor(state.timer % 60)).padStart(2, '0')}  (+${timeBonus})`],
    ['Airframe / fuel', `${Math.round(plane.hull)}% / ${Math.round(plane.fuel)}%  (+${careBonus})`],
    ['Campaign score', String(state.campaignScore)],
    ['Grade', gradeFor(state.campaignScore, plane.hull, plane.fuel)],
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
    } else if (event === 'rough') {
      banner('Rough snow landing!', 'Skis screaming, airframe complaining. Throttle up to climb away.', 4);
      audio.thud();
    } else if (event === 'hard' || event === 'touchdown') {
      const quality = prevSink > -2 ? 'Greased it — barely a whisper on the skis.'
        : prevSink > -3.6 ? 'Firm, honest touchdown.' : 'Heavy arrival. The skis forgive you, this once.';
      const points = prevSink > -2 ? 420 : prevSink > -3.6 ? 260 : 110;
      state.score += points;
      audio.thud();
      const obj = state.objective;
      const strip = onStrip(plane.x, plane.z, 40);
      if (obj?.kind === 'land' && strip && Math.hypot(obj.x - strip.x, obj.z - strip.z) < 500) {
        completeObjective(0, quality, '');
      } else {
        banner(quality, `+${points} · B for brakes, W to roll again.`, 3.6);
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
      if (state.boarding > 0.4 && state.boarding < 3.4) {
        banner('Loading the party…', `${5 - Math.floor(state.boarding)} souls scrambling aboard — hold her still.`, 0.8);
      }
      if (state.boarding >= 3.4) {
        state.passengers = 5;
        state.boarding = 0;
        completeObjective(600, 'All five aboard!', 'Full throttle, skis light, climb for the exit ring. +600');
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
    if (e.code === 'ArrowUp' || e.code === 'KeyW') state.menuIndex = (state.menuIndex + 3) % 4;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') state.menuIndex = (state.menuIndex + 1) % 4;
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5)) - 1;
      if (n >= 0 && n < 4) { state.menuIndex = n; startMission(n, n !== 0); }
    }
    if (e.code === 'Enter' || e.code === 'Space') startMission(state.menuIndex, state.menuIndex !== 0);
  } else if (state.mode === 'flying') {
    if (e.code === 'Space') dropCrate();
    if (e.code === 'KeyF') { plane.flaps = !plane.flaps; banner(plane.flaps ? 'Flaps down.' : 'Flaps up.', plane.flaps ? 'Slower, draggier, kinder at the stall.' : '', 1.8); }
    if (e.code === 'KeyB') plane.brakes = !plane.brakes;
    if (e.code === 'KeyC') state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    if (e.code === 'KeyL') { state.light = !state.light; banner(state.light ? 'Searchlight on.' : 'Searchlight off.', state.light ? 'Read the snow ahead of the nose.' : '', 1.8); }
    if (e.code === 'KeyP' || e.code === 'Escape') state.mode = 'paused';
    if (e.code === 'KeyR') startMission(state.missionIndex);
    if (e.code === 'KeyM') banner(audio.toggleMute() ? 'Sound off.' : 'Sound on.', '', 1.6);
  } else if (state.mode === 'paused') {
    if (e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Enter') state.mode = 'flying';
    if (e.code === 'KeyR') startMission(state.missionIndex);
    if (e.code === 'KeyQ') toMenu();
  } else if (state.mode === 'debrief') {
    if (e.code === 'Enter' || e.code === 'Space') {
      if (state.failed) startMission(state.missionIndex);
      else if (state.hasNext) startMission(state.missionIndex + 1);
      else startMission(0, false);
    }
    if (e.code === 'Escape' || e.code === 'KeyQ') toMenu();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  audio.wake();
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY;
  if (state.mode === 'menu') {
    const scaleX = 1280 / canvas.clientWidth, scaleY = 720 / canvas.clientHeight;
    const x = e.clientX * scaleX, y = e.clientY * scaleY;
    for (let i = 0; i < 4; i++) {
      const cy = 302 + i * 66;
      if (x >= 50 && x <= 570 && y >= cy && y <= cy + 56) {
        if (state.menuIndex === i) startMission(i, i !== 0);
        else state.menuIndex = i;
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
  plane.fuel = 100; plane.hull = 100; plane.onGround = false; plane.stalled = false;
  state.camHeading = plane.heading;
}

// Screenshot poses (?shot=1..4): the game's own renderer, frozen mid-sortie
// at the moments a pilot would frame. Real state, real HUD, no compositing.
function setupShot(n) {
  const poses = {
    1: { mission: 0, objective: 1, camera: 'chase', score: 940, timer: 238, camPitch: 0.05, camBack: 36, camHigh: 4.5, camYaw: -0.27,
      plane: { x: 45, y: 662, z: 748, heading: -0.3, bank: -0.34, pitch: 0.05, speed: 54, throttle: 0.68, fuel: 88 },
      banner: ['Flare sighted on the moraine!', 'Bank left — thread the search ring.'] },
    2: { mission: 1, objective: 0, camera: 'chase', score: 1250, timer: 271, cratesLeft: 4, camPitch: 0.08, camBack: 37, camHigh: 5.5, camYaw: -0.38,
      plane: { x: -360, y: 845, z: 650, heading: -0.66, bank: 0.3, pitch: 0.02, speed: 52, throttle: 0.6, fuel: 76 },
      crate: { x: -505, y: 816, z: 605 },
      banner: ['Crate away!', 'Watch her drift toward the tents.'] },
    3: { mission: 2, objective: 0, camera: 'cockpit', score: 860, timer: 244, light: true,
      plane: { x: -720, y: 722, z: -760, heading: -0.36, bank: -0.07, pitch: -0.05, speed: 45, throttle: 0.42, fuel: 63, flaps: true },
      banner: ['Shelf strip in sight — through the whiteout.', 'Flaps down. Amber lights, steady hands.'] },
    4: { mission: 3, objective: 3, camera: 'chase', score: 2180, timer: 196, passengers: 5, camPitch: 0.17, camBack: 36, camHigh: 4.5, camYaw: -0.55, light: true,
      plane: { x: 140, y: 510, z: 2380, heading: -0.17, bank: 0.24, pitch: -0.04, speed: 50, throttle: 0.48, fuel: 54, flaps: true },
      banner: ['Kestrel Base ahead — bring them home.', 'Five souls aboard. Grease this one.'] },
  };
  const pose = poses[n];
  if (!pose) return false;
  state.missionIndex = pose.mission;
  state.mission = MISSIONS[pose.mission];
  state.weather = WEATHER[state.mission.weather];
  state.objectiveIndex = pose.objective;
  state.objective = state.mission.objectives[pose.objective];
  state.camera = pose.camera;
  state.score = pose.score;
  state.timer = pose.timer;
  state.cratesLeft = pose.cratesLeft ?? null;
  state.passengers = pose.passengers ?? 0;
  state.plane = newPlane({ ...pose.plane, hull: 96 });
  state.plane.bank = pose.plane.bank;
  state.plane.pitch = pose.plane.pitch;
  state.plane.flaps = !!pose.plane.flaps;
  state.plane.propAngle = 0.7;
  state.plane.vy = pose.plane.speed * Math.sin(pose.plane.pitch);
  state.plane.sink = state.plane.vy;
  // A three-quarter rear view: she has a fuselage, not just a wing.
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
  state.crates = pose.crate
    ? [{ ...pose.crate, vx: 0, vz: 0, vy: -9, spin: 0.4, landed: false }] : [];
  state.time = 14.35;
  banner(pose.banner[0], pose.banner[1], 60);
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
    state.timer -= dt;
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
    if (state.mode === 'flying') {
      handleFlightEvents(events, prevSink);
      updateCrates(dt);
      updateObjectives(prev, dt);
      if (state.plane.fuel <= 0 && state.plane.onGround && state.plane.speed < 2
        && state.objective?.kind !== 'stop' && state.objective?.kind !== 'board') {
        finishMission(true, 'Tanks dry on the snow, short of home. The rescue becomes the rescued.');
      }
      if (state.plane.hull <= 12 && state.mode === 'flying') {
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
  // If this machine can't hold a reasonable frame, coarsen the mesh once
  // and stay there — no oscillating quality mid-approach.
  if (state.mode !== 'shot' && !state.lowDetail) {
    const cost = performance.now() - frameStart;
    frameCost = frameCost === null ? cost : frameCost * 0.95 + cost * 0.05;
    if (++frameCount > 150 && frameCost > 26) state.lowDetail = true;
  }
}
let frameCost = null, frameCount = 0;
requestAnimationFrame(frame);
