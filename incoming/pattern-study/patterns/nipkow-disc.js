// ===== Patternflow pattern =====
// Title:   Nipkow Disc
// Family:  nipkow
// Idea:    The panel is a window over a spinning Nipkow scanning disc whose centre lies off the panel, so each of its holes sweeps one curved scan line across the glass and stamps a lit dot wherever it passes, brightness taken from a hidden scene of soft discs, bars and blobs drifting and crossing behind the disc, and the dots fade with persistence, so the panel fills with orange-pink arcs that draw a picture line by line.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Nipkow disc, Paul Nipkow, 1884; the scene, the persistence and the drawing original, pattern round 332
// Round:   332
// ===============================
// @matrix 64x128
// @knobs Slip=-1..1, Holes=10..32, Decay=-1..1, Aperture=0..1
//
// Knob 1: Slip. How far the disc is out of step with the scene's own frame clock. At 0, the opening, they are locked: the rings of holes are true circles, every hole reads the scene along the line it sweeps and the picture stands upright in the window. Turned either way, the lines come apart in three ways. The rings wind into a spiral, so each line slants across the window (a ring is read up to one line spacing nearer the centre at one end of the window and one line spacing further at the other, 0.18 turn either side of the middle, so up to two spacings from top to bottom, 17 LED at 10 holes; the slant swells and eases between 0.4 and 1 of that over 60 s) and they fan (the spacing is a quarter wider at one end of the window and a quarter narrower at the other), so the arcs bend, bunch and spread. The picture shears (the inner and the outer lines are read 0.15 turn apart in opposite directions, 0.3 turn from the innermost line to the outermost) and rolls through the window at up to 0.15 turn a second (a hunting rate, 40 per cent either way over 31 s), with a wobble of up to 0.1 turn on two slow clocks of 54 and 81 s. A ring pushed past the outermost line comes back in at the innermost, so the panel stays covered. The sign picks the direction of the slant, the lean and the roll. At 0.5 each is half as strong. At the ends the picture is dimmer, about 60 per cent of the opening's level, because the roll carries the window past the shapes faster than they follow it.
// Knob 2: Holes. How many holes the disc has, so how many scan lines cross the panel: 10 at the opening (the knob is pulled to the bottom of its range), up to 32 at 1 (steps of about one hole). At 10 the lines are 8.4 LED apart and the picture is a few bold curved stripes with black between them; at 16 they are 5.2 LED apart and at 22 3.8 LED apart. From 23 on, a pinhole two LED wide leaves less than a LED and a half between lines, so the lines are drawn as one soft band and the panel shows the scene itself as a single picture (the step from 22 to 23 is a jump in form, and it moves to fewer holes as Aperture rises); at 32 the lines are 2.6 LED apart. Changing the count redraws the picture as the new disc would have drawn it by now, from the top of the panel down, in about half a second at the opening and up to two seconds when the holes are wide.
// Knob 3: Decay. How long a dot lingers after a hole has lit it. The glow falls off with a time constant of 0.22 s at -1, 0.42 s at -0.5, 0.71 s at 0, the opening, 1.14 s at 0.5 and 1.8 s at 1. The disc turns once in 1.5 s and draws a whole picture each turn, so at -1 you see only the bright scanning points and a short tail of the lines, at the opening the lines are drawn and half gone by the time the next ones come, and from about 0.6 up the lines are still lit when the hole comes round again and the panel holds a ghost of the whole picture. A new dot is hotter for its first 45 ms.
// Knob 4: Aperture. The size of each hole. At 0.06, the opening, the hole is a pinhole two LED wide and the scene is read exactly where it passes, so the raster is crisp and each line carries its own detail. The knob has twelve steps; every step adds half an LED to the hole's radius (up to 13 LED wide at 1) and blurs the scene it reads by 1.25 LED (up to 13.75 LED), so the picture softens into broad bands where neighbouring lines share what they see, and the fine detail of the scene is averaged away. A hole wider than the gap between lines also merges the lines into one band.
//
// The picture. A disc turns once in 1.5 s about a centre 30 LED off the left edge, level with the middle of the panel, so the glass shows a window on its rim, a little over a third of a turn wide. The holes sweep up and down through it. The inner ones draw short bows off the left edge, the middle ones long arcs from the top edge to the bottom edge, and the outer ones reach the right edge, so every edge is crossed. Each hole has a ring of its own and draws one line a turn; the rings step evenly across the window and the lines tile the panel. The disc runs up to 3 per cent fast or slow in turn, and each hole sits a little off its place and wanders (up to 0.03 turn) the way a hand-cut disc would. The colour is a Baird televisor's: black ground, a dot that runs from hot pink through hot orange to a near white where the scene is brightest.
//
// The scene. Behind the disc are sixteen soft shapes: round blobs, long bars lying along a line, short bars across it. The panel is a window on them, so the disc only ever shows what its holes read. Each one glides to a new place at random over 4 to 8 s (smooth at both ends), breathes in size on a clock of its own (between 9 and 17 s a breath) and fades in and out on another, so the picture the holes draw never comes round to the same. The sum is cut at a low level and stretched, so where the shapes are thin the ground is plain black and a shape reads as a lit patch with a clear edge. The aperture blurs them and gives back some of the brightness that the blur takes away.
//
// The dots. No dot is stamped one at a time. Each LED keeps the time a hole last crossed it and the brightness the scene gave it, and its age indexes a table of the decay, which is rebuilt only when Decay moves. A LED that the hole crossed since the last frame is read again from the scene and its age is worked out from how far along the sweep it lies, so a hole that crosses ten LEDs in one frame draws them as a smooth line with the right fade between them and not as a block.
//
// The device twin, nipkow-disc.h, draws the same frames: everything is integer arithmetic on tables built at load (a sine, an exponential for the decay, a bell for the shapes, the distance and angle of every LED from the disc centre and a 256-step colour ramp), the clocks count microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. Four tables of 8192 entries (distance, angle, last-scanned time, brightness) come from PFMem; the whole panel is read once per frame, and the picture at load, and again after a turn of Holes or Aperture, is refilled a slice a frame (at most 2048 LEDs looked at and 160 scene reads) so no frame is much longer than the rest, and the panel draws itself in from the top over about half a second.

