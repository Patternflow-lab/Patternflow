// ===== Patternflow pattern =====
// Title:   Fixed Point
// Family:  fixed-point
// Idea:    One sheet of scattered points is laid on itself two dozen times,
//          each time turned a little further and swollen a little more than
//          the one below. There is no line in it anywhere. But a point and
//          its own copies fall in a row, and the eye ties them together, so
//          the noise combs itself into strokes that wind round two places
//          where the sheets never leave each other. Close to those a stroke
//          is a hair and pink. Further out the sheets slip more, the strokes
//          get broad and go through violet and blue to green. The sheets hang
//          on a spring that would rather be wound than not, and something
//          keeps shaking it. So now and then they swing back, for a moment
//          they all lie true and there is nothing but the points, and then
//          everything winds up the other way.
//          (The dot patterns of Leon Glass, 1969, on a Moebius map, and the
//          turning is a Duffing oscillator. From memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 833, sheet 835
// Round:   835
// ===============================
// @matrix 64x128
// @knobs Again=-1..1, Weight=0..4, Pair=0..1, Turn=0.06..1
// Buttons: K4 tap TODO
//
// Knob 1: TODO

const W = 64, H = 128, N = 384; // how many points a sheet has
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const mul = (a, b, n) => floor((a * b) / n); // what a 64 bit product holds, shifted down
const LOW = [-1, 0, 0, 0.06], HIGH = [1, 4, 1, 1];
const WIDE = 32256, TALL = 48640; // the sheet, 256 to an LED. It is twice as wide as the panel and half as high again
const Q = 16777216; // one, where it has to be fine
const LAID = [6144, 4736, 640]; // how many sheets, 256 to one: so many at the opening, and K1 adds this and takes that
const STEP = 1074000, AIM = [9466, 6918]; // how far a sheet is moved against the one below it as they hang at rest, and how much of that is turning and not swelling, 65536 to a full turn, at the low end of K4 and by how much more at the top
const EYE = [2100, 1500, 5600, 4200, 1800]; // where the eye is, 256 to an LED: how far it swings across, twice, how far below the middle it lies, and how far it swings up and down, twice
const AWAY = [12800, 6200]; // where the other eye is: 64 LEDs over how far off it is, 16384 to one, and how far it swings round the first, 65536 to a full turn
const PACE = [157220, 252919, 129877, 280262, 88863]; // how fast those five go, 2^32 to a round in a millisecond
const SPRING = [943, 210000, 346000, 615200]; // how fast the sheets' own time goes, 2^20 to a second in a millisecond, what slows them, how hard they are shaken, 2^20 to one, and how fast the shaking goes round
const KICK = 1500000, REST = 900, PUSH = 96; // how fast a tap throws the sheets, 2^20 to as far as they hang from true in a second, how long until it has all its strength again, and how many milliseconds it pushes for
const STREAM = 59, DRIFT = [59, 92]; // how fast the points run up through the sheets, 65536 to one sheet in a millisecond, and how fast the first sheet slides, 65536 to an LED
const SMALL = 42, LARGE = 480, SOLID = 90; // the smallest and the largest point, 64 to an LED from its middle to its edge, and from which size on there is one more between every two sheets
const INK = [[0, 0, 0, 0, 0, 0], [46, 0x281a12, 0x00123c, 0x08003c, 0x3c0614, 0x34002c], [128, 0xa08264, 0x0050be, 0x1e14b4, 0xbe1e50, 0xa00a78], [204, 0xf2dcb9, 0x2896ff, 0x4646ff, 0xff6e82, 0xf046b4], [255, 0xfffaf0, 0xd7f0ff, 0xc8c8ff, 0xffdcd7, 0xffc8eb]]; // how bright, and what colour: where the sheets lie close, then where they have slipped some way and where they have slipped far when they are wound to the left, and the same to the right

