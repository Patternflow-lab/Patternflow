// ===== Patternflow pattern =====
// Title:   Ice Line
// Family:  icealbedo
// Idea:    A planet drawn as a strip from pole to pole, with drifting weather and ragged floes, where the ice cap creeps toward the equator, runs away to a snowball and thaws in a rush, while a hysteresis curve beside it carries a glowing dot that rides one branch and jumps across the fold.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the one-dimensional energy balance models of Mikhail Budyko and William Sellers (both 1969, years from memory) with the constants of Gerald North (1975 and 1981, from memory), the snowball Earth thaw by volcanic CO2 (Joseph Kirschvink 1992 and Paul Hoffman 1998, from memory), pattern round 294
// Round:   294
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.8..3, Sun=-0.08..0.08, Transport=0..1
//
// Knob 1: Hue. An offset round the colour wheel, so 0 is never red. At 0 the ice is blue-grey, the cold sea navy, then teal, green, gold and amber as it warms, and the curve is amber over ice blue; at 0.25 the ice is mauve and the curve green, at 0.5 tan and blue, at 0.75 green and magenta. A slow wander of up to 0.1 rides on top, on periods of 54, 97 and 173 s, so one snowball is not quite the colour of the next.
// Knob 2: Speed. The clock of the whole story, the knob over 2 (the Lab opens at 2); one panel second is 4 years of model time. At 2 a cap creeps from 75 to 40 degrees in 14 s (median, 8 to 80 s), the last 36 degrees to the equator take 8 s, a thaw 2 s, a snowball 34 s (27 to 46) and a whole round about 90 s; at 3 all of it runs 1.5 times faster, a snowball 22 s, and at 0.8, the bottom, 2.5 times slower, a snowball 89 s and a thaw 6 s.
// Knob 3: Sun. The sun's output against today's, -8 to +8 percent, added to the forcing at once, so the dot slides 2.1 LEDs sideways for each 8 percent and the cap grows, shrinks or runs away within seconds. It also nudges where the slow CO2 thermostat settles: over 900 s a snowball takes 37 percent of the time at -8, 33 at 0 (the Lab opens here) and 29 at +8 percent, with 9, 9 and 8 runaways.
// Knob 4: Transport. How fast air and sea carry heat to the poles, D = 0.3 x 4^K, 0.3 to 1.2 W per m2 per K (the Lab opens at 0.33). At 0 the cap starts at the pole at a forcing of 1.04 and creeps to the fold at 0.90 with a sharp ragged edge; at 0.5 it exists only between 0.93 and 0.91; at 1 there is no cap, the planet goes from ice-free straight to white at 0.86, and the curve is a plain S.

const W = 64, H = 128, SW = 46, N = 64;
const { floor, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Budyko-Sellers in North's form, C dT/dt = Q phi S(x) (1 - alpha) - (A + B T) + D d/dx[(1 - x^2) dT/dx],
// x the sine of latitude, S = 1 - 0.482 P2(x), the albedo 0.62 under -10 C and 0.30 above.
const Q = 340, A0 = 203, B = 2.1, CAP = 6, ALI = 0.62, ALF = 0.3, TC = -10, AW = 0.8;
const TY = 4;              // model years in one clock second
const DPHI = PI / N;
const LAT = new Float64Array(N), XS = new Float64Array(N), CC = new Float64Array(N), CF = new Float64Array(N + 1), P2 = new Float64Array(N);
let CWS = 0;
for (let i = 0; i < N; i++) {
  LAT[i] = -PI / 2 + (i + 0.5) * DPHI;
  XS[i] = sin(LAT[i]);
  CC[i] = cos(LAT[i]);
  P2[i] = (3 * XS[i] * XS[i] - 1) / 2;
  CWS += CC[i];
}
for (let i = 0; i <= N; i++) CF[i] = max(0, cos(-PI / 2 + i * DPHI));
// The slow CO2 variable g adds to the forcing: volcanoes raise it at V0 a second, weathering takes it
// away faster the warmer and more ice-free the planet is, and a weak pull toward 0 keeps it bounded.
const V0 = 0.012, WR = 1.28, WTW = 600, KR = 0.016, NZ = 0.2;
// The picture: the strip is SW wide, the curve plate takes the rest.
const PX0 = 50.5, PX1 = 62.3, ROWT = 2.5, ROWE = 63.5;
let PLO = 0.84, PHI = 1.31;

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
const ou = (x, tau, sig, h) => x - (x * h) / tau + sig * sqrt((2 * h) / tau) * gauss();

let R = 0, G = 0, Bl = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  if (i === 0) { R = v; G = t; Bl = p; }
  else if (i === 1) { R = q; G = v; Bl = p; }
  else if (i === 2) { R = p; G = v; Bl = t; }
  else if (i === 3) { R = p; G = q; Bl = v; }
  else if (i === 4) { R = t; G = p; Bl = v; }
  else { R = v; G = p; Bl = q; }
}

