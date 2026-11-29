// ===== Patternflow pattern =====
// Title:   Proneural Wave
// Family:  lateralinhibition
// Idea:    Bands of competence sweep across a mosaic of 190 hexagonal cells, and inside a band every cell reads its neighbours' Delta as Notch and answers Notch with less Delta, so a haze of nearly identical cells splits at the leading edge into amber sender cells that never touch among dark teal receivers, the senders age through rose to violet, and the trailing edge melts the lattice back to a flicker while the next band comes in from another side.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Delta-Notch lateral inhibition with feedback (Collier, Monk, Maini and Lewis, 1996), the morphogenetic furrow that sweeps across the Drosophila eye disc and leaves an ordered lattice behind it (Ready, Hanson and Benzer, 1976), the Hill function (A. V. Hill, 1910); the bands, the sheet, the colours and the drawing are original, pattern round 282
// Round:   282
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Front=1..4, Feedback=-1..1, Noise=-1..1
//
// Knob 1: Hue. Added to every hue of the palette. At 0 the ground is indigo, the receivers teal, young senders amber, older ones rose and the oldest violet; at 0.5 the wheel has turned half way round; 1 is the same as 0.
// Knob 2: Front. 1 to 4, opening at 2. How fast the bands run and how often they come. A band moves at 1.6 LED a second at 1, 3.2 at the opening and 6.4 at 4 (times 0.75 to 1.3 for each band). It is 37 to 60 LED deep at the opening and deeper with the square root of the speed. The wait for the next band is 62 to 110 LED of travel, so 19 to 34 s at the opening, 39 to 69 s at 1 and 10 to 17 s at 4.
// Knob 3: Feedback. -1 to 1, opening at 0. The Hill exponent m of both response curves: 2 at -1, 4 at 0, 6 at 1. After a band reaches a cell it takes the cell 5 s at the median (9.5 s for nine in ten) to settle on a side at m 2, and the lattice is soft and ragged; 0.4 s (1.2 s) at 4, where the leading edge is a sharp row; 0.2 s (0.8 s) at 6, where the cells snap and the lattice is rigid.
// Knob 4: Noise. -1 to 1, opening at 0.06. The size of the noise added to every Notch and Delta level each step, 0.006 (per square root of a model time unit) at -1, 0.02 at the opening and 0.06 at 1. It seeds the lattice. At -1 the order runs from the leading edge row by row; at 1 each cell picks its side on its own, so senders end up side by side, holes open in the lattice, and the ground flickers.
//
// The model. Cell i has a Notch level n and a Delta level d. It reads the mean Delta of its neighbours (six inside the sheet, two to five at the rim). Its Notch follows an increasing Hill curve of that mean and its Delta follows a decreasing Hill curve of its own Notch: dn/dt = c F(<d>) + (1 - c) n* - n and dd/dt = G(n) - d, with F(x) = x^m / (0.1^m + x^m) and G(x) = 1 / (1 + (x / 0.1)^m), both rates 1 and a Gaussian kick to n and d every step. That is the Collier, Monk, Maini and Lewis model with both thresholds at 0.1, and m is the Feedback knob. The uniform state (d* 0.07, n* 0.19 at m 4) turns unstable when the loop gain F'(d*) |G'(n*)| times 0.573 passes 1. The 0.573 is the most negative eigenvalue of the neighbour mean on this sheet, which comes from the cells at the rim; deep inside a sheet it is 1/3, and the gain has to pass 3. The gain is 1.8 at m 1.8, 3.0 at 2.2, 12 at 4 and 28 at 6, so from 1.8 the rim cells can split and from 2.2 the whole sheet can. What grows out of the noise is a lattice with a sender in 29 to 32 cells of a hundred, between the quarter of a 2 by 2 lattice and the third of the root-three one, which is what a hexagonal sheet allows. At m 4 a sender sits at d near 1 and n near 0.01 and a receiver the other way round.
// What the picture adds. The Collier model has no time and no front. Here c is a competence: 0 for a cell nothing has reached and 1 inside a band. At 0 Notch rests at its uniform value n* and Delta follows it to d*, so the cell is the featureless ground; as c rises the loop closes and the cells split. A band stands for the furrow of the eye disc: a strip between two ragged lines, tilted up to 43 degrees from the long axis, that runs across the panel from either end. A cell is competent while any band covers it, and c follows that with a lag of 1.5 s up and 1.9 s down. A cell that is let go forgets within a few seconds and the next band grows its lattice from fresh noise, so no arrangement comes back; where two bands overlap, the cell stays patterned until both have gone. The sheet has hard edges, and the cells at the rim have fewer neighbours, so they tend to send. The first update runs 34 s of the sheet before the first frame, with a band already crossing, so the knobs act from the start.
// What is drawn and not simulated. The hexagonal cells with their 1.5 LED dark walls, the bead shading (a core and a darker rim, with a white-hot spot on a sender) and the colours are drawn. A sender goes from amber to rose with a lag of 8 s, from rose to violet with a lag of 24 s after that, and back with a lag of 5 s when it is let go; a receiver that has had old senders around it for about 14 s goes lavender, which stands in for the second ring of a rosette. A sender spills warm light over the wall and into the face of the neighbour that touches it. The flicker of the ground is the Notch and Delta noise itself, drawn with a gain. Each cell also has a brightness of its own, plus or minus 30 percent, that wanders with a memory of 10 s, and four soft clouds on clocks of 23 to 73 s that do not divide each other light the sheet unevenly and tint it a little. Neither is in the model. They keep two frames 20 s apart from looking alike when the bands happen to stand in the same place.

