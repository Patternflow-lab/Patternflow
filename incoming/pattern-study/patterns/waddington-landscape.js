// ===== Patternflow pattern =====
// Title:   Waddington Landscape
// Family:  waddington
// Idea:    Cells roll as glowing marbles down a clay-and-ochre relief that splits from one broad plateau into valleys, then into more valleys, white at the top and taking a branch colour at every fork, while the forks drift up and down the panel, a valley end opens in two and an old fork closes again, and noise or a shallow ridge lets a marble hop into the next valley and change its fate.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the epigenetic landscape, a ball rolling down a branching valley system as a picture of a cell choosing its fate (C. H. Waddington, The Strategy of the Genes, 1957, from memory) and canalization (Waddington 1942); the marble as Langevin motion with friction in a potential, dv = -g grad h dt - gamma v dt + sqrt(2 gamma T) dW (P. Langevin 1908), and the landscape read as cell states with noisy hopping between attractors (S. Huang 2009, J. E. Ferrell 2012, both from memory); hill-shading by the cosine of the angle between normal and light (E. Imhof, Gelaende und Karte, 1950, from memory); simplified: the valleys are a tree of 15 centre lines that open by sep = S (1 - exp(-u / L))^0.8 below each fork, the height is a Gaussian trench around the nearest of the eight leaf lines, and a marble's colour is read from the side of each fork's centre line it lies on, not carried as a record of its past
// Round:   328
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Noise=0..4, Slope=-1..1, Ridges=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel, the clay relief and the fate colours together, so the marbles keep their distance from the ground in hue; at 0 the relief is clay and ochre and the eight fates run teal, cyan, azure, blue, violet, magenta, pink and red from the left valley to the right.
// Knob 2: Noise. 0 to 4, opening at 2. The temperature of the Langevin noise on the marbles, T = 9 (Noise / 2)^2 LED^2 per s^2, a thermal speed of 0 to 6 LED/s; at 0 a marble keeps the canyon it entered (one in 200 ends up in another of the four valleys above the last forks), at 2 the forks are decided by chance and one in 18 hops a ridge, at 4 more than a third hop a ridge and change colour on the way.
// Knob 3: Slope. -1 to 1, opening at 0. The tilt of the whole landscape, 2.2 to the power of Slope, so the downhill pull runs from 0.45 to 2.2 times its opening value: a marble takes 39 s from the top to the lower third at -1, 19 s at 0 and 9 s at 1, and the stream thins out as it quickens.
// Knob 4: Ridges. -1 to 1, opening near 0. The depth of the canalization: the canyon floors lie 0.26 below the ridges at -1 (flat, the marbles mix, the last forks stay shut about half the time and only 1.8 of the four are open), 1.5 at the opening and 3.1 at 1 (steep dark walls, 3.6 of the four forks open, a marble that has chosen a valley keeps it).
//
// The picture. A relief seen from straight above, the top of the panel uphill. The height is
//   h = -(sum of the tilt slope down to y) + lat (x - 32) - D(y) (0.8 g1 + 0.7 g2) + 0.3 lobes,
//   g1 = exp(-(d / w1)^2), g2 = exp(-(d / w2)^2),
// d the distance to the nearest of eight leaf centre lines, w1 = 3 LED in the canyons and 7.2 on
// the plateau, w2 = 9 to 12 LED, D(y) growing from 0.18 to 1 of its depth between y = 3 and 70: a
// shallow plateau, canyons that deepen downhill. A ridge is as high as the trench is deep at half
// the spacing of two valleys, so it starts at nothing at a fork and climbs as the children part. The tree has 15 centre lines: the trunk wanders on two slow waves, and below a
// fork at y_k a node opens into two children x_k -+ sep, sep = S (1 - exp(-u / L))^0.8, u = y - y_k,
// each with a slow wiggle of its own. Three levels give eight valleys about 7.4 LED apart. Seven
// forks, each on its own clock: the first near y = 27 (wandering 21 to 36), the next two 48 to 72,
// and each of the four at the bottom either rises to 76 to 106 and opens a valley end in two, or
// sinks to y = 138, below the panel, so its two valleys come together into one. A fork follows a
// target it picks again every 18 to 50 s at up to 1.1 LED a second; S breathes by 13 % on 40 to 100
// s; the tilt sways on 53 and 31.7 s, the sideways tilt on 41 and 19.3 s. Twenty soft lobes on clocks
// of their own add hills and hollows: fourteen of 14 to 60 s, six small ones of 7 to 15 s along the
// edges. The marbles feel 0.3 of a lobe's height, the picture shows 1.7 times it.
// The light. Lambert shading from the height gradient (exaggeration 2.6, soft-limited, 0.58 of the
// downhill slope taken out). The sun swings on its own clocks, azimuth 8 deg +- 50 on 26 and 10.3 s,
// elevation 38 deg +- 14 on 17 and 7.1 s, so every slope changes its shade, the corners and edges
// too. Four cloud shadows run over the relief, one on each diagonal heading, 4 to 8 LED a second,
// each a Gaussian band 26 to 42 LED across that wraps every 125 to 155 LED, with a slow wobble of its
// own; one takes 21 to 26 % off the light, where two meet the cap is 42 %, a little warmer light
// lies between, and the shadow is a touch cooler. The marbles are not shadowed. The colour ramps
// from umber on the floor through clay to ochre with the height; concave places darken, convex ones
// get a cream crest light, so the right wall of a valley is bright when the sun is on the left.
// The marbles. About 1.6 a second (times the tilt to the power 0.45) are born white across the
// plateau and each one moves as
//   dv = (-g grad h + push) dt - gamma v dt + sqrt(T (1 - e^(-2 gamma dt))) xi,   g = 60, gamma = 3.2,
// the push keeping two marbles 3.5 LED apart. A marble is a bead 1.9 to 2.7 LED across with a faint
// halo, a trail that fades in 0.7 s and a wash that stays 9 s in the valley floor, so the lineage
// colours read as the tree. Its colour is hsv(h, s, 1) mixed with warm white,
//   h = 0.46 + 0.34 d1 + 0.13 d2 + 0.05 d3,   s = 0, 0.55, 0.8, 1 after 0, 1, 2, 3 forks,
// d_n the share of the way to the right of the centre line of the node it is in (over 3 LED), each
// fork counting in over the 9 LED below it, so a valley's marbles share a colour and sisters differ
// by 0.05; a fork not yet open leaves its level at the mean. A marble that hops a ridge changes
// colour in half a second. One in the last 20 LED of the bottom waits 3 to 9 s, fades in 2.5 s and
// is gone; any marble is gone after 110 s; about fifty live at a time. No clock is shared.

