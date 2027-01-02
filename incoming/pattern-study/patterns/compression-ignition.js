// ===== Patternflow pattern =====
// Title:   Compression Ignition
// Family:  compression-ignition
// Idea:    x
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 828, sheet 830
// Round:   830
// ===============================
// @matrix 64x128
// @knobs Rooms=-1..1, Give=0..4, Lean=0..1, Echo=0.06..1
// Buttons: K2 tap fires
//
const W = 64, H = 128, DEEP = 5, ROOMS = 32, PAST = 512, SPAN_D = 300;
const { max, min, abs, floor, imul, clz32, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719];
const GLIDE = 136;
const SIDE = 19661, UNEVEN = [-45000, 90000], TILT = [3750, 4590], TINT = [70, 110]; // one wall in so many runs the other way; how much more gas is on its one side; how far it leans; how much paler
const OPENS = [0, 5000, 16000, 29000];
const SPRING = 262, DRAG = 72; // 
const SHARE = 62500; // how much of the panel a burning room would take
const WAIT = [126, 90], RISE = [70, 20], COOL = 4066; // ticks
const REST = 360, PRESS = 190, FLAME = [680, 340], LOUD = 16000, REACH = 126; // light
const INK = [0x04323c, 0x1a8c80, 0x98dcb0, 0xffe0a8, 0xff8c78].map((c) => [c >> 16, (c >> 8) & 255, c & 255]);

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    two: new Int32Array(257), lg: new Int32Array(129), ink: new Uint32Array(1280), heat: [new Int32Array(640), new Int32Array(640)], fade: new Int32Array(SPAN_D),
    down: new Uint8Array(ROOMS), more: new Int32Array(ROOMS), tilt: new Int32Array(ROOMS), tint: new Int32Array(ROOMS), // what is fixed for each wall
    at: new Int32Array(ROOMS), was: new Int32Array(ROOMS), go: new Int32Array(ROOMS), past: new Int16Array(ROOMS * PAST), head: 0, late: 0, // where each wall is and has been
    open: new Int32Array(DEEP), gas: new Int32Array(ROOMS), pale: new Int32Array(ROOMS), sum: new Int32Array(ROOMS * 2), rest: new Int32Array(ROOMS), all: 1, seen: -1,
    room: new Int32Array(8).fill(-1), age: new Int32Array(8), kind: new Int32Array(8), full: new Int32Array(8), slot: 0, last: [-1, -1], next: 20, calm: 90,
    box: new Int32Array(ROOMS * 8), tight: new Int32Array(ROOMS), light: new Int32Array(ROOMS), glow: new Int32Array(ROOMS * SPAN_D), a: new Int32Array(ROOMS), b: new Int32Array(ROOMS), c: new Int32Array(ROOMS), row: new Int32Array(ROOMS),
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  for (let i = 0; i <= 128; i++) { // and how often a number has to be doubled
    let x = 16777216 + i * 131072, r = 0;
    for (let b = 32768; b; b >>= 1) { x = floor(x * x / 16777216); if (x >= 33554432) x = floor(x / 2), r += b; }
    s.lg[i] = i < 128 ? r : 65536;
  }
  for (let j = 0; j < 2; j++) for (let i = 0, e = 65536; i < 640; i++) {
    const r = RISE[j], t = div(min(i, r) * 4096, r);
    s.heat[j][i] = i <= r ? (j ? 4096 - (((4096 - t) * (4096 - t)) >> 12) : (((t * t) >> 12) * (12288 - 2 * t)) >> 12) : (e = (e * COOL) >> 12, e >> 4);
  }
  for (let i = 0, e = 65536; i < SPAN_D; i++) s.fade[i] = e >> 4, e = (e * (4096 - div(4096, REACH / 2 | 0))) >> 12;
  for (let i = 0; i < 1280; i++) {
    const x = i * 2 - 640 - 480, t = clip(512 + div(x * 760, 640 + abs(x)), 0, 1023) * (INK.length - 1), j = t >> 10, f = t & 1023;
    s.ink[i] = [0, 1, 2].reduce((v, n) => v * 256 + INK[j][n] + (((INK[j + 1][n] - INK[j][n]) * f) >> 10), 0);
  }
  for (let i = 1; i < ROOMS; i++) {
    const d = 31 - clz32(i);
    s.down[i] = (d & 1) ^ (d > 1 && deal(s, 65536) < SIDE ? 1 : 0) ? 0 : 1;
    s.more[i] = UNEVEN[0] + deal(s, UNEVEN[1]);
    s.tilt[i] = (TILT[0] + deal(s, TILT[1])) * (deal(s, 2) ? 1 : -1);
    s.tint[i] = (TINT[0] + deal(s, TINT[1])) * (deal(s, 2) ? 1 : -1);
  }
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
function lg(s, n) { // how often one has to be doubled to make n, 65536 to once
  const b = 31 - clz32(n), m = b > 15 ? n >> (b - 15) : n << (15 - b), f = (m >> 8) & 127;
  return b * 65536 + s.lg[f] + (((s.lg[f + 1] - s.lg[f]) * (m & 255)) >> 8);
}
const upto = (x) => (x = clip(x, 0, 4096), (((x * x) >> 12) * (12288 - 2 * x)) >> 12); // from 0 to 4096 without a corner

