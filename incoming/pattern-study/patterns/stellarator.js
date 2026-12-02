// ===== Patternflow pattern =====
// Title:   Stellarator
// Family:  stellarator
// Idea:    A twisted ring of plasma with five field periods hangs in the middle of the panel and spins slowly, three nested magnetic surfaces lit as glass shells whose cross-section goes bean, triangle, bean as it winds round, with bright field lines coiling round them.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: stellarator confinement (Lyman Spitzer, 1951, from memory); the five-period optimised design of Wendelstein 7-X (Max Planck Institute for Plasma Physics, Greifswald, first plasma 2015, from memory); a boundary written as a Fourier series in two angles, the way equilibrium codes such as VMEC do (from memory); the surfaces, the lighting and the fog are original, pattern round 283
// Round:   283
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Twist=0..3, Bean=-1..1, Radius=-1..1
//
// Knob 1: Hue. Turns the whole palette once round the wheel. At 0 a gold core under a rose middle and a violet skin on a violet haze, at 0.25 a green core under a salmon skin on a brown haze, at 0.5 a blue core under a lime skin on an olive haze, at 0.75 a pink core under a cyan skin on a teal haze.
// Knob 2: Twist. 0 to 3, opening at 2. The rotational transform iota = K - 1, the turns a field line makes round the tube for one turn round the ring: -1 at 0 (wound the other way), 0 at 1 (the strands run straight along the ring), 1 at the opening, 2 at 3. The outer surface carries 8 strands and the middle one 6, so iota moves in steps of 1/8 and a strand always closes on itself; between steps the pitch winds up over about a third of a second.
// Knob 3: Bean. -1 to 1, opening at 0. The shape of the cross-section as it turns round the ring, and how far the axis wanders up and down. At -1 a plain turning ellipse on a nearly flat ring, at 0 the bean and triangle of the opening, at 1 a triangle-heavy section on a ring that rises and falls 3.8 LED five times a turn.
// Knob 4: Radius. -1 to 1, opening at 0.06. The minor radius of the plasma, 6.0 LED at -1, 8.7 at the opening and 11.1 at 1, on a major radius of 20.3, 18.7 and 17.3 LED, each breathing about 12 percent. A fat plasma pulls the three surfaces apart and closes the hole of the ring.
//
// The model. The boundary of a stellarator plasma is a Fourier series in the poloidal angle t and the toroidal angle f: r = a (1 + e2 cos(2t - 5f + p2) + e3 cos(3t - 5f + p3)). The ellipse term
// turns half a turn in each of the five periods and the triangle term a third of a turn, so at one place they line up and the section is a bean, half a period on they stand across each other and it
// is a triangle. The magnetic axis is a small five-fold helix. Two inner surfaces are the same shape at 0.68 and 0.36 of the size and keep 70 and 40 percent of the bean, and a field line on a
// surface is the straight line t - iota f = const in these angles. The strands are drawn from that formula and the shading from the true normal of the surface, so the geometry is exact.
// Added for the eye: iota near 1 and five periods are W7-X, but W7-X has an aspect ratio near 10 and this ring is fat so the twist reads; the three surfaces are stacked as translucent skins
// with a Fresnel rim, not solved as a field; the strands slide along their surfaces; the ellipse and triangle phases drift, so the twist creeps round the ring; the heat colours run gold in the core
// to violet in the skin. The haze behind is not a model: a 7 by 14 lattice of nodes, each on two sines whose periods never line up, blurred, stands for the glow of the plasma edge and keeps the
// corners lit, over a blur of the ring itself.
// How it is drawn. Each surface is a grid of points, 48 round the tube and 160 round the ring (the middle surface uses every second point of its grid and the core every sixth), spun and projected
// with a weak perspective into one depth buffer per surface: about 10 thousand points a frame, 2 ms in Node. Shading is worked out only for the nearest point at each LED. The ring spins about its own axis (0.13 rad/s with a 0.7 rad wobble), the axis leans
// and rolls on three periods that do not divide, the centre floats a few LED, the lamp sways and the fog drifts, so no two moments are alike.

