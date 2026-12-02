// ===== Patternflow pattern =====
// Title:   Richardson-Lucy
// Family:  deconvolution
// Idea:    A blurred, noisy scene of drifting lights, close pairs, rings and bars is deconvolved with the Richardson-Lucy iteration, and every row of the panel shows the estimate after more iterations than the row above, so a smear at the top melts into small sharp shapes by the middle and, at the bottom, where the iteration has run past what the noise allows, speckle and ringing start to crawl.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Richardson-Lucy deconvolution (William Richardson, Bayesian-based iterative method of image restoration, 1972, and Leon Lucy, an iterative technique for the rectification of observed distributions, 1974, both from memory); the same multiplicative update as the expectation-maximisation step for Poisson data (Shepp and Vardi, 1982, from memory); stopping the iteration early because it amplifies noise without limit (a rule of thumb of astronomical imaging, no single author, from memory); accelerated forms of the update (Biggs and Andrews, 1997, from memory; the power 1.5 here is a plainer choice of mine). Original here: one iteration count for every row, from none at the top to Depth at the bottom, kept as twelve levels blended by row; the stack built by time-sliced runs of the iteration that are cross-faded, so a frame costs about 2 ms; the streak PSF that turns and breathes, with a different width for red, green and blue, each channel deconvolved on its own; the drifting scene of faint points, close pairs, rings and bars, and its colours; pattern round 318
// Round:   318
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Blur=0.5..3, Noise=-1..1, Depth=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour of the scene round the wheel about the grey axis with its brightness kept; the graphite ground follows a third of the way. At 0 the lights are warm white, teal, amber and magenta over a blue-grey ground, with slate, plum and teal haze.
// Knob 2: Blur. 0.5 to 3, opening at 2. The width of the point-spread function across its streak, for green: 0.225 cell at 0.5, 0.9 at 2 and 1.35 at 3, a cell being 2 x 2 LEDs, so 0.45, 1.8 and 2.7 LEDs of standard deviation. Red is 1.25 times as wide and blue 0.8 times. Low, even the top rows are nearly sharp; high, the top is a haze of soft glows and the lower rows stay soft.
// Knob 3: Noise. -1 to 1, opening at 0. The shot noise on the observation, a standard deviation of c times the square root of 0.03 times the signal, with c at 0.02 at -1, 0.16 where it opens and 0.55 at 1. Low, the panel is clean and the deep rows only gain ripples round the bright shapes; at the opening the bottom rows pick up a faint sparkle; high, the grain covers the panel and the iteration turns it into a crawling mesh of streaks and speckle.
// Knob 4: Depth. -1 to 1, opening at 0.06. The iterations at the bottom row: 1 at -1, about 43 where it opens, 90 at 1; the rows above get them in proportion and the top row none. Low, the whole panel stays a smear; at the opening row 31 has about 3.5, row 68 about 11 and row 96 about 21; high, the lower rows sharpen early and the last ones run well past what the noise allows.
//
// The model. A camera sees the scene smeared by its point-spread function K, with shot noise on top. Richardson-Lucy undoes the smear with one multiplicative step, est <- est * (K * (obs / (K * est))), started at est = obs. K is symmetric, so it is its own adjoint, and the borders are mirrored to keep it so at the edge. The first steps shrink the smear, the next bring points and thin rings back, and the rest raise the noise into speckle and put ripples round bright points. K is an anisotropic Gaussian, a motion-blur streak. Its long axis is 1.1 to 1.95 times its short one, breathing on sines of 37 and 23.7 s and held under 2.5 cells, and it turns with 2 pi t / 170 s plus a wobble of up to 1.1 rad, so it goes round about five times in 900 s. Red, green and blue are blurred by their own widths, 1.25, 1 and 0.8 times, and each is deconvolved alone, so the soft rows have red fringes along the streak and the sharp rows pull the colours back into register. K reaches 6 cells, and 0.06 is taken from every weight so that its feet go smoothly to zero. The noise is a Gaussian whose variance follows the signal, new in every cell and eased in time by an AR(1) with a time constant of 0.45 s so that it breathes and does not flicker at 30 fps; most of it is shared by the three channels (weights 0.93 and 0.37), so the grain is mostly grey.
// The stack. Twelve levels, at 0, 1/48, 2/48, 3/48, 4/48, 6/48, 8/48, 12/48, 16/48, 24/48, 32/48 and 1 of Depth iterations; a count between two whole ones is the mix of the two estimates. Level 0 is the live observation. The others come from a run of the iteration on a frozen copy of the observation, a few steps a frame (about 3.4 at the opening, fewer when K is wide, so that a frame always costs about the same), each level taken as the run passes its count. When the run ends, its stack is cross-faded in over the time the run took, 0.4 s at the opening and about 2 s at the slowest settings, and the next run starts from the observation of that moment. So the deep rows show the scene up to 0.6 s old at the opening and a few seconds at the slowest settings. Row j of the 64 grid rows shows level 11 (j / 63)^0.72, a blend of the two nearest; the exponent below 1 brings the sharper levels up the panel, so the lower two thirds are mostly sharp.
// What is drawn. The scene lives on a grid of 32 x 64 cells, drawn up to 64 x 128 by bilinear interpolation, so a line is never thinner than about three LEDs. A faint field of 22 small points, at least 6.8 cells apart, shows the blur and the sharpening everywhere: soft round glows at the top, small crisp dots at the bottom. Over it are five brighter points, four close pairs 2.5 to 3 cells apart and a triad on a circle of radius 2.2 cells, each turning about its middle, two thin rings of radius 4.6 and 7.2 cells, two short bars, one arc, and five big dim haze blobs of slate, plum, teal, magenta and amber. Each wanders on two sines in each direction with periods between 47 and 480 s, and all but the faint points fade in and out on sines of 57 to 330 s, with a breathing of 30 per cent over 31 to 83 s on top, so things come and go and the picture never comes back. The light is summed in a linear scale, tone-mapped by 1 - exp(-2 m) on the brightest channel so that hue is kept, taken through a square root, and has its chroma divided by 1.62 before it is sent, the panel putting it back. In the first second the stack is still being built, so the panel opens soft and is pulled into focus from the bottom up.
//
// Where it leaves the maths. The noise is Gaussian where a camera's is Poisson, with the same rule that variance follows the signal. The grid is 2 LEDs a cell and not the LED. The correction factor is raised to 1.5 and kept between 0.25 and 3 before it is multiplied in, which is about 1.5 times quicker a step and allows no tenfold jumps, so Depth steps here do the work of about 1.5 times as many plain ones. The stack is not n steps from the observation of this frame but from one up to a second old, and a level is cross-faded between two such runs. Counts between whole numbers are mixed and not iterated. A run uses the PSF of the frame it started in and the live observation that of the present one.

