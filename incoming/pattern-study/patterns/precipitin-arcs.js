// ===== Patternflow pattern =====
// Title:   Precipitin Arcs
// Family:  immunodiffusion
// Idea:    Two agar plates punched with a rosette of wells round a centre well develop ivory precipitin arcs where antigen diffusing out of the outer wells meets antiserum diffusing out of the centre, and neighbouring arcs cross, spur or fuse depending on how much antigen the samples share.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Ouchterlony double immunodiffusion (Orjan Ouchterlony, 1948, from memory), with its patterns of identity, partial identity and non-identity; the inverse-square field inside a spreading front and the drawing original, pattern round 336
// Round:   336
// ===============================
// @matrix 64x128
// @knobs Kinship=0..1, Ratio=0..4, Wells=-1..1, Bands=0..1
//
// Knob 1: Kinship. How much antigen the samples share, from none at 0 (the opening) to all at 1. At 0 every outer well draws its own arc and neighbouring arcs cross at the junctions, an X with arms 1.25 LED long that fade over 2 more. Towards the middle a shared line joins the arcs at the corners and only the sample with more of its own antigen carries on past the junction, a spur up to 3.75 LED long. At 1 the private arcs are gone and the shared line is one fused, rounded ring about 8 LED from the centre, pulled in from the polygon's 11.
// Knob 2: Ratio. The antigen loaded against the antiserum, a factor 0.19 at 0, 1 at the opening 2, 5.2 at 4. Low, the arcs cup the outer wells and their ring scallops, about 15 LED out; high, they close into a small polygon about 7 LED out, hugging the centre well. Each plate leans on the knob by up to 1.7 times either way and each well's sample by up to 2.4 times, so the polygon comes out lopsided and never twice the same.
// Knob 3: Wells. The rosette of outer wells: 3 at -1, 6 at the opening 0, 8 at 1 (4, 5 and 7 between). Every change punches both plates afresh, so the polygon of lines goes from a triangle to an octagon.
// Knob 4: Bands. How many antigen systems each sample holds: one up to 0.08 (the opening is 0.06), then three more fade in one after another, full at 0.39, 0.69 and 1. Their loads are 4.8, 0.27 and 0.07 times the first, so the second draws a polygon nearer the centre well, the third one nearer the outer wells and the fourth small rings round the outer wells.
//
// The picture. Two round agar plates 62 LED across, one above the other on a near-black bench: pale slate gel, a lighter meniscus. Each has a centre well of antiserum and a rosette of outer wells, dark holes with a light rim, faintly tinted with their samples. Each plate is poured and punched by hand: its gel a shade lighter or darker, warmer or cooler, its rosette 14 to 22 LED out and up to 8 LED off the dish's centre, its wells 7 LED wide. Where an antigen meets its antibody in proportion an ivory precipitin line forms, 2 LED wide, the brightest thing on the panel. A lamp over the bench goes round once in 41 s, swaying 32 degrees every 18.7 s; its sheen slides across the gel and a glint runs round the meniscus.
//
// The run. A plate lives 40 to 70 s and is set down with its diffusion 7 to 22% gone. Its lines fade in over 1.5 s, soft, and sharpen by 27 to 38% of the run while the antigen loads fall by a factor 2 to 2.3, so the arcs creep back towards the outer wells; an arc far out, as at low Ratio, waits for the antiserum. In the last 1.5 s the lines fade and the plate is punched afresh, its wells cross-fading over 1.2 s. The two plates end at least 16 s apart. The opening shows the top plate 58% through its run and the bottom one 41%.
//
// The model. Each reagent spreads from its well as load / r^2 inside a front that widens with the run, so where two meet in a fixed proportion is a circle round the weaker well. A line lies where an antigen's field equals the antiserum's; a LED's distance from it is the miss over the slope, and the line's cross-section is a table, faded where the antiserum's front times the antigen's is under a quarter up. A well's private antigen draws its arc in the cells nearest that well; the shared antigen's field sums four neighbouring wells, which joins the arcs. All of it is integer: reciprocals from a 256-entry table, 2^x from 16, a Bhaskara sine.
//
// The device twin, precipitin-arcs.h, runs the same integers, esp_random() for Math.random() in the same order, and matches frame for frame. Both redo the gel, the wells and the lines for a sixth of the rows a frame (all of them after Wells turns) and draw only the lamp on every row.