// Palettes as stops of [temperature, hue, saturation, value].
const WATER = [
  [-12, 0.65, 0.85, 0.2], [-4, 0.63, 0.88, 0.29], [3, 0.6, 0.9, 0.37], [9, 0.555, 0.9, 0.42], [15, 0.5, 0.85, 0.42],
  [21, 0.42, 0.8, 0.4], [27, 0.3, 0.8, 0.4], [33, 0.17, 0.9, 0.44], [40, 0.105, 0.95, 0.47], [50, 0.075, 0.95, 0.49], [60, 0.065, 0.95, 0.5],
];
function stopsAt(st, t, hue, out, k) {
  let i = 0;
  while (i < st.length - 2 && t > st[i + 1][0]) i++;
  const a = st[i], b = st[i + 1], f = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
  hsv(a[1] + (b[1] - a[1]) * f + hue, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f);
  out[k] = R * 255;
  out[k + 1] = G * 255;
  out[k + 2] = Bl * 255;
}
const WLUT = new Float32Array(256 * 3);
function palettes(hue) {
  for (let i = 0; i < 256; i++) stopsAt(WATER, -15 + (i / 255) * 75, hue, WLUT, i * 3);
}

// Value noise on a periodic 32 x 32 lattice.
function mkgrid() {
  const g = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) g[i] = random();
  return g;
}
function vn(g, u, v) {
  const iu = floor(u), iv = floor(v);
  let fu = u - iu, fv = v - iv;
  fu = fu * fu * (3 - 2 * fu);
  fv = fv * fv * (3 - 2 * fv);
  const x0 = iu & 31, x1 = (iu + 1) & 31, y0 = (iv & 31) << 5, y1 = ((iv + 1) & 31) << 5;
  const a = g[y0 + x0], b = g[y0 + x1], c = g[y1 + x0], d = g[y1 + x1];
  return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
}

// ---------- the climate ----------

function newState() {
  const S = {
    T: new Float64Array(N), a: new Float64Array(N), b: new Float64Array(N), c: new Float64Array(N), d: new Float64Array(N),
    cp: new Float64Array(N), dp: new Float64Array(N),
    g: 0, e1: 0, e2: 0, sw: 0, zv: 0, zw: 0, t: 0, phi: 1, f: 1, tf: 15, tm: 15, edN: 90, edS: 90, e1t: 0,
    ph: [],
  };
  return S;
}
function reseed(S) {
  S.T.fill(14);
  S.g = random() * 0.07;
  S.e1 = S.e2 = S.sw = S.zv = S.zw = 0;
  S.t = 0;
  S.ph.length = 0;
  for (let i = 0; i < 6; i++) S.ph.push(random() * 2 * PI);
}

