// ===== Patternflow pattern =====
// Title:   Flyball
// Family:  flyball
// Idea:    Watt's centrifugal governor stands on the panel as a feedback loop you can watch go wrong: a spindle spins two red balls out on copper arms as a flywheel speeds up, the collar they lift works a lever that turns a butterfly valve in a steam pipe, and every few seconds a belt is thrown on or off the flywheel, so the engine sags or runs away, the balls swing, the valve answers late, and a chart of engine speed scrolling along the bottom shows the loop settle or hunt without end.
// Author:   patternflow-lab
// Date:     2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the fly-ball governor (James Watt, 1788, on a design by Matthew Boulton; year from memory); the hunting of governors analysed by James Clerk Maxwell, On Governors, 1868; the loop model, the linkage and the drawing original, pattern round 344
// Round:   344
// ===============================
// @matrix 64x128
// @knobs Droop=2.4..8, Lag=0..4, Load=3..7, Heft=0..1
//
// Knob 1: Droop. How far the engine may sag before the governor is at the end of its throw, 2.4 to 8, opening 2.4. It sets the lever: the fulcrum post stands 17.4 LED from the left edge at 2.4 and slides to 12.5 at 8, so the valve end of the lever moves 0.69 of the collar's travel at 2.4 and 0.21 at 8, and the loop gain is 2.5 over Droop. A belt thrown on at 2.4 sags the engine 2.3 percent (3 LED on the chart) and closes the arms 4 degrees. At 8 the same belt sags it 6.8 percent (9 LED) and closes them 13 degrees. From 5 up the loop does not hunt at Load 3 even with Lag 4 and Heft 1, and at Load 7 and Droop 8 the valve cannot make the step up: the arms sit on their inner stop and the engine runs 22 percent slow.
// Knob 2: Lag. Slack and delay between the collar and the valve, 0 to 4, opening 2. A unit is 0.14 s of delay (0.28 s at the opening, 0.56 s at 4) and 3 LED of slot in the valve end of the lever, which is 3 LED long at 0, 9 at the opening and 15 at 4, and its plate swells from 2.5 LED in radius to 4. The pin rides in the slot, and the signal has to cross the slack at every turn. At the opening a belt step rings a swing or two and settles. From 2.7 the loop starts to hunt with no belt at all and from 2.85 it never stops: a swing of 22 percent peak to peak every 2.9 s at 3, and at 4 about 25 percent every 3.5 s with the arms on their stops 15 percent of the time.
// Knob 3: Load. The size of the belts, 3 to 7, opening 3. A belt is that many LED thick, and it wraps the half of the flywheel's rim it touches in a leather arc as wide, so the wheel's outline is 15 LED in radius at 3 and 19 at 7. Each belt adds a drag of 0.03 times Load against the 0.5 of steam the engine needs at its setpoint, which at Droop 2.4 and Lag 0 sags the engine 2.3 percent at 3 and 5.4 at 7, 3 and 7 LED on the chart.
// Knob 4: Heft. The mass of the balls, 0 to 1, opening 0.06. The balls grow from 3.5 LED in radius to 5.25, the copper arms from 2.5 LED thick to 4, and the arms' own swing slows from a period of 1.3 s to 2.9 s at the same damping. At Lag 2 the loop settles up to 0.25 and hunts from 0.3, every 2.7 s at 0.5, and at 1 it swings 37 percent over 3.6 s with the arms on their stops 15 percent of the time. At 1 even Lag 0 hunts, every 2.8 s.
//
// The picture. An engine room seen from the front. At the top the governor: a spindle with a brass hub, two red enamel balls on copper arms, and brass links to a collar. Under it a steam pipe with a dark bore and dashes of steam in it, a butterfly valve in its housing at the left, a gauge on a riser at the right, and a grey lever on a post that joins the collar's hanger to the valve's rod. Below the pipe a flywheel with six teal spokes stands in the light of a furnace at the lower left, which flickers on clocks of 1.30 and 0.71 s. The bottom third is cream paper with a dark blue ink trace and a red pen. Every part is at least two LED thick and nothing is lettered.
//
// The loop. Whole numbers in Q20, stepped 100 times a second. Steam from the chest pulls the engine's speed up, and the belts and the friction pull it down. The balls follow a second order lag toward the angle that speed would hold them at, where the cosine falls by 2.4 per unit of speed, and stop at 75 and 12 degrees from the spindle; at the setpoint they hang at 51.7. The collar's cosine goes through a delay line of up to 56 steps and across the slack to the valve, which eases into its stops as 1.5 x minus 2 x cubed. The steam chest takes 0.12 s to follow the valve and the engine follows the chest. The gauge reads the chest and the butterfly turns with the valve. The fire's draught swells and falls on two clocks of 37.0 and 23.3 s, so the steam an open valve passes is 0.86 to 1.14 of its size, the furnace's light follows it, and the engine never settles to the same place twice.
//
// The belts. The picture opens with one belt on the right of the flywheel. Every 6 to 25 s, drawn at random, the load changes: from one belt a coin throws a second on from the left or the first off, and from two belts or none the next event brings it back to one. The very first event is always the second belt, so the picture opens with a step on the chart. A belt slides on or off in 0.6 s and its cleats creep at the engine's speed.
//
// The chart. Engine speed goes into a 512 entry history every 50 ms. The paper shows the last 15 s in 60 columns of 0.25 s, the trace read between samples so that it slides and does not step, with a rule every 4 s. The setpoint is the rust line at row 108, one percent of speed is 1.3 LED, and the trace is 3 LED thick, so it can swing 11 percent either way before it meets the edge of the paper. The loop is first run 40 s ahead, 4000 steps, with the first load event 30 to 36 s in, so the chart opens holding a step.
//
// The device twin, flyball.h, draws the same frames: the loop is integers with 64 bit products, the sine and the sphere's shading come from integer tables, nothing in a LED costs a library call, and every random number is a 32 bit draw (one or two for a load event, one for each of the draught's clocks at the start), so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const ONE = 1048576; // Q20
const STEP_US = 10000; // the loop runs at 100 steps a second

