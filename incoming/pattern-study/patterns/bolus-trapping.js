// ===== Patternflow pattern =====
// Title:   Bolus Trapping
// Family:  peristalsis
// Idea:    A contraction wave runs down a vertical tube, rows of dye released by wires across it are drawn into spoons by the exact long-wavelength flow, and the fluid held in closed orbits is lit violet and gold and rides down with the wave while the rest slips past.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: peristaltic pumping and trapping at long wavelength and low Reynolds number (Shapiro, Jaffrin and Weinberg, 1969, Journal of Fluid Mechanics), from memory, pattern round 303
// Round:   305
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Occlusion=0..4, Wavelength=-1..1, Net Flow=-1..1
//
// Knob 1: Hue. Adds to every hue, 1 is one full turn. At the opening value 0 the wall is rose, the lumen ink indigo, the free dye pale cyan, and the closed orbits hold violet with a gold rim and gold dye. Each chamber turns by up to 0.05 of a turn from its own draw, the tube by up to 0.07 more along its length, the whole by 0.03.
// Knob 2: Occlusion. 0 to 4, opening at 2. The mean depth of the contractions is phi = 0.12 + 0.83 k / 4: 0.12 at 0, 0.535 at the opening value, 0.95 at 4. The throat is then 79, 30 and 3 percent of the widest bore, and at 4 it is 1 LED across. The widest bore stays near 20 LEDs radius, so the mean radius shrinks from 17 to 10 LEDs as the tube deepens. Each contraction draws its own depth within 42 percent of that; a wander of 0.16 moves all.
// Knob 3: Wavelength. -1 to 1, opening at 0. The wavelength is 52 exp(k / 2) LEDs: 31 at -1, 52 at 0 and 86 at 1, so 4.1, 2.5 and 1.5 waves stand on the panel. The wave speed is 10 sqrt(lambda / 52) LEDs a second: 7.8, 10 and 12.8. A short wave gives a row of small chambers, each with a bolus; a long one gives a single large bolus and long spoons of dye behind it.
// Knob 4: Net Flow. -1 to 1, opening at 0.06. The time-mean flow through the tube in units of pi a^2 c is Theta = 0.5 + 1.15 k: -0.65 at -1, zero at k = -0.43, 1.65 at 1, with a wander of 0.28. Below Theta = 0 the pump runs backward and the dye is driven up the tube. A bolus on the axis exists while |Theta - 1/2| < phi: at the opening depth it closes at k = -0.47, and at k = 0.47 it lifts off into a ring against the wall.
//
// Exact: the flow and the dye. For a wave long against the radius and no inertia, the lab-frame velocity in a tube whose wall is h(z - c t) is parabolic across the lumen, u = 2 (F / (pi h^2) + c) (1 - r^2 / h^2), where F = Q - pi c h^2 is the flux in the wave's frame and is the same at every z. With s = r / h and F in units of pi c a^2 the wave-frame stream function is psi = F (s^2 - s^4 / 2) + (h / a)^2 s^2 (1 - s^2) / 2, and a particle obeys dz/dt = 2 c (1 + F / (h / a)^2) (1 - s^2), ds/dt = -c s (1 - s^2) d(ln h)/dz. Over 30 s psi drifts by at most 2.5e-4 at the opening values and 1.2e-3 at the deepest wave. This holds for any steady profile, so each contraction has its own depth. The dye is rows of 21 points per half, one from each wire per wave period, stepped by midpoint RK2 in the lab frame with sub-steps of at most 0.6 LED, new points in where a row stretches past 3.2 LEDs. The centre line has wave-frame velocity c + 2 F / (pi h^2), positive where h^2 > -2 F / (pi c). With F / (pi c a^2) = Theta - 1 - phi^2 / 2 and the widest section h = a (1 + phi), a bolus exists where phi > 1/2 - Theta. It touches the axis while the centre line is still backward at the throat, Theta <= 1/2 + phi; beyond that it is a ring. The outline is the separatrix, psi equal to what passes the shallower neighbouring throat, found on each row as two roots in s^2, and a dye pixel is gold inside it. Dressing: 128 LEDs of tube at 1.5 to 4 waves, so the wavelength is 2 to 7 radii where the model wants many; the wall and its shading; a lattice of 45 lamps, each chamber's tint, gain and sideways shift, the bends of the centre line; wander of depth, wavelength, speed, flow, bore and hue on periods of 28 to 280 s; dye as bright as it is thick; dye that fades after 4 to 26 s, eight times slower in a bolus; 40 s of dye run ahead.

