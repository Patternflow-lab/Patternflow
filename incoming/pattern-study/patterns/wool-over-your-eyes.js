// ===== Patternflow pattern =====
// Title:   Wool over Your Eyes
// Family:  munker
// Idea:    sketch
// Round:   749
// ===============================
// @matrix 64x128
// @knobs Pull=-1..1, Yarn=1..4, Slant=-1..1, Wool=0..1
// Buttons: K1 tap yanks all the wool away
const W = 64, H = 128, TICK = 16667, Q = 16384;
const SKEINS = 3, APART = 42 * 64, DEEP = 15 * 64, ROWS = 64, FAR = 78 * 64; // how far one skein is from the next, half its height, the most yarns in one and how far out along itself a yarn can be, 64ths of an LED
const BALLS = 3, SIZE = 880, HALO = 84, AIR = 200, ROUND = 234; // of a ball: half its width, how much ground shows round it, ticks in the air and from throw to throw
const WHIP = 15, LATE = 24, BARE = 84, EVERY = 128; // ticks a yarn takes to run out, how long the last waits, when new ones come, and from one skein to the next
const LOOKS = 5, WOOLS = 6, PAINT = [ // ground, balls, three wools and what shows round a ball. The wools of one look are as bright as each other, so that they can swing past an LED without it blinking
  0x30148c, 0xfff0d8, 0xff80c0, 0xffa020, 0x10a0e0, 0xa488f4,
  0xff5c9a, 0xfff4e0, 0x2060ff, 0x9020d0, 0x007080, 0xc02880,
  0x08504e, 0xffe8c8, 0xffa020, 0x00a880, 0xb8a0ff, 0x40a0a0,
  0xfff0dc, 0xff9a88, 0x2080ff, 0xe030b0, 0x009050, 0xb07868,
  0x1230a0, 0xffe0e8, 0xff88c0, 0x00a880, 0xffa020, 0x7090f0,
];
const KNOTS = 80; // where a skein is watched, one to every two LEDs along it
const LOW = [-256, 256, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const ints = (n) => new Int32Array(n);
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), sin: ints(1026), wait: 0, turn: 0, skein: [], ball: [] };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i < SKEINS; i++) s.skein.push({ t: 999, over: i, next: i, seed: 0, sag: ints(KNOTS), go: ints(KNOTS) });
  for (let i = 0; i < BALLS; i++) s.ball.push({ t: 0, side: 0, x0: 0, x1: 0, top: 0, x: 0, y: 9999, v: 0 });
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const random = () => Math.floor(Math.random() * 4294967296);
function toss(b, t) {
  const r = random();
  b.side ^= 1, b.t = t, b.top = (15 + (r & 15)) * 64;
  const a = (13 + ((r >>> 4) & 3)) * 64, c = (48 + ((r >>> 6) & 3)) * 64;
  b.x0 = b.side ? a : c, b.x1 = b.side ? c : a;
}
function yank(k) { const r = random(); k.t = 0, k.seed = r & 1023, k.next = (k.over + 1 + ((r >>> 12) & 1)) % 3; }
function fly(b) { // where a ball is in its throw, 64ths of an LED
  const u = div(b.t * 8192, AIR) - 4096, y = b.top + (((H * 64 + SIZE + 200 - b.top) * ((u * u) >> 12)) >> 12);
  b.x = b.x0 + div((b.x1 - b.x0) * clip(u + 4096, 0, 8192), 8192), b.v = b.t ? y - b.y : 0, b.y = y;
}
function strum(s) { // each skein is one string. A ball on its way through takes it along, and then it swings back
  const lean = s.k[2] * 26, ca = sine(s, lean + Q), sa = sine(s, lean);
  s.skein.forEach((n, j) => {
    const { sag, go } = n;
    if (n.t > BARE - 20 && n.t < BARE) { sag.fill(0), go.fill(0); return; }
    for (const b of s.ball) {
      const X = b.x - 2016, Y = b.y - 4064, u = (X * ca - Y * sa) >> 14, v = ((Y * ca + X * sa) >> 14) - (j - 1) * APART;
      const mid = (u + FAR + 128) >> 7;
      for (let i = Math.max(1, mid - 10); i <= Math.min(KNOTS - 2, mid + 10); i++) {
        const d = i * 128 - FAR - 64 - u, hold = 256 - ((d * d) >> 12), deep = DEEP + 400 - Math.abs(v - sag[i]); // most of all in the middle of it
        if (hold > 0 && deep > 0) go[i] += (((((clip(b.v, -120, 120) * 256 - go[i]) >> 4) * hold) >> 8) * Math.min(256, deep >> 1)) >> 8;
      }
    }
    for (let i = 1; i < KNOTS - 1; i++) go[i] += ((sag[i - 1] + sag[i + 1] - 2 * sag[i]) * 52) - sag[i] * 2 - ((((sag[i] * sag[i]) >> 9) * sag[i]) >> 7) - (go[i] >> 5);
    for (let i = 1; i < KNOTS - 1; i++) sag[i] = clip(sag[i] + (go[i] >> 8), -640, 640);
  });
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (const b of s.ball) { if (++b.t >= ROUND) toss(b, 0); fly(b); }
  strum(s);
  for (const k of s.skein) { if (k.t < 999) k.t++; if (k.t === BARE - 1) k.over = k.next; }
  if (s.tapped) { s.tapped = 0; for (const k of s.skein) if (k.t > BARE + 30) yank(k), s.wait = 0; }
  if (++s.wait >= EVERY) { s.wait = 0, s.turn = (s.turn + 2) % SKEINS; if (s.skein[s.turn].t > BARE + 30) yank(s.skein[s.turn]); }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.k.set(s.want), s.first = 0, s.wait = EVERY - 40; s.ball.forEach((b, i) => { b.side = i & 1, toss(b, 70 + i * 78), fly(b), b.v = 0; }); }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { const g = 256 - f; return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00); };