const W = 64, H = 128;
const GW = 32, GH = 64;                    // the grid the maths runs on, one cell for 2 x 2 LEDs
const PAD = 6, SW = GW + 2 * PAD, SHH = GH + 2 * PAD, PLANE = SW * SHH;
const TP = 3 * PLANE;
const { floor, ceil, abs, exp, sin, cos, sqrt, atan2, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const KL = 12;                                         // levels of the stack
const FR = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48]; // iteration counts at 48, scaled by Depth
const BUDGET = 160, RMAX = 6;                          // what a frame spends on RL iterations, in taps
const RK = 6;                                          // PSF reach in cells
const MAXT = 60;
const THR = 0.06;                                       // the feet cut off the PSF
const EPS = 1e-4, FLOOR = 1e-4, EMAX = 60, OBSMIN = 1e-3;
const CHAN = [1.25, 1.0, 0.8];                         // PSF width of R, G, B
const E0 = 0.03;
const GAIN = 2.0;
const PRE = 1 / 1.62;
const CAP = 236;

// ---- a small generator of its own, so that the scene is the same every time it opens ----
function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- hue turned by YIQ rotation, brightness kept ---------------------------------
const hm = new Float32Array(9);
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  hm[0] = a + 0.956 * ri0 + 0.621 * rq0; hm[1] = b + 0.956 * ri1 + 0.621 * rq1; hm[2] = d + 0.956 * ri2 + 0.621 * rq2;
  hm[3] = a - 0.272 * ri0 - 0.647 * rq0; hm[4] = b - 0.272 * ri1 - 0.647 * rq1; hm[5] = d - 0.272 * ri2 - 0.647 * rq2;
  hm[6] = a - 1.106 * ri0 + 1.703 * rq0; hm[7] = b - 1.106 * ri1 + 1.703 * rq1; hm[8] = d - 1.106 * ri2 + 1.703 * rq2;
}

// the object colours as they should look on the panel
const PAL = [
  [255, 232, 196],   // warm white
  [40, 200, 190],    // teal
  [255, 154, 40],    // amber
  [224, 56, 168],    // magenta
  [70, 110, 200],    // slate blue, for the haze
  [150, 70, 160],    // plum, for the haze
];
const GROUND = [30, 34, 44];

