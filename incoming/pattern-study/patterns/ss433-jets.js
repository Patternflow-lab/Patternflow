// ===== Patternflow pattern =====
// Title:   SS 433 Jets
// Family:  microquasar
// Idea:    Two opposed jets leave a bright core across the panel at a quarter of the speed of light and precess round a cone, and because every knot flies straight along the direction the jet pointed when it left, the knots draw a double corkscrew, blue-white and bright where the jet comes toward you and rose and faint where it goes away, inside a violet cocoon.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: SS 433, the star whose twin jets precess (Abell and Margon, 1979, and Margon and colleagues, from memory); the kinematic model of two jets at 0.26 c that turn round a cone of about 20 degrees every 162 days, the axis about 79 degrees from the line of sight (Milgrom, 1979, and others, from memory); the radio corkscrew of the two jets (Hjellming and Johnston, 1981, from memory); the W50 nebula round it (from memory). Original code, pattern round 283.
// Round:   283
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Precession=0.6..3, Cone=-1..1, Ejection=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel; white stays white. At 0 the core is white-gold, the jet coming toward you blue-white, the one going away rose, and the cocoon deep violet.
// Knob 2: Precession. 0.6 to 3, opening at 2. How fast the jets turn about the axis, 0.19 turns a second per unit: one turn takes 8.8 s at 0.6, 2.6 s at 2 and 1.8 s at 3. A knot flies the same distance whatever the turn, so a faster turn is a tighter helix: the wavelength along the axis is about 87 LED at 0.6 (one slow S across the panel), 26 at 2 and 17 at 3. New knots take the new turn at the core at once, and the ones already out carry the old pitch to the corners in about 6 s.
// Knob 3: Cone. -1 to 1, opening at 0. The half angle of the cone the jets sweep: 20 degrees times exp(0.74 K), so 9.5 degrees at -1 (a wobble on two nearly straight jets), 20 at 0 and 42 at 1 (springs of wide loops that swing off both sides of the panel). A slow wander of up to 25 percent rides on it.
// Knob 4: Ejection. -1 to 1, opening at 0.06. Knots a second on each jet, 2 times 4 to the power K, with the gaps between them jittered by 30 percent: 0.5 at -1, 2.2 at the opening and 8 at 1. At -1 a few big bright beads sit 20 LED apart on a faint ribbon. At 1 the beads run together into a solid ribbon, and each is smaller and softer.
//
// What the picture is. A core near the middle of the panel with a small hot accretion disc seen nearly edge on, white at its heart and gold at its rim, long across the axis. The axis leans 27 to 45 degrees off vertical and the lean, and the core itself by up to 10 LED, wander over 25 to 90 s. One jet runs to the upper right and the other to the lower left, each longer than the panel. A jet is a bright line about 3 LED across inside a soft skin about 10 LED across, laid along the curve of its knots, with a bead on it at every knot and a short tail pointing back at the core along the knot's own straight flight. The jet toward you is bright and blue-white, the one away is fainter and rose, and along each ribbon the colour and brightness swell and sink as the turn points the knots toward and away from you. A violet cocoon fills the panel, long along the axis, with a faint rim and streaks that grow and fade along it.
// The model. Each tick of 1/40 s the jet's direction is n = cos(a) A + sin(a) (cos(P) P1 + sin(P) P2), where A is the axis tipped e out of the plane of the sky toward you, P1 and P2 are the two directions square to it, and the phase P gains the turn rate each tick. The tick's sky components (along the axis, across it) and its line of sight component c are stored. A knot sits at 10.5 LED a second times its age along that stored direction, the age divided by 1 - 0.26 c for the light travel time, so the jet coming at you looks stretched out. Jet two is jet one turned over (n to -n), so its c is -c. The ribbon is the line through every stored direction at once, so it is where the knots of every age are, and its brightness per length falls where the line is stretched, as the density of knots does. Brightness is the Doppler factor D = 1 / (1.036 (1 - 0.26 c)) to the fourth power. Colour runs from rose at c = -0.45 through lilac-white to blue-white at 0.5. All of this is the kinematics of the model and not an approximation to it: the wavelength is about 2 pi v cos(a) over the turn rate, the amplitude grows in proportion to the distance, and the jets are point symmetric. Whenever the tilt is smaller than the cone's half angle, part of each ribbon crosses the plane of the sky, and its colour swings through white to the other end of the palette.
// What is not exact. The 162 day turn is run in about 3 s, and the speed of 0.26 c is 10.5 LED a second. The axis is tipped 12 to 28 degrees out of the sky instead of 11. The fourth power is steeper than the real boost, and the jet going away is lifted by half again so that it can be seen, and these two are for the eye. The turn rate, cone, tilt, lean, core and flares wander on periods from 13 to 97 s that do not divide one another, and the cone and tilt wander is added to the model. The bead sizes and tails, the glow round the ribbon, the core, the cocoon and its streaks and all the colours are for the picture.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, sqrt, exp, sin, cos, min, max, abs, PI, pow, hypot } = Math;
const TAU = 2 * PI, DEG = PI / 180;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rnd = () => Math.random();
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;

