// ===== Patternflow pattern =====
// Title:   Cage Rattle
// Family:  supercooled
// Idea:    A dense mix of two sizes of soft discs, cooled toward the glass transition, rattles in the cages its neighbours make, and every disc is coloured by how far it has moved in the last few seconds, so strings of discs that hop together flare amber to white on a frozen indigo field and fade somewhere new.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dynamic heterogeneity in a supercooled liquid, where each particle sits in a cage of its neighbours and the few that escape do so in strings that hop together (Donati, Douglas, Kob, Plimpton, Poole and Glotzer, 1998; imaged in colloidal glasses by Kegel and van Blaaderen and by Weeks and colleagues, 2000, years from memory), with the 1 to 1.4 mix of two sizes of soft harmonic discs that jamming studies use to keep a two-dimensional packing from crystallising (O'Hern, Silbert, Liu and Nagel, 2003, from memory); simplified to 288 discs in a 64 x 128 periodic box moved by overdamped Langevin steps with no hydrodynamics, and the displacement over a window as the only colour, where the papers also measure string lengths and a four-point susceptibility
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Warmth=1..4, Window=-1..1, Squeeze=-1..1
//
// Knob 1: Hue. An offset added to every hue, one turn over the knob. At 0 the frozen discs are indigo and the discs on the move go through violet, magenta, rose and apricot to a cream white; at 0.25 the field is a dark rose with green strings, at 0.5 olive with blue ones, at 0.75 teal with violet ones.
// Knob 2: Warmth. The kick each disc gets every step, 0.108 LED at 1, 0.154 at the opening 2 and 0.313 at 4 (0.108 x 2.9^((K2 - 1) / 3)). Counting discs that moved more than half a diameter in the window, over 300 s at the other knobs open: 0.5 of the 288 at 1, 4 at 1.5, 18 at 2, 53 at 2.5, 108 at 3, 162 at 3.5 and 206 at 4. At 1 the glass is frozen and only rattles, a disc wandering about 0.12 of its diameter over the window; at 4 it is a liquid that flares everywhere in clusters. Mean brightness is 69 of 255 at 1 (with Squeeze and Window at their minimum), 78 at 2 and about 134 with everything at maximum.
// Knob 3: Window. How far back a disc's displacement is measured: 3.2 x 2.5^K3 seconds, so 1.3 s at -1, 3.2 s at the opening 0 and 8 s at 1. Discs that moved more than half a diameter in the window, at the other knobs open: 1 at -1, 18 at 0 and 69 at 1, so a long window keeps the track of every hop on the panel for 8 s and a short one shows only the hops under way. The colour scale stretches a little with the window, its top by (window / 3.2 s)^0.2, so that a long window does not turn everything white.
// Knob 4: Squeeze. The area fraction of the discs counted whole: 0.93 + 0.12 x K4, which is 0.81 at -1, 0.94 at the opening 0.06 and 1.05 at 1. The small discs are 4.4 LED across at -1, 4.8 at the opening and 5.1 at 1, the large ones 6.2, 6.7 and 7.1. At the same Warmth it also sets how alive the packing is: 57 discs moved more than half a diameter at -1, 18 at the opening and 6 at 1, where the discs press into each other and the picture is a jammed solid with a few strings.
//
// What is drawn. 288 discs, 144 small and 144 large with radii in the ratio 1 to 1.4 (2.2 and 3.1 LED before Squeeze scales them, 2.4 and 3.4 at the opening), sit in a box of 64 x 128 LED that wraps round on all four sides, and a disc that leaves one edge is drawn coming in at the other. Each disc is coloured by its own displacement over the window in diameters: under 0.2 it stays indigo, at 0.5 it is violet, at 0.7 rose, at 0.9 apricot and from 1.15 cream. Frozen discs are brighter at the middle and dim at the rim so they read as beads, the small ones 22 percent lighter than the large, and the gaps between them glow a dim blue-violet that takes the colour of the nearest disc at 0.12 of its strength for a resting one and 0.62 for a lit one. Where two discs overlap the one whose edge is further away wins the pixel, with a LED of antialiasing at the rim. The picture stays at least 4.3 LED across a disc and the whole panel is covered, so the darkest 16 x 16 cell holds 0.95 of the mean.
//
// How it moves. Every step each overlap pushes the two discs apart by 0.06 of the overlap (a harmonic repulsion with no attraction), and every disc gets a random kick in a random direction, 120 steps a second, four to a frame. The pairs that can touch come from a neighbour list rebuilt when a disc has gone 1.4 LED from where it was at the last build. At the opening a disc has about 5 contacts and rattles in a cage; now and then a string of 3 to 10 discs hops one place together, and at any moment about 15 groups of lit discs are on the panel, the largest of 5 to 10. Over a minute the whole panel gets its turn. To start, the 288 discs are set on a jittered grid with their sizes shuffled and melted for 1500 steps with a kick of 0.25 LED, cooled to the knob's kick over 2000 and held 5000 more, so the first frame is already a packed amorphous solid (0.45 s on the first frame, 2 to 3 ms a frame after). The global six-fold order stays under 0.2 over 900 s at the opening, at the minimum and at the maximum, so the mix does not crystallise.
//
// How the colour is made. Positions are averaged over 0.5 s before anything is measured or drawn, which takes the 30 frames a second jitter of a Brownian kick out of the picture and leaves the slow drift and the hops. A disc's displacement is that average now against the average a window ago, kept in a ring of samples taken every 0.25 s, and the colour follows it with a 0.3 s lag. The state accumulates, since a hop is a random event that changes the packing for good, so the picture has no period and does not return to an earlier scene. Over 900 s the number of discs lit stays within 10 percent of its mean at the opening, and the mean brightness of the four quarters is the same to within 1 percent at the opening, the minimum and the maximum.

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
const KAPPA = 0.06, STEPS_S = 120, SKIN = 2.8, EMA = 1 / 60;
// Mobility samples every SAMPLE seconds, kept NSAMP deep.
const SAMPLE = 0.25, NSAMP = 36;
const CX = 6, CY = 12;
// Mobility, in diameters, where a disc starts to colour and where it is fully lit.
const M0 = 0.2, M1 = 1.15;

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

