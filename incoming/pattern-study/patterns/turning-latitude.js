// ===== Patternflow pattern =====
// Title:   Turning Latitude
// Family:  clairaut
// Idea:    A lit gourd-shaped vase stands the height of the panel and breathes, its two bulges and its neck swelling and pinching on unrelated clocks, while up to 52 geodesics wind round it, each keeping its own Clairaut constant, so that the lines whose constant is smaller than the neck pass through it and the rest turn back at the latitude where the radius falls to their constant, the turns marked by beads, and as the neck narrows you watch the lines flip one by one from passing to turning.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: geodesics (Johann Bernoulli, 1697), Clairaut's relation r sin(psi) = constant for geodesics on a surface of revolution (Alexis Clairaut, 1733), all from memory, pattern round 303
// Round:   303
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Breath=0..3, Lines=-1..1, Tilt=-1..1
//
// Knob 1: Hue. Turns every colour round the wheel together. At 0 the lines run from copper at the smallest constant through gold and mint to teal and deep blue at the largest, over a slate-blue body; 0.5 swaps the warm end for blue-green and the blue end for orange.
// Knob 2: Breath. How far and how fast the vase changes shape. The bulges move, widen and swell by 0.18 of their full swing at 0, 0.78 at the opening value 2 and 1.08 at 3, and the clocks run at 0.4 times the base rate at 0, 1.3 at 2 and 1.75 at 3. At 2 the neck's radius wanders between about 8 and 17 LEDs (its depth clock turns in 36 s, its place and width on clocks of 44 and 61 s), so every line with a constant in that range changes from passing to turning and back. At 0 the neck radius moves about 2 LEDs.
// Knob 3: Lines. How many geodesics: 10 at -1, 18 at the opening value 0, 52 at 1. The constants are laid out so any count spans the whole range from 5.5 to 21.5 LEDs, and a line added or taken away leaves the others where they are.
// Knob 4: Tilt. The angle at which you look down on the axis: 3 degrees at -1, almost side-on, where a turning latitude is a flat row of beads, 28 degrees at the opening value 0.06, and 58 degrees at 1, where each turning latitude is a wide ellipse, the top of the vase turns to face you and the far side of the surface shows through the near side.
//
// Exact: the surface of revolution r(z) is real and every curve is a true geodesic of it, integrated along arclength from ds^2 = (1 + r'^2) dz^2 + r^2 dtheta^2 with dtheta/ds = c / r^2 and z'' = F'(z) / 2 where z'^2 = F = (1 - c^2 / r^2) / (1 + r'^2), so the line turns smoothly where r = c, and the beads sit at those turns. Dressing: the profile itself (three raised-Gaussian parts on unrelated clocks and the rounded caps), the slow drift of each constant by a LED or so, the spin of each line round the axis at a rate proportional to its constant, the light and the dark body, the glass look of the far side, the glow, and the vertical stretch that keeps the vase filling the panel as it tips.

