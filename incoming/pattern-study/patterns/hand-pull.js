// ===== Patternflow pattern =====
// Title:   Hand Pull
// Family:  silkscreen
// Idea:    A screen printer pulls one ink at a time through a stretched mesh whose stencil leaves only part of it open, so every sweep of the squeegee lays a flat colour behind the blade where the stencil allows, the inks overprint where the stencils overlap, every pull lands a little off register, and the print grows a screen at a time before the sheet goes up to the rack and the next comes down with its first colour already on.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: screen printing (serigraphy): flood stroke and print stroke, photo-emulsion and cut-film stencils, halftone screens, registration, split fountain; original, pattern round 607
// Round:   607
// ===============================
// @matrix 64x128
// @knobs Stencil=-1..1, Screens=0..4, Register=-1..1, Pressure=-1..1
//
// Knob 1: Stencil. How the screens were made. At -1 cut film: every shape is a hard flat colour; at the opening photo emulsion, so the shapes that fade print as halftone dots; at 1 drawing fluid painted by hand, so the edges go rough and the fading shapes print as dry-brush streaks.
// Knob 2: Screens. How many colours each sheet gets, two at 0 and five at 4; the opening prints three. The first is on when the sheet comes down from the rack.
// Knob 3: Register. How well each pull lands on the last. At -1 every screen sits on its pins and the colours butt; at the opening they slip a LED or two and thin slivers of the ink below show along the edges; at 1 the screens wander by up to nine LEDs and every shape carries a shadow of its neighbours.
// Knob 4: Pressure. How hard the squeegee is pulled. At -1 the ink starves: it skips in patches, the dots shrink and the edges creep in; at the opening it prints clean; at 1 it floods: every edge spreads, the dots run together and ink pools dark along the rims.
//
// The press. The panel is the print bed seen from above under a lamp at the top left, the sheet
// laid on it with a margin of bed round it and tabs of tape to set it against. For each screen the
// frame comes down from its hinge at the top, the coloured emulsion covering everything but the
// stencil, the flood bar sweeps ink up over the mesh, the squeegee pulls it down the sheet with a
// rolling bead of ink in front of the blade, and the screen lifts from the front, uncovering the new
// colour wet: it shines under the lamp for a few seconds and goes matte. On the pale stocks the inks
// are transparent or opaque as they come; on kraft and charcoal they cover more, on the deep stocks
// all. The sun from the studio window lies across the bed in a slanted patch that drifts over the
// minutes and dims when a cloud goes over; the rest of the bed is in the room's shade.
//
// The run. The printer keeps a design for a few sheets and cuts every screen again between sheets,
// a variable edition: the same motif each time, in new places and new inks. Every few sheets a new
// design comes in: a sun over bands, arches, a field of discs, rays, ridges, blocks. Twelve stocks
// come round in a shuffled order, a deep sheet and a pale one by turns, and the inks follow the
// paper: on a pale sheet they go from light to dark, on a deep one from the mid tones up to white
// and yellow. While the finished print slides up to the rack the next sheet comes down under it
// with its first colour on. Now and then a split fountain puts two inks side by side in one screen;
// a screen can carry a pinhole that prints a dot of stray ink; the ink runs low over the pulls and
// the end of a stroke starves until the printer tops it up; and once in a while a sheet slips badly
// on a pull and goes straight up unfinished.
//
// The device twin, hand-pull.h, draws the same frames: all of it is integer, the sine is a table
// from Bhaskara's approximation, the square root is exact, and the random generator is a xorshift
// seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NL = 5; // screens on the press
const SX0 = 3, SX1 = 61, SY0 = 5, SY1 = 123; // the sheet at rest
const HW = 32, HH = 64; // half-resolution tables
const NP = 4, PS = 8; // primitives a screen, ints a primitive
// the phases of one screen, ticks
const P_LOWER = 36, P_FLOOD = 48, P_WAIT = 16, P_PULL = 84, P_LIFT = 40, P_PAUSE = 36;
const SWAP = 96;
const PH_SWAP = 0, PH_LOWER = 1, PH_FLOOD = 2, PH_WAIT = 3, PH_PULL = 4, PH_LIFT = 5, PH_PAUSE = 6, PH_HOLD = 7;
const PERIOD = 112; // halftone cell, Q4 (seven LEDs)
// the sun through the studio window: its patch drifts across and down the bed over 431 and 617
// seconds and a cloud dims it every 113, three periods that never fall in step (Q16 steps a tick)
const SUN_A = 2595, SUN_B = 1813, SUN_C = 9897;
const SUN_W = 380, SUN_H = 600, SUN_SHEAR = 90, SUN_EDGE = 96; // Q4 half sizes, slant Q8, soft edge

// the inks: colour and opacity (of 256)
const INKS = [
  [255, 46, 128, 150], // fluorescent pink
  [255, 200, 30, 170], // warm yellow
  [255, 104, 20, 190], // orange
  [215, 28, 40, 205], // scarlet
  [0, 150, 225, 140], // process cyan
  [28, 36, 150, 215], // ultramarine
  [0, 140, 100, 190], // jade
  [95, 35, 150, 205], // violet
  [22, 22, 28, 245], // black
  [238, 232, 218, 245], // opaque white
  [90, 180, 240, 150], // sky
  [240, 110, 150, 160], // rose
];
// on a pale sheet the inks go from light to dark, on a deep one from dark to light
const LIGHT = [1, 10, 0, 11, 2, 4, 9]; // the first screen on pale, the second on deep
const MID = [4, 6, 3, 7, 5, 2]; // the second on pale, the first on deep
const DARK = [5, 7, 8, 3, 6]; // the rest on pale, the last of a sheet from the first three
const BRIGHT = [9, 1, 0, 10, 2, 11]; // the rest on deep, the last from the first three
// the stocks, six pale and six deep, and how opaque every ink goes on each (of 256); no two closer
// than 55 apart, so no two sheets look alike before the ink goes on
const STOCKS = [
  [238, 214, 160, 0], // cream
  [246, 246, 242, 0], // white
  [160, 198, 236, 0], // pale blue
  [238, 160, 182, 0], // pink
  [192, 140, 88, 170], // kraft
  [176, 232, 176, 0], // mint
  [16, 16, 20, 228], // black
  [22, 32, 104, 228], // navy
  [116, 22, 34, 228], // oxblood
  [16, 84, 50, 228], // forest
  [86, 88, 92, 200], // charcoal
  [84, 30, 100, 228], // plum
];
const DEEP = 6; // the first deep stock
// the emulsions a screen is coated with: blue, purple, green, pink, red and yellow
const EMU = [
  [30, 70, 170],
  [90, 40, 150],
  [24, 120, 88],
  [160, 30, 100],
  [170, 40, 30],
  [170, 150, 30],
];
// halftone angles, cos and sin Q8: 45, 15, 75 and 0 degrees
const ANG = [181, 181, 247, 66, 66, 247, 256, 0];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((65536 * v) / (327680 - v));
  SN[i] = q;
  SN[i + 512] = -q;
}
const sin10 = (a) => SN[a & 1023];
// a sine from a Q16 phase, between the table's steps
function sinQ(a) {
  const i = (a >> 16) & 1023, f = a & 65535;
  return SN[i] + (((SN[(i + 1) & 1023] - SN[i]) * f) >> 16);
}

