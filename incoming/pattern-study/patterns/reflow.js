// ===== Patternflow pattern =====
// Title:   Reflow
// Family:  circuit
// Idea:    Parts set down a little crooked on a board ride up through an oven, and where the solder paste under them melts it pulls each one square onto its pads in a blink, unless one end melts long before the other and the pull stands the part up on that end.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 579, after the self-alignment and tombstoning of surface-mount parts in reflow soldering
// Round:   579
// ===============================
// @matrix 64x128
// @knobs Ramp=-1..1, Parts=0..4, Belt=-1..1, Flux=-1..1
//
// Knob 1: Ramp. How the oven heats. At -1 a long soak just under the melting point and a gentle peak high up the panel: both ends of a part melt within a moment of each other and every part settles. At the opening the paste melts about the middle of the panel and now and then a small part on a copper pour stands up. At 1 a short soak and a steep, hot spike low down: the ends melt far apart, parts stand up on end and solder spits balls.
// Knob 2: Parts. How close we look and how full the boards are: 0 a few large parts, cans, chips and lamps, seen big; 2 at the opening; 4 boards crowded with small resistors and capacitors.
// Knob 3: Belt. How fast the boards ride through. At -1 under two LEDs a second: the paste melts low on the panel, every pad has time to catch up and a board that sits long over a steep peak comes out browned. At the opening three. At 1 over five: the pads lag the air, the paste melts high up near the fans and some parts are still settling as they leave.
// Knob 4: Flux. How well the solder wets. At -1 none: the solder sets dull and grey, pulls the parts only part of the way square and spits little balls round the joints. At the opening a thin smoke off the pads as they melt and a little amber round each joint. At 1 plenty: it pulls hard and fast, leaves amber pools round every part, and boils off in a smoke that rises up the oven and glows in the heaters.
//
// The oven. A board rides up the panel on two chains at three LEDs a second. The oven's air is
// hot at the bottom of the panel, hotter about the middle where the heaters glow, and cool at the
// top where the fans are. Every pad carries its own temperature that follows the air with a lag:
// a small pad on its own catches up in about three seconds, a pad on a copper pour or under a big
// part in five or more. When a pad passes 217 degrees its paste melts, and when it cools under
// that in the fans it sets.
//
// The pull. Molten solder pulls a part toward the middle of its pads and square to them, as a
// spring with a little bounce, in a quarter of a second. A part only some of whose pads have
// melted is pulled by that share. A small chip with one end molten and the other still solid is
// pulled by that end alone; if the other end stays solid long enough, the pull lifts the part
// about the molten end and stands it upright on it, a tombstone.
//
// The smoke and the heat. Flux boils off a pad between 185 degrees and just past the melt. The
// smoke is kept in cells of four by four LEDs: it rises faster than the belt, swings in the
// draught and thins out, quickest at the fans. Thirteen heater rods cross the oven's roof ten rows
// apart; how hot each glows follows the air under it, and its reflection lies across the glossy
// mask and the solder without moving while the boards slide under it. Board rows over 240 degrees
// keep count of the heat, and brown by it.
//
// The device twin, reflow.h, draws the same frames: every number is an integer, the sine table is
// built from integers, the clock counts 60 ticks a second and the one random generator is a
// xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const RING = 256; // rows of board kept, a ring
const BELT = 13; // the belt at the opening, 1/256 LED a tick: 3.05 LEDs a second
const WARM = (H + 40) << 8; // belt run before the first frame, so boards fill the panel
const MAXP = 96; // parts alive at once
const MAXJ = 8; // pads a part
const TL = 217 * 16; // the paste melts, 1/16 degree
const SETS = TL - 48; // and sets again 3 degrees under it
const X0 = 3, X1 = 60; // the board's edges, columns
const SCL = [344, 296, 256, 216, 184]; // how near we look, by the Parts knob, 1/256
const DEN = [9, 13, 19, 27, 38]; // parts tried per 64 rows, by the Parts knob
// the kinds of part: resistor, capacitor, SOT-23, SOIC-8, can, 5050 lamp
const MIX = [
  [3, 3, 2, 3, 3, 2],
  [4, 4, 2, 2, 2, 2],
  [6, 5, 2, 2, 1, 1],
  [7, 6, 2, 1, 1, 1],
  [8, 7, 2, 1, 0, 1],
];
// sizes in 1/16 LED: the body's half length along the part and half width across it,
// the end caps of a chip, how many pads, and the thermal pull of each pad (1/4096 a tick)
const BHL = [80, 80, 46, 78, 100, 80];
const BHW = [40, 40, 26, 56, 100, 80];
const CAP = [26, 30, 0, 0, 0, 0];
const NJ = [2, 2, 3, 8, 2, 4];
// how far body and leads reach along and across the part, 1/16 LED
const RU = [80, 80, 46, 78, 120, 92];
const RV = [40, 40, 50, 84, 100, 80];
const KJ = [30, 28, 26, 18, 12, 16];
// pads: centre along and across the part, half sizes; and the lead each one takes
const PAD = [
  // u, v, hu, hv, lead u, lead v, lead hu, lead hv
  [[-90, 0, 26, 46, 0, 0, 0, 0], [90, 0, 26, 46, 0, 0, 0, 0]],
  [[-90, 0, 26, 46, 0, 0, 0, 0], [90, 0, 26, 46, 0, 0, 0, 0]],
  [[-30, 46, 14, 18, -30, 38, 8, 12], [30, 46, 14, 18, 30, 38, 8, 12], [0, -46, 14, 18, 0, -38, 8, 12]],
  [
    [-54, 84, 13, 22, -54, 70, 8, 14], [-18, 84, 13, 22, -18, 70, 8, 14],
    [18, 84, 13, 22, 18, 70, 8, 14], [54, 84, 13, 22, 54, 70, 8, 14],
    [-54, -84, 13, 22, -54, -70, 8, 14], [-18, -84, 13, 22, -18, -70, 8, 14],
    [18, -84, 13, 22, 18, -70, 8, 14], [54, -84, 13, 22, 54, -70, 8, 14],
  ],
  [[-112, 0, 30, 34, -106, 0, 14, 14], [112, 0, 30, 34, 106, 0, 14, 14]],
  [[-90, -48, 18, 20, -84, -48, 8, 10], [90, -48, 18, 20, 84, -48, 8, 10], [-90, 48, 18, 20, -84, 48, 8, 10], [90, 48, 18, 20, 84, 48, 8, 10]],
];
// the boards: solder mask, and the same over copper
const MASK = [
  [22, 92, 46, 40, 128, 62],
  [22, 22, 26, 36, 38, 44],
  [18, 44, 118, 34, 70, 150],
  [128, 22, 20, 158, 44, 36],
  [66, 26, 98, 92, 48, 128],
];
const MASKW = [9, 5, 3, 2, 2];
const FW = 16, FH = 32; // the fumes, kept in cells of four by four LEDs
const FCAP = 1 << 22; // a cell's fumes, as thick as they need to be
const FTH = 4 << 13; // and as thin as they show
const SCORCH = 240 * 16; // above this the board slowly browns
const NROD = 13, ROD0 = 4; // heater rods across the oven's roof, every ten rows from row 4
const RW = [256, 200, 96, 30, 8, 0]; // a rod's reflection, by rows from it
const FIN = [
  [196, 160, 92],
  [184, 184, 190],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinF = (a) => SN[(a >> 4) & 4095];
const cosF = (a) => SN[((a >> 4) + 1024) & 4095];

const INV = [0, 256, 128, 85, 64, 51, 43, 37, 32];

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a hash for grain and shimmer, the same in the twin
function hash(x, y, t) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(t, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 255;
}

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1,
    sc: 0, genR: 0, b0: 0, b1: 0, ni: 2, rv: 0, bv: 0, belt: BELT, fv: 0, cur: -1,
    ring: new Uint8Array(RING * W), rb: new Uint8Array(RING),
    OV: new Int32Array(H), LR: new Int32Array(H), LG: new Int32Array(H), LB: new Int32Array(H),
    RG: new Int32Array(NROD), AR: new Int32Array(H), AG: new Int32Array(H), AB: new Int32Array(H),
    dz: new Int32Array(RING), FM: new Int32Array(FW * FH), LIVE: new Uint8Array(FW * FH), LROW: new Uint8Array(FH), rm: new Uint16Array(RING), PAL: new Uint8Array(14 * 3),
    on: new Uint8Array(MAXP), ty: new Uint8Array(MAXP), st: new Uint8Array(MAXP),
    x: new Int32Array(MAXP), y: new Int32Array(MAXP), a: new Int32Array(MAXP),
    vx: new Int32Array(MAXP), vy: new Int32Array(MAXP), va: new Int32Array(MAXP),
    tx: new Int32Array(MAXP), ty2: new Int32Array(MAXP), ta: new Int32Array(MAXP),
    ps: new Int32Array(MAXP), lag: new Int32Array(MAXP), lf: new Int32Array(MAXP), piv: new Int32Array(MAXP),
    pr: new Int32Array(MAXP), ox: new Int32Array(MAXP), oy: new Int32Array(MAXP),
    jT: new Int32Array(MAXP * MAXJ), jk: new Int32Array(MAXP * MAXJ), jm: new Uint8Array(MAXP * MAXJ),
    jw: new Int32Array(MAXP * MAXJ), jr: new Int32Array(MAXP * MAXJ),
    kx0: new Int32Array(48), kx1: new Int32Array(48), ky0: new Int32Array(48), ky1: new Int32Array(48),
    px0: new Int32Array(3), px1: new Int32Array(3), py0: new Int32Array(3), py1: new Int32Array(3),
    FB: new Uint8Array(W * H * 3),
  };
}