const W = 64, H = 128, HV = 122, CX = 31.5;
const { floor, ceil, min, max, abs, sqrt, sin, cos, tan, asin, exp, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const fr = (v) => v - floor(v);

// The profile is tabulated every half LED from the foot (z = 0) to the top (z = HV).
const TH = 0.5, NT = 245;
const NL = 52; // most lines
const MV = 340, CE = 170; // vertices kept per line, and where the launch point sits among them
const DS = 1.4; // arclength between vertices
const CLO = 5.5, CHI = 21.5, CB = 14.5; // constants run from CLO to CHI; the upper bulge can host lines up to CB

// ---- colour by constant ----
// [place along the constants, r, g, b]
const STOPS = [
  [0, 1, 0.5, 0.24], [0.2, 1, 0.8, 0.3], [0.42, 0.52, 1, 0.62], [0.6, 0.16, 0.88, 0.95], [0.8, 0.22, 0.5, 1], [1, 0.36, 0.28, 1],
];
const LUT_N = 64;
function paletteAt(u, out) {
  let j = 0;
  while (j < STOPS.length - 2 && u > STOPS[j + 1][0]) j++;
  const a = STOPS[j], b = STOPS[j + 1], t = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
  out[0] = a[1] + (b[1] - a[1]) * t;
  out[1] = a[2] + (b[2] - a[2]) * t;
  out[2] = a[3] + (b[3] - a[3]) * t;
}
// Hue turn about the grey axis, as a 3 x 3 matrix.
function hueMatrix(turn, m) {
  const a = TAU * turn, c = cos(a), s = sin(a);
  m[0] = 0.213 + c * 0.787 - s * 0.213; m[1] = 0.715 - c * 0.715 - s * 0.715; m[2] = 0.072 - c * 0.072 + s * 0.928;
  m[3] = 0.213 - c * 0.213 + s * 0.143; m[4] = 0.715 + c * 0.285 + s * 0.14; m[5] = 0.072 - c * 0.072 - s * 0.283;
  m[6] = 0.213 - c * 0.213 - s * 0.787; m[7] = 0.715 - c * 0.715 + s * 0.715; m[8] = 0.072 + c * 0.928 + s * 0.072;
}
function buildLUT(S, hue) {
  const m = S.hm, lut = S.lut, p = [0, 0, 0];
  hueMatrix(hue, m);
  for (let k = 0; k < LUT_N; k++) {
    paletteAt(k / (LUT_N - 1), p);
    for (let c = 0; c < 3; c++) lut[k * 3 + c] = max(0, m[c * 3] * p[0] + m[c * 3 + 1] * p[1] + m[c * 3 + 2] * p[2]);
  }
  const b = [0.6, 0.63, 0.82];
  for (let c = 0; c < 3; c++) S.body[c] = max(0, m[c * 3] * b[0] + m[c * 3 + 1] * b[1] + m[c * 3 + 2] * b[2]);
}

export function setup(params) {
  const lines = [];
  for (let i = 0; i < NL; i++) {
    const f = fr(0.5 + i * 0.6180339887);
    const c0 = CLO + f * (CHI - CLO);
    lines.push({
      c0,
      up: c0 < CB && (i & 1) === 1, // launched from the upper bulge
      th0: i * 2.399963,
      off: (fr(i * 0.7548776662 + 0.2) - 0.5) * 12,
      len: 100 + 70 * fr(i * 0.5698402909 + 0.1),
      om: 0.012 * c0,
      dca: 0.8 + 0.9 * fr(i * 0.3819660113),
      dcp: 31 + 47 * fr(i * 0.8191725134),
      dcf: i * 1.7,
    });
  }
  params.s = {
    k: [0, 2, 0, 0.06], tb: 9, tr: 0, lines,
    R: new Float32Array(NT), RP: new Float32Array(NT), RPP: new Float32Array(NT),
    P: new Float32Array(12), lc: new Float32Array(NL),
    VZ: new Float32Array(NL * MV), VT: new Float32Array(NL * MV), VR: new Float32Array(NL * MV),
    nb: new Int32Array(NL), nf: new Int32Array(NL), cs: new Float32Array(NL),
    BZ: new Float32Array(NL * 8), BT: new Float32Array(NL * 8), BD: new Float32Array(NL * 8), nbd: new Int32Array(NL),
    lut: new Float32Array(LUT_N * 3), hm: new Float32Array(9), body: new Float32Array(3), hk: -1,
    zb: new Float32Array(W * H), bv: new Float32Array(W * H), bt: new Float32Array(W * H),
    aR: new Float32Array(W * H), aG: new Float32Array(W * H), aB: new Float32Array(W * H),
    lo: new Float32Array(16 * 32 * 3), lo2: new Float32Array(16 * 32 * 3), zb2: new Float32Array(W * H), hz: new Float32Array(H * 3), hz2: new Float32Array(H * 3), hx: new Float32Array(W),
  };
}

// ---- the vase ----
// Two bulges, a neck, a base radius, every one of them on its own clock: [centre, width, height] of each, as fractions of the height and LEDs.
function shape(S, amp) {
  const tb = S.tb, P = S.P;
  const o = (per, ph) => amp * sin(TAU * tb / per + ph);
  P[0] = 11.5 + 1.2 * o(97, 0.4); // base radius
  P[1] = 0.29 + 0.04 * o(53, 1.1); P[2] = 0.135 + 0.025 * o(71, 2.0); P[3] = 14 + 1.8 * o(43, 0.3); // lower bulge
  P[4] = 0.8 + 0.04 * o(89, 4.1); P[5] = 0.11 + 0.02 * o(37, 0.7); P[6] = 7.5 + 2.4 * o(61, 5.0); // upper bulge
  P[7] = 0.57 + 0.05 * o(57, 2.3); P[8] = 0.065 + 0.02 * o(79, 1.3); P[9] = 1.8 + 3 * o(47, 0.9); // neck: place, width, depth
}
const g2 = (x) => exp(-0.5 * x * x);
function radiusAt(P, z) {
  const u = z / HV;
  let r = P[0] + P[3] * g2((u - P[1]) / P[2]) + P[6] * g2((u - P[4]) / P[5]) - P[9] * g2((u - P[7]) / P[8]);
  // rounded caps: a quarter ellipse at the foot, a longer one at the top
  const a = u < 0.085 ? 1 - u / 0.085 : u > 0.89 ? 1 - (1 - u) / 0.11 : 0;
  if (a > 0) r *= sqrt(max(0, 1 - a * a));
  return r;
}
function profile(S, amp) {
  shape(S, amp);
  const R = S.R, RP = S.RP, RPP = S.RPP;
  for (let i = 0; i < NT; i++) R[i] = radiusAt(S.P, i * TH);
  for (let i = 0; i < NT; i++) {
    const a = R[max(0, i - 1)], b = R[i], c = R[min(NT - 1, i + 1)];
    RP[i] = (c - a) / ((min(NT - 1, i + 1) - max(0, i - 1)) * TH);
    RPP[i] = (c - 2 * b + a) / (TH * TH);
  }
}
let lr = 0, lrp = 0, lrpp = 0;
function look(S, z) {
  let f = z / TH;
  if (f < 0) f = 0;
  else if (f > NT - 1.001) f = NT - 1.001;
  const i = floor(f), t = f - i, R = S.R, RP = S.RP, RPP = S.RPP;
  lr = R[i] + (R[i + 1] - R[i]) * t;
  if (lr < 0.6) lr = 0.6;
  lrp = RP[i] + (RP[i + 1] - RP[i]) * t;
  lrpp = RPP[i] + (RPP[i + 1] - RPP[i]) * t;
}
// F'(z) / 2 for a constant whose square is c2, with the profile read at z.
function acc(S, z, c2) {
  look(S, z);
  const r2 = lr * lr, g = 1 + lrp * lrp;
  return (c2 * lrp) / (r2 * lr * g) - ((1 - c2 / r2) * lrp * lrpp) / (g * g);
}

// Walk a geodesic of constant c away from (z0, th0) for n steps, forward (dir = 1) or the way it came (dir = -1).
function walk(S, li, c, z0, th0, dir, n, base, step) {
  const c2 = c * c, VZ = S.VZ, VT = S.VT, VR = S.VR;
  look(S, z0);
  const F0 = (1 - c2 / (lr * lr)) / (1 + lrp * lrp);
  let z = z0, u = dir * sqrt(max(0, F0)), th = th0, k = base;
  const BZ = S.BZ, BT = S.BT, BD = S.BD;
  for (let s = 0; s < n; s++) {
    const h = DS;
    const a1 = acc(S, z, c2), t1 = dir * c / (lr * lr);
    const z2 = z + 0.5 * h * u, u2 = u + 0.5 * h * a1;
    const a2 = acc(S, z2, c2), t2 = dir * c / (lr * lr);
    const z3 = z + 0.5 * h * u2, u3 = u + 0.5 * h * a2;
    const a3 = acc(S, z3, c2), t3 = dir * c / (lr * lr);
    const z4 = z + h * u3, u4 = u + h * a3;
    const a4 = acc(S, z4, c2), t4 = dir * c / (lr * lr);
    const zn = z + (h / 6) * (u + 2 * u2 + 2 * u3 + u4), un = u + (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
    const tn = th + (h / 6) * (t1 + 2 * t2 + 2 * t3 + t4);
    if (u * un < 0 && S.nbd[li] < 8) {
      // the turn: the speed along z passed through zero between the two steps
      const f = abs(u) / (abs(u) + abs(un)), j = li * 8 + S.nbd[li]++;
      BZ[j] = z + (zn - z) * f;
      BT[j] = th + (tn - th) * f;
      BD[j] = (s + f) * h;
    }
    z = zn;
    u = un;
    th = tn;
    k += step;
    look(S, z);
    VZ[k] = z;
    VT[k] = th;
    VR[k] = lr;
  }
}

function trace(S, amp) {
  const lines = S.lines, tb = S.tb;
  for (let i = 0; i < NL; i++) {
    const L = lines[i];
    S.nbd[i] = 0;
    const zc = L.up ? S.P[4] * HV : S.P[1] * HV;
    const z0 = cl(zc + L.off, 6, HV - 6);
    const th0 = L.th0 + L.om * S.tr;
    const n = floor(L.len / 2 / DS), base = i * MV + CE;
    look(S, z0);
    // the constant drifts a little, and may not pass the radius where the line is launched
    const c = min(cl(L.c0 + L.dca * sin(TAU * tb / L.dcp + L.dcf), CLO - 0.5, CHI + 0.3), 0.97 * lr);
    S.lc[i] = c;
    S.VZ[base] = z0;
    S.VT[base] = th0;
    S.VR[base] = lr;
    walk(S, i, c, z0, th0, 1, n, base, 1);
    walk(S, i, c, z0, th0, -1, n, base, -1);
    S.nb[i] = n;
    S.nf[i] = n;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  const k2 = cl(kn[1], 0, 3), amp = 0.18 + 0.3 * k2;
  S.tb += d * (0.4 + 0.45 * k2);
  S.tr += d;
  profile(S, amp);
  trace(S, amp);
}

// ---- drawing ----
const LX = -0.7, LY = 0.4, LZ = 0.6; // light from the left, above and in front
const GAIN = 1.2;

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const kn = S.k, k3 = cl(kn[2], -1, 1), k4 = cl(kn[3], -1, 1);
  const nF = 18 + (k3 < 0 ? 8 : 34) * k3, nLines = ceil(nF - 0.001);
  const tau = (3 + 55 * pow2((k4 + 1) / 2)) * PI / 180, ct = cos(tau), st = sin(tau), tt = tan(tau);
  const hue = cl(kn[0], 0, 1);
  if (S.hk !== hue) {
    buildLUT(S, hue);
    S.hk = hue;
  }
  const sz = min(1.6, 62 / (61 * ct), (60 - 14 * st) / (51 * ct)), CY = 63.5, hv2 = HV / 2;
  const R = S.R, RP = S.RP, zb = S.zb, bv = S.bv, aR = S.aR, aG = S.aG, aB = S.aB;
  zb.fill(-1e9);
  bv.fill(0);
  aR.fill(0);
  aG.fill(0);
  aB.fill(0);

  // The body: every front-facing patch of the surface, nearest one kept, lit from the side.
  const ba = LX, bb = -LY * st + LZ * ct;
  for (let i = 0; i < NT - 1; i++) {
    const dR = R[i + 1] - R[i], ns = max(1, ceil(sqrt((TH * sz) * (TH * sz) + dR * dR) / 0.5));
    for (let sub = 0; sub < ns; sub++) {
      const f = sub / ns, z = (i + f) * TH, r = R[i] + dR * f;
      const rp = (RP[i] + (RP[i + 1] - RP[i]) * f) / sz, N = sqrt(1 + rp * rp), sid = rp * tt;
      if (sid >= 1 || r < 0.05) continue;
      const a0 = asin(max(-1, sid)), a1 = PI - a0, n = max(1, ceil((a1 - a0) * r / 0.5)), dth = (a1 - a0) / n;
      const cd = cos(dth), sd = sin(dth), Y = (z - hv2) * sz;
      const c0 = (-LY * rp * ct - LZ * rp * st) / N;
      let cs = cos(a0), sn = sin(a0);
      for (let k = 0; k <= n; k++) {
        const zd = r * sn, py = CY - (Y * ct - zd * st), px = CX + r * cs;
        const ix = floor(px + 0.5), iy = floor(py + 0.5);
        if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
          const p = iy * W + ix, depth = zd * ct + Y * st;
          if (depth > zb[p]) {
            zb[p] = depth;
            const dl = (ba * cs + bb * sn) / N + c0;
            const rim = (0.8 * cs + 0.1 * sn - 0.2 * rp * ct) / N;
            bv[p] = 0.13 + 0.3 * max(0, dl) + 0.16 * max(0, rim) * max(0, rim);
          }
        }
        const t = cs * cd - sn * sd;
        sn = sn * cd + cs * sd;
        cs = t;
      }
    }
  }
  // Soft silhouette: the body layer through a small blur.
  blur(S, bv, S.bt);

  // The lines.
  const lut = S.lut, VZ = S.VZ, VT = S.VT, VR = S.VR, RPt = RP;
  for (let i = 0; i < nLines; i++) {
    const c = S.lc[i], pu = cl((c - CLO) / (CHI - CLO), 0, 1) * (LUT_N - 1), pi = floor(pu), pf = pu - pi;
    const pj = min(LUT_N - 1, pi + 1);
    const cr = lut[pi * 3] + (lut[pj * 3] - lut[pi * 3]) * pf, cg = lut[pi * 3 + 1] + (lut[pj * 3 + 1] - lut[pi * 3 + 1]) * pf, cb = lut[pi * 3 + 2] + (lut[pj * 3 + 2] - lut[pi * 3 + 2]) * pf;
    const base = i * MV + CE, n = S.nb[i], total = 2 * n * DS, gi = cl(nF - i, 0, 1);
    let px0 = 0, py0 = 0, fq0 = 0, set = false;
    for (let k = -n; k <= n; k++) {
      const j = base + k, z = VZ[j], th = VT[j], r = VR[j];
      const cs = cos(th), sn = sin(th);
      const Y = (z - hv2) * sz, zd = r * sn;
      const px = CX + r * cs, py = CY - (Y * ct - zd * st), depth = zd * ct + Y * st;
      // facing: positive where the outward normal turns to the viewer
      let f = z / TH;
      if (f > NT - 1.001) f = NT - 1.001;
      const fi = floor(f), rp = (RPt[fi] + (RPt[fi + 1] - RPt[fi]) * (f - fi)) / sz;
      const q = (-rp * st + sn * ct) / sqrt(1 + rp * rp);
      let fq = sm(-0.1, 0.22, q);
      if (fq > 0) {
        const ix = floor(px + 0.5), iy = floor(py + 0.5);
        if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
          const zz = S.zb[iy * W + ix], tol = 0.8 + min(6, 0.7 * sqrt(max(0, 1 - q * q)) / max(q, 0.12));
          if (depth < zz - tol) fq *= 0.15;
        }
      }
      if (set) {
        const ex = abs(k) * DS, envl = sm(0, 26, total / 2 - ex);
        const fm = 0.5 * (fq + fq0), dx = px - px0, dy = py - py0, sl = sqrt(dx * dx + dy * dy);
        const rad = 1.1 + 0.65 * fm, inten = (0.2 + 0.7 * fm) * envl * gi;
        const ns = max(1, ceil(sl / 0.55)), dl = (sl + 0.06) / ns, w = (dl * 15) / (16 * rad) * inten;
        for (let m = 0; m < ns; m++) {
          const t = (m + 0.5) / ns;
          splat(aR, aG, aB, px0 + dx * t, py0 + dy * t, rad, w * cr, w * cg, w * cb);
        }
      }
      px0 = px;
      py0 = py;
      fq0 = fq;
      set = true;
    }
    // the beads: one at each turning latitude
    for (let b = 0; b < S.nbd[i]; b++) {
      const z = S.BZ[i * 8 + b], th = S.BT[i * 8 + b];
      look(S, z);
      const r = lr, cs = cos(th), sn = sin(th), Y = (z - hv2) * sz, zd = r * sn;
      const px = CX + r * cs, py = CY - (Y * ct - zd * st), depth = zd * ct + Y * st;
      const rp = lrp / sz, q = (-rp * st + sn * ct) / sqrt(1 + rp * rp);
      let fq = sm(-0.1, 0.22, q);
      const ix = floor(px + 0.5), iy = floor(py + 0.5);
      if (fq > 0 && ix >= 0 && ix < W && iy >= 0 && iy < H) {
        const zz = S.zb[iy * W + ix], tol = 0.8 + min(6, 0.7 * sqrt(max(0, 1 - q * q)) / max(q, 0.12));
        if (depth < zz - tol) fq *= 0.15;
      }
      const mid = sm(8, 24, min(z, HV - z)), rad = 1.5 + 0.9 * fq * mid, w = (0.4 + 1.6 * fq) * (0.35 + 0.65 * mid) * sm(0, 26, 0.5 * total - S.BD[i * 8 + b]) * gi;
      splat(aR, aG, aB, px, py, rad, w * (0.7 + 0.3 * cr), w * (0.7 + 0.3 * cg), w * (0.7 + 0.3 * cb));
    }
  }

  // Compose: lines through a soft shoulder that keeps their hue, over the body, with a little glow.
  const lo = S.lo, bc = S.body, hz = S.hz;
  lo.fill(0);
  hz.fill(0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, r0 = aR[p], g0 = aG[p], b0 = aB[p], m = max(r0, g0, b0);
      if (m > 0.001) {
        const k = (1 - exp(-GAIN * m)) / m;
        aR[p] = r0 * k;
        aG[p] = g0 * k;
        aB[p] = b0 * k;
        const q = ((y >> 2) * 16 + (x >> 2)) * 3;
        lo[q] += aR[p];
        lo[q + 1] += aG[p];
        lo[q + 2] += aB[p];
        hz[y * 3] += aR[p];
        hz[y * 3 + 1] += aG[p];
        hz[y * 3 + 2] += aB[p];
      }
    }
  }
  glow(S);
  wall(S);
  const lo2 = S.lo, bt = S.bt;
  for (let y = 0; y < H; y++) {
    const fy = cl((y + 0.5) / 4 - 0.5, 0, 31.999), y0 = floor(fy), wy = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = cl((x + 0.5) / 4 - 0.5, 0, 15.999), x0 = floor(fx), wx = fx - x0;
      const p = y * W + x, a = (y0 * 16 + x0) * 3, b = a + 3, c = a + 48, d = c + 3;
      const w00 = (1 - wx) * (1 - wy), w10 = wx * (1 - wy), w01 = (1 - wx) * wy, w11 = wx * wy;
      const bv0 = bt[p] * (1 - max(aR[p], aG[p], aB[p])), hw = S.hx[x] * (1 - max(aR[p], aG[p], aB[p])) * (1 - 0.9 * sm(0.03, 0.12, bt[p]));
      let r = aR[p] + bc[0] * bv0 + S.hz2[y * 3] * hw + 0.04 * (lo2[a] * w00 + lo2[b] * w10 + lo2[c] * w01 + lo2[d] * w11);
      let g = aG[p] + bc[1] * bv0 + S.hz2[y * 3 + 1] * hw + 0.04 * (lo2[a + 1] * w00 + lo2[b + 1] * w10 + lo2[c + 1] * w01 + lo2[d + 1] * w11);
      let bl = aB[p] + bc[2] * bv0 + S.hz2[y * 3 + 2] * hw + 0.04 * (lo2[a + 2] * w00 + lo2[b + 2] * w10 + lo2[c + 2] * w01 + lo2[d + 2] * w11);
      const top = max(r, g, bl);
      if (top > 1) {
        r /= top;
        g /= top;
        bl /= top;
      }
      display.setPixel(x, y, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (bl * 255 + 0.5) | 0);
    }
  }
}