const W = 64, H = 128, N = W * H;
const GW = W + 2, GH = H + 2, GN = GW * GH;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, log, pow } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const rnd = () => Math.random();
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => sqrt(-2 * log(1 - rnd() * 0.999999)) * cos(TAU * rnd());

const OPEN = [0, 2, 0, 0.06];
const NM = 220; // most marbles
const G = 60, GAM = 3.2; // pull and friction
const TBASE = 9; // LED^2 per s^2 at Noise 2
const DMAX = 1.25; // canyon depth at the bottom
const KEX = 2.6; // vertical exaggeration of the shading
const LPH = 0.3; // the share of the lobes' height the marbles feel
const PRERUN = 45; // seconds run before the first frame
const FH0 = 0.46; // the fate hue of the left-most valley
const FA = [0.34, 0.13, 0.05]; // hue the right branch adds at each of the three forks
const FSAT = [0, 0.55, 0.8, 1];
const FORK_Y0 = [0, 27, 58, 64, 87, 99, 82, 107];
const FORK_LO = [0, 21, 48, 50, 76, 76, 76, 76];
const FORK_HI = [0, 36, 70, 72, 106, 106, 106, 106];
const FORK_S = [0, 14.6, 7, 7, 3.6, 3.6, 3.6, 3.6];
const FORK_L = [0, 17, 12, 12, 9, 9, 9, 9];

// ---- colours (Hue turns the relief and the fates round the wheel) ----
const RAMP = [
  [0, [112, 94, 82]], // umber, the valley floor
  [0.3, [140, 118, 99]], // burnt clay
  [0.62, [172, 148, 116]], // clay ochre
  [1, [208, 184, 146]], // sand ochre
];
const CREAM = [255, 226, 176];
const WHITE = [255, 242, 218];

