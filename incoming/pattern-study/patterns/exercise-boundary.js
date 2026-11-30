// ===== Patternflow pattern =====
// Title:   Exercise Boundary
// Family:  options
// Idea:    The value of an American put option is solved for real on a price lattice, column by column from expiry backwards, and drawn as a map of price against time to expiry, a cool time-value cloud above and an ember field where the holder should exercise below, with the early-exercise boundary as a white-gold curve between them and a glowing underlying price walking across it, cashing in when it falls through the curve.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: American option pricing on a binomial lattice (John Cox, Stephen Ross and Mark Rubinstein, 1979), free-boundary problem, pattern round 293
// Round:   293
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Volatility=-1..1, Rate=0..0.15
//
// Knob 1: Hue. Turns the whole palette round the wheel. At 0 the field runs indigo to teal over an ember-orange exercise region under a pale gold curve; at 0.25 the ember is green under a plum sky, at 0.5 teal under an olive one, at 0.75 violet under a green one. The palette also drifts on its own by about a tenth of the wheel, the cool and the ember halves on separate beats of 43 to 139 s.
// Knob 2: Speed. How fast contract time runs. A contract crosses the 64 columns in 50 / Speed seconds: 250 s at 0.2, 25 s at the opening 2, 17 s at 3. The market follows the same clock, so volatility and rate wander on beats of 11 to 26 s at 2, ten times slower at 0.2 and half as fast again at 3.
// Knob 3: Volatility. The annualised sigma, 0.1 at -1, 0.28 at 0 and 0.8 at 1, on top of a wander of x0.67 to x1.5. At -1 the ember is a wedge 5 LEDs deep at the left edge and the time-value cloud hugs the strike line; at 0 the curve sinks 21 LEDs; at 1 it leaves the bottom of the panel across the left half and the cloud fills most of the upper field. The vertical scale is fixed at 1.4 percent of price per LED, so only the surface changes, not the zoom.
// Knob 4: Rate. The interest rate, 0 to 0.15, opening at 0.06, with a wander of 0.025 either way. At 0 holding almost never loses to exercising and the curve sinks 42 LEDs at sigma 0.28; at 0.06 it sinks 21; at 0.15 it stays within 13 of the strike and the ember region widens up towards the strike line.

const W = 64, H = 128, NC = 64;
// The lattice: 128 price nodes, one per LED row, 1.4 percent of price apart, and 64 time columns, one per LED column,
// covering 0.8 of a year. The strike sits near row 51 from the top and wanders about 7 rows either way.
const DX = 0.014;
const { floor, ceil, round, min, max, abs, exp, log, sqrt, pow, sin, cos, atan2, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => sqrt(-2 * log(1 - random())) * cos(6.2832 * random());
function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}
// Colour stops [position, hue, saturation, value] interpolated into a 256-entry table.
const COOL = [[0, 0.7, 0.9, 0.19], [0.3, 0.66, 0.88, 0.32], [0.62, 0.55, 0.8, 0.48], [0.85, 0.48, 0.62, 0.65], [1, 0.45, 0.3, 0.82]];
const EMBER = [[0, -0.015, 0.95, 0.27], [0.3, 0.012, 0.93, 0.39], [0.65, 0.036, 0.9, 0.49], [1, 0.062, 0.84, 0.59]];
function ramp(stops, hs, gain, out) {
  const c = [0, 0, 0];
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1], f = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
    const h = a[1] + (b[1] - a[1]) * f + hs, hh = h - floor(h);
    // Orange, amber and lime read brown and olive when dim, so they get a little more light and less colour.
    const w = sm(0.025, 0.09, hh) * (1 - sm(0.17, 0.3, hh)), v = a[3] + (b[3] - a[3]) * f;
    hsv(h, a[2] + (b[2] - a[2]) * f - 0.1 * w, cl((v + 0.14 * w * (1 - v)) * gain, 0, 1), c);
    out[3 * i] = c[0];
    out[3 * i + 1] = c[1];
    out[3 * i + 2] = c[2];
  }
}