const W = 64;
const RIM2 = 961 << 8; // beyond 31 LED from a dish's centre is bench
const PH0 = 700; // the phase offset of the diffusion clock, of 4096 a run
const KB = 52; // the reagents' front: radius^2 in 1/256 LED^2 a phase step
const BOFF = [0, 36, -30, -62]; // each system's load against the antiserum, log2 in 1/16
const BSTR = [256, 220, 200, 190]; // and how dense its line is
const FADE_US = 1500000; // lines fade out over the last 1.5 s of a run
const BLEND_US = 1200000; // wells cross-fade over 1.2 s when a plate is swapped
const LAMP1 = 40000, LAMP2 = 18300; // the bench lamp: one turn in 41 s, and a sway of 18.7 s, in us per 1/1024 turn
// 2^(i/16) in Q16
const E16 = [65536, 68438, 71468, 74632, 77936, 81386, 84990, 88752, 92682, 96785, 101070, 105545, 110218, 115098, 120194, 125515];
const REACH = 20; // how far a neighbour's private arc runs past the junction, 1/16 LED, before a 2 LED fade
const SM = 430; // the shared antigen's pull at full kinship, 256 * 2^(12/16)
const IVORY = [255, 246, 222];
const HZ = [7, 8, 7]; // the antiserum's haze in the gel
const HT = [[3, 6, 7], [16, 10, 0], [14, 2, 7], [7, 4, 16]]; // and each sample's, close round its well
const TINT = [[9, 12, 15], [32, 25, 9], [32, 15, 22], [22, 17, 34]]; // and in its well

const isqrt = (n) => {
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};
const cl = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const ss8 = (t) => (t * t * (768 - 2 * t)) >> 16; // smoothstep, 0..256 to 0..256

// 2^24 / (256 + m), the reciprocal of a mantissa
const RCP = new Int32Array(256);
for (let m = 0; m < 256; m++) RCP[m] = Math.floor(16777216 / (256 + m));
// 2^28 / v from the leading eight bits of v, v held to 1024 and up (2 LED) so no product overflows
function inv28(v) {
  v = v < 1024 ? 1024 : v;
  const e = 31 - Math.clz32(v);
  const m = e >= 8 ? (v >>> (e - 8)) & 255 : (v << (8 - e)) & 255;
  return e >= 12 ? RCP[m] >> (e - 12) : RCP[m] << (12 - e);
}
// 256 * 2^(k/16), k held to -96..64
function exp2q8(k) {
  k = k < -96 ? -96 : k > 64 ? 64 : k;
  const e = k >> 4, f = k & 15;
  return e >= 0 ? (E16[f] << e) >> 8 : (E16[f] >> -e) >> 8;
}
// sine of a/1024 of a turn in Q14 (Bhaskara's rational form, integer)
function isin(a) {
  a &= 1023;
  const h = a & 511;
  const p = h * (512 - h);
  const v = Math.floor((p * 262144) / (1310720 - 4 * p));
  return a >= 512 ? -v : v;
}

