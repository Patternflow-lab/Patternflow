// ===== Patternflow pattern =====
// Title:   Carnot Lattice
// Family:  heatengine
// Idea:    The panel is the pressure-volume plane of one mole of ideal gas on linear axes, a mesh of temperature-coloured isotherm hyperbolas crossed by pale adiabats that lean with gamma, and a bright working point runs closed Carnot, Otto, Brayton, Diesel, Stirling and Ericsson loops on it, with gold pulses where heat flows in and blue ones where it is rejected, the enclosed work glowing warmer the higher the loop's efficiency, and each finished loop left as a fading outline.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Carnot cycle (Sadi Carnot, 1824; Emile Clapeyron's PV diagram, 1834), Otto cycle (Nikolaus Otto, 1876), from memory, pattern round 293
// Round:   295
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0..4, Ratio=-1..1, Gamma=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel. At 0 the mesh runs from indigo and cyan at the cold lower left through lilac to pink at the hot upper right, and the engine's own colours go from blue through mint and gold to coral; at 0.5 the mesh is yellow-green, red-orange and green.
// Knob 2: Rate. Piston strokes a second on an exponential scale: 0.25 at 0 (a loop of four strokes takes 16 s), 0.7 at the opening value 2 (5.7 s a loop), 2 at 4 (2 s a loop). Every loop leaves the same amount of light in the ghost, and the ghost's memory is 79 s at 0, 55 s at 2 and 38 s at 4.
// Knob 3: Ratio. The hot to cold temperature ratio asked of each new loop: 1.1 at -1 (a sliver, Carnot efficiency 9 percent), 2.2 at the opening value 0 (55 percent), 3.4 at 1 (71 percent). It also wanders by a fifth either way on its own. A loop the window cannot hold at that ratio is shrunk until it fits, which happens mostly to Carnot loops, whose adiabats stretch the volume; at 1 loops may also grow wider and taller.
// Knob 4: Gamma. The heat capacity ratio: how steeply every adiabat falls and how the mesh leans. At -1 the mean is 1.375 and at 1 it is 1.665 (a monatomic gas); the opening value sits at 1.53. On top of that gamma breathes by 0.13 either way on 79 and 131 s beats, and each loop keeps the gamma it started with.

const W = 64, H = 128;
const { floor, round, min, max, abs, exp, log, sqrt, sin, cos, pow, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The window on the P-V plane, one mole, R = 1: volume across (0.4 to 5.2), pressure up (0.35 to 6.5). Axes are linear, so an isotherm P = T/V is a true hyperbola.
const VLO = 0.4, VHI = 5.2, PLO = 0.35, PHI = 6.5, DV = (VHI - VLO) / W, DP = (PHI - PLO) / H;
// Per column and per row: V, ln V, and the squared relative step per LED (turns a distance in ln units into LEDs).
const LNV = new Float32Array(W), CV2 = new Float32Array(W), LNP = new Float32Array(H), CP2 = new Float32Array(H), VC = new Float32Array(W), PR = new Float32Array(H);
for (let x = 0; x < W; x++) {
  const V = VLO + (x + 0.5) * DV;
  LNV[x] = log(V);
  VC[x] = V;
  CV2[x] = (DV / V) * (DV / V);
}
for (let y = 0; y < H; y++) {
  const P = PHI - (y + 0.5) * DP;
  LNP[y] = log(P);
  PR[y] = P;
  CP2[y] = (DP / P) * (DP / P);
}
const DW = 0.42; // isotherms lie on equal steps of sqrt(T), which keeps them about 10 LEDs apart over the whole window
const DK = 0.55; // adiabats lie on equal steps of sqrt(P (V/1.7)^gamma), so the mesh swings about V = 1.7 as gamma changes
const LTLO = log(0.35), LTSPAN = log(90); // palette: T from 0.35 to 31
const GTAU = 55; // memory of the ghost loops, seconds
const FILL0 = 0.07, FILL1 = 0.04; // the faint field: level between lines and extra on them
const SP = 0.6; // spacing of the path points, LEDs

// Palette stops, cold to hot: indigo, blue, cyan, mint, yellow, gold, coral, magenta-pink.
const STOPS = [
  [0, 0.3, 0.22, 1], [0.18, 0.15, 0.5, 1], [0.36, 0.1, 0.88, 1], [0.52, 0.52, 1, 0.85],
  [0.64, 1, 0.92, 0.3], [0.74, 1, 0.66, 0.16], [0.86, 1, 0.33, 0.45], [1, 1, 0.2, 0.8],
];
// The mesh itself goes cold to hot through lilac and pink instead of gold: dim gold turns to brown on the LEDs, so gold is kept for the engine.
const STOPS2 = [
  [0, 0.3, 0.22, 1], [0.2, 0.15, 0.5, 1], [0.4, 0.1, 0.85, 1], [0.58, 0.7, 0.8, 1],
  [0.78, 0.82, 0.42, 1], [1, 1, 0.22, 0.8],
];
// Slow drifts, two beats each (seconds), none dividing another.
const PER = [[71, 43], [89, 37], [103, 59], [79, 131], [113, 67], [97, 53], [61, 149], [127, 41]];

function gauss() {
  return sqrt(-2 * log(1 - random())) * cos(6.283185307 * random());
}
function hsv2(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  o[0] = c[0]; o[1] = c[1]; o[2] = c[2];
}
function buildLUT(lut, k0, STOPS) {
  const o = [0, 0, 0];
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let j = 0;
    while (j < STOPS.length - 2 && u > STOPS[j + 1][0]) j++;
    const a = STOPS[j], b = STOPS[j + 1], t = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    const r = a[1] + (b[1] - a[1]) * t, g = a[2] + (b[2] - a[2]) * t, bl = a[3] + (b[3] - a[3]) * t;
    const mx = max(r, g, bl), mn = min(r, g, bl), dd = mx - mn;
    let h = 0;
    if (dd > 1e-6) {
      if (mx === r) h = ((g - bl) / dd + 6) % 6;
      else if (mx === g) h = (bl - r) / dd + 2;
      else h = (r - g) / dd + 4;
      h /= 6;
    }
    h = (h + k0) % 1;
    // dim orange, yellow and olive read as brown on the LEDs, so those hues are lit nearly twice as strong and a little paler
    const wb = sm(0.015, 0.06, h) * (1 - sm(0.2, 0.3, h)), lift = 1 + 0.9 * wb;
    hsv2(h, (mx > 0 ? dd / mx : 0) * (1 - 0.25 * wb), mx, o);
    lut[i * 3] = o[0] * lift;
    lut[i * 3 + 1] = o[1] * lift;
    lut[i * 3 + 2] = o[2] * lift;
  }
}
const uOfT = (T) => cl((log(T) - LTLO) / LTSPAN, 0, 1);

