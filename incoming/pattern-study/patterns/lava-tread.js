// ===== Patternflow pattern =====
// Title:   Lava Tread
// Family:  clinkertread
// Idea:    The front of an ʻaʻā flow moves like a caterpillar track: the crust that cools on its top is torn into clinker and carried forward on the molten core, tips over the rounded nose, tumbles down the front and is overridden at the foot, so the flow keeps rolling over its own rubble and glows through every gap, and where lobes stack in steps the rubble tumbles from step to step while rain on the hot rock goes up as steam lit from below.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: G. A. Macdonald, Pahoehoe, aa, and block lava, American Journal of Science 251 (1953); K. V. Cashman, C. Thornber and J. P. Kauahikaua, Cooling and crystallization of lava in open channels, and the transition of pāhoehoe lava to ʻaʻā, Bulletin of Volcanology 61 (1999); original, pattern round 613
// Round:   613
// ===============================
// @matrix 64x128
// @knobs Clinker=-1..1, Lobes=0..4, Flux=-1..1, Rain=-1..1
//
// Knob 1: Clinker. What the crust breaks into. At -1 it is pāhoehoe: a thin glassy skin wrinkled into ropes that bow the way it runs, in long plates with hair-thin glowing seams, and almost nothing falls off the nose; in the middle it is ʻaʻā, a rubble of blocks three to six LEDs long that stand proud of the surface and tumble down the front; at 1 it is block lava, slabs up to a dozen LEDs long with deep glowing chasms between them.
// Knob 2: Lobes. How many lobes of the flow are stacked in steps down the slope, from one tall front to five shallow ones, each riding on the one below and set back from its nose.
// Knob 3: Flux. How fast the lava comes. At -1 the flow has nearly stalled, the core is a dull red and the crust thick; in the middle the tread runs at two or three LEDs a second; at 1 it surges at six, the core shows yellow, the crust gapes wide on the nose and blocks pour off it.
// Knob 4: Rain. At -1 a dry night with a little fume over the hot rock; in the middle a drizzle whose drops hiss into steam where they land on the lava; at 1 a downpour, the drops lit orange as they fall past the front and steam pouring off every step.
//
// The flow is seen from the side at night, its noses held still on the panel while the ground
// slides back under the lowest one. Each lobe is cut away to show the core: a flank of dark
// rubble in layers that slide forward near the top and back near the base, because the core of a
// lobe shears between its top, which travels at twice the speed of the front, and its foot, which
// stands still on the ground. Near the nose every gap in the rubble glows; toward the back most
// have gone dark. Round the outline of every lobe runs the tread: blocks of crust that
// ride along the top toward the nose, pull apart as the nose stretches them, and go round under the
// lobe at its foot. Between the blocks the core glows through. Where a block reaches the tip of the
// nose it usually tips off and tumbles down the front, bounces, lands on the step below and rides
// that lobe's top to its own nose, and so on down to the ground, where the lowest lobe rolls over
// it. Every minute or two a lobe breaks out: its nose sheds all its crust at once and glows nearly
// white, then skins over again as new crust comes round. The flux surges on two slow swings.
//
// Steam hangs over the flow in a coarse field that rises and drifts with the wind, frayed by
// wisps, glowing from below near the rock and grey higher up. The hot rock fumes into it even on
// a dry night, and rain feeds it: a drop that lands on the lava hisses, the more the hotter the
// rock. Rain falls past the front, lit orange near the lava and gone into the dark above. Wet
// ground in front of the flow holds puddles that reflect the glow.
//
// The device twin, lava-tread.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's in integers, distances are exact integer square roots, and the random generator is
// a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const GY = 122; // the first row of the ground
const PRE = 900; // ticks the flow runs before the panel opens
const NLM = 5; // lobes at most
const RC = 64; // crust blocks a lobe's tread holds
const LPM = 192; // the longest outline, LEDs
const SMX = 1024; // outline LEDs at most
const NP = 64; // clinker in the air, riding a step or on the ground
const NRD = 64; // raindrops
const FW = 18, FH = 34; // the steam's field: cells four LEDs square, one spare each side
const RISE = 70; // how fast the steam rises, Q8 LEDs a tick
const HLS = [34, 28, 25, 22, 20]; // a lobe's height for one to five lobes
const DXS = [0, 14, 12, 10, 9]; // how far each nose stands back from the one below
const XN = 50; // the lowest nose's tip
const G = 16; // gravity, Q8 LEDs a tick a tick
const DS1 = 2346977, DS2 = 1475934; // the flux's two swings: a turn in 61 and in 97 seconds
const ROPE = [24, 18, 8, 0, -10, -4]; // a pahoehoe rope across, lit on its leading side

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// floor(sqrt(n)) for n under 2^31, bit by bit
function isqrt(v) {
  let r = 0, b = 1 << 30;
  while (b > v) b >>>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >>> 1) + b;
    } else r >>>= 1;
    b >>>= 2;
  }
  return r;
}

// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

const A_V = [7, 26, 52]; // the tread's speed, Q8 LEDs a tick
const A_FL = [18, 32, 54]; // the flank's heat far behind the nose
const A_NH = [52, 72, 88]; // and how fast it rises toward the nose, a sixteenth an LED
const A_F = [300, 400, 560]; // how far the crust stretches round the nose, Q8
const A_CRUMB = [2, 6, 14]; // the chance a tick of a crumb coming off the nose's face, of 256
const A_SC = [120, 300, 196]; // the rubble's scale on the flank, Q8 of a cell eight LEDs wide
const A_CW = [2, 5, 9]; // how wide its cracks open, Q4 LEDs either side
const A_BL0 = [8, 2, 6], A_BLR = [7, 5, 6]; // a block's length, LEDs, and up to this many more
const A_TH0 = [1, 2, 4], A_THR = [0, 3, 3]; // its thickness
const A_LF = [0, 2, 3]; // how far it stands proud, at most
const A_GP0 = [1, 1, 1], A_GPR = [0, 1, 2]; // the gap behind it
const A_DET = [24, 150, 230]; // the chance it tips off the nose, of 256
const A_RAIN = [0, 20, 64]; // raindrops falling
const A_FUME = [40, 90, 200]; // the steam a nose gives off a tick
const A_HISS = [0, 900, 1400]; // and a drop landing on the lava

