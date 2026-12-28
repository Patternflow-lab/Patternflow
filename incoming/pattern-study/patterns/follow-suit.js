// ===== Patternflow pattern =====
// Title:   Follow Suit
// Family:  followsuit
// @matrix 64x128
// @knobs Twist=-1..1, Cards=0..4, Corners=-1..1, Paint=0..1
// Buttons: K1 tap starts the next move now

const W = 64, H = 128, TICK = 16667, Q = 16384, CX = 32 * 64, CY = 64 * 64, EYE = 190 * 64, HOLD = 132, MOVE = 92, FEW = 34, MOST = 72, SIDES = 16, FIGURES = 5;
const WIDE = 14 * 64, TALL = 20 * 64, RIM = 100;
const MANY = [5, 12, 34, 52, 72];
const LOOKS = 4, STOPS = 5, SET = 2 + STOPS, SETS = 3, PAINT = [ // the wall, the shadow on it, and the colours down the deck
  0xc8f0ff, 0x78c0f8, 0xffe010, 0xff7810, 0xff1058, 0xa010d0, 0x1848f8,
  0xff4868, 0xc81858, 0xfff8e0, 0xffe038, 0x40e0a0, 0x00a0d0, 0x2020a0,
  0xffc810, 0xf08800, 0xffffff, 0xffa0d0, 0xff3080, 0x9010b0, 0x301088,
  0x6830f0, 0x3808b0, 0xc0fff0, 0x20e0e0, 0x20a0ff, 0xff60c0, 0xffd040,

  0xffe0e8, 0xf8a0b8, 0x003890, 0x0078d8, 0x00c8c8, 0x88e060, 0xfff080,
  0x009888, 0x006070, 0xfff0c0, 0xffb040, 0xff6040, 0xd82060, 0x601060,
  0xffd8a0, 0xf0a060, 0x104850, 0x108878, 0x60c070, 0xf0e060, 0xff8050,
  0x1848a8, 0x082878, 0xffffff, 0xffc0c8, 0xff7080, 0xf0b020, 0xffff90,

  0x180840, 0x080020, 0xffff60, 0xff9020, 0xff2070, 0x9020ff, 0x20c0ff,
  0x300038, 0x100018, 0x60ffe0, 0x20a0ff, 0x7040ff, 0xff40c0, 0xffb060,
  0x002038, 0x000818, 0xffffff, 0xa0ff60, 0x10d0a0, 0x1080ff, 0x8030ff,
  0x380818, 0x180008, 0xffff90, 0xffc020, 0xff6020, 0xff1060, 0xb010a0,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: ints(4), want: ints(4), clock: 0, n: 0, spin: 0, many: 34, tw: 256, moving: 0, sin: ints(1026), shape: ints(SIDES * 2), a: ints(6), b: ints(6), turns: ints(3), px: ints(SIDES), py: ints(SIDES), l: ints(H * 4), r: ints(H * 4), top: 0, end: 0, ax: ints(9), wall: ints(H), dim: ints(H), vx: ints(SIDES * 3), out: new Uint32Array(W * H) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
// where card u of the deck is in each figure: x, y, z, and how far it is rolled, pitched and turned in its own plane
function figure(s, f, u, p) {
  const c = u - 32768, tw = s.tw;
  if (f === 0) { // the deck, squared up and facing you
    const sway = sine(s, s.spin * 6);
    p[0] = -c * 7 >> 9, p[1] = -c * 9 >> 9, p[2] = 2400 + (c >> 5), p[3] = (c * tw >> 12) + (sway >> 4) - 1500, p[4] = -2600 + (sway >> 5), p[5] = 0;
  } else if (f === 1) { // a wheel
    const a = (c * tw >> 8) + s.spin * 2;
    p[0] = sine(s, a) * 1230 >> 14, p[1] = -cosine(s, a) * 1230 >> 14, p[2] = c >> 5, p[3] = a, p[4] = 0, p[5] = 0;
  } else if (f === 2) { // stairs
    const a = (c * tw >> 8) * 3 / 2 + s.spin * 4 | 0;
    p[0] = cosine(s, a) * 1090 >> 14, p[1] = -c * 17 >> 7, p[2] = sine(s, a) * 1090 >> 14, p[3] = 0, p[4] = 10950, p[5] = a;
  } else if (f === 3) { // a ribbon
    const a = (u * tw >> 8) * 9 / 8 + s.spin * 5 | 0;
    p[0] = sine(s, a) * 1150 >> 14, p[1] = c * 33 >> 8, p[2] = cosine(s, a) * 1500 >> 14, p[3] = cosine(s, a) * 7600 >> 14, p[4] = 1500, p[5] = 0;
  } else { // a tower that has been wrung
    const a = (c * tw >> 8) * 7 / 8 + s.spin * 5 | 0;
    p[0] = 0, p[1] = -c * 13 >> 7, p[2] = 0, p[3] = 0, p[4] = 11700, p[5] = a;
  }
}
const ORDER = [0, 1, 2, 3, 4];
const at = (n) => ORDER[n % ORDER.length];
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.spin += 30;
  if (++s.clock >= HOLD + MOVE) s.clock = 0, s.n = (s.n + 1) % 60, s.spin &= 65535;
  if (s.tapped && s.clock >= 24) { if (s.clock < HOLD) s.clock = HOLD; s.tapped = 0; }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) >>> 0, s.k.set(s.want), s.clock = HOLD - 8, s.spin = s.seed >>> 16;
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
function paint(s, n, j) { // colour j of look n
  const at = s.k[3] * (SETS - 1), set = Math.min(SETS - 2, at >> 8), i = (n % LOOKS) * SET + j;
  return mix(PAINT[set * LOOKS * SET + i], PAINT[(set + 1) * LOOKS * SET + i], clip((at - set * 256 - 96) * 4, 0, 256));
}
function cut(s) { // the outline of a card, from a triangle through a card to a disc
  const k = s.k[2], { shape } = s;
  for (let i = 0; i < SIDES; i++) {
    const a = (i * 2 + 1) * 2048, c = cosine(s, a), d = sine(s, a), ac = Math.abs(c), ad = Math.abs(d);
    // a card with its corners taken off
    let x = ac > 6000 ? (c < 0 ? -256 : 256) : div(c * 256, 6000), y = ad > 6000 ? (d < 0 ? -256 : 256) : div(d * 256, 6000);
    if (ac > 6000 && ad > 6000) { if (ac > ad) y = y * 226 >> 8; else x = x * 218 >> 8; }
    let tx, ty;
    if (k >= 0) tx = c >> 6, ty = d >> 6;
    else { // slide the same points along the sides of a triangle
      ty = y, tx = x * (y + 256 + 26) / 512 | 0;
      tx = tx * 9 >> 3;
    }
    const f = Math.abs(k);
    shape[i * 2] = x + ((tx - x) * f >> 8), shape[i * 2 + 1] = y + ((ty - y) * f >> 8);
  }
}
function trace(s) { // the left and right ends of a shape at every quarter of a row
  const { px, py, l, r } = s;
  let lo = 1 << 30, hi = -(1 << 30);
  for (let i = 0; i < SIDES; i++) { if (py[i] < lo) lo = py[i]; if (py[i] > hi) hi = py[i]; }
  const top = clip((lo + 7) >> 4, 0, H * 4), end = clip((hi + 7) >> 4, 0, H * 4); // quarter rows whose middles are inside
  s.top = top, s.end = end;
  if (top >= end) return;
  for (let j = top; j < end; j++) l[j] = 1 << 28, r[j] = -(1 << 28);
  for (let i = 0; i < SIDES; i++) {
    const e = i + 1 === SIDES ? 0 : i + 1;
    let x0 = px[i], y0 = py[i], x1 = px[e], y1 = py[e];
    if (y0 > y1) { let v = x0; x0 = x1, x1 = v, v = y0, y0 = y1, y1 = v; }
    const j0 = Math.max(top, (y0 + 7) >> 4), j1 = Math.min(end, (y1 + 7) >> 4);
    if (j0 >= j1) continue;
    const m = div((x1 - x0) * 1024, y1 - y0); // in 1024ths, across for every 64th down
    let x = x0 * 1024 + (j0 * 16 + 8 - y0) * m;
    for (let j = j0; j < j1; j++, x += m * 16) { const v = x >> 10; if (v < l[j]) l[j] = v; if (v > r[j]) r[j] = v; }
  }
}
function fill(s, c, by) {
  const { l, r, out, top, end } = s;
  for (let y = top >> 2; y < (end + 3) >> 2; y++) {
    let a = 1 << 28, b = -(1 << 28), a1 = -(1 << 28), b1 = 1 << 28;
    const j0 = Math.max(top, y * 4), j1 = Math.min(end, y * 4 + 4);
    for (let j = j0; j < j1; j++) { const p = l[j], q = r[j]; if (p < a) a = p; if (p > a1) a1 = p; if (q > b) b = q; if (q < b1) b1 = q; }
    if (b <= a) continue;
    if (by) c = by[y];
    const x0 = Math.max(0, a >> 6), x3 = Math.min(W - 1, (b - 1) >> 6), row = y * W;
    let x1 = (a1 + 63) >> 6, x2 = b1 >> 6; // whole LEDs from x1 up to x2
    if (j1 - j0 < 4 || x2 <= x1) x1 = x2 = W;
    for (let x = x0; x <= x3; x++) {
      if (x >= x1 && x < x2) { const to = Math.min(x2, W); for (; x < to; x++) out[row + x] = c; x--; continue; }
      let v = 0;
      for (let j = j0; j < j1; j++) { const p = Math.max(l[j], x * 64), q = Math.min(r[j], x * 64 + 64); if (q > p) v += q - p; }
      if (v) out[row + x] = mix(out[row + x], c, v);
    }
  }
}
const pose = ints(6), other = ints(6);
export function draw(display, params) {
  const s = params.st, { a, b, k, shape, vx, px, py, out, turns, ax } = s;
  const now = s.clock - HOLD, fa = at(s.n), fb = at(s.n + 1), wipe = now > 0 ? now * 5 : -1;
  s.tw = k[0] < 0 ? 256 + (k[0] * 226 >> 8) : 256 + k[0];
  const m = k[1] >> 8, N = m > 3 ? MANY[4] : MANY[m] + ((MANY[m + 1] - MANY[m]) * (k[1] & 255) >> 8);
  cut(s);
  if (now > 0) { figure(s, fa, 32768, a), figure(s, fb, 32768, b); for (let i = 0; i < 3; i++) turns[i] = (b[3 + i] - a[3 + i] + 32768 >> 16) * 65536; }
  for (let y = 0; y < H; y++) { const next = y < wipe ? 1 : 0; s.wall[y] = paint(s, s.n + next, 0), s.dim[y] = paint(s, s.n + next, 1); }
  for (let y = 0; y < H; y++) out.fill(s.wall[y], y * W, y * W + W);
  const look = [], back = [];
  for (let j = 0; j < STOPS; j++) look[j] = paint(s, s.n, 2 + j), back[j] = paint(s, s.n + 1, 2 + j);
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
    const u = div(i * 65536, N - 1);
    figure(s, fa, u, a);
    let flip = 0;
    if (now > 0) { // one after another
      const w0 = clip(div((now * 256 - ((65536 - u) * 54 >> 8)) * 7, 256) , 0, 256), w = (w0 * w0 * (768 - 2 * w0)) >> 16;
      if (w) {
        figure(s, fb, u, b);
        for (let j = 0; j < 6; j++) a[j] += ((b[j] - a[j] - (j > 2 ? turns[j - 3] : 0)) * w) / 256 | 0;
        flip = w * 128, a[2] += sine(s, w * 128) * 2600 >> 14;
      }
    }
    // its two sides, as far as they reach, and the way it faces
    for (let j = 0; j < 2; j++) {
      const n = j * 3, r = j ? TALL : WIDE;
      let x = j ? -sine(s, a[5]) : cosine(s, a[5]), y = j ? cosine(s, a[5]) : sine(s, a[5]), z = 0, v;
      let c = cosine(s, flip), d = sine(s, flip); v = x * c >> 14, z = -x * d >> 14, x = v;
      c = cosine(s, a[4]), d = sine(s, a[4]), v = (y * c - z * d) >> 14, z = (y * d + z * c) >> 14, y = v;
      c = cosine(s, a[3]), d = sine(s, a[3]), v = (x * c - y * d) >> 14, y = (x * d + y * c) >> 14, x = v;
      ax[n] = x, ax[n + 1] = y, ax[n + 2] = z;
    }
    let nx = (ax[1] * ax[5] - ax[2] * ax[4]) >> 14, ny = (ax[2] * ax[3] - ax[0] * ax[5]) >> 14, nz = (ax[0] * ax[4] - ax[1] * ax[3]) >> 14;
    for (let side = pass; side < (pass ? 3 : 1); side++) {
      const hw = side === 2 ? WIDE - RIM : WIDE, hh = side === 2 ? TALL - RIM : TALL, ux = ax[0] * hw >> 14, uy = ax[1] * hw >> 14, uz = ax[2] * hw >> 14, vx_ = ax[3] * hh >> 14, vy = ax[4] * hh >> 14, vz = ax[5] * hh >> 14;
      for (let j = 0; j < SIDES; j++) {
        const p = shape[j * 2], q = shape[j * 2 + 1], x = a[0] + (ux * p + vx_ * q >> 8), y = a[1] + (uy * p + vy * q >> 8), z = a[2] + (uz * p + vz * q >> 8);
        if (!pass) px[j] = CX + x + ((z + 3000) * 60 >> 8), py[j] = CY + y + ((z + 3000) * 80 >> 8);
        else { const g = div(EYE * 4096, EYE - z); px[j] = CX + (x * g >> 12), py[j] = CY + (y * g >> 12); }
      }
      trace(s);
      if (s.top >= s.end) break;
      if (!pass) { fill(s, 0, s.dim); continue; }
      const tone = nz < 0 ? back : look, o = u * (STOPS - 1), t = Math.min(STOPS - 2, o >> 16);
      let c = mix(tone[t], tone[t + 1], Math.min(256, (o - t * 65536) >> 8));
      if (nz < 0 && side === 1) nx = -nx, ny = -ny;
      const lit = (Math.abs(nz) * 180 - nx * 115 - ny * 140) >> 14; // about 256 is full
      c = lit < 190 ? mix(c, 0x200040, clip((190 - lit) * 5 >> 2, 0, 150)) : mix(c, 0xffffff, clip((lit - 190) * 2, 0, 90));
      fill(s, side === 1 ? mix(c, 0xffffff, 120) : c);
    }
  }
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const c = out[i]; display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255); }
}
