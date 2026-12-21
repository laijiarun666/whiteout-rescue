// hud.js — instruments that look flown, not drawn: round dials with needles,

import { WORLD, terrainHeight } from './world.js';
import { airspeedKt, altitudeFt, headingDeg, heightAboveGround } from './flight.js';
import { objectiveDistance } from './missions.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

function panel(ctx, x, y, w, h, r = 12, fill = 'rgba(13,22,34,0.72)') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,170,90,0.35)';
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#f4f8fc', weight = 600, align = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// One round gauge: bezel, ticks, numerals, needle, hub, glass highlight.
function dial(ctx, cx, cy, r, value, min, max, label, unit, redFrom = null) {
  const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22;
  const ang = a0 + clamp((value - min) / (max - min), 0, 1) * (a1 - a0);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  ctx.fillStyle = '#10161f'; ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.07); ctx.strokeStyle = '#3d4a5a'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.9, 0, 7);
  ctx.fillStyle = '#1a2431'; ctx.fill();
  if (redFrom !== null) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.82, a0 + (redFrom - min) / (max - min) * (a1 - a0), a1);
    ctx.lineWidth = r * 0.1; ctx.strokeStyle = '#e63b2e'; ctx.stroke();
  }
  for (let i = 0; i <= 10; i++) {
    const a = a0 + (i / 10) * (a1 - a0);
    const inner = i % 5 === 0 ? 0.68 : 0.76;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * inner, cy + Math.sin(a) * r * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.strokeStyle = '#dfe9f4'; ctx.stroke();
    if (i % 2 === 0 && i > 0 && i < 10) {
      text(ctx, String(Math.round(min + (max - min) * i / 10)),
        cx + Math.cos(a) * r * 0.54, cy + Math.sin(a) * r * 0.54, r * 0.21, '#c9d8e8', 600, 'center');
    }
  }
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(ang) * r * 0.16, cy - Math.sin(ang) * r * 0.16);
  ctx.lineTo(cx + Math.cos(ang) * r * 0.78, cy + Math.sin(ang) * r * 0.78);
  ctx.lineWidth = Math.max(2.4, r * 0.055); ctx.lineCap = 'round';
  ctx.strokeStyle = '#ffb347'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, 7);
  ctx.fillStyle = '#ff7a1a'; ctx.fill();
  text(ctx, label, cx, cy + r * 0.42, r * 0.2, '#9fb4c9', 700, 'center');
  text(ctx, unit, cx, cy - r * 0.34, r * 0.17, '#71879e', 600, 'center');
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.34, cy - r * 0.48, r * 0.4, r * 0.18, -0.6, 0, 7);
  ctx.fillStyle = 'rgba(210,232,255,0.10)'; ctx.fill();
}

// Artificial horizon: sky, snow, pitch ladder, fixed wings.
function horizon(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank);
  const dy = clamp(plane.pitch, -0.5, 0.5) * r * 1.5;
  ctx.fillStyle = '#3f7fbf'; ctx.fillRect(-r * 1.5, -r * 1.5 + dy, r * 3, r * 1.5);
  ctx.fillStyle = '#e8f0f7'; ctx.fillRect(-r * 1.5, dy, r * 3, r * 1.5);
  ctx.fillStyle = '#ff7a1a'; ctx.fillRect(-r * 1.5, dy - 1.5, r * 3, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const off of [-0.5, -0.25, 0.25, 0.5]) {
    const wdt = off % 0.5 === 0 ? r * 0.44 : r * 0.28;
    ctx.beginPath(); ctx.moveTo(-wdt, dy + off * r * 1.5); ctx.lineTo(wdt, dy + off * r * 1.5); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  ctx.lineWidth = Math.max(2, r * 0.07); ctx.strokeStyle = '#3d4a5a'; ctx.stroke();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = Math.max(2.6, r * 0.07); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.07, 0, 7); ctx.fillStyle = '#ffd23e'; ctx.fill();
  // Bank pointer at the top.
  ctx.beginPath();
  const ba = -Math.PI / 2 + plane.bank;
  ctx.moveTo(cx + Math.cos(ba) * r * 0.86, cy + Math.sin(ba) * r * 0.86);
  ctx.lineTo(cx + Math.cos(ba + 0.16) * r * 0.68, cy + Math.sin(ba + 0.16) * r * 0.68);
  ctx.lineTo(cx + Math.cos(ba - 0.16) * r * 0.68, cy + Math.sin(ba - 0.16) * r * 0.68);
  ctx.closePath(); ctx.fillStyle = '#ffb347'; ctx.fill();
}

