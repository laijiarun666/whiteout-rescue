// render.js — a small software 3D renderer on a 2D canvas. Snowfield mesh,
// pine forest, orange tents, one very orange aeroplane. No engine, no assets:
// every triangle below is computed from the heightfield in world.js.

import { WORLD, TREES, CLOUDS, terrainHeight, campElevation, stripFrame, hash2 } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Camera basis from the plane: chase sits behind and above her, cockpit sits
// in the left seat. Both share one projection so HUD markers line up.
export function makeCamera(state, W, H) {
  const p = state.plane;
  const heading = state.camHeading ?? p.heading;
  const pitch = state.camera === 'cockpit' ? p.pitch * 0.82 - 0.02 : p.pitch * 0.5 - 0.165;
  const fx = Math.sin(heading), fz = -Math.cos(heading);
  const rx = Math.cos(heading), rz = Math.sin(heading);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  // Forward/right/up basis with pitch folded in.
  const fwd = [fx * cp, sp, fz * cp];
  const right = [rx, 0, rz];
  const up = [-fx * sp, cp, -fz * sp];
  let cam;
  if (state.camera === 'cockpit') {
    cam = [p.x + fx * 1.2, p.y + 2.35, p.z + fz * 1.2];
  } else {
    const back = state.camBack ?? 43, high = state.camHigh ?? 9;
    cam = [p.x - fx * back, p.y + high, p.z - fz * back];
    const floor = terrainHeight(cam[0], cam[2]) + 7;
    if (cam[1] < floor) cam[1] = floor;
  }
  const focal = H * 1.02;
  const buffetX = p.buffet ? Math.sin(state.time * 47) * p.buffet * 5 : 0;
  const buffetY = p.buffet ? Math.cos(state.time * 53) * p.buffet * 4 : 0;
  return {
    cam, fwd, right, up, heading, pitch, focal, W, H,
    project(x, y, z) {
      const dx = x - cam[0], dy = y - cam[1], dz = z - cam[2];
      const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      if (cz < 2.5) return null;
      const cx = dx * right[0] + dy * right[1] + dz * right[2];
      const cy = dx * up[0] + dy * up[1] + dz * up[2];
      return {
        x: W / 2 + (cx / cz) * focal + buffetX,
        y: H / 2 - (cy / cz) * focal + buffetY,
        depth: cz, scale: focal / cz,
      };
    },
  };
}

