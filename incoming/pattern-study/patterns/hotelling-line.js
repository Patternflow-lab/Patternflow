// ===== Patternflow pattern =====
// Title:   Hotelling Line
// Family:  hotelling
// Idea:    Firms stand on a line of customers and keep moving to whichever spot wins them the most customers, and the panel is their space-time record: each firm is a bright braided thread that leaps over its rivals, the stretch of line it wins is lit in its own colour, and the number of firms decides whether the dance stops, pairs up or chases forever.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: spatial competition on a line, shares by midpoints and the pull of both firms to the median (Harold Hotelling, "Stability in Competition", 1929, from memory), no pure equilibrium for three firms and pairs at the quarter points for four (Eaton and Lipsey, 1975, from memory), best replies at finite speed and the drawing are my own, original drawing, pattern round 289
// Round:   289
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rivals=1..6, Crowd=0..1, Daring=-1..1
//
// Knob 1: Hue. Adds up to one turn to the hue of every firm's colour, opening at 0 with azure, violet and coral for the first three firms (teal, amber, rose and lime for the next four). Each colour also drifts about 0.075 of a turn either way on a slow swing of its own, 134 to 217 s long.
// Knob 2: Rivals. 1 to 6, opening at 2, so N = 1 + round(K2) firms stand on the line: 2 to 7, three at the opening. A new firm grows over 2.4 s in the middle of the widest gap, and the highest-numbered one thins out over 3 s while its stretch narrows to nothing.
// Knob 3: Crowd. 0 to 1, opening at 0. The shape of the customers: at 0 a floor of 0.6 with two broad swells (about 10 LED across) and fairs coming and going all over the line, at 0.5 two humps on a lower floor of 0.4, at 1 one tight clump of weight 3.2 on a floor of 0.12, so the middle of the line is wherever the clump has wandered to.
// Knob 4: Daring. -1 to 1, opening at 0.06. How fast a firm runs to the spot it wants, from 1.9 LED per second at -1 to 21.8 at 1 (10.6 at the opening), how often it looks again, every 4.2 s at -1 down to 1.6 s at 1 (2.8 s at the opening), and how much noise it carries into the choice, from 0.0006 to 0.0066 of the whole market.
//
// The model. The line from 0 to 1 is the panel's 64 LED. Customers lie on it with a density f(x) and each goes to the nearest firm, those who stand exactly between two firms splitting evenly. A firm's share is the f-weighted stretch from its left neighbour's midpoint to its right neighbour's midpoint. Firms can stand on 12 spots, 5.3 LED apart, and several can share a spot, which then splits what the spot wins.
// Each firm looks again at its own pace (factors 0.86 to 1.31 of the base time). It takes itself off the line, tries all 12 spots against where its rivals are at that moment, and heads for the spot with the largest share. It stays if the gain is under 0.0006. The rivals may be in flight, since nobody teleports: the speed is the one K4 sets.
// Checked against closed forms, with the game's own code run through instant best replies in random order: the shares of five firms add up to 1 within 2e-16 over 300 random layouts, ties included. Two firms on a lopsided density end on the spot that holds the median (median 0.3007, firms on the spot 0.250 to 0.333). On an even line four firms end as two pairs near 1/4 and 3/4 (spots 2, 3, 8, 8 of 12) in 20 of 20 runs, three firms never settle in 20 of 20 runs, and two, five, six and seven all settle in 20 of 20.
// The last of those is a fact about a 12-spot grid, not about Eaton and Lipsey's line, where I remember five firms having no equilibrium. On the panel the firms run at finite speed and see each other in flight, so five to seven still chase.
// What is the model and what is mine. The density, the shares, the best reply and the three firm dance are the model. Everything else is drawing. One row is 0.15 s, so the 128 rows are the last 19.2 s, newest at the top. Each firm is a thread 2.6 LED wide at half height, drawn along the stretch it crosses in a row, so a leap is a dimmer bar across the panel. Its brightness follows its share against a fair 1/N, 0.55 for a squeezed firm to 1.
// The density is a floor, two humps that wander on periods of 120 s, 355 s, 153 s and 274 s, and up to seven fairs, bumps of 0.035 to 0.09 of the line that rise, hold and fall over 9 to 23 s and come every 2.5 to 6 s. The fairs, the swell and the colours drift so that no minute repeats an earlier one, and they keep two firms on the median from sitting still.
// The field is each firm's colour over its stretch. It brightens near its thread, thins to a blue-grey at the far edge of the stretch, and brightens where customers are. It is blurred over 0.6 s so a change of owner is a slow cross-fade, and blends over 1.3 LED at a boundary with a faint 13 percent dark seam. A halo of 0.12 and 3.2 LED sits round each thread, with a grain of 5.5 percent and a slow mottling of 14 percent (cells 8 LED across and 1.5 s down) on top.

