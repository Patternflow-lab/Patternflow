// ===== Patternflow pattern =====
// Title:   Substellar Sea
// Family:  substellar
// Idea:    A frozen world that always keeps one face to its red dwarf, seen from a probe coming in on the lit side: under the star the ice is melted into one dark sea that the ocean drags out into a long tongue to the east and two claws to the west, a tower of cloud boils up over the point where the star stands overhead, surges and fades and wanders off it, low cloud drifts in over the ice toward the sea and dies at the coast, floes break off the ice edge and drift away melting, and every so often the star flares and for a few seconds the peach globe goes white.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the eyeball planet that climate modellers drew for worlds tidally locked to M dwarfs, open water under the star and ice everywhere else (Pierrehumbert, 2011, from memory), the lobster shape a moving ocean gives that open water, carried east along the equator and pushed out in two lobes to the west (Hu and Yang, 2014, from memory), the thick convective cloud that sits over the substellar point (Yang, Cowan and Abbot, 2013, from memory), and the flares of Proxima Centauri; the planet is invented, a little larger than Earth with an eccentricity near 0.04, so the star swings 4.5 degrees east and west in the sky once an orbit and the cloud follows six seconds behind; the orbit is pressed into 83 seconds; the star is near 3900 K, so white ice comes out peach and open water, which drinks red light, is a dark navy; the colours of a flare are the star getting briefly hotter; original, pattern round 415
// Round:   415
// ===============================
// @matrix 64x128
// @knobs Thaw=-1..1, Phase=0..4, Current=-1..1, Convection=-1..1
//
// Knob 1: Thaw. How much heat the star gives. At -1 only a pool about 20 degrees across stays open under the star and the cloud tower hides most of it; at 0 the sea reaches about 45 degrees from the substellar point; at 1 it is open more than 60 degrees out and the ice is a rim round the night side.
// Knob 2: Phase. How far round from the star the probe looks. At 0 the star is straight behind it, the globe is full and the sea sits in the middle of the face; at 2 it is 35 degrees round, the sea sits left of centre and a thin edge of night shows on the right; at 4 it is 140 degrees round, the globe is a crescent and the thin air round it lights up into a ring.
// Knob 3: Current. How much heat the ocean carries. At -1 it carries none and the sea is a round eye under the star; at 0 the current drags it into a lobster, a tongue running east along the equator and two claws to the west; at 1 the tongue runs most of the way to the terminator and the open water north and south of the star freezes over.
// Knob 4: Convection. How hard the air boils over the sea, and how much of the water it lifts comes down as low cloud over the ice. At -1 the sky is clear, the whole dark sea shows and the star glints in it; at the middle a cluster of cloud cells boils up and streams out in arms; at 1 a broad anvil hides the sea, the cells spill out over the ice and the low cloud on the ice thickens.

const W = 64;
const H = 128;
const ONE = 16777216; // 1 in Q24
const MS = 64; // the side of the maps laid over the lit hemisphere
const NC = 96; // cloud cells
const NF = 16; // floes
const TICK = 40; // ms a step of the cells and the floes
const E = 160; // half the width of the ice edge, in Q12 of the warmth
// how far each slow layer wanders. A frame 20 s from another should differ in many of them at once
const LIB = 3277; // the libration, 4.5 degrees (in 1/262144 of a turn)
const CAM_A = 40; // the probe's phase, about 7 degrees either way
const CAM_B = 44; // north or south of the line to the star, about 8
const CAM_R = 44; // the roll, about 8
const CAM_Z = 24; // the globe's size, 4.7% either way
const CAM_X = 330; // its place across, about 2.2 LEDs either way, so the limb stays on the panel
const CAM_Y = 102; // and up and down, about 2
const ACT_LO = 1024; // the convection at its weakest, a quarter of the cells (Q12)
const ACT_SPAN = 6144; // and up to 1.75 times them
const OFF = 110; // how far the cloud cluster wanders off the substellar point, up to 0.2 of the radius

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/262144 of a turn, interpolated
function sinA(a8) {
  const i = (a8 >> 8) & 1023;
  const f = a8 & 255;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
function cosA(a8) {
  return sinA(a8 + 65536);
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// a bump of 4096 at 0 falling to 0 at u = 4096 (Q12): (1 - u^2)^2
function bump(u) {
  if (u >= 4096) return 0;
  if (u < 0) u = -u;
  const q = 4096 - ((u * u) >> 12);
  return (q * q) >> 12;
}

// the globe: its height z (Q12) over the picture plane by radius squared
const ZT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) ZT[i] = isqrt((2048 - i) * 8192 - 4096);

// the warmth the ocean carries, by dot products with fixed places on the planet (Q12 in, Q12 out, index (d + 4096) >> 4):
// the tongue's length along the equator, the tongue's width by latitude, and the two claws
// 544 entries, so a dot product a little past one (the sine is Bhaskara's) still reads the value at one
const FE = new Int32Array(544);
const FR = new Int32Array(544);
for (let i = 0; i < 544; i++) {
  const d = (i < 512 ? i : 512) * 16 - 4096;
  FE[i] = d > 2350 ? bump(Math.floor(((4096 - d) * 4096) / 1746)) : 0; // to 55 degrees from its middle
  FR[i] = d > 3547 ? bump(Math.floor(((4096 - d) * 4096) / 549)) : 0; // to 30 degrees from each claw's middle
}
const FC = new Int32Array(544);
for (let i = 0; i < 544; i++) FC[i] = i * 8 < 1534 ? bump(Math.floor((i * 8 * 4096) / 1534)) : 0; // to 22 degrees north and south

// e^-x for x in Q6
const EXPT = new Int32Array(1024);
(function () {
  let e = 32768;
  for (let i = 0; i < 1024; i++) {
    EXPT[i] = (e * 255) >> 15;
    e = (e * 32260) >> 15;
  }
})();

// the light by the cosine of the star's zenith angle (index (cos + 4096) >> 4): how much reaches the ground in each
// channel, out of 256, after the slant path through the air has taken more blue and green than red
const IR = new Int32Array(544);
const IG = new Int32Array(544);
const IB = new Int32Array(544);
// and the air itself lit, which reaches a little past the terminator
const SKY = new Int32Array(544);
(function () {
  for (let i = 0; i < 544; i++) {
    const m = (i < 512 ? i : 512) * 16 - 4096;
    // the cloud and the air carry light a little past the line, so the cosine is lifted by 0.06
    let u = Math.floor(((m + 246) * 4096) / 4342);
    u = u < 0 ? 0 : u > 4096 ? 4096 : u;
    const lam = isqrt(u * 4096); // a sqrt shoulder: ice and cloud stay bright far from the star
    const lit = (lam * 3 + u) >> 2;
    // the air the light crosses, in units of the vertical: 1/mu - 1, in Q6
    const mu = m > 120 ? m : 120;
    let air = Math.floor((4096 * 64) / mu) - 64;
    air = air > 1023 ? 1023 : air;
    const tr = EXPT[(air * 3) >> 6] + 1; // red loses little
    const tg = EXPT[(air * 22) >> 6] + 1;
    const tb = EXPT[(air * 58) >> 6] + 1;
    IR[i] = (lit * tr) >> 12;
    IG[i] = (lit * tg) >> 12;
    IB[i] = (lit * tb) >> 12;
    let s = Math.floor(((m + 900) * 256) / 2200);
    s = s < 0 ? 0 : s > 256 ? 256 : s;
    SKY[i] = (s * s) >> 8;
  }
})();

// how much a column of cloud of thickness tau (0 to 255) reflects, out of 256
const CRV = new Int32Array(256);
for (let i = 0; i < 256; i++) CRV[i] = Math.floor((i * 300) / (i + 46));

// the star's glint on open water by the cosine between the normal and the half vector (index (d + 4096) >> 4)
const GL = new Int32Array(544);
for (let i = 0; i < 544; i++) {
  const d = (i < 512 ? i : 512) * 16 - 4096;
  let g = 0;
  if (d > 4050) g = (bump(Math.floor(((4096 - d) * 4096) / 46)) * 360) >> 12; // the core, the star itself in the swell, 8.6 degrees out
  if (d > 3700) g += bump(Math.floor(((4096 - d) * 4096) / 396)) >> 7; // and the wider sheen of the swell, 25 degrees out
  GL[i] = g;
}

// the thin air seen edge on, inside the limb, by the globe's height z / 16
const AG = new Int32Array(257);
for (let i = 0; i <= 256; i++) AG[i] = i < 24 ? 120 : i < 64 ? Math.floor(((64 - i) * (64 - i) * 120) / 1600) : 0;
// the air over the ground, thicker along a slant path, by the globe's height z / 16
const VEIL = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const z = i < 8 ? 8 : i;
  let v = Math.floor(16384 / z) + 40;
  VEIL[i] = v > 200 ? 200 : v;
}
// the two together, as draw reads them
const VA = new Int32Array(257);
for (let i = 0; i <= 256; i++) VA[i] = VEIL[i] + AG[i];
// how much of the ice is snow by the streak texture, and how thin new ice is by how far the warmth falls short of
// melting (index s + 900)
const SNW = new Int32Array(256);
for (let i = 0; i < 256; i++) SNW[i] = i > 160 ? 256 : i < 80 ? 0 : Math.floor(((i - 80) * 256) / 80);
const THN = new Int32Array(901);
for (let i = 0; i <= 900; i++) THN[i] = Math.floor((i * 256) / 900);
// and outside it, by how far radius squared is past one (Q24 >> 15)
const HZ = new Int32Array(128);
for (let i = 0; i < 128; i++) HZ[i] = i < 72 ? Math.floor(((72 - i) * (72 - i) * 160) / 5184) : 0;

