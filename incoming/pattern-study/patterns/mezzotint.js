// ===== Patternflow pattern =====
// Title:   Mezzotint
// Family:  mezzotint
// Idea:    The panel is a mezzotint plate, near-black velvet with a fixed hand-made grain, and one to five burnishers draw long looping strokes of ivory light across it, each stroke thin at its ends and full in the middle with its edge dissolving into the grain, while ink creeps back dot by dot and the old strokes go dark behind the new.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: mezzotint (Ludwig von Siegen, 1642, year from memory); the burnisher paths, the ink return and the drawing original, pattern round 351
// Round:   351
// ===============================
// @matrix 64x128
// @knobs Burr=-1..1, Pressure=0..4, Hands=1..5, Wipe=0..1
//
// Knob 1: Burr. How deeply the plate was rocked, from -1 to 1. At -1 the grain is the fine original, a quarter tone being pits of 1.8 LED on average, and a stroke is narrow with a short crisp edge (the outer 45 percent of its radius); at 0, the opening, the pits are 3.8 LED and the edge is a gradation across 73 percent of the radius; at 1 the pits are 8 LED, the stroke is 1.4 times as wide as at -1 and 0.8 as deep, and its whole body is a gradation. The grain is one fixed table, blurred and levelled again in twelve steps, so a new Burr changes every old stroke at once.
// Knob 2: Pressure. How hard the burnisher bears, from 0 to 4. At 0 a stroke is a thin scratch, a disc of 2.3 LED radius at its fullest, and its core lights 79 percent of the LED it touches, so it prints as a chain of dots; at 2, the opening, the radius is 6.0 LED and the core lights 90 percent; at 4 it is 7.2 LED and every LED in the core is lit. Each stroke also draws its own width, 0.8 to 1.2 of these.
// Knob 3: Hands. How many burnishers work at once, 1 to 5, in steps of one. The gap between a hand's strokes grows with the count (0.15 to 1.15 s at one, up to 4.35 s at five) so five hands at Wipe 0 hold about a third of the plate lit and not all of it. It opens at one, a single hand drawing long loops with the old ones still glowing behind it.
// Knob 4: Wipe. How fast the ink creeps back into a burnished stroke, 0 to 1. A stroke is gone after 20 s at 0, 17 s at the opening 0.06, 5.7 s at 0.5 and 1.6 s at 1, where a stroke is a short bright comet with nothing behind it. It acts on every stroke on the plate when it is turned.
//
// The plate. 8192 LED, each with a fixed threshold from 0 to 255 drawn once at load by Mitchell's best-candidate rule (24 candidates, a repelling kernel nine LED across), the way a blue-noise dither mask is made, so lit LED sit an even distance apart at any tone. Burr blurs that table with a nine-tap kernel and levels the result again (twelve kernels, 0 to 1.8 LED sigma), so the thresholds stay uniform and only their clumping changes. A burnished LED is lit when the depth of the burnish there, 0 to 255, times 300/256 is above its threshold; the tone of a stroke is the density of lit LED, and where the depth falls off across the edge of a stroke the lit LED thin out into the grain, with a short ramp (a half of the range from dark to full) so a pit is soft and not a hard dot.
//
// The burnishers. Each is a pen that draws for 3 to 8 s, lifts for a gap and sets down again, at the darkest of six random places and with a random heading. A stroke runs at 18 to 34 LED a second and turns at a rate made of a bias (up to 0.16 turn a second either way) and two sine clocks (0.06 to 0.2 and 0.16 to 0.37 Hz, never the same twice), and within 12 LED of a wall it turns away from it unless it already heads well inward. Its pressure rises and falls once along it, with the peak anywhere from a third to two thirds of the way, and is thin only in the first and last 6 percent. It sets both the radius and how much of the burr is crushed.
//
// The ink. Each LED keeps the time and the depth of its last burnish, and its depth now is read from a table of how far the ink has crept back after that long, so no pass runs over the plate. The table is (1 - u^3)^2 of the return time elapsed u: nearly full for the first third, falling through the middle and settling to black at the end, so a stroke's tail dims first. A new stroke takes the deeper of its own depth and what is left of the old. An LED forgets its stamp after 42 s.
//
// The first update runs the plate for 28 s at the knob values it finds, so the knobs show in the first frame.
//
// The device twin, mezzotint.h, draws the same frames: all of it is integer arithmetic on tables built at load, the clocks count microseconds, every burnisher has its own xorshift stream seeded from five 32-bit draws, so a .h that draws esp_random() where this draws Math.random() matches it LED for LED.

