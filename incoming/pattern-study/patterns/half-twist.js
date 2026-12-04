// ===== Patternflow pattern =====
// Title:   Half Twist
// Family:  onesided
// Idea:    A shaded ribbon closed into a ring after Half Turns half-turns tumbles slowly in the middle of the panel with one face coral-gold and the other teal, and where an odd number of turns forces the colour to change a thin bright seam runs across the band; Cuts slits it down its length and the pieces drift apart, one band twice as long for a cut Moebius band, two linked rings for a cut full-twist one.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the one-sided band (August Moebius and Johann Listing, 1858, from memory) and the classic demonstration of cutting it along its length; the rendering is original: a depth buffer of ruled-surface triangles at twice the LED resolution, Gouraud colours worked out at the corners, a ring that also writhes on slow sine modes of incommensurate periods
// Round:   331
// ===============================
// @matrix 64x128
// @knobs Half Turns=1..5, Cuts=0..2, Width=0.3..0.8, Tumble=0..1
//
// Knob 1: Half Turns. 1 to 5, opening at 1. Sets how many half-turns the band has before it closes: 1 is a Moebius band, 2 a ring with one full twist, 3 a Moebius band with three lobes, 4 and 5 more of the same. The knob is continuous, but the twist snaps to the nearest whole number and glides there over 1.2 s.
// Knob 2: Cuts. 0 to 2, opening at 2. Slits the band down its length: 0 leaves it whole, 1 cuts down the middle, 2 cuts a third of the width in from each edge. The pieces drift 0.14 ring radius apart, and glide back together when the cuts go.
// Knob 3: Width. 0.3 to 0.8, opening at 0.3. Half the band's width as a share of the ring radius. The ring shrinks from 21.7 LED radius at 0.3 to 16 LED at 0.8, so a broad belt still sits inside the 64 LED panel.
// Knob 4: Tumble. 0 to 1, opening at 0.06. At 0 the ring turns once about its own axis in 157 s and rocks up to 18 degrees; at 1 it turns once in 45 s and its tilt and roll swing past a half turn either way, so it rolls through every view.
//
// The ring is a centre circle of radius R = 27.5 / (1 + 0.9 Width) with a strip of half width Width R laid across
// it. 48 rows make one lap, and each row holds the centre point and the strip vector, cos(t) along the radius plus
// sin(t) along the axis, where t = Half Turns u / 2 for the angle u round the ring. An odd twist turns the surface
// normal over between the end of the lap and its start, so the face colour has to change there. That row is the
// seam, drawn as a flat pale-gold triangle pair across the band. Coral-gold is the face the normal points to,
// teal-blue the other.
//
// A cut piece is a strip given by its centre across the width, its half width and its laps. A middle cut of an odd
// band is one piece of two laps, of an even band two rings of one lap. Two cuts at a third give a one-lap middle
// piece and, for an odd band, one two-lap outer piece (even: two rings). Changing the twist or the cuts takes
// 1.2 s: the old pieces thin away, then the new ones grow.
//
// Triangles go into a 128 by 256 depth buffer, 2 by 2 samples to an LED, with colours worked out at the corners
// from the normal: a key light that wanders on a small circle, a dim fill from the right, a specular term of power
// 28, a rim and a depth cue. The ground is indigo with a faint vignette, and an LED with no sample under it reads
// the ground.
//
// Everything else that moves is a sum of three sines with periods from 26 to 195 s, and nothing is random: tilt,
// roll, position (up to 9 LED across and 22 up and down), size, nine low modes of the ring's radius, height, twist
// and width, the light, and the two face colours, which turn about the grey axis by at most 45 degrees at periods
// of 250 s and 102 s. Faster periods let a frame come back too easily, and slower ones leave frames 20 s apart too
// alike. A turntable alone would repeat itself every 78 s at Tumble 0, because the ring looks the same after half a
// turn, so tilt and roll move at every Tumble.
//
// half-twist.h beside this file is the same pattern for the device.

const W = 64, H = 128, SS = 2, SW = W * SS, SH = H * SS;
const { floor, ceil, sin, cos, sqrt, exp, min, max, PI } = Math;
const TAU = 2 * PI;
const NS = 48;               // rows in one lap of the ring
const NR = 2 * NS + 1;       // rows kept: two laps, for the bands that go round twice
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sinC = (x) => sin(TAU * x);       // x in turns
const cosC = (x) => cos(TAU * x);
const rsq = (x) => 1 / sqrt(x);         // the device uses a bit trick good to 0.2 percent