// the agar by squared distance from the centre in LED^2 (base, meniscus, wall, bench), the meniscus alone, and how much of a plate's own tone it takes
const AG = new Uint8Array(962 * 3);
const MEN = new Uint16Array(962);
const GW = new Uint16Array(962);
for (let i = 0; i < 962; i++) {
  const r = isqrt(i * 256); // 1/16 LED
  let c0 = 26 + ((r * 8) / 480 | 0), c1 = 37 + ((r * 10) / 480 | 0), c2 = 41 + ((r * 10) / 480 | 0);
  let d = r - 452;
  d = d < 0 ? -d : d;
  const m = ss8(d >= 28 ? 0 : 256 - ((d * 256) / 28 | 0));
  MEN[i] = m;
  (c0 += (44 * m) >> 8), (c1 += (50 * m) >> 8), (c2 += (48 * m) >> 8);
  const t = r > 474 ? cl(((r - 474) * 256) / 22 | 0, 0, 256) : 0; // the wall
  GW[i] = 256 - t;
  AG[i * 3] = c0 + (((6 - c0) * t) >> 8);
  AG[i * 3 + 1] = c1 + (((6 - c1) * t) >> 8);
  AG[i * 3 + 2] = c2 + (((8 - c2) * t) >> 8);
}
// a well by squared distance in 1/4 LED^2: the dark hole and the light rim, Q8
const HOLE = new Uint8Array(128);
const RIMW = new Uint8Array(128);
for (let i = 0; i < 128; i++) {
  const r = isqrt(i * 64); // 1/16 LED
  HOLE[i] = r <= 50 ? 255 : r >= 58 ? 0 : 255 - (((r - 50) * 255) / 8 | 0);
  let d = r - 61;
  d = d < 0 ? -d : d;
  RIMW[i] = d >= 12 ? 0 : (190 * ss8(256 - ((d * 256) / 12 | 0))) >> 8;
}
// a line's cross-section by squared distance in 1/64 LED^2, young (soft) and mature (crisp)
const PE = new Uint8Array(256);
const PL = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const d = isqrt(i * 4); // 1/16 LED, 0..31
  PE[i] = (190 * ss8(256 - ((d * 256) / 32 | 0))) >> 8;
  let v = 0;
  if (d <= 9) v = 255;
  else if (d <= 20) v = 40 + ((215 * ss8(256 - (((d - 9) * 256) / 11 | 0))) >> 8);
  else if (d <= 30) v = (40 * ss8(256 - (((d - 20) * 256) / 10 | 0))) >> 8;
  PL[i] = v;
}
// a reagent's front by r^2 over its spread, in 1/128: full to 0.4, gone at 1; and how fast it falls
const FR = new Uint8Array(129);
const FD = new Int32Array(129);
for (let i = 0; i <= 128; i++) {
  if (i <= 51) {
    FR[i] = 255;
    continue;
  }
  const t = 256 - (((i - 51) * 256) / 77 | 0);
  FR[i] = (ss8(t) * 255) >> 8;
  FD[i] = Math.floor((((1530 * t * (256 - t)) >> 16) * 128) / 77);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newPlate() {
  return {
    t: 0, T: 50000000, n: 0, lean: 0, rw: 288, h0: 0, gb: 0, gh: 0, cx: 512, cy: 512, ocx: 512, ocy: 512,
    wx: new Int32Array(8), wy: new Int32Array(8),
    off: new Int32Array(8), jit: new Int32Array(32), has: new Uint8Array(32),
    tint: new Uint8Array(8), so: new Int32Array(8),
    inv2sp: 0,
    sect: new Uint8Array(4096),
    on: 0, owx: new Int32Array(8), owy: new Int32Array(8), otint: new Uint8Array(8), blend: 0,
  };
}

function newState() {
  return { n: 0, kin: 0, ratio: 2048, bandsQ: 0, lt1: 0, lt2: 0, fc: 0, full: 1, acc: new Uint8Array(8192), base: new Uint8Array(8192 * 4), pl: [newPlate(), newPlate()] };
}

// Punch a plate: new samples, rosette, agar and run, `start` of 1024 of it gone. `other` is
// the other plate's time left in us (or -1); this run's end is kept 16 s from it.
function punch(st, P, other, start) {
  let T = 40000000 + (rnd32() >>> 16) * 458;
  const rot = rnd32() >>> 22;
  P.lean = (((rnd32() >>> 24) * 25) >> 8) - 12; // this plate's samples against the knob, log2 in 1/16
  P.rw = 224 + (((rnd32() >>> 24) * 129) >> 8); // the rosette's radius, 14 to 22 LED in 1/16
  const gt = rnd32();
  P.h0 = 300 + (((gt >>> 24) * 600) >> 8); // the diffusion gone when the plate is set down, of 4096
  // the agar, poured for this plate: a shade lighter or darker, warmer or cooler
  P.gb = (((gt & 255) * 23) >> 8) - 11;
  P.gh = ((((gt >>> 8) & 255) * 15) >> 8) - 7;
  // up to 8 LED off the dish's centre, less for a wide rosette: no well reaches the meniscus
  const c = rnd32();
  const cm = P.rw > 240 ? 368 - P.rw : 128;
  const cd = ((c & 255) * cm) >> 8, ca = (c >>> 8) & 1023;
  P.cx = 512 + ((cd * isin(ca + 256) + 8192) >> 14);
  P.cy = 512 + ((cd * isin(ca) + 8192) >> 14);
  for (let k = 0; k < 8; k++) {
    const a = rnd32(), b = rnd32();
    P.off[k] = (((a & 255) * 41) >> 8) - 20;
    for (let q = 0; q < 4; q++) P.jit[k * 4 + q] = ((((a >>> (8 + 6 * q)) & 63) * 7) >> 6) - 3;
    P.tint[k] = b & 3;
    P.has[k * 4] = 1;
    for (let q = 1; q < 4; q++) P.has[k * 4 + q] = ((b >>> (2 * q)) & 3) !== 0 ? 1 : 0;
    P.so[k] = ((b >>> 8) & 255) - 128;
  }
  if (other >= 0 && start > 0) {
    const rem = T - (T >> 10) * start;
    if (rem > other - 16000000 && rem < other + 16000000) T = Math.floor((other + 16000000) / (1024 - start)) << 10;
  } else if (other >= 0 && T > other - 16000000 && T < other + 16000000) {
    // too close: the end moves anywhere else in 40..70 s that is 16 s clear of the other's
    const a = other > 56000000 ? other - 56000000 : 0, b = other < 54000000 ? 54000000 - other : 0;
    const x = Math.floor((((T - 40000000) >> 10) * ((a + b) >> 10)) / 29297) << 10;
    T = a + b === 0 ? other + 16000000 : x < a ? 40000000 + x : other + 16000000 + x - a;
  }
  P.T = T;
  P.t = (T >> 10) * start;
  P.n = st.n;
  const n = st.n;
  for (let k = 0; k < n; k++) {
    const a = rot + Math.floor((k * 1024) / n);
    P.wx[k] = P.cx + ((P.rw * isin(a + 256) + 8192) >> 14);
    P.wy[k] = P.cy + ((P.rw * isin(a) + 8192) >> 14);
  }
  const ddx = P.wx[1] - P.wx[0], ddy = P.wy[1] - P.wy[0];
  P.inv2sp = Math.floor(262144 / (2 * isqrt(ddx * ddx + ddy * ddy)));
  // the nearest and second nearest outer well of every LED
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const px = x * 16 + 8, py = y * 16 + 8;
      let b1 = 0x7fffffff, b2 = 0x7fffffff, i1 = 0, i2 = 0;
      for (let k = 0; k < n; k++) {
        const dx = px - P.wx[k], dy = py - P.wy[k];
        const d = dx * dx + dy * dy;
        if (d < b1) (b2 = b1), (i2 = i1), (b1 = d), (i1 = k);
        else if (d < b2) (b2 = d), (i2 = k);
      }
      P.sect[y * 64 + x] = i1 | (i2 << 4);
    }
}