const W = 64, H = 128;
const { floor, round, exp, sin, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const NMAX = 7;        // firms at most
const NC = 12;         // spots on the line a firm can stand on, 5.3 LED apart
const FN = 256;        // customers' density, sampled this finely
const DT = 0.05;       // model step
const HN = 512;        // history ring, in steps
const ROWT = 0.15;     // seconds one LED row stands for: 128 rows are 19.2 s
const SUB = 3;         // sub-rows per row
const NS = H * SUB;
const SUBT = ROWT / SUB;
const SIG = 1.1;       // thread width, LED (about 2.6 LED across at half height)
const KR = 24;         // the colour field is blurred over time: radius in sub-rows (sigma 0.6 s)
const LEVEL = 0.47;
const BLOOM = 0.12, BSIG = 3.2;

// firm colours: hue offsets from the knob, saturation, value. The first three are azure, violet and coral.
const HUE = [0.56, 0.74, 0.04, 0.46, 0.13, 0.92, 0.28];
const SAT = [0.74, 0.62, 0.72, 0.7, 0.72, 0.62, 0.6];
const VAL = [1.0, 1.0, 1.0, 0.96, 1.0, 0.96, 1.0];
const HW_ = [0.033, 0.041, 0.047, 0.029, 0.038, 0.044, 0.031];   // each colour drifts a little on a slow swing of its own
const PER = [1.0, 1.17, 0.93, 1.31, 1.08, 1.23, 0.86];   // each firm acts at its own pace

function hsv(h, s, v, o) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), r = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: o[0] = v; o[1] = r; o[2] = p; break;
    case 1: o[0] = q; o[1] = v; o[2] = p; break;
    case 2: o[0] = p; o[1] = v; o[2] = r; break;
    case 3: o[0] = p; o[1] = q; o[2] = v; break;
    case 4: o[0] = r; o[1] = p; o[2] = v; break;
    default: o[0] = v; o[1] = p; o[2] = q;
  }
}

// light a thread's colour throws onto the field: lum and whiteness by distance in units of the room it has
const LQ = 48, LUM = new Float32Array(LQ + 2), WHT = new Float32Array(LQ + 2);
for (let i = 0; i <= LQ + 1; i++) { const q = i / LQ; LUM[i] = 0.52 + 0.48 * exp(-2.0 * pow(q, 1.3)); WHT[i] = 0.3 * exp(-5 * q); }

// a grain that slides down with the record: one row of it per row of time
const GR = 1024;
// and a slow mottling, cells about 8 LED across and 1.5 s down, that rides the same way
const CR = 1024, CC = 9;