function fogMix(rgb, depth, w) {
  const t = clamp((depth - w.fogNear) / (w.fogFar - w.fogNear), 0, 1);
  const f = t * t * (3 - 2 * t);
  return `rgb(${Math.round(lerp(rgb[0], w.fog[0], f))},${Math.round(lerp(rgb[1], w.fog[1], f))},${Math.round(lerp(rgb[2], w.fog[2], f))})`;
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, W, H, state, cam) {
  const w = state.weather;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, w.skyTop); g.addColorStop(0.52, w.skyMid); g.addColorStop(0.78, w.horizon);
  g.addColorStop(1, w.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun glow, placed by its true direction so it swings as you turn.
  const sx = Math.sin(w.sunAz) * Math.cos(w.sunEl), sy = Math.sin(w.sunEl);
  const sz = -Math.cos(w.sunAz) * Math.cos(w.sunEl);
  const cz = sx * cam.fwd[0] + sy * cam.fwd[1] + sz * cam.fwd[2];
  if (cz > 0.08) {
    const cx = sx * cam.right[0] + sz * cam.right[2];
    const cy = sx * cam.up[0] + sy * cam.up[1] + sz * cam.up[2];
    const px = W / 2 + (cx / cz) * cam.focal, py = H / 2 - (cy / cz) * cam.focal;
    const glow = ctx.createRadialGradient(px, py, 0, px, py, H * 0.55);
    const [r, gg, b] = w.sunColor;
    glow.addColorStop(0, `rgba(${r},${gg},${b},${w.snow > 0.6 ? 0.25 : 0.85})`);
    glow.addColorStop(0.12, `rgba(${r},${gg},${b},0.35)`);
    glow.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(px, py, H * 0.028, 0, 7);
    ctx.fillStyle = `rgba(255,250,238,${w.snow > 0.6 ? 0.35 : 0.95})`; ctx.fill();
  }
  // Far ridge silhouettes, two hazy layers, for depth beyond the mesh.
  const horizonY = H / 2 + Math.tan(cam.pitch) * cam.focal;
  for (const [layer, alpha, amp, base] of [[0, 0.34, 0.16, 0.02], [1, 0.5, 0.1, 0.055]]) {
    ctx.beginPath();
    ctx.moveTo(-4, H);
    for (let x = -4; x <= W + 4; x += 14) {
      const ang = cam.heading + (x / W - 0.5) * 1.55 + layer * 2.4;
      const n = 0.55 + 0.45 * Math.sin(ang * 3.1 + layer * 5) * Math.sin(ang * 7.3 - layer * 2)
        + 0.3 * Math.sin(ang * 13.7 + layer);
      ctx.lineTo(x, horizonY - H * (base + amp * Math.max(0.08, n)));
    }
    ctx.lineTo(W + 4, H);
    ctx.closePath();
    ctx.fillStyle = fogMix(layer ? [126, 150, 182] : [158, 178, 205], w.fogFar * 0.8, w);
    ctx.globalAlpha = alpha * (w.snow > 0.6 ? 0.35 : 1);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawClouds(ctx, state, cam) {
  const w = state.weather;
  const puffs = [];
  for (const c of CLOUDS) {
    const x = c.x + ((state.time * c.drift) % 7200) - 0;
    const p = cam.project(x > 3600 ? x - 7200 : x, c.y, c.z);
    if (p && p.depth < w.fogFar * 1.2) puffs.push([p, c]);
  }
  puffs.sort((a, b) => b[0].depth - a[0].depth);
  for (const [p, c] of puffs) {
    const r = c.r * p.scale;
    if (r < 6) continue;
    const fade = clamp(1 - p.depth / (w.fogFar * 1.15), 0, 1) * 0.5;
    for (let i = 0; i < 5; i++) {
      const ox = (hash2(c.x, i) - 0.5) * r * 1.7;
      const oy = (hash2(i, c.z) - 0.5) * r * 0.34;
      const rr = r * (0.42 + hash2(i * 3, c.x) * 0.4);
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, rr, rr * 0.36, 0, 0, 7);
      ctx.fillStyle = `${w.cloudTint}${(fade * 0.55).toFixed(3)})`;
      ctx.fill();
    }
  }
}

// The snowfield mesh. Colour is the story: blue-shadowed snow, grey rock on
// the steeps, dark pine floor in the valleys, glass-pale lake ice.
function drawTerrain(ctx, state, cam) {
  const w = state.weather, p = state.plane;
  const step = 125, extent = 2500;
  const cx0 = Math.round(p.x / step) * step, cz0 = Math.round(p.z / step) * step;
  const n = Math.floor(extent / step);
  const verts = [];
  for (let j = -n; j <= n; j++) {
    verts[j + n] = [];
    for (let i = -n; i <= n; i++) {
      const x = cx0 + i * step, z = cz0 + j * step;
      const y = terrainHeight(x, z);
      verts[j + n][i + n] = { x, y, z, s: cam.project(x, y, z) };
    }
  }
  const sun = [Math.sin(w.sunAz) * Math.cos(w.sunEl), Math.sin(w.sunEl), -Math.cos(w.sunAz) * Math.cos(w.sunEl)];
  const tris = [];
  for (let j = 0; j < 2 * n; j++) {
    for (let i = 0; i < 2 * n; i++) {
      const a = verts[j][i], b = verts[j][i + 1], c = verts[j + 1][i + 1], d = verts[j + 1][i];
      tris.push([a, b, c], [a, c, d]);
    }
  }
  const drawn = [];
  for (const tri of tris) {
    if (!tri[0].s || !tri[1].s || !tri[2].s) continue;
    const depth = (tri[0].s.depth + tri[1].s.depth + tri[2].s.depth) / 3;
    if (depth > w.fogFar * 1.25) continue;
    drawn.push([depth, tri]);
  }
  drawn.sort((a, b) => b[0] - a[0]);
  const L = WORLD.lake;
  for (const [depth, tri] of drawn) {
    const mx = (tri[0].x + tri[1].x + tri[2].x) / 3;
    const my = (tri[0].y + tri[1].y + tri[2].y) / 3;
    const mz = (tri[0].z + tri[1].z + tri[2].z) / 3;
    // Facet normal from the triangle itself: cheap, and the low-poly
    // shading is the style. Slope is how far that normal leans from up.
    const ux = tri[1].x - tri[0].x, uy = tri[1].y - tri[0].y, uz = tri[1].z - tri[0].z;
    const vx = tri[2].x - tri[0].x, vy = tri[2].y - tri[0].y, vz = tri[2].z - tri[0].z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const inv = 1 / Math.max(Math.hypot(nx, ny, nz), 0.0001);
    nx *= inv; ny *= inv; nz *= inv;
    const slope = Math.hypot(nx, nz) / Math.max(ny, 0.12);
    const dot = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
    const shade = 0.62 + w.ambient * 0.32 + (1 - w.ambient) * 0.42 * dot;
    // Snow is the default everywhere; rock only shows on the true steeps,
    // pine floor only low in the valleys, and shadowed snow goes blue.
    let base = [243, 248, 253];
    const shadowBlue = [198, 216, 240];
    base = base.map((v, k) => lerp(shadowBlue[k], v, clamp(dot * 1.5, 0, 1)));
    const inLake = ((mx - L.x) / L.rx) ** 2 + ((mz - L.z) / L.rz) ** 2 < 0.92;
    if (inLake) base = [176, 218, 232];
    else if (slope > 1.0) {
      const rock = slope > 1.5 ? [150, 148, 148] : [196, 202, 212];
      const t = clamp((slope - 1.0) / 0.6, 0, 1);
      base = base.map((v, k) => lerp(v, rock[k], t * 0.92));
    } else if (my < 500 && slope < 0.4) {
      const t = clamp((500 - my) / 230, 0, 1) * clamp((0.4 - slope) / 0.22, 0, 1);
      const floor = [96, 124, 102];
      base = base.map((v, k) => lerp(v, floor[k], t * 0.78));
    }
    // Wind-scoured sparkle bands on the high snow.
    const sparkle = my > 800 ? hash2(Math.round(mx / step), Math.round(mz / step)) * 14 : 0;
    const rgb = [0, 1, 2].map((k) => clamp((base[k] + sparkle) * shade * w.groundTint[k], 0, 255));
    poly(ctx, [tri[0].s, tri[1].s, tri[2].s], fogMix(rgb, depth, w));
  }
}

function drawTrees(ctx, state, cam) {
  const w = state.weather, p = state.plane;
  const near = [];
  for (const t of TREES) {
    const dx = t.x - p.x, dz = t.z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 2300 * 2300) near.push([d2, t]);
  }
  near.sort((a, b) => b[0] - a[0]);
  const cap = near.slice(-650);
  for (const [, t] of cap) {
    const base = cam.project(t.x, t.y, t.z);
    if (!base || base.depth > w.fogFar) continue;
    const hgt = 30 * t.s * base.scale;
    if (hgt < 2.5) continue;
    const wid = hgt * 0.34;
    const lean = t.lean * hgt;
    const dark = fogMix([30, 58, 46], base.depth, w);
    const mid = fogMix([40, 76, 58], base.depth, w);
    // Trunk, then three stacked boughs with snow on the shoulders.
    ctx.fillStyle = fogMix([74, 54, 40], base.depth, w);
    ctx.fillRect(base.x - wid * 0.05, base.y - hgt * 0.16, wid * 0.1, hgt * 0.16);
    for (let tier = 0; tier < 3; tier++) {
      const ty = base.y - hgt * (0.12 + tier * 0.27);
      const tw = wid * (1 - tier * 0.26);
      const topY = ty - hgt * 0.42;
      const topX = base.x + lean * (tier + 1) * 0.4;
      poly(ctx, [{ x: base.x - tw, y: ty }, { x: base.x + tw, y: ty }, { x: topX, y: topY }],
        tier === 1 ? mid : dark);
      if (hgt > 14) {
        ctx.beginPath();
        ctx.moveTo(topX - tw * 0.34, topY + hgt * 0.15);
        ctx.lineTo(topX + tw * 0.34, topY + hgt * 0.15);
        ctx.lineTo(topX, topY);
        ctx.closePath();
        ctx.fillStyle = fogMix([232, 240, 248], base.depth, w);
        ctx.fill();
      }
    }
  }
}

