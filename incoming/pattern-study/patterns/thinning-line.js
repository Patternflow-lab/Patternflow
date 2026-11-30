// ===== Patternflow pattern =====
// Title:   Thinning Line
// Family:  selfthinning
// Idea:    A crowded stand of tree crowns seen from above grows, shades itself and thins out while storms open gaps that restart young cohorts, and a log-log plot underneath follows the stand's own density against its mean plant mass as a comet that slides up the straight minus three halves line.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the self-thinning rule w = K N^(-3/2) of crowded even-aged plant stands (Kyoji Yoda and colleagues, 1963, from memory), the constant final yield law it replaces for old stands (Kira, Ogawa and Shinozaki, 1953, from memory), individual-based zone-of-influence models with crowns that grow and suppress their neighbours (Jacob Weiner and others, 1980s to 1990s, years from memory), size-asymmetric competition for light (Weiner and Thomas, 1986, from memory), gap dynamics in a forest mosaic (Alex Watt, 1947, from memory), pattern round 294
// Round:   294
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3, Asymmetry=-1..1, Storms=-1..1
//
// Knob 1: Hue. An offset round the colour wheel for the leaves, so 0 is never red. At 0 seedlings are lime, mid crowns leaf green and big crowns deep green; at 0.1 the greens lean teal, 0.2 aqua, 0.3 blue, 0.5 violet, at 0.8 the crowns are gold (0.7 takes them through red) and at 0.9 yellow-green again. A dying crown is brown at every setting. The line and the comet in the plot follow the leaves.
// Knob 2: Speed. The clock of the stand, K2 / 2 model seconds a second. A lone crown in full light grows from radius 0.78 to 4 LEDs in 33 model seconds, to 6 in 56 and to 8 in 99: 33 s of watching at 2, 165 s at 0.4, 22 s at 3. A cohort of 700 seedlings is down to 150 plants after 55 model seconds. The stand at the opening has already run 60 + 50 K2 model seconds with storms, and has 80 to 160 plants (mean of six runs 133, 108, 119 and 80 at 0.4, 1, 2 and 3).
// Knob 3: Asymmetry. How unequally crowns share the light of the ground they cover together, the share going as height^b with b = 0.2 at -1, 2.3 at 0 (opening) and 5.4 at 1. The more it leans on size the sooner a cohort thins: 700 seedlings fall to 150 plants in 74, 55 and 41 model seconds, with a log-log slope between 400 and 60 plants of -1.44, -1.42 and -1.52 (four runs each, spread 0.05). Over 900 s with storms the stand sits 0.15 decades of mass above the line at -1 and on it at 1, with a median of 165, 130 and 115 plants. Crowns are drawn dimmer the less light they get, so it shows at once.
// Knob 4: Storms. Wind, rate and size together. A storm opens an oval gap with a long half-axis of 7 to 26 LEDs (times 1 + 0.3 K4) and fells the crowns whose edges lie in it, unless fewer than 30 plants stand. The wait is (5 + 17 E) / 3^K4 model seconds, E exponential with mean 1: 66 s on average at -1, 21 s at the opening 0.06, 7 s at 1. Over 900 s at speed 2 that was 15, 47 and 130 storms, with a median of 66, 130 and 282 plants. Seedlings fill the gap and the stand's mark in the plot jumps toward more plants and less mass (0.21 and 0.25 decades on average within 25 s at the opening), then slides back up the line.
//
// The stand is a torus of 64 by 92 LEDs and N is the real count of living plants on it. A plant has a crown of radius r and mass w = r^3. Every 0.2 model seconds a cell of ground with crown coverage C has light min(C, 1), shared among the crowns over it by height^b, and a plant's light share f is what it caught over its own crown. Radius grows at 0.1 f g (1 - (r/8.5)^4) LEDs a second, g from 0.9 to 1.1. A plant with f under its own threshold (0.43 to 0.61) loses vigour at 0.25 (1 - f/threshold) a second and dies at none, so a crowded stand dies down until crowns cover about 1.5 times the ground, N r^2 stays near constant and the mean of w goes as N^(-3/2). Seedlings of radius 0.78 come up at 0.02 per LED^2 a second where 4 by 4 LED blocks are covered by under 0.9, to 700 plants. The line in the plot is log w = 5.3 - 1.5 log N.

