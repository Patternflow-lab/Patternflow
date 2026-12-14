// ===== Patternflow pattern =====
// Title:   Serpentine
// Family:  serpentine
// Idea:    Silk sewn along two wands is swung round a dancer so the cloth follows each wand a little late and the air holds it up: swung in mirrored circles it opens into a lily over her head, beaten together it lifts as wings, turned the same way round it winds into a spiral, and lamps at the foot of the stage colour every fold it throws.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Loie Fuller's Serpentine Dance (1891-92), a skirt of silk lifted on wands under coloured stage light; the silk here is a tension-only Verlet mesh, original code, pattern round 494.
// Round:   494
// ===============================
// @matrix 64x128
// @knobs Figure=-1..1, Wands=0..4, Drape=-1..1, Lamps=-1..1
//
// Knob 1: Figure. What the wands draw. At -1 they beat up and down together and the silk lifts as a pair of wings; at the opening they sweep mirrored circles that tip forward at the top, so the silk opens into a cup over the dancer like a lily; at 1 both turn the same way round her and the skirt winds into a spiral. The dancer wanders a little either side of it on her own.
// Knob 2: Wands. How far along the silk the wands reach: at 0 she holds it by the hands alone and most of it hangs and swings below them, at the opening the wands run half way to the hem, at 4 they run to the hem and the whole circle of silk is carried.
// Knob 3: Drape. How heavy the silk is. At -1 thin gauze that the air holds up for seconds, ripples at every turn and lets the lamps through, so it glows faintly whichever way it faces; at the opening China silk; at 1 heavy satin that swings in long arcs, drops straight when the wands stop and throws back a sheen where it faces a lamp.
// Knob 4: Lamps. Where the three lamps stand: at -1 under a glass floor and in under her, lighting the silk from below so its lowest folds burn; at the opening low at the sides of the stage; at 1 high in the flies, so the tops of the folds catch the light and the hem goes dark.
//
// What the picture is. A dark stage seen from the stalls, with a glossy floor along the bottom that mirrors what is above it. A dancer stands in the middle, hidden in a circle of silk 144 LEDs across that hangs from her neck, with a wand sewn into it along each side. She swings the wands and the silk follows them through the air, so the picture is the silk alone: sheets that lift, fold over and fall. As she dances she turns to either side, crosses the stage and rises onto her toes or sinks. It is lit by three lamps, one in front of her and one at either side, each brought up and down on its own cue. Their gels are of one colour, the side lamps a little either side of the front one round the colour wheel, and they creep round the wheel and every minute or so cross 30 to 60 degrees further together, so over four minutes the whole silk turns from red through amber and green to blue and violet; silk seen edge on, or lying in several layers, glows brightest. The side lamps also wash the black cloth behind her in their two colours, a band that drifts up and down. Every minute or so she lets the wands down for a few seconds and the silk falls round her before she lifts it again, sometimes turning the other way.
// The model. Everything is integers, positions in 1024ths of an LED, and the silk moves 30 steps a second; a frame between two steps carries it on by its own speed. The silk is a polar mesh, 36 spokes by 11 rings, held at the neck ring and pulled toward the wand along two opposite spokes. Each step moves every free knot by Verlet with air drag and gravity, takes away part of its speed across the cloth (the air the silk pushes on), then twice over shortens every link that is longer than its length and never pushes a slack one apart, so the silk can bunch into folds. A frame lights each knot by the three lamps through its normal and lays each mesh cell down, at half the panel's resolution, as points no more than three LEDs apart, each carrying the light of a piece of silk of the cell's size, so the light a cell sends out stays the same however it turns; the panel reads that half-size picture back through a linear blend.

const W = 64;
const H = 128;
const TW = 32; // the light is gathered at half size
const TH = 64;
const TICK = 33333; // microseconds a step, 30 a second
const NA = 36; // spokes
const NR = 11; // rings, the neck ring first
const N = NA * NR;
const ONE = 1024; // an LED
const R0 = 3 * ONE; // the neck ring's radius
const DR = 7066; // between rings, 6.9 LEDs, so the silk is 72 LEDs from neck to hem
const RH = 2; // the ring where the hand holds the wand
const FY = 121; // the floor's first row
const YMAX = FY * ONE - 512; // lowest a knot goes
const NECKY = 52 * ONE; // her neck, as she stands, and she rises and sinks 7 LEDs either side of it
const ITER = 2; // passes over the links a step
const PRE = 150; // steps before the first frame
const AMB = 260; // light the silk scatters whatever way it faces, of 4096
const LIM = 200 * ONE; // nothing goes further than this from the panel
const VMAX = 32 * ONE; // nor faster than this a step
const NT = 2048;

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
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
const S = (a) => SIN[a & 4095];
const C = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  if (n <= 0) return 0;
  let res = 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1);
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// links: the length round each ring between spokes, and 2^32 over its square, so a step needs no division;
// and the area a cell of each ring stands for
const LC = new Int32Array(NR);
const KC = new Int32Array(NR);
const QA = new Int32Array(NR);
for (let r = 0; r < NR; r++) {
  LC[r] = (((R0 + r * DR) * 6434) / (ONE * NA)) | 0;
  KC[r] = r > 0 ? Math.floor(4294967296 / (LC[r] * LC[r])) : 0;
  QA[r] = (((R0 + r * DR + (DR >> 1)) * 256) / (R0 + (NR - 1) * DR)) | 0;
}
const KR = Math.floor(4294967296 / (DR * DR));
// a spoke's angle
const SPOKE = new Int32Array(NA);
for (let a = 0; a < NA; a++) SPOKE[a] = ((a * 4096) / NA) | 0;
// lamp light by the square of the distance in LEDs over 16: the fall in Q12, and the fall over the distance in 256ths
const FL = new Int32Array(NT);
const FD4 = new Int32Array(NT);
{
  const D2 = 1764; // falls to half at 42 LEDs
  for (let i = 0; i < NT; i++) {
    const d2 = i * 16 + 8;
    FL[i] = ((4096 * D2) / (D2 + d2)) | 0;
    FD4[i] = (((FL[i] * 4096) / isqrt(d2 * 256)) | 0) >> 4;
  }
}
// tone: 255 (1 - e^(-i/104)), built by repeated multiplication in integers
const TONE = new Uint8Array(4096);
{
  let e = 1048576;
  for (let i = 0; i < 4096; i++) {
    TONE[i] = Math.floor((255 * (1048576 - e) + 524288) / 1048576);
    e -= (e / 104) | 0;
  }
}
// the tone over the light at the top of each step of it, 2^22nds, so a frame needs no division
const TK = new Int32Array(4096);
for (let i = 1; i < 4096; i++) TK[i] = Math.floor((TONE[i] * 4194304) / (i * 1024 + 1023));
const INV = new Int32Array(80);
for (let n = 1; n < 80; n++) INV[n] = (65536 / n) | 0;
// where the j-th of n points falls along an edge, 4096ths
const FR = new Int32Array(81);
for (let n = 1; n <= 8; n++) for (let j = 0; j < n; j++) FR[n * 9 + j] = (((2 * j + 1) << 11) / n) | 0;

