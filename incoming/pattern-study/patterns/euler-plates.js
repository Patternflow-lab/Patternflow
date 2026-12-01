// ===== Patternflow pattern =====
// Title:   Euler Plates
// Family:  eulerpole
// Idea:    A globe cut into rigid plates is shown front and back, each plate turning about its own wandering Euler pole, and every boundary glows by what the relative velocity of its two plates makes it, a hot trench where they close, a cyan ridge where they part and a green-amber shear where they slide.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Euler's rotation theorem applied to rigid lithospheric plates on a sphere (Leonhard Euler, 1776; plate motions as rotations about Euler poles by Dan McKenzie and Robert Parker, 1967, W. Jason Morgan, 1968, and Xavier Le Pichon, 1968)
// Round:   309
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..4, Plates=-5..1, Wander=0..0.12
//
// Knob 1: Hue. Turns every colour of the globe round the wheel together. At 0 the plates are sea-glass teal, ochre, slate, clay, lilac and moss, trenches hot red-orange, ridges cyan-white and shears green and amber.
// Knob 2: Speed. 0.2 to 4, opening at 2. How fast the plates move and the globe turns, a quarter of the usual pace at 0.2 and 1.8 times it at 4. Slow, a boundary keeps its kind for about 25 seconds and a plate is consumed every few minutes; fast, for about 8 seconds, and a plate goes every 20.
// Knob 3: Plates. -5 to 1, opening at 0. The number of plates, 10 plus the knob, so 5 to 11. Up opens a rift that grows a new plate, down squeezes the smallest one out.
// Knob 4: Wander. 0 to 0.12, opening at 0.06. How fast the Euler poles and the rates drift, so how often a boundary changes kind. At 0 it keeps its kind for about 20 seconds, at 0.12 the poles swing about and it changes every 4.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, acos, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const f64 = (n) => new Float64Array(n);
const f32 = (n) => new Float32Array(n);

const NM = 14;           // plate slots: 11 alive and a few being born or consumed
const NF = 640;          // sample points that count areas and boundaries
const R = 31;            // radius of each disk in LEDs
const CX = 32, CYS = [32, 96];
const OM0 = 0.045;        // usual rate of a plate in rad/s
const VREF = 0.028;       // relative rate of a boundary at half strength
const NDASH = 26;        // dashes round a shear
const NRD = 9;           // dashes round a small circle
const NRING = 15;        // small circles about a pole
const D0 = 0.5;          // seeds nearer than this push apart

// plate tints: hue, saturation, value
const PAL = [
  [0.480, 0.38, 0.64], [0.130, 0.36, 0.80], [0.600, 0.28, 0.60], [0.020, 0.36, 0.74],   // sea-glass teal, ochre, slate, clay
  [0.760, 0.30, 0.72], [0.270, 0.38, 0.58], [0.920, 0.30, 0.70], [0.560, 0.38, 0.68],   // lilac, moss, dusty rose, steel blue
];

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const f = (n) => v * (1 - s * max(0, min((n + h) % 6, 4 - ((n + h) % 6), 1)));
  cr = f(5); cg = f(3); cb = f(1);
}
const scr = (a, b) => 1 - (1 - cl(a, 0, 1)) * (1 - cl(b, 0, 1));
// the panel shows blue and red dimmer than green and yellow
const lumGain = () => 1.2 - 0.45 * (0.3 * cr + 0.59 * cg + 0.11 * cb);
let X = 0, Y = 0, Z = 0;
function cross(ax, ay, az, bx, by, bz) { X = ay * bz - az * by; Y = az * bx - ax * bz; Z = ax * by - ay * bx; }

