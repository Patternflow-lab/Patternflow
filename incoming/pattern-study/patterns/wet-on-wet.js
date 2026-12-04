// ===== Patternflow pattern =====
// Title:   Wet-on-Wet
// Family:  watercolor
// Idea:    An unseen hand lays washes of four transparent pigments on a sheet of cold-press paper, and each wash bleeds along the wet paper, gathers into a dark edge as it dries, blooms into a ragged cauliflower where a clear drop lands on the half-dry paint, settles into the grain of the paper and mixes with the washes it overlaps by multiplying, never the same picture twice.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: wet-on-wet watercolour: washes, edge darkening and backruns on cold-press paper (painting practice); the cell model and the drawing original, pattern round 343
// Round:   343
// ===============================
// @matrix 64x128
// @knobs Wetness=-1..1, Blooms=0..4, Tilt=0..1, Tooth=-1..1
//
// Knob 1: Wetness. How much water the brush carries, and with it what a stroke is. At -1 the brush is nearly dry: 30 of 255 water in a line 2 cells (4 LED) wide that catches only on the peaks of the grain, so it breaks into dashes, with more paint on it to make up. At 0, the opening, it is a wash 5.5 cells (11 LED) wide with 142 water that feathers about 1.5 cells (3 LED) past the brush on each side. At 1 it is 9 cells (18 LED) wide with 255, and neighbouring floods run into each other until they are one.
// Knob 2: Blooms. How many clear drops land on the paint while it is half dry, 2.3 to 6.6 s after a stroke, and how big. None at 0, so every edge stays as the wash dried; at 1 a drop for about every second stroke; one for every stroke at 2, the opening; two at 4. A drop is 7 LED across when Blooms is just above 0, 13 at the opening and 19 at 4. Its water takes back 59% of the stain it lands on and pushes it out ahead, so each drop leaves a pale middle ringed by a darker, ragged edge.
// Knob 3: Tilt. How steeply the sheet is propped. At 0, the opening, it lies flat and a wash spreads the same way all round. As it rises, the water in any wash thicker than 10 of 255 runs downhill, a share of the excess every step that grows to 77% at 1, with the slope swaying up to 45 degrees either side of straight down on two clocks of 47 and 81 s, and the pigment goes with the water. At 1 a wash runs down the sheet in veils and rivulets, and the paint pools in a dark line along the bottom edge.
// Knob 4: Tooth. How rough the paper is, hot-press smooth at -1 and rough at 1; the opening 0.06 is a little past the middle. Rough paper lets water along its fibres unevenly: the gap a wash has to beat to wet dry paper runs from 2 of 255 at -1 to 42 at 1, so an edge that is clean at -1 splits into fingers, and the edge itself wanders by as much as a cell and a half. The grain shades the paper under the lamp, not at all at -1. The sienna and the indigo settle into the hollows: flat at -1, swinging by half their depth at the opening and by all of it at 1.
//
// The picture. Cream paper under a lamp that turns once round the sheet in 60 s, with a slower sway on it, so the relief of the paper catches the light on one side and then the other. On it four pigments, each taking light from the paper the way a thin glaze does, so that glazes multiply: quinacridone rose, phthalo blue-green, burnt sienna and indigo. Rose over blue-green goes deep violet; sienna over blue-green goes olive. Wet paint is about 14% darker than dry and lightens as it dries.
//
// The paint. A 32 by 64 grid of cells, two LED each way, holds water and four pigments, each pigment as paint that can move and as stain that cannot. A step is 33.3 ms. Water crosses to a drier neighbour only when the gap between them is wider than a threshold, which the grain varies, and that puts a feathered edge on a wash. Pigment rides on the water that moves and mixes between wet neighbours. The rim of a wash dries first and draws water, and the pigment in it, out of the middle: that is the dark edge. Dry paper keeps its stain and new water lifts 28% of it back. The hand starts a stroke at the emptiest of three places and rests longer the heavier the paper is; every few seconds a sponge lifts paint from the heaviest of three, and a trace washes out of all of it all the time, so the sheet neither fills up nor goes blank. A stroke is 16 to 47 steps long on a curve of its own, in one pigment or in two. The sheet opens 16 s into its painting.
//
// The device twin, wet-on-wet.h, draws the same frames: the grid, the strokes and the drops are integer arithmetic, every random number is one 32-bit draw, and the drawing reads tables built at load (a sine, reciprocals, the grain of the paper and how much light a glaze takes), so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. The glazes are worked out once a step, each LED reads four cells at weights fixed by where the grain bends its place, and an LED over four bare cells is only paper.

