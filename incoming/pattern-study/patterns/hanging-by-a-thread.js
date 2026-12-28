// ===== Patternflow pattern =====
// Title:   Hanging by a Thread
// Family:  bythread
// Idea:    sketch
// Round:   749
// ===============================
// @matrix 64x128
// @knobs Weight=-1..1, Threads=0..4, Lean=-1..1, Paint=0..1
// Buttons: K1 tap snaps a thread
const W = 64, H = 128, TICK = 16667, Q = 16384;
const MOST = 14, MANY = [2, 5, 8, 11, 14], SIZE = 19 * 64, OUT = 11 * 64, TOP = 25 * 64, END = 106 * 64; // threads, how many at each stop of the second knob, half the ball, how far outside the panel they are tied and how high the first of them is
const LOOKS = 5, TONES = 8, PAINT = [ // ground, the ball in its shade, itself and its light, four threads
  0xffeed6, 0xb01848, 0xff4a2c, 0xffd0a8, 0x2468ff, 0xffa81c, 0x00a890, 0xff6cac,
  0xff86ac, 0x141c80, 0x2850f0, 0xb8dcff, 0xfff4dc, 0xffd020, 0x008c98, 0x7a20b0,
  0x40b8f0, 0xe07a10, 0xffd21c, 0xfffbd0, 0xffffff, 0xff5a50, 0x1c2a98, 0xff9ccc,
  0x12aa94, 0xd88a6c, 0xfff0d4, 0xffffff, 0x54105c, 0xff8a20, 0xffe05a, 0xe02c64,
  0x5a34d4, 0xc02c58, 0xff8a1c, 0xffe6b0, 0xff88c8, 0x30d8e0, 0xfff2d0, 0xffc21c,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const random = () => Math.floor(Math.random() * 4294967296);
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), sin: ints(1026), part: 0, t: 0, wait: 0, n: 0, look: 0, had: 0, x: 2016 * 16, vx: 0, y: 0, vy: 0, thread: [], high: [], thin: [] };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i < MOST; i++) s.thread.push({ on: 0, t: 0, rank: 0, amp: 0, va: 0, stub: 0, deep: 0, look: 0, from: ints(W) }), s.high.push(ints(W)), s.thin.push(ints(W));
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const gap = (s) => clip(div(46 * 64 * 256, 256 + many(s.k[1])), 200, 560); // between one thread and the next, 64ths of an LED
const many = (k) => { const a = Math.min(3, k >> 8); return MANY[a] * 256 + (MANY[a + 1] - MANY[a]) * (k - (a << 8)); }; // 256ths of a thread
const tied = (s, i) => TOP + i * gap(s);
const snap = (s, i) => { const t = s.thread[i], r = random(); hang(s, i), t.from.set(s.high[i]), t.on = 2, t.t = 0, t.stub = 900 + (r & 511), s.vx += ((r >>> 9 & 1023) - 512) >> 2; };
function pop(s) { // one of the upper ones that are left, for they carry the most
  const left = []; s.thread.forEach((t, i) => { if (t.on === 1) left.push(i); });
  if (!left.length) return 0;
  snap(s, left[((random() >>> 24) * ((left.length + 1) >> 1)) >> 8]);
  return left.length - 1;
}
const HOLD = 2, FALL = 1, STRING = 0, GONE = 3;
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.t++;
  const n = (many(s.want[1]) + 128) >> 8;
  if (s.part !== STRING && n !== s.n) { // the second knob strings more of them, or cuts them
    for (let i = s.n; i < n; i++) if (s.thread[i].on !== 1) Object.assign(s.thread[i], { on: 1, t: 0, amp: 0, va: 0, rank: i * 256, deep: 0, look: s.look });
    for (let i = n; i < s.n; i++) if (s.thread[i].on === 1) snap(s, i);
  }
  s.n = n;
  for (const t of s.thread) if (t.on) t.t++;
  if (s.part === STRING) {
    for (let i = 0; i < n; i++) if (s.t === 6 + i * 5) Object.assign(s.thread[i], { on: 1, t: 0, amp: 0, va: 0, rank: i * 256, deep: 0, look: s.look });
    if (s.t >= 16 + n * 5) s.part = FALL, s.t = 0, s.y = -(SIZE + 64) * 16, s.vy = 1500, s.x = 2016 * 16 + s.k[2] * 24, s.vx = 0;
    return;
  }
  // the ball. Every thread it pushes down pushes back, the more the further
  const lean = s.k[2] * 10, heavy = 256 + (s.k[0] < 0 ? (s.k[0] * 190) >> 8 : s.k[0] * 2);
  let up = 0, rank = 0, bound = 0, low = 0;
  s.thread.forEach((t, i) => {
    if (t.on !== 1) return;
    const d = rank * 256 - t.rank; t.rank += d >> 3 || (d > 0 ? 1 : 0), rank++;
    const deep = (s.y >> 4) + ((reach(t) * (256 + ((lean * lean) >> 19))) >> 8) - tied(s, i) - ((lean * ((s.x >> 4) - 2016)) >> 13);
    if (deep > 0 && t.t > 8) {
      t.amp = deep, t.va = s.vy >> 4, bound++, up += div(deep * 16, 43), low = Math.max(low, deep + tied(s, i) - END);
    } else { t.va -= (t.amp * 5) >> 6, t.va -= t.va >> 3 || (t.va > 0 ? 1 : 0), t.amp = clip(t.amp + t.va, -400, 400); if (t.amp * t.amp + t.va * t.va < 40) t.amp = 0; }
    t.deep = Math.max(0, deep);
  });
  s.vy += ((1810 * heavy) >> 8) - up - low * 4, s.vy -= bound && clip(div((s.vy >> 4) * (((bound + 1) * Math.max(256, heavy) * (s.vy < 0 ? 4 : 1)) >> 5), 43), -Math.abs(s.vy) >> 1, Math.abs(s.vy) >> 1); // the threads swallow most of the bounce
  s.y = clip(s.y + (s.vy >> 4), -400000, 400000);
  s.vx += ((2016 * 16 + s.k[2] * 50 - s.x) >> 7), s.vx -= s.vx >> 5, s.x += s.vx >> 1;
  if (s.tapped && s.part < GONE) s.tapped = 0, pop(s);
  if (s.part === FALL && s.t >= 130) s.part = HOLD, s.wait = 8;
  if (s.part === HOLD && --s.wait <= 0) { const left = pop(s); s.wait = left === 1 ? 118 : 26 + (random() >>> 27); }
  if (s.part < GONE && s.y > (H * 64 + SIZE + 300) * 16) s.part = GONE, s.t = 0;
  if (s.part === GONE && s.t >= 14) { s.part = STRING, s.t = 0, s.look = (s.look + 1) % LOOKS, s.tapped = 0; for (const t of s.thread) if (t.on === 1) t.on = 0; }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.k.set(s.want), s.first = 0; for (let i = 0; i < 92; i++) step(s); }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const reach = (t) => SIZE + 84 + ((t.rank * 156) >> 8); // from the middle of the ball to the middle of a thread under it
