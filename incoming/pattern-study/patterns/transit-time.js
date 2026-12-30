// ===== Patternflow pattern =====
// Title:   Transit Time
// Family:  bunching
// Idea:    Grains of light are thrown up along a slant from under the panel, about twenty a second in every column, and fall back. They do not touch one another. Some are only thrown harder than others, and the hard throws come in turns, so the ones behind catch up with the ones in front. Where that happens they crowd onto the same LEDs and burn, turquoise on the way up and pink on the way down, and where they have run apart there is dust and black
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 790, sheet 792. The tube is called a reflex klystron. Its electrons go past a gap where the voltage swings, so some leave faster than others, and a plate ahead turns them all round. The fast ones go farther and are gone longer, and so they come home together with slow ones that left after them. How long each is away is its transit time, and the bunches are what makes the tube ring. From memory
// Round:   792
// ===============================
// @matrix 64x128
// @knobs Grains=-1..1, Throw=0..4, Uneven=-1..1, Pleats=-1..1
// Buttons: K3 tap turns time round in the frame it is pressed
//
// Knob 1: how many grains are thrown. It opens at 0, about twenty a second in a column. To the left they thin out to a few points in the dark, and to the right they close up until the folds are solid light
// Knob 2: how hard they are thrown. It opens at 2, where the hardest leave by the top and come back. To the left they hardly get off the ground and lie in glowing slabs under a black panel, and to the right they shoot through it in long streaks and few return
// Knob 3: how uneven the throws are. It opens at 0. To the left they are nearly all alike, nobody catches up with anybody, and one broad sheet stands on the panel with its top edge in sight. To the right some go out of sight and some only just get up, and the sheet is torn wide open
// Knob 4: how much the throws differ from one side of the panel to the other. It opens at 0.06. To the left every column throws alike and what they make lies level. To the right it is gathered into narrower and narrower pleats
//
// Everything after this line is whole numbers, and firmware does the same sums. No grain is remembered. Every frame asks of each one that could be in the air how long ago it was thrown and how hard, and so where it is.
const W = 64, H = 128, LEFT = 78, COLS = LEFT + W, ROWS = 104; // the panel, and the columns to the left of it that lean into it
const PULL = 832, LOST = 4096; // LEDs a second a second, and the speed past which a grain does not come back. Speeds are 64 to one
const { max, min, abs, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const RISE = [[62, 20, 196], [104, 90, 236], [186, 180, 250], [250, 248, 255]], FALL = [[118, 0, 80], [210, 60, 56], [250, 160, 84], [255, 244, 206]]; // from alone to crowded

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), wave: new Int32Array(1025), beat: new Int32Array(1024), odds: new Int32Array(256), swing: new Int32Array(256), pair: new Uint32Array(1024), glow: new Uint8Array(64), burnt: new Uint8Array(256), grow: new Uint8Array(32),
    late: new Int32Array(COLS), jog: new Int32Array(COLS), ago: new Int32Array(COLS), turn: new Int32Array(COLS), first: new Int32Array(COLS), past: new Int32Array(COLS), at: new Int32Array(H), lean: new Int32Array(H + 1), from: new Int32Array(ROWS), until: new Int32Array(ROWS), h: [0, 1, 2, 3].map(() => new Int32Array(COLS)), v: [0, 1, 2, 3].map(() => new Int32Array(COLS)), s: [0, 1, 2, 3].map(() => new Int32Array(COLS)), up: new Uint8Array(W * H + 2 * W), down: new Uint8Array(W * H + 2 * W),
    dice: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, phase: 0, sway: 0, step: 0, way: 1, rest: 0,
  };
  for (let i = 0; i <= 1024; i++) {
    const z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    s.wave[i] = i & 512 ? -h : h; // a sine, 16384 to one
  }
  for (let i = 0; i < 1024; i++) {
    let v = s.wave[i];
    for (let r = 0; r < 2; r++) v = (v * (24576 - ((v * v) >> 15))) >> 14; // hard and soft throws last longer than the change from one to the other
    s.beat[i] = clip(v, -16384, 16384);
  }
  for (let i = 0; i < 256; i++) s.odds[i] = 102 + (((mix(s.dice, i + 1) & 255) * 154) >> 8); // no two swings of the throw are as wide
  const ink = (c, l, z) => { const u = max(0, l - 8) * 32, j = min(2, u >> 8), g = u - (j << 8), v = c[j][z] + (((c[j + 1][z] - c[j][z]) * g) >> 8); return l < 8 ? (v * l) >> 3 : v; }; // black to alone in eight, and on to crowded in twenty-three
  const say = (l) => { const q = l < 9 ? l : 8 + div((l - 8) * 496, 23); return q * q; };
  for (let a = 0; a < 32; a++) for (let b = 0; b < 32; b++) for (let z = 0; z < 3; z++) { // both ways on one LED. The more crowded one has more of the say
    const w = a + b ? div(say(a) * 256, say(a) + say(b)) : 0;
    s.pair[a * 32 + b] |= ((ink(RISE, a, z) * w + ink(FALL, b, z) * (256 - w)) >> 8) << (8 * z);
  }
  for (let g = 0; g < 64; g++) s.glow[g] = g < 42 ? 8 + div((42 - g) * 23, 42) : 8; // by how far it is to the next grain, 64 to an LED. Two thirds of an LED apart they still leave holes, so only closer ones burn
  for (let x = 0; x < COLS; x++) s.late[x] = (imul(x, 40503) + 9973) & 65535, s.jog[x] = (s.late[x] * (x - LEFT + 6)) >> 8; // no two columns next to each other throw at once
  for (let y = 0; y <= H; y++) s.lean[y] = (y * 154) >> 8; // LEDs to the right for LEDs up
  for (let y = 0; y < H; y++) s.at[y] = (H - y) * W - LEFT + s.lean[y];
  for (let x = 0; x < COLS; x++) { // from where to where a column is on the panel, 1024 to an LED
    let a = 0, b = H;
    while (s.lean[a] + x < LEFT) a++;
    while (s.lean[b - 1] + x >= COLS) b--;
    s.first[x] = a << 10, s.past[x] = b << 10;
  }
  s.phase = mix(s.dice, 401) | 0, s.sway = mix(s.dice, 402) | 0;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 1024;
  const t = div(s.part, 15625); // 65536 to a second
  s.part -= t * 15625, s.rest = max(0, s.rest - us);
  if (input && input.btnPressed && input.btnPressed[2] && !s.rest) s.way = -s.way, s.rest = 240000; // pressed again sooner it does nothing, so it can not be made to flash
  s.phase = (s.phase + s.way * t * 41) | 0, s.sway = (s.sway + s.way * t * 2800) | 0; // the throw goes from hard to soft and back in 6.2 seconds, and in 14 the slant of it goes over and back
  s.step = (s.step + s.way * t * many(s.k[0])) & 0x7ffffff;
}

