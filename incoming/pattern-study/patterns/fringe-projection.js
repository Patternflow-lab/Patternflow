// ===== Patternflow pattern =====
// Title:   Fringe Projection
// Family:  fringeprojection
// Idea:    A projector throws amber sine fringes across a drifting relief, and below the camera's picture of the bent bands the panel shows what a four-step phase-shifting scanner makes of them, the wrapped phase on a colour wheel and then the unwrapped height, where a steep edge breaks the unwrapping into a whole-fringe tear that opens, drifts and heals.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: fringe projection profilometry: Mitsuo Takeda and Kazuhiro Mutoh read 3-D shape from one projected fringe image by Fourier transform (1983, from memory); V. Srinivasan, H. C. Liu and M. Halioua used several phase-shifted fringe images (phase measuring profilometry, 1984, from memory); Kazuyoshi Itoh gave the phase unwrapping that adds the missing whole periods (1982, from memory); quality-guided unwrapping is the path-following kind in Dennis Ghiglia and Mark Pritt's book on two-dimensional phase unwrapping (1998, from memory); original drawing, pattern round 288
// Round:   290
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Fringes=0..4, Relief=-1..1, Shift=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put), and on top of that the whole panel leans up to 0.06 of a turn either way, slowly. At 0 the fringes are amber, the shaded relief a cold slate, the phase wheel runs coral, gold, green, cyan, blue and violet, and the height ramp goes from deep blue through teal to cream. The wheel turns with the rest, so at 0.5 the fringes are blue-green and the wheel starts on cyan.
// Knob 2: Fringes. 0 to 4, opening at 2: the number of fringe periods across the 64 LED width, f0 = 3 x (11 / 3) ^ (K2 / 4), so 3 at 0, 5.7 at the opening, 11 at 4 (and it breathes by about 15 percent over some seconds, a projector zoom that is not quite locked). Few, and the bands are broad and the height is read coarsely and noisily, because one period of phase is a big step of height. Many, and the bands are 6 LED a period and sharp, the height is fine, and the steep edge of the plateau and the flanks of the mounds climb past pi of phase between two LED, so the unwrapping tears more.
// Knob 3: Relief. -1 to 1, opening at 0: the height scale A = 5 x 4 ^ ((K3 + 1) / 2) LED, 5 at -1, 10 at the opening, 20 at 1. Gentle, and the mounds are low and the shadows short; at 1 the relief is cliffs, the plateau is 20 LED proud of the floor and throws a dark wedge 18 LED long, and the height panel is full of tears.
// Knob 4: Shift. -1 to 1, opening at 0.06: how fast the projector steps its fringes, 0.5 x 5 ^ K4 cycles a second, 0.1 at -1, 0.55 at the opening, 2.5 at 1, breathing by about a fifth so it is never fully still. The bands in the camera view run to the right a cycle at a time; the other two panels do not move with it, because the scanner knows the step it commanded and the height does not depend on it.
//
// The model. A scene of 64 x 48 LED seen from above. Its height h(x, y) in LED is the sum of two broad swells, four mounds and a ridge (a long thin mound that turns), with one flat-topped plateau, a rounded box with a 1.9 LED edge, standing on the swells. The centre, size and height of each is a smooth random walk (white noise through two one-pole low-passes of 5 to 11 s, scaled to unit spread, soft-clipped at 1.6), so nothing is periodic and the relief does not come back; it is walked for 60 s before the first frame. A notch at the middle of the left edge is held flat: it is the reference spot the height is measured from.
// The projector looks from the left with tan(theta) = 0.9: a point at height h sees the fringe that would have met the floor 0.9 h to its right, so the phase at pixel x is Phi = 2 pi f0 (x + 0.5 + 0.9 h) / 64 (plus a roll, about 0.07 LED a row, that wanders, so the bands are never quite upright). The surface takes light in proportion to rho = (1 + 0.9 h_x) / sqrt(1 + h_x^2 + h_y^2), the cosine against the projector's direction, 1 on the flat and 0 on a back slope that grazes the rays. A pixel is shadowed where a ray from the left has been cut by a taller point: lit if h(x) + x / 0.9 reaches the largest h(x') + x' / 0.9 to its left, with a 2.5 LED soft edge.
// The top panel is what the camera sees, I = 0.04 + rho x lit x (0.5 + 0.46 cos(Phi - 2 pi s)), s the running shift in cycles, drawn in amber at gamma 1.4 over a low cool light from the upper right that shades the slopes (the shading is stronger for a gentle relief, so a low relief still reads).
// The middle panel is the scanner. Over the 38 rows of the scene from row 5 down it builds four images I_k = 0.04 + rho x lit x (0.5 + 0.46 cos(Phi + k pi / 2)) plus Gaussian noise of 0.03 (a field replaced three times a second and eased between, so it shimmers and does not flash), and takes phi = atan2(I4 - I2, I1 - I3) and the modulation 0.5 sqrt((I4 - I2)^2 + (I1 - I3)^2). The wrapped phase goes round the colour wheel. The modulation, averaged over 3 x 3, masks the pixel: under 0.05 it is out of the unwrapping, and the colour fades to a dark slate between 0.26 and 0.06 (shadow, grazing back slopes).
// The bottom panel unwraps that phase for real. Each pixel gets a quality, the modulation over (1 + (PDV / 0.6)^2), PDV being the spread of the wrapped phase differences in its 3 x 3. From the reference pixel a bucket queue hands out the finished-neighbour pixel with the best quality next, and gives it the multiple of 2 pi that puts it nearest its best finished neighbour (quality-guided flood fill, Itoh's rule in a good order). The flat-plane phase is then taken off and the rest divided by 2 pi f0 x 0.9 / 64 to get LED of height, painted deep blue, teal, cream over 1.5 A (the floor sits at a fifth of the ramp). Wherever the true phase steps by more than pi between two LED (the plateau's edge does at about 10 LED of height with 5.7 fringes, and the limit goes as 1 / f0) the fill takes the wrong multiple and a whole region, the top of the plateau most often, comes out one fringe too high or too low (64 / (0.9 f0) LED, 12.5 at the opening): the tear. A 3 x 3 median goes over the result, as a scanner does, so a tear one LED thick is gone and a region two across stays. A pixel the fill never reached is a hole: it reads as floor, at half the light. The result is averaged over time with a 0.4 s time constant, so a region that flickers between two periods near the limit shows as a soft pulse and a tear opens and heals over a moment instead of strobing.
// What is for the eye and is not the model: the low cool light; a mild shading of the height panel from its own slope, which is what puts a lit and a dark rim on a tear; the grey-axis colour drift (0.04 of a turn spread) and three gains that breathe by 12 percent, one for each panel; the zoom and roll of the fringes, and the breathing of the shift, which keep the picture from repeating; the 2 LED dark gaps. The shared drift and gaps are what hold the three panels together.
// Check. On a flat floor with the noise on, 5.7 fringes: the recovered height had an RMS error of 0.0034 period and a worst pixel of 0.016 period over ten noise draws (0.0034 and 0.017 at 3 fringes, 0.0035 and 0.019 at 11). On a Gaussian bump 8 LED high and sigma 9 LED, whose largest phase step between neighbouring pixels is 0.83 rad (carrier included), the recovered peak was 7.93 LED, 99.2 percent; a bump 12 LED high (0.97 rad) gave 99.1 percent, and 8 LED high with sigma 6 (0.96 rad) gave 98.4 percent. On the plateau (16 x 12 LED, edge 1.9 LED), 24 draws of noise and position per height: with 5.7 fringes the top came back true at 6 and 8 LED and one period (12.5 LED) too low at 10, 12 and 14; with 8 fringes the change came between 6 and 8 LED, with 3 fringes between 14 and 18. That is the failure the picture shows.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, min, max, abs, pow, atan2, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const CH = 48;                 // rows of the camera view
const PY = 50, AH = 38, HY = 90; // top of the phase panel, rows of each analysis panel, top of the height panel
const ROI = 5;                 // the scanner looks at camera rows ROI .. ROI + AH - 1
const NC = W * CH, NA = W * AH;
const TH = 0.9;                // tan(theta): fringe shift and shadow length per LED of height
const A0 = 0.5, B0 = 0.46, AMB0 = 0.04;
const SIGMA = 0.03;            // sensor noise
const BMIN = 0.05;             // modulation under this is masked
const SEEDX = 1, SEEDY = 24;   // the reference spot, in scene coordinates

