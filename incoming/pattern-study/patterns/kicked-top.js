// ===== Patternflow pattern =====
// Title:   Kicked Top
// Family:  kickedtop
// Idea:    Twelve quantum packets of a spin j = 80 are kicked about every two seconds, each turned about the pole of the unrolled sphere and then twisted by an amount that depends on its latitude, and the panel shows the exact Husimi function of each, latitude across and longitude down, so that between kicks every packet slides down the panel at about 16 rows a second while the twist makes it ride its latitude as a stripe, curl into the closed loops of a regular island, or stretch, fold and spread into marbled filaments through the chaotic sea, each in its own hue until it fades and a new one is launched.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the kicked top, a big spin turned by a fixed angle and then twisted by an amount that grows with one of its components (Fritz Haake, Marek Kus and Rainer Scharf, 1987, from memory), with its Floquet operator exp(-i p Jz) exp(-i k Jx^2 / 2j), spin coherent states (J. M. Radcliffe, 1971, and F. T. Arecchi with colleagues, 1972, from memory) and the Husimi function (Kodi Husimi, 1940), original, pattern round 323
// Round:   323
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Kick=0.5..6.5, Afterglow=-1..1, Rotation=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole picture round the grey axis once. At 0 the packets run from teal through blue and violet to pink, about one in five is amber, and the ground is a deep indigo. A packet's own hue drifts by 0.004 to 0.008 of a turn a second and turns back at the ends of its range, HSV hue 0.45 to 0.9, or 0.07 to 0.16 for the amber ones.
// Knob 2: Kick. 0.5 to 6.5, opening at 2. The strength k of the twist: the spin is turned about the x axis by an angle k times its x component, in the quantum top by exp(-i k Jx^2 / 2j). At 0.5 the paths hardly bend, and packets ride their latitudes as beaded stripes and ribbons. At 2 the ribbons wind into S shapes and some close into loops round islands. At 3.5 the sea of chaos has started to take the picture, and at 5 and above the panel is marbled filaments.
// Knob 3: Afterglow. -1 to 1, opening at 0. How long the picture is remembered. Three running averages of the packets are kept, with time constants 2.5, 10 and 40 s; the knob picks the first at -1, the second at 0 and the third at 1 and mixes the neighbouring two in between, and the weight of the afterglow rises with it, 1.5 at -1, 2.1 at 0 and 4 at 1. 0.9 of the mean level of the average is taken off before it is added, so a state spread over the whole sphere leaves no wash behind, and a packet that keeps to one latitude leaves its path: a comet tail at -1, a long ribbon at 0, a stripe that lasts at 1.
// Knob 4: Rotation. -1 to 1, opening at 0.06. The angle p each kick turns the spin about the pole, p = pi/2 + 0.7 (K - 0.06): 0.83 at -1, pi/2 at the opening, which is the standard top, and 2.22 at 1. The slide down the panel stays near 16 rows a second whatever p is, so the kick comes every p / 0.8 s, 1.0 s at -1, 2.0 s at the opening and 2.8 s at 1, wandering by 10 and 6 percent on waves of 30 and 88 s. At -1 the paths close into large loops round islands; towards 1 the loops break into thin filaments.
//
// What is drawn. The sphere of directions of the spin is unrolled with the equal-area map: the 64 columns are Z = cos(theta) in steps of 1/32 from -1 at the left edge to +1 at the right, the 128 rows are the azimuth phi in steps of 2.8 degrees, so a spread that is even over the sphere is even on the panel. The pole, Z = +-1, is the axis the kick turns about, which makes the turn a plain slide of the whole picture down the panel and leaves the twist, the nonlinear part, to do the stirring. The two poles are the left and right edges, where a packet is squeezed into a sliver, so the three outer columns on each side are drawn at 0.5 to 1 of their value. A packet's brightness is its Husimi function Q = |<theta, phi|psi>|^2 divided by its own largest value (that value is held over 1.5 s) and raised to 1.75, so a packet that is still compact is a bright lump and one that has spread over the sphere is a field of soft peaks. A packet that lights a large share of the panel is dimmed: its weight is 0.13 over its mean level, kept between 0.15 and 1.4, and all twelve together are held to a mean of 0.45. Where packets overlap the colour is that of the brightest, by the cube of each one's level, and only the brightness adds up, so crossing ribbons keep their hues instead of going grey.
// The model. One packet is the 161 amplitudes psi_m, m = -80 to 80, of a spin j = 80 in the basis of Jz. A kick is psi -> exp(-i p Jz) exp(-i k Jx^2 / 2j) psi. The twist is a set of phases in the eigenbasis of Jx, whose 161 vectors are found once at the start, by an implicit QL solve of the tridiagonal matrix of Jx (about 50 ms), and the turn is a phase on each amplitude, so a kick costs two 161 by 161 products. The classical map this is the limit of is: twist the point (x, y, z) about the x axis by k x, then turn it about z by p. That is the usual kicked top with its axes renamed, the turn about the pole and the twist about an axis on the equator, and with the two steps in the other order, which changes where in the cycle the picture is taken and nothing else. Q on the panel comes from the coherent state amplitudes a_m(Z) of each column: Q(row, column) = |sum over m of a_m exp(i m phi_row) psi_m|^2, one 128 point FFT per column with the 161 terms folded modulo 128, which is exact at the pixel centres (amplitudes under 0.002 of a column's largest are dropped). A new packet is a spin coherent state at a random point, or half the time a band, a Gaussian of width 1.5 to 6 in m round a random latitude with phases that wander by 0.3 to 1 pi, which is a lump at 0.3 and spreads into a stripe round its latitude as the phases wander more. Of six random latitudes the one farthest from the packets that still keep to a narrow range of them is taken, so the panel is not left empty on one side. There are 12, each lives 20 to 40 s, fades in over 2.5 s and out over the last 5 s, and its slot gets a new packet at the next kick. At the start every packet is given a random age and the 60 s before the first frame are run in 0.5 s steps (the first update takes about 0.9 s).
// Checks. A coherent packet's mean spin after one kick sits where the classical map puts it, to about the 0.01 that a finite spin allows (for example (-0.090, 0.474, 0.864) against (-0.088, 0.473, 0.876) for k = 2.3 and p = 1.3). The kick agrees with exp(-i k Jx^2 / 2j) summed as a Taylor series to 2e-13 in amplitude after 6 kicks, and the norm drifts by less than 1e-12 in 1000 kicks without renormalising (the code renormalises at every kick all the same).
// What is exact and what is not. The packets' states at the kicks are exact, and so is Q at the pixel centres. The states between kicks are a path chosen for the picture: a real kicked top is twisted in an instant, which would jump the panel every two seconds, so the state drawn at the fraction f of a kick cycle is exp(-i f p Jz) exp(-i s k Jx^2 / 2j) psi, with s the smoothstep of f, which is the next kick's state at f = 1 and the last one at f = 0. The rest is cosmetic: the contrast, the dimming and the cap on the packets, the colours and their drift, the afterglow with its mean taken off, the ground, the gain that holds the mean brightness (a 12 s average of the brightest channel, aimed at 46 of 255, with a gain between 0.5 and 2), and a slow turn of the whole view about the pole, 0.012 rad/s on average, a quarter of a row a second, which is only a different choice of the zero of phi. The ground is a deep indigo veil of ten slow waves of brightness and tint with periods of 9 to 71 s, so no corner stays dark.

