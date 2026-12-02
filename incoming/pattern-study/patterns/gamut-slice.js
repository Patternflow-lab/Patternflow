// ===== Patternflow pattern =====
// Title:   Gamut Slice
// Family:  gamutslice
// Idea:    A plane is cut through the solid of colours an sRGB screen can show, drawn in Oklab, and every LED shows the colour at its point of the plane where that colour exists and a dim ghost where it does not.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the colour solid (Albert Munsell, A Color Notation, 1905, from memory) and the Oklab colour space (Bjorn Ottosson, 2020); the cut as the guides to gamut mapping draw it, one hue page or one lightness slice at a time. Original here: the plane that wanders and turns and the ghost outside the solid; pattern round 320.
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Tilt=0..6, Zoom=0.2..0.32, Ghost=0.35..0.85
//
// Knob 1: x
// Knob 2: x
// Knob 3: x
// Knob 4: x

const W = 64, H = 128, N = W * H;
const { exp, sin, cos, sqrt, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

// The panel raises saturation 1.62 times about luma, so a colour goes out with its chroma divided by 1.62.
const PRE = 1 / 1.62;

// sRGB encode of a linear value in 0..1, to 0..255
const NL = 4096;
const ENC = new Float32Array(NL + 1);
for (let i = 0; i <= NL; i++) {
  const v = i / NL;
  ENC[i] = 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055);
}
const encLin = (v) => ENC[((v <= 0 ? 0 : v >= 1 ? 1 : v) * NL + 0.5) | 0];

const KRANGE = [[0, 1], [0, 6], [0.2, 0.32], [0.35, 0.85]];
const knobsOf = (kv) => kv.map((v, i) => cl(v, KRANGE[i][0], KRANGE[i][1]));

// ---- the planes ------------------------------------------------------------------
// Each plane is a centre, an azimuth, a tilt, a roll and a scale, every one a sum of slow sines.
const S = (t, T, p) => sin(TAU * t / T + p);
const wsum = (t, list) => {
  let v = 0;
  for (let i = 0; i < list.length; i++) v += list[i][0] * S(t, list[i][1], list[i][2]);
  return v;
};
const PLANES = [
  {
    L0: 0.625, L0w: [[0.075, 44, 0.4], [0.05, 21.4, 2.6]],
    caw: [[0.04, 20.1, 1.1]], cbw: [[0.04, 33.7, 4]],
    az0: 1.9, azT: 121.378, azw: [[0.7, 40, 0.3], [0.45, 87.3, 3.1], [0.25, 28, 5.2]],
    th0: 0, thw: [[0.62, 31, 0.5], [0.46, 50, 2.2], [0.26, 80, 4.4]],
    row: [[0.22, 55, 1.7], [0.14, 95, 3.3], [0.08, 23, 0.2]],
    z0: 1.12, zw: [[0.1, 59.7, 2.5], [0.07, 113, 0.9], [0.05, 35, 4.2]],
    uw: [[0.3, 57, 0.8], [0.2, 97, 3.9]], vw: [[0.15, 69, 5.3], [0.1, 37, 2.4]],
  },
  {
    L0: 0.6, L0w: [[0.07, 37, 3.4], [0.05, 91, 0.8]],
    caw: [[0.05, 20.1, 1.6]], cbw: [[0.05, 97, 0.3]],
    az0: 4.8, azT: -279.6539, azw: [[0.6, 36.2, 2.2], [0.4, 71.2, 0.1], [0.25, 42.7, 0.9]],
    th0: 0.2, thw: [[0.6, 29, 2.9], [0.45, 59, 5.1], [0.25, 101, 1]],
    row: [[0.2, 43, 4.1], [0.14, 73.3, 4.4], [0.08, 89.6, 2.1]],
    z0: 1.4, zw: [[0.1, 53, 4.4], [0.07, 33.5, 4.2], [0.05, 70.7, 0.5]],
    uw: [[0.3, 73, 3.1], [0.2, 109, 0.5]], vw: [[0.15, 51, 1.6], [0.1, 33, 4.8]],
  },
  {
    L0: 0.65, L0w: [[0.07, 62.6, 3.9], [0.05, 83, 1.9]],
    caw: [[0.05, 40.9, 3.7]], cbw: [[0.05, 73.4, 0.4]],
    az0: 0.3, azT: 151, azw: [[0.6, 37, 4], [0.4, 79, 0.2], [0.25, 31, 2.9]],
    th0: 0.1, thw: [[0.6, 35, 5.7], [0.45, 61, 3.2], [0.25, 73.4, 2.3]],
    row: [[0.2, 43.8, 0.2], [0.14, 60.5, 0.1], [0.08, 29, 3.7]],
    z0: 1.85, zw: [[0.1, 67, 1.3], [0.07, 139, 3.6], [0.05, 43, 2.8]],
    uw: [[0.3, 63, 5], [0.2, 46.7, 0.6]], vw: [[0.15, 39.9, 0.5], [0.1, 81, 0.7]],
  },
  {
    L0: 0.62, L0w: [[0.06, 41.2, 4.8], [0.04, 77, 4]],
    caw: [[0.05, 24.2, 4.6]], cbw: [[0.05, 89, 3.3]],
    az0: 3.1, azT: 231.2434, azw: [[0.7, 107.2, 0.7], [0.5, 91.5, 6.1], [0.3, 63, 0.7]],
    th0: 0.1, thw: [[0.6, 27, 4.2], [0.45, 55, 1.3], [0.25, 93, 2.7]],
    row: [[0.2, 39, 0.9], [0.14, 53.9, 2.3], [0.08, 21, 5]],
    z0: 1.5, zw: [[0.1, 57, 3], [0.07, 119, 5.1], [0.05, 31, 0.6]],
    uw: [[0.3, 25.2, 3.3], [0.2, 101, 5.6]], vw: [[0.15, 22.4, 5.1], [0.1, 79, 3.8]],
  },
];

