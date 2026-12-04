// ===== Patternflow pattern =====
// Title:   Pen Plotter
// Family:  plotter
// Idea:    A roll-feed pen plotter seen from above draws line art in metallic gel pens on black card, a steel gantry and its carriage crossing the paper, and feeds the paper up one drawing at a time.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: pen plotters and plotter art (the HP 7470 desk plotter, year from memory); nested polygons, hatching, overlapped discs and offset arcs are old plotter subjects, while the pen dynamics, the generators and the picture are original, pattern round 348
// Round:   348
// ===============================
// @matrix 64x128
// @knobs Whirl=0..1, Hatch=0..4, Inertia=0..1, Pens=1..4
//
// Knob 1: Whirl. How curled each drawing is. At 0, the opening, nested rings are octagons that do not turn from ring to ring, hatch lines run straight with two round gaps in them or three, and each moire arc spans 320 to 350 degrees, so the sets read as near circles. At 1 the rings are triangles or squares that turn up to 14 degrees more with each ring, the hatch lines and the hatching of the discs swing in two sine waves up to 0.55 line spacings wide with three or four gaps, and each moire arc covers about 200 degrees with its start twisting 13 degrees from ring to ring.
// Knob 2: Hatch. The spacing between neighbouring lines of a drawing: 8.0 LED at 0, 5.6 LED at the opening 2, 3.2 LED at 4. The pen draws faster the denser the set, 14 LED a second at 8.0 and 32 at 3.2, so a drawing takes 25 to 45 s at most settings. Inertia sets a floor: at Inertia 1 the spacing stops at 5.4 LED however far Hatch is turned, because rounded corners would merge closer lines. With more than one pen each pass keeps its lines further apart (nest 1.6 times the spacing with two pens and 2.8 with four, hatch 1.5 and 2.5, discs 1.6 and 2.4, moire 1.7 and 2.5), so the ink on the page stays about the same.
// Knob 3: Inertia. How heavy the gantry and carriage are. At 0, the opening, the pen is on a stiff spring, 38 radians a second, critically damped: it lags its path by about 1 LED, corners stay sharp and strokes start and stop on the spot. At 1 the spring is 10.7 radians a second with damping 0.45, so the pen lags about 2 LED, swings several LED wide around a corner, overshoots the end of a stroke, and every start and stop dwells and leaves an ink dot up to 3.8 LED across.
// Knob 4: Pens. How many gel pens are in rotation, 1 to 4: gold, silver, rose, teal. With one, the opening, every pass is gold. With more, each pass of a drawing is the next pen (the carriage runs to the rack at the right end of the gantry, stops 0.33 s, fetches the next pen and stops 0.33 s again) and a drawing is at least that many passes, so two pens lay two sets of rings, hatch lines at two angles or two moire sets, and four lay four.
//
// The machine. The paper is a 64 by 128 LED ring of rows that never moves in memory: a feed only advances the row the panel starts at and clears the rows that wrap. A drawing is a plate 58 by 50 LED with 3 LED of black card at each side and 4 between plates; two plates and part of a third fit the panel, the one at the bottom being drawn. When a drawing is done the paper waits 0.2 s, then feeds 54 LED up in 1.2 s on a smoothstep. The gantry is a steel bar 4 LED thick across the whole panel, its right end 3/8 darker where the pen rack sits (four slots, the carried pen's dark and the pens not in rotation dim), and the carriage is a 7 LED wide block on the bar above the pen.
//
// The follower. A ghost head walks each stroke at the drawing speed, 14 to 32 LED a second times 0.68 to 1.0 by kind of drawing and times 1.0 to 1.6 with more pens, accelerating at 550 LED a second squared and braking to stop on the end of the stroke. The pen is a mass on a spring and damper pulled to the ghost, Q16 integers ticked 120 times a second. Between strokes the same ghost runs at 80 LED a second with the pen lifted and six faint copies of it trailing. The pen goes down within 1.5 LED of the start (or 0.4 s after the ghost is there) and lifts within 1.2 LED of the end once it is nearly still (or 0.4 s). The longer the pen stays slow with the point down (under 12.8 LED a second), the bigger the dot it lays, from 2.0 up to 3.8 LED wide.
//
// The ink. Each LED of the paper holds a pen, a coverage from 1 to 15 (a later stroke wins where it covers more) and a wetness that falls from full to nothing in 2.4 s. Wet ink is pushed toward a bright tint of its pen, dry ink settles to a duller metal: gold 214 172 78, silver 150 160 178, rose 214 102 130, teal 34 170 162, on paper 14 13 17. A band of light 33 LED wide crosses the dry ink on a diagonal every 12 s and lifts it by up to 43 per cent. Each row dims toward the top, from full at row 72 down to 41 per cent at row 0, so a drawing fed up twice shows at about 45 per cent. The pen's tip carries a soft halo while it is down.
//
// The drawings. Four generators, never the same twice in a row. Nest: regular polygons of 3 to 8 sides about a point, each ring one spacing larger than the last and turned a little more, mitred corners clipped by the plate. Hatch: parallel lines that swing in two sine waves and fan out by 16 to 50 per cent along their length, broken by round gaps 12 to 26 LED across, one pass at a new angle for each pen. Discs: three or more overlapping discs 22 to 38 LED across, each an outline and hatching at its own angle, so where they overlap the lines of two or three discs cross. Moire: concentric arcs about two or more centres 6 to 12 LED apart, whose spacings differ by up to 16 per cent, so the sets beat. Lines are laid in plotter order, a ring or line at a time, each started at the end nearest the pen.
//
// The opening. The machine is run ahead before the first frame, 500 model ticks an update with feeds done at once: the first plate, the second, and then the third until it has been drawing for 11.5 s and the pen is down mid-stroke between rows 81 and 117 (after 15 s any row will do). That takes 14 to 25 updates, 0.25 to 0.4 s at 60 fps, and the plates are laid with the knobs as they stand, so Hatch and Inertia and Pens change the opening picture. The first plate's ink is laid only near its bottom, on the rows that still show after two feeds. Over 320 starts at eight knob settings the next feed came 10.4 s or more after the first frame.
//
// The device twin, pen-plotter.h, draws the same frames: every number of the model is an integer, the sine is a table built from an integer series, each root is an integer root, and every random number is one 32-bit draw in the same order.

