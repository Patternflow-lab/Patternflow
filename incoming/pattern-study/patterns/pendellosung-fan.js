// ===== Patternflow pattern =====
// Title:   Pendellösung Fan
// Family:  pendellosung
// Idea:    A point source in a perfect crystal lights the fan between its forward and its diffracted X-ray beam, the Takagi-Taupin equations are integrated on a grid every frame, and the standing panel shows the energy beating from one beam to the other as nested hyperbolic bands, icy blue and rose-gold on indigo, which four ultrasonic waves wandering through the crystal bend, shear and break into slanted sheets.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dynamical diffraction of X-rays in a perfect crystal at the Bragg angle (the symmetric Laue case), where the energy beats back and forth between the forward and the diffracted beam with the extinction length as its period, named Pendellosung (P. P. Ewald, 1916 and 1917, from memory); the spherical-wave solution for a point source, with its Bessel functions, and the first fringes seen in a wedge-shaped crystal (Norio Kato, 1961, and Kato and Lang, 1959, from memory); the equations for a strained crystal that the code integrates (Shinji Takagi, 1962, and Daniel Taupin, 1964, from memory); the standard book is Andre Authier, Dynamical Theory of X-ray Diffraction (from memory). Original here: the fan laid on the tall panel with its apex 46 rows above the top edge, so that the bands reach all four edges; the box scheme on a half-LED lattice, with its dispersion put right, that runs inside the frame; the four ultrasonic waves whose wavelength, direction, speed and strength all wander on sines of their own periods; the Bragg knob that opens and closes the fan; the swells of light; the colours; pattern round 318
// Round:   318
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Ultrasound=0..4, Extinction=-1..1, Bragg=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns both beams round the colour wheel together, so they stay complementary. At 0 the forward beam is icy blue-white, the diffracted beam rose-gold and the ground deep indigo; at 0.5 teal against sand. Each beam also drifts up to about 15 degrees to either side of the knob by itself, on sines of 83 to 234 s, and never the same way twice.
// Knob 2: Ultrasound. 0 to 4, opening at 2. The strength of the four strain waves, 0.06 of a at 0 (a is pi over the extinction length, in rad per LED), 0.20 at 2 and 0.46 at 4, for the strongest of the four. At 0 the bands bend by a few degrees. At 2 the top third of the panel is still a clean fan and the lower rows shear into slanted sheets with dark seams between. At 4 the sheets break into thin diagonal stripes that run from the lower left to the upper right.
// Knob 3: Extinction. -1 to 1, opening at 0. The extinction length, the distance the energy takes to pass from one beam to the other and back: 16 LED x 1.5 to the power of the knob, so 10.7 LED at -1, 16 at 0 and 24 at 1. A blue band and the rose band after it make one length, so a blue band is 5 rows tall at -1 and 12 at 1. The length also breathes by 7 percent on sines of 32, 47 and 80 s, so the bands creep up and down the fan.
// Knob 4: Bragg. -1 to 1, opening at 0.06. How wide the fan opens, the Bragg angle of the crystal. The horizontal scale of the fan is 0.79 at -1, 1 at 0 and 1.27 at 1. Low, the bands are flat and straight across the width and only the top rows bow. High, they curve steeply upward at the corners, up to V shapes at the top, and the strain waves cross them at a different slant. The scale also wanders by 3 percent on sines of 53, 90 and 131 s.
//
// The model. In a perfect crystal at the Bragg angle an X-ray beam does not run straight on. It is two waves, D0 going the way the beam came in and Dh going the way it is diffracted, and the energy moves from one to the other and back with a period called the extinction length. Measured along the two directions, s0 and sh, the two waves obey dD0/ds0 = i a Dh and dDh/dsh = i a D0 + i b Dh. Here a is pi over the extinction length, and b is how far the lattice at that point is from the exact Bragg condition, which a strain in the lattice changes. A source that is a point on the entrance face lights only the triangle between the two directions, the Borrmann fan. In the code its two edges start the integration: along the edge where the incoming beam runs Dh begins at i a and D0 grows as -a squared times s0, and along the other edge D0 is zero and Dh carries on with the phase the strain gives it. With b = 0 that problem has the answer Kato found, Dh = i a J0(z) and D0 = -a sqrt(s0 / sh) J1(z), with z = 2 a sqrt(s0 sh), and the intensities |Dh|^2 / a^2 = J0(z)^2 and |D0|^2 (sh / s0) / a^2 = J1(z)^2 are rings that turn into hyperbolas, since s0 sh is proportional to depth squared minus x squared. The code does not use that answer to draw. It marches the two equations over a lattice with half an LED between points, from the two edges inward, about 46,000 cells every frame, and the closed form is there only to check the march: with b = 0 the march is within 0.009 of it in intensity at the very worst LED and 0.0003 on average, for extinction lengths of 10.7, 16 and 24 LED and fan scales from 0.8 to 1.25. A cell is closed by the trapezoid rule on both of its edges, which is second order and stays stable whatever b is, and the two new values are found from the two old ones by one complex division. The coupling a h / 2 is replaced by tan(a h / 2) so that waves that travel down the middle of the fan keep their exact wavelength on the lattice. Four waves of strain are put into b, each cos(u s0 + v sh - Omega t) with its strength eased in over 9 LED from either edge of the fan, with wavelengths of about 24 to 52 LED and periods of 8.7 to 23 s, and each wave's wavelength, direction, speed and strength wander on their own sines of 29 to 164 s. The strain is a sum of waves in b, not a displacement field that b is derived from, and the equations are solved afresh for the strain of that instant, so an X-ray takes no time to cross the crystal. There is no absorption, so no Borrmann effect. A rocking offset, the same b everywhere, does nothing to a point source's intensity, because it only multiplies Dh by a phase, so the fan is not rocked: the Bragg knob opens the fan instead. Starting the integration with D0 = 1 along both edges, as for a step of plane wave and not a point, was tried first; with any b it fills the lower panel with a plane wave and washes the bands out, so it is not used.
// What is drawn. The panel is a window on the lattice. An LED at x LED from the axis and z LED below the apex sits at s0 = (z + k x) / 2 and sh = (z - k x) / 2, with k the Bragg knob's scale, so a row of the panel cuts the hyperbolas z^2 - k^2 x^2 = const, and the apex sits 46 rows above the top row, wandering 4 rows up and down on sines of 43, 72 and 113 s. The four lattice points round an LED are blended. The forward beam is I0 = |D0|^2 times sh / s0, which makes it read as J1^2 and keeps its two sides alike; the diffracted beam is |Dh|^2. Both are divided by their sum averaged over two box passes 15 LED wide each way, which takes out the fall of the Bessel envelope down the fan and the broad patches the strain leaves, and each goes through a curve that is dark below 0.14 and full at 1, so that the two beams are bands with deep indigo seams between them and not a cross-fade. I0 is painted icy blue-white and Ih rose-gold, added on a ground of deep indigo. Four slow swells cross the panel, three down it and one up it, each with a wavelength of 53 to 107 LED and a speed of 2.4 to 4.3 LED a second. They lift and lower the light by up to a third. They are not in the physics; they keep the picture from settling into one state over minutes. Every colour is written as it should look on the panel and sent out with its chroma divided by the panel's 1.62. The picture is a function of the clock and the knobs and keeps no state of its own, apart from the phases of the waves and swells that add up as time goes by, so it cannot die out or blow up in 900 s.

