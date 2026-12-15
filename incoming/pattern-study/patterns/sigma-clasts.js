// ===== Patternflow pattern =====
// Title:   Sigma Clasts
// Family:  mylonite
// Idea:    A ductile shear zone seen in thin section between crossed polarisers, the rock above sliding right and the rock below sliding left, so oblique bands of interference colour flow in from the edges, bend into sigmoids and lie down flat and thin between dark seams in the middle, while cream, gold and crimson crystals ride through, turn at Jeffery's rate, go dark four times a turn and trail stair-stepped wings.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the rotation of a rigid ellipse in a slow viscous shear flow (G. B. Jeffery, 1922, from memory); porphyroclast systems and their sigma and delta tails as shear-sense indicators (Cees Passchier and Carol Simpson, 1986, from memory); S-C mylonites (Gordon Lister and Arthur Snoke, 1984, from memory); the interference colour chart of Auguste Michel-Levy (1888, from memory); original drawing, pattern round 288
// Round:   290
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Shear=0..3, Zone=-1..1, Clasts=-1..1
//
// Knob 1: Hue. Turns every colour about the grey axis, one full turn from 0 to 1, so the sum of the channels stays put. At 0 the colours are the computed interference colours themselves: blue, violet, teal and magenta layers with grey-white quartz ribbons, and cream, gold and crimson crystals, on near black.
// Knob 2: Shear. 0 to 3, opening at 2. The shear rate G = 0.2 x 10^(K2 / 3): 0.2 at 0, 0.93 at the opening, 2 at 3. The wall rock moves at 5 G LED/s (1, 4.6 and 10), the rock beside the middle line at 0.22 of that, and every crystal turns G times as fast. The shape of the bands stays, since the strain along a flow line is distance times du/dy over u.
// Knob 3: Zone. -1 to 1, opening at 0. The zone's half width w = 22 x 2.1^K3 LED: 10.5 at -1, a knife edge, the bands at 35 to 41 degrees down to 20 LED from the middle and 2 to 20 degrees inside 12 LED; 22 at the opening; 46 at 1, the same slip spread over the whole panel and so gentler, 12 to 35 degrees near the middle and 24 to 42 at 40 LED out. The seams of each half sit at 0.5, 1.05 and 1.7 w.
// Knob 4: Clasts. -1 to 1, opening at 0.06. How many crystals are fed in, 10.5 + 5.5 K4 (5, 11 at the opening, 16), and the aspect of new ones, 1.2 + 0.7 (K4 + 1) give or take 0.32: 1.1 to 1.5 at -1 (they roll steadily), 1.6 to 2.3 at the opening, 2.3 to 2.9 at 1 (they lie along the flow, stall and flip).
//
// The model. Steady horizontal flow u(y) = 5 G s(y) LED/s, rightward above the middle line, leftward below. s is 0.22 at the middle (the slip on the central seam), climbs 0.1 over 2.5 LED (the drag into it), steps up 0.1, 0.08 and 0.05 at the other seams of each half (tanh steps 2.2 LED wide), and the last 0.45 rises as tanh(|y| / w).
// Rock comes in at the left edge in the upper half and the right edge in the lower half. A point d LED downstream of where shearing starts (40 LED before the edge) came in d / u seconds ago and carries the strain gamma = d s' / s; all of the rock is drawn from two material coordinates, its height and the clock P - d / s at which it came in (P = integral of 5 G dt). That is the backward trace through the steady flow in closed form, so the bands move with the rock and nothing resets.
// The foliation is a stripe phase k (P_in + c1 |y| + folds), c1 near 1 (45 degrees) where the rock comes in and wandering by 0.36 as new rock arrives, with two slow folds. A band's slope dx/d|y| is gamma + c1 s, the passive-line rule cot(theta) = cot(theta0) + gamma: at the opening 44 degrees in the wall rock, 21 to 35 at 11 to 23 LED from the middle, 8 to 19 inside 11 LED.
// A passive band also thins as it turns, below one LED in the slow rock by the middle. So each lens between two seams has its own wave number (the phase repeats every 44, 26, 16 and 11 LED of rock along the flow, middle lens first) and the stripes break at the seams, as S planes stop at C planes. A band still thinner than 3 to 4.5 LED fades into ultramylonite, the mean colour of the layers there, going dark and light as one.
// Each band is a layer. Its retardation walks slowly with the band index over 540 to 790 and 990 to 1250 nm, so neighbours have related colours; one layer in four is quartz or feldspar at 190 to 285 nm, first-order grey to white. Yellows and oranges are left out of the rock because dim they turn brown (gold is kept for the crystals). Strain raises the retardation by up to 8 percent, a preferred orientation building up.
// The colour of a retardation is its Michel-Levy colour, sin^2(pi R / lambda) summed over 400 to 700 nm through the CIE 1931 curves (the fit of Wyman, Sloan and Shirley, 2013), computed at setup. The brightness is sin^2(2 (theta - psi)): theta the layer's direction from the phase gradient, plus its extinction offset and a slow undulose wander; psi the polariser, 0.47 + 0.3 sin(2 pi t / 61) + 0.15 sin(2 pi t / 97) rad, so the oblique wall rock and the flat zone take turns going dark.
// The crystals are rigid ellipses carried at the speed at their centre and turned by Jeffery's equation, d alpha / dt = -gdot (r^2 sin^2 alpha + cos^2 alpha) / (r^2 + 1), gdot the speed difference between top and bottom over the height, so one over the central seam is rolled hardest. Brightness |sin 2 (alpha - psi)|: dark four times a turn. 45 percent are twinned, the halves going dark 0.5 rad apart.
// Check. Jeffery stepped as here (1/30 s) at gdot = 0.3: a circle turned at 0.15000 rad/s, gdot / 2, half the vorticity; aspect 2.5 took 30.40 s for half a turn against pi (r + 1/r) / gdot = 30.37 s, a mean rate of 0.1033 rad/s, 0.689 of the circle's. Two particles 0.01 LED apart followed 100 LED at the opening carried a strain of 3.11 at 14 LED from the middle and 7.47 at 4 LED, against d s' / s = 3.00 and 7.35 (the gap is the 0.25 LED sampling of s).
//
// Drawn for the eye, not in the model. The bands bow round each crystal: an LED reads the rock at a height pulled toward the crystal's middle line by 0.6 / rho^2 within 3.2 radii. The seams are graphite black, 3 to 4 LED, soft, creeping by 1 to 1.6 LED over 67 to 157 s. The wings are tapering wedges of fine grains in the rock's colours, one off the top of a crystal to the right, one off its bottom to the left (the step of a sigma object in top-to-the-right shear), laid on the mean radius r_m so they do not swing with the core, 1.4 r_m gamma_c^0.6 long up to 3.6 r_m, gamma_c the shear the crystal has seen; in the far wall rock there are none. Crystals that touch push apart across the flow. The rock is drawn at 0.55 of the crystals' brightness, saturation at 0.9 because the panel raises it.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, min, max, abs, pow, PI, tanh, round } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const V = 5;            // LED/s of the wall rock at G = 1
const L0 = 40;          // LED of shearing before the inflow edge
const YC = 64;          // the middle line, between rows 63 and 64
const SUB = 4;          // profile samples per LED row
const NP = H * SUB + 1;
const RSTEP = 4, NR = 451; // retardation table, 0 to 1800 nm
const C0 = 0.22, D0 = 0.1, E0 = 2.5; // slip on the central seam, its drag and the drag's reach
const DS = [0.1, 0.08, 0.05], ES = 2.2; // slip on the three other seams of a half and the width of each step
const SF = [0.5, 1.05, 1.7]; // where they sit, in zone half widths
const SP = [67, 101, 139, 79, 113, 157]; // periods of their wander, s
const REST = 1 - C0 - D0 - DS[0] - DS[1] - DS[2];
const LAM = [44, 26, 16, 11]; // band spacing at the inflow, from the middle lens out to the wall rock
const SAT = 0.9;
const MB = 0.55;        // the rock's brightness against the crystals'