const W = 64, H = 128, NP = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, tanh, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function hsv(h, s, v, o, k) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f)), m = i % 6;
  o[k] = m === 0 || m === 5 ? v : m === 1 ? q : m === 2 || m === 3 ? p : t;
  o[k + 1] = m === 0 ? t : m === 1 || m === 2 ? v : m === 3 ? q : p;
  o[k + 2] = m === 0 || m === 1 ? p : m === 2 ? t : m === 3 || m === 4 ? v : q;
}
function hash1(i) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// Wander: [period s, weight, phase]. Phases are drawn in setup and fixed.
const mk = (periods, weights) => periods.map((p, i) => [p, weights[i], random() * TAU]);
const wob = (t, list) => {
  let s = 0;
  for (let i = 0; i < list.length; i++) s += list[i][1] * sin((TAU * t) / list[i][0] + list[i][2]);
  return s;
};
const frac = (v) => v - floor(v);
const W3 = [0.5, 0.3, 0.2];

const NL = 120, CAP = 160, MH = 20; // row slots, points in a half row, intervals in a fresh half row
const S_MAX = 0.93; // the dye does not start at the wall
// Dye comes from wires across the tube, as timelines do in a hydrogen-bubble rig. Each is [row on the panel, phase of the wave it fires at]:
// 0.5 is the middle of a chamber, 0 the throat. A wire fires once a wave period, so its rows come at regular intervals.
const WIRES = [[-6, 0.5], [-6, 0.12], [29, 0.0], [29, 0.3], [64, 0.5], [64, 0.12], [99, 0.0], [99, 0.3], [134, 0.5], [134, 0.12]], NW = WIRES.length;
const NLX = 5, NLY = 9;
const LUMA = [0.213, 0.715, 0.072];
const ROT = [[-0.213, -0.715, 0.928], [0.143, 0.14, -0.283], [-0.787, 0.715, 0.072]];
const HMIN = 0.035, ZC = 64; // the wave is measured from the middle of the panel
const SPREAD = 0.42; // each contraction has its own depth, up to this share either way of the knob's value
const SLOW = 0.12; // dye held in a bolus ages this much as fast
// a depth near full occlusion bends over instead of clipping, so the wander and the draws still count
const soft = (x) => (x < 0.8 ? x : 0.8 + 0.16 * tanh((x - 0.8) / 0.16));
// how long a row stays drawn: by then the core flow has drawn it out through about 100 LEDs
const lifeOf = (P) => cl(48 / (max(abs(P.theta), 0.3) * P.c), 4, 26);

export function setup(params) {
  const nl = NLX * NLY;
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, ready: false, xp: 0, off: 0, seed: floor(random() * 1e6), fire: new Float64Array(NW).fill(-1), slot: 0,
    lz: new Float64Array(NL * CAP), ls: new Float64Array(NL * CAP), lq: new Float64Array(NL * CAP),
    l0: new Float64Array(NL), lkeep: new Uint8Array(NL), ln: new Int16Array(NL), lb: new Float64Array(NL), lalive: new Uint8Array(NL),
    wPhi: mk([211.7, 57.3, 29.9], W3), wLam: mk([163.9, 71.3, 37.7], W3),
    wC: mk([247.3, 89.9, 33.1], W3), wTh: mk([187.1, 53.1, 31.3], W3),
    wHue: mk([281.3, 67.7, 41.1], W3), wTone: mk([119.3, 47.9, 163.1], W3),
    wBore: mk([151.7, 39.1], [0.6, 0.4]), wDrift: mk([233.9, 79.3, 27.7], W3),
    p1: random() * TAU, p2: random() * TAU, p3: random() * TAU, p4: random() * TAU, p5: random() * TAU, p6: random() * TAU,
    gn: new Float32Array(nl), pl: Array.from({ length: nl }, () => random() * TAU), pt: Array.from({ length: nl }, () => 29 + 101 * random()),
    cg: new Float32Array(H), hm: new Float32Array(H * 9), ly: new Float32Array(H * 2), lx: new Float32Array(W * 2),
    rhw: new Float32Array(H), rg: new Float32Array(H), rxc: new Float32Array(H), rm: new Float32Array(H), rok: new Uint8Array(H),
    rr1: new Float32Array(H), rr2: new Float32Array(H), rg1: new Float32Array(H), rg2: new Float32Array(H),
    buf: new Float32Array(NP * 3), la: new Float32Array(NP), gl: new Float32Array(NP), col: new Float32Array(24),
    P: null, B: { r1: 0, r2: 0, ok: 0 },
  };
}

