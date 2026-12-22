// ===== Patternflow pattern =====
// Title:   Ripple Blocks
// Family:  isometric
// Idea:    A long slab of square columns in 2:1 isometric rises and falls with the sum of four travelling plane waves and two circular ripples, every column one flat-coloured light top, mid left face and dark right face with a hard cast shadow, standing on a plinth in a deep backdrop.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: 2:1 dimetric pixel-art block rendering drawn back to front with the painter's algorithm, the way early isometric games and architectural axonometrics draw a height field as columns (from memory); the wave sum is original, pattern round 330
// Round:   330
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Grain=-1..1, Relief=0..1
//
// Knob 1: Hue. Turns the whole palette, backdrop and plinth round the colour wheel. At 0 the crests are amber, the middle is sand and sea green and the troughs are deep teal.
// Knob 2: Speed. How fast the waves travel. At 2 (the opening) the four plane waves run at 0.45, 0.63, 0.77 and 0.32 columns a second; at 0.2 they crawl at a tenth of that, and the slow clocks that bend them still run at 55 percent of their opening rate.
// Knob 3: Grain. The wavelength of the dominant wave: 15 columns of ground at -1 (a few broad swells), 7.5 at 0 (the opening) and 3.75 at 1 (a choppy field of single blocks). It is smoothed over 0.3 s, so turning it slides the landscape and does not jump it.
// Knob 4: Relief. The swing of the waves, 2.6 LED at 0 (a tiled floor where only now and then a block stands one step up), 8.8 LED at the opening (steps of two and three blocks) and 17 LED at 1 (towers four blocks high that hide the troughs behind them).
//
// The slab is drawn in 2:1 dimetric: the top of a column is a diamond 8 LED wide and 4 tall, and
// one LED of height is one LED up the screen. The footprint is a strip of the diamond lattice: 49
// rows 2 LED apart, 7 columns in a row and 6 in the next, 319 columns in all, about 8.5 by 34
// columns of ground, so the slab runs down the standing panel from y = 12 to y = 120, its plinth reaching y = 127, and is 56 LED
// wide. Rows are drawn from the far end to the near end and each column paints its top, its left
// face and its right face down to the slab floor (8 LED below zero), which is the painter's
// algorithm. Every face is one flat colour: the top takes its colour from the palette, the left face
// is 0.7 of it and the right face 0.45. The slab is slightly darker toward the far end (0.9 to 1).
// A ring of plinth columns one column wider than the slab sits at floor level and 4 LED thick, in
// slate, and the backdrop is a flat deep teal of the same palette.
// Heights are whole blocks of 4 LED. The height of a column is Relief times the sum of four plane
// waves and two ripples, plus 0.3 of Relief, rounded to a block, from one block under zero to four
// above. The four plane waves have wavelengths of 1, 0.66, 0.44 and 1.7 times the Grain wavelength
// and weights of 0.38, 0.28, 0.14 and 0.30; each keeps a direction, a wavelength and a weight that
// wander on clocks of 22 to 97 s (the second sine of each is 1.6 times slower) that do not divide each other (two sines to a clock, the second at
// the golden ratio of the first), and its phase is a running sum of the rate it has had, so the
// wave keeps travelling when its wavelength changes. A ripple is a ring wave from a centre that
// wanders over the slab on a Lissajous path of unrelated periods, and fades with distance; the two
// have wavelengths of 0.8 and 1.2 times the Grain wavelength and weights of 0.22 and 0.18.
// The top colour is the palette at the same height. Steps of the colour are half a block (2 LED)
// tall when Relief is high and finer, down to 1.3 LED, when it is low, so a flat floor still shows
// a few tones. The whole
// palette position also drifts by plus or minus 0.07 on two slow clocks, so the crest colour slides
// between amber, coral and sand over minutes.
// Light comes from the upper left, along the -i axis. A column is in shadow when one of the five
// columns upstream of it is higher than the line that falls 3 LED a column from the top of that
// one; its top then takes a darker, cooler flat tone and so does its left face, and the plinth is
// shaded the same way.

const W = 64, H = 128;
const A = 4, B = 2; // half the tile width and half the tile height: 2:1
const X0 = 32, Y0 = 14;
const KS = 6, KP = 7; // widest column of the slab and of the plinth ring
const S1 = 48; // rows 0..S1
const D = 8, PL = 4; // slab floor depth below 0, and plinth thickness below that
const RISE = 3, REACH = 5; // shadow: LED the light drops a column, columns searched
const ZMAX = 16;
const U = 4; // LED of one height step
const TAU = Math.PI * 2;
const OPEN = [0, 2, 0, 0.06];

