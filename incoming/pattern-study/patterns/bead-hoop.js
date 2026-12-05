// ===== Patternflow pattern =====
// Title:   Bead Hoop
// Family:  beadhoop
// Idea:    Hoops of different radii turn on one vertical shaft, each carrying a glowing bead that rests at the bottom until the spin passes that hoop's own critical speed and then climbs to the latitude the spin sets, so the beads lift off one hoop after another as the shaft speeds up and the blurred wires gather into a stack of ghost spheres.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the bead on a rotating hoop, the textbook pitchfork bifurcation (no named author, the equation of motion is standard); the stack of hoops, the shaft's inertia and tilt, the gusts and the drawing original, pattern round 350
// Round:   350
// ===============================
// @matrix 64x128
// @knobs Spin=1.25..3.6, Hoops=3..6, Friction=0.2..6, Cant=0.06..0.4
//
// Knob 1: Spin. Where the shaft is driven, as a multiple of the biggest hoop's critical speed, from 1.25 (the opening) to 3.6. Each hoop has its own critical speed, lower for a bigger hoop, and below it the bead rests at the bottom; above it the bead climbs to the latitude where cos(angle) is the square of critical over actual speed. At 1.25 the biggest hoop's bead is up and the small ones rest, drifting up and down the stack as the speed wanders; at 3.6 every bead rides near the equator inside a bright ghost sphere. The shaft takes a few seconds to follow the knob.
// Knob 2: Hoops. How many hoops are on the shaft, 3 to 6, and 3 when it opens. Radii all differ, the biggest at the bottom, and shrink with the count so the stack fits the panel: three hoops of 25, 20 and 14 LED radius, six of 18 down to 10, so six give the thresholds close together and the beads lift off in quick order. The hoops slide to their new places.
// Knob 3: Friction. The damping of each bead, 0.2 a second at the opening to 6. Low, the beads overshoot, ring and slosh round their latitude for long and the lit band their path leaves is a wide belt of rings; high, they settle at once, sit still on one clean ring and lift off slowly near the threshold.
// Knob 4: Cant. The tilt of the shaft from vertical, in radians, 0.06 (the opening, a sharp bifurcation) to 0.4. A tilted shaft leans the whole stack on the panel, and gravity gains a part that turns with each hoop, so the beads lean to one side, climb gradually instead of lifting off and swing round once a turn.
//
// The picture. A steel shaft down the middle of a deep navy ground whose faint glow wanders across the panel and drifts between blue and violet, a collar on the shaft at each hoop. Each hoop is a wire circle in a plane through the shaft, seen from a little above, so it is an ellipse that tumbles as the azimuth advances. The wire is the bright line with fading earlier phases behind it, a faint ghost sphere (a disc with a bright rim) stands behind each, and the bead is a warm white disc with a halo that is smaller and dimmer when it is behind the shaft. Under each bead its path is drawn as warm rings at the latitudes it has lately visited. Cool cyan to violet for the hoops, warm for the beads. Every 9 to 26 s each hoop picks a new size, height, place on the colour ramp and ghost brightness at random and glides there, and breathes a little besides on a slow clock of its own.
//
// The motion. Per hoop the angle from the bottom obeys theta'' = sin(theta) (W^2 cos(theta) - g/R cos(eps)) + (g/R) cos(theta) sin(eps) cos(phi) - friction theta', where W is the shaft's speed, eps the cant and phi the hoop's azimuth: gravity along the tilted shaft and the part of it across the shaft that turns with the hoop. It is stepped at 250 a second in single precision. The shaft follows the knob with a lag of 2.6 s and three slow swells of about 23, 41 and 67 s that move it by up to 29 percent, so it is never the same twice, and gusts at random times kick one bead. The first update runs ten seconds of it in forty steps.
//
// The device twin, bead-hoop.h, draws the same frames: the float model is written in the same order of operations (every step rounded to single precision here with Math.fround), the tables are integer (a sine from Bhaskara's rational formula), the clocks count microseconds and every random number is one 32-bit draw.

const W = 64;
const H = 128;
const F = Math.fround;
const NMAX = 6;
const STEP_US = 4000; // 250 model steps a second
const HS = F(0.004);
const MAXUS = 100000;
const PRE_CHUNKS = 40;
const PRE_US = 250000;

const WC1 = F(3); // critical speed of the biggest hoop, rad/s
const INVWC = F(1 / 3);
const TWO_PI = F(6.2831855);
const PI = F(3.1415927);
const K_IDX = F(162.97466); // table steps a radian
const INV14 = F(1 / 16384);
const INV16 = F(1 / 65536);
const FADEK = F(42.6); // a hoop under 6 LED fades in as it grows
const LAGO = F(0.0015384615); // 0.004 / 2.6: the shaft follows its target
const LAYK = F(0.0066666668); // 0.004 / 0.6: the hoops slide to their places
const BANDK = F(0.00000065); // a band edge relaxes toward the bead with a 1.5 s lag
const EKK = F(0.0000005); // the swing's energy is averaged over 2 s
const RK = F(0.0013333334); // 0.004 / 3: a hoop glides to its new size, height and tint over 3 s
const WMAX = F(30);
const KMIN = F(0.25);
const KSPAN = F(0.95);

