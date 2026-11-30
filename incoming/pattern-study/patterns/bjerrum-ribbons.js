// ===== Patternflow pattern =====
// Title:   Bjerrum Ribbons
// Family:  acidbase
// Idea:    A polyprotic acid is titrated drop by drop with sodium hydroxide: pH runs down the panel from 0 to 14 and each row is a 100 percent stacked bar of the acid's species, so the boundaries between species are the S-curves of a Bjerrum plot, glowing where the buffer capacity peaks, while a white needle at the beaker's pH crawls through those buffer rows, leaps across the equivalence points and draws its own titration curve in a strip at the right, and at pH 12 to 13 the acid glides into a different one.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Bjerrum plot of acid-base speciation (Niels Bjerrum, 1914) with Henderson-Hasselbalch buffering and Debye-Hueckel activity (1923), from memory, pattern round 293
// Round:   295
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drip=1..4, Spacing=-1..1, Strength=-1..1
//
// Knob 1: Hue. Turns the universal-indicator colours of the species round the wheel. At 0 the fully protonated species is rose, the next gold, then green and teal, and the fully deprotonated one violet; at 0.5 the same run starts in teal. The colours also turn once round the wheel every 110 s, each acid takes its own twist of up to a third of the wheel, and each species wanders about 40 degrees on its own beat.
// Knob 2: Drip. Drops of 0.1 M sodium hydroxide per second, 1 at the minimum, 2 at the opening value, 6 at the maximum. A drop is 1/34 of an equivalent, so at 2 a second one equivalence takes 17 s and a whole titration about a minute; at 6 the needle runs through an equivalent in 6 s and the rings of several drops overlap. A titration that has not reached pH 12 to 13 after 120 s is ended anyway.
// Knob 3: Spacing. The mean gap between successive pKa values, 1.9 pH units at -1 (the stages overlap like citric acid), 3 at the opening value 0, 4.8 at 1 (far apart like phosphoric acid). Each acid draws its own gaps between 0.55 and 1.45 of that. The ribbons glide to a new spacing in about a second.
// Knob 4: Strength. The first pKa, about 1.1 at -1 (a strong acid, the first S-curve sits near the top), 3.6 at the opening value 0.06, 5.9 at 1 (a weak acid, the top third is one colour). Each acid draws its own value within 2 units of that, and a stage that would fall past pH 14 is out of reach, so a weak acid has only one or two S-curves.

const W = 64, H = 128;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const LN10 = 2.302585092994046;

// ---- chemistry -------------------------------------------------------------
// Everything here is the real model. The acid H3A (or H2A, or HA) loses its protons in
// stages with constants K1..K3. On the activity pH scale the ratio of neighbouring
// species is [A_k]/[A_(k-1)] = 10^(pH - pKa_k + (2k-1) A f(I)), where f(I) is the Davies
// function sqrt(I)/(1+sqrt(I)) - 0.3 I and A the Debye-Hueckel constant. The titration
// solves the charge balance  Na + [H+] = [OH-] + Ca * sum k alpha_k  for pH by bisection,
// with the acid diluted by the added titrant. The buffer capacity is the full
// beta = 2.303 ([H+] + [OH-] + Ca * variance of the charge), water included.
const DPE = 34; // drops per equivalent (one drop is 1/34 of the acid's protons, as base)
const CB = 0.1; // titrant, mol per litre
const DHION = [8000, 4000, 2000]; // J/mol, how each ionisation answers to temperature

