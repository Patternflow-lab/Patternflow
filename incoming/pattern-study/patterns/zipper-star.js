// ===== Patternflow pattern =====
// Title:   Zipper Star
// Family:  demosaic
// Idea:    A Siemens star of ivory wedges on deep ink-blue is photographed through a Bayer colour filter and demosaiced the plain way, so wherever the spokes grow finer than the pixels the camera paints false colour: moire rings and zipper fringes that crawl as the star turns and drifts.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Bayer colour filter array, one colour per sensor pixel in a red, green, green, blue square (Bryce Bayer, Kodak, patent 1976, year from memory), filled in again by bilinear demosaicing, the plainest interpolation and the one that leaves zipper edges and false colour wherever detail is finer than the sampling; the Siemens star, the test chart that photographers shoot to see exactly that (the name is Siemens and Halske's, its age I do not know); the optical low-pass filter that sits in front of a sensor to blur away the detail the sampling cannot hold; and the chroma smoothing a camera runs after demosaicing to clear single-pixel colour. Simplified: the star is computed on a 4 x 4 sub-grid per pixel and not photographed, there is no gamma, noise or white balance, the demosaic runs on display values, the chroma smoothing is a 1 2 1 blur, and the lens squeeze, the angular warp, the swirl and the light pools are mine, added so that the picture does not come back.
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Spokes=1.4..4, Blur=0..1, Spin=0..0.3
//
// Knob 1: Hue. An offset: one turn over the knob turns the chroma of the picture round the grey axis (luma stays, B-Y and R-Y rotate by 360 x K1 degrees), the light's tint and the ink with it, so greys stay grey. At 12 s: at 0 the spokes are peach, pink, lilac and mint on navy, at 0.25 teal, mint and pink on a wine-dark ground, at 0.5 lilac, peach and mint on near-black green, at 0.75 pink, lilac and green on dark green. The light's own tint also drifts round the wheel on its own, a turn in about 4 minutes.
// Knob 2: Spokes. The number of ivory wedges, N = 12 x K2: 16.8 at 1.4, 24 at the opening 2 and 48 at 4. Spokes finer than 2 sensor pixels start at N / pi pixels from the centre (5.3, 7.6 and 15.3 pixels, which is 11, 15 and 31 LEDs) and the red and blue planes alias at twice that radius. The colour error the demosaic makes, before the gain, averages 18.7, 22.9 and 31.1 of 255 over the pixels. The flat hub grows with N: the largest flat blob (5 x 5 LED neighbourhood with a luma spread under 10), measured at stills of 5, 20, 60, 90 and 150 s, is 1.1 to 4.2 percent of the panel at the opening, 1.7 to 7.1 at 1.4 and 8.5 to 14.8 at 4. Between two whole numbers the two stars are blended by a smoothstep of the fraction from 0.3 to 0.7, so a knob left near a whole number shows one clean star, and half way the spokes fade out on one side where the two cancel and come back on the other.
// Knob 3: Blur. The optical low-pass filter in front of the sensor, a Gaussian of 0.1 + 0.8 x K3^1.6 sensor pixels: 0.1 at 0 (the lens's own softness and nothing more), 0.25 at 0.35, 0.55 at 0.7 and 0.9 at 1, that is 0.2 to 1.8 LEDs. The mean colour error falls from 22.9 of 255 at 0 to 17.5 at 0.35, 9.0 at 0.7 and 4.0 at 1, where the star is a soft fan with the light's tint left in it and the fringes are gone. Mean brightness does not move (99 of 255 at every stop).
// Knob 4: Spin. The pace of the turning and of the drift. The star turns by 0.012 + 0.28 x K4 rad/s, wavering by 35 percent: 0.012 at 0, 0.029 at the opening 0.06 and 0.097 at 0.3, so one spoke of the 24 passes a point every 22 s, 9 s and 2.7 s. The clock of the centre path, the squeezes, the swirl and the warp runs at 0.55 + 2 x K4, and the centre moves 1.10 px/s at 0, 1.30 at the opening and 2.22 at 0.3 (measured). Zero is not a stop: the centre still wanders at 1.1 px/s and the star still turns by one spoke in 22 s.
//
// What is drawn. The panel is the sensor: 32 x 64 sensor pixels, each a block of 2 x 2 LEDs, so every false-colour pixel is a clear block of four LEDs. The scene is a star of N ivory wedges (level 0.86, saturation 0.18, hue from the pools) on an ink-blue ground (4, 8, 28), worked out exactly: for each of the 4 x 4 sub-samples of a pixel the angle to the star's centre decides the wedge, with an edge 0.1 pixel wide. The sub-grid is blurred by three box passes (K3 and the lens's 0.1 pixel), then each pixel averages the middle 2 x 2 of its 16 sub-samples, an aperture 0.5 pixel wide. A pixel that small is on purpose: an aperture of 0.75 pixel left a flat grey hub about 40 LEDs across at the opening, and this one leaves a hub of a few percent with a fine texture in it. Each pixel then keeps one colour of the scene (red at an even column and row, blue at an odd column and row, green on the other two) and the other two come from the bilinear rule: green at a red or blue site from its four neighbours, red or blue at a green site from its two, red at a blue site from the four diagonals, with mirrored neighbours at the edge so the filter colours keep their parity. The luma is the camera's own, aliasing included. The chroma is the true scene chroma plus the camera's error, which is the demosaiced B-Y and R-Y minus the true ones, smoothed 1 2 1 both ways, given a gain of 0.6 and bent over so that its length never passes 0.13; so the cream stays cream and the ink stays ink, and the mistakes carry the colour. Then the chroma is turned by K1. The fringes are not drawn: spokes finer than 2 pixels (r under N / pi) alias in luma and spokes finer than 4 pixels (r under 2 N / pi) alias in the red and blue planes, which at the opening fills the panel with coloured rings and stripes around a small textured hub, and leaves crisp ivory and ink spokes only where the star is resolved.
//
// How it moves. The centre of the star follows three sines on each axis, 10, 6 and 4 pixels across and 16, 10 and 6 pixels down, with periods of 36, 59 and 104 s across and 46, 76 and 126 s down at clock 1, so the hub travels over the whole panel and out past its edges on every side. A lens squeeze scales the star by 1 + a along an axis and 1 / (1 + a) across it, a swinging between -0.17 and 0.17 on two sines and the axis by 1.5 rad, and a second squeeze of up to 0.09 on its own axis and rates is multiplied in: this is the scale breathing, since a plain zoom of a star about its centre changes nothing. The angle is warped by three harmonics of 0.08, 0.05 and 0.03 rad, which crowd the spokes up on one side by 8, 10 and 9 percent, a swirl moves the spokes sideways as a function of radius (three sines 15 to 39 pixels long), by up to 0.16 of a spoke period at the opening, and the wedges' share of the circle breathes between 39 and 69 percent. None of these bends the spokes into anything but a star. The light is sixteen soft pools, 8 to 12 pixels across, that drift in straight lines at 0.8 to 1.6 px/s over a torus of 56 x 88 pixels: ten each shift its hue by up to 0.34 of a turn, and six set its level, between 0.75 and 1. Under the pools the base hue of the light runs on at 0.004 turn a second, from cream at the start.
//
// Why it does not come back. A star with N spokes looks the same after 1 / N of a turn, so the turning cannot carry the difference. The centre path, the two squeezes, the warp phases, the swirl, the wedge share and the sixteen pools all run on clocks that share no period, and the base hue only moves one way, so the same hub never meets the same light, squeeze and fringes twice. Recur over 240 s is 0.48 to 0.53 at the five knob places the measuring script uses.