export function setup(params) {
  const s = params.st = {
    at: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    px: new Uint16Array(N), py: new Uint16Array(N), zx: new Int32Array(N), zy: new Int32Array(N), slip: new Int32Array(N), edge: new Uint16Array(N), big: new Uint16Array(N),
    ph: new Float64Array(5), turn: 0, spin: 0, drive: 0, run: 0, ox: 0, oy: 0, rest: REST, push: 0, left: 0,
    keep: new Uint16Array(LARGE / 4 + 1), less: new Uint16Array(LARGE / 4 + 1), ink: [0, 1, 2, 3, 4].map(() => new Uint32Array(256)), lit: new Uint16Array(W * H),
  };
  for (let i = 0; i < N; i++) { // each point where it is farthest from those before it, so that the first few already lie evenly
    let most = -1, x = 0, y = 0;
    for (let k = 0; k < 8; k++) {
      const u = deal(s, WIDE), v = deal(s, TALL);
      let least = 1 << 30;
      for (let j = 0; j < i && least > most; j++) {
        const a = abs(s.px[j] - u), b = abs(s.py[j] - v), dx = min(a, WIDE - a) >> 2, dy = min(b, TALL - b) >> 2;
        least = min(least, dx * dx + dy * dy);
      }
      if (least > most) most = least, x = u, y = v;
    }
    s.px[i] = x, s.py[i] = y;
  }
  for (let i = 0; i < 5; i++) s.ph[i] = deal(s, 65536) * 65536;
  s.turn = deal(s, 2) ? 943718 : -943718, s.drive = deal(s, 65536) * 65536;
  for (let i = SMALL >> 2; i <= LARGE / 4; i++) { // how many of the points there is room for when they are this big, 16 to one
    s.keep[i] = min(div(10321920 + i * 322560, i * i * 16), 32000), s.less[i] = div(1048576, s.keep[i]);
  }
  for (let i = 0, j = 1; i < 256; i++) {
    while (i > INK[j][0]) j++;
    const a = INK[j - 1], b = INK[j], f = div((i - a[0]) * 256, b[0] - a[0]);
    for (let k = 0; k < 5; k++) s.ink[k][i] = mix(a[k + 1], b[k + 1], f);
  }
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => (((a >>> n) & 255) * (256 - f) + ((b >>> n) & 255) * f) >> 8;
  return m(16) * 65536 + m(8) * 256 + m(0);
}
function sine(p) { // 65536 to a full turn, 16384 to one
  const half = p & 32767, t = half > 16384 ? 32768 - half : half, u = (t * t) >> 14;
  const v = min((t * (25733 + ((u * (((u * 1191) >> 14) - 10539)) >> 14))) >> 14, 16384);
  return p & 32768 ? -v : v;
}
function root(n) { // the whole part of the square root of n, up to 65536
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [], at = s.at;
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000;
  for (let i = 0; i < 4; i++) {
    const to = floor(clip(knob[i] ?? [0, 2, 0, 0.06][i], LOW[i], HIGH[i]) * 65536 + 0.5), d = to - at[i];
    at[i] = !s.on || abs(d) < 128 ? to : at[i] + div(d * ms, ms + 40);
  }
  s.on = 1;
  for (let i = 0; i < 5; i++) s.ph[i] = (s.ph[i] + PACE[i] * ms) % 4294967296;
  s.rest = min(s.rest + ms, REST);
  if (input && input.btnPressed && input.btnPressed[3]) { // the way they are going, and if they hang still, back through true to the other side
    const way = abs(s.spin) > 262144 ? s.spin : -s.turn;
    s.push = div(KICK * s.rest, REST * PUSH) * (way < 0 ? -1 : 1), s.left = PUSH, s.rest = 0;
  }
  for (let left = ms; left > 0; left -= 8) { // there are two places where they hang at rest, one wound to the left and one to the right
    const go = min(left, 8), x = s.turn, on = min(s.left, go);
    s.drive = (s.drive + SPRING[3] * go) % 4294967296;
    const pull = x - mul(mul(x, x, 1048576), x, 1048576) - mul(s.spin, SPRING[1], 1048576) + mul(sine(floor(s.drive / 65536)), SPRING[2], 16384);
    s.spin = clip(s.spin + mul(pull, go * SPRING[0], 1048576) + s.push * on, -2621440, 2621440), s.left -= on;
    s.turn = clip(s.turn + mul(s.spin, go * SPRING[0], 1048576), -1835008, 1835008);
  }
  s.run = (s.run + STREAM * ms) & 65535;
  s.ox = (s.ox + DRIFT[0] * ms) % (WIDE * 256), s.oy = (s.oy + DRIFT[1] * ms) % (TALL * 256);
}