// floor(sqrt(n))
function isqrt(n) {
  let y = Math.floor(Math.sqrt(n));
  while (y * y > n) y--;
  while ((y + 1) * (y + 1) <= n) y++;
  return y;
}

// the fixed textures, from a fixed seed: the brush's wander (8 and 4 LED blobs), the dry brush's
// streaks (two LEDs wide, sixteen long) and the mesh's skips (2 x 2 LED cells), all half resolution
let ts = 0x9e3779b9;
function trnd() {
  let x = ts;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  ts = x >>> 0;
  return ts;
}
const BN = new Uint8Array(HW * HH), STK = new Uint8Array(HW * HH), SKIP = new Uint8Array(HW * HH);
{
  const A = new Int32Array(8 * 16), B = new Int32Array(16 * 32), S = new Int32Array(32 * 8);
  for (let i = 0; i < A.length; i++) A[i] = trnd() >>> 24;
  for (let i = 0; i < B.length; i++) B[i] = trnd() >>> 24;
  for (let i = 0; i < S.length; i++) S[i] = trnd() >>> 24;
  for (let i = 0; i < HW * HH; i++) SKIP[i] = trnd() >>> 24;
  for (let y = 0; y < HH; y++)
    for (let x = 0; x < HW; x++) {
      // spacing 4: lattice 8 x 16
      const ax = x >> 2, ay = y >> 2, fx = (x & 3) << 6, fy = (y & 3) << 6;
      const a00 = A[ay * 8 + ax], a10 = A[ay * 8 + ((ax + 1) & 7)];
      const a01 = A[((ay + 1) & 15) * 8 + ax], a11 = A[((ay + 1) & 15) * 8 + ((ax + 1) & 7)];
      const ta = a00 * 256 + (a10 - a00) * fx, tb = a01 * 256 + (a11 - a01) * fx;
      const va = (ta * 256 + (tb - ta) * fy) >> 16;
      // spacing 2: lattice 16 x 32
      const bx = x >> 1, by = y >> 1, gx = (x & 1) << 7, gy = (y & 1) << 7;
      const b00 = B[by * 16 + bx], b10 = B[by * 16 + ((bx + 1) & 15)];
      const b01 = B[((by + 1) & 31) * 16 + bx], b11 = B[((by + 1) & 31) * 16 + ((bx + 1) & 15)];
      const tc = b00 * 256 + (b10 - b00) * gx, td = b01 * 256 + (b11 - b01) * gx;
      const vb = (tc * 256 + (td - tc) * gy) >> 16;
      BN[y * HW + x] = (va * 2 + vb) / 3 | 0;
      // streaks: lattice 32 x 8, spacing 8 down the sheet only
      const sy = y >> 3, hy = (y & 7) << 5;
      const s0 = S[sy * 32 + x], s1 = S[((sy + 1) & 7) * 32 + x];
      STK[y * HW + x] = (s0 * 256 + (s1 - s0) * hy) >> 8;
    }
}
// the lamp at the top left, Q8 a column and a row
const LX = new Int32Array(W), LY = new Int32Array(H);
for (let x = 0; x < W; x++) LX[x] = 256 - ((x * 40) >> 6);
for (let y = 0; y < H; y++) LY[y] = 256 - ((y * 52) >> 7);
// the lamp's reflection on wet ink, a soft band across the sheet, by x * 2 + y
const GLOSS = new Int32Array(W * 2 + H);
for (let i = 0; i < GLOSS.length; i++) {
  let d = i - 120;
  if (d < 0) d = -d;
  GLOSS[i] = d < 14 ? ((14 - d) * (14 - d) * 256) / 196 | 0 : 0;
}
// smoothstep over 4096 steps, Q12
const EASE = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) EASE[i] = (i * i * (3 * 4096 - 2 * i)) / (4096 * 4096) | 0;