const W = 64, H = 128;
const { floor, sqrt, exp, sin, cos, min, max, abs, pow, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = () => Math.random();
function gauss() { const u = rnd() + 1e-12, v = rnd(); return sqrt(-2 * Math.log(u)) * cos(TAU * v); }

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the sheet: 9 cells a row on the even rows, 10 (two of them half) on the odd rows, 20 rows ----
const NC = 9, NR = 20, PX = W / NC, PY = H / NR;
const CX = [], CY = [];
for (let r = 0; r < NR; r++) {
  const odd = r & 1, cnt = odd ? NC + 1 : NC;
  for (let c = 0; c < cnt; c++) { CX.push(odd ? PX * c : PX * (c + 0.5)); CY.push(PY * (r + 0.5)); }
}
const N = CX.length;
const NB = [];
for (let i = 0; i < N; i++) {
  const l = [];
  for (let j = 0; j < N; j++) {
    const dx = CX[i] - CX[j], dy = CY[i] - CY[j];
    if (i !== j && dx * dx + dy * dy < 81) l.push(j);
  }
  NB.push(l);
}

// ---- per pixel: its cell, the neighbour across the nearest wall, the distance to that wall, and fixed shading ----
const CI = new Uint8Array(W * H), CJ = new Uint8Array(W * H);
const ED = new Float32Array(W * H), PRS = new Float32Array(W * H), PRR = new Float32Array(W * H), HOT = new Float32Array(W * H), BM = new Float32Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const p = y * W + x, px = x + 0.5, py = y + 0.5;
    let b = 0, bd = 1e9;
    for (let i = 0; i < N; i++) {
      const dx = px - CX[i], dy = py - CY[i], d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; b = i; }
    }
    let e = 1e9, bj = b;
    for (let j = 0; j < N; j++) {
      if (j === b) continue;
      const dx = px - CX[j], dy = py - CY[j], d2 = dx * dx + dy * dy;
      if (d2 > 400) continue;
      const ex = CX[j] - CX[b], ey = CY[j] - CY[b];
      const w = (d2 - bd) / (2 * sqrt(ex * ex + ey * ey));
      if (w < e) { e = w; bj = j; }
    }
    // a pixel at the very edge of the panel has no wall on that side
    CI[p] = b; CJ[p] = bj; ED[p] = e;
    const r = sqrt(bd);
    PRS[p] = exp(-(r * r) / (2 * 2.5 * 2.5));
    PRR[p] = exp(-(r * r) / (2 * 3.6 * 3.6));
    HOT[p] = exp(-((px - CX[b] + 0.9) * (px - CX[b] + 0.9) + (py - CY[b] + 1.1) * (py - CY[b] + 1.1)) / (2 * 1.15 * 1.15));
    BM[p] = sm(0.3, 1.25, e);
  }
}

