// ===== Patternflow pattern =====
// Title:   Genotype Simplex
// Family:  hardyweinberg
// Idea:    The de Finetti diagram of one gene drawn as a tall arch with its Hardy-Weinberg parabola, and 190 small populations of 80 diploids hopping through it a generation at a time, their drift, selection against or for the heterozygote and inbreeding pulling the cloud along the curve, into its middle, out to the corners or down onto the base.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Hardy-Weinberg law (Godfrey Hardy and Wilhelm Weinberg, 1908), the triangle of genotype frequencies (Bruno de Finetti, 1926), drift and inbreeding in finite populations (Sewall Wright, 1931), heterozygote advantage (Ronald Fisher, 1930), from memory, pattern round 291
// Round:   291
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Fitness=-0.3..0.3, Inbreeding=0..0.9
//
// Knob 1: Hue. Turns the colour of the allele-frequency gradient round the wheel. At 0 the left corner, the all-A population, is cyan and the right corner, all a, magenta, with blue and violet between; at 0.25 green to orange, at 0.5 rose to green, at 0.75 amber to cyan.
// Knob 2: Speed. The generation clock. At 2 each population breeds 4.4 times a second and hops its point to the new genotype frequencies in 0.2 s; at 0.2 once every 2.3 s, slow enough to read each hop and its three echoes; at 3 six and a half generations a second.
// Knob 3: Fitness. The extra fitness s of the heterozygote Aa over both homozygotes, from -0.3 to 0.3. At 0, neutral, the populations random-walk along the curve and the ones that reach a corner flash and are replaced; above 0.1 they are drawn to the top of the dome at allele frequency one half and shiver there; below -0.1 the middle is a ridge and the cloud is torn to the two bottom corners, which flash as populations are fixed.
// Knob 4: Inbreeding. The inbreeding coefficient F, 0 to 0.9. Mating no longer puts points on the parabola but on H = 2pq(1 - F), so the bright curve sinks from the dome at 104 rows to a flat arch near the base at 0.9, where the populations drift fastest, and the faint ghost of the F = 0 parabola stays behind.

const W = 64, H = 128;
const NP = 190, NS = 80;
// The diagram: allele frequency q across, heterozygosity h up. The tall
// triangle with apex at h = 1 is cut by the top of the panel; its edges rise
// 208 rows per unit of h from the two bottom corners.
const X0 = 2, X1 = 61.5, WT = X1 - X0, YB = 119, SC = 208;
const { floor, sqrt, exp, abs, min, max, round, random } = Math;
// Backdrop: floor and gain of the curtains, and the lift inside the triangle.
const BF = 0.22, BG = 0.19, IN = 1.1;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

function binom(n, p) {
  if (p <= 0) return 0;
  if (p >= 1) return n;
  let k = 0;
  for (let i = 0; i < n; i++) if (random() < p) k++;
  return k;
}

// Genotype counts of a mating population: AA, Aa; aa is the rest.
function sample(P, p, F) {
  const q = 1 - p;
  const fAA = p * p + F * p * q, fAa = 2 * p * q * (1 - F);
  P.a = binom(NS, fAA);
  const rest = NS - P.a, left = 1 - fAA;
  P.h = binom(rest, left > 1e-9 ? min(1, fAa / left) : 0);
}

function place(P) {
  P.q = (NS - P.a - P.h * 0.5) / NS;
  P.tx = X0 + P.q * WT;
  P.ty = YB - (P.h / NS) * SC;
}

function seed(P, F) {
  sample(P, 0.08 + 0.84 * random(), F);
  place(P);
  P.x = P.ox = P.tx;
  P.y = P.oy = P.ty;
  P.ex = [P.tx, P.tx, P.tx];
  P.ey = [P.ty, P.ty, P.ty];
  P.age = 0;
  P.dying = 0;
  P.hop = 9;
}

// One generation: selection on the adults, then random mating with
// inbreeding F, then N new zygotes. True when the population has fixed.
function gen(P, s, F) {
  const a = P.a / NS, h = P.h / NS, c = 1 - a - h;
  const wbar = a + h * (1 + s) + c;
  const p = (a + 0.5 * h * (1 + s)) / wbar;
  sample(P, cl(p, 0, 1), F);
  return P.h === 0 && (P.a === 0 || P.a === NS);
}

