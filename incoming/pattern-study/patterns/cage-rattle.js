// ===== Patternflow pattern =====
// Title:   Cage Rattle
// Family:  supercooled
// Idea:    A dense mix of two sizes of soft discs, cooled toward the glass transition, rattles in the cages its neighbours make, and every disc is coloured by how far it has moved in the last few seconds, so strings of discs that hop together flare amber to white on a frozen indigo field and fade somewhere new.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dynamic heterogeneity of a supercooled liquid, the cage and the strings of mobile particles that hop together (Hans Christian Andersen and colleagues on string-like motion, Donati, Glotzer and Poole 1998, from memory), drawn as a map of mobility as in confocal studies of colloidal glasses (Weeks and Weitz 2000, from memory); simplified to 288 soft harmonic discs of two sizes in a 64 x 128 periodic box, overdamped Brownian dynamics in two dimensions, and the displacement over a window as the only colour
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Warmth=0..4, Window=-1..1, Squeeze=-1..1
//
// Knob 1: Hue.
// Knob 2: Warmth.
// Knob 3: Window.
// Knob 4: Squeeze.

const W = 64, H = 128;
const { floor, sqrt, sin, cos, exp, log, min, max, abs, pow, random, PI } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

// Discs: how many of each size, and the radii of the two at a packing fraction PHI0.
const NH = 144, N = 2 * NH;
const RS0 = 2.2, RL0 = RS0 * 1.4;
const PHI0 = (N / 2) * PI * (RS0 * RS0 + RL0 * RL0) / (W * H);
// Dynamics: a contact moves each disc KAPPA times the overlap per step, a step is 1/STEPS_S of a second.
const KAPPA = 0.06, STEPS_S = 120, SKIN = 1.3, EMA = 1 / 60;
// Mobility samples every SAMPLE seconds, kept NSAMP deep.
const SAMPLE = 0.25, NSAMP = 36;
// Mobility, in diameters, where a disc starts to colour and where it is fully lit.
const M0 = 0.2, M1 = 0.9;

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

const wrapd = (d, L) => d - L * floor(d / L + 0.5);

export function setup(params) {
  const S = {
    warm: false, T: 0,
    x: new Float64Array(N), y: new Float64Array(N), ux: new Float64Array(N), uy: new Float64Array(N), ex: new Float64Array(N), ey: new Float64Array(N),
    fx: new Float64Array(N), fy: new Float64Array(N), rx: new Float64Array(N), ry: new Float64Array(N),
    rad: new Float64Array(N), big: new Uint8Array(N),
    pi: new Int16Array(N * 24), pj: new Int16Array(N * 24), np: 0,
    ring: new Float32Array(NSAMP * N * 2), head: 0, count: 0, acc: 0,
    m: new Float32Array(N), mraw: new Float32Array(N),
    sig: 0.02, scale: 1, tau: 3.2, hue: 0,
    q: new Float32Array(W * H), id: new Int16Array(W * H), out: new Uint8Array(W * H * 3),
    lut: new Float32Array(65 * 3), lutHue: -9,
    cr: new Float32Array(N * 4), c0: [0, 0, 0],
    cellHead: new Int16Array(8 * 16), cellNext: new Int16Array(N),
  };
  // Half the discs small, half large, shuffled, on a jittered grid that fills the box.
  const idx = [];
  for (let i = 0; i < N; i++) idx.push(i);
  for (let i = N - 1; i > 0; i--) {
    const j = floor(random() * (i + 1)), t = idx[i];
    idx[i] = idx[j];
    idx[j] = t;
  }
  for (let i = 0; i < N; i++) S.big[idx[i]] = i < NH ? 0 : 1;
  const cols = 12, rows = 24;
  for (let i = 0; i < N; i++) {
    const cx = i % cols, cy = floor(i / cols);
    S.x[i] = (cx + 0.5 + (cy & 1) * 0.5 + (random() - 0.5) * 0.6) * (W / cols);
    S.y[i] = (cy + 0.5 + (random() - 0.5) * 0.6) * (H / rows);
    S.x[i] -= floor(S.x[i] / W) * W;
    S.ux[i] = S.ex[i] = S.x[i];
    S.uy[i] = S.ey[i] = S.y[i];
    S.rad[i] = S.big[i] ? RL0 : RS0;
  }
  params.s = S;
}

