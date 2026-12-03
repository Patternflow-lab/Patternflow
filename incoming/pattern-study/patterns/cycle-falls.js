// ===== Patternflow pattern =====
// Title:   Cycle Falls
// Family:  colorcycle
// Idea:    A switchback of stone ledges stands still while the water on it flows, because the picture is a fixed map of colour indices and only the palette turns, each region at its own speed and some of them backwards.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: palette (colour table) cycling, as in 8-bit games and Deluxe Paint animation, and the animated scenes of Mark Ferrari (from memory); simplified: no scene, no dithering, the ramps are cut into hard bands and every region is a plain rectangle or an ellipse
// Round:   330
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3.5, Ledges=4..9, Ember=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every ramp round the colour wheel together; at 0 the water is blue-teal, the seams are red to amber and the stone is dark blue.
// Knob 2: Speed. 0.4 to 3.5, opening at 2. How fast the palette turns. At 1 a fall steps 1.6 to 2.3 colours a second, a ledge 1.05 to 1.55, the pool 0.95 and an ember seam 1.0 to 1.6, and a step is 2 to 3 LED of band, so at the opening the water on a fall slides about 9 LED a second and at 0.4 the slowest fall still moves a band 1.5 LED a second.
// Knob 3: Ledges. 4 to 9, opening at 4. How many ledges the water drops over. The 104 LED above the pool are shared out evenly, so a ledge is 26 LED tall at 4 and 11.5 at 9, and the whole stack slides smoothly through the numbers in between.
// Knob 4: Ember. 0 to 1, opening at 0.06. How much of the channel runs on the hot ramp. At 0 only a seam 3 to 4 LED tall at each lip is hot; at 1 the amber has run back along most of every ledge, down most of every fall and out to a half disc in the pool, and the blue is what is left upstream.
//
// The picture is a map of colour indices, 64 by 128, and no LED in it ever moves. The colour of an LED
// is its region's ramp at (index minus that region's shift), and the shifts are the only thing on the
// clock. The map is rebuilt when Ledges or Ember move and, for the weathering, every 0.35 s; a frame
// is a table lookup per LED.
// The panel is a switchback channel cut in dark stone. Ledge 0 is a run of water along the top edge,
// flowing right. It drops down a fall on the right, runs left along ledge 1, drops down a fall on the
// left, and so on, with a slab of stone between every two runs. The last fall lands in a pool 22 LED
// deep across the bottom. A water LED with stone to its side or above is a pale rim that does not turn,
// and the stone beside an amber region has a dim amber glow, also still. The stone is three dark
// tones cut from a smooth random field, never cycled.
// Index in each region. A fall counts down the fall, 0.44 a LED, with a sideways wobble of about one
// step, so its bands are 2 to 3 LED tall and bend. A ledge counts along the flow, 0.36 a LED, and
// tilts a little with height. The pool counts elliptical distance, 0.38 a LED and 1.3 times as steep
// up and down, from the nearest of three ripple sources: one at the foot of the last fall and two
// that wander on clocks of 71 to 110 s. A seam counts 0.5 a LED away from the lip along the ledge
// and up the fall, so it turns against the water beside it; in the pool it counts inward.
// A ramp has 5 to 9 hard colours. Fall and seam ramps are sawtooth, a dark tail and a bright crest
// that leads; ledge and pool ramps go dark, bright, dark. Every ledge, every fall and every seam has
// its own shift and its own ramp length, and its rate wanders by up to 67 percent on three sines
// with periods from 11 s to 215 s that do not divide each other, so the phases of the regions never
// line up twice.
// Weathering, on clocks of 53 to 167 s: each lip creeps up to 1.6 LED, a ledge grows and thins by 1,
// each fall widens and narrows between 10 and 16 LED and slides 1.5 LED, the bend of every band
// drifts, the ripple sources wander.

const W = 64, H = 128, N = W * H;
const { floor, ceil, sin, cos, sqrt, min, max, abs, exp, round, PI } = Math;
const TAU = 2 * PI;
const MAXT = 10;
const HP = 104; // top of the pool
const NS = 1 + MAXT * 3 + 2;
const S_POOL = 1 + MAXT * 3, S_POOLE = S_POOL + 1;