// One step of h clock seconds. Diffusion and the heat loss are implicit, so a big step cannot blow up.
function step(S, K, h) {
  S.t += h;
  const t = S.t, ph = S.ph;
  S.e1 = ou(S.e1, 40, 0.035, h);
  S.e2 = ou(S.e2, 55, 0.012, h);
  S.sw = ou(S.sw, 35, 0.015, h);
  S.zv = ou(S.zv, 28, 1, h);
  S.zw = ou(S.zw, 30, 1, h);
  const sw = S.sw + 0.012 * sin((2 * PI * t) / 47.3 + ph[0]) + 0.01 * sin((2 * PI * t) / 83.1 + ph[1]);
  const e1 = S.e1 + 0.02 * sin((2 * PI * t) / 71.7 + ph[2]);
  S.e1t = e1;
  const phi = 1 + K.sun + sw + S.g;
  S.phi = phi;
  const yr = h * TY, nsub = max(1, Math.ceil(yr)), ds = yr / nsub;
  const T = S.T, { a, b, c, d, cp, dp } = S, D = K.D;
  for (let sub = 0; sub < nsub; sub++) {
    for (let i = 0; i < N; i++) {
      const al = ALF + (ALI - ALF) / (1 + exp((T[i] - TC) / AW));
      const sx = 1 - (0.482 + S.e2) * P2[i] + e1 * XS[i];
      const src = Q * phi * sx * (1 - al) - A0;
      const lo = (D * CF[i]) / (CC[i] * DPHI * DPHI), hi = (D * CF[i + 1]) / (CC[i] * DPHI * DPHI);
      a[i] = (-lo * ds) / CAP;
      c[i] = (-hi * ds) / CAP;
      b[i] = 1 + ((B + lo + hi) * ds) / CAP;
      d[i] = T[i] + (src * ds) / CAP;
    }
    cp[0] = c[0] / b[0];
    dp[0] = d[0] / b[0];
    for (let i = 1; i < N; i++) {
      const m = b[i] - a[i] * cp[i - 1];
      cp[i] = c[i] / m;
      dp[i] = (d[i] - a[i] * dp[i - 1]) / m;
    }
    T[N - 1] = dp[N - 1];
    for (let i = N - 2; i >= 0; i--) T[i] = dp[i] - cp[i] * T[i + 1];
  }
  let f = 0, tf = 0, tm = 0;
  for (let i = 0; i < N; i++) {
    tm += T[i] * CC[i];
    if (T[i] > TC) {
      f += CC[i];
      tf += T[i] * CC[i];
    }
  }
  S.f = f / CWS;
  S.tf = f > 0 ? tf / f : -40;
  S.tm = tm / CWS;
  const vol = V0 * exp(NZ * S.zv);
  const wea = ((V0 * WR) / 0.83) * exp(NZ * S.zw) * pow(S.f, 0.4) * exp((S.tf - 5) / WTW);
  S.g += (vol - wea - KR * (S.g > 0 ? S.g : 0.35 * S.g)) * h;
  edges(S);
}

// Ice-edge latitude in degrees, first cell warmer than -10 C counting from each pole.
function edges(S) {
  const T = S.T;
  let n = 0, s = 0;
  for (let i = N - 1; i >= N / 2; i--) {
    if (T[i] > TC) {
      n = i === N - 1 ? 90 : ((LAT[i + 1] + ((TC - T[i + 1]) / (T[i] - T[i + 1])) * (LAT[i] - LAT[i + 1])) * 180) / PI;
      break;
    }
  }
  for (let i = 0; i < N / 2; i++) {
    if (T[i] > TC) {
      s = i === 0 ? 90 : (-(LAT[i - 1] + ((TC - T[i - 1]) / (T[i] - T[i - 1])) * (LAT[i] - LAT[i - 1])) * 180) / PI;
      break;
    }
  }
  S.edN = n;
  S.edS = s;
}

// A good opening: both caps creeping between 44 and 70 degrees, after some tens of seconds of weather.
function settle(S, K) {
  for (let tries = 0; tries < 12; tries++) {
    reseed(S);
    for (let n = 0; n < 60 * 30; n++) {
      step(S, K, 1 / 30);
      if (n < 8 * 30) continue;
      if (S.edN > 44 && S.edN < 70 && S.edS > 44 && S.edS < 70) return;
      // A smooth planet has no creeping cap to open on, so a hot ice-free one will do.
      if (K.D > 0.6 && S.edN > 85 && S.edS > 85) return;
    }
  }
}

// ---------- the branches of the S-curve ----------