// A yaw-rotated box as sorted faces; buildings, tents' crates, the hangar.
function drawBox(ctx, cam, w, cx, cy, cz, sx, sy, sz, yaw, colors) {
  const fx = Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = Math.sin(yaw);
  const corner = (a, b, c) => [cx + rx * a * sx / 2 + fx * c * sz / 2,
    cy + b * sy / 2, cz + rz * a * sx / 2 + fz * c * sz / 2];
  const faces = [
    [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], colors[0]],
    [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1], colors[1]],
    [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], colors[2]],
    [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1], colors[2]],
    [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], colors[1]],
  ];
  const drawn = [];
  for (const f of faces) {
    const pts = f.slice(0, 4).map(([a, b, c]) => { const v = corner(a, b, c); return cam.project(v[0], v[1], v[2]); });
    if (pts.some((q) => !q)) continue;
    drawn.push([pts.reduce((s, q) => s + q.depth, 0) / 4, pts, f[4]]);
  }
  drawn.sort((a, b) => b[0] - a[0]);
  for (const [depth, pts, color] of drawn) poly(ctx, pts, fogMix(color, depth, w));
}

function groundQuad(ctx, cam, w, points, color, alpha = 1) {
  const pts = points.map(([x, z, lift = 2.5]) => cam.project(x, terrainHeight(x, z) + lift, z));
  if (pts.some((q) => !q)) return;
  ctx.globalAlpha = alpha;
  poly(ctx, pts, fogMix(color, pts[0].depth, w));
  ctx.globalAlpha = 1;
}

// Cheap line-of-sight: sample the ridge between camera and object so strips
// and camps do not shine through mountains they are hiding behind.
function occluded(cam, x, y, z) {
  for (let t = 0.18; t < 0.88; t += 0.1) {
    const px = cam.cam[0] + (x - cam.cam[0]) * t;
    const py = cam.cam[1] + (y - cam.cam[1]) * t;
    const pz = cam.cam[2] + (z - cam.cam[2]) * t;
    if (terrainHeight(px, pz) > py) return true;
  }
  return false;
}