const W = 64;
const H = 128;
const TICK_US = 8333; // 120 model ticks a second
const MAX_STEPS = 10;
const PX0 = 3; // the plate's left edge
const PW = 58;
const PH = 50;
const PITCH = 54; // one drawing and its margins: how far a feed moves the paper
const PY_CUR = 77; // the plate being drawn: its top row
const FEED_TICKS = 144; // 1.2 s
const FEED_WAIT = 24;
const WET_STEP = 14;
const SLOWV = 7000; // pen speed under which the pen is dwelling, Q16 LED a tick
const VMIN = 600;
const DOCK_TICKS = 40;
const A_NEST = 0;
const A_HATCH = 1;
const A_DISC = 2;
const A_MOIRE = 3;
const M_TRAVEL = 0;
const M_DRAW = 1;
const M_SWAPA = 2;
const M_DWELLA = 3;
const M_SWAPB = 4;
const M_DWELLB = 5;
const M_FEED = 6;
// layer fields
const L_CX = 0;
const L_CY = 1;
const L_A = 2;
const L_N = 3;
const L_R = 4;
const L_CNT = 5;
const L_U = 6;
const L_U1 = 7;
const L_HV = 8;
const L_AMP = 9;
const L_F1 = 10;
const L_PH1 = 11;
const L_F2 = 12;
const L_PH2 = 13;
const L_FM = 14;
const L_PHM = 15;
const L_DM = 16;
const L_SUB = 17;
const L_SPAN = 18;
const L_SPM = 19;
const L_R2 = 20;
const L_SGN = 21;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const idiv = (a, b) => Math.trunc(a / b);
const mulsh = (a, b, s) => Math.floor((a * b) / 2 ** s);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let x = n >>> 0;
  let r = 0;
  let bit = 0x40000000;
  while (bit > x) bit >>>= 2;
  while (bit) {
    if (x >= r + bit) {
      x -= r + bit;
      r = (r >>> 1) + bit;
    } else r >>>= 1;
    bit >>>= 2;
  }
  return r;
}

// sine in Q14, 1024 steps a turn
// the sine is a Taylor series in Q20 integers, so the device builds the same table with no libm call
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = idiv(i * 6588397, 1024);
  const x2 = mulsh(x, x, 20);
  let t = x;
  let s = x;
  for (let k = 3; k <= 13; k += 2) {
    t = idiv(mulsh(t, x2, 20), k * (k - 1));
    s += k & 2 ? -t : t;
  }
  SIN[i] = (s + 32) >> 6;
}
for (let i = 257; i < 512; i++) SIN[i] = SIN[512 - i];
for (let i = 512; i < 1024; i++) SIN[i] = -SIN[i - 512];
// cos and tan of pi/N for N = 3..8, Q14 and Q8
const COSPN = [0, 0, 0, 8192, 11585, 13255, 14189, 14762, 15137];
const TANPN = [0, 0, 0, 443, 256, 186, 148, 123, 106];
// smoothstep, Q8 in and out
const SS = new Int32Array(257);
for (let i = 0; i <= 256; i++) SS[i] = (i * i * (768 - 2 * i)) >> 16;
// a stamp's coverage by squared distance (Q16 LED squared, in steps of 1024): four pen radii
const NCOV = 832;
const COV = new Uint8Array(4 * NCOV);
{
  const RAD8 = [256, 333, 410, 486];
  for (let ri = 0; ri < 4; ri++)
    for (let i = 0; i < NCOV; i++) {
      const d8 = isqrt(i * 1024 + 512);
      const x8 = clampi(RAD8[ri] + 128 - d8, 0, 256);
      COV[ri * NCOV + i] = (x8 * 15 + 128) >> 8;
    }
}
// the pens: dry metal and wet tint, gold, silver, rose, teal
const DRY = [214, 172, 78, 150, 160, 178, 214, 102, 130, 34, 170, 162];
const WETC = [255, 236, 150, 226, 236, 252, 255, 176, 196, 120, 255, 236];
// ink colour by pen, coverage 0..15 and wetness 0..15
const INK = new Uint8Array(4 * 16 * 16 * 3);
for (let p = 0; p < 4; p++)
  for (let c = 0; c < 16; c++)
    for (let w = 0; w < 16; w++) {
      const f = ((w * w * 256) / 225) | 0;
      for (let k = 0; k < 3; k++) {
        const d = DRY[p * 3 + k];
        const v = d + (((WETC[p * 3 + k] - d) * f) >> 8);
        INK[((p * 16 + c) * 16 + w) * 3 + k] = (v * c * 273) >> 12;
      }
    }
// a row's brightness: older rows, toward the top, are dimmer
const GAIN = new Int32Array(H);
for (let y = 0; y < H; y++) {
  if (y >= 72) GAIN[y] = 256;
  else {
    const t = (((72 - y) * 256) / 72) | 0;
    GAIN[y] = 256 - (((t * t * (768 - 2 * t)) >> 16) * 150 >> 8);
  }
}
const PAPER = [14, 13, 17];
// a band of light that crosses the dry ink on a diagonal: 512 steps, a raised cosine 120 wide
const GLINT = new Int32Array(512).fill(256);
for (let i = 0; i < 120; i++) GLINT[i] = 256 + ((110 * ((16384 + SIN[(((i * 1024) / 120) | 0) + 256 & 1023]) >> 7)) >> 8);

