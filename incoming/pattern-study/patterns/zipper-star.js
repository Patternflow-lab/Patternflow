// ===== Patternflow pattern =====
// Title:   Zipper Star
// Family:  demosaic
// Idea:    A Siemens star of ivory wedges on ink-blue is photographed through a Bayer colour filter and demosaiced the plain way, so wherever the spokes grow finer than the pixels the camera paints false colour: moire rings and zipper fringes that crawl as the star turns and drifts.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: placeholder
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Spokes=1..4, Blur=0..1, Spin=0..0.3

const W = 64, H = 128, PW = 32, PH = 64, SS = 4, GW = PW * SS, GH = PH * SS;
const { floor, sqrt, sin, cos, atan2, min, max, PI } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

const SIG0 = 0.1;        // the lens's own softness in sensor pixels, always on
const EDGE = 0.1;        // edge width of the star in sensor pixels
const CG = 0.32;         // chroma gain
const AP = 0.5;          // weight of the outer sub-samples of a pixel: the aperture is 0.75 px wide

export function setup(params) {
  params.s = {
    t: 0, T: 0, ang: 0, ready: false,
    g: new Float32Array(GW * GH), row: new Float32Array(GH), tmp: new Float32Array(GH + 64), cs: new Float64Array(GH + 64),
    s: new Float32Array(PW * PH), m: new Float32Array(PW * PH),
    out: new Uint8Array(PW * PH * 3),
    lt: [0, 0, 0], gr: [0, 0, 0], wt: [AP, 1, 1, AP],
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

function star(S, N, ang, cx, cy, ax, ay) {
  const N0 = floor(N), fr = N - N0;
  const mix = sm(0.25, 0.75, fr);
  const w0 = 1 - mix, w1 = mix;
  const k0 = N0 / TP, k1 = (N0 + 1) / TP;
  const gk0 = PI / (N0 * EDGE), gk1 = PI / ((N0 + 1) * EDGE);
  const g = S.g;
  for (let gy = 0; gy < GH; gy++) {
    const y = ((gy + 0.5) / SS - cy) * ay;
    for (let gx = 0; gx < GW; gx++) {
      const x = ((gx + 0.5) / SS - cx) * ax;
      const th = atan2(y, x) - ang;
      const r = sqrt(x * x + y * y) + 1e-3;
      let v = 0;
      if (w0 > 0.002) {
        const u = k0 * th, q = u - floor(u);
        let t = q * 2 - 1;
        if (t < 0) t = -t;
        let e = 0.5 + (t - 0.5) * min(64, r * gk0);
        e = e < 0 ? 0 : e > 1 ? 1 : e;
        v += w0 * e;
      }
      if (w1 > 0.002) {
        const u = k1 * th, q = u - floor(u);
        let t = q * 2 - 1;
        if (t < 0) t = -t;
        let e = 0.5 + (t - 0.5) * min(64, r * gk1);
        e = e < 0 ? 0 : e > 1 ? 1 : e;
        v += w1 * e;
      }
      g[gy * GW + gx] = v / (w0 > 0.002 ? (w1 > 0.002 ? 1 : w0) : w1);
    }
  }
}

function sensor(S, hueK) {
  // aperture: each sensor pixel averages its sub-samples, the outer ring of them at AP weight
  const g = S.g, s = S.s, m = S.m, lt = S.lt, gr = S.gr, wt = S.wt;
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
  // Bayer RGGB: the pixel keeps one channel of the scene
  for (let j = 0; j < PH; j++) {
    for (let i = 0; i < PW; i++) {
      const c = (j & 1) === 0 ? ((i & 1) === 0 ? 0 : 1) : ((i & 1) === 0 ? 1 : 2);
      m[j * PW + i] = gr[c] + s[j * PW + i] * (lt[c] - gr[c]);
    }
  }
  // bilinear demosaic, mirrored at the edges so the filter colours keep their parity
  const out = S.out, im = S.im, ip = S.ip, jm = S.jm, jp = S.jp;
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
      const U = (B - Y) * CG, V = (R - Y) * CG;
      const U2 = U * ca - V * sa, V2 = U * sa + V * ca;
      const R2 = Y + V2, B2 = Y + U2, G2 = (Y - 0.299 * R2 - 0.114 * B2) / 0.587;
      const o = (j * PW + i) * 3;
      out[o] = cl(R2, 0, 1) * 255;
      out[o + 1] = cl(G2, 0, 1) * 255;
      out[o + 2] = cl(B2, 0, 1) * 255;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  dt = cl(dt || 0, 0, 0.1);
  const spin = cl(k[3], 0, 0.3);
  const clock = 0.35 + 8 * spin;
  S.t += dt;
  S.T += dt * clock;
  const T = S.T, ph = S.ph;
  S.ang -= dt * 0.8 * spin * (1 + 0.35 * sin(0.21 * T + 1.3));
  const cx = 16 + 7 * sin(0.073 * T + ph[0]) + 4 * sin(0.121 * T + ph[1]) + 2.5 * sin(0.217 * T + ph[2]);
  const cy = 32 + 13 * sin(0.052 * T + ph[3]) + 7 * sin(0.095 * T + ph[4]) + 3 * sin(0.181 * T + ph[5]);
  const br = 0.08 * sin(0.089 * T + ph[6]) + 0.03 * sin(0.157 * T + ph[7]);
  const ax = 1 + br, ay = 1 / (1 + br);
  const N = 18 * cl(k[1], 1, 4);
  const kb = cl(k[2], 0, 1);
  const sig = SIG0 + 1.5 * kb * kb;
  // scene colours: a tinted ivory light, an ink-blue ground
  const th = S.t;
  hsv(0.11 + 0.0031 * th + 0.1 * sin(0.0187 * th), 0.14 + 0.05 * sin(0.0131 * th + 1.1), 0.92, S.lt);
  hsv(0.62, 0.8, 0.17, S.gr);
  star(S, N, S.ang, cx, cy, ax, ay);
  blur(S, sig * SS);
  sensor(S, k[0]);
  S.ready = true;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.ready) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    const j = y >> 1;
    for (let x = 0; x < W; x++) {
      const o = (j * PW + (x >> 1)) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
