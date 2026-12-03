// ===== Patternflow pattern =====
// Title:   Coccosphere
// Family:  coccolith
// Idea:    A coccolithophore floats in deep teal water as a ball of chalk plates, each a ring of radial teeth round a hole, laid on a Fibonacci lattice and drawn far to near so they overlap like roof tiles and shine with a sheen that follows the teeth, while ocean acid wears each plate down past a threshold of its own until it lets go and sinks and the bare cell shows.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: coccoliths and coccospheres, the chalk plates and the shell they make (Thomas Huxley named the plates in 1857 and George Wallich the sphere about 1860, years from memory); the Fibonacci lattice on a sphere (Alvaro Gonzalez, 2010, year from memory); the drawing, the painter's order of the tiles and the wear that is a function of the knob original, pattern round 335
// Round:   335
// ===============================
// @matrix 64x128
// @knobs Plates=-1..1, Teeth=0..4, Overlap=-1..1, Acid=0..1
//
// Knob 1: Plates. How many plates stand on the ball: 8 at -1, 28 at the opening 0, 40 at 1, about one plate a step of the knob below the opening and one every second step above. The lattice spacing sets the plate size, so the ball stays covered whatever the count: at the opening overlap a plate is 37 LED across at 8, 21 LED at 28 and 18 LED at 40.
// Knob 2: Teeth. How many radial teeth ring each plate, doubling every two turns of the knob: 6 at 0, 8 at 1, 12 at the opening 2, 17 at 3 and 24 at 4. Six teeth are fat petals with a dark slit between them; 24 are fine spokes about 2 LED wide at the rim.
// Knob 3: Overlap. How far a plate reaches over its neighbours, as the plate's radius over the spacing of the lattice: 0.37 at -1, plates that stand apart and leave the dark cell showing between them, 0.55 at the opening 0, and 0.78 at 1, a deep shell where each plate lies over its neighbours' teeth. At the opening count a plate is 14 LED across at -1, 21 at 0 and 29 at 1.
// Knob 4: Acid. Ocean acid from 0 to 1, opening at 0.06. Each plate has a threshold of its own, between 0.03 and 0.65, that a hash of its number sets, and the picture is a function of the knob alone. Past its threshold a plate loses tooth length, its slits widen, its hole grows and its ring breaks; 0.30 of the knob later it lets go and sinks. The first plate lets go at 0.33, a quarter of them are loose at 0.5, two in three at 0.75 and all at 1, where the ball is a bare cell, rose-peach in the light with a teal rim.
//
// The ball. The plates stand 27.5 LED from the middle, each a flat disc tangent to the ball, on a cell 26 LED in radius. A pixel of a plate is found by turning the screen back into the plate plane; its radius comes from a square-root table and its angle from an arctangent table. The angle times the tooth count gives the tooth, the distance to the tooth's axis gives the dark slit, and the same angle indexes the sheen the plate has for this light: the highlight runs along the teeth that stand across the half vector, and the nacre hue moves with it. A plate casts a dark halo on what lies under it. Plates are drawn from the far side to the near with the cell between them, so the shell reads as tiles, and a plate behind the ball shows only where the ball is not.
//
// The motion. The ball spins on an axis that wanders: the spin, the tilt of the axis and the way it precesses run on clocks of their own (126, 61, 98, 239 and 72 s), and the whole ball drifts a few LED on four more (29 to 53 s), so the picture does not come back. Half of the loose plates, the ones the hash marks, sink on a cycle of their own, 27 to 45 s, tumbling a little and fading as they go; the other half dissolve where they stood. Every loose plate leaves a dark ring of its seat on the cell. Twelve specks of marine snow drift down behind the ball.
//
// The device twin, coccosphere.h, draws the same frames: tables built at load, integer arithmetic in the pixel loops, clocks that count microseconds, and each boot's random draw (one 32-bit seed that sets the order plates give way) taken in the same order as this draws Math.random().

const W = 64;
const H = 128;
const RP16 = 440; // radius of the plate seats, 27.5 LED, in sixteenths of an LED
const RB16 = 416; // radius of the cell, 26 LED
const RB2Q = (RB16 * RB16) >> 6; // its square in quarter LED squared
const SPAN = 307; // how far the knob runs from a plate's first wear to its letting go, 0.30
const R1 = 410; // the inner ring ends here, 0.40 of the plate radius, in 1/1024
const MAXP = 40;
const LX = -7373, LY = -9011, LZ = 11469; // the lamp, up left and in front (Q14)
const HX = -4001, HY = -4890, HZ = 15116; // half way between lamp and viewer (Q14)

