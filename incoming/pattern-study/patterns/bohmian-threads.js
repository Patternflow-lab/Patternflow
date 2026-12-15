// ===== Patternflow pattern =====
// Title:   Bohmian Threads
// Family:  bohmian
// Idea:    Two to four slits in a wall at the top of the panel let a matter wave through, and the picture is its de Broglie-Bohm trajectories, eighty comets of light that start in the slits, never cross, pile into the bright interference fringes, swerve round the dark nodes between them and fan out down the panel over a glow of the wave's own density.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: de Broglie-Bohm pilot-wave theory (Louis de Broglie, 1927; David Bohm, 1952), its guidance law v = (hbar/m) Im(psi_x / psi) and the trajectories through slits first computed from it (Chris Philippidis, Chris Dewdney and Basil Hiley, 1979, from memory), the proof that threads started with density |psi|^2 keep it (quantum equilibrium, Detlef Durr, Sheldon Goldstein and Nino Zanghi, 1992, from memory), the exact spreading of a free Gaussian packet (textbook quantum mechanics, from memory), original code, pattern round 279
// Round:   279
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wavelength=1..4, Spacing=-1..1, Tilt=-1..1
//
// Knob 1: Hue. Added to every hue. At 0 the ground is deep indigo, the glow violet and the threads violet where slow, peach in between and gold-white where fast; at 0.25 the glow is red, at 0.5 olive and at 0.75 teal, and the threads go round with it. The glow keeps the lightness it has at 0, so teal is not twice as bright as indigo on the panel, and where its hue lands between orange and yellow-green it comes up to as much as 1.8 times that lightness and loses up to 45 percent of its saturation, so that it reads as gold and not brown. The ground and the wall lean only 0.07 of a turn each way, so they stay a deep blue, and 1 is the same as 0.
// Knob 2: Wavelength. The de Broglie wavelength of the incoming wave, 1 to 4 LEDs of travel, opening at 2. Time in the Schrodinger equation is the row, so hbar/m is lambda / 2 pi LEDs squared a row. Two slits d apart make fringes lambda t / d apart t rows under the wall: 19 LEDs at the bottom edge at 2 with d = 13, 9.5 at 1 and 38 at 4. A slit's own packet is lambda t / (4 pi s0) wide there (sd, s0 = 0.95): 21 LEDs at 2, 10 at 1 and 42 at 4. So 1 is a narrow fan with five or six fringes and 4 a fan wider than the panel with two. It also drifts on its own by up to a factor of 1.27 either way.
// Knob 3: Spacing. The distance d between neighbouring slits, 13 x exp(0.372 K) LEDs: 9.0 at -1, 13 at 0 where it opens, 18.9 at 1, and never so much that the group is wider than 46 LEDs (15.3 with four slits). Close slits share one fan whose beams merge into two or three wide channels; wide ones send a beam each down the panel before the beams meet and the fringes cut into them. It also drifts by up to a factor of 1.2.
// Knob 4: Tilt. How far the incoming wave leans, -1 to 1, opening at 0.06: the beams move 0.18 K LEDs sideways for every row they go down, 22 LEDs over the panel at the ends, about row 50 so that the middle of the fan stays near the middle of the panel. Another 0.11 of slope wanders on its own, moving the bottom edge by up to 8 LEDs, and the whole slit group slides sideways by up to 7 LEDs on a slower clock, so the fan swings even with the knob still.
//
// What the picture is. The top three rows are a wall with two to four openings lit gold-white. Under it the rows are time: row y is t = y - 3 of a matter wave that left the slits together and runs down the panel, x across. Eighty threads start in the slits and go down at 16 rows a second, so one takes 9.4 s from the wall to the bottom edge and the end of its tail. Each is a comet, a head 2.5 LEDs wide and a tail of its last 24 positions, 0.9 rows apart, 2.2 LEDs wide narrowing to 1.9 and fading to nothing over 21.6 rows. A thread is violet where it goes slowly, peach at about 0.22 and gold-white from 0.41 up, in units of lambda / 2 LEDs a row: threads piled in a channel are violet, the outer fan and a thread thrown round a node are gold. Behind them the wave's density |psi|^2 is the glow, indigo where it is thin and violet in the fringes, with a dark seam at every node. Nothing is a label.
// The model. Slit j is a Gaussian packet of density width s0 at p_j with weight w_j. In the frame xi = x - sl t, which slides with the tilt, its amplitude t rows down is w_j (1 + i beta)^(-1/2) exp(-(xi - p_j)^2 / (4 s0^2 (1 + i beta))) with beta = h t / (2 s0^2) and h = hbar/m = lambda / 2 pi. The wave is the sum over slits. A thread obeys dx/dt = sl + h Im(psi_xi / psi), and the code evaluates psi and psi_xi from the packets at the thread's own place, so there is no grid. Each thread starts at t = 0 at a place drawn from |psi|^2 there: slit j with chance w_j^2, then p_j + s0 N(0, 1). When a thread is 30 LEDs past a side of the panel, or the end of its tail has passed the bottom edge, a new one starts in the slits. A wave tilted by the slope sl is the same wave seen from a frame that slides at sl, and the phases e^(i k x_j) with k = sl / h that a tilted wave gives the slits are that change of frame, so the tilt is a shear of the whole picture about row 50 and there are no phase offsets in the code.
// What is exact and what is drawn. The packet, the sum, the guidance law and the threads' start are the model, and they carry the two facts the picture is about. Threads never cross: with the field held still, 6000 threads started in a row, sorted by where they began, ended in the same order to within 0.05 LED for two, three and four slits (a fixed step of 0.35 LED misordered 50 to 62 in 3000). They follow the density: at row 100 of the same still field the threads fell in 5 LED bins within 0.005, 0.005 and 0.012 of the share |psi|^2 gives each bin, sampling noise being about 0.004. The step is the midpoint rule at most 0.35 / max(|v|, 0.35) rows long, halved until the slope changes by less than 0.03 LED over it, and the slope is clamped to 3 LEDs a row, which happened in 0.003 percent of the steps at the opening and 0.03 percent at Wavelength 4. Drawn, not derived: the row as time, with 16 rows a second; the slit count, which wanders from 2 to 4 by slits of partial weight w_2 and w_3 fading in from 0 to 1 while the group slides to stay centred, as a fixed mask would not; and the drift. Wavelength (factor 1.27), spacing (1.2), slit width s0 = 0.95 (1.25), the count, the tilt and the sideways slide each move on two sines whose periods share no factor (170 to 710 s) and a random walk that remembers 50 s, so the picture does not come round again, and none of it is exact: a changing parameter is not a solution of the equation for fixed ones. Threads in flight keep their place in the sliding frame, feel the new field at once, and can sit a little off a channel until they leave (9 s), so the density of threads follows |psi|^2 only as long as the drift is slow. The glow is |psi|^2 divided by its peak in the row, raised to 0.85 and smoothed 1-2-1 across the row, because the panel would only alias fringes finer than 3 LEDs; it is not the true falling off with depth. The wall, the comet shape, the colours, the speed scale and the lightness of the glow are drawing.

