// ===== Patternflow pattern =====
// Title:   Fermi Orbits
// Family:  fermisurface
// Idea:    Two stacked square tiles of one periodic Brillouin zone glow in cool-to-warm band energy under thin contour lines, a bright Fermi contour edges the lit sea of filled states, and comets run round their own constant-energy contours and slow at the saddles, while the Fermi level and the band's shape wander so the contour turns from a closed pocket into open wavy lines, into a pocket of holes and back, never in the same order.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Bloch bands and the tight-binding band of a square lattice (Felix Bloch, 1929, from memory), the saddle-point singularity in the density of states (Leon van Hove, 1953, from memory), the semiclassical orbit in a magnetic field that follows the constant-energy contour (Lars Onsager, 1952, from memory), open orbits (Lifshitz, Azbel and Kaganov, 1956, from memory), the change in the topology of the Fermi surface when the level crosses a saddle (Ilya Lifshitz, 1960, from memory), original drawing, pattern round 284
// Round:   284
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Level=0..3, Curvature=-0.22..0.22, Field=-1..1
//
// Knob 1: Hue. Turns every colour of the picture once round the wheel about the grey axis, so the brightness stays put. At 0 the band runs from navy at its bottom through blue, azure, violet and crimson to vermilion at its top, the Fermi contour is a pale tint of the band colour at the Fermi level, and the comets are pale cyan (closed round the bottom of the band), pale mint (open) and pale gold (closed round the top). The offset is built in, so 0 is not red; at 0.25 the basins are magenta and the hills green, at 0.5 the basins are amber and the hills blue.
// Knob 2: Level. 0 to 3, opening at 2. The centre of the Fermi level mu, in units of the hopping t: 0.7 (K - 1.5), which is -1.05, 0.35 and 1.05 at 0, 2 and 3. Three swells of 33.7, 52.9 and 81.3 s, amplitudes 1.0, 0.8 and 0.5, are added to it. They all start in a trough, so at the opening mu is -1.95 and the first contour is a closed pocket round Gamma about 14 LED either side of it across and 20 up and down; they drift apart within seconds and mu then wanders about the centre with a spread of 0.97 and a reach of 2.3, held 0.55 inside the band's edges. The higher the knob the longer mu spends above the upper saddle, where the pockets are holes round M and the sea of filled states is most of the panel.
// Knob 3: Curvature. -0.22 to 0.22, opening at 0. The centre of t'/t, the next-nearest-neighbour hopping. It wanders about the knob by 0.07 sin(2 pi t / 53.3 s) + 0.04 sin(2 pi t / 89.1 s), and is held inside the range where the saddles stay saddles. The band spans -4 - 4t' to 4 - 4t' and the two saddles sit at 4t' - 4a and 4t' + 4a, so a saddle lies 8t' above the middle of the band: 1.8 above at 0.22 and 1.8 below at -0.22. A turn of the knob moves the saddles through the band's colours and decides how much of the band is electron-like and how much hole-like. At 0.22 the warm hills stretch into long vertical lenses, at -0.22 the cool basins do.
// Knob 4: Field. -1 to 1, opening at 0.06. The magnetic field B = 2.2^K: 0.45 at -1, 1.05 at the opening, 2.2 at 1. Every comet's k moves B times faster, so one lap of the opening pocket takes 4.1 s at the opening, 9.4 s at -1 and 2 s at 1. A comet's tail is the last second of its own path, so it grows and shrinks with the speed: a comet at the steepest part of the band moves 29 LED a second at B = 1 (39 at the largest curvature and anisotropy) and trails a streak about that long, fading.
//
// The model. The panel is a window on the k-plane of a square lattice. The band is E(k) = -2 (tx cos kx + ty cos ky) - 4 t' cos kx cos ky with t = 1 and tx = 1 + a, ty = 1 - a. One Brillouin zone, kx and ky from -pi to pi, is 64 LED, and the panel shows two of them stacked, so each tile is 64 x 64 LED. Gamma sits at LED (16, 16) and (16, 80), M at (48, 48) and (48, 112), the saddle (pi, 0) at (48, 16) and (48, 80) and the saddle (0, pi) at (16, 48) and (16, 112). The band is periodic, so the lower tile continues the upper one and no frame or edge is drawn between them or at the sides.
// The band's bottom is Gamma at -4 - 4t' and its top is M at 4 - 4t'. The saddles are at 4t' + 4a for (pi, 0) and 4t' - 4a for (0, pi). Under a field B a comet moves as dk/dt = B (dE/dky, -dE/dkx), along the line of constant E. Below the lower saddle that line is closed round Gamma (electron-like, it circles one way), above the upper saddle it is closed round M (hole-like, it circles the other way), and between the two saddles it is not closed: it runs the whole way along ky and comes in again at the top, an open orbit. The speed is B times the gradient of E, so a comet that comes near a saddle slows almost to a stop and then leaves along the other branch; comets pile up there. When mu crosses a saddle the contour changes its topology, the Lifshitz transition. Each comet is integrated with two Runge-Kutta steps of fourth order per 1/30 s, and its type is read from its energy against the two saddles at every step, with the colour taken from it over 0.3 s, so a comet changes colour as the saddles and mu move across it. Nothing is reset when the band changes: a comet goes on from where it is, its orbit follows the band as t' and the anisotropy a change, and its energy changes with them, as it would in a slowly changing field.
// Without a in the model there would be no open orbits: with tx = ty the two saddles share one energy, so the window between them has no width. a = 0.19 + 0.085 sin(2 pi t / 78.1 s + 1) + 0.04 sin(2 pi t / 131.3 s + 2.5), 0.065 to 0.315, so the window between the saddles is 8a wide, 0.5 to 2.5 of the band's 8. It is a hidden part of the picture and has no knob. Since tx is the larger hopping, the open orbits run vertically on the panel.
// The picture. The colour wash is E(k) through a palette, bottom to top, normalised to the band's actual bottom and top so the full palette is always used. The filled states are those under mu, with the Fermi function at a width of 0.17 t, and they are drawn 40 percent brighter than the empty ones (0.95 against 0.68 of the colour), so the lit sea of the panel is the Fermi sea and its edge is the Fermi contour. The contour is 2 LED wide at half height and bright, with a faint halo; its width is worked out from the gradient, so it stays 2 LED across on the slopes and widens near a saddle, where the band is flat. Thin contour lines, also 2 LED wide but much fainter, lie at every 1.3 of energy in absolute terms, not from the band's bottom, so they slide across the picture as t' and a move the band. 46 comets are drawn as a white-cored head 2.5 LED across with a halo and a tail of the last 30 steps; they wrap at the panel's edges and are drawn on both sides of an edge they straddle, so the wrap is invisible.
// What is exact is the band, the saddle energies and the three kinds of orbit, the equation of motion and the slowing at the saddles, the Fermi function, and the rule that the filled region is E < mu. What is drawn for the eye: one zone being 64 LED; the 2.2^K scale of the field and the 1 rad per second per unit of gradient it multiplies; the swells of mu, t' and a, which are slow on purpose (a real Fermi level does not breathe, the chemical potential here stands for doping that drifts); the hidden anisotropy a that opens a window of open orbits; the palette; the brightening of the sea; the comets themselves, which are not a count of states.
// The comets. Each lives in a cell 64 LED wide and 128 tall, not 64: the band repeats every 64 LED in ky, so a comet that leaves the bottom of the lower tile comes in at the top of the upper tile, and the pocket at (16, 16) and the one at (16, 80) hold different comets. A comet lives 14 to 36 s, fades in and out over 1.2 s, and is replaced at a point drawn at random in the cell. The point is kept if it is at least 0.4 from the band's edges (a comet nearer would circle within about 6 LED of the pocket's centre) and is then accepted with probability 0.7 + 0.3 exp(-0.5 ((E - mu) / 1)^2), so a point near the Fermi level is 1.4 times as likely to be kept as one far from it. The first update starts them part way through their lives.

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
const WASH = 0.43;              // how bright the colour of the band is, of the palette's full value
const OMEGA = 1.0;              // radians of k per second per unit of gradient, at Field 1

