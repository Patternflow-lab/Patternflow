// ===== Patternflow pattern =====
// Title:   Slow Light
// Family:  slow-light
// Idea:    Bands of light run in from the left and slow down on the way to a
//          line you can not see. Light that slows gets shorter and brighter,
//          and what comes behind closes up on it, so the bands bend, narrow and
//          crowd together along the line. As many go by every LED in a second
//          where it is fast as where it all but stands. When a stretch of the
//          line gives way, all that was waiting there pours out to the right in
//          the other colour, and then the place fills up again.
//          (Hau, Harris, Dutton and Behroozi, Light speed reduction to 17
//          metres per second in an ultracold atomic gas, Nature 397, 1999.
//          From memory)
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 797, sheet 799
// Round:   799
// ===============================
// @matrix 64x128
// @knobs Slow=-1..1, Bend=0..4, Zigzag=0..1, Cross=0.06..1
// Buttons: K4 tap lets the light go
//
// Knob 1: Slow. How slow the light gets. Down here it goes almost straight across, up there it all but stops and stacks up against the line
// Knob 2: Bend. How far the line bends. Down here it is straight, up there it folds from one side of the panel to the other
// Knob 3: Zigzag. How sharply the bands are folded. Down here they run smooth, up there they double back again and again
// Knob 4: Cross. Which way the dark runs between the bands. Down here it runs along them, up there it has closed and cuts across them instead, and the light is as bright far from the line as next to it. Half way both are open and the light comes in pieces
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const SLOW = [768, 6144, 11008]; // how long the light takes over an LED right at the line, with K1 at its low end, in the middle and at its high end, 256 to a 64th of a second. Far from the line it takes one 64th
const RATE = 768; // how many bands go by in a second, 1024 to one
const GAIN = 576; // how bright a band is where it runs free, 64 to one
const PLACE = 42, PUSH = 5120, LEAN = 77, SWAY = 15, RIDE = 410, LOOSE = 256; // where the line crosses the middle row, how far to the right K1 pushes it at the top, 256 to an LED, how far it leans, 256 to an LED for each row, how much more and less in time, and how far out the bands follow its bends, 1024 to all the way and so much less with K1 up
const WIDE = [8704, 5120], FOLD = [3108, 3072, 4096]; // how far to either side the line bends with K2 half way up, 256 to an LED, and how much more at the top. And how much of a round it bends from a row to the next with K2 all the way down, 1048576 to one, what the way to the middle adds and what each turn past it. It folds about row 76 and not the middle one, so K2 shows in the middle from its first step
const CORNERS = [-8, 18, 42, 66, 100, 138], PEAKS = [0, 768, 0, 1024, 0, 1024], ZIG = 6656; // the rows where K3 folds the bands, how far each fold comes on, 1024 to all of it, and how far that is at the top, 1024 to a band. No row is set back, or the knob would push it against the way the light goes. The first fold is a shallower one
const TILT = 4568, BLUR = 10240; // how much each row comes ahead of the one above, 65536 to a band, and how far the side of a band goes at the least
const CUT = [4096, 16], GAP = [6000, 8000], SOFT = 4096, SLIDE = 36; // where the light is cut across: how much further along each row is, 65536 to a cut, and how much each band, 1024 to a cut. How far half a cut opens as K4 goes up, 65536 to the next one, some of it all the way and the rest mostly at first. How soft its sides are, and how far the cuts slide down along with the knob, 16 to a cut
const EVEN = 3800, LEVEL = 4000; // how much alike the light is at the top of K4 wherever it is, 4096 to all of it, and how bright that is, as many bands as go by in an LED, 65536 to one. Down there it is bright only where it is slow
const POUR = 310, START = 310; // how long one piece takes to get away when the light is let go, and how long the first of it
const HEAL = 28521267; // over SLOW, how much of what is gone comes back in each 1024th of a second. A little slower than new light comes in, or it would run backwards past the line
const DEEP = 29491, HAND = 48, CORE = 5, OLD = 24576; // how much is let go, 32768 to all of it, how many rows to either side a tap reaches, how many of them go in the frame of the tap, and how long until all is as it was
const BACK = 6; // how much later than the line an LED behind it feels that the light is let go, 1024 to a second for each LED
const REST = 330, AGAIN = 512; // how soon after a tap the next one counts, and after how long a row lets go again
const TAPS = 4, OWN = 2; // how many times the line can be giving way at once, by hand and by itself
const SECOND = 35; // of a hundred bands, how many have the second colour. What pours out has it too
const INK = [
  [[0, 0, 0, 0], [64, 48, 8, 44], [128, 160, 28, 112], [192, 255, 152, 192], [255, 255, 255, 255]],
  [[0, 0, 0, 0], [64, 22, 22, 72], [128, 52, 64, 184], [192, 156, 180, 255], [255, 255, 255, 255]],
  [[0, 0, 0, 0], [64, 8, 44, 40], [128, 16, 124, 104], [192, 160, 240, 208], [255, 255, 255, 255]],
]; // the first colour, the one the two go through where they meet, and the second: where each stands from dark to light, and the colour. Mixed straight, pink and green come out grey

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, clock: 51200, base: 0, wait: 1200, rest: 999, tap: 0, own: 0,
    place: 0, slow: 0, gain: 0, wide: 0, fold: 0, zig: 0, high: 0, gap: 0, slide: 0, even: 0, level: 0, heal: 0,
    wave: new Int16Array(257), tone: new Uint32Array(3072), sum: new Int32Array(1025), much: new Int32Array(1024), long: new Int32Array(1024), born: new Int32Array(1024), kind: new Uint8Array(1024),
    corner: new Int32Array(H), flat: new Int32Array(H), above: new Int32Array(17),
    age: new Int32Array(3 * H).fill(OLD), from: new Int32Array(3 * H), to: new Int32Array(3 * H),
    row: new Int32Array(TAPS + OWN), far: new Int32Array(TAPS + OWN), pace: new Int32Array(TAPS + OWN), time: new Int32Array(TAPS + OWN).fill(OLD),
  };
  for (let i = 0; i <= 256; i++) { const b = i & 127, w = b * (128 - b), v = div(w * 65536, 20480 - w); s.wave[i] = i & 128 ? -v : v; } // round once in 256, from -16384 to 16384
  for (let j = 0; j < 3; j++) for (let i = 0, a = 0; i < 1024; i++) {
    const x = i < 512 ? i : 512 + 8 * (i - 512), q = 512 + x + ((x * x) >> 10) + div(((x * x) >> 9) * x, 3072), y = 65535 - div(33553920, q), v = min(255, (root(y) * (57344 + (y >> 3))) >> 16); // the brighter it is the less more light adds, and it never comes to all white
    while (v > INK[j][a + 1][0]) a++;
    const c = INK[j][a], e = INK[j][a + 1];
    for (let z = 1; z < 4; z++) s.tone[1024 * j + i] |= (c[z] + div((e[z] - c[z]) * (v - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i < 1024; i++) s.much[i] = deal(s, 100) < 8 ? 0 : 128 + deal(s, 129), s.born[i] = 19661 + deal(s, 26214), s.kind[i] = deal(s, 100) < SECOND ? 1 : 0; // how bright a band is, 256 to full, how long, 65536 to the next, and its colour. And all the light up to there
  for (let y = 0; y < H; y++) s.flat[y] = 80 + deal(s, 21); // how bright a row pours, no two quite alike
  for (let i = 0; i + 1 < CORNERS.length; i++) for (let y = max(0, CORNERS[i]); y < min(H, CORNERS[i + 1]); y++) { const n = CORNERS[i + 1] - CORNERS[i], d = PEAKS[i + 1] - PEAKS[i]; s.corner[y] = PEAKS[i] + div(d * (y - CORNERS[i]), n); }
  s.base = deal(s, 4096) << 20;
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1

function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }

const swing = (s, a) => { const i = (a >> 8) & 255; return s.wave[i] + (((s.wave[i + 1] - s.wave[i]) * (a & 255)) >> 8); }; // 65536 to a round

const ease = (x) => (x * (2458 + ((1638 * x) >> 12))) >> 12; // from 0 to 4096, a little slower at first
const soon = (x) => (x * (6144 - (x >> 1))) >> 12; // and quicker at first

function tune(s) { // what the knobs stand for, each read as finely as it moves
  const a = s.k[0] >> 4, b = s.k[1] >> 4, c = max(-a, 0), half = min(b, 8192) >> 1, past = 2 * soon(max(b - 8192, 0) >> 1);
  s.place = 256 * PLACE + ((PUSH * (a < 0 ? a : soon(a))) >> 12);
  s.slow = a < 0 ? SLOW[0] + (((SLOW[1] - SLOW[0]) * ease(4096 + a)) >> 12) : SLOW[1] + (((SLOW[2] - SLOW[1]) * soon(a)) >> 12);
  s.gain = GAIN + ((GAIN * ((((c * c) >> 12) * (12288 - 2 * c)) >> 12)) >> 12);
  s.wide = ((WIDE[0] * half) >> 12) + ((WIDE[1] * past) >> 13), s.fold = FOLD[0] + ((FOLD[1] * half + FOLD[2] * past) >> 12), s.turn = 2 * b - 16384, s.ride = RIDE - ((LOOSE * max(a, 0)) >> 12); // and the bends move up a little as they grow, or some rows would stay where they are
  const over = min(4096, (max((s.k[3] >> 4) - 246, 0) * 4360) >> 12), fold = (ZIG * (8192 - min(4096, over + max(a, 0)))) >> 13; // K4 ends at 0.06 and opens there. With it or K1 all the way up K3 folds half as far, or the four of them turned at once would flash
  s.zig = (fold * ((soon(s.k[2] >> 4) + (s.k[2] >> 4)) >> 1)) >> 10, s.high = (fold * (s.k[2] >> 4)) >> 10, s.heal = div(HEAL, s.slow);
  s.gap = ((GAP[0] * over + GAP[1] * soon(soon(soon(over)))) >> 12) - max(SOFT - 24 * over, 0), s.slide = SLIDE * soon(over), s.even = (EVEN * soon(over)) >> 12, s.level = div(LEVEL * GAIN, s.gain);
  for (let i = 0; i < 1024; i++) s.long[i] = s.born[i] + (((65535 - s.born[i]) * over) >> 12), s.sum[i + 1] = s.sum[i] + ((s.much[i] * s.long[i]) >> 8); // and all the light up to there
}

const left = { gone: 0, glow: 0, wipe: 0 };
function gone(s, i, age, full) { // how much of what a row held is gone, 32768 to all of it, so long after it was let go. How hard it pours, 256 at the most, and how much of the bands it has wiped out
  const to = s.to[i], d = to - s.from[i], p = (d * (full >> 5)) >> 14, till = START + ((p * POUR) >> 12);
  if (age < till) {
    const w = 32768 - ((age * div(2097152, till)) >> 6);
    left.gone = max(1, to - ((d * ((w * (13107 + ((19661 * w) >> 15))) >> 15)) >> 15)); // never quite nothing, or a row that has just been let go would be taken for one that is whole again
    const hard = (((w * (52429 - ((19661 * w) >> 15))) >> 15) * min(4096, div(2 * p, 3))) >> 12;
    left.glow = (min(256, 3 * age) * hard) >> 15, left.wipe = (min(256, 16 * age) * hard) >> 15; // the bands go before it is bright, or they would show as teeth all along the front
  } else left.gone = max(0, to - (((age - till) * s.heal) >> 10)), left.glow = left.wipe = 0;
}

const hold = (s, y) => (((s.slow * (3277 + ((819 * swing(s, y * 474 - (Math.imul(s.clock, 85) >>> 6) + 10430)) >> 14))) >> 12) * RATE) >> 4; // how many bands wait in a row in all, 65536 to one

function give(s, row, far, pace, slot) { s.row[slot] = row, s.far[slot] = far, s.pace[slot] = pace, s.time[slot] = 0; }

function full(s, from, many) { // of eight rows, the one where most still waits
  let best = 0, least = 65536;
  for (let i = 0; i < 8; i++) {
    const y = from + deal(s, many);
    gone(s, y, s.age[y], hold(s, y));
    if (left.gone < least) least = left.gone, best = y;
  }
  return best;
}

function spread(s, t) { // the line gives way at one row first and then to either side
  for (let z = 0; z < TAPS + OWN; z++) {
    const was = s.time[z], now = s.time[z] = min(OLD, was + t);
    if (was >= 2048) continue;
    for (let y = max(0, s.row[z] - s.far[z] + 1), e = min(H, s.row[z] + s.far[z]); y < e; y++) {
      const d = mag(y - s.row[z]), o = max(0, d - (z < TAPS ? CORE : 0)), since = now - div(1024 * o, s.pace[z]);
      if (since <= 0 || since > t || s.age[y] < AGAIN) continue;
      const q = 4096 - div(4096 * d, s.far[z]), to = (DEEP * ((((q * q) >> 12) * (12288 - 2 * q)) >> 12)) >> 12;
      gone(s, y, s.age[y] - since, hold(s, y));
      if (to - left.gone < 1024) continue; // next to nothing left there to let go
      for (let i = 2; i; i--) { const a = i * H + y, b = a - H; s.age[a] = s.age[b], s.from[a] = s.from[b], s.to[a] = s.to[b]; }
      s.age[y] = since, s.from[y] = left.gone, s.to[y] = to;
    }
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.clock = (s.clock + t) >>> 0, s.rest = min(999, s.rest + t), s.wait -= t;
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE), moved = true; // as the knobs stand when it starts
  }
  s.on = 1;
  if (moved) tune(s);
  s.base = (s.base + RATE * t) >>> 0;
  for (let i = 0; i < 3 * H; i++) s.age[i] = min(OLD, s.age[i] + t);
  if (s.wait <= 0) {
    s.wait = 3072 + deal(s, 2560);
    const y = full(s, 10, 108), far = 20 + deal(s, 17);
    give(s, y, far, 45, TAPS + s.own), s.own = (s.own + 1) % OWN;
  }
  if (input && input.btnPressed && input.btnPressed[3] && s.rest > REST) s.rest = 0, s.wait = max(s.wait, 2560), give(s, full(s, 44, 40), HAND, 160, s.tap), s.tap = (s.tap + 1) % TAPS;
  spread(s, max(t, 1));
}

export function draw(display, params) {
  const s = params.st, all = s.sum[1024], go = (c) => Math.imul(s.clock, c) >>> 6, one = go(104) + 15065, two = 20478 - go(137); // how the two bends of the line slide along it
  const mid = s.place + ((768 * swing(s, go(85))) >> 14), sway = (SWAY * swing(s, go(72) + 10430)) >> 4;
  for (let y = 0; y < H; y++) {
    const u = y - 64, f = (((y - 76) * s.fold) >> 4) + s.turn, bend = (11469 * swing(s, f + one) + 4915 * swing(s, ((555 * f) >> 8) + two)) >> 14;
    const line = mid + u * LEAN + ((u * sway) >> 10) + ((s.wide * bend) >> 14), full = hold(s, y), age = s.age[y]; // 256 to an LED
    let busy = age < OLD;
    if (busy && age >= 1024) gone(s, y, age - 1024, full), busy = left.gone > 0;
    const zig = y < CORNERS[2] ? s.high : s.zig, base = (s.base >>> 4) + 4194304 + ((5 * full) >> 3) - (((((full >> 6) * (line - s.place)) >> 8) * s.ride) >> 8) + ((zig * s.corner[y]) >> 6) + TILT * u;
    let soft = 0, before = 0, last = 0, high = 0, n = 0, open = full, glow = 0, wipe = 0, edge = line;
    if (busy) gone(s, y, age, full), open = full - (((full >> 5) * left.gone) >> 10), glow = left.glow, wipe = left.wipe, edge = line - 16384 + (root(root((32768 - left.gone) * 32768) * 32768) >> 1); // so far the light still waits. From there on it runs
    for (let x = 0; x <= W; x++) {
      const r = 2 * (16384 - clip(line - 256 * x, 0, 16384)), r2 = (r * r) >> 15, late = (256 * x - edge) >> 4;
      if (busy) { // past the line it is as it was when it set off. Before it the ones in front go first
        const since = late > 0 ? late : ((edge - 256 * x) * BACK) >> 8;
        let i = y;
        while (i < 2 * H && s.age[i] < since) i += H;
        gone(s, i, max(0, s.age[i] - since), full), open = full - (((full >> 5) * left.gone) >> 10), glow = left.glow, wipe = left.wipe;
      }
      const at = base - x * RATE - min(open, ((full >> 4) * ((r2 * r2) >> 15)) >> 11);
      if (!(x & 3)) soft = clip(y ? mag(at - s.above[x >> 2]) : TILT, BLUR, 16384) >> 1, s.above[x >> 2] = at; // how far a band has come on in half a row, looked up at every fourth LED. Its sides are that soft, or they would go up and down in whole rows. And never harder than BLUR, or where a band lies flat many rows would go on at once
      const to = at - soft, i = (to >> 16) & 1023, light = s.sum[i] + ((s.much[i] * min(to & 65535, s.long[i])) >> 8);
      if (x) {
        const d = clip(last - at, 1, 262144), come = high - light + (n < i ? all : 0), cut = (y * CUT[0] - (at >> 6) * CUT[1] - s.slide) & 65535;
        let e = (((clip(come, 0, 262144) * div(4096 * (d + (((s.level - d) * s.even) >> 12)), d + soft + before)) >> 12) * clip((mag(cut - 32768) - s.gap) >> 4, 0, 256)) >> 8, mix = 256 * s.kind[n], gain = s.gain;
        if (e > 0 && s.kind[i] !== s.kind[n]) { const m = min(256, div(256 * (s.sum[i + 1] - light), come)); mix = s.kind[i] ? m : 256 - m; } // two bands meet in this LED
        if (glow) {
          const g = late > 0 ? wipe : (218 * glow) >> 8; // where it waits the bands still show through
          e += ((((d * s.flat[y]) >> 8) - e) * g) >> 8, mix += ((256 - mix) * g) >> 8, gain += (gain * (late > 0 ? 768 : 205) >> 8) * glow >> 8;
        }
        const v = (max(e, 0) * gain) >> 13, z = min(1023, v, 448 + (v >> 3)), half = mix < 128 ? 0 : 1024, a = s.tone[half + z], b = s.tone[half + 1024 + z];
        const blend = (h) => { const c = (a >> h) & 255; return c + (((((b >> h) & 255) - c) * (2 * mix - (half >> 2))) >> 8); };
        display.setPixel(x - 1, y, blend(0), blend(8), blend(16));
      }
      const by = at + soft;
      last = at, before = soft, n = (by >> 16) & 1023, high = s.sum[n] + ((s.much[n] * min(by & 65535, s.long[n])) >> 8);
    }
  }
}
