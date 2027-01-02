// ===== Patternflow pattern =====
// Title:   Interlace
// Family:  interlace
// Idea:    A television used to draw the even lines of a picture first and the
//          odd ones after, a sixtieth of a second later. Here the odd lines
//          are half a second late. Both carry the same bands, which run
//          towards the eye from a point outside the panel, black and lit by
//          turns. The bands are long strips laid out side by side and wound
//          from the far end, half a turn at a time. Each half turn runs down
//          them as a twist, and where it has been, black lies where the light
//          was. The even lines have seen it already and the odd ones have
//          not, so between the two there is violet on the one and vermilion on
//          the other. Where nothing has moved for half a second they agree,
//          and there is only ivory and black.
//          (Interlaced scan. The strips are a chain of pendulums, the
//          sine-Gordon equation, and the twists are its kinks. From memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 834, sheet 836
// Round:   836
// ===============================
// @matrix 64x128
// @knobs Late=-1..1, Line=1..5, From=-1..1, Bands=-1..1
// Buttons: K3 tap throws the two pictures apart.

const W = 64, H = 128, N = 136, TICK = 8, KEPT = 64, D = 360; // how many pendulums there are in a strip from the near end to the far one, how many milliseconds they are carried on at once, how many pictures of them are kept, every fourth, and how many half LEDs it is from the point they come from to the farthest corner
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const mul = (a, b, n) => floor((a * b) / 2 ** n); // what a 64 bit product holds, shifted down
const LOW = [-1, 1, -1, -1], HIGH = [1, 5, 1, 1];
const INK = [[74, 8, 255], [255, 58, 0], [255, 170, 110], [255, 236, 208]]; // the lines of now, the lines of a while ago, and what both of them show, far off and near
const LATE = [350, 105]; // how many milliseconds the one picture is behind the other: 455 in the middle of K1, and 1120 at its top
const TIE = 3775, PULL = 10937, DRAG = [26, 786, 400]; // how hard a pendulum is held by its two neighbours, 65536 to one, how hard it is pulled back to the nearest half turn, 2^24 to a half turn, and what slows it, everywhere, at the near end, where the twists have to run out, and against its neighbours
const WIND = 3277, GAP = [800, 1700], BACK = 16384; // how fast the far end is wound on, how many milliseconds lie between two half turns, at the least and how many more, and how often it is wound back instead, 65536 to always
const TURN = [-4400, 9900, 52400], R = [22000, 6600], SWAY = [512, 520]; // where the bands come from: how far round from straight above, in the middle of K3, and how much more at its ends, 65536 to a full turn, and how much of that they lean. How far from the middle of the panel, 256 to an LED, and how much nearer from the side. And how far that point swings, and how far they lean with it
const DEEP = 1800, RATE = 105700, FINE = [52000, 81920]; // how many pendulums there are to an LED where the strips are one LED away from that point. How many bands there are to as many LEDs as it is away from it, 65536 to one, and how many times two as few at the bottom of K4 and as many at its top, 65536 to once
const PACE = [193, 211910, 157220, 129877]; // how fast the bands slide, 2^32 to a band in a millisecond, a thousandth of it, and how fast the point swings, 2^32 to a round
const SLANT = 110; // how much later a twist gets to the one side of the strips than to the other, 256 to as many LEDs along them as across
const KICK = 14000, PUSH = 190, SOON = [42, 62], REST = 1500; // how far a tap throws each picture, 65536 to a band, for how many milliseconds, how soon it is there and how soon it is back, and how long until it has all its strength again

export function setup(params) {
  const s = params.st = {
    at: new Int32Array(4), on: 0, part: 0, rem: 0, tick: 0, head: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    p: new Int32Array(N), v: new Int32Array(N), past: new Int16Array(KEPT * N), wind: 0, goal: 0, wait: 300, ph: new Uint32Array(4),
    kick: 0, lead: 0, aim: 0, hold: 0, rest: REST,
    hung: [new Int16Array(N), new Int16Array(N)], lies: [new Int16Array(D), new Int16Array(D)], rate: new Int32Array(D), ink: new Uint8Array(D * 9),
  };
  for (let i = 0; i < 4; i++) s.ph[i] = deal(s, 65536) * 65536;
  for (let n = 0; n < 1200; n++) swing(s);
}