// a finished plate for a fresh one; its old wells stay for the cross-fade
function swap(st, p) {
  const P = st.pl[p], O = st.pl[1 - p];
  P.on = P.n;
  P.owx.set(P.wx);
  P.owy.set(P.wy);
  P.otint.set(P.tint);
  (P.ocx = P.cx), (P.ocy = P.cy);
  P.blend = BLEND_US;
  punch(st, P, O.T - O.t, 0);
}

// both plates afresh and out of step: the top one 58% through its run, the bottom one 41%
function repunch(st) {
  st.full = 1;
  st.pl[0].blend = st.pl[1].blend = 0;
  punch(st, st.pl[0], -1, 594);
  punch(st, st.pl[1], st.pl[0].T - st.pl[0].t, 420);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.kin = Math.floor(cl(kv[0], 0, 1) * 1024 + 0.5);
  st.ratio = Math.floor(cl(kv[1], 0, 4) * 1024 + 0.5);
  const wq = Math.floor(cl(kv[2], -1, 1) * 1024 + 0.5);
  const bq = Math.floor(cl(kv[3], 0, 1) * 1024 + 0.5);
  st.bandsQ = bq <= 80 ? 0 : ((bq - 80) * 3332) >> 10;
  const n = wq < 0 ? 6 - ((-wq * 3 + 512) >> 10) : 6 + ((wq * 2 + 512) >> 10);
  if (n !== st.n) {
    st.n = n;
    repunch(st);
  }
  let us = Math.round(dt * 1e6);
  us = us > 100000 ? 100000 : us;
  st.lt1 = (st.lt1 + us) % (LAMP1 * 1024);
  st.lt2 = (st.lt2 + us) % (LAMP2 * 1024);
  for (let p = 0; p < 2; p++) {
    const P = st.pl[p];
    P.blend = P.blend > us ? P.blend - us : 0;
    P.t += us;
    if (P.t >= P.T) swap(st, p);
  }
}