let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = 0.299 + 0.956 * ri0 + 0.621 * rq0; m01 = 0.587 + 0.956 * ri1 + 0.621 * rq1; m02 = 0.114 + 0.956 * ri2 + 0.621 * rq2;
  m10 = 0.299 - 0.272 * ri0 - 0.647 * rq0; m11 = 0.587 - 0.272 * ri1 - 0.647 * rq1; m12 = 0.114 - 0.272 * ri2 - 0.647 * rq2;
  m20 = 0.299 - 1.106 * ri0 + 1.703 * rq0; m21 = 0.587 - 1.106 * ri1 + 1.703 * rq1; m22 = 0.114 - 1.106 * ri2 + 1.703 * rq2;
}
const rot = (v) => [
  cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255),
  cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255),
  cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255),
];
const LUT = new Float32Array(256 * 3);
let P = null;
function buildPalette(h) {
  setHue(h);
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let k = 1;
    while (k < RAMP.length - 1 && RAMP[k][0] < u) k++;
    const a = RAMP[k - 1], b = RAMP[k];
    const f = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    const r = rot([mix(a[1][0], b[1][0], f), mix(a[1][1], b[1][1], f), mix(a[1][2], b[1][2], f)]);
    LUT[i * 3] = r[0]; LUT[i * 3 + 1] = r[1]; LUT[i * 3 + 2] = r[2];
  }
  P = { cream: rot(CREAM) };
}
// hsv to rgb, 0..255
function hsv(h, s, v, out) {
  h = (((h % 1) + 1) % 1) * 6;
  for (let c = 0; c < 3; c++) {
    const k = (5 - 2 * c + h) % 6;
    out[c] = 255 * v * (1 - s * cl(min(k, 4 - k), 0, 1));
  }
}

// ---- the knobs ----
function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const no = cl(kv[1] === undefined ? 2 : +kv[1], 0, 4);
  const sl = cl(+kv[2] || 0, -1, 1);
  const ri = cl(kv[3] === undefined ? 0.06 : +kv[3], -1, 1);
  const c = (ri + 1) / 2;
  return { hue, T: TBASE * (no / 2) * (no / 2), sf: pow(2.2, sl), c, dscale: 0.14 + 1.5 * pow(c, 1.3) };
}

// ---- the tree of valleys ----
const CXR = new Float32Array(16);
// centre lines of the 15 nodes at height y; node 1 is the trunk, k opens into 2k and 2k + 1
function rowCenters(st, y, cx) {
  const t = st.t, tr = st.tr, F = st.forks;
  cx[1] = 32 + (tr.a1 * sin(y / 27 + tr.p1 + tr.o1 * t) + tr.a2 * sin(y / 11.5 + tr.p2 + tr.o2 * t)) * (1 - 0.5 * sstep(40, 95, y));
  for (let k = 1; k <= 7; k++) {
    const f = F[k], u = y - f.y;
    let sep = 0, gate = 0;
    if (u > 0) {
      sep = f.S * (1 + 0.13 * sin((TAU * t) / f.per + f.ph)) * pow(1 - exp(-u / f.L), 0.8);
      gate = sstep(0, 12, u);
    }
    const a = st.wig[2 * k], b = st.wig[2 * k + 1];
    cx[2 * k] = cx[k] - sep + gate * a.a * sin(y / a.lam + a.ph + a.om * t);
    cx[2 * k + 1] = cx[k] + sep + gate * b.a * sin(y / b.lam + b.ph + b.om * t);
  }
}

function pickTarget(st, k, kn) {
  const f = st.forks[k];
  f.tgt = k >= 4 && rnd() < 0.62 - 0.45 * kn.c ? 138 : mix(FORK_LO[k], FORK_HI[k], rnd());
  f.timer = 18 + 32 * rnd();
}

