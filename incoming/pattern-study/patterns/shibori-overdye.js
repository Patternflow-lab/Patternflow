// ===== Patternflow pattern =====
// Title:   Shibori Overdye
// Family:  shibori
// Idea:    Cloth folded accordion-wise in both directions and clamped between shaped boards is dipped in indigo, madder and weld again and again, and the panel shows it unfolded, so each clamp shape comes back as a mirrored tiling with feathered edges where the dye crept along the threads, laid over the faded dips before it while the cloth is slowly drawn up through the vats.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: itajime shibori, resist dyeing with cloth folded and clamped between boards (Japan, centuries old, no single author), capillary wicking of a liquid into a porous sheet (Edward Washburn, 1921, from memory), subtractive mixing by absorbance, reflectance = ground x exp(-sum of dye x amount) (Pierre Bouguer, 1729, and August Beer, 1852, from memory), the reduced yellow-green form of indigo that turns blue in air (Adolf von Baeyer, 1880, from memory), original code, pattern round 278
// Round:   278
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Folds=0..4, Clamp=-1..1, Wick=-1..1
//
// Knob 1: Hue. Turns indigo, madder and weld round the wheel together, and the cream stays cream. At 0 the dips are indigo blue with rose and yellow now and then, at 0.1 violet, 0.25 crimson, 0.4 red, 0.5 orange, 0.65 green, 0.8 emerald, and at 1 it is blue again. The far side of the wheel is made a little weaker in colour, or the warm hues go brown or turn to primaries. It shows at once: on the first second of a turn from 0 to 0.5 the picture moves by 0.12 to 0.2.
// Knob 2: Folds. How many folds the dips are made with, f = K / 4. A dip gets 2.6 + 2.6 f columns and 4.8 + 5.2 f rows, give or take 1.2 and 1.8, kept to 2 to 5 and 4 to 10: at 0 the cells are 21 to 32 LEDs on a side, at 2 where it opens 3 to 5 columns by 5 to 9 rows, at 4 about 5 by 10 with cells of 13 to 16. A dip already in the vat is done over with the new folds within a step or two, so the colour in it re-folds in about a second (0.01 to 0.03 of picture difference on the first second of a turn from 2 to 4), and the next dips take them from the start.
// Knob 3: Clamp. The size of the boards: 0.5 of a cell at 0, 0.28 at -1, 0.72 at 1, each dip 0.7 to 1.4 times that and never under 0.22 or over 0.8. It also sets how long and how hard the dip soaks: 15 to 19 s times (1 + 0.3 K), and the dye taken up times (1 + 0.15 K). Small boards give a blue ground with cream shapes, large ones a lattice of blue along the folds. A dip in the vat follows it as it moves.
// Knob 4: Wick. How far the dye creeps along the threads and how soft the edges are. The wicking constant is 0.008 + 0.35 u^2.6 LED^2 a second with u = (K + 1) / 2, which over a 17 s soak is a reach of 0.5 LED at -1, 1.6 at 0.06 where it opens, 3.5 at 1, with the edge of the board 0.3 to 1.3 LED soft, a wetter bath (0.85 to 1.2 times the dye) and a blur of 0.3 of each neighbour at 1 on top. Above about 0.5 the small cream shapes soften and shrink. It acts on the dip in the vat.
//
// What the picture is. Cloth, 64 by 128 LEDs, cream with a faint weave. Two bundles are in the vats at any time, each in its own part of the cloth, each for 15 to 19 s of soak and 3 to 6 s of rest, then the next. A bundle is folded into a grid of cells, 12.8 LEDs or more, and alternate cells are mirrored across the fold lines, so one clamp (square, circle, right triangle, diagonal bar, cross, diamond, 0.25 to 0.75 of a cell, anywhere in it) shows again and again in mirror image. Dye comes in at the open faces and at the fold edges and creeps under the boards along the threads. Layers deep in the bundle take less (access 0.3 to 1), so copies of one shape differ in tone, and some dips only reach one side of the cells. The dye is indigo (65 of 83 dips in 900 s at the opening knobs), madder and weld (13 of 83), and now and then a bleach that takes the commonest dye off everywhere but under the boards (5 of 83; 5 to 9 in other runs). Indigo goes in yellow green and turns blue in air, in 32 s in the vat and 3.6 s out of it, so a lifted dip changes colour in front of you. The cloth is drawn up the panel at 0.5 LED a second, fresh cream comes in at the bottom, nothing is reset.
// What is exact and what is drawn. The mix is Beer-Lambert: each dye has an absorbance in red, green and blue (indigo 4.0, 3.1, 1.05 and so on), the colour is cream x exp(-sum), so indigo over weld is green and over madder violet. The wicking is a diffusion of wetness with a conductance per face that carries thread-aligned noise (1.25 along the warp, 0.8 across), a source at the open faces and the fold edges, and a Dirichlet-like relaxation at the fold lines. That, the access factor and the mirrored cells are the model. The shapes of the boards, the windows of cloth dipped (boxes and bands with a ragged tide line), the picking of a fresh part of the cloth, the threshold that turns wetness into dye, the rinse (a time constant of 72 s for indigo, 60 for madder, 50 for weld, which is shorter than the 90 to 150 s asked for, because with dips every 11 s the cloth would fill; strong colour holds and thin colour goes seven times faster), the damp darkening, the drawing up of the cloth and the dye amounts per dip are drawing choices. A third dye does not take on two others, or the cloth goes brown. The first frame follows 270 to 290 s of dipping, ending towards the end of the rest after an indigo dip.

