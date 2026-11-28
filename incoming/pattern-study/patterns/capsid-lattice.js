// ===== Patternflow pattern =====
// Title:   Capsid Lattice
// Family:  capsid
// Idea:    One big jewel shell turns on a wandering axis in the dark, a hexagonal lattice of raised round capsomers wrapped on an icosahedron with twelve gold pentamers among the teal hexamers, and every half minute or so a front sweeps over it and melts the lattice into the next one, so the plain T = 3 and T = 4 shells, the chiral T = 7 spirals of either hand and the finer T = 13 and above appear one after another.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: quasi-equivalence of icosahedral virus capsids (Donald Caspar and Aaron Klug, 1962), where a closed shell is a hexagonal lattice wrapped on an icosahedron, its lattice vector (h, k) giving the triangulation number T = h^2 + hk + k^2, 12 pentamers and 10(T-1) hexamers; the same lattices are the Goldberg polyhedra (Michael Goldberg, 1937, year from memory); pattern round 281
// Round:   281
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Tumble=0..4, Lattice=7..28, Relief=-1..1
//
// Knob 1: Hue. Turns the whole palette once round the wheel: at 0 the twelve pentamers are gold (hue 0.10) and the hexamers teal and blue-teal (0.52 and 0.585) on a deep indigo (0.72); at 0.25 the pentamers are green and the hexamers violet; at 0.5 the pentamers are blue and the hexamers rose; 1 is 0 again.
// Knob 2: Tumble. 0 to 4, opening at 2. How fast the shell turns and how fast its axis wanders. At 2 the shell turns about 0.07 rad/s, so the surface at the middle of the disc moves about 1.9 LED a second, and the axis circles every 75 s while it nods between nearly face-on and edge-on; at 4 twice as fast; at 0 the shell stands still and only the lamp, the dust and the lattice changes go on.
// Knob 3: Lattice. 7 to 28, opening at 7. The triangulation number T the shell heads for. The knob picks the allowed shell nearest to it (7, 9, 12, 13, 16, 19, 21, 25, 27 or 28) and the shell goes there at once, in 3 s, and holds for 35 s; after that it wanders to its neighbours in T, within a factor of about 1.7 either way, now and then to the mirror image of a chiral one, and rarely to T = 1, 3 or 4 when the knob is low. Capsomers are 11 LED across at T = 7, 8 at T = 13 and 6 at T = 28 at the middle of the disc.
// Knob 4: Relief. -1 to 1, opening at 0.06. How far the capsomers stand out. At -1 they are flat tiles with a thin groove, lit only as a ball; at the opening they are domes with a bright lit lip, a dark groove and a glint each; at 1 they are steep beads with a hard glint, a deep black groove and a strong lip on the lamp side.
//
// The model. The shell is the Caspar-Klug construction. The lattice is the plane triangular lattice with axial coordinates (u, w). The 20 faces of the icosahedron are each laid on the lattice triangle with corners (0, 0), (h, k) and (-k, h + k), which has area T/2 cells, so 20 faces hold 10 T + 2 lattice points,
// the 12 corners being pentamers (five neighbours) and the rest hexamers. Each pixel is a ray along z onto a sphere of radius 27 LED. The hit point is rotated into the icosahedron's frame, the face with the largest dot product is taken, the point is projected from the centre onto that face's plane,
// its barycentric coordinates b1, b2 give (u, w) = b1 (h, k) + b2 (-k, h + k), and cube rounding finds the nearest lattice point, the capsomer. The distance to its centre is a rounded hexagon metric (the sixth power norm of the three projections on the neighbour directions), 0.5 at the middle of a wall. The six subunits of a hexamer
// are its sectors, drawn alternately in two tints (the quasi-equivalent B and C of T = 3); a pentamer has five, split along the icosahedron's edges. Capsomer colour jitters smoothly with the capsomer's place on the sphere. Edges are anti-aliased from the analytic Jacobian of (u, w) against the pixel, so the groove stays about 1.2 LED wide and
// the lattice fades into the mean colour where capsomers are squeezed under 3 LED at the limb. A lattice change is a front: a plane sweeping through the visible hemisphere, and across its 13 LED band both lattices are looked up with their relief fading to zero at the middle, so the shell melts to a smooth glossy ball for an instant and recrystallises as the new lattice. What is drawn and not modelled: the lamp, rim light, dust, rings.
// The orientation integrates a rotation about an axis that precesses and nods at rates that do not divide each other, so the turning never repeats.