// ---- the scene --------------------------------------------------------------------
// kind 0 point, 1 pair of points, 2 triad of points, 3 ring, 4 haze, 5 bar, 7 arc
function makeObjects(rnd) {
  const R = (a, b) => a + (b - a) * rnd();
  const objs = [];
  const mk = (kind, col, o) => {
    const ob = {
      kind, col, col2: col,
      cx: R(6, 26), cy: R(4, 60), ax: R(7, 12.5), ay: R(13, 26),
      px1: R(90, 210), px2: R(47, 110), py1: R(170, 480), py2: R(83, 200),
      fx1: R(0, TAU), fx2: R(0, TAU), fy1: R(0, TAU), fy2: R(0, TAU),
      pa: R(120, 330), pb: R(57, 160), fa: R(0, TAU), fb: R(0, TAU), off: R(0.15, 0.45),
      pg: R(31, 83), fg: R(0, TAU),
      amp: 1, size: 0.55, asp: 1, span: 2, rot: R(0, TAU), prot: R(90, 260), pasp: R(40, 120), fasp: R(0, TAU),
      sp0: 2.4, psp: R(37, 91), fsp: R(0, TAU), rep: 1, len: 3,
      x: 0, y: 0, gain: 0, th: 0, a: 0, asp2: 1, sp: 2.4, k2: 0.5,
    };
    Object.assign(ob, o);
    ob.k2 = 0.5 / (ob.size * ob.size);
    objs.push(ob);
  };
  // a faint field of small points spread over the whole panel, so that the blur and the
  // sharpening show everywhere and not only where a bigger shape happens to be
  const stars = [];
  for (let tries = 0; tries < 4000 && stars.length < 22; tries++) {
    const x = R(1, GW - 1), y = R(1, GH - 1);
    let ok = true;
    for (let j = 0; j < stars.length; j++) {
      const dx = stars[j][0] - x, dy = stars[j][1] - y;
      if (dx * dx + dy * dy < 6.8 * 6.8) { ok = false; break; }
    }
    if (ok) stars.push([x, y]);
  }
  const sc = [0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0];
  for (let j = 0; j < stars.length; j++)
    mk(0, sc[j % sc.length], { amp: R(0.34, 0.62), size: 0.68, cx: stars[j][0], cy: stars[j][1], ax: R(1.5, 3.2), ay: R(1.5, 3.2), off: 3 });
  // single points, of different brightness and hue
  mk(0, 0, { amp: 3.4, size: 0.66, cy: 12, ay: 9 });
  mk(0, 2, { amp: 3.0, size: 0.66, cy: 54, ay: 8 });
  mk(0, 1, { amp: 2.8, size: 0.66, cy: 38, ay: 12 });
  mk(0, 2, { amp: 2.6, size: 0.66, cy: 24, ay: 10 });
  mk(0, 3, { amp: 2.6, size: 0.66, cy: 44, ay: 12 });
  // close pairs of points: one blur, then two
  mk(1, 0, { col2: 2, amp: 2.8, size: 0.62, sp0: 2.7, cy: 20, ay: 12, prot: 61 });
  mk(1, 1, { col2: 3, amp: 2.6, size: 0.62, sp0: 2.5, cy: 47, ay: 11, prot: 83 });
  mk(1, 0, { col2: 1, amp: 2.6, size: 0.62, sp0: 3.0, cy: 33, ay: 16, prot: 109 });
  mk(2, 2, { col2: 3, amp: 2.4, size: 0.62, sp0: 2.2, cy: 24, ay: 14, prot: 71 });
  mk(1, 1, { col2: 0, amp: 2.6, size: 0.62, sp0: 2.8, cy: 56, ay: 8, prot: 97 });
  // two thin rings, one in the upper part of the panel and one in the lower
  mk(3, 1, { amp: 1.8, size: 0.5, a: 4.6, asp: 0.95, ax: 6.5, cx: 14, ay: 8, cy: 16, rep: 1, off: 0.7 });
  mk(3, 3, { amp: 1.6, size: 0.5, a: 7.2, asp: 0.9, ax: 5, cx: 17, ay: 8, cy: 49, rep: 1, off: 0.7 });
  // short bars
  mk(5, 2, { amp: 1.9, len: 3.4, cy: 31, ay: 8 });
  mk(5, 1, { amp: 1.8, len: 2.8, cy: 58, ay: 4 });
  // an arc
  mk(7, 0, { amp: 1.7, a: 5.4, span: 1.7, cy: 33, ay: 7, rep: 1 });
  // haze
  mk(4, 4, { amp: 0.16, size: 7.5, ay: 20, ax: 9, cy: 34, off: 0.8, pa: 400 });
  mk(4, 5, { amp: 0.14, size: 6.5, ay: 20, ax: 10, cy: 20, off: 0.8, pa: 400 });
  mk(4, 1, { amp: 0.10, size: 8.0, ay: 18, ax: 10, cy: 48, off: 0.8, pa: 400 });
  mk(4, 3, { amp: 0.08, size: 7.0, ay: 18, ax: 11, cy: 58, off: 0.8, pa: 400 });
  mk(4, 2, { amp: 0.07, size: 7.0, ay: 18, ax: 11, cy: 8, off: 0.8, pa: 400 });
  return objs;
}