// Steady states with the ice edge held at a chosen latitude. T = phi u - A/B with u the response to
// the absorbed sunlight, so the edge condition T(edge) = -10 C gives the forcing at which that edge
// is an equilibrium, every edge from the equator to the pole in one sweep, stable or not.
function branches(S, D) {
  const phiOf = new Float64Array(91), u = new Float64Array(N), cp = new Float64Array(N), dp = new Float64Array(N);
  for (let L = 0; L <= 90; L++) {
    const le = (min(L, 88.4) * PI) / 180;
    for (let i = 0; i < N; i++) {
      const cov = cl((abs(LAT[i]) - le) / DPHI + 0.5, 0, 1);
      const al = ALF + (ALI - ALF) * cov;
      const lo = (D * CF[i]) / (CC[i] * DPHI * DPHI), hi = (D * CF[i + 1]) / (CC[i] * DPHI * DPHI);
      const bb = B + lo + hi, aa = -lo, cc = -hi, dd = Q * (1 - 0.482 * P2[i]) * (1 - al);
      if (i === 0) {
        cp[0] = cc / bb;
        dp[0] = dd / bb;
      } else {
        const m = bb - aa * cp[i - 1];
        cp[i] = cc / m;
        dp[i] = (dd - aa * dp[i - 1]) / m;
      }
    }
    u[N - 1] = dp[N - 1];
    for (let i = N - 2; i >= 0; i--) u[i] = dp[i] - cp[i] * u[i + 1];
    const fi = cl((le + PI / 2) / DPHI - 0.5, 0, N - 1), i0 = min(floor(fi), N - 2), fr = fi - i0;
    phiOf[L] = (TC + A0 / B) / (u[i0] * (1 - fr) + u[i0 + 1] * fr);
  }
  let lf = 90;
  for (let L = 90; L >= 0; L--) if (phiOf[L] < phiOf[lf] - 1e-9) lf = L;
  let mn = 9, mx = 0;
  for (let L = 0; L <= 90; L++) {
    if (phiOf[L] < mn) mn = phiOf[L];
    if (phiOf[L] > mx) mx = phiOf[L];
  }
  PLO = mn - 0.05;
  PHI = mx + 0.045;
  S.phiOf = phiOf;
  S.lf = lf;
  S.bD = D;
}

const px = (phi) => PX0 + cl((phi - PLO) / (PHI - PLO), 0, 1) * (PX1 - PX0);
const rowN = (lat) => ROWT + ((90 - lat) / 90) * (ROWE - ROWT);

// Segments of the three curves in pixels, then their coverage on the plate (columns 48 to 63).
function rasterBranches(S) {
  const seg = [[], [], []];   // warm, snow, unstable
  const phiOf = S.phiOf, lf = S.lf;
  const add = (k, x0, y0, x1, y1) => {
    seg[k].push([x0, y0, x1, y1]);
    seg[k].push([x0, 127 - y0, x1, 127 - y1]);
  };
  const xp = (L) => px(phiOf[L]);
  add(0, xp(90), ROWT, PX1 + 2, ROWT);
  for (let L = 90; L > lf; L -= 2) add(0, xp(L), rowN(L), xp(max(L - 2, lf)), rowN(max(L - 2, lf)));
  add(1, PX0 - 2, ROWE, xp(0), ROWE);
  // The unstable branch, cut into dashes by arc length.
  const pts = [];
  for (let L = lf; L >= 0; L -= 2) pts.push([xp(L), rowN(L)]);
  if (pts[pts.length - 1][1] < ROWE) pts.push([xp(0), ROWE]);
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-6) continue;
    let s0 = 0;
    while (s0 < len) {
      const ph = acc % 10, on = ph < 6.5;
      const run = min(len - s0, on ? 6.5 - ph : 10 - ph);
      if (on) add(2, x0 + ((x1 - x0) * s0) / len, y0 + ((y1 - y0) * s0) / len, x0 + ((x1 - x0) * (s0 + run)) / len, y0 + ((y1 - y0) * (s0 + run)) / len);
      s0 += run;
      acc += run;
    }
  }
  const cov = [new Float32Array(16 * H), new Float32Array(16 * H), new Float32Array(16 * H)];
  const rw = 1.3;
  for (let k = 0; k < 3; k++) {
    for (const [x0, y0, x1, y1] of seg[k]) {
      const xa = max(48, floor(min(x0, x1) - 3)), xb = min(63, floor(max(x0, x1) + 3));
      const ya = max(0, floor(min(y0, y1) - 3)), yb = min(H - 1, floor(max(y0, y1) + 3));
      const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
      for (let y = ya; y <= yb; y++) {
        for (let x = xa; x <= xb; x++) {
          const t = cl(((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / l2, 0, 1);
          const ex = x0 + dx * t - (x + 0.5), ey = y0 + dy * t - (y + 0.5);
          const c = cl((rw + 0.6 - sqrt(ex * ex + ey * ey)) / 1.2, 0, 1);
          const idx = y * 16 + (x - 48);
          if (c > cov[k][idx]) cov[k][idx] = c;
        }
      }
    }
  }
  // A soft halo round each curve, so the plate is never an empty black slab.
  const halo = [], tmp = new Float32Array(16 * H), kw = [1, 2, 3, 4, 3, 2, 1];
  const blur = (src, dst, w, h, dx, dy) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let a = 0;
        for (let d = -3; d <= 3; d++) {
          const xx = x + d * dx, yy = y + d * dy;
          if (xx >= 0 && xx < w && yy >= 0 && yy < h) a += src[yy * w + xx] * kw[d + 3];
        }
        dst[y * w + x] = a / 16;
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    halo.push(new Float32Array(16 * H));
    blur(cov[k], tmp, 16, H, 1, 0);
    blur(tmp, halo[k], 16, H, 0, 1);
  }
  S.cov = cov;
  S.halo = halo;
}

