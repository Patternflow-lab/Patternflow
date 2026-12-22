// ===== Patternflow pattern =====
// Title:   Aberration Sky
// Family:  lorentzsky
// Idea:    The whole sky as a fast traveller sees it, mapped by angle around the direction of motion: as the speed wanders from nothing up toward light's, the stars crowd into a cone ahead that swells and turns blue and bright, the sky behind empties and reddens, and at the top of the climb the cone is a starburst.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: aberration of starlight (James Bradley, 1728, the slow case, a nodding of the stars by about 20 arc-seconds a year; Albert Einstein, 1905, the exact formula for any speed, from memory); the relativistic Doppler factor (Einstein, 1905); the brightening of a moving source ahead of it, the headlight effect (from memory, as the textbooks of radiation treat it); the sky from a fast ship as the starbow (Poul Anderson, Tau Zero, 1970, from memory); a blackbody's colour from Planck's law and the CIE 1931 curves, as fitted by Wyman, Sloan and Shirley (2013); the azimuthal equidistant map. Original here: one sky drawn at once as stars, a galactic band and a haze, a speed that wanders by rapidity with its climaxes capped by a knob, a motion axis that drifts off the camera's axis, a lens that follows the cone, and the colours; pattern round 320
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Tint=-1..1, Top speed=0.2..3, Turn=-1..1, Richness=-1..1
//
// Knob 1: Tint. -1 to 1, opening at 0. It scales the colour temperature of every star, of the band and of the glows by 0.8 exp(0.8 K1), and the haze by 0.8 exp(0.4 K1). At 0 a star of 5800 K shows as 4600 K, a pale orange-white. At -1 it shows as 2100 K, an orange-red, and the whole sky is warm. At 1 it shows as 10300 K, blue-white, and the sky is cool. A slow swing of its own, 0.6 and 0.4 of a sine of 317 s and 523 s moving the exponent by up to 0.5, carries the same scale up and down over minutes, so the sky never keeps one colour for long.
// Knob 2: Top speed. 0.2 to 3, opening at 2. The cap on the rapidity, the number that adds when speeds add; beta is its tanh and gamma its cosh. At 0.2 beta never passes 0.197 and the sky is plain. At 1 the cap is beta 0.76 (gamma 1.54), at 2 it is 0.964 (gamma 3.76) and at 3 it is 0.995 (gamma 10.07). The wander of the rapidity is shaped by its own distribution. About 82 % of the time it stays below 1 (beta 0.76) whatever this knob says, with 29 % of the time below beta 0.2, and only the top 18 % is stretched up to the cap. So the knob sets how high the climaxes go, not how often there are any. At 2, beta is above 0.9 for 8 % of the time. At 3 it is above 0.98 for 6 % of it, about one second in sixteen. At the opening beta starts at 0.55 and reaches 0.96 after about 10 s.
// Knob 3: Turn. -1 to 1, opening at 0. It multiplies the pace of everything that turns by 2 to the power K3: 0.5 at -1, 1 at 0 and 2 at 1. At 0 the camera turns about its three axes at 2.6, 3.6 and 4.8 degrees a second, which slides the sky 1.3 to 2.4 LED a second near the middle at rest. The same pace carries the drift of the motion axis across the panel and the breathing of the lens.
// Knob 4: Richness. -1 to 1, opening at 0.06. The rest-frame sky holds 1440 stars at -1, 2585 at the opening and 3600 at 1. At most the brightest 209 of those on the panel are drawn one by one at -1, 438 at the opening and 845 at 1; the others still add to the glow. Star brightness goes by exp(0.85 K4), 0.43 to 2.34, the band by exp(0.7 K4), 0.5 to 2, and the haze by the square root of that.
//
// The model. An observer moves at a share beta of light's speed through stars that are at rest. A star that lies at angle theta from the direction of motion in the stars' own frame is seen at angle theta' with cos(theta') = (cos(theta) + beta) / (1 + beta cos(theta)). Bradley found the slow case in 1728: the Earth's 30 km/s, beta = 0.0001, shifts the stars by about 20 arc-seconds. At beta 0.5 a star at 90 degrees is seen at 60. At 0.964 half of all the stars are seen within 15 degrees of the direction of motion. At 0.995 everything up to 150 degrees from it is squeezed into 21 degrees, and everything behind is spread over the other 159. The light of that star arrives with its frequency multiplied by D = gamma (1 + beta cos(theta)), so a blackbody of temperature T is seen as one of D T: 5800 K at D = 2 is 11600 K and blue-white, at D = 0.5 it is 2900 K and orange. Its brightness is raised too. The energy a point source delivers goes as D^2 and the surface brightness of a glow as D^4 (both from memory), and the figures quoted for the headlight effect run from D^3 up. The code takes D^3 for a star, inside that range, and D^1.2 for a glow. The camera is not tied to the direction of motion. The map is centred on where the camera looks, and the motion axis is a point that sits some way off it. For each star the code turns its direction into the camera's own axes, boosts it along the motion axis and reads off where it lands. For each block of LEDs it does the same in reverse, from the direction that block looks along back to the rest-frame direction it shows, and samples the band, the glows and the haze there.
//
// What is drawn. The map is azimuthal equidistant: the distance of an LED from the middle of the panel, (32, 56), is the angle from the camera's axis, 0.5 LED a degree at rest. That puts 112 degrees at the top edge, 64 at the sides, 143 at the bottom edge and 129 and 157 at the top and bottom corners. The lens follows the cone: the scale is multiplied by 1 + 0.65 beta^2, so at beta 0.96 the cone is 1.6 times larger and fills the middle of the panel, and by a breathing factor of about 0.8 to 1.2. The motion axis drifts across the panel. It sits 15 LED from the middle half the time and 24 or more one time in twenty, with a soft limit of 24 LED sideways and 32 up or down. The camera turns as well, so the cone moves and the sky slides under it. The stars: 3600 of them on the rest-frame sphere, 30 % pulled toward a galactic plane with a thicker bulge on one side of it and the rest uniform. Their fluxes follow a power law, the number brighter than b falling as b^-1.3, from 0.04 up to a cap of 9. Their temperatures are 20 % from 2800 to 3900 K, 24 % to 5300 K, 22 % to 7500 K, 16 % to 10500 K and 18 % to 30000 K, with the brightest leaning toward the cool giants or the hot B stars. A star is drawn as a Gaussian of sigma 0.88 to 1.45 LED, wider the brighter it is intrinsically, so none is a lone LED. Where the stars crowd, only the brightest 438 stand alone and the rest are added into the glow on a grid of 2 by 2 LED blocks, so the cone shows as a bright core with sparkles and not as a white disc. The band is a great circle, a Gaussian of 0.12 in the sine of the latitude, 16 degrees wide, with clouds from two octaves of 3D noise 26 degrees across, a bulge and a dust lane 2 degrees below its middle that takes 80 % of the light. Four glows 13 to 19 degrees across, at 16000, 5000, 9500 and 4500 K, lie at fixed places. Over the whole sphere lies a haze of patches 20 to 40 degrees across, from clear dark pockets to clouds at 0.48 of a LED's range. The clouds of the band and the haze drift through their noise at about 0.04 and 0.06 of a cell a second, so no sky comes back.
//
// Colour and tone. A table of 512 blackbody colours from 250 K to 600000 K, each 1.5 % apart, comes from Planck's law, the CIE curves and sRGB, with the chroma pushed 1.45 times out from the luma because blackbody light is pale. A star shows at T D times the scale of the Tint knob. Brightness goes through a log curve, v = (ln(1 + E/0.12) / ln(1 + W/0.12) - 0.12) / 0.88, and W, the white point, follows the level that only the brightest 0.6 % of the LEDs pass, between 7 and 260, rising within 0.35 s and falling over 1.8 s, as an eye or a camera opens and closes its iris. The brightest values go softly toward white, by up to half. The haze is added after the curve as a screen blend. Every colour goes out with its chroma divided by the panel's 1.62.
//
// Motion. The rapidity wanders as six slow noises of 14 to 143 s are summed. The sum is mapped through its own distribution, so the time spent at each speed is chosen and not left to the sum. The noise is value noise, and nothing in it repeats. The camera's orientation is three turns at steady rates, none a multiple of another, with wobbles of 5.7 and 4.3 s and slow ones of 14 to 21 s on top. That keeps it from coming back to an orientation it has been in, which a swinging heading does within a few minutes. Together with the drift of the clouds and the swing of the colour scale it keeps the picture from ever returning.
//
// How this differs from the others of the family. Terrell Rotation draws a sheet of cubes and spheres passing a pinhole camera, and Light Clocks draws a spacetime diagram. This draws neither an object nor a diagram. It draws the sky itself, the one thing a traveller sees of a universe at rest, and the only thing that changes is how fast the traveller goes.
//
// Where the code departs from the physics. The brightness is counted over all wavelengths. An eye would lose a star that the shift pushes into the ultraviolet, and here the stars ahead only brighten. The exponents 3 and 1.2 are chosen, not derived, and the diffuse sky is held to at least 0.3 of its rest brightness behind so that the back of the sky does not go black. The speed changes at once, with no acceleration. The camera turning and the motion axis drifting are not what a ship does, since a ship turning in the stars' frame needs a thrust. The star count and the temperature mix are invented, and so are the band, the glows and the haze, which are noise on the sphere. The haze is not starlight one could count. It is there so that the panel is never dark and nothing comes back, and its colour temperature is held above 5200 K at rest and 10400 K once beta passes 0.9 where the Doppler shift alone would turn it brown. The band is held above 4500 K for the same reason. Each of the glows and the band takes the blackbody colour, so there are no emission lines, no pink and no green. The lens that grows with beta and the motion axis off the camera's axis depart from a plain equidistant map, which has a fixed scale and a fixed centre. The cut to 438 stars drawn singly, the glow that takes the rest and the white point that follows the brightest LEDs are there to keep the cone readable. The diffuse sky is sampled on 2 by 2 LED blocks and interpolated. The rapidity wander is mapped through its own distribution, so the cap of the Top speed knob only shapes the highest 18 % of the time.