// ---- the oven ----

// the air up the panel, by the Ramp knob: control points from the bottom row up, between a
// gentle profile (rv -256) and a steep one (rv 256); y is the panel row, T whole degrees
const GY = [127, 96, 64, 52, 40, 30, 16, 0];
const GT = [192, 200, 206, 214, 238, 236, 150, 70];
const SY = [127, 110, 96, 84, 72, 62, 40, 0];
const ST = [168, 182, 190, 230, 262, 250, 160, 70];

function oven(s) {
  const u = s.rv + 256; // 0 to 512
  const py = new Int32Array(8), pt = new Int32Array(8);
  for (let i = 0; i < 8; i++) {
    py[i] = GY[i] + (((SY[i] - GY[i]) * u) >> 9);
    pt[i] = (GT[i] << 4) + ((((ST[i] - GT[i]) << 4) * u) >> 9);
  }
  let k = 0;
  for (let y = H - 1; y >= 0; y--) {
    while (k < 6 && y < py[k + 1]) k++;
    const y0 = py[k], y1 = py[k + 1];
    const d = y0 - y1;
    const f = d > 0 ? (((y0 - y) << 8) / d) | 0 : 256;
    s.OV[y] = pt[k] + (((pt[k + 1] - pt[k]) * f) >> 8);
    // the light: warm where the air is hot, the heaters glowing above the peak, cool at the fans
    let h = ((s.OV[y] - 120 * 16) << 8) / (150 * 16) | 0;
    if (h < 0) h = 0;
    if (h > 256) h = 256;
    let g = (s.OV[y] - 200 * 16) * 2;
    if (g < 0) g = 0;
    g >>= 4; // up to about 120
    s.LR[y] = 150 + ((h * 108) >> 8) + g;
    s.LG[y] = 168 + ((h * 12) >> 8) + (g >> 1);
    s.LB[y] = 190 - ((h * 102) >> 8);
  }
  // how hot each heater rod glows: dark over the fans, orange over the peak
  for (let i = 0; i < NROD; i++) {
    let g = ((s.OV[ROD0 + i * 10] - 2800) / 9) | 0;
    if (g < 0) g = 0;
    if (g > 150) g = 150;
    s.RG[i] = g;
  }
}

// ---- the boards ----

function pickMask(s) {
  let r = rndi(s, 21);
  for (let i = 0; i < 5; i++) {
    if (r < MASKW[i]) return i;
    r -= MASKW[i];
  }
  return 0;
}

// the codes a row holds are kept as bits, so a row's palette mixes only the colours it needs
function put(s, x, R, code) {
  if (x < 0 || x >= W) return;
  s.ring[(R & (RING - 1)) * W + x] = code;
  s.rm[R & (RING - 1)] |= 1 << code;
}

// a filled box of board in rows and columns, only over the codes below `over`
function box(s, x0, x1, r0, r1, code, over) {
  if (x0 < X0 + 1) x0 = X0 + 1;
  if (x1 > X1 - 1) x1 = X1 - 1;
  for (let r = r0; r <= r1; r++) {
    const o = (r & (RING - 1)) * W;
    for (let x = x0; x <= x1; x++) if (s.ring[o + x] < over) s.ring[o + x] = code;
    s.rm[r & (RING - 1)] |= 1 << code;
  }
}

function via(s, cx, R) {
  for (let dy = -2; dy <= 1; dy++)
    for (let dx = -2; dx <= 1; dx++) {
      const ex = dx < 0 ? -dx - 1 : dx, ey = dy < 0 ? -dy - 1 : dy;
      if (ex + ey > 1 && ex === 1 && ey === 1) continue;
      if (cx + dx <= X0 || cx + dx >= X1) continue;
      put(s, cx + dx, R + dy, ex === 0 && ey === 0 ? 5 : 4);
    }
}

