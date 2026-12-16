// ===== Patternflow pattern =====
// Title:   Water Beads
// Family:  waterbead
// Idea:    Dry gel beads dropped into a white dish drink the water and swell a hundredfold, shoving their neighbours into a packed raft as they grow, and the more water a bead holds the paler its dye and the closer it comes to the water's own index, so a fresh seed is a hard bright jewel and an old bead is a pale lens that bends the dish beneath it; a hand lifts a few out now and then and drops new seeds in the gap, and a bead that swelled too far cracks into pieces.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 535; superabsorbent polyacrylate gel swelling in water (Flory-Rehner), drawn as a power diagram of pressed discs
// Round:   535
// ===============================
// @matrix 64x128
// @knobs Soak=-1..1, Beads=0..4, Clear=-1..1, Stir=-1..1
//
// Knob 1: Soak. How much water the gel can take up, so how far each bead swells. At -1 the beads stay small and lie apart on the white dish like scattered sweets; at the opening, 0, they swell until they touch and pack into a raft; at 1 they swell past the room the dish has and press each other flat into a foam of many-sided cells.
// Knob 2: Beads. How many beads are in the dish: ten at 0, eighteen, thirty at the opening, forty-four, fifty-six at 4. Turning it tips the dish out and fills it again at once.
// Knob 3: Clear. How far the gel's index stands from the water's. At -1 every bead is a deep-dyed glass marble with a dark rim, a bright glint and a hot coloured focus in its shadow; at the opening a swollen bead is a pale lens; at 1 the gel matches the water and the beads all but vanish, seen only by faint rims and the bend they put in the dish.
// Knob 4: Stir. A slow eddy that a spoon has left in the water. At -1 the water is still and the raft only shifts where beads swell or are lifted out; at the opening a faint eddy creeps it round; at 1 the eddy wheels the raft so the beads grind past each other.
//
// The dish. A white dish lit from the upper left, so every bead throws a shadow of its own colour to the lower right with a bright focus in it. Seen through a bead the dish is bent and tinted, and the lens is stronger the farther the gel's index is from the water's. A pressed pair shows the flat face between them as a seam.
//
// Time. A bead swells toward its size with a time constant of 22 s, its dye thinning as it grows. Every 7 to 13 s a hand lifts the beads round one spot out of the water and, a second later, drops dry seeds into the gap, one for each bead the dish is short; each seed sends a ripple out as it lands. Every 30 to 60 s a large old bead cracks along three lines and falls into three pieces. Turning Beads tips the dish out and fills it again, settled as it would be after a while.
//
// The device twin, water-beads.h, draws the same frames: everything below is integer arithmetic on tables built from integers at load, the clocks count microseconds, and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const MAXB = 160;
const SEED = 333; // a dry seed's radius, Q8 LED
const COUNTS = [10, 18, 30, 44, 56];
const LIFT_US = 900000, DROP_US = 1100000, SINK_US = 900000, CRACK_US = 1400000;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
// the height of a unit sphere from r^2 in Q8, Q8
const NZ = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  const z = isqrt((256 - i) * 256);
  NZ[i] = z > 255 ? 255 : z;
}
// by r^2 (Q8): the rim's Fresnel darkening, the lamp-side rim light, the shadow, soft at its edge, and its focus
const RIM = new Uint8Array(257), RIMH = new Uint8Array(257), SHP = new Uint8Array(257), CAP = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  const e = 255 - NZ[i]; // 0 at the middle, 255 at the edge
  const e2 = (e * e) >> 8, e4 = (e2 * e2) >> 8;
  RIM[i] = (e4 * 230) >> 8;
  const b = i < 196 ? 0 : i > 244 ? (256 - i) * 21 : ((i - 196) * 255) / 48 | 0;
  RIMH[i] = b > 255 ? 255 : b;
  SHP[i] = i < 128 ? 230 : ((256 - i) * 230) >> 7; // dark through the middle, fading out to the edge
  const c = i < 64 ? 255 - ((i * i) >> 4) : 0;
  CAP[i] = c < 0 ? 0 : c;
}
// the lamp's glint off a bead's top, by n.h (Q8): (n.h)^32
const GLT = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  let q = i;
  for (let k = 0; k < 6; k++) q = (q * q) >> 8;
  GLT[i] = q > 255 ? 255 : q;
}
// the dyes, as the light each one lets through (Q8)
const DYE = [
  [250, 70, 84], [255, 150, 52], [250, 226, 72], [110, 226, 92],
  [70, 214, 200], [84, 132, 255], [168, 96, 250], [255, 118, 192],
];
// the dish under the lamp, upper left, its walls shading the near edges and catching light on the far ones
const BASE = new Uint8Array(NPX * 3);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x - 12, dy = y - 20;
    let l = 118 + ((120 * 9000) / (9000 + dx * dx + dy * dy) | 0);
    if (x < 3) l = (l * (150 + x * 35)) >> 8;
    if (y < 3) l = (l * (150 + y * 35)) >> 8;
    if (x > W - 3) l += (x - (W - 3)) * 22;
    if (y > H - 3) l += (y - (H - 3)) * 22;
    l = l > 255 ? 255 : l;
    const i = (y * W + x) * 3;
    BASE[i] = (l * 236) >> 8;
    BASE[i + 1] = (l * 240) >> 8;
    BASE[i + 2] = (l * 248) >> 8;
  }

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function newState() {
  return {
    nt: 0, n: 0, R: 0,
    x: new Int32Array(MAXB), y: new Int32Array(MAXB), f: new Int32Array(MAXB), u: new Int32Array(MAXB),
    r: new Int32Array(MAXB), c: new Uint8Array(MAXB), st: new Uint8Array(MAXB), t: new Int32Array(MAXB),
    ph: new Int32Array(MAXB), fq: new Int32Array(MAXB), ca: new Int32Array(MAXB),
    ord: new Uint8Array(MAXB), ordN: -1,
    k1: 0, k3: 0, k4: 0,
    scoop: 0, sx: 0, sy: 0, srad: 0, drop: 0, crack: 0,
    oW: 0, oS1: 0x1d000000, oS2: 0x6a000000,
    B: new Uint8Array(NPX * 3),
    zb: new Int32Array(NPX), z2: new Int32Array(NPX), zi: new Uint8Array(NPX),
    BX: new Int32Array(MAXB), BY: new Int32Array(MAXB), BR: new Int32Array(MAXB), IV: new Int32Array(MAXB), AL: new Int32Array(MAXB),
    TR: new Int32Array(MAXB), TG: new Int32Array(MAXB), TB: new Int32Array(MAXB),
    // each bead's light through it in 16 rings of r^2: its dye, deeper where it is thicker, and its rim
    TL: new Uint8Array(MAXB * 48), FS: new Int32Array(48),
    // what follows Clear: a bead's shading by where on it an LED falls (64 x 64 cells across it), its shadow by r^2
    tm: -1, SPT: new Uint8Array(4096), SPW: new Uint16Array(4096),
    SHM: new Uint16Array(257), CAM: new Uint16Array(257),
  };
}