const W = 64;
const H = 128;
const NPX = W * H;
const CX = -30;
const CY = 62;
const NP = 16;
const NLEV = 12;
const DECN = 3072;
const GN = 96;
const RATE = 2863;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
const EXPT = new Uint16Array(2048);
for (let i = 0; i < 2048; i++) EXPT[i] = Math.round(65535 * Math.exp(-i / 256));
const GAUSS = new Uint8Array(GN);
for (let i = 0; i < GN; i++) GAUSS[i] = Math.round(255 * Math.exp(-i / 16));

// each LED's distance from the disc centre (1/16 LED) and its angle (1/65536 turn)
const R16 = new Uint16Array(NPX);
const A16 = new Uint16Array(NPX);
let RLO16 = 1 << 30;
let RHI16 = 0;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - CX;
    const dy = y + 0.5 - CY;
    const r = Math.round(16 * Math.sqrt(dx * dx + dy * dy));
    const a = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 65536) & 0xffff;
    R16[y * W + x] = r;
    A16[y * W + x] = a;
    if (r < RLO16) RLO16 = r;
    if (r > RHI16) RHI16 = r;
  }
RHI16 += 1;
const SPAN16 = RHI16 - RLO16;
const RMID16 = RLO16 + (SPAN16 >> 1);
const FILLSCAN = 2048;
const FILLSC = 160;

// how far the aperture blurs the scene, 1/16 LED
const BLUR16 = new Int32Array(NLEV);
for (let l = 0; l < NLEV; l++) BLUR16[l] = l * 20;

// how long a dot lingers: the table index step, 4096 / seconds, over 49 settings of Decay
const DEC_S = new Int32Array(49);
for (let i = 0; i <= 48; i++) DEC_S[i] = Math.round(4096 / (0.22 * Math.pow(8.2, Math.pow(i / 48, 0.85))));
const HEAD_S = Math.round(4096 / 0.045);

