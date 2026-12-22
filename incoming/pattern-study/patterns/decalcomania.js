// ===== Patternflow pattern =====
// Title:   Decalcomania
// Family:  decalcomania
// Idea:    Blots of gouache are squeezed flat under a clear sheet on black paper, and when the sheet is peeled away the air that rushes into the opening gap splits the paint into branching fingers, so each peel leaves a new fern of colour standing in relief behind the lifting edge; a few fresh blots land on the wet print, the sheet comes down again, squeezes the ferns into marbled blots, and peels them into the next.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 552; decalcomania (Oscar Dominguez, 1936), whose ferns are the viscous fingering of a peeled Hele-Shaw cell (Saffman and Taylor, 1958)
// Round:   552
// ===============================
// @matrix 64x128
// @knobs Thin=-1..1, Blots=0..4, Peel=-1..1, Press=-1..1
//
// Knob 1: Thin. How much water is in the gouache. At -1 a stiff paste that opens into a few broad fingers and leaves heavy matt ridges with bare paper between; at the opening a creamy gouache; at 1 a wash that splits into many fine fingers, leaves a veil of colour in every finger and stays glossy long after the peel.
// Knob 2: Blots. How many fresh blots land before each press: two, three, four at the opening, five or six. Few blots keep the colours apart in islands; many crowd and marble into each other.
// Knob 3: Peel. How the sheet comes off. At -1 it is drawn off straight from one edge and the fingers run as long parallel veins; at the opening it hinges a little, so the edge sweeps in a wide arc; at 1 it swings off from a corner and the fingers fan out from it, splitting as they spread.
// Knob 4: Press. How hard the hand presses. Lightly, the blots stay small and thick and peel into coarse ferns with black paper between them; hard, they squeeze into one thin film that covers the board and peels into fine lace.
//
// The board. Black paper under a warm lamp. Paint lies on it as a thickness and three absorbances, one per channel, so blots mix the way pigments do: yellow into blue makes green, not grey. A thick paint covers the paper and shows its colour, a thin one lets the black through. The lamp rakes across the paint, so ridges are lit on one flank and shaded on the other, and while the paint is wet the crests catch the lamp as glints.
//
// One print. Fresh blots land one by one, each a round cap of paint. The sheet is laid on from one end and the hand bears down until the sheet stands at a set gap above the paper: paint standing above the gap is pushed to where it stands lower, on a grid of 2x2 LEDs, so each blot spreads into a flat pool with a sharp rim, pools that meet push into each other with their colours, and paint thinner than the gap is left as it lay. The sheet is clear; only a narrow streak of the lamp lies on it. Then the sheet is peeled. Its edge is an arc round a hinge point, and the edge's distance from the hinge is how far the peel has come. Along the edge a row of air fingers advances: a finger wider than its neighbours draws the air from them and grows while they narrow, one grown too wide splits and its halves lean apart, one squeezed too thin closes, and where a ridge between two fingers grows broad a new finger opens inside it at half its neighbours' width. Behind the edge the paint is left as a thin veil in every finger and heaped into a ridge between neighbours, and the sheet takes away two fifths of it. The print then rests while the lamp drifts and the gloss dries off the crests.
//
// The run. The prints follow each other, every one pressed from the last with a few fresh blots, so the colours drift and marble, and the pigments the blots are drawn from shift every few prints. Now and then the board is wiped with a rag before the blots land, and the next print starts on bare black paper with a faint stain.
//
// Time. A print takes about 18 seconds: the blots one to two, the laying of the sheet a little over one, the press one and a half, the peel five and the rest nine. The lamp swings on 73- and 131-second paths and the gloss streak on a 22-second one. The first update runs a whole print and part of the next, so the panel opens a third of the way through a peel.
//
// The device twin, decalcomania.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, N = W * H;
const CW = 32, CH = 64, CN = CW * CH; // the squeeze runs on a grid of 2x2 LEDs
const TICK = 33333; // the loops run 30 times a second
const NU = 160; // places along the peeling edge
const NFG = 64; // most fingers along it at once
const PEEL_T = 150; // ticks a peel takes
const REST_T = 270; // ticks a print rests
const LAY_T = 36, PRESS_T = 44, DROP_GAP = 9;
const DROP = 0, LAY = 1, PRESS = 2, PEELING = 3, REST = 4, WIPE = 5;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// what a pigment lets back, Q8, for an absorbance in 32nds: e to the minus a/32
const EXPT = new Int32Array(512);
{
  let v = 65536;
  for (let i = 0; i < 512; i++) { EXPT[i] = v >> 8; v = Math.floor((v * 63519) / 65536); }
}
// the lamp as each channel of paint gives it back
const LR = new Int32Array(512), LG = new Int32Array(512), LB = new Int32Array(512);
for (let i = 0; i < 512; i++) { LR[i] = (246 * EXPT[i]) >> 8; LG[i] = (236 * EXPT[i]) >> 8; LB[i] = (218 * EXPT[i]) >> 8; }
// 1/n, Q16
const RCP = new Int32Array(1024);
for (let i = 1; i < 1024; i++) RCP[i] = idiv(65536, i);
// how much of the paper a thickness hides, Q8
const OPT = new Int32Array(256);
for (let h = 0; h < 256; h++) { const a = (h * 37) >> 5; OPT[h] = 256 - EXPT[a > 511 ? 511 : a]; }
// smoothstep, Q8
const SM = new Int32Array(256);
for (let i = 0; i < 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
// a ridge's section across its width, Q8: a rounded crest
const CREST = new Int32Array(65);
for (let i = 0; i <= 64; i++) CREST[i] = SIN[i * 8] >> 6;
// the turn of 2^-i, 65536 a turn, for the arctangent
const ATN = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0];
// the angle of (x, y), 65536 a turn
function atan2q(y, x) {
  let a = 0;
  if (x < 0) { x = -x; y = -y; a = 32768; }
  for (let i = 0; i < 16; i++) {
    const xs = x >> i, ys = y >> i;
    if (y > 0) { x += ys; y -= xs; a += ATN[i]; } else { x -= ys; y += xs; a -= ATN[i]; }
  }
  return a & 65535;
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

// gouache, as absorbances in 32nds for red, green and blue
const PIG = [
  [5, 74, 85], // cadmium red
  [7, 81, 26], // quinacridone magenta
  [39, 90, 19], // dioxazine violet
  [74, 51, 9], // ultramarine
  [81, 22, 8], // cerulean
  [103, 28, 39], // phthalo green
  [3, 7, 96], // cadmium yellow
  [2, 26, 103], // cadmium orange
  [2, 2, 3], // titanium white
];
const PAPER = [13, 12, 16];

function newState() {
  return {
    init: 0, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15, kk: -1,
    // the paint at every LED: thickness and absorbance per channel
    HT: new Uint8Array(N), AR: new Uint8Array(N), AG: new Uint8Array(N), AB: new Uint8Array(N),
    // the squeeze's grid: thickness, the sum over its four LEDs, and absorbance
    HC: new Int32Array(CN), CR: new Int32Array(CN), CG: new Int32Array(CN), CB: new Int32Array(CN), TC: new Uint8Array(CN),
    // the peel: each LED's distance behind the edge's start and its place along the edge; LEDs bucketed by distance
    SS: new Uint8Array(N), SU: new Uint8Array(N), IDX: new Uint16Array(N), AN: new Uint16Array(N), SOFF: new Int32Array(258), FILL: new Int32Array(256),
    // along the edge: paint met, the fingers, and the factor the paint is left with
    HU: new Int32Array(NU), PRO: new Int32Array(NU),
    FC: new Int32Array(NFG), FW: new Int32Array(NFG), FV: new Int32Array(NFG), nf: 0,
    // the print's course
    phase: DROP, pt: 0, cycle: 0, nb: 4, front: 0, sdone: 0, smax: 0, fs: 0, r0: 0, sig: 256, layDir: 1, layRow: 0,
    wet: 0, pal: 0, sinceWipe: 0, it: 2, kp: 24, gap: 120,
    // knob-built: thickness to colour strength, the finger width, the veil left in a finger
    TH: new Int32Array(256), lam: 2048, film: 40, keep: 156, gloss: 256,
    // clocks, 32-bit turns
    pl1: 0, pl2: 0, ps: 0,
  };
}

// the knobs into the paint and the press
function knobs(s) {
  const key = ((s.k1 + 256) * 1031 + s.k3 + 256) * 1031 + s.k4 + 256;
  if (key === s.kk) return;
  s.kk = key;
  const t = s.k1; // -256 paste .. 256 wash
  // thickness at which the colour is full: a wash needs more paint to reach it
  const hs = 40 + ((t + 256) * 70 >> 9);
  for (let h = 0; h < 256; h++) s.TH[h] = h >= hs ? 256 : 150 + idiv(h * 106, hs);
  // a finger and its ridge, in LEDs Q8: 14 for a paste, 10 for gouache, 6 for a wash
  s.lam = 2560 - ((t * 1024) >> 8);
  s.film = 8 + ((t + 256) * 32 >> 9);
  s.gloss = 200 + ((t + 256) * 120 >> 9);
  // the press: the gap the sheet is pressed down to, and how fast paint above it flows
  s.gap = 150 - ((s.k4 + 256) * 110 >> 9); // 150 lightly .. 40 hard
  s.it = 2;
  s.kp = 40 + ((t + 256) * 40 >> 9);
}

// one blot of fresh paint, a round cap at (cx, cy) of radius r LEDs
function blot(s, cx, cy, r, p) {
  const r2 = r * r, inv = idiv(65536, r2);
  const pr = PIG[p][0], pg = PIG[p][1], pb = PIG[p][2];
  const x0 = Math.max(0, cx - r), x1 = Math.min(W - 1, cx + r), y0 = Math.max(0, cy - r), y1 = Math.min(H - 1, cy + r);
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, q = ((dx * dx + dy * dy) * inv) >> 8;
      if (q >= 256) continue;
      const i = y * W + x, h0 = s.HT[i];
      const add = 250 - ((q * q * 250) >> 16);
      const m = (add * RCP[h0 + add]) >> 8; // the share of fresh paint, Q8
      s.AR[i] += ((pr - s.AR[i]) * m) >> 8;
      s.AG[i] += ((pg - s.AG[i]) * m) >> 8;
      s.AB[i] += ((pb - s.AB[i]) * m) >> 8;
      const h = h0 + add;
      s.HT[i] = h > 255 ? 255 : h;
    }
  }
}

