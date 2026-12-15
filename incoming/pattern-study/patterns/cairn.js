// ===== Patternflow pattern =====
// Title:   Cairn
// Family:  balancing
// Idea:    Stones are set one at a time on a stack, each where its weight still sits over the stone below; gusts rock the stack on the edges of its joints, and when the weight above a joint swings past the edge it rests on, everything above that joint pivots over and falls, and the builder starts again on what still stands.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: rock balancing and the cairn, read as the rocking block on its edge (Housner, 1963) and the block-stacking overhang problem; original code, pattern round 473.
// Round:   473
// ===============================
// @matrix 64x128
// @knobs Slab=-1..1, Dare=0..4, Gust=-1..1, Courses=-1..1
//
// Knob 1: Slab. What the stones are. At -1 round river eggs that only touch at a point, so every joint is a knife edge; at the opening a mix of eggs, rounded blocks and flat stones; at 1 thin slates that lie face on face and stack into a tower of plates.
// Knob 2: Dare. How boldly the builder sets each stone. At 0 a careful pyramid: the biggest stones at the foot, each stone level and plumb on the middle of the one under it, with an eighth of every joint to spare; at the opening each stone goes to a random side, up to most of what the joints below will bear, a little askew, the stones getting smaller up the cairn; at 4 each stone is stepped out toward one side to the very edge of what the joints bear, set askew, and the stones grow up the cairn, big ones balanced on small ones with nothing to spare, so the smallest gust brings it down.
// Knob 3: Gust. The wind. At -1 the air is still and a stack only falls when the builder overreaches; at the opening a breeze with gusts every few seconds that rock the weakest joint; at 1 a gale that rocks every joint and rarely lets a stack grow tall.
// Knob 4: Courses. How many stones the builder means to set, four big ones at -1 up to eighteen small ones at 1. Turned down, the builder lifts stones off the top until the stack is that short.
//
// What the picture is. A stack of stones stands on a dark ledge under a dusk sky crossed by long bands of cloud, lit warm and low from the upper left and cool from the right, and the cloud shadows slide over the stones and the ledge. A stone comes down from the top of the panel and settles on the stack, a little askew, where its weight sits over the stone below. Gusts come every few seconds; the joint with the least to spare rocks on the edge of its contact, the stones above it tilting as one, and either drops back with a knock or goes past the point of no return and pivots over. The pieces fly apart, bounce once on the ledge and go over its lip. The builder waits a moment and goes on building on what is left. A finished cairn stands for a while, then the builder lifts a few stones off and builds it again differently, and now and then clears it and starts a new one somewhere else on the ledge. Still air clears the sky and a gale closes it.
// The model. Every joint between two stones has a support, the stretch of its contact where the two surfaces are flat enough to bear: a point for two eggs, most of the overlap for two slates. A joint is stable while the centre of mass of everything above it lies over its support, and the wind shifts that centre by the wind's push times the height of the stones it catches over their mass. A joint whose shifted centre leaves its support starts to rock about that edge of its support as a rocking block: the stones above turn as one about the edge, gravity pulling back in proportion to how far the centre still lies inside the edge less the height of the centre times the angle, and when it drops back past upright it lands with a knock that loses five eighths of its spin. Past 24 degrees it is released, and each stone flies off with the speed it had on the turn, under gravity, spinning. The first time a falling stone comes down on the ledge it bounces with half its speed, keeps five eighths of its speed sideways and turns halfway toward rolling.
// What is not exact. Gravity is slowed about six times so a fall can be watched, falling stones pass through one another and through what still stands and touch the ledge only once, a rocking joint does not feel the rocking of the joints above it, and the wind on a stone does not depend on how it is turned.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 300; // steps of wind and cloud alone run after the first cairn is set, 5 s
const GY = 118; // the top row of the ledge
const GY8 = GY << 8;
const TOP8 = 5 << 8; // a stack stops growing above this
const NS = 22; // stones a stack can hold
const NPOOL = 48; // every stone there is, on the stack, in the hand or falling
const RAD = 2670177; // a radian in 2^24ths of a turn
const PHREL = 1121474; // 0.42 rad, past which a tipping stack is let go
const KA = 118672; // gravity, 160 LEDs a second squared, as spin a step per LED of lever over LEDs squared
const GF = 11; // the same gravity in 256ths of an LED a step a step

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
// angles are 65536ths of a turn
const sinA = (a) => SIN[(a >> 4) & 4095];
const cosA = (a) => SIN[((a >> 4) + 1024) & 4095];

// the floor of the square root, exact for n below 2^52
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// 1/sqrt(n) for n in 1024..4095, as 2^24/sqrt(n)
const RSQ = new Int32Array(3072);
for (let i = 0; i < 3072; i++) RSQ[i] = isqrt(Math.floor(281474976710656 / (1024 + i)));

// the four shapes of stone: superellipses of exponent 2 (an egg), 3, 4 and 8 (a slate)
const PEXP = [2, 3, 4, 8];
// how much of a stone's half width is flat enough to bear, 4096ths
const FLAT = [420, 1600, 2600, 3500];
// a stone's depth from its half width and half height, 4096ths of each
const CDA = [2048, 2900, 3100, 3100];
const CDB = [2048, 800, 400, 0];
const powq = (x, p) => {
  let r = 4096;
  for (let i = 0; i < p; i++) r = (r * x) >> 12;
  return r;
};
// the largest y in Q12 with y^p no more than v
function rootq(v, p) {
  let lo = 0;
  let hi = 4097;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (powq(m, p) <= v) lo = m;
    else hi = m;
  }
  return lo;
}
const PW = new Int32Array(4 * 257); // |u|^p for u in 256ths of the half size
const PD = new Int32Array(4 * 257); // |u|^(p-1), the slope of the outline
const GP = new Int32Array(4 * 257); // the outline, (1 - |u|^p)^(1/p)
const WZ = new Int32Array(4 * 1025); // (1 - f)^((p-1)/p), the slope toward the eye, for f in 1024ths
for (let c = 0; c < 4; c++) {
  const p = PEXP[c];
  for (let i = 0; i <= 256; i++) {
    PW[c * 257 + i] = powq(i << 4, p);
    PD[c * 257 + i] = powq(i << 4, p - 1);
    GP[c * 257 + i] = rootq(4096 - PW[c * 257 + i], p);
  }
  for (let j = 0; j <= 1024; j++) WZ[c * 1025 + j] = rootq(powq(4096 - (j << 2), p - 1), p);
}

