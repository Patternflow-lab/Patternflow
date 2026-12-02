// ===== Patternflow pattern =====
// Title:   Segment Phasing
// Family:  segmentphasing
// Idea:    The image a segmented telescope mirror makes of a few stars, worked out as the squared Fourier transform of 18 hexagonal segments with struts and drawn at eight wavelengths at once, so each star is a starburst of six long spikes, hexagonal rings and speckle with a rainbow edge, that shatters into 18 separate sub-images when the segments tilt, fills with speckle when they slip in piston, and is pulled back by an imperfect control loop that never settles on one sharp star.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Fraunhofer diffraction of a pupil as its Fourier transform (Joseph von Fraunhofer, 1810s, year from memory), the segmented primary mirror of the Keck telescopes (Jerry Nelson, 1980s, year from memory) and the Webb telescope's 18 hexagons with three struts, wavefront sensing and phasing of the segments by image-based optimisation (Webb commissioning, 2022, year from memory), the asinh stretch of astronomical images (Lupton and colleagues, 1999, year from memory); pattern round 327
// Round:   327
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drift=0..4, Bandwidth=-1..1, Stretch=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the mapping from wavelength to colour round the wheel: at 0 the longest light is red and the shortest violet, with orange, yellow, green and blue between, and the core of every star stays white because all the colours add up to white there.
// Knob 2: Drift. 0 to 4, opening at 2. How large the errors of the 18 segments are. At 0 the mirror is nearly phased, one tight star whose rings and spikes still shiver with a small error that never goes away; at the middle the star fills with speckle and now and then a disturbance throws the tilts and the star breaks into separate images that gather again over ten seconds or so; at 4 the segments are tilted by about eighteen LED of image shift each and the star stays broken into 18 sub-images.
// Knob 3: Bandwidth. -1 to 1, opening at 0. How wide the band of wavelengths is. At -1 the light is nearly one colour: a single hue with clean rings and clear nulls. At 1 it runs from 0.7 to 1.3 of the middle wavelength, so the red parts of the picture are twice the size of the blue parts and the spikes and rings carry a full rainbow of fringes.
// Knob 4: Stretch. -1 to 1, opening at 0.06. How hard the asinh stretch lifts the faint parts: at -1 only the cores and a few rings show, at 1 the wings of every star reach across the whole panel and the faint stars show their spikes crossing the others.
//
// What is drawn. The pupil is 18 flat-topped hexagons in two rings round an empty centre (flat to flat 7.8, pitch 8.1 in reference units, so the whole mirror is about 41 across), with a vertical strut and two struts 60 degrees below the horizontal, each 0.75 wide, across it. Each segment has a piston p (an optical path in waves at the middle wavelength) and a tip and tilt (waves per unit across), so its field is a hexagon times exp(i 2 pi (p + tilt . (r - c)) / lambda). The image is |FFT|^2 of a 128 x 128 grid, with hexagon edges drawn as area coverage so they do not throw false spikes, one transform per wavelength with the pupil radius scaled by 1/lambda (a longer wavelength gives a bigger image) and with the phase errors divided by lambda (an optical path is fewer waves for long light). Piston and tilt are fixed in optical path, so a tilt moves every wavelength's sub-image by the same distance and a piston is a different phase for every colour.
// The star set. One image is made for the whole field. Five sources of different brightness and spectrum sit on it, a bright blue-white one, a dimmer amber one, a faint white one near the bottom and two fainter ones just off the panel's left and top right edges, whose spikes and rings cross the others. Every source gets the same image, turned by the same roll angle, which wanders by up to 45 degrees on three slow waves with wandering phases, so the six spikes rotate slowly and unevenly. Each source's spectrum tilts the weights of the eight wavelengths, so the amber star's fringes are mostly red and the blue one's mostly blue. The sum is stretched with asinh(G x) / asinh(G) separately in red, green and blue, which keeps the fringes coloured out in the wings and turns the cores white.
// The control loop. Every segment has a piston and two tilts that drift as a random walk and are pulled back with a time constant of 7 s by a loop that sees them through its own sensing noise, which leaves a floor of error that wanders. Every 14 to 38 s a disturbance kicks all the segments, in proportion to the Drift knob, and the loop pulls them back in; every 5 to 16 s one segment jumps in piston and tilt and is pulled back. Eight wavelengths are transformed in turn, two a frame, and each wavelength's image is cross-faded from the last to the new one. None of this is tuned toward a sharp star.
// Cosmetic. A haze of twelve broad lobes, each with its own drift, brightness and tint on periods of 29 to 131 s, stands behind the stars as scattered light, so no part of the panel is bare.

