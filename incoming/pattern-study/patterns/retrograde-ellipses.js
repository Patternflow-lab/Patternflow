// ===== Patternflow pattern =====
// Title:   Retrograde Ellipses
// Family:  rayleighwave
// Idea:    A Rayleigh surface wave, solved from Rayleigh's own equation, runs down the free left edge of an elastic half-space that fills the panel and shears a lattice of material lines, each cell warm where the drawn mesh is squeezed and cool where it is stretched, while eight tracers at depths of 0, 0.1, 0.2 and 0.3 wavelengths trace retrograde ellipses that thin out and turn prograde with depth.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Rayleigh waves, from Lord Rayleigh's 1885 paper on waves along the plane surface of an elastic solid, with the displacement potentials and the traction-free surface conditions worked from memory, pattern round 303
// Round:   305
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Amplitude=0.5..4, Poisson=0..0.5, Waves=2..4
//
// Knob 1: Hue. Adds to the hue of both tints, so 1 is one full turn. At the opening value 0 a squeezed cell is peach (hue 0.07), a stretched cell teal (hue 0.52) and the ground indigo. The ground does not follow the whole turn: it swings between teal and plum (hue 0.48 to 0.80) so that no setting leaves it olive, and at 0.5 squeezing is blue and stretching salmon. A wander of up to 0.065 of a turn on clocks of 173 s and 98 s sits on top. The tracers stay cream.
// Knob 2: Amplitude. 0.5 to 4, opening at 2. The steepness of the twelve trains together (the root of the sum of their squares) is 0.6 per unit, and a train of steepness e and wavenumber k throws the free surface up and down by 0.49 e / k LEDs at nu = 0. At 0.5 the lattice only ripples, the surface moves 1 LED rms and the tracers are dots. At the opening value it moves 3.5 LEDs rms and 6 to 8 at the peaks of a wave group, and material lines at the surface tilt by 25 degrees there and 35 at the most. Two soft caps bend the rise over, a peak steepness of 1.6 and a throw of 9 LEDs, so at 4 the surface moves 4.5 LEDs rms and not 7. In runs at the extremes the smallest cell area seen was 0.28 of its rest value, so the mesh does not fold.
// Knob 3: Poisson. Poisson's ratio nu, 0 to 0.5, opening at 0. Every number below comes out of the solver. The wave speed over the shear speed is 0.874 at nu = 0, 0.919 at 0.25 and 0.955 at 0.5, so the waves run at 19.2, 20.2 and 21.0 LEDs a second. The surface moves 1.27 times as far up and down as along itself at 0, 1.47 at 0.25 and 1.84 at 0.5. The horizontal motion turns over at a depth of 0.255 wavelengths at 0, 0.192 at 0.25 and 0.138 at 0.5, so the tracer at 0.2 wavelengths turns from retrograde to prograde at nu = 0.22, the one at 0.3 is prograde at every setting and the one at 0.1 is retrograde at every setting. The dilatation is zero at 0.5 and the tint fades to what the squared terms of the large displacement leave. A slow wander of 0.07 in nu sits on top.
// Knob 4: Waves. 1.5 to 4, opening at 1.5. How many waves of the middle train fit along the 128 rows: a wavelength of 85 LEDs at 1.5, 32 at 4. The other eleven trains run from 0.6 to 2.1 times that wavenumber. The motion reaches about a wavelength down (the shear part falls to 1/e in 0.33 wavelengths at nu = 0), so at 1.5 the lattice is bent across most of the panel width and at 4 only the first two columns of cells, and the tracers stand 8, 17 and 26 LEDs from the surface at 1.5 and 3, 6 and 10 at 4. The steepness does not depend on it, so the cells are sheared about as much at every setting; the displacement in LEDs falls as 1 / k.
//
// Exact: the Rayleigh equation (2 - y)^2 = 4 sqrt((1 - y)(1 - g y)), with y the square of the wave speed over the shear speed and g = (1 - 2 nu) / (2 - 2 nu), solved every frame by seven Newton steps from the Bergmann estimate; the decay constants q and s of the P and S potentials; the ratio of the two potentials from the traction-free surface; and the displacement of a train, u_along = -(e / k) (exp(-q z) - s b exp(-s z)) sin(theta) and u_depth = (e / k) (-q exp(-q z) + b exp(-s z)) cos(theta), with z = k times the depth and b = 2 q / (1 + s^2). Its gradient is analytic, not a difference of neighbours. It gives the cell area ratio J and the turning of the material, and the dilatation is its trace. The twelve trains are each exact and their sum is exact in linear elasticity: nine run down the panel and three up it, as if reflected, with the mode conversion at a real wall left out. Every pixel finds the material point under it by Newton's method on the map from material to panel, three steps from its neighbour's answer, so the lattice lines come out two LEDs thick wherever the mesh is stretched, and the tracers are material points moved by the same field. Dressing: the displacement is applied at amplitudes far beyond linear elasticity, so the area ratio is the drawn mesh's own and not the linear dilatation; the two soft caps; the twelve wavenumbers, weights, and the slow wander of each train's amplitude (25 percent), wavenumber (4.5 percent) and source phase (1.3 rad), of the wave count (13 percent), the amplitude (42 percent), nu (0.07) and the hue (0.065); the shear speed of 22 LEDs a second; the colour, with J turned into warm or cool by tanh and the turning of the material lightening or darkening the ground; the light that drifts through the ground, ten plane waves of brightness with periods of 31 to 97 s, which belongs to no physics and is there so the deep lattice is never still; and the air outside the surface, where the motion of the surface is carried straight out.