// a sine table for the per-LED loops (linear between 4096 samples, error under 3e-7)
const NS = 4096, SINT = new Float64Array(NS + 1);
for (let i = 0; i <= NS; i++) SINT[i] = sin((TAU * i) / NS);
function fs(a) {
  const u = a * (NS / TAU), i = floor(u), f = u - i, j = i - floor(i / NS) * NS;
  return SINT[j] + (SINT[j + 1] - SINT[j]) * f;
}
const fc = (a) => fs(a + PI / 2);

// the retardation of layer n: a walk over 540-790 nm and 990-1250 nm, skipping the first- and second-order
// yellows and oranges, which turn brown when they are dim (gold is kept for the crystals)
function walkR(n, sd, jit) {
  const u = cl(0.5 + 0.3 * fs(n * 0.29 + sd) + 0.18 * fs(n * 0.71 + 2 * sd) + jit, 0, 1) * 510;
  return u < 250 ? 540 + u : 990 + (u - 250);
}

function hash(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ---- the Michel-Levy colours: sin^2(pi R / lambda) through the CIE 1931 curves (Wyman, Sloan, Shirley 2013 fit)
function lobe(l, m, s1, s2) { const t = (l - m) / (l < m ? s1 : s2); return exp(-0.5 * t * t); }
function buildLut(lut) {
  const xyz = (l) => [
    1.056 * lobe(l, 599.8, 37.9, 31) + 0.362 * lobe(l, 442, 16, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2),
    0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
    1.217 * lobe(l, 437, 11.8, 36) + 0.681 * lobe(l, 459, 26, 13.8),
  ];
  const rgb = (X, Y, Z) => [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  let X1 = 0, Y1 = 0, Z1 = 0;
  for (let l = 400; l <= 700; l += 5) { const c = xyz(l); X1 += c[0]; Y1 += c[1]; Z1 += c[2]; }
  const wh = rgb(X1, Y1, Z1);
  for (let i = 0; i < NR; i++) {
    const R = i * RSTEP;
    let X = 0, Y = 0, Z = 0;
    for (let l = 400; l <= 700; l += 5) { const s = sin(PI * R / l), I = s * s, c = xyz(l); X += I * c[0]; Y += I * c[1]; Z += I * c[2]; }
    const c = rgb(X, Y, Z);
    const r = c[0] / wh[0], g = c[1] / wh[1], b = c[2] / wh[2];
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lut[i * 3] = max(0, L + (r - L) * SAT); lut[i * 3 + 1] = max(0, L + (g - L) * SAT); lut[i * 3 + 2] = max(0, L + (b - L) * SAT);
  }
}

// rotate the table about the grey axis (Rodrigues), the channel sum stays put
function rotateLut(src, dst, turn) {
  const a = TAU * turn, c = cos(a), s = sin(a), k = (1 - c) / 3, q = s / sqrt(3);
  const m00 = c + k, m01 = k - q, m02 = k + q, m10 = k + q, m11 = c + k, m12 = k - q, m20 = k - q, m21 = k + q, m22 = c + k;
  for (let i = 0; i < src.length; i += 3) {
    const r = src[i], g = src[i + 1], b = src[i + 2];
    dst[i] = max(0, m00 * r + m01 * g + m02 * b);
    dst[i + 1] = max(0, m10 * r + m11 * g + m12 * b);
    dst[i + 2] = max(0, m20 * r + m21 * g + m22 * b);
  }
}

// ---- the velocity profile s(|y|) of one half, its slope, lens and seam weight, sampled SUB times a row
function buildProfile(S) {
  const wz = S.wz;
  for (let h = 0; h < 2; h++) {
    const a0 = S.seam[h * 3], a1 = S.seam[h * 3 + 1], a2 = S.seam[h * 3 + 2];
    const b0 = 0.5 + 0.5 * tanh(-a0 / ES), b1 = 0.5 + 0.5 * tanh(-a1 / ES), b2 = 0.5 + 0.5 * tanh(-a2 / ES);
    for (let i = 0; i < NP; i++) {
      const y = i / SUB, A = abs(y - YC);
      const e = exp(-A / E0), t0 = tanh((A - a0) / ES), t1 = tanh((A - a1) / ES), t2 = tanh((A - a2) / ES), th = tanh(A / wz);
      const s = C0 + D0 * (1 - e) + DS[0] * (0.5 + 0.5 * t0 - b0) + DS[1] * (0.5 + 0.5 * t1 - b1) + DS[2] * (0.5 + 0.5 * t2 - b2) + REST * th;
      const ds = (D0 / E0) * e + (0.5 / ES) * (DS[0] * (1 - t0 * t0) + DS[1] * (1 - t1 * t1) + DS[2] * (1 - t2 * t2)) + (REST / wz) * (1 - th * th);
      const o = h * NP + i;
      S.pS[o] = s; S.pD[o] = ds;
      S.pL[o] = A < a0 ? 0 : A < a1 ? 1 : A < a2 ? 2 : 3;
      const g = A / 1.85, g0 = (A - a0) / 1.4, g1 = (A - a1) / 1.3, g2 = (A - a2) / 1.25;
      S.pK[o] = min(1, exp(-g * g) + 0.85 * exp(-g0 * g0) + 0.72 * exp(-g1 * g1) + 0.5 * exp(-g2 * g2));
    }
  }
}

// flow speed (signed, LED/s) at a height
function speedAt(S, y) {
  const h = y < YC ? 0 : 1, i = cl(round(y * SUB), 0, NP - 1);
  return (h ? -1 : 1) * V * S.G * S.pS[h * NP + i];
}

// ---- the crystals
function newClast(S, h, x, y) {
  const K4 = S.k[3];
  const rm = rnd(3.8, 6.6);
  const r = cl(1.2 + 0.7 * (K4 + 1) + rnd(-0.32, 0.32), 1.08, 2.95);
  const kind = Math.random();
  const R = kind < 0.45 ? rnd(265, 320) : kind < 0.8 ? rnd(345, 385) : rnd(492, 512);
  return {
    h, x, y, a: rm * sqrt(r), b: rm / sqrt(r), r, rm,
    al: rnd(0, PI), opt: rnd(-0.4, 0.4), R, tw: Math.random() < 0.45,
    acc: 0, Lt: 0, tR: Math.random() < 0.35 ? rnd(210, 260) : [600, 680, 760, 1030, 1150][floor(rnd(0, 5))] + rnd(-15, 15), seed: (Math.random() * 1e9) | 0, rate: 0, wo: rnd(-0.5, 0.5),
  };
}

function vext(c) { const s = sin(c.al), co = cos(c.al); return sqrt(c.a * c.a * s * s + c.b * c.b * co * co); }

function pickHeight(S) {
  const wz = S.wz;
  let A;
  if (Math.random() < 0.68) A = 2.5 + wz * 1.25 * pow(Math.random(), 0.85);
  else A = rnd(4, 60);
  return cl(A, 3, 60);
}

function spawn(S, anywhere) {
  const n0 = S.clasts.filter((c) => c.h === 0).length, n1 = S.clasts.length - n0;
  const h = n0 < n1 ? 0 : n1 < n0 ? 1 : Math.random() < 0.5 ? 0 : 1;
  for (let tries = 0; tries < 8; tries++) {
    const A = pickHeight(S), y = h ? YC + A : YC - A;
    const c = newClast(S, h, 0, y);
    if (abs(y - YC) < c.b + 1) continue;
    c.x = anywhere ? rnd(-4, W + 4) : h ? W + c.a + 2 : -c.a - 2;
    let ok = true;
    for (const o of S.clasts) {
      const dx = o.x - c.x, dy = o.y - c.y, rr = o.rm + c.rm + 3;
      if (dx * dx + dy * dy < rr * rr * 1.3) { ok = false; break; }
    }
    if (!ok) continue;
    S.clasts.push(c);
    return true;
  }
  return false;
}

function stepClasts(S, dt) {
  const cs = S.clasts;
  for (const c of cs) {
    const v = speedAt(S, c.y);
    c.x += v * dt;
    // the mean shear rate over the crystal's height, top minus bottom over the height (top to the right is positive)
    const hv = max(1.5, vext(c));
    const gd = cl((speedAt(S, c.y - hv) - speedAt(S, c.y + hv)) / (2 * hv), 0, 1.2);
    // Jeffery (1922): alpha anticlockwise from the flow direction, y up
    const r2 = c.r * c.r, sa = sin(c.al), ca = cos(c.al);
    c.rate = -gd * (r2 * sa * sa + ca * ca) / (r2 + 1);
    c.al += c.rate * dt;
    if (c.al < 0) c.al += PI;
    c.acc += gd * dt;
    c.Lt = min(3.6 * c.rm, 1.4 * c.rm * pow(c.acc, 0.6));
  }
  // crystals that come too close push each other apart across the flow
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++) {
      const p = cs[i], q = cs[j], dx = q.x - p.x, dy = q.y - p.y, rr = p.rm + q.rm + 1.5;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr) {
        const d = sqrt(d2) + 1e-3, push = (rr - d) * 0.5 * min(1, 6 * dt), sy = dy >= 0 ? 1 : -1;
        p.y -= push * sy * 0.8; q.y += push * sy * 0.8;
      }
    }
  for (const c of cs) {
    // keep each crystal in its own half
    if (c.h === 0) c.y = cl(c.y, 1, YC - c.b * 0.6 - 0.5);
    else c.y = cl(c.y, YC + c.b * 0.6 + 0.5, H - 1);
  }
  for (let i = cs.length - 1; i >= 0; i--) {
    const c = cs[i], m = c.a + c.Lt + 6;
    if ((c.h === 0 && c.x > W + m) || (c.h === 1 && c.x < -m)) cs.splice(i, 1);
  }
  S.spawnT -= dt;
  if (cs.length < S.nTarget && S.spawnT <= 0) {
    spawn(S, false);
    S.spawnT = rnd(0.5, 2.2) / max(0.25, S.G);
  }
}

