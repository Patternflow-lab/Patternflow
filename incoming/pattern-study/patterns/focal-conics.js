// ===== Patternflow pattern =====
// Title:   Focal Conics
// Family:  liquidcrystal
// Idea:    The texture of a smectic-A liquid-crystal film between crossed polarisers, a close-packed mosaic of focal conic domains, each a fan of curved dark extinction brushes over arcs of Michel-Levy interference colour, bounded by thin bright seams, whose cells drift, grow, shrink and hand territory to their neighbours for ever while the polariser angle turns every brush.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: focal conic domains and the fan texture of smectic liquid crystals (Georges Friedel, 1922, from memory), layers folded into Dupin cyclides round an ellipse and its hyperbola (Charles Dupin, 1822, from memory), the interference colour chart (Auguste Michel-Levy and Alfred Lacroix, 1888), power diagram cells (Franz Aurenhammer, 1987, from memory), pattern round 288
// Round:   288
// ===============================
// @matrix 64x128
// @knobs Retardation=0..1, Polariser=0..2.4, Size=-1..1, Form=-0.6..1
//
// Knob 1: Retardation.
// Knob 2: Polariser.
// Knob 3: Size.
// Knob 4: Form.

const W = 64, H = 128, NS = 84;
const { sin, cos, sqrt, exp, abs, min, max, floor, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const rnd = (a, b) => a + (b - a) * Math.random();

// ---- the Michel-Levy colour of a retardation, from 32 wavelengths and the CIE 1931 fit, as display-referred RGB
const NG = 1201, GST = 2; // 0 to 2400 nm in 2 nm steps
const LUT = new Float32Array(NG * 3);
{
  const NWL = 32, wl = [], wt = new Float64Array(NWL * 3);
  const g = (l, m, a, b) => exp(-0.5 * ((l - m) / (l < m ? a : b)) ** 2);
  for (let n = 0; n < NWL; n++) {
    const l = 400 + (300 * (n + 0.5)) / NWL;
    wl.push(l);
    const x = 1.056 * g(l, 599.8, 37.9, 31) + 0.362 * g(l, 442, 16, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    const y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    const z = 1.217 * g(l, 437, 11.8, 36) + 0.681 * g(l, 459, 26, 13.8);
    wt[n * 3] = 3.2406 * x - 1.5372 * y - 0.4986 * z;
    wt[n * 3 + 1] = -0.9689 * x + 1.8758 * y + 0.0415 * z;
    wt[n * 3 + 2] = 0.0557 * x - 0.204 * y + 1.057 * z;
  }
  for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let n = 0; n < NWL; n++) s += wt[n * 3 + c];
    for (let n = 0; n < NWL; n++) wt[n * 3 + c] /= s;
  }
  for (let j = 0; j < NG; j++) {
    let r = 0, gg = 0, b = 0;
    for (let n = 0; n < NWL; n++) {
      const s = sin((PI * j * GST) / wl[n]), I = s * s;
      r += wt[n * 3] * I; gg += wt[n * 3 + 1] * I; b += wt[n * 3 + 2] * I;
    }
    r = max(0, r); gg = max(0, gg); b = max(0, b);
    // lift the chroma a little, then keep the brightest channel from sinking: the panel shows a pale grey as dull
    const m = (r + gg + b) / 3, ch = 1.5;
    r = max(0, m + (r - m) * ch); gg = max(0, m + (gg - m) * ch); b = max(0, m + (b - m) * ch);
    const mx = max(r, gg, b, 1e-6), lum = Math.pow(mx, 0.45);
    LUT[j * 3] = (r / mx) * lum; LUT[j * 3 + 1] = (gg / mx) * lum; LUT[j * 3 + 2] = (b / mx) * lum;
  }
}

function sizeOf(k3) { return 20 * exp((k3 < 0 ? 0.4 : 0.34) * k3); }

export function setup(params) {
  const f = (n) => new Float32Array(n);
  params.s = {
    t: 0, acc: 0, init: false, k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    x: f(NS), y: f(NS), amp: f(NS), age: f(NS), kind: new Uint8Array(NS),
    sf: f(NS), nu: f(NS), wnu: f(NS), be: f(NS), wbe: f(NS), off: f(NS), uu: f(NS), fk: f(NS),
    g0: f(NS), gA: f(NS), gp: f(NS), gw: f(NS), bw: f(NS), bp: f(NS),
    tw: f(NS), ak: f(NS), d1: f(NS), d2: f(NS), dw1: f(NS), dw2: f(NS), dp1: f(NS), dp2: f(NS), dth: f(NS),
    evT: 2, fastT: 0, flowP: rnd(0, TAU), alP: [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)],
    // per frame, for the LEDs
    na: 0, AX: f(NS), AY: f(NS), AW: f(NS), AI: new Int16Array(NS),
    TW: f(NS), RI: f(NS), AA: f(NS), Cx: f(NS), Cy: f(NS), F2: f(NS), CN: f(NS), SN: f(NS), CD: f(NS), SD: f(NS), H2: f(NS), GB: f(NS), GA: f(NS),
  };
}

