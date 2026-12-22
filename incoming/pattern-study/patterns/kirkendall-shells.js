// ===== Patternflow pattern =====
// Title:   Kirkendall Shells
// Family:  kirkendall
// Idea:    A micrograph of a dark cool charcoal substrate scattered with about twenty faceted metal nanocrystals, each at its own stage of turning into a hollow oxide shell: a silver-blue metal crystal with a glint takes a cool oxide wall, verdigris, teal, ultramarine or violet with a thin iridescent film along its edges and one flat shade for each of its sides, that grows outward fast and then ever more slowly, the metal inside shrinks, near-black voids with bright rims open on the boundary between metal and oxide, creep along it and run together into one big hole, the hollow crystal stands for a while and then cracks and fades, while a fresh grain lands somewhere else, so the panel always holds every stage at once; how the holes open, creep and merge is a schedule of the picture's own, not a solved model.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Kirkendall effect: a molybdenum marker wire laid between brass and copper moved toward the brass, because zinc leaves faster than copper replaces it and the vacancies it leaves behind gather into voids (Ernest Kirkendall 1942; Smigelskas and Kirkendall 1947; L. S. Darken 1948 gave the marker velocity v = (D_A - D_B) dc/dx; years from memory), and its nanoscale use, cobalt nanoparticles that turn into hollow oxide or sulphide shells (Yadong Yin, Robert Rioux, Can Erdonmez, Steven Hughes, Gabor Somorjai and Paul Alivisatos, Science, 2004; year from memory), with the oxide wall thickening as the square root of time (Carl Wagner's parabolic law, 1933, from memory), pattern round 319
// Round:   319
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Heat=0.5..4, Mismatch=-1..1, Size=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together with its brightness kept. At 0 the metal is silver-blue, each grain's oxide is somewhere between violet, ultramarine, teal and verdigris green with a thin film that runs from teal through blue and violet to pink along its edges, the holes are near-black with an ice-white rim and the substrate is a cool dark charcoal; at 0.25 the oxides are green, yellow-green and olive, at 0.5 amber, rose and salmon, at 0.75 magenta and violet.
// Knob 2: Heat. 0.5 to 4, opening at 2. The temperature the grains are held at: every reaction runs e^(0.34 (K2 - 2)) times as fast, 0.6 times at 0.5 and 2 times at 4, and the oxide film's colours slide 0.12 of a turn along its loop from 2 to 4 while a faint glow rises round the grains and the oxide brightens a little. A grain lives about 100 s at 2, 50 s at 4 and 165 s at 0.5, and a small one lives shorter than a big one at every setting.
// Knob 3: Mismatch. -1 to 1, opening at 0. The ratio of the two diffusivities, M = e^(1.1 + 1.1 K3): 1 at -1, 3 at 0, 9 at 1. The share of the vacancies that gather into holes is 1 - 1/M. At -1 no hole opens and the grain turns into a solid oxide ball that keeps a faint marker ring on its first surface; at 0 the one hole that is left is 0.64 of the grain's first radius across; at 1, 0.81, and the wall is thin.
// Knob 4: Size. -1 to 1, opening at 0.06. How big the grains are and so how many: the mean first radius is 6.6 LED at the opening, 4.7 at -1 and 9.0 at 1, and the number of grains follows from the area, 21 at the opening, 39 at -1 and 12 at 1. Turn it and the grains of the wrong size crack and are replaced within half a minute, and the big ones have more holes, up to six, against one or two in a small grain.
//
// The model, and what it chooses. A grain is a disc of metal of radius R0, cut to its crystal outline, that turns into oxide from its outside. The metal ions run out through the oxide faster than the oxygen runs in, so the wall grows outward, and its thickness follows the parabolic law: with the reaction clock s running from 0 to 1, the front moves in as u = sqrt(s), the metal radius is R0 (1 - u) and the outer radius R0 (1 + (0.08 + 0.16 phi) u), phi = 1 - 1/M. The holes are not integrated. The hole that one grain ends with has radius 0.9 R0 phi^0.85, a choice, and it is split among one to six holes at least 1.5 LED across that open at s = 0.05 to 0.09 on the edge of the metal, where they bite into the disc. Each small hole slides along the edge to the big one and gives it its area over a stretch of s of 0.09, one after another from s = 0.15 on, nearest first (a merge schedule in place of vacancy diffusion and of Ostwald ripening), the whole hole grows to its final size over the rest of the run, lies off to one side of the metal that is left, and goes to the middle as the last of the metal runs out at s = 1. Where holes touch they join through a neck. Every constant is a choice made for the picture, and none was fitted to data.
// How it is drawn. Each grain is a crystal with an uneven outline of five to seven sides, a little stretched and with its corners rounded, and every side has its own flat shade by how squarely it faces a lamp that wanders on 31 and 67 second swings, so the facets glint in turn. The oxide runs from a dark edge through the grain's own mid colour to a pale inner edge, with faint growth zones that follow the outline, and a thin iridescent film on both edges. The metal is a smooth disc with a glint, the holes are ragged and near-black with a bright rim on the wall the lamp reaches.
// A grain's life, in seconds of its own clock: bare for 3 to 10, the shell growing for 62 to 84, the hollow standing for 6 to 14, then cracking and fading over 7 to 11. Each grain's clock runs at its own pace, faster for a small grain (R0 to the power -0.8) and by a random temperature of about 30%, so no two are in step. A new grain lands where the biggest gap is, among a few random tries, and the substrate under it never repeats: slow haze that drifts on 20 to 70 second swings and a fine mottle on 40 to 100 second ones.