function pKw(TK) {
  return 4470.99 / TK - 6.0875 + 0.01706 * TK;
}
function daviesAf(TK, I) {
  const tc = TK - 273.15, A = 0.4918 + 0.00055 * tc + 0.0000045 * tc * tc, s = sqrt(I);
  return A * (s / (1 + s) - 0.3 * I);
}
function newChem() {
  return { pk: [0, 0, 0], kw: 1e-14, gam: 1, c0: 0.1 };
}
// pk0: thermodynamic pKa at 25 C of the three stages (a stage that does not exist is 18 units out of reach).
function setChem(C, pk0, TK, I, c0) {
  const af = daviesAf(TK, I), dT = 1 / TK - 1 / 298.15;
  for (let k = 0; k < 3; k++) C.pk[k] = pk0[k] + (DHION[k] / (LN10 * 8.314)) * dT - (2 * k + 1) * af;
  C.kw = exp(-LN10 * pKw(TK));
  C.gam = exp(-LN10 * af);
  C.c0 = c0;
}
function alphas(C, pH, out) {
  const l1 = pH - C.pk[0], l2 = l1 + pH - C.pk[1], l3 = l2 + pH - C.pk[2];
  const m = max(0, l1, l2, l3);
  const e0 = exp(-LN10 * m), e1 = exp(LN10 * (l1 - m)), e2 = exp(LN10 * (l2 - m)), e3 = exp(LN10 * (l3 - m));
  const s = e0 + e1 + e2 + e3;
  out[0] = e0 / s, out[1] = e1 / s, out[2] = e2 / s, out[3] = e3 / s;
}
function caOf(C, x) {
  return C.c0 / (1 + (x > 0 ? (x * C.c0) / CB : 0)); // x = moles of base per mole of acid
}
function solvePH(C, x, al) {
  const Ca = caOf(C, x);
  let lo = -0.7, hi = 15.7;
  for (let i = 0; i < 36; i++) {
    const pH = 0.5 * (lo + hi);
    alphas(C, pH, al);
    const a = exp(-LN10 * pH);
    const f = x * Ca + a / C.gam - C.kw / (a * C.gam) - Ca * (al[1] + 2 * al[2] + 3 * al[3]);
    if (f > 0) lo = pH;
    else hi = pH;
  }
  return 0.5 * (lo + hi);
}
function startX(C, al, ph0) {
  const a = exp(-LN10 * ph0);
  alphas(C, ph0, al);
  const x = al[1] + 2 * al[2] + 3 * al[3] - (a / C.gam - C.kw / (a * C.gam)) / C.c0;
  return min(0, x);
}
// Ionic strength the beaker's own ions make at the needle.
function selfI(C, x, pH, al) {
  const Ca = caOf(C, x), a = exp(-LN10 * pH);
  return 0.5 * (abs(x) * Ca + a / C.gam + C.kw / (a * C.gam) + Ca * (al[1] + 4 * al[2] + 9 * al[3]));
}
// ---- end of chemistry ------------------------------------------------------

// Universal-indicator hue against pH, opening at rose rather than red.
const UP = [0, 2.5, 4.5, 5.8, 6.8, 8, 9.5, 11, 12.5, 14];
const UH = [0.925, 0.955, 1.06, 1.12, 1.3, 1.45, 1.55, 1.65, 1.74, 1.8];
function uhue(ph) {
  ph = cl(ph, 0, 14);
  let i = 0;
  while (i < UP.length - 2 && ph > UP[i + 1]) i++;
  return UH[i] + ((UH[i + 1] - UH[i]) * (ph - UP[i])) / (UP[i + 1] - UP[i]);
}
function hsv(h, s, v, o) {
  h -= floor(h);
  const hh = h * 6, i = floor(hh), f = hh - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const k = i % 6;
  o[0] = k === 0 || k === 5 ? v : k === 1 ? q : k === 2 || k === 3 ? p : t;
  o[1] = k === 0 ? t : k === 1 || k === 2 ? v : k === 3 ? q : p;
  o[2] = k === 0 || k === 1 ? p : k === 2 ? t : k === 3 || k === 4 ? v : q;
}

function fmix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
const CXN = 6, CYN = 10, CS = 15; // haze lattice: a node every 15 LEDs
function swells(T, seed, out, n) {
  for (let i = 0; i < n; i++) {
    const h = fmix(i * 7919 + seed);
    out[i] = sin(6.2832 * ((0.012 + 0.08 * ((h & 255) / 255)) * T + ((h >>> 8) & 255) / 255));
  }
}
function lat(a, x, y) {
  const gx = x / CS, gy = y / CS, ix = floor(gx), iy = floor(gy);
  let fx = gx - ix, fy = gy - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const q = iy * CXN + ix;
  return (a[q] * (1 - fx) + a[q + 1] * fx) * (1 - fy) + (a[q + CXN] * (1 - fx) + a[q + CXN + 1] * fx) * fy;
}