// ---- the parameters at time t ----
function frameParams(S, t) {
  const kn = S.k, k2 = cl(kn[1], 0, 4), k3 = cl(kn[2], -1, 1), k4 = cl(kn[3], -1, 1);
  const phi = cl(soft(0.12 + 0.83 * (k2 / 4) + 0.16 * wob(t, S.wPhi)), 0.08, 0.96);
  const lam = 52 * exp(0.5 * k3) * (1 + 0.26 * wob(t, S.wLam));
  const c = 10 * sqrt(lam / 52) * (1 + 0.22 * wob(t, S.wC));
  const a = (20 + 1.5 * wob(t, S.wBore)) / (1 + min(0.96, phi * (1 + SPREAD)));
  const theta = 0.5 + 1.15 * k4 + 0.28 * wob(t, S.wTh);
  const F = theta - 1 - 0.5 * phi * phi * (1 + (SPREAD * SPREAD) / 3); // wave-frame flux over pi c a^2
  return {
    phi, lam, c, a, F, k2pi: TAU / lam, theta, off: S.off, seed: S.seed,
    hue: kn[0] + 0.03 * wob(t, S.wHue), tone: wob(t, S.wTone), amp: 0.6 + 0.4 * sin((TAU * t) / 151.3 + S.p4), drift: 2.5 * wob(t, S.wDrift),
  };
}

// the depth of the contraction at wave index i
const phiOf = (P, i) => cl(soft(P.phi * (1 + SPREAD * (2 * hash1(i + P.seed) - 1))), 0.04, 0.96);
// a chamber's own draw k, blended between neighbours (v is the wave coordinate at chamber centres)
const own = (P, v, k) => {
  const j = floor(v), f = v - j, w = f * f * (3 - 2 * f);
  return hash1(j * 3 + k + P.seed) * (1 - w) + hash1(j * 3 + k + 3 + P.seed) * w - 0.5;
};

// The wall at z: PH is h over a, PD is d ln h / dz, PA and PB the depths of the throats either side.
// The depth is blended between throats, so the wave is a steady profile that is not exactly periodic.
let PH = 1, PD = 0, PA = 0, PB = 0;
function profile(P, z, xp) {
  const u = (z - ZC - xp) / P.lam + P.off, i = floor(u), f = u - i, w = f * f * (3 - 2 * f);
  PA = phiOf(P, i);
  PB = phiOf(P, i + 1);
  const ph = PA + (PB - PA) * w, dph = ((PB - PA) * 6 * f * (1 - f)) / P.lam;
  const th = TAU * u, ct = cos(th), sn = sin(th);
  let h = 1 - ph * ct, dh = -dph * ct + ph * sn * P.k2pi;
  if (h < HMIN) {
    h = HMIN;
    dh = 0;
  }
  PH = h;
  PD = dh / h;
}
const hAt = (P, z, xp) => {
  profile(P, z, xp);
  return PH;
};
const psiOf = (F, h) => (F + 0.5 * h * h > 0 ? 0.5 * F + (h * h * h * h) / (8 * (F + h * h)) : 0);

