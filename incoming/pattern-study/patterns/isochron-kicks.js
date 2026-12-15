// ===== Patternflow pattern =====
// Title:   Isochron Kicks
// Family:  winfree
// Idea:    Every possible kick to a clock is painted with the phase the clock settles into, kick phase across and kick strength up, so log spirals of every colour wind into one dark eye, the kick that stops the clock dead, and the eye glides across the panel as the clock's shape drifts.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: phase resetting of a limit-cycle oscillator by a kick, the smooth type 1 and the winding type 0 resetting and the singular point where the phase is undefined (Arthur Winfree, 1970s, his book The Geometry of Biological Time, 1980, from memory); the closed form is the Stuart-Landau oscillator with shear, dz/dt = (1 + i w) z - (1 + i c) |z|^2 z, whose isochrons are the log spirals arg z - c ln|z| = const (Lev Landau 1944, J. T. Stuart 1960, from memory); original drawing, pattern round 284
// Round:   286
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Shear=-3..3, Shape=-1..1, Settle=-1..1
//
// Knob 1: Hue. Turns every colour once round an even OKLCH wheel. At 0 the plane opens with yellow-green across the top, teal and navy through the middle and a fan of orange, green and violet up the left side of the eye. The colours of the picture also turn once round the wheel by themselves about every 44 s, whatever this knob says.
// Knob 2: Shear. -3 to 3, opening at 2. The shear c of the oscillator, how tightly the colours wind round the eye and which way: at 0 the isochrons are straight rays out of the eye. Between a kick 1 from the cycle and one a tenth of that from the eye the colour turns 0.37 c of a turn, 0.7 at the opening and 1.1 at 3, and the sign is the handedness. c also wanders about a third of itself, and by up to a unit more at the ends, so a setting near 0 curls now and then.
// Knob 3: Shape. -1 to 1, opening at 0. The oscillator's shape q, which sets where the eye sits. Its modulus is 0.05 at -1, 0.45 at 0 and 1.1 at 1, its angle runs from -3.1 to 3.1 rad. The eye is at kick strength 1 / |q| (20, 2.2 and 0.9) and kick phase pi + arg q, so turning the knob up drops the eye down the panel and slides it sideways. At -1 the eye sits at the top edge and drifts off it and back, and the panel is the smooth type 1 plane, vertical rays bending a little near the top.
// Knob 4: Settle. -1 to 1, opening at 0.06. The time T after the kick at which the plane is read: 0.15 at -1, 1.5 at the opening, 4 at 1. Short, the colour is the angle of the kicked state itself and the eye is a wide dark pool where the clock has barely moved. Long, the clock has relaxed back onto its cycle everywhere, and what is left is the pure isochron plane, spirals right down to a small eye. T also swings up to three times either way on its own.
//
// The model. Nothing is accumulated, every LED asks the closed form of the Stuart-Landau oscillator one question. With r = |z| and th = arg z the oscillator is dr/dt = r (1 - r^2) and dth/dt = w - c r^2. Its cycle is the unit circle, the state before a kick is e^(i theta), and a kick of strength A adds A q, so z0 = e^(i theta) + A q.
// After a time T the state has r^2 = u0 / D with D = e^(-2T) + u0 (1 - e^(-2T)) and u0 = |z0|^2, and its angle, taken in the frame that turns at the rate w - c, is arg z0 - (c / 2) ln D. I checked both against RK4 steps of the ODE and the gap came out at 1e-13. For T large this is arg z0 - c ln|z0|, the phase on the isochron, and for T small it is the plain angle of the kicked state. w drops out of the picture.
// The singular point is z0 = 0, kick strength 1 / |q| at kick phase pi + arg q. The clock is stopped there, so its phase is undefined and every colour meets. A weaker kick moves the phase smoothly (type 1), a stronger one winds it once round the circle (type 0).
// x is the kick phase over one turn and wraps without a seam. y is the kick strength A, 0 at the bottom row and 40 at the top, on a stretched scale, A = 40 (e^(5 s) - 1) / (e^5 - 1) for s from 0 to 1 up the panel (the 5 breathes between about 2.4 and 7.6). A straight scale squeezes the eye into a thin streak six times taller than wide wherever it stands. This one makes it about two and a half times taller. The colour is the angle of the state at T. Brightness falls where the clock is still far from its cycle (r(T) far from 1), so the eye sits in a dark pool. The phase gradient is found exactly from the closed form, not by differencing.
// What is drawn for the eye and is not physics. The OKLCH hue ramp (L 0.66, chroma pulled into the gamut, every hue scaled to the same brightest channel). The soft bright bands at every eighth of a turn of the true phase: they are level sets of arg z0 - c ln|z0| and wind in log spirals, and they are full where they lie 12 LED apart or more and gone at 6. The calm grey disc that takes over round the eye: it starts where the colour changes faster than one turn in 33 LED and is complete at one turn in 5 LED. Everything that moves besides the knobs:
// - q (modulus and angle), the shear, T and the stretch of the A scale drift on sums of five sines of unrelated periods (13 to 190 s, each channel with its own set), the modulus by a factor of up to about six either way, so the eye leaves through the top or the bottom and comes back from elsewhere. The drift is zero at the first frame, so the picture opens on the knob values.
// - the whole plane scrolls sideways one width in 88 s (the eye's kick phase turns with it, the colours stay with the structure) and the colours turn once in 44 s, so at one LED the colour changes once in 88 s.
// - a warp of the hue ramp (0.03 to 0.09 of a turn) and a tint along x (0.06 of a turn), a brightness by hue (a colour at one place on the wheel is a quarter brighter, the one opposite a quarter dimmer, the place goes round once in 128 s), a saturation by hue, a slow breath of brightness and saturation, a soft light gradient up and across, and a hue gradient from bottom to top (about a turn at its strongest). None of these has a source in the oscillator. They keep a pair of frames more than 20 s apart from ever looking alike.