const W = 64, H = 128, NS = 3, NP = 5;
const NTH = 48, NPH = 160;
const { floor, exp, sin, cos, sqrt, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// the three surfaces: scale, how much of the bean they keep, lines on them, line phase speed
const SHELL_S = [1.0, 0.68, 0.36];
const SHELL_G = [1.0, 0.7, 0.4];
const SHELL_L = [8, 6, 0];
const SHELL_V = [0.055, -0.04, 0];
// the fog: a lattice of nodes, each swinging on two sines whose periods never line up
const LNX = 7, LNY = 14, HNX = 4, HNY = 8;
const TONE = new Float32Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = min(255, (255 * (1 - exp(-1.5 * (i + 0.5) / 256))) / (1 - exp(-1.5)));
const HOFF = [-0.36, -0.075, 0.02];

// write one point into a shell's depth buffer, a 2 x 2 block, nearest to the LED centre winning among equals
function splat(zz, ii, X, Y, Z, idx) {
  const xf = floor(X - 0.5), yf = floor(Y - 0.5);
  for (let yy = yf; yy <= yf + 1; yy++) {
    if (yy < 0 || yy >= H) continue;
    const dy = yy + 0.5 - Y;
    for (let xx = xf; xx <= xf + 1; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = xx + 0.5 - X;
      const key = Z - 0.45 * (dx * dx + dy * dy);
      const p = yy * W + xx;
      if (key > zz[p]) { zz[p] = key; ii[p] = idx; }
    }
  }
}

export function setup(params) {
  const ct = new Float32Array(NTH), st = new Float32Array(NTH);
  const c2 = new Float32Array(NTH), s2 = new Float32Array(NTH), c3 = new Float32Array(NTH), s3 = new Float32Array(NTH);
  for (let i = 0; i < NTH; i++) {
    const a = (TAU * i) / NTH;
    ct[i] = cos(a); st[i] = sin(a); c2[i] = cos(2 * a); s2[i] = sin(2 * a); c3[i] = cos(3 * a); s3[i] = sin(3 * a);
  }
  const cp = new Float32Array(NPH), sp = new Float32Array(NPH), cN = new Float32Array(NPH), sN = new Float32Array(NPH);
  for (let j = 0; j < NPH; j++) {
    const a = (TAU * j) / NPH;
    cp[j] = cos(a); sp[j] = sin(a); cN[j] = cos(NP * a); sN[j] = sin(NP * a);
  }
  const lat = (n) => {
    const L = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      L[i * 4] = TAU / (8 + 24 * Math.random()); L[i * 4 + 1] = Math.random() * TAU;
      L[i * 4 + 2] = TAU / (11 + 30 * Math.random()); L[i * 4 + 3] = Math.random() * TAU;
    }
    return L;
  };
  const mk = () => new Float32Array(NPH);
  params.s = {
    t: 0, first: true, k: null, fl: lat(LNX * LNY), hl: lat(HNX * HNY), fv: new Float32Array(LNX * LNY), hv: new Float32Array(HNX * HNY),
    ph: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
    c: [Math.random(), Math.random(), 0],
    nl: [8, 6, 0],
    ct, st, c2, s2, c3, s3, cp, sp, cN, sN,
    A2: mk(), B2: mk(), A3: mk(), B3: mk(), Rax: mk(), Zax: mk(), Rxp: mk(), Zxp: mk(),
    Erx: mk(), Ery: mk(), Erz: mk(), Epx: mk(), Epy: mk(), Epz: mk(),
    zb: [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)],
    ib: [new Int32Array(W * H), new Int32Array(W * H), new Int32Array(W * H)],
    F: new Float32Array(W * H * 3), T: new Float32Array(W * H),
    LW: 16, LH: 32, lo: new Float32Array(16 * 32 * 3), lb: new Float32Array(16 * 32 * 3), hz: new Float32Array(16 * 32 * 3),
    w8: new Float32Array(8 * 16 * 3), w8b: new Float32Array(8 * 16 * 3), tmp: [0, 0, 0], col: new Float32Array(NS * 3), sc: new Float32Array(NS * 3), out: new Float32Array(4),
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.2);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  S.first = false;
  S.t += d;
  // strand pitch follows the knob with a lag so a change winds up, not jumps
  const al2 = 1 - exp(-d / 0.35);
  const iota = cl(S.k[1], 0, 3) - 1;
  for (let k = 0; k < NS; k++) {
    if (!SHELL_L[k]) continue;
    const target = Math.round(iota * (1 + 0.1 * (1 - SHELL_S[k])) * SHELL_L[k]);
    S.nl[k] += (target - S.nl[k]) * al2;
    S.c[k] += SHELL_V[k] * d;
  }
}

