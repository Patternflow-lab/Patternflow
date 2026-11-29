// ===== Patternflow pattern =====
// Title:   Fermi Orbits
// Family:  fermisurface
// Idea:    Two stacked Brillouin-zone tiles of a square-lattice band glow in cool-to-warm energy colour under thin contour lines, a bright Fermi contour marks the filled sea, and comets run along their own constant-energy contours, slowing at the saddles, as the Fermi level and the band's curvature wander so the contour keeps changing from a closed pocket to open lines to a pocket of holes.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: placeholder
// Round:   284
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Level=0..3, Curvature=-0.22..0.22, Field=-1..1
//
// Knob 1: Hue. placeholder
// Knob 2: Level. placeholder
// Knob 3: Curvature. placeholder
// Knob 4: Field. placeholder

const W = 64, H = 128;
const { floor, ceil, exp, sqrt, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const DT = 1 / 30;              // model step, seconds
const KPX = TAU / 64;           // radians of k per LED: one zone is 64 LED
const X0 = 16, Y0 = 16;         // where the zone centre (Gamma) sits in the upper tile, in LED
const NC = 46;                  // comets
const NT = 31;                  // trail points, one per model step
const TAIL = 1.0;               // seconds of trail
const KT = 0.17;                // thermal width of the Fermi edge, in units of t
const LEVEL = 1.3;              // the thin contour lines are this far apart in energy
const WASH = 0.5;              // how bright the colour of the band is, of the palette's full value
const OMEGA = 1.0;              // radians of k per second per unit of gradient, at Field 1

// the band's colour at K1 = 0, from the bottom of the band to the top
const PAL = [[0, 0.04, 0.08, 0.36], [0.2, 0.06, 0.22, 0.55], [0.38, 0.08, 0.38, 0.6], [0.52, 0.3, 0.28, 0.55], [0.66, 0.55, 0.2, 0.48], [0.82, 0.8, 0.3, 0.2], [1, 0.95, 0.58, 0.16]];
// comets by orbit type: electron-like (closed round the bottom of the band), open, hole-like (closed round the top)
const CE = [0.5, 0.95, 1.0], CO = [0.62, 1.0, 0.68], CH = [1.0, 0.92, 0.45];

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, k: null, hueKey: -1,
    mu: -1, tp: 0, a: 0.2,
    cx: new Float32Array(W), sx: new Float32Array(W), cy: new Float32Array(H), sy: new Float32Array(H),
    lut: new Float32Array(256 * 3), rot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    C: new Float32Array(W * H * 3), cm: [], B: 1,
  };
  for (let x = 0; x < W; x++) { const k = (x + 0.5 - X0) * KPX; S.cx[x] = cos(k); S.sx[x] = sin(k); }
  for (let y = 0; y < H; y++) { const k = (y + 0.5 - Y0) * KPX; S.cy[y] = cos(k); S.sy[y] = sin(k); }
  for (let i = 0; i < NC; i++) S.cm.push({ kx: 0, ky: 0, life: 1, age: 0, w: [0, 0, 0], tr: new Float32Array(NT * 2), n: 0 });
  params.s = S;
}

// ---- the band: E(k) = -2 (tx cos kx + ty cos ky) - 4 t' cos kx cos ky, with tx = 1 + a and ty = 1 - a
function wander(S) {
  const t = S.t, K = S.k;
  S.mu = (K[1] - 1.5) * 0.9 + 1.8 * sin(TAU * t / 41.3 - 1.5708) + 0.5 * sin(TAU * t / 66.8 - 1.5708);
  S.a = 0.19 + 0.085 * sin(TAU * t / 78.1 + 1.0) + 0.04 * sin(TAU * t / 131.3 + 2.5);
  S.tp = K[2] + 0.07 * sin(TAU * t / 53.3 + 0.6) + 0.04 * sin(TAU * t / 89.1 + 2.0);
  const lim = (1 - S.a) / 2 - 0.04;
  S.tp = cl(S.tp, -lim, lim);
  S.B = pow(2.2, K[3]);
}