export function setup(params) {
  const S = {
    t: 0, P: 0, first: true, k: null, pw: -1, pt: -1, G: 1, wz: 22, nTarget: 11, spawnT: 0, hue: -1,
    seam: new Float64Array(6), sph: [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)],
    pS: new Float32Array(NP * 2), pD: new Float32Array(NP * 2), pL: new Int8Array(NP * 2), pK: new Float32Array(NP * 2),
    phi: new Float64Array(W * H), pe: new Float64Array(W * H), lens: new Int8Array(W * H), gam: new Float32Array(W * H), yef: new Float32Array(W * H),
    buf: new Float32Array(W * H * 3), lut0: new Float32Array(NR * 3), lut: new Float32Array(NR * 3), gm: new Uint8Array(1024),
    fab: [0, 1].map(() => ({
      c1: rnd(0.85, 1.15), p: [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)],
      off: [0, 1, 2, 3].map(() => rnd(0, TAU)), seed: [0, 1, 2, 3].map(() => (Math.random() * 1e6) | 0),
    })),
    clasts: [], ph: [rnd(0, TAU), rnd(0, TAU)],
  };
  buildLut(S.lut0);
  for (let i = 0; i < 1024; i++) S.gm[i] = round(255 * pow(i / 1023, 1 / 2.2));
  params.s = S;
}