const W = 64, H = 128;
const { floor, sqrt, exp, sin, cos, min, max, abs, pow, log, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the icosahedron, once
const NF = 20;
const FN = new Float64Array(NF * 3), FD = new Float64Array(NF), FV0 = new Float64Array(NF * 3), FE1 = new Float64Array(NF * 3), FE2 = new Float64Array(NF * 3);
const FB = new Float64Array(NF * 6), FBV = new Float64Array(NF * 2);
{
  const P = (1 + sqrt(5)) / 2, vs = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const p of [[0, a, b * P], [a, b * P, 0], [b * P, 0, a]]) {
    const l = sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
    vs.push([p[0] / l, p[1] / l, p[2] / l]);
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const e2 = 4 / (1 + P * P);
  let f = 0;
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
    if (abs(d2(vs[i], vs[j]) - e2) > 1e-6 || abs(d2(vs[j], vs[k]) - e2) > 1e-6 || abs(d2(vs[i], vs[k]) - e2) > 1e-6) continue;
    let a = vs[i], b = vs[j], c = vs[k];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    if (cr[0] * (a[0] + b[0] + c[0]) + cr[1] * (a[1] + b[1] + c[1]) + cr[2] * (a[2] + b[2] + c[2]) < 0) { const t = b; b = c; c = t; }
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cen = [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]], cl3 = sqrt(cen[0] ** 2 + cen[1] ** 2 + cen[2] ** 2);
    for (let q = 0; q < 3; q++) { FN[f * 3 + q] = cen[q] / cl3; FV0[f * 3 + q] = a[q]; FE1[f * 3 + q] = e1[q]; FE2[f * 3 + q] = e2v[q]; }
    FD[f] = a[0] * FN[f * 3] + a[1] * FN[f * 3 + 1] + a[2] * FN[f * 3 + 2];
    const g11 = e1[0] ** 2 + e1[1] ** 2 + e1[2] ** 2, g22 = e2v[0] ** 2 + e2v[1] ** 2 + e2v[2] ** 2, g12 = e1[0] * e2v[0] + e1[1] * e2v[1] + e1[2] * e2v[2];
    const det = g11 * g22 - g12 * g12;
    for (let q = 0; q < 3; q++) {
      FB[f * 6 + q] = (g22 * e1[q] - g12 * e2v[q]) / det;
      FB[f * 6 + 3 + q] = (-g12 * e1[q] + g11 * e2v[q]) / det;
    }
    FBV[f * 2] = FB[f * 6] * a[0] + FB[f * 6 + 1] * a[1] + FB[f * 6 + 2] * a[2];
    FBV[f * 2 + 1] = FB[f * 6 + 3] * a[0] + FB[f * 6 + 4] * a[1] + FB[f * 6 + 5] * a[2];
    f++;
  }
}

// ---- the allowed shells, (h, k); h > k is one hand, h < k the other
const LATS = [[1, 0], [1, 1], [2, 0], [2, 1], [1, 2], [3, 0], [2, 2], [3, 1], [1, 3], [4, 0], [3, 2], [2, 3], [4, 1], [1, 4], [5, 0], [3, 3], [4, 2], [2, 4]].map(([h, k]) => makeLat(h, k));

function makeLat(h, k) {
  const T = h * h + h * k + k * k, C = new Float64Array(NF * 8);
  for (let f = 0; f < NF; f++) {
    for (let q = 0; q < 3; q++) {
      const b0 = FB[f * 6 + q], b1 = FB[f * 6 + 3 + q];
      C[f * 8 + q] = h * b0 - k * b1;
      C[f * 8 + 3 + q] = k * b0 + (h + k) * b1;
    }
    C[f * 8 + 6] = h * FBV[f * 2] - k * FBV[f * 2 + 1];
    C[f * 8 + 7] = k * FBV[f * 2] + (h + k) * FBV[f * 2 + 1];
  }
  const th = atan2(k * 0.8660254, h + k * 0.5);
  return { h, k, T, C, th, kf: 2.0 * sqrt(T) };
}