const W = 64, H = 128, NPX = W * H;
const { floor, exp, log, sin, cos, sqrt, pow, atan2, tanh, cosh, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const u = cl((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

const X0 = 32, Y0 = 56;           // where the direction of motion sits on the panel
const KR = 0.5 * 180 / PI;        // LED to a radian of angle from it: 0.5 LED a degree
const NS = 3600;                  // stars in the rest-frame sky
const GW = 32, GH = 64, GN = GW * GH;
const PRE = 1 / 1.62, PREH = 1.45 / 1.62;

// ---- the sky in its own rest frame: a galactic plane, a bulge, four faint glows ---------------
function unit(v) { const n = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return [v[0] / n, v[1] / n, v[2] / n]; }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const GZ = unit([0.22, 0.90, 0.37]);
const GX0 = unit([0.93, -0.30, 0.20]);
const GX = unit([GX0[0] - dot(GX0, GZ) * GZ[0], GX0[1] - dot(GX0, GZ) * GZ[1], GX0[2] - dot(GX0, GZ) * GZ[2]]);
const GY = cross(GZ, GX);
const GLOW = [
  { c: unit([-0.55, 0.45, -0.70]), s: 0.30, a: 0.55, T: 16000 },
  { c: unit([0.20, -0.75, 0.62]), s: 0.26, a: 0.50, T: 5000 },
  { c: unit([0.70, 0.35, -0.62]), s: 0.22, a: 0.45, T: 9500 },
  { c: unit([-0.80, -0.30, 0.52]), s: 0.34, a: 0.40, T: 4500 },
];
for (const g of GLOW) g.k = 2 / (g.s * g.s);

// ---- value noise, with a table that does not depend on the random seed ---------------------------
const PERM = new Uint8Array(512);
(function () {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = 12345;
  for (let i = 255; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = (s >> 8) % (i + 1);
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
})();
function vnoise(x, y, z) {
  const xf = floor(x), yf = floor(y), zf = floor(z);
  const fx = x - xf, fy = y - yf, fz = z - zf;
  const X = xf & 255, Y = yf & 255, Z = zf & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const A = PERM[X] + Y, AA = PERM[A] + Z, AB = PERM[A + 1] + Z;
  const B = PERM[X + 1] + Y, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
  const c00 = PERM[AA] + (PERM[AA + 1] - PERM[AA]) * w;
  const c01 = PERM[AB] + (PERM[AB + 1] - PERM[AB]) * w;
  const c10 = PERM[BA] + (PERM[BA + 1] - PERM[BA]) * w;
  const c11 = PERM[BB] + (PERM[BB + 1] - PERM[BB]) * w;
  const c0 = c00 + (c01 - c00) * v, c1 = c10 + (c11 - c10) * v;
  return (c0 + (c1 - c0) * u) * (1 / 255);
}
function fbm(x, y, z) {
  return 0.62 * vnoise(x, y, z) + 0.38 * vnoise(x * 2.03 + 5.2, y * 2.03 + 1.3, z * 2.03 + 9.1);
}

// smooth noise in one dimension, between about -0.7 and 0.7
const wn = (x, c) => 2 * vnoise(x + c, 7.7, 3.3) - 1;

// ---- blackbody colours ---------------------------------------------------------------------------
// Planck's law at 5 nm steps through fits of the CIE 1931 curves (Wyman, Sloan and Shirley, 2013), to linear sRGB,
// then the largest channel scaled to 1 and each channel written in sRGB. One entry for each 1.5 % of temperature.
const TLO = 250, THI = 600000, NT = 512, SATB = 1.45;
const LOGLO = log(TLO), LOGSPAN = log(THI) - LOGLO;
const CHR = new Float32Array(NT * 3);
(function () {
  const g = (l, m, a, b) => { const d = (l - m) / (l < m ? a : b); return exp(-0.5 * d * d); };
  const lam = [], xb = [], yb = [], zb = [];
  for (let l = 380; l <= 780; l += 5) {
    lam.push(l);
    xb.push(1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2));
    yb.push(0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1));
    zb.push(1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8));
  }
  for (let i = 0; i < NT; i++) {
    const T = exp(LOGLO + LOGSPAN * i / (NT - 1));
    let X = 0, Y = 0, Z = 0;
    for (let k = 0; k < lam.length; k++) {
      const l = lam[k];
      const e = 1.4388e7 / (l * T);
      const b = e > 600 ? 0 : 1 / (pow(l, 5) * (exp(e) - 1));
      X += b * xb[k]; Y += b * yb[k]; Z += b * zb[k];
    }
    let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
    let gg = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
    let bb = 0.0557 * X - 0.2040 * Y + 1.0570 * Z;
    r = max(r, 0); gg = max(gg, 0); bb = max(bb, 0);
    const m = max(r, gg, bb) || 1;
    const enc = (v) => { v /= m; return v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055; };
    // blackbody colours are pale, so their chroma is pushed 1.45 times out from the luma
    const er = enc(r), eg = enc(gg), eb = enc(bb), ly = 0.299 * er + 0.587 * eg + 0.114 * eb;
    const sr = max(ly + (er - ly) * SATB, 0), sg2 = max(ly + (eg - ly) * SATB, 0), sb2 = max(ly + (eb - ly) * SATB, 0);
    const mm = max(sr, sg2, sb2) || 1;
    CHR[i * 3] = sr / mm; CHR[i * 3 + 1] = sg2 / mm; CHR[i * 3 + 2] = sb2 / mm;
  }
})();
const tIndex = (T) => { const u = (log(T) - LOGLO) / LOGSPAN; return (u <= 0 ? 0 : u >= 1 ? NT - 1 : (u * (NT - 1) + 0.5) | 0) * 3; };

// ---- the stars ------------------------------------------------------------------------------------
const SX = new Float32Array(NS), SY = new Float32Array(NS), SZ = new Float32Array(NS);
const SB = new Float32Array(NS), ST = new Float32Array(NS);
function makeStars() {
  const tmp = [];
  for (let i = 0; i < NS; i++) {
    let n;
    if (Math.random() < 0.30) {
      // clustered along the plane, thickest toward the bulge
      let lon = Math.random() < 0.5 ? (Math.random() + Math.random() + Math.random() - 1.5) * 1.5 : Math.random() * TAU;
      const lat = (Math.random() + Math.random() + Math.random() - 1.5) * 0.55;
      const cl2 = cos(lat);
      n = [cl2 * cos(lon), cl2 * sin(lon), sin(lat)];
      n = [GX[0] * n[0] + GY[0] * n[1] + GZ[0] * n[2], GX[1] * n[0] + GY[1] * n[1] + GZ[1] * n[2], GX[2] * n[0] + GY[2] * n[1] + GZ[2] * n[2]];
    } else {
      const z = Math.random() * 2 - 1, a = Math.random() * TAU, r = sqrt(1 - z * z);
      n = [r * cos(a), r * sin(a), z];
    }
    const u = Math.random();
    const b = min(0.04 * pow(1 - u * 0.9999, -1 / 1.3), 9);
    // a temperature mix of a magnitude-limited sky: many cool dwarfs and giants, a share of A and B stars; the brightest lean to the two ends
    let c = Math.random();
    if (b > 0.5) c = Math.random() < 0.5 ? c * 0.35 : 0.8 + c * 0.2;
    let T;
    if (c < 0.20) T = 2800 * pow(3900 / 2800, Math.random());
    else if (c < 0.44) T = 3900 * pow(5300 / 3900, Math.random());
    else if (c < 0.66) T = 5300 * pow(7500 / 5300, Math.random());
    else if (c < 0.82) T = 7500 * pow(10500 / 7500, Math.random());
    else T = 10500 * pow(30000 / 10500, Math.random() * Math.random() * 0.5 + Math.random() * 0.5);
    tmp.push({ n, b, T });
  }
  tmp.sort((p, q) => q.b - p.b);
  for (let i = 0; i < NS; i++) {
    SX[i] = tmp[i].n[0]; SY[i] = tmp[i].n[1]; SZ[i] = tmp[i].n[2]; SB[i] = tmp[i].b; ST[i] = tmp[i].T;
  }
}

// ---- how fast, and which way -----------------------------------------------------------------------
const QT = [13.7, 21.9, 33.1, 53.3, 89.9, 143.3];
const QA = [0.20, 0.24, 0.27, 0.30, 0.31, 0.30];
const QP = [0.6, 2.5, 4.9, 1.3, 3.8, 5.6];
function qOf(t) {
  let q = 0;
  for (let k = 0; k < 6; k++) q += QA[k] * 1.6 * wn(t * 2 / QT[k], QP[k] * 17);
  return q;
}
// q's own distribution, from 4200 s of it, so that how long the ship spends at each rapidity can be chosen
const NQ = 6000, QS = new Float32Array(NQ);
for (let k = 0; k < NQ; k++) QS[k] = qOf(k * 0.7);
QS.sort();
// the rapidity at time t under a cap: 82 % of the time below 1 (beta 0.76), the rest spread from 1 up to the cap
function rapidity(t, cap) {
  const q = qOf(t);
  let lo = 0, hi = NQ;
  while (lo < hi) { const m = (lo + hi) >> 1; if (QS[m] < q) lo = m + 1; else hi = m; }
  const u = lo / NQ;
  const e = u < 0.82 ? 1.0 * pow(u / 0.82, 1.35) : 1.0 + (cap - 1.0) * pow((u - 0.82) / 0.18, 1.3);
  return e < cap ? e : cap;
}

// The camera's orientation: three turns about three axes, each at its own steady rate, none a multiple of another, with a wobble on each
function orient(st, u) {
  const a = 0.045 * u + 0.5 + 0.50 * wn(u / 14, 5.5) + 0.03 * sin(TAU * u / 5.7 + 1.9);
  const b = 0.062 * u + 2.0 + 0.45 * wn(u / 17, 41.1) + 0.02 * sin(TAU * u / 4.3 + 4.4);
  const c = 0.083 * u + 4.1 + 0.40 * wn(u / 21, 77.3);
  const ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), cc = cos(c), sc = sin(c);
  const m00 = ca, m01 = -sa * cb, m02 = sa * sb, m10 = sa, m11 = ca * cb, m12 = -ca * sb, m21 = sb, m22 = cb;
  const ex = st.ex, ey = st.ey, ez = st.ez;
  ex[0] = m00 * cc - m02 * sc; ex[1] = m10 * cc - m12 * sc; ex[2] = m21 * 0 - m22 * sc;
  ey[0] = m01; ey[1] = m11; ey[2] = m21;
  ez[0] = m00 * sc + m02 * cc; ez[1] = m10 * sc + m12 * cc; ez[2] = m22 * cc;
}

