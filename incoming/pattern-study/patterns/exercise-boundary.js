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
// Knob 1: Hue.
// Knob 2: Speed.
// Knob 3: Volatility.
// Knob 4: Rate.

const W = 64, H = 128, NC = 64;
// The lattice: 128 price nodes, one per LED row, 1.4 percent of price apart, and 64 time columns, one per LED column,
// covering 0.8 of a year. The strike sits on row 51 from the top, so 76 rows lie below it.
const DX = 0.014, TT = 0.8, N0 = 76, YK = H - 1 - N0, DTC = TT / (NC - 1);
const XTOP = (H - 1 - 3 - N0) * DX, XBOT = (3 - N0) * DX;
const { floor, ceil, round, min, max, abs, exp, log, sqrt, pow, sin, cos, random } = Math;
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
const COOL = [[0, 0.7, 0.9, 0.11], [0.3, 0.66, 0.88, 0.3], [0.62, 0.55, 0.8, 0.55], [0.85, 0.48, 0.62, 0.78], [1, 0.45, 0.28, 0.94]];
const EMBER = [[0, -0.015, 0.95, 0.34], [0.3, 0.012, 0.93, 0.5], [0.65, 0.036, 0.9, 0.62], [1, 0.062, 0.84, 0.74]];
function ramp(stops, hs, out) {
  const c = [0, 0, 0];
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1], f = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
    const h = a[1] + (b[1] - a[1]) * f + hs, hh = h - floor(h);
    // Orange, amber and lime read brown and olive when dim, so they get a little more light and less colour.
    const w = sm(0.025, 0.09, hh) * (1 - sm(0.17, 0.3, hh)), v = a[3] + (b[3] - a[3]) * f;
    hsv(h, a[2] + (b[2] - a[2]) * f - 0.1 * w, v + 0.14 * w * (1 - v), c);
    out[3 * i] = c[0];
    out[3 * i + 1] = c[1];
    out[3 * i + 2] = c[2];
  }
}

export function setup(params) {
  const pay = new Float64Array(H);
  for (let n = 0; n < H; n++) pay[n] = max(1 - exp((n - N0) * DX), 0);
  const kx = [(random() - 0.5) * 0.08];
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, tw: 0, o1: gauss(), o2: gauss(), w1: 0, w2: 0, sig: 0.28, rate: 0.06,
    pay, V: new Float64Array(H), Wv: new Float64Array(H), tv: new Float32Array(NC * H), yb: new Float32Array(NC).fill(YK),
    cool: new Float32Array(768), ember: new Float32Array(768), lutH: -9,
    u: 0, kx, state: 0, hold: 0, runs: [{ pts: [], end: -1, endU: 0 }], ev: [], last: 0,
    buf: new Float32Array(W * H * 3), tr: new Float32Array(W * H), xd: kx[0], yd: YK - kx[0] / DX, ud: 0, dotA: 1,
  };
  const S = params.s;
  S.o1 = gauss();
  S.w1 = S.o1;
  S.w2 = S.o2;
}

