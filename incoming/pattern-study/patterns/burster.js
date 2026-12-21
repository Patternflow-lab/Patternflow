// ===== Patternflow pattern =====
// Title:   Burster
// Family:  farside
// Idea:    A neutron star feeding from a companion, seen only by its own fire: wherever the falling gas strikes, the fuel on it catches and a ring of fire spreads from there and dies, so rings keep crossing the dark star, and every few seconds one catches the whole star, leaves it glittering with ash and blows sparks off its edge; the star is so dense that its gravity bends the light of its far side round to you, so a ring does not vanish over the edge but wraps round it, and one that has crossed behind closes on the far pole as a circle of light round the rim.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 459; type I X-ray bursts on accreting neutron stars (Walter Lewin, Jan van Paradijs and Ronald Taam, 1993), a burning front spreading over a spinning star and held back by the Coriolis force toward the poles (Anatoly Spitkovsky, Yuri Levin and Greg Ushomirsky, 2002), crescent hot spots of magnetic accretion (Marina Romanova and others, 2004), and the far side brought round the limb after Andrei Beloborodov's approximation of light bending (2002), all from memory
// Round:   459
// ===============================
// @matrix 64x128
// @knobs Radius=0..1, Spin=0..1, Latitude=0..1, Fuel=0..1
//
// Knob 1: Radius. How large the star is for its 1.5 solar masses, from 9.6 km to 29.6 km, drawn the same size: at 9.6 km gravity bends its light so hard that all but a small cap round the far pole shows, a ring crossing behind the star wraps the whole rim, and the light climbing out of so deep a well comes out red and dim; at 29.6 km little more than the near half shows, the fire slides out of sight over the edge, and it burns whiter and brighter.
// Knob 2: Spin. How fast the star turns, from once in 17 seconds to once in 2.4: slow, the fire spreads as round rings and both sides glow alike; fast, the side turning toward you burns bluer and brighter, the side turning away redder, and the Coriolis force holds the fire back from the poles so it races round the equator first.
// Knob 3: Latitude. Where you look from, from just above the star's equator, where its spin carries the fire across the face from side to side, to over its pole, where the fire wheels round the middle.
// Knob 4: Fuel. What the gathered fuel is made of: helium burns in thin quick rings and catches the whole star every five or six seconds; turned toward hydrogen the rings spread slower and wider and burn cooler, the ash glows longer, and the whole star catches only every fifteen seconds or so.

const W = 64;
const H = 128;
const NPIX = W * H;
const TICK = 33333; // microseconds a step
const RA2 = 58; // the star's outline on the panel, in half-LEDs: 29 LEDs
const QMAX = RA2 * RA2;
const TURN = 1 << 20;
const NB = 4; // bursts burning at once
const NS = 10; // small fires spreading at once
const NP = 192; // sparks of ash blown off the star
const CAPHEAT = 150; // the hot spots' warmth on the ramp
const FLOOR = 24; // light below this is taken off so the sky stays black
const WD = 820; // the hot spot crescent's half width, Q14 of a cosine
const WDK = Math.floor((4096 * 16384) / (WD * WD));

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
const COS = (i) => SIN[(i + 1024) & 4095];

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

// sqrt(1 - c^2) in Q14 for c from 0 to 1 in 4096 steps
const SQ1M = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) SQ1M[i] = isqrt(16777216 - i * i) * 4;

// for every LED inside the outline, by q = dx^2 + dy^2 in half-LEDs:
//   CA    the cosine of the angle the ray leaves the surface at, Q14, sqrt(1 - q / 58^2)
//   INVR  1 / sqrt(q), Q16
//   BEAM  how much less light leaves the surface slantwise, 0.42 + 0.58 cos, Q8 (an electron-scattering sky)
const CA = new Int32Array(QMAX + 1);
const INVR = new Int32Array(QMAX + 1);
const BEAM = new Int32Array(QMAX + 1);
for (let q = 0; q <= QMAX; q++) {
  CA[q] = isqrt(Math.floor(((QMAX - q) * 268435456) / QMAX));
  INVR[q] = q > 0 ? Math.floor(1048576 / isqrt(q * 256)) : 0;
  BEAM[q] = 108 + ((148 * CA[q]) >> 14);
}

// arc cosine: Q14 cosine in steps of 8, from -1 to 1, to the angle in Q12 radians, read off the sine table
const ACOS = new Int32Array(4097);
{
  let k = 2048;
  for (let i = 0; i <= 4096; i++) {
    const c = i * 8 - 16384;
    while (k > 0 && COS(k - 1) <= c) k--;
    if (k === 0) ACOS[i] = 0;
    else {
      const a = COS(k - 1);
      const b = COS(k);
      const f = Math.floor(((a - c) * 4096) / (a - b));
      ACOS[i] = Math.floor((((k - 1) * 4096 + f) * 25736) / 16777216);
    }
  }
}

// e^(-i/128) in Q16, by one integer multiply a step, so the twin builds the same table
const EXPT = new Int32Array(1024);
EXPT[0] = 65536;
for (let i = 1; i < 1024; i++) EXPT[i] = Math.floor((EXPT[i - 1] * 65026 + 32768) / 65536);