function field(S, kx, ky, out) {
  const tx = 1 + S.a, ty = 1 - S.a, tp = S.tp;
  const cx = cos(kx), cy = cos(ky);
  out[0] = sin(kx) * (2 * tx + 4 * tp * cy);   // dE/dkx
  out[1] = sin(ky) * (2 * ty + 4 * tp * cx);   // dE/dky
  out[2] = -2 * (tx * cx + ty * cy) - 4 * tp * cx * cy;
}

const f1 = [0, 0, 0], f2 = [0, 0, 0], f3 = [0, 0, 0], f4 = [0, 0, 0];
// one Runge-Kutta step of dk/dt = (dE/dky, -dE/dkx) times h
function rk(S, c, h) {
  field(S, c.kx, c.ky, f1);
  field(S, c.kx + 0.5 * h * f1[1], c.ky - 0.5 * h * f1[0], f2);
  field(S, c.kx + 0.5 * h * f2[1], c.ky - 0.5 * h * f2[0], f3);
  field(S, c.kx + h * f3[1], c.ky - h * f3[0], f4);
  c.kx += (h / 6) * (f1[1] + 2 * f2[1] + 2 * f3[1] + f4[1]);
  c.ky -= (h / 6) * (f1[0] + 2 * f2[0] + 2 * f3[0] + f4[0]);
}

const fe = [0, 0, 0];
function spawn(S, c, aged) {
  const tx = 1 + S.a, ty = 1 - S.a, emin = -4 - 4 * S.tp, emax = 4 - 4 * S.tp;
  let kx = 0, ky = 0;
  for (let tr = 0; tr < 40; tr++) {
    kx = rnd(0, TAU); ky = rnd(0, 2 * TAU);
    field(S, kx, ky, fe);
    const e = fe[2];
    if (e < emin + 0.4 || e > emax - 0.4) continue;
    const d = (e - S.mu) / 1.0;
    if (Math.random() < 0.7 + 0.3 * exp(-0.5 * d * d)) break;
  }
  c.kx = kx; c.ky = ky;
  c.life = rnd(14, 36);
  c.age = aged ? rnd(0, c.life) : 0;
  c.n = 0;
  for (let i = 0; i < NT; i++) { c.tr[2 * i] = kx; c.tr[2 * i + 1] = ky; }
  c.n = 1;
}

function pushTrail(c) {
  const tr = c.tr;
  for (let i = NT - 1; i > 0; i--) { tr[2 * i] = tr[2 * i - 2]; tr[2 * i + 1] = tr[2 * i - 1]; }
  tr[0] = c.kx; tr[1] = c.ky;
  if (c.n < NT) c.n++;
}

function stepSim(S) {
  S.t += DT;
  wander(S);
  const h = DT * 0.5 * OMEGA * S.B;
  for (const c of S.cm) {
    c.age += DT;
    if (c.age >= c.life) { spawn(S, c, false); classify(S, c, 1); }
    rk(S, c, h); rk(S, c, h);
    // keep the head inside one double cell, moving the whole trail with it so the tail stays whole
    let sx = 0, sy = 0;
    if (c.kx >= TAU) sx = -TAU; else if (c.kx < 0) sx = TAU;
    if (c.ky >= 2 * TAU) sy = -2 * TAU; else if (c.ky < 0) sy = 2 * TAU;
    if (sx || sy) {
      c.kx += sx; c.ky += sy;
      for (let i = 0; i < NT; i++) { c.tr[2 * i] += sx; c.tr[2 * i + 1] += sy; }
    }
    pushTrail(c);
    classify(S, c, 0.12);
  }
}

