// ===== Patternflow pattern =====
// Title:   Mott Shells
// Family:  opticallattice
// Idea:    A quantum gas microscope looks down at ultracold atoms in an optical lattice and a trap, and as the lattice slowly deepens and relaxes the flickering superfluid rings freeze into steady shells of gold dots, with the even-filled shells going dark.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Bose-Hubbard model of bosons in an optical lattice (Fisher et al 1989, Jaksch et al 1998, from memory), Gutzwiller mean field with a local density approximation for the trap (Rokhsar and Kotliar 1991, Sheshadri et al 1993, from memory), the superfluid to Mott insulator transition in a lattice (Greiner et al 2002, from memory), shells of Mott plateaus seen as a wedding cake (Campbell et al 2006, Gemelke et al 2009, from memory), single sites imaged with the pairs lost to light-assisted collisions (Bakr et al 2010, Sherson et al 2010, from memory), original drawing, pattern round 285
// Round:   285
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Depth=0..6, Atoms=-1..1, Trap=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put). At 0 the atoms are gold with a white core and a warm halo, and the empty sites are indigo on navy.
// Knob 2: Depth. 0 to 6, opening at 2. Holds the lattice depth s = V0 / E_R at a mean of 10.4 + 1.4 (K2 - 2) below 2 and 10.4 + 0.8 (K2 - 2) above: 7.6 at 0, 10.4 at the opening, 13.6 at 6. Two slow breathing terms ride on that. At 0 the lattice is shallow most of the time and the whole cloud flickers as a superfluid. At the opening it crosses the transition now and then. At 6 it stays deep and the shells hold. The picture follows the knob within a second.
// Knob 3: Atoms. -1 to 1, opening at 0. The chemical potential at the trap centre, mu0 / U = 1.85 + 0.8 K3, so 1.05 at -1 and 2.65 at 1, with a drift of up to 0.22 on top. At the opening the centre is an n = 2 core that goes dark inside a ring of n = 1 dots. At 1 an n = 3 core lights again inside the dark ring. At -1 the centre is a solid n = 1 disc.
// Knob 4: Trap. -1 to 1, opening at 0.06. How tight the harmonic trap is. The radius along the short side of the panel, where the potential has fallen by U, is Rx = 6.5 exp(-0.3 K4) sites below 0 and 6.5 exp(-0.15 K4) above: 8.8 at -1 (a loose trap, wide shells), 6.4 at the opening, 5.6 at 1 (a tight trap, narrow shells). The long side is about twice that, so the shells are elongated concentric ellipses. I stopped the tight end there because a tighter trap leaves the panel corners empty.
//
// The model. Every site holds bosons with the Bose-Hubbard energy H = (U/2) n (n - 1) - mu n - z J (psi a+ + psi* a) + z J |psi|^2 and z = 4, and psi, the mean field, has to agree with the ground state it makes.
// I cut the Fock space at n = 6 and take psi real. The matrix is 7 x 7 and tridiagonal, so I find its lowest eigenvalue by bisection on the Sturm count and its eigenvector by two steps of inverse iteration. Then psi = sum over n of sqrt(n + 1) c(n) c(n + 1), and I go round again with half the old psi mixed in until it moves by less than 1e-5 (70 rounds at most).
// A Mott shell is where psi = 0 holds. With g = ceil(mu / U) that is z J [(g + 1) / (g U - mu) + g / (mu - (g - 1) U)] < 1, which gives the lobe tip z J / U = 3 - 2 sqrt(2) = 0.1716 for n = 1 and 5 - 2 sqrt(6) = 0.1010 for n = 2. There I skip the iteration and the site holds exactly g atoms.
// The trap enters only through mu(r) = mu0 - (x / Rx)^2 - (y / Ry)^2 in units of U, so the chance of an odd count depends on mu alone. I tabulate it on a mu grid of 0.04 (94 values from -0.36) and look each site up in it. The panel is 16 x 32 sites at a 4 LED pitch.
// Finite temperature and the finite resolution of the microscope round the table off, so I average it over a triangle of half width 0.24 U (6 grid steps). Without that the rings between the shells shrink to less than a site when the lattice is deep.
// Two things the mean field does not give. A stray potential of 0.12 U, smooth over about 6 sites and redrawn every 8 s, bends the shells a little. And each site in the dense part of the cloud has a 9 percent chance of showing the wrong parity, a thermal hole or a pair that survived the imaging. A wrong site keeps it for 5 s on average, then another site gets one. Both are there so that no two moments of the picture come back looking alike.
// Lattice depth. J / E_R = (4 / sqrt(pi)) s^(3/4) exp(-2 sqrt(s)) and U / E_R = sqrt(8 / pi) (k a_s) s^(3/4) with k a_s = 0.1, so z J / U = 56.6 exp(-2 sqrt(s)). The n = 1 tip falls at s = 8.4, the n = 2 tip at s = 10.0 and the n = 3 tip at s = 11.1. These are estimates for a deep lattice and are rough near the transition.
// The depth breathes by itself: s = mean + 2.4 sin(2 pi t / 41 + 4.1) + 1.8 sin(2 pi t / 67 + 0.4), never under 3.2. At the opening that runs from 6 to 14, so the picture starts shallow with a flickering core, freezes into shells within about ten seconds and thaws again around 40 s.
// The rest of the motion is in the WAN table, each term amplitude, period in seconds and phase. mu0 drifts by 0.14 and 0.08, the trap centre sloshes by up to 1.2 sites across and 1.7 along the panel, the cloud breathes by 4 percent every 14 s, tilts by up to 0.12 radian and changes its aspect by 0.12.
// The picture. A fresh projective snapshot every 0.18 to 0.25 s. Each site draws its own count, shows a dot for an odd one and nothing for 0 or an even one (the pairs are lost to light-assisted collisions), and fades over 0.08 s so nothing strobes. The n = 1 shell is steady, the n = 2 shell is dark, and the rings between them flicker.
// A dot is a 3 LED round blob, brightest at the middle, with a 1 LED warm halo. The blur is part of it, because a fluorescence image is blurred. An empty site keeps a faint indigo marker so the lattice still reads. The dot and halo profiles, the marker strength and all the periods and amplitudes are my own choices.

