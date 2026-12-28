// ===== Patternflow pattern =====
// Title:   Intermittency
// Family:  intermittency
// Idea:    One wide sheet of light comes in at the top corner and is cleft in two, and each part is cleft again, all the way down to a splinter one LED wide. Nothing is lost on the way, but no cut is ever fair, so the light crowds into fewer and fewer splinters until they burn, and the ones left out go dark. The whole of it keeps opening from the middle, so every splinter grows into a sheet
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 750, sheet 752; the uneven cascade that hands the energy of a turbulent flow down from large eddies to small (L. F. Richardson, 1922; C. Meneveau and K. R. Sreenivasan's two unequal shares, 1987, both from memory)
// Round:   752
// ===============================
// @matrix 64x128
// @knobs Spread=-1..1, Cuts=0..4, Lean=-1..1, Light=0..1
// Buttons: K1 tap turns every cut over. What went to one side goes to the other, from the widest sheet down to the splinters
//
// Knob 1: how the parts lie to each other. All the way down they draw in towards a point, in the middle they run side by side, and all the way up they open like a fan
// Knob 2: how many times the light is cut on its way across the panel. All the way down it is three, and all the way up it is seven and the panel starts further in
// Knob 3: which way it leans, from far over to the left through a slant to far over to the right
// Knob 4: the light. Raspberry and ice, plum and sea glass, indigo and peach, plum and ember, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128;
const LIGHT = [ // from the least light to the most
  0, 0, 0, 26, 0, 64, 156, 0, 92, 70, 90, 230, 130, 218, 250, 214, 252, 196,
  0, 0, 0, 30, 0, 50, 116, 0, 96, 0, 140, 170, 140, 232, 190, 255, 250, 214,
  0, 0, 0, 6, 6, 60, 40, 20, 190, 150, 70, 240, 255, 160, 170, 255, 250, 226,
  0, 0, 0, 34, 0, 56, 130, 0, 90, 244, 70, 30, 255, 196, 80, 255, 250, 215,
  0, 0, 0, 14, 14, 20, 52, 52, 62, 112, 112, 124, 196, 196, 200, 255, 255, 250,
];
const N = 576, HALF = 4608, ROWS = 10, MOST = 360, ABOVE = 3; // samples across, four to an LED. Half of that in 64ths of an LED. How many levels are kept, how many pieces there may be, and how many cuts were made before the panel begins
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const mix = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 4660, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
const sine = (s, a) => { const i = (a >>> 23) & 511, v = s.sin[i]; return v + (((s.sin[(i + 1) & 511] - v) * ((a >>> 7) & 65535)) >> 16); }; // 2^32 is a turn, 16384 is one
const side = (level) => (mix(level >> 1, 77) ^ level) & 1; // the part the panel is opening into
const lg = (s, v) => { const z = 31 - Math.clz32(v); return (z << 8) + s.log[(z > 8 ? v >> (z - 8) : v << (8 - z)) & 255]; }; // 256 to a doubling
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, deep: 0, part: 0, stop: -75200, mean: 0, over: 0, hush: 9999, lit: -1, n: 0, sin: ints(512), log: ints(256), tint: ints(1024), at: ints(MOST + 1), id: ints(MOST), has: ints(MOST), lean: ints(MOST), mid: ints(MOST), sum: ints(N), glow: ints(N), open: ints(442), row: new Uint16Array(ROWS * N) };
  for (let i = 0; i <= 128; i++) { const x = i << 7, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[256 - i] = v, s.sin[256 + i] = s.sin[(512 - i) & 511] = -v; }
  for (let i = 0; i < 256; i++) { let v = (256 + i) << 7, b = 0; for (let j = 0; j < 9; j++) { v = (v * v) >>> 15, b <<= 1; if (v > 65535) v >>>= 1, b |= 1; } s.log[i] = Math.min(255, (b + 1) >> 1); }
  s.deep = (Math.floor(Math.random() * 4294967296) >>> 12) + 16;
}
const under = (s, level) => (level - s.deep) * 256 - (s.part >> 8); // how far down a cut is, 256 to a level. The panel begins at 768
const swing = (s, level, id) => { // how unfair one cut is just now, out of 4096, and which part gains by it
  const h = mix(level * 31 + 5, id), u = clip((sine(s, (Math.imul(s.ms, 205000 + (h >>> 20) * 50) + h) >>> 0) * 29) >> 6, -4096, 4096);
  let b = ((s.over ? -u : u) * 3480) >> 12;
  if (s.hush < 1600) b = (b * (256 - 2 * ease(clip(div((s.hush - (Math.max(0, under(s, level) - 512) >> 3)) * 256, 600), 0, 256)))) >> 8; // a tap turns it over, the widest first
  return id === 1 && b > 0 !== (side(level) === 1) ? (b * clip((under(s, level) - 768) >> 1, 0, 256)) >> 8 : b; // the part that is opened into may not be left in the dark
};
const gain = (b, c, second) => { const a = Math.abs(b); return 4096 - a + (b > 0 === second && a ? div(a * 4096, second ? 4096 - c : c) : 0); }; // how much brighter or darker a part is than the whole was, 4096 to one
const aim = (s) => 392 + ((Math.max(0, 512 - s.k[1]) * 100) >> 8); // how light the panel is kept, and a little lighter when the sheets are wide
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000), was = s.hush;
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  if (!s.first) s.stop += div((aim(s) - s.mean) * d, 20); // an eye getting used to it, in about a second
  s.hush = Math.min(9999, s.hush + d);
  if (was < 1600 && s.hush >= 1600) s.over ^= 1;
  if (input && input.btnPressed && input.btnPressed[0] && s.hush >= 1600) s.hush = 0;
  s.part += d * 20;
  if (s.part > 65535) { // the widest sheet is long out of sight, and one part of it takes its place
    s.stop += (lg(s, gain(swing(s, s.deep, 1), 2048, side(s.deep) === 1)) - 3072) * 16;
    s.part -= 65536, s.deep++;
  }
}
const times = (g, by) => Math.min(4194304, (((g >> 8) * by) >> 4) + (((g & 255) * by) >> 12));
function weigh(s, level) { // drop what is off the panel, and see how each piece is about to be cut
  const { at, id, has, lean, mid } = s;
  let n = 0;
  for (let i = 0; i < s.n; i++) if (at[i + 1] > -HALF && at[i] < HALF) at[n] = at[i], id[n] = id[i], has[n] = has[i], at[++n] = at[i + 1];
  s.n = n;
  for (let i = 0; i < n; i++) {
    if (at[i + 1] - at[i] <= 96) { lean[i] = mid[i] = 0; continue; } // a piece no wider than an LED and a half stays whole
    const h = mix(level * 7 + 3, id[i]);
    lean[i] = (swing(s, level, id[i]) * Math.min(512, at[i + 1] - at[i] - 96)) >> 9; // the finest cuts are the fairest
    mid[i] = id[i] === 1 ? 2048 : 1229 + (((h & 1023) * 1638) >> 10) + ((sine(s, (Math.imul(s.ms, 273000) + h) >>> 0) * 245) >> 14);
  }
}
function cut(s, level) {
  const { at, id, has, lean, mid } = s, n = s.n;
  let more = 0;
  for (let i = 0; i < n; i++) if (mid[i]) more++;
  more = Math.min(more, MOST - n), s.n = n + more, at[n + more] = at[n];
  for (let i = n - 1, j = s.n - 1; j > i; i--, j--) { // from the far end, so they can stay where they are
    const a = at[i], w = at[j + 1] - a, me = id[i], g = has[i], b = lean[i], c = mid[i];
    if (!c) { at[j] = a, id[j] = me, has[j] = g; continue; }
    const p = me === 1 ? side(level) : 2;
    at[j] = a + ((w * c) >> 12), id[j] = p === 1 ? 1 : mix(me, level * 2 + 1) | 2, has[j] = times(g, gain(b, c, true)), j--;
    at[j] = a, id[j] = p === 0 ? 1 : mix(me, level * 2) | 2, has[j] = times(g, gain(b, c, false));
  }
}
function keep(s, l) { // one level along the cut. In each sample the light as doublings, and under it when the cut gets there, out of 32
  const { at, has, lean, mid, sum, glow, row } = s, to = l * N;
  sum.fill(0), row.fill(0, to, to + N);
  for (let i = 0; i < s.n; i++) {
    const a = clip(at[i] + HALF, 0, N * 16), b = clip(at[i + 1] + HALF, 0, N * 16), g = has[i], j = a >> 4, e = b >> 4;
    if (a >= b) continue;
    if (mid[i]) { // it opens from its own line and reaches the sides last
      const w = at[i + 1] - at[i], l1 = (w * mid[i]) >> 12, far = Math.min(512, w) * 3968, k1 = div(-far, l1), k2 = div(far, w - l1), last = Math.min(N - 1, e);
      for (let q = j, d = j * 16 + 8 - HALF - at[i] - l1; q <= last; q++, d += 16) row[to + q] = Math.min(31, (d * (d < 0 ? k1 : k2)) >> 16);
    }
    if (j === e) { sum[j] += g * (b - a); continue; }
    const w = (at[i + 1] - at[i]) >> 4, much = ((g >> 4) * ((lean[i] * 5) >> 3)) >> 3, up = div(much - (much >> 3), w); // it crowds to the side it will go to before it is cut
    let v = g * 16 + up * (j - ((at[i] + HALF) >> 4) - (w >> 1));
    sum[j] += (Math.max(0, v) >> 4) * (16 - (a & 15));
    for (let q = j + 1; q < e; q++) v += up, sum[q] = Math.max(0, v);
    if (b & 15) sum[e] += (Math.max(0, v) >> 4) * (b & 15);
  }
  let r = sum[0];
  for (let i = 0; i < N; i++) r += (sum[i] - r) >> 5, glow[i] = r;
  r = sum[N - 1];
  for (let i = N - 1; i >= 0; i--) r += (sum[i] - r) >> 5, glow[i] = (glow[i] + r) >> 1; // a little of it spills over
  let t = sum[0] * 10 + sum[1] * 3 + sum[2] * 2 + sum[3], ahead = sum[1] + sum[2] + sum[3] + sum[4], back = sum[0] * 4; // seven samples, the middle one the most
  for (let i = 0; i < N; i++) {
    row[to + i] |= (lg(s, (t >> 2) + (((glow[i] >> 3) * 13) >> 2) | 1) >> 2) << 5;
    const next = sum[Math.min(N - 1, i + 1)];
    t += ahead - back, ahead += sum[Math.min(N - 1, i + 5)] - next, back += next - sum[Math.max(0, i - 3)];
  }
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 18 + i] * (256 - f) + LIGHT[l * 18 + 18 + i] * f) >> 8;
  for (let i = 0; i < 1024; i++) {
    const v = i * 2, q = (v < 640 ? v : Math.min(1023, 640 + div((v - 640) * 580, v - 160))) * 5, j = (q >> 10) * 3, g = q & 1023; // the brightest never quite burn out
    let c = 0;
    for (let z = 2; z >= 0; z--) c = (c << 8) | ((one(j + z) * (1024 - g) + one(j + 3 + z) * g) >> 10);
    s.tint[i] = c;
  }
}
export function draw(display, params) {
  const s = params.st, { row, tint, open } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const x = s.part >> 2, whole = ((65536 + ((x * (45613 + ((x * (14745 + ((x * 5178) >> 14))) >> 14))) >> 14)) * 5) >> 2; // it doubles while one level goes by
  let off = 0;
  for (let j = 0; j < 16; j++) off = off * 2 + side(s.deep + j);
  const k2 = s.k[2], turn = 5215 + ((k2 * (k2 < 0 ? 24420 + k2 * 31 : 6072)) >> 8) + ((sine(s, Math.imul(s.ms, 116000) >>> 0) * 1043) >> 14), sn = sine(s, (turn << 16) >>> 0), cs = sine(s, ((turn + 16384) << 16) >>> 0);
  const f = Math.abs(s.k[0]), more = Math.max(0, s.k[1] - 512), span = 768 + ((Math.min(512, s.k[1]) * 410) >> 8) + (more >> 1), by = div(span * 65536, (32 * Math.abs(sn) + 64 * Math.abs(cs)) >> 6);
  const quick = div(65536, span >> 5); // how sharp the opening edge is
  for (let i = 0; i < 442; i++) s.open[i] = ease(clip(((i - 186) * quick) >> 8, 0, 256));
  const ux = cs * 4, uy = -sn * 4, vx = (sn * by) >> 15, vy = (cs * by) >> 15, top = s.part + 32768 + Math.max(more * 192, f * 288), skip = top >> 16, v0 = top - skip * 65536 + span * 128 - ((63 * vx + 127 * vy) >> 1);
  const wide = 1030, near = div(1054720, 1024 - ((f * (1382 - ((f * 582) >> 8))) >> 8)), d0 = s.k[0] < 0 ? near : wide, d1 = s.k[0] > 0 ? near : wide; // how large it is drawn at the start and at the end, 1024 to one
  const dx = div(vx * (d1 - d0), span), dy = div(vy * (d1 - d0), span), o0 = (d0 + d1) * 128 - ((63 * dx + 127 * dy) >> 1), u0 = -((63 * ux + 127 * uy) >> 1);
  const across = (x, y) => { const o = (o0 + x * dx + y * dy) >> 8; return div((u0 + x * ux + y * uy + o * 4608) * 16, o); }; // where in a row an LED looks, in 256ths of a sample
  s.n = 1, s.at[0] = -Math.floor((whole * off) / 65536), s.at[1] = s.at[0] + whole, s.id[0] = 1, s.has[0] = 16384;
  const above = ABOVE + skip, deepest = above + Math.min(ROWS, ((v0 + Math.max(0, 63 * vx) + Math.max(0, 127 * vy)) >> 16) + 2); // no further down than the panel shows
  for (let l = 0; l < deepest; l++) { weigh(s, s.deep + l); if (l >= above) keep(s, l - above); cut(s, s.deep + l); }
  for (let go = s.first ? 7 : 1; go > 0; go--) {
    const stop = s.stop >> 4;
    let all = 0, from = 0, step = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!(x & 7)) from = across(x, y), step = (across(x + 8, y) - from) >> 3; // straight on for eight LEDs is near enough
      const v = Math.max(0, v0 + x * vx + y * vy), i = (v >> 16) * N + ((from + (x & 7) * step) >> 8), r = row[i], a = (r >> 5) << 2, e = open[((v >> 8) & 255) + 186 - (r & 31) * 6], t = clip(((a + (((((row[i + N] >> 5) << 2) - a) * e) >> 8) + stop) * 190) >> 8, 0, 2047);
      all += t;
      if (go === 1) { const c = tint[t >> 1]; display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16); }
    }
    s.mean = all >> 13;
    if (go > 1) s.stop += (aim(s) - s.mean) * 22; // the first look is already used to it
  }
  s.first = 0;
}