export function setup(params) {
  const kx = [cl(gauss() * 0.07, -0.14, 0.14)];
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, tw: 0, ph: Array.from({ length: 18 }, () => random() * 6.2832), dtc: 0.8 / (NC - 1), sig: 0.28, rate: 0.06, yk: 51, hd: 0, hc: 0, he: 0, gc: 1, ge: 1,
    pay: new Float64Array(H), V: new Float64Array(H), Wv: new Float64Array(H), tv: new Float32Array(NC * H), yb: new Float32Array(NC).fill(51),
    cool: new Float32Array(768), ember: new Float32Array(768),
    jb: new Int16Array(NC), flx: new Float32Array(NC), P1: new Float64Array(H), P2: new Float64Array(H), pl: new Float32Array(NC * H), ab: new Float32Array(NC), plA: 0,
    u: 0, kx, state: 0, hold: 0, runs: [{ pts: [], end: -1 }], ev: [],
    buf: new Float32Array(W * H * 3), tr: new Float32Array(W * H), xd: kx[0], ud: 0,
  };
}

// Backward induction on the lattice. Each column is stepped back from the one to its right with an explicit
// finite-difference step of the Black-Scholes equation in log price, V = max(exercise now, discounted neighbours),
// with as many sub-steps per column as keep every weight positive at the current volatility.
function solve(S, sig, rate) {
  const DTC = S.dtc, pay = S.pay, tv = S.tv, yb = S.yb, n0 = H - 1 - S.yk, jtop = floor(n0);
  for (let n = 0; n < H; n++) pay[n] = max(1 - exp((n - n0) * DX), 0);
  const m = ceil(DTC * (sig * sig / (DX * DX) + rate)), ds = DTC / m;
  const q = (0.5 * sig * sig * ds) / (DX * DX), mu = ((rate - 0.5 * sig * sig) * ds) / (2 * DX);
  const a = q - mu, c = q + mu, b = 1 - 2 * q - rate * ds;
  let V = S.V, Wv = S.Wv;
  V.set(pay);
  tv.fill(0, (NC - 1) * H, NC * H);
  yb[NC - 1] = S.yk;
  S.jb[NC - 1] = ceil(n0) - 1;
  for (let i = NC - 2; i >= 0; i--) {
    for (let s = 0; s < m; s++) {
      Wv[0] = pay[0];
      Wv[H - 1] = 0;
      for (let j = 1; j < H - 1; j++) {
        const v = a * V[j - 1] + b * V[j] + c * V[j + 1];
        Wv[j] = v > pay[j] ? v : pay[j];
      }
      const t = V;
      V = Wv;
      Wv = t;
    }
    const o = i * H;
    for (let j = 0; j < H; j++) {
      const d = V[j] - pay[j];
      tv[o + j] = d > 0 ? d : 0;
    }
    // The boundary: the highest node under the strike where holding is worth no more than exercising.
    let jb = -1;
    for (let j = jtop; j >= 1; j--)
      if (V[j] - pay[j] <= 1e-10) {
        jb = j;
        break;
      }
    S.jb[i] = max(jb, 1);
    if (jb < 2) yb[i] = H + 8;
    else {
      // Near the boundary the time value grows as the square of the distance from it, so its root is a straight line
      // and gives the crossing between nodes.
      const s1 = sqrt(max(V[jb + 1] - pay[jb + 1], 0)), s2 = sqrt(max(V[jb + 2] - pay[jb + 2], 0)), sl = s2 - s1;
      const off = sl > 1e-9 ? cl(s1 / sl, 0, 1) : 0;
      yb[i] = H - 1 - (jb + 1 - off);
    }
  }
  S.V = V;
  S.Wv = Wv;
}