function dropBlot(s) {
  // three tries, and the blot lands where the paint is thinnest of them
  let bx = 0, by = 0, best = 1 << 30;
  for (let k = 0; k < 3; k++) {
    const x = 8 + rndi(48), y = 10 + rndi(108);
    const h = s.HT[y * W + x] + s.HT[y * W + (x > 4 ? x - 4 : x)] + s.HT[(y > 6 ? y - 6 : y) * W + x];
    if (h < best) { best = h; bx = x; by = y; }
  }
  const r = 9 + rndi(5) + (s.nb <= 3 ? 2 : 0);
  // pigments from a window of four that shifts every few prints; now and then white
  const p = rndi(9) === 0 ? 8 : (s.pal + rndi(4)) % 8;
  blot(s, bx, by, r, p);
}

// the squeeze grid from the LEDs, before the sheet goes down
function gather(s) {
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    const c = cy * CW + cx, i = cy * 2 * W + cx * 2;
    let hs = 0, sr = 0, sg = 0, sb = 0;
    for (let k = 0; k < 4; k++) {
      const j = i + (k & 1) + (k >> 1) * W, h = s.HT[j];
      hs += h; sr += h * s.AR[j]; sg += h * s.AG[j]; sb += h * s.AB[j];
    }
    s.HC[c] = hs;
    s.TC[c] = 0;
    if (hs > 0) { s.CR[c] = idiv(sr, hs); s.CG[c] = idiv(sg, hs); s.CB[c] = idiv(sb, hs); }
  }
}