function bar(ctx, x, y, w, label, frac, color) {
  text(ctx, label, x, y, 10.5, '#9fb4c9', 700);
  ctx.beginPath(); ctx.roundRect(x + 66, y - 6, w, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 66, y - 6, Math.max(8, w * clamp(frac, 0, 1)), 12, 6);
  ctx.fillStyle = color; ctx.fill();
}

function compassTape(ctx, W, plane) {
  const w = Math.min(430, W * 0.36), x = W / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 44, 10, 'rgba(13,22,34,0.62)');
  const hdg = headingDeg(plane);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 3, w - 8, 38, 8); ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const px = W / 2 + (d - (hdg - Math.round(hdg / 5) * 5)) * (w / 130);
    const major = deg % 45 === 0;
    ctx.beginPath(); ctx.moveTo(px, y + 34); ctx.lineTo(px, y + (major ? 22 : 28));
    ctx.lineWidth = major ? 2.2 : 1.2; ctx.strokeStyle = '#dfe9f4'; ctx.stroke();
    if (major) text(ctx, names[deg], px, y + 13, 15, deg === 0 ? '#ffb347' : '#eaf2fa', 800, 'center');
    else if (deg % 30 === 0) text(ctx, String(deg / 10), px, y + 13, 11, '#9fb4c9', 600, 'center');
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, y + 44); ctx.lineTo(W / 2 + 8, y + 44); ctx.lineTo(W / 2, y + 34);
  ctx.closePath(); ctx.fillStyle = '#ff7a1a'; ctx.fill();
  panel(ctx, W / 2 + w / 2 - 62, y + 7, 56, 30, 8, 'rgba(13,22,34,0.92)');
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2 + w / 2 - 34, y + 23, 15, '#ffb347', 800, 'center');
}

// Paper chart: peaks as shaded blobs, strips, camps, you, and the objective.
function minimap(ctx, x, y, size, state) {
  panel(ctx, x, y, size, size, 12, 'rgba(16,28,42,0.78)');
  const scale = size / 6400;
  const mx = (wx) => x + size / 2 + wx * scale;
  const my = (wz) => y + size / 2 + wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10); ctx.clip();
  ctx.fillStyle = '#20344a'; ctx.fillRect(x, y, size, size);
  for (const [px, pz, ph, pr] of WORLD.peaks) {
    const r = pr * scale;
    const g = ctx.createRadialGradient(mx(px), my(pz), 0, mx(px), my(pz), r);
    g.addColorStop(0, `rgba(244,248,252,${0.16 + ph / 5200})`);
    g.addColorStop(1, 'rgba(244,248,252,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(mx(px), my(pz), r, 0, 7); ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(mx(WORLD.lake.x), my(WORLD.lake.z), WORLD.lake.rx * scale, WORLD.lake.rz * scale, 0, 0, 7);
  ctx.fillStyle = 'rgba(140,200,228,0.55)'; ctx.fill();
  for (const s of WORLD.strips) {
    ctx.save();
    ctx.translate(mx(s.x), my(s.z));
    ctx.rotate(s.heading);
    ctx.fillStyle = '#ffd9a0';
    ctx.fillRect(-2.5, -s.length * scale / 2, 5, s.length * scale);
    ctx.restore();
  }
  for (const c of WORLD.camps) {
    ctx.beginPath(); ctx.arc(mx(c.x), my(c.z), 4, 0, 7);
    ctx.fillStyle = '#ff7a1a'; ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = '#fff4e6'; ctx.stroke();
  }
  const obj = state.objective;
  if (obj) {
    const pulse = 7 + Math.sin(state.time * 4) * 2.4;
    ctx.beginPath(); ctx.arc(mx(obj.x), my(obj.z), pulse, 0, 7);
    ctx.lineWidth = 2.4; ctx.strokeStyle = '#ffd23e'; ctx.stroke();
    ctx.beginPath();
    ctx.setLineDash([4, 5]);
    ctx.moveTo(mx(state.plane.x), my(state.plane.z));
    ctx.lineTo(mx(obj.x), my(obj.z));
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,210,62,0.75)'; ctx.stroke();
    ctx.setLineDash([]);
  }
  // You: an orange arrowhead with a white outline.
  ctx.save();
  ctx.translate(mx(state.plane.x), my(state.plane.z));
  ctx.rotate(state.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.5, 8); ctx.lineTo(0, 4); ctx.lineTo(-6.5, 8);
  ctx.closePath();
  ctx.fillStyle = '#ff7a1a'; ctx.fill();
  ctx.lineWidth = 1.6; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  ctx.restore();
  text(ctx, 'N', x + size - 15, y + 16, 14, '#ffb347', 800, 'center');
  ctx.restore();
}