// how a plate's old wells (round cx, cy) shade a LED while they fade: hole (Q8), its tint, rim (Q8)
const oshell = new Int32Array(3);
function wellAt(n, wx, wy, tint, cx, cy, px, py, out) {
  let hole = 0, rim = 0, tn = 0;
  for (let k = 0; k < n; k++) {
    const dx = px - wx[k], dy = py - wy[k];
    const d = dx * dx + dy * dy;
    if (d < 8192) {
      const wi = d >> 6;
      if (HOLE[wi] > hole) (hole = HOLE[wi]), (tn = tint[k]);
      if (RIMW[wi] > rim) rim = RIMW[wi];
    }
  }
  const dx = px - cx, dy = py - cy, rc2 = dx * dx + dy * dy;
  if (rc2 < 10700) {
    const wi = (rc2 * 49) >> 12;
    if (HOLE[wi] > hole) (hole = HOLE[wi]), (tn = 0);
    if (RIMW[wi] > rim) rim = RIMW[wi];
  }
  (out[0] = hole), (out[1] = rim), (out[2] = tn);
}

// per frame: every well's load for every system, its kinship, and its private and shared pulls
const AL = new Int32Array(32), KV = new Int32Array(8), KQ = new Int32Array(8), KS = new Int32Array(8);
const BW = new Int32Array(4);

// per frame for lines(): the reagents' front, the lines' weights, the junction rule, the lines' maturity
let gL2B = 1, gMBB = 0, gwS = 0, gwP = 0, gmg = 0, greach = 0, gmat = 0;
const UI = new Int32Array(3), UJ = new Int32Array(3), UH = new Int32Array(3), UK = new Int32Array(3);
const GI = new Int32Array(2), GJ = new Int32Array(2), GH = new Int32Array(2), GK = new Int32Array(2);

// A well of load 4096 at a LED, 1 / r^2 inside the front: out[0] the field, out[1] the unfronted
// field times the front's fall, out[2] the front's level. Each system's field is its load times this.
function unit(iv, r2, out) {
  if (r2 >= gL2B) {
    out[0] = out[1] = out[2] = 0;
    return;
  }
  const fi = ((r2 >> 5) * gMBB) >> 16;
  out[0] = (iv * FR[fi]) >> 8;
  out[1] = (iv * FD[fi]) >> 8;
  out[2] = FR[fi];
}
// and its slope a LED: it falls as 2(p - w)/r^2, and again where its front thins
function slope(U, dx, dy, iv, out) {
  out[0] = ((U[0] * ((dx * iv) >> 12)) >> 11) + ((U[1] * ((dx * gMBB) >> 12)) >> 11);
  out[1] = ((U[0] * ((dy * iv) >> 12)) >> 11) + ((U[1] * ((dy * gMBB) >> 12)) >> 11);
}