// type by where the energy sits against the two saddles, (pi, 0) at 4t' + 4a and (0, pi) at 4t' - 4a
function classify(S, c, al) {
  field(S, c.kx, c.ky, fe);
  const lo = 4 * S.tp - 4 * S.a, hi = 4 * S.tp + 4 * S.a, e = fe[2];
  const we = 1 - sm(lo - 0.12, lo + 0.12, e), wh = sm(hi - 0.12, hi + 0.12, e), wo = 1 - we - wh;
  c.w[0] += (we - c.w[0]) * al; c.w[1] += (wo - c.w[1]) * al; c.w[2] += (wh - c.w[2]) * al;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    wander(S);
    for (const c of S.cm) { spawn(S, c, true); classify(S, c, 1); }
    for (let n = 0; n < 12; n++) stepSim(S);
    S.t = 0; S.acc = 0;
    wander(S);
  }
  S.acc += d;
  while (S.acc >= DT) { stepSim(S); S.acc -= DT; }
}

// ---- the picture
function buildHue(S) {
  const K0 = S.k[0];
  const ang = K0 * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m = S.rot;
  m[0] = c + kk; m[1] = kk - hh; m[2] = kk + hh;
  m[3] = kk + hh; m[4] = c + kk; m[5] = kk - hh;
  m[6] = kk - hh; m[7] = kk + hh; m[8] = c + kk;
  for (let i = 0; i < 256; i++) {
    const e = i / 255;
    let j = 1;
    while (j < PAL.length - 1 && e > PAL[j][0]) j++;
    const f = cl((e - PAL[j - 1][0]) / (PAL[j][0] - PAL[j - 1][0]), 0, 1);
    const r = WASH * mx(PAL[j - 1][1], PAL[j][1], f), g = WASH * mx(PAL[j - 1][2], PAL[j][2], f), b = WASH * mx(PAL[j - 1][3], PAL[j][3], f);
    S.lut[i * 3] = cl(m[0] * r + m[1] * g + m[2] * b, 0, 1);
    S.lut[i * 3 + 1] = cl(m[3] * r + m[4] * g + m[5] * b, 0, 1);
    S.lut[i * 3 + 2] = cl(m[6] * r + m[7] * g + m[8] * b, 0, 1);
  }
  S.hueKey = K0;
}

const rotc = (m, v) => [cl(m[0] * v[0] + m[1] * v[1] + m[2] * v[2], 0, 1), cl(m[3] * v[0] + m[4] * v[1] + m[5] * v[2], 0, 1), cl(m[6] * v[0] + m[7] * v[1] + m[8] * v[2], 0, 1)];

// a soft round dot of light into the comet buffer, wrapping at the panel's edges
function splat(C, u, v, sg, amp, r, g, b) {
  const R = ceil(2.6 * sg), iu = floor(u), iv = floor(v), k = -0.5 / (sg * sg);
  for (let py = iv - R; py <= iv + R; py++) {
    const dy = py + 0.5 - v, yy = ((py % H) + H) % H;
    for (let px = iu - R; px <= iu + R; px++) {
      const dx = px + 0.5 - u, q = amp * exp(k * (dx * dx + dy * dy));
      if (q < 0.01) continue;
      const i = (yy * W + (((px % W) + W) % W)) * 3;
      C[i] += q * r; C[i + 1] += q * g; C[i + 2] += q * b;
    }
  }
}