const W = 64;
const H = 128;
const GW = 32;
const GH = 64;
const NC = GW * GH;
const TICK_US = 33333;
const MAXT = 8;
const PRE = 480;
const PMAX = 16383;
// water and pigment
const KW = 60; // Q8 of a gap that crosses a wet edge in one step
const D0 = 3; // the gap a dry edge ignores, before the grain adds to it
const DW = 1; // and a wet one
const WC = 10; // the film that runs downhill
const PCARRY = 236; // Q8 of the pigment that rides a flow
const KD = 40; // mixing between wet neighbours
const LIFT = 72; // Q8 of a dry stain that new water takes back up
const WETD = 36; // Q8 of density that wet paper adds
const SP = 150; // brush speed, Q8 cells a step

// sine in Q14, 256 steps a turn: Bhaskara's rational sine, integers only, so both sides agree to the digit
const SIN = new Int16Array(256);
for (let i = 0; i < 256; i++) {
  const h = i & 127;
  const u = h * (128 - h);
  const s = ((16384 * 16 * u) / (81920 - 4 * u)) | 0;
  SIN[i] = i < 128 ? s : -s;
}
// 65535 / w, so a share of a cell's pigment is a multiply, not a divide
const RC = new Uint16Array(256);
for (let i = 1; i < 256; i++) RC[i] = Math.floor(65535 / i);

// the paper's grain: one hashed value for each LED, blurred, with a coarse swell under it
function hash2(x, y) {
  let h = Math.imul(x + 1013, 0x27d4eb2d) ^ Math.imul(y + 7919, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 24;
}
const TL = new Uint8Array(W * H);
const TC = new Uint8Array(NC);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const fine = ((hash2(x, y) * 2 + hash2(x - 1, y) + hash2(x + 1, y) + hash2(x, y - 1) + hash2(x, y + 1)) / 6) | 0;
    const gx = x >> 2, gy = y >> 2, fx = x & 3, fy = y & 3;
    const a = hash2(gx, gy + 600), b = hash2(gx + 1, gy + 600), c = hash2(gx, gy + 601), d = hash2(gx + 1, gy + 601);
    const coarse = (((a * (4 - fx) + b * fx) * (4 - fy) + (c * (4 - fx) + d * fx) * fy) >> 4);
    const t = (fine * 3 + coarse) >> 2;
    const v = 128 + (((t - 128) * 7) >> 2);
    TL[y * W + x] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
// where the grain tilts: edges of paint bend to follow it
const TGX = new Int8Array(W * H);
const TGY = new Int8Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const xl = x > 0 ? x - 1 : x, xr = x < W - 1 ? x + 1 : x, yu = y > 0 ? y - 1 : y, yd = y < H - 1 ? y + 1 : y;
    TGX[y * W + x] = (TL[y * W + xr] - TL[y * W + xl]) >> 1;
    TGY[y * W + x] = (TL[yd * W + x] - TL[yu * W + x]) >> 1;
  }
