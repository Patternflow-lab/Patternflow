// ===== Patternflow pattern =====
// Title:   Hanging by a Thread
// Family:  bythread
// Idea:    A heavy glass ball lands on a stack of stretched rubber bands, and all of it stands upside down in the glass. The bands snap one at a time. Each lashes up over the ball, its colour floods the panel from where it broke, and the ball drops a little lower. The last one is drawn out thin and white before it goes. Then the ball falls out of the panel and comes in again at the top, onto new ones
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 749; a glass ball on stretched rubber bands, and the picture upside down inside it
// Round:   749
// ===============================
// @matrix 64x128
// @knobs Weight=-1..1, Bands=0..4, Lean=-1..1, Paint=0..1
// Buttons: K1 tap snaps a band now
//
// Knob 1: how heavy the ball is. A light one hardly dents the bands, and a heavy one pulls them down to the foot of the panel and stretches them thin
// Knob 2: how many bands are strung, two to seven. Fewer of them are fatter, and turned on the way they shoot in or snap
// Knob 3: which way the bands slope and the ball lies, from the left edge to the right
// Knob 4: the paints, five sets of eight
//
// A band is straight from where it is tied to where it meets the ball, and round the ball
// after that. Each pushes back by how far it is pushed down, and by more the further it is.
// It gets thinner as it stretches, so when one goes the others have it to carry and show it.
//
// The glass is not traced. An LED in it shows what is on the other side of the middle, two
// to four times as far out, and that is the whole lens. What is there is asked of the same
// bands and the same sky as the rest of the panel.
//
// Overhead a colour turns to another, yellow to crimson and blue to navy, so the ground is
// a sky with an evening in it and not a flat sheet.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, MID = 2016;
const MOST = 7, MANY = [2, 3, 5, 6, 7], SIZE = 25 * 64, OUT = 11 * 64, TOP = 40 * 64, END = 122 * 64; // bands, how many at each stop of the second knob, half the ball, how far outside the panel they are tied, how high the first is and how low the ball may pull one
const LOOKS = 5, TONES = 8, PAINT = [ // eight a look: one is the ground, the others are bands
  0xff5fa8, 0xffd01c, 0x12b8a6, 0xffaa30, 0x3a7dff, 0x45d0ff, 0x9ade38, 0x8a4dff,
  0x2f6bff, 0x40c8ff, 0x18c8b0, 0x78f0b0, 0x5a50f0, 0x18a0c8, 0xffe03a, 0xff6cb0,
  0xffaa30, 0xffd42c, 0xff6cb0, 0xd858e8, 0x8a48f0, 0xffc070, 0xff8cc0, 0x5a48e8,
  0x30c070, 0xffe03a, 0x9ade38, 0xffaa30, 0x18b0a8, 0xff74a8, 0xd0f040, 0x3a9cff,
  0x7a4dff, 0xc864ff, 0x4a60ff, 0xff5fa8, 0x30c0ff, 0xff90d0, 0x40e0d0, 0xffb83a,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const random = () => Math.floor(Math.random() * 4294967296);
const round = (half, tip) => (tip < half * 2 ? root(half * half - div((half * 2 - tip) * (half * 2 - tip), 4)) : half); // how thick a band is so near its end
const NONE = 30000, PULL = 2800, KICK = 5000, PEAK = 8 * 64, LOOK = 42 * 64; // no band in this column, how hard the ball is pulled down, how hard it drops when one snaps, how high that one lashes, and how far below its middle the ball looks
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), sin: ints(1026), wait: 0, n: 0, t: 0, x: MID * 16, vx: 0, y: 0, vy: 0, new: 0, old: 0, open: 99, ox: 0, oy: 0, shake: 0, haste: 0, free: 0, band: [], high: [], thin: [], fat: [] };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i < MOST; i++) s.band.push({ on: 0, t: 0, tone: 0, off: 0, amp: 0, va: 0, deep: 0, half: 0, end: 0, cut: 0, pale: 0, from: ints(W) }), s.high.push(ints(W)), s.thin.push(ints(W)), s.fat.push(ints(W));
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const many = (k) => { const a = Math.min(3, k >> 8); return MANY[a] * 256 + (MANY[a + 1] - MANY[a]) * (k - (a << 8)); }; // 256ths of a band
const wide = (s) => clip(div(62 * 64 * 256, many(s.k[1])), 300, 900); // how wide a slack one is, 64ths of an LED
const tied = (s, i) => TOP + i * (wide(s) + 34);
const slant = (s, x) => (s.k[2] * 10 * (x - MID)) >> 13;
function string(s, i) { // band i shoots in, in a colour nothing else on the panel has
  const b = s.band[i]; let tone = random() >>> 29;
  for (let again = 1; again;) { again = tone === s.new; for (const o of s.band) if (o.on === 1 && o.tone === tone) again = 1; if (again) tone = (tone + 1) & 7; }
  b.on = 1, b.t = 0, b.tone = tone, b.amp = b.va = b.deep = b.pale = 0, b.half = wide(s) >> 1, b.off = SIZE + i * (wide(s) + 6) + b.half;
}
function snap(s, i) { // and the ground behind it opens in its colour, from where it broke
  const b = s.band[i], r = random();
  hang(s, i), b.from.set(s.high[i]), b.on = 2, b.t = 0, b.cut = 20 + ((r & 255) * 24 >> 8);
  s.old = s.new, s.new = b.tone, s.open = 0, s.ox = b.cut * 64, s.oy = b.from[b.cut] === NONE ? tied(s, i) : b.from[b.cut];
  s.vx += (s.ox - MID) * -5, s.vy += KICK, s.shake = 240;
}
function pop(s) { // one of those that are left
  let left = 0; for (const b of s.band) left += b.on === 1;
  if (!left) return;
  let pick = ((random() >>> 24) * left) >> 8;
  for (let i = 0; i < MOST; i++) if (s.band[i].on === 1 && !pick--) { snap(s, i); break; }
  s.wait = left === 2 ? 30 : Math.max(1, div(200, Math.max(1, s.n - 1)) - 54) + (random() >>> 28); // few of them hold on longer
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const n = (many(s.want[1]) + 128) >> 8, w = wide(s);
  s.t++, s.open++, s.shake -= (s.shake + 15) >> 4;
  for (const b of s.band) if (b.on && ++b.t > 44 && b.on === 2) b.on = 0;
  if (n > s.n && s.t > 40) for (let i = s.n; i < n; i++) if (s.band[i].on !== 1) string(s, i); // the second knob strings more of them, or takes them off
  if (n < s.n && s.open >= 24) for (let i = n; i < s.n; i++) if (s.band[i].on === 1) { snap(s, i); break; }
  if (n > s.n || !s.band.some((b, i) => i >= n && b.on === 1)) s.n = n;
  if (s.t <= 40) for (let i = 0; i < n; i++) if (s.t === i * 3 - 9 && s.band[i].on !== 1) string(s, i);
  // every band the ball pushes down pushes back, the more the further
  const heavy = s.k[0] < 0 ? 256 + ((s.k[0] * 166) >> 8) : 256 + ((s.k[0] * 220) >> 8), lean = s.k[2] * 10;
  let sum = 0, off = SIZE, bound = 0, left = 0; for (const b of s.band) left += b.on === 1;
  s.band.forEach((b, i) => {
    if (b.on !== 1) return;
    const thin = 256 - clip(div((b.deep - 512) * 200, 4400), 0, 204), half = left === 1 && b.deep ? 56 : Math.max(56, (w * thin) >> 9), to = off + half;
    b.half += (half - b.half) >> (left === 1 ? 4 : 2), b.off += (to - b.off) >> 2, off += half * 2 + 6;
    const deep = (s.y >> 4) + ((b.off * (256 + ((lean * lean) >> 19))) >> 8) - tied(s, i) - slant(s, s.x >> 4);
    if (b.t === 9) b.va = i & 1 ? 90 : -90;
    if (deep > 0 && b.t > 8) b.amp = deep, b.va = s.vy >> 4, bound++, sum += deep + div(deep * (deep >> 3), 240);
    else { b.va -= (b.amp * 5) >> 6, b.va -= b.va >> 3 || (b.va > 0 ? 1 : 0), b.amp = clip(b.amp + b.va, -400, 400); if (b.amp * b.amp + b.va * b.va < 40) b.amp = 0; }
    b.deep = Math.max(0, deep), b.pale = clip(b.pale + (left === 1 ? 4 : -8), 0, 180);
  });
  if (left === 1 && s.wait < 40) s.shake = Math.max(s.shake, 300 - s.wait * 6); // the last one trembles before it goes
  s.free = clip(s.free + (bound ? -7 : 40), 0, 90);
  const low = Math.max(0, (s.y >> 4) + SIZE - END);
  s.vy += PULL - div(sum * 32, heavy) - (bound ? low * 6 : 0), s.vy -= bound && s.vy >> (s.t < 60 ? 2 : s.vy < 0 || heavy > 300 ? 3 : 4);
  s.haste += (clip((Math.abs(s.vy) - 1500) >> 4, 0, 110) - s.haste) >> 3;
  s.y += s.vy >> 4;
  s.vx += (MID * 16 + s.k[2] * 50 - s.x) >> 6, s.vx -= s.vx >> 4, s.x += s.vx >> 1;
  if (s.open >= 54 && ((s.tapped && s.t > 70) || --s.wait <= 0)) s.tapped = 0, pop(s);
  if (s.y > (H * 64 + SIZE) * 16) s.t = -12, s.tapped = 0, s.y = -(SIZE + 2200) * 16, s.vy = 9000, s.vx = 0, s.x = MID * 16 + s.k[2] * 50, s.wait = 120;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.k.set(s.want), s.first = 0, s.t = -12, s.y = -(SIZE + 2200) * 16, s.vy = 9000, s.wait = 100; for (let i = 0; i < 72; i++) step(s); }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { const g = 256 - f; return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00); };
