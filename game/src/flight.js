// flight.js — how the little orange ski-plane flies. Forgiving, but honest:

import { terrainHeight, onStrip } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

export function newPlane(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading ?? 0, pitch: 0, bank: 0,
    speed: start.speed ?? 0, vy: 0, throttle: start.throttle ?? 0,
    flaps: false, brakes: false, onGround: !!start.onGround,
    fuel: start.fuel ?? 100, fuelMax: 100, hull: start.hull ?? 100,
    propAngle: 0, buffet: 0, stalled: false, sink: 0, icing: 0,
    // Sectional damage: engine, wing, skis and fuselage each keep their own
    damage: { engine: 100, wing: 100, skis: 100, fuselage: 100 },
    mods: { thrust: 1, burn: 1, drag: 0, stallAdd: 0, skiArmor: 1, deice: 1, light: 1, fuelCap: 100, crateBonus: 0 },
  };
}

// Ice and a heavy tank both raise the speed where the wing gives up.
export const stallSpeed = (plane) => (plane.flaps ? 19 : 24.5)
  + (plane.mods?.stallAdd || 0) + (plane.icing || 0) * 7;

// Hurt one section and re-derive the headline airframe figure.
export function hurt(plane, section, amount) {
  plane.damage[section] = Math.max(0, plane.damage[section] - amount);
  const d = plane.damage;
  plane.hull = Math.round(d.fuselage * 0.3 + d.engine * 0.25 + d.wing * 0.25 + d.skis * 0.2);
}
export const airspeedKt = (plane) => plane.speed * 1.944;
export const altitudeFt = (plane) => plane.y * 3.281;
export const headingDeg = (plane) => ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;

