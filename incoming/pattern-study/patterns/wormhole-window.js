// ===== Patternflow pattern =====
// Title:   Wormhole Window
// Family:  wormhole
// Idea:    A traversable Ellis wormhole hangs in a warm dusk sky, ray traced for every LED, so a round window opens onto a second, cold sky of mint and violet aurora curtains and a pale moon, while the dusk sky around it is bent and echoed against the rim, where the images of both skies pile up into a thin white-gold ring, and the whole hole drifts down the tall panel, breathing, as the two skies turn on clocks that never meet.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Ellis drainhole (Homer Ellis, 1973; Kirill Bronnikov, 1973), the simplest traversable wormhole, ds^2 = -dt^2 + dl^2 + (l^2 + a^2) dOmega^2; every ray is followed in closed form through complete elliptic integrals (the half sweep from its closest approach is b K(b/a) for an impact parameter b below the throat radius a and K(a/b) above it) plus a five-point quadrature for the stretch between camera and infinity, checked against a numerical integration of the geodesic equations; pattern round 280
// Round:   280
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drift=0.6..3, Throat=-1..1, Sky=0..1
//
// Knob 1: Hue. Turns both skies round the colour wheel together: at 0 the dusk is apricot and rose and the far sky mint and violet, at 0.25 the dusk is lime and the far sky magenta, at 0.5 the dusk is teal and the far sky amber, at 0.75 the dusk is violet and the far sky green, and 1 is 0 again; the white-gold ring turns with them.
// Knob 2: Drift. How fast everything wanders: at 2 the hole drifts some 20 LEDs up and down over about half a minute and the sky turns once round in a little over a minute while the clouds and curtains come and go over 15 to 40 seconds, at 0.6 it is under a third of that, at 3 half as fast again.
// Knob 3: Throat. How big the window is: at -1 its rim is 6.5 degrees from the throat's centre, 23 LEDs across, at 0 it is 12 degrees, 43 LEDs across, and at 1 it is 17.5 degrees and about as wide as the 64 LED panel, and it breathes by about a sixth either side at every setting.
// Knob 4: Sky. How busy the skies are: at 0 the dusk has cloud bands about 36 degrees apart and the far sky has curtains over a third of it in five rays, at 1 the bands are 18 degrees apart, thicker, and the curtains take most of the far sky in twenty rays.

const W = 64, H = 128;
const { sqrt, sin, cos, exp, atan2, asin, acos, floor, abs, PI } = Math;
const F = 100; // pixels per unit of tan(angle): the panel is about 37 degrees wide and 65 tall
const TAU2 = 2 * PI;


// Five Gauss-Legendre points on 0..1.
const GX = [0.046910077, 0.2307653449, 0.5, 0.7692346551, 0.953089923];
const GW = [0.1184634425, 0.2393143352, 0.2844444444, 0.2393143352, 0.1184634425];

// Rates of the cloud and curtain phases, radians per second of drift time: periods of about 15 to 55 seconds.
const PHR = [
  0.1562, 0.2486, 0.345, 0.196, 0.288, 0.1166, 0.2134, 0.3058, 0.3982, 0.1386, 0.2398, 0.3278,
  0.1298, 0.2794, 0.3806, 0.1474, 0.2222, 0.3322, 0.1606, 0.2222, 0.3674, 0.1474, 0.2574, 0.3586,
];
const NP1 = 14, NP2 = 4, NP = NP1 + NP2; // puffs of cloud in the dusk, knots of light in the far sky
const WSEED = 12; // which run of random wander the piece takes
const frac = (x) => x - floor(x);
const hash3 = (a, b, c) => frac(sin(a * 127.1 + b * 311.7 + c * 74.7 + 7.3) * 43758.5453);
// A smooth wander: a Catmull-Rom curve through fresh random values in -1..1 at nodes P seconds apart.
// It never comes round, because every node is new.
function wp(t, P, seed) {
  const u = t / P, n = floor(u), f = u - n;
  const sd = seed + WSEED * 13.7;
  const p0 = hash3(n - 1, sd, 1) * 2 - 1, p1 = hash3(n, sd, 1) * 2 - 1, p2 = hash3(n + 1, sd, 1) * 2 - 1, p3 = hash3(n + 2, sd, 1) * 2 - 1;
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
}