// the kinds of stone: colour, then the grain, 0 mottled, 1 banded, 2 veined
const KIND = new Int32Array([
  158, 154, 146, 0, // granite
  70, 74, 82, 2, // basalt
  182, 102, 68, 1, // red sandstone
  204, 186, 146, 1, // limestone
  226, 222, 212, 0, // quartz
  82, 120, 96, 2, // serpentine
  96, 108, 128, 1, // slate
  196, 142, 74, 1, // ochre
]);
// the kinds each shape is drawn from
const KINDS = [
  [0, 1, 4, 5, 7],
  [0, 2, 3, 1],
  [3, 2, 6, 0],
  [6, 2, 3, 6],
];
// how far each shape may rest askew, 4096ths of four degrees
const TILT = [4096, 3300, 2200, 700];
// the height over the width of each shape, low and high, 4096ths
const ASP = [2500, 3500, 2300, 3200, 1600, 2400, 600, 1050];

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

// every stone: half width, half height and depth (256ths of an LED), shape, kind, grain
const SA = new Int32Array(NPOOL);
const SB = new Int32Array(NPOOL);
const SC = new Int32Array(NPOOL);
const SP = new Int32Array(NPOOL);
const SK = new Int32Array(NPOOL);
const SOX = new Int32Array(NPOOL); // where its grain is read in the noise, and the grain's slant and pitch
const SOY = new Int32Array(NPOOL);
const SGA = new Int32Array(NPOOL);
const SGF = new Int32Array(NPOOL);
const SM = new Int32Array(NPOOL); // its mass
const SE = new Int32Array(NPOOL); // its side to the wind
// where a stone is drawn: centre in 256ths of an LED, angle
const PX = new Int32Array(NPOOL);
const PY = new Int32Array(NPOOL);
const PA = new Int32Array(NPOOL);
// a falling stone's speed and spin
const VX = new Int32Array(NPOOL);
const VY = new Int32Array(NPOOL);
const VA = new Int32Array(NPOOL);
const USED = new Uint8Array(NPOOL);

// the stack, bottom up: the stone, where it rests, and the joint under it
const KS = new Int32Array(NS);
const RX = new Int32Array(NS);
const RY = new Int32Array(NS);
const RT = new Int32Array(NS);
const JL = new Int32Array(NS); // the support, left and right edge
const JR = new Int32Array(NS);
const JY = new Int32Array(NS); // the height of the contact
const JP = new Int32Array(NS); // the joint's tilt and its spin a step, 2^24ths of a turn
const JW = new Int32Array(NS);
const FALL = new Int32Array(NPOOL);
const BOUNCED = new Uint8Array(NPOOL); // a falling stone has hit the ledge once
// how far a turned stone reaches down, from the ellipse's reach toward the box's, in 4096ths, by shape
const EXW = [0, 1208, 1872, 2937];

// a small noise for the grain, 32 by 32, and the ledge's face
const NZ = new Uint8Array(1024);
const LEDGE = new Uint8Array(W * (H - GY));

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    t: 0,
    n: 0, // stones on the stack
    nf: 0, // stones falling
    mode: 0, // 0 waiting, 1 lowering, 2 standing, 3 lifting
    timer: 0,
    hand: -1,
    hx: 0,
    hc: 0,
    ht: 0,
    h0: 0,
    h1: 0,
    ha: 0,
    hr: 0, // the tilt the stone in the hand will rest at
    lift: 0,
    bx: 32 << 8,
    lean: 1,
    wind: 0,
    cu1: 0, // where the two layers of cloud have drifted to, 65536ths of a cell
    cv1: 0,
    cu2: 0,
    cv2: 0,
    gust: 0,
    gt: 0,
    ghold: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const courses = (st) => 4 + (((st.k4 + 4096) * 14 + 4096) >> 13);

function alloc() {
  for (let i = 0; i < NPOOL; i++) {
    if (!USED[i]) {
      USED[i] = 1;
      return i;
    }
  }
  return -1;
}

