// ===== Patternflow pattern =====
// Title:   Dollond Doublet
// Family:  achromat
// Idea:    White light falls from the top of the panel as a fan of rays through a cemented crown and flint doublet and is traced to the bottom with Snell's law and a Sellmeier index for every wavelength, so a plain crown lens smears its focus into nested blue and red cones with a curved marginal-ray caustic, and cementing on the flint pulls the colours into one near-white waist and then past it until red and blue swap places.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: chromatic aberration and the achromatic doublet. n(l) from the Sellmeier equation n^2 = 1 + sum B_i l^2 / (l^2 - C_i), l in micrometres (Wolfgang Sellmeier, 1871, year from memory), with the coefficients of Schott BK7 crown and SF10 dense flint as remembered from the catalogue and not checked; John Dollond patented a crown element cemented to a flint element in 1758 (year from memory); the condition that each element's power over its Abbe number cancels is solved by tracing paraxial rays of the F and C lines (486.1 and 656.3 nm) through the whole thick lens; every drawn ray goes through three spherical surfaces by Snell's law in one meridional plane, so spherical aberration and its caustic come out of the trace, and the light between neighbouring rays is drawn by its conserved flux; colour from the multi-lobe fit to the CIE 1931 observer by Wyman, Sloan and Shirley (2013, from memory), balanced so that all wavelengths add to white. Simplified: two dimensions, no diffraction, reflection or absorption, a source 250 LEDs above the stop, and the dispersion about n at 550 nm made twelve times larger so that fringes show on 64 LEDs (BK7 changes by 0.008 in n between F and C, here 0.097). Pattern round 296
// Round:   296
// ===============================
// @matrix 64x128
// @knobs Spectrum=-0.5..0.5, Drift=1..4, Flint=-1..1, Aperture=-1..1
//
// Knob 1: Spectrum. A hue rotation of the wavelength to colour map, -0.5 to 0.5 of a turn, opening at 0. It turns about the grey axis, so overlapping rays still add to white. At 0 the spectrum runs violet and blue to red; at 0.33 the red end shows green and the blue end red; at -0.33 the red end shows blue and the blue end green; at +-0.5 the red end shows cyan and the blue end yellow.
// Knob 2: Drift. 1 to 4, opening at 2. The speed of every slow motion at once: the tilt of the source (up to 10 degrees), the pan of the axis (up to 9 LEDs), the breathing of the aperture, the balance of the doublet, the distance of the source, the image plane the detector reads, the colour of the lamp and the glows. At 2 the tilt swings with periods of 21.5 and 34.5 s and the balance with 31.5 and 49.5 s; at 1 it is twice as slow, at 4 twice as fast. No two periods divide each other.
// Knob 3: Flint. -1 to 1, opening at 0. The share of the flint an achromat needs that is cemented to the crown: 0 at -1, 0.4 at 0, 1 at 0.5, 1.3 at 1. At -1 the crown is alone and its paraxial focus is at y = 64 for 400 nm, 70 for 486, 79 for 656, 80 for 700, so the blue cone sits inside the red. At 0.5 the doublet brings 486 and 656 nm together at y = 87, 400 nm lands 4 LEDs lower, and the waist is near white. At 1 the lens is over-corrected, red focusing at y = 106 and blue at y = 123, so the order of colours across the beam is reversed. The balance also drifts up to 0.3 either side, so the opening state wanders between about 0.1 and 0.7.
// Knob 4: Aperture. -1 to 1, opening at 0.06. The half-height of the ray fan at the stop: 10.5 LEDs at -1, 16.6 at the opening, 22 at 1, times a breathing between 0.78 and 1, and never more than the crown's clear aperture, 24 LEDs for the crown alone and 19.3 once enough flint is cemented on. Spherical aberration grows with the square of the height: with the crown alone a ray 14 LEDs off the axis crosses it 9 LEDs short of the paraxial focus (y = 74), one 18 LEDs off 18 short. Rays beyond the aperture miss the glass and go straight on; a ray more than about 19 LEDs out is lost to total internal reflection at the rear of the flint.
//
// The drawing. The stop and first surface are at y = 12, the crown is 20 LEDs thick, the flint 5. Rays one every 4 LEDs of height are soft lines about 2 LEDs wide, 24 wavelengths each; a dim strip of light between neighbouring rays fills the beam. The stripe at the bottom is the detector: the colours across the beam at the image plane the edge ticks mark, which wanders between y = 88 and 112.