const W = 64, H = 128, PW = 32, PH = 64, SS = 4, GW = PW * SS, GH = PH * SS;
const { floor, sqrt, sin, cos, atan2, min, max, PI } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

const SIG0 = 0.1;        // the lens's own softness in sensor pixels, always on
const EDGE = 0.1;        // edge width of the star in sensor pixels
const CG = 0.6, CM = 0.13;   // gain on the colour error, and the length it is bent over at
const WN = 800, WR = 0.1;   // the swirl's radius table: 80 px in steps of 0.1
const WA = [0.07, 0.05, 0.036], WK = [0.16, 0.27, 0.41], WF = [0.31, -0.23, 0.41], WP = [0.8, 2.9, 4.6];
// the light: sixteen soft pools that drift across the sensor in straight lines and come back in at the far side, each as
// [vx, vy] px/s, start [x, y], radius, weight. Ten shift the hue of the light and six change its level. The headings follow the
// golden angle, the speeds run 0.8 to 1.6 px/s, the radii 8 to 12 px.
const LX = 56, LY = 88, NP = 16, NHUE = 10;
const fr1 = (v) => v - floor(v);
const LP = [];
for (let q = 0; q < NP; q++) {
  const a = 2.399963 * q + 0.7, sp = 0.8 + 0.8 * fr1(q * 0.618034 + 0.3);
  const w = (q < NHUE ? 0.2 : 0.14) + (q < NHUE ? 0.14 : 0.1) * fr1(q * 0.414214 + 0.2);
  LP.push([sp * cos(a), sp * sin(a), LX * fr1(q * 0.754878 + 0.1), LY * fr1(q * 0.569840 + 0.4), 8 + 4 * fr1(q * 0.324718 + 0.6), (q & 1 ? -1 : 1) * w]);
}
const LV = 0.86, LVMIN = 0.75;   // level of the light, and the lowest the pools bring it
const AP = 0;            // weight of the outer sub-samples of a pixel: 0, so the aperture is the middle 2 x 2 of the 4 x 4, 0.5 px wide

