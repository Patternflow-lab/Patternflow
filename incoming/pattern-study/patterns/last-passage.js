// ===== Patternflow pattern =====
// Title:   Last Passage
// Family:  last-passage
// Idea:    x
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 828, sheet 830
// Round:   830
// ===============================
// @matrix 64x128
// @knobs Partials=-1..1, Linger=0..4, Shutter=0..1, Fray=0.06..1
// Buttons: K3 tap plucks
//
const W = 64, H = 128, PAST = 256, MODES = 6, MANY = 3, BINS = 1024;
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719];
const GLIDE = 136;
const SWAY = [17448304, 22817013, 48318382, 76504105, 107374182, 140928614]; // a turn is 2^32, by the tick
const FAR = [1664, 2944, 1408, 896, 576, 448]; // 64 to an LED
const ROUGH = [[3600, 5400, 0, 0, 0, 0], [4096, 4096, 4096, 4096, 4096, 4096], [3000, 2000, 6000, 8800, 11500, 13000]];
const SPRING = [40, 57, 236, 549, 1030, 1720], DRAG = [300, 210, 250, 300, 360, 430], BUMP = [1230, 2370, 2130, 1760, 1350, 980];
const PER = 14 * 64;
const NIGHT = 0x080a24, LINE = 0xfffaec;
const WARM = [NIGHT, 0x5c0c48, 0xe02c46, 0xff9654, 0xfff0cd], COOL = [NIGHT, 0x083664, 0x0e96a0, 0x82e6be, 0xf5ffe1];
const rgb = (c) => [c >> 16, (c >> 8) & 255, c & 255];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    two: new Int32Array(257), ink: [new Uint32Array(BINS), new Uint32Array(BINS)], phi: new Int16Array(MODES * H), seen: [-1, -1, -1],
    at: new Uint32Array(MODES * MANY), far: new Int32Array(MODES * MANY), x: new Int32Array(MODES * MANY), go: new Int32Array(MODES * MANY),
    raw: new Int16Array(MODES * MANY * PAST), past: new Int16Array(MODES * MANY * PAST), head: 0, late: 0, beat: 0, many: 1,
    push: new Int32Array(MODES * MANY), pull: 0, next: 90, calm: 48,
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  for (let m = 0; m < MODES; m++) for (let y = 0; y < H; y++) s.phi[m * H + y] = cosine(m * (2 * y + 1) * 128) >> 2;
  for (let i = 0; i < MODES * MANY; i++) s.at[i] = deal(s, 65536) * 65536, s.far[i] = (FAR[i % MODES] * (768 + deal(s, 512))) >> 10;
  for (let i = 0; i < PAST; i++) tick(s);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const cosine = (t) => sine(t + 16384);