function drawStrip(ctx, state, cam, strip, highlighted) {
  const w = state.weather;
  if (!highlighted && occluded(cam, strip.x, strip.elev + 30, strip.z)) return;
  const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
  const rx = Math.cos(strip.heading), rz = Math.sin(strip.heading);
  const at = (along, across, lift = 2.2) => cam.project(
    strip.x + fx * along + rx * across, strip.elev + lift, strip.z + fz * along + rz * across);
  const corners = [at(-strip.length / 2, -strip.width / 2), at(-strip.length / 2, strip.width / 2),
    at(strip.length / 2, strip.width / 2), at(strip.length / 2, -strip.width / 2)];
  if (corners.some((q) => !q)) return;
  // Packed snow, slightly blue against the loose field, orange edge markers.
  poly(ctx, corners, fogMix([214, 228, 240], corners[0].depth, w));
  const centre = [at(-strip.length / 2 + 30, 0, 3), at(strip.length / 2 - 30, 0, 3)];
  if (centre[0] && centre[1]) {
    ctx.beginPath(); ctx.moveTo(centre[0].x, centre[0].y); ctx.lineTo(centre[1].x, centre[1].y);
    ctx.setLineDash([14, 18]); ctx.lineWidth = Math.max(1.5, centre[0].scale * 1.6);
    ctx.strokeStyle = 'rgba(255,122,26,0.85)'; ctx.stroke(); ctx.setLineDash([]);
  }
  // Threshold bars at both ends.
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const a = at(end * (strip.length / 2 - 26), i * strip.width / 5.4 - 5, 3);
      const b = at(end * (strip.length / 2 - 26), i * strip.width / 5.4 + 5, 3);
      const c = at(end * (strip.length / 2 - 74), i * strip.width / 5.4 + 5, 3);
      const d = at(end * (strip.length / 2 - 74), i * strip.width / 5.4 - 5, 3);
      if (a && b && c && d) poly(ctx, [a, b, c, d], fogMix([250, 252, 255], a.depth, w));
    }
  }
  // Edge lights: amber dots that punch through the whiteout.
  const pulse = 0.72 + 0.28 * Math.sin(state.time * 4);
  for (let along = -strip.length / 2; along <= strip.length / 2; along += 76) {
    for (const side of [-1, 1]) {
      const q = at(along, side * (strip.width / 2 + 7), 4.5);
      if (!q) continue;
      const r = clamp(q.scale * 2.6, 1.2, 7) * (highlighted ? 1.5 : 1);
      const glow = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.4);
      glow.addColorStop(0, `rgba(255,170,60,${0.9 * pulse})`);
      glow.addColorStop(1, 'rgba(255,140,30,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(q.x, q.y, r * 3.4, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.55, 0, 7);
      ctx.fillStyle = '#ffd9a0'; ctx.fill();
    }
  }
}

function drawCamp(ctx, state, cam, camp) {
  const w = state.weather;
  const y = campElevation(camp);
  const base = cam.project(camp.x, y, camp.z);
  if (!base || base.depth > w.fogFar * 1.1) return;
  if (occluded(cam, camp.x, y + 24, camp.z)) return;
  // Tents: orange prisms, the colour of being found.
  for (let i = 0; i < 3; i++) {
    const tx = camp.x + (hash2(camp.x, i) - 0.5) * 90;
    const tz = camp.z + (hash2(i, camp.z) - 0.5) * 90;
    drawBox(ctx, cam, w, tx, terrainHeight(tx, tz) + 5, tz, 17, 10, 22, hash2(i, camp.x) * 3,
      [[255, 122, 26], [232, 102, 18], [196, 82, 14]]);
  }
  drawBox(ctx, cam, w, camp.x + 26, y + 3.5, camp.z + 18, 11, 7, 11, 0.4,
    [[150, 112, 70], [128, 94, 58], [106, 78, 48]]);
  // Flare: a red star with a smoke column leaning downwind.
  const flare = cam.project(camp.x, y + 9, camp.z);
  if (flare) {
    const flicker = 0.8 + 0.2 * Math.sin(state.time * 13 + camp.x);
    const r = clamp(flare.scale * 5, 2, 16) * flicker;
    const glow = ctx.createRadialGradient(flare.x, flare.y, 0, flare.x, flare.y, r * 4);
    glow.addColorStop(0, 'rgba(255,70,40,0.95)');
    glow.addColorStop(0.35, 'rgba(255,90,40,0.4)');
    glow.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(flare.x, flare.y, r * 4, 0, 7); ctx.fill();
    for (let i = 1; i <= 7; i++) {
      const t = i / 7;
      const q = cam.project(
        camp.x + w.wind[0] * t * 9 + Math.sin(state.time * 1.4 + i * 1.7) * 4,
        y + 12 + t * 95, camp.z + w.wind[1] * t * 9);
      if (!q) continue;
      ctx.beginPath();
      ctx.arc(q.x, q.y, clamp(q.scale * (5 + t * 17), 1.5, 42), 0, 7);
      ctx.fillStyle = `rgba(238,120,90,${0.2 * (1 - t) + 0.04})`;
      ctx.fill();
    }
  }
  // The party itself: tiny bright figures waving beside the tents.
  for (let i = 0; i < camp.people; i++) {
    const px = camp.x - 14 + i * 7, pz = camp.z + 26 + (i % 2) * 6;
    const feet = cam.project(px, terrainHeight(px, pz), pz);
    const head = cam.project(px, terrainHeight(px, pz) + 6.4, pz);
    if (!feet || !head || feet.depth > 1500) continue;
    ctx.beginPath(); ctx.moveTo(feet.x, feet.y); ctx.lineTo(head.x, head.y);
    ctx.lineWidth = clamp(feet.scale * 1.7, 1, 5);
    ctx.strokeStyle = i % 2 ? '#e63b2e' : '#ff7a1a'; ctx.stroke();
    ctx.beginPath(); ctx.arc(head.x, head.y, clamp(feet.scale * 1.1, 0.8, 3.4), 0, 7);
    ctx.fillStyle = '#ffd9b8'; ctx.fill();
  }
}