// the loop, Q20
const C0 = 650117; // cos of the arm angle when the engine runs at its setpoint (0.62)
const GA = 2516582; // how far the arms' equilibrium moves a unit of speed (2.4)
const CMIN = 271391; // arm stops: 75 degrees out
const CMAX = 1025662; // and 12 degrees
const KE = 6291; // engine: 0.6 a second a step
const FRIC = 209715;
const LOAD0 = 314573;
const ALPHA = 83886; // steam chest, 0.12 s
const QRATE = 16777; // belt on or off in 0.6 s
const HALF = 524288;
const WMIN = 52429;
const WMAX = 2097152;
const KVNUM = 671088640; // 2.5 * 256 * ONE: lever gain by droop
const RHONUM = 109227; // lever arm ratio by droop, Q8 * 256

// geometry, Q4 LED
const HX = 520;
const HY = 112;
const LA = 384; // arm
const MM = 192; // link attach
const CQ = 384; // collar travel for a unit of c
const TILT = 77;
const YF = 478; // lever level at the setpoint
const XP = 472; // lever, hanger end
const XE = 144; // lever, valve end
const VCX = 144;
const VCY = 736;
const FCX = 520;
const FCY = 1120;

// sine in Q14, 1024 steps a turn: a parabola lifted by the 0.225 correction, integers only so the twin's table is the same table
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) {
  const h = i & 511, t = (h * (512 - h)) >> 2;
  const y = t + ((((t * (t - 16384)) >> 14) * 3686) >> 14);
  SIN[i] = i < 512 ? y : -y;
}

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// sin of the arm angle in Q14 by cos in Q10
const SQ1 = new Int16Array(1025);
for (let i = 0; i <= 1024; i++) SQ1[i] = isqrt(((1 << 20) - i * i) * 256);
// the z of a unit sphere's normal, Q8, by (x^2 + y^2) >> 8 in Q8
const SQT = new Uint16Array(257);
for (let i = 0; i <= 256; i++) SQT[i] = isqrt((256 - i) << 8);
// shading across a round bar, 0 at the lit edge to 32 at the far one
const PROF = new Uint8Array(33);
for (let u = 0; u <= 32; u++) PROF[u] = u < 10 ? 8 + u * 2 : 28 - (((u - 10) * 18) / 22 | 0);