// the colour wheel the gels are cut from: red, amber, green, teal, blue, violet, and back to red
const WHEEL = [
  [255, 50, 20],
  [255, 160, 20],
  [130, 235, 40],
  [20, 210, 200],
  [50, 90, 255],
  [190, 40, 255],
];
// a colour at h, 4096ths of the way round the wheel, into LCOL at o, times the lamp's level
function gelAt(h, lv, o) {
  const p = (h & 4095) * 6;
  const k = p >> 12;
  const u = p & 4095;
  const a = WHEEL[k];
  const b = WHEEL[k === 5 ? 0 : k + 1];
  for (let c = 0; c < 3; c++) LCOL[o + c] = (((a[c] * (4096 - u) + b[c] * u) >> 12) * lv) >> 12;
}

const ACC = new Uint32Array(TW * TH * 3);
const LIT = new Uint8Array(TH);
const LX0 = new Int32Array(TH); // the half-size columns each row was touched in
const LX1 = new Int32Array(TH);
const RB = new Int32Array(TW * 3); // a blended row of the half-size light
const RM = new Int32Array(TW * 3); // and the row the floor mirrors
const HEAD = new Int32Array(11 * 9 * 3);
const NX_ = new Int32Array(N); // normals, Q12
const NY_ = new Int32Array(N);
const NZ_ = new Int32Array(N);
const EX = new Int32Array(N); // where a frame draws the knots
const EY = new Int32Array(N);
const EZ = new Int32Array(N);
const CR = new Int32Array(N * 3); // a knot's light
const LP = new Int32Array(9); // lamp places, LEDs
const LCOL = new Int32Array(9); // lamp colours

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
    init: false,
    seed: 1,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    ph: 0, // the dance, 2^28ths of a turn
    pv: 0, // the turn round her, 2^28ths
    om: 6000000, // the dance's speed, 2^28ths of a turn a step
    omT: 6000000,
    fig: 0, // her own way either side of Figure, 4096ths
    figT: 0,
    amp: 4096, // how wide she swings, 4096ths
    ampT: 4096,
    trav: 0, // where she stands, 1024ths of an LED from the middle
    travT: 0,
    yaw: 0, // which way she faces, 4096ths of a turn from the stalls
    yawT: 0,
    ny: NECKY, // her neck's height
    nyT: NECKY,
    skew: 0, // how far her left arm runs behind her right, 4096ths of a turn
    skewT: 0,
    nextT: 0, // steps until she picks new aims
    e: 4096, // 0 with the wands down at rest, 4096 dancing
    eT: 4096,
    restT: 0, // steps to the next rest
    hold: 0, // steps left at rest
    vdir: 1, // which way she turns
    rest: 1300, // where the wands rest, 4096ths of a turn from straight down
    hue: 0, // where the gels stand on the wheel, of 65536, and where they are going; only ever forward
    hueT: 0,
    huet: 0, // steps to the next cue
    off: new Int32Array(2), // how far round the wheel each side lamp stands from the front one, of 4096,
    offT: new Int32Array(2), // where it is going
    offt: new Int32Array(2), // and steps to its next cue
    lv: new Int32Array(3), // each lamp's level, of 4096, and where it is going
    lvT: new Int32Array(3),
    lt: new Int32Array(3), // steps until it goes somewhere else
    wash: 0, // how far the wash on the cloth behind her stands from the lamps, LEDs in 1024ths
    washT: 0,
    washt: 0,
    x: new Int32Array(N),
    y: new Int32Array(N),
    z: new Int32Array(N),
    px: new Int32Array(N),
    py: new Int32Array(N),
    pz: new Int32Array(N),
    tx: new Int32Array(NR * 2), // where the wands pull, by ring, right then left
    ty: new Int32Array(NR * 2),
    tz: new Int32Array(NR * 2),
    tw: new Int32Array(NR), // how hard, of 256
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// her aims: how fast, which way of the figure, how wide, where she stands
function aim(st) {
  st.omT = 5000000 + rndInt(st, 2000000);
  st.figT = rndInt(st, 4801) - 2400;
  st.ampT = 2600 + rndInt(st, 2101);
  st.travT = (rndInt(st, 37) - 18) * ONE;
  st.yawT = rndInt(st, 1801) - 900;
  st.nyT = NECKY + (rndInt(st, 15) - 7) * ONE;
  st.skewT = rndInt(st, 1025) - 512;
  st.nextT = 90 + rndInt(st, 181);
}