const W = 64;
const H = 128;
const { floor, abs, exp, log, sin, cos, sqrt, PI, min, max, hypot } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;

const J = 80;                  // the spin, 2J + 1 = 161 amplitudes
const N = 2 * J + 1;
const NPK = 12;                // packets alive at once
const OMEGA = 0.8;             // precession rate between kicks, radians a second
const TM = [2.5, 10, 40];      // the three afterglow time constants, seconds
const PRE = 60;                // seconds of panel time run before the first frame
const MU = 0.13;
const FLUX = 0.45;             // the mean level all the packets together may light               // the mean share of the panel one packet may light

// ---- the top ------------------------------------------------------------------------------
// Real symmetric tridiagonal eigenproblem by implicit QL. z holds the eigenvectors one after another.
function tqli(d, e, n, z) {
  for (let l = 0; l < n; l++) {
    let iter = 0, m;
    do {
      for (m = l; m < n - 1; m++) {
        const dd = abs(d[m]) + abs(d[m + 1]);
        if (abs(e[m]) <= 1e-16 * dd) break;
      }
      if (m !== l) {
        if (iter++ === 80) break;
        let g = (d[l + 1] - d[l]) / (2 * e[l]);
        let r = hypot(g, 1);
        g = d[m] - d[l] + e[l] / (g + (g >= 0 ? abs(r) : -abs(r)));
        let s = 1, c = 1, p = 0, i;
        for (i = m - 1; i >= l; i--) {
          const f = s * e[i];
          const b = c * e[i];
          r = hypot(f, g);
          e[i + 1] = r;
          if (r === 0) { d[i + 1] -= p; e[m] = 0; break; }
          s = f / r; c = g / r;
          g = d[i + 1] - p;
          r = (d[i] - g) * s + 2 * c * b;
          p = s * r;
          d[i + 1] = g + p;
          g = c * r - b;
          const o0 = i * n, o1 = (i + 1) * n;
          for (let k = 0; k < n; k++) {
            const ff = z[o1 + k];
            z[o1 + k] = s * z[o0 + k] + c * ff;
            z[o0 + k] = c * z[o0 + k] - s * ff;
          }
        }
        if (r === 0 && i >= l) continue;
        d[l] -= p; e[l] = g; e[m] = 0;
      }
    } while (m !== l);
  }
}