// materials: dark, mid, light
const MATS = [
  [20, 26, 36, 72, 86, 104, 170, 188, 206], // 0 gunmetal
  [34, 42, 54, 128, 144, 162, 226, 236, 248], // 1 steel
  [64, 24, 10, 196, 96, 44, 255, 188, 116], // 2 copper
  [76, 52, 10, 212, 162, 42, 255, 234, 140], // 3 brass
  [44, 3, 10, 204, 24, 32, 255, 160, 140], // 4 red enamel
  [4, 26, 34, 14, 96, 104, 120, 214, 206], // 5 green-blue enamel
  [30, 18, 10, 118, 76, 42, 214, 168, 104], // 6 leather
];
const RAMP = new Uint8Array(MATS.length * 96);
for (let m = 0; m < MATS.length; m++)
  for (let i = 0; i < 32; i++)
    for (let c = 0; c < 3; c++) {
      const d = MATS[m][c], mid = MATS[m][3 + c], l = MATS[m][6 + c];
      RAMP[(m * 32 + i) * 3 + c] = i <= 16 ? d + (((mid - d) * i / 16) | 0) : mid + (((l - mid) * (i - 16) / 15) | 0);
    }

// the room behind the machine
const BGROW = new Uint8Array(90 * 3);
for (let y = 0; y < 90; y++) {
  BGROW[y * 3] = 9 + ((y * 4 / 89) | 0);
  BGROW[y * 3 + 1] = 11 - ((y * 2 / 89) | 0);
  BGROW[y * 3 + 2] = 20 - ((y * 6 / 89) | 0);
}
// the furnace's light on rows 56 to 89
const GL = new Uint8Array(34 * 64);
for (let y = 56; y < 90; y++)
  for (let x = 0; x < 64; x++) {
    const dx = x - 6, dy = y - 102;
    let g1 = 255 - ((isqrt(dx * dx + dy * dy) * 255 / 62) | 0);
    g1 = g1 < 0 ? 0 : g1;
    let g2 = (y - 66) * 7;
    g2 = g2 < 0 ? 0 : g2;
    GL[(y - 56) * 64 + x] = g1 > g2 ? g1 : g2;
  }

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

const mulq = (a, b) => Math.floor((a * b) / ONE);

function newState() {
  return {
    ready: false, first: true, acc: 0, cnt: 0,
    w: ONE, c: C0, cv: 0, head: 0, bk: 0, yr: 0, s: HALF, v: HALF, q: ONE, nt: 1, tl: 0,
    ring: new Int32Array(64).fill(C0),
    chart: new Int16Array(512).fill(4096), ch: 0,
    phi: 0, fw: 0, bp: 0, stm: 0, g1: 0x1234567, g2: 0x7654321, p1: 0, p2: 0, sup: ONE,
    kv: 0, rho: 0, nd: 0, sl: 0, wa2: 0, za: 0, dL: 0, belt: 2, slot: 0,
    fb: new Uint8Array(W * H * 3),
  };
}

function event(st) {
  if (st.first) {
    st.first = false;
    st.nt = 2;
  } else if (st.nt === 1) st.nt = rnd32() >>> 31 ? 2 : 0;
  else st.nt = 1;
  st.tl += 6000000 + (rnd32() >>> 16) * 290;
}