// ---------- setup and update ----------

export function setup(params) {
  const S = newState();
  S.g1 = mkgrid();
  S.g2 = mkgrid();
  S.g3 = mkgrid();
  S.g4 = mkgrid();
  S.g5 = mkgrid();
  S.g6 = mkgrid();
  S.o = new Float64Array(H * 3);
  S.wt = 0;
  S.trow = new Float32Array(H);
  S.warm = false;
  S.hue = 0;
  S.hueDone = -9;
  S.hk = 0;
  S.gain = 0.74;
  S.pw = [random() * 2 * PI, random() * 2 * PI, random() * 2 * PI, random() * 2 * PI];
  S.K = { sun: 0, D: 0.33, speed: 2 };
  S.trail = [];
  S.trT = 0;
  S.dot = [51, 2.5, 51, 125.5];
  params.s = S;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hk = k[0];
  const K = S.K;
  K.speed = cl(k[1], 0.8, 3);
  K.sun = cl(k[2], -0.08, 0.08);
  K.D = 0.3 * pow(4, cl(k[3], 0, 1));
  if (!S.bD || abs(S.bD - K.D) > 0.01 * K.D || !S.cov) {
    branches(S, K.D);
    rasterBranches(S);
  }
  if (!S.warm) {
    S.warm = true;
    settle(S, K);
  }
  const clock = cl(dt || 0, 0, 0.1) * (K.speed / 2);
  if (clock > 0) step(S, K, clock);
  S.wt += clock;
  // The palette drifts a few hundredths round the knob's setting and the light dims and brightens a little,
  // on periods that share no factor, so no two snowballs, and no two thaws, have quite the same colour.
  const wt = S.wt, pw = S.pw;
  S.hue = S.hk + 0.045 * sin((2 * PI * wt) / 173.1 + pw[0]) + 0.03 * sin((2 * PI * wt) / 97.3 + pw[1]) + 0.025 * sin((2 * PI * wt) / 53.7 + pw[2]);
  S.gain = 0.74 * (1 + 0.07 * sin((2 * PI * wt) / 131.9 + pw[3]));
  if (abs(S.hueDone - S.hue) > 0.002) {
    palettes(S.hue);
    S.hueDone = S.hue;
  }
  // Where the dot sits: the effective forcing at the ice edge, and the edge's row.
  const eff = (lat, sgn) => {
    const x = sin((lat * PI) / 180);
    const p2 = (3 * x * x - 1) / 2;
    return (1 - (0.482 + S.e2) * p2 + S.e1t * x * sgn) / (1 - 0.482 * p2);
  };
  const xN = px(S.phi * eff(S.edN, 1)), xS = px(S.phi * eff(S.edS, -1));
  S.dot[0] = xN;
  S.dot[1] = rowN(S.edN);
  S.dot[2] = xS;
  S.dot[3] = 127 - rowN(S.edS);
  S.trT += dt || 0;
  if (S.trT > 0.25) {
    S.trT = 0;
    S.trail.push([S.dot[0], S.dot[1], S.dot[2], S.dot[3]]);
    if (S.trail.length > 28) S.trail.shift();
  }
}

