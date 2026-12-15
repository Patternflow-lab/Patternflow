// ===== Patternflow pattern =====
// Title:   Van Allen Belts
// Family:  radiationbelt
// Idea:    A cut through Earth's dipole field turned so its axis runs across the panel, a small dark Earth at the centre and the field-line shells arching above and below it, where an amber inner belt of protons and a cyan-to-violet outer belt of electrons glow thick at the equator and thin toward the poles, with a dark slot between them, while storms fill the shells, push the outer belt in toward the planet and scour the slot clean again.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the radiation belts found by Explorer 1 and 3 (James Van Allen and colleagues, 1958, from memory), radial diffusion of phase-space density with the Kp-dependent D_LL (Brautigam and Albert, 2000, from memory), the plasmapause at L = 5.6 - 0.46 Kp (Carpenter and Anderson, 1992, from memory), hiss loss that carves the slot (Lyons, Thorne and Kennel, 1972, from memory), original drawing, pattern round 288
// Round:   288
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Storms=0.4..3, Diffusion=-1..1, Plasmapause=-1..1
//
// Knob 1: Hue. Turns the belt palette once round the wheel. At 0 the protons are amber and the electrons run from cyan at the inner edge of the outer belt to violet at its outer edge.
// Knob 2: Storms. 0.4 to 3, opening at 2. How active the sun is: the Kp the sky idles at, how often a storm comes and how hard it hits. A storm comes about every 11 model days at 0.4 (the belts stay thin and dim), every 2.2 at the opening and every 1.5 at 3, when the plasmapause is pressed in toward L = 2.5 more often than not and the outer belt is thick and bright.
// Knob 3: Diffusion. -1 to 1, opening at 0. D0, the strength of the radial diffusion, from 0.01 at -1 to 1 at 0 to 100 at 1. Low and the electrons a storm injects stay out near the boundary and the outer belt is a pale thin shell; high and they pour inward through L = 4 and 3 within a model day and crowd against the slot.
// Knob 4: Plasmapause. -1 to 1, opening at 0.06. Moves the plasmapause 1.6 L in or out from where Kp puts it. Low and the cold plasma ends close to the planet, hiss covers little, and the outer belt reaches in over the slot toward the amber; high and hiss scours everything inside L = 6 and only a pale shell is left far out.
//
// The model. f(L, t) is the phase-space density of trapped particles on the drift shell L, and it obeys radial diffusion with loss and a source,
//   df/dt = L^2 d/dL( D_LL L^-2 df/dL ) - f / tau(L, t) + S,
// with D_LL = D0 x 10^(0.506 Kp - 9.325) x L^10 per day, the form of Brautigam and Albert. D_LL grows as L^10 and by 3.2 with every unit of Kp, so on a quiet day an electron takes months to move from L = 6 to L = 5 and in a Kp 6 storm about an hour: diffusion is all or nothing, and the storms shape the belts. The equation is solved on 96 cells from L = 1.1 to 7.1, implicitly (backward Euler and a tridiagonal solve, because D_LL L^8 is stiff). f is 0 at the atmosphere (L = 1.1) and is set to a boundary value at L = 7.1.
// Electrons. The boundary value follows the storm: f_b = 0.02 + 0.12 max(0, Ki - 2.8)^1.6, with Ki the Kp lagged by 0.6 day, so the injection peaks as the storm is passing. The loss rate is 1/4 per day everywhere, plus 2 per day inside the plasmapause (hiss), at L_pp = 5.6 - 0.46 Kp* + 1.6 K4, where Kp* is the largest recent Kp and leaks back down with a 2 day time constant, so the plasmasphere erodes at once and refills over days. Outside L_mp = 7 - 0.3 Kp the magnetopause has come in past the drift shell and takes electrons in half a day (shadowing). A storm therefore erodes L_pp inward, diffusion carries the new electrons across the slot, and as L_pp moves back out the hiss scours the slot clean from the inside.
// Protons. The same equation with a steady D_LL twenty times smaller than the electrons' at Kp 3. The source is the decay of cosmic-ray albedo neutrons, a Gaussian at L = 1.75 (width 0.38) that breathes by a few tens of percent over a few hundred model days. Loss is two years inside L = 2.3, a few weeks at the atmosphere (L < 1.4) and 12 days beyond L = 2.8. A Kp above 6.2 also adds protons at L = 2.7 (a slot belt, as in March 1991, from memory). So the inner belt is steady and warm, and only a long run of strong storms leaves a trace of amber in the slot.
// Kp. An Ornstein-Uhlenbeck excursion (time constant 0.7 day, spread 0.55, idling at 0.5 + 0.5 K2/2) plus storms. A storm clock runs at 0.45 K2/2 a day and a storm comes each time it runs out, after a gamma-distributed wait of shape 4, so they are irregular and never on a beat. A storm rises over 0.3 day to a peak of 3 to 8 Kp and decays with a time constant of 1.3 days.
// Clock. One model day is 20 s. The first update runs 45 model days from the knob values before the first frame, with one storm set 2.5 days before the end and no other, so the picture opens in a recovery with the belts filled, the slot opening and the next storm still to come.
// Geometry. A dipole line is r = L cos^2(lambda) in Earth radii, so a point lambda from the equator of shell L sits L cos^3(lambda) from the axis and L cos^2(lambda) sin(lambda) along it. Every pixel is turned back into (L, lambda) with L = r^3 / rho^2 (rho the distance from the axis), so the shells are exact: the equator is the vertical centre line, an Earth radius is 9.4 LEDs, and the L = 6.5 shell reaches 61 LEDs from the centre and 23 sideways at its widest. The top and the bottom are the two sides of the planet, 180 degrees of longitude apart.
//
// Not in the model, drawn for the eye: the belts' brightness is the logarithm of f (2.6 decades for electrons, 1.1 for protons), with electrons taken out of the inner belt's L and faded out toward the boundary; the profile along a line, cos^m(lambda) with m = 3.4 for electrons and 2.2 for protons, standing for the pitch-angle distribution; the colour of an electron by L; the nine bright field lines (L = 1.4 to 6.2 in steps of 0.6), 2 to 3 LEDs thick, faded where shells crowd closer than 3 LEDs, with the glow held to the lines so the gaps stay dark; the pale plasmapause line; the radial slide of the glow on each side, 1 to 2 LEDs (four ULF waves of 19 to 77 s, stronger in a storm); six drift echoes, swells of brightness that run along L at their own speeds and differ between the two sides; ten long plane waves of faint light drifting over the navy ground; the star specks; Earth's dark disc, limb and lit top; the 34 glints, each on its own shell, bouncing between mirror latitudes at a rate that slows with L and swelling and fading as they drift in longitude; the tone curve; the hue turn.

