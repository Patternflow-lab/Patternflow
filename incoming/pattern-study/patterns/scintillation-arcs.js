// ===== Patternflow pattern =====
// Title:   Scintillation Arcs
// Family:  scintillationarcs
// Idea:    A pulsar's radio waves reach us along dozens of slightly different paths through a thin screen of turbulent plasma, and the panel draws what those paths do twice: on top the dynamic spectrum, a navy and teal plaid of pale-lemon scintles whose tilted fringes drift as the sight line sweeps the screen, and below it the secondary spectrum, where every pair of paths is one soft blob and the blobs pile into a glowing parabola with inverted arclets riding on it, so that when the sight line moves the arclets slide along the arc and the plaid above re-tilts with them.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: interstellar scintillation of pulsars (Rickett 1969, from memory) and the scintillation arcs found in the Fourier transform of the dynamic spectrum, the secondary spectrum, whose points lie on a parabola of delay against fringe rate (Daniel Stinebring and colleagues, 2001, from memory), their reading as interference of a core image with scattered images off a thin screen (Walker, Stinebring, Cordes, Hill and others, 2004, from memory), and the inverted arclets that a few bright images draw with their apexes on the arc; here the images are a handful of phasors that are born, drift and fade, the dynamic spectrum is their summed intensity and the secondary spectrum is every pair of them at its difference of fringe rate and delay, with no FFT; pattern round 315
// Round:   315
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.3..3, Curvature=-1..1, Scatter=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns both ramps round the wheel together with their brightness kept. At 0 the dynamic spectrum runs navy to teal to pale lemon and the secondary spectrum violet to rose with a warm accent on the main arc.
// Knob 2: Speed. 0.3 to 3, opening at 2. How fast the sight line sweeps the screen: how fast the scintles scroll and the fringes drift, and how fast the arclets slide along the arc and the images are born and fade.
// Knob 3: Curvature. -1 to 1, opening at 0. The arc's curvature eta. Low, a wide shallow bowl in the lower view over a coarse plaid of tall scintles; high, a steep tight arc that runs off through the top corners over a finer plaid.
// Knob 4: Scatter. -1 to 1, opening at 0.06. How much of the power is in the many faint images against the few bright ones. Low, a clean bright arc with a few bold arclets and a plaid of a few big tilted fringes; high, a hazy filled parabola and a fine speckled plaid.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const DH = 66;               // rows of the dynamic spectrum, 0 to 65
const SY0 = DH;              // first row of the secondary spectrum
const SH = H - SY0;          // 62 rows
const NBR = 7;               // bright images
const NWK = 46;              // faint images
const NFR = 10;              // far images, too far out for the dynamic spectrum to resolve
const I_F0 = 1 + NBR;        // the core image is number 0, then the bright, the faint, the far
const I_X0 = I_F0 + NWK;
const N = I_X0 + NFR;
const FV = 0.17;             // half the fringe-rate range the lower view shows, cycles per column
const TV = 0.22;             // the delay range it shows, cycles per row
const Y0 = 123.0;            // the row of zero delay
const XS = 31.5 / FV;        // LEDs per cycle per column
const YS = (Y0 - SY0 - 1) / TV;
const SCROLL = 2.6;          // columns the plaid scrolls per model second
const CORE = 1.4;            // amplitude of the core image
const CAP = 196;             // no channel is ever driven above this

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