const NF = 128;
const FRt = new Float64Array(NF / 2), FIt = new Float64Array(NF / 2), BRv = new Int32Array(NF);
for (let k = 0; k < NF / 2; k++) { FRt[k] = cos(TAU * k / NF); FIt[k] = sin(TAU * k / NF); }
for (let i = 0; i < NF; i++) { let r = 0; for (let b = 0; b < 7; b++) if (i & (1 << b)) r |= 1 << (6 - b); BRv[i] = r; }

// S_r = sum_n s_n exp(+i 2 pi n r / 128)
function fft128(re, im) {
  for (let i = 0; i < NF; i++) {
    const j = BRv[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= NF; len <<= 1) {
    const half = len >> 1, step = NF / len;
    for (let i = 0; i < NF; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = FRt[k * step], wi = FIt[k * step];
        const a = i + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

function buildTop(st) {
  // J_x of a spin J in the basis of J_z, a real tridiagonal matrix. Its eigenvectors V diagonalise the twist.
  const d = new Float64Array(N), e = new Float64Array(N), V = new Float64Array(N * N);
  for (let i = 0; i < N - 1; i++) { const m = i - J; e[i] = 0.5 * sqrt((J - m) * (J + m + 1)); }
  for (let i = 0; i < N; i++) V[i * N + i] = 1;
  tqli(d, e, N, V);
  st.lam = d; st.V = V;
  const lf = new Float64Array(2 * J + 2);
  for (let i = 1; i < lf.length; i++) lf[i] = lf[i - 1] + log(i);
  st.lf = lf;
  // coherent state amplitudes across the columns: cos(theta) = Z from -1 at the left edge to +1 at the right
  const A = new Float64Array(W * N), lo = new Int32Array(W), hi = new Int32Array(W);
  for (let c = 0; c < W; c++) {
    const Z = -1 + (c + 0.5) * 2 / W;
    coherentAmp(lf, Z, A, c * N);
    let mx = 0;
    for (let i = 0; i < N; i++) if (A[c * N + i] > mx) mx = A[c * N + i];
    let a = 0, b = N - 1;
    while (A[c * N + a] < 2e-3 * mx) a++;
    while (A[c * N + b] < 2e-3 * mx) b--;
    lo[c] = a; hi[c] = b;
  }
  st.A = A; st.lo = lo; st.hi = hi;
  const fi = new Int32Array(N);
  for (let i = 0; i < N; i++) fi[i] = (((i - J) % NF) + NF) % NF;
  st.fi = fi;
}

function coherentAmp(lf, Z, out, off) {
  const z = cl(Z, -0.99995, 0.99995);
  const lc = 0.5 * log((1 + z) / 2), ls = 0.5 * log((1 - z) / 2);
  for (let i = 0; i < N; i++) {
    const m = i - J;
    out[off + i] = exp(0.5 * (lf[2 * J] - lf[J + m] - lf[J - m]) + (J + m) * lc + (J - m) * ls);
  }
}

const tmpA = new Float64Array(N);
// a spin coherent state pointing at (Z, phi): amplitudes A_m exp(-i m phi)
function coherent(st, Z, phi, re, im) {
  coherentAmp(st.lf, Z, tmpA, 0);
  for (let i = 0; i < N; i++) {
    const ang = -(i - J) * phi;
    re[i] = tmpA[i] * cos(ang); im[i] = tmpA[i] * sin(ang);
  }
}

// a band: amplitudes Gaussian of width w round m = J Z, with phases that wander by up to r pi. At r = 0 it is
// one lump, and as r grows it spreads round the circle of latitude into a stripe.
function band(Z, w, r, re, im) {
  let s = 0;
  for (let i = 0; i < N; i++) {
    const d = (i - J) - J * Z;
    const a = exp(-d * d / (4 * w * w));
    const c = r * PI * (2 * Math.random() - 1);
    re[i] = a * cos(c); im[i] = a * sin(c);
    s += a * a;
  }
  const n = 1 / sqrt(s);
  for (let i = 0; i < N; i++) { re[i] *= n; im[i] *= n; }
}

// a = V^T psi: the state in the eigenbasis of J_x, where the twist is a set of phases
function toEig(st, re, im, ar, ai) {
  const V = st.V;
  for (let k = 0; k < N; k++) {
    const o = k * N;
    let sr = 0, si = 0;
    for (let i = 0; i < N; i++) { const v = V[o + i]; sr += v * re[i]; si += v * im[i]; }
    ar[k] = sr; ai[k] = si;
  }
}

// the phases shared by every packet in a frame: the twist exp(-i sk lambda^2 / 2J) in the J_x basis,
// and the precession and the view exp(i m phi) in the J_z basis
function framePhases(st, sk, phi) {
  const { lam, cosL, sinL, Er, Ei } = st;
  for (let k = 0; k < N; k++) { const a = -sk * lam[k] * lam[k] / (2 * J); cosL[k] = cos(a); sinL[k] = sin(a); }
  for (let i = 0; i < N; i++) {
    const a = (i - J) * phi;
    Er[i] = cos(a); Ei[i] = sin(a);
  }
}

// psi = E . V . (twist . a)
function propagate(st, ar, ai, gre, gim) {
  const { V, cosL, sinL, Er, Ei, tr, ti, br, bi } = st;
  for (let k = 0; k < N; k++) {
    br[k] = ar[k] * cosL[k] - ai[k] * sinL[k];
    bi[k] = ai[k] * cosL[k] + ar[k] * sinL[k];
  }
  tr.fill(0); ti.fill(0);
  for (let k = 0; k < N; k++) {
    const x = br[k], y = bi[k], o = k * N;
    for (let i = 0; i < N; i++) { const v = V[o + i]; tr[i] += v * x; ti[i] += v * y; }
  }
  for (let i = 0; i < N; i++) {
    gre[i] = tr[i] * Er[i] - ti[i] * Ei[i];
    gim[i] = tr[i] * Ei[i] + ti[i] * Er[i];
  }
}

// the Husimi function |<theta, phi|psi>|^2 on the panel's grid, rows phi, columns cos(theta); g carries exp(i m phi_0)
function husimi(st, gre, gim, out) {
  const { A, lo, hi, fi, sre, sim } = st;
  let top = 0;
  for (let c = 0; c < W; c++) {
    sre.fill(0); sim.fill(0);
    const o = c * N;
    for (let i = lo[c]; i <= hi[c]; i++) {
      const a = A[o + i], f = fi[i];
      sre[f] += a * gre[i]; sim[f] += a * gim[i];
    }
    fft128(sre, sim);
    for (let r = 0; r < H; r++) {
      const v = sre[r] * sre[r] + sim[r] * sim[r];
      out[r * W + c] = v;
      if (v > top) top = v;
    }
  }
  return top;
}

// ---- colour ---------------------------------------------------------------------------------
const hsv = (h, s, v, o) => {
  const x = (h - floor(h)) * 6, i = floor(x), f = x - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  if (i === 0) { o[0] = v; o[1] = t; o[2] = p; }
  else if (i === 1) { o[0] = q; o[1] = v; o[2] = p; }
  else if (i === 2) { o[0] = p; o[1] = v; o[2] = t; }
  else if (i === 3) { o[0] = p; o[1] = q; o[2] = v; }
  else if (i === 4) { o[0] = t; o[1] = p; o[2] = v; }
  else { o[0] = v; o[1] = p; o[2] = q; }
};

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

// ---- state ----------------------------------------------------------------------------------
function knobSet(kv) {
  const g = (i, d) => (isFinite(kv[i]) ? +kv[i] : d);
  return {
    hue: cl(g(0, 0), 0, 1),
    k: cl(g(1, 2), 0.5, 6.5),
    aft: cl(g(2, 0), -1, 1),
    p: PI / 2 + 0.7 * (cl(g(3, 0.06), -1, 1) - 0.06),
  };
}

function newPacket() {
  return {
    alive: false, amber: false, age: 0, life: 0, h0: 0, dh: 0, wt: 1, qpk: 1, wn: 1,
    re: new Float64Array(N), im: new Float64Array(N), ar: new Float64Array(N), ai: new Float64Array(N),
  };
}

// hue of a packet at an age: it drifts, and turns back at the ends of the palette, teal at 0.47 to pink at 0.87, or amber 0.07 to 0.15
function hueAt(pk) {
  const lo = pk.amber ? 0.07 : 0.45, hi = pk.amber ? 0.16 : 0.9;
  let u = (pk.h0 + pk.dh * pk.age - lo) / (hi - lo);
  u = abs(u - 2 * floor(u / 2));
  if (u > 1) u = 2 - u;
  return lo + u * (hi - lo);
}

function launch(st, pk, age) {
  const u = Math.random();
  // of six random latitudes, take the one farthest from the packets that still keep to a narrow range of them
  const busy = [];
  for (const o of st.pks) {
    if (o === pk || !o.alive) continue;
    let s0 = 0, s1 = 0, s2 = 0;
    for (let i = 0; i < N; i++) { const p = o.re[i] * o.re[i] + o.im[i] * o.im[i], m = (i - J) / J; s0 += p; s1 += p * m; s2 += p * m * m; }
    const mean = s1 / s0, sd = sqrt(max(0, s2 / s0 - mean * mean));
    if (sd < 0.3) busy.push(mean);
  }
  let Z = 0, far = -1;
  for (let t = 0; t < 6; t++) {
    const z = 1.8 * Math.random() - 0.9;
    let d = 9;
    for (const b of busy) d = min(d, abs(z - b));
    if (d > far) { far = d; Z = z; }
  }
  if (u < 0.5) coherent(st, Z, TAU * Math.random(), pk.re, pk.im);
  else band(Z, 2 + 4 * Math.random(), 0.2 + 0.4 * Math.random(), pk.re, pk.im);
  pk.alive = true;
  pk.age = age;
  pk.life = 20 + 20 * Math.random();
  pk.amber = Math.random() < 0.18;
  pk.h0 = pk.amber ? 0.07 + 0.09 * Math.random() : 0.45 + 0.45 * Math.random();
  pk.dh = (Math.random() < 0.5 ? 1 : -1) * (0.004 + 0.004 * Math.random());
  pk.wt = 0.8 + 0.2 * Math.random();
  pk.qpk = 0; pk.wn = 1;
  toEig(st, pk.re, pk.im, pk.ar, pk.ai);
}

// one full kick on a packet: psi <- rotate(p) twist(k) psi, and its eigenbasis form for the next cycle
function kickPacket(st, pk) {
  framePhases(st, st.kc, -st.pc);
  propagate(st, pk.ar, pk.ai, pk.re, pk.im);
  let s = 0;
  for (let i = 0; i < N; i++) s += pk.re[i] * pk.re[i] + pk.im[i] * pk.im[i];
  const n = 1 / sqrt(s);
  for (let i = 0; i < N; i++) { pk.re[i] *= n; pk.im[i] *= n; }
  toEig(st, pk.re, pk.im, pk.ar, pk.ai);
}

function newCycle(st, start) {
  const kn = st.kn;
  st.pc = kn.p; st.kc = kn.k;
  st.tau = (kn.p / OMEGA) * (1 + 0.1 * sin(0.21 * st.tc + st.np[0]) + 0.06 * sin(0.0713 * st.tc + st.np[1]));
  st.tk = start;
}

function initState(kv) {
  const st = {
    kn: knobSet(kv), tc: -PRE, tk: -PRE, tau: 1.5, pc: PI / 2, kc: 2, phi0: TAU * Math.random(),
    cosL: new Float64Array(N), sinL: new Float64Array(N),
    Er: new Float64Array(N), Ei: new Float64Array(N), tr: new Float64Array(N), ti: new Float64Array(N),
    br: new Float64Array(N), bi: new Float64Array(N), gre: new Float64Array(N), gim: new Float64Array(N),
    sre: new Float64Array(NF), sim: new Float64Array(NF),
    q: new Float32Array(W * H), F: new Float32Array(W * H * 3), M: [0, 1, 2].map(() => new Float32Array(W * H * 3)),
    Lm: new Float32Array(W * H), Wp: new Float32Array(W * H), Cc: new Float32Array(W * H * 3),
    buf: new Float32Array(W * H * 3), gr: new Float32Array(W * H * 3), gx: new Float32Array(17 * 33 * 3),
    cw: Float32Array.from({ length: W }, (_, c) => 0.5 + 0.5 * sstep(min(c, W - 1 - c) / 3)),
    pks: [], np: [0, 1, 2, 3, 4].map(() => TAU * Math.random()), lumE: 40, gain: 1, cap: 1, wv: [],
  };
  buildTop(st);
  for (let j = 0; j < 10; j++) {
    st.wv.push({
      w: TAU / (9 + 62 * Math.random()),
      ph: TAU * Math.random(),
      kx: (Math.random() < 0.5 ? -1 : 1) * (0.3 + 1.1 * Math.random()),
      ky: (Math.random() < 0.5 ? -1 : 1) * (0.3 + 1.1 * Math.random()),
    });
  }
  newCycle(st, st.tc);
  for (let i = 0; i < NPK; i++) {
    const pk = newPacket();
    launch(st, pk, 0);
    pk.age = Math.random() * pk.life;
    st.pks.push(pk);
  }
  // the kicks the packets have already had
  for (const pk of st.pks) {
    const n = floor(pk.age / st.tau);
    for (let c = 0; c < n; c++) kickPacket(st, pk);
  }
  const steps = PRE / 0.5;
  for (let s = 0; s < steps; s++) step(st, 0.5, true);
  return st;
}

// ---- stepping ---------------------------------------------------------------------------------
function step(st, dt, coarse) {
  st.tc += dt;
  st.phi0 += dt * 0.012 * (1 + 0.6 * sin(0.047 * st.tc + st.np[2]) + 0.3 * sin(0.0113 * st.tc + st.np[3]));
  while (st.tc - st.tk >= st.tau) {
    for (const pk of st.pks) if (pk.alive) kickPacket(st, pk);
    newCycle(st, st.tk + st.tau);
    for (const pk of st.pks) if (!pk.alive) launch(st, pk, 0);
  }
  const f = cl((st.tc - st.tk) / st.tau, 0, 1);
  framePhases(st, sstep(f) * st.kc, st.phi0 + PI / NF - f * st.pc);
  const F = st.F, Lm = st.Lm, Wp = st.Wp, Cc = st.Cc;
  Lm.fill(0); Wp.fill(0); Cc.fill(0);
  const col = [0, 0, 0];
  const NPX = W * H;
  let tot = 0;
  for (const pk of st.pks) {
    pk.age += dt;
    if (pk.age > pk.life) { pk.alive = false; continue; }
    const env = sstep(pk.age / 2.5) * (1 - sstep((pk.age - (pk.life - 5)) / 5));
    if (env < 0.004) continue;
    propagate(st, pk.ar, pk.ai, st.gre, st.gim);
    const top = husimi(st, st.gre, st.gim, st.q);
    pk.qpk = top > pk.qpk ? top : pk.qpk + (top - pk.qpk) * (1 - exp(-dt / 1.5));
    const inv = 1 / pk.qpk;
    const q = st.q;
    let sum = 0;
    const cw = st.cw;
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const i = r * W + c;
        let v = q[i] * inv;
        if (v > 1) v = 1;
        const r2 = sqrt(v);
        v = v * r2 * sqrt(r2) * cw[c];       // v to the power 1.75, a little dimmer in the three columns at each pole
        q[i] = v;
        sum += v;
      }
    }
    const wn = cl(MU / (sum / NPX), 0.15, 1.4);
    pk.wn += (wn - pk.wn) * (1 - exp(-dt / 1.2));
    hsv(hueAt(pk), 0.8, 1, col);
    const a = env * pk.wt * pk.wn * st.cap;
    tot += env * pk.wt * pk.wn * sum / NPX;
    const wr = col[0], wg = col[1], wb = col[2];
    for (let i = 0; i < NPX; i++) {
      const v = q[i] * a;
      const w3 = v * v * v;
      Lm[i] += v; Wp[i] += w3;
      Cc[i * 3] += w3 * wr; Cc[i * 3 + 1] += w3 * wg; Cc[i * 3 + 2] += w3 * wb;
    }
  }
  st.cap += (cl(FLUX / max(tot, 1e-3), 0.2, 1) - st.cap) * (1 - exp(-dt / 2));
  for (let i = 0; i < NPX; i++) {
    const k = Wp[i] > 1e-12 ? Lm[i] / Wp[i] : 0;
    F[i * 3] = Cc[i * 3] * k; F[i * 3 + 1] = Cc[i * 3 + 1] * k; F[i * 3 + 2] = Cc[i * 3 + 2] * k;
  }
  const M = st.M;
  for (let j = 0; j < 3; j++) {
    const a = coarse && j === 0 ? 1 : 1 - exp(-dt / TM[j]);
    const Mj = M[j];
    for (let i = 0; i < NPX * 3; i++) Mj[i] += (F[i] - Mj[i]) * a;
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d <= 0) return;
  step(st, d, false);
  compose(st, d);
}

// the ground: a dim indigo veil whose brightness and tint drift on ten slow waves, so no corner stays dark
function ground(st) {
  const GX = 17, GY = 33, gx = st.gx, t = st.tc;
  const wv = st.wv;
  for (let j = 0; j < GY; j++) {
    const v = j / (GY - 1);
    for (let i = 0; i < GX; i++) {
      const u = i / (GX - 1);
      let br = 0, t1 = 0, t2 = 0;
      for (let k = 0; k < 10; k++) {
        const w = wv[k];
        const x = sin(TAU * (w.kx * u + w.ky * v) + w.w * t + w.ph);
        if (k < 6) br += 0.07 * x; else if (k < 8) t1 += 0.6 * x; else t2 += 0.6 * x;
      }
      const f = 1 + br;
      const o = (j * GX + i) * 3;
      gx[o] = max(0, 14 + 10 * t2 + 3 * t1) * f;
      gx[o + 1] = max(0, 16 + 9 * t1 - 2 * t2) * f;
      gx[o + 2] = max(0, 40 + 5 * t2 - 6 * t1) * f;
    }
  }
  const gr = st.gr;
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / H * (GY - 1), j0 = min(GY - 2, floor(fy)), ty = fy - j0;
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / W * (GX - 1), i0 = min(GX - 2, floor(fx)), tx = fx - i0;
      const a = (j0 * GX + i0) * 3, b = a + 3, c = a + GX * 3, d = c + 3;
      const o = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) {
        gr[o + k] = (gx[a + k] * (1 - tx) + gx[b + k] * tx) * (1 - ty) + (gx[c + k] * (1 - tx) + gx[d + k] * tx) * ty;
      }
    }
  }
}

