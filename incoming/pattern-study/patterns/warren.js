// ===== Patternflow pattern =====
// Title:   Warren
// Family:  space
// Fabric:  depth
// Idea:    A flight without end through a burrow whose walls are painted in stripes. The stripes bend with the walls, wrap round every opening and run off into the dark behind it. They go from ember through honey to cream as the wall comes near, the bare wall between them turns petrol blue, and there is always another hole inside the hole.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 697; sphere tracing (John C. Hart, 1996) of the gyroid (Alan Schoen, 1970) and the P surface (Hermann Schwarz, 1865), with the stripes laid on as a phase of where the ray lands
// Round:   697
// ===============================
// @matrix 64x128
// @knobs Maze=-1..1, Open=0..4, Paint=-1..1, Lens=-1..1
//
// Knob 1: Maze. What the flight goes through. At -1 it is a canyon, two walls that meet far away and stripes that burst out of the line between them; at 0 a burrow that branches everywhere; at 1 the walls have come apart into striped planets that hang together by thin bridges, and the bridges part and join.
// Knob 2: Open. How much of it is air. At 0 the walls are worn down to a web of glowing struts on black; at 4 they close in round the eye, and the stripes crowd to four times as many.
// Knob 3: Paint. What is on the walls. At -1 nothing, they only glow; at 0 stripes; at 1 a net of diamonds.
// Knob 4: Lens. At -1 a long lens, and a few broad stripes fill the panel; at 1 one so wide that it sees behind itself, and the whole maze is a ball.
// Buttons: K1 tap blows the walls open: the burrow is a web for a moment and the flight shoots through it, and then it heals.