function planeAt(t, k, d, out) {
  const az = d.az0 + TAU * k[0] + TAU * t / d.azT + wsum(t, d.azw);
  // tilt from the vertical page (0) to the horizontal slice (pi/2)
  const th = d.th0 + 0.5 * PI * k[1] / 6 + wsum(t, d.thw);
  const ro = wsum(t, d.row);
  const ca1 = cos(az), sa1 = sin(az), ct = cos(th), st = sin(th), cr = cos(ro), sr = sin(ro);
  // e1 = (0, cos az, sin az), e2 = cos th * up + sin th * (0, -sin az, cos az), then turned by the roll
  const e1a = ca1, e1b = sa1;
  const e2L = ct, e2a = -st * sa1, e2b = st * ca1;
  const sc = k[2] * (d.z0 + wsum(t, d.zw)) / 32;
  // the centre slides along the plane by up to half a panel, so the cut is not always in the middle
  const u0 = 32 * sc * wsum(t, d.uw), v0 = 64 * sc * wsum(t, d.vw);
  out.e1L = sr * e2L; out.e1a = cr * e1a + sr * e2a; out.e1b = cr * e1b + sr * e2b;
  out.e2L = cr * e2L; out.e2a = -sr * e1a + cr * e2a; out.e2b = -sr * e1b + cr * e2b;
  out.L0 = d.L0 + wsum(t, d.L0w) + u0 * out.e1L + v0 * out.e2L;
  out.ca = wsum(t, d.caw) + u0 * out.e1a + v0 * out.e2a;
  out.cb = wsum(t, d.cbw) + u0 * out.e1b + v0 * out.e2b;
  out.sc = sc;
}
// ---- state -----------------------------------------------------------------------
function initState(kv) {
  const st = { t: 0, k: kv.slice(), P: [{}, {}, {}, {}], e: [], col: [], gh: new Float32Array(GW * GH * 3) };
  for (let i = 0; i < 3; i++) { st.e.push(new Float32Array(N)); st.col.push(new Float32Array(N * 3)); }
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = knobsOf((input && input.knobValues) || [0, 2, 0, 0.06]);
  let st = params.st;
  if (!st) {
    st = params.st = initState(kv);
  } else {
    const d = cl(dt || 0, 0, 0.1);
    const a = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) st.k[i] += (kv[i] - st.k[i]) * a;
    st.t += d;
  }
  for (let i = 0; i < 4; i++) planeAt(st.t, st.k, PLANES[i], st.P[i]);
}