// the burning front by milliseconds since it arrived, 4 ms a step: up in 30 ms, down by e every 90 ms, and its
// warmth, blue-white at the crest and gold where it has faded
const NFR = 256;
const FRONT = new Int32Array(NFR);
const FHEAT = new Int32Array(NFR);
for (let j = 0; j < NFR; j++) {
  const tau = j * 4;
  const rise = Math.min(4096, tau * 137);
  const di = (tau * 1456) >> 10;
  FRONT[j] = di < 1024 ? (((800 * rise) >> 12) * EXPT[di]) >> 16 : 0;
}
{
  let top = 1;
  for (let j = 0; j < NFR; j++) top = Math.max(top, FRONT[j]);
  for (let j = 0; j < NFR; j++) FHEAT[j] = 120 + Math.floor((135 * FRONT[j]) / top);
}
const NFZ = 151; // the front's first step that rounds to 0

// one ramp of the star's own heat, warmth 0-255: deep red, orange, gold, white and the blue-white of the burning
// front. Each stop is at full strength; how bright an LED is comes from its light alone
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 255, 24, 8],
    [70, 255, 76, 16],
    [140, 255, 156, 52],
    [200, 255, 226, 178],
    [255, 196, 216, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k];
    const b = st[k + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
      RR[t] = a[1] + (((b[1] - a[1]) * f) >> 8);
      RG[t] = a[2] + (((b[2] - a[2]) * f) >> 8);
      RB[t] = a[3] + (((b[3] - a[3]) * f) >> 8);
    }
  }
}

// light to the LED: from 22, the dimmest the panel shows, bending over short of white
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 226) / (i + 180)) : 0;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}