const W = 64, H = 128, NP = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, atan2, pow, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const rnd = () => Math.random();
const R = (a, b) => a + (b - a) * rnd();
const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 2;

const MAXS = 42;        // slots
const NV = 6;           // voids a grain can hold
const DM = 0.09;        // how long a merge of two voids takes, in s
const NODE = 16;        // substrate haze grid pitch
const NODEF = 8;        // substrate mottle grid pitch

// ---- colours, written as they should look on the panel, pre-divided by its 1.62 saturation ----
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
const PRE = 1 / 1.62;
function rot(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const r = y + (c[0] - y) * PRE, g = y + (c[1] - y) * PRE, b = y + (c[2] - y) * PRE;
  return [cl(m00 * r + m01 * g + m02 * b, 0, 255), cl(m10 * r + m11 * g + m12 * b, 0, 255), cl(m20 * r + m21 * g + m22 * b, 0, 255)];
}
const SRC = {
  subA: [24, 29, 38], subB: [60, 71, 88],
  met0: [50, 64, 92], met1: [128, 148, 178], met2: [206, 220, 238],
  d0: [56, 32, 116], m0: [104, 78, 204], b0: [188, 176, 244],
  d1: [22, 38, 118], m1: [46, 88, 204], b1: [150, 196, 252],
  d2: [16, 54, 104], m2: [34, 142, 176], b2: [146, 226, 222],
  d3: [18, 64, 84], m3: [52, 172, 126], b3: [176, 238, 192],
  iA: [64, 196, 176], iB: [72, 124, 232], iC: [152, 98, 226], iD: [214, 112, 196],
  rim: [176, 226, 240], void: [10, 12, 22], vrim: [190, 228, 240], glow: [50, 110, 160],
};
let PAL = null;
function buildPalette(h) {
  setHue(h);
  PAL = {};
  for (const k in SRC) PAL[k] = rot(SRC[k]);
}

let qr = 0, qg = 0, qb = 0;
// three stops, k from 0 to 1
function ramp3(a, b, c, k) {
  if (k < 0.5) {
    const t = k * 2;
    qr = a[0] + (b[0] - a[0]) * t; qg = a[1] + (b[1] - a[1]) * t; qb = a[2] + (b[2] - a[2]) * t;
  } else {
    const t = k * 2 - 1;
    qr = b[0] + (c[0] - b[0]) * t; qg = b[1] + (c[1] - b[1]) * t; qb = b[2] + (c[2] - b[2]) * t;
  }
}
// four stops round a loop, t from 0 to 1 and back to the first
function ramp4(a, b, c, d, t) {
  t = (t - floor(t)) * 4;
  const i = floor(t), f = t - i;
  const x = i === 0 ? a : i === 1 ? b : i === 2 ? c : d, y = i === 0 ? b : i === 1 ? c : i === 2 ? d : a;
  qr = x[0] + (y[0] - x[0]) * f; qg = x[1] + (y[1] - x[1]) * f; qb = x[2] + (y[2] - x[2]) * f;
}
function angdiff(to, from) {
  let d = (to - from) % TAU;
  if (d > PI) d -= TAU;
  if (d < -PI) d += TAU;
  return d;
}