// the front disk on top, the far side below: a pixel is the unit vector (u, v, z) on the front and (-u, v, -z) on the back
let NV = 0;
const VI = new Int32Array(NPX), VX = f32(NPX), VY = f32(NPX), VZ = f32(NPX), VCU = f32(NPX), VCV = f32(NPX), VL = f32(NPX);
const VSX = new Int8Array(NPX), HALO = f32(NPX);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const disk = y < 64 ? 0 : 1, dx = x + 0.5 - CX, dy = CYS[disk] - (y + 0.5), dist = sqrt(dx * dx + dy * dy), i = y * W + x;
    HALO[i] = dist < R + 6 ? 0.34 * exp(-max(0, dist - (R - 0.5)) / 1.2) * sstep(R - 6, R - 0.5, dist) : 0;
    const rim = 1 - sstep(R - 2, R + 0.7, dist);
    if (rim <= 0.004) continue;
    let u = dx / R, v = dy / R, rho = sqrt(u * u + v * v);
    if (rho > 0.985) { u *= 0.985 / rho; v *= 0.985 / rho; rho = 0.985; }
    const z = sqrt(1 - rho * rho), sg = disk === 0 ? 1 : -1;
    VI[NV] = i; VX[NV] = sg * u; VY[NV] = v; VZ[NV] = sg * z; VSX[NV] = sg;
    VCU[NV] = (sg * u) / z; VCV[NV] = (sg * v) / z;
    VL[NV] = rim * (0.16 + 0.84 * sqrt(z));       // limb darkening
    NV++;
  }
const FP = f64(NF * 3);
for (let s = 0; s < NF; s++) {
  const zz = 1 - (2 * (s + 0.5)) / NF, rr = sqrt(1 - zz * zz), ph = s * 2.399963229728653;
  FP[s * 3] = rr * cos(ph); FP[s * 3 + 1] = rr * sin(ph); FP[s * 3 + 2] = zz;
}

export function setup(params) {
  const v3 = () => f64(NM * 3), mm = (n) => f64(NM * NM * n);
  params.st = {
    init: false, rs: (Math.random() * 4294967296) >>> 0, tm: 1, k: [0, 2, 0, 0.06], k1: 0,
    al: new Int8Array(NM),                                   // 0 free, 1 alive, 2 consumed
    S: v3(), P: v3(), E1: v3(), Wv: v3(), E2: v3(),           // seed, pole, frame about it, angular velocity
    om: f64(NM), zr: f64(NM), ph: f64(NM),                    // rate, its drift, dash phase
    b: f64(NM), bw: f64(NM), gap: f64(NM), dd: f64(NM), BE: f64(NM),   // bias that grows or shrinks a cell
    age: f64(NM), since: f64(NM), area: f64(NM), tint: new Int8Array(NM),
    PN: mm(3), MN: mm(1), SL: mm(1), OP: mm(1), Q: mm(6),    // seed to seed: direction, distance, slip, opening, frame
    cnt: new Int32Array(NM), bn: new Int32Array(NM), bacc: f64(NM),
    Wc: [0, 0.06, 0], cool: 3, cx: 0, cy: 0, cz: 0, ca: -1, cb: -1, hx: 0, hy: 0, hz: 0,
    C: f64(NM * 6), spd: f64(NM), ids: new Int32Array(NM), na: 0, V: v3(),
    FR: f32(NPX), FG: f32(NPX), FB: f32(NPX),
  };
}

function unit(st, out, o) {
  const x = gs(st), y = gs(st), z = gs(st), m = sqrt(x * x + y * y + z * z) + 1e-9;
  out[o] = x / m; out[o + 1] = y / m; out[o + 2] = z / m;
}
// keep a frame vector perpendicular to the pole of plate i
function frameOf(st, i) {
  const P = st.P, E = st.E1, o = i * 3;
  let ex = E[o], ey = E[o + 1], ez = E[o + 2];
  const d = ex * P[o] + ey * P[o + 1] + ez * P[o + 2];
  ex -= d * P[o]; ey -= d * P[o + 1]; ez -= d * P[o + 2];
  const m = sqrt(ex * ex + ey * ey + ez * ez) + 1e-9;
  E[o] = ex / m; E[o + 1] = ey / m; E[o + 2] = ez / m;
}
function listIds(st) {
  let na = 0;
  for (let i = 0; i < NM; i++) if (st.al[i]) st.ids[na++] = i;
  st.na = na;
}
// the tint least used, apart from those beside a new plate
function pickTint(st, avoidA, avoidB) {
  const use = new Int32Array(PAL.length);
  for (let i = 0; i < NM; i++) if (st.al[i]) use[st.tint[i]]++;
  let best = 0, bs = 1e9;
  for (let t = 0; t < PAL.length; t++) {
    const s = use[t] * 10 + (t === avoidA || t === avoidB ? 25 : 0) + rnd(st);
    if (s < bs) { bs = s; best = t; }
  }
  return best;
}
function newPlate(st, slot) {
  st.al[slot] = 1; st.b[slot] = 0; st.bw[slot] = 0; st.gap[slot] = 0; st.dd[slot] = 0; st.since[slot] = 0; st.area[slot] = 0.1;
  for (let j = 0; j < NM; j++) st.SL[j * NM + slot] = st.SL[slot * NM + j] = st.OP[j * NM + slot] = st.OP[slot * NM + j] = 0;
  st.zr[slot] = gs(st) * 0.6; st.om[slot] = OM0 * exp(0.5 * st.zr[slot]); st.ph[slot] = rnd(st) * TAU;
  unit(st, st.E1, slot * 3);
  frameOf(st, slot);
}