// a squeeze step on the rows the sheet covers: paint standing above the sheet's gap is pushed to where it stands lower
function squeeze(s, cy0, cy1, g4) {
  const HC = s.HC, CR = s.CR, CG = s.CG, CB = s.CB, TC = s.TC, kp = s.kp;
  for (let cy = cy0; cy < cy1; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      const i = cy * CW + cx;
      for (let k = 0; k < 2; k++) {
        if (k === 0 ? cx === CW - 1 : cy === cy1 - 1) continue;
        const j = k === 0 ? i + 1 : i + CW;
        const hi = HC[i], hj = HC[j];
        const ei = hi > g4 ? hi - g4 : 0, ej = hj > g4 ? hj - g4 : 0;
        const d = ei - ej;
        const ad = d < 0 ? -d : d;
        if (ad < 8) continue; // a little slack, so paint at rest under the sheet stays put
        let f = (ad * kp) >> 8;
        const dh = hi > hj ? hi - hj : hj - hi;
        if (f > dh >> 2) f = dh >> 2;
        if (f === 0) continue;
        const a = d > 0 ? i : j, b = d > 0 ? j : i;
        const hb = HC[b];
        const m = (f * RCP[(hb + f) >> 2]) >> 10;
        CR[b] += ((CR[a] - CR[b]) * m) >> 8;
        CG[b] += ((CG[a] - CG[b]) * m) >> 8;
        CB[b] += ((CB[a] - CB[b]) * m) >> 8;
        HC[a] -= f;
        HC[b] = hb + f;
        TC[a] = 1;
        TC[b] = 1;
      }
    }
  }
}