// the outline of a crystal: an uneven polygon of five to eight sides with its corners rounded, as radius
// against angle in NB steps, and which side each step belongs to, and each side's outward normal
const NB = 90;
function crystal(P) {
  const n = P.nf;
  const w = [];
  let tw = 0;
  for (let k = 0; k < n; k++) { w.push(R(0.4, 1.9)); tw += w[k]; }
  const ar = R(0.74, 1), ra = R(0, PI), cr0 = cos(ra), sr0 = sin(ra);
  const vx = [], vy = [], va = [];
  let a = P.fa;
  for (let k = 0; k < n; k++) {
    const r = R(0.84, 1.1);
    const ux = cos(a) * r, uy = sin(a) * r * ar;
    va.push(a); vx.push(ux * cr0 - uy * sr0); vy.push(ux * sr0 + uy * cr0);
    a += (TAU * w[k]) / tw;
  }
  P.fnx = new Float32Array(8); P.fny = new Float32Array(8);
  for (let k = 0; k < n; k++) {
    const ex = vx[(k + 1) % n] - vx[k], ey = vy[(k + 1) % n] - vy[k];
    const l = sqrt(ex * ex + ey * ey) || 1;
    P.fnx[k] = ey / l; P.fny[k] = -ex / l;
  }
  P.shape = new Float32Array(NB); P.side = new Uint8Array(NB);
  const raw = new Float32Array(NB);
  for (let b = 0; b < NB; b++) {
    const th = P.fa + (TAU * (b + 0.5)) / NB, dx = cos(th), dy = sin(th);
    let best = 1, bk = 0;
    for (let k = 0; k < n; k++) {
      const Ax = vx[k], Ay = vy[k], Bx = vx[(k + 1) % n], By = vy[(k + 1) % n];
      const den = dx * (By - Ay) - dy * (Bx - Ax);
      if (abs(den) < 1e-6) continue;
      const t = (Ax * By - Ay * Bx) / den;
      // the ray meets this edge inside it when its corner angles bracket the ray
      const ca = Ax * dy - Ay * dx, cb = Bx * dy - By * dx;
      if (t > 0 && ca * cb <= 0 && (Ax * dx + Ay * dy > -0.5 || t > 0)) { best = t; bk = k; break; }
    }
    raw[b] = best; P.side[b] = bk;
  }
  let sum = 0;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = raw.slice();
    for (let b = 0; b < NB; b++) raw[b] = 0.25 * tmp[(b + NB - 1) % NB] + 0.5 * tmp[b] + 0.25 * tmp[(b + 1) % NB];
  }
  for (let b = 0; b < NB; b++) sum += raw[b];
  const mean = sum / NB;
  for (let b = 0; b < NB; b++) P.shape[b] = raw[b] / mean;
}

// ---- one grain ---------------------------------------------------------------------------------
function newGrain(x, y, R0) {
  const inc = R(3, 10), Tc = R(62, 84), dwell = R(6, 14);
  const nf = 5 + floor(rnd() * 3);  // sides of the crystal
  const ncr = 2 + floor(rnd() * 3);
  const cr = [], cd = [], cw = [], cl2 = [];
  let a0 = R(0, TAU);
  for (let k = 0; k < ncr; k++) {
    a0 += R(0.9, 2.4);
    cr.push(a0); cd.push(R(0, 0.35)); cw.push(R(0.6, 1.1)); cl2.push(R(0.7, 1.25));
  }
  const P = {
    x, y, R0, jit: exp(0.26 * gauss()), inc, Tc, endAt: inc + Tc + dwell, endLen: R(7, 11),
    age: 0, tone: R(-1, 1), hue: R(-1, 1), hs: R(0.86, 1.12), nf, fa: R(0, TAU), ip: rnd(), fl: new Float32Array(8), seed: rnd() * 100, ncr, cr, cd, cw, cl: cl2,
    nv: -1, sn: R(0.05, 0.09), r0: 1.8,
    th: new Float32Array(NV), sh: new Float32Array(NV), mt: new Float32Array(NV),
    qj: new Float32Array(NV), pj: new Float32Array(NV),
    vx: new Float32Array(NV), vy: new Float32Array(NV), vr: new Float32Array(NV), nvis: 0,
  };
  crystal(P);
  return P;
}
// the reaction clock s, from 0 to 1, and the stage after it
function clockOf(P) {
  const a = min(P.age, P.endAt);
  return cl((a - P.inc) / P.Tc, 0, 1);
}
function nucleate(P, phi) {
  const n = cl(floor(0.62 * P.R0 * sqrt(phi) + 0.4), 1, NV);
  P.nv = n;
  P.r0 = 1.5 + 0.1 * (P.R0 - 6);
  let tot = 0, th = R(0, TAU);
  for (let j = 0; j < n; j++) {
    P.th[j] = th;
    th += (TAU / n) * R(0.45, 1.55);
    P.sh[j] = (j === 0 ? 1.4 : 1) * R(0.6, 1.4);
    tot += P.sh[j];
  }
  for (let j = 0; j < n; j++) P.sh[j] /= tot;
  // the holes nearest the big one merge first
  const order = [];
  for (let j = 1; j < n; j++) order.push(j);
  order.sort((a, b) => abs(angdiff(P.th[a], P.th[0])) - abs(angdiff(P.th[b], P.th[0])));
  const step = n > 4 ? 0.09 : 0.13;
  for (let k = 0; k < order.length; k++) P.mt[order[k]] = P.sn + 0.1 + step * k * R(0.85, 1.15) + R(0, 0.04);
}
// where each hole is and how big, from the clock, for the mismatch phi and the outer radius Ro
function voidsOf(P, s, phi, Ro) {
  P.nvis = 0;
  const n = P.nv;
  if (n <= 0) return;
  const rvF = 0.9 * P.hs * P.R0 * pow(phi, 0.85);
  const nuc = sm((s - P.sn) / 0.05);
  if (nuc <= 0 || rvF < 1.2) return;
  const base = P.r0 * sqrt(n);
  const g = 1 + (rvF / base - 1) * sm((s - P.sn) / 0.9);
  const rm = P.R0 * (1 - sqrt(s));
  let sh0 = P.sh[0];
  for (let j = 1; j < n; j++) {
    const p = cl((s - P.mt[j]) / DM, 0, 1);
    P.pj[j] = sm(p);
    P.qj[j] = sm((p - 0.5) / 0.5);
    sh0 += P.sh[j] * P.qj[j];
  }
  for (let j = 0; j < n; j++) {
    let share, ang;
    if (j === 0) { share = sh0; ang = P.th[0]; }
    else { share = P.sh[j] * (1 - P.qj[j]); ang = P.th[j] + angdiff(P.th[0], P.th[j]) * P.pj[j]; }
    const r = base * g * sqrt(share) * nuc;
    if (r < 0.9) continue;
    // a small hole bites the edge of the metal; the big one lies off to one side of what is left of it
    // and goes to the middle only as the last of the metal runs out
    let rho = rm - 0.55 * r;
    if (j === 0) {
      const lam = sm((s - 0.3) / 0.2);
      rho += (0.9 * r) * lam;
      rho *= 1 - sm((s - 0.7) / 0.3);
    }
    rho = min(rho, Ro - 1.7 - r);
    if (rho < 0) rho = 0;
    const i = P.nvis++;
    P.vx[i] = cos(ang) * rho; P.vy[i] = sin(ang) * rho; P.vr[i] = r;
  }
}

