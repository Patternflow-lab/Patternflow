// ===== Patternflow pattern =====
// Title:   Out of Step
// Family:  light
// Fabric:  veil
// Idea:    Two creatures of thin glass skin hang in the dark and beat, slowly. Each beat runs from the bell down into eight arms and reaches their tips late, and one beats a little faster than the other, so about once a minute they fall into step and drift out of it again. The skin is all light: where you look straight through it it is faint, and where it turns edge on it gathers into a line
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 721; each skin is a closed net of patches that keep their own light, laid on the panel in threads, so its outline brightens by itself, and the way each patch is turned tells the outside from the inside
// Round:   721
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Open=1..4, Length=-1..1, Hue=-1..1
// Knob 1: Lean. Which way they swim, tipped over to the left or to the right.
// Knob 2: Open. How wide they open, from a folded bud to a broad umbrella.
// Knob 3: Length. How far the arms trail, from a short fringe to past the foot of the panel.
// Knob 4: Hue. The colours of the outside and the inside, which change together: green and aqua, sea blue and orchid, blue and coral, violet and rose, red and amber.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, EW = W + 4, EH = H + 4; // microseconds, 60 ticks a second; the light is gathered with two LEDs to spare on every side
const NU = 32, NV = 13, NB = 5, ROW = NU + 1; // each creature is a net of patches: how many round it, how many from its crown to its tips, and how many of those are the bell
const GO = [8544762, 4785067, 6835810, 4557206, 2392533, 740000, 1010000, 7310000, 5230000, 6120000, 4010000, 2030000, 860000, 640000], FROM = [2485445000, 2078766000, 1128965000, 752973000, 1038880000, 3067950000, 282981000, 2596494000, 1904828000, 622661000, 3160363000, 1220698000, 3844049000, 832064000]; // seven slow waves for each of the two, the beat, the sway, the ripple, the roll, the tilt, and the drift across and up: how fast each turns, 4294967296ths of a turn in a tick, and where it starts
const SIZE = [182, 140], GLOW = [226, 170], CX = [6528, 11904], CY = [12160, 24704]; // how large each of the two is and how much light it has, 256ths, and the place it drifts about, 256ths of an LED
const THREADS = 170; // how close the threads lie, 256ths of one to an LED
const FACE = [ // what a level of light looks like on the outside, for five places of the last knob
  [0x000000, 0x0c3a1c, 0x24954c, 0x68d88c, 0xc6f2cc],
  [0x000000, 0x0c3050, 0x1f78a0, 0x5cbccc, 0xc8eeee],
  [0x000000, 0x11185a, 0x2b50ac, 0x5fa1d6, 0xb8dbee],
  [0x000000, 0x34105a, 0x7a2cb4, 0xb868de, 0xe6c4f4],
  [0x000000, 0x50101c, 0xb8303c, 0xe8705c, 0xf8c8a8],
], LINING = [ // and on the inside
  [0x000000, 0x0c3440, 0x1c88a0, 0x5cccd4, 0xc4f0ee],
  [0x000000, 0x3a1450, 0x8a3ca8, 0xc884d0, 0xf0d0ec],
  [0x000000, 0x4a1a30, 0xb04a68, 0xe49a94, 0xf8dcc8],
  [0x000000, 0x541238, 0xc23c70, 0xec84a0, 0xfad4d8],
  [0x000000, 0x50280c, 0xb8662a, 0xeea858, 0xfae0b0],
];
const TAP = Int32Array.from({ length: 32 }, (_, i) => ((2 * i + 1) * (2 * i + 1)) >> 5); // how much of a thread falls on the LED beside its own, by how near it runs, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const LAMP = Int32Array.from({ length: 257 }, (_, t) => 52 + ((((t * t) >> 8) * 170 + t * 34) >> 8)); // it is lit from one side: from its shaded side to its lit one, 256ths
const FULL = 2048, LEVEL = new Int32Array(FULL); // light saturates the way film does, a quick part and a slow one, 1023rds
for (let i = 0, a = 16777216, b = 16777216; i < FULL; i++) {
  LEVEL[i] = Math.floor((757 * (16777216 - a) + 266 * (16777216 - b)) / 16777216);
  if (i >= 20) a = Math.floor((a * 65026) / 65536), b = Math.floor((b * 65472) / 65536);
}
const PART = Int32Array.from({ length: 65 }, (_, i) => Math.floor(65536 / Math.max(1, i))), OVER = Int32Array.from({ length: 512 }, (_, i) => Math.floor(16777216 / (i + 512))); // one over a number of threads, 65536ths; and one over 512 to 1023, 16777216ths
const VEIL = Int32Array.from({ length: 257 }, (_, i) => { const u = clip(Math.floor(((i - 51) * 256) / 90), 0, 256); return 256 - ((u * u * (768 - 2 * u)) >> 16); }); // how much of the outside shows through the inside, by the inside's share of the light
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(14), co: ints(ROW), si: ints(ROW), arm: ints(ROW), len: ints(ROW), lit: ints(ROW), hue: -1000, x: ints(ROW * (NV + 1)), y: ints(ROW * (NV + 1)), l: ints(ROW * (NV + 1)), face: new Uint16Array(EW * EH), lining: new Uint16Array(EW * EH), one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The colours of 1024 levels of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const n = i >> 8, f = i & 255;
    let c = 0, top = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | v, top = Math.max(top, v);
    }
    C[i] = top > 12 ? c : 0; // under what the panel shows
  }
}
// One thread of it, laid along the way it runs furthest: an LED at a time, each shared with the LEDs on both sides of it.
function thread(to, along, over, most, wide, p, q, pl, p1, q1, ql, light) {
  const run = p1 - p;
  if (run < 65536) { // shorter than an LED, so all of it falls in one place, on the four LEDs round it
    const u = p + (run >> 1), v = (q + q1) >> 1, m = u >> 16, n = v >> 16;
    if (m < 0 || n < 0 || m >= most || n > wide + 1) return;
    const o = m * along + n * over, e = (light * ((pl + ql) >> 1)) >> 8, right = (e >> 4) * ((u >> 12) & 15), left = e - right, f = (v >> 12) & 15, a = (left >> 4) * f, b = (right >> 4) * f;
    to[o] = Math.min(65535, to[o] + left - a), to[o + along] = Math.min(65535, to[o + along] + right - b);
    to[o + over] = Math.min(65535, to[o + over] + a), to[o + along + over] = Math.min(65535, to[o + along + over] + b);
    return;
  }
  const long = run >> 5, s = 22 - Math.clz32(long), inv = OVER[(long >> s) - 512]; // one over its length
  const e = ((light >> 2) * inv) >> (11 + s); // the light on one LED of it, 8192ths
  if (e * Math.max(pl, ql) < 190000) return; // too dim to see
  const slope = (((q1 - q) >> 8) * inv) >> (5 + s), dw = ((e >> 3) * (((ql - pl) * inv) >> (7 + s))) >> 3; // how far it leans, and how the light changes along it
  let m = (p + 32768) >> 16, end = (p1 + 32768) >> 16;
  const off = m * 65536 - p;
  let v = q - 32768 + (((slope >> 4) * (off >> 4)) >> 8), w = e * pl + (((dw >> 4) * (off >> 8)) >> 4), part = (off + 32768) >> 8; // how much of the first LED it covers, 256ths
  if (m < 0) v -= slope * m, w -= dw * m, m = 0, part = 256;
  const last = end > most ? 256 : (p1 - end * 65536 + 32768) >> 8;
  if (end > most) end = most;
  for (let o = m * along; m <= end; m++, o += along, v += slope, w += dw, part = 256) {
    const n = v >> 16;
    if (n < 0 || n > wide) continue;
    const c = m === end ? last : part, lit = Math.max(0, w >> 8), all = c === 256 ? lit : (lit * c) >> 8, f = (v >> 11) & 31, a = (all * TAP[31 - f]) >> 8, b = (all * TAP[f]) >> 8, i = o + n * over, j = i + over, g = j + over;
    to[i] = Math.min(65535, to[i] + a), to[j] = Math.min(65535, to[j] + all - a - b), to[g] = Math.min(65535, to[g] + b);
  }
}
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 14; i++) ph[i] += GO[i];
}
export function setup(params) {
  params.st = newState();
  const s = params.st;
  for (let i = 0; i < ROW; i++) { // round it: where each corner of a ring stands, how much of an arm it is, how long that arm is, and how much light falls on it
    const h = Math.floor((i * 65536) / NU), c = (sin(8 * h + 16384) + 16384) >> 7;
    s.co[i] = sin(h + 16384), s.si[i] = sin(h), s.arm[i] = 256 - ((c * c * (768 - 2 * c)) >> 16);
    s.len[i] = 256 + ((sin(3 * h + 10430) * 31 + sin(5 * h) * 20) >> 14), s.lit[i] = LAMP[clip(128 + ((sin(h + 12734) * 141) >> 14), 0, 256)];
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 14; i++) s.ph[i] = FROM[i] + (hash(seed + i) >>> 5); // near the pose it opens best in, never quite the same
    s.k.set(s.want);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, x, y, l, face, lining, one, two } = s;
  const few = Math.max(0, 512 - k[1]), many = Math.max(0, k[1] - 512) >> 1; // how far they are folded, and how far opened, 256ths
  const wide = few ? mix(76, 40, few) : mix(76, 116, many), tall = few ? mix(72, 90, few) : mix(72, 50, many), tips = few ? mix(141, 110, few) : mix(141, 330, many); // how wide a bell is and how tall, quarters of an LED, and how wide the arms are at their tips, 256ths of that
  const trail = k[2] < 0 ? mix(76, 28, -k[2]) : mix(76, 150, k[2]), high = k[2] < 0 ? mix(-36, -12, -k[2]) : mix(-36, -35, k[2]); // how far the arms trail, LEDs, and how high the bell hangs
  const glow = few ? mix(256, 190, few) : mix(256, 360, many), heart = (18480 * glow) >> 8, limb = ((k[2] < 0 ? mix(15750, 9000, -k[2]) : mix(15750, 21000, k[2])) * glow) >> 8; // the light of one patch of a bell, and of an arm
  face.fill(0), lining.fill(0);
  for (let who = 0; who < 2; who++) {
  const at = (i) => s.ph[who * 7 + i] >>> 16, size = SIZE[who];
  const tilt = ((sin(at(4)) * 3300) >> 14) + ((k[0] * 5000) >> 8), ca = (sin(tilt + 16384) * size) >> 8, sa = (sin(tilt) * size) >> 8; // how far it is tipped over
  const cx = CX[who] + ((sin(at(5)) * 1700 - sa * 5200) >> 14), cy = CY[who] + ((sin(at(6)) * 1500) >> 14), beat = sin(at(0)), rise = (sin(at(0) - 12500) * 768) >> 14; // where it has drifted to, and how far the last beat threw it up, 256ths of an LED

  // The net: a bell that narrows as it beats, and from its rim the arms, which feel the beat later the further down they are.
  for (let j = 0, n = 0; j <= NV; j++) {
    const q = Math.min(j, NB), w = Math.floor(((j - q) * 256) / (NV - NB)), bow = Math.floor((q * 17314) / NB), c = sin(bow + 16384), b = sin(bow); // how far down the bell this ring is, and how far down the arms, 256ths
    const late = sin(at(0) - Math.floor((q * 5215) / NB) - ((w * 22946) >> 8)), ring = ((((b * wide) >> 8) * (256 + ((late * (Math.floor((q * 36) / NB) - ((w * 18) >> 8))) >> 14))) >> 8) * (256 + (((tips - 256) * w) >> 8)) >> 8; // how wide it is here, 256ths of an LED
    const down = high * 256 - ((((c * tall) >> 8) * (256 - ((beat * 28) >> 14))) >> 8) - rise, fall = trail * ((w * (232 + ((w * 24) >> 8))) >> 8), lean = 77 - ((38 * w) >> 8);
    const fade = w ? 256 - ((w * (200 + ((56 * w) >> 8))) >> 8) : (b * 115) >> 14, rim = j === NB ? 400 : j === NB - 1 ? 310 : 256, gap = w ? (Math.min(256, w * 3) * 243) >> 8 : Math.floor((q * 90) / NB); // how much light it has, and how dark it is between the arms
    const roll = at(3) - ((w * 41720) >> 8), sway = at(1) - ((w * 31290) >> 8), ripple = at(2) - ((w * 52150) >> 8);
    for (let i = 0; i < ROW; i++, n++) {
      const h = Math.floor((i * 131072) / NU), r = ring + ((w * sin(h + roll) * 7) >> 15), v = down + ((fall * s.len[i] + ((s.si[i] * r) >> 14) * lean) >> 8);
      const u = ((s.co[i] * r) >> 14) + ((w * (sin(sway + ((s.si[i] * 3650) >> 14)) * 22 + sin(h + ripple) * 5)) >> 15);
      x[n] = cx + ((u * ca - v * sa) >> 14), y[n] = cy + ((u * sa + v * ca) >> 14);
      l[n] = (((s.lit[i] * (256 - ((gap * s.arm[i]) >> 8))) >> 8) * ((fade * rim) >> 8)) >> 8;
    }
  }
  // The light: it belongs to the patch and not to the LED, laid down in threads about an LED apart, so where the skin turns edge on it is bright.
  for (let j = 0; j < NV; j++) {
    const light = ((j < NB ? heart : limb) * GLOW[who]) >> 8;
    for (let i = 0; i < NU; i++) {
      const p = j * ROW + i, q = p + ROW, x0 = x[p], x1 = x[q], x2 = x[p + 1], x3 = x[q + 1], y0 = y[p], y1 = y[q], y2 = y[p + 1], y3 = y[q + 1];
      if (Math.max(l[p], l[q], l[p + 1], l[q + 1]) < 18) continue; // too dim to see
      if ((x0 < 0 && x1 < 0 && x2 < 0 && x3 < 0) || (y0 < 0 && y1 < 0 && y2 < 0 && y3 < 0)) continue;
      if ((x0 > 17152 && x1 > 17152 && x2 > 17152 && x3 > 17152) || (y0 > 33536 && y1 > 33536 && y2 > 33536 && y3 > 33536)) continue;
      const ux = (x1 - x0 + x3 - x2) >> 1, uy = (y1 - y0 + y3 - y2) >> 1, reach = Math.max(64, Math.abs(ux), Math.abs(uy)); // one thread down the patch, and how many LEDs it steps over
      const apart = Math.floor(Math.max(Math.abs(ux * (y2 - y0) - uy * (x2 - x0)), Math.abs(ux * (y3 - y1) - uy * (x3 - x1))) / reach), broad = Math.max(far(x2 - x0, y2 - y0), far(x3 - x1, y3 - y1)); // how far it is across all the threads, and how broad the patch is
      const nv = clip(Math.max((apart * THREADS) >> 16, Math.floor((broad * 2) / reach)) + 1, 1, 64), part = PART[nv];
      const each = (light * part) >> 13, ex = (x2 - x0 + x3 - x1) >> 1, ey = (y2 - y0 + y3 - y1) >> 1;
      const ax = ((x2 - x0) * part) >> 8, ay = ((y2 - y0) * part) >> 8, al = ((l[p + 1] - l[p]) * part) >> 8; // from thread to thread along its upper edge, 65536ths
      const bx = ((x3 - x1) * part) >> 8, by = ((y3 - y1) * part) >> 8, bl = ((l[q + 1] - l[q]) * part) >> 8; // and along its lower one
      let gx = x0 * 256 + (ax >> 1), gy = y0 * 256 + (ay >> 1), gl = l[p] * 256 + (al >> 1), hx = x1 * 256 + (bx >> 1), hy = y1 * 256 + (by >> 1), hl = l[q] * 256 + (bl >> 1);
      for (let r = 0; r < nv; r++, gx += ax, gy += ay, gl += al, hx += bx, hy += by, hl += bl) {
        const to = ((hx - gx) >> 8) * ey - ((hy - gy) >> 8) * ex > 0 ? face : lining; // whether you see the outside of it or the inside
        if (Math.abs(hx - gx) >= Math.abs(hy - gy)) {
          if (gx <= hx) thread(to, 1, EW, W + 3, H + 1, gx, gy, gl >> 8, hx, hy, hl >> 8, each);
          else thread(to, 1, EW, W + 3, H + 1, hx, hy, hl >> 8, gx, gy, gl >> 8, each);
        } else if (gy <= hy) thread(to, EW, 1, H + 3, W + 1, gy, gx, gl >> 8, hy, hx, hl >> 8, each);
        else thread(to, EW, 1, H + 3, W + 1, hy, hx, hl >> 8, gy, gx, gl >> 8, each);
      }
    }
  }
  }
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1023, (k[3] + 256) * 2), n = u >> 8;
    ramp(one, FACE[n], FACE[n + 1], u & 255), ramp(two, LINING[n], LINING[n + 1], u & 255);
  }
  for (let v = 0; v < H; v++) for (let u = 0, o = (v + 2) * EW + 2; u < W; u++, o++) {
    const a = LEVEL[face[o] >> 5], b = LEVEL[lining[o] >> 5];
    if (a + b < 24) continue;
    let c = one[a];
    if (b) {
      const q = two[b], h = VEIL[Math.floor((b * 256) / (a + b))], rb = (((c & 0xff00ff) * h) >>> 8) & 0xff00ff, gg = (((c & 0xff00) * h) >>> 8) & 0xff00; // the inside lies over the outside
      c = (Math.min(0xff0000, (q & 0xff0000) + (rb & 0xff0000)) | Math.min(0xff00, (q & 0xff00) + gg) | Math.min(0xff, (q & 0xff) + (rb & 0xff))) >>> 0;
    }
    if (c) display.setPixel(u, v, c >> 16, (c >> 8) & 255, c & 255);
  }
}
const far = (a, b) => { const p = Math.abs(a), q = Math.abs(b); return p > q ? p + ((q * 3) >> 3) : q + ((p * 3) >> 3); }; // how long a side is, near enough