// ---- the acid and the beaker -----------------------------------------------
const rnd = (a, b) => a + (b - a) * random();
// How unlike two acids look: layout, number of stages, colour twist and spread, in rough picture units.
function acidGap(a, b) {
  return abs(a.u0 - b.u0) / 1 + (abs(a.g1 - b.g1) * min(a.w2, b.w2)) / 0.7 + (abs(a.g2 - b.g2) * min(a.w3, b.w3)) / 0.7 + 0.8 * (abs(a.w2 - b.w2) + abs(a.w3 - b.w3)) + abs(a.hue - b.hue) / 0.4 + abs(a.hs - b.hs) / 0.5 + 1.2 * abs(a.mir - b.mir);
}
// A new acid: of 24 random ones, the one least like the last six, so a scene does not come back.
function newAcid(first, seen) {
  if (first) return { u0: 0.15, g1: 1, g2: 1, w2: 1, w3: 1, c0: 0.1, hue: 0, hs: 1, mir: 0, p0: 1.6, pe: 12.5 };
  let best = null, bestGap = -1;
  for (let tries = 0; tries < 24; tries++) {
    const r = random(), n = r < 0.05 ? 1 : r < 0.5 ? 2 : 3;
    const a = { u0: rnd(-1, 1), g1: rnd(0.55, 1.45), g2: rnd(0.55, 1.45), w2: n >= 2 ? 1 : 0, w3: n >= 3 ? 1 : 0, c0: exp(rnd(log(0.04), log(0.22))), hue: rnd(-0.35, 0.35), hs: rnd(0.55, 1.15) * (random() < 0.5 ? -1 : 1), mir: random() < 0.5 ? 0 : 1, p0: rnd(1.2, 3.2), pe: rnd(12, 13.1) };
    let gap = 99;
    for (const b of seen) gap = min(gap, acidGap(a, b));
    if (gap > bestGap) (best = a), (bestGap = gap);
  }
  return best;
}
function lerpAcid(a, b, s, o) {
  for (const k of ["u0", "g1", "g2", "w2", "w3", "hue", "hs", "mir", "p0", "pe"]) o[k] = a[k] + (b[k] - a[k]) * s;
  o.c0 = exp(log(a.c0) + (log(b.c0) - log(a.c0)) * s);
}
// pK values of the three stages at 25 C for this acid and these knobs.
function pkOf(A, k3, k4, out) {
  const G = 3 * exp(0.47 * k3);
  const p1 = cl(3.5 + 2.4 * k4 + 2 * A.u0, -0.8, 10);
  const p2 = p1 + G * A.g1, p3 = p2 + G * A.g2;
  out[0] = p1;
  out[1] = p2 + 18 * (1 - A.w2);
  out[2] = max(out[1] + 0.3, p3 + 18 * (1 - A.w3));
}

const SALT = 26;
const WARM = 32; // seconds of titration run before the first frame
const XR = 49, X0 = 50, HEADX = 60.5, PXEQ = 5.2, PHROW = H / 14; // ribbons fill x < 49, the strip x >= 50

// Share of each species and the S-curve glow at one place across a row. The boundaries b1..b3 are where the
// stack of fractions ends one species and begins the next; the glow is strongest where the two species meeting
// there are level (g1..g3 carry the pair's share of the buffer capacity).
function cover(xc, b1, b2, b3, g1, g2, g3, s1, s2, s3, q) {
  const t1 = sm(b1 - s1, b1 + s1, xc), t2 = sm(b2 - s2, b2 + s2, xc), t3 = sm(b3 - s3, b3 + s3, xc);
  const e1 = (xc - b1) / 3, e2 = (xc - b2) / 3, e3 = (xc - b3) / 3;
  q[0] = 1 - t1, q[1] = t1 - t2, q[2] = t2 - t3, q[3] = t3;
  q[4] = min(1.2, g1 * exp(-e1 * e1) + g2 * exp(-e2 * e2) + g3 * exp(-e3 * e3));
}

export function setup(params) {
  for (let i = 0; i < SALT; i++) random(); // which run of the random numbers this file takes; only the measured runs, which seed them, can tell
  const f32 = (n) => new Float32Array(n);
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, warm: false, ks3: 0, ks4: 0.06,
    A: newAcid(true), From: null, To: null, md: 20, mt: 0, phase: 0, xFrom: 0, x0n: 0,
    C: newChem(), al: new Float64Array(4), pk0: [0, 0, 0],
    xd: 0, x0: 0, I: 0.05, Ibg: 0.01, TK: 298.15, pHn: 2, dropT: 1, drops: [], rings: [], ph1: random() * 6.28, ph2: random() * 6.28, ph3: random() * 6.28, ph4: random() * 6.28, ph5: random() * 6.28, ph6: random() * 6.28, ph11: random(), ph12: random(), ph7: random(), ph8: random(), ph9: random(), ph10: random(), 
    hx: [], hy: [], tt: 0,
    buf: f32(W * H * 3), rows: f32(H * 12), sc: f32(CXN * CYN), rip: f32(H), ringx: f32(W), cur: f32(14 * H),
    hc: [0, 0, 0, 0], rc: new Float32Array(H * 12), ned: [1, 1, 1], tmp: [0, 0, 0], q: [0, 0, 0, 0, 0], q2: [0, 0, 0, 0, 0], hw: new Float32Array(H), hw2: new Float32Array(H),
  };
  const S = params.s;
  S.A = newAcid(true);
  S.To = S.A;
  S.seen = [{ ...S.A }];
}