// a bead's full size: the knob sets how much of the dish the beads would cover
function baseRadius(s) {
  const k1 = s.k1;
  const phi = k1 >= 0 ? 205 + ((k1 * 60) >> 8) : 205 + ((k1 * 125) >> 8);
  const r2 = ((phi * 2097152) / (804 * s.nt)) | 0; // LED^2 in Q8
  return isqrt(r2 * 256);
}

function spawn(s, x, y, f) {
  if (s.n >= MAXB) return -1;
  const i = s.n++;
  s.x[i] = x; s.y[i] = y; s.f[i] = f;
  s.u[i] = 200 + rndi(112);
  s.r[i] = SEED + (((((s.R * s.u[i]) >> 8) - SEED) * (f >> 4)) >> 12);
  s.c[i] = rndi(8);
  s.st[i] = 1; s.t[i] = 0;
  s.ph[i] = rndi(1024);
  s.fq[i] = 40 + rndi(120);
  s.ca[i] = 0;
  return i;
}

function remove(s, i) {
  const j = --s.n;
  if (i !== j) {
    s.x[i] = s.x[j]; s.y[i] = s.y[j]; s.f[i] = s.f[j]; s.u[i] = s.u[j]; s.r[i] = s.r[j];
    s.c[i] = s.c[j]; s.st[i] = s.st[j]; s.t[i] = s.t[j]; s.ph[i] = s.ph[j]; s.fq[i] = s.fq[j]; s.ca[i] = s.ca[j];
  }
}