function sceneAt(st, t) {
  const objs = st.objs;
  for (let i = 0; i < objs.length; i++) {
    const o = objs[i];
    o.x = o.cx + o.ax * (0.72 * sin(TAU * t / o.px1 + o.fx1) + 0.28 * sin(TAU * t / o.px2 + o.fx2));
    o.y = o.cy + o.ay * (0.72 * sin(TAU * t / o.py1 + o.fy1) + 0.28 * sin(TAU * t / o.py2 + o.fy2));
    const pres = sst(-0.1, 0.5, 0.6 * sin(TAU * t / o.pa + o.fa) + 0.4 * sin(TAU * t / o.pb + o.fb) + o.off);
    o.gain = o.amp * (0.7 + 0.3 * sin(TAU * t / o.pg + o.fg)) * pres;
    o.th = o.rot + TAU * t / o.prot;
    o.asp2 = 0.85 + 0.15 * sin(TAU * t / o.pasp + o.fasp);
    o.sp = o.sp0 * (1 + 0.2 * sin(TAU * t / o.psp + o.fsp));
  }
}

// the colour of each palette entry in the scene's own light, after the hue knob
const pal = new Float32Array(PAL.length * 3);
const gnd = new Float32Array(3);
function setPalette(hue) {
  setHue(hue);
  for (let k = 0; k < PAL.length; k++) {
    const r = PAL[k][0] / 255, g = PAL[k][1] / 255, b = PAL[k][2] / 255;
    for (let c = 0; c < 3; c++) {
      const v = cl(hm[3 * c] * r + hm[3 * c + 1] * g + hm[3 * c + 2] * b, 0, 1);
      pal[3 * k + c] = v * v;
    }
  }
  // the ground follows the hue by a third of the way, so that it stays graphite
  setHue(hue * 0.33);
  const r = GROUND[0] / 255, g = GROUND[1] / 255, b = GROUND[2] / 255;
  for (let c = 0; c < 3; c++) {
    const v = cl(hm[3 * c] * r + hm[3 * c + 1] * g + hm[3 * c + 2] * b, 0, 1);
    gnd[c] = v * v;
  }
}

function put(X, p, cr, cg, cb, v) {
  X[p] += cr * v; X[p + PLANE] += cg * v; X[p + 2 * PLANE] += cb * v;
}

const tabx = new Float32Array(64), taby = new Float32Array(96);

// a Gaussian point of peak g, width k = 1 / (2 s^2)
function blob(X, x, y, s, k, g, cr, cg, cb) {
  const rr = ceil(3 * s);
  const x0 = max(0, floor(x) - rr), x1 = min(GW - 1, ceil(x) + rr);
  const y0 = max(0, floor(y) - rr), y1 = min(GH - 1, ceil(y) + rr);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx - x;
      put(X, (yy + PAD) * SW + xx + PAD, cr, cg, cb, g * exp(-k * (dx * dx + dy * dy)));
    }
  }
}

// a line from l0 to l1 along (cs, sn) out of (x, y), with round ends
function seg(X, x, y, cs, sn, l0, l1, s, k, g, cr, cg, cb) {
  const ex = max(abs(l0), abs(l1)) + 3 * s;
  const x0 = max(0, floor(x - ex)), x1 = min(GW - 1, ceil(x + ex));
  const y0 = max(0, floor(y - ex)), y1 = min(GH - 1, ceil(y + ex));
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx - x;
      const u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
      const du = u < l0 ? l0 - u : u > l1 ? u - l1 : 0;
      const e = du * du + v * v;
      if (e > 9 * s * s) continue;
      put(X, (yy + PAD) * SW + xx + PAD, cr, cg, cb, g * exp(-k * e));
    }
  }
}

// a ring of radii a and b turned by th; with half > 0 only the part within half of angle 0
function ring(X, x, y, a, b, th, half, s, k, g, cr, cg, cb) {
  const cs = cos(th), sn = sin(th), rm = sqrt(a * b), rr = ceil(max(a, b) + 3 * s);
  const x0 = max(0, floor(x) - rr), x1 = min(GW - 1, ceil(x) + rr);
  const y0 = max(0, floor(y) - rr), y1 = min(GH - 1, ceil(y) + rr);
  const lim = 3 * s;
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx - x;
      const u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
      const d = (sqrt((u * u) / (a * a) + (v * v) / (b * b)) - 1) * rm;
      if (d > lim || d < -lim) continue;
      let w = exp(-k * d * d);
      if (half > 0) w *= 1 - sst(half - 0.5, half, abs(atan2(v, u)));
      put(X, (yy + PAD) * SW + xx + PAD, cr, cg, cb, g * w);
    }
  }
}

