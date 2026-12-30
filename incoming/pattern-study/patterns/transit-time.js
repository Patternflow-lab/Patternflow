// ===== Patternflow pattern =====
// Title:   Transit Time
// Family:  bunching
// Idea:    Grains of light are thrown up along a slant from under the panel, thirty-two a second in every column, and fall back. They do not touch one another. Some are only thrown harder than others, and the hard throws come in turns, so the ones behind catch up with the ones in front. Where that happens they crowd onto the same LEDs and burn, blue to white on the way up and rose to gold on the way down, and where they have run apart the light goes out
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
// Knob 1: how many grains are thrown. It opens at 0, thirty-two a second in a column. To the left they thin out to a few threads in the dark, each one the grains thrown at one moment. To the right each one stands for more and more, and the folds are broad and solid light
// Knob 2: how hard they are thrown. It opens at 2, where the hardest leave by the top and come back. To the left they hardly get off the ground and lie glowing at the foot of a black panel, and to the right most go by in long blue sheets and few return
// Knob 3: how uneven the throws are. It opens at 0. To the left they are nearly all alike, nobody catches up with anybody, and one broad sheet stands on the panel with its top edge in sight. To the right some go out of sight and some only just get up, and the folds are long and steep with black over them
// Knob 4: how much the throws differ from one side of the panel to the other. It opens at 0.06. To the left every column throws alike and what they make lies in level bands. To the right it is gathered into narrow slanting pleats
//
// Everything after this line is whole numbers, and firmware does the same sums. No grain is remembered. Every frame asks how long ago a grain was thrown and how hard, and so where it is and where it is going. It asks that of one in eight, and the rest go on the curve from each of those to the next.
const W = 64, H = 128, LEFT = 76, COLS = LEFT + W, ROWS = 72; // the panel, and the columns to the left of it that lean into it
const PULL = 832, LOST = 3712; // LEDs a second a second, and the speed past which a grain does not come back. Speeds are 64 to one
const { max, min, abs, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const RISE = [[52, 16, 176], [104, 90, 236], [186, 180, 250], [250, 248, 255]], FALL = [[104, 0, 84], [214, 70, 150], [250, 160, 84], [255, 244, 206]]; // from alone to crowded

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), wave: new Int32Array(1025), beat: new Int32Array(1025), odds: new Int32Array(256), swing: new Int32Array(256), pair: new Uint32Array(1024), glow: new Uint8Array(64), burnt: new Uint8Array(256),
    first: new Int32Array(COLS), past: new Int32Array(COLS), at: new Int32Array(H), lean: new Int32Array(H + 1), from: new Int32Array(ROWS), until: new Int32Array(ROWS), row: [0, 1].map(() => ({ h: new Int32Array(COLS + 1), d: new Int32Array(COLS + 1), v: new Int32Array(COLS + 1), s: new Int32Array(COLS + 1) })), up: new Uint8Array(W * H + 2 * W), down: new Uint8Array(W * H + 2 * W),
    dice: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, phase: 0, sway: 0, step: 0, way: 1, rest: 0,
  };
  for (let i = 0; i <= 1024; i++) {
    const z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    s.wave[i] = i & 512 ? -h : h; // a sine, 16384 to one
  }
  for (let i = 0; i < 1024; i++) {
    const v = s.wave[i];
    s.beat[i] = clip((v * (24576 - ((v * v) >> 15))) >> 14, -16384, 16384); // hard and soft throws last longer than the change from one to the other
  }
  s.beat[1024] = s.beat[0];
  for (let i = 0; i < 256; i++) s.odds[i] = 102 + (((mix(s.dice, i + 1) & 255) * 154) >> 8); // no two swings of the throw are as wide
  const ink = (c, l, z) => { const u = max(0, l - 8) * 32, j = min(2, u >> 8), g = u - (j << 8), v = c[j][z] + (((c[j + 1][z] - c[j][z]) * g) >> 8); return l < 8 ? (v * l) >> 3 : v; }; // black to alone in eight, and on to crowded in twenty-three
  const say = (l) => { const q = l < 9 ? l : 8 + div((l - 8) * 496, 23); return q * q; };
  for (let a = 0; a < 32; a++) for (let b = 0; b < 32; b++) for (let z = 0; z < 3; z++) { // both ways on one LED. The more crowded one has more of the say
    const w = a + b ? div(say(a) * 256, say(a) + say(b)) : 0;
    s.pair[a * 32 + b] |= ((ink(RISE, a, z) * w + ink(FALL, b, z) * (256 - w)) >> 8) << (8 * z);
  }
  for (let g = 0; g < 64; g++) s.glow[g] = g < 42 ? 8 + div((42 - g) * 23, 42) : 8; // by how far it is to the next grain, 64 to an LED. Two thirds of an LED apart they still leave holes, so only closer ones burn
  for (let y = 0; y <= H; y++) s.lean[y] = (min(y, H - 1) * 154) >> 8; // LEDs to the right for LEDs up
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
  if (input && input.btnPressed && input.btnPressed[2] && !s.rest) s.way = -s.way, s.rest = 400000; // pressed again sooner it does nothing, so it can not be made to flash
  s.phase = (s.phase + s.way * t * 41) | 0, s.sway = (s.sway + s.way * t * 2800) | 0; // the throw goes from hard to soft and back in 6.2 seconds, and in 23 the slant of it goes over and back
  s.step = (s.step + s.way * t * many(s.k[0])) & 0x7ffffff;
}