// ---------- drawing ----------

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const T = S.T, o = S.o, trow = S.trow, hue = S.hue, wt = S.wt, gain = S.gain;
  // Weather: each field drifts east at its own pace, and the rows shear past one another by a few LEDs, a jet stream that waves instead of smearing.
  for (let y = 0; y < H; y++) {
    o[y * 3] = 2.2 * wt + 3.5 * sin((2 * PI * y) / 57.3 + 0.7 + 0.2 * wt) + 1.8 * sin((2 * PI * y) / 29.1 + 2.1 - 0.3 * wt);
    o[y * 3 + 1] = 3.6 * wt + 3.2 * sin((2 * PI * y) / 43.7 + 1.9 - 0.25 * wt) + 1.6 * sin((2 * PI * y) / 23.3 + 0.4 + 0.33 * wt);
    o[y * 3 + 2] = -2.8 * wt + 2.5 * sin((2 * PI * y) / 37.9 + 4.0 + 0.18 * wt);
  }
  // Temperature on every row, from the cell centres.
  for (let y = 0; y < H; y++) {
    const lat = 90 - (180 * (y + 0.5)) / H;
    const fi = cl(((lat + 90) / 180) * N - 0.5, 0, N - 1.001), i0 = floor(fi), fr = fi - i0;
    trow[y] = T[i0] * (1 - fr) + T[i0 + 1] * fr;
  }
  const rN = (90 - S.edN) / 180 * H - 0.5, rS = H - 1 - ((90 - S.edS) / 180 * H - 0.5);
  const gN = sm(3, 12, S.edN) * sm(0, 1, 90 - S.edN), gS = sm(3, 12, S.edS) * sm(0, 1, 90 - S.edS);
  const g1 = S.g1, g2 = S.g2, g3 = S.g3, g4 = S.g4, g5 = S.g5, g6 = S.g6;
  const polarN = trow[0] < TC ? 1 : 0.35, polarS = trow[H - 1] < TC ? 1 : 0.35;
  const auH = 0.38 + hue;
  for (let y = 0; y < H; y++) {
    const o0 = o[y * 3], o1 = o[y * 3 + 1], o2 = o[y * 3 + 2];
    const yp = min(y, H - 1 - y), auAmp = y < 64 ? polarN : polarS;
    for (let x = 0; x < SW; x++) {
      // Isotherms meander, so the bands are never straight.
      const n1 = vn(g1, (x + o0) / 17, y / 17 + wt * 0.03);
      let yy = y + (n1 - 0.5) * 20;
      yy = yy < 0 ? 0 : yy > H - 1.001 ? H - 1.001 : yy;
      const yi = floor(yy), yf = yy - yi;
      const td = trow[yi] * (1 - yf) + trow[yi + 1] * yf;
      const land = sm(0.52, 0.66, vn(g6, (x + 7) / 23, y / 21 + 3));
      const n2 = vn(g2, (x + o1) / 6.5, y / 6.5 + wt * 0.1);
      const n3 = vn(g3, (x + o2) / 3.3, y / 3.3 - wt * 0.08);
      const nc = vn(g4, (x + o1 * 1.4) / 19, y / 4.2 + wt * 0.04);
      // Water colour from the local temperature, with continents a few degrees warmer.
      let wi = ((td + 6 * land + (n3 - 0.5) * 3 + 15) * 3.4) | 0;
      wi = wi < 0 ? 0 : wi > 255 ? 255 : wi;
      let r = WLUT[wi * 3], g = WLUT[wi * 3 + 1], b = WLUT[wi * 3 + 2];
      // Ice: frozen under -10 C, and floes drifting out into the cold water beyond it.
      let ice = sm(TC + 0.9, TC - 0.9, td);
      if (td > TC && td < -0.5) {
        const thr = 0.47 + 0.46 * ((td - TC) / 9.5);
        const fl = sm(thr, thr + 0.05, n2) * 0.95;
        if (fl > ice) ice = fl;
      }
      let ir = 0, ig = 0, ib = 0;
      if (ice > 0.01) {
        // Ice: whiter snow where the big noise is high, bluer glacier ice where it is low, bluer and
        // darker the colder it gets, mottled finely and streaked along the wind.
        const cold = cl((TC - td) / 45, 0, 1);
        const ns = vn(g2, (x + o2 * 0.8 + 31) / 10, y / 2.8 + 5);
        const v = (0.58 + 0.22 * (n1 - 0.5) * 2 - 0.2 * cold) * (0.84 + 0.3 * n3 + 0.16 * ns);
        hsv(0.555 + 0.045 * (1 - n1) + 0.07 * cold + hue, 0.1 + 0.26 * (1 - n1) + 0.22 * cold, v);
        ir = R * 255;
        ig = G * 255;
        ib = Bl * 255;
        // Leads: wide dark cracks round the plates of ice, most of them near the margin.
        const c1 = abs(vn(g5, (x + o1 * 0.6) / 12, y / 12 + wt * 0.035) - 0.5);
        const lead = sm(0.11, 0.05, c1) * (0.35 + 0.55 * sm(-34, TC + 2, td)) * ice;
        if (lead > 0) {
          ir += (WLUT[1 * 3] * 0.75 - ir) * lead;
          ig += (WLUT[1 * 3 + 1] * 0.75 - ig) * lead;
          ib += (WLUT[1 * 3 + 2] * 0.75 - ib) * lead;
        }
      }
      r += (ir - r) * ice;
      g += (ig - g) * ice;
      b += (ib - b) * ice;
      // Cloud streaks over everything.
      const cw = sm(0.56, 0.82, nc) * 0.26 * (1 - ice * 0.75);
      r += (150 - r) * cw;
      g += (166 - g) * cw;
      b += (186 - b) * cw;
      // Broad weather systems, a few tens of LEDs across, that sweep through and never come back the same.
      const fr = sm(0.42, 0.72, vn(g4, (x + o0 * 0.7 + 50) / 30, y / 34 + wt * 0.012 + 7)) * 0.34;
      r += (176 - r) * fr;
      g += (190 - g) * fr;
      b += (206 - b) * fr;
      // The soft bright line where the ice edge sits, wandering a little along its length.
      const wob = (vn(g3, x / 9 + 4, wt * 0.08 + 9) - 0.5) * 7;
      const dn = (y - rN - wob) / 2.4, ds = (y - rS - wob) / 2.4;
      const gl = gN * exp(-dn * dn) + gS * exp(-ds * ds);
      if (gl > 0.01) {
        r += 70 * gl;
        g += 105 * gl;
        b += 120 * gl;
      }
      // Aurora over the poles.
      if (yp < 13) {
        const na = vn(g5, (x + o0 * 0.4) / 4.5 + 5, y / 26 + wt * 0.08 + (y < 64 ? 2 : 11));
        const au = auAmp * exp(-yp / 7) * sm(0.25, 0.95, na) * 0.3;
        hsv(auH + (na - 0.4) * 0.3, 0.75, au);
        r += R * 255;
        g += G * 255;
        b += Bl * 255;
      }
      // The limb darkens a little toward the plate.
      const lm = (x > SW - 5 ? 1 - 0.07 * (x - (SW - 5)) : 1) * gain;
      r *= lm;
      g *= lm;
      b *= lm;
      display.setPixel(x, y, r > 255 ? 255 : r | 0, g > 255 ? 255 : g | 0, b > 255 ? 255 : b | 0);
    }
  }
  drawPlate(display, S, hue);
}