const W = 64;
const H = 128;
const { floor, ceil, exp, sin, cos, sqrt, abs, PI, min, max, pow, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;

const N = 128;              // transform size
const NN = N * N;
const CEN = 64;             // the pupil centre and the zero of the image
const NL = 8;               // wavelengths
const NPF = 2;              // wavelengths transformed in a frame
const NSEG = 18;
const PS = 1.3;             // size of the pupil in grid pixels, against the first draft's
const AREF = 880 * PS * PS; // area of the whole pupil at the middle wavelength, reference units squared

// ---- the pupil -----------------------------------------------------------------------------
const PITCH = 8.1 * PS, GAP = 0.4 * PS, APO = (PITCH - GAP) / 2;
const SX = [], SY = [];
for (let k = 0; k < 6; k++) {
  const a1 = (30 + 60 * k) * PI / 180, a2 = (60 * k) * PI / 180;
  SX.push(PITCH * cos(a1)); SY.push(PITCH * sin(a1));
  SX.push(2 * PITCH * cos(a1)); SY.push(2 * PITCH * sin(a1));
  SX.push(1.7320508 * PITCH * cos(a2)); SY.push(1.7320508 * PITCH * sin(a2));
}
const STRUT_W = 0.75 * PS;
const STX = [0, -0.5, 0.5], STY = [-1, 0.8660254, 0.8660254];

// ---- the transform -------------------------------------------------------------------------
const REV = new Int32Array(N);
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 7; b++) if (i & (1 << b)) r |= 1 << (6 - b); REV[i] = r; }
const TWC = new Float64Array(N / 2), TWS = new Float64Array(N / 2);
for (let i = 0; i < N / 2; i++) { TWC[i] = cos(TAU * i / N); TWS[i] = -sin(TAU * i / N); }