// 2:1 diamond, pixel by pixel: the rows a column of the 8 wide tile covers on top,
// counted from the tile centre row. The faces start where the top stops.
const T0 = [0, -1, -1, -2, -2, -1, -1, 0];
const T1 = [0, 1, 1, 2, 2, 1, 1, 0];

// plane waves: direction, wobble of the direction, wavelength relative to the Grain wavelength,
// speed in columns a second, amplitude, and the three clocks (direction, wavelength, amplitude)
const PW = [
  { th: 0.35, dth: 0.8, rel: 1.0, v: 0.5, a: 0.38, pt: 33.1, pl: 61.1, pa: 83.7, o: 0.0 },
  { th: 1.9, dth: 0.75, rel: 0.66, v: 0.7, a: 0.28, pt: 41.9, pl: 37.7, pa: 71.3, o: 1.3 },
  { th: 3.4, dth: 0.9, rel: 0.44, v: 0.85, a: 0.14, pt: 22.3, pl: 53.1, pa: 43.9, o: 2.6 },
  { th: 5.0, dth: 0.7, rel: 1.7, v: 0.35, a: 0.3, pt: 62.5, pl: 41.9, pa: 67.7, o: 4.1 },
];
// ripples: wavelength relative, speed, amplitude, path clocks and sizes
const RP = [
  { rel: 0.8, v: 0.9, a: 0.22, fx: 1 / 71.9, fy: 1 / 53.3, rx: 3.6, ry: 12, px: 0.4, py: 2.0, pa: 79.1 },
  { rel: 1.2, v: 0.8, a: 0.18, fx: 1 / 43.7, fy: 1 / 97.1, rx: 3.0, ry: 14, px: 3.3, py: 5.1, pa: 57.3 },
];

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const G = 1.618; // second clock of each wobble runs at the golden ratio of the first
// the wobbles: two sines of unrelated period, 0.6 and 0.4 of the swing
const wob = (t, p, o) => 0.6 * Math.sin(TAU * t / p + o) + 0.4 * Math.sin(TAU * t / (p * G) + o * 2.3 + 1);
const waveLen = (lam, w, t) => cl(lam * w.rel * (1 + 0.28 * wob(t, w.pl, w.o)), 2.8, 40);

// palette stops, from the deep end to the bright end
const STOPS = [
  [0.0, 10, 48, 86],
  [0.25, 14, 118, 128],
  [0.45, 88, 178, 160],
  [0.62, 226, 214, 160],
  [0.8, 246, 184, 84],
  [1.0, 236, 110, 76],
];

function palette(t, out) {
  t = cl(t, 0, 1);
  let i = 1;
  while (i < STOPS.length - 1 && STOPS[i][0] < t) i++;
  const a = STOPS[i - 1], b = STOPS[i];
  const f = (t - a[0]) / (b[0] - a[0]);
  out[0] = a[1] + (b[1] - a[1]) * f;
  out[1] = a[2] + (b[2] - a[2]) * f;
  out[2] = a[3] + (b[3] - a[3]) * f;
}

export function setup(params) {
  params.t = 0;
  params.ph = [0, 0, 0, 0, 0, 0];
  params.init = false;
  params.hue = 0;
  params.sp = 1;
  params.lam = 7.5;
  params.amp = 6;
  params.fb = new Uint8Array(W * H * 3);
  params.hq = new Int16Array(0);
  params.nh = new Float32Array(0);
  params.raw = new Float32Array(0);
  params.stat = null;
}

function ampOf(v) {
  return 2.6 + 14.4 * Math.pow(cl(v, 0, 1), 0.3);
}
function lamOf(g) {
  return 7.5 * Math.pow(2, -g);
}