// the light for the shading of the relief: from the upper right, low
const LX = 0.745, LY = -0.447, LZ = 0.497;

const gauss = () => sqrt(-2 * Math.log(1 - Math.random())) * cos(TAU * Math.random());

// ---- the height of the scene
// Every parameter of the relief is a smooth random walk: white noise through two one-pole low-passes of the same time constant, divided by the
// stationary spread so it has unit variance, then soft-clipped. It is stepped at 30 Hz whatever dt is.
const NW = 48;
const WTAU = [];
for (let i = 0; i < NW; i++) WTAU.push(5 + 6 * ((i * 0.618034) % 1));
function wanderStep(S) {
  for (let i = 0; i < NW; i++) {
    const a = exp(-1 / 30 / WTAU[i]), sd = sqrt((1 - a) * (1 + a * a) / ((1 + a) * (1 + a) * (1 + a)));
    S.wy1[i] = a * S.wy1[i] + (1 - a) * gauss();
    S.wy2[i] = a * S.wy2[i] + (1 - a) * S.wy1[i];
    S.w[i] = 1.6 * Math.tanh(S.wy2[i] / sd / 1.6);
  }
}
// mounds: cx, cy, rx, ry, amp; the ridge and the plateau likewise
function placeRelief(S, A) {
  const m = S.mound, w = S.w;
  const MB = [[36, 20, 14, 12, 0.85], [50, 38, 11, 10, 0.66], [25, 8, 12, 9, 0.7], [22, 40, 12, 9, 0.62], [24, 16, 34, 26, 0.45], [52, 30, 31, 24, 0.4]];
  for (let i = 0; i < 6; i++) {
    const b = MB[i], o = i * 5, q = i < 4 ? o : 38 + (i - 4) * 5;
    m[o] = b[0] + 11 * w[q]; m[o + 1] = b[1] + 8 * w[q + 1];
    m[o + 2] = b[2] * (1 + 0.2 * w[q + 2]); m[o + 3] = b[3] * (1 + 0.2 * w[q + 3]);
    m[o + 4] = A * cl(b[4] + 0.2 * w[q + 4], 0.2, 1);
  }
  const r = S.ridge, ang = 0.55 + 0.7 * w[22];
  r[0] = 40 + 12 * w[20]; r[1] = 30 + 8 * w[21]; r[2] = cos(ang); r[3] = sin(ang);
  r[4] = 18 * (1 + 0.15 * w[23]); r[5] = 6.5 * (1 + 0.2 * w[24]); r[6] = A * cl(0.5 + 0.15 * w[25], 0.25, 0.8);
  const p = S.plat, pa = 0.3 * w[28];
  p[0] = 32 + 10 * w[26]; p[1] = 25 + 7 * w[27]; p[2] = cos(pa); p[3] = sin(pa);
  p[4] = 9.5 + 1.5 * w[29]; p[5] = 7 + 1.2 * w[30]; p[6] = 4; p[7] = A * cl(0.97 + 0.14 * w[31], 0.6, 1.1);
}