function share(s, k1) { // how much gas there is in every room. A new one begins with none, flat against a wall
  s.open[0] = 4096;
  for (let d = 1; d < DEEP; d++) {
    const x = clip(div((k1 - OPENS[d - 1]) * 115, 1024), 0, 4096);
    s.open[d] = d > 1 ? upto(x) : (x * (8192 - x)) >> 12;
  }
  for (let l = 0; l < ROOMS; l++) {
    let n = 4096, t = 0;
    for (let d = 0, i = 1; d < DEEP; d++) {
      const r = (l >> (DEEP - 1 - d)) & 1, a = s.open[d];
      n = r ? (n * a) >> 12 : (n * two(s, (s.more[i] >> 4) * a >> 8)) >> 14;
      t += d ? r * s.tint[i] : (r ? -1 : 1) * s.tint[i], i = i * 2 + r;
    }
    s.gas[l] = n, s.pale[l] = div(t * 300, 300 + abs(t));
  }
  s.all = sums(s, (l) => s.gas[l]);
  for (let i = 1; i < ROOMS; i++) s.rest[i] = s.sum[i] ? floor((s.sum[i * 2] * 1048576) / s.sum[i]) : 1048576;
}
function sums(s, of) {
  for (let l = 0; l < ROOMS; l++) s.sum[ROOMS + l] = of(l);
  for (let i = ROOMS - 1; i; i--) s.sum[i] = s.sum[i * 2] + s.sum[i * 2 + 1];
  return s.sum[1];
}
function ignite(s, kind, full) {
  let best = -1, most = 0;
  for (let l = 0; l < ROOMS; l++) {
    if (s.gas[l] * 64 < s.all || s.last.includes(l)) continue;
    const j = (ROOMS + l) * 4, v = (kind ? 600000 - ((abs(s.box[j] + s.box[j + 2] - W * 256) * 2 + abs(s.box[j + 1] + s.box[j + 3] - H * 256)) * 4) : s.tight[l] * 256 + 600000) + deal(s, 30000);
    if (v > most) most = v, best = l;
  }
  if (best < 0) best = s.last[1] < 0 ? s.last[0] ^ 16 : s.last[1];
  s.last = [best, s.last[0]], s.slot = (s.slot + 1) & 7;
  s.room[s.slot] = best, s.age[s.slot] = 0, s.kind[s.slot] = kind, s.full[s.slot] = full;
}
function tick(s) {
  if (--s.next <= 0) ignite(s, 0, 4096), s.next = WAIT[0] + deal(s, WAIT[1]);
  s.calm = min(90, s.calm + 1);
  const hot = new Int32Array(ROOMS);
  for (let j = 0; j < 8; j++) {
    const l = s.room[j];
    if (l < 0) continue;
    if (++s.age[j] >= 640) { s.room[j] = -1; continue; }
    hot[l] = min(4096, hot[l] + ((s.heat[s.kind[j]][s.age[j]] * s.full[j]) >> 12));
  }
  sums(s, (l) => {
    const n = s.gas[l];
    if (!hot[l] || !n) return n;
    const top = max(0, lg(s, SHARE) - lg(s, 65536 - SHARE) + lg(s, max(1, s.all - n)) - lg(s, n));
    return floor((n * two(s, (top >> 6) * hot[l] >> 6)) / 16384);
  });
  s.head = (s.head + 1) & (PAST - 1);
  for (let i = 1; i < ROOMS; i++) {
    const want = s.sum[i] ? floor((s.sum[i * 2] * 1048576) / s.sum[i]) - s.rest[i] : 0; // 2^20 to the whole way across
    s.go[i] += ((want - s.at[i]) * SPRING >> 10) - ((s.go[i] * DRAG) >> 10); // 2^26 to the whole way in a tick
    s.was[i] = s.at[i], s.at[i] += s.go[i] >> 6;
    s.past[i * PAST + s.head] = clip(((s.go[i] >> 10) * s.box[i * 4 + 2 + s.down[i]] - (s.go[i] >> 10) * s.box[i * 4 + s.down[i]]) >> 12, -32768, 32767); // how fast it goes, 64 to an LED in a second
  }
}
function build(s) {
  const [k1, k2, k3, k4] = s.k, give = 5000 + (((k2 >> 2) * 60000) >> 14), { box } = s; // 65536
  box[4] = 0, box[5] = 0, box[6] = W * 256, box[7] = H * 256;
  const lean = ((k3 >> 1) * (54000 - (k3 * 21232 >> 16))) >> 15, slow = two(s, -196608 + 32768 - 29491 + ((k4 * 75) >> 4)); // ticks an half LED, 256 to one
  for (let i = 1; i < ROOMS; i++) {
    const a = s.was[i] + (((s.at[i] - s.was[i]) * s.late) >> 4), p = clip(s.rest[i] + floor((a * give) / 65536), 0, 1048576), d = s.down[i], j = i * 4, u = i * 8;
    const lo = box[j + d], hi = box[j + 2 + d], m = lo + (((hi - lo) * (p >> 6)) >> 14);
    for (let n = 0; n < 4; n++) box[u + n] = box[u + 4 + n] = box[j + n];
    box[u + 2 + d] = m, box[u + 4 + d] = m;
    const t = (s.tilt[i] * (lean >> 2)) >> 14, ca = cosine(t), sa = sine(t), px = d ? (box[j] + box[j + 2]) >> 1 : m, py = d ? m : (box[j + 1] + box[j + 3]) >> 1;
    s.a[i] = d ? sa : ca, s.b[i] = d ? ca : -sa;
    const shut = 4096 - s.open[31 - clz32(i)];
    s.c[i] = -((s.a[i] * px + s.b[i] * py) >> 7) - floor(((shut * shut) >> 12) * lean * 24 / 64); // with the walls aslant a new one comes in from outside
    for (let n = 0, g = i * SPAN_D, o = i * PAST, loud = (give * LOUD) >> 16; n < SPAN_D; n++) { // what the wall has sent out, by how far off it is now
      const b = min((PAST - 2) * 256, ((n * slow) >> 7) + (16 - s.late) * 16), q = b >> 8, f = b & 255, x = s.past[o + ((s.head - q) & (PAST - 1))], y = s.past[o + ((s.head - q - 1) & (PAST - 1))];
      s.glow[g + n] = (((((x * 256 + (y - x) * f) >> 8) * s.fade[n]) >> 12) * loud) >> 16;
    }
  }
  const flame = new Int32Array(ROOMS), base = lg(s, max(1, s.all)) - 21 * 65536 - 131072 - 0;
  for (let j = 0; j < 8; j++) if (s.room[j] >= 0) flame[s.room[j]] += (s.heat[s.kind[j]][s.age[j]] * s.full[j]) >> 12;
  for (let l = 0; l < ROOMS; l++) {
    const j = (ROOMS + l) * 4, v = max(1024, ((box[j + 2] - box[j]) >> 2) * ((box[j + 3] - box[j + 1]) >> 2)); // 4096 to an LED
    s.tight[l] = (lg(s, max(1, s.gas[l])) - lg(s, max(1, s.all)) + 25 * 65536 - lg(s, v)) >> 8; // 256 to twice as close
    s.light[l] = REST + s.pale[l] + ((s.tight[l] * PRESS) >> 8) + ((min(4096, flame[l]) * ((FLAME[0] - ((give >> 2) * FLAME[1] >> 14))) >> 12));
  }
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
  if (s.k[0] !== s.seen) s.seen = s.k[0], share(s, s.seen);
  if (!s.on) { s.on = 1, build(s); for (let i = 0; i < 300; i++) { tick(s); if (i % 8 === 0) build(s); } }
  if (input && input.btnPressed && input.btnPressed[1]) ignite(s, 1, div(s.calm * 4096, 90)), s.calm = 0;
  for (s.late += t; s.late >= 16; s.late -= 16) tick(s);
  build(s);
}