function knobs(S) {
  const K = S.k;
  S.G = 0.2 * pow(10, cl(K[1], 0, 3) / 3);
  S.wz = 22 * pow(2.1, cl(K[2], -1, 1));
  S.nTarget = round(10.5 + 5.5 * cl(K[3], -1, 1));
}

function seams(S) {
  const t = S.t, p = S.sph, wz = S.wz, q = min(1, wz / 20);
  for (let h = 0; h < 2; h++)
    for (let j = 0; j < 3; j++)
      S.seam[h * 3 + j] = SF[j] * wz + (1 + 0.3 * j) * q * sin(TAU * t / SP[h * 3 + j] + p[h * 3 + j]);
}

function advance(S, dt) {
  S.t += dt;
  S.P += V * S.G * dt;
  // the seams creep at most 0.15 LED/s, so the profile is rebuilt five times a second or when the zone width moves
  if (abs(S.wz - S.pw) > 1e-3 || S.t - S.pt > 0.2) { seams(S); buildProfile(S); S.pw = S.wz; S.pt = S.t; }
  stepClasts(S, dt);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  knobs(S);
  if (S.first) {
    S.first = false;
    S.P = rnd(3000, 9000);
    S.t = rnd(0, 400);
    seams(S); buildProfile(S);
    for (let i = 0; i < S.nTarget; i++) spawn(S, true);
    for (const c of S.clasts) c.acc = rnd(0, 3) * sm(30, 8, abs(c.y - YC));
    for (let n = 0; n < 900; n++) advance(S, 1 / 30);
  }
  advance(S, d);
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, P = S.P, buf = S.buf, phi = S.phi, lensA = S.lens, gamA = S.gam, peA = S.pe;
  if (abs(S.k[0] - S.hue) > 1e-4) { S.hue = S.k[0]; rotateLut(S.lut0, S.lut, S.hue); }
  const lut = S.lut;
  const psi = 0.47 + 0.3 * sin(TAU * t / 61 + S.ph[0]) + 0.15 * sin(TAU * t / 97 + S.ph[1]);
  const c2p = cos(2 * psi), s2p = sin(2 * psi);
  const cs = S.clasts;

  // 1. the height each LED samples the rock at: pulled toward a crystal's middle line near it, so bands bow round it
  const yef = S.yef;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) yef[y * W + x] = y + 0.5;
  for (const c of cs) {
    const R = c.rm * 1.05, reach = 3.2 * R;
    const x0 = max(0, floor(c.x - reach)), x1 = min(W - 1, floor(c.x + reach)), y0 = max(0, floor(c.y - reach)), y1 = min(H - 1, floor(c.y + reach));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - c.x, dy = y + 0.5 - c.y, rho2 = (dx * dx + dy * dy) / (R * R);
      if (rho2 > 10.24) continue;
      const w = sm(3.2, 1.6, sqrt(rho2)) * 0.6 / max(1, rho2);
      yef[y * W + x] -= dy * w;
    }
  }

  // 2. the phase of the layers in material coordinates
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, ye = cl(yef[p], 0, H - 0.01);
      const h = ye < YC ? 0 : 1, i = h * NP + cl(round(ye * SUB), 0, NP - 1);
      const s = S.pS[i], ds = S.pD[i], L = S.pL[i], A = abs(ye - YC);
      const dd = L0 + (h ? W - x - 0.5 : x + 0.5);
      const Pe = P - dd / s;
      const F = S.fab[h], fp = F.p;
      const c1 = F.c1 + 0.22 * fs(Pe / 59 + fp[0]) + 0.14 * fs(Pe / 97 + fp[1]);
      const fold = 2.6 * fs(Pe / 23 + 0.06 * A + fp[2]) * (0.6 + 0.4 * fs(Pe / 131 + fp[3])) + 1.4 * fs(Pe / 9.7 - 0.11 * A + fp[4]);
      phi[p] = (TAU / LAM[L]) * (Pe + c1 * A + fold) + F.off[L];
      lensA[p] = L + 4 * h;
      gamA[p] = dd * ds / s;
      peA[p] = Pe;
    }

  // 3. colour each LED from its layer
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, L = lensA[p], ph = phi[p];
      // the gradient of the phase, one-sided where a neighbour is in another lens
      let gx, gy;
      const xl = x > 0 && lensA[p - 1] === L, xr = x < W - 1 && lensA[p + 1] === L;
      gx = xl && xr ? 0.5 * (phi[p + 1] - phi[p - 1]) : xr ? phi[p + 1] - ph : xl ? ph - phi[p - 1] : 0;
      const yu = y > 0 && lensA[p - W] === L, yd = y < H - 1 && lensA[p + W] === L;
      gy = yu && yd ? 0.5 * (phi[p + W] - phi[p - W]) : yd ? phi[p + W] - ph : yu ? ph - phi[p - W] : 0;
      const gg = sqrt(gx * gx + gy * gy) + 1e-6, sp = TAU / gg;
      // the layer's direction, y up: (-gy, -gx) / |g|; cos 2 theta and sin 2 theta from it
      const dxn = -gy / gg, dyn = -gx / gg;
      const c2t = dxn * dxn - dyn * dyn, s2t = 2 * dxn * dyn;
      const s2 = s2t * c2p - c2t * s2p, c2 = c2t * c2p + s2t * s2p; // sin, cos of 2 (theta - psi)
      const g = gamA[p], cpo = 1 + (0.08 * g) / (3 + g);
      const u = ph / TAU, n = floor(u), f = u - n;
      const seed = S.fab[L >= 4 ? 1 : 0].seed[L & 3];
      const ga = peA[p] - 0.75 * abs(cl(yef[p], 0, H - 0.01) - YC);
      let r = 0, gr = 0, b = 0, wgt0 = 1;
      const bw = 0.17;
      for (let k = 0; k < 2; k++) {
        let nn = n, wgt;
        if (k === 0) wgt = f < bw ? 0.5 + 0.5 * sm(0, 1, f / bw) : f > 1 - bw ? 0.5 + 0.5 * sm(0, 1, (1 - f) / bw) : 1;
        else { if (f >= bw && f <= 1 - bw) break; nn = f < bw ? n - 1 : n + 1; wgt = 1 - wgt0; }
        if (k === 0) wgt0 = wgt;
        // one layer in four is quartz or feldspar, the rest follow the walk
        const hm = hash(nn, seed), h2 = hash(nn, seed + 7), qz = hm < 0.24;
        const R0 = qz ? 190 + 95 * h2 : walkR(nn, (seed % 1000) * 0.01, 0.08 * (h2 - 0.5));
        const M2 = qz ? 0.3 * (h2 - 0.5) : 0.6 * (hm - 0.62), M3 = qz ? 0.85 : 0.72 + 0.28 * h2;
        // undulose extinction: a slow wander of the optic direction along the layer, in material distance
        const und = 0.16 * fs(ga / 9 + h2 * 40) + 0.09 * fs(ga / 4.3 + h2 * 17);
        const dl = 2 * (M2 + und), cd = fc(dl), sd = fs(dl);
        const sE = s2 * cd + c2 * sd, q = sE * sE, E = 0.03 + 0.97 * q * (0.55 + 0.45 * q);
        const br = MB * M3 * E * wgt;
        lutAt(lut, R0 * cpo, _c);
        r += br * _c[0]; gr += br * _c[1]; b += br * _c[2];
      }
      // too fine to draw: ultramylonite, the same walk read without the layer steps, going dark as one
      const fade = sm(3, 4.5, sp);
      if (fade < 1) {
        const k = MB * 0.95 * (0.05 + 0.95 * s2 * s2);
        lutAt(lut, walkR(u, (seed % 1000) * 0.01, 0) * cpo, _c);
        r = mx(k * _c[0], r, fade); gr = mx(k * _c[1], gr, fade); b = mx(k * _c[2], b, fade);
      }
      // the seams
      const ye = cl(yef[p], 0, H - 0.01), hh = ye < YC ? 0 : 1, kk = S.pK[hh * NP + cl(round(ye * SUB), 0, NP - 1)];
      const dk0 = 1 - 0.97 * kk, dk = dk0 * dk0;
      buf[p * 3] = r * dk + 0.008 * kk; buf[p * 3 + 1] = gr * dk + 0.009 * kk; buf[p * 3 + 2] = b * dk + 0.013 * kk;
    }

  // 4. the crystals: mantle and wings first, then the cores
  for (const c of cs) drawWings(S, c, buf, lut, c2p, s2p);
  for (const c of cs) drawCore(S, c, buf, lut, psi);

  const gm = S.gm;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, gm[min(1023, (buf[p] * 1023) | 0)], gm[min(1023, (buf[p + 1] * 1023) | 0)], gm[min(1023, (buf[p + 2] * 1023) | 0)]);
    }
}