const FALLR = [1.6, 2.0, 1.8, 2.2, 1.9, 2.1, 1.7, 2.3, 2.0, 1.8];
const RUNR = [1.05, 1.3, 1.2, 1.5, 1.1, 1.4, 1.25, 1.55, 1.1, 1.35];
const EMBR = [1.3, 1.0, 1.55, 1.1, 1.4, 1.05, 1.6, 1.2, 1.5, 1.0];
const FALLL = [6, 7, 6, 8, 7, 6, 7, 8, 6, 7];
const RUNL = [8, 9, 7, 8, 9, 7, 8, 9, 7, 8];
const EMBL = [5, 6, 5, 6, 6, 5, 6, 5, 6, 5];

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

function hsv(h, s, v, out, o) {
  h = h - floor(h);
  const i = floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const k = i % 6;
  const r = k === 0 ? v : k === 1 ? q : k === 2 ? p : k === 3 ? p : k === 4 ? t : v;
  const g = k === 0 ? t : k === 1 ? v : k === 2 ? v : k === 3 ? q : k === 4 ? p : p;
  const b = k === 0 ? p : k === 1 ? p : k === 2 ? t : k === 3 ? v : k === 4 ? v : q;
  out[o] = round(r * 255);
  out[o + 1] = round(g * 255);
  out[o + 2] = round(b * 255);
}

const tri = (t) => (t < 0.5 ? t * 2 : 2 - t * 2);

// type 0 fall, 1 run, 2 ember, 3 pool
function rampColor(type, i, L, hw, he, out, o) {
  if (type === 0) {
    const t = i / (L - 1);
    hsv(hw + 0.1 - 0.14 * t, 0.95 - 0.75 * Math.pow(t, 2.5), 0.26 + 0.74 * Math.pow(t, 1.2), out, o);
  } else if (type === 1) {
    const q = tri((i + 0.5) / L);
    hsv(hw + 0.03 - 0.08 * q, 0.92 - 0.45 * q * q * q, 0.22 + 0.7 * Math.pow(q, 1.2), out, o);
  } else if (type === 2) {
    const t = i / (L - 1);
    hsv(he - 0.07 + 0.11 * t, 0.97 - 0.72 * t * t * t, 0.6 + 0.4 * t, out, o);
  } else {
    const q = tri((i + 0.5) / L);
    hsv(hw + 0.07 - 0.1 * q, 0.9 - 0.45 * q * q * q, 0.16 + 0.72 * Math.pow(q, 1.3), out, o);
  }
}

function slotInfo(s) {
  // returns [type, L, rate, tier]
  if (s === S_POOL) return [3, 7, 0.95, 0];
  if (s === S_POOLE) return [2, 6, 1.4, 0];
  const t = floor((s - 1) / 3), k = (s - 1) % 3;
  if (k === 0) return [1, RUNL[t], RUNR[t], t];
  if (k === 1) return [0, FALLL[t], FALLR[t], t];
  return [2, EMBL[t], EMBR[t], t];
}

function buildPalette(p) {
  const hw = p.hue + 0.545, he = p.hue + 0.075;
  for (let s = 1; s < NS; s++) {
    const type = p.slotType[s], L = p.slotL[s], b = p.slotBase[s];
    for (let i = 0; i < L; i++) rampColor(type, i, L, hw, he, p.pal, (b + i) * 3);
  }
  const st = p.stat;
  hsv(hw + 0.06, 0.5, 0.15, st, 0);
  hsv(hw + 0.06, 0.5, 0.22, st, 3);
  hsv(hw + 0.06, 0.5, 0.3, st, 6);
  hsv(hw, 0.35, 0.68, st, 9); // rim
  hsv(hw, 0.12, 1.0, st, 12); // bright rim
  hsv(he, 0.85, 0.36, st, 15); // glow of the seam on the stone
  hsv(he + 0.04, 0.45, 0.95, st, 18); // rim of an ember region
  p.palHue = p.hue;
}