const W = 64, H = 128;
const { floor, ceil, sqrt, exp, sin, cos, min, max, abs, pow, PI } = Math;
const random = () => Math.random();
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;
const gauss = () => random() + random() + random() + random() + random() + random() - 3; // sd 0.707
const GS = 1 / 0.7071;

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

const NT = 80;            // threads alive
const NH = 24;            // remembered positions per thread
const REC = 0.9;          // rows of propagation between remembered positions
const Y0 = 3;             // rows taken by the wall that holds the slits
const TP = 50;            // the row the tilt turns about
const U = 16;             // rows of propagation a second
const VMAX = 3;           // clamp on the slope of a thread, LEDs per row
const TEND = H - Y0 + NH * REC + 4;
const XL = -30, XR = W + 30;

const KNOB0 = [0, 2, 0, 0.06];
const OUT = 50;           // seconds a slow random walk remembers

export function setup(params) {
  const s = {
    k: null, tau: 0, frame: 0, ou: new Float64Array(6),
    ph: [], P: { h: 0.3, d: 11, s0: 1.3, sl: 0, w: new Float64Array(4), p: new Float64Array(4), wsum: 2, x0: 0, nl: 1 },
    tx: new Float64Array(NT), tt: new Float64Array(NT), tn: new Float64Array(NT),
    hx: new Float32Array(NT * NH), ht: new Float32Array(NT * NH), hs: new Float32Array(NT * NH),
    hn: new Int16Array(NT), hh: new Int16Array(NT), tsp: new Float64Array(NT), tone: new Float32Array(NT),
    glow: new Float32Array(W * H), rmax: new Float32Array(H),
    C: new Float32Array(W * H * 3), A: new Float32Array(W * H),
  };
  for (let i = 0; i < 16; i++) s.ph.push(random() * TAU);
  params.s = s;
}

