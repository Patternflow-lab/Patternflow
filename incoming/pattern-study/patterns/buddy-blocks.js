// ===== Patternflow pattern =====
// Title:   Buddy Blocks
// Family:  allocator
// Idea:    The whole panel is a pool of 512 units cut into power-of-two panes by a real binary buddy allocator, requests arrive and take the smallest free block by cutting bigger ones on a bright seam, frees weld buddies back together in a white pulse, and a request that finds no block big enough flickers red.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Binary buddy system memory allocation (Kenneth C. Knowlton, 1965), pattern round 293
// Round:   293
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Load=0.5..0.95, Slabs=0.3..1
//
// Knob 1: Hue. Turns the owner palette round the wheel. Each request gets the next hue of a golden-angle walk inside a window of about 0.7 of the wheel, so at 0 the panes are teal, blue, violet and magenta with a rare ruby, at 0.25 violet through red to amber, at 0.5 amber through green, at 0.75 green through cyan to blue. The whole window also drifts about 0.06 of the wheel on beats of 53, 89 and 141 s.
// Knob 2: Speed. How often the allocator is asked for something. At 2 the pool sees about 2 events a second, one request and one free; at 0.2 about 0.4 a second, so a cut and a weld are 2 to 3 seconds apart, and at 3 about 2.7 a second. Each cut takes 0.11 s a level at 2, so a request that splits a 256 block down to one cell draws 8 seams in under a second.
// Knob 3: Load. The utilisation the controller holds, 0.45 to 0.95 of the 512 units. At 0.45 a little under half the pool is lit, the rest is dark outlined panes, and a request is refused about once a minute. At 0.95 only about 25 units are free in a handful of small fragments, frees still come every second, and requests are refused several times a minute, each with a red flicker on the biggest free block and a pulse round the panel border.
// Knob 4: Slabs. The skew of the request sizes. A request is a heavy-tailed number of units rounded up to a power of two. At 0.2 most are 1 to 4 cells (4 by 4 to 8 by 8 LEDs, 3 by 3 to 7 by 7 lit) with an odd 16 or 32; at 1 most are 32 to 128 cells (16 by 32 to 32 by 64 LEDs) and the pool holds only a few panes.
//
// A unit is a 4 by 4 LED cell, so the pool is 16 cells wide and 32 tall. Blocks alternate their cuts, so
// order 9 is 16x32 cells, 8 is 16x16, 7 is 8x16, 6 is 8x8, 5 is 4x8, 4 is 4x4, 3 is 2x4, 2 is 2x2, 1 is 1x2, 0 is 1x1.
// One LED of dark grout separates neighbours, so a cell shows as a 3 by 3 pane.