// the way a wand points, Q14, x out to its own side, y up, z toward us
const DV = new Int32Array(3);
function wandDir(st, side) {
  const f = clamp(st.k1 + st.fig, -4096, 4096);
  const pa = (st.ph >> 16) + (side > 0 ? 0 : st.skew);
  const sp = S(pa);
  const cp = C(pa);
  const s2 = S(pa * 2);
  const amp = st.amp;
  // wings: both beat up and down
  const wa = 1200 + ((((720 * amp) >> 12) * sp) >> 14);
  const wb = (163 * s2) >> 14;
  const x1 = (S(wa) * C(wb)) >> 14;
  const y1 = -((C(wa) * C(wb)) >> 14);
  const z1 = S(wb);
  // lily: mirrored circles tipped forward at the top
  const la = 1560 + ((((560 * amp) >> 12) * sp) >> 14);
  const lb = (((587 * amp) >> 12) * cp) >> 14;
  const x2 = (S(la) * C(lb)) >> 14;
  const y2 = -((C(la) * C(lb)) >> 14);
  const z2 = S(lb);
  // spiral: both round her the same way, held up and out
  const al = ((st.pv >> 16) + (side > 0 ? 0 : 2048)) & 4095;
  const th = 1369;
  const x3 = side * ((S(th) * C(al)) >> 14);
  const y3 = -C(th);
  const z3 = (S(th) * S(al)) >> 14;
  let dx;
  let dy;
  let dz;
  if (f <= 0) {
    const u = f + 4096;
    dx = (x1 * (4096 - u) + x2 * u) >> 12;
    dy = (y1 * (4096 - u) + y2 * u) >> 12;
    dz = (z1 * (4096 - u) + z2 * u) >> 12;
  } else {
    dx = (x2 * (4096 - f) + x3 * f) >> 12;
    dy = (y2 * (4096 - f) + y3 * f) >> 12;
    dz = (z2 * (4096 - f) + z3 * f) >> 12;
  }
  // at rest the wands hang down and a little out
  const e = st.e;
  dx = (dx * e + S(st.rest) * (4096 - e)) >> 12;
  dy = (dy * e - C(st.rest) * (4096 - e)) >> 12;
  dz = (dz * e) >> 12;
  const nl = isqrt(dx * dx + dy * dy + dz * dz);
  if (nl === 0) {
    DV[0] = 16384;
    DV[1] = 0;
    DV[2] = 0;
    return;
  }
  DV[0] = ((dx * 16384) / nl) | 0;
  DV[1] = ((dy * 16384) / nl) | 0;
  DV[2] = ((dz * 16384) / nl) | 0;
}

function targets(st) {
  const nx = 32 * ONE + st.trav;
  const yaw = st.yaw;
  const cy = C(yaw);
  const sy = S(yaw);
  // the neck ring, turned with her
  for (let a = 0; a < NA; a++) {
    st.x[a] = nx + ((R0 * C(SPOKE[a] + yaw)) >> 14);
    st.y[a] = st.ny;
    st.z[a] = (R0 * S(SPOKE[a] + yaw)) >> 14;
  }
  // the wands, from the shoulders
  const reach = DR + ((st.k2 * 9 * (DR >> 4)) >> 9); // one ring at 0, ten at 4
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? 1 : -1;
    wandDir(st, side);
    // her shoulder and the wand, turned the way she faces
    const shx = nx + ((side * 5 * ONE * cy) >> 14);
    const shy = st.ny + 2 * ONE;
    const shz = (side * 5 * ONE * sy) >> 14;
    const wx = side * DV[0];
    const rx = (wx * cy - DV[2] * sy) >> 14;
    const rz = (wx * sy + DV[2] * cy) >> 14;
    for (let r = RH; r < NR; r++) {
      const L = (r - RH + 1) * DR;
      const k = s * NR + r;
      st.tx[k] = shx + ((rx * L) >> 14);
      st.ty[k] = shy - ((DV[1] * L) >> 14);
      st.tz[k] = shz + ((rz * L) >> 14);
    }
  }
  for (let r = 0; r < NR; r++) {
    st.tw[r] = r < RH ? 0 : clamp((((reach - (r - RH) * DR) * 256) / DR) | 0, 0, 256);
  }
}

function pin(st) {
  for (let s = 0; s < 2; s++) {
    const a = s === 0 ? 0 : NA >> 1;
    for (let r = RH; r < NR; r++) {
      const w = st.tw[r];
      if (w === 0) continue;
      const i = r * NA + a;
      const k = s * NR + r;
      st.x[i] += ((st.tx[k] - st.x[i]) * w) >> 8;
      st.y[i] += ((st.ty[k] - st.y[i]) * w) >> 8;
      st.z[i] += ((st.tz[k] - st.z[i]) * w) >> 8;
    }
  }
}

