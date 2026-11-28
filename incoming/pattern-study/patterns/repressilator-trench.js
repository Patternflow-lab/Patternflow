// ===== Patternflow pattern =====
// Title:   Repressilator Trench
// Family:  repressilator
// Idea:    Eight narrow trenches hold lineages of rod-shaped bacteria that grow, divide and are pushed out of the open end, and in every cell three genes that repress one another in a ring tick round a noisy clock whose three proteins glow gold, magenta and cyan, so each rod cycles through the colour wheel, daughters inherit their mother's phase with a little partition noise, and slanted waves of colour drift down the lineages, tighten when the cells grow slowly and fall apart into a hush of white when they grow too fast for the clock to survive the dilution.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the repressilator, three transcriptional repressors wired in a ring (Michael Elowitz and Stanislas Leibler, 2000), tracked cell by cell in a mother machine, a row of dead-end trenches that keep one lineage per channel (Ping Wang and colleagues, 2010), with growth dilution turning the oscillation off past a Hopf threshold and the partition of molecules at division adding noise; pattern round 280
// Round:   280
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=1..4, Growth=-1..1, Noise=-1..1
//
// Knob 1: Hue. Added to the hue of all three reporters. At 0 the proteins are gold, magenta and cyan, and a cell goes gold, then rose-magenta, then violet to cyan, then green and back to gold; at 0.5 the wheel is half a turn round.
// Knob 2: Pace. The time-lapse rate. Cells double every 10 s at 2 where it opens, every 20 s at 1 and every 5 s at 4, and the clock runs at the same factor, so the ratio of clock to growth does not change.
// Knob 3: Growth. How fast the cells grow against the clock. The doubling time is 21 s at -1, 10 s at 0 and 4.7 s at 1, the dilution rate grows with it from 0.047 to 0.215 per clock unit, a clean ticking at -1 and nearly no tick at 1 where only noise keeps the colours turning.
// Knob 4: Noise. How few molecules the cells hold: the size of every noise term is 0.65 at -1, 1.35 where it opens and 3.1 at 1. At -1 the lineages keep in step and the colour waves run nearly straight down the trenches; at 0 they drift apart over a few doublings; at 1 neighbouring cells already disagree.
//
// What the picture is. Eight trenches 8 LED apart, each 6 LED wide inside with a 1 LED wall on either side, closed at the top and open at the bottom, as in a mother machine. A lineage of rods, 6 LED wide and 7 to 17 LED long, stacks down from the closed end, grows by about 0.07 of its length a second, splits across the middle into two and pushes everything below it down until the oldest drift out of the bottom edge and fade into the feeding channel. A rod is drawn as a capsule with a dark rim and a bright core, tinted by its three proteins, and a division shows as a pinch, then a short white flash at the new pole.
// The model. Each cell holds mRNA m and protein p of three genes, gene i repressed by the protein of gene i-1: dm/dt = alpha / (1 + p_prev^n) + alpha0 - (1 + g) m and dp/dt = beta m - (beta + g) p, with alpha 6, n 2.4, beta 0.3, alpha0 0.02, in units of the mRNA lifetime, and g the growth (dilution) rate of that cell. Without noise the ring oscillates with a period of 18 units at g = 0.1 and the oscillation dies at about g = 0.25, the Hopf point. Noise is the chemical Langevin term, nu sqrt((production + loss) / omega) dW with omega 6 for mRNA and 40 for protein and nu the Noise knob's factor, and at division each molecule goes to either daughter, which is a binomial split, drawn here as the cell's own value plus and minus a Gaussian of size sqrt(value / omega). Every cell has its own growth rate, inherited from its mother with a correlation of 0.6 and wandering a little, and its own division length, and that growth rate wanders on its own with a memory of about 30 clock units, so the clocks tick at slightly different speeds even where the noise is least.
// What is exact and what is drawn. The ring, the dilution, the noise terms and the partition are the model, run in every cell on every frame. The slow drift of the growth rate and the noise, the pinch before a division and the flash after it, and the fading of the cells in the last 12 rows are drawn. The reporters map p to brightness as (p - 0.45) / 2.5, and the colour of a cell is the weighted mean of the three reporter hues, which is why two proteins peaking together make a colour between them and three equal ones make white.