const W = 64, H = 128, N = W * H, CX = 31.5, CY = 63.5;
const { floor, exp, log, log10, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const RE = 9.4;                       // LEDs per Earth radius
const NL = 96, LMIN = 1.1, LMAX = 7.1, DL = (LMAX - LMIN) / NL;
const DAY = 20;                       // seconds of the panel per model day
const PRE = 45;                       // model days run before the first frame
const LK = [1.4, 2.0, 2.6, 3.2, 3.8, 4.4, 5.0, 5.6, 6.2];   // the field lines that are drawn
const NK = LK.length;
const NG = 34, NS = 30, NW = 6, NH = 10;               // glints and star specks

const Lc = new Float64Array(NL), L8 = new Float64Array(NL + 1);
for (let i = 0; i < NL; i++) Lc[i] = LMIN + (i + 0.5) * DL;
for (let i = 0; i <= NL; i++) L8[i] = pow(LMIN + i * DL, 8);
const ta = new Float64Array(NL), tb = new Float64Array(NL), tc = new Float64Array(NL), td = new Float64Array(NL), tp = new Float64Array(NL);

// one backward-Euler step of df/dt = L^2 d/dL(c L^8 df/dL) - lam f + src, f = 0 below, fb above
function diffuse(f, c0, lam, src, fb, dt) {
  for (let i = 0; i < NL; i++) {
    const k = (dt * Lc[i] * Lc[i]) / (DL * DL), qd = c0 * L8[i], qu = c0 * L8[i + 1];
    ta[i] = -k * qd; tc[i] = -k * qu; tb[i] = 1 + dt * lam[i] + k * (qd + qu);
    td[i] = f[i] + dt * src[i];
  }
  td[NL - 1] -= tc[NL - 1] * fb;
  tp[0] = tc[0] / tb[0]; td[0] /= tb[0];
  for (let i = 1; i < NL; i++) {
    const m = tb[i] - ta[i] * tp[i - 1];
    tp[i] = tc[i] / m; td[i] = (td[i] - ta[i] * td[i - 1]) / m;
  }
  f[NL - 1] = td[NL - 1];
  for (let i = NL - 2; i >= 0; i--) f[i] = td[i] - tp[i] * f[i + 1];
}

function gauss() {
  return sqrt(-2 * log(1 - Math.random() * 0.999999)) * cos(TAU * Math.random());
}

export function setup(params) {
  const S = {
    t: 0, first: true, k: null, acc: 0,
    hue: 0, A: 1, D0: 1, pp: 0.07,
    x: 1, kp: 1, ki: 1, kps: 1, storms: [], nextStorm: 1, slow: 0, lpp: 4.7, lmp: 6.4,
    fe: new Float64Array(NL), fp: new Float64Array(NL),
    lamE: new Float64Array(NL), lamP: new Float64Array(NL), srcE: new Float64Array(NL), srcP: new Float64Array(NL),
    gE: new Float32Array(NL + 1), gP: new Float32Array(NL + 1),
    ceR: new Float32Array(2 * (NL + 1)), ceG: new Float32Array(2 * (NL + 1)), ceB: new Float32Array(2 * (NL + 1)),
    lE: new Float32Array(2 * NK), lP: new Float32Array(2 * NK), lR: new Float32Array(2 * NK), lG: new Float32Array(2 * NK), lB: new Float32Array(2 * NK), lS: new Float32Array(2 * NK),
    dl: new Float64Array(2), me: new Float32Array(2 * (NL + 1)),
    buf: new Float32Array(N * 3),
    pKind: new Uint8Array(N), pL: new Float32Array(N), pWE: new Float32Array(N), pWP: new Float32Array(N),
    pK: new Int8Array(N), pD0: new Float32Array(N), pD1: new Float32Array(N), pFade: new Float32Array(N),
    pR: new Float32Array(N), pBase: new Float32Array(N), pG: new Float32Array(N),
  };
  // every pixel back into dipole coordinates
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, z = (x - CX) / RE, rho = abs(y - CY) / RE, r = sqrt(z * z + rho * rho);
    S.pR[p] = r;
    S.pBase[p] = 0.85 + 0.3 * exp(-r / 3);
    if (r < 1) { S.pKind[p] = 2; continue; }
    const L = (r * r * r) / max(rho * rho, 1e-6), c = rho / r;
    if (L >= LMAX - 0.02) { S.pKind[p] = 0; continue; }
    S.pKind[p] = 1;
    S.pL[p] = L;
    S.pWE[p] = pow(c, 3.4); S.pWP[p] = pow(c, 2.2);
    // the gradient of L per LED, in the plane: dL/drho and dL/dz
    const dLr = (3 - 2 / (c * c)) / c, dLz = (3 * abs(z)) / (r * c * c), g = sqrt(dLr * dLr + dLz * dLz) / RE;
    let k = -1;
    while (k + 1 < NK && LK[k + 1] <= L) k++;
    S.pK[p] = k; S.pG[p] = g;
    S.pD0[p] = k >= 0 ? (L - LK[k]) / g : 99;
    S.pD1[p] = k + 1 < NK ? (LK[k + 1] - L) / g : 99;
    // shells crowd together toward the poles: fade the lines where they are closer than 3 LEDs
    const sp = 0.6 / g;
    S.pFade[p] = sm(1.8, 3.4, sp);
  }
  // star specks: 2 x 2 LEDs, only where there is no belt
  S.stars = [];
  for (let n = 0; n < 400 && S.stars.length < NS; n++) {
    const sx = 1 + floor(Math.random() * (W - 2)), sy = 1 + floor(Math.random() * (H - 2));
    if (S.pKind[sy * W + sx] !== 0 || S.pKind[(sy - 1) * W + sx - 1] !== 0) continue;
    let ok = true;
    for (const o of S.stars) if (abs(o.x - sx) < 5 && abs(o.y - sy) < 5) ok = false;
    if (ok) S.stars.push({ x: sx, y: sy, w: 0.05 + 0.1 * Math.random(), ph: TAU * Math.random(), b: 0.5 + 0.5 * Math.random() });
  }
  // glints: each rides its own shell
  S.gl = [];
  for (let n = 0; n < NG; n++) {
    const L = mx(1.35, 6.4, (n + Math.random()) / NG), l0 = Math.acos(1 / sqrt(L));
    S.gl.push({
      L, lm: l0 * mx(0.35, 0.9, Math.random()), side: Math.random() < 0.5 ? 1 : -1,
      ph: TAU * Math.random(), pd: TAU * Math.random(),
      wb: TAU / (0.9 + 0.55 * L) * mx(0.85, 1.15, Math.random()), wd: TAU / (80 / L) * mx(0.8, 1.2, Math.random()),
    });
  }
  // ULF waves: the belts' glow slides in and out along L, the top and the bottom moving together or against each other
  S.ulf = [{ m: 1, w: TAU / 31, ps: TAU * Math.random(), a: 0.5 }, { m: 1, w: TAU / 53, ps: TAU * Math.random(), a: 0.35 }, { m: 2, w: TAU / 77, ps: TAU * Math.random(), a: 0.3 }, { m: 1, w: TAU / 19, ps: TAU * Math.random(), a: 0.15 }];
  // the ground: long plane waves of faint light drifting over the dark
  S.hz = [];
  for (let j = 0; j < NH; j++) {
    const th = TAU * Math.random(), lam = mx(24, 60, Math.random()), sp = mx(1.3, 3.0, Math.random()) * (Math.random() < 0.5 ? -1 : 1);
    const kx = (TAU / lam) * cos(th), ky = (TAU / lam) * sin(th), sx = new Float32Array(W), cx = new Float32Array(W);
    for (let x = 0; x < W; x++) { sx[x] = sin(kx * x); cx[x] = cos(kx * x); }
    S.hz.push({ ky, om: (TAU / lam) * sp, ph: TAU * Math.random(), sx, cx, sy: new Float32Array(H), cy: new Float32Array(H) });
  }
  S.hrow = new Float32Array(H);
  // drift echoes: swells of brightness that run along L at their own speeds, different on the two sides
  S.wv = [];
  for (let j = 0; j < NW; j++) {
    S.wv.push({ k: mx(2.6, 6.2, Math.random()), w: TAU / mx(8, 26, Math.random()) * (Math.random() < 0.5 ? -1 : 1), a: mx(0.18, 0.3, Math.random()), p0: TAU * Math.random(), p1: TAU * Math.random() });
  }
  params.s = S;
}