function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return ((h >>> 16) * n) >>> 16;
}
function sine(p) { // 65536 to a full turn, 16384 to one
  const half = p & 32767, t = half > 16384 ? 32768 - half : half, u = (t * t) >> 14;
  const v = min((t * (25733 + ((u * (((u * 1191) >> 14) - 10539)) >> 14))) >> 14, 16384);
  return p & 32768 ? -v : v;
}

function swing(s) { // one tick of the pendulums, 2^24 to a half turn. They go round and round, and so do the numbers
  const { p, v } = s;
  s.wait -= TICK;
  if (s.wait <= 0) s.goal = (s.goal + (deal(s, 65536) < BACK ? -16777216 : 16777216)) | 0, s.wait += GAP[0] + deal(s, GAP[1]);
  s.wind = (s.wind + mul((s.goal - s.wind) | 0, WIND, 16)) | 0, p[N - 1] = s.wind;
  for (let i = 0; i < N - 1; i++) {
    const tie = ((p[i ? i - 1 : 0] - p[i]) | 0) + ((p[i + 1] - p[i]) | 0);
    v[i] += mul(tie, TIE, 16) - ((PULL * sine(p[i] >> 8)) >> 14) - mul(v[i], DRAG[0] + max(5 - i, 0) * DRAG[1], 16);
  }
  for (let i = 0, was = v[0]; i < N - 1; i++) { // a neighbour that swings faster takes them along, or the twists would leave ripples behind
    const mine = v[i];
    v[i] += mul(was + v[min(i + 1, N - 2)] - 2 * mine, DRAG[2], 16), was = mine, p[i] = (p[i] + v[i]) | 0;
  }
  s.tick = (s.tick + 1) & 3;
  if (s.tick) return;
  s.head = (s.head + 1) % KEPT;
  for (let i = 0; i < N; i++) s.past[s.head * N + i] = p[i] >> 9;
}
function then(s, k, ago) { // how they hung that many milliseconds ago, 32768 to a half turn
  const a = ago + TICK - s.rem - s.tick * TICK, n = a >> 5, out = s.hung[k], young = ((s.head - n + KEPT) % KEPT) * N, old = ((s.head - n - 1 + KEPT) % KEPT) * N;
  const f = a < 0 ? div((a + s.tick * TICK) * 32, s.tick * TICK) : a & 31; // since the last one was kept they have moved on
  for (let i = 0; i < N; i++) {
    const x = a < 0 ? s.p[i] >> 9 : s.past[young + i];
    out[i] = x + (((((s.past[old + i] - x) << 16) >> 16) * f) >> 5);
  }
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
  for (let i = 0; i < 4; i++) s.ph[i] += PACE[i] * (i ? 1 : 1000) * ms;
  for (s.rem += ms; s.rem >= TICK; s.rem -= TICK) swing(s);
  s.rest = min(s.rest + ms, REST);
  if (input && input.btnPressed && input.btnPressed[2]) s.aim = s.kick + div((KICK - s.kick) * s.rest, REST), s.hold = PUSH, s.rest = 0;
  const to = s.hold > 0 ? s.aim : 0, soon = ms + SOON[s.hold > 0 ? 0 : 1], lead = to - s.lead;
  s.lead = abs(lead) < 24 ? to : s.lead + div(lead * ms, soon);
  const d = s.lead - s.kick;
  s.kick = abs(d) < 24 ? s.lead : s.kick + div(d * ms, soon), s.hold = max(s.hold - ms, 0);
}