function drawComets(S, col) {
  const C = S.C;
  C.fill(0);
  for (const c of S.cm) {
    const fade = sm(0, 1.2, c.age) * (1 - sm(c.life - 1.2, c.life, c.age));
    if (fade <= 0.01) continue;
    const w = c.w;
    const r = w[0] * col[0][0] + w[1] * col[1][0] + w[2] * col[2][0];
    const g = w[0] * col[0][1] + w[1] * col[1][1] + w[2] * col[2][1];
    const b = w[0] * col[0][2] + w[1] * col[1][2] + w[2] * col[2][2];
    const tr = c.tr;
    // the tail: segments between trail points, older ones dimmer and thinner
    let px = X0 + tr[0] / KPX, py = Y0 + tr[1] / KPX;
    for (let i = 1; i < c.n; i++) {
      const qx = X0 + tr[2 * i] / KPX, qy = Y0 + tr[2 * i + 1] / KPX;
      const L = sqrt((qx - px) * (qx - px) + (qy - py) * (qy - py));
      const age = i * DT, A = exp(-age / (TAIL * 0.5)) * fade;
      const n = max(1, ceil(L / 0.8)), amp = 0.36 * A * min(1, L / 0.8 + 0.1);
      const sg = 0.95 - 0.3 * (i / NT);
      for (let j = 0; j < n; j++) {
        const f = j / n;
        splat(C, mx(px, qx, f), mx(py, qy, f), sg, amp, r, g, b);
      }
      px = qx; py = qy;
    }
    // the head: a white core in the orbit's colour, with a halo
    const hx = X0 + tr[0] / KPX, hy = Y0 + tr[1] / KPX;
    splat(C, hx, hy, 2.0, 0.07 * fade, r, g, b);
    splat(C, hx, hy, 1.05, 1.0 * fade, mx(r, 1, 0.25), mx(g, 1, 0.25), mx(b, 1, 0.25));
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  if (S.hueKey !== S.k[0]) buildHue(S);
  const m = S.rot;
  const cols = [rotc(m, CE), rotc(m, CO), rotc(m, CH)];
  drawComets(S, cols);
  const tx = 1 + S.a, ty = 1 - S.a, tp = S.tp, mu = S.mu;
  const emin = -4 - 4 * tp, emax = 4 - 4 * tp, inv = 255 / (emax - emin);
  const lut = S.lut, C = S.C, cxA = S.cx, sxA = S.sx;
  const fl = lut.subarray(cl(floor((mu - emin) * inv), 0, 255) * 3, cl(floor((mu - emin) * inv), 0, 255) * 3 + 3);
  const fr = mx(fl[0], 0.95, 0.55) * 0.9, fg = mx(fl[1], 0.95, 0.55) * 0.9, fb = mx(fl[2], 0.95, 0.55) * 0.9;
  const ikt = 1 / KT;
  for (let y = 0; y < H; y++) {
    const cy = S.cy[y], sy = S.sy[y], tycy = ty * cy, ay = 2 * ty * 0 + 0;
    for (let x = 0; x < W; x++) {
      const cx = cxA[x], sx = sxA[x];
      const E = -2 * (tx * cx + tycy) - 4 * tp * cx * cy;
      const Ex = sx * (2 * tx + 4 * tp * cy), Ey = sy * (2 * ty + 4 * tp * cx);
      const g = max(0.05, sqrt(Ex * Ex + Ey * Ey) * KPX);
      const li = cl(floor((E - emin) * inv), 0, 255) * 3;
      const f = 1 / (1 + exp((E - mu) * ikt));
      const body = 0.7 + 0.3 * f;
      let r = lut[li] * body, gg = lut[li + 1] * body, b = lut[li + 2] * body;
      // thin contours at equal steps of energy
      const s = E / LEVEL, dl = abs(s - Math.round(s)) * LEVEL / g;
      const lt = (1 - sm(0.45, 1.6, dl)) * (0.6 + 0.4 * f);
      r += lt * (0.03 + 0.62 * lut[li]); gg += lt * (0.03 + 0.62 * lut[li + 1]); b += lt * (0.03 + 0.62 * lut[li + 2]);
      // the Fermi contour
      const dF = abs(E - mu) / g;
      const F = 1 - sm(0.4, 1.7, dF), halo = 0.1 / (1 + (dF / 3) * (dF / 3));
      r = mx(r, fr, F) + halo * fr * 0.5; gg = mx(gg, fg, F) + halo * fg * 0.5; b = mx(b, fb, F) + halo * fb * 0.5;
      const ci = (y * W + x) * 3;
      const R = 1 - (1 - cl(r, 0, 1)) * exp(-1.8 * C[ci]), G = 1 - (1 - cl(gg, 0, 1)) * exp(-1.8 * C[ci + 1]), Bl = 1 - (1 - cl(b, 0, 1)) * exp(-1.8 * C[ci + 2]);
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (Bl * 255) | 0);
    }
  }
}