function two(s, x) { // 2 to the x 65536ths, 16384 to one
  const i = x >> 16, f = (x >> 8) & 255, m = s.two[f] + (((s.two[f + 1] - s.two[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}
function pluck(s, at, size) { // at from 0 to 65536 down the string, size in LEDs, and it takes a quarter of a second to pull
  for (let n = 0; n < MANY; n++) for (let m = 0; m < MODES; m++) s.push[n * MODES + m] = ((BUMP[m] * cosine(m * (at >> 1))) >> 14) * size;
  s.pull = 8;
}
function bend(s, n, i) { // what the knobs make of one moment of string n
  const k1 = s.k[0], k4 = s.k[3];
  for (let m = 0; m < MODES; m++) {
    const lo = ROUGH[1][m], hi = ROUGH[k1 < 32768 ? 0 : 2][m], w = lo + (((hi - lo) * (abs(k1 - 32768) >> 3)) >> 12);
    const a = s.raw[m * PAST + i], b = s.raw[(n * MODES + m) * PAST + i];
    s.past[(n * MODES + m) * PAST + i] = ((a + (((b - a) * (k4 >> 4)) >> 12)) * w) >> 12;
  }
}
function tick(s) { // 32 to a second. What is written is the moment to come, and what is drawn is on its way there
  if (--s.next <= 0) pluck(s, 6554 + deal(s, 52429), (deal(s, 2) ? 1 : -1) * (16 + deal(s, 14))), s.next = 96 + deal(s, 96);
  s.head = (s.head + 1) & (PAST - 1), s.beat = (s.beat + 1) % (PER >> 6), s.calm = min(48, s.calm + 1);
  const i = (s.head + 1) & (PAST - 1);
  for (let j = 0; j < MODES * MANY; j++) {
    const m = j % MODES;
    s.at[j] = s.at[j] + SWAY[m] + (((SWAY[m] >> 6) * div(j, MODES)) * 3) >>> 0;
    s.go[j] += -((s.x[j] * SPRING[m]) >> 12) - ((s.go[j] * DRAG[m]) >> 12);
    s.x[j] += s.go[j] + (s.pull ? s.push[j] >> 3 : 0);
    s.raw[j * PAST + i] = ((s.far[j] * sine(s.at[j] >>> 16)) >> 14) + (s.x[j] >> 6);
  }
  if (s.pull) s.pull--;
  for (let n = 0; n < s.many; n++) bend(s, n, i);
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1, s.many = s.k[3] ? MANY : 1;
  if (input && input.btnPressed && input.btnPressed[2]) pluck(s, 32768, (middle(s) > 2048 ? -44 : 44) * s.calm >> 5), s.calm = 0;
  for (s.late += t; s.late >= 32; s.late -= 32) tick(s);
  if (s.k[0] !== s.seen[0] || s.k[3] !== s.seen[2]) { s.seen[0] = s.k[0], s.seen[2] = s.k[3]; for (let n = 0; n < s.many; n++) for (let i = 0; i < PAST; i++) bend(s, n, i); }
  if (s.k[1] !== s.seen[1]) s.seen[1] = s.k[1], glow(s);
}
function middle(s) { let x = 2048; for (let m = 0; m < MODES; m++) x += (s.past[m * PAST + s.head] * s.phi[m * H + 64]) >> 12; return x; }
function glow(s) { // what is left of the light, by how long ago it was, 128 to a second
  const fall = two(s, -23600 - s.k[1] * 9 - (s.k[1] >> 1)); // 65536 to a halving
  for (let i = 0; i < BINS; i++) {
    const body = two(s, -min(i * fall, 1900000)), hot = two(s, -i * 6554), v = min(4095, (hot * 1250 + body * 2846) >> 14), j = v >> 10, f = v & 1023;
    for (let d = 0; d < 2; d++) {
      const a = rgb((d ? WARM : COOL)[j]), b = rgb((d ? WARM : COOL)[j + 1]);
      s.ink[d][i] = a.reduce((c, _, n) => c * 256 + a[n] + (((b[n] - a[n]) * f) >> 10), 0);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { past, phi, ink, late, head, many } = s, best = new Int32Array(W), now = new Int32Array(MANY), to = new Int32Array(MANY), col = new Uint32Array(W), thread = clip(256 - (s.k[1] >> 6), 0, 256);
  const cut = (s.k[2] * (PER * 10 >> 4)) >> 16, base = s.beat * 64 + late * 2 + PER * 20;
  const at = (n, i, y) => { let x = 0; for (let m = 0; m < MODES; m++) x += past[(n * MODES + m) * PAST + i] * phi[m * H + y]; return 2048 + (x >> 12); };
  const here = (n, y) => { const a = at(n, head, y), b = at(n, (head + 1) & (PAST - 1), y); return a + (((b - a) * late) >> 5); };
  for (let n = 0; n < many; n++) to[n] = here(n, 0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) best[x] = 131070 + (x * 64 + 32 < to[0] ? 1 : 0); // where it has not been for eight seconds it is still on the side it left by
    for (let n = 0; n < many; n++) {
      const x0 = now[n] = to[n];
      let lo = x0, hi = x0, px = x0, old = 0;
      to[n] = y < H - 1 ? here(n, y + 1) : x0;
      for (let a = 0; a < PAST - 2; a++) {
        const x = at(n, (head - a) & (PAST - 1), y), age = late * 2 + a * 64;
        if (x < lo) {
          const c0 = max(0, (x + 31) >> 6), c1 = min(W, (lo + 31) >> 6);
          if (c0 < c1) for (let c = c0, per = div((age - old) * 256, px - x); c < c1; c++) { const g = (old + (((px - c * 64 - 32) * per) >> 8)) * 2 + 1; if (g < best[c]) best[c] = g; }
          lo = x;
        } else if (x > hi) {
          const c0 = max(0, (hi + 31) >> 6), c1 = min(W, ((x - 32) >> 6) + 1);
          if (c0 < c1) for (let c = c0, per = div((age - old) * 256, x - px); c < c1; c++) { const g = (old + (((c * 64 + 32 - px) * per) >> 8)) * 2; if (g < best[c]) best[c] = g; }
          hi = x;
        }
        px = x, old = age;
        if (lo <= 32 && hi >= W * 64 - 32) break;
      }
    }
    for (let x = 0; x < W; x++) {
      const g = best[x], age = g >> 1;
      let t = ink[g & 1][min(BINS - 1, age >> 4)];
      if (cut) {
        const u = (base - age) % PER - (PER - cut), f = clip(u * 8, 0, 256);
        if (f) t = mix(t, NIGHT, f);
      }
      col[x] = t;
    }
    for (let n = 0; n < many; n++) { // the string may stand anywhere within an LED, and that one takes some of both sides
      const c = now[n] >> 6, f = now[n] & 63;
      if (c < 0 || c >= W) continue;
      if (f < 32) c && (col[c] = mix(col[c], col[c - 1], f * 4)); else c < W - 1 && (col[c] = mix(col[c], col[c + 1], 256 - f * 4));
    }
    for (let x = 0; x < W; x++) {
      let t = col[x], w = 0;
      if (thread) for (let n = 0; n < many; n++) w = max(w, 256 - div(abs(x * 64 + 32 - now[n]) * 256, max(64, abs(to[n] - now[n]))));
      if (w > 0) t = mix(t, LINE, (w * thread) >> 8);
      display.setPixel(x, y, t >>> 16, (t >> 8) & 255, t & 255);
    }
  }
}
function mix(a, b, f) { const m = (n) => ((a >>> n) & 255) + ((((b >>> n) & 255) - ((a >>> n) & 255)) * f >> 8); return m(16) * 65536 + m(8) * 256 + m(0); }