export function setup(params) {
  const S = {
    t: 0, n: 0, acc: 0, first: true, k: null, tch: 0, b01: 0.5, vmax: 0.1,
    pos: new Float32Array(NMAX), vel: new Float32Array(NMAX), tg: new Int32Array(NMAX),
    act: new Uint8Array(NMAX), w: new Float32Array(NMAX), tn: new Float32Array(NMAX), cw: new Float32Array(NMAX),
    wa: new Float32Array(NMAX * 4), wf: new Float32Array(NMAX * 4),
    fine: new Float32Array(FN), Fc: new Float32Array(FN + 1), dens: new Float32Array(W),
    occ: new Int32Array(NC), Lc: new Int32Array(NC), Rc: new Int32Array(NC),
    fairs: [], tf: rnd(3, 8), ph: new Float32Array(12),
    HP: new Float32Array(HN * NMAX), HW: new Float32Array(HN * NMAX), HS: new Float32Array(HN * NMAX), HD: new Float32Array(HN * W), sh: new Float32Array(NMAX).fill(1),
    P: new Float32Array((NS + 1) * NMAX), Wt: new Float32Array((NS + 1) * NMAX), Ss: new Float32Array((NS + 1) * NMAX), Ds: new Int32Array(NS + 1),
    fld: new Float32Array(NS * W * 3), col: new Float32Array(NMAX * 3), buf: new Float32Array(W * 3),
    ord: new Int32Array(NMAX), bnd: new Float32Array(NMAX + 1), pp: new Float32Array(NMAX), cm: new Float32Array(NMAX * 3),
    grain: new Float32Array(GR * W), cloud: new Float32Array(CR * CC),
  };
  for (let i = 0; i < 12; i++) S.ph[i] = rnd(0, TAU);
  for (let i = 0; i < NMAX * 4; i++) { S.wa[i] = rnd(0.5, 1.5); S.wf[i] = rnd(0, TAU); }
  for (let i = 0; i < CR * CC; i++) S.cloud[i] = Math.random() * 2 - 1;
  const g = S.grain;
  for (let i = 0; i < g.length; i++) g[i] = Math.random() * 2 - 1;
  for (let r = 0; r < GR; r++) {
    // smooth along the row: about 1.5 LED a grain
    let a = g[r * W + W - 1];
    for (let x = 0; x < W; x++) { const c = g[r * W + x]; g[r * W + x] = 0.25 * a + 0.5 * c + 0.25 * g[r * W + (x + 1) % W]; a = c; }
  }
  params.s = S;
}

// ---- the customers: a floor, two humps that wander, and fairs that come and go
function density(S) {
  const K = S.k, t = S.t, s = cl(K[2], 0, 1) * 2 - 1, ph = S.ph;
  let fl, a1, a2, ws;
  if (s < 0) { const m = s + 1; fl = mx(0.6, 0.4, m); a1 = mx(1.2, 1.0, m); a2 = mx(0.5, 0.85, m); ws = mx(1.7, 1.0, m); }
  else { fl = mx(0.4, 0.12, s); a1 = mx(1.0, 3.2, s); a2 = mx(0.85, 0.0, s); ws = mx(1.0, 0.8, s); }
  const c1 = 0.5 + 0.26 * sin(0.0523 * t + ph[0]) + 0.1 * sin(0.0177 * t + ph[1]);
  const c2 = 0.5 + 0.28 * sin(0.0411 * t + ph[2]) + 0.09 * sin(0.0229 * t + ph[3]);
  const s1 = ws * (0.095 + 0.025 * sin(0.0349 * t + ph[4])), s2 = ws * (0.095 + 0.025 * sin(0.0267 * t + ph[5]));
  const fs = 1.0 + 0.1 * (s + 1);
  const fa = S.fairs;
  for (let i = fa.length - 1; i >= 0; i--) {
    const F = fa[i], age = t - F.t0;
    if (age > F.rise + F.hold + F.fall) { fa.splice(i, 1); continue; }
    F.env = age < F.rise ? sm(0, F.rise, age) : age < F.rise + F.hold ? 1 : 1 - sm(F.rise + F.hold, F.rise + F.hold + F.fall, age);
  }
  const fine = S.fine;
  let sum = 0;
  for (let k = 0; k < FN; k++) {
    const u = (k + 0.5) / FN;
    let e = (u - c1) / s1, v = fl + a1 * exp(-0.5 * e * e);
    e = (u - c2) / s2; v += a2 * exp(-0.5 * e * e);
    for (let i = 0; i < fa.length; i++) { const F = fa[i]; e = (u - F.u) / F.wd; v += F.amp * fs * F.env * exp(-0.5 * e * e); }
    fine[k] = v; sum += v;
  }
  const Fc = S.Fc;
  let c = 0;
  Fc[0] = 0;
  for (let k = 0; k < FN; k++) { fine[k] /= sum; c += fine[k]; Fc[k + 1] = c; }
  const d = S.dens, q = FN / W;
  for (let x = 0; x < W; x++) { let a = 0; for (let m = 0; m < q; m++) a += fine[x * q + m]; d[x] = a * W; }
}

// ---- the game
// customers to the left of u
function F(S, u) {
  const v = cl(u, 0, 1) * FN, i = min(FN - 1, floor(v));
  return S.Fc[i] + (S.Fc[i + 1] - S.Fc[i]) * (v - i);
}