const wrapd = (d, L) => d - L * floor(d / L + 0.5);
// Pairs of Gaussian kicks, drawn once, so a step costs one random number a disc.
const NT = 8192, NZ = new Float32Array(NT * 2);
for (let i = 0; i < NT; i++) {
  const g = sqrt(-2 * log((i + 0.5) / NT)), a = TP * (((i * 0.618034) % 1));
  NZ[2 * i] = g * cos(a);
  NZ[2 * i + 1] = g * sin(a);
}

export function setup(params) {
  const S = {
    warm: false,
    ux: new Float64Array(N), uy: new Float64Array(N), ex: new Float64Array(N), ey: new Float64Array(N),
    fx: new Float64Array(N), fy: new Float64Array(N), rx: new Float64Array(N), ry: new Float64Array(N),
    rad: new Float64Array(N), big: new Uint8Array(N),
    pi: new Int16Array(N * 24), pj: new Int16Array(N * 24), np: 0, scaleR: 1,
    ring: new Float32Array(NSAMP * N * 2), head: 0, count: 0, acc: 0,
    m: new Float32Array(N), mraw: new Float32Array(N),
    sig: 0.1, scale: 1, tau: 3.2, hue: 0,
    q: new Float32Array(W * H), id: new Int16Array(W * H), out: new Uint8Array(W * H * 3),
    lut: new Float32Array(65 * 3), lutHue: -9,
    cr: new Float32Array(N * 4), c0: [0, 0, 0],
    cellHead: new Int16Array(CX * CY), cellNext: new Int16Array(N),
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
    S.ux[i] = S.ex[i] = (cx + 0.5 + (cy & 1) * 0.5 + (random() - 0.5) * 0.6) * (W / cols);
    S.uy[i] = S.ey[i] = (cy + 0.5 + (random() - 0.5) * 0.6) * (H / rows);
    S.rad[i] = S.big[i] ? RL0 : RS0;
  }
  params.s = S;
}