export function setup(params) {
  params.s = {
    t: 0, T: 0, tp: 0, hh: 0, ang: 0, ready: false,
    g: new Float32Array(GW * GH), row: new Float32Array(GH), tmp: new Float32Array(GH + 64), cs: new Float64Array(GH + 64),
    wob: new Float32Array(WN), ex: new Float32Array(PW), ey: new Float32Array(PH), gh: new Float32Array(PW * PH), gv: new Float32Array(PW * PH),  s: new Float32Array(PW * PH), m: new Float32Array(PW * PH),
    out: new Uint8Array(PW * PH * 3), yy: new Float32Array(PW * PH), ut: new Float32Array(PW * PH), vt: new Float32Array(PW * PH), uu: new Float32Array(PW * PH), vv: new Float32Array(PW * PH), tu: new Float32Array(PW * PH), tv: new Float32Array(PW * PH),
    gr: [0, 0, 0], h0: 0, sat: 0.2, wt: [AP, 1, 1, AP],
    im: new Int16Array(PW), ip: new Int16Array(PW), jm: new Int16Array(PH), jp: new Int16Array(PH),
    ph: [0.3, 1.9, 4.1, 5.2, 2.2, 0.7, 3.3, 5.9],
  };
  const S = params.s;
  for (let i = 0; i < PW; i++) {
    S.im[i] = i > 0 ? i - 1 : 1;
    S.ip[i] = i < PW - 1 ? i + 1 : PW - 2;
  }
  for (let j = 0; j < PH; j++) {
    S.jm[j] = j > 0 ? j - 1 : 1;
    S.jp[j] = j < PH - 1 ? j + 1 : PH - 2;
  }
}

// One pass of a box filter of width L = 2R + 1 + 2f on a replicated edge, in place.
function box1d(a, n, R, f, inv, tmp, cs) {
  const P = R + 1;
  for (let i = 0; i < P; i++) tmp[i] = a[0];
  for (let i = 0; i < n; i++) tmp[P + i] = a[i];
  for (let i = 0; i < P; i++) tmp[P + n + i] = a[n - 1];
  const m = n + 2 * P;
  cs[0] = 0;
  for (let k = 0; k < m; k++) cs[k + 1] = cs[k] + tmp[k];
  for (let i = 0; i < n; i++) {
    const c = i + P;
    a[i] = (cs[c + R + 1] - cs[c - R] + f * (tmp[c + R + 1] + tmp[c - R - 1])) * inv;
  }
}

function blur(S, sig) {
  // three boxes of width L make a Gaussian of sigma: variance 3 (L^2 - 1) / 12
  const L = sqrt(4 * sig * sig + 1);
  const half = (L - 1) * 0.5, R = floor(half), f = half - R, inv = 1 / L;
  const g = S.g, tmp = S.tmp, cs = S.cs;
  const rows = S.row.subarray(0, GW), cols = S.row.subarray(0, GH);
  for (let y = 0; y < GH; y++) {
    const o = y * GW;
    for (let x = 0; x < GW; x++) rows[x] = g[o + x];
    for (let p = 0; p < 3; p++) box1d(rows, GW, R, f, inv, tmp, cs);
    for (let x = 0; x < GW; x++) g[o + x] = rows[x];
  }
  for (let x = 0; x < GW; x++) {
    for (let y = 0; y < GH; y++) cols[y] = g[y * GW + x];
    for (let p = 0; p < 3; p++) box1d(cols, GH, R, f, inv, tmp, cs);
    for (let y = 0; y < GH; y++) g[y * GW + x] = cols[y];
  }
}