// ---- tables ------------------------------------------------------------
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// angle in 4096 steps a turn of atan(i / 1024), i up to 1024: 0..512
const ATAN = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) ATAN[i] = Math.round((Math.atan(i / 1024) * 4096) / (2 * Math.PI));
// square root of rho squared: index in 1/1024 of rho squared, value rho in 1/1024
const SQ = new Int32Array(1664);
for (let i = 0; i < 1664; i++) SQ[i] = Math.round(Math.sqrt(i / 1024) * 1024);
// 2^26 over d, rounded up: the ratio of two plane coordinates is a multiply and a shift, not a division
const RC = new Int32Array(1280);
for (let d = 1; d < 1280; d++) RC[d] = Math.floor((67108864 + d - 1) / d);
// the tooth count: 6 on a doubling every 20 steps of a tenth of a turn of the knob
const TTAB = new Int32Array(41);
for (let j = 0; j <= 40; j++) TTAB[j] = Math.round(6 * Math.pow(2, j / 20));
// neighbour spacing of a Fibonacci lattice of n points, as an angle in 1/1024 turns times 64
const DEL = new Int32Array(MAXP + 1);
for (let n = 8; n <= MAXP; n++) DEL[n] = Math.round(((3.809 / Math.sqrt(n)) * 1024 * 64) / (2 * Math.PI));
// the sheen's fall-off along a tooth: (1 - c^2) to the 16th, c being the part of the half vector that lies along the tooth
const SPECP = new Int32Array(129);
for (let i = 0; i <= 128; i++) SPECP[i] = Math.round(255 * Math.pow(i / 128, 16));
// how bright a plate is at each radius: hole edge, a bright tube for a ring, a groove, teeth growing to a lit tip
const BR = new Int32Array(300); // the rim of a plate reads past 255, where the table is 0
for (let i = 0; i < 256; i++) {
  const r = i / 256;
  let v;
  if (r < 0.4) {
    const t = Math.max(0, Math.min(1, (r - 0.12) / 0.28));
    v = 130 + 125 * Math.pow(Math.sin(Math.PI * t), 0.7);
  } else if (r < 0.45) v = 110 + 40 * ((r - 0.4) / 0.05);
  else v = 150 + 90 * ((r - 0.45) / 0.55) + (r > 0.93 ? 25 * ((r - 0.93) / 0.07) : 0);
  BR[i] = Math.round(v > 255 ? 255 : v);
}
// the dark slit between teeth: none in the ring, widening from there out to 0.75
const GAPR = new Int32Array(300);
for (let i = 0; i < 256; i++) {
  const t = Math.max(0, Math.min(1, (i / 256 - 0.4) / 0.35));
  GAPR[i] = Math.round(255 * t * t * (3 - 2 * t));
}
// the colour of the plates: 64 hues round a ring of pearl tints, 32 levels each, deep teal in the dark end
const PAL = new Uint8Array(64 * 32 * 3);
{
  const KEY = [[255, 244, 222], [255, 214, 208], [214, 184, 250], [168, 190, 255], [130, 236, 232], [200, 250, 220]];
  const DEEP = [6, 26, 38];
  for (let h = 0; h < 64; h++) {
    const f = h * 6, seg = f >> 6, t = f & 63;
    const A = KEY[seg], B = KEY[(seg + 1) % 6];
    for (let v = 0; v < 32; v++) {
      const tq = v * 8 + 4;
      for (let c = 0; c < 3; c++) {
        const hi = A[c] + (((B[c] - A[c]) * t) >> 6);
        const dk = ((hi * 30) >> 8) + ((DEEP[c] * 226) >> 8);
        let col = dk + (((hi - dk) * tq) >> 8);
        if (tq > 216) col += ((255 - col) * (tq - 216)) >> 7;
        PAL[((h << 5) + v) * 3 + c] = col;
      }
    }
  }
}
// how much of the cell's disc faces the viewer at each distance from the middle (quarter LED squared)
const BZ = new Int32Array(RB2Q + 1);
for (let i = 0; i <= RB2Q; i++) BZ[i] = Math.round(255 * Math.sqrt(1 - i / RB2Q));
// the cell's wet glint: (n . h) to the 24th, index 0..255
const SPB = new Int32Array(256);
for (let i = 0; i < 256; i++) SPB[i] = Math.round(255 * Math.pow(i / 255, 24));
// a plate's footprint left on the bare cell: a dark groove just inside the rim, 0..255 by radius in 1/256
const SEATP = new Int32Array(300);
for (let i = 0; i < 300; i++) {
  const r = i / 256;
  const g = Math.max(0, 1 - Math.abs(r - 0.93) / 0.16);
  const dot = Math.max(0, 1 - r / 0.12);
  SEATP[i] = Math.round(255 * Math.max(g * g * (3 - 2 * g), 0.8 * dot));
}
// the water, a colour for every row
const WROW = new Uint8Array(H * 3);
for (let y = 0; y < H; y++) {
  const g = (y * 256) / H;
  WROW[y * 3] = Math.round(6 - (4 * g) / 256);
  WROW[y * 3 + 1] = Math.round(34 - (24 * g) / 256);
  WROW[y * 3 + 2] = Math.round(44 - (28 * g) / 256);
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash32(x) {
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function isqrt(n) {
  let r = 0, bit = 1 << 30;
  while (bit > n) bit >>>= 2;
  while (bit) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >>> 1) + bit;
    } else r >>>= 1;
    bit >>>= 2;
  }
  return r;
}

// the clocks tick this many steps of a 2^32 turn a microsecond
const RSN = 24;
const RS = 34, RT1 = 70, RT2 = 44, RA = 18, RA2 = 60, RX1 = 116, RX2 = 81, RY1 = 100, RY2 = 148, RSH = 53;