function drawBase(ctx, state, cam) {
  const w = state.weather;
  if (occluded(cam, 225, terrainHeight(225, 1560) + 40, 1560)) return;
  const bx = 225, bz = 1560, by = terrainHeight(bx, bz);
  drawBox(ctx, cam, w, bx, by + 17, bz, 96, 34, 130, 0.12,
    [[92, 116, 140], [70, 92, 116], [54, 72, 94]]);
  drawBox(ctx, cam, w, bx - 52, by + 13, bz, 8, 26, 84, 0.12,
    [[255, 122, 26], [232, 102, 18], [196, 82, 14]]);
  drawBox(ctx, cam, w, 275, terrainHeight(275, 1390) + 26, 1390, 26, 52, 26, 0,
    [[210, 220, 230], [168, 182, 198], [138, 154, 172]]);
  drawBox(ctx, cam, w, 275, terrainHeight(275, 1390) + 56, 1390, 34, 10, 34, 0,
    [[44, 66, 92], [34, 52, 74], [26, 40, 58]]);
  // Windsock, telling the truth about the valley wind.
  const wx = -95, wz = 1330, wy = terrainHeight(wx, wz);
  const poleTop = cam.project(wx, wy + 30, wz), poleBase = cam.project(wx, wy, wz);
  if (poleTop && poleBase) {
    ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(poleTop.x, poleTop.y);
    ctx.lineWidth = Math.max(1, poleBase.scale); ctx.strokeStyle = '#dfe8f0'; ctx.stroke();
    const sockEnd = cam.project(wx + w.wind[0] * 2.6, wy + 28.5 + Math.sin(state.time * 3) * 0.8,
      wz + w.wind[1] * 2.6);
    if (sockEnd) {
      ctx.beginPath(); ctx.moveTo(poleTop.x, poleTop.y); ctx.lineTo(sockEnd.x, sockEnd.y);
      ctx.lineWidth = clamp(poleBase.scale * 2.4, 1.5, 8);
      ctx.strokeStyle = '#ff7a1a'; ctx.stroke();
    }
  }
}

function drawGate(ctx, state, cam, obj, active) {
  const w = state.weather;
  const rx = Math.cos(obj.heading), rz = Math.sin(obj.heading);
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const q = cam.project(obj.x + rx * Math.cos(a) * obj.r,
      obj.y + Math.sin(a) * obj.r, obj.z + rz * Math.cos(a) * obj.r);
    if (!q) return;
    pts.push(q);
  }
  const depth = pts[0].depth;
  if (depth > w.fogFar * 1.15) return;
  // Glassy disc, then the ring itself in alternating rescue colours.
  ctx.beginPath();
  pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
  ctx.closePath();
  ctx.fillStyle = active ? 'rgba(255,150,50,0.10)' : 'rgba(160,200,235,0.07)';
  ctx.fill();
  const width = clamp(pts[0].scale * 3.2, 2, 15);
  for (let i = 0; i < 28; i++) {
    ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.lineWidth = width;
    ctx.strokeStyle = active
      ? (i % 2 ? '#ff7a1a' : '#fff4e6')
      : (i % 2 ? 'rgba(140,180,220,0.75)' : 'rgba(240,248,255,0.75)');
    ctx.stroke();
  }
  if (active) {
    // Beacon pillars so the ring reads from a valley away.
    for (const s of [-1, 1]) {
      const foot = cam.project(obj.x + rx * s * obj.r, terrainHeight(obj.x + rx * s * obj.r, obj.z + rz * s * obj.r), obj.z + rz * s * obj.r);
      const top = cam.project(obj.x + rx * s * obj.r, obj.y + obj.r, obj.z + rz * s * obj.r);
      if (foot && top) {
        const grad = ctx.createLinearGradient(foot.x, foot.y, top.x, top.y);
        grad.addColorStop(0, 'rgba(255,140,40,0)');
        grad.addColorStop(1, 'rgba(255,140,40,0.4)');
        ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(top.x, top.y);
        ctx.lineWidth = clamp(width * 0.8, 1.5, 9); ctx.strokeStyle = grad; ctx.stroke();
      }
    }
  }
}

function drawGroundTarget(ctx, state, cam, obj) {
  const pulse = 1 + Math.sin(state.time * 3.2) * 0.05;
  for (const [r, color, alpha] of [[obj.r, [255, 122, 26], 0.16], [obj.r * 0.55, [255, 160, 60], 0.2]]) {
    const pts = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const x = obj.x + Math.cos(a) * r * pulse, z = obj.z + Math.sin(a) * r * pulse;
      const q = cam.project(x, terrainHeight(x, z) + 3.5, z);
      if (!q) return;
      pts.push(q);
    }
    ctx.globalAlpha = alpha;
    poly(ctx, pts, fogMix(color, pts[0].depth, state.weather));
    ctx.globalAlpha = 1;
    ctx.beginPath();
    pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    ctx.lineWidth = clamp(pts[0].scale * 2.4, 1.5, 9);
    ctx.strokeStyle = '#ff7a1a'; ctx.stroke();
  }
  // A light column over the drop zone.
  const foot = cam.project(obj.x, terrainHeight(obj.x, obj.z) + 4, obj.z);
  const top = cam.project(obj.x, terrainHeight(obj.x, obj.z) + 190, obj.z);
  if (foot && top) {
    const grad = ctx.createLinearGradient(foot.x, foot.y, top.x, top.y);
    grad.addColorStop(0, 'rgba(255,140,40,0.5)');
    grad.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(top.x, top.y);
    ctx.lineWidth = clamp(foot.scale * 5, 2, 16); ctx.strokeStyle = grad; ctx.stroke();
  }
}

