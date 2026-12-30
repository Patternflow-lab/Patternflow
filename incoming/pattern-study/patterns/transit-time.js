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
const W = 64, H = 128, LEFT = 78, COLS = LEFT + W; // the panel, and the columns to the left of it that lean into it
const PULL = 832, LOST = 4928; // LEDs a second a second, and the speed past which a grain does not come back. Speeds are 64 to one
const { max, min, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const RISE = [[62, 20, 196], [104, 90, 236], [186, 180, 250], [250, 248, 255]], FALL = [[118, 0, 80], [210, 60, 56], [250, 160, 84], [255, 244, 206]]; // from alone to crowded

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), wave: new Int32Array(1025), beat: new Int32Array(1024), odds: new Int32Array(256), swing: new Int32Array(256), ink: new Uint8Array(64 * 6), glow: new Uint8Array(64),
    late: new Int32Array(COLS), jog: new Int32Array(COLS), ago: new Int32Array(COLS), turn: new Int32Array(COLS), last: new Int32Array(COLS), lean: new Int32Array(H + 1), up: new Uint8Array(W * H), down: new Uint8Array(W * H),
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
  for (let l = 0; l < 64; l++) for (let d = 0; d < 2; d++) for (let z = 0; z < 3; z++) {
    const c = d ? FALL : RISE, u = div(max(0, l - 1) * 768, 62), j = min(2, u >> 8), g = u - (j << 8);
    s.ink[l * 6 + d * 3 + z] = l ? c[j][z] + (((c[j + 1][z] - c[j][z]) * g) >> 8) : 0;
  }
  for (let g = 0; g < 64; g++) s.glow[g] = g < 42 ? 1 + div((42 - g) * 62, 42) : 1; // by how far it is to the next grain, 64 to an LED. Two thirds of an LED apart they still leave holes, so only closer ones burn
  for (let x = 0; x < COLS; x++) s.late[x] = (imul(x, 40503) + 9973) & 65535, s.jog[x] = (s.late[x] * (x - LEFT + 6)) >> 8; // no two columns next to each other throw at once
  for (let y = 0; y <= H; y++) s.lean[y] = (y * 154) >> 8; // LEDs to the right for LEDs up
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
  s.phase = (s.phase + s.way * t * 41) | 0, s.sway = (s.sway + s.way * t * 4693) | 0; // the throw goes from hard to soft and back in 6.2 seconds, and in 14 the slant of it goes over and back
  s.step = (s.step + s.way * t * many(s.k[0])) & 0xffffff;
}

const many = (k) => (k < 0 ? 640 + ((8320 * (256 + k) * (256 + k)) >> 16) : 8960 + k * 8); // grains a second in a column, 256 to one

export function draw(display, params) {
  const s = params.st, { k, wave, beat, odds, swing, ink, glow, late, jog, ago, turn, last, lean, up, down } = s;
  const sine = (a) => { a &= 65535; const i = a >> 6; return wave[i] + (((wave[i + 1] - wave[i]) * (a & 63)) >> 6); };
  const every = div(16777216, many(k[0])), now = ((s.step >> 8) * every) >> 16; // from one grain to the next, 65536 to a second
  const hard = 1728 + ((k[1] * 784) >> 8), wide = (hard * (61 + ((k[2] * (k[2] < 0 ? 53 : 120)) >> 8))) >> 8;
  const more = max(0, k[0]), burn = div(65536, 256 + ((more * 3) >> 1)), close = 64 + ((more * 128) >> 8); // past the middle a grain stands for up to two and a half, and fills what is open between it and the one before
  const pleat = ((1669 * (256 + k[3])) >> 8) + (k[3] > 0 ? (k[3] * k[3] * 3000) >> 16 : 0), phase = s.phase >>> 8, sway = s.sway >>> 16, back = s.way < 0 ? 1 : 0;
  for (let i = 0; i < 256; i++) swing[i] = (wide * odds[i]) >> 8;
  for (let x = 0; x < COLS; x++) ago[x] = (late[x] * every) >> 16, turn[x] = (ago[x] * 41) >> 8, last[x] = 1 << 30;
  up.fill(0), down.fill(0);
  const fast = hard + wide, slow = hard - wide, end = div(2048 * min(fast, LOST), PULL) + (every >> 6);
  const high = (v, a) => (a <= 0 ? 0 : clip((a * (v - ((PULL * a) >> 11))) >> 16, 0, H)); // LEDs up, for a speed and a time, 1024 to a second
  let tilt = (pleat * sine(sway + ((every * 4693) >> 16) - ((now * 4693) >> 16))) >> 14;
  for (let old = now; old >> 6 < end; old += every) { // all that were thrown at one time, the newest first
    const a0 = (old - every) >> 6, a1 = old >> 6, young = tilt;
    tilt = (pleat * sine(sway - (((old >> 4) * 4693) >> 12))) >> 14;
    const top = min(H, max(high(fast, a0), high(fast, a1)) + 1), foot = min(high(slow, a0), high(slow, a1));
    if (foot >= H) continue;
    const from = LEFT - lean[top], until = COLS - lean[foot], bend = young - tilt;
    let base = phase - ((old * 41) >> 8) + tilt * (from - LEFT + 6);
    for (let x = from; x < until; x++, base += tilt) {
      const p = base + turn[x] + ((bend * jog[x]) >> 8), a = (old - ago[x]) >> 6;
      const v = hard + ((swing[(p >> 16) & 255] * beat[(p >> 6) & 1023]) >> 14), pull = PULL * a;
      const h = a * (v - (pull >> 11)), was = last[x], gap = (h > was ? h - was : was - h) >> 10; // 64 to an LED
      last[x] = h;
      if (h < 0 || h >= H << 16) continue;
      const falls = pull >> 10 > v ? 1 : 0;
      if (falls && v > LOST) continue;
      const to = falls ^ back ? down : up, near = (gap * burn) >> 8, c = near < 64 ? glow[near] : 1, y = h >> 16;
      let X = x - LEFT + lean[y];
      if (X >= 0 && X < W && c > to[(H - 1 - y) * W + X]) to[(H - 1 - y) * W + X] = c; // of those going one way the most crowded is seen
      if (gap <= 64 || gap > close) continue;
      const z = was >> 16;
      for (let q = min(y, z) + 1; q < max(y, z); q++) {
        X = x - LEFT + lean[q];
        if (q >= 0 && q < H && X >= 0 && X < W && c > to[(H - 1 - q) * W + X]) to[(H - 1 - q) * W + X] = c;
      }
    }
  }
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const a = up[i], b = down[i], u = a * 6, d = b * 6 + 3;
    if (!b) display.setPixel(x, y, ink[u], ink[u + 1], ink[u + 2]);
    else if (!a) display.setPixel(x, y, ink[d], ink[d + 1], ink[d + 2]);
    else { // both ways at once. The more crowded one has more of the say
      const w = div(a * a * 256, a * a + b * b), v = 256 - w;
      display.setPixel(x, y, (ink[u] * w + ink[d] * v) >> 8, (ink[u + 1] * w + ink[d + 1] * v) >> 8, (ink[u + 2] * w + ink[d + 2] * v) >> 8);
    }
  }
}
