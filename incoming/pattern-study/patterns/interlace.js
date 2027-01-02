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
// @knobs Late=-1..1, Throw=0.5..4.5, From=-1..1, Bands=-1..1
// Buttons: K3 tap throws the two pictures apart. In the frame it is pressed they begin to part, each to its own side, and a fifth of a second later they lie half a band from each other, so that there is no light left that both of them show and the whole fan is violet and vermilion. Then they slide back, and two thirds of a second after the tap they lie as they did. Tapped again at once they part less.
//
// Knob 1: Late. How far the odd lines are behind. At the bottom not at all, and there is no colour but the light itself, from violet far off to ivory in front. On the way up a rim opens on both sides of every band that moves, violet where it goes and vermilion where it was. At the top they are more than a second behind, a twist has gone by before the other picture has even seen it come, and the two colours take most of the panel.
// Knob 2: Throw. How many bands a twist pushes the strips aside. Down here it is a quarter of one, the strips are nearly straight and a twist is only a shiver that runs down them. Where it opens it is half a band, and light and dark change places. On the way up the bands are laid over in folds, more and steeper ones, and at the top a twist pushes them more than a whole band over.
// Knob 3: From. Where the bands come from. In the middle it is a point above the top left corner. On the way down it goes round to the left edge and they run across the panel, and on the way up it goes over the top to the right, and they come down from there.
// Knob 4: Bands. How many there are. Down here one or two fill the panel, and a twist is as large as the panel too. On the way up more and more of them come in from the sides, and at the top there are more than a dozen, as thin as a line far off.

const W = 64, H = 128, N = 136, TICK = 8, KEPT = 40, D = 360; // how many pendulums there are in a strip from the near end to the far one, how many milliseconds they are carried on at once, how many pictures of them are kept, every fourth, and how many half LEDs it is from the point they come from to the farthest corner
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const mul = (a, b, n) => floor((a * b) / 2 ** n); // what a 64 bit product holds, shifted down
const LOW = [-1, 0.5, -1, -1], HIGH = [1, 4.5, 1, 1];
const INK = [[70, 0, 255], [255, 64, 0], [160, 80, 255], [255, 238, 232]]; // the lines of now, the lines of a while ago, and what both of them show, far off and near
const LATE = [350, 105]; // how many milliseconds the one picture is behind the other: 455 in the middle of K1, and 1120 at its top
const TIE = 3775, PULL = 10937, DRAG = [26, 786, 400]; // how hard a pendulum is held by its two neighbours, 65536 to one, how hard it is pulled back to the nearest half turn, 2^24 to a half turn, and what slows it, everywhere, at the near end, where the twists have to run out, and against its neighbours
const WIND = 3277, GAP = [1100, 1500], BACK = 16384; // how fast the far end is wound on, how many milliseconds lie between two half turns, at the least and how many more, and how often it is wound back instead, 65536 to always
const TURN = [-4400, 9900, 52400], R = [22000, 6600], SWAY = [512, 520]; // where the bands come from: how far round from straight above, in the middle of K3, and how much more at its ends, 65536 to a full turn, and how much of that they lean. How far from the middle of the panel, 256 to an LED, and how much nearer from the side. And how far that point swings, and how far they lean with it
const DEEP = 1800, RATE = 105700, FINE = [58000, 65536]; // how many pendulums there are to an LED where the strips are one LED away from that point. How many bands there are to as many LEDs as it is away from it, 65536 to one, and how many times two as few at the bottom of K4 and as many at its top, 65536 to once
const PACE = [193, 211910, 157220, 129877]; // how fast the bands slide, 2^32 to a band in a millisecond, a thousandth of it, and how fast the point swings, 2^32 to a round
const THICK = [71, 103]; // from which row on a line is twice as thick, and twice as thick again
const SLANT = 110; // how much later a twist gets to the one side of the strips than to the other, 256 to as many LEDs along them as across
const KICK = 16384, PUSH = 190, SOON = [42, 62], REST = 1500; // how far a tap throws each picture, 65536 to a band, for how many milliseconds, how soon it is there and how soon it is back, and how long until it has all its strength again