function pow2(v) {
  return Math.pow(v, 1.25);
}

// A splat of radius rad: (1 - d^2 / rad^2)^2, added in colour.
function splat(aR, aG, aB, x, y, rad, wr, wg, wb) {
  const x0 = max(0, ceil(x - rad)), x1 = min(W - 1, floor(x + rad)), y0 = max(0, ceil(y - rad)), y1 = min(H - 1, floor(y + rad));
  const ir2 = 1 / (rad * rad);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy - y, dy2 = dy * dy;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx - x, t = 1 - (dx * dx + dy2) * ir2;
      if (t > 0) {
        const w = t * t, p = yy * W + xx;
        aR[p] += wr * w;
        aG[p] += wg * w;
        aB[p] += wb * w;
      }
    }
  }
}

// [1 2 1] blur both ways, the result in out.
function blur(S, src, out) {
  const tmp = S.zb2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, a = x > 0 ? src[p - 1] : 0, b = x < W - 1 ? src[p + 1] : 0;
      tmp[p] = 0.25 * (a + b) + 0.5 * src[p];
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, a = y > 0 ? tmp[p - W] : 0, b = y < H - 1 ? tmp[p + W] : 0;
      out[p] = 0.25 * (a + b) + 0.5 * tmp[p];
    }
  }
}