function newState() {
  const seed = rnd32();
  const st = {
    seed, N: 0, T: 0, ovq: 0, aq: 0, r16: 0,
    oS: hash32(seed ^ 0x1001), oT1: hash32(seed ^ 0x1002), oT2: hash32(seed ^ 0x1003), oA: hash32(seed ^ 0x1004), oA2: hash32(seed ^ 0x1005),
    snow: hash32(seed ^ 0x100b), dX1: hash32(seed ^ 0x1006), dX2: hash32(seed ^ 0x1007), dY1: hash32(seed ^ 0x1008), dY2: hash32(seed ^ 0x1009), sh: hash32(seed ^ 0x100a),
    fp: new Uint32Array(MAXP), rate: new Int32Array(MAXP),
    hOn: new Int32Array(MAXP), hAng: new Int32Array(MAXP), hHue: new Int32Array(MAXP), hSway: new Int32Array(MAXP), hTum: new Int32Array(MAXP),
    P: new Int32Array(MAXP * 9),
    M: new Int32Array(9), Mk: new Int32Array(9),
    IT: new Int32Array(MAXP * 12), ITw: new Int32Array(MAXP), ITa: new Int32Array(MAXP), ITd: new Int32Array(MAXP), ITr: new Int32Array(MAXP), ITi: new Int32Array(MAXP),
    KEY: new Int32Array(MAXP), ORD: new Int32Array(MAXP), n: 0, SIT: new Int32Array(MAXP * 12), sn: 0,
    TIP: new Int32Array(32), SPEC: new Int32Array(65), HUE: new Int32Array(65), SLOPE: new Int32Array(65),
    fb: new Uint8Array(W * H * 3), cx: 512, cy: 880, expo: 72,
  };
  for (let i = 0; i < MAXP; i++) {
    const h = hash32(seed + Math.imul(i + 1, 0x9e3779b1));
    st.hOn[i] = h >>> 24;
    st.hAng[i] = (h >>> 8) & 1023;
    st.hHue[i] = (h >>> 2) & 63;
    st.hSway[i] = (h >>> 12) & 1023;
    st.hTum[i] = (h >>> 18) & 1023;
    st.rate[i] = 96 + ((h >>> 5) & 63);
    st.fp[i] = hash32(h ^ 0x5bd1e995);
  }
  return st;
}

// the lattice for n plates: seat and the two directions that lie in the plate (Q14)
function lattice(st, n) {
  st.N = n;
  const P = st.P;
  for (let i = 0; i < n; i++) {
    const z = (((n - 2 * i - 1) << 14) / n) | 0;
    const s = isqrt(268435456 - z * z);
    const idx = (((i * 25032) & 65535) >> 6) & 1023;
    const cs = SIN[(idx + 256) & 1023], sn = SIN[idx];
    const px = (s * cs) >> 14, py = (s * sn) >> 14;
    // east and north on the lattice, turned by this plate's own angle
    const t1x = -sn, t1y = cs, t1z = 0;
    const t2x = (-z * cs) >> 14, t2y = (-z * sn) >> 14, t2z = s;
    const a = st.hAng[i];
    const ca = SIN[(a + 256) & 1023], sa = SIN[a];
    const o = i * 9;
    P[o] = px; P[o + 1] = py; P[o + 2] = z;
    P[o + 3] = (t1x * ca + t2x * sa) >> 14; P[o + 4] = (t1y * ca + t2y * sa) >> 14; P[o + 5] = (t1z * ca + t2z * sa) >> 14;
    P[o + 6] = (-t1x * sa + t2x * ca) >> 14; P[o + 7] = (-t1y * sa + t2y * ca) >> 14; P[o + 8] = (-t1z * sa + t2z * ca) >> 14;
  }
}

// the ball's turn from five clocks: spin about its own axis, the axis tilted from the view and swung round
function orient(M, oA, oA2, oT1, oT2, oS) {
  const a = ((oA >>> 22) + ((SIN[oA2 >>> 22] * 40) >> 14)) & 1023;
  const b = (170 + ((SIN[oT1 >>> 22] * 80) >> 14) + ((SIN[oT2 >>> 22] * 40) >> 14)) & 1023;
  const c = oS >>> 22;
  const ca = SIN[(a + 256) & 1023], sa = SIN[a], cb = SIN[(b + 256) & 1023], sb = SIN[b], cc = SIN[(c + 256) & 1023], sc = SIN[c];
  const r10 = (cb * sc) >> 14, r11 = (cb * cc) >> 14, r12 = -sb;
  const r20 = (sb * sc) >> 14, r21 = (sb * cc) >> 14;
  M[0] = (ca * cc - sa * r10) >> 14; M[1] = (-ca * sc - sa * r11) >> 14; M[2] = (-sa * r12) >> 14;
  M[3] = (sa * cc + ca * r10) >> 14; M[4] = (-sa * sc + ca * r11) >> 14; M[5] = (ca * r12) >> 14;
  M[6] = r20; M[7] = r21; M[8] = cb;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const q1 = Math.floor((kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0]) * 1024 + 0.5);
  const q2 = Math.floor((kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1]) * 1024 + 0.5);
  const q3 = Math.floor((kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2]) * 1024 + 0.5);
  const q4 = Math.floor((kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3]) * 1024 + 0.5);
  const n = 28 + (((q1 < 0 ? 20 * q1 : 12 * q1) + 512) >> 10);
  if (n !== st.N) lattice(st, n);
  st.T = TTAB[(q2 * 10 + 512) >> 10];
  st.ovq = 560 + (q3 < 0 ? (q3 * 180) >> 10 : (q3 * 240) >> 10);
  st.aq = q4;
  let al = (DEL[n] * st.ovq) >> 16;
  if (al > 155) al = 155;
  st.r16 = (RP16 * SIN[al]) >> 14;

  const us = Math.round(dt * 1e6);
  st.oS = (st.oS + Math.imul(us, RS)) >>> 0;
  st.oT1 = (st.oT1 + Math.imul(us, RT1)) >>> 0;
  st.oT2 = (st.oT2 + Math.imul(us, RT2)) >>> 0;
  st.oA = (st.oA + Math.imul(us, RA)) >>> 0;
  st.oA2 = (st.oA2 + Math.imul(us, RA2)) >>> 0;
  st.dX1 = (st.dX1 + Math.imul(us, RX1)) >>> 0;
  st.dX2 = (st.dX2 + Math.imul(us, RX2)) >>> 0;
  st.dY1 = (st.dY1 + Math.imul(us, RY1)) >>> 0;
  st.dY2 = (st.dY2 + Math.imul(us, RY2)) >>> 0;
  st.sh = (st.sh + Math.imul(us, RSH)) >>> 0;
  st.snow = (st.snow + Math.imul(us, RSN)) >>> 0;
  for (let i = 0; i < MAXP; i++) st.fp[i] = (st.fp[i] + Math.imul(us, st.rate[i])) >>> 0;
}