const CT = new Float64Array(NS), ST = new Float64Array(NS);
for (let i = 0; i < NS; i++) { CT[i] = cos(TAU * i / NS); ST[i] = sin(TAU * i / NS); }

// colours, 0..1
const CORAL = [1.0, 0.52, 0.22], GOLD = [1.0, 0.68, 0.16], ROSE = [1.0, 0.38, 0.32];
const TEAL = [0.05, 0.66, 0.74], AQUA = [0.05, 0.74, 0.62], AZURE = [0.1, 0.46, 0.86];
const SEAMC = [255, 238, 178];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// the slow wanderers: each is three sines of incommensurate periods, in turns of its own clock
const ND = 20;
const DP = [26.2, 35.8, 46.6, 59.4, 74.2, 87.8, 106.6, 123.4, 143.8, 167.8, 194.6];
const RATE = [], PH0 = [];
for (let n = 0; n < ND; n++) {
  RATE.push([]); PH0.push([]);
  for (let j = 0; j < 3; j++) {
    RATE[n].push(1 / DP[(n * 5 + j * 3 + (n >> 2)) % 11]);
    const v = 0.381966 * (n * 3 + j + 1);
    PH0[n].push(v - floor(v));
  }
}
// the opening picture: tip and roll of the ring set, drift at rest
PH0[0] = [0.75, 0, 0]; PH0[1] = [0.1, 0, 0]; PH0[2] = [0, 0, 0]; PH0[3] = [0, 0, 0];
const D_TIP = 0, D_ROLL = 1, D_TX = 2, D_TY = 3, D_SC = 4, D_A2 = 5, D_A3 = 6, D_A4 = 7, D_B2 = 8, D_B3 = 9,
  D_C1 = 10, D_C2 = 11, D_D1 = 12, D_D2 = 13, D_WD = 14, D_LA = 15, D_LB = 16, D_HA = 17, D_HB = 18, D_EX = 19;

// pieces of the band as [centre of the strip across the width, half width of it, laps]
function cfgOf(k, c) {
  const odd = (k & 1) === 1;
  let key, pieces;
  if (c === 0) { key = 0; pieces = [[0, 1, 1]]; }
  else if (c === 1) {
    key = odd ? 1 : 2;
    pieces = odd ? [[0.5, 0.5, 2]] : [[0.5, 0.5, 1], [-0.5, 0.5, 1]];
  } else {
    key = odd ? 3 : 4;
    pieces = odd ? [[0, 1 / 3, 1], [2 / 3, 1 / 3, 2]] : [[0, 1 / 3, 1], [2 / 3, 1 / 3, 1], [-2 / 3, 1 / 3, 1]];
  }
  return { key, pieces, odd };
}

export function setup(params) {
  const p = params;
  p.init = false;
  p.ph = [];
  for (let n = 0; n < ND; n++) p.ph.push([PH0[n][0], PH0[n][1], PH0[n][2]]);
  p.dof = new Float64Array(ND);
  p.sp = 0.37; p.r2 = 0.1; p.r3 = 0.6; p.r4 = 0.3; p.y2 = 0.8; p.y3 = 0.2; p.w1 = 0.45; p.w2 = 0.9;
  p.d1 = 0.15; p.d2 = 0.7; p.br = 0; p.br2 = 0.25; p.hu = 0; p.hv = 0;
  p.kk = 1; p.kFrom = 1; p.kt = 1; p.ct = 2; p.tr = 1; p.e = 1;
  p.cfgA = cfgOf(1, 2); p.cfgB = cfgOf(1, 2);
  p.sep = 1; p.seam = 1;
  p.width = 0.3; p.tumble = 0.06;
  p.rC = new Float64Array(NR * 3); p.rE = new Float64Array(NR * 3);
  p.rdC = new Float64Array(NR * 3); p.rdE = new Float64Array(NR * 3);
  p.zb = new Float32Array(SW * SH);
  p.sr = new Float32Array(SW * SH); p.sg = new Float32Array(SW * SH); p.sb = new Float32Array(SW * SH);
  // two rows of corners, 7 per row, 6 numbers each: x, y, z, r, g, b
  p.va = new Float64Array(7 * 6); p.vb = new Float64Array(7 * 6);
  // the ground: deep indigo, a little lighter toward the middle
  p.bg = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    const dy = (y + 0.5 - 64) / 64;
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - 32) / 32;
      const g = exp(-1.12 * (dx * dx + dy * dy)), i = (y * W + x) * 3;
      p.bg[i] = floor(7 + 14 * g + 0.5); p.bg[i + 1] = floor(5 + 9 * g + 0.5); p.bg[i + 2] = floor(24 + 34 * g + 0.5);
    }
  }
}

