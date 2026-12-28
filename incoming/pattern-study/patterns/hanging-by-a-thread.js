// ===== Patternflow pattern =====
// Title:   Hanging by a Thread
// Family:  bythread
// Idea:    sketch
// Round:   749
// ===============================
// @matrix 64x128
// @knobs Weight=-1..1, Bands=0..4, Lean=-1..1, Paint=0..1
// Buttons: K1 tap snaps a band
const W = 64, H = 128, TICK = 16667, MID = 2016;
const MOST = 7, MANY = [2, 3, 5, 6, 7], SIZE = 19 * 64, OUT = 11 * 64, TOP = 33 * 64, END = 118 * 64; // bands, how many at each stop of the second knob, half the ball, how far outside the panel they are tied, how high the first is and how low the ball may pull one
const LOOKS = 5, TONES = 8, PAINT = [ // eight a look: one is the ground, the others are bands
  0xff2e63, 0xffc21a, 0x12b8a6, 0xff7a1a, 0x3a7dff, 0xffe9c4, 0xff8fc4, 0x8a4dff,
  0x3fc4ff, 0xffe03a, 0xff4f8b, 0xfff4dc, 0x2f6bff, 0xff8a2a, 0x25d0a0, 0xb070ff,
  0xffd21c, 0xff5a3c, 0x20a8e0, 0xffb0d0, 0x18b080, 0xfff6e0, 0xff8c1a, 0x7a62ff,
  0x7a4dff, 0xff9a1c, 0x40e0d0, 0xff5fa8, 0xffe45c, 0x3f8cff, 0xff4a4a, 0xffe0f0,
  0x18c090, 0xffd84a, 0xff6a4a, 0xf8f0d8, 0x3aa0ff, 0xff9ac0, 0xffa020, 0x9a6cff,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const random = () => Math.floor(Math.random() * 4294967296);
const NONE = 30000, PULL = 2800, STRING = 0, HOLD = 1;
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), sin: ints(1026), wait: 0, n: 0, t: 0, x: MID * 16, vx: 0, y: 0, vy: 0, new: 0, old: 0, open: 99, ox: 0, oy: 0, shake: 0, band: [], high: [], thin: [] };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i < MOST; i++) s.band.push({ on: 0, t: 0, tone: 0, off: 0, amp: 0, va: 0, deep: 0, half: 0, cut: 0, from: ints(W) }), s.high.push(ints(W)), s.thin.push(ints(W));
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const many = (k) => { const a = Math.min(3, k >> 8); return MANY[a] * 256 + (MANY[a + 1] - MANY[a]) * (k - (a << 8)); }; // 256ths of a band
const wide = (s) => clip(div(42 * 64 * 256, many(s.k[1])), 300, 660); // how wide a slack one is, 64ths of an LED
const tied = (s, i) => TOP + i * (wide(s) + 70);
const slant = (s, x) => (s.k[2] * 10 * (x - MID)) >> 13;
function string(s, i) { // band i shoots in, in a colour nothing else on the panel has
  const b = s.band[i]; let tone = random() >>> 29;
  for (let again = 1; again;) { again = tone === s.new; for (const o of s.band) if (o.on === 1 && o.tone === tone) again = 1; if (again) tone = (tone + 1) & 7; }
  b.on = 1, b.t = 0, b.tone = tone, b.amp = b.va = b.deep = 0, b.half = wide(s) >> 1, b.off = SIZE + i * (wide(s) + 40) + b.half;
}
function snap(s, i) { // and the ground behind it opens in its colour, from where it broke
  const b = s.band[i], r = random();
  hang(s, i), b.from.set(s.high[i]), b.on = 2, b.t = 0, b.cut = 20 + ((r & 255) * 24 >> 8);
  s.old = s.new, s.new = b.tone, s.open = 0, s.ox = b.cut * 64, s.oy = b.from[b.cut] === NONE ? tied(s, i) : b.from[b.cut];
  s.vx += (s.ox - MID) * -3, s.shake = 256;
}
function pop(s) { // one of those that are left
  let left = 0; for (const b of s.band) left += b.on === 1;
  if (!left) return;
  let pick = ((random() >>> 24) * left) >> 8;
  for (let i = 0; i < MOST; i++) if (s.band[i].on === 1 && !pick--) { snap(s, i); break; }
  s.wait = left === 2 ? 104 : 34 + (random() >>> 28);
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const n = (many(s.want[1]) + 128) >> 8, w = wide(s);
  s.t++, s.open++, s.shake -= (s.shake + 15) >> 4;
  for (const b of s.band) if (b.on && ++b.t > 40 && b.on === 2) b.on = 0;
  if (n > s.n && s.t > 40) for (let i = s.n; i < n; i++) if (s.band[i].on !== 1) string(s, i); // the second knob strings more of them, or takes them off
  if (n < s.n && s.open >= 20) for (let i = n; i < s.n; i++) if (s.band[i].on === 1) { snap(s, i); break; }
  if (n > s.n || !s.band.some((b, i) => i >= n && b.on === 1)) s.n = n;
  if (s.t <= 40) for (let i = 0; i < n; i++) if (s.t === 1 + i * 3 && s.band[i].on !== 1) string(s, i);
  // every band the ball pushes down pushes back, the more the further
  const heavy = s.k[0] < 0 ? 256 + ((s.k[0] * 160) >> 8) : 256 + ((s.k[0] * 360) >> 8), lean = s.k[2] * 10;
  let sum = 0, off = SIZE, bound = 0;
  s.band.forEach((b, i) => {
    if (b.on !== 1) return;
    const thin = 256 - clip(div((b.deep - 512) * 200, 4400), 0, 204), half = Math.max(56, (w * thin) >> 9), to = off + half;
    b.half += (half - b.half) >> 2, b.off += (to - b.off) >> 2, off += half * 2 + 40;
    const deep = (s.y >> 4) + ((b.off * (256 + ((lean * lean) >> 19))) >> 8) - tied(s, i) - slant(s, s.x >> 4);
    if (deep > 0 && b.t > 8) b.amp = deep, b.va = s.vy >> 4, bound++, sum += deep;
    else { b.va -= (b.amp * 5) >> 6, b.va -= b.va >> 3 || (b.va > 0 ? 1 : 0), b.amp = clip(b.amp + b.va, -400, 400); if (b.amp * b.amp + b.va * b.va < 40) b.amp = 0; }
    b.deep = Math.max(0, deep);
  });
  const low = Math.max(0, (s.y >> 4) + SIZE - END);
  s.vy += PULL - div(sum * PULL, 21 * heavy) - (bound ? low * 6 : 0), s.vy -= bound && s.vy >> (s.vy < 0 || s.t < 80 ? 3 : 4);
  s.y += s.vy >> 4;
  s.vx += (MID * 16 + s.k[2] * 50 - s.x) >> 6, s.vx -= s.vx >> 4, s.x += s.vx >> 1;
  if (s.open >= 20) if (s.tapped || --s.wait <= 0) s.tapped = 0, pop(s);
  if (s.y > (H * 64 + SIZE) * 16) s.t = 0, s.tapped = 0, s.y = -(SIZE + 900) * 16, s.vy = 9000, s.vx = 0, s.x = MID * 16 + s.k[2] * 50, s.wait = 84;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.k.set(s.want), s.first = 0, s.y = -(SIZE + 900) * 16, s.vy = 9000, s.wait = 84; for (let i = 0; i < 60; i++) step(s); }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { const g = 256 - f; return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00); };
