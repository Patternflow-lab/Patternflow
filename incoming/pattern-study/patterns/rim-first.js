// ===== Patternflow pattern =====
// Title:   Rim First
// Family:  windspinner
// Idea:    A flat plate is cut into rings that each hang by a twist of wire inside the next, so wind that takes hold of the rim turns the rim first and every ring further in a little later, and what was one picture opens into a spiral that runs in to the middle, comes back out, and lies down flat again when the air is still.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 667
// Round:   667
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Plates=1..5, Twist=-1..1, Wind=-1..1
//
// Knob 1: Cut. The line the plate is cut along: a diamond at -1, then a leaf, an oval at 0, a drop, and three beads at 1.
// Knob 2: Plates. How many hang there: one the height of the panel, two or three under one another, then four and six side by side.
// Knob 3: Twist. How the rings hang when the air is still: flat at 0, and each a step further round than the one outside it, to the left or to the right.
// Knob 4: Wind. From a breath that takes a plate round once in a long while to gusts that wind the middle more than a whole turn behind the rim.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const M = 32; // corners down one side of an outline
const EYE = 150 * 256; // how far off the eye is, 256ths of a LED
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
// the outlines: half the width of the plate at 33 heights, -cos(pi j / 32) down it, 4096 the widest
const CUTS = [
  [0, 20, 79, 176, 312, 484, 690, 930, 1200, 1498, 1820, 2165, 2529, 2907, 3297, 3695, 4096, 3695, 3297, 2907, 2529, 2165, 1820, 1498, 1200, 930, 690, 484, 312, 176, 79, 20, 0],
  [0, 63, 242, 516, 857, 1237, 1637, 2037, 2423, 2785, 3115, 3404, 3648, 3841, 3982, 4067, 4096, 4067, 3982, 3841, 3648, 3404, 3115, 2785, 2423, 2037, 1637, 1237, 857, 516, 242, 63, 0],
  [0, 401, 799, 1189, 1567, 1931, 2276, 2598, 2896, 3166, 3406, 3612, 3784, 3920, 4017, 4076, 4096, 4076, 4017, 3920, 3784, 3612, 3406, 3166, 2896, 2598, 2276, 1931, 1567, 1189, 799, 401, 0],
  [0, 34, 111, 220, 357, 519, 702, 904, 1123, 1356, 1600, 1854, 2115, 2380, 2646, 2909, 3164, 3405, 3625, 3814, 3964, 4061, 4096, 4057, 3934, 3722, 3416, 3018, 2534, 1974, 1352, 687, 0],
  [0, 129, 260, 413, 633, 984, 1515, 2191, 2826, 3117, 2827, 2057, 1348, 1362, 2290, 3526, 4096, 3526, 2290, 1362, 1348, 2057, 2827, 3117, 2826, 2191, 1515, 984, 633, 413, 260, 129, 0],
];
// how the plates hang: across, down, rings in each
const LAYS = [[1, 1, 8], [1, 2, 8], [1, 3, 6], [2, 2, 5], [2, 3, 5]];
const HUES = 64, LIGHTS = 64;
// The colours the metal goes through, four at a time: rim to middle on the one face, then on the other, what each goes to
// out of the light, and the evening behind it: above, below, and its glow
const TINTS = [
  [0xffc83c, 0xff5a28, 0xdc1e64, 0x5a28c8, 0x96f5e1, 0x28d2c8, 0x1478e6, 0x3228a0, 0x780a5a, 0x1e149b, 0x0c1038, 0x32103c, 0x5a2878],
  [0xffa0c8, 0xf03c96, 0x9628d2, 0x3c28be, 0xfae65a, 0x78d23c, 0x149678, 0x0a508c, 0x46148c, 0x0a3264, 0x061e34, 0x0c2850, 0x146e82],
  [0xfff082, 0xf5a01e, 0xe63c1e, 0x96144b, 0xc8a0ff, 0x7850f0, 0x3c32c8, 0x141e82, 0x6e0a32, 0x28147d, 0x1e0a32, 0x3c0f28, 0x78325a],
  [0xb4fa78, 0x32d28c, 0x0a8cb4, 0x283cbe, 0xffbe50, 0xff6e3c, 0xdc2878, 0x7828aa, 0x0a3c82, 0x6e0a50, 0x0a1432, 0x1e1446, 0x32508c],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const GAP = 230; // the width of the cut between two rings
const HOLD = 2400, FADE = 1024; // ticks a set of colours stays, and takes to give way to the next
const tint = (s, i) => {
  const q = s.t % (HOLD + FADE), n = tdiv(s.t, HOLD + FADE);
  return mix(TINTS[n & 3][i], TINTS[(n + 1) & 3][i], clip(q - HOLD, 0, FADE) >> 2);
};
// one row of the ramp: a hue from its shade through itself to the white of the lamp in it
function shades(s, h) {
  const face = h >> 5, u = (h & 31) * 24, i = face * 4 + (u >> 8); // 0 to 744 over the three steps
  const c = mix(tint(s, i), tint(s, i + 1), u & 255), dark = mix(c, tint(s, 8 + face), 150);
  for (let l = 0; l < LIGHTS; l++) {
    const up = l - 40;
    s.ramp[h * LIGHTS + l] = up < 0 ? mix(mix(0, dark, Math.min(110 + l * 5, 256)), c, tdiv(l * l * 256, 1600)) : mix(c, 0xffffff, tdiv(up * up * 256, 529));
  }
}
function newState() {
  return { rs: 1, acc: 0, t: 0, init: false, k1: 0, k3: 0, k4: 0, lay: 1, np: 2, nr: 8, a: new Int32Array(48), v: new Int32Array(48), wind: new Int32Array(6), want: 0, dir: 1, blow: 0, wait: 60, cut: new Int32Array(M + 1), ramp: new Uint32Array(HUES * LIGHTS) };
}
function tick(s) {
  shades(s, ++s.t & 63); // the colours drift too slowly to be worth more than one row a tick
  const n = s.nr, k4 = s.k4 + 256; // 0..512
  if (--s.wait <= 0) {
    s.blow ^= 1;
    if (s.blow) {
      if (rnd(s, 100) < 30) s.dir = -s.dir;
      const full = 40000 + k4 * 570; // 16.7 million to the turn, a tick
      s.want = s.dir * (tdiv(full, 100) * (70 + rnd(s, 60)));
      s.wait = 190 + rnd(s, 190);
    } else {
      s.want = 0;
      s.wait = 200 - (k4 >> 2) + rnd(s, 110);
    }
  }
  s.wind[0] += (s.want - s.wind[0]) >> 5;
  for (let p = 1; p < s.np; p++) s.wind[p] += (s.wind[p - 1] - s.wind[p]) >> (s.np < 3 ? 6 : 5); // it comes down the panel, not everywhere at once
  const stiff = tdiv(n * n * 86, 128), step = s.k3 * 6000; // the wire between two rings, and what it is set to
  for (let p = 0; p < s.np; p++) {
    const o = p * 8, w = p & 1 ? -s.wind[p] : s.wind[p];
    const calm = clip(256 - (iabs(w) >> 8), 0, 256);
    for (let k = 0; k < n; k++) {
      const i = o + k;
      let f = 0;
      if (k) f += s.a[i - 1] - s.a[i] + step;
      if (k < n - 1) f += s.a[i + 1] - s.a[i] - step;
      let v = s.v[i] + (((f >> 8) * stiff) >> 4);
      if (!k) {
        v += ((w - v) >> 8) * 40;
        // flat to us is where it rests, and edge on is where it can't stay
        const g = SIN[(s.a[i] >> 13) & 1023] - (SIN[(s.a[i] >> 12) & 1023] >> 2);
        v -= ((((g * 705) >> 14) * calm) >> 8) * n;
      }
      s.v[i] = v - (((v >> 4) * 90) >> 8);
    }
    for (let k = 0; k < n; k++) s.a[o + k] += s.v[o + k];
    const far = s.a[o] >> 28; // whole turns that would run out of room
    if (far > 0 || far < -1) for (let k = 0; k < n; k++) s.a[o + k] -= far * (1 << 28);
  }
}
// other plates, other rings: each new one starts as one that was there hangs
function hang(s, lay) {
  const op = s.np, or = s.nr;
  s.lay = lay;
  s.np = LAYS[lay][0] * LAYS[lay][1];
  s.nr = LAYS[lay][2];
  for (let p = 0; p < s.np; p++) {
    const q = p % op, sg = (p ^ q) & 1 ? -1 : 1;
    s.wind[p] = s.wind[q];
    for (let k = 0; k < s.nr; k++) {
      const i = q * 8 + Math.min(k, or - 1);
      s.a[p * 8 + k] = s.a[i] * sg;
      s.v[p * 8 + k] = s.v[i] * sg;
    }
  }
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  const lay = clip(Math.floor(kv[1] + 0.5), 1, 5) - 1;
  if (!s.init) s.rs = rnd32() >>> 0 || 1;
  if (lay !== s.lay) hang(s, lay);
  if (!s.init) {
    for (let h = 0; h < HUES; h++) shades(s, h);
    s.wait = 1;
    s.init = true;
    for (let i = 0; i < 700; i++) tick(s);
    while (!s.blow) tick(s);
    for (let i = 0; i < 75; i++) tick(s);
  }
  // the outline, between the two nearest
  const c = (s.k1 + 256) * 2, i = Math.min(c >> 8, 3), f = c - i * 256;
  for (let j = 0; j <= M; j++) s.cut[j] = (CUTS[i][j] * (256 - f) + CUTS[i + 1][j] * f) >> 8;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const HH = H * 2; // an outline is taken twice in a row of LEDs, so what runs level is as smooth as what stands up
const XO = new Int32Array(HH), XI = new Int32Array(HH);
const GLINT = new Int32Array(128);
for (let i = 0; i < 128; i++) GLINT[i] = tdiv(27 * 220, 220 + i * i);
// one side of an outline a by b, turned (c, si): where it crosses each half row, into X, and cx where it doesn't
function trace(X, cut, a, b, sd, c, si, cx, cy) {
  let x0 = 0, y0 = 0;
  X.fill(cx);
  for (let j = 0; j <= M; j++) {
    const x = ((a * cut[j]) >> 12) * sd, y = (b * -SIN[(j * 16 + 256) & 1023]) >> 14;
    const m = tdiv(EYE * 4096, EYE - ((x * si) >> 14));
    const x1 = cx + ((((x * c) >> 14) * m) >> 12), y1 = cy + ((y * m) >> 12);
    if (j && y1 > y0) {
      const sl = tdiv((x1 - x0) * 256, y1 - y0);
      for (let r = Math.max((y0 + 63) >> 7, 0); r < HH && r * 128 + 64 < y1; r++) X[r] = x0 + (((r * 128 + 64 - y0) * sl) >> 8);
    }
    x0 = x1;
    y0 = y1;
  }
}
const over = (lo, hi, X) => Math.max(Math.min(hi, X + 256) - Math.max(lo, X), 0);
// a row of LEDs between two lines, from lo to hi in its upper half and from lp to hp in its lower
function fill(buf, y, lo, hi, lp, hp, ramp, hue, l, xh, gl) {
  lo = clip(lo, 0, W * 256);
  hi = clip(hi, 0, W * 256);
  lp = clip(lp, 0, W * 256);
  hp = clip(hp, 0, W * 256);
  const p = y * W, e = (Math.max(hi, hp) + 255) >> 8;
  for (let x = Math.min(lo, lp) >> 8; x < e; x++) {
    const cov = (over(lo, hi, x * 256) + over(lp, hp, x * 256)) >> 1;
    if (!cov) continue;
    const g = iabs(x * 256 + 128 - xh) >> 6, col = ramp[hue * LIGHTS + Math.min(l + (g < 128 ? (GLINT[g] * gl) >> 8 : 0), LIGHTS - 1)];
    buf[p + x] = cov > 254 ? col : mix(buf[p + x], col, cov);
  }
}
function half(s, buf, k, sd, ang, cx, cy, A, B, px, py) {
  const si = SIN[(ang >> 14) & 1023], c = SIN[((ang >> 14) + 256) & 1023], near = sd * si >= 0, front = c >= 0;
  if (k < s.nr - 1) trace(XI, s.cut, A - px + GAP, B - py + GAP, sd, c, si, cx, cy);
  else XI.fill(cx);
  trace(XO, s.cut, A, B, sd, c, si, cx, cy);
  // the lamp hangs up to the left. The face turned to us has its light, and its picture where the plate throws it back
  const nx = front ? -si : si, nz = iabs(c);
  const l = 17 + clip((nx * -9 + nz * 25) >> 14, 0, 40);
  const xh = cx + ((nx * 14 + nz * 7) >> 5); // how far this is from throwing it straight at the eye
  const face = front ? 0 : 32, hue = 4 + tdiv(k * 22, s.nr - 1), right = c * sd >= 0;
  // how thick it is: outside the line on the near half, and seen through the cut on the far one
  const edge = (iabs(si) * 330) >> 14, E = near ? XO : XI, e0 = near === right ? 0 : -edge, e1 = e0 + edge, le = near ? 46 : 34;
  const to = Math.min((cy + B + 600) >> 8, H);
  for (let r = Math.max((cy - B - 600) >> 8, 0); r < to; r++) {
    const q = r * 2, a = XO[q], b = XI[q], d = XO[q + 1], e = XI[q + 1];
    const h = face + clip(hue + ((r * 256 + 128 - cy) >> 11), 0, 31);
    fill(buf, r, Math.min(a, b), Math.max(a, b), Math.min(d, e), Math.max(d, e), s.ramp, h, l, xh, 256 - iabs((r - 40) * 3));
    const u = E[q], v = E[q + 1];
    fill(buf, r, u === cx ? 0 : u + e0, u === cx ? 0 : u + e1, v === cx ? 0 : v + e0, v === cx ? 0 : v + e1, s.ramp, h, le, 0, 0);
  }
}
const GX = new Int32Array(W), bell = (d) => tdiv(256 * 500, 500 + d * d);
export function draw(display, params) {
  const s = params.st, buf = params.buf || (params.buf = new Uint32Array(N));
  const gx = 32 + ((22 * SIN[(s.t >> 3) & 1023]) >> 14), gy = 64 + ((40 * SIN[((s.t * 5) >> 6) & 1023]) >> 14), c0 = tint(s, 10), c1 = tint(s, 11), c2 = tint(s, 12);
  for (let x = 0; x < W; x++) GX[x] = bell(x - gx);
  for (let y = 0; y < H; y++) {
    const c = mix(c0, c1, y * 2), g = bell((y - gy) >> 1);
    for (let x = 0; x < W; x++) buf[y * W + x] = mix(c, c2, (GX[x] * g) >> 8);
  }
  const [nx, ny] = LAYS[s.lay], n = s.nr, a = tdiv(W * 128, nx) - 200, b = tdiv(H * 128, ny) - 200;
  const px = tdiv(a * 10, n * 10 + 5), py = tdiv(b * 10, n * 10 + 5);
  for (let p = 0; p < nx * ny; p++) {
    const cx = tdiv(W * 128 * (2 * (p % nx) + 1), nx), cy = tdiv(H * 128 * (2 * tdiv(p, nx) + 1), ny);
    for (let k = 0; k < n; k++) {
      const g = s.a[p * 8 + k];
      half(s, buf, k, SIN[(g >> 14) & 1023] < 0 ? 1 : -1, g, cx, cy, a - k * px, b - k * py, px, py);
    }
    for (let k = n - 1; k >= 0; k--) {
      const g = s.a[p * 8 + k];
      half(s, buf, k, SIN[(g >> 14) & 1023] < 0 ? -1 : 1, g, cx, cy, a - k * px, b - k * py, px, py);
    }
  }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