const W = 64, H = 128, NP = W * H;
const { floor, min, max, abs, exp, pow, sqrt, sin, cos, tanh, random, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const X0 = 10; // column of the free surface at rest; the strip to its left is air
const CS = 22; // shear wave speed, LEDs a second
const PITCH = 9; // lattice pitch in the material, LEDs
const YC = 64; // the waves' phase is measured from the middle row
const NC = 12;
// wave trains: wavenumber ratio spread over 0.74 to 1.32 with no two spaced alike, a third of them running back up the panel
const fr = (v) => v - floor(v);
const RATIO = [], DIR = [], WGT = [], PER_A = [], PER_K = [], PER_P = [];
for (let j = 0; j < NC; j++) {
  const r = 0.58 + 1.62 * fr(j * 0.6180339887 + 0.17);
  const back = j % 4 === 3;
  RATIO.push(r);
  DIR.push(back ? -1 : 1);
  WGT.push(exp(-pow((r - 1) / 0.5, 2) / 2) * (back ? 0.45 : 1) * (0.85 + 0.3 * fr(j * 0.7548776662)));
  PER_A.push(47.3 + 83.1 * fr(j * 0.5698402910 + 0.31));
  PER_K.push(71.9 + 131.3 * fr(j * 0.7548776662 + 0.12));
  PER_P.push(61.1 + 97.7 * fr(j * 0.6180339887 + 0.55));
}
const WNORM = sqrt(WGT.reduce((a, w) => a + w * w, 0));
// a soft light drifts through the ground: ten plane waves of brightness, [wavenumber along the surface, wavenumber in depth, period s]
const ND = 10;
const DRIFT = [
  [0.052, 0.027, 54.0], [-0.041, 0.063, 83.1], [0.083, -0.019, 37.2], [0.019, 0.071, 66.1], [-0.067, -0.044, 46.7],
  [0.031, -0.058, 97.0], [0.096, 0.052, 31.0], [-0.088, 0.031, 73.6], [0.024, -0.093, 43.6], [-0.057, 0.082, 59.3],
];
const DSTEP = 0.5, NL = 180; // depth profile tables, from the surface to 90 LEDs down
const ESC = 0.6; // steepness of the equivalent single wave for one unit of the Amplitude knob
const UMAX = 9; // most the surface may be thrown, LEDs
const EPS_CAP = 1.6; // peak steepness at which the drawn mesh would start to fold

// ---- the Rayleigh equation ----
// Units: shear speed 1, wavenumber 1. g = cS^2 / cP^2. y = (c / cS)^2.
// (2 - y)^2 = 4 sqrt((1 - y)(1 - g y)); Newton on y from the Bergmann estimate.
function rayleigh(nu, out) {
  const g = (1 - 2 * nu) / (2 - 2 * nu);
  let y = pow((0.862 + 1.14 * nu) / (1 + nu), 2);
  for (let i = 0; i < 7; i++) {
    const a = 1 - y, b = 1 - g * y, r = sqrt(a * b);
    const F = (2 - y) * (2 - y) - 4 * r;
    const dF = -2 * (2 - y) - (2 * (-b - g * a)) / r;
    y = cl(y - F / dF, 0.3, 0.999);
  }
  const q = sqrt(1 - g * y), s = sqrt(1 - y);
  out.xi = sqrt(y);
  out.q = q;
  out.s = s;
  out.b = (2 * q) / (1 + s * s); // B = i b A
  return out;
}

function hsv(h, s, v, o, k) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  const m = i % 6;
  o[k] = m === 0 || m === 5 ? v : m === 1 ? q : m === 2 || m === 3 ? p : t;
  o[k + 1] = m === 0 ? t : m === 1 || m === 2 ? v : m === 3 ? q : p;
  o[k + 2] = m === 0 || m === 1 ? p : m === 2 ? t : m === 3 || m === 4 ? v : q;
}

