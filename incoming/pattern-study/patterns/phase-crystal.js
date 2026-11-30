// ===== Patternflow pattern =====
// Title:   Phase Crystal
// Family:  phasefieldcrystal
// Idea:    One smooth density field obeying the phase-field-crystal equation runs on the panel as a torus, and its triangular lattices of glowing beads grow as grains of random orientation, meet in grain boundaries made of dislocations, a bead with five neighbours beside one with seven, that creep and anneal, and are melted back to liquid by wandering heat and re-seeded, each grain tinted by the direction its lattice points.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: phase-field-crystal model (Ken Elder, Mark Katakowski, Mikko Haataja and Martin Grant, Physical Review Letters 2002; Ken Elder and Martin Grant, Physical Review E 2004), a conserved Swift-Hohenberg equation (Jack Swift and Pierre Hohenberg, 1977), stepped semi-implicitly in Fourier space, all from memory, pattern round 295
// Round:   297
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Cooling=0..4, Density=-1..1, Grains=-1..1
//
// Knob 1: Hue. Turns the colour of every grain round the wheel, a whole turn from 0 to 1 and a further fifth of a turn of slow drift on its own. A grain's colour is the direction its lattice points, one turn of the palette for 60 degrees, so neighbours that disagree differ in hue. At the opening value 0 the palette runs violet, blue, cyan, mint, cream, peach, pink, magenta; at 0.5 every grain is on the opposite side of the wheel.
// Knob 2: Cooling. How far below its melting point the liquid is held, the model's epsilon in r = -epsilon: 0.45 at 0, 0.65 at the opening value 2, 0.85 at 4, and a little more when the density is high (0.9 times the density's excess over 0.30), with heat that wanders by 0.07 either way. A shallow quench grows low, dim beads and leaves wide liquid between the grains; a deep one grows tall bright beads, heals the boundaries fast and tears more of them into short bright dashes.
// Knob 3: Density. The mean density of the field, which the beads are the peaks of, taken as -0.39 at -1, -0.30 at the opening value 0 and -0.18 at 1 (the equation is the same under psi to -psi, so this is the 0.39, 0.30 and 0.18 of its usual form). At -1 the beads are sparse islands in dark liquid, at 0 they fill the panel in round triangular lattices, at 1 they stretch into dashes and short stripes. It drifts by 0.03 on its own.
// Knob 4: Grains. How often a new crystal nucleates, as a factor exp(1.1 K4): 0.33 at -1, 1.07 at the opening value 0.06, 3.0 at 1. It sets how many grains the panel starts with (4, 11 and 28), the rate of new seeds (0.25 times the factor a second, up to five times that while the panel is mostly liquid), the size of each seed (smaller the higher it is), the grains dropped into each melted patch, the wait between melts, and the noise that shakes the liquid (none up to -0.35, 0.016 at 1).

const W = 64, H = 128, N = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, pow, atan2, random } = Math;
const TAU = 6.283185307179586;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The grid: one cell is one LED, 0.8 model units wide (the usual pi/4), so the lattice constant 4 pi / sqrt(3) = 7.26 units is 9.07 LEDs.
const STAB = 1.5; // a term STAB * psi taken implicitly on the left and explicitly on the right: it cancels at a steady state and keeps the step stable
const DX = 0.8, DT = 0.3, RATE = 9; // model time per step, model time per second of panel time
const KX = new Float64Array(W), KY = new Float64Array(H);
for (let x = 0; x < W; x++) KX[x] = (TAU / (W * DX)) * (x < W / 2 ? x : x - W);
for (let y = 0; y < H; y++) KY[y] = (TAU / (H * DX)) * (y < H / 2 ? y : y - H);
const K2 = new Float64Array(N), LK = new Float64Array(N);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const k2 = KX[x] * KX[x] + KY[y] * KY[y];
    K2[y * W + x] = k2;
    LK[y * W + x] = (1 - k2) * (1 - k2); // (1 + laplacian)^2 in Fourier space
  }
}