const W = 64, H = 128;
const AW = 64, AH = 92, AREA = AW * AH;      // ground: a torus, 64 by 92 LEDs
const BS = 4, BW = AW / BS, BH = AH / BS, NB = BW * BH;
const NCAP = 840, NLIVE = 700;
const STEP = 0.2;                              // one model step, seconds
const GR = 0.1, RMAX = 8.5, FC = 0.52, DV = 0.25, RV = 0.05;
const RHO = 0.02;                              // seeds per LED^2 per second into open blocks
const R0 = 0.78;                               // seedling radius
const GHOST = 0.8;                             // a fallen crown lasts this many real seconds
const HN = 240, HDT = 0.5;                     // history samples and their spacing in model seconds
// The plot.
const PT = 92, PL = 7, PR = 62, PTOP = 95, PBOT = 122, PH = H - PT;
const LN0 = 1.5, LN1 = 2.9, LW0 = 1.1, LW1 = 3.1;
const XA = PL + 2, XB = PR - 1, YA = PTOP + 1, YB = PBOT - 2;
const PPX = (XB - XA) / (LN1 - LN0), PPY = (YB - YA) / (LW1 - LW0);
const LK = 5.3;                                // log10 K of the minus three halves line
const { floor, ceil, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log, log10 } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mix = (a, b, t) => a + (b - a) * t;

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[1] = i === 0 ? t : i === 1 || i === 2 ? v : i === 3 ? q : p;
  out[2] = i === 0 || i === 1 ? p : i === 2 ? t : i === 3 || i === 4 ? v : q;
}

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random();
  const r = sqrt(-2 * log(u));
  spare = r * sin(2 * PI * v);
  return r * cos(2 * PI * v);
}

const wrap = (v, n) => v - n * floor(v / n);

export function setup(params) {
  spare = null;
  const S = {
    t: 0, acc: 0, clk: 0, warm: false, pre: false, quiet: false, hue: 0, beta: 2.3, speed: 1, stormK: 1,
    px: new Float32Array(NCAP), py: new Float32Array(NCAP), pr: new Float32Array(NCAP),
    pq: new Float32Array(NCAP), pg: new Float32Array(NCAP), pv: new Float32Array(NCAP),
    pf: new Float32Array(NCAP), pfs: new Float32Array(NCAP), pc: new Float32Array(NCAP),
    ph: new Float32Array(NCAP), pt: new Float32Array(NCAP), pj: new Float32Array(NCAP), pk: new Float32Array(NCAP),
    pst: new Uint8Array(NCAP), free: [],
    cov: new Float32Array(AREA), qs: new Float32Array(AREA), blk: new Float32Array(NB),
    nextStorm: 25, nStorm: 0, nBirth: 0, nDeath: 0, N: 0, mw: 1, lN: 0, lw: 0,
    hx: new Float32Array(HN), hy: new Float32Array(HN), hn: 0, hhead: 0, hacc: 0,
    buf: new Float32Array(AREA * 3), soil: new Float32Array(AREA * 3), order: [],
    tail: new Float32Array(W * PH), pbg: new Float32Array(W * PH * 3), pline: new Float32Array(W * PH),
    c1: [0, 0, 0], c2: [0, 0, 0], c3: [0, 0, 0], c4: [0, 0, 0],
  };
  for (let i = NCAP - 1; i >= 0; i--) S.free.push(i);
  // The ground: a dark brown with a slow mottling, never a speckle.
  const p1 = random() * 6.3, p2 = random() * 6.3, p3 = random() * 6.3, c = [0, 0, 0];
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const n = (sin(x * 0.37 + sin(y * 0.21 + p3) * 2 + p1) + sin(y * 0.29 + sin(x * 0.17 + p1) * 2 + p2) + sin((x + y) * 0.13 + p3)) / 3;
      hsv(0.075 + 0.01 * n, 0.55, 0.205 + 0.04 * n, c);
      const o = (y * AW + x) * 3;
      S.soil[o] = c[0];
      S.soil[o + 1] = c[1];
      S.soil[o + 2] = c[2];
    }
  buildPlot(S);
  params.s = S;
}