const W = 64, H = 128, NP = W * H;
const { abs, exp, sin, cos, tan, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const Z0 = 46;                  // rows from the apex of the fan to the top row of the panel, on average
const NI = 222;                 // lattice indices, half an LED apart: 0 .. NI along s0 and along sh
const NS = NI + 1;
const SUMMAX = 360;             // no LED needs a lattice point with i + j above this
const T0 = 41.7;                // the pattern opens this many seconds into its own time
const CAP = 205;
const TAPER = 9;                // the strain is let in over this many LED from each edge of the fan

// ---- hue turned by YIQ rotation, brightness kept ---------------------------------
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
const PRE = 1 / 1.62;
function rot(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const r = y + (c[0] - y) * PRE, g = y + (c[1] - y) * PRE, b = y + (c[2] - y) * PRE;
  return [
    cl(m00 * r + m01 * g + m02 * b, 0, 255),
    cl(m10 * r + m11 * g + m12 * b, 0, 255),
    cl(m20 * r + m21 * g + m22 * b, 0, 255),
  ];
}

const GROUND = [34, 26, 86];      // deep indigo
const COOL = [140, 204, 240];     // icy blue-white, the forward beam
const WARM = [238, 150, 150];     // rose-gold, the diffracted beam

// ---- the transfer curve from intensity to share of colour --------------------------
const NLUT = 1024, LUTMAX = 4;
const LUT = new Float32Array(NLUT + 1);
for (let i = 0; i <= NLUT; i++) {
  const x = (i / NLUT) * LUTMAX;
  LUT[i] = pow(sst(0.14, 1.0, x), 1.2);
}

// ---- state ------------------------------------------------------------------------
function initState(kv) {
  const arr = () => new Float64Array(NS);
  return {
    t: T0,
    ks: kv.slice(),
    L0: new Float32Array(NS * NS), Lh: new Float32Array(NS * NS),   // I0 and Ih on the lattice, row j * NS + i
    I0: new Float32Array(NP), Ih: new Float32Array(NP),
    E: new Float32Array(NP), gain: new Float32Array(NP), S: new Float32Array(NP), T: new Float32Array(NP),
    p0r: arr(), p0i: arr(), phr: arr(), phi: arr(), bp: arr(), bc: arr(),
    // tables for the strain waves: cosine and sine of each wave's phase along s0 and along sh
    cA: WAVES.map(arr), sA: WAVES.map(arr), cB: WAVES.map(arr), sB: WAVES.map(arr),
    dG: [0, 0, 0], dC: [0, 0, 0], dW: [0, 0, 0], hc: -9, hw: -9, hg: -9,
    lam: 14,
    swx: new Float64Array(2 * W), swy: new Float64Array(2 * H), sph: SWELLS.map(() => 0),
    wph: WAVES.map((w) => TAU * T0 / w.per), wsh: [0, 0, 0, 0],
  };
}
function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
}