// ---- the height field ----
const EX = new Float32Array(GW);
const SLP = new Float32Array(GH);
function computeField(st, kn) {
  const t = st.t, h = st.h, GF = st.gf, LOB = st.lob, sp = st.sp;
  const tilt = kn.sf * (1 + 0.22 * sin((TAU * t) / 53 + sp[0]) + 0.13 * sin((TAU * t) / 31.7 + sp[1]));
  const lat = 0.04 * sin((TAU * t) / 41 + sp[2]) + 0.025 * sin((TAU * t) / 19.3 + sp[3]);
  st.lat = lat;
  const ls = 0.6 + 0.4 * kn.dscale;
  LOB.fill(0);
  for (const L of st.lobes) {
    const a = L.amp * ls * sin((TAU * t) / L.pa + L.ph);
    const lx = L.x0 + L.ax * sin((TAU * t) / L.px + L.phx), ly = L.y0 + L.ay * sin((TAU * t) / L.py + L.phy);
    const rx = L.sx * 2.6, ry = L.sy * 2.6;
    const i0 = max(0, floor(lx - rx + 0.5)), i1 = min(GW - 1, ceil(lx + rx + 0.5));
    const j0 = max(0, floor(ly - ry + 0.5)), j1 = min(GH - 1, ceil(ly + ry + 0.5));
    const ix = 1 / (2 * L.sx * L.sx), iy = 1 / (2 * L.sy * L.sy);
    for (let i = i0; i <= i1; i++) {
      const d = i - 0.5 - lx;
      EX[i] = exp(-d * d * ix);
    }
    for (let j = j0; j <= j1; j++) {
      const d = j - 0.5 - ly;
      const ey = exp(-d * d * iy) * a;
      if (abs(ey) < 0.002) continue;
      const row = j * GW;
      for (let i = i0; i <= i1; i++) LOB[row + i] += ey * EX[i];
    }
  }
  let cum = 0;
  const cx = CXR, D0 = DMAX * kn.dscale;
  for (let j = 0; j < GH; j++) {
    const y = j - 0.5;
    const sl = tilt * (0.2 + 0.13 * sstep(0, 50, y)) * (1 - 0.93 * sstep(86, 118, y));
    SLP[j] = sl;
    const base = -cum;
    cum += sl;
    rowCenters(st, y, cx);
    for (let k = 1; k < 16; k++) st.cn[j * 16 + k] = cx[k];
    const D = D0 * (0.18 + 0.82 * sstep(3, 70, y));
    const w = 3 + 4.2 * (1 - sstep(4, 55, y));
    const iw2 = 1 / (w * w);
    const w2 = 9 + 3 * (1 - sstep(4, 55, y));
    const iv2 = 1 / (w2 * w2);
    const c0 = cx[8], c1 = cx[9], c2 = cx[10], c3 = cx[11], c4 = cx[12], c5 = cx[13], c6 = cx[14], c7 = cx[15];
    const row = j * GW;
    for (let i = 0; i < GW; i++) {
      const x = i - 0.5;
      let m = abs(x - c0), d = abs(x - c1);
      if (d < m) m = d;
      d = abs(x - c2); if (d < m) m = d;
      d = abs(x - c3); if (d < m) m = d;
      d = abs(x - c4); if (d < m) m = d;
      d = abs(x - c5); if (d < m) m = d;
      d = abs(x - c6); if (d < m) m = d;
      d = abs(x - c7); if (d < m) m = d;
      const m2 = m * m, g1 = exp(-m2 * iw2), g2 = exp(-m2 * iv2);
      GF[row + i] = 0.55 * g1 + 0.45 * g2;
      h[row + i] = base + lat * (x - 32) - D * (0.8 * g1 + 0.7 * g2) + LPH * LOB[row + i];
    }
  }
  const gx = st.gx, gy = st.gy;
  for (let j = 0; j < GH; j++) {
    const jm = j > 0 ? j - 1 : j, jp = j < GH - 1 ? j + 1 : j;
    const row = j * GW;
    for (let i = 0; i < GW; i++) {
      const im = i > 0 ? i - 1 : i, ip = i < GW - 1 ? i + 1 : i;
      gx[row + i] = (h[row + ip] - h[row + im]) / (ip - im);
      gy[row + i] = (h[jp * GW + i] - h[jm * GW + i]) / (jp - jm);
    }
  }
}

// ---- marbles ----
function spawn(st) {
  let x = 32 + 8.5 * gauss(), y = 0.8 + 4 * rnd();
  for (let tries = 0; tries < 5; tries++) {
    let ok = true;
    for (const m of st.ms) if (m.y < 9 && abs(m.x - x) < 2.4 && abs(m.y - y) < 2.4) { ok = false; break; }
    if (ok) break;
    x = 32 + 8.5 * gauss(); y = 0.8 + 4 * rnd();
  }
  x = cl(x, 7, 57);
  st.ms.push({
    x, y, vx: 0, vy: 0.4, r: 0.95 + 0.4 * rnd(), hu: FH0 + 0.5 * (FA[0] + FA[1] + FA[2]), sa: 0,
    mode: 0, calm: 0, sit: 3 + 6 * rnd(), fade: 0, fi: 0, age: 0,
  });
}

