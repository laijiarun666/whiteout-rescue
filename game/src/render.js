// render.js — a small software 3D renderer on a 2D canvas. Snowfield mesh,
// pine forest, orange tents, one very orange aeroplane. No engine, no assets:
// every triangle below is computed from the heightfield in world.js.

import {
  WORLD, TREES, ROCKS, CLOUDS, terrainHeight, campElevation, stripFrame,
  hash2, noise2, forestDensity,
} from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Camera basis from the plane: chase sits behind and above her, cockpit sits
// in the left seat. Both share one projection so HUD markers line up.
export function makeCamera(state, W, H) {
  const p = state.plane;
  const heading = state.camHeading ?? p.heading;
  const pitch = state.camera === 'cockpit' ? p.pitch * 0.82 - 0.02 : p.pitch * 0.5 - 0.112 + (state.camPitch || 0);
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

const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgbStr = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

// Aerial perspective, the thing that actually makes mountains recede: the
// fog range sits inside the mesh that exists, and the haze itself warms up
// on the sun's side of the sky, so looking into first light and looking
// away from it are two different paintings.
function fogAmount(depth, w) {
  const t = clamp((depth - w.fogNear) / (w.fogFar - w.fogNear), 0, 1);
  return t * t * (3 - 2 * t);
}

function fogMix(rgb, depth, w, fog = w.fog, extra = 0) {
  const f = clamp(fogAmount(depth, w) + extra, 0, 1);
  return rgbStr(mix3(rgb, fog, f));
}

// Haze colour for a point seen from the camera: cool lavender away from the
// sun, warm gold toward it.
function hazeColor(w, cam, x, z) {
  const dx = x - cam.cam[0], dz = z - cam.cam[2];
  const inv = 1 / Math.max(Math.hypot(dx, dz), 1);
  const toward = (dx * Math.sin(w.sunAz) - dz * Math.cos(w.sunAz)) * inv;
  const t = clamp(0.5 + toward * 0.5, 0, 1);
  return mix3(w.fog, w.fogSun, t * t * 0.9);
}

// Two lights and nothing else: warm sun on the faces that earn it, blue sky
// bounce everywhere, strongest looking up. Every slope, pine and boulder
// goes through this, which is why the whole range agrees about what time
// of day it is.
function litColor(albedo, dot, up, w, ao = 1) {
  const sky = 0.8 + 0.34 * clamp(up, 0, 1);
  const sun = Math.pow(clamp(dot, 0, 1), 1.18);
  return [0, 1, 2].map((k) => clamp(
    albedo[k] * (w.skyLight[k] * sky + w.sunLight[k] * sun) * ao, 0, 255));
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
  const horizonY = H / 2 + Math.tan(cam.pitch) * cam.focal;
  // The gradient hangs off the true horizon, not the screen, so pitching
  // the nose doesn't drag the dawn up and down with you.
  const g = ctx.createLinearGradient(0, horizonY - H * 1.0, 0, horizonY + H * 0.22);
  g.addColorStop(0, w.skyTop);
  g.addColorStop(0.42, w.skyMid);
  g.addColorStop(0.76, w.skyLow);
  g.addColorStop(0.93, w.horizon);
  g.addColorStop(1, w.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Stars that haven't given up yet, placed by direction so they wheel
  // properly as you turn. Only the dark ends of the day get them.
  if (w.stars > 0) {
    for (let i = 0; i < 170; i++) {
      const az = hash2(i, 3.7) * Math.PI * 2;
      const el = 0.14 + hash2(i, 7.3) ** 1.3 * 1.25;
      const sx = Math.sin(az) * Math.cos(el), sy = Math.sin(el), sz = -Math.cos(az) * Math.cos(el);
      const cz = sx * cam.fwd[0] + sy * cam.fwd[1] + sz * cam.fwd[2];
      if (cz < 0.25) continue;
      const cx = sx * cam.right[0] + sz * cam.right[2];
      const cy = sx * cam.up[0] + sy * cam.up[1] + sz * cam.up[2];
      const px = W / 2 + (cx / cz) * cam.focal, py = H / 2 - (cy / cz) * cam.focal;
      if (px < 0 || px > W || py < 0 || py > horizonY) continue;
      const fade = clamp((horizonY - py) / (H * 0.55), 0, 1);
      const twinkle = 0.75 + 0.25 * Math.sin(state.time * 1.7 + i * 2.39);
      ctx.globalAlpha = w.stars * fade * twinkle * (0.35 + hash2(i, 11) * 0.65);
      ctx.fillStyle = '#e8eeff';
      const r = hash2(i, 13) > 0.88 ? 1.7 : 1.05;
      ctx.fillRect(px - r / 2, py - r / 2, r, r);
    }
    ctx.globalAlpha = 1;
  }

  // Aurora over the range at the dark ends of the day: three curtains
  // hanging off the top of the sky, rayed, breathing slowly, wheeling
  // with your heading so turning north brings them overhead.
  if (w.aurora > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bands = [
      { y: -0.02, h: 0.52, hue: '86,255,178', a: 0.66, ph: 0 },
      { y: 0.03, h: 0.42, hue: '64,224,208', a: 0.5, ph: 2.1 },
      { y: 0.12, h: 0.26, hue: '150,120,255', a: 0.17, ph: 4.4 },
    ];
    for (const band of bands) {
      const top = [], bot = [];
      for (let x = -20; x <= W + 20; x += 14) {
        const u = x / W;
        const wave = Math.sin(u * 5.2 + cam.heading * 2.4 + band.ph + state.time * 0.07) * 0.045
          + Math.sin(u * 11.7 - cam.heading * 3.1 + band.ph * 2) * 0.02;
        const yTop = H * (band.y + wave);
        const rays = 0.62 + 0.38 * Math.sin(u * 90 + band.ph * 7 + state.time * 0.35);
        top.push([x, yTop]);
        bot.push([x, yTop + H * band.h * rays]);
      }
      const g = ctx.createLinearGradient(0, H * band.y, 0, H * (band.y + band.h));
      g.addColorStop(0, `rgba(${band.hue},${band.a * w.aurora})`);
      g.addColorStop(0.55, `rgba(${band.hue},${band.a * 0.45 * w.aurora})`);
      g.addColorStop(1, `rgba(${band.hue},0)`);
      ctx.beginPath();
      top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.restore();
  }

  // Sun: a wide warm bloom along the horizon, a tighter halo, then the
  // disc itself. Placed by its true direction so it swings as you turn.
  const sx = Math.sin(w.sunAz) * Math.cos(w.sunEl), sy = Math.sin(w.sunEl);
  const sz = -Math.cos(w.sunAz) * Math.cos(w.sunEl);
  const cz = sx * cam.fwd[0] + sy * cam.fwd[1] + sz * cam.fwd[2];
  const [r, gg, b] = w.sunColor;
  const clear = w.snow > 0.6 ? 0.22 : 1;
  if (cz > -0.35) {
    // Project with a floor on depth so the bloom still stains the frame
    // edge when the sun itself has just left it.
    const dz = Math.max(cz, 0.22);
    const cx = sx * cam.right[0] + sz * cam.right[2];
    const cy = sx * cam.up[0] + sy * cam.up[1] + sz * cam.up[2];
    const px = clamp(W / 2 + (cx / dz) * cam.focal, -W * 0.35, W * 1.35);
    const py = H / 2 - (cy / dz) * cam.focal;
    const bloom = ctx.createRadialGradient(px, horizonY, 0, px, horizonY, H * 1.15);
    bloom.addColorStop(0, `rgba(${r},${gg},${b},${0.5 * clear})`);
    bloom.addColorStop(0.35, `rgba(${r},${gg},${b},${0.2 * clear})`);
    bloom.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, W, H);
    if (cz > 0.08) {
      const halo = ctx.createRadialGradient(px, py, 0, px, py, H * 0.42);
      halo.addColorStop(0, `rgba(255,244,220,${0.9 * clear})`);
      halo.addColorStop(0.1, `rgba(${r},${gg},${b},${0.55 * clear})`);
      halo.addColorStop(0.45, `rgba(${r},${gg},${b},${0.16 * clear})`);
      halo.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);
      ctx.beginPath(); ctx.arc(px, py, H * 0.026, 0, 7);
      ctx.fillStyle = `rgba(255,250,238,${0.35 + 0.6 * clear})`; ctx.fill();
    }
  }

  // Ranges beyond the mesh: three ridged silhouettes dissolving into the
  // haze. Integer frequencies keep the profile seamless as you turn a full
  // circle, and the crest of the nearest layer catches the light.
  const layers = [
    { amp: 0.21, base: 0.015, seed: 5.2, shade: 0.16, alpha: 0.62 },
    { amp: 0.155, base: 0.01, seed: 11.7, shade: 0.34, alpha: 0.8 },
    { amp: 0.105, base: 0.005, seed: 2.9, shade: 0.55, alpha: 0.95 },
  ];
  layers.forEach((layer, li) => {
    const crest = [];
    for (let x = -6; x <= W + 6; x += 7) {
      const ang = cam.heading + Math.atan((x - W / 2) / cam.focal);
      const a = ang + layer.seed;
      const n = (1 - Math.abs(Math.sin(a * 3))) * 0.42
        + (1 - Math.abs(Math.sin(a * 7 + 1.7))) * 0.3
        + (1 - Math.abs(Math.sin(a * 15 + 4.1))) * 0.18
        + (1 - Math.abs(Math.sin(a * 31 + 2.3))) * 0.1;
      crest.push([x, horizonY - H * (layer.base + layer.amp * (0.18 + n * 0.95)), ang]);
    }
    // One fill per layer, but the colour slides from cool to sun-warmed
    // across the frame using a horizontal gradient sampled at the edges.
    const left = crest[0][2], right = crest[crest.length - 1][2];
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    for (const [t, ang] of [[0, left], [0.5, (left + right) / 2], [1, right]]) {
      const toward = clamp(0.5 + 0.5 * Math.cos(ang - w.sunAz), 0, 1);
      const haze = mix3(w.fog, w.fogSun, toward * toward * 0.9);
      grad.addColorStop(t, rgbStr(mix3(haze, [62, 80, 118], layer.shade)));
    }
    ctx.beginPath();
    ctx.moveTo(-6, H);
    for (const [x, y] of crest) ctx.lineTo(x, y);
    ctx.lineTo(W + 6, H);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.globalAlpha = layer.alpha * (w.snow > 0.6 ? 0.3 : 1);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (li === 2 && w.snow <= 0.6) {
      ctx.beginPath();
      crest.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = `rgba(${r},${gg},${b},0.4)`;
      ctx.stroke();
    }
  });
}

// Clouds are painted once per weather into soft sprites — dozens of radial
// gradient puffs, shaded underneath, lit on top — then stamped out at
// whatever size the projection asks for. Hard-edged ellipses need not apply.
let cloudSprites = null, cloudKey = '';
function makeCloudSprites(w) {
  if (cloudKey === w.label && cloudSprites) return cloudSprites;
  cloudKey = w.label;
  cloudSprites = [0, 1, 2].map((variant) => {
    const c = document.createElement('canvas');
    c.width = 360; c.height = 180;
    const g = c.getContext('2d');
    const puff = (x, y, rad, color, alpha) => {
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},${alpha})`);
      grad.addColorStop(0.55, `rgba(${color[0]},${color[1]},${color[2]},${alpha * 0.55})`);
      grad.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(x, y, rad, rad * 0.72, 0, 0, 7); g.fill();
    };
    const blobs = [];
    for (let i = 0; i < 22; i++) {
      const t = hash2(variant * 31 + i, 5.1);
      const x = 46 + t * 268;
      const dome = Math.sin(clamp((x - 30) / 300, 0, 1) * Math.PI);
      const y = 118 - dome * (26 + hash2(i, variant * 7 + 2) * 44) + (hash2(i, 9) - 0.5) * 16;
      const rad = 26 + hash2(i * 3, variant + 4) * 46 * (0.5 + dome * 0.7);
      blobs.push([x, y, rad]);
    }
    // Shadowed belly first, then the mid tone, then sunlit crowns riding
    // a little higher and toward the light.
    for (const [x, y, rad] of blobs) puff(x, y + rad * 0.34, rad * 1.05, w.cloudShade, 0.4);
    for (const [x, y, rad] of blobs) puff(x, y + rad * 0.1, rad, mix3(w.cloudShade, w.cloudLit, 0.55), 0.44);
    for (const [x, y, rad] of blobs) puff(x - rad * 0.12, y - rad * 0.22, rad * 0.82, w.cloudLit, 0.58);
    return c;
  });
  return cloudSprites;
}

function drawClouds(ctx, state, cam) {
  const w = state.weather;
  const sprites = makeCloudSprites(w);
  const puffs = [];
  for (const c of CLOUDS) {
    // Drift wraps around the range so the sky never empties.
    let x = c.x + ((state.time * c.drift) % 8600);
    if (x > 4300) x -= 8600;
    const p = cam.project(x, c.y, c.z);
    if (p && p.depth > 650 && p.depth < 7500) puffs.push([p, c]);
  }
  puffs.sort((a, b) => b[0].depth - a[0].depth);
  for (const [p, c] of puffs) {
    const wid = c.r * 2.15 * p.scale;
    if (wid < 26) continue;
    // Far clouds melt into the sky; storm clouds just get heavier.
    const fade = clamp(1.15 - p.depth / 6800, 0.12, 1);
    ctx.globalAlpha = (w.snow > 0.6 ? 0.55 : 0.8) * fade;
    ctx.drawImage(sprites[c.shape], p.x - wid / 2, p.y - wid * 0.25, wid, wid * 0.5);
  }
  ctx.globalAlpha = 1;
}

// ---- The range itself ----
//
// Three nested meshes: 32 m facets where you can read individual gullies,
// 80 m through the middle distance, 200 m out to where the haze takes over.
// Outer levels draw first and run underneath, so level edges never open a
// crack. Heights are cached on their lattice, which keeps the analytic
// heightfield — ridges and all — nearly free after the first frame.
const heightCache = new Map();
function cachedHeight(x, z) {
  const key = (x + 8192) * 16384 + (z + 8192);
  let h = heightCache.get(key);
  if (h === undefined) {
    if (heightCache.size > 70000) heightCache.clear();
    h = terrainHeight(x, z);
    heightCache.set(key, h);
  }
  return h;
}

// What a facet is made of before light touches it. Rock doesn't switch on
// at one slope — the treeline between snow and stone wanders with the
// noise, gullies hold their snow, strata band the cliffs, the high fields
// carry wind streaks and blue ice, and the valley floor is dark where the
// forest field says the pines are.
function terrainAlbedo(mx, my, mz, slope, ao, L) {
  const lakeD = ((mx - L.x) / L.rx) ** 2 + ((mz - L.z) / L.rz) ** 2;
  const nBig = noise2(mx / 540 + 3, mz / 540);
  const nMid = noise2(mx / 155 + 13, mz / 155 - 5);
  const nFine = noise2(mx / 105, mz / 105 + 9);
  const nGrain = noise2(mx / 36 + 21, mz / 36);

  if (lakeD < 0.95) {
    // Lake ice: glass-pale, pressure ridges and refrozen cracks wandering
    // across it, snow drifted in long tongues.
    const crack = Math.abs(noise2(mx / 210 + 60, mz / 210) - 0.5);
    let ice = mix3([168, 205, 226], [205, 228, 240], nMid);
    ice = mix3(ice, [238, 244, 250], smooth(0.55, 0.8, noise2((mx * 0.8 + mz * 0.6) / 420, (-mx * 0.6 + mz * 0.8) / 90 + 4)) * 0.8);
    if (crack < 0.035) ice = mix3(ice, [110, 150, 180], 0.75);
    return mix3(ice, [236, 241, 248], smooth(0.8, 0.95, lakeD));
  }

  // Snow, never quite one colour: fine grain, broad drift shading, and
  // sastrugi streaks combed along the prevailing wind on the high fields.
  const u = mx * 0.8 + mz * 0.6, v = -mx * 0.6 + mz * 0.8;
  const streak = noise2(u / 460 + 8, v / 44);
  let albedo = [238, 243, 250].map((c) => c * (0.95 + nFine * 0.07 + nMid * 0.05));
  const high = smooth(600, 1050, my);
  albedo = mix3(albedo, [214, 228, 244], high * smooth(0.45, 0.85, streak) * 0.55);
  // Blue glacier ice where the high snow has been scoured thin.
  const ice = smooth(0.6, 0.8, noise2(mx / 320 + 70, mz / 320 - 12)) * high
    * (1 - smooth(0.75, 1.15, slope));
  albedo = mix3(albedo, [152, 194, 226], ice * 0.7);

  // Forest floor under the pines — and standing in for them once they're
  // too far away to draw. Mottled hard, because a real treeline from the
  // air is mostly texture.
  const forest = clamp(forestDensity(mx, mz) * 1.2 - 0.14, 0, 1)
    * (1 - smooth(540, 780, my)) * (1 - smooth(0.5, 0.95, slope));
  if (forest > 0.02) {
    const floor = mix3([30, 54, 44], [82, 108, 88], nGrain * 0.65 + nFine * 0.4);
    albedo = mix3(albedo, floor, clamp(forest * (0.58 + nGrain * 0.6 + nFine * 0.25), 0, 0.96));
  }

  // Scree aprons where the mountain is coming apart at a civilised angle.
  const scree = smooth(0.5, 0.9, slope) * (1 - smooth(1.1, 1.5, slope))
    * smooth(460, 800, my) * smooth(0.45, 0.75, nMid);
  albedo = mix3(albedo, mix3([162, 154, 144], [130, 122, 114], nFine), clamp(scree * 0.55, 0, 0.45));

  // Rock proper. The snowline on a face wanders with the noise and snow
  // survives in the concave gullies (low AO), so cliffs come out streaked
  // and patched instead of wearing one grey polygon per facet. Strata
  // band by altitude, bent by the big noise so the layers fold.
  const rockEdge = 1.4 + (nMid - 0.5) * 0.85 + (nFine - 0.5) * 0.35 - smooth(900, 1600, my) * 0.18;
  let rock = smooth(rockEdge, rockEdge + 0.45, slope);
  rock *= clamp(0.25 + ao * 0.95, 0.15, 1);
  if (rock > 0.02) {
    const strata = 0.5 + 0.5 * Math.sin(my * 0.06 + nBig * 8 + nMid * 3.5);
    let stone = mix3([112, 104, 102], [178, 166, 154], strata * 0.65 + nFine * 0.45);
    stone = mix3(stone, [132, 106, 90], smooth(0.55, 0.85, nBig) * 0.55); // rusty bands
    stone = mix3(stone, [92, 100, 120], smooth(0.6, 0.9, 1 - nBig) * 0.4); // cold slate
    albedo = mix3(albedo, stone, rock);
  }
  return albedo;
}

// A facet's lit colour never changes while the weather holds, so the
// noise-heavy albedo work happens once per facet, not once per frame.
// New ground only enters at the mesh edges, which spreads the cost out.
const facetCache = new Map();
let facetWeather = '';

function drawTerrainLevel(ctx, state, cam, step, n, skipHalf) {
  if (facetWeather !== state.weather.label) {
    facetWeather = state.weather.label;
    facetCache.clear();
  }
  const w = state.weather, p = state.plane, L = WORLD.lake;
  const cx0 = Math.round(p.x / step) * step, cz0 = Math.round(p.z / step) * step;
  const verts = [];
  for (let j = -n; j <= n; j++) {
    verts[j + n] = [];
    for (let i = -n; i <= n; i++) {
      const x = cx0 + i * step, z = cz0 + j * step;
      const y = cachedHeight(x, z);
      verts[j + n][i + n] = { x, y, z, s: cam.project(x, y, z), ao: 1 };
    }
  }
  // Cheap ambient occlusion from the grid itself: a vertex sitting below
  // its neighbours is in a gully and sees less sky, a crest sees more.
  // This is half the reason the relief reads at all in flat light.
  for (let j = 0; j <= 2 * n; j++) {
    for (let i = 0; i <= 2 * n; i++) {
      const v = verts[j][i];
      const l = verts[j][Math.max(i - 1, 0)], r = verts[j][Math.min(i + 1, 2 * n)];
      const u = verts[Math.max(j - 1, 0)][i], d = verts[Math.min(j + 1, 2 * n)][i];
      const gx = (r.y - l.y) / Math.max(r.x - l.x, 1);
      const gz = (d.y - u.y) / Math.max(d.z - u.z, 1);
      const inv = 1 / Math.hypot(gx, 1, gz);
      v.n = [-gx * inv, inv, -gz * inv];
      v.ao = clamp(1 + (v.y - (l.y + r.y + u.y + d.y) / 4) / (step * 0.95), 0.72, 1.05);
    }
  }
  const sun = [Math.sin(w.sunAz) * Math.cos(w.sunEl), Math.sin(w.sunEl), -Math.cos(w.sunAz) * Math.cos(w.sunEl)];
  const drawn = [];
  const maxDepth = w.fogFar * 1.45;
  for (let j = 0; j < 2 * n; j++) {
    for (let i = 0; i < 2 * n; i++) {
      const a = verts[j][i], b = verts[j][i + 1], c = verts[j + 1][i + 1], d = verts[j + 1][i];
      if (skipHalf && Math.abs(a.x + step / 2 - p.x) < skipHalf
        && Math.abs(a.z + step / 2 - p.z) < skipHalf) continue;
      // Alternate the diagonal by world cell (not grid index, or the mesh
      // would flip as it recentres) so slopes don't comb one way.
      const cell = Math.round(a.x / step) + Math.round(a.z / step);
      const tris = cell % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
      tris.forEach((tri, ti) => {
        const s0 = tri[0].s, s1 = tri[1].s, s2 = tri[2].s;
        if (!s0 || !s1 || !s2) return;
        const depth = (s0.depth + s1.depth + s2.depth) / 3;
        if (depth > maxDepth) return;
        // Off-screen cull: most of a square mesh is behind or beside you.
        if ((s0.x < -60 && s1.x < -60 && s2.x < -60) || (s0.x > cam.W + 60 && s1.x > cam.W + 60 && s2.x > cam.W + 60)
          || (s0.y < -60 && s1.y < -60 && s2.y < -60) || (s0.y > cam.H + 60 && s1.y > cam.H + 60 && s2.y > cam.H + 60)) return;
        const key = ((a.x + 8192) * 16384 + (a.z + 8192)) * 512 + step * 2 + ti;
        drawn.push([depth, tri, key]);
      });
    }
  }
  drawn.sort((a, b) => b[0] - a[0]);
  for (const [depth, tri, key] of drawn) {
    const mx = (tri[0].x + tri[1].x + tri[2].x) / 3;
    const my = (tri[0].y + tri[1].y + tri[2].y) / 3;
    const mz = (tri[0].z + tri[1].z + tri[2].z) / 3;
    let rgb = facetCache.get(key);
    if (!rgb) {
    const ao = (tri[0].ao + tri[1].ao + tri[2].ao) / 3;
    // Mostly the smooth corner normal, with a little of the facet's own
    // flat normal stirred back in: snowfields stay soft, but a face still
    // catches the light differently from its neighbour.
    const ux = tri[1].x - tri[0].x, uy = tri[1].y - tri[0].y, uz = tri[1].z - tri[0].z;
    const vx = tri[2].x - tri[0].x, vy = tri[2].y - tri[0].y, vz = tri[2].z - tri[0].z;
    let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fy < 0) { fx = -fx; fy = -fy; fz = -fz; }
    const finv = 1 / Math.max(Math.hypot(fx, fy, fz), 0.0001);
    let nx = (tri[0].n[0] + tri[1].n[0] + tri[2].n[0]) / 3 * 0.68 + fx * finv * 0.32;
    let ny = (tri[0].n[1] + tri[1].n[1] + tri[2].n[1]) / 3 * 0.68 + fy * finv * 0.32;
    let nz = (tri[0].n[2] + tri[1].n[2] + tri[2].n[2]) / 3 * 0.68 + fz * finv * 0.32;
    const inv = 1 / Math.max(Math.hypot(nx, ny, nz), 0.0001);
    nx *= inv; ny *= inv; nz *= inv;
    const slope = Math.hypot(nx, nz) / Math.max(ny, 0.12);
    const dot = nx * sun[0] + ny * sun[1] + nz * sun[2];
    rgb = litColor(terrainAlbedo(mx, my, mz, slope, ao, L), dot, ny, w, ao);
    if (facetCache.size > 90000) facetCache.clear();
    facetCache.set(key, rgb);
    }
    // Valley mist on top of plain distance haze: at first light the low
    // ground drowns a little while the peaks stay clear.
    const mist = w.mist * (1 - smooth(260, 660, my)) * smooth(420, 1500, depth);
    poly(ctx, [tri[0].s, tri[1].s, tri[2].s], fogMix(rgb, depth, w, hazeColor(w, cam, mx, mz), mist * (1 - fogAmount(depth, w))));
  }
}

function drawTerrain(ctx, state, cam) {
  if (state.lowDetail) {
    // A slow machine still gets the whole range, just sampled coarser.
    drawTerrainLevel(ctx, state, cam, 200, 18, 1400);
    drawTerrainLevel(ctx, state, cam, 92, 18, 620);
    drawTerrainLevel(ctx, state, cam, 46, 16, 0);
    return;
  }
  drawTerrainLevel(ctx, state, cam, 160, 23, 1640);
  drawTerrainLevel(ctx, state, cam, 66, 28, 690);
  drawTerrainLevel(ctx, state, cam, 32, 24, 0);
}

// Boulders: two lit faces and a snow cap, scattered where world.js said the
// mountain sheds them. Small, but they break the clean sheet at exactly
// the altitude you fly the drops.
function drawRocks(ctx, state, cam) {
  const w = state.weather, p = state.plane;
  const sunRight = Math.sin(w.sunAz) * cam.right[0] - Math.cos(w.sunAz) * cam.right[2];
  const near = [];
  for (const rock of ROCKS) {
    const dx = rock.x - p.x, dz = rock.z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 1500 * 1500) near.push([d2, rock]);
  }
  near.sort((a, b) => b[0] - a[0]);
  for (const [, rock] of near) {
    const base = cam.project(rock.x, rock.y + rock.s * 0.12, rock.z);
    if (!base || base.depth > w.fogFar) continue;
    const wid = rock.s * base.scale, hgt = wid * (0.55 + rock.tint * 0.4);
    if (wid < 3) continue;
    const stone = mix3([98, 94, 94], [150, 140, 128], rock.tint);
    const haze = hazeColor(w, cam, rock.x, rock.z);
    const lit = fogMix(litColor(stone, 0.72, 0.4, w), base.depth, w, haze);
    const shade = fogMix(litColor(stone, 0.05, 0.25, w), base.depth, w, haze);
    const lean = Math.sin(rock.rot) * wid * 0.22;
    const topX = base.x + lean, topY = base.y - hgt;
    const midY = base.y - hgt * 0.45;
    const left = [{ x: base.x - wid, y: base.y }, { x: base.x - wid * 0.72, y: midY }, { x: topX, y: topY }, { x: base.x + lean * 0.4, y: base.y }];
    const right = [{ x: base.x + lean * 0.4, y: base.y }, { x: topX, y: topY }, { x: base.x + wid * 0.8, y: midY * 0.4 + base.y * 0.6 }, { x: base.x + wid, y: base.y }];
    poly(ctx, left, sunRight < 0 ? lit : shade);
    poly(ctx, right, sunRight < 0 ? shade : lit);
    if (wid > 7) {
      // Snow settles on top, lit like the fields around it.
      poly(ctx, [
        { x: base.x - wid * 0.72, y: midY }, { x: topX, y: topY },
        { x: base.x + wid * 0.55, y: base.y - hgt * 0.62 },
        { x: base.x + lean * 0.5, y: base.y - hgt * 0.52 },
      ], fogMix(litColor([240, 245, 252], 0.5, 0.95, w), base.depth, w, haze));
    }
  }
}

function drawTrees(ctx, state, cam) {
  const w = state.weather, p = state.plane;
  const sunRight = Math.sin(w.sunAz) * cam.right[0] - Math.cos(w.sunAz) * cam.right[2];
  const shadowLen = w.snow > 0.6 ? 0 : clamp(1 / Math.tan(w.sunEl), 0.5, 3.2);
  const near = [];
  for (const t of TREES) {
    const dx = t.x - p.x, dz = t.z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 2100 * 2100) near.push([d2, t]);
  }
  near.sort((a, b) => b[0] - a[0]);
  const cap = near.slice(state.lowDetail ? -550 : -1000);
  for (const [, t] of cap) {
    const base = cam.project(t.x, t.y, t.z);
    if (!base || base.depth > w.fogFar * 1.05) continue;
    const treeH = 27 * t.s;
    const hgt = treeH * base.scale;
    if (hgt < 3) continue; // the forest floor colour carries it from here
    const wid = hgt * 0.3;
    const lean = t.lean * hgt;
    const haze = hazeColor(w, cam, t.x, t.z);
    const green = mix3([26, 54, 44], [52, 88, 62], t.tint);
    const shade = fogMix(litColor(green, 0.04, 0.3, w), base.depth, w, haze);
    const lit = fogMix(litColor(green, 0.78, 0.45, w), base.depth, w, haze);

    // Long blue shadows when the sun is low — dawn and dusk get their
    // striped snow for free, and you can read the light off the ground.
    if (shadowLen && hgt > 8 && base.depth < 1250) {
      const len = Math.min(treeH * shadowLen, 120);
      const tx = t.x - Math.sin(w.sunAz) * len, tz = t.z + Math.cos(w.sunAz) * len;
      const tip = cam.project(tx, terrainHeight(tx, tz) + 1.2, tz);
      if (tip) {
        ctx.globalAlpha = 0.2 * (1 - fogAmount(base.depth, w));
        poly(ctx, [{ x: base.x - wid * 0.4, y: base.y }, { x: base.x + wid * 0.4, y: base.y }, tip], '#2c4470');
        ctx.globalAlpha = 1;
      }
    }

    if (hgt < 9) {
      // Distance pine: one cone, still split lit/shade so a far stand
      // shimmers with the same light as a near one.
      const top = { x: base.x + lean, y: base.y - hgt };
      const mid = { x: base.x + lean * 0.3, y: base.y };
      poly(ctx, [{ x: base.x - wid, y: base.y }, mid, top], sunRight < 0 ? lit : shade);
      poly(ctx, [mid, { x: base.x + wid, y: base.y }, top], sunRight < 0 ? shade : lit);
      continue;
    }

    ctx.fillStyle = fogMix(litColor([86, 64, 48], 0.3, 0.2, w), base.depth, w, haze);
    ctx.fillRect(base.x - wid * 0.06, base.y - hgt * 0.15, wid * 0.12, hgt * 0.15);
    // Four bough tiers with ragged widths, each cone split down the middle
    // into the sun side and the sky side, snow dusted on the shoulders.
    const snowCol = fogMix(litColor([238, 244, 252], 0.45, 0.9, w), base.depth, w, haze);
    for (let tier = 0; tier < 4; tier++) {
      const ty = base.y - hgt * (0.1 + tier * 0.21);
      const rag = 0.86 + hash2(t.x + tier * 17, t.z) * 0.3;
      const tw = wid * (1 - tier * 0.2) * rag;
      const topY = ty - hgt * 0.36;
      const topX = base.x + lean * (tier + 1) * 0.3;
      const droop = hgt * 0.045;
      const leftBase = { x: base.x - tw, y: ty + droop };
      const rightBase = { x: base.x + tw, y: ty + droop };
      const mid = { x: base.x + lean * tier * 0.2, y: ty };
      const top = { x: topX, y: topY };
      poly(ctx, [leftBase, mid, top], sunRight < 0 ? lit : shade);
      poly(ctx, [mid, rightBase, top], sunRight < 0 ? shade : lit);
      if (hgt > 16) {
        ctx.globalAlpha = 0.85;
        poly(ctx, [
          { x: topX - tw * 0.4, y: topY + hgt * 0.13 },
          { x: topX + tw * 0.4, y: topY + hgt * 0.13 },
          top,
        ], snowCol);
        ctx.globalAlpha = 1;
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
        y + 12 + t * 150, camp.z + w.wind[1] * t * 12);
      if (!q) continue;
      ctx.beginPath();
      ctx.arc(q.x, q.y, clamp(q.scale * (5 + t * 17), 1.5, 42), 0, 7);
      ctx.fillStyle = `rgba(238,120,90,${0.3 * (1 - t) + 0.05})`;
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
  // Lit windows along the hangar wall — somebody is awake, keeping soup warm.
  for (let i = 0; i < 6; i++) {
    const wx2 = bx - 38 + i * 15, wz2 = bz - 66;
    const q = cam.project(wx2, terrainHeight(wx2, wz2) + 16, wz2);
    if (!q) continue;
    const r = clamp(q.scale * 3.4, 1.2, 9);
    const glow = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 2.6);
    glow.addColorStop(0, 'rgba(255,196,110,0.95)');
    glow.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(q.x, q.y, r * 2.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffe2ae';
    ctx.fillRect(q.x - r * 0.55, q.y - r * 0.7, r * 1.1, r * 1.4);
  }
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
  ctx.fillStyle = active ? 'rgba(255,150,50,0.16)' : 'rgba(160,200,235,0.07)';
  ctx.fill();
  if (active) {
    // A halo under the ring so it burns through dawn haze at distance.
    ctx.beginPath();
    pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    ctx.lineWidth = clamp(pts[0].scale * 9, 5, 42);
    ctx.strokeStyle = `rgba(255,140,40,${0.16 + 0.07 * Math.sin(state.time * 4)})`;
    ctx.stroke();
  }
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
        const r = clamp(canopy.scale * 15, 3, 92);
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
    drawBox(ctx, cam, state.weather, crate.x, crate.y, crate.z, 8.6, 7.4, 8.6, crate.spin ?? 0,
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
  addBox(0, 1.32, -2.4, 3.0, 1.25, 3.0, [38, 62, 88], [30, 50, 72]);
  // Cheatline, wing stripe and the red cross on her fin: rescue livery
  // that reads from any angle, not just from directly astern.
  for (const s of [-1, 1]) {
    addBox(s * 1.56, 0.02, 0.7, 0.14, 0.52, 7.6, [38, 44, 54], [38, 44, 54]);
    addBox(s * 0.19, 2.45, 6.15, 0.08, 1.15, 0.36, [216, 38, 38], [216, 38, 38]);
    addBox(s * 0.19, 2.45, 6.15, 0.08, 0.36, 1.15, [216, 38, 38], [216, 38, 38]);
  }
  addBox(0, 2.26, -1.15, 11.5, 0.07, 0.75, [250, 246, 236], [250, 246, 236]);
  addBox(1.15, -0.55, -5.3, 0.34, 0.34, 1.7, [44, 40, 38], [44, 40, 38]);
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
  // Navigation lights: red port, green starboard, white tail strobe and
  // the red beacon pulsing on her spine — she is findable in the murk too.
  const nav = [[-8.9, 2.05, -1.15, '#ff3b30'], [8.9, 2.05, -1.15, '#2ee66b'],
    [0, 1.0, 7.0, '#ffffff']];
  for (const [lx, ly, lz, col] of nav) {
    const v = T(lx, ly, lz);
    const q = cam.project(v[0], v[1], v[2]);
    if (!q) continue;
    const strobe = col === '#ffffff' ? (Math.sin(state.time * 6.3) > 0.72 ? 1 : 0.25) : 1;
    const r = clamp(q.scale * 0.85, 1.6, 7) * strobe;
    const glow = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.2);
    glow.addColorStop(0, col);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.75 * strobe;
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(q.x, q.y, r * 3.2, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.5, 0, 7);
    ctx.fillStyle = col; ctx.fill();
  }
  const beaconV = T(0, 2.5, 1.8);
  const beacon = cam.project(beaconV[0], beaconV[1], beaconV[2]);
  if (beacon) {
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 5.2);
    const r = clamp(beacon.scale * 0.8, 1.5, 6) * (0.6 + pulse * 0.7);
    const glow = ctx.createRadialGradient(beacon.x, beacon.y, 0, beacon.x, beacon.y, r * 3.4);
    glow.addColorStop(0, `rgba(255,60,40,${0.55 + pulse * 0.4})`);
    glow.addColorStop(1, 'rgba(255,60,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(beacon.x, beacon.y, r * 3.4, 0, 7); ctx.fill();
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
  const w = state.weather;
  const off = w.snow > 0.6 ? 0 : Math.min(agl / Math.tan(w.sunEl), 260);
  const q = cam.project(p.x - Math.sin(w.sunAz) * off, ground + 2.6, p.z + Math.cos(w.sunAz) * off);
  if (!q) return;
  const r = clamp(q.scale * (13 + agl * 0.05), 4, 190);
  ctx.beginPath();
  ctx.ellipse(q.x, q.y, r, r * 0.34, 0, 0, 7);
  ctx.fillStyle = `rgba(38,58,92,${0.34 * (1 - agl / 420)})`;
  ctx.fill();
}

// Wingtip vapour trails: condensed ribbons streaming off both tips when
// she is working the air in a turn — the sky writing down where she has been.
function drawTrails(ctx, state, cam) {
  const trail = state.trail;
  if (!trail || trail.length < 3 || state.camera === 'cockpit') return;
  const strength = clamp(Math.abs(state.plane.bank) * 1.6, 0.25, 1);
  for (const side of [-1, 1]) {
    const pts = [];
    for (const s of trail) {
      const rx = Math.cos(s.heading), rz = Math.sin(s.heading);
      const cb = Math.cos(s.bank), sb = Math.sin(s.bank);
      const x = s.x + rx * side * 8.8 * cb;
      const y = s.y + 2.05 - side * 8.8 * sb;
      const z = s.z + rz * side * 8.8 * cb;
      pts.push(cam.project(x, y, z));
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (!a || !b) continue;
      const t = i / pts.length; // 0 oldest, 1 at the wingtip
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineWidth = clamp(b.scale * (0.5 + (1 - t) * 2.6), 0.6, 13);
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(250,252,255,${0.55 * strength * t * t})`;
      ctx.stroke();
    }
  }
}

