// ===== Patternflow pattern =====
// Title:   Red Rectangle
// Family:  bicone
// Idea:    A dying star and its partner sit hidden inside a thick dust torus seen edge on, and their light gets out only up and down the two cones the torus leaves open, so the panel is black but for a narrow X and the ladder between its arms: every few seconds the pair throws off a ring of dust on each cone, the ring shows as a short white rung at the waist, and it climbs away along the X, lengthening, dimming and reddening, its knots sliding along it as the ring turns, while now and then a great episode lays a thick bright rung and a slow wobble of the outflow's axis tips the rungs out of true.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 457; the Red Rectangle round the post-AGB binary HD 44179, its X and its ladder of rungs read as rings of dust thrown out in episodes along the walls of a bipolar cone (Martin Cohen and others, the Hubble picture of 2004), its red glow the extended red emission of dust lit by the star's ultraviolet, all from memory
// Round:   457
// ===============================
// @matrix 64x128
// @knobs Opening=0..1, Interval=0..4, Tilt=-1..1, Wobble=0..1
//
// Knob 1: Opening. The half-angle of the two cones the torus leaves open, from 20 to 52 degrees: at 0 the X is tall and narrow and the rungs are short, a slim ladder that fills the panel from top to bottom; at 1 the arms run out of the panel's sides a third of the way up and the rungs are long bars across it.
// Knob 2: Interval. How long the pair rests between episodes, from about one second to fourteen: at 0 the rings follow each other so close that the rungs merge into a fine comb and the cones look filled; at 2 a rung climbs out every four seconds or so; at 4 two or three bright rungs stand far apart in a dark X.
// Knob 3: Tilt. How far the cones' axis is tipped toward you, up to 53 degrees either way: at 0 you see the torus edge on and every ring as a straight rung; turned either way the rings open into ellipses, the cone that leans toward you brightens with the light its dust throws forward, and the other sinks behind the torus.
// Knob 4: Wobble. How far the outflow's axis swings as it turns, up to 20 degrees: at 0 the rungs are parallel and the arms straight; at 1 each ring leaves at its own angle, the rungs splay like a twisted ladder and the arms bend into a slow S.

const W = 64;
const H = 128;
const NPIX = W * H;
const NG = 6400; // dust parcels, a ring
const TICK = 33333; // microseconds a step
const AGEMAX = 1500; // a parcel is gone after fifty seconds
const CX8 = 32 << 8; // the pair on the panel, 256ths of an LED
const CY8 = 64 << 8;
const R08 = 2 << 8; // where a parcel starts out, inside the torus
const RMAX8 = 100 << 8; // and past this it is off the panel
const V0 = 4369; // the outflow, 2 LEDs a second, as Q16 LEDs a step
const RT8 = 13 << 8; // the torus: its radius
const HT8 = 2 << 8; // and its half-thickness
const NTW = 1501; // how far a ring has turned by its age, out of 4096

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x *= 2;
  let lo = x / 2;
  let hi = x;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// a ring's turn by its age: it spins up the moment it leaves and slows as it widens, half its turn in ten seconds
const TW = new Int32Array(NTW);
for (let a = 0; a < NTW; a++) TW[a] = Math.floor((4096 * a) / (a + 300));

// the light a parcel catches by its distance from the pair, in whole LEDs out to 100: half at 9 LEDs and falling
// as the distance to the 3/2 beyond, and its warmth: white from the scattered light close in, through amber to the
// red of the dust's own glow far out, half way at 22 LEDs
const BR = new Int32Array(101);
const TT = new Uint8Array(101);
for (let r = 0; r <= 100; r++) {
  BR[r] = Math.floor((256 * 27) / (27 + Math.floor((r * isqrt(r * 256)) / 16)));
  TT[r] = Math.floor((255 * 484) / (484 + r * r));
}

// how much light the dust throws toward you by the cosine of the angle between the pair's light and your eye, in
// 257 steps from -1 to 1: Henyey-Greenstein with g = 0.4, as 256ths of its value side on, where (1 + g^2)^(3/2)
// in Q12 is 5116
const PH = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const c = i - 128; // the cosine in 128ths
  // (1 + g^2 - 2 g c) in Q12 with g = 0.4: 1.16 - 0.8 c
  const d = 4751 - Math.floor((3277 * c) / 128);
  PH[i] = Math.floor(1309696 / Math.floor((d * isqrt(d * 4096)) / 4096));
}

// one ramp of the dust's light by warmth 0-255: deep red, the dust's own glow, through amber to the white of the
// starlight it scatters. Each stop is at full strength; how bright an LED is comes from its light alone
const PR = new Uint8Array(256);
const PG = new Uint8Array(256);
const PB = new Uint8Array(256);
{
  const st = [
    [0, 255, 24, 14],
    [80, 255, 56, 22],
    [150, 255, 120, 52],
    [210, 255, 196, 140],
    [255, 238, 232, 236],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k];
    const b = st[k + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
      PR[t] = a[1] + (((b[1] - a[1]) * f) >> 8);
      PG[t] = a[2] + (((b[2] - a[2]) * f) >> 8);
      PB[t] = a[3] + (((b[3] - a[3]) * f) >> 8);
    }
  }
}