const CPS = 15651; // cos and sin of the 0.3 rad the panel is looked at from above, Q14
const SPS = 4842;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// sine in Q14, 1024 steps a turn (Bhaskara's rational formula)
const SIN = new Int16Array(1024);
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}

// layout of n hoops, from the top: where the hub is, how big the hoop is and g/R (the critical speed squared)
const YTAB = new Float32Array(7 * NMAX);
const RTAB = new Float32Array(7 * NMAX);
const GTAB = new Float32Array(7 * NMAX);
{
  const RBIG = [0, 0, 0, 25, 22, 20, 18];
  for (let n = 3; n <= 6; n++) {
    const sp = F(112 / n);
    for (let i = 0; i < n; i++) {
      const f = F(1 - F(F(0.42) * F(F(n - 1 - i) / F(n - 1))));
      YTAB[n * NMAX + i] = F(8 + F(F(i + 0.5) * sp));
      RTAB[n * NMAX + i] = F(F(RBIG[n]) * f);
      GTAB[n * NMAX + i] = F(F(WC1 * WC1) / f);
    }
  }
}
const TK = [150, 88]; // how bright each earlier phase of the wire is
const OFF = [0, 391, 782, 149, 540, 931]; // each hoop's azimuth, apart by the golden angle

// the profile of a splat, by distance squared over radius squared in 1/256: a smooth step from 256 to 0
const PROF = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const u = 256 - i;
  PROF[i] = (u * u * (768 - 2 * u)) >> 16;
}
// the ghost sphere's fill: dim in the middle, brighter toward the rim
const FILL = new Uint8Array(256);
for (let i = 0; i < 256; i++) FILL[i] = 22 + ((i * i * 150) >> 16) + ((i * 40) >> 8);
// 2^24 over a segment's length in Q4, so a slope is a multiply and not a division
const RCP = new Int32Array(256);
for (let i = 1; i < 256; i++) RCP[i] = (16777216 / i) | 0;
// the ghost sphere's rim, by how far in from the edge, 0 at the edge to 255 where the band ends: a hump near the edge
const RIMT = new Uint8Array(256);
for (let i = 0; i < 256; i++) RIMT[i] = (i * (255 - i) * 4) >> 8;
// the glow behind everything, by distance squared in steps of 32
const GLOW = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let u = 256 - ((i * 5) >> 2);
  u = u < 0 ? 0 : u;
  const v = (u * u * (768 - 2 * u)) >> 16;
  GLOW[i] = v > 255 ? 255 : v;
}
// the hoops' colour down the shaft: violet at the top, cyan at the bottom
const PAL = new Uint8Array(256 * 3);
{
  const A = [176, 86, 255], B = [24, 204, 255];
  for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) PAL[i * 3 + c] = A[c] + (((B[c] - A[c]) * i) / 255 | 0);
}

let SN = 0;
let CS = 0;
// sine and cosine of an angle in radians, from the table and linear between its steps
function sincos(x) {
  const f = F(x * K_IDX);
  const i = Math.floor(f);
  const fr = F(f - i);
  const s0 = SIN[i & 1023], s1 = SIN[(i + 1) & 1023];
  const c0 = SIN[(i + 256) & 1023], c1 = SIN[(i + 257) & 1023];
  SN = F(F(s0 + F(F(s1 - s0) * fr)) * INV14);
  CS = F(F(c0 + F(F(c1 - c0) * fr)) * INV14);
}

function newState() {
  return {
    ready: false, acc: 0, n: 3,
    spin: F(1.25), fric: F(0.2), cant: F(0.06), sE: 0, cE: 1,
    om: 0, omT: 0, ph: 0, gust: 0,
    c1: 0x2f1a9c35, c2: 0x7b3e0d12, c3: 0x41c8e6a7, c4: 0x13579bdf, c5: 0x9e3779b9, c6: 0x5bd1e995,
    br: new Float32Array(NMAX), tm: new Int32Array(NMAX),
    rs: new Float32Array(NMAX).fill(1), rst: new Float32Array(NMAX).fill(1),
    ry: new Float32Array(NMAX), ryt: new Float32Array(NMAX), rn: new Float32Array(NMAX), rnt: new Float32Array(NMAX),
    rg: new Float32Array(NMAX).fill(1), rgt: new Float32Array(NMAX).fill(1),
    th: new Float32Array(NMAX), w: new Float32Array(NMAX),
    Rl: new Float32Array(NMAX), Yl: new Float32Array(NMAX), gl: new Float32Array(NMAX),
    lo: new Float32Array(NMAX), hi: new Float32Array(NMAX), ek: new Float32Array(NMAX),
    fb: new Uint8Array(W * H * 3),
  };
}