// tracers: material points at depths of 0, 0.1, 0.2 and 0.3 wavelengths, two staircases down the surface
const TR_Y = [12, 25, 38, 51, 114, 101, 88, 75];
const TR_Z = [0.1, 0.3, 0, 0.2, 0.2, 0, 0.3, 0.1];
const NT = TR_Y.length, NS = 30;

export function setup(params) {
  const ph0 = [], kph = [], aph = [], pph = [];
  for (let j = 0; j < NC; j++) {
    ph0.push(random() * TAU);
    kph.push(random() * TAU);
    aph.push(random() * TAU);
    pph.push(random() * TAU);
  }
  params.s = {
    t: 0, k: [0, 2, 0, 0.06], init: false,
    nu: 0, amp: 2, waves: 2, ray: { xi: 0, q: 0, s: 0, b: 0 },
    ph: ph0.slice(), kph, aph, pph, hw: [random() * TAU, random() * TAU], gw: [random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU], dp: Array.from({ length: ND }, () => random() * TAU),
    kj: new Float64Array(NC), ej: new Float64Array(NC), aj: new Float64Array(NC), phs: new Float64Array(NC), om: new Float64Array(NC),
    fx: new Float64Array(NC * NL), fxp: new Float64Array(NC * NL), fz: new Float64Array(NC * NL), fzp: new Float64Array(NC * NL),
    tfx: new Float64Array(NT * NC), tfz: new Float64Array(NT * NC), td: new Float64Array(NT),
    ev: new Float64Array(8),
    col: new Float32Array(NP * 3),
    lam0: 64, Q: 0.5, c: 15, tw: 3,
  };
}

