// ===== Patternflow pattern =====
// Title:   Free End
// Family:  free-end
// Idea:    A
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 821, sheet 823
// Round:   823
// ===============================
// @matrix 64x128
// @knobs Late=-1..1, Size=0..4, Cut=0..1, Loose=0..1
// Buttons: K3 tap
//
// Knob 1: Late. a
// Knob 2: Size. b
// Knob 3: Front. c
// Knob 4: Loose. d
//
const W = 64, H = 128, HIST = 32;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0], SPAN = [65536, 32768, 131072, 131072];
const GLIDE = 136;
const BAR = [ // from the top down. How many steps long, how tall a step is, 16 to an LED, how heavy, 16 to one, and which way it leans when it is loose, 64 to an LED for an LED
  [3, 132, 15, 28], [2, 168, 22, -35], [3, 144, 16, 24], [2, 116, 26, -42], [3, 160, 13, 32], [4, 128, 19, -38], [2, 176, 11, 35],
  [3, 112, 22, -46], [3, 144, 16, 28], [2, 184, 24, -35], [4, 136, 14, 38], [2, 120, 20, -28], [3, 152, 17, 35],
  [3, 136, 13, -32], [3, 160, 21, 28],
];
const N = BAR.length, M = BAR.reduce((a, b) => a + b[0], 0), MID = 6; // MID is the one that stays where it is
const REST = 620; // 4096 to a blow
const KEEP = 240; // of 256
const KNOCK = 120000;
const HARD = 4096, OPEN = 53; // 
const WAIT = [4, 6], LONG = [2, 3];
const LATE = [0, 720, 1800, 2400, 3200]; // 256 to a step
const FIRST = [0, 0, 0, 5120, 11776]; // 256 to an LED
const TILT = [-160, 96, 320, 480, 704]; // 1024 to an LED for an LED
const EDGE = [0, 11, 31, 51, 64], CUT = [0, 560, 820, 950, 1024];
const SIZE = [430, 760, 1300, 2050, 3100];
const HOT = [[0, 10, 18, 30], [410, 6, 44, 70], [1400, 20, 104, 130], [2400, 96, 196, 196], [3800, 222, 246, 226], [5200, 255, 255, 250], [6000, 255, 255, 255]];
const COLD = [[0, 10, 18, 30], [700, 80, 14, 8], [2200, 232, 66, 10], [4000, 255, 140, 40], [6000, 255, 220, 160]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, time: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    now: 0, wait: 2, blow: 0, end: 0, hard: 4096, hits: new Int32Array(3).fill(9999), much: new Int32Array(3), last: 0, push: 0, jolt: 0, fast: 0,
    r: new Int32Array(HIST * M), l: new Int32Array(HIST * M), gap: new Int32Array(HIST * N), tone: new Uint32Array(1024), at: new Int32Array(W), high: new Int32Array(N), inv: new Int32Array(N), way: new Int32Array(2), late: new Int32Array(W),
  };
  for (let i = 0; i < 1024; i++) s.tone[i] = tone((i - 512) * 16);
  for (let i = 0; i < M; i++) s.r[i] = s.l[i] = REST >> 1;
  for (let i = 0; i < 64; i++) step(s);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761);
  h ^= h >>> 15, h = Math.imul(h, 1274126177), h ^= h >>> 13, s.seed = h >>> 0;
  return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function five(v, k) { // what a knob says, between five places
  const i = min(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
function tone(v) {
  const C = v < 0 ? COLD : HOT, a = min(abs(v), 5999);
  let i = 0;
  while (a >= C[i + 1][0]) i++;
  const p = C[i], q = C[i + 1];
  let all = 0;
  for (let c = 0; c < 3; c++) all |= (p[c + 1] + div((q[c + 1] - p[c + 1]) * (a - p[0]), q[0] - p[0])) << (8 * c);
  return all;
}
function step(s) {
  const a = (s.now & 31), b = (s.now + 1) & 31, R = a * M, L = a * M, P = b * M, G = a * N, Q = b * N, { r, l, gap } = s;
  if (s.blow > 0) s.blow--;
  else if (--s.wait < 0) s.wait = WAIT[0] + deal(s, WAIT[1]), s.blow = LONG[0] + deal(s, LONG[1]), s.end = (s.end + 2 + deal(s, 4)) % 7;
  for (let k = 0, i = 0; k < N; k++) {
    const e = i + BAR[k][0] - 1;
    for (let j = i; j < e; j++) r[P + j + 1] = r[R + j], l[P + j] = l[L + j + 1];
    if (!k) r[P] = REST - l[L];
    if (k === N - 1) l[P + e] = REST - r[R + e];
    else {
      const za = BAR[k][2], zb = BAR[k + 1][2], x = r[R + e], y = l[L + e + 1], t = div(2 * (zb * x + za * y), za + zb);
      const hit = s.blow && s.end + 3 === k ? HARD : 0;
      if (hit || gap[G + k] > 0 || t < -80) gap[Q + k] = clip(gap[G + k] + (((div(16 * (hit - 2 * y), zb) + div(16 * (hit - 2 * x), za)) * OPEN) >> 10), 0, 64 * 44), l[P + e] = hit - x, r[P + e + 1] = hit - y;
      else gap[Q + k] = 0, l[P + e] = t - x, r[P + e + 1] = t - y;
    }
    i = e + 1;
  }
  for (let j = 0; j < M; j++) r[P + j] = (((r[P + j] - (REST >> 1)) * KEEP) >> 8) + (REST >> 1), l[P + j] = (((l[P + j] - (REST >> 1)) * KEEP) >> 8) + (REST >> 1);
  s.now = (s.now + 1) & 0xfffff;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  let t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 131072), d = to - s.k[i];
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (!d) continue;
    s.k[i] += !s.on || t >= s.left[i] ? d : div(d * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[2]) s.push = 80, s.last = (s.last + 1) % 3, s.hits[s.last] = 0, s.much[s.last] = s.hard, s.hard >>= 2;
  s.time += t * 3;
  for (let i = 0; i < 3; i++) s.hits[i] = min(9999, s.hits[i] + t);
  s.hard = min(4096, s.hard + t);
  for (let n = t; n > 0; n -= 16) { // a tap knocks them all apart, and the load brings them back
    const h = min(16, n);
    s.fast = clip(s.fast + (((min(h, s.push) * KNOCK) - (s.jolt * 40 + s.fast * 8) * h) >> 10), -16000, 16000), s.push -= min(h, s.push);
    s.jolt += (s.fast * h) >> 10;
    if (s.jolt < 0) s.jolt = s.fast = 0;
  }
  while (s.time >= 1024) s.time -= 1024, step(s);
  const [k1, k2, k3, k4] = s.k, size = five(SIZE, k2), late = min(7600, div(five(LATE, k1) * 1300, size)), first = five(FIRST, k1);
  for (let k = 0; k < N; k++) s.high[k] = (BAR[k][1] * size) >> 6, s.inv[k] = div(16777216, s.high[k]); // 256 to an LED
  for (let i = 0, n = 0, cut = five(CUT, k3); i < W; i++) {
    if (i >= EDGE[n + 1]) n++;
    const at = s.at[i] = i * 256 + ((((EDGE[n] + EDGE[n + 1] - 1) * 128 - i * 256) * cut) >> 10), z = abs(at - first);
    s.late[i] = div(late * ((((z * z) >> 8) * 41 + z * 1024) >> 8), 227000);
  }
  s.way.set([five(TILT, k1), k4 >> 7]);
}

export function draw(display, params) {
  const s = params.st, { r, l, gap, tone, high, inv, way, late, at } = s, [tilt, loose] = way, now = (s.now - 1) * 256 + (s.time >> 2);
  for (let x = 0; x < W; x++) {
    const T = now - late[x], w = T & 255, X = at[x] - 8192, G = ((T >> 8) & 31) * N, Q = (((T >> 8) + 1) & 31) * N, line = new Int32Array(H * 3);
    const space = (k) => { const g = gap[G + k] + (((gap[Q + k] - gap[G + k]) * w) >> 8); return s.jolt + g * 4 + ((g * loose) >> 8) + ((abs(BAR[k][3] - BAR[k + 1][3]) * loose) >> 4); };
    const wave = [0, 0, 0, 0, 0, 0, 0, 0, 0]; // how far each tap has run here, how long it is, and how hard
    let waves = 0;
    for (let i = 0; i < 3; i++) {
      const g = s.hits[i] - (late[x] >> 3);
      if (g > 0 && g < 2000) wave[waves * 3] = g * 20, wave[waves * 3 + 1] = min(g * 20, 4600), wave[waves * 3 + 2] = (s.much[i] * (2000 - g)) >> 11, waves++;
    }
    const from = 44 * 256 + ((X * tilt) >> 10);
    let y = 44 * 256 + ((X * tilt) >> 10), i = 0; // the top of the one in the middle
    for (let k = MID - 1; k >= 0; k--) y -= space(k) + high[k] * BAR[k][0];
    for (let k = 0; k < N; k++) {
      const own = now - late[x] - (k & 1 ? ((late[63 - x] - late[x]) * loose) >> 10 : 0), n = own >> 8, u = own & 255, A = (n & 31) * M, B = ((n + 1) & 31) * M;
      const h = high[k], top = y + ((X * BAR[k][3] * loose) >> 16), bot = top + h * BAR[k][0];
      for (let j = max(0, top >> 8), e = min(H, (bot + 255) >> 8); j < e; j++) {
        const c = min((j + 1) * 256, bot) - max(j * 256, top), z = clip(((j * 256 + 128 - top) * inv[k]) >> 16, 0, BAR[k][0] * 256 - 1), m = i + (z >> 8), f = z & 255;
        const p = ((f - u) * h) >> 8, q = ((256 - f - u) * h) >> 8, r0 = r[A + m], r1 = r[B + m], l0 = l[A + m], l1 = l[B + m];
        let v = r1 + l1 + (((r0 - r1) * clip(p + 128, 0, 256)) >> 8) + (((l0 - l1) * clip(q + 128, 0, 256)) >> 8);
        for (let i = 0; i < waves * 3; i += 3) {
          const d = wave[i] - abs(j * 256 + 128 - from);
          v += (wave[i + 2] * min(clip(d + 128, 0, 256), clip(wave[i + 1] - d + 128, 0, 256))) >> 8;
        }
        const o = tone[clip((v >> 4) + 512, 0, 1023)];
        line[j * 3] += (o & 255) * c, line[j * 3 + 1] += ((o >> 8) & 255) * c, line[j * 3 + 2] += ((o >> 16) & 255) * c;
      }
      y += h * BAR[k][0] + (k < N - 1 ? space(k) : 0), i += BAR[k][0];
    }
    for (let j = 0; j < H; j++) display.setPixel(x, j, min(255, line[j * 3] >> 8), min(255, line[j * 3 + 1] >> 8), min(255, line[j * 3 + 2] >> 8));
  }
}