// The plot's fixed parts: its ground, grid, axes and ticks, and the mask of the dashed line.
function buildPlot(S) {
  const s = (PPY / PPX) * 1.5, c = [0, 0, 0];
  const bg = S.pbg, ln = S.pline;
  for (let y = 0; y < PH; y++) {
    const yy = y + PT;
    for (let x = 0; x < W; x++) {
      const lN = LN0 + (x - XA) / PPX, lw = LW0 + (YB - yy) / PPY;
      const dd = lw - (LK - 1.5 * lN);
      hsv(0.56, 0.42, mix(0.2, 0.15, sm(-0.05, 0.12, dd)) * (x >= PL && yy <= PBOT ? 1 : 0.85), c);
      const o = (y * W + x) * 3;
      bg[o] = c[0];
      bg[o + 1] = c[1];
      bg[o + 2] = c[2];
      // The line is 2.4 LEDs wide, dashed 6 on and 3 off.
      const dist = abs(yy - (YB - (LK - 1.5 * LN0 - LW0) * PPY + s * (x - XA))) / sqrt(1 + s * s);
      const along = (x - XA) * sqrt(1 + s * s);
      const dash = sm(0.0, 0.8, ((along % 9) + 9) % 9) * (1 - sm(5.2, 6.4, ((along % 9) + 9) % 9)) * 0.7 + 0.3;
      if (x >= PL && yy <= YB + 1) ln[y * W + x] = exp(-(dist * dist) / 1.5) * dash * (1 - sm(YB - 2, YB + 1, yy));
    }
  }
  const put = (x, y, v, tint) => {
    if (x < 0 || x >= W || y < PT || y >= H) return;
    const o = ((y - PT) * W + x) * 3;
    hsv(0.5, 0.25, v, c);
    bg[o] = max(bg[o], c[0] * tint);
    bg[o + 1] = max(bg[o + 1], c[1] * tint);
    bg[o + 2] = max(bg[o + 2], c[2] * tint);
  };
  // Faint grid at each decade, the axes, and ticks.
  for (const d of [2]) {
    const x = Math.round(XA + (d - LN0) * PPX);
    for (let y = PTOP; y <= PBOT; y += 1) if (y % 2 === 0) put(x, y, 0.3, 1);
  }
  for (const d of [1, 2, 3]) {
    const y = Math.round(YB - (d - LW0) * PPY);
    for (let x = PL; x <= PR; x += 1) if (x % 2 === 0) put(x, y, 0.3, 1);
  }
  for (let y = PTOP; y <= PBOT; y++) put(PL, y, 0.5, 1);
  for (let x = PL; x <= PR; x++) put(x, PBOT, 0.5, 1);
  for (const n of [15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700]) {
    const x = Math.round(XA + (log10(n) - LN0) * PPX), big = n === 100;
    if (x <= PL || x > PR) continue;
    for (let k = 1; k <= (big ? 4 : 2); k++) put(x, PBOT + k, big ? 0.55 : 0.4, 1);
  }
  for (const w of [3, 5, 10, 20, 30, 50, 100, 200, 300, 500, 1000]) {
    const y = Math.round(YB - (log10(w) - LW0) * PPY), big = w === 10 || w === 100 || w === 1000;
    if (y < PTOP || y >= PBOT) continue;
    for (let k = 1; k <= (big ? 4 : 2); k++) put(PL - k, y, big ? 0.55 : 0.4, 1);
  }
  // A faint rule between the stand and the plot.
  for (let x = 0; x < W; x++) put(x, PT, 0.22, 1);
}

// ---------------------------------------------------------------- model

