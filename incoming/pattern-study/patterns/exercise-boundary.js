// ===== Patternflow pattern =====
// Title:   Exercise Boundary
// Family:  options
// Idea:    An American put option is solved for real on a price lattice and drawn as a map of price against time to expiry, a cool time-value cloud above, an ember field below where the holder should exercise, the early-exercise boundary between them as a white-gold curve, and glowing prices walking across it that cash in when they fall through.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: American option pricing on a binomial lattice (John Cox, Stephen Ross and Mark Rubinstein, 1979), free-boundary problem, pattern round 293
// Round:   293
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Volatility=-1..1, Rate=0..0.15
//
// Knob 1: Hue. Where the palette starts on the wheel. At 0 the field runs indigo to teal over an ember-orange exercise region under a pale gold curve. The palette then turns by itself, once round the wheel in ten minutes, and the sky and coals lean 0.04 either way on beats of 43 to 139 s. Yellow and lime are paled to butter and sage so nothing reads as mustard; saturation eases by a third halfway round, so 0.25 is plum over sage-green.
// Knob 2: Speed. How fast contract time runs. A contract crosses the 64 columns in 50 / Speed seconds: 250 s at 0.2, 25 s at the opening 2, 17 s at 3, each at its own pace of 0.67 to 1.5 times that; three run at once, a third apart. Volatility and rate follow the same clock, wandering on beats of 11 to 26 s at 2 and ten times slower at 0.2.
// Knob 3: Volatility. The annualised sigma: 0.1 at -1, 0.28 at 0, 0.8 at 1, times a wander of x0.5 to x2 (never above 1). Mid-wander, -1 leaves a wedge of ember 5 LEDs deep at the left edge with the cloud hugging the strike; 0 sinks the curve 21 LEDs; 1 sends it off the bottom across the left half under a cloud that fills the upper field. The scale is fixed at 1.4 percent of price per LED, so only the surface changes.
// Knob 4: Rate. The interest rate, 0 to 0.15, opening at 0.06, wandering 0.04 either way. At 0 early exercise nearly vanishes and the curve sinks 42 LEDs at sigma 0.28; at 0.06 it sinks 21; at 0.15 it stays within 13 of the strike and the ember widens towards the strike line. The strike row (10 either way) and the horizon (x0.6 to x1.6 of 0.8 year) wander too.

const W = 64, H = 128, NC = 64;
// The lattice: 128 price nodes, one per LED row, 1.4 percent of price apart, by 64 time columns, one per LED column,
// over 0.8 of a year. The strike sits near row 51.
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
  for (let k = 0; k < 3; k++) out[k] = rgb[k];
}
// Colour stops [position, hue, saturation, value] interpolated into a 256-entry table.
const COOL = [[0, 0.7, 0.9, 0.19], [0.3, 0.66, 0.88, 0.32], [0.62, 0.55, 0.8, 0.48], [0.85, 0.48, 0.62, 0.65], [1, 0.45, 0.3, 0.82]];
const EMBER = [[0, -0.025, 0.95, 0.26], [0.3, 0.01, 0.93, 0.39], [0.65, 0.04, 0.88, 0.5], [1, 0.066, 0.82, 0.6]];
function ramp(stops, hs, gain, soft, lift, out) {
  const c = [0, 0, 0];
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1], f = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
    const h = a[1] + (b[1] - a[1]) * f + hs, hh = h - floor(h);
    // Yellow and lime read mustard and olive when dim, so in that arc the colour goes paler and lighter.
    const w = sm(0.14, 0.19, hh) * (1 - sm(0.24, 0.32, hh)), v = a[3] + (b[3] - a[3]) * f;
    hsv(h, (a[2] + (b[2] - a[2]) * f) * (1 - 0.34 * soft - 0.42 * w), cl((v + lift * w * (1 - v)) * gain * (1 + 0.06 * soft), 0, 1), c);
    for (let k = 0; k < 3; k++) out[3 * i + k] = c[k];
  }
}

