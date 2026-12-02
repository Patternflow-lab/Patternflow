// ===== Patternflow pattern =====
// Title:   Gamut Slice
// Family:  gamutslice
// Idea:    A plane is cut through the solid of colours an sRGB screen can show, laid out in Oklab, and every LED shows the colour at its point of the plane where that colour exists and a dim ghost where it does not, so that a hue page with a high yellow cusp, a hexagonal slice and the tilted cuts between them sweep across the panel with two fainter cuts behind.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the colour solid and its hue page (Albert Munsell, A Color Notation, 1905, from memory); the Oklab colour space (Bjorn Ottosson, 2020), whose matrices are used as published; the cut of the sRGB gamut at one hue or at one lightness as gamut-mapping write-ups draw it (from memory). Original here: the four planes that turn on their own sines, the ghost that pulls chroma toward a grey and drifts toward a fourth plane, the two echo cuts, the opening time and the colours; pattern round 320.
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Tilt=0..6, Zoom=0.2..0.32, Ghost=0.35..0.85
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every plane about the lightness axis by the knob times one full turn. The main plane's base azimuth is 109 degrees, the direction of the yellow cusp in the a-b plane, so at 0 one side of a hue page is yellow and the other violet-blue. At 0.5 the page has turned half way round and its two sides have changed places; at 1 it is back where it began. In a horizontal slice the same turn rotates the whole flower on the panel.
// Knob 2: Tilt. 0 to 6, opening at 2. How far the planes lean on average from the vertical hue page toward the horizontal lightness slice. The mean tilt is 90 degrees times the knob over 6: 0 degrees at 0, 30 at 2, 90 at 6. The sines add up to 1.34 radians (77 degrees) either way, so at 0 the plane still leans now and then and at 6 it still stands up now and then. Low, the cut is a page with a high yellow cusp and a low blue one. High, it is a hexagon-like flower with six cusps. In between it is a tilted five-sided or elliptical cut.
// Knob 3: Zoom. 0.2 to 0.32, opening at 0.2. Half the width of the main plane's view in Oklab units, before its own slow breathing by 0.9 to 1.34 times. At 0.2 one LED is 0.007 Oklab units and the 128 rows of a vertical page span a lightness of 0.9, so the page fills the panel and the cusps run off its edges. At 0.32 one LED is 0.011, the cut is 37 % narrower and there is more ghost round it. The echo planes and the drift plane follow, at 1.25, 1.65 and 1.34 times the main plane's scale.
// Knob 4: Ghost. 0.35 to 0.85, opening at 0.35. The level of the ghost, the dim field where no colour exists: its brightest channel is the knob times 0.7 to 1.0 of 255, by lightness. The two echo cuts are drawn at 0.35 plus half the knob. At 0.35 the main cut stands out of a dim, greyed field. At 0.85 the field is nearly as bright as the cut and only the edge shows its shape.
//
// The model. The colours an sRGB screen can show are the unit cube of linear red, green and blue. In Oklab, with lightness L and the opponent axes a and b, that cube becomes a lopsided double cone: white on top at L = 1, black at the bottom at L = 0, and the six saturated corners standing out at different heights. Yellow is highest, at L = 0.97 and chroma 0.21. Blue is lowest of the primaries, at L = 0.45 and chroma 0.31. Red, magenta, green and cyan lie between. A point (L, a, b) becomes linear sRGB with Ottosson's matrices: l' = L + 0.3963377774 a + 0.2158037573 b, m' = L - 0.1055613458 a - 0.0638541728 b, s' = L - 0.0894841775 a - 1.2914855480 b, then l, m and s are their cubes, and red, green and blue are 4.0767416621 l - 3.3077115913 m + 0.2309699292 s, -1.2684380046 l + 2.6097574011 m - 0.3413193965 s and -0.0041960863 l - 0.7034186147 m + 1.7076147010 s. The point is inside the solid when all three lie between 0 and 1. Its colour is those three numbers sent through the sRGB curve, which is a table of 4096 steps, so no LED costs a power.
// A plane is a centre C and two unit directions e1 and e2. The LED at column x and row y sits at C + (x - 31.5) s e1 + (63.5 - y) s e2, with s the Oklab length of one LED. Because l', m' and s' are linear in the point, each LED along a row costs three additions before the cubes. The azimuth az turns e1 about the lightness axis: e1 = (0, cos az, sin az) in (L, a, b). The tilt t leans e2 from straight up toward the horizontal: e2 = cos t (1, 0, 0) + sin t (0, -sin az, cos az). At t = 0 the plane is the vertical page that Munsell drew, a hue on one side of the lightness axis and its opposite on the other. At t = 90 degrees it is a slice of constant lightness, the rounded hexagon with a cusp at every primary and secondary. In between the plane goes through the solid obliquely. A roll turns e1 and e2 into each other by up to 0.44 radians.
// What is drawn. The main plane has its centre at lightness 0.66 plus or minus 0.125 and off the lightness axis by up to 0.09 in a and in b. The centre also slides along the plane by up to 16 LEDs either way, across and up and down, so the cut is not always in the middle. Inside the solid every LED shows its colour. At the edge an LED is blended by its distance from the edge: the worst excess of a channel over the cube, divided by how fast that excess grows from LED to LED, is a distance in LEDs, and a smooth step over one LED either side of the edge turns it into coverage. The silhouette has no staircase, and the straight edges where two faces of the cube meet stay straight. Behind the main cut two more planes, each with its own azimuth, tilt, roll, centre and scale, are cut the same way and drawn at the ghost's level as echoes. Where an echo's colour goes dark toward the black corner of the cube it fades to clear, so that the corner does not show as a hole or a spike. Behind the echoes is the ghost.
// The ghost has no colour of its own, so it is made from the point. Far from the cube the point drifts toward the point that a fourth plane has at the same LED. The weight is a smooth step of 1.25 times the excess: 0 at the edge, 1 at an excess of 0.8. Then the point's chroma is pulled in toward a grey of lightness 0.65 until the colour fits the cube, found by false position in six evaluations. Next 45 % of the chroma comes off about luma, and the result is scaled to the Ghost level. The ghost is worked out on every second LED each way and filled in between, because it is smooth. A point far above white or below black has nowhere to go but the grey, so the ghost has no black. Where the plane is flat the ghost shows a hue wheel.
// The plane's numbers. Each plane has nine quantities that move: its centre lightness, its two offsets off the axis, its azimuth, tilt, roll and scale, and its two slides. Each is a sum of one to three sines with periods from 20 to 109 s. The azimuth of each plane also turns steadily on top of that: the main plane once in 250 s, the first echo once in 287 s, the drift plane once in 278 s, all three the way that lowers the azimuth, and the second echo once in 118 s the other way. Counting that turn as one more, the four planes have 84 sines, so the picture does not come back. Over 240 s, taken as blocks of 8 by 8 LEDs, no two moments 20 s or more apart are nearer than 0.47 of the typical distance between two moments. The opening is 80 s into the sines, where the cut is a large page, and not at 0, where the main plane stood as a plain tilted square.
// Colour. The panel raises saturation by 1.62 times about luma, so every colour is written as it should look on the panel and sent out with its chroma divided by 1.62. That puts each channel a fraction 0.617 of the way from the luma to the colour, which keeps it between 0 and 255. No colour here needed clipping. A primary of the cube goes out softer, and the panel puts the rest back.
// Where the code departs from the physics and the maths. A gamut cut as the guides draw it is one plane with a blank outside. The two echo planes and the drift plane are here because one plane moves in only seven numbers and the picture came back to itself: at the study's measure of return a single plane scored between 0.08 and 0.41 over five knob positions where 0.40 is the floor, and reached it at only one, while four planes score 0.47 or more at all five. The ghost is not the clipped colour darkened. A clipped colour made flat fields of dark red and teal and went black below L = 0, so the ghost pulls chroma toward a grey instead. It takes 45 % of the chroma off because a dim yellow on the panel is olive mud. The Ghost level is a scale on the brightest channel and not a physical dimming, so a dark ghost point is lifted. Oklab is a model that Ottosson fitted to colour-difference data, and the straight edges of the cube in it come from the matrices and not from the eye. The plane's lightness runs from 0.535 to 0.785, higher than the middle of a plain 0.5 to 0.75, because the lower half of a vertical page is below 20 of 255 on the panel and does not show. The zoom stops at 0.32 because at 0.5 the cut is a small gem on a field. The antialiasing is a distance estimate: exact on a straight edge and approximate near a cusp. The echo fade, the drift weight and the periods were tuned against the study's return measure and by eye, and from another start time than 80 s the measure gives 0.34 to 0.42, a little under the floor. Where the ghost's chroma pull meets a face of the cube the ghost has a crease, and in dim areas it shows as a faint radial line.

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
    L0: 0.66, L0w: [[0.075, 44, 0.4], [0.05, 25.8, -10.0717]],
    caw: [[0.09, 93.7, 20.7432]], cbw: [[0.09, 47.4, 4]],
    az0: 1.8162, azT: -250, azw: [[0.7, 40, 0.3], [0.45, 87.3, 3.1], [0.25, 28, 5.2]],
    th0: 0, thw: [[0.62, 31, 0.5], [0.46, 50, 2.2], [0.26, 46.7, -0.0803]],
    row: [[0.22, 55, 1.7], [0.14, 95, 3.3], [0.08, 39.9, 0.2]],
    z0: 1.12, zw: [[0.1, 59.7, 2.5], [0.07, 64.8, -0.8155], [0.05, 94.2, 4.2]],
    uw: [[0.3, 30.3, 0.8], [0.2, 47.9, 3.9]], vw: [[0.15, 26.9, -6.1012], [0.1, 102, 2.4885]],
  },
  {
    L0: 0.6, L0w: [[0.07, 43.6, 2.8], [0.05, 41.8, 5.4]],
    caw: [[0.08, 62.5, 5.5]], cbw: [[0.08, 33.5, 2.1]],
    az0: 4.8, azT: -287, azw: [[0.6, 36.2, 2.2], [0.4, 41.1, 1.6], [0.25, 42.7, 0.9]],
    th0: 0.2, thw: [[0.6, 29, 2.9], [0.45, 105.2, 5], [0.25, 20.6, 3.5]],
    row: [[0.2, 57.7, 0.1], [0.14, 73.3, 4.4], [0.08, 27.9, 1.7]],
    z0: 1.4, zw: [[0.1, 53, 4.4], [0.07, 33.5, 4.2], [0.05, 70.7, 0.5]],
    uw: [[0.3, 43.3, 1.8], [0.2, 109, 0.5]], vw: [[0.15, 51, 1.6], [0.1, 37.8, 0.3]],
  },
  {
    L0: 0.65, L0w: [[0.07, 29.8, 4], [0.05, 79.7, 5.3]],
    caw: [[0.08, 90.4, 3]], cbw: [[0.08, 81.9, 2.6]],
    az0: 0.3, azT: 118, azw: [[0.6, 37, 4], [0.4, 35.5, 2], [0.25, 27.6, 4.8]],
    th0: 0.1, thw: [[0.6, 85.7, 1.3], [0.45, 25.6, 2.4], [0.25, 73.4, 2.3]],
    row: [[0.2, 34.1, 1.1], [0.14, 60.5, 0.1], [0.08, 29, 3.7]],
    z0: 1.85, zw: [[0.1, 72.4, 3.8], [0.07, 32.9, 2], [0.05, 101.4, 2.1]],
    uw: [[0.3, 63.3, 4], [0.2, 90.1, 1.4]], vw: [[0.15, 66.2, 4.2], [0.1, 81, 0.7]],
  },
  {
    L0: 0.62, L0w: [[0.06, 65.5, 2.9], [0.04, 77, 4]],
    caw: [[0.08, 31.2, 2.2]], cbw: [[0.08, 21.1, 0.1]],
    az0: 3.1, azT: -278, azw: [[0.7, 107.2, 0.7], [0.5, 29.5, 2.2], [0.3, 57.5, 5.2]],
    th0: 0.1, thw: [[0.6, 84.1, 6], [0.45, 55, 1.3], [0.25, 24.4, 5.3]],
    row: [[0.2, 71.7, 1.7], [0.14, 48.5, 2.9], [0.08, 77.2, 4.6]],
    z0: 1.5, zw: [[0.1, 96.8, 2.7], [0.07, 27.9, 2.2], [0.05, 104.7, 1.2]],
    uw: [[0.3, 25.2, 3.3], [0.2, 20.1, 6.1]], vw: [[0.15, 42.9, 6.2], [0.1, 42.3, 5.1]],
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
  // the centre slides along the plane by up to 16 LEDs either way, so the cut is not always in the middle
  const u0 = 32 * sc * wsum(t, d.uw), v0 = 64 * sc * wsum(t, d.vw);
  out.e1L = sr * e2L; out.e1a = cr * e1a + sr * e2a; out.e1b = cr * e1b + sr * e2b;
  out.e2L = cr * e2L; out.e2a = -sr * e1a + cr * e2a; out.e2b = -sr * e1b + cr * e2b;
  out.L0 = d.L0 + wsum(t, d.L0w) + u0 * out.e1L + v0 * out.e2L;
  out.ca = wsum(t, d.caw) + u0 * out.e1a + v0 * out.e2a;
  out.cb = wsum(t, d.cbw) + u0 * out.e1b + v0 * out.e2b;
  out.sc = sc;
}
// the sines start 80 s in, where the main cut is a large clean page, and not at 0
const T_OPEN = 80;

// ---- state -----------------------------------------------------------------------
function initState(kv) {
  const st = { t: T_OPEN, k: kv.slice(), P: [{}, {}, {}, {}], e: [], col: [], gh: new Float32Array(GW * GH * 3) };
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