// a knot's normal from its neighbours round and along its spoke, Q12, its length taken without a root
function normalAt(st, a, r) {
  const i = r * NA + a;
  const al = r * NA + (a > 0 ? a - 1 : NA - 1);
  const ar = r * NA + (a < NA - 1 ? a + 1 : 0);
  const ru = (r > 0 ? r - 1 : r) * NA + a;
  const rd = (r < NR - 1 ? r + 1 : r) * NA + a;
  const ex = clamp(st.x[ar] - st.x[al], -16384, 16384);
  const ey = clamp(st.y[ar] - st.y[al], -16384, 16384);
  const ez = clamp(st.z[ar] - st.z[al], -16384, 16384);
  const fx = clamp(st.x[rd] - st.x[ru], -16384, 16384);
  const fy = clamp(st.y[rd] - st.y[ru], -16384, 16384);
  const fz = clamp(st.z[rd] - st.z[ru], -16384, 16384);
  let nx = ey * fz - ez * fy;
  let ny = ez * fx - ex * fz;
  let nz = ex * fy - ey * fx;
  let ax = nx < 0 ? -nx : nx;
  let ay = ny < 0 ? -ny : ny;
  let az = nz < 0 ? -nz : nz;
  const m = ax > ay ? (ax > az ? ax : az) : ay > az ? ay : az;
  if (m === 0) {
    NX_[i] = 0;
    NY_[i] = 0;
    NZ_[i] = 4096;
    return;
  }
  // bring the largest part to 14 bits
  const b = 32 - Math.clz32(m);
  if (b > 14) {
    nx >>= b - 14;
    ny >>= b - 14;
    nz >>= b - 14;
    ax >>= b - 14;
    ay >>= b - 14;
    az >>= b - 14;
  } else if (b < 14) {
    nx <<= 14 - b;
    ny <<= 14 - b;
    nz <<= 14 - b;
    ax <<= 14 - b;
    ay <<= 14 - b;
    az <<= 14 - b;
  }
  // the length: the largest part, 11/32 of the middle one and 1/4 of the least
  let hi = ax;
  let mid = ay;
  let lo = az;
  if (mid > hi) {
    const t = hi;
    hi = mid;
    mid = t;
  }
  if (lo > hi) {
    const t = hi;
    hi = lo;
    lo = t;
  }
  if (lo > mid) {
    const t = mid;
    mid = lo;
    lo = t;
  }
  const len = hi + ((mid * 11) >> 5) + (lo >> 2);
  const inv = (268435456 / len) | 0;
  NX_[i] = (nx * inv) >> 16;
  NY_[i] = (ny * inv) >> 16;
  NZ_[i] = (nz * inv) >> 16;
}

function link(st, i, j, L2, K, fixI) {
  const dx = clamp(st.x[j] - st.x[i], -16384, 16384);
  const dy = clamp(st.y[j] - st.y[i], -16384, 16384);
  const dz = clamp(st.z[j] - st.z[i], -16384, 16384);
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 <= L2) return;
  // the share of the stretch to take up, Q11: (d² - L²) / 2L², at most a half
  const f = Math.min(1024, (((d2 - L2) >> 12) * K) >> 10);
  if (fixI) {
    st.x[j] -= (dx * f) >> 11;
    st.y[j] -= (dy * f) >> 11;
    st.z[j] -= (dz * f) >> 11;
    return;
  }
  const hx = (dx * f) >> 12;
  const hy = (dy * f) >> 12;
  const hz = (dz * f) >> 12;
  st.x[i] += hx;
  st.y[i] += hy;
  st.z[i] += hz;
  st.x[j] -= hx;
  st.y[j] -= hy;
  st.z[j] -= hz;
}

