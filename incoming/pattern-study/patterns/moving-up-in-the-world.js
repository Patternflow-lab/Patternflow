// ===== Patternflow pattern =====
// Title:   Moving Up in the World
// Family:  risingslab
// Idea:    A tall pile of fat coloured slabs. One in the middle is nudged, waits, and slides out, and those over it drop. The same slab comes back down on the very top, bigger, hanging well out over one side, and those under it hurry in beneath it one after another, all the way down. Every few slabs the top of the pile goes over the side and hurries back in from the other
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Jenga, where a block is drawn out of the middle and laid on the top, and the ceramic totems Ettore Sottsass piled up out of fat coloured rounds. Pattern round 740
// Round:   740
// ===============================
// @matrix 64x128
// @knobs Crooked=-1..1, Slabs=0..4, Waist=-1..1, Paint=0..1
// Buttons: K1 tap knocks the top few off, and they hurry back in from the other side
//
// Knob 1: how crooked the pile stands, from leaning right over to the left, through nearly straight, to a corkscrew
// Knob 2: how the slabs are cut, from a few fat blocks to a pile of thin wide boards
// Knob 3: the shape of the pile, from a steeple through one drawn in at the waist to a big slab on a thin leg
// Knob 4: the paint, new colours running down from the top: sky, yellow, pink, mint and violet behind it
//
// The slabs are drawn a slice of a column at a time, the top one first, and
// what a slab hides is never painted. The shadow on the wall is the outline of
// the pile itself, set over to the right and down.
//
// What the slabs do is a rule each keeps with its neighbours: fall until you lie
// on the one below, and lie as the one above you lies.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, TICK = 16667, SUB = 4, N = 32, TURN = 262144; // a tick is in microseconds, 60 a second; slices to an LED, slabs kept, and a full turn
const REST = 21 * 16, SHIFT = 9 * SUB, FALL = 15 * 16, CUTS = N + 4; // where the top of the pile is, 16ths of an LED, how far aside its shadow falls, slices, and how far down
const TINTS = 5, PAINT = [ // the ground, the ground in shade, then the top, the light side and the dark side of five slabs
  0x80d4ff, 0x2472bc, 0xfff090, 0xffd02c, 0xc07016, 0xffffff, 0xfff0e8, 0x98a4f0, 0xff9c88, 0xff5c4c, 0x9a1d40, 0x5868dc, 0x2838b0, 0x13165a, 0xffb8dc, 0xff80b8, 0xa33073,
  0xffcc3c, 0xcd8318, 0xffa0c8, 0xff5c9c, 0x9a1d63, 0xffffff, 0xfff0e0, 0xc890e8, 0x7098ff, 0x2c54f4, 0x162383, 0xff9068, 0xff4a2c, 0x901630, 0x8cf4d0, 0x2cc8a0, 0x0a636a,
  0xff94bc, 0xc34376, 0xff8470, 0xf03030, 0x800d36, 0xfffce8, 0xffecc0, 0xe48c68, 0xa070ff, 0x6c30e0, 0x30107a, 0xffc070, 0xff9020, 0xa63a13, 0x70ecdc, 0x18b8b0, 0x06566a,
  0x64e0b4, 0x18907c, 0xb080ff, 0x7838ec, 0x36137d, 0xfff48c, 0xffdc30, 0xc07a16, 0xffffff, 0xf8fff0, 0x74c0dc, 0xffa060, 0xff6c1c, 0x9d2610, 0xff90c8, 0xff3c90, 0x90105a,
  0x7850f4, 0x401b9e, 0xffb060, 0xff8020, 0xa6301a, 0xffa8d8, 0xff64ac, 0x9a206d, 0x90f0ff, 0x30c8f4, 0x10609a, 0xfff490, 0xffdc34, 0xc07316, 0xffffff, 0xfff0ec, 0xb888f0,
];
const PAUSE = [22, 34, 13, 26, 46, 13, 22, 30]; // how long after the nudge it is before a slab goes, ticks
const APART = 80 * 540; // how far one turn has to have gone before the next goes after it
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const newState = () => {
  const s = { acc: 0, first: 1, k: ints(4), want: ints(4), seed: 1, next: 0, serial: 0, tint: ints(N), ang: ints(N), spin: ints(N), aim: ints(N), off: ints(N), slip: ints(N), over: ints(N), up: ints(N), vel: ints(N), seen: ints(N), wave: ints(8).fill(160000), fly: ints(11), held: 0, late: 0, wait: 0, tapped: 0, calm: 0, luck: 3, from: 0, to: 0, age: 0, side: 0, sin: ints(1026), RB: ints(H), G: ints(H), cl: ints(CUTS), ch: ints(CUTS), cn: 0, past: Array.from({ length: SHIFT + 1 }, () => ints(CUTS * 2 + 1)), list: Array.from({ length: N + 1 }, () => ints(17)) };
  for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (327680 - v)); s.sin[i] = q, s.sin[i + 512] = -q; } // Bhaskara's sine, Q14, 1024 to a turn
  s.sin[1025] = s.sin[1];
  return s;
};
const roll = (s) => { let h = s.seed = (Math.imul(s.seed, 1664525) + 1013904223) | 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
const sine = (s, a) => { const i = (a >> 8) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 255)) >> 8); };
const thick = (s) => (s.k[1] < 512 ? 4352 - s.k[1] * 3 : 2816 - (((s.k[1] - 512) * 5) >> 1)); // of a slab, 256ths of an LED
function tintFor(s, a, b) { let t = roll(s) % TINTS; while (t === a || t === b) t = (t + 1) % TINTS; return t; }
const turned = (a, r) => { const p = a & 0xffff; return (p < 32768 ? 37000 : 13500) + (r >>> 9) % 15000 - p; }; // to another way to lie, never square to the eye
function pull(s) { // one from the middle is drawn out, and will come back down on the top
  const T = thick(s), r = roll(s), { tint, ang, up, fly: f } = s, lo = clip(div(24 * 256, T), 1, N - 4), many = Math.max(1, div(66 * 256, T));
  let m = lo + (r & 255) % many;
  for (let i = 0; i < many; i++) { const j = lo + ((r & 255) + i) % many; if (tint[j - 1] !== tint[j + 1] && tint[j] !== tint[0]) { m = j; break; } } // two of a colour never end up touching
  const a = ang[m]; let best = 0, most = -1e9;
  for (let q = 0; q < 4; q++) { const g = a + 32768 + q * 65536, v = Math.abs(sine(s, g + TURN / 4)) + (sine(s, g) >> 1); if (v > most) most = v, best = g; } // the side it goes out by, across and toward the eye
  f[0] = 1, f[1] = m, f[2] = 0, f[3] = 0, f[5] = 0, f[6] = a, f[7] = tint[m], f[8] = best, f[9] = s.off[m], f[10] = PAUSE[(r >>> 5) & 7];
  for (const v of [tint, ang, s.spin, s.aim, s.off, s.slip, s.over, up, s.vel, s.seen]) v.copyWithin(1, 0, m);
  for (let i = 1; i <= m; i++) up[i] += T;
  for (let i = 1; i < N; i++) { const w = s.aim[i] & -TURN; s.aim[i] -= w, ang[i] -= w; } // whole turns are let go of
  const by = turned(s.aim[1], r) - (r & 0x10000000 ? 65536 : 0);
  tint[0] = f[7], s.aim[0] = s.aim[1] + by, ang[0] = s.aim[0] + (by > 0 ? 9000 : -9000), s.spin[0] = 0, up[0] = 44 * 256, s.vel[0] = 0;
  s.over[0] = s.off[0] = (s.over[1] > 0 ? -1 : 1) * (320 + ((r >>> 14) & 255)), s.slip[0] = 0; // it comes down well over to one side
  s.held = m, s.late = s.wait = 1;
}
const passOn = (s, i) => { s.wave[++s.serial & 7] = 0; for (; i >= 0; i--) s.seen[i] = s.serial; }; // from slab i down, one after another
function topple(s) { // the top few go over the side they hang out on
  const n = clip(div(34 * 256, thick(s)), 2, 4);
  s.from = s.wait, s.to = s.from + n - 1, s.age = 1, s.side = s.over[s.from] > 0 ? 1 : -1, s.next = Math.max(s.next, 100), s.calm = 135, s.luck = 3 + (roll(s) & 1);
}
function tumble(s) { // and hurry back in from the other side, the lowest first
  const { from, to, side } = s;
  if (++s.age === 36) {
    const r = roll(s), by = turned(s.aim[to + 1], r);
    for (let i = from; i <= to; i++) s.aim[i] = s.aim[to + 1] + by, s.ang[i] = s.aim[i] - side * 30000, s.over[i] = -side * (320 + ((r >>> 14) & 255)), s.off[i] = -side * 6400, s.vel[i] = s.spin[i] = s.slip[i] = 0;
  } else if (s.age < 36) for (let i = from; i <= to; i++) s.off[i] += side * s.age * (10 + (to - i) * 5), s.up[i] -= Math.max(0, s.age - 10) * 22, s.ang[i] += side * (1200 + (to - i) * 500);
  if (s.age === 50) passOn(s, to);
  for (let i = from; i <= to; i++) if (s.age === 36 + (to - i) * 9) s.up[i] = s.up[i + 1];
  if (s.age > 50 && s.age >= 36 + (to - from) * 9) s.age = 0;
}
const away = (s, i) => s.age && i >= s.from && i <= s.to && s.age < 36 + (s.to - i) * 9;
function step(s) {
  const { k, up, vel, ang, spin, aim, seen, wave, fly: f } = s, T = thick(s);
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (f[0]) { // a nudge, a wait, and out
    f[5]++;
    if (f[5] < 14) f[2] += (14 - f[5]) * 20; else if (f[5] > f[10]) f[3] += 34, f[2] += f[3];
    if (f[2] > 48 * 256) s.held = 0;
    if (f[2] > 64 * 256 && wave[s.serial & 7] > APART) s.late = 0;
    if (f[2] > 130 * 256 && !s.late) f[0] = 0;
    f[2] = Math.min(f[2], 131 * 256);
  }
  if (s.age) tumble(s);
  if (--s.calm <= 0 && !s.age && (!s.wait || s.late) && (s.tapped || (s.luck <= 0 && s.next < 40))) s.tapped = 0, topple(s);
  if (--s.next <= 0 && !s.wait && !s.age) pull(s), s.luck--, s.next = 104 + (roll(s) & 47);
  for (let i = N - 2; i >= 0; i--) { // every slab falls until it lies on the one under it
    if (!i && s.late) break;
    if (away(s, i)) continue;
    const rest = up[i + 1] + (i && i === s.held ? T : 0);
    vel[i] -= 42, up[i] += vel[i];
    if (up[i] < rest) {
      if (!i && s.wait) s.wait = 0, passOn(s, 0); // it is down, and the rest turn to lie as it does
      up[i] = rest, vel[i] = vel[i] < -200 ? -vel[i] >> 2 : Math.max(0, vel[i + 1]);
    }
  }
  for (let j = 7; j >= 0; j--) { // oldest first
    const q = s.serial - j, w = q & 7;
    if (q < 1) continue;
    wave[w] = Math.min(wave[w] + 540, 160000);
    for (let i = 1; i < N; i++) if (seen[i] < q && i * T - up[i] < wave[w]) seen[i] = q, aim[i] += ((aim[i - 1] - aim[i] + TURN / 4) & (TURN / 2 - 1)) - TURN / 4, s.over[i] = s.over[i - 1];
  }
  for (let i = 0; i < N; i++) if (!away(s, i)) spin[i] += ((aim[i] - ang[i]) * 9 - spin[i] * 46) >> 8, ang[i] += spin[i], s.slip[i] += ((s.over[i] - s.off[i]) * 9 - s.slip[i] * 52) >> 8, s.off[i] += s.slip[i];
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = N - 1; i >= 0; i--) s.tint[i] = tintFor(s, i < N - 1 ? s.tint[i + 1] : 9, i < N - 2 ? s.tint[i + 2] : 9), s.ang[i] = s.aim[i] = 18000;
    s.next = 4;
    for (let i = 0; i < 64; i++) step(s); // it opens with a slab on its way down
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, cl, ch, RB, G, past, list } = s, T = thick(s), high = T >> 4, wide = k[1] < 512 ? 190 + ((k[1] * 33) >> 8) : 256 + (((k[1] - 512) * 15) >> 8); // a fat one is narrower
  const coil = ((k[0] + 256) * (k[0] + 768)) >> 9; // how far each is from the middle, 64ths of an LED
  const t4 = k[3] * 4, set = Math.min(3, t4 >> 8), wet = clip((((t4 - set * 256 - 72) * H) / 112) | 0, 0, H); // the new paint has run down this far
  let count = 0;
  const put = (h, x, z, ang, tint, gap) => { // a slab h under the top of the pile, 256ths of an LED
    if (h > 34000) return;
    const b = list[count], t = clip(h >> 4, 0, 1792), turn = t * 150 + TURN / 2, a = ang + ((t * Math.max(0, k[0])) >> 8) * 60;
    const e = ((t - 920) * 256 / 920) | 0, waist = 1080 + ((e * e * 620) >> 16), tilt = k[2] < 0 ? 520 + ((t * 1200) >> 10) : Math.max(460, 1800 - ((t * 2500) >> 10)); // from the middle to a corner, 64ths of an LED
    const R = ((waist + (((Math.min(tilt, 1800) - waist) * Math.abs(k[2])) >> 8)) * wide) >> 8;
    const c = (R * sine(s, a + TURN / 4)) >> 14, d = (R * sine(s, a)) >> 14, X = [c, -d, -c, d], Z = [d, c, -d, -c], mid = 2048 + x + (((940 - t) * Math.min(0, k[0]) * 5) >> 10) + ((coil * sine(s, turn)) >> 14), near = z + ((coil * sine(s, turn + TURN / 4)) >> 14);
    let l = 0, r = 0; for (let i = 1; i < 4; i++) { if (X[i] < X[l]) l = i; if (X[i] > X[r]) r = i; }
    let n = (l + 1) & 3, f = (l + 3) & 3; if (n === r) n = (l + 2) & 3; if (f === r) f = (l + 2) & 3;
    if (n === f) n = (l + 1) & 3, f = (l + 3) & 3;
    if (Z[n] < Z[f]) { const o = n; n = f, f = o; } // z grows toward the eye
    const slope = (p, q) => div((Z[q] - Z[p]) * 1024, Math.max(8, X[q] - X[p]));
    b[0] = X[l] + mid, b[1] = X[r] + mid, b[2] = X[n] + mid, b[3] = X[f] + mid, b[4] = Z[l] + near, b[5] = Z[n] + near, b[6] = Z[f] + near, b[7] = slope(l, n), b[8] = slope(n, r), b[9] = slope(l, f), b[10] = slope(f, r);
    b[11] = REST + (h >> 4), b[12] = gap >> 4;
    const at = ((t >> 4) + 21 < wet ? set + 1 : set) * 17 + 2 + tint * 3;
    b[13] = PAINT[at];
    const shade = (m) => { const e = clip(((m * 160) >> 10) + 128, 0, 256), o = PAINT[at + 1], u = PAINT[at + 2]; let v = 0; for (let q = 16; q >= 0; q -= 8) { const g = (u >> q) & 255; v = (v << 8) | (g + ((((o >> q) & 255) - g) * e >> 8)); } return v; };
    b[14] = shade(-b[7]), b[15] = shade(-b[8]), b[16] = PAINT[at + 2], count++;
  };
  const f = s.fly, flown = (m) => { if (f[0] && f[1] === m) put(m * T, f[9] + ((f[2] * sine(s, f[8] + TURN / 4)) >> 16), (f[2] * sine(s, f[8])) >> 16, f[6], f[7], 60); };
  for (let i = s.late; i < N; i++) put(i * T - s.up[i], s.off[i], 0, s.ang[i], s.tint[i], i ? s.up[i - 1] - s.up[i] : 0), flown(i);
  const span = (a, b, rgb) => { // one slice of a column from a down to b
    if (a < 0) a = 0; if (b > H * 16) b = H * 16;
    if (b <= a) return;
    const rb = rgb & 0xff00ff, g = (rgb >> 8) & 255, last = (b - 1) >> 4;
    let v = a >> 4;
    if (v === last) { RB[v] += rb * (b - a), G[v] += g * (b - a); return; }
    const head = v * 16 + 16 - a, tail = b - last * 16;
    RB[v] += rb * head, G[v] += g * head;
    while (++v < last) RB[v] += rb * 16, G[v] += g * 16;
    RB[v] += rb * tail, G[v] += g * tail;
  };
  const paint = (a, b, rgb) => { // as much of it as nothing nearer hides
    for (let j = 0; j < s.cn && a < b; j++) { if (ch[j] <= a) continue; if (cl[j] >= b) break; if (cl[j] > a) span(a, cl[j], rgb); a = ch[j]; }
    if (a < b) span(a, b, rgb);
  };
  const cover = (a, b) => {
    let i = 0, n = s.cn;
    while (i < n && ch[i] < a) i++;
    let j = i;
    while (j < n && cl[j] <= b) a = Math.min(a, cl[j]), b = Math.max(b, ch[j]), j++;
    if (j === i) { for (let q = n; q > i; q--) cl[q] = cl[q - 1], ch[q] = ch[q - 1]; s.cn++; } else if (j > i + 1) { for (let q = j; q < n; q++) cl[q - (j - i - 1)] = cl[q], ch[q - (j - i - 1)] = ch[q]; s.cn -= j - i - 1; }
    cl[i] = a, ch[i] = b;
  };
  const ground = (a, b, dark) => { const m = wet * 16; paint(a, Math.min(b, m), PAINT[set * 17 + 17 + dark]), paint(Math.max(a, m), b, PAINT[set * 17 + dark]); };
  for (const p of past) p[0] = 0;
  for (let i = 0; i < W * SUB; i++) {
    if (!(i & (SUB - 1))) RB.fill(0), G.fill(0);
    const x = i * 16 + 8;
    let over = 0;
    s.cn = 0;
    for (let j = 0; j < count; j++) {
      const b = list[j];
      if (x < b[0] || x >= b[1]) continue;
      const zn = x < b[2] ? b[4] + ((b[7] * (x - b[0])) >> 10) : b[5] + ((b[8] * (x - b[2])) >> 10), zf = x < b[3] ? b[4] + ((b[9] * (x - b[0])) >> 10) : b[6] + ((b[10] * (x - b[3])) >> 10);
      const top = b[11] + ((zf * 108) >> 10), near = b[11] + ((zn * 108) >> 10), bot = near + high + 1;
      if (over && b[12] < 200) { const p = clip(over, top, near), q = clip(over + b[12] + 34, top, near); paint(top, p, b[13]), paint(p, q, b[16]), paint(q, near, b[13]); } else paint(top, near, b[13]);
      paint(near, bot, x < b[2] ? b[14] : b[15]), cover(top, bot), over = bot - 1;
      if (s.cn === 1 && cl[0] <= 0 && ch[0] >= H * 16) break;
    }
    const now = past[i % (SHIFT + 1)], then = past[(i + 1) % (SHIFT + 1)];
    now[0] = s.cn;
    for (let j = 0; j < s.cn; j++) now[j * 2 + 1] = cl[j], now[j * 2 + 2] = ch[j];
    for (let j = 0; j < then[0]; j++) ground(then[j * 2 + 1] + FALL, then[j * 2 + 2] + FALL, 1), cover(then[j * 2 + 1] + FALL, then[j * 2 + 2] + FALL); // what stood there throws its shape here
    ground(0, H * 16, 0);
    if ((i & (SUB - 1)) === SUB - 1) for (let v = 0, c = i >> 2; v < H; v++) display.setPixel(c, v, (RB[v] >>> 22) & 255, (G[v] >> 6) & 255, (RB[v] >> 6) & 255);
  }
}