// ---- the model ----
const TH = 0.1;                 // half-way point of both Hill curves
const RATE = 1.6;               // model time units a second
const V0 = 3.2;                 // LED a second of a band at Front 2, and the width scale
const TAUUP = 1.5, TAUDN = 1.9; // competence lags, seconds
const TAUU = 10;               // how long a cell keeps its own brightness, seconds
const TAU2 = 24;               // a rose sender turns violet after this long, seconds
const TAUA = 8, TAUB = 5;       // sender turns rose, and turns back, seconds
const SUB = 1 / 60;
const PRE = 34;                 // seconds the first update runs before showing anything
const hillF = (x, m) => { const p = pow(x / TH, m); return p / (1 + p); };
const hillG = (x, m) => 1 / (1 + pow(x / TH, m));

function fixedPoint(S, m) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    if (hillG(hillF(mid, m), m) > mid) lo = mid; else hi = mid;
  }
  S.ds = 0.5 * (lo + hi); S.ns = hillF(S.ds, m); S.mFix = m;
}

export function setup(params) {
  params.s = {
    k: null, first: true, clk: 0, t: 0, next: 1e9,
    hz: [0, 1, 2, 3].map(() => [37 + 24 * rnd(), TAU * rnd(), 41 + 32 * rnd(), TAU * rnd(), 23 + 24 * rnd(), TAU * rnd()]), m: 4, sg: 0.02, ds: 0, ns: 0, mFix: -1,
    n: new Float32Array(N), d: new Float32Array(N), c: new Float32Array(N), h: new Float32Array(N), q: new Float32Array(N),
    md: new Float32Array(N), h2: new Float32Array(N), u: new Float32Array(N), sa: new Float32Array(N), ra: new Float32Array(N), tx: new Float32Array(N),
    fronts: [],
    Lr: new Float32Array(N), Lg: new Float32Array(N), Lb: new Float32Array(N),
    Dr: new Float32Array(N), Dg: new Float32Array(N), Db: new Float32Array(N),
    Gr: new Float32Array(N), Gg: new Float32Array(N), Gb: new Float32Array(N),
  };
}

// a band of competence: it enters at the edge of the panel, runs across it and leaves
function spawn(S, down) {
  const v0 = 1.6 * S.k[1];
  const sgn = down === undefined ? (rnd() < 0.5 ? 1 : -1) : down;
  const th = (rnd() - 0.5) * 1.5, nx = sin(th), ny = sgn * cos(th);
  let pmin = 1e9, pmax = -1e9;
  for (let cx = 0; cx <= W; cx += W) for (let cy = 0; cy <= H; cy += H) { const v = nx * cx + ny * cy; pmin = min(pmin, v); pmax = max(pmax, v); }
  const p1 = TAU * rnd(), p2 = TAU * rnd(), p3 = TAU * rnd(), p4 = TAU * rnd();
  const a = new Float32Array(N), b = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const pr = nx * CX[i] + ny * CY[i], sp = -ny * CX[i] + nx * CY[i];
    a[i] = pr + 2.6 * sin(0.16 * sp + p1) + 1.7 * sin(0.43 * sp + p2) + 1.4 * (rnd() - 0.5);
    b[i] = pr + 3.4 * sin(0.12 * sp + p3) + 2.0 * sin(0.37 * sp + p4) + 1.4 * (rnd() - 0.5);
  }
  const vr = 0.75 + 0.55 * rnd();
  S.fronts.push({ a, b, q: pmin - 9, vr, w: 46 * sqrt(v0 / V0) * (0.8 + 0.5 * rnd()), pmax });
}

function step(S, r) {
  const k = S.k, hs = r * RATE, m = S.m, ns = S.ns, ds = S.ds, sg = S.sg * sqrt(hs);
  const v0 = 1.6 * k[1];
  S.clk += r;
  if (S.clk >= S.next) { spawn(S); S.next = S.clk + (62 + 48 * rnd()) / v0; }
  const F = S.fronts;
  for (let j = F.length - 1; j >= 0; j--) {
    const f = F[j];
    f.q += v0 * f.vr * r;
    if (f.q - f.w > f.pmax + 9) F.splice(j, 1);
  }
  const au = 1 - exp(-r / TAUUP), ad = 1 - exp(-r / TAUDN);
  const { n, d, c, md } = S;
  for (let i = 0; i < N; i++) {
    let on = 0;
    for (let j = 0; j < F.length; j++) { const f = F[j]; if (f.q >= f.a[i] && f.q - f.w < f.b[i]) { on = 1; break; } }
    c[i] += (on - c[i]) * (on ? au : ad);
    const l = NB[i];
    let s = 0;
    for (let v = 0; v < l.length; v++) s += d[l[v]];
    md[i] = s / l.length;
  }
  for (let i = 0; i < N; i++) {
    const ci = c[i];
    let ni = n[i] + hs * (ci * hillF(md[i], m) + (1 - ci) * ns - n[i]) + sg * gauss();
    ni = ni < 0 ? 0 : ni > 1.3 ? 1.3 : ni;
    let di = d[i] + hs * (hillG(ni, m) - d[i]) + sg * gauss();
    di = di < 0 ? 0 : di > 1.3 ? 1.3 : di;
    n[i] = ni; d[i] = di;
  }
}