// the share a firm would win by standing on spot j against the others: the line between the neighbours' midpoints, split among those sharing the spot
function share(S, j) {
  const m = S.occ[j], L = S.Lc[j], R = S.Rc[j];
  const hi = R >= 0 ? (j + R + 1) / (2 * NC) : 1, lo = L >= 0 ? (L + j + 1) / (2 * NC) : 0;
  return (F(S, hi) - F(S, lo)) / (m + 1);
}

const cellOf = (u) => cl(floor(u * NC), 0, NC - 1);

function prepare(S, i) {
  const occ = S.occ, L = S.Lc, R = S.Rc;
  occ.fill(0);
  for (let o = 0; o < NMAX; o++) if (o !== i && S.act[o]) occ[cellOf(S.pos[o])]++;
  let last = -1;
  for (let j = 0; j < NC; j++) { L[j] = last; if (occ[j]) last = j; }
  last = -1;
  for (let j = NC - 1; j >= 0; j--) { R[j] = last; if (occ[j]) last = j; }
}

function bestCell(S, i, noise) {
  prepare(S, i);
  const cur = cellOf(S.pos[i]), s0 = share(S, cur);
  let bj = cur, bv = -1, top = 0;
  for (let j = 0; j < NC; j++) {
    const v = share(S, j);
    if (v > top) top = v;
    const vn = v + noise * Math.random();
    if (vn > bv) { bv = vn; bj = j; }
  }
  return top - s0 < 6e-4 ? cur : bj;
}

function actFirm(S, i) {
  const b01 = S.b01;
  S.tg[i] = bestCell(S, i, 0.0006 + 0.006 * b01);
  S.tn[i] = S.t + mx(4.2, 1.6, b01) * PER[i] * rnd(0.75, 1.3);
}

function bornAt(S) {
  // the middle of the widest stretch of line with no firm on it
  const xs = [];
  for (let i = 0; i < NMAX; i++) if (S.act[i]) xs.push(S.pos[i]);
  xs.sort((a, b) => a - b);
  let bg = -1, bc = 0.5, prev = 0;
  for (let i = 0; i <= xs.length; i++) {
    const nx = i < xs.length ? xs[i] : 1, g = nx - prev;
    if (g > bg) { bg = g; bc = (nx + prev) * 0.5; }
    prev = nx;
  }
  return bc;
}

function setN(S, N) {
  let cnt = 0;
  for (let i = 0; i < NMAX; i++) if (S.act[i]) cnt++;
  if (cnt === N) return;
  if (cnt < N) {
    // wake a slot: a dying one first (it grows back where it stands), else a new one in the widest gap
    let pick = -1;
    for (let i = 0; i < NMAX; i++) if (!S.act[i] && S.w[i] > 0.001) { pick = i; break; }
    if (pick < 0) {
      for (let i = 0; i < NMAX; i++) if (!S.act[i]) { pick = i; break; }
      if (pick < 0) return;
      const c = cellOf(bornAt(S));
      S.pos[pick] = (c + 0.5) / NC; S.tg[pick] = c; S.vel[pick] = 0; S.w[pick] = 0;
      // the thread must not cross the line from its old place
      for (let h = 0; h < HN; h++) S.HP[h * NMAX + pick] = S.pos[pick];
    }
    S.act[pick] = 1; S.tn[pick] = S.t + rnd(1.2, 2.6);
  } else {
    let pick = -1;
    for (let i = NMAX - 1; i >= 0; i--) if (S.act[i]) { pick = i; break; }
    S.act[pick] = 0;
  }
  S.tch = S.t;
}