// The partner of each mode is its negative wavenumber. The modes of a real field are conjugate partners; rounding would otherwise grow an imaginary part in the
// unstable band without limit, so every step puts them back in pairs.
const PAIR = new Uint16Array(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) PAIR[y * W + x] = ((H - y) % H) * W + ((W - x) % W);

// ---- a small 2D complex FFT, radix 2, in place; rows are 64 long, columns 128 ----
function mkTab(n) {
  const rev = new Uint16Array(n), c = new Float64Array(n / 2), s = new Float64Array(n / 2);
  let bits = 0;
  while (1 << bits < n) bits++;
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    rev[i] = r;
  }
  for (let i = 0; i < n / 2; i++) {
    c[i] = cos((TAU * i) / n);
    s[i] = sin((TAU * i) / n);
  }
  return { n, rev, c, s };
}
const TW = mkTab(W), TH = mkTab(H);
function fft1(re, im, off, st, T, sg) {
  const n = T.n, rev = T.rev, c = T.c, s = T.s;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      const a = off + i * st, b = off + j * st;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = c[k * step], wi = sg * s[k * step];
        const a = off + (i + k) * st, b = off + (i + k + half) * st;
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}
// sg = -1 forward (unnormalised), +1 inverse (unnormalised)
function fft2(re, im, sg) {
  for (let y = 0; y < H; y++) fft1(re, im, y * W, 1, TW, sg);
  for (let x = 0; x < W; x++) fft1(re, im, x, W, TH, sg);
}