function genBoard(s) {
  const R = s.genR;
  const gap = 10 + rndi(s, 12);
  const L = 62 + rndi(s, 44);
  const m = pickMask(s);
  const fin = rndi(s, 10) < 7 ? 0 : 1;
  const style = 1 + m + fin * 8;
  for (let r = R; r < R + gap + L; r++) {
    const rr = r & (RING - 1);
    const board = r >= R + gap;
    s.rb[rr] = board ? style : 0;
    s.dz[rr] = 0;
    s.rm[rr] = board ? 0x142 : 0x101;
    const o = rr * W;
    for (let x = 0; x < W; x++) {
      let c = 0;
      if (x < X0 || x > X1) c = 8;
      else if (board) c = x === X0 || x === X1 || r === R + gap || r === R + gap + L - 1 ? 6 : 1;
      s.ring[o + x] = c;
    }
  }
  const B0 = R + gap, B1 = B0 + L;
  s.b0 = B0;
  s.b1 = B1;
  // copper pours under the mask
  const np = rndi(s, 3);
  for (let i = 0; i < 3; i++) s.px0[i] = s.px1[i] = s.py0[i] = s.py1[i] = 0;
  for (let i = 0; i < np; i++) {
    const w = 12 + rndi(s, 26), h = 10 + rndi(s, 22);
    const x0 = X0 + 2 + rndi(s, X1 - X0 - 3 - w > 1 ? X1 - X0 - 3 - w : 1);
    const r0 = B0 + 3 + rndi(s, L - 6 - h > 1 ? L - 6 - h : 1);
    s.px0[i] = x0;
    s.px1[i] = x0 + w;
    s.py0[i] = r0;
    s.py1[i] = r0 + h;
    box(s, x0, x0 + w, r0, r0 + h, 2, 2);
  }
  // traces running the length of the board
  const nt = 2 + rndi(s, 4);
  for (let i = 0; i < nt; i++) {
    const x = X0 + 3 + rndi(s, X1 - X0 - 6);
    const r0 = B0 + 2 + rndi(s, L >> 1), r1 = r0 + 8 + rndi(s, L >> 1);
    box(s, x, x + 1, r0, r1 < B1 - 3 ? r1 : B1 - 3, 2, 2);
    via(s, x + 1, r0);
  }
  // mounting holes in two corners and two fiducials
  const cr = rndi(s, 4);
  for (let i = 0; i < 2; i++) {
    const c = (cr + i * 2) & 3;
    const hx = c & 1 ? X1 - 5 : X0 + 5, hr = c & 2 ? B1 - 6 : B0 + 5;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const d = dx * dx + dy * dy;
        if (d <= 10) put(s, hx + dx, hr + dy, d <= 4 ? 11 : 10);
      }
  }
  for (let i = 0; i < 2; i++) {
    const fx = i ? X1 - 9 - rndi(s, 6) : X0 + 9 + rndi(s, 6), fr = i ? B0 + 4 + rndi(s, 4) : B1 - 5 - rndi(s, 4);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const d = dx * dx + dy * dy;
        if (d <= 5) put(s, fx + dx, fr + dy, d <= 1 ? 3 : 9);
      }
  }
  // parts
  const sc = SCL[s.ni];
  const tries = ((L * DEN[s.ni]) >> 6) + 2;
  const mix = MIX[s.ni];
  let wsum = 0;
  for (let i = 0; i < 6; i++) wsum += mix[i];
  let nk = 0;
  const bx = rndi(s, 181) - 90, by = rndi(s, 181) - 90; // the stencil's offset on this board, 1/256 LED
  for (let t = 0; t < tries * 8 && nk < 48; t++) {
    let r = rndi(s, wsum), ty = 0;
    while (r >= mix[ty]) {
      r -= mix[ty];
      ty++;
    }
    const o = rndi(s, 2);
    // the part with its pads, half extents in 1/256 LED along the board
    let eu = BHL[ty], ev = BHW[ty];
    const pads = PAD[ty];
    for (let j = 0; j < NJ[ty]; j++) {
      const p = pads[j];
      const au = (p[0] < 0 ? -p[0] : p[0]) + p[2], av = (p[1] < 0 ? -p[1] : p[1]) + p[3];
      if (au > eu) eu = au;
      if (av > ev) ev = av;
    }
    eu = ((eu * sc) >> 4) + 256;
    ev = ((ev * sc) >> 4) + 256;
    const ex = o ? ev : eu, ey = o ? eu : ev;
    const lo = ((X0 + 2) << 8) + ex, hi = ((X1 - 1) << 8) - ex;
    const top = ((B0 + 3) << 8) + ey, bot = ((B1 - 3) << 8) - ey;
    if (hi <= lo || bot <= top) continue;
    const cx = (((lo >> 8) + (((rnd(s) >>> 16) * ((hi - lo) >> 8)) >>> 16)) << 8) + 128;
    const cy = (((top >> 8) + (((rnd(s) >>> 16) * ((bot - top) >> 8)) >>> 16)) << 8) + 128;
    const kx0 = cx - ex, kx1 = cx + ex, ky0 = cy - ey, ky1 = cy + ey;
    let hit = 0;
    for (let k = 0; k < nk; k++)
      if (kx0 < s.kx1[k] && kx1 > s.kx0[k] && ky0 < s.ky1[k] && ky1 > s.ky0[k]) {
        hit = 1;
        break;
      }
    if (hit) continue;
    let p = -1;
    for (let i = 0; i < MAXP; i++)
      if (!s.on[i]) {
        p = i;
        break;
      }
    if (p < 0) break;
    s.kx0[nk] = kx0;
    s.kx1[nk] = kx1;
    s.ky0[nk] = ky0;
    s.ky1[nk] = ky1;
    nk++;
    part(s, p, ty, o, cx, cy, sc, bx, by);
  }
  s.genR = B1;
}