// light to the LED: from 22, the dimmest the panel shows, bending over short of white. The faintest light, below
// FLOOR, is taken off first, so the sky between the rungs stays black
const FLOOR = 48;
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 228) / (i + 360)) : 0;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    gt: new Int32Array(NG).fill(-100000), // the step a parcel left
    gv: new Uint16Array(NG), // its speed, Q16 LEDs a step
    ga: new Int8Array(NG), // its angle off the cone's wall, in sine steps
    gp: new Uint16Array(NG), // where round the cone it left, in sine steps
    gs: new Int16Array(NG), // how far its ring turns in all, in sine steps
    gwx: new Int16Array(NG), // the axis's swing across and toward you when it left, Q14
    gwy: new Int16Array(NG),
    gw: new Uint8Array(NG), // its light
    gd: new Int8Array(NG), // which cone: 1 up, -1 down
    gi: 0,
    T: 0,
    pp: 0, // the axis's slow turn, 75 seconds a round
    pn: 0, // and its nod, 23.3 seconds a round
    wait: 0, // steps to the next episode
    epLeft: 0, // steps of the episode still to throw
    epN: 0, // parcels a step and a cone
    epV: V0,
    epW: 0,
    epS: 0,
    epK: 0,
    epC: new Int32Array(8),
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the rest before the next episode, in steps: one second at Interval 0, four at 2, fourteen at 4, give or take 40%
function restSteps(st) {
  const base = 30 + ((((st.k2 * st.k2) >> 12) * 24) >> 12);
  return Math.max(12, Math.floor((base * (2458 + rndInt(st, 3277))) / 4096));
}

function put(st, v, a, p, s, w, d) {
  const k = st.gi;
  st.gi = k + 1 >= NG ? 0 : k + 1;
  st.gt[k] = st.T;
  st.gv[k] = v;
  st.ga[k] = a;
  st.gp[k] = p & 4095;
  st.gs[k] = s;
  // the axis's swing now: its slow turn and a third as much of its nod
  const P1 = Math.floor((st.pp * 4096) / 2250);
  const P2 = Math.floor((st.pn * 4096) / 699);
  st.gwx[k] = (SIN[P1] * 3 + SIN[P2]) >> 2;
  st.gwy[k] = (SIN[(P1 + 1024) & 4095] * 3 + SIN[(P2 + 1024) & 4095]) >> 2;
  st.gw[k] = w;
  st.gd[k] = d;
}