const half = (a, b) => root((a * a + b * b) >> 1);
const blend = (a, b, f) => { // the same by way of the colour half way, which is as bright as the two
  if (a === b) return a;
  const m = (half(a >> 16, b >> 16) << 16) | (half((a >> 8) & 255, (b >> 8) & 255) << 8) | half(a & 255, b & 255);
  return f < 128 ? mix(a, m, f * 2) : mix(m, b, f * 2 - 256);
};
export function draw(display, params) {
  const s = params.st, k = s.k, pal = Math.min(LOOKS - 1, (k[3] * 5) >> 8) * WOOLS, ground = PAINT[pal], plain = PAINT[pal + 1], rim = PAINT[pal + 5];
  const lean = k[2] * 26, ca = sine(s, lean + Q), sa = sine(s, lean), thick = 64 + (k[1] >> 3) + Math.max(0, (k[1] - 512) >> 3), most = Math.min(ROWS / 2 - 1, div(DEEP - (thick >> 1), thick));
  // where every yarn begins and ends along itself
  const from = ints(SKEINS * ROWS), to = ints(SKEINS * ROWS), pull = k[0];
  s.skein.forEach((n, j) => {
    for (let r = -most; r <= most; r++) {
      const h = ((r + 40) * 197 + n.seed * 61) % 251, way = (r + n.seed) & 1, i = j * ROWS + r + ROWS / 2;
      const out = clip(div((n.t - ((h * LATE) >> 8)) * 4096, WHIP), 0, 4096), come = clip(div((n.t - BARE - ((h * LATE) >> 7)) * 4096, WHIP + 9), 0, 4096);
      let a = -FAR, b = FAR;
      if (n.t < BARE) { const x = ((((out * out) >> 12) * 2 * FAR) >> 12) - FAR; a = x; }
      else { const c = 4096 - come; b = FAR - ((((c * c) >> 12) * 2 * FAR) >> 12); }
      if (!way) { const x = a; a = -b, b = -x; }
      const rag = (((h - 125) * 5 * Math.abs(pull)) >> 8);
      if (pull > 0) a = Math.max(a, -46 * 64 + ((46 * 64 * pull) >> 8) + rag);
      if (pull < 0) b = Math.min(b, 46 * 64 + ((46 * 64 * pull) >> 8) + rag);
      from[i] = a, to[i] = b;
    }
  });
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const px = x * 64, py = y * 64, X = px - 2016, Y = py - 4064, u = (X * ca - Y * sa) >> 14, v = (Y * ca + X * sa) >> 14;
    let on = 0, ring = 0;
    for (const b of s.ball) {
      const dx = px - b.x, dy = py - b.y;
      if (dx > -SIZE - HALO - 40 && dx < SIZE + HALO + 40 && dy > -SIZE - HALO - 40 && dy < SIZE + HALO + 40) {
        const d = Math.floor(Math.sqrt(dx * dx + dy * dy));
        const a = clip(SIZE - d + 32, 0, 64), h = clip(SIZE + HALO - d + 32, 0, 64); // the nearest is drawn last
        on = Math.max((on * (64 - h)) >> 6, a), ring = Math.max(ring, h);
      }
    }
    const bare = mix(ground, plain, on * 4);
    let c = bare;
    const e = clip(u + FAR + 64, 0, (KNOTS - 1) * 128 - 1), g = e >> 7, h = e & 127;
    const down = (j) => { const p = s.skein[j].sag; return v - (j - 1) * APART - p[g] - (((p[g + 1] - p[g]) * h) >> 7); }; // how far below the middle of a skein this is
    let j = clip(div(v + (APART * 3) / 2, APART), 0, SKEINS - 1), w = down(j);
    if (w > DEEP && j < SKEINS - 1) { const n = down(j + 1); if (n > -DEEP) j++, w = n; } else if (w < -DEEP && j) { const n = down(j - 1); if (n < DEEP) j--, w = n; }
    w += (thick * ROWS) / 2 + (thick >> 1);
    const r = clip(div(w, thick), 1, ROWS - 2), f = clip(w - r * thick, 0, thick); // which yarn, and how far down across it
    const yarn = (r) => {
      const n = r - ROWS / 2;
      if (n < -most || n > most) return bare;
      const i = j * ROWS + r, there = Math.min(clip(u - from[i] + 32, 0, 64), clip(to[i] - u + 32, 0, 64));
      if (!there) return bare;
      const m = (n + ROWS * 3) % 3, t = PAINT[pal + 2 + m];
      return mix(bare, m === s.skein[j].over ? t : mix(mix(t, rim, ring * 4), plain, on * 4), there * 4);
    };
    c = yarn(r);
    if (f < 32) c = blend(yarn(r - 1), c, (f + 32) * 4); else if (f > thick - 32) c = blend(yarn(r + 1), c, (thick - f + 32) * 4);
    display.setPixel(x, y, c >>> 16, (c >>> 8) & 255, c & 255);
  }
}