// sine, Q14, 1024 steps a turn: Bhaskara I's approximation, in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  const v = Math.floor((65536 * p) / (327680 - p));
  SIN[i] = v;
  SIN[i + 512] = -v;
}

// lava by its heat: black, dark red, orange, yellow, nearly white
const PALK = [
  [0, 0, 0, 0],
  [40, 46, 2, 0],
  [80, 120, 12, 0],
  [120, 196, 38, 3],
  [160, 250, 88, 8],
  [200, 255, 152, 30],
  [230, 255, 206, 92],
  [255, 255, 240, 186],
];
const PR_ = new Int32Array(256), PG_ = new Int32Array(256), PB_ = new Int32Array(256);
for (let i = 0, k = 0; i < 256; i++) {
  while (i > PALK[k + 1][0]) k++;
  const a = PALK[k], b = PALK[k + 1], f = tdiv((i - a[0]) * 256, b[0] - a[0]);
  PR_[i] = a[1] + (((b[1] - a[1]) * f) >> 8);
  PG_[i] = a[2] + (((b[2] - a[2]) * f) >> 8);
  PB_[i] = a[3] + (((b[3] - a[3]) * f) >> 8);
}

// a fixed generator for the textures, the same as the device's
let trs = 0x2545f491;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}
// eased steps between lattice points eight LEDs apart
const SS8 = new Int32Array(8);
for (let i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
// the steam's wisps: a 64 by 64 tile of value noise on an 8 by 8 lattice
const NT = new Uint8Array(4096);
{
  const L = new Int32Array(64);
  for (let i = 0; i < 64; i++) L[i] = trnd() & 255;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
      const a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
      const c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
      const t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
      let v = 128 + (t + (((u - t) * fy) >> 8) - 128) * 2;
      NT[y * 64 + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
}
// rubble: a 64 by 64 tile of cells round jittered points on an 8 by 8 lattice; for every LED how
// far it is to the crack between its cell and the next, Q4 LEDs, and its cell
const CED = new Uint8Array(4096), CID = new Uint8Array(4096);
{
  const PXv = new Int32Array(64), PYv = new Int32Array(64);
  for (let i = 0; i < 64; i++) {
    PXv[i] = (i & 7) * 8 + 1 + (trnd() % 6);
    PYv[i] = (i >> 3) * 8 + 1 + (trnd() % 6);
  }
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const cx = x >> 3, cy = y >> 3;
      let d1 = 1 << 30, d2 = 1 << 30, i1 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0;
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const gx = cx + k, gy = cy + j;
          const id = ((gy & 7) << 3) | (gx & 7);
          const px = PXv[id] + (gx < 0 ? -64 : gx > 7 ? 64 : 0), py = PYv[id] + (gy < 0 ? -64 : gy > 7 ? 64 : 0);
          const ex = 2 * x + 1 - 2 * px, ey = 2 * y + 1 - 2 * py;
          const dd = ex * ex + ey * ey;
          if (dd < d1) {
            d2 = d1;
            x2 = x1;
            y2 = y1;
            d1 = dd;
            i1 = id;
            x1 = px;
            y1 = py;
          } else if (dd < d2) {
            d2 = dd;
            x2 = px;
            y2 = py;
          }
        }
      const l = isqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
      const e = tdiv((d2 - d1) * 2, l > 0 ? l : 1);
      CED[y * 64 + x] = e > 255 ? 255 : e;
      CID[y * 64 + x] = (i1 * 37) & 255;
    }
}
// the ground's grain
const GN = new Uint8Array(6 * 128);
for (let i = 0; i < 6 * 128; i++) GN[i] = trnd() & 255;