function init(st) {
  st.init = true;
  const T = Math.round(10 + st.k[2]), S = st.S;
  // each seed at the point farthest from those placed
  for (let i = 0; i < T; i++) {
    let bx = 0, by = 0, bz = 1, bd = -1;
    for (let c = 0; c < 48; c++) {
      unit(st, S, i * 3);
      const x = S[i * 3], y = S[i * 3 + 1], z = S[i * 3 + 2];
      let dmin = 3;
      for (let j = 0; j < i; j++) dmin = min(dmin, acos(cl(x * S[j * 3] + y * S[j * 3 + 1] + z * S[j * 3 + 2], -1, 1)));
      if (i === 0 || dmin > bd) { bd = dmin; bx = x; by = y; bz = z; }
    }
    S[i * 3] = bx; S[i * 3 + 1] = by; S[i * 3 + 2] = bz;
    unit(st, st.P, i * 3);
    newPlate(st, i);
    st.age[i] = 20 + rnd(st) * 380; st.since[i] = 30;
  }
  for (let i = 0; i < T; i++) st.al[i] = 0;
  for (let i = 0; i < T; i++) { st.tint[i] = pickTint(st, -1, -1); st.al[i] = 1; }
  // the first picture has been running a while
  st.tm = 0.2 + 0.4 * st.k[1];
  for (let f = 0; f < 720; f++) step(st, st.tm / 30);
}

function step(st, dw) {
  const { al, S, P, om, zr, ph, age, since, k, V, Wv, Wc } = st;
  const x = cl(k[3] / 0.12, 0, 1), sigP = 0.01 * exp(3.5 * x), tauR = 70 * exp(-1.8 * x), sq = sqrt(dw);
  const ra = exp(-dw / tauR), rs = sqrt(1 - ra * ra), ca = exp(-dw / 80), cs = sqrt(1 - ca * ca);
  // the globe turns about an axis that wanders
  Wc[0] = Wc[0] * ca + cs * 0.016 * gs(st); Wc[1] = Wc[1] * ca + 0.06 * (1 - ca) + cs * 0.016 * gs(st); Wc[2] = Wc[2] * ca + cs * 0.016 * gs(st);
  for (let i = 0; i < NM; i++) {
    if (!al[i]) continue;
    const o = i * 3;
    // the pole diffuses over the sphere, the rate drifts about its usual value
    let px = P[o], py = P[o + 1], pz = P[o + 2];
    const gx = gs(st), gy = gs(st), gz = gs(st), gd = gx * px + gy * py + gz * pz;
    px += sigP * sq * (gx - gd * px); py += sigP * sq * (gy - gd * py); pz += sigP * sq * (gz - gd * pz);
    cross(Wc[0], Wc[1], Wc[2], px, py, pz);
    px += X * dw; py += Y * dw; pz += Z * dw;
    const pm = sqrt(px * px + py * py + pz * pz);
    P[o] = px / pm; P[o + 1] = py / pm; P[o + 2] = pz / pm;
    frameOf(st, i);
    zr[i] = cl(zr[i] * ra + rs * gs(st), -2.2, 2.2);
    om[i] = OM0 * exp(0.5 * zr[i]);
    ph[i] += om[i] * dw; age[i] += dw; since[i] += dw;
    Wv[o] = om[i] * P[o]; Wv[o + 1] = om[i] * P[o + 1]; Wv[o + 2] = om[i] * P[o + 2];
  }
  // seeds follow their plate's rotation and push apart when two come near
  V.fill(0);
  for (let i = 0; i < NM; i++) {
    if (!al[i]) continue;
    const o = i * 3;
    cross(Wv[o] + Wc[0], Wv[o + 1] + Wc[1], Wv[o + 2] + Wc[2], S[o], S[o + 1], S[o + 2]);
    V[o] += X; V[o + 1] += Y; V[o + 2] += Z;
    for (let j = i + 1; j < NM; j++) {
      if (!al[j]) continue;
      const q = j * 3, c = S[o] * S[q] + S[o + 1] * S[q + 1] + S[o + 2] * S[q + 2];
      if (c < cos(D0)) continue;
      const sn = sqrt(max(1 - c * c, 1e-6)), f = (D0 - acos(cl(c, -1, 1))) / D0, kk = (0.9 * f * f) / sn;
      for (let e = 0; e < 3; e++) { V[o + e] += kk * (S[o + e] - c * S[q + e]); V[q + e] += kk * (S[q + e] - c * S[o + e]); }
    }
  }
  for (let i = 0; i < NM; i++) {
    if (!al[i]) continue;
    const o = i * 3, sx = S[o] + V[o] * dw, sy = S[o + 1] + V[o + 1] * dw, sz = S[o + 2] + V[o + 2] * dw, m = sqrt(sx * sx + sy * sy + sz * sz);
    S[o] = sx / m; S[o + 1] = sy / m; S[o + 2] = sz / m;
  }
  pairTable(st, dw);
  survey(st, dw);
}