// ---- the whole panel's state -------------------------------------------------------------------
function targets(S) {
  const k = S.k;
  S.Rm = 6.6 * exp(0.33 * (k[3] - 0.06));
  S.N = cl(Math.round(21 * pow(6.6 / S.Rm, 1.8)), 10, MAXS);
  S.hf = exp(0.34 * (k[1] - 2));
  S.phi = 1 - exp(-(1.1 + 1.1 * k[2]));
}
function placeFor(S, R0) {
  const rr = R0 * 1.1 + 0.6;
  const m = max(0, R0 * 1.2 - 2.2);
  const cx = [], cy = [], cc = [];
  let best = -1e9;
  for (let c = 0; c < 44; c++) {
    const x = R(m, W - m), y = R(m, H - m);
    let clr = 1e9;
    for (let i = 0; i < MAXS; i++) {
      const P = S.slot[i];
      if (!P) continue;
      const d = sqrt((x - P.x) * (x - P.x) + (y - P.y) * (y - P.y)) - (P.R0 * 1.1 + 0.6) - rr;
      if (d < clr) clr = d;
    }
    for (const g of S.vac) {
      const d = sqrt((x - g.x) * (x - g.x) + (y - g.y) * (y - g.y)) - g.r * 0.8 - rr;
      if (d < clr) clr = d;
    }
    cx.push(x); cy.push(y); cc.push(clr);
    if (clr > best) best = clr;
  }
  if (best < -1.5) return null;
  const ok = [];
  for (let c = 0; c < cc.length; c++) if (cc[c] >= best - 2.5) ok.push(c);
  const c = ok[floor(rnd() * ok.length)];
  return [cx[c], cy[c]];
}
function spawn(S, i) {
  const R0 = S.Rm * R(0.78, 1.3);
  const p = placeFor(S, R0);
  if (!p) { S.wait[i] = R(0.6, 1.5); return; }
  S.slot[i] = newGrain(p[0], p[1], R0);
}
function stepModel(S, dt) {
  const hf = S.hf;
  S.retire -= dt;
  for (let i = 0; i < MAXS; i++) {
    const P = S.slot[i];
    if (!P) {
      if (i < S.N) {
        S.wait[i] -= dt * hf;
        if (S.wait[i] <= 0) spawn(S, i);
      }
      continue;
    }
    P.age += dt * hf * pow(6.6 / P.R0, 0.8) * P.jit;
    if (P.nv < 0 && clockOf(P) >= P.sn) nucleate(P, max(S.phi, 0.05));
    if (P.age >= P.endAt + P.endLen) {
      S.vac.push({ x: P.x, y: P.y, r: P.R0 * 1.1 + 0.6, t: S.t });
      S.slot[i] = null;
      S.wait[i] = R(0.5, 8);
    }
  }
  for (let i = S.vac.length - 1; i >= 0; i--) if (S.t - S.vac[i].t > 12) S.vac.splice(i, 1);
  // a grain of the wrong size, or one too many, is sent to its end
  if (S.retire <= 0) {
    S.retire = 1.2;
    let live = 0;
    for (let i = 0; i < MAXS; i++) if (S.slot[i] && S.slot[i].age < S.slot[i].endAt) live++;
    let pick = -1, bad = 0;
    for (let i = 0; i < MAXS; i++) {
      const P = S.slot[i];
      if (!P || P.age >= P.endAt) continue;
      const q = P.R0 / S.Rm;
      const off = q > 1.45 ? q / 1.45 : q < 0.72 ? 0.72 / q : 0;
      if (off > bad) { bad = off; pick = i; }
    }
    if (pick < 0 && live > S.N) {
      let old = -1;
      for (let i = 0; i < MAXS; i++) {
        const P = S.slot[i];
        if (P && P.age < P.endAt && (old < 0 || P.age > S.slot[old].age)) old = i;
      }
      pick = old;
    }
    if (pick >= 0 && (bad > 0 || live > S.N) && rnd() < 0.8) S.slot[pick].endAt = S.slot[pick].age;
  }
}
function initState(tk) {
  const S = {
    t: 0, hue: -1, k: tk.slice(), slot: new Array(MAXS).fill(null), wait: new Float32Array(MAXS), vac: [], retire: 1.2,
    N: 22, Rm: 6, hf: 1, phi: 0.667,
    buf: new Float32Array(NP * 3), grain: new Float32Array(NP),
    nb: new Float32Array(((W / NODE) + 1) * ((H / NODE) + 1)), nf1: [], nf2: [], np1: [], np2: [],
    mb: new Float32Array(((W / NODEF) + 1) * ((H / NODEF) + 1)), mf: [], mp: [],
    Lx: -0.59, Ly: -0.81, Lz: 0.55,
  };
  targets(S);
  for (let p = 0; p < NP; p++) S.grain[p] = rnd() - 0.5;
  for (let n = 0; n < S.nb.length; n++) {
    S.nf1.push(R(0.014, 0.04)); S.nf2.push(R(0.022, 0.055));
    S.np1.push(R(0, TAU)); S.np2.push(R(0, TAU));
  }
  for (let n = 0; n < S.mb.length; n++) { S.mf.push(R(0.01, 0.025)); S.mp.push(R(0, TAU)); }
  S.t0 = R(0, 500);
  // a population caught mid-life: each slot is at a random point of its own life
  for (let i = 0; i < S.N; i++) {
    const wait0 = R(0.5, 8);
    const P = newGrain(0, 0, S.Rm * R(0.78, 1.3));
    const r = R(0, wait0 + P.endAt + P.endLen);
    if (r < wait0) { S.wait[i] = wait0 - r; continue; }
    const pos = placeFor(S, P.R0);
    if (!pos) { S.wait[i] = R(0.5, 8); continue; }
    P.x = pos[0]; P.y = pos[1];
    P.age = r - wait0;
    // its holes, if it is already past nucleation, are set from the clock it has reached
    if (clockOf(P) >= P.sn) nucleate(P, max(S.phi, 0.05));
    S.slot[i] = P;
  }
  // thirty seconds at these knobs, so that the heat has already told on the stages
  for (let n = 0; n < 120; n++) { S.t += 0.25; stepModel(S, 0.25); }
  return S;
}