export function update(dt, input, params) {
  const p = params;
  const kn = input.knobValues || [1, 2, 0.3, 0.06];
  const kt = cl(floor(kn[0] + 0.5), 1, 5), ct = cl(floor(kn[1] + 0.5), 0, 2);
  p.width = cl(kn[2], 0.3, 0.8);
  p.tumble = cl(kn[3], 0, 1);
  if (!p.init) {
    p.init = true;
    p.kt = kt; p.ct = ct; p.kk = kt; p.kFrom = kt; p.tr = 1;
    p.cfgA = p.cfgB = cfgOf(kt, ct);
    p.sep = ct > 0 ? 1 : 0; p.seam = (kt & 1) ? 1 : 0;
    dt = 0;
  }
  if (kt !== p.kt || ct !== p.ct) {
    p.cfgA = p.tr >= 0.5 ? p.cfgB : p.cfgA;
    p.kFrom = p.kk;
    p.kt = kt; p.ct = ct;
    p.cfgB = cfgOf(kt, ct);
    p.tr = 0;
  }
  if (p.tr < 1) p.tr = min(1, p.tr + dt / 1.2);
  const e = p.tr * p.tr * (3 - 2 * p.tr);
  p.e = e;
  p.kk = p.kFrom + (p.kt - p.kFrom) * e;
  p.sep += ((p.ct > 0 ? 1 : 0) - p.sep) * (dt / (0.55 + dt));
  p.seam += (((p.kt & 1) ? 1 : 0) - p.seam) * (dt / (0.35 + dt));

  // the clocks, in turns
  for (let n = 0; n < ND; n++) {
    const ph = p.ph[n], r = RATE[n];
    for (let j = 0; j < 3; j++) {
      const v = ph[j] + r[j] * dt;
      ph[j] = v >= 1 ? v - 1 : v;
    }
    p.dof[n] = 0.62 * sinC(ph[0]) + 0.55 * sinC(ph[1]) + 0.45 * sinC(ph[2]);
  }
  const w = (v, rate) => { v += rate * dt; return v >= 1 ? v - 1 : v < 0 ? v + 1 : v; };
  p.sp = w(p.sp, (0.04 + 0.1 * p.tumble) / TAU);
  p.r2 = w(p.r2, 0.11 / TAU); p.r3 = w(p.r3, -0.07 / TAU); p.r4 = w(p.r4, 0.13 / TAU);
  p.y2 = w(p.y2, 0.09 / TAU); p.y3 = w(p.y3, -0.05 / TAU);
  p.w1 = w(p.w1, 0.08 / TAU); p.w2 = w(p.w2, -0.12 / TAU);
  p.d1 = w(p.d1, 0.07 / TAU); p.d2 = w(p.d2, 0.1 / TAU);
  p.hu = w(p.hu, 0.004); p.hv = w(p.hv, 0.0098);
  p.br = w(p.br, 1 / 29); p.br2 = w(p.br2, 0.37 / 29);
}

// ---- drawing ----