const CX = 17, CY = 33, CORNERS = CX * CY; // the corners of squares of four LEDs each way
const NX = 33, NY = 65, NODES = NX * NY; // and, where a wall ends or bends away in one of those, a node to every second LED
const BX = 8, BY = 16; // and first of all one thick ray to eight LEDs each way, to find where the thin ones may start
const TICK = 16667; // microseconds, 60 ticks a second
const CLOCKS = 8;
const LIGHTS = 128, PAINTS = 9;
const FAR = 74000; // the rays go no further than this, 65536 to a turn of the maze
// how fast each clock runs, 2^32 to a turn
const RATE = [2100000, 3700000, 6030000, 4230000, 1130000, 2570000, 1630000, 890000];
// from far to near: the painted stripe, and the wall between
const PAINT = [
  [0x100604, 0x7a2c08, 0xc87c14, 0xf4bc64, 0xfae4cc],
  [0x000000, 0x000000, 0x000000, 0x021c32, 0x084a78],
];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);
const SIN = new Int32Array(1280); // Q14, Bhaskara's rational sine, a turn and a quarter
for (let i = 0; i < 1280; i++) {
  const h = i & 511, v = h * (512 - h), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = i & 512 ? -q : q;
}
const cos = (a) => SIN[((a >> 6) & 1023) + 256];
// and read between two of its steps, for the lens and the head
const fine = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const OVER = new Int32Array(1024); // one over 1024 + i
for (let i = 0; i < 1024; i++) OVER[i] = Math.floor(33554432 / (1024 + i));
// One over how fast the paint turns, 32 to a step, and no sharper than a landing is sure. Where the stripes come too close for the LEDs they run into one.
const PER = new Int32Array(1024);
for (let i = 0; i < 1024; i++) PER[i] = (Math.min(180, Math.floor(130000 / (32 * i + 16))) * clip(1008 - i, 0, 256)) >> 8;
const FOG = new Int32Array(128); // Q8, how much of the light comes back from there, 1024 to a step where it is thickest
for (let i = 0, v = 128 * 65536; i < 128; i++) {
  FOG[i] = Math.min(256, v >> 14);
  v -= Math.floor(v / 51);
}
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
// how light a wall is by the square of how squarely it faces the lamp
const FACE = new Int32Array(257);
for (let i = 0; i <= 256; i++) FACE[i] = 6 + (((root(i * 256) * 3 + i) * 250) >> 10);
// for each corner: how far it is from the middle of the panel, 16ths of an LED, and one over that
const REACH = new Int32Array(CORNERS), PART = new Int32Array(CORNERS);
for (let j = 0, n = 0; j < CY; j++) for (let i = 0; i < CX; i++, n++) {
  const x = i * 64 - 504, y = j * 64 - 1016;
  REACH[n] = root(x * x + y * y);
  PART[n] = Math.floor(1048576 / REACH[n]);
}
const COL = new Int32Array(PAINTS * LIGHTS);
for (let l = 0; l < LIGHTS; l++) {
  const k = Math.min(3, l >> 5), f = l - 32 * k;
  for (let p = 0; p < PAINTS; p++) {
    let c = 0, most = 0;
    for (let s = 16; s >= 0; s -= 8) {
      const of = (P) => ((P[k] >> s) & 255) * 32 + (((P[k + 1] >> s) & 255) - ((P[k] >> s) & 255)) * f;
      const v = (of(PAINT[0]) * p + of(PAINT[1]) * (PAINTS - 1 - p)) >> 8;
      c |= v << s;
      if (v > most) most = v;
    }
    COL[p * LIGHTS + l] = most < 16 ? 0 : c;
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const s = {
    AX: new Int16Array(CORNERS), AY: new Int16Array(CORNERS), AZ: new Int16Array(CORNERS), // where each corner looks before the head turns, Q12
    DX: new Int16Array(NODES), DY: new Int16Array(NODES), DZ: new Int16Array(NODES), // and after, and the nodes between them
    S: new Int32Array(NODES), L: new Int32Array(NODES), A: new Int32Array(NODES), B: new Int32Array(NODES), // how far it sees, how light it is there, and two phases of the paint
    start: new Int32Array(BX * BY), lens: -1, ph: new Uint32Array(CLOCKS), k: new Int32Array(4), z: 0, slide: 0, blow: 0, acc: 0,
  };
  for (let i = 0; i < CLOCKS; i++) s.ph[i] = rnd32();
  s.z = rnd32() >>> 8;
  return s;
}
const swing = (s, i, by) => (fine(s.ph[i] >>> 16) * by) >> 14;

// How often the paint turns in a turn of the maze, Q8, across the way ahead and along it. Planets take more stripes, and in the canyon the stripes run nearly along the way.
// A narrow burrow takes four times as many, or two through a wide lens, and diamonds are half as big.
const extra = (s) => (Math.max(0, (s.k[1] >> 7) - 1024) * (384 - (Math.max(0, s.k[3]) >> 8))) >> 8;
// And it swings about that by itself, so the stripes swell and lean over the minutes.
const tight = (s) => 580 + (Math.max(0, s.k[0]) >> 8) + extra(s) + (Math.max(0, s.k[2]) >> 7) + swing(s, 5, 250);
const lane = (s) => 580 + (s.k[0] > 0 ? s.k[0] >> 8 : (s.k[0] * 360) >> 16) + extra(s) + (Math.max(0, s.k[2]) >> 7) + swing(s, 6, 250);

function step(s, want) {
  const { ph, k } = s;
  for (let i = 0; i < CLOCKS; i++) ph[i] += RATE[i];
  for (let i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 3;
  s.blow -= (s.blow + 63) >> 6;
  const go = 4300 + (s.blow >> 2); // 16ths
  s.z = (s.z + go) & 0xfffff;
  s.slide = (s.slide + 300 + (((go >> 4) * lane(s)) >> 8)) & 0xffff;
}

// the maze: a mix of the gyroid and one other surface, solid where the sum is over a height
let GY = 256, PL = 0, CA = 0, high = 0, zed = 0, slide = 0, lines = 512, along = 512, clear = 256, pace = 11;
function deep(dx, dy, dz, s) {
  const a = ((dx * s) >> 18) & 1023, b = ((dy * s) >> 18) & 1023, c = ((dz * s + zed * 4096) >> 18) & 1023;
  const cx = SIN[a + 256], cy = SIN[b + 256], cz = SIN[c + 256];
  let g = 0;
  if (GY) g = ((SIN[b] * cz + SIN[c] * SIN[a] - cx * cy) >> 14) * GY;
  if (PL) g += (cz - cx - cy) * PL;
  if (CA) g += (((cy * cz) >> 17) - ((cx * 3) >> 1)) * CA;
  return (g >> 8) - high;
}
// The ray of node n, from s on. A step is eleven sixteenths of what the sum lacks, and seven in the web, whose struts are thin. One that went too far into a wall comes back.
function ray(st, n, s) {
  const dx = st.DX[n], dy = st.DY[n], dz = st.DZ[n];
  let g = 0;
  for (let i = 0; i < 24; i++) {
    g = deep(dx, dy, dz, s);
    if ((g >= -600 && g <= 1500) || s >= FAR) break;
    s += ((-g * pace) >> 4) + 60;
  }
  land(st, n, s, g);
}
// where it lands: how light it is there and what is painted there
function land(st, n, s, g) {
  const dx = st.DX[n], dy = st.DY[n], dz = st.DZ[n];
  let X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12, l = 0;
  if (s < FAR) {
    const a = (X >> 6) & 1023, b = (Y >> 6) & 1023, c = ((zed + Z) >> 6) & 1023;
    const sx = SIN[a], sy = SIN[b], sz = SIN[c], cx = SIN[a + 256], cy = SIN[b + 256], cz = SIN[c + 256];
    let nx = 0, ny = 0, nz = 0; // the way the wall faces, Q12
    if (GY) nx = ((sx * cy + sz * cx) >> 16) * GY, ny = ((cx * sy + cy * cz) >> 16) * GY, nz = ((cz * sx - sy * sz) >> 16) * GY;
    if (PL) nx += (sx >> 2) * PL, ny += (sy >> 2) * PL, nz -= (sz >> 2) * PL;
    if (CA) nx += ((sx * 3) >> 3) * CA, ny -= ((cz * sy) >> 19) * CA, nz -= ((sz * cy) >> 19) * CA;
    nx >>= 8, ny >>= 8, nz >>= 8;
    // the table left something out, and the wall is a little further on than the ray was carried
    const to = (nx * dx + ny * dy + nz * dz) >> 12, at = g + (((nx * (X & 63) + ny * (Y & 63) + nz * ((zed + Z) & 63)) * 25) >> 16);
    const more = to > 200 ? Math.max(-(s >> 1), Math.trunc((clip(at, -32768, 32768) * -2607) / to)) : 0;
    const rim = at < -600 && (to <= 200 || more > s >> 2); // or it slid along it till it was out of steps, and this is its rim
    if (!rim) s += more, X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12;
    // the square of the cosine between it and the ray, for the lamp is at the eye
    const t = to * to, nn = nx * nx + ny * ny + nz * nz + 1, h = Math.clz32(nn);
    const face = rim ? 28 : FACE[Math.min(256, (((t << (h - 1)) >>> 20) * OVER[((nn << h) >>> 21) & 1023]) >> 17)];
    // and the last of the light fades out where the rays end
    l = (((face * FOG[Math.min(127, ((s >> 10) * clear) >> 8)]) >> 8) * clip((FAR - s) >> 6, 0, 255)) >> 8;
  }
  st.S[n] = s, st.L[n] = l, st.A[n] = (((X + Y) * lines + Z * along) >> 8) + slide, st.B[n] = ((X - Y) * 5) >> 1;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (first) for (let i = 0; i < 4; i++) s.k[i] = want[i];
  if (input && input.btnPressed && input.btnPressed[0]) s.blow = 60000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s, want);
}

const line = (v, a, b, c) => (v < 512 ? a + (((b - a) * v) >> 9) : b + (((c - b) * (v - 512)) >> 9));
// where every corner looks: the further from the middle, the further round
function grind(s, lens) {
  if (s.lens === lens) return;
  s.lens = lens;
  for (let j = 0, n = 0; j < CY; j++) for (let i = 0; i < CX; i++, n++) {
    const th = (REACH[n] * lens) >> 8, r = (fine(th) * PART[n]) >> 14;
    s.AX[n] = ((i * 64 - 504) * r) >> 8;
    s.AY[n] = ((j * 64 - 1016) * r) >> 8;
    s.AZ[n] = fine(th + 16384) >> 2;
  }
}
// the head turns
function turn(s) {
  const { AX, AY, AZ, DX, DY, DZ, ph } = s;
  const still = 256 - ((CA * 5) >> 3), roll = (ph[0] >>> 16) + swing(s, 1, 6000), yaw = swing(s, 2, (6400 * still) >> 8), nod = swing(s, 3, (7000 * still) >> 8);
  const cr = fine(roll + 16384), sr = fine(roll), cy = fine(yaw + 16384), sy = fine(yaw), cp = fine(nod + 16384), sp = fine(nod);
  const crsy = (cr * sy) >> 14, srsy = (sr * sy) >> 14;
  // the maze is stretched a little one way and squeezed the other, and slowly back, so its openings are never twice the same
  const wide = 256 + swing(s, 4, 50), tall = 512 - wide;
  const m0 = (((cr * cy) >> 14) * wide) >> 8, m1 = (-((sr * cy) >> 14) * wide) >> 8, m2 = (sy * wide) >> 8;
  const m3 = (((sr * cp - crsy * sp) >> 14) * tall) >> 8, m4 = (((cr * cp + srsy * sp) >> 14) * tall) >> 8, m5 = (((cy * sp) >> 14) * tall) >> 8;
  const m6 = (-crsy * cp - sr * sp) >> 14, m7 = (srsy * cp - cr * sp) >> 14, m8 = (cy * cp) >> 14;
  for (let j = 0, k = 0; j < CY; j++) for (let i = 0; i < CX; i++, k++) {
    const a = AX[k], b = AY[k], c = AZ[k], n = (j * NX + i) * 2;
    DX[n] = (a * m0 + b * m1 + c * m2) >> 14;
    DY[n] = (a * m3 + b * m4 + c * m5) >> 14;
    DZ[n] = (a * m6 + b * m7 + c * m8) >> 14;
  }
}

const least = (v, a, b, c, d) => Math.min(v[a], v[b], v[c], v[d]), most = (v, a, b, c, d) => Math.max(v[a], v[b], v[c], v[d]);
export function draw(display, params) {
  const s = params.st, { DX, DY, DZ, S, L, A, B, start } = s;
  const k1 = (s.k[0] + 128) >> 8, k3 = (s.k[2] + 128) >> 8, k4 = (s.k[3] + 128) >> 8;
  // the burrow breathes, but not at the ends of its knob
  const at = (s.k[1] + 128) >> 8, open = at + (((swing(s, 4, 150) + swing(s, 7, 150)) * Math.min(at, 1024 - at)) >> 9);
  const k2 = (open * (256 - Math.min(256, s.blow >> 7))) >> 8, bare = Math.max(0, 512 - k2), dots = Math.max(0, k3) >> 1;
  PL = Math.max(0, k1), CA = Math.max(0, -k1), GY = 256 - PL - CA;
  high = (GY * line(k2, 22400, 5200, -9500) + PL * line(k2, 20000, 9000, 0) + CA * line(k2, 16000, -10500, -14600)) >> 8;
  pace = 11 - (bare >> 7), zed = (s.z >> 4) & 0xffff, slide = s.slide, lines = tight(s), along = lane(s);
  // the light carries further where the way is long: in the canyon or among the planets. A long lens carries it too.
  clear = Math.max(44, 256 - (((k1 < 0 ? -k1 * 212 : k1 * 140) + Math.max(0, -k4) * 160) >> 8));
  // the lens: how far round it sees at the end of the panel, 65536ths of a turn to 16 LEDs
  const lens = 2200 + Math.trunc(((k4 - 15) * (k4 < 15 ? 1300 : 3600)) / (k4 < 15 ? 271 : 241)), dim = 28 + Math.max(0, (k4 - 15) >> 3);
  grind(s, lens);
  turn(s);

  // the thick rays: each goes on while there is room in the air for its whole width
  const half = (lens * 600) >> 12; // Q12 of a radian
  for (let v = 0, k = 0; v < BY; v++) for (let u = 0; u < BX; u++, k++) {
    const m = (v * 4 + 2) * NX + u * 4 + 2;
    let z = 1000;
    for (let i = 0; i < 8; i++) {
      const room = ((-deep(DX[m], DY[m], DZ[m], z) * (140 - (bare >> 3))) >> 8) - ((z * half) >> 12);
      if (room < 700 || z >= FAR) break;
      z += room;
    }
    start[k] = z;
  }
  // The corners send their rays from there. Every other one does without where the four round it lie on one smooth wall, but not in the web, whose struts are thin.
  const begin = (i, j) => start[Math.min(j >> 1, BY - 1) * BX + Math.min(i >> 1, BX - 1)];
  for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) if (bare || !((i ^ j) & 1)) ray(s, (j * NX + i) * 2, begin(i, j));
  if (!bare) for (let j = 0; j < CY; j++) for (let i = 1 - (j & 1); i < CX; i += 2) {
    const n = (j * NX + i) * 2, a = n - 2, b = n + 2, c = n - 2 * NX, d = n + 2 * NX;
    if (i && j && i < CX - 1 && j < CY - 1) {
      const lo = least(S, a, b, c, d), hi = most(S, a, b, c, d);
      if (hi - lo < (lo >> 3) + 2500 || (hi < FAR && most(L, a, b, c, d) < dim >> 1)) {
        for (const V of [S, L, A, B]) V[n] = (V[a] + V[b] + V[c] + V[d]) >> 2;
        continue;
      }
    }
    ray(s, n, begin(i, j));
  }

  // the paint: how much of each phase, and how much more than half of the wall it takes
  const pa = 256 - dots, more = (k3 < 0 ? -k3 * 100 : -k3 * 6) + bare * 50 + CA * 24 - 3000 + swing(s, 7, 4000);
  const level = (a, b, per) => {
    const v = (dots ? (cos(a) * pa + cos(b) * dots) >> 8 : cos(a)) + more;
    return clip(((v * per) >> 14) + 4, 0, 8);
  };
  const put = (x, y, p, l) => {
    const c = COL[p * LIGHTS + l];
    if (c) display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
  };
  const sharp = (a1, a2) => PER[Math.min(1023, (Math.max(abs(a1), abs(a2)) + (Math.min(abs(a1), abs(a2)) >> 1)) >> 5)];
  const by = (lens * 200) >> 6, blur = (d) => PER[Math.min(1023, ((d >> 8) * by) >> 13)]; // how fast the paint turns from node to node, by how far off the wall is
  const halfway = (n, a, b) => {
    DX[n] = (DX[a] + DX[b]) >> 1, DY[n] = (DY[a] + DY[b]) >> 1, DZ[n] = (DZ[a] + DZ[b]) >> 1;
  };

  // a square of four LEDs each way on one smooth wall, or in the dark: everything is read between its corners
  const large = (n, x, y) => {
    const q = n + 2, r = n + 2 * NX, w = r + 2, per = sharp((A[q] - A[n]) >> 1, (A[r] - A[n]) >> 1);
    let all = -1; // one paint all over
    if (!dots && most(A, n, q, r, w) - least(A, n, q, r, w) < 16384) {
      const v = level(A[n], 0, per) + level(A[q], 0, per) + level(A[r], 0, per) + level(A[w], 0, per);
      if (v === 0 || v === 32) all = v >> 2;
    }
    for (let v = 0; v < 4; v++) {
      const l0 = (L[n] * 4 + (L[r] - L[n]) * v) * 4, l1 = (L[q] * 4 + (L[w] - L[q]) * v) * 4, d = (l1 - l0) >> 2;
      const a0 = A[n] * 4 + (A[r] - A[n]) * v, da = (A[q] * 4 + (A[w] - A[q]) * v - a0) >> 2;
      const b0 = B[n] * 4 + (B[r] - B[n]) * v, db = (B[q] * 4 + (B[w] - B[q]) * v - b0) >> 2;
      for (let u = 0; u < 4; u++) put(x + u, y + v, all < 0 ? level((a0 + u * da) >> 2, (b0 + u * db) >> 2, per) : all, (l0 + u * d) >> 5);
    }
  };
  // a square of two LEDs each way
  const small = (n, x, y) => {
    const q = n + 1, r = n + NX, w = r + 1, lo = least(S, n, q, r, w), hi = most(S, n, q, r, w);
    if (lo >= FAR) return;
    if (hi - lo < (lo >> 2) + 1500) {
      const per = sharp(A[q] - A[n], A[r] - A[n]);
      put(x, y, level(A[n], B[n], per), L[n] >> 1);
      put(x + 1, y, level((A[n] + A[q]) >> 1, (B[n] + B[q]) >> 1, per), (L[n] + L[q]) >> 2);
      put(x, y + 1, level((A[n] + A[r]) >> 1, (B[n] + B[r]) >> 1, per), (L[n] + L[r]) >> 2);
      put(x + 1, y + 1, level((A[n] + A[q] + A[r] + A[w]) >> 2, (B[n] + B[q] + B[r] + B[w]) >> 2, per), (L[n] + L[q] + L[r] + L[w]) >> 3);
      return;
    }
    // The edge of something with more behind it: these LEDs look for themselves which of the two they see. The near one bends away behind its edge, so
    // they look at three places from its depth on, and at the top of the arc through the three. It is darker there, for it turns its side to the lamp.
    // One that the edge runs through takes half of each.
    put(x, y, level(A[n], B[n], blur(S[n])), L[n] >> 1);
    for (let e = 1; e < 4; e++) {
      const o = n + (e & 1) + (e >> 1) * NX, near = Math.min(S[n], S[o]), last = Math.max(S[n], S[o]), X = x + (e & 1), Y = y + (e >> 1);
      if (last - near < (near >> 2) + 1500 || near >= FAR) {
        put(X, Y, level((A[n] + A[o]) >> 1, (B[n] + B[o]) >> 1, blur((S[n] + S[o]) >> 1)), (L[n] + L[o]) >> 2);
        continue;
      }
      const dx = (DX[n] + DX[o]) >> 1, dy = (DY[n] + DY[o]) >> 1, dz = (DZ[n] + DZ[o]) >> 1, d = near >> 4;
      const g0 = deep(dx, dy, dz, near) >> 4, g1 = deep(dx, dy, dz, near + d) >> 4, g2 = deep(dx, dy, dz, near + 2 * d) >> 4, bend = 2 * g1 - g0 - g2, lean = g2 - g0;
      const arc = bend > 0 && abs(lean) < 4 * bend, top = arc ? (g1 + 12) * 8 * bend + lean * lean : Math.max(g0, g1, g2) + 12, half = (near >> 10) * (arc ? 8 * bend : 1);
      const f = S[n] < S[o] ? n : o, m = n + o - f;
      const c1 = COL[level(A[f], B[f], blur(S[f])) * LIGHTS + ((L[f] * 5) >> 4)], c2 = COL[level(A[m], B[m], blur(S[m])) * LIGHTS + (L[m] >> 1)];
      const c = top > half ? c1 : top < -half ? c2 : ((c1 & 0xfefefe) + (c2 & 0xfefefe)) >> 1;
      if (c) display.setPixel(X, Y, c >> 16, (c >> 8) & 255, c & 255);
    }
  };
  for (let j = 0; j < CY - 1; j++) for (let i = 0; i < CX - 1; i++) {
    const n = (j * NX + i) * 2, q = n + 2, r = n + 2 * NX, w = r + 2, lo = least(S, n, q, r, w), hi = most(S, n, q, r, w);
    if (lo >= FAR) continue;
    if (hi - lo < (lo >> 3) + 2500 || most(L, n, q, r, w) < dim) {
      large(n, i * 4, j * 4);
      continue;
    }
    // Something ends in here. Four nodes on its sides and one in the middle cut it in four: between two corners at one depth a node is read, and else it sends a ray.
    for (const [m, a, b] of [[n + 1, n, q], [n + NX, n, r], [q + NX, q, w], [r + 1, r, w]]) {
      halfway(m, a, b);
      const near = Math.min(S[a], S[b]);
      if (Math.max(S[a], S[b]) - near < (near >> 3) + 2500 || near >= FAR) for (const V of [S, L, A, B]) V[m] = (V[a] + V[b]) >> 1;
      else ray(s, m, near - (near >> 3));
    }
    const m = n + NX + 1;
    halfway(m, n, w);
    ray(s, m, lo - (lo >> 3));
    small(n, i * 4, j * 4), small(n + 1, i * 4 + 2, j * 4), small(n + NX, i * 4, j * 4 + 2), small(m, i * 4 + 2, j * 4 + 2);
  }
}