function pairs(S) {
  const { x, y, rad, rx, ry, cellHead, cellNext, pi, pj } = S;
  const sc = S.scale;
  const cw = W / 7, ch = H / 15;
  cellHead.fill(-1);
  for (let i = 0; i < N; i++) {
    rx[i] = x[i];
    ry[i] = y[i];
    const c = (floor(y[i] / ch) % 15) * 7 + (floor(x[i] / cw) % 7);
    cellNext[i] = cellHead[c];
    cellHead[c] = i;
  }
  let n = 0;
  for (let cy = 0; cy < 15; cy++) {
    for (let cx = 0; cx < 7; cx++) {
      for (let i = cellHead[cy * 7 + cx]; i >= 0; i = cellNext[i]) {
        for (let oy = -1; oy <= 1; oy++) {
          const ny = (cy + oy + 15) % 15;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = (cx + ox + 7) % 7;
            for (let j = cellHead[ny * 7 + nx]; j >= 0; j = cellNext[j]) {
              if (j <= i) continue;
              let dx = x[i] - x[j], dy = y[i] - y[j];
              dx = wrapd(dx, W);
              dy = wrapd(dy, H);
              const rc = (rad[i] + rad[j]) * sc + SKIN;
              if (dx * dx + dy * dy < rc * rc && n < pi.length) {
                pi[n] = i;
                pj[n] = j;
                n++;
              }
            }
          }
        }
      }
    }
  }
  S.np = n;
}

function step(S, sig) {
  const { x, y, ux, uy, ex, ey, fx, fy, rx, ry, rad, pi, pj } = S;
  const sc = S.scale;
  fx.fill(0);
  fy.fill(0);
  const np = S.np;
  for (let p = 0; p < np; p++) {
    const i = pi[p], j = pj[p];
    let dx = x[i] - x[j], dy = y[i] - y[j];
    dx = wrapd(dx, W);
    dy = wrapd(dy, H);
    const rs = (rad[i] + rad[j]) * sc, d2 = dx * dx + dy * dy;
    if (d2 < rs * rs) {
      const d = sqrt(d2) + 1e-9, f = (rs - d) / d;
      fx[i] += f * dx;
      fy[i] += f * dy;
      fx[j] -= f * dx;
      fy[j] -= f * dy;
    }
  }
  let worst = 0;
  const lim = SKIN * 0.5;
  for (let i = 0; i < N; i++) {
    let u = random();
    if (u < 1e-12) u = 1e-12;
    const g = sig * sqrt(-2 * log(u)), a = TP * random();
    let mx = KAPPA * fx[i] + g * cos(a), my = KAPPA * fy[i] + g * sin(a);
    const l = mx * mx + my * my;
    if (l > 1) {
      const k = 1 / sqrt(l);
      mx *= k;
      my *= k;
    }
    x[i] += mx;
    y[i] += my;
    ux[i] += mx;
    uy[i] += my;
    ex[i] += (ux[i] - ex[i]) * EMA;
    ey[i] += (uy[i] - ey[i]) * EMA;
    if (x[i] < 0) x[i] += W;
    else if (x[i] >= W) x[i] -= W;
    if (y[i] < 0) y[i] += H;
    else if (y[i] >= H) y[i] -= H;
    let dx = x[i] - rx[i], dy = y[i] - ry[i];
    dx = wrapd(dx, W);
    dy = wrapd(dy, H);
    const d = dx * dx + dy * dy;
    if (d > worst) worst = d;
  }
  if (worst > lim * lim) pairs(S);
}

function sample(S) {
  const o = (S.head * N) * 2;
  const ring = S.ring;
  for (let i = 0; i < N; i++) {
    ring[o + 2 * i] = S.ex[i];
    ring[o + 2 * i + 1] = S.ey[i];
  }
  S.head = (S.head + 1) % NSAMP;
  S.count = min(S.count + 1, NSAMP);
}

// Mobility of each disc: its displacement over the window, in its own diameters.
function mobility(S, out) {
  const { ring, ex, ey, rad } = S;
  const back = max(0, (S.tau - S.acc) / SAMPLE);
  const b0 = min(floor(back), S.count - 2), fr = min(back - b0, 1);
  const s0 = ((S.head - 1 - b0) % NSAMP + NSAMP) % NSAMP, s1 = ((S.head - 2 - b0) % NSAMP + NSAMP) % NSAMP;
  for (let i = 0; i < N; i++) {
    const px = ring[s0 * N * 2 + 2 * i] * (1 - fr) + ring[s1 * N * 2 + 2 * i] * fr;
    const py = ring[s0 * N * 2 + 2 * i + 1] * (1 - fr) + ring[s1 * N * 2 + 2 * i + 1] * fr;
    const dx = ex[i] - px, dy = ey[i] - py;
    out[i] = sqrt(dx * dx + dy * dy) / (2 * rad[i] * S.scale);
  }
}

function knobs(S, k) {
  S.hue = k[0];
  const phi = 0.93 + 0.12 * cl(k[3], -1, 1);
  S.scale0 = sqrt(phi / PHI0);
  S.sig = 0.148 * 0.5 * pow(4, cl(k[1], 0, 4) / 4);
  S.tau = 3.2 * pow(2.5, cl(k[2], -1, 1));
}

function advance(S, dt, sub) {
  const n = max(1, Math.round(dt * STEPS_S));
  for (let s = 0; s < n; s++) step(S, S.sig);
  S.acc += dt;
  while (S.acc >= SAMPLE) {
    S.acc -= SAMPLE;
    sample(S);
  }
}