// the squeezed paint back onto the LEDs of rows y0..y1, read between the grid's cells
function spread(s, y0, y1) {
  const HC = s.HC, CR = s.CR, CG = s.CG, CB = s.CB, TC = s.TC;
  for (let y = y0; y < y1; y++) {
    const fy = ((y * 2 + 1) - 2) * 64; // Q8 cells from the first cell's middle, before clamping
    let c0 = fy >> 8, wy = fy & 255;
    if (fy < 0) { c0 = 0; wy = 0; }
    let c1 = c0 + 1;
    if (c1 >= CH) { c1 = CH - 1; if (c0 >= CH) c0 = CH - 1; }
    for (let x = 0; x < W; x++) {
      const fx = ((x * 2 + 1) - 2) * 64;
      let d0 = fx >> 8, wx = fx & 255;
      if (fx < 0) { d0 = 0; wx = 0; }
      let d1 = d0 + 1;
      if (d1 >= CW) d1 = CW - 1;
      const a = c0 * CW + d0, b = c0 * CW + d1, c = c1 * CW + d0, d = c1 * CW + d1;
      if (!(TC[a] | TC[b] | TC[c] | TC[d])) continue;
      const w00 = ((256 - wx) * (256 - wy)) >> 8, w01 = (wx * (256 - wy)) >> 8, w10 = ((256 - wx) * wy) >> 8, w11 = (wx * wy) >> 8;
      const i = y * W + x;
      const h = (HC[a] * w00 + HC[b] * w01 + HC[c] * w10 + HC[d] * w11) >> 10;
      s.HT[i] = h > 255 ? 255 : h;
      s.AR[i] = (CR[a] * w00 + CR[b] * w01 + CR[c] * w10 + CR[d] * w11) >> 8;
      s.AG[i] = (CG[a] * w00 + CG[b] * w01 + CG[c] * w10 + CG[d] * w11) >> 8;
      s.AB[i] = (CB[a] * w00 + CB[b] * w01 + CB[c] * w10 + CB[d] * w11) >> 8;
    }
  }
}