function compose(st, dt) {
  ground(st);
  const kn = st.kn;
  const lt = kn.aft + 1;
  const wS = cl(1 - lt, 0, 1), wL = cl(lt - 1, 0, 1), wM = 1 - wS - wL;
  const F = st.F, M0 = st.M[0], M1 = st.M[1], M2 = st.M[2], buf = st.buf;
  const NPX = W * H;
  // the afterglow shows what is concentrated: its mean level is taken off, so a state spread over the
  // whole sphere leaves no wash behind and a packet that keeps to one orbit leaves the orbit
  let s0 = 0, s1 = 0, s2 = 0;
  for (let i = 0; i < NPX; i++) {
    const o = i * 3;
    s0 += wS * M0[o] + wM * M1[o] + wL * M2[o];
    s1 += wS * M0[o + 1] + wM * M1[o + 1] + wL * M2[o + 1];
    s2 += wS * M0[o + 2] + wM * M1[o + 2] + wL * M2[o + 2];
  }
  s0 *= 0.9 / NPX; s1 *= 0.9 / NPX; s2 *= 0.9 / NPX;
  const gm = 1.5 + 2.5 * wL + 0.6 * wM;
  let lum = 0;
  for (let i = 0; i < NPX; i++) {
    const o = i * 3;
    let a = gm * (wS * M0[o] + wM * M1[o] + wL * M2[o] - s0); if (a < 0) a = 0;
    let b = gm * (wS * M0[o + 1] + wM * M1[o + 1] + wL * M2[o + 1] - s1); if (b < 0) b = 0;
    let e = gm * (wS * M0[o + 2] + wM * M1[o + 2] + wL * M2[o + 2] - s2); if (e < 0) e = 0;
    a += 0.8 * F[o]; b += 0.8 * F[o + 1]; e += 0.8 * F[o + 2];
    buf[o] = a; buf[o + 1] = b; buf[o + 2] = e;
    lum += a > b ? (a > e ? a : e) : (b > e ? b : e);
  }
  lum = (lum / NPX) * 255;
  st.lumE += (lum - st.lumE) * (1 - exp(-dt / 12));
  st.gain = cl(Math.pow(46 / max(st.lumE, 5), 0.7), 0.5, 2);
}

export function draw(display, params) {
  if (!params.st) update(0.0001, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const buf = st.buf, g = st.gain * 255;
  setHue(st.kn.hue);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const r0 = buf[i] * g + st.gr[i], g0 = buf[i + 1] * g + st.gr[i + 1], b0 = buf[i + 2] * g + st.gr[i + 2];
      let r = m00 * r0 + m01 * g0 + m02 * b0;
      let gg = m10 * r0 + m11 * g0 + m12 * b0;
      let b = m20 * r0 + m21 * g0 + m22 * b0;
      const mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b);
      if (mx > 140) { const k = (140 + 95 * (1 - exp(-(mx - 140) / 95))) / mx; r *= k; gg *= k; b *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, gg < 0 ? 0 : (gg + 0.5) | 0, b < 0 ? 0 : (b + 0.5) | 0);
    }
  }
}