// ---- per-frame state shared by the shading functions
let Rv = new Float64Array(9), Rb = new Float64Array(9);
let NGX = 0, NGY = 0, NGZ = 0, PBX = 0, PBY = 0, PBZ = 0;
const DPX = new Float64Array(3), DPY = new Float64Array(3);
let LX = 0, LY = 0, LZ = 0, HX = 0, HY = 0, HZ = 0, RLX = 0, RLY = 0;
let RELIEF = 0.53;
let HP = 0.1, HH = 0.52, TJ1 = 0, TJ2 = 0, TJ3 = 0;
const CT = [0, 0, 0], GRV = [0.02, 0.02, 0.06], MEAN = [0.2, 0.6, 0.7], RIMC = [0.6, 0.85, 1.0], WARM = [1, 0.93, 0.8];
const OUT = [0, 0, 0];

// one lattice looked up at the pixel; fills the colour into OUT. fa is how much structure it may show, 0 to 1
function shade(L, f, fa) {
  const C = L.C, o = f * 8, nx = FN[f * 3], ny = FN[f * 3 + 1], nz = FN[f * 3 + 2];
  const s = PBX * nx + PBY * ny + PBZ * nz, dn = FD[f], kk = dn / s;
  const gx = C[o] * PBX + C[o + 1] * PBY + C[o + 2] * PBZ, gy = C[o + 3] * PBX + C[o + 4] * PBY + C[o + 5] * PBZ;
  const u = kk * gx - C[o + 6], w = kk * gy - C[o + 7];
  // lattice units per LED, from the Jacobian
  let dsx = nx * DPX[0] + ny * DPX[1] + nz * DPX[2], dsy = nx * DPY[0] + ny * DPY[1] + nz * DPY[2];
  const dgx0 = C[o] * DPX[0] + C[o + 1] * DPX[1] + C[o + 2] * DPX[2], dgy0 = C[o + 3] * DPX[0] + C[o + 4] * DPX[1] + C[o + 5] * DPX[2];
  const dgx1 = C[o] * DPY[0] + C[o + 1] * DPY[1] + C[o + 2] * DPY[2], dgy1 = C[o + 3] * DPY[0] + C[o + 4] * DPY[1] + C[o + 5] * DPY[2];
  const is = 1 / s, is2 = gx * is * is, js2 = gy * is * is;
  const dux = dn * (dgx0 * is - is2 * dsx), dwx = dn * (dgy0 * is - js2 * dsx);
  const duy = dn * (dgx1 * is - is2 * dsy), dwy = dn * (dgy1 * is - js2 * dsy);
  const lx0 = dux + dwx * 0.5, ly0 = dwx * 0.8660254, lx1 = duy + dwy * 0.5, ly1 = dwy * 0.8660254;
  const fw = sqrt(0.5 * (lx0 * lx0 + ly0 * ly0 + lx1 * lx1 + ly1 * ly1));
  // nearest lattice point
  const x = u, z = w, y = -x - z;
  let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const ex = abs(rx - x), ey = abs(ry - y), ez = abs(rz - z);
  if (ex > ey && ex > ez) rx = -ry - rz; else if (ey > ez) ry = -rx - rz; else rz = -rx - ry;
  const cu = rx, cw = rz, dU = u - cu, dW = w - cw;
  const a0 = dU + dW * 0.5, a1 = dU * 0.5 + dW, a2 = (dW - dU) * 0.5;
  const q0 = a0 * a0, q1 = a1 * a1, q2 = a2 * a2;
  const rho = pow(q0 * q0 * q0 + q1 * q1 * q1 + q2 * q2 * q2, 1 / 6);
  const h = L.h, k = L.k, T = L.T;
  const pent = (cu === 0 && cw === 0) || (cu === h && cw === k) || (cu === -k && cw === h + k);
  // centre of the capsomer on the sphere
  const b1c = ((h + k) * cu + k * cw) / T, b2c = (-k * cu + h * cw) / T;
  let cx = FV0[f * 3] + b1c * FE1[f * 3] + b2c * FE2[f * 3], cy = FV0[f * 3 + 1] + b1c * FE1[f * 3 + 1] + b2c * FE2[f * 3 + 1], cz = FV0[f * 3 + 2] + b1c * FE1[f * 3 + 2] + b2c * FE2[f * 3 + 2];
  const cn = 1 / sqrt(cx * cx + cy * cy + cz * cz);
  cx *= cn; cy *= cn; cz *= cn;
  // direction from the centre to the pixel, in the tangent plane, into the view frame
  let tx = PBX - cx, ty = PBY - cy, tz = PBZ - cz;
  const td = tx * PBX + ty * PBY + tz * PBZ;
  tx -= td * PBX; ty -= td * PBY; tz -= td * PBZ;
  const tl = sqrt(tx * tx + ty * ty + tz * tz) + 1e-9;
  tx /= tl; ty /= tl; tz /= tl;
  const tvx = Rv[0] * tx + Rv[1] * ty + Rv[2] * tz, tvy = Rv[3] * tx + Rv[4] * ty + Rv[5] * tz, tvz = Rv[6] * tx + Rv[7] * ty + Rv[8] * tz;
  // structure shown
  const detail = 1 - sm(0.2, 0.46, fw), fe = fa * detail;
  const sv = (1 - sm(0.075, 0.125, fw)) * fa;
  const rel = RELIEF;
  const GW = 0.6 + 0.35 * rel;
  const rhoE = cl(0.5 - GW * fw, 0.3, 0.488), aa = 0.55 * fw + 0.008;
  const inside = 1 - sm(rhoE - aa, rhoE + aa, rho);
  const q = min(1, rho / rhoE);
  // base colour: pentamer gold, hexamer sectors in two tints
  const dxc = dU + dW * 0.5, dyc = dW * 0.8660254, rc = sqrt(dxc * dxc + dyc * dyc);
  const ang = atan2(dyc, dxc);
  const ph0 = pent ? L.th : 0.5235988;
  const va = (ang - ph0) * 0.9549297 + 0.5, vf = va - floor(va);
  const par = (floor(va) & 1) === 0;
  const seamD = min(vf, 1 - vf) * 1.0471976 * rc;
  const seam = sv * (1 - sm(0.5 * fw, 1.5 * fw + 0.01, seamD)) * sm(0.05, 0.16, rc) * inside;
  // smooth jitter by place: the capsomers drift through a run of hues, the pentamers hardly
  const jt = 0.5 * (sin(L.kf * cx + 0.7 + TJ1) + sin(L.kf * (0.6 * cy - 0.8 * cz) + 2.1 + TJ2) + sin(L.kf * (0.7 * cz + 0.7 * cx - 0.5 * cy) + 4.0 + TJ3)) / 1.5;
  const jt2 = sin(L.kf * (0.8 * cy + 0.5 * cz) + 1.1 + TJ3) * 0.5 + 0.5 * sin(L.kf * (cx - 0.6 * cz) + 3.3 + TJ1);
  if (pent) hsv(HP + 0.02 * jt, 0.68, 1.0 - 0.07 * jt2, CT);
  else hsv(HH + 0.085 * jt + (par ? 0 : 0.07 * sv), 0.82 - 0.1 * jt2, 0.9 + 0.08 * jt2 * jt2 - 0.06 * jt, CT);
  let br = CT[0], bg = CT[1], bb = CT[2];
  const sf = sqrt(fe);
  br = MEAN[0] + (br - MEAN[0]) * sf; bg = MEAN[1] + (bg - MEAN[1]) * sf; bb = MEAN[2] + (bb - MEAN[2]) * sf;
  // dome normal
  const tilt = 1.3 * rel * pow(q, 1.3) * fe;
  let nx2 = NGX + tvx * tilt, ny2 = NGY + tvy * tilt, nz2 = NGZ + tvz * tilt;
  const nl = 1 / sqrt(nx2 * nx2 + ny2 * ny2 + nz2 * nz2);
  nx2 *= nl; ny2 *= nl; nz2 *= nl;
  let dif = (nx2 * LX + ny2 * LY + nz2 * LZ + 0.3) / 1.3;
  dif = dif < 0 ? 0 : dif;
  const nh = nx2 * HX + ny2 * HY + nz2 * HZ;
  const spec = nh > 0 ? pow(nh, 36) * (0.2 + 0.8 * rel) * (0.35 + 0.65 * inside) : 0;
  const em = (1 - q * q) * (1 - q * q) * 0.24 * fe;
  let lit = 0.15 + 0.95 * dif + em;
  // groove and lip
  let r = br * lit, g = bg * lit, b = bb * lit;
  const lfa = max(0, (tvx * LX + tvy * LY) / (sqrt(LX * LX + LY * LY) + 1e-3));
  const lip = exp(-(((rho - (rhoE - 0.04 - 0.3 * fw)) / (0.03 + 0.5 * fw)) ** 2)) * (0.16 + 0.7 * lfa) * (0.3 + 0.7 * rel) * fe;
  r += lip * (0.5 + 0.5 * br) * (0.4 + 0.6 * dif + 0.2); g += lip * (0.5 + 0.5 * bg) * (0.4 + 0.6 * dif + 0.2); b += lip * (0.5 + 0.5 * bb) * (0.4 + 0.6 * dif + 0.2);
  const sd = 1 - 0.45 * seam;
  r *= sd; g *= sd; b *= sd;
  const gd = (0.62 + 0.38 * rel) * fe * (1 - inside);
  const gl = 0.25 + 0.75 * dif;
  r += (GRV[0] * gl - r) * gd; g += (GRV[1] * gl - g) * gd; b += (GRV[2] * gl - b) * gd;
  r += spec * WARM[0]; g += spec * WARM[1]; b += spec * WARM[2];
  OUT[0] = r; OUT[1] = g; OUT[2] = b;
}

