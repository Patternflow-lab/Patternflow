// ===== Patternflow pattern =====
// Title:   Hertz Dipole
// Family:  hertzdipole
// Idea:    The electric field lines of a radiating dipole lying across the panel, drawn as glowing contour lines of its flux function: near the source they are the static dipole's loops, then every half cycle a loop closes, pinches off the source and runs up or down the panel at the speed of light while the next one forms, with the magnetic field as a magenta and indigo wash of expanding petals under the lines and sideways nulls where no line reaches.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the oscillating electric dipole and the pictures of its field lines that detach and travel away (Heinrich Hertz, 1889, 'Die Kraefte elektrischer Schwingungen, behandelt nach der Maxwell'schen Theorie', from memory); the field lines of an axisymmetric solenoidal field as the level sets of a flux function, here Psi = sin^2(theta) [p(t_r)/r + p'(t_r)/c], the form Hertz's own figure is drawn from (from memory); the retarded time t_r = t - r/c (L. Lorenz 1867, A. Lienard 1898 and E. Wiechert 1900, from memory); simplified: the dipole moment p(t) = A(t) cos(Phi(t)) is a chirp, its frequency wandering by +-25 % on three slow clocks and its amplitude on two, with the phase integrated and read at the retarded time so the loops stay consistent; the near-zone 1/r singularity is softened inside 1.5 LED, the magnetic wash has its 1/r fall-off divided out and its sin(theta) lifted to 0.65 + 0.35 sin(theta) so that it reaches the corners and the nulls, and the source drifts a few LED round the middle
// Round:   328
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wave=1..3, Lines=-1..1, Tilt=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel with its brightness kept; at 0 the lines run cyan to white, the magnetic wash is magenta where B points out of the panel and indigo where it points in, and the source is a pale ice glow.
// Knob 2: Wave. 1 to 3, opening at 2. The wavelength of the radiation in LED: 18 at 1, 33 at 2, 60 at 3, a factor 1.83 for each unit, with the wave speed fixed at 15 LED a second, so a turn of the knob is a change of frequency from 0.83 Hz to 0.25 Hz and the new wavelength runs outward from the source as a front; the chirp is on top.
// Knob 3: Lines. -1 to 1, opening at 0. The spacing of the level lines of the flux function, from 0.84 at -1 to 0.40 at 1 in units of the knob wavenumber k, never finer than 15 / wavelength so that two levels stay 2.4 LED apart across a zero shell: a loop holds one or two nested contours at -1, two at the opening and three or four at 1 when the wavelength is long, and where lines crowd they melt into a bright band.
// Knob 4: Tilt. -1 to 1, opening near 0. The angle of the dipole axis, 0 across the panel and 46 degrees either way at the ends, turning the whole picture: the radiation lobes swing from up and down toward the sides and the nulls from the left and right edges toward the corners. Three slow drifts of 13, 8 and 5 degrees ride on top, so even at the ends the axis keeps turning.
//
// The picture. A point dipole sits in the middle of the panel, its moment p(t) = A(t) cos(Phi(t)) lying
// along an axis that is horizontal at the opening. With r the distance from it, theta the angle from
// the axis and t_r = t - r/c the retarded time, the electric field is divergence free and its lines
// are the level sets of
//   Psi(r, theta, t) = sin^2(theta) * [ p(t_r)/r + p'(t_r)/c ],
// which for a steady tone is sin^2(theta) [ cos(kr - wt)/r + k sin(kr - wt) ]. Close in (k r small)
// that is sin^2(theta) cos(wt)/r, the contours of a static dipole, petals that all leave the source
// along the axis; far out it is k sin^2(theta) sin(kr - wt), loops of constant amplitude that travel
// outward. The lines are drawn at Psi = (n + 1/2) dPsi, never at zero, so the zero shells and the
// axis are not lines and the picture does not read as rings: each cell between two zero shells holds
// closed loops, pinched at the middle by sin^2(theta), and the sector within about 30 degrees of the
// axis is empty of lines, the null. Each LED takes the distance to the nearest level, d = |Psi - level| /
// |grad Psi|, from the analytic gradient (the radial part sin^2(theta) dg/dr with
// dg/dr = -p/r^2 - p'/(c r) - p''/c^2, the tangential part 2 sin(theta) cos(theta) g / r; the
// numbers were checked against E . grad Psi = 0 for a chirped, amplitude-modulated p to 2e-5), and
// shades a Gaussian line of 2 LED across at half height. Where two levels come closer than about
// 3 LED, as at the zero shells and near the source, the contrast fades into half the mean coverage,
// so a crowd of lines becomes one bright band and never an aliased comb. The spacing dPsi is the
// Lines knob in units of the knob's k, breathing by 16 % and 12 % on clocks of 53.7 and 31.3 s,
// and is kept from falling below 15 / wavelength (a smooth maximum), which is what stops the
// short wavelengths from filling with lines.
// The clocks. Phi is the integral of w(t) = w0 (1 + 0.25 m(t)), m a sum of three sines of periods
// 17.3, 29.1 and 47.9 s, and the field at distance r is read from a 6 s history of p, p' and p'' at
// t - r/c, so a loop made when the frequency was high keeps its short wavelength as it climbs
// the panel and the picture never repeats. A(t) = 1.15 + 0.12 sin + 0.08 sin on periods of
// 13.1 and 23.7 s, so loops gain and lose a nested contour as the drive swells. The axis drifts on
// three clocks of 41.3, 67.1 and 23.9 s, and the source itself wanders up to 7.5 LED across and
// 10 LED along on four clocks of 71.3, 43.7, 58.9 and 37.1 s, far slower than the wave, so the
// retarded picture round it holds. The wash gain breathes on 37.9 and 59.3 s. Every clock starts
// anywhere except those of the axis and the source, which start at rest, and the chirp and the
// drive, which start a little high, so the opening picture is the symmetric one with two nested
// loops in every cell.
// The magnetic field. B_phi is azimuthal, so it points into and out of the panel:
//   B = sin(theta) [ p'(t_r)/(c r) + p''(t_r)/c^2 ]
// with its 1/r fall-off divided out and sin(theta) lifted to 0.65 + 0.35 sin(theta), so on the axis
// it is dimmed to two thirds and not put out. Its sign picks magenta (out of the panel, bright) or
// indigo (into it, darker), its size (through tanh) the brightness. The expanding petals alternate
// out and in, and sit on the zero shells of Psi, where the lines crowd, while the loop centres,
// where the electric field vanishes, sit on the zero crossings of B. Twenty slow fog lobes, each on
// its own clocks (periods 29 to 110 s), lay deep blue and violet under the nulls and the corners.
// The source is a soft glow of 1.6 and 4 LED, breathing with |p|.