const many = (k) => (k < 0 ? 1024 + ((7168 * (256 + k) * (256 + k)) >> 16) : 8192); // grains a second in a column, 256 to one

export function draw(display, params) {
  const s = params.st, { k, wave, beat, odds, swing, pair, glow, burnt, first, past, at, lean, from, until, up, down } = s;
  const sine = (a) => { a &= 65535; const i = a >> 6; return wave[i] + (((wave[i + 1] - wave[i]) * (a & 63)) >> 6); };
  const every = div(16777216, many(k[0])), m = every > 11264 ? 0 : every > 5632 ? 1 : every > 2816 ? 2 : 3, each = 1 << m, block = every << m; // from one grain to the next, 65536 to a second, and how many go between two that are worked out
  const now = ((s.step & ((16777216 << m) - 1)) >> (8 + m)) * block >> 16; // how long ago the last one was thrown that is worked out
  const hard = 1728 + ((min(k[1], 512) * 784 + max(0, k[1] - 512) * 560) >> 8), wide = (hard * (72 + ((k[2] * (k[2] < 0 ? 64 : 84)) >> 8))) >> 8;
  const more = 256 + min(0, k[0]), burn = div(65536, 280 + ((max(0, k[0]) * 3) >> 1)); // how much of its light a grain gives to the LED above it and the one below, and past the middle it stands for up to two and a half
  const apart = more * 9; // from how far apart they are joined, 64 to an LED. At the left end that is all of them
  const pleat = (1669 * (256 + min(k[3], (k[3] * 205) >> 8))) >> 8, phase = s.phase >>> 8, sway = s.sway >>> 16, back = s.way < 0 ? 1 : 0;
  for (let i = 0; i < 256; i++) {
    const g = (i * burn) >> 8;
    swing[i] = (wide * odds[i]) >> 8, burnt[i] = g < 42 ? glow[g] : 8 - ((max(0, 8 - max(1, min(div(384, g), (208 - i) >> 4))) * more) >> 8); // the thinner they lie the dimmer, down to next to nothing where there would be holes between them
  }
  up.fill(0), down.fill(0);
  const fast = hard + wide, slow = hard - wide, end = div(2048 * min(fast, LOST), PULL), rows = min(ROWS - 2, div((end << 6) - now, block) + 2);
  const high = (v, a) => (a <= 0 ? 0 : clip((a * (v - ((PULL * a) >> 11))) >> 16, 0, H)); // LEDs up, for a speed and a time, 1024 to a second
  for (let r = 0; r < rows; r++) { // the columns in which any thrown between two of the rows can be seen
    const a0 = (now + (r - 1) * block) >> 6, a1 = (now + r * block) >> 6, foot = min(high(slow, a0), high(slow, a1));
    from[r + 1] = LEFT - lean[min(H, max(high(fast, a0), high(fast, a1)) + 2)], until[r + 1] = foot >= H ? 0 : COLS - lean[foot];
  }
  from[0] = from[rows + 1] = COLS, until[0] = until[rows + 1] = 0;
  const slant = (old) => (pleat * sine(sway - ((old * 2800) >> 16))) >> 14; // how much later in its swing the throw is from one column to the next
  let tilt = slant(now - block), young = slant(now - 2 * block);
  for (let r = 0; r <= rows; r++) { // row r holds the grains thrown at one time, now - block for the first. Then the ones between it and the row before can be put in
    const old = now + (r - 1) * block, after = slant(old + block), a = min(from[r], from[r + 1]), b = max(until[r], until[r + 1]), g = old >> 6, pull = PULL * g, on = s.row[r & 1], off = s.row[(r + 1) & 1];
    const base = phase - ((old * 41) >> 8), turns = (after - young) >> 1, far = block >> 6;
    for (let x = a; x <= b; x++) {
      const u = x - LEFT + 6, goes = turns * u - ((block * 41) >> 8), p = base + tilt * u, w = swing[(p >> 16) & 255], i = (p >> 6) & 1023;
      const v = hard + ((w * beat[i]) >> 14), has = v - (pull >> 10);
      const dv = (w * (((beat[i + 1] - beat[i]) * goes) >> 6)) >> 14; // how much harder the ones a row before it were thrown
      on.h[x] = (g * (v - (pull >> 11))) >> 6, on.d[x] = (has * far + g * dv) >> 5, on.v[x] = v, on.s[x] = has; // height, 1024 to an LED, and twice how it changes in a row, the speed it was thrown with and the speed it has
    }
    young = tilt, tilt = after;
    for (let x = from[r]; x < until[r]; x++) {
      const A = off.h[x], B = on.h[x], lo = first[x], hi = past[x];
      if (max(A, B) < lo - 4096 || min(A, B) > hi + 4096) continue;
      const C = off.d[x], D = on.d[x], two = 6 * (B - A) - 2 * C - D, three = C + D - 4 * (B - A); // a curve from the one to the other
      let h = A << (3 * m + 1), d = (C << (2 * m)) + (two << m) + three, dd = (two << (m + 1)) + 6 * three;
      const ddd = 6 * three, one = 11 + 3 * m, half = abs(dd + (ddd << m >> 1)) >> 1, sa = off.s[x], va = off.v[x], sd = on.s[x] - sa, vd = on.v[x] - va, folds = (C ^ D) < 0 || max(abs(C), abs(D)) >> (m + 5) >= apart, tip = off.h[x + 1] - A, turn = on.h[x + 1] - B - tip; // how far up the next column has the first, and how much more the last
      for (let i = 0; i < each; i++, h += d, d += dd, dd += ddd) {
        const y = h >> one;
        if (h < lo << (3 * m + 1) || h >= hi << (3 * m + 1)) continue;
        const falls = sa * each + sd * i < 0 ? 1 : 0;
        if (falls && va * each + vd * i > LOST * each) continue;
        const bend = folds ? abs(dd - (ddd >> 1)) >> 1 : half, from = abs(d), gap = clip((from - bend) >> (one - 6), 0, 255), l = burnt[gap], to = falls ^ back ? down : up; // how far to the next, 64 to an LED. Where a fold is sharp it turns between two grains, and the nearer one still burns
        const rise = folds ? tip + ((turn * i) >> m) : 0, thin = div(786432, 2048 + max(1024, abs(rise))); // the steeper a fold the thinner its light
        const c = !folds ? l : l > 8 ? 8 + (((l - 8) * thin) >> 8) : from > bend && from >> (one - 6) < apart ? l : max(2, (l * thin) >> 8);
        if (c > to[at[y] + x]) to[at[y] + x] = c; // of those going one way the most crowded is seen
        if (folds && (from <= bend || from >> (one - 6) >= apart)) { // where a sheet turns, and where the grains are far apart, each is joined to the one next to it
          const e = clip(((h >> (3 * m + 1)) + rise) >> 10, y - 16, y + 16);
          for (let z = min(y, e + 1); z < max(e, y + 1); z++) if (z >= lo >> 10 && z < hi >> 10 && c > to[at[z] + x]) to[at[z] + x] = c;
        }
      }
    }
  }
  for (let y = 0, i = W; y < H; y++) {
    const g = H - 1 - y, over = lean[g + 1] - lean[g] - W, under = W - (g ? lean[g] - lean[g - 1] : 0); // the LEDs above and below in the same column
    for (let x = 0; x < W; x++, i++) {
      const a = x + over + W < W ? i + over : i, b = x + under >= W ? i + under : i;
      const c = pair[max(up[i], (max(up[a], up[b]) * more) >> 8) * 32 + max(down[i], (max(down[a], down[b]) * more) >> 8)];
      display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