// the ring's rows in camera space: centre line C(u) and strip vector E(u), hw already in it
function buildRows(p, R, hw) {
  const D = p.dof, kk = p.kk, T = p.tumble;
  // spin about the ring axis, tip the axis up toward the viewer, roll about the view axis
  const ax = 0.6 + (0.2 + 1.9 * T) * D[D_TIP];
  const az = 1.42 + (0.28 + 1.6 * T) * D[D_ROLL];
  const cx = cos(ax), sx = sin(ax), cz = cos(az), sz = sin(az), cy = cosC(p.sp), sy = sinC(p.sp);
  const m00 = cz * cy - sz * sx * sy, m01 = -sz * cx, m02 = cz * sy + sz * sx * cy;
  const m10 = sz * cy + cz * sx * sy, m11 = cz * cx, m12 = sz * sy - cz * sx * cy;
  const m20 = -cx * sy, m21 = sx, m22 = cx * cy;
  const a2 = 0.07 * D[D_A2], a3 = 0.05 * D[D_A3], a4 = 0.035 * D[D_A4];
  const b2 = 0.08 * D[D_B2], b3 = 0.055 * D[D_B3];
  const c1 = 0.4 * D[D_C1], c2 = 0.28 * D[D_C2];
  const d1 = 0.1 * D[D_D1], d2 = 0.07 * D[D_D2];
  const cr2 = cosC(p.r2), sr2 = sinC(p.r2), cr3 = cosC(p.r3), sr3 = sinC(p.r3), cr4 = cosC(p.r4), sr4 = sinC(p.r4);
  const cy2 = cosC(p.y2), sy2 = sinC(p.y2), cy3 = cosC(p.y3), sy3 = sinC(p.y3);
  const cw1 = cosC(p.w1), sw1 = sinC(p.w1), cw2 = cosC(p.w2), sw2 = sinC(p.w2);
  const cd1 = cosC(p.d1), sd1 = sinC(p.d1), cd2 = cosC(p.d2), sd2 = sinC(p.d2);
  const rC = p.rC, rE = p.rE;
  for (let i = 0; i < NR; i++) {
    const j = i % NS, j2 = (2 * i) % NS, j3 = (3 * i) % NS, j4 = (4 * i) % NS;
    const cu = CT[j], su = ST[j];
    const r = R * (1 + a2 * (CT[j2] * cr2 - ST[j2] * sr2) + a3 * (CT[j3] * cr3 - ST[j3] * sr3) + a4 * (CT[j4] * cr4 - ST[j4] * sr4));
    const yc = R * (b2 * (CT[j2] * cy2 - ST[j2] * sy2) + b3 * (CT[j3] * cy3 - ST[j3] * sy3));
    const thT = kk * i / (2 * NS) + (c1 * (ST[j] * cw1 + CT[j] * sw1) + c2 * (ST[j2] * cw2 + CT[j2] * sw2)) / TAU;
    const h = hw * (1 + d1 * (CT[j] * cd1 - ST[j] * sd1) + d2 * (CT[j2] * cd2 - ST[j2] * sd2));
    const ct = cosC(thT), st = sinC(thT);
    const Cx = r * cu, Cy = yc, Cz = r * su;
    const Ex = h * ct * cu, Ey = h * st, Ez = h * ct * su;
    const k3 = i * 3;
    rC[k3] = m00 * Cx + m01 * Cy + m02 * Cz;
    rC[k3 + 1] = m10 * Cx + m11 * Cy + m12 * Cz;
    rC[k3 + 2] = m20 * Cx + m21 * Cy + m22 * Cz;
    rE[k3] = m00 * Ex + m01 * Ey + m02 * Ez;
    rE[k3 + 1] = m10 * Ex + m11 * Ey + m12 * Ez;
    rE[k3 + 2] = m20 * Ex + m21 * Ey + m22 * Ez;
  }
  const dC = p.rdC, dE = p.rdE;
  for (let i = 0; i < NR; i++) {
    const a = (i > 0 ? i - 1 : 0) * 3, b = (i < NR - 1 ? i + 1 : NR - 1) * 3, k3 = i * 3;
    for (let q = 0; q < 3; q++) { dC[k3 + q] = rC[b + q] - rC[a + q]; dE[k3 + q] = rE[b + q] - rE[a + q]; }
  }
}

// the frame's light and face colours
let KX = 0, KY = 0, KZ = 0, HX = 0, HY = 0, HZ = 0, EXPO = 1, FA = CORAL, FB = TEAL;
const FL = 1 / sqrt(0.7 * 0.7 + 0.3 * 0.3 + 0.45 * 0.45);
const FX = 0.7 * FL, FY = -0.3 * FL, FZ = 0.45 * FL;