// ---- the ramps --------------------------------------------------------------------
const DS_STOPS = [
  [0.00, 24, 38, 86],      // deep navy
  [0.30, 28, 72, 116],
  [0.56, 42, 114, 128],    // teal
  [0.78, 94, 154, 130],
  [1.00, 184, 178, 116],   // pale lemon
];
const SS_STOPS = [
  [0.00, 46, 28, 80],      // dark violet ground
  [0.26, 84, 52, 130],     // violet
  [0.56, 150, 80, 152],
  [0.80, 182, 102, 142],   // rose
  [1.00, 206, 150, 166],
];
const WM_STOPS = [
  [0.00, 46, 28, 80],
  [0.30, 124, 66, 104],
  [0.60, 188, 108, 98],
  [0.85, 210, 150, 92],    // the warm accent
  [1.00, 210, 186, 130],
];
const NL = 256;
const dsLut = new Float32Array((NL + 1) * 3);
const ssLut = new Float32Array((NL + 1) * 3);
const wmLut = new Float32Array((NL + 1) * 3);
function fillLut(lut, stops) {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    let k = 0;
    while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    const r = a[1] + (b[1] - a[1]) * u, g = a[2] + (b[2] - a[2]) * u, bl = a[3] + (b[3] - a[3]) * u;
    lut[i * 3] = cl(m00 * r + m01 * g + m02 * bl, 0, 255);
    lut[i * 3 + 1] = cl(m10 * r + m11 * g + m12 * bl, 0, 255);
    lut[i * 3 + 2] = cl(m20 * r + m21 * g + m22 * bl, 0, 255);
  }
}
function buildLuts(hue) {
  setHue(hue);
  fillLut(dsLut, DS_STOPS);
  fillLut(ssLut, SS_STOPS);
  fillLut(wmLut, WM_STOPS);
}

// ---- the images -------------------------------------------------------------------
// class 0 is the core image, 1 the bright ones, 2 the faint ones
function pickFaint(st, me) {
  let best = 0, bd = -1;
  for (let c = 0; c < 7; c++) {
    const f = (Math.random() * 2 - 1) * 0.19;
    let d = 9;
    for (let j = I_F0; j < I_X0; j++) {
      if (j === me) continue;
      const e = abs(st.f[j] - f);
      if (e < d) d = e;
    }
    if (d > bd) { bd = d; best = f; }
  }
  return best;
}

function spawn(st, i, aged) {
  const cls = st.cls[i];
  if (cls === 1) {
    // the side with fewer bright images gets the new one, so the plaid keeps both tilts
    let bal = 0;
    for (let j = 1; j <= NBR; j++) if (j !== i && st.f[j] < 8) bal += st.f[j] > 0 ? 1 : -1;
    const side = bal > 0 ? -1 : bal < 0 ? 1 : Math.random() < 0.5 ? -1 : 1;
    st.f[i] = side * (0.03 + 0.12 * Math.pow(Math.random(), 0.8));
    st.v[i] = (Math.random() - 0.5) * 0.009;
    st.life[i] = 50 + 70 * Math.random();
    st.a0[i] = 0.5 + 0.3 * Math.random();
    st.rise[i] = 9;
  } else if (cls === 3) {
    st.f[i] = (Math.random() < 0.5 ? -1 : 1) * (0.2 + 0.14 * Math.random());
    st.v[i] = (Math.random() - 0.5) * 0.005;
    st.life[i] = 20 + 25 * Math.random();
    st.a0[i] = 0.7 + 0.3 * Math.random();
    st.rise[i] = 5;
  } else {
    st.f[i] = pickFaint(st, i);
    st.v[i] = (Math.random() - 0.5) * 0.0007;
    st.life[i] = 25 + 45 * Math.random();
    st.a0[i] = 0.9 + 0.2 * Math.random();
    st.rise[i] = 6;
  }
  st.age[i] = aged ? Math.random() * st.life[i] : 0;
  st.ph[i] = TAU * Math.random();
}

function initState() {
  const st = {
    rt: 0, ms: 0, k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], hue: -9,
    f: new Float64Array(N), v: new Float64Array(N), a0: new Float64Array(N),
    age: new Float64Array(N), life: new Float64Array(N), rise: new Float64Array(N),
    ph: new Float64Array(N), cls: new Uint8Array(N),
    amp: new Float64Array(N), samp: new Float64Array(N), damp: new Float64Array(N), tau: new Float64Array(N), act: new Int32Array(N), dact: new Int32Array(N),
    U: new Float32Array(W * N * 2), V: new Float32Array(DH * N * 2),
    q: new Float32Array(W * DH), qb: new Float32Array(W * DH),
    sM: new Float32Array(W * SH), sA: new Float32Array(W * SH), sH: new Float32Array(W * SH),
    gx: new Float64Array(9), gy: new Float64Array(9), gl: new Float32Array(10 * 10),
    pw: [], eta: 6,
  };
  for (let i = 0; i < 10; i++) st.pw.push(TAU * Math.random());
  for (let i = 0; i < N; i++) st.cls[i] = i === 0 ? 0 : i <= NBR ? 1 : i < I_X0 ? 2 : 3;
  st.f[0] = 0; st.a0[0] = 1; st.life[0] = 1e9; st.rise[0] = 1;
  for (let i = 1; i < N; i++) st.f[i] = 9;
  for (let i = 1; i < N; i++) spawn(st, i, true);
  return st;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.3, 3), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState());
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.rt += d;
  const ds = d * st.ks[1] * 0.5;           // model seconds
  st.ms += ds;
  for (let i = 1; i < N; i++) {
    st.age[i] += ds;
    if (st.age[i] >= st.life[i]) spawn(st, i, false);
    st.f[i] += st.v[i] * ds;
    st.ph[i] += TAU * st.f[i] * ds * SCROLL;
  }
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildLuts(st.ks[0]);
    st.hue = st.ks[0];
  }
}