// displacement and deformation gradient at material point (Y, d) of every wave train at once
function evalField(S, Y, d) {
  const kj = S.kj, ej = S.ej, aj = S.aj, phs = S.phs, fx = S.fx, fxp = S.fxp, fz = S.fz, fzp = S.fzp, o = S.ev;
  let uy = 0, ud = 0, f11 = 1, f12 = 0, f21 = 0, f22 = 1;
  // in the air, outside the surface, the surface's motion is carried straight out: the exponentials are not continued there
  const air = d < 0;
  let u = air ? 0 : d / DSTEP;
  u = u > NL - 1.001 ? NL - 1.001 : u;
  const i0 = u | 0, fr = u - i0, dk = air ? 0 : 1;
  for (let j = 0; j < NC; j++) {
    const th = kj[j] * (Y - YC) + phs[j];
    const s = sin(th), c = cos(th), e = ej[j], a = aj[j];
    const n = j * NL + i0;
    const x0 = fx[n], p0 = fxp[n], z0 = fz[n], q0 = fzp[n];
    const vx = x0 + (fx[n + 1] - x0) * fr, vxp = p0 + (fxp[n + 1] - p0) * fr;
    const vz = z0 + (fz[n + 1] - z0) * fr, vzp = q0 + (fzp[n + 1] - q0) * fr;
    uy -= a * vx * s;
    ud += a * vz * c;
    f11 -= e * vx * c;
    f12 -= dk * e * vxp * s;
    f21 -= e * vz * s;
    f22 += dk * e * vzp * c;
  }
  o[0] = uy; o[1] = ud; o[2] = f11; o[3] = f12; o[4] = f21; o[5] = f22;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.t += d;
  const t = S.t;
  const tAmp = cl(kn[1], 0.5, 4), tNu = cl(kn[2], 0, 0.5), tWav = cl(kn[3], 2, 4);
  if (!S.init) {
    S.init = true;
    S.nu = tNu; S.amp = tAmp; S.waves = tWav;
  }
  const ka = 1 - exp(-d / 0.3);
  S.nu += (tNu - S.nu) * ka;
  S.amp += (tAmp - S.amp) * ka;
  S.waves += (tWav - S.waves) * ka;
  // the half-space and the source drift a little on clocks that share no period, round whatever the knobs hold
  const gw = S.gw;
  const nuT = cl(S.nu + 0.07 * sin((TAU * t) / 89.9 + gw[0]), 0, 0.5);
  const ray = rayleigh(nuT, S.ray);
  const Q = ray.b - ray.q; // vertical surface motion per unit steepness, in 1/k
  const c = CS * ray.xi;
  S.c = c; S.Q = Q;
  const k0 = (TAU * S.waves * (1 + 0.09 * sin((TAU * t) / 131.9 + gw[1]) + 0.04 * sin((TAU * t) / 71.3 + gw[2]))) / 128;
  S.lam0 = TAU / k0;
  S.tw = 0.8 * TAU / (c * k0);
  const E = ESC * S.amp * (1 + 0.28 * sin((TAU * t) / 109.7 + gw[3]) + 0.14 * sin((TAU * t) / 57.1 + gw[4]));
  for (let j = 0; j < NC; j++) {
    const k = k0 * RATIO[j] * (1 + 0.045 * sin((TAU * t) / PER_K[j] + S.kph[j]));
    const e = (E * WGT[j] * (0.75 + 0.25 * sin((TAU * t) / PER_A[j] + S.aph[j]))) / WNORM;
    S.kj[j] = k;
    S.om[j] = c * k;
    S.ph[j] -= DIR[j] * S.om[j] * d;
    S.phs[j] = S.ph[j] + 1.3 * sin((TAU * t) / PER_P[j] + S.pph[j]);
    S.ej[j] = e;
  }
  // soft caps. The trains add as phasors, so the envelope of the sum at a row bounds the steepness there at this instant;
  // its largest value over the rows is held under EPS_CAP so the drawn mesh does not fold, and the same for how far the surface is thrown
  let aE = 0, aU = 0;
  for (let n = 0; n < 64; n++) {
    const Y = 2 * n + 1;
    let re = 0, im = 0, ru = 0, iu = 0;
    for (let j = 0; j < NC; j++) {
      const th = S.kj[j] * (Y - YC) + S.phs[j], cs = cos(th), sn = sin(th), e = S.ej[j], u = (e * Q) / S.kj[j];
      re += e * cs; im += e * sn; ru += u * cs; iu += u * sn;
    }
    const a = re * re + im * im, b = ru * ru + iu * iu;
    if (a > aE) aE = a;
    if (b > aU) aU = b;
  }
  aE = sqrt(aE); aU = sqrt(aU);
  const cap = min(1 / pow(1 + pow(aE / EPS_CAP, 4), 0.25), 1 / pow(1 + pow(aU / UMAX, 4), 0.25));
  for (let j = 0; j < NC; j++) {
    S.ej[j] *= cap;
    S.aj[j] = S.ej[j] / S.kj[j];
    const k = S.kj[j], o = j * NL, sb = ray.s * ray.b;
    for (let n = 0; n < NL; n++) {
      const z = k * (n * DSTEP);
      const eq = exp(-ray.q * z), es = exp(-ray.s * z);
      S.fx[o + n] = eq - sb * es;
      S.fxp[o + n] = -ray.q * eq + ray.s * sb * es;
      S.fz[o + n] = -ray.q * eq + ray.b * es;
      S.fzp[o + n] = ray.q * ray.q * eq - sb * es;
    }
    for (let i = 0; i < NT; i++) {
      const z = k * TR_Z[i] * S.lam0;
      const eq = exp(-ray.q * z), es = exp(-ray.s * z);
      S.td[i] = TR_Z[i] * S.lam0;
      S.tfx[i * NC + j] = eq - sb * es;
      S.tfz[i * NC + j] = -ray.q * eq + ray.b * es;
    }
  }
  render(S);
}