// one row of corners of one piece: position on the panel, then colour from the normal
function cornerRow(p, out, i, vc, w, m, flip, dz, ox, oy, off) {
  const k3 = i * 3;
  const rC = p.rC, rE = p.rE, dC = p.rdC, dE = p.rdE;
  const ex = rE[k3], ey = rE[k3 + 1], ez = rE[k3 + 2];
  for (let s = 0; s <= m; s++) {
    const v = vc - w + 2 * w * s / m;
    let px = rC[k3] + v * ex, py = rC[k3 + 1] + v * ey, pz = rC[k3 + 2] + v * ez;
    const ux = dC[k3] + v * dE[k3], uy = dC[k3 + 1] + v * dE[k3 + 1], uz = dC[k3 + 2] + v * dE[k3 + 2];
    let nx = uy * ez - uz * ey, ny = uz * ex - ux * ez, nz = ux * ey - uy * ex;
    const l = rsq(nx * nx + ny * ny + nz * nz + 1e-9);
    nx *= l; ny *= l; nz *= l;
    if (off !== 0) { px += nx * off; py += ny * off; pz += nz * off; }
    const sc = dz / (dz - pz);
    const o = s * 6;
    out[o] = (32 + ox + px * sc) * SS;
    out[o + 1] = (64 + oy - py * sc) * SS;
    out[o + 2] = pz;
    // two-sided: light the side that faces the viewer
    const f = nz >= 0 ? 1 : -1;
    nx *= f; ny *= f; nz *= f;
    const dk = max(0, nx * KX + ny * KY + nz * KZ);
    const df = max(0, nx * FX + ny * FY + nz * FZ);
    const nh = nx * HX + ny * HY + nz * HZ;
    let sp = 0;
    if (nh > 0) { const a = nh * nh, b = a * a, c = b * b; sp = c * c * c * b; }   // nh to the 28th: 16 + 8 + 4
    const depth = 0.8 + 0.28 * cl((pz + 30) / 60, 0, 1);
    const fr = 1 - nz;
    const lum = ((0.14 + 0.62 * dk + 0.26 * df) * depth + fr * fr * fr * 0.22) * EXPO;
    const base = (f > 0) !== flip ? FA : FB;
    out[o + 3] = cl(255 * (base[0] * lum + 0.3 * sp + 0.012), 0, 255);
    out[o + 4] = cl(255 * (base[1] * lum + 0.28 * sp + 0.012), 0, 255);
    out[o + 5] = cl(255 * (base[2] * lum + 0.25 * sp + 0.05), 0, 255);
  }
}