// One physics step. `input` is {pitch, bank, throttle} each in [-1, 1];
export function stepFlight(plane, input, weather, dt, time) {
  const events = [];
  plane.throttle = clamp(plane.throttle + input.throttle * dt * 0.55, 0, 1);
  plane.propAngle += dt * (4 + plane.throttle * 46);

  // Gusts: layered sines, worse in the storm, felt most when slow.
  const gust = weather.gust * (0.6 + 14 / Math.max(plane.speed, 12));
  const gustBank = Math.sin(time * 1.7 + plane.x * 0.004) * 0.016 * gust;
  const gustPitch = Math.sin(time * 2.3 + plane.z * 0.005) * 0.011 * gust;

  if (plane.onGround) {
    // Skiing on snow: throttle pushes, brakes drag, rudder steers at speed.
    const accel = plane.throttle * 7.5 * plane.mods.thrust * (0.55 + plane.damage.engine / 220)
      - plane.speed * (0.055 + (100 - plane.damage.skis) * 0.0006) - (plane.brakes ? 6.5 : 0)
      - (plane.flaps ? 0.7 : 0);
    plane.speed = Math.max(0, plane.speed + accel * dt);
    plane.heading += input.bank * dt * clamp(plane.speed / 26, 0, 1) * 0.55;
    plane.bank += (gustBank * 0.3 - plane.bank) * Math.min(1, dt * 5);
    // Rotate: pull back once she is light on her skis.
    const liftSpeed = stallSpeed(plane) * 1.12;
    plane.pitch += ((input.pitch > 0.25 && plane.speed > liftSpeed * 0.8 ? 0.16 : 0) - plane.pitch)
      * Math.min(1, dt * 3.2);
    const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
    plane.x += (fx * plane.speed + weather.wind[0] * 0.12) * dt;
    plane.z += (fz * plane.speed + weather.wind[1] * 0.12) * dt;
    const ground = terrainHeight(plane.x, plane.z);
    plane.y = ground + 2.1;
    plane.vy = 0; plane.sink = 0; plane.stalled = false;
    if (plane.speed > liftSpeed && input.pitch > 0.25) {
      plane.onGround = false;
      plane.pitch = 0.17;
      plane.vy = plane.speed * 0.16;
      events.push('liftoff');
    }
  } else {
    // Controls bite harder with airflow; at stall speed they go mushy.
    const authority = clamp(plane.speed / 42, 0.35, 1.15) * (0.6 + plane.damage.wing / 250);
    const targetBank = input.bank * 0.92;
    plane.bank += (targetBank - plane.bank) * Math.min(1, dt * 2.6 * authority);
    plane.bank += gustBank * dt * 8;
    const targetPitch = input.pitch * 0.34 + clamp((plane.speed - 46) * 0.0015, -0.03, 0.05);
    plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 1.9 * authority);
    plane.pitch += gustPitch * dt * 8;
    plane.pitch = clamp(plane.pitch, -0.55, 0.5);
    plane.bank = clamp(plane.bank, -1.15, 1.15);

    // Coordinated turn: the bank does it, and it costs lift.
    plane.heading = (plane.heading + Math.tan(plane.bank) * 9.81 / Math.max(plane.speed, 16) * dt) % TAU;

    plane.stalled = plane.speed < stallSpeed(plane);
    plane.buffet = plane.stalled || plane.icing > 0.62 ? Math.min(1, plane.buffet + dt * 3) : Math.max(0, plane.buffet - dt * 2.5);
    if (plane.stalled) plane.pitch -= dt * 0.35; // the nose drops, as it should

    // Energy: engine adds, drag and climbing take away, diving gives back.
    const thrust = plane.throttle * 10.5 * plane.mods.thrust * (0.5 + plane.damage.engine / 200);
    const drag = 0.0038 * plane.speed * plane.speed + (plane.flaps ? 1.5 : 0)
      + Math.abs(plane.bank) * 1.1 + (plane.stalled ? 2.6 : 0)
      + plane.mods.drag + plane.icing * 1.3;
    plane.speed = clamp(plane.speed + (thrust - drag - 9.81 * Math.sin(plane.pitch)) * dt, 0, 96);

    const liftSink = (plane.stalled ? (stallSpeed(plane) - plane.speed) * 0.55 : 0) + plane.icing * 3.1;
    const turnSink = (1 / Math.max(Math.cos(plane.bank), 0.45) - 1) * 2.4;
    plane.vy = plane.speed * Math.sin(plane.pitch) - liftSink - turnSink
      + Math.sin(time * 0.9 + plane.x * 0.002) * weather.gust * 0.35;
    plane.sink = plane.vy;

    const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
    const horizontal = plane.speed * Math.cos(plane.pitch);
    plane.x += (fx * horizontal + weather.wind[0]) * dt;
    plane.z += (fz * horizontal + weather.wind[1]) * dt;
    plane.y += plane.vy * dt;
    plane.y = Math.min(plane.y, 3400);

    // Meeting the mountain.
    const ground = terrainHeight(plane.x, plane.z);
    if (plane.y <= ground + 2.1) {
      plane.y = ground + 2.1;
      const strip = onStrip(plane.x, plane.z, 26);
      const gentle = plane.sink > -5.2 && Math.abs(plane.bank) < 0.24 && plane.pitch > -0.14;
      if (gentle && plane.speed < 58) {
        plane.onGround = true;
        plane.pitch = 0; plane.bank = 0;
        if (!strip) { hurt(plane, 'skis', 16 * plane.mods.skiArmor); hurt(plane, 'fuselage', 7); events.push('rough'); }
        else if (plane.sink < -3.4) { hurt(plane, 'skis', 11 * plane.mods.skiArmor); hurt(plane, 'fuselage', 4); events.push('hard'); }
        else events.push('touchdown');
      } else {
        for (const section of Object.keys(plane.damage)) hurt(plane, section, 78);
        plane.hull = Math.min(plane.hull, 12);
        events.push('crash');
      }
    }
  }

  // Wing icing: it builds in falling snow and in the high cloud band,
  if (!plane.onGround) {
    const building = weather.snow > 0.2 ? 0.011 + weather.snow * 0.011
      : plane.y > 1250 ? 0.0045 : 0;
    plane.icing = clamp(plane.icing + (building
      ? building * plane.mods.deice * dt
      : -dt * 0.028 / plane.mods.deice), 0, 1);
    if (plane.speed > 88) { hurt(plane, 'engine', dt * 1.6); hurt(plane, 'wing', dt * 1.2); }
  }

  // Fuel is a decision, not a decoration: full throttle drinks it.
  plane.fuel = Math.max(0, plane.fuel - dt * (0.16 + plane.throttle * plane.throttle * 0.85) * plane.mods.burn);
  if (plane.fuel <= 0) plane.throttle = Math.max(0, plane.throttle - dt * 0.4);
  return events;
}

// How high above the snow she is, for the radio-altimeter feel and warnings.
export const heightAboveGround = (plane) => plane.y - terrainHeight(plane.x, plane.z);