// direction and distance from seed to seed, and the slip and opening of each pair
function pairTable(st, dw) {
  const { S, PN, MN, SL, OP, Wv, ids } = st;
  listIds(st);
  const na = st.na;
  for (let q = 0; q < na; q++) {
    const i = ids[q];
    for (let r = 0; r < na; r++) {
      const j = ids[r];
      if (i === j) continue;
      const dx = S[j * 3] - S[i * 3], dy = S[j * 3 + 1] - S[i * 3 + 1], dz = S[j * 3 + 2] - S[i * 3 + 2];
      const m = sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, p = i * NM + j;
      PN[p * 3] = dx / m; PN[p * 3 + 1] = dy / m; PN[p * 3 + 2] = dz / m; MN[p] = m;
      if (i > j) continue;
      // j against i at the middle of the two seeds
      let mx = S[i * 3] + S[j * 3], my = S[i * 3 + 1] + S[j * 3 + 1], mz = S[i * 3 + 2] + S[j * 3 + 2];
      const mn = sqrt(mx * mx + my * my + mz * mz) + 1e-9;
      mx /= mn; my /= mn; mz /= mn;
      cross(Wv[j * 3] - Wv[i * 3], Wv[j * 3 + 1] - Wv[i * 3 + 1], Wv[j * 3 + 2] - Wv[i * 3 + 2], mx, my, mz);
      const vx = X, vy = Y, vz = Z;
      OP[p] += (vx * PN[p * 3] + vy * PN[p * 3 + 1] + vz * PN[p * 3 + 2]) * dw;
      cross(mx, my, mz, PN[p * 3], PN[p * 3 + 1], PN[p * 3 + 2]);
      SL[p] += (vx * X + vy * Y + vz * Z) * dw;
    }
  }
}

// how fast plate c opens from plate a at r (negative when they close); VM2 gets the squared relative speed
const VM2 = f64(1);
function rate(Wv, PN, a, c, rx, ry, rz) {
  const o = (a * NM + c) * 3, i = a * 3, j = c * 3, dx = Wv[j] - Wv[i], dy = Wv[j + 1] - Wv[i + 1], dz = Wv[j + 2] - Wv[i + 2];
  const vx = dy * rz - dz * ry, vy = dz * rx - dx * rz, vz = dx * ry - dy * rx;
  VM2[0] = vx * vx + vy * vy + vz * vz + 1e-12;
  const nx = PN[o], ny = PN[o + 1], nz = PN[o + 2], dn = rx * nx + ry * ny + rz * nz;
  return (vx * (nx - dn * rx) + vy * (ny - dn * ry) + vz * (nz - dn * rz)) / sqrt(max(1 - dn * dn, 1e-4));
}