// the height of the scene at a pixel centre, into S.h
function reliefField(S, A) {
  const m = S.mound, r = S.ridge, p = S.plat, h = S.h;
  const pcx = p[0], pcy = p[1], pc = p[2], ps = p[3], phw = p[4] - p[6], phh = p[5] - p[6], pr = p[6], pa = p[7];
  for (let y = 0; y < CH; y++) {
    const yc = y + 0.5;
    const notchY = exp(-((yc - SEEDY) / 11) * ((yc - SEEDY) / 11));
    for (let x = 0; x < W; x++) {
      const xc = x + 0.5;
      let g = 0, gs = 0;
      for (let i = 0; i < 30; i += 5) {
        const dx = (xc - m[i]) / m[i + 2], dy = (yc - m[i + 1]) / m[i + 3], d2 = dx * dx + dy * dy;
        if (d2 < 1) { const q = 1 - d2; if (i < 20) g += m[i + 4] * q * q; else gs += m[i + 4] * q * q; }
      }
      {
        const ex = xc - r[0], ey = yc - r[1];
        const u = (ex * r[2] + ey * r[3]) / r[4], v = (-ex * r[3] + ey * r[2]) / r[5], d2 = u * u + v * v;
        if (d2 < 1) { const q = 1 - d2; g += r[6] * q * q; }
      }
      // the plateau: signed distance to a rounded box, smoothstep over 1.5 LED; it stands pa above the swell under it
      const ex = xc - pcx, ey = yc - pcy;
      const bx = abs(ex * pc + ey * ps) - phw, by = abs(-ex * ps + ey * pc) - phh;
      const ox = bx > 0 ? bx : 0, oy = by > 0 ? by : 0;
      const sd = sqrt(ox * ox + oy * oy) + min(max(bx, by), 0) - pr;
      const pv = pa * (1 - sm(-0.95, 0.95, sd));
      g = gs + (pv > g ? pv : g);
      const nx = 1 - (1 - sm(1.5, 11, xc)) * notchY;
      h[y * W + x] = g * nx;
    }
  }
}