export function setup(params) {
  const ph = [];
  for (let i = 0; i < 20; i++) ph.push(random() * 6.2832);
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, warm: false, ph, rate: 0.7,
    gam: 1.53, lnN: 0, spawn: 0, last: -1, cycs: [],
    gI: new Float32Array(W * H), gU: new Float32Array(W * H),
    lut: new Float32Array(256 * 3), lut2: new Float32Array(256 * 3), buf: new Float32Array(W * H * 3),
    sx: new Float32Array(W * NWV), cx: new Float32Array(W * NWV), Vg: new Float32Array(W),
  };
}

// The field's swells: [wave number along x, along y, angular rate, phase]; periods 37, 53, 83, 47, 31 and 71 s.
const WV = [[0.105, 0.043, 6.2832 / 37, 3.1], [0.061, -0.09, 6.2832 / 53, 0.7], [-0.04, 0.052, 6.2832 / 83, 5.2], [0.03, 0.07, 6.2832 / 47, 2.2], [-0.075, -0.035, 6.2832 / 31, 4.1], [0.05, 0.11, 6.2832 / 71, 1.4]];
const NWV = WV.length, RC = new Float32Array(H * NWV), RS = new Float32Array(H * NWV);
for (let w = 0; w < NWV; w++) for (let y = 0; y < H; y++) { RC[w * H + y] = cos(WV[w][1] * y); RS[w * H + y] = sin(WV[w][1] * y); }

const dr = (S, i) => 0.62 * sin(6.2832 * (S.t / PER[i][0]) + S.ph[2 * i]) + 0.38 * sin(6.2832 * (S.t / PER[i][1]) + S.ph[2 * i + 1]);