// the peel's hinge and every LED's place on the arc
function startPeel(s) {
  // the hinge: Peel -1 far away so the edge runs straight, 1 just past a corner
  const t = 256 - s.k3; // 0 .. 512
  const sh = t >> 7, D = (80 << sh) + (((80 << sh) * (t & 127)) >> 7); // 80 .. 1280 LEDs
  const phi = rndi(1024);
  const px = (32 << 2) + ((cosq(phi) * D) >> 12), py = (64 << 2) + ((sinq(phi) * D) >> 12); // Q2
  const toward = atan2q(-sinq(phi), -cosq(phi));
  const RR = s.IDX, AN = s.AN; // each LED's radius and angle, before the bucket sort
  let rmin = 1 << 30, amin = 1 << 30, amax = -(1 << 30);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x << 2) + 2 - px, dy = (y << 2) + 2 - py;
    const r = isqrt(dx * dx + dy * dy); // Q2
    const a = ((atan2q(dy, dx) - toward + 32768) & 65535) - 32768;
    const i = y * W + x;
    RR[i] = r;
    AN[i] = a + 32768;
    if (r < rmin) rmin = r;
    if (a < amin) amin = a;
    if (a > amax) amax = a;
  }
  const span = amax - amin + 1;
  let smax = 0;
  for (let i = 0; i < N; i++) {
    let sv = (RR[i] - rmin) >> 2;
    if (sv > 255) sv = 255;
    s.SS[i] = sv;
    if (sv > smax) smax = sv;
    s.SU[i] = idiv((AN[i] - 32768 - amin) * (NU - 1), span);
  }
  // LEDs bucketed by their distance
  const SOFF = s.SOFF, FILL = s.FILL;
  SOFF.fill(0);
  FILL.fill(0);
  for (let i = 0; i < N; i++) SOFF[s.SS[i] + 1]++;
  for (let k = 0; k < 256; k++) SOFF[k + 1] += SOFF[k];
  for (let i = 0; i < N; i++) { const k = s.SS[i]; s.IDX[SOFF[k] + FILL[k]] = i; FILL[k]++; }
  s.smax = smax;
  s.r0 = rmin >> 2;
  s.front = 0;
  s.sdone = 0;
  s.fs = idiv((smax + 2) << 8, PEEL_T);
  // the arc's angle in radians, Q8, for LEDs per place along it
  s.sig = idiv(span * 1608, 65536);
  // the first fingers, evenly along the edge
  s.nf = 0;
  const w0 = laneWidth(s, 0);
  for (let u = w0 >> 1; u < (NU << 8) && s.nf < NFG; u += w0) {
    s.FC[s.nf] = u + rndi(w0 >> 2);
    s.FW[s.nf] = w0 >> 3;
    s.FV[s.nf] = 0;
    s.nf++;
  }
}

// a finger's width in places along the edge, Q8, for paint of thickness h at distance sd
function laneWidth(s, sd) {
  const r = s.r0 + sd + 1;
  const ledPer = idiv(s.sig * r, NU); // LEDs per place, Q8
  const per = ledPer < 16 ? 16 : ledPer;
  return idiv(s.lam * 256, per); // a finger and its ridge, in places, Q8
}