function step(st) {
  st.tl -= STEP_US;
  if (st.tl <= 0) event(st);
  const dq = st.nt * ONE - st.q;
  st.q += dq > QRATE ? QRATE : dq < -QRATE ? -QRATE : dq;
  const load = LOAD0 + mulq(st.q - ONE, st.dL);

  // the balls: a second order lag toward where this speed would hold them
  let ceq = C0 - mulq(GA, st.w - ONE);
  ceq = ceq < CMIN ? CMIN : ceq > CMAX ? CMAX : ceq;
  st.cv += mulq(st.wa2, ceq - st.c) - mulq(st.za, st.cv);
  st.c += st.cv;
  if (st.c < CMIN) { st.c = CMIN; if (st.cv < 0) st.cv = 0; }
  else if (st.c > CMAX) { st.c = CMAX; if (st.cv > 0) st.cv = 0; }

  // the linkage: a delay line, then slack
  st.ring[st.head] = st.c;
  const cd = st.ring[(st.head - st.nd) & 63];
  st.head = (st.head + 1) & 63;
  const e = cd - C0, hs = st.sl >> 1;
  if (e - st.bk > hs) st.bk = e - hs;
  else if (st.bk - e > hs) st.bk = e + hs;
  st.yr = mulq(st.bk, st.kv);
  if (st.yr > HALF) st.yr = HALF;
  else if (st.yr < -HALF) st.yr = -HALF;
  // the valve eases into its stops: 1.5 x - 2 x^3
  st.v = HALF + mulq(1572864, st.yr) - 2 * mulq(mulq(st.yr, st.yr), st.yr);

  // the fire's draught swells and falls on two clocks of 37.0 and 23.3 s: the steam an open valve passes is 0.86 to 1.14 of its size
  st.p1 = (st.p1 + 1160000) >>> 0;
  st.p2 = (st.p2 + 1843000) >>> 0;
  st.sup = ONE + 6 * SIN[st.p1 >>> 22] + 3 * SIN[st.p2 >>> 22];
  // steam chest, then the engine
  st.s += mulq(mulq(st.v, st.sup) - st.s, ALPHA);
  st.w += mulq(st.s - load - mulq(FRIC, st.w), KE);
  st.w = st.w < WMIN ? WMIN : st.w > WMAX ? WMAX : st.w;

  const w16 = st.w >> 4;
  st.phi = (st.phi + w16 * 295) >>> 0;
  st.fw = (st.fw + w16 * 406) >>> 0;
  st.bp = (st.bp + w16 * 450) >>> 0;
  st.stm = (st.stm + (st.s >> 4) * 1474) >>> 0;
  st.g1 = (st.g1 + 33036000) >>> 0;
  st.g2 = (st.g2 + 60500000) >>> 0;
  if (++st.cnt === 5) {
    st.cnt = 0;
    st.ch = (st.ch + 1) & 511;
    st.chart[st.ch] = st.w >> 8;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [2.4, 2, 3, 0.06];
  const d256 = Math.floor((kv[0] < 2.4 ? 2.4 : kv[0] > 8 ? 8 : kv[0]) * 256);
  const l256 = Math.floor((kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1]) * 256);
  const k256 = Math.floor((kv[2] < 3 ? 3 : kv[2] > 7 ? 7 : kv[2]) * 256);
  const h256 = Math.floor((kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3]) * 256);
  st.kv = Math.floor(KVNUM / d256);
  st.rho = Math.floor(RHONUM / d256);
  st.nd = (l256 * 14) >> 8;
  st.sl = l256 * 102;
  st.slot = 48 + ((l256 * 48) >> 8);
  const wa = 1280 - ((717 * h256) >> 8);
  st.wa2 = (wa * wa * 105) >> 16;
  st.za = wa * 29;
  st.dL = (k256 * 31457) >> 8;
  st.belt = (k256 + 128) >> 8;
  st.h256 = h256;

  if (!st.ready) {
    st.ready = true;
    st.tl = 30000000 + (rnd32() >>> 16) * 92;
    st.p1 = rnd32();
    st.p2 = rnd32();
    for (let i = 0; i < 4000; i++) step(st);
  }

  let us = Math.round(dt * 1e6);
  if (us > 250000) us = 250000;
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

// ---- drawing ---------------------------------------------------------------
let fb = null;
let cr = 0, cg = 0, cb = 0;

function setc(mat, idx, dim) {
  const i = (mat * 32 + idx) * 3;
  cr = (RAMP[i] * dim) >> 8;
  cg = (RAMP[i + 1] * dim) >> 8;
  cb = (RAMP[i + 2] * dim) >> 8;
}

function put(x, y, r, g, b) {
  const i = (y * W + x) * 3;
  fb[i] = r;
  fb[i + 1] = g;
  fb[i + 2] = b;
}