// a new stone for course k of a stack meant to be nT high, with r of height left for nr stones
function makeStone(st, id, k, nT, room) {
  const nr = nT - k > 1 ? nT - k : 1;
  // the shape: Slab sets the middle of the spread
  let t = ((st.k1 + 4096) * 3) >> 1; // 0..12288, a shape in 4096ths
  t += rndInt(st, 7373) - 3686;
  // a careful builder sets flat stones low and round ones high, a bold one the other way round
  const pos = Math.trunc((k * 8192) / (nT > 1 ? nT - 1 : 1)) - 4096; // -4096 at the foot, 4096 at the top
  t += (((st.k2 - 4096) * 3) >> 2) * pos >> 12;
  let c = (t + 2048) >> 12;
  c = c < 0 ? 0 : c > 3 ? 3 : c;
  // the height this course should take, larger low on the stack
  // the size down the cairn: from the foot to the top 1.51 to 0.49 at Dare 0, 1.32 to 0.68 at the opening, 0.63 to 1.37 at 4
  const r = st.k2;
  const slope = r <= 4096 ? -4200 + ((r * 1600) >> 12) : -2600 + (((r - 4096) * 5600) >> 12);
  const taper = 4096 - (slope >> 1) + Math.trunc((k * slope) / (nT > 1 ? nT - 1 : 1));
  let b = ((Math.trunc(room / nr) >> 1) * taper) >> 12;
  b = (b * (3500 + rndInt(st, 1200))) >> 12;
  if (b < 400) b = 400;
  if (b > 3700) b = 3700;
  const asp = ASP[c * 2] + rndInt(st, ASP[c * 2 + 1] - ASP[c * 2]);
  let a = Math.floor((b * 4096) / asp);
  if (a > 4800) a = 4800;
  if (a < 800) a = 800;
  if (b > a) b = a;
  SA[id] = a;
  SB[id] = b;
  SP[id] = c;
  SC[id] = (a * CDA[c] + b * CDB[c]) >> 12;
  const ks = KINDS[c];
  SK[id] = ks[rndInt(st, ks.length)];
  SOX[id] = rndInt(st, 32768);
  SOY[id] = rndInt(st, 32768);
  SGA[id] = rndInt(st, 2048) - 1024;
  SGF[id] = 37 + rndInt(st, 48);
  SM[id] = (a >> 5) * (b >> 5) * (SC[id] >> 5) + 1;
  SE[id] = (b >> 5) * (SC[id] >> 5) + 1;
}

// the top of stone k-1 and the foot of stone id meet: where id's centre rests if set dx off the one below at tilt hr
function rest(st, k, id, dx, hr, out) {
  if (k === 0) {
    out[0] = st.bx + dx;
    out[1] = GY8 - SB[id];
    out[2] = st.bx + dx;
    return;
  }
  const lo = KS[k - 1];
  const xl = RX[k - 1];
  const yl = RY[k - 1];
  const x = xl + dx;
  const al = SA[lo];
  const ah = SA[id];
  const sl = sinA(RT[k - 1]);
  const sh = sinA(hr);
  let best = 1 << 30;
  let bx = x;
  for (let s = -32; s <= 32; s++) {
    const px = xl + ((al * s) >> 5);
    const uh = px - x;
    if (uh <= -ah || uh >= ah) continue;
    const ul = ((s < 0 ? -s : s) * 256) >> 5;
    const ui = Math.floor(((uh < 0 ? -uh : uh) * 256) / ah);
    const top = yl - ((SB[lo] * GP[SP[lo] * 257 + ul]) >> 12) + (((px - xl) * sl) >> 14);
    const y = top - ((SB[id] * GP[SP[id] * 257 + ui]) >> 12) - ((uh * sh) >> 14);
    if (y < best) {
      best = y;
      bx = px;
    }
  }
  if (best === 1 << 30) {
    best = yl - SB[lo] - SB[id];
    bx = x;
  }
  out[0] = x;
  out[1] = best;
  out[2] = bx;
}

// the support of joint k once stone k sits at RX[k], touching the stone below at cx
function support(st, k, cx) {
  const id = KS[k];
  const fh = (SA[id] * FLAT[SP[id]]) >> 12;
  let lo;
  let hi;
  if (k === 0) {
    lo = RX[0] - fh;
    hi = RX[0] + fh;
  } else {
    const dn = KS[k - 1];
    const fl = (SA[dn] * FLAT[SP[dn]]) >> 12;
    lo = Math.max(RX[k - 1] - fl, RX[k] - fh);
    hi = Math.min(RX[k - 1] + fl, RX[k] + fh);
  }
  if (hi - lo < 256) {
    lo = cx - 128;
    hi = cx + 128;
  }
  JL[k] = lo;
  JR[k] = hi;
}

const OUT = new Int32Array(3);
const NOPE = -(1 << 30); // no place on the stack will bear another stone

// where the builder sets the next stone: within what every joint below will bear, by Dare
function placeOffset(st, k, id) {
  if (k === 0) return 0;
  let lo = -(1 << 20);
  let hi = 1 << 20;
  const mk = SM[id];
  const r = st.k2; // 0..8192
  let S = 0;
  let M = 0;
  for (let j = k - 1; j >= 0; j--) {
    S += SM[KS[j]] * RX[j];
    M += SM[KS[j]];
    // centre of mass with the new stone at RX[k-1]+d must stay inside JL[j]..JR[j], less a margin that Dare eats:
    // an eighth of the support at 0, a sixteenth at the opening, none at 4
    const mg = ((JR[j] - JL[j]) * (8192 - r)) >> 16;
    const a = Math.trunc(((JL[j] + mg) * (M + mk) - S) / mk) - RX[k - 1];
    const b = Math.trunc(((JR[j] - mg) * (M + mk) - S) / mk) - RX[k - 1];
    if (a > lo) lo = a;
    if (b < hi) hi = b;
  }
  // and its own centre over the flat of the stone below: three quarters of it at 0, all of it at 4
  const dn = KS[k - 1];
  const fl = (SA[dn] * FLAT[SP[dn]]) >> 12;
  const own = fl > 160 ? fl - ((fl * (8192 - r)) >> 15) : 120;
  if (-own > lo) lo = -own;
  if (own < hi) hi = own;
  if (lo > hi) return NOPE;
  const mid = (lo + hi) >> 1;
  const half = (hi - lo) >> 1;
  let f;
  if (r <= 4096) {
    f = ((rndInt(st, 8193) - 4096) * ((r * 4096) >> 12)) >> 12; // a random side, anywhere in the room
  } else {
    // a step out toward the lean on every stone, up to half the flat below, as far as the joints below bear
    let d = st.lean * ((own * (r - 4096)) >> 12) + (((rndInt(st, 8193) - 4096) * own) >> 15);
    if (d < lo) d = lo;
    if (d > hi) d = hi;
    return d;
  }
  return mid + ((half * f) >> 12);
}