// ---- state
function rodrigues(ax, ay, az, th, M) {
  const c = cos(th), s = sin(th), t = 1 - c;
  M[0] = c + ax * ax * t; M[1] = ax * ay * t - az * s; M[2] = ax * az * t + ay * s;
  M[3] = ay * ax * t + az * s; M[4] = c + ay * ay * t; M[5] = ay * az * t - ax * s;
  M[6] = az * ax * t - ay * s; M[7] = az * ay * t + ax * s; M[8] = c + az * az * t;
}
function mul3(A, B, Cc) {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Cc[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
}
function ortho(M) {
  let a = [M[0], M[1], M[2]], b = [M[3], M[4], M[5]];
  let l = sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  a = [a[0] / l, a[1] / l, a[2] / l];
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  b = [b[0] - d * a[0], b[1] - d * a[1], b[2] - d * a[2]];
  l = sqrt(b[0] * b[0] + b[1] * b[1] + b[2] * b[2]);
  b = [b[0] / l, b[1] / l, b[2] / l];
  M[0] = a[0]; M[1] = a[1]; M[2] = a[2]; M[3] = b[0]; M[4] = b[1]; M[5] = b[2];
  M[6] = a[1] * b[2] - a[2] * b[1]; M[7] = a[2] * b[0] - a[0] * b[2]; M[8] = a[0] * b[1] - a[1] * b[0];
}

const NDUST = 30;

export function setup(params) {
  const R0 = new Float64Array(9);
  const ax = Math.random() - 0.5, ay = Math.random() - 0.5, az = Math.random() - 0.5, al = sqrt(ax * ax + ay * ay + az * az) + 1e-6;
  rodrigues(ax / al, ay / al, az / al, TAU * Math.random(), R0);
  const dust = [];
  for (let i = 0; i < NDUST; i++) {
    dust.push({
      x: Math.random() * (W + 20) - 10, y: Math.random() * (H + 20) - 10,
      vx: (Math.random() - 0.5) * 0.9, vy: -(0.35 + Math.random() * 1.1),
      sg: 1.5 + Math.random() * 1.5, a: 0.3 + Math.random() * 0.5, c: floor(Math.random() * 3),
      ph: TAU * Math.random(), om: 0.15 + 0.4 * Math.random(),
    });
  }
  params.s = {
    t: 0, R: R0, pp: TAU * Math.random(), np: TAU * Math.random(),
    cur: 3, nxt: -1, mt: 0, dur: 9, dwell: 24, hist: [], front: [0.8, 0.2, 0.3], fdir: 0,
    kLast: null, kApplied: null, kQuiet: 0, first: true,
    dust, dr: new Float32Array(W * H), dg: new Float32Array(W * H), db: new Float32Array(W * H),
    tj: TAU * Math.random(),
  };
}

function nearestLat(tc, prefer) {
  let best = 0, bd = 1e9;
  for (let i = 0; i < LATS.length; i++) {
    const d = abs(log(LATS[i].T / tc)) + (i === prefer ? -1e-3 : 0);
    if (d < bd - 1e-9) { bd = d; best = i; }
  }
  return best;
}

function startTransition(S, target, dur) {
  S.nxt = target;
  S.mt = 0;
  S.dur = dur;
  const a = TAU * Math.random();
  const zz = 0.1 + 0.5 * Math.random();
  const xy = sqrt(1 - zz * zz);
  S.front = [cos(a) * xy, sin(a) * xy, zz];
}

function pickNext(S, tc) {
  let tot = 0;
  const w = [];
  for (let i = 0; i < LATS.length; i++) {
    if (i === S.cur || S.hist.includes(i)) { w.push(0); continue; }
    const d = log(LATS[i].T / tc);
    let wi = exp(-(d * d) / (2 * 0.5 * 0.5)) + 0.025;
    if (LATS[i].T === LATS[S.cur].T) wi *= 0.6;
    w.push(wi);
    tot += wi;
  }
  let r = Math.random() * tot;
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) return i; }
  return (S.cur + 1) % LATS.length;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 7, 0.06], d = cl(dt || 0, 0, 0.1);
  const kn = [0, 2, 7, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) kn[i] = kv[i];
  S.k = S.k || kn.slice();
  const al = 1 - exp(-d / 0.12);
  for (let i = 0; i < 4; i++) S.k[i] += (kn[i] - S.k[i]) * (S.first ? 1 : al);
  const tc = cl(kn[2], 7, 28);
  if (S.first) {
    S.first = false;
    S.cur = nearestLat(tc, 3);
    S.kLast = tc; S.kApplied = tc;
    S.t = 0;
  }
  S.t += d;
  const t = S.t, K = cl(kn[1], 0, 4);
  for (const m of S.dust) {
    m.x += m.vx * d; m.y += m.vy * d;
    if (m.y < -10) m.y += H + 20;
    if (m.x < -10) m.x += W + 20;
    if (m.x > W + 10) m.x -= W + 20;
  }
  // the knob settles somewhere: go there fast and hold
  if (abs(tc - S.kLast) > 0.001) { S.kLast = tc; S.kQuiet = 0; } else S.kQuiet += d;
  if (S.kQuiet > 0.5 && abs(tc - S.kApplied) > 0.05) {
    S.kApplied = tc;
    if (S.nxt >= 0) { if (S.mt / S.dur > 0.5) S.cur = S.nxt; S.nxt = -1; }
    const target = nearestLat(tc, S.cur);
    if (target !== S.cur) startTransition(S, target, 3.2);
    S.hist = [S.cur];
    S.dwell = 35;
  }
  // wander around the chosen T
  if (S.nxt >= 0) {
    S.mt += d;
    if (S.mt >= S.dur) {
      S.hist.push(S.cur);
      if (S.hist.length > 3) S.hist.shift();
      S.cur = S.nxt; S.nxt = -1;
      S.dwell = Math.max(S.dwell, 0) + 0;
      S.dwell = 26 + 30 * Math.random();
    }
  } else {
    S.dwell -= d;
    if (S.dwell <= 0) { startTransition(S, pickNext(S, S.kApplied), 9); }
  }
  // the turning: a rotation about an axis that precesses and nods
  const rate = K * (1 + 0.3 * sin(TAU * t / 47 + 0.7) + 0.2 * sin(TAU * t / 83 + 2.1));
  S.pp += 0.0838 * K * d;
  S.np += 0.0565 * K * d;
  const io = 1.05 + 0.4 * sin(S.np) + 0.12 * sin(S.np * 0.37 + 1);
  const ax = sin(io) * cos(S.pp), ay = sin(io) * sin(S.pp), az = cos(io);
  const dR = new Float64Array(9), nR = new Float64Array(9);
  rodrigues(ax, ay, az, 0.036 * rate * d, dR);
  mul3(dR, S.R, nR);
  ortho(nR);
  S.R = nR;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, k = S.k;
  Rv = S.R;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Rb[i * 3 + j] = Rv[j * 3 + i];
  RELIEF = cl(0.5 + 0.5 * k[3], 0, 1);
  // palette
  const hP = 0.10 + k[0], hH1 = hP + 0.42, hB = hP + 0.62;
  HP = hP; HH = hH1;
  TJ1 = S.tj + 0.17 * t; TJ2 = S.tj * 2 - 0.121 * t; TJ3 = S.tj * 3 + 0.083 * t;
  hsv(hB, 0.75, 0.05, GRV);
  hsv(hH1 + 0.02, 0.55, 0.62, MEAN);
  MEAN[0] = MEAN[0] * 0.82 + GRV[0] * 0.18; MEAN[1] = MEAN[1] * 0.82 + GRV[1] * 0.18; MEAN[2] = MEAN[2] * 0.82 + GRV[2] * 0.18;
  hsv(hH1 + 0.04, 0.4, 1.0, RIMC);
  const bgTop = [0, 0, 0], bgBot = [0, 0, 0], glowC = [0, 0, 0], ringC = [0, 0, 0], dc = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const hD = 0.05 * sin(0.083 * t + S.tj) + 0.035 * sin(0.047 * t + 2 * S.tj);
  hsv(hB + hD, 0.8, 0.23, bgTop); hsv(hB - 0.1 + hD, 0.75, 0.2, bgBot); hsv(hH1, 0.7, 0.5, glowC); hsv(hH1 - 0.03, 0.45, 0.75, ringC);
  hsv(hP, 0.72, 1, dc[0]); hsv(hH1, 0.62, 1, dc[1]); hsv(hB + 0.08, 0.6, 1, dc[2]);
  // the lamp and the rim light
  const la = -2.2 + 0.8 * sin(0.0517 * t + 1.3) + 0.45 * sin(0.0191 * t + 4.0), le = 0.75 + 0.3 * sin(0.0337 * t + 2.0);
  LX = cos(la) * cos(le); LY = sin(la) * cos(le); LZ = sin(le);
  const hx = LX, hy = LY, hz = LZ + 1, hl = sqrt(hx * hx + hy * hy + hz * hz);
  HX = hx / hl; HY = hy / hl; HZ = hz / hl;
  const ra = 0.5 + 0.3 * sin(0.0411 * t + 0.4);
  RLX = cos(ra); RLY = sin(ra);
  // the shell and its drift
  const cx = 32 + 1.8 * sin(0.043 * t + 1) + 1.0 * sin(0.0171 * t + 4), cy = 64 + 3.5 * sin(0.031 * t + 2) + 2 * sin(0.0127 * t);
  const R = 27 + 0.5 * sin(0.057 * t + 0.3);
  // dust
  const { dr, dg, db } = S;
  dr.fill(0); dg.fill(0); db.fill(0);
  for (const m of S.dust) {
    const tw = (0.65 + 0.35 * sin(m.om * t + m.ph)) * m.a, col = dc[m.c], rr = ceilR(m.sg * 3);
    const x0 = max(0, floor(m.x - rr)), x1 = min(W - 1, floor(m.x + rr)), y0 = max(0, floor(m.y - rr)), y1 = min(H - 1, floor(m.y + rr));
    const i2 = -0.5 / (m.sg * m.sg);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const e = exp(((x + 0.5 - m.x) ** 2 + (y + 0.5 - m.y) ** 2) * i2) * tw * 0.7, p = y * W + x;
      dr[p] += e * col[0]; dg[p] += e * col[1]; db[p] += e * col[2];
    }
  }
  // transition front
  const tr = S.nxt >= 0, pr = tr ? sm(0, 1, S.mt / S.dur) : 0, fpos = -1.45 + 2.9 * pr;
  const LA = LATS[S.cur], LB = tr ? LATS[S.nxt] : null, Fd = S.front;
  const R2o = (R + 1.2) * (R + 1.2);
  // rings
  const rg = [[39 + 1.3 * sin(0.061 * t + 0.5), 3, 0.17, 0.021, 0.0], [49 + 1.6 * sin(0.047 * t + 2.0), 2, 0.12, -0.017, 1.7], [61 + 2 * sin(0.037 * t + 4.0), 5, 0.1, 0.013, 3.1]];
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5 - cy, yf = y / (H - 1);
    for (let x = 0; x < W; x++) {
      const xx = x + 0.5 - cx, r2 = xx * xx + yy * yy, rr = sqrt(r2), p = y * W + x;
      // background
      const cloud = 0.78 + 0.34 * sin(0.09 * x + 0.13 * y + 0.047 * t) * sin(0.07 * y - 0.05 * x + 0.037 * t + 1.0) + 0.14 * sin(0.15 * x - 0.06 * y + 0.025 * t + 2.0);
      let br = (bgTop[0] + (bgBot[0] - bgTop[0]) * yf) * cloud, bg = (bgTop[1] + (bgBot[1] - bgTop[1]) * yf) * cloud, bb = (bgTop[2] + (bgBot[2] - bgTop[2]) * yf) * cloud;
      const oo = max(0, rr - R);
      const gl = 0.34 * exp(-oo / 9) + 0.12 * exp(-oo / 26);
      br += glowC[0] * gl; bg += glowC[1] * gl; bb += glowC[2] * gl;
      let ang = 1e9;
      for (let i = 0; i < 3; i++) {
        const dd = rr - rg[i][0];
        if (dd > -4 && dd < 4) {
          if (ang === 1e9) ang = atan2(yy, xx);
          const e = exp(-(dd * dd) / 1.8) * rg[i][2] * (0.5 + 0.5 * sin(rg[i][1] * ang + rg[i][3] * t * 6 + rg[i][4]));
          br += ringC[0] * e; bg += ringC[1] * e; bb += ringC[2] * e;
        }
      }
      br += dr[p]; bg += dg[p]; bb += db[p];
      let r = br, g = bg, b = bb;
      if (r2 < R2o) {
        const rc = rr < R - 0.02 ? rr : R - 0.02;
        const cov = cl(R + 0.5 - rr, 0, 1);
        const X = xx / R, Y = yy / R, rq = rc / R;
        const sc = rr < R - 0.02 ? 1 : rq / (rr / R + 1e-9);
        const nx = X * sc, ny = Y * sc, nz = sqrt(max(1e-4, 1 - nx * nx - ny * ny));
        NGX = nx; NGY = ny; NGZ = nz;
        PBX = Rb[0] * nx + Rb[1] * ny + Rb[2] * nz; PBY = Rb[3] * nx + Rb[4] * ny + Rb[5] * nz; PBZ = Rb[6] * nx + Rb[7] * ny + Rb[8] * nz;
        // derivatives of the hit point against the pixel
        const iR = 1 / R, dzx = -nx / nz * iR, dzy = -ny / nz * iR;
        DPX[0] = Rb[0] * iR + Rb[2] * dzx; DPX[1] = Rb[3] * iR + Rb[5] * dzx; DPX[2] = Rb[6] * iR + Rb[8] * dzx;
        DPY[0] = Rb[1] * iR + Rb[2] * dzy; DPY[1] = Rb[4] * iR + Rb[5] * dzy; DPY[2] = Rb[7] * iR + Rb[8] * dzy;
        // the face
        let f = 0, bd = -2;
        for (let i = 0; i < NF; i++) {
          const dv = PBX * FN[i * 3] + PBY * FN[i * 3 + 1] + PBZ * FN[i * 3 + 2];
          if (dv > bd) { bd = dv; f = i; }
        }
        let wm = 0;
        if (tr) wm = sm(0, 1, (fpos - (nx * Fd[0] + ny * Fd[1] + nz * Fd[2])) / 0.8 + 0.5);
        let sr, sg, sb;
        if (!tr || wm <= 0.001) { shade(LA, f, 1); sr = OUT[0]; sg = OUT[1]; sb = OUT[2]; }
        else if (wm >= 0.999) { shade(LB, f, 1); sr = OUT[0]; sg = OUT[1]; sb = OUT[2]; }
        else {
          shade(LA, f, 1 - sm(0, 0.55, wm));
          const ar = OUT[0], ag = OUT[1], ab = OUT[2];
          shade(LB, f, 1 - sm(0, 0.55, 1 - wm));
          const mw = sm(0.35, 0.65, wm);
          sr = ar + (OUT[0] - ar) * mw; sg = ag + (OUT[1] - ag) * mw; sb = ab + (OUT[2] - ab) * mw;
        }
        // rim light, from behind and to one side
        const rim = pow(1 - nz, 2.4) * (0.45 + 0.55 * max(0, (nx * RLX + ny * RLY) / (sqrt(nx * nx + ny * ny) + 1e-4))) * 0.6;
        sr += RIMC[0] * rim; sg += RIMC[1] * rim; sb += RIMC[2] * rim;
        r = br * (1 - cov) + sr * cov; g = bg * (1 - cov) + sg * cov; b = bb * (1 - cov) + sb * cov;
      }
      display.setPixel(x, y, r > 1 ? 255 : r < 0 ? 0 : (r * 255) | 0, g > 1 ? 255 : g < 0 ? 0 : (g * 255) | 0, b > 1 ? 255 : b < 0 ? 0 : (b * 255) | 0);
    }
  }
}

function ceilR(v) { return Math.ceil(v); }