// the centre line: bends that travel at their own rates, a slow drift, and a small shift of each chamber
function centre(S, P, z, t, xp) {
  const v = (z - ZC - xp) / P.lam + P.off - 0.5;
  return (
    31.5 + P.drift + 4 * own(P, v, 6) +
    P.amp * (2.7 * sin((TAU * z) / 131.7 - (TAU * t) / 47.3 + S.p1) + 1.9 * sin((TAU * z) / 73.9 + (TAU * t) / 31.9 + S.p2) + 1.2 * sin((TAU * z) / 51.3 - (TAU * t) / 71.9 + S.p3))
  );
}

// Where the closed orbits lie. On a row psi = A eta - (F + h^2) eta^2 / 2, eta = s^2, A = F + h^2 / 2.
// A path is closed round this chamber if psi is above what passes the throat at either end; the two roots in eta bound it. B gets r1, r2 in LEDs.
function bounds(P, z, xp, B) {
  profile(P, z, xp);
  const h = PH, h2 = h * h, A = P.F + 0.5 * h2, G = P.F + h2;
  B.ok = 0;
  if (A <= 0) return;
  const disc = A * A - 2 * G * max(psiOf(P.F, 1 - PA), psiOf(P.F, 1 - PB));
  if (disc <= 0) return;
  const rt = sqrt(disc);
  B.r1 = sqrt(max((A - rt) / G, 0)) * h * P.a;
  B.r2 = sqrt(min((A + rt) / G, 1)) * h * P.a;
  B.ok = 1;
}
const inside = (B, d) => (B.r1 > 0.01 ? min(d - B.r1, B.r2 - d) : B.r2 - d);

// ---- the dye ----
let RZ = 0, RS = 0;
function rates(P, z, s, xp) {
  profile(P, z, xp);
  const q = 1 - s * s;
  RZ = 2 * P.c * (1 + P.F / (PH * PH)) * q;
  RS = -P.c * s * q * PD;
}
// One point through dt seconds: midpoint RK2 in the lab frame, in sub-steps of at most 0.6 LED.
function stepPoint(P, z, s, xp0, dt) {
  let rem = dt, tau = 0, guard = 0;
  while (rem > 1e-9 && guard++ < 400) {
    rates(P, z, s, xp0 + P.c * tau);
    const az = RZ, as = RS;
    let sub = min(rem, 0.6 / (abs(az) + 1e-9), 0.04 / (abs(as) + 1e-9));
    if (sub < 1e-4) sub = min(rem, 1e-4);
    rates(P, z + 0.5 * az * sub, cl(s + 0.5 * as * sub, 0, 1), xp0 + P.c * (tau + 0.5 * sub));
    z += RZ * sub;
    s = cl(s + RS * sub, 0, 1);
    tau += sub;
    rem -= sub;
  }
  RZ = z;
  RS = s;
}

function spawn(S, z, t) {
  let li = -1;
  for (let k = 0; k < NL && li < 0; k++) if (!S.lalive[(S.slot + k) % NL]) li = (S.slot + k) % NL;
  if (li < 0) return;
  S.slot = (li + 1) % NL;
  S.lalive[li] = 1;
  S.lb[li] = t;
  S.ln[li] = MH + 1;
  S.l0[li] = max(6, S_MAX * S.P.a * hAt(S.P, z, S.xp));
  for (let j = 0, base = li * CAP; j <= MH; j++) {
    S.lz[base + j] = z;
    S.ls[base + j] = (S_MAX * j) / MH;
    S.lq[base + j] = j / MH;
  }
}