const AXR = new Float32Array(NM), AYR = new Float32Array(NM);
function physics(st, kn, dt) {
  const ms = st.ms, n = ms.length;
  const gx = st.gx, gy = st.gy;
  const e = exp(-GAM * dt), sg = sqrt(kn.T * (1 - e * e));
  for (let i = 0; i < n; i++) { AXR[i] = 0; AYR[i] = 0; }
  const RR = 3.5, K = 70;
  for (let i = 0; i < n; i++) {
    const a = ms[i];
    for (let j = i + 1; j < n; j++) {
      const b = ms[j];
      const dx = b.x - a.x;
      if (dx > RR || dx < -RR) continue;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= RR * RR) continue;
      const d = sqrt(d2) + 1e-4;
      const f = (K * (1 - d / RR)) / d;
      AXR[i] -= f * dx; AYR[i] -= f * dy; AXR[j] += f * dx; AYR[j] += f * dy;
    }
  }
  for (let i = 0; i < n; i++) {
    const m = ms[i];
    const fx = cl(m.x + 0.5, 0, GW - 1.001), fy = cl(m.y + 0.5, 0, GH - 1.001);
    const i0 = floor(fx), j0 = floor(fy), ax = fx - i0, ay = fy - j0;
    const p = j0 * GW + i0, q = p + GW;
    const dhx = (gx[p] * (1 - ax) + gx[p + 1] * ax) * (1 - ay) + (gx[q] * (1 - ax) + gx[q + 1] * ax) * ay;
    const dhy = (gy[p] * (1 - ax) + gy[p + 1] * ax) * (1 - ay) + (gy[q] * (1 - ax) + gy[q + 1] * ax) * ay;
    m.vx += (-G * dhx + AXR[i]) * dt;
    m.vy += (-G * dhy + AYR[i]) * dt;
    m.vx = m.vx * e + sg * gauss();
    m.vy = m.vy * e + sg * gauss();
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    if (m.x < 0.8) { m.x = 0.8; m.vx = abs(m.vx) * 0.3; }
    else if (m.x > W - 0.8) { m.x = W - 0.8; m.vx = -abs(m.vx) * 0.3; }
    if (m.y < 0.6) { m.y = 0.6; m.vy = abs(m.vy) * 0.3; }
    else if (m.y > H - 2.2) { m.y = H - 2.2; m.vy = -abs(m.vy) * 0.2; }
  }
}

// the fate colour of a marble from where it lies: hue and saturation
function fate(st, m, out) {
  const F = st.forks, cn = st.cn;
  const jy = cl(m.y + 0.5, 0, GH - 1.001), j0 = floor(jy), fj = jy - j0;
  let hue = FH0, node = 1, sat = 0;
  for (let lv = 0; lv < 3; lv++) {
    const fy = F[node].y;
    const wgt = sstep(fy - 0.5, fy + 9, m.y);
    const c = cn[j0 * 16 + node] * (1 - fj) + cn[(j0 + 1) * 16 + node] * fj;
    const d = wgt > 0.001 ? cl(0.5 + (0.5 * (m.x - c)) / 1.5, 0, 1) : 0.5;
    hue += FA[lv] * (0.5 + (d - 0.5) * wgt);
    sat = FSAT[lv] + (FSAT[lv + 1] - FSAT[lv]) * wgt;
    if (wgt < 0.999) {
      for (let l = lv + 1; l < 3; l++) hue += 0.5 * FA[l];
      break;
    }
    node = 2 * node + (d > 0.5 ? 1 : 0);
  }
  out[0] = hue; out[1] = sat;
}

// ---- the layers a marble leaves behind: a short trail and a long wash ----
function deposit(A, R_, G_, B_, x, y, rad, a, c0, c1, c2) {
  const x0 = max(0, floor(x - rad * 2)), x1 = min(W - 1, floor(x + rad * 2));
  const y0 = max(0, floor(y - rad * 2)), y1 = min(H - 1, floor(y + rad * 2));
  const inv = 1 / (2 * rad * rad);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x;
      const w = a * exp(-(dx * dx + dy * dy) * inv);
      if (w < 0.004) continue;
      const i = yy * W + xx;
      R_[i] = R_[i] * (1 - w) + c0 * w;
      G_[i] = G_[i] * (1 - w) + c1 * w;
      B_[i] = B_[i] * (1 - w) + c2 * w;
      A[i] += w * (1 - A[i]);
    }
  }
}
const fc = [0, 0, 0], fo = [0, 0];