// ---- the ghost ---------------------------------------------------------------------
const G0 = 0.65;
const GW = 32, GH = 64;
const GSAT = 0.55;
// the worst excess over the cube of the point with these l', m', s' once each is pulled toward the grey G0 by q
function excessAt(l_, m_, s_, q) {
  let l = G0 + q * (l_ - G0), m = G0 + q * (m_ - G0), s = G0 + q * (s_ - G0);
  l = l * l * l; m = m * m * m; s = s * s * s;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  let ex = -r;
  if (-g > ex) ex = -g;
  if (-b > ex) ex = -b;
  if (r - 1 > ex) ex = r - 1;
  if (g - 1 > ex) ex = g - 1;
  if (b - 1 > ex) ex = b - 1;
  return ex;
}
const EX0 = -G0 * G0 * G0;
// the colour of that point with its chroma pulled in until it fits (found by false position), scaled so that its
// brightest channel sits at the Ghost level
function ghostOf(l_, m_, s_, ghostK, gh, i) {
  let q = 1;
  const f1 = excessAt(l_, m_, s_, 1);
  if (f1 > 0) {
    let a = 0, fa = EX0, b = 1, fb = f1, side = 0;
    for (let it = 0; it < 2; it++) {
      const c = 0.5 * (a + b), fc = excessAt(l_, m_, s_, c);
      if (fc > 0) { b = c; fb = fc; } else { a = c; fa = fc; }
    }
    for (let it = 0; it < 4; it++) {
      const c = (a * fb - b * fa) / (fb - fa), fc = excessAt(l_, m_, s_, c);
      if (fc > 0) { b = c; fb = fc; if (side === -1) fa *= 0.5; side = -1; }
      else { a = c; fa = fc; if (side === 1) fb *= 0.5; side = 1; }
    }
    q = a;
  }
  let l = G0 + q * (l_ - G0), m = G0 + q * (m_ - G0), s = G0 + q * (s_ - G0);
  l = l * l * l; m = m * m * m; s = s * s * s;
  let r = encLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  let g = encLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  let b = encLin(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
  // nearly half the chroma comes off, so that a dim yellow does not turn to olive mud
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  r = y + (r - y) * GSAT; g = y + (g - y) * GSAT; b = y + (b - y) * GSAT;
  const mx = max(r, g, b, 1);
  const lf = cl((y - 25) / 200, 0, 1);
  const f = ghostK * (0.7 + 0.3 * lf) * 255 / mx;
  gh[i] = r * f; gh[i + 1] = g * f; gh[i + 2] = b * f;
}

// ---- one cut of the solid ----------------------------------------------------------
// e gets the worst excess over the cube at each LED (negative inside), col the colour as sRGB 0..255 where the
// LED is inside or within a few LEDs of it, and gh, for the first plane only, the ghost where it is outside.
function cutPlane(P, e, col, gh, ghostK, G) {
  const sc = P.sc;
  const x0 = -31.5 * sc, y0 = 63.5 * sc;
  const dL = sc * P.e1L, dA = sc * P.e1a, dB = sc * P.e1b;
  // per column step of the three lms' values
  const dl = dL + 0.3963377774 * dA + 0.2158037573 * dB;
  const dm = dL - 0.1055613458 * dA - 0.0638541728 * dB;
  const ds = dL - 0.0894841775 * dA - 1.2914855480 * dB;
  // the second plane that the ghost drifts toward, with its steps along a row
  let gx0 = 0, gy0 = 0, gdl = 0, gdm = 0, gds = 0;
  if (G) {
    gx0 = -31.5 * G.sc; gy0 = 63.5 * G.sc;
    const gdL = G.sc * G.e1L, gdA = G.sc * G.e1a, gdB = G.sc * G.e1b;
    gdl = gdL + 0.3963377774 * gdA + 0.2158037573 * gdB;
    gdm = gdL - 0.1055613458 * gdA - 0.0638541728 * gdB;
    gds = gdL - 0.0894841775 * gdA - 1.2914855480 * gdB;
  }
  let p = 0;
  for (let y = 0; y < H; y++) {
    const v = y0 - y * sc;
    const L = P.L0 + x0 * P.e1L + v * P.e2L;
    const a = P.ca + x0 * P.e1a + v * P.e2a;
    const b = P.cb + x0 * P.e1b + v * P.e2b;
    let l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    let m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    let s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    let lG = 0, mG = 0, sG = 0;
    if (G) {
      const gv = gy0 - y * G.sc;
      const LG = G.L0 + gx0 * G.e1L + gv * G.e2L;
      const gaa = G.ca + gx0 * G.e1a + gv * G.e2a, gbb = G.cb + gx0 * G.e1b + gv * G.e2b;
      lG = LG + 0.3963377774 * gaa + 0.2158037573 * gbb;
      mG = LG - 0.1055613458 * gaa - 0.0638541728 * gbb;
      sG = LG - 0.0894841775 * gaa - 1.2914855480 * gbb;
    }
    for (let x = 0; x < W; x++, p++) {
      const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
      const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
      const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
      const bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
      // worst excess over the cube
      let ex = -r;
      if (-g > ex) ex = -g;
      if (-bl > ex) ex = -bl;
      if (r - 1 > ex) ex = r - 1;
      if (g - 1 > ex) ex = g - 1;
      if (bl - 1 > ex) ex = bl - 1;
      e[p] = ex;
      if (ex < 0.5) { col[p * 3] = encLin(r); col[p * 3 + 1] = encLin(g); col[p * 3 + 2] = encLin(bl); }
      if (gh && ((x | y) & 1) === 0 && ex > -1.5) {
        // the ghost, on every second LED each way: far from the cube the point drifts toward the second plane's,
        // then its chroma is pulled in toward a grey of lightness 0.65 until it fits the cube
        let w = ex * 1.25;
        w = w < 0 ? 0 : w > 1 ? 1 : w * w * (3 - 2 * w);
        ghostOf(l_ + w * (lG - l_), m_ + w * (mG - m_), s_ + w * (sG - s_), ghostK, gh, ((y >> 1) * GW + (x >> 1)) * 3);
      }
      l_ += dl; m_ += dm; s_ += ds;
      lG += gdl; mG += gdm; sG += gds;
    }
  }
}

// how much of an LED is inside the cube: the distance from the edge in LEDs is the excess over its slope
function coverage(e, p, x, y) {
  const ex = e[p];
  if (ex < -1 || ex > 1) return ex < 0 ? 1 : 0;
  const xm = x > 0 ? -1 : 0, xp = x < W - 1 ? 1 : 0, ym = y > 0 ? -W : 0, yp = y < H - 1 ? W : 0;
  const gx = (e[p + xp] - e[p + xm]) / (xp - xm), gy = (e[p + yp] - e[p + ym]) * (1 / ((yp - ym) / W));
  const dd = ex / (sqrt(gx * gx + gy * gy) + 1e-5);
  const c = cl(0.5 - 0.6 * dd, 0, 1);
  return c * c * (3 - 2 * c);
}

// An echo is the cut's own colour dimmed to the Ghost level. Where the cut goes dark toward the black corner of the
// cube the echo goes clear, so the corner does not show as a hole or a spike. ECHO[3] is how much of it stays.
const ECHO = [0, 0, 0, 0];
function echo(c, i, ke) {
  const r = c[i], g = c[i + 1], b = c[i + 2];
  const mx = max(r, g, b, 1);
  const al = mx >= 90 ? 1 : mx / 90;
  ECHO[0] = r * ke; ECHO[1] = g * ke; ECHO[2] = b * ke; ECHO[3] = al * al * (3 - 2 * al);
  return ECHO;
}

// ---- drawing ---------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st, ghostK = st.k[3];
  const eM = st.e[0], eA = st.e[1], eB = st.e[2], cM = st.col[0], cA = st.col[1], cB = st.col[2], gh = st.gh;
  cutPlane(st.P[0], eM, cM, gh, ghostK, st.P[3]);
  cutPlane(st.P[1], eA, cA, null, ghostK, null);
  cutPlane(st.P[2], eB, cB, null, ghostK, null);
  const ke = 0.35 + 0.5 * ghostK;
  let p = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, p++) {
      const ti = p * 3;
      const cov = coverage(eM, p, x, y);
      let r, g, b;
      if (cov >= 1) { r = cM[ti]; g = cM[ti + 1]; b = cM[ti + 2]; }
      else {
        const i0 = x >> 1, i1 = i0 < GW - 1 ? i0 + 1 : i0, j0 = y >> 1, j1 = j0 < GH - 1 ? j0 + 1 : j0;
        const tx = (x & 1) * 0.5, ty = (y & 1) * 0.5;
        const o00 = (j0 * GW + i0) * 3, o01 = (j0 * GW + i1) * 3, o10 = (j1 * GW + i0) * 3, o11 = (j1 * GW + i1) * 3;
        let gr = (gh[o00] * (1 - tx) + gh[o01] * tx) * (1 - ty) + (gh[o10] * (1 - tx) + gh[o11] * tx) * ty;
        let gg = (gh[o00 + 1] * (1 - tx) + gh[o01 + 1] * tx) * (1 - ty) + (gh[o10 + 1] * (1 - tx) + gh[o11 + 1] * tx) * ty;
        let gb = (gh[o00 + 2] * (1 - tx) + gh[o01 + 2] * tx) * (1 - ty) + (gh[o10 + 2] * (1 - tx) + gh[o11 + 2] * tx) * ty;
        const ca = coverage(eA, p, x, y);
        if (ca > 0) { const f = echo(cA, ti, ke), al = ca * f[3]; gr += (f[0] - gr) * al; gg += (f[1] - gg) * al; gb += (f[2] - gb) * al; }
        const cb = coverage(eB, p, x, y);
        if (cb > 0) { const f = echo(cB, ti, ke), al = cb * f[3]; gr += (f[0] - gr) * al; gg += (f[1] - gg) * al; gb += (f[2] - gb) * al; }
        if (cov > 0) { r = gr + (cM[ti] - gr) * cov; g = gg + (cM[ti + 1] - gg) * cov; b = gb + (cM[ti + 2] - gb) * cov; }
        else { r = gr; g = gg; b = gb; }
      }
      const y2 = 0.299 * r + 0.587 * g + 0.114 * b;
      display.setPixel(x, y, ((y2 + (r - y2) * PRE) + 0.5) | 0, ((y2 + (g - y2) * PRE) + 0.5) | 0, ((y2 + (b - y2) * PRE) + 0.5) | 0);
    }
  }
}