const many = (k) => (k < 0 ? 640 + ((8320 * (256 + k) * (256 + k)) >> 16) : 8960); // grains a second in a column, 256 to one

export function draw(display, params) {
  const s = params.st, { k, wave, beat, odds, swing, pair, glow, burnt, grow, late, jog, ago, turn, first, past, at, lean, from, until, up, down } = s;
  const sine = (a) => { a &= 65535; const i = a >> 6; return wave[i] + (((wave[i + 1] - wave[i]) * (a & 63)) >> 6); };
  const every = div(16777216, many(k[0])), m = every > 9216 ? 0 : every > 4608 ? 1 : every > 2304 ? 2 : 3, each = 1 << m, block = every << m; // from one grain to the next, 65536 to a second, and how many go between two that are worked out
  const now = ((s.step & ((16777216 << m) - 1)) >> (8 + m)) * block >> 16; // how long ago the last one was thrown that is worked out
  const hard = 1728 + ((min(k[1], 512) * 784 + max(0, k[1] - 512) * 500) >> 8), wide = (hard * (61 + ((k[2] * (k[2] < 0 ? 53 : 120)) >> 8))) >> 8;
  const more = max(0, k[0]), burn = div(65536, 256 + ((more * 3) >> 1)); // past the middle a grain stands for up to two and a half
  const pleat = ((1669 * (256 + k[3])) >> 8) + (k[3] > 0 ? (k[3] * k[3] * 1200) >> 16 : 0), phase = s.phase >>> 8, sway = s.sway >>> 16, back = s.way < 0 ? 1 : 0;
  for (let i = 0; i < 256; i++) swing[i] = (wide * odds[i]) >> 8, burnt[i] = glow[min(63, (i * burn) >> 8)];
  for (let i = 0; i < 32; i++) grow[i] = (i * more) >> 8; // and spreads to the LED above it and the one below
  for (let x = 0; x < COLS; x++) ago[x] = (late[x] * every) >> 16, turn[x] = (ago[x] * 41) >> 8;
  up.fill(0), down.fill(0);
  const fast = hard + wide, slow = hard - wide, end = div(2048 * min(fast, LOST), PULL) + (every >> 6), rows = min(ROWS - 3, div((end << 6) - now, block) + 2);
  const high = (v, a) => (a <= 0 ? 0 : clip((a * (v - ((PULL * a) >> 11))) >> 16, 0, H)); // LEDs up, for a speed and a time, 1024 to a second
  for (let r = 0; r < rows; r++) { // the columns in which any thrown between two of the rows can be seen
    const a0 = (now + (r - 1) * block - every) >> 6, a1 = (now + r * block) >> 6, foot = min(high(slow, a0), high(slow, a1));
    from[r + 1] = LEFT - lean[min(H, max(high(fast, a0), high(fast, a1)) + 2)], until[r + 1] = foot >= H ? 0 : COLS - lean[foot];
  }
  from[0] = from[rows + 1] = from[rows + 2] = COLS, until[0] = until[rows + 1] = until[rows + 2] = 0;
  let tilt = (pleat * sine(sway - (((now - 3 * block) * 2800) >> 16))) >> 14;
  for (let r = 0; r < rows + 3; r++) { // row r holds the grains thrown at one time, now - 2 blocks for the first, and with it the ones between rows r - 2 and r - 1 can be put in
    const old = now + (r - 2) * block, young = tilt;
    tilt = (pleat * sine(sway - ((old * 2800) >> 16))) >> 14;
    let a = COLS, b = 0;
    for (let q = max(0, r - 2); q <= min(rows + 2, r + 1); q++) a = min(a, from[q]), b = max(b, until[q]);
    const h3 = s.h[r & 3], v3 = s.v[r & 3], s3 = s.s[r & 3];
    const base = phase - ((old * 41) >> 8), bend = div(young - tilt, each);
    for (let x = a; x < b; x++) {
      const p = base + tilt * (x - LEFT + 6) + turn[x] + ((bend * jog[x]) >> 8), g = (old - ago[x]) >> 6;
      const v = hard + ((swing[(p >> 16) & 255] * beat[(p >> 6) & 1023]) >> 14), pull = PULL * g;
      h3[x] = (g * (v - (pull >> 11))) >> 6, v3[x] = v, s3[x] = v - (pull >> 10); // height, 1024 to an LED, the speed it was thrown with and the speed it has
    }
    if (r < 3) continue;
    const h0 = s.h[(r + 1) & 3], h1 = s.h[(r + 2) & 3], h2 = s.h[(r + 3) & 3], v1 = s.v[(r + 2) & 3], v2 = s.v[(r + 3) & 3], s1 = s.s[(r + 2) & 3], s2 = s.s[(r + 3) & 3];
    for (let x = from[r - 2]; x < until[r - 2]; x++) {
      const A = h1[x], B = h2[x], lo = first[x], hi = past[x];
      if (max(A, B) < lo - 4096 || min(A, B) > hi + 4096) continue;
      const C = B - h0[x], D = h3[x] - A, two = 6 * (B - A) - 2 * C - D, three = C + D - 4 * (B - A); // a curve through the four
      let h = A << (3 * m + 1), d = (C << (2 * m)) + (two << m) + three, dd = (two << (m + 1)) + 6 * three;
      const ddd = 6 * three, one = 11 + 3 * m, sa = s1[x], va = v1[x], sd = s2[x] - sa, vd = v2[x] - va;
      for (let i = 0; i < each; i++, h += d, d += dd, dd += ddd) {
        const y = h >> one;
        if (h < lo << (3 * m + 1) || h >= hi << (3 * m + 1)) continue;
        const falls = sa * each + sd * i < 0 ? 1 : 0;
        if (falls && va * each + vd * i > LOST * each) continue;
        const gap = min(255, abs(d) >> (one - 6)), c = burnt[gap], to = falls ^ back ? down : up; // to the next, 64 to an LED
        if (c > to[at[y] + x]) to[at[y] + x] = c; // of those going one way the most crowded is seen
      }
    }
  }
  for (let y = 0, i = W; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const c = pair[max(up[i], grow[max(up[i - W], up[i + W])]) * 32 + max(down[i], grow[max(down[i - W], down[i + W])])];
    display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
  }
}