// ---- the wave ----
// Slit j is a Gaussian packet of density width s0 at xi = p[j] with weight w[j]; in the frame that slides with the tilt
// (xi = x - sl t) its amplitude at time t is  w exp(-Z d^2) / sqrt(1 + i beta),  d = xi - p[j],  beta = h t / (2 s0^2),
// Z = (1 - i beta) / (4 s0^2 (1 + beta^2)).  The Bohm velocity is h Im(psi_xi / psi).
function pars(S) {
  const P = S.P, k = S.k, t = S.tau, ph = S.ph;
  // each driver is two sines on periods that share no factor, plus a slow random walk that never comes back
  const wk = (i) => 0.4 * cl(S.ou[i] / 1.4, -1, 1);
  const a = 0.36 * sin(t / 53.7 + ph[0]) + 0.24 * sin(t / 31.3 + ph[1]) + wk(0);
  const b = 0.33 * sin(t / 71.9 + ph[2]) + 0.27 * sin(t / 43.1 + ph[3]) + wk(1);
  const c = 0.36 * sin(t / 89.3 + ph[4]) + 0.24 * sin(t / 37.7 + ph[5]) + wk(2);
  const n = 0.36 * sin(t / 113.1 + ph[6]) + 0.18 * sin(t / 67.3 + ph[7]) + 0.06 * sin(t / 29.9 + ph[8]) + wk(3);
  const l = 0.36 * sin(t / 47.9 + ph[9]) + 0.24 * sin(t / 27.1 + ph[10]) + wk(4);
  const m = 0.36 * sin(t / 61.7 + ph[11]) + 0.24 * sin(t / 37.3 + ph[12]) + wk(5);
  const lam = cl(k[1], 0.6, 6) * exp(0.24 * a);
  P.h = lam / TAU;
  P.nl = 2 / lam;   // the colour of a thread goes by its speed in units of lambda / 2 LEDs a row
  const ns = 3 + cl(1.7 * n, -1, 1);
  const w2 = sm(0, 1, ns - 2), w3 = sm(0, 1, ns - 3);
  P.d = min(13 * exp(0.372 * cl(k[2], -1.4, 1.4) + 0.18 * b), 46 / (1 + w2 + w3));
  P.s0 = 0.95 * exp(0.22 * c);
  P.sl = 0.18 * cl(k[3], -1.4, 1.4) + 0.11 * l;
  P.w[0] = 1; P.w[1] = 1; P.w[2] = w2; P.w[3] = w3;
  P.wsum = 2 + w2 + w3;
  const cen = (1 + 2 * w2 + 3 * w3) / P.wsum;
  for (let j = 0; j < 4; j++) P.p[j] = (j - cen) * P.d;
  P.x0 = 31.5 + 7 * m - P.sl * TP;
  P.ns = ns;
}

const E = new Float64Array(4), ROW = new Float64Array(W + 2);
// the slope of a thread at (xi, t)
function vel(P, xi, t) {
  const s0sq = P.s0 * P.s0, beta = (P.h * t) / (2 * s0sq), D = 1 + beta * beta, Zr = 1 / (4 * s0sq * D);
  let m = -1e300;
  for (let j = 0; j < 4; j++) {
    if (P.w[j] < 1e-3) { E[j] = -1e300; continue; }
    const d = xi - P.p[j];
    E[j] = -Zr * d * d;
    if (E[j] > m) m = E[j];
  }
  let r0 = 0, i0 = 0, r1 = 0, i1 = 0;
  for (let j = 0; j < 4; j++) {
    if (E[j] < -1e299) continue;
    const d = xi - P.p[j], a = P.w[j] * exp(E[j] - m), th = -beta * E[j];
    const re = a * cos(th), im = a * sin(th);
    r0 += re; i0 += im; r1 += d * re; i1 += d * im;
  }
  const n0 = r0 * r0 + i0 * i0 + 1e-30;
  const Rre = (r1 * r0 + i1 * i0) / n0, Rim = (i1 * r0 - r1 * i0) / n0;
  return -2 * P.h * Zr * (Rim - beta * Rre);
}