// the shaft's target speed: the knob times three slow swells
function target(st) {
  const mi = 4096 + ((SIN[st.c1 >>> 22] * 520) >> 14) + ((SIN[st.c2 >>> 22] * 380) >> 14) + ((SIN[st.c3 >>> 22] * 300) >> 14);
  const m = F(mi * F(1 / 4096));
  st.omT = F(F(st.spin * WC1) * m);
}

// each hoop breathes about 8 percent in size, on a clock of its own: 23, 41, 67, 98, 53 and 31 s
function breathe(st) {
  const ck = [st.c1, st.c2, st.c3, st.c4, st.c5, st.c6];
  for (let i = 0; i < NMAX; i++) {
    const mm = 16384 + ((SIN[((ck[i] >>> 22) + OFF[i]) & 1023] * 1300) >> 14);
    st.br[i] = F(mm * INV14);
  }
}

// every 9 to 26 s a hoop picks a new size, height, place on the colour ramp and ghost brightness at random, and glides there
function pick(st, i) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32();
  st.rst[i] = F(F(0.8) + F(F(0.24) * F((r1 & 0xffff) * INV16)));
  st.ryt[i] = F(F(F(((r1 >>> 16) & 0xffff) * INV16) - 0.5) * 6);
  st.rnt[i] = F(F(F((r2 & 0xffff) * INV16) - 0.5) * 220);
  st.rgt[i] = F(F(0.6) + F(F(0.6) * F((r3 & 0xffff) * INV16)));
  st.tm[i] = 9000000 + (r2 >>> 16) * 260;
}

// a gust: one bead gets a kick of random size and sign, and the next gust is drawn
function gust(st) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32();
  const i = r1 % st.n;
  const u = F((r2 & 0xffff) * INV16);
  const mag = F(KMIN + F(KSPAN * u));
  st.w[i] = F(st.w[i] + (((r2 >>> 16) & 1) ? F(-mag) : mag));
  st.gust = 120000 + (r3 % 400000);
}

function step(st) {
  st.gust -= STEP_US;
  if (st.gust <= 0) gust(st);
  const n = st.n;
  st.om = F(st.om + F(F(st.omT - st.om) * LAGO));
  const om = st.om;
  const om2 = F(om * om);
  st.ph = F(st.ph + F(om * HS));
  if (st.ph >= TWO_PI) st.ph = F(st.ph - TWO_PI);
  const pidx = Math.floor(F(st.ph * K_IDX));
  const fric = st.fric, sE = st.sE, cE = st.cE;
  for (let i = 0; i < NMAX; i++) {
    st.tm[i] -= STEP_US;
    if (st.tm[i] <= 0) pick(st, i);
    st.rs[i] = F(st.rs[i] + F(F(st.rst[i] - st.rs[i]) * RK));
    st.ry[i] = F(st.ry[i] + F(F(st.ryt[i] - st.ry[i]) * RK));
    st.rn[i] = F(st.rn[i] + F(F(st.rnt[i] - st.rn[i]) * RK));
    st.rg[i] = F(st.rg[i] + F(F(st.rgt[i] - st.rg[i]) * RK));
    const bf = F(st.br[i] * st.rs[i]);
    let rt = 0, yt = st.Yl[i], gt = st.gl[i];
    if (i < n) {
      rt = F(RTAB[n * NMAX + i] * bf);
      yt = F(YTAB[n * NMAX + i] + st.ry[i]);
      gt = F(GTAB[n * NMAX + i] / bf);
      if (st.Rl[i] < 0.5) {
        st.Yl[i] = yt;
        st.gl[i] = gt;
      }
    }
    st.Rl[i] = F(st.Rl[i] + F(F(rt - st.Rl[i]) * LAYK));
    st.Yl[i] = F(st.Yl[i] + F(F(yt - st.Yl[i]) * LAYK));
    st.gl[i] = F(st.gl[i] + F(F(gt - st.gl[i]) * LAYK));

    const gr = st.gl[i];
    sincos(st.th[i]);
    const s = SN, c = CS;
    const cphi = F(SIN[(pidx + OFF[i] + 256) & 1023] * INV14);
    const a1 = F(F(c * om2) - F(gr * cE));
    const sa = F(s * a1);
    const tl = F(F(F(gr * sE) * cphi) * c);
    const acc = F(F(sa + tl) - F(fric * st.w[i]));
    let w = F(st.w[i] + F(acc * HS));
    w = w > WMAX ? WMAX : w < -WMAX ? -WMAX : w;
    st.w[i] = w;
    let th = F(st.th[i] + F(w * HS));
    if (th > PI) th = F(th - TWO_PI);
    else if (th < -PI) th = F(th + TWO_PI);
    st.th[i] = th;
  }
}