function newState() {
  return {
    init: 0,
    acc: 0,
    rs: 1,
    t: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    nl: 3,
    k1lay: 0,
    p1: 0,
    p2: 0,
    fm: 256, // the flux's surge, Q8
    wx: 0, // the wind, Q8 LEDs a tick
    wacc: 0, // and how far it has carried the steam's wisps
    gph: 0, // how far the ground has slid back, Q8
    // the lobes: top row, the row under the foot, the nose's tip and its row; where the outline turns
    // down the nose, where it turns back under the foot, its length and the tip, Q8 along it; how
    // far the crust stretches round the nose, Q8; the length of crust the nose takes, Q8; the speed,
    // its own share of it, a breakout and the ticks to the next; the tread's newest block, how many
    // it holds, the gap behind the newest; the outline's length in LEDs
    LT: new Int32Array(NLM),
    LB: new Int32Array(NLM),
    LX: new Int32Array(NLM),
    LYT: new Int32Array(NLM),
    SA8: new Int32Array(NLM),
    SB8: new Int32Array(NLM),
    LP8: new Int32Array(NLM),
    ST8: new Int32Array(NLM),
    FQ: new Int32Array(NLM),
    MF8: new Int32Array(NLM),
    VI: new Int32Array(NLM),
    LV: new Int32Array(NLM),
    BRK: new Int32Array(NLM),
    BTM: new Int32Array(NLM),
    RH: new Int32Array(NLM),
    RN: new Int32Array(NLM),
    NG: new Int32Array(NLM),
    LPX: new Int32Array(NLM),
    // rows: their lobe, the last LED of it; how fast the layer of rubble the row is in runs (Q8,
    // forward at the top), how far it has run (Q8), and where its rubble starts across and down;
    // and where the outline is at that row of the nose (Q8)
    LR: new Int32Array(H).fill(-1),
    FX: new Int32Array(H),
    VF: new Int32Array(H),
    RPH: new Int32Array(H),
    BOF: new Int32Array(H),
    BVO: new Int32Array(H),
    BW: new Int32Array(H),
    SFR: new Int32Array(H),
    // columns: the first row of lava from the top and its lobe, -1 the ground
    SU: new Int32Array(W),
    SUL: new Int32Array(W),
    // the outline's LEDs: where each is, how far along it, its lobe
    SXs: new Int32Array(SMX),
    SYs: new Int32Array(SMX),
    SSs: new Int32Array(SMX),
    SLs: new Int32Array(SMX),
    SEX: new Int32Array(SMX), // and whether it meets the night
    ns: 0,
    // every LED: the nearest LED of an outline, and how far, inside the lava counted up from 0,
    // outside it down from -1
    SID: new Int16Array(N),
    D: new Int8Array(N),
    DD: new Int32Array(N),
    // the treads' blocks: the head, Q8 along the crust; length, thickness, how far it stands proud,
    // its grey, alive and past the tip
    BM: new Int32Array(NLM * RC),
    BL: new Int32Array(NLM * RC),
    BT: new Int32Array(NLM * RC),
    BLF: new Int32Array(NLM * RC),
    BC: new Int32Array(NLM * RC),
    BF: new Int32Array(NLM * RC),
    // each LED of each outline this frame: the block on it and how far into the block
    CBI: new Int32Array(NLM * LPM),
    CBO: new Int32Array(NLM * LPM),
    // clinker: where, how fast, half its size, its turn and spin, its heat, falling 1, riding a step
    // 2, on the ground 3; the lobe it rides, its grey
    PX: new Int32Array(NP),
    PY: new Int32Array(NP),
    PVX: new Int32Array(NP),
    PVY: new Int32Array(NP),
    PR: new Int32Array(NP),
    PA: new Int32Array(NP),
    PW: new Int32Array(NP),
    PH: new Int32Array(NP),
    PS: new Int32Array(NP),
    PL: new Int32Array(NP),
    PC: new Int32Array(NP),
    // rain
    RX: new Int32Array(NRD),
    RY: new Int32Array(NRD),
    RV: new Int32Array(NRD),
    // steam: how thick in each cell, and where the field stands, Q8 LEDs up and across within a
    // cell; how far it has risen in all
    SF: new Int32Array(FW * FH),
    SF2: new Int32Array(FW * FH),
    sy: 0,
    sx: 0,
    ry: 0,
    // the frame, and the steam over it
    FB: new Uint8Array(N * 3),
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// Q8 along the crust to Q8 along the outline: the nose stretches it
function m2s(s, i, m) {
  if (m < s.SA8[i]) return m;
  const e = m - s.SA8[i];
  if (e < s.MF8[i]) return s.SA8[i] + ((e * s.FQ[i]) >> 8);
  return s.SB8[i] + e - s.MF8[i];
}
const mEnd = (s, i) => s.SA8[i] + s.MF8[i] + s.LP8[i] - s.SB8[i];

// which lobe an LED is in, -1 none
function memb(s, x, y) {
  if (y >= GY) return -1;
  const L = s.LR[y];
  return L >= 0 && x <= s.FX[y] ? L : -1;
}

// the outline's corners: along the top, down the nose a row at a time, back under the foot
function vx(s, i, k) {
  const hl = s.LB[i] - s.LT[i];
  return k === 0 || k === hl + 1 ? 0 : s.FX[s.LT[i] + k - 1];
}
function vy(s, i, k) {
  const hl = s.LB[i] - s.LT[i];
  return k === 0 ? s.LT[i] : k === hl + 1 ? s.LB[i] - 1 : s.LT[i] + k - 1;
}

function consider(s, p, x, y, q, m) {
  const c = s.SID[q];
  if (c < 0) return;
  if (m >= 0 && s.SLs[c] !== m) return;
  const ex = x - s.SXs[c], ey = y - s.SYs[c];
  const d2 = ex * ex + ey * ey;
  if (s.SID[p] < 0 || d2 < s.DD[p]) {
    s.SID[p] = c;
    s.DD[p] = d2;
  }
}

const AV = new Int32Array(40);
const RMX = new Int32Array(FH); // the thickest steam in each row of the field
const CV = new Int32Array(FW); // and a row of the field eased down to an LED's row

// lay the lobes out: their noses, their outlines and the nearest outline to every LED
function layout(s) {
  const nl = s.nl, hl = HLS[nl - 1], dx = DXS[nl - 1];
  s.LR.fill(-1);
  s.FX.fill(-1);
  for (let i = 0; i < nl; i++) {
    const t = GY - (nl - i) * hl;
    s.LT[i] = t;
    s.LB[i] = t + hl;
    const tip = XN - (nl - 1 - i) * dx;
    let best = -1, by = t, jit = 0;
    for (let r = 0; r < hl; r++) {
      const y = t + r;
      const u8 = tdiv((2 * r + 1) * 128, hl);
      let e = tdiv((u8 - 102) * 256, 169);
      e = e < -256 ? -256 : e > 256 ? 256 : e;
      const r8 = (hl * 102 * (256 - isqrt(65536 - e * e))) >> 8;
      // a rubbly face, a row at a time
      jit += rndi(s, 3) - 1;
      jit = jit < -1 ? -1 : jit > 1 ? 1 : jit;
      s.FX[y] = tip - ((r8 + 128) >> 8) + (r > 0 && r < hl - 1 ? jit : 0);
      s.LR[y] = i;
      if (s.FX[y] > best) {
        best = s.FX[y];
        by = y;
      }
    }
    s.LX[i] = best;
    s.LYT[i] = by;
    s.LV[i] = rndi(s, 61) - 30;
    // the flank in layers three to six rows deep, each running at the core's speed at its middle
    for (let r = 0; r < hl; ) {
      let n = 3 + rndi(s, 4);
      if (r + n > hl - 2) n = hl - r;
      const vf = tdiv((hl - 1 - (2 * r + n - 1)) * 256, hl - 1);
      const bo = rndi(s, 256), bv = rndi(s, 64);
      for (let k = 0; k < n; k++) {
        s.VF[t + r + k] = vf;
        s.BOF[t + r + k] = bo;
        s.BVO[t + r + k] = bv;
        // a fold across the layer bows the way it runs, most in the middle
        const m = 2 * k - n + 1, bw = ((n * n - m * m) * 3) >> 4;
        s.BW[t + r + k] = vf < 0 ? -bw : bw;
        s.RPH[t + r + k] = 0;
      }
      r += n;
    }
  }
  // the columns' first lava from the top
  for (let x = 0; x < W; x++) {
    s.SU[x] = GY;
    s.SUL[x] = -1;
    for (let y = 0; y < GY; y++)
      if (memb(s, x, y) >= 0) {
        s.SU[x] = y;
        s.SUL[x] = s.LR[y];
        break;
      }
  }
  // the outlines: each LED of a lobe with a side not in the lobe, placed along the outline by the
  // nearest point of it
  s.SID.fill(-1);
  s.ns = 0;
  for (let i = 0; i < nl; i++) {
    const t = s.LT[i], b = s.LB[i];
    AV[0] = 0;
    for (let k = 1; k <= hl + 1; k++) {
      const ex = vx(s, i, k) - vx(s, i, k - 1), ey = vy(s, i, k) - vy(s, i, k - 1);
      AV[k] = AV[k - 1] + isqrt((ex * ex + ey * ey) << 16);
    }
    for (let r = 0; r < hl; r++) s.SFR[t + r] = AV[1 + r];
    s.SA8[i] = AV[1];
    s.SB8[i] = AV[hl];
    s.LP8[i] = AV[hl + 1];
    s.ST8[i] = s.SFR[s.LYT[i]];
    s.LPX[i] = (AV[hl + 1] >> 8) + 1;
    for (let y = t; y < b; y++)
      for (let x = 0; x <= s.FX[y]; x++) {
        const edge = x === s.FX[y] || y === t || y === b - 1 || x > s.FX[y - 1] || x > s.FX[y + 1];
        if (!edge || s.ns >= SMX) continue;
        let bd = 1 << 30, bs = 0;
        for (let k = 0; k <= hl; k++) {
          const x0 = vx(s, i, k), y0 = vy(s, i, k);
          const ddx = vx(s, i, k + 1) - x0, ddy = vy(s, i, k + 1) - y0;
          const l2 = ddx * ddx + ddy * ddy;
          const wx = x - x0, wy = y - y0;
          let t8 = 0;
          if (l2 > 0) {
            t8 = tdiv((wx * ddx + wy * ddy) * 256, l2);
            t8 = t8 < 0 ? 0 : t8 > 256 ? 256 : t8;
          }
          const ex = wx * 256 - ddx * t8, ey = wy * 256 - ddy * t8;
          const d2 = ex * ex + ey * ey;
          if (d2 < bd) {
            bd = d2;
            bs = AV[k] + (((AV[k + 1] - AV[k]) * t8) >> 8);
          }
        }
        const c = s.ns++;
        s.SXs[c] = x;
        s.SYs[c] = y;
        s.SSs[c] = (bs + 128) >> 8;
        s.SLs[c] = i;
        s.SEX[c] = (y > 0 && x > s.FX[y - 1]) || (x === s.FX[y]) || (y + 1 < GY && x > s.FX[y + 1]) ? 1 : 0;
        s.SID[y * W + x] = c;
        s.DD[y * W + x] = 0;
      }
  }
  // the nearest outline LED to every LED, in two sweeps; an LED of a lobe takes only its own lobe's
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, m = memb(s, x, y);
      if (x > 0) consider(s, p, x, y, p - 1, m);
      if (y > 0) {
        if (x > 0) consider(s, p, x, y, p - W - 1, m);
        consider(s, p, x, y, p - W, m);
        if (x < W - 1) consider(s, p, x, y, p - W + 1, m);
      }
    }
    for (let x = W - 2; x >= 0; x--) consider(s, y * W + x, x, y, y * W + x + 1, memb(s, x, y));
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const p = y * W + x, m = memb(s, x, y);
      if (x < W - 1) consider(s, p, x, y, p + 1, m);
      if (y < H - 1) {
        if (x < W - 1) consider(s, p, x, y, p + W + 1, m);
        consider(s, p, x, y, p + W, m);
        if (x > 0) consider(s, p, x, y, p + W - 1, m);
      }
    }
    for (let x = 1; x < W; x++) consider(s, y * W + x, x, y, y * W + x - 1, memb(s, x, y));
  }
  for (let p = 0; p < N; p++) {
    if (s.SID[p] < 0) {
      s.D[p] = -127;
      continue;
    }
    let d = isqrt(s.DD[p]);
    d = d > 127 ? 127 : d;
    s.D[p] = memb(s, p & 63, p >> 6) >= 0 ? d : d === 0 ? -1 : -d;
  }
  for (let i = 0; i < nl; i++) {
    s.FQ[i] = at3(A_F, s.k3);
    s.MF8[i] = tdiv((s.SB8[i] - s.SA8[i]) * 256, s.FQ[i]);
    relay(s, i);
  }
  for (let j = 0; j < NP; j++) s.PS[j] = 0;
}