const W = 64, H = 128, N = W * H;
const { floor, abs, exp, sqrt, sin, cos, min, max, PI, tanh, pow } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const rnd = () => Math.random();
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const OPEN = [0, 2, 0, 0.06];
const CX = 32, CY = 64; // the panel's middle, which the source drifts round
const C = 15; // wave speed, LED a second
const IC = 1 / C;
const HS = 1 / 60; // history step, seconds
const HL = 512, HM = HL - 1; // history ring, power of two; 8.5 s
const RSOFT = 1.5; // the singular centre is softened inside this, LED
const SIG = 0.849; // line sigma: 2 LED across at half height
const PRERUN = 12; // seconds run before the first frame
const NFOG = 20;
const MAXTILT = 0.8; // 46 degrees

// the three chirp clocks and the two amplitude clocks, seconds
const CHIRP = [
  { a: 0.5, T: 17.3, ph: 0 },
  { a: 0.3, T: 29.1, ph: 0 },
  { a: 0.2, T: 47.9, ph: 0 },
];
const AMP = [
  { a: 0.12, T: 13.1, ph: 0 },
  { a: 0.08, T: 23.7, ph: 0 },
];
const DRIFT = [
  { a: 0.22, T: 41.3, ph: 0 },
  { a: 0.14, T: 67.1, ph: 0 },
  { a: 0.08, T: 23.9, ph: 0 },
];
// the level spacing and the wash gain breathe on clocks of their own
const SRCX = [
  { a: 5, T: 71.3, ph: 0 },
  { a: 2.5, T: 43.7, ph: 0 },
];
const SRCY = [
  { a: 7, T: 58.9, ph: 0 },
  { a: 3, T: 37.1, ph: 0 },
];
const BREATH = [
  { a: 0.16, T: 53.7, ph: 0 },
  { a: 0.12, T: 31.3, ph: 0 },
];
const GAIN = [
  { a: 0.22, T: 37.9, ph: 0 },
  { a: 0.12, T: 59.3, ph: 0 },
];