// count areas and boundaries, grow and shrink the cells, consume and give birth
function survey(st, dw) {
  const { al, S, Wv, PN, MN, cnt, bn, bacc, age, b, bw, gap, dd, BE, area, ids, na } = st;
  cnt.fill(0); bn.fill(0); bacc.fill(0);
  for (let i = 0; i < NM; i++) BE[i] = b[i] - gap[i] * bw[i] - dd[i];
  let cw = 0, hole = 9;
  st.ca = -1;
  for (let s = 0; s < NF; s++) {
    const rx = FP[s * 3], ry = FP[s * 3 + 1], rz = FP[s * 3 + 2];
    let sa = -9, sb = -9, a = -1, c = -1;
    for (let q = 0; q < na; q++) {
      const j = ids[q], sc = rx * S[j * 3] + ry * S[j * 3 + 1] + rz * S[j * 3 + 2] + BE[j];
      if (sc > sa) { sb = sa; c = a; sa = sc; a = j; } else if (sc > sb) { sb = sc; c = j; }
    }
    cnt[a]++;
    if (sa < hole) { hole = sa; st.hx = rx; st.hy = ry; st.hz = rz; }
    if ((sa - sb) / MN[a * NM + c] > 0.07) continue;
    const rn = rate(Wv, PN, a, c, rx, ry, rz);
    bn[a]++; bn[c]++;
    if (rn > 0) {
      bacc[a] += 0.5 * rn; bacc[c] += 0.5 * rn;
      if (al[a] === 1 && al[c] === 1) {
        // a place for a rift, drawn among the opening boundaries by how fast they open
        cw += rn * rn;
        if (rnd(st) * cw < rn * rn) { st.cx = rx; st.cy = ry; st.cz = rz; st.ca = a; st.cb = c; }
      }
    } else bacc[age[a] > age[c] ? a : c] += rn;     // where they close the older, denser one goes under
  }
  let nAct = 0, gone = false;
  for (let q = 0; q < na; q++) if (al[ids[q]] === 1) nAct++;
  const ea = 1 - exp(-dw / 2.5);
  for (let q = 0; q < na; q++) {
    const i = ids[q];
    area[i] += (cnt[i] / NF - area[i]) * ea;
    if (bw[i] > 0) bw[i] = max(0, bw[i] - dw / 12);
    if (al[i] === 2) {
      dd[i] += 0.05 * dw;
      if (cnt[i] === 0 && dd[i] > 0.02) { al[i] = 0; gone = true; }
      continue;
    }
    // a cell grows where its plate makes crust, shrinks where it is consumed, and is held to the usual size
    let db = bn[i] > 0 ? (1.2 * bacc[i]) / bn[i] : 0;
    db -= b[i] / 30 + 0.05 * (area[i] * nAct - 1);
    b[i] = cl(b[i] + db * dw, -0.3, 0.14);
  }
  if (gone) listIds(st);
  // consume a plate squeezed small, or the smallest when the knob asks for fewer; give birth when short
  st.cool -= dw;
  if (st.cool > 0) return;
  const T = Math.round(10 + st.k[2]);
  let victim = -1, small = 1;
  for (let q = 0; q < st.na; q++) {
    const i = ids[q];
    if (al[i] === 1 && st.since[i] >= 12 && area[i] < small) { small = area[i]; victim = i; }
  }
  if (nAct > T && victim < 0) for (let q = 0; q < st.na; q++) { const i = ids[q]; if (al[i] === 1 && area[i] < small) { small = area[i]; victim = i; } }
  if (victim >= 0 && (small < 0.02 || nAct > T)) { al[victim] = 2; st.cool = 2.5; if (nAct - 1 < T) birth(st); return; }
  if (nAct < T) birth(st);
}

