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
// Knob 2: Interval. How long the pair rests between episodes, from about a second and a half to fourteen: at 0 the rings follow each other so close that the rungs merge into a fine comb and the cones look filled; at 2 a rung climbs out every four or five seconds; at 4 two or three bright rungs stand far apart in a dark X.
// Knob 3: Tilt. How far the cones' axis is tipped toward you, up to 53 degrees either way: at 0 you see the torus edge on and every ring as a straight rung; turned either way the rings open into ellipses, the cone that leans toward you brightens with the light its dust throws forward, and the other sinks behind the torus.
// Knob 4: Wobble. How far the outflow's axis swings as it turns, up to 25 degrees, by the knob's square root so the first turn does the most: at 0 the rungs are parallel and the arms straight; where the panel opens, at 0.06, the swing is six degrees and the ladder leans a little one way and then the other over a minute and a quarter; at 1 each ring leaves at its own angle, the rungs splay like a twisted ladder and the arms bend into a slow S.

const W = 64;
const H = 128;
const NPIX = W * H;
const NG = 2400; // parcels of the steady trickle, a ring
const NR = 192; // rings thrown in episodes, a ring
const NK = 32; // how bright a ring is round its circumference, in bins of 128 sine steps
const TICK = 33333; // microseconds a step
const AGEMAX = 1500; // a parcel or a ring is gone after fifty seconds
const CX8 = 32 << 8; // the pair on the panel, 256ths of an LED
const CY8 = 64 << 8;
const R08 = 2 << 8; // where the dust starts out, inside the torus
const RMAX8 = 100 << 8; // and past this it is off the panel
const V0 = 4369; // the outflow, 2 LEDs a second, as Q16 LEDs a step
const RT8 = 13 << 8; // the torus: its radius
const HT8 = 2 << 8; // and its half-thickness
const NTW = 1501; // how far a ring has turned by its age, out of 4096
const RCUT = (72 << 8) * 16384; // the panel's half-diagonal, 72 LEDs, times the sine's 1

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

// the light a parcel catches by its distance from the pair, in whole LEDs out to 100: half at 17 LEDs and falling
// as the distance to the 3/2 beyond, and its warmth: white from the scattered light close in, through amber to the
// red of the dust's own glow far out, half way at 22 LEDs
const BR = new Int32Array(101);
const TT = new Uint8Array(101);
for (let r = 0; r <= 100; r++) {
  BR[r] = Math.floor((256 * 70) / (70 + Math.floor((r * isqrt(r * 256)) / 16)));
  TT[r] = Math.floor((255 * 484) / (484 + r * r));
}

// 128 over a distance, by whole LEDs, as Q16, so a parcel's cosine toward you is a multiply and not a division
const RC = new Int32Array(101);
for (let r = 0; r <= 100; r++) RC[r] = Math.floor(8388608 / (r * 256 + 128));

// how much light the dust throws toward you by the cosine of the angle between the pair's light and your eye, in
// 257 steps from -1 to 1: Henyey-Greenstein with g = 0.4, as 256ths of its value side on, where (1 + g^2)^(3/2)
// in Q12 is 5116
const PH = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const c = i - 128; // the cosine in 128ths
  // (1 + g^2 - 2 g c) in Q12 with g = 0.4: 1.16 - 0.8 c
  const d = 4751 - Math.trunc((3277 * c) / 128);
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
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 228) / (i + 240)) : 0;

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
    // the trickle: the step a parcel left, its speed (Q16 LEDs a step), its angle off the cone's wall and where round
    // the cone it left (sine steps), the axis's swing across and toward you when it left (Q14) and which cone
    gt: new Int32Array(NG).fill(-100000),
    gv: new Uint16Array(NG),
    ga: new Int8Array(NG),
    gp: new Uint16Array(NG),
    gwx: new Int16Array(NG),
    gwy: new Int16Array(NG),
    gd: new Int8Array(NG),
    gi: 0,
    // the rings: the same, and how far each turns in all, how strong it is, how much dust it holds, and its knots
    rt: new Int32Array(NR).fill(-100000),
    rv: new Uint16Array(NR),
    ra: new Int8Array(NR),
    rp: new Uint16Array(NR),
    rs: new Int16Array(NR),
    rw: new Uint8Array(NR),
    rm: new Uint16Array(NR),
    rwx: new Int16Array(NR),
    rwy: new Int16Array(NR),
    rd: new Int8Array(NR),
    rk: new Uint8Array(NR * NK),
    ri: 0,
    T: 0,
    pp: 0, // the axis's slow turn, 75 seconds a round
    pn: 0, // and its nod, 23.3 seconds a round
    pv: 0, // the outflow's slow surge, 157 seconds a round
    wait: 0, // steps to the next episode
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

