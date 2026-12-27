// ===== Patternflow pattern =====
// Title:   Light on Its Feet
// Family:  lamphop
// Fabric:  blocks
// Idea:    A field of square blocks at night and one small lamp loose among them. It hops from block to block, and there is no other light, so every hop swings all the shadows round at once. When it drops between tall blocks the whole field goes dark except for the walls round it; when it leaps, the field floods and drains. Each block it lands on is pushed down and cools like an ember for a few seconds, and another one somewhere comes up instead.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 738. One rule came first, as in a playground game: what you land on goes down and something else comes up. The blocks are walked column by column from the near edge to the far one, and each face asks the lamp whether anything stands between them, LED by LED only where a shadow's edge crosses it
// Round:   738
// ===============================
// @matrix 64x128
// @knobs View=-1..1, Leap=0..4, Relief=-1..1, Night=0..1
// Buttons: K1 tap throws the lamp up as high as it goes, and the blocks ripple where it comes down. For two seconds after that it does nothing.
// Knob 1: View. From low down, where the blocks stand in front of each other, to nearly overhead, where they are a floor of squares.
// Knob 2: Leap. From a patter on the spot to leaps half the panel long.
// Knob 3: Relief. From a flat floor with no shadows on it to towers.
// Knob 4: Night. The colour of the dark, of the lamp and of the glow it leaves.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, N = 16, CELLS = N * N, TICK = 8333, S = 21, MID = 8192, Y0 = 72 * 256; // a tick is in microseconds, 120 a second; LEDs to a block; the middle of the field in 1024ths of a block; and where that is on the panel, 256ths of an LED
const CA = 13522, SA = 9251, IX = 116068, IY = 79407, REST = 348; // which way the field is turned, Q14; how far the eye goes between two sides, Q16; and how high the lamp sits on a block
const SETS = [ // the dark on the top and on the two sides of a block, five steps of lamplight from the faintest, the lamp and its halo. Neighbours here are what the Night knob mixes
  0x123c78, 0x081c48, 0x030a1e, 0x4c1060, 0xa01c40, 0xf05020, 0xff9c3c, 0xfff0c4, 0xfffff0, 0xff6a30,
  0x0a4a48, 0x042a2c, 0x011012, 0x3c1458, 0x98186c, 0xf03078, 0xff80a0, 0xffe8e8, 0xfff8f8, 0xff5090,
  0x60143a, 0x360624, 0x14020e, 0x501068, 0x283cb0, 0x1c98f0, 0x78dcf8, 0xf0ffff, 0xffffff, 0x40a8ff,
  0x3a1a74, 0x1c0a48, 0x0c0420, 0x143060, 0x087858, 0x48b830, 0xc0e850, 0xf8ffd0, 0xfcfff0, 0x88e040,
];
const PART = [0, 256, 128, 85, 64, 51, 42, 36, 32], EACH = 10, STOPS = [0, 16, 48, 100, 164, 255]; // where those steps are on the way from dark to light
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const over = (a, b) => Math.trunc(a / b);
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // red and blue at once, then green
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const sine = (i) => { const v = i * (2048 - i); return Math.floor((v * 65536) / (5242880 - v)); }; // Bhaskara's, Q14, half a turn in 2048
const cell = (x, y) => ((y & (N - 1)) * N) | (x & (N - 1));
const ints = (n) => new Int32Array(n);
const NEAR = new Uint16Array(1024), FAR = new Uint16Array(2048), HALO = new Uint8Array(1296), CORE = new Uint16Array(1296), away = new Uint16Array(CELLS); // the light by the square of how far off the lamp is, near it and further away; the lamp itself by the square of how far across the panel; and how far a block is from the one in the middle, 256ths
for (let i = 0; i < 2048; i++) {
  if (i < 1024) { const r = i * 4096 + 2048; NEAR[i] = Math.min(65535, Math.floor((6144 * 2147483648) / (root(r) * (r + 1258291)))); }
  const r = i * 65536 + 32768;
  FAR[i] = Math.min(65535, Math.floor((6144 * 17179869184) / (root(r) * (r + 1258291))));
}
for (let i = 0; i < 1296; i++) { const r = root(i * 16384 + 8192); CORE[i] = clip((((3 * 256 + 128 - r) * 3) >> 2) + 64, 0, 256); HALO[i] = clip(over((4608 - r) * 150, 700 + r), 0, 255); }
for (let i = 0; i < CELLS; i++) { const x = (i & 15) - 8, y = (i >> 4) - 8; away[i] = root((x * x + y * y) * 65536); }
const newState = () => ({ acc: 0, first: 1, seed: 0, count: 0, tone: -1, k: ints(4), want: ints(4), h: ints(CELLS), v: ints(CELLS), t: ints(CELLS), g: ints(CELLS), dull: ints(CELLS), x0: 8, y0: 8, x1: 8, y1: 8, z0: 0, top: 0, up: 0, down: 0, at: 0, air: 0, big: 0, wait: 20, hops: 0, left: 3, rest: 0, ring: -1, rx: 0, ry: 0, lx: 0, ly: 0, lz: 0 });
const rnd = (s) => hash(s.seed + s.count++);
const relief = (s) => 256 + ((s.k[2] * (s.k[2] < 0 ? 256 : 270)) >> 8);
const tall = (s, x, y) => ((s.h[cell(x, y)] >> 6) * relief(s)) >> 8; // 1024ths of a block
const glide = (d) => d >> 4 || (d > 0 ? 1 : 0);
const pitch = (s) => 569 + ((s.k[0] * (s.k[0] < 0 ? 262 : 274)) >> 8); // how far down the eye looks