export function setup(params) {
  params.S = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const tk = [cl(kv[0], 0, 1), cl(kv[1], 0.5, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  if (!params.S) { params.S = initState(tk); return; }
  const S = params.S;
  const d = cl(dt || 0, 0, 0.1);
  const a = 1 - exp(-d / 0.35);
  S.k[0] = tk[0];
  for (let i = 1; i < 4; i++) S.k[i] += (tk[i] - S.k[i]) * a;
  targets(S);
  S.t += d;
  if (d > 0) stepModel(S, d);
}

// ---- drawing -----------------------------------------------------------------------------------
function drawSubstrate(S) {
  const buf = S.buf, t = S.t + S.t0;
  const GXN = W / NODE + 1, GXF = W / NODEF + 1;
  for (let n = 0; n < S.nb.length; n++) S.nb[n] = 0.5 + 0.42 * sin(TAU * S.nf1[n] * t + S.np1[n]) + 0.3 * sin(TAU * S.nf2[n] * t + S.np2[n]);
  for (let n = 0; n < S.mb.length; n++) S.mb[n] = 0.12 * sin(TAU * S.mf[n] * t + S.mp[n]);
  const A = PAL.subA, B = PAL.subB;
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / NODE, iy = floor(fy), ty = sm(fy - iy);
    const gy = (y + 0.5) / NODEF, jy = floor(gy), uy = sm(gy - jy);
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / NODE, ix = floor(fx), tx = sm(fx - ix);
      const o = iy * GXN + ix;
      let b = (S.nb[o] * (1 - tx) + S.nb[o + 1] * tx) * (1 - ty) + (S.nb[o + GXN] * (1 - tx) + S.nb[o + GXN + 1] * tx) * ty;
      const gx = (x + 0.5) / NODEF, jx = floor(gx), ux = sm(gx - jx);
      const m = jy * GXF + jx;
      b += (S.mb[m] * (1 - ux) + S.mb[m + 1] * ux) * (1 - uy) + (S.mb[m + GXF] * (1 - ux) + S.mb[m + GXF + 1] * ux) * uy;
      const p = y * W + x, q = p * 3, gr = S.grain[p] * 7;
      buf[q] = A[0] + (B[0] - A[0]) * b + gr;
      buf[q + 1] = A[1] + (B[1] - A[1]) * b + gr;
      buf[q + 2] = A[2] + (B[2] - A[2]) * b + gr;
    }
  }
}
// what a grain is at this moment: its clock s, the end stage e, the radii and the alpha
function stateOf(S, P) {
  const s = clockOf(P), u = sqrt(s);
  const phi = S.phi;
  const Ro = P.R0 * (1 + (0.08 + 0.16 * phi) * u);
  const rm = P.R0 * (1 - u);
  const e = cl((P.age - P.endAt) / P.endLen, 0, 1);
  const alpha = sm(P.age / 2.5) * (1 - sm((e - 0.5) / 0.5));
  return { s, u, Ro, rm, e, alpha };
}
function drawShadows(S, P, st) {
  const buf = S.buf;
  const sx = P.x - S.Lx * 2.3, sy = P.y - S.Ly * 2.3;
  const rb = st.Ro + 6;
  const x0 = max(0, floor(P.x - rb)), x1 = min(W - 1, ceil(P.x + rb));
  const y0 = max(0, floor(P.y - rb)), y1 = min(H - 1, ceil(P.y + rb));
  const hot = cl((S.k[1] - 2) / 2, -0.5, 1);
  const gl = PAL.glow;
  const gAmt = st.alpha * st.u * (0.14 + 0.1 * hot);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - sx, dy = y + 0.5 - sy;
      const sh = cl((st.Ro + 0.3 - sqrt(dx * dx + dy * dy)) / 3.2 + 0.5, 0, 1) * 0.42 * st.alpha;
      const ex = x + 0.5 - P.x, ey = y + 0.5 - P.y;
      const rho = sqrt(ex * ex + ey * ey);
      const q = (y * W + x) * 3;
      if (sh > 0) { const f = 1 - sh; buf[q] *= f; buf[q + 1] *= f; buf[q + 2] *= f; }
      if (rho > st.Ro - 1 && gAmt > 0.004) {
        const g = gAmt * exp(-(rho - st.Ro) / 2.8);
        buf[q] += gl[0] * g; buf[q + 1] += gl[1] * g; buf[q + 2] += gl[2] * g;
      }
    }
  }
}
function drawBody(S, P, st) {
  const buf = S.buf;
  const { Lx, Ly, Lz } = S;
  const phi = S.phi;
  const cx = P.x, cy = P.y, Ro = st.Ro, rm = st.rm, R0 = P.R0, s = st.s, e = st.e;
  voidsOf(P, s, phi, Ro);
  const nvis = P.nvis;
  let vb = 0;
  for (let j = 0; j < nvis; j++) vb = max(vb, sqrt(P.vx[j] * P.vx[j] + P.vy[j] * P.vy[j]) + P.vr[j]);
  vb += 2.5;
  const rb = Ro + 1.5;
  const x0 = max(0, floor(cx - rb)), x1 = min(W - 1, ceil(cx + rb));
  const y0 = max(0, floor(cy - rb)), y1 = min(H - 1, ceil(cy + rb));
  const hot = cl((S.k[1] - 2) / 2, -0.5, 1);
  const metA = (1 - sm((s - 0.45) / 0.3)) * (rm > 0.5 ? 1 : 0);
  const mark = (1 - phi) * (1 - phi) * st.u;
  const cool = 1 - 0.35 * sm(e / 0.5);
  const tone = P.tone * 0.2 + 0.08 * hot;
  const tt = S.t + S.t0;
  const light = (1 + 0.12 * sin(TAU * tt / (17 + 0.12 * P.seed) + P.seed)) * (1 + 0.08 * sin(TAU * tt / (41 + 0.2 * P.seed) + P.seed * 2));
  const { rim, met0, met1, met2, iA, iB, iC, iD } = PAL;
  // each grain's own oxide, somewhere on the way from violet through ultramarine and teal to verdigris
  const hu = (P.hue + 1) * 1.5, hi = hu > 2.999 ? 2 : floor(hu), hf = hu - hi;
  const mixc = (a, b) => [a[0] + (b[0] - a[0]) * hf, a[1] + (b[1] - a[1]) * hf, a[2] + (b[2] - a[2]) * hf];
  const oxi0 = mixc(PAL['d' + hi], PAL['d' + (hi + 1)]), oxm = mixc(PAL['m' + hi], PAL['m' + (hi + 1)]), oxi2 = mixc(PAL['b' + hi], PAL['b' + (hi + 1)]);
  const vcol = PAL.void, vrim = PAL.vrim;
  // the facets: one flat shade for each side of the crystal, by how squarely it faces the lamp
  for (let k = 0; k < P.nf; k++) P.fl[k] = P.fnx[k] * Lx + P.fny[k] * Ly;
  const irPh = P.ip + 0.12 * hot + 0.14 * sin(TAU * tt / 43 + P.seed);
  // the primary hole's size, for where the cracks start
  let rin = 0;
  for (let j = 0; j < nvis; j++) rin = max(rin, P.vr[j]);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const rho = sqrt(dx * dx + dy * dy);
      // a nanocrystal is not a circle: the outline is an uneven polygon with rounded corners
      const th = atan2(dy, dx);
      let tb = ((th - P.fa) / TAU) * NB - 0.5;
      tb -= floor(tb / NB) * NB;
      const b0 = floor(tb), bf = tb - b0, b1 = b0 + 1 === NB ? 0 : b0 + 1;
      const qf = P.shape[b0] * (1 - bf) + P.shape[b1] * bf;
      const Rl = Ro * qf * (1 + 0.02 * sin(3 * th + P.seed) + 0.015 * sin(5 * th + P.seed * 1.7));
      const fk = P.side[bf < 0.5 ? b0 : b1];
      const dO = rho - Rl;
      if (dO > 0.7) continue;
      let alpha = st.alpha * cl(0.5 - dO, 0, 1);
      if (alpha <= 0.002) continue;
      const inv = rho > 0.001 ? 1 / rho : 0;
      const nxs = dx * inv, nys = dy * inv;
      const ndl = nxs * Lx + nys * Ly;
      // cracks of the end stage
      if (e > 0) {
        for (let k = 0; k < P.ncr; k++) {
          const gk = sm((e - P.cd[k] * 0.4) / 0.3);
          if (gk <= 0) continue;
          const a = P.cr[k], ca = cos(a), sa = sin(a);
          const along = dx * ca + dy * sa;
          if (along < rin * 0.6) continue;
          const lk = gk * (Ro + 2) * P.cl[k];
          const perp = abs(-dx * sa + dy * ca - 0.8 * sin(along * 0.55 + P.seed + k * 2));
          const w = (0.45 + 0.4 * P.cw[k] * (1 - cl((along - rin) / Ro, 0, 1))) * (1 + 0.5 * e);
          const cg = cl(w - perp + 0.5, 0, 1) * cl(lk - along + 0.5, 0, 1);
          alpha *= 1 - cg;
        }
        if (alpha <= 0.002) continue;
      }
      // the voids
      let dV = 99, vnx = 0, vny = 0;
      if (nvis > 0 && rho < vb) {
        let best = 99;
        for (let j = 0; j < nvis; j++) {
          const ax = dx - P.vx[j], ay = dy - P.vy[j];
          const aa = atan2(ay, ax) + j * 1.7;
          const dj = sqrt(ax * ax + ay * ay) - P.vr[j] * (1 + 0.07 * sin(3 * aa + P.seed) + 0.05 * sin(5 * aa + P.seed * 1.9));
          if (dj < best) { best = dj; const il = 1 / (sqrt(ax * ax + ay * ay) + 0.001); vnx = ax * il; vny = ay * il; }
          if (dV === 99) dV = dj;
          else { const h = max(1.6 - abs(dV - dj), 0) / 1.6; dV = (dV < dj ? dV : dj) - h * h * 0.4; }
        }
      }
      // the oxide: a faceted wall with a bright inner edge, growth zones, a dark rim and a thin iridescent film at both edges
      const dM = rm > 0.5 ? rho - rm : 99;
      const din = min(dM, dV);
      const nz = sqrt(max(0, 1 - (rho * rho) / (Rl * Rl)));
      const diff = (dx / Rl) * Lx + (dy / Rl) * Ly + nz * Lz;
      const fl = P.fl[fk];
      const shade = (0.88 + 0.08 * diff + 0.5 * fl) * light;
      const gi = din < 90 ? exp(-max(din, 0) / 1.9) : 0;
      const rr = rho / qf;
      const tex = sin(dx * 0.8 + P.seed) * sin(dy * 0.7 + P.seed * 1.3) + 0.6 * sin(dx * 1.7 + P.seed * 2.1) * sin(dy * 1.3 + P.seed * 0.7);
      const kk = cl(0.3 + 0.34 * gi + 0.14 * (1 - rho / Rl) + tone + 0.07 * sin(rr * 2.3 + P.seed) + 0.05 * tex, 0, 1);
      ramp3(oxi0, oxm, oxi2, kk);
      let cr = qr * shade, cg2 = qg * shade, cb = qb * shade;
      const ro = sm((rho - (Rl - 1.4)) / 1.4);
      const eb = exp(-(Rl - rho) / 0.9) * (ndl > 0 ? pow(ndl, 1.5) : 0);
      cr = cr * (1 - 0.35 * ro) + rim[0] * 0.55 * eb;
      cg2 = cg2 * (1 - 0.35 * ro) + rim[1] * 0.55 * eb;
      cb = cb * (1 - 0.35 * ro) + rim[2] * 0.55 * eb;
      // the film: its colour runs round the ring and slides with the lamp and the heat
      const wi = 0.4 * exp(-(Rl - rho) / 1.1) + 0.26 * gi;
      if (wi > 0.01) {
        ramp4(iA, iB, iC, iD, irPh + th / TAU + 0.3 * ndl);
        const k2 = wi * 0.75;
        cr += (qr * (0.7 + 0.5 * shade) - cr) * k2; cg2 += (qg * (0.7 + 0.5 * shade) - cg2) * k2; cb += (qb * (0.7 + 0.5 * shade) - cb) * k2;
      }
      // a glint on a facet that squarely faces the lamp
      const gt = sm((fl - 0.78) / 0.2) * sm((rho / Rl - 0.5) / 0.3) * 0.26;
      cr += (rim[0] - cr) * gt; cg2 += (rim[1] - cg2) * gt; cb += (rim[2] - cb) * gt;
      if (mark > 0.02) {
        const mk = exp(-((rho - R0) * (rho - R0)) / 0.8) * 0.3 * mark;
        cr *= 1 - mk; cg2 *= 1 - mk; cb *= 1 - mk;
      }
      const gr = 1 + 0.06 * S.grain[y * W + x];
      cr *= gr; cg2 *= gr; cb *= gr;
      // the metal core: a smooth disc with a glint
      if (metA > 0.01) {
        const aM = cl(0.5 - dM, 0, 1) * metA;
        if (aM > 0) {
          const nzm = sqrt(max(0, 1 - (rho * rho) / (rm * rm)));
          const dm = (dx / rm) * Lx + (dy / rm) * Ly + nzm * Lz;
          ramp3(met0, met1, met2, cl(0.18 + 0.8 * dm, 0, 1));
          const hx = dx - Lx * rm * 0.42, hy = dy - Ly * rm * 0.42;
          const hh = hx * hx + hy * hy;
          const sp = 0.8 * exp(-hh / (0.05 * rm * rm + 0.5)) + 0.25 * exp(-hh / (0.3 * rm * rm + 1));
          const edge = exp(-abs(dM) / 0.8) * 0.2;
          const dk = 1 - 0.4 * sm((rho - (rm - 1.8)) / 1.8);
          let mr = (qr * light + (met2[0] - qr) * sp) * dk + rim[0] * edge * 0.4;
          let mg = (qg * light + (met2[1] - qg) * sp) * dk + rim[1] * edge * 0.4;
          let mb = (qb * light + (met2[2] - qb) * sp) * dk + rim[2] * edge * 0.4;
          cr += (mr - cr) * aM; cg2 += (mg - cg2) * aM; cb += (mb - cb) * aM;
        }
      }
      // a void: dark, with a bright rim on the wall the light reaches
      if (dV < 1) {
        const aV = cl(0.5 - dV, 0, 1);
        const ed = max(-dV, 0);
        const lit = 0.28 + 0.72 * max(0, -(vnx * Lx + vny * Ly));
        const rimk = min(1, 1.4 * exp(-ed / 1.15)) * lit;
        const vr = vcol[0] + (vrim[0] - vcol[0]) * rimk;
        const vg = vcol[1] + (vrim[1] - vcol[1]) * rimk;
        const vb2 = vcol[2] + (vrim[2] - vcol[2]) * rimk;
        cr += (vr - cr) * aV; cg2 += (vg - cg2) * aV; cb += (vb2 - cb) * aV;
      }
      cr *= cool; cg2 *= cool; cb *= cool;
      const q = (y * W + x) * 3;
      buf[q] += (cr - buf[q]) * alpha;
      buf[q + 1] += (cg2 - buf[q + 1]) * alpha;
      buf[q + 2] += (cb - buf[q + 2]) * alpha;
    }
  }
}