// The normal distribution function, for the same put without early exercise.
function ncdf(z) {
  const t = 1 / (1 + 0.2316419 * abs(z)), d = 0.3989423 * exp(-0.5 * z * z);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

export function setup(params) {
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, tw: 0, ph: Array.from({ length: 24 }, () => random() * 6.2832), dtc: 0.8 / (NC - 1), sig: 0.28, rate: 0.06, yk: 51, hr: 0, hd: 0, hc: 0, he: 0, gc: 1, ge: 1, gr: 1, gm: 1, fr: 0,
    pay: new Float64Array(H), V: new Float64Array(H), Wv: new Float64Array(H), tv: new Float32Array(NC * H), yb: new Float32Array(NC).fill(51),
    cool: new Float32Array(768), ember: new Float32Array(768),
    jb: new Int16Array(NC), flx: new Float32Array(NC), pls: [0, 1, 2].map(() => ({ P1: new Float64Array(H), P2: new Float64Array(H), pl: new Float32Array(NC * H), ab: new Float32Array(NC), a: 0 })),
    runs: [], ev: [], ws: [], bl: Array.from({ length: 22 }, () => ({ p: Array.from({ length: 6 }, () => random() * 6.2832), ag: (random() < 0.5 ? -1 : 1) * (0.5 + 0.35 * random()), r: 14 + 12 * random() })),
    gx: new Float32Array(64), gy: new Float32Array(128), mg: new Float32Array(W * H),
    buf: new Float32Array(W * H * 3), tr: new Float32Array(W * H),
  };
  for (let k = 0; k < 3; k++) params.s.ws.push({ u: 0, kx: [0], state: 3, hold: 0, xd: 0, ud: 0, run: null });
}

// Backward induction: each column is stepped back from the one to its right with an explicit finite-difference step of
// Black-Scholes in log price, V = max(exercise now, discounted neighbours), in as many sub-steps as keep the weights positive.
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
      // The time value grows as the square of the distance from the boundary, so its root is a line that gives the crossing.
      const s1 = sqrt(max(V[jb + 1] - pay[jb + 1], 0)), s2 = sqrt(max(V[jb + 2] - pay[jb + 2], 0)), sl = s2 - s1;
      const off = sl > 1e-9 ? cl(s1 / sl, 0, 1) : 0;
      yb[i] = H - 1 - (jb + 1 - off);
    }
  }
  S.V = V;
  S.Wv = Wv;
}

// The same lattice run forwards from the price now: the share of walkers still holding at each node, with the ones that
// reach the boundary taken out and counted.
function plume(S, L, Q, sig, rate) {
  const DTC = S.dtc, n0 = H - 1 - S.yk, pl = Q.pl, ab = Q.ab;
  const m = ceil(DTC * (sig * sig / (DX * DX) + rate)), ds = DTC / m;
  const q = (0.5 * sig * sig * ds) / (DX * DX), mu = ((rate - 0.5 * sig * sig) * ds) / (2 * DX);
  const a = q - mu, c = q + mu, e = 1 - a - c;
  let p = Q.P1, pn = Q.P2;
  p.fill(0);
  pl.fill(0);
  ab.fill(0);
  const nf = cl(n0 + L.xd / DX, 2, H - 3), j0 = floor(nf);
  p[j0] = 1 - (nf - j0);
  p[j0 + 1] = nf - j0;
  const i0 = floor(L.ud) + 1;
  for (let i = i0; i < NC; i++) {
    const steps = i === i0 ? max(1, round(m * (i0 - L.ud))) : m, jb = S.jb[i];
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
    const sf = max(1.2, (sig * sqrt((i - L.ud) * DTC)) / DX), pk = 1 / (2.5066 * sf);
    for (let j = 1; j < H - 1; j++) pl[i * H + j] = min(1.2, (0.25 * p[j - 1] + 0.5 * p[j] + 0.25 * p[j + 1]) / pk);
  }
  Q.P1 = p;
  Q.P2 = pn;
}

// An underlying's walk: one random step per column, as in the lattice, reflected at the panel's top and bottom.
function nextKnot(S, w, sig, rate) {
  const DTC = S.dtc, xt = (S.yk - 3) * DX, xb = (S.yk - 124) * DX;
  let x = w.kx[w.kx.length - 1] + (rate - 0.5 * sig * sig) * DTC + sig * sqrt(DTC) * gauss();
  if (x > xt) x = 2 * xt - x;
  if (x < xb) x = 2 * xb - x;
  w.kx.push(cl(x, xb, xt));
}

// A contract starts at the left edge with the price near the strike.
function startContract(S, w) {
  w.u = 0;
  w.rt = exp(0.4 * cl(gauss(), -1.5, 1.5));
  w.kx = [cl(gauss() * 0.07, -0.14, 0.14)];
  w.state = 0;
  w.hold = 0;
  w.hl = 1.2 + 1.4 * random();
  w.run = { pts: [], end: -1, w };
  S.runs.push(w.run);
  w.ud = 0;
  w.xd = w.kx[0];
  S.ev.push({ k: 4, c: 0, x: w.xd, t: 0, a: random() });
}