export function update(dt, input, params) {
  const k = input.knobValues || OPEN;
  const hue = k[0], sp = k[1] / 2, lam = lamOf(k[2]), amp = ampOf(k[3]);
  if (!params.init) {
    params.init = true;
    params.hue = hue; params.sp = sp; params.lam = lam; params.amp = amp;
    params.t = 11;
  }
  const f = 1 - Math.exp(-dt / 0.3);
  params.hue = hue;
  params.sp += (sp - params.sp) * f;
  params.lam += (lam - params.lam) * f;
  params.amp += (amp - params.amp) * f;
  // the waves travel with Speed; the slow clocks that bend them keep a floor of half the opening
  // rate so the slab still changes its mind when Speed is at its lowest
  const ds = dt * params.sp * 0.9;
  params.t += dt * (0.5 + 0.5 * params.sp);
  const t = params.t;
  for (let n = 0; n < PW.length; n++) {
    const w = PW[n];
    const l = waveLen(params.lam, w, t);
    params.ph[n] = (params.ph[n] + ds * TAU * w.v / l) % TAU;
  }
  for (let m = 0; m < RP.length; m++) {
    const r = RP[m];
    const l = cl(params.lam * r.rel, 2.8, 40);
    params.ph[4 + m] = (params.ph[4 + m] + ds * TAU * r.v / l) % TAU;
  }
}

