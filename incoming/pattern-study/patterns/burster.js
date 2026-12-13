// ===== Patternflow pattern =====
// Title:   Burster
// Family:  farside
// Idea:    A neutron star feeding from a companion is dark but for two thin hot crescents where the gas falls onto its magnetic poles, and every few seconds the fuel it has gathered catches at one spot and a ring of fire runs over the whole star; the star is so dense that its gravity bends the light of its far side round to you, so the ring does not vanish over the edge but wraps round it, hugs the whole outline when it crosses behind and closes on the far pole as a circle of light round the rim.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 459; type I X-ray bursts on accreting neutron stars (Walter Lewin, Jan van Paradijs and Ronald Taam, 1993), a burning front spreading over a spinning star and held back by the Coriolis force toward the poles (Anatoly Spitkovsky, Yuri Levin and Greg Ushomirsky, 2002), crescent hot spots of magnetic accretion (Marina Romanova and others, 2004), and the far side brought round the limb after Andrei Beloborodov's approximation of light bending (2002), all from memory
// Round:   459
// ===============================
// @matrix 64x128
// @knobs Radius=0..1, Spin=0..1, Latitude=0..1, Fuel=0..1
//
// Knob 1: Radius. How large the star is for its 1.5 solar masses, from 9.6 km to 29.6 km, drawn the same size: at 9.6 km gravity bends its light so hard that all but a small cap round the far pole shows, and a ring of fire crossing behind the star wraps the whole rim; at 29.6 km little more than the near half shows and the fire slides out of sight over the edge.
// Knob 2: Spin. How fast the star turns, from once in 17 seconds to once in 2.4: slow, the fire spreads as round rings and both sides glow alike; fast, the side turning toward you burns bluer and brighter, the side turning away redder, and the Coriolis force holds the fire back from the poles so it races round the equator first.
// Knob 3: Latitude. Where you look from, from just above the star's equator, where its spin carries the fire across the face from side to side, to over its pole, where the fire wheels round the middle.
// Knob 4: Fuel. What the gathered fuel is made of: helium burns in a thin bright ring that leaves nothing behind it, every five or six seconds; turned toward hydrogen the burning is slower and much longer, the ring drags a glowing wake that cools from white through gold to red over the whole star, and the bursts come further apart.