export function setup(params) {
  const s = params.st = {
    at: new Int32Array(4), on: 0, part: 0, rem: 0, tick: 0, head: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    p: new Int32Array(N), v: new Int32Array(N), past: new Int16Array(KEPT * N), wind: 0, goal: 0, wait: 300, ph: new Uint32Array(4),
    kick: 0, lead: 0, aim: 0, hold: 0, rest: REST,
    hung: [new Int32Array(N), new Int32Array(N)], lies: [new Int32Array(D), new Int32Array(D)], rate: new Int32Array(D), lie: new Int32Array(D), ink: new Uint8Array(D * 9),
  };
  for (let i = 0; i < 4; i++) s.ph[i] = deal(s, 65536) * 65536;
  for (let n = 0; n < 1200; n++) swing(s);
  for (let i = 16; i < D; i++) { // which pendulum is that far from the point they come from, 256 to one, and how bright it is there
    s.lie[i] = clip(div(DEEP * 512, i) - 1792, 256, (N - 3) * 256);
    const x = clip(div((i - 20) * 256, 130), 0, 256), dim = (x * (768 - x)) >> 9, near = clip(div((i - 40) * 256, 180), 0, 256);
    for (let j = 0; j < 3; j++) s.ink[i * 9 + j] = (INK[0][j] * dim) >> 8, s.ink[i * 9 + 3 + j] = (INK[1][j] * dim) >> 8, s.ink[i * 9 + 6 + j] = ((INK[2][j] * 256 + (INK[3][j] - INK[2][j]) * near) * dim) >> 16;
  }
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
function then(s, k, ago, far) { // how they hung that many milliseconds ago, 32768 to a half turn, and every half turn between one and the near end counts for so many, 65536 to one
  const a = ago + TICK - s.rem - s.tick * TICK, n = a >> 5, out = s.hung[k], young = ((s.head - n + KEPT) % KEPT) * N, old = ((s.head - n - 1 + KEPT) % KEPT) * N;
  const f = a < 0 ? div((a + s.tick * TICK) * 32, s.tick * TICK) : a & 31; // since the last one was kept they have moved on
  for (let i = 0, was = 0, sum = 0, near = 0; i < N; i++) {
    const x = a < 0 ? s.p[i] >> 9 : s.past[young + i], hangs = x + (((((s.past[old + i] - x) << 16) >> 16) * f) >> 5);
    if (i) sum += ((hangs - was) << 16) >> 16;
    else near = hangs;
    was = hangs, out[i] = near + mul(sum, far, 16);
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
    const n = s.lie[i] >> 8, f = s.lie[i] & 255, b = hung[n];
    const a = hung[n - 1] - b, c = hung[n + 1] - b, d = hung[n + 2] - b;
    out[i] = b + ((f * (c - a + ((f * (2 * a + 4 * c - d + ((f * (d - a - 3 * c)) >> 8))) >> 8))) >> 9);
  }
}
export function draw(display, params) {
  const s = params.st, { rate, ink, lies } = s, [now, old] = lies;
  const k1 = s.at[0] + 65536, k3 = s.at[2], k4 = mul(s.at[3], FINE[s.at[3] < 0 ? 0 : 1], 16), ago = mul(k1, LATE[0] + mul(k1, LATE[1] * 2, 17), 16);
  const throws = s.at[1] >> 1;
  then(s, 0, 0, throws), then(s, 1, ago, throws), lay(s, 0), lay(s, 1);
  const turn = TURN[0] + mul(k3, TURN[1], 16), far = R[0] - ((R[1] * abs(sine(turn))) >> 14), lean = mul(turn, TURN[2], 16) + ((SWAY[1] * sine(s.ph[3] >>> 16)) >> 14);
  const vx = 8064 + ((far * sine(turn)) >> 14) + ((SWAY[0] * sine(s.ph[1] >>> 16)) >> 14), vy = 16256 - ((far * sine(turn + 16384)) >> 14) + ((SWAY[0] * sine(s.ph[2] >>> 16)) >> 14);
  const c = sine(lean + 16384), n = sine(lean), f = k4 & 65535, two = 65536 + mul(f, 43024 + mul(f, 22512, 16), 16), many = mul(RATE, k4 < 0 ? two >> -(k4 >> 16) : two << (k4 >> 16), 16);
  for (let i = 16; i < D; i++) rate[i] = div(many * 512, i); // how many bands there are to an LED, 2^24 to one
  const moved = [(s.ph[0] >>> 16) + s.kick, ((s.ph[0] - PACE[0] * 1000 * ago) >>> 16) - s.kick];
  const de = (((c * SLANT) >> 8) - n) >> 6;
  for (let y = 0; y < H; y++) {
    const k = ((y >> ((y >= THICK[0] ? 1 : 0) + (y >= THICK[1] ? 1 : 0))) & 1) ^ 1, Y = y * 256 - vy; // which picture the line belongs to, 0 to the one of now
    for (let x = 0; x < W; x += 4) { // four LEDs at a time, and what hardly changes from one to the next is worked out in the middle of them
      const X = x * 256 + 384 - vx, d = (Y * c - X * n) >> 14, l = (X * c + Y * n) >> 14, i = d >> 7;
      if (i < 24) continue; // too far off to see
      const r = rate[i], more = rate[i + 1] - r, across = r >> 8, along = clip(mul(l, more * 2, 16), -65535, 65535); // how many bands there are to an LED either way, 65536 to one
      const u = mul(l, r + ((more * (d & 127)) >> 7), 16), du = (across * c - along * n) >> 14, e = d + ((l * SLANT) >> 8);
      const mine = edge(lies[k], e, across, along), other = edge(lies[1 - k], e, across, along);
      for (let z = 0, t = -3; z < 4; z++, t += 2) {
        const v = u + ((du * t) >> 1), w = clip(e + ((de * t) >> 1), 2048, (D - 2) * 128); // a twist runs down them askew, and gets to the one side first
        const a = part(lies[k], w, v + moved[k], mine), both = min(a, part(lies[1 - k], w, v + moved[1 - k], other)), one = a - both; // where the other one is lit too it has the light of both
        const q = ((d - ((n * t) >> 7)) >> 7) * 9 + 6, o = q - 6 + k * 3;
        display.setPixel(x + z, y, (ink[o] * one + ink[q] * both) >> 8, (ink[o + 1] * one + ink[q + 1] * both) >> 8, (ink[o + 2] * one + ink[q + 2] * both) >> 8);
      }
    }
  }
}
function edge(lies, e, across, along) { // how soon it gets dark there, 4194304 over how many bands there are to an LED, and how many too many for it to tell them apart, 256 to all
  const j = clip(e, 2048, (D - 2) * 128) >> 7, more = lies[j + 1] - lies[j], x = min(abs(across + ((more * SLANT) >> 7)), 65535), y = min(abs(along + more * 2), 65535);
  const most = max(x, y), fine = max(most, ((most * 7) >> 3) + (min(x, y) >> 1)) + 1;
  return [div(4194304, fine), clip((fine - 32768) >> 7, 0, 256)];
}
function part(lies, e, u, [soon, blur]) { // how much of an LED is lit there, 256 to all of it
  const at = lies[e >> 7], here = u + at + (((lies[(e >> 7) + 1] - at) * (e & 127)) >> 7), h = here & 32767, near = min(h, 32768 - h);
  const v = clip(128 + (((here & 32768 ? -near : near) * soon) >> 14), 0, 256);
  return v + (((128 - v) * blur) >> 8);
}