// a new block of crust onto a lobe's tread, its head this far along
function pushBlock(s, i, head) {
  const k1 = s.k1;
  const len = at3(A_BL0, k1) + rndi(s, at3(A_BLR, k1) + 1);
  const th = at3(A_TH0, k1) + rndi(s, at3(A_THR, k1) + 1);
  const lf = rndi(s, at3(A_LF, k1) + 1);
  const sh = rnd(s) & 255;
  const gap = at3(A_GP0, k1) + rndi(s, at3(A_GPR, k1) + 1);
  s.RH[i] = (s.RH[i] + 1) & (RC - 1);
  if (s.RN[i] < RC) s.RN[i]++;
  const b = i * RC + s.RH[i];
  s.BM[b] = head;
  s.BL[b] = len;
  s.BT[b] = th;
  s.BLF[b] = lf;
  s.BC[b] = sh;
  s.BF[b] = 1;
  s.NG[i] = gap;
}

// a lobe's tread laid all the way round, some of it fallen off the nose already
function relay(s, i) {
  s.RN[i] = 0;
  s.RH[i] = RC - 1;
  const pd = at3(A_DET, s.k1);
  let head = mEnd(s, i) + rndi(s, 1024);
  for (;;) {
    pushBlock(s, i, head);
    const b = i * RC + s.RH[i];
    if (m2s(s, i, head) >= s.ST8[i]) s.BF[b] = rndi(s, 256) < pd ? 2 : 3;
    head = s.BM[b] - s.BL[b] * 256 - s.NG[i] * 256;
    if (head < 0 || s.RN[i] >= RC) break;
  }
}