function addPlant(S, x, y, r, flash) {
  if (!S.free.length) return -1;
  const i = S.free.pop();
  S.px[i] = x;
  S.py[i] = y;
  S.pr[i] = r;
  S.pq[i] = 0.92 + 0.16 * random();
  S.pg[i] = 0.9 + 0.2 * random();
  S.pc[i] = 0.82 + 0.36 * random();
  S.pv[i] = 1;
  S.pf[i] = 1;
  S.pfs[i] = 1;
  S.pt[i] = flash ? 0 : 9;
  S.pj[i] = random();
  S.pk[i] = random();
  S.ph[i] = 0;
  S.pst[i] = 1;
  return i;
}

function kill(S, i) {
  S.nDeath++;
  // In the run-up nobody is watching, so a fallen crown goes at once.
  if (S.pre) {
    S.pst[i] = 0;
    S.free.push(i);
    return;
  }
  S.pst[i] = 2;
  S.pt[i] = 0;
}

// The light each crown catches, and so f for each. A cell of ground is covered by crowns with a coverage c
// (1 inside, falling to 0 over the last LED of the rim); the light on the cell is min(sum c, 1); a crown's
// share of it is its c times height^b over the sum of the same.
function light(S, beta) {
  const { cov, qs, px, py, pr, pq, pst, pf, ph } = S;
  cov.fill(0);
  qs.fill(0);
  for (let i = 0; i < NCAP; i++) {
    if (pst[i] !== 1) continue;
    const r = pr[i], x = px[i], y = py[i], ext = r + 0.5;
    const hb = exp(beta * log(max(0.3, r * pq[i]) / 4));
    ph[i] = hb;
    const x0 = floor(x - ext), x1 = floor(x + ext), y0 = floor(y - ext), y1 = floor(y + ext);
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y, ro = wrap(yy, AH) * AW;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x;
        const c = r + 0.5 - sqrt(dx * dx + dy * dy);
        if (c <= 0) continue;
        const cc = c > 1 ? 1 : c, o = ro + wrap(xx, AW);
        cov[o] += cc;
        qs[o] += cc * hb;
      }
    }
  }
  for (let i = 0; i < NCAP; i++) {
    if (pst[i] !== 1) continue;
    const r = pr[i], x = px[i], y = py[i], ext = r + 0.5, hb = ph[i];
    const x0 = floor(x - ext), x1 = floor(x + ext), y0 = floor(y - ext), y1 = floor(y + ext);
    let A = 0, L = 0;
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y, ro = wrap(yy, AH) * AW;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x;
        const c = r + 0.5 - sqrt(dx * dx + dy * dy);
        if (c <= 0) continue;
        const cc = c > 1 ? 1 : c, o = ro + wrap(xx, AW), C = cov[o];
        A += cc;
        L += ((cc * hb) / qs[o]) * (C > 1 ? 1 : C);
      }
    }
    pf[i] = A > 0 ? L / A : 1;
  }
}

function stats(S) {
  let n = 0, sw = 0;
  for (let i = 0; i < NCAP; i++)
    if (S.pst[i] === 1) {
      n++;
      sw += S.pr[i] * S.pr[i] * S.pr[i];
    }
  S.N = n;
  S.mw = n ? sw / n : 1;
}

// A storm: an oval gap with a soft edge, random place, size and direction.
function storm(S, R) {
  const cx = random() * AW, cy = random() * AH, th = random() * PI, asp = 1 + 1.3 * random();
  const a = R, b = R / asp, ct = cos(th), st = sin(th), nz = random() * 6.3;
  for (let i = 0; i < NCAP; i++) {
    if (S.pst[i] !== 1) continue;
    let dx = S.px[i] - cx, dy = S.py[i] - cy;
    dx -= AW * Math.round(dx / AW);
    dy -= AH * Math.round(dy / AH);
    const u = (dx * ct + dy * st) / a, v = (-dx * st + dy * ct) / b;
    // The crown counts as well as the stem: a plant goes if its crown edge, not its middle, is in the gap.
    const q = sqrt(u * u + v * v) - (0.85 * S.pr[i]) / sqrt(a * b) + 0.08 * sin(nz + 3 * atan2(v, u));
    const p = 0.97 * (1 - sm(0.35, 0.85, q));
    if (random() < p) kill(S, i);
  }
  S.nStorm++;
}
const atan2 = Math.atan2;