function environment(S) {
  const t = S.t;
  const q = 0.5 + 0.3 * sin(6.2832 * (t / 97 + S.ph1)) + 0.2 * sin(6.2832 * (t / 61 + S.ph2));
  S.Ibg = 0.004 * exp(log(0.35 / 0.004) * cl(q, 0, 1));
  S.TK = 273.15 + 25 + 11 * sin(6.2832 * (t / 143 + S.ph3)) + 4 * sin(6.2832 * (t / 53 + S.ph4));
}

function sim(S, d) {
  S.t += d;
  const kn = S.k;
  const kk = 1 - exp(-d / 0.6);
  S.ks3 += (cl(kn[2], -1, 1) - S.ks3) * kk;
  S.ks4 += (cl(kn[3], -1, 1) - S.ks4) * kk;
  const rate = cl(kn[1], 1, 4);
  environment(S);
  // the acid glides while a new one is being made
  if (S.phase === 1) {
    S.mt += d;
    const s = sm(0, 1, S.mt / S.md);
    lerpAcid(S.From, S.To, s, S.A);
    S.xt = S.xFrom + (S.x0n - S.xFrom) * s;
    if (S.mt >= S.md) {
      S.phase = 0;
      S.A = S.To;
      S.hx.length = 0;
      S.hy.length = 0;
      S.dropT = 1.2;
      S.tt = 0;
    }
  }
  pkOf(S.A, S.ks3, S.ks4, S.pk0);
  setChem(S.C, S.pk0, S.TK, S.I, S.A.c0);
  if (S.phase === 0) {
    S.dropT -= d;
    if (S.dropT <= 0) {
      S.dropT += (1 / rate) * (0.88 + 0.24 * random());
      S.drops.push({ x: 3 + 56 * random(), y: -2, v: 200 + 80 * random() });
    }
  }
  // falling drops land on the needle
  const yn = S.pHn * PHROW;
  for (let i = S.drops.length - 1; i >= 0; i--) {
    const dr = S.drops[i];
    dr.y += dr.v * d;
    if (dr.y >= yn) {
      S.drops.splice(i, 1);
      if (S.phase === 0) S.xt += 1 / DPE;
      S.rings.push({ x: dr.x, a: 0 });
    }
  }
  for (let i = S.rings.length - 1; i >= 0; i--) {
    S.rings[i].a += d;
    if (S.rings[i].a > 2.4) S.rings.splice(i, 1);
  }
  S.xd += (S.xt - S.xd) * (1 - exp(-d / 0.14));
  S.pHn = solvePH(S.C, S.xd, S.al);
  alphas(S.C, S.pHn, S.al);
  S.I += (S.Ibg + selfI(S.C, S.xd, S.pHn, S.al) - S.I) * (1 - exp(-d / 0.8));
  // the titration curve's own history, one point each LED of path
  while (S.hx.length && S.hx[S.hx.length - 1] > S.xd + 1e-4) {
    S.hx.pop();
    S.hy.pop();
  }
  const ll = S.hx.length ? [S.hx[S.hx.length - 1], S.hy[S.hy.length - 1]] : [-9, -9];
  const arc = sqrt(((S.xd - ll[0]) * PXEQ) ** 2 + ((S.pHn - ll[1]) * PHROW) ** 2);
  if (arc >= 1.2) {
    S.hx.push(S.xd);
    S.hy.push(S.pHn);
  }
  while (S.hx.length > 2 && S.hx[1] < S.xd - (HEADX - X0 + 8) / PXEQ) {
    S.hx.shift();
    S.hy.shift();
  }
  // the beaker is spent: a different acid
  if (S.phase === 0) S.tt += d;
  if (S.phase === 0 && (S.pHn > S.A.pe || S.xd > 3.7 || S.tt > 120)) {
    S.phase = 1;
    S.From = { ...S.A };
    S.To = newAcid(false, S.seen);
    S.seen.push({ ...S.To });
    if (S.seen.length > 6) S.seen.shift();
    S.md = (10 + 20 * random()) * (1 + 0.25 * max(0, rate - 2));
    S.mt = 0;
    S.xFrom = S.xd;
    S.xt = S.xd;
    const pk = [0, 0, 0], C2 = newChem(), al = new Float64Array(4);
    pkOf(S.To, S.ks3, S.ks4, pk);
    setChem(C2, pk, S.TK, S.I, S.To.c0);
    S.x0n = startX(C2, al, S.To.p0);
    S.drops.length = 0;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  if (!S.warm) {
    S.warm = true;
    S.ks3 = cl(kn[2], -1, 1);
    S.ks4 = cl(kn[3], -1, 1);
    S.I = 0.05;
    environment(S);
    pkOf(S.A, S.ks3, S.ks4, S.pk0);
    setChem(S.C, S.pk0, S.TK, S.I, S.A.c0);
    S.x0 = startX(S.C, S.al, S.A.p0);
    S.x = S.xd = S.xt = S.x0;
    S.pHn = solvePH(S.C, S.xd, S.al);
    for (let i = 0; i < WARM * 30; i++) sim(S, 1 / 30);
  }
  if (d > 0) sim(S, d);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const C = S.C, rows = S.rows, rc = S.rc, T = S.t;
  // the colours wander about the Hue setting: each acid has its own twist, and a colour spread, a turn of the wheel every 110 s and a 59 s wobble (all still at the first frame)
  const k0 = S.k[0] + S.A.hue + (T - WARM) / 110 + 0.05 * sin(6.2832 * ((T - WARM) / 59));
  const Ca = caOf(C, S.xd);
  const tmp = S.tmp, buf = S.buf;
  // Each species takes the universal-indicator colour of the middle of its pH window, and drifts a third of the way
  // toward the indicator colour of the row it is on, so the bands shade down the panel.
  for (let i = 0; i < 4; i++) {
    const lo = i === 0 ? 0 : cl(C.pk[i - 1], 0, 14), hi = i === 3 ? 14 : cl(C.pk[i], 0, 14);
    S.hc[i] = uhue(0.5 * (lo + hi));
  }
  const env = sm(0, 25, T - WARM); // the sways and drifts grow in over the first 25 s, so the opening picture is the plain plot
  const hs = S.A.hs * (1 + 0.25 * sin(6.2832 * ((T - WARM) / 53))), H0 = UH[0];
  // each species' colour also wanders on its own beat, 41, 57, 73 and 97 s
  const sho = [0.12 * sin(6.2832 * (T / 41 + S.ph7)), 0.12 * sin(6.2832 * (T / 57 + S.ph8)), 0.12 * sin(6.2832 * (T / 73 + S.ph9)), 0.12 * sin(6.2832 * (T / 97 + S.ph10))].map((v) => v * env);
  const yn = S.pHn * PHROW;
  swells(T, 977, S.sc, CXN * CYN);
  const a2 = [0, 0, 0, 0], r4 = [0, 0, 0, 0];
  for (let y = 0; y < H; y++) {
    const pH = ((y + 0.5) * 14) / H;
    alphas(C, pH, a2);
    let tot = 0;
    for (let i = 0; i < 4; i++) {
      r4[i] = max(0, a2[i] - 0.02); // a species under 2 percent is not drawn: no slivers
      tot += r4[i];
    }
    const o = y * 12;
    // the whole stack sways sideways a little, a flag in a slow wind (two waves down the panel, 23 s and 37 s a cycle)
    const sw = env * (2.6 * sin(6.2832 * (y / 71 - T / 23 + S.ph11)) + 1.8 * sin(6.2832 * (y / 43 + T / 37 + S.ph12)));
    const b1 = (XR * r4[0]) / tot + sw, b2 = b1 + (XR * r4[1]) / tot, b3 = b2 + (XR * r4[2]) / tot;
    rows[o] = b1, rows[o + 1] = b2, rows[o + 2] = b3;
    // a band under about 3 LEDs wide fades into its neighbours instead of showing as a sliver
    const c1 = cl(b1, 0, XR), c2 = cl(b2, c1, XR), c3 = cl(b3, c2, XR);
    rows[o + 7] = sm(1.2, 4.5, c1), rows[o + 8] = sm(1.2, 4.5, c2 - c1), rows[o + 9] = sm(1.2, 4.5, c3 - c2), rows[o + 10] = sm(1.2, 4.5, XR - c3);
    // buffer capacity: beta = 2.303 ([H+] + [OH-] + Ca * variance of the charge), in units of the best one acid can do at 0.1 M
    const s1 = a2[1] + 2 * a2[2] + 3 * a2[3], s2 = a2[1] + 4 * a2[2] + 9 * a2[3], va = max(0, s2 - s1 * s1);
    const a = exp(-LN10 * pH);
    const beta = LN10 * (a / C.gam + C.kw / (a * C.gam) + Ca * va);
    const bn = beta / (LN10 * 0.025);
    rows[o + 3] = 0.27 + 0.2 * (1 - exp(-1.4 * bn));
    rows[o + 4] = 0.3 + 0.7 * 4 * a2[0] * a2[1], rows[o + 5] = 0.3 + 0.7 * 4 * a2[1] * a2[2], rows[o + 6] = 0.3 + 0.7 * 4 * a2[2] * a2[3];
    for (let i = 0; i < 4; i++) {
      const h = H0 + hs * (S.hc[i] + 0.35 * (uhue(pH) - S.hc[i]) - H0) + k0 + sho[i], hh = h - floor(h);
      const warm = sm(0.02, 0.09, hh) * (1 - sm(0.17, 0.27, hh));
      hsv(h, 0.9 - 0.04 * warm, 1, tmp);
      rc[o + i * 3] = tmp[0], rc[o + i * 3 + 1] = tmp[1], rc[o + i * 3 + 2] = tmp[2];
    }
  }
  // Rings of the drops: along the needle, and as slow swells out through the ribbons.
  const ringx = S.ringx, rip = S.rip;
  ringx.fill(0);
  rip.fill(0);
  for (const g of S.rings) {
    const env = exp(-g.a / 0.75), front = 70 * g.a;
    for (let x = 0; x < W; x++) {
      const u = front - abs(x + 0.5 - g.x);
      if (u > 0) ringx[x] += env * sm(0, 2, u) * cos((6.2832 * u) / 8) * exp(-u / 14);
    }
    const fr = 34 * g.a, ev = exp(-g.a / 0.9);
    for (let y = 0; y < H; y++) {
      const u = fr - abs(y + 0.5 - yn);
      if (u > 0) rip[y] += ev * sm(0, 3, u) * cos((6.2832 * u) / 11) * exp(-u / 18);
    }
  }
  // The needle's colour: the indicator colour at its pH, pale.
  hsv(H0 + hs * (uhue(S.pHn) - H0) + k0, 0.2, 1, S.ned);
  const ned = S.ned;
  // The strip's curve: the path of the needle against added base, 2 LEDs thick.
  const cur = S.cur;
  cur.fill(0);
  const n = S.hx.length;
  let px0 = 0, py0 = 0;
  for (let i = 0; i <= n; i++) {
    const xe = i < n ? S.hx[i] : S.xd, pe = i < n ? S.hy[i] : S.pHn;
    const px = HEADX - (S.xd - xe) * PXEQ, py = pe * PHROW;
    if (i > 0 && max(px, px0) > X0 - 2) {
      const ax = px0, ay = py0, bx = px, by = py;
      const x1 = max(X0, floor(min(ax, bx) - 1.6)), x2 = min(W - 1, floor(max(ax, bx) + 1.6));
      const y1 = max(0, floor(min(ay, by) - 1.6)), y2 = min(H - 1, floor(max(ay, by) + 1.6));
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy + 1e-9;
      for (let y = y1; y <= y2; y++)
        for (let x = x1; x <= x2; x++) {
          const t = cl(((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / l2, 0, 1);
          const ex = x + 0.5 - (ax + t * dx), ey = y + 0.5 - (ay + t * dy);
          const v = 1 - sm(0.55, 1.45, sqrt(ex * ex + ey * ey));
          const q = y * 14 + (x - X0);
          if (v > cur[q]) cur[q] = v;
        }
    }
    px0 = px;
    py0 = py;
  }
  // Strip ground (navy at every Hue) and its marks: a row at each pKa, a column at each equivalence point.
  const gr = [C.pk[0] * PHROW, C.pk[1] * PHROW, C.pk[2] * PHROW];
  const ground = [0, 0, 0];
  hsv(0.65, 0.8, 0.2, ground);
  const eqc = [];
  for (let m = max(1, floor(S.xd - (HEADX - X0) / PXEQ) + 1); m <= floor(S.xd) + 1; m++) eqc.push(HEADX - (S.xd - m) * PXEQ);

  // two slow waves of hue run down the panel (31 s and 47 s a cycle), a few tens of degrees either side
  const hw = S.hw, hw2 = S.hw2, mir = S.A.mir, q = S.q, q2 = S.q2;
  for (let y = 0; y < H; y++) {
    hw[y] = env * (0.31 * sin(6.2832 * (y / 84 - T / 31 + S.ph5)) + 0.22 * sin(6.2832 * (y / 57 + T / 47 + S.ph6)));
    hw2[y] = y / 90 + T / 61;
  }
  for (let y = 0; y < H; y++) {
    const o = y * 12, b1 = rows[o], b2 = rows[o + 1], b3 = rows[o + 2], vr = rows[o + 3], g1 = rows[o + 4], g2 = rows[o + 5], g3 = rows[o + 6];
    const dyn = y + 0.5 - yn;
    // where a boundary runs nearly level the edge is softened sideways, so it does not show as stairs
    const ya = y > 0 ? y - 1 : y, yb = y < H - 1 ? y + 1 : y, sp = 0.5 / (yb - ya);
    const e1 = 1.3 + cl(abs(rows[yb * 12] - rows[ya * 12]) * sp, 0, 7), e2 = 1.3 + cl(abs(rows[yb * 12 + 1] - rows[ya * 12 + 1]) * sp, 0, 7), e3 = 1.3 + cl(abs(rows[yb * 12 + 2] - rows[ya * 12 + 2]) * sp, 0, 7);
    const lamp = 1 + 0.36 * exp(-(dyn * dyn) / 300);
    const rv = 1 + 0.22 * rip[y];
    const c0r = rc[o], c0g = rc[o + 1], c0b = rc[o + 2], c1r = rc[o + 3], c1g = rc[o + 4], c1b = rc[o + 5];
    const c2r = rc[o + 6], c2g = rc[o + 7], c2b = rc[o + 8], c3r = rc[o + 9], c3g = rc[o + 10], c3b = rc[o + 11];
    for (let x = 0; x < W; x++) {
      const xc = x + 0.5;
      let r, g, b;
      if (x < XR) {
        cover(xc, b1, b2, b3, g1, g2, g3, e1, e2, e3, q);
        if (mir > 0.999) cover(XR - xc, b1, b2, b3, g1, g2, g3, e1, e2, e3, q);
        else if (mir > 0.001) {
          // a turning acid shows both its stackings at once
          cover(XR - xc, b1, b2, b3, g1, g2, g3, e1, e2, e3, q2);
          for (let i = 0; i < 5; i++) q[i] += (q2[i] - q[i]) * mir;
        }
        let w0 = q[0] * rows[o + 7], w1 = q[1] * rows[o + 8], w2 = q[2] * rows[o + 9], t3 = q[3] * rows[o + 10];
        const wn = 1 / (w0 + w1 + w2 + t3 + 1e-6);
        w0 *= wn, w1 *= wn, w2 *= wn, t3 *= wn;
        const ridge = q[4];
        r = w0 * c0r + w1 * c1r + w2 * c2r + t3 * c3r;
        g = w0 * c0g + w1 * c1g + w2 * c2g + t3 * c3g;
        b = w0 * c0b + w1 * c1b + w2 * c2b + t3 * c3b;
        const th = hw[y] + 0.22 * sin(6.2832 * (x / 150 + hw2[y])), cs = cos(th), sn = sin(th) * 0.57735, k1 = (1 - cs) / 3;
        const r0 = r, g0 = g, b0 = b;
        r = r0 * (cs + k1) + g0 * (k1 - sn) + b0 * (k1 + sn);
        g = r0 * (k1 + sn) + g0 * (cs + k1) + b0 * (k1 - sn);
        b = r0 * (k1 - sn) + g0 * (k1 + sn) + b0 * (cs + k1);
        const hz = 0.5 + 0.5 * lat(S.sc, x, y), v = vr * lamp * rv * (0.82 + 0.5 * hz * hz) * (1 + 0.5 * ridge);
        r *= v, g *= v, b *= v;
        // gold, orange and olive turn to brown when dim: wherever the colour has red and green but little blue, keep it bright
        const mx = max(r, g, b) + 1e-4, lo = min(r, g);
        const mud = sm(0.12, 0.4, lo / mx) * (1 - sm(0.35, 0.7, b / mx));
        const goal = 0.8 + 0.1 * sm(0.6, 1, lo / mx);
        if (mud > 0 && mx < goal) {
          const lift = 1 + (mud * (goal - mx)) / mx;
          r *= lift, g *= lift, b *= lift;
        }
        const rl = 0.3 * ridge;
        r += rl * (v - r), g += rl * (v - g), b += rl * (v - b);
      } else if (x === XR) {
        r = ground[0] * 0.3, g = ground[1] * 0.3, b = ground[2] * 0.3;
      } else {
        r = ground[0], g = ground[1], b = ground[2];
        for (let k = 0; k < 3; k++) {
          const dg = abs(y + 0.5 - gr[k]);
          if (dg < 0.9) {
            const l = 0.3 * (1 - dg / 0.9), q = o + (k + 1) * 3;
            r += l * rc[q], g += l * rc[q + 1], b += l * rc[q + 2];
          }
        }
        for (let m = 0; m < eqc.length; m++) {
          const de = abs(xc - eqc[m]);
          if (de < 1) {
            const l = 0.16 * (1 - de);
            r += l, g += l, b += l;
          }
        }
        const cv = cur[y * 14 + (x - X0)];
        if (cv > 0) {
          r += cv * (ned[0] - r), g += cv * (ned[1] - g), b += cv * (ned[2] - b);
        }
      }
      const p = (y * W + x) * 3;
      buf[p] = r, buf[p + 1] = g, buf[p + 2] = b;
    }
  }
  // the ribbons get a light vertical blur, so the edges of bands that run nearly level do not show as stairs
  for (let x = 0; x < XR; x++) {
    let pr = buf[x * 3], pg = buf[x * 3 + 1], pb = buf[x * 3 + 2];
    for (let y = 0; y < H; y++) {
      const p = (y * W + x) * 3, q = y < H - 1 ? p + W * 3 : p;
      const r = buf[p], g = buf[p + 1], b = buf[p + 2];
      buf[p] = 0.25 * pr + 0.5 * r + 0.25 * buf[q], buf[p + 1] = 0.25 * pg + 0.5 * g + 0.25 * buf[q + 1], buf[p + 2] = 0.25 * pb + 0.5 * b + 0.25 * buf[q + 2];
      pr = r, pg = g, pb = b;
    }
  }
  // the needle across the whole width, rung by the drops
  for (let y = 0; y < H; y++) {
    const dyn = y + 0.5 - yn, nCore = exp(-(dyn * dyn) / 0.8), nGlow = exp(-(dyn * dyn) / 7);
    if (nGlow < 0.002) continue;
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3, rg = ringx[x];
      const ci = cl(nCore * (1 + 0.7 * rg), 0, 1), glow = 0.38 * nGlow * (1 + 0.5 * rg);
      buf[p] = buf[p] * (1 - ci) + ned[0] * (ci + glow);
      buf[p + 1] = buf[p + 1] * (1 - ci) + ned[1] * (ci + glow);
      buf[p + 2] = buf[p + 2] * (1 - ci) + ned[2] * (ci + glow);
    }
  }
  // falling drops: a 2 LED head and a tail that thins over about 9 LEDs
  for (const dr of S.drops) {
    const x0 = floor(dr.x);
    for (let yy = max(0, floor(dr.y) - 10); yy <= min(H - 1, floor(dr.y)); yy++) {
      const w = exp(-(dr.y - yy) / 3.2) * 0.92;
      for (let dx = 0; dx <= 1; dx++) {
        const xx = x0 + dx;
        if (xx < 0 || xx >= W) continue;
        const p = (yy * W + xx) * 3;
        buf[p] += w * (1 - buf[p]), buf[p + 1] += w * (1 - buf[p + 1]), buf[p + 2] += w * (1 - buf[p + 2]);
      }
    }
  }
  // One last gain: the 900 s mean of the brightest channel sat at 121 of 255 at the opening knobs, a point over the 120 the study keeps.
  const G = 255 * 0.94;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, (cl(buf[p], 0, 1) * G + 0.5) | 0, (cl(buf[p + 1], 0, 1) * G + 0.5) | 0, (cl(buf[p + 2], 0, 1) * G + 0.5) | 0);
    }
}