const CX0 = 32, CY0 = 64;          // where the core stands, near the middle
const BETA = 0.26, GAM = 1 / sqrt(1 - BETA * BETA);
const VS = 10.5;                   // LED a second at the knot's own speed
const DT = 1 / 40;                 // one tick
const TMAX = 9.4;                  // a knot is dropped at this age
const NREC = ceil(TMAX / DT) + 3;
const NKN = 90;
const TAUF = 8.5;                  // the ribbon fades with age on this time

// cocoon: an 33 x 65 grid of nodes 2 LED apart, a lattice of slow filaments
const GX = 33, GY = 65;
const LA = 8, LB = 14;              // the filament lattice, along and across the axis
const LCA = 30, LCB = 8;          // its cell size in LED


// colours of a jet by c: rose, lilac-white, blue-white
const JR = [1.0, 0.4, 0.5], JM = [0.95, 0.82, 1.0], JB = [0.55, 0.78, 1.0];

function setup(params) {
  const S = {
    t: 0, first: true, k: null, acc: 0,
    psi: rnd() * TAU, ph: [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU],
    fl: 0, kt: 0.3,
    ru: new Float32Array(NREC), rw: new Float32Array(NREC), rc: new Float32Array(NREC), rf: new Float32Array(NREC), rt: new Float32Array(NREC),
    rh: 0, rn: 0,
    kn: [],
    ou: new Float32Array(LA * LB), ou2: new Float32Array(LA * LB),
    // wandering things, set each tick
    cx: 32, cy: 64, phi: 34 * DEG, eps: 20 * DEG, cone: 20 * DEG, spin: 1, pw: 1,
    acr: new Float32Array(NPX), acg: new Float32Array(NPX), acb: new Float32Array(NPX),
    hr: new Float32Array(GX * GY), hg: new Float32Array(GX * GY), hb: new Float32Array(GX * GY),
    cr: new Float32Array(GX * GY), cg: new Float32Array(GX * GY), cb: new Float32Array(GX * GY),
    pxA: new Float32Array(NREC), pyA: new Float32Array(NREC), pxB: new Float32Array(NREC), pyB: new Float32Array(NREC),
    wA: new Float32Array(NREC), wB: new Float32Array(NREC), tA: new Float32Array(NREC), tB: new Float32Array(NREC),
    ageA: new Float32Array(NREC),
    flick: 1,
  };
  for (let i = 0; i < S.ou.length; i++) { S.ou[i] = gauss() * 0.95; S.ou2[i] = gauss() * 0.95; }
  params.s = S;
}