function stormSize(S) {
  const u = random();
  return (7 + 19 * pow(u, 1.3)) * (1 + 0.3 * S.stormK);
}

// Seedlings go into blocks of 4 by 4 LEDs of ground that the crowns cover by less than half.
function recruit(S, h) {
  const { cov, blk } = S;
  for (let by = 0; by < BH; by++)
    for (let bx = 0; bx < BW; bx++) {
      let sum = 0;
      for (let y = 0; y < BS; y++) {
        const o = (by * BS + y) * AW + bx * BS;
        for (let x = 0; x < BS; x++) sum += cov[o + x];
      }
      blk[by * BW + bx] = sum / (BS * BS);
    }
  let n = 0;
  for (let i = 0; i < NCAP; i++) if (S.pst[i] === 1) n++;
  const lam = RHO * BS * BS * h;
  for (let b = 0; b < NB && n < NLIVE; b++) {
    const free = cl((0.9 - blk[b]) / 0.4, 0, 1);
    if (free <= 0) continue;
    let k = lam * free;
    while (k > 0 && n < NLIVE) {
      if (random() < k) {
        const bx = b % BW, by = floor(b / BW);
        const i = addPlant(S, bx * BS + random() * BS, by * BS + random() * BS, R0 * exp(0.15 * gauss()), true);
        if (i < 0) return;
        S.nBirth++;
        n++;
        blk[b] += 0.12;
      }
      k -= 1;
    }
  }
}

function step(S, h) {
  light(S, S.beta);
  const { pst, pr, pf, pv, pg, pc, pfs } = S;
  const lf = 1 - exp(-h / 1.5);
  for (let i = 0; i < NCAP; i++) {
    if (pst[i] !== 1) continue;
    const f = pf[i], r = pr[i], fc = FC * pc[i];
    const q = r / RMAX, q2 = q * q;
    pr[i] = r + GR * f * pg[i] * (1 - q2 * q2) * h;
    pfs[i] += (f - pfs[i]) * lf;
    if (f < fc) {
      pv[i] -= DV * (1 - f / fc) * h;
      if (pv[i] <= 0) kill(S, i);
    } else pv[i] = min(1, pv[i] + RV * min(1, (f - fc) / (1 - fc)) * h);
  }
  recruit(S, h);
  S.t += h;
  if (S.t >= S.nextStorm) {
    // A storm leaves a stand behind: with fewer than 30 plants standing it passes by.
    if (S.N >= 30 && !S.quiet) storm(S, stormSize(S));
    // The time to the next storm is exponential with a floor, so the gaps never come on a beat.
    S.nextStorm = S.t + (5 + 17 * -log(random() || 1e-9)) / (S.stormRate * (S.pre ? 1.6 : 1));
  }
  S.hacc += h;
  stats(S);
  S.lN = log10(max(1, S.N));
  S.lw = log10(max(0.05, S.mw));
  while (S.hacc >= HDT) {
    S.hacc -= HDT;
    S.hx[S.hhead] = S.lN;
    S.hy[S.hhead] = S.lw;
    S.hhead = (S.hhead + 1) % HN;
    if (S.hn < HN) S.hn++;
  }
}