// Backward induction on the lattice. Each column is stepped back from the one to its right with an explicit
// finite-difference step of the Black-Scholes equation in log price, V = max(exercise now, discounted neighbours),
// with as many sub-steps per column as keep every weight positive at the current volatility.
function solve(S, sig, rate) {
  const pay = S.pay, tv = S.tv, yb = S.yb;
  const m = ceil(DTC * (sig * sig / (DX * DX) + rate)), ds = DTC / m;
  const q = (0.5 * sig * sig * ds) / (DX * DX), mu = ((rate - 0.5 * sig * sig) * ds) / (2 * DX);
  const a = q - mu, c = q + mu, b = 1 - 2 * q - rate * ds;
  let V = S.V, Wv = S.Wv;
  V.set(pay);
  tv.fill(0, (NC - 1) * H, NC * H);
  yb[NC - 1] = YK;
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
    for (let j = N0 - 1; j >= 1; j--)
      if (V[j] - pay[j] <= 1e-10) {
        jb = j;
        break;
      }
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

// The underlying's walk: one random step per column, the same step the lattice is built on.
function nextKnot(S, sig, rate) {
  let x = S.kx[S.kx.length - 1] + (rate - 0.5 * sig * sig) * DTC + sig * sqrt(DTC) * gauss();
  if (x > XTOP) x = 2 * XTOP - x;
  if (x < XBOT) x = 2 * XBOT - x;
  S.kx.push(cl(x, XBOT, XTOP));
}

function startContract(S) {
  S.u = 0;
  S.kx = [(random() - 0.5) * 0.08];
  S.state = 0;
  S.hold = 0;
  S.runs.push({ pts: [], end: -1, endU: 0 });
  S.ud = 0;
  S.xd = S.kx[0];
  S.yd = YK - S.xd / DX;
  S.ev.push({ k: 4, x: 0, y: S.yd, t: 0 });
}

function endRun(S) {
  const r = S.runs[S.runs.length - 1];
  r.end = S.t;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.t += d;
  const sp = cl(kn[1], 0.2, 3), vol = cl(kn[2], -1, 1), r0 = cl(kn[3], 0, 0.15);
  // Volatility and rate wander on their own slow random walks that are never reset, so the surface keeps morphing.
  const dw = d * (0.6 + 0.2 * sp);
  const e1 = exp(-dw / 26), e2 = exp(-dw / 40);
  S.o1 = S.o1 * e1 + sqrt(1 - e1 * e1) * gauss();
  S.o2 = S.o2 * e2 + sqrt(1 - e2 * e2) * gauss();
  const lp = 1 - exp(-dw / 2);
  S.w1 += (S.o1 - S.w1) * lp;
  S.w2 += (S.o2 - S.w2) * lp;
  const sig0 = 0.1 * exp(1.04 * (vol + 1));
  S.sig = cl(sig0 * exp(0.3 * S.w1), 0.06, 1.05);
  S.rate = cl(r0 + 0.02 * S.w2, 0.004, 0.2);
  solve(S, S.sig, S.rate);

  const run = S.runs[S.runs.length - 1];
  if (S.state === 0) {
    S.u = min(1, S.u + (d * sp) / 50);
    const uF = S.u * (NC - 1), s0 = floor(min(uF, NC - 2)), f = uF - s0;
    while (S.kx.length < s0 + 3) nextKnot(S, S.sig, S.rate);
    const p0 = S.kx[max(s0 - 1, 0)], p1 = S.kx[s0], p2 = S.kx[s0 + 1], p3 = S.kx[s0 + 2];
    const x = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
    S.xd = cl(x, XBOT, XTOP);
    S.yd = YK - S.xd / DX;
    S.ud = uF;
    if (!run.pts.length || uF - run.pts[run.pts.length - 1][2] >= 0.25) run.pts.push([uF, S.yd, uF]);
    const i0 = min(floor(uF), NC - 2), g = uF - i0;
    const ybd = S.yb[i0] * (1 - g) + S.yb[i0 + 1] * g;
    if (S.u > 0.004 && S.u < 1 && S.yd > ybd && ybd < H) {
      // The price has fallen through the boundary: the holder exercises.
      S.state = 1;
      S.hold = 0;
      S.ev.push({ k: 1, x: uF, y: S.yd, t: 0 });
      endRun(S);
    } else if (S.u >= 1) {
      S.state = 2;
      S.hold = 0;
      S.ev.push(S.xd < 0 ? { k: 2, x: NC - 1, y: S.yd, t: 0 } : { k: 3, x: NC - 1, y: S.yd, t: 0 });
      endRun(S);
    }
  } else {
    S.hold += d;
    if (S.hold > 1.7) startContract(S);
  }
  for (const e of S.ev) e.t += d;
  S.ev = S.ev.filter((e) => e.t < 1.6);
  S.runs = S.runs.filter((r) => r.end < 0 || S.t - r.end < 4);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const hs = S.k[0];
  if (S.lutH !== hs) {
    ramp(COOL, hs, S.cool);
    ramp(EMBER, hs, S.ember);
    S.lutH = hs;
  }
  const buf = S.buf, tv = S.tv, yb = S.yb, pay = S.pay, cool = S.cool, ember = S.ember;
  const REF = 0.15;
  const gold = [0, 0, 0], c3 = [0, 0, 0];
  hsv(0.11 + hs, 0.42, 1, gold);
  // The field: cool where holding beats exercising (time value), ember where exercising now is worth as much.
  for (let i = 0; i < NC; i++) {
    const ybi = yb[i], o = i * H;
    for (let y = 0; y < H; y++) {
      const n = H - 1 - y, p = (y * W + i) * 3;
      const m = cl(y - ybi + 0.5, 0, 1);
      let r = 0, g = 0, b = 0;
      if (m < 1) {
        const ci = min(255, floor(pow(tv[o + n] / REF, 0.6) * 255)) * 3;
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
  // The strike: a faint pale line across the whole width.
  for (let y = max(0, YK - 3); y <= min(H - 1, YK + 3); y++) {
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
  for (let x = 0; x < W; x++) {
    let lo = 1e9, hi = -1e9;
    for (let k = x - 2; k <= x + 2; k++) {
      const v = py(k);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const y0 = max(0, floor(lo - 5)), y1 = min(H - 1, ceil(hi + 5));
    for (let y = y0; y <= y1; y++) {
      let dm = 1e9;
      for (let k = x - 2; k <= x + 1; k++) {
        const ax = k, ay = py(k), bx = k + 1, by = py(k + 1);
        const vx = bx - ax, vy = by - ay, wx = x - ax, wy = y - ay;
        const tt = cl((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1);
        const dx = wx - tt * vx, dy = wy - tt * vy, dd = dx * dx + dy * dy;
        if (dd < dm) dm = dd;
      }
      const dist = sqrt(dm), core = 1 - sm(0.75, 1.7, dist), glow = 0.4 * exp(-dm / 9);
      const p = (y * W + x) * 3;
      buf[p] += gold[0] * glow * (1 - core);
      buf[p + 1] += gold[1] * glow * (1 - core);
      buf[p + 2] += gold[2] * glow * (1 - core);
      buf[p] += (min(1, gold[0] + 0.1) - buf[p]) * core;
      buf[p + 1] += (min(1, gold[1] + 0.1) - buf[p + 1]) * core;
      buf[p + 2] += (min(1, gold[2] + 0.12) - buf[p + 2]) * core;
    }
  }
  // Trails: the walks of the running contract and the ones that have just ended, cooling after an exercise.
  const tr = S.tr;
  tr.fill(0);
  const cyan = [0, 0, 0], blue = [0, 0, 0];
  hsv(0.5 + hs, 0.22, 1, cyan);
  hsv(0.68 + hs, 0.7, 0.7, blue);
  for (let ri = 0; ri < S.runs.length; ri++) {
    const R = S.runs[ri], live = R.end < 0, cooling = live ? 0 : 1 - exp(-(S.t - R.end) / 0.6), fade = live ? 1 : exp(-(S.t - R.end) / 1.3);
    const pts = R.pts.slice();
    if (live && S.state === 0) pts.push([S.ud, S.yd, S.ud]);
    const head = live ? S.ud : R.pts.length ? R.pts[R.pts.length - 1][0] : 0;
    for (let k = 1; k < pts.length; k++) {
      const A = pts[k - 1], B = pts[k];
      const al = 0.9 * fade * exp(-(head - (A[0] + B[0]) * 0.5) / 9) * (head - A[0] < 28 ? 1 : 0);
      if (al < 0.02) continue;
      const vx = B[0] - A[0], vy = B[1] - A[1], vv = vx * vx + vy * vy + 1e-9;
      const xa = floor(min(A[0], B[0]) - 2), xb = ceil(max(A[0], B[0]) + 2), ya = floor(min(A[1], B[1]) - 2), yb2 = ceil(max(A[1], B[1]) + 2);
      for (let y = max(0, ya); y <= min(H - 1, yb2); y++)
        for (let x = max(0, xa); x <= min(W - 1, xb); x++) {
          const wx = x - A[0], wy = y - A[1], tt = cl((wx * vx + wy * vy) / vv, 0, 1);
          const ex = wx - tt * vx, ey = wy - tt * vy, dist = sqrt(ex * ex + ey * ey);
          const cov = (1 - sm(0.7, 1.6, dist)) * al;
          const p = y * W + x;
          if (cov > tr[p]) {
            tr[p] = cov;
          }
        }
    }
    // Composite this run's trail.
    const cr = cyan[0] + (blue[0] - cyan[0]) * cooling, cg = cyan[1] + (blue[1] - cyan[1]) * cooling, cb = cyan[2] + (blue[2] - cyan[2]) * cooling;
    for (let p = 0; p < W * H; p++) {
      const a = tr[p];
      if (a > 0) {
        buf[3 * p] += (cr - buf[3 * p]) * a;
        buf[3 * p + 1] += (cg - buf[3 * p + 1]) * a;
        buf[3 * p + 2] += (cb - buf[3 * p + 2]) * a;
        tr[p] = 0;
      }
    }
  }
  // Events: the exercise burst, the payoff bar at expiry, the pale ring of an expiry out of the money, the birth ring of a contract.
  const white = [1, 0.97, 0.88];
  for (const e of S.ev) {
    const t = e.t;
    if (e.k === 2) {
      const a = 0.9 * exp(-t / 0.55), ya = YK, yb3 = e.y;
      for (let y = max(0, floor(min(ya, yb3))); y <= min(H - 1, ceil(max(ya, yb3))); y++)
        for (let x = 60; x < W; x++) {
          const p = (y * W + x) * 3, f = a * (0.35 + 0.65 * ((x - 59) / 4));
          buf[p] += (white[0] - buf[p]) * f;
          buf[p + 1] += (white[1] - buf[p + 1]) * f;
          buf[p + 2] += (white[2] * 0.8 - buf[p + 2]) * f;
        }
    }
    const rr = e.k === 1 ? 1.5 + 15 * (1 - exp(-t / 0.45)) : e.k === 2 ? 1.5 + 9 * (1 - exp(-t / 0.4)) : e.k === 3 ? 1.5 + 7 * (1 - exp(-t / 0.4)) : 1 + 6 * (1 - exp(-t / 0.3));
    const ra = e.k === 1 ? 0.9 * exp(-t / 0.6) : e.k === 2 ? 0.8 * exp(-t / 0.5) : e.k === 3 ? 0.5 * exp(-t / 0.5) : 0.6 * exp(-t / 0.4);
    const R = ceil(rr + 5);
    for (let y = max(0, floor(e.y - R)); y <= min(H - 1, ceil(e.y + R)); y++)
      for (let x = max(0, floor(e.x - R)); x <= min(W - 1, ceil(e.x + R)); x++) {
        const dd = sqrt((x - e.x) * (x - e.x) + (y - e.y) * (y - e.y)), p = (y * W + x) * 3;
        const ring = exp(-((dd - rr) * (dd - rr)) / 1.5) * ra;
        let a = ring;
        let cr = e.k === 3 || e.k === 4 ? cyan[0] : gold[0], cg = e.k === 3 || e.k === 4 ? cyan[1] : gold[1], cb = e.k === 3 || e.k === 4 ? cyan[2] : gold[2];
        if (e.k === 1) {
          const flash = exp(-t / 0.2) * exp(-(dd * dd) / 14);
          a = min(1, a + flash);
          const emb = 0.6 * exp(-t / 1.1) * exp(-(dd * dd) / 6);
          buf[p] += (1 - buf[p]) * emb * 0.9;
          buf[p + 1] += (0.5 - buf[p + 1]) * emb * 0.6;
          buf[p + 2] += (0.15 - buf[p + 2]) * emb * 0.5;
          cr = 1;
          cg = 0.93;
          cb = 0.75;
        }
        buf[p] += (min(1, cr + 0.1) - buf[p]) * a;
        buf[p + 1] += (min(1, cg + 0.1) - buf[p + 1]) * a;
        buf[p + 2] += (min(1, cb + 0.1) - buf[p + 2]) * a;
      }
  }
  // The underlying price: a white core in a warm halo.
  let da = 0;
  if (S.state === 0) da = 1;
  else if (S.state === 2) da = max(0, 1 - S.hold / 0.9);
  if (da > 0) {
    const cx = S.ud, cy = S.yd;
    for (let y = max(0, floor(cy - 7)); y <= min(H - 1, ceil(cy + 7)); y++)
      for (let x = max(0, floor(cx - 7)); x <= min(W - 1, ceil(cx + 7)); x++) {
        const dd2 = (x - cx) * (x - cx) + (y - cy) * (y - cy), dd = sqrt(dd2), p = (y * W + x) * 3;
        const halo = 0.5 * exp(-dd2 / 11) * da, core = (1 - sm(1.1, 2.4, dd)) * da;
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