// lay the current colour over a pixel, cov 0..256
function lay(x, y, cov) {
  const i = (y * W + x) * 3;
  fb[i] += ((cr - fb[i]) * cov) >> 8;
  fb[i + 1] += ((cg - fb[i + 1]) * cov) >> 8;
  fb[i + 2] += ((cb - fb[i + 2]) * cov) >> 8;
}

// a round bar from (x0, y0) to (x1, y1), radius rad, all Q4 LED
function capsule(x0, y0, x1, y1, rad, mat, dim) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = isqrt(dx * dx + dy * dy);
  let ux = 16384, uy = 0;
  if (len > 0) {
    ux = Math.trunc((dx * 16384) / len);
    uy = Math.trunc((dy * 16384) / len);
  }
  const flip = uy < ux;
  const rO = rad + 8, rI = rad > 8 ? rad - 8 : 0;
  const rO2 = rO * rO, rI2 = rI * rI, span = rO2 - rI2;
  const tmul = Math.trunc(65536 / rad);
  const xa = Math.max(0, (Math.min(x0, x1) - rO) >> 4), xb = Math.min(W - 1, (Math.max(x0, x1) + rO) >> 4);
  const ya = Math.max(0, (Math.min(y0, y1) - rO) >> 4), yb = Math.min(H - 1, (Math.max(y0, y1) + rO) >> 4);
  for (let py = ya; py <= yb; py++) {
    const ay = (py << 4) + 8 - y0;
    for (let px = xa; px <= xb; px++) {
      const ax = (px << 4) + 8 - x0;
      const along = (ax * ux + ay * uy) >> 14;
      let perp = (ay * ux - ax * uy) >> 14;
      const da = along < 0 ? -along : along > len ? along - len : 0;
      const d2 = perp * perp + da * da;
      if (d2 >= rO2) continue;
      const cov = d2 <= rI2 ? 256 : Math.trunc(((rO2 - d2) * 256) / span);
      if (flip) perp = -perp;
      let u = ((rad - perp) * tmul) >> 12;
      u = u < 0 ? 0 : u > 32 ? 32 : u;
      setc(mat, PROF[u], dim);
      lay(px, py, cov);
    }
  }
}

// a shaded sphere, light from the upper left
function ball(cx, cy, rad, mat, dim) {
  const rO = rad + 8, rI = rad > 8 ? rad - 8 : 0;
  const rO2 = rO * rO, rI2 = rI * rI, span = rO2 - rI2;
  const xa = Math.max(0, (cx - rO) >> 4), xb = Math.min(W - 1, (cx + rO) >> 4);
  const ya = Math.max(0, (cy - rO) >> 4), yb = Math.min(H - 1, (cy + rO) >> 4);
  for (let py = ya; py <= yb; py++) {
    const dy = (py << 4) + 8 - cy;
    for (let px = xa; px <= xb; px++) {
      const dx = (px << 4) + 8 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rO2) continue;
      const cov = d2 <= rI2 ? 256 : Math.trunc(((rO2 - d2) * 256) / span);
      const nx = Math.trunc((dx * 256) / rad), ny = Math.trunc((dy * 256) / rad);
      let s = (nx * nx + ny * ny) >> 8;
      s = s > 256 ? 256 : s;
      const v = (nx * -115 + ny * -141 + SQT[s] * 179) >> 8;
      let idx = ((v + 77) * 95) >> 10;
      idx = idx < 0 ? 0 : idx > 31 ? 31 : idx;
      setc(mat, idx, dim);
      lay(px, py, cov);
    }
  }
}