function step(st) {
  // her aims and her rests
  if (--st.nextT <= 0) aim(st);
  if (st.hold > 0) {
    if (--st.hold === 0) {
      st.eT = 4096;
      st.restT = 1050 + rndInt(st, 1351);
    }
  } else if (--st.restT <= 0) {
    st.eT = 0;
    st.rest = 500 + rndInt(st, 1101);
    st.hold = 75 + rndInt(st, 91);
    st.restT = 1 << 30;
    if (rndInt(st, 2) === 0) st.vdir = -st.vdir;
  }
  st.om += (st.omT - st.om) >> 6;
  st.fig += (st.figT - st.fig) >> 7;
  st.amp += (st.ampT - st.amp) >> 7;
  st.trav += (st.travT - st.trav) >> 8;
  st.yaw += (st.yawT - st.yaw) >> 7;
  st.ny += (st.nyT - st.ny) >> 8;
  st.skew += (st.skewT - st.skew) >> 7;
  st.e += (st.eT - st.e) >> 5;
  st.ph = (st.ph + st.om) & 0xfffffff;
  st.pv = (st.pv + st.vdir * ((st.om * 13) >> 4)) & 0xfffffff;
  for (let l = 0; l < 3; l++) {
    // each lamp is brought up or down on its own cue
    if (--st.lt[l] <= 0) {
      st.lvT[l] = 1300 + rndInt(st, 2797);
      st.lt[l] = 120 + rndInt(st, 301);
    }
    st.lv[l] += (st.lvT[l] - st.lv[l]) >> 6;
  }
  // the gels creep round the wheel, and on a cue all three cross 30 to 60 degrees further together;
  // about two thirds of a turn in four minutes, so no colour comes back within them
  st.hueT = (st.hueT + 3) & 0xffff;
  if (--st.huet <= 0) {
    st.hueT = (st.hueT + 5461 + rndInt(st, 5462)) & 0xffff;
    st.huet = 1500 + rndInt(st, 1201);
  }
  // and each side lamp moves nearer the front one or further round on cues of its own
  for (let i = 0; i < 2; i++) {
    if (--st.offt[i] <= 0) {
      st.offT[i] = 683 + rndInt(st, 1366);
      st.offt[i] = 240 + rndInt(st, 301);
    }
    st.off[i] += (st.offT[i] - st.off[i]) >> 6;
  }
  st.hue = (st.hue + (((st.hueT - st.hue) & 0xffff) >> 6)) & 0xffff;
  if (--st.washt <= 0) {
    st.washT = (rndInt(st, 61) - 30) * ONE;
    st.washt = 150 + rndInt(st, 301);
  }
  st.wash += (st.washT - st.wash) >> 6;

  targets(st);
  // weight and air, by Drape: gauze at -1, satin at 1
  const k3 = st.k3;
  const drag = 371 - ((k3 * 175) >> 12); // of 4096 a step
  const grav = 52 + ((k3 * 44) >> 12); // 1024ths of an LED a step a step
  const cn = 2695 - ((k3 * 1050) >> 12); // speed across the cloth taken away, of 4096
  for (let i = NA; i < N; i++) {
    let vx = st.x[i] - st.px[i];
    let vy = st.y[i] - st.py[i];
    let vz = st.z[i] - st.pz[i];
    vx = clamp(vx - ((vx * drag) >> 12), -VMAX, VMAX);
    vy = clamp(vy - ((vy * drag) >> 12), -VMAX, VMAX);
    vz = clamp(vz - ((vz * drag) >> 12), -VMAX, VMAX);
    st.px[i] = st.x[i];
    st.py[i] = st.y[i];
    st.pz[i] = st.z[i];
    st.x[i] = clamp(st.x[i] + vx, -LIM, LIM);
    st.y[i] = clamp(st.y[i] + vy + grav, -LIM, LIM);
    st.z[i] = clamp(st.z[i] + vz, -LIM, LIM);
  }
  // the air the silk pushes on; the normals also light the next frames
  for (let r = 0; r < NR; r++) {
    for (let a = 0; a < NA; a++) normalAt(st, a, r);
  }
  for (let i = NA; i < N; i++) {
    const vx = st.x[i] - st.px[i];
    const vy = st.y[i] - st.py[i];
    const vz = st.z[i] - st.pz[i];
    const vn = (vx * NX_[i] + vy * NY_[i] + vz * NZ_[i]) >> 12;
    const dv = (vn * cn) >> 12;
    st.x[i] -= (dv * NX_[i]) >> 12;
    st.y[i] -= (dv * NY_[i]) >> 12;
    st.z[i] -= (dv * NZ_[i]) >> 12;
  }
  pin(st);
  const dr2 = DR * DR;
  for (let it = 0; it < ITER; it++) {
    for (let r = 0; r < NR; r++) {
      const lc2 = LC[r] * LC[r];
      const kc = KC[r];
      const row = r * NA;
      for (let a = 0; a < NA; a++) {
        const i = row + a;
        if (r > 0) link(st, i, a < NA - 1 ? i + 1 : row, lc2, kc, false);
        if (r + 1 < NR) link(st, i, i + NA, dr2, KR, r === 0);
      }
    }
    pin(st);
  }
  for (let i = NA; i < N; i++) {
    if (st.y[i] > YMAX) {
      st.y[i] = YMAX;
      st.px[i] = st.x[i] - ((st.x[i] - st.px[i]) >> 1);
      st.pz[i] = st.z[i] - ((st.z[i] - st.pz[i]) >> 1);
    }
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.ph = next(st) & 0xfffffff;
  st.pv = next(st) & 0xfffffff;
  for (let l = 0; l < 3; l++) {
    st.lv[l] = st.lvT[l] = 2600 + rndInt(st, 1497);
    st.lt[l] = 150 + rndInt(st, 451);
  }
  st.hue = st.hueT = rndInt(st, 65536);
  st.huet = 1500 + rndInt(st, 1201);
  for (let i = 0; i < 2; i++) {
    st.off[i] = st.offT[i] = 683 + rndInt(st, 1366);
    st.offt[i] = 240 + rndInt(st, 301);
  }
  st.vdir = rndInt(st, 2) === 0 ? 1 : -1;
  aim(st);
  st.om = st.omT;
  st.fig = st.figT;
  st.amp = st.ampT;
  st.trav = st.travT;
  st.yaw = st.yawT;
  st.ny = st.nyT;
  st.skew = st.skewT;
  st.restT = 600 + rndInt(st, 1201);
  targets(st);
  for (let r = 0; r < NR; r++) {
    for (let a = 0; a < NA; a++) {
      const i = r * NA + a;
      const rr = R0 + r * 1400;
      st.x[i] = st.px[i] = 32 * ONE + st.trav + ((rr * C(SPOKE[a] + st.yaw)) >> 14);
      st.y[i] = st.py[i] = Math.min(YMAX, st.ny + r * 5200);
      st.z[i] = st.pz[i] = (rr * S(SPOKE[a] + st.yaw)) >> 14;
    }
  }
  for (let s = 0; s < PRE; s++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function lamps(st) {
  const k4 = st.k4;
  // in LEDs: all three rise together, from under the glass floor at -1 to the flies at 1
  const ly = k4 < 0 ? 84 - ((k4 * 44) >> 12) : 84 - ((k4 * 76) >> 12);
  // under the floor they also come in under her, so the light climbs the silk from its hem
  const kd = k4 < 0 ? -k4 : 0;
  LP[0] = 32;
  LP[1] = ly;
  LP[2] = 36 - ((kd * 28) >> 12);
  LP[3] = -12 + ((kd * 22) >> 12);
  LP[4] = ly;
  LP[5] = 16 - ((kd * 10) >> 12);
  LP[6] = 76 - ((kd * 22) >> 12);
  LP[7] = ly;
  LP[8] = LP[5];
  // the front lamp at the colour of the cue, the left one a little before it on the wheel, the right one after
  const h = st.hue >> 4;
  gelAt(h, st.lv[0], 0);
  gelAt(h - st.off[0], st.lv[1], 3);
  gelAt(h + st.off[1], st.lv[2], 6);
}

// carry each knot on from the last step by the part of a step since it, and light it
function lightKnots(st) {
  const fq = ((st.tacc << 8) / TICK) | 0; // of 256
  // gauze lets the lamps through whichever way it faces; satin keeps them on its face and shines
  const amb = AMB - ((st.k3 * 180) >> 12);
  const gl = st.k3 > 0 ? st.k3 : 0;
  const body = 4096 - (((st.k3 < 0 ? -st.k3 : 0) * 1400) >> 12); // and gauze is thin
  for (let i = 0; i < N; i++) {
    const ex = st.x[i] + (((st.x[i] - st.px[i]) * fq) >> 8);
    const ey = st.y[i] + (((st.y[i] - st.py[i]) * fq) >> 8);
    const ez = st.z[i] + (((st.z[i] - st.pz[i]) * fq) >> 8);
    EX[i] = ex;
    EY[i] = ey;
    EZ[i] = ez;
    const nx = NX_[i];
    const ny = NY_[i];
    const nz = NZ_[i];
    const qx = ex >> 10;
    const qy = ey >> 10;
    const qz = ez >> 10;
    let cr = 0;
    let cg = 0;
    let cb = 0;
    for (let l = 0; l < 3; l++) {
      const lx = LP[l * 3] - qx;
      const ly = LP[l * 3 + 1] - qy;
      const lz = LP[l * 3 + 2] - qz;
      const d2 = lx * lx + ly * ly + lz * lz;
      const t = Math.min(NT - 1, d2 >> 4);
      let dot = nx * lx + ny * ly + nz * lz;
      if (dot < 0) dot = -dot;
      const s = ((dot >> 6) * FD4[t]) >> 10;
      let sh = Math.min(4096, s);
      sh += (((sh * sh) >> 12) * gl) >> 12;
      const v = (FL[t] * amb + sh * (4096 - amb)) >> 12;
      cr += LCOL[l * 3] * v;
      cg += LCOL[l * 3 + 1] * v;
      cb += LCOL[l * 3 + 2] * v;
    }
    CR[i * 3] = ((cr >> 12) * body) >> 12;
    CR[i * 3 + 1] = ((cg >> 12) * body) >> 12;
    CR[i * 3 + 2] = ((cb >> 12) * body) >> 12;
  }
}

// her head above the silk, a little skin the front lamp finds, in the panel's own LEDs
function head(st) {
  const hx = 32 * ONE + st.trav;
  const hy = st.ny - 5 * ONE;
  const y0 = (hy >> 10) - 5;
  const x0 = (hx >> 10) - 4;
  // lit from the front lamp's side: from below with the lamps on the stage, from above with them in the flies
  const dir = clamp((LP[1] * ONE - hy) >> 10, -16, 16);
  for (let j = 0; j < 11; j++) {
    const dy = (((y0 + j) * ONE + 512 - hy) * 7) >> 3;
    const sh = clamp(150 + (((((y0 + j) * ONE + 512 - hy) >> 5) * dir) >> 3), 20, 256);
    for (let i = 0; i < 9; i++) {
      const dx = (x0 + i) * ONE + 512 - hx;
      const d2 = ((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) >> 4;
      const v = (clamp((((2900 - d2) * 256) / 1800) | 0, 0, 256) * sh) >> 8;
      const p = (j * 9 + i) * 3;
      HEAD[p] = v * ((LCOL[0] * 3 + 255 * 2) >> 2);
      HEAD[p + 1] = v * ((LCOL[1] * 3 + 170 * 2) >> 2);
      HEAD[p + 2] = v * ((LCOL[2] * 3 + 130 * 2) >> 2);
    }
  }
}

const oct = (dx, dy) => {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  return ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
};

// each cell as points no more than three LEDs apart, each a two by two splat into the half-size light
function layCells() {
  for (let r = 0; r + 1 < NR; r++) {
    const qa = QA[r];
    for (let a = 0; a < NA; a++) {
      const i00 = r * NA + a;
      const i10 = a < NA - 1 ? i00 + 1 : r * NA;
      const i01 = i00 + NA;
      const i11 = i10 + NA;
      // in 1024ths of a half-size cell, from its corner
      const x00 = (EX[i00] >> 1) - 512;
      const y00 = (EY[i00] >> 1) - 512;
      const x10 = (EX[i10] >> 1) - 512;
      const y10 = (EY[i10] >> 1) - 512;
      const x01 = (EX[i01] >> 1) - 512;
      const y01 = (EY[i01] >> 1) - 512;
      const x11 = (EX[i11] >> 1) - 512;
      const y11 = (EY[i11] >> 1) - 512;
      const minx = Math.min(x00, x10, x01, x11);
      const maxx = Math.max(x00, x10, x01, x11);
      const miny = Math.min(y00, y10, y01, y11);
      const maxy = Math.max(y00, y10, y01, y11);
      if (maxx < -ONE || minx >= TW * ONE || maxy < -ONE || miny >= TH * ONE) continue;
      const lu = Math.max(oct(x10 - x00, y10 - y00), oct(x11 - x01, y11 - y01));
      const lv = Math.max(oct(x01 - x00, y01 - y00), oct(x11 - x10, y11 - y10));
      const nu = clamp(((lu + 1535) * 683) >> 20, 1, 8);
      const nv = clamp(((lv + 1535) * 683) >> 20, 1, 8);
      const inv = INV[nu * nv];
      const er = (((((CR[i00 * 3] + CR[i10 * 3] + CR[i01 * 3] + CR[i11 * 3]) * qa) >> 7) * inv) >> 12) | 0;
      const eg = (((((CR[i00 * 3 + 1] + CR[i10 * 3 + 1] + CR[i01 * 3 + 1] + CR[i11 * 3 + 1]) * qa) >> 7) * inv) >> 12) | 0;
      const eb = (((((CR[i00 * 3 + 2] + CR[i10 * 3 + 2] + CR[i01 * 3 + 2] + CR[i11 * 3 + 2]) * qa) >> 7) * inv) >> 12) | 0;
      if (er + eg + eb === 0) continue;
      // a cell wholly inside needs no test at each point
      const inside = minx >= 0 && miny >= 0 && maxx < (TW - 1) * ONE && maxy < (TH - 1) * ONE;
      const iy0 = clamp(miny >> 10, 0, TH - 1);
      const iy1 = clamp((maxy >> 10) + 1, 0, TH - 1);
      const ix0 = clamp(minx >> 10, 0, TW - 1);
      const ix1 = clamp((maxx >> 10) + 1, 0, TW - 1);
      for (let y = iy0; y <= iy1; y++) {
        if (LIT[y] === 0) {
          LIT[y] = 1;
          LX0[y] = ix0;
          LX1[y] = ix1;
        } else {
          if (ix0 < LX0[y]) LX0[y] = ix0;
          if (ix1 > LX1[y]) LX1[y] = ix1;
        }
      }
      for (let j = 0; j < nv; j++) {
        const fv = FR[nv * 9 + j];
        const lx = x00 + (((x01 - x00) * fv) >> 12);
        const ly = y00 + (((y01 - y00) * fv) >> 12);
        const rx = x10 + (((x11 - x10) * fv) >> 12);
        const ry = y10 + (((y11 - y10) * fv) >> 12);
        for (let i = 0; i < nu; i++) {
          const fu = FR[nu * 9 + i];
          const sx = lx + (((rx - lx) * fu) >> 12);
          const sy = ly + (((ry - ly) * fu) >> 12);
          const ix = sx >> 10;
          const iy = sy >> 10;
          if (!inside && (ix < -1 || iy < -1 || ix >= TW || iy >= TH)) continue;
          const wx = (sx & 1023) >> 2;
          const wy = (sy & 1023) >> 2;
          // each channel split between the two rows, then each row between the two columns
          const rb = (er * wy) >> 8;
          const gb = (eg * wy) >> 8;
          const bb = (eb * wy) >> 8;
          const rt = er - rb;
          const gt = eg - gb;
          const bt = eb - bb;
          const rtr = (rt * wx) >> 8;
          const gtr = (gt * wx) >> 8;
          const btr = (bt * wx) >> 8;
          const rbr = (rb * wx) >> 8;
          const gbr = (gb * wx) >> 8;
          const bbr = (bb * wx) >> 8;
          const p = (iy * TW + ix) * 3;
          if (inside) {
            ACC[p] += rt - rtr;
            ACC[p + 1] += gt - gtr;
            ACC[p + 2] += bt - btr;
            ACC[p + 3] += rtr;
            ACC[p + 4] += gtr;
            ACC[p + 5] += btr;
            const q = p + TW * 3;
            ACC[q] += rb - rbr;
            ACC[q + 1] += gb - gbr;
            ACC[q + 2] += bb - bbr;
            ACC[q + 3] += rbr;
            ACC[q + 4] += gbr;
            ACC[q + 5] += bbr;
            continue;
          }
          if (iy >= 0) {
            if (ix >= 0) {
              ACC[p] += rt - rtr;
              ACC[p + 1] += gt - gtr;
              ACC[p + 2] += bt - btr;
            }
            if (ix + 1 < TW) {
              ACC[p + 3] += rtr;
              ACC[p + 4] += gtr;
              ACC[p + 5] += btr;
            }
          }
          if (iy + 1 < TH) {
            const q = p + TW * 3;
            if (ix >= 0) {
              ACC[q] += rb - rbr;
              ACC[q + 1] += gb - gbr;
              ACC[q + 2] += bb - bbr;
            }
            if (ix + 1 < TW) {
              ACC[q + 3] += rbr;
              ACC[q + 4] += gbr;
              ACC[q + 5] += bbr;
            }
          }
        }
      }
    }
  }
}

// the half-size rows round LED row y, blended a quarter and three quarters, into out; SPAN holds
// the LED columns either was touched in, and false says both rows are dark
const SPAN = new Int32Array(2);
const TB = new Int32Array(6); // the cloth behind her at the row's two ends, as the panel shows it

// a colour, sixteen times the light, through the tone, into out at o
function tone3(r, g, b, out, o) {
  const m = r > g ? (r > b ? r : b) : g > b ? g : b;
  if (m < 1024) {
    out[o] = out[o + 1] = out[o + 2] = 0;
    return;
  }
  const k = m < 4193280 ? TK[m >> 10] : ((255 << 22) / m) | 0;
  out[o] = (r * k) >> 22;
  out[o + 1] = (g * k) >> 22;
  out[o + 2] = (b * k) >> 22;
}
function blendRow(y, out) {
  const ya = (y & 1) === 1 ? y >> 1 : (y >> 1) - 1;
  const wa = (y & 1) === 1 ? 3 : 1;
  const okA = ya >= 0 && LIT[ya] === 1;
  const okB = ya + 1 < TH && LIT[ya + 1] === 1;
  if (!okA && !okB) return false;
  const c0 = okA ? (okB ? Math.min(LX0[ya], LX0[ya + 1]) : LX0[ya]) : LX0[ya + 1];
  const c1 = okA ? (okB ? Math.max(LX1[ya], LX1[ya + 1]) : LX1[ya]) : LX1[ya + 1];
  const pa = ya * TW * 3;
  const pb = pa + TW * 3;
  for (let i = c0 * 3; i < c1 * 3 + 3; i++) out[i] = (okA ? ACC[pa + i] * wa : 0) + (okB ? ACC[pb + i] * (4 - wa) : 0);
  // the rest of the row is dark: the floor and her head read past the span
  out.fill(0, 0, c0 * 3);
  out.fill(0, c1 * 3 + 3, TW * 3);
  SPAN[0] = c0 * 2 - 1;
  SPAN[1] = c1 * 2 + 2;
  return true;
}

export function draw(display, params) {
  const st = params.st;
  ACC.fill(0);
  LIT.fill(0);
  if (!st || !st.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  lamps(st);
  lightKnots(st);
  head(st);
  layCells();
  const cx = (32 * ONE + st.trav) >> 10;
  const hy0 = ((st.ny - 5 * ONE) >> 10) - 5;
  const hx0 = cx - 4;
  const ly = LP[1] + (st.wash >> 10);
  for (let y = 0; y < H; y++) {
    const floor = y >= FY;
    const lit = blendRow(y, RB);
    let x0 = lit ? SPAN[0] : W;
    let x1 = lit ? SPAN[1] : -1;
    // the floor is glossy: it gives back what stands above it, fainter row by row
    const fade = floor ? 104 - (y - FY) * 11 : 0; // of 256
    // the cloth behind her, washed by the side lamps most at their own height, and on the floor its reflection
    const yb = floor ? 2 * FY - 1 - y : y;
    const dl = yb < ly ? ly - yb : yb - ly;
    const bw0 = 40 + Math.max(0, 216 - ((dl * 216) >> 6)); // of 256
    const bw = floor ? (bw0 * fade) >> 8 : bw0;
    const blr = (LCOL[3] * bw * 20) >> 4;
    const blg = (LCOL[4] * bw * 20) >> 4;
    const blb = (LCOL[5] * bw * 20) >> 4;
    const dbr = ((LCOL[6] * bw * 20) >> 4) - blr;
    const dbg = ((LCOL[7] * bw * 20) >> 4) - blg;
    const dbb = ((LCOL[8] * bw * 20) >> 4) - blb;
    // where neither silk nor her head is, the cloth behind her alone, blended between its two ends
    if (!floor) {
      tone3(blr, blg, blb, TB, 0);
      tone3(blr + ((dbr * 63) >> 6), blg + ((dbg * 63) >> 6), blb + ((dbb * 63) >> 6), TB, 3);
    }
    const mirror = floor && blendRow(2 * FY - 1 - y, RM);
    const inHead = y >= hy0 && y < hy0 + 11;
    if (floor) {
      x0 = 0;
      x1 = W - 1;
    }
    if (inHead) {
      x0 = Math.min(x0, hx0);
      x1 = Math.max(x1, hx0 + 8);
    }
    x0 = Math.max(0, x0);
    x1 = Math.min(W - 1, x1);
    for (let x = 0; x < W; x++) {
      if (x === x0) x = x1 + 1;
      if (x >= W) break;
      const u = (x * 65) >> 6; // of 64
      display.setPixel(x, y, TB[0] + (((TB[3] - TB[0]) * u) >> 6), TB[1] + (((TB[4] - TB[1]) * u) >> 6), TB[2] + (((TB[5] - TB[2]) * u) >> 6));
    }
    for (let x = x0; x <= x1; x++) {
      // sixteen times the light, from the half-size rows a quarter and three quarters either side
      const xa = (x & 1) === 1 ? x >> 1 : (x >> 1) - 1;
      const wa = (x & 1) === 1 ? 3 : 1;
      let r = blr + ((dbr * x) >> 6);
      let g = blg + ((dbg * x) >> 6);
      let b = blb + ((dbb * x) >> 6);
      if (lit) {
        if (xa >= 0) {
          r += RB[xa * 3] * wa;
          g += RB[xa * 3 + 1] * wa;
          b += RB[xa * 3 + 2] * wa;
        }
        if (xa + 1 < TW) {
          r += RB[xa * 3 + 3] * (4 - wa);
          g += RB[xa * 3 + 4] * (4 - wa);
          b += RB[xa * 3 + 5] * (4 - wa);
        }
      }
      if (mirror) {
        let mr = 0;
        let mg = 0;
        let mb = 0;
        if (xa >= 0) {
          mr = RM[xa * 3] * wa;
          mg = RM[xa * 3 + 1] * wa;
          mb = RM[xa * 3 + 2] * wa;
        }
        if (xa + 1 < TW) {
          mr += RM[xa * 3 + 3] * (4 - wa);
          mg += RM[xa * 3 + 4] * (4 - wa);
          mb += RM[xa * 3 + 5] * (4 - wa);
        }
        r += (mr >> 8) * fade;
        g += (mg >> 8) * fade;
        b += (mb >> 8) * fade;
      }
      if (floor) {
        const dx = x - cx;
        // where each lamp falls on the floor: the front one under her, the side ones at the wings
        const pool = Math.max(0, 40 - (dx < 0 ? -dx : dx)) * (H - y + 4);
        const pl = Math.max(0, 30 - x) * (H - y + 4);
        const pr = Math.max(0, x - 33) * (H - y + 4);
        r += (LCOL[0] * pool + LCOL[3] * pl + LCOL[6] * pr) >> 1;
        g += (LCOL[1] * pool + LCOL[4] * pl + LCOL[7] * pr) >> 1;
        b += (LCOL[2] * pool + LCOL[5] * pl + LCOL[8] * pr) >> 1;
      }
      if (inHead && x >= hx0 && x < hx0 + 9) {
        const p = ((y - hy0) * 9 + x - hx0) * 3;
        r += HEAD[p];
        g += HEAD[p + 1];
        b += HEAD[p + 2];
      }
      tone3(r, g, b, TB, 0);
      display.setPixel(x, y, TB[0], TB[1], TB[2]);
    }
  }
}