function knobs(S, k) {
  S.hue = k[0];
  S.speed = cl(k[1], 0.4, 3);
  const a = cl(k[2], -1, 1) + 1;
  S.beta = 0.2 + 1.6 * a + 0.5 * a * a;
  const sk = cl(k[3], -1, 1);
  S.stormK = sk;
  S.stormRate = pow(3, sk);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  knobs(S, k);
  const d = cl(dt || 0, 0, 0.1);
  if (!S.warm) {
    S.warm = true;
    // The stand has been growing for 60 model seconds and 50 more to the unit of Speed, with storms.
    const T = 60 + 50 * S.speed;
    for (let i = 0; i < NLIVE; i++) addPlant(S, random() * AW, random() * AH, R0 * exp(0.22 * gauss()), false);
    S.nextStorm = 6 + 14 * random();
    // The last 8 s of the run-up are calm, so that the first frame is a stand and not a blow-down.
    // Its storms come 1.6 times as often as later, as if it had more years behind it than the growth shows.
    S.pre = true;
    let t = 0;
    while (t < T) {
      S.quiet = t > T - 8;
      const h = t > T - 10 ? 0.2 : 0.4;
      step(S, h);
      t += h;
    }
    S.quiet = false;
    S.pre = false;
  }
  // Model time runs at Speed over two; the fixed step makes the model the same at any frame rate.
  S.clk += d * S.speed * 0.5;
  S.acc += d * S.speed * 0.5;
  let guard = 0;
  while (S.acc >= STEP && guard++ < 12) {
    S.acc -= STEP;
    step(S, STEP);
  }
  // Real-time timers: the flash of a birth, the fall of a crown.
  for (let i = 0; i < NCAP; i++) {
    const st = S.pst[i];
    if (st === 2) {
      S.pt[i] += d;
      if (S.pt[i] > GHOST) {
        S.pst[i] = 0;
        S.free.push(i);
      }
    } else if (st === 1 && S.pt[i] < 5) S.pt[i] += d;
  }
}

// ---------------------------------------------------------------- picture

// Blend the three colours of a crown (centre, middle, rim) toward a tint by t.
function tint(S, h, sat, v, t, f2, f3) {
  const c = S.c4, c1 = S.c1, c2 = S.c2, c3 = S.c3;
  hsv(h, sat, v, c);
  for (let k = 0; k < 3; k++) {
    c1[k] = mix(c1[k], c[k], t);
    c2[k] = mix(c2[k], c[k] * f2, t);
    c3[k] = mix(c3[k], c[k] * f3, t);
  }
}