function beginCairn(st) {
  st.bx = (20 << 8) + rndInt(st, 24 << 8);
  st.lean = rndInt(st, 2) ? 1 : -1;
}

function startLower(st) {
  const k = st.n;
  const id = alloc();
  if (id < 0) return;
  if (k === 0) beginCairn(st);
  const nT = courses(st);
  const top = k === 0 ? GY8 : RY[k - 1] - SB[KS[k - 1]];
  makeStone(st, id, k, nT, top - TOP8);
  if (top - 2 * SB[id] < TOP8 - 512) {
    USED[id] = 0;
    st.mode = 2;
    st.timer = 300 + rndInt(st, 420);
    return;
  }
  const d = placeOffset(st, k, id);
  if (d === NOPE) {
    // the builder sees the stack will bear no more and calls it done
    USED[id] = 0;
    st.mode = 2;
    st.timer = 360 + rndInt(st, 600);
    return;
  }
  // stones rest a little askew, round ones more than slates, and more the bolder the builder
  st.hr = (((((rndInt(st, 1457) - 728) * TILT[SP[id]]) >> 12) * st.k2) >> 12);
  rest(st, k, id, d, st.hr, OUT);
  st.hand = id;
  st.hx = OUT[0];
  st.h1 = OUT[1];
  st.h0 = -SB[id] - 512;
  st.hc = OUT[2];
  st.ha = rndInt(st, 2400) - 1200;
  st.ht = 0;
  st.mode = 1;
}

function settle(st) {
  const k = st.n;
  const id = st.hand;
  KS[k] = id;
  RX[k] = st.hx;
  RY[k] = st.h1;
  RT[k] = st.hr;
  let ui = Math.trunc(((st.hc > st.hx ? st.hc - st.hx : st.hx - st.hc) * 256) / SA[id]);
  if (ui > 256) ui = 256;
  JY[k] = k === 0 ? GY8 : st.h1 + ((SB[id] * GP[SP[id] * 257 + ui]) >> 12) + (((st.hc - st.hx) * sinA(st.hr)) >> 14);
  JP[k] = 0;
  JW[k] = 0;
  st.n = k + 1;
  support(st, k, st.hc);
  st.hand = -1;
  if (st.n >= courses(st) || st.n >= NS) {
    st.mode = 2;
    st.timer = 360 + rndInt(st, 600);
  } else {
    st.mode = 0;
    st.timer = 60 + rndInt(st, 70);
  }
}

// where every stone on the stack is now, each joint's tilt turning everything above it about its edge
function pose(st) {
  for (let k = 0; k < st.n; k++) {
    let x = RX[k];
    let y = RY[k];
    let a = RT[k];
    for (let j = k; j >= 0; j--) {
      if (JP[j] === 0) continue;
      const ph = JP[j] >> 8;
      const pxv = JP[j] > 0 ? JR[j] : JL[j];
      const pyv = JY[j];
      const c = cosA(ph);
      const s = sinA(ph);
      const dx = x - pxv;
      const dy = y - pyv;
      x = pxv + ((dx * c - dy * s) >> 14);
      y = pyv + ((dx * s + dy * c) >> 14);
      a += ph;
    }
    PX[KS[k]] = x;
    PY[KS[k]] = y;
    PA[KS[k]] = a;
  }
}

// where the stone in the builder's hand is, on its way down (mode 1) or up (mode 3)
function handPose(st) {
  const id = st.hand;
  let s = (st.ht * 4096) / (st.mode === 1 ? 80 : 70) | 0;
  if (s > 4096) s = 4096;
  const e = (((s * s) >> 12) * (12288 - 2 * s)) >> 12; // smoothstep
  PX[id] = st.hx;
  if (st.mode === 1) {
    PY[id] = st.h0 + (((st.h1 - st.h0) * e) >> 12);
    PA[id] = st.hr + (((st.ha - st.hr) * (4096 - e)) >> 12);
  } else {
    PY[id] = st.h1 + (((st.h0 - st.h1) * e) >> 12);
    PA[id] = st.ha;
  }
}

// let everything from joint j up go, with the speed it has turning about the joint's edge
function release(st, j) {
  pose(st);
  const w = JW[j];
  const pxv = JP[j] > 0 ? JR[j] : JL[j];
  const pyv = JY[j];
  for (let k = j; k < st.n; k++) {
    const id = KS[k];
    const dx = PX[id] - pxv;
    const dy = PY[id] - pyv;
    VX[id] = Math.trunc((-dy * w) / RAD);
    VY[id] = Math.trunc((dx * w) / RAD);
    VA[id] = w >> 8;
    BOUNCED[id] = 0;
    FALL[st.nf++] = id;
  }
  st.n = j;
  if (st.mode === 1) {
    // the builder was setting a stone: it takes it back up from where it is
    handPose(st);
    st.h1 = PY[st.hand];
    st.ha = PA[st.hand];
    st.ht = 0;
    st.mode = 3;
  }
  if (st.mode === 3) st.lift = 1; // finish taking the stone in hand away, then wait
  else {
    st.mode = 0;
    st.timer = 100 + rndInt(st, 80);
  }
}