const wrapd = (d, P) => (d > P / 2 ? d - P : d < -P / 2 ? d + P : d);

function nLive(S) { let n = 0; for (let i = 0; i < NS; i++) if (S.kind[i] === 1) n++; return n; }

function spawn(S, aged) {
  let i = 0;
  while (i < NS && S.kind[i] !== 0) i++;
  if (i === NS) return;
  // the place farthest from every cell: of 14 tries, the one with the greatest power distance to the nearest
  let bx = 0, by = 0, bd = -1e9;
  const R2 = (0.5 * sqrt(8192 / (0.866 * max(6, nLive(S)))));
  for (let c = 0; c < 14; c++) {
    const px = rnd(0, W), py = rnd(0, H);
    let m = 1e9;
    for (let j = 0; j < NS; j++) {
      if (S.kind[j] === 0) continue;
      const dx = wrapd(px - S.x[j], W), dy = wrapd(py - S.y[j], H);
      const w = (R2 * S.sf[j]) ** 2 * (-4 + 5 * S.amp[j]);
      const d = dx * dx + dy * dy - w;
      if (d < m) m = d;
    }
    if (m > bd) { bd = m; bx = px; by = py; }
  }
  S.x[i] = bx; S.y[i] = by; S.kind[i] = 1; S.amp[i] = aged ? 1 : 0; S.age[i] = aged ? rnd(8, 90) : 0;
  S.sf[i] = rnd(0.82, 1.25);
  S.nu[i] = rnd(0, TAU); S.wnu[i] = (Math.random() < 0.5 ? -1 : 1) * rnd(0.03, 0.1);
  S.be[i] = rnd(0, TAU); S.wbe[i] = (Math.random() < 0.5 ? -1 : 1) * rnd(0.03, 0.09);
  S.off[i] = rnd(0.8, 1.3); S.uu[i] = Math.random(); S.fk[i] = rnd(0.8, 1.2);
  S.g0[i] = rnd(-70, 110); S.gA[i] = rnd(250, 420); S.gp[i] = rnd(0, TAU); S.gw[i] = TAU / rnd(24, 70);
  S.tw[i] = rnd(-0.4, 0.4); S.ak[i] = rnd(0.85, 1.1); S.bw[i] = TAU / rnd(30, 110); S.bp[i] = rnd(0, TAU);
  S.d1[i] = rnd(0.15, 0.45); S.d2[i] = rnd(0.08, 0.3); S.dw1[i] = TAU / rnd(30, 90); S.dw2[i] = TAU / rnd(50, 140);
  S.dp1[i] = rnd(0, TAU); S.dp2[i] = rnd(0, TAU); S.dth[i] = rnd(0, TAU);
}

function kill(S) {
  // of three live cells not newly born, the one that sits smallest goes
  let best = -1, bs = 9;
  for (let c = 0; c < 3; c++) {
    const i = floor(Math.random() * NS);
    if (S.kind[i] !== 1 || S.age[i] < 18) continue;
    if (S.sf[i] < bs) { bs = S.sf[i]; best = i; }
  }
  if (best >= 0) S.kind[best] = 2;
}