// run the model for us microseconds: the slow clocks, the target, then fixed steps
function advance(st, us) {
  st.c1 = (st.c1 + Math.imul(us, 187)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 105)) >>> 0;
  st.c3 = (st.c3 + Math.imul(us, 64)) >>> 0;
  st.c4 = (st.c4 + Math.imul(us, 44)) >>> 0;
  st.c5 = (st.c5 + Math.imul(us, 81)) >>> 0;
  st.c6 = (st.c6 + Math.imul(us, 137)) >>> 0;
  target(st);
  breathe(st);
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

// the knobs, as floats in their ranges, and what follows from them for the model
function prep(st, kv) {
  const k0 = F(kv[0]), k1 = F(kv[1]), k2 = F(kv[2]), k3 = F(kv[3]);
  st.spin = k0 < 1.25 ? F(1.25) : k0 > 3.6 ? F(3.6) : k0;
  st.n = clampi(Math.floor(F(k1 + 0.5)), 3, 6);
  st.fric = k2 < 0.2 ? F(0.2) : k2 > 6 ? F(6) : k2;
  st.cant = k3 < 0.06 ? F(0.06) : k3 > 0.4 ? F(0.4) : k3;
  sincos(st.cant);
  st.sE = SN;
  st.cE = CS;
}

function init(st) {
  const n = st.n;
  for (let i = 0; i < NMAX; i++) {
    const r = rnd32();
    const u = F((r & 0xffff) * INV16);
    const a = F(F(0.05) + F(F(0.08) * u));
    st.th[i] = ((r >>> 16) & 1) ? F(-a) : a;
    st.w[i] = 0;
    if (i < n) {
      st.Rl[i] = RTAB[n * NMAX + i];
      st.Yl[i] = YTAB[n * NMAX + i];
      st.gl[i] = GTAB[n * NMAX + i];
    } else {
      st.Rl[i] = 0;
      st.Yl[i] = F(64);
      st.gl[i] = F(WC1 * WC1);
    }
  }
  st.ph = F(F(rnd32() >>> 8) * F(TWO_PI / 16777216));
  st.gust = 400000 + (rnd32() % 900000);
  for (let i = 0; i < NMAX; i++) st.tm[i] = 300000 + (rnd32() % 3000000);
  target(st);
  st.om = st.omT;
  for (let i = 0; i < NMAX; i++) {
    st.lo[i] = st.th[i];
    st.hi[i] = st.th[i];
    st.ek[i] = 0;
  }
  // ten seconds of it before the first frame, in forty steps
  for (let k = 0; k < PRE_CHUNKS; k++) {
    advance(st, PRE_US);
    track(st, PRE_US);
  }
  st.ready = true;
}

// the edges of the band each bead has lately swept, and the energy of its swing
function track(st, us) {
  const kb = F(F(us) * BANDK);
  const ke = F(F(us) * EKK);
  for (let i = 0; i < NMAX; i++) {
    const th = st.th[i];
    if (th < st.lo[i]) st.lo[i] = th;
    else st.lo[i] = F(st.lo[i] + F(F(th - st.lo[i]) * kb));
    if (th > st.hi[i]) st.hi[i] = th;
    else st.hi[i] = F(st.hi[i] - F(F(st.hi[i] - th) * kb));
    st.ek[i] = F(st.ek[i] + F(F(F(st.w[i] * st.w[i]) - st.ek[i]) * ke));
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1.25, 3, 0.2, 0.06];
  prep(st, kv);
  if (!st.ready) init(st);
  let us = Math.round(dt * 1e6);
  us = us > MAXUS ? MAXUS : us < 0 ? 0 : us;
  advance(st, us);
  track(st, us);
}

// ---------------------------------------------------------------- drawing
let EC = 16384;
let ES = 0;
let SCL = 16384;
let vX = 0;
let vY = 0;
// a point in Q4 LED from the middle of the panel, on the screen after the shaft's tilt
function view(xq, yq) {
  const u = (xq * EC - yq * ES) >> 14;
  const v = (yq * EC + xq * ES) >> 14;
  vX = 512 + ((u * SCL) >> 14);
  vY = 1024 + ((v * SCL) >> 14);
}