const W = 64, H = 128, GX = 16, GY = 32, NS = GX * GY;
const { floor, ceil, exp, sqrt, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const NF = 7;                 // Fock states 0..6
const ZC = 4;                 // neighbours of a site
const KA = 0.1;               // k a_s
const MU_LO = -0.36, MU_ST = 0.04, NT = 94;   // mu grid, in units of U
const FADE = 0.08;            // seconds a site takes to switch
const NGX = 5, NGY = 8, NGS = 6;   // noise grid of the stray potential, one value every 6 sites
const NZT = 8;                     // seconds between two slices of it
const TH = 6;                       // half width of the temperature smoothing, in grid steps of 0.04
const DEFT = 5;                     // seconds a wrong parity stays
const DISORDER = 0.12;              // size of the stray potential, in units of U
const EPS = 0.09;                   // chance that a site shows the wrong parity: a thermal hole or a pair that survived

// z J / U from the lattice depth s = V0 / E_R
function hop(s) {
  const J = (4 / sqrt(PI)) * pow(s, 0.75) * exp(-2 * sqrt(s));
  const U = sqrt(8 / PI) * KA * pow(s, 0.75);
  return (ZC * J) / U;
}

// ---- one site: the ground state of the 7 x 7 tridiagonal matrix
const dg = new Float64Array(NF), ee = new Float64Array(NF - 1), vv = new Float64Array(NF), ww = new Float64Array(NF), cc = new Float64Array(NF), bb = new Float64Array(NF);

function sturm(x) {
  let q = dg[0] - x, c = q < 0 ? 1 : 0;
  for (let i = 1; i < NF; i++) {
    if (q === 0) q = 1e-30;
    q = dg[i] - x - (ee[i - 1] * ee[i - 1]) / q;
    if (q < 0) c++;
  }
  return c;
}

// fills vv with the lowest eigenvector for the current dg and ee
function ground() {
  let lo = 1e9, hi = 1e9;
  for (let i = 0; i < NF; i++) {
    const r = (i > 0 ? abs(ee[i - 1]) : 0) + (i < NF - 1 ? abs(ee[i]) : 0);
    if (dg[i] - r < lo) lo = dg[i] - r;
    if (dg[i] < hi) hi = dg[i];
  }
  for (let k = 0; k < 30; k++) {
    const m = 0.5 * (lo + hi);
    if (sturm(m) >= 1) hi = m; else lo = m;
  }
  const sig = lo - 1e-6;
  for (let i = 0; i < NF; i++) vv[i] = 1;
  for (let it = 0; it < 2; it++) {
    // solve (T - sig) w = v with the Thomas algorithm (positive definite, no pivoting)
    cc[0] = ee[0] / (dg[0] - sig);
    bb[0] = vv[0] / (dg[0] - sig);
    for (let i = 1; i < NF; i++) {
      const den = dg[i] - sig - ee[i - 1] * cc[i - 1];
      if (i < NF - 1) cc[i] = ee[i] / den;
      bb[i] = (vv[i] - ee[i - 1] * bb[i - 1]) / den;
    }
    ww[NF - 1] = bb[NF - 1];
    for (let i = NF - 2; i >= 0; i--) ww[i] = bb[i] - cc[i] * ww[i + 1];
    let nn = 0;
    for (let i = 0; i < NF; i++) nn += ww[i] * ww[i];
    nn = 1 / sqrt(nn);
    for (let i = 0; i < NF; i++) vv[i] = ww[i] * nn;
  }
}

// chance of an odd count at chemical potential mu (units of U), with z J / U = tz; psi0 is the start guess
let psiLast = 0.6;
function oddAt(mu, tz, psi0) {
  const g = mu > 0 ? ceil(mu) : 0;
  let chi;
  if (g === 0) chi = mu < 0 ? -1 / mu : 1e9;
  else chi = (g + 1) / max(g - mu, 1e-9) + g / max(mu - (g - 1), 1e-9);
  if (tz * chi < 1) { psiLast = 0; return g & 1; }
  let psi = psi0 > 0.02 ? psi0 : 0.5;
  for (let it = 0; it < 70; it++) {
    for (let n = 0; n < NF; n++) dg[n] = 0.5 * n * (n - 1) - mu * n;
    for (let n = 0; n < NF - 1; n++) ee[n] = -tz * psi * sqrt(n + 1);
    ground();
    let a = 0;
    for (let n = 0; n < NF - 1; n++) a += sqrt(n + 1) * vv[n] * vv[n + 1];
    const d = a - psi;
    psi += 0.5 * d;
    if (d < 1e-5 && d > -1e-5) break;
  }
  psiLast = psi;
  return vv[1] * vv[1] + vv[3] * vv[3] + vv[5] * vv[5];
}

// ---- the dot, the halo and the marker, as weights of the 9 sites round a pixel
const KC = new Float32Array(16 * 9), KH = new Float32Array(16 * 9), KM = new Float32Array(16 * 9);
const OFF = new Int32Array(9);
for (let q = 0; q < 9; q++) OFF[q] = ((q / 3) | 0) * (GX + 2) + (q % 3) - 1 - (GX + 2);
for (let ly = 0; ly < 4; ly++) for (let lx = 0; lx < 4; lx++) for (let q = 0; q < 9; q++) {
  const di = (q % 3) - 1, dj = ((q / 3) | 0) - 1;
  const dx = lx - (4 * di + 2), dy = ly - (4 * dj + 2), r = sqrt(dx * dx + dy * dy);
  const o = (ly * 4 + lx) * 9 + q;
  KC[o] = exp(-pow(r / 1.45, 3.4));
  KH[o] = 0.12 * exp(-(r / 2.0) * (r / 2.0));
  KM[o] = exp(-(r / 1.15) * (r / 1.15));
}

// the colour of an atom by its light L: warm halo, amber, the gold of #ffc247, a white core
const LS = [[0, 0, 0, 0], [0.03, 0.09, 0.05, 0.015], [0.1, 0.3, 0.17, 0.045], [0.25, 0.72, 0.4, 0.09], [0.5, 1, 0.62, 0.17], [0.78, 1, 0.76, 0.28], [1.0, 1, 0.9, 0.58], [1.25, 1, 0.97, 0.82]];
const NL = 300, LMAX = 1.5, LUT = new Float32Array(NL * 3);
for (let i = 0; i < NL; i++) {
  const L = (i / (NL - 1)) * LMAX;
  let j = 1;
  while (j < LS.length - 1 && L > LS[j][0]) j++;
  const a = LS[j - 1], b = LS[j], f = cl((L - a[0]) / (b[0] - a[0]), 0, 1);
  LUT[i * 3] = mx(a[1], b[1], f); LUT[i * 3 + 1] = mx(a[2], b[2], f); LUT[i * 3 + 2] = mx(a[3], b[3], f);
}

export function setup(params) {
  params.s = {
    t: 0, sn: 0, first: true, k: null,
    A: new Float32Array(NS), T: new Float32Array(NS),
    PA: new Float32Array((GX + 2) * (GY + 2)), PM: new Float32Array((GX + 2) * (GY + 2)),
    tab: new Float32Array(NT), D: new Uint8Array(NS), raw: new Float32Array(NT), dts: 0.21,
    z0: slice(), z1: slice(), zt: 0,
  };
}

function slice() {
  const a = new Float32Array(NGX * NGY);
  for (let i = 0; i < a.length; i++) a[i] = 2 * Math.random() - 1;
  return a;
}

// smooth value noise on one slice
function nz(a, x, y) {
  const gx = x / NGS, gy = y / NGS, i = min(floor(gx), NGX - 2), j = min(floor(gy), NGY - 2);
  const fx = sm(0, 1, gx - i), fy = sm(0, 1, gy - j), o = j * NGX + i;
  return mx(mx(a[o], a[o + 1], fx), mx(a[o + NGX], a[o + NGX + 1], fx), fy);
}

// slow wanders, each a few sines [amplitude, period in s, phase]
const WAN = { mu: [[0.14, 53, 1.1], [0.08, 29, 4.0]], br: [[0.04, 14.3, 2.0]], as: [[0.12, 47, 3.1]], th: [[0.08, 31, 0.9], [0.04, 13.3, 2.2]], cx: [[0.8, 17.3, 0.7], [0.4, 6.9, 2.0]], cy: [[1.2, 23.1, 1.9], [0.5, 9.7, 0.3]] };
function wan(list, t) {
  let v = 0;
  for (let i = 0; i < list.length; i++) v += list[i][0] * sin((TAU * t) / list[i][1] + list[i][2]);
  return v;
}

// the lattice depth, atom number and trap at time t for the smoothed knobs
function conditions(S, o) {
  const t = S.t, K = S.k;
  const sd = 10.4 + (K[1] < 2 ? 1.4 : 0.8) * (K[1] - 2) + 2.4 * sin((TAU * t) / 41 + 4.1) + 1.8 * sin((TAU * t) / 67 + 0.4);
  o.s = max(sd, 3.2);
  o.mu0 = 1.85 + 0.8 * K[2] + wan(WAN.mu, t);
  o.rx = 6.5 * exp(-(K[3] > 0 ? 0.15 : 0.3) * K[3]) * (1 + wan(WAN.br, t));
  o.ry = o.rx * (2 + wan(WAN.as, t));
  o.th = wan(WAN.th, t);
  o.cx = 7.5 + wan(WAN.cx, t);
  o.cy = 15.5 + wan(WAN.cy, t);
}
const CO = { s: 10, mu0: 1.4, rx: 7, ry: 14, th: 0, cx: 7.5, cy: 15.5 };

function snapshot(S) {
  conditions(S, CO);
  const tz = hop(CO.s), tab = S.tab, zw = sm(0, 1, S.zt / NZT), stay = S.first ? 0 : exp(-S.dts / DEFT), ct = cos(CO.th), st = sin(CO.th);
  let psi = 0.6;
  for (let k = 0; k < NT; k++) {
    tab[k] = oddAt(MU_LO + k * MU_ST, tz, psi);
    psi = psiLast;
  }
  // finite temperature and finite resolution round off the table: a triangle of half width TH entries
  const raw = S.raw;
  for (let k = 0; k < NT; k++) raw[k] = tab[k];
  for (let k = 0; k < NT; k++) {
    let sum = 0, wt = 0;
    for (let d = -TH; d <= TH; d++) {
      const w = TH + 1 - abs(d), q = cl(k + d, 0, NT - 1);
      sum += w * raw[q]; wt += w;
    }
    tab[k] = sum / wt;
  }
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const dx = i - CO.cx, dy = j - CO.cy;
    const ux = (dx * ct + dy * st) / CO.rx, uy = (dy * ct - dx * st) / CO.ry;
    const mu = CO.mu0 - ux * ux - uy * uy + DISORDER * mx(nz(S.z0, i, j), nz(S.z1, i, j), zw);
    const f = cl((mu - MU_LO) / MU_ST, 0, NT - 1.001), k = floor(f), pm = mx(tab[k], tab[k + 1], f - k), ep = EPS * sm(-0.05, 0.3, mu);
    const o = j * GX + i;
    // a defect is a wrong parity that stays a few seconds, then another site gets one
    if (S.D[o]) { if (Math.random() > stay) S.D[o] = 0; }
    else if (Math.random() < ((1 - stay) * ep) / (1 - ep)) S.D[o] = 1;
    S.T[o] = (Math.random() < pm ? 1 : 0) ^ S.D[o];
    if (S.first) S.A[o] = S.T[o];
  }
}

