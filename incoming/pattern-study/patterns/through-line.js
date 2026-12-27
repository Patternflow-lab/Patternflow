// ===== Patternflow pattern =====
// Title:   Through Line
// Family:  light
// Fabric:  thread
// Idea:    One warm thread runs across the dark in front of a few broad blue bands. The bands come out of a point beyond the edge of the panel and bend as they pass, and the thread is hot and thick in one place and thins to an ember at its ends. All of it keeps turning, slowly, and the thread never leaves.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The band under Inigo Quilez's domain warping, a row of stripes read through a field that has been pushed about, here through the angle round a point off the panel, with a distance field in front of it for the thread. Pattern round 728
// Round:   728
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Bands=1..3, Width=-1..1, Hue=0..1
// Buttons: K1 tap sweeps it round: thread and bands swing through twelve seconds of turning in two or three and settle on another crossing.
// Knob 1: Bend. How far everything bends, from straight beams and a straight thread to hooks and a winding one.
// Knob 2: Bands. How many bands there are, from a single one to a row of them.
// Knob 3: Width. How wide the bands are, from narrow strokes with the dark between them to broad ones that nearly touch.
// Knob 4: Hue. The two colours, which move together: blue with amber, violet with gold, plum with lemon, rose with mint, and at the far end fire with ice.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333; // a tick is in microseconds, 30 a second
const CELL = 4, GX = W / CELL + 1, GY = H / CELL + 1; // what is slow to work out is worked out every four LEDs
const MANY = 16, FINE = 512, LONG = MANY * FINE; // how many bands there are before the same ones come again, and how many places there are from one to the next
const REACH = 256; // how far the thread's shadow reaches, 16ths of an LED
const BANDS = [ // what a band looks like from its edge to its brightest line, for five hues
  [0x000000, 0x11215c, 0x2061a1, 0x44b1c2, 0xb1ece2], // blue
  [0x000000, 0x22105a, 0x5336a7, 0x8772d0, 0xcdbeea], // violet
  [0x000000, 0x371351, 0x8e3387, 0xc75791, 0xe6a9bd], // plum
  [0x000000, 0x411226, 0x9b2e4c, 0xcf5e6d, 0xe6b19d], // rose
  [0x000000, 0x480f11, 0xac3526, 0xd06b3d, 0xeac383], // fire
];
const THREAD = [ // and the thread that goes with each
  [0x000000, 0x561a10, 0xb8642e, 0xe5b46f, 0xf6e8bb], // amber
  [0x000000, 0x562b14, 0xc18637, 0xeccf71, 0xf9f2c3], // gold
  [0x000000, 0x4f3616, 0xc0993b, 0xf0dd7f, 0xfbf6d4], // lemon
  [0x000000, 0x15463c, 0x399c88, 0x91e0c7, 0xe8fbf2], // mint
  [0x000000, 0x13274f, 0x3070ab, 0x67bbdd, 0xdbf4f8], // ice
];
const FLOW = [2273792, 1552128, 1259264, 1040896, 1426432, 6819072, 4623360, 1662976]; // how fast each goes, 4294967296ths of a turn in a tick: the point the bands come from round the panel, its sway, the thread's sway, the row of bands along itself, the thread from side to side, the light across, the light up and down, the bends
const LOW = [-256, 256, -256, 0]; // where the knobs begin, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(4096); // Q12, Bhaskara's rational sine
for (let i = 0; i < 2048; i++) { const v = i * (2048 - i), q = Math.floor((v * 65536) / (20971520 - 4 * v)); SIN[i] = q, SIN[i + 2048] = -q; }
const sin = (a) => SIN[a & 4095];
const wave = (w) => { const i = w >>> 20, a = SIN[i]; return a + (((SIN[(i + 1) & 4095] - a) * ((w >>> 12) & 255)) >> 8); }; // the sine of so many 4294967296ths of a turn, between the places of the table
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const BELL = new Uint8Array(129); // a soft light, from its middle out
for (let i = 0; i <= 128; i++) { const q = 16384 - i * i, h = (q * q) >>> 14; BELL[i] = Math.min(255, (h * h) >>> 20); }
const LINE = new Uint16Array(REACH), OVER = new Uint16Array(REACH); // across the thread, from its middle out: how bright it is, 1023 at most, and how much of a band behind it is left, 256ths
for (let i = 0; i < REACH; i++) {
  const u = Math.min(256, Math.floor((i * 256) / 46)), m = 256 - ((u * u) >> 8), v = REACH - i;
  LINE[i] = Math.min(1023, (m * m) >> 6), OVER[i] = ((256 - ((v * v) >> 10)) * (256 - ((m * (m + 256)) >> 9))) >> 8;
}
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), way: new Uint32Array(8), push: 0, swing: 0, hue: -1000, wide: -1000, row: new Uint16Array(LONG), band: ints(GX * GY), line: ints(GX * GY), lx: ints(W), ly: ints(H), hx: ints(W), hy: ints(H), one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The row of bands laid out straight: how bright it is at each place, 1023 at most. Every band has a width of its own, and its brightest line lies a little to one side.
function lay(row, wide) {
  row.fill(0);
  for (let i = 0; i < MANY; i++) {
    const h = hash(11 + i), half = ((100 + ((60 * (h & 255)) >> 8)) * wide) >> 8, mid = i * FINE + ((((h >>> 8) & 255) - 128) * 102 >> 8);
    const top = (half * 287) >> 10, near = Math.floor(16777216 / (half - top)), far = Math.floor(16777216 / (half + top));
    for (let j = -half; j <= half; j++) {
      const d = j + top, q = Math.min(4096, (Math.abs(d) * (d < 0 ? near : far)) >> 12), m = 4096 - ((q * q) >> 12), l = Math.min(1023, (m * (3277 + ((m * 819) >> 12))) >> 14), at = (mid + j) & (LONG - 1);
      if (l > row[at]) row[at] = l;
    }
  }
}
// The colours of 1024 levels of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const n = i >> 8, f = i & 255;
    let c = 0;
    for (let b = 16; b >= 0; b -= 8) c = (c << 8) | mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
    C[i] = c;
  }
}
function step(s) {
  const { k, way } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  s.push -= (s.push + 15) >> 4, s.swing += (s.push - s.swing) >> 2; // a tap
  for (let i = 0; i < 8; i++) way[i] += (FLOW[i] >> 8) * (256 + s.swing);
}
// Where everything is, at each corner of the grid. Places are in 16ths of an LED.
function place(s) {
  const { k, way, band, line } = s, bend = k[0] < 0 ? mix(-96, -256, -k[0]) : mix(-96, 256, k[0]), many = k[1], turn = way[7] >>> 20;
  const wide = ((k[2] < 0 ? mix(256, 116, -k[2]) : mix(256, 400, k[2])) * (many < 512 ? mix(128, 256, many - 256) : 256)) >> 8; // of the room each band has, and with fewer of them there is more room, not more band
  if (s.wide !== wide) s.wide = wide, lay(s.row, wide);
  const out = bend < 0 ? mix(330, 1000, -bend) : mix(330, 300, bend); // how far off the point is that the bands come from, 256ths: further for straighter ones
  const hook = bend < 0 ? Math.floor(((53 + ((bend * 53) >> 8)) * 330) / out) : 53 + ((bend * 40) >> 8), loose = 256 + (bend < 0 ? bend : (bend * 190) >> 8), wind = 256 + (Math.max(0, bend) * 130 >> 8); // how far they turn on the way, how much they wander, and how often
  const per = (((3277 * (many < 512 ? mix(132, 270, many - 256) : mix(270, 640, many - 512))) >> 8) * Math.max(170, ((out * 268) >> 8) - ((bend * (bend < 0 ? 260 : 140)) >> 8))) >> 8; // bands to a radian, 4096ths, so that about as many are seen when they are straight as when they are hooked
  const a = (way[0] + wave(way[1]) * 58368) | 0, b = (a + 1789569707 + wave(way[2]) * 87381) | 0;
  const px = 512 + ((((wave(a + 1073741824) * 800) >> 12) * out) >> 8), py = 1024 + ((((wave(a) * 1472) >> 12) * out) >> 8);
  let cx = 512 - px, cy = 1024 - py, d = root(cx * cx + cy * cy);
  const ux = Math.trunc((cx * 4096) / d), uy = Math.trunc((cy * 4096) / d), at = (way[3] >>> 16) + ((Math.floor((d * 256) / out) * 7) >> 1), wa = turn, wb = turn * 2 + 700, warp = (1600 * loose) >> 8, mid = d; // angles are read from the line through the middle of the panel, so that the cut in them points away from it
  const far = bend < 0 ? Math.floor(65536 / (256 + ((bend * 192) >> 8))) : 256, qx = 512 + ((((wave(b + 1073741824) * 1200) >> 12) * far) >> 8), qy = 1024 + ((((wave(b) * 1760) >> 12) * far) >> 8); // the thread is an arc round a point of its own
  cx = 512 - qx, cy = 1024 - qy, d = root(cx * cx + cy * cy);
  const off = (wave(way[4]) * Math.floor((Math.abs(cx) * 200 + Math.abs(cy) * 460) / d)) >> 12, rad = (d + off) * 4, sway = Math.min(loose, 264) * 3, slope = (sway * wind >> 8) * 201 >> 9, wc = turn + 1900, wd = turn * 2 + 3100;
  for (let j = 0, n = 0; j < GY; j++) for (let i = 0; i < GX; i++, n++) {
    let x = i * 64 - px, y = j * 64 - py;
    const f = (x * ux + y * uy) >> 12, g = (y * ux - x * uy) >> 12, m = Math.abs(f), o = Math.abs(g), z = Math.floor((Math.min(m, o) * 4096) / Math.max(m, o, 1));
    let e = (z * (3217 + (((4096 - z) * (1002 + ((z * 272) >> 12))) >> 12))) >> 12; // the angle, 4096ths of a radian
    if (o > m) e = 6434 - e;
    if (f < 0) e = 12868 - e;
    if (g < 0) e = -e;
    e += (((root(x * x + y * y) - mid) * hook) >> 4) + (((sin((((i - 8) * 78 + (j - 16) * 47) * wind >> 8) + wa) + sin((((j - 16) * 88 - (i - 8) * 44) * wind >> 8) + wb)) * warp) >> 13);
    band[n] = (((e * per) >> 12) + at) & 65535; // 4096 from one band to the next
    // How far it is from the thread, 64ths of an LED: from the arc, pushed about, and over how steeply that changes here, or the thread would swell where it winds.
    x = (i * 64 - qx) * 2, y = (j * 64 - qy) * 2;
    const r = root(x * x + y * y), s1 = (((i - 8) * 96 + (j - 16) * 108) * wind >> 8) + wc, s2 = (((j - 16) * 124 - (i - 8) * 70) * wind >> 8) + wd, c1 = (sin(s1 + 1024) * slope) >> 10, c2 = (sin(s2 + 1024) * slope) >> 10;
    const sx = Math.abs(Math.trunc((x * 4096) / r) + ((c1 * 96 - c2 * 70) >> 7)), sy = Math.abs(Math.trunc((y * 4096) / r) + ((c1 * 108 + c2 * 124) >> 7)), steep = Math.max(1400, (Math.max(sx, sy) * 983 + Math.min(sx, sy) * 407) >> 10);
    line[n] = Math.trunc(((r * 2 - rad + (((sin(s1) + sin(s2)) * sway) >> 13)) * 4096) / steep);
  }
  const lx = 512 + ((wave(way[5]) * 320) >> 12), ly = 1024 + ((wave(way[6]) * 640) >> 12), dx = lx - qx, dy = ly - qy, dl = root(dx * dx + dy * dy); // where the light is, and the place on the thread nearest to it, which is where the thread is hot
  const hx = qx + Math.trunc((dx * (d + off)) / dl), hy = qy + Math.trunc((dy * (d + off)) / dl);
  for (let x = 0; x < W; x++) s.lx[x] = BELL[Math.min(128, (Math.abs(x * 16 - lx) * 96) >> 10)], s.hx[x] = BELL[Math.min(128, (Math.abs(x * 16 - hx) * 100) >> 10)];
  for (let y = 0; y < H; y++) s.ly[y] = BELL[Math.min(128, (Math.abs(y * 16 - ly) * 66) >> 10)], s.hy[y] = BELL[Math.min(128, (Math.abs(y * 16 - hy) * 74) >> 10)];
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], i === 1 ? 768 : 256);
  let moved = s.first;
  if (s.first) {
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.first = 0, s.k.set(s.want);
    for (let i = 0; i < 8; i++) s.way[i] = hash(seed + i);
    s.way[0] = (s.way[0] >>> 5) + 2885681152, s.way[4] &= 0x80000000; // it opens with the bands coming in from the upper left, and the thread through the middle
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 6000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s), moved = 1;
  if (moved) place(s);
}
export function draw(display, params) {
  const s = params.st, { k, row, band, line, one, two } = s;
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const t = Math.min(1023, k[3] * 4), c = t >> 8;
    ramp(one, BANDS[c], BANDS[c + 1], t & 255), ramp(two, THREAD[c], THREAD[c + 1], t & 255);
  }
  for (let y = 0; y < H; y++) {
    const f = y & 3, ly = s.ly[y], hy = s.hy[y];
    for (let i = 0, n = (y >> 2) * GX, x = 0; i < GX - 1; i++, n++) {
      // Both fields from the four corners of the cell. The bands' runs round at sixteen of them, so the way from one corner to the next is the short one.
      const p = band[n], d = ((band[n + GX] - p) << 16) >> 16, q = line[n + GX] - line[n];
      let a = p * 16 + d * f * 4, b = line[n] * 16 + q * f * 4;
      const da = (((band[n + 1] - p) << 16) >> 16) * (4 - f) + ((((band[n + GX + 1] - p) << 16) >> 16) - d) * f, db = (line[n + 1] - line[n]) * (4 - f) + (line[n + GX + 1] - line[n + GX]) * f;
      for (let e = 0; e < CELL; e++, x++, a += da, b += db) {
        const m = row[(a >> 7) & (LONG - 1)];
        let r = Math.abs(b) >> 6, c = 0;
        if (m) {
          const l = (m * (44 + ((s.lx[x] * ly * 150) >> 16))) >> 8;
          c = one[r < REACH ? (l * OVER[r]) >> 8 : l];
        }
        if (r < 64) { // on the thread, which is thicker where it is hot
          const hot = (s.hx[x] * hy) >> 8;
          r = (r * (400 - ((hot * 200) >> 8))) >> 8;
          const t = two[(LINE[r] * (80 + ((hot * 175) >> 8))) >> 8], u = c + t, up = (u ^ c ^ t) & 0x1010100; // a colour that has run over stays full
          c = up ? (u - up) | (up - (up >> 8)) : u;
        }
        if (c & 0xf0f0f0) display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255); // under 16 the panel shows nothing
      }
    }
  }
}