function newState() {
  return {
    ready: false, stage: 0, secT: 0,
    acc: 0, tk: 0,
    paper: new Uint8Array(W * 128), wet: new Uint8Array(W * 128), scroll: 0, sweep: 0, fed: 0, fp: 0,
    w16: 0, s8: 1434, P: 1, KP: 0, KD: 0, vdraw: 0,
    oy: 0, alg: 0, layer: -1, pen: 0, lastPen: 0, carried: 0, RXL: 0, RXR: 0, RYT: 0, RYB: 0,
    nh: 0, HX: new Int32Array(4), HY: new Int32Array(4), HR2: new Int32Array(4),
    LP: new Int32Array(24), VX: new Int32Array(160), VY: new Int32Array(160),
    RX: new Int32Array(256), RY: new Int32Array(256), nPts: 0, RS: new Int32Array(16), RL: new Int32Array(16), nRuns: 0, runPos: 0, open: false,
    SX: new Int32Array(256), SY: new Int32Array(256), SC: new Int32Array(256), sN: 0,
    TX: new Int32Array(2), TY: new Int32Array(2), TC: new Int32Array(2),
    pX: null, pY: null, pC: null, pN: 0, gseg: 0, gs: 0, gv: 0, gvmax: 0, gacc: 0, gdone: true, gx: 0, gy: 0,
    gl: 0, px: 0, py: 0, ux: 0, uy: 0, down: false, dwell: 0, wait: 0, mode: M_TRAVEL,
    HIX: new Int32Array(8), HIY: new Int32Array(8), hi: 0,
    hx: 0, hy: 0, qx: 0, qy: 0,
  };
}

// ---- the paper --------------------------------------------------------------------

function stamp(st, x8, y8, pen, ri, wetv) {
  const ix = x8 >> 8;
  const iy = y8 >> 8;
  const base = ri * NCOV;
  for (let yy = iy - 3; yy <= iy + 3; yy++) {
    if (yy < 0 || yy >= H) continue;
    const row = ((yy + st.scroll) & 127) * 64;
    const dy = yy * 256 + 128 - y8;
    const dy2 = dy * dy;
    for (let xx = ix - 3; xx <= ix + 3; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = xx * 256 + 128 - x8;
      const idx = (dx * dx + dy2) >> 10;
      if (idx >= NCOV) continue;
      const c = COV[base + idx];
      if (c === 0) continue;
      const p = row + xx;
      if (c >= (st.paper[p] & 15)) {
        st.paper[p] = (pen << 4) | c;
        st.wet[p] = wetv;
      }
    }
  }
}

function sweepWet(st) {
  const r0 = st.sweep;
  st.sweep = (r0 + 8) & 127;
  const wet = st.wet;
  for (let i = r0 * 64; i < (r0 + 8) * 64; i++) {
    const w = wet[i];
    if (w) wet[i] = w > WET_STEP ? w - WET_STEP : 0;
  }
}

function clearRow(st, r) {
  for (let i = r * 64; i < r * 64 + 64; i++) {
    st.paper[i] = 0;
    st.wet[i] = 0;
  }
}

// ---- the plan: clipped runs of points --------------------------------------------------

const inRect = (st, x, y) => x >= st.RXL && x <= st.RXR && y >= st.RYT && y <= st.RYB;

function startRun(st) {
  if (st.nRuns < 16) {
    st.RS[st.nRuns] = st.nPts;
    st.RL[st.nRuns] = 0;
    st.nRuns++;
  }
}

function pushPt(st, x, y) {
  if (st.nPts < 256 && st.nRuns > 0) {
    st.RX[st.nPts] = x;
    st.RY[st.nPts] = y;
    st.nPts++;
    st.RL[st.nRuns - 1]++;
  }
}

// one segment, clipped to the plate; joins the run being built when it continues it
function addSeg(st, x0, y0, x1, y1) {
  let t0 = 0;
  let t1 = 65536;
  const dx = x1 - x0;
  const dy = y1 - y0;
  let ok = true;
  for (let k = 0; k < 4 && ok; k++) {
    let p, q;
    if (k === 0) { p = -dx; q = x0 - st.RXL; }
    else if (k === 1) { p = dx; q = st.RXR - x0; }
    else if (k === 2) { p = -dy; q = y0 - st.RYT; }
    else { p = dy; q = st.RYB - y0; }
    if (p === 0) {
      if (q < 0) ok = false;
    } else {
      const t = idiv(q * 65536, p);
      if (p < 0) {
        if (t > t1) ok = false;
        else if (t > t0) t0 = t;
      } else {
        if (t < t0) ok = false;
        else if (t < t1) t1 = t;
      }
    }
  }
  if (!ok || t0 >= t1) {
    st.open = false;
    return;
  }
  if (!(st.open && t0 === 0)) {
    startRun(st);
    pushPt(st, x0 + mulsh(dx, t0, 16), y0 + mulsh(dy, t0, 16));
  }
  pushPt(st, x0 + mulsh(dx, t1, 16), y0 + mulsh(dy, t1, 16));
  st.open = t1 === 65536;
}

// a closed ring of n corners in VX, VY (VX[n] = VX[0]): start at an outside corner, else the corner nearest the pen
function emitClosed(st, n) {
  const VX = st.VX;
  const VY = st.VY;
  let s0 = -1;
  for (let i = 0; i < n; i++)
    if (!inRect(st, VX[i], VY[i])) {
      s0 = i;
      break;
    }
  if (s0 < 0) {
    let best = 0x7fffffff;
    s0 = 0;
    for (let i = 0; i < n; i++) {
      const dx = VX[i] - st.hx;
      const dy = VY[i] - st.hy;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        s0 = i;
      }
    }
  }
  st.open = false;
  for (let e = 0; e < n; e++) {
    const i = (s0 + e) % n;
    const j = i + 1 === n ? 0 : i + 1;
    addSeg(st, VX[i], VY[i], VX[j], VY[j]);
  }
}