// what the cells are, and the slow variables that only the picture has
function slow(S, dt) {
  const { n, d, h, h2, q, u, sa, ra, tx } = S, ds = S.ds, ns = S.ns;
  const ku = exp(-dt / TAUU), su = sqrt(1 - ku * ku);
  const au = 1 - exp(-dt / TAUA), ad = 1 - exp(-dt / TAUB), aq = 1 - exp(-dt / 14), a2 = 1 - exp(-dt / TAU2);
  for (let i = 0; i < N; i++) {
    const s = sm(0.05, 0.5, (d[i] - ds) / (1 - ds));
    const re = (1 - s) * sm(0.05, 0.6, (n[i] - ns) / (1 - ns));
    sa[i] = s; ra[i] = re;
    u[i] = u[i] * ku + su * gauss();
    tx[i] = tanh(((d[i] - ds) - 0.3 * (n[i] - ns)) / 0.015);
    h[i] += (s - h[i]) * (s > h[i] ? au : ad);
    const t2 = s * h[i] > 0.9 ? 1 : 0;
    h2[i] += (t2 - h2[i]) * (t2 > h2[i] ? a2 : ad);
  }
  for (let i = 0; i < N; i++) {
    const l = NB[i];
    let s = 0;
    for (let v = 0; v < l.length; v++) s += h[l[v]];
    const rt = min(1, 2.4 * s / l.length) * (1 - sa[i]);
    q[i] += (rt - q[i]) * aq;
  }
}

function advance(S, dt) {
  let a = dt;
  while (a > 1e-9) { const r = a > SUB ? SUB : a; step(S, r); a -= r; }
  S.t += dt;
  slow(S, dt);
}

function knobs(S, kv, dt) {
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  } else {
    const al = 1 - exp(-dt / 0.2);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  const k = S.k;
  S.m = 4 + 2 * cl(k[2], -1, 1);
  S.sg = 0.02 * pow(3.2, cl(k[3], -1, 1) - 0.06);
  if (abs(S.m - S.mFix) > 0.002) fixedPoint(S, S.m);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  knobs(S, kv, d);
  if (S.first) {
    S.first = false;
    for (let i = 0; i < N; i++) { S.n[i] = S.ns * (1 + 0.08 * gauss()); S.d[i] = S.ds * (1 + 0.08 * gauss()); }
    spawn(S, 1);
    S.next = 22 + 10 * rnd();
    for (let t = 0; t < PRE * 30; t++) advance(S, 1 / 30);
  }
  advance(S, d);
}

// ---- drawing ----
const C = [0, 0, 0];
const PAL = new Float32Array(36);
function put(k, h, sat, v, br) { hsv(h, sat, v * br, C); PAL[k * 3] = C[0]; PAL[k * 3 + 1] = C[1]; PAL[k * 3 + 2] = C[2]; }