// slow wanders, sums of sines whose periods do not divide each other
function wander(S) {
  const t = S.t, p = S.ph;
  S.phi = (36 + 5.4 * sin(TAU * t / 89.3 + p[0]) + 2.8 * sin(TAU * t / 47.1 + p[1]) + 1.2 * sin(TAU * t / 23.7 + p[2])) * DEG;
  S.cx = CX0 + 5 * sin(TAU * t / 71.3 + p[6]) + 2.6 * sin(TAU * t / 33.7 + p[8]);
  S.cy = CY0 + 6.5 * sin(TAU * t / 57.9 + p[9]) + 3 * sin(TAU * t / 27.1 + p[3]);
  S.eps = (20 + 5 * sin(TAU * t / 61.7 + p[3]) + 2.6 * sin(TAU * t / 29.3 + p[4])) * DEG;
  S.spin = 1 + 0.15 * sin(TAU * t / 37.9 + p[5]) + 0.08 * sin(TAU * t / 17.3 + p[6]) + 0.05 * sin(TAU * t / 96.7 + p[7]);
  S.cone = 1 + 0.12 * sin(TAU * t / 53.1 + p[8]) + 0.08 * sin(TAU * t / 21.7 + p[9]) + 0.05 * sin(TAU * t / 13.1 + p[0]);
  S.pw = 1 + 0.2 * sin(TAU * t / 31.3 + p[1]) + 0.14 * sin(TAU * t / 12.9 + p[5]);
}

function tick(S) {
  const K = S.k;
  S.t += DT;
  wander(S);
  const omega = TAU * 0.19 * K[1] * S.spin;
  S.psi += omega * DT;
  const th = 20 * DEG * exp(0.74 * K[2]) * S.cone;
  const ca = cos(th), sa = sin(th), ce = cos(S.eps), se = sin(S.eps);
  const cp = cos(S.psi), sp = sin(S.psi);
  const u = ca * ce - sa * cp * se, w = sa * sp, c = ca * se + sa * cp * ce;
  // the power of the jet: a slow flare, a fast one
  S.fl += (-S.fl / 1.6) * DT + 0.95 * sqrt(2 * DT / 1.6) * gauss();
  const f = S.pw * min(2.2, exp(0.85 * S.fl));
  S.rh = (S.rh + 1) % NREC;
  const i = S.rh;
  S.ru[i] = u; S.rw[i] = w; S.rc[i] = c; S.rf[i] = f; S.rt[i] = S.t;
  if (S.rn < NREC) S.rn++;
  // knots
  S.kt -= DT;
  if (S.kt <= 0) {
    const rate = 2 * pow(4, K[3]);
    S.kt += (0.7 + 0.6 * rnd()) / rate;
    S.kn.push({ te: S.t, u, w, c, f: 0.45 + 1.4 * rnd() * rnd() + 0.3 * rnd(), rate });
    if (S.kn.length > NKN) S.kn.shift();
  }
  while (S.kn.length && S.t - S.kn[0].te > TMAX) S.kn.shift();
  // the slow filaments of the cocoon
  const ou = S.ou, al = DT / 9, sd = 0.95 * sqrt(2 * al);
  const ou2 = S.ou2;
  for (let q = 0; q < ou.length; q++) { ou[q] += -ou[q] * al + sd * gauss(); ou2[q] += -ou2[q] * al + sd * gauss(); }
  S.flick = 1 + 0.09 * sin(5.3 * S.t + S.ph[2]) + 0.06 * sin(8.9 * S.t + S.ph[4]) + 0.04 * sin(13.7 * S.t + S.ph[7]);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.3);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    for (let n = 0; n < 26 * 40; n++) tick(S);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { tick(S); S.acc -= DT; }
}

// ---- the picture

function jetColor(c, out) {
  const t = sm(-0.45, 0.5, c);
  const m = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  const A = t < 0.5 ? JR : JM, B = t < 0.5 ? JM : JB;
  out[0] = A[0] + (B[0] - A[0]) * m; out[1] = A[1] + (B[1] - A[1]) * m; out[2] = A[2] + (B[2] - A[2]) * m;
}

const dopp = (c) => {
  const D = 1 / (GAM * (1 - BETA * c)), D2 = D * D;
  return D2 * D2 * 1.2;
};

const TMPC = [0, 0, 0];

// one round splat into the frame: amplitude a at a point, kernel (1 - d2/r2)^2
function splat(S, x, y, r, cr, cg, cb) {
  const R = S.acr, G = S.acg, B = S.acb;
  const x0 = max(0, floor(x - r)), x1 = min(W - 1, floor(x + r)), y0 = max(0, floor(y - r)), y1 = min(H - 1, floor(y + r));
  const r2 = r * r;
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y, dy2 = dy * dy;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x, d2 = dx * dx + dy2;
      if (d2 >= r2) continue;
      const t = 1 - d2 / r2, k = t * t, i = yy * W + xx;
      R[i] += cr * k; G[i] += cg * k; B[i] += cb * k;
    }
  }
}