// one triangle into the depth buffer: corner colours across it, or one flat seam colour.
// Everything is worked from the first corner, so a thin sliver loses no digits.
function fillTri(p, A, ao, B, bo, C, co, seam) {
  const x0 = A[ao], y0 = A[ao + 1], z0 = A[ao + 2];
  const dx1 = B[bo] - x0, dy1 = B[bo + 1] - y0, dx2 = C[co] - x0, dy2 = C[co + 1] - y0;
  const area = dx1 * dy2 - dy1 * dx2;
  if (area > -1e-3 && area < 1e-3) return;
  const inv = 1 / area;
  const w1x = dy2 * inv, w1y = -dx2 * inv, w2x = -dy1 * inv, w2y = dx1 * inv;   // weights of the second and third corner
  const w0x = -w1x - w2x, w0y = -w1y - w2y;
  const dz1 = B[bo + 2] - z0, dz2 = C[co + 2] - z0;
  const zx = dz1 * w1x + dz2 * w2x, zy = dz1 * w1y + dz2 * w2y;
  let r0, g0, b0, rx = 0, ry = 0, gx = 0, gy = 0, bx = 0, by = 0;
  if (seam > 0) {
    const t = seam, u = 1 - seam;
    r0 = ((A[ao + 3] + B[bo + 3] + C[co + 3]) / 3) * u + SEAMC[0] * t;
    g0 = ((A[ao + 4] + B[bo + 4] + C[co + 4]) / 3) * u + SEAMC[1] * t;
    b0 = ((A[ao + 5] + B[bo + 5] + C[co + 5]) / 3) * u + SEAMC[2] * t;
  } else {
    r0 = A[ao + 3]; g0 = A[ao + 4]; b0 = A[ao + 5];
    const dr1 = B[bo + 3] - r0, dr2 = C[co + 3] - r0, dg1 = B[bo + 4] - g0, dg2 = C[co + 4] - g0, db1 = B[bo + 5] - b0, db2 = C[co + 5] - b0;
    rx = dr1 * w1x + dr2 * w2x; ry = dr1 * w1y + dr2 * w2y;
    gx = dg1 * w1x + dg2 * w2x; gy = dg1 * w1y + dg2 * w2y;
    bx = db1 * w1x + db2 * w2x; by = db1 * w1y + db2 * w2y;
  }
  const xa = max(0, floor(min(x0, x0 + dx1, x0 + dx2))), xb = min(SW - 1, floor(max(x0, x0 + dx1, x0 + dx2)));
  const ya = max(0, floor(min(y0, y0 + dy1, y0 + dy2))), yb = min(SH - 1, floor(max(y0, y0 + dy1, y0 + dy2)));
  const zb = p.zb, sr = p.sr, sg = p.sg, sb = p.sb;
  const qx = xa + 0.5 - x0;
  // each corner weight is linear along a row, so the inside of the triangle is one run of samples
  const E = 3e-4, nx = xb - xa;
  const i0 = w0x > 1e-9 || w0x < -1e-9 ? 1 / w0x : 0;
  const i1 = w1x > 1e-9 || w1x < -1e-9 ? 1 / w1x : 0;
  const i2 = w2x > 1e-9 || w2x < -1e-9 ? 1 / w2x : 0;
  for (let y = ya; y <= yb; y++) {
    const qy = y + 0.5 - y0;
    let a1 = w1x * qx + w1y * qy, a2 = w2x * qx + w2y * qy, a0 = 1 - a1 - a2;
    let lo = 0, hi = nx, v;
    if (w0x > 1e-9) { v = (-E - a0) * i0; if (v > lo) lo = v; } else if (w0x < -1e-9) { v = (-E - a0) * i0; if (v < hi) hi = v; } else if (a0 < -E) continue;
    if (w1x > 1e-9) { v = (-E - a1) * i1; if (v > lo) lo = v; } else if (w1x < -1e-9) { v = (-E - a1) * i1; if (v < hi) hi = v; } else if (a1 < -E) continue;
    if (w2x > 1e-9) { v = (-E - a2) * i2; if (v > lo) lo = v; } else if (w2x < -1e-9) { v = (-E - a2) * i2; if (v < hi) hi = v; } else if (a2 < -E) continue;
    if (lo > hi) continue;
    const k0 = ceil(lo), k1 = floor(hi);
    if (k0 > k1) continue;
    a0 += w0x * k0; a1 += w1x * k0; a2 += w2x * k0;
    let z = z0 + zx * (qx + k0) + zy * qy, r = r0 + rx * (qx + k0) + ry * qy, g = g0 + gx * (qx + k0) + gy * qy, b = b0 + bx * (qx + k0) + by * qy;
    let idx = y * SW + xa + k0;
    for (let x = k0; x <= k1; x++, idx++) {
      if (a0 >= -1e-4 && a1 >= -1e-4 && a2 >= -1e-4 && z > zb[idx]) {
        zb[idx] = z; sr[idx] = r; sg[idx] = g; sb[idx] = b;
      }
      a0 += w0x; a1 += w1x; a2 += w2x; z += zx; r += rx; g += gx; b += bx;
    }
  }
}

function drawPiece(p, pc, ws, odd, R, hw, dz, ox, oy) {
  const w = pc[1] * ws;
  if (w < 0.03) return;
  const sgn = pc[0] > 0 ? 1 : pc[0] < 0 ? -1 : 0;
  const vc = pc[0] + sgn * p.sep * 0.14 * R / hw;
  const off = sgn * p.sep * 0.07 * R;
  const m = cl(ceil(2 * hw * w / 6), 1, 6);
  const rows = NS * pc[2] + 1;
  const seamMix = odd ? cl(p.seam, 0, 1) : 0;
  let A = p.va, B = p.vb;
  cornerRow(p, A, 0, vc, w, m, false, dz, ox, oy, off);
  for (let i = 0; i < rows - 1; i++) {
    cornerRow(p, B, i + 1, vc, w, m, odd && i + 1 > NS, dz, ox, oy, off);
    const seam = seamMix > 0.02 && (i === 0 || i === NS) ? seamMix : 0;
    for (let s = 0; s < m; s++) {
      const a = s * 6, c = a + 6;
      fillTri(p, A, a, B, a, A, c, seam);
      fillTri(p, B, a, B, c, A, c, seam);
    }
    const t = A; A = B; B = t;
  }
}