function step(st) {
  st.T++;
  st.pp = st.pp + 1 >= 2250 ? 0 : st.pp + 1;
  st.pn = st.pn + 1 >= 699 ? 0 : st.pn + 1;
  // the steady trickle that keeps the cones' walls faintly lit: one or two parcels a step, anywhere round either cone
  const nt = 1 + (next(st) >>> 31);
  for (let n = 0; n < nt; n++) {
    const u = next(st);
    const v = V0 - 262 + (((u & 255) * 524) >> 8);
    put(st, v, ((u >>> 8) & 63) - 32, u >>> 14, 300, 36, u >>> 31 ? 1 : -1);
  }
  // an episode: a ring of dust on each cone, thrown over four steps
  if (st.epLeft > 0) {
    st.epLeft--;
    for (let d = -1; d <= 1; d += 2) {
      for (let n = 0; n < st.epN; n++) {
        const u = next(st);
        let p = u & 4095;
        // half the ring is gathered into knots
        if ((u >>> 12) & 1) {
          const c = st.epC[((u >>> 13) & 7) % st.epK];
          p = c + (((u >>> 16) & 255) - 128) + (((u >>> 24) & 127) - 64);
        }
        const v = st.epV - 22 + (next(st) & 43);
        put(st, v, (next(st) & 15) - 8, p, st.epS, st.epW, d);
      }
    }
  }
  st.wait--;
  if (st.wait <= 0) {
    const rest = restSteps(st);
    st.wait = rest;
    // the parcels an episode throws grow with the rest before it, so the cones hold about the same dust at any
    // Interval: about 110 a second of rest, in four steps and two cones
    const total = Math.min(1600, Math.floor((rest * 110) / 30));
    st.epN = Math.max(4, total >> 3);
    st.epLeft = 4;
    const u = next(st);
    const great = (u & 7) === 0;
    st.epV = Math.floor((V0 * (3686 + ((u >>> 3) & 819))) / 4096); // 0.9 to 1.1 of the outflow
    if (great) st.epV = Math.floor((st.epV * 4710) / 4096);
    st.epW = great ? 255 : 110 + ((u >>> 13) & 63) + ((u >>> 19) & 31);
    st.epS = 200 + ((u >>> 24) & 255) + ((u >>> 25) & 127);
    st.epK = 5 + rndInt(st, 4);
    for (let j = 0; j < st.epK; j++) st.epC[j] = next(st) & 4095;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    st.wait = 1;
    // fifty seconds of outflow before the first frame, so the panel opens on a full ladder
    for (let k = 0; k < AGEMAX; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const L = new Uint32Array(NPIX); // light
const TM = new Uint32Array(NPIX); // light times warmth

// add light v of warmth t at (x, y) in 256ths of an LED to the four LEDs round it
function splat(x, y, v, t) {
  const u = x - 128;
  const w = y - 128;
  const ix = u >> 8;
  const iy = w >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const fx = u & 255;
  const fy = w & 255;
  const a = (v * (256 - fy)) >> 8;
  const c = (v * fy) >> 8;
  if (iy >= 0) {
    const o = iy * W + ix;
    if (ix >= 0) {
      const e = (a * (256 - fx)) >> 8;
      L[o] += e;
      TM[o] += e * t;
    }
    if (ix + 1 < W) {
      const e = (a * fx) >> 8;
      L[o + 1] += e;
      TM[o + 1] += e * t;
    }
  }
  if (iy + 1 < H) {
    const o = (iy + 1) * W + ix;
    if (ix >= 0) {
      const e = (c * (256 - fx)) >> 8;
      L[o] += e;
      TM[o] += e * t;
    }
    if (ix + 1 < W) {
      const e = (c * fx) >> 8;
      L[o + 1] += e;
      TM[o + 1] += e * t;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  L.fill(0);
  TM.fill(0);
  const a0 = 228 + ((st.k1 * 364) >> 12); // the cones' half-angle, 20 to 52 degrees
  const tau = (st.k3 * 603) >> 12; // the axis tipped toward you, up to 53 degrees
  const aw = (st.k4 * 228) >> 12; // the axis's swing, up to 20 degrees
  // the torus as you see it, an ellipse
  const sTau = SIN[tau & 4095];
  const hy8 = HT8 + ((RT8 * Math.abs(sTau)) >> 14);
  const qx = Math.floor(16777216 / RT8);
  const qy = Math.floor(16777216 / hy8);
  const T = st.T;
  for (let k = 0; k < NG; k++) {
    const age = T - st.gt[k];
    if (age < 0 || age >= AGEMAX) continue;
    const r8 = R08 + ((st.gv[k] * age) >> 8);
    if (r8 >= RMAX8) continue;
    const a = a0 + st.ga[k];
    const za = ((r8 * SIN[(a + 1024) & 4095]) >> 14) * st.gd[k];
    const rho = (r8 * SIN[a & 4095]) >> 14;
    const ph = (st.gp[k] + ((st.gs[k] * TW[age]) >> 12)) & 4095;
    const px = (rho * SIN[(ph + 1024) & 4095]) >> 14;
    const pd = (rho * SIN[ph]) >> 14;
    // the axis as it was when the parcel left: tipped toward you by Tilt and its swing, turned across by its swing
    const tc = (tau + ((aw * st.gwy[k]) >> 14)) & 4095;
    const cT = SIN[(tc + 1024) & 4095];
    const sT = SIN[tc];
    const y1 = (za * cT - pd * sT) >> 14;
    const d1 = (za * sT + pd * cT) >> 14;
    const pc = ((aw * st.gwx[k]) >> 14) & 4095;
    const cP = SIN[(pc + 1024) & 4095];
    const sP = SIN[pc];
    const X = (px * cP - y1 * sP) >> 14;
    const Y = (px * sP + y1 * cP) >> 14;
    const sx = CX8 + X;
    const sy = CY8 - Y;
    if (sx < -256 || sx >= (W + 1) << 8 || sy < -256 || sy >= (H + 1) << 8) continue;
    // behind the torus? Only the cone that leans toward you rises clear of it
    if (X > -RT8 && X < RT8 && Y > -hy8 && Y < hy8) {
      const nx = (X * qx) >> 12;
      const ny = (Y * qy) >> 12;
      if (nx * nx + ny * ny < 16777216) {
        const near = st.gd[k] * tau > 0 && Math.abs(za) > HT8;
        if (!near) continue;
      }
    }
    const rl = r8 >> 8;
    const ci = 128 + Math.trunc((d1 * 128) / r8);
    const v = (st.gw[k] * BR[rl] * PH[ci < 0 ? 0 : ci > 256 ? 256 : ci]) >> 13;
    splat(sx, sy, v, TT[rl]);
  }
  for (let o = 0; o < NPIX; o++) {
    const l = L[o];
    if (l <= FLOOR) continue;
    const t = Math.min(255, Math.floor(TM[o] / l));
    const lum = TONE[Math.min(4095, l - FLOOR)];
    display.setPixel(o & 63, o >> 6, (PR[t] * lum) >> 8, (PG[t] * lum) >> 8, (PB[t] * lum) >> 8);
  }
}