const smooth = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

// Complete elliptic integral of the first kind K(k) by the arithmetic-geometric mean.
function ellipK(k) {
  let a = 1, b = sqrt(Math.max(1e-10, 1 - k * k));
  for (let i = 0; i < 8; i++) {
    const an = 0.5 * (a + b);
    b = sqrt(a * b);
    a = an;
  }
  return PI / (2 * a);
}

// How far round the throat a ray has gone when it reaches infinity, from a camera at
// u = D/a throat radii. Written in units of the throat radius, b is beta = b/a.
//   psi = 2 Phi(beta) - T(beta, u)
// Phi is the half sweep from the closest approach out to infinity. T is the
// stretch of it that lies beyond the camera.
function sweep(beta, u) {
  const phi = beta < 1 ? beta * ellipK(beta) : ellipK(1 / beta);
  const k = 1 - beta * beta;
  let tail = 0;
  for (let i = 0; i < 5; i++) {
    const s2 = GX[i] * GX[i];
    tail += (GW[i] * beta * u) / (sqrt(u * u + s2) * sqrt(u * u + s2 * k));
  }
  return 2 * phi - tail;
}

export function setup(params) {
  params.s = {
    t: 0, tau: 0,
    hue: 0, drift: 2, throat: 0, sky: 0.06,
    r: new Float32Array(W * H * 3),
    rot: new Float32Array(9), mh: new Float32Array(9),
    ph: new Float32Array(24),
    sun: new Float32Array(4 * 6), moon: new Float32Array(4),
    out: new Float32Array(3), a1: new Float32Array(3), a2: new Float32Array(3),
    f: new Float32Array(16),
    bm: new Float32Array(21), pc: new Float32Array(NP * 3), pw: new Float32Array(NP), pr: new Float32Array(NP), pk: new Float32Array(NP),
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  dt = dt > 0.1 ? 0.1 : dt < 0 ? 0 : dt || 0;
  S.t += dt;
  S.hue = k[0];
  S.drift = k[1];
  S.throat = k[2];
  S.sky = k[3];
  S.tau += (dt * S.drift) / 2;
}

// ---- the dusk sky ---------------------------------------------------------
// colour stops over elevation: sea violet, hot coral at the water line, apricot, rose, violet, dusk blue
const DE = [-0.6, -0.12, 0.0, 0.14, 0.38, 0.75, 1.25, 1.7];
const DC = [
  [0.36, 0.1, 0.36], [0.78, 0.26, 0.4], [1.0, 0.4, 0.28], [1.0, 0.7, 0.34],
  [0.96, 0.4, 0.5], [0.56, 0.2, 0.64], [0.14, 0.16, 0.54], [0.06, 0.08, 0.34],
];
function dusk(nx, ny, nz, S, out) {
  const el = asin(ny < -1 ? -1 : ny > 1 ? 1 : ny), az = atan2(nx, nz);
  const ph = S.ph, f = S.f;
  const kb = f[0], wa = f[1];
  const warp = wa * (0.5 * sin(2 * az + ph[0]) + 0.35 * sin(3 * az + 1.7 + ph[1]) + 0.2 * sin(5 * az + 0.4 + ph[2]));
  const e2 = el + warp;
  const eg = el + f[4];
  let i = 0;
  while (i < DE.length - 2 && eg > DE[i + 1]) i++;
  const q = smooth(DE[i], DE[i + 1], eg);
  let r = DC[i][0] + (DC[i + 1][0] - DC[i][0]) * q, g = DC[i][1] + (DC[i + 1][1] - DC[i][1]) * q, bl = DC[i][2] + (DC[i + 1][2] - DC[i][2]) * q;
  // cloud bands: long along the horizon, lit from beneath by the suns
  const ca = kb * e2 + 0.7 * sin(az * 3 + ph[3]);
  const cb = sin(ca);
  // each band of cloud has its own mood: thick, thin or nearly gone, changing on its own clock
  let bi = floor((ca + 0.5 * PI) / TAU2) + 10;
  bi = bi < 0 ? 0 : bi > 20 ? 20 : bi;
  const dens = smooth(-0.15, 0.55, cb) * (0.45 + 0.55 * smooth(-0.8, 0.4, sin(2 * az + ph[4]) + 0.6 * sin(5 * az + ph[5]))) * f[7] * S.bm[bi];
  const lit = 0.5 + 0.5 * cos(ca - 0.6);
  const glow = 0.4 + 0.6 * (1 - smooth(0.0, 0.9, abs(eg)));
  const cr = 0.26 + (1.0 - 0.26) * lit * glow, cg = 0.08 + (0.82 - 0.08) * lit * glow, cbb = 0.4 + (0.42 - 0.4) * lit;
  r += (cr - r) * dens * 0.9; g += (cg - g) * dens * 0.9; bl += (cbb - bl) * dens * 0.9;
  // puffs of cloud
  const pc = S.pc, pw = S.pw, pr = S.pr, pk = S.pk;
  for (let k = 0; k < NP1; k++) {
    const rr = pr[k];
    const cd = nx * pc[k * 3] + ny * pc[k * 3 + 1] + nz * pc[k * 3 + 2];
    if (cd < 1 - 3.6 * 0.5 * rr * rr) continue;
    const w = exp(-(1 - cd) / (0.5 * rr * rr)) * pw[k] * f[7];
    const hot = pk[k] < 0.55;
    const tr = hot ? 1.0 : 0.24, tg = hot ? 0.8 : 0.06, tb = hot ? 0.42 : 0.4;
    r += (tr - r) * w; g += (tg - g) * w; bl += (tb - bl) * w;
  }
  // suns
  const sn = S.sun;
  for (let k = 0; k < 4; k++) {
    const o = k * 6;
    const cd = nx * sn[o] + ny * sn[o + 1] + nz * sn[o + 2];
    const qq = 1 - cd, rr = sn[o + 3];
    const core = exp(-qq / (0.5 * rr * rr)), halo = exp(-qq / (0.5 * 12 * rr * rr)) * 0.6;
    const s = sn[o + 4] * f[5];
    r += s * (core * 1.0 + halo * 0.95);
    g += s * (core * 0.95 + halo * 0.72);
    bl += s * (core * 0.7 + halo * 0.34);
  }
  out[0] = r * 0.85; out[1] = g * 0.85; out[2] = bl * 0.85;
}

// ---- the far sky ----------------------------------------------------------
function aurora(nx, ny, nz, S, out) {
  let el = asin(ny < -1 ? -1 : ny > 1 ? 1 : ny);
  const az = atan2(nx, nz);
  const ph = S.ph, f = S.f;
  const nst = f[2], thr = f[3];
  // below the horizon a still lake gives back the curtains, dimmer
  const lake = el < 0 ? 0.5 : 1;
  if (el < 0) el = -el * 0.9;
  const t0 = smooth(-0.1, 1.2, el);
  // a cold haze: teal low, violet high, drifting
  const haze = 0.5 + 0.5 * sin(2 * az + ph[16] + 1.3 * sin(az * 2 + ph[17]));
  let r = 0.012 + 0.04 * t0 * haze, g = 0.03 + 0.05 * (1 - t0) * haze, b = 0.08 + 0.1 * t0;
  for (let i = 0; i < 3; i++) {
    const hb = 0.1 + 0.26 * i + 0.14 * sin((2 + i) * az + ph[6 + i]) + 0.07 * sin((5 + 2 * i) * az + ph[9 + i]);
    const u = el - hb;
    const occ = smooth(thr - 0.35, thr + 0.5, sin((1 + i) * az + ph[12 + i]) + 0.6 * sin(3 * az + ph[15 + i] + i));
    if (occ < 0.004) continue;
    const L = 0.32 + 0.12 * i;
    const prof = smooth(-0.03, 0.05, u) * (u > 0 ? exp(-u / L) : 1);
    const st = 0.6 + 0.4 * sin(nst * az + 2.2 * sin(az * 2 + ph[18 + i]) + ph[21 + i]);
    const v = occ * prof * st * (1.75 - 0.3 * i) * lake * f[6];
    const uu = u < 0 ? 0 : u > 0.8 ? 1 : u / 0.8;
    // mint at the bottom edge, teal, violet high up
    let cr, cg, cb;
    if (uu < 0.4) {
      const q = uu / 0.4;
      cr = 0.3 + (0.08 - 0.3) * q; cg = 1.0 + (0.74 - 1.0) * q; cb = 0.66 + (0.92 - 0.66) * q;
    } else {
      const q = (uu - 0.4) / 0.6;
      cr = 0.08 + (0.62 - 0.08) * q; cg = 0.74 + (0.2 - 0.74) * q; cb = 0.92 + (0.98 - 0.92) * q;
    }
    r += cr * v; g += cg * v; b += cb * v;
  }
  // knots of light riding the curtains
  const pc = S.pc, pw = S.pw, pr = S.pr, pk = S.pk;
  for (let k = NP1; k < NP; k++) {
    const rr = pr[k];
    const cd = nx * pc[k * 3] + ny * pc[k * 3 + 1] + nz * pc[k * 3 + 2];
    if (cd < 1 - 3.6 * 0.5 * rr * rr) continue;
    const w = exp(-(1 - cd) / (0.5 * rr * rr)) * pw[k] * f[6] * 1.3;
    const c = pk[k];
    if (c < 0.4) { r += 0.3 * w; g += 1.0 * w; b += 0.66 * w; }
    else if (c < 0.75) { r += 0.55 * w; g += 0.25 * w; b += 1.0 * w; }
    else { r += 0.1 * w; g += 0.85 * w; b += 0.95 * w; }
  }
  // the moon
  const m = S.moon;
  const cd = nx * m[0] + ny * m[1] + nz * m[2];
  const ang = acos(cd > 1 ? 1 : cd < -1 ? -1 : cd);
  const disc = 1 - smooth(m[3] - 0.012, m[3] + 0.012, ang), halo = exp(-(ang * ang) / (2 * 0.2 * 0.2)) * 0.4;
  r += 0.82 * disc + 0.5 * halo; g += 0.94 * disc + 0.62 * halo; b += 1.0 * disc + 0.8 * halo;
  out[0] = r; out[1] = g; out[2] = b;
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const tau = S.tau, t = S.t;
  const { r: buf, rot, mh, ph, sun, moon, out, f } = S;

  // the phases of the skies, each on a clock of its own
  for (let i = 0; i < 24; i++) ph[i] = i * 1.37 + PHR[i] * tau;
  f[0] = 10 + 10 * S.sky; // cloud band frequency, rad^-1
  f[1] = 0.08 + 0.24 * S.sky; // how the bands wander
  f[2] = Math.round(5 + 15 * S.sky); // curtain rays round the sky, a whole number so the sky has no seam
  f[3] = 0.3 - 0.6 * S.sky; // how much of the sky the curtains take
  // how deep into dusk the evening is: the glow slides up and down the sky over minutes
  const tw = 0.5 + 0.32 * wp(tau, 38, 31);
  f[4] = 0.56 * (0.5 - tw); // elevation shift of the dusk colours
  f[5] = 0.55 + 0.9 * (1 - tw); // how bright the suns burn
  f[6] = (0.65 + 0.7 * tw) * (0.8 + 0.4 * S.sky); // how bright the curtains burn
  f[7] = 0.85 + 0.15 * S.sky; // how thick the clouds are

  for (let i = 0; i < 21; i++) S.bm[i] = 0.3 + 0.7 * smooth(-0.55, 0.55, wp(tau, 13 + 0.9 * i, 300 + i));

  // each puff lives one generation, 14 to 40 seconds, fading in at a fresh place and out again,
  // drifting along its own great circle meanwhile (Rodrigues' rotation about its own axis)
  for (let k = 0; k < NP; k++) {
    const P = 14 + 26 * hash3(k, 12, 0);
    const u = tau / P + hash3(k, 13, 0) * 20, n = floor(u), q = u - n;
    const isDusk = k < NP1;
    const a0 = hash3(n, k, 1) * TAU2, e0 = asin(isDusk ? -0.1 + 1.0 * hash3(n, k, 2) : 0.05 + 0.9 * hash3(n, k, 2));
    const px = sin(a0) * cos(e0), py = sin(e0), pz = cos(a0) * cos(e0);
    const a1 = hash3(n, k, 3) * TAU2, e1 = asin(hash3(n, k, 4) * 2 - 1);
    const ax = sin(a1) * cos(e1), ay = sin(e1), az = cos(a1) * cos(e1);
    const th = (hash3(n, k, 5) - 0.5) * 0.4 * q * P, c = cos(th), sn2 = sin(th);
    const dot = ax * px + ay * py + az * pz;
    S.pc[k * 3] = px * c + (ay * pz - az * py) * sn2 + ax * dot * (1 - c);
    S.pc[k * 3 + 1] = py * c + (az * px - ax * pz) * sn2 + ay * dot * (1 - c);
    S.pc[k * 3 + 2] = pz * c + (ax * py - ay * px) * sn2 + az * dot * (1 - c);
    const sq = sin(PI * q);
    S.pw[k] = sq * sq * (0.85 + 0.15 * hash3(n, k, 8));
    S.pr[k] = isDusk ? 0.12 + 0.12 * hash3(n, k, 6) : 0.12 + 0.1 * hash3(n, k, 6);
    S.pk[k] = hash3(n, k, 7);
  }

  // suns: azimuth, elevation, radius, strength; each wanders, and now and then sets
  const SUN = [[0.5, 0.2, 0.1, 1.0], [-1.15, 0.38, 0.075, 0.85], [2.35, 0.3, 0.12, 0.8], [3.9, 0.16, 0.085, 0.9]];
  for (let i = 0; i < 4; i++) {
    const az = SUN[i][0] + 0.8 * wp(tau, 29 + 7 * i, 50 + i), el = SUN[i][1] + 0.16 * wp(tau, 23 + 5 * i, 60 + i);
    sun[i * 6] = sin(az) * cos(el); sun[i * 6 + 1] = sin(el); sun[i * 6 + 2] = cos(az) * cos(el);
    sun[i * 6 + 3] = SUN[i][2]; sun[i * 6 + 4] = SUN[i][3] * smooth(-0.5, 0.4, wp(tau, 37 + 9 * i, 70 + i));
  }
  {
    const az = -0.4 + 0.9 * wp(tau, 33, 80), el = 0.52 + 0.16 * wp(tau, 27, 81);
    moon[0] = sin(az) * cos(el); moon[1] = sin(el); moon[2] = cos(az) * cos(el); moon[3] = 0.13;
  }

  // the world turns behind the camera: spin about the up axis, a tilt, a roll
  const a1 = 0.1 * tau + 0.6 + 1.2 * wp(tau, 29, 32), a2 = -0.35 + 0.5 * wp(tau, 21, 33) + 0.14 * wp(tau, 8.3, 34);
  const a3 = 0.7 * wp(tau, 26, 35) + 0.2 * wp(tau, 9.1, 36);
  const c1 = cos(a1), s1 = sin(a1), c2 = cos(a2), s2 = sin(a2), c3 = cos(a3), s3 = sin(a3);
  // R = Ry(a1) Rx(a2) Rz(a3)
  rot[0] = c1 * c3 + s1 * s2 * s3; rot[1] = -c1 * s3 + s1 * s2 * c3; rot[2] = s1 * c2;
  rot[3] = c2 * s3; rot[4] = c2 * c3; rot[5] = -s2;
  rot[6] = -s1 * c3 + c1 * s2 * s3; rot[7] = s1 * s3 + c1 * s2 * c3; rot[8] = c1 * c2;

  // hue: rotation about the grey axis
  const ha = TAU2 * S.hue, ch = cos(ha), sh = sin(ha), ko = (1 - ch) / 3, ks = sh / sqrt(3);
  mh[0] = ch + ko; mh[1] = ko - ks; mh[2] = ko + ks;
  mh[3] = ko + ks; mh[4] = ch + ko; mh[5] = ko - ks;
  mh[6] = ko - ks; mh[7] = ko + ks; mh[8] = ch + ko;

  // the throat: apparent radius of the window, the position of the hole in the view
  const breathe = 1 + 0.13 * wp(tau, 17, 37) + 0.06 * wp(tau, 6.7, 38);
  const thc = ((12 + 5.5 * S.throat) * PI / 180) * breathe;
  const sth = sin(thc), uD = cos(thc) / sth;
  const cx = W / 2 + 5 * wp(tau, 19, 39) + 2 * wp(tau, 7.3, 40);
  const cy = H / 2 + 20 * wp(tau, 24, 41) + 6 * wp(tau, 8.7, 42);
  let wx = (cx - W / 2) / F, wy = (cy - H / 2) / F, wz = 1;
  const wl = sqrt(wx * wx + wy * wy + 1);
  wx /= wl; wy /= wl; wz /= wl;

  const R0 = rot[0], R1 = rot[1], R2 = rot[2], R3 = rot[3], R4 = rot[4], R5 = rot[5], R6 = rot[6], R7 = rot[7], R8 = rot[8];

  // shade one point of the panel into out; returns beta
  function shade(px, py) {
    let vx = (px - W / 2) / F, vy = (py - H / 2) / F, vz = 1;
    const vl = 1 / sqrt(vx * vx + vy * vy + 1);
    vx *= vl; vy *= vl; vz *= vl;
    const cd = vx * wx + vy * wy + vz * wz;
    let tx = vx - cd * wx, ty = vy - cd * wy, tz = vz - cd * wz;
    const sa = sqrt(tx * tx + ty * ty + tz * tz);
    if (sa > 1e-7) { tx /= sa; ty /= sa; tz /= sa; } else { tx = 1; ty = 0; tz = 0; }
    const beta = sa / sth; // sin(alpha) rho / a, rho/a = 1 / sin(theta_c)
    const psi = sweep(beta, uD);
    const cp = cos(psi), sp = sin(psi);
    const nx0 = -cp * wx + sp * tx, ny0 = -cp * wy + sp * ty, nz0 = -cp * wz + sp * tz;
    const nx = R0 * nx0 + R1 * ny0 + R2 * nz0, ny = R3 * nx0 + R4 * ny0 + R5 * nz0, nz = R6 * nx0 + R7 * ny0 + R8 * nz0;
    if (beta < 1) aurora(nx, ny, nz, S, out);
    else dusk(nx, ny, nz, S, out);
    // near the rim the images wind round many times: fade them into the ring's light
    const fr = smooth(2.2 * PI, 4.6 * PI, psi);
    if (fr > 0) {
      const lum = 0.3 * out[0] + 0.5 * out[1] + 0.2 * out[2];
      const q = 0.55 + 0.6 * lum;
      out[0] += (1.0 * q - out[0]) * fr; out[1] += (0.9 * q - out[1]) * fr; out[2] += (0.62 * q - out[2]) * fr;
    }
    const e = (beta - 1) / 0.07, ring = exp(-e * e) * 0.9;
    out[0] += 1.0 * ring; out[1] += 0.9 * ring; out[2] += 0.62 * ring;
    return beta;
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const beta = shade(x + 0.5, y + 0.5);
      let r = out[0], g = out[1], b = out[2];
      if (beta > 0.78 && beta < 1.35) {
        // the rim moves fast: four more samples, averaged
        r = g = b = 0;
        for (let j = 0; j < 4; j++) {
          shade(x + 0.25 + (j & 1) * 0.5, y + 0.25 + (j >> 1) * 0.5);
          r += out[0]; g += out[1]; b += out[2];
        }
        r *= 0.25; g *= 0.25; b *= 0.25;
      }
      // hue turn, then keep inside the LED's range
      let rr = mh[0] * r + mh[1] * g + mh[2] * b, gg = mh[3] * r + mh[4] * g + mh[5] * b, bb = mh[6] * r + mh[7] * g + mh[8] * b;
      rr = rr < 0 ? 0 : rr; gg = gg < 0 ? 0 : gg; bb = bb < 0 ? 0 : bb;
      const mx = rr > gg ? (rr > bb ? rr : bb) : gg > bb ? gg : bb;
      if (mx > 1) { const k = 1 / mx; rr *= k; gg *= k; bb *= k; }
      display.setPixel(x, y, 255 * rr, 255 * gg, 255 * bb);
    }
  }
}