export function draw(display, params) {
  const s = params.st, { at, zx, zy, slip, edge, big, lit, keep, less, ink } = s, side = s.turn < 0 ? 1 : 3, near = ink[0], mid = ink[side], far = ink[side + 1];
  const k1 = at[0] >> 2, k3 = at[2] >> 2, k4 = clip((max(at[3] - 3932, 0) * 1089) >> 12, 0, 16384);
  const half = (LAID[0] + ((k1 * LAID[1]) >> 14) - ((((k1 * k1) >> 14) * LAID[2]) >> 14)) >> 1;
  const fat = 26 + ((at[1] * 57) >> 16); // how big a point is for how far its sheet has slipped, 128 to where it touches the next
  const wave = (i) => sine(floor(s.ph[i] / 65536));
  const aim = AIM[0] + ((k4 * AIM[1]) >> 14), step = mul(s.turn, STEP, 1048576), size = abs(step), swell = mul(size, sine(aim + 16384), 16384), spin = mul(mul(step, sine(aim), 16384), 10430, 4096);
  const ax = (wave(0) * EYE[0] + wave(1) * EYE[1]) >> 14, ay = EYE[2] + ((wave(2) * EYE[3] + wave(3) * EYE[4]) >> 14);
  const lean = (16384 + ((wave(4) * AWAY[1]) >> 14)) & 65535, close = (((16384 - k3) * (16384 - k3)) >> 14) * AWAY[0] >> 14;
  const cx = (sine((lean + 16384) & 65535) * close) >> 14, cy = -((sine(lean) * close) >> 14); // one over the way from the one eye to the other
  const ox = s.ox >> 8, oy = s.oy >> 8;
  for (let i = 0; i < N; i++) {
    const u = (s.px[i] + ox) % WIDE, v = (s.py[i] + oy) % TALL, x = u - WIDE / 2 - ax, y = v - TALL / 2 - ay;
    const p = 16384 + ((cx * x - cy * y) >> 14), q = (cx * y + cy * x) >> 14, a = ((x * p - y * q) >> 16), b = (x * q + y * p) >> 16;
    zx[i] = x, zy[i] = y, big[i] = 0;
    slip[i] = mul(root(a * a + b * b), size, 2097152); // how far the next sheet slips from under it, 512 to an LED
    edge[i] = min(min(u, WIDE - u, v, TALL - v) >> 3, 256);
  }
  lit.fill(0);
  const last = ((half >> 8) + 2) * 2, haste = min(div((abs(s.spin) >> 8) * 230, max(abs(s.turn) >> 8, 64)), 65535); // and how fast the pile is winding, 256 to as much again in a second
  for (let j = -last; j <= last; j++) { // every sheet, and half way between each two
    const t = j * 32768 + (s.run >> 1), much = min(half - (abs(t) >> 8) + 128, 256); // how far up the pile it lies, and how much of it there is, 256 to all of it
    if (much <= 0) continue;
    const along = clip(div((t >> 8) * 128, half) + 128, 0, 256);
    const lum = (much * ((along * (256 - along) * 236) >> 14)) >> 8;
    const g = mul(swell, t, 65536), turned = mul(spin, t, 268435456);
    const blur = clip(mul(abs(t), haste, 65536) - 200, 0, 256); // a point that runs past too fast to follow
    let e = Q;
    for (let k = 9; k; k--) e = Q + div(mul(e, g, Q), k);
    const er = mul(e, sine((turned + 16384) & 65535), 16384), ei = mul(e, sine(turned & 65535), 16384), ar = er >> 12, ai = ei >> 12;
    const gr = mul(cx, Q - er, 67108864) + mul(cy, ei, 67108864), gi = mul(cy, Q - er, 67108864) - mul(cx, ei, 67108864), grow = e >> 8;
    for (let i = 0; i < N; i++) {
      if (!edge[i] || ((j & 1) && big[i] < SOLID)) continue;
      big[i] = 0;
      const x = zx[i], y = zy[i];
      const vx = clip(4096 + ((gr * x - gi * y) >> 14), -32000, 32000), vy = clip((gr * y + gi * x) >> 14, -32000, 32000), under = (vx * vx + vy * vy) >> 9;
      if (under < 64) continue;
      const ux = (ar * x - ai * y) >> 14, uy = (ar * y + ai * x) >> 14, over = div(2147483647, under);
      const X = mul(ux * vx + uy * vy, over, 268435456) + 2016 + (ax >> 2), Y = mul(uy * vx - ux * vy, over, 268435456) + 4064 + (ay >> 2); // where it lands, 64 to an LED
      if (X < -620 || Y < -620 || X > W * 64 + 560 || Y > H * 64 + 560) continue;
      const gap = mul(slip[i] * min(over, 262144), grow, 4294967296), r = clip((gap * fat) >> 10, SMALL, LARGE), room = keep[r >> 2] - i * 16; // the map shrinks what it carries by as much as it shrinks the step
      big[i] = r;
      if (room <= 0) continue;
      const apart = r < SOLID ? gap >> 3 : gap >> 4, loose = clip(div((apart - r) * 64, r), 0, 64), full = (((((lum * min((room * less[r >> 2]) >> 10, 256)) >> 8) * edge[i]) >> 8) * (16384 - loose * blur)) >> 14, hue = min((gap * 23) >> 8, 255);
      if (!full) continue;
      const out = r + 32, rim = div(8192, r), x0 = max((X - out + 63) >> 6, 0), x1 = min((X + out) >> 6, W - 1), y0 = max((Y - out + 63) >> 6, 0), y1 = min((Y + out) >> 6, H - 1);
      for (let yy = y0; yy <= y1; yy++) {
        const dy = yy * 64 - Y, rest = out * out - dy * dy;
        for (let xx = x0, o = yy * W + x0; xx <= x1; xx++, o++) {
          const dx = xx * 64 - X, d = rest - dx * dx;
          if (d <= 0) continue;
          const v = ((min((d * rim) >> 12, 256) * full) >> 8) * 256 + hue;
          if (v > lit[o]) lit[o] = v;
        }
      }
    }
  }
  for (let o = 0; o < W * H; o++) {
    const v = lit[o] >> 8, h = lit[o] & 255, c = !v ? 0 : h < 128 ? mix(near[v], mid[v], h * 2) : mix(mid[v], far[v], h * 2 - 256);
    display.setPixel(o & 63, o >> 6, c >>> 16, (c >> 8) & 255, c & 255);
  }
}