// profiles by distance squared over radius squared, in 64ths: a cloud cell, the anvil, a floe
const PROF = new Int32Array(65);
const DOMEP = new Int32Array(65);
const FLP = new Int32Array(65);
for (let k = 0; k <= 64; k++) {
  const u = 64 - k;
  PROF[k] = Math.floor((u * u * 256) / 4096);
  DOMEP[k] = k < 24 ? 256 : Math.floor(((64 - k) * (64 - k) * 256) / 1600);
  FLP[k] = k < 36 ? 256 : Math.floor(((64 - k) * 256) / 28);
}

// two maps of value noise over the lit hemisphere: the coast's wobble and the ice's snow and bare patches
const CN = new Uint8Array(MS * MS);
const IT = new Uint8Array(MS * MS);
function bakeNoise(out, seed, scales, weights) {
  for (let y = 0; y < MS; y++) {
    for (let x = 0; x < MS; x++) {
      let v = 0;
      for (let o = 0; o < scales.length; o++) {
        const s = scales[o];
        const gx = Math.floor(x / s);
        const gy = Math.floor(y / s);
        const fx = Math.floor(((x - gx * s) * 256) / s);
        const fy = Math.floor(((y - gy * s) * 256) / s);
        const sx = (fx * fx * (768 - 2 * fx)) >> 16;
        const sy = (fy * fy * (768 - 2 * fy)) >> 16;
        const h00 = hash(gx, gy, seed + o) & 255;
        const h10 = hash(gx + 1, gy, seed + o) & 255;
        const h01 = hash(gx, gy + 1, seed + o) & 255;
        const h11 = hash(gx + 1, gy + 1, seed + o) & 255;
        const a = h00 + (((h10 - h00) * sx) >> 8);
        const b = h01 + (((h11 - h01) * sx) >> 8);
        v += (a + (((b - a) * sy) >> 8)) * weights[o];
      }
      out[y * MS + x] = v >> 8;
    }
  }
}
bakeNoise(CN, 101, [16, 8, 4], [128, 80, 48]);