function stepSim(S, dt) {
  const t = (S.t += dt);
  const sd = sizeOf(S.ks[2]);
  const target = cl(Math.round(8192 / (0.866 * sd * sd)), 8, NS - 20);
  const nl = nLive(S);
  S.evT -= dt; S.fastT -= dt;
  if (S.fastT <= 0 && nl !== target) {
    const n = min(3, abs(target - nl));
    for (let q = 0; q < n; q++) { if (nl < target) spawn(S, false); else kill(S); }
    S.fastT = 0.12;
  }
  if (S.evT <= 0) {
    // a swap: one small domain is lost and a new one nucleates where there is most room
    kill(S); spawn(S, false);
    S.evT = (80 / max(8, target)) * rnd(0.6, 1.4);
  }
  // a turn of the Size knob makes cells grow and shrink about twice as fast until the count has caught up
  const quick = abs(target - nl) > 3 ? 2.2 : 1;
  const Seff = sqrt(8192 / (0.866 * max(6, nl)));
  const fx = 0.22 * cos(0.0173 * t + S.flowP), fy = 0.3 * sin(0.0131 * t + S.flowP * 1.7);
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    S.age[i] += dt;
    if (S.kind[i] === 1) S.amp[i] = min(1, S.amp[i] + dt * quick / 8);
    else { S.amp[i] -= dt * quick / 7; if (S.amp[i] <= 0) { S.kind[i] = 0; S.amp[i] = 0; continue; } }
    S.nu[i] += S.wnu[i] * dt; S.be[i] += S.wbe[i] * dt;
    const a = S.d1[i] * sin(S.dw1[i] * t + S.dp1[i]), b = S.d2[i] * sin(S.dw2[i] * t + S.dp2[i]);
    const c = cos(S.dth[i]), s = sin(S.dth[i]);
    S.x[i] += (a * c - b * s + fx) * dt; S.y[i] += (a * s + b * c + fy) * dt;
  }
  // soft repulsion between cells that sit closer than a hexagonal lattice would put them
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    for (let j = i + 1; j < NS; j++) {
      if (S.kind[j] === 0) continue;
      let dx = wrapd(S.x[j] - S.x[i], W), dy = wrapd(S.y[j] - S.y[i], H);
      const d2 = dx * dx + dy * dy, D0 = 0.97 * Seff * 0.5 * (S.sf[i] + S.sf[j]);
      if (d2 >= D0 * D0 || d2 < 1e-6) continue;
      const d = sqrt(d2), push = (D0 - d) * 0.9 * dt * min(S.amp[i], S.amp[j]) * 0.5 / d;
      S.x[i] -= dx * push; S.y[i] -= dy * push; S.x[j] += dx * push; S.y[j] += dy * push;
    }
  }
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    if (S.x[i] < 0) S.x[i] += W; else if (S.x[i] >= W) S.x[i] -= W;
    if (S.y[i] < 0) S.y[i] += H; else if (S.y[i] >= H) S.y[i] -= H;
  }
}

function smoothKnobs(S, dt, jump) {
  for (let i = 0; i < 4; i++) {
    const tc = i === 2 ? 0.5 : 0.3;
    S.ks[i] += (S.k[i] - S.ks[i]) * (jump ? 1 : 1 - exp(-dt / tc));
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) S.k[i] = Number.isFinite(kv[i]) ? kv[i] : S.k[i];
  dt = cl(dt || 0, 0, 0.25);
  if (!S.init) {
    S.init = true;
    smoothKnobs(S, 0, true);
    const sd = sizeOf(S.ks[2]), n = cl(Math.round(8192 / (0.866 * sd * sd)), 8, NS - 20);
    for (let i = 0; i < n; i++) spawn(S, true);
    S.evT = 2;
    for (let i = 0; i < 900; i++) stepSim(S, 1 / 15);
  }
  smoothKnobs(S, dt, false);
  S.acc += dt;
  let n = 0;
  while (S.acc >= 1 / 30 && n < 8) { stepSim(S, 1 / 30); S.acc -= 1 / 30; n++; }
  if (S.acc > 1 / 30) S.acc = 0;
}