// ---- legs: [kind, V0, P0, V1, P1]; kinds 0 isotherm, 1 adiabat, 2 isochore, 3 isobar ----
function endP(kind, V0, P0, V1, g) {
  return kind === 0 ? (P0 * V0) / V1 : kind === 1 ? P0 * pow(V0 / V1, g) : P0;
}
function mkLegs(type, g, rho, x, tau) {
  const L = [];
  const leg = (k, V0, P0, V1, P1) => L.push([k, V0, P0, V1, P1 === undefined ? endP(k, V0, P0, V1, g) : P1]);
  if (type === 0) {
    // Carnot: isotherm at the hot T, adiabat, isotherm at the cold T, adiabat back. Volumes follow T V^(g-1) = const.
    const k = pow(rho, 1 / (g - 1)), e = x;
    leg(0, 1, 1, e);
    leg(1, e, 1 / e, e * k);
    leg(0, e * k, 1 / rho / (e * k), k);
    leg(1, k, 1 / rho / k, 1);
  } else if (type === 1) {
    // Otto: adiabat in, isochore up (heat in), adiabat out, isochore down (heat out). tau = T2/T1 = r^(g-1).
    const r = pow(tau, 1 / (g - 1));
    leg(1, r, 1 / r, 1);
    leg(2, 1, tau, 1, rho);
    leg(1, 1, rho, r);
    leg(2, r, rho * pow(r, -g), r, 1 / r);
  } else if (type === 2) {
    // Brayton: adiabat in, isobar out to the right (heat in), adiabat out, isobar back (heat out). tau = T2/T1 = rp^((g-1)/g).
    const rp = pow(tau, g / (g - 1)), V2 = pow(rp, -1 / g), V3 = rho / rp, V4 = V3 * pow(rp, 1 / g);
    leg(1, 1, 1, V2);
    leg(3, V2, rp, V3);
    leg(1, V3, rp, V4);
    leg(3, V4, 1, 1);
  } else if (type === 3) {
    // Diesel: adiabat in, isobar (heat in at constant pressure), adiabat out, isochore down.
    const r = pow(tau, 1 / (g - 1)), rc = rho / tau, Pr = pow(r, g);
    leg(1, r, 1, 1);
    leg(3, 1, Pr, rc);
    leg(1, rc, Pr, r);
    leg(2, r, pow(rc, g), r, 1);
  } else if (type === 4) {
    // Stirling without a regenerator: two isotherms joined by isochores.
    const e = x;
    leg(0, 1, 1, e);
    leg(2, e, 1 / e, e, 1 / (e * rho));
    leg(0, e, 1 / (e * rho), 1);
    leg(2, 1, 1 / rho, 1, 1);
  } else {
    // Ericsson without a regenerator: two isotherms joined by isobars.
    const e = x;
    leg(0, 1, 1, e);
    leg(3, e, 1 / e, e / rho);
    leg(0, e / rho, 1 / e, 1 / rho);
    leg(3, 1 / rho, 1, 1);
  }
  return L;
}
// A point a fraction u along a leg (volume or pressure runs geometrically, so the samples are even in ln).
function legAt(l, u, g, out) {
  const [k, V0, P0, V1, P1] = l;
  if (k === 2) {
    out[0] = V0;
    out[1] = P0 * pow(P1 / P0, u);
  } else {
    const V = V0 * pow(V1 / V0, u);
    out[0] = V;
    out[1] = k === 0 ? (P0 * V0) / V : k === 1 ? P0 * pow(V0 / V, g) : P0;
  }
}