// a part set down on its pads, a little off
function part(s, p, ty, o, cx, cy, sc, bx, by) {
  s.on[p] = 1;
  s.ty[p] = ty;
  s.st[p] = 0;
  s.ps[p] = sc;
  s.tx[p] = cx;
  s.ty2[p] = cy;
  s.ta[p] = o * 16384;
  s.pr[p] = rnd(s) & 0xffff;
  s.ox[p] = bx;
  s.oy[p] = by;
  const big = rndi(s, 100) < 12;
  const sp = big ? 520 : 300, sa = big ? 4400 : 2400;
  s.x[p] = cx + rndi(s, 2 * sp + 1) - sp;
  s.y[p] = cy + rndi(s, 2 * sp + 1) - sp;
  s.a[p] = s.ta[p] + rndi(s, 2 * sa + 1) - sa;
  s.vx[p] = s.vy[p] = s.va[p] = 0;
  s.lag[p] = 0;
  s.lf[p] = 0;
  s.piv[p] = 0;
  const pads = PAD[ty];
  const c = o ? 0 : 1, sn = o ? 1 : 0; // the part's axes on the board: u along x, or along y
  for (let j = 0; j < MAXJ; j++) {
    const q = p * MAXJ + j;
    s.jm[q] = 0;
    s.jw[q] = 0;
    s.jT[q] = 0;
    s.jk[q] = 0;
    s.jr[q] = 0;
    if (j >= NJ[ty]) continue;
    const pd = pads[j];
    const pu = (pd[0] * sc) >> 4, pv = (pd[1] * sc) >> 4;
    const hu = (pd[2] * sc) >> 4, hv = (pd[3] * sc) >> 4;
    const pcx = cx + pu * c - pv * sn, pcy = cy + pu * sn + pv * c;
    const hx = o ? hv : hu, hy = o ? hu : hv;
    // the pad into the board, and whether it sits on a pour
    const x0 = (pcx - hx + 128) >> 8, x1 = (pcx + hx - 129) >> 8;
    const r0 = (pcy - hy + 128) >> 8, r1 = (pcy + hy - 129) >> 8;
    let pour = 0;
    for (let i = 0; i < 3; i++)
      if (s.px1[i] > s.px0[i] && (pcx >> 8) >= s.px0[i] && (pcx >> 8) <= s.px1[i] && (pcy >> 8) >= s.py0[i] && (pcy >> 8) <= s.py1[i]) pour = 1;
    if (!pour && ty !== 3) {
      // a short trace out from the pad and a via at its end
      const dir = ty === 2 ? 1 : 0; // the legs of a SOT-23 stand out across it, the rest along
      let sg = (dir ? pv : pu) < 0 ? -1 : 1;
      if (dir && o) sg = -sg; // across a turned part runs against x
      const len = 3 + rndi(s, 5);
      const ax = dir ? (o ? 1 : 0) : o ? 0 : 1; // 1 when the trace runs along x
      const ex0 = (pcx >> 8), ey0 = (pcy >> 8);
      for (let k = 0; k < len + 3; k++) {
        const tx = ax ? ex0 + sg * k : ex0, tr = ax ? ey0 : ey0 + sg * k;
        if (tx <= X0 + 1 || tx >= X1 - 1 || tr <= s.b0 || tr >= s.b1 - 2) break; // the copper stays on the board
        box(s, tx, tx + (ax ? 0 : 1), tr, tr + (ax ? 1 : 0), 2, 2);
      }
      const vx = ax ? ex0 + sg * (len + 3) : ex0, vr = ax ? ey0 : ey0 + sg * (len + 3);
      if (vx > X0 + 2 && vx < X1 - 2 && vr >= s.b0 + 3 && vr <= s.b1 - 3 && (rnd(s) & 3) === 0) via(s, vx, vr);
    }
    for (let r = r0; r <= r1; r++) for (let x = x0; x <= x1; x++) if (x > X0 && x < X1) put(s, x, r, 3);
    s.jk[q] = pour ? (KJ[ty] * 190) >> 8 : KJ[ty];
    s.jT[q] = 150 * 16 + rndi(s, 160);
    s.jr[q] = rnd(s) & 0xffffff;
  }
}

// ---- a tick ----

function airAt(s, ys) {
  if (ys < 0) return s.OV[0];
  if (ys < H) return s.OV[ys];
  let t = s.OV[H - 1] - ((ys - H + 1) << 3);
  return t < 2000 ? 2000 : t;
}

function tick(s) {
  s.T++;
  s.sc += s.belt;
  const so = s.sc >> 8;
  while (s.genR <= so + H + 2) genBoard(s);
  // the pull of molten solder: paste, then flux
  const wf = 110 + (((s.fv + 256) * 146) >> 9);
  const pull = (22 * wf) >> 8;
  // how far a part gets toward square before the solder sets: not far at all with no flux
  const reach = s.fv >= 0 ? 240 + (s.fv >> 4) : 240 + ((s.fv * 170) >> 8);
  // how long one end has to pull alone to lift the part: less with a steep ramp or more flux
  let tsb = 34 - (s.rv >> 3) - (s.fv >> 5);
  if (tsb < 4) tsb = 4;
  // the flux boils off the pads between soak and peak, more of it with the Flux knob
  const ff = ((s.fv + 256) * (s.fv + 256)) >> 9;
  const em = (ff * ff * ff) >> 9;
  for (let p = 0; p < MAXP; p++) {
    if (!s.on[p]) continue;
    const ys = (s.y[p] >> 8) - so;
    if (ys < -24) {
      s.on[p] = 0;
      continue;
    }
    const ty = s.ty[p];
    const nj = NJ[ty];
    let nm = 0, nc = 0, first = -1;
    for (let j = 0; j < nj; j++) {
      const q = p * MAXJ + j;
      const pd = PAD[ty][j];
      const sc = s.ps[p];
      const o = s.ta[p] ? 1 : 0;
      const pu = (pd[0] * sc) >> 4, pv = (pd[1] * sc) >> 4;
      // a pad leading up the oven meets hotter air a little before the trailing one
      const pcy = s.ty2[p] + ((o ? pu : pv) >> 2);
      const air = airAt(s, (pcy >> 8) - so);
      s.jT[q] += ((air - s.jT[q]) * s.jk[q]) >> 12;
      if (em && s.jT[q] > 185 * 16 && s.jT[q] < TL + 12 * 16) {
        const fx = (s.tx[p] + (o ? -pv : pu)) >> 10, fy = ((pcy >> 8) - so) >> 2;
        if (fx >= 0 && fx < FW && fy >= 0 && fy < FH) {
          const i = fy * FW + fx;
          s.FM[i] = s.FM[i] + em > FCAP ? FCAP : s.FM[i] + em;
        }
      }
      const m = s.jm[q];
      if (s.jT[q] >= TL) {
        if (m !== 1) s.jm[q] = 1;
      } else if (m === 1 && s.jT[q] < SETS) s.jm[q] = 2;
      if (s.jm[q] === 1) {
        nm++;
        if (first < 0) first = j;
        if (s.jw[q] < 256) s.jw[q] += 16;
      } else if (s.jm[q] === 0) nc++;
    }
    const st = s.st[p];
    if (st >= 4) continue;
    if (st <= 1 && ty <= 1) {
      // a chip with one end molten and the other still solid
      if (nm === 1 && nc === 1) {
        s.lag[p]++;
        if (s.lag[p] > tsb + (s.pr[p] & 127)) {
          s.st[p] = 2;
          s.piv[p] = first === 0 ? -1 : 1;
        }
      } else s.lag[p] = 0;
    }
    let f = 0;
    if (s.st[p] >= 2) f = pull;
    else if (nm > 0) {
      f = (nm * pull * INV[nj]) >> 8;
      s.st[p] = 1;
    }
    if (s.st[p] === 2) {
      s.lf[p] += 4 + (s.lf[p] >> 3);
      if (s.lf[p] >= 256) {
        s.lf[p] = 256;
        s.st[p] = 3;
      }
    }
    if (f > 0) {
      // toward square, as far as the paste and flux take it
      const gx = s.x[p] + (((s.tx[p] - s.x[p]) * reach) >> 8);
      const gy = s.y[p] + (((s.ty2[p] - s.y[p]) * reach) >> 8);
      const ga = s.a[p] + (((s.ta[p] - s.a[p]) * reach) >> 8);
      s.vx[p] += ((gx - s.x[p]) * f) >> 8;
      s.vy[p] += ((gy - s.y[p]) * f) >> 8;
      s.va[p] += ((ga - s.a[p]) * f) >> 8;
      s.vx[p] -= (s.vx[p] * 40 + 128) >> 8;
      s.vy[p] -= (s.vy[p] * 40 + 128) >> 8;
      s.va[p] -= (s.va[p] * 40 + 128) >> 8;
      s.x[p] += s.vx[p];
      s.y[p] += s.vy[p];
      s.a[p] += s.va[p];
    }
    // set: every pad that melted has cooled again
    if (s.st[p] >= 1 && nm === 0 && nc === 0) {
      s.vx[p] = s.vy[p] = s.va[p] = 0;
      if (s.st[p] === 2) {
        s.lf[p] = 256;
      }
      s.st[p] = s.st[p] >= 2 ? 5 : 4;
    }
  }
  // the fumes rise faster than the belt, swing in the oven's draught and thin out, fastest at the fans
  // every other tick, at twice the rates
  const FM = s.FM;
  for (let cy = 0; cy < FH && (s.T & 1) === 0; cy++) {
    const wd = sinF(s.T * 13 + cy * 3000) >> 8;
    const dk = cy < 9 ? 3 + (9 - cy) * 5 : 3;
    for (let cx = 0; cx < FW; cx++) {
      const i = cy * FW + cx;
      let v = FM[i];
      const dn = cy < FH - 1 ? FM[i + FW] : 0;
      const lf = cx > 0 ? FM[i - 1] : v, rt = cx < FW - 1 ? FM[i + 1] : v;
      v += ((dn - v) * 12) >> 8;
      v += ((lf + rt - 2 * v) * 8) >> 8;
      v += (((wd > 0 ? lf : rt) - v) * (wd > 0 ? wd : -wd)) >> 8;
      v -= (v * dk) >> 10;
      FM[i] = v;
    }
  }
  // the board browns where it sits too long over the peak
  for (let y = 0; y < H; y++) {
    const rr = (so + y) & (RING - 1);
    const h = s.OV[y] - SCORCH;
    if (h > 0 && s.rb[rr]) s.dz[rr] += h;
  }
}

