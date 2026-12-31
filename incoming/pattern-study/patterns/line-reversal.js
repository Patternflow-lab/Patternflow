// ===== Patternflow pattern =====
// Title:   Line Reversal
// Family:  line-reversal
// @matrix 64x128
// @knobs Split=-1..1, Press=0..4, Lamp=-1..1, Wind=0.06..1
// Buttons: K1 tap splits every line from the middle out
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, -1, 0.06], TOP = [1, 4, 1, 1];
const GLIDE = 41;
const N = 96, OUT = 16; // cells of gas along the slit, and how many of them lie off each side
const STEP = 10;
// each line: where it is, LED, how far it goes with the field, 256 to all, and how strong it is, 256 to one
const LINES = [[112,-256,560],[112,230,480],[72,-420,420],[72,0,330],[72,330,400],[45,-520,270],[45,300,260],[28,-500,170],[28,200,170],[18,-300,110]];
const WAVE = 196, DAMP = 700, BACK = 500; // how fast an opening runs along the slit, LED a second squared, how it dies, and what draws it shut, 1024 to one
const WIDE = 7;
const HOLD = 90, STILL = 9; // how hard a knot in the field is held while it grows
const REACH = 52, EASE = 14; // LEDs a line goes at K1 in the middle, for 256
const BURST = 200, SPAN = 36, TAPS = 16; // how long a tap pulls, how narrow, how far, LEDs
const BLOW = 7, OVER = 5, SMEAR = 4; // how fast the wind goes along, how much faster where it blows, and how it smears
const GUST = [2, 24];
const HOME = 42; // where the lamp ends
const LEAN = 31; // 256 to one
const LAMP = [255, 250, 236], CUT = [3.2, 1.0, 0.85], GLOW = [255, 236, 216], LIT = [1.9, 0.42, 0.2];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, clock: 0, tap: 9999,
    b: new Int32Array(N), v: new Int32Array(N), d: new Int32Array(N), e: new Int32Array(N), u: new Int32Array(N), uv: new Int32Array(N),
    knot: [0, 1].map((i) => ({ x: 0, w: 0, grow: 0, rate: 0, way: i ? -1 : 1, held: 1 })), edge: HOME * 65536, push: 0,
    bell: new Int32Array(1024), roots: new Int32Array(1024), prof: new Int32Array(1024), tau: new Int32Array(H), cut: new Uint8Array(512 * 3), lit: new Uint8Array(512 * 3), side: new Int32Array(256),
  };
  for (let i = 0; i < 1024; i++) for (let b = 512; b; b >>= 1) if ((s.roots[i] + b) * (s.roots[i] + b) <= i * 1024) s.roots[i] += b;
  for (let i = 0; i < 1024; i++) s.bell[i] = Math.round(4096 * Math.exp(-((i / 256) ** 2)));
  for (let i = 0; i < 512; i++) for (let c = 0; c < 3; c++) { const T = i / 96; s.cut[i * 3 + c] = Math.round(LAMP[c] * Math.exp(-T * CUT[c])); s.lit[i * 3 + c] = Math.round(GLOW[c] * (1 - Math.exp(-(T ** 1.3) * LIT[c]))); }
  for (let i = 0; i < 256; i++) s.side[i] = Math.round(256 / (1 + Math.exp((i - 128) / 16 / 1.7)));
  s.clock = deal(s, 32768) * 256;
  for (let i = 0; i < 2; i++) place(s, i), s.knot[i].grow = i ? 20000 : 48000;
  for (let i = 0; i < 500; i++) step(s, STEP);
}
const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const turn = (s, rate) => Math.floor((s.clock * rate) / 1024) & 65535; // rate: 65536 to a turn a second
function place(s, i) { // where a knot comes next, away from the other
  const a = s.knot[i], o = s.knot[1 - i];
  for (let z = 0; z < 8; z++) { a.x = (OUT + 2 + deal(s, 60)) * 256; if (mag(a.x - o.x) > 22 * 256) break; }
  a.w = WIDE + deal(s, 7), a.rate = 9500 + deal(s, 9000), a.grow = 0, a.held = 1;
  if (deal(s, 10) < 7) a.way = -a.way;
}
function run(b, v, h, n) { // an opening goes both ways along the slit
  for (let x = 1; x < n - 1; x++) v[x] += (((((b[x - 1] + b[x + 1] - 2 * b[x]) * WAVE) >> 10) * h) - ((((v[x] >> 4) * DAMP) >> 10) * h >> 6) - ((((b[x] >> 4) * BACK) >> 10) * h >> 6));
  for (let x = 1; x < n - 1; x++) b[x] += (v[x] * h) >> 10;
  b[0] += ((b[1] - b[0]) * 14 * h) >> 10, b[n - 1] += ((b[n - 2] - b[n - 1]) * 14 * h) >> 10;
}
function step(s, h) {
  const { b, v, d, e, u, uv, knot, bell } = s;
  s.clock = (s.clock + h) & 0x7fffffff;
  for (let i = 0; i < 2; i++) {
    const a = knot[i];
    a.grow += (a.rate * h) >> 10;
    if (a.held) {
      if (a.grow > 65536) { a.held = 0, a.grow = 0, s.push += a.way * 13 * 65536; continue; }
      const g = a.grow >> 4, to = ((g * g) >> 12) * (8192 - g) >> 12; // 4096 to one, slow, then fast
      for (let x = 1; x < N - 1; x++) {
        const q = mag(x * 256 - a.x) / a.w | 0;
        if (q >= 700) continue;
        const f = bell[q], want = a.way * ((to * f) >> 8);
        v[x] += ((((want - b[x]) >> 4) * HOLD >> 6) * f >> 12) * h - ((((v[x] >> 4) * STILL >> 6) * f >> 12) * h);
      }
    } else if (a.grow > 15000) place(s, i);
  }
  run(b, v, h, N);
  if (s.tap < BURST) { for (let x = 1; x < N - 1; x++) { const f = bell[min(1023, mag(x - N / 2) * SPAN)]; uv[x] += ((((((f << 4) - u[x]) >> 4) * 400 >> 6) * f >> 12) * h) - ((((uv[x] >> 4) * 26 >> 6) * f >> 12) * h); } s.tap += h; }
  run(u, uv, h, N);
  // the wind, whose crests go faster than its hollows
  const src = (sine(turn(s, 15000) + (sine(turn(s, 3700)) >> 0)) * 9 + sine(turn(s, 9300) + 20000) * 7) >> 2;
  d[N - 1] = src;
  for (let x = 0; x < N - 1; x++) { const by = BLOW * 256 + ((d[x] * OVER) >> 8), more = d[x + 1] - d[x], l = d[max(0, x - 1)] + d[x + 1] - 2 * d[x]; e[x] = d[x] + ((((more >> 2) * by >> 6) * h) >> 10) + ((l * SMEAR * h) >> 10); }
  for (let x = 0; x < N - 1; x++) d[x] = e[x];
  s.push += (((HOME * 65536 - s.edge) >> 10) * h) - ((s.push >> 10) * h);
  s.edge += (s.push >> 10) * h;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor((clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) - LOW[i]) / (TOP[i] - LOW[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 0;
  let n = t;
  for (let i = div(n + STEP - 1, STEP); i > 0; i--) { const h = div(n, i); n -= h, step(s, h); }
}

export function draw(display, params) {
  const s = params.st, { b, u, d, bell, prof, tau, roots, cut, lit, side } = s, k = Array.from(s.k, (v) => v / 65536);
  const split = k[0] * (REACH - k[0] * EASE), core = 0.62 + k[1] * 0.64 + k[1] * k[1] * 1.12, wing = 0.003 + 0.29 * Math.pow(k[1], 3.3), gust = mix2(GUST[0], GUST[1], k[3]);
  let far = 0;
  for (let i = 0; i < 1024; i++) { const y = i / 16, q = (y / core) * 0.9 * 256; prof[i] = Math.round(96 * (1.25 * (q < 1024 ? bell[q | 0] / 4096 : 0) + (wing * 18) / (9 + y * y))); if (prof[i] * 560 / 256 >= 1) far = i; }
  const at = k[2] < 0.5 ? mix2(90, s.edge / 65536, k[2] * 2) : mix2(s.edge / 65536, -32, k[2] * 2 - 1);
  const where = (x, m) => ((b[x] * split) / 65536 + (u[x] * TAPS) / 65536) * m + (d[x] * gust) / 65536;
  for (let x = 0; x < W; x++) {
    tau.fill(0);
    for (const [y0, m, q] of LINES) {
      const c = x + OUT, y = Math.round((y0 + where(c, m / 256)) * 16), sl = (where(c + 1, m / 256) - where(c - 1, m / 256)) / 2, wide = Math.min(10, Math.sqrt(1 + sl * sl)), r = min(far * wide, 44 * 16), inv = Math.round(1024 / wide);
      for (let j = max(0, Math.ceil((y - r) / 16)), z = min(H - 1, Math.floor((y + r) / 16)); j <= z; j++) tau[j] += (prof[(mag(j * 16 - y) * inv) >> 10] * q) >> 8;
    }
    for (let y = 0; y < H; y++) {
      const e = side[clip(Math.round((x - at + ((y - 64) * LEAN) / 256) * 16) + 128, 0, 255)], i = min(511, tau[y]) * 3, f = 256 - e;
      display.setPixel(x, y, (cut[i] * e + lit[i] * f) >> 8, (cut[i + 1] * e + lit[i + 1] * f) >> 8, (cut[i + 2] * e + lit[i + 2] * f) >> 8);
    }
  }
}
const mix2 = (a, b, t) => a + (b - a) * t;
