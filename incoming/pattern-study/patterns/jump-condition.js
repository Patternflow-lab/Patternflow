// ===== Patternflow pattern =====
// Title:   Jump Condition
// Family:  slosh
// Idea:    Two lights are shut in a tank the size of the panel and the tank is tipped, first one way and then another. The pale one is heavy and falls to the low side. The green one is as much lighter than nothing and climbs to the high side. Light on the move piles up behind a front, a front has a sharp face and a long soft back, and when the tank tips again the two lights go through each other
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 773, sheet 775. What a front has to carry across itself is William Rankine's rule of 1870 and Pierre-Henri Hugoniot's of 1887, the slopes inside a cell are Bram van Leer's of 1979, and the toll at every wall between two cells is Vladimir Rusanov's of 1961
// Round:   775
// ===============================
// @matrix 64x128
// @knobs Weight=-1..2, Twist=0..6, Shelves=0..1, Follow=0..1
// Buttons: K1 tap lets the tank go and pulls the heavy light into the middle, and a second later it bursts
// Knob 1: how heavy the lights are, from a mist that fills the tank to two hard slabs with black between them
// Knob 2: how far the tank is wrung, so that its top tips one way while its foot tips another
// Knob 3: how far the shelves reach in from the sides, from none to a stair the light has to run down
// Knob 4: whether the green light goes against the pale one, stays where it is, or falls with it
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, GW = 32, GH = 64, M = GW * GH, STEP = 33333; // a cell is two LEDs by two, and there are thirty steps a second
const LOW = [-256, 0, 0, 0], HIGH = [512, 1536, 256, 256];
const ONE = 512, FULL = 32767, SOUND = 369, PRESS = 133, TOP = 1024; // the light in a cell when it is spread evenly and the most a cell takes, how fast a ripple goes and that times itself, and how fast light may go, 1024 for an LED in a step
const PULL = [940, 3010, 4700, 6270], UNDER = [83, 160, 160, 160], OVER = [128, 256, 269, 282]; // K1's: how hard the tank pulls, and how far below and above even the picture goes, 64 to a doubling
const WRING = [0, 14600, 29200, 45900, 64700, 87600, 114700]; // K2's, how far round the pull goes from the top of the tank to its foot, 65536 to a turn
const ROOMS = 6;
const PALE = [0, 0, 0, 30, 4, 8, 118, 20, 26, 236, 78, 52, 255, 170, 130, 255, 244, 226], GREEN = [0, 0, 0, 0, 12, 14, 0, 48, 50, 0, 126, 116, 80, 215, 180, 230, 255, 235]; // from no light to the most there is
const { floor, min, max, abs, clz32 } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), bytes = (n) => new Uint8Array(n), gas = () => ({ h: ints(M), u: ints(M), v: ints(M), see: bytes(M) });
  const s = params.st = { sine: ints(256), lg: ints(64), tone: bytes(1024), pale: bytes(768), green: bytes(768), pair: [gas(), gas()], k: ints(4), want: ints(4), toned: 9999, first: 1, us: 0, gx: 0, gy: 0, n: 0, side: 0, up: 65, lean: floor(Math.random() * 4294967296) & 65535, held: 0, len: 0 };
  for (let g = 0; g < 2; g++) { // it opens with the lights already heaped in two corners
    const deep = (i) => { const w = g ? 94 - 2 * (i % GW) - (i >> 6) : 2 * (i % GW) + (i >> 6) + 1; return w * w * w; };
    let all = 0;
    for (let i = 0; i < M; i++) all += deep(i);
    for (let i = 0; i < M; i++) s.pair[g].h[i] = max(8, floor((deep(i) * M * ONE) / all));
  }
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = floor((x * 16772163 - y * 411733) / 16777216);
    y = floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 64; i++) for (let b = 0, z = (64 + i) * 512; b < 6; b++) { // logarithms to the base of two, by squaring
    z = floor((z * z) / 32768), s.lg[i] *= 2;
    if (z >= 65536) z >>= 1, s.lg[i]++;
  }
  for (let i = 0; i < 256; i++) for (let z = 0; z < 3; z++) {
    const at = i * 5, j = (at >> 8) * 3 + z, f = at & 255;
    s.pale[i * 3 + z] = PALE[j] + (((PALE[j + 3] - PALE[j]) * f) >> 8), s.green[i * 3 + z] = GREEN[j] + (((GREEN[j + 3] - GREEN[j]) * f) >> 8);
  }
}
/** How far the light falls or climbs within half a cell, taken from the gentler of its two sides, and level on a crest or in a hollow. */
const slope = (a, b) => (a > 0 && b > 0 ? min(a, b) >> 1 : a < 0 && b < 0 ? -(min(-a, -b) >> 1) : 0);
/** One line of cells from wall to wall, n of them and `st` apart. h is the light, u how fast it goes along the line and v how fast across it. */
function run(h, u, v, o, n, st) {
  let ph = 0, pu = 0, pv = 0, p0 = 0, p1 = 0, p2 = 0, rh = 0, ru = 0, rv = 0; // the cell before, what came into it, and its light at the wall ahead
  let ch = h[o], cu = u[o], cv = v[o], ah = ch, au = -cu, av = cv;
  for (let i = 0; i <= n; i++) {
    let lh = rh, lu = -ru, lv = rv, nh = 0, nu = 0, nv = 0, bh = ch, bu = -cu, bv = cv; // a wall is a mirror
    if (i < n) {
      if (i + 1 < n) { const j = o + (i + 1) * st; bh = h[j], bu = u[j], bv = v[j]; }
      const sh = slope(ch - ah, bh - ch), su = slope(cu - au, bu - cu), sv = slope(cv - av, bv - cv);
      lh = ch - sh, lu = cu - su, lv = cv - sv, nh = ch + sh, nu = cu + su, nv = cv + sv;
      if (!i) rh = lh, ru = -lu, rv = lv;
    }
    const k = max(abs(ru), abs(lu)) + SOUND, ml = rh * ru, mr = lh * lu, f = (ml + mr - k * (lh - rh)) >> 1, a = ml >> 8, b = mr >> 8; // what goes through: the mean of the two sides, less a toll on how much they differ
    const f0 = f >> 11, f1 = ((a * ru + b * lu - k * (b - a)) >> 1) + (rh + lh) * PRESS * 2, f2 = (f >> 8) * (f < 0 ? lv : rv);
    if (i) {
      const j = o + (i - 1) * st, h1 = clip(ph - f0 + p0, 8, FULL), one = floor(1073741824 / h1);
      h[j] = h1, u[j] = clip(floor(((ph * pu - ((f1 - p1) >> 3)) * one) / 1073741824 + 0.5), -TOP, TOP), v[j] = clip(floor(((ph * pv - ((f2 - p2) >> 3)) * one) / 1073741824 + 0.5), -TOP, TOP);
    }
    p0 = f0, p1 = f1, p2 = f2, ph = ch, pu = cu, pv = cv, ah = ch, au = cu, av = cv, rh = nh, ru = nu, rv = nv, ch = bh, cu = bu, cv = bv;
  }
}
const shut = (s, k, x) => (k & 1 ? x < s.len : x >= GW - s.len);
const shelf = (k) => floor((k * GH) / ROOMS);
function step(s) {
  const { k, want, pair } = s;
  for (let i = 0; i < 4; i++) k[i] += clip(want[i] - k[i], -48, 48);
  s.n = (s.n + 1) & 65535, s.side = (s.side + 1) % 234, s.up = (s.up + 1) % 374, s.lean = (s.lean + 33) & 65535;
  if (s.held) s.held--;
  const pull = s.held ? 0 : pick(PULL, k[0] + 256), way = 8192 + (wave(s, s.lean) >> 3), wring = pick(WRING, k[1]), foe = k[3] * 2 - 256;
  const tx = ((s.side < 117 ? 1 : -1) * pull * wave(s, way + 16384)) >> 14, ty = ((s.up < 187 ? 1 : -1) * pull * wave(s, way)) >> 14;
  s.gx += ((tx - s.gx) * 18) >> 8, s.gy += ((ty - s.gy) * 18) >> 8;
  s.len = (k[2] * 27 + 128) >> 8;
  for (let g = 0; g < 2; g++) {
    const { h, u, v } = pair[g], hold = s.held ? (g ? -270 : 354) : 0;
    let all = -M * ONE;
    for (let r = 0, i = 0; r < GH; r++) {
      const a = ((2 * r - 63) * wring) >> 7, c = wave(s, a + 16384), n = wave(s, a), mul = g ? foe : 256;
      const ax = (((s.gx * c - s.gy * n) >> 14) * mul) >> 8, ay = ((((s.gx * n + s.gy * c) >> 14) * mul) >> 8) - (2 * r - 63) * hold;
      for (let x = 0; x < GW; x++, i++) {
        const p = u[i], q = v[i], dice = (x * 37 + r * 91 + s.n * 53) & 255; // rounded down as often as up
        u[i] = clip(p + ((ax - (2 * x - 31) * hold + dice + (((q - p) * 557) >> 8)) >> 8), -TOP, TOP), v[i] = clip(q + ((ay + dice - (((p + q) * 557) >> 8)) >> 8), -TOP, TOP), all += h[i];
      }
    }
    if (abs(all) > M) for (let i = 0; i < M; i++) h[i] = clip(h[i] + (all > 0 ? -1 : 1), 8, FULL); // what rounding has made or lost is put right, a grain to a cell
    for (let r = 0; r < GH; r++) run(h, u, v, r * GW, GW, 1);
    for (let x = 0; x < GW; x++) {
      let from = 0;
      for (let e = 1; e < ROOMS; e++) if (shut(s, e, x)) { const to = shelf(e); run(h, v, u, from * GW + x, to - from, GW), from = to; }
      run(h, v, u, from * GW + x, GH - from, GW);
    }
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], { k, tone, lg } = s;
  for (let i = 0; i < 4; i++) { s.want[i] = clip(floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) k[i] = s.want[i]; }
  if (s.first) for (let i = 0; i < 24; i++) step(s);
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.held = 45;
  s.us += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
  if (k[0] !== s.toned) {
    const under = pick(UNDER, k[0] + 256), over = pick(OVER, k[0] + 256);
    s.toned = k[0];
    for (let i = 0; i < 1024; i++) tone[i] = clip((((i - 576 + under) * 255) / (under + over)) | 0, 0, 255);
  }
  for (const { h, see } of s.pair) for (let i = 0; i < M; i++) { const v = h[i], e = 31 - clz32(v); see[i] = tone[e * 64 + lg[((v << (15 - e)) >> 9) & 63]]; }
}
export function draw(display, params) {
  const s = params.st, a = s.pair[0].see, b = s.pair[1].see, { pale, green } = s;
  for (let y = 0; y < H; y++) {
    const r = y >> 1, to = clip(r + (y & 1 ? 1 : -1), 0, GH - 1);
    let e = 0;
    for (let i = 1; i < ROOMS; i++) if (to !== r && shelf(i) === max(r, to)) e = i;
    const far = (x) => (e && shut(s, e, x) ? r : to) * GW + x; // light does not show through a shelf
    for (let x = 0; x < W; x++) {
      const c = x >> 1, d = clip(c + (x & 1 ? 1 : -1), 0, GW - 1), i = r * GW + c, j = far(c), l = r * GW + d, m = far(d);
      const p = ((9 * a[i] + 3 * a[j] + 3 * a[l] + a[m]) >> 4) * 3, q = ((9 * b[i] + 3 * b[j] + 3 * b[l] + b[m]) >> 4) * 3;
      display.setPixel(x, y, min(255, pale[p] + green[q]), min(255, pale[p + 1] + green[q + 1]), min(255, pale[p + 2] + green[q + 2]));
    }
  }
}