// ---- colours (Hue turns them all round the wheel, luma kept) ------------------------------
const BASE = [3, 4, 12];
const FOGC = [
  [12, 9, 38],
  [19, 7, 42],
  [6, 19, 40],
];
const WASH_P = [255, 36, 178]; // B out of the panel: magenta
const WASH_N = [26, 36, 128]; // B into the panel: indigo, darker than the magenta
const LINE0 = [34, 208, 255]; // a shallow loop: cyan
const LINE1 = [238, 255, 255]; // the deepest contour: white
const GLOW = [208, 244, 255];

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
let P = null;
function buildPalette(h) {
  setHue(h);
  P = {
    base: rot(BASE), fog: FOGC.map(rot), wp: rot(WASH_P), wn: rot(WASH_N),
    l0: rot(LINE0), l1: rot(LINE1), glow: rot(GLOW),
  };
}

// ---- the geometry, laid out again each frame round the drifting source ---------------------
const DX = new Float32Array(N), DY = new Float32Array(N), R2 = new Float32Array(N), IR = new Float32Array(N);
const RR = new Float32Array(N), IRR = new Float32Array(N), RF = new Float32Array(N);
function layout(cx, cy) {
  for (let y = 0; y < H; y++) {
    const dy = y + 0.5 - cy;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const dx = x + 0.5 - cx;
      DX[i] = dx; DY[i] = dy;
      const r2 = dx * dx + dy * dy + 1e-4;
      R2[i] = r2;
      const rt = sqrt(r2), rs = sqrt(r2 + RSOFT * RSOFT);
      IR[i] = 1 / rt;
      RF[i] = rt / rs; // d(rr)/dr, the chain-rule factor of the softened radius
      RR[i] = rs;
      IRR[i] = 1 / rs;
    }
  }
}

// ---- the dipole and its history -----------------------------------------------------------
const P0 = new Float32Array(HL), P1 = new Float32Array(HL), P2 = new Float32Array(HL);

function sumS(list, t) {
  let v = 0;
  for (const c of list) v += c.a * sin((TAU * t) / c.T + c.ph);
  return v;
}
function sumD(list, t) {
  let v = 0;
  for (const c of list) v += c.a * ((TAU / c.T) * cos((TAU * t) / c.T + c.ph));
  return v;
}
function sumDD(list, t) {
  let v = 0;
  for (const c of list) v -= c.a * ((TAU / c.T) * (TAU / c.T) * sin((TAU * t) / c.T + c.ph));
  return v;
}