function paint(S, i, buf, hue) {
  const st = S.pst[i], r = S.pr[i], v = S.pv[i], c1 = S.c1, c2 = S.c2, c3 = S.c3, ck = S.clk, wa = S.pj[i], wb = S.pk[i];
  // The crowns sway in the wind, bigger ones by more, each on its own slow clock.
  const sa = 0.14 + 0.05 * r;
  const x = S.px[i] + sa * sin(ck * (0.7 + 0.6 * wb) + 6.28 * wa), y = S.py[i] + sa * sin(ck * (0.6 + 0.7 * wa) + 6.28 * wb + 1.3);
  const s = sm(0.8, 9.5, r), base = 0.3 + hue, jv = 0.9 + 0.2 * wb;
  let rd = r * (0.72 + 0.28 * sm(0, 0.3, v)), alpha, pale = 0, brown = 0, sh = 1;
  if (st === 1) {
    rd = max(1.05, rd);
    alpha = 0.35 + 0.65 * sm(0, 0.3, v);
    brown = sm(0.7, 0.2, v) * 0.9;
    sh = 0.6 + 0.4 * S.pfs[i];
  } else {
    const gp = S.pt[i] / GHOST;
    rd *= 1 + 0.1 * gp;
    alpha = (1 - gp) * (1 - gp) * 0.85 * sm(0, 0.12, gp * 3);
    pale = 0.62;
  }
  if (rd < 0.45 || alpha <= 0.01) return;
  // Centre, middle and rim colours: lime when small, deep green when big, shaded by the light the crown gets.
  const hh = base - 0.06 + 0.125 * s + (wa - 0.5) * 0.04, sat = 0.87;
  hsv(hh - 0.01, sat * 0.85, mix(0.92, 0.8, s) * jv * (sh * 0.5 + 0.5), c1);
  hsv(hh, sat, mix(0.7, 0.4, s) * jv * sh, c2);
  hsv(hh + 0.02, 0.92, mix(0.55, 0.23, s) * jv * sh, c3);
  if (brown > 0) tint(S, 0.075, 0.78, 0.55, brown, 0.9, 0.6);
  if (pale > 0) tint(S, base - 0.05, 0.18, 1, pale, 0.95, 0.8);
  const shadow = st === 1 ? 0.52 * cl((rd - 1.6) / 3, 0, 1) * min(1, alpha * 1.5) : 0;
  const sw = 1.5 + 0.07 * rd, ext = rd + (shadow > 0 ? sw + 0.8 : 1.4), edge = rd < 3 ? 0.9 - 0.12 * rd : 0.55;
  const x0 = floor(x - ext), x1 = floor(x + ext), y0 = floor(y - ext), y1 = floor(y + ext);
  const hx = x - 0.22 * rd, hy = y - 0.22 * rd, sx = x + 0.08 * rd, sy = y + 0.08 * rd;
  // An uneven outline and a slow mottling on crowns of 3 LEDs and over.
  const lob = 0.05 * sm(2, 5, rd), mot = 0.16 * sm(3, 7, rd);
  const ph1 = 6.28 * wa + 0.3 * ck, ph2 = 6.28 * wb - 0.22 * ck, c2a = cos(ph1), s2a = sin(ph1), c3a = cos(ph2), s3a = sin(ph2);
  for (let yy = y0; yy <= y1; yy++) {
    const ro = wrap(yy, AH) * AW, py = yy + 0.5;
    for (let xx = x0; xx <= x1; xx++) {
      const px = xx + 0.5, o = (ro + wrap(xx, AW)) * 3, dx = px - x, dy = py - y;
      let d = sqrt(dx * dx + dy * dy);
      if (lob > 0 && d > 0.01) {
        const ux = dx / d, uy = dy / d;
        d /= 1 + lob * ((ux * ux - uy * uy) * c2a + 2 * ux * uy * s2a + 0.7 * (ux * (4 * ux * ux - 3) * c3a + uy * (3 - 4 * uy * uy) * s3a));
      }
      if (shadow > 0 && d > rd - 0.6) {
        const ds = sqrt((px - sx) * (px - sx) + (py - sy) * (py - sy));
        if (ds > rd - 0.4 && ds < rd + sw) {
          const k = 1 - shadow * (1 - sm(rd - 0.4, rd + sw, ds));
          buf[o] *= k;
          buf[o + 1] *= k;
          buf[o + 2] *= k;
        }
      }
      const a0 = sm(rd + edge, rd - edge, d) * alpha;
      if (a0 <= 0.004) continue;
      // Shade by the distance from a highlight up and to the left, and darken the rim.
      const t = cl(sqrt((px - hx) * (px - hx) + (py - hy) * (py - hy)) / (1.25 * rd), 0, 1), e = sm(0.62, 1, d / rd) * 0.6;
      const u = t < 0.5 ? t * 2 : (t * 2 - 1) * (t * 2 - 1), A = t < 0.5 ? c1 : c2, B = t < 0.5 ? c2 : c3;
      const tx = mot > 0 ? 1 + mot * (sin(0.85 * dx + ph1) * sin(0.75 * dy + ph2) + 0.6 * sin(0.5 * (dx - dy) + ph2 + 1.3)) : 1;
      for (let k = 0; k < 3; k++) buf[o + k] = buf[o + k] * (1 - a0) + mix(mix(A[k], B[k], u), c3[k], e) * tx * a0;
    }
  }
}

// The lime flash where a seedling comes up, a soft glow a little over three LEDs across.
function birthFlash(S, i, hue) {
  const tt = S.pt[i], a = exp(-tt / 0.35) * 0.42 * min(1, tt * 12 + 0.3);
  if (a < 0.02) return;
  const c = S.c1, buf = S.buf, x = S.px[i], y = S.py[i];
  hsv(0.24 + hue, 0.65, 1, c);
  for (let yy = floor(y - 2.5); yy <= floor(y + 2.5); yy++) {
    const ro = wrap(yy, AH) * AW, dy = yy + 0.5 - y;
    for (let xx = floor(x - 2.5); xx <= floor(x + 2.5); xx++) {
      const dx = xx + 0.5 - x, g = exp(-(dx * dx + dy * dy) / 1.5) * a, o = (ro + wrap(xx, AW)) * 3;
      for (let k = 0; k < 3; k++) buf[o + k] = min(1.2, buf[o + k] + c[k] * g);
    }
  }
}

