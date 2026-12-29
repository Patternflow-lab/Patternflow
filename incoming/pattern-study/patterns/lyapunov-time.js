// ===== Patternflow pattern =====
// Title:   Lyapunov Time
// Family:  hardrods
// Idea:    The same thing happens 128 times over, once on every line of LEDs. Five bodies run round a ring and knock into each other and nothing is lost. One line has been picked, and every other line started out a hair away from it, the further off the more. The bodies are not drawn. What is lit is only what does not agree: from where the picked line has a body now to where this line has it, in red where it lags behind and in ash and white where it is ahead. So what is alike is black, and out of the picked line two fans open, up and down. They grow until lines that lie next to each other no longer agree either and the edge breaks. Then another line is picked, and in that one frame all of the panel is measured against it and turns over. It falls shut in a third of a second and starts to open again.
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 783, sheet 785; two motions that start all but alike part at a rate that A. M. Lyapunov put a number to (1892), and his time is how long it is until nothing can be said of the one from the other. The bodies are hard rods on a ring, the gas that can be worked out on paper, and L. Boltzmann's molecular chaos (1872) is what is left of them after enough meetings. Sheet 762, Reversibility, played one such crowd backwards, and here that is only how the next lot is set out
// Round:   785
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Runs=0..2, Crowd=0..1, Lean=0.06..1
// Buttons: K2 tap picks another line at once, and the others have been parting from it for a second already, so the fans stand wide open in the frame it is pressed. In a quick roll of taps the ones in between hold the picture where it is
//
// Knob 1: how far the light reaches from the picked line's body. All the way to the left there is only an LED and a half of it, out at the tip, and the panel is black with thin bent lines on it. It opens where the light goes just as far as the two are apart. To the right it is thrown past that, up to three times as far, until the fans lie over each other as large flat fields
// Knob 2: how many of the 128 are run. All the way to the left there are four, each thirty-two lines tall, and the picture is made of blocks. To the right each block comes apart into four steps that drift away from each other, half way there are sixteen steps, and then those come apart in turn. It opens all the way to the right, where every line has its own and the edges are straight
// Knob 3: how much of the ring is seen. It opens where the ring is 104 LEDs round, more than the panel is wide, so one or two of the three heavy bodies are in it. To the right it is seen from further off until it is 28 LEDs round and seven fans stand side by side, slim ones
// Knob 4: how far each line is pushed over against the one above it. It opens all the way to the left, where the picked line's bodies stand as upright edges. All the way to the right they lie over at more than an LED a line and the fans are splinters across the panel
//
// Everything after this line is whole numbers, and firmware does the same sums. Every frame plays every line again from when they were all alike, so no knob has to wait. Only what the lines were apart when the last one was picked is kept, for as long as it takes to fall shut.
const W = 64, H = 128, N = 5, ONE = 1 << 20, RING = 1 << 14, SPEED = 240, HAIR = 900, MOST = 160, AHEAD = 400000, WIDE = 1000000, SHUT = 380000, REST = 420000, SOON = 1400000, TERM = 2600000, TORN = 1;
const MASS = [10, 1, 13, 1, 9], ALL = 34; // three heavy ones and two light ones between them
const LOW = [-256, 0, 0, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const INKS = [[[0, 0, 0], [50, 50, 66], [132, 132, 152], [214, 212, 220], [255, 253, 250]], [[0, 0, 0], [70, 0, 28], [206, 14, 60], [255, 120, 96], [255, 240, 220]]]; // ahead of the picked one, and behind it
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const mid5 = (a, b, c, d, e) => { const f = max(min(a, b), min(d, e)), g = min(max(a, b), max(d, e)); return max(min(f, g), min(max(f, g), c)); };
const until = (gap, r) => (r > 0 ? Math.floor(max(0, gap) * 65536 / r) : 1 << 30); // how long a gap lasts that closes at r

function run(s, c, left) { // the whole of one run from when they were all alike, 65536 to 1.05 s
  const { x, v } = s, d = (c * HAIR) >> 5;
  for (let i = 0; i < N; i++) x[i] = s.x0[i], v[i] = s.v0[i] + ((d * s.hair[i]) >> 8);
  for (let n = 0; n < MOST; n++) {
    let soon = left, who = -1;
    for (let i = 0; i < N; i++) { // the last of them runs into the first again, there are no walls
      const j = i ? i - 1 : N - 1, t = until(x[i] - x[j] + (i ? 0 : ONE), v[j] - v[i]);
      if (t < soon) soon = t, who = i;
    }
    for (let i = 0; i < N; i++) x[i] += Math.floor(v[i] * soon / 65536);
    left -= soon;
    if (who < 0) return;
    const a = who ? who - 1 : N - 1, both = (2 * (MASS[a] * v[a] + MASS[who] * v[who]) / (MASS[a] + MASS[who])) | 0; // nothing is lost when two of them meet
    v[a] = both - v[a], v[who] = both - v[who];
  }
}
const mid = (y, h) => ((y / h) | 0) * h * 256 + h * 128; // the middle of the block a line is in, 256 to a line
function row(k, y) { // which run is seen there: blocks of 32 lines come apart into four each and those into single ones, and the pieces of one start out alike
  const fine = k > 255, f = fine ? k * 2 - 512 : k * 2;
  return (mid(y, fine ? 8 : 32) * (512 - f) + mid(y, fine ? 1 : 8) * f) >> 9;
}
const kin = (s, at) => ((at - s.from) * s.deep) >> 10; // how unlike the picked one that run is, 256 to a line
function pick(s, ago) { // one run is picked, and what the others are ahead of it or behind it is what is seen from there on
  const { x, v, x0, v0, hair, gap, shown } = s, y = 24 + roll(s, 80), at = row(s.k[1], y);
  run(s, kin(s, at), s.since >> 4);
  let e = 0, on = 0;
  for (let i = 0; i < N; i++) on += MASS[i] * v[i];
  on = (on / ALL) | 0;
  for (let i = 0; i < N; i++) v[i] -= on; // as many go one way as the other
  for (let i = 0; i < N; i++) e += MASS[i] * (v[i] >> 9) * (v[i] >> 9);
  const now = max(1, root((e / ALL) | 0));
  for (let i = 0; i < N; i++) x0[i] = x[i], v0[i] = -((v[i] * SPEED / now) | 0);
  run(s, 0, ago >> 4); // it is played backwards for a while, and the others are to have been like it since then
  const turns = Math.floor(x[0] / ONE) * ONE;
  const odd = roll(s, 2) * 4, way = roll(s, 2) ? 1 : -1;
  for (let i = 0; i < N; i++) x0[i] = x[i] - turns, v0[i] = -v[i], hair[i] = i === odd ? (128 + roll(s, 129)) * way : ((160 + roll(s, 161)) * -way); // one of the heavy ones is pushed the other way, or all of the light would lie to one side
  for (let i = 0; i < 3; i++) for (let u = 0, it = shown[y * 3 + i]; u < H; u++) gap[u * 3 + i] = clip(shown[u * 3 + i] - it, -RING, RING);
  s.from = at, s.since = ago, s.shut = 0;
}
export function setup(params) {
  const ints = (n) => new Int32Array(n);
  const s = params.st = { x: ints(N), v: ints(N), x0: ints(N), v0: ints(N), hair: ints(N), k: Int32Array.of(0, 512, 0, 15), ink: ints(512), wall: ints(3), was: ints(3), lead: ints(H * 3), gap: ints(H * 3), shown: ints(H * 3), line: new Uint8ClampedArray(W * 3), base: 0, from: 16384, since: 0, last: 0, shut: 0, lean: 0, span: 104, deep: 1024, torn: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let z = 0; z < 2; z++) for (let i = 0; i < 256; i++) {
    const lit = 220 + ((i * 803) >> 8), j = lit >> 8, f = lit & 255, ramp = INKS[z];
    for (let c = 0; c < 3; c++) s.ink[z * 256 + i] = s.ink[z * 256 + i] * 256 + ((ramp[j][c] * (256 - f) + ramp[min(4, j + 1)][c] * f) >> 8);
  }
  for (let i = 0; i < N; i++) s.x0[i] = (((i * 256 + 50 + roll(s, 156)) * ONE) / (N * 256)) | 0, s.v0[i] = (80000 + roll(s, 260000)) * (roll(s, 2) ? 1 : -1);
  s.base = roll(s, RING), pick(s, WIDE), s.last = s.shut = REST;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.lean = ((k[3] - 15) * (1220 - k[3]) / 964) | 0, s.span = (26624 / (256 + ((k[2] * (1280 - k[2]) >> 10) * 695 >> 8))) | 0, s.deep = 1024 + k[2] * 2; // how many LEDs the ring takes up, and as it is seen from further off so are the runs
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.since += us, s.last = min(s.last + us, REST), s.shut = min(s.shut + us, REST);
  const hit = input && input.btnPressed && input.btnPressed[1];
  if (hit && s.last >= REST) pick(s, WIDE), s.last = 0, s.shut = REST; // they are wide apart in the frame it is pressed
  else if (hit) s.gap.set(s.shown), s.shut = 0; // in a quick roll of taps the next ones hold it where it is
  else if (s.since >= TERM || s.since > SOON && s.torn > TORN) pick(s, AHEAD);
}
export function draw(display, params) {
  const s = params.st, { x, k, lead, ink, line, wall, was, span, gap, shown } = s, all = span * 256, reach = k[0] > 0 ? 256 + k[0] * 2 : 256, dim = (31457280 / (span * reach)) | 0;
  const thin = k[0] < 0 ? 256 + ((k[0] * 256 - k[0] * k[0]) >> 9) : 256, t = (max(0, SHUT - s.shut) / 1485) | 0, shut = (t * t) >> 8; // what they were apart when it was picked closes in 0.38 s
  run(s, 0, s.since >> 4);
  for (let i = 0; i < 3; i++) wall[i] = x[i * 2] >> 6;
  s.torn = 0;
  for (let y = 0, last = -1; y < H; y++) {
    const at = row(k[1], y);
    if (at !== last) run(s, kin(s, at), s.since >> 4), last = at;
    for (let i = 0; i < 3; i++) lead[y * 3 + i] = clip((x[i * 2] >> 6) - wall[i], -RING, RING);
  }
  for (let y = 0; y < H; y++) {
    const off = s.base + ((((y - 64) * s.deep) >> 10) * s.lean); // how far that line is pushed over, 16384 to the ring
    line.fill(0);
    for (let i = 0; i < 3; i++) { // light goes from where the picked one has it to where this one has it, and the two light ones are not shown
      const o = y * 3 + i, now = mid5(lead[max(i, o - 6)], lead[max(i, o - 3)], lead[o], lead[min(381 + i, o + 3)], lead[min(381 + i, o + 6)]); // of the five lines round it the middle one, so that one stray line does not fray the edge
      if (y && abs(now - was[i]) > 640) s.torn++; // lines next to each other no longer agree
      was[i] = now;
      const it = shown[o] = now + (((gap[o] - now) * shut) >> 8), wide = abs(it), side = it > 0 ? 0 : 256, far = min(all - 256, (wide * reach >> 8) * span >> 6);
      const tail = k[0] < 0 ? max(384, (far * thin) >> 8) : max(256, far), front = (((wall[i] - off) & (RING - 1)) * span >> 6) + 8192 + (it > 0 ? far : -far), left = it > 0 ? front - tail : front;
      for (let lo = left - Math.floor((left + tail) / all) * all; lo < W * 256; lo += all) {
        const hi = lo + tail, from = it > 0 ? hi - far : lo + far;
        for (let u = max(0, lo >> 8), end = min(W, (hi + 255) >> 8), o = u * 3; u < end; u++, o += 3) {
          const p = min(hi, u * 256 + 256) - max(lo, u * 256), tone = ink[side + min(255, ((abs(u * 256 + 128 - from) * dim >> 8) + wide * 5) >> 8)]; // the further apart the brighter
          if (p > 255) line[o] = tone >> 16, line[o + 1] = (tone >> 8) & 255, line[o + 2] = tone & 255; // most LEDs are covered whole
          else line[o] += ((tone >> 16) - line[o]) * p >> 8, line[o + 1] += (((tone >> 8) & 255) - line[o + 1]) * p >> 8, line[o + 2] += ((tone & 255) - line[o + 2]) * p >> 8;
        }
      }
    }
    for (let u = 0, o = 0; u < W; u++, o += 3) display.setPixel(u, y, line[o], line[o + 1], line[o + 2]);
  }
}