function drawCrates(ctx, state, cam) {
  for (const crate of state.crates) {
    const q = cam.project(crate.x, crate.y, crate.z);
    if (!q) continue;
    if (!crate.landed) {
      // Parachute canopy above the falling crate.
      const canopy = cam.project(crate.x, crate.y + 13, crate.z);
      if (canopy) {
        const r = clamp(canopy.scale * 11, 3, 60);
        ctx.beginPath();
        ctx.ellipse(canopy.x, canopy.y, r, r * 0.42, 0, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = '#ff7a1a'; ctx.fill();
        ctx.beginPath();
        ctx.ellipse(canopy.x, canopy.y, r * 0.55, r * 0.24, 0, Math.PI, 0);
        ctx.closePath(); ctx.fillStyle = '#fff4e6'; ctx.fill();
        ctx.beginPath();
        ctx.moveTo(canopy.x - r, canopy.y); ctx.lineTo(q.x, q.y);
        ctx.moveTo(canopy.x + r, canopy.y); ctx.lineTo(q.x, q.y);
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(60,50,40,0.7)'; ctx.stroke();
      }
    }
    drawBox(ctx, cam, state.weather, crate.x, crate.y, crate.z, 7, 6, 7, crate.spin ?? 0,
      [[196, 142, 84], [168, 118, 66], [140, 96, 52]]);
  }
}

// The aeroplane herself: high wing, fat tyres swapped for skis, rescue orange
// with cream belly and white wingtips. Built from sections and boxes, lit by
// fixed face shades so she reads at a glance against the snow.
function planeTransform(plane) {
  const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
  const rx = Math.cos(plane.heading), rz = Math.sin(plane.heading);
  const cb = Math.cos(plane.bank), sb = Math.sin(plane.bank);
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  return (x, y, z) => {
    const x1 = x * cb + y * sb, y1 = -x * sb + y * cb;
    const y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp;
    return [plane.x + rx * x1 - fx * z2, plane.y + y2, plane.z + rz * x1 - fz * z2];
  };
}

function drawPlane(ctx, state, cam) {
  const plane = state.plane, w = state.weather;
  const T = planeTransform(plane);
  const faces = [];
  const addFace = (pts, color) => {
    const screen = pts.map(([x, y, z]) => { const v = T(x, y, z); return cam.project(v[0], v[1], v[2]); });
    if (screen.some((q) => !q)) return;
    faces.push([screen.reduce((s, q) => s + q.depth, 0) / screen.length, screen, color]);
  };
  const addBox = (cx, cy, cz, sx, sy, sz, top, side) => {
    const c = (a, b, d) => [cx + a * sx / 2, cy + b * sy / 2, cz + d * sz / 2];
    addFace([c(-1, 1, -1), c(1, 1, -1), c(1, 1, 1), c(-1, 1, 1)], top);
    addFace([c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)], side);
    addFace([c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)], side);
    addFace([c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1), c(-1, -1, -1)], side);
    addFace([c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], side);
    addFace([c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)], [246, 238, 224]);
  };
  // Fuselage sections, nose to tail: [z, halfWidth, topY, bottomY].
  const sections = [
    [-6.4, 0.55, 0.75, -0.65], [-4.6, 1.35, 1.25, -1.15], [-1.8, 1.6, 1.85, -1.3],
    [1.6, 1.5, 1.7, -1.2], [4.4, 0.95, 1.25, -0.7], [6.6, 0.34, 0.85, -0.1],
  ];
  const ring = ([z, hw, top, bot]) => [
    [0, top, z], [hw, top * 0.45, z], [hw, bot * 0.5, z],
    [0, bot, z], [-hw, bot * 0.5, z], [-hw, top * 0.45, z],
  ];
  const shadeBySegment = [[255, 138, 40], [255, 122, 26], [246, 236, 220], [246, 236, 220], [232, 102, 18], [255, 138, 40]];
  for (let s = 0; s < sections.length - 1; s++) {
    const a = ring(sections[s]), b = ring(sections[s + 1]);
    for (let i = 0; i < 6; i++) {
      addFace([a[i], a[(i + 1) % 6], b[(i + 1) % 6], b[i]], shadeBySegment[i]);
    }
  }
  // Cabin glass, wrapped dark against the orange.
  addBox(0, 1.28, -2.5, 2.9, 1.15, 2.6, [38, 62, 88], [30, 50, 72]);
  // High wing with white tips and a rescue stripe; tail feathers to match.
  addBox(0, 2.05, -1.15, 17.6, 0.34, 2.9, [255, 130, 32], [214, 92, 16]);
  addBox(-8.15, 2.06, -1.15, 1.5, 0.36, 2.92, [250, 248, 244], [226, 222, 214]);
  addBox(8.15, 2.06, -1.15, 1.5, 0.36, 2.92, [250, 248, 244], [226, 222, 214]);
  addBox(0, 0.95, 6.1, 6.4, 0.26, 1.9, [255, 130, 32], [214, 92, 16]);
  addBox(0, 2.15, 6.15, 0.3, 2.7, 2.1, [255, 122, 26], [232, 102, 18]);
  addBox(0, 3.1, 6.5, 0.34, 0.85, 1.1, [250, 248, 244], [226, 222, 214]);
  // Skis and their struts — she lands where wheels would bury themselves.
  for (const s of [-1, 1]) {
    addBox(s * 1.85, -2.55, -0.7, 0.62, 0.22, 8.2, [52, 58, 66], [38, 44, 52]);
    addBox(s * 1.85, -2.2, -4.55, 0.6, 0.2, 1.5, [52, 58, 66], [38, 44, 52]);
    addBox(s * 1.55, -1.75, -2.2, 0.2, 1.7, 0.2, [40, 46, 54], [40, 46, 54]);
    addBox(s * 1.55, -1.75, 1.1, 0.2, 1.7, 0.2, [40, 46, 54], [40, 46, 54]);
    // Wing struts.
    addBox(s * 3.4, 0.55, -1.5, 4.6, 0.16, 0.16, [60, 66, 74], [60, 66, 74]);
  }
  faces.sort((a, b) => b[0] - a[0]);
  for (const [depth, pts, color] of faces) {
    poly(ctx, pts, fogMix(color, Math.min(depth, w.fogNear * 0.5), w));
    ctx.beginPath();
    pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(90,40,10,0.28)';
    ctx.stroke();
  }
  // Propeller: a translucent disc and two blades, spinning with the throttle.
  const hubV = T(0, 0.15, -6.75);
  const hub = cam.project(hubV[0], hubV[1], hubV[2]);
  if (hub) {
    const disc = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const v = T(Math.cos(a) * 2.85, 0.15 + Math.sin(a) * 2.85, -6.7);
      const q = cam.project(v[0], v[1], v[2]);
      if (q) disc.push(q);
    }
    if (disc.length > 8) {
      ctx.beginPath();
      disc.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.closePath();
      ctx.fillStyle = `rgba(40,36,34,${0.1 + plane.throttle * 0.16})`;
      ctx.fill();
    }
    for (const off of [0, Math.PI]) {
      const a = plane.propAngle + off;
      const tipV = T(Math.cos(a) * 2.8, 0.15 + Math.sin(a) * 2.8, -6.78);
      const tip = cam.project(tipV[0], tipV[1], tipV[2]);
      if (tip) {
        ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(tip.x, tip.y);
        ctx.lineWidth = clamp(hub.scale * 0.55, 2, 9);
        ctx.strokeStyle = 'rgba(34,30,28,0.85)'; ctx.stroke();
        ctx.beginPath(); ctx.arc(tip.x, tip.y, clamp(hub.scale * 0.34, 1.5, 6), 0, 7);
        ctx.fillStyle = '#ffd23e'; ctx.fill();
      }
    }
    ctx.beginPath(); ctx.arc(hub.x, hub.y, clamp(hub.scale * 0.62, 2.5, 12), 0, 7);
    ctx.fillStyle = '#e85d0c'; ctx.fill();
  }
  // Snow spray off the skis when she is low and fast, or rolling.
  const agl = plane.y - terrainHeight(plane.x, plane.z);
  if (agl < 26 && plane.speed > 14) {
    for (let i = 0; i < 26; i++) {
      const back = 6 + hash2(i, Math.floor(state.time * 9)) * 22;
      const side = (hash2(i * 7, Math.floor(state.time * 9)) - 0.5) * 6;
      const v = T(side, -2.4 + hash2(i, 3) * 2.2, back);
      const q = cam.project(v[0], Math.max(v[1], terrainHeight(v[0], v[2]) + 1), v[2]);
      if (!q) continue;
      ctx.beginPath();
      ctx.arc(q.x, q.y, clamp(q.scale * (1.6 + hash2(i, 5) * 2.6), 1, 15), 0, 7);
      ctx.fillStyle = `rgba(250,252,255,${0.34 * (1 - agl / 26)})`;
      ctx.fill();
    }
  }
}