// Colour of a disc by its mobility u in 0..1: frozen indigo, violet, magenta, coral, amber, then a hot white.
const KEYS = [
  [0, 0.705, 0.78, 0.52],
  [0.25, 0.77, 0.74, 0.64],
  [0.45, 0.86, 0.68, 0.84],
  [0.62, 0.955, 0.56, 0.96],
  [0.72, 1.0, 0.52, 1.0],
  [0.84, 1.085, 0.72, 1.0],
  [1, 1.12, 0.12, 1.0],
];
function palette(S) {
  if (S.lutHue === S.hue) return;
  S.lutHue = S.hue;
  const c = S.c0;
  for (let i = 0; i <= 64; i++) {
    const u = i / 64;
    let k = 0;
    while (k < KEYS.length - 2 && u > KEYS[k + 1][0]) k++;
    const a = KEYS[k], b = KEYS[k + 1], t = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    hsv(a[1] + (b[1] - a[1]) * t + S.hue, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, c);
    S.lut[i * 3] = c[0];
    S.lut[i * 3 + 1] = c[1];
    S.lut[i * 3 + 2] = c[2];
  }
}

function render(S) {
  const { ex, ey, rad, big, q, id, out, lut, cr, m } = S;
  const sc = S.scale * 0.97;
  q.fill(-9);
  id.fill(-1);
  for (let i = 0; i < N; i++) {
    const r = rad[i] * sc, R = r + 3.2;
    const px = ex[i] - W * floor(ex[i] / W), py = ey[i] - H * floor(ey[i] / H);
    for (let ox = -W; ox <= W; ox += W) {
      const cx = px + ox;
      if (cx < -R || cx > W + R) continue;
      for (let oy = -H; oy <= H; oy += H) {
        const cy = py + oy;
        if (cy < -R || cy > H + R) continue;
        const y0 = max(0, floor(cy - R)), y1 = min(H - 1, floor(cy + R));
        const x0 = max(0, floor(cx - R)), x1 = min(W - 1, floor(cx + R));
        for (let yy = y0; yy <= y1; yy++) {
          const dy = yy + 0.5 - cy;
          for (let xx = x0; xx <= x1; xx++) {
            const dx = xx + 0.5 - cx;
            const v = r - sqrt(dx * dx + dy * dy), p = yy * W + xx;
            if (v > q[p]) {
              q[p] = v;
              id[p] = i;
            }
          }
        }
      }
    }
  }
  // each disc's colour and halo weight
  const hc = S.c0;
  for (let i = 0; i < N; i++) {
    const u = sm(M0, M1, m[i]) * 64, k = min(floor(u), 63), f = u - k;
    const lt = big[i] ? 0.9 : 1.1;
    for (let c = 0; c < 3; c++) cr[i * 3 + c] = (lut[k * 3 + c] * (1 - f) + lut[(k + 1) * 3 + c] * f) * lt;
    cr[N * 3 + i] = u / 64;
  }
  hsv(0.68 + S.hue, 0.85, 0.075, hc);
  for (let p = 0; p < W * H; p++) {
    const o = p * 3, i = id[p], qq = q[p];
    if (i < 0) {
      out[o] = hc[0] * 255;
      out[o + 1] = hc[1] * 255;
      out[o + 2] = hc[2] * 255;
      continue;
    }
    const r = rad[i] * sc, dn = cl((r - qq) / r, 0, 1), u = cr[N * 3 + i];
    const cov = cl(qq + 0.5, 0, 1);
    const sh = (0.45 + 0.55 * pow(1 - dn * dn, 1.2)) * (0.7 + 0.3 * sm(0, 1.4, qq));
    const hl = (0.12 + 0.5 * u * u) * exp(1.1 * min(qq, 0));
    for (let c = 0; c < 3; c++) {
      const col = cr[i * 3 + c];
      const g = hc[c] + col * hl;
      out[o + c] = cl((g + (col * sh - g) * cov) * 255, 0, 255);
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  dt = cl(dt || 0, 0, 0.1);
  knobs(S, k);
  S.scale = S.scale0;
  if (!S.warm) {
    S.warm = true;
    pairs(S);
    const hot = S.sig;
    S.sig = 0.12;
    for (let i = 0; i < 3000; i++) step(S, S.sig);
    for (let i = 0; i < 3000; i++) {
      S.sig = 0.12 * pow(hot / 0.12, i / 3000);
      step(S, S.sig);
    }
    S.sig = hot;
    for (let i = 0; i < 12000; i++) step(S, S.sig);
    S.acc = 0;
    for (let i = 0; i < NSAMP * 30; i++) {
      step(S, S.sig);
      if (i % 30 === 29) sample(S);
    }
    mobility(S, S.m);
  } else {
    advance(S, dt);
    mobility(S, S.mraw);
    const a = 1 - exp(-dt / 0.3);
    for (let i = 0; i < N; i++) S.m[i] += (S.mraw[i] - S.m[i]) * a;
  }
  S.T += dt;
  palette(S);
  render(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