function missionCard(ctx, state) {
  const m = state.mission;
  panel(ctx, 16, 16, 352, 92, 12);
  text(ctx, m.title.toUpperCase(), 32, 38, 15.5, '#ffb347', 800);
  const obj = state.objective;
  const label = obj ? obj.label
    : m.kind === 'free' ? 'Free flight — 1–4 weather · Q hangar' : 'Job complete';
  text(ctx, label, 32, 62, 16, '#f4f8fc', 650);
  // Objective pips.
  m.objectives.forEach((o, i) => {
    const px = 40 + i * 26;
    ctx.beginPath(); ctx.arc(px, 88, 7, 0, 7);
    ctx.fillStyle = i < state.objectiveIndex ? '#53d769'
      : i === state.objectiveIndex ? '#ff7a1a' : 'rgba(255,255,255,0.22)';
    ctx.fill();
    if (i === state.objectiveIndex) {
      ctx.beginPath(); ctx.arc(px, 88, 10.5 + Math.sin(state.time * 4) * 1.6, 0, 7);
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,160,60,0.8)'; ctx.stroke();
    }
  });
  text(ctx, m.pay ? `${'★'.repeat(m.stars)} · PAY ${m.pay}` : state.weather.label, 352 - 8, 88, 12.5, '#9fb4c9', 600, 'right');
}

function scoreCard(ctx, W, state) {
  const w = 238, x = W - w - 16;
  panel(ctx, x, 16, w, 92, 12);
  text(ctx, 'SCORE', x + 18, 38, 11.5, '#9fb4c9', 800);
  text(ctx, String(state.score + state.campaignScore), x + w - 18, 40, 27, '#ffd23e', 800, 'right');
  const mins = Math.max(0, Math.floor(state.timer / 60));
  const secs = Math.max(0, Math.floor(state.timer % 60));
  text(ctx, Number.isFinite(state.timer) ? `TIME  ${mins}:${String(secs).padStart(2, '0')}` : 'FREE FLIGHT', x + 18, 66, 15,
    state.timer < 45 ? '#ff6b5e' : '#eaf2fa', 700);
  const extras = [];
  if (state.cratesLeft !== null) extras.push(`CRATES ${state.cratesLeft}`);
  if (state.passengers) extras.push(`SOULS ABOARD ${state.passengers}`);
  if (state.plane.flaps) extras.push('FLAPS');
  if (state.light) extras.push('LIGHT');
  text(ctx, extras.join('   ') || 'SAR · KESTREL RANGE', x + 18, 88, 12.5, '#9fb4c9', 650);
}

