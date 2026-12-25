// ===== Patternflow pattern =====
// Title:   Warren
// Family:  space
// Fabric:  depth
// Idea:    A flight without end through a burrow whose walls are painted in stripes. The stripes bend with the walls, wrap round every opening and run off into the dark behind it, lime where the wall is near and blue where it is far, and there is always another hole inside the hole.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 697; sphere tracing (John C. Hart, 1996) of the gyroid (Alan Schoen, 1970) and the P surface (Hermann Schwarz, 1865), with the stripes laid on as a phase of where the ray lands
// Round:   697
// ===============================
// @matrix 64x128
// @knobs Maze=-1..1, Open=0..4, Paint=-1..1, Lens=-1..1
//
// Knob 1: Maze. What the flight goes through. At -1 it is a canyon, two walls that meet far away and stripes that burst out of the line between them; at 0 a burrow that branches everywhere; at 1 the walls have come apart into striped planets.
// Knob 2: Open. How much of it is air. At 0 the walls are worn down to a web of glowing struts on black; at 4 they close in round the eye, and the stripes crowd to three times as many.
// Knob 3: Paint. What is on the walls. At -1 nothing, they only glow; at 0 stripes; at 1 rows of diamonds.
// Knob 4: Lens. At -1 a long lens, and a few broad stripes fill the panel; at 1 one so wide that it sees behind itself, and the whole maze is a ball.
// Buttons: K1 tap blows the walls open: the burrow is a web for a moment and the flight shoots through it, and then it heals.

