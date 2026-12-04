// ===== Patternflow pattern =====
// Title:   Cup Caustic
// Family:  cupcaustic
// Idea:    A lamp circles a coffee cup seen from above and throws up to 319 rays at the cup's inner wall; each ray bounces once across the dark coffee, and where the bounced rays pile up a bright curve stands, a nephroid with two cusps when the lamp is far and a cardioid when it sits on the rim, while a second lamp on the far side draws a curve of its own.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the catacaustic of a circle, the nephroid for parallel light and the cardioid for a point on the circle (Huygens, about 1678; Tschirnhaus, about 1682, years from memory); the ray accumulation and the drawing original, pattern round 340
// Round:   340
// ===============================
// @matrix 64x128
// @knobs Mirror=-1..1, Source=0..4, Rays=-1..1, Sway=-1..1
//
// Knob 1: Mirror. The shape of the cup's wall. At 0, the opening, it is a circle 58 LED in radius, wider than the panel, so the rim shows only near the top and bottom; at 1 it narrows to an ellipse 42 LED across from the middle and 58 up, and the curve closes into two loops with their cusps inside the panel; at -1 it widens to 67 by 62 LED and the cusps slide out to the panel's edge.
// Knob 2: Source. How far off the first lamp stands, from a point on the wall at 0 (a cardioid) through 2.8 cup radii at the opening 2 to a lamp so far away that its rays run parallel at 4 (a nephroid). The second lamp does the reverse: far at 0, close to the wall at 4.
// Knob 3: Rays. How many rays leave the lit part of the wall in all, 64 at -1, 224 at 0 and 319 at 1. With few the envelope is drawn by lines you can count, with many the lines run together into a glow and the curve alone stands out.
// Knob 4: Sway. What the lamps' wandering is made of. At -1 each swings widely nearer and farther, by 0.29 in R/d, and strays 35 degrees round the cup; at 1 its distance barely moves, by 0.10, and it strays 62 degrees round.
//
// The picture. A cup seen from above, its dark coffee filling the panel, its wall a mirror. Light from each lamp reaches the far side of the wall, bounces once and crosses the coffee, and the rays are added into a 64 by 128 buffer as soft lines, 1.8 LED across near the wall and 2.7 at the far side. Where they pile up the buffer is read through a 256-step colour table from coffee brown up to white, so the caustic is the brightest line and the coffee a ray has crossed once a dim copper glow. The rim is porcelain, brighter on the first lamp's side, and the saucer beyond it a dim warm grey. This is the light a cup's wall throws back, not the net a pool floor or a lens makes.
//
// The lamps. The first circles the cup once in 93 s and the second once in 139 s the other way. Each also wanders in angle on three slow sines (130, 172 and 215 s for the first, 159, 205 and 286 s for the second) and in distance on two (27 and 44 s, 30 and 51 s), and the wall breathes by 4 percent on two more (38 and 22 s), so the curve does not come back the same.
//
// The device twin, cup-caustic.h, draws the same frames: every ray is integer arithmetic on a 4096-step sine, a stripe table for the line's soft cross-section and a 256-step colour table, the clocks count microseconds in 32 bits, and the one buffer is allocated once. The sine table is rounded in single precision, the way the device builds it.

const W = 64;
const H = 128;
const SW = 68; // the buffer has two LED of margin on every side, so a line's soft edge never needs a bounds check
const SH = 132;
const CX = 8192; // the cup's centre in Q8 LED, the middle of the panel
const CY = 16384;
const RQ = 14848; // the circle's radius, 58 LED in Q8
const GK = 7000; // brightness: the tone-map gain, times the lit arc over the ray count

// the clocks: a 32-bit phase each, its rate a microsecond and where it starts. In order: the first lamp's
// angle (3 clocks) and distance (2), the second lamp's angle (3) and distance (2), the wall's breath (2), and the
// two lamps' slow turns round the cup, the second against the first.
const RATE = [33, 25, 20, 158, 97, 27, 21, 15, 143, 84, 113, 195, 46, 31];
const PHASE = [0x54520428, 0x2801772a, 0x64f15193, 0x617cb61f, 0xe3f373c1, 0xbd7b7fc8, 0xc0cd5c58, 0x8d79938b, 0x5542b57c, 0x603e4b22, 0x8de3b238, 0x7444e19f, 0x085e08ca, 0xc85ecba2];