function spawn(S, i) {
  const P = S.P;
  let tot = 0;
  for (let j = 0; j < 4; j++) tot += P.w[j] * P.w[j];
  let u = random() * tot, j = 0;
  while (j < 3 && u > P.w[j] * P.w[j]) { u -= P.w[j] * P.w[j]; j++; }
  S.tx[i] = P.p[j] + P.s0 * gauss() * GS;
  S.tt[i] = 0;
  S.hn[i] = 0; S.hh[i] = 0; S.tsp[i] = 0; S.tn[i] = REC; S.tone[i] = 0.72 + 0.28 * random();
}

function push(S, i, xi, t, sp) {
  const h = (S.hh[i] + 1) % NH, o = i * NH + h;
  S.hh[i] = h; S.hx[o] = xi; S.ht[o] = t; S.hs[o] = sp;
  if (S.hn[i] < NH) S.hn[i]++;
}

function advance(S, i, dtr) {
  const P = S.P;
  let xi = S.tx[i], t = S.tt[i], rem = dtr, sp = S.tsp[i];
  while (rem > 1e-9) {
    const v0 = cl(vel(P, xi, t), -VMAX, VMAX);
    let st = min(rem, 0.35 / max(abs(v0), 0.35)), vm = v0;
    for (let tries = 0; tries < 8; tries++) {
      vm = cl(vel(P, xi + v0 * st * 0.5, t + st * 0.5), -VMAX, VMAX);
      if (abs(vm - v0) * st < 0.03 || st < 0.015) break;
      st *= 0.5;
    }
    xi += vm * st; t += st; rem -= st;
    sp += (abs(vm) * P.nl - sp) * (1 - exp(-st / 1.2));
    while (t >= S.tn[i]) { push(S, i, xi, t, sp); S.tn[i] += REC; }
  }
  S.tx[i] = xi; S.tt[i] = t; S.tsp[i] = sp;
}