function lay(s, k) { // the bands of one of the two pictures, by how far it is from the point they come from
  const hung = s.hung[k], out = s.lies[k];
  for (let i = 16; i < D; i++) {
    const q = clip(div(DEEP * 512, i) - 1792, 256, (N - 3) * 256), n = q >> 8, f = q & 255, b = hung[n];
    const a = ((hung[n - 1] - b) << 16) >> 16, c = ((hung[n + 1] - b) << 16) >> 16, d = ((hung[n + 2] - b) << 16) >> 16;
    out[i] = b + ((f * (c - a + ((f * (2 * a + 4 * c - d + ((f * (d - a - 3 * c)) >> 8))) >> 8))) >> 9);
  }
}
function part(u, fine) { // how much of an LED is lit there, 256 to all of it, and how many bands there are to an LED, 65536 to one
  const r = u & 65535, side = r < 32768 ? 1 : -1, h = r & 32767, in_ = min(h, 32768 - h) * side;
  const v = in_ >= fine ? 256 : in_ <= -fine ? 0 : clip(128 + div(in_ * 256, fine), 0, 256);
  return fine > 22938 ? v + (((128 - v) * min((fine - 22938) >> 7, 256)) >> 8) : v;
}
export function draw(display, params) {
  const s = params.st, { rate, ink, lies } = s, [now, old] = lies;
  const k1 = s.at[0] + 65536, k3 = s.at[2], k4 = mul(s.at[3], FINE[s.at[3] < 0 ? 0 : 1], 16), ago = mul(k1, LATE[0] + mul(k1, LATE[1] * 2, 17), 16);
  then(s, 0, 0), then(s, 1, ago), lay(s, 0), lay(s, 1);
  const turn = TURN[0] + mul(k3, TURN[1], 16), far = R[0] - ((R[1] * abs(sine(turn))) >> 14), lean = mul(turn, TURN[2], 16) + ((SWAY[1] * sine(s.ph[3] >>> 16)) >> 14);
  const vx = 8064 + ((far * sine(turn)) >> 14) + ((SWAY[0] * sine(s.ph[1] >>> 16)) >> 14), vy = 16256 - ((far * sine(turn + 16384)) >> 14) + ((SWAY[0] * sine(s.ph[2] >>> 16)) >> 14);
  const c = sine(lean + 16384), n = sine(lean), f = k4 & 65535, two = 65536 + mul(f, 43024 + mul(f, 22512, 16), 16), many = mul(RATE, k4 < 0 ? two >> -(k4 >> 16) : two << (k4 >> 16), 16);
  for (let i = 16; i < D; i++) { // how many bands there are to an LED, 2^24 to one, and how bright it is there
    rate[i] = div(many * 512, i);
    const x = min(div((i - 16) * 256, 140), 256), dim = (x * (768 - x)) >> 9, near = clip(div((i - 40) * 256, 180), 0, 256);
    for (let j = 0; j < 3; j++) ink[i * 9 + j] = (INK[0][j] * dim) >> 8, ink[i * 9 + 3 + j] = (INK[1][j] * dim) >> 8, ink[i * 9 + 6 + j] = ((INK[2][j] * 256 + (INK[3][j] - INK[2][j]) * near) * dim) >> 16;
  }
  const wide = ((s.at[1] - 65536) * 7) >> 5, slide = s.ph[0] >>> 16, slid = (s.ph[0] - PACE[0] * 1000 * ago) >>> 16;
  for (let y = 0; y < H; y++) {
    let w = (y & 1) * 256; // which picture the line belongs to, 256 to the one of now. They are twice as thick from a seam on that comes up from below, and again from the next
    for (let j = 1; j < 5; j++) w += ((((y >> j) & 1) * 256 - w) * clip(y * 256 - 24320 - j * 8192 + wide, 0, 256)) >> 8;
    const Y = y * 256 - vy;
    for (let x = 0; x < W; x++) {
      const X = x * 256 - vx, d = (Y * c - X * n) >> 14, l = (X * c + Y * n) >> 14, i = d >> 7;
      if (i < 16) continue; // too far off to see
      const g = d & 127, r0 = rate[i], r1 = rate[i + 1] - r0, u = mul(l, r0 + ((r1 * g) >> 7), 16), across = r0 >> 8, along = mul(l, r1 * 2, 16);
      const e = clip(d + ((l * SLANT) >> 8), 2048, (D - 2) * 128), j = e >> 7, h = e & 127; // a twist runs down them askew, and gets to the one side first
      const a0 = now[j], a1 = ((now[j + 1] - a0) << 16) >> 16, b0 = old[j], b1 = ((old[j + 1] - b0) << 16) >> 16;
      const a = part(u + a0 + ((a1 * h) >> 7) + slide + s.kick, steep(abs(across + ((a1 * SLANT) >> 7)), abs(along + a1 * 2)));
      const b = part(u + b0 + ((b1 * h) >> 7) + slid - s.kick, steep(abs(across + ((b1 * SLANT) >> 7)), abs(along + b1 * 2)));
      const same = min(a, b), both = same * 256, one = (a - same) * w, other = (b - same) * (256 - w), o = i * 9;
      display.setPixel(x, y, (ink[o] * one + ink[o + 3] * other + ink[o + 6] * both) >> 16, (ink[o + 1] * one + ink[o + 4] * other + ink[o + 7] * both) >> 16, (ink[o + 2] * one + ink[o + 5] * other + ink[o + 8] * both) >> 16);
    }
  }
}
function steep(a, b) { const m = max(a, b); return max(m, ((m * 7) >> 3) + (min(a, b) >> 1)) + 1; } // how long the way a, b is, to one in thirty