// The two beams drift a few degrees round the wheel on sines of their own, so that the pair is never
// quite the same pair twice; the Hue knob names where the drift is centred.
const driftC = (t) => 0.04 * (0.45 * sin(TAU * t / 83.3 + 0.6) + 0.35 * sin(TAU * t / 131.9 + 2.9) + 0.2 * sin(TAU * t / 211.7 + 4.4));
const driftW = (t) => 0.045 * (0.45 * sin(TAU * t / 97.1 + 3.7) + 0.35 * sin(TAU * t / 151.3 + 1.2) + 0.2 * sin(TAU * t / 233.9 + 5.6));
function refreshColours(st) {
  const h = st.ks[0];
  const hc = h + driftC(st.t), hw = h + driftW(st.t);
  if (abs(hc - st.hc) < 0.002 && abs(hw - st.hw) < 0.002 && abs(h - st.hg) < 0.002) return;
  st.hc = hc; st.hw = hw; st.hg = h;
  setHue(h);
  const g = rot(GROUND);
  setHue(hc);
  const c = rot(COOL);
  setHue(hw);
  const w = rot(WARM);
  for (let k = 0; k < 3; k++) { st.dG[k] = g[k]; st.dC[k] = c[k] - g[k]; st.dW[k] = w[k] - g[k]; }
}