let FB = null;
// a soft round dot at (xq, yq) Q4 with radius rq Q4 in colour (cr, cg, cb) at strength k (0..256); mode 0 keeps the brighter, 1 adds, 2 keeps the brighter with a flat top
function splat(xq, yq, rq, cr, cg, cb, k, mode) {
  const r2 = rq * rq;
  const ir = (16777216 / r2) | 0;
  let x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - yq;
    const dy2 = dy * dy;
    let p = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, p += 3) {
      const dx = (x << 4) + 8 - xq;
      const d2 = dx * dx + dy2;
      if (d2 >= r2) continue;
      let w = PROF[(d2 * ir) >> 16];
      if (mode === 2) w = w > 127 ? 256 : w * 2;
      const a = (w * k) >> 8;
      const r = (cr * a) >> 8, g = (cg * a) >> 8, b = (cb * a) >> 8;
      if (mode !== 1) {
        if (r > FB[p]) FB[p] = r;
        if (g > FB[p + 1]) FB[p + 1] = g;
        if (b > FB[p + 2]) FB[p + 2] = b;
      } else {
        const rr = FB[p] + r, gg = FB[p + 1] + g, bb = FB[p + 2] + b;
        FB[p] = rr > 255 ? 255 : rr;
        FB[p + 1] = gg > 255 ? 255 : gg;
        FB[p + 2] = bb > 255 ? 255 : bb;
      }
    }
  }
}

const DF = new Uint8Array(64 * 3); // a disc's fill colour by how far out, in 64 steps
const DR = new Uint8Array(64 * 3); // and its rim colour by how far in from the edge
const DXQ = new Int32Array(W);
// a ghost sphere: a disc at (xq, yq) Q4 filled at strength k with a rim of strength kr in the outer 48 Q4, screened over what is there so overlaps do not clip to white
function disc(xq, yq, rq, cr, cg, cb, k, kr) {
  const r2 = rq * rq;
  const ir = (16777216 / r2) | 0;
  const ri = rq > 48 ? rq - 48 : 0;
  const band = r2 - ri * ri;
  const irb = (16777216 / band) | 0;
  let x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (let i = 0; i < 64; i++) {
    const af = (FILL[i * 4 + 2] * k) >> 8;
    const ar = (RIMT[i * 4 + 2] * kr) >> 8;
    DF[i * 3] = (cr * af) >> 8;
    DF[i * 3 + 1] = (cg * af) >> 8;
    DF[i * 3 + 2] = (cb * af) >> 8;
    DR[i * 3] = (cr * ar) >> 8;
    DR[i * 3 + 1] = (cg * ar) >> 8;
    DR[i * 3 + 2] = (cb * ar) >> 8;
  }
  for (let x = x0; x <= x1; x++) {
    const dx = (x << 4) + 8 - xq;
    DXQ[x] = dx * dx;
  }
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - yq;
    const dy2 = dy * dy;
    let p = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, p += 3) {
      const d2 = DXQ[x] + dy2;
      if (d2 >= r2) continue;
      const q = ((d2 * ir) >> 18) * 3;
      let r = DF[q], g = DF[q + 1], b = DF[q + 2];
      const e2 = r2 - d2;
      if (e2 < band) {
        const u = ((e2 * irb) >> 18) * 3;
        r += DR[u];
        g += DR[u + 1];
        b += DR[u + 2];
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      }
      FB[p] += (r * (255 - FB[p])) >> 8;
      FB[p + 1] += (g * (255 - FB[p + 1])) >> 8;
      FB[p + 2] += (b * (255 - FB[p + 2])) >> 8;
    }
  }
}