// marine snow: soft specks of drifting chalk, each on a track of its own, near ones brighter, bigger and faster
function snowfall(st) {
  const fb = st.fb, s16 = st.snow >>> 16;
  for (let i = 0; i < 12; i++) {
    const h = hash32(st.seed + Math.imul(i + 201, 0x27d4eb2f));
    const kk = 1 + (i % 3), rr = 28 + kk * 10;
    const yq = ((((s16 * kk) & 65535) * 2304) >> 16) + ((h >>> 8) % 2304);
    const cy16 = (yq % 2304) - 128;
    const cx16 = (((h >>> 20) & 1023) * 1000 >> 10) + ((SIN[((s16 >> 5) * kk + (h & 1023)) & 1023] * 40) >> 14) - 0;
    const rad = rr;
    const x0 = Math.max(0, (cx16 - rad) >> 4), x1 = Math.min(W - 1, (cx16 + rad) >> 4);
    const y0 = Math.max(0, (cy16 - rad) >> 4), y1 = Math.min(H - 1, (cy16 + rad) >> 4);
    const pk = 22 + kk * 14;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 16 + 8 - cy16;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - cx16;
        const d2 = (dx * dx + dy * dy) >> 4;
        const m = (rad * rad) >> 4;
        if (d2 >= m) continue;
        const f = ((m - d2) * 256 / m) | 0;
        const a = (((f * f) >> 8) * pk) >> 8;
        const o = (y * W + x) * 3;
        fb[o] += (a * 150) >> 8; fb[o + 1] += (a * 230) >> 8; fb[o + 2] += (a * 220) >> 8;
      }
    }
  }
}

// water: a colour for every row, a halo round the ball and slow bands of light
function water(st) {
  const fb = st.fb, cx = st.cx, cy = st.cy, sh = st.sh >>> 22;
  for (let y = 0; y < H; y++) {
    const r0 = WROW[y * 3], g0 = WROW[y * 3 + 1], b0 = WROW[y * 3 + 2];
    const dy = y * 16 + 8 - cy;
    for (let x = 0; x < W; x++) {
      const dx = x * 16 + 8 - cx;
      const d2 = (dx * dx + dy * dy) >> 8; // LED squared
      let glow = 0;
      if (d2 < 1600) glow = ((1600 - d2) * (1600 - d2)) >> 14; // 0..156
      const band = (SIN[(((x * 11 + y * 5) & 1023) + sh) & 1023] + 16384) >> 11; // 0..16
      const o = (y * W + x) * 3;
      fb[o] = r0 + (glow >> 5);
      fb[o + 1] = g0 + (glow >> 2) + (band >> 1);
      fb[o + 2] = b0 + (glow >> 2) + (band >> 1);
    }
  }
}

// is this column of the row inside the plate's halo: the plane coordinates in range and not past the rim
function insideAt(dx, ub, vb, sux, svx, rmax2) {
  const u = (ub + dx * sux) >> 12, v = (vb + dx * svx) >> 12;
  if (u + 1536 >>> 0 > 3072 || v + 1536 >>> 0 > 3072) return false;
  return ((u * u + v * v) >> 10) <= rmax2;
}