export function setup(params) {
  const p = params;
  p.t = 0;
  p.slot = new Uint8Array(N);
  p.idx = new Uint8Array(N);
  p.wat = new Uint8Array(N);
  p.tone = new Uint8Array(N);
  p.rim = new Uint16Array(N);
  p.sh = new Float64Array(NS);
  p.slotType = new Uint8Array(NS);
  p.slotL = new Uint8Array(NS);
  p.slotBase = new Uint16Array(NS);
  p.slotRate = new Float64Array(NS);
  p.ph = [];
  let base = 0;
  for (let s = 1; s < NS; s++) {
    const [type, L, rate] = slotInfo(s);
    p.slotType[s] = type;
    p.slotL[s] = L;
    p.slotRate[s] = rate;
    p.slotBase[s] = base;
    base += L;
    p.sh[s] = Math.random() * L;
    p.ph.push([Math.random() * TAU, Math.random() * TAU, Math.random() * TAU]);
  }
  p.pal = new Uint8Array(base * 3);
  p.stat = new Uint8Array(7 * 3);
  // Per-tier and pool weathering phases.
  p.wp = [];
  for (let i = 0; i < 40; i++) p.wp.push(Math.random() * TAU);
  // Stone: a lattice of random values, cosine-interpolated, cut into three tones.
  const lw = 11, lh = 20;
  const lat = [];
  for (let i = 0; i < lw * lh; i++) lat.push(Math.random());
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const fx = (x / (W - 1)) * (lw - 1.001), fy = (y / (H - 1)) * (lh - 1.001);
      const ix = floor(fx), iy = floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = (1 - cos(tx * PI)) / 2;
      ty = (1 - cos(ty * PI)) / 2;
      const a = lat[iy * lw + ix], b = lat[iy * lw + ix + 1], c = lat[(iy + 1) * lw + ix], d = lat[(iy + 1) * lw + ix + 1];
      const v = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      p.tone[y * W + x] = v < 0.4 ? 0 : v < 0.62 ? 1 : 2;
    }
  }
  p.init = false;
  p.hue = 0.0;
  p.speed = 2;
  p.nT = 4;
  p.nS = 4;
  p.heatT = 0.06;
  p.heatS = 0.06;
  p.built = -9;
  p.nB = -9;
  p.hB = -9;
}