// The rescue searchlight (L): a hard white cone out of the nose that pools
// on the snow ahead — how you read a whiteout strip or spot a tent line.
function drawSearchlight(ctx, W, H, state, cam) {
  if (!state.light) return;
  const p = state.plane;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (state.camera === 'cockpit') {
    const g = ctx.createRadialGradient(W / 2, H * 0.62, 10, W / 2, H * 0.62, H * 0.52);
    g.addColorStop(0, 'rgba(255,244,214,0.44)');
    g.addColorStop(0.5, 'rgba(255,240,205,0.20)');
    g.addColorStop(1, 'rgba(255,240,205,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else {
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    const nose = cam.project(p.x + fx * 7, p.y, p.z + fz * 7);
    const reach = 300;
    const tx = p.x + fx * reach, tz = p.z + fz * reach;
    const ty = Math.max(terrainHeight(tx, tz) + 4, p.y - reach * 0.42);
    const target = cam.project(tx, ty, tz);
    if (nose && target) {
      const spread = clamp(target.scale * 32, 14, 130);
      const dx = target.x - nose.x, dy = target.y - nose.y;
      const len = Math.max(Math.hypot(dx, dy), 1);
      const nx = -dy / len, ny = dx / len;
      const g = ctx.createLinearGradient(nose.x, nose.y, target.x, target.y);
      g.addColorStop(0, 'rgba(255,246,220,0.44)');
      g.addColorStop(1, 'rgba(255,240,200,0.05)');
      ctx.beginPath();
      ctx.moveTo(nose.x, nose.y);
      ctx.lineTo(target.x + nx * spread, target.y + ny * spread);
      ctx.lineTo(target.x - nx * spread, target.y - ny * spread);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      const pool = ctx.createRadialGradient(target.x, target.y, 0, target.x, target.y, spread * 1.25);
      pool.addColorStop(0, 'rgba(255,248,226,0.68)');
      pool.addColorStop(1, 'rgba(255,248,226,0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(target.x, target.y, spread * 1.25, spread * 0.5, Math.atan2(dy, dx), 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawCockpitFrame(ctx, W, H, state) {
  const p = state.plane;
  // Pillars and glareshield: the world framed like a pilot sees it.
  ctx.fillStyle = '#1d242e';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.03, 0); ctx.lineTo(W * 0.078, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W * 0.97, 0); ctx.lineTo(W * 0.922, H); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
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
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(40,36,34,0.2)'; ctx.stroke();
  const a = p.propAngle;
  ctx.beginPath();
  ctx.moveTo(W / 2 - Math.cos(a) * W * 0.135, H * 0.665 - Math.sin(a) * H * 0.25);
  ctx.lineTo(W / 2 + Math.cos(a) * W * 0.135, H * 0.665 + Math.sin(a) * H * 0.25);
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(34,30,28,0.26)'; ctx.stroke();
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
  drawRocks(ctx, state, cam);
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
  drawTrails(ctx, state, cam);
  if (state.camera === 'cockpit') { drawCockpitFrame(ctx, W, H, state); drawSearchlight(ctx, W, H, state, cam); }
  else { drawSearchlight(ctx, W, H, state, cam); drawPlane(ctx, state, cam); }
  drawSnowfall(ctx, W, H, state);
  // A gentle vignette to seat the frame.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.52, W / 2, H / 2, H * 1.05);
  v.addColorStop(0, 'rgba(10,18,32,0)');
  v.addColorStop(1, 'rgba(10,18,32,0.24)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}