const W = 64;
const H = 128;
const NPIX = W * H;
const TICK = 33333; // microseconds a step
const RA2 = 58; // the star's outline on the panel, in half-LEDs: 29 LEDs
const QMAX = RA2 * RA2;
const TURN = 1 << 20;
const NB = 3; // bursts burning at once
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
  FRONT[j] = di < 1024 ? (((1200 * rise) >> 12) * EXPT[di]) >> 16 : 0;
}
{
  let top = 1;
  for (let j = 0; j < NFR; j++) top = Math.max(top, FRONT[j]);
  for (let j = 0; j < NFR; j++) FHEAT[j] = 120 + Math.floor((135 * FRONT[j]) / top);
}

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
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 226) / (i + 300)) : 0;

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
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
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
  // how long a burst takes to finish: the slowest arrival, at the poles, and six wake lives after it
  const mpr = 637 + ((382 * st.k4) >> 12);
  const aMax = 4096 + 1229 + ((9011 * st.k2) >> 12);
  const end = ((((12868 * aMax) >> 12) * mpr) >> 12) + 6 * (250 + ((2850 * st.k4) >> 12)) + 300;
  for (let k = 0; k < NB; k++) {
    if (!st.on[k]) continue;
    st.age[k] += dms;
    if (st.age[k] > end) st.on[k] = 0;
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
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    st.rot = next(st) & (TURN - 1);
    st.az = Math.floor(((next(st) & 65535) * 145636) / 65536) - 72818;
    st.azT = st.az;
    st.mdT = 4096;
    // the panel opens a third of a second after a burst caught
    ignite(st, 270, 350);
    schedule(st);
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
const DOPT = new Int32Array(W);

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  // compactness u = rs / R for 1.5 solar masses, R from 9.6 to 29.6 km; G = 1 / (1 - u), Q14
  const r12 = 39322 + 20 * st.k1;
  const u14 = Math.floor((72581 * 4096) / r12);
  const G = Math.floor(268435456 / (16384 - u14));
  // where you look from: latitude 10 to 85 degrees above the equator, and the axis's wobble; i is from the line of
  // sight to the spin axis
  const lat = 29127 + ((218453 * st.k3) >> 12) + st.wob;
  const ii = ((262144 - lat) >> 8) & 4095;
  const si = SIN[ii];
  const ci = COS(ii);
  const ph = st.rot >> 8;
  const sp = SIN[ph];
  const cp = COS(ph);
  // the screen's (right, up, toward you) to the star's own turning frame
  const m00 = cp;
  const m01 = (sp * ci) >> 14;
  const m02 = -((sp * si) >> 14);
  const m10 = -sp;
  const m11 = (cp * ci) >> 14;
  const m12 = -((cp * si) >> 14);
  const m21 = si;
  const m22 = ci;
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
  const capL = (((300 * st.md) >> 12) * st.flk) >> 12;
  // the bursts: Coriolis holds the front back toward the poles, more as the star spins faster
  const a12 = 1229 + ((9011 * st.k2) >> 12);
  const mpr = 637 + ((382 * st.k4) >> 12);
  const td = 250 + ((2850 * st.k4) >> 12);
  const kw = Math.floor(524288 / td);
  const wpk = 40 + ((300 * st.k4) >> 12);
  const nb = [];
  for (let k = 0; k < NB; k++) if (st.on[k]) nb.push(k);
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
  for (let y = 0; y < H; y++) {
    const dy2 = 127 - 2 * y;
    const dd = dy2 * dy2;
    if (dd >= QMAX) continue;
    for (let x = 0; x < W; x++) {
      const dx2 = 2 * x - 63;
      const q = dx2 * dx2 + dd;
      if (q >= QMAX) continue;
      // bend the ray back to the point on the star it left: 1 - cos(psi) = (1 - cos(alpha)) / (1 - u)
      let cps = 16384 - (((16384 - CA[q]) * G) >> 14);
      if (cps < -16384) cps = -16384;
      const sps = SQ1M[Math.abs(cps) >> 2];
      const kk = (sps * INVR[q]) >> 16;
      const nx = dx2 * kk;
      const ny = dy2 * kk;
      const px = (m00 * nx + m01 * ny + m02 * cps) >> 14;
      const py = (m10 * nx + m11 * ny + m12 * cps) >> 14;
      const pz = (m21 * ny + m22 * cps) >> 14;
      let L = 0;
      let TM = 0;
      // the two hot crescents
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
      // the burning fronts
      for (let j = 0; j < nb.length; j++) {
        const k = nb[j];
        const gz = st.gz[k];
        let pg = (st.gx[k] * px + st.gy[k] * py + gz * pz) >> 14;
        if (pg > 16384) pg = 16384;
        if (pg < -16384) pg = -16384;
        const d12 = ACOS[(pg + 16384) >> 3];
        const mm = (((pz * pz) >> 14) + ((gz * gz) >> 14)) >> 1;
        const an = 4096 + ((a12 * mm) >> 14);
        const arr = (((d12 * an) >> 12) * mpr) >> 12;
        const tau = st.age[k] - arr;
        if (tau < 0) continue;
        let f = 0;
        if (tau < NFR * 4) f = (FRONT[tau >> 2] * st.amp[k]) >> 8;
        const wi = (tau * kw) >> 12;
        let wk = 0;
        let wh = 0;
        if (wi < 1024) {
          const ex = EXPT[wi];
          const rise = Math.min(4096, tau * 34);
          wk = (((((wpk * st.amp[k]) >> 8) * rise) >> 12) * ex) >> 16;
          wh = 20 + ((((120 + ((80 * st.k4) >> 12)) * ex) >> 16));
        }
        L += f + wk;
        TM += f * (tau < NFR * 4 ? FHEAT[tau >> 2] : 120) + wk * wh;
      }
      if (L <= 0) continue;
      let t = Math.floor(TM / L);
      t = Math.min(255, (t * DOPT[x]) >> 12);
      const l = (((L * BEAM[q]) >> 8) * DOP3[x]) >> 12;
      if (l <= FLOOR) continue;
      const lum = TONE[Math.min(4095, l - FLOOR)];
      display.setPixel(x, y, (RR[t] * lum) >> 8, (RG[t] * lum) >> 8, (RB[t] * lum) >> 8);
    }
  }
}
