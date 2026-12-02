// ===== Patternflow pattern =====
// Title:   Secretary Raster
// Family:  optimalstopping
// Idea:    Thirty trials of the secretary problem play at once as bands that scroll down the panel, each a row of 32 candidates revealed left to right and judged by the stopping rule that looks at the first 37 percent and then hires the first candidate who beats them, so the rows that hire the true best settle into a teal glow about a third of the time and the rest fade to slate, while a tally strip at the foot counts the share.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the secretary problem and its 1/e stopping rule (Dennis Lindley, 1961; Eugene Dynkin, 1963), from memory, pattern round 312
// Round:   312
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..4, Cutoff=-2..2, Trend=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel together. At 0 the cells are slate-blue. A hire flares amber and a success glows teal.
// Knob 2: Speed. 0.5 to 4 trials started a second, opening at 2, a new band every half second. At 0.5 the bands drift down one every two seconds; at 4 the panel is a fast waterfall.
// Knob 3: Cutoff. -2 to 2, opening at 0. How long the rule only looks: the look-only share of the row is 0.368 times 2 to the power of the knob. At 0 it sits at the optimum and about a third of the rows go teal; low, the rule hires almost at once and picks wrong; high, it waits so long that most rows never hire.
// Knob 4: Trend. -1 to 1, opening at 0.06. Breaks the random order: positive, the better candidates come late and the cells brighten toward the right, so the first one to beat the look is rarely the best; negative, the best hides in the look and most rows hire nobody. The teal share drops either way.

const W = 64, H = 128;
const { floor, min, max, abs, exp, round, sin, cos, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- layout -----------------------------------------------------------------
const N = 32;                 // candidates in a trial, one cell each
const CW = 2, CH = 3;         // a cell is 2 LEDs wide and 3 tall
const PITCH = 4;              // a band is its three rows and a one row line under it
const MY = 120;               // the tally strip fills y 120..127
const FADE0 = 98, FADE1 = 120;// bands fade out between these rows and are dropped at the lower one
const PLAY_T = 1.2;           // seconds a trial takes at 2 trials a second
const RING = 100;             // trials the tally remembers
const OPT = 0.368;            // the optimum look-only share, 1/e
const SCALE = 0.5;            // the share bar is full at this share

// ---- colour ---------------------------------------------------------------
const H_SLATE = 0.62, H_ICE = 0.56, H_AMBER = 0.1, H_TEAL = 0.47;
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// 1 is 200 of 255, the most any LED is given; past 0.8 the curve bends so a flare never clips flat
function tone(v) {
  if (v <= 0.8) return round(200 * (v < 0 ? 0 : v));
  return round(200 * (0.8 + 0.2 * (1 - exp(-(v - 0.8) / 0.2))));
}

// how bright a candidate of this rank shows: the best of the row is far above the rest
const LV = new Float64Array(N);
for (let r = 0; r < N - 1; r++) LV[r] = 0.38 + 0.4 * Math.pow(r / (N - 2), 1.5);
LV[N - 1] = 1;

export function setup(params) {
  params.st = null;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 4), cl(kv[2], -2, 2), cl(kv[3], -1, 1)];
}

// ---- one trial ----------------------------------------------------------------
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.732;

function newTrial(st) {
  const trend = st.ks[3];
  const sc = new Float64Array(N);
  for (let i = 0; i < N; i++) sc[i] = gauss() + trend * 3 * (i / (N - 1) - 0.5);
  const rank = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let j = 0; j < N; j++) if (sc[j] < sc[i]) r++;
    rank[i] = r;
  }
  // the rule: look at the first c without choosing, then take the first one that beats all of them
  const c = cl(round(cl(OPT * Math.pow(2, st.ks[2]), 0, 0.97) * N), 0, N - 1);
  let bestLook = -1;
  for (let i = 0; i < c; i++) if (rank[i] > bestLook) bestLook = rank[i];
  let h = -1;
  for (let i = c; i < N; i++) {
    if (rank[i] > bestLook) { h = i; break; }
  }
  let top = 0;
  for (let i = 0; i < N; i++) if (rank[i] === N - 1) top = i;
  const run = new Uint8Array(N);
  let m = 0;
  for (let i = 0; i < N; i++) { if (rank[i] > m) m = rank[i]; run[i] = m; }
  return {
    rank, run, c, h, top,
    out: h < 0 ? 0 : h === top ? 2 : 1,     // 0 hired nobody, 1 hired the wrong one, 2 hired the best
    T: PLAY_T * Math.pow(2 / st.ks[1], 0.25),
    y: 0, tau: 0, done: false, g: 0.6 + 0.8 * Math.random(), hj: (Math.random() - 0.5) * 0.03,
  };
}