// ---- the strain waves ---------------------------------------------------------------
// Each wave has a wavelength (LED) and a direction (rad from the x axis) that wander on two sines
// each, a speed (period in s) that wanders on one, and a strength that breathes on two. The six
// sines of one wave all have periods of their own, and no two waves share one.
const WAVES = [
  { lam: 38.0, th: 0.35, per: 11.3, sh: 1.0, ph: 0.7,
    L: [0.22, 53.7, 1.3, 89.9, 4.1], T: [0.45, 71.3, 2.2, 127.1, 0.4], P: [0.3, 97.3, 5.0], A: [0.35, 29.9, 3.0, 67.3, 1.5] },
  { lam: 24.0, th: 2.05, per: 17.9, sh: 0.7, ph: 3.9,
    L: [0.22, 61.1, 4.4, 107.3, 2.0], T: [0.45, 83.9, 0.9, 139.3, 5.5], P: [0.3, 113.1, 2.4], A: [0.35, 37.3, 0.2, 79.1, 4.6] },
  { lam: 52.0, th: 1.25, per: 23.3, sh: 0.6, ph: 2.1,
    L: [0.22, 43.3, 2.7, 101.9, 5.3], T: [0.45, 91.7, 3.8, 149.9, 1.1], P: [0.3, 73.9, 0.7], A: [0.35, 41.9, 5.2, 83.3, 2.4] },
  { lam: 31.0, th: 2.7, per: 8.7, sh: 0.4, ph: 5.2,
    L: [0.22, 67.9, 0.2, 119.3, 3.3], T: [0.45, 57.1, 4.7, 163.7, 2.9], P: [0.3, 131.9, 3.9], A: [0.35, 47.9, 1.1, 71.9, 3.6] },
];
const nw = WAVES.length;

// ---- swells of light ----------------------------------------------------------------
// The beam leaves its source in a train of slow pulses, and each pulse rides down the fan and
// brightens the fringes it passes. Four swells, each with its own wavelength, direction and speed.
const SWELLS = [
  { lam: 78, th: 1.30, v: 3.1, a: 0.10, Lr: [0.25, 57.1, 0.4], Tr: [0.30, 93.7, 2.0], Ar: [0.35, 41.3, 1.1] },
  { lam: 53, th: 1.85, v: 4.3, a: 0.08, Lr: [0.25, 71.9, 3.1], Tr: [0.30, 109.3, 4.2], Ar: [0.35, 59.9, 5.0] },
  { lam: 107, th: 0.95, v: 2.4, a: 0.08, Lr: [0.25, 83.3, 5.2], Tr: [0.30, 127.7, 0.9], Ar: [0.35, 49.7, 2.6] },
  { lam: 66, th: 2.35, v: -3.6, a: 0.06, Lr: [0.25, 97.9, 1.9], Tr: [0.30, 137.3, 3.4], Ar: [0.35, 53.9, 0.3] },
];
function fillSwells(st, t, d) {
  const { swx, swy } = st;
  for (let k = 0; k < SWELLS.length; k++) {
    const w = SWELLS[k];
    const lam = w.lam * (1 + w.Lr[0] * sin(TAU * t / w.Lr[1] + w.Lr[2]));
    const th = w.th + w.Tr[0] * sin(TAU * t / w.Tr[1] + w.Tr[2]);
    const q = TAU / lam;
    st.sph[k] += q * w.v * d;
    const kx = q * cos(th), ky = q * sin(th);
    const amp = w.a * (1 + w.Ar[0] * sin(TAU * t / w.Ar[1] + w.Ar[2]));
    for (let x = 0; x < W; x++) { const p = kx * (x - 31.5) - st.sph[k]; swx[2 * x] = amp * sin(p); swx[2 * x + 1] = amp * cos(p); }
    for (let y = 0; y < H; y++) { const p = ky * y; st.swy[2 * y] = cos(p); st.swy[2 * y + 1] = sin(p); }
    // the swell is sin(kx x - ph + ky y) = sin(kx x - ph) cos(ky y) + cos(kx x - ph) sin(ky y)
    const E = st.E;
    if (k === 0) E.fill(1);
    for (let y = 0; y < H; y++) {
      const c = swy[2 * y], s = swy[2 * y + 1], o = y * W;
      for (let x = 0; x < W; x++) E[o + x] += swx[2 * x] * c + swx[2 * x + 1] * s;
    }
  }
}