const SIN = new Int16Array(4096); // Q14, 4096 steps a turn, rounded in single precision as the device's table is
for (let i = 0; i < 4096; i++) SIN[i] = Math.floor(Math.fround(Math.fround(Math.sin(Math.fround(i * (Math.fround(2 * Math.PI) / 4096)))) * 16384 + 0.5));
const ACOS = new Int16Array(257); // acos(i/256) in 1/4096 turns
for (let i = 0; i <= 256; i++) ACOS[i] = Math.round((Math.acos(i / 256) * 4096) / (2 * Math.PI));
const UT = new Int32Array(130); // the lamp's R/d at Source = i/32, Q12
for (let i = 0; i < 130; i++) UT[i] = Math.round(4096 * Math.pow(Math.max(0, 4 - i / 32) / 4, 1.5));

// a ray's soft cross-section: for how far the ray has gone (4 widths), its slope (4 bins) and where it falls in a LED (64 bins), the weights of the five LEDs it touches
const SIGMA = [0.75, 0.85, 1.0, 1.15];
const T5 = new Uint8Array(4 * 4 * 64 * 5);
for (let cw = 0; cw < 4; cw++)
  for (let sb = 0; sb < 4; sb++) {
    const slope = sb * 0.25 + 0.125;
    const total = 96 * Math.sqrt(1 + slope * slope);
    for (let f = 0; f < 64; f++) {
      const m = (f + 0.5) / 64;
      const g = [-1.5 - m, -0.5 - m, 0.5 - m, 1.5 - m, 2.5 - m].map((d) => Math.exp(-(d * d) / (2 * SIGMA[cw] * SIGMA[cw])));
      const s = g[0] + g[1] + g[2] + g[3] + g[4];
      for (let j = 0; j < 5; j++) T5[((cw * 4 + sb) * 64 + f) * 5 + j] = Math.round((total * g[j]) / s);
    }
  }

// the colour of a LED from the brightness stacked on it: coffee, copper, gold, white
const LUT = new Uint8Array(256 * 3);
{
  const S = [
    [0, 30, 16, 9],
    [40, 64, 30, 13],
    [90, 150, 72, 26],
    [150, 232, 138, 44],
    [200, 255, 196, 92],
    [255, 255, 246, 214],
  ];
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (s < S.length - 2 && i > S[s + 1][0]) s++;
    for (let c = 0; c < 3; c++) LUT[i * 3 + c] = S[s][c + 1] + Math.trunc(((S[s + 1][c + 1] - S[s][c + 1]) * (i - S[s][0])) / (S[s + 1][0] - S[s][0]));
  }
}

// how the stacked brightness (0..1023) climbs the colour table: a curve that lifts the faint single-lit coffee and keeps the bright line for the pile-ups
const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.round(255 * Math.pow(i / 1023, 1.0));

// across the wall: from 0.875 to 1.625 of the wall's radius squared in 192 bins of 64 (Q14)
const NB = 192;
const FMIN = 14336;
const PRW = new Uint8Array(NB); // how much of the porcelain or saucer colour replaces the coffee
const PRA = new Uint8Array(NB); // the glow the coffee takes on near the wall, in colour-table steps
const PRC = new Uint8Array(NB * 3);
{
  const smooth = (a, b, x) => {
    const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < NB; i++) {
    const rho = Math.sqrt((FMIN + i * 64 + 32) / 16384);
    const d = (rho - 1) * 58; // LED past the wall
    PRW[i] = Math.round(255 * smooth(-0.6, 0.6, d));
    PRA[i] = Math.round(26 * Math.exp(Math.min(d, 0) / 2.5));
    const lip = [238, 222, 194];
    const lipOut = [200, 182, 156];
    const sau = [118, 96, 78];
    const sauFar = [74, 60, 50];
    for (let c = 0; c < 3; c++) {
      let v = lip[c] + (lipOut[c] - lip[c]) * smooth(0.5, 3.4, d);
      v += (sau[c] - v) * smooth(3.4, 4.6, d);
      v += (sauFar[c] - v) * smooth(5, 22, d);
      PRC[i * 3 + c] = Math.round(v);
    }
  }
}