function renderScene(st) {
  const X = st.X;
  for (let c = 0; c < 3; c++) X.fill(gnd[c], c * PLANE, (c + 1) * PLANE);
  const objs = st.objs;
  for (let i = 0; i < objs.length; i++) {
    const o = objs[i];
    const g = o.gain;
    if (g < 0.01) continue;
    const a0 = 3 * o.col, a1 = 3 * o.col2;
    const cr = pal[a0], cg = pal[a0 + 1], cb = pal[a0 + 2];
    const dr = pal[a1], dg = pal[a1 + 1], db = pal[a1 + 2];
    const s = o.size, k = o.k2, th = o.th, cs = cos(th), sn = sin(th);
    switch (o.kind) {
      case 0:
        blob(X, o.x, o.y, s, k, g, cr, cg, cb);
        break;
      case 1: {
        const h = 0.5 * o.sp;
        blob(X, o.x - h * cs, o.y - h * sn, s, k, g, cr, cg, cb);
        blob(X, o.x + h * cs, o.y + h * sn, s, k, g * 0.85, dr, dg, db);
        break;
      }
      case 2: {
        const r = o.sp;
        blob(X, o.x + r * cs, o.y + r * sn, s, k, g, cr, cg, cb);
        blob(X, o.x + r * cos(th + 2.094), o.y + r * sin(th + 2.094), s, k, g * 0.85, dr, dg, db);
        blob(X, o.x + r * cos(th + 4.189), o.y + r * sin(th + 4.189), s, k, g * 0.7, cr, cg, cb);
        break;
      }
      case 3:
        for (let j = 0; j < o.rep; j++) {
          const a = o.a + j * o.sp;
          ring(X, o.x, o.y, a, a * o.asp * o.asp2, th, 0, s, k, g * (j ? 0.8 : 1), j ? dr : cr, j ? dg : cg, j ? db : cb);
        }
        break;
      case 4: {
        const sz = o.size, kk = 0.5 / (sz * sz), rr = ceil(2.6 * sz);
        const x0 = max(0, floor(o.x) - rr), x1 = min(GW - 1, ceil(o.x) + rr);
        const y0 = max(0, floor(o.y) - rr), y1 = min(GH - 1, ceil(o.y) + rr);
        for (let x = x0; x <= x1; x++) tabx[x - x0] = exp(-kk * (x - o.x) * (x - o.x));
        for (let y = y0; y <= y1; y++) taby[y - y0] = g * exp(-kk * (y - o.y) * (y - o.y));
        for (let y = y0; y <= y1; y++) {
          const ty = taby[y - y0];
          let p = (y + PAD) * SW + x0 + PAD;
          for (let x = x0; x <= x1; x++, p++) put(X, p, cr, cg, cb, ty * tabx[x - x0]);
        }
        break;
      }
      case 5:
        seg(X, o.x, o.y, cs, sn, -o.len, o.len, s, k, g, cr, cg, cb);
        break;
      default:
        for (let j = 0; j < o.rep; j++) {
          const a = o.a + j * o.sp;
          ring(X, o.x, o.y, a, a, th, 0.5 * o.span, s, k, g * (j ? 0.8 : 1), j ? dr : cr, j ? dg : cg, j ? db : cb);
        }
    }
  }
}

// ---- padding and the PSF -------------------------------------------------------------
function padPlane(a, o) {
  for (let y = 0; y < GH; y++) {
    const r = o + (y + PAD) * SW + PAD;
    for (let k = 1; k <= PAD; k++) {
      a[r - k] = a[r + k - 1];
      a[r + GW - 1 + k] = a[r + GW - k];
    }
  }
  for (let k = 1; k <= PAD; k++) {
    a.copyWithin(o + (PAD - k) * SW, o + (PAD + k - 1) * SW, o + (PAD + k) * SW);
    a.copyWithin(o + (PAD + GH - 1 + k) * SW, o + (PAD + GH - k) * SW, o + (PAD + GH - k + 1) * SW);
  }
}

function makeKernel() {
  return { off: new Int32Array(MAXT), w: new Float32Array(MAXT), n: 0, wc: 1 };
}
const tapw = new Float32Array((2 * RK + 1) * (2 * RK + 1));
// An elliptical Gaussian of axes sa (along th) and sb, held as the centre and the
// half of the taps: the kernel is even, so a tap and its mirror share one weight.
function buildKernel(k, sa, sb, th) {
  const cs = cos(th), sn = sin(th);
  const ia = 0.5 / (sa * sa), ib = 0.5 / (sb * sb);
  let kept = 0, i = 0;
  // the Gaussian with its feet cut off: THR is taken from every weight, so the edge of
  // the kernel goes to zero and the transfer function has no ripple to amplify
  for (let dy = -RK; dy <= RK; dy++)
    for (let dx = -RK; dx <= RK; dx++, i++) {
      const u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
      const w = exp(-(u * u * ia + v * v * ib)) - THR;
      const q = w > 0 ? w : 0;
      tapw[i] = q;
      kept += q;
    }
  const norm = 1 / kept;
  let n = 0;
  i = 0;
  for (let dy = -RK; dy <= RK; dy++)
    for (let dx = -RK; dx <= RK; dx++, i++) {
      const w = tapw[i];
      if (w <= 0) continue;
      if (dx === 0 && dy === 0) k.wc = w * norm;
      else if (dy > 0 || (dy === 0 && dx > 0)) {
        if (n < MAXT) { k.off[n] = dy * SW + dx; k.w[n] = w * norm; n++; }
      }
    }
  k.n = n;
}
function copyKernel(d, s) {
  d.off.set(s.off); d.w.set(s.w); d.n = s.n; d.wc = s.wc;
}