function drawStand(display, S) {
  const buf = S.buf, ord = S.order, hue = S.hue;
  buf.set(S.soil);
  ord.length = 0;
  for (let i = 0; i < NCAP; i++) if (S.pst[i] !== 0) ord.push(i);
  ord.sort((a, b) => S.pr[a] * S.pq[a] - S.pr[b] * S.pq[b]);
  // Live crowns small to big, then the crowns that are falling, so that their pale flash is never hidden.
  for (const i of ord) if (S.pst[i] === 1) paint(S, i, buf, hue);
  for (const i of ord) if (S.pst[i] === 2) paint(S, i, buf, hue);
  for (const i of ord) if (S.pst[i] === 1 && S.pt[i] < 1.4) birthFlash(S, i, hue);
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const o = (y * AW + x) * 3;
      display.setPixel(x, y, Math.round(min(1, buf[o]) * 255), Math.round(min(1, buf[o + 1]) * 255), Math.round(min(1, buf[o + 2]) * 255));
    }
}

// Where a (log N, log mean mass) lands in the plot, in LEDs, held just inside its frame.
function px2(lN, lw, out) {
  out[0] = cl(XA + (lN - LN0) * PPX, XA - 1.5, XB + 1.5);
  out[1] = cl(YB - (lw - LW0) * PPY, YA - 1.5, YB + 1.5);
}

function drawPlot(display, S) {
  const tail = S.tail, hue = S.hue, bg = S.pbg, ln = S.pline, n = S.hn, pa = [0, 0], pb = [0, 0], head = [0, 0];
  tail.fill(0);
  // The tail is the stand's own history, oldest to newest, each piece laid down 2 LEDs wide and fading with age.
  for (let k = 0; k + 1 < n; k++) {
    const ia = (S.hhead - n + k + HN * 2) % HN, ib = (ia + 1) % HN;
    px2(S.hx[ia], S.hy[ia], pa);
    px2(S.hx[ib], S.hy[ib], pb);
    const m = max(1, ceil(sqrt((pb[0] - pa[0]) * (pb[0] - pa[0]) + (pb[1] - pa[1]) * (pb[1] - pa[1])) / 0.5)), I = ((k + 0.5) / n) * 0.95;
    for (let q = 0; q <= m; q++) splatMax(tail, pa[0] + ((pb[0] - pa[0]) * q) / m, pa[1] + ((pb[1] - pa[1]) * q) / m, I);
  }
  px2(S.lN, S.lw, head);
  const c = S.c1, c2 = S.c2, c3 = S.c3, o3 = [0, 0, 0];
  hsv(0.55 + hue, 0.4, 0.8, c);        // the line
  hsv(0.13 + hue, 0.85, 1, c2);        // the comet
  hsv(0.15 + hue, 0.25, 1, c3);        // its head
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, dx = x - head[0], dy = y + PT - head[1], d2 = dx * dx + dy * dy;
      const l = ln[i] * 0.55, a = min(1, tail[i]) * (tail[i] > 0.01 ? 1 : 0), core = min(1, exp(-d2 / 2.4)), halo = exp(-d2 / 14) * 0.32;
      for (let k = 0; k < 3; k++) {
        let v = bg[i * 3 + k] + c[k] * l;
        v = v * (1 - a) + c2[k] * a * (0.35 + 0.65 * a);
        v += c2[k] * halo;
        o3[k] = cl(v + (c3[k] - v) * core, 0, 1);
      }
      display.setPixel(x, y + PT, Math.round(o3[0] * 255), Math.round(o3[1] * 255), Math.round(o3[2] * 255));
    }
}

// A soft dot into the plot's tail buffer, keeping the larger where pieces overlap.
function splatMax(buf, px, py, v) {
  const ix = floor(px), iy = floor(py);
  for (let yy = iy - 1; yy <= iy + 2; yy++) {
    const ry = yy - PT;
    if (ry < 0 || ry >= PH) continue;
    for (let xx = ix - 1; xx <= ix + 2; xx++) {
      if (xx < 0 || xx >= W) continue;
      const g = v * exp(-((xx - px) * (xx - px) + (yy - py) * (yy - py)) * 0.75), o = ry * W + xx;
      if (g > buf[o]) buf[o] = g;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  drawStand(display, S);
  drawPlot(display, S);
}