// ---- palette: lattice direction (one turn = 60 degrees) to colour. Pale yellow, peach and cream stand where gold and orange would turn to mud on the LEDs.
const PS = [
  [0, 0.42, 0.3, 1], [0.14, 0.16, 0.45, 1], [0.28, 0.1, 0.86, 1], [0.42, 0.22, 1, 0.62], [0.53, 0.9, 1, 0.55],
  [0.64, 1, 0.62, 0.5], [0.76, 1, 0.3, 0.6], [0.88, 0.72, 0.24, 1], [1, 0.42, 0.3, 1],
];
const NP = 512;
const PAL = new Float32Array(NP * 3);
for (let i = 0; i < NP; i++) {
  const u = i / NP;
  let j = 0;
  while (j < PS.length - 2 && u > PS[j + 1][0]) j++;
  const a = PS[j], b = PS[j + 1], t = (u - a[0]) / (b[0] - a[0]);
  for (let c = 0; c < 3; c++) PAL[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * t;
}

// Slow wanders of the model's own coefficients (epsilon, then the mean density), three periods each in seconds, none dividing another.
const PER = [[53.3, 87.1, 139.7], [71.9, 113.3, 197.3]];

export function setup(params) {
  const S = {
    k: [0, 2, 0, 0.06], t: 0, warm: false, anaDone: false, macc: 0, ver: 0, anaVer: -1, ph: [],
    hr: new Float64Array(N), hi: new Float64Array(N), re: new Float64Array(N), im: new Float64Array(N), ps: new Float64Array(N),
    dr: new Float64Array(N), eps: 0.65, p0: -0.3, nu: 1, sig: 0.01,
    zr: new Float32Array(N), zi: new Float32Array(N), wt: new Float32Array(N), t1: new Float32Array(N), t2: new Float32Array(N),
    ang: new Float32Array(N), coh: new Float32Array(N), en: new Float32Array(N), gx: new Float64Array(W), gy: new Float64Array(H),
    cryst: 1, nbins: 6, wa: new Float32Array(3 * 4 * 128), lowT: 0, hs: [], big: 0,
  };
  for (let i = 0; i < 9; i++) S.ph.push(random() * TAU);
  for (let i = 0; i < 3; i++) S.hs.push({ st: 0, tm: 4 + random() * 14 + i * 7, dur: 1, cx: 0, cy: 0, vx: 0, vy: 0, sg: 10, amp: 0.6, e: 0, dropped: false });
  params.s = S;
  return S;
}
const wander = (S, g) => {
  const P = PER[g], p = S.ph;
  return 0.5 * sin((TAU * S.t) / P[0] + p[3 * g]) + 0.3 * sin((TAU * S.t) / P[1] + p[3 * g + 1]) + 0.2 * sin((TAU * S.t) / P[2] + p[3 * g + 2]);
};

// ---- the model ----
// d psi / dt = laplacian[ (r + (1 + laplacian)^2) psi + psi^3 ] + noise, r = -epsilon. The linear part is taken implicitly, the cubic and the local heat explicitly.
function step(S, dt, r, sig) {
  const re = S.re, im = S.im, ps = S.ps, dr = S.dr, hr = S.hr, hi = S.hi;
  const sn = sig * 3.4641016 / sqrt(dt);
  let mx = 0;
  for (let i = 0; i < N; i++) {
    const p = ps[i], q = abs(p);
    if (!(q <= mx)) mx = q;
    re[i] = p * p * p + dr[i] * p + (sig > 0 ? sn * (random() - 0.5) : 0);
    im[i] = 0;
  }
  S.big = mx;
  fft2(re, im, -1);
  const iN = 1 / N;
  for (let i = 1; i < N; i++) {
    const a = dt * K2[i], den = 1 / (1 + a * (r + LK[i] + STAB)), g = 1 + a * STAB;
    hr[i] = (hr[i] * g - a * re[i] * iN) * den;
    hi[i] = (hi[i] * g - a * im[i] * iN) * den;
  }
  hr[0] = S.p0;
  hi[0] = 0;
  for (let i = 1; i < N; i++) {
    const j = PAIR[i];
    if (j > i) {
      const a = 0.5 * (hr[i] + hr[j]), b = 0.5 * (hi[i] - hi[j]);
      hr[i] = hr[j] = a;
      hi[i] = b;
      hi[j] = -b;
    } else if (j === i) hi[i] = 0;
  }
  re.set(hr);
  im.set(hi);
  fft2(re, im, 1);
  for (let i = 0; i < N; i++) ps[i] = re[i];
  S.ver++;
}
function toHat(S) {
  const re = S.re, im = S.im, ps = S.ps;
  S.anaVer = S.ver - 3; // the picture has just been written over: read it again at the next draw
  for (let i = 0; i < N; i++) {
    re[i] = ps[i];
    im[i] = 0;
  }
  fft2(re, im, -1);
  for (let i = 0; i < N; i++) {
    S.hr[i] = re[i] / N;
    S.hi[i] = im[i] / N;
  }
}
// A patch of triangular lattice at (cx, cy) LEDs, lattice direction th, taper radius rad LEDs, written over the field.
function seedAt(S, cx, cy, th, rad, A) {
  const ps = S.ps, R = floor(rad * 1.25) + 1, p0 = S.p0;
  const q = [];
  for (let j = 0; j < 3; j++) q.push([cos(th + (j * Math.PI) / 3), sin(th + (j * Math.PI) / 3)]);
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const d = sqrt(dx * dx + dy * dy) / rad;
      if (d > 1.2) continue;
      const w = 1 - sm(0.55, 1.2, d);
      let v = 0;
      for (let j = 0; j < 3; j++) v += cos((q[j][0] * dx + q[j][1] * dy) * DX);
      const x = (((floor(cx) + dx) % W) + W) % W, y = (((floor(cy) + dy) % H) + H) % H, i = y * W + x;
      ps[i] += w * (p0 + A * v - ps[i]);
    }
  }
}
// One-mode amplitude of the triangular phase (the density is run negative, so the beads are its peaks), capped because the cubic term flattens deep beads.
const ampOf = (eps, p0) => {
  const s = 15 * eps - 36 * p0 * p0;
  return min(0.42, 0.2 * (-3 * p0 + (s > 0 ? sqrt(s) : 0)));
};
// A seed lands turned 20 to 30 degrees from the crystal at (rx, ry): a smaller turn is healed away by its neighbours within seconds, a bigger one is as good as 30.
function dropSeed(S, x, y, rad, rx, ry) {
  if (!S.anaDone) analyse(S, true);
  const i = (((floor(ry) % H) + H) % H) * W + (((floor(rx) % W) + W) % W);
  const th = S.ang[i] / 6 + (0.35 + 0.17 * random()) * (random() < 0.5 ? -1 : 1);
  seedAt(S, x, y, th, rad, ampOf(S.eps, S.p0));
}
// The opening field: Voronoi grains of ideal lattice with random directions, run for a while so the boundaries find their own shape.
function opening(S, n0) {
  const pts = [];
  for (let i = 0; i < n0; i++) {
    let best = null, bd = -1;
    for (let c = 0; c < 12; c++) {
      const x = random() * W, y = random() * H;
      let dm = 1e9;
      for (const p of pts) {
        let ddx = abs(x - p[0]), ddy = abs(y - p[1]);
        ddx = min(ddx, W - ddx);
        ddy = min(ddy, H - ddy);
        dm = min(dm, ddx * ddx + ddy * ddy);
      }
      if (dm > bd) { bd = dm; best = [x, y, random() * Math.PI / 3]; }
    }
    pts.push(best);
  }
  const A = ampOf(S.eps, S.p0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let bi = 0, bd = 1e9, bx = 0, by = 0;
      for (let i = 0; i < n0; i++) {
        let ddx = x - pts[i][0], ddy = y - pts[i][1];
        if (ddx > W / 2) ddx -= W; else if (ddx < -W / 2) ddx += W;
        if (ddy > H / 2) ddy -= H; else if (ddy < -H / 2) ddy += H;
        const d = ddx * ddx + ddy * ddy;
        if (d < bd) { bd = d; bi = i; bx = ddx; by = ddy; }
      }
      const th = pts[bi][2];
      let v = 0;
      for (let j = 0; j < 3; j++) v += cos((cos(th + (j * Math.PI) / 3) * bx + sin(th + (j * Math.PI) / 3) * by) * DX);
      S.ps[y * W + x] = S.p0 + A * v + 0.02 * (random() - 0.5);
    }
  }
  toHat(S);
}