// The same lattice run forwards from the price now: the share of walkers still holding at each node, with the ones that
// reach the boundary taken out and counted, which is what the exercise boundary does to a crowd of holders.
function plume(S, sig, rate) {
  const DTC = S.dtc, n0 = H - 1 - S.yk, pl = S.pl, ab = S.ab;
  const m = ceil(DTC * (sig * sig / (DX * DX) + rate)), ds = DTC / m;
  const q = (0.5 * sig * sig * ds) / (DX * DX), mu = ((rate - 0.5 * sig * sig) * ds) / (2 * DX);
  const a = q - mu, c = q + mu, e = 1 - a - c;
  let p = S.P1, pn = S.P2;
  p.fill(0);
  pl.fill(0);
  ab.fill(0);
  const nf = cl(n0 + S.xd / DX, 2, H - 3), j0 = floor(nf);
  p[j0] = 1 - (nf - j0);
  p[j0 + 1] = nf - j0;
  const i0 = floor(S.ud) + 1;
  for (let i = i0; i < NC; i++) {
    const steps = i === i0 ? max(1, round(m * (i0 - S.ud))) : m, jb = S.jb[i];
    for (let s = 0; s < steps; s++) {
      for (let j = 1; j < H - 1; j++) pn[j] = a * p[j + 1] + e * p[j] + c * p[j - 1];
      pn[0] = 0;
      pn[H - 1] = 0;
      for (let j = 1; j <= jb; j++) {
        ab[i] += pn[j];
        pn[j] = 0;
      }
      const t = p;
      p = pn;
      pn = t;
    }
    const sf = max(1.2, (sig * sqrt((i - S.ud) * DTC)) / DX), pk = 1 / (2.5066 * sf);
    for (let j = 1; j < H - 1; j++) pl[i * H + j] = min(1.2, (0.25 * p[j - 1] + 0.5 * p[j] + 0.25 * p[j + 1]) / pk);
  }
  S.P1 = p;
  S.P2 = pn;
}

// The underlying's walk: one random step per column, the same step the lattice is built on, reflected at the panel's top and bottom.
function nextKnot(S, sig, rate) {
  const DTC = S.dtc, xt = (S.yk - 3) * DX, xb = (S.yk - 124) * DX;
  let x = S.kx[S.kx.length - 1] + (rate - 0.5 * sig * sig) * DTC + sig * sqrt(DTC) * gauss();
  if (x > xt) x = 2 * xt - x;
  if (x < xb) x = 2 * xb - x;
  S.kx.push(cl(x, xb, xt));
}