export function draw(display, params) {
  const s = params.st, { a, b, c, row, glow, light, ink, open } = s;
  for (let y = 0; y < H; y++) {
    for (let i = 1; i < ROOMS; i++) row[i] = b[i] * (2 * y + 1) + c[i];
    for (let x = 0; x < W; x++) {
      let i = 1, v = 0, near = 16384, by = 0;
      for (let d = 0; d < DEEP; d++) {
        if (!open[d]) { i *= 2; continue; }
        const e = row[i] + a[i] * (2 * x + 1), g = glow[i * SPAN_D + (abs(e) >> 14)];
        if (!by && abs(e) < 16384) near = abs(e), by = i;
        i = e < 0 ? (v -= g, i * 2) : (v += g, i * 2 + 1);
      }
      let t = ink[clip((light[i - ROOMS] + v + 640) >> 1, 0, 1279)];
      if (by) { // the LED lies across a wall, so it takes some of the other side
        let j = 1, u = 0;
        for (let d = 0; d < DEEP; d++) {
          if (!open[d]) { j *= 2; continue; }
          const e = row[j] + a[j] * (2 * x + 1), g = glow[j * SPAN_D + (abs(e) >> 14)];
          j = (e < 0) !== (j === by) ? (u -= g, j * 2) : (u += g, j * 2 + 1);
        }
        const o = ink[clip((light[j - ROOMS] + u + 640) >> 1, 0, 1279)], f = (16384 - near) >> 7, m = (n) => ((t >>> n) & 255) + (((((o >>> n) & 255) - ((t >>> n) & 255)) * f) >> 8);
        t = m(16) * 65536 + m(8) * 256 + m(0);
      }
      display.setPixel(x, y, t >>> 16, (t >> 8) & 255, t & 255);
    }
  }
}