function drawShadow(ctx, state, cam) {
  const p = state.plane;
  const ground = terrainHeight(p.x, p.z);
  const agl = p.y - ground;
  if (agl > 420) return;
  const q = cam.project(p.x, ground + 2.6, p.z);
  if (!q) return;
  const r = clamp(q.scale * (13 + agl * 0.05), 4, 190);
  ctx.beginPath();
  ctx.ellipse(q.x, q.y, r, r * 0.34, 0, 0, 7);
  ctx.fillStyle = `rgba(38,58,92,${0.34 * (1 - agl / 420)})`;
  ctx.fill();
}

function drawCockpitFrame(ctx, W, H, state) {
  const p = state.plane;
  // Pillars and glareshield: the world framed like a pilot sees it.
  ctx.fillStyle = '#1d242e';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.045, 0); ctx.lineTo(W * 0.105, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W * 0.955, 0); ctx.lineTo(W * 0.895, H); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, H * 0.04);
  ctx.beginPath();
  ctx.moveTo(W * 0.07, H); ctx.lineTo(W * 0.1, H * 0.815);
  ctx.quadraticCurveTo(W * 0.5, H * 0.765, W * 0.9, H * 0.815);
  ctx.lineTo(W * 0.93, H); ctx.closePath();
  const panel = ctx.createLinearGradient(0, H * 0.78, 0, H);
  panel.addColorStop(0, '#2c3540'); panel.addColorStop(1, '#141a22');
  ctx.fillStyle = panel; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W * 0.1, H * 0.815);
  ctx.quadraticCurveTo(W * 0.5, H * 0.765, W * 0.9, H * 0.815);
  ctx.lineWidth = 3; ctx.strokeStyle = '#ff7a1a'; ctx.stroke();
  // Orange cowling rising over the panel, prop disc turning over it.
  ctx.beginPath();
  ctx.moveTo(W * 0.36, H * 0.845);
  ctx.quadraticCurveTo(W * 0.42, H * 0.735, W * 0.5, H * 0.725);
  ctx.quadraticCurveTo(W * 0.58, H * 0.735, W * 0.64, H * 0.845);
  ctx.closePath();
  const cowl = ctx.createLinearGradient(0, H * 0.72, 0, H * 0.86);
  cowl.addColorStop(0, '#ff8a28'); cowl.addColorStop(1, '#c74e08');
  ctx.fillStyle = cowl; ctx.fill();
  ctx.beginPath();
  ctx.ellipse(W / 2, H * 0.665, W * 0.14, H * 0.26, 0, 0, 7);
  ctx.fillStyle = `rgba(40,36,34,${0.07 + p.throttle * 0.11})`; ctx.fill();
  ctx.beginPath();
  ctx.ellipse(W / 2, H * 0.665, W * 0.14, H * 0.26, 0, 0, 7);
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(40,36,34,0.35)'; ctx.stroke();
  const a = p.propAngle;
  ctx.beginPath();
  ctx.moveTo(W / 2 - Math.cos(a) * W * 0.135, H * 0.665 - Math.sin(a) * H * 0.25);
  ctx.lineTo(W / 2 + Math.cos(a) * W * 0.135, H * 0.665 + Math.sin(a) * H * 0.25);
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(34,30,28,0.45)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H * 0.7, 9, 0, 7);
  ctx.fillStyle = '#e85d0c'; ctx.fill();
}