// a ring between rIn and rOut; half 1 keeps the left of the centre, 2 the right; alpha 0..256
function ring(cx, cy, rOut, rIn, mat, half, alpha) {
  const oO = rOut + 8, oI = rOut - 8, iO = rIn + 8, iI = rIn > 8 ? rIn - 8 : 0;
  const oO2 = oO * oO, oI2 = oI * oI, iO2 = iO * iO, iI2 = iI * iI;
  const xa = Math.max(0, (cx - oO) >> 4), xb = Math.min(W - 1, (cx + oO) >> 4);
  const ya = Math.max(0, (cy - oO) >> 4), yb = Math.min(H - 1, (cy + oO) >> 4);
  for (let py = ya; py <= yb; py++) {
    const dy = (py << 4) + 8 - cy;
    for (let px = xa; px <= xb; px++) {
      const dx = (px << 4) + 8 - cx;
      if (half === 1 && dx > 0) continue;
      if (half === 2 && dx < 0) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= oO2 || d2 <= iI2) continue;
      let cov = d2 <= oI2 ? 256 : Math.trunc(((oO2 - d2) * 256) / (oO2 - oI2));
      if (d2 < iO2) {
        const h = Math.trunc(((d2 - iI2) * 256) / (iO2 - iI2));
        cov = cov < h ? cov : h;
      }
      cov = (cov * alpha) >> 8;
      let idx = 16 + Math.trunc((-(3 * dx + 4 * dy) * 12) / (5 * rOut));
      idx = idx < 3 ? 3 : idx > 29 ? 29 : idx;
      setc(mat, idx, 256);
      lay(px, py, cov);
    }
  }
}

// a flat disc
function disc(cx, cy, rad, r, g, b) {
  const rO = rad + 8, rI = rad > 8 ? rad - 8 : 0;
  const rO2 = rO * rO, rI2 = rI * rI, span = rO2 - rI2;
  const xa = Math.max(0, (cx - rO) >> 4), xb = Math.min(W - 1, (cx + rO) >> 4);
  const ya = Math.max(0, (cy - rO) >> 4), yb = Math.min(H - 1, (cy + rO) >> 4);
  cr = r; cg = g; cb = b;
  for (let py = ya; py <= yb; py++) {
    const dy = (py << 4) + 8 - cy;
    for (let px = xa; px <= xb; px++) {
      const dx = (px << 4) + 8 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rO2) continue;
      lay(px, py, d2 <= rI2 ? 256 : Math.trunc(((rO2 - d2) * 256) / span));
    }
  }
}