// ---- one step of the world ----
function step(st, kn, dt) {
  st.t += dt;
  const F = st.forks;
  for (let k = 1; k <= 7; k++) {
    const f = F[k];
    f.timer -= dt;
    if (f.timer <= 0) pickTarget(st, k, kn);
    const d = f.tgt - f.y;
    const v = cl(d * 0.12, -0.8, 1.1);
    f.y += v * dt;
  }
  // a steady stream from the top
  st.acc += dt * 1.6 * pow(kn.sf, 0.45) * (1 + 0.25 * sin(st.t / 23 + st.sp[4]));
  while (st.acc >= 1) {
    st.acc -= 1;
    if (st.ms.length < NM) spawn(st);
  }
  const nsub = max(1, ceil(dt / 0.02));
  for (let s = 0; s < nsub; s++) physics(st, kn, dt / nsub);
  const ms = st.ms;
  const kh = 1 - exp(-dt / 0.45);
  const kd = exp(-dt / 0.7), kw = exp(-dt / 9);
  const TR = st.trl, WS = st.ws;
  if (kd < 1) {
    const r = TR.r, g = TR.g, b = TR.b, a = TR.a, wr = WS.r, wg = WS.g, wb = WS.b, wa = WS.a;
    for (let i = 0; i < N; i++) {
      r[i] *= kd; g[i] *= kd; b[i] *= kd; a[i] *= kd;
      wr[i] *= kw; wg[i] *= kw; wb[i] *= kw; wa[i] *= kw;
    }
  }
  for (let i = ms.length - 1; i >= 0; i--) {
    const m = ms[i];
    m.age += dt;
    m.fi = min(1, m.fi + dt / 0.7);
    fate(st, m, fo);
    m.hu += (fo[0] - m.hu) * kh;
    m.sa += (fo[1] - m.sa) * kh;
    const sp2 = m.vx * m.vx + m.vy * m.vy;
    if (m.mode === 0) {
      if (m.y > 108 || (m.y > 96 && sp2 < 3.2)) m.calm += dt;
      else m.calm = max(0, m.calm - dt * 2);
      if (m.calm > 1) m.mode = 1;
    } else if (m.mode === 1) {
      m.sit -= dt;
      if (m.sit <= 0) m.mode = 2;
    }
    if (m.mode < 2 && m.age > 110) m.mode = 2;
    if (m.mode === 2) {
      m.fade += dt / 2.5;
      if (m.fade >= 1) { ms[i] = ms[ms.length - 1]; ms.pop(); continue; }
    }
    const al = m.fi * (1 - m.fade);
    hsv(m.hu + kn.hue, 1, 1, fc);
    const k = m.sa;
    const c0 = mix(WHITE[0], fc[0], k), c1 = mix(WHITE[1], fc[1], k), c2 = mix(WHITE[2], fc[2], k);
    deposit(TR.a, TR.r, TR.g, TR.b, m.x, m.y, 0.95, 0.2 * al, c0, c1, c2);
    deposit(WS.a, WS.r, WS.g, WS.b, m.x, m.y, 1.6, 0.0026 * al, c0 * 0.8, c1 * 0.8, c2 * 0.8);
  }
}