// a run of the plan into the stroke arrays, the end nearest the pen first
function popRun(st) {
  const r = st.runPos++;
  const s = st.RS[r];
  const n = st.RL[r];
  if (n < 2) return false;
  let dx = st.RX[s] - st.hx;
  let dy = st.RY[s] - st.hy;
  const d0 = dx * dx + dy * dy;
  dx = st.RX[s + n - 1] - st.hx;
  dy = st.RY[s + n - 1] - st.hy;
  const rev = dx * dx + dy * dy < d0;
  for (let i = 0; i < n; i++) {
    const k = s + (rev ? n - 1 - i : i);
    st.SX[i] = st.RX[k];
    st.SY[i] = st.RY[k];
  }
  st.SC[0] = 0;
  for (let i = 1; i < n; i++) {
    const ex = st.SX[i] - st.SX[i - 1];
    const ey = st.SY[i] - st.SY[i - 1];
    st.SC[i] = st.SC[i - 1] + isqrt(ex * ex + ey * ey);
  }
  st.sN = n;
  return st.SC[n - 1] >= 256;
}

const spacingOf = (st) => {
  const m = st.alg === A_NEST ? 10 + 6 * (st.P - 1) : st.alg === A_HATCH ? 10 + 5 * (st.P - 1) : st.alg === A_DISC ? 12 + 4 * (st.P - 1) : 13 + 4 * (st.P - 1);
  return idiv(st.s8 * m, 10);
};

// ---- the drawings --------------------------------------------------------------

function beginSection(st, oy) {
  st.oy = oy;
  st.secT = 0;
  st.RXL = (PX0 + 1) * 256;
  st.RXR = (PX0 + PW - 1) * 256;
  st.RYT = oy * 256 + 384;
  st.RYB = (oy + PH) * 256 - 384;
  st.alg = (st.alg + 1 + (rnd32() % 3)) & 3;
  st.layer = -1;
  st.nRuns = 0;
  st.runPos = 0;
  st.nPts = 0;
  st.nh = 0;
  if (st.alg === A_HATCH) {
    st.nh = 2 + (rnd32() % 2) + (st.w16 > 150 ? 1 : 0);
    for (let h = 0; h < st.nh; h++) {
      st.HX[h] = (PX0 + 8 + (rnd32() % (PW - 16))) * 256;
      st.HY[h] = (oy + 8 + (rnd32() % (PH - 16))) * 256;
      const r = (6 + (rnd32() % 8)) * 256;
      st.HR2[h] = r * r;
    }
  }
}

function layersWanted(st) {
  if (st.alg === A_NEST || st.alg === A_HATCH) return st.P;
  return Math.max(st.P, st.alg === A_DISC ? 3 : 2);
}

// the warp shared by the lines of one hatch layer
function warpInit(st, LP) {
  LP[L_F1] = 22 + (rnd32() % 14);
  LP[L_PH1] = rnd32() % 1024;
  LP[L_F2] = 40 + (rnd32() % 24);
  LP[L_PH2] = rnd32() % 1024;
  LP[L_FM] = 10 + (rnd32() % 12);
  LP[L_PHM] = rnd32() % 1024;
  LP[L_DM] = 40 + (rnd32() % 88);
  LP[L_AMP] = 0;
}

function startLayer(st) {
  if (st.layer + 1 >= layersWanted(st)) return false;
  st.layer++;
  const k = st.layer;
  const LP = st.LP;
  st.pen = st.P === 1 ? 0 : (st.lastPen + 1) % st.P;
  st.lastPen = st.pen;
  LP[L_CNT] = 0;
  LP[L_SUB] = 0;
  if (st.alg === A_NEST) {
    LP[L_CX] = (PX0 + 14) * 256 + (rnd32() % ((PW - 28) * 256 + 1));
    LP[L_CY] = (st.oy + 12) * 256 + (rnd32() % ((PH - 24) * 256 + 1));
    LP[L_N] = clampi(8 - ((st.w16 * 5) >> 8) + (rnd32() % 2), 3, 8);
    LP[L_A] = rnd32() % 1024;
    LP[L_R] = (3 + (rnd32() % 5)) * 256;
  } else if (st.alg === A_HATCH) {
    LP[L_A] = k === 0 ? rnd32() % 512 : (LP[L_A] + 100 + (rnd32() % 140)) % 512;
    warpInit(st, LP);
    LP[L_CX] = (PX0 + PW / 2) * 256;
    LP[L_CY] = (st.oy + PH / 2) * 256;
    const ca = Math.abs(SIN[(LP[L_A] + 256) & 1023]);
    const sa = Math.abs(SIN[LP[L_A] & 1023]);
    const hu = (((PW / 2) * ca + (PH / 2) * sa) * 256) >> 14;
    const hv = (((PW / 2) * sa + (PH / 2) * ca) * 256) >> 14;
    LP[L_U] = -(hu + 8 * 256) + (rnd32() % spacingOf(st));
    LP[L_U1] = hu + 8 * 256;
    LP[L_HV] = hv + 8 * 256;
  } else if (st.alg === A_DISC) {
    const R = (11 + (rnd32() % 9)) * 256;
    if (k === 0) {
      LP[L_CX] = (PX0 + 16) * 256 + (rnd32() % (24 * 256 + 1));
      LP[L_CY] = (st.oy + 14) * 256 + (rnd32() % (22 * 256 + 1));
    } else {
      const a = rnd32() % 1024;
      const d = idiv(LP[L_R] * (160 + (rnd32() % 100)), 256);
      LP[L_CX] = clampi(LP[L_CX] + ((d * SIN[(a + 256) & 1023]) >> 14), (PX0 + 12) * 256, (PX0 + PW - 12) * 256);
      LP[L_CY] = clampi(LP[L_CY] + ((d * SIN[a]) >> 14), (st.oy + 12) * 256, (st.oy + PH - 12) * 256);
    }
    LP[L_R] = R;
    LP[L_R2] = R * R;
    LP[L_A] = rnd32() % 512;
    warpInit(st, LP);
    LP[L_U] = -R;
    LP[L_U1] = R;
    LP[L_HV] = R + 256;
  } else {
    if (k === 0) {
      LP[L_CX] = (PX0 + 16) * 256 + (rnd32() % (24 * 256 + 1));
      LP[L_CY] = (st.oy + 14) * 256 + (rnd32() % (22 * 256 + 1));
    } else {
      const a = rnd32() % 1024;
      const d = (6 + (rnd32() % 7)) * 256;
      LP[L_CX] = clampi(LP[L_CX] + ((d * SIN[(a + 256) & 1023]) >> 14), (PX0 + 10) * 256, (PX0 + PW - 10) * 256);
      LP[L_CY] = clampi(LP[L_CY] + ((d * SIN[a]) >> 14), (st.oy + 10) * 256, (st.oy + PH - 10) * 256);
    }
    LP[L_A] = rnd32() % 1024;
    LP[L_SPAN] = clampi(960 - ((st.w16 * 400) >> 8) + (rnd32() % 100) - 50, 400, 1000);
    LP[L_SPM] = 256 + (rnd32() % 3) * 20;
    LP[L_R] = (2 + (rnd32() % 6)) * 256;
    LP[L_SGN] = k & 1;
  }
  return true;
}