function plate(st, k, far) {
  const fb = st.fb, IT = st.IT, o = k * 12;
  const cx16 = IT[o], cy16 = IT[o + 1];
  const Nx = IT[o + 2], Ny = IT[o + 3], Nz = IT[o + 4];
  const E1x = IT[o + 5], E1y = IT[o + 6], E1z = IT[o + 7], E2x = IT[o + 8], E2y = IT[o + 9], E2z = IT[o + 10];
  const wear = st.ITw[k], alpha = st.ITa[k], dim = st.ITd[k], r16 = st.ITr[k], pid = st.ITi[k];
  const T = st.T;
  const nzAbs = Nz < 0 ? -Nz : Nz;
  if (nzAbs < 900 || alpha === 0) return;

  const den = Nz * r16;
  const Cux = Math.trunc((E2y * 4194304) / den), Cuy = Math.trunc((-E2x * 4194304) / den);
  const Cvx = Math.trunc((-E1y * 4194304) / den), Cvy = Math.trunc((E1x * 4194304) / den);

  // bounding box of the ellipse and its halo
  const hx = isqrt(E1x * E1x + E2x * E2x), hy = isqrt(E1y * E1y + E2y * E2y);
  const exx = ((((r16 * hx) >> 14) * 330) >> 8) + 16, eyy = ((((r16 * hy) >> 14) * 330) >> 8) + 16;
  let x0 = (cx16 - exx) >> 4, x1 = (cx16 + exx) >> 4, y0 = (cy16 - eyy) >> 4, y1 = (cy16 + eyy) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 > x1 || y0 > y1) return;

  // softness of the edges in 1/1024 of the radius: about a LED, more where the plate lies edge on
  let m = nzAbs >> 6;
  if (m < 77) m = 77;
  const fac = 256 + (65536 / m | 0);
  let softR = ((1024 * 18 * fac) / (r16 * 512)) | 0;
  if (softR > 300) softR = 300;
  const rimK = (255 * 256) / softR | 0;
  const RIMLIM = 1024 + (softR >> 1), SHLIM = RIMLIM + 128;
  const RMAX2 = (SHLIM * SHLIM) >> 10;
  const shK = (255 * 256) / 128 | 0;

  // the teeth
  const HPc = (((r16 * 3217) >> 6) / T) | 0;
  const periodQ8 = (((r16 * 6434) >> 6) / T) | 0;
  let gh0 = (periodQ8 * 56) >> 8;
  if (gh0 > 180) gh0 = 180;
  const GH = (gh0 * (256 + wear * 2)) >> 8;
  const KT = (255 * 256 * 256) / (100 * fac) | 0; // 0.8 LED of softness in the tooth
  const H0 = 140 + ((wear * 150) >> 8);
  const TIP = st.TIP;
  let ringMask = -1;
  if (wear === 0) for (let j = 0; j < T; j++) TIP[j] = 1024;
  else {
    ringMask = 0;
    for (let j = 0; j < T; j++) {
      const hh = hash32(st.seed + Math.imul(pid * 64 + j + 1, 0x85ebca6b));
      const hk = hh >>> 24, hr = (hh >>> 16) & 255;
      let loss = (wear - ((hk * 180) >> 8)) * 2;
      loss = loss < 0 ? 0 : loss > 256 ? 256 : loss;
      TIP[j] = 1024 - (((1024 - R1) * loss) >> 8);
      if (wear < 90 + ((hr * 160) >> 8)) ringMask |= 1 << j;
    }
  }

  // light on the plate as a whole
  let diff = (Nz * LZ + Nx * LX + Ny * LY) >> 14;
  if (nzAbs !== Nz) diff = -diff;
  diff = diff < 0 ? 0 : diff >> 6;
  const fr = 255 - (nzAbs >> 6), fr2 = (fr * fr) >> 8;
  const Bp = 40 + ((diff * 190) >> 8) + ((fr2 * 40) >> 8);
  const hb = (st.hHue[pid] - 10 + (fr >> 3)) & 63;
  const shGate = (alpha * 200) >> 8;
  // what the sheen does round this plate, in 64 steps of the angle, the gate and the plate's hue folded in
  const A1 = (E1x * HX + E1y * HY + E1z * HZ) >> 14, A2 = (E2x * HX + E2y * HY + E2z * HZ) >> 14;
  const S1 = (E1x * LX + E1y * LY + E1z * LZ) >> 14, S2 = (E2x * LX + E2y * LY + E2z * LZ) >> 14;
  const SPEC = st.SPEC, HUE = st.HUE, SLOPE = st.SLOPE;
  for (let j = 0; j < 64; j++) {
    const idx = j << 4, cs = SIN[(idx + 256) & 1023], sn = SIN[idx];
    const c = (A1 * cs + A2 * sn) >> 14;
    const s2 = 16384 - ((c * c) >> 14);
    SPEC[j] = (SPECP[s2 >> 7] * shGate) >> 8;
    SLOPE[j] = (-S1 * sn + S2 * cs) >> 14;
    HUE[j] = hb + (c >> 9);
  }
  SPEC[64] = SPEC[0]; SLOPE[64] = SLOPE[0]; HUE[64] = HUE[0];
  const SUX = Cux << 4, SVX = Cvx << 4;
  // The columns of a row that lie inside the halo are found from the row above, whose edges move a pixel or two.
  let hl = x0, hr = x0, seen = false;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - cy16;
    const ub = (x0 * 16 + 8 - cx16) * Cux + dy * Cuy;
    const vb = (x0 * 16 + 8 - cx16) * Cvx + dy * Cvy;
    const ins = (X) => insideAt(X - x0, ub, vb, SUX, SVX, RMAX2);
    let xl;
    if (!seen) {
      xl = x0;
      while (xl <= x1 && !ins(xl)) xl++;
    } else if (ins(hl)) {
      xl = hl;
      while (xl > x0 && ins(xl - 1)) xl--;
    } else {
      xl = hl + 1;
      while (xl <= x1 && !ins(xl)) xl++;
      if (xl > x1) {
        xl = hl - 1;
        while (xl >= x0 && !ins(xl)) xl--;
        if (xl >= x0) {
          while (xl > x0 && ins(xl - 1)) xl--;
        } else {
          xl = x1 + 1;
        }
      }
    }
    if (xl > x1) {
      if (seen) break;
      continue;
    }
    seen = true;
    let xr = hr < xl ? xl : (hr > x1 ? x1 : hr);
    if (ins(xr)) {
      while (xr < x1 && ins(xr + 1)) xr++;
    } else {
      while (xr > xl && !ins(xr)) xr--;
    }
    hl = xl;
    hr = xr;
    let ua = ub + (xl - x0) * SUX;
    let va = vb + (xl - x0) * SVX;
    for (let x = xl; x <= xr; x++, ua += SUX, va += SVX) {
      const u = ua >> 12, v = va >> 12;
      const r2 = (u * u + v * v) >> 10;
      if (r2 > RMAX2) continue;
      const rho = SQ[r2];
      const p = (y * W + x) * 3;
      if (far) {
        const sx = x * 16 + 8 - st.cx, sy = y * 16 + 8 - st.cy;
        if (((sx * sx + sy * sy) >> 6) < RB2Q - 40) continue;
      }
      if (rho >= RIMLIM) {
        if (rho < SHLIM) {
          const sd = (((SHLIM - rho) * shK) >> 8) * shGate >> 8;
          const kk = 255 - ((sd * 140) >> 8);
          fb[p] = (fb[p] * kk) >> 8; fb[p + 1] = (fb[p + 1] * kk) >> 8; fb[p + 2] = (fb[p + 2] * kk) >> 8;
        }
        continue;
      }
      // angle round the plate in 4096 steps a turn
      const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
      const swp = au < av;
      const nu = swp ? au : av, de = swp ? av : au;
      const a0 = de ? ATAN[(nu * RC[de]) >> 16] : 0;
      const a = swp ? 1024 - a0 : a0;
      const sg = (u ^ v) >> 31;
      const th = (u < 0 ? 2048 : (v < 0 ? 4096 : 0)) + ((a ^ sg) - sg);
      const tt = th * T;
      const tc = tt & 4095;
      let jt = (tt + 2048) >> 12;
      if (jt >= T) jt -= T;
      const dist = tc < 2048 ? tc : 4096 - tc;
      const tip = TIP[jt];

      // coverage of the edge or of the worn tip
      let cE = 128 + (((tip - rho) * rimK) >> 8);
      cE = cE < 0 ? 0 : cE > 255 ? 255 : cE;
      // coverage of the tooth
      let cT;
      if (rho < R1) cT = ((ringMask >> jt) & 1) ? 255 : 0;
      else {
        const hp = (rho * HPc) >> 10;
        const gh = (GAPR[rho >> 2] * GH) >> 8;
        const e = ((hp * (2048 - dist)) >> 11) - gh;
        cT = 128 + ((e * KT) >> 8);
        cT = cT < 0 ? 0 : cT > 255 ? 255 : cT;
      }
      // the hole
      if (rho < H0 + 40) {
        let cH = 128 + (((rho - H0) * rimK) >> 8);
        cH = cH < 0 ? 0 : cH > 255 ? 255 : cH;
        cT = (cT * cH) >> 8;
      }
      const c = (cT * cE) >> 8;
      // the dark slit darkens what lies under
      const dk = ((((255 - cT) * cE) >> 8) * ((alpha * 160) >> 8)) >> 8;
      const kk = 256 - dk;
      let r = ((fb[p] * kk) >> 8) + ((dk * 3) >> 8);
      let g = ((fb[p + 1] * kk) >> 8) + ((dk * 14) >> 8);
      let b = ((fb[p + 2] * kk) >> 8) + ((dk * 20) >> 8);
      // the plate's own colour over it: relief by radius and by the distance to the tooth's axis, light from the side,
      // the sheen for this angle, and a pearl hue that moves with the sheen
      const jb = th >> 6;
      const rad = BR[rho >> 2];
      const ridge = 255 - ((dist * dist) >> 14);
      let V = ((((Bp * rad) >> 8) * (110 + ((ridge * 145) >> 8))) >> 8);
      const side = tc < 2048 ? 1 : -1;
      V += side * ((SLOPE[jb] * dist) >> 19);
      V += (u * S1 + v * S2) >> 18;
      V += SPEC[jb];
      V = (V * dim) >> 8;
      V = V < 0 ? 0 : V > 255 ? 255 : V;
      const hq = (HUE[jb] + (ridge >> 6)) & 63;
      const q = ((hq << 5) + (V >> 3)) * 3;
      const ca = (c * alpha) >> 8;
      fb[p] = r + (((PAL[q] - r) * ca) >> 8);
      fb[p + 1] = g + (((PAL[q + 1] - g) * ca) >> 8);
      fb[p + 2] = b + (((PAL[q + 2] - b) * ca) >> 8);
    }
  }
}