function fft(re, im, off) {
  for (let i = 0; i < N; i++) {
    const j = REV[i];
    if (j > i) {
      const a = off + i, b = off + j;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const half = len >> 1, step = N / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = TWC[k * step], wi = TWS[k * step];
        const a = off + i + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

const pre = new Float64Array(NN), pim = new Float64Array(NN);
const tr = new Float64Array(N), ti = new Float64Array(N);

// the field of the pupil for one wavelength; the grid pixel is lam reference units across,
// so a longer wavelength sees a smaller pupil and its image is bigger
function buildPupil(x, lam) {
  const sc = 1 / lam;
  const rmax = ceil(21.8 * PS * sc) + 2;
  const r0 = CEN - rmax, r1 = CEN + rmax;
  pre.fill(0, r0 * N, (r1 + 1) * N);
  pim.fill(0, r0 * N, (r1 + 1) * N);
  const apo = APO * sc, ext = apo * 1.1547 + 1.5, sw = STRUT_W * sc * 0.5;
  let sumA = 0;
  for (let s = 0; s < NSEG; s++) {
    const cx = SX[s] * sc, cy = SY[s] * sc;
    const p = x[s * 3], tx = x[s * 3 + 1], ty = x[s * 3 + 2];
    const x0 = max(0, floor(CEN + cx - ext)), x1 = min(N - 1, ceil(CEN + cx + ext));
    const y0 = max(0, floor(CEN + cy - ext)), y1 = min(N - 1, ceil(CEN + cy + ext));
    for (let gy = y0; gy <= y1; gy++) {
      const qy = gy - CEN - cy, py = gy - CEN;
      for (let gx = x0; gx <= x1; gx++) {
        const qx = gx - CEN - cx;
        const e1 = abs(qy), e2 = abs(0.8660254 * qx + 0.5 * qy), e3 = abs(0.8660254 * qx - 0.5 * qy);
        const sd = (e1 > e2 ? (e1 > e3 ? e1 : e3) : (e2 > e3 ? e2 : e3)) - apo;
        let cov = 0.5 - sd;
        if (cov <= 0) continue;
        if (cov > 1) cov = 1;
        const px = gx - CEN;
        for (let j = 0; j < 3; j++) {
          const t = px * STX[j] + py * STY[j];
          if (t < -0.5) continue;
          const d = abs(px * STY[j] - py * STX[j]);
          const c = cl(0.5 + sw - d, 0, 1) * cl(t + 0.5, 0, 1);
          if (c > 0) cov *= 1 - c;
        }
        const ph = TAU * (p + tx * (px * lam - SX[s]) + ty * (py * lam - SY[s])) / lam;
        const idx = gy * N + gx;
        pre[idx] += cov * cos(ph); pim[idx] += cov * sin(ph);
        sumA += cov;
      }
    }
  }
  return { r0, r1, sumA };
}

// the intensity image of one wavelength into out, zero frequency at (CEN, CEN)
function transform(x, lam, out) {
  const { r0, r1, sumA } = buildPupil(x, lam);
  for (let r = r0; r <= r1; r++) fft(pre, pim, r * N);
  const norm = 1 / (max(sumA, 1) * AREF);
  for (let c = 0; c < N; c++) {
    tr.fill(0); ti.fill(0);
    for (let r = r0; r <= r1; r++) { tr[r] = pre[r * N + c]; ti[r] = pim[r * N + c]; }
    fft(tr, ti, 0);
    const oc = (c + CEN) & (N - 1);
    for (let r = 0; r < N; r++) out[((r + CEN) & (N - 1)) * N + oc] = (tr[r] * tr[r] + ti[r] * ti[r]) * norm;
  }
}

// ---- colour --------------------------------------------------------------------------------
function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
  return o;
}

// stars: where, how bright, which spectrum (a tilt of the weights toward long or short light), own clocks
const STARS = [
  { x: 22, y: 38, b: 1.0, ty: 0, ax: 8, ay: 10, wx: 83, wy: 61, wb: 47 },
  { x: 43, y: 82, b: 0.45, ty: 1, ax: 9, ay: 9, wx: 97, wy: 71, wb: 53 },
  { x: 18, y: 112, b: 0.16, ty: 2, ax: 7, ay: 8, wx: 67, wy: 109, wb: 59 },
  { x: -14, y: 60, b: 0.35, ty: 1, ax: 4, ay: 9, wx: 127, wy: 79, wb: 41 },
  { x: 80, y: 6, b: 0.28, ty: 2, ax: 4, ay: 6, wx: 73, wy: 101, wb: 67 },
  { x: 66, y: 44, b: 0.12, ty: 0, ax: 6, ay: 8, wx: 89, wy: 137, wb: 43 },
  { x: 38, y: 138, b: 0.3, ty: 1, ax: 7, ay: 6, wx: 113, wy: 57, wb: 71 },
];
const NS = STARS.length;
const TILT = [-0.6, 0.75, 0];
const NT = TILT.length;

const NHZ = 28;           // the first 16 are broad, the last 12 small and short lived
const HPER = [37, 53, 71, 89, 41, 59, 83, 113, 47, 67, 97, 131, 43, 61, 79, 101, 31, 47, 59, 73, 83, 97, 103, 109, 127, 139, 149, 151];
const HPER2 = [43, 61, 79, 101, 31, 73, 107, 127, 49, 91, 29, 119, 37, 53, 67, 83, 41, 57, 69, 77, 87, 95, 99, 105, 111, 121, 133, 141];
const HPER3 = [51, 33, 69, 97, 57, 81, 39, 123, 63, 109, 45, 87, 35, 75, 93, 117, 23, 27, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67];

function knobSet(kv) {
  const k1 = isFinite(kv[0]) ? kv[0] : 0;
  const k2 = isFinite(kv[1]) ? kv[1] : 2;
  const k3 = isFinite(kv[2]) ? kv[2] : 0;
  const k4 = isFinite(kv[3]) ? kv[3] : 0.06;
  const f = cl(k2, 0, 4) / 4;
  const u3 = (cl(k3, -1, 1) + 1) * 0.5;
  const u4 = (cl(k4, -1, 1) + 1) * 0.5;
  return {
    hue: cl(k1, 0, 1),
    f,
    hw: 0.03 + 0.34 * pow(u3, 0.75),                     // half width of the band, in the middle wavelength
    span: 0.04 + 0.62 * (1 - exp(-5 * u3)) / (1 - exp(-5)),   // the part of the colour wheel it covers, blue at the short end
    u3,
    G: pow(10, 2.7 + 2.5 * u4),
  };
}

function newState(kv) {
  const kn = knobSet(kv);
  const st = {
    kn, t: 0,
    x: new Float64Array(NSEG * 3), m: new Float64Array(NSEG * 3), pend: new Float64Array(NSEG * 3),
    lam: new Float64Array(NL), prev: [], cur: [], tcur: new Float64Array(NL), nextL: 0,
    comp: [], bl: [],
    roll: { ph: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random()], om: [TAU / 53, TAU / 89, TAU / 151], a: 0 },
    ev: { next: 12 + 20 * Math.random(), hic: 4 + 8 * Math.random() },
    sph: [], som: [],
    hph: [], hom: [], hph2: [], hom2: [], hph3: [], hom3: [], hph4: [], hom4: [],
    buf: new Float32Array(W * H * 3),
    gx: new Float32Array(W), gy: new Float32Array(H),
    cw: [], tau: 7, pk: 1, expo: 1,
  };
  for (let k = 0; k < NL; k++) {
    st.prev.push(new Float32Array(NN)); st.cur.push(new Float32Array(NN)); st.bl.push(new Float32Array(NN));
    st.lam[k] = 1;
  }
  for (let t = 0; t < NT; t++) st.comp.push([new Float32Array(NN), new Float32Array(NN), new Float32Array(NN)]);
  for (let i = 0; i < NS; i++) {
    const S = STARS[i];
    st.sph.push([TAU * Math.random(), TAU * Math.random(), TAU * Math.random()]);
    st.som.push([TAU / (S.wx * (0.94 + 0.12 * Math.random())), TAU / (S.wy * (0.94 + 0.12 * Math.random())), TAU / (S.wb * (0.94 + 0.12 * Math.random()))]);
  }
  for (let j = 0; j < NHZ; j++) {
    st.hph.push(TAU * Math.random()); st.hom.push(TAU / (HPER[j] * (0.94 + 0.12 * Math.random())));
    st.hph2.push(TAU * Math.random()); st.hom2.push(TAU / (HPER2[j] * (0.94 + 0.12 * Math.random())));
    st.hph3.push(TAU * Math.random()); st.hom3.push(TAU / (HPER3[j] * (0.94 + 0.12 * Math.random())));
    st.hph4.push(TAU * Math.random()); st.hom4.push(TAU / (HPER3[(j + 5) % NHZ] * (0.94 + 0.12 * Math.random())));
  }
  // let the loop settle for a minute so the picture does not open on a clean slate
  for (let i = 0; i < 1200; i++) loopStep(st, 0.05);
  return st;
}

// ---- the segments and their control loop --------------------------------------------------
function levels(f) {
  return {
    P: 0.02 + 0.5 * pow(f, 2.2),          // rms piston the drift builds up, waves
    T: 0.0025 + 0.11 * pow(f, 3),         // rms tilt, waves per unit: an image shift of 128 times this in LED
    kP: 0.09 + 0.5 * pow(f, 1.6), kT: 0.012 + 0.11 * pow(f, 2.2),
    hP: 0.25 + 0.3 * f, hT: 0.014 + 0.05 * f,
  };
}

function loopStep(st, h) {
  const lv = levels(st.kn.f);
  const tau = st.tau;
  const x = st.x, m = st.m, pend = st.pend;
  const dm = exp(-h / 1.6), am = sqrt(1 - dm * dm);
  const wP = lv.P * sqrt(2 / tau), wT = lv.T * sqrt(2 / tau);
  const sh = sqrt(h);
  const inj = 1 - exp(-h / 0.3);
  for (let s = 0; s < NSEG; s++) {
    for (let j = 0; j < 3; j++) {
      const i = s * 3 + j;
      const sn = j === 0 ? 0.14 : 0.02;
      m[i] = m[i] * dm + sn * am * gauss();
      const w = j === 0 ? wP : wT;
      const kick = pend[i] * inj;
      pend[i] -= kick;
      x[i] += -(x[i] + m[i]) * h / tau + w * sh * gauss() + kick;
      if (j === 0) x[i] = cl(x[i], -1.6, 1.6); else x[i] = cl(x[i], -0.3, 0.3);
    }
  }
}

function events(st, d) {
  const lv = levels(st.kn.f);
  const ev = st.ev;
  ev.next -= d; ev.hic -= d;
  if (ev.next <= 0) {
    for (let s = 0; s < NSEG; s++) {
      st.pend[s * 3] += lv.kP * gauss();
      st.pend[s * 3 + 1] += lv.kT * gauss();
      st.pend[s * 3 + 2] += lv.kT * gauss();
    }
    ev.next = 14 + 24 * Math.random();
  }
  if (ev.hic <= 0) {
    const s = floor(Math.random() * NSEG);
    const sg = Math.random() < 0.5 ? -1 : 1;
    st.pend[s * 3] += sg * lv.hP * (0.6 + 0.8 * Math.random());
    st.pend[s * 3 + 1] += lv.hT * gauss();
    st.pend[s * 3 + 2] += lv.hT * gauss();
    ev.hic = 5 + 11 * Math.random();
    st.tau = 5.5 + 3 * Math.random();
  }
}

export function setup(params) { params.st = null; }

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = newState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  const n = max(1, ceil(d / 0.05));
  if (d > 0) for (let i = 0; i < n; i++) loopStep(st, d / n);
  events(st, d);
  const rw = sqrt(d);
  const R = st.roll;
  for (let k = 0; k < 3; k++) R.ph[k] += R.om[k] * d + 0.05 * rw * gauss();
  R.a = 0.30 * sin(R.ph[0]) + 0.22 * sin(R.ph[1]) + 0.15 * sin(R.ph[2]);
  for (let i = 0; i < NS; i++) for (let k = 0; k < 3; k++) st.sph[i][k] += st.som[i][k] * d + 0.03 * rw * gauss();
  for (let j = 0; j < NHZ; j++) {
    st.hph[j] += st.hom[j] * d + 0.03 * rw * gauss();
    st.hph2[j] += st.hom2[j] * d + 0.03 * rw * gauss();
    st.hph3[j] += st.hom3[j] * d + 0.03 * rw * gauss();
    st.hph4[j] += st.hom4[j] * d + 0.03 * rw * gauss();
  }
  // wavelengths, short to long
  const kn = st.kn;
  const todo = st.started ? NPF : NL;
  for (let q = 0; q < todo; q++) {
    const k = st.nextL;
    st.nextL = (k + 1) % NL;
    st.lam[k] = 1 + kn.hw * (2 * k / (NL - 1) - 1);
    const t = st.prev[k]; st.prev[k] = st.cur[k]; st.cur[k] = t;
    transform(st.x, st.lam[k], st.cur[k]);
    if (!st.started) st.prev[k].set(st.cur[k]);
    st.tcur[k] = st.t;
  }
  st.started = 1;
}