// a splat into the grid of nodes 2 LED apart (node g stands at LED 2g + 1), for the wide soft skin
function glow(S, x, y, r, cr, cg, cb) {
  const gx = (x - 1) / 2, gy = (y - 1) / 2, rr = r / 2;
  const x0 = max(0, floor(gx - rr)), x1 = min(GX - 1, ceil(gx + rr)), y0 = max(0, floor(gy - rr)), y1 = min(GY - 1, ceil(gy + rr));
  const r2 = rr * rr;
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy - gy;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx - gx, d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const t = 1 - d2 / r2, k = t * t, i = yy * GX + xx;
      S.hr[i] += cr * k; S.hg[i] += cg * k; S.hb[i] += cb * k;
    }
  }
}

function jetPos(S, side, u, w, c, age, sa, ca) {
  const CX = S.cx, CY = S.cy;
  // sky position of a knot of this age, light travel time included
  const sg = side;
  const L = VS * age / (1 - BETA * sg * c);
  const lu = sg * L * u, lw = sg * L * w;
  // the axis points up and to the right: a = (sin phi, -cos phi), p = (cos phi, sin phi)
  return [CX + lu * sa + lw * ca, CY - lu * ca + lw * sa];
}

function drawJets(S) {
  const sa = sin(S.phi), ca = cos(S.phi);
  const N = S.rn, t = S.t;
  const rate = 2 * pow(4, S.k[3]);
  const bs = pow(2.2 / rate, 0.45);
  for (let side = 1; side >= -1; side -= 2) {
    // positions along the ribbon, newest first
    const PX = side > 0 ? S.pxA : S.pxB, PY = side > 0 ? S.pyA : S.pyB, WT = side > 0 ? S.wA : S.wB, CT = side > 0 ? S.tA : S.tB;
    let n = 0;
    for (let k = 0; k < N; k++) {
      const i = (S.rh - k + NREC) % NREC, age = t - S.rt[i];
      if (age > TMAX) break;
      const c = side * S.rc[i];
      const p = jetPos(S, side, S.ru[i], S.rw[i], S.rc[i], age, sa, ca);
      PX[n] = p[0]; PY[n] = p[1];
      const fade = exp(-age / TAUF) * (1 - sm(TMAX - 2.2, TMAX, age));
      WT[n] = S.rf[i] * dopp(c) * fade * (side > 0 ? 1 : 1.5);
      CT[n] = c;
      S.ageA[n] = age;
      n++;
    }
    const base = 0.72;
    // the ribbon, a splat every 0.9 LED along each segment
    for (let k = 1; k < n; k++) {
      const x0 = PX[k - 1], y0 = PY[k - 1], x1 = PX[k], y1 = PY[k];
      if ((x0 < -8 && x1 < -8) || (x0 > W + 8 && x1 > W + 8) || (y0 < -8 && y1 < -8) || (y0 > H + 8 && y1 > H + 8)) continue;
      const len = hypot(x1 - x0, y1 - y0);
      const m = max(1, ceil(len / 0.9));
      const ds = len / m;
      const stretch = max(1, len / (VS * DT * 1.0));
      const kk = cl(1.4 / sqrt(stretch), 0.3, 1.5);
      for (let q = 0; q < m; q++) {
        const f = (q + 0.5) / m;
        const x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
        const wt = (WT[k - 1] + (WT[k] - WT[k - 1]) * f) * kk;
        const age = S.ageA[k - 1] + (S.ageA[k] - S.ageA[k - 1]) * f;
        const r = 2.3 + 0.13 * age;
        jetColor(CT[k - 1] + (CT[k] - CT[k - 1]) * f, TMPC);
        const a = base * wt * ds / (1.0667 * r);
        splat(S, x, y, r, TMPC[0] * a, TMPC[1] * a, TMPC[2] * a);
        if ((q & 1) === 0) {
          // a wider, fainter skin round the bright line, on the coarse grid
          const rw = 5.6 + 0.24 * age, aw = 0.3 * wt * ds * 2 / (1.0667 * rw);
          glow(S, x, y, rw, (0.7 * TMPC[0] + 0.1) * aw, (0.7 * TMPC[1] + 0.03) * aw, (0.7 * TMPC[2] + 0.3) * aw);
        }
      }
    }
    // the beads: the knots, each on the ribbon at its age, with a short tail back along its own flight
    for (let q = 0; q < S.kn.length; q++) {
      const kn = S.kn[q], age = t - kn.te;
      if (age < 0.05 || age > TMAX) continue;
      const c = side * kn.c;
      const p = jetPos(S, side, kn.u, kn.w, kn.c, age, sa, ca);
      if (p[0] < -6 || p[0] > W + 6 || p[1] < -6 || p[1] > H + 6) continue;
      const fade = exp(-age / TAUF) * (1 - sm(TMAX - 2.2, TMAX, age)) * sm(0.05, 0.5, age);
      const wt = kn.f * dopp(c) * fade * bs * (side > 0 ? 1 : 1.5);
      jetColor(c, TMPC);
      const r = (2.1 + 0.1 * age + 0.8 * (kn.f - 0.8)) * (1 + 0.25 * (1 - bs));
      const a = 1.0 * wt;
      // a bead is paler than the ribbon, so it reads as a hot knot
      splat(S, p[0], p[1], r, (TMPC[0] * 0.7 + 0.3) * a, (TMPC[1] * 0.7 + 0.3) * a, (TMPC[2] * 0.7 + 0.3) * a);
      // the tail, along the straight line back to the core
      const dx = p[0] - S.cx, dy = p[1] - S.cy, dl = hypot(dx, dy) || 1;
      for (let z = 1; z <= 2; z++) {
        const off = 1.7 * z;
        if (off > dl) break;
        splat(S, p[0] - dx / dl * off, p[1] - dy / dl * off, r * 0.8, TMPC[0] * a * 0.2 / z, TMPC[1] * a * 0.2 / z, TMPC[2] * a * 0.2 / z);
      }
    }
  }
}