// Builds a loop as a path of points about SP LEDs apart, with the heat and work the first law gives for it.
function buildCycle(S, kn, type) {
  const g = S.gam, nc = exp(S.lnN);
  const k3 = cl(kn[2], -1, 1), lnrho0 = log(2.2) + (k3 < 0 ? 0.7 : 0.45) * k3 + 0.2 * dr(S, 1) + 0.18 * (random() * 2 - 1);
  let rho = cl(exp(lnrho0), 1.08, 3.8);
  let ex = cl(exp(log(2.2) + 0.3 * dr(S, 2) + 0.3 * (random() * 2 - 1)), 1.3, 3.4);
  let rt = cl(exp(log(4) + 0.4 * dr(S, 5) + 0.3 * (random() * 2 - 1)), 2, 8);
  // how far the loop may reach along the volume axis: compact ones can sit anywhere, and a high ratio knob lets them spread
  const reach = exp(log(1.7) + random() * log(2.7)) * (1 + 0.6 * max(0, k3)), reachP = exp(log(2.4) + random() * log(3.4)) * (1 + 0.6 * max(0, k3));
  let legs = null, bx = null;
  const lVlo = log(VLO + 4 * DV), lVhi = log(VHI - 4 * DV), lPlo = log(PLO + 4 * DP), lPhi = log(PHI - 4 * DP);
  for (let tr = 0; tr < 40 && !legs; tr++) {
    let tau = 1;
    if (type === 1 || type === 2 || type === 3) {
      // the temperature rise of the adiabatic compression, from the compression ratio, kept inside the hot and cold temperatures
      const tmax = rho / 1.18;
      if (tmax < 1.1) rho = 1.18 * 1.1;
      tau = cl(pow(rt, g - 1), 1.1, rho / 1.18);
      if (type === 3) tau = max(tau, 1.12 * pow(1.2, g - 1));
      // the Diesel cutoff ratio rho / tau must stay below its compression ratio
      if (type === 3 && rho / tau > 0.9 * pow(tau, 1 / (g - 1))) tau = min(pow(rho / 0.9, (g - 1) / g), rho / 1.05);
    }
    const L = mkLegs(type, g, rho, ex, tau);
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, th = 0;
    for (const l of L) {
      for (const [V, P] of [[l[1], l[2]], [l[3], l[4]]]) {
        const lv = log(V), lp = log(P);
        a0 = min(a0, lv); a1 = max(a1, lv); b0 = min(b0, lp); b1 = max(b1, lp);
        th = max(th, lv + lp);
      }
    }
    const u0 = lVlo - a0, u1 = lVhi - a1, v0 = lPlo - b0, v1 = lPhi - b1;
    if (u0 <= u1 && v0 <= v1 && a1 - a0 <= log(reach) && b1 - b0 <= log(reachP)) {
      legs = L;
      bx = { u0, u1, v0, v1, th };
    } else {
      rho = 1 + (rho - 1) * 0.92;
      ex = 1 + (ex - 1) * 0.9;
      rt *= 0.93;
    }
  }
  if (!legs) {
    legs = mkLegs(0, g, 1.25, 1.3, 1);
    type = 0;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, th = 0;
    for (const l of legs) for (const [V, P] of [[l[1], l[2]], [l[3], l[4]]]) {
      a0 = min(a0, log(V)); a1 = max(a1, log(V)); b0 = min(b0, log(P)); b1 = max(b1, log(P)); th = max(th, log(V * P));
    }
    bx = { u0: lVlo - a0, u1: lVhi - a1, v0: lPlo - b0, v1: lPhi - b1, th };
  }
  // Place it: the hot temperature follows its drifting target when the window allows; the position along the isotherm is free.
  const target = log(7) + 0.8 * dr(S, 0) + log(nc) - bx.th;
  const sLo = bx.u0 + bx.v0, sHi = bx.u1 + bx.v1;
  const s = cl(target + 0.9 * gauss(), sLo, sHi);
  const uLo = max(bx.u0, s - bx.v1), uHi = min(bx.u1, s - bx.v0);
  const uu = log(exp(uLo) + (exp(uHi) - exp(uLo)) * random()), vv = s - uu, lam = exp(uu), mu = exp(vv);
  const sl = legs.map((l) => [l[0], l[1] * lam, l[2] * mu, l[3] * lam, l[4] * mu]);
  // Work, heat and efficiency by the first law: W = integral of P dV (Simpson over each leg), dU = d(PV)/(g-1), Q = dU + W.
  const NS = 220, dense = [], q = [0, 0];
  let Wt = 0, Qin = 0;
  const lq = [];
  for (const l of sl) {
    const pts = new Float64Array(2 * (NS + 1)), dl = log(l[3] / l[1]);
    let w = 0;
    for (let i = 0; i <= NS; i++) {
      legAt(l, i / NS, g, q);
      pts[2 * i] = q[0];
      pts[2 * i + 1] = q[1];
      w += (i === 0 || i === NS ? 1 : i % 2 ? 4 : 2) * q[0] * q[1] * dl;
    }
    w /= 3 * NS;
    const Q = (pts[2 * NS] * pts[2 * NS + 1] - pts[0] * pts[1]) / (g - 1) + w;
    dense.push(pts);
    lq.push(Q);
    Wt += w;
    if (Q > 0) Qin += Q;
  }
  const eta = Qin > 0 ? Wt / Qin : 0;
  // Resample into an even path in LED coordinates.
  const xs = [], ys = [], us = [], ls = [0];
  for (let li = 0; li < 4; li++) {
    const d = dense[li], px = new Float32Array(NS + 1), py = new Float32Array(NS + 1), cum = new Float32Array(NS + 1);
    for (let i = 0; i <= NS; i++) {
      px[i] = (d[2 * i] - VLO) / DV;
      py[i] = (PHI - d[2 * i + 1]) / DP;
      if (i > 0) cum[i] = cum[i - 1] + sqrt((px[i] - px[i - 1]) ** 2 + (py[i] - py[i - 1]) ** 2);
    }
    const len = cum[NS], m = max(3, round(len / SP));
    let j = 0;
    for (let i = 0; i < m; i++) {
      const sa = (i * len) / m;
      while (j < NS - 1 && cum[j + 1] < sa) j++;
      const f = cl((sa - cum[j]) / max(1e-6, cum[j + 1] - cum[j]), 0, 1);
      xs.push(px[j] + (px[j + 1] - px[j]) * f);
      ys.push(py[j] + (py[j + 1] - py[j]) * f);
      const V = d[2 * j] + (d[2 * j + 2] - d[2 * j]) * f, P = d[2 * j + 1] + (d[2 * j + 3] - d[2 * j + 1]) * f;
      us.push(uOfT((V * P) / nc));
    }
    ls.push(xs.length);
  }
  xs.push(xs[0]);
  ys.push(ys[0]);
  us.push(us[0]);
  const N = xs.length - 1;
  const c = {
    type, g, nc, eta, Wt, Qin, N, ls,
    xs: Float32Array.from(xs), ys: Float32Array.from(ys), us: Float32Array.from(us),
    hq: lq.map((Q) => (Qin > 0 ? Q / Qin : 0)),
    prog: 0, hidx: 0, age: 0, run: true, out: 0,
    pI: new Float32Array(W * H), pU: new Float32Array(W * H), mask: new Float32Array(W * H), pH: new Float32Array(W * H),
  };
  stampGuide(c);
  glowOf(c);
  fillMask(c);
  return c;
}