for (let y = 0; y < GH; y++)
  for (let x = 0; x < GW; x++) {
    const i = y * 2 * W + x * 2;
    const t = (TL[i] + TL[i + 1] + TL[i + W] + TL[i + W + 1]) >> 2;
    const v = 128 + ((t - 128) * 2);
    TC[y * GW + x] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
// the share of light a glaze takes, Q12, for a density in 256ths up to 4
const ABSB = new Uint16Array(1024);
for (let i = 0; i < 1024; i++) ABSB[i] = Math.round((1 - Math.exp(-i / 256)) * 4096);
// what each pigment absorbs in red, green, blue (Q8 of density a 1024 load makes)
const AB = [
  50, 400, 190, // quinacridone rose
  420, 130, 70, // phthalo blue-green
  110, 280, 520, // burnt sienna
  330, 300, 160, // indigo
];
const PAPER = [168, 150, 118];
// the most light a glaze can take: a deep glaze is dark, not black
const CAP = [158, 141, 111];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, acc: 0, now: 0, tickc: 0,
    w: new Uint8Array(NC), w0: new Uint8Array(NC), M: new Uint16Array(NC * 4), F: new Uint16Array(NC * 4),
    wet16: 512, bloom16: 512, tilt16: 0, tooth16: 542,
    wT: 142, bR: 672, ld: 95, gateT: 0, gateS: 128, dT: 36, rdQ: 640, wd: 190, gq: 0, gx: 0, gy: 0,
    bOn: 0, bX: 0, bY: 0, bAng: 0, bCurv: 0, bLeft: 0, bK: 0, bP1: 0, bP2: 0, bMix: 0, bLoad: 0, bStep: 0, bInv: 0,
    pathX: new Uint8Array(64), pathY: new Uint8Array(64),
    pN: 0, pDue: new Int32Array(8), pX: new Uint8Array(8), pY: new Uint8Array(8),
    nextStroke: 4, nextSponge: 240,
    tA: 0x2545f491, tB: 0x9e3779b9, tL: 0x51ed270b, tM: 0xb5297a4d,
    tot: 0, totAcc: 0,
    cd: new Int16Array(NC * 4), wp: new Uint32Array(W * H), ampB: -1, dirty: true,
  };
}

function total(st, i) {
  const j = i * 4;
  return st.M[j] + st.M[j + 1] + st.M[j + 2] + st.M[j + 3] + st.F[j] + st.F[j + 1] + st.F[j + 2] + st.F[j + 3];
}

// new water on dry paper takes back a share of what has stained it
function wake(st, i, lift) {
  const j = i * 4, F = st.F, M = st.M;
  for (let k = 0; k < 4; k++) {
    const l = (F[j + k] * lift) >> 8;
    F[j + k] -= l;
    const m = M[j + k] + l;
    M[j + k] = m > PMAX ? PMAX : m;
  }
}

// a cell with no water leaves its pigment where it is
function fix(st, i) {
  const j = i * 4, F = st.F, M = st.M;
  for (let k = 0; k < 4; k++) {
    if (M[j + k]) {
      const f = F[j + k] + M[j + k];
      F[j + k] = f > PMAX ? PMAX : f;
      M[j + k] = 0;
    }
  }
}

function wetTo(st, i, v) {
  const w = st.w;
  if (w[i] >= v) return;
  if (w[i] === 0) wake(st, i, LIFT);
  w[i] = v;
}

// water and pigment across the edge between cell a and the cell b after it; g is the push of the slope along it, Q8
function edge(st, a, b, g) {
  const w = st.w, M = st.M;
  const wa = w[a], wb = w[b];
  if ((wa | wb) === 0) return;
  const diff = wa - wb;
  const ad = diff < 0 ? -diff : diff;
  const D = wa && wb ? DW : D0 + (((TC[a] + TC[b]) * st.dT) >> 9);
  let f = 0;
  if (ad > D) {
    const t = ((ad - D) * KW) >> 8;
    f = diff < 0 ? -t : t;
  }
  if (g > 0) {
    const ex = wa - WC;
    if (ex > 0) f += (ex * g) >> 8;
  } else if (g < 0) {
    const ex = wb - WC;
    if (ex > 0) f -= (ex * -g) >> 8;
  }
  if (f !== 0) {
    let src, dst;
    if (f > 0) {
      if (f > wa) f = wa;
      if (f > 255 - wb) f = 255 - wb;
      src = a;
      dst = b;
    } else {
      f = -f;
      if (f > wb) f = wb;
      if (f > 255 - wa) f = 255 - wa;
      src = b;
      dst = a;
    }
    if (f > 0) {
      const ws = w[src];
      const phi = (f * RC[ws] * PCARRY) >> 8;
      if (w[dst] === 0) wake(st, dst, LIFT);
      w[src] = ws - f;
      w[dst] += f;
      const sj = src * 4, dj = dst * 4;
      for (let k = 0; k < 4; k++) {
        let mv = (M[sj + k] * phi) >> 16;
        if (mv) {
          const room = PMAX - M[dj + k];
          if (mv > room) mv = room;
          M[sj + k] -= mv;
          M[dj + k] += mv;
        }
      }
      if (w[src] === 0) fix(st, src);
    }
  }
  const wa2 = w[a], wb2 = w[b];
  if (wa2 && wb2) {
    const mw = wa2 < wb2 ? wa2 : wb2;
    const aj = a * 4, bj = b * 4;
    for (let k = 0; k < 4; k++) {
      const d = M[aj + k] - M[bj + k];
      if (d) {
        const t = ((d < 0 ? -d : d) * mw * KD) >> 16;
        if (t) {
          if (d > 0) {
            M[aj + k] -= t;
            M[bj + k] += t;
          } else {
            M[aj + k] += t;
            M[bj + k] -= t;
          }
        }
      }
    }
  }
}