function hang(s, i) { // how low band i is in every column, and how much of its slant a row across it sees, 256ths
  const b = s.band[i], high = s.high[i], thin = s.thin[i], a = tied(s, i), bx = s.x >> 4, by = s.y >> 4;
  high.fill(NONE);
  if (!b.on) return;
  const flat = (x) => a + slant(s, x); // where it would be with nothing on it
  const set = (x, y, m) => { high[x] = y, thin[x] = div(65536, root(65536 + m * m)); };
  if (b.on === 2) { // it has snapped, and either half runs back to where it is tied, cracking like a whip
    const go = Math.min(b.t, 24), crack = go * 40;
    for (let x = 0; x < W; x++) {
      const X = x * 64, near = x < b.cut, all = near ? b.cut * 64 + OUT : 4032 + OUT - b.cut * 64, long = div(all * (26 - go), 26), q = near ? X + OUT : 4032 + OUT - X;
      if (q > long) continue;
      const was = clip(div(q * all, long) - OUT, 0, 4032) >> 6, e = flat(near ? -OUT : 4032 + OUT), y = b.from[near ? was : W - 1 - was], u = div(q * 256, long);
      high[x] = e + div((y === NONE ? 0 : y - e) * long, all) + ((((sine(s, u * 170 - b.t * 6000) * crack) >> 14) * ((u * u) >> 8)) >> 8);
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
  const hum = (q, all) => (((sine(s, div(q * 65536, Math.max(all, 64))) * s.shake) >> 14) * sine(s, s.t * 9000 + i * 20000)) >> 15; // they shiver when one goes
  for (let x = 0; x < W; x++) {
    const X = x * 64, far = (i & 1 ? 4032 - X : X) * 4096;
    if (head < 4096 && far > head * 4032) continue;
    if (!press) { set(x, flat(X) + ((b.amp * sine(s, div((X + OUT) * 32768, 4032 + 2 * OUT))) >> 14), 0); continue; }
    if (X < tl - OUT) set(x, flat(-OUT) + ((ml * (X + OUT)) >> 8) + hum(X + OUT, tl), ml);
    else if (X > 4032 + OUT - tr) set(x, flat(4032 + OUT) + ((mr * (4032 + OUT - X)) >> 8) + hum(4032 + OUT - X, tr), mr);
    else { const d = X - bx, h = Math.max(256, root(r * r - d * d)); set(x, by + h, div(d * 256, h)); }
  }
}
export function draw(display, params) {
  const s = params.st, pal = Math.min(LOOKS - 1, (s.k[3] * 5) >> 8) * TONES, bx = s.x >> 4, by = s.y >> 4;
  const from = PAINT[pal + s.old], to = PAINT[pal + s.new], ring = s.open < 24 ? s.open * 400 + 200 : 1 << 14;
  for (let i = 0; i < MOST; i++) hang(s, i);
  const paint = (col, x, i) => {
    const Y = s.high[i][x], b = s.band[i]; if (Y === NONE) return;
    const c = s.thin[i][x], half = b.on === 1 ? b.half : Math.min(wide(s) >> 1, b.half + b.t * 12), tall = div((half + 32) * 256, c), ink = b.on === 1 ? mix(PAINT[pal + b.tone], 0x140c20, clip(210 - half, 0, 140)) : mix(PAINT[pal + b.tone], 0xffffff, 190), lit = mix(ink, 0xffffff, 56), dim = mix(PAINT[pal + b.tone], 0x300030, 40);
    for (let y = Math.max(0, (Y - tall + 63) >> 6), y1 = Math.min(H - 1, (Y + tall) >> 6); y <= y1; y++) {
      const p = ((y * 64 - Y) * c) >> 8, v = clip(half + 32 - Math.abs(p), 0, 64) * 4;
      let tone = ink; if (half > 100) tone = mix(tone, dim, clip(p - half + 128, 0, 64) * 4), tone = mix(tone, lit, clip(32 + 40 - Math.abs(p + (half >> 1)), 0, 64) * 4);
      col[y] = mix(col[y], tone, v);
    }
  };
  for (let x = 0; x < W; x++) {
    const col = ints(H), X = x * 64, rx = X - s.ox;
    for (let y = 0; y < H; y++) { const ry = y * 64 - s.oy; col[y] = ring >= 1 << 14 ? to : mix(from, to, clip(ring - root(rx * rx + ry * ry) + 32, 0, 64) * 4); }
    for (let i = 0; i < MOST; i++) if (s.band[i].on === 1) paint(col, x, i);
    const d = X - bx, rim = mix(0x140c20, to, 150);
    if (Math.abs(d) < SIZE + 32) for (let y = Math.max(0, (by - SIZE) >> 6); y <= Math.min(H - 1, (by + SIZE + 63) >> 6); y++) {
      const e = y * 64 - by, far = root(d * d + e * e), v = clip(SIZE + 32 - far, 0, 64) * 4; if (!v) continue;
      const a = root((d + 170) * (d + 170) + (e + 170) * (e + 170)), b = root((d - 130) * (d - 130) + (e - 130) * (e - 130));
      let tone = mix(0x140c20, rim, clip(a - SIZE + 60, 0, 256)); // light off the ground on one side, and off a window on the other
      tone = mix(tone, 0xffffff, clip(Math.min(SIZE - 170 - far, b - SIZE + 130), 0, 64) * 4);
      col[y] = mix(col[y], tone, v);
    }
    for (let i = 0; i < MOST; i++) if (s.band[i].on === 2) paint(col, x, i);
    for (let y = 0; y < H; y++) display.setPixel(x, y, col[y] >>> 16, (col[y] >>> 8) & 255, col[y] & 255);
  }
}