function sizes(s) {
  const R = s.R;
  for (let i = 0; i < s.n; i++) {
    if (s.st[i] === 2) continue;
    const rm = (R * s.u[i]) >> 8;
    s.r[i] = SEED + (((rm - SEED) * (s.f[i] >> 4)) >> 12);
  }
}

// pressed beads push each other apart; positions are Q12, the pushing is done in Q8. The beads are
// kept sorted by height so each one looks down only as far as a bead can reach, and a pair pushes in
// proportion to 1 - d^2/(r1+r2)^2, which wants no square root.
function relax(s) {
  const n = s.n, X = s.x, Y = s.y, r = s.r, st = s.st, ord = s.ord;
  if (s.ordN !== n) { for (let a = 0; a < n; a++) ord[a] = a; s.ordN = n; }
  for (let a = 1; a < n; a++) {
    const i = ord[a], yi = Y[i];
    let b = a - 1;
    while (b >= 0 && Y[ord[b]] > yi) { ord[b + 1] = ord[b]; b--; }
    ord[b + 1] = i;
  }
  let rmax = 0;
  for (let i = 0; i < n; i++) if (st[i] !== 2 && r[i] > rmax) rmax = r[i];
  for (let a = 0; a < n; a++) {
    const i = ord[a];
    if (st[i] === 2) continue;
    const ri = r[i], reach = ri + rmax;
    for (let b = a + 1; b < n; b++) {
      const j = ord[b];
      const dy = (Y[j] >> 4) - (Y[i] >> 4);
      if (dy >= reach) break;
      if (st[j] === 2) continue;
      const rr = ri + r[j];
      if (dy >= rr || -dy >= rr) continue;
      const dx = (X[j] >> 4) - (X[i] >> 4);
      if (dx >= rr || -dx >= rr) continue;
      const d2 = dx * dx + dy * dy, rr2 = rr * rr;
      if (d2 >= rr2) continue;
      let ex = dx, ey = dy, f = ((rr2 - d2) / (rr2 >> 8)) | 0;
      if (d2 < 64) { ex = ((i * 37 + j * 11) & 1) ? rr : -rr; ey = 0; f = 256; }
      const px = ((ex * f * 3) >> 12) << 4, py = ((ey * f * 3) >> 12) << 4;
      X[i] -= px; Y[i] -= py; X[j] += px; Y[j] += py;
    }
  }
  for (let i = 0; i < n; i++) {
    const ri = r[i] << 4;
    if (X[i] < ri) X[i] = ri;
    if (X[i] > (W << 12) - ri) X[i] = (W << 12) - ri;
    if (Y[i] < ri) Y[i] = ri;
    if (Y[i] > (H << 12) - ri) Y[i] = (H << 12) - ri;
  }
}

// the dish tipped out and filled again, as it looks once it has settled
function refill(s, nt) {
  s.nt = nt;
  s.n = 0;
  s.R = baseRadius(s);
  for (let k = 0; k < nt; k++) {
    const g = 256 - rndi(256);
    spawn(s, (2 + rndi(60)) << 12, (2 + rndi(124)) << 12, 65536 - (((g * g) >> 8) << 8));
  }
  s.R = baseRadius(s);
  sizes(s);
  for (let k = 0; k < 60; k++) relax(s);
  s.scoop = 2000000 + rndi(4000) * 1000;
  s.drop = 0;
  s.crack = 12000000 + rndi(30000) * 1000;
  for (let k = 0; k < 40; k++) step(s, 100000, false);
}