// ---- drawing -------------------------------------------------------------------------------
const rgb = [0, 0, 0];
const FADE = 0.117;
const GAM = 1.4;       // keeps the wings from washing the ground grey
const SATB = 1.6;
const BLK = 0.04;      // the stretch's black point

// the weights of the eight wavelengths in red, green and blue for each source spectrum
function weights(st) {
  const kn = st.kn;
  const col = [];
  const sum = [0, 0, 0];
    for (let k = 0; k < NL; k++) {
    const q = k / (NL - 1);                    // 0 shortest, 1 longest
    hsv(kn.hue + 0.07 * sin(st.sph[0][2] * 0.31) + 0.64 - kn.span * q, 0.95, 1, rgb);
    col.push([rgb[0], rgb[1], rgb[2]]);
    for (let c = 0; c < 3; c++) sum[c] += col[k][c];
  }
  const mean = (sum[0] + sum[1] + sum[2]) / 3;
  // white where all of them add, blended back toward the plain colours when the band is narrow
  const bal = [0, 0, 0];
  const beta = sm(0.05, 0.6, kn.u3);
  for (let c = 0; c < 3; c++) bal[c] = 1 + beta * (mean / sum[c] - 1);
  return { col, bal, sum };
}

function composite(st) {
  const kn = st.kn;
  const { col, bal, sum } = weights(st);
  // blended wavelength images
  let peak = 0;
  for (let k = 0; k < NL; k++) {
    const a0 = cl((st.t - st.tcur[k]) / FADE, 0, 1);
    const a = a0 * a0 * (3 - 2 * a0);
    const p = st.prev[k], c = st.cur[k], b = st.bl[k];
    const b0 = 1 - a;
    let pk = 0;
    for (let i = 0; i < NN; i++) { const v = p[i] * b0 + c[i] * a; b[i] = v; if (v > pk) pk = v; }
    peak += pk / NL;
  }
  // the exposure follows the brightest point of the image slowly, so a star that has broken into 18 fainter images stays visible
  st.pk += (peak - st.pk) * (1 - exp(-0.033 / 2));
  st.expo = cl(pow(max(st.pk, 1e-4), -0.3), 1, 4);
  const gn = (sum[0] * bal[0] + sum[1] * bal[1] + sum[2] * bal[2]) / 3;
  for (let t = 0; t < NT; t++) {
    const e = [];
    let es = 0;
    const tl = TILT[t] + 0.45 * sin(st.sph[t][0] * 0.29 + t);
    for (let k = 0; k < NL; k++) { const v = exp(tl * (2 * k / (NL - 1) - 1)); e.push(v); es += v; }
    for (let c = 0; c < 3; c++) {
      const P = st.comp[t][c];
      // one wavelength's weight in this channel: its colour, white balanced, times the star's spectrum, summing to one
      const w = [];
      for (let k = 0; k < NL; k++) w.push(col[k][c] * bal[c] * e[k] / es);
      // a flat spectrum then gives about one in the average channel
      const norm = NL / gn;
      for (let k = 0; k < NL; k++) w[k] *= norm;
      const b0 = st.bl[0];
      const w0 = w[0];
      for (let i = 0; i < NN; i++) P[i] = w0 * b0[i];
      for (let k = 1; k < NL; k++) {
        const b = st.bl[k], wk = w[k];
        for (let i = 0; i < NN; i++) P[i] += wk * b[i];
      }
    }
  }
}