function kpStep(S, dd) {
  const A = S.A;
  S.x += (0.5 + 0.5 * A - S.x) * (dd / 0.7) + 0.55 * sqrt((2 * dd) / 0.7) * gauss();
  // the storm clock runs at 0.45 A a day and a storm comes every time it has run out, after a gamma-distributed wait of mean 1 and shape 4
  S.nextStorm -= 0.45 * A * dd;
  if (S.nextStorm <= 0) {
    S.storms.push({ age: 0, pk: 3 + 1.2 * -log(1 - Math.random() * 0.999) });
    S.nextStorm = (-log(1 - Math.random() * 0.999) - log(1 - Math.random() * 0.999) - log(1 - Math.random() * 0.999) - log(1 - Math.random() * 0.999)) / 4;
  }
  let st = 0;
  for (let j = S.storms.length - 1; j >= 0; j--) {
    const s = S.storms[j];
    s.age += dd;
    if (s.age > 14) { S.storms.splice(j, 1); continue; }
    st += s.pk * 1.8 * (1 - exp(-s.age / 0.3)) * exp(-s.age / 1.3);
  }
  S.kp += (cl(max(0, S.x) + st + 1.3 * (A - 1), 0, 9) - S.kp) * min(1, dd / 0.1);
  const kp = S.kp;
  S.ki += (kp - S.ki) * min(1, dd / 0.6);
  S.kps = kp >= S.kps ? kp : S.kps + (kp - S.kps) * min(1, dd / 2);
  S.slow += -S.slow * (dd / 150) + sqrt((2 * dd) / 150) * gauss();
}