// ---- the knobs ----

export function setup(params) {
  params.st = newState();
}

function start(s) {
  for (let p = 0; p < MAXP; p++) s.on[p] = 0;
  s.ring.fill(0);
  s.rb.fill(0);
  s.dz.fill(0);
  s.FM.fill(0);
  for (let r = 0; r < RING; r++)
    for (let x = 0; x < W; x++) s.ring[r * W + x] = x < X0 || x > X1 ? 8 : 0;
  s.rm.fill(0x101);
  s.sc = 0;
  s.genR = H;
  while (s.sc < WARM) tick(s);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  const rv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.bv = cl(kv[2], -256, 256);
  s.belt = s.bv < 0 ? BELT + ((s.bv * 5) >> 8) : BELT + ((s.bv * 11) >> 8);
  s.fv = cl(kv[3], -256, 256);
  if (rv !== s.rv || !s.init) {
    s.rv = rv;
    oven(s);
  }
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ni = ni;
    start(s);
  }
  if (ni !== s.ni) {
    s.ni = ni;
    start(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

function blend(FB, o, r, g, b, k) {
  FB[o] += ((r - FB[o]) * k) >> 8;
  FB[o + 1] += ((g - FB[o + 1]) * k) >> 8;
  FB[o + 2] += ((b - FB[o + 2]) * k) >> 8;
}

function lit(v, l) {
  const c = (v * l) >> 8;
  return c > 255 ? 255 : c;
}

// the solder on one pad: paste before it melts, a molten mirror while it is, satin once set
function joint(s, p, j, so) {
  const FB = s.FB;
  const q = p * MAXJ + j;
  const ty = s.ty[p], sc = s.ps[p], o = s.ta[p] ? 1 : 0;
  const pd = PAD[ty][j];
  const pu = (pd[0] * sc) >> 4, pv = (pd[1] * sc) >> 4;
  let hu = (pd[2] * sc) >> 4, hv = (pd[3] * sc) >> 4;
  const cx = s.tx[p] + (o ? -pv : pu), cy = s.ty2[p] + (o ? pu : pv) - (so << 8);
  let hx = o ? hv : hu, hy = o ? hu : hv;
  const m = s.jm[q];
  const fl = s.fv + 256; // 0 to 512
  if (m === 0) {
    // the brick of paste the stencil printed, a little off the pad
    const k = 215;
    hx = (hx * k) >> 8;
    hy = (hy * k) >> 8;
    const bx = cx + s.ox[p], by = cy + s.oy[p];
    const x0 = (bx - hx + 128) >> 8, x1 = (bx + hx - 129) >> 8;
    const y0 = (by - hy + 128) >> 8, y1 = (by + hy - 129) >> 8;
    for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
      const l = s.LR[y], lg = s.LG[y], lb = s.LB[y];
      for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const g = hash(x, y + so, 7) >> 3;
        const v = 112 + g;
        const oo = (y * W + x) * 3;
        FB[oo] = lit(v + 4, l);
        FB[oo + 1] = lit(v, lg);
        FB[oo + 2] = lit(v - 6, lb);
      }
    }
    return;
  }
  // molten or set: the solder wets the pad, more or less, and its residue rings it
  const wet = s.jw[q];
  if (fl > 160) {
    // the flux that did not boil off pools round the joint, a soft amber gloss
    const rr = (fl - 160) << 1;
    const ax = hx + rr + 64, ay = hy + rr + 64;
    const x0 = (cx - ax) >> 8, x1 = (cx + ax) >> 8, y0 = (cy - ay) >> 8, y1 = (cy + ay) >> 8;
    let k = ((fl - 160) * wet) >> 9;
    if (k > 120) k = 120;
    const ix = (65536 / ax) | 0, iy = (65536 / ay) | 0;
    for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
      const nv = ((((y << 8) + 128 - cy) * iy) >> 8);
      const av = nv < 0 ? -nv : nv;
      const cr = lit(150, s.LR[y]) + (s.AR[y] >> 1), cg = lit(98, s.LG[y]) + (s.AG[y] >> 1), cb = lit(26, s.LB[y]);
      for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const nu = ((((x << 8) + 128 - cx) * ix) >> 8);
        const au = nu < 0 ? -nu : nu;
        const e = au + av - ((au < av ? au : av) >> 1);
        if (e >= 256) continue;
        const oo = (y * W + x) * 3;
        blend(FB, oo, cr > 255 ? 255 : cr, cg > 255 ? 255 : cg, cb, (k * (256 - e)) >> 8);
      }
    }
  }
  // how far it spreads: dewets into a bead with no flux, fills the pad with plenty, bulges with paste
  let sp = 150 + ((fl * 110) >> 9);
  sp = 120 + (((sp - 120) * wet) >> 8);
  hx = (hx * sp) >> 8;
  hy = (hy * sp) >> 8;
  if (hx < 140) hx = 140;
  if (hy < 140) hy = 140;
  solder(s, cx, cy, hx, hy, m, so);
  // too much paste on a fine-pitch part: the solder runs across to the next leg and stays there
  const r = s.jr[q];
  if (ty === 3 && (j & 3) !== 3 && ((r >> 16) & 255) < 14) {
    const m2 = s.jm[q + 1];
    if (m2 === 1 || m2 === 2) {
      const pd2 = PAD[3][j + 1];
      const mu = (((pd[0] + pd2[0]) >> 1) * sc) >> 4, mv = (pd[1] * sc) >> 4;
      const bx = s.tx[p] + (o ? -mv : mu), by = s.ty2[p] + (o ? mu : mv) - (so << 8);
      const bu = (30 * sc) >> 4, bw = (12 * sc) >> 4;
      solder(s, bx, by, o ? bw : bu, o ? bu : bw, m, so);
    }
  }
  // a ball spat beside the joint
  const bt = 6 + ((256 - s.fv) >> 3) + (s.rv > 0 ? s.rv >> 3 : 0);
  if ((r & 255) < bt) {
    const dir = (r >> 8) & 7;
    const dd = hx > hy ? hx : hy;
    const bx = cx + (((dir & 3) - 1) * (dd + 300)), by = cy + ((((dir >> 2) & 1) * 2 - 1) * (dd + 260));
    solder(s, bx, by, 150, 150, m, so);
  }
}