// a new plate opens at a ridge, or in the biggest hole
function birth(st) {
  const { al, S, P, om, BE } = st;
  let slot = -1;
  for (let i = 0; i < NM; i++) if (!al[i]) { slot = i; break; }
  if (slot < 0) return;
  let rx = st.hx, ry = st.hy, rz = st.hz, a = st.ca, c = st.cb;
  if (a >= 0 && al[a] === 1 && al[c] === 1) { rx = st.cx; ry = st.cy; rz = st.cz; } else { a = -1; c = -1; }
  let top = -9;
  for (let j = 0; j < NM; j++) {
    if (!al[j]) continue;
    const d = rx * S[j * 3] + ry * S[j * 3 + 1] + rz * S[j * 3 + 2];
    if (d > cos(0.4)) { st.cool = 0.4; return; }
    top = max(top, d + BE[j]);
  }
  newPlate(st, slot);
  const o = slot * 3;
  S[o] = rx; S[o + 1] = ry; S[o + 2] = rz;
  st.gap[slot] = max(0.02, 1 - top + 0.006); st.bw[slot] = 1; st.age[slot] = 0; st.area[slot] = 0;
  // it moves about as the two it opens between do
  let w = [gs(st), gs(st), gs(st)];
  if (a >= 0) w = [0.5 * (st.Wv[a * 3] + st.Wv[c * 3]), 0.5 * (st.Wv[a * 3 + 1] + st.Wv[c * 3 + 1]), 0.5 * (st.Wv[a * 3 + 2] + st.Wv[c * 3 + 2])];
  w = w.map((v) => v + 0.02 * gs(st));
  const wm = sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) + 1e-9;
  for (let e = 0; e < 3; e++) P[o + e] = w[e] / wm;
  st.zr[slot] = cl(log(cl(wm, 0.01, 0.07) / OM0) / 0.5, -1.6, 1.6); om[slot] = OM0 * exp(0.5 * st.zr[slot]);
  frameOf(st, slot);
  st.tint[slot] = pickTint(st, a >= 0 ? st.tint[a] : -1, a >= 0 ? st.tint[c] : -1);
  st.cool = 3;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.2, 4), cl(kv[2], -5, 1), cl(kv[3], 0, 0.12)];
  st.k1 = st.k[0];
  if (!st.init) init(st);
  st.tm = 0.2 + 0.4 * st.k[1];
  step(st, cl(dt || 0, 0, 0.1) * st.tm);
}

const BC = f64(18);
const A = f64(5);        // what a pixel takes from the boundaries: r, g, b, darkening, lightening