function modelStep(S, dd) {
  kpStep(S, dd);
  const kp = S.kp, cb = pow(10, 0.506 * kp - 9.325), c0 = S.D0 * cb;
  const lpp = cl(5.6 - 0.46 * S.kps + S.pp, 1.5, 6.4), lmp = cl(7 - 0.3 * kp, 4, 7);
  S.lpp = lpp; S.lmp = lmp;
  const fb = 0.02 + 0.12 * pow(max(0, S.ki - 2.8), 1.6);
  const big = max(0, S.ki - 6.2);
  for (let i = 0; i < NL; i++) {
    const L = Lc[i];
    S.lamE[i] = 0.25 + 2 * (1 - sm(lpp - 0.25, lpp + 0.25, L)) + 2 * sm(lmp - 0.2, lmp + 0.2, L);
    S.lamP[i] = 1 / 700 + sm(1.5, 1.2, L) / 25 + sm(2.3, 2.8, L) / 12;
    const g = (L - 1.75) / 0.38, h = (L - 2.7) / 0.25;
    S.srcP[i] = (exp(-g * g) * (1 + 0.3 * cl(S.slow, -1.5, 1.5))) / 700 + 0.012 * big * exp(-h * h);
  }
  diffuse(S.fe, c0, S.lamE, S.srcE, fb, dd);
  diffuse(S.fp, 0.05 * pow(10, 0.506 * 3 - 9.325), S.lamP, S.srcP, 0, dd);
}