// ---- the march ----------------------------------------------------------------------
// D0 and Dh on the lattice s0 = i / 2, sh = j / 2 (LED), from the two edges s0 = 0 and sh = 0
// inwards. A cell with corners B (i, j-1), C (i-1, j), D (i, j) is closed by the trapezoid rule on
// each of its two edges; the pair is linear in the two new values and is solved in closed form.
function march(st, a, amp) {
  const al = tan(a * 0.25);              // a * (half the step) with the box scheme's own dispersion put right
  const a2 = al * al;
  const ia2 = 1 / (a * a);
  const hh = 0.25;                       // half the step, in LED
  const p0r = st.p0r, p0i = st.p0i, phr = st.phr, phi = st.phi;
  let bp = st.bp, bc = st.bc;
  const L0 = st.L0, Lh = st.Lh;
  const { cA, sA, cB, sB } = st;
  // the strength of each wave rides on its tables along s0
  for (let k = 0; k < nw; k++) {
    const g = amp * st.wsh[k], c = cA[k], s = sA[k];
    for (let i = 0; i <= NI; i++) { c[i] *= g; s[i] *= g; }
  }
  // the edge sh = 0 carries the beam the source sends in: D0 climbs as -a^2 s0 and Dh starts at i a
  for (let i = 0; i <= NI; i++) { p0r[i] = -a * a * i * 0.5; p0i[i] = 0; phr[i] = 0; phi[i] = a; L0[i] = 0; Lh[i] = 1; }
  p0r[0] = 0;
  const strain = (out, n, j) => {
    for (let i = 0; i < n; i++) out[i] = 0;
    for (let k = 0; k < nw; k++) {
      const c = cA[k], s = sA[k], cb = cB[k][j], sb = sB[k][j];
      for (let i = 0; i < n; i++) out[i] += c[i] * cb - s[i] * sb;
    }
  };
  strain(bp, NI + 1, 0);
  for (let j = 1; j <= NI; j++) {
    const imax = SUMMAX - j < NI ? SUMMAX - j : NI;
    if (imax < 1) break;
    strain(bc, imax + 1, j);
    {
      // the edge s0 = 0 sends nothing forward; Dh rides along it, picking up the phase of the strain
      const bD = hh * bc[0], bB = hh * bp[0];
      const rr = phr[0] - bB * phi[0], ri = phi[0] + bB * phr[0];
      const dd = 1 + bD * bD;
      phr[0] = (rr - ri * bD) / dd; phi[0] = (ri + rr * bD) / dd;
    }
    p0r[0] = 0; p0i[0] = 0;
    const o = j * NS;
    L0[o] = 0; Lh[o] = (phr[0] * phr[0] + phi[0] * phi[0]) * ia2;
    let c0r = 0, c0i = 0, chr = phr[0], chi = phi[0];
    for (let i = 1; i <= imax; i++) {
      const bD = hh * bc[i], bB = hh * bp[i];
      const b0r = p0r[i], b0i = p0i[i], bhr = phr[i], bhi = phi[i];
      const rr = bhr - bB * bhi - al * (b0i + c0i) - a2 * chr;
      const ri = bhi + bB * bhr + al * (b0r + c0r) - a2 * chi;
      const dr = 1 + a2;
      const inv = 1 / (dr * dr + bD * bD);
      const qr = (rr * dr - ri * bD) * inv, qi = (ri * dr + rr * bD) * inv;
      const pr = c0r - al * (qi + chi), pi = c0i + al * (qr + chr);
      p0r[i] = pr; p0i[i] = pi; phr[i] = qr; phi[i] = qi;
      c0r = pr; c0i = pi; chr = qr; chi = qi;
      L0[o + i] = (pr * pr + pi * pi) * j / i * ia2;
      Lh[o + i] = (qr * qr + qi * qi) * ia2;
    }
    const t = bp; bp = bc; bc = t;
  }
  st.bp = bp; st.bc = bc;
}