const W = 64, H = 128;
const NX = 33, NY = 65, NODES = NX * NY; // one ray to every second LED each way, and what lies between is read between
const BX = 8, BY = 16; // and first one thick ray to eight LEDs each way, to find where the thin ones may start
const TICK = 16667; // microseconds, 60 ticks a second
const CLOCKS = 8;
const LIGHTS = 128, PAINTS = 9;
// how fast each clock runs, 2^32 to a turn
const RATE = [2100000, 3700000, 6030000, 4230000, 1130000, 2570000, 1630000, 890000];
// from far to near: the painted stripe, and the wall between
const PAINT = [
  [0x040310, 0x1c3cb0, 0x10b0b0, 0x90e050, 0xf8f8a0],
  [0x000000, 0x000000, 0x030108, 0x080412, 0x10081c],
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
const PER = new Int32Array(1024); // one over how fast the paint turns, 32 to a step, and no sharper than a landing is sure
for (let i = 0; i < 1024; i++) PER[i] = Math.min(180, Math.floor(130000 / (32 * i + 16)));
const FOG = new Int32Array(160); // Q8, how much of the light comes back from there, 1024 to a step where it is thickest
for (let i = 0, v = 108 * 65536; i < 160; i++) {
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
for (let i = 0; i <= 256; i++) FACE[i] = 30 + ((root(i * 256) * 226) >> 8);
// for each node: how far it is from the middle of the panel, 16ths of an LED, and one over that
const REACH = new Int32Array(NODES), PART = new Int32Array(NODES);
for (let j = 0, n = 0; j < NY; j++) for (let i = 0; i < NX; i++, n++) {
  const x = i * 32 - 504, y = j * 32 - 1016;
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
    AX: new Int16Array(NODES), AY: new Int16Array(NODES), AZ: new Int16Array(NODES), // where each node looks before the head turns, Q12
    DX: new Int16Array(NODES), DY: new Int16Array(NODES), DZ: new Int16Array(NODES), // and after
    S: new Int32Array(NODES), L: new Int32Array(NODES), A: new Int32Array(NODES), B: new Int32Array(NODES), // how far it sees, how light it is there, and two phases of the paint
    lens: -1, ph: new Uint32Array(CLOCKS), k: new Int32Array(4), z: 0, slide: 0, blow: 0, acc: 0,
  };
  for (let i = 0; i < CLOCKS; i++) s.ph[i] = rnd32();
  s.z = rnd32() >>> 8;
  return s;
}
const swing = (s, i, by) => (fine(s.ph[i] >>> 16) * by) >> 14;

// how often the paint turns in a turn of the maze, Q8, across the way ahead and along it. Planets take more stripes, and in the canyon the stripes run nearly along the way.
// A narrow burrow takes three times as many.
const extra = (o) => Math.max(0, (o >> 7) - 1024);
const tight = (k, o) => 512 + (Math.max(0, k) >> 8) + extra(o);
const lane = (k, o) => 512 + (k > 0 ? k >> 8 : (k * 360) >> 16) + extra(o);

function step(s, want) {
  const { ph, k } = s;
  for (let i = 0; i < CLOCKS; i++) ph[i] += RATE[i];
  for (let i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 3;
  s.blow -= (s.blow + 63) >> 6;
  const go = 5000 + (s.blow >> 2); // 16ths
  s.z = (s.z + go) & 0xfffff;
  s.slide = (s.slide + 160 + (((go >> 4) * lane(k[0], k[1])) >> 8)) & 0xffff;
}

// the maze: a mix of the gyroid and one other surface, solid where the sum is over a height
let GY = 256, PL = 0, CA = 0, high = 0, zed = 0;
let hitS = 0, hitL = 0, hitA = 0, hitB = 0, slide = 0, lines = 512, along = 512, clear = 256, far = 150000;
function deep(X, Y, Z) {
  const a = (X >> 6) & 1023, b = (Y >> 6) & 1023, c = (Z >> 6) & 1023;
  const cx = SIN[a + 256], cy = SIN[b + 256], cz = SIN[c + 256];
  let g = 0;
  if (GY) g = ((SIN[b] * cz + SIN[c] * SIN[a] - cx * cy) >> 14) * GY;
  if (PL) g += (cz - cx - cy) * PL;
  if (CA) g += (((cy * cz) >> 17) - ((cx * 3) >> 1)) * CA;
  return (g >> 8) - high;
}
// one ray from s on: where it lands, how light it is there and what is painted there
function ray(dx, dy, dz, s) {
  let X = 0, Y = 0, Z = 0, g = 0;
  for (let i = 0; i < 24; i++) {
    X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12;
    g = deep(X, Y, zed + Z);
    if (g > -300 || s >= far) break;
    s += ((-g * 160) >> 8) + 60;
  }
  if (s >= far) {
    hitS = s, hitL = 0, hitA = (((X + Y) * lines + Z * along) >> 8) + slide, hitB = ((X - Y) * 5) >> 1;
    return;
  }
  const a = (X >> 6) & 1023, b = (Y >> 6) & 1023, c = ((zed + Z) >> 6) & 1023;
  const sx = SIN[a], sy = SIN[b], sz = SIN[c], cx = SIN[a + 256], cy = SIN[b + 256], cz = SIN[c + 256];
  let nx = 0, ny = 0, nz = 0; // the way the wall faces, Q12
  if (GY) nx = ((sx * cy + sz * cx) >> 16) * GY, ny = ((cx * sy + cy * cz) >> 16) * GY, nz = ((cz * sx - sy * sz) >> 16) * GY;
  if (PL) nx += (sx >> 2) * PL, ny += (sy >> 2) * PL, nz -= (sz >> 2) * PL;
  if (CA) nx += ((sx * 3) >> 3) * CA, ny -= ((cz * sy) >> 19) * CA, nz -= ((sz * cy) >> 19) * CA;
  nx >>= 8, ny >>= 8, nz >>= 8;
  const to = (nx * dx + ny * dy + nz * dz) >> 12;
  g += ((nx * (X & 63) + ny * (Y & 63) + nz * ((zed + Z) & 63)) * 25) >> 16; // what the table left out
  // the wall is a little further on than the ray was carried, or the ray slid along it till it was out of steps, and that is its rim
  const more = to > 200 ? Math.max(-(s >> 1), Math.trunc((clip(g, -32768, 32768) * -2607) / to)) : 0, rim = g <= -300 && (to <= 200 || more > s >> 2);
  if (!rim) s += more, X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12;
  hitS = s;
  hitA = (((X + Y) * lines + Z * along) >> 8) + slide;
  hitB = ((X - Y) * 5) >> 1;
  // the square of the cosine between it and the ray, for the lamp is at the eye
  const t = to * to, nn = nx * nx + ny * ny + nz * nz + 1, h = Math.clz32(nn);
  const face = rim ? 44 : FACE[Math.min(256, (((t << (h - 1)) >>> 20) * OVER[((nn << h) >>> 21) & 1023]) >> 17)];
  hitL = (((face * FOG[Math.min(159, ((s >> 10) * clear) >> 8)]) >> 8) * clip((far - s) >> 6, 0, 255)) >> 8; // and the last of it fades out where the rays end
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
let wide = 0;
// where every node looks: the further from the middle, the further round
function grind(s, lens) {
  if (s.lens === lens) return;
  s.lens = lens;
  for (let j = 0, n = 0; j < NY; j++) for (let i = 0; i < NX; i++, n++) {
    const th = (REACH[n] * lens) >> 8, r = (fine(th) * PART[n]) >> 14;
    s.AX[n] = ((i * 32 - 504) * r) >> 8;
    s.AY[n] = ((j * 32 - 1016) * r) >> 8;
    s.AZ[n] = fine(th + 16384) >> 2;
  }
}

export function draw(display, params) {
  const s = params.st, { AX, AY, AZ, DX, DY, DZ, S, L, A, B, ph } = s;
  const k1 = (s.k[0] + 128) >> 8, k3 = (s.k[2] + 128) >> 8, k4 = (s.k[3] + 128) >> 8;
  const blown = Math.min(256, s.blow >> 7), k2 = ((((s.k[1] + 128) >> 8) * (256 - blown)) >> 8);
  PL = Math.max(0, k1), CA = Math.max(0, -k1), GY = 256 - PL - CA;
  high = (GY * line(k2, 22400, 3900, -9500) + PL * line(k2, 40000, 24000, 6000) + CA * line(k2, 22000, 4000, -9000)) >> 8;
  zed = (s.z >> 4) & 0xffff, slide = s.slide, lines = tight(s.k[0], s.k[1]), along = lane(s.k[0], s.k[1]), far = 150000 - Math.max(0, 512 - k2) * 96, clear = 256 - ((abs(k1) * 90) >> 8);
  // the lens: how far round it sees at the end of the panel, 65536ths of a turn to 16 LEDs
  const lens = 2600 + Math.trunc(((k4 - 15) * (k4 < 15 ? 1500 : 4100)) / (k4 < 15 ? 271 : 241));
  grind(s, lens);
  // the head turns
  const roll = (ph[0] >>> 16) + swing(s, 1, 6000), still = 256 - ((CA * 5) >> 3), yaw = swing(s, 2, (4400 * still) >> 8), nod = swing(s, 3, (5200 * still) >> 8);
  const cr = fine(roll + 16384), sr = fine(roll), cy = fine(yaw + 16384), sy = fine(yaw), cp = fine(nod + 16384), sp = fine(nod);
  const crsy = (cr * sy) >> 14, srsy = (sr * sy) >> 14;
  const m0 = (cr * cy) >> 14, m1 = -((sr * cy) >> 14), m2 = sy;
  const m3 = (sr * cp - crsy * sp) >> 14, m4 = (cr * cp + srsy * sp) >> 14, m5 = (cy * sp) >> 14;
  const m6 = (-crsy * cp - sr * sp) >> 14, m7 = (srsy * cp - cr * sp) >> 14, m8 = (cy * cp) >> 14;
  for (let n = 0; n < NODES; n++) {
    const a = AX[n], b = AY[n], c = AZ[n];
    DX[n] = (a * m0 + b * m1 + c * m2) >> 14;
    DY[n] = (a * m3 + b * m4 + c * m5) >> 14;
    DZ[n] = (a * m6 + b * m7 + c * m8) >> 14;
  }
  // the thick rays: each goes on while there is room in the air for its whole width
  const half = (lens * 600) >> 12; // Q12 of a radian
  for (let v = 0; v < BY; v++) for (let u = 0; u < BX; u++) {
    const m = (v * 4 + 2) * NX + u * 4 + 2, dx = DX[m], dy = DY[m], dz = DZ[m];
    let z = 1000;
    for (let i = 0; i < 8; i++) {
      const g = deep((dx * z) >> 12, (dy * z) >> 12, zed + ((dz * z) >> 12)), room = ((-g * 94) >> 8) - ((z * half) >> 12);
      if (room < 700 || z >= far) break;
      z += room;
    }
    // the four nodes each way of the block, and at the end of the panel one more
    const i1 = u === BX - 1 ? 5 : 4, j1 = v === BY - 1 ? 5 : 4;
    for (let j = 0; j < j1; j++) for (let i = 0; i < i1; i++) {
      const n = (v * 4 + j) * NX + u * 4 + i;
      ray(DX[n], DY[n], DZ[n], z);
      S[n] = hitS, L[n] = hitL, A[n] = hitA, B[n] = hitB;
    }
  }
  // the paint: how much of each phase, and how much more than half of the wall it takes
  const dots = Math.max(0, k3), pa = 256 - (dots >> 1), pb = dots >> 1, bare = Math.max(0, 512 - k2), more = (k3 < 0 ? -k3 * 80 : -k3 * 10) + bare * 40 + 1500;
  const paint = (a, b, per) => {
    const v = ((cos(a) * pa + (pb ? cos(b) * pb : 0)) >> 8) + more;
    return clip(((v * per) >> 14) + 4, 0, 8) * LIGHTS;
  };
  const turn = (lens * 200) >> 6; // how fast the paint turns from node to node, by how far off the wall is
  for (let j = 0; j < 64; j++) for (let i = 0, n = j * NX; i < 32; i++, n++) {
    const s0 = S[n], s1 = S[n + 1], s2 = S[n + NX], s3 = S[n + NX + 1];
    const near = Math.min(s0, s1, s2, s3), last = Math.max(s0, s1, s2, s3);
    if (near >= far) continue;
    const a0 = A[n], b0 = B[n], l0 = L[n];
    if (last - near < (near >> 2) + 1500) {
      const a1 = A[n + 1] - a0, a2 = A[n + NX] - a0, a3 = A[n + NX + 1] - a0, b1 = B[n + 1] - b0, b2 = B[n + NX] - b0, b3 = B[n + NX + 1] - b0;
      const l1 = L[n + 1], l2 = L[n + NX], l3 = L[n + NX + 1];
      const slope = Math.max(abs(a1), abs(a2)) + (Math.min(abs(a1), abs(a2)) >> 1), per = PER[Math.min(1023, slope >> 5)];
      const c0 = COL[paint(a0, b0, per) + (l0 >> 1)], c1 = COL[paint(a0 + (a1 >> 1), b0 + (b1 >> 1), per) + ((l0 + l1) >> 2)];
      const c2 = COL[paint(a0 + (a2 >> 1), b0 + (b2 >> 1), per) + ((l0 + l2) >> 2)], c3 = COL[paint(a0 + ((a1 + a2 + a3) >> 2), b0 + ((b1 + b2 + b3) >> 2), per) + ((l0 + l1 + l2 + l3) >> 3)];
      if (c0) display.setPixel(i * 2, j * 2, c0 >> 16, (c0 >> 8) & 255, c0 & 255);
      if (c1) display.setPixel(i * 2 + 1, j * 2, c1 >> 16, (c1 >> 8) & 255, c1 & 255);
      if (c2) display.setPixel(i * 2, j * 2 + 1, c2 >> 16, (c2 >> 8) & 255, c2 & 255);
      if (c3) display.setPixel(i * 2 + 1, j * 2 + 1, c3 >> 16, (c3 >> 8) & 255, c3 & 255);
      continue;
    }
    // the edge of something with more behind it: these LEDs each send their own ray
    for (let q = 0; q < 4; q++) {
      if (q) {
        const w = n + (q & 1) + (q >> 1) * NX;
        ray((DX[n] + DX[w]) >> 1, (DY[n] + DY[w]) >> 1, (DZ[n] + DZ[w]) >> 1, near - (near >> 4));
      } else hitS = s0, hitL = l0, hitA = a0, hitB = b0;
      const per = PER[Math.min(1023, ((hitS >> 8) * turn) >> 13)];
      const c = COL[paint(hitA, hitB, per) + (hitL >> 1)];
      if (c) display.setPixel(i * 2 + (q & 1), j * 2 + (q >> 1), c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