function flow(st, rev) {
  const gx = st.gx, gy = st.gy;
  if (!rev) {
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW - 1; x++) edge(st, y * GW + x, y * GW + x + 1, gx);
    for (let y = 0; y < GH - 1; y++) for (let x = 0; x < GW; x++) edge(st, y * GW + x, y * GW + x + GW, gy);
  } else {
    for (let y = GH - 1; y >= 0; y--) for (let x = GW - 2; x >= 0; x--) edge(st, y * GW + x, y * GW + x + 1, gx);
    for (let y = GH - 2; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) edge(st, y * GW + x, y * GW + x + GW, gy);
  }
}

// water leaves the paper, faster at the rim of a wash; each cell reads its neighbours as the step found them
function dry(st, tc) {
  const w = st.w, w0 = st.w0;
  w0.set(w);
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const wi = w0[i];
      if (wi === 0) continue;
      let nd = 0;
      if (x > 0 && w0[i - 1] === 0) nd++;
      if (x < GW - 1 && w0[i + 1] === 0) nd++;
      if (y > 0 && w0[i - GW] === 0) nd++;
      if (y < GH - 1 && w0[i + GW] === 0) nd++;
      const e = (tc % 3 === 0 ? 1 : 0) + (nd > 0 ? 1 + (tc & 1) + (nd >> 1) : 0);
      if (wi <= e) {
        w[i] = 0;
        fix(st, i);
      } else w[i] = wi - e;
    }
}

// one eighth of the sheet a step loses a trace of its stain and is weighed
function wash(st, slice) {
  const F = st.F, M = st.M;
  let tot = slice === 0 ? 0 : st.totAcc;
  for (let y = slice; y < GH; y += 8)
    for (let i = y * GW; i < y * GW + GW; i++) {
      const j = i * 4;
      for (let k = 0; k < 4; k++) {
        let v = F[j + k];
        if (v) {
          v -= (v >> 9) + 1;
          F[j + k] = v;
        }
        tot += v + M[j + k];
      }
    }
  st.totAcc = tot;
  if (slice === 7) st.tot = tot;
}

// the cells under a round dab at (bx, by), Q8 cells, radius rr, Q8 cells; calls back with the cell and its falloff, 0..256
function disc(st, bx, by, rr, fn, arg) {
  const cx = bx >> 8, cy = by >> 8, fx = bx & 255, fy = by & 255;
  const rr2 = rr * rr;
  const inv = Math.floor(16777216 / rr2);
  const R = (rr >> 8) + 1;
  for (let oy = -R; oy <= R; oy++) {
    const y = cy + oy;
    if (y < 0 || y >= GH) continue;
    const ey = (oy << 8) - fy;
    const ey2 = ey * ey;
    if (ey2 >= rr2) continue;
    for (let ox = -R; ox <= R; ox++) {
      const x = cx + ox;
      if (x < 0 || x >= GW) continue;
      const ex = (ox << 8) - fx;
      const d2 = ex * ex + ey2;
      if (d2 >= rr2) continue;
      fn(st, y * GW + x, 256 - ((d2 * inv) >> 16), arg);
    }
  }
}

function brush(st, i, fall) {
  let a = (st.bLoad * fall) >> 8;
  if (st.gateT > 0) {
    const t = 128 + (((TC[i] - 128) * st.gateS) >> 8);
    let g = (t - st.gateT) * 6;
    g = g < 0 ? 0 : g > 256 ? 256 : g;
    a = (a * g) >> 8;
  }
  wetTo(st, i, (st.wT * fall) >> 8);
  if (a > 0) {
    const M = st.M, j = i * 4;
    const a2 = (a * st.bMix) >> 8;
    let m = M[j + st.bP1] + a - a2;
    M[j + st.bP1] = m > PMAX ? PMAX : m;
    if (a2) {
      m = M[j + st.bP2] + a2;
      M[j + st.bP2] = m > PMAX ? PMAX : m;
    }
  }
}