const W = 64;
const H = 128;
const N = W * H;
const NB = 5;
const KEEP = 2560; // ticks of 16.384 ms an LED keeps its stamp, 41.9 s
const PRE_US = 33333;
const PRE_STEPS = 840;
const MARG = 3072;
const PUSH = 5200;
const GAIN = 300;
const SLOPE = 2;

// sine in Q14, 1024 steps a turn, Bhaskara's rational formula on integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
// a stroke's pressure along its length, 0..255 over 256 steps
const ENV = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const q = i * (256 - i);
  ENV[i] = Math.floor((255 * 16 * q) / (327680 - 4 * q));
}
// the burnished depth across a stroke by r squared over R squared (256 steps), for eight edge widths
const PROF = new Uint8Array(8 * 256);
for (let e = 0; e < 8; e++) {
  const ew = 115 + Math.floor((e * 128) / 7);
  for (let i = 0; i < 256; i++) {
    const v = i << 8;
    let r = 0;
    while ((r + 1) * (r + 1) <= v) r++;
    let t = r <= 256 - ew ? 0 : Math.floor(((r - (256 - ew)) * 256) / ew);
    t = t > 256 ? 256 : t;
    const sm = (t * t * (768 - 2 * t)) >> 16;
    PROF[e * 256 + i] = 255 - ((sm * 255) >> 8);
  }
}
// how much of a burnish is left after the ink has crept back k of 256 steps
const RET = new Uint8Array(256);
for (let k = 0; k < 256; k++) {
  const u3 = (k * k * k) >> 16;
  const v = 256 - u3;
  RET[k] = (255 * v * v) >> 16;
}
// steps of ink return a tick, for 65 Wipe settings from 20 s to 1.6 s the whole way
const RATEQ = new Int32Array(65);
{
  let te = 1220 * 256;
  for (let i = 0; i < 65; i++) {
    RATEQ[i] = Math.floor(268435456 / te);
    te = Math.floor((te * 63000) / 65536);
  }
}
// the colours by tone: black, a faint brown, warm brown, parchment, ivory
const PR = new Uint8Array(256);
const PG = new Uint8Array(256);
const PB = new Uint8Array(256);
{
  const at = [0, 36, 96, 170, 255];
  const col = [[0, 0, 0], [34, 22, 12], [96, 68, 42], [176, 146, 104], [243, 230, 200]];
  for (let i = 0; i < 256; i++) {
    let j = 0;
    while (j < 3 && i > at[j + 1]) j++;
    const f = Math.floor(((i - at[j]) * 256) / (at[j + 1] - at[j]));
    PR[i] = col[j][0] + (((col[j + 1][0] - col[j][0]) * f) >> 8);
    PG[i] = col[j][1] + (((col[j + 1][1] - col[j][1]) * f) >> 8);
    PB[i] = col[j][2] + (((col[j + 1][2] - col[j][2]) * f) >> 8);
  }
}
// nine-tap Gaussian kernels, 256 in all, centre then each step out: none, then 0.45 to 1.8 LED sigma
const KER = [
  [256, 0, 0, 0, 0], [218, 19, 0, 0, 0], [170, 42, 1, 0, 0], [136, 56, 4, 0, 0], [114, 61, 10, 0, 0], [96, 62, 16, 2, 0],
  [86, 60, 21, 4, 0], [76, 58, 25, 6, 1], [68, 55, 28, 9, 2], [64, 53, 29, 11, 3], [60, 51, 30, 13, 4], [58, 49, 31, 14, 5],
];

// The plate's grain: a threshold 0..255 for every LED, by Mitchell's best candidate.
const GRAIN = (() => {
  const kw = new Int32Array(81);
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const v = 17 - (dx * dx + dy * dy);
      kw[(dy + 4) * 9 + dx + 4] = v > 0 ? v * v : 0;
    }
  const energy = new Uint16Array(N);
  const free = new Uint16Array(N);
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) free[i] = i;
  let nf = N;
  let s = 0x2545f491;
  for (let k = 0; k < N; k++) {
    let best = 0;
    let at = 0;
    let low = 0x7fffffff;
    const m = nf < 24 ? nf : 24;
    for (let c = 0; c < m; c++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const j = (s >>> 0) % nf;
      const cell = free[j];
      if (energy[cell] < low) {
        low = energy[cell];
        best = cell;
        at = j;
      }
    }
    free[at] = free[nf - 1];
    nf--;
    out[best] = k >> 5;
    const y = best >> 6;
    const x = best & 63;
    for (let dy = -4; dy <= 4; dy++) {
      const row = ((y + dy) & 127) << 6;
      for (let dx = -4; dx <= 4; dx++) energy[row + ((x + dx) & 63)] += kw[(dy + 4) * 9 + dx + 4];
    }
  }
  return out;
})();