const S0 = PAD * SW + PAD, S1 = (PAD + GH - 1) * SW + PAD + GW;   // the interior, rows run together

// dst = kernel * src over the interior of one plane (o is where the plane starts). The
// loops run over taps on the outside and cells on the inside, four taps at a time.
function conv(src, dst, o, k) {
  const n = k.n, off = k.off, kw = k.w, wc = k.wc;
  const a = o + S0, e = o + S1;
  for (let p = a; p < e; p++) dst[p] = wc * src[p];
  let t = 0;
  for (; t + 3 < n; t += 4) {
    const q0 = off[t], q1 = off[t + 1], q2 = off[t + 2], q3 = off[t + 3];
    const w0 = kw[t], w1 = kw[t + 1], w2 = kw[t + 2], w3 = kw[t + 3];
    for (let p = a; p < e; p++)
      dst[p] += w0 * (src[p + q0] + src[p - q0]) + w1 * (src[p + q1] + src[p - q1]) + w2 * (src[p + q2] + src[p - q2]) + w3 * (src[p + q3] + src[p - q3]);
  }
  for (; t < n; t++) {
    const q = off[t], w = kw[t];
    for (let p = a; p < e; p++) dst[p] += w * (src[p + q] + src[p - q]);
  }
}

// one Richardson-Lucy step on one plane: est <- est * (K * (obs / (K * est)))
function rlStep(est, obs, R, T, o, k) {
  conv(est, T, o, k);
  const a = o + S0, e = o + S1;
  for (let p = a; p < e; p++) R[p] = obs[p] / (T[p] + EPS);
  padPlane(R, o);
  conv(R, T, o, k);
  for (let p = a; p < e; p++) {
    let c = T[p];
    c = c < 0.25 ? 0.25 : c > 3 ? 3 : c;
    const v = est[p] * c * sqrt(c);
    est[p] = v < FLOOR ? FLOOR : v;
  }
  padPlane(est, o);
}

// ---- noise ------------------------------------------------------------------------------
const NT = 1 << 16;
const normals = new Float32Array(NT);
function fillNormals(rnd) {
  for (let i = 0; i < NT; i += 2) {
    const u = rnd() + 1e-9, v = rnd();
    const r = sqrt(-2 * Math.log(u));
    normals[i] = r * cos(TAU * v);
    normals[i + 1] = r * sin(TAU * v);
  }
}

// ---- state ----------------------------------------------------------------------------------
function newStack() { return new Float32Array(KL * TP); }

function initState(kv) {
  const rnd = mulberry(318001);
  fillNormals(rnd);
  const st = {
    rnd,
    t: 40,
    ks: [kv[0], kv[1], kv[2], kv[3]],
    objs: makeObjects(rnd),
    X: new Float32Array(TP),
    obs: new Float32Array(TP),
    obsC: new Float32Array(TP),
    est: new Float32Array(TP),
    prevE: new Float32Array(TP),
    R: new Float32Array(TP),
    T: new Float32Array(TP),
    ker: [makeKernel(), makeKernel(), makeKernel()],
    kerC: [makeKernel(), makeKernel(), makeKernel()],
    zn: new Float32Array(4 * GW * GH),
    seed: 2463534242,
    sp: newStack(), sc: newStack(), sw: newStack(),
    nk: new Float32Array(KL),
    ch: { i: 0, next: KL, active: false, frames: 0 },
    since: 0, fadeLen: 0.3, w: 1, acc: 0,
    cm: new Float32Array(3 * GW * GH),
    up: new Float32Array(GH * W * 3),
    hx0: new Int32Array(W), hx1: new Int32Array(W), hfx: new Float32Array(W),
    vy0: new Int32Array(H), vy1: new Int32Array(H), vfy: new Float32Array(H),
    ready: false,
  };
  for (let i = 0; i < st.zn.length; i++) {
    let x = st.seed;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    st.seed = x;
    st.zn[i] = normals[x >>> 16];
  }
  for (let X = 0; X < W; X++) {
    const g = cl((X + 0.5) / 2 - 0.5, 0, GW - 1);
    const i0 = min(floor(g), GW - 2);
    st.hx0[X] = i0; st.hx1[X] = i0 + 1; st.hfx[X] = g - i0;
  }
  for (let Y = 0; Y < H; Y++) {
    const g = cl((Y + 0.5) / 2 - 0.5, 0, GH - 1);
    const i0 = min(floor(g), GH - 2);
    st.vy0[Y] = i0; st.vy1[Y] = i0 + 1; st.vfy[Y] = g - i0;
  }
  return st;
}