function newState() {
  return {
    init: 0,
    rs: 1,
    acc: 0,
    now: 0,
    k1: 0, k2: 512, k3: 0, k4: 0,
    Q: new Uint8Array(NL * W * H), // each screen's stencil: 128 at its edge, more inside
    T: new Uint8Array(NL * HW * HH), // each screen's tone, 255 solid
    prim: new Int32Array(NL * NP * PS),
    np: new Int32Array(NL),
    tone: new Int32Array(NL * 8),
    gen: new Int32Array(NL), // rows of the stencil built
    ink: new Int32Array(NL * 4), // colour and opacity
    inkB: new Int32Array(NL * 3), // a split fountain's second ink
    fnt: new Int32Array(NL), // the split fountain's blend width, Q4, 0 for none
    fmid: new Int32Array(NL),
    emu: new Int32Array(NL),
    ang: new Int32Array(NL),
    pu: new Int32Array(NL), pv: new Int32Array(NL),
    ux: new Int32Array(NL), uy: new Int32Array(NL), // this sheet's slip, Q8 of the Register reach
    jx: new Int32Array(NL), jy: new Int32Array(NL), // a bad slip, LEDs
    nx: new Int32Array(NL), ny: new Int32Array(NL),
    pinx: new Int32Array(NL), piny: new Int32Array(NL),
    lvl: new Int32Array(NL), // ink left on the screen
    ro: new Int32Array(NL), // how starved this sheet's pull ran out
    tp: new Int32Array(NL), // when it was pulled
    stock: 0, nstock: 0,
    deck: new Int32Array(12), dk: 0,
    printed: 0, cur: 0, ph: PH_LOWER, pt: 0, hold: 0,
    motif: 0, mdeck: new Int32Array(6), mk: 6, runLeft: 0, spoil: 0, sheets: 0,
    sa: 0, sb: 0, sc: 0, // the sun's three phases, Q16 of a 1024-step turn
    starts: 0, // screens started, so the open mesh is worked out again for each
    // the sheet's finished layers composed once, and the current screen's open mesh: the colour, and
    // in CF the top layer's ink (bits 0, 1) and the mesh (bits 2, 3); keys say what they were made from
    CR: new Uint8Array(W * H), CG: new Uint8Array(W * H), CB: new Uint8Array(W * H), CF: new Uint8Array(W * H),
    ckey: new Int32Array([-999, 0, 0, 0, 0]),
    mkey: new Int32Array([-999, 0, 0, 0, 0, 0]),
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
const rnds = (s, k) => rndi(s, 2 * k + 1) - k;

// the order the stocks come in: shuffled once, then a deep sheet and a pale one by turns, each
// stack worked through before it comes round again
function shuffleStocks(s) {
  for (let h = 0; h < 2; h++) {
    const P = [0, 1, 2, 3, 4, 5];
    for (let i = 5; i > 0; i--) {
      const j = rndi(s, i + 1);
      const t = P[i];
      P[i] = P[j];
      P[j] = t;
    }
    for (let i = 0; i < 6; i++) s.deck[i * 2 + 1 - h] = h * 6 + P[i];
  }
  s.dk = 0;
}
const nextStock = (s) => s.deck[s.dk++ % 12];
function nextMotif(s) {
  if (s.mk >= 6) {
    for (let i = 0; i < 6; i++) s.mdeck[i] = i;
    for (let i = 5; i > 0; i--) {
      const j = rndi(s, i + 1);
      const t = s.mdeck[i];
      s.mdeck[i] = s.mdeck[j];
      s.mdeck[j] = t;
    }
    // the same design never twice running
    if (s.mdeck[0] === s.motif) {
      const t = s.mdeck[0];
      s.mdeck[0] = s.mdeck[5];
      s.mdeck[5] = t;
    }
    s.mk = 0;
  }
  return s.mdeck[s.mk++];
}

// ---- a screen's shapes ----
function prim(s, l, k, t, a, b, c, d, e, f, g) {
  const o = (l * NP + k) * PS;
  const P = s.prim;
  P[o] = t; P[o + 1] = a; P[o + 2] = b; P[o + 3] = c; P[o + 4] = d; P[o + 5] = e; P[o + 6] = f; P[o + 7] = g;
  if (s.np[l] < k + 1) s.np[l] = k + 1;
}
const T_DISC = 1, T_RING = 2, T_HDISC = 3, T_ARCH = 4, T_BAND = 5, T_RAYS = 6, T_PEAK = 7, T_BOX = 8;
function tone(s, l, t, a, b, c, d, e, f) {
  const o = l * 8, A = s.tone;
  A[o] = t; A[o + 1] = a; A[o + 2] = b; A[o + 3] = c; A[o + 4] = d; A[o + 5] = e; A[o + 6] = f;
}
function inkOf(s, l, i) {
  const I = INKS[i];
  s.ink[l * 4] = I[0];
  s.ink[l * 4 + 1] = I[1];
  s.ink[l * 4 + 2] = I[2];
  s.ink[l * 4 + 3] = I[3];
}
// a fresh screen: its shapes, tone, ink, halftone angle, brush, emulsion, pinhole and fountain
function freshScreen(s, l, m, pal) {
  s.np[l] = 0;
  s.gen[l] = 0;
  s.ang[l] = rndi(s, 4);
  s.pu[l] = rndi(s, PERIOD << 8);
  s.pv[l] = rndi(s, PERIOD << 8);
  s.nx[l] = rndi(s, 32);
  s.ny[l] = rndi(s, 64);
  s.emu[l] = rndi(s, 6);
  tone(s, l, 0, 0, 0, 0, 0, 0, 0);
  shapes(s, l, m);
  // a screen without a fade of its own gets one now and then, a halftone across or down the sheet
  if (s.tone[l * 8] === 0 && rndi(s, 3) === 0) {
    const ax = rndi(s, 4);
    tone(s, l, 1, ax, ax & 2 ? 48 : SY0 * 16, ax & 2 ? 976 : SY1 * 16, 255, 70 + rndi(s, 90), 0);
  }
  inkOf(s, l, pal);
  s.pinx[l] = -1;
  if (rndi(s, 100) < 10) {
    s.pinx[l] = SX0 + 6 + rndi(s, 44);
    s.piny[l] = SY0 + 8 + rndi(s, 100);
  }
  s.fnt[l] = 0;
  if (rndi(s, 100) < 14) {
    const j = DARK[rndi(s, DARK.length)];
    s.inkB[l * 3] = INKS[j][0];
    s.inkB[l * 3 + 1] = INKS[j][1];
    s.inkB[l * 3 + 2] = INKS[j][2];
    s.fnt[l] = 48 + rndi(s, 64);
    s.fmid[l] = 320 + rndi(s, 384);
  }
}

// the shapes of screen l in design m; coordinates in sixteenths of an LED
function shapes(s, l, m) {
  const cx = 512, top = SY0 * 16, bot = SY1 * 16;
  if (m === 0) {
    // a sun over bands
    const hz = 1080 + rnds(s, 240); // the horizon
    if (l === 0) {
      prim(s, l, 0, T_BAND, hz, 2200, 24 + rndi(s, 40), 6 + rndi(s, 10), rndi(s, 1024), 0, 0);
      tone(s, l, 1, 0, hz, bot, 120 + rndi(s, 60), 255, 0);
    } else if (l === 1) {
      const r = 260 + rndi(s, 160);
      const sx = cx + rnds(s, 200), sy = hz - ((r / 3) | 0) - rndi(s, 200);
      prim(s, l, 0, T_DISC, sx, sy, r, 0, 0, 0, 0);
      tone(s, l, 2, sx, sy, (r / 3) | 0, 255, r + 40, 70 + rndi(s, 60));
    } else if (l === 2) {
      const k = 8 + rndi(s, 10), ph = rndi(s, 1024);
      for (let i = 0; i < 3; i++) {
        const y0 = hz + 120 + i * (150 + rndi(s, 60));
        prim(s, l, i, T_BAND, y0, y0 + 36 + rndi(s, 30), 20 + rndi(s, 20), k, ph + i * 200, 0, 0);
      }
    } else if (l === 3) {
      const sx = cx + rnds(s, 200), sy = hz - 300 - rndi(s, 200);
      prim(s, l, 0, T_RAYS, sx, sy, 9 + rndi(s, 8), rndi(s, 1024), 9000, 0, 330 + rndi(s, 120));
      tone(s, l, 2, sx, sy, 300, 255, 1100, 30);
    } else {
      const r = 340 + rndi(s, 160);
      prim(s, l, 0, T_RING, cx + rnds(s, 160), hz - 260 - rndi(s, 200), r, 14 + rndi(s, 10), 0, 0, 0);
      prim(s, l, 1, T_BAND, hz - 14, hz + 14, 0, 0, 0, 0, 0);
    }
  } else if (m === 1) {
    // tall arches standing on the foot of the sheet
    const ay = 620 + rnds(s, 160), ax = cx + rnds(s, 60), base = 1840 + rnds(s, 40);
    if (l === 0) {
      prim(s, l, 0, T_HDISC, ax, ay, 400 + rndi(s, 40), 0, base, 0, 0);
      tone(s, l, 1, rndi(s, 2), top, base, 70 + rndi(s, 60), 255, 0);
    } else if (l === 4) {
      prim(s, l, 0, T_DISC, ax, ay, 60 + rndi(s, 70), 0, 0, 0, 0);
      prim(s, l, 1, T_BOX, 0, base, 1024, base + 80 + rndi(s, 80), 0, 0, 0);
    } else {
      const r = 80 + (4 - l) * 90 + rnds(s, 20), w = 30 + rndi(s, 26);
      prim(s, l, 0, T_ARCH, ax, ay, r, w, base, 0, 0);
      if (rndi(s, 2)) prim(s, l, 1, T_DISC, ax, ay, 30 + rndi(s, 40), 0, 0, 0, 0);
      if (rndi(s, 3) === 0) tone(s, l, 1, 2 + rndi(s, 2), 48, 976, 255, 60 + rndi(s, 80), 0);
    }
  } else if (m === 2) {
    // a field of discs on a loose grid
    if (l === 0) {
      const y0 = top + rndi(s, 300), y1 = bot - rndi(s, 300);
      prim(s, l, 0, T_BOX, 48 + rndi(s, 120), y0, 976 - rndi(s, 120), y1, 0, 0, 0);
      tone(s, l, 1, rndi(s, 2), y0, y1, 255, 40 + rndi(s, 60), 0);
    } else {
      const cols = 2 + rndi(s, 2), rows = 4 + rndi(s, 2);
      const sx = (928 / cols) | 0, sy = (1888 / rows) | 0;
      for (let k = 0; k < NP; k++) {
        const i = rndi(s, cols), j = rndi(s, rows);
        const r = (sx * (40 + rndi(s, 50))) / 200 | 0;
        const ccx = 48 + sx * i + (sx >> 1) + rnds(s, 40), ccy = top + sy * j + (sy >> 1) + rnds(s, 40);
        if (l === 4 && k > 1) break;
        prim(s, l, k, l === 3 ? T_RING : T_DISC, ccx, ccy, l === 4 ? (r * 3) >> 2 : r, 24 + rndi(s, 16), 0, 0, 0);
      }
      if (l === 2) tone(s, l, 2, cx + rnds(s, 300), 1024 + rnds(s, 500), 100, 255, 900, 40);
    }
  } else if (m === 3) {
    // rays from a point
    const rx = rndi(s, 1024), ry = rndi(s, 3) === 0 ? top - 100 : bot + 100 - rndi(s, 300);
    if (l === 0) {
      prim(s, l, 0, T_RAYS, rx, ry, 7 + rndi(s, 8), rndi(s, 1024), rnds(s, 4000), 0, 0);
      tone(s, l, 2, rx, ry, 300, 255, 2000, 60 + rndi(s, 60));
    } else if (l === 1) {
      prim(s, l, 0, T_DISC, cx + rnds(s, 250), 1024 + rnds(s, 500), 180 + rndi(s, 160), 0, 0, 0, 0);
    } else if (l === 2) {
      const y0 = 700 + rndi(s, 900);
      prim(s, l, 0, T_BAND, y0, y0 + 160 + rndi(s, 200), 30 + rndi(s, 50), 4 + rndi(s, 6), rndi(s, 1024), 0, 0);
      tone(s, l, 1, 2, 48, 976, 255, 50 + rndi(s, 80), 0);
    } else if (l === 3) {
      prim(s, l, 0, T_RAYS, rx, ry, 18 + rndi(s, 10), rndi(s, 1024), 11000, 0, 0);
    } else {
      prim(s, l, 0, T_RING, cx + rnds(s, 250), 1024 + rnds(s, 500), 260 + rndi(s, 160), 16 + rndi(s, 10), 0, 0, 0);
    }
  } else if (m === 4) {
    // ridges one behind another
    if (l === 0) {
      prim(s, l, 0, T_BOX, 0, 0, 1024, 1000 + rndi(s, 400), 0, 0, 0);
      tone(s, l, 1, 0, top, 1400, 255, 50 + rndi(s, 50), 0);
    } else if (l === 1) {
      prim(s, l, 0, T_DISC, 200 + rndi(s, 620), 300 + rndi(s, 500), 120 + rndi(s, 140), 0, 0, 0, 0);
    } else {
      const base = 480 + l * 240 + rnds(s, 60);
      const n = l === 4 ? 1 : 2 + rndi(s, 2);
      for (let k = 0; k < n; k++) {
        const sl = 200 + rndi(s, 260) + l * 40;
        const inv = Math.floor((256 * 256) / isqrt(65536 + ((sl * sl) >> 0)));
        prim(s, l, k, T_PEAK, 60 + rndi(s, 900), base + rnds(s, 120), sl, inv, 0, 0, 0);
      }
      if (l === 2) tone(s, l, 1, 0, base - 300, bot, 90 + rndi(s, 60), 255, 0);
    }
  } else {
    // blocks and discs
    if (l === 0) {
      const x0 = rndi(s, 2) ? 48 : 200 + rndi(s, 200);
      prim(s, l, 0, T_BOX, x0, top + rndi(s, 200), x0 === 48 ? 640 + rndi(s, 300) : 976, 1300 + rndi(s, 600), 0, 0, 0);
      tone(s, l, 1, 2 + rndi(s, 2), 48, 976, 255, 60 + rndi(s, 70), 0);
    } else if (l === 1) {
      prim(s, l, 0, T_DISC, 200 + rndi(s, 620), 500 + rndi(s, 1000), 200 + rndi(s, 160), 0, 0, 0, 0);
    } else if (l === 2) {
      const y0 = 300 + rndi(s, 1300);
      prim(s, l, 0, T_BOX, 0, y0, 1024, y0 + 110 + rndi(s, 80), 0, 0, 0);
      const x0 = 120 + rndi(s, 700);
      prim(s, l, 1, T_BOX, x0, top, x0 + 110 + rndi(s, 80), bot, 0, 0, 0);
    } else if (l === 3) {
      prim(s, l, 0, T_HDISC, 200 + rndi(s, 620), 800 + rndi(s, 800), 240 + rndi(s, 160), 0, 0, 0, 0);
    } else {
      prim(s, l, 0, T_RING, 200 + rndi(s, 620), 400 + rndi(s, 1200), 200 + rndi(s, 120), 64, 0, 0, 0);
      prim(s, l, 1, T_DISC, 200 + rndi(s, 620), 400 + rndi(s, 1200), 80 + rndi(s, 60), 0, 0, 0, 0);
    }
  }
}

// the signed distance from a point to screen l's shapes, Q4, negative inside
function dist(s, l, px, py) {
  const P = s.prim, n = s.np[l];
  let best = 1 << 20;
  for (let k = 0; k < n; k++) {
    const o = (l * NP + k) * PS, t = P[o];
    const a = P[o + 1], b = P[o + 2], c = P[o + 3], d = P[o + 4], e = P[o + 5], f = P[o + 6], g = P[o + 7];
    let sd;
    if (t === T_DISC || t === T_RING || t === T_HDISC || t === T_ARCH) {
      const dx = px - a, dy = py - b;
      const r = isqrt(dx * dx + dy * dy);
      sd = r - c;
      if ((t === T_HDISC || t === T_ARCH) && py >= b && e > 0) {
        // below the arch's middle its sides run straight down to the base
        sd = (dx < 0 ? -dx : dx) - c;
        if (py - e > sd) sd = py - e;
      }
      if (t === T_RING || t === T_ARCH) sd = (sd < 0 ? -sd : sd) - d;
      if ((t === T_HDISC || t === T_ARCH) && py - (e > 0 ? e : b) > sd) sd = py - (e > 0 ? e : b);
    } else if (t === T_BAND) {
      const w = (c * sin10(d * (px >> 4) + e)) >> 14;
      const yt = a + w, yb = b + w;
      sd = yt - py > py - yb ? yt - py : py - yb;
    } else if (t === T_RAYS) {
      const dx = px - a, dy = py - b;
      const r = isqrt(dx * dx + dy * dy);
      if (r < 8) sd = 0;
      else {
        const ux = ((dx * 16384) / r) | 0, uy = ((dy * 16384) / r) | 0;
        const cr = SN[(d + 256) & 1023], sr = SN[d & 1023];
        const rx = (ux * cr + uy * sr) >> 14, ry = (uy * cr - ux * sr) >> 14;
        let pr = 16384, pi = 0;
        for (let i = 0; i < c; i++) {
          const nr = (pr * rx - pi * ry) >> 14;
          pi = (pr * ry + pi * rx) >> 14;
          pr = nr;
        }
        sd = (((e - pi) >> 4) * r) / (c << 10) | 0;
      }
      if (f > 0 && r - f > sd) sd = r - f;
      if (g > 0 && g - r > sd) sd = g - r;
    } else if (t === T_PEAK) {
      let dx = px - a;
      if (dx < 0) dx = -dx;
      sd = ((((dx * c) >> 8) - (py - b)) * d) >> 8;
    } else {
      sd = a - px;
      if (px - c > sd) sd = px - c;
      if (b - py > sd) sd = b - py;
      if (py - d > sd) sd = py - d;
    }
    if (sd < best) best = sd;
  }
  return best;
}

// the tone of screen l at a point, 0..255
function toneAt(s, l, px, py) {
  const A = s.tone, o = l * 8, t = A[o];
  if (t === 0) return 255;
  let u, u0, u1, v0, v1;
  if (t === 1) {
    // along y (axis 0, 1) or x (2, 3); the odd axes run the other way
    const ax = A[o + 1];
    u = ax & 2 ? px : py;
    u0 = A[o + 2];
    u1 = A[o + 3];
    v0 = ax & 1 ? A[o + 5] : A[o + 4];
    v1 = ax & 1 ? A[o + 4] : A[o + 5];
  } else {
    const dx = px - A[o + 1], dy = py - A[o + 2];
    u = isqrt(dx * dx + dy * dy);
    u0 = A[o + 3];
    u1 = A[o + 5];
    v0 = A[o + 4];
    v1 = A[o + 6];
  }
  if (u1 <= u0) return v0;
  if (u <= u0) return v0;
  if (u >= u1) return v1;
  return v0 + (((v1 - v0) * (u - u0)) / (u1 - u0) | 0);
}

// build up to n rows of screen l's stencil
function build(s, l, n) {
  let y = s.gen[l];
  const end = y + n > H ? H : y + n;
  const Q = s.Q, T = s.T, base = l * W * H, tb = l * HW * HH;
  for (; y < end; y++) {
    const py = y * 16 + 8;
    for (let x = 0; x < W; x++) {
      const sd = dist(s, l, x * 16 + 8, py);
      let q = 128 - sd * 3;
      Q[base + y * W + x] = q < 0 ? 0 : q > 255 ? 255 : q;
    }
    if (y & 1) {
      const yh = y >> 1;
      for (let xh = 0; xh < HW; xh++) T[tb + yh * HW + xh] = toneAt(s, l, xh * 32 + 16, yh * 32 + 16);
    }
  }
  s.gen[l] = end;
}

// the screens for the next sheet, every one cut fresh, its inks from light to dark: a variable
// edition, one design in new shapes and new colours on every sheet
function cutScreens(s, deep) {
  const A = deep ? MID : LIGHT, B = deep ? LIGHT : MID, C = deep ? BRIGHT : DARK;
  let prev = -1;
  for (let l = 0; l < NL; l++) {
    let i;
    do {
      i = l === 0 ? A[rndi(s, A.length)] : l === 1 ? B[rndi(s, B.length)] : l === NL - 1 ? C[rndi(s, 3)] : C[rndi(s, C.length)];
    } while (i === prev);
    prev = i;
    freshScreen(s, l, s.motif, i);
  }
}
// a new design every few sheets; deep says the sheet the screens are cut for is a deep stock
function newDesign(s, deep) {
  s.motif = nextMotif(s);
  s.runLeft = 2 + rndi(s, 3);
  cutScreens(s, deep);
}
function nextSheet(s, deep) {
  s.runLeft--;
  if (s.runLeft <= 0) newDesign(s, deep);
  else cutScreens(s, deep);
}

// how many colours a sheet gets, from Screens: two at 0, three at the opening, five at 4; the
// first is on it when it comes from the rack
const nScreens = (s) => 2 + ((s.k2 * 3 + 256) >> 10);

// a pull's slip: a direction and a share of the Register reach
function slip(s, l) {
  const a = rndi(s, 1024), m = 160 + rndi(s, 96);
  s.ux[l] = (SN[(a + 256) & 1023] * m) >> 14;
  s.uy[l] = (SN[a & 1023] * m) >> 14;
  s.jx[l] = 0;
  s.jy[l] = 0;
}

function startScreen(s) {
  const l = s.cur;
  s.ph = PH_LOWER;
  s.pt = 0;
  s.starts++;
  slip(s, l);
  // now and then a sheet slips badly under the screen, never the first of the day
  if (rndi(s, 100) < 4 && s.sheets > 0) {
    s.jx[l] = rnds(s, 8);
    s.jy[l] = rnds(s, 10);
    if (s.jx[l] * s.jx[l] + s.jy[l] * s.jy[l] < 25) s.jy[l] = s.jy[l] < 0 ? -7 : 7;
    s.spoil = 1;
  }
}

function tick(s) {
  s.now++;
  s.pt++;
  s.sa = (s.sa + SUN_A) & 67108863;
  s.sb = (s.sb + SUN_B) & 67108863;
  s.sc = (s.sc + SUN_C) & 67108863;
  const l = s.cur;
  if (s.ph === PH_SWAP) {
    // the next sheet comes from the rack with its first colour on: its stencil is read in as it slides
    if (s.gen[0] < H) build(s, 0, 2);
    if (s.pt >= SWAP) {
      s.stock = s.nstock;
      if (s.gen[0] < H) build(s, 0, H);
      s.printed = 1;
      s.cur = 1;
      s.spoil = 0;
      s.sheets++;
      startScreen(s);
    }
  } else if (s.ph === PH_LOWER) {
    // the stencil is built row by row as the frame comes down over the sheet
    if (s.gen[l] < H) build(s, l, 6);
    if (s.pt >= P_LOWER) {
      if (s.gen[l] < H) build(s, l, H);
      s.ph = PH_FLOOD;
      s.pt = 0;
    }
  } else if (s.ph === PH_FLOOD) {
    if (s.pt >= P_FLOOD) {
      s.ph = PH_WAIT;
      s.pt = 0;
    }
  } else if (s.ph === PH_WAIT) {
    if (s.pt >= P_WAIT) {
      s.ph = PH_PULL;
      s.pt = 0;
    }
  } else if (s.ph === PH_PULL) {
    if (s.pt >= P_PULL) {
      // the ink on the screen runs down, and a low screen starves at the end of the stroke
      s.ro[l] = s.lvl[l] < 90 ? 90 - s.lvl[l] : 0;
      s.lvl[l] -= 20 + rndi(s, 24);
      if (s.lvl[l] < 60) s.lvl[l] = 200 + rndi(s, 56);
      s.tp[l] = s.now;
      s.printed = l + 1;
      s.ph = PH_LIFT;
      s.pt = 0;
    }
  } else if (s.ph === PH_LIFT) {
    if (s.pt >= P_LIFT) {
      s.ph = PH_PAUSE;
      s.pt = 0;
    }
  } else if (s.ph === PH_PAUSE) {
    if (s.pt >= P_PAUSE) {
      if (s.spoil || s.printed >= nScreens(s) || s.printed >= NL) {
        s.ph = PH_HOLD;
        s.pt = 0;
        s.hold = s.spoil ? 40 : 300 + rndi(s, 240);
      } else {
        s.cur = s.printed;
        startScreen(s);
      }
    }
  } else if (s.ph === PH_HOLD) {
    // the Screens knob can ask for more while the sheet waits
    if (!s.spoil && s.printed < nScreens(s) && s.printed < NL && s.pt > 20) {
      s.cur = s.printed;
      startScreen(s);
    } else if (s.pt >= s.hold) {
      // the print goes up to the rack and the next sheet comes down: the screens are recut for it
      // now, and the print leaving is drawn from its last composition
      s.ph = PH_SWAP;
      s.pt = 0;
      s.nstock = nextStock(s);
      nextSheet(s, s.nstock >= DEEP);
      slip(s, 0);
      s.tp[0] = s.now - 200;
    }
  }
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
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.sa = rndi(s, 1024) << 16;
    s.sb = rndi(s, 1024) << 16;
    s.sc = rndi(s, 1024) << 16;
    shuffleStocks(s);
    s.stock = nextStock(s);
    s.motif = rndi(s, 6);
    // the ink in each screen's well, which runs down pull by pull until the printer tops it up
    for (let l = 0; l < NL; l++) s.lvl[l] = 160 + rndi(s, 96);
    newDesign(s, s.stock >= DEEP);
    slip(s, 0);
    build(s, 0, H);
    s.tp[0] = s.now - 200;
    s.printed = 1;
    s.cur = 1;
    startScreen(s);
    // the panel opens halfway down the first sheet's last stroke: the blade finishes, the screen
    // lifts off the new colour, and the print lies there wet
    for (let t = 0; t < 2400; t++) {
      tick(s);
      if (s.ph === PH_HOLD || (s.ph === PH_PULL && s.cur + 1 >= nScreens(s) && s.pt >= P_PULL >> 1)) break;
    }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- drawing ----
// per screen this frame: its offset, the pull's state, its ink across the sheet
const OX = new Int32Array(NL), OY = new Int32Array(NL);
const IR = new Int32Array(NL * W), IG = new Int32Array(NL * W), IB = new Int32Array(NL * W);
const OP = new Int32Array(NL);
let THR = 128, BR = 0, HT = 256, DRY = 0, STARVE = 0, GAIN = 0, COV = 240, POOL = 0;

// whether screen l puts ink at (x, y), the stencil's knobs applied; u, v its halftone place
function inked(s, l, x, y) {
  const xs = x - OX[l], ys = y - OY[l];
  if (xs < 0 || xs >= W || ys < 0 || ys >= s.gen[l]) return 0;
  if (s.pinx[l] >= 0 && xs >= s.pinx[l] && xs < s.pinx[l] + 2 && ys >= s.piny[l] && ys < s.piny[l] + 2) return 1;
  let q = s.Q[l * W * H + ys * W + xs];
  if (q + 110 < THR) return 0;
  const hx = (xs >> 1) + s.nx[l], hy = (ys >> 1) + s.ny[l];
  const ni = (hy & 63) * HW + (hx & 31);
  if (BR) q += ((BN[ni] - 128) * BR) >> 8;
  if (q < THR) return 0;
  const t = s.T[l * HW * HH + (ys >> 1) * HW + (xs >> 1)];
  // halftone: a dot whose area is the tone
  if (HT) {
    const tt = 255 - (((255 - t) * HT) >> 8);
    if (tt < 215) {
      const a = ANG[s.ang[l] * 2], b = ANG[s.ang[l] * 2 + 1];
      const px = xs * 16 + 8, py = ys * 16 + 8, M = PERIOD << 8;
      let u = (px * a + py * b + s.pu[l]) % M, v = (py * a - px * b + s.pv[l]) % M;
      if (u < 0) u += M;
      if (v < 0) v += M;
      const fu = (u >> 8) - (PERIOD >> 1), fv = (v >> 8) - (PERIOD >> 1);
      const r2 = ((tt * (tt + 255) * 25) >> 9) + GAIN;
      if (fu * fu + fv * fv >= r2) return 0;
    }
  }
  // dry brush: the fainter the tone, the more the streaks break
  if (DRY) {
    const d = ((255 - t) * DRY) >> 8;
    if (STK[ni] < d + (DRY >> 1)) return 0;
  }
  // a starved pull skips the mesh, worse toward the end of the stroke when the ink ran low
  const sv = STARVE + ((s.ro[l] * (ys - SY0)) >> 7);
  if (sv > 0 && SKIP[ni] < sv) return 0;
  return q < THR + POOL ? 2 : 1;
}

// lay screen l's ink at column x over the colour c (packed in an array of three)
const C3 = new Int32Array(3);
function lay(l, x, how, opf) {
  const o = l * W + x;
  const ir = IR[o], ig = IG[o], ib = IB[o];
  let op = OP[l];
  if (op < opf) op = opf;
  for (let c = 0; c < 3; c++) {
    const k = c === 0 ? ir : c === 1 ? ig : ib;
    const cur = C3[c];
    const mul = (cur * k) >> 8;
    let tgt = mul + (((k - mul) * op) >> 8);
    if (how === 2) tgt = (tgt * (256 - POOL)) >> 8;
    C3[c] = cur + (((tgt - cur) * COV) >> 8);
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const k1 = s.k1, k3 = s.k3, k4 = s.k4;
  // Stencil: halftone weight peaks at the opening, the brush grows to 1
  HT = 256 - (k1 < 0 ? -k1 : k1);
  BR = k1 > 0 ? (k1 * 360) >> 8 : 0;
  DRY = k1 > 0 ? (k1 * 190) >> 8 : 0;
  // Pressure
  THR = 128 - ((k4 * 72) >> 8);
  GAIN = (k4 * 9) >> 1;
  STARVE = k4 < 0 ? (-k4 * 110) >> 8 : 0;
  COV = k4 < 0 ? 236 + ((k4 * 60) >> 8) : 236 + ((k4 * 20) >> 8);
  POOL = k4 > 0 ? (k4 * 64) >> 8 : 0;
  // Register: up to nine LEDs, growing with the square of the knob
  const rr = k3 + 256, reach = (rr * rr * 9) >> 10; // Q8 LEDs at the end, 0..2304
  const cur = s.cur, ph = s.ph, pt = s.pt;
  const vis = s.printed;
  for (let l = 0; l < NL; l++) {
    OX[l] = ((s.ux[l] * reach) >> 16) + s.jx[l];
    OY[l] = ((s.uy[l] * reach) >> 16) + s.jy[l];
    OP[l] = s.ink[l * 4 + 3];
    const r = s.ink[l * 4], g = s.ink[l * 4 + 1], b = s.ink[l * 4 + 2];
    const fw = s.fnt[l];
    for (let x = 0; x < W; x++) {
      let tr = r, tg = g, tb = b;
      if (fw) {
        let f = ((((x * 16 + 8 - s.fmid[l]) * 256) / fw) | 0) + 128;
        f = f < 0 ? 0 : f > 256 ? 256 : f;
        tr = r + (((s.inkB[l * 3] - r) * f) >> 8);
        tg = g + (((s.inkB[l * 3 + 1] - g) * f) >> 8);
        tb = b + (((s.inkB[l * 3 + 2] - b) * f) >> 8);
      }
      IR[l * W + x] = tr;
      IG[l * W + x] = tg;
      IB[l * W + x] = tb;
    }
  }
  // where the sheets are: sliding up during a swap
  let off = 0, noff = 9999;
  if (ph === PH_SWAP) {
    const e = EASE[(pt * 4096) / SWAP | 0];
    off = -((e * 132) >> 12);
    noff = off + 132;
  }
  const st = STOCKS[s.stock], ns = STOCKS[s.nstock];
  const opf = st[3];
  // the finished layers, composed again only when one is added, the sheet changes or a knob turns;
  // while the print leaves for the rack it keeps its last composition
  const CR = s.CR, CG = s.CG, CB = s.CB, CF = s.CF;
  if (ph !== PH_SWAP) {
    const K = s.ckey;
    if (K[0] !== k1 || K[1] !== k3 || K[2] !== k4 || K[3] !== vis || K[4] !== s.sheets) {
      K[0] = k1;
      K[1] = k3;
      K[2] = k4;
      K[3] = vis;
      K[4] = s.sheets;
      for (let y = SY0; y < SY1; y++)
        for (let x = SX0; x < SX1; x++) {
          C3[0] = st[0];
          C3[1] = st[1];
          C3[2] = st[2];
          let top = 0;
          for (let l = 0; l < vis; l++) {
            const how = inked(s, l, x, y);
            if (how) lay(l, x, how, opf);
            top = how;
          }
          const i = y * W + x;
          CR[i] = C3[0];
          CG[i] = C3[1];
          CB[i] = C3[2];
          CF[i] = (CF[i] & 12) | top;
        }
    }
  }
  // the screen over the sheet: rows covered, and the blade
  let covTop = 0, covBot = -1, blade = -999, flood = -999, phase = 0;
  if (ph === PH_LOWER) {
    covBot = ((EASE[(pt * 4096) / P_LOWER | 0] * 136) >> 12) - 4;
    phase = 1;
  } else if (ph === PH_FLOOD) {
    covBot = H;
    flood = H * 16 + 32 - ((EASE[(pt * 4096) / P_FLOOD | 0] * (H * 16 + 64)) >> 12);
    phase = 2;
  } else if (ph === PH_WAIT) {
    covBot = H;
    phase = 3;
  } else if (ph === PH_PULL) {
    covBot = H;
    blade = ((EASE[(pt * 4096) / P_PULL | 0] * (H * 16 + 96)) >> 12) - 48;
    phase = 4;
  } else if (ph === PH_LIFT) {
    covBot = H - ((EASE[(pt * 4096) / P_LIFT | 0] * 136) >> 12);
    phase = 5;
  }
  // the current screen's open mesh, worked out again while its stencil is read in or a knob turns
  if (phase) {
    const M = s.mkey;
    if (M[0] !== k1 || M[1] !== k3 || M[2] !== k4 || M[3] !== cur || M[4] !== s.gen[cur] || M[5] !== s.starts) {
      M[0] = k1;
      M[1] = k3;
      M[2] = k4;
      M[3] = cur;
      M[4] = s.gen[cur];
      M[5] = s.starts;
      for (let y = SY0; y < SY1; y++)
        for (let x = SX0; x < SX1; x++) {
          const i = y * W + x;
          CF[i] = (CF[i] & 3) | (inked(s, cur, x, y) << 2);
        }
    }
  }
  // wet ink's shine
  const lastL = vis - 1;
  let wet = 0;
  if (lastL >= 0 && ph !== PH_SWAP) {
    const age = s.now - s.tp[lastL];
    wet = age < 200 ? 200 - age : 0;
  }
  // the sun: where its patch is and how bright, a cloud across it now and then
  const scx = 512 + ((470 * sinQ(s.sa)) >> 14), scy = 1024 + ((900 * sinQ(s.sb)) >> 14);
  const sI = 150 + ((106 * (sinQ(s.sc) + 16384)) >> 15);
  const emu = EMU[s.emu[cur]];
  const lr = s.ink[cur * 4], lg = s.ink[cur * 4 + 1], lb = s.ink[cur * 4 + 2];
  for (let y = 0; y < H; y++) {
    const ly = LY[y];
    // which sheet this row shows, and where on it
    let sy = y - off, sheet = 0;
    if (sy >= SY1 + 2) {
      sy = y - noff;
      sheet = 1;
    }
    const onSheet = sy >= SY0 && sy < SY1;
    const covered = phase && y >= covTop && y < covBot;
    for (let x = 0; x < W; x++) {
      let r, g, b;
      const onX = x >= SX0 && x < SX1;
      let topHow = 0;
      if (onSheet && onX) {
        if (sheet === 0) {
          const i = sy * W + x;
          r = CR[i];
          g = CG[i];
          b = CB[i];
          topHow = CF[i] & 3;
        } else {
          // the sheet coming down from the rack, its first colour on
          C3[0] = ns[0];
          C3[1] = ns[1];
          C3[2] = ns[2];
          const how = inked(s, 0, x, sy);
          if (how) lay(0, x, how, ns[3]);
          r = C3[0];
          g = C3[1];
          b = C3[2];
        }
      } else {
        // the bed, darker at the sheet's lower and right edge, and its tabs of tape
        r = 40;
        g = 42;
        b = 44;
        if (sheet === 0 && ((sy === SY1 && onX) || (x === SX1 && onSheet)) && ph !== PH_SWAP) {
          r = 14;
          g = 14;
          b = 16;
        }
        if ((x < 2 && ((y >= 28 && y < 34) || (y >= 92 && y < 98))) || (y >= 124 && y < 126 && x >= 28 && x < 36)) {
          r = 92;
          g = 88;
          b = 74;
        }
      }
      // the screen over it
      if (covered) {
        const open = onSheet && onX ? CF[sy * W + x] >> 2 : 0;
        const yq = y * 16 + 8;
        if (open) {
          let state = 0; // 0 dry mesh, 1 ink in the mesh, 2 printed
          if (phase === 2) state = yq > flood ? 1 : 0;
          else if (phase === 3) state = 1;
          else if (phase === 4) state = yq < blade ? 2 : 1;
          else if (phase === 5) state = 3;
          if (state === 2) {
            C3[0] = r;
            C3[1] = g;
            C3[2] = b;
            lay(cur, x, open, opf);
            r = (C3[0] * 225) >> 8;
            g = (C3[1] * 225) >> 8;
            b = (C3[2] * 225) >> 8;
          } else if (state === 1) {
            r = (r * 118 + IR[cur * W + x] * 92) >> 8;
            g = (g * 118 + IG[cur * W + x] * 92) >> 8;
            b = (b * 118 + IB[cur * W + x] * 92) >> 8;
          } else {
            r = (r * 225) >> 8;
            g = (g * 225) >> 8;
            b = (b * 225) >> 8;
          }
        } else {
          // the emulsion is a coloured film: the print shows through it in its colour, and it
          // catches light of its own, which is what shows of it over a deep sheet
          const ef = 56 + (opf >> 1);
          r = ((r * (64 + emu[0])) >> 8) + ((emu[0] * ef) >> 8);
          g = ((g * (64 + emu[1])) >> 8) + ((emu[1] * ef) >> 8);
          b = ((b * (64 + emu[2])) >> 8) + ((emu[2] * ef) >> 8);
        }
        // the frame's edge as it comes down or lifts
        if ((phase === 1 || phase === 5) && y === covBot - 1) {
          r = (r * 150) >> 8;
          g = (g * 150) >> 8;
          b = (b * 150) >> 8;
        }
      } else if (topHow && wet) {
        // fresh ink shines, with the lamp's reflection in a band across it
        const sh = (wet * (40 + GLOSS[x * 2 + y])) >> 8;
        r += ((255 - r) * sh) >> 9;
        g += ((255 - g) * sh) >> 9;
        b += ((255 - b) * sh) >> 9;
      }
      // the flood bar and the squeegee
      if (phase === 2) {
        const d = y * 16 + 8 - flood;
        if (d >= -8 && d < 8) {
          r = 120; g = 124; b = 130;
        } else if (d >= -40 && d < -8) {
          r = (r * 80 + lr * 150) >> 8;
          g = (g * 80 + lg * 150) >> 8;
          b = (b * 80 + lb * 150) >> 8;
        }
      } else if (phase === 4) {
        const d = y * 16 + 8 - blade;
        if (d >= -24 && d < 0) {
          r = 34; g = 34; b = 40;
        } else if (d >= -40 && d < -24) {
          r = (r * 110) >> 8;
          g = (g * 110) >> 8;
          b = (b * 110) >> 8;
        } else if (d >= 0 && d < 16) {
          r = lr + ((255 - lr) >> 2);
          g = lg + ((255 - lg) >> 2);
          b = lb + ((255 - lb) >> 2);
        } else if (d >= 16 && d < 40) {
          r = (lr * 200) >> 8;
          g = (lg * 200) >> 8;
          b = (lb * 200) >> 8;
        }
      }
      const lx = LX[x];
      r = (r * lx * ly) >> 16;
      g = (g * lx * ly) >> 16;
      b = (b * lx * ly) >> 16;
      // the window's patch of sun, the rest of the bed in the room's shade
      const pv = y * 16 + 8 - scy;
      const pu = x * 16 + 8 - scx - ((pv * SUN_SHEAR) >> 8);
      const au = pu < 0 ? -pu : pu, av = pv < 0 ? -pv : pv;
      let inn = 0;
      if (au < SUN_W && av < SUN_H) {
        let eu = ((SUN_W - au) * 256) / SUN_EDGE | 0, ev = ((SUN_H - av) * 256) / SUN_EDGE | 0;
        if (eu > 256) eu = 256;
        if (ev > 256) ev = 256;
        inn = (((eu * ev) >> 8) * sI) >> 8;
      }
      // in the sun the colours warm and even black paper greys a little
      r = (r * (190 + ((80 * inn) >> 8))) >> 8;
      g = (g * (190 + ((70 * inn) >> 8))) >> 8;
      b = (b * (190 + ((46 * inn) >> 8))) >> 8;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      r += ((255 - r) * inn * 56) >> 16;
      g += ((255 - g) * inn * 50) >> 16;
      b += ((255 - b) * inn * 40) >> 16;
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
    }
  }
}