function objectiveMarker(ctx, W, H, state, cam) {
  const obj = state.objective;
  if (!obj) return;
  const y = obj.kind === 'gate' ? obj.y : terrainHeight(obj.x, obj.z) + 26;
  let q = cam.project(obj.x, y, obj.z);
  const dist = objectiveDistance(state.plane, obj);
  let edge = false;
  if (!q || q.x < 44 || q.x > W - 44 || q.y < 84 || q.y > H - 148) {
    // Clamp to the frame edge and point the way.
    const dx = obj.x - state.plane.x, dz = obj.z - state.plane.z;
    const bearing = Math.atan2(dx, -dz);
    let rel = bearing - state.plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    q = {
      x: clamp(W / 2 + Math.sin(rel) * W * 0.44, 56, W - 56),
      y: clamp(H * 0.42 - Math.cos(rel) * H * 0.1, 110, H - 210),
    };
    edge = true;
  }
  const s = 15 + Math.sin(state.time * 4.5) * 2.5;
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.rotate(Math.PI / 4);
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = '#ffd23e';
  ctx.strokeRect(-s / 1.4, -s / 1.4, s * 1.42, s * 1.42);
  ctx.fillStyle = 'rgba(255,150,40,0.3)';
  ctx.fillRect(-s / 1.4, -s / 1.4, s * 1.42, s * 1.42);
  ctx.restore();
  ctx.beginPath(); ctx.arc(q.x, q.y, 3.4, 0, 7); ctx.fillStyle = '#fff4e6'; ctx.fill();
  const distLabel = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  panel(ctx, q.x - 44, q.y + s + 8, 88, 26, 8, 'rgba(13,22,34,0.66)');
  text(ctx, distLabel, q.x, q.y + s + 21.5, 14.5, '#ffd23e', 800, 'center');
  if (edge) text(ctx, '▸', q.x, q.y - s - 14, 18, '#ffd23e', 800, 'center');
}