function drawSnowfall(ctx, W, H, state) {
  const amount = state.weather.snow;
  if (amount <= 0.02) return;
  const count = Math.floor(340 * amount);
  const windX = state.weather.wind[0] * 14 - Math.sin(state.plane.heading) * state.plane.speed * 2.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const seed = hash2(i, 31), seed2 = hash2(17, i);
    const speed = 130 + seed * 260 + state.plane.speed * 3.4;
    const fx = seed + seed2 * 0.37 + state.time * windX / (W + 300);
    const fy = seed2 + seed * 0.29 + state.time * speed / (H + 160);
    const x = (fx - Math.floor(fx)) * (W + 300) - 150;
    const y = (fy - Math.floor(fy)) * (H + 160) - 80;
    const len = 5 + seed * 15 + state.plane.speed * 0.16;
    const slant = windX * 0.02;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + slant * len * 0.24, y + len);
    ctx.lineWidth = 1 + seed * 2.1;
    ctx.strokeStyle = `rgba(252,254,255,${0.34 + seed * 0.5})`;
    ctx.stroke();
  }
  // Whiteout breathing at the edges of vision.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(230,238,244,0)');
  v.addColorStop(1, `rgba(230,238,244,${0.5 * amount})`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

// Full frame: sky, range, forest, the works, then the aeroplane and weather.
export function renderScene(ctx, W, H, state, cam) {
  drawSky(ctx, W, H, state, cam);
  drawClouds(ctx, state, cam);
  drawTerrain(ctx, state, cam);
  drawTrees(ctx, state, cam);
  const obj = state.objective;
  for (const strip of WORLD.strips) {
    drawStrip(ctx, state, cam, strip,
      !!obj && (obj.kind === 'land' || obj.kind === 'board' || obj.kind === 'stop')
      && Math.hypot(obj.x - strip.x, obj.z - strip.z) < 500);
  }
  drawBase(ctx, state, cam);
  for (const camp of WORLD.camps) drawCamp(ctx, state, cam, camp);
  // Remaining gates faint, the active one loud.
  if (state.mission) {
    state.mission.objectives.forEach((o, i) => {
      if (o.kind === 'gate' && i >= state.objectiveIndex && i <= state.objectiveIndex + 1) {
        if (i === state.objectiveIndex || !occluded(cam, o.x, o.y, o.z)) {
          drawGate(ctx, state, cam, o, i === state.objectiveIndex);
        }
      }
    });
  }
  if (obj && obj.kind === 'drop') drawGroundTarget(ctx, state, cam, obj);
  if (obj && (obj.kind === 'board' || obj.kind === 'stop')) {
    groundQuad(ctx, cam, state.weather,
      [[obj.x - 90, obj.z - 90], [obj.x + 90, obj.z - 90], [obj.x + 90, obj.z + 90], [obj.x - 90, obj.z + 90]],
      [64, 220, 140], 0.22 + 0.1 * Math.sin(state.time * 4));
  }
  drawCrates(ctx, state, cam);
  drawShadow(ctx, state, cam);
  if (state.camera === 'cockpit') drawCockpitFrame(ctx, W, H, state);
  else drawPlane(ctx, state, cam);
  drawSnowfall(ctx, W, H, state);
  // A gentle vignette to seat the frame.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.52, W / 2, H / 2, H * 1.05);
  v.addColorStop(0, 'rgba(10,18,32,0)');
  v.addColorStop(1, 'rgba(10,18,32,0.24)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}