// The lines' cover (0..255) at a LED inside the antiserum's front, by its nearest outer well i and the
// next nearest j: per system, i's private arc, j's where it runs past the junction, and the shared
// antigen's line through i, j and their other neighbours h and k. A line lights a LED by the miss over the slope.
function lines(P, px, py, dxc, dyc, rc2, i, j) {
  const n = P.n;
  const fic = ((rc2 >> 5) * gMBB) >> 16, fc = FR[fic], ivc = inv28(rc2);
  const B = ((ivc >> 4) * fc) >> 8, BD = ((ivc >> 4) * FD[fic]) >> 8;
  const ip = i + 1 === n ? 0 : i + 1, im = i === 0 ? n - 1 : i - 1;
  const up = j === ip;
  const h = up ? im : ip;
  const k = up ? (j + 1 === n ? 0 : j + 1) : j === 0 ? n - 1 : j - 1;
  const dxi = px - P.wx[i], dyi = py - P.wy[i], ri2 = dxi * dxi + dyi * dyi, ivi = inv28(ri2);
  const dxj = px - P.wx[j], dyj = py - P.wy[j], rj2 = dxj * dxj + dyj * dyj, ivj = inv28(rj2);
  unit(ivi, ri2, UI);
  unit(ivj, rj2, UJ);
  const dxh = px - P.wx[h], dyh = py - P.wy[h], dxk = px - P.wx[k], dyk = py - P.wy[k];
  let ivh = 0, ivk = 0;
  if (gwS > 0) {
    const rh2 = dxh * dxh + dyh * dyh, rk2 = dxk * dxk + dyk * dyk;
    ivh = inv28(rh2);
    ivk = inv28(rk2);
    unit(ivh, rh2, UH);
    unit(ivk, rk2, UK);
  }
  const qi = KQ[i], qj = KQ[j], s0 = KS[i], s1 = KS[j], s2 = KS[h], s3 = KS[k];
  // j's private arc runs on past the bisector into i's side, then fades
  let ext = 256 - ((((rj2 - ri2) * P.inv2sp) >> 18) - greach) * 8;
  ext = (cl(ext, 0, 256) * cl((KV[i] - KV[j] + gmg) * 4, 0, 256)) >> 8;
  let acc = 0, ready = false, gcx = 0, gcy = 0;
  for (let b = 0; b < 4; b++) {
    const wb = BW[b];
    if (wb === 0) continue;
    const ai = AL[i * 4 + b], aj = AL[j * 4 + b], ah = gwS > 0 ? AL[h * 4 + b] : 0, ak = gwS > 0 ? AL[k * 4 + b] : 0;
    const fi = (ai * UI[0]) >> 12, fj = (aj * UJ[0]) >> 12, fh = (ah * UH[0]) >> 12, fk = (ak * UK[0]) >> 12;
    for (let line = 0; line < 3; line++) {
      let F, wl, fs;
      if (line === 0) {
        if (gwP === 0) continue;
        (F = (qi * fi) >> 8), (wl = gwP), (fs = UI[2]);
      } else if (line === 1) {
        if (gwP === 0 || ext === 0) continue;
        (F = (qj * fj) >> 8), (wl = (gwP * ext) >> 8), (fs = UJ[2]);
      } else {
        if (gwS === 0) continue;
        (F = (s0 * fi + s1 * fj + s2 * fh + s3 * fk) >> 8), (wl = gwS), (fs = UI[2]);
      }
      if (F === 0) continue;
      const D = F - B, aD = D < 0 ? -D : D;
      if (aD >= 5658 || aD * 4 >= 3 * (F + B)) continue;
      if (!ready) {
        ready = true;
        slope(UI, dxi, dyi, ivi, GI);
        slope(UJ, dxj, dyj, ivj, GJ);
        if (gwS > 0) {
          slope(UH, dxh, dyh, ivh, GH);
          slope(UK, dxk, dyk, ivk, GK);
        }
        gcx = ((B * ((dxc * ivc) >> 12)) >> 11) + ((BD * ((dxc * gMBB) >> 12)) >> 11);
        gcy = ((B * ((dyc * ivc) >> 12)) >> 11) + ((BD * ((dyc * gMBB) >> 12)) >> 11);
      }
      let gx, gy;
      if (line === 0) {
        gx = (qi * ((ai * GI[0]) >> 12)) >> 8;
        gy = (qi * ((ai * GI[1]) >> 12)) >> 8;
      } else if (line === 1) {
        gx = (qj * ((aj * GJ[0]) >> 12)) >> 8;
        gy = (qj * ((aj * GJ[1]) >> 12)) >> 8;
      } else {
        gx = (s0 * ((ai * GI[0]) >> 12) + s1 * ((aj * GJ[0]) >> 12) + s2 * ((ah * GH[0]) >> 12) + s3 * ((ak * GK[0]) >> 12)) >> 8;
        gy = (s0 * ((ai * GI[1]) >> 12) + s1 * ((aj * GJ[1]) >> 12) + s2 * ((ah * GH[1]) >> 12) + s3 * ((ak * GK[1]) >> 12)) >> 8;
      }
      gx -= gcx;
      gy -= gcy;
      gx = cl(gx, -2000, 2000);
      gy = cl(gy, -2000, 2000);
      const n2 = cl(gx * gx + gy * gy, 64, 8000000);
      const D2 = D * D;
      if (D2 >= 4 * n2) continue;
      const idx = Math.floor((D2 * 64) / n2);
      // its cross-section, young or mature, faded where the two fronts multiplied fall under a quarter
      let I = (PE[idx] * (256 - gmat) + PL[idx] * gmat) >> 8;
      I = (I * cl((fc * fs * 4) >> 8, 0, 256)) >> 8;
      I = (I * ((BSTR[b] * wb) >> 8)) >> 8;
      I = (I * wl) >> 8;
      acc = acc + I - ((acc * I) >> 8);
    }
  }
  return acc > 255 ? 255 : acc;
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const kin8 = st.kin >> 2;
  const wK = (st.kin * (1024 - st.kin)) >> 8;
  gwS = kin8 >= 128 ? 256 : kin8 * 2; // how dense the shared antigen's line is
  gwP = 256 - kin8; // and the private ones'
  // a private arc runs past a junction both ways (an X) at 0, as a longer spur in the middle, not at all past it
  gmg = (128 - kin8) * 2;
  greach = REACH + ((wK * 40) >> 10);
  const lr16 = ((st.ratio - 2048) * 19661) >> 20;
  // the lamp's bearing, from the upper left at the start: it goes round and sways
  const lamp = 640 + Math.floor(st.lt1 / LAMP1) + ((90 * isin(Math.floor(st.lt2 / LAMP2))) >> 14);
  const lcx = isin(lamp + 256), lcy = isin(lamp);
  // the gel, the wells and the lines are redone for a sixth of the rows a frame, all after a repunch
  const full = st.full, tick = st.fc;
  st.full = 0;
  st.fc = tick === 5 ? 0 : tick + 1;
  for (let b = 0; b < 4; b++) BW[b] = b ? cl((st.bandsQ - (b - 1) * 1024) >> 2, 0, 256) : 256;

  for (let p = 0; p < 2; p++) {
    const P = st.pl[p];
    const n = P.n;
    let ph = Math.floor(P.t / (P.T >> 12));
    ph = ph > 4096 ? 4096 : ph;
    // the diffusion's clock, which had run h0 when the plate was set down
    ph = P.h0 + (((4096 - P.h0) * ph) >> 12);
    const mat = ss8(cl(((ph - 150) * 256) / 1600 | 0, 0, 256));
    const rem = P.T - P.t;
    let fo = rem < FADE_US ? Math.floor(rem / 5860) : 256;
    fo = fo < 0 ? 0 : fo;
    if (P.t < FADE_US) fo = (fo * Math.floor(P.t / 5860)) >> 8; // and fade in over the first 1.5 s
    const bright = (mat * fo) >> 8;
    const creep = -((ph * 20) >> 12);
    const L2B = KB * (ph + PH0);
    // a sample's tint spreads a little way round its well, to 6.5 LED at most, so two never meet
    const L2H = cl(L2B >> 2, 3600, 10816);
    const MBH = Math.floor(268435456 / L2H);
    const MBB = Math.floor(268435456 / L2B);
    (gL2B = L2B), (gMBB = MBB), (gmat = mat);
    for (let b = 0; b < 4; b++) {
      for (let k = 0; k < n; k++)
        AL[k * 4 + b] = P.has[k * 4 + b] && BW[b] > 0 ? exp2q8(lr16 + creep + P.lean + P.off[k] + P.jit[k * 4 + b] + BOFF[b]) : 0;
    }
    // Each sample's share of the shared antigen: the knob, spread well by well in the middle. Each antigen
    // meets its own antibody, matched to the knob; at 1 the shared line pulls inward.
    const g = kin8 <= 128 ? 0 : ss8((kin8 - 128) * 2);
    const sS = 132 + (((SM - 132) * g) >> 8);
    for (let k = 0; k < n; k++) {
      const v = (KV[k] = cl(kin8 + ((P.so[k] * wK * 60) >> 17), 0, 256));
      const q = kin8 < 256 ? Math.floor(((256 - v) << 8) / (256 - kin8)) : 0;
      KQ[k] = q > 512 ? 512 : q;
      const s = kin8 > 0 ? Math.floor((v * sS) / kin8) : 0;
      KS[k] = s > 1024 ? 1024 : s;
    }
    const blendW = P.blend > 0 ? Math.floor(P.blend / 4688) : 0; // the old wells' weight, 0..256

    for (let ly = 0; ly < 64; ly++) {
      const y = p * 64 + ly;
      const py = ly * 16 + 8;
      const dyd = py - 512, dyc = py - P.cy; // from the dish's centre and from the centre well
      const fresh = full || (ly + tick) % 6 === 0;
      for (let x = 0; x < W; x++) {
        const px = x * 16 + 8;
        const dxd = px - 512, dxc = px - P.cx;
        const rd2 = dxd * dxd + dyd * dyd, rc2 = dxc * dxc + dyc * dyc;
        if (rd2 >= RIM2) {
          display.setPixel(x, y, 6, 6, 8);
          continue;
        }
        const o = y * 64 + x;
        // this frame's sixth of the rows: the gel, the wells and the lines, kept with the lamp's share
        if (fresh) {
          const ai = (rd2 >> 8) * 3;
          const gw = GW[rd2 >> 8];
          let cr = AG[ai] + (((P.gb + P.gh) * gw) >> 8), cg = AG[ai + 1] + ((P.gb * gw) >> 8), cb = AG[ai + 2] + (((P.gb - P.gh) * gw) >> 8);
          // the reagents spreading into the gel: the antiserum's pale haze, each sample's faint tint
          if (rc2 < L2B) {
            const f = FR[((rc2 >> 5) * MBB) >> 16];
            (cr += (HZ[0] * f) >> 8), (cg += (HZ[1] * f) >> 8), (cb += (HZ[2] * f) >> 8);
          }
          const sec = P.sect[ly * 64 + x];
          const i = sec & 15, j = sec >> 4;
          const dxi = px - P.wx[i], dyi = py - P.wy[i], ri2 = dxi * dxi + dyi * dyi;
          if (ri2 < L2H) {
            const f = FR[((ri2 >> 5) * MBH) >> 16];
            const ht = HT[P.tint[i]];
            (cr += (ht[0] * f) >> 8), (cg += (ht[1] * f) >> 8), (cb += (ht[2] * f) >> 8);
          }
          // the wells: only the nearest outer one and the centre one can reach a LED
          let hole = 0, rim = 0, tn = 0;
          if (ri2 < 8192) (hole = HOLE[ri2 >> 6]), (rim = RIMW[ri2 >> 6]), (tn = P.tint[i]);
          if (rc2 < 10700) {
            const wi = (rc2 * 49) >> 12;
            if (HOLE[wi] > hole) (hole = HOLE[wi]), (tn = 0);
            if (RIMW[wi] > rim) rim = RIMW[wi];
          }
          if (blendW > 0) {
            wellAt(P.on, P.owx, P.owy, P.otint, P.ocx, P.ocy, px, py, oshell);
            if (oshell[0] * blendW > hole * (256 - blendW)) tn = oshell[2];
            hole = (hole * (256 - blendW) + oshell[0] * blendW) >> 8;
            rim = (rim * (256 - blendW) + oshell[1] * blendW) >> 8;
          }
          if (rim > 0) (cr += ((122 - cr) * rim) >> 8), (cg += ((140 - cg) * rim) >> 8), (cb += ((142 - cb) * rim) >> 8);
          const tc = TINT[tn];
          if (hole > 0) (cr += ((tc[0] - cr) * hole) >> 8), (cg += ((tc[1] - cg) * hole) >> 8), (cb += ((tc[2] - cb) * hole) >> 8);
          // precipitin lines, where the antiserum has reached
          const acc = bright > 0 && hole < 200 && rc2 < L2B ? lines(P, px, py, dxc, dyc, rc2, i, j) : 0;
          const lw = ((256 - rim) * (256 - hole)) >> 8;
          st.base.set([cr, cg, cb, lw > 255 ? 255 : lw], o * 4);
          st.acc[o] = (acc * (256 - hole)) >> 8;
        }
        // every frame, the lamp: a sheen across the gel, a glint on the meniscus on its side and a shade opposite
        const sh = (dxd * lcx + dyd * lcy) >> 14;
        const gl = (MEN[rd2 >> 8] * sh) >> 9;
        const lg = ((((sh * 6) >> 8) + (gl > 0 ? (gl * 40) >> 8 : (gl * 20) >> 8)) * st.base[o * 4 + 3]) >> 8;
        let vr = st.base[o * 4] + lg, vg = st.base[o * 4 + 1] + lg, vb = st.base[o * 4 + 2] + lg;
        const acc = (st.acc[o] * bright) >> 8;
        if (acc > 0) (vr += ((IVORY[0] - vr) * acc) >> 8), (vg += ((IVORY[1] - vg) * acc) >> 8), (vb += ((IVORY[2] - vb) * acc) >> 8);
        display.setPixel(x, y, vr < 0 ? 0 : vr, vg < 0 ? 0 : vg, vb < 0 ? 0 : vb);
      }
    }
  }
}