// ---- drawing ----------------------------------------------------------------------
function stamp(st, arr, x, y, w, sg) {
  const cx = floor(x + 0.5), cy = floor(y + 0.5);
  if (cx < -4 || cx > W + 3 || cy < SY0 - 4 || cy > H + 3) return;
  const gx = st.gx, gy = st.gy;
  const k = -0.5 / (sg * sg);
  for (let a = 0; a < 9; a++) {
    const dx = cx - 4 + a - x, dy = cy - 4 + a - y;
    gx[a] = exp(k * dx * dx);
    gy[a] = exp(k * dy * dy) * w;
  }
  for (let b = 0; b < 9; b++) {
    const py = cy - 4 + b;
    if (py < SY0 || py >= H) continue;
    const row = (py - SY0) * W, wy = gy[b];
    for (let a = 0; a < 9; a++) {
      const px = cx - 4 + a;
      if (px < 0 || px >= W) continue;
      arr[row + px] += gx[a] * wy;
    }
  }
}

// a coarse grid, 8 LEDs a node, that carries the glow round the arc
function splat(gl, x, y, w) {
  const gx = x / 8 + 0.5, gy = (y - SY0) / 8 + 0.5;
  const ix = floor(gx), iy = floor(gy);
  const fx = gx - ix, fy = gy - iy;
  if (ix < -1 || ix > 9 || iy < -1 || iy > 9) return;
  for (let b = 0; b < 2; b++) {
    const yy = iy + b;
    if (yy < 0 || yy > 9) continue;
    const wy = b ? fy : 1 - fy;
    for (let a = 0; a < 2; a++) {
      const xx = ix + a;
      if (xx < 0 || xx > 9) continue;
      gl[yy * 10 + xx] += w * wy * (a ? fx : 1 - fx);
    }
  }
}