// the angle of a ratio q/512, in steps of a 4096 turn, from 0 to 512, found by walking the sine
const ATN = new Int32Array(513);
(function () {
  let j = 0;
  for (let q = 0; q <= 512; q++) {
    while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
    let k = j;
    if (j < 512) {
      const e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
      const e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
// the angle of (u, v) in steps of a 4096 turn, u and v Q12
function atan2q(v, u) {
  const ax = u < 0 ? -u : u;
  const ay = v < 0 ? -v : v;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATN[Math.floor((ay * 512) / ax)];
  else a = 1024 - ATN[Math.floor((ax * 512) / ay)];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}
// the snow on the ice, combed by the surface wind that blows in from the night side toward the sea and is
// turned by the spin as it goes: value noise in a frame that runs round the substellar point and out from it
(function () {
  for (let y = 0; y < MS; y++) {
    for (let x = 0; x < MS; x++) {
      const b = x * 128 + 64 - 4096;
      const c = 4096 - y * 128 - 64;
      const r = isqrt(b * b + c * c);
      const th = (atan2q(c, b) + ((r * 600) >> 12) + (c > 0 ? (r * 300) >> 12 : -((r * 300) >> 12))) & 4095;
      let v = 0;
      const per = [44, 88];
      const rs2 = [900, 420];
      const wt = [170, 86];
      for (let o = 0; o < 2; o++) {
        const ua = (th * per[o]) >> 4; // cells round, in 256ths
        const ur = Math.floor((r * 256) / rs2[o]);
        const ga = ua >> 8;
        const gr = ur >> 8;
        const fa = ua & 255;
        const fr = ur & 255;
        const sa = (fa * fa * (768 - 2 * fa)) >> 16;
        const sr2 = (fr * fr * (768 - 2 * fr)) >> 16;
        const n = per[o] * 256 >> 8;
        const h00 = hash(ga % n, gr, 211 + o) & 255;
        const h10 = hash((ga + 1) % n, gr, 211 + o) & 255;
        const h01 = hash(ga % n, gr + 1, 211 + o) & 255;
        const h11 = hash((ga + 1) % n, gr + 1, 211 + o) & 255;
        const a0 = h00 + (((h10 - h00) * sa) >> 8);
        const a1 = h01 + (((h11 - h01) * sa) >> 8);
        v += (a0 + (((a1 - a0) * sr2) >> 8)) * wt[o];
      }
      IT[y * MS + x] = v >> 8;
    }
  }
})();

// the low cloud over the ice: two textures of value in a frame round the substellar point, 8 and 16 steps round,
// turned a little with distance out, and each map texel's place in that frame
const PA = new Int32Array(MS * MS);
const PR = new Int32Array(MS * MS);
const CT1 = new Uint8Array(64 * 64);
const CT2 = new Uint8Array(64 * 64);
(function () {
  for (let y = 0; y < MS; y++) {
    for (let x = 0; x < MS; x++) {
      const b = x * 128 + 64 - 4096;
      const c = 4096 - y * 128 - 64;
      const r = isqrt(b * b + c * c);
      const tw = (r * 400) >> 12;
      PA[y * MS + x] = (atan2q(c, b) + (c > 0 ? tw : -tw)) & 4095;
      PR[y * MS + x] = r;
    }
  }
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 64; i++) {
      CT1[j * 64 + i] = hash(i & 7, j, 301) & 255;
      CT2[j * 64 + i] = hash(i & 15, j, 302) & 255;
    }
  }
})();
// each map texel's height toward the star, and 0 past the limb so the warmth carries on smoothly there
const WA = new Int32Array(MS * MS);
for (let y = 0; y < MS; y++) {
  for (let x = 0; x < MS; x++) {
    const b = x * 128 + 64 - 4096;
    const c = 4096 - y * 128 - 64;
    const r2 = b * b + c * c;
    WA[y * MS + x] = r2 < ONE ? isqrt(ONE - r2) : 0;
  }
}

// a texture at (u, v) in 256ths of a step, both ways round
function ctex(tex, u, v) {
  const iu = (u >> 8) & 63;
  const iv = (v >> 8) & 63;
  const fu = u & 255;
  const fv = v & 255;
  const iu1 = (iu + 1) & 63;
  const iv1 = (iv + 1) & 63;
  const t00 = tex[iv * 64 + iu];
  const t10 = tex[iv * 64 + iu1];
  const t01 = tex[iv1 * 64 + iu];
  const t11 = tex[iv1 * 64 + iu1];
  const a0 = t00 + (((t10 - t00) * fu) >> 8);
  const a1 = t01 + (((t11 - t01) * fu) >> 8);
  return a0 + (((a1 - a0) * fv) >> 8);
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    acc: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    // cloud cells: place and its fraction (Q16 of the map, -65536 to 65536), age and life in steps, radii (Q12), strength, rank
    cx: new Int32Array(NC), cy: new Int32Array(NC), cg: new Int32Array(NC), cl: new Int32Array(NC),
    cr0: new Int32Array(NC), cr1: new Int32Array(NC), ca: new Int32Array(NC), ck: new Int32Array(NC),
    // floes: place (Q16), size (Q12 of radius), age
    fx: new Int32Array(NF), fy: new Int32Array(NF), fs: new Int32Array(NF), fg: new Int32Array(NF),
    cmap: new Uint8Array(MS * MS),
    smap: new Uint8Array(MS * MS), // the low cloud, an eighth of it remade each frame
    wmap: new Int32Array(MS * MS), // the warmth at each texel, remade when Thaw or Current moves it
    wsig: new Int32Array(7).fill(-99999),
    sl: -1,
    fmap: new Uint8Array(MS * MS),
    // where the cloud is centred (Q12 of the map) and the warmth's knobs as the floes see them
    ccx: 0, ccy: 0, arm: 0,
    // the weather: how hard the convection runs and where the cluster has wandered, with their targets
    wNext: 0, wEp: 0, act: 4096, tAct: 4096, cox: 0, coy: 0, tcox: 0, tcoy: 0, sth: 230 << 8, tsth: 230 << 8,
    thr: 2949, m0: 4096, mK: 0, mR: 0,
    // the camera's wander
    nextEp: 0, ep: 0,
    da: 0, db: 0, dr: 0, dz: 0, dcx: 0, dcy: 0,
    tda: 0, tdb: 0, tdr: 0, tdz: 0, tdcx: 0, tdcy: 0,
    // flares
    fT: 0, fA: 0, nextFl: 0, mT: 0, mA: 0, nextMi: 0,
    // per frame, from update
    ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, qx: 0, qy: 0, qz: 0,
    lx: 0, ly: 0, lz: 0, hx: 0, hy: 0, hz: 0,
    kax: 3138, kbx: 2633, rax: 2963, rbx: -2075, rcz: 1923, csc: 256,
    r8: 224, ir: 4681, cx8: 256, cy8: 496,
    LR: new Int32Array(544), LG: new Int32Array(544), LB: new Int32Array(544),
    hzr: 0, hzg: 0, hzb: 0, fwd: 0, dens: 110,
    rgr: 0, rgg: 0, rgb: 0,
  };
}

// the warmth at a place on the lit hemisphere (b east, c north, Q12), as the floes feel it
function warmth(st, b, c) {
  const r2 = b * b + c * c;
  if (r2 >= ONE) return -4096;
  const a = isqrt(ONE - r2);
  const ix = (b + 4096) >> 7;
  const iy = (4096 - c) >> 7;
  const n = CN[(iy > 63 ? 63 : iy) * MS + (ix > 63 ? 63 : ix)];
  const dk = (a * st.kax + b * st.kbx) >> 12; // the tongue's middle, on the equator east of the star
  const dA = (a * st.rax + b * st.rbx) >> 12; // the claws, west of it
  const dC = (c * st.rcz) >> 12; // and north and south
  const ac = c < 0 ? -c : c;
  let t = (a * st.m0) >> 12;
  t += (((FC[ac >> 3] * FE[(dk + 4096) >> 4]) >> 12) * st.mK) >> 12;
  t += ((FR[(dA + dC + 4096) >> 4] + FR[(dA - dC + 4096) >> 4]) * st.mR) >> 12;
  t += (n - 128) * 3 >> 1;
  return t;
}

// a cloud cell comes up over the substellar point: most near the middle, half of them along three feeder bands
function spawnCell(st, i) {
  const h = rnd();
  const h2 = rnd();
  let ang = h & 1023;
  if (h2 & 1) ang = (st.arm + ((h2 >>> 1) % 3) * 341 + (((h >>> 10) & 63) - 32)) & 1023;
  let rr = ((h >>> 16) & 1023) + ((h2 >>> 20) & 1023) - 1024; // a triangle, most near the middle
  rr = ((rr < 0 ? -rr : rr) * 3) >> 2; // out to 0.19
  st.cx[i] = (st.ccx + ((rr * SIN[(ang + 256) & 1023]) >> 14)) << 4;
  st.cy[i] = (st.ccy + ((rr * SIN[ang]) >> 14)) << 4;
  st.cg[i] = 0;
  st.cl[i] = 120 + ((h2 >>> 3) % 180);
  st.cr0[i] = 100 + ((h2 >>> 9) & 63);
  st.cr1[i] = 260 + ((h2 >>> 16) % 260);
  st.ca[i] = 150 + ((h >>> 26) * 3);
  st.ck[i] = (h2 >>> 24) & 255;
}

// one step of a cell: out from the centre, turned by the planet's spin, carried east near the equator
function stepCell(st, i) {
  const x = st.cx[i] >> 4;
  const y = st.cy[i] >> 4;
  const dx = x - st.ccx;
  const dy = y - st.ccy;
  const d = isqrt(dx * dx + dy * dy) + 1;
  // the outflow is fastest a little way out and slows as the cells spread
  let vo = d < 500 ? 30 + Math.floor((d * 60) / 500) : 90 - Math.floor(((d - 500) * 40) / 2500);
  vo = vo < 30 ? 30 : vo;
  let vx = ((dx * vo) / d) | 0;
  let vy = ((dy * vo) / d) | 0;
  const tq = y; // the turn, to the right in the north, a radian at the pole
  const vx2 = vx + ((tq * vy) >> 12);
  const vy2 = vy - ((tq * vx) >> 12);
  const ay = y < 0 ? -y : y;
  vx = vx2 + ((FC[ay >> 3] * 64) >> 12); // the jet along the equator
  vy = vy2;
  st.cx[i] += vx;
  st.cy[i] += vy;
  st.cg[i]++;
  const nx = st.cx[i] >> 4;
  const ny = st.cy[i] >> 4;
  if (st.cg[i] >= st.cl[i] || nx * nx + ny * ny > 14000000) spawnCell(st, i);
}

// a floe breaks off the ice edge
function spawnFloe(st, i) {
  const h = rnd();
  const ang = (h & 1023);
  const cs = SIN[(ang + 256) & 1023] >> 2; // Q12
  const sn = SIN[ang] >> 2;
  // walk out from the middle of the sea to where it freezes
  let lo = 0;
  let hi = 4000;
  for (let k = 0; k < 8; k++) {
    const mid = (lo + hi) >> 1;
    if (warmth(st, (mid * cs) >> 12, (mid * sn) >> 12) > st.thr) lo = mid;
    else hi = mid;
  }
  const r = lo - 160;
  st.fx[i] = ((r * cs) >> 12) << 4;
  st.fy[i] = ((r * sn) >> 12) << 4;
  st.fs[i] = 260 + ((h >>> 10) % 200);
  st.fg[i] = 0;
}

// one step of a floe: the wind off the ice pushes it out over the open water, the current carries it east near the
// equator, and the warm water melts it
function stepFloe(st, i) {
  const x = st.fx[i] >> 4;
  const y = st.fy[i] >> 4;
  const ay = y < 0 ? -y : y;
  const band = FC[ay >> 3];
  const vx = ((band * 30) >> 12) - ((x * 40) >> 12) - ((y * 12) >> 12);
  const vy = -((y * 40) >> 12) + ((x * 12) >> 12);
  st.fx[i] += vx;
  st.fy[i] += vy;
  st.fg[i]++;
  const s = warmth(st, st.fx[i] >> 4, st.fy[i] >> 4) - st.thr;
  const melt = (st.fg[i] & 1) + (s > 0 ? s >> 9 : 0);
  st.fs[i] -= melt;
  if (st.fs[i] < 60 || st.fg[i] > 1500) spawnFloe(st, i);
}

function step(st) {
  for (let i = 0; i < NC; i++) stepCell(st, i);
  for (let i = 0; i < NF; i++) stepFloe(st, i);
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  // the cells and the floes as they stand when the probe arrives, under the opening knobs
  st.ccx = 0;
  st.thr = 2949;
  st.m0 = 3359;
  st.mK = 1032;
  st.mR = 737;
  st.kax = 3138; st.kbx = 2633;
  st.rax = 2963; st.rbx = -2075; st.rcz = 1923;
  for (let i = 0; i < NC; i++) {
    spawnCell(st, i);
    st.cg[i] = rnd() % st.cl[i];
  }
  for (let i = 0; i < NF; i++) {
    spawnFloe(st, i);
    st.fg[i] = rnd() % 300;
  }
  for (let k = 0; k < 250; k++) step(st);
  st.built = true;
}

function pickEpoch(st) {
  const h = hash(st.ep, 77, st.seed);
  st.tda = ((h & 255) - 128) * CAM_A;
  st.tdb = (((h >>> 8) & 255) - 128) * CAM_B;
  st.tdr = (((h >>> 16) & 255) - 128) * CAM_R;
  st.tdz = ((((h >>> 24) & 255) * CAM_Z) >> 8) - (CAM_Z >> 1);
  const h2 = hash(st.ep, 78, st.seed);
  st.tdcx = (((h2 & 255) - 128) * CAM_X) >> 8;
  st.tdcy = ((((h2 >>> 8) & 255) - 128) * CAM_Y) >> 8;
}

// the weather moves on its own clock: the convection surges and fades, the cluster wanders off the substellar point,
// and the low cloud spreads and thins
function pickWeather(st) {
  const h = hash(st.wEp, 81, st.seed);
  st.tAct = ACT_LO + (((h & 255) * ACT_SPAN) >> 8);
  st.tcox = (((h >>> 8) & 255) - 128) * OFF;
  st.tcoy = (((h >>> 16) & 255) - 128) * OFF;
  st.tsth = (170 + (((h >>> 24) * 120) >> 8)) << 8;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.nextEp = (t + 4000) >>> 0;
    pickEpoch(st);
    st.da = st.tda;
    st.db = st.tdb;
    st.dr = st.tdr;
    st.dz = st.tdz * 16;
    st.dcx = st.tdcx * 16;
    st.dcy = st.tdcy * 16;
    st.nextFl = (t + 20000 + (hash(1, 91, st.seed) % 40000)) >>> 0;
    st.nextMi = (t + 5000 + (hash(1, 92, st.seed) % 9000)) >>> 0;
    st.fT = (t - 60000) >>> 0;
    st.mT = (t - 60000) >>> 0;
    st.wNext = (t + 6000 + (hash(1, 82, st.seed) % 8000)) >>> 0;
    pickWeather(st);
    st.act = st.tAct;
    st.cox = st.tcox;
    st.coy = st.tcoy;
    st.sth = st.tsth;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    st.da += (((st.tda - st.da) * ms) / 4000) | 0;
    st.db += (((st.tdb - st.db) * ms) / 4000) | 0;
    st.dr += (((st.tdr - st.dr) * ms) / 4000) | 0;
    st.dz += (((st.tdz * 16 - st.dz) * ms) / 4000) | 0;
    st.dcx += (((st.tdcx * 16 - st.dcx) * ms) / 4000) | 0;
    st.dcy += (((st.tdcy * 16 - st.dcy) * ms) / 4000) | 0;
    st.act += (((st.tAct - st.act) * ms) / 5000) | 0;
    st.cox += (((st.tcox - st.cox) * ms) / 6000) | 0;
    st.coy += (((st.tcoy - st.coy) * ms) / 6000) | 0;
    st.sth += (((st.tsth - st.sth) * ms) / 6000) | 0;
  }
  if (((t - st.wNext) | 0) >= 0) {
    st.wEp++;
    pickWeather(st);
    st.wNext = (t + 9000 + (hash(st.wEp, 82, st.seed) % 11000)) >>> 0;
  }
  if (((t - st.nextEp) | 0) >= 0) {
    st.ep++;
    pickEpoch(st);
    st.nextEp = (t + 7000 + (hash(st.ep, 79, st.seed) % 7000)) >>> 0;
  }
  // the big flares, and the small ones between them
  if (((t - st.nextFl) | 0) >= 0) {
    const h = hash(st.ep, 93, st.seed + (t & 0xffff));
    st.fT = t;
    st.fA = 150 + (h & 106);
    st.nextFl = (t + 45000 + ((h >>> 8) % 85000)) >>> 0;
  }
  if (((t - st.nextMi) | 0) >= 0) {
    const h = hash(st.ep, 94, st.seed + (t & 0xffff));
    st.mT = t;
    st.mA = 30 + (h & 47);
    st.nextMi = (t + 8000 + ((h >>> 8) % 17000)) >>> 0;
  }

  // the warmth's knobs: Thaw sets the freezing line, Current how much of the warmth the ocean moves
  const k1q = st.k1s;
  st.thr = k1q > 0 ? 2949 - ((k1q * 1024) >> 12) : 2949 - ((k1q * 860) >> 12);
  const m = ((st.k3s + 4096) * 2458) >> 12; // 0 to 1.2 of 4096, 0.6 at the middle
  st.m0 = 4096 - ((m * 1229) >> 12); // the round part gives way as the ocean takes over
  st.mK = (m * 1720) >> 12;
  st.mR = (m * 1229) >> 12;
  // Convection: how many of the cells are in the sky, and the weather on top
  const k4q = st.k4s;
  const dn0 = k4q < 0 ? 110 + ((k4q * 140) >> 12) : 110 + ((k4q * 160) >> 12);
  st.dens = dn0 > 0 ? (dn0 * st.act) >> 12 : dn0;

  // the libration: the star swings 4.5 degrees east and west once in 83 s, with a slower 3 degree drift on top
  const pl = Math.imul(t, 51747) >>> 14;
  const pl2 = Math.imul(t, 13551) >>> 14;
  const psi = ((sinA(pl) * LIB) >> 14) + ((sinA(pl2) * 2185) >> 14);
  // the cloud follows six seconds behind
  const plc = Math.imul((t - 6000) >>> 0, 51747) >>> 14;
  const plc2 = Math.imul((t - 6000) >>> 0, 13551) >>> 14;
  const psic = ((sinA(plc) * LIB) >> 14) + ((sinA(plc2) * 2185) >> 14);
  st.ccx = (sinA(psic) >> 2) + (st.cox >> 4);
  st.ccy = st.coy >> 4;
  // the star in the planet's frame (Q14): a toward the mean substellar point, b east, c north
  const Lpa = cosA(psi);
  const Lpb = sinA(psi);

  // the feeder bands turn once in 211 s
  st.arm = Math.imul(t, 20355) >>> 22;
  // the steps of the cells and the floes
  st.acc += ms;
  while (st.acc >= TICK) {
    st.acc -= TICK;
    step(st);
  }

  // where the probe looks from: alpha round from the star toward the east, beta north of that, and a roll
  const k2q = st.k2s;
  const alpha = (((k2q * k2q) >> 10) * 6372 >> 10) + st.da;
  const beta = st.db;
  const roll = st.dr;
  const ca = cosA(alpha);
  const sa = sinA(alpha);
  const cb = cosA(beta);
  const sb = sinA(beta);
  // turn the camera that looks straight down at the substellar point by alpha about n = (0, -sin beta, cos beta)
  const ny = -sb;
  const nz = cb;
  const oc = 16384 - ca;
  // the rotation's columns, Q14
  const r00 = ca;
  const r10 = (sa * nz) >> 14;
  const r20 = (-sa * ny) >> 14;
  const r01 = (-sa * nz) >> 14;
  const r11 = ca + ((((oc * ny) >> 14) * ny) >> 14);
  const r21 = (((oc * ny) >> 14) * nz) >> 14;
  const r02 = (sa * ny) >> 14;
  const r12 = r21;
  const r22 = ca + ((((oc * nz) >> 14) * nz) >> 14);
  // the camera's right, up and toward-the-viewer in the planet's frame: R b, R c, R a, then the roll
  const crr = cosA(roll);
  const srr = sinA(roll);
  const X0a = r01, X0b = r11, X0c = r21;
  const Y0a = r02, Y0b = r12, Y0c = r22;
  const Za = r00, Zb = r10, Zc = r20;
  const Xa = (X0a * crr + Y0a * srr) >> 14;
  const Xb = (X0b * crr + Y0b * srr) >> 14;
  const Xc = (X0c * crr + Y0c * srr) >> 14;
  const Ya = (Y0a * crr - X0a * srr) >> 14;
  const Yb = (Y0b * crr - X0b * srr) >> 14;
  const Yc = (Y0c * crr - X0c * srr) >> 14;
  // the planet's axes as the camera sees them
  st.ax = Xa; st.ay = Ya; st.az = Za;
  st.bx = Xb; st.by = Yb; st.bz = Zb;
  st.qx = Xc; st.qy = Yc; st.qz = Zc;
  // the star as the camera sees it
  st.lx = (Lpa * Xa + Lpb * Xb) >> 14;
  st.ly = (Lpa * Ya + Lpb * Yb) >> 14;
  st.lz = (Lpa * Za + Lpb * Zb) >> 14;
  // the half way between the star and the camera, for the glint
  const hx = st.lx >> 1;
  const hy = st.ly >> 1;
  const hz = (st.lz + 16384) >> 1;
  const hn = isqrt(hx * hx + hy * hy + hz * hz) + 1;
  st.hx = ((hx * 16384) / hn) | 0;
  st.hy = ((hy * 16384) / hn) | 0;
  st.hz = ((hz * 16384) / hn) | 0;
  // the places the ocean's warmth is measured from, in the camera's frame through a and b
  // the tongue's middle goes from 30 to 50 degrees east, the claws from 30 to 40 degrees west
  const k3e = st.k3s;
  const lonK = 21845 + ((k3e * 7282) >> 12);
  st.kax = cosA(lonK) >> 2;
  st.kbx = sinA(lonK) >> 2;
  const lonR = 25486 + ((k3e * 3641) >> 12);
  st.rax = (cosA(lonR) * 3617) >> 16; // times cos 28 degrees
  st.rbx = -((sinA(lonR) * 3617) >> 16);
  st.rcz = 1923;

  // how near, and where the globe sits
  let r8 = 224; // 28 LEDs: with the wander at its widest the limb is still half a LED inside the panel
  r8 = (r8 * (4096 + st.dz)) >> 12;
  st.r8 = r8;
  st.ir = Math.floor(1048576 / r8);
  st.cx8 = 256 + ((st.dcx * 14) >> 11);
  st.cy8 = 496 + ((st.dcy * 40) >> 11);

  // the flare: up in 0.6 s, down over about 4 s
  let fl = 0;
  const fa = (t - st.fT) | 0;
  if (fa >= 0 && fa < 30000) {
    const up = fa < 600 ? Math.floor((fa * 256) / 600) : 256;
    const dn = fa < 600 ? 255 : EXPT[((fa - 600) * 64 / 4200 | 0) > 1023 ? 1023 : ((fa - 600) * 64 / 4200 | 0)];
    fl = (st.fA * ((up * dn) >> 8)) >> 8;
  }
  const ma = (t - st.mT) | 0;
  if (ma >= 0 && ma < 12000) {
    const up = ma < 300 ? Math.floor((ma * 256) / 300) : 256;
    const dn = ma < 300 ? 255 : EXPT[((ma - 300) * 64 / 1800 | 0) > 1023 ? 1023 : ((ma - 300) * 64 / 1800 | 0)];
    const f2 = (st.mA * ((up * dn) >> 8)) >> 8;
    if (f2 > fl) fl = f2;
  }
  // the star's light, Q8 per channel: near 3900 K, and white and brighter at the top of a flare
  const sr = 248 + ((fl * 16) >> 8);
  const sg = 196 + ((fl * 60) >> 8);
  const sbl = 146 + ((fl * 120) >> 8);
  const LR = st.LR;
  const LG = st.LG;
  const LB = st.LB;
  for (let i = 0; i < 544; i++) {
    LR[i] = (IR[i] * sr) >> 8;
    LG[i] = (IG[i] * sg) >> 8;
    LB[i] = (IB[i] * sbl) >> 8;
  }
  // the air scatters blue far more than red: its colour under this star
  st.hzr = (sr * 60) >> 8;
  st.hzg = (sg * 100) >> 8;
  st.hzb = (sbl * 230) >> 8;
  // light thrown forward through the limb as the probe goes round behind
  let fw = alpha - 40000;
  fw = fw < 0 ? 0 : fw > 62000 ? 256 : Math.floor((fw * 256) / 62000);
  st.fwd = fw;
  // and the ring that light makes through the limb from behind: the star's light reddened by the long path, with the
  // haze's forward scatter in it
  st.rgr = (sr * 140) >> 8;
  st.rgg = (sg * 90) >> 8;
  st.rgb = (sbl * 130) >> 8;

  // the warmth at each texel: the star's share, the tongue the current drags east, the two claws, and the coast's wobble
  {
    const sig = st.wsig;
    if (sig[0] !== st.m0 || sig[1] !== st.mK || sig[2] !== st.mR || sig[3] !== st.kax || sig[4] !== st.kbx || sig[5] !== st.rax || sig[6] !== st.rbx) {
      sig[0] = st.m0; sig[1] = st.mK; sig[2] = st.mR; sig[3] = st.kax; sig[4] = st.kbx; sig[5] = st.rax; sig[6] = st.rbx;
      const wmap = st.wmap;
      for (let y = 0; y < MS; y++) {
        const c = 4096 - y * 128 - 64;
        const ac = c < 0 ? -c : c;
        const dC = (c * st.rcz) >> 12;
        const fc = FC[ac >> 3];
        for (let x = 0; x < MS; x++) {
          const o = y * MS + x;
          const b = x * 128 + 64 - 4096;
          const a = WA[o];
          const dk = (a * st.kax + b * st.kbx) >> 12;
          const dA = (a * st.rax + b * st.rbx) >> 12;
          let tw = (a * st.m0) >> 12;
          tw += (((fc * FE[(dk + 4096) >> 4]) >> 12) * st.mK) >> 12;
          tw += ((FR[(dA + dC + 4096) >> 4] + FR[(dA - dC + 4096) >> 4]) * st.mR) >> 12;
          tw += ((CN[o] - 128) * 3) >> 1;
          wmap[o] = tw;
        }
      }
    }
  }
  // the low cloud over the ice, carried in toward the sea by the surface wind: the warmth says where the ice ends, the
  // cloud runs a little way out over the broken pack, where the cold air off the ice smokes over the water, and is gone
  // before the open sea; the two textures flow inward at 0.02 and 0.013 of the radius a second, slow enough that an
  // eighth of the map is remade each frame (all of it on the first)
  {
    const smap = st.smap;
    const wmap = st.wmap;
    const cut = st.thr + 120; // seven eighths of the way across the broken pack, thinning from the ice side
    const sth = st.sth >> 8; // how much of the textures is cloud, on the weather's clock
    const o1 = Math.imul(t, 21) >>> 10;
    const o2 = Math.imul(t, 13) >>> 10;
    const sfac = 256 + (st.k4s >> 4); // none in a clear sky, twice as much under the anvil
    const q0 = st.sl < 0 ? 0 : st.sl * 512;
    const q1 = st.sl < 0 ? MS * MS : q0 + 512;
    st.sl = st.sl < 0 ? 0 : (st.sl + 1) & 7;
    for (let o = q0; o < q1; o++) {
      smap[o] = 0;
      const r = PR[o];
      if (r >= 4096) continue;
      const e = cut - wmap[o];
      if (e <= 0) continue;
      const th = PA[o];
      const n1 = ctex(CT1, th >> 1, ((r * 24) >> 8) + o1);
      const n2 = ctex(CT2, th, ((r * 40) >> 8) + o2);
      let v = n1 + n2 - sth;
      if (v <= 0) continue;
      if (e < 300) v = ((v * e) / 300) | 0;
      v = (v * sfac) >> 8;
      smap[o] = v > 255 ? 255 : v;
    }
  }
  // the clouds and floes laid on their maps, the cloud over the low cloud
  const cmap = st.cmap;
  cmap.fill(0);
  const dens = st.dens;
  // the anvil: a broad thin sheet over the cells, as wide as the convection is strong
  const k4p = k4q > -1229 ? k4q + 1229 : 0;
  const drad = (k4p * 1700) >> 12;
  if (drad > 120) {
    const amp = 30 + ((k4p * 80) >> 12);
    stamp(cmap, st.ccx, st.ccy, drad, amp, DOMEP);
  }
  const csc = 192 + ((k4q + 4096) * 160 >> 13); // the cells swell with the convection, 0.75 to 1.375

  for (let i = 0; i < NC; i++) {
    let vis = (dens - st.ck[i]) * 8;
    if (vis <= 0) continue;
    vis = vis > 256 ? 256 : vis;
    const g = st.cg[i];
    const l = st.cl[i];
    const e1 = Math.floor((g * 1024) / l); // 0 to 1024
    let env = e1 < 128 ? e1 * 2 : Math.floor(((1024 - e1) * 256) / 896);
    env = env < 0 ? 0 : env;
    const a = (((st.ca[i] * env) >> 8) * vis) >> 8;
    if (a < 4) continue;
    const rad = ((st.cr0[i] + Math.floor(((st.cr1[i] - st.cr0[i]) * g) / l)) * csc) >> 8;
    stamp(cmap, st.cx[i] >> 4, st.cy[i] >> 4, rad, a, PROF);
  }
  const fmap = st.fmap;
  fmap.fill(0);
  for (let i = 0; i < NF; i++) stampMax(fmap, st.fx[i] >> 4, st.fy[i] >> 4, st.fs[i], FLP);
}