function begin(st) {
  let bx = 0, by = 0, bt = 0x7fffffff;
  for (let c = 0; c < 3; c++) {
    const x = rnd32() >>> 27, y = rnd32() >>> 26;
    const t = total(st, y * GW + x);
    if (t < bt) {
      bt = t;
      bx = x;
      by = y;
    }
  }
  st.bX = (bx << 8) + (rnd32() >>> 24);
  st.bY = (by << 8) + (rnd32() >>> 24);
  st.bAng = rnd32() >>> 16;
  st.bCurv = (rnd32() >>> 23) - 256;
  st.bLeft = 16 + (rnd32() >>> 27);
  st.bP1 = rnd32() >>> 30;
  const r = rnd32();
  if (r >>> 24 < 90) {
    st.bP2 = (st.bP1 + 1 + ((r >>> 8) % 3)) & 3;
    st.bMix = 96 + ((r >>> 16) & 127);
  } else {
    st.bP2 = st.bP1;
    st.bMix = 0;
  }
  st.bLoad = (st.ld * (192 + (rnd32() >>> 25))) >> 8;
  st.bStep = Math.floor((st.bLoad * 150) / (st.bLeft * 256));
  st.bInv = 0;
  st.bK = 0;
  st.bOn = 1;
}

function stroke(st) {
  st.bAng = (st.bAng + st.bCurv) & 0xffff;
  const ix = st.bAng >> 8;
  st.bX += (SIN[(ix + 64) & 255] * SP) >> 14;
  st.bY += (SIN[ix] * SP) >> 14;
  disc(st, st.bX, st.bY, st.bR, brush, 0);
  if (st.bK < 64) {
    const x = st.bX >> 8, y = st.bY >> 8;
    st.pathX[st.bK] = x < 0 ? 0 : x >= GW ? GW - 1 : x;
    st.pathY[st.bK] = y < 0 ? 0 : y >= GH ? GH - 1 : y;
    st.bK++;
  }
  st.bLoad -= st.bStep;
  if (st.bLoad < 0) st.bLoad = 0;
  st.bLeft--;
  const out = st.bX < -1536 || st.bX > (GW + 6) * 256 || st.bY < -1536 || st.bY > (GH + 6) * 256;
  if (st.bLeft <= 0 || out) finish(st);
}

// the stroke is done: a clear drop or two will land on it while the paint is half dry, and the hand rests longer the heavier the sheet
function finish(st) {
  st.bOn = 0;
  const n = (st.bloom16 * 2 + (rnd32() >>> 22)) >> 10;
  for (let k = 0; k < n; k++) {
    const q = rnd32() % (st.bK > 0 ? st.bK : 1);
    const due = st.now + 70 + (rnd32() >>> 25);
    if (st.pN < 8) {
      st.pDue[st.pN] = due;
      st.pX[st.pN] = st.pathX[q];
      st.pY[st.pN] = st.pathY[q];
      st.pN++;
    }
  }
  const pm = st.tot >> 11;
  const heavy = pm > 190 ? (pm - 190) * 4 : 0;
  st.nextStroke = st.now + 14 + (rnd32() >>> 26) + heavy;
}

function bloom(st, i, fall) {
  wetTo(st, i, (st.wd * fall) >> 8);
  if (fall > 96) {
    const j = i * 4, F = st.F, M = st.M;
    for (let k = 0; k < 4; k++) {
      const l = (F[j + k] * 150) >> 8;
      F[j + k] -= l;
      const m = M[j + k] + l;
      M[j + k] = m > PMAX ? PMAX : m;
    }
  }
}

function drop(st, n) {
  disc(st, (st.pX[n] << 8) + 128, (st.pY[n] << 8) + 128, st.rdQ, bloom, 0);
}

function sponge(st) {
  let bx = 0, by = 0, bt = -1;
  for (let c = 0; c < 3; c++) {
    const x = rnd32() >>> 27, y = rnd32() >>> 26;
    const t = total(st, y * GW + x);
    if (t > bt) {
      bt = t;
      bx = x;
      by = y;
    }
  }
  const rr = 768 + ((rnd32() >>> 27) << 5);
  disc(st, (bx << 8) + 128, (by << 8) + 128, rr, lift, 0);
  const pm = st.tot >> 11;
  const heavy = pm > 190 ? (pm - 190) : 0;
  st.nextSponge = st.now + 120 + (rnd32() >>> 24) - (heavy > 100 ? 100 : heavy);
}