const W = 64, H = 128, N = W * H, OFF = W, NP = N + 2 * W;
const { floor, sqrt, exp, log, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const rnd = (a, b) => a + (b - a) * Math.random();

// ---- the cloth and the dyes ------------------------------------------------
const CREAM = [220, 212, 192];
// optical density per unit of dye, red, green, blue: reflectance = cream x exp(-sum od x amount)
const OD0 = [
  [4.0, 3.1, 1.05],   // indigo, oxidised: a deep blue
  [0.14, 0.03, 0.55],  // indigo, freshly out of the vat (leuco): pale yellow green
  [0.5, 1.3, 1.1],    // madder: rose red
  [0.06, 0.3, 1.5],   // weld: yellow
];
// the rinse, seconds, for indigo (both forms), madder and weld: deep colour stays a while, and as it thins the rinse takes the rest quickly,
// so a motif holds and then goes, and the cloth does not fill with pale blue
const TAU_FADE = [72, 72, 60, 50], COLLAPSE = 6;
const TAU_SOAK = 32, TAU_AIR = 3.6;     // leuco turns blue: slowly in the vat, quickly in air
const TAU_DRY = 16;                     // wet cloth is darker, and dries
const NS = 2;                           // bundles in the vat at once, tied in different parts of the cloth
const SCROLL = 0.5;                     // LEDs a second the cloth is drawn up through the vats
const STEP = 0.1, PRE_STEP = 0.25, PRE = 270;
const KF = 0.042, KE = 0.05;            // dye entering open faces and exposed fold edges, 1/s
const SHAPES = 6;
const DAMP = 0.07;                      // how much darker damp cloth is

const FT = new Float32Array(1025);      // how much of the liquor a fibre takes up, by how wet it got
for (let i = 0; i <= 1024; i++) { const x = cl(i / 1024 / 0.55, 0, 1); FT[i] = x * (0.5 + 0.5 * x); }
const EXPT = new Float32Array(1025);
for (let i = 0; i <= 1024; i++) EXPT[i] = exp(-(i * 6) / 1024);

function gauss() {
  let u = 0;
  while (u === 0) u = Math.random();
  return sqrt(-2 * log(u)) * cos(TAU * Math.random());
}

function makeCloth(S) {
  const w1 = new Float32Array(N), w2 = new Float32Array(N), nX = new Float32Array(N), nY = new Float32Array(N);
  for (let i = 0; i < N; i++) { w1[i] = gauss(); w2[i] = gauss(); }
  const tapsL = [1, 2, 3, 2, 1], sc = 2.07;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = 0, b = 0;
    for (let t = -2; t <= 2; t++) {
      const xx = cl(x + t, 0, W - 1), yy = cl(y + t, 0, H - 1);
      a += tapsL[t + 2] * w1[y * W + xx];
      b += tapsL[t + 2] * w2[yy * W + x];
    }
    const i = y * W + x;
    nX[i] = 0.82 * sc * a / 9 + 0.42 * gauss();
    nY[i] = 0.82 * sc * b / 9 + 0.42 * gauss();
  }
  S.w1 = w1; S.w2 = w2; S.nX = nX; S.nY = nY;
  S.lx = new Float32Array(NP); S.ly = new Float32Array(NP); S.sh = new Float32Array(N);
  S.FX = new Float32Array(NP); S.FY = new Float32Array(NP);
  fibreFields(S);
}

// from the thread noise: the log conductance of each face (padded for the stencil) and the thread-scale shading, a few percent
function fibreFields(S) {
  const { nX, nY, w1, w2, lx, ly, sh } = S;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    lx[i + OFF] = x < W - 1 ? cl(0.5 * (nX[i] + nX[i + 1]), -1.8, 1.8) : -99;
    ly[i + OFF] = y < H - 1 ? cl(0.5 * (nY[i] + nY[i + W]), -1.8, 1.8) : -99;
    const a = 0.5 * (w1[i] + w1[y * W + min(W - 1, x + 1)]), b = 0.5 * (w2[i] + w2[min(H - 1, y + 1) * W + x]);
    sh[i] = 1 + 0.016 * (a + b);
  }
  S.amp = -1;
}

// the cloth moves up one row: whatever it carries goes with it, and a fresh row comes in at the bottom
function roll(S) {
  S.row++;
  const up = (a) => { a.copyWithin(0, W, N); a.fill(0, N - W, N); };
  up(S.L); up(S.Io); up(S.Cm); up(S.Cw); up(S.Wt); up(S.vat);
  for (let n = 0; n < NS; n++) {
    const sl = S.sl[n], E = sl.E;
    E.copyWithin(OFF, OFF + W, OFF + N); E.fill(0, OFF + N - W, OFF + N);
    up(sl.dep); sl.keep.copyWithin(0, W, N); sl.keep.fill(1, N - W, N);
  }
  const { nX, nY, w1, w2 } = S;
  nX.copyWithin(0, W, N); nY.copyWithin(0, W, N); w1.copyWithin(0, W, N); w2.copyWithin(0, W, N);
  const o = N - W, taps = [1, 2, 3, 2, 1];
  for (let x = 0; x < W; x++) { w1[o + x] = gauss(); w2[o + x] = gauss(); }
  for (let x = 0; x < W; x++) {
    let a = 0;
    for (let t = -2; t <= 2; t++) a += taps[t + 2] * w1[o + cl(x + t, 0, W - 1)];
    nX[o + x] = 0.82 * 2.07 * a / 9 + 0.42 * gauss();
    nY[o + x] = 0.8 * nY[o - W + x] + 0.6 * gauss();
  }
  fibreFields(S);
  for (let n = 0; n < NS; n++) { const sl = S.sl[n]; if (sl.P && sl.P.phase === 0) buildGeo(S, sl); }
}

