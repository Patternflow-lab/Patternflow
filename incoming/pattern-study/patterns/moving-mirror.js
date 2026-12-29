// ===== Patternflow pattern =====
// Title:   Moving Mirror
// Family:  movingmirror
// Idea:    A mirror swings inside the panel and cuts it into two rooms of light. The picture is what goes on in them, written down a row at a time with the newest row at the bottom. Light that meets the mirror as it comes is pressed together and burns cream, light that meets it as it goes is drawn out and cools to petrol blue. Where the swing keeps time with the trip across a room, all the light in it is swept into one hard beam, and where it does not the beams lie woven through each other
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 774, sheet 776. Light shut in with a mirror that moves is Gerald T. Moore's of 1970, and where a swinging mirror was when it met the light is Johannes Kepler's equation of 1609 with a mirror for the planet. That a swing pulls the light into step with it is what Vladimir Arnold worked out for maps of a circle in 1961
// Round:   776
// ===============================
// @matrix 64x128
// @knobs Hang=-1..1, Swing=0..6, Glass=-1..1, Slow=-1..2
// Buttons: K1 tap brings the mirror to a stop and sends it swinging the other way about, and the light has to fall into step again
// Knob 1: where the mirror hangs, from past the left wall, where the light is quick to turn and weaves a net of five beams, to past the right one, where a single beam has all the room
// Knob 2: how hard the mirror swings, from hardly at all, a still weave, to so hard that the light is swept into bundles of fine ribbons
// Knob 3: the glass in front of the rooms, from one that slows the light in the middle and rounds the beams into cells to one so thick that every beam sags into a bow
// Knob 4: how slow the light is, from quick zigzags lying down to ribbons that stand nearly upright
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 33333, TURN = 1048576, PLACES = 512; // thirty steps a second, two swings of the mirror, and how many places of them are worked out
const KEPT = 130, HASTE = 400, EVEN = 1066, WAKE = 200; // what a trip costs the light, 256 for half of it, the most it costs while a hand is moving the mirror, how much light there is on the whole, and how much of its waves a trip leaves as they were, 256 for all
const BLUR = 40, THIN = 220, HURRY = 2200; // how far a wave may be moved in a step before it is blurred, 1024 to one, how sharp it has to be to be drawn whole, and how far the picture may carry it in a step, 65536 to one
const HANG = [-2816, 0, 4096, 7424, 10752, 12544, 14336, 16768, 19200], KEEP = [3840, 4096, 6144, 7424, 10752, 12416, 14080, 16000, 17920], ROAM = 1500; // K1's stops, how far from the left wall the mirror hangs, 256 to an LED, how wide a room its swing keeps time with, and how far it drifts
const PUSH = [1200, 5400, 6200, 7000, 8000, 9400, 11000], LONG = [24576, 14336, 11776, 10240, 8704, 6656, 4096], WIDE = [0, 0, 0, 3000, 6000, 9400, 12800], OCTAVE = 11000; // K2's, how fast it swings, 16384 for the light itself, how long the light's own wave is, 256 to an LED, how much of the swing is the one half as fast, 16384 for all of it, and how much of it comes by itself
const ARCH = [400, 170, 60, 40, 30, 0, 0, 0, -280], RIPPLE = [0, 130, 50, 30, 0], SAG = [0, 0, 0, 0, 0, 480, 700, 920, 1150], BREATH = 70; // K3's, how much slower the light is in the middle of the panel and in two places, 256 for as much as lets it stand still, how much later the middle is than the sides, 1024 for as long as light takes across two thirds of the panel, and how much of the first comes and goes by itself
const SLOW = [115, 180, 256, 360, 530, 820, 1300], RUN = [126, 158, 184, 200, 212, 224, 236], ROUND = [1130, 744]; // K4's, how many rows down the light takes to go so far across, 256 for one to one, how far the picture goes in a step, 256 to a row, and how fast the two slow turns go that everything drifts by, 1048576 to a turn
const INK = [0, 0, 0, 0, 10, 24, 0, 36, 60, 0, 104, 110, 50, 190, 150, 255, 236, 190, 255, 250, 235]; // from no light to all of it
const LOW = [-256, 0, -256, -256], HIGH = [256, 1536, 256, 512], FAST = [6, 16, 10, 8], SHARE = 208; // the knobs' ends, 256 for one, how far each may go in a step, and how much of that they share between them, 256 for all of it
const LINE = 832, BACK = [60416, 44032]; // how many halves of an LED light is worked out for along its way, and how long before it crosses the middle of the panel that starts, on its way out and on its way home
const { abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
export function setup(params) {
  const ints = (n) => new Int32Array(n), some = (n, k) => Array.from({ length: n }, () => ints(k)), chance = (bits) => Math.floor(Math.random() * 4294967296) >>> bits;
  const s = params.st = {
    ink: new Uint8Array(768), tone: new Uint8Array(480), two: ints(256), sine: ints(PLACES), sway: ints(PLACES), haste: ints(PLACES), go: ints(PLACES), gain: ints(PLACES), next: ints(PLACES), raw: ints(PLACES), lamp: ints(PLACES), edge: ints(PLACES),
    sum: some(2, PLACES), high: some(2, PLACES), rise: some(2, PLACES), phase: some(4, PLACES), pace: some(4, PLACES), line: some(4, LINE), k: ints(4), want: ints(4), turns: ints(4), slow: ints(2), back: ints(2), one: ints(2), rush: ints(2), first: 1, us: 0, at: 0, wave: 0, flip: 256, goal: 256, ask: 0, turn: 0, down: 0, slope: 256, run: 0, sag: 0, arch: 0, grain: 0,
  };
  let x = 268435456, y = 0;
  for (let i = 0; i < PLACES; i++) { // a turn in 512 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16775953 - y * 205882) / 16777216);
    y = Math.floor((y * 16775953 + x * 205882) / 16777216), x = u;
  }
  for (let i = 0, v = 16777216; i < 256; i++) s.two[i] = (v + 32768) >> 16, v = Math.floor((v * 16822705) / 16777216); // 256 to 512, each the last times the 256th root of two
  for (let i = 0; i < 480; i++) { // how bright so much light looks, as much again for each time it doubles, and from 256 on for every eighth
    let v = 256 + (((i < 256 ? i : (i - 224) * 8) * 410) >> 4), n = 0, j = 0;
    while (v >= 512) v >>= 1, n++;
    while (j < 255 && s.two[j + 1] <= v) j++;
    s.tone[i] = min(255, ((n * 256 + j) * 170) >> 10);
  }
  for (let i = 0; i < 256; i++) { const v = i * 6, j = min(5, v >> 8), g = v - (j << 8); for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (INK[j * 3 + z] * (256 - g) + INK[j * 3 + 3 + z] * g) >> 8; }
  for (let m = 0; m < 2; m++) s.sum[m].fill(EVEN), s.rise[m].fill(256);
  s.at = chance(12), s.wave = chance(16), s.slow[0] = chance(11), s.slow[1] = chance(11);
}
const raise = (s, x) => { x = clip(x, -2048, 1535); const v = s.two[x & 255], n = x >> 8; return n < 0 ? v >> -n : v << n; }; // two to the power of x, 256 for one either way
const fine = (v) => (v < THIN ? ((v * v) / THIN) | 0 : min(16384, v)); // a wave as close as the LEDs are is let go
const apart = (a) => abs(((a + 32768) & 65535) - 32768); // how far round a wave two places are
const between = (t, y) => { const z = y >> 11, v = t[z]; return v + (((t[(z + 1) & 511] - v) * (y & 2047)) >> 11); };
function lay(s) { // the light in the two rooms a step on, from what it was a trip before and where the mirror was when it met it
  const { k, sine, sway, haste, go, gain, next, raw, lamp, edge } = s;
  const c = pick(HANG, k[0] + 256, 6) + ((((sine[(s.slow[1] >> 11) & 511] * ROAM) >> 14) * (256 - abs(k[0]))) >> 8);
  const per = pick(KEEP, k[0] + 256, 6) * 2, turn = s.turn = (134217728 / per) | 0; // how far light gets in a swing, 256 to an LED, and how much of two swings an LED is
  const hard = pick(PUSH, k[1], 8), push = ((hard + ((sine[(s.slow[0] >> 11) & 511] * (hard >> 2)) >> 14)) * s.flip) >> 8, far = (push * 10430) >> 10; // how fast it swings at most, and how far, in turns
  const wide = max(pick(WIDE, k[1], 8), (sine[((s.slow[0] + s.slow[1]) >> 12) & 511] * OCTAVE) >> 14), lean = (s.slow[1] >> 10) & 511;
  for (let i = 0; i < PLACES; i++) { // where the mirror is over two swings, and how fast, 16384 for the most it may
    const j = (i * 2) & 511, h = (i + lean) & 511;
    sway[i] = ((sine[j] * (16384 - wide)) >> 15) + ((sine[h] * wide) >> 14), haste[i] = ((sine[(j + 128) & 511] * (16384 - wide)) >> 14) + ((sine[(h + 128) & 511] * wide) >> 14);
  }
  const long = pick(LONG, k[1], 8), many = ((per * 512) / long) | 0, grain = (16777216 / long) | 0, half = turn >> 12, was = s.down;
  s.slope = pick(SLOW, k[3] + 256, 7), s.run = min(pick(RUN, k[3] + 256, 7), ((HURRY * s.slope) / grain) | 0), s.down = ((turn * 256) / s.slope) | 0; // how much of two swings a row of the panel is, 1048576 to one
  s.at = (s.at + ((s.down * s.run) >> 8)) & (TURN - 1), s.wave = (s.wave + ((((grain * 256) / s.slope) | 0) * s.run >> 8)) & 65535;
  const slip = (abs(s.down - was) * 40) >> 11, sag = pick(SAG, k[2] + 256, 6), arch = pick(ARCH, k[2] + 256, 6);
  const drift = (((abs(sag - s.sag) * 7 + abs(arch - s.arch) * 10) * grain) >> 8) + abs(grain - s.grain) * 40; // how far the glass and the length of the waves have moved them, 65536 for a wave
  s.sag = sag, s.arch = arch, s.grain = grain;
  for (let m = 0; m < 2; m++) { // the room to the left of the mirror, and the one to the right
    const width = m ? W * 256 - c : c, one = (width * turn) >> 8, f = m ? -far : far, p = m ? -push : push, back = (((width * 512) / long) | 0) << 8, shift = back - s.back[m], sum = s.sum[m], high = s.high[m], rise = s.rise[m];
    s.rush[m] = min(HASTE, max(abs(one - s.one[m]) >> 4, s.rush[m] - (s.rush[m] >> 3) - (s.rush[m] ? 1 : 0))); // moved by hand, the mirror makes the light forget where it has been
    s.one[m] = one, s.back[m] = back;
    const kept = raise(s, -KEPT - s.rush[m]), wake = WAKE - (s.rush[m] >> 2);
    for (let j = 0, i = -128, v = i * 2048 + ((f * sway[384]) >> 14); j < PLACES; j++) { // where the mirror was when it met the light that comes by now, x + f sway x = y, which is Kepler's equation as long as it is one plain swing
      let n = (i + 1) * 2048 + ((f * sway[(i + 1) & 511]) >> 14);
      while (n <= j * 2048) i++, v = n, n = (i + 1) * 2048 + ((f * sway[(i + 1) & 511]) >> 14);
      const g = (((j * 2048 - v) * 256) / (n - v)) | 0, a = sway[i & 511], w = haste[i & 511];
      go[j] = -((f * (a + (((sway[(i + 1) & 511] - a) * g) >> 8))) >> 13);
      const b = (p * (w + (((haste[(i + 1) & 511] - w) * g) >> 8))) >> 14, q = (b * b) >> 14; // how fast it was, and what that does to the light, 256 for twice as many waves in as much room
      gain[j] = -((((b * (16384 + ((q * (5461 + ((q * (3277 + ((q * 2341) >> 14))) >> 14))) >> 14))) >> 14) * 739) >> 14);
    }
    for (let side = 1; side >= 0; side--) { // light on its way home to the still wall, which has met the mirror once more, and light on its way out, which is that same light a trip later
      const phase = s.phase[m * 2 + side], pace = s.pace[m * 2 + side], line = s.line[m * 2 + side], moved = side ? shift : 0;
      for (let j = 0; j < PLACES; j++) {
        let i = sum[j], h = high[j] * 32, r = rise[j];
        if (side) {
          const y = (j * 2048 - one) & (TURN - 1), e = between(go, y), l = gain[y >> 11], b = (j * 2048 + e - 2 * one) & (TURN - 1);
          i = min(500000, (between(sum, b) * (raise(s, 2 * l) >> 2)) >> 6), h = e + between(high, b) * 32, r = (between(rise, b) * raise(s, l)) >> 8;
          sum[j] = min(65535, (EVEN * (256 - kept) + i * kept) >> 8), high[j] = (h * wake) >> 13, rise[j] = min(65535, (256 * (256 - wake) + r * wake) >> 8);
        }
        raw[j] = min(2047, i >> 3), edge[j] = fine(((long * 5) / (r + 1)) | 0), next[j] = (((h >> 4) * many) >> 8) & 65535;
      }
      const h = max(1, half), g = (h + 1) >> 1;
      let run = 0;
      for (let j = -half; j < half; j++) run += raw[j & 511];
      for (let j = 0; j < PLACES; j++) run += raw[(j + half) & 511], lamp[j] = (run / (2 * half + 1)) | 0, run -= raw[(j - half) & 511]; // as wide as an LED, so that a thin beam stays whole
      for (let j = 0; j < PLACES; j++) { // turned by hand the waves run faster than an eye can follow and are drawn the more blurred the faster they are
        const v = next[j], d = (apart(v - phase[j] - moved) + apart(next[(j + slip) & 511] - v) + drift) >> 6, o = pace[j], z = pace[j] = min(255, o + ((d - o) >> (d > o ? 1 : 3)) + (d > o ? 1 : 0));
        const w = min(edge[j], edge[(j - g) & 511], edge[(j + g) & 511], edge[(j - h) & 511], edge[(j + h) & 511]);
        phase[j] = v, raw[j] = z > BLUR ? ((min(w, 48) * BLUR) / z) | 0 : w;
      }
      const t = s.at - ((BACK[side] * turn) >> 8), u = s.wave - ((BACK[side] * grain) >> 8) - (side ? back : 0) - 16384;
      for (let j = 0; j < LINE; j++) { // how bright it is, by when it would cross the middle
        const a = ((t + ((j * turn) >> 1)) >> 11) & 511, v = 16384 - apart(u + ((j * grain) >> 1) + phase[a]);
        line[j] = (clip(16 + ((v * raw[a]) >> 14), 0, 32) * lamp[a]) >> 6;
      }
    }
  }
  const swing = ((far >> 6) * per) >> 13;
  for (let i = 0; i < PLACES; i++) sway[i] = c + ((swing * sway[i]) >> 14); // and from here on, how far from the left wall it is
}
function step(s) {
  let all = 0;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i], e = s.turns[i] = clip(((d / 4) | 0) || Math.sign(d), -FAST[i], FAST[i]); all += ((abs(e) * 256) / FAST[i]) | 0; }
  for (let i = 0; i < 4; i++) { const e = s.turns[i]; s.k[i] += all > SHARE ? (((e * SHARE) / all) | 0) || Math.sign(e) : e; }
  if (s.ask && s.flip === s.goal) s.ask = 0, s.goal = -s.goal;
  if (s.flip !== s.goal) s.flip += s.flip < s.goal ? 16 : -16;
  for (let i = 0; i < 2; i++) s.slow[i] = (s.slow[i] + ROUND[i]) & (2 * TURN - 1); // two turns, so that half as fast comes round as well
  lay(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (s.first) {
    for (let i = 0; i < 32; i++) lay(s), s.rush.fill(0);
    s.pace.forEach((a) => a.fill(0)), s.first = 0, lay(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { sine, sway, tone, ink, turn, at, k } = s, place = [], late = [], sag = s.sag, rough = (pick(RIPPLE, k[2] + 256, 7) * 2608) >> 8;
  const bent = ((((((sine[(s.slow[0] >> 11) & 511] * BREATH) >> 14) * (256 - abs(k[2]))) >> 8) - s.arch) * 2608) >> 8, off = ((s.us * s.run) / STEP) | 0;
  for (let x = 0; x < W; x++) { // how far across it is to the light, which is slower where the glass is thick, and how much later it is seen
    place[x] = x * 256 + 128 + ((bent * sine[(x * 8 + 4) & 511] + rough * sine[(x * 16 + 8) & 511]) >> 14);
    late[x] = (((x * 2 - 63) * (x * 2 - 63) - 1323) * sag) >> 8;
  }
  for (let y = 0; y < H; y++) {
    const from = ((((y - 64) * 256 + off) * 256) / s.slope) | 0;
    for (let x = 0; x < W; x++) {
      const p = place[x], t = from + late[x], near = p - sway[((at + ((t * turn) >> 8)) >> 11) & 511], m = near < 0 ? 0 : 2, d = m ? W * 256 - p : p;
      const v = ((s.line[m][(t - d + BACK[0]) >> 7] + s.line[m + 1][(t + d + BACK[1]) >> 7]) * clip(abs(near) - 64, 0, 320) * 205) >> 16, z = tone[v < 256 ? v : 224 + (v >> 3)] * 3; // the mirror itself is dark
      display.setPixel(x, y, ink[z], ink[z + 1], ink[z + 2]);
    }
  }
}