function newState() {
  return {
    seed: 1,
    rot: 0, // how far the star has turned, 2^20ths of a turn
    frac: 0, // microseconds past the last whole millisecond
    md: 4096, // how fast gas is falling onto the star, Q12 of the usual
    mdT: 4096, // where that is wandering to
    mdN: 0, // steps until it picks a new place
    wob: 0, // the wobble of the spin axis, 2^20ths of a turn
    wobT: 0,
    wobN: 0,
    az: 0, // where round the spin axis the magnetic poles sit, 2^20ths of a turn
    azT: 0,
    azN: 0,
    ob: 0, // how far they lean off it beyond 38 degrees, 2^20ths of a turn
    obT: 0,
    obN: 0,
    flk: 4096, // the flicker of the falling gas, Q12
    wait: 0, // milliseconds to the next burst
    on: new Uint8Array(NB), // which bursts are burning
    age: new Int32Array(NB), // milliseconds since each caught
    gx: new Int32Array(NB), // where it caught, a unit vector on the star in Q14
    gy: new Int32Array(NB),
    gz: new Int32Array(NB),
    amp: new Int32Array(NB), // how strong it is, Q8
    salt: new Int32Array(NB), // which of the cells its ashes light
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    son: new Uint8Array(NS), // which small fires are spreading
    sage: new Int32Array(NS), // milliseconds since each caught
    slife: new Int32Array(NS), // how long it spreads before it dies
    sx: new Int32Array(NS), // where it caught, a unit vector on the star in Q14
    sy: new Int32Array(NS),
    sz: new Int32Array(NS),
    samp: new Int32Array(NS), // how bright, Q8
    spd: new Int32Array(NS), // how slowly it spreads, milliseconds a radian
    swait: 0, // milliseconds to the next fire
    pon: new Uint8Array(NP), // which sparks are flying
    ppx: new Int32Array(NP), // where, 256ths of an LED right of the panel's middle
    ppy: new Int32Array(NP), // and up from it
    pvx: new Int32Array(NP), // how fast, 256ths of an LED a step
    pvy: new Int32Array(NP),
    page: new Int32Array(NP), // steps since it left
    plife: new Int32Array(NP), // steps it glows for
    pamp: new Int32Array(NP), // how bright it leaves
    pht: new Int32Array(NP), // how hot it leaves, on the ramp
    pnext: 0, // the slot the next spark takes
    PL: new Int32Array(NPIX), // the sparks' light on the panel, fading a little each step so each leaves a short trail
    PT: new Int32Array(NPIX), // and that light times its warmth
    live: new Uint8Array(H), // per row: steps until the sparks' light in it has faded to nothing
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(4096, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(0, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// light a burst: anywhere within 64 degrees of the equator, as strong as amp (Q8), already age ms old
function ignite(st, amp, age) {
  let b = 0;
  for (let k = 0; k < NB; k++)
    if (!st.on[k] || st.age[k] > st.age[b]) {
      b = k;
      if (!st.on[k]) break;
    }
  const v = next(st);
  const z = (((v & 32767) * 29491) >> 15) - 14746;
  const r = SQ1M[Math.abs(z) >> 2];
  const ph = (v >>> 16) & 4095;
  st.on[b] = 1;
  st.age[b] = age;
  st.gx[b] = (r * COS(ph)) >> 14;
  st.gy[b] = (r * SIN[ph]) >> 14;
  st.gz[b] = z;
  st.amp[b] = amp;
  st.salt[b] = next(st) | 0;
}

// the fuel catches again once enough has gathered: five and a half seconds for helium, seventeen and a half for
// hydrogen, sooner as more gas falls, give or take 15%
function schedule(st) {
  const base = 5500 + ((12000 * st.k4) >> 12);
  const w = Math.floor((base * 4096) / st.md);
  st.wait = Math.floor((w * (3482 + (next(st) & 1023))) / 4096);
}

// a quantity that wanders: every so often it picks a new place in [lo, hi] and eases toward it
function wander(st, key, lo, hi, nmin, nspan, ease) {
  if (st[key + "N"] <= 0) {
    const v = next(st);
    st[key + "T"] = lo + Math.floor(((hi - lo) * (v & 65535)) / 65536);
    st[key + "N"] = nmin + ((v >>> 16) % nspan);
  }
  st[key + "N"]--;
  st[key] += (st[key + "T"] - st[key]) >> ease;
}

// the screen's (right, up, toward you) to the star's own turning frame, rows m00 m01 m02, m10 m11 m12, 0 m21 m22:
// where you look from, latitude 10 to 85 degrees above the equator and the axis's wobble (i is from the line of sight
// to the spin axis), and how far it has turned
const MV = new Int32Array(8);
function view(st, M) {
  const lat = 29127 + ((218453 * st.k3) >> 12) + st.wob;
  const ii = ((262144 - lat) >> 8) & 4095;
  const si = SIN[ii];
  const ci = COS(ii);
  const ph = st.rot >> 8;
  const sp = SIN[ph];
  const cp = COS(ph);
  M[0] = cp;
  M[1] = (sp * ci) >> 14;
  M[2] = -((sp * si) >> 14);
  M[3] = -sp;
  M[4] = (cp * ci) >> 14;
  M[5] = -((cp * si) >> 14);
  M[6] = si;
  M[7] = ci;
}

// a spark of ash leaves the point p of the star (its own frame, Q14) straight out from it; only what leaves near the
// edge is seen against the dark, so it starts at the outline and moves out across the screen as fast as it is seen to
function blow(st, px, py, pz, amp, heat) {
  const M = MV;
  const nx = (M[0] * px + M[3] * py) >> 14;
  const ny = (M[1] * px + M[4] * py + M[6] * pz) >> 14;
  const nz = (M[2] * px + M[5] * py + M[7] * pz) >> 14;
  if (nz < -5000) return;
  const r = isqrt(nx * nx + ny * ny);
  if (r < 4096) return;
  const v = next(st);
  const dx = Math.floor((nx * 16384) / r);
  const dy = Math.floor((ny * 16384) / r);
  const sp = ((96 + (v & 255)) * r) >> 14;
  const side = ((v >>> 7) & 63) - 32;
  const b = st.pnext;
  st.pnext = (b + 1) % NP;
  st.pon[b] = 1;
  st.ppx[b] = (dx * 7552) >> 14;
  st.ppy[b] = (dy * 7552) >> 14;
  st.pvx[b] = ((dx * sp) >> 14) - ((dy * side) >> 14);
  st.pvy[b] = ((dy * sp) >> 14) + ((dx * side) >> 14);
  st.page[b] = 0;
  st.plife[b] = 45 + ((v >>> 13) & 63);
  st.pamp[b] = amp;
  st.pht[b] = heat;
}

// a small fire catches in slot k, already age ms old, as seen from the view in MV: anywhere within 70 degrees of the
// equator, and 10 to 100 degrees round from the middle of the face on the side turning toward you, so it crosses the
// face
function kindle(st, k, age) {
  const vx = MV[2];
  const vy = MV[5];
  const v = next(st);
  const z = (((v & 32767) * 30792) >> 15) - 15396;
  const r = SQ1M[Math.abs(z) >> 2];
  const hr = Math.max(1, isqrt(vx * vx + vy * vy));
  const hx = Math.floor((vx * 16384) / hr);
  const hy = Math.floor((vy * 16384) / hr);
  const an = (4096 - 114 - ((v >>> 16) & 1023)) & 4095;
  const u = next(st);
  st.son[k] = 1;
  st.sage[k] = age;
  st.slife[k] = ((2600 + (u & 1023)) * (4096 + st.k4)) >> 12;
  st.sx[k] = (((hx * COS(an) - hy * SIN[an]) >> 14) * r) >> 14;
  st.sy[k] = (((hx * SIN[an] + hy * COS(an)) >> 14) * r) >> 14;
  st.sz[k] = z;
  st.samp[k] = 320 + ((u >>> 9) & 127);
  st.spd[k] = ((1400 + ((u >>> 16) & 1023)) * (4096 + st.k4)) >> 12;
}

function step(st) {
  // the spin: once in 16.7 s to once in 2.4 s
  st.rot = (st.rot + 2097 + ((12583 * st.k2) >> 12)) & (TURN - 1);
  let tot = st.frac + TICK;
  const dms = Math.floor(tot / 1000);
  st.frac = tot - dms * 1000;
  wander(st, "md", 2662, 5734, 60, 120, 6);
  wander(st, "wob", -20389, 20389, 90, 180, 7);
  wander(st, "az", -72818, 72818, 120, 240, 7);
  wander(st, "ob", -23302, 23302, 120, 240, 7);
  st.flk += (3686 + (next(st) & 1023) - st.flk) >> 2;
  // how long a burst takes to finish: the slowest arrival, at the poles, and three lives of its ash after it
  const mpr = 637 + ((382 * st.k4) >> 12);
  const aMax = 4096 + 1229 + ((9011 * st.k2) >> 12);
  const end = ((((12868 * aMax) >> 12) * mpr) >> 12) + 3 * (4000 + ((6000 * st.k4) >> 12)) + 300;
  for (let k = 0; k < NB; k++) {
    if (!st.on[k]) continue;
    st.age[k] += dms;
    if (st.age[k] > end) st.on[k] = 0;
  }
  view(st, MV);
  // the sparks: each fades a little, slows a little and moves on
  const PL = st.PL;
  const PT = st.PT;
  for (let y = 0; y < H; y++) {
    if (!st.live[y]) continue;
    if (--st.live[y] === 0) {
      // 63 steps of fading leave nothing of the brightest a row can hold
      PL.fill(0, y * W, y * W + W);
      PT.fill(0, y * W, y * W + W);
      continue;
    }
    for (let i = y * W; i < y * W + W; i++) {
      PL[i] = (PL[i] * 176) >> 8;
      PT[i] = (PT[i] * 176) >> 8;
    }
  }
  for (let k = 0; k < NP; k++) {
    if (!st.pon[k]) continue;
    const a = ++st.page[k];
    const life = st.plife[k];
    if (a >= life) {
      st.pon[k] = 0;
      continue;
    }
    st.ppx[k] += st.pvx[k];
    st.ppy[k] += st.pvy[k];
    st.pvx[k] -= st.pvx[k] >> 5;
    st.pvy[k] -= st.pvy[k] >> 5;
    const x = (st.ppx[k] + 8064) >> 8;
    const y = (16256 - st.ppy[k]) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const f = Math.floor(((life - a) * 4096) / life);
    const l = (st.pamp[k] * f) >> 12;
    PL[y * W + x] += l;
    PT[y * W + x] += l * (40 + (((st.pht[k] - 40) * f) >> 12));
    st.live[y] = 64;
  }
  // where gas pushes through the field and strikes the star it sets the fuel off, and the fire spreads as a ring for
  // three or four seconds and dies before it can catch the whole star
  for (let k = 0; k < NS; k++) {
    if (!st.son[k]) continue;
    st.sage[k] += dms;
    if (st.sage[k] >= st.slife[k]) st.son[k] = 0;
  }
  st.swait -= dms;
  // how much of that light faces you: when it runs low, the next fire catches at once on the side you see. (vx, vy,
  // vz) is the way to you in the star's frame
  const vx = MV[2];
  const vy = MV[5];
  const vz = MV[7];
  let lit = 0;
  let dim = -1;
  let dimL = 1 << 30;
  for (let k = 0; k < NS; k++) {
    if (!st.son[k]) {
      dim = k;
      dimL = -1;
      continue;
    }
    const face = Math.max(0, Math.min(4096, (((vx * st.sx[k] + vy * st.sy[k] + vz * st.sz[k]) >> 14) + 5734) >> 2));
    const l = (((st.samp[k] * Math.floor(((st.slife[k] - st.sage[k]) * 4096) / st.slife[k])) >> 12) * face) >> 12;
    lit += l;
    if (l < dimL) {
      dim = k;
      dimL = l;
    }
  }
  if (st.swait <= 0 || lit < 1000) {
    kindle(st, dim, 0);
    st.swait = Math.floor(((200 + (next(st) & 1023)) * 4096) / st.md);
    blow(st, st.sx[dim], st.sy[dim], st.sz[dim], 200, 170);
    blow(st, st.sx[dim], st.sy[dim], st.sz[dim], 200, 170);
  }
  // a burst's light drives a wind off the star while it burns, carrying the ash from wherever the fire has been
  const mpr2 = 637 + ((382 * st.k4) >> 12);
  for (let k = 0; k < NB; k++) {
    if (!st.on[k] || st.age[k] > 4000) continue;
    const reach = Math.floor((st.age[k] * 4096) / mpr2);
    const cr = COS(Math.min(2047, (reach * 652) >> 12));
    for (let t = 0; t < 3; t++) {
      const v = next(st);
      const z = (v & 32767) - 16384;
      const r = SQ1M[Math.abs(z) >> 2];
      const ph = (v >>> 16) & 4095;
      const x = (r * COS(ph)) >> 14;
      const y = (r * SIN[ph]) >> 14;
      if (((st.gx[k] * x + st.gy[k] * y + st.gz[k] * z) >> 14) < cr) continue;
      const fade = EXPT[Math.min(1023, st.age[k] >> 4)];
      blow(st, x, y, z, (((st.amp[k] * 450) >> 8) * fade) >> 16, 210);
    }
  }
  st.wait -= dms;
  if (st.wait <= 0) {
    const v = next(st);
    // now and then the fuel left over from a burst catches again a few seconds later, weaker
    if ((v & 255) < 38) {
      ignite(st, 150 + ((v >>> 8) & 63), 0);
      st.wait = 2600 + ((v >>> 16) & 1023);
    } else {
      ignite(st, 224 + ((v >>> 8) & 63), 0);
      schedule(st);
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 1, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    st.rot = next(st) & (TURN - 1);
    st.az = Math.floor(((next(st) & 65535) * 145636) / 65536) - 72818;
    st.azT = st.az;
    st.mdT = 4096;
    // the panel opens a third of a second after a burst caught, with five small fires already burning, caught a
    // quarter of a second to two and a quarter ago where the face was then
    ignite(st, 270, 350);
    schedule(st);
    const rot = st.rot;
    for (let k = 0; k < 5; k++) {
      const age = ((250 + 500 * k) * (4096 + st.k4)) >> 12;
      st.rot = (rot - Math.floor((age * 3) / 100) * (2097 + ((12583 * st.k2) >> 12))) & (TURN - 1);
      view(st, MV);
      kindle(st, k, age);
    }
    st.rot = rot;
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// how each column of the panel is pushed by the spin: the Doppler factor of the ray through it, cubed for the light
// and once for the warmth (both Q12)
const DOP3 = new Int32Array(W);
// each small fire this frame: how bright, and the band of cosines its ring lies in
const RAMP = new Int32Array(NS);
const RCA = new Int32Array(NS);
const RCB = new Int32Array(NS);
const DOPT = new Int32Array(W);
// 2^20 / i, so the warmth is a multiply and not a division: a / b for 0 <= a <= 255 b, within one, by bringing b
// under 2048 with a shift and reading off its reciprocal
const RCP = new Int32Array(2048);
for (let i = 1; i < 2048; i++) RCP[i] = Math.floor(1048576 / i);
function ratio(a, b) {
  const s = Math.max(0, 21 - Math.clz32(b));
  return ((a >> s) * RCP[b >> s]) >> 20;
}

// per row: the first LED on the star, the one after the last, and where the row's LEDs start in the packed tables
const ROWA = new Int32Array(H);
const ROWB = new Int32Array(H);
const ROFF = new Int32Array(H);
let NON = 0;
for (let y = 0; y < H; y++) {
  const dy2 = 127 - 2 * y;
  let a = W;
  let b = 0;
  for (let x = 0; x < W; x++) {
    const dx2 = 2 * x - 63;
    if (dx2 * dx2 + dy2 * dy2 >= QMAX) continue;
    if (x < a) a = x;
    b = x + 1;
  }
  if (b <= a) a = b = 0;
  ROWA[y] = a;
  ROWB[y] = b;
  ROFF[y] = NON;
  NON += b - a;
}
const pk = (x, y) => ROFF[y] + x - ROWA[y];
// per LED on the star, packed row by row: the point its ray left (bend()), for the bending TG
const NXC = new Int32Array(NON);
const NYC = new Int32Array(NON);
const NZC = new Int32Array(NON);

// each burst this frame: below T1 in the arc cosine table its front has not come, from T2 on it has gone by
const T1 = new Int32Array(NB);
const T2 = new Int32Array(NB);

// the point on the star the ray through LED (x, y) left, in the screen's frame before the star turns, into N: bend it
// back by 1 - cos(psi) = (1 - cos(alpha)) / (1 - u)
const N = new Int32Array(3);
function bend(x, y, G) {
  const dx2 = 2 * x - 63;
  const dy2 = 127 - 2 * y;
  const q = dx2 * dx2 + dy2 * dy2;
  let cps = 16384 - (((16384 - CA[q]) * G) >> 14);
  if (cps < -16384) cps = -16384;
  const sps = SQ1M[Math.abs(cps) >> 2];
  const kk = (sps * INVR[q]) >> 16;
  N[0] = dx2 * kk;
  N[1] = dy2 * kk;
  N[2] = cps;
}

// what a burst leaves: the layer churns in cells, and as it cools they go out one by one. One spark to a cube of the
// star's own frame, somewhere inside it, lit where the surface passes near it. cell() gives how near the point p
// (Q14) passes its cube's spark, 0 to 4096, and keeps the cube's hashes for ember(); ember() gives 0 where that
// spark is not among the ones the burst with this salt lights (each lights its own half), and otherwise a hash for
// how brightly
let HS = 0;
let HC = 0;
function cell(px, py, pz) {
  const ux = px + 16384;
  const uy = py + 16384;
  const uz = pz + 16384;
  let hs = Math.imul(ux >> 11, 73856093) ^ Math.imul(uy >> 11, 19349663) ^ Math.imul(uz >> 11, 83492791);
  hs ^= hs >>> 13;
  hs = Math.imul(hs, 0x5bd1e995);
  hs ^= hs >>> 15;
  const sx = (ux & 2047) - 640 - (((hs & 1023) * 3) >> 2);
  const sy = (uy & 2047) - 640 - ((((hs >>> 10) & 1023) * 3) >> 2);
  const sz = (uz & 2047) - 640 - ((((hs >>> 20) & 1023) * 3) >> 2);
  const dd3 = sx * sx + sy * sy + sz * sz;
  if (dd3 >= 409600) return 0;
  HS = hs;
  HC = Math.imul(ux >> 13, 73856093) ^ Math.imul(uy >> 13, 19349663) ^ Math.imul(uz >> 13, 83492791);
  return 4096 - (((dd3 >> 2) * 5243) >> 17);
}
function ember(salt) {
  let hp = Math.imul(HC ^ salt, 0x85ebca6b);
  hp ^= hp >>> 13;
  let hb = Math.imul(HS ^ salt, 0x9e3779b1);
  hb ^= hb >>> 16;
  return (hp & 7) < 3 && (hb & 3) !== 0 ? hb : 0;
}

// the panel in tiles of 4 x 4 LEDs, to tell which small fires can reach which: per tile the LED on the star nearest
// its middle (or -1), how far the other LEDs' points can be from that one's (for the bending TG it was measured
// for), and the fires whose ring can reach it this frame and bit 16 if a hot crescent can
const TW = W / 4;
const NT = TW * (H / 4);
const TREF = new Int32Array(NT);
const TDB = new Int32Array(NT);
const TMK = new Int32Array(NT);
let TG = -1;
for (let t = 0; t < NT; t++) {
  const tx = t % TW;
  const ty = Math.floor(t / TW);
  let best = -1;
  let bd = 1 << 30;
  for (let y = ty * 4; y < ty * 4 + 4; y++)
    for (let x = tx * 4; x < tx * 4 + 4; x++) {
      const dx2 = 2 * x - 63;
      const dy2 = 127 - 2 * y;
      if (dx2 * dx2 + dy2 * dy2 >= QMAX) continue;
      const cx = 2 * x - (8 * tx + 3);
      const cy = 2 * y - (8 * ty + 3);
      if (cx * cx + cy * cy < bd) {
        bd = cx * cx + cy * cy;
        best = y * W + x;
      }
    }
  TREF[t] = best;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  // compactness u = rs / R for 1.5 solar masses, R from 9.6 to 29.6 km going up with the square of the knob, so
  // each quarter turn moves the picture about as much; G = 1 / (1 - u), Q14
  const r12 = 39322 + ((20 * st.k1 * st.k1) >> 12);
  const u14 = Math.floor((72581 * 4096) / r12);
  const G = Math.floor(268435456 / (16384 - u14));
  // the light climbing out of a larger star loses less: its light goes up with 1 - u over its value at 9.6 km, from
  // 1 to 1.58, and its warmth only half as far, to 1.3, so the larger stars do not all burn the same blue-white
  const RS = Math.floor(((16384 - u14) * 16384) / 8824);
  const RT = 16384 + Math.floor(((RS - 16384) * 30) / 58);
  if (G !== TG) {
    // where each LED's ray left the star, and how far apart the points of one tile's LEDs can be: both change only
    // with the bending
    TG = G;
    for (let y = 0; y < H; y++)
      for (let x = ROWA[y]; x < ROWB[y]; x++) {
        bend(x, y, G);
        const i = pk(x, y);
        NXC[i] = N[0];
        NYC[i] = N[1];
        NZC[i] = N[2];
      }
    for (let t = 0; t < NT; t++) {
      const r = TREF[t];
      if (r < 0) continue;
      const ri = pk(r % W, Math.floor(r / W));
      const ax = NXC[ri];
      const ay = NYC[ri];
      const az = NZC[ri];
      let dm = 0;
      const tx = t % TW;
      const ty = Math.floor(t / TW);
      for (let y = ty * 4; y < ty * 4 + 4; y++)
        for (let x = Math.max(tx * 4, ROWA[y]); x < Math.min(tx * 4 + 4, ROWB[y]); x++) {
          const i = pk(x, y);
          const d2 = (NXC[i] - ax) * (NXC[i] - ax) + (NYC[i] - ay) * (NYC[i] - ay) + (NZC[i] - az) * (NZC[i] - az);
          if (d2 > dm) dm = d2;
        }
      const d = isqrt(dm) + 1;
      TDB[t] = d + (d >> 8) + 8;
    }
  }
  view(st, MV);
  const m00 = MV[0];
  const m01 = MV[1];
  const m02 = MV[2];
  const m10 = MV[3];
  const m11 = MV[4];
  const m12 = MV[5];
  const m21 = MV[6];
  const m22 = MV[7];
  const si = m21;
  // the magnetic pole and the way from it down toward the equator
  const ob = ((110592 + st.ob) >> 8) & 4095;
  const sb = SIN[ob];
  const cb = COS(ob);
  const al = (st.az >> 8) & 4095;
  const sa = SIN[al];
  const caz = COS(al);
  const mx = (sb * caz) >> 14;
  const my = (sb * sa) >> 14;
  const mz = cb;
  const tx = (cb * caz) >> 14;
  const ty = (cb * sa) >> 14;
  const tz = -sb;
  // gas from the disk lands where the field lines from its inner edge meet the star: sin^2 of the ring's angle from
  // the pole is R over that edge, 0.11 to 0.24, wider as more gas falls and pushes the edge in
  const s2 = 1802 + Math.floor(((st.md - 2662) * 2130) / 3072);
  const sth = isqrt(s2 * 16384);
  const cf = SQ1M[sth >> 2];
  const invS = Math.floor((2867 * 16384) / sth);
  const capL = (((180 * st.md) >> 12) * st.flk) >> 12;
  // the bursts: Coriolis holds the front back toward the poles, more as the star spins faster
  const a12 = 1229 + ((9011 * st.k2) >> 12);
  const mpr = 637 + ((382 * st.k4) >> 12);
  const td = 4000 + ((6000 * st.k4) >> 12);
  const kw = Math.floor(524288 / td);
  const wpk = 380 + ((200 * st.k4) >> 12);
  const wh0 = 190 + ((40 * st.k4) >> 12);
  const nb = [];
  for (let k = 0; k < NB; k++) {
    if (!st.on[k]) continue;
    nb.push(k);
    const age = st.age[k];
    // where the front has not come yet: the slowest it can be anywhere is (d12 * mpr) >> 12, so below the first index
    // of the arc cosine table with (ACOS * mpr) >> 12 <= age nothing has arrived
    let lo = 0;
    let hi = 4097;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (((ACOS[m] * mpr) >> 12) <= age) hi = m;
      else lo = m + 1;
    }
    T1[k] = lo;
    // and where it has gone by: past 604 ms its light is 0, and with the fastest arrival time at most
    // d12 * (4096 + a12 + 16) * mpr / 2^24, every index from the first with ACOS <= DF is past it
    const df = age >= NFZ * 4 ? Math.floor(((age - NFZ * 4) * 16777216) / ((4096 + a12 + 16) * mpr)) : -1;
    lo = 0;
    hi = 4097;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (ACOS[m] <= df) hi = m;
      else lo = m + 1;
    }
    T2[k] = lo;
  }
  // hydrogen burns the small fires slower and wider, and cooler
  const kr = 4096 - ((2048 * st.k4) >> 12);
  const rc = (50 * st.k4) >> 12;
  // the front's light is 0 from its 151st step, which a small fire reaches at tl ms
  const tl = Math.min(2048, Math.floor((NFZ * 32768 + kr - 1) / kr));
  const ns = [];
  for (let k = 0; k < NS; k++) {
    if (!st.son[k]) continue;
    ns.push(k);
    const a = st.sage[k];
    RAMP[k] = (st.samp[k] * Math.floor(((st.slife[k] - a) * 4096) / st.slife[k])) >> 12;
    // the ring is where it caught a moment ago: between 0 and tl ms behind its outer edge
    const outer = Math.min(2047, ((Math.floor((a * 4096) / st.spd[k]) * 652) >> 12) + 3);
    const inner = a >= tl ? Math.max(0, ((Math.floor(((a - tl) * 4096) / st.spd[k]) * 652) >> 12) - 3) : 0;
    RCA[k] = COS(outer);
    RCB[k] = COS(inner);
  }
  // which rings can reach each tile: a point of the tile is at most TDB from its middle LED's, so the fire's reach
  // there is at most TDB from that LED's
  for (let t = 0; t < NT; t++) {
    const r = TREF[t];
    if (r < 0) continue;
    const ri = pk(r % W, Math.floor(r / W));
    const px = (m00 * NXC[ri] + m01 * NYC[ri] + m02 * NZC[ri]) >> 14;
    const py = (m10 * NXC[ri] + m11 * NYC[ri] + m12 * NZC[ri]) >> 14;
    const pz = (m21 * NYC[ri] + m22 * NZC[ri]) >> 14;
    const d = TDB[t];
    const pm = (mx * px + my * py + mz * pz) >> 14;
    let mk = Math.abs(pm - cf) < WD + d || Math.abs(pm + cf) < WD + d ? 1 << 16 : 0;
    for (let j = 0; j < ns.length; j++) {
      const k = ns[j];
      const pg = (st.sx[k] * px + st.sy[k] * py + st.sz[k] * pz) >> 14;
      if (pg + d >= RCA[k] && pg - d <= RCB[k]) mk |= 1 << k;
    }
    TMK[t] = mk;
  }
  // the spin's push on each column
  const be = 164 + ((492 * st.k2) >> 12);
  const bs = (be * si) >> 14;
  for (let x = 0; x < W; x++) {
    const dx2 = 2 * x - 63;
    const den = 4096 + Math.trunc((bs * dx2) / RA2);
    const d = Math.floor(16777216 / den);
    DOPT[x] = d;
    DOP3[x] = (((d * d) >> 12) * d) >> 12;
  }
  const PL = st.PL;
  const PT = st.PT;
  for (let y = 0; y < H; y++) {
    const dy2 = 127 - 2 * y;
    const dd = dy2 * dy2;
    const xa = ROWA[y];
    const xb = ROWB[y];
    const base = ROFF[y] - xa;
    // a row with no sparks' light left in it is dark off the star
    const x0 = st.live[y] ? 0 : xa;
    const x1 = st.live[y] ? W : xb;
    for (let x = x0; x < x1; x++) {
      const dx2 = 2 * x - 63;
      const q = dx2 * dx2 + dd;
      if (x < xa || x >= xb) {
        // off the star: only the sparks
        const i = y * W + x;
        const sl = PL[i];
        if (sl <= FLOOR) continue;
        const t = Math.min(255, ratio(PT[i], sl));
        const lum = TONE[Math.min(4095, sl - FLOOR)];
        display.setPixel(x, y, (RR[t] * lum) >> 8, (RG[t] * lum) >> 8, (RB[t] * lum) >> 8);
        continue;
      }
      // the point on the star the ray left, turned with the star
      const nx = NXC[base + x];
      const ny = NYC[base + x];
      const cps = NZC[base + x];
      const px = (m00 * nx + m01 * ny + m02 * cps) >> 14;
      const py = (m10 * nx + m11 * ny + m12 * cps) >> 14;
      const pz = (m21 * ny + m22 * cps) >> 14;
      let L = 0;
      let TM = 0;
      const tmk = TMK[(y >> 2) * TW + (x >> 2)];
      // the two hot crescents
      if (tmk & (1 << 16)) {
        const pm = (mx * px + my * py + mz * pz) >> 14;
        const pt = (tx * px + ty * py + tz * pz) >> 14;
        for (let sg = -1; sg <= 1; sg += 2) {
          const w = Math.abs(sg * pm - cf);
          if (w >= WD) continue;
          const prof = 4096 - ((w * w * WDK) >> 14);
          let cr = 1229 + ((sg * pt * invS) >> 14);
          if (cr <= 0) continue;
          if (cr > 4096) cr = 4096;
          const e = (((capL * prof) >> 12) * ((cr * cr) >> 12)) >> 12;
          L += e;
          TM += e * CAPHEAT;
        }
      }
      // the small fires; inside its band a ring's cosine is within -1 to 1
      for (let mk = tmk & 0xffff; mk; mk &= mk - 1) {
        const k = 31 - Math.clz32(mk & -mk);
        const pg = (st.sx[k] * px + st.sy[k] * py + st.sz[k] * pz) >> 14;
        if (pg < RCA[k] || pg > RCB[k]) continue;
        const tau = st.sage[k] - ((ACOS[(pg + 16384) >> 3] * st.spd[k]) >> 12);
        if (tau < 0 || tau >= tl) continue;
        const fi = (tau * kr) >> 15;
        const f = (FRONT[fi] * RAMP[k]) >> 8;
        L += f;
        TM += f * (FHEAT[fi] - rc);
      }
      // the burning fronts. Past a front only its ash can show, so there the ash is looked for first and the
      // front's arrival worked out only where some is lit
      let WK = 0;
      let WT = 0;
      let E = -1;
      for (let j = 0; j < nb.length; j++) {
        const k = nb[j];
        const gz = st.gz[k];
        let pg = (st.gx[k] * px + st.gy[k] * py + gz * pz) >> 14;
        if (pg > 16384) pg = 16384;
        if (pg < -16384) pg = -16384;
        const ia = (pg + 16384) >> 3;
        if (ia < T1[k]) continue;
        const front = ia < T2[k];
        let hb = 0;
        if (!front) {
          if (E < 0) E = cell(px, py, pz);
          if (E <= 0) continue;
          hb = ember(st.salt[k]);
          if (hb === 0) continue;
        }
        const d12 = ACOS[ia];
        const mm = (((pz * pz) >> 14) + ((gz * gz) >> 14)) >> 1;
        const an = 4096 + ((a12 * mm) >> 14);
        const arr = (((d12 * an) >> 12) * mpr) >> 12;
        const tau = st.age[k] - arr;
        if (tau < 0) continue;
        let f = 0;
        if (tau < NFR * 4) f = (FRONT[tau >> 2] * st.amp[k]) >> 8;
        if (f > 0) {
          L += f;
          TM += f * FHEAT[tau >> 2];
        }
        const wi = (tau * kw) >> 12;
        if (wi >= 1024) continue;
        if (front) {
          if (E < 0) E = cell(px, py, pz);
          if (E <= 0) continue;
          hb = ember(st.salt[k]);
          if (hb === 0) continue;
        }
        const ex = EXPT[wi];
        const rise = Math.min(4096, tau * 34);
        const wk = (((((((wpk * st.amp[k]) >> 8) * rise) >> 12) * ex) >> 16) * (E * (2048 + ((hb >>> 2) & 4095)) >> 12)) >> 12;
        WK += wk;
        WT += wk * (20 + ((wh0 * ex) >> 16));
      }
      if (WK > 0) {
        L += WK;
        TM += WT;
      }
      if (L <= 0) continue;
      let t = ratio(TM, L);
      t = Math.min(255, (((t * DOPT[x]) >> 12) * RT) >> 14);
      const l = (((((L * BEAM[q]) >> 8) * DOP3[x]) >> 12) * RS) >> 14;
      if (l <= FLOOR) continue;
      const lum = TONE[Math.min(4095, l - FLOOR)];
      display.setPixel(x, y, (RR[t] * lum) >> 8, (RG[t] * lum) >> 8, (RB[t] * lum) >> 8);
    }
  }
}