function stampGuide(c) {
  const { xs, ys, us, N, pI, pU } = c;
  for (let i = 0; i < N; i++) {
    const x = xs[i], y = ys[i];
    for (let py = max(0, floor(y - 2.5)); py <= min(H - 1, floor(y + 2.5)); py++) {
      const dy = py + 0.5 - y;
      for (let px = max(0, floor(x - 2.5)); px <= min(W - 1, floor(x + 2.5)); px++) {
        const dx = px + 0.5 - x, w = exp(-(dx * dx + dy * dy) / 1.45), p = py * W + px;
        if (w > pI[p]) {
          pI[p] = w;
          pU[p] = us[i];
        }
      }
    }
  }
}

// The enclosed area as coverage 0..1: four sub-scanlines a row, exact along x, then a light blur so it glows past the outline.
function fillMask(c) {
  const { xs, ys, N, mask } = c;
  let y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < N; i++) { y0 = min(y0, ys[i]); y1 = max(y1, ys[i]); }
  const cr = [];
  for (let row = max(0, floor(y0)); row <= min(H - 1, floor(y1)); row++)
    for (let k = 0; k < 4; k++) {
      const yy = row + (k + 0.5) / 4;
      cr.length = 0;
      for (let i = 0; i < N; i++) {
        const ya = ys[i], yb = ys[i + 1];
        if (ya <= yy !== yb <= yy) cr.push(xs[i] + ((yy - ya) / (yb - ya)) * (xs[i + 1] - xs[i]));
      }
      cr.sort((a, b) => a - b);
      for (let j = 0; j + 1 < cr.length; j += 2) {
        const a = cr[j], b = cr[j + 1];
        for (let px = max(0, floor(a)); px <= min(W - 1, floor(b)); px++) mask[row * W + px] += (min(b, px + 1) - max(a, px)) / 4;
      }
    }
  const tmp = new Float32Array(W * H);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) tmp[y * W + x] = 0.5 * mask[y * W + x] + 0.25 * (mask[y * W + max(0, x - 1)] + mask[y * W + min(W - 1, x + 1)]);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) mask[y * W + x] = 0.5 * tmp[y * W + x] + 0.25 * (tmp[max(0, y - 1) * W + x] + tmp[min(H - 1, y + 1) * W + x]);
  }
}

// A soft ribbon of light round the path: its line blurred with a 3-tap kernel at strides 1, 2 and 2.
function glowOf(c) {
  const a = c.pH, tmp = new Float32Array(W * H);
  a.set(c.pI);
  for (const st of [1, 2, 2]) {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) tmp[y * W + x] = 0.5 * a[y * W + x] + 0.25 * (a[y * W + max(0, x - st)] + a[y * W + min(W - 1, x + st)]);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) a[y * W + x] = 0.5 * tmp[y * W + x] + 0.25 * (tmp[max(0, y - st) * W + x] + tmp[min(H - 1, y + st) * W + x]);
  }
}

function headIdx(c, prog) {
  const leg = min(3, floor(prog)), u = prog - leg, p = 0.5 * u + 0.5 * u * u * (3 - 2 * u);
  return c.ls[leg] + p * (c.ls[leg + 1] - c.ls[leg]);
}