// the peel advances one LED: the fingers move on and the paint behind the edge is left as veil and ridge
function peelStep(s, sd) {
  const HU = s.HU, PRO = s.PRO, FC = s.FC, FW = s.FW, FV = s.FV;
  const a = s.SOFF[sd], b = s.SOFF[sd + 1];
  HU.fill(0);
  const CU = PRO; // counts, reused
  CU.fill(0);
  for (let k = a; k < b; k++) { const i = s.IDX[k], u = s.SU[i]; HU[u] += s.HT[i]; CU[u]++; }
  // the paint met at each place, carried over where the edge has no LED there
  let last = 0;
  for (let u = 0; u < NU; u++) { if (CU[u]) { HU[u] = idiv(HU[u], CU[u]); last = HU[u]; } else HU[u] = last; }
  const lane = laneWidth(s, sd);
  // the fingers wander and compete: one wider than its neighbours draws the air from them and grows, they narrow
  let n = s.nf;
  for (let f = 0; f < n; f++) {
    const u = clamp(FC[f] >> 8, 0, NU - 1);
    const target = ((lane * (64 + HU[u])) >> 8) >> 2; // half-width, Q8 places
    const nbw = ((f > 0 ? FW[f - 1] : FW[f]) + (f + 1 < n ? FW[f + 1] : FW[f])) >> 1;
    const q = (target >> 3) + 1;
    FV[f] += (rndi(97) - 48) - (FV[f] >> 4);
    FC[f] += FV[f] >> 1;
    FW[f] += ((FW[f] - nbw) >> 3) + ((target - FW[f]) >> 5) + rndi(q * 2 + 1) - q;
    if (FW[f] < 48) FW[f] = 48;
  }
  // fingers that wander off the edge's ends are gone
  let m = 0;
  for (let f = 0; f < n; f++) {
    if (FC[f] + FW[f] < 0 || FC[f] - FW[f] >= (NU << 8)) continue;
    FC[m] = FC[f]; FW[m] = FW[f]; FV[m] = FV[f]; m++;
  }
  n = m;
  // split the wide ones, from the end so the order holds; the two halves lean apart
  for (let f = n - 1; f >= 0; f--) {
    const u = clamp(FC[f] >> 8, 0, NU - 1);
    const target = ((lane * (64 + HU[u])) >> 8) >> 2;
    if (FW[f] > target * 2 && n < NFG) {
      for (let g = n; g > f + 1; g--) { FC[g] = FC[g - 1]; FW[g] = FW[g - 1]; FV[g] = FV[g - 1]; }
      const hw = FW[f] >> 1;
      FC[f + 1] = FC[f] + hw; FW[f + 1] = (hw * 3) >> 2; FV[f + 1] = FV[f] + 192;
      FC[f] -= hw; FW[f] = (hw * 3) >> 2; FV[f] -= 192;
      n++;
    }
  }
  // close the fingers their neighbours squeeze, and open new ones, half as wide as their neighbours, in broad ridges
  for (let f = 0; f + 1 < n; f++) {
    const gap = (FC[f + 1] - FW[f + 1]) - (FC[f] + FW[f]);
    if (gap < 64 || FW[f] <= 48 || FW[f + 1] <= 48) {
      // the narrower closes
      const kill = FW[f] < FW[f + 1] ? f : f + 1;
      const keep = kill === f ? f + 1 : f;
      FW[keep] += FW[kill] >> 2;
      for (let g = kill; g + 1 < n; g++) { FC[g] = FC[g + 1]; FW[g] = FW[g + 1]; FV[g] = FV[g + 1]; }
      n--;
      f--;
    }
  }
  for (let f = 0; f + 1 < n && n < NFG; f++) {
    const gap = (FC[f + 1] - FW[f + 1]) - (FC[f] + FW[f]);
    if (gap > lane) {
      for (let g = n; g > f + 1; g--) { FC[g] = FC[g - 1]; FW[g] = FW[g - 1]; FV[g] = FV[g - 1]; }
      FC[f + 1] = FC[f] + FW[f] + (gap >> 1); FW[f + 1] = (FW[f] + FW[f + 2]) >> 2; FV[f + 1] = rndi(33) - 16;
      n++;
      f++;
    }
  }
  // at the two ends of the edge
  if (n < NFG && n > 0 && FC[0] - FW[0] > lane) {
    for (let g = n; g > 0; g--) { FC[g] = FC[g - 1]; FW[g] = FW[g - 1]; FV[g] = FV[g - 1]; }
    FC[0] = FC[1] - FW[1] - (lane >> 1); FW[0] = FW[1] >> 1; FV[0] = 0; n++;
  }
  if (n < NFG && n > 0 && (NU << 8) - (FC[n - 1] + FW[n - 1]) > lane) {
    FC[n] = FC[n - 1] + FW[n - 1] + (lane >> 1); FW[n] = FW[n - 1] >> 1; FV[n] = 0; n++;
  }
  s.nf = n;
  // what the paint is left with along the edge: a veil in each finger, a ridge between, and the sheet takes some
  const film = s.film, keep = s.keep;
  PRO.fill(-1);
  for (let f = 0; f < n; f++) {
    const lo = (FC[f] - FW[f]) >> 8, hi = (FC[f] + FW[f]) >> 8;
    for (let u = lo < 0 ? 0 : lo; u <= hi && u < NU; u++) PRO[u] = film;
  }
  for (let f = 0; f <= n; f++) {
    const lo = f === 0 ? 0 : ((FC[f - 1] + FW[f - 1]) >> 8) + 1;
    const hi = f === n ? NU - 1 : ((FC[f] - FW[f]) >> 8) - 1;
    if (hi < lo) continue;
    const width = hi - lo + 1;
    // the paint pushed out of the fingers on either side heaps into this ridge
    const pushed = (f > 0 ? FW[f - 1] : 0) + (f < n ? FW[f] : 0);
    const heap = 256 + idiv(((pushed >> 8) + 1) * (256 - film), width + 1);
    const step = idiv(64 << 8, width + 1);
    let ph = step;
    for (let u = lo; u <= hi; u++, ph += step) {
      const c = CREST[ph >> 8 > 64 ? 64 : ph >> 8];
      PRO[u] = film + (((heap - film) * (160 + ((c * 150) >> 8))) >> 8);
    }
  }
  for (let u = 0; u < NU; u++) if (PRO[u] < 0) PRO[u] = film;
  for (let k = a; k < b; k++) {
    const i = s.IDX[k];
    const h = (((s.HT[i] * PRO[s.SU[i]]) >> 8) * keep) >> 8;
    s.HT[i] = h > 255 ? 255 : h;
  }
}