function put(display, x, y, r, g, b) {
  const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
  if (m > CAP) { const s = CAP / m; r *= s; g *= s; b *= s; }
  display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -100) { buildLuts(st.ks[0]); st.hue = st.ks[0]; }
  const rt = st.rt, pw = st.pw;
  const u = (st.ks[3] + 1) / 2;                    // scatter, 0 to 1
  const wa = 0.06 + 0.36 * Math.pow(u, 1.3), ba = 0.92 - 0.5 * u;

  // the curvature, wandering on its own periods
  const eta = 6.0 * exp(0.5 * st.ks[2]) *
    (1 + 0.12 * sin(TAU * (rt / 97) + pw[0]) + 0.08 * sin(TAU * (rt / 151) + pw[1]));
  st.eta = eta;

  // amplitudes and the active list
  const { f, amp, samp, damp, tau, act, dact, cls, ph } = st;
  let na = 0, nd = 0, pow = 0;
  for (let i = 0; i < N; i++) {
    let e = 1, a;
    if (i === 0) a = CORE;
    else {
      const R = st.rise[i];
      const x1 = cl(st.age[i] / R, 0, 1), x2 = cl((st.life[i] - st.age[i]) / R, 0, 1);
      e = x1 * x1 * (3 - 2 * x1) * x2 * x2 * (3 - 2 * x2);
      const env = exp(-(f[i] * f[i]) / 0.03);
      a = cls[i] === 1 ? ba * st.a0[i] * e : cls[i] === 3 ? (0.14 + 0.1 * u) * st.a0[i] * e : wa * st.a0[i] * e * env;
    }
    tau[i] = eta * f[i] * f[i];
    amp[i] = a;
    // the lower view shows the faint images at a steady brightness: the scatter knob
    // changes how much haze they make together, not whether the arc is there
    samp[i] = cls[i] === 2 ? a * (0.25 / wa) : a;
    if (a > 0.004) {
      act[na++] = i;
      if (cls[i] < 3) {
        // the channel width smears the finest scintles, so a very long delay is dimmed in the plaid
        const tr = tau[i] / 0.26;
        const da = a / (1 + tr * tr * tr);
        damp[i] = da;
        dact[nd++] = i;
        pow += da * da;
      }
    }
  }

  // ---- the dynamic spectrum: |sum of phasors|^2 per LED ----
  const na2 = nd * 2, U = st.U, V = st.V;
  for (let k = 0; k < nd; k++) {
    const i = dact[k];
    const dd = TAU * f[i];
    const cd = cos(dd), sd = sin(dd);
    let cr = cos(-31.5 * dd), ci = sin(-31.5 * dd);
    for (let x = 0; x < W; x++) {
      U[x * na2 + 2 * k] = cr; U[x * na2 + 2 * k + 1] = ci;
      const t = cr * cd - ci * sd; ci = cr * sd + ci * cd; cr = t;
    }
    const dt2 = TAU * tau[i];
    const ct = cos(dt2), sdt = sin(dt2);
    const nu0 = (DH - 1) / 2;
    const p0 = ph[i] + dt2 * nu0;                // row 0 is the highest frequency
    let wr = damp[i] * cos(p0), wi = damp[i] * sin(p0);
    // stepping down a row lowers the frequency by one
    const cs = ct, ss = -sdt;
    for (let y = 0; y < DH; y++) {
      V[y * na2 + 2 * k] = wr; V[y * na2 + 2 * k + 1] = wi;
      const t = wr * cs - wi * ss; wi = wr * ss + wi * cs; wr = t;
    }
  }
  const inv = 1.15 / (pow + 1e-6);
  const q = st.q;
  for (let y = 0; y < DH; y++) {
    const wb = y * na2;
    for (let x = 0; x < W; x++) {
      const ub = x * na2;
      let sr = 0, si = 0;
      for (let k = 0; k < na2; k += 2) {
        const ur = U[ub + k], ui = U[ub + k + 1], wr = V[wb + k], wi = V[wb + k + 1];
        sr += ur * wr - ui * wi; si += ur * wi + ui * wr;
      }
      q[y * W + x] = 1 - exp(-(sr * sr + si * si) * inv);
    }
  }

  // a light blur, so a scintle is a soft stroke and not a LED
  const qb = st.qb;
  for (let y = 0; y < DH; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const l = x > 0 ? q[k - 1] : q[k], r = x < W - 1 ? q[k + 1] : q[k];
      qb[k] = 0.25 * l + 0.5 * q[k] + 0.25 * r;
    }
  }
  for (let y = 0; y < DH; y++) {
    const ya = y > 0 ? y - 1 : y, yb = y < DH - 1 ? y + 1 : y;
    for (let x = 0; x < W; x++) q[y * W + x] = 0.25 * qb[ya * W + x] + 0.5 * qb[y * W + x] + 0.25 * qb[yb * W + x];
  }

  // ---- the secondary spectrum: every pair of images is one soft blob ----
  const sM = st.sM, sA = st.sA, sH = st.sH;
  const gl = st.gl;
  sM.fill(0); sA.fill(0); sH.fill(0); gl.fill(0);
  for (let p = 0; p < na; p++) {
    const i = act[p];
    for (let r = p + 1; r < na; r++) {
      const j = act[r];
      let w = samp[i] * samp[j];
      const ci = cls[i], cj = cls[j];
      let arr, sg;
      if (ci === 0 || cj === 0) { arr = sM; sg = 1.5; if (ci + cj === 1) { w *= 0.3; sg = 1.9; } }
      else if (ci === 1 || cj === 1) { arr = sA; sg = 1.45; w *= ci + cj === 2 ? 0.3 : 1.2; }
      else { arr = sH; sg = 1.8; }
      if (w < 0.0015) continue;
      if (cj === 2 && ci <= 1) {
        // a faint image has a width in angle, so its stamp is a short smear along the curve:
        // five blobs, and a steep arc stays a line
        for (let k = -2; k <= 2; k++) {
          const fj = f[j] + k * 0.0045;
          const D = (f[i] - fj) * XS, DT = (tau[i] - eta * fj * fj) * YS;
          stamp(st, arr, 31.5 + D, Y0 - DT, w * 0.3, sg);
          stamp(st, arr, 31.5 - D, Y0 + DT, w * 0.3, sg);
          if (arr === sM) { splat(gl, 31.5 + D, Y0 - DT, w * 0.3); splat(gl, 31.5 - D, Y0 + DT, w * 0.3); }
        }
        continue;
      }
      const D = (f[i] - f[j]) * XS, DT = (tau[i] - tau[j]) * YS;
      stamp(st, arr, 31.5 + D, Y0 - DT, w, sg);
      stamp(st, arr, 31.5 - D, Y0 + DT, w, sg);
      if (arr === sM) { splat(gl, 31.5 + D, Y0 - DT, w); splat(gl, 31.5 - D, Y0 + DT, w); }
    }
  }
  stamp(st, sM, 31.5, Y0, 0.08 * pow, 1.7);

  // a diffuse screen has far more pairs, so the lower view is turned down as the scatter rises
  const sgain = 1 / (1 + 0.4 * u * u), hz = 0.1 + 0.3 * u;

  // ---- colour ----
  const dsL = dsLut, ssL = ssLut, wmL = wmLut;
  for (let y = 0; y < DH; y++) {
    for (let x = 0; x < W; x++) {
      const m =
        0.07 * sin(TAU * (rt / 97 + x / 130 + y / 170) + pw[2]) +
        0.06 * sin(TAU * (rt / 151 - x / 90 + y / 220) + pw[3]) +
        0.05 * sin(TAU * (rt / 233 + x / 70 - y / 110) + pw[4]);
      const qv = q[y * W + x];
      const qq = cl(0.05 + 0.82 * Math.pow(qv, 1.25) + m, 0, 1);
      const i3 = ((qq * NL) | 0) * 3;
      put(display, x, y, dsL[i3], dsL[i3 + 1], dsL[i3 + 2]);
    }
  }
  for (let y = 0; y < SH; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const mv = sM[k], av = sA[k], hv = sH[k];
      const gxx = x / 8 + 0.5, gyy = y / 8 + 0.5;
      const ix = gxx | 0, iy = gyy | 0, fx = gxx - ix, fy = gyy - iy;
      const g0 = gl[iy * 10 + ix] * (1 - fx) + gl[iy * 10 + ix + 1] * fx;
      const g1 = gl[iy * 10 + 10 + ix] * (1 - fx) + gl[iy * 10 + 11 + ix] * fx;
      const glow = g0 * (1 - fy) + g1 * fy;
      // the whole picture swells and fades in slow bands that travel across it
      const sw = 1 + 0.22 * sin(TAU * (rt / 17 - x / 44 + y / 120) + pw[8]) + 0.14 * sin(TAU * (rt / 29 + x / 30 - y / 90) + pw[9]);
      const tot = (mv + av + hz * hv + 0.08 * glow) * sw;
      const s = 1 - exp(-1.7 * Math.pow(tot * sgain, 0.85));
      const g = 0.08 + 0.05 * (y / SH) +
        0.07 * sin(TAU * (rt / 113 + y / 150 + x / 200) + pw[5]) +
        0.05 * sin(TAU * (rt / 181 - y / 90 + x / 110) + pw[6]) +
        0.05 * sin(TAU * (rt / 19 - y / 70 + x / 90) + pw[7]);
      const idx = (cl(g + s * (1 - g), 0, 1) * NL) | 0;
      const i3 = idx * 3;
      const wmx = cl(1.6 * mv / (mv + av + hv + 0.002) - 0.2, 0, 1) * (1 - exp(-6 * mv));
      const r = ssL[i3] + (wmL[i3] - ssL[i3]) * wmx;
      const gg = ssL[i3 + 1] + (wmL[i3 + 1] - ssL[i3 + 1]) * wmx;
      const b = ssL[i3 + 2] + (wmL[i3 + 2] - ssL[i3 + 2]) * wmx;
      put(display, x, SY0 + y, r, gg, b);
    }
  }
}