function lutAt(lut, R, out) {
  const ri = cl(R / RSTEP, 0, NR - 1.001), i0 = floor(ri), fi = ri - i0;
  out[0] = lut[i0 * 3] * (1 - fi) + lut[i0 * 3 + 3] * fi;
  out[1] = lut[i0 * 3 + 1] * (1 - fi) + lut[i0 * 3 + 4] * fi;
  out[2] = lut[i0 * 3 + 2] * (1 - fi) + lut[i0 * 3 + 5] * fi;
}
const _c = [0, 0, 0];

// a wing leaves the top of the crystal to the right, the other is it turned half a turn about the centre: a wedge
// whose upper edge runs along the layers and whose lower edge comes off the crystal's flank and closes at the tip
function drawWings(S, c, buf, lut, c2p, s2p) {
  const hv = 0.85 * c.rm, hh = c.rm, Lw = hh + c.Lt, grow = sm(0, 0.5, c.acc);
  if (grow <= 0.01) return;
  const x0 = max(0, floor(c.x - Lw - 2)), x1 = min(W - 1, floor(c.x + Lw + 2));
  const y0 = max(0, floor(c.y - hv - 0.12 * Lw - 3)), y1 = min(H - 1, floor(c.y + hv + 0.12 * Lw + 3));
  const slope = 0.1, T0 = 0.6 * c.rm + 0.4;
  lutAt(lut, c.tR, _c);
  // the wings lie along the layers, about 9 degrees off the flow near a crystal
  const th = 0.15 + c.wo, c2t = cos(2 * th), s2t = sin(2 * th);
  const s2 = s2t * c2p - c2t * s2p, c2 = c2t * c2p + s2t * s2p;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - c.x, py = y + 0.5 - c.y;
      let a = 0, along = 0;
      for (let side = 0; side < 2; side++) {
        const qx = side ? -px : px, qy = side ? -py : py;
        if (qx < -0.8 || qx > Lw + 1) continue;
        const yU = -hv - 0.6 - slope * max(0, qx - 0.5 * hh);
        if (qy < yU - 0.8 || qy > yU + T0 + 2.6) continue;
        const u = cl(qx / Lw, 0, 1), v = 1 - u;
        const thk = T0 * v * sqrt(v) + 1.7 * (1 - u * u * u * u);
        const yL = yU + thk;
        const al = sm(yU - 0.8, yU + 0.6, qy) * sm(yL + 0.8, yL - 0.6, qy) * sm(-0.8, 0.6, qx) * sm(1, 0.85, u);
        if (al > a) { a = al; along = qx; }
      }
      if (a <= 0.003) continue;
      const und = 0.4 * sin(along * 0.55 + (c.seed % 97)) + 0.2 * sin(along * 0.23 + (c.seed % 13));
      const dl = 2 * und, cd = cos(dl), sd = sin(dl), sE = s2 * cd + c2 * sd, E = 0.25 + 0.75 * sE * sE;
      const k = 1.45 * MB * E, al2 = a * grow * 0.95, p = (y * W + x) * 3;
      buf[p] = mx(buf[p], _c[0] * k, al2); buf[p + 1] = mx(buf[p + 1], _c[1] * k, al2); buf[p + 2] = mx(buf[p + 2], _c[2] * k, al2);
    }
}