// the glow of the boundary between plate a (the pixel's own) and b at r
function edge(st, a, b, Fr, rx, ry, rz, cu, cv, sx) {
  const { PN, Wv, age } = st, o = (a * NM + b) * 3, nx = PN[o], ny = PN[o + 1], nz = PN[o + 2];
  const gu = sx * nx - cu * nz, gv = ny - cv * nz;
  const dl = (R * Fr) / min(sqrt(gu * gu + gv * gv) + 0.06, 3);      // LEDs from the boundary
  if (dl > 10) return;
  const rn = rate(Wv, PN, a, b, rx, ry, rz), vm2 = VM2[0], str = 0.1 + (0.9 * vm2) / (vm2 + VREF * VREF);
  const cD = rn > 0 ? min(1, (rn * rn) / vm2) : 0, cC = rn < 0 ? min(1, (rn * rn) / vm2) : 0, cT = max(0, 1 - cD - cC);
  const core = exp(-(dl * dl) / 1.3);
  if (cC > 0.01) {
    // closing: a hot line, a dark trench on the side that goes under, an arc of fire on the other
    const am = cC * str, k1 = am * (0.9 * core + 0.3 * exp(-dl / 2.8)), k2 = am * 0.4 * core * core;
    A[0] += BC[0] * k1 + BC[3] * k2; A[1] += BC[1] * k1 + BC[4] * k2; A[2] += BC[2] * k1 + BC[5] * k2;
    if (age[a] > age[b]) A[3] += am * 0.72 * exp(-((dl - 2.7) * (dl - 2.7)) / 4.8);
    else { const ar = am * 0.34 * exp(-((dl - 5.4) * (dl - 5.4)) / 3.2); A[0] += BC[0] * ar; A[1] += BC[1] * ar; A[2] += BC[2] * ar; }
  }
  if (cD > 0.01) {
    // opening: a cool white line and a glow over both plates
    const am = cD * str, k1 = am * 0.95 * core, k2 = am * 0.42 * exp(-dl / 4.2), lo = a < b ? a : b, hi = a < b ? b : a;
    // new crust carries stripes that spread from the ridge at half the opening rate
    A[4] += am * 0.22 * sin((TAU / 0.5) * (st.OP[lo * NM + hi] - (2 * dl) / R)) * exp(-dl / 9) * sstep(0.5, 3, dl);
    A[0] += BC[6] * k1 + BC[9] * k2; A[1] += BC[7] * k1 + BC[10] * k2; A[2] += BC[8] * k1 + BC[11] * k2;
  }
  if (cT > 0.01) {
    // sliding: green and amber dashes running opposite ways on the two sides
    const am = cT * str, lo = a < b ? a : b, hi = a < b ? b : a, q = (lo * NM + hi) * 6;
    const psi = atan2(rx * st.Q[q + 3] + ry * st.Q[q + 4] + rz * st.Q[q + 5], rx * st.Q[q] + ry * st.Q[q + 1] + rz * st.Q[q + 2]);
    const g = sstep(0.2, 0.8, 0.5 + 0.5 * sin(NDASH * (psi + (a === lo ? -0.5 : 0.5) * st.SL[lo * NM + hi])));
    const f = am * (0.62 * exp(-(dl * dl) / 7.5) + 0.7 * core);
    A[0] += (BC[12] * (1 - g) + BC[15] * g) * f; A[1] += (BC[13] * (1 - g) + BC[16] * g) * f; A[2] += (BC[14] * (1 - g) + BC[17] * g) * f;
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { k1, ids, na, S, P, E1, E2, Wv, PN, MN, Q, BE, C, spd, om, al, tint, FR, FG, FB } = st;

  const setC = (o, h, s, v) => { hsv(h + k1, s, v); const g = lumGain(); BC[o] = cr * g; BC[o + 1] = cg * g; BC[o + 2] = cb * g; };
  setC(0, 0.025, 0.95, 1); setC(3, 0.115, 0.55, 1); setC(6, 0.5, 0.26, 1); setC(9, 0.525, 0.8, 1); setC(12, 0.095, 0.95, 1); setC(15, 0.32, 0.92, 1);

  // the tints and frames of the plates, and a frame for each pair
  for (let q = 0; q < na; q++) {
    const i = ids[q], o = i * 3;
    cross(P[o], P[o + 1], P[o + 2], E1[o], E1[o + 1], E1[o + 2]);
    E2[o] = X; E2[o + 1] = Y; E2[o + 2] = Z;
    const pal = PAL[tint[i]];
    hsv(pal[0] + k1, pal[1], pal[2]);
    const g = lumGain();
    C[i * 6] = cr * g; C[i * 6 + 1] = cg * g; C[i * 6 + 2] = cb * g;
    hsv(pal[0] + k1, pal[1] * 0.45, 1);
    C[i * 6 + 3] = cr; C[i * 6 + 4] = cg; C[i * 6 + 5] = cb;
    spd[i] = om[i] / (om[i] + 0.05);
    for (let r = q + 1; r < na; r++) {
      const j = ids[r], p = (i * NM + j) * 3, nx = PN[p], ny = PN[p + 1], nz = PN[p + 2], e = (i * NM + j) * 6;
      const hx = abs(ny) < 0.9 ? 0 : 1, hy = abs(ny) < 0.9 ? 1 : 0;
      cross(hx, hy, 0, nx, ny, nz);
      const um = sqrt(X * X + Y * Y + Z * Z) + 1e-9, ux = X / um, uy = Y / um, uz = Z / um;
      cross(nx, ny, nz, ux, uy, uz);
      Q[e] = ux; Q[e + 1] = uy; Q[e + 2] = uz; Q[e + 3] = X; Q[e + 4] = Y; Q[e + 5] = Z;
    }
  }

  hsv(0.52 + k1, 0.5, 1);
  for (let i = 0; i < NPX; i++) { const h = HALO[i]; FR[i] = cr * h; FG[i] = cg * h; FB[i] = cb * h; }

  for (let v = 0; v < NV; v++) {
    const rx = VX[v], ry = VY[v], rz = VZ[v];
    let sa = -9, sb = -9, sc3 = -9, a = 0, b = 0, c = 0;
    for (let q = 0; q < na; q++) {
      const j = ids[q], sc = rx * S[j * 3] + ry * S[j * 3 + 1] + rz * S[j * 3 + 2] + BE[j];
      if (sc > sa) { sc3 = sb; c = b; sb = sa; b = a; sa = sc; a = j; }
      else if (sc > sb) { sc3 = sb; c = b; sb = sc; b = j; }
      else if (sc > sc3) { sc3 = sc; c = j; }
    }
    // the plate: its tint, brighter where it moves faster, small circles about its pole with dashes running along them
    const o = a * 3, cth = cl(rx * P[o] + ry * P[o + 1] + rz * P[o + 2], -1, 1), sn = sqrt(1 - cth * cth);
    const shade = 0.64 + 0.5 * sn * spd[a];
    // cos(NRING * angle from the pole), by the Chebyshev recurrence
    let t0 = 1, t1 = cth;
    for (let n = 1; n < NRING; n++) { const t2 = 2 * cth * t1 - t0; t0 = t1; t1 = t2; }
    let rg = 0.5 + 0.5 * t1;
    const r2 = rg * rg; rg = r2 * r2 * r2 * sstep(0.05, 0.35, sn);
    let tex = 0;
    if (rg > 0.004) {
      const phi = atan2(rx * E2[o] + ry * E2[o + 1] + rz * E2[o + 2], rx * E1[o] + ry * E1[o + 1] + rz * E1[o + 2]);
      let dsh = 0.5 + 0.5 * cos(NRD * (phi - st.ph[a]));
      dsh *= dsh;
      tex = rg * (0.3 + 0.7 * dsh) * 0.42;
    }
    const q6 = a * 6;
    let pr = C[q6] * shade + C[q6 + 3] * tex, pg = C[q6 + 1] * shade + C[q6 + 4] * tex, pb = C[q6 + 2] * shade + C[q6 + 5] * tex;
    // the boundaries, faded toward the limb
    A.fill(0);
    const cu = VCU[v], cv = VCV[v], sx = VSX[v], F1 = (sa - sb) / MN[a * NM + b], F2 = (sa - sc3) / MN[a * NM + c];
    if (F1 < 0.22) edge(st, a, b, F1, rx, ry, rz, cu, cv, sx);
    if (F2 < 0.22) edge(st, a, c, F2, rx, ry, rz, cu, cv, sx);
    const zf = sstep(0.08, 0.55, abs(rz)), dk = (1 - min(A[3] * zf, 0.85)) * (1 + A[4] * zf), L = VL[v], i = VI[v];
    FR[i] = scr(scr(pr * dk * L, A[0] * zf * L), FR[i]); FG[i] = scr(scr(pg * dk * L, A[1] * zf * L), FG[i]); FB[i] = scr(scr(pb * dk * L, A[2] * zf * L), FB[i]);
  }

  // a soft glow at each pole that faces the camera
  for (let q = 0; q < na; q++) {
    const i = ids[q];
    if (al[i] !== 1) continue;
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2], disk = pz > 0 ? 0 : 1, vis = sstep(0.05, 0.3, abs(pz));
    if (vis <= 0) continue;
    const x0 = CX + (disk === 0 ? 1 : -1) * R * px, y0 = CYS[disk] - R * py;
    const amp = vis * 0.85 * (0.5 + 0.5 * spd[i]) * min(1, st.since[i] / 2);
    for (let yy = max(0, floor(y0 - 4)); yy <= min(H - 1, floor(y0 + 4)); yy++)
      for (let xx = max(0, floor(x0 - 4)); xx <= min(W - 1, floor(x0 + 4)); xx++) {
        const ex = xx + 0.5 - x0, ey = yy + 0.5 - y0, d = sqrt(ex * ex + ey * ey), n = yy * W + xx;
        const t = (exp(-(d * d) / 1.5) * 0.9 + 0.25 * exp(-((d - 3) * (d - 3)) / 0.7)) * amp;
        FR[n] = scr(FR[n], C[i * 6 + 3] * t); FG[n] = scr(FG[n], C[i * 6 + 4] * t); FB[n] = scr(FB[n], C[i * 6 + 5] * t);
      }
  }

  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) display.setPixel(x, y, (cl(FR[i], 0, 1) * 255 + 0.5) | 0, (cl(FG[i], 0, 1) * 255 + 0.5) | 0, (cl(FB[i], 0, 1) * 255 + 0.5) | 0);
}