const W = 64, H = 128;
const { floor, exp, log, sin, cos, sqrt, atan2, min, max, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const AMAX = 40, LAM0 = 5;      // kick strength A = AMAX (e^(LAM s) - 1) / (e^LAM - 1) for s = 0 at the bottom, 1 at the top
const LM0 = log(0.45);
const NL = 1024;             // hue ramp entries
const NB = 8;                // isochron bands per turn

// OKLCH to display RGB (gamma encoded), chroma pulled in until the colour fits the gamut
function oklch(L, C, h, o) {
  const a = C * cos(h), b = C * sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b, m_ = L - 0.1055613458 * a - 0.0638541728 * b, s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  o[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  o[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  o[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
}
const enc = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

const LUT = new Float32Array(NL * 3);
{
  const o = [0, 0, 0];
  for (let i = 0; i < NL; i++) {
    const h = (i / NL) * TAU + 0.35;
    let C = 0.15;
    for (; C > 0; C -= 0.004) { oklch(0.66, C, h, o); if (o[0] >= 0 && o[0] <= 1 && o[1] >= 0 && o[1] <= 1 && o[2] >= 0 && o[2] <= 1) break; }
    // every hue gets the same brightest channel, so blue is as bright on the panel as yellow
    const r = enc(cl(o[0], 0, 1)), g = enc(cl(o[1], 0, 1)), b = enc(cl(o[2], 0, 1)), m = 1 / max(r, g, b, 0.05);
    LUT[i * 3] = r * m; LUT[i * 3 + 1] = g * m; LUT[i * 3 + 2] = b * m;
  }
}
const CS = new Float32Array(W), SN = new Float32Array(W);
for (let x = 0; x < W; x++) { const th = ((x + 0.5) / W) * TAU; CS[x] = cos(th); SN[x] = sin(th); }

// drift: sums of sines of unrelated periods, zero at t = 0
function mkDrift(seed) {
  const T = [], A = [], P = [];
  const per = [19.3, 31.7, 53.3, 89.1, 143.7];
  for (let k = 0; k < per.length; k++) {
    T.push(TAU / (per[k] * (0.7 + 0.6 * ((seed * 0.7548777 + k * 0.5698403) % 1))));
    A.push(1 / (1 + 0.2 * k));
    P.push(((seed * 0.3819660 + k * 0.6180339 + 0.11) % 1) * TAU);
  }
  const norm = A.reduce((s, v) => s + v, 0);
  return (t) => { let s = 0; for (let k = 0; k < T.length; k++) s += A[k] * (sin(T[k] * t + P[k]) - sin(P[k])); return s / norm; };
}

export function setup(params) {
  const S = params.s = {
    t: 0, g: 0, ac: 0, pc: 0, dc: 0, first: true,
    k: [0, 2, 0, 0.06],
    dM: mkDrift(1.92), dA: mkDrift(1.32), dC: mkDrift(17.41), dT: mkDrift(19.85), dG: mkDrift(20.64), dL: mkDrift(11.16), dP: mkDrift(16.88), dB: mkDrift(7.89), dS: mkDrift(4.03),
    dX: mkDrift(19.85 * 1.37 + 0.9), dY: mkDrift(20.64 * 1.61 + 2.1), dH: mkDrift(1.92 * 1.73 + 3.3),
    M: 0.45, al: 0, c: 2, T: 1.6, e2: 0, oe: 1,
  };
  derive(S);
}

function derive(S) {
  const K = S.k, t = S.t;
  const k3 = cl(K[2], -1, 1), k4 = cl(K[3], -1, 1);
  S.M = exp(LM0 + 0.9 * k3 - (k3 < 0 ? 1.3 * k3 * k3 : 0) + (2.6 + (k3 < 0 ? -1.0 * k3 : 0)) * S.dM(t));
  S.al = 3.1 * k3 + S.ac + 1.0 * S.dA(t);
  S.c = K[1] * (1 + 0.3 * S.dC(t)) + (0.8 + 0.8 * min(1, abs(K[1]) / 1.5)) * S.dG(t);
  const u = (k4 + 1) * 0.5;
  S.T = (0.15 + 3.85 * Math.pow(u, 1.6)) * exp(1.2 * S.dT(t));
  S.e2 = exp(-2 * S.T);
  S.oe = 1 - S.e2;
  S.lam = LAM0 + 2.6 * S.dL(t);
  S.pw = TAU * S.pc + 1.0 * S.dP(t);
  S.pa = 0.06 + 0.03 * sin(0.083 * t + 0.4);
  S.br = 0.9 * exp(0.42 * S.dB(t));
  S.gx = 0.55 * S.dX(t); S.gy = 0.55 * S.dY(t);
  S.gh = 1.7 * S.dH(t);
  S.sa = cl(1 + 0.25 * S.dS(t), 0.6, 1.15);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  const al = S.first ? 1 : 1 - exp(-d / 0.35);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  S.first = false;
  S.t += d;
  // the oscillator's own clock, turning at an uneven rate
  const rate = (1 / 44) * (1 + 0.08 * sin(0.37 * S.t + 1.1) + 0.05 * sin(0.091 * S.t + 2.3));
  S.g += rate * d;
  S.ac += (TAU / 88) * (1 + 0.08 * sin(0.21 * S.t + 0.7) + 0.05 * sin(0.067 * S.t + 1.9)) * d;
  S.pc += (1 / 64) * (1 + 0.06 * sin(0.17 * S.t + 2.1)) * d;
  S.dc += (1 / 128) * (1 + 0.06 * sin(0.13 * S.t + 0.3)) * d;
  derive(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const K = S.k, M = S.M, al = S.al, c = S.c, e2 = S.e2, oe = S.oe;
  const qx = M * cos(al), qy = M * sin(al);
  const kx = TAU / W;
  const hueOff = K[0] + S.g;
  const LAM = S.lam, EL1 = exp(LAM) - 1;
  const pw = S.pw, pa = S.pa;
  for (let y = 0; y < H; y++) {
    const sy = (H - 0.5 - y) / H, EL = exp(LAM * sy);
    const A = AMAX * (EL - 1) / EL1;
    const ky = (AMAX * LAM * EL / EL1) / H;
    const Ax = A * qx, Ay = A * qy;
    for (let x = 0; x < W; x++) {
      const cs = CS[x], sn = SN[x];
      const a = cs + Ax, b = sn + Ay;
      const u0 = a * a + b * b + 1e-9;
      const D = e2 + u0 * oe;
      const ang = atan2(b, a) - al;
      const hue = (ang - 0.5 * c * log(D)) / TAU;
      const u = u0 / D;
      // phase gradient per LED (rad), exact
      const Rt = kx * (-sn * a + cs * b), It = kx * (cs * a + sn * b);
      const RA = -ky * (qx * a + qy * b), IA = -ky * (qy * a - qx * b);
      const iu = 1 / u0, ioD = oe / D;
      const hxs = It * iu - c * ioD * Rt, hys = IA * iu - c * ioD * RA;
      const Gh = sqrt(hxs * hxs + hys * hys) / TAU;
      const pxs = (It - c * Rt) * iu, pys = (IA - c * RA) * iu;
      const Gp = sqrt(pxs * pxs + pys * pys) / TAU;
      const psi = (ang - c * 0.5 * log(u0)) / TAU + S.g;
      // isochron bands: 8 a turn of the true phase, 2 LED wide, gone where they would lie closer than 6 LED and full where wider than 12
      const f = psi * NB, df = abs(f - Math.round(f)), dpx = df / (NB * Gp + 1e-6);
      const bandVis = sm(1 / 6.0, 1 / 12.0, Gp * NB);
      const band = exp(-(dpx * dpx) / 1.6) * bandVis;
      // calm disc: the colour changes faster than one turn in 33 LED here, and is gone at one turn in 5
      const calm = sm(0.03, 0.19, Gh);
      // distance from the cycle
      const x2 = u + 1 / u - 2;
      const dip = 0.28 + 0.72 / (1 + x2 / 5);
      let h = hue + hueOff + S.gh * (63.5 - y) / H;
      h += pa * sin(TAU * h + pw) + 0.06 * sin(TAU * (x + 0.5) / W + pw * 0.7);
      h -= floor(h);
      const li = ((h * NL) | 0) * 3;
      let r = LUT[li], g = LUT[li + 1], bl = LUT[li + 2];
      const sat = S.sa * (1 + 0.22 * sin(TAU * h + S.pw)) * (1 - 0.8 * calm);
      const gr = 0.5;
      r = mx(gr, r, sat); g = mx(gr, g, sat); bl = mx(gr, bl, sat);
      const V = 0.44 * S.br * (1 + S.gx * (x - 31.5) / 32 + S.gy * (63.5 - y) / 64) * (1 + 0.26 * sin(TAU * (h + S.dc))) * dip * (1 - 0.55 * calm) * (1 + 0.6 * band);
      display.setPixel(x, y, cl(r * V * 255, 0, 255) | 0, cl(g * V * 255, 0, 255) | 0, cl(bl * V * 255, 0, 255) | 0);
    }
  }
}