// ---- state ----
function layer() {
  return { r: new Float32Array(N), g: new Float32Array(N), b: new Float32Array(N), a: new Float32Array(N) };
}
function initState(kn) {
  const st = {
    t: 0, hue: -1, kn, acc: 0, lat: 0,
    h: new Float32Array(GN), gx: new Float32Array(GN), gy: new Float32Array(GN), gf: new Float32Array(GN), lob: new Float32Array(GN),
    cn: new Float32Array(GH * 16), ms: [], forks: [null], lobes: [], wig: [],
    sp: [], tr: { a1: 3, a2: 1.5, p1: TAU * rnd(), p2: TAU * rnd(), o1: 0.071 + 0.03 * rnd(), o2: -(0.11 + 0.04 * rnd()) },
    trl: layer(), ws: layer(),
  };
  for (let i = 0; i < 10; i++) st.sp.push(TAU * rnd());
  // four drifting cloud shadows, each on its own heading, speed, width and clock
  st.clouds = [];
  for (let k = 0; k < 4; k++) {
    const hd = ((k * 90 + 25 + 40 * rnd()) * PI) / 180;
    st.clouds.push({ c: cos(hd), s: sin(hd), v: 4 + 4 * rnd(), Lp: 125 + 30 * rnd(), sg: 11 + 5 * rnd(), d: 0.3 + 0.1 * rnd(), off: 130 * rnd(), wa: 4 + 6 * rnd(), wp: 17 + 20 * rnd(), wph: TAU * rnd() });
  }
  for (let k = 1; k <= 7; k++) {
    st.forks.push({
      y: FORK_Y0[k] + (rnd() - 0.5) * 4, tgt: FORK_Y0[k], timer: 6 + 30 * rnd(),
      S: FORK_S[k], L: FORK_L[k], per: 40 + 60 * rnd(), ph: TAU * rnd(),
    });
  }
  for (let k = 0; k < 16; k++) st.wig.push({ a: 0.8 + 0.9 * rnd(), lam: 9 + 8 * rnd(), ph: TAU * rnd(), om: (rnd() < 0.5 ? -1 : 1) * (0.05 + 0.15 * rnd()) });
  for (let i = 0; i < 14; i++) {
    st.lobes.push({
      x0: 6 + 52 * rnd(), y0: i < 5 ? 4 + 36 * rnd() : 4 + 120 * rnd(), ax: 4 + 8 * rnd(), ay: 5 + 12 * rnd(),
      px: 35 + 55 * rnd(), py: 40 + 55 * rnd(), phx: TAU * rnd(), phy: TAU * rnd(),
      sx: 5 + 6 * rnd(), sy: 6 + 8 * rnd(), amp: (1.3 + 1.6 * rnd()) * (rnd() < 0.5 ? -1 : 1) * (0.7 + 0.3 * rnd()),
      pa: 14 + 46 * rnd(), ph: TAU * rnd(),
    });
  }
  for (let i = 0; i < 6; i++) {
    st.lobes.push({
      x0: i % 2 ? 57 + 5 * rnd() : 2 + 5 * rnd(), y0: 10 + 20 * i + 8 * rnd(), ax: 2 + 3 * rnd(), ay: 6 + 8 * rnd(),
      px: 25 + 30 * rnd(), py: 30 + 30 * rnd(), phx: TAU * rnd(), phy: TAU * rnd(),
      sx: 3.5 + 2 * rnd(), sy: 6 + 3 * rnd(), amp: (0.9 + 0.6 * rnd()) * (rnd() < 0.5 ? -1 : 1),
      pa: 7 + 8 * rnd(), ph: TAU * rnd(),
    });
  }
  for (let s = 0; s < PRERUN * 10; s++) {
    if (s % 2 === 0) computeField(st, kn);
    step(st, kn, 0.1);
  }
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  if (abs(kn.hue - st.hue) > 0.001) {
    buildPalette(kn.hue);
    st.hue = kn.hue;
  }
  computeField(st, kn);
  let left = cl(dt || 0, 0, 0.1);
  while (left > 1e-6) {
    const d = min(left, 0.034);
    step(st, kn, d);
    left -= d;
  }
}

// ---- drawing ----
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
const KV = 1.7 - LPH; // the picture shows the lobes 1.7 times as tall as the marbles feel them