// add a soft disc to a map: centre (Q12, b east and c north), radius (Q12), strength, profile
function stamp(map, px, py, rad, amp, prof) {
  const inv = Math.floor(67108864 / ((rad * rad) >> 6)); // 64 << 20 over rad^2, with rad^2 in 64ths
  const x0 = Math.max(0, (px - rad + 4096 - 64) >> 7);
  const x1 = Math.min(MS - 1, (px + rad + 4096 + 64) >> 7);
  const y0 = Math.max(0, (4096 - py - rad - 64) >> 7);
  const y1 = Math.min(MS - 1, (4096 - py + rad + 64) >> 7);
  for (let y = y0; y <= y1; y++) {
    const dy = 4096 - y * 128 - 64 - py;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 128 + 64 - 4096 - px;
      const k = ((dx * dx + dy2) >> 6) * inv >> 20;
      if (k >= 64) continue;
      const o = y * MS + x;
      const v = map[o] + ((prof[k] * amp) >> 8);
      map[o] = v > 255 ? 255 : v;
    }
  }
}
function stampMax(map, px, py, rad, prof) {
  const inv = Math.floor(67108864 / ((rad * rad) >> 6));
  const x0 = Math.max(0, (px - rad + 4096 - 64) >> 7);
  const x1 = Math.min(MS - 1, (px + rad + 4096 + 64) >> 7);
  const y0 = Math.max(0, (4096 - py - rad - 64) >> 7);
  const y1 = Math.min(MS - 1, (4096 - py + rad + 64) >> 7);
  for (let y = y0; y <= y1; y++) {
    const dy = 4096 - y * 128 - 64 - py;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 128 + 64 - 4096 - px;
      const k = ((dx * dx + dy2) >> 6) * inv >> 20;
      if (k >= 64) continue;
      const o = y * MS + x;
      const v = prof[k] > 255 ? 255 : prof[k];
      if (v > map[o]) map[o] = v;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const ax = st.ax, ay = st.ay, az = st.az;
  const bx = st.bx, by = st.by, bz = st.bz;
  const qx = st.qx, qy = st.qy, qz = st.qz;
  const lx = st.lx, ly = st.ly, lz = st.lz;
  const hx = st.hx, hy = st.hy, hz = st.hz;
  const ir = st.ir;
  const cx8 = st.cx8;
  const cy8 = st.cy8;
  const thr = st.thr;
  const wmap = st.wmap;
  const LR = st.LR;
  const LG = st.LG;
  const LB = st.LB;
  const cmap = st.cmap;
  const fmap = st.fmap;
  const smap = st.smap;
  const hzr = st.hzr;
  const hzg = st.hzg;
  const hzb = st.hzb;
  const fwd = st.fwd;
  const rgr = st.rgr;
  const rgg = st.rgg;
  const rgb = st.rgb;
  for (let y = 0; y < H; y++) {
    const Yq = ((cy8 - (y * 8 + 4)) * ir) >> 8;
    const Y2 = Yq * Yq;
    if (Y2 >= ONE + 2400000) continue;
    for (let x = 0; x < W; x++) {
      const Xq = ((x * 8 + 4 - cx8) * ir) >> 8;
      const rho2 = Xq * Xq + Y2;
      if (rho2 >= ONE) {
        // the thin air past the limb, lit on the star's side and all round once the light comes from behind
        const hi = (rho2 - ONE) >> 15;
        if (hi >= 72) continue;
        // the air at this point of the limb is lit as the ground under it would be, and light thrown forward adds all round
        let cl = (Xq * lx + Yq * ly) >> 14;
        cl = cl < -4096 ? -4096 : cl > 4096 ? 4096 : cl;
        const v1 = (HZ[hi] * ((SKY[(cl + 4096) >> 4] * (256 + fwd)) >> 8)) >> 8;
        const v2 = (HZ[hi] * fwd * 2) >> 8;
        if (v1 + v2 <= 0) continue;
        const r = (hzr * v1 + rgr * v2) >> 8;
        const g = (hzg * v1 + rgg * v2) >> 8;
        const b = (hzb * v1 + rgb * v2) >> 8;
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
        continue;
      }
      const Z = ZT[rho2 >> 13];
      // the light on this place
      const ci = (Xq * lx + Yq * ly + Z * lz) >> 14;
      if (ci < -700) {
        // night: nothing to see, but the air seen edge on just inside the limb once the light comes from behind
        if (fwd > 0 && Z < 1024) {
          const v = (AG[Z >> 4] * fwd) >> 8;
          display.setPixel(x, y, (rgr * v) >> 8, (rgg * v) >> 8, (rgb * v) >> 8);
        }
        continue;
      }
      const li = (ci + 4096) >> 4;
      // where it is on the planet
      const a = (Xq * ax + Yq * ay + Z * az) >> 14;
      const b = (Xq * bx + Yq * by + Z * bz) >> 14;
      const c = (Xq * qx + Yq * qy + Z * qz) >> 14;
      // the maps over the lit hemisphere: cell and fraction (the far hemisphere reads them mirrored)
      let fx = b + 4096 - 64;
      let fy = 4096 - c - 64;
      fx = fx < 0 ? 0 : fx > 8063 ? 8063 : fx;
      fy = fy < 0 ? 0 : fy > 8063 ? 8063 : fy;
      const jx = fx >> 7;
      const jy = fy >> 7;
      const rx = fx & 127;
      const ry = fy & 127;
      const o = jy * MS + jx;
      const it = IT[o];
      let ice = 256;
      let thin = 0;
      if (a > 0) {
        // the warmth, from its map
        const w00 = wmap[o];
        const w10 = wmap[o + 1];
        const w0 = w00 + (((w10 - w00) * rx) >> 7);
        const w01 = wmap[o + MS];
        const w11 = wmap[o + MS + 1];
        const w1 = w01 + (((w11 - w01) * rx) >> 7);
        const s = w0 + (((w1 - w0) * ry) >> 7) - thr;
        if (s > E) ice = 0;
        else if (s > -E) {
          // the ice edge: broken pack, thicker toward the ice
          const u = Math.floor(((E - s) * 256) / (2 * E));
          const p = (u - 128) * 3 + (it - 128) * 2 + 128;
          ice = p < 0 ? 0 : p > 256 ? 256 : p;
        }
        const f = fmap[o];
        if (f > ice) ice = f;
        // new ice near the open water is thin and grey, thicker and snowed over further out
        if (s > -900) thin = s > 0 ? 256 : THN[s + 900];
      }
      // the ice: snow and bare ice in patches, greyer where it is thin
      let ir0 = 0;
      let ig0 = 0;
      let ib0 = 0;
      if (ice > 0) {
        const snow = (SNW[it] * (256 - thin)) >> 8;
        const lv = 188 + ((snow * 50) >> 8) - ((thin * 70) >> 8); // bare ice or snow, greyer where the ice is new
        ir0 = lv;
        ig0 = lv + ((thin * 6) >> 8);
        ib0 = lv + 4 + ((thin * 18) >> 8);
      }
      // the open water: nearly black under this star, with the star's glint
      let wr = 14;
      let wg = 24;
      let wb = 46;
      if (ice < 256) {
        const nh = (Xq * hx + Yq * hy + Z * hz) >> 14;
        const g = GL[(nh + 4096) >> 4];
        wr += g;
        wg += g;
        wb += g;
      }
      let sr = wr + (((ir0 - wr) * ice) >> 8);
      let sg = wg + (((ig0 - wg) * ice) >> 8);
      let sb = wb + (((ib0 - wb) * ice) >> 8);
      // the cloud
      if (a > 0) {
        const v00 = cmap[o];
        const v10 = cmap[o + 1];
        const v01 = cmap[o + MS];
        const v11 = cmap[o + MS + 1];
        const s0 = smap[o];
        if ((v00 | v10 | v01 | v11) !== 0) {
          // cells: shaded by their slope, the side toward the star brighter and the steep sides darker
          const v0 = v00 + (((v10 - v00) * rx) >> 7);
          const v1 = v01 + (((v11 - v01) * rx) >> 7);
          let tau = v0 + (((v1 - v0) * ry) >> 7) + s0;
          tau = tau > 255 ? 255 : tau;
          const cr = CRV[tau];
          const gx = v10 - v00 + ((((v11 - v01) - (v10 - v00)) * ry) >> 7);
          const gy = v01 - v00 + ((((v11 - v10) - (v01 - v00)) * rx) >> 7);
          let sh = 256 + ((gx * b - gy * c) >> 11) - ((gx * gx + gy * gy) >> 8);
          sh = sh < 64 ? 64 : sh > 320 ? 320 : sh;
          sr += ((((310 * sh) >> 8) - sr) * cr) >> 8;
          sg += ((((306 * sh) >> 8) - sg) * cr) >> 8;
          sb += ((((300 * sh) >> 8) - sb) * cr) >> 8;
        } else if (s0 !== 0) {
          // the low cloud alone is flat
          const cr = CRV[s0];
          sr += ((310 - sr) * cr) >> 8;
          sg += ((306 - sg) * cr) >> 8;
          sb += ((300 - sb) * cr) >> 8;
        }
      }
      let r = (sr * LR[li]) >> 8;
      let g = (sg * LG[li]) >> 8;
      let bl = (sb * LB[li]) >> 8;
      // the air between: a veil that thickens toward the limb and the thin air seen edge on
      const zi = Z >> 4;
      const h = (VA[zi] * SKY[li]) >> 8;
      r += (hzr * h) >> 8;
      g += (hzg * h) >> 8;
      bl += (hzb * h) >> 8;
      // past full, red spills into green and blue, so the brightest cloud goes toward white
      if (r > 232) {
        const ex = r - 232;
        r = 232 + (ex >> 2);
        g += (ex * 130) >> 8;
        bl += (ex * 200) >> 8;
        if (g > r) g = r;
        if (bl > g) bl = g;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
