// ===== Patternflow pattern =====
// Title:   Zonohedron
// Family:  zonohedron
// Idea:    A zonohedron of iridescent rhombic faces, the sum of up to ten line segments in space, tumbles close to the eye with every face ray cast exactly and bright bevelled seams that glint, while the segments wander over the sphere and new ones fade in as slivers that thicken into faces, so the body slides between a rhombic dodecahedron, the triacontahedron and rounder many-faced bodies without coming round twice.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: zonohedra as Minkowski sums of segments (Evgraf Fedorov, 1893, year from memory), the support function sum of |u.g| and the facet normals g_i x g_j (standard zonotope facts, from memory), the rhombic dodecahedron and triacontahedron as the 4 and 6 generator cases, original, pattern round 325
// Round:   325
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Zones=0..6, Reach=-1..1, Drift=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the faces round the wheel once from a cyan at 0, with a spread of 0.44 of a turn between faces and a film that shifts it again with the angle and across each face. The haze behind swings between blue and violet with it, 0.1 of a turn either way from 0.72, and goes paler where it nears red, so no setting leaves a dark brown ground; the haze and the film also drift on their own.
// Knob 2: Zones. 0 to 6, opening at 2. How many segments the body is the sum of, 4.5 + 0.9 Zones, so the opening is 6.3 and the end 9.9, which the tenth segment caps at 9.6. Segment k is as long as clamp(zones - k, 0, 1), so the next one is a sliver of a face at first and thickens as the knob moves. A breathing of 0.55 of a zone (two slow waves) does the same with the knob still, and each segment's length also swells and shrinks by 16 percent on its own wave.
// Knob 3: Reach. -1 to 1, opening at 0. How close the eye is: the mean radius of the body is 25 LED at -1, 34 at 0 and 44 at 1, and the eye sits 4.0 radii off at -1, 3.3 at 0 and 2.7 at 1, so the near corner swells in perspective as you turn it up. The picture is stretched 1.28 times down the panel at every setting.
// Knob 4: Drift. 0 to 1, opening at 0.06. The speed of the tumble and of the segments' wandering over the sphere, 0.7 times at 0 and 2.7 times at 1. The lights, the haze and the film drift at their own pace whatever this is set to, so the picture is never still at 0.
//
// What is drawn. The body is the sum over k of the segments [-g_k, g_k], g_k = s L_k u_k. The ten u_k start at the six five-fold axes of the icosahedron (the generators of the rhombic triacontahedron) and then four three-fold axes, each as far as it can be from those taken, so any first few are well spread, and each wanders in the plane across its axis by two sines a coordinate, up to 0.38 of a unit (21 degrees), on periods of 26 to 105 s of its own clock, which runs at 0.7 to 2.7 times real time. Its support function is h(n) = s sum_k L_k |n . u_k| and its faces lie in the planes with normals u_i x u_j, so the body is the intersection of the C(n,2) slabs |n_ij . x| <= h(n_ij), 45 at the most, and any such plane is a supporting plane whatever the lengths are, so a sliver segment never cuts the body wrongly. Each LED is one ray through all the slabs by the slab method: the largest entry gives the face and the smallest exit the silhouette, and the pixels on the silhouette get four rays.
// The distance from the hit point to the nearest edge is exact in the face's own plane: for every other plane it is the slack divided by the sine of the angle between the planes. That gives the seam, and the neighbour's normal for the bevel that catches the light.
// What is cosmetic: the size is fixed so that the mean of the support function is one unit however many zones there are, a film colour that runs with the angle of the face and across it, two point lights near the body that drift and change strength, a satin sheen and a hot spot, a tall lens (1.28 times down the panel) so the body fills more of the panel, a haze of six lobes that each wander and change colour and strength on their own, and the body's colour spread over the haze twice, close and wide.

const W = 64;
const H = 128;
const N = W * H;
const { floor, abs, exp, sin, cos, sqrt, pow, PI, min, max } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const fr1 = (v) => v - floor(v);
const NL = 6;                     // haze lobes
const STY = 1.28;                 // the eye looks through a tall lens: the picture is stretched this much down the panel
const INVSTY = 1 / STY;
const WANDER = 0.65;                // how far a segment wanders from its base direction, as a factor