// a slow glow over the sheet: four soft clouds that drift on clocks that do not divide each other
function glow(S, i) {
  const t = S.t;
  let v = 0;
  for (let k = 0; k < 4; k++) {
    const P = S.hz[k];
    const dx = (CX[i] - 32 - 30 * sin(TAU * t / P[0] + P[1])) / 24, dy = (CY[i] - 64 - 70 * sin(TAU * t / P[2] + P[3])) / 44;
    v += (0.5 + 0.5 * sin(TAU * t / P[4] + P[5])) * exp(-(dx * dx + dy * dy));
  }
  return v > 1 ? 1 : v;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const hk = S.k[0];
  const { sa, ra, tx, h, h2, q, u, c, Lr, Lg, Lb, Dr, Dg, Db, Gr, Gg, Gb } = S;
  for (let i = 0; i < N; i++) {
    const g = glow(S, i), br = (0.78 + 0.5 * g) * cl(1 + 0.3 * u[i], 0.45, 1.55), dh = 0.045 * (g - 0.4);
    put(0, 0.67 + hk + dh, 0.7, 0.46, br); put(1, 0.7 + hk + dh, 0.8, 0.22, br);
    put(2, 0.5 + hk - dh, 0.72, 0.52, br); put(3, 0.58 + hk - dh, 0.85, 0.2, br); put(4, 0.76 + hk, 0.55, 0.62, br);
    put(5, 0.115 + hk + 0.5 * dh, 0.8, 1, br); put(6, 0.075 + hk + 0.5 * dh, 0.9, 0.55, br);
    put(7, 0.955 + hk, 0.6, 0.96, br); put(8, 0.97 + hk, 0.8, 0.52, br);
    put(9, 0.79 + hk, 0.55, 0.95, br); put(10, 0.8 + hk, 0.75, 0.5, br);
    const s = sa[i], re = ra[i], bg = (1 - s) * (1 - re);
    const t = 1 + 0.3 * tx[i];
    const hh = h[i], qq = q[i];
    // sender colour, amber to rose with age
    const h3 = h2[i];
    const sLr = lerp(lerp(PAL[15], PAL[21], hh), PAL[27], h3), sLg = lerp(lerp(PAL[16], PAL[22], hh), PAL[28], h3), sLb = lerp(lerp(PAL[17], PAL[23], hh), PAL[29], h3);
    const sDr = lerp(lerp(PAL[18], PAL[24], hh), PAL[30], h3), sDg = lerp(lerp(PAL[19], PAL[25], hh), PAL[31], h3), sDb = lerp(lerp(PAL[20], PAL[26], hh), PAL[32], h3);
    const rLr = lerp(PAL[6], PAL[12], qq), rLg = lerp(PAL[7], PAL[13], qq), rLb = lerp(PAL[8], PAL[14], qq);
    Lr[i] = bg * PAL[0] * t + re * rLr + s * sLr;
    Lg[i] = bg * PAL[1] * t + re * rLg + s * sLg;
    Lb[i] = bg * PAL[2] * t + re * rLb + s * sLb;
    Dr[i] = bg * PAL[3] * t + re * PAL[9] + s * sDr;
    Dg[i] = bg * PAL[4] * t + re * PAL[10] + s * sDg;
    Db[i] = bg * PAL[5] * t + re * PAL[11] + s * sDb;
    Gr[i] = s * sLr; Gg[i] = s * sLg; Gb[i] = s * sLb;
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, a = CI[p], b = CJ[p], e = ED[p];
      const sA = sa[a];
      const pr = lerp(PRR[p], PRS[p], sA), hot = HOT[p] * sA * 0.5;
      let R = Dr[a] + (Lr[a] - Dr[a]) * pr, G = Dg[a] + (Lg[a] - Dg[a]) * pr, B = Db[a] + (Lb[a] - Db[a]) * pr;
      R += (1 - R) * hot; G += (1 - G) * hot * 0.92; B += (1 - B) * hot * 0.7;
      // light from a sender on the other side of the wall
      const sp = exp(-e / 1.5) * 0.4 * (1 - sA);
      R += Gr[b] * sp; G += Gg[b] * sp; B += Gb[b] * sp;
      // the wall
      const bm = BM[p];
      if (bm < 1) {
        const wb = 1 - bm, k = 0.17;
        const wr = 0.012 + k * 0.5 * (Dr[a] + Dr[b]) + 0.3 * (Gr[a] + Gr[b]) * exp(-e / 0.9);
        const wg = 0.02 + k * 0.5 * (Dg[a] + Dg[b]) + 0.3 * (Gg[a] + Gg[b]) * exp(-e / 0.9);
        const wbl = 0.06 + k * 0.5 * (Db[a] + Db[b]) + 0.3 * (Gb[a] + Gb[b]) * exp(-e / 0.9);
        R = R * bm + wr * wb; G = G * bm + wg * wb; B = B * bm + wbl * wb;
      }
      const mx = max(R, G, B);
      if (mx > 0.88) { const g = (0.88 + 0.12 * (1 - exp(-(mx - 0.88) / 0.12))) / mx; R *= g; G *= g; B *= g; }
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
}