// a round-shouldered blob of solder centred at cx, cy (1/256 LED, panel), half sizes hx, hy
function solder(s, cx, cy, hx, hy, m, so) {
  const FB = s.FB;
  const x0 = (cx - hx) >> 8, x1 = (cx + hx) >> 8, y0 = (cy - hy) >> 8, y1 = (cy + hy) >> 8;
  const ix = (65536 / hx) | 0, iy = (65536 / hy) | 0;
  for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const dy = (y << 8) + 128 - cy;
    const nv = (dy * iy) >> 8; // -256 to 256 across
    for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
      const dx = (x << 8) + 128 - cx;
      const nu = (dx * ix) >> 8;
      const au = nu < 0 ? -nu : nu, av = nv < 0 ? -nv : nv;
      const e = au + av - ((au < av ? au : av) >> 1); // a rounded square, 256 at its edge
      if (e >= 300) continue;
      const k = e < 236 ? 256 : ((300 - e) << 2);
      // the dome: brightest a little up and left of centre, a highlight there, darker at the rim
      const su = nu + 70, sv = nv + 80;
      const d2 = (su * su + sv * sv) >> 8;
      let b = 236 - ((e * e) >> 10);
      if (d2 < 30) b += 90 - d2 * 3;
      if (b < 60) b = 60;
      let r, g, bl;
      if (m === 1) {
        // molten: a mirror that holds the heaters' glow and shivers
        const sh = hash(x, y + so, s.T >> 1) >> 4;
        const v = b + sh - 8;
        r = (v * (s.LR[y] + 40)) >> 8;
        g = (v * s.LG[y]) >> 8;
        bl = (v * (s.LB[y] - 20)) >> 8;
      } else {
        // set: satin, and grey and dull where no flux kept the oxide off
        const v = (b * (130 + ((s.fv + 256) * 90 >> 9))) >> 8;
        r = (v * s.LR[y]) >> 8;
        g = (v * s.LG[y]) >> 8;
        bl = ((v + 10) * s.LB[y]) >> 8;
      }
      // the rods again, brighter in a mirror than in mask
      const ga = m === 1 ? 2 : 1;
      r += s.AR[y] * ga;
      g += s.AG[y] * ga;
      bl += s.AB[y] * ga;
      const oo = (y * W + x) * 3;
      blend(FB, oo, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl < 0 ? 0 : bl, k > 256 ? 256 : k);
    }
  }
}