function drawCore(S) {
  const CX = S.cx, CY = S.cy;
  const sa = sin(S.phi), ca = cos(S.phi), R = S.acr, G = S.acg, B = S.acb, fk = S.flick;
  // an accretion disc seen nearly edge on: long across the axis, short along it
  for (let y = max(0, floor(CY) - 17); y < min(H, floor(CY) + 17); y++) {
    for (let x = max(0, floor(CX) - 17); x < min(W, floor(CX) + 17); x++) {
      const dx = x + 0.5 - CX, dy = y + 0.5 - CY;
      const al = dx * sa - dy * ca, pr = dx * ca + dy * sa;       // along the axis, across it
      const e1 = exp(-(al * al / 5.5 + pr * pr / 30));            // the hot heart
      const e2 = exp(-(al * al / 22 + pr * pr / 110));            // the gold rim
      const i = y * W + x;
      R[i] += fk * (1.5 * e1 + 0.85 * e2);
      G[i] += fk * (1.35 * e1 + 0.58 * e2);
      B[i] += fk * (1.05 * e1 + 0.2 * e2);
    }
  }
}

function drawCocoon(S) {
  const CX = S.cx, CY = S.cy;
  const sa = sin(S.phi), ca = cos(S.phi), ou = S.ou, ou2 = S.ou2;
  const rise = 1 + 0.12 * sin(0.21 * S.t + S.ph[3]) + 0.08 * sin(0.083 * S.t + S.ph[6]);
  const fk = S.flick;
  for (let gy = 0; gy < GY; gy++) {
    const y = gy * 2 + 1;
    for (let gx = 0; gx < GX; gx++) {
      const x = gx * 2 + 1, dx = x - CX, dy = y - CY;
      const s = dx * sa - dy * ca, q = dx * ca + dy * sa;          // along and across the axis
      const e2 = (s * s) / (72 * 72) + (q * q) / (32 * 32);
      const env = exp(-0.9 * e2);
      const e = sqrt(e2);
      const rim = exp(-((e - 1.05) * (e - 1.05)) / 0.07);
      // filaments: a lattice drawn long along the axis
      const fa = cl(s / LCA + (LA - 1) / 2, 0, LA - 1.001), fb = cl(q / LCB + (LB - 1) / 2, 0, LB - 1.001);
      const ia = floor(fa), ib = floor(fb), ta = fa - ia, tb = fb - ib;
      const n = (ou[ib * LA + ia] * (1 - ta) + ou[ib * LA + ia + 1] * ta) * (1 - tb) + (ou[(ib + 1) * LA + ia] * (1 - ta) + ou[(ib + 1) * LA + ia + 1] * ta) * tb;
      const n2 = (ou2[ib * LA + ia] * (1 - ta) + ou2[ib * LA + ia + 1] * ta) * (1 - tb) + (ou2[(ib + 1) * LA + ia] * (1 - ta) + ou2[(ib + 1) * LA + ia + 1] * ta) * tb;
      const dens = (0.8 + 0.2 * env) * rise * cl(1 + 1.0 * n, 0.4, 2.4) + 0.14 * rim * (1 + 0.5 * n);
      const tr = cl(1 + 0.2 * n2, 0.7, 1.45), tb2 = cl(1 - 0.1 * n2, 0.85, 1.15);
      // the warm halo of the core, and the glow of the ribbons from the coarse grid
      const hw = fk * 0.34 * exp(-(s * s / 70 + q * q / 260));
      const i = gy * GX + gx;
      S.cr[i] = dens * (0.17 + 0.07 * rim) * tr + hw + S.hr[i];
      S.cg[i] = dens * 0.05 + hw * 0.5 + S.hg[i];
      S.cb[i] = dens * (0.33 + 0.05 * rim) * tb2 + hw * 0.4 + S.hb[i];
    }
  }
}