// one history sample at t = n HS: the frequency, the phase integrated, and p, p', p''
function sample(st) {
  const n = st.n + 1;
  st.n = n;
  const t = n * HS;
  // the knob's wavelength reaches the frequency through a 0.45 s filter
  const k = 1 - exp(-HS / 0.45);
  const dw0 = (st.w0t - st.w0) / 0.45;
  st.w0 += (st.w0t - st.w0) * k;
  const m = sumS(CHIRP, t), dm = sumD(CHIRP, t);
  const g = 1 + 0.25 * m;
  const w = st.w0 * g;
  const dw = dw0 * g + st.w0 * 0.25 * dm;
  st.phi += w * HS;
  const A = 1.15 + sumS(AMP, t), dA = sumD(AMP, t), ddA = sumDD(AMP, t);
  const cp = cos(st.phi), sp = sin(st.phi);
  const i = n & HM;
  P0[i] = A * cp;
  P1[i] = dA * cp - A * w * sp;
  P2[i] = ddA * cp - 2 * dA * w * sp - A * dw * sp - A * w * w * cp;
}

function advance(st, kn, dt) {
  st.t += dt;
  const k = 1 - exp(-dt / 0.35);
  st.w0t = (TAU * C) / kn.lam;
  st.s += (kn.s - st.s) * k;
  st.tilt += (kn.tilt - st.tilt) * k;
  while ((st.n + 1) * HS <= st.t) sample(st);
}

function initState(kn) {
  // the chirp starts a little high, the drive at its largest, so the opening picture has two
  // nested loops in every cell; every other clock starts anywhere
  const t0 = PRERUN + 2;
  const c0 = [0.3, -0.3, 0];
  CHIRP.forEach((c, i) => { c.ph = Math.asin(c0[i]) - (TAU * t0) / c.T; });
  AMP.forEach((c) => { c.ph = PI / 2 - (TAU * t0) / c.T; });
  for (const c of BREATH) c.ph = TAU * rnd();
  for (const c of GAIN) c.ph = TAU * rnd();
  // the axis and the source start near their rest, at the moment of the opening picture
  for (const c of DRIFT) c.ph = -(TAU * (PRERUN + 2)) / c.T + (rnd() - 0.5) * 0.5;
  for (const c of SRCX) c.ph = -(TAU * (PRERUN + 2)) / c.T + (rnd() - 0.5) * 0.5;
  for (const c of SRCY) c.ph = -(TAU * (PRERUN + 2)) / c.T + (rnd() - 0.5) * 0.5;
  const w0 = (TAU * C) / kn.lam;
  const st = {
    t: 0, n: -1, phi: TAU * rnd(), w0, w0t: w0, s: kn.s, tilt: kn.tilt, hue: -1, kn,
    fog: [],
  };
  for (let i = 0; i < NFOG; i++) {
    st.fog.push({
      wx: TAU / (40 + 70 * rnd()), px: TAU * rnd(), wy: TAU / (31 + 62 * rnd()), py: TAU * rnd(),
      sx: 10 + 8 * rnd(), sy: 14 + 15 * rnd(),
      wa: TAU / (29 + 75 * rnd()), pa: TAU * rnd(), c: i % 3, a: 0.6 + 0.4 * rnd(),
    });
  }
  // the first samples are written from t = 0; the run makes the history before anything is drawn
  const steps = PRERUN * 30;
  for (let s = 0; s < steps; s++) advance(st, kn, 1 / 30);
  return st;
}

// ---- knobs and the update -----------------------------------------------------------------
function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const wv = cl(kv[1] === undefined ? 2 : +kv[1], 1, 3);
  const ln = cl(+kv[2] || 0, -1, 1);
  const tl = cl(+kv[3] || 0, -1, 1);
  return {
    hue,
    lam: 18 * pow(60 / 18, (wv - 1) / 2),
    s: 0.58 * pow(1.45, -ln),
    tilt: tl * MAXTILT,
  };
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
  let left = cl(dt || 0, 0, 0.1);
  while (left > 1e-6) {
    const d = min(left, 1 / 30);
    advance(st, kn, d);
    left -= d;
  }
}