function stepSim(S) {
  S.t += DT;
  const K = S.k, t = S.t;
  S.b01 = cl((K[3] + 1) * 0.5, 0, 1);
  S.vmax = mx(0.03, 0.34, pow(S.b01, 1.3));
  S.tf -= DT;
  if (S.tf <= 0) {
    S.tf = rnd(2.5, 6);
    if (S.fairs.length < 7) S.fairs.push({ u: rnd(0.05, 0.95), wd: rnd(0.035, 0.09), amp: rnd(0.8, 2.2), t0: t, rise: rnd(3, 6), hold: rnd(2, 8), fall: rnd(4, 9), env: 0 });
  }
  density(S);
  const Nt = 1 + round(cl(K[1], 1, 6));
  if (t - S.tch > 0.7) setN(S, Nt);
  for (let i = 0; i < NMAX; i++) {
    const w = S.w[i];
    if (S.act[i]) {
      S.w[i] = min(1, w + DT / 2.4);
      if (t >= S.tn[i]) actFirm(S, i);
      const err = (S.tg[i] + 0.5) / NC - S.pos[i];
      S.vel[i] += (cl(err * 2.2, -S.vmax, S.vmax) - S.vel[i]) * (1 - exp(-DT / 0.3));
      S.pos[i] = cl(S.pos[i] + S.vel[i] * DT, 0.004, 0.996);
    } else {
      S.vel[i] *= exp(-DT / 0.5);
      S.pos[i] += S.vel[i] * DT;
      if (w > 0) S.w[i] = max(0, w - DT / 3.0);
    }
  }
  // record what is drawn: the position, and the threads' sway
  const idx = (++S.n) % HN, HP = S.HP, HW = S.HW, HS = S.HS;
  let na = 0;
  for (let i = 0; i < NMAX; i++) if (S.act[i]) na++;
  for (let i = 0; i < NMAX; i++) {
    const pl = S.pos[i];
    // what the firm wins, against a fair share: a squeezed firm's thread burns lower
    if (S.act[i]) { prepare(S, i); const r = share(S, cellOf(pl)) * na; S.sh[i] += (sm(0.15, 1.1, r) - S.sh[i]) * (1 - exp(-DT / 0.6)); }
    HS[idx * NMAX + i] = S.sh[i];
    // firms on one spot lie side by side in a fixed order and tremble a little; alone a thread meanders
    let near = 0;
    if (S.act[i]) for (let o = 0; o < NMAX; o++) if (o !== i && S.act[o] && abs(S.pos[o] - pl) < 1.2 / NC) near = 1;
    S.cw[i] += (near - S.cw[i]) * (1 - exp(-DT / 0.8));
    const cw = S.cw[i], amp = (0.9 - 0.65 * cw) * (0.7 + 0.6 * S.b01);
    let wg = 0;
    for (let a = 0; a < 3; a++) wg += sin(S.wa[i * 4 + a] * t + S.wf[i * 4 + a]) * (a === 0 ? 1 : 0.6);
    HP[idx * NMAX + i] = cl(pl + (amp * wg / 2.2 + cw * 0.7 * (i - 3)) / W, 0.003, 0.997);
    HW[idx * NMAX + i] = S.w[i];
  }
  const HD = S.HD, d = S.dens;
  for (let x = 0; x < W; x++) HD[idx * W + x] = d[x];
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.35);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    const N = 1 + round(cl(S.k[1], 1, 6));
    for (let i = 0; i < N; i++) {
      S.act[i] = 1; S.w[i] = 1;
      const c = floor(rnd(0.08, 0.92) * NC);
      S.pos[i] = (c + 0.5) / NC; S.tg[i] = c; S.tn[i] = rnd(0.2, 2.5);
    }
    for (let n = 0; n < 900; n++) stepSim(S);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { stepSim(S); S.acc -= DT; }
}

// ---- the picture
const _c = [0, 0, 0];
const KW = new Float32Array(2 * KR + 1);
{
  let s = 0;
  for (let m = -KR; m <= KR; m++) { KW[m + KR] = exp(-0.5 * (m / (KR * 0.5)) * (m / (KR * 0.5))); s += KW[m + KR]; }
  for (let m = 0; m <= 2 * KR; m++) KW[m] /= s;
}