function body(st) {
  const fb = st.fb, cx = st.cx, cy = st.cy;
  const x0 = Math.max(0, (cx - RB16 - 16) >> 4), x1 = Math.min(W - 1, (cx + RB16 + 16) >> 4);
  const y0 = Math.max(0, (cy - RB16 - 16) >> 4), y1 = Math.min(H - 1, (cy + RB16 + 16) >> 4);
  const expo = st.expo;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - cx;
      const d2 = (dx * dx + dy * dy) >> 6;
      if (d2 >= RB2Q) continue;
      const nzb = BZ[d2];
      const nx = (dx * 315) >> 3, ny = (dy * 315) >> 3, nz = nzb << 6;
      let diff = (nx * LX + ny * LY + nz * LZ) >> 14;
      diff = diff < 0 ? 0 : diff >> 6;
      let hd = (nx * HX + ny * HY + nz * HZ) >> 14;
      hd = hd < 0 ? 0 : hd >> 6;
      const fres = 255 - nzb, fres2 = (fres * fres) >> 8;
      const V = (expo * (40 + ((diff * 180) >> 8))) >> 8;
      const sp = (SPB[hd > 255 ? 255 : hd] * expo) >> 8;
      const cov = Math.min(255, ((RB2Q - d2) * 5) >> 2);
      const o = (y * W + x) * 3;
      let r = 10 + ((V * 230) >> 8) + ((fres2 * 30) >> 8) + ((sp * 150) >> 8);
      let g = 34 + ((V * 144) >> 8) + ((fres2 * 150) >> 8) + ((sp * 150) >> 8);
      let b = 46 + ((V * 114) >> 8) + ((fres2 * 150) >> 8) + ((sp * 150) >> 8);
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      fb[o] += ((r - fb[o]) * cov) >> 8;
      fb[o + 1] += ((g - fb[o + 1]) * cov) >> 8;
      fb[o + 2] += ((b - fb[o + 2]) * cov) >> 8;
    }
  }
}