function genNest(st) {
  const LP = st.LP;
  const N = LP[L_N];
  const R = LP[L_R];
  if ((R * COSPN[N]) >> 14 > 80 * 256 || LP[L_CNT] > 40) return false;
  const rot = LP[L_A];
  for (let i = 0; i < N; i++) {
    const a = (rot + idiv(i * 1024, N)) & 1023;
    st.VX[i] = LP[L_CX] + ((R * SIN[(a + 256) & 1023]) >> 14);
    st.VY[i] = LP[L_CY] + ((R * SIN[a]) >> 14);
  }
  st.VX[N] = st.VX[0];
  st.VY[N] = st.VY[0];
  emitClosed(st, N);
  const sL = spacingOf(st);
  LP[L_R] = R + idiv(sL * 16384, COSPN[N]);
  let tau = idiv(st.w16 * 49 * sL, R * TANPN[N]);
  if (tau > 40) tau = 40;
  LP[L_A] = (rot + tau) & 1023;
  LP[L_CNT]++;
  return true;
}

// a point of a hatch line: u across the lines, v along them
function linePt(st, u, v) {
  const LP = st.LP;
  const A = LP[L_A];
  const m = 256 + ((LP[L_DM] * (SIN[(((v * LP[L_FM]) >> 8) + LP[L_PHM]) & 1023] + 16384)) >> 15);
  const D = ((LP[L_AMP] * SIN[(((v * LP[L_F1]) >> 8) + LP[L_PH1]) & 1023]) >> 14) + (((LP[L_AMP] >> 1) * SIN[(((v * LP[L_F2]) >> 8) + LP[L_PH2]) & 1023]) >> 14);
  const uu = ((u * m) >> 8) + D;
  const ca = SIN[(A + 256) & 1023];
  const sa = SIN[A & 1023];
  st.qx = LP[L_CX] + ((uu * ca - v * sa) >> 14);
  st.qy = LP[L_CY] + ((uu * sa + v * ca) >> 14);
}

function maskIn(st, x, y) {
  if (!inRect(st, x, y)) return false;
  if (st.alg === A_HATCH) {
    for (let h = 0; h < st.nh; h++) {
      const dx = x - st.HX[h];
      const dy = y - st.HY[h];
      if (dx * dx + dy * dy < st.HR2[h]) return false;
    }
    return true;
  }
  const dx = x - st.LP[L_CX];
  const dy = y - st.LP[L_CY];
  return dx * dx + dy * dy <= st.LP[L_R2];
}

// between a v that is inside and one that is not: the inside end after six halvings
function bisect(st, u, vin, vout) {
  for (let i = 0; i < 6; i++) {
    const vm = (vin + vout) >> 1;
    linePt(st, u, vm);
    if (maskIn(st, st.qx, st.qy)) vin = vm;
    else vout = vm;
  }
  return vin;
}

function genHatch(st) {
  const LP = st.LP;
  const u = LP[L_U];
  if (u > LP[L_U1]) return false;
  const sL = spacingOf(st);
  LP[L_U] = u + sL;
  // the warp follows Whirl, slewed so a turn of the knob never lays two lines on top of each other
  const target = (st.w16 * sL * 140) >> 16;
  LP[L_AMP] += clampi(target - LP[L_AMP], -128, 128);
  const hv = LP[L_HV];
  const n = idiv(2 * hv + 767, 768);
  let prevIn = false;
  let vprev = 0;
  st.open = false;
  for (let i = 0; i <= n; i++) {
    const v = -hv + idiv(2 * hv * i, n);
    linePt(st, u, v);
    const inside = maskIn(st, st.qx, st.qy);
    if (inside) {
      if (!prevIn) {
        startRun(st);
        if (i > 0) {
          const vb = bisect(st, u, v, vprev);
          linePt(st, u, vb);
          pushPt(st, st.qx, st.qy);
          linePt(st, u, v);
        }
      }
      pushPt(st, st.qx, st.qy);
    } else if (prevIn) {
      const vb = bisect(st, u, vprev, v);
      linePt(st, u, vb);
      pushPt(st, st.qx, st.qy);
    }
    prevIn = inside;
    vprev = v;
  }
  return true;
}

function genDisc(st) {
  const LP = st.LP;
  if (LP[L_SUB] === 0) {
    LP[L_SUB] = 1;
    const R = LP[L_R];
    const n = Math.max(16, (R * 536) >> 16);
    for (let i = 0; i < n; i++) {
      const a = idiv(i * 1024, n);
      st.VX[i] = LP[L_CX] + ((R * SIN[(a + 256) & 1023]) >> 14);
      st.VY[i] = LP[L_CY] + ((R * SIN[a]) >> 14);
    }
    st.VX[n] = st.VX[0];
    st.VY[n] = st.VY[0];
    emitClosed(st, n);
    return true;
  }
  return genHatch(st);
}