function taper(a) {
  if (a < 42) return 1;
  const t = (62 - a) / 20;
  return t <= 0 ? 0 : t * t * (3 - 2 * t);
}

function paint(st) {
  const kn = st.kn;
  composite(st);
  const b = st.buf;
  const phi = st.roll.a, cr = cos(phi), sr = sin(phi);
  // sources
  const sx = [], sy = [], sb = [];
  for (let i = 0; i < NS; i++) {
    const S = STARS[i], p = st.sph[i];
    sx.push(S.x + S.ax * sin(p[0])); sy.push(S.y + S.ay * sin(p[1]));
    sb.push(S.b * (1 + 0.3 * sin(p[2])));
  }
  // haze lobes
  const hz = [];
  const lobes = [];
  for (let j = 0; j < NHZ; j++) {
    let cx, cy, sgx, sgy, amp;
    if (j < 16) {
      cx = 32 + (14 + 8 * ((j * 5) % 4)) * sin(st.hph[j]);
      cy = (j + 0.5) * H / 16 + 22 * sin(st.hph2[j]);
      sgx = 12 + 9 * ((j * 7) % 5) / 4; sgy = 16 + 14 * ((j * 3) % 5) / 4;
      amp = (0.07 + 0.08 * ((j * 11) % 5) / 4) * (0.5 + 0.5 * sin(st.hph3[j])) * (0.5 + 0.5 * sin(st.hph4[j] * 0.7 + j));
    } else {
      // small glints of scattered light that come and go, each on its own clock
      const e = 0.5 + 0.5 * sin(st.hph3[j]);
      cx = 32 + 30 * sin(st.hph[j]); cy = 64 + 60 * sin(st.hph2[j]);
      sgx = 5 + 3 * ((j * 7) % 5) / 4; sgy = 6 + 4 * ((j * 3) % 5) / 4;
      amp = (0.06 + 0.07 * ((j * 11) % 5) / 4) * e * e;
    }
    const hue = kn.hue + (j % 4 === 3 ? 0.04 : 0.52 + 0.1 * ((j * 3) % 4) / 3) + 0.06 * sin(st.hph4[j]);
    hsv(hue, 0.75, 1, rgb);
    lobes.push({ cx, cy, sgx, sgy, amp, r: rgb[0], g: rgb[1], b: rgb[2] });
  }
  const gxs = [], gys = [];
  for (let j = 0; j < NHZ; j++) {
    const L = lobes[j];
    const gx = new Float32Array(W), gy = new Float32Array(H);
    for (let x = 0; x < W; x++) { const d = (x + 0.5 - L.cx) / L.sgx; gx[x] = exp(-0.5 * d * d); }
    for (let y = 0; y < H; y++) { const d = (y + 0.5 - L.cy) / L.sgy; gy[y] = exp(-0.5 * d * d); }
    gxs.push(gx); gys.push(gy);
  }
  const G = kn.G, iG = 1 / Math.asinh(G), E = st.expo;
  const comps = st.comp;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let Lr = 0, Lg = 0, Lb = 0;
      for (let s = 0; s < NS; s++) {
        const dx = x + 0.5 - sx[s], dy = y + 0.5 - sy[s];
        const u = cr * dx + sr * dy, v = -sr * dx + cr * dy;
        const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
        if (au >= 62 || av >= 62) continue;
        const iu = u + CEN, iv = v + CEN;
        const i0 = floor(iu), j0 = floor(iv);
        const fu = iu - i0, fv = iv - j0;
        const bs = sb[s] * taper(au) * taper(av);
        const w00 = (1 - fu) * (1 - fv) * bs, w10 = fu * (1 - fv) * bs, w01 = (1 - fu) * fv * bs, w11 = fu * fv * bs;
        const base = j0 * N + i0;
        const P = comps[STARS[s].ty];
        const R = P[0], Gc = P[1], B = P[2];
        Lr += R[base] * w00 + R[base + 1] * w10 + R[base + N] * w01 + R[base + N + 1] * w11;
        Lg += Gc[base] * w00 + Gc[base + 1] * w10 + Gc[base + N] * w01 + Gc[base + N + 1] * w11;
        Lb += B[base] * w00 + B[base + 1] * w10 + B[base + N] * w01 + B[base + N + 1] * w11;
      }
      let hr = 0.03, hg = 0.034, hb = 0.05;
      for (let j = 0; j < NHZ; j++) {
        const L = lobes[j];
        const w = L.amp * gxs[j][x] * gys[j][y];
        hr += w * L.r; hg += w * L.g; hb += w * L.b;
      }
      let tr_ = pow(cl(Math.asinh(G * E * Lr) * iG - BLK, 0, 1), GAM), tg = pow(cl(Math.asinh(G * E * Lg) * iG - BLK, 0, 1), GAM), tb = pow(cl(Math.asinh(G * E * Lb) * iG - BLK, 0, 1), GAM);
      // push the colour away from the grey a little, as the stretch pulls the channels together
      const ly = 0.3 * tr_ + 0.59 * tg + 0.11 * tb;
      tr_ = cl(ly + (tr_ - ly) * SATB, 0, 1); tg = cl(ly + (tg - ly) * SATB, 0, 1); tb = cl(ly + (tb - ly) * SATB, 0, 1);
      const o = (y * W + x) * 3;
      b[o] = 255 * (1 - (1 - tr_) * (1 - hr));
      b[o + 1] = 255 * (1 - (1 - tg) * (1 - hg));
      b[o + 2] = 255 * (1 - (1 - tb) * (1 - hb));
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  paint(st);
  const b = st.buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, (b[i] + 0.5) | 0, (b[i + 1] + 0.5) | 0, (b[i + 2] + 0.5) | 0);
    }
  }
}