// The map. Everything here is a function of the weathering clock, the ledge count and the ember share.
function build(p) {
  const slot = p.slot, idx = p.idx, wat = p.wat;
  slot.fill(0);
  idx.set(p.tone);
  const tm = p.t, n = p.nS, heat = p.heatS;
  const Ht = HP / n;
  const wp = p.wp;

  // Tier geometry.
  const y0 = [], rh = [], cx0 = [], cx1 = [];
  let T = 0;
  for (let t = 0; t < MAXT; t++) {
    let y = t * Ht + (t === 0 ? 0 : 1.6 * sin(TAU * tm / (89.3 + 7.7 * t) + wp[t]));
    if (t > 0) y = max(y, y0[t - 1] + rh[t - 1] + 3.5);
    if (y > HP - 3) break;
    y0.push(y);
    rh.push(cl(0.52 * Ht + 1.0 * sin(TAU * tm / (97.9 + 5.3 * t) + wp[10 + t]), 5, Ht - 3.5));
    const fw = 13 + 3 * sin(TAU * tm / (71.3 + 6.1 * t) + wp[20 + t]);
    const sl = 1.5 * sin(TAU * tm / (131.7 + 3.9 * t) + wp[30 + t]);
    if (t % 2 === 0) { cx1.push(60 + sl); cx0.push(60 + sl - fw); }
    else { cx0.push(4 + sl); cx1.push(4 + sl + fw); }
    T++;
  }
  const rowOf = (y) => round(y);

  for (let t = 0; t < T; t++) {
    const even = t % 2 === 0;
    const ya = rowOf(y0[t]), yb = min(HP, rowOf(y0[t] + rh[t]));
    // Run t, between the entry column's inner edge and its own column.
    let xin, xout, lip;
    if (even) { xin = t === 0 ? 0 : round(cx1[t - 1]); xout = round(cx0[t]); lip = xout; }
    else { xin = round(cx1[t]); xout = round(cx0[t - 1]); lip = xin; }
    const slotRun = 1 + 3 * t, slotEmb = 3 + 3 * t, slotFall = 2 + 3 * t;
    const runLen = xout - xin;
    let Rrun = -1.2 + heat * 0.72 * runLen;
    if (Rrun < 2.4) Rrun = -1;
    const L2 = p.slotL[slotEmb];
    const phr = wp[(t * 3) % 40] + TAU * tm / (53.7 + 3.1 * t);
    const phr2 = wp[(t * 3 + 1) % 40] - TAU * tm / (67.9 + 2.3 * t);
    for (let y = ya; y < yb; y++) {
      for (let x = xin; x < xout; x++) {
        const i = y * W + x;
        const dl = abs(x + 0.5 - lip);
        const rr = Rrun + 0.8 * sin(y * 0.8 + phr);
        if (dl < rr) {
          slot[i] = slotEmb;
          const v = floor(dl * 0.5 + 0.6 * sin(y * 0.3 + phr2));
          idx[i] = ((v % L2) + L2) % L2;
        } else {
          const s = even ? x + 0.5 - xin : xout - x - 0.5;
          const v = floor(s * 0.36 + 0.9 * sin(y * 0.33 + s * 0.06 + phr) + 0.3 * sin(y * 0.8 - s * 0.11 + phr2));
          slot[i] = slotRun;
          const L = p.slotL[slotRun];
          idx[i] = ((v % L) + L) % L;
        }
      }
    }
    // Fall t, down its column from the top of the run to the bottom of the next one.
    const colBot = t + 1 < T ? y0[t + 1] + rh[t + 1] : HP + 3;
    const fa = rowOf(y0[t]), fb = min(H, rowOf(colBot));
    const colLen = colBot - y0[t];
    const half = cl(0.08 * Ht, 1.4, 2.1);
    const lo = max(0, rh[t] - half - heat * rh[t]);
    const hi = rh[t] + half + heat * 0.76 * max(0, colLen - rh[t] - half);
    const fx0 = round(cx0[t]), fx1 = round(cx1[t]);
    const Lf = p.slotL[slotFall];
    const phf = wp[(t * 3 + 2) % 40] + TAU * tm / (59.3 + 4.1 * t);
    const phf2 = wp[(t * 3 + 7) % 40] - TAU * tm / (83.1 + 2.9 * t);
    for (let y = fa; y < fb; y++) {
      const sf = y + 0.5 - y0[t];
      for (let x = fx0; x < fx1; x++) {
        const i = y * W + x;
        if (sf > lo + 0.35 * sin(x * 0.6 + phf2) && sf < hi + 0.35 * sin(x * 0.7 + phf2)) {
          slot[i] = slotEmb;
          const v = floor(-sf * 0.5 + 0.6 * sin(x * 0.4 + phf));
          idx[i] = ((v % L2) + L2) % L2;
        } else {
          slot[i] = slotFall;
          const v = floor(sf * 0.44 + 0.8 * sin(x * 0.4 + sf * 0.035 + phf) + 0.3 * sin(x * 0.85 - sf * 0.06 + phf2));
          idx[i] = ((v % Lf) + Lf) % Lf;
        }
      }
    }
  }

  // The pool: elliptical distance from the nearest of three ripple sources.
  {
    const lastX = (T - 1) % 2 === 0 ? (cx0[T - 1] + cx1[T - 1]) / 2 : (cx0[T - 1] + cx1[T - 1]) / 2;
    const sx = [lastX, 32 + 17 * sin(TAU * tm / 71.3 + wp[0]), 32 + 20 * sin(TAU * tm / 109.1 + wp[1])];
    const sy = [HP + 3, HP + 12 + 4 * sin(TAU * tm / 83.9 + wp[2]), HP + 8 + 5 * sin(TAU * tm / 97.7 + wp[3])];
    let RE = max(0, (heat - 0.04) * 30);
    if (RE < 3.5) RE = 0;
    const Lp = p.slotL[S_POOL], Le = p.slotL[S_POOLE];
    for (let y = HP; y < 126; y++) {
      for (let x = 3; x < 61; x++) {
        let dm = 1e9;
        for (let k = 0; k < 3; k++) {
          const dx = (x + 0.5 - sx[k]) * 0.75, dy = (y + 0.5 - sy[k]) * 1.3;
          const d = sqrt(dx * dx + dy * dy);
          if (d < dm) dm = d;
        }
        const i = y * W + x;
        const dh = max(2.6, sqrt(((x + 0.5 - sx[2]) * 0.75) ** 2 + ((y + 0.5 - sy[2]) * 1.3) ** 2));
        if (dh < RE) {
          slot[i] = S_POOLE;
          const v = floor(-dh * 0.5);
          idx[i] = ((v % Le) + Le) % Le;
        } else {
          slot[i] = S_POOL;
          const v = floor(max(dm, 3.4) * 0.38 + 0.4 * sin(x * 0.2 + y * 0.15 + wp[4]));
          idx[i] = ((v % Lp) + Lp) % Lp;
        }
      }
    }
  }

  // Rim: a water LED with stone to its left, right or above takes a static pale colour.
  for (let i = 0; i < N; i++) wat[i] = slot[i] !== 0 ? 1 : 0;
  let nr = 0;
  const rim = p.rim;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!wat[i]) continue;
      if ((x > 0 && !wat[i - 1]) || (x < W - 1 && !wat[i + 1]) || (y > 0 && !wat[i - W])) rim[nr++] = i;
    }
  }
  for (let k = 0; k < nr; k++) {
    const i = rim[k];
    const s = slot[i];
    const hot = s !== S_POOL && p.slotType[s] === 2;
    slot[i] = 0;
    idx[i] = hot ? 6 : 3;
  }
  // A faint glow on the stone next to amber.
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (slot[i] !== 0 || wat[i]) continue;
            if ((wat[i - 1] && !slot[i - 1] && idx[i - 1] === 6) || (wat[i + 1] && !slot[i + 1] && idx[i + 1] === 6) || (wat[i - W] && !slot[i - W] && idx[i - W] === 6) || (wat[i + W] && !slot[i + W] && idx[i + W] === 6)) idx[i] = 5;
    }
  }
  p.built = tm;
  p.nB = n;
  p.hB = heat;
}