// New points go where a row has stretched, at the midpoint of two neighbours, and the flow carries them from then on.
function refine(S, P, li, xp) {
  const base = li * CAP, Z = S.lz, Sx = S.ls, Q = S.lq;
  let n = S.ln[li];
  for (let j = n - 2; j >= 0 && n < CAP; j--) {
    const z0 = Z[base + j], z1 = Z[base + j + 1];
    if ((z0 < -14 && z1 < -14) || (z0 > 142 && z1 > 142)) continue;
    const dz = z1 - z0, dr = Sx[base + j + 1] * hAt(P, z1, xp) * P.a - Sx[base + j] * hAt(P, z0, xp) * P.a;
    if (dz * dz + dr * dr > 10.24) {
      for (let q = n; q > j + 1; q--) {
        Z[base + q] = Z[base + q - 1];
        Sx[base + q] = Sx[base + q - 1];
        Q[base + q] = Q[base + q - 1];
      }
      Z[base + j + 1] = 0.5 * (z0 + z1);
      Sx[base + j + 1] = 0.5 * (Sx[base + j] + Sx[base + j + 2]);
      Q[base + j + 1] = 0.5 * (Q[base + j] + Q[base + j + 2]);
      n++;
    }
  }
  S.ln[li] = n;
}

function advance(S, d) {
  const t1 = S.t + d, P = frameParams(S, t1), life = lifeOf(P), B = S.B, xpn = S.xp + P.c * d;
  S.P = P;
  for (let li = 0; li < NL && d > 0; li++) {
    if (!S.lalive[li]) continue;
    const base = li * CAP, n = S.ln[li], age = t1 - S.lb[li];
    if (age > 90 || (age > life && S.lkeep[li] === 0)) {
      S.lalive[li] = 0;
      continue;
    }
    let vis = 0, keep = 0;
    for (let j = 0; j < n; j++) {
      stepPoint(P, S.lz[base + j], S.ls[base + j], S.xp, d);
      const z = RZ, s = RS;
      S.lz[base + j] = z;
      S.ls[base + j] = s;
      if (z > -10 && z < 138) {
        vis++;
        bounds(P, z, xpn, B);
        if (B.ok && inside(B, s * P.a * PH) > 0) keep++; // held in a bolus: it keeps the row alive
      }
    }
    S.lkeep[li] = keep > 0 ? 1 : 0;
    if (vis === 0 && age > 3) S.lalive[li] = 0;
    else refine(S, P, li, xpn);
  }
  S.xp += P.c * d;
  if (S.xp > P.lam) {
    const n = floor(S.xp / P.lam);
    S.xp -= P.lam * n;
    S.off -= n;
    P.off = S.off;
  }
  S.t = t1;
  // a wire fires when the chamber centre, the throat or a place between them goes by
  const fn = S.fire;
  for (let k = 0; k < NW; k++) {
    const f = frac((WIRES[k][0] - ZC - S.xp) / P.lam), was = fn[k];
    fn[k] = f;
    if (was < 0 || d <= 0) continue;
    let dec = was - f; // the phase falls as the wave runs on
    dec -= Math.round(dec);
    const gap = (WIRES[k][1] - f + 1) % 1;
    if (dec > 0 && gap > 0 && gap <= dec) spawn(S, WIRES[k][0], S.t);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s;
  S.k = input.knobValues || [0, 2, 0, 0.06];
  if (!S.ready) {
    S.ready = true;
    for (let i = 0; i < 800; i++) advance(S, 0.05); // run dye ahead
  }
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0.05) {
    advance(S, d / 2);
    advance(S, d / 2);
  } else advance(S, d);
}

// ---- colours ----
// A dim red, orange or yellow turns brown on the LEDs. A dark colour there is eased toward grey, then sunk toward black (mode 1, the lumen)
// or lifted to a pastel (mode 2, the bolus); a mid colour there is lifted a little.
function hsvw(h, s, v, o, k, mode) {
  h -= floor(h);
  const warm = h > 0.9 ? sm(0.9, 0.97, h) : h < 0.24 ? 1 - sm(0.17, 0.24, h) : 0;
  const m = min((sm(0.01, 0.05, h) * (1 - sm(0.2, 0.32, h)) + warm) * (1 - sm(0.45, 0.8, v)), 1);
  const lift = mode === 2 ? 1.25 * m : 0.5 * warm * (1 - sm(0.55, 1, v));
  hsv(h, s * (1 - (mode === 2 ? 0.45 : 0.6) * m), mode === 1 ? v * (1 - 0.5 * m) : min(1, v * (1 + lift)), o, k);
}
function setColours(S, P) {
  const c = S.col, hu = P.hue, tn = P.tone;
  hsvw(0.955 + hu + 0.02 * tn, 0.5, 0.72 + 0.06 * tn, c, 0); // wall body
  hsvw(0.965 + hu + 0.02 * tn, 0.26, 1.0, c, 3); // wall rim
  hsvw(0.68 + hu, 0.72, 0.26, c, 6, 1); // lumen ink
  hsvw(0.54 + hu, 0.42, 1.0, c, 9); // free dye
  hsvw(0.125 + hu, 0.5, 1.0, c, 12); // trapped dye
  hsvw(0.76 + hu, 0.6, 0.3, c, 15, 2); // bolus body
  hsvw(0.72 + hu, 0.6, 0.03, c, 18, 1); // ground
  hsvw(0.8 + hu, 0.6, 1.0, c, 21, 1); // ambient haze
}