function sim(S, d, kn) {
  S.t += d;
  const rate = 0.25 * pow(2, 0.75 * cl(kn[1], 0, 4));
  S.rate = rate;
  S.lnN = 0.3 * dr(S, 4);
  const gt = cl(1.52 + 0.145 * cl(kn[3], -1, 1) + 0.13 * dr(S, 3), 1.28, 1.69);
  S.gam += (gt - S.gam) * (1 - exp(-d / 0.25));
  // ghost memory
  const f = exp(-d / (GTAU * pow(0.71 / rate, 0.35))), gI = S.gI, gU = S.gU;
  for (let i = 0; i < W * H; i++) {
    if (gI[i] < 1e-5) gI[i] = gU[i] = 0;
    else {
      gI[i] *= f;
      gU[i] *= f;
    }
  }
  const amp = 0.24 / pow(rate / 0.71, 0.75);
  let running = false;
  for (let ci = S.cycs.length - 1; ci >= 0; ci--) {
    const c = S.cycs[ci];
    c.age += d;
    if (c.run) {
      running = true;
      c.prog = min(4, c.prog + d * rate);
      const hi = headIdx(c, c.prog);
      for (let k = floor(c.hidx) + 1; k <= floor(hi); k++) deposit(S, c, k, amp);
      c.hidx = hi;
      if (c.prog >= 4) {
        c.run = false;
        S.spawn = 0.1 + 0.3 * random();
      }
    } else {
      c.out += d;
      if (c.out > 2.4) S.cycs.splice(ci, 1);
    }
  }
  if (!running) {
    S.spawn -= d;
    if (S.spawn <= 0) {
      // next loop type at random, never the same twice running
      const wts = [2, 1.2, 1, 1, 1.2, 1];
      let tot = 0;
      for (let i = 0; i < 6; i++) if (i !== S.last) tot += wts[i];
      let r = random() * tot, ty = 0;
      for (let i = 0; i < 6; i++) {
        if (i === S.last) continue;
        if (r < wts[i]) { ty = i; break; }
        r -= wts[i];
      }
      S.last = ty;
      const c = buildCycle(S, kn, ty);
      deposit(S, c, 0, amp);
      S.cycs.push(c);
      if (S.cycs.length > 3) S.cycs.shift();
    }
  }
}