function record(st, out) {
  st.ring[st.rp] = out;
  st.rp = (st.rp + 1) % RING;
  if (st.rn < RING) st.rn++;
}

function initState(params, kv) {
  const st = {
    k: clampKnobs(kv), ks: clampKnobs(kv),
    t: 0, bands: [], acc: 0, ring: new Uint8Array(RING), rp: 0, rn: 0, share: 0, cut: 12,
    fb: new Float32Array(W * H * 3),
  };
  params.st = st;
  // the tally already holds the last hundred trials at these knobs
  for (let n = 0; n < RING; n++) record(st, newTrial(st).out);
  st.share = shareOf(st);
  // and the panel is full of trials already played
  for (let n = 0; n < 4000; n++) {
    step(st, 1 / 30);
    const b = st.bands[0];
    if (b && b.y > FADE1 - 6) break;
  }
  st.share = shareOf(st);
  return st;
}

function shareOf(st) {
  let s = 0;
  for (let i = 0; i < st.rn; i++) if (st.ring[i] === 2) s++;
  return st.rn ? s / st.rn : 0;
}

function step(st, d) {
  st.t += d;
  const v = PITCH * st.ks[1] * d;
  st.acc += v;
  for (const b of st.bands) {
    b.y += v;
    if (b.y >= -1) b.tau += d;
    if (!b.done && b.tau >= b.T + 0.1) {
      b.done = true;
      record(st, b.out);
    }
  }
  while (st.acc >= PITCH) {
    st.acc -= PITCH;
    const b = newTrial(st);
    b.y = st.acc - PITCH;
    st.bands.push(b);
  }
  while (st.bands.length && st.bands[0].y >= FADE1) st.bands.shift();
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  step(st, d);
  st.share += (shareOf(st) - st.share) * (1 - exp(-d / 0.5));
  st.cut = cl(round(cl(OPT * Math.pow(2, st.ks[2]), 0, 0.97) * N), 0, N - 1);
}

// ---- draw -------------------------------------------------------------------
const cR = new Float32Array(N), cG = new Float32Array(N), cB = new Float32Array(N);
const lR = new Float32Array(N), lG = new Float32Array(N), lB = new Float32Array(N);
// the swell: [cycles a LED across, cycles a LED down, seconds a cycle, amplitude, phase]
const WAVES = [
  [0, 1 / 70, 41, 0.2, 0.7],
  [1 / 46, -1 / 90, -57, 0.15, 2.1],
  [1 / 30, 0, 29, 0.11, 4],
  [-1 / 38, 1 / 55, 37, 0.11, 1.3],
  [1 / 80, 1 / 33, -23, 0.11, 5.2],
];
const NWAVE = WAVES.length;
const SA = new Float32Array(NWAVE * W), CA = new Float32Array(NWAVE * W);
for (let k = 0; k < NWAVE; k++) {
  for (let x = 0; x < W; x++) {
    SA[k * W + x] = sin(TAU * WAVES[k][0] * x);
    CA[k * W + x] = cos(TAU * WAVES[k][0] * x);
  }
}
const rsb = new Float32Array(NWAVE), rcb = new Float32Array(NWAVE);
const mid = new Float32Array(N);       // how much of its colour the middle row of each cell keeps