function go(s, big, more) { // choose the next block and set off for it
  const el = pitch(s), se = sine(el), ce = sine(el + 1024), k = s.k[1], a = rnd(s), base = rnd(s), reach = big ? 768 : k < 256 ? 256 : 256 + (a & 1) * 256;
  let bx = 1, by = 0, best = -1e9;
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x || y) {
    const X = s.x1 + x, Y = s.y1 + y, h = tall(s, X, Y), rx = X * 2 - 15, ry = Y * 2 - 15;
    const sx = Math.abs(((rx * CA + ry * SA) * S) >> 15), d = (ry * CA - rx * SA) >> 5, sy = Math.abs(((((d * se + h * ce) >> 14) * S) >> 10) - 4);
    let q = ((hash(base + x * 7 + y * 131) & 255) * 3 >> 1) - (s.g[cell(X, Y)] >> 5) - Math.abs(away[cell(x + 8, y + 8)] - reach);
    q -= Math.max(0, sx - 21) * 50 + Math.max(0, sy - 42) * 50; // stay on the panel
    q += (clip(tall(s, X - 1, Y) - h, -512, 1024) + clip(tall(s, X, Y + 1) - h, -512, 1024)) >> 3; // it likes a wall behind it to shine on
    for (let m = 1; m < 4; m++) { // and nothing in front of it
      const fx = (X * 1024 + 512 + m * 405) >> 10, fy = (Y * 1024 + 512 - m * 592) >> 10;
      if ((fx !== X || fy !== Y) && (tall(s, fx, fy) - h - 160) * ce > m * 717 * se) q -= 384;
    }
    if (q > best) best = q, bx = x, by = y;
  }
  s.x0 = s.x1, s.y0 = s.y1, s.x1 += bx, s.y1 += by, s.z0 = s.lz;
  const z1 = tall(s, s.x1, s.y1) + REST, far = away[cell(bx + 8, by + 8)];
  let top = Math.max(s.z0, z1) + (big ? 1700 + ((k * 340) >> 8) + more : 154 + ((k * 215) >> 8) + ((far * Math.min(k, 256)) >> 8));
  for (let m = 1; m < 8; m++) top = Math.max(top, tall(s, (s.x0 * 1024 + 512 + bx * m * 128) >> 10, (s.y0 * 1024 + 512 + by * m * 128) >> 10) + 512);
  const fall = 96 - ((k * 56) >> 10); // the further it leaps, the longer it hangs
  s.top = top, s.up = root(over((top - s.z0) * 64, fall)) + 1, s.down = root(over((top - z1) * 64, fall)) + 1, s.at = 0, s.air = 1, s.big = big;
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += glide(s.want[i] - s.k[i]);
  s.rest -= s.rest > 0 ? 1 : 0;
  for (let i = 0; i < CELLS; i++) { // every block is on a spring
    s.v[i] += (((s.t[i] - s.h[i]) * 125) >> 14) - ((s.v[i] * 1092) >> 14), s.h[i] = clip(s.h[i] + s.v[i], 0, 220000);
    if (s.g[i]) s.g[i] = Math.max(0, s.g[i] - ((s.g[i] * 70) >> 14) - 1);
  }
  if (s.ring >= 0) { // and a heavy landing runs out through them
    for (let i = 0; i < CELLS; i++) if (away[i] >= s.ring && away[i] < s.ring + 24 && away[i]) s.v[cell(s.rx + (i & 15) - 8, s.ry + (i >> 4) - 8)] += over(3400 * 256, 256 + ((away[i] * 90) >> 8));
    s.ring = s.ring > 2600 ? -1 : s.ring + 24;
  }
  const j = cell(s.x1, s.y1), floor = tall(s, s.x1, s.y1) + REST;
  if (s.air) {
    const n = s.up + s.down, w = ++s.at - s.up;
    s.lx = s.x0 * 1024 + 512 + over((s.x1 - s.x0) * 1024 * s.at, n), s.ly = s.y0 * 1024 + 512 + over((s.y1 - s.y0) * 1024 * s.at, n);
    s.lz = w < 0 ? s.top - over((s.top - s.z0) * w * w, s.up * s.up) : s.top - over((s.top - floor) * w * w, s.down * s.down);
    if (w >= s.down) { // down it goes, and another comes up
      s.air = 0, s.v[j] -= s.big ? 4900 : 2450, s.g[j] = 16384, s.t[j] = Math.max(0, s.t[j] - 58000);
      if (s.big) s.ring = 0, s.rx = s.x1, s.ry = s.y1;
      const h = rnd(s);
      for (let q = 0; q < 8; q++) { const r = hash(h + q), i = cell(s.x1 + (r & 7) - 3, s.y1 + ((r >>> 4) & 7) - 3); if (i !== j && s.t[i] < 52000) { s.t[i] = 68000 + ((r >>> 8) & 255) * 270; break; } }
      s.hops++, s.wait = --s.left > 0 ? (s.big ? 44 - ((s.k[1] * 28) >> 10) : 7) : 66; // three or four hops and then a rest
    }
  } else {
    s.lz = floor;
    if (--s.wait <= 0) {
      const over2 = s.left <= 0, k = s.k[1];
      if (over2) s.left = 3 + (rnd(s) & 1);
      go(s, k > 640 ? (s.hops & 1 || k > 900 ? 1 : 0) : k > 128 && over2 ? 1 : 0, 0);
    }
  }
  s.lz = Math.max(s.lz, tall(s, s.lx >> 10, s.ly >> 10) + 200);
}
function start(s) {
  for (let i = 0; i < CELLS; i++) { const v = hash(s.seed + i) & 255; s.h[i] = s.t[i] = (v * v * 138) >> 6, s.dull[i] = 256 - (hash(s.seed ^ i) & 3) * 30; }
  s.count = 1000;
  const h = rnd(s), x = 7 + (h & 1), y = 7 + ((h >> 1) & 1); // it opens down in a corner, with a wall on two sides
  const put = (dx, dy, v) => { const i = cell(x + dx, y + dy); s.h[i] = s.t[i] = v; };
  put(0, 0, 9000), put(-1, 0, 92000), put(0, 1, 112000), put(-1, 1, 70000), put(1, 0, 20000), put(0, -1, 5000), put(1, -1, 12000), put(1, 1, 60000);
  s.x0 = s.x1 = x, s.y0 = s.y1 = y, s.lx = x * 1024 + 512, s.ly = y * 1024 + 512, s.lz = tall(s, x, y) + REST, s.g[cell(x, y)] = 16384;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, start(s);
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.rest = 240, s.left = 3, s.x1 = s.lx >> 10, s.y1 = s.ly >> 10, go(s, 1, 1900);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const high = ints(CELLS), glow = ints(CELLS), ramp = new Uint32Array(768), hue = new Uint32Array(EACH); // the blocks as they stand in this frame, what is left of the glow on them, and what the light does to a top and to the two sides
const tops = ints(CELLS), wests = ints(CELLS), souths = ints(CELLS); // whether the whole of a face sees the lamp or none of it does, and which block that was asked for
const lit = ints(H); // how much of the lamp each LED of a face gets, in 256ths of a step, and nothing in the shade
let dull = null, LX = 0, LY = 0, LZ = 0, peak = 0, hx = 0, hy = 0;
function seen(cx, cy, x, y, z, vx, vy, vz) { // walk from here to the lamp over the blocks between. No division: both sides of each test are multiplied out
  const ux = vx < 0 ? -vx : vx, uy = vy < 0 ? -vy : vy, sx = vx < 0 ? -1 : 1, sy = vy < 0 ? -1 : 1;
  const roof = peak - z;
  let ax = vx < 0 ? x - cx * 1024 : cx * 1024 + 1024 - x, ay = vy < 0 ? y - cy * 1024 : cy * 1024 + 1024 - y, a = high[cell(cx, cy)];
  if (ax < 0) ax = 0;
  if (ay < 0) ay = 0;
  let e = ax * uy - ay * ux;
  for (let i = 0; i < 24; i++) {
    let far, all;
    if (e < 0) {
      if (ax >= ux) return true;
      far = ax, all = ux, cx += sx, ax += 1024, e += uy * 1024;
    } else {
      if (ay >= uy) return true;
      far = ay, all = uy, cy += sy, ay += 1024, e -= ux * 1024;
    }
    const b = high[cell(cx, cy)], rise = vz * far;
    if (rise < ((a > b ? a : b) - z - 4) * all) { hx = cx, hy = cy; return false; }
    if (rise > roof * all && vz > 0) return true; // over everything there is
    a = b;
  }
  return true;
}
function whole(x, y, z, ex, ey, ez, cx, cy) { // 1 if all the corners of a face see the lamp, 2 if one block, or two side by side, hide it from all of them, and 0 if it has to be asked LED by LED
  let on = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (let c = 0; c < 4; c++) {
    const X = c & 1 ? x + ex : x, Y = c & 1 ? y + ey : y, a = c & 2 ? ez : 0, u = !ez && c & 2 ? 1008 : 0; // a wall's second pair is higher up, a top's is further along
    const v = seen(cx, cy, X, Y + u, z + a, LX - X, LY - Y - u, LZ - z - a);
    if (c && v !== (on > 0)) return 0;
    if (v) { on = 1; if (ez && c) return 1; } // what hides a wall hides the foot of it first
    else if (!c) x0 = x1 = hx, y0 = y1 = hy;
    else x0 = Math.min(x0, hx), x1 = Math.max(x1, hx), y0 = Math.min(y0, hy), y1 = Math.max(y1, hy);
  }
  return on ? 1 : x1 - x0 + y1 - y0 < 2 ? 2 : 0;
}
export function draw(display, params) {
  const s = params.st, el = pitch(s), se = sine(el), ce = sine(el + 1024), R = relief(s);
  if (s.tone !== s.k[3]) {
    s.tone = s.k[3];
    const t = (Math.max(0, s.k[3] - 20) * 13) >> 2, a = (t >> 8) * EACH;
    for (let i = 0; i < EACH; i++) hue[i] = blend(SETS[a + i], SETS[a + EACH + i], i < 3 ? ((t & 255) * (t & 255)) >> 8 : t & 255); // the dark turns later than the light, or the two would meet in grey
    for (let f = 0; f < 3; f++) for (let i = 0, k = 0; i < 256; i++) { // a side takes the light less well than a top, so the edge between them shows
      const v = (i * (256 - f * 52)) >> 8;
      if (v > STOPS[k + 1]) k++;
      ramp[f * 256 + i] = blend(k ? hue[2 + k] : hue[f], hue[3 + k], over((v - STOPS[k]) * 256, STOPS[k + 1] - STOPS[k]));
    }
  }
  peak = 0;
  for (let i = 0; i < CELLS; i++) high[i] = ((s.h[i] >> 6) * R) >> 8, glow[i] = Math.max((s.g[i] * 120) >> 14, Math.min(8, high[i] >> 8)), peak = Math.max(peak, high[i]);
  dull = s.dull, LX = s.lx, LY = s.ly, LZ = s.lz, tops.fill(0), wests.fill(0), souths.fill(0);
  const up = (d, z) => Y0 - ((((d * se + z * ce) >> 14) * S) >> 2); // where on the panel, 256ths of an LED
  const LD = ((LY - MID) * CA - (LX - MID) * SA) >> 14, px = 32 * 256 + ((((((LX - MID) * CA + (LY - MID) * SA) >> 14)) * S) >> 2), py = up(LD, LZ), deep = LD * ce - LZ * se;
  const kz = over(12483 * 16384, ce), kd = over(12483 * 16384, se), D0 = over(-2731 * 16384 - peak * ce, se) - 8;
  for (let X = 0; X < W; X++) {
    const u = over((X * 2 - 63) * 512, S), x0 = MID + ((u * CA - D0 * SA) >> 14), y0 = MID + ((u * SA + D0 * CA) >> 14), dx = X * 256 + 128 - px, near = dx * dx < 21233664;
    let cx = x0 >> 10, cy = y0 >> 10, tx = ((x0 - cx * 1024) * IX) >> 10, ty = ((cy * 1024 + 1024 - y0) * IY) >> 10, t = 0, side = 1, yb = H * 256, rb = 0, ga = 0;
    const lay = (y, m, c, lo, cov, d, z) => { // one LED, or the part of it this face covers
      if (near) {
        const dy = m - py, r = (dx * dx + dy * dy) >> 14;
        if (r < 1296 && r >= 0 && d * ce - z * se > deep - 3000000) {
          const a = HALO[r], o = hue[9];
          c = (Math.min(255, (c >> 16) + (((o >> 16) * a) >> 8)) << 16) | (Math.min(255, ((c >> 8) & 255) + ((((o >> 8) & 255) * a) >> 8)) << 8) | Math.min(255, (c & 255) + (((o & 255) * a) >> 8));
          if (CORE[r]) c = blend(c, hue[8], CORE[r]);
        }
      }
      if (cov === 256) return display.setPixel(X, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
      rb += (c & 0xff00ff) * cov, ga += (c & 0xff00) * cov;
      if (lo === y * 256) display.setPixel(X, y, (rb / 16777216) & 255, (ga >>> 16) & 255, (rb >>> 8) & 255), rb = ga = 0;
    };
    const light = (vx, vy, vz, n, d) => {
      const r = vx * vx + vy * vy + vz * vz, v = r < 4194304 ? (n * NEAR[r >> 12]) >> 13 : (n * FAR[Math.min(2047, r >> 16)]) >> 16;
      return (v < 256 ? v >> 1 : Math.min(255, 128 + ((v - 256) >> 4))) * d + 1;
    };
    const fill = (p, r) => { let v = lit[p]; const w = lit[r], d = v && w ? ((w - v) * PART[p - r]) >> 8 : 0; for (let q = p - 1; q > r; q--) lit[q] = v += d; };
    const by = (y) => (near && y < py + 4608 && yb > py - 4608 ? ~3 : ~7);
    const look = (a, b, by, at) => { // only every fourth LED walks to the lamp, or every eighth further off, and those between go evenly, but where one of two is in the shade the edge is found by halving
      let v = lit[b] = at(b);
      while (b > a) {
        const n = Math.max(a, (b - 1) & by), w = lit[n] = at(n);
        if (!v === !w) fill(b, n);
        else { // halve down to the edge of the shadow
          let p = b, r = n;
          while (p - r > 1) { const m = (p + r) >> 1, u = lit[m] = at(m); if (!u === !v) { fill(p, m); p = m; } else { fill(m, r); r = m; } }
        }
        b = n, v = w;
      }
    };
    for (let i = 0; i < 80 && yb > 0; i++) {
      const j = cell(cx, cy), h = high[j], t0 = t >> 6, xstep = tx < ty, t1 = xstep ? tx : ty, e1 = t1 >> 6, tag = (((cx & 63) << 6) | (cy & 63)) * 4 + 4;
      const rf = up(D0 + t0, h), yf = Math.max(0, rf);
      if (yf < yb) { // the side that faces us
        const x = side ? cx * 1024 + 1024 : x0 - ((t0 * SA) >> 14), y = side ? y0 + ((t0 * CA) >> 14) : cy * 1024, vx = LX - x, vy = LY - y, n = side ? vx : -vy, f = side ? 256 : 512, a = yf >> 8, b = (yb - 1) >> 8;
        const ox = side ? cx + 1 : cx, oy = side ? cy : cy - 1, drop = (m) => h - (((m - rf) * kz) >> 16);
        if (n > 0) {
          const kept = side ? wests : souths;
          if (kept[j] >> 2 !== tag >> 2) { const z = high[cell(ox, oy)]; kept[j] = tag + whole(side ? x : cx * 1024 + 8, side ? cy * 1024 + 8 : y, z, side ? 0 : 1008, side ? 1008 : 0, Math.max(8, h - 8 - z), ox, oy); }
          const all = kept[j] & 3;
          if (all > 1) for (let q = a; q <= b; q++) lit[q] = 0;
          else look(a, b, by(yf), (q) => { const z = drop((Math.max(yf, q * 256) + Math.min(yb, q * 256 + 256)) >> 1); return all || seen(ox, oy, x, y, z, vx, vy, LZ - z) ? light(vx, vy, LZ - z, n, dull[j]) : 0; });
        }
        for (let q = b; q >= a; q--) {
          const lo = Math.max(yf, q * 256), hi = Math.min(yb, q * 256 + 256), m = (lo + hi) >> 1;
          lay(q, m, ramp[f + (n > 0 ? lit[q] >> 8 : 0)], lo, hi - lo, D0 + t0, near ? drop(m) : 0);
        }
        yb = yf;
      }
      const rk = up(D0 + e1, h), yk = Math.max(0, rk);
      if (yk < yb) { // and the top
        const vz = LZ - h, g = glow[j], a = yk >> 8, b = (yb - 1) >> 8, back = (m) => e1 - (((m - rk) * kd) >> 16);
        if (vz > 0) {
          if (tops[j] >> 2 !== tag >> 2) tops[j] = tag + whole(cx * 1024 + 8, cy * 1024 + 8, h, 1008, 0, 0, cx, cy);
          const all = tops[j] & 3;
          if (all > 1) for (let q = a; q <= b; q++) lit[q] = 0;
          else look(a, b, by(yk), (q) => { const tt = back((Math.max(yk, q * 256) + Math.min(yb, q * 256 + 256)) >> 1), x = x0 - ((tt * SA) >> 14), y = y0 + ((tt * CA) >> 14); return all || seen(cx, cy, x, y, h, LX - x, LY - y, vz) ? light(LX - x, LY - y, vz, vz, dull[j]) : 0; });
        }
        for (let q = b; q >= a; q--) {
          const lo = Math.max(yk, q * 256), hi = Math.min(yb, q * 256 + 256), m = (lo + hi) >> 1;
          lay(q, m, ramp[Math.max(g, vz > 0 ? lit[q] >> 8 : 0)], lo, hi - lo, near ? D0 + back(m) : 0, h);
        }
        yb = yk;
      }
      t = t1, side = xstep ? 1 : 0;
      if (xstep) tx += IX, cx--;
      else ty += IY, cy++;
    }
  }
}