function nextCycle(s) {
  s.cycle++;
  s.sinceWipe++;
  if (s.cycle % 3 === 0) s.pal = (s.pal + 1 + rndi(2)) % 8;
  if (s.sinceWipe > 4 && rndi(4) === 0) { s.phase = WIPE; s.sinceWipe = 0; }
  else s.phase = DROP;
  s.pt = 0;
}

function tick(s) {
  s.pl1 = (s.pl1 + 1960891) >>> 0; // 73 s
  s.pl2 = (s.pl2 + 1092708) >>> 0; // 131 s
  s.ps = (s.ps + 6507796) >>> 0; // 22 s, the sheet's sheen
  s.pt++;
  if (s.phase === WIPE) {
    // a rag drawn down the board leaves a stain
    const y0 = ((s.pt - 1) * H) / 30 | 0, y1 = (s.pt * H) / 30 | 0;
    for (let y = y0; y < y1 && y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; s.HT[i] = (s.HT[i] * 36) >> 8; }
    if (s.pt >= 30) { s.phase = DROP; s.pt = 0; }
  } else if (s.phase === DROP) {
    s.nb = 2 + ((s.k2 + 128) >> 8);
    if (s.pt % DROP_GAP === 1 && ((s.pt / DROP_GAP) | 0) < s.nb) dropBlot(s);
    if (s.pt >= s.nb * DROP_GAP + 8) {
      s.phase = LAY; s.pt = 0;
      s.layDir = rndi(2);
      gather(s);
      s.wet = 256;
    }
  } else if (s.phase === LAY) {
    // the sheet goes down from one end: the rows it covers are squeezed
    const rows = idiv(s.pt * CH, LAY_T);
    const cy0 = s.layDir ? 0 : CH - rows, cy1 = s.layDir ? rows : CH;
    const lg = s.gap > 200 ? s.gap : 200;
    for (let k = 0; k < s.it; k++) squeeze(s, cy0, cy1, lg << 2);
    spread(s, cy0 * 2, cy1 * 2);
    s.layRow = s.layDir ? rows * 2 : H - rows * 2;
    if (s.pt >= LAY_T) { s.phase = PRESS; s.pt = 0; }
  } else if (s.phase === PRESS) {
    // the hand bears down: the gap closes over the first two thirds of the press
    const lg = s.gap > 200 ? s.gap : 200;
    const q = s.pt * 3 >= PRESS_T * 2 ? 256 : idiv(s.pt * 384, PRESS_T);
    const g = lg - (((lg - s.gap) * SM[q > 255 ? 255 : q]) >> 8);
    for (let k = 0; k < s.it; k++) squeeze(s, 0, CH, g << 2);
    spread(s, 0, H);
    if (s.pt >= PRESS_T) { s.phase = PEELING; s.pt = 0; startPeel(s); }
  } else if (s.phase === PEELING) {
    s.front += s.fs;
    const to = s.front >> 8;
    while (s.sdone <= to && s.sdone <= s.smax) { peelStep(s, s.sdone); s.sdone++; }
    if (s.sdone > s.smax) { s.phase = REST; s.pt = 0; }
  } else if (s.phase === REST) {
    s.wet -= s.wet >> 6;
    if (s.pt >= REST_T) nextCycle(s);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  knobs(s);
  if (!s.init) {
    s.init = 1;
    s.pl1 = rnd32() >>> 0; s.pl2 = rnd32() >>> 0; s.ps = rnd32() >>> 0;
    s.pal = rndi(8);
    // a whole print and the next one partway through its peel
    let guard = 0;
    while (!(s.cycle === 1 && s.phase === PEELING && s.sdone * 3 > s.smax) && guard < 4000) { tick(s); guard++; }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const HT = s.HT, AR = s.AR, AG = s.AG, AB = s.AB, TH = s.TH, SS = s.SS;
  const P0 = PAPER[0], P1 = PAPER[1], P2 = PAPER[2];
  // the lamp, raking from the upper left and swinging
  const la = 160 + ((sinq(s.pl1 >>> 22) * 70) >> 14) + ((sinq(s.pl2 >>> 22) * 40) >> 14);
  const LX = cosq(la) >> 6, LY = sinq(la) >> 6; // Q8
  const wetG = (s.wet * s.gloss) >> 8;
  const ph = s.phase;
  const sheet = ph === PRESS ? 1 : ph === LAY ? 2 : ph === PEELING ? 3 : 0;
  // where the sheet's edge is, Q8 LEDs: rows while it is laid, distance from the hinge while it is peeled
  const layQ = s.layRow << 8, fq = s.front, layDir = s.layDir;
  // the gloss on the sheet, a narrow streak that drifts
  const sx = (sinq(s.ps >>> 22) * 40) >> 14;
  for (let y = 0; y < H; y++) {
    // the slope is read two LEDs to each side, so a ridge's lit and shaded flanks are a few LEDs wide
    const row = y * W;
    const u2 = (y > 1 ? y - 2 : 0) * W, d2 = (y < H - 2 ? y + 2 : H - 1) * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const h = HT[i];
      let r = P0, g = P1, b = P2, dot = 0;
      if (h > 0) {
        const gx = HT[row + (x < W - 2 ? x + 2 : W - 1)] - HT[row + (x > 1 ? x - 2 : 0)];
        const gy = HT[d2 + x] - HT[u2 + x];
        dot = ((gx * LX + gy * LY) * 3) >> 2; // Q8
        let sh = 256 - (dot >> 7);
        sh = sh < 150 ? 150 : sh > 360 ? 360 : sh;
        const t = TH[h], op = OPT[h];
        r += ((((LR[(AR[i] * t) >> 8] * sh) >> 8) - P0) * op) >> 8;
        g += ((((LG[(AG[i] * t) >> 8] * sh) >> 8) - P1) * op) >> 8;
        b += ((((LB[(AB[i] * t) >> 8] * sh) >> 8) - P2) * op) >> 8;
        if (wetG > 0 && op > 64 && -dot > 6000) {
          // wet crests catch the lamp
          let gl = (((-dot - 6000) >> 8) * wetG) >> 8;
          if (gl > 48) gl = 48;
          r += gl; g += gl; b += (gl * 7) >> 3;
        }
      }
      if (sheet) {
        // how far behind the sheet's edge this LED is, Q8; positive is still under it
        const d = sheet === 1 ? 1 << 20 : sheet === 2 ? (layDir ? layQ - (y << 8) - 128 : (y << 8) + 128 - layQ) : (SS[i] << 8) + 128 - fq;
        if (d > 0) {
          // the sheet is clear: only a narrow streak of the lamp lies on it
          const v = (x - 32 - sx) * 2 + (y - 64);
          const band = 32 - ((v * v) >> 1);
          if (band > 0) { r += band; g += band; b += band + 2; }
        }
        // the lifting edge throws a soft line of light about three LEDs wide
        const e = d < 0 ? -d : d;
        if (e < 768) { const l = ((768 - e) * 56) >> 10; r += l; g += l; b += l + 4; }
      }
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
    }
  }
}