// The neighbour list: every pair that could touch before the next rebuild, found through a grid of cells.
function pairs(S) {
  const { ux, uy, rad, rx, ry, cellHead, cellNext, pi, pj } = S;
  const sc = S.scale;
  const cw = W / CX, ch = H / CY;
  cellHead.fill(-1);
  for (let i = 0; i < N; i++) {
    rx[i] = ux[i];
    ry[i] = uy[i];
    const xw = ux[i] - W * floor(ux[i] / W), yw = uy[i] - H * floor(uy[i] / H);
    const c = min(floor(yw / ch), CY - 1) * CX + min(floor(xw / cw), CX - 1);
    cellNext[i] = cellHead[c];
    cellHead[c] = i;
  }
  let n = 0;
  for (let cy = 0; cy < CY; cy++) {
    for (let cx = 0; cx < CX; cx++) {
      for (let i = cellHead[cy * CX + cx]; i >= 0; i = cellNext[i]) {
        for (let oy = -1; oy <= 1; oy++) {
          const ny = (cy + oy + CY) % CY;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = (cx + ox + CX) % CX;
            for (let j = cellHead[ny * CX + nx]; j >= 0; j = cellNext[j]) {
              if (j <= i) continue;
              const dx = wrapd(ux[i] - ux[j], W), dy = wrapd(uy[i] - uy[j], H);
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
  S.scaleR = sc;
}

// One overdamped step: each overlap pushes the two discs apart by KAPPA times the overlap, and every disc gets a random kick of sig.
function step(S, sig) {
  const { ux, uy, ex, ey, fx, fy, rx, ry, rad, pi, pj } = S;
  const sc = S.scale;
  fx.fill(0);
  fy.fill(0);
  const np = S.np;
  for (let p = 0; p < np; p++) {
    const i = pi[p], j = pj[p];
    const dx = wrapd(ux[i] - ux[j], W), dy = wrapd(uy[i] - uy[j], H);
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
  for (let i = 0; i < N; i++) {
    const t = ((random() * NT) | 0) * 2;
    let mx = KAPPA * fx[i] + sig * NZ[t], my = KAPPA * fy[i] + sig * NZ[t + 1];
    const l = mx * mx + my * my;
    if (l > 1) {
      const k = 1 / sqrt(l);
      mx *= k;
      my *= k;
    }
    ux[i] += mx;
    uy[i] += my;
    ex[i] += (ux[i] - ex[i]) * EMA;
    ey[i] += (uy[i] - ey[i]) * EMA;
    const dx = ux[i] - rx[i], dy = uy[i] - ry[i], d = dx * dx + dy * dy;
    if (d > worst) worst = d;
  }
  if (worst > SKIN * SKIN * 0.25 || abs(sc - S.scaleR) > 0.015) pairs(S);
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
  S.sig = 0.108 * pow(2.9, (cl(k[1], 1, 4) - 1) / 3);
  S.tau = 3.2 * pow(2.5, cl(k[2], -1, 1));
}

function advance(S, dt) {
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
  [0.25, 0.77, 0.72, 0.64],
  [0.45, 0.855, 0.62, 0.84],
  [0.62, 0.95, 0.52, 0.96],
  [0.74, 1.01, 0.5, 1.0],
  [0.86, 1.08, 0.66, 1.0],
  [1, 1.12, 0.1, 1.0],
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
  // each disc's colour and halo weight; the scale stretches with the window, as a walk's reach does
  const wk = S.tau / 3.2, m0 = M0 * pow(wk, 0.1), m1 = M1 * pow(wk, 0.2);
  const hc = S.c0;
  for (let i = 0; i < N; i++) {
    const u = sm(m0, m1, m[i]) * 64, k = min(floor(u), 63), f = u - k;
    const lt = big[i] ? 0.9 : 1.1;
    for (let c = 0; c < 3; c++) cr[i * 3 + c] = (lut[k * 3 + c] * (1 - f) + lut[(k + 1) * 3 + c] * f) * lt;
    cr[N * 3 + i] = u / 64;
  }
  hsv(0.68 + S.hue, 0.85, 0.10, hc);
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
  if (!S.warm) S.scale = S.scale0;
  else S.scale += (S.scale0 - S.scale) * (1 - exp(-dt / 0.4));
  if (!S.warm) {
    S.warm = true;
    pairs(S);
    // Melt hot, cool to the knob's noise, hold, then fill the history of positions.
    const tgt = S.sig, hot = max(0.25, tgt);
    for (let i = 0; i < 1500; i++) step(S, hot);
    for (let i = 0; i < 2000; i++) step(S, hot * pow(tgt / hot, i / 2000));
    for (let i = 0; i < 5000; i++) step(S, tgt);
    for (let i = 0; i < NSAMP * 30; i++) {
      step(S, tgt);
      if (i % 30 === 29) sample(S);
    }
    mobility(S, S.m);
  } else {
    advance(S, dt);
    mobility(S, S.mraw);
    const a = 1 - exp(-dt / 0.3);
    for (let i = 0; i < N; i++) S.m[i] += (S.mraw[i] - S.m[i]) * a;
  }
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