// from a lit level to a colour: hot pink, hot orange, near white
const RAMP = new Uint8Array(256 * 3);
{
  const KEY = [
    [0, 0, 0, 0],
    [16, 95, 8, 48],
    [40, 175, 24, 82],
    [80, 240, 50, 88],
    [120, 255, 92, 58],
    [170, 255, 150, 60],
    [215, 255, 205, 140],
    [255, 255, 240, 225],
  ];
  for (let s = 0; s + 1 < KEY.length; s++) {
    const [i0, r0, g0, b0] = KEY[s];
    const [i1, r1, g1, b1] = KEY[s + 1];
    for (let i = i0; i <= i1; i++) {
      const f = ((i - i0) * 256) / (i1 - i0) | 0;
      RAMP[i * 3] = r0 + (((r1 - r0) * f) >> 8);
      RAMP[i * 3 + 1] = g0 + (((g1 - g0) * f) >> 8);
      RAMP[i * 3 + 2] = b0 + (((b1 - b0) * f) >> 8);
    }
  }
}

// the hidden scene: sixteen soft shapes in the disc's own frame (angle round the centre, distance from it).
// Each glides to a new place chosen at random, 4 to 8 s a glide, and breathes on a clock of its own.
// distance LED and how far it ranges, radial width and width along the line (1/16 LED), gain Q8, breathing rate
const PR0 = [70, 95, 78, 58, 90, 64, 102, 84, 106, 72, 52, 80, 66, 98, 74, 92];
const PRH = [28, 20, 32, 18, 26, 24, 16, 30, 14, 22, 16, 24, 20, 14, 26, 12];
const PWA = [200, 160, 608, 72, 260, 120, 340, 720, 80, 180, 140, 220, 144, 96, 544, 56];
const PWB = [220, 160, 90, 400, 280, 120, 140, 70, 440, 200, 180, 180, 144, 96, 56, 288];
const PGN = [218, 333, 205, 205, 218, 358, 205, 230, 205, 243, 307, 230, 218, 358, 230, 205];
const RATE_B = [313, 439, 271, 479, 353, 457, 293, 389, 331, 463, 251, 419, 367, 281, 431, 347];
const RATE_G = [211, 349, 257, 389, 227, 331, 281, 359, 241, 373, 263, 317, 223, 397, 277, 337];

function newState() {
  return {
    ready: false, N: 0, L: -1, dIdx: -1, needFill: true, fillNext: NPX,
    clk: 0, P: 0, lastTick: 0, roll: 0,
    ph: new Uint32Array(2 * NP + 8), lastHead: new Int32Array(32),
    fromA: new Int32Array(NP), toA: new Int32Array(NP), dA: new Int32Array(NP),
    fromR: new Int32Array(NP), toR: new Int32Array(NP), dR: new Int32Array(NP),
    tt: new Int32Array(NP), dur: new Int32Array(NP),
    slipQ: 0,
    pAng: new Int32Array(NP), pR: new Int32Array(NP), pIA: new Int32Array(NP), pIB: new Int32Array(NP), pG: new Int32Array(NP),
    head: new Int32Array(32), sweep: new Int32Array(32), invT: new Int32Array(32), dlt: new Int32Array(32),
    stamp: new Uint16Array(NPX), val: new Uint8Array(NPX),
    dec: new Uint16Array(DECN), wt: new Uint8Array(64),
  };
}

function isqrt(n) {
  let x = 0;
  for (let b = 1 << 15; b > 0; b >>= 1) {
    const t = x + b;
    if (t * t <= n) x = t;
  }
  return x;
}

// the hole's footprint across a scan line, 1/8 LED steps out from the line's centre. Lines that would leave
// less than a LED and a half between them are drawn merged, so a fine raster is a soft one and not a hatch.
function buildHole(st) {
  const half = Math.floor(SPAN16 / (4 * st.N)); // half a pitch, 1/8 LED
  let rho = 8 + 4 * st.L;
  if (2 * half - 2 * rho < 13) rho = half + 4;
  for (let i = 0; i < 64; i++) {
    const x = rho + 4 - i;
    let t = x < 0 ? 0 : x > 8 ? 8 : x;
    t = t * 32;
    st.wt[i] = t >= 256 ? 255 : (t * t * (768 - 2 * t)) >> 16;
  }
}