function genMoire(st) {
  const LP = st.LP;
  const r = LP[L_R];
  if (r > 78 * 256 || LP[L_CNT] > 36) return false;
  const span = LP[L_SPAN];
  const a0 = LP[L_A];
  const steps = clampi(idiv(span * r, 125000), 4, 120);
  st.open = false;
  let px = 0;
  let py = 0;
  for (let i = 0; i <= steps; i++) {
    const a = (a0 + idiv(span * i, steps)) & 1023;
    const x = LP[L_CX] + ((r * SIN[(a + 256) & 1023]) >> 14);
    const y = LP[L_CY] + ((r * SIN[a]) >> 14);
    if (i > 0) addSeg(st, px, py, x, y);
    px = x;
    py = y;
  }
  const sL = idiv(spacingOf(st) * LP[L_SPM], 256);
  LP[L_R] = r + sL;
  const tau = (st.w16 * 36) >> 8;
  LP[L_A] = (a0 + (LP[L_SGN] ? 1024 - tau : tau)) & 1023;
  LP[L_CNT]++;
  return true;
}

function gen(st) {
  st.nRuns = 0;
  st.runPos = 0;
  st.nPts = 0;
  st.open = false;
  if (st.alg === A_NEST) return genNest(st);
  if (st.alg === A_HATCH) return genHatch(st);
  if (st.alg === A_DISC) return genDisc(st);
  return genMoire(st);
}

// the next stroke into SX, SY, SC: 1 got one, 2 the new layer needs another pen first, 0 the drawing is done
function nextStroke(st) {
  for (;;) {
    if (st.runPos < st.nRuns) {
      if (popRun(st)) return 1;
      continue;
    }
    if (st.layer >= 0 && gen(st)) continue;
    if (!startLayer(st)) return 0;
    if (st.pen !== st.carried) return 2;
  }
}

// ---- the carriage -----------------------------------------------------------------

function setPath(st, X, Y, C, n, vmax, acc) {
  st.pX = X;
  st.pY = Y;
  st.pC = C;
  st.pN = n;
  st.gseg = 0;
  st.gs = 0;
  st.gv = 0;
  st.gvmax = vmax;
  st.gacc = acc;
  st.gdone = false;
  st.wait = 0;
}

function moveGhost(st) {
  if (st.gdone) return;
  const n = st.pN;
  const C = st.pC;
  const total = C[n - 1] * 256;
  const rem = total - st.gs;
  const dec = idiv(st.gv * st.gv, 2 * st.gacc);
  if (rem <= dec) {
    st.gv -= st.gacc;
    if (st.gv < VMIN) st.gv = VMIN;
  } else if (st.gv < st.gvmax) {
    st.gv += st.gacc;
    if (st.gv > st.gvmax) st.gv = st.gvmax;
  }
  st.gs += st.gv;
  if (st.gs >= total) {
    st.gs = total;
    st.gdone = true;
    st.gv = 0;
    st.gx = st.pX[n - 1] * 256;
    st.gy = st.pY[n - 1] * 256;
    return;
  }
  while (st.gseg < n - 2 && st.gs >= C[st.gseg + 1] * 256) st.gseg++;
  const sl = C[st.gseg + 1] - C[st.gseg];
  if (sl <= 0) {
    st.gx = st.pX[st.gseg + 1] * 256;
    st.gy = st.pY[st.gseg + 1] * 256;
  } else {
    const f = idiv((st.gs - C[st.gseg] * 256) * 256, sl);
    st.gx = st.pX[st.gseg] * 256 + mulsh(st.pX[st.gseg + 1] - st.pX[st.gseg], f, 8);
    st.gy = st.pY[st.gseg] * 256 + mulsh(st.pY[st.gseg + 1] - st.pY[st.gseg], f, 8);
  }
}

function follow(st) {
  st.ux += mulsh(st.gx - st.px, st.KP, 16) - mulsh(st.ux, st.KD, 16);
  st.uy += mulsh(st.gy - st.py, st.KP, 16) - mulsh(st.uy, st.KD, 16);
  st.px += st.ux;
  st.py += st.uy;
}

const slotX = (k) => 46 + 5 * k;

function beginTravel(st, x8, y8, mode) {
  st.TX[0] = st.gx >> 8;
  st.TY[0] = st.gy >> 8;
  st.TX[1] = x8;
  st.TY[1] = y8;
  const dx = x8 - st.TX[0];
  const dy = y8 - st.TY[0];
  st.TC[0] = 0;
  st.TC[1] = isqrt(dx * dx + dy * dy);
  st.mode = mode;
  setPath(st, st.TX, st.TY, st.TC, 2, 43690, 3000);
  if (st.TC[1] < 128) {
    st.gdone = true;
    st.gx = x8 * 256;
    st.gy = y8 * 256;
  }
}

function startDraw(st) {
  st.down = true;
  st.dwell = 0;
  st.mode = M_DRAW;
  const sf = st.alg === A_NEST ? 205 + ((st.w16 * 51) >> 8) : st.alg === A_HATCH ? 174 : st.alg === A_DISC ? 205 : 256 - ((st.w16 * 70) >> 8);
  setPath(st, st.SX, st.SY, st.SC, st.sN, (((st.vdraw * sf) >> 8) * (256 + 50 * (st.P - 1))) >> 8, 2500);
}

function fetchNext(st) {
  st.hx = st.gx >> 8;
  st.hy = st.gy >> 8;
  const r = nextStroke(st);
  if (r === 1) beginTravel(st, st.SX[0], st.SY[0], M_TRAVEL);
  else if (r === 2) beginTravel(st, slotX(st.carried) * 256, st.hy, M_SWAPA);
  else {
    st.mode = M_FEED;
    st.fp = -FEED_WAIT;
  }
}