// clinker into the air off the face of lobe i at (x, y), half r across, Q8
function spawnP(s, i, r, sh, x, y) {
  let j = 0;
  while (j < NP && s.PS[j]) j++;
  if (j >= NP) return;
  s.PR[j] = r;
  s.PX[j] = x * 256 + 128 + r;
  s.PY[j] = y * 256 + 128 - (r >> 1);
  s.PVX[j] = s.VI[i] + rndi(s, 16);
  s.PVY[j] = rndi(s, 32);
  s.PA[j] = rndi(s, 1024);
  s.PW[j] = rndi(s, 25) - 12;
  s.PH[j] = 140 + rndi(s, 100);
  s.PS[j] = 1;
  s.PL[j] = i;
  s.PC[j] = sh;
}
// a block off the tread
function spawnB(s, i, b, x, y) {
  const r = (s.BL[b] + s.BT[b]) * 80;
  spawnP(s, i, r < 300 ? 300 : r > 1200 ? 1200 : r, s.BC[b], x, y);
}

// a breakout: the nose sheds every block on it at once
function gush(s, i) {
  for (let k = 0; k < s.RN[i]; k++) {
    const b = i * RC + ((s.RH[i] - k) & (RC - 1));
    if (!(s.BF[b] & 1)) continue;
    const q = m2s(s, i, s.BM[b]);
    if (q < s.SA8[i] || q >= s.SB8[i]) continue;
    s.BF[b] = 2;
    let y = s.LT[i];
    while (y + 1 < s.LB[i] && s.SFR[y + 1] <= q) y++;
    spawnB(s, i, b, s.FX[y], y);
  }
}

// steam into the field at (x, y)
function hiss(s, x, y, amt) {
  const c = (x - (s.sx >> 8) + 4) >> 2, r = (y + (s.sy >> 8)) >> 2;
  if (c < 0 || c >= FW || r < 0 || r >= FH) return;
  const v = s.SF[r * FW + c] + amt;
  s.SF[r * FW + c] = v > 16383 ? 16383 : v;
}

function tread(s, i, pd) {
  const base = i * RC, sp = s.VI[i];
  let n = s.RN[i];
  for (let k = 0; k < n; k++) {
    const b = base + ((s.RH[i] - k) & (RC - 1));
    s.BM[b] += sp;
    if ((s.BF[b] & 3) === 1 && m2s(s, i, s.BM[b]) >= s.ST8[i]) {
      s.BF[b] |= 2;
      if (rndi(s, 256) < pd) {
        s.BF[b] = 2;
        spawnB(s, i, b, s.LX[i], s.LYT[i]);
      }
    }
  }
  // the oldest go under the lobe at the left edge
  const me = mEnd(s, i);
  while (n > 0) {
    const b = base + ((s.RH[i] - n + 1) & (RC - 1));
    if (s.BM[b] - s.BL[b] * 256 >= me) n--;
    else break;
  }
  s.RN[i] = n;
  // and new crust comes in from it
  if (n > 0) {
    const b = base + s.RH[i];
    const tail = s.BM[b] - s.BL[b] * 256;
    if (tail >= s.NG[i] * 256) pushBlock(s, i, tail - s.NG[i] * 256);
  } else pushBlock(s, i, 0);
}

function clinker(s) {
  const nl = s.nl;
  for (let j = 0; j < NP; j++) {
    const st = s.PS[j];
    if (!st) continue;
    const r = s.PR[j];
    if (st === 1) {
      s.PVY[j] += G;
      s.PX[j] += s.PVX[j];
      s.PY[j] += s.PVY[j];
      s.PA[j] = (s.PA[j] + s.PW[j]) & 1023;
      const cx = s.PX[j] >> 8;
      if (cx >= W + 4 || s.PY[j] > H * 256) {
        s.PS[j] = 0;
        continue;
      }
      const sy = cx >= W ? GY : s.SU[cx];
      if (s.PY[j] + r >= sy * 256) {
        s.PY[j] = sy * 256 - r;
        if (s.PVY[j] > 150) {
          s.PVY[j] = -((s.PVY[j] * 3) >> 3);
          s.PVX[j] = ((s.PVX[j] * 3) >> 2) + rndi(s, 16);
          s.PW[j] = rndi(s, 41) - 20;
          if (s.PH[j] < 215) s.PH[j] += 40;
        } else {
          s.PVY[j] = 0;
          s.PW[j] = 0;
          const L = cx >= W ? -1 : s.SUL[cx];
          s.PS[j] = L >= 0 ? 2 : 3;
          s.PL[j] = L;
        }
      }
    } else if (st === 2) {
      const L = s.PL[j];
      s.PX[j] += s.VI[L];
      const cx = s.PX[j] >> 8;
      if (cx > s.LX[L]) {
        s.PS[j] = 1;
        s.PVX[j] = s.VI[L] + rndi(s, 16);
        s.PVY[j] = 0;
        s.PW[j] = rndi(s, 25) - 12;
      } else {
        s.PY[j] = s.SU[cx] * 256 - r;
        if (s.SU[cx] > s.LT[L]) s.PA[j] = (s.PA[j] + 5) & 1023;
      }
    } else {
      s.PX[j] -= s.VI[nl - 1];
      if (s.PX[j] + r < (s.FX[GY - 1] + 1) * 256) {
        s.PS[j] = 0;
        continue;
      }
      s.PY[j] = GY * 256 - r;
    }
    if (s.PH[j] > 0) {
      s.PH[j] -= 1 + (s.PH[j] >> 6);
      if (s.PH[j] < 0) s.PH[j] = 0;
    }
  }
}