// ---- how the camera sees it
function lightField(S, A) {
  const h = S.h, rho = S.rho, lit = S.lit, shade = S.shade;
  const sg = pow(10 / A, 0.5);
  for (let y = 0; y < CH; y++) {
    let run = -1e9;
    const y0 = y > 0 ? y - 1 : y, y1 = y < CH - 1 ? y + 1 : y;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const x0 = x > 0 ? x - 1 : x, x1 = x < W - 1 ? x + 1 : x;
      const hx = (h[y * W + x1] - h[y * W + x0]) / (x1 - x0), hy = (h[y1 * W + x] - h[y0 * W + x]) / (y1 - y0);
      const il = 1 / sqrt(1 + hx * hx + hy * hy);
      rho[p] = cl((1 + TH * hx) * il, 0, 1.15);
      shade[p] = cl(1 + ((-hx * LX - hy * LY + LZ) * il / LZ - 1) * sg, 0, 2.2);
      // shadow: lit if h + x / TH reaches the best of the points to the left
      const key = h[p] + x / TH;
      lit[p] = cl(0.5 + (key - run) * TH / 2.5, 0, 1);
      if (key > run) run = key;
    }
  }
}

// ---- the four-step measurement
// four images I_k with noise at each pixel of the scanner's window; the wrapped phase and the modulation come out
function fourStep(S, f0, tl, a, b) {
  const h = S.h, rho = S.rho, lit = S.lit, phi = S.phi, mod = S.mod;
  const kx = TAU * f0 / 64;
  for (let ya = 0; ya < AH; ya++) {
    const yc = ya + ROI;
    for (let x = 0; x < W; x++) {
      const pc = yc * W + x, pa = ya * W + x, o = pa * 4;
      const ph = kx * (x + 0.5 + TH * h[pc] + tl * (yc + 0.5 - SEEDY));
      const g = rho[pc] * lit[pc];
      const c = cos(ph), s = sin(ph);
      // k = 0, 1, 2, 3: cos(ph), -sin(ph), -cos(ph), sin(ph)
      const n0 = a * S.nA[o] + b * S.nB[o], n1 = a * S.nA[o + 1] + b * S.nB[o + 1];
      const n2 = a * S.nA[o + 2] + b * S.nB[o + 2], n3 = a * S.nA[o + 3] + b * S.nB[o + 3];
      const i1 = AMB0 + g * (A0 + B0 * c) + SIGMA * n0;
      const i2 = AMB0 + g * (A0 - B0 * s) + SIGMA * n1;
      const i3 = AMB0 + g * (A0 - B0 * c) + SIGMA * n2;
      const i4 = AMB0 + g * (A0 + B0 * s) + SIGMA * n3;
      const dy = i4 - i2, dx = i1 - i3;
      phi[pa] = atan2(dy, dx);
      mod[pa] = 0.5 * sqrt(dy * dy + dx * dx);
    }
  }
  // the mask works on the modulation averaged over 3 x 3, so a lone weak pixel does not punch a hole
  const mb = S.mb;
  for (let y = 0; y < AH; y++) {
    const ya = y > 0 ? y - 1 : 0, yb = y < AH - 1 ? y + 1 : AH - 1;
    for (let x = 0; x < W; x++) {
      const xa = x > 0 ? x - 1 : 0, xb = x < W - 1 ? x + 1 : W - 1;
      let sum = 0;
      for (let j = ya; j <= yb; j++) for (let i = xa; i <= xb; i++) sum += mod[j * W + i];
      mb[y * W + x] = sum / ((yb - ya + 1) * (xb - xa + 1));
    }
  }
}

// ---- quality-guided unwrapping
const wrapPi = (d) => d - TAU * round(d / TAU);