// where shape i goes next: an angle within 0.3 turn of the window's middle (the window as the roll has
// left it), a distance within its range, and 4 to 8 s to get there
function pick(st, i) {
  st.fromA[i] = st.toA[i];
  st.fromR[i] = st.toR[i];
  st.toA[i] = ((st.roll >>> 16) + 270 + ((((rnd32() >>> 16) + (rnd32() >>> 16) - 65535) * 19661) >> 16)) & 0xffff;
  st.toR[i] = PR0[i] * 16 + ((((rnd32() >>> 16) - 32768) * PRH[i] * 16) >> 15);
  st.dur[i] = 4000000 + (rnd32() >>> 16) * 61;
  st.dA[i] = ((st.toA[i] - st.fromA[i]) << 16) >> 16;
  st.dR[i] = st.toR[i] - st.fromR[i];
  st.tt[i] = 0;
}

function init(st) {
  st.ready = true;
  st.P = rnd32();
  for (let i = 0; i < st.ph.length; i++) st.ph[i] = rnd32();
  for (let i = 0; i < NP; i++) {
    st.toA[i] = rnd32() >>> 16;
    st.toR[i] = PR0[i] * 16;
    pick(st, i);
    st.tt[i] = Math.floor(((rnd32() >>> 16) * (st.dur[i] >> 10)) / 64) ; // part way through the first glide
  }
}

export function setup(params) {
  params.st = newState();
}

function buildDecay(st, dIdx) {
  const s = DEC_S[dIdx];
  for (let a = 0; a < DECN; a++) {
    const j = (a * s) >> 12;
    const m = j >= 2048 ? 0 : EXPT[j];
    const h = EXPT[(a * HEAD_S) >> 12 >= 2048 ? 2047 : (a * HEAD_S) >> 12];
    st.dec[a] = (m * (383 + (h >> 10))) >> 16;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.ready) init(st);
  const kv = (input && input.knobValues) || [0, 10, 0, 0.06];
  const slip = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  let N = Math.floor(kv[1] + 0.5);
  N = N < 10 ? 10 : N > 32 ? 32 : N;
  const decay = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const ap = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.slipQ = Math.floor(slip * 4096);
  const dIdx = Math.floor((decay + 1) * 24 + 0.5);
  let L = Math.floor(ap * 12);
  L = L > NLEV - 1 ? NLEV - 1 : L;
  if (dIdx !== st.dIdx) {
    st.dIdx = dIdx;
    buildDecay(st, dIdx);
  }
  if (N !== st.N || L !== st.L) {
    st.N = N;
    st.L = L;
    st.needFill = true;
    buildHole(st);
  }

  let us = Math.round(dt * 1e6);
  us = us > 250000 ? 250000 : us;
  st.clk = (st.clk + us) >>> 0;
  const wow = ((SIN[st.ph[NP + 2] >>> 22] * 60) >> 14) + ((SIN[st.ph[NP + 3] >>> 22] * 35) >> 14);
  st.P = (st.P + Math.imul(us, RATE + wow)) >>> 0;
  for (let i = 0; i < NP; i++) st.ph[i] = (st.ph[i] + Math.imul(us, RATE_B[i])) >>> 0;
  st.ph[NP] = (st.ph[NP] + Math.imul(us, 53)) >>> 0;
  st.ph[NP + 1] = (st.ph[NP + 1] + Math.imul(us, 79)) >>> 0;
  st.ph[NP + 2] = (st.ph[NP + 2] + Math.imul(us, 103)) >>> 0;
  st.ph[NP + 3] = (st.ph[NP + 3] + Math.imul(us, 187)) >>> 0;
  st.ph[NP + 4] = (st.ph[NP + 4] + Math.imul(us, 139)) >>> 0;
  st.ph[NP + 5] = (st.ph[NP + 5] + Math.imul(us, 61)) >>> 0;
  st.ph[NP + 6] = (st.ph[NP + 6] + Math.imul(us, 97)) >>> 0;
  st.ph[2 * NP + 7] = (st.ph[2 * NP + 7] + Math.imul(us, 71)) >>> 0;
  for (let i = 0; i < NP; i++) st.ph[NP + 7 + i] = (st.ph[NP + 7 + i] + Math.imul(us, RATE_G[i])) >>> 0;
  st.roll = (st.roll + Math.imul((us * st.slipQ) >> 12, 645 + ((SIN[st.ph[NP + 4] >>> 22] * 260) >> 14))) >>> 0;

  // the scene as it stands now, blurred by the aperture
  const bl = BLUR16[L];
  for (let i = 0; i < NP; i++) {
    st.tt[i] += us;
    if (st.tt[i] >= st.dur[i]) {
      st.tt[i] -= st.dur[i];
      pick(st, i);
    }
    const s = (((st.tt[i] >> 10) << 12) / (st.dur[i] >> 10)) | 0;
    const e = (((s * s) >> 12) * (12288 - 2 * s)) >> 12;
    st.pAng[i] = (st.fromA[i] + ((st.dA[i] * e) >> 12)) & 0xffff;
    st.pR[i] = st.fromR[i] + ((st.dR[i] * e) >> 12);
    const br = SIN[st.ph[i] >>> 22];
    const a16 = PWA[i] + ((PWA[i] * br) >> 16);
    const b16 = PWB[i] + ((PWB[i] * br) >> 16);
    const A2 = isqrt(a16 * a16 + bl * bl);
    const B2 = isqrt(b16 * b16 + bl * bl);
    st.pIA[i] = (16384 / A2) | 0;
    st.pIB[i] = (16384 / B2) | 0;
    // blurring a shape spreads it and lowers its peak by the ratio of the areas; a quarter of that is given back
    const q = (((a16 * b16 * 1024) / (A2 * B2)) | 0);
    const q2 = isqrt(q * 1024);
    const q4 = isqrt(q2 * 1024);
    const gm = 192 + ((SIN[st.ph[NP + 7 + i] >>> 22] * 64) >> 14); // each shape also fades in and out
    st.pG[i] = (((PGN[i] * ((q2 * q4) >> 10)) >> 10) * gm) >> 8;
  }
}