const PB = new Float32Array(16 * H * 3);
function drawPlate(display, S, hue) {
  const cov = S.cov, halo = S.halo;
  hsv(0.12 + hue, 0.8, 0.85);
  const wr = R * 255, wg = G * 255, wb = Bl * 255;
  hsv(0.55 + hue, 0.45, 0.88);
  const sr = R * 255, sg = G * 255, sb = Bl * 255;
  hsv(0.75 + hue, 0.35, 0.5);
  const ur = R * 255, ug = G * 255, ub = Bl * 255;
  hsv(0.62 + hue, 0.6, 0.21);
  const c0r = R * 255, c0g = G * 255, c0b = Bl * 255;
  hsv(0.76 + hue, 0.4, 0.21);
  const c1r = R * 255, c1g = G * 255, c1b = Bl * 255;
  hsv(0.58 + hue, 0.45, 0.4);
  const axr = R * 255, axg = G * 255, axb = Bl * 255;
  const todayX = px(1);
  for (let y = 0; y < H; y++) {
    for (let x = 48; x < W; x++) {
      const fx = cl((x - PX0) / (PX1 - PX0), 0, 1);
      let r = c0r + (c1r - c0r) * fx, g = c0g + (c1g - c0g) * fx, b = c0b + (c1b - c0b) * fx;
      // Faint axes: the left edge, and today's sun.
      if (x < 50) {
        r += (axr - r) * 0.6;
        g += (axg - g) * 0.6;
        b += (axb - b) * 0.6;
      }
      const dd = abs(x + 0.5 - todayX);
      if (dd < 1.6) {
        const a = 0.35 * cl(1.6 - dd, 0, 1);
        r += (axr - r) * a;
        g += (axg - g) * a;
        b += (axb - b) * a;
      }
      const idx = y * 16 + (x - 48), cw = cov[0][idx], cs = cov[1][idx], cu = cov[2][idx];
      const hw = halo[0][idx] * 0.55, hs = halo[1][idx] * 0.55, hu = halo[2][idx] * 0.4;
      r += (wr - r) * hw + (sr - r) * hs + (ur - r) * hu;
      g += (wg - g) * hw + (sg - g) * hs + (ug - g) * hu;
      b += (wb - b) * hw + (sb - b) * hs + (ub - b) * hu;
      if (cw > 0) {
        r += (wr - r) * cw;
        g += (wg - g) * cw;
        b += (wb - b) * cw;
      }
      if (cs > 0) {
        r += (sr - r) * cs;
        g += (sg - g) * cs;
        b += (sb - b) * cs;
      }
      if (cu > 0) {
        r += (ur - r) * cu;
        g += (ug - g) * cu;
        b += (ub - b) * cu;
      }
      PB[idx * 3] = r;
      PB[idx * 3 + 1] = g;
      PB[idx * 3 + 2] = b;
    }
  }
  // The trail, then the two dots, one for each cap's edge: a soft halo and a bright core.
  const put = (cx, cy, rad, a, cr, cg, cb) => {
    const xa = max(48, floor(cx - rad * 2.2)), xb = min(63, floor(cx + rad * 2.2));
    const ya = max(0, floor(cy - rad * 2.2)), yb = min(H - 1, floor(cy + rad * 2.2));
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const w = a * exp(-(dx * dx + dy * dy) / (rad * rad));
        const i = (y * 16 + (x - 48)) * 3;
        PB[i] += (cr - PB[i]) * w;
        PB[i + 1] += (cg - PB[i + 1]) * w;
        PB[i + 2] += (cb - PB[i + 2]) * w;
      }
    }
  };
  hsv(0.1 + hue, 0.35, 1);
  const dr = R * 255, dg = G * 255, db = Bl * 255;
  const tl = S.trail, nt = tl.length;
  for (let i = 0; i < nt; i++) {
    const a = 0.1 + (0.35 * (i + 1)) / nt;
    put(tl[i][0], tl[i][1], 1.2, a, dr, dg, db);
    put(tl[i][2], tl[i][3], 1.2, a, dr, dg, db);
  }
  for (let k = 0; k < 4; k += 2) {
    put(S.dot[k], S.dot[k + 1], 3.2, 0.5, dr, dg, db);
    put(S.dot[k], S.dot[k + 1], 1.7, 1, 255, 250, 235);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 48; x < W; x++) {
      const i = (y * 16 + (x - 48)) * 3;
      display.setPixel(x, y, PB[i] > 255 ? 255 : PB[i] | 0, PB[i + 1] > 255 ? 255 : PB[i + 1] | 0, PB[i + 2] > 255 ? 255 : PB[i + 2] | 0);
    }
  }
  // The gap between the strip and the plate.
  for (let y = 0; y < H; y++) {
    display.setPixel(46, y, 16, 20, 28);
    display.setPixel(47, y, 16, 20, 28);
  }
}