const depthN = (k) => 1 + 89 * Math.pow(cl((k + 1) * 0.5, 0, 1), 1.2);
const noiseC = (k) => 0.02 + 0.53 * Math.pow(cl((k + 1) * 0.5, 0, 1), 1.92);

// the observation: the scene blurred by each channel's PSF, with shot noise on it
function makeObs(st, d) {
  const ks = st.ks, t = st.t;
  const sb = min(0.45 * ks[1], 1.35);
  const th = TAU * t / 170 + 0.7 * sin(TAU * t / 53 + 1.1) + 0.4 * sin(TAU * t / 31 + 2.0);
  const q = cl(1.5 + 0.35 * sin(TAU * t / 37 + 0.5) + 0.18 * sin(TAU * t / 23.7 + 2.7), 1.1, 1.95);
  for (let c = 0; c < 3; c++) {
    const s1 = sb * CHAN[c];
    buildKernel(st.ker[c], min(s1 * q, 2.5), s1, th);
  }
  renderScene(st);
  const X = st.X, O = st.obs;
  for (let c = 0; c < 3; c++) padPlane(X, c * PLANE);
  for (let c = 0; c < 3; c++) conv(X, O, c * PLANE, st.ker[c]);
  // the noise, an AR(1) per cell so that the grain breathes
  const rho = exp(-d / 0.45), sg = sqrt(1 - rho * rho);
  const zn = st.zn;
  let seed = st.seed;
  for (let i = 0; i < zn.length; i++) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    zn[i] = rho * zn[i] + sg * normals[seed >>> 16];
  }
  st.seed = seed;
  const amp = noiseC(ks[2]);
  const N1 = GW * GH;
  for (let c = 0; c < 3; c++) {
    const o = c * PLANE;
    for (let y = 0; y < GH; y++) {
      let p = o + (y + PAD) * SW + PAD, z = y * GW;
      for (let x = 0; x < GW; x++, p++, z++) {
        const b = O[p];
        const e = 0.93 * zn[z] + 0.37 * zn[(c + 1) * N1 + z];
        const v = b + amp * sqrt(E0 * b) * e;
        O[p] = v < OBSMIN ? OBSMIN : v;
      }
    }
  }
}

// ---- the chain: one Richardson-Lucy run, a few steps a frame -------------------------------------
function startChain(st) {
  const ch = st.ch;
  st.obsC.set(st.obs);
  for (let c = 0; c < 3; c++) {
    padPlane(st.obsC, c * PLANE);
    copyKernel(st.kerC[c], st.ker[c]);
  }
  st.est.set(st.obsC);
  const N = depthN(st.ks[3]);
  for (let k = 0; k < KL; k++) st.nk[k] = N * FR[k] / 48;
  ch.i = 0; ch.next = 1; ch.active = true; ch.frames = 0;
}

// returns true when the last level is in
function stepChain(st) {
  const ch = st.ch, nk = st.nk;
  const i = ch.i + 1;
  const crossing = ch.next < KL && nk[ch.next] <= i + 1e-6;
  if (crossing) st.prevE.set(st.est);
  for (let c = 0; c < 3; c++) rlStep(st.est, st.obsC, st.R, st.T, c * PLANE, st.kerC[c]);
  ch.i = i;
  while (ch.next < KL && nk[ch.next] <= i + 1e-6) {
    const a = cl(nk[ch.next] - (i - 1), 0, 1), b = 1 - a;
    const w = st.sw, base = ch.next * TP, e = st.est, pe = st.prevE;
    for (let j = 0; j < TP; j++) w[base + j] = pe[j] * b + e[j] * a;
    ch.next++;
  }
  return ch.next >= KL;
}

function finishChain(st) {
  const old = st.sp;
  st.sp = st.sc; st.sc = st.sw; st.sw = old;
  st.fadeLen = max(0.2, st.ch.frames / 30);
  st.since = 0;
  st.ch.active = false;
}

// ---- the picture: row y of the panel shows the stack at level kappa(y) ---------------------------------
function kappa(j) {
  const s = j / (GH - 1);
  return (KL - 1) * Math.pow(s, 0.72);
}