function applyKnobs(S, jump, d) {
  const K = S.k, a = jump ? 1 : 1 - exp(-d / 0.4);
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.25));
  S.A += (cl(K[1], 0.4, 3) / 2 - S.A) * a;
  S.D0 += (pow(10, 2 * cl(K[2], -1, 1)) - S.D0) * a;
  S.pp += (1.6 * cl(K[3], -1, 1) - S.pp) * a;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  if (S.first) {
    S.first = false;
    applyKnobs(S, true, 0);
    S.x = 0.5 + 0.5 * S.A; S.kps = S.ki = S.kp = S.x;
    for (let i = 0; i < NL; i++) { S.fe[i] = 0.02 * sm(1.5, 3.5, Lc[i]); S.fp[i] = exp(-(((Lc[i] - 1.75) / 0.38) ** 2)); }
    // one storm is set to arrive 4 model days before the first frame, and no other until the first frame, so the picture opens in the recovery
    const n0 = floor((PRE - 2.5) / 0.01);
    for (let n = 0; n < PRE / 0.01; n++) {
      if (n === n0) { S.storms.length = 0; S.storms.push({ age: 0, pk: 3.2 + 1.5 * S.A * (0.6 + 0.8 * Math.random()) }); S.nextStorm = 0.45 * S.A * (3 + 0.8 * Math.random()); }
      modelStep(S, 0.01);
    }
  } else applyKnobs(S, false, d);
  S.t += d;
  modelStep(S, d / DAY);
}