// ---- reading the lattice direction off the field ----
// The field is cut into 12 wedges of wave direction (15 degrees apart, each a gaussian 11 degrees wide, round the lattice's own wave number 1). Each wedge is
// transformed back to a real field, squared and smoothed over about a lattice constant: the local energy the lattice has along that direction. A triangular lattice has
// three peaks 60 degrees apart, so the energies summed with the weights exp(6 i direction) leave one complex number whose angle is the lattice direction
// (it does not care which of the six ways) and whose length against the total energy says how sure that is. Two grains in one window cancel each other there.
const NW = 12;
const WEDGE = [];
for (let n = 0; n < NW; n++) {
  const m = new Float32Array(N), ph = (n * Math.PI) / NW;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k2 = KX[x] * KX[x] + KY[y] * KY[y];
      if (k2 === 0) continue;
      const k = sqrt(k2);
      let d = (atan2(KY[y], KX[x]) - ph) % Math.PI;
      if (d > Math.PI / 2) d -= Math.PI;
      else if (d < -Math.PI / 2) d += Math.PI;
      m[y * W + x] = exp(-(d * d) / (2 * 0.19 * 0.19) - ((k - 1) * (k - 1)) / (2 * 0.3 * 0.3));
    }
  }
  WEDGE.push(m);
}
function box(a, b, w) {
  // periodic running sum, width 2w+1, along x then y: result in a (b is scratch)
  const inv = 1 / (2 * w + 1);
  for (let y = 0; y < H; y++) {
    const o = y * W;
    let s = 0;
    for (let k = -w; k <= w; k++) s += a[o + ((k + W) % W)];
    for (let x = 0; x < W; x++) {
      b[o + x] = s * inv;
      s += a[o + ((x + w + 1) % W)] - a[o + ((x - w + W) % W)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let k = -w; k <= w; k++) s += b[((k + H) % H) * W + x];
    for (let y = 0; y < H; y++) {
      a[y * W + x] = s * inv;
      s += b[((y + w + 1) % H) * W + x] - b[((y - w + H) % H) * W + x];
    }
  }
}
function analyse(S, force) {
  if (S.anaVer === S.ver || (!force && S.ver - S.anaVer < 3 && S.anaVer >= 0)) return;
  S.anaVer = S.ver;
  S.anaDone = true;
  const re = S.re, im = S.im, hr = S.hr, hi = S.hi, vr = S.zr, vi = S.zi, tt = S.wt, sq = S.t2;
  vr.fill(0);
  vi.fill(0);
  tt.fill(0);
  for (let p = 0; p < NW; p += 2) {
    const ma = WEDGE[p], mb = WEDGE[p + 1];
    for (let i = 0; i < N; i++) {
      re[i] = hr[i] * ma[i] - hi[i] * mb[i];
      im[i] = hr[i] * mb[i] + hi[i] * ma[i];
    }
    fft2(re, im, 1);
    for (let q = 0; q < 2; q++) {
      const f = q ? im : re, c6 = cos(6 * ((p + q) * Math.PI / NW)), s6 = sin(6 * ((p + q) * Math.PI / NW));
      for (let i = 0; i < N; i++) sq[i] = f[i] * f[i];
      box(sq, S.t1, 4);
      box(sq, S.t1, 4);
      for (let i = 0; i < N; i++) {
        const e = sq[i];
        vr[i] += e * c6;
        vi[i] += e * s6;
        tt[i] += e;
      }
    }
  }
  const ang = S.ang, coh = S.coh, en = S.en;
  for (let i = 0; i < N; i++) {
    ang[i] = atan2(vi[i], vr[i]);
    coh[i] = sqrt(vr[i] * vr[i] + vi[i] * vi[i]) / (tt[i] + 1e-9);
    en[i] = tt[i];
  }
}
// How much of the panel is lattice and in how many directions: a 12-bin histogram of the direction over the LEDs that are sure.
function grainStats(S) {
  const ang = S.ang, coh = S.coh;
  const hist = new Float32Array(12);
  let n = 0;
  for (let i = 0; i < N; i++) {
    if (coh[i] > 0.3 && S.en[i] > 0.08) {
      hist[floor(((ang[i] + Math.PI) / TAU) * 12) % 12]++;
      n++;
    }
  }
  let nb = 0;
  for (let b = 0; b < 12; b++) if (hist[b] > 0.04 * N) nb++;
  S.cryst = n / N;
  S.nbins = nb;
}

// ---- heat that wanders, seeds that fall ----
function newSpot(S, h, big) {
  h.cx = random() * W;
  h.cy = random() * H;
  const a = random() * TAU, v = 0.25 + random() * 0.5;
  h.vx = cos(a) * v;
  h.vy = sin(a) * v * 1.2;
  h.sg = big ? 15 + random() * 4 : 10 + random() * 5;
  h.amp = 0.6 + 0.4 * random() + (big ? 0.2 : 0);
  h.st = 1;
  h.tm = 0;
  h.dur = 4 + random() * 4; // rise
  h.dropped = false;
}
function heat(S, d) {
  const dr = S.dr;
  dr.fill(0);
  for (const h of S.hs) {
    h.tm += d;
    if (h.st === 0) {
      if (h.tm > h.dur) newSpot(S, h, false);
      continue;
    }
    h.cx += h.vx * d;
    h.cy += h.vy * d;
    if (h.st === 1) {
      h.e = sm(0, h.dur, h.tm);
      if (h.tm > h.dur) { h.st = 2; h.tm = 0; h.dur = 2 + random() * 3; }
    } else if (h.st === 2) {
      h.e = 1;
      if (h.tm > h.dur) { h.st = 3; h.tm = 0; h.dur = 7 + random() * 5; }
    } else {
      h.e = 1 - sm(0, h.dur, h.tm);
      if (!h.dropped && h.e * h.amp < cl(S.eps + S.p0 * S.p0 * -2.4 - 0.08, 0.05, 0.4)) {
        // the melt is liquid and cooling: one big crystal of its own direction falls in at its middle, and for a high nucleation rate a few small ones round it
        h.dropped = true;
        const n = floor(random() * (0.5 + S.nu * 1.2)), a0 = random() * TAU;
        dropSeed(S, h.cx, h.cy, 1.0 * h.sg + 8, h.cx + cos(a0) * 1.6 * h.sg, h.cy + sin(a0) * 1.6 * h.sg);
        for (let k = 0; k < n; k++) {
          const a = random() * TAU, rr = (0.7 + random() * 0.6) * h.sg;
          dropSeed(S, h.cx + cos(a) * rr, h.cy + sin(a) * rr, 12 + random() * 6, h.cx + cos(a) * 2 * h.sg, h.cy + sin(a) * 2 * h.sg);
        }
        toHat(S);
      }
      if (h.tm > h.dur) {
        h.st = 0;
        h.tm = 0;
        h.dur = (10 + random() * 34) / sqrt(S.nu);
        continue;
      }
    }
    // gaussian of heat, separable with the wrap of the torus
    const s2 = 1 / (2 * h.sg * h.sg), gx = S.gx, gy = S.gy, a = h.amp * h.e;
    for (let x = 0; x < W; x++) {
      let dx = x + 0.5 - h.cx;
      dx -= W * Math.round(dx / W);
      gx[x] = exp(-dx * dx * s2);
    }
    for (let y = 0; y < H; y++) {
      let dy = y + 0.5 - h.cy;
      dy -= H * Math.round(dy / H);
      gy[y] = exp(-dy * dy * s2);
    }
    for (let y = 0; y < H; y++) {
      const ay = a * gy[y];
      if (ay < 0.004) continue;
      for (let x = 0; x < W; x++) dr[y * W + x] += ay * gx[x];
    }
  }
}

function targets(S, kn) {
  const k3 = cl(kn[2], -1, 1), m0 = 0.3 - (k3 > 0 ? 0.12 : 0.09) * k3, k4 = cl(kn[3], -1, 1);
  // a thin liquid between the beads needs a deeper quench: the more matter in the liquid (the larger m0), the more epsilon is added
  const e0 = 0.45 + 0.1 * cl(kn[1], 0, 4) + 0.9 * max(0, m0 - 0.3);
  S.nu = exp(1.1 * k4);
  S.epsT = e0 + 0.07 * wander(S, 0);
  S.p0T = -(m0 + 0.03 * wander(S, 1));
  S.sig = 0.004 * max(0, k4 + 0.35) * S.nu;
}

export function update(dt, input, params) {
  const S = params.s || setup(params), kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.t += d;
  targets(S, kn);
  if (!S.warm) {
    S.warm = true;
    S.eps = S.epsT;
    S.p0 = S.p0T;
    const n0 = Math.round(4 * pow(7, (cl(kn[3], -1, 1) + 1) / 2));
    opening(S, n0);
    // 130 steps of 0.45, a little coarser than the live step of 0.3, with no heat, so that the boundaries have settled before the first frame
    for (let i = 0; i < 130; i++) step(S, 0.45, -S.eps, 0);
    S.nbins = 6;
  }
  // epsilon and psi0 follow their targets within about half a second, so a turned knob is felt at once
  const f = 1 - exp(-d / 0.5);
  S.eps += (S.epsT - S.eps) * f;
  S.p0 += (S.p0T - S.p0) * f;
  heat(S, d);
  S.macc += RATE * d;
  let n = 0;
  while (S.macc >= DT && n < 4) {
    step(S, DT, -S.eps, S.sig);
    S.macc -= DT;
    n++;
  }
  S.macc = min(S.macc, DT * 2);
  // should the field ever leave the range the equation keeps it in, start it over
  if (!(S.big < 4)) {
    opening(S, 8);
    for (let i = 0; i < 130; i++) step(S, 0.45, -S.eps, 0);
  }
  // Seeds of their own: a poisson rain of small crystals anywhere, faster the more nucleation is asked for.
  if (random() < d * 0.25 * S.nu * (1 + 4 * sm(0.6, 0.3, S.cryst))) {
    const x = random() * W, y = random() * H;
    dropSeed(S, x, y, (17 + random() * 8) * pow(S.nu, -0.25), x, y);
    toHat(S);
  }
  // watch the whole: few directions or little lattice means a melt patch or seeds now
  S.lowT += d;
  if (S.lowT > 1.5) {
    S.lowT = 0;
    analyse(S, true);
    grainStats(S);
    if (S.nbins < 3 && S.cryst > 0.3) {
      const h = S.hs.find((q) => q.st === 0) || S.hs[0];
      if (h.st === 0 || h.st === 3) newSpot(S, h, true);
    }
    if (S.cryst < 0.1) {
      for (let k = 0; k < 4; k++) seedAt(S, random() * W, random() * H, random() * Math.PI / 3, 14 + random() * 6, ampOf(S.eps, S.p0));
      toHat(S);
    }
  }
}
const GROUND = 0.11;
// The colour mapping is cosmetic and it drifts, as a polariser turned by hand would: the whole palette slides round by up to a fifth of a turn on two slow beats, and three broad
// waves put a further tenth of a turn across the panel and a tenth of the light, each wave on a period of its own.
const HW = [[0.062, 0.021, 61.3, 0.7], [-0.027, 0.046, 89.7, 2.9], [0.019, -0.058, 127.1, 5.1]];
export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  analyse(S);
  const ps = S.ps, ang = S.ang, coh = S.coh, en = S.en, p0 = S.p0, t = S.t;
  const gh = (0.12 * sin((TAU * t) / 97.3 + S.ph[6]) + 0.08 * sin((TAU * t) / 151.7 + S.ph[7])) * NP;
  const wa = S.wa;
  for (let w = 0; w < 3; w++) {
    const ph = (TAU * t) / HW[w][2] + HW[w][3] + S.ph[w];
    for (let x = 0; x < W; x++) { wa[w * 4 * 128 + x] = sin(HW[w][0] * x + ph); wa[w * 4 * 128 + 128 + x] = cos(HW[w][0] * x + ph); }
    for (let y = 0; y < H; y++) { wa[w * 4 * 128 + 256 + y] = sin(HW[w][1] * y); wa[w * 4 * 128 + 384 + y] = cos(HW[w][1] * y); }
  }
  const shift = S.k[0] * NP + gh;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // sin(a + b) from the sines and cosines of a column and a row
      const w1 = wa[x] * wa[384 + y] + wa[128 + x] * wa[256 + y];
      const w2 = wa[512 + x] * wa[896 + y] + wa[640 + x] * wa[768 + y];
      const w3 = wa[1024 + x] * wa[1408 + y] + wa[1152 + x] * wa[1280 + y];
      const hs = (0.035 * w1 + 0.025 * w2 + 0.02 * w3) * NP, lt = 1 + 0.06 * w1 - 0.05 * w2 + 0.04 * w3;
      const tb = cl((ps[i] - p0 + 0.06) / 1.0, 0, 1.3);
      const b = GROUND + (1 - GROUND) * (1 - exp(-pow(tb, 1.4) * 2.2)) * 1.1;
      const c = sm(0.15, 0.42, coh[i]) * sm(0.03, 0.12, en[i]);
      let u = (ang[i] / TAU + 0.5) * NP + shift + hs;
      u = ((u % NP) + NP) % NP;
      const j = floor(u) * 3;
      const core = pow(cl(tb - 0.35, 0, 1), 2.5) * 0.5;
      const r = (0.55 + (PAL[j] - 0.55) * c) * (1 - core) + core, g = (0.62 + (PAL[j + 1] - 0.62) * c) * (1 - core) + core, bl = (0.85 + (PAL[j + 2] - 0.85) * c) * (1 - core) + core;
      const bb = b * lt;
      display.setPixel(x, y, cl(r * bb, 0, 1) * 255, cl(g * bb, 0, 1) * 255, cl(bl * bb, 0, 1) * 255);
    }
  }
}