function hang(s, i) { // how low band i is in every column, and how much of its slant a row across it sees, 256ths
  const b = s.band[i], high = s.high[i], thin = s.thin[i], fat = s.fat[i], a = tied(s, i), bx = s.x >> 4, by = s.y >> 4;
  high.fill(NONE);
  if (!b.on) return;
  const flat = (x) => a + slant(s, x); // where it would be with nothing on it
  const set = (x, y, m) => { high[x] = y, fat[x] = round(b.half, b.end), thin[x] = div(65536, root(65536 + m * m)); };
  if (b.on === 2) { // it has snapped, and either half runs back to where it is tied, cracking like a whip
    const up = 4096 - div(4096 * Math.min(b.t, 16), 16), lift = ((a - PEAK) * (4096 - ((up * up) >> 12))) >> 12, keep = Math.max(0, 256 - b.t * b.t * 4), p = clip(div((b.t - 16) * 4096, 28), 0, 4096), back = (p * p) >> 12, whole = Math.min((wide(s) >> 1) + 90, b.half + b.t * 60), crack = Math.min(b.t, 12) * 150;
    for (let x = 0; x < W; x++) {
      const X = x * 64, near = x < b.cut, all = near ? b.cut * 64 + OUT : 4032 + OUT - b.cut * 64, long = all - ((all * back) >> 12) - Math.min(b.t, 10) * 24, q = near ? X + OUT : 4032 + OUT - X;
      if (q > long) continue;
      fat[x] = Math.min(whole, 24 + (((long - q) * 90) >> 8)); // it comes to a point
      const e = flat(near ? -OUT : 4032 + OUT), y = b.from[x], u = div(q * 256, all), v = (u * u) >> 8;
      high[x] = e + (((y === NONE ? 0 : y - e) * keep) >> 8) - ((lift * v) >> 8) + ((((sine(s, u * 170 - b.t * 3600) * crack) >> 14) * v) >> 8);
    }
    for (let x = 0; x < W; x++) if (high[x] !== NONE) {
      const p = x && high[x - 1] !== NONE ? x - 1 : x, n = x < W - 1 && high[x + 1] !== NONE ? x + 1 : x, m = n > p ? div((high[n] - high[p]) * 4, n - p) : 0;
      thin[x] = div(65536, root(65536 + m * m));
    }
    return;
  }
  const go = 4096 - div(4096 * Math.min(b.t, 8), 8), head = 4096 - ((go * go) >> 12), r = b.off, press = b.deep > 0 && b.t > 8;
  const tangent = (px) => { // from where it is tied to where it meets the ball
    const dx = Math.abs(bx - px), dy = by - flat(px), D = Math.max(r * r + 4096, dx * dx + dy * dy), L = root(D - r * r), den = Math.max(4096, dx * L - dy * r), m = clip(div((dy * L + dx * r) >> 6, Math.max(1, den >> 14)), -4000, 4000);
    return [m, (L * div((den >> 13) * 16384, D >> 13)) >> 14];
  };
  const [ml, tl] = press ? tangent(-OUT) : [0, 0], [mr, tr] = press ? tangent(4032 + OUT) : [0, 0];
  const hum = (q, all) => (((sine(s, div(q * 65536, Math.max(all, 64))) * s.shake) >> 14) * sine(s, s.t * 3600 + i * 20000)) >> 15; // they shiver when one goes
  for (let x = 0; x < W; x++) {
    const X = x * 64, far = (i & 1 ? 4032 - X : X) * 4096;
    if (head < 4096) { if (far > head * 4032) continue; b.end = (head * 4032 - far) >> 12; } else b.end = 9999;
    if (!press) { set(x, flat(X) + ((b.amp * sine(s, div((X + OUT) * 32768, 4032 + 2 * OUT))) >> 14), 0); continue; }
    if (X < tl - OUT) set(x, flat(-OUT) + ((ml * (X + OUT)) >> 8) + hum(X + OUT, tl), ml);
    else if (X > 4032 + OUT - tr) set(x, flat(4032 + OUT) + ((mr * (4032 + OUT - X)) >> 8) + hum(4032 + OUT - X, tr), mr);
    else { const d = X - bx, h = Math.max(256, root(r * r - d * d)); set(x, by + h, div(d * 256, h)); }
  }
}
const sky = (c) => { // what a colour turns to overhead: yellow goes to crimson, blue to navy
  const r = c >> 16, g = (c >> 8) & 255, b = c & 255;
  return r > g ? ((r * 9 >> 4) << 16) | ((g >> 3) << 8) | ((b * 3 >> 3) + 110) : ((r >> 3) << 16) | ((g * 5 >> 4) << 8) | ((b * 3 >> 3) + 70);
};
export function draw(display, params) {
  const s = params.st, pal = Math.min(LOOKS - 1, (s.k[3] * 5) >> 8) * TONES, bx = s.x >> 4, by = s.y >> 4;
  const was = PAINT[pal + s.old], full = PAINT[pal + s.new], was_ = sky(was), full_ = sky(full), edge = 0x140c28, ring = s.open < 32 ? s.open * 160 + Math.max(0, s.open - 8) * Math.max(0, s.open - 8) * 14 : 1 << 14;
  const from = ints(H), to = ints(H); for (let y = 0; y < H; y++) { const f = clip(270 - (y * 90 >> 6), 70, 256); from[y] = mix(was, was_, f), to[y] = mix(full, full_, f); }
  for (let i = 0; i < MOST; i++) hang(s, i);
  const haste = s.haste; // what passes behind a ball on the move is blurred in it
  const paint = (col, x, i) => {
    const Y = s.high[i][x], b = s.band[i]; if (Y === NONE) return;
    const c = s.thin[i][x], half = s.fat[i][x], tall = div((half + 32) * 256, c), ink = mix(PAINT[pal + b.tone], 0xffffff, b.on === 1 ? b.pale : 0), lit = mix(ink, 0xffffff, 30), dim = mix(PAINT[pal + b.tone], 0x300030, 30);
    for (let y = Math.max(0, (Y - tall + 63) >> 6), y1 = Math.min(H - 1, (Y + tall) >> 6); y <= y1; y++) {
      const p = ((y * 64 - Y) * c) >> 8, v = clip(half + 32 - Math.abs(p), 0, 64) * 4;
      let tone = ink; if (half > 100) tone = mix(tone, dim, clip(p - half + 128, 0, 64) * 4), tone = mix(tone, lit, clip(72 - Math.abs(p + (half >> 1)), 0, 64) * 4);
      col[y] = mix(col[y], tone, v);
    }
  };
  let air = 0; // the ground there, before the bands
  const scene = (X, Y) => { // what is at a place, for the ball to show
    const x = X >> 6, rx = X - s.ox, ry = Y - s.oy, up = clip(110 - (Y >> 5), 0, 230);
    air = ring < 1 << 14 && rx * rx + ry * ry >= (ring + 1) * (ring + 1) ? was : full;
    let ink = mix(air, air === was ? was_ : full_, up);
    for (let i = 0; i < MOST; i++) if (s.band[i].on === 1 && s.high[i][x] !== NONE) ink = mix(ink, mix(PAINT[pal + s.band[i].tone], 0xffffff, s.band[i].pale), clip(s.fat[i][x] + 40 - Math.abs(((Y - s.high[i][x]) * s.thin[i][x]) >> 8), 0, 64) * 4);
    return ink;
  };
  for (let x = 0; x < W; x++) {
    const col = ints(H), X = x * 64, rx = X - s.ox;
    for (let y = 0; y < H; y++) { const ry = y * 64 - s.oy; col[y] = ring >= 1 << 14 ? to[y] : mix(from[y], to[y], clip(ring - root(rx * rx + ry * ry) + 32, 0, 64) * 4); }
    for (let i = 0; i < MOST; i++) if (s.band[i].on === 1) paint(col, x, i);
    for (let i = 0; i < MOST; i++) if (s.band[i].on === 2) paint(col, x, i); // a loose one goes by behind the ball
    const d = X - bx;
    if (Math.abs(d) < SIZE + 32) for (let y = Math.max(0, (by - SIZE) >> 6); y <= Math.min(H - 1, (by + SIZE + 63) >> 6); y++) {
      const e = y * 64 - by, n = d * d + e * e, v = clip(((1632 * 1632 - n) * 5) >> 12, 0, 256); if (!v) continue; // n is how far from the middle, squared, and so are the rest of them. There is no root to take
      // glass: what lies behind it upside down, the further out from its middle the further off, and dark along the edge
      let tone = scene(clip(bx - ((d * 400) >> 8), 0, 4032), by + LOOK - ((e * (480 + (n >> 13))) >> 8));
      const shade = clip((n - 1180 * 1180) >> 12, 0, 256), low = clip((d * d + (e + 430) * (e + 430) - 1500 * 1500) >> 11, 0, 150);
      tone = mix(tone, air, haste), tone = mix(tone, edge, clip((shade * shade) >> 8, 0, 235 - haste));
      if (e > 0) tone = mix(tone, 0xffffff, ((low - clip((n - 1360 * 1360) >> 10, 0, low)) * (200 - haste)) >> 8); // light gathers at the bottom of it
      const a = d + 630, b = e + 780, w = (a * 3 - b * 2) >> 2, l = (a * 2 + b * 3) >> 2;
      tone = mix(tone, 0xffffff, clip((390 * 390 - w * w - l * l * 5) >> 7, 0, 256));
      col[y] = mix(col[y], mix(tone, air, s.free), v);
    }
    for (let y = 0; y < H; y++) display.setPixel(x, y, col[y] >>> 16, (col[y] >>> 8) & 255, col[y] & 255);
  }
}