function startContract(S) {
  S.u = 0;
  S.kx = [cl(gauss() * 0.07, -0.14, 0.14)];
  S.state = 0;
  S.hold = 0;
  S.runs.push({ pts: [], end: -1 });
  S.ud = 0;
  S.xd = S.kx[0];
  S.ev.push({ k: 4, c: 0, x: S.xd, t: 0, a: random() });
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.t += d;
  const sp = cl(kn[1], 0.2, 3), vol = cl(kn[2], -1, 1), r0 = cl(kn[3], 0, 0.15);
  // Volatility and rate wander on two beats each that never meet, on a clock that Speed pulls along (0.4 of its pace at
  // 0.2, 1.25 at 3). The strike's row and the palette wander on two slower beats of their own, in real time.
  S.tw += d * sp * 0.5;
  const T = S.tw * 6.2832, U = S.t * 6.2832, P = S.ph;
  const w1 = 0.6 * sin(T / 11.3 + P[0]) + 0.4 * sin(T / 19.1 + P[1]);
  const w2 = 0.6 * sin(T / 14.9 + P[2]) + 0.4 * sin(T / 25.7 + P[3]);
  const w3 = 0.6 * sin(U / 83.7 + P[4]) + 0.4 * sin(U / 139.3 + P[5]);
  S.hd = 0.045 * (0.6 * sin(U / 61.1 + P[6]) + 0.4 * sin(U / 127.9 + P[7]));
  S.hc = 0.03 * (0.6 * sin(U / 53.9 + P[10]) + 0.4 * sin(U / 97.3 + P[11]));
  S.he = 0.025 * (0.6 * sin(U / 43.1 + P[12]) + 0.4 * sin(U / 89.9 + P[13]));
  S.gc = 1 + 0.14 * (0.6 * sin(U / 37.7 + P[14]) + 0.4 * sin(U / 71.9 + P[15]));
  S.ge = 1 + 0.12 * (0.6 * sin(U / 31.3 + P[16]) + 0.4 * sin(U / 61.9 + P[17]));
  const sig0 = 0.1 * exp(1.04 * (vol + 1));
  S.sig = cl(sig0 * exp(0.4 * w1), 0.06, 1.05);
  S.rate = cl(r0 + 0.025 * w2, 0.004, 0.2);
  S.yk = 51 + 8 * w3;
  S.dtc = (0.8 * exp(0.25 * (0.6 * sin(U / 47.3 + P[8]) + 0.4 * sin(U / 79.1 + P[9])))) / (NC - 1);
  solve(S, S.sig, S.rate);

  const run = S.runs[S.runs.length - 1];
  if (S.state === 0) {
    S.u = min(1, S.u + (d * sp) / 50);
    const uF = S.u * (NC - 1), s0 = floor(min(uF, NC - 2)), f = uF - s0;
    while (S.kx.length < s0 + 3) nextKnot(S, S.sig, S.rate);
    const p0 = S.kx[max(s0 - 1, 0)], p1 = S.kx[s0], p2 = S.kx[s0 + 1], p3 = S.kx[s0 + 2];
    S.xd = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
    S.ud = uF;
    if (uF < NC - 1.5) plume(S, S.sig, S.rate);
    else S.pl.fill(0);
    if (!run.pts.length || uF - run.pts[run.pts.length - 1][0] >= 0.5) run.pts.push([uF, S.xd]);
    const i0 = min(floor(uF), NC - 2), g = uF - i0, yd = S.yk - S.xd / DX;
    const ybd = S.yb[i0] * (1 - g) + S.yb[i0 + 1] * g;
    if (S.u > 0.004 && S.u < 1 && yd > ybd && ybd < H) {
      // The price has fallen through the boundary: the holder exercises.
      S.state = 1;
      S.hold = 0;
      S.ev.push({ k: 1, c: uF, x: S.xd, t: 0, a: random() });
      run.end = S.t;
    } else if (S.u >= 1) {
      S.state = 2;
      S.hold = 0;
      S.ev.push({ k: S.xd < 0 ? 2 : 3, c: NC - 1, x: S.xd, t: 0, a: random() });
      run.end = S.t;
    }
  } else {
    S.hold += d;
    if (S.hold > 1.7) startContract(S);
  }
  S.plA = S.state === 0 ? min(1, S.plA + d * 4) : max(0, S.plA - d * 2);
  for (const e of S.ev) e.t += d;
  S.ev = S.ev.filter((e) => e.t < 1.6);
  S.runs = S.runs.filter((r) => r.end < 0 || S.t - r.end < 50);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const hs = S.k[0] + S.hd, YK = S.yk;
  ramp(COOL, hs + S.hc, S.gc, S.cool);
  ramp(EMBER, hs + S.he, S.ge, S.ember);
  const buf = S.buf, tv = S.tv, yb = S.yb, pay = S.pay, cool = S.cool, ember = S.ember;
  const REF = 0.12 * pow(S.sig / 0.28, 0.9);
  const gold = [0, 0, 0], cyan = [0, 0, 0], blue = [0, 0, 0], white = [1, 0.97, 0.88];
  hsv(0.11 + hs, 0.42, 1, gold);
  hsv(0.5 + hs, 0.22, 1, cyan);
  hsv(0.7 + hs, 0.5, 0.9, blue);
  const plc = [cool[615], cool[616], cool[617]];
  // The field: cool where holding beats exercising (time value), ember where exercising now is worth as much.
  for (let i = 0; i < NC; i++) {
    const ybi = yb[i], o = i * H;
    for (let y = 0; y < H; y++) {
      const n = H - 1 - y, p = (y * W + i) * 3;
      const m = cl(y - ybi + 0.5, 0, 1);
      let r = 0, g = 0, b = 0;
      if (m < 1) {
        const ci = min(255, floor(pow(tv[o + n] / REF, 0.65) * 255)) * 3;
        r = cool[ci];
        g = cool[ci + 1];
        b = cool[ci + 2];
      }
      if (m > 0) {
        const ei = min(255, floor(pay[n] * 1.5 * 255)) * 3;
        let er = ember[ei], eg = ember[ei + 1], eb = ember[ei + 2];
        const heat = 0.4 * exp(-(y - ybi) / 4.5);
        er += (gold[0] * 0.9 - er) * heat;
        eg += (gold[1] * 0.75 - eg) * heat;
        eb += (gold[2] * 0.5 - eb) * heat;
        r = r * (1 - m) + er * m;
        g = g * (1 - m) + eg * m;
        b = b * (1 - m) + eb * m;
      }
      buf[p] = r;
      buf[p + 1] = g;
      buf[p + 2] = b;
    }
  }
  // The crowd of holders still waiting, from the price now to expiry: a pale beam that the boundary eats.
  if (S.plA > 0) {
    const pl = S.pl;
    for (let i = max(0, floor(S.ud) + 1); i < NC; i++) {
      const al = 0.3 * sm(0, 5, i - S.ud) * S.plA, o = i * H;
      for (let y = 0; y < H; y++) {
        const g = pl[o + H - 1 - y];
        if (g < 0.02) continue;
        const a = al * g, p = (y * W + i) * 3;
        buf[p] += (plc[0] - buf[p]) * a;
        buf[p + 1] += (plc[1] - buf[p + 1]) * a;
        buf[p + 2] += (plc[2] - buf[p + 2]) * a;
      }
    }
  }
  // The strike: a faint pale line across the whole width.
  for (let y = max(0, floor(YK) - 3); y <= min(H - 1, floor(YK) + 4); y++) {
    const a = 0.13 * exp(-((y - YK) * (y - YK)) / 1.4);
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      buf[p] += (0.85 - buf[p]) * a;
      buf[p + 1] += (0.9 - buf[p + 1]) * a;
      buf[p + 2] += (1 - buf[p + 2]) * a;
    }
  }
  // The boundary: a polyline through (column, row) with a solid core 1.5 LEDs either side and a soft glow.
  const py = (k) => (k < 0 ? yb[0] : k > NC - 1 ? YK : min(yb[k], H + 8));
  // The share of holders the boundary takes in each column, smoothed over seven columns.
  const flx = S.flx;
  for (let x = 0; x < NC; x++) {
    let v = 0;
    for (let k = -3; k <= 3; k++) v += S.ab[cl(x + k, 0, NC - 1)] * (4 - abs(k));
    flx[x] = (1 - exp(-(v / 16) * 9)) * S.plA;
  }
  for (let x = 0; x < W; x++) {
    let lo = 1e9, hi = -1e9;
    for (let k = x - 2; k <= x + 2; k++) {
      const v = py(k);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const y0 = max(0, floor(lo - 7)), y1 = min(H - 1, ceil(hi + 7)), fl = flx[x];
    for (let y = y0; y <= y1; y++) {
      let dm = 1e9;
      for (let k = x - 2; k <= x + 1; k++) {
        const ax = k, ay = py(k), bx = k + 1, by = py(k + 1);
        const vx = bx - ax, vy = by - ay, wx = x - ax, wy = y - ay;
        const tt = cl((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1);
        const dx = wx - tt * vx, dy = wy - tt * vy, dd = dx * dx + dy * dy;
        if (dd < dm) dm = dd;
      }
      const dist = sqrt(dm), core = 1 - sm(0.75, 1.7, dist), glow = (0.4 + 0.9 * fl) * exp(-dm / (9 + 12 * fl));
      const p = (y * W + x) * 3;
      buf[p] += gold[0] * glow * (1 - core);
      buf[p + 1] += gold[1] * glow * (1 - core);
      buf[p + 2] += gold[2] * glow * (1 - core);
      buf[p] += (min(1, gold[0] + 0.1) - buf[p]) * core;
      buf[p + 1] += (min(1, gold[1] + 0.1) - buf[p + 1]) * core;
      buf[p + 2] += (min(1, gold[2] + 0.12) - buf[p + 2]) * core;
    }
  }
  // Trails: the walk of the running contract, long and pale, and the walks of the ones just ended, cooling to blue and fading.
  const tr = S.tr;
  for (let ri = 0; ri < S.runs.length; ri++) {
    const R = S.runs[ri], live = R.end < 0, age = live ? 0 : S.t - R.end;
    const cooling = 1 - exp(-age / 0.7), fade = live ? 1 : 0.8 * exp(-age / 15);
    const pts = R.pts;
    const n = pts.length + (live && S.state === 0 ? 1 : 0);
    const head = live ? S.ud : pts.length ? pts[pts.length - 1][0] : 0;
    tr.fill(0);
    for (let k = 1; k < n; k++) {
      const A = k - 1 < pts.length ? pts[k - 1] : [S.ud, S.xd], B = k < pts.length ? pts[k] : [S.ud, S.xd];
      const al = 0.85 * fade * exp(-(head - (A[0] + B[0]) * 0.5) / 20);
      if (al < 0.02) continue;
      const ay = YK - A[1] / DX, by = YK - B[1] / DX;
      const vx = B[0] - A[0], vy = by - ay, vv = vx * vx + vy * vy + 1e-9;
      const xa = floor(min(A[0], B[0]) - 7), xb = ceil(max(A[0], B[0]) + 7), ya = floor(min(ay, by) - 7), yb2 = ceil(max(ay, by) + 7);
      for (let y = max(0, ya); y <= min(H - 1, yb2); y++)
        for (let x = max(0, xa); x <= min(W - 1, xb); x++) {
          const wx = x - A[0], wy = y - ay, tt = cl((wx * vx + wy * vy) / vv, 0, 1);
          const ex = wx - tt * vx, ey = wy - tt * vy, dist = sqrt(ex * ex + ey * ey);
          const cov = max(1 - sm(0.7, 1.6, dist), 0.5 * exp(-(dist * dist) / 11)) * al, p = y * W + x;
          if (cov > tr[p]) tr[p] = cov;
        }
    }
    const cr = cyan[0] + (blue[0] - cyan[0]) * cooling, cg = cyan[1] + (blue[1] - cyan[1]) * cooling, cb = cyan[2] + (blue[2] - cyan[2]) * cooling;
    for (let p = 0; p < W * H; p++) {
      const a = tr[p];
      if (a > 0) {
        buf[3 * p] += (cr - buf[3 * p]) * a;
        buf[3 * p + 1] += (cg - buf[3 * p + 1]) * a;
        buf[3 * p + 2] += (cb - buf[3 * p + 2]) * a;
      }
    }
  }
  // Events: the exercise burst, the payoff bar at expiry, the pale ring of an expiry out of the money, the birth ring of a contract.
  for (const e of S.ev) {
    const t = e.t, ey = YK - e.x / DX, ex = e.c;
    if (e.k === 2) {
      const a = 0.9 * exp(-t / 0.55);
      for (let y = max(0, floor(min(YK, ey))); y <= min(H - 1, ceil(max(YK + 4, ey))); y++)
        for (let x = 60; x < W; x++) {
          const p = (y * W + x) * 3, f = a * (0.35 + 0.65 * ((x - 59) / 4));
          buf[p] += (white[0] - buf[p]) * f;
          buf[p + 1] += (white[1] - buf[p + 1]) * f;
          buf[p + 2] += (white[2] * 0.8 - buf[p + 2]) * f;
        }
    }
    const big = e.k <= 2, sc = e.k === 1 ? 1 : 0.6;
    const rr = big ? (1.5 + 16 * (1 - exp(-t / 0.4))) * sc : e.k === 3 ? 1.5 + 7 * (1 - exp(-t / 0.4)) : 1 + 6 * (1 - exp(-t / 0.3));
    const ra = big ? 1.0 * exp(-t / 0.6) : e.k === 3 ? 0.5 * exp(-t / 0.5) : 0.6 * exp(-t / 0.4);
    const sh = 2 + 26 * sc * (1 - exp(-t / 0.35)), st = max(0, sh - 9 * sc), sa = exp(-t / 0.5);
    const R = ceil(max(rr, sh) + 4), cold = e.k >= 3;
    for (let y = max(0, floor(ey - R)); y <= min(H - 1, ceil(ey + R)); y++)
      for (let x = max(0, floor(ex - R)); x <= min(W - 1, ceil(ex + R)); x++) {
        const dy = y - ey, dx = x - ex, dd2 = dx * dx + dy * dy, dd = sqrt(dd2), p = (y * W + x) * 3;
        const ring = exp(-((dd - rr) * (dd - rr)) / (big ? 1.8 : 1.5)) * ra;
        if (big) {
          // Ember afterglow, a gold ring that spreads, a white flash, and eight sparks that fly off as short streaks.
          const emb = 0.6 * exp(-t / 1.1) * exp(-dd2 / 7);
          buf[p] += (1 - buf[p]) * emb * 0.9;
          buf[p + 1] += (0.5 - buf[p + 1]) * emb * 0.6;
          buf[p + 2] += (0.15 - buf[p + 2]) * emb * 0.5;
          buf[p] += (1 - buf[p]) * ring;
          buf[p + 1] += (0.86 - buf[p + 1]) * ring;
          buf[p + 2] += (0.5 - buf[p + 2]) * ring;
          const step = 0.7854, an = (((atan2(dy, dx) + e.a * step) % step) + step) % step, dA = min(an, step - an);
          if (dd > st && dd < sh) {
            const sp2 = ((dd - st) / (sh - st)) * sa * (1 - sm(0.5, 1.2, dd * sin(dA)));
            buf[p] += (1 - buf[p]) * sp2;
            buf[p + 1] += (0.88 - buf[p + 1]) * sp2;
            buf[p + 2] += (0.5 - buf[p + 2]) * sp2;
          }
          const fl = min(1, 1.4 * exp(-t / 0.2) * exp(-dd2 / (40 * sc)));
          buf[p] += (1 - buf[p]) * fl;
          buf[p + 1] += (0.97 - buf[p + 1]) * fl;
          buf[p + 2] += (0.85 - buf[p + 2]) * fl;
        } else {
          buf[p] += (min(1, (cold ? cyan[0] : gold[0]) + 0.1) - buf[p]) * ring;
          buf[p + 1] += (min(1, (cold ? cyan[1] : gold[1]) + 0.1) - buf[p + 1]) * ring;
          buf[p + 2] += (min(1, (cold ? cyan[2] : gold[2]) + 0.1) - buf[p + 2]) * ring;
        }
      }
  }
  // The underlying price: a white core in a warm halo.
  const da = S.state === 0 ? 1 : S.state === 2 ? max(0, 1 - S.hold / 0.9) : 0;
  if (da > 0) {
    const cx = S.ud, cy = YK - S.xd / DX;
    for (let y = max(0, floor(cy - 8)); y <= min(H - 1, ceil(cy + 8)); y++)
      for (let x = max(0, floor(cx - 8)); x <= min(W - 1, ceil(cx + 8)); x++) {
        const dd2 = (x - cx) * (x - cx) + (y - cy) * (y - cy), dd = sqrt(dd2), p = (y * W + x) * 3;
        const halo = 0.55 * exp(-dd2 / 15) * da, core = (1 - sm(1.3, 2.7, dd)) * da;
        buf[p] += (gold[0] - buf[p]) * halo;
        buf[p + 1] += (gold[1] - buf[p + 1]) * halo;
        buf[p + 2] += (gold[2] - buf[p + 2]) * halo;
        buf[p] += (white[0] - buf[p]) * core;
        buf[p + 1] += (white[1] - buf[p + 1]) * core;
        buf[p + 2] += (white[2] - buf[p + 2]) * core;
      }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, round(cl(buf[p], 0, 1) * 255), round(cl(buf[p + 1], 0, 1) * 255), round(cl(buf[p + 2], 0, 1) * 255));
    }
}