function star(S, N, ang, cx, cy, m00, m01, m10, m11, T, sw, thr) {
  // the angle is warped by two harmonics whose phases turn at rates of their own: spokes crowd up on one side and thin out on the other
  const b1 = 0.08, b2 = 0.05, b3 = 0.03, ps1 = 0.061 * T + 0.4, ps2 = -0.083 * T + 2.2, ps3 = 0.049 * T + 4.1;
  const N0 = floor(N), fr = N - N0;
  const mix = sm(0.3, 0.7, fr);
  const w0 = 1 - mix, w1 = mix;
  const k0 = N0 / TP, k1 = (N0 + 1) / TP;
  const gk0 = PI / (N0 * EDGE), gk1 = PI / ((N0 + 1) * EDGE);
  const g = S.g, wob = S.wob;
  // the swirl: a phase, in spoke periods, that depends on the radius alone
  for (let i = 0; i < WN; i++) {
    const r = i * WR;
    let a = 0;
    for (let q = 0; q < 3; q++) a += sw * WA[q] * sin(WK[q] * r + WF[q] * T + WP[q]);
    wob[i] = a;
  }
  for (let gy = 0; gy < GH; gy++) {
    const dy = (gy + 0.5) / SS - cy;
    for (let gx = 0; gx < GW; gx++) {
      const dx = (gx + 0.5) / SS - cx;
      const x = m00 * dx + m01 * dy, y = m10 * dx + m11 * dy;
      const t0 = atan2(y, x), th = t0 - ang + b1 * sin(t0 + ps1) + b2 * sin(2 * t0 + ps2) + b3 * sin(3 * t0 + ps3);
      const r = sqrt(x * x + y * y) + 1e-3;
      const wb = wob[min(WN - 1, (r / WR + 0.5) | 0)];
      let v = 0;
      if (w0 > 0.002) {
        const u = k0 * th + wb, q = u - floor(u);
        let t = q * 2 - 1;
        if (t < 0) t = -t;
        let e = 0.5 + (t - thr) * min(64, r * gk0);
        e = e < 0 ? 0 : e > 1 ? 1 : e;
        v += w0 * e;
      }
      if (w1 > 0.002) {
        const u = k1 * th + wb, q = u - floor(u);
        let t = q * 2 - 1;
        if (t < 0) t = -t;
        let e = 0.5 + (t - thr) * min(64, r * gk1);
        e = e < 0 ? 0 : e > 1 ? 1 : e;
        v += w1 * e;
      }
      g[gy * GW + gx] = v / (w0 > 0.002 ? (w1 > 0.002 ? 1 : w0) : w1);
    }
  }
}

function pools(S, th) {
  // per pixel: the hue shift of the light, from the pools
  const { ex, ey, gh, gv } = S;
  gh.fill(0);
  gv.fill(0);
  for (let q = 0; q < NP; q++) {
    const L = LP[q];
    const bx = L[2] + L[0] * th, by = L[3] + L[1] * th;
    const is = -0.5 / (L[4] * L[4]);
    for (let i = 0; i < PW; i++) {
      let d = i + 0.5 - bx;
      d -= LX * Math.round(d / LX);
      ex[i] = Math.exp(d * d * is);
    }
    for (let j = 0; j < PH; j++) {
      let d = j + 0.5 - by;
      d -= LY * Math.round(d / LY);
      ey[j] = Math.exp(d * d * is);
    }
    const tgt = q < NHUE ? gh : gv, w = L[5];
    for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) tgt[j * PW + i] += w * ex[i] * ey[j];
  }
}