function newSlot(wait) {
  return {
    P: null, wait, E: new Float32Array(NP), En: new Float32Array(NP),
    M: new Float32Array(N), EG: new Float32Array(N), ED: new Float32Array(N), dep: new Float32Array(N), keep: new Float32Array(N).fill(1),
    nx: -1, ny: 0, sz: 0, soft: 0, wk: 9, y0: 0, y1: 0, replay: false, rt: 0,
  };
}

export function setup(params) {
  const S = {
    L: new Float32Array(N), Io: new Float32Array(N), Cm: new Float32Array(N), Cw: new Float32Array(N),
    T: new Float32Array(N), damp: new Float32Array(N), dtint: new Uint8Array(N), Wt: new Float32Array(N), vat: new Float32Array(N), sl: [], cream: 0.8,
    k: null, acc: 0, dacc: 0, row: 0, yo: 0, od: new Float32Array(12), hueOd: -1, lastDye: -1,
  };
  for (let i = 0; i < NS; i++) S.sl.push(newSlot(i * 7 + rnd(0, 2)));
  makeCloth(S);
  params.s = S;
}

// how ragged the threads make the wicking: the log of each face's conductance is the fibre noise times amp
function setFibre(S, amp) {
  if (abs(amp - S.amp) < 0.02) return;
  S.amp = amp;
  const { lx, ly, FX, FY } = S;
  let fs = 0;
  for (let j = OFF; j < N + OFF; j++) {
    FX[j] = lx[j] < -50 ? 0 : 1.25 * min(3.2, exp(amp * lx[j]));
    FY[j] = ly[j] < -50 ? 0 : 0.8 * min(3.2, exp(amp * ly[j]));
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = y * W + x + OFF;
    const t = FX[j] + (x > 0 ? FX[j - 1] : 0) + FY[j] + (y > 0 ? FY[j - W] : 0);
    if (t > fs) fs = t;
  }
  S.Fs = fs;
}

// ---- colour: the dyes' hues turn together --------------------------------------
function rotateOd(v, th, out, o) {
  const keep = 0.4 + 0.6 * (0.5 + 0.5 * cos(th)); // a dye turned far round the wheel loses its grey part, or the warm ones go brown
  const c = cos(th), s = sin(th) / sqrt(3), q = (1 - c) / 3;
  const x = v[0], y = v[1], z = v[2];
  let r0 = c * x + q * (x + y + z) + s * (z - y);
  let r1 = c * y + q * (x + y + z) + s * (x - z);
  let r2 = c * z + q * (x + y + z) + s * (y - x);
  // a dye turned far round the wheel is also a little less strong in colour, or it turns to a primary
  const mu = (r0 + r1 + r2) / 3, sc = 1 - 0.3 * (0.5 - 0.5 * c);
  r0 = mu + sc * (r0 - mu); r1 = mu + sc * (r1 - mu); r2 = mu + sc * (r2 - mu);
  const m0 = min(x, y, z) * keep, m1 = min(r0, r1, r2);
  out[o] = r0 - m1 + m0; out[o + 1] = r1 - m1 + m0; out[o + 2] = r2 - m1 + m0;
}

function setHue(S, h) {
  if (abs(h - S.hueOd) < 1e-4) return;
  S.hueOd = h;
  for (let d = 0; d < 4; d++) rotateOd(OD0[d], TAU * h, S.od, d * 3);
}