// the footprint a plate that fell off leaves on the cell
function seat(st, k) {
  const fb = st.fb, SIT = st.SIT, o = k * 12;
  const cx16 = SIT[o], cy16 = SIT[o + 1];
  const E1x = SIT[o + 5], E1y = SIT[o + 6], E2x = SIT[o + 8], E2y = SIT[o + 9], Nz = SIT[o + 4];
  const r16 = st.r16;
  const den = Nz * r16;
  const Cux = Math.trunc((E2y * 4194304) / den), Cuy = Math.trunc((-E2x * 4194304) / den);
  const Cvx = Math.trunc((-E1y * 4194304) / den), Cvy = Math.trunc((E1x * 4194304) / den);
  const hx = isqrt(E1x * E1x + E2x * E2x), hy = isqrt(E1y * E1y + E2y * E2y);
  const exx = ((((r16 * hx) >> 14) * 300) >> 8) + 16, eyy = ((((r16 * hy) >> 14) * 300) >> 8) + 16;
  let x0 = (cx16 - exx) >> 4, x1 = (cx16 + exx) >> 4, y0 = (cy16 - eyy) >> 4, y1 = (cy16 + eyy) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const SUX = Cux << 4, SVX = Cvx << 4;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - cy16;
    const sy = y * 16 + 8 - st.cy;
    let ua = (x0 * 16 + 8 - cx16) * Cux + dy * Cuy;
    let va = (x0 * 16 + 8 - cx16) * Cvx + dy * Cvy;
    for (let x = x0; x <= x1; x++, ua += SUX, va += SVX) {
      const u = ua >> 12, v = va >> 12;
      if (u + 1536 >>> 0 > 3072 || v + 1536 >>> 0 > 3072) continue;
      const r2 = (u * u + v * v) >> 10;
      if (r2 >= 1190) continue;
      const sx = x * 16 + 8 - st.cx;
      if (((sx * sx + sy * sy) >> 6) >= RB2Q - 40) continue;
      const s = SEATP[SQ[r2] >> 2];
      if (s === 0) continue;
      const kk = 256 - ((s * 110) >> 8);
      const p = (y * W + x) * 3;
      fb[p] = (fb[p] * kk) >> 8; fb[p + 1] = (fb[p + 1] * kk) >> 8; fb[p + 2] = (fb[p + 2] * kk) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.N) update(0, null, params);
  const st = params.st;
  const N = st.N, aq = st.aq, P = st.P, M = st.M, IT = st.IT;
  orient(M, st.oA, st.oA2, st.oT1, st.oT2, st.oS);
  st.cx = 512 + ((SIN[st.dX1 >>> 22] * 44) >> 14) + ((SIN[st.dX2 >>> 22] * 20) >> 14);
  st.cy = 880 + ((SIN[st.dY1 >>> 22] * 70) >> 14) + ((SIN[st.dY2 >>> 22] * 32) >> 14);
  const cx = st.cx, cy = st.cy;

  let n = 0, bare = 0;
  st.sn = 0;
  for (let i = 0; i < N; i++) {
    const on = 31 + ((st.hOn[i] * 635) >> 8);
    const d = aq - on;
    const o = i * 9;
    if (d < SPAN) {
      let w = 0;
      if (d > 0) w = (d * 213) >> 8;
      bare += w;
      const nz = (M[6] * P[o] + M[7] * P[o + 1] + M[8] * P[o + 2]) >> 14;
      if (nz < -11500) continue;
      const nx = (M[0] * P[o] + M[1] * P[o + 1] + M[2] * P[o + 2]) >> 14;
      const ny = (M[3] * P[o] + M[4] * P[o + 1] + M[5] * P[o + 2]) >> 14;
      const q = n * 12;
      IT[q] = cx + ((RP16 * nx) >> 14); IT[q + 1] = cy + ((RP16 * ny) >> 14);
      IT[q + 2] = nx; IT[q + 3] = ny; IT[q + 4] = nz;
      IT[q + 5] = (M[0] * P[o + 3] + M[1] * P[o + 4] + M[2] * P[o + 5]) >> 14;
      IT[q + 6] = (M[3] * P[o + 3] + M[4] * P[o + 4] + M[5] * P[o + 5]) >> 14;
      IT[q + 7] = (M[6] * P[o + 3] + M[7] * P[o + 4] + M[8] * P[o + 5]) >> 14;
      IT[q + 8] = (M[0] * P[o + 6] + M[1] * P[o + 7] + M[2] * P[o + 8]) >> 14;
      IT[q + 9] = (M[3] * P[o + 6] + M[4] * P[o + 7] + M[5] * P[o + 8]) >> 14;
      IT[q + 10] = (M[6] * P[o + 6] + M[7] * P[o + 7] + M[8] * P[o + 8]) >> 14;
      st.ITw[n] = w; st.ITa[n] = 255; st.ITd[n] = 256; st.ITr[n] = st.r16; st.ITi[n] = i;
      st.KEY[n] = (RP16 * nz) >> 14;
      n++;
    } else {
      bare += 255;
      {
        const nz = (M[6] * P[o] + M[7] * P[o + 1] + M[8] * P[o + 2]) >> 14;
        if (nz > 1500) {
          const nx = (M[0] * P[o] + M[1] * P[o + 1] + M[2] * P[o + 2]) >> 14;
          const ny = (M[3] * P[o] + M[4] * P[o + 1] + M[5] * P[o + 2]) >> 14;
          const SIT = st.SIT, q = st.sn * 12;
          SIT[q] = cx + ((RP16 * nx) >> 14); SIT[q + 1] = cy + ((RP16 * ny) >> 14);
          SIT[q + 2] = nx; SIT[q + 3] = ny; SIT[q + 4] = nz;
          SIT[q + 5] = (M[0] * P[o + 3] + M[1] * P[o + 4] + M[2] * P[o + 5]) >> 14;
          SIT[q + 6] = (M[3] * P[o + 3] + M[4] * P[o + 4] + M[5] * P[o + 5]) >> 14;
          SIT[q + 8] = (M[0] * P[o + 6] + M[1] * P[o + 7] + M[2] * P[o + 8]) >> 14;
          SIT[q + 9] = (M[3] * P[o + 6] + M[4] * P[o + 7] + M[5] * P[o + 8]) >> 14;
          st.sn++;
        }
      }
      // a loose plate: where it left the ball, and how far it has sunk since. Half of them dissolve where they stood.
      if (st.hTum[i] & 1) continue;
      const eus = Math.floor(st.fp[i] / st.rate[i]);
      const Mk = st.Mk;
      orient(Mk, (st.oA - Math.imul(eus, RA)) >>> 0, (st.oA2 - Math.imul(eus, RA2)) >>> 0, (st.oT1 - Math.imul(eus, RT1)) >>> 0, (st.oT2 - Math.imul(eus, RT2)) >>> 0, (st.oS - Math.imul(eus, RS)) >>> 0);
      const tau = st.fp[i] >>> 16;
      let Nx = (Mk[0] * P[o] + Mk[1] * P[o + 1] + Mk[2] * P[o + 2]) >> 14;
      let Ny = (Mk[3] * P[o] + Mk[4] * P[o + 1] + Mk[5] * P[o + 2]) >> 14;
      let Nz = (Mk[6] * P[o] + Mk[7] * P[o + 1] + Mk[8] * P[o + 2]) >> 14;
      let e1x = (Mk[0] * P[o + 3] + Mk[1] * P[o + 4] + Mk[2] * P[o + 5]) >> 14;
      let e1y = (Mk[3] * P[o + 3] + Mk[4] * P[o + 4] + Mk[5] * P[o + 5]) >> 14;
      let e1z = (Mk[6] * P[o + 3] + Mk[7] * P[o + 4] + Mk[8] * P[o + 5]) >> 14;
      let e2x = (Mk[0] * P[o + 6] + Mk[1] * P[o + 7] + Mk[2] * P[o + 8]) >> 14;
      let e2y = (Mk[3] * P[o + 6] + Mk[4] * P[o + 7] + Mk[5] * P[o + 8]) >> 14;
      let e2z = (Mk[6] * P[o + 6] + Mk[7] * P[o + 7] + Mk[8] * P[o + 8]) >> 14;
      let lift = tau * 8;
      lift = lift > 65535 ? 65535 : lift;
      lift = (224 * lift) >> 16;
      const rr = RP16 + lift;
      let ccx = cx + ((rr * Nx) >> 14), ccy = cy + ((rr * Ny) >> 14);
      const z = (rr * Nz) >> 14;
      ccy += (1900 * tau) >> 16;
      ccx += (SIN[(((tau * 3) >> 6) + st.hSway[i]) & 1023] * 80) >> 14;
      // a slow tumble about an axis in the plane of the screen
      const ps = ((tau * 1229) >> 16) & 1023;
      const cp = SIN[(ps + 256) & 1023], sp = SIN[ps];
      const ax = SIN[(st.hTum[i] + 256) & 1023], ay = SIN[st.hTum[i]];
      const rot = (vx, vy, vz, out) => {
        const dot = (ax * vx + ay * vy) >> 14;
        const m = ((16384 - cp) * dot) >> 14;
        out[0] = (cp * vx + m * ax + sp * ((ay * vz) >> 14)) >> 14;
        out[1] = (cp * vy + m * ay - sp * ((ax * vz) >> 14)) >> 14;
        out[2] = (cp * vz + sp * ((ax * vy - ay * vx) >> 14)) >> 14;
      };
      const t = st.tmp || (st.tmp = new Int32Array(3));
      rot(Nx, Ny, Nz, t); Nx = t[0]; Ny = t[1]; Nz = t[2];
      rot(e1x, e1y, e1z, t); e1x = t[0]; e1y = t[1]; e1z = t[2];
      rot(e2x, e2y, e2z, t); e2x = t[0]; e2y = t[1]; e2z = t[2];
      let ain = (tau * 255) >> 11;
      ain = ain > 255 ? 255 : ain;
      let aout = ((56000 - tau) * 1020) >> 16;
      aout = aout < 0 ? 0 : aout > 255 ? 255 : aout;
      let aac = ((d - SPAN) * 255) / 40 | 0;
      aac = aac > 255 ? 255 : aac;
      const al = (((ain * aout) >> 8) * aac) >> 8;
      if (al === 0 || ccy > H * 16 + 400) continue;
      const q = n * 12;
      IT[q] = ccx; IT[q + 1] = ccy; IT[q + 2] = Nx; IT[q + 3] = Ny; IT[q + 4] = Nz;
      IT[q + 5] = e1x; IT[q + 6] = e1y; IT[q + 7] = e1z; IT[q + 8] = e2x; IT[q + 9] = e2y; IT[q + 10] = e2z;
      const tt2 = (tau * tau) >>> 16;
      st.ITw[n] = 12 + ((tt2 * 140) >> 16); st.ITa[n] = al; st.ITd[n] = 256 - ((tau * 90) >> 16);
      st.ITr[n] = st.r16 - ((st.r16 * ((tt2 * 115) >> 16)) >> 8); st.ITi[n] = i;
      st.KEY[n] = z;
      n++;
    }
  }
  st.expo = 72 + (((Math.trunc(bare / N)) * 183) >> 8);
  // far to near
  const ORD = st.ORD, KEY = st.KEY;
  for (let i = 0; i < n; i++) {
    let j = i;
    const k = KEY[i];
    while (j > 0 && KEY[ORD[j - 1]] > k) {
      ORD[j] = ORD[j - 1];
      j--;
    }
    ORD[j] = i;
  }

  water(st);
  snowfall(st);
  let drawn = false;
  for (let i = 0; i < n; i++) {
    const k = ORD[i];
    if (!drawn && KEY[k] >= 0) {
      body(st);
      for (let j = 0; j < st.sn; j++) seat(st, j);
      drawn = true;
    }
    plate(st, k, !drawn);
  }
  if (!drawn) {
    body(st);
    for (let j = 0; j < st.sn; j++) seat(st, j);
  }

  const fb = st.fb;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
}