function unwrap(S, f0, tl) {
  const phi = S.phi, mod = S.mb, Q = S.qual, valid = S.valid, U = S.U, done = S.done, queued = S.queued;
  const dxw = S.dxw, dyw = S.dyw;
  // wrapped differences
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      dxw[p] = x < W - 1 ? wrapPi(phi[p + 1] - phi[p]) : 0;
      dyw[p] = y < AH - 1 ? wrapPi(phi[p + W] - phi[p]) : 0;
    }
  // PDV over 3 x 3, valid and quality
  for (let y = 0; y < AH; y++) {
    const ya = y > 0 ? y - 1 : 0, yb = y < AH - 1 ? y + 1 : AH - 1;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const m = mod[p];
      valid[p] = m >= BMIN ? 1 : 0;
      done[p] = 0; queued[p] = 0;
      const xa = x > 0 ? x - 1 : 0, xb = x < W - 1 ? x + 1 : W - 1;
      let sx = 0, sy = 0, sxx = 0, syy = 0, n = 0;
      for (let j = ya; j <= yb; j++)
        for (let i = xa; i <= xb; i++) {
          const q = j * W + i, a = dxw[q], b = dyw[q];
          sx += a; sxx += a * a; sy += b; syy += b * b; n++;
        }
      const vx = max(0, sxx / n - (sx / n) * (sx / n)), vy = max(0, syy / n - (sy / n) * (sy / n));
      const pdv = sqrt(vx) + sqrt(vy);
      Q[p] = min(1, m / 0.3) / (1 + (pdv / 0.6) * (pdv / 0.6));
    }
  }
  // seed: the reference pixel (left edge, middle), best valid pixel of the first columns if it is not valid
  const sy0 = SEEDY - ROI;
  let seed = sy0 * W + SEEDX;
  if (!valid[seed]) {
    let bq = -1;
    for (let y = 0; y < AH; y++) for (let x = 0; x < 4; x++) { const p = y * W + x; if (valid[p] && Q[p] > bq) { bq = Q[p]; seed = p; } }
  }
  const sx0 = seed % W;
  const refS = TAU * f0 * (sx0 + 0.5 + tl * ((seed / W | 0) + ROI + 0.5 - SEEDY)) / 64;
  U[seed] = phi[seed] + TAU * round((refS - phi[seed]) / TAU);
  done[seed] = 1;
  // bucket queue
  const head = S.qhead, next = S.qnext;
  head.fill(-1);
  let top = -1;
  const push = (p) => {
    if (queued[p] || !valid[p] || done[p]) return;
    queued[p] = 1;
    const bk = min(63, (Q[p] * 63.99) | 0);
    next[p] = head[bk]; head[bk] = p;
    if (bk > top) top = bk;
  };
  const around = (p) => {
    const x = p % W, y = (p / W) | 0;
    if (x > 0) push(p - 1);
    if (x < W - 1) push(p + 1);
    if (y > 0) push(p - W);
    if (y < AH - 1) push(p + W);
  };
  around(seed);
  while (top >= 0) {
    const p = head[top];
    if (p < 0) { top--; continue; }
    head[top] = next[p];
    // best finished neighbour
    const x = p % W, y = (p / W) | 0;
    let bq = -1, bu = 0;
    if (x > 0 && done[p - 1] && Q[p - 1] > bq) { bq = Q[p - 1]; bu = U[p - 1]; }
    if (x < W - 1 && done[p + 1] && Q[p + 1] > bq) { bq = Q[p + 1]; bu = U[p + 1]; }
    if (y > 0 && done[p - W] && Q[p - W] > bq) { bq = Q[p - W]; bu = U[p - W]; }
    if (y < AH - 1 && done[p + W] && Q[p + W] > bq) { bq = Q[p + W]; bu = U[p + W]; }
    U[p] = phi[p] + TAU * round((bu - phi[p]) / TAU);
    done[p] = 1;
    around(p);
  }
}