const GRD = new Uint8Array(256 * 3); // the ground's colour by distance from the glow, worked out once a frame
const DX2 = new Int32Array(W);
const WOB = new Int32Array(NMAX); // each bead's swing, 0..256, as the hoop loop works it out for the bead loop
const NV = 32; // vertices round a hoop
const VX = new Int32Array(NV + 1);
const VY = new Int32Array(NV + 1);
const VS = new Int32Array(NV + 1);
// the weights of a soft line across the rows it touches, for each half width (14, 24, 28 and 32 Q4), each of four slopes (the line is thinner across the rows as it tilts) and each of 16 places of its centre inside a row: the first row, how many rows, then their weights
const SWD = [14, 24, 28, 32];
const SCF = [247, 229, 210, 191]; // about 256 times the cosine of the slope, taken in the middle of each quarter of the way from flat to 45 degrees
const STW = new Uint8Array(4 * 4 * 16 * 8);
for (let hi = 0; hi < 4; hi++) {
  const hw = SWD[hi];
  const ihw = (65536 / hw) | 0;
  for (let ci = 0; ci < 4; ci++) {
    for (let f = 0; f < 16; f++) {
      const t = ((hi * 4 + ci) * 16 + f) * 8;
      let first = -1, last = -1;
      const wv = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let j = -4; j < 4; j++) {
        let d = j * 16 + 8 - f;
        d = d < 0 ? -d : d;
        const dp = (d * SCF[ci]) >> 8;
        let w = dp >= hw ? 0 : PROF[(dp * ihw) >> 8];
        w = w > 255 ? 255 : w < 30 ? 0 : w;
        wv[j + 4] = w;
        if (w > 0) {
          if (first < 0) first = j + 4;
          last = j + 4;
        }
      }
      STW[t] = first;
      STW[t + 1] = last - first + 1;
      for (let k = 0; k < last - first + 1 && k < 6; k++) STW[t + 2 + k] = wv[first + k];
    }
  }
}
// a soft line of width index hi along the polyline VX, VY (count segments) with the depth shade of each in VS: one LED step along the long axis, the weights of its rows from the table, the brighter wins
function stroke(count, cr, cg, cb, k, hi) {
  for (let s = 0; s < count; s++) {
    let x0 = VX[s], y0 = VY[s], x1 = VX[s + 1], y1 = VY[s + 1];
    const kk = (k * VS[s]) >> 8;
    const pr = (cr * kk) >> 8, pg = (cg * kk) >> 8, pb = (cb * kk) >> 8;
    if ((pr | pg | pb) === 0) continue;
    let dx = x1 - x0, dy = y1 - y0;
    const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    if (ax === 0 && ay === 0) continue;
    if (ax >= ay) {
      if (dx < 0) {
        let t = x0; x0 = x1; x1 = t;
        t = y0; y0 = y1; y1 = t;
        dx = -dx;
        dy = -dy;
      }
      const rc = ax < 256 ? RCP[ax] : (16777216 / ax) | 0;
      const sl = (dy * rc) >> 12;
      const tb0 = (hi * 4 + (ay >= ax ? 3 : ((ay * rc) >> 22))) * 128;
      let xa = (x0 + 7) >> 4, xb = (x1 - 8) >> 4;
      xa = xa < 0 ? 0 : xa;
      xb = xb > W - 1 ? W - 1 : xb;
      for (let x = xa; x <= xb; x++) {
        const yc = y0 + ((sl * (((x << 4) + 8) - x0)) >> 12);
        const tb = tb0 + (yc & 15) * 8;
        const yb = (yc >> 4) + STW[tb] - 4;
        const n = STW[tb + 1];
        for (let j = 0; j < n; j++) {
          const y = yb + j;
          if (y < 0 || y >= H) continue;
          const w = STW[tb + 2 + j];
          const p = (y * W + x) * 3;
          const r = (pr * w) >> 8, g = (pg * w) >> 8, b = (pb * w) >> 8;
          if (r > FB[p]) FB[p] = r;
          if (g > FB[p + 1]) FB[p + 1] = g;
          if (b > FB[p + 2]) FB[p + 2] = b;
        }
      }
    } else {
      if (dy < 0) {
        let t = x0; x0 = x1; x1 = t;
        t = y0; y0 = y1; y1 = t;
        dx = -dx;
        dy = -dy;
      }
      const rc = ay < 256 ? RCP[ay] : (16777216 / ay) | 0;
      const sl = (dx * rc) >> 12;
      const tb0 = (hi * 4 + ((ax * rc) >> 22)) * 128;
      let ya = (y0 + 7) >> 4, yb = (y1 - 8) >> 4;
      ya = ya < 0 ? 0 : ya;
      yb = yb > H - 1 ? H - 1 : yb;
      for (let y = ya; y <= yb; y++) {
        const xc = x0 + ((sl * (((y << 4) + 8) - y0)) >> 12);
        const tb = tb0 + (xc & 15) * 8;
        const xs = (xc >> 4) + STW[tb] - 4;
        const n = STW[tb + 1];
        for (let j = 0; j < n; j++) {
          const x = xs + j;
          if (x < 0 || x >= W) continue;
          const w = STW[tb + 2 + j];
          const p = (y * W + x) * 3;
          const r = (pr * w) >> 8, g = (pg * w) >> 8, b = (pb * w) >> 8;
          if (r > FB[p]) FB[p] = r;
          if (g > FB[p + 1]) FB[p + 1] = g;
          if (b > FB[p + 2]) FB[p + 2] = b;
        }
      }
    }
  }
}

// the wire of a hoop of radius rq (Q4) at azimuth index p, nv vertices
function wire(hy, rq, p, nv) {
  const sp = SIN[p & 1023], cp = SIN[(p + 256) & 1023];
  const zk = ((80 << 12) / rq) | 0;
  const sk = 1024 / nv;
  for (let k = 0; k < nv; k++) {
    const a = k * sk;
    const sa = SIN[a], ca = SIN[(a + 256) & 1023];
    const t1 = (rq * sa) >> 14;
    const xq = (t1 * cp) >> 14;
    const zq = (t1 * sp) >> 14;
    const yq = ((((rq * ca) >> 14) * CPS) >> 14) + ((zq * SPS) >> 14);
    view(xq, hy + yq);
    VX[k] = vX;
    VY[k] = vY;
    VS[k] = 176 + ((zq * zk) >> 12);
  }
  VX[nv] = VX[0];
  VY[nv] = VY[0];
}