const mix = (a, b, f) => { const g = 256 - f; return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00); };
const NONE = 30000;
function hang(s, i) { // how low thread i is in every column, and how much of its slant a row across it sees, 256ths
  const t = s.thread[i], high = s.high[i], thin = s.thin[i], lean = s.k[2] * 10, a = tied(s, i), bx = s.x >> 4, by = s.y >> 4;
  high.fill(NONE);
  if (!t.on) return;
  const flat = (x) => a + ((lean * (x - 2016)) >> 13); // where it would be with nothing on it
  const set = (x, y, m) => { high[x] = y, thin[x] = div(65536, root(65536 + m * m)); };
  if (t.on === 2) { // it has snapped, and either half runs back to where it is tied, cracking like a whip
    const HALF = 2016 + OUT, u = 40 - Math.min(t.t, 40), f = 256 - ((u * u * 256) / 1600 | 0), long = HALF - (((HALF - t.stub) * f) >> 8), crack = u * (40 - u);
    for (let x = 0; x < W; x++) {
      const X = x * 64, near = X < 2016, q = near ? X + OUT : 4032 + OUT - X;
      if (q > long) continue;
      const was = clip(div(q * HALF, long) - OUT, 0, 1984) >> 6, e = flat(near ? -OUT : 4032 + OUT), y = t.from[near ? was : W - 1 - was];
      high[x] = e + div((y === NONE ? 0 : y - e) * long, HALF) + ((q * f) >> 8) + ((((sine(s, q * 24 - t.t * 4200) * crack) >> 14) * q) >> 11);
    }
    for (let x = 0; x < W; x++) if (high[x] !== NONE) {
      const p = x && high[x - 1] !== NONE ? x - 1 : x, n = x < W - 1 && high[x + 1] !== NONE ? x + 1 : x, m = n > p ? div((high[n] - high[p]) * 4, n - p) : 0;
      thin[x] = div(65536, root(65536 + m * m));
    }
    return;
  }
  const go = 4096 - div(4096 * Math.min(t.t, 10), 10), head = 4096 - ((go * go) >> 12), r = reach(t), press = t.deep > 0 && t.t > 8;
  const tangent = (px) => { // from where it is tied to where it meets the ball
    const dx = Math.abs(bx - px), dy = by - flat(px), D = Math.max(r * r + 4096, dx * dx + dy * dy), L = root(D - r * r), den = Math.max(4096, dx * L - dy * r), m = clip(div((dy * L + dx * r) >> 6, Math.max(1, den >> 14)), -4000, 4000);
    return [m, (L * div((den >> 13) * 16384, D >> 13)) >> 14];
  };
  const [ml, tl] = press ? tangent(-OUT) : [0, 0], [mr, tr] = press ? tangent(4032 + OUT) : [0, 0];
  for (let x = 0; x < W; x++) {
    const X = x * 64, far = (i & 1 ? 4032 - X : X) * 4096;
    if (head < 4096 && far > head * 4032) continue;
    if (!press) { set(x, flat(X) + ((t.amp * sine(s, div((X + OUT) * 32768, 4032 + 2 * OUT))) >> 14), 0); continue; }
    if (X < tl - OUT) set(x, flat(-OUT) + ((ml * (X + OUT)) >> 8), ml);
    else if (X > 4032 + OUT - tr) set(x, flat(4032 + OUT) + ((mr * (4032 + OUT - X)) >> 8), mr);
    else { const d = X - bx, h = Math.max(256, root(r * r - d * d)); set(x, by + h, div(d * 256, h)); }
  }
}
export function draw(display, params) {
  const s = params.st, k = s.k, look = Math.min(LOOKS - 1, (k[3] * 5) >> 8), pal = ((look + s.look) % LOOKS) * TONES, prev = ((look + s.look + LOOKS - 1) % LOOKS) * TONES, bx = s.x >> 4, by = s.y >> 4;
  const wipe = s.part === STRING ? s.t * 380 : 1 << 20; // new ground comes down with the new threads
  for (let i = 0; i < MOST; i++) hang(s, i);
  for (let x = 0; x < W; x++) {
    const col = ints(H);
    for (let y = 0; y < H; y++) col[y] = PAINT[y * 64 < wipe ? pal : prev];
    const run = (x0, down, ink) => { // the threads in this column, or their shadows
      if (x0 < 0) return;
      for (let i = 0; i < MOST; i++) {
        const Y = s.high[i][x0]; if (Y === NONE) continue;
        const t = s.thread[i], old = t.look !== s.look, tone = PAINT[((look + t.look) % LOOKS) * TONES + 4 + (i & 3)], c = s.thin[i][x0], wide = t.on === 1 ? 70 - clip(t.deep >> 7, 0, 26) : 58, tall = div((wide + 32) * 256, c), y0 = Math.max(0, (Y + down - tall + 63) >> 6), y1 = Math.min(H - 1, (Y + down + tall) >> 6);
        for (let y = y0; y <= y1; y++) { if (old && y * 64 < wipe) continue; const v = clip(wide + 32 - ((Math.abs(y * 64 - Y - down) * c) >> 8), 0, 64) * 4; col[y] = mix(col[y], ink < 0 ? mix(col[y], 0x200840, 70) : tone, v); }
      }
    };
    const disc = (cx, cy, r, ink, f) => { const d = x * 64 - cx, h2 = (r + 32) * (r + 32) - d * d; if (h2 <= 0) return; const h = root(h2), y0 = Math.max(0, (cy - h + 63) >> 6), y1 = Math.min(H - 1, (cy + h) >> 6); for (let y = y0; y <= y1; y++) { const e = y * 64 - cy, v = clip(r + 32 - root(d * d + e * e), 0, 64) * 4; col[y] = mix(col[y], ink < 0 ? mix(col[y], 0x200840, 70) : ink, (v * f) >> 8); } };
    run(x - 3, 300, -1);
    if (s.part !== STRING) disc(bx + 200, by + 300, SIZE, -1, 256);
    run(x, 0, 0);
    if (s.part !== STRING) {
      disc(bx, by, SIZE, PAINT[pal + 1], 256);
      // itself, but for a slip of shade on the far side from the light
      const d = x * 64 - bx, e2 = x * 64 - bx + 190;
      for (let y = Math.max(0, (by - SIZE) >> 6); y <= Math.min(H - 1, (by + SIZE + 63) >> 6); y++) {
        const a = y * 64 - by, b = a + 230, v = Math.min(clip(SIZE + 32 - root(d * d + a * a), 0, 64), clip(SIZE - 10 - root(e2 * e2 + b * b), 0, 64));
        if (v) col[y] = mix(col[y], PAINT[pal + 2], v * 4);
      }
      disc(bx - 380, by - 470, 250, PAINT[pal + 3], 256);
    }
    for (let y = 0; y < H; y++) display.setPixel(x, y, col[y] >>> 16, (col[y] >>> 8) & 255, col[y] & 255);
  }
}