export function draw(display, params, time) {
  const t = params.t;
  // ---- the waves of this frame
  const ws = [];
  for (let n = 0; n < PW.length; n++) {
    const w = PW[n];
    const th = w.th + w.dth * wob(t, w.pt, w.o * 1.7);
    const l = waveLen(params.lam, w, t);
    const a = w.a * (0.6 + 0.4 * wob(t, w.pa, w.o * 0.9));
    const kk = TAU / l;
    ws.push(Math.cos(th) * kk, Math.sin(th) * kk, params.ph[n], a);
  }
  const rs = [];
  for (let m = 0; m < RP.length; m++) {
    const r = RP[m];
    const l = cl(params.lam * r.rel, 2.8, 40);
    const a = r.a * (0.6 + 0.4 * wob(t, r.pa, r.py));
    rs.push(
      r.rx * wob(t, 1 / r.fx, r.px) * 2.2, // centre i
      r.ry * wob(t, 1 / r.fy, r.py), // centre j
      TAU / l, params.ph[4 + m], a);
  }
  // ---- heights
  const C0 = -(KP + REACH + 1), C1 = KP + 1, R0 = -REACH - 2, R1 = S1 + 4;
  const CW = C1 - C0 + 1, RH = R1 - R0 + 1;
  if (params.hq.length !== CW * RH) {
    params.hq = new Int16Array(CW * RH);
    params.nh = new Float32Array(CW * RH);
    params.raw = new Float32Array(CW * RH);
  }
  const hq = params.hq, nhA = params.nh;
  hq.fill(-D);
  // The sum is taken as it comes, then centred on the mean of the slab and scaled by its spread, with
  // both run through a low pass of about 0.7 s. However the waves line up, a long wave that lifts the
  // whole slab or a weight that fades does not flatten the picture or push it all to one colour.
  const amp = params.amp;
  const half = S1 / 4;
  const raw = params.raw;
  let n0 = 0, m1 = 0, m2 = 0;
  for (let s = 0; s <= S1; s++) {
    for (let c = -KS; c <= KS; c++) {
      if (((c + s) & 1) !== 0) continue;
      const i = (s + c) / 2 - half, j = (s - c) / 2 - half;
      let sum = 0;
      for (let n = 0; n < 4; n++) {
        const q = n * 4;
        sum += ws[q + 3] * Math.sin(ws[q] * i + ws[q + 1] * j - ws[q + 2]);
      }
      for (let m = 0; m < 2; m++) {
        const q = m * 5;
        const di = i - rs[q], dj = j - rs[q + 1];
        const r = Math.sqrt(di * di + dj * dj);
        sum += rs[q + 4] * Math.sin(rs[q + 2] * r - rs[q + 3]) / (1 + r * 0.07);
      }
      raw[n0++] = sum;
      m1 += sum;
      m2 += sum * sum;
    }
  }
  m1 /= n0;
  const sd = Math.sqrt(Math.max(1e-6, m2 / n0 - m1 * m1));
  if (!params.stat) params.stat = [m1, sd];
  params.stat[0] += (m1 - params.stat[0]) * 0.05;
  params.stat[1] += (sd - params.stat[1]) * 0.05;
  const mu = params.stat[0], inv = 0.4 / Math.max(0.05, params.stat[1]);
  // the colour steps are half a block when the relief is high, and finer when it is low,
  // so a flat floor still shows a few tones
  const uc = cl(amp * 0.4, 1.3, 2);
  n0 = 0;
  for (let s = 0; s <= S1; s++) {
    for (let c = -KS; c <= KS; c++) {
      if (((c + s) & 1) !== 0) continue;
      const idx = (s - R0) * CW + (c - C0);
      const sum = (raw[n0++] - mu) * inv; // about +-0.8 at the ends
      const hc = sum * amp + 0.3 * amp;
      let z = U * Math.round(hc / U);
      z = z < -D + U ? -D + U : z > ZMAX ? ZMAX : z;
      hq[idx] = z;
      const hcq = uc * Math.round(hc / uc);
      nhA[idx] = cl(0.5 + 0.75 * (hcq / amp - 0.3), 0, 1);
    }
  }
  // ---- colours
  const fb = params.fb;
  const hr = params.hue * TAU, ch = Math.cos(hr), sh = Math.sin(hr);
  const rot = (c3) => {
    const r = c3[0], g = c3[1], b = c3[2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const ii = 0.596 * r - 0.274 * g - 0.322 * b;
    const qq = 0.211 * r - 0.523 * g + 0.312 * b;
    const i2 = ii * ch - qq * sh, q2 = ii * sh + qq * ch;
    c3[0] = cl(y + 0.956 * i2 + 0.621 * q2, 0, 255);
    c3[1] = cl(y - 0.272 * i2 - 0.647 * q2, 0, 255);
    c3[2] = cl(y - 1.106 * i2 + 1.703 * q2, 0, 255);
    return c3;
  };
  const drift = 0.07 * wob(t, 97.3, 0.3);
  const LUT = [];
  const tmp = [0, 0, 0];
  for (let q = 0; q < 64; q++) {
    palette(0.05 + 0.72 * (q / 63) + drift, tmp);
    LUT.push(rot([tmp[0], tmp[1], tmp[2]]));
  }
  const bgc = rot([8 * 1.1, 52 * 0.8, 82 * 0.8]);
  const bg = [bgc[0] * 0.8, bgc[1] * 0.8, bgc[2] * 0.8];
  const pl = rot([86, 100, 116]);
  const tint = rot([22, 26, 84]);
  // backdrop
  for (let p = 0; p < W * H; p++) {
    fb[p * 3] = bg[0]; fb[p * 3 + 1] = bg[1]; fb[p * 3 + 2] = bg[2];
  }
  const put = (x, y, c) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const o = (y * W + x) * 3;
    fb[o] = c[0]; fb[o + 1] = c[1]; fb[o + 2] = c[2];
  };
  const col = (xc, yc, h, ct, cl3, cr) => {
    for (let k = 0; k < 8; k++) {
      const x = xc - 4 + k;
      const y0 = yc + T0[k], y1 = yc + T1[k];
      for (let y = y0; y < y1; y++) put(x, y, ct);
      const fc = k < 4 ? cl3 : cr;
      const e = y1 + h;
      for (let y = y1; y < e; y++) put(x, y, fc);
    }
  };
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const shade = (c, k, tk) => [c[0] * k + tint[0] * tk, c[1] * k + tint[1] * tk, c[2] * k + tint[2] * tk];
  for (let s = -1; s <= S1 + 2; s++) {
    for (let c = -KP; c <= KP; c++) {
      if (((c + s) & 1) !== 0) continue;
      const inSlab = s >= 0 && s <= S1 && c >= -KS && c <= KS;
      const idx = (s - R0) * CW + (c - C0);
      const z = hq[idx];
      // shadow
      let shad = false;
      for (let m = 1; m <= REACH && !shad; m++) {
        const cc = c - m, ss = s - m;
        if (cc < C0 || ss < R0) break;
        if (hq[(ss - R0) * CW + (cc - C0)] - m * RISE > z) shad = true;
      }
      const xc = X0 + c * A, yc = Y0 + s * B - z;
      if (inSlab) {
        const nh = nhA[idx];
        const lc = LUT[Math.round(nh * 63)];
        const fog = 0.9 + 0.1 * (s / S1);
        if (shad) col(xc, yc, z + D, shade(lc, 0.46 * fog, 0.3), shade(lc, 0.5 * fog, 0.28), mul(lc, 0.45 * fog));
        else col(xc, yc, z + D, mul(lc, fog), mul(lc, 0.7 * fog), mul(lc, 0.45 * fog));
      } else if (shad) col(xc, yc, PL, shade(pl, 0.55, 0.2), shade(pl, 0.4, 0.2), mul(pl, 0.3));
      else col(xc, yc, PL, pl, mul(pl, 0.7), mul(pl, 0.45));
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
    }
  }
}