// One step of a contract: the price walks on until it falls through the boundary or reaches expiry.
function stepWalker(S, w, d, sp) {
  if (w.state === 3) {
    w.hold += d;
    if (w.hold >= 0) startContract(S, w);
    return;
  }
  if (w.state !== 0) {
    w.hold += d;
    if (w.hold > w.hl) startContract(S, w);
    return;
  }
  w.u = min(1, w.u + (d * sp * w.rt) / 50);
  const uF = w.u * (NC - 1), s0 = floor(min(uF, NC - 2)), f = uF - s0, run = w.run;
  while (w.kx.length < s0 + 3) nextKnot(S, w, S.sig, S.rate);
  const p0 = w.kx[max(s0 - 1, 0)], p1 = w.kx[s0], p2 = w.kx[s0 + 1], p3 = w.kx[s0 + 2];
  w.xd = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
  w.ud = uF;
  if (!run.pts.length || uF - run.pts[run.pts.length - 1][0] >= 0.5) run.pts.push([uF, w.xd]);
  const i0 = min(floor(uF), NC - 2), g = uF - i0, yd = S.yk - w.xd / DX;
  const ybd = S.yb[i0] * (1 - g) + S.yb[i0 + 1] * g;
  if (w.u > 0.004 && w.u < 1 && yd > ybd && ybd < H) {
    // The price has fallen through the boundary: the holder exercises.
    w.state = 1;
    w.hold = 0;
    S.ev.push({ k: 1, c: uF, x: w.xd, t: 0, a: random() });
    run.end = S.t;
  } else if (w.u >= 1) {
    w.state = 2;
    w.hold = 0;
    S.ev.push({ k: w.xd < 0 ? 2 : 3, c: NC - 1, x: w.xd, t: 0, a: random() });
    run.end = S.t;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.t += d;
  const sp = cl(kn[1], 0.2, 3), vol = cl(kn[2], -1, 1), r0 = cl(kn[3], 0, 0.15);
  // Everything wanders on two beats of its own that never meet: volatility and rate on the clock Speed pulls along, the
  // strike's row, horizon, palette and glows in real time.
  S.tw += d * sp * 0.5;
  const T = S.tw * 6.2832, U = S.t * 6.2832, P = S.ph;
  const bt = (X, a, b, i) => 0.6 * sin(X / a + P[i]) + 0.4 * sin(X / b + P[i + 1]);
  const sig0 = 0.1 * exp(1.04 * (vol + 1));
  S.sig = cl(sig0 * exp(0.69 * bt(T, 11.3, 19.1, 0)), 0.06, 1);
  S.rate = cl(r0 + 0.04 * bt(T, 14.9, 25.7, 2), 0.004, 0.2);
  S.yk = 51 + 10 * bt(U, 83.7, 139.3, 4);
  S.dtc = (0.8 * exp(0.49 * bt(U, 47.3, 79.1, 6))) / (NC - 1);
  // The palette turns once round the wheel in ten minutes; the two halves lean on their own.
  S.hr = S.t / 600;
  S.hd = 0.05 * bt(U, 61.1, 127.9, 8);
  S.hc = 0.04 * bt(U, 53.9, 97.3, 10);
  S.he = 0.04 * bt(U, 43.1, 89.9, 12);
  S.gc = 1 + 0.22 * bt(U, 37.7, 71.9, 14);
  S.ge = 1 + 0.18 * bt(U, 31.3, 61.9, 16);
  S.gr = exp(0.3 * bt(U, 23.3, 57.1, 18));
  S.gm = exp(0.35 * bt(U, 29.9, 67.7, 20));
  solve(S, S.sig, S.rate);

  if (S.fr === 0) {
    // Three contracts run at once, a third of a contract apart.
    S.ws.forEach((w, k) => {
      startContract(S, w);
      w.run.pts = [];
      const uEnd = k / 3.1, uF = uEnd * (NC - 1);
      for (let u = 0; u <= uF + 1e-6; u += 0.5) {
        const s0 = floor(min(u, NC - 2)), f = u - s0;
        while (w.kx.length < s0 + 3) nextKnot(S, w, S.sig, S.rate);
        const p0 = w.kx[max(s0 - 1, 0)], p1 = w.kx[s0], p2 = w.kx[s0 + 1], p3 = w.kx[s0 + 2];
        w.xd = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
        w.run.pts.push([u, w.xd]);
        w.ud = u;
      }
      w.u = uEnd;
    });
    S.ev = [];
  }
  for (const w of S.ws) stepWalker(S, w, d, sp);
  S.fr++;
  S.ws.forEach((w, k) => {
    const Q = S.pls[k];
    if (w.state === 0) {
      if (w.ud >= NC - 1.5) Q.pl.fill(0);
      else if ((S.fr + k) % 3 === 0) plume(S, w, Q, S.sig, S.rate);
    }
    Q.a = w.state === 0 ? min(1, Q.a + d * 4) : max(0, Q.a - d * 2);
  });
  for (const e of S.ev) e.t += d;
  S.ev = S.ev.filter((e) => e.t < 1.6);
  S.runs = S.runs.filter((r) => r.end < 0 || S.t - r.end < 30);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const hs = S.k[0] + S.hr + S.hd, YK = S.yk, fh = hs - floor(hs), soft = sin(3.1416 * fh) * sin(3.1416 * fh);
  ramp(COOL, hs + S.hc, S.gc * 0.82, soft, 0.1, S.cool);
  ramp(EMBER, hs + S.he, S.ge * 0.77, soft, 0.24, S.ember);
  const buf = S.buf, tv = S.tv, yb = S.yb, pay = S.pay, cool = S.cool, ember = S.ember;
  const REF = 0.12 * pow(S.sig / 0.28, 0.9) * S.gr;
  const sg = S.sig, rt = S.rate, dtc = S.dtc, n0 = H - 1 - YK, pnn = 1 / (0.03 + 1 - exp(-rt * dtc * (NC - 1)));
  const gold = [0, 0, 0], cyan = [0, 0, 0], blue = [0, 0, 0], white = [1, 0.97, 0.88];
  hsv(0.11 + hs, 0.42, 1, gold);
  hsv(0.5 + hs, 0.22, 1, cyan);
  hsv(0.7 + hs, 0.5, 0.9, blue);
  const plc = [cool[615], cool[616], cool[617]];
  // Twenty-two soft patches drift over the field and push the colour along its own ramp: glows in the sky, hot and cool coals.
  const mg = S.mg, gx = S.gx, gy = S.gy, UU = S.t * 6.2832;
  mg.fill(0);
  S.bl.forEach((b, k) => {
    const cx = 32 + 38 * sin(UU / (21 + 5 * k) + b.p[0]), cy = 64 + 60 * sin(UU / (27 + 6 * k) + b.p[1]);
    const rr = b.r * (1 + 0.3 * sin(UU / (23 + 5 * k) + b.p[2])), ag = b.ag * sin(UU / (16 + 4.3 * k) + b.p[3]);
    for (let x = 0; x < W; x++) gx[x] = exp(-((x - cx) * (x - cx)) / (2 * rr * rr));
    for (let y = 0; y < H; y++) gy[y] = exp(-((y - cy) * (y - cy)) / (2 * rr * rr));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const g = gx[x] * gy[y];
        mg[y * W + x] += ag * g;
      }
  });
  // The field: cool where holding beats exercising (time value), ember where exercising now is as good.
  for (let i = 0; i < NC; i++) {
    const ybi = yb[i], o = i * H;
    for (let y = 0; y < H; y++) {
      const n = H - 1 - y, p = (y * W + i) * 3;
      const m = cl(y - ybi + 0.5, 0, 1), mq = 0.5 * Math.tanh(mg[y * W + i] / 0.5);
      let r = 0, g = 0, b = 0;
      if (m < 1) {
        const ci = floor(cl(pow(tv[o + n] / REF, 0.65) + 0.95 * mq, 0, 1) * 255) * 3;
        r = cool[ci];
        g = cool[ci + 1];
        b = cool[ci + 2];
      }
      if (m > 0) {
        // Ember by intrinsic depth plus the early-exercise premium (the put's value over the same put held to expiry).
        const tau = (NC - 1 - i) * dtc, x = (n - n0) * DX, st = sg * sqrt(tau) + 1e-9, d1 = (x + (rt + 0.5 * sg * sg) * tau) / st;
        const pe = exp(-rt * tau) * ncdf(st - d1) - exp(x) * ncdf(-d1), prem = max(0, pay[n] - pe);
        const ei = floor(cl(pow(cl(0.52 * (1 - exp(-pay[n] * 3)) / 0.87 + 0.48 * (1 - exp(-prem * pnn * 2)) + 1.75 * (0.3 * mq + 0.35 * (mq + sqrt(mq * mq + 0.01))) - 0.14, 0, 1), S.gm), 0, 1) * 255) * 3;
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
  // The holders still waiting, from each price to expiry: a pale beam the boundary eats.
  S.pls.forEach((Q, k) => {
    if (Q.a <= 0) return;
    const pl = Q.pl, lu = S.ws[k].ud, al0 = (k === 0 ? 0.3 : 0.17) * Q.a;
    for (let i = max(0, floor(lu) + 1); i < NC; i++) {
      const al = al0 * sm(0, 5, i - lu), o = i * H;
      for (let y = 0; y < H; y++) {
        const g = pl[o + H - 1 - y];
        if (g < 0.02) continue;
        const a = al * g, p = (y * W + i) * 3;
        buf[p] += (plc[0] - buf[p]) * a;
        buf[p + 1] += (plc[1] - buf[p + 1]) * a;
        buf[p + 2] += (plc[2] - buf[p + 2]) * a;
      }
    }
  });
  const py = (k) => (k < 0 ? yb[0] : k > NC - 1 ? YK : min(yb[k], H + 8));
  // The share of holders the boundary takes in each column, smoothed over seven columns.
  const flx = S.flx;
  for (let x = 0; x < NC; x++) {
    let v = 0;
    for (let k = -3; k <= 3; k++) {
      const xx = cl(x + k, 0, NC - 1);
      v += (S.pls[0].ab[xx] * S.pls[0].a + 0.6 * (S.pls[1].ab[xx] * S.pls[1].a + S.pls[2].ab[xx] * S.pls[2].a)) * (4 - abs(k));
    }
    flx[x] = 1 - exp(-(v / 16) * 9);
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
  // Trails: each walk, long and pale, cooling to blue and fading once its contract has ended.
  const tr = S.tr;
  for (let ri = 0; ri < S.runs.length; ri++) {
    const R = S.runs[ri], live = R.end < 0, age = live ? 0 : S.t - R.end;
    const cooling = 1 - exp(-age / 0.7), fade = live ? 1 : 0.8 * exp(-age / 9);
    const pts = R.pts;
    const wk = R.w, hd = live && wk.state === 0 ? [wk.ud, wk.xd] : null, n = pts.length + (hd ? 1 : 0);
    const head = hd ? wk.ud : pts.length ? pts[pts.length - 1][0] : 0;
    tr.fill(0);
    for (let k = 1; k < n; k++) {
      const A = k - 1 < pts.length ? pts[k - 1] : hd, B = k < pts.length ? pts[k] : hd;
      const al = (wk === S.ws[0] ? 0.85 : 0.5) * fade * exp(-(head - (A[0] + B[0]) * 0.5) / 20);
      if (al < 0.02) continue;
      const ay = YK - A[1] / DX, by = YK - B[1] / DX;
      const vx = B[0] - A[0], vy = by - ay, vv = vx * vx + vy * vy + 1e-9;
      const xa = floor(min(A[0], B[0]) - 7), xb = ceil(max(A[0], B[0]) + 7), ya = floor(min(ay, by) - 7), yb2 = ceil(max(ay, by) + 7);
      for (let y = max(0, ya); y <= min(H - 1, yb2); y++)
        for (let x = max(0, xa); x <= min(W - 1, xb); x++) {
          const wx = x - A[0], wy = y - ay, tt = cl((wx * vx + wy * vy) / vv, 0, 1);
          const ex = wx - tt * vx, ey = wy - tt * vy, dist = sqrt(ex * ex + ey * ey);
          const cov = (wk === S.ws[0] ? max(1 - sm(0.7, 1.6, dist), 0.5 * exp(-(dist * dist) / 11)) : 1 - sm(0.7, 1.6, dist)) * al, p = y * W + x;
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
  // Events: the exercise burst, the payoff bar, the ring of an expiry out of the money, the birth ring.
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
          // Ember afterglow, a spreading gold ring, a white flash and eight sparks.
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
  // The underlying prices: a white core in a warm halo, the lead contract brightest.
  for (let k = S.ws.length - 1; k >= 0; k--) {
    const w = S.ws[k], da = (w.state === 0 ? 1 : w.state === 2 ? max(0, 1 - w.hold / 0.9) : 0) * (k === 0 ? 1 : 0.72);
    if (da <= 0) continue;
    const cx = w.ud, cy = YK - w.xd / DX;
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