// the part: its body, caps and leads, square to the board or not, flat or standing
function body(s, p, so, shadow) {
  const FB = s.FB;
  const ty = s.ty[p], sc = s.ps[p];
  const a = s.a[p];
  const c = cosF(a), sn = sinF(a);
  let cx = s.x[p], cy = s.y[p] - (so << 8);
  let bhl = (BHL[ty] * sc) >> 4;
  const bhw = (BHW[ty] * sc) >> 4;
  const cap = (CAP[ty] * sc) >> 4;
  // a part lifting onto one end: its length shrinks toward that end and the far cap comes to the top
  let lf = s.lf[p], up = 0;
  if (lf > 0) {
    const ph = (lf * 16384) >> 8;
    const cl = cosF(ph);
    let nl = (bhl * cl) >> 14;
    const th = (bhw * 3) >> 2;
    if (nl < th >> 1) nl = th >> 1;
    const sh = (s.piv[p] * (bhl - nl));
    cx += (sh * c) >> 14;
    cy += (sh * sn) >> 14;
    bhl = nl;
    up = (sinF(ph) * 256) >> 14;
  }
  if (shadow && up > 0) {
    standShadow(s, cx, cy, c, sn, bhl, bhw, up);
    return;
  }
  const lead = ty >= 2;
  // the box the part can cover, turned as it is
  const eu = (lead && up === 0 ? (RU[ty] * sc) >> 4 : bhl) + 128, ev = (lead && up === 0 ? (RV[ty] * sc) >> 4 : bhw) + 128;
  const ac = c < 0 ? -c : c, as = sn < 0 ? -sn : sn;
  const ex = ((ac * eu + as * ev) >> 14) + 256, ey = ((as * eu + ac * ev) >> 14) + 256;
  const shx = shadow ? 200 : 0, shy = shx;
  const x0 = (cx + shx - ex) >> 8, x1 = (cx + shx + ex) >> 8, y0 = (cy + shy - ey) >> 8, y1 = (cy + shy + ey) >> 8;
  for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const dy = (y << 8) + 128 - cy - shy;
    const l = s.LR[y], lg = s.LG[y], lb = s.LB[y];
    // the place along and across the part, stepped along the row
    const xs = x0 < 0 ? 0 : x0;
    const dx0 = (xs << 8) + 128 - cx - shx;
    let U = dx0 * c + dy * sn, V = dy * c - dx0 * sn;
    const cU = c << 8, sV = sn << 8;
    for (let x = xs; x <= x1 && x < W; x++, U += cU, V -= sV) {
      const u = U >> 14, v = V >> 14;
      const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
      if (au >= eu || av >= ev) continue;
      let cov = 0, r = 0, g = 0, b = 0;
      // the body
      let e = bhl - au < bhw - av ? bhl - au : bhw - av;
      if (ty === 4) {
        // a can: a square foot with a round aluminium top
        e = bhl - au < bhw - av ? bhl - au : bhw - av;
      }
      if (e > -128) {
        cov = e >= 128 ? 256 : e + 128;
        if (shadow) {
          r = g = b = 0;
        } else if (up > 160 && ty <= 1) {
          // standing: the far cap is on top, tinned
          r = 190;
          g = 192;
          b = 210;
        } else if (ty <= 1 && au > bhl - cap) {
          // the end caps of a chip, tinned
          const v2 = ((150 * (cap + 1) + (bhl - au) * 40) / (cap + 1)) | 0;
          r = v2;
          g = v2;
          b = v2 + 8;
        } else if (ty === 1) {
          r = 150;
          g = 110;
          b = 66;
        } else if (ty === 4) {
          const rr = (u * u + v * v) >> 8;
          const R = ((92 * sc) >> 4) * ((92 * sc) >> 4) >> 8;
          if (rr < R) {
            // the top of the can: brushed aluminium, a dark band for the minus side and a scored cross
            const lx = u + (bhl >> 1), ly = v + (bhl >> 1);
            const ll = (lx * lx + ly * ly) >> 8;
            let v2 = 150 + ((((R - rr) * 60) / (R + 1)) | 0);
            if (ll < R >> 3) v2 += 60;
            if (u < -((bhl * 5) >> 3)) {
              r = 40;
              g = 44;
              b = 70;
            } else if ((au < 60 || av < 60) && rr < (R * 3) >> 2) {
              r = g = b = v2 - 70;
            } else {
              r = v2;
              g = v2;
              b = v2 + 10;
            }
          } else {
            r = 30;
            g = 30;
            b = 34;
          }
        } else if (ty === 5) {
          // a lamp: a white body round a yellow lens
          const rr = (u * u + v * v) >> 8;
          const R = ((56 * sc) >> 4) * ((56 * sc) >> 4) >> 8;
          if (rr < R) {
            const v2 = 200 + ((((R - rr) * 40) / (R + 1)) | 0);
            r = v2 + 20;
            g = v2 - 10;
            b = 60;
          } else {
            r = 214;
            g = 212;
            b = 204;
          }
        } else {
          r = 30;
          g = 30;
          b = 34;
          if (ty === 3 && u < -((bhl * 5) >> 3) && v < -((bhw * 3) >> 3) && u > -bhl + 100 && v > -bhw + 100) {
            r = 14;
            g = 14;
            b = 16;
          }
        }
        // the edge facing the light is lighter, the far one darker
        if (!shadow && e < 200 && up <= 160) {
          const nu = bhl - au < bhw - av;
          const facing = nu ? (u < 0) : (v < 0);
          if (facing) {
            r += 40;
            g += 40;
            b += 40;
          } else {
            r = (r * 160) >> 8;
            g = (g * 160) >> 8;
            b = (b * 160) >> 8;
          }
        }
      } else if (lead && up === 0 && !shadow) {
        // the leads, outside the body; too thin to cast a shadow worth drawing
        const pads = PAD[ty];
        for (let j = 0; j < NJ[ty]; j++) {
          const pd = pads[j];
          if (pd[6] === 0) continue;
          const lu = (pd[4] * sc) >> 4, lv = (pd[5] * sc) >> 4, lhu = (pd[6] * sc) >> 4, lhv = (pd[7] * sc) >> 4;
          const du = u - lu, dv = v - lv;
          const eu = lhu - (du < 0 ? -du : du), ev = lhv - (dv < 0 ? -dv : dv);
          const el = eu < ev ? eu : ev;
          if (el > -128) {
            cov = el >= 128 ? 256 : el + 128;
            if (shadow) r = g = b = 0;
            else {
              r = 176;
              g = 178;
              b = 186;
            }
            break;
          }
        }
      }
      if (cov <= 0) continue;
      const oo = (y * W + x) * 3;
      if (shadow) {
        const k = (cov * 150) >> 8;
        FB[oo] -= (FB[oo] * k) >> 8;
        FB[oo + 1] -= (FB[oo + 1] * k) >> 8;
        FB[oo + 2] -= (FB[oo + 2] * k) >> 8;
        continue;
      }
      if (up > 0 && up <= 160) {
        r += up >> 3;
        g += up >> 3;
        b += up >> 3;
      }
      blend(FB, oo, lit(r, l), lit(g, lg), lit(b, lb), cov);
    }
  }
}

// the shadow of a part rising onto one end: its footprint drawn out away from the light, longer as it
// stands taller, darkened once wherever any of it falls
function standShadow(s, cx, cy, c, sn, bhl, bhw, up) {
  const FB = s.FB;
  const L = (up * 3) << 1;
  const ac = c < 0 ? -c : c, as = sn < 0 ? -sn : sn;
  const ex = ((ac * (bhl + 128) + as * (bhw + 128)) >> 14) + 256, ey = ((as * (bhl + 128) + ac * (bhw + 128)) >> 14) + 256;
  const bx = cx + 200, by = cy + 200;
  const x0 = (bx - ex) >> 8, x1 = (bx + L + ex) >> 8, y0 = (by - ey) >> 8, y1 = (by + L + ey) >> 8;
  for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const dy0 = (y << 8) + 128 - by;
    for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
      const dx0 = (x << 8) + 128 - bx;
      let cov = 0;
      for (let t = 0; t <= L; t += 128) {
        const dx = dx0 - t, dy = dy0 - t;
        const u = (dx * c + dy * sn) >> 14, v = (dy * c - dx * sn) >> 14;
        const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
        const e = bhl - au < bhw - av ? bhl - au : bhw - av;
        if (e > -128) {
          const cv = e >= 128 ? 256 : e + 128;
          if (cv > cov) cov = cv;
          if (cov === 256) break;
        }
      }
      if (cov === 0) continue;
      const oo = (y * W + x) * 3;
      const k = (cov * 150) >> 8;
      FB[oo] -= (FB[oo] * k) >> 8;
      FB[oo + 1] -= (FB[oo + 1] * k) >> 8;
      FB[oo + 2] -= (FB[oo + 2] * k) >> 8;
    }
  }
}

// how much of the heaters' reflection each surface gives back: glossy mask most, bare glass-fibre little
const GLOSS = [0, 256, 256, 200, 230, 120, 60, 60, 150, 60, 200, 0];

// one colour of the board's row palette: browned, lit, and the rods' reflection laid on the gloss
function shade(s, k, code, r, g, b, l, lg, lb, y, sk) {
  const P = s.PAL;
  if (sk && code !== 0 && code !== 8 && code !== 11 && code !== 3 && code !== 10) {
    r += ((58 - r) * sk) >> 8;
    g += ((38 - g) * sk) >> 8;
    b += ((14 - b) * sk) >> 8;
  }
  const gl = GLOSS[code];
  if (gl && s.AR[y]) {
    r = r * l + s.AR[y] * gl;
    g = g * lg + s.AG[y] * gl;
    b = b * lb + s.AB[y] * gl;
    P[k * 3] = r >= 65280 ? 255 : r >> 8;
    P[k * 3 + 1] = g >= 65280 ? 255 : g >> 8;
    P[k * 3 + 2] = b >= 65280 ? 255 : b >> 8;
    return;
  }
  P[k * 3] = lit(r, l);
  P[k * 3 + 1] = lit(g, lg);
  P[k * 3 + 2] = lit(b, lb);
}