function lift(st, i, fall) {
  const keep = 256 - ((fall * 190) >> 8);
  const j = i * 4, F = st.F, M = st.M;
  for (let k = 0; k < 4; k++) {
    F[j + k] = (F[j + k] * keep) >> 8;
    M[j + k] = (M[j + k] * keep) >> 8;
  }
  const wk = 256 - ((fall * 150) >> 8);
  st.w[i] = (st.w[i] * wk) >> 8;
}

function tick(st) {
  const tc = st.tickc;
  st.tickc = tc + 1;
  st.now = tc;
  st.tA = (st.tA + Math.imul(91, TICK_US)) >>> 0;
  st.tB = (st.tB + Math.imul(53, TICK_US)) >>> 0;
  st.tL = (st.tL + Math.imul(71, TICK_US)) >>> 0;
  st.tM = (st.tM + Math.imul(29, TICK_US)) >>> 0;
  // the slope: mostly down the panel, swaying a little either side
  const sway = (SIN[st.tA >>> 24] * 3 + SIN[st.tB >>> 24] * 2) >> 2;
  st.gx = (st.gq * ((sway * 11) >> 4)) >> 14;
  st.gy = (st.gq * 13000) >> 14;

  if (st.bOn) stroke(st);
  else if (tc >= st.nextStroke) begin(st);
  for (let n = 0; n < st.pN; ) {
    if (tc >= st.pDue[n]) {
      drop(st, n);
      st.pN--;
      st.pDue[n] = st.pDue[st.pN];
      st.pX[n] = st.pX[st.pN];
      st.pY[n] = st.pY[st.pN];
    } else n++;
  }
  if (tc >= st.nextSponge) sponge(st);
  flow(st, tc & 1);
  dry(st, tc);
  wash(st, tc & 7);
  st.dirty = true;
}

function knobs(st, kv) {
  const wetness = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const blooms = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const tilt = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const tooth = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.wet16 = Math.floor((wetness + 1) * 512);
  st.bloom16 = Math.floor(blooms * 256);
  st.tilt16 = Math.floor(tilt * 1024);
  st.tooth16 = Math.floor((tooth + 1) * 512);
  st.wT = 30 + ((st.wet16 * 225) >> 10);
  st.bR = 256 + st.wet16;
  st.ld = st.wet16 < 512 ? 700 - ((st.wet16 * 400) >> 9) : 300 - (((st.wet16 - 512) * 140) >> 9);
  st.gateT = st.wet16 < 400 ? Math.floor(((400 - st.wet16) * 100) / 400) : 0;
  st.gateS = 192 + (st.tooth16 >> 3);
  st.dT = 2 + ((st.tooth16 * 40) >> 10);
  st.rdQ = 448 + ((st.bloom16 * 768) >> 10);
  st.wd = 170 + ((st.bloom16 * 85) >> 10);
  st.gq = (st.tilt16 * 250) >> 10;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  knobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  if (!st.ready) {
    st.ready = true;
    for (let i = 0; i < PRE; i++) tick(st);
  }
  st.acc += Math.round(dt * 1e6);
  let n = 0;
  while (st.acc >= TICK_US && n < MAXT) {
    st.acc -= TICK_US;
    tick(st);
    n++;
  }
  if (st.acc > TICK_US) st.acc = TICK_US;
}