export function update(dt, input, params) {
  const S = params.s, d = cl(dt || 0, 0, 0.1);
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.3);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  S.t += d;
  S.sn -= d;
  S.zt += d;
  if (S.zt >= NZT) { S.zt -= NZT; S.z0 = S.z1; S.z1 = slice(); }
  if (S.sn <= 0 || S.first) {
    snapshot(S);
    S.dts = 0.18 + 0.07 * Math.random();
    S.sn = S.dts;
    S.first = false;
  }
  const step = d / FADE, A = S.A, T = S.T;
  for (let i = 0; i < NS; i++) {
    const a = A[i], tg = T[i];
    A[i] = a < tg ? min(tg, a + step) : max(tg, a - step);
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const { A, PA, PM } = S, K = S.k, GW = GX + 2;
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const a = A[j * GX + i], p = (j + 1) * GW + i + 1;
    PA[p] = a; PM[p] = 1 - a;
  }
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const bgR = 0.012, bgG = 0.02, bgB = 0.07, mkR = 0.075, mkG = 0.085, mkB = 0.26;
  for (let y = 0; y < H; y++) {
    const j = y >> 2, ly = y & 3;
    for (let x = 0; x < W; x++) {
      const i = x >> 2, k16 = (((ly << 2) | (x & 3)) * 9), p = (j + 1) * GW + i + 1;
      let cs = 0, hs = 0, ms = 0;
      for (let q = 0; q < 9; q++) {
        const o = p + OFF[q], a = PA[o];
        if (a > 0) { cs += a * KC[k16 + q]; hs += a * KH[k16 + q]; }
        ms += PM[o] * KM[k16 + q];
      }
      const L = cs + 0.85 * hs, li = cl(L / LMAX, 0, 1) * (NL - 1), l0 = floor(li), lf = li - l0, l1 = min(l0 + 1, NL - 1);
      let r = bgR + mkR * ms + mx(LUT[l0 * 3], LUT[l1 * 3], lf);
      let g = bgG + mkG * ms + mx(LUT[l0 * 3 + 1], LUT[l1 * 3 + 1], lf);
      let b = bgB + mkB * ms + mx(LUT[l0 * 3 + 2], LUT[l1 * 3 + 2], lf);
      let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
      R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
      display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
    }
  }
}