const NG = 10;                    // segments
const NP = (NG * (NG - 1)) / 2;   // pairs, 45

// a pseudo random number from an integer, fixed, so every run draws the same body
const hash = (n) => fr1(sin(n * 12.9898 + 4.1414) * 43758.5453);

// per segment: base direction, the four wander waves, the length wave, the hue offset.
// The bases are the six five-fold axes of the icosahedron, which are the six generators of the rhombic triacontahedron,
// then four of the ten three-fold axes, picked one after the other as far as can be from those already taken, so any first few are well spread.
const PHI = (1 + sqrt(5)) / 2;
const AXES6 = [[0, 1, PHI], [0, -1, PHI], [1, PHI, 0], [-1, PHI, 0], [PHI, 0, 1], [PHI, 0, -1]];
const AXES10 = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [-1, 1, 1], [0, 1 / PHI, PHI], [0, -1 / PHI, PHI], [1 / PHI, PHI, 0], [-1 / PHI, PHI, 0], [PHI, 0, 1 / PHI], [PHI, 0, -1 / PHI]];
const unit = (v) => { const n = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return [v[0] / n, v[1] / n, v[2] / n]; };
const BASES = AXES6.map(unit);
{
  const rest = AXES10.map(unit);
  while (BASES.length < NG) {
    let best = 0, bd = 9;
    for (let c = 0; c < rest.length; c++) {
      let mx = 0;
      for (const b of BASES) mx = max(mx, abs(b[0] * rest[c][0] + b[1] * rest[c][1] + b[2] * rest[c][2]));
      if (mx < bd) { bd = mx; best = c; }
    }
    BASES.push(rest[best]);
    rest.splice(best, 1);
  }
}
const LOBE = [];
for (let n = 0; n < NL; n++) {
  LOBE.push({
    a: 0.02 + 0.05 * hash(n * 13 + 101), b: 0.05 + 0.06 * hash(n * 13 + 102), c: 0.02 + 0.05 * hash(n * 13 + 103), d: 0.05 + 0.06 * hash(n * 13 + 104),
    e: 0.015 + 0.04 * hash(n * 13 + 105), f: 0.01 + 0.03 * hash(n * 13 + 106),
    p: 6.2832 * hash(n * 13 + 107), q: 6.2832 * hash(n * 13 + 108), r: 6.2832 * hash(n * 13 + 109), s: 6.2832 * hash(n * 13 + 110),
    u: 6.2832 * hash(n * 13 + 111), v: 6.2832 * hash(n * 13 + 112),
    off: -0.08 + 0.16 * ((n * 0.618034 + 0.3) % 1),
  });
}
const GEN = [];
for (let k = 0; k < NG; k++) {
  const b = BASES[k];
  const q = abs(b[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
  let e1 = [b[1] * q[2] - b[2] * q[1], b[2] * q[0] - b[0] * q[2], b[0] * q[1] - b[1] * q[0]];
  e1 = unit(e1);
  const e2 = [b[1] * e1[2] - b[2] * e1[1], b[2] * e1[0] - b[0] * e1[2], b[0] * e1[1] - b[1] * e1[0]];
  GEN.push({
    b, e1, e2,
    A1: 0.27 + 0.1 * hash(k * 9 + 1), A2: 0.13 + 0.08 * hash(k * 9 + 2),
    B1: 0.27 + 0.1 * hash(k * 9 + 3), B2: 0.13 + 0.08 * hash(k * 9 + 4),
    w1: 0.07 + 0.09 * hash(k * 9 + 5), w2: 0.12 + 0.12 * hash(k * 9 + 6),
    w3: 0.06 + 0.09 * hash(k * 9 + 7), w4: 0.11 + 0.11 * hash(k * 9 + 8),
    p1: 6.2832 * hash(k * 9 + 11), p2: 6.2832 * hash(k * 9 + 12), p3: 6.2832 * hash(k * 9 + 13), p4: 6.2832 * hash(k * 9 + 14),
    wl: 0.05 + 0.08 * hash(k * 9 + 15), pl: 6.2832 * hash(k * 9 + 16),
    hue: fr1(0.618034 * k + 0.17),
  });
}

function hsv(h, s, v, o) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: o[0] = v; o[1] = t; o[2] = p; break;
    case 1: o[0] = q; o[1] = v; o[2] = p; break;
    case 2: o[0] = p; o[1] = v; o[2] = t; break;
    case 3: o[0] = p; o[1] = q; o[2] = v; break;
    case 4: o[0] = t; o[1] = p; o[2] = v; break;
    default: o[0] = v; o[1] = p; o[2] = q; break;
  }
}