const knobsOf = (kv) => [cl(kv[0], -1, 1), cl(kv[1], 0.2, 3), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];

// ---- state ---------------------------------------------------------------------------------------
function initState(kv) {
  makeStars();
  const ex = [1, 0, 0], ey = [0, 1, 0], ez = [0, 0, 1];
  // each 2 by 2 block of LEDs: its distance from the middle of the panel and the direction of that distance
  const gr = new Float32Array(GN), gcx = new Float32Array(GN), gcy = new Float32Array(GN);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const dx = i * 2 + 1 - X0, dy = j * 2 + 1 - Y0, r = sqrt(dx * dx + dy * dy), q = j * GW + i;
    gr[q] = r; gcx[q] = r > 1e-6 ? dx / r : 0; gcy[q] = r > 1e-6 ? dy / r : 0;
  }
  const ix0 = new Int16Array(W), ix1 = new Int16Array(W), fx = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / 2 - 0.5, i0 = floor(u);
    ix0[x] = cl(i0, 0, GW - 1); ix1[x] = cl(i0 + 1, 0, GW - 1); fx[x] = cl(u - i0, 0, 1);
  }
  const iy0 = new Int16Array(H), iy1 = new Int16Array(H), fy = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    const u = (y + 0.5) / 2 - 0.5, i0 = floor(u);
    iy0[y] = cl(i0, 0, GH - 1); iy1[y] = cl(i0 + 1, 0, GH - 1); fy[y] = cl(u - i0, 0, 1);
  }
  return {
    t: 0, ex, ey, ez, beta: 0, gam: 1, eta: 0,
    cap: kv[1], tint: kv[0], turn: kv[2], rich: kv[3],
    gr, gcx, gcy, z: 1, ix0, ix1, fx, iy0, iy1, fy, tau: 0, hx: 0, hy: 0, hz: 1, ox: 0, oy: 0,
    GE: new Float32Array(GN * 3), GH: new Float32Array(GN * 3), HZ: new Float32Array(NPX * 3), E: new Float32Array(NPX * 3), W: 7, Wt: 7, ecut: 0.22, ecutT: 0.22, nt: 420,
  };
}