function rain(s) {
  const na = at3(A_RAIN, s.k4), pp = at3(A_HISS, s.k4);
  for (let k = 0; k < na; k++) {
    s.RX[k] += s.wx * 3;
    s.RY[k] += s.RV[k];
    const hx = s.RX[k] >> 8, hy = s.RY[k] >> 8;
    let hit = 0;
    if (hy >= GY) hit = 2;
    else if (hy >= 0 && hx >= 0 && hx < W && memb(s, hx, hy) >= 0) hit = 1;
    if (hx < -12 || hx > W + 12) hit = 3;
    if (!hit) continue;
    if (hit === 1) {
      const df = s.FX[hy] - hx;
      hiss(s, hx, hy - 1, pp + (df < 28 ? (28 - df) * 40 : 0));
    }
    s.RY[k] = -(rndi(s, 40) + 2) * 256;
    s.RX[k] = (rndi(s, W + 24) - 12) * 256 + 128;
    s.RV[k] = 620 + rndi(s, 140);
  }
}

function steam(s) {
  const amb = at3(A_FUME, s.k4);
  // off the rock, mostly near the noses
  for (let i = 0; i < s.nl; i++) {
    let x = s.LX[i] - rndi(s, 20);
    x = x < 0 ? 0 : x;
    hiss(s, x, s.SU[x] - 1, amb);
  }
  // rising: a row of cells at a time, spreading and thinning as it goes
  s.ry += RISE;
  s.sy += RISE;
  if (s.sy >= 1024) {
    s.sy -= 1024;
    const F = s.SF, T = s.SF2;
    for (let r = 0; r < FH; r++)
      for (let c = 0; c < FW; c++) {
        const rr = r + 1 < FH ? r + 1 : r;
        const v = F[rr * FW + c] * 4 + (rr + 1 < FH ? F[(rr + 1) * FW + c] : 0) + F[r * FW + c] + (c > 0 ? F[rr * FW + c - 1] : 0) + (c + 1 < FW ? F[rr * FW + c + 1] : 0);
        T[r * FW + c] = r + 1 < FH ? (v * 7) >> 6 : 0;
      }
    for (let k = 0; k < FW * FH; k++) F[k] = T[k];
  }
  // and blown along by the wind
  s.sx += s.wx >> 1;
  if (s.sx >= 1024 || s.sx < 0) {
    const right = s.sx >= 1024;
    s.sx += right ? -1024 : 1024;
    for (let r = 0; r < FH; r++) {
      const o = r * FW;
      if (right) {
        for (let c = FW - 1; c > 0; c--) s.SF[o + c] = s.SF[o + c - 1];
        s.SF[o] = 0;
      } else {
        for (let c = 0; c < FW - 1; c++) s.SF[o + c] = s.SF[o + c + 1];
        s.SF[o + FW - 1] = 0;
      }
    }
  }
}