// One path point into the ghost: intensity and the temperature coordinate it carries (colour is chosen at draw time, so Hue acts on it).
function deposit(S, c, k, amp) {
  const x = c.xs[k], y = c.ys[k], u = c.us[k], gI = S.gI, gU = S.gU;
  for (let py = max(0, floor(y - 2.5)); py <= min(H - 1, floor(y + 2.5)); py++) {
    const dy = py + 0.5 - y;
    for (let px = max(0, floor(x - 2.5)); px <= min(W - 1, floor(x + 2.5)); px++) {
      const dx = px + 0.5 - x, w = exp(-(dx * dx + dy * dy) / 1.45) * 0.275 * amp, p = py * W + px;
      gI[p] += w;
      gU[p] += w * u;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  if (!S.warm) {
    // 75 s of engine history first, so the ghosts are already there.
    S.warm = true;
    S.gam = cl(1.52 + 0.145 * cl(kn[3], -1, 1) + 0.13 * dr(S, 3), 1.28, 1.69);
    for (let i = 0; i < 75 * 15; i++) sim(S, 1 / 15, kn);
  }
  sim(S, d, kn);
}

function splat(buf, x, y, r, g, b, a, s2) {
  const R = Math.ceil(2.6 * sqrt(s2));
  for (let py = max(0, floor(y - R)); py <= min(H - 1, floor(y + R)); py++) {
    const dy = py + 0.5 - y;
    for (let px = max(0, floor(x - R)); px <= min(W - 1, floor(x + R)); px++) {
      const dx = px + 0.5 - x, w = exp(-(dx * dx + dy * dy) / (2 * s2)) * a, p = (py * W + px) * 3;
      buf[p] += r * w;
      buf[p + 1] += g * w;
      buf[p + 2] += b * w;
    }
  }
}
const knee = (v) => (v <= 0 ? 0 : v < 0.62 ? v : 0.62 + 0.38 * (1 - exp(-(v - 0.62) / 0.38)));

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const buf = S.buf, lut = S.lut, t = S.t, gam = S.gam, lnN = S.lnN;
  const lut2 = S.lut2;
  buildLUT(lut, S.k[0], STOPS);
  buildLUT(lut2, S.k[0], STOPS2);
  const gold = [lut[184 * 3], lut[184 * 3 + 1], lut[184 * 3 + 2]];
  const blue = [lut[52 * 3], lut[52 * 3 + 1], lut[52 * 3 + 2]];
  const pale = [0, 0, 0];
  hsv2(0.62 + S.k[0], 0.22, 1, pale);

  // Slow swells over the field: plane waves on their own beats (sin(a + b) from a column's sine and cosine and a row's).
  const sx = S.sx, cx = S.cx;
  for (let w = 0; w < NWV; w++) {
    const kx = WV[w][0], om = WV[w][2], p0 = WV[w][3];
    for (let x = 0; x < W; x++) {
      sx[w * W + x] = sin(kx * x + om * t + p0);
      cx[w * W + x] = cos(kx * x + om * t + p0);
    }
  }
  const g2 = gam * gam, nn = exp(lnN), sPh = 0.5 * dr(S, 6), Vg = S.Vg, ush = 0.14 * dr(S, 7);
  for (let x = 0; x < W; x++) Vg[x] = pow(VC[x] / 1.7, gam);
  for (let y = 0; y < H; y++) {
    const lp = LNP[y], cp2 = CP2[y], Pr = PR[y];
    const c1 = RC[y], s1 = RS[y], c2 = RC[H + y], s2 = RS[H + y], c3 = RC[2 * H + y], s3 = RS[2 * H + y], c4 = RC[3 * H + y], s4 = RS[3 * H + y], c5 = RC[4 * H + y], s5 = RS[4 * H + y], c6 = RC[5 * H + y], s6 = RS[5 * H + y];
    for (let x = 0; x < W; x++) {
      const cv2 = CV2[x];
      const w1 = sx[x] * c1 + cx[x] * s1, w2 = sx[W + x] * c2 + cx[W + x] * s2, w3 = sx[2 * W + x] * c3 + cx[2 * W + x] * s3, w4 = sx[3 * W + x] * c4 + cx[3 * W + x] * s4, w5 = sx[4 * W + x] * c5 + cx[4 * W + x] * s5, w6 = sx[5 * W + x] * c6 + cx[5 * W + x] * s6;
      const mod = max(0.15, 1 + 0.38 * w1 + 0.3 * w2 + 0.24 * w3 + 0.22 * w5 + 0.2 * w6);
      const lT = lp + LNV[x] - lnN;
      const uf = cl((lT - LTLO) / LTSPAN + 0.16 * w4 + 0.06 * w1 * w2 + ush, 0, 1);
      const li = ((uf * 255 + 0.5) | 0) * 3;
      // isotherms: lines on equal steps of w = sqrt(T), and the distance to the nearest in LEDs
      const wT = sqrt((Pr * VC[x]) / nn), aI = wT / DW, fa = aI - round(aI);
      const di = (abs(fa) * DW * 2) / (wT * sqrt(cv2 + cp2));
      let ti = di / 2;
      const core = ti < 1 ? (1 - ti * ti) * (1 - ti * ti) : 0;
      ti = di / 5.5;
      const halo = ti < 1 ? (1 - ti * ti) * (1 - ti * ti) : 0;
      const lvl = (FILL0 + FILL1 * (0.5 + 0.5 * cos(6.2832 * fa)) + 0.05 * halo) * mod, lm = 0.35 + 0.65 * mod;
      // adiabats: P (V/1.7)^gamma = const, equal steps of its square root
      const wK = sqrt(Pr * Vg[x]), bA = wK / DK + sPh, fb = bA - round(bA);
      const da = (abs(fb) * DK * 2) / (wK * sqrt(g2 * cv2 + cp2));
      let ta = da / 1.9;
      const ac = ta < 1 ? (1 - ta * ta) * (1 - ta * ta) : 0;
      ta = da / 4.5;
      const ah = ta < 1 ? (1 - ta * ta) * (1 - ta * ta) : 0;
      const al = (0.17 * ac + 0.03 * ah) * lm;
      const p = (y * W + x) * 3;
      buf[p] = lut2[li] * (lvl + core * 0.26 * lm) + pale[0] * al;
      buf[p + 1] = lut2[li + 1] * (lvl + core * 0.26 * lm) + pale[1] * al;
      buf[p + 2] = lut2[li + 2] * (lvl + core * 0.26 * lm) + pale[2] * al;
    }
  }

  // Ghost loops: intensity and mean temperature coordinate per LED.
  const gI = S.gI, gU = S.gU;
  for (let i = 0; i < W * H; i++) {
    const v = gI[i];
    if (v < 0.004) continue;
    // fresh ghosts keep their temperature colour; as they fade they take the mesh palette, because dim gold turns brown
    const li = ((cl(gU[i] / v, 0, 1) * 255 + 0.5) | 0) * 3, a = 0.62 * (1 - exp(-v * 1.3)), mx = 0.4 * sm(0.08, 0.3, v);
    buf[i * 3] += ((lut[li] - lut2[li]) * mx + lut2[li]) * 0.85 * a + 0.15 * a;
    buf[i * 3 + 1] += ((lut[li + 1] - lut2[li + 1]) * mx + lut2[li + 1]) * 0.85 * a + 0.15 * a;
    buf[i * 3 + 2] += ((lut[li + 2] - lut2[li + 2]) * mx + lut2[li + 2]) * 0.85 * a + 0.15 * a;
  }

  for (const c of S.cycs) {
    const fin = sm(0, 0.5, c.age), fout = c.run ? 1 : max(0, 1 - c.out / 2.2);
    const fade = fin * fout * fout;
    // guide path and the work area
    const ramp = c.run ? 0.15 + 0.85 * sm(0.3, 2.6, c.prog) : 1;
    const ae = (0.08 + 0.65 * c.eta) * ramp * fade;
    const fr = 0.5 + 0.5 * gold[0], fg = 0.5 + 0.3 * gold[1], fb2 = 0.5 + 0.2 * gold[2];
    const pI = c.pI, pU = c.pU, mask = c.mask, pH = c.pH;
    for (let i = 0; i < W * H; i++) {
      const m = mask[i], gi = pI[i];
      if (pH[i] > 0.01) {
        const li = ((pU[i] * 255 + 0.5) | 0) * 3, a = pH[i] * 0.17 * fade;
        buf[i * 3] += lut[li] * a;
        buf[i * 3 + 1] += lut[li + 1] * a;
        buf[i * 3 + 2] += lut[li + 2] * a;
      }
      if (m > 0.002) {
        const a = m * ae;
        buf[i * 3] += fr * a;
        buf[i * 3 + 1] += fg * a;
        buf[i * 3 + 2] += fb2 * a;
      }
      if (gi > 0.01) {
        const li = ((pU[i] * 255 + 0.5) | 0) * 3, a = gi * 0.62 * fade;
        buf[i * 3] += (lut[li] * 0.75 + 0.25) * a;
        buf[i * 3 + 1] += (lut[li + 1] * 0.75 + 0.25) * a;
        buf[i * 3 + 2] += (lut[li + 2] * 0.75 + 0.25) * a;
      }
    }
    // heat pulses on the legs that exchange heat
    const hlim = c.run ? c.hidx : c.N;
    const spI = 12 / SP, vI = (13 + 9 * cl(S.rate / 2, 0, 1)) / SP;
    for (let l = 0; l < 4; l++) {
      const hq = c.hq[l];
      if (abs(hq) < 0.04) continue;
      const a0 = c.ls[l], a1 = c.ls[l + 1], cold = hq < 0, str = min(1, 0.45 + 0.7 * abs(hq)) * fade;
      const col = cold ? blue : gold;
      const ph = (t * vI) % spI;
      for (let idx = a0 + ph; idx < a1 - 1; idx += spI) {
        if (idx > hlim) break;
        const fr2 = (idx - a0) / (a1 - a0), env = pow(sin(3.14159 * fr2), 0.6);
        const i0 = floor(idx), f = idx - i0;
        const x = c.xs[i0] + (c.xs[i0 + 1] - c.xs[i0]) * f, y = c.ys[i0] + (c.ys[i0 + 1] - c.ys[i0]) * f;
        const wh = cold ? 0.35 : 0.3;
        splat(buf, x, y, col[0] * (1 - wh) + wh, col[1] * (1 - wh) + wh, col[2] * (1 - wh) + wh, 1.15 * env * str, 1.5);
      }
    }
    // comet and head
    if (c.run || c.out < 0.6) {
      const hk = c.hidx, hf = c.run ? fin : fin * max(0, 1 - c.out / 0.6);
      const tailN = 70;
      for (let j = tailN; j >= 0; j -= 2) {
        const idx = hk - j;
        if (idx < 0) continue;
        const i0 = floor(idx), f = idx - i0, i1 = min(c.N, i0 + 1);
        const x = c.xs[i0] + (c.xs[i1] - c.xs[i0]) * f, y = c.ys[i0] + (c.ys[i1] - c.ys[i0]) * f;
        const li = ((c.us[i0] * 255 + 0.5) | 0) * 3, a = pow(1 - j / (tailN + 1), 1.8) * 0.4 * hf;
        splat(buf, x, y, lut[li] * 0.7 + 0.3, lut[li + 1] * 0.7 + 0.3, lut[li + 2] * 0.7 + 0.3, a, 1.2);
      }
      const i0 = floor(hk), f = hk - i0, i1 = min(c.N, i0 + 1);
      const hx = c.xs[i0] + (c.xs[i1] - c.xs[i0]) * f, hy = c.ys[i0] + (c.ys[i1] - c.ys[i0]) * f;
      const li = ((c.us[i0] * 255 + 0.5) | 0) * 3;
      splat(buf, hx, hy, lut[li] * 0.4 + 0.6, lut[li + 1] * 0.4 + 0.6, lut[li + 2] * 0.4 + 0.6, 0.95 * hf, 1.7);
      splat(buf, hx, hy, lut[li], lut[li + 1], lut[li + 2], 0.4 * hf, 7);
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, round(knee(buf[p]) * 255), round(knee(buf[p + 1]) * 255), round(knee(buf[p + 2]) * 255));
    }
}