// the wind and the clouds, then, if rocks, the joints and the falling stones
function physics(st, rocks) {
  // the wind: a breeze and gusts, scaled by Gust
  const S = (st.k3 + 4096) >> 1; // 0..4096
  st.t = (st.t + 1) & 65535; // the angles below only read t modulo a turn
  if (st.gt > 0) st.gt--;
  else {
    st.gt = 140 + rndInt(st, 420);
    const r = rndInt(st, 4096);
    const amp = (((((r * r) >> 12) * r) >> 12) * 1000) >> 12;
    st.gust = (rndInt(st, 4) ? 1 : -1) * (120 + amp);
    st.ghold = 30 + rndInt(st, 110);
  }
  if (st.ghold > 0) st.ghold--;
  else st.gust = 0;
  const breeze = (sinA(st.t * 151) + (sinA(st.t * 97 + 9000) >> 1)) >> 8; // about +-96
  const target = (((st.gust + breeze) * S) >> 12) + ((S * 40) >> 12);
  st.wind += (target - st.wind) >> 4;
  // the clouds go with the wind, the low layer faster
  const cs = 5 + (st.wind >> 3); // 256ths of an LED a step
  st.cu1 = (st.cu1 - cs * 12) & 2097151;
  st.cu2 = (st.cu2 - cs * 44) & 2097151;
  st.cv1 = (st.cv1 + 23) & 2097151;
  st.cv2 = (st.cv2 - 41) & 2097151;

  if (!rocks) return;
  // the joints, bottom up
  let n = st.n;
  for (let j = 0; j < n; j++) {
    let M = 0;
    let S1 = 0;
    let SY = 0;
    let SEH = 0;
    let AA = 0;
    for (let k = j; k < n; k++) {
      const id = KS[k];
      M += SM[id];
      S1 += SM[id] * RX[k];
      SY += SM[id] * RY[k];
      AA += SA[id];
    }
    const X = Math.trunc(S1 / M);
    const Y = Math.trunc(SY / M);
    let h = JY[j] - Y;
    if (h < 64) h = 64;
    for (let k = j; k < n; k++) {
      const id = KS[k];
      let hk = JY[j] - RY[k];
      if (hk < 0) hk = 0;
      SEH += SE[id] * hk;
    }
    const Xe = X + Math.trunc((st.wind * SEH) / (M * 64));
    const ab = Math.trunc(AA / (n - j));
    const R2 = ((h * h + ((ab * ab) >> 2)) >> 8) + 1;
    let ph = JP[j];
    let w = JW[j];
    const tilt = Math.trunc(((ph < 0 ? -ph : ph) * h) / RAD);
    if (ph === 0 && w === 0) {
      const lr = JR[j] - Xe;
      const ll = Xe - JL[j];
      if (lr < 0) w = Math.trunc((KA * -lr) / R2) + 1;
      else if (ll < 0) w = -Math.trunc((KA * -ll) / R2) - 1;
      else continue;
    } else {
      const d = ph > 0 || (ph === 0 && w > 0) ? 1 : -1;
      const lever = d > 0 ? JR[j] - Xe - tilt : Xe - JL[j] - tilt;
      w += -d * Math.trunc((KA * lever) / R2);
      w -= w >> 7;
    }
    const np = ph + w;
    if ((ph > 0 && np <= 0) || (ph < 0 && np >= 0)) {
      // it lands back on its seat with a knock
      JP[j] = 0;
      w = -((w * 3) >> 3);
      if (w < 2500 && w > -2500) w = 0;
      JW[j] = w;
      continue;
    }
    JP[j] = np;
    JW[j] = w;
    if (np > PHREL || np < -PHREL) {
      release(st, j);
      n = st.n;
      break;
    }
  }

  // the falling stones
  let m = 0;
  for (let i = 0; i < st.nf; i++) {
    const id = FALL[i];
    VY[id] += GF;
    PX[id] += VX[id];
    PY[id] += VY[id];
    PA[id] += VA[id];
    // the first time it comes down on the ledge it bounces, slows and rolls, then goes over the lip
    if (BOUNCED[id] === 0 && VY[id] > 0 && PX[id] > 0 && PX[id] < W << 8) {
      const sa = sinA(PA[id]);
      const ca = cosA(PA[id]);
      const ys = (SA[id] * (sa < 0 ? -sa : sa)) >> 14;
      const yc = (SB[id] * (ca < 0 ? -ca : ca)) >> 14;
      const ell = isqrt(ys * ys + yc * yc);
      const ext = ell + (((ys + yc - ell) * EXW[SP[id]]) >> 12);
      if (PY[id] + ext > GY8) {
        PY[id] = GY8 - ext;
        VY[id] = -(VY[id] >> 1);
        VX[id] = (VX[id] * 5) >> 3;
        VA[id] = (VA[id] + Math.trunc((VX[id] * 10430) / ext)) >> 1;
        BOUNCED[id] = 1;
      }
    }
    const r = SA[id] > SB[id] ? SA[id] : SB[id];
    if (PY[id] - r > (H << 8) || PX[id] + r < 0 || PX[id] - r > W << 8) USED[id] = 0;
    else FALL[m++] = id;
  }
  st.nf = m;
}

function builder(st) {
  const nT = courses(st);
  if (st.mode === 1) {
    st.ht++;
    if (st.ht >= 80) settle(st);
    return;
  }
  if (st.mode === 3) {
    st.ht++;
    if (st.ht >= 70) {
      USED[st.hand] = 0;
      st.hand = -1;
      st.lift--;
      if (st.lift > 0 && st.n > 0) startLift(st);
      else {
        st.mode = 0;
        st.timer = 60 + rndInt(st, 60);
      }
    }
    return;
  }
  if (st.timer > 0) {
    st.timer--;
    if (st.mode === 2 && st.n < nT && st.n < NS) st.timer = 0;
    if (st.mode === 0 && st.n > nT) {
      st.lift = st.n - nT;
      startLift(st);
    }
    return;
  }
  if (st.mode === 2) {
    // a finished cairn: lift a few stones off, or now and then all of them
    if (st.n > 0 && rndInt(st, 5) === 0) st.lift = st.n;
    else st.lift = st.n > 1 ? 1 + rndInt(st, st.n - 1) : 1;
    if (st.n > 0) startLift(st);
    else st.mode = 0;
    return;
  }
  if (st.n > nT) {
    st.lift = st.n - nT;
    startLift(st);
    return;
  }
  if (st.n >= nT) {
    st.mode = 2;
    st.timer = 360 + rndInt(st, 600);
    return;
  }
  startLower(st);
}