// Light on the wall: each row's mean line colour, spread over a few rows and across the whole width, weaker toward the sides.
const WALL = 1.5;
function wall(S) {
  const hz = S.hz, h2 = S.hz2, hx = S.hx;
  for (let x = 0; x < W; x++) {
    const d = (x - CX) / 24;
    hx[x] = WALL * (0.4 + 0.6 * exp(-0.5 * d * d)) / W;
  }
  for (let y = 0; y < H; y++) {
    for (let c = 0; c < 3; c++) {
      let s = 0, ws = 0;
      for (let d = -14; d <= 14; d++) {
        const yy = y + d;
        if (yy < 0 || yy >= H) continue;
        const w = 15 - abs(d);
        s += w * hz[yy * 3 + c];
        ws += w;
      }
      h2[y * 3 + c] = s / 225;
    }
  }
}

// The glow: the 16 x 32 sum of the lines, blurred twice.
function glow(S) {
  const a = S.lo, b = S.lo2;
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? a : b, dst = pass === 0 ? b : a;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 16; x++) {
        for (let c = 0; c < 3; c++) {
          let s = 0, wsum = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx, yy = y + dy;
              if (xx < 0 || xx > 15 || yy < 0 || yy > 31) continue;
              const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
              s += w * src[(yy * 16 + xx) * 3 + c];
              wsum += w;
            }
          }
          dst[(y * 16 + x) * 3 + c] = s / 16;
        }
      }
    }
  }
}