export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!P) buildPalette(st.kn ? st.kn.hue : 0);
  const h = st.h, GF = st.gf, LOB = st.lob;
  const cr = P.cream;
  const lat = st.lat;
  const t = st.t, sp = st.sp;
  // the sun swings on two slow clocks each for azimuth and elevation: from low left above to low left below
  const az = 0.14 + 0.87 * (0.7 * sin((TAU * t) / 26 + sp[5]) + 0.3 * sin((TAU * t) / 10.3 + sp[6]));
  const el = 0.66 + 0.24 * (0.7 * sin((TAU * t) / 17 + sp[7]) + 0.3 * sin((TAU * t) / 7.1 + sp[8]));
  const ce = cos(el), LX = -ce * cos(az), LY = -ce * sin(az), LZ = sin(el);
  // the cloud shadows: a soft band across each heading, wrapping, each at its own pace
  const cls = st.clouds, nc = cls.length;
  for (let q = 0; q < nc; q++) {
    const C = cls[q];
    C.o = C.off + C.v * t + C.wa * sin((TAU * t) / C.wp + C.wph);
  }
  // the relief
  for (let y = 0; y < H; y++) {
    const j = y + 1;
    const sl = SLP[j] * 0.58;
    for (let x = 0; x < W; x++) {
      const g = j * GW + x + 1;
      const hx = (h[g + 1] - h[g - 1] + KV * (LOB[g + 1] - LOB[g - 1])) * 0.5 - lat;
      const hy = (h[g + GW] - h[g - GW] + KV * (LOB[g + GW] - LOB[g - GW])) * 0.5 + sl;
      let nx = -KEX * hx, ny = -KEX * hy;
      nx /= 1 + 1.5 * abs(nx);
      ny /= 1 + 1.5 * abs(ny);
      const lam = (nx * LX + ny * LY + LZ) / sqrt(nx * nx + ny * ny + 1);
      const xl = x > 0 ? g - 2 : g - 1, xr = x < W - 1 ? g + 2 : g + 1;
      const yu = y > 0 ? g - 2 * GW : g - GW, yd = y < H - 1 ? g + 2 * GW : g + GW;
      const lap = (h[xl] + h[xr] + h[yu] + h[yd] - 4 * h[g] + KV * (LOB[xl] + LOB[xr] + LOB[yu] + LOB[yd] - 4 * LOB[g])) * 0.5;
      const sh = 0.52 + 0.7 * max(lam, 0);
      const ao = 1 - cl(lap * 0.5, 0, 0.16);
      const crest = cl(-lap * 1.1 - 0.03, 0, 1) * cl(0.5 + 0.9 * lam, 0, 1);
      const u = cl(1 - GF[g] * 0.97 + LOB[g] * 0.2, 0, 1);
      const li = (u * 255) | 0;
      let dark = 0, lit = 1;
      for (let q = 0; q < nc; q++) {
        const C = cls[q];
        let uu = (x + 0.5) * C.c + (y + 0.5) * C.s - C.o;
        uu -= C.Lp * floor(uu / C.Lp) + C.Lp * 0.5;
        const b = exp(-(uu * uu) / (2 * C.sg * C.sg));
        dark += C.d * b;
        lit -= b;
      }
      const cool = 1 - exp(-dark / 0.4);
      const cm = 1 - 0.42 * (1 - exp(-dark / 0.42)) + 0.06 * max(lit, 0);
      const k = sh * ao * cm, i = y * W + x;
      R8[i] = (LUT[li * 3] * k + cr[0] * crest * 0.26) * (1 - 0.05 * cool + 0.03 * (1 - cool));
      G8[i] = LUT[li * 3 + 1] * k + cr[1] * crest * 0.26;
      B8[i] = (LUT[li * 3 + 2] * k + cr[2] * crest * 0.26) * (1 + 0.06 * cool - 0.03 * (1 - cool));
    }
  }
  // the wash and the trails the marbles leave
  const WS = st.ws, TR = st.trl;
  for (let i = 0; i < N; i++) {
    const wa = WS.a[i] * 0.75;
    if (wa > 0.002) {
      const s = 0.75;
      R8[i] = R8[i] * (1 - wa) + WS.r[i] * s;
      G8[i] = G8[i] * (1 - wa) + WS.g[i] * s;
      B8[i] = B8[i] * (1 - wa) + WS.b[i] * s;
    }
    const ta = TR.a[i];
    if (ta > 0.002) {
      R8[i] = R8[i] * (1 - ta) + TR.r[i];
      G8[i] = G8[i] * (1 - ta) + TR.g[i];
      B8[i] = B8[i] * (1 - ta) + TR.b[i];
    }
  }
  // the beads
  const ms = st.ms, hk = st.kn ? st.kn.hue : 0;
  const hc = [0, 0, 0];
  for (let q = 0; q < ms.length; q++) {
    const m = ms[q];
    const al = m.fi * (1 - m.fade);
    if (al < 0.02) continue;
    hsv(m.hu + hk, 1, 1, hc);
    const s = m.sa;
    const c0 = mix(WHITE[0], hc[0], s), c1 = mix(WHITE[1], hc[1], s), c2 = mix(WHITE[2], hc[2], s);
    const r = m.r, rr = r * 2.6;
    const x0 = max(0, floor(m.x - rr)), x1 = min(W - 1, floor(m.x + rr));
    const y0 = max(0, floor(m.y - rr)), y1 = min(H - 1, floor(m.y + rr));
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - m.y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - m.x;
        const d = sqrt(dx * dx + dy * dy);
        const i = yy * W + xx;
        const halo = 0.22 * al * exp(-(d * d) / (r * r * 1.7));
        if (halo > 0.01) {
          R8[i] = R8[i] * (1 - halo) + c0 * 0.9 * halo;
          G8[i] = G8[i] * (1 - halo) + c1 * 0.9 * halo;
          B8[i] = B8[i] * (1 - halo) + c2 * 0.9 * halo;
        }
        const core = (1 - sstep(r - 0.5, r + 0.5, d)) * al;
        if (core > 0.01) {
          const br = 0.86 + 0.34 * (1 - d / (r + 0.5)) - 0.1 * (dx / r);
          R8[i] = R8[i] * (1 - core) + min(255, c0 * br) * core;
          G8[i] = G8[i] * (1 - core) + min(255, c1 * br) * core;
          B8[i] = B8[i] * (1 - core) + min(255, c2 * br) * core;
        }
      }
    }
  }
  for (let i = 0; i < N; i++) {
    display.setPixel(i % W, (i / W) | 0, cl(R8[i], 0, 255) | 0, cl(G8[i], 0, 255) | 0, cl(B8[i], 0, 255) | 0);
  }
}