const W = 64, H = 128, XC = 32;
let AX = XC;            // where the optical axis crosses the panel; it pans slowly
const { floor, ceil, sqrt, sin, cos, exp, abs, min, max, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

// ---- optics --------------------------------------------------------------------
const YL = 12;          // the stop plane and the vertex of the first surface
const TC = 20, TF = 5;  // centre thickness of the crown and of the flint, in LEDs
const YS = -250;        // the source, far above the panel: a fan of about plus and minus 8 degrees
const DISP = 12;        // dispersion exaggeration about n at 550 nm
const NW = 24, NH = 11; // wavelengths, ray heights for the strips of light
const NL = 15, LS = 4.0; // lines: at most this many, one every LS LEDs of height
const I0 = 0.3;         // light per LED of aperture at the stop plane, in tone-mapper units

const BK7 = { B: [1.03961212, 0.231792344, 1.01046945], C: [0.00600069867, 0.0200179144, 103.560653] };
const SF10 = { B: [1.62153902, 0.256287842, 1.64447552], C: [0.0122241457, 0.0595736775, 147.468793] };
function sell(g, um) {
  const l2 = um * um;
  let s = 1;
  for (let i = 0; i < 3; i++) s += (g.B[i] * l2) / (l2 - g.C[i]);
  return sqrt(s);
}
function nOf(g, um) {
  const n0 = sell(g, 0.55);
  return n0 + DISP * (sell(g, um) - n0);
}

// Wyman, Sloan and Shirley's multi-lobe fit to the CIE 1931 observer, to linear sRGB.
function gl(l, m, a, b) {
  const t = (l - m) / (l < m ? a : b);
  return exp(-0.5 * t * t);
}
function spectral(l, out) {
  const X = 1.056 * gl(l, 599.8, 37.9, 31.0) + 0.362 * gl(l, 442.0, 16.0, 26.7) - 0.065 * gl(l, 501.1, 20.4, 26.2);
  const Y = 0.821 * gl(l, 568.8, 46.9, 40.5) + 0.286 * gl(l, 530.9, 16.3, 31.1);
  const Z = 1.217 * gl(l, 437.0, 11.8, 36.0) + 0.681 * gl(l, 459.0, 26.0, 13.8);
  out[0] = max(0, 3.2406 * X - 1.5372 * Y - 0.4986 * Z);
  out[1] = max(0, -0.9689 * X + 1.8758 * Y + 0.0415 * Z);
  out[2] = max(0, 0.0557 * X - 0.204 * Y + 1.057 * Z);
}

// Paraxial trace of a ray from the far source through the three surfaces: the
// vergence it leaves with, and the height there. c1 is the front curvature of
// the crown, its rear is -c1 (equi-convex), c3 the rear curvature of the flint.
function para(c1, c3, nc, nf, res) {
  let x = 1, u = 1 / (YL - YS);
  u = (u - x * (nc - 1) * c1) / nc;
  x += TC * u;
  u = (nc * u + x * (nf - nc) * c1) / nf;
  x += TF * u;
  u = nf * u - x * (1 - nf) * c3;
  res[0] = x;
  res[1] = u;
}

export function setup(params) {
  const S = {
    warm: false, tt: 0, hue: 0, speed: 2, kf: 0, ka: 0,
    ph: new Float64Array(116), jit: new Float32Array(23), lw: new Float32Array(NL), ln: new Float32Array(W * H * 3),
    lc: new Float32Array(NW * 3), nc: new Float32Array(NW), nf: new Float32Array(NW), base: new Float32Array(NW * 3),
    lam: new Float32Array(NW),
    NK: 36, c1T: new Float32Array(40), c3T: new Float32Array(40),
    rx: new Float32Array(NL * H), ok: new Uint8Array(NL),
    rh: new Float32Array(NL),
    acc: new Float32Array(H * (W + 2) * 3), raw: new Float32Array(W * H * 3),
    hz: new Float32Array(16 * 32), hz2: new Float32Array(16 * 32), gR: new Float32Array(16 * 33), gG: new Float32Array(16 * 33), gB: new Float32Array(16 * 33),
    TL: new Float32Array(1024), gx: new Float32Array(6), gy: new Float32Array(6), ga: new Float32Array(6), gh: new Float32Array(6),
    tmp: [0, 0, 0], ws: new Float32Array(3), sp: new Float32Array(W * 3), out: new Float32Array(W * H * 3),
  };
  for (let i = 0; i < S.ph.length; i++) S.ph[i] = TAU * random();
  for (let i = 0; i < 23; i++) S.jit[i] = (random() - 0.5) * 1.3;
  // wavelength tables
  const sum = [0, 0, 0], c = [0, 0, 0];
  for (let j = 0; j < NW; j++) {
    const nm = 400 + ((j + 0.5) * 300) / NW;
    S.lam[j] = nm;
    S.nc[j] = nOf(BK7, nm / 1000);
    S.nf[j] = nOf(SF10, nm / 1000);
    spectral(nm, c);
    const w = sm(396, 428, nm) * sm(704, 668, nm);
    for (let k = 0; k < 3; k++) {
      S.base[j * 3 + k] = c[k] * w;
      sum[k] += c[k] * w;
    }
  }
  for (let j = 0; j < NW; j++) for (let k = 0; k < 3; k++) S.base[j * 3 + k] /= sum[k] * 1;
  // the lens table
  buildLens(S);
  params.s = S;
}

function buildLens(S) {
  const ncF = nOf(BK7, 0.4861), ncC = nOf(BK7, 0.6563), nfF = nOf(SF10, 0.4861), nfC = nOf(SF10, 0.6563);
  const nc0 = nOf(BK7, 0.55), nf0 = nOf(SF10, 0.55);
  const rho = (ncF - ncC) / (nfF - nfC);
  const KC0 = 0.056, KMAX = 2 / 25;
  const r1 = [0, 0], r2 = [0, 0];
  const g = (c1, c3) => {
    para(c1, c3, ncF, nfF, r1);
    para(c1, c3, ncC, nfC, r2);
    return -r1[1] / r1[0] + r2[1] / r2[0];
  };
  for (let j = 0; j < S.NK; j++) {
    const kap = j * 0.05;
    const den = max(0.06, nc0 - 1 - kap * (nf0 - 1) * rho);
    const c1 = min(KMAX, (KC0 * (nc0 - 1)) / den) / 2;
    // the flint curvature that brings F and C to one focus
    let lo = -c1, hi = 0.09;
    const glo = g(c1, lo);
    for (let i = 0; i < 50; i++) {
      const m = (lo + hi) / 2;
      if ((g(c1, m) > 0) === (glo > 0)) lo = m;
      else hi = m;
    }
    const ach = (lo + hi) / 2;
    S.c1T[j] = c1;
    S.c3T[j] = -c1 + kap * (ach + c1);
  }
}

// ---- the slow motions ---------------------------------------------------------------
// Each wanderer is two sines whose periods (seconds of drift time) divide neither each other
// nor the others', so no two moments of the picture are the same.
const PER = [
  [57.3, 91.7], [69.1, 113.3], [83.9, 131.7], [43.7, 71.9], [149.3, 227.9],
  [121.1, 197.3], [163.7, 251.9], [181.9, 277.3], [109.7, 173.9], [139.3, 211.7], [157.1, 263.3], [101.3, 167.9],
  [127.7, 191.3], [151.9, 239.3], [113.3, 181.1],
];
for (let i = PER.length; i < 58; i++) {
  const a = 79 + 151 * ((i * 0.7548776) % 1);
  PER.push([a, a * 1.4142136 + 9 * ((i * 0.5698403) % 1)]);
}
// Each ray that misses the glass fades up and down on its own slow time.
function gk(S, k, t) {
  return 0.05 + 0.95 * sm(-0.5, 0.5, wob(S, 32 + k + 11, t));
}
function wob(S, i, t) {
  t *= 1.33;
  return 0.62 * sin((TAU * t) / PER[i][0] + S.ph[2 * i]) + 0.38 * sin((TAU * t) / PER[i][1] + S.ph[2 * i + 1]);
}

const MINL = 0.5;       // no ribbon is narrower than this many LEDs, so a focus stays a spot
const PAN = 9;          // how far the axis pans either side of the middle of the panel
const HF = 31;          // half-width of the source fan at the stop plane
const KT = 1.7;         // the soft shoulder of the tone mapper
const AL = 0.5;         // brightness of a ray line, all wavelengths together
const RIB = 0.14;       // how much of the strips of light is mixed in under the lines
const prof = (h) => 0.45 + 0.55 * exp(-(h * h) / 300);
const BY = 0.6;         // brightness of a ray that misses the glass, against one that goes through
const HZ = 0.19 / 16;    // how much of the beam is scattered into the dark around it
const LSIG = 0.7;       // a line is a gaussian of this sigma, in LEDs
const LUTS = new Float32Array(96);

// A ray against a sphere of curvature c with its vertex on the axis at yv. Leaves the
// point in HX, HY and the unit normal that faces the source in NX, NY. Returns t, or -1.
let HX = 0, HY = 0, NX = 0, NY = -1;
function hit(px, py, dx, dy, yv, c) {
  if (abs(c) < 1e-7) {
    const t = (yv - py) / dy;
    HX = px + t * dx;
    HY = yv;
    NX = 0;
    NY = -1;
    return t;
  }
  const R = 1 / c, cy = yv + R, qx = px - AX, qy = py - cy;
  const b = qx * dx + qy * dy, disc = b * b - (qx * qx + qy * qy - R * R);
  if (disc < 0) return -1;
  const t = -b - (R > 0 ? 1 : -1) * sqrt(disc);
  HX = px + t * dx;
  HY = py + t * dy;
  NX = (HX - AX) / R;
  NY = (HY - cy) / R;
  return t;
}
let RDX = 0, RDY = 1;
// Snell's law in two dimensions; false when the ray is totally reflected.
function refract(dx, dy, mu) {
  const ci = -(NX * dx + NY * dy);
  const s2 = mu * mu * (1 - ci * ci);
  if (s2 >= 1) return false;
  const k = mu * ci - sqrt(1 - s2);
  RDX = mu * dx + k * NX;
  RDY = mu * dy + k * NY;
  return true;
}

function colours(S, tau, hue) {
  const a = cos(TAU * hue), c = sin(TAU * hue) / sqrt(3), b = (1 - a) / 3;
  const m0 = a + b, m1 = b - c, m2 = b + c;
  const lc = S.lc;
  let sr = 0, sg = 0, sb = 0;
  for (let j = 0; j < NW; j++) {
    const w = exp((tau * (S.lam[j] - 550)) / 150);
    const r = S.base[j * 3] * w, g = S.base[j * 3 + 1] * w, bl = S.base[j * 3 + 2] * w;
    const R = m0 * r + m1 * g + m2 * bl, G = m2 * r + m0 * g + m1 * bl, B = m1 * r + m2 * g + m0 * bl;
    lc[j * 3] = R;
    lc[j * 3 + 1] = G;
    lc[j * 3 + 2] = B;
    sr += R;
    sg += G;
    sb += B;
  }
  S.ws[0] = sr;
  S.ws[1] = sg;
  S.ws[2] = sb;
}

// The rays of one wavelength: for each height in S.rh, trace the three surfaces with Snell's
// law and fill S.rx with the ray's x at the centre of every row from the stop down.
function shoot(S, j, n, xs, ys, c1, c3) {
  const nc = S.nc[j], nf = S.nf[j], { ok, rx, rh } = S;
  const y2v = YL + TC, y3v = YL + TC + TF;
  for (let i = 0; i < n; i++) {
    ok[i] = 0;
    let dx = AX + rh[i] - xs, dy = YL - ys;
    const nn = 1 / sqrt(dx * dx + dy * dy);
    dx *= nn;
    dy *= nn;
    const s0 = dx / dy;
    let t = hit(xs, ys, dx, dy, YL, c1);
    if (t < 0) continue;
    const x1 = HX, y1 = HY;
    if (!refract(dx, dy, 1 / nc)) continue;
    let ex = RDX, ey = RDY;
    t = hit(x1, y1, ex, ey, y2v, -c1);
    if (t < 0) continue;
    const x2 = HX, y2 = HY, sl1 = ex / ey;
    if (!refract(ex, ey, nc / nf)) continue;
    ex = RDX;
    ey = RDY;
    t = hit(x2, y2, ex, ey, y3v, c3);
    if (t < 0) continue;
    const x3 = HX, y3 = HY, sl2 = ex / ey;
    if (!refract(ex, ey, nf)) continue;
    if (RDY < 0.02 || y2 < y1 || y3 < y2) continue;
    ok[i] = 1;
    const sl3 = RDX / RDY, o = i * H;
    for (let r = YL; r < H; r++) {
      const yy = r + 0.5;
      rx[o + r] = yy < y1 ? x1 + s0 * (yy - y1) : yy < y2 ? x1 + sl1 * (yy - y1) : yy < y3 ? x2 + sl2 * (yy - y2) : x3 + sl3 * (yy - y3);
    }
  }
}

// A step of height v from x rightwards, with the pixel it starts in only partly covered. A strip
// is one step up and one down, summed along the row at the end, so it costs the same however wide.
function step(acc, ao, x, vr, vg, vb) {
  if (x <= 0) {
    acc[ao] += vr;
    acc[ao + 1] += vg;
    acc[ao + 2] += vb;
    return;
  }
  const p = x | 0, f = x - p, g = 1 - f, o = ao + p * 3;
  acc[o] += vr * g;
  acc[o + 1] += vg * g;
  acc[o + 2] += vb * g;
  acc[o + 3] += vr * f;
  acc[o + 4] += vg * f;
  acc[o + 5] += vb * f;
}

// The strips of light between neighbouring rays, each carrying its share of the beam.
function strips(S, j, acc) {
  const { ok, rx, rh } = S;
  const cr = S.lc[j * 3], cg = S.lc[j * 3 + 1], cb = S.lc[j * 3 + 2], STR = (W + 2) * 3;
  for (let i = 0; i < NH - 1; i++) {
    if (!ok[i] || !ok[i + 1]) continue;
    const flux = I0 * (rh[i + 1] - rh[i]) * prof((rh[i] + rh[i + 1]) * 0.5);
    const o0 = i * H, o1 = o0 + H;
    for (let r = YL; r < H; r++) {
      let a = rx[o0 + r], b = rx[o1 + r];
      if (b < a) {
        const q = a;
        a = b;
        b = q;
      }
      let len = b - a;
      if (len < MINL) {
        a = (a + b) * 0.5 - MINL * 0.5;
        b = a + MINL;
        len = MINL;
      }
      if (b <= 0 || a >= W) continue;
      const k = flux / len, ao = r * STR;
      step(acc, ao, a, k * cr, k * cg, k * cb);
      if (b < W) step(acc, ao, b, -k * cr, -k * cg, -k * cb);
    }
  }
}

// One row of a soft line: a gaussian of the distance to the line, as it runs at slope sl.
function soft(buf, r, x, sl, cr, cg, cb) {
  const cs2 = 1 / (1 + sl * sl), hw = 2.2 * (1 + abs(sl)), LUT = LUTS;
  for (let p = max(0, floor(x - hw)), p1 = min(W - 1, ceil(x + hw)); p <= p1; p++) {
    const dd = p + 0.5 - x, d2 = dd * dd * cs2;
    if (d2 >= 5.9) continue;
    const g = LUT[(d2 * 16) | 0], q = (r * W + p) * 3;
    buf[q] += g * cr;
    buf[q + 1] += g * cg;
    buf[q + 2] += g * cb;
  }
}

// Each ray as a soft line about two LEDs wide in the colour of its wavelength.
function lines(S, j, n, buf) {
  const { ok, rx, lw } = S;
  for (let i = 0; i < n; i++) {
    if (!ok[i]) continue;
    const wk = lw[i] * prof(S.rh[i]) * AL, o = i * H;
    for (let r = YL; r < H; r++) {
      const x = rx[o + r];
      soft(buf, r, x, (r + 1 < H ? rx[o + r + 1] : x + x - rx[o + r - 1]) - x, S.lc[j * 3] * wk, S.lc[j * 3 + 1] * wk, S.lc[j * 3 + 2] * wk);
    }
  }
}

// A ray that misses the glass: straight from the source, for the first rows rows of the panel.
function straight(S, h, w, xs, ys, rows, buf) {
  const sl = (AX + h - xs) / (YL - ys), ws = S.ws;
  for (let r = 0; r < rows; r++) soft(buf, r, xs + sl * (r + 0.5 - ys), sl, ws[0] * w * AL, ws[1] * w * AL, ws[2] * w * AL);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = cl(k[0], -0.5, 0.5);
  S.speed = cl(k[1], 1, 4);
  S.kf = cl(k[2], -1, 1);
  S.ka = cl(k[3], -1, 1);
  if (!S.warm) {
    S.warm = true;
    S.tt = 40 + 60 * random();
    for (let i = 0; i < 96; i++) LUTS[i] = exp(-(i / 16) / (2 * LSIG * LSIG));
    for (let i = 0; i < 1024; i++) S.TL[i] = 1 - exp((-KT * (i + 0.5)) / 170);
  }
  S.tt += cl(dt || 0, 0, 0.1) * S.speed;
}

function lensAt(S, kap, out) {
  const q = cl(kap, 0, (S.NK - 1) * 0.05) / 0.05, j = min(floor(q), S.NK - 2), f = q - j;
  out[0] = S.c1T[j] + (S.c1T[j + 1] - S.c1T[j]) * f;
  out[1] = S.c3T[j] + (S.c3T[j + 1] - S.c3T[j]) * f;
}

function sag(c, h) {
  const q = c * c * h * h;
  return q >= 0.98 ? c * h * h : (c * h * h) / (1 + sqrt(1 - q));
}

// A soft line along the arc of one surface, drawn into the frame for the columns the lens spans.
function arc(out, c, yv, hd, amp, cr, cg, cb) {
  for (let x = 0; x < W; x++) {
    const h = x + 0.5 - AX, ah = abs(h);
    if (ah > hd) continue;
    const yc = yv + sag(c, h), slope = (c * h) / sqrt(max(0.05, 1 - c * c * h * h)), cs = 1 / sqrt(1 + slope * slope);
    const edge = 1 - 0.6 * sm(hd - 6, hd, ah);
    const y0 = max(0, floor(yc - 7)), y1 = min(H - 1, ceil(yc + 7));
    for (let y = y0; y <= y1; y++) {
      const d = (y + 0.5 - yc) * cs;
      const g = (exp(-(d * d) / 1.3) + 0.22 * exp(-(d * d) / 14)) * amp * edge;
      const o = (y * W + x) * 3;
      out[o] += g * cr;
      out[o + 1] += g * cg;
      out[o + 2] += g * cb;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const t = S.tt;
  // --- the state of the doublet, the source and the sensor at this moment
  const base = S.kf < 0 ? 0.4 * (1 + S.kf) : S.kf < 0.5 ? 0.4 + 1.2 * S.kf : 1 + 0.6 * (S.kf - 0.5);
  const kap = max(0, base + 0.3 * wob(S, 2, t) * min(1, base / 0.3));
  const lp = S.tmp;
  lensAt(S, kap, lp);
  const c1 = lp[0], c3 = lp[1];
  const rc = 1 / c1, sE = (TC - 1) / 2, hnat = sqrt(max(1, 2 * rc * sE - sE * sE));
  const hap = min(hnat - 0.3, 10.5 + 5.75 * (1 + S.ka)) * (0.78 + 0.22 * wob(S, 1, t));
  const ys = YS + 100 * wob(S, 11, t);
  const tilt = 0.18 * wob(S, 0, t);
  AX = XC + PAN * wob(S, 31, t);
  const xs = AX - tilt * (YL - ys);
  const yd = 100 + 12 * wob(S, 3, t);
  const tau = 0.01 + 0.12 * wob(S, 4, t), inten = 1 + 0.3 * wob(S, 30, t);
  const tr = inten * (1 + 0.14 * wob(S, 57, t)), tg = inten * (1 + 0.1 * wob(S, 55, t)), tb = inten * (1 + 0.14 * wob(S, 56, t));
  colours(S, tau, S.hue);
  // --- the strips of light, summed over the wavelengths
  const acc = S.acc, raw = S.raw, ln = S.ln, STR = (W + 2) * 3;
  acc.fill(0);
  ln.fill(0);
  for (let i = 0; i < NH; i++) {
    const u = (2 * i) / (NH - 1) - 1;
    S.rh[i] = hap * (0.5 * u + 0.5 * sin(u * 1.5707963));
  }
  for (let j = 0; j < NW; j++) {
    shoot(S, j, NH, xs, ys, c1, c3);
    strips(S, j, acc);
  }
  // --- the lines: rays at fixed heights; as the stop closes on one it turns into a ray that misses the glass
  let nl = 0;
  const ws = S.ws;
  for (let k = -7; k <= 7; k++) {
    const h = k * LS + S.jit[k + 11], w = 1 - sm(hap - 1.5, hap + 0.5, abs(h));
    if (w > 0.02) {
      S.rh[nl] = h;
      S.lw[nl] = w * (0.6 + 0.4 * gk(S, k, t));
      nl++;
    }
    if (w > 0.02) straight(S, h, w * prof(h), xs, ys, YL, ln);
    if (w < 0.98) straight(S, h, (1 - w) * BY * gk(S, k, t), xs, ys, H, ln);
  }
  for (let k = -11; k <= 11; k++) if (abs(k) > 7 && abs(k * LS) < HF + 6) straight(S, k * LS + S.jit[k + 11], BY * gk(S, k, t), xs, ys, H, ln);
  for (let j = 0; j < NW; j++) {
    shoot(S, j, nl, xs, ys, c1, c3);
    lines(S, j, nl, ln);
  }
  for (let r = YL; r < H; r++) {
    let sr = 0, sg = 0, sb = 0;
    const ao = r * STR;
    for (let x = 0; x < W; x++) {
      sr += acc[ao + x * 3];
      sg += acc[ao + x * 3 + 1];
      sb += acc[ao + x * 3 + 2];
      const o = (r * W + x) * 3;
      raw[o] = sr > 0 ? sr : 0;
      raw[o + 1] = sg > 0 ? sg : 0;
      raw[o + 2] = sb > 0 ? sb : 0;
    }
  }
  // above the stop the light inside the aperture is one white strip
  for (let r = 0; r < YL; r++) {
    const yy = r + 0.5, tq = (yy - ys) / (YL - ys), dens = 1 / tq;
    for (let x = 0; x < W; x++) {
      const hh = (x + 0.5 - xs) / tq + xs - AX;
      const o = (r * W + x) * 3, k = I0 * dens * prof(hh) * sm(-0.9, 0.9, (hap - abs(hh)) * tq);
      raw[o] = k * ws[0];
      raw[o + 1] = k * ws[1];
      raw[o + 2] = k * ws[2];
    }
  }
  // --- scattered light: the beam blurred over a wide area, plus six slow indigo glows
  const hz = S.hz, hz2 = S.hz2;
  hz.fill(0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      hz[(y >> 2) * 16 + (x >> 2)] += min(max(raw[o] * RIB + ln[o], raw[o + 1] * RIB + ln[o + 1], raw[o + 2] * RIB + ln[o + 2]), 0.8);
    }
  let src = hz, dst = hz2;
  for (let pass = 0; pass < 4; pass++) {
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 16; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) sum += src[cl(y + dy, 0, 31) * 16 + cl(x + dx, 0, 15)];
        dst[y * 16 + x] = sum / 9;
      }
    const q = src;
    src = dst;
    dst = q;
  }
  const gR = S.gR, gG = S.gG, gB = S.gB, GX = S.gx, GY = S.gy, GA = S.ga, GH = S.gh;
  for (let k = 0; k < 6; k++) {
    GX[k] = XC + 26 * wob(S, k < 3 ? 5 + k : 12 + k, t);
    GY[k] = 64 + 58 * wob(S, k < 3 ? 8 + k : 15 + k, t);
    GA[k] = 0.08 + 0.92 * sm(-0.7, 0.7, wob(S, 21 + k, t));
    GH[k] = 0.5 + 0.5 * wob(S, k < 3 ? 12 + k : 24 + k, t);
  }
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 16; x++) {
      const q = y * 16 + x, hl = src[q] * HZ;
      let r = hl * 0.55, g = hl * 0.65, b = hl * 0.9;
      for (let k = 0; k < 6; k++) {
        const dx = x * 4 + 2 - GX[k], dy = y * 4 + 2 - GY[k], sg = 15 + 3 * k;
        const e = exp(-(dx * dx + dy * dy) / (2 * sg * sg)) * GA[k], h = GH[k];
        // teal at 0, indigo at the middle, violet at 1
        r += e * 2 * (h < 0.5 ? 0.004 + 0.04 * h : 0.024 + 0.05 * (h - 0.5));
        g += e * 2 * (h < 0.5 ? 0.04 - 0.06 * h : 0.01 - 0.008 * (h - 0.5));
        b += e * 0.105;
      }
      gR[q] = r + 0.006;
      gG[q] = g + 0.005;
      gB[q] = b + 0.025;
    }
  // --- compose into a float frame
  const out = S.out, TL = S.TL;
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / 4 - 0.5, iy = cl(floor(fy), 0, 30), ty = cl(fy - iy, 0, 1);
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const r = (raw[o] * RIB + ln[o]) * tr, g = (raw[o + 1] * RIB + ln[o + 1]) * tg, b = (raw[o + 2] * RIB + ln[o + 2]) * tb;
      const m = max(r, g, b);
      const f = m > 1e-6 ? TL[min(1023, (m * 170) | 0)] / m : 0;
      const fx = (x + 0.5) / 4 - 0.5, ix = cl(floor(fx), 0, 14), tx = cl(fx - ix, 0, 1);
      const q = iy * 16 + ix, w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      out[o] = r * f + gR[q] * w00 + gR[q + 1] * w10 + gR[q + 16] * w01 + gR[q + 17] * w11;
      out[o + 1] = g * f + gG[q] * w00 + gG[q + 1] * w10 + gG[q + 16] * w01 + gG[q + 17] * w11;
      out[o + 2] = b * f + gB[q] * w00 + gB[q + 1] * w10 + gB[q + 16] * w01 + gB[q + 17] * w11;
    }
  }
  // --- the glass: a faint cool edge glow along the three surfaces, as wide as the light that goes through it
  const hd = min(hnat - 0.2, hap + 2.5);
  arc(out, c1, YL, hd, 0.2, 0.42, 0.62, 1.0);
  arc(out, -c1, YL + TC, hd, 0.1, 0.42, 0.62, 1.0);
  arc(out, c3, YL + TC + TF, hd, 0.16, 0.55, 0.55, 1.0);
  // --- the sensor and the plane it reads
  const sp = S.sp;
  const rr = cl(yd - 0.5, 0, H - 2), r0 = floor(rr), fr = rr - r0;
  let pk = 0;
  for (let x = 0; x < W; x++)
    for (let c = 0; c < 3; c++) {
      const o0 = (r0 * W + x) * 3 + c, o1 = o0 + W * 3;
      const v = (raw[o0] * (1 - fr) + raw[o1] * fr) * RIB + ln[o0] * (1 - fr) + ln[o1] * fr;
      sp[x * 3 + c] = v;
      if (v > pk) pk = v;
    }
  const gain = 1 / max(pk, 0.6);
  for (let y = 119; y < H; y++) {
    const dy = y + 0.5 - 123.5, vp = max(0, 1 - (dy * dy) / 12);
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const a = sp[x * 3] * gain, b = sp[x * 3 + 1] * gain, c = sp[x * 3 + 2] * gain, m = max(a, b, c);
      const f = m > 1e-6 ? TL[min(1023, (m * 170) | 0)] / m : 0;
      out[o] = out[o] * 0.15 + 0.012 + a * f * vp;
      out[o + 1] = out[o + 1] * 0.15 + 0.008 + b * f * vp;
      out[o + 2] = out[o + 2] * 0.15 + 0.04 + c * f * vp;
    }
  }
  for (let x = 0; x < W; x++) {
    const o = (119 * W + x) * 3;
    out[o] += 0.1;
    out[o + 1] += 0.16;
    out[o + 2] += 0.3;
  }
  for (let y = max(0, floor(yd) - 2); y <= min(118, floor(yd) + 2); y++) {
    const g = exp(-((y + 0.5 - yd) * (y + 0.5 - yd)) / 0.8);
    for (let x = 0; x < W; x++) {
      const tick = x < 4 || x > 59 ? 0.5 : 0.06;
      const o = (y * W + x) * 3;
      out[o] += g * tick * 0.45;
      out[o + 1] += g * tick * 0.62;
      out[o + 2] += g * tick;
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, min(255, out[o] * 255) | 0, min(255, out[o + 1] * 255) | 0, min(255, out[o + 2] * 255) | 0);
    }
}