// the circle a bead at latitude index a sweeps round the shaft, nv vertices
function ring(hy, rq, a, nv) {
  const t1 = (rq * SIN[a & 1023]) >> 14;
  const r = t1 < 0 ? -t1 : t1;
  const cy = (((rq * SIN[(a + 256) & 1023]) >> 14) * CPS) >> 14;
  const zk = ((80 << 12) / (r < 16 ? 16 : r)) | 0;
  const sk = 1024 / nv;
  for (let k = 0; k < nv; k++) {
    const q = k * sk;
    const xq = (r * SIN[(q + 256) & 1023]) >> 14;
    const zq = (r * SIN[q]) >> 14;
    view(xq, hy + cy + ((zq * SPS) >> 14));
    VX[k] = vX;
    VY[k] = vY;
    VS[k] = 176 + ((zq * zk) >> 12);
  }
  VX[nv] = VX[0];
  VY[nv] = VY[0];
  return r;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  FB = fb;

  const om = st.om;
  const ea = Math.floor(F(st.cant * K_IDX));
  ES = SIN[ea & 1023];
  EC = SIN[(ea + 256) & 1023];
  SCL = 16384 - Math.floor(F(st.cant * 8192));
  // how bright the ghosts are: grows with the shaft's speed
  let gs = Math.floor(F(64 + F(F(F(om * INVWC) - 1) * 100)));
  gs = clampi(gs, 60, 256);
  const pidx = Math.floor(F(st.ph * K_IDX));
  const ts = clampi(Math.floor(F(om * 9)), 0, 100);

  // the ground and its glow, which wanders across the panel on two slow clocks and shifts in colour on three more
  const cxi = 32 + ((SIN[st.c4 >>> 22] * 14) >> 14);
  const cyi = 64 + ((SIN[st.c5 >>> 22] * 22) >> 14);
  const gk = 110 + (gs >> 1);
  const gr0 = 14 + ((SIN[st.c3 >>> 22] * 12) >> 14), gg0 = 36 + ((SIN[st.c2 >>> 22] * 18) >> 14), gb0 = 84 + ((SIN[st.c6 >>> 22] * 30) >> 14);
  for (let i = 0; i < 256; i++) {
    const gl = GLOW[i] * gk;
    GRD[i * 3] = 2 + ((gl * gr0) >> 16);
    GRD[i * 3 + 1] = 4 + ((gl * gg0) >> 16);
    GRD[i * 3 + 2] = 12 + ((gl * gb0) >> 16);
  }
  for (let x = 0; x < W; x++) DX2[x] = (x - cxi) * (x - cxi);
  for (let y = 0; y < H; y++) {
    const dy = y - cyi;
    const dy2 = dy * dy;
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) {
      let gi = (DX2[x] + dy2) >> 5;
      gi = gi > 255 ? 255 : gi;
      const q = gi * 3;
      fb[p] = GRD[q];
      fb[p + 1] = GRD[q + 1];
      fb[p + 2] = GRD[q + 2];
    }
  }

  // the shaft, with a bar of light that turns down it
  {
    view(0, -56 * 16);
    const x0 = vX, y0 = vY;
    view(0, 56 * 16);
    const dx = vX - x0, dy = vY - y0;
    for (let j = 0; j <= NV; j++) {
      VX[j] = x0 + (((dx * j) / NV) | 0);
      VY[j] = y0 + (((dy * j) / NV) | 0);
      VS[j] = 190 + ((SIN[(pidx + j * 150) & 1023] * 60) >> 14);
    }
    stroke(NV, 150, 168, 198, 256, 1);
    for (let j = 0; j <= NV; j++) {
      VX[j] -= 5;
      VS[j] = 120 + ((SIN[(pidx + j * 150 + 90) & 1023] * 70) >> 14);
    }
    stroke(NV, 214, 226, 244, 256, 0);
    splat(x0, y0, 40, 170, 186, 214, 230, 0);
    splat(x0 + dx, y0 + dy, 44, 170, 186, 214, 230, 0);
  }

  for (let i = 0; i < NMAX; i++) {
    const Rl = st.Rl[i];
    if (Rl < 2.5) continue;
    const rq = Math.floor(F(Rl * 16));
    const hy = Math.floor(F(st.Yl[i] * 16)) - 1024;
    const fade = Rl >= 6 ? 256 : Math.floor(F(Rl * FADEK));
    const pt = clampi(Math.floor(F(F(st.Yl[i] - 8) * F(255 / 112))) + Math.floor(st.rn[i]), 0, 255);
    const cr = PAL[pt * 3], cg = PAL[pt * 3 + 1], cb = PAL[pt * 3 + 2];
    const wr = cr + (((255 - cr) * 90) >> 8), wg = cg + (((255 - cg) * 90) >> 8), wb = cb + (((255 - cb) * 90) >> 8);
    const p0 = (pidx + OFF[i]) & 1023;
    const nv = rq < 288 ? 16 : 32; // a hoop under 18 LED is a 16-gon
    const gsi = (gs * Math.floor(F(st.rg[i] * 256))) >> 8;
    const gk2 = (gsi * fade) >> 8;

    // how much the bead has been swinging: the swing lights its ghost sphere
    const a0 = Math.floor(F(st.th[i] * K_IDX));
    const alo = Math.floor(F(st.lo[i] * K_IDX));
    const ahi = Math.floor(F(st.hi[i] * K_IDX));
    const spread = ahi - alo;
    const wob = clampi(Math.floor(F(st.ek[i] * 512)), 0, 256);
    WOB[i] = wob;

    // the ghost sphere: a disc with a bright rim, the hoop seen face on
    view(0, hy);
    const rs = (rq * SCL) >> 14;
    disc(vX, vY, rs, cr, cg, cb,
      (((((gsi + 120) * fade) >> 8) * 175 >> 8) * (8 + ((wob * 248) >> 8))) >> 8,
      (((gk2 * 200) >> 8) * (96 + ((wob * 160) >> 8))) >> 8);

    // where the bead has lately been: a belt of rings from its lowest to its highest latitude, the live ring brightest
    if (spread > 4) {
      const bg = wob;
      const small = rq < 320; // a hoop under 20 LED gets one ring, in the middle of the band
      for (let j = 0; j < (small ? 1 : 2); j++) {
        const rj = ring(hy, rq, small ? alo + (spread >> 1) : alo + spread * j, nv);
        const rkj = rj >= 96 ? 256 : (rj * 256 / 96) | 0;
        stroke(nv, 255, 140, 36, (((((((rkj * bg) >> 8) * (96 + (gsi >> 1))) >> 8) * fade) >> 8) * 190) >> 8, small ? 1 : 2);
      }
    }
    const rr = ring(hy, rq, a0, nv);
    const rk = rr >= 96 ? 256 : (rr * 256 / 96) | 0;
    stroke(nv, 255, 160, 48, (((gk2 * rk) >> 8) * 230) >> 8, 1);

    // the wire: earlier phases fading behind the live one
    for (let t = st.n > 4 ? 1 : 2; t >= 1; t--) {
      wire(hy, rq, (p0 - t * ts) & 1023, nv);
      stroke(nv, cr, cg, cb, (((gk2 * TK[t - 1]) >> 8) * 240) >> 8, 1);
    }
    wire(hy, rq, p0, nv);
    stroke(nv, wr, wg, wb, (fade * 235) >> 8, rq < 256 ? 1 : 2);
  }

  // beads
  for (let i = 0; i < NMAX; i++) {
    const Rl = st.Rl[i];
    if (Rl < 2.5) continue;
    const rq = Math.floor(F(Rl * 16));
    const hy = Math.floor(F(st.Yl[i] * 16)) - 1024;
    const fade = Rl >= 6 ? 256 : Math.floor(F(Rl * FADEK));
    const a = Math.floor(F(st.th[i] * K_IDX)) & 1023;
    const sa = SIN[a], ca = SIN[(a + 256) & 1023];
    for (let t = st.n > 4 ? 1 : 2; t >= 0; t--) {
      const p = (pidx + OFF[i] - t * ts) & 1023;
      const sp = SIN[p], cp = SIN[(p + 256) & 1023];
      const t1 = (rq * sa) >> 14;
      const xq = (t1 * cp) >> 14;
      const zq = (t1 * sp) >> 14;
      const yq = ((((rq * ca) >> 14) * CPS) >> 14) + ((zq * SPS) >> 14);
      view(xq, hy + yq);
      const zn = (sa * sp) >> 14; // depth, -16384 behind to 16384 in front
      const sz = 46 + ((zn * 8) >> 14);
      const sh = 214 + ((zn * 42) >> 14);
      if (t === 0) {
        splat(vX, vY, 72 + ((WOB[i] * 24) >> 8), 255, 110, 20, (fade * (50 + ((WOB[i] * 90) >> 8)) * sh >> 8) >> 8, 1);
        splat(vX, vY, sz + 14, 255, 150, 40, (fade * sh) >> 8, 2);
        splat(vX, vY, sz, 255, 214, 120, (fade * sh) >> 8, 2);
        splat(vX, vY, sz - 20, 255, 250, 226, (fade * sh) >> 8, 2);
      } else {
        splat(vX, vY, sz, 255, 170, 70, (((fade * sh) >> 8) * (96 >> t)) >> 8, 0);
      }
    }
  }

  // the collars
  for (let i = 0; i < NMAX; i++) {
    const Rl = st.Rl[i];
    if (Rl < 2.5) continue;
    const hy = Math.floor(F(st.Yl[i] * 16)) - 1024;
    const fade = Rl >= 6 ? 256 : Math.floor(F(Rl * FADEK));
    for (let q = -1; q <= 1; q++) {
      view(q * 20, hy);
      splat(vX, vY, 27, 220, 230, 246, fade, 0);
    }
  }

  for (let y = 0; y < H; y++) {
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
}