const W = 64, H = 128;
const { floor, ceil, round, sqrt, exp, log, sin, cos, min, max, abs, pow, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = () => Math.random();
function gauss() { const u = rnd() + 1e-12, v = rnd(); return sqrt(-2 * log(u)) * cos(TAU * v); }

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the layout: eight trenches, pitch 8, walls on the outer LED of each ----
const NT = 8, PITCH = 8, TOP = 3, MAXC = 22;
// ---- the circuit, in units of the mRNA lifetime ----
const ALPHA = 6, NH = 2.4, BETA = 0.3, A0 = 0.02, OM_M = 6, OM_P = 40;
const THR = 0.69;          // clock units a second at Pace 1 (K2 = 2): doubling in 10 s at g = 0.1
const LD = 16;             // LED, the length a cell divides at
const HUE = [0.88, 0.12, 0.52];   // protein 0 magenta, 1 gold, 2 cyan; they peak in the order 1, 0, 2
const PL = 0.45, PS = 2.5; // brightness of a reporter: (p - PL) / PS

const BR = new Float32Array(W * H), BG = new Float32Array(W * H), BB = new Float32Array(W * H);
const CR = new Float32Array(H), CG = new Float32Array(H), CB = new Float32Array(H), CC = new Float32Array(H);
const tmp = [0, 0, 0];

function newCell(L, lg, m, p) {
  return {
    L, ld: LD * exp(0.05 * gauss()), lg, flashT: 0, flashB: 0,
    m: Float32Array.from(m), p: Float32Array.from(p),
  };
}

export function setup(params) {
  const S = { k: null, clock: 0, ph: [rnd() * TAU, rnd() * TAU, rnd() * TAU], trench: [], g: 0.1, nu: 1 };
  for (let t = 0; t < NT; t++) {
    const m = [0.3 + 2.5 * rnd(), 0.3 + 2.5 * rnd(), 0.3 + 2.5 * rnd()], p = [0.5 + 2 * rnd(), 0.5 + 2 * rnd(), 0.5 + 2 * rnd()];
    S.trench.push([newCell(9 + 6 * rnd(), 0.25 * gauss(), m, p)]);
  }
  params.s = S;
}

// slow drift of the two things the picture is about: the growth rate against the clock and the noise
function drifts(S) {
  const t = S.clock, k = S.k;
  const g = 0.1 * pow(2, 1.1 * k[2]) * exp(0.16 * sin(0.041 * t + S.ph[0]) + 0.10 * sin(0.0173 * t + S.ph[1]));
  const nu = (0.3 + 0.7 * pow(4, 0.75 * k[3] + 0.25)) * exp(0.18 * sin(0.029 * t + S.ph[2]));
  S.g = g; S.nu = nu;
}

// one step of h clock units for every cell: the chemical Langevin ring, growth, division, washout
function step(S, h) {
  const g0 = S.g, nu = S.nu, sh = sqrt(h);
  for (let t = 0; t < NT; t++) {
    const col = S.trench[t];
    for (let c = 0; c < col.length; c++) {
      const C = col[c], m = C.m, p = C.p, g = g0 * exp(C.lg);
      const m0 = m[0], m1 = m[1], m2 = m[2], p0 = p[0], p1 = p[1], p2 = p[2];
      for (let i = 0; i < 3; i++) {
        const r = i === 0 ? p2 : i === 1 ? p0 : p1, mi = i === 0 ? m0 : i === 1 ? m1 : m2, pi = i === 0 ? p0 : i === 1 ? p1 : p2;
        const prod = ALPHA / (1 + pow(r, NH)) + A0, dec = (1 + g) * mi;
        const pp = BETA * mi, pd = (BETA + g) * pi;
        let nm = mi + (prod - dec) * h + nu * sqrt((prod + dec) / OM_M) * sh * gauss();
        let np = pi + (pp - pd) * h + nu * sqrt((pp + pd) / OM_P) * sh * gauss();
        m[i] = nm < 0 ? 0 : nm;
        p[i] = np < 0 ? 0 : np;
      }
      C.L *= exp(g * h);
      C.lg += -C.lg * h / 30 + 0.065 * sh * gauss();   // a cell's growth rate wanders, and with it the speed of its clock
    }
    // divisions: the upper daughter keeps the place, the lower is new
    for (let c = 0; c < col.length && col.length < MAXC; c++) {
      const C = col[c];
      if (C.L < C.ld) continue;
      const f = cl(0.5 + 0.03 * gauss(), 0.42, 0.58);
      const lo = newCell(C.L * (1 - f), 0.6 * C.lg + 0.22 * gauss(), C.m, C.p);
      for (let i = 0; i < 3; i++) {
        const dm = 0.5 * nu * sqrt(C.m[i] / OM_M) * gauss(), dp = 0.5 * nu * sqrt(C.p[i] / OM_P) * gauss();
        lo.m[i] = max(0, C.m[i] - dm); C.m[i] = max(0, C.m[i] + dm);
        lo.p[i] = max(0, C.p[i] - dp); C.p[i] = max(0, C.p[i] + dp);
      }
      C.L *= f; C.ld = LD * exp(0.05 * gauss());
      C.flashB = 1; lo.flashT = 1;
      col.splice(c + 1, 0, lo);
      c++;
    }
    // washout: whatever starts below the last row is gone
    let y = TOP;
    for (let c = 0; c < col.length; c++) {
      if (y > H - 1 && c > 0) { col.length = c; break; }
      y += col[c].L;
    }
  }
}

function advance(S, d, speed) {
  const th = d * THR * speed;
  const n = max(1, ceil(th / 0.045)), h = th / n;
  drifts(S);
  for (let i = 0; i < n; i++) step(S, h);
  S.clock += d;
  for (let t = 0; t < NT; t++) for (const C of S.trench[t]) {
    C.flashT = max(0, C.flashT - d / 0.6);
    C.flashB = max(0, C.flashB - d / 0.6);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  let first = false;
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    first = true;
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  const speed = cl(S.k[1], 1, 4) / 2;
  if (first) {
    // a time lapse that has been running a while: the trenches already full, the clocks already out of step
    for (let i = 0; i < 1600; i++) advance(S, 0.1, 1);
    return;
  }
  advance(S, d, speed);
}

// the colour a cell shows from its three proteins
function cellColour(C, k1, o) {
  let sx = 0, sy = 0, sw = 0, fmax = 0;
  for (let i = 0; i < 3; i++) {
    const f = cl((C.p[i] - PL) / PS, 0, 1), w = f * f, a = TAU * (HUE[i] + k1);
    sx += w * cos(a); sy += w * sin(a); sw += w;
    if (f > fmax) fmax = f;
  }
  const clean = sw > 1e-6 ? sqrt(sx * sx + sy * sy) / sw : 0;
  const hue = sw > 1e-6 ? atan2(sy, sx) / TAU : 0;
  hsv(hue, 0.42 + 0.58 * clean, 0.2 + 0.8 * pow(fmax, 0.8), o);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const k1 = S.k[0];
  // the dim trench and its walls
  for (let y = 0; y < H; y++) {
    const f = y / (H - 1);
    for (let x = 0; x < W; x++) {
      const i = y * W + x, lx = x % PITCH, wall = lx === 0 || lx === PITCH - 1 || y < TOP;
      if (wall) { BR[i] = 24 + 6 * (1 - f); BG[i] = 30 + 6 * (1 - f); BB[i] = 46 + 8 * (1 - f); }
      else { BR[i] = 6 + 2 * f; BG[i] = 9 + 3 * f; BB[i] = 17 + 5 * f; }
    }
  }
  for (let t = 0; t < NT; t++) {
    const x0 = t * PITCH + 1, cx = x0 + 3;
    CC.fill(0);
    let y = TOP;
    const col = S.trench[t];
    for (let c = 0; c < col.length; c++) {
      const C = col[c], top = y + 0.5, bot = y + C.L - 0.5, mid = 0.5 * (top + bot);
      y += C.L;
      cellColour(C, k1, tmp);
      const pinch = sm(0.80, 0.97, C.L / C.ld);
      const ya = max(0, floor(top - 1)), yb = min(H - 1, ceil(bot + 1));
      const ay = top + 3, by = max(ay, bot - 3);
      for (let py = ya; py <= yb; py++) {
        const yy = py + 0.5;
        const fade = 1 - 0.85 * sm(H - 16, H - 1, py);
        for (let px = x0; px < x0 + 6; px++) {
          const xx = px + 0.5, ey = yy < ay ? ay : yy > by ? by : yy, dx = xx - (cx + 0.5), dy = yy - ey;
          const d = sqrt(dx * dx + dy * dy) - 3, cov = cl(0.5 - d, 0, 1);
          if (cov <= 0) continue;
          const depth = cl(-d / 3, 0, 1);
          let shade = 0.42 + 0.58 * pow(depth, 0.55);
          // the septum closing before a division
          const dm = abs(yy - mid);
          if (pinch > 0 && dm < 1.2) shade *= 1 - 0.85 * pinch * (1 - dm / 1.2);
          const white = 0.22 * depth * depth;
          let r = (tmp[0] * (1 - white) + white) * shade * 255 * fade, g = (tmp[1] * (1 - white) + white) * shade * 255 * fade, b = (tmp[2] * (1 - white) + white) * shade * 255 * fade;
          // the flash at a fresh pole
          let fl = 0;
          if (C.flashT > 0 && yy - top < 2.2) fl = C.flashT * (1 - (yy - top) / 2.2);
          if (C.flashB > 0 && bot - yy < 2.2) fl = max(fl, C.flashB * (1 - (bot - yy) / 2.2));
          if (fl > 0) { r += (255 - r) * fl * 0.8; g += (255 - g) * fl * 0.8; b += (255 - b) * fl * 0.8; }
          const i = py * W + px;
          BR[i] += (r - BR[i]) * cov; BG[i] += (g - BG[i]) * cov; BB[i] += (b - BB[i]) * cov;
          if (px === x0 + 2) { CR[py] = r; CG[py] = g; CB[py] = b; CC[py] = cov; }
        }
      }
    }
    // the fluorescence leaks a little into the walls beside a cell
    for (let py = 0; py < H; py++) {
      if (CC[py] <= 0) continue;
      const a = 0.16 * CC[py];
      let i = py * W + t * PITCH;
      BR[i] += CR[py] * a; BG[i] += CG[py] * a; BB[i] += CB[py] * a;
      i = py * W + t * PITCH + PITCH - 1;
      BR[i] += CR[py] * a; BG[i] += CG[py] * a; BB[i] += CB[py] * a;
    }
  }
  for (let i = 0; i < W * H; i++) {
    const r = BR[i], g = BG[i], b = BB[i];
    display.setPixel(i % W, (i / W) | 0, r > 255 ? 255 : r | 0, g > 255 ? 255 : g | 0, b > 255 ? 255 : b | 0);
  }
}