// inside the cup the wall's profile is its first bin: the colour of every stacked brightness there, in one read
const TL0 = new Uint8Array(1024 * 3);
for (let i = 0; i < 1024; i++) {
  const v = Math.min(255, TONE[i] + PRA[0]);
  for (let c = 0; c < 3; c++) TL0[i * 3 + c] = LUT[v * 3 + c];
}

function newState() {
  return {
    acc: new Uint16Array(SW * SH),
    XT: new Int32Array(W), YT: new Int32Array(H), XH: new Int32Array(W), YH: new Int32Array(H),
    mm: 0, src: 512, n: 224, sw: 61,
    clk: Uint32Array.from(PHASE),
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const mir = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const src = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const ray = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const sway = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.mm = Math.floor(mir * 1024);
  st.src = Math.floor(src * 256);
  st.n = 224 + Math.floor(ray * (ray < 0 ? 160 : 95));
  st.sw = Math.floor(sway * 1024);

  const us = Math.round(dt * 1e6);
  for (let i = 0; i < 14; i++) st.clk[i] = (st.clk[i] + Math.imul(us, RATE[i])) >>> 0;
}

// sine of an angle given in 1/4096 turns times 65536, interpolated, Q14
function sinI(a) {
  const i = (a >> 16) & 4095, f = (a >> 8) & 255;
  const p = SIN[i], q = SIN[(i + 1) & 4095];
  return p + (((q - p) * f) >> 8);
}

// One ray's line, its ends in Q8 LED, added into the buffer five LEDs wide, wider the farther the ray has gone from the wall.
function plot(acc, x0, y0, x1, y1) {
  const xMajor = (x1 > x0 ? x1 - x0 : x0 - x1) >= (y1 > y0 ? y1 - y0 : y0 - y1);
  let a0, a1, b0, b1, amax, bmax, iMaj, iMin;
  if (xMajor) { a0 = x0; a1 = x1; b0 = y0; b1 = y1; amax = W; bmax = H; iMaj = 1; iMin = SW; }
  else { a0 = y0; a1 = y1; b0 = x0; b1 = x1; amax = H; bmax = W; iMaj = SW; iMin = 1; }
  const span = a1 - a0;
  if ((span < 0 ? -span : span) < 16) return;
  let A = a0 >> 8, last = a1 >> 8, dir = 1;
  if (span < 0) {
    dir = -1;
    if (A > amax - 1) A = amax - 1;
    if (last < 0) last = 0;
    if (A < last) return;
  } else {
    if (A < 0) A = 0;
    if (last > amax - 1) last = amax - 1;
    if (A > last) return;
  }
  const slope = Math.trunc(((b1 - b0) * 32768) / span);
  const ac = (A << 8) + 128;
  let m = (b0 + (((ac - a0) * slope) >> 15)) << 7;
  const sb = Math.min(3, (slope < 0 ? -slope : slope) >> 13) * 64;
  const d = ac > a0 ? ac - a0 : a0 - ac;
  const ms = slope * dir;
  const steps = (dir > 0 ? last - A : A - last) + 1;
  // the width class grows with d, which grows 256 a step: the steps split into four runs, one table row each
  let s1 = (6144 - d + 255) >> 8, s2 = (12288 - d + 255) >> 8, s3 = (21504 - d + 255) >> 8;
  s1 = s1 < 0 ? 0 : s1 > steps ? steps : s1;
  s2 = s2 < s1 ? s1 : s2 > steps ? steps : s2;
  s3 = s3 < s2 ? s2 : s3 > steps ? steps : s3;
  const base = 2 * SW + 2;
  for (let cw = 0, s = 0; cw < 4; cw++) {
    const end = cw === 0 ? s1 : cw === 1 ? s2 : cw === 2 ? s3 : steps;
    const tb = (cw * 256 + sb) * 5;
    for (; s < end; s++, A += dir, m += ms) {
      const k = m >> 15;
      if (k >= 0 && k < bmax) {
        const r = tb + ((m >> 9) & 63) * 5;
        const i = k * iMin + A * iMaj + base;
        acc[i - 2 * iMin] += T5[r];
        acc[i - iMin] += T5[r + 1];
        acc[i] += T5[r + 2];
        acc[i + iMin] += T5[r + 3];
        acc[i + 2 * iMin] += T5[r + 4];
      }
    }
  }
}

// One lamp: n rays from the lit part of the wall. phi is the lamp's direction from the cup's centre in 1/4096
// turns, u its R/d in Q12, a and b the wall's half-axes and ia and ib their reciprocals.
function lamp(acc, n, phi, u, a, b, ia, ib) {
  const rho8 = Math.floor(1048576 / u);
  const cph = SIN[(phi + 1024) & 4095], sph = SIN[phi];
  const Sx = CX + ((a * ((rho8 * cph) >> 14)) >> 8);
  const Sy = CY + ((b * ((rho8 * sph) >> 14)) >> 8);
  const acosU = ACOS[u >> 4];
  const arc = 4096 - 2 * acosU;
  const dth = Math.floor((arc * 65536) / n);
  let th = ((phi + acosU) & 4095) * 65536 + (dth >> 1);
  for (let k = 0; k < n; k++, th += dth) {
    const ca = sinI(th + (1024 << 16)), sa = sinI(th);
    const px = CX + ((a * ca) >> 14), py = CY + ((b * sa) >> 14);
    const nx = (b * ca) >> 14, ny = (a * sa) >> 14;
    let dx = px - Sx, dy = py - Sy;
    const m = Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy);
    if (m < 512) continue;
    const sh = 31 - Math.clz32(m) - 16;
    if (sh >= 0) { dx >>= sh; dy >>= sh; } else { dx *= 1 << -sh; dy *= 1 << -sh; }
    const dn = dx * nx + dy * ny;
    if (dn <= 0) continue;
    const nn = nx * nx + ny * ny;
    const coef = Math.trunc((2 * dn * 16384) / nn);
    let rx = dx - Math.floor((coef * nx) / 16384), ry = dy - Math.floor((coef * ny) / 16384);
    const m2 = Math.max(rx < 0 ? -rx : rx, ry < 0 ? -ry : ry);
    if (m2 === 0) continue;
    const s2 = 31 - Math.clz32(m2) - 13;
    if (s2 > 0) { rx >>= s2; ry >>= s2; }
    const rnx = (rx * ia) >> 16, rny = (ry * ib) >> 16;
    const numc = ca * rnx + sa * rny;
    if (numc >= 0) continue;
    const den = rnx * rnx + rny * rny;
    const t = Math.trunc((-numc * 8192) / den);
    plot(acc, px, py, px + ((rx * t) >> 12), py + ((ry * t) >> 12));
  }
  return arc;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const acc = st.acc;
  acc.fill(0);

  // the wall: an ellipse of half-axes a and b, breathing
  const z = st.mm;
  let fa = z >= 0 ? 4096 - ((z * 1147) >> 10) : 4096 + (((-z) * 615) >> 10);
  let fb = z >= 0 ? 4096 : 4096 + (((-z) * 246) >> 10);
  fa = (fa * (4096 + ((SIN[st.clk[10] >>> 20] * 168) >> 14))) >> 12;
  fb = (fb * (4096 + ((SIN[st.clk[11] >>> 20] * 168) >> 14))) >> 12;
  const a = (RQ * fa) >> 12, b = (RQ * fb) >> 12;
  const ia = Math.floor(1073741824 / a), ib = Math.floor(1073741824 / b);

  // two lamps, one each side of the cup: where each stands round it and its R/d
  const sn = (i) => SIN[st.clk[i] >>> 20];
  const angQ = 400 + ((300 * (st.sw + 1024)) >> 11);
  const uAmp = 400 + ((800 * (1024 - st.sw)) >> 11);
  const phi1 = (1024 + (st.clk[12] >>> 20) + ((angQ * ((sn(0) * 16 + sn(1) * 10 + sn(2) * 6) >> 5)) >> 14)) & 4095;
  const phi2 = (3072 - (st.clk[13] >>> 20) + ((angQ * ((sn(5) * 16 + sn(6) * 10 + sn(7) * 6) >> 5)) >> 14)) & 4095;
  const ui = st.src >> 3, uf = st.src & 7;
  let u1 = UT[ui] + (((UT[ui + 1] - UT[ui]) * uf) >> 3);
  u1 += (uAmp * ((sn(3) * 10 + sn(4) * 6) >> 4)) >> 14;
  let j = 70 - (ui >> 1);
  j = j < 0 ? 0 : j;
  let u2 = UT[j] + ((uAmp * ((sn(8) * 10 + sn(9) * 6) >> 4)) >> 14);
  if (u1 < 0) u1 = -u1;
  if (u1 > 4096) u1 = 8192 - u1;
  if (u1 < 205) u1 = 205;
  if (u2 < 0) u2 = -u2;
  if (u2 > 4096) u2 = 8192 - u2;
  if (u2 < 205) u2 = 205;

  const n1 = (st.n * 5) >> 3;
  const arc1 = lamp(acc, n1, phi1, u1, a, b, ia, ib);
  const arc2 = lamp(acc, st.n - n1, phi2, u2, a, b, ia, ib);

  // the wall's radius squared along each column and row, and the first lamp's side of it
  const ccx = SIN[(phi1 + 1024) & 4095], ssx = SIN[phi1];
  for (let x = 0; x < W; x++) {
    const xn = ((((x << 8) + 128 - CX) * ia) >> 16);
    st.XT[x] = (xn * xn) >> 14;
    st.XH[x] = (xn * ccx) >> 14;
  }
  for (let y = 0; y < H; y++) {
    const yn = ((((y << 8) + 128 - CY) * ib) >> 16);
    st.YT[y] = (yn * yn) >> 14;
    st.YH[y] = (yn * ssx) >> 14;
  }

  const G = Math.floor((GK * (arc1 + arc2)) / (32 * st.n));
  for (let y = 0; y < H; y++) {
    const yt = st.YT[y] - FMIN, yh = st.YH[y];
    const row = (y + 2) * SW + 2;
    for (let x = 0; x < W; x++) {
      const f = st.XT[x] + yt;
      let v = acc[row + x];
      v = ((v > 8191 ? 8191 : v) * G) >> 12;
      if (v > 1023) v = 1023;
      if (f < 64) {
        display.setPixel(x, y, TL0[v * 3], TL0[v * 3 + 1], TL0[v * 3 + 2]);
        continue;
      }
      const fbin = f >> 6 > NB - 1 ? NB - 1 : f >> 6;
      v = TONE[v] + PRA[fbin];
      if (v > 255) v = 255;
      let r = LUT[v * 3], g = LUT[v * 3 + 1], bl = LUT[v * 3 + 2];
      const w = PRW[fbin];
      if (w) {
        let hl = st.XH[x] + yh;
        hl = hl < 0 ? 0 : hl > 16384 ? 16384 : hl;
        const lm = 140 + ((hl * 116) >> 14);
        const q = fbin * 3;
        r += (((PRC[q] * lm) >> 8) - r) * w >> 8;
        g += (((PRC[q + 1] * lm) >> 8) - g) * w >> 8;
        bl += (((PRC[q + 2] * lm) >> 8) - bl) * w >> 8;
      }
      display.setPixel(x, y, r, g, bl);
    }
  }
}