export function draw(display, params, time) {
  const p = params;
  if (!p.init) return;
  const D = p.dof, T = p.tumble;
  const breath = 1 + 0.03 * sinC(p.br) + 0.012 * sinC(p.br2);
  const R = (27.5 / (1 + 0.9 * p.width)) * breath * (1 - 0.08 * T) * (1 + 0.06 * D[D_SC]);
  const hw = p.width * R * (1 + 0.12 * D[D_WD]);
  const dz = 4.6 * R;
  const ox = 5.5 * D[D_TX], oy = 14 * D[D_TY];
  // key light, a little unsteady, and the half vector for a viewer straight on
  let kx = -0.45 + 0.22 * D[D_LA], ky = 0.6 + 0.18 * D[D_LB], kz = 0.66;
  let l = rsq(kx * kx + ky * ky + kz * kz);
  KX = kx * l; KY = ky * l; KZ = kz * l;
  kx = KX; ky = KY; kz = KZ + 1;
  l = rsq(kx * kx + ky * ky + kz * kz);
  HX = kx * l; HY = ky * l; HZ = kz * l;
  const ta = cl(0.55 * D[D_HA], -1, 1), tb = cl(0.55 * D[D_HB], -1, 1);
  FA = ta > 0 ? mix3(CORAL, GOLD, ta) : mix3(CORAL, ROSE, -ta);
  FB = tb > 0 ? mix3(TEAL, AQUA, tb) : mix3(TEAL, AZURE, -tb);
  // both face colours turn slowly about the grey axis, never more than 45 degrees
  {
    const th = 0.09 * sinC(p.hu) + 0.036 * sinC(p.hv);
    const c = cosC(th), s = sinC(th), a = (1 - c) / 3, b = 0.57735 * s;
    const turn = (q) => [cl(q[0] * (c + a) + q[1] * (a - b) + q[2] * (a + b), 0, 1),
      cl(q[0] * (a + b) + q[1] * (c + a) + q[2] * (a - b), 0, 1), cl(q[0] * (a - b) + q[1] * (a + b) + q[2] * (c + a), 0, 1)];
    FA = turn(FA); FB = turn(FB);
  }
  EXPO = 1 + 0.08 * D[D_EX];

  buildRows(p, R, hw);
  p.zb.fill(-1e9);
  const e = p.e;
  if (p.tr >= 1 || p.cfgA.key === p.cfgB.key) {
    for (const pc of p.cfgB.pieces) drawPiece(p, pc, 1, p.cfgB.odd, R, hw, dz, ox, oy);
  } else {
    // the old pieces thin away, then the new ones grow in
    const wa = cl((0.62 - e) / 0.62, 0, 1), wb = cl((e - 0.38) / 0.62, 0, 1);
    for (const pc of p.cfgA.pieces) drawPiece(p, pc, wa, p.cfgA.odd, R, hw, dz, ox, oy);
    for (const pc of p.cfgB.pieces) drawPiece(p, pc, wb, p.cfgB.odd, R, hw, dz, ox, oy);
  }

  // four samples an LED, ground where no sample was written
  const zb = p.zb, sr = p.sr, sg = p.sg, sb = p.sb;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const bi = (y * W + x) * 3;
      let r = 0, gg = 0, b = 0, n = 0;
      const i0 = (y * SS) * SW + x * SS;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = i0 + dy * SW + dx;
          if (zb[i] > -1e8) { r += sr[i]; gg += sg[i]; b += sb[i]; n++; }
        }
      }
      const miss = SS * SS - n;
      const R8 = (r + miss * p.bg[bi]) * 0.25, G8 = (gg + miss * p.bg[bi + 1]) * 0.25, B8 = (b + miss * p.bg[bi + 2]) * 0.25;
      display.setPixel(x, y, R8 > 255 ? 255 : (R8 + 0.5) | 0, G8 > 255 ? 255 : (G8 + 0.5) | 0, B8 > 255 ? 255 : (B8 + 0.5) | 0);
    }
  }
}