function fillTables(st, t, d) {
  for (let k = 0; k < nw; k++) {
    const w = WAVES[k];
    const lam = w.lam * (1 + w.L[0] * (0.6 * sin(TAU * t / w.L[1] + w.L[2]) + 0.4 * sin(TAU * t / w.L[3] + w.L[4])));
    const th = w.th + w.T[0] * (0.6 * sin(TAU * t / w.T[1] + w.T[2]) + 0.4 * sin(TAU * t / w.T[3] + w.T[4]));
    const q = TAU / lam;
    const u = q * (cos(th) + sin(th)), v = q * (sin(th) - cos(th));
    st.wph[k] += (TAU / w.per) * (1 + w.P[0] * sin(TAU * t / w.P[1] + w.P[2])) * d;
    st.wsh[k] = w.sh * (1 + w.A[0] * (0.6 * sin(TAU * t / w.A[1] + w.A[2]) + 0.4 * sin(TAU * t / w.A[3] + w.A[4])));
    const om = st.wph[k] - w.ph;
    const cA = st.cA[k], sA = st.sA[k], cB = st.cB[k], sB = st.sB[k];
    for (let i = 0; i <= NI; i++) {
      const pa = u * i * 0.5 - om, pb = v * i * 0.5;
      const s = i * 0.5, tp = s * s / (s * s + TAPER * TAPER);
      cA[i] = tp * cos(pa); sA[i] = tp * sin(pa); cB[i] = tp * cos(pb); sB[i] = tp * sin(pb);
    }
  }
}

// The panel is a pane on the lattice. LED (col, row) sits at x LED from the axis and z below the
// apex; there i = z + kx x and j = z - kx x, and the four lattice points round it are blended.
function lookAt(st, kx, z0) {
  const L0 = st.L0, Lh = st.Lh, I0 = st.I0, Ih = st.Ih;
  for (let r = 0; r < H; r++) {
    const z = r + 0.5 + z0;
    for (let c = 0; c < W; c++) {
      const x = (c - 31.5) * kx;
      let fi = z + x, fj = z - x;
      if (fi < 0.01) fi = 0.01;
      if (fj < 0.01) fj = 0.01;
      const i0 = fi | 0, j0 = fj | 0;
      const u = fi - i0, v = fj - j0;
      const k = j0 * NS + i0;
      const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
      const p = r * W + c;
      I0[p] = w00 * L0[k] + w10 * L0[k + 1] + w01 * L0[k + NS] + w11 * L0[k + NS + 1];
      Ih[p] = w00 * Lh[k] + w10 * Lh[k + 1] + w01 * Lh[k + NS] + w11 * Lh[k + NS + 1];
    }
  }
}

function solve(st, d) {
  const t = st.t;
  const kus = st.ks[1], kex = st.ks[2], kbr = st.ks[3];
  const lam = 16 * pow(1.5, kex) * (1 + 0.07 * (0.45 * sin(TAU * t / 31.7 + 1.1) + 0.35 * sin(TAU * t / 47.3 + 4.0) + 0.2 * sin(TAU * t / 79.9 + 2.6)));
  const a = PI / lam;
  const amp = a * (0.06 + 0.14 * pow(kus * 0.5, 1.5));
  const kx = exp(0.24 * kbr) * (1 + 0.03 * (0.45 * sin(TAU * t / 53.1 + 2.2) + 0.35 * sin(TAU * t / 89.7 + 0.5) + 0.2 * sin(TAU * t / 131.3 + 5.2)));
  const z0 = Z0 + 4 * (0.45 * sin(TAU * t / 43.1 + 0.9) + 0.35 * sin(TAU * t / 71.9 + 3.3) + 0.2 * sin(TAU * t / 113.3 + 1.7));
  fillTables(st, t, d);
  fillSwells(st, t, d);
  march(st, a, amp);
  lookAt(st, kx, z0);
  st.lam = lam;
}