// scratch for blurring the grain
const HR = new Int32Array(16 * 64);
const HIST = new Uint16Array(1024);

function hrow(ry, k) {
  const base = ry << 6;
  const o = (ry & 15) << 6;
  for (let x = 0; x < W; x++)
    HR[o + x] =
      k[0] * GRAIN[base + x] +
      k[1] * (GRAIN[base + ((x - 1) & 63)] + GRAIN[base + ((x + 1) & 63)]) +
      k[2] * (GRAIN[base + ((x - 2) & 63)] + GRAIN[base + ((x + 2) & 63)]) +
      k[3] * (GRAIN[base + ((x - 3) & 63)] + GRAIN[base + ((x + 3) & 63)]) +
      k[4] * (GRAIN[base + ((x - 4) & 63)] + GRAIN[base + ((x + 4) & 63)]);
}

// The grain blurred by a kernel and levelled to uniform again, into th.
function blurGrain(th, level) {
  if (level === 0) {
    th.set(GRAIN);
    return;
  }
  const k = KER[level];
  HIST.fill(0);
  for (let pass = 0; pass < 2; pass++) {
    let lut = null;
    if (pass === 1) {
      lut = new Uint8Array(1024);
      let cum = 0;
      for (let b = 0; b < 1024; b++) {
        lut[b] = (cum + (HIST[b] >> 1)) >> 5;
        cum += HIST[b];
      }
    }
    for (let r = -4; r <= 4; r++) hrow(r & 127, k);
    for (let y = 0; y < H; y++) {
      if (y > 0) hrow((y + 4) & 127, k);
      const o0 = (y & 15) << 6;
      const o1 = ((y + 1) & 15) << 6, m1 = ((y - 1) & 15) << 6;
      const o2 = ((y + 2) & 15) << 6, m2 = ((y - 2) & 15) << 6;
      const o3 = ((y + 3) & 15) << 6, m3 = ((y - 3) & 15) << 6;
      const o4 = ((y + 4) & 15) << 6, m4 = ((y - 4) & 15) << 6;
      for (let x = 0; x < W; x++) {
        const b =
          (k[0] * HR[o0 + x] +
            k[1] * (HR[o1 + x] + HR[m1 + x]) +
            k[2] * (HR[o2 + x] + HR[m2 + x]) +
            k[3] * (HR[o3 + x] + HR[m3 + x]) +
            k[4] * (HR[o4 + x] + HR[m4 + x])) >>
          8;
        if (pass === 0) HIST[b >> 6]++;
        else th[(y << 6) + x] = lut[b >> 6];
      }
    }
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, clk: 0, lvl: -1, edge: 0, wi: 0, pq: 0, n: 1,
    th: new Uint8Array(N), st: new Uint16Array(N), pk: new Uint8Array(N),
    rs: new Uint32Array(NB), mode: new Uint8Array(NB), idle: new Int32Array(NB),
    px: new Int32Array(NB), py: new Int32Array(NB), hd: new Uint32Array(NB), vq: new Int32Array(NB),
    ts: new Int32Array(NB), tl: new Int32Array(NB), om0: new Int32Array(NB),
    a1: new Int32Array(NB), f1: new Int32Array(NB), a2: new Int32Array(NB), f2: new Int32Array(NB),
    ph1: new Uint32Array(NB), ph2: new Uint32Array(NB), kq: new Int32Array(NB), wf: new Int32Array(NB),
  };
}

// a burnisher's own xorshift32 stream
function next(s, b) {
  let v = s.rs[b];
  v ^= v << 13;
  v ^= v >>> 17;
  v ^= v << 5;
  s.rs[b] = v;
  return s.rs[b];
}