// each cell's glaze as the light it takes from the paper in red, green and blue (Q4), and the share of it the granulating pigments take, Q8
function cells(st) {
  const w = st.w, M = st.M, F = st.F, cd = st.cd;
  for (let i = 0; i < NC; i++) {
    const j = i * 4, o = i * 4;
    const c0 = M[j] + F[j], c1 = M[j + 1] + F[j + 1], c2 = M[j + 2] + F[j + 2], c3 = M[j + 3] + F[j + 3];
    const wd = (w[i] * WETD) >> 8;
    let d = (((c0 * AB[0] + c1 * AB[3]) + (c2 * AB[6] + c3 * AB[9])) >> 10) + wd;
    cd[o] = (PAPER[0] * ABSB[d > 1023 ? 1023 : d]) >> 8;
    d = (((c0 * AB[1] + c1 * AB[4]) + (c2 * AB[7] + c3 * AB[10])) >> 10) + wd;
    cd[o + 1] = (PAPER[1] * ABSB[d > 1023 ? 1023 : d]) >> 8;
    d = (((c0 * AB[2] + c1 * AB[5]) + (c2 * AB[8] + c3 * AB[11])) >> 10) + wd;
    cd[o + 2] = (PAPER[2] * ABSB[d > 1023 ? 1023 : d]) >> 8;
    const gr = c2 + c3, all = c0 + c1 + gr;
    cd[o + 3] = all ? Math.floor((gr << 8) / all) : 0;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const cd = st.cd;
  // the glazes change only when a step has run
  if (st.dirty) {
    cells(st);
    st.dirty = false;
  }
  const aG = (st.tooth16 * 4) >> 4;
  const aS = st.tooth16 >> 4;
  const pS = st.tooth16 >> 3;
  const amp = 4 + (st.tooth16 >> 4);
  const pR = st.tooth16 >> 2;
  // a lamp low over the sheet turns slowly round it, so the relief of the paper catches light on one side and then another
  const la = ((st.tL >>> 24) + ((SIN[st.tM >>> 24] * 24) >> 14)) & 255;
  const kx = ((SIN[(la + 64) & 255] >> 6) * pR) >> 8, ky = ((SIN[la] >> 6) * pR) >> 8;
  const R4 = GW * 4;
  if (st.ampB !== amp) {
    // where each LED reads the cell field, bent by the grain: the cell and the sixteenths across it, rebuilt when Tooth turns
    st.ampB = amp;
    const XM = (GW - 1) * 16, YM = (GH - 1) * 16;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const t = y * W + x;
        let u = (x << 3) - 4 + ((TGX[t] * amp) >> 8);
        let v = (y << 3) - 4 + ((TGY[t] * amp) >> 8);
        u = u < 0 ? 0 : u > XM ? XM : u;
        v = v < 0 ? 0 : v > YM ? YM : v;
        let cx = u >> 4, cy = v >> 4;
        let fx = u & 15, fy = v & 15;
        if (cx === GW - 1) { cx--; fx = 16; }
        if (cy === GH - 1) { cy--; fy = 16; }
        st.wp[t] = (cy * GW + cx) | (fx << 11) | (fy << 16);
      }
  }
  const wp = st.wp;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = y * W + x;
      const pk = wp[t];
      const fx = (pk >>> 11) & 31, fy = (pk >>> 16) & 31;
      const o = (pk & 2047) * 4;
      const tl = TL[t];
      const shade = 256 + (((tl - 128) * pS + TGX[t] * kx + TGY[t] * ky) >> 8);
      const gx = 16 - fx, gy = 16 - fy;
      const w00 = gx * gy, w10 = fx * gy, w01 = gx * fy, w11 = fx * fy;
      const aR = (cd[o] * w00 + cd[o + 4] * w10 + cd[o + R4] * w01 + cd[o + R4 + 4] * w11) >> 8;
      const aGr = (cd[o + 1] * w00 + cd[o + 5] * w10 + cd[o + R4 + 1] * w01 + cd[o + R4 + 5] * w11) >> 8;
      const aB = (cd[o + 2] * w00 + cd[o + 6] * w10 + cd[o + R4 + 2] * w01 + cd[o + R4 + 6] * w11) >> 8;
      const phi = (cd[o + 3] * w00 + cd[o + 7] * w10 + cd[o + R4 + 3] * w01 + cd[o + R4 + 7] * w11) >> 8;
      // the grain deepens a glaze in the hollows and thins it on the peaks, most for the granulating share
      let mod = 256 + (((tl - 128) * (aS + (((aG - aS) * phi) >> 8))) >> 7);
      mod = mod < 0 ? 0 : mod;
      let tr = (aR * mod) >> 12, tg = (aGr * mod) >> 12, tb = (aB * mod) >> 12;
      tr = tr > CAP[0] ? CAP[0] : tr;
      tg = tg > CAP[1] ? CAP[1] : tg;
      tb = tb > CAP[2] ? CAP[2] : tb;
      display.setPixel(x, y, ((PAPER[0] - tr) * shade) >> 8, ((PAPER[1] - tg) * shade) >> 8, ((PAPER[2] - tb) * shade) >> 8);
    }
  }
}