// a rectangle of whole LEDs shaded across its short side (across 0: by rows, 1: by columns)
function slab(x0, y0, x1, y1, mat, across, dim) {
  const n = across ? x1 - x0 + 1 : y1 - y0 + 1;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const k = across ? x - x0 : y - y0;
      setc(mat, PROF[Math.trunc(((k * 2 + 1) * 16) / n)], dim);
      put(x, y, cr, cg, cb);
    }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  fb = st.fb;

  // the room
  for (let y = 0; y < 90; y++) {
    const r = BGROW[y * 3], g = BGROW[y * 3 + 1], b = BGROW[y * 3 + 2];
    for (let x = 0; x < W; x++) put(x, y, r, g, b);
  }

  const c = st.c;
  const s14 = SQ1[c >> 10];
  const ph = st.phi >>> 22;
  const cs = SIN[(ph + 256) & 1023], sn = SIN[ph];
  const yc = HY + ((CQ * c) >> 20); // the collar
  const py = yc + 192; // where the hanger meets the lever
  const rho = st.rho;
  const xf = XE + Math.trunc(((XP - XE) * rho) / (256 + rho)); // the fulcrum
  const ey = YF + (((YF - py) * rho) >> 8); // the lever's valve end
  const half = st.slot >> 1;
  let pin = YF - (st.yr >> 12); // the rod's pin: the valve's own signal
  pin = pin < ey - half ? ey - half : pin > ey + half ? ey + half : pin;

  // spindle, down behind the flywheel
  capsule(HX, HY, HX, FCY, 24, 1, 256);
  drawBelts(st);

  // the steam pipe, a section: walls and a dark bore
  slab(0, 42, 63, 49, 0, 0, 256);
  for (let y = 44; y <= 47; y++)
    for (let x = 0; x < W; x++) put(x, y, x < 15 ? 14 : 6, x < 15 ? 32 : 12, x < 15 ? 48 : 20);
  const so = st.s < 0 ? 0 : st.s;
  if (so > 40000) {
    const dl = 2 + ((so * 4) >> 20);
    const sp = st.stm >>> 26;
    let bright = (so * 256) >> 19;
    bright = bright > 256 ? 256 : bright;
    const r = 60 + ((150 * bright) >> 8), g = 80 + ((170 * bright) >> 8), b = 96 + ((150 * bright) >> 8);
    for (let k = 0; k < 6; k++) {
      const x0 = 15 + ((sp + k * 10) & 63) % 56;
      for (let x = x0; x < x0 + dl && x < W; x++) {
        put(x, 45, r, g, b);
        put(x, 46, r, g, b);
      }
    }
  }

  // the gauge on a riser: the steam chest's pressure
  capsule(880, 656, 880, 688, 16, 0, 256);
  ball(880, 560, 100, 3, 256);
  disc(880, 560, 74, 10, 18, 22);
  const na = (-384 + ((768 * so) >> 20)) & 1023;
  capsule(880, 560, 880 + ((58 * SIN[na]) >> 14), 560 - ((58 * SIN[(na + 256) & 1023]) >> 14), 12, 4, 256);

  // lever post, rod, valve housing and the butterfly in it
  capsule(xf, YF, xf, 672, 16, 0, 256);
  capsule(XE, pin, XE, 720, 16, 1, 256);
  ring(VCX, VCY, 104, 72, 0, 0, 256);
  disc(VCX, VCY, 72, 8, 14, 22);
  const al = (((ONE - st.v) * 256) >> 20) & 1023;
  const ca = SIN[(al + 256) & 1023], sa = SIN[al];
  capsule(VCX - ((67 * ca) >> 14), VCY - ((67 * sa) >> 14), VCX + ((67 * ca) >> 14), VCY + ((67 * sa) >> 14), 16, 3, 256);

  drawFlywheel(st);

  // lever, with its slotted end
  capsule(XP, py, XE, ey, 24, 1, 256);
  capsule(XE, ey - half, XE, ey + half, 40 + ((st.slot - 48) >> 3), 1, 256);
  capsule(XE, ey - half, XE, ey + half, 20, 0, 256);
  ball(XE, pin, 26, 3, 256);
  ball(xf, YF, 28, 3, 256);
  slab(28, 52, 37, 56, 0, 0, 256);

  // governor
  slab(21, 0, 44, 2, 0, 0, 256);
  slab(28, 3, 37, 5, 0, 0, 256);
  const h256 = st.h256;
  const ra = 20 + ((12 * h256) >> 8);
  const rb = 56 + ((28 * h256) >> 8);
  const reach = (LA * s14) >> 14, reachM = (MM * s14) >> 14;
  const by0 = HY + ((LA * c) >> 20), bym = HY + ((MM * c) >> 20);
  const tilt = (TILT * s14) >> 14;
  const tiltM = Math.trunc((tilt * MM) / LA);
  for (let o = 0; o < 2; o++) {
    const sg = (o === 0) === (sn >= 0) ? -1 : 1;
    if (o === 1) {
      capsule(492, yc, 548, yc, 35, 3, 256);
      capsule(XP, yc, XP, py, 16, 1, 256);
    }
    const depth = sg * sn;
    const dim = 202 + ((54 * depth) >> 14);
    const bx = HX + sg * ((reach * cs) >> 14);
    const by = by0 + ((tilt * depth) >> 14);
    const ax = HX + sg * ((reachM * cs) >> 14);
    const ay = bym + ((tiltM * depth) >> 14);
    capsule(ax, ay, sg > 0 ? 548 : 492, yc - 16, 16, 1, dim);
    capsule(HX, HY, bx, by, ra, 2, dim);
    ball(bx, by, rb + ((rb * depth) >> 17), 4, dim);
  }
  ball(HX, HY, 36, 3, 256);

  // the furnace's light
  const fk = ((205 + ((SIN[st.g1 >>> 22] * 30) >> 14) + ((SIN[st.g2 >>> 22] * 20) >> 14)) * st.sup) >> 20;
  for (let y = 56; y < 90; y++)
    for (let x = 0; x < W; x++) {
      const g = (GL[(y - 56) * 64 + x] * fk) >> 8;
      if (g === 0) continue;
      const i = (y * W + x) * 3;
      let v = fb[i] + ((g * 160) >> 8); fb[i] = v > 255 ? 255 : v;
      v = fb[i + 1] + ((g * 60) >> 8); fb[i + 1] = v > 255 ? 255 : v;
      v = fb[i + 2] + ((g * 10) >> 8); fb[i + 2] = v > 255 ? 255 : v;
    }

  drawChart(st);

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
    }
}