// the axis's swing now: its slow turn and a third as much of its nod, across and toward you, Q14
function swing(st) {
  const P1 = Math.floor((st.pp * 4096) / 2250);
  const P2 = Math.floor((st.pn * 4096) / 699);
  return [(SIN[P1] * 3 + SIN[P2]) >> 2, (SIN[(P1 + 1024) & 4095] * 3 + SIN[(P2 + 1024) & 4095]) >> 2];
}

// one ring on cone d: its knots are five to eight bumps 28 degrees wide on a faint even ring, scaled so the ring holds
// the same light whatever its knots
function ring(st, v, a, s, w, m, wx, wy, d) {
  const k = st.ri;
  st.ri = k + 1 >= NR ? 0 : k + 1;
  st.rt[k] = st.T;
  st.rv[k] = v;
  st.ra[k] = a;
  st.rp[k] = next(st) & 4095;
  st.rs[k] = s;
  st.rw[k] = w;
  st.rm[k] = m;
  st.rwx[k] = wx;
  st.rwy[k] = wy;
  st.rd[k] = d;
  const nk = 5 + rndInt(st, 4);
  const c = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let j = 0; j < nk; j++) c[j] = next(st) & 4095;
  const val = new Int32Array(NK);
  let sum = 0;
  for (let b = 0; b < NK; b++) {
    let x = 70;
    for (let j = 0; j < nk; j++) {
      let e = ((b << 7) + 64 - c[j]) & 4095;
      if (e > 2048) e = 4096 - e;
      if (e < 320) x += 240 - Math.floor((e * 240) / 320);
    }
    val[b] = x;
    sum += x;
  }
  for (let b = 0; b < NK; b++) st.rk[k * NK + b] = Math.min(255, Math.floor((val[b] * 4096) / sum));
}