export function setup(params) { params.st = null; }

export function update(dt, input, params) {
  const kv = knobsOf((input && input.knobValues) || [0, 2, 0, 0.06]);
  let st = params.st;
  if (!st) {
    st = params.st = initState(kv);
    st.t = st.tau = T_OPEN;
  }
  const d = cl(dt || 0, 0, 0.1);
  const k = (tau) => 1 - exp(-d / tau);
  st.t += d;
  st.cap += (kv[1] - st.cap) * k(0.5);
  st.tint += (kv[0] - st.tint) * k(0.2);
  st.turn += (kv[2] - st.turn) * k(0.3);
  st.rich += (kv[3] - st.rich) * k(0.2);
  st.eta = rapidity(st.t, st.cap);
  st.beta = tanh(st.eta);
  st.gam = cosh(st.eta);
  st.W = exp(log(st.W) + (log(cl(st.Wt, 7, 260)) - log(st.W)) * k(st.Wt > st.W ? 0.35 : 1.8));
  st.ecut = exp(log(st.ecut) + (log(st.ecutT) - log(st.ecut)) * k(st.ecutT > st.ecut ? 0.25 : 1.2));
  st.nt = 420 * exp(0.7 * st.rich);
  const tm = pow(2, st.turn);
  st.tau += d * tm;
  const u = st.tau;
  orient(st, u);
  // the direction of motion is not quite where the camera looks: it wanders about the middle of the panel
  const ox = 24 * tanh((30 * wn(u / 21, 11.3) + 12 * wn(u / 9, 53.7)) / 24);
  const oy = 32 * tanh((38 * wn(u / 26, 97.1) + 14 * wn(u / 11, 31.9)) / 32);
  st.ox = ox; st.oy = oy;
  st.z = (1 + ZB * st.beta * st.beta) * (1 + 0.30 * wn(u / 17, 71.3));
  const rr = sqrt(ox * ox + oy * oy), al = rr / KR, sa = sin(al);
  st.hx = rr > 1e-6 ? sa * ox / rr : 0; st.hy = rr > 1e-6 ? sa * oy / rr : 0; st.hz = cos(al);
}
const T_OPEN = 220;