// shade the point that won pixel p of shell k: writes r, g, b, alpha into S.out
function shade(S, k, idx, geo, out) {
  const j = (idx / NTH) | 0, i = idx - j * NTH;
  const { e2, e3, a, ax, Lx, Ly, Lz, rimA } = geo;
  const ct = S.ct[i], st = S.st[i];
  const A2 = S.A2[j], B2 = S.B2[j], A3 = S.A3[j], B3 = S.B3[j];
  const cc2 = S.c2[i], ss2 = S.s2[i], cc3 = S.c3[i], ss3 = S.s3[i];
  const q2 = cc2 * A2 + ss2 * B2, q3 = cc3 * A3 + ss3 * B3;
  const rho = 1 + e2 * q2 + e3 * q3;
  const r2 = ss2 * A2 - cc2 * B2, r3 = ss3 * A3 - cc3 * B3;
  const rt = -2 * e2 * r2 - 3 * e3 * r3, rp = NP * (e2 * r2 + e3 * r3);
  const sk = SHELL_S[k], gk = SHELL_G[k];
  const u = sk * a * (1 + gk * (rho - 1)), ut = sk * a * gk * rt, up = sk * a * gk * rp;
  const tR = ut * ct - u * st, tZ = ut * st + u * ct;
  const uR = S.Rxp[j] + up * ct, uZ = S.Zxp[j] + up * st, Rt = S.Rax[j] + u * ct;
  const nR = tZ * Rt, nP = -(tZ * uR - tR * uZ), nZ = -tR * Rt;
  let nx = nR * S.Erx[j] + nP * S.Epx[j] + nZ * ax[0];
  let ny = nR * S.Ery[j] + nP * S.Epy[j] + nZ * ax[1];
  let nz = nR * S.Erz[j] + nP * S.Epz[j] + nZ * ax[2];
  const inv = 1 / (sqrt(nx * nx + ny * ny + nz * nz) + 1e-9);
  nx *= inv; ny *= inv; nz *= inv;
  const face = cl(nz, 0, 1);
  const diff = max(0, nx * Lx + ny * Ly + nz * Lz);
  // half vector against the viewer
  const hx = Lx, hy = Ly, hz = Lz + 1, hl = 1 / sqrt(hx * hx + hy * hy + hz * hz);
  const sp = max(0, (nx * hx + ny * hy + nz * hz) * hl);
  const spec = sp * sp * sp * sp * sp * sp * sp * sp * sp * sp * sp * sp;
  const rim = Math.pow(1 - face, 1.35);
  let light, alpha;
  if (k === 2) { light = 0.55 + 0.55 * diff + 0.25 * face; alpha = 0.96; }
  else if (k === 1) { light = 0.3 + 0.55 * diff + 0.2 * face; alpha = 0.3 + 0.55 * rim; }
  else { light = 0.06 + 0.58 * diff + 0.06 * face + 0.22 * rim; alpha = rimA + (0.6 - rimA) * rim; }
  // field lines
  let ln = 0;
  const L = SHELL_L[k];
  if (L) {
    const n = S.nl[k];
    let uu = L * i / NTH - n * j / NPH + S.c[k];
    uu -= floor(uu);
    const dd = (uu > 0.5 ? 1 - uu : uu) / (0.14 * (k === 0 ? 1 : 0.9));
    ln = exp(-0.5 * dd * dd);
  }
  const c0 = S.col, o = k * 3;
  const sr = S.sc[o], sg = S.sc[o + 1], sb = S.sc[o + 2];
  let r = c0[o] * light, gg = c0[o + 1] * light, b = c0[o + 2] * light;
  r += spec * 0.2; gg += spec * 0.2; b += spec * 0.2;
  const lw = (k === 0 ? 1.0 : 0.55) * ln;
  r = r * (1 - lw) + sr * lw * (0.9 + 0.5 * diff);
  gg = gg * (1 - lw) + sg * lw * (0.9 + 0.5 * diff);
  b = b * (1 - lw) + sb * lw * (0.9 + 0.5 * diff);
  alpha = alpha + (1 - alpha) * lw * 0.9;
  out[0] = r; out[1] = gg; out[2] = b; out[3] = alpha;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const K = S.k, t = S.t;
  // ---- the shape
  const bean = cl(K[2], -1, 1), rad = cl(K[3], -1, 1);
  const br = 1 + 0.05 * sin(0.31 * t + S.ph[0]) + 0.04 * sin(0.197 * t + S.ph[1]) + 0.03 * sin(0.113 * t + S.ph[2]);
  const a = 8.5 * (1 + 0.3 * rad) * br;
  const R0 = (18.8 - 1.5 * rad) * (0.5 + 0.5 * br);
  const sh = 1 + 0.1 * sin(0.17 * t + S.ph[2]) + 0.06 * sin(0.113 * t + S.ph[3]);
  const e2 = (0.3 - 0.15 * bean) * sh, e3 = (0.12 + 0.17 * bean) * sh;
  const p2 = 0.043 * t + S.ph[0], p3 = 0.029 * t + S.ph[1];
  const pa = 0.019 * t + S.ph[2], pz = S.ph[3];
  const hr = 0.8, hz = 2.0 + 1.8 * bean;
  // ---- orientation: the ring spins about its own axis (yaw), the axis leans by tilt and is rolled in the plane of the panel
  const yaw = 0.13 * t + 0.7 * sin(0.213 * t + S.ph[0]) + S.ph[1];
  const tilt = 0.76 + 0.22 * sin(0.151 * t + S.ph[1]) + 0.12 * sin(0.0937 * t + S.ph[2]);
  const roll = 1.4 + 0.4 * sin(0.117 * t + S.ph[2]) + 0.25 * sin(0.0731 * t + S.ph[3]);
  const cy = cos(yaw), sy = sin(yaw), cx = cos(tilt), sx = sin(tilt), cr = cos(roll), sr = sin(roll);
  // M = Rz(roll) * Rx(tilt) * Rz(yaw); columns are the images of the local x, y, z
  const m00 = cr * cy - sr * cx * sy, m01 = -cr * sy - sr * cx * cy, m02 = sr * sx;
  const m10 = sr * cy + cr * cx * sy, m11 = -sr * sy + cr * cx * cy, m12 = -cr * sx;
  const m20 = sx * sy, m21 = sx * cy, m22 = cx;
  const ax = [m02, m12, m22];
  // ---- per toroidal angle
  const { cp, sp, cN, sN, A2, B2, A3, B3, Rax, Zax, Rxp, Zxp, Erx, Ery, Erz, Epx, Epy, Epz } = S;
  const c2p = cos(p2), s2p = sin(p2), c3p = cos(p3), s3p = sin(p3), cpa = cos(pa), spa = sin(pa), cpz = cos(pz), spz = sin(pz);
  for (let j = 0; j < NPH; j++) {
    const cn = cN[j], sn = sN[j];
    A2[j] = cn * c2p + sn * s2p; B2[j] = sn * c2p - cn * s2p;
    A3[j] = cn * c3p + sn * s3p; B3[j] = sn * c3p - cn * s3p;
    const ca = cn * cpa + sn * spa, sa = sn * cpa - cn * spa;
    const cz = cn * cpz + sn * spz, sz = sn * cpz - cn * spz;
    Rax[j] = R0 + hr * ca; Rxp[j] = -hr * NP * sa;
    Zax[j] = hz * sz; Zxp[j] = hz * NP * cz;
    const c = cp[j], s = sp[j];
    Erx[j] = m00 * c + m01 * s; Ery[j] = m10 * c + m11 * s; Erz[j] = m20 * c + m21 * s;
    Epx[j] = -m00 * s + m01 * c; Epy[j] = -m10 * s + m11 * c; Epz[j] = -m20 * s + m21 * c;
  }
  // ---- colours of the shells
  const hb = 0.125 + K[0];
  const tmp = S.tmp, col = S.col, scol = S.sc;
  const sat = [0.85, 0.92, 0.8];
  for (let k = 0; k < NS; k++) {
    const hk = hb + HOFF[k];
    hsv(hk, sat[k], 1, tmp);
    col[k * 3] = tmp[0]; col[k * 3 + 1] = tmp[1]; col[k * 3 + 2] = tmp[2];
    hsv(hk - 0.015, 0.36, 1, tmp);
    scol[k * 3] = tmp[0] * 1.3; scol[k * 3 + 1] = tmp[1] * 1.3; scol[k * 3 + 2] = tmp[2] * 1.3;
  }
  // ---- the points
  const { zb, ib, ct, st, c2, s2, c3, s3 } = S;
  for (let k = 0; k < NS; k++) zb[k].fill(-1e9);
  const DC = 170, CX = W / 2 + 1.6 * sin(0.231 * t + S.ph[0]) + 1.0 * sin(0.137 * t + S.ph[3]), CY = H / 2 - 1 + 3 * sin(0.29 * t + S.ph[1]) + 2 * sin(0.173 * t + S.ph[2]);
  const cA = [0, 0, 0], cB = [0, 0, 0];
  for (let k = 0; k < NS; k++) { cA[k] = SHELL_S[k] * a * (1 - SHELL_G[k]); cB[k] = SHELL_S[k] * a * SHELL_G[k]; }
  const z0 = zb[0], z1 = zb[1], z2 = zb[2], i0 = ib[0], i1 = ib[1], i2 = ib[2];
  const cA0 = cA[0], cA1 = cA[1], cA2 = cA[2], cB0 = cB[0], cB1 = cB[1], cB2 = cB[2];
  const ezx = m02, ezy = m12, ezz = m22;
  // the outer surface takes every point, the middle one every second round the tube, the core one
  // every third round the tube on every second step along the ring: they are smaller, so the spacing on the panel stays close
  for (let j = 0; j < NPH; j++) {
    const erx = Erx[j], ery = Ery[j], erz = Erz[j];
    const rax = Rax[j], zax = Zax[j];
    const a2 = A2[j], b2 = B2[j], a3 = A3[j], b3 = B3[j];
    const base = j * NTH, jev = (j & 1) === 0;
    for (let i = 0; i < NTH; i++) {
      const cti = ct[i], sti = st[i];
      if (cti * erz + sti * ezz < -0.55) continue;
      const rho = 1 + e2 * (c2[i] * a2 + s2[i] * b2) + e3 * (c3[i] * a3 + s3[i] * b3);
      const idx = base + i;
      let u = cA0 + cB0 * rho, f = rax + u * cti, g = zax + u * sti, Z = f * erz + g * ezz, scl = DC / (DC - Z);
      splat(z0, i0, CX + (f * erx + g * ezx) * scl, CY + (f * ery + g * ezy) * scl, Z, idx);
      if ((i & 1) === 0) {
        u = cA1 + cB1 * rho; f = rax + u * cti; g = zax + u * sti; Z = f * erz + g * ezz; scl = DC / (DC - Z);
        splat(z1, i1, CX + (f * erx + g * ezx) * scl, CY + (f * ery + g * ezy) * scl, Z, idx);
      }
      if (jev && i % 3 === 0) {
        u = cA2 + cB2 * rho; f = rax + u * cti; g = zax + u * sti; Z = f * erz + g * ezz; scl = DC / (DC - Z);
        splat(z2, i2, CX + (f * erx + g * ezx) * scl, CY + (f * ery + g * ezy) * scl, Z, idx);
      }
    }
  }
  // ---- shade each LED: composite the shells front to back
  const psi = -2.3 + 0.9 * sin(0.16 * t + S.ph[3]) + 0.5 * sin(0.094 * t + S.ph[0]);
  const lx = 0.7 * cos(psi), ly = 0.7 * sin(psi), ln = 1 / sqrt(lx * lx + ly * ly + 0.3844);
  const geo = { e2, e3, a, ax, Lx: lx * ln, Ly: ly * ln, Lz: 0.62 * ln, rimA: 0.26 };
  const F = S.F, T = S.T, out = S.out;
  const LW = S.LW, LH = S.LH, lo = S.lo;
  lo.fill(0);
  for (let p = 0; p < W * H; p++) {
    let ka = z0[p], kb = z1[p], kc = z2[p];
    if (ka < -1e8 && kb < -1e8 && kc < -1e8) { F[p * 3] = 0; F[p * 3 + 1] = 0; F[p * 3 + 2] = 0; T[p] = 1; continue; }
    let r = 0, g = 0, b = 0, tr = 1;
    // order of the three keys, largest first
    let o0 = 0, o1 = 1, o2 = 2;
    if (kb > ka) { const q = ka; ka = kb; kb = q; o0 = 1; o1 = 0; }
    if (kc > kb) {
      if (kc > ka) { const q = o2; o2 = o1; o1 = o0; o0 = q; } else { const q = o2; o2 = o1; o1 = q; }
    }
    for (let n = 0; n < 3 && tr > 0.015; n++) {
      const k = n === 0 ? o0 : n === 1 ? o1 : o2;
      const zz = k === 0 ? z0[p] : k === 1 ? z1[p] : z2[p];
      if (zz < -1e8) continue;
      // a skin only one or two LED wide, or a lone dot, is left out: it would be a dirty line on the panel
      if (k === 0) {
        const px = p % W;
        let nb = 0;
        if (px > 0 && z0[p - 1] > -1e8) nb++;
        if (px < W - 1 && z0[p + 1] > -1e8) nb++;
        if (p >= W && z0[p - W] > -1e8) nb++;
        if (p < W * (H - 1) && z0[p + W] > -1e8) nb++;
        if (nb < 3) continue;
      }
      shade(S, k, k === 0 ? i0[p] : k === 1 ? i1[p] : i2[p], geo, out);
      const al = out[3];
      r += tr * al * out[0]; g += tr * al * out[1]; b += tr * al * out[2];
      tr *= 1 - al;
    }
    F[p * 3] = r; F[p * 3 + 1] = g; F[p * 3 + 2] = b; T[p] = tr;
    const lx = (p % W) >> 2, ly = ((p / W) | 0) >> 2, q = (ly * LW + lx) * 3;
    lo[q] += r; lo[q + 1] += g; lo[q + 2] += b;
  }
  // ---- halo: blur the ring twice at low resolution
  const lb = S.lb;
  blur(lo, lb, LW, LH, 1 / 16);
  blur(lb, lo, LW, LH, 1 / 16);
  // ---- a wider halo, 8 x 16, two more passes
  const w8 = S.w8, w8b = S.w8b;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 8; x++) {
      const q = (y * 8 + x) * 3, q0 = ((2 * y) * LW + 2 * x) * 3, q1 = q0 + 3, q2 = q0 + LW * 3, q3 = q2 + 3;
      for (let c = 0; c < 3; c++) w8[q + c] = 0.25 * (lo[q0 + c] + lo[q1 + c] + lo[q2 + c] + lo[q3 + c]);
    }
  }
  blur(w8, w8b, 8, 16, 1 / 16);
  blur(w8b, w8, 8, 16, 1 / 16);
  // ---- haze: a fog of the plasma edge, drifting
  const hz2 = S.hz, fv = S.fv, hv = S.hv;
  for (let i = 0; i < LNX * LNY; i++) fv[i] = 0.62 * sin(S.fl[i * 4] * t + S.fl[i * 4 + 1]) + 0.38 * sin(S.fl[i * 4 + 2] * t + S.fl[i * 4 + 3]);
  for (let i = 0; i < HNX * HNY; i++) hv[i] = 0.62 * sin(S.hl[i * 4] * t + S.hl[i * 4 + 1]) + 0.38 * sin(S.hl[i * 4 + 2] * t + S.hl[i * 4 + 3]);
  const HW = 0.02;
  const hh = hb - 0.39;
  for (let y = 0; y < LH; y++) {
    for (let x = 0; x < LW; x++) {
      const fx = (x + 0.5) / LW, fy = (y + 0.5) / LH;
      const fs = soft(fv, LNX, LNY, fx, fy), fh = soft(hv, HNX, HNY, fx, fy);
      const fog = 0.5 + 0.5 * fs * 1.9;
      hsv(hh + 0.045 * cl(fh * 2, -1.6, 1.6), 0.58, 1, tmp);
      const dx = fx - 0.5, dy = (fy - 0.5) * 0.5;
      const vig = 1 - 0.14 * min(1, sqrt(dx * dx + dy * dy) * 1.6);
      const v = (0.105 + 0.19 * cl(fog, 0, 1)) * vig;
      const q = (y * LW + x) * 3;
      const gx = cl((x + 0.5) / 2 - 0.5, 0, 7), gy = cl((y + 0.5) / 2 - 0.5, 0, 15);
      const x0 = floor(gx), y0 = floor(gy), x1 = min(x0 + 1, 7), y1 = min(y0 + 1, 15), wx = gx - x0, wy = gy - y0;
      const q00 = (y0 * 8 + x0) * 3, q10 = (y0 * 8 + x1) * 3, q01 = (y1 * 8 + x0) * 3, q11 = (y1 * 8 + x1) * 3;
      for (let c = 0; c < 3; c++) {
        const wide = (1 - wx) * (1 - wy) * w8[q00 + c] + wx * (1 - wy) * w8[q10 + c] + (1 - wx) * wy * w8[q01 + c] + wx * wy * w8[q11 + c];
        hz2[q + c] = tmp[c] * v + HW * wide;
      }
    }
  }
  blur(hz2, S.lb, LW, LH, 1 / 16);
  blur(S.lb, hz2, LW, LH, 1 / 16);
  // ---- out
  const HG = 0.0155, OG = 0.55;
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / 4 - 0.5, y0 = cl(floor(fy), 0, LH - 1), y1 = min(y0 + 1, LH - 1), wy = cl(fy - y0, 0, 1);
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / 4 - 0.5, x0 = cl(floor(fx), 0, LW - 1), x1 = min(x0 + 1, LW - 1), wx = cl(fx - x0, 0, 1);
      const w00 = (1 - wx) * (1 - wy), w10 = wx * (1 - wy), w01 = (1 - wx) * wy, w11 = wx * wy;
      const q00 = (y0 * LW + x0) * 3, q10 = (y0 * LW + x1) * 3, q01 = (y1 * LW + x0) * 3, q11 = (y1 * LW + x1) * 3;
      const p = y * W + x, tr = T[p];
      let R = F[p * 3], G = F[p * 3 + 1], B = F[p * 3 + 2];
      for (let c = 0; c < 3; c++) {
        const haze = w00 * hz2[q00 + c] + w10 * hz2[q10 + c] + w01 * hz2[q01 + c] + w11 * hz2[q11 + c];
        const halo = w00 * lo[q00 + c] + w10 * lo[q10 + c] + w01 * lo[q01 + c] + w11 * lo[q11 + c];
        const v = OG * (c === 0 ? R : c === 1 ? G : B) + tr * haze + HG * halo;
        tmp[c] = v <= 0 ? 0 : v >= 3.99 ? 255 : TONE[(v * 256) | 0];
      }
      display.setPixel(x, y, tmp[0], tmp[1], tmp[2]);
    }
  }
}