// ---- one dip -----------------------------------------------------------------
function hash(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function meanOf(f) { let s = 0; for (let i = 0; i < N; i += 7) s += f[i]; return s / (N / 7); }
function totals(S) {
  const { L, Io, Cm, Cw, T } = S;
  let c = 0;
  for (let i = 0; i < N; i++) { const t = L[i] + Io[i] + Cm[i] + Cw[i]; T[i] = t > 1 ? 1 : t; if (t < 0.12) c++; }
  S.cream = c / N;
}

function randomWin(S) {
  // the part of the cloth that goes into the vat: a box, or a band across the cloth, at a small angle, its edge a ragged tide line.
  // The vat is low in the picture, so the cloth is mostly dipped soon after it comes in at the bottom
  const kind = Math.random(), sc = cl(0.82 + 1.0 * (S.cream - 0.3), 0.65, 1.3); // a paler cloth takes a bigger bundle
  let phi = rnd(-0.3, 0.3) + (Math.random() < 0.5 ? 0 : PI / 2);
  const w = { nx: 0, ny: 0, c: 0, hw: 0, ax: 0, ay: 0, cx: 0, cy: 0, box: false };
  if (kind < 0.55) { w.box = true; w.ax = rnd(13, 25) * sc; w.ay = rnd(18, 42) * sc; w.rad = rnd(2, 9); w.cx = rnd(-18, 18); w.cy = rnd(-14, 50); phi = rnd(-0.2, 0.2); }
  w.nx = cos(phi); w.ny = sin(phi);
  const R = 32 * abs(w.nx) + 64 * abs(w.ny);
  if (kind >= 0.55 && kind < 0.8) { w.c = (abs(w.ny) > abs(w.nx) ? rnd(-0.3, 0.65) : rnd(-0.6, 0.6)) * R; w.hw = rnd(0.16, 0.3) * R * sc; }
  else if (kind >= 0.8) {
    w.c = (2 * rnd(0.3, 0.55) - 1) * R;
    if (abs(w.ny) > abs(w.nx) && Math.random() < 0.7) { w.nx = -w.nx; w.ny = -w.ny; } // cover the bottom
  }
  w.w = [[rnd(11, 19), rnd(0, TAU), rnd(1, 2)], [rnd(23, 41), rnd(0, TAU), rnd(1, 2.4)]];
  w.r = S.row;
  return w;
}

function winAt(win, x, y) {
  if (!win) return 1;
  const dx = x - 31.5, dy = y - 63.5;
  const tg = -dx * win.ny + dy * win.nx;
  const wob = win.w[0][2] * sin(TAU * tg / win.w[0][0] + win.w[0][1]) + win.w[1][2] * sin(TAU * tg / win.w[1][0] + win.w[1][1]);
  if (win.box) {
    // rounded box in the turned frame: signed distance
    const u = (dx * win.nx + dy * win.ny) - win.cx, v = tg - win.cy;
    const qx = abs(u) - win.ax + win.rad, qy = abs(v) - win.ay + win.rad;
    const sd = sqrt(max(qx, 0) * max(qx, 0) + max(qy, 0) * max(qy, 0)) + min(max(qx, qy), 0) - win.rad + wob;
    return 1 - sm(-2.5, 2.5, sd);
  }
  const q = dx * win.nx + dy * win.ny + wob;
  return win.hw > 0 ? 1 - sm(win.hw - 2.5, win.hw + 2.5, abs(q - win.c)) : 1 - sm(win.c - 2.5, win.c + 2.5, q);
}

function startDip(S, sl) {
  const k = S.k, f = cl(k[1] / 4, 0, 1);
  const P = {};
  P.phase = 0; P.t = 0; P.r0 = S.row;
  P.T = rnd(15, 19) * (1 + 0.3 * k[2]);
  P.R = rnd(3, 6);
  totals(S);
  const mI = meanOf(S.L) + meanOf(S.Io), mM = meanOf(S.Cm), mW = meanOf(S.Cw);
  P.dis = -1;
  if (Math.random() < cl((0.28 - S.cream) / 0.2, 0.04, 0.7)) {
    // bleach the dye there is most of
    const m = [mI, mM, mW];
    let j = 0;
    for (let d = 1; d < 3; d++) if (m[d] > m[j]) j = d;
    if (m[j] > 0.08) P.dis = j;
  }
  let dye = 0;
  if (P.dis >= 0) dye = P.dis;
  else {
    const rare = Math.random() < (S.lastDye > 0 ? 0.08 : 0.26) * (S.pre ? 0.4 : 1);
    dye = rare ? (Math.random() < 0.55 ? 1 : 2) : 0;
  }
  P.dye = dye; S.lastDye = dye;
  P.s = P.dis >= 0 ? rnd(1.5, 2.6) : (dye === 0 ? rnd(1.8, 2.8) : dye === 1 ? rnd(1.5, 2.3) : rnd(1.5, 2.3));
  P.f0 = f;
  P.nx = cl(Math.round(2.6 + 2.6 * f + rnd(-1.2, 1.2)), 2, 5);
  P.ny = cl(Math.round(4.8 + 5.2 * f + rnd(-1.8, 1.8)), 4, 10);
  P.oxf = Math.random() < 0.5 ? 0 : Math.random();
  P.oyf = Math.random() < 0.5 ? 0 : Math.random();
  P.shape = floor(Math.random() * SHAPES);
  P.szr = rnd(0.7, 1.4);
  P.cx = Math.random() < 0.45 ? 0.5 + rnd(-0.03, 0.03) : 0.5 + rnd(-0.2, 0.2);
  P.cy = Math.random() < 0.45 ? 0.5 + rnd(-0.03, 0.03) : 0.5 + rnd(-0.2, 0.2);
  P.asp = Math.random() < 0.55 ? 0 : Math.random();
  P.fl = [Math.random() < 0.5, Math.random() < 0.5, Math.random() < 0.5];
  P.liq = (P.dis >= 0 || Math.random() < 0.5) ? { dir: floor(Math.random() * 4), d: rnd(0.35, 0.72), dir2: Math.random() < 0.4 ? floor(Math.random() * 4) : -1, d2: rnd(0.45, 0.8) } : null;
  // the dyer takes a part of the cloth that has had little dye, or bleaches a part that has had a lot, and not where another bundle is
  {
    let best = null, bs = 0;
    for (let c = 0; c < 5; c++) {
      const w = Math.random() < 0.06 ? null : randomWin(S);
      let sum = 0, cnt = 0, ov = 0;
      for (let y = 2; y < H; y += 4) for (let x = 2; x < W; x += 4) {
        const m = winAt(w, x, y);
        sum += m * (S.T[y * W + x] - 0.25); cnt += m;
        for (let j = 0; j < NS; j++) {
          const o = S.sl[j];
          if (o !== sl && o.P) ov += m * winAt(o.P.win, x, y + S.row - (o.P.win ? o.P.win.r : 0)) * (o.P.phase === 0 ? 1 : 0.4);
        }
      }
      let sc = cnt > 0 ? sum / cnt : 9;
      if (P.dis >= 0) sc = -sc;
      sc += (cnt > 0 ? 0.7 * ov / cnt : 0) + rnd(0, 0.1);
      if (!best || sc < bs) { best = w; bs = sc; }
    }
    P.win = best;
  }
  P.gmin = rnd(0.3, 0.5);
  P.gmode = floor(Math.random() * 5);
  P.seed = floor(Math.random() * 100000);
  sl.P = P;
  sl.E.fill(0); sl.dep.fill(0); sl.keep.fill(1); sl.replay = false;
  sl.nx = -1;
  buildGeo(S, sl);
}

const FU = new Float32Array(W), FV = new Float32Array(H), CU = new Int16Array(W), CV = new Int16Array(H);
const EU = new Float32Array(W), EV = new Float32Array(H);

function buildGeo(S, sl) {
  const P = sl.P, k = S.k, f = cl(k[1] / 4, 0, 1);
  const nx = cl(P.nx + 3 * (f - P.f0), 2, 5), ny = cl(P.ny + 6 * (f - P.f0), 4, 10);
  const sz = cl(P.szr * (0.5 + 0.22 * k[2]), 0.22, 0.8);
  const wk = cl(k[3], -1, 1);
  const soft = 0.3 + 0.5 * (wk + 1);
  sl.nx = nx; sl.ny = ny; sl.sz = sz; sl.soft = soft; sl.wk = wk;
  const cw = W / nx, ch = H / ny;
  const ox = P.oxf * cw, oy = P.oyf * ch;
  const nxi = Math.round(nx), nyi = Math.round(ny);
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - ox) / cw, i = floor(u);
    let fu = u - i;
    if (i & 1) fu = 1 - fu;
    FU[x] = fu; CU[x] = i; EU[x] = min(fu, 1 - fu) * cw;
  }
  for (let y = 0; y < H; y++) {
    const v = (y + S.row - P.r0 + 0.5 - oy) / ch, j = floor(v);
    let fv = v - j;
    if (j & 1) fv = 1 - fv;
    FV[y] = fv; CV[y] = j; EV[y] = min(fv, 1 - fv) * ch;
  }
  // clamp geometry in LEDs
  const m = min(cw, ch), hxb = 0.5 * sz * (m + P.asp * (cw - m)), hyb = 0.5 * sz * (m + P.asp * (ch - m));
  const sh = P.shape;
  const sgx = P.fl[0] ? -1 : 1, sgy = P.fl[1] ? -1 : 1, dg = P.fl[2] ? -1 : 1;
  const liq = P.liq, win = P.win;
  const w = soft;
  const M = sl.M, EG = sl.EG, ED = sl.ED;
  const lam = 1.6, il = 1 / (lam * lam);
  let y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) {
    const fv = FV[y], cj = CV[y], ey = EV[y];
    const qy = nyi > 1 ? cl(cj, 0, nyi - 1) / (nyi - 1) : 0.5;
    const by = sin(PI * qy);
    for (let x = 0; x < W; x++) {
      const i = y * W + x, fu = FU[x], ci = CU[x];
      const qx = nxi > 1 ? cl(ci, 0, nxi - 1) / (nxi - 1) : 0.5;
      const bx = sin(PI * qx);
      let dd;
      switch (P.gmode) {
        case 0: dd = 1 - (1 - bx) * (1 - by); break;
        case 1: dd = bx; break;
        case 2: dd = by; break;
        case 3: dd = 0.5 * (qx + qy); break;
        default: dd = max(bx, by) * 0.7 + 0.3 * 0.5 * (qx + qy);
      }
      let g = (1 - (1 - P.gmin) * dd) * (0.9 + 0.2 * hash(cl(ci, -1, 9), cl(cj, -1, 12), P.seed));
      if (liq) {
        const t = liq.dir === 0 ? fu : liq.dir === 1 ? 1 - fu : liq.dir === 2 ? fv : 1 - fv;
        g *= 1 - sm(liq.d - 0.09, liq.d + 0.09, t);
        if (liq.dir2 >= 0 && (liq.dir2 >> 1) !== (liq.dir >> 1)) {
          const t2 = liq.dir2 === 0 ? fu : liq.dir2 === 1 ? 1 - fu : liq.dir2 === 2 ? fv : 1 - fv;
          g *= 1 - sm(liq.d2 - 0.09, liq.d2 + 0.09, t2);
        }
      }
      if (win) g *= winAt(win, x, y + S.row - win.r);
      EG[i] = g;
      // the clamp: signed distance in LEDs, negative inside
      let a = (fu - P.cx) * cw * sgx, b = (fv - P.cy) * ch * sgy, sd;
      switch (sh) {
        case 0: { // square or board
          const qx2 = abs(a) - hxb, qy2 = abs(b) - hyb;
          sd = sqrt(max(qx2, 0) ** 2 + max(qy2, 0) ** 2) + min(max(qx2, qy2), 0); break;
        }
        case 1: { // circle or ellipse
          const r = sqrt((a / hxb) * (a / hxb) + (b / hyb) * (b / hyb));
          sd = (r - 1) * min(hxb, hyb); break;
        }
        case 2: { // right triangle
          const d1 = -a - hxb, d2 = -b - hyb;
          const d3 = (a / hxb + b / hyb) / sqrt(1 / (hxb * hxb) + 1 / (hyb * hyb));
          sd = max(d1, d2, d3); break;
        }
        case 3: { // diagonal bar
          const ap = (a + dg * b) * 0.7071, bp = (a - dg * b) * 0.7071;
          const lx = 1.5 * hxb, ly = 0.42 * hxb + 0.1 * hyb;
          const qx2 = abs(ap) - lx, qy2 = abs(bp) - ly;
          sd = sqrt(max(qx2, 0) ** 2 + max(qy2, 0) ** 2) + min(max(qx2, qy2), 0); break;
        }
        case 4: { // cross
          const t1 = 0.34;
          const qa = abs(a) - hxb, qb = abs(b) - hyb * t1;
          const sA = sqrt(max(qa, 0) ** 2 + max(qb, 0) ** 2) + min(max(qa, qb), 0);
          const qc = abs(a) - hxb * t1, qd = abs(b) - hyb;
          const sB = sqrt(max(qc, 0) ** 2 + max(qd, 0) ** 2) + min(max(qc, qd), 0);
          sd = min(sA, sB); break;
        }
        default: { // diamond
          sd = (abs(a) / hxb + abs(b) / hyb - 1) / sqrt(1 / (hxb * hxb) + 1 / (hyb * hyb));
        }
      }
      M[i] = 1 - sm(-w, w, sd);
      const e = min(EU[x], ey);
      ED[i] = exp(-(e * e) * il);
      if (g > 0.003) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  // wicking reaches only so far, so only the rows near the bundle need working out
  sl.y0 = max(0, y0 - 12); sl.y1 = min(H - 1, y1 + 12);
  for (const E of [sl.E, sl.En]) { E.fill(0, OFF, OFF + sl.y0 * W); E.fill(0, OFF + (sl.y1 + 1) * W, OFF + N); }
}

// ---- stepping the world ----------------------------------------------------------
function soak(S, sl, dt, kf, D0, wet, age) {
  const P = sl.P, { L, Io, Cm, Cw, Wt, vat, FX, FY } = S, { M, EG, ED, dep, keep } = sl;
  const fL = exp(-age / TAU_SOAK);
  const ns = Math.ceil((dt * D0 * S.Fs * 1.9) / 0.9), h = dt / ns;
  let A, B = null, sgn = 1;
  if (P.dis >= 0) { sgn = -1; if (P.dye === 0) { A = Io; B = L; } else A = P.dye === 1 ? Cm : Cw; }
  else if (P.dye === 0) A = L; else A = P.dye === 1 ? Cm : Cw;
  const s = P.s * wet;
  for (let sub = 0; sub < ns; sub++) {
    const E = sl.E, En = sl.En;
    for (let i = sl.y0 * W, iend = (sl.y1 + 1) * W; i < iend; i++) {
      const j = i + OFF, e = E[j];
      const e1 = E[j + 1], e2 = E[j - 1], e3 = E[j + W], e4 = E[j - W];
      const dif = FX[j] * (0.3 + e + e1) * (e1 - e) + FX[j - 1] * (0.3 + e + e2) * (e2 - e) + FY[j] * (0.3 + e + e3) * (e3 - e) + FY[j - W] * (0.3 + e + e4) * (e4 - e);
      const src = EG[i] * ((1 - M[i]) * kf + ED[i] * KE) * (1 - e);
      let d = h * (D0 * dif + src);
      if (d < 0) d = 0;
      let en = e + d;
      if (en > 1) en = 1;
      En[j] = en;
      if (en > 0.01) vat[i] = 1;
      const fn = FT[(en * 1024) | 0];
      if (fn > Wt[i]) Wt[i] = fn;
      d = fn - FT[(e * 1024) | 0];
      if (d > 0) {
        const q = s * d, u = q * (1 - 0.5 * q);
        if (sgn > 0) {
          let room = 1 - L[i] - Io[i] - Cm[i] - Cw[i];
          room = room > 0 ? room * sqrt(room) : 0;
          // a third dye on top of two others goes brown, so it does not take
          if (A[i] < 0.1 && ((L[i] + Io[i] > 0.14) + (Cm[i] > 0.14) + (Cw[i] > 0.14) > 1)) room *= 0.12;
          const add = room * u;
          dep[i] += add;
          if (P.dye === 0) { L[i] += add * fL; Io[i] += add * (1 - fL); } else A[i] += add;
        } else {
          const kk = 1 - u;
          A[i] *= kk;
          if (B) B[i] *= kk;
          keep[i] *= kk;
        }
      }
    }
    sl.E = En; sl.En = E;
  }
}

// take back what the dip in the vat has put on the cloth so far (or, for a bleach, what it has taken off)
function undo(S, sl) {
  const P = sl.P, { L, Io, Cm, Cw } = S, { dep, keep } = sl;
  for (let i = sl.y0 * W, iend = (sl.y1 + 1) * W; i < iend; i++) {
    if (P.dis < 0) {
      const d = dep[i];
      if (d > 0) {
        if (P.dye === 0) {
          const tot = L[i] + Io[i], fl = tot > 1e-6 ? L[i] / tot : 1;
          L[i] = max(0, L[i] - d * fl); Io[i] = max(0, Io[i] - d * (1 - fl));
        } else if (P.dye === 1) Cm[i] = max(0, Cm[i] - d);
        else Cw[i] = max(0, Cw[i] - d);
        dep[i] = 0;
      }
    } else if (keep[i] < 0.999) {
      const r = 1 / max(keep[i], 0.03);
      if (P.dye === 0) { Io[i] = min(1, Io[i] * r); L[i] = min(1, L[i] * r); }
      else if (P.dye === 1) Cm[i] = min(1, Cm[i] * r);
      else Cw[i] = min(1, Cw[i] * r);
      keep[i] = 1;
    }
  }
}

function stepSim(S, dt) {
  const k = S.k;
  const f = cl(k[1] / 4, 0, 1), wk = cl(k[3], -1, 1);
  const D0 = 0.008 + 0.35 * pow((wk + 1) / 2, 2.6), kf = KF * (1 + 0.3 * k[2]);
  const softK = 0.3 + 0.5 * (wk + 1);
  setFibre(S, 0.35 + 0.4 * (wk + 1));
  for (let n = 0; n < NS; n++) {
    const sl = S.sl[n];
    if (!sl.P) {
      sl.wait -= dt;
      if (sl.wait > 0) continue;
      startDip(S, sl);
    }
    let P = sl.P;
    P.t += dt;
    if (P.phase === 0 && P.t >= P.T) { P.phase = 1; P.t = 0; }
    else if (P.phase === 1 && P.t >= P.R) { startDip(S, sl); P = sl.P; }
    if (P.phase === 0) {
      // live knobs: when the folds, the clamp or the wick moved, the dip in the vat is done over with them, as if it had had them all along
      const nx = cl(P.nx + 3 * (f - P.f0), 2, 5), ny = cl(P.ny + 6 * (f - P.f0), 4, 10);
      const sz = cl(P.szr * (0.5 + 0.22 * k[2]), 0.22, 0.8);
      const wet = (0.85 + 0.35 * (wk + 1) / 2) * (1 + 0.15 * k[2]);
      if (abs(nx - sl.nx) > 0.02 || abs(ny - sl.ny) > 0.03 || abs(sz - sl.sz) > 0.005 || abs(wk - sl.wk) > 0.04) {
        undo(S, sl);
        buildGeo(S, sl);
        sl.E.fill(0); sl.En.fill(0);
        sl.replay = true; sl.rt = 0;
      }
      if (sl.replay) {
        // the redo runs ahead of the clock, a few seconds of soaking to each step, until it has caught up
        const tn = P.t;
        let budget = 3.5;
        while (sl.rt < tn - 1e-6 && budget > 0) {
          const h = min(0.5, tn - sl.rt, budget);
          soak(S, sl, h, kf, D0, wet, tn - sl.rt - 0.5 * h);
          sl.rt += h; budget -= h;
        }
        if (sl.rt >= tn - 1e-6) sl.replay = false;
      } else soak(S, sl, dt, kf, D0, wet, 0);
    }
  }
  S.yo += SCROLL * dt;
  while (S.yo >= 1) { S.yo -= 1; roll(S); }
  S.dacc += dt;
  if (S.dacc >= (S.pre ? 0.5 : dt * 0.99)) { decay(S, S.dacc); S.dacc = 0; }
}

// oxidation, the slow rinse, and the drying
function decay(S, dt) {
  const { L, Io, Cm, Cw, Wt, vat } = S;
  const kA = 1 - exp(-dt / TAU_AIR), kS = 1 - exp(-dt / TAU_SOAK), fd = exp(-dt / TAU_DRY), fv = exp(-dt / 3);
  const rI = dt / TAU_FADE[0], rM = dt / TAU_FADE[2], rW = dt / TAU_FADE[3];
  for (let i = 0; i < N; i++) {
    const v = vat[i];
    vat[i] = v * fv;
    Wt[i] *= fd;
    const l = L[i], tr = l * (kA + (kS - kA) * v), o = Io[i] + tr, m = Cm[i], w = Cw[i];
    const q = l - tr + o;
    const dry = 1 - v; // in the vat there is no rinse
    const fI = 1 - dry * rI * (1 + COLLAPSE * (1 - sm(0.22, 0.6, q)));
    L[i] = (l - tr) * fI;
    Io[i] = o * fI;
    Cm[i] = m * (1 - dry * rM * (1 + COLLAPSE * (1 - sm(0.22, 0.6, m))));
    Cw[i] = w * (1 - dry * rW * (1 + COLLAPSE * (1 - sm(0.22, 0.6, w))));
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  let first = false;
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    first = true;
  } else {
    const al = 1 - exp(-d / 0.2);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  if (first) {
    let t = 0;
    const pre = PRE + rnd(0, 20);
    // while it runs ahead, strangers (madder, weld, bleach) are rarer, so the first frame opens on indigo and cream;
    // it stops towards the end of the rest after an indigo dip, so the first seconds show the next dip begin on cloth that is already blue
    S.pre = true;
    while (t < pre) { stepSim(S, PRE_STEP); t += PRE_STEP; }
    for (let extra = 0; extra < 70; extra += PRE_STEP) {
      const P = S.sl[0].P;
      if (P && P.phase === 1 && P.dis < 0 && P.dye === 0 && P.t > 0.7 * P.R) break;
      stepSim(S, PRE_STEP);
    }
    S.pre = false;
  } else {
    S.acc += d;
    while (S.acc >= STEP) { S.acc -= STEP; stepSim(S, STEP); }
  }
}

const RB = new Float32Array((H + 1) * W * 3), IB = new Float32Array(H * W * 3);

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  setHue(S, S.k[0] - floor(S.k[0]));
  const od = S.od, { L, Io, Cm, Cw, sh, Wt } = S;
  const i0 = od[0], i1 = od[1], i2 = od[2], l0 = od[3], l1 = od[4], l2 = od[5];
  const m0 = od[6], m1 = od[7], m2 = od[8], w0 = od[9], w1 = od[10], w2 = od[11];
  const kx = 1024 / 6;
  const cr = CREAM[0], cg = CREAM[1], cb = CREAM[2];
  const yo = S.yo, ya = 1 - yo, rs = W * 3;
  // where the liquor is reaching now the cloth is damp, and damp cloth is darker; under the clamp it stays dry. This follows the folds,
  // the clamp and the wick as they are this moment, so a turn of the knob shows at once, ahead of the dye
  const dm = S.damp, dt3 = S.dtint;
  dm.fill(0); dt3.fill(0);
  for (let n = 0; n < NS; n++) {
    const sl = S.sl[n], P = sl.P;
    if (!P) continue;
    const r = P.phase === 0 ? sm(0, 2.5, P.t) : exp(-P.t / 2.5);
    if (r < 0.01) continue;
    const { M, EG, ED } = sl;
    for (let i = sl.y0 * W, iend = (sl.y1 + 1) * W; i < iend; i++) {
      const g = EG[i] * 1.6;
      if (g < 0.01) continue;
      const d = r * (g > 1 ? 1 : g) * (1 - 0.88 * M[i] + 0.3 * ED[i]);
      if (d > dm[i]) { dm[i] = d; dt3[i] = P.dis >= 0 ? 4 : P.dye === 0 ? 1 : P.dye === 1 ? 2 : 3; }
    }
  }
  // every row of cloth, and one more that is just coming in
  for (let y = 0; y <= H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    if (y === H) { RB[o] = 12 + cr * 0.953; RB[o + 1] = 12 + cg * 0.953; RB[o + 2] = 12 + cb * 0.953; continue; }
    const i = y * W + x;
    const a = Io[i], l = L[i], m = Cm[i], w = Cw[i];
    const wet = 1 + 0.3 * Wt[i];
    let odr = (a * i0 + l * l0 + m * m0 + w * w0) * wet, odg = (a * i1 + l * l1 + m * m1 + w * w1) * wet, odb = (a * i2 + l * l2 + m * m2 + w * w2) * wet;
    const dd = dm[i];
    if (dd > 0) {
      // the liquor in the damp cloth tints it a little in its own colour
      const t = dt3[i], c = (t === 1 ? 0.25 : t === 2 ? 0.08 : t === 3 ? 0.08 : 0) * (dd > 1 ? 1 : dd);
      if (t === 1) { odr += c * l0; odg += c * l1; odb += c * l2; }
      else if (t === 2) { odr += c * m0; odg += c * m1; odb += c * m2; }
      else if (t === 3) { odr += c * w0; odg += c * w1; odb += c * w2; }
    }
    odr = odr > 5.99 ? 5.99 : odr; odg = odg > 5.99 ? 5.99 : odg; odb = odb > 5.99 ? 5.99 : odb;
    const s = sh[i] * (1 - DAMP * (dm[i] > 1 ? 1 : dm[i]));
    RB[o] = 12 + cr * EXPT[(odr * kx) | 0] * s * 0.953;
    RB[o + 1] = 12 + cg * EXPT[(odg * kx) | 0] * s * 0.953;
    RB[o + 2] = 12 + cb * EXPT[(odb * kx) | 0] * s * 0.953;
  }
  // the dye bleeds a little as it dries, more where it wicks: a soft blur of one LED or less over the whole picture
  const u = (cl(S.k[3], -1, 1) + 1) / 2, bl = 0.3 * pow(u, 2.5), bc = 1 - 2 * bl;
  if (bl > 0.01) {
    for (let y = 0; y < H; y++) for (let c = 0; c < 3; c++) {
      let p0 = RB[y * rs + c];
      for (let x = 0; x < W; x++) {
        const o = y * rs + x * 3 + c;
        const nx = x < W - 1 ? RB[o + 3] : RB[o];
        const v = bl * p0 + bc * RB[o] + bl * nx;
        p0 = RB[o]; RB[o] = v;
      }
    }
  }
  // and the cloth is drawn up between them, a fraction of a row at a time
  for (let y = 0; y < H; y++) for (let x = 0; x < W * 3; x++) IB[y * rs + x] = ya * RB[y * rs + x] + yo * RB[(y + 1) * rs + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    let r = IB[o], g = IB[o + 1], b = IB[o + 2];
    if (bl > 0.01) {
      const up = y > 0 ? o - rs : o, dn = y < H - 1 ? o + rs : o;
      r = bc * r + bl * (IB[up] + IB[dn]); g = bc * g + bl * (IB[up + 1] + IB[dn + 1]); b = bc * b + bl * (IB[up + 2] + IB[dn + 2]);
    }
    display.setPixel(x, y, r > 255 ? 255 : r | 0, g > 255 ? 255 : g | 0, b > 255 ? 255 : b | 0);
  }
}