function tick(st) {
  st.tk++;
  st.secT++;
  st.gl = (st.gl + 11) & 0xffff;
  sweepWet(st);
  const near = Math.abs(st.px - st.gx) < 98304 && Math.abs(st.py - st.gy) < 98304;
  switch (st.mode) {
    case M_TRAVEL:
      moveGhost(st);
      if (st.gdone) {
        st.wait++;
        if ((near && st.wait >= 3) || st.wait > 50) startDraw(st);
      }
      break;
    case M_DRAW:
      moveGhost(st);
      if (st.gdone) {
        st.wait++;
        const end = Math.abs(st.px - st.gx) < 78643 && Math.abs(st.py - st.gy) < 78643 && Math.abs(st.ux) + Math.abs(st.uy) < 3000;
        if ((end && st.wait >= 2) || st.wait > 50) {
          st.down = false;
          fetchNext(st);
        }
      }
      break;
    case M_SWAPA:
    case M_SWAPB:
      moveGhost(st);
      if (st.gdone) {
        st.wait++;
        if ((near && st.wait >= 3) || st.wait > 50) {
          st.mode = st.mode === M_SWAPA ? M_DWELLA : M_DWELLB;
          st.wait = 0;
        }
      }
      break;
    case M_DWELLA:
      st.wait++;
      if (st.wait >= DOCK_TICKS) {
        st.carried = -1;
        beginTravel(st, slotX(st.pen) * 256, st.gy >> 8, M_SWAPB);
      }
      break;
    case M_DWELLB:
      st.wait++;
      if (st.wait >= DOCK_TICKS) {
        st.carried = st.pen;
        fetchNext(st);
      }
      break;
    default: {
      if (st.stage < 3) st.fp = FEED_TICKS;
      else st.fp++;
      if (st.fp > 0) {
        const e = SS[Math.min(256, idiv(st.fp * 256, FEED_TICKS))];
        const rows = (PITCH * e) >> 8;
        while (st.fed < rows) {
          clearRow(st, st.scroll & 127);
          st.scroll++;
          st.fed++;
        }
      }
      if (st.fp >= FEED_TICKS) {
        st.fed = 0;
        if (st.stage < 2) st.stage++;
        beginSection(st, PY_CUR);
        fetchNext(st);
      }
    }
  }
  follow(st);
  if ((st.tk & 1) === 0) {
    st.HIX[st.hi] = st.px;
    st.HIY[st.hi] = st.py;
    st.hi = (st.hi + 1) & 7;
  }
  if (st.down) {
    const sp = Math.abs(st.ux) + Math.abs(st.uy);
    if (sp < SLOWV) {
      if (st.dwell < 255) st.dwell++;
    } else st.dwell = 0;
    if (st.stage > 0 || st.py >= 104 * 65536) stamp(st, st.px >> 8, st.py >> 8, st.pen, clampi((st.dwell - 5) >> 2, 0, 3), 255);
  }
}

// ---- the opening: the machine run ahead --------------------------------------------

// Three drawings hang on the paper at the start because the machine has already drawn two and
// part of a third: ticks run in lumps of 500 an update, feeds instantly, until the third has been
// drawing for 11.5 s with the pen down mid-stroke in the middle of the plate. That is a rule and
// not a draw from the random stream, so every start is the same kind of picture, and since a
// drawing takes 18 s at the least the next feed is always more than 6 s away. The first drawing
// is only wanted where it still shows after two feeds, its last rows, so its ink is laid only
// there.
function runAhead(st) {
  for (let i = 0; i < 500; i++) {
    tick(st);
    if (st.stage === 2 && st.down && st.mode === M_DRAW && !st.gdone) {
      const inBand = st.py >= (PY_CUR + 4) * 65536 && st.py <= (PY_CUR + 40) * 65536;
      if (st.secT >= 1380 && (inBand || st.secT >= 1800)) {
        st.stage = 3;
        return;
      }
    }
  }
}

function begin(st) {
  st.ready = true;
  for (let i = 0; i < W * 128; i++) {
    st.paper[i] = 0;
    st.wet[i] = 0;
  }
  st.scroll = 0;
  st.sweep = 0;
  st.alg = rnd32() % 4;
  st.lastPen = 0;
  st.carried = 0;
  st.pen = 0;
  st.stage = 0;
  st.acc = 0;
  st.gx = (PX0 + PW / 2) * 65536;
  st.gy = (PY_CUR + PH - 6) * 65536;
  st.px = st.gx;
  st.py = st.gy;
  st.down = false;
  beginSection(st, PY_CUR);
  fetchNext(st);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 1];
  st.w16 = clampi(Math.floor(kv[0] * 256 + 0.5), 0, 256);
  const hq = clampi(Math.floor(kv[1] * 64 + 0.5), 0, 256);
  const iq = clampi(Math.floor(kv[2] * 65536), 0, 65536);
  st.s8 = Math.max(2048 - ((hq * 4915) >> 10), 819 + ((iq * 560) >> 16));
  st.P = clampi(Math.floor(kv[3] + 0.5), 1, 4);
  const om = 9728 - ((iq * 7000) >> 16);
  const ze = 256 - ((iq * 140) >> 16);
  st.KP = idiv(om * om, 14400);
  st.KD = idiv(ze * om, 60);
  const f8 = clampi(idiv((2048 - st.s8) * 256, 1229), 0, 256);
  st.vdraw = idiv((3584 + 18 * f8) * 256, 120);
  if (!st.ready) begin(st);
  if (st.stage < 3) {
    runAhead(st);
    return;
  }
  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= TICK_US && steps < MAX_STEPS) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

// ---- the picture --------------------------------------------------------------------