// the colour of every cell and of the line under it at this moment of the trial
function paintBand(b, hs) {
  const tau = b.tau, T = b.T, c = b.c, h = b.h, rank = b.rank;
  const th = h >= 0 ? (h * T) / N : 1e9;
  const To = T + 0.06;
  const dimf = 1 - 0.55 * sstep(0, 0.22, tau - th);
  const age = tau - th;
  for (let i = 0; i < N; i++) {
    const ti = (i * T) / N;
    const r = (tau - ti) / 0.09;
    cR[i] = cG[i] = cB[i] = 0;
    lR[i] = lG[i] = lB[i] = 0;
    mid[i] = 1;
    if (r <= 0) continue;
    const rr = r > 1 ? 1 : r;
    const lv = LV[rank[i]];
    // while the trial plays
    if (i < c) hsv(H_SLATE + hs, 0.55 * rr, lv * 0.82 * rr);
    else hsv(H_ICE + hs, 0.4 * rr, lv * rr);
    let R = cr, G = cg, B = cb;
    if (i !== h) { R *= dimf; G *= dimf; B *= dimf; }
    // the running best under the cells
    const lb = LV[b.run[i]];
    if (i < c) hsv(H_SLATE + hs, 0.5, (0.1 + 0.22 * lb) * rr);
    else hsv(H_ICE + hs, 0.4, (0.1 + 0.22 * lb) * rr);
    let LR = cr * dimf, LG = cg * dimf, LB = cb * dimf;
    if (i === h || (h >= 0 && i > h)) {
      const e = i === h ? 1 : 0.55;
      hsv(H_AMBER + hs, 0.85, 0.5 * e);
      LR = cr; LG = cg; LB = cb;
    }
    if (i === h) {
      hsv(H_AMBER + hs, 0.86, 0.8 + 0.2 * exp(-age / 0.18));
      R = cr; G = cg; B = cb;
    } else if (h >= 0 && abs(i - h) <= 2 && age > 0) {
      // a flare of amber light on the neighbours
      hsv(H_AMBER + hs, 0.8, 0.3 * exp(-age / 0.14) / abs(i - h));
      R += cr; G += cg; B += cb;
    }
    // then the outcome spreads out from the hired cell, or from the end of the row if nobody was hired
    if (tau > To) {
      const o = sstep(0, 0.35, tau - To - (h >= 0 ? 0.03 * abs(i - h) : 0.012 * (N - 1 - i)));
      let TR, TG, TB, UR, UG, UB;
      if (b.out === 2) {
        if (i === h) hsv(H_TEAL + hs, 0.4, 1);
        else hsv(H_TEAL + hs, 0.82, 0.34 + 0.58 * lv);
        TR = cr; TG = cg; TB = cb;
        hsv(H_TEAL + hs, 0.8, 0.07);
        UR = cr; UG = cg; UB = cb;
      } else if (b.out === 1) {
        if (i === h) hsv(H_AMBER + hs, 0.6, 0.55);
        else if (i === b.top) hsv(H_SLATE + hs, 0.35, 0.62);
        else hsv(H_SLATE + hs, 0.3, 0.24 + 0.4 * lv);
        TR = cr; TG = cg; TB = cb;
        hsv(H_SLATE + hs, 0.3, 0.08);
        UR = cr; UG = cg; UB = cb;
      } else {
        if (i === b.top) hsv(H_SLATE + hs, 0.3, 0.55);
        else hsv(H_SLATE + hs, 0.3, 0.26 + 0.4 * lv);
        TR = cr; TG = cg; TB = cb;
        hsv(H_SLATE + hs, 0.3, 0.05);
        UR = cr; UG = cg; UB = cb;
        mid[i] = 1 - 0.4 * o;
      }
      // the row glows brightest round the candidate it was decided on
      const gl = 0.72 + 0.7 * exp(-abs(i - (b.out ? h : b.top)) / 9);
      TR *= gl; TG *= gl; TB *= gl;
      R += (TR - R) * o; G += (TG - G) * o; B += (TB - B) * o;
      LR += (UR - LR) * o; LG += (UG - LG) * o; LB += (UB - LB) * o;
    }
    cR[i] = R; cG[i] = G; cB[i] = B;
    lR[i] = LR; lG[i] = LG; lB[i] = LB;
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const hs = st.ks[0];
  const fb = st.fb;
  fb.fill(0);

  // the guide at the cutoff column, faint, full height
  const gx = st.cut * CW - 1;
  hsv(H_SLATE + hs, 0.3, 0.1);
  if (gx >= 0 && gx < W) {
    for (let y = 0; y < MY; y++) {
      const o = (y * W + gx) * 3;
      fb[o] += cr; fb[o + 1] += cg; fb[o + 2] += cb;
    }
  }

  for (const b of st.bands) {
    const fade = 1 - sstep(FADE0, FADE1, b.y);
    if (fade <= 0) continue;
    paintBand(b, hs + b.hj);
    const y0 = floor(b.y);
    for (let y = y0; y < y0 + PITCH + 1; y++) {
      if (y < 0 || y >= MY) continue;
      const oc = max(0, min(y + 1, b.y + CH) - max(y, b.y));
      const ol = max(0, min(y + 1, b.y + PITCH) - max(y, b.y + CH));
      if (oc <= 0 && ol <= 0) continue;
      const om = max(0, min(y + 1, b.y + 2) - max(y, b.y + 1));
      const wl = ol * fade * b.g;
      for (let x = 0; x < W; x++) {
        const i = (x / CW) | 0;
        const o = (y * W + x) * 3;
        const wc = (oc - om * (1 - mid[i])) * fade * b.g;
        fb[o] += cR[i] * wc + lR[i] * wl;
        fb[o + 1] += cG[i] * wc + lG[i] * wl;
        fb[o + 2] += cB[i] * wc + lB[i] * wl;
      }
    }
  }

  // the tally strip: the share of trials that hired the best, and below it who hired whom
  let s2 = 0, s1 = 0;
  for (let i = 0; i < st.rn; i++) {
    if (st.ring[i] === 2) s2++;
    else if (st.ring[i] === 1) s1++;
  }
  const n = max(1, st.rn);
  const bw = cl(st.share / SCALE, 0, 1) * W;
  const mx = (OPT / SCALE) * W;
  for (let x = 0; x < W; x++) {
    const cov = cl(bw - x, 0, 1);
    hsv(H_SLATE + hs, 0.4, 0.1);
    let R = cr, G = cg, B = cb;
    hsv(H_TEAL + hs, 0.8, 0.62);
    R += (cr - R) * cov; G += (cg - G) * cov; B += (cb - B) * cov;
    for (let y = MY + 1; y <= MY + 4; y++) {
      const o = (y * W + x) * 3;
      fb[o] = R; fb[o + 1] = G; fb[o + 2] = B;
    }
    // the strip: teal, slate, then dim for the trials that hired nobody
    const f = x / W;
    const p = f < s2 / n ? 0 : f < (s2 + s1) / n ? 1 : 2;
    if (p === 0) hsv(H_TEAL + hs, 0.8, 0.5);
    else if (p === 1) hsv(H_SLATE + hs, 0.3, 0.3);
    else hsv(H_SLATE + hs, 0.3, 0.1);
    for (let y = MY + 6; y <= MY + 7; y++) {
      const o = (y * W + x) * 3;
      fb[o] = cr; fb[o + 1] = cg; fb[o + 2] = cb;
    }
  }
  // the optimum, a thin mark across the bar
  hsv(H_AMBER + hs, 0.6, 0.55);
  for (let y = MY; y <= MY + 5; y++) {
    for (let x = 0; x < 2; x++) {
      const px = round(mx) - 1 + x;
      if (px < 0 || px >= W) continue;
      const o = (y * W + px) * 3;
      fb[o] = cr; fb[o + 1] = cg; fb[o + 2] = cb;
    }
  }

  // a slow swell of exposure drifts over the raster: five waves whose periods share no factor
  const t = st.t;
  for (let y = 0; y < H; y++) {
    for (let k = 0; k < NWAVE; k++) {
      const w = WAVES[k], b = TAU * (w[1] * y + t / w[2]) + w[4];
      rsb[k] = sin(b); rcb[k] = cos(b);
    }
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      let g = 1;
      if (y < MY) {
        for (let k = 0; k < NWAVE; k++) g += WAVES[k][3] * (SA[k * W + x] * rcb[k] + CA[k * W + x] * rsb[k]);
        if (g < 0.55) g = 0.55;
      }
      display.setPixel(x, y, tone(fb[o] * g), tone(fb[o + 1] * g), tone(fb[o + 2] * g));
    }
  }
}