// how deep the burnish at LED i stands now
function depthAt(s, i) {
  if (s.pk[i] === 0) return 0;
  const k = (((((s.clk >>> 14) & 0xffff) - s.st[i]) & 0xffff) * RATEQ[s.wi]) >> 12;
  return k < 256 ? (s.pk[i] * RET[k]) >> 8 : 0;
}

// the pen comes down on the darkest of six places drawn: a heading, a speed, a length and the clocks of its curve
function begin(s, b) {
  let bx = 0, by = 0, low = 1000;
  for (let c = 0; c < 6; c++) {
    const x = 1024 + (next(s, b) % 14336);
    const y = 1024 + (next(s, b) % 30720);
    const d = depthAt(s, ((y >> 8) << 6) + (x >> 8));
    if (d < low) {
      low = d;
      bx = x;
      by = y;
    }
  }
  s.px[b] = bx;
  s.py[b] = by;
  s.hd[b] = next(s, b);
  s.vq[b] = 4608 + (next(s, b) % 4096);
  s.tl[b] = 3000000 + (next(s, b) % 5000000);
  s.om0[b] = (((next(s, b) % 2001) - 1000) * 7 / 10) | 0;
  s.a1[b] = 350 + (next(s, b) % 450);
  s.f1[b] = 250 + (next(s, b) % 600);
  s.a2[b] = 200 + (next(s, b) % 300);
  s.f2[b] = 700 + (next(s, b) % 900);
  s.ph1[b] = next(s, b);
  s.ph2[b] = next(s, b);
  s.kq[b] = ((next(s, b) % 1401) - 700) * 32;
  s.wf[b] = 200 + (next(s, b) % 110);
  s.ts[b] = 0;
  s.mode[b] = 1;
}

// the burnisher's disc crushes the burr: every LED it covers takes the deeper of the old and new burnish
function stamp(s, px, py, R, d0) {
  const R2 = R * R;
  const inv = Math.floor(16777216 / R2);
  const x0 = Math.max(0, (px - R) >> 8), x1 = Math.min(W - 1, (px + R) >> 8);
  const y0 = Math.max(0, (py - R) >> 8), y1 = Math.min(H - 1, (py + R) >> 8);
  const prof = s.edge << 8;
  const now = (s.clk >>> 14) & 0xffff;
  const rate = RATEQ[s.wi];
  const pk = s.pk, st = s.st;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) - py;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) - px;
      const r2 = dx * dx + dy2;
      if (r2 >= R2) continue;
      const dd = (PROF[prof + ((r2 * inv) >> 16)] * d0) >> 8;
      if (dd === 0) continue;
      const i = (y << 6) + x;
      let cur = 0;
      if (pk[i] !== 0) {
        const age = (now - st[i]) & 0xffff;
        const k = (age * rate) >> 12;
        if (k < 256) cur = (pk[i] * RET[k]) >> 8;
      }
      if (dd > cur) {
        pk[i] = dd;
        st[i] = now;
      }
    }
  }
}