export function drawHud(ctx, W, H, state, cam) {
  const plane = state.plane;
  missionCard(ctx, state);
  compassTape(ctx, W, plane);
  scoreCard(ctx, W, state);
  objectiveMarker(ctx, W, H, state, cam);

  // Flight-path reticle.
  ctx.strokeStyle = 'rgba(255,210,62,0.9)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 26, H * 0.46); ctx.lineTo(W / 2 - 9, H * 0.46);
  ctx.moveTo(W / 2 + 9, H * 0.46); ctx.lineTo(W / 2 + 26, H * 0.46);
  ctx.moveTo(W / 2, H * 0.46 - 12); ctx.lineTo(W / 2, H * 0.46 - 5);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H * 0.46, 3, 0, 7); ctx.fillStyle = '#ffd23e'; ctx.fill();

  // Warnings, the way a panel would shout them.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — NOSE DOWN', '#ff6b5e']);
  else if (!plane.onGround && heightAboveGround(plane) < 105 && plane.sink < -7) {
    warnings.push(['TERRAIN — PULL UP', '#ff6b5e']);
  }
  if (plane.icing > 0.35) warnings.push([`WING ICE ${Math.round(plane.icing * 100)}% — LIFT GOING`, '#aee2ff']);
  if (plane.fuel < 16) warnings.push(['LOW FUEL', '#ffb347']);
  if (plane.hull < 38) warnings.push(['AIRFRAME HURT', '#ffb347']);
  warnings.forEach(([label, color], i) => {
    if (Math.sin(state.time * 7) > -0.55) {
      const y = 164 + i * 38;
      panel(ctx, W / 2 - 128, y - 16, 256, 32, 9, 'rgba(60,16,12,0.72)');
      text(ctx, label, W / 2, y + 1, 16, color, 800, 'center');
    }
  });

  // Radio banner: the valley talking to you.
  if (state.banner && state.time < state.banner.until) {
    const fade = clamp((state.banner.until - state.time) / 0.6, 0, 1);
    ctx.globalAlpha = fade;
    panel(ctx, W / 2 - 238, 96, 476, state.banner.sub ? 54 : 40, 12, 'rgba(13,22,34,0.74)');
    text(ctx, state.banner.text, W / 2, 116, 17.5, '#ffd9a0', 800, 'center');
    if (state.banner.sub) text(ctx, state.banner.sub, W / 2, 138, 13, '#c9d8e8', 600, 'center');
    ctx.globalAlpha = 1;
  }

  // The divert-or-push decision, when the storm asks the question.
  if (state.divertOffered && !state.diverted && !state.pushOn) {
    panel(ctx, W / 2 - 330, H * 0.66, 660, 74, 14, 'rgba(46,20,10,0.88)');
    text(ctx, '⚠ ICE / FUEL — DECIDE NOW', W / 2, H * 0.66 + 22, 17, '#ffb347', 900, 'center');
    text(ctx, '1  PUSH ON to the shelf (+400 if you make it)      2  DIVERT home to Kestrel Base',
      W / 2, H * 0.66 + 50, 15, '#f4f8fc', 700, 'center');
  }

  // Instrument cluster.
  const cockpit = state.camera === 'cockpit';
  const panelH = cockpit ? 0 : 94;
  if (!cockpit) {
    const g = ctx.createLinearGradient(0, H - panelH, 0, H);
    g.addColorStop(0, 'rgba(16,24,36,0.84)');
    g.addColorStop(1, 'rgba(10,16,26,0.93)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H - panelH, W, panelH);
    ctx.fillStyle = '#ff7a1a';
    ctx.fillRect(0, H - panelH, W, 3);
  }
  if (cockpit) {
    // The classic six: airspeed, attitude, altimeter, turn, heading, VSI —
    const r = Math.min(54, H * 0.075), cy = H * 0.892, cx0 = W / 2 - r * 5.6;
    dial(ctx, cx0, cy, r, airspeedKt(plane), 0, 180, 'AIRSPEED', 'KNOTS', 160);
    horizon(ctx, cx0 + r * 2.24, cy, r, plane);
    dial(ctx, cx0 + r * 4.48, cy, r, altitudeFt(plane) / 100, 0, 120, 'ALTITUDE', '×100 FT');
    dial(ctx, cx0 + r * 6.72, cy, r, clamp(plane.bank * 30, -30, 30), -30, 30, 'TURN', 'DEG');
    dial(ctx, cx0 + r * 8.96, cy, r, headingDeg(plane), 0, 360, 'HEADING', 'DEG');
    dial(ctx, cx0 + r * 11.2, cy, r, clamp(plane.vy * 196.85 / 100, -20, 20), -20, 20, 'VERT SPEED', '×100 FPM');
    const lights = [
      ['ICE', plane.icing > 0.3, '#aee2ff'], ['STALL', plane.stalled, '#ff6b5e'],
      ['FUEL', plane.fuel < 20, '#ffb347'], ['FLAPS', plane.flaps, '#53d769'],
      ['LIGHT', state.light, '#ffd23e'], ['BRAKE', plane.brakes, '#ffb347'],
    ];
    lights.forEach(([label, on, color], i) => {
      const x = W / 2 - 255 + i * 86;
      panel(ctx, x, H * 0.788, 78, 26, 6, on ? 'rgba(70,34,8,0.95)' : 'rgba(20,28,40,0.9)');
      text(ctx, label, x + 39, H * 0.788 + 13.5, 12.5, on ? color : '#5d7186', 900, 'center');
    });
    // Stick and throttle quadrant, moving with her.
    const sx = W / 2 + plane.bank * 46, sy = H * 0.985 - plane.pitch * 60;
    ctx.strokeStyle = '#0c1118'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(W / 2, H + 6); ctx.lineTo(sx, sy - 26); ctx.stroke();
    ctx.strokeStyle = '#2c3540'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(W / 2, H + 6); ctx.lineTo(sx, sy - 26); ctx.stroke();
    panel(ctx, sx - 34, sy - 52, 68, 30, 12, '#1a222d');
    ctx.beginPath(); ctx.arc(sx - 18, sy - 37, 6, 0, 7); ctx.fillStyle = '#e63b2e'; ctx.fill();
    text(ctx, 'SAR', sx + 12, sy - 36.5, 11, '#ffb347', 900, 'center');
    const tx = W * 0.155;
    panel(ctx, tx - 16, H * 0.83, 32, H * 0.14, 8, 'rgba(20,28,40,0.92)');
    const ty = H * 0.83 + (1 - plane.throttle) * H * 0.115;
    panel(ctx, tx - 24, ty, 48, 20, 7, '#ff7a1a');
    text(ctx, 'THR', tx, H * 0.83 - 14, 11, '#9fb4c9', 800, 'center');
    text(ctx, `FUEL ${Math.round(plane.fuel)}% · ICE ${Math.round(plane.icing * 100)}%`,
      W * 0.845, H * 0.83 - 14, 12.5, plane.icing > 0.35 ? '#aee2ff' : '#9fb4c9', 800, 'center');
    minimap(ctx, W - 140, H * 0.52, 122, state);
    return;
  }
  const cy = H - 47, r = 40, cx0 = W / 2 - r * 3.35;
  dial(ctx, cx0, cy, r, airspeedKt(plane), 0, 180, 'AIRSPEED', 'KNOTS', 160);
  horizon(ctx, cx0 + r * 2.24, cy, r, plane);
  dial(ctx, cx0 + r * 4.48, cy, r, altitudeFt(plane) / 100, 0, 120, 'ALTITUDE', '×100 FT');
  dial(ctx, cx0 + r * 6.72, cy, r, clamp(plane.vy * 196.85 / 100, -20, 20), -20, 20, 'VERT SPEED', '×100 FPM');

  const bx = 24, bw = 118;
  bar(ctx, bx, cy - 25, bw, 'THROTTLE', plane.throttle, '#ff8a28');
  bar(ctx, bx, cy + 1, bw, 'FUEL', plane.fuel / plane.fuelMax, plane.fuel < 16 ? '#e63b2e' : '#53d769');
  const wind = state.weather.wind;
  const windKt = Math.round(Math.hypot(wind[0], wind[1]) * 1.944);
  const windFrom = Math.round(((Math.atan2(-wind[0], wind[1]) * 180 / Math.PI) + 360) % 360);
  text(ctx, `WIND ${String(windFrom).padStart(3, '0')}°/${windKt}KT${plane.flaps ? ' · FLAPS' : ''}${plane.brakes ? ' · BRAKES' : ''}`,
    bx, cy + 27, 11.5, '#9fb4c9', 650);
  // Sectional damage + wing ice, the four ways she can be hurt.
  const sections = [['ENG', plane.damage.engine], ['WING', plane.damage.wing],
    ['SKI', plane.damage.skis], ['FUSE', plane.damage.fuselage]];
  sections.forEach(([label, value], i) => {
    const y = cy - 34 + i * 17;
    text(ctx, label, 262, y, 10, '#9fb4c9', 800);
    ctx.beginPath(); ctx.roundRect(300, y - 5, 92, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(300, y - 5, Math.max(6, 92 * value / 100), 10, 5);
    ctx.fillStyle = value < 45 ? '#e63b2e' : value < 75 ? '#ffb347' : '#7fc4e8'; ctx.fill();
  });
  text(ctx, 'ICE', 262, cy + 36, 10, plane.icing > 0.3 ? '#aee2ff' : '#9fb4c9', 800);
  ctx.beginPath(); ctx.roundRect(300, cy + 31, 92, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  if (plane.icing > 0.01) {
    ctx.beginPath(); ctx.roundRect(300, cy + 31, Math.max(6, 92 * plane.icing), 10, 5);
    ctx.fillStyle = '#aee2ff'; ctx.fill();
  }
  minimap(ctx, W - 122, H - panelH - 118, 104, state);
}

export function drawMenu(ctx, W, H, state) {
  if (state.tab === 'board') { drawBoard(ctx, W, H, state); return; }
  const g = ctx.createLinearGradient(0, 0, W * 0.72, 0);
  g.addColorStop(0, 'rgba(9,17,30,0.88)');
  g.addColorStop(0.75, 'rgba(9,17,30,0.55)');
  g.addColorStop(1, 'rgba(9,17,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'KESTREL RANGE · SEARCH & RESCUE', 54, 46, 14, '#ffb347', 800);
  text(ctx, 'WHITEOUT', 50, 98, 68, '#f7fbff', 900);
  text(ctx, 'RESCUE', 50, 162, 68, '#ff7a1a', 900);
  text(ctx, 'Five climbers. One orange ski-plane. A storm coming over the range.', 54, 206, 16.5, '#d7e5f2', 600);
  // Two doors out of the hangar: the story, or the contract board.
  panel(ctx, 50, 228, 252, 36, 10, 'rgba(255,122,26,0.92)');
  text(ctx, 'STORY SORTIES · 4', 176, 247, 15, '#ffffff', 900, 'center');
  panel(ctx, 314, 228, 300, 36, 10, 'rgba(13,22,34,0.78)');
  text(ctx, 'CONTRACT BOARD · 8 + FREE  →', 464, 247, 15, '#ffd9a0', 900, 'center');

  state.missions.forEach((m, i) => {
    const y = 280 + i * 62;
    const selected = i === state.menuIndex;
    panel(ctx, 50, y, 564, 52, 12, selected ? 'rgba(255,122,26,0.92)' : 'rgba(13,22,34,0.72)');
    text(ctx, `${i + 1}`, 80, y + 27, 23, selected ? '#ffffff' : '#ffb347', 900, 'center');
    text(ctx, m.title, 108, y + 19, 17, selected ? '#ffffff' : '#f4f8fc', 800);
    const best = state.log.best[m.id];
    text(ctx, `${state.weatherLabels[i]}${best ? `  ·  best grade ${best}` : ''}`, 108, y + 39, 12.5, selected ? '#ffe3c8' : '#9fb4c9', 600);
    if (state.campaignDone[i]) text(ctx, '✓ FLOWN', 596, y + 27, 13, selected ? '#ffffff' : '#53d769', 800, 'right');
  });
  text(ctx, `ENTER fly · ↑↓ choose · → contract board & hangar · medals ${state.log.medals.length}/8`,
    54, 280 + 4 * 62 + 16, 14.5, '#ffd9a0', 700);
  text(ctx, 'W/S throttle · arrows or hold mouse to bank & pitch · F flaps · SPACE drop crate · C cockpit',
    54, H - 30, 13.5, '#c9d8e8', 600);
  if (state.campaignScore > 0) {
    text(ctx, `CAMPAIGN SCORE ${state.campaignScore}`, W - 40, 48, 18, '#ffd23e', 800, 'right');
  }
}

// The board itself: eight contracts and free flight on the left, the refit
function drawBoard(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(8,14,24,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 34, 26, W - 68, H - 52, 18, 'rgba(11,20,32,0.92)');
  ctx.fillStyle = '#ff7a1a'; ctx.fillRect(34, 26, W - 68, 5);
  text(ctx, 'RESCUE CONTRACT BOARD', 64, 62, 30, '#ffd9a0', 900);
  text(ctx, '← story sorties', 64, 92, 13.5, '#9fb4c9', 700);
  text(ctx, `MEDALS ${state.log.medals.length}/8 · CONTRACTS DONE ${state.log.contractsDone.length}/8`,
    W - 64, 62, 15, '#ffd23e', 800, 'right');
  text(ctx, 'Pick a job, fit three refits, beat the storm home.', W - 64, 92, 13.5, '#9fb4c9', 600, 'right');

  const jobs = [...state.contracts, state.freeFlight];
  jobs.forEach((job, i) => {
    const y = 112 + i * 54;
    const selected = state.focus === 'board' && i === state.boardIndex;
    panel(ctx, 64, y, 648, 46, 10, selected ? 'rgba(255,122,26,0.94)' : 'rgba(24,36,52,0.85)');
    const main = selected ? '#ffffff' : '#f4f8fc';
    const sub = selected ? '#ffe3c8' : '#9fb4c9';
    text(ctx, job.title.replace(/^Contract \d+ · /, ''), 84, y + 16, 16.5, main, 800);
    const best = state.log.best[job.id];
    text(ctx, job.kind === 'free'
      ? 'No clock · keys 1–4 change the weather'
      : `${'★'.repeat(job.stars)}${'☆'.repeat(5 - job.stars)} · ${state.contractMeta[i]} · pay ${job.pay}${best ? ` · best ${best}` : ''}`,
    84, y + 35, 12.5, sub, 600);
    if (state.log.contractsDone.includes(job.id)) {
      text(ctx, '✓ DONE', 692, y + 24, 13, selected ? '#ffffff' : '#53d769', 900, 'right');
    }
  });

  text(ctx, `HANGAR REFITS — FIT ${state.fitted.length}/3`, 748, 126, 16, '#ffb347', 900);
  state.refits.forEach((refit, i) => {
    const y = 140 + i * 62;
    const fitted = state.fitted.includes(refit.id);
    const selected = state.focus === 'hangar' && i === state.hangarIndex;
    panel(ctx, 748, y, W - 812, 54, 10,
      selected ? 'rgba(255,160,60,0.28)' : fitted ? 'rgba(38,64,44,0.85)' : 'rgba(24,36,52,0.85)');
    panel(ctx, 762, y + 14, 26, 26, 7, fitted ? '#53d769' : 'rgba(255,255,255,0.12)');
    if (fitted) text(ctx, '✓', 775, y + 28, 17, '#0c1a10', 900, 'center');
    text(ctx, refit.name, 800, y + 17, 15.5, '#f4f8fc', 800);
    text(ctx, refit.desc, 800, y + 36, 12, '#c9d8e8', 600);
    text(ctx, refit.trade, W - 84, y + 17, 11.5, '#ffb347', 650, 'right');
  });
  // The medal log, earned ones lit.
  text(ctx, 'PILOT LOG — MEDALS', 748, 528, 14, '#ffb347', 900);
  state.medals.forEach((medal, i) => {
    const x = 748 + (i % 4) * 118, y = 552 + Math.floor(i / 4) * 44;
    const earned = state.log.medals.includes(medal.id);
    ctx.beginPath(); ctx.arc(x + 11, y, 10, 0, 7);
    ctx.fillStyle = earned ? '#ffd23e' : 'rgba(255,255,255,0.14)'; ctx.fill();
    text(ctx, '★', x + 11, y + 1, 12, earned ? '#7a5200' : '#5d7186', 900, 'center');
    text(ctx, medal.name, x + 27, y, 11.5, earned ? '#ffe9a8' : '#71879e', 700);
  });
  text(ctx, state.focus === 'board'
    ? '↑↓ choose job · ENTER fly · TAB refit bench · ← story'
    : '↑↓ choose refit · SPACE fit / remove (max 3) · TAB back to jobs · ENTER fly selected job',
  64, H - 52, 14.5, '#ffd9a0', 700);
}

export function drawDebrief(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(8,14,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  const lines = state.resultLines.length;
  const w = 620, h = Math.min(H - 36, 196 + lines * 29), x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 18, 'rgba(13,22,34,0.94)');
  ctx.fillStyle = state.failed ? '#e63b2e' : '#ff7a1a';
  ctx.fillRect(x, y, w, 5);
  text(ctx, state.failed ? 'THE MOUNTAIN WINS THIS ONE' : 'FLIGHT RECORDER · DEBRIEF',
    W / 2, y + 40, 25, state.failed ? '#ff8a7a' : '#ffd9a0', 900, 'center');
  text(ctx, state.resultTitle, W / 2, y + 72, 15, '#c9d8e8', 650, 'center');
  const step = Math.min(29, (h - 150) / Math.max(lines, 1));
  state.resultLines.forEach((line, i) => {
    text(ctx, line[0], x + 52, y + 108 + i * step, 14.5, '#9fb4c9', 650);
    text(ctx, line[1], x + w - 52, y + 108 + i * step, 14.5, '#f4f8fc', 800, 'right');
  });
  text(ctx, state.failed
    ? 'ENTER — fly it again        ESC — back to the hangar'
    : state.hasNext
      ? 'ENTER — next job        ESC — back to the hangar'
      : 'ENTER — fly it again        ESC — back to the hangar',
  W / 2, y + h - 30, 15, '#ffd23e', 800, 'center');
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(8,14,24,0.5)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 240, H / 2 - 110, 480, 220, 18, 'rgba(13,22,34,0.92)');
  text(ctx, 'HOLDING PATTERN', W / 2, H / 2 - 62, 28, '#ffd9a0', 900, 'center');
  text(ctx, 'The valley waits. So do they.', W / 2, H / 2 - 26, 15, '#c9d8e8', 600, 'center');
  text(ctx, 'P / ESC — resume      R — restart sortie      Q — hangar', W / 2, H / 2 + 26, 15, '#f4f8fc', 700, 'center');
  text(ctx, 'W/S throttle · arrows / mouse fly · F flaps · SPACE drop · L searchlight · C camera', W / 2, H / 2 + 60, 13, '#8fa6bc', 550, 'center');
}