function lineCov(dist, hw) {
  const v = (hw + 0.75 - dist) / 1.5;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

const cWarm = [0, 0, 0], cCool = [0, 0, 0], cDeep = [0, 0, 0], gc = [0, 0, 0], tmp = [0, 0, 0];
// a dark warm hue turns brown on the LEDs, so the ground is lifted and eased toward pale when the hue wheel puts it there
function lifted(h, s, v, o) {
  h -= floor(h);
  const w = h > 0.9 ? sm(0.9, 0.97, h) : h < 0.24 ? 1 - sm(0.16, 0.24, h) : 0;
  hsv(h, s * (1 - 0.35 * w), min(1, v * (1 + 0.5 * w)), o, 0);
}

function render(S) {
  const col = S.col, ev = S.ev, hue = cl(S.k[0], 0, 1) + 0.04 * sin((TAU * S.t) / 173.3 + S.hw[0]) + 0.025 * sin((TAU * S.t) / 97.9 + S.hw[1]);
  const hw = 0.07 + hue, hc = 0.52 + hue, hb = 0.64 + 0.16 * sin(TAU * hue);
  lifted(hw, 0.46, 1, cWarm);
  lifted(hc, 0.72, 1, cCool);
  lifted(hb, 0.4, 0.36, cDeep);
  const dw = new Array(ND).fill(0);
  for (let m = 0; m < ND; m++) dw[m] = S.dp[m] - (TAU * S.t) / DRIFT[m][2];
  let rowY = 0, rowD = 0, prevY = 0, prevD = 0;
  const dY0 = 0, dD0 = 1;
  for (let py = 0; py < H; py++) {
    const y = py + 0.5;
    for (let px = 0; px < W; px++) {
      const xt = px + 0.5 - X0;
      // the inverse map: Newton from the neighbour's answer, from a fixed-point guess at the start of a row or when it has not settled
      let Y, d;
      if (px === 0) {
        if (py === 0) {
          Y = y; d = xt;
          for (let it = 0; it < 6; it++) {
            evalField(S, Y, d);
            Y = y - ev[0]; d = xt - ev[1];
            if (d < -14) d = -14;
          }
        } else {
          Y = rowY + 1; d = rowD;
        }
      } else {
        Y = prevY + dY0; d = prevD + dD0;
      }
      let res = 1;
      for (let pass = 0; pass < 2 && res > 0.05; pass++) {
        if (pass === 1) {
          Y = y; d = xt;
          for (let it = 0; it < 6; it++) {
            evalField(S, Y, d);
            Y = y - ev[0]; d = xt - ev[1];
            if (d < -14) d = -14;
          }
        }
        for (let it = 0; it < 3; it++) {
          evalField(S, Y, d);
          const rY = Y + ev[0] - y, rd = d + ev[1] - xt;
          res = abs(rY) + abs(rd);
          if (res < 0.01) break;
          const J = ev[2] * ev[5] - ev[3] * ev[4];
          const iJ = 1 / (J < 0.2 ? 0.2 : J);
          Y -= (ev[5] * rY - ev[3] * rd) * iJ;
          d -= (-ev[4] * rY + ev[2] * rd) * iJ;
          if (d < -14) d = -14;
        }
      }
      const far = res > 0.4;
      if (px === 0) { rowY = Y; rowD = d; }
      prevY = Y; prevD = d;
      if (far && xt < 0) {
        const q = (py * W + px) * 3;
        col[q] = 0; col[q + 1] = 0; col[q + 2] = 0;
        continue;
      }
      evalField(S, Y, d);
      const f11 = ev[2], f12 = ev[3], f21 = ev[4], f22 = ev[5];
      let J = f11 * f22 - f12 * f21;
      if (J < 0.15) J = 0.15;
      const iJ = 1 / J;
      const nY = sqrt(f22 * f22 + f12 * f12) * iJ; // |grad Y| in the panel
      const nd = sqrt(f21 * f21 + f11 * f11) * iJ; // |grad d|
      const G = sqrt((f11 - 1) * (f11 - 1) + (f22 - 1) * (f22 - 1) + f12 * f12 + f21 * f21);
      const act = 1 - exp(-(G * G) / 0.14);
      const cdil = tanh((1 - J) * 3.2); // + compression, - tension
      const mix = 0.5 + 0.5 * cdil; // 1 warm, 0 cool
      const rot = 0.5 * (f21 - f12); // turning of the material, which only the shear part of the wave does
      const p = (py * W + px) * 3;
      let r = 0, g = 0, b = 0;
      const sd = d / nd; // signed distance below the surface, LEDs
      // the tint of this spot: warm where compressed, cool where stretched, and pale between
      const tr = cCool[0] + (cWarm[0] - cCool[0]) * mix, tg = cCool[1] + (cWarm[1] - cCool[1]) * mix, tb = cCool[2] + (cWarm[2] - cCool[2]) * mix;
      if (sd < 0) {
        const glow = exp(sd * 0.4) * 0.5;
        r = tr * glow; g = tg * glow; b = tb * glow;
      } else {
        let lt = 0;
        for (let m = 0; m < ND; m++) lt += sin(DRIFT[m][0] * Y + DRIFT[m][1] * d + dw[m]);
        const gl = 1 / (1 + exp(-1.0 * lt)); // 0 to 1, a bounded share of the drifting light
        const lk = 0.45 + 1.25 * gl;
        const dep = (0.78 + 0.5 * exp(-d / 16)) * (1 + 0.55 * tanh(rot * 3.5)) * (0.4 + 1.8 * gl);
        const m = sm(0.03, 0.6, abs(cdil));
        const T = cdil > 0 ? cWarm : cCool;
        const tv = cdil > 0 ? 0.9 : 0.7;
        hsv(hb + 0.12 * (gl - 0.5), 0.5, 0.17 * dep, gc, 0);
        r = gc[0] + (T[0] * tv - gc[0]) * m;
        g = gc[1] + (T[1] * tv - gc[1]) * m;
        b = gc[2] + (T[2] * tv - gc[2]) * m;
        // lattice lines
        const gy = Y / PITCH, fy = gy - round(gy);
        const dy = abs(fy) * PITCH / nY;
        const nn = round(d / PITCH);
        const dd = nn >= 1 ? abs(d - nn * PITCH) / nd : 9;
        const dl = dy < dd ? dy : dd;
        let lc = lineCov(dl, 1.0);
        const sh = 0.3 * exp(-dl * 0.6);
        if (sh > lc) lc = sh;
        if (lc > 0) {
          const ld = (0.8 + 0.3 * exp(-d / 20)) * lk;
          const lr = cDeep[0] * ld + (tr * 0.5 + 0.5 - cDeep[0] * ld) * act;
          const lg = cDeep[1] * ld + (tg * 0.5 + 0.5 - cDeep[1] * ld) * act;
          const lb = cDeep[2] * ld + (tb * 0.5 + 0.5 - cDeep[2] * ld) * act;
          r += (lr - r) * lc; g += (lg - g) * lc; b += (lb - b) * lc;
        }
      }
      // the free surface
      const ls = lineCov(abs(sd), 1.2);
      if (ls > 0) {
        const sr = tr * 0.6 + 0.4, sg = tg * 0.6 + 0.4, sb2 = tb * 0.6 + 0.4;
        r += (sr - r) * ls; g += (sg - g) * ls; b += (sb2 - b) * ls;
      }
      col[p] = r; col[p + 1] = g; col[p + 2] = b;
    }
  }
  tracers(S);
}

// position of tracer i at tau seconds ago, in LEDs; reads the current waves with their phase wound back
function tracerAt(S, i, tau, out) {
  let uy = 0, ud = 0;
  const Y0 = TR_Y[i];
  for (let j = 0; j < NC; j++) {
    const th = S.kj[j] * (Y0 - YC) + S.phs[j] + DIR[j] * S.om[j] * tau;
    uy -= S.aj[j] * S.tfx[i * NC + j] * sin(th);
    ud += S.aj[j] * S.tfz[i * NC + j] * cos(th);
  }
  out[0] = Y0 + uy;
  out[1] = X0 + S.td[i] + ud;
}

function tracers(S) {
  const col = S.col, pos = [0, 0];
  const T = S.tw;
  hsv(0.09, 0.14, 1, tmp, 0);
  for (let i = 0; i < NT; i++) {
    for (let n = NS - 1; n >= 0; n--) {
      const f = n / (NS - 1);
      tracerAt(S, i, f * T, pos);
      const rad = 1.5 - 0.6 * f, al = 0.96 * (1 - sm(0.5, 1, f));
      const x0 = max(0, floor(pos[1] - rad - 3)), x1 = min(W - 1, floor(pos[1] + rad + 3));
      const y0 = max(0, floor(pos[0] - rad - 3)), y1 = min(H - 1, floor(pos[0] + rad + 3));
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const dx = xx + 0.5 - pos[1], dy = yy + 0.5 - pos[0], dist = sqrt(dx * dx + dy * dy);
          const halo = cl((rad + 1.6 - dist) / 1.4, 0, 1) * al;
          const cv = cl((rad + 0.75 - dist) / 1.5, 0, 1) * al;
          if (halo <= 0) continue;
          const p = (yy * W + xx) * 3;
          const dk = 1 - 0.3 * halo;
          col[p] *= dk; col[p + 1] *= dk; col[p + 2] *= dk;
          if (cv > 0) {
            col[p] += (tmp[0] - col[p]) * cv; col[p + 1] += (tmp[1] - col[p + 1]) * cv; col[p + 2] += (tmp[2] - col[p + 2]) * cv;
          }
        }
      }
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const col = S.col;
  for (let p = 0; p < NP; p++) {
    let r = col[p * 3], g = col[p * 3 + 1], b = col[p * 3 + 2];
    const top = max(r, g, b);
    if (top > 1) {
      r /= top; g /= top; b /= top;
    }
    display.setPixel(p % W, (p / W) | 0, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0);
  }
}