// the Fermi function 1 / (1 + e^x) in steps of 1/32 over x = -8 to 8
const FD = new Float32Array(512);
for (let i = 0; i < 512; i++) FD[i] = 1 / (1 + exp(i / 32 - 8));

// the band's colour at K1 = 0, from the bottom of the band to the top
const PAL = [[0, 0.04, 0.08, 0.36], [0.2, 0.06, 0.22, 0.55], [0.38, 0.08, 0.38, 0.6], [0.52, 0.3, 0.28, 0.55], [0.66, 0.58, 0.18, 0.46], [0.82, 0.86, 0.22, 0.26], [1, 1.0, 0.42, 0.14]];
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
  // three swells that all start in a trough, so the opening is a small closed pocket; then they drift apart
  S.mu = (K[1] - 1.5) * 0.7 + 1.0 * sin(TAU * t / 33.7 - 1.5708) + 0.8 * sin(TAU * t / 52.9 - 1.5708) + 0.5 * sin(TAU * t / 81.3 - 1.5708);
  S.a = 0.19 + 0.085 * sin(TAU * t / 78.1 + 1.0) + 0.04 * sin(TAU * t / 131.3 + 2.5);
  S.tp = K[2] + 0.07 * sin(TAU * t / 53.3 + 0.6) + 0.04 * sin(TAU * t / 89.1 + 2.0);
  const lim = (1 - S.a) / 2 - 0.04;
  S.tp = cl(S.tp, -lim, lim);
  S.mu = cl(S.mu, -3.45 - 4 * S.tp, 3.45 - 4 * S.tp);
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
      const n = max(1, ceil(L / 0.8)), amp = 0.33 * A * min(1, L / 0.8 + 0.1);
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
      const f = FD[((cl((E - mu) * ikt, -7.99, 7.99) + 8) * 32) | 0];
      const body = 0.68 + 0.27 * f;
      let r = lut[li] * body, gg = lut[li + 1] * body, b = lut[li + 2] * body;
      // thin contours at equal steps of energy
      const s = E / LEVEL, dl = abs(s - floor(s + 0.5)) * LEVEL / g;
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