function step(st) {
  st.T++;
  st.pp = st.pp + 1 >= 2250 ? 0 : st.pp + 1;
  st.pn = st.pn + 1 >= 699 ? 0 : st.pn + 1;
  st.pv = st.pv + 1 >= 4710 ? 0 : st.pv + 1;
  const [wx, wy] = swing(st);
  // the steady trickle that fills the cones' walls: one or two parcels a step. A wall is a thin shell, and its light
  // adds up only where your sight runs along it, at the two edges of the cone as you see it, so the trickle is
  // drawn there alone: within 22 degrees either side of straight across
  const nt = 1 + (next(st) >>> 31);
  for (let n = 0; n < nt; n++) {
    const u = next(st);
    const k = st.gi;
    st.gi = k + 1 >= NG ? 0 : k + 1;
    st.gt[k] = st.T;
    st.gv[k] = V0 - 262 + (((u & 255) * 524) >> 8);
    st.ga[k] = ((u >>> 8) & 31) - 16;
    st.gp[k] = (((u >>> 14) & 1 ? 2048 : 0) + ((u >>> 15) & 511) - 256) & 4095;
    st.gwx[k] = wx;
    st.gwy[k] = wy;
    st.gd[k] = u >>> 31 ? 1 : -1;
  }
  st.wait--;
  if (st.wait <= 0) {
    // the rest before the next episode: about one and a half seconds at Interval 0, four and a half at 2, fourteen
    // at 4, give or take 40%; one in sixteen rests is a long quiet two and a fifth times as long, one in sixteen a
    // quick second episode
    const base = 45 + ((((st.k2 * st.k2) >> 12) * 24) >> 12);
    const u = next(st);
    let f = 2458 + (((u & 65535) * 3277) >>> 16);
    const q = (u >>> 16) & 15;
    if (q === 0) f = (f * 9011) >> 12;
    else if (q === 1) f = (f * 1434) >> 12;
    const rest = Math.max(12, (base * f) >> 12);
    st.wait = rest;
    // the dust an episode throws grows with the rest before it, so the cones hold about the same at any Interval:
    // the worth of about 110 parcels a second of rest over the two cones
    const m = Math.min(800, Math.floor((rest * 110) / 60));
    const g = next(st);
    const great = (g & 7) === 0;
    // the outflow surges and slackens by 15% over 157 seconds, and each episode is within 8% of it
    const surge = 4096 + ((SIN[Math.floor((st.pv * 4096) / 4710)] * 614) >> 14);
    let v = Math.floor((((V0 * surge) >> 12) * (3768 + ((g >>> 3) & 655))) / 4096);
    if (great) v = Math.floor((v * 4710) / 4096);
    const w = great ? 255 : 120 + ((g >>> 13) & 63) + ((g >>> 19) & 31);
    const a = ((g >>> 24) & 63) - 32;
    const s = 200 + rndInt(st, 380);
    // the two rings leave together, but each cone's wind is its own: the lower ring is within 8% of the upper's
    // speed, so the rungs of the two halves drift out of step as they climb
    ring(st, v, a, s, w, m, wx, wy, 1);
    ring(st, Math.floor((v * (3768 + (next(st) % 655))) / 4096), a, s, w, m, wx, wy, -1);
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

// the frame's view, set at the top of draw
const V = { a0: 0, tau: 0, aw: 0, hy8: 0, qx: 0, qy: 0 };

// a point of dust at (px, pd) round the axis and za along it, on cone d; A1 and A2 are za times the tilt's cosine and
// sine, cT and sT the tilt, cP and sP the turn across. Its light is v at side-on, of warmth t, at distance rl and with
// 128 over the distance rc. Returns nothing; the point is dropped if it is off the panel or behind the torus
function dot(px, pd, za, A1, A2, cT, sT, cP, sP, d, rc, v, t) {
  const y1 = (A1 - pd * sT) >> 14;
  const d1 = (A2 + pd * cT) >> 14;
  const X = (px * cP - y1 * sP) >> 14;
  const Y = (px * sP + y1 * cP) >> 14;
  const sx = CX8 + X;
  const sy = CY8 - Y;
  if (sx < -256 || sx >= (W + 1) << 8 || sy < -256 || sy >= (H + 1) << 8) return;
  // behind the torus? Only the cone that leans toward you rises clear of it
  if (X > -RT8 && X < RT8 && Y > -V.hy8 && Y < V.hy8) {
    const nx = (X * V.qx) >> 12;
    const ny = (Y * V.qy) >> 12;
    if (nx * nx + ny * ny < 16777216 && !(d * V.tau > 0 && Math.abs(za) > HT8)) return;
  }
  const ci = 128 + ((d1 * rc) >> 16);
  splat(sx, sy, (v * PH[ci < 0 ? 0 : ci > 256 ? 256 : ci]) >> 8, t);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  L.fill(0);
  TM.fill(0);
  const a0 = 228 + ((st.k1 * 364) >> 12); // the cones' half-angle, 20 to 52 degrees
  const tau = (st.k3 * 603) >> 12; // the axis tipped toward you, up to 53 degrees
  // the axis's swing, by the square root of Wobble: six degrees at the 0.06 the panel opens on, 25 at 1
  const aw = (isqrt(st.k4 * 4096) * 285) >> 12;
  // the torus as you see it, an ellipse
  V.tau = tau;
  V.hy8 = HT8 + ((RT8 * Math.abs(SIN[tau & 4095])) >> 14);
  V.qx = Math.floor(16777216 / RT8);
  V.qy = Math.floor(16777216 / V.hy8);
  const T = st.T;
  // the trickle, a parcel at a time
  for (let k = 0; k < NG; k++) {
    const age = T - st.gt[k];
    if (age < 0 || age >= AGEMAX) continue;
    const r8 = R08 + ((st.gv[k] * age) >> 8);
    if (r8 >= RMAX8) continue;
    const a = a0 + st.ga[k];
    const za = ((r8 * SIN[(a + 1024) & 4095]) >> 14) * st.gd[k];
    const rho = (r8 * SIN[a & 4095]) >> 14;
    // the axis as it was when the parcel left: tipped toward you by Tilt and its swing, turned across by its swing
    const tc = (tau + ((aw * st.gwy[k]) >> 14)) & 4095;
    const cT = SIN[(tc + 1024) & 4095];
    const sT = SIN[tc];
    const A1 = za * cT;
    // the nearest the parcel's ring comes to the pair as you see it: past the panel's corners, it is gone
    if (Math.abs(A1) - Math.abs(rho * sT) > RCUT) continue;
    const ph = (st.gp[k] + ((300 * TW[age]) >> 12)) & 4095;
    const pc = ((aw * st.gwx[k]) >> 14) & 4095;
    const rl = r8 >> 8;
    dot(
      (rho * SIN[(ph + 1024) & 4095]) >> 14,
      (rho * SIN[ph]) >> 14,
      za,
      A1,
      za * sT,
      cT,
      sT,
      SIN[(pc + 1024) & 4095],
      SIN[pc],
      st.gd[k],
      RC[rl],
      (40 * BR[rl]) >> 5,
      TT[rl],
    );
  }
  // the rings, each drawn whole: four points to an LED of its radius, so a wide ring is as unbroken as a narrow one,
  // each with its share of the ring's light and the brightness of its knots
  for (let k = 0; k < NR; k++) {
    const age = T - st.rt[k];
    if (age < 0 || age >= AGEMAX) continue;
    const r8 = R08 + ((st.rv[k] * age) >> 8);
    if (r8 >= RMAX8) continue;
    const a = a0 + st.ra[k];
    const d = st.rd[k];
    const za = ((r8 * SIN[(a + 1024) & 4095]) >> 14) * d;
    const rho = (r8 * SIN[a & 4095]) >> 14;
    const tc = (tau + ((aw * st.rwy[k]) >> 14)) & 4095;
    const cT = SIN[(tc + 1024) & 4095];
    const sT = SIN[tc];
    const A1 = za * cT;
    if (Math.abs(A1) - Math.abs(rho * sT) > RCUT) continue;
    const A2 = za * sT;
    const pc = ((aw * st.rwx[k]) >> 14) & 4095;
    const cP = SIN[(pc + 1024) & 4095];
    const sP = SIN[pc];
    const rl = r8 >> 8;
    const n = 8 + (rho >> 6);
    const lb = Math.floor((st.rw[k] * BR[rl] * st.rm[k]) / n) >> 4;
    const dq = Math.floor(1048576 / n);
    let q = (st.rp[k] + ((st.rs[k] * TW[age]) >> 12)) << 8;
    const kb = k * NK;
    for (let j = 0; j < n; j++, q += dq) {
      const ph = (q >> 8) & 4095;
      dot(
        (rho * SIN[(ph + 1024) & 4095]) >> 14,
        (rho * SIN[ph]) >> 14,
        za,
        A1,
        A2,
        cT,
        sT,
        cP,
        sP,
        d,
        RC[rl],
        (lb * st.rk[kb + (ph >> 7)]) >> 8,
        TT[rl],
      );
    }
  }
  for (let o = 0; o < NPIX; o++) {
    const l = L[o];
    if (l <= FLOOR) continue;
    const t = Math.min(255, Math.floor(TM[o] / l));
    const lum = TONE[Math.min(4095, l - FLOOR)];
    display.setPixel(o & 63, o >> 6, (PR[t] * lum) >> 8, (PG[t] * lum) >> 8, (PB[t] * lum) >> 8);
  }
}