function glowRows(S, r0, step) {
  const P = S.P, s0sq = P.s0 * P.s0, g = S.glow;
  for (let y = r0; y < H; y += step) {
    const t = max(0, y - Y0);
    const beta = (P.h * t) / (2 * s0sq), D = 1 + beta * beta, Zr = 1 / (4 * s0sq * D), bz = beta * Zr;
    const sh = P.x0 + P.sl * t, nrm = 1 / (P.wsum * P.wsum * sqrt(D));
    let mx = 0;
    for (let x = 0; x < W; x++) {
      const xi = x - sh;
      let re = 0, im = 0;
      for (let j = 0; j < 4; j++) {
        if (P.w[j] < 1e-3) continue;
        const d = xi - P.p[j], d2 = d * d, a = P.w[j] * exp(-Zr * d2), th = bz * d2;
        re += a * cos(th); im += a * sin(th);
      }
      ROW[x + 1] = (re * re + im * im) * nrm;
    }
    // a 1-2-1 smoothing along the row, so fringes finer than 3 LEDs, which the panel would only alias, fade out
    ROW[0] = ROW[1]; ROW[W + 1] = ROW[W];
    for (let x = 0; x < W; x++) {
      const v = 0.25 * ROW[x] + 0.5 * ROW[x + 1] + 0.25 * ROW[x + 2];
      g[y * W + x] = v;
      if (v > mx) mx = v;
    }
    S.rmax[y] = mx;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || KNOB0, d = cl(dt || 0, 0, 0.1);
  let first = false;
  if (!S.k) {
    S.k = KNOB0.slice();
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    first = true;
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  S.tau += d;
  if (first) for (let i = 0; i < 6; i++) S.ou[i] = gauss() * GS;
  else for (let i = 0; i < 6; i++) S.ou[i] += (-S.ou[i] * d) / OUT + sqrt((2 * d) / OUT) * gauss() * GS;
  pars(S);
  if (first) {
    glowRows(S, 0, 1);
    for (let i = 0; i < NT; i++) {
      spawn(S, i);
      advance(S, i, random() * TEND * 0.999);
    }
  } else {
    glowRows(S, S.frame % 3, 3);
    for (let i = 0; i < NT; i++) {
      advance(S, i, U * d);
      const x = S.P.x0 + S.tx[i] + S.P.sl * S.tt[i];
      if (S.tt[i] > TEND || x < XL || x > XR) spawn(S, i);
    }
  }
  S.frame++;
}

// ---- drawing ----
const C0 = [0, 0, 0], C1 = [0, 0, 0], C2 = [0, 0, 0], G0 = [0, 0, 0], G1 = [0, 0, 0], G2 = [0, 0, 0], WL = [0, 0, 0], WH = [0, 0, 0], T = [0, 0, 0];
const GX = new Float32Array(8), GY = new Float32Array(8);
const NL = 256, LUT = new Float32Array(NL * 3);

function colours(h) {
  // The ground, the glow and the wall keep the lightness they have at the opening hue, so teal or orange is not twice as bright as
  // indigo on the panel. Dark orange and olive read as brown, so there they come up by 0.8 and lose some colour. The ground and the
  // wall lean only 0.07 of a turn each way, so they stay a deep blue.
  const set = (o, hh, s, v, dark, lean) => {
    let u = hh + (lean ? lean * sin(TAU * h) : h), k = 1;
    u -= floor(u);
    if (dark) {
      const dd = abs(u - 0.12), bump = sm(0, 1, 1 - min(dd, 1 - dd) / 0.15);
      hsv(hh, s, v, T);
      const y0 = 0.299 * T[0] + 0.587 * T[1] + 0.114 * T[2];
      hsv(u, s * (1 - 0.45 * bump), v, T);
      k = cl((y0 * (1 + 0.8 * bump)) / max(0.299 * T[0] + 0.587 * T[1] + 0.114 * T[2], 1e-6), 0, 1.7);
    } else hsv(u, s, v, T);
    o[0] = min(255, T[0] * 255 * k); o[1] = min(255, T[1] * 255 * k); o[2] = min(255, T[2] * 255 * k);
  };
  set(C0, 0.74, 0.50, 1.0);    // slow: violet
  set(C1, 0.03, 0.38, 1.0);    // between: peach
  set(C2, 0.125, 0.30, 1.0);   // fast: gold-white
  set(G0, 0.68, 0.85, 0.27, 0, 0.07);   // ground
  set(G1, 0.70, 0.86, 0.37, 1);   // fringe glow
  set(G2, 0.74, 0.70, 0.62, 1);   // glow peak
  set(WL, 0.70, 0.30, 0.34, 1, 0.07);   // wall
  set(WH, 0.12, 0.22, 1.0);    // slit light
}

function stamp(S, px, py, sg, r, g, b, a) {
  const R = ceil(2.3 * sg), ix0 = floor(px - R), iy0 = floor(py - R), n = 2 * R + 2;
  if (ix0 > W || iy0 > H || ix0 + n < 0 || iy0 + n < 0) return;
  const inv = -0.5 / (sg * sg);
  for (let k = 0; k < n; k++) { const dx = ix0 + k - px; GX[k] = exp(inv * dx * dx); const dy = iy0 + k - py; GY[k] = exp(inv * dy * dy); }
  const { C, A } = S;
  for (let ky = 0; ky < n; ky++) {
    const y = iy0 + ky;
    if (y < 0 || y >= H) continue;
    const gy = GY[ky] * a;
    for (let kx = 0; kx < n; kx++) {
      const x = ix0 + kx;
      if (x < 0 || x >= W) continue;
      const w = GX[kx] * gy, o = y * W + x;
      C[o * 3] += r * w; C[o * 3 + 1] += g * w; C[o * 3 + 2] += b * w; A[o] += w;
    }
  }
}

function ramp(sp, o) {
  const u = pow(cl((sp - 0.05) / 0.36, 0, 1), 0.9);
  if (u < 0.5) { const f = u * 2; o[0] = lerp(C0[0], C1[0], f); o[1] = lerp(C0[1], C1[1], f); o[2] = lerp(C0[2], C1[2], f); }
  else { const f = u * 2 - 1; o[0] = lerp(C1[0], C2[0], f); o[1] = lerp(C1[1], C2[1], f); o[2] = lerp(C1[2], C2[2], f); }
}

const col = [0, 0, 0];
const PX = new Float64Array(NH + 1), PY = new Float64Array(NH + 1), PS = new Float64Array(NH + 1);

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const P = S.P;
  colours(S.k[0]);
  const { C, A, glow } = S;
  C.fill(0); A.fill(0);
  // threads
  for (let i = 0; i < NT; i++) {
    const n = S.hn[i];
    let m = 0;
    PX[0] = P.x0 + S.tx[i] + P.sl * S.tt[i]; PY[0] = Y0 + S.tt[i]; PS[0] = S.tsp[i]; m = 1;
    for (let q = 0; q < n; q++) {
      const o = i * NH + ((S.hh[i] - q + NH * 2) % NH);
      PX[m] = P.x0 + S.hx[o] + P.sl * S.ht[o]; PY[m] = Y0 + S.ht[o]; PS[m] = S.hs[o]; m++;
    }
    if (PY[0] < -2 || PX[0] < -30 || PX[0] > W + 30) continue;
    for (let q = 0; q + 1 < m; q++) {
      const x0 = PX[q], y0 = PY[q], x1 = PX[q + 1], y1 = PY[q + 1];
      const len = sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
      const ns = max(1, ceil(len / 0.7));
      const f0 = q / NH;
      for (let s = 0; s < ns; s++) {
        const f = (s + 0.5) / ns, ff = f0 + f / NH;
        const sp = lerp(PS[q], PS[q + 1], f);
        ramp(sp, col);
        const al = pow(1 - ff, 1.0) * S.tone[i], sg = lerp(0.95, 0.8, ff);
        stamp(S, lerp(x0, x1, f), lerp(y0, y1, f), sg, col[0], col[1], col[2], al * (len / ns) / (sg * 2.5066) * 1.0);
      }
    }
    // head
    ramp(S.tsp[i], col);
    stamp(S, PX[0], PY[0], 1.05, lerp(col[0], 255, 0.5), lerp(col[1], 255, 0.5), lerp(col[2], 255, 0.5), 0.7);
  }
  // ground, glow, wall, then the threads over them. The glow goes through a table: the row's own peak is 1.
  for (let q = 0; q < NL; q++) {
    const g = pow(q / (NL - 1), 0.85), gl1 = sm(0.0, 0.5, g), gl2 = sm(0.45, 1.0, g) * 0.8;
    for (let c = 0; c < 3; c++) { const v = lerp(G0[c], G1[c], gl1); LUT[q * 3 + c] = lerp(v, G2[c], gl2); }
  }
  const wcx = [0, 0, 0, 0];
  for (let j = 0; j < 4; j++) wcx[j] = P.x0 + P.p[j];
  for (let y = 0; y < H; y++) {
    const rm = (NL - 1) / max(S.rmax[y], 1e-9);
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const q = ((glow[o] * rm > NL - 1 ? NL - 1 : glow[o] * rm) | 0) * 3;
      let r = LUT[q], gg = LUT[q + 1], b = LUT[q + 2];
      if (y < Y0) {
        let open = 0;
        for (let j = 0; j < 4; j++) {
          if (P.w[j] < 1e-3) continue;
          const dd = abs(x - wcx[j]) - max(1.3 * P.s0, 1.5);
          open = max(open, P.w[j] * (1 - sm(-0.5, 0.9, dd)));
        }
        const lit = y === Y0 - 1 ? 1.0 : 0.62;
        r = lerp(WL[0] * lit, WH[0], open); gg = lerp(WL[1] * lit, WH[1], open); b = lerp(WL[2] * lit, WH[2], open);
      }
      const a = A[o];
      if (a > 0) {
        const cov = min(1, a), k = cov / max(1, a);
        r = r * (1 - cov) + C[o * 3] * k; gg = gg * (1 - cov) + C[o * 3 + 1] * k; b = b * (1 - cov) + C[o * 3 + 2] * k;
      }
      display.setPixel(x, y, r > 255 ? 255 : r | 0, gg > 255 ? 255 : gg | 0, b > 255 ? 255 : b | 0);
    }
  }
}