export function update(dt, input, params) {
  const p = params;
  const k = input.knobValues || [0, 2, 4, 0.06];
  dt = min(dt, 0.1);
  p.hue = k[0];
  p.nT = cl(k[2], 4, 9);
  p.heatT = cl(k[3], 0, 1);
  if (!p.init) {
    p.init = true;
    p.speed = k[1];
    p.nS = p.nT;
    p.heatS = p.heatT;
    buildPalette(p);
    build(p);
  }
  p.t += dt;
  p.speed += (k[1] - p.speed) * (1 - exp(-dt * 6));
  p.nS += (p.nT - p.nS) * (1 - exp(-dt * 4));
  p.heatS += (p.heatT - p.heatS) * (1 - exp(-dt * 5));
  if (abs(p.hue - p.palHue) > 0.0005) buildPalette(p);
  for (let s = 1; s < NS; s++) {
    const w = 1 + 0.32 * sin(TAU * p.t / (10.7 + 1.913 * s) + p.ph[s - 1][0]) + 0.2 * sin(TAU * p.t / (23.1 + 3.371 * s) + p.ph[s - 1][1]) + 0.15 * sin(TAU * p.t / (61.3 + 4.77 * s) + p.ph[s - 1][2]);
    let v = p.sh[s] + p.slotRate[s] * p.speed * w * dt;
    const L = p.slotL[s];
    v -= L * floor(v / L);
    p.sh[s] = v;
  }
  if (abs(p.nS - p.nB) > 0.004 || abs(p.heatS - p.hB) > 0.004 || p.t - p.built > 0.35) build(p);
}

export function draw(display, params, time) {
  const p = params;
  if (!p.init) return;
  const slot = p.slot, idx = p.idx, pal = p.pal, stat = p.stat, base = p.slotBase, sl = p.slotL;
  const fl = p.fl || (p.fl = new Int32Array(NS));
  for (let s = 1; s < NS; s++) fl[s] = floor(p.sh[s]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const s = slot[i];
      if (s === 0) {
        const o = idx[i] * 3;
        display.setPixel(x, y, stat[o], stat[o + 1], stat[o + 2]);
      } else {
        let kk = idx[i] - fl[s];
        if (kk < 0) kk += sl[s];
        const o = (base[s] + kk) * 3;
        display.setPixel(x, y, pal[o], pal[o + 1], pal[o + 2]);
      }
    }
  }
}