// 1 - exp(-1.2 x) on a table, x from 0 to 5
const TML = 1024, TMS = TML / 5;
const TM = new Float32Array(TML + 2);
for (let i = 0; i < TML + 2; i++) TM[i] = 1 - exp(-1.2 * i / TMS);
const tone = (x) => {
  if (x <= 0) return 0;
  const f = x * TMS;
  if (f >= TML) return TM[TML];
  const i = f | 0, t = f - i;
  return TM[i] + (TM[i + 1] - TM[i]) * t;
};

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  S.acr.fill(0); S.acg.fill(0); S.acb.fill(0);
  S.hr.fill(0); S.hg.fill(0); S.hb.fill(0);
  drawJets(S);
  drawCocoon(S);
  drawCore(S);
  // hue: a turn about the grey axis keeps the sum of the channels
  const h = TAU * S.k[0], c = cos(h), s = sin(h) * 0.57735, k = (1 - c) / 3;
  const m00 = c + k, m01 = k - s, m02 = k + s, m10 = k + s, m11 = c + k, m12 = k - s, m20 = k - s, m21 = k + s, m22 = c + k;
  const R = S.acr, G = S.acg, B = S.acb, CR = S.cr, CG = S.cg, CB = S.cb;
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / 2 - 0.5, y0 = min(GY - 2, max(0, floor(fy))), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const fx = (x + 0.5) / 2 - 0.5, x0 = min(GX - 2, max(0, floor(fx))), tx = fx - x0, j = y0 * GX + x0;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      const r = R[i] + CR[j] * w00 + CR[j + 1] * w10 + CR[j + GX] * w01 + CR[j + GX + 1] * w11;
      const g = G[i] + CG[j] * w00 + CG[j + 1] * w10 + CG[j + GX] * w01 + CG[j + GX + 1] * w11;
      const b = B[i] + CB[j] * w00 + CB[j + 1] * w10 + CB[j + GX] * w01 + CB[j + GX + 1] * w11;
      const rr = tone(m00 * r + m01 * g + m02 * b), gg = tone(m10 * r + m11 * g + m12 * b), bb = tone(m20 * r + m21 * g + m22 * b);
      display.setPixel(x, y, rr * 255 + 0.5 | 0, gg * 255 + 0.5 | 0, bb * 255 + 0.5 | 0);
    }
  }
}