// the colours a row of board can take: one for each code, and the gap's mesh and the chain's pins
function palette(s, style, R, l, lg, lb, y, sk, mk) {
  const m = MASK[style ? (style - 1) & 7 : 0];
  const f = FIN[style >> 3 ? 1 : 0];
  if (mk & 1) {
    shade(s, 0, 0, 16, 14, 13, l, lg, lb, y, sk);
    shade(s, 12, 0, 30, 27, 25, l, lg, lb, y, sk);
  }
  if (mk & 2) shade(s, 1, 1, m[0], m[1], m[2], l, lg, lb, y, sk);
  if (mk & 4) shade(s, 2, 2, m[3], m[4], m[5], l, lg, lb, y, sk);
  if (mk & 8) shade(s, 3, 3, f[0], f[1], f[2], l, lg, lb, y, sk);
  if (mk & 1024) shade(s, 10, 10, f[0], f[1], f[2], l, lg, lb, y, sk);
  // a via under the mask: a ring of copper round a hole the mask fills
  if (mk & 16) shade(s, 4, 4, (m[3] * 300) >> 8, (m[4] * 300) >> 8, (m[5] * 300) >> 8, l, lg, lb, y, sk);
  if (mk & 32) shade(s, 5, 5, (m[0] * 100) >> 8, (m[1] * 100) >> 8, (m[2] * 100) >> 8, l, lg, lb, y, sk);
  if (mk & 64) shade(s, 6, 6, 120, 106, 74, l, lg, lb, y, sk);
  if (mk & 128) shade(s, 7, 7, 150, 132, 92, l, lg, lb, y, sk);
  if (mk & 512) shade(s, 9, 9, 150, 132, 92, l, lg, lb, y, sk);
  if (mk & 2048) shade(s, 11, 11, 8, 8, 10, l, lg, lb, y, sk);
  if (mk & 256) {
    const link = (R & 3) === 2;
    shade(s, 8, 8, link ? 36 : 58, link ? 38 : 60, link ? 42 : 66, l, lg, lb, y, sk);
    shade(s, 13, 8, 128, 130, 136, l, lg, lb, y, sk);
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB;
  const so = s.sc >> 8;
  // the heaters breathe a little, each bank on its own slow wave
  const fl1 = sinF(s.T * 37) >> 10, fl2 = sinF(s.T * 23 + 20000) >> 10;
  // the rods' reflections in the gloss, fixed in the oven while the boards slide under them
  for (let y = 0; y < H; y++) {
    let d = (y - ROD0 + 10) % 10, i = ((y - ROD0 + 10) / 10 | 0) - 1;
    if (d > 5) {
      d = 10 - d;
      i++;
    }
    if (i < 0) i = 0;
    if (i >= NROD) i = NROD - 1;
    const w = RW[d];
    let g = 0;
    if (w && s.RG[i]) {
      const f = 240 + (sinF(s.T * (19 + i * 5) + i * 9000) >> 10);
      g = (s.RG[i] * w * f) >> 16;
    }
    s.AR[y] = g;
    s.AG[y] = (g * 120) >> 8;
    s.AB[y] = (g * 34) >> 8;
  }
  for (let y = 0; y < H; y++) {
    const R = so + y;
    const rr = R & (RING - 1);
    const style = s.rb[rr];
    const w = y < 64 ? fl1 : fl2;
    const l = s.LR[y] + w, lg = s.LG[y] + (w >> 1), lb = s.LB[y];
    const o0 = rr * W;
    let sk = s.dz[rr] >> 10;
    if (sk > 170) sk = 170;
    palette(s, style, R, l, lg, lb, y, sk, s.rm[rr]);
    const P = s.PAL;
    const pins = (R & 3) === 0;
    for (let x = 0; x < W; x++) {
      const c = s.ring[o0 + x];
      let k = c;
      if (c === 0) {
        if (((x + R) & 3) === 0 || ((x - R) & 3) === 0) k = 12;
      } else if (c === 8 && pins && (x === 1 || x === 62)) k = 13;
      const o = (y * W + x) * 3;
      FB[o] = P[k * 3];
      FB[o + 1] = P[k * 3 + 1];
      FB[o + 2] = P[k * 3 + 2];
    }
  }
  for (let p = 0; p < MAXP; p++) {
    if (!s.on[p]) continue;
    const ys = (s.y[p] >> 8) - so;
    if (ys < -20 || ys > H + 20) continue;
    for (let j = 0; j < NJ[s.ty[p]]; j++) joint(s, p, j, so);
  }
  for (let p = 0; p < MAXP; p++) {
    if (!s.on[p]) continue;
    const ys = (s.y[p] >> 8) - so;
    if (ys < -20 || ys > H + 20) continue;
    body(s, p, so, 1);
  }
  for (let p = 0; p < MAXP; p++) {
    if (!s.on[p]) continue;
    const ys = (s.y[p] >> 8) - so;
    if (ys < -20 || ys > H + 20) continue;
    body(s, p, so, 0);
  }
  // the fumes over it all, lit by the heaters, worked out for each square of four LEDs; a square of
  // four cells too thin to show is passed over
  const FM = s.FM, LIVE = s.LIVE;
  for (let cy = 0; cy < FH - 1; cy++) {
    let any = 0;
    for (let cx = 0; cx < FW - 1; cx++) {
      const i = cy * FW + cx;
      LIVE[i] = FM[i] >= FTH || FM[i + 1] >= FTH || FM[i + FW] >= FTH || FM[i + FW + 1] >= FTH ? 1 : 0;
      any |= LIVE[i];
    }
    s.LROW[cy] = any;
  }
  for (let y = 0; y < H; y += 2) {
    let v = (y << 6) - 64;
    if (v < 0) v = 0;
    let c0 = v >> 8, fv = v & 255;
    if (c0 > FH - 2) {
      c0 = FH - 2;
      fv = 256;
    }
    if (!s.LROW[c0]) continue;
    let fr = lit(158, s.LR[y]) + (s.AR[y] >> 1), fg = lit(154, s.LG[y]) + (s.AG[y] >> 1), fb = lit(148, s.LB[y]) + (s.AB[y] >> 1);
    if (fr > 255) fr = 255;
    if (fg > 255) fg = 255;
    if (fb > 255) fb = 255;
    for (let x = 0; x < W; x += 2) {
      let u = (x << 6) - 64;
      if (u < 0) u = 0;
      let c1 = u >> 8, fu = u & 255;
      if (c1 > FW - 2) {
        c1 = FW - 2;
        fu = 256;
      }
      const i = c0 * FW + c1;
      if (!LIVE[i]) continue;
      const a = FM[i] + (((FM[i + 1] - FM[i]) * fu) >> 8);
      const b = FM[i + FW] + (((FM[i + FW + 1] - FM[i + FW]) * fu) >> 8);
      let d = (a + (((b - a) * fv) >> 8)) >> 13;
      if (d < 4) continue;
      if (d > 160) d = 160;
      const o = (y * W + x) * 3;
      blend(FB, o, fr, fg, fb, d);
      blend(FB, o + 3, fr, fg, fb, d);
      blend(FB, o + W * 3, fr, fg, fb, d);
      blend(FB, o + W * 3 + 3, fr, fg, fb, d);
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