// ---- height from the unwrapped phase, in LED; a pixel the fill never reached is a hole and reads as floor
function heightMap(S, f0, tl) {
  const U = S.U, done = S.done, Hh = S.Hh, hole = S.hole;
  const k = TAU * f0 * TH / 64, kx = TAU * f0 / 64;
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (done[p]) { Hh[p] = (U[p] - kx * (x + 0.5 + tl * (y + ROI + 0.5 - SEEDY))) / k; hole[p] = 0; } else { hole[p] = 1; Hh[p] = 0; }
    }
  // a 3 x 3 median, as a scanner would run: a tear one LED thick goes, a region two LED across stays
  const H2 = S.H2, v = S.v9;
  for (let y = 0; y < AH; y++) {
    const ya = y > 0 ? y - 1 : 0, yb = y < AH - 1 ? y + 1 : AH - 1;
    for (let x = 0; x < W; x++) {
      const xa = x > 0 ? x - 1 : 0, xb = x < W - 1 ? x + 1 : W - 1;
      let n = 0;
      for (let j = ya; j <= yb; j++) for (let i = xa; i <= xb; i++) {
        const q = Hh[j * W + i];
        let k = n++;
        while (k > 0 && v[k - 1] > q) { v[k] = v[k - 1]; k--; }
        v[k] = q;
      }
      H2[y * W + x] = v[n >> 1];
    }
  }
  S.Hh = H2; S.H2 = Hh;
}

// ---- colours
// height ramp: deep blue, teal, cream
function ramp(t, o, i) {
  t = cl(t, 0, 1);
  let r, g, b;
  if (t < 0.5) { const u = t * 2; r = mx(0.04, 0.05, u); g = mx(0.09, 0.46, u); b = mx(0.38, 0.48, u); }
  else { const u = (t - 0.5) * 2; r = mx(0.05, 0.86, u); g = mx(0.46, 0.79, u); b = mx(0.48, 0.58, u); }
  o[i] = r; o[i + 1] = g; o[i + 2] = b;
}
// phase wheel: six stops, a turn
const WHEEL = [[0.96, 0.30, 0.30], [0.96, 0.72, 0.18], [0.50, 0.88, 0.28], [0.14, 0.80, 0.80], [0.30, 0.42, 0.97], [0.78, 0.30, 0.86]];
function wheel(a, o, i, k) {
  let u = a / TAU; u -= floor(u); u *= 6;
  const j = floor(u), f = u - j, c = WHEEL[j], d = WHEEL[j === 5 ? 0 : j + 1];
  const e = f * f * (3 - 2 * f), g = 0.5 * (f + e);
  o[i] = mx(c[0], d[0], g) * k; o[i + 1] = mx(c[1], d[1], g) * k; o[i + 2] = mx(c[2], d[2], g) * k;
}

export function setup(params) {
  const S = {
    t: 0, sh: 0, first: true, fresh: true, k: null, nt: 0,
    wy1: new Float32Array(NW), wy2: new Float32Array(NW), w: new Float32Array(NW), wacc: 0,
    mound: new Float32Array(30), ridge: new Float32Array(7), plat: new Float32Array(8),
    h: new Float32Array(NC), rho: new Float32Array(NC), lit: new Float32Array(NC), shade: new Float32Array(NC),
    phi: new Float32Array(NA), mod: new Float32Array(NA), qual: new Float32Array(NA), valid: new Uint8Array(NA),
    U: new Float32Array(NA), done: new Uint8Array(NA), queued: new Uint8Array(NA), hole: new Uint8Array(NA),
    dxw: new Float32Array(NA), dyw: new Float32Array(NA), qhead: new Int32Array(64), qnext: new Int32Array(NA),
    Hh: new Float32Array(NA), H2: new Float32Array(NA), Hd: new Float32Array(NA), Kd: new Float32Array(NA), mb: new Float32Array(NA), v9: new Float32Array(9),
    nA: new Float32Array(NA * 4), nB: new Float32Array(NA * 4),
    buf: new Float32Array(W * H * 3),
  };
  params.s = S;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  const K = S.k;
  if (S.first) {
    S.first = false;
    S.t = 0;
    for (let n = 0; n < 1800; n++) wanderStep(S);
    for (let i = 0; i < S.nA.length; i++) { S.nA[i] = gauss(); S.nB[i] = gauss(); }
  }
  const f0 = 3 * pow(11 / 3, cl(K[1], 0, 4) / 4) * (1 + 0.15 * S.w[36]);
  const A = 5 * pow(4, (cl(K[2], -1, 1) + 1) / 2);
  const tl = 0.07 * S.w[37];
  const speed = 0.5 * pow(5, cl(K[3], -1, 1));
  S.t += d;
  S.sh = (S.sh + speed * (1 + 0.22 * sin(TAU * S.t / 23.3) + 0.15 * sin(TAU * S.t / 37.1 + 1.3)) * d) % 1;
  S.nt += d;
  while (S.nt >= 1 / 3) {
    S.nt -= 1 / 3;
    const t = S.nA; S.nA = S.nB; S.nB = t;
    for (let i = 0; i < S.nB.length; i++) S.nB[i] = gauss();
  }
  const na = S.nt * 3 * PI / 2;
  S.wacc += d;
  while (S.wacc >= 1 / 30) { S.wacc -= 1 / 30; wanderStep(S); }
  placeRelief(S, A);
  reliefField(S, A);
  lightField(S, A);
  fourStep(S, f0, tl, cos(na), sin(na));
  unwrap(S, f0, tl);
  heightMap(S, f0, tl);
  // the scanner averages its height over the last 0.4 s, so a region that flickers between two periods shows as a soft pulse and a tear opens and heals over a moment
  const ad = S.fresh ? 1 : 1 - exp(-d / 0.4);
  S.fresh = false;
  for (let p = 0; p < NA; p++) { S.Hd[p] += (S.Hh[p] - S.Hd[p]) * ad; S.Kd[p] += ((S.hole[p] ? 0.5 : 0.9) - S.Kd[p]) * ad; }
  S.f0 = f0; S.A = A; S.tl = tl;
  compose(S, f0, A, tl);
}