export function setup(params) {
  const pops = [];
  for (let i = 0; i < NP; i++) {
    const P = { a: 0, h: 0, q: 0, tx: 0, ty: 0, x: 0, y: 0, ox: 0, oy: 0, ex: null, ey: null, hop: 9, age: 9, dying: 0, timer: random() };
    seed(P, 0.06);
    P.age = 9;
    pops.push(P);
  }
  params.s = {
    hue: 0, speed: 2, sel: 0, F: 0.06, Fs: 0.06, warm: false, pops, flashes: [],
    cur: new Float32Array(W), R: new Float32Array(W * H), G: new Float32Array(W * H), B: new Float32Array(W * H), c: [0, 0, 0],
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.hue = k[0];
  S.speed = cl(k[1], 0.2, 3);
  S.sel = cl(k[2], -0.3, 0.3);
  S.F = cl(k[3], 0, 0.9);
  if (!S.warm) {
    // Open with the cloud already settled for these knobs: 300 generations,
    // fixed populations replaced as they would be.
    S.Fs = S.F;
    for (const P of S.pops) {
      sample(P, 0.08 + 0.84 * random(), S.F);
      for (let g = 0; g < 300; g++) if (gen(P, S.sel, S.F)) sample(P, 0.08 + 0.84 * random(), S.F);
      place(P);
      P.x = P.ox = P.tx;
      P.y = P.oy = P.ty;
      P.ex = [P.tx, P.tx, P.tx];
      P.ey = [P.ty, P.ty, P.ty];
      P.timer = random() / (2.2 * S.speed);
    }
    S.warm = true;
  }
  S.Fs += (S.F - S.Fs) * min(1, d * 6);
  const interval = 1 / (2.2 * S.speed), hopDur = min(0.2, 0.55 * interval);
  for (const P of S.pops) {
    P.age += d;
    P.hop += d;
    if (P.dying > 0) {
      P.dying -= d;
      if (P.dying <= 0) seed(P, S.F);
    } else {
      P.timer -= d;
      if (P.timer <= 0) {
        P.ex[2] = P.ex[1];
        P.ey[2] = P.ey[1];
        P.ex[1] = P.ex[0];
        P.ey[1] = P.ey[0];
        P.ex[0] = P.tx;
        P.ey[0] = P.ty;
        P.ox = P.x;
        P.oy = P.y;
        const fixed = gen(P, S.sel, S.F);
        place(P);
        P.hop = 0;
        if (fixed) {
          P.dying = 0.35;
          S.flashes.push({ x: P.tx, y: P.ty, t: 0, q: P.q });
        }
        P.timer += interval * (0.8 + 0.4 * random());
        if (P.timer < -interval) P.timer = interval * random();
      }
    }
    const u = min(1, P.hop / hopDur), e = u * u * (3 - 2 * u);
    P.x = P.ox + (P.tx - P.ox) * e;
    P.y = P.oy + (P.ty - P.oy) * e;
  }
  for (const f of S.flashes) f.t += d;
  S.flashes = S.flashes.filter((f) => f.t < 0.5);
  // The projection of the cloud on the allele-frequency axis, as the light
  // curtains behind the diagram.
  const dens = new Float32Array(W), sg = 2.4, norm = 1 / (sg * 2.5066);
  for (const P of S.pops) {
    const al = P.dying > 0 ? P.dying / 0.35 : min(1, P.age / 0.6);
    for (let x = max(0, floor(P.x - 8)); x <= min(W - 1, floor(P.x + 8)); x++) {
      const dx = x + 0.5 - P.x;
      dens[x] += al * norm * exp(-(dx * dx) / (2 * sg * sg));
    }
  }
  const a = min(1, d / 0.4);
  for (let x = 0; x < W; x++) S.cur[x] += (dens[x] - S.cur[x]) * a;
}

function add(S, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = y * W + x;
  S.R[p] += r;
  S.G[p] += g;
  S.B[p] += b;
}

function splat(S, cx, cy, sg, amp, c, core) {
  const rad = floor(sg * 2.4) + 1, inv = 1 / (2 * sg * sg);
  for (let y = floor(cy - rad); y <= floor(cy + rad); y++)
    for (let x = floor(cx - rad); x <= floor(cx + rad); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, w = exp(-(dx * dx + dy * dy) * inv) * amp;
      if (w < 0.01) continue;
      add(S, x, y, c[0] * w + core * w * w, c[1] * w + core * w * w, c[2] * w + core * w * w);
    }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const R = S.R, G = S.G, B = S.B, c = S.c, hb = S.hue + 0.48;
  const hq = (q) => hb + 0.38 * q;
  const F = S.Fs, ghost = min(1, F * 8);
  // Backdrop: the allele-frequency curtains, lit where populations stand.
  for (let x = 0; x < W; x++) {
    const q = cl((x + 0.5 - X0) / WT, 0, 1), dn = S.cur[x];
    const v = BF + BG * (1 - exp(-dn / 3.2));
    hsv(hq(q), 0.72, v, c);
    for (let y = 0; y < H; y++) {
      const shade = 0.74 + 0.26 * (y / (H - 1)), p = y * W + x;
      R[p] = c[0] * shade;
      G[p] = c[1] * shade;
      B[p] = c[2] * shade;
    }
  }
  const sE = (2 * SC) / WT, nE = 1 / sqrt(1 + sE * sE);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const X = (x + 0.5 - X0) / WT, p = y * W + x;
      if (X < -0.02 || X > 1.02) continue;
      const hh = (YB - (y + 0.5)) / SC, edge = 2 * min(X, 1 - X);
      if (hh > 0 && hh < edge) {
        R[p] *= IN;
        G[p] *= IN;
        B[p] *= IN;
      }
      const Xc = cl(X, 0, 1);
      hsv(hq(Xc), 0.5, 1, c);
      let L = 0;
      // The two edges of the triangle and its base.
      const de = abs((y + 0.5) - (YB - 2 * (X < 0.5 ? X : 1 - X) * SC)) * nE;
      if (de < 3) L += 0.2 * exp(-(de * de) / 0.9);
      if (X >= 0 && X <= 1) {
        const db = abs(y - YB);
        if (db < 3) L += 0.2 * exp(-(db * db) / 0.9);
        // The F = 0 parabola, kept as a ghost once inbreeding sinks the curve.
        const m0 = 2 * Xc * (1 - Xc), sl0 = (2 * (1 - 2 * Xc) * SC) / WT;
        const dg = abs((y + 0.5) - (YB - m0 * SC)) / sqrt(1 + sl0 * sl0);
        if (ghost > 0 && dg < 3) L += 0.2 * ghost * exp(-(dg * dg) / 0.9);
        // The equilibrium curve, h = 2pq(1 - F).
        const sl = sl0 * (1 - F), dc = abs((y + 0.5) - (YB - m0 * (1 - F) * SC)) / sqrt(1 + sl * sl);
        if (dc < 6) L += 0.62 * exp(-(dc * dc) / 1.3) + 0.16 * exp(-(dc * dc) / 13);
      }
      if (L > 0.01) {
        R[p] += c[0] * L;
        G[p] += c[1] * L;
        B[p] += c[2] * L;
      }
    }
  // The echoes of the last three generations, then the populations.
  const EB = [0.42, 0.22, 0.1];
  for (const P of S.pops) {
    if (P.dying > 0) continue;
    const al = min(1, P.age / 0.6);
    hsv(hq(P.q), 0.8, 1, c);
    for (let i = 0; i < 3; i++) splat(S, P.ex[i], P.ey[i], 0.8, EB[i] * al, c, 0);
  }
  for (const P of S.pops) {
    const al = P.dying > 0 ? P.dying / 0.35 : min(1, P.age / 0.6);
    hsv(hq(P.q), 0.75, 1, c);
    splat(S, P.x, P.y, 0.9, al, c, 0.2 * al);
  }
  for (const f of S.flashes) {
    const t = f.t / 0.5, r = 1 + 6 * t, a = (1 - t) * 0.9;
    hsv(hq(f.q), 0.25, 1, c);
    for (let y = floor(f.y - r - 2); y <= floor(f.y + r + 2); y++)
      for (let x = floor(f.x - r - 2); x <= floor(f.x + r + 2); x++) {
        const dd = sqrt((x + 0.5 - f.x) ** 2 + (y + 0.5 - f.y) ** 2) - r;
        if (abs(dd) < 1.6) {
          const w = a * exp(-(dd * dd) / 0.8);
          add(S, x, y, c[0] * w, c[1] * w, c[2] * w);
        }
      }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      display.setPixel(x, y, round(255 * min(1, R[p])), round(255 * min(1, G[p])), round(255 * min(1, B[p])));
    }
}