function step(s, us, events) {
  const n0 = s.n;
  s.oW = (s.oW + us) >>> 0;
  s.oS1 = (s.oS1 + Math.imul(us, 23)) >>> 0;
  s.oS2 = (s.oS2 + Math.imul(us, 14)) >>> 0;
  s.R = baseRadius(s);
  // swelling, and the beads' own timers
  const alpha = (us * 195) >> 16;
  for (let i = n0 - 1; i >= 0; i--) {
    const st = s.st[i];
    if (st === 1 || st === 3 || st === 4) s.f[i] += ((65536 - s.f[i]) * alpha) >> 16;
    if (st === 2) {
      s.t[i] += us;
      if (s.t[i] >= LIFT_US) remove(s, i);
    } else if (st === 3) {
      s.t[i] += us;
      if (s.t[i] >= SINK_US) { s.st[i] = 1; s.t[i] = 0; }
    } else if (st === 4) {
      s.t[i] += us;
      if (s.t[i] >= CRACK_US) splitBead(s, i);
    }
  }
  sizes(s);
  // a slow wander of each bead and the eddy the spoon left
  const kst = s.k4 + 256;
  const gam = (((((kst * kst) >> 10) * kst) >> 9) * 36000) >> 8;
  // the pull in toward the middle grows only past the opening, or loose beads would all heap up there
  const cin = ((s.k4 > 0 ? s.k4 : 0) * 40000) >> 8;
  const cx = (32 << 4) + ((sinq(s.oS1 >>> 22) * 224) >> 14);
  const cy = (64 << 4) + ((sinq(s.oS2 >>> 22) * 640) >> 14);
  const u4 = us >> 4;
  const wv = (1229 * u4) >> 16;
  const clk = s.oW >>> 12;
  for (let i = 0; i < s.n; i++) {
    if (s.st[i] === 2) continue;
    const a = (s.ph[i] + ((clk * s.fq[i]) >> 8)) & 1023;
    let vx = (cosq(a) * wv) >> 14, vy = (sinq(a) * wv) >> 14;
    if (gam) {
      const dx = (s.x[i] >> 8) - cx, dy = (s.y[i] >> 8) - cy;
      const den = dx * dx + dy * dy + 25600;
      // round the eddy, and in toward its middle the way tea leaves gather on a stirred cup's floor
      const tx = ((-dy * 65536 - dx * cin) / den) | 0, ty = ((dx * 65536 - dy * cin) / den) | 0;
      vx += (((tx * gam) >> 8) * u4) >> 16;
      vy += (((ty * gam) >> 8) * u4) >> 16;
    }
    s.x[i] += vx; s.y[i] += vy;
  }
  relax(s);
  relax(s);
  if (!events) return;
  // the hand: lift the beads round one spot, then drop seeds in the gap
  s.scoop -= us;
  if (s.scoop <= 0) {
    s.scoop = 7000000 + rndi(6000) * 1000;
    const sx = (10 + rndi(44)) << 12, sy = (12 + rndi(104)) << 12;
    const rad = (s.R * 2) << 4;
    // one seed for each full bead's worth of room the dish now has, so pieces of cracked beads count by size
    let area = 0;
    for (let i = 0; i < s.n; i++) {
      if (s.st[i] === 2) continue;
      const dx = (s.x[i] - sx) >> 8, dy = (s.y[i] - sy) >> 8, rr = rad >> 8;
      if (dx * dx + dy * dy < rr * rr && s.st[i] !== 4) { s.st[i] = 2; s.t[i] = 0; }
      else area += s.u[i] * s.u[i];
    }
    s.sx = sx; s.sy = sy; s.srad = rad;
    const want = ((s.nt << 16) - area + 65535) >> 16;
    s.drop = want > 0 ? (want > 8 ? 8 : want) : 0;
    s.dropT = DROP_US;
  }
  if (s.drop > 0) {
    s.dropT -= us;
    if (s.dropT <= 0) {
      const rr = (s.srad * 3) >> 2;
      for (let k = 0; k < s.drop; k++) {
        const a = rndi(1024), d = (rndi(256) * (rr >> 4)) >> 8;
        let x = s.sx + ((cosq(a) * d) >> 10), y = s.sy + ((sinq(a) * d) >> 10);
        x = x < (3 << 12) ? 3 << 12 : x > (61 << 12) ? 61 << 12 : x;
        y = y < (3 << 12) ? 3 << 12 : y > (125 << 12) ? 125 << 12 : y;
        const i = spawn(s, x, y, 0);
        if (i >= 0) { s.st[i] = 3; s.t[i] = rndi(300) * 1000; }
      }
      s.drop = 0;
    }
  }
  // a big old bead cracks
  s.crack -= us;
  if (s.crack <= 0) {
    s.crack = 30000000 + rndi(30000) * 1000;
    let best = -1, bs = 0;
    for (let i = 0; i < s.n; i++) {
      if (s.st[i] !== 1 || s.f[i] < 56000) continue;
      const sc = s.r[i] + rndi(400);
      if (sc > bs) { bs = sc; best = i; }
    }
    if (best >= 0 && s.r[best] > 900) { s.st[best] = 4; s.t[best] = 0; s.ca[best] = rndi(1024); }
  }
}