// a lattice of n x m nodes read at (fx, fy) in 0..1, linear between nodes
function soft(v, n, m, fx, fy) {
  const gx = fx * (n - 1), gy = fy * (m - 1);
  const x0 = min(floor(gx), n - 2), y0 = min(floor(gy), m - 2);
  let wx = gx - x0, wy = gy - y0;
  const a = v[y0 * n + x0], b = v[y0 * n + x0 + 1], c = v[(y0 + 1) * n + x0], d = v[(y0 + 1) * n + x0 + 1];
  return (a + (b - a) * wx) * (1 - wy) + (c + (d - c) * wx) * wy;
}

// one 3x3 binomial pass of an RGB low-res image, scaled by sc
function blur(src, dst, w, h, sc) {
  const K = [1, 2, 1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = cl(y + dy, 0, h - 1);
        for (let dx = -1; dx <= 1; dx++) {
          const xx = cl(x + dx, 0, w - 1), wt = K[dx + 1] * K[dy + 1], q = (yy * w + xx) * 3;
          r += src[q] * wt; g += src[q + 1] * wt; b += src[q + 2] * wt;
        }
      }
      const q = (y * w + x) * 3;
      dst[q] = r * sc; dst[q + 1] = g * sc; dst[q + 2] = b * sc;
    }
  }
}