function drawCore(S, c, buf, lut, psi) {
  const ext = c.a + 1.5;
  const x0 = max(0, floor(c.x - ext)), x1 = min(W - 1, floor(c.x + ext)), y0 = max(0, floor(c.y - ext)), y1 = min(H - 1, floor(c.y + ext));
  const ca = cos(c.al), sa = sin(c.al);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - c.x, py = -(y + 0.5 - c.y); // y up
      const lx = px * ca + py * sa, ly = -px * sa + py * ca;
      const rho = sqrt((lx / c.a) ** 2 + (ly / c.b) ** 2);
      const a = cl((1 - rho) * c.b / 0.8 + 0.5, 0, 1);
      if (a <= 0) continue;
      let tw = 0;
      if (c.tw) tw = ly > 0 ? 0.25 : -0.25; // a simple twin
      // |sin| rather than sin^2: less time half lit, where gold reads as brown
      const e = sin(2 * (c.al + c.opt + tw - psi)), E = 0.05 + 0.95 * abs(e);
      lutAt(lut, c.R, _c);
      const k = 1.25 * E * (0.84 + 0.16 * sqrt(max(0, 1 - rho * rho))), p = (y * W + x) * 3;
      buf[p] = mx(buf[p], _c[0] * k, a); buf[p + 1] = mx(buf[p + 1], _c[1] * k, a); buf[p + 2] = mx(buf[p + 2], _c[2] * k, a);
    }
}