function sensor(S, hueK) {
  // aperture: each sensor pixel averages its sub-samples, the outer ring of them at AP weight
  const g = S.g, s = S.s, m = S.m, gr = S.gr, wt = S.wt;
  let wsum = 0;
  for (let b = 0; b < SS; b++) for (let c = 0; c < SS; c++) wsum += wt[b] * wt[c];
  const inv = 1 / wsum;
  for (let j = 0; j < PH; j++) {
    for (let i = 0; i < PW; i++) {
      let a = 0;
      for (let b = 0; b < SS; b++) {
        const o = (j * SS + b) * GW + i * SS;
        for (let c = 0; c < SS; c++) a += g[o + c] * wt[b] * wt[c];
      }
      s[j * PW + i] = a * inv;
    }
  }
  // Bayer RGGB: the pixel keeps one channel of the scene. The full scene colour is kept beside it, to show the camera's error against.
  const h0 = S.h0, sat = S.sat, gh = S.gh, gv = S.gv, ut = S.ut, vt = S.vt;
  for (let j = 0; j < PH; j++) {
    for (let i = 0; i < PW; i++) {
      const c = (j & 1) === 0 ? ((i & 1) === 0 ? 0 : 1) : ((i & 1) === 0 ? 1 : 2);
      const p = j * PW + i;
      const hh = h0 + gh[p] - floor(h0 + gh[p]);
      const sp = s[p], lv = cl(LV + gv[p], LVMIN, 1);
      let tr = 0, tg = 0, tb = 0;
      for (let ch = 0; ch < 3; ch++) {
        const kk = (5 - 2 * ch + hh * 6) % 6;
        const lc = lv - lv * sat * max(0, min(kk, 4 - kk, 1));
        const tc = gr[ch] + sp * (lc - gr[ch]);
        if (ch === 0) tr = tc;
        else if (ch === 1) tg = tc;
        else tb = tc;
        if (ch === c) m[p] = tc;
      }
      const ty = 0.299 * tr + 0.587 * tg + 0.114 * tb;
      ut[p] = tb - ty;
      vt[p] = tr - ty;
    }
  }
  // bilinear demosaic, mirrored at the edges so the filter colours keep their parity
  const out = S.out, im = S.im, ip = S.ip, jm = S.jm, jp = S.jp, yy = S.yy, uu = S.uu, vv = S.vv, tu = S.tu, tv = S.tv;
  const ca = cos(hueK * TP), sa = sin(hueK * TP);
  for (let j = 0; j < PH; j++) {
    const jn = jm[j] * PW, js = jp[j] * PW, jj = j * PW;
    for (let i = 0; i < PW; i++) {
      const iw = im[i], ie = ip[i];
      const v = m[jj + i];
      let R, G, B;
      if ((j & 1) === 0) {
        if ((i & 1) === 0) {
          R = v;
          G = (m[jn + i] + m[js + i] + m[jj + iw] + m[jj + ie]) * 0.25;
          B = (m[jn + iw] + m[jn + ie] + m[js + iw] + m[js + ie]) * 0.25;
        } else {
          G = v;
          R = (m[jj + iw] + m[jj + ie]) * 0.5;
          B = (m[jn + i] + m[js + i]) * 0.5;
        }
      } else if ((i & 1) === 0) {
        G = v;
        B = (m[jj + iw] + m[jj + ie]) * 0.5;
        R = (m[jn + i] + m[js + i]) * 0.5;
      } else {
        B = v;
        G = (m[jn + i] + m[js + i] + m[jj + iw] + m[jj + ie]) * 0.25;
        R = (m[jn + iw] + m[jn + ie] + m[js + iw] + m[js + ie]) * 0.25;
      }
      const Y = 0.299 * R + 0.587 * G + 0.114 * B;
      const q = jj + i;
      yy[q] = Y;
      uu[q] = B - Y - ut[q];
      vv[q] = R - Y - vt[q];
    }
  }
  // the colour the camera got wrong, B-Y and R-Y against the true scene, gets a 1 2 1 smoothing both ways, as a camera's chroma filter does
  for (let j = 0; j < PH; j++) {
    const jn = jm[j] * PW, js = jp[j] * PW, jj = j * PW;
    for (let i = 0; i < PW; i++) {
      const iw = im[i], ie = ip[i];
      const q = jj + i;
      tu[q] = (uu[jn + iw] + 2 * uu[jn + i] + uu[jn + ie] + 2 * uu[jj + iw] + 4 * uu[q] + 2 * uu[jj + ie] + uu[js + iw] + 2 * uu[js + i] + uu[js + ie]) * 0.0625;
      tv[q] = (vv[jn + iw] + 2 * vv[jn + i] + vv[jn + ie] + 2 * vv[jj + iw] + 4 * vv[q] + 2 * vv[jj + ie] + vv[js + iw] + 2 * vv[js + i] + vv[js + ie]) * 0.0625;
    }
  }
  for (let q = 0; q < PW * PH; q++) {
    // the error gets a gain CG, bent over so that its length never passes CM
    const eu = tu[q], ev = tv[q], gain = CG / (1 + CG * sqrt(eu * eu + ev * ev) / CM);
    const Y = yy[q], U = ut[q] + eu * gain, V = vt[q] + ev * gain;
    const U2 = U * ca - V * sa, V2 = U * sa + V * ca;
    const R2 = Y + V2, B2 = Y + U2, G2 = (Y - 0.299 * R2 - 0.114 * B2) / 0.587;
    out[q * 3] = cl(R2, 0, 1) * 255;
    out[q * 3 + 1] = cl(G2, 0, 1) * 255;
    out[q * 3 + 2] = cl(B2, 0, 1) * 255;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  dt = cl(dt || 0, 0, 0.1);
  const spin = cl(k[3], 0, 0.3);
  const clock = 0.55 + 2 * spin;
  S.t += dt;
  S.T += dt * clock;
  S.tp += dt * (0.6 + 0.4 * clock);
  const T = S.T, ph = S.ph;
  S.ang -= dt * (0.012 + 0.28 * spin * (1 + 0.35 * sin(0.21 * T + 1.3)));
  const cx = 16 + 10 * sin(0.174 * T + ph[0]) + 6 * sin(0.107 * T + ph[1]) + 4 * sin(0.0606 * T + ph[2]);
  const cy = 32 + 16 * sin(0.136 * T + ph[3]) + 10 * sin(0.0824 * T + ph[4]) + 6 * sin(0.0498 * T + ph[5]);
  S.cx = cx;
  S.cy = cy;
  // the lens squeezes the star along an axis that wanders: scale a along it and 1/a across it
  const br = 0.12 * sin(0.089 * T + ph[6]) + 0.05 * sin(0.157 * T + ph[7]);
  const aq = 1 + br, phi = 1.5 * sin(0.047 * T + 0.9), cp = cos(phi), sp = sin(phi);
  const a00 = aq * cp * cp + sp * sp / aq, a11 = aq * sp * sp + cp * cp / aq, a01 = (aq - 1 / aq) * sp * cp;
  // a second, weaker squeeze on its own axis and rates is multiplied in
  const b2q = 1 + 0.06 * sin(0.121 * T + 3.4) + 0.03 * sin(0.067 * T + 1.2), ph2 = 1.5 * sin(0.031 * T + 5.1), c2 = cos(ph2), s2 = sin(ph2);
  const c00 = b2q * c2 * c2 + s2 * s2 / b2q, c11 = b2q * s2 * s2 + c2 * c2 / b2q, c01 = (b2q - 1 / b2q) * s2 * c2;
  const m00 = c00 * a00 + c01 * a01, m01 = c00 * a01 + c01 * a11, m10 = c01 * a00 + c11 * a01, m11 = c01 * a01 + c11 * a11;
  const N = 12 * cl(k[1], 1.4, 4);
  const kb = cl(k[2], 0, 1);
  const sig = SIG0 + 0.8 * Math.pow(kb, 1.6);
  // scene colours: a tinted ivory light (hue and level from the pools), an ink-blue ground (4, 8, 28)
  const th = S.t;
  S.hh += dt * 0.004 * (1 + 0.5 * sin(0.0113 * th + 1.7));
  S.h0 = 0.1 + S.hh + 0.07 * sin(0.0187 * th);
  S.sat = 0.18 + 0.03 * sin(0.0131 * th + 1.1);
  pools(S, S.tp);
  S.gr[0] = 0.016;
  S.gr[1] = 0.031;
  S.gr[2] = 0.11;
  // the wedges' share of the circle breathes: 0.54 plus 0.1 and 0.05 on two slow sines
  const thr = 0.46 - 0.1 * sin(0.103 * S.tp + ph[6]) - 0.05 * sin(0.047 * S.tp + ph[7]);
  star(S, N, S.ang, cx, cy, m00, m01, m10, m11, T, cl(N / 24, 0.8, 2), thr);
  blur(S, sig * SS);
  sensor(S, k[0]);
  S.ready = true;
}

// A last gain of 0.88 on every channel brings the brightest-channel mean from about 131 to about 115 of 255, where the other patterns sit.
const GAIN = 0.88;
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.ready) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    const j = y >> 1;
    for (let x = 0; x < W; x++) {
      const o = (j * PW + (x >> 1)) * 3;
      display.setPixel(x, y, (out[o] * GAIN) | 0, (out[o + 1] * GAIN) | 0, (out[o + 2] * GAIN) | 0);
    }
  }
}