const GX1 = new Float32Array(16), GY1 = new Float32Array(16);
const LP = new Float32Array(NS * 4), LI = new Int16Array(NS), SH = new Int32Array(120);
const ECUT0 = 0.22, UGL = 1.0;

// ---- draw -----------------------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const E = st.E, HZ = st.HZ;
  const beta = st.beta, gam = st.gam;
  const ex = st.ex, ey = st.ey, ez = st.ez;
  // the colour temperature scale: the Tint knob, and a slow swing of its own that takes minutes
  const swing = 0.5 * (0.6 * sin(TAU * st.t / 317 + 1.1) + 0.4 * sin(TAU * st.t / 523 + 4.0));
  const tsh = 0.8 * exp(0.4 * st.tint + swing);
  const tscale = 0.8 * exp(0.8 * st.tint + swing);
  const sg = exp(0.85 * st.rich);
  const bg = exp(0.7 * st.rich);
  const nact = floor(NS * (0.4 + 0.3 * (st.rich + 1)));

  // diffuse sky: for every 2 by 2 block of LEDs, the rest-frame direction it looks at
  const GE = st.GE, GHZ = st.GH, gr = st.gr, gcx = st.gcx, gcy = st.gcy;
  const kz = 1 / (KR * st.z);
  const hx = st.hx, hy = st.hy, hz = st.hz;
  // the clouds of the band and the haze drift through their noise, so that no sky comes back
  const d1x = 0.026 * st.t, d1y = -0.019 * st.t, d1z = 0.022 * st.t;
  const d2x = -0.034 * st.t, d2y = 0.043 * st.t, d2z = 0.027 * st.t;
  const hmin = 5200 + 5200 * sm(0.2, 0.9, beta);
  const hbg = sqrt(bg) * (1 + 0.06 * wn(st.t / 190, 201.7));
  const bgd = bg * (1 + 0.06 * wn(st.t / 210, 411.9));
  for (let q = 0; q < GN; q++) {
    const th = gr[q] * kz, sth = sin(th), ux = sth * gcx[q], uy = sth * gcy[q], uz = cos(th);
    const up = ux * hx + uy * hy + uz * hz;
    const den = 1 - beta * up;
    const Dd = 1 / (gam * den);
    const k = (up - beta) / den - Dd * up;
    const cx = Dd * ux + hx * k, cy = Dd * uy + hy * k, cz = Dd * uz + hz * k;
    const nx = cx * ex[0] + cy * ey[0] + cz * ez[0];
    const ny = cx * ex[1] + cy * ey[1] + cz * ez[1];
    const nz = cx * ex[2] + cy * ey[2] + cz * ez[2];
    const sb = nx * GZ[0] + ny * GZ[1] + nz * GZ[2];
    let lum = 0, T = 4300;
    const w = exp(-sb * sb * 34);
    if (w > 0.02) {
      const f1 = fbm(nx * 2.2 + 11 + d1x, ny * 2.2 + 3 + d1y, nz * 2.2 + 7 + d1z);
      const gx2 = nx * GX[0] + ny * GX[1] + nz * GX[2];
      const bulge = exp(-(1 - gx2) * 4.5);
      const dl = sb - 0.04 + 0.16 * (vnoise(nx * 2.3 + 2 + d1z, ny * 2.3 + 9 + d1x, nz * 2.3 + 5 + d1y) - 0.5);
      const dust = exp(-dl * dl * 300);
      const cloud = 0.25 + 1.6 * sm(0.30, 0.78, f1);
      lum = w * (0.25 + 0.85 * bulge) * cloud * (1 - 0.8 * dust);
      T = 4800 + 9000 * f1 * f1 * (1 - 0.5 * bulge);
    }
    let lg = 0, tg = 0;
    for (let g = 0; g < 4; g++) {
      const gl = GLOW[g];
      const dd = 1 - (nx * gl.c[0] + ny * gl.c[1] + nz * gl.c[2]);
      if (dd < 4 / gl.k) {
        const e = gl.a * exp(-dd * gl.k);
        lg += e; tg += e * gl.T;
      }
    }
    if (lg > 0.001) { T = (T * lum + tg) / (lum + lg); lum += lg; }
    if (lum > 0.0005) {
      const Df = pow(Dd, PDF);
      const e = lum * 0.75 * bgd * (Df < 0.3 ? 0.3 : Df);
      const bT = T * Dd * tscale;
      const ci = tIndex(bT < 4500 ? 4500 : bT);
      GE[q * 3] = e * CHR[ci]; GE[q * 3 + 1] = e * CHR[ci + 1]; GE[q * 3 + 2] = e * CHR[ci + 2];
    } else { GE[q * 3] = 0; GE[q * 3 + 1] = 0; GE[q * 3 + 2] = 0; }
    // a haze of unresolved stars over the whole sphere, in patches the size of a fist at arm's length
    const hf = fbm(nx * 1.5 + 31 + d2x, ny * 1.5 + 17 + d2y, nz * 1.5 + 23 + d2z);
    const hd = Dd < 0.6 ? 0.6 : Dd > 1.8 ? 1.8 : Dd;
    const ha = (0.04 + 0.44 * sm(0.36, 0.68, hf)) * hbg * pow(hd, 0.4);
    const hn = vnoise(nx * 1.4 + 3 + d2y, ny * 1.4 + 29 + d2z, nz * 1.4 + 13 + d2x);
    const hT = (3000 + 16000 * hn * hn) * Dd * tsh;
    const hc = tIndex(hT < hmin ? hmin : hT);
    GHZ[q * 3] = ha * CHR[hc]; GHZ[q * 3 + 1] = ha * CHR[hc + 1]; GHZ[q * 3 + 2] = ha * CHR[hc + 2];
  }
  // stars: first where each one lands and how bright it is, then the faintest are left out until about NT are lit
  let ns = 0;
  SH.fill(0);
  for (let i = 0; i < nact; i++) {
    const sx = SX[i], sy = SY[i], sz = SZ[i];
    const cx = sx * ex[0] + sy * ex[1] + sz * ex[2];
    const cy = sx * ey[0] + sy * ey[1] + sz * ey[2];
    const cz = sx * ez[0] + sy * ez[1] + sz * ez[2];
    const np = cx * hx + cy * hy + cz * hz;
    const D = gam * (1 + beta * np);
    const e0 = SB[i] * sg * D * D * D;
    if (e0 < ECUT0 * 0.5) continue;
    const k = (np + beta) / (1 + beta * np) - np / D;
    const ux = cx / D + hx * k, uy = cy / D + hy * k, uz = cz / D + hz * k;
    const sn = sqrt(max(ux * ux + uy * uy, 1e-12));
    const r = atan2(sn, uz) * KR * st.z;
    const px = X0 + r * ux / sn, py = Y0 + r * uy / sn;
    if (px < -5 || px > W + 5 || py < -5 || py > H + 5) continue;
    LP[ns * 4] = px; LP[ns * 4 + 1] = py; LP[ns * 4 + 2] = e0; LP[ns * 4 + 3] = D; LI[ns] = i;
    ns++;
    const hb = (log(e0) * 3.607 + 22) | 0;      // 0.2 stop bins, 2^-6 at bin 0
    SH[hb < 0 ? 0 : hb > 119 ? 119 : hb]++;
  }
  let cnt = 0, hbn = 119;
  while (hbn > 0 && (cnt += SH[hbn]) < st.nt) hbn--;
  st.ecutT = max(ECUT0, exp((hbn - 22) / 3.607));
  const ecut = st.ecut;
  // the stars too faint to stand alone still add to the glow, on the coarse grid
  for (let m = 0; m < ns; m++) {
    const e0 = LP[m * 4 + 2];
    if (e0 >= ecut * 1.7) continue;
    const fade = e0 < ecut ? 0 : sm(ecut, ecut * 1.7, e0);
    const amp = e0 * (1 - fade) * UGL;
    const D = LP[m * 4 + 3], i = LI[m];
    const gx = LP[m * 4] / 2 - 0.5, gy = LP[m * 4 + 1] / 2 - 0.5;
    const ci = tIndex(ST[i] * D * tscale);
    const x0 = floor(gx), y0 = floor(gy), fx = gx - x0, fy = gy - y0;
    for (let jj = 0; jj < 2; jj++) for (let ii = 0; ii < 2; ii++) {
      const xx = x0 + ii, yy = y0 + jj;
      if (xx < 0 || xx >= GW || yy < 0 || yy >= GH) continue;
      const wgt = amp * (ii ? fx : 1 - fx) * (jj ? fy : 1 - fy), o = (yy * GW + xx) * 3;
      GE[o] += wgt * CHR[ci]; GE[o + 1] += wgt * CHR[ci + 1]; GE[o + 2] += wgt * CHR[ci + 2];
    }
  }
  const ix0 = st.ix0, ix1 = st.ix1, fxs = st.fx, iy0 = st.iy0, iy1 = st.iy1, fys = st.fy;
  for (let y = 0; y < H; y++) {
    const ra = iy0[y] * GW, rb = iy1[y] * GW, wy = fys[y];
    for (let x = 0; x < W; x++) {
      const wx = fxs[x], a0 = (ra + ix0[x]) * 3, a1 = (ra + ix1[x]) * 3, b0 = (rb + ix0[x]) * 3, b1 = (rb + ix1[x]) * 3;
      const o = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) {
        const top = GE[a0 + c] + (GE[a1 + c] - GE[a0 + c]) * wx;
        const bot = GE[b0 + c] + (GE[b1 + c] - GE[b0 + c]) * wx;
        E[o + c] = top + (bot - top) * wy;
        const t2 = GHZ[a0 + c] + (GHZ[a1 + c] - GHZ[a0 + c]) * wx;
        const b2 = GHZ[b0 + c] + (GHZ[b1 + c] - GHZ[b0 + c]) * wx;
        HZ[o + c] = t2 + (b2 - t2) * wy;
      }
    }
  }

  for (let m = 0; m < ns; m++) {
    const px = LP[m * 4], py = LP[m * 4 + 1], e0 = LP[m * 4 + 2], D = LP[m * 4 + 3], i = LI[m];
    if (e0 < ecut) continue;
    const fade = e0 < ecut * 1.7 ? sm(ecut, ecut * 1.7, e0) : 1;
    const amp = e0 * fade;
    const sig = cl(0.85 + 0.45 * log(1 + 6 * SB[i] * sg) / 2.3026, 0.88, SMAX);
    const rad = (2.7 * sig + 0.5) | 0;
    const x0 = floor(px - rad + 0.5), y0 = floor(py - rad + 0.5);
    const ci = tIndex(ST[i] * D * tscale);
    const cr = CHR[ci] * amp, cg = CHR[ci + 1] * amp, cb = CHR[ci + 2] * amp;
    const inv = 1 / (2 * sig * sig);
    const n = 2 * rad + 1;
    for (let k = 0; k < n; k++) {
      const dx = x0 + k + 0.5 - px, dy = y0 + k + 0.5 - py;
      GX1[k] = exp(-dx * dx * inv); GY1[k] = exp(-dy * dy * inv);
    }
    const xa = max(x0, 0), xb = min(x0 + n - 1, W - 1), ya = max(y0, 0), yb = min(y0 + n - 1, H - 1);
    for (let y = ya; y <= yb; y++) {
      const wy = GY1[y - y0];
      let o = (y * W + xa) * 3;
      for (let x = xa; x <= xb; x++) {
        const wgt = wy * GX1[x - x0];
        E[o] += cr * wgt; E[o + 1] += cg * wgt; E[o + 2] += cb * wgt;
        o += 3;
      }
    }
  }

  // tone and out: a log curve whose white point follows the brightest 0.6 % of the LEDs
  const W0 = st.W, il = 1 / log(1 + W0 / LA);
  HIST.fill(0);
  for (let p = 0; p < NPX; p++) {
    const o = p * 3;
    const er = E[o], eg = E[o + 1], eb = E[o + 2];
    const ey2 = er > eg ? (er > eb ? er : eb) : (eg > eb ? eg : eb);
    let r = 0, g = 0, b = 0;
    if (ey2 > 0.02) {
      if ((p & 3) === 0) {
        const hb = (log(ey2) * 2.885 + 17) | 0;   // half stops, 2^-6 at bin 0
        HIST[hb < 0 ? 0 : hb > 59 ? 59 : hb]++;
      }
      let v = (log(1 + ey2 / LA) * il - V0) * (1 / (1 - V0));
      if (v < 0) v = 0; else if (v > 1) v = 1;
      const wh = v > 0.85 ? (v - 0.85) * 6.7 : 0;
      const w2 = wh * wh * 0.5;
      const ir = 1 / ey2;
      r = v * (er * ir + (1 - er * ir) * w2);
      g = v * (eg * ir + (1 - eg * ir) * w2);
      b = v * (eb * ir + (1 - eb * ir) * w2);
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      r = y + (r - y) * PRE; g = y + (g - y) * PRE; b = y + (b - y) * PRE;
    }
    // the haze goes on after the curve, as a screen blend
    { const hr = HZ[o], hg = HZ[o + 1], hb2 = HZ[o + 2]; const hy2 = 0.299 * hr + 0.587 * hg + 0.114 * hb2;
      r = (r + (hy2 + (hr - hy2) * PREH) * (1 - r)) * 255; g = (g + (hy2 + (hg - hy2) * PREH) * (1 - g)) * 255; b = (b + (hy2 + (hb2 - hy2) * PREH) * (1 - b)) * 255; }
    display.setPixel(p % W, (p / W) | 0, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
  }
  let acc = 0, hb = 59;
  while (hb > 0 && (acc += HIST[hb]) < 12) hb--;
  st.Wt = exp((hb + 1 - 17) / 2.885);
}
const HIST = new Int32Array(60);
const LA = 0.12, V0 = 0.12;
const SMAX = 1.45, PDF = 1.2, ZB = 0.65;