let CR = 0;
let CG = 0;
let CB = 0;
// the colour of the paper at one LED
function baseColor(st, x, y) {
  const row = ((y + st.scroll) & 127) * 64;
  const b = st.paper[row + x];
  if (b === 0) {
    CR = PAPER[0];
    CG = PAPER[1];
    CB = PAPER[2];
    return;
  }
  const k = (((b >> 4) * 16 + (b & 15)) * 16 + (st.wet[row + x] >> 4)) * 3;
  const g = (GLINT[(((x * 2 + y * 3) * 32 - st.gl) >> 5) & 511] * GAIN[y]) >> 8;
  CR = Math.min(255, (INK[k] * g) >> 8);
  CG = Math.min(255, (INK[k + 1] * g) >> 8);
  CB = Math.min(255, (INK[k + 2] * g) >> 8);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const paper = st.paper;
  const wet = st.wet;
  const sc = st.scroll;
  for (let y = 0; y < H; y++) {
    const row = ((y + sc) & 127) * 64;
    const g = GAIN[y];
    for (let x = 0; x < W; x++) {
      const b = paper[row + x];
      if (b === 0) {
        display.setPixel(x, y, PAPER[0], PAPER[1], PAPER[2]);
        continue;
      }
      const k = (((b >> 4) * 16 + (b & 15)) * 16 + (wet[row + x] >> 4)) * 3;
      const f = (GLINT[(((x * 2 + y * 3) * 32 - st.gl) >> 5) & 511] * g) >> 8;
      display.setPixel(x, y, Math.min(255, (INK[k] * f) >> 8), Math.min(255, (INK[k + 1] * f) >> 8), Math.min(255, (INK[k + 2] * f) >> 8));
    }
  }
  if (st.stage < 3) return;
  drawMachine(display, st);
}

const BAR = [[180, 192, 208], [140, 152, 168], [100, 110, 126], [60, 68, 82]];

function put(display, x, y, r, g, b) {
  if (x >= 0 && x < W && y >= 0 && y < H) display.setPixel(x, y, r, g, b);
}

function drawMachine(display, st) {
  const tx = (st.px + 32768) >> 16;
  const ty = st.py >> 16;
  const down = st.down;
  const pen = st.carried;
  // the faint trail of a lifted pen
  if (!down && st.mode === M_TRAVEL && pen >= 0) {
    for (let i = 1; i <= 6; i++) {
      const hx = (st.HIX[(st.hi - i) & 7] + 32768) >> 16;
      const hy = st.HIY[(st.hi - i) & 7] >> 16;
      if (hx < 0 || hx >= W || hy < 0 || hy >= H) continue;
      baseColor(st, hx, hy);
      const a = 70 - i * 10;
      put(display, hx, hy, Math.min(255, CR + ((DRY[pen * 3] * a) >> 8)), Math.min(255, CG + ((DRY[pen * 3 + 1] * a) >> 8)), Math.min(255, CB + ((DRY[pen * 3 + 2] * a) >> 8)));
    }
  }
  // the halo of a pen that is down
  if (down && pen >= 0) {
    const px8 = st.px >> 8;
    const py8 = st.py >> 8;
    for (let yy = ty - 3; yy <= ty + 3; yy++)
      for (let xx = tx - 3; xx <= tx + 3; xx++) {
        if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
        const dx = xx * 256 + 128 - px8;
        const dy = yy * 256 + 128 - py8;
        const gl = 256 - ((dx * dx + dy * dy) >> 11);
        if (gl <= 0) continue;
        baseColor(st, xx, yy);
        put(display, xx, yy, Math.min(255, CR + ((WETC[pen * 3] * gl * 60) >> 16)), Math.min(255, CG + ((WETC[pen * 3 + 1] * gl * 60) >> 16)), Math.min(255, CB + ((WETC[pen * 3 + 2] * gl * 60) >> 16)));
      }
  }
  // the gantry bar, with the pen rack at its right end
  for (let r = 0; r < 4; r++) {
    const y = ty - 9 + r;
    if (y < 0 || y >= H) continue;
    for (let x = 0; x < W; x++) {
      if (x >= 44) display.setPixel(x, y, (BAR[r][0] * 5) >> 3, (BAR[r][1] * 5) >> 3, (BAR[r][2] * 5) >> 3);
      else display.setPixel(x, y, BAR[r][0], BAR[r][1], BAR[r][2]);
    }
  }
  for (let k = 0; k < 4; k++) {
    const sx = slotX(k);
    for (let r = 0; r < 2; r++)
      for (let c = -1; c <= 1; c++) {
        if (st.carried === k) put(display, sx + c, ty - 8 + r, 26, 30, 40);
        else {
          const s = k < st.P ? 256 : 70;
          put(display, sx + c, ty - 8 + r, (WETC[k * 3] * s) >> 8, (WETC[k * 3 + 1] * s) >> 8, (WETC[k * 3 + 2] * s) >> 8);
        }
      }
  }
  // the carriage and the pen
  for (let r = 0; r < 7; r++)
    for (let c = -3; c <= 3; c++) {
      if (r === 0) put(display, tx + c, ty - 10, 120, 134, 154);
      else put(display, tx + c, ty - 10 + r, 46, 54, 70);
    }
  if (pen >= 0) {
    for (let r = 0; r < 2; r++)
      for (let c = -1; c <= 1; c++) put(display, tx + c, ty - 8 + r, WETC[pen * 3], WETC[pen * 3 + 1], WETC[pen * 3 + 2]);
    const top = down ? ty - 3 : ty - 4;
    const bot = down ? ty - 1 : ty - 2;
    for (let y = top; y <= bot; y++)
      for (let c = -1; c <= 0; c++) put(display, tx + c, y, DRY[pen * 3] + ((255 - DRY[pen * 3]) >> 1), DRY[pen * 3 + 1] + ((255 - DRY[pen * 3 + 1]) >> 1), DRY[pen * 3 + 2] + ((255 - DRY[pen * 3 + 2]) >> 1));
  }
}