const W = 64, H = 128, MAXO = 9, NN = 1024;
const { floor, round, min, max, abs, exp, log, sin, pow, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The split tree in heap order: node 1 is the whole 16x32 pool, node n has children 2n and 2n+1,
// and a block's buddy is n ^ 1. Odd orders are cut top from bottom, even orders left from right.
const ORD = new Uint8Array(NN), GX = new Uint8Array(NN), GY = new Uint8Array(NN), GW = new Uint8Array(NN), GH = new Uint8Array(NN);
GW[1] = 16;
GH[1] = 32;
for (let n = 1; n < NN; n++) {
  ORD[n] = MAXO - (31 - Math.clz32(n));
  if (n >= 512) continue;
  const a = 2 * n, b = a + 1;
  GX[a] = GX[b] = GX[n];
  GY[a] = GY[b] = GY[n];
  GW[a] = GW[b] = GW[n];
  GH[a] = GH[b] = GH[n];
  if (ORD[n] & 1) {
    GH[a] = GH[b] = GH[n] >> 1;
    GY[b] = GY[n] + GH[a];
  } else {
    GW[a] = GW[b] = GW[n] >> 1;
    GX[b] = GX[n] + GW[a];
  }
}

// Hue in turns to rgb in 0..1.
function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

// Request sizes: a Pareto number of units (alpha 1.4) from a floor that Slabs raises from 0.7 to 16 units,
// rounded up to a power of two, at most 256.
const ALPHA = 1.4, TAILP = 0.05;
function xmOf(s) {
  return 0.7 * pow(2, 4.5 * s);
}
function pmfOf(s) {
  const xm = xmOf(s), p = new Float64Array(9);
  let prev = 0;
  for (let o = 0; o < 8; o++) {
    const c = 1 - pow(min(1, xm / (1 << o)), ALPHA);
    p[o] = max(0, c - prev);
    prev = c;
  }
  p[8] = (1 - prev) * 0.5;
  p[7] += (1 - prev) * 0.5;
  return p;
}
function meanUnits(p) {
  let e = 0;
  for (let o = 0; o < 9; o++) e += p[o] * (1 << o);
  return e;
}

export function setup(params) {
  params.s = {
    k: [0, 2, 0.45, 0.2], time: 0, cur: 0, q: [], inst: false, ready: false,
    ls: new Uint8Array(NN), fl: Array.from({ length: MAXO + 1 }, () => []), pos: new Int16Array(NN), freeU: 512,
    live: [], life: 0, lng: 0, arr: 1, u: random(), lastFail: -9,
    vs: new Uint8Array(NN), vk: new Uint8Array(NN), vh: new Float32Array(NN), vv: new Float32Array(NN),
    vb: new Float32Array(NN).fill(-99), vseam: new Float32Array(NN).fill(-99), vmerge: new Float32Array(NN).fill(-99),
    failT: -99, failN: 0, sKey: -1, pmf: null, mean: 8,
    nAlloc: 0, nFree: 0, nFail: 0, nShrink: 0, nSplit: 0, nMerge: 0,
    buf: new Float32Array(W * H * 3), c: [0, 0, 0],
  };
  const S = params.s;
  S.ls[1] = 0;
  S.fl[MAXO].push(1);
  S.pos[1] = 0;
}

// ---- the allocator ---------------------------------------------------------------------------
function flAdd(S, n) {
  const l = S.fl[ORD[n]];
  S.pos[n] = l.length;
  l.push(n);
}
function flDel(S, n) {
  const l = S.fl[ORD[n]], i = S.pos[n], m = l.pop();
  if (m !== n) {
    l[i] = m;
    S.pos[m] = i;
  }
}

// Take the smallest free block that fits order r, cutting bigger ones down. Returns the cuts and the block, or null.
function allocate(S, r) {
  let j = r;
  while (j <= MAXO && S.fl[j].length === 0) j++;
  if (j > MAXO) return null;
  const l = S.fl[j];
  let n = l[floor(random() * l.length)];
  flDel(S, n);
  const cuts = [];
  while (ORD[n] > r) {
    S.ls[n] = 2;
    const a = 2 * n, b = a + 1, first = random() < 0.5;
    const keep = first ? a : b, other = first ? b : a;
    S.ls[other] = 0;
    flAdd(S, other);
    cuts.push(n);
    n = keep;
    S.nSplit++;
  }
  S.ls[n] = 1;
  S.freeU -= 1 << r;
  return { n, cuts };
}

// Free block n and weld it with its buddy for as long as the buddy is a whole free block. Returns the parents made.
function release(S, n) {
  S.freeU += 1 << ORD[n];
  S.ls[n] = 0;
  const merged = [];
  while (n > 1 && S.ls[n ^ 1] === 0) {
    flDel(S, n ^ 1);
    n >>= 1;
    S.ls[n] = 0;
    merged.push(n);
    S.nMerge++;
  }
  flAdd(S, n);
  return merged;
}

function largestFree(S) {
  for (let o = MAXO; o >= 0; o--) if (S.fl[o].length) return S.fl[o][floor(random() * S.fl[o].length)];
  return 0;
}

// ---- the picture follows the allocator a little behind, one cut at a time -----------------------
function apply(S, e) {
  const n = e.n;
  if (e.k === 0) {
    // a cut
    S.vs[n] = 1;
    const a = 2 * n;
    S.vs[a] = S.vs[a + 1] = 0;
    S.vk[a] = S.vk[a + 1] = 0;
    S.vmerge[a] = S.vmerge[a + 1] = -99;
    S.vseam[n] = e.t;
  } else if (e.k === 1) {
    S.vk[n] = 1;
    S.vh[n] = e.h;
    S.vv[n] = e.v;
    S.vb[n] = e.t;
  } else if (e.k === 2) {
    S.vk[n] = 0;
    S.vmerge[n] = -99;
  } else if (e.k === 3) {
    S.vs[n] = 0;
    S.vk[n] = 0;
    S.vmerge[n] = e.t;
  } else if (e.k === 4) {
    S.failT = e.t;
    S.failN = n;
  }
}
function sched(S, e, dly) {
  const t = max(S.cur, S.time) + dly;
  S.cur = t;
  e.t = S.inst ? S.time - 100 : t;
  if (S.inst) apply(S, e);
  else S.q.push(e);
}

// ---- the workload ----------------------------------------------------------------------------------
function sampleOrder(S) {
  let u = random(), o = 0;
  const p = S.pmf;
  while (o < 8 && u > p[o]) {
    u -= p[o];
    o++;
  }
  return o;
}

function arrive(S, step, retry) {
  let r = sampleOrder(S);
  // A tenant never asks for more than the pool has free in all.
  while (r > 0 && 1 << r > S.freeU) {
    r--;
    S.nShrink++;
  }
  if (S.freeU <= 0) return;
  const res = allocate(S, r);
  if (!res) {
    // Enough units are free but no one block is big enough: external fragmentation.
    S.nFail++;
    if (S.time - S.lastFail > 0.8) {
      S.lastFail = S.time;
      sched(S, { k: 4, n: largestFree(S) }, 0.02);
    }
    if (r > 0 && !retry && random() < 0.6) arrive(S, step, true);
    return;
  }
  for (const c of res.cuts) sched(S, { k: 0, n: c }, step);
  // golden-angle walk of owner hues
  S.u = (S.u + 0.381966) % 1;
  // Most owners sit in a window of 0.5 of the wheel, one in eight is an accent on the far side of it.
  const h = S.u > 0.88 ? 0.37 + (random() - 0.5) * 0.04 : (S.u / 0.88 - 0.5) * 0.5 + (random() - 0.5) * 0.03;
  sched(S, { k: 1, n: res.n, h, v: (random() - 0.5) * 0.1 }, step * 0.8);
  // Lifetimes are exponential, with the odd block that stays much longer.
  const tau = S.tau0 * (random() < 0.05 ? 6 : 1);
  S.live.push({ n: res.n, o: r, die: S.life - tau * log(1 - random()) });
  S.nAlloc++;
}

function reap(S, step) {
  for (let i = S.live.length - 1; i >= 0; i--) {
    const b = S.live[i];
    if (b.die > S.life) continue;
    S.live[i] = S.live[S.live.length - 1];
    S.live.pop();
    const merged = release(S, b.n);
    sched(S, { k: 2, n: b.n }, 0.04);
    for (const m of merged) sched(S, { k: 3, n: m }, step * 1.6);
    S.nFree++;
  }
}

function advance(S, d, kn) {
  S.time += d;
  const sp = cl(kn[1], 0.2, 3), tgt = cl(kn[2], 0.3, 0.95), sl = cl(kn[3], 0, 1);
  const R = 2 * pow(sp / 2, 0.75);
  const step = 0.11 / cl(sp / 2, 0.7, 1.6) * (S.cur - S.time > 1.5 ? 0.5 : 1);
  if (S.sKey !== sl) {
    S.sKey = sl;
    S.pmf = pmfOf(sl);
    S.mean = meanUnits(S.pmf);
  }
  const util = 1 - S.freeU / 512, err = tgt - util;
  // Arrivals follow the gap to the target, deaths run faster when the pool is over it and slower when it is well under.
  S.lng = cl(S.lng + 1.5 * err * d, -1.6, 1.6);
  const g = exp(S.lng + 3 * err);
  const nTarget = (tgt * 512) / S.mean;
  S.tau0 = max(3, nTarget / (R / 2) / 1.25);
  S.life += d * cl(exp(-6 * err), 0.3, 4);
  S.arr -= d * (R / 2) * 0.85 * g;
  let guard = 0;
  while (S.arr <= 0 && guard++ < 12) {
    S.arr += -log(1 - random());
    arrive(S, step, false);
  }
  reap(S, step);
  while (S.q.length && S.q[0].t <= S.time) apply(S, S.q.shift());
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0.45, 0.2], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  if (!S.ready) {
    S.ready = true;
    // Run the allocator for a while before the first frame, so the pool starts lived in.
    S.inst = true;
    const sl = cl(kn[3], 0, 1), tgt = cl(kn[2], 0.3, 0.95);
    S.sKey = sl;
    S.pmf = pmfOf(sl);
    S.mean = meanUnits(S.pmf);
    S.tau0 = max(3, ((tgt * 512) / S.mean) / (cl(2 * pow(cl(kn[1], 0.2, 3) / 2, 0.75), 0.1, 5) / 2) / 1.25);
    let guard = 0;
    while (1 - S.freeU / 512 < tgt && guard++ < 600) {
      arrive(S, 0, false);
      S.life += 0;
    }
    // Spread the blocks' remaining lives so the first minute does not empty and refill in step.
    for (const b of S.live) b.die = S.life + (b.die - S.life) * random();
    for (let i = 0; i < 900; i++) advance(S, 0.1, kn);
    S.inst = false;
  }
  advance(S, d, kn);
}