// ---- the picture ----
export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const P = S.P || frameParams(S, S.t), t = S.t, xp = S.xp, buf = S.buf, la = S.la, gl = S.gl, col = S.col, B = S.B;
  P.off = S.off;
  buf.fill(0);
  la.fill(0);
  setColours(S, P);
  const wall = col.subarray(0, 3), rim = col.subarray(3, 6), ink = col.subarray(6, 9), dyeF = col.subarray(9, 12), dyeT = col.subarray(12, 15);
  const tint = col.subarray(15, 18), gnd = col.subarray(18, 21), haze = col.subarray(21, 24);
  const add = (i3, c, a) => {
    buf[i3] += c[0] * a;
    buf[i3 + 1] += c[1] * a;
    buf[i3 + 2] += c[2] * a;
  };

  // per row: wall, centre, closed orbits
  for (let y = 0; y < H; y++) {
    profile(P, y + 0.5, xp);
    const m = P.a * PH * PD;
    S.rhw[y] = P.a * PH;
    S.rm[y] = m;
    S.rg[y] = 1 / sqrt(1 + m * m);
    S.rxc[y] = centre(S, P, y + 0.5, t, xp);
    bounds(P, y + 0.5, xp, B);
    S.rok[y] = B.ok;
    S.rr1[y] = B.r1;
    S.rr2[y] = B.r2;
  }
  for (let y = 0; y < H; y++) {
    const ya = max(0, y - 1), yb = min(H - 1, y + 1);
    let g1 = 1, g2 = 1;
    if (S.rok[y] && S.rok[ya] && S.rok[yb]) {
      const d1 = (S.rr1[yb] - S.rr1[ya]) / (yb - ya), d2 = (S.rr2[yb] - S.rr2[ya]) / (yb - ya);
      g1 = 1 / sqrt(1 + d1 * d1);
      g2 = 1 / sqrt(1 + d2 * d2);
    }
    S.rg1[y] = g1;
    S.rg2[y] = g2;
  }
  // signed distance inside the closed region, in LEDs
  const din = (y, d) => (S.rr1[y] > 0.01 ? min((d - S.rr1[y]) * S.rg1[y], (S.rr2[y] - d) * S.rg2[y]) : (S.rr2[y] - d) * S.rg2[y]);

  const T = 3.6; // wall thickness in LEDs
  for (let y = 0; y < H; y++) {
    const hpx = S.rhw[y], gg = S.rg[y], xc = S.rxc[y], m = S.rm[y], ok = S.rok[y];
    // wall shading: outward normal (-1, -m) left, (1, -m) right, light from up and left
    const shL = (0.56 + 0.83 * m) * gg, shR = (-0.56 + 0.83 * m) * gg;
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - xc, d = dx < 0 ? -dx : dx, q = (hpx - d) * gg; // q: inside the lumen is positive, in LEDs
      const cov = cl(q + 0.5, 0, 1), i3 = (y * W + x) * 3;
      buf[i3] = gnd[0];
      buf[i3 + 1] = gnd[1];
      buf[i3 + 2] = gnd[2];
      if (cov > 0) {
        // the lumen: ink, a little lighter toward the wall, with a glow at the rim
        const s = hpx > 0.2 ? min(d / hpx, 1) : 1;
        add(i3, ink, (0.7 + 0.9 * s * s) * cov);
        add(i3, rim, exp(-max(q, 0) / 1.3) * 0.34 * cov * 0.55);
        if (ok) {
          // the closed orbits: a violet body lit gold from the separatrix inward, and a gold line on it
          const dn = din(y, d), inn = sm(-0.8, 0.8, dn) * cov;
          if (inn > 0) {
            add(i3, tint, inn);
            add(i3, dyeT, exp(-max(dn, 0) / 3.4) * 0.5 * inn);
          }
          add(i3, dyeT, exp(-dn * dn) * 0.42 * cov);
        }
      }
      // the wall band: shaded body, bright rim at the lumen, a faint glow outside
      const u = -q;
      if (u > -1.2) {
        const wm = (1 - cov) * (1 - sm(T - 0.8, T + 0.8, u));
        if (wm > 0) {
          const shade = 0.78 + 0.34 * (dx < 0 ? shL : shR), rimk = exp(-max(u, 0) / 0.85);
          add(i3, wall, shade * (1 - 0.5 * rimk) * wm);
          add(i3, rim, rimk * 0.95 * wm);
        }
        if (u > T - 1) add(i3, wall, exp(-(u - T) / 2.2) * 0.14 * (1 - cov));
      }
    }
  }

  // the dye: a stretch of row is as bright as the dye in it is thick, so a drawn-out thread goes faint
  const Z = S.lz, Sx = S.ls, Q = S.lq, life = lifeOf(P);
  for (let li = 0; li < NL; li++) {
    if (!S.lalive[li]) continue;
    const base = li * CAP, n = S.ln[li], age = t - S.lb[li], L0 = S.l0[li];
    for (let side = -1; side <= 1; side += 2) {
      let px0 = 0, py0 = 0, q0 = 0, f0 = 0, have = false;
      for (let j = 0; j < n; j++) {
        const z = Z[base + j], s = Sx[base + j], qz = Q[base + j], ht = hAt(P, z, xp);
        const px = centre(S, P, z, t, xp) + side * s * P.a * ht;
        bounds(P, z, xp, B);
        const tr = B.ok ? sm(-0.7, 0.7, inside(B, s * P.a * ht)) : 0;
        const fd = 1 - sm(0.65 * life, life, age * (1 - (1 - SLOW) * tr));
        if (have) {
          const len = sqrt((px - px0) * (px - px0) + (z - py0) * (z - py0)) + 0.05;
          const w = 0.5 * (fd + f0) * (1 - 0.45 * sm(0.5, S_MAX, s)) * Math.pow(cl(((qz - q0) * L0) / len, 0, 1), 0.6);
          if (w > 0.1 && !((py0 < -4 && z < -4) || (py0 > 132 && z > 132))) segment(la, px0, py0, px, z, w);
        }
        px0 = px;
        py0 = z;
        q0 = qz;
        f0 = fd;
        have = true;
      }
    }
  }

  // glow: a 3 by 3 blur of the dye
  for (let p = 0; p < NP; p++) {
    const x = p % W, y = (p / W) | 0;
    let acc = 0, wsum = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (y + dy < 0 || y + dy >= H || x + dx < 0 || x + dx >= W) continue;
        const w = dy === 0 && dx === 0 ? 2 : 1;
        acc += la[p + dy * W + dx] * w;
        wsum += w;
      }
    }
    gl[p] = acc / wsum;
  }

  // soft light: a lattice of 5 by 9 lamps, each swelling and fading on its own clock; each chamber has its own tint and gain
  const gn = S.gn;
  for (let k = 0; k < NLX * NLY; k++) gn[k] = 0.5 + 0.5 * sin((TAU * t) / S.pt[k] + S.pl[k]);
  for (let x = 0; x < W; x++) {
    const fx = (x + 0.5) * ((NLX - 1) / W), ix = min(NLX - 2, floor(fx)), tx = fx - ix;
    S.lx[x * 2] = ix;
    S.lx[x * 2 + 1] = tx * tx * (3 - 2 * tx);
  }
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5 - ZC - xp) / P.lam + P.off - 0.5;
    S.cg[y] = 1 + 0.55 * own(P, v, 2);
    const fy = (y + 0.5) * ((NLY - 1) / H), iy = min(NLY - 2, floor(fy)), ty = fy - iy;
    S.ly[y * 2] = iy;
    S.ly[y * 2 + 1] = ty * ty * (3 - 2 * ty);
    const ang = TAU * (0.1 * own(P, v, 1) + 0.03 * (gn[iy * NLX] - gn[iy * NLX + NLX - 1]) + 0.025 * sin((TAU * y) / 170 - (TAU * t) / 61.3 + S.p5) + 0.015 * sin((TAU * y) / 97 + (TAU * t) / 137.9 + S.p6));
    const cs = cos(ang), sn = sin(ang), h = S.hm, q = y * 9;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const l = LUMA[c], k = r === c ? 1 : 0;
        h[q + r * 3 + c] = l + (k - l) * cs + ROT[r][c] * sn;
      }
    }
  }

  // a dye pixel is gold where it lies inside the closed orbits, pale cyan elsewhere
  for (let p = 0; p < NP; p++) {
    const o = p * 3, a = la[p], x = p % W, y = (p / W) | 0, gv = gl[p] * 0.4;
    let r = buf[o], g = buf[o + 1], b = buf[o + 2];
    if (a > 0 || gv > 0.004) {
      const tr = S.rok[y] ? sm(-0.6, 0.6, din(y, abs(x + 0.5 - S.rxc[y]))) : 0;
      const cr = dyeF[0] + (dyeT[0] - dyeF[0]) * tr, cg = dyeF[1] + (dyeT[1] - dyeF[1]) * tr, cb = dyeF[2] + (dyeT[2] - dyeF[2]) * tr;
      r = r * (1 - 0.85 * a) + cr * (a + gv);
      g = g * (1 - 0.85 * a) + cg * (a + gv);
      b = b * (1 - 0.85 * a) + cb * (a + gv);
    }
    const q = y * 9, h = S.hm, ix = S.lx[x * 2], wx = S.lx[x * 2 + 1], iy = S.ly[y * 2], wy = S.ly[y * 2 + 1], b0 = iy * NLX + ix;
    const lat = (gn[b0] * (1 - wx) + gn[b0 + 1] * wx) * (1 - wy) + (gn[b0 + NLX] * (1 - wx) + gn[b0 + NLX + 1] * wx) * wy;
    const lp = S.cg[y] * (0.4 + 0.9 * lat), hz = 0.24 * lat * lat;
    r += haze[0] * hz;
    g += haze[1] * hz;
    b += haze[2] * hz;
    display.setPixel(x, y, tone((h[q] * r + h[q + 1] * g + h[q + 2] * b) * lp), tone((h[q + 3] * r + h[q + 4] * g + h[q + 5] * b) * lp), tone((h[q + 6] * r + h[q + 7] * g + h[q + 8] * b) * lp));
  }
}

function tone(v) {
  if (v <= 0) return 0;
  const u = v < 0.7 ? v : 0.7 + 0.3 * (1 - exp(-(v - 0.7) / 0.3));
  return min(255, (u * 255 + 0.5) | 0);
}

// A segment of dye, two LEDs thick, soft edged. Coverage is the larger of what is there and the new one.
function segment(la, x0, y0, x1, y1, fade) {
  const R = 1.9, xa = max(0, floor(min(x0, x1) - R)), xb = min(W - 1, floor(max(x0, x1) + R));
  const ya = max(0, floor(min(y0, y1) - R)), yb = min(H - 1, floor(max(y0, y1) + R));
  const vx = x1 - x0, vy = y1 - y0, L2 = vx * vx + vy * vy + 1e-9;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0, u = cl((px * vx + py * vy) / L2, 0, 1);
      const dx = px - u * vx, dy = py - u * vy, cov = cl(1.45 - sqrt(dx * dx + dy * dy), 0, 1) * fade;
      if (cov > la[y * W + x]) la[y * W + x] = cov;
    }
  }
}