// the top of the range bends over, so that no channel passes 198 and the highlights keep their shape
function shoulder(v) {
  if (v <= 140) return v < 0 ? 0 : v | 0;
  const t = (v - 140) / 58;
  const th = t > 6 ? 1 : (exp(2 * t) - 1) / (exp(2 * t) + 1);
  return (140 + 58 * th) | 0;
}

export function draw(display, params) {
  if (!params.S) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.S;
  if (abs(S.k[0] - S.hue) > 0.002) { buildPalette(S.k[0]); S.hue = S.k[0]; }
  const ang = -2.25 + 0.5 * sin(TAU * (S.t + S.t0) / 67) + 0.35 * sin(TAU * (S.t + S.t0) / 31 + 1);
  S.Lx = cos(ang); S.Ly = sin(ang);
  drawSubstrate(S);
  const sts = [];
  for (let i = 0; i < MAXS; i++) {
    const P = S.slot[i];
    if (!P) { sts.push(null); continue; }
    const st = stateOf(S, P);
    sts.push(st);
    drawShadows(S, P, st);
  }
  for (let i = 0; i < MAXS; i++) if (sts[i]) drawBody(S, S.slot[i], sts[i]);
  const buf = S.buf;
  for (let p = 0; p < NP; p++) {
    const q = p * 3;
    display.setPixel(p % W, (p / W) | 0, shoulder(buf[q]), shoulder(buf[q + 1]), shoulder(buf[q + 2]));
  }
}