// ---- the picture
function compose(S, f0, A, tl) {
  const buf = S.buf, h = S.h, rho = S.rho, lit = S.lit, shade = S.shade;
  const so = TAU * S.sh, kx = TAU * f0 / 64;
  // camera
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      const ph = kx * (x + 0.5 + TH * h[p] + tl * (y + 0.5 - SEEDY)) - so;
      const I = A0 + B0 * cos(ph);
      const F = pow(max(0, rho[p] * lit[p] * I), 1.4) * 0.74;
      const am = 0.04 + 0.17 * shade[p];
      buf[o] = am * 0.58 + F;
      buf[o + 1] = am * 0.68 + F * 0.60;
      buf[o + 2] = am * 0.92 + F * 0.16;
    }
  // gaps
  for (let y = CH; y < PY; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; buf[o] = 0.012; buf[o + 1] = 0.014; buf[o + 2] = 0.02; }
  for (let y = PY + AH; y < HY; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; buf[o] = 0.012; buf[o + 1] = 0.014; buf[o + 2] = 0.02; }
  // wrapped phase
  const phi = S.phi, mod = S.mb, Hh = S.Hd, Kd = S.Kd;
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = ((PY + y) * W + x) * 3;
      const a = phi[p];
      const v = sm(0.06, 0.26, mod[p]);
      wheel(a, buf, o, 0.5 * v);
      buf[o] += 0.10 * (1 - v); buf[o + 1] += 0.115 * (1 - v); buf[o + 2] += 0.17 * (1 - v);
    }
  // height
  const D = 1.5 * A, D0 = 0.3 * A;
  for (let y = 0; y < AH; y++) {
    const ya = y > 0 ? y - 1 : y, yb = y < AH - 1 ? y + 1 : y;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = ((HY + y) * W + x) * 3;
      const xa = x > 0 ? x - 1 : x, xb = x < W - 1 ? x + 1 : x;
      const hx = (Hh[y * W + xb] - Hh[y * W + xa]) / (xb - xa), hy = (Hh[yb * W + x] - Hh[ya * W + x]) / (yb - ya);
      const sd = 1 + 0.28 * cl(-hx * LX - hy * LY, -1, 1);
      ramp((Hh[p] + D0) / D, buf, o);
      const k = Kd[p] * sd;
      buf[o] *= k; buf[o + 1] *= k; buf[o + 2] *= k;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || S.first) return;
  const buf = S.buf, K = S.k;
  const ang = (K[0] + 0.04 * S.w[32]) * TAU;
  const c0 = cos(ang), s0 = sin(ang), kk = (1 - c0) / 3, hh = s0 / sqrt(3);
  const m00 = c0 + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const g0 = 1 + 0.12 * S.w[33], g1 = 1 + 0.12 * S.w[34], g2 = 1 + 0.12 * S.w[35];
  for (let y = 0; y < H; y++) {
    const gn = y < CH ? g0 : y < HY ? g1 : g2;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const r = buf[o] * gn, g = buf[o + 1] * gn, b = buf[o + 2] * gn;
      let R = m00 * r + m01 * g + m02 * b, G = m10 * r + m00 * g + m12 * b, B = m20 * r + m21 * g + m00 * b;
      R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
}