function startLift(st) {
  for (let j = 0; j < st.n; j++) {
    JP[j] = 0;
    JW[j] = 0;
  }
  const k = st.n - 1;
  st.hand = KS[k];
  st.hx = RX[k];
  st.h1 = RY[k];
  st.h0 = -SB[st.hand] - 512;
  st.ha = RT[k];
  st.ht = 0;
  st.n = k;
  st.mode = 3;
}

function step(st) {
  physics(st, true);
  builder(st);
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 1024; i++) NZ[i] = next(st) >>> 24;
  for (let i = 0; i < W * (H - GY); i++) LEDGE[i] = next(st) >>> 24;
  USED.fill(0);
  st.n = 0;
  st.nf = 0;
  st.mode = 0;
  st.timer = 0;
  st.t = rndInt(st, 30000);
  // the first cairn is set at once and stands while the wind and the clouds get going
  const nT = courses(st);
  for (let k = 0; k < nT; k++) {
    startLower(st);
    if (st.mode !== 1) break;
    settle(st);
  }
  if (st.mode !== 2) {
    st.mode = 2;
    st.timer = 360 + rndInt(st, 600);
  }
  for (let k = 0; k < PRE; k++) physics(st, false);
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

const L = new Int32Array(6); // the key and the fill light in the stone's own frame, Q12