// ---- drawing --------------------------------------------------------------------------------------
// Hue to a little extra light: blue and yellow-green read dim or brown on LEDs.
function vlift(h) {
  h = h - floor(h);
  const warm = sm(0.04, 0.1, h) * (1 - sm(0.2, 0.3, h));
  const blue = sm(0.55, 0.62, h) * (1 - sm(0.72, 0.8, h));
  return 1 + 0.28 * warm + 0.14 * blue;
}

function mixRect(buf, x0, y0, x1, y1, r, g, b, a) {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const p = (y * W + x) * 3;
      buf[p] += (r - buf[p]) * a;
      buf[p + 1] += (g - buf[p + 1]) * a;
      buf[p + 2] += (b - buf[p + 2]) * a;
    }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const buf = S.buf, c = S.c, now = S.time;
  // The pool: near-black with a cool cast. The grout is what shows through between panes.
  for (let p = 0; p < W * H * 3; p += 3) {
    buf[p] = 0.006 * 255;
    buf[p + 1] = 0.01 * 255;
    buf[p + 2] = 0.016 * 255;
  }
  const wb = 0.06 * sin(6.2832 * (now / 53.1) + 0.4) + 0.05 * sin(6.2832 * (now / 89.3) + 2.2) + 0.04 * sin(6.2832 * (now / 141.7) + 4.1);
  const base = 0.72 + S.k[0] + wb;
  const stack = [1];
  const fail = now - S.failT, failOn = fail >= 0 && fail < 0.7;
  const fa = failOn ? max(0, sin(6.2832 * 4.3 * fail)) * (1 - fail / 0.7) : 0;
  while (stack.length) {
    const n = stack.pop();
    if (S.vs[n]) {
      stack.push(2 * n, 2 * n + 1);
      continue;
    }
    const cx = GX[n], cy = GY[n];
    const x0 = cx * 4 + (cx > 0 ? 1 : 0), x1 = (cx + GW[n]) * 4, y0 = cy * 4 + (cy > 0 ? 1 : 0), y1 = (cy + GH[n]) * 4;
    const pw = x1 - x0, ph = y1 - y0, o = ORD[n];
    if (S.vk[n]) {
      // An owned block: its owner's colour, bright when it appears and settling over a few seconds.
      const age = max(0, now - S.vb[n]), k = exp(-age / 2.4);
      const h = base + S.vh[n];
      const vv = (0.52 + S.vv[n] * 0.6) * vlift(h);
      hsv(h, (S.vh[n] > 0.3 ? 0.9 : 0.74) - 0.3 * k, cl(vv + (0.98 - vv) * k, 0, 1), c);
      const big = pw >= 8 && ph >= 8;
      for (let y = y0; y < y1; y++) {
        const ty = (y - y0) / max(1, ph - 1);
        for (let x = x0; x < x1; x++) {
          const tx = (x - x0) / max(1, pw - 1);
          let f = 1;
          if (big) {
            f = 1.06 - 0.14 * (tx + ty) * 0.5;
            if (y === y0 || x === x0) f += 0.1;
            else if (y === y1 - 1 || x === x1 - 1) f -= 0.1;
          }
          const p = (y * W + x) * 3;
          buf[p] = min(255, c[0] * f * 255);
          buf[p + 1] = min(255, c[1] * f * 255);
          buf[p + 2] = min(255, c[2] * f * 255);
        }
      }
    } else {
      // A free block: a dark pane with a cool outline that is stronger the bigger the block.
      const sz = (o + 1) / 10;
      const ring = 0.5 + 0.5 * sz;
      let fr = 5, fg = 10, fb = 17, rr = 22 * ring, rg = 46 * ring, rb = 72 * ring;
      const mg = now - S.vmerge[n];
      if (mg >= 0 && mg < 0.6) {
        const a = pow(1 - mg / 0.6, 2);
        fr += (190 - fr) * a * 0.5;
        fg += (215 - fg) * a * 0.5;
        fb += (255 - fb) * a * 0.5;
        rr += (235 - rr) * a * 0.9;
        rg += (245 - rg) * a * 0.9;
        rb += (255 - rb) * a * 0.9;
      }
      if (failOn && n === S.failN && fa > 0) {
        fr += (200 - fr) * fa * 0.55;
        fg += (20 - fg) * fa * 0.55;
        fb += (30 - fb) * fa * 0.55;
        rr += (255 - rr) * fa * 0.9;
        rg += (40 - rg) * fa * 0.9;
        rb += (50 - rb) * fa * 0.9;
      }
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const edge = pw <= 4 || ph <= 4 || y === y0 || y === y1 - 1 || x === x0 || x === x1 - 1;
          const p = (y * W + x) * 3;
          if (edge) {
            buf[p] = rr;
            buf[p + 1] = rg;
            buf[p + 2] = rb;
          } else {
            buf[p] = fr;
            buf[p + 1] = fg;
            buf[p + 2] = fb;
          }
        }
    }
  }
  // Seams: a bright line on the cut, with a dim shoulder either side, fading over half a second.
  for (let n = 1; n < 512; n++) {
    if (!S.vs[n]) continue;
    const age = now - S.vseam[n];
    if (age < 0 || age > 0.6) continue;
    const a = pow(1 - age / 0.6, 1.5);
    const cx = GX[n], cy = GY[n], w = GW[n], h = GH[n];
    const xa = cx * 4 + (cx > 0 ? 1 : 0), xb = (cx + w) * 4, ya = cy * 4 + (cy > 0 ? 1 : 0), yb = (cy + h) * 4;
    if (ORD[n] & 1) {
      const ys = (cy + (h >> 1)) * 4;
      mixRect(buf, xa, ys - 1, xb, ys, 190, 225, 255, a * 0.3);
      mixRect(buf, xa, ys + 1, xb, ys + 2, 190, 225, 255, a * 0.3);
      mixRect(buf, xa, ys, xb, ys + 1, 235, 247, 255, a * 0.95);
    } else {
      const xs = (cx + (w >> 1)) * 4;
      mixRect(buf, xs - 1, ya, xs, yb, 190, 225, 255, a * 0.3);
      mixRect(buf, xs + 1, ya, xs + 2, yb, 190, 225, 255, a * 0.3);
      mixRect(buf, xs, ya, xs + 1, yb, 235, 247, 255, a * 0.95);
    }
  }
  // A failed request also pulses the panel border.
  if (failOn && fa > 0) {
    const a = fa * 0.7;
    mixRect(buf, 0, 0, W, 2, 255, 45, 55, a);
    mixRect(buf, 0, H - 2, W, H, 255, 45, 55, a);
    mixRect(buf, 0, 2, 2, H - 2, 255, 45, 55, a);
    mixRect(buf, W - 2, 2, W, H - 2, 255, 45, 55, a);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, round(buf[p]), round(buf[p + 1]), round(buf[p + 2]));
    }
}