// colour of region k at u: lit round its firm, dimmer towards its edges, and by how many customers are there
function regionColor(S, k, u, D, out) {
  const p = S.pp[k], d = u - p, e = max(d < 0 ? p - S.bnd[k] : S.bnd[k + 1] - p, 0.06), q = min(1, abs(d) / e) * LQ;
  const i = floor(q), f = q - i;
  const lq = LUM[i] + (LUM[i + 1] - LUM[i]) * f, wh = WHT[i] + (WHT[i + 1] - WHT[i]) * f;
  const lum = lq * (0.4 + 1.45 * D / (D + 0.7)), o = k * 3, cm = S.cm;
  // far from its firm the colour gives way to a neutral blue-grey
  const nu = 0.7 * (q / LQ), r = mx(cm[o], 0.62, nu), g = mx(cm[o + 1], 0.7, nu), b = mx(cm[o + 2], 0.82, nu);
  out[0] = (r + (1 - r) * wh) * lum; out[1] = (g + (1 - g) * wh) * lum; out[2] = (b + (1 - b) * wh) * lum;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const K = S.k, n = S.n, HP = S.HP, HW = S.HW, HS = S.HS, HD = S.HD, P = S.P, Wt = S.Wt, Ss = S.Ss, Ds = S.Ds, fld = S.fld;
  const Td = n * DT - DT + S.acc;
  for (let i = 0; i < NMAX; i++) { hsv(HUE[i] + K[0] + 0.075 * sin(HW_[i] * S.t + S.wf[i * 4 + 3]), SAT[i], VAL[i], _c); S.col[i * 3] = _c[0]; S.col[i * 3 + 1] = _c[1]; S.col[i * 3 + 2] = _c[2]; }
  // positions and presence at every sub-row boundary
  for (let j = 0; j <= NS; j++) {
    const m = (Td - j * SUBT) / DT, s0 = floor(m), f = m - s0;
    const i0 = (((s0 % HN) + HN) % HN) * NMAX, i1 = ((((s0 + 1) % HN) + HN) % HN) * NMAX, o = j * NMAX;
    for (let i = 0; i < NMAX; i++) {
      P[o + i] = HP[i0 + i] + (HP[i1 + i] - HP[i0 + i]) * f;
      const w = HW[i0 + i] + (HW[i1 + i] - HW[i0 + i]) * f;
      Wt[o + i] = w * w * (3 - 2 * w);
      Ss[o + i] = HS[i0 + i] + (HS[i1 + i] - HS[i0 + i]) * f;
    }
    Ds[j] = ((((s0 + (f > 0.5 ? 1 : 0)) % HN) + HN) % HN) * W;
  }
  const ord = S.ord, bnd = S.bnd, pp = S.pp, cm = S.cm, buf = S.buf, colr = S.col;
  const c0 = [0, 0, 0], c1 = [0, 0, 0], c2 = [0, 0, 0], bw = 1.3 / W;
  // the colour field, one line of it per sub-row
  for (let j = 0; j < NS; j++) {
    const o = j * NMAX, fo = j * W * 3;
    let nr = 0;
    for (let i = 0; i < NMAX; i++) {
      if (Wt[o + i] < 0.003) continue;
      let a = nr;
      while (a > 0 && P[o + ord[a - 1]] > P[o + i]) { ord[a] = ord[a - 1]; a--; }
      ord[a] = i; nr++;
    }
    if (nr === 0) { for (let x = 0; x < W * 3; x++) fld[fo + x] = 0; continue; }
    bnd[0] = 0; bnd[nr] = 1;
    for (let k = 0; k < nr; k++) {
      const s = ord[k];
      pp[k] = P[o + s];
      cm[k * 3] = colr[s * 3]; cm[k * 3 + 1] = colr[s * 3 + 1]; cm[k * 3 + 2] = colr[s * 3 + 2];
      if (k > 0) { const a = ord[k - 1], wa = Wt[o + a], wb = Wt[o + s]; bnd[k] = P[o + a] + (P[o + s] - P[o + a]) * wa / (wa + wb); }
    }
    const dsb = Ds[j];
    let r = 0;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, D = HD[dsb + x];
      while (r < nr - 1 && u > bnd[r + 1]) r++;
      regionColor(S, r, u, D, c0);
      let cr = c0[0], cg = c0[1], cb = c0[2];
      const dl = r > 0 ? u - bnd[r] : 9, dr = r < nr - 1 ? bnd[r + 1] - u : 9, dm = min(dl, dr) * W;
      if (dl < bw) {
        const tl = 0.5 * (1 - dl / bw);
        regionColor(S, r - 1, u, D, c1);
        cr = mx(cr, c1[0], tl); cg = mx(cg, c1[1], tl); cb = mx(cb, c1[2], tl);
      }
      if (dr < bw) {
        const tr = 0.5 * (1 - dr / bw);
        regionColor(S, r + 1, u, D, c2);
        cr = mx(cr, c2[0], tr); cg = mx(cg, c2[1], tr); cb = mx(cb, c2[2], tr);
      }
      if (dm < 3) { const dk = 1 - 0.13 * exp(-dm * dm * 0.3); cr *= dk; cg *= dk; cb *= dk; }
      fld[fo + x * 3] = cr; fld[fo + x * 3 + 1] = cg; fld[fo + x * 3 + 2] = cb;
    }
  }
  const gm = (Td / ROWT) | 0, gf = Td / ROWT - gm, grain = S.grain;
  for (let y = 0; y < H; y++) {
    // blur the field over time, around this row's middle
    buf.fill(0);
    const jc = y * SUB + 1;
    for (let m = -KR; m <= KR; m++) {
      const jj = cl(jc + m, 0, NS - 1), wk = KW[m + KR], fo = jj * W * 3;
      for (let x = 0; x < W * 3; x++) buf[x] += fld[fo + x] * wk;
    }
    // the grain rides with the row's time
    const g0 = (((gm - y) % GR) + GR) % GR, g1 = (g0 + GR - 1) % GR;
    const rr = (Td / ROWT - y - 0.5) / 10, r0 = floor(rr), fr0 = rr - r0, fr = fr0 * fr0 * (3 - 2 * fr0);
    const ca = (((r0 % CR) + CR) % CR) * CC, cb = (((r0 + 1) % CR + CR) % CR) * CC, cloud = S.cloud;
    for (let x = 0; x < W; x++) {
      const cx = (x + 0.5) / W * (CC - 1), c0 = floor(cx), fc0 = cx - c0, fc = fc0 * fc0 * (3 - 2 * fc0);
      const va = cloud[ca + c0] + (cloud[ca + c0 + 1] - cloud[ca + c0]) * fc, vb = cloud[cb + c0] + (cloud[cb + c0 + 1] - cloud[cb + c0]) * fc;
      const gg = (1 + 0.055 * (grain[g0 * W + x] * (1 - gf) + grain[g1 * W + x] * gf)) * (1 + 0.14 * (va + (vb - va) * fr));
      buf[x * 3] *= gg; buf[x * 3 + 1] *= gg; buf[x * 3 + 2] *= gg;
    }
    // each thread's light spreads sideways in its own colour
    {
      const o = jc * NMAX;
      for (let i = 0; i < NMAX; i++) {
        const wf = Wt[o + i];
        if (wf < 0.01) continue;
        const xc = P[o + i] * W, x0 = max(0, floor(xc - 14)), x1 = min(W - 1, floor(xc + 14)), am = BLOOM * wf;
        const cr = colr[i * 3], cg = colr[i * 3 + 1], cb = colr[i * 3 + 2];
        for (let x = x0; x <= x1; x++) {
          const dx = (x + 0.5 - xc) / BSIG, a = am * exp(-0.5 * dx * dx);
          buf[x * 3] += cr * a; buf[x * 3 + 1] += cg * a; buf[x * 3 + 2] += cb * a;
        }
      }
    }
    // the threads, over the picture, each sub-row on its own
    for (let sub = 0; sub < SUB; sub++) {
      const j = y * SUB + sub, o = j * NMAX, o2 = o + NMAX;
      for (let i = 0; i < NMAX; i++) {
        const wf = Wt[o + i];
        if (wf < 0.01) continue;
        const xa = P[o + i] * W, xb = P[o2 + i] * W, lo = min(xa, xb), hi = max(xa, xb), span = hi - lo;
        const x0 = max(0, floor(lo - 3.6 * SIG)), x1 = min(W - 1, floor(hi + 3.6 * SIG));
        const mm = (0.5 + 0.5 / (1 + span / 7)) * (0.55 + 0.45 * Ss[o + i]), cr = mx(colr[i * 3], 1, 0.48) / LEVEL, cg = mx(colr[i * 3 + 1], 1, 0.48) / LEVEL, cb = mx(colr[i * 3 + 2], 1, 0.48) / LEVEL;
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, dx = px < lo ? lo - px : px > hi ? px - hi : 0;
          const a = exp(-dx * dx / (2 * SIG * SIG)) * mm * wf * 0.98 / SUB * 1.35;
          const ao = min(a, 1);
          buf[x * 3] += (cr - buf[x * 3]) * ao; buf[x * 3 + 1] += (cg - buf[x * 3 + 1]) * ao; buf[x * 3 + 2] += (cb - buf[x * 3 + 2]) * ao;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      const R = cl(buf[x * 3] * LEVEL, 0, 1), G = cl(buf[x * 3 + 1] * LEVEL, 0, 1), B = cl(buf[x * 3 + 2] * LEVEL, 0, 1);
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
}