function compose(st) {
  const w = st.w, wi = 1 - w;
  const sp = st.sp, sc = st.sc, obs = st.obs, cm = st.cm;
  for (let j = 0; j < GH; j++) {
    const kp = kappa(j);
    const k0 = min(floor(kp), KL - 1), f = kp - k0, k1 = min(k0 + 1, KL - 1);
    for (let c = 0; c < 3; c++) {
      const o = c * PLANE + (j + PAD) * SW + PAD;
      const b0 = k0 * TP + o, b1 = k1 * TP + o;
      const out = c * GW * GH + j * GW;
      for (let x = 0; x < GW; x++) {
        const v0 = k0 === 0 ? obs[o + x] : wi * sp[b0 + x] + w * sc[b0 + x];
        const v1 = f > 0 ? wi * sp[b1 + x] + w * sc[b1 + x] : 0;
        cm[out + x] = v0 * (1 - f) + v1 * f;
      }
    }
  }
  // tone, gamma and the panel's own saturation, per cell
  const N = GW * GH;
  for (let i = 0; i < N; i++) {
    let r = cm[i], g = cm[N + i], b = cm[2 * N + i];
    const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (m > 1e-6) {
      const s = (1 - exp(-GAIN * m)) / m;
      r *= s; g *= s; b *= s;
    }
    r = sqrt(r); g = sqrt(g); b = sqrt(b);
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    r = y + (r - y) * PRE; g = y + (g - y) * PRE; b = y + (b - y) * PRE;
    cm[i] = r * 255; cm[N + i] = g * 255; cm[2 * N + i] = b * 255;
  }
}

// ---- hooks ------------------------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k0 = cl(kv[0], 0, 1), k1 = cl(kv[1], 0.5, 3), k2 = cl(kv[2], -1, 1), k3 = cl(kv[3], -1, 1);
  let st = params.st;
  const first = !st;
  if (first) {
    st = params.st = initState([k0, k1, k2, k3]);
  }
  const d = first ? 1 / 30 : cl(dt || 0, 0, 0.1);
  const sm = (tau) => 1 - exp(-d / tau);
  if (!first) {
    st.ks[0] = k0;
    st.ks[1] += (k1 - st.ks[1]) * sm(0.25);
    st.ks[2] += (k2 - st.ks[2]) * sm(0.25);
    st.ks[3] += (k3 - st.ks[3]) * sm(0.3);
  }
  st.t += d;
  setPalette(st.ks[0]);
  sceneAt(st, st.t);
  makeObs(st, d);
  if (first) {
    // The stack opens as the observation itself at every level. The first chain then sharpens it
    // from the bottom of the panel up in a few tenths of a second, as if the lens were pulled into focus.
    for (let k = 1; k < KL; k++) {
      st.sp.set(st.obs, k * TP);
      st.sc.set(st.obs, k * TP);
    }
    st.sc.set(st.obs, 0);
    st.sp.set(st.obs, 0);
    st.since = 1; st.fadeLen = 0.2; st.w = 1;
  } else {
    st.since += d;
    // a frame spends about the same whatever the PSF: a wide one means fewer steps a frame
    const cost = st.ker[0].n + st.ker[1].n + st.ker[2].n + 15;
    st.acc += min(RMAX, BUDGET / cost);
    let n = floor(st.acc);
    st.acc -= n;
    const per = 1 / max(n, 1);
    while (n > 0) {
      if (!st.ch.active) startChain(st);
      st.ch.frames += per;
      if (stepChain(st)) {
        finishChain(st);
        break;                      // a run that ends this frame leaves the next one for the next frame
      }
      n--;
    }
    st.w = sst(0, 1, st.since / st.fadeLen);
  }
  compose(st);
  st.ready = true;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const cm = st.cm, up = st.up, N = GW * GH;
  const hx0 = st.hx0, hx1 = st.hx1, hfx = st.hfx;
  // across: every grid row to 64 LEDs
  for (let j = 0; j < GH; j++) {
    for (let X = 0; X < W; X++) {
      const a = hx0[X], b = hx1[X], f = hfx[X];
      const o = (j * W + X) * 3;
      up[o] = cm[j * GW + a] * (1 - f) + cm[j * GW + b] * f;
      up[o + 1] = cm[N + j * GW + a] * (1 - f) + cm[N + j * GW + b] * f;
      up[o + 2] = cm[2 * N + j * GW + a] * (1 - f) + cm[2 * N + j * GW + b] * f;
    }
  }
  // down: two grid rows to each LED row
  for (let Y = 0; Y < H; Y++) {
    const a = st.vy0[Y] * W * 3, b = st.vy1[Y] * W * 3, f = st.vfy[Y];
    for (let X = 0; X < W; X++) {
      const o = X * 3;
      let r = up[a + o] * (1 - f) + up[b + o] * f;
      let g = up[a + o + 1] * (1 - f) + up[b + o + 1] * f;
      let bl = up[a + o + 2] * (1 - f) + up[b + o + 2] * f;
      const m = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
      if (m > CAP) { const s = CAP / m; r *= s; g *= s; bl *= s; }
      display.setPixel(X, Y, (r + 0.5) | 0, (g + 0.5) | 0, (bl + 0.5) | 0);
    }
  }
}