function splitBead(s, i) {
  const x = s.x[i], y = s.y[i], r = s.r[i], a0 = s.ca[i], u = (s.u[i] * 150) >> 8, f = s.f[i], c = s.c[i];
  s.st[i] = 1; s.t[i] = 0; s.u[i] = u;
  const off = (r * 108) >> 8;
  s.x[i] = x + ((cosq(a0 + 171) * off) >> 10);
  s.y[i] = y + ((sinq(a0 + 171) * off) >> 10);
  for (let k = 1; k < 3; k++) {
    const a = a0 + 171 + k * 341;
    const j = spawn(s, x + ((cosq(a) * off) >> 10), y + ((sinq(a) * off) >> 10), f);
    if (j >= 0) { s.u[j] = u; s.c[j] = c; }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v) => (v < -1 ? -256 : v > 1 ? 256 : Math.floor(v * 256));
  s.k1 = cl(kv[0]); s.k3 = cl(kv[2]); s.k4 = cl(kv[3]);
  let li = Math.floor(kv[1] + 0.5);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  if (COUNTS[li] !== s.nt) refill(s, COUNTS[li]);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(s, us, true);
}

function shadeTables(s, m, gm, dim, caus) {
  s.tm = m;
  for (let cv = 0; cv < 64; cv++)
    for (let cu = 0; cu < 64; cu++) {
      const u = (cu << 3) - 252, v = (cv << 3) - 252, c = (cv << 6) | cu;
      let q = (u * u + v * v) >> 8;
      q = q > 256 ? 256 : q;
      const nz = NZ[q];
      // which of the 16 rings
      s.SPT[c] = q > 255 ? 15 : q >> 4;
      // the lamp's light gathered on the far side of the rim, and the glint off the top
      const lit = (-(u * -150 + v * -200)) >> 8;
      let w = lit > 0 ? (((RIMH[q] * lit) >> 8) * m) >> 8 : 0;
      const hd = (u * -70 + v * -93 + nz * 228) >> 8;
      w += hd > 0 ? (GLT[hd > 256 ? 256 : hd] * gm) >> 8 : 0;
      s.SPW[c] = w;
    }
  for (let q = 0; q <= 256; q++) {
    s.SHM[q] = 256 - ((dim * SHP[q]) >> 8);
    s.CAM[q] = (CAP[q] * caus) >> 8;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.nt) update(0, null, params);
  const s = params.st;
  const n = s.n, B = s.B, zb = s.zb, z2 = s.z2, zi = s.zi, TL = s.TL;
  const BX = s.BX, BY = s.BY, BR = s.BR, IV = s.IV, AL = s.AL, TR = s.TR, TG = s.TG, TB = s.TB;
  const m = 150 - ((s.k3 * 130) >> 8) > 256 ? 256 : 150 - ((s.k3 * 130) >> 8); // how far the index stands off, Q8
  const cmax = 230 - ((s.k3 * 110) >> 8);
  const dim = 30 + ((m * 90) >> 8), caus = (m * 380) >> 8, lens = (m * 220) >> 8, gm = 60 + ((m * 196) >> 8);
  if (m !== s.tm) shadeTables(s, m, gm, dim, caus);
  const SPT = s.SPT, SPW = s.SPW, SHM = s.SHM, CAM = s.CAM;
  // per bead: where it is, how big, what light it lets through
  for (let i = 0; i < n; i++) {
    let r = s.r[i], al = 256;
    if (s.st[i] === 2) {
      const t = (s.t[i] >> 10) * 256 / (LIFT_US >> 10) | 0;
      r += (r * t) >> 10;
      al = 256 - t;
    }
    BX[i] = s.x[i] >> 4; BY[i] = s.y[i] >> 4; BR[i] = r; AL[i] = al;
    IV[i] = (1048576 / r) | 0;
    const conc = ((cmax * 1600) / (1600 + s.r[i])) | 0;
    const d = DYE[s.c[i]];
    TR[i] = 256 - (((256 - d[0]) * conc) >> 8);
    TG[i] = 256 - (((256 - d[1]) * conc) >> 8);
    TB[i] = 256 - (((256 - d[2]) * conc) >> 8);
    for (let l = 0; l < 16; l++) {
      // the dye deepens toward the middle, where the gel is thicker, and the rim darkens where the surface turns away
      const qm = (l << 4) + 8, th = 128 + (NZ[qm] >> 1), rd = 256 - ((RIM[qm] * m) >> 8), o = i * 48 + l * 3;
      const lr = ((256 - (((256 - TR[i]) * th) >> 8)) * rd) >> 8;
      const lg = ((256 - (((256 - TG[i]) * th) >> 8)) * rd) >> 8;
      const lb = ((256 - (((256 - TB[i]) * th) >> 8)) * rd) >> 8;
      TL[o] = lr > 255 ? 255 : lr; TL[o + 1] = lg > 255 ? 255 : lg; TL[o + 2] = lb > 255 ? 255 : lb;
    }
  }
  // the dish with every bead's coloured shadow and focus on it
  B.set(BASE);
  for (let i = 0; i < n; i++) {
    // the shadow starts under the bead and falls away from the lamp, four fifths of its width
    const al = AL[i], r = (BR[i] * 205) >> 8;
    const ox = BX[i] + ((BR[i] * 96) >> 8), oy = BY[i] + ((BR[i] * 128) >> 8);
    const x0 = Math.max(0, (ox - r) >> 8), x1 = Math.min(W - 1, (ox + r) >> 8);
    const y0 = Math.max(0, (oy - r) >> 8), y1 = Math.min(H - 1, (oy + r) >> 8);
    const iv = (1048576 / r) | 0;
    const sr = 256 - (((256 - TR[i]) * 3) >> 2), sg = 256 - (((256 - TG[i]) * 3) >> 2), sb = 256 - (((256 - TB[i]) * 3) >> 2);
    const dm = (dim * al) >> 8, ca = (caus * al) >> 8;
    const tr = TR[i], tg = TG[i], tb = TB[i], FS = s.FS;
    // the shadow's darkness in 16 rings of r^2, coloured by the dye
    for (let l = 0; l < 16; l++) {
      const qm = (l << 4) + 8, sh = al === 256 ? SHM[qm] : 256 - ((dm * SHP[qm]) >> 8);
      FS[l * 3] = (sh * sr) >> 8; FS[l * 3 + 1] = (sh * sg) >> 8; FS[l * 3 + 2] = (sh * sb) >> 8;
    }
    for (let y = y0; y <= y1; y++) {
      const v = ((((y << 8) + 128 - oy) * iv) >> 12);
      for (let x = x0; x <= x1; x++) {
        const u = ((((x << 8) + 128 - ox) * iv) >> 12);
        const q = (u * u + v * v) >> 8;
        if (q >= 256) continue;
        const k = (y * W + x) * 3;
        const f = (q >> 4) * 3;
        const r0 = (B[k] * FS[f]) >> 8, g0 = (B[k + 1] * FS[f + 1]) >> 8, b0 = (B[k + 2] * FS[f + 2]) >> 8;
        if (q < 64) {
          const cp = al === 256 ? CAM[q] : (CAP[q] * ca) >> 8;
          const r1 = r0 + ((cp * tr) >> 8), g1 = g0 + ((cp * tg) >> 8), b1 = b0 + ((cp * tb) >> 8);
          B[k] = r1 > 255 ? 255 : r1;
          B[k + 1] = g1 > 255 ? 255 : g1;
          B[k + 2] = b1 > 255 ? 255 : b1;
        } else {
          B[k] = r0; B[k + 1] = g0; B[k + 2] = b0;
        }
      }
    }
  }
  // the dimple the eddy pulls in the water's surface: a dark eye on the dish with a bright ring round it
  {
    const kst = s.k4 + 256, q4 = (kst * kst) >> 10;
    const amp = (q4 * 200) >> 8, rd = 48 + ((q4 * 144) >> 8), rd2 = rd * rd;
    const cx = (32 << 4) + ((sinq(s.oS1 >>> 22) * 224) >> 14);
    const cy = (64 << 4) + ((sinq(s.oS2 >>> 22) * 640) >> 14);
    const x0 = Math.max(0, (cx - rd) >> 4), x1 = Math.min(W - 1, (cx + rd) >> 4);
    const y0 = Math.max(0, (cy - rd) >> 4), y1 = Math.min(H - 1, (cy + rd) >> 4);
    if (amp > 0)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const dx = (x << 4) + 8 - cx, dy = (y << 4) + 8 - cy;
          const t = ((dx * dx + dy * dy) << 8) / rd2 | 0;
          if (t >= 256) continue;
          const kb = (y * W + x) * 3;
          if (t < 192) {
            const mul = 256 - ((amp * (192 - t)) / 192 | 0);
            B[kb] = (B[kb] * mul) >> 8; B[kb + 1] = (B[kb + 1] * mul) >> 8; B[kb + 2] = (B[kb + 2] * mul) >> 8;
          } else {
            const e = t - 224, a = (amp * (32 - (e < 0 ? -e : e))) >> 6;
            const r = B[kb] + a, g = B[kb + 1] + a, b = B[kb + 2] + a;
            B[kb] = r > 255 ? 255 : r; B[kb + 1] = g > 255 ? 255 : g; B[kb + 2] = b > 255 ? 255 : b;
          }
        }
  }
  // the ripple a seed sends out as it lands, on the water over the dish
  for (let i = 0; i < n; i++) {
    if (s.st[i] !== 3) continue;
    const t = (s.t[i] >> 10) * 256 / (SINK_US >> 10) | 0;
    const rr = 256 + t * 9, X = BX[i], Y = BY[i];
    const x0 = Math.max(0, (X - rr - 512) >> 8), x1 = Math.min(W - 1, (X + rr + 512) >> 8);
    const y0 = Math.max(0, (Y - rr - 512) >> 8), y1 = Math.min(H - 1, (Y + rr + 512) >> 8);
    const amp = ((256 - t) * 70) >> 8;
    const lo = rr > 400 ? (rr - 400) * (rr - 400) : 0, hi = (rr + 400) * (rr + 400);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 8) + 128 - X, dy = (y << 8) + 128 - Y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= lo || d2 >= hi) continue;
        let e = isqrt(d2) - rr;
        e = e < 0 ? -e : e;
        if (e >= 400) continue;
        const a = (amp * (400 - e)) / 400 | 0;
        const kb = (y * W + x) * 3;
        const r = B[kb] + a, g = B[kb + 1] + a, b = B[kb + 2] + a;
        B[kb] = r > 255 ? 255 : r; B[kb + 1] = g > 255 ? 255 : g; B[kb + 2] = b > 255 ? 255 : b;
      }
  }
  // which bead is on top at each LED: the deepest r^2 - d^2, and the runner-up for the seams
  zi.fill(255);
  for (let i = 0; i < n; i++) {
    const r = BR[i], X = BX[i], Y = BY[i], r2 = r * r;
    const x0 = Math.max(0, (X - r) >> 8), x1 = Math.min(W - 1, (X + r) >> 8);
    const y0 = Math.max(0, (Y - r) >> 8), y1 = Math.min(H - 1, (Y + r) >> 8);
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 8) + 128 - Y, ry = r2 - dy * dy;
      if (ry <= 0) continue;
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 8) + 128 - X;
        const p = ry - dx * dx;
        if (p <= 0) continue;
        const k = y * W + x;
        if (zi[k] === 255) { zb[k] = p; z2[k] = 0; zi[k] = i; }
        else if (p > zb[k]) { z2[k] = zb[k]; zb[k] = p; zi[k] = i; }
        else if (p > z2[k]) z2[k] = p;
      }
    }
  }
  // each LED: the dish, or the dish seen through the bead on top
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x, i = zi[k], kb = k * 3;
      if (i === 255) { display.setPixel(x, y, B[kb], B[kb + 1], B[kb + 2]); continue; }
      const dx = (x << 8) + 128 - BX[i], dy = (y << 8) + 128 - BY[i];
      const iv = IV[i];
      // inside the disc |dx| < r, so each of these is 0..63
      const c = (((((dy * iv) >> 12) + 256) >> 3 & 63) << 6) | ((((dx * iv) >> 12) + 256) >> 3 & 63);
      // the dish through the lens
      let sx = x - ((dx * lens) >> 16);
      let sy = y - ((dy * lens) >> 16);
      sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
      sy = sy < 0 ? 0 : sy > H - 1 ? H - 1 : sy;
      const ks = (sy * W + sx) * 3;
      const o = i * 48 + SPT[c] * 3;
      let r = (B[ks] * TL[o]) >> 8, g = (B[ks + 1] * TL[o + 1]) >> 8, b = (B[ks + 2] * TL[o + 2]) >> 8;
      // the flat face where two beads press
      const zz = z2[k];
      if (zz > 0) {
        const dl = (((zb[k] - zz) >> 8) * iv) >> 14;
        if (dl < 256) {
          const sm = 256 - (((256 - dl) * m) >> 9);
          r = (r * sm) >> 8; g = (g * sm) >> 8; b = (b * sm) >> 8;
        }
      }
      const w = SPW[c];
      r += w; g += w; b += (w * 240) >> 8;
      // a crack running through it
      if (s.st[i] === 4) {
        const ct = s.t[i] > CRACK_US ? CRACK_US : s.t[i];
        const len = ((BR[i] * (ct >> 10)) / (CRACK_US >> 10)) | 0;
        for (let cc = 0; cc < 3; cc++) {
          const a = s.ca[i] + 171 + cc * 341;
          const ex = cosq(a), ey = sinq(a);
          const along = (dx * ex + dy * ey) >> 14;
          if (along < 0 || along > len) continue;
          let perp = (dx * ey - dy * ex) >> 14;
          perp = perp < 0 ? -perp : perp;
          if (perp < 300) {
            const cw = ((300 - perp) * (90 + (m >> 1))) >> 8;
            r += cw; g += cw; b += cw;
          }
        }
      }
      const al = AL[i];
      if (al < 256) {
        r = B[kb] + (((r - B[kb]) * al) >> 8);
        g = B[kb + 1] + (((g - B[kb + 1]) * al) >> 8);
        b = B[kb + 2] + (((b - B[kb + 2]) * al) >> 8);
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