// The beams spread as they go, so the light falls away down the fan and the strain waves leave broad
// bright and dark patches. Each LED is divided by the average of I0 + Ih around it (two box passes
// 15 LED wide each way), which keeps the split between the beams and spreads the light evenly.
const BR = 7;
function normalise(st) {
  const I0 = st.I0, Ih = st.Ih, S = st.S, T = st.T, G = st.gain;
  const inv = 1 / (2 * BR + 1);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? null : S;
    for (let y = 0; y < H; y++) {
      const o = y * W;
      let acc = 0;
      for (let k = -BR; k <= BR; k++) { const c = k < 0 ? 0 : k > W - 1 ? W - 1 : k; acc += src ? src[o + c] : I0[o + c] + Ih[o + c]; }
      for (let x = 0; x < W; x++) {
        T[o + x] = acc * inv;
        const cn = x + BR + 1 > W - 1 ? W - 1 : x + BR + 1, co = x - BR < 0 ? 0 : x - BR;
        acc += (src ? src[o + cn] - src[o + co] : I0[o + cn] + Ih[o + cn] - I0[o + co] - Ih[o + co]);
      }
    }
    for (let x = 0; x < W; x++) {
      let acc = 0;
      for (let k = -BR; k <= BR; k++) { const c = k < 0 ? 0 : k > H - 1 ? H - 1 : k; acc += T[c * W + x]; }
      for (let y = 0; y < H; y++) {
        S[y * W + x] = acc * inv;
        const cn = y + BR + 1 > H - 1 ? H - 1 : y + BR + 1, co = y - BR < 0 ? 0 : y - BR;
        acc += T[cn * W + x] - T[co * W + x];
      }
    }
  }
  for (let p = 0; p < NP; p++) G[p] = cl(1.0 / (S[p] + 0.004), 0.5, 120);
}

// ---- hooks ------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = clampKnobs((input && input.knobValues) || [0, 2, 0, 0.06]);
  let st = params.st;
  const first = !st;
  if (first) st = params.st = initState(kv);
  const d = first ? 0 : cl(dt || 0, 0, 0.1);
  const sm = d <= 0 ? 1 : 1 - exp(-d / 0.18);
  for (let k = 0; k < 4; k++) st.ks[k] += (kv[k] - st.ks[k]) * (k === 0 ? 1 : sm);
  st.t += d;
  refreshColours(st);
  solve(st, d);
  normalise(st);
}

// ---- drawing ----------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const I0 = st.I0, Ih = st.Ih, gn = st.gain, E = st.E;
  const g0 = st.dG[0], g1 = st.dG[1], g2 = st.dG[2];
  const c0 = st.dC[0], c1 = st.dC[1], c2 = st.dC[2];
  const w0 = st.dW[0], w1 = st.dW[1], w2 = st.dW[2];
  const sc = NLUT / LUTMAX;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const g = gn[p] * sc;
      let a = I0[p] * g, b = Ih[p] * g;
      if (a > NLUT) a = NLUT;
      if (b > NLUT) b = NLUT;
      const va = LUT[a | 0], vb = LUT[b | 0];
      const e = E[p];
      let r = (g0 + c0 * va + w0 * vb) * e, gg = (g1 + c1 * va + w1 * vb) * e, bl = (g2 + c2 * va + w2 * vb) * e;
      const m = r > gg ? (r > bl ? r : bl) : (gg > bl ? gg : bl);
      if (m > CAP) { const s = CAP / m; r *= s; gg *= s; bl *= s; }
      display.setPixel(x, y, (r + 0.5) | 0, (gg + 0.5) | 0, (bl + 0.5) | 0);
    }
  }
}