function tick(s) {
  s.t++;
  s.p1 = (s.p1 + DS1) >>> 0;
  s.p2 = (s.p2 + DS2) >>> 0;
  s.fm = 256 + ((SIN[s.p1 >>> 22] * 36 + SIN[s.p2 >>> 22] * 28) >> 14);
  s.wx += rndi(s, 5) - 2;
  s.wx -= tdiv(s.wx, 64);
  s.wx = s.wx < -48 ? -48 : s.wx > 48 ? 48 : s.wx;
  s.wacc += s.wx;
  const v0 = at3(A_V, s.k3), fT = at3(A_F, s.k3);
  const pd0 = at3(A_DET, s.k1) + (s.k3 >> 3), crumb = at3(A_CRUMB, s.k3);
  for (let i = 0; i < s.nl; i++) {
    s.VI[i] = (((v0 * s.fm) >> 8) * (256 + s.LV[i])) >> 8;
    s.FQ[i] += (fT - s.FQ[i]) >> 3;
    s.MF8[i] = tdiv((s.SB8[i] - s.SA8[i]) * 256, s.FQ[i]);
    if (s.BRK[i] > 0) s.BRK[i]--;
    if (--s.BTM[i] <= 0) {
      s.BTM[i] = 1500 + rndi(s, 2700);
      s.BRK[i] = 256;
      gush(s, i);
    }
    tread(s, i, pd0 + s.BRK[i]);
    // crumbs off the face below the tip
    if (rndi(s, 256) < crumb + (s.BRK[i] >> 3)) {
      const y = s.LYT[i] + rndi(s, s.LB[i] - s.LYT[i]);
      spawnP(s, i, 250 + rndi(s, 200), rnd(s) & 255, s.FX[y], y);
    }
  }
  for (let y = s.LT[0]; y < GY; y++) s.RPH[y] = (s.RPH[y] + ((s.VI[s.LR[y]] * s.VF[y]) >> 8)) & 65535;
  s.gph = (s.gph + s.VI[s.nl - 1]) & 32767;
  clinker(s);
  rain(s);
  steam(s);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  let nl = 1 + ((s.k2 + 128) >> 8);
  nl = nl < 1 ? 1 : nl > NLM ? NLM : nl;
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.p1 = rnd(s);
    s.p2 = rnd(s);
    s.nl = nl;
    s.k1lay = s.k1;
    for (let i = 0; i < NLM; i++) s.BTM[i] = 300 + rndi(s, 2400);
    for (let k = 0; k < NRD; k++) {
      s.RX[k] = (rndi(s, W + 24) - 12) * 256 + 128;
      s.RY[k] = rndi(s, H) * 256;
      s.RV[k] = 620 + rndi(s, 140);
    }
    layout(s);
    for (let t = 0; t < PRE; t++) tick(s);
  } else if (nl !== s.nl) {
    s.nl = nl;
    s.k1lay = s.k1;
    layout(s);
  } else if (s.k1 - s.k1lay > 24 || s.k1lay - s.k1 > 24) {
    s.k1lay = s.k1;
    for (let i = 0; i < s.nl; i++) relay(s, i);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const nl = s.nl, k1 = s.k1, FB = s.FB, D = s.D, SID = s.SID;
  // each outline's blocks this frame
  for (let i = 0; i < nl; i++) {
    const o = i * LPM, lp = s.LPX[i];
    for (let q = 0; q < lp; q++) s.CBI[o + q] = -1;
    for (let k = 0; k < s.RN[i]; k++) {
      const b = i * RC + ((s.RH[i] - k) & (RC - 1));
      if (!(s.BF[b] & 1)) continue;
      const h = m2s(s, i, s.BM[b]) >> 8, len = s.BL[b];
      for (let u = 0; u < len; u++) {
        const q = h - 1 - u;
        if (q < 0) break;
        if (q >= lp) continue;
        s.CBI[o + q] = b;
        s.CBO[o + q] = len - 1 - u;
      }
    }
  }
  const fm = s.fm - 256;
  const fl0 = at3(A_FL, s.k3) + (fm >> 1), nhk = at3(A_NH, s.k3);
  const sc = at3(A_SC, k1), cws = at3(A_CW, k1) * sc;
  const silver = k1 < 0 ? -k1 : 0;
  const wet = s.k4 + 256; // 0..512
  for (let y = 0; y < H; y++) {
    const L = y < GY ? s.LR[y] : -1;
    const trow = ((((y + s.BVO[y]) * sc) >> 8) & 63) * 64, ush = s.BOF[y] - (s.RPH[y] >> 8);
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r = 0, g = 0, b = 0;
      const d = D[p];
      if (y >= GY) {
        // the ground sliding back under the front, wet in the rain
        const gy = y - GY, gx = (x + (s.gph >> 8)) & 127;
        const v = 16 + ((GN[gy * 128 + gx] * 10) >> 8);
        r = v + 4;
        g = v;
        b = v - 2;
        const dist = -d;
        let lit = 200 - dist * 12;
        if (lit > 0) {
          r += (lit * 110) >> 8;
          g += (lit * 36) >> 8;
          b += (lit * 10) >> 8;
        }
        if (wet > 128 && NT[((gy * 5) & 63) * 64 + (gx & 63)] > 236 - (wet >> 4)) {
          lit = 255 - dist * 4;
          if (lit > 0) {
            r += (lit * 170) >> 8;
            g += (lit * 64) >> 8;
            b += (lit * 26) >> 8;
          }
          b += 8;
        }
      } else if (L >= 0 && x <= s.FX[y]) {
        // lava: hotter toward the nose, under the tread's crust or the flank's rubble
        const c = SID[p], q = s.SSs[c];
        const bi = s.SEX[c] ? s.CBI[L * LPM + q] : -2;
        const df = s.FX[y] - x;
        let h = fl0;
        if (df < 28) h += ((28 - df) * (nhk + (s.BRK[L] >> 2))) >> 4;
        let crust = 0;
        if (bi >= 0) {
          const o = s.CBO[L * LPM + q], len = s.BL[bi];
          const edge = len >= 3 && (o === 0 || o === len - 1) ? 1 : 0;
          if (d < s.BT[bi] - edge) {
            crust = 1;
            const gv = 38 + ((s.BC[bi] * 20) >> 8);
            r = gv + 6;
            g = gv;
            b = gv - 3;
            if (d === 0 && s.BLF[bi] === 0) {
              r += 8;
              g += 6;
              b += 5;
            }
            if (silver) {
              r += (silver * 10) >> 8;
              g += (silver * 14) >> 8;
              b += (silver * 22) >> 8;
              if (silver > 64 && o & 1) {
                r -= 6;
                g -= 6;
                b -= 5;
              }
            }
            if (o === 0 || o === len - 1) {
              const e = h > 60 ? h - 30 : 30;
              r += (e * 90) >> 8;
              g += (e * 22) >> 8;
            }
          }
        }
        if (!crust) {
          let T = -1;
          if (bi === -1 && d < 2) T = h + 70;
          else {
            // the flank's rubble, its layer slid along
            const tq = trow + ((((x + ush) * sc) >> 8) & 63);
            const ew = cws + (h >> 3) * sc - CED[tq] * 256;
            if (ew > 0) {
              // far from the nose most gaps have gone dark; the hotter, the more of them glow
              if (NT[tq] <= h + 60) T = h + 16 + (h >> 2);
              else {
                r = 14;
                g = 10;
                b = 8;
              }
            }
            else {
              const gv = 26 + ((CID[tq] * 16) >> 8), warm = h > 80 ? h - 80 : 0;
              r = gv + 5 + ((warm * 3) >> 2);
              g = gv + (warm >> 3);
              b = gv - 3;
              if (silver) {
                // pahoehoe: a glassy skin in ropes, bowed the way its layer runs, puffed up mid-toe
                const e = CED[tq] > 48 ? 48 : CED[tq];
                const sh = ((ROPE[(((x + ush - s.BW[y]) % 6) + 6) % 6] + (e >> 2)) * silver) >> 8;
                r += ((silver * 10) >> 8) + sh;
                g += ((silver * 14) >> 8) + sh;
                b += ((silver * 22) >> 8) + sh + (sh >> 2);
              }
            }
          }
          if (T >= 0) {
            T = T > 255 ? 255 : T;
            r = PR_[T];
            g = PG_[T];
            b = PB_[T];
          }
        }
      } else {
        // the night, warmed near the lava, and crust standing proud of an outline
        let done = 0;
        if (d >= -3) {
          const c = SID[p], i2 = s.SLs[c], q = s.SSs[c];
          const bi = s.SEX[c] ? s.CBI[i2 * LPM + q] : -1;
          if (bi >= 0) {
            const o = s.CBO[i2 * LPM + q], len = s.BL[bi];
            const edge = len >= 3 && (o === 0 || o === len - 1) ? 1 : 0;
            // a clinker's top is spiny: a column in two stands one lower, by the block's own pattern
            const lf = s.BLF[bi] - edge - ((s.BC[bi] >> (o & 7)) & 1);
            if (-d <= lf) {
              const gv = 38 + ((s.BC[bi] * 20) >> 8);
              r = gv + 6 + (-d === lf ? 8 : 0);
              g = gv + (-d === lf ? 6 : 0);
              b = gv - 3;
              if (edge || o === 0 || o === len - 1) {
                r += 14;
                g += 3;
              }
              done = 1;
            }
          }
        }
        if (!done) {
          const lit = 56 + d * 12;
          if (lit > 0) {
            r = lit;
            g = (lit * 28) >> 8;
            b = (lit * 10) >> 8;
          }
        }
      }
      FB[p * 3] = c8(r);
      FB[p * 3 + 1] = c8(g);
      FB[p * 3 + 2] = c8(b);
    }
  }
  // clinker in the air and riding the steps
  for (let j = 0; j < NP; j++) {
    const st = s.PS[j];
    if (!st) continue;
    const r = s.PR[j], R = (r >> 8) + 1;
    const cx = s.PX[j] >> 8, cy = s.PY[j] >> 8;
    const C = SIN[(s.PA[j] + 256) & 1023], S = SIN[s.PA[j]];
    const gv = 36 + ((s.PC[j] * 18) >> 8), h = s.PH[j];
    for (let py = cy - R; py <= cy + R; py++) {
      if (py < 0 || py >= H) continue;
      for (let px = cx - R; px <= cx + R; px++) {
        if (px < 0 || px >= W) continue;
        if (st === 3 && memb(s, px, py) >= 0) continue;
        const ex = px * 256 + 128 - s.PX[j], ey = py * 256 + 128 - s.PY[j];
        const lx = (ex * C + ey * S) >> 14, ly = (ey * C - ex * S) >> 14;
        const ax = lx < 0 ? -lx : lx, ay = ly < 0 ? -ly : ly;
        const e = ax > ay ? ax : ay;
        if (e > r) continue;
        let cr = gv + 6, cg = gv, cb = gv - 3;
        if (ey > 0) {
          cr += 10;
          cg += 3;
        }
        if (e > r - 200) {
          cr += 8 + ((h * 130) >> 8);
          cg += 4 + ((h * 34) >> 8);
        } else {
          cr += (h * 90) >> 8;
          cg += (h * 22) >> 8;
        }
        const o = (py * W + px) * 3;
        FB[o] = c8(cr);
        FB[o + 1] = c8(cg);
        FB[o + 2] = c8(cb);
      }
    }
  }
  // steam, frayed by the wisps rising through it, where there is any
  for (let r = 0; r < FH; r++) {
    let m = 0;
    for (let c = 0; c < FW; c++) if (s.SF[r * FW + c] > m) m = s.SF[r * FW + c];
    RMX[r] = m;
  }
  const syo = s.sy >> 8, sxo = s.sx >> 8, noy = (s.ry >> 8) & 63, nox = (s.wacc >> 9) & 63;
  for (let y = 0; y < H; y++) {
    const fy = y + syo, r0 = fy >> 2, wy = fy & 3;
    if (r0 + 1 >= FH || (RMX[r0] < 16 && RMX[r0 + 1] < 16)) continue;
    for (let c = 0, o = r0 * FW; c < FW; c++, o++) CV[c] = s.SF[o] * (4 - wy) + s.SF[o + FW] * wy;
    for (let x = 0; x < W; x++) {
      const fx = x - sxo + 4, c0 = fx >> 2, wxx = fx & 3;
      const v = (CV[c0] * (4 - wxx) + CV[c0 + 1] * wxx) >> 4;
      if (v < 16) continue;
      const n = NT[(((y + noy) >> 1) & 63) * 64 + ((x - nox) & 63)];
      let a = (v * (32 + n)) >> 11;
      a = a > 230 ? 230 : a;
      if (!a) continue;
      const p = y * W + x;
      const dist = D[p] >= 0 ? 0 : -D[p];
      let lit = 256 - dist * 6;
      lit = lit < 0 ? 0 : lit;
      const sr = 96 + ((lit * 159) >> 8), sg = 96 + ((lit * 64) >> 8), sb = 108 - ((lit * 8) >> 8);
      const q = p * 3;
      FB[q] += ((sr - FB[q]) * a) >> 8;
      FB[q + 1] += ((sg - FB[q + 1]) * a) >> 8;
      FB[q + 2] += ((sb - FB[q + 2]) * a) >> 8;
    }
  }
  // rain, lit orange where it passes the lava
  const na = at3(A_RAIN, s.k4);
  for (let k = 0; k < na; k++) {
    const hx = s.RX[k] >> 8, hy = s.RY[k] >> 8;
    for (let u = 0; u < 3; u++) {
      const y = hy - u, x = hx - tdiv(s.wx * 3 * u, s.RV[k]);
      if (y < 0 || y >= H || x < 0 || x >= W) continue;
      const p = y * W + x;
      const dist = D[p] >= 0 ? 0 : -D[p];
      let lit = 256 - dist * 5;
      lit = lit < 0 ? 0 : lit;
      const a = u === 0 ? 200 : u === 1 ? 120 : 60;
      const cr = 34 + ((lit * 170) >> 8), cg = 38 + ((lit * 70) >> 8), cb = 50 + ((lit * 20) >> 8);
      const o = p * 3;
      FB[o] += ((cr - FB[o]) * a) >> 8;
      FB[o + 1] += ((cg - FB[o + 1]) * a) >> 8;
      FB[o + 2] += ((cb - FB[o + 2]) * a) >> 8;
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