// the haze is paler as its hue nears red, where a dark saturated tint reads as brown
function hazeHsv(h, s, v, o) {
  const red = max(0, cos(6.2832 * h));
  hsv(h, s * (1 - 0.5 * red), v * (1 + 0.35 * red), o);
}

export function setup(params) {
  params.s = null;
}

function init() {
  return {
    t: 0, tm: 0, tr: 0,
    k: [0, 2, 0, 0.06],        // knobs as read
    kk: null,                  // knobs as drawn, eased
    BR: new Float32Array(N),   // body colour times coverage
    BG: new Float32Array(N),
    BB: new Float32Array(N),
    A: new Float32Array(N),    // coverage
    F: new Uint8Array(N),      // pixels that get four rays
    GR: new Float32Array(N),   // bloom
    GG: new Float32Array(N),
    GB: new Float32Array(N),
    WR: new Float32Array(N),   // wide bloom
    WG: new Float32Array(N),
    WB: new Float32Array(N),
    tmp: new Float32Array(N),
    o: new Float64Array(8),
    rgb: [0, 0, 0],
    // per pair, rebuilt each frame
    nx: new Float64Array(NP), ny: new Float64Array(NP), nz: new Float64Array(NP),
    ph: new Float64Array(NP), pa: new Float64Array(NP), pha: new Float64Array(NP), phb: new Float64Array(NP),
    pi: new Int32Array(NP), pj: new Int32Array(NP),
    lx: new Float64Array(NL), ly: new Float64Array(NL), lr: new Float64Array(NL), lg: new Float64Array(NL), lb: new Float64Array(NL),
    ux: new Float64Array(NG), uy: new Float64Array(NG), uz: new Float64Array(NG), len: new Float64Array(NG),
  };
}

export function update(dt, input, params) {
  if (!params.s) params.s = init();
  const S = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  const d = cl(dt || 0, 0, 0.1);
  if (!S.kk) S.kk = S.k.slice();
  else {
    const e = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) S.kk[i] += (S.k[i] - S.kk[i]) * e;
  }
  const v = 0.7 + 2.0 * cl(S.kk[3], 0, 1);
  S.t += d;
  S.tm += d * v;
  S.tr += d * v;
}