const _c = [0, 0, 0];
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  _c[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  _c[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  _c[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

const lvE = (f, L) => cl((log10(f + 1e-7) + 3.4) / 3.4, 0, 1) * (1 - sm(6.1, 6.95, L)) * sm(2.2, 2.9, L);
const lvP = (f) => cl((log10(f + 1e-7) + 1.1) / 1.1, 0, 1);

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, hue = S.hue, buf = S.buf;
  const { gE, gP, ceR, ceG, ceB, pKind, pL, pWE, pWP, pK, pD0, pD1, pFade, pR, pBase, pG, lE, lP, lR, lG, lB, lS, dl } = S;
  // levels per cell, the drift echoes, and the colour of each cell on each side: a swell of brightness is also a swell of hue
  for (let i = 0; i < NL; i++) { gE[i] = lvE(S.fe[i], Lc[i]); gP[i] = lvP(S.fp[i]); }
  gE[NL] = gE[NL - 1]; gP[NL] = gP[NL - 1];
  const me = S.me;
  for (let sd = 0; sd < 2; sd++) {
    for (let i = 0; i <= NL; i++) {
      const L = Lc[i < NL ? i : NL - 1];
      let v = 1;
      for (let j = 0; j < NW; j++) { const w = S.wv[j]; v += w.a * cos(w.k * L - w.w * t + (sd ? w.p1 : w.p0)); }
      v = me[sd * (NL + 1) + i] = cl(v, 0.45, 1.35);
      hsv(0.5 + 0.25 * sm(3.2, 6.4, L) + hue + 0.12 * (v - 1), 0.95 - 0.22 * gE[i] * gE[i], 1);
      ceR[sd * (NL + 1) + i] = _c[0]; ceG[sd * (NL + 1) + i] = _c[1]; ceB[sd * (NL + 1) + i] = _c[2];
    }
  }
  hsv(0.105 + hue, 0.88, 1);
  const pr = _c[0], pg = _c[1], pb = _c[2];
  hsv(0.55 + hue, 0.3, 1);
  const ppR = _c[0], ppG = _c[1], ppB = _c[2];
  // the radial slide of each half, in L: the waves are stronger while the sun is stormy
  const amp = 0.1 + 0.12 * sm(0, 5, S.ki);
  for (let sd = 0; sd < 2; sd++) {
    let d = 0;
    for (const u of S.ulf) d += u.a * cos(u.w * t + u.ps + (sd ? u.m * PI : 0));
    dl[sd] = amp * d;
    for (let k = 0; k < NK; k++) {
      const u = (LK[k] - dl[sd] - LMIN) / DL - 0.5, i0 = cl(floor(u), 0, NL - 2), f = cl(u - i0, 0, 1), q = sd * NK + k;
      lE[q] = pow(mx(gE[i0], gE[i0 + 1], f), 0.9) * mx(me[sd * (NL + 1) + i0], me[sd * (NL + 1) + i0 + 1], f); lP[q] = pow(mx(gP[i0], gP[i0 + 1], f), 2.2);
      const j = f > 0.5 ? i0 + 1 : i0;
      lR[q] = ceR[sd * (NL + 1) + j]; lG[q] = ceG[sd * (NL + 1) + j]; lB[q] = ceB[sd * (NL + 1) + j];
      lS[q] = 0.8 + 0.45 * max(lE[q], lP[q]);
    }
  }
  for (const h of S.hz) {
    for (let y = 0; y < H; y++) { const a = h.ky * y - h.om * t + h.ph; h.sy[y] = sin(a); h.cy[y] = cos(a); }
  }
  for (let y = 0; y < H; y++) {
    const sd = y < CY ? 0 : 1, dsd = dl[sd], ko = sd * NK;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3, kind = pKind[p];
      let hz = 0;
      for (let j = 0; j < NH; j++) { const h = S.hz[j]; hz += h.sx[x] * h.cy[y] + h.cx[x] * h.sy[y]; }
      hz = 0.5 + 0.5 * Math.tanh(hz * 0.36);
      const gnd = pBase[p] * (0.84 + 1.2 * hz);
      let R = 0.03 * gnd, G = 0.036 * gnd, B = 0.118 * gnd + 0.05 * hz * hz;
      if (kind === 1) {
        const L = pL[p], u = (L - dsd - LMIN) / DL - 0.5, i = cl(floor(u), 0, NL - 2), f = cl(u - i, 0, 1), j = f > 0.5 ? i + 1 : i;
        const e = mx(gE[i], gE[i + 1], f), q = mx(gP[i], gP[i + 1], f), we = pWE[p], wp = pWP[p];
        const fd = pFade[p], dm = pD0[p] < pD1[p] ? pD0[p] : pD1[p], rg = 1 + fd * (exp(-(dm * dm) / 11.5) - 1);
        const ge = pow(e, 1.2) * we * 0.4 * (0.35 + 0.65 * rg) * mx(me[sd * (NL + 1) + i], me[sd * (NL + 1) + i + 1], f), gq = pow(q, 2.8) * wp * 0.5 * (0.6 + 0.4 * rg);
        const at = (1 - cl(gq * 4, 0, 1)) * (1 - 0.6 * cl(ge * 3, 0, 1));
        const cj = sd * (NL + 1) + j;
        R = R * at + ceR[cj] * ge + pr * gq; G = G * at + ceG[cj] * ge + pg * gq; B = B * at + ceB[cj] * ge + pb * gq;
        // field lines
        const k = pK[p];
        if (fd > 0) {
          for (let s = 0; s < 2; s++) {
            const kk = k + s, d = s ? pD1[p] : pD0[p];
            if (kk < 0 || kk >= NK) continue;
            const sg = lS[ko + kk];
            if (d > 3.2 * sg) continue;
            const w = exp((-d * d) / (2 * sg * sg)) * fd, le = lE[ko + kk] * we, lq = lP[ko + kk] * wp;
            R += w * (0.07 * at + lR[ko + kk] * le * 0.9 + pr * lq * 0.9);
            G += w * (0.09 * at + lG[ko + kk] * le * 0.9 + pg * lq * 0.9);
            B += w * (0.24 * at + lB[ko + kk] * le * 0.9 + pb * lq * 0.9);
          }
        }
        // the plasmapause, a pale shell where the hiss begins
        const dp = (L - S.lpp) / pG[p];
        if (dp < 3 && dp > -3) {
          const w = exp(-dp * dp / 2) * fd * wp * 0.3;
          R += w * ppR; G += w * ppG; B += w * ppB;
        }
      } else if (kind === 2) {
        R = 0.006; G = 0.01; B = 0.04;
      }
      buf[o] = R; buf[o + 1] = G; buf[o + 2] = B;
    }
  }
  // Earth: a dark disc, a thin soft limb, a lit top
  for (let y = 40; y < 88; y++) for (let x = 14; x < 50; x++) {
    const p = y * W + x, o = p * 3, r = pR[p], dy = (y - CY) / RE;
    const limb = exp(-(((r - 0.99) / 0.085) ** 2)) * (0.12 + 0.88 * sm(-0.3, 1, -dy));
    const lit = r < 1 ? 0.12 * sm(-0.2, 0.9, -dy / max(r, 0.2)) * (1 - 0.5 * r * r) : 0;
    buf[o] += 0.1 * limb + 0.2 * lit; buf[o + 1] += 0.32 * limb + 0.5 * lit; buf[o + 2] += 0.7 * limb + lit;
  }
  // star specks
  for (const s of S.stars) {
    const v = (0.55 + 0.45 * sin(t * s.w + s.ph)) * s.b * 0.22;
    for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) {
      const o = ((s.y + dy) * W + s.x + dx) * 3;
      buf[o] += 0.35 * v; buf[o + 1] += 0.5 * v; buf[o + 2] += v;
    }
  }
  // glints bouncing along their shells
  for (const g of S.gl) {
    const L = g.L, u = (L - dl[g.side > 0 ? 1 : 0] - LMIN) / DL - 0.5, i0 = cl(floor(u), 0, NL - 2), f = cl(u - i0, 0, 1);
    const le = mx(gE[i0], gE[i0 + 1], f), lq = mx(gP[i0], gP[i0 + 1], f), lv = max(le, lq);
    const vis = 0.2 + 0.8 * cos(g.pd + t * g.wd) ** 2, a0 = sm(0.12, 0.6, lv) * vis;
    if (a0 < 0.02) continue;
    const j = (g.side > 0 ? NL + 1 : 0) + (f > 0.5 ? i0 + 1 : i0), wr = lq > le ? pr : ceR[j], wg = lq > le ? pg : ceG[j], wb = lq > le ? pb : ceB[j];
    for (let tr = 0; tr < 4; tr++) {
      const th = g.ph + t * g.wb - tr * 0.17, lam = g.lm * (0.6 * (2 / PI) * Math.asin(sin(th)) + 0.4 * sin(th)), c = cos(lam), s = sin(lam);
      const gx = CX + L * c * c * s * RE, gy = CY + g.side * L * c * c * c * RE, a = a0 * (tr === 0 ? 1 : 0.45 / tr);
      for (let yy = floor(gy - 1.5); yy <= floor(gy + 2.5); yy++) {
        if (yy < 0 || yy >= H) continue;
        for (let xx = floor(gx - 1.5); xx <= floor(gx + 2.5); xx++) {
          if (xx < 0 || xx >= W) continue;
          const dx = xx - gx, dy = yy - gy, w = exp(-(dx * dx + dy * dy) / 1.1) * a, o = (yy * W + xx) * 3;
          buf[o] += w * (0.55 + 0.45 * wr); buf[o + 1] += w * (0.55 + 0.45 * wg); buf[o + 2] += w * (0.55 + 0.45 * wb);
        }
      }
    }
  }
  // tone map and out
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    let r = buf[o], g = buf[o + 1], b = buf[o + 2];
    const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (m > 0.62) { const f = (0.62 + 0.38 * (1 - exp(-(m - 0.62) / 0.38))) / m; r *= f; g *= f; b *= f; }
    display.setPixel(p % W, (p / W) | 0, cl(r, 0, 1) * 255 | 0, cl(g, 0, 1) * 255 | 0, cl(b, 0, 1) * 255 | 0);
  }
}