// the belts thrown on the flywheel: one from each side, as wide as the load's step
function drawBelts(st) {
  const t = st.belt;
  const bpl = st.bp >>> 28;
  for (let k = 0; k < 2; k++) {
    let e = k === 0 ? st.q : st.q - ONE;
    e = e < 0 ? 0 : e > ONE ? ONE : e;
    if (e === 0) continue;
    const reach = (e * 31) >> 20;
    const x0 = k === 0 ? 63 - reach : 0, x1 = k === 0 ? 63 : reach;
    for (let run = 0; run < 2; run++) {
      const y0 = run === 0 ? 58 - t : 82;
      for (let y = y0; y < y0 + t; y++) {
        const u = run === 0 ? y - y0 : t - 1 - (y - y0);
        const dir = (k === 0) === (run === 0) ? -1 : 1;
        for (let x = x0; x <= x1; x++) {
          setc(6, ((x + dir * bpl) & 7) < 3 ? 27 : 12 + Math.trunc((u * 8) / t), 256);
          put(x, y, cr, cg, cb);
        }
      }
    }
    const aa = e <= 838861 ? 0 : Math.min(256, ((e - 838861) * 5) >> 12);
    if (aa > 0) ring(FCX, FCY, (12 + t) * 16, 192, 6, k === 0 ? 1 : 2, aa);
  }
}

function drawFlywheel(st) {
  ring(FCX, FCY, 192, 150, 5, 0, 256);
  const a = st.fw >>> 22;
  for (let k = 0; k < 6; k++) {
    const i = (a + k * 171) & 1023;
    const sx = SIN[(i + 256) & 1023], sy = SIN[i];
    capsule(FCX + ((52 * sx) >> 14), FCY + ((52 * sy) >> 14), FCX + ((150 * sx) >> 14), FCY + ((150 * sy) >> 14), 18, 5, 256);
  }
  ball(FCX, FCY, 46, 3, 256);
  const i = (a + 85) & 1023;
  ball(FCX + ((104 * SIN[(i + 256) & 1023]) >> 14), FCY + ((104 * SIN[i]) >> 14), 30, 3, 256);
}

function drawChart(st) {
  for (let y = 90; y < 128; y++)
    for (let x = 0; x < W; x++) put(x, y, 28, 34, 44);
  for (let y = 93; y < 125; y++)
    for (let x = 2; x < 62; x++) put(x, y, 184, 170, 132);
  // rules that scroll with the paper
  const frac = Math.trunc(((st.cnt * STEP_US + st.acc) * 256) / (5 * STEP_US));
  const paper = (st.ch * 256 + frac) % 20480;
  for (let k = 0; k < 4; k++) {
    const x = 61 - Math.trunc((paper + k * 20480) / 1280);
    if (x < 2) break;
    for (let y = 93; y < 125; y++) put(x, y, 168, 152, 114);
  }
  for (let x = 2; x < 62; x++) put(x, 108, 150, 74, 56);

  let prev = -1;
  const wcur = st.w >> 8;
  for (let x = 2; x < 62; x++) {
    const D = (61 - x) * 1280;
    let val;
    if (D < frac) val = wcur + Math.floor(((st.chart[st.ch] - wcur) * D) / (frac || 1));
    else {
      const kk = (D - frac) >> 8, r = (D - frac) & 255;
      const a = st.chart[(st.ch - kk) & 511], b = st.chart[(st.ch - kk - 1) & 511];
      val = a + (((b - a) * r) >> 8);
    }
    let y = 108 - ((((val - 4096) * 130) + 2048) >> 12);
    y = y < 94 ? 94 : y > 122 ? 122 : y;
    const top = prev < 0 || y < prev ? y : prev;
    const bot = (prev < 0 || y > prev ? y : prev) + 2;
    for (let yy = top; yy <= bot; yy++) put(x, yy, 22, 26, 66);
    prev = y;
  }
  // the pen
  for (let yy = prev - 1; yy <= prev + 2; yy++)
    for (let x = 59; x < 62; x++) put(x, yy, 214, 40, 30);
}