export function draw(display, params) {
  if (!params.s) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.s;
  const t = S.t + 11, tm = S.tm + 30, tr = S.tr + 5;
  const K = S.kk;
  const hue0 = 0.5 + cl(K[0], 0, 1) + 0.04 * sin(0.0337 * t + 1) + 0.03 * sin(0.0191 * t + 4.2);
  const hueB = 0.72 + 0.1 * sin(6.2832 * (cl(K[0], 0, 1) - 0.1)) + 0.05 * sin(0.0263 * t + 2) + 0.04 * sin(0.0149 * t + 0.3) + 0.03 * sin(0.0521 * t + 4);
  const reach = cl(K[2], -1, 1);

  // ---- how many zones, and how long each segment is
  const zones = cl(4.5 + 0.9 * cl(K[1], 0, 6) + 0.35 * sin(0.0613 * t + 0.5) + 0.2 * sin(0.0347 * t + 2.2), 3.2, 9.6);
  const len = S.len, ux = S.ux, uy = S.uy, uz = S.uz;
  let sumL = 0;
  for (let k = 0; k < NG; k++) {
    const g = GEN[k];
    len[k] = cl(zones - k, 0, 1) * (0.84 + 0.16 * sin(g.wl * tm + g.pl));
    sumL += len[k];
  }
  const sc = 2 / sumL;            // the mean of the support function is one unit

  // ---- orientation, object to view; rows are the view axes in the object frame
  const al = 0.11 * tr + 0.9 * sin(0.041 * tr + 1.3) + 0.4;
  const be = 0.085 * tr + 0.8 * sin(0.057 * tr + 0.4) + 1.1;
  const ga = 0.063 * tr + 0.9 * sin(0.029 * tr + 2.2);
  const ca = cos(al), sa_ = sin(al), cb = cos(be), sb = sin(be), cg = cos(ga), sg = sin(ga);
  const exx = cb * cg, exy = -cb * sg, exz = sb;
  const eyx = sa_ * sb * cg + ca * sg, eyy = -sa_ * sb * sg + ca * cg, eyz = -sa_ * cb;
  const ezx = -ca * sb * cg + sa_ * sg, ezy = ca * sb * sg + sa_ * cg, ezz = ca * cb;

  // ---- the segments' directions in the view frame
  for (let k = 0; k < NG; k++) {
    const g = GEN[k];
    const a1 = WANDER * (g.A1 * sin(g.w1 * tm + g.p1) + g.A2 * sin(g.w2 * tm + g.p2));
    const a2 = WANDER * (g.B1 * sin(g.w3 * tm + g.p3) + g.B2 * sin(g.w4 * tm + g.p4));
    let x = g.b[0] + a1 * g.e1[0] + a2 * g.e2[0], y = g.b[1] + a1 * g.e1[1] + a2 * g.e2[1], z = g.b[2] + a1 * g.e1[2] + a2 * g.e2[2];
    const un = 1 / sqrt(x * x + y * y + z * z);
    x *= un; y *= un; z *= un;
    ux[k] = exx * x + exy * y + exz * z;
    uy[k] = eyx * x + eyy * y + eyz * z;
    uz[k] = ezx * x + ezy * y + ezz * z;
  }

  // ---- camera
  const rad = 34 * exp((reach < 0 ? 0.31 : 0.26) * reach) * (1 + 0.07 * sin(0.0367 * t + 1.0) + 0.04 * sin(0.0173 * t + 3.0));
  const D = 3.3 * exp(-0.2 * reach) * (reach < 0 ? 1.0 : 1.0);
  const f = rad * D, invf = 1 / f;
  const cx = 32 + 6 * sin(0.0571 * t - 0.74) + 4 * sin(0.0213 * t) + 2 * sin(0.0937 * t - 1.2);
  const cy = 64 + 11 * sin(0.0447 * t - 0.58) + 7 * sin(0.0191 * t - 0.25) + 2 * sin(0.0813 * t - 1.06);

  // ---- the slab pairs
  const nx = S.nx, ny = S.ny, nz = S.nz, ph = S.ph, pa = S.pa, pha = S.pha, phb = S.phb, pI = S.pi, pJ = S.pj;
  let M = 0;
  for (let i = 0; i < NG; i++) {
    if (len[i] <= 0.01) continue;
    for (let j = i + 1; j < NG; j++) {
      if (len[j] <= 0.01 || len[i] * len[j] < 0.004) continue;
      let cx_ = uy[i] * uz[j] - uz[i] * uy[j], cy_ = uz[i] * ux[j] - ux[i] * uz[j], cz_ = ux[i] * uy[j] - uy[i] * ux[j];
      const cn = sqrt(cx_ * cx_ + cy_ * cy_ + cz_ * cz_);
      if (cn < 1e-3) continue;
      cx_ /= cn; cy_ /= cn; cz_ /= cn;
      let h = 0;
      for (let m = 0; m < NG; m++) if (len[m] > 0) h += len[m] * abs(cx_ * ux[m] + cy_ * uy[m] + cz_ * uz[m]);
      h *= sc;
      nx[M] = cx_; ny[M] = cy_; nz[M] = cz_;
      ph[M] = h;
      const a = -D * cz_;
      pa[M] = a; pha[M] = -h - a; phb[M] = h - a;
      pI[M] = i; pJ[M] = j;
      M++;
    }
  }

  // ---- two point lights in the view frame, the eye at z = -D and the body at the origin
  const L1x = -1.7 + 0.8 * sin(0.0711 * t), L1y = -1.9 + 0.7 * sin(0.0523 * t + 1), L1z = -1.7 + 0.4 * sin(0.0397 * t + 0.4);
  const L2x = 1.9 + 0.8 * cos(0.0457 * t + 0.3), L2y = 1.5 + 0.9 * sin(0.0331 * t + 2), L2z = -1.6 + 0.4 * sin(0.0521 * t + 3);
  const c1 = [0, 0, 0], c2 = [0, 0, 0], cw = [0, 0, 0];
  hsv(hue0 + 0.08 + 0.05 * sin(0.0431 * t), 0.2, 1, c1);
  hsv(hue0 + 0.5 + 0.06 * sin(0.0337 * t + 1.1), 0.55, 1, c2);
  hsv(hue0 + 0.3, 0.12, 1, cw);
  const c1r = c1[0], c1g = c1[1], c1b = c1[2], c2r = c2[0], c2g = c2[1], c2b = c2[2];
  const gain1 = 0.85 + 0.2 * sin(0.0233 * t + 1) + 0.1 * sin(0.0571 * t + 3), gain2 = 0.85 + 0.25 * sin(0.0317 * t + 4) + 0.1 * sin(0.0619 * t);
  const filmA = 0.25 * t, fdx = cos(0.0371 * t + 1), fdy = sin(0.0371 * t + 1);
  const rgb = S.rgb, sc3 = [0, 0, 0];

  // one ray through the panel point (qx, qy); writes colour and coverage into o
  const trace = (qx, qy, o) => {
    o[0] = 0; o[1] = 0; o[2] = 0; o[3] = 0;
    const px = (qx - cx) * invf, py = (qy - cy) * invf * INVSTY;
    let tn = -1e9, tf = 1e9, bi = -1, bs = 1;
    for (let m = 0; m < M; m++) {
      const b = nx[m] * px + ny[m] * py + nz[m];
      if (b < 1e-7 && b > -1e-7) {
        if (abs(pa[m]) > ph[m]) return;
        continue;
      }
      const ib = 1 / b;
      const t1 = pha[m] * ib, t2 = phb[m] * ib;
      if (b > 0) {
        if (t1 > tn) { tn = t1; bi = m; bs = -1; }
        if (t2 < tf) { tf = t2; if (tf < tn) return; }
      } else {
        if (t2 > tn) { tn = t2; bi = m; bs = 1; }
        if (t1 < tf) { tf = t1; if (tf < tn) return; }
      }
    }
    if (bi < 0 || tn >= tf || tf < 0) return;
    if (tn < 0.05) tn = 0.05;
    const Xx = px * tn, Xy = py * tn, Xz = tn - D;
    const bx = nx[bi], by = ny[bi], bz = nz[bi];
    const Nx = bs * bx, Ny = bs * by, Nz = bs * bz;
    // the nearest edge, in the face's own plane
    let e2 = 1e9, qm = -1, qd = 1;
    for (let m = 0; m < M; m++) {
      if (m === bi) continue;
      const dd = nx[m] * bx + ny[m] * by + nz[m] * bz;
      const s2 = 1 - dd * dd;
      if (s2 < 3e-4) continue;
      const dq = nx[m] * Xx + ny[m] * Xy + nz[m] * Xz;
      const sl = ph[m] - abs(dq);
      const v2 = (sl > 0 ? sl * sl : 0) / s2;
      if (v2 < e2) { e2 = v2; qm = m; qd = dq < 0 ? -1 : 1; }
    }
    const pxl = tn * invf * 0.88;                // world size of one LED here, about
    const eLed = sqrt(e2) / pxl;
    const w = qm >= 0 ? exp(-(eLed * eLed) / 2.4) : 0;
    // bevel normal
    let mx = Nx, my = Ny, mz = Nz;
    if (qm >= 0 && w > 0.01) {
      mx += 1.05 * w * qd * nx[qm]; my += 1.05 * w * qd * ny[qm]; mz += 1.05 * w * qd * nz[qm];
      const mn = 1 / sqrt(mx * mx + my * my + mz * mz);
      mx *= mn; my *= mn; mz *= mn;
    }
    // view vector
    const dl = sqrt(px * px + py * py + 1), iv = 1 / dl;
    const vx = -px * iv, vy = -py * iv, vz = -iv;
    const cs = cl(Nx * vx + Ny * vy + Nz * vz, 0, 1);
    const csb = cl(mx * vx + my * vy + mz * vz, 0, 1);
    let lx = L1x - Xx, ly = L1y - Xy, lz = L1z - Xz;
    let ln = 1 / sqrt(lx * lx + ly * ly + lz * lz);
    lx *= ln; ly *= ln; lz *= ln;
    let l2x = L2x - Xx, l2y = L2y - Xy, l2z = L2z - Xz;
    ln = 1 / sqrt(l2x * l2x + l2y * l2y + l2z * l2z);
    l2x *= ln; l2y *= ln; l2z *= ln;
    const d1 = pow(cl(0.5 + 0.5 * (mx * lx + my * ly + mz * lz), 0, 1), 2.2);
    const d2 = pow(cl(0.5 + 0.5 * (mx * l2x + my * l2y + mz * l2z), 0, 1), 2.2);
    let hx = lx + vx, hy = ly + vy, hz = lz + vz;
    const hn = 1 / sqrt(hx * hx + hy * hy + hz * hz);
    const nh = max(0, (mx * hx + my * hy + mz * hz) * hn);
    const spec = pow(nh, 40), satin = pow(nh, 6);
    let h2x = l2x + vx, h2y = l2y + vy, h2z = l2z + vz;
    const h2n = 1 / sqrt(h2x * h2x + h2y * h2y + h2z * h2z);
    const spec2 = pow(max(0, (mx * h2x + my * h2y + mz * h2z) * h2n), 30);
    // film colour: the pair's hue, then the angle and the place
    const i = pI[bi], j = pJ[bi];
    const hp = hue0 + 0.05 + 0.22 * (GEN[i].hue + GEN[j].hue - 1);
    const film = 0.22 * (0.55 - cs) + 0.13 * sin(2.6 * (Xx * fdx + Xy * fdy) + filmA + 1.7 * (GEN[i].hue - GEN[j].hue)) + 0.08 * sin(3.1 * (Xy * fdx - Xx * fdy) + 0.7 * filmA);
    hsv(hp + film, 0.66 + 0.16 * (1 - cs), 1, rgb);
    hsv(hp + film + 0.12, 0.3, 1, sc3);
    const sky = 0.5 - 0.5 * my;                     // the view's up is minus y
    const amb = 0.35 + 0.08 * cs + 0.1 * sky;
    const k1 = amb + 0.34 * d1 * gain1, kc1 = 0.14 * d1 * gain1, kc2 = 0.3 * d2 * gain2;
    let r = rgb[0] * k1 + c1r * kc1 + c2r * kc2;
    let g = rgb[1] * k1 + c1g * kc1 + c2g * kc2;
    let bb = rgb[2] * k1 + c1b * kc1 + c2b * kc2;
    const fres = pow(1 - cs, 2.6);
    const gl = 0.3 * satin + 0.18 * fres;
    const gw = w * (0.22 + 0.8 * pow(csb, 3));
    const gs = 0.5 * spec + 0.35 * spec2;
    r += cw[0] * gl + c1r * gs + sc3[0] * gw; g += cw[1] * gl + c1g * gs + sc3[1] * gw; bb += cw[2] * gl + c1b * gs + sc3[2] * gw;
    const mxc = max(r, g, bb);
    if (mxc > 0.85) {                                 // a hot face keeps its colour: scale all three, not each
      const sc2 = (0.85 + 0.3 * (1 - exp(-(mxc - 0.85) / 0.45))) / mxc;
      r *= sc2; g *= sc2; bb *= sc2;
    }
    o[0] = r; o[1] = g; o[2] = bb; o[3] = 1;
  };

  // ---- first pass, one ray a pixel
  const BR = S.BR, BG = S.BG, BB = S.BB, A = S.A, F = S.F, o = S.o;
  let idx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, idx++) {
      trace(x + 0.5, y + 0.5, o);
      BR[idx] = o[0]; BG[idx] = o[1]; BB[idx] = o[2]; A[idx] = o[3];
    }
  }
  // ---- second pass: the silhouette gets four rays a pixel
  F.fill(0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x + 1 < W && A[i] !== A[i + 1]) { F[i] = 1; F[i + 1] = 1; }
      if (y + 1 < H && A[i] !== A[i + W]) { F[i] = 1; F[i + W] = 1; }
    }
  }
  idx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, idx++) {
      if (!F[idx]) continue;
      let sR = 0, sG = 0, sB = 0, sA = 0;
      for (let k = 0; k < 4; k++) {
        trace(x + 0.25 + 0.5 * (k & 1), y + 0.25 + 0.5 * (k >> 1), o);
        sR += o[0]; sG += o[1]; sB += o[2]; sA += o[3];
      }
      BR[idx] = sR * 0.25; BG[idx] = sG * 0.25; BB[idx] = sB * 0.25; A[idx] = sA * 0.25;
    }
  }

  // ---- bloom: the body's colour blurred wide
  const GR = S.GR, GG = S.GG, GB = S.GB, tmp = S.tmp;
  GR.set(BR); GG.set(BG); GB.set(BB);
  blur(GR, tmp, 7); blur(GR, tmp, 7);
  blur(GG, tmp, 7); blur(GG, tmp, 7);
  blur(GB, tmp, 7); blur(GB, tmp, 7);
  const WR = S.WR, WG = S.WG, WB = S.WB;
  WR.set(GR); WG.set(GG); WB.set(GB);
  blur(WR, tmp, 17); blur(WG, tmp, 17); blur(WB, tmp, 17);

  // ---- composite over a slow haze of six lobes, each wandering and changing its colour and its strength on its own
  const bg = [0, 0, 0], bs = [0, 0, 0];
  hazeHsv(hueB - 0.03, 0.55, 0.16, bs);
  const lx_ = S.lx, ly_ = S.ly, lr_ = S.lr, lg_ = S.lg, lb_ = S.lb;
  for (let n = 0; n < NL; n++) {
    const L = LOBE[n];
    lx_[n] = 0.5 + 0.5 * sin(L.a * t + L.p) + 0.12 * sin(L.b * t + L.q);
    ly_[n] = 0.5 + 0.5 * sin(L.c * t + L.r) + 0.12 * sin(L.d * t + L.s);
    const inten = 0.55 + 0.45 * sin(L.e * t + L.u);
    hazeHsv(hueB + L.off + 0.05 * sin(L.f * t + L.v), 0.6, 0.25 * inten, bg);
    lr_[n] = bg[0]; lg_[n] = bg[1]; lb_[n] = bg[2];
  }
  idx = 0;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++, idx++) {
      const u = x / W;
      let hr = bs[0], hg = bs[1], hb = bs[2];
      for (let n = 0; n < NL; n++) {
        const du = (u - lx_[n]) * 1.9, dv = (v - ly_[n]) * 1.05;
        const w = exp(-(du * du + dv * dv));
        hr += lr_[n] * w; hg += lg_[n] * w; hb += lb_[n] * w;
      }
      bg[0] = hr; bg[1] = hg; bg[2] = hb;
      const a = A[idx];
      const q = idx * 3;
      const ia = 1 - a;
      const gk = 0.5, gw = 0.7;
      const r = (bg[0] + GR[idx] * gk + WR[idx] * gw) * ia + BR[idx];
      const g = (bg[1] + GG[idx] * gk + WG[idx] * gw) * ia + BG[idx];
      const b = (bg[2] + GB[idx] * gk + WB[idx] * gw) * ia + BB[idx];
      display.setPixel(x, y, knee(r), knee(g), knee(b));
    }
  }
}

// a soft knee: linear to 0.72, then rolling off toward 1, to an 8 bit value
function knee(v) {
  if (v <= 0) return 0;
  if (v > 0.72) {
    const u = (v - 0.72) / 0.28;
    v = min(1, (0.72 + 0.28 * (u / (1 + u))) * 1.12);
  }
  return (v * 255 + 0.5) | 0;
}

// box blur of radius r along x then y, edges clamped
function blur(a, tmp, r) {
  const n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const o = y * W;
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[o + cl(k, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[o + x] = s / n;
      s += a[o + min(W - 1, x + r + 1)] - a[o + max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[cl(k, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      a[y * W + x] = s / n;
      s += tmp[min(H - 1, y + r + 1) * W + x] - tmp[max(0, y - r) * W + x];
    }
  }
}