// brightness 0..255 of the hidden scene at distance r (1/16 LED) and angle a
function scene(st, r, a) {
  let acc = 0;
  for (let i = 0; i < NP; i++) {
    const u = ((r - st.pR[i]) * st.pIA[i]) >> 10;
    if (u * u >= GN * 16) continue;
    const da = ((a - st.pAng[i]) << 16) >> 16;
    const s = (((r * da) >> 6) * 402) >> 16;
    const v = (s * st.pIB[i]) >> 10;
    const idx = (u * u + v * v) >> 4;
    if (idx >= GN) continue;
    acc += (st.pG[i] * GAUSS[idx]) >> 8;
  }
  acc = ((acc - 22) * 350) >> 8;
  acc = acc < 0 ? 16 : acc + 16;
  return acc > 255 ? 255 : acc;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const N = st.N;
  const nowTick = (st.clk >>> 12) & 0xffff;
  const fill = st.needFill;
  if (fill) {
    st.needFill = false;
    st.fillNext = 0;
  }
  const dTick = fill ? 0 : (nowTick - st.lastTick) & 0xffff;
  const step = Math.floor(4294967296 / N);
  const M = Math.floor((N * 16777216) / SPAN16);
  const P16q = Math.floor((SPAN16 * 256) / N);
  const WT = st.wt;
  const rollT = (st.roll >>> 16) & 0xffff;
  const wob = (SIN[st.ph[NP] >>> 22] + SIN[st.ph[NP + 1] >>> 22]) * 3277 >> 14;
  const sq = st.slipQ;
  // Slip also winds the holes' rings into a spiral and fans them: a LED's ring is read at the radius it has
  // plus a shift that grows with its angle round the window (tilt) and with its distance from the middle ring
  // (fan), so the lines slant, bunch and spread. Both are zero at Slip 0.
  const fq = (sq * (992 + ((SIN[st.ph[2 * NP + 7] >>> 22] * 432) >> 14))) >> 12;
  const tc = (P16q * fq) >> 16;
  const fc = (sq * 1420) >> 12;
  const NU = N << 8;
  for (let k = 0; k < N; k++) {
    const off = Math.imul(k, step) >>> 0;
    // each hole sits a little off its place, and wanders: a hand-cut disc
    const j = ((SIN[((st.ph[NP + 5] + Math.imul(k, 0x9e3779b9)) >>> 0) >>> 22] * 1300) >> 14) + ((SIN[((st.ph[NP + 6] + Math.imul(k, 0x7f4a7c15)) >>> 0) >>> 22] * 800) >> 14);
    const now16 = ((((st.P + off) >>> 0) >>> 16) + j) & 0xffff;
    const sw = fill ? 0 : (now16 - st.lastHead[k]) & 0xffff;
    st.lastHead[k] = now16;
    st.head[k] = now16;
    st.sweep[k] = sw;
    st.invT[k] = sw ? ((dTick << 16) / sw) | 0 : 0;
    const shear = (((2 * k + 1 - N) * 9830) / N) | 0;
    st.dlt[k] = (rollT + ((sq * shear) >> 12) + ((sq * wob) >> 12)) & 0xffff;
  }
  st.lastTick = nowTick;

  const stamp = st.stamp, val = st.val, dec = st.dec;
  if (st.fillNext < NPX) {
    // the picture as the disc would have drawn it by now: every LED, at the age its hole last crossed it
    // (all at once on the first frame, a slice a frame after Holes or Aperture moves)
    const revq = Math.floor((4294967296 * 256) / (RATE * 4096));
    const end = Math.min(NPX, st.fillNext + FILLSCAN);
    let reads = 0;
    let i = st.fillNext;
    for (; i < end && reads < FILLSC; i++) {
      val[i] = 0;
      stamp[i] = 0;
      const r = R16[i];
      const a = A16[i];
      const sa = (a << 16) >> 16;
      let d = r + ((sa * tc) >> 16) + ((((sa * (r - RMID16)) >> 8) * fc) >> 18) - RLO16;
      let u = (d * M) >> 16;
      u = u < 0 ? u + NU : u >= NU ? u - NU : u;
      const k = u >> 8;
      const f = (u & 255) - 128;
      const af = f < 0 ? -f : f;
      const w = WT[(af * P16q) >> 17];
      if (!w) continue;
      const dl = (st.head[k] - a) & 0xffff;
      const ageT = ((dl >> 4) * revq) >> 20;
      val[i] = (scene(st, r, (a + st.dlt[k]) & 0xffff) * w) >> 8;
      stamp[i] = (nowTick - ageT) & 0xffff;
      reads++;
    }
    st.fillNext = i;
  }

  for (let i = 0; i < NPX; i++) {
    const r = R16[i];
    const a = A16[i];
    const sa = (a << 16) >> 16;
    let d = r + ((sa * tc) >> 16) + ((((sa * (r - RMID16)) >> 8) * fc) >> 18) - RLO16;
    let u = (d * M) >> 16;
    u = u < 0 ? u + NU : u >= NU ? u - NU : u;
    const k = u >> 8;
    let age = (nowTick - stamp[i]) & 0xffff;
    let cur = age < DECN ? (val[i] * dec[age]) >> 8 : 0;
    const dl = (st.head[k] - a) & 0xffff;
    if (dl < st.sweep[k]) {
      const f = (u & 255) - 128;
      const af = f < 0 ? -f : f;
      const w = WT[(af * P16q) >> 17];
      if (w) {
        const v = (scene(st, r, (a + st.dlt[k]) & 0xffff) * w) >> 8;
        const ageT = (dl * st.invT[k]) >> 16;
        const now = (v * dec[ageT]) >> 8;
        val[i] = v;
        stamp[i] = (nowTick - ageT) & 0xffff;
        age = ageT;
        cur = now;
      }
    }
    if (age >= DECN) val[i] = 0;
    const lv = cur > 255 ? 255 : cur;
    const x = i & 63, y = i >> 6;
    display.setPixel(x, y, RAMP[lv * 3], RAMP[lv * 3 + 1], RAMP[lv * 3 + 2]);
  }
}