function pen(s, b, us) {
  if (s.mode[b] === 0) {
    s.idle[b] -= us;
    if (s.idle[b] <= 0) begin(s, b);
    return;
  }
  s.ts[b] += us;
  if (s.ts[b] >= s.tl[b]) {
    s.mode[b] = 0;
    s.idle[b] = 150000 + (next(s, b) % (1000000 + 800000 * (s.n - 1)));
    return;
  }
  // turn rate: a bias, two sine clocks and a push back from an edge
  s.ph1[b] = s.ph1[b] + Math.imul(s.f1[b], us);
  s.ph2[b] = s.ph2[b] + Math.imul(s.f2[b], us);
  let om = s.om0[b] + ((s.a1[b] * SIN[s.ph1[b] >>> 22]) >> 14) + ((s.a2[b] * SIN[s.ph2[b] >>> 22]) >> 14);
  let px = s.px[b], py = s.py[b];
  const a = s.hd[b] >>> 22;
  const c = SIN[(a + 256) & 1023], sn = SIN[a];
  // within MARG of a wall, turn away from it unless already heading well inward
  const gl = px < MARG ? Math.min(MARG - px, MARG >> 1) : 0;
  const gr = (W << 8) - px < MARG ? Math.min(MARG - ((W << 8) - px), MARG >> 1) : 0;
  const gt = py < MARG ? Math.min(MARG - py, MARG >> 1) : 0;
  const gb = (H << 8) - py < MARG ? Math.min(MARG - ((H << 8) - py), MARG >> 1) : 0;
  const ix = gl - gr, iy = gt - gb;
  if (ix !== 0 || iy !== 0) {
    const ax = ix < 0 ? -ix : ix, ay = iy < 0 ? -iy : iy;
    const nd = (ax > ay ? ax : ay) + ((ax > ay ? ay : ax) >> 1);
    const cs = ((c * ix + sn * iy) / nd) | 0; // cosine of the heading to the way in, about Q14
    if (cs < 12288) {
      const w = cs < 5734 ? 6554 : 12288 - cs;
      const push = Math.floor((Math.floor(((nd > MARG >> 1 ? MARG >> 1 : nd) * PUSH) / (MARG >> 1)) * w) / 6554);
      om += c * iy - sn * ix >= 0 ? push : -push;
    }
  }
  s.hd[b] = s.hd[b] + Math.imul(om, us);
  const a2 = s.hd[b] >>> 22;
  const dist = Math.floor((s.vq[b] * us) / 1000000);
  px += (SIN[(a2 + 256) & 1023] * dist) >> 14;
  py += (SIN[a2] * dist) >> 14;
  px = px < 0 ? 0 : px > (W << 8) - 1 ? (W << 8) - 1 : px;
  py = py < 0 ? 0 : py > (H << 8) - 1 ? (H << 8) - 1 : py;
  s.px[b] = px;
  s.py[b] = py;
  // pressure along the stroke
  let p = Math.floor((s.ts[b] * 256) / s.tl[b]);
  p = p > 255 ? 255 : p;
  p += (((p * (256 - p)) >> 8) * s.kq[b]) >> 15;
  p = p < 0 ? 0 : p > 255 ? 255 : p;
  const e0 = ENV[p];
  const e = (e0 * (512 - e0)) >> 8; // fuller than a sine: thin only near the two ends
  const rmax = (s.wf[b] * (512 + ((((s.pq * (512 - s.pq)) >> 8) * 1100) >> 8))) >> 8;
  const R = (((230 + (((rmax - 230) * e) >> 8)) * (200 + s.edge * 24)) >> 8);
  const d0 = (((((200 + ((s.pq * 56) >> 8)) * (100 + ((e * 155) >> 8))) >> 8) * (256 - s.edge * 8)) >> 8);
  stamp(s, px, py, R, d0);
}

function advance(s, us) {
  s.clk = (s.clk + us) >>> 0;
  for (let b = 0; b < s.n; b++) pen(s, b, us);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 1, 0.06];
  const burr = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const press = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const hands = kv[2] < 1 ? 1 : kv[2] > 5 ? 5 : kv[2];
  const wipe = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const u = (burr + 1) * 0.5;
  const lvl = Math.floor(u * 11 + 0.5);
  s.edge = Math.floor(u * 7 + 0.5);
  s.pq = Math.floor(press * 64 + 0.5);
  s.n = Math.floor(hands + 0.5);
  s.wi = Math.floor(wipe * 64 + 0.5);
  if (lvl !== s.lvl) {
    blurGrain(s.th, lvl);
    s.lvl = lvl;
  }
  if (!s.ready) {
    for (let b = 0; b < NB; b++) s.rs[b] = rnd32() | 1;
    for (let b = 0; b < NB; b++) s.idle[b] = next(s, b) % 1200000;
    s.ready = true;
    for (let i = 0; i < PRE_STEPS; i++) advance(s, PRE_US);
  }
  const us = Math.min(100000, Math.round(dt * 1e6));
  advance(s, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const s = params.st;
  const now = (s.clk >>> 14) & 0xffff;
  const rate = RATEQ[s.wi];
  const pk = s.pk, st = s.st, th = s.th;
  for (let i = 0; i < N; i++) {
    const p = pk[i];
    if (p === 0) continue;
    const age = (now - st[i]) & 0xffff;
    if (age >= KEEP) {
      pk[i] = 0;
      continue;
    }
    const k = (age * rate) >> 12;
    if (k > 255) continue;
    const v = ((((p * RET[k]) >> 8) * GAIN) >> 8) - th[i];
    if (v <= 0) continue;
    const t = v * SLOPE > 255 ? 255 : v * SLOPE;
    display.setPixel(i & 63, i >> 6, PR[t], PG[t], PB[t]);
  }
}