// a noise read at 4 LEDs a cell, 0..255
function noise(u, v) {
  const ix = (u >> 10) & 31;
  const iy = (v >> 10) & 31;
  const fx = (u >> 2) & 255;
  const fy = (v >> 2) & 255;
  const a = NZ[iy * 32 + ix];
  const b = NZ[iy * 32 + ((ix + 1) & 31)];
  const c = NZ[((iy + 1) & 31) * 32 + ix];
  const d = NZ[((iy + 1) & 31) * 32 + ((ix + 1) & 31)];
  const top = a * 256 + (b - a) * fx;
  const bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

// a smoother noise for the clouds, read in 65536ths of a cell
function cnoise(u, v) {
  const ix = (u >> 16) & 31;
  const iy = (v >> 16) & 31;
  const fx = SMO[(u >> 8) & 255];
  const fy = SMO[(v >> 8) & 255];
  const a = NZ[iy * 32 + ix];
  const b = NZ[iy * 32 + ((ix + 1) & 31)];
  const c = NZ[((iy + 1) & 31) * 32 + ix];
  const d = NZ[((iy + 1) & 31) * 32 + ((ix + 1) & 31)];
  const top = a * 256 + (b - a) * fx;
  const bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

// smoothstep over a cell, 256ths
const SMO = new Int32Array(256);
for (let i = 0; i < 256; i++) SMO[i] = (i * i * (768 - 2 * i)) >> 16;
// one row of the cloud noise, the columns of cells a row crosses read down to the row first
const C1 = new Int32Array(8);
const C2 = new Int32Array(13);
const CD = new Int32Array(17); // the cloud read every fourth LED along a row
const SKR = new Int32Array(17); // and its colour there, 256ths
const SKG = new Int32Array(17);
const SKB = new Int32Array(17);
function rowNoise(C, v, base, cnt) {
  const iy = (v >> 16) & 31;
  const fy = SMO[(v >> 8) & 255];
  const r0 = iy * 32;
  const r1 = ((iy + 1) & 31) * 32;
  for (let i = 0; i < cnt; i++) {
    const c = (base + i) & 31;
    C[i] = NZ[r0 + c] * 256 + (NZ[r1 + c] - NZ[r0 + c]) * fy;
  }
}

// how much of the low sun gets through the clouds at a point, 4096ths
function sunAt(st, x8, y8) {
  const n = cnoise(x8 * 13 + st.cu1 + 524288, y8 * 13 + st.cv1);
  let s = 1600 + (n - 96) * 52;
  if (s < 1600) s = 1600;
  if (s > 4096) s = 4096;
  return s;
}

// ux, ua: the middle and half width of the stone sitting on this one, whose foot shades its top; ua 0 for none
function drawStone(id, sun, ux, ua) {
  const a = SA[id];
  const b = SB[id];
  const c = SP[id];
  const cx = PX[id];
  const cy = PY[id];
  const an = PA[id];
  const ca = cosA(an);
  const sa = sinA(an);
  // the box round the turned stone
  const aca = ca < 0 ? -ca : ca;
  const asa = sa < 0 ? -sa : sa;
  const rx = ((a * aca + b * asa) >> 14) + 256;
  const ry = ((a * asa + b * aca) >> 14) + 256;
  const x0 = Math.max(0, (cx - rx) >> 8);
  const x1 = Math.min(W - 1, (cx + rx) >> 8);
  const y0 = Math.max(0, (cy - ry) >> 8);
  const y1 = Math.min(H - 1, (cy + ry) >> 8);
  if (x0 > x1 || y0 > y1) return;
  const ia = Math.trunc(16777216 / a);
  const ib = Math.trunc(16777216 / b);
  // the normal's scale on each axis: b*c, a*c, a*b, brought to Q12
  let nkx = (b >> 4) * (SC[id] >> 4);
  let nky = (a >> 4) * (SC[id] >> 4);
  let nkz = (a >> 4) * (b >> 4);
  const nk = Math.max(nkx, nky, nkz);
  nkx = Math.trunc((nkx * 4096) / nk);
  nky = Math.trunc((nky * 4096) / nk);
  nkz = Math.trunc((nkz * 4096) / nk);
  // the lights turned into the stone's frame
  const l1x = (L[0] * ca + L[1] * sa) >> 14;
  const l1y = (-L[0] * sa + L[1] * ca) >> 14;
  const l2x = (L[3] * ca + L[4] * sa) >> 14;
  const l2y = (-L[3] * sa + L[4] * ca) >> 14;
  const l1z = L[2];
  const l2z = L[5];
  // the outline's slope across one LED, in 4096ths of f per unit of |u|^(p-1), and the most it can be
  const gka = Math.trunc((PEXP[c] * 1048576) / a);
  const gkb = Math.trunc((PEXP[c] * 1048576) / b);
  const gmax = gka > gkb ? gka + (gkb >> 1) : gkb + (gka >> 1);
  // the stone's colour under the warm key, the cool fill and a little sky
  const kd = SK[id] * 4;
  const ar = KIND[kd];
  const ag = KIND[kd + 1];
  const ab = KIND[kd + 2];
  const grain = KIND[kd + 3];
  const r1 = (ar * 330) >> 8;
  const r2 = (ar * 84) >> 8;
  const r0 = (ar * 26) >> 8;
  const g1 = (ag * 275) >> 8;
  const g2 = (ag * 106) >> 8;
  const g0 = (ag * 28) >> 8;
  const b1 = (ab * 210) >> 8;
  const b2 = (ab * 144) >> 8;
  const b0 = (ab * 38) >> 8;
  const ox = SOX[id];
  const oy = SOY[id];
  const gsl = SGA[id];
  const gfq = SGF[id];
  const vc = cosA(gsl * 8);
  const vs = sinA(gsl * 8);
  const o = c * 257;
  const oz = c * 1025;
  const dx0 = (x0 << 8) + 128 - cx;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy;
    // the stone's own frame, stepped along the row
    let luq = dx0 * ca + dy * sa;
    let lvq = -dx0 * sa + dy * ca;
    for (let x = x0; x <= x1; x++, luq += ca << 8, lvq -= sa << 8) {
      const lu = luq >> 14;
      const lv = lvq >> 14;
      const au = lu < 0 ? -lu : lu;
      const av = lv < 0 ? -lv : lv;
      if (au >= a || av >= b) continue;
      const ui = (au * ia) >> 16;
      const vi = (av * ib) >> 16;
      const f = PW[o + ui] + PW[o + vi];
      if (f >= 4096) continue;
      const pu = PD[o + ui];
      const pv = PD[o + vi];
      // coverage at the rim: the distance in from the outline over a slope of p/size per LED
      let cov = 256;
      const room = (4096 - f) * 2;
      if (room < gmax) {
        const gu = (pu * gka) >> 12;
        const gv = (pv * gkb) >> 12;
        const gm = gu > gv ? gu + (gv >> 1) : gv + (gu >> 1);
        if (room < gm) cov = 128 + Math.trunc(((4096 - f) * 256) / gm);
      }
      // the normal, lit, then brought to unit length
      let nx = (pu * nkx) >> 12;
      let ny = (pv * nky) >> 12;
      const nz = (WZ[oz + (f >> 2)] * nkz) >> 12;
      if (lu < 0) nx = -nx;
      if (lv < 0) ny = -ny;
      let q = nx * nx + ny * ny + nz * nz;
      if (q < 1024) q = 1024;
      let e = 20 - Math.clz32(q);
      if (e < 0) e = 0;
      if (e & 1) e++;
      const R = RSQ[(q >> e) - 1024] >> 4;
      const sh = 8 + (e >> 1);
      let d1 = (((((nx * l1x + ny * l1y + nz * l1z) >> 12) * R) >> sh) * sun) >> 12;
      let d2 = (((nx * l2x + ny * l2y + nz * l2z) >> 12) * R) >> sh;
      if (d1 < 0) d1 = 0;
      if (d2 < 0) d2 = 0;
      // the grain, in the stone's own frame
      const gu2 = lu + ox;
      const gv2 = lv + oy;
      let tex = 0;
      const n1 = noise(gu2, gv2);
      if (grain === 0) {
        tex = ((n1 - 128) * 3) >> 3;
        tex += (noise(gu2 * 3, gv2 * 3) - 128) >> 2;
      } else if (grain === 1) {
        const ph = (lv + ((lu * gsl) >> 12)) * gfq + (n1 - 128) * 96;
        tex = ((sinA(ph) * 30) >> 14) + ((n1 - 128) >> 3);
      } else {
        tex = ((n1 - 128) * 3) >> 3;
        const vd = ((lu * vc + lv * vs) >> 14) - ((n1 - 128) << 1);
        const vm = vd < 0 ? -vd : vd;
        if (vm < 110) tex += 70 - Math.trunc((vm * 70) / 110);
      }
      const alb = 256 + tex;
      let rr = ((((d1 * r1 + d2 * r2) >> 12) + r0) * alb) >> 8;
      let gg = ((((d1 * g1 + d2 * g2) >> 12) + g0) * alb) >> 8;
      let bb = ((((d1 * b1 + d2 * b2) >> 12) + b0) * alb) >> 8;
      if (rr > 255) rr = 255;
      if (gg > 255) gg = 255;
      if (bb > 255) bb = 255;
      if (rr < 0) rr = 0;
      if (gg < 0) gg = 0;
      if (bb < 0) bb = 0;
      // in the shade of the stone above, near the top of this one
      if (ua > 0 && lv < 0 && f > 2000) {
        const du = (x << 8) + 128 - ux;
        if (du > -ua && du < ua) {
          const k = 256 - (((f - 2000) * 110) >> 11);
          rr = (rr * k) >> 8;
          gg = (gg * k) >> 8;
          bb = (bb * k) >> 8;
        }
      }
      const bi = (y * W + x) * 3;
      if (cov < 256) {
        rr = (rr * cov + FB[bi] * (256 - cov)) >> 8;
        gg = (gg * cov + FB[bi + 1] * (256 - cov)) >> 8;
        bb = (bb * cov + FB[bi + 2] * (256 - cov)) >> 8;
      }
      FB[bi] = rr;
      FB[bi + 1] = gg;
      FB[bi + 2] = bb;
    }
  }
}

const FB = new Uint8Array(W * H * 3);
const LIT = new Int32Array(W); // the sun on the ledge, a column at a time
const FOOT = new Int32Array(W); // and the shade of the stack's foot on its lip, 256ths

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  // the lights drift through the dusk: the key swings about the upper left, the backdrop warms and cools
  const sw = sinA(st.t * 6) >> 4; // about a turn in three minutes, +-1024
  const az = -9100 + ((sw * 3) >> 1); // the key's bearing from straight up, 65536ths of a turn
  const el = 4600; // how far it leans toward the eye, low enough that tops and left sides catch it
  L[0] = (sinA(az) * cosA(el)) >> 16;
  L[1] = -(cosA(az) * cosA(el)) >> 16;
  L[2] = sinA(el) >> 2;
  const az2 = 13000;
  const el2 = 5400;
  L[3] = (sinA(az2) * cosA(el2)) >> 16;
  L[4] = -(cosA(az2) * cosA(el2)) >> 16;
  L[5] = sinA(el2) >> 2;
  const warm = 2048 + (sinA(st.t * 4 + 20000) >> 3); // 0..4096
  // still air clears the sky and a gale closes it
  const cover = 104 + (((2048 - ((st.k3 + 4096) >> 1)) * 28) >> 11);
  // the backdrop: a dusk sky with two layers of cloud going by on the wind, and the ledge
  for (let y = 0; y < GY; y++) {
    const t = Math.trunc((y * 4096) / GY);
    const r = 8 + ((t * (16 + ((warm * 24) >> 12))) >> 12);
    const g = 10 + ((t * (10 + ((warm * 6) >> 12))) >> 12);
    const b = 28 + ((t * (14 - ((warm * 8) >> 12))) >> 12);
    // the clouds, lit from under near the horizon, grey higher up
    const cr = 18 + ((t * (44 + ((warm * 30) >> 12))) >> 12);
    const cg = 19 + ((t * 22) >> 12);
    const cb = 34 + ((t * 8) >> 12);
    const b1 = st.cu1 >> 16;
    const b2 = st.cu2 >> 16;
    rowNoise(C1, y * 10923 + st.cv1, b1, 6);
    rowNoise(C2, y * 16384 + st.cv2 + 1048576, b2, 8);
    // the two layers read every fourth LED, and the LEDs between read off a line
    let u1 = st.cu1;
    let u2 = st.cu2;
    for (let k = 0; k <= 16; k++, u1 += 11916, u2 += 23832) {
      const i1 = (u1 >> 16) - b1;
      const i2 = (u2 >> 16) - b2;
      const f1 = SMO[(u1 >> 8) & 255];
      const f2 = SMO[(u2 >> 8) & 255];
      const n1 = (C1[i1] * 256 + (C1[i1 + 1] - C1[i1]) * f1) >> 16;
      const n2 = (C2[i2] * 256 + (C2[i2 + 1] - C2[i2]) * f2) >> 16;
      CD[k] = ((n1 * 5) >> 3) + ((n2 * 3) >> 3);
    }
    for (let k = 0; k <= 16; k++) {
      let dn = (CD[k] - cover) * 4;
      if (dn < 0) dn = 0;
      if (dn > 256) dn = 256;
      SKR[k] = (r << 8) + cr * dn;
      SKG[k] = (g << 8) + cg * dn;
      SKB[k] = (b << 8) + cb * dn;
    }
    let i = y * W * 3;
    for (let k = 0; k < 16; k++) {
      let vr = SKR[k];
      let vg = SKG[k];
      let vb = SKB[k];
      const er = (SKR[k + 1] - vr) >> 2;
      const eg = (SKG[k + 1] - vg) >> 2;
      const eb = (SKB[k + 1] - vb) >> 2;
      for (let j = 0; j < 4; j++, i += 3, vr += er, vg += eg, vb += eb) {
        FB[i] = vr >> 8;
        FB[i + 1] = vg >> 8;
        FB[i + 2] = vb >> 8;
      }
    }
  }
  for (let x = 0; x < W; x++) {
    LIT[x] = sunAt(st, (x << 8) + 128, GY8);
    FOOT[x] = 256;
  }
  // the foot of the stack shades the lip of the ledge
  if (st.n > 0) {
    const id = KS[0];
    const fx0 = (PX[id] - SA[id] + 384) >> 8;
    const fx1 = (PX[id] + SA[id] - 384) >> 8;
    for (let x = fx0 - 1; x <= fx1 + 1; x++) if (x >= 0 && x < W) FOOT[x] = x < fx0 || x > fx1 ? 200 : 140;
  }
  for (let y = GY; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const n = LEDGE[(y - GY) * W + x];
      const lip = y === GY ? 34 : y === GY + 1 ? 14 : 0;
      let v = 14 + ((((n >> 4) + lip + 12 - (y - GY)) * LIT[x]) >> 12);
      if (y < GY + 2) v = (v * FOOT[x]) >> 8;
      FB[i] = v;
      FB[i + 1] = (v * 15) >> 4;
      FB[i + 2] = (v * 14) >> 4;
    }
  }
  pose(st);
  for (let k = 0; k < st.n; k++) {
    const id = KS[k];
    const up = k + 1 < st.n ? KS[k + 1] : -1;
    drawStone(id, sunAt(st, PX[id], PY[id]), up >= 0 ? PX[up] : 0, up >= 0 ? SA[up] - 128 : 0);
  }
  if (st.hand >= 0) {
    const id = st.hand;
    handPose(st);
    drawStone(id, sunAt(st, PX[id], PY[id]), 0, 0);
  }
  for (let i = 0; i < st.nf; i++) drawStone(FALL[i], sunAt(st, PX[FALL[i]], PY[FALL[i]]), 0, 0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