// ---- drawing ------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
// the fog, on a grid 4 LED apart that the pixels read bilinearly
const FNX = 17, FNY = 33;
const FOGR = new Float32Array(FNX * FNY), FOGG = new Float32Array(FNX * FNY), FOGB = new Float32Array(FNX * FNY);
const GXV = new Float32Array(FNX), GYV = new Float32Array(FNY);

function fogGrid(st) {
  FOGR.fill(0); FOGG.fill(0); FOGB.fill(0);
  const t = st.t;
  for (const f of st.fog) {
    const cx = CX + 34 * sin(f.wx * t + f.px), cy = CY + 66 * sin(f.wy * t + f.py);
    const am = f.a * (0.55 + 0.45 * sin(f.wa * t + f.pa));
    const c = P.fog[f.c];
    const ix = 1 / (2 * f.sx * f.sx), iy = 1 / (2 * f.sy * f.sy);
    for (let gx = 0; gx < FNX; gx++) {
      const d = gx * 4 - cx;
      GXV[gx] = exp(-d * d * ix);
    }
    for (let gy = 0; gy < FNY; gy++) {
      const d = gy * 4 - cy;
      GYV[gy] = exp(-d * d * iy) * am;
    }
    for (let gy = 0; gy < FNY; gy++) {
      const wy = GYV[gy];
      if (wy < 0.004) continue;
      for (let gx = 0; gx < FNX; gx++) {
        const w = wy * GXV[gx], j = gy * FNX + gx;
        FOGR[j] += c[0] * w; FOGG[j] += c[1] * w; FOGB[j] += c[2] * w;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!P) buildPalette(st.kn ? st.kn.hue : 0);
  const t = st.t;
  fogGrid(st);

  // the source drifts a few LED on four slow clocks; far slower than the wave, so the retarded
  // picture round it holds
  const scx = CX + sumS(SRCX, t), scy = CY + sumS(SRCY, t);
  layout(scx, scy);
  const alpha = st.tilt + sumS(DRIFT, t);
  const ca = cos(alpha), sa = sin(alpha);
  const k0 = st.w0 * IC; // the knob's wavenumber
  // the level spacing, in units of k0: the Lines knob, breathing slowly, but never so fine that
  // two levels come nearer than about 2.4 LED across a zero shell (sp = s lambda / 2 pi)
  const sk = st.s * (1 + sumS(BREATH, t)), sm = 15 * k0 / TAU;
  const dPsi = k0 * sqrt(sqrt(sk * sk * sk * sk + sm * sm * sm * sm));
  const idP = 1 / dPsi;
  const k02 = k0 * k0;
  const wgain = 0.4 * (1 + sumS(GAIN, t));
  const nLast = st.n;
  const base = P.base, wp = P.wp, wn = P.wn, l0 = P.l0, l1 = P.l1;
  const gl = P.glow;
  const mom = abs(P0[nLast & HM]); // |p| now, for the source's breathing

  for (let y = 0; y < H; y++) {
    const gy = y / 4 + 0.125, jy = min(FNY - 2, floor(gy)), fy = gy - jy;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const gx = x / 4 + 0.125, jx = min(FNX - 2, floor(gx)), fx = gx - jx;
      const j = jy * FNX + jx;
      const f00 = (1 - fx) * (1 - fy), f10 = fx * (1 - fy), f01 = (1 - fx) * fy, f11 = fx * fy;
      let r = base[0] + FOGR[j] * f00 + FOGR[j + 1] * f10 + FOGR[j + FNX] * f01 + FOGR[j + FNX + 1] * f11;
      let g = base[1] + FOGG[j] * f00 + FOGG[j + 1] * f10 + FOGG[j + FNX] * f01 + FOGG[j + FNX + 1] * f11;
      let b = base[2] + FOGB[j] * f00 + FOGB[j + 1] * f10 + FOGB[j + FNX] * f01 + FOGB[j + FNX + 1] * f11;

      // the dipole's moment and its derivatives at the retarded time
      const rr = RR[i], irr = IRR[i];
      let tw = (t - rr * IC) / HS;
      if (tw > nLast - 0.001) tw = nLast - 0.001;
      const j0 = floor(tw), fr = tw - j0, a0 = j0 & HM, a1 = (j0 + 1) & HM;
      const pt = P0[a0] + (P0[a1] - P0[a0]) * fr;
      const p1 = P1[a0] + (P1[a1] - P1[a0]) * fr;
      const p2 = P2[a0] + (P2[a1] - P2[a0]) * fr;

      const u = DX[i] * ca + DY[i] * sa;
      const c2 = (u * u) / R2[i];
      const s2 = 1 - c2;
      const sth = sqrt(s2 > 0 ? s2 : 0);
      const gg = pt * irr + p1 * IC; // the bracket of Psi
      const gr = -pt * irr * irr - p1 * IC * irr - p2 * IC * IC; // its derivative along r
      const psi = s2 * gg;
      const ga = s2 * gr * RF[i];
      const gb = 2 * sth * sqrt(c2 > 0 ? c2 : 0) * gg * IR[i];
      const G = sqrt(ga * ga + gb * gb) + 1e-6;

      // the magnetic wash: azimuthal, signed, with its 1/r fall-off divided out; the sin(theta) of
      // B is lifted to 0.5 + 0.5 sin(theta), so the nulls are dim and not black
      const bn = ((0.65 + 0.35 * sth) * (p1 * IC * irr + p2 * IC * IC)) / k02;
      const wv = tanh(0.75 * bn);
      const wk = wgain * abs(wv);
      if (wv > 0) { r += wp[0] * wk; g += wp[1] * wk; b += wp[2] * wk; }
      else { r += wn[0] * wk; g += wn[1] * wk; b += wn[2] * wk; }

      // the level line nearest to this LED
      const v = psi * idP;
      const fl = floor(v);
      const dv = abs(v - fl - 0.5);
      const sp = dPsi / G; // LED between neighbouring levels here
      const d = dv * sp;
      const prof = exp(-(d * d) / (2 * SIG * SIG));
      const cf = sstep(1.4, 3.0, sp);
      const mc = min(1, 2.3 / sp) * 0.5;
      const a = cf * prof + (1 - cf) * mc;
      if (a > 0.003) {
        const pm = sqrt(irr * irr + k02 * 1.7);
        const depth = cl(((abs(fl + 0.5) * dPsi) / pm) * 1.25, 0, 1);
        const bright = a * (0.8 + 0.2 * exp(-rr / 28));
        r += mix(l0[0], l1[0], depth) * bright;
        g += mix(l0[1], l1[1], depth) * bright;
        b += mix(l0[2], l1[2], depth) * bright;
      }
      R8[i] = r; G8[i] = g; B8[i] = b;
    }
  }

  // the source: a soft glow of 1.6 and 4 LED that breathes with |p|
  const br = 0.7 + 0.3 * cl(mom, 0, 1.4);
  const gx0 = floor(scx) - 12, gy0 = floor(scy) - 12;
  for (let y = max(0, gy0); y < min(H, gy0 + 25); y++)
    for (let x = max(0, gx0); x < min(W, gx0 + 25); x++) {
      const dx = x + 0.5 - scx, dy = y + 0.5 - scy, d2 = dx * dx + dy * dy;
      const w = br * (0.95 * exp(-d2 / (2 * 1.6 * 1.6)) + 0.32 * exp(-d2 / (2 * 4 * 4)));
      const i = y * W + x;
      R8[i] += gl[0] * w; G8[i] += gl[1] * w; B8[i] += gl[2] * w;
    }

  for (let i = 0; i < N; i++) {
    let r = R8[i], g = G8[i], b = B8[i];
    const mx = max(r, g, b);
    if (mx > 255) { const k = 255 / mx; r *= k; g *= k; b *= k; }
    display.setPixel(i % W, (i / W) | 0, r | 0, g | 0, b | 0);
  }
}