export function draw(display, params) {
  if (!params.s) setup(params);
  const S = params.s;
  if (!S.init) update(0, { knobValues: S.k }, params);
  const t = S.t, ks = S.ks;
  // second-order colours (green, pink) are brighter than first-order ones, so the gain comes down as the tint goes up
  const GAIN = 0.66 * (1 - 0.2 * cl(ks[0], 0, 1));
  const Goff = 215 + 800 * cl(ks[0], 0, 1);
  const share = cl((ks[3] + 0.6) / 1.6, 0, 1) * 1.24 - 0.12;
  const alpha = ks[1] + 0.22 * sin(0.043 * t + S.alP[0]) + 0.14 * sin(0.0171 * t + S.alP[1]) + 0.08 * sin(0.0093 * t + S.alP[2]);
  const nl = max(6, nLive(S));
  const Seff = sqrt(8192 / (0.866 * nl));
  const AX = S.AX, AY = S.AY, AW = S.AW, AI = S.AI;
  let na = 0;
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    const R = 0.5 * Seff * S.sf[i];
    const a = S.amp[i], e = a * a * (3 - 2 * a);
    const E = sm(S.uu[i] - 0.12, S.uu[i] + 0.12, share);
    const O = (1 - E) * S.off[i] * R, be = S.be[i];
    const f = E * 0.66 * R * S.fk[i];
    const q = na++;
    AX[q] = S.x[i]; AY[q] = S.y[i]; AI[q] = i;
    AW[q] = R * R * (-4 + 5 * e) * (1 + 0.3 * sin(S.bw[i] * t + S.bp[i]));
    S.Cx[q] = O * cos(be); S.Cy[q] = O * sin(be); S.F2[q] = f * f;
    const nu = S.nu[i];
    S.CN[q] = cos(nu); S.SN[q] = sin(nu);
    S.CD[q] = cos(2 * nu - 2 * alpha); S.SD[q] = sin(2 * nu - 2 * alpha);
    S.AA[q] = sqrt(f * f + (E * 0.3 * R * R * S.fk[i] + (1 - E) * (max(0.5 * R, O * S.ak[i]) ** 2))); S.H2[q] = 0.8 * R; S.RI[q] = 1 / R; S.TW[q] = 2 * S.tw[i] * (1 - 0.5 * E);
    S.GB[q] = Goff + S.g0[i] + 45 * sin(S.gw[i] * t + S.gp[i]);
    S.GA[q] = S.gA[i];
  }
  const { Cx, Cy, F2, CN, SN, CD, SD, H2, GB, GA, TW, RI, AA } = S;
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      let m1 = 1e9, m2 = 1e9, i1 = 0, i2 = 0;
      for (let q = 0; q < na; q++) {
        let dx = px - AX[q], dy = py - AY[q];
        if (dx > 32) dx -= 64; else if (dx < -32) dx += 64;
        if (dy > 64) dy -= 128; else if (dy < -64) dy += 128;
        const d = dx * dx + dy * dy - AW[q];
        if (d < m1) { m2 = m1; i2 = i1; m1 = d; i1 = q; } else if (d < m2) { m2 = d; i2 = q; }
      }
      let dx = px - AX[i1], dy = py - AY[i1];
      if (dx > 32) dx -= 64; else if (dx < -32) dx += 64;
      if (dy > 64) dy -= 128; else if (dy < -64) dy += 128;
      let ex = AX[i2] - AX[i1], ey = AY[i2] - AY[i1];
      if (ex > 32) ex -= 64; else if (ex < -32) ex += 64;
      if (ey > 64) ey -= 128; else if (ey < -64) ey += 128;
      const db = (m2 - m1) / (2 * sqrt(ex * ex + ey * ey) + 1e-6);
      const ox = dx - Cx[i1], oy = dy - Cy[i1];
      const xr = ox * CN[i1] + oy * SN[i1], yr = -ox * SN[i1] + oy * CN[i1];
      const wr = xr * xr - yr * yr - F2[i1], wi = 2 * xr * yr;
      const mag = sqrt(wr * wr + wi * wi);
      const u = sqrt(mag), rho = sqrt(0.5 * (xr * xr + yr * yr + F2[i1] + mag)), tb = TW[i1] * u * RI[i1];
      const cb = cos(tb), sb = sin(tb);
      const cd = CD[i1] * cb - SD[i1] * sb, sd = SD[i1] * cb + CD[i1] * sb;
      const s = (wi * cd + wr * sd) / (mag + 1e-4);
      const I = sm(0.03, 0.42, s * s * mag / (mag + 3)) * sm(0.3, 2.2, u);
      const dr = rho - AA[i1];
      const G = GB[i1] + GA[i1] * u / (u + H2[i1]) + 70 * sm(-1.6, 1.6, dr);
      const li = min(NG - 1, max(0, ((G < 300 ? 300 - (300 - G) * 0.3 : G) / GST + 0.5) | 0)) * 3;
      const rim = GAIN * (0.82 + 0.18 * sm(0, 4, db));
      let r = LUT[li] * I * rim, g = LUT[li + 1] * I * rim, b = LUT[li + 2] * I * rim;
      const ln = 0.3 * exp(-(dr * dr) / 1.3) * sm(0, 2, db);
      r += (GAIN - r) * ln * LUT[li]; g += (GAIN - g) * ln * LUT[li + 1]; b += (GAIN - b) * ln * LUT[li + 2];
      const bl = 0.85 * exp(-(db * db) / 0.7);
      r = r + (0.5 + 0.3 * LUT[li] - r) * bl; g = g + (0.5 + 0.3 * LUT[li + 1] - g) * bl; b = b + (0.5 + 0.3 * LUT[li + 2] - b) * bl;
      display.setPixel(x, y, (cl(r, 0, 1) * 255 + 0.5) | 0, (cl(g, 0, 1) * 255 + 0.5) | 0, (cl(b, 0, 1) * 255 + 0.5) | 0);
    }
  }
}
