// ===== Patternflow pattern =====
// Title:   Parallax Barrier
// Family:  slits
// Idea:    A sheet of upright slits stands in front of two lamps and is seen from an angle, so its lines go from thin to wide across the panel. Smaller sheets with the same slits lie against it, and while the slits line up nobody can tell they are there. When one slides it lifts off and turns a little, and through it the lamps part. A plane breaks up into blades of the one colour and the other, goes dark, comes back, and is gone
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 763, sheet 765; the parallax barrier, slits in front of a picture that show each eye another part of it (Auguste Berthier, 1896; Frederic E. Ives, 1901), and the moire of two gratings laid over each other (Lord Rayleigh, 1874), all from memory
// Round:   765
// ===============================
// @matrix 64x128
// @knobs Turn=-1..1, Slits=0..4, View=-1..1, Lamps=0..1
// Buttons: K1 tap slides every sheet back until its slits line up, and they come apart again somewhere else, leaning the other way
//
// Knob 1: how far a sheet turns against the slits behind it. All the way down it stands straight, and its lines get thin and shut all along at once. Further up a line shuts at one height and opens at the next, and what is left of it is slanting blades
// Knob 2: how many slits, from two and a quarter to sixteen. The rest come in from the left
// Knob 3: where it is seen from. All the way down the near lines are at the right, and all the way up at the left
// Knob 4: the two lamps, five pairs, and the last pair is two white ones
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = 3, MOST = 16, STEP = 33333, HALF = 32768; // three sheets, sixteen slits at most, thirty steps a second, and 65536 from one slit to the next, half of it open
const SHUT = 10, HOLD = 34, BACK = 110, CUT = 96; // steps a tap takes to line them up, to let them lie, and to let them out again, and how steeply a sheet is cut off at its top and its foot
const LAMP = [ // for each pair and each lamp, what a narrow slit lets through and what a wide one does
  190, 0, 14, 255, 26, 24, 0, 74, 130, 0, 200, 220,
  200, 40, 0, 255, 110, 24, 0, 50, 190, 0, 145, 231,
  76, 0, 210, 116, 50, 255, 0, 104, 74, 90, 236, 176,
  196, 0, 70, 255, 40, 124, 0, 96, 60, 0, 196, 120,
  92, 89, 83, 166, 160, 150, 92, 89, 83, 166, 160, 150,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256], AGES = [84, 150, 176], LIFT = [60, 256, 140]; // and of 256, how far along the first sheets are, and how far each lifts off
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const some = (s, n) => (draw16(s) * n) >> 16;
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
const ease = (u) => { const v = clip(u, 0, 512); return (v * v * (1536 - 2 * v)) >> 12; }; // 32768 for one
const turn = (a) => ((a + HALF) & 65535) - HALF;
const many = (w) => (w < 512 ? 576 + ((w * 7) >> 3) : 1024 + (w - 512) * 6); // 256 to a slit
export function setup(params) {
  const word = (n) => new Int32Array(n);
  const s = params.st = { sine: word(257), far: word(768), sum: word(W * 3), pair: word(12), edge: word(MOST * 2 + 1), k: new Int32Array([0, 512, 0, 15]), want: word(4), x0: word(N), x1: word(N), y0: word(N), y1: word(N), age: word(N), life: word(N), side: word(N), off: word(N), lean: word(N), slip: word(N), apart: word(N), tilt: word(N), cut: word(W), from: word(MOST), to: word(MOST), mid: word(MOST), under: word(MOST), first: 1, lit: -1, owe: 0, tap: HOLD + 8, open: 0, way: 1, clock: 0, dice: 0, us: 0 }; // it is switched on with everything lined up, and comes apart in the first two seconds and a bit
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0, x = 268435456, y = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 768; i++) s.far[i] = Math.min(256, div(832000, 2600 + i * 32)); // what is left of a lamp so far off, for the distance squared over 32
  s.clock = draw16(s) * 4, s.way = draw16(s) & 32768 ? 1 : -1;
  slant(s);
  for (let i = 0; i < N; i++) place(s, i), s.age[i] = (s.life[i] * AGES[i]) >> 8;
  settle(s);
}
function place(s, i) { // one big sheet at the right, a big one anywhere, and a small one
  const big = ~i & 1, w = big ? 28 + some(s, 19) : 14 + some(s, 27), h = big ? 6 + some(s, 6) : 3 + some(s, 7), rim = big ? 4 : 0;
  s.x0[i] = i ? rim + some(s, W + 1 - w - 2 * rim) : W - w - some(s, 7), s.x1[i] = s.x0[i] + w;
  s.y0[i] = (big ? 1 + some(s, 15 - h) : some(s, 17 - h)) * 8, s.y1[i] = s.y0[i] + h * 8; // eight LEDs to a course, so that breaks often fall at one height
  s.life[i] = 120 + some(s, 90), s.age[i] = -some(s, 24); // four to seven seconds from lined up to lined up, after up to a second of lying still
  s.side[i] = draw16(s) & 32768 ? 1 : -1, s.off[i] = 5000 + some(s, 9000), s.lean[i] = (118 + some(s, 80)) * s.way; // they all lean one way, since two that crossed would make diamonds
}
function slant(s) { // so many LEDs further down that a sheet starts, for its cut to run on across the black between two lines
  for (let x = 0; x < W; x++) s.cut[x] = (128 - (x * 2 - 63) * s.way * CUT) >> 8;
}
function settle(s) { // how far each sheet has slid, how far apart the lamps are through it, and how far it is turned
  const k = s.k[0], bent = 256 + (k < 0 ? k : (k * 3) >> 2);
  for (let i = 0; i < N; i++) {
    const u = div(Math.max(0, s.age[i]) * 1024, s.life[i]); // it slides half a slit over, is shut for a moment, and goes on the same way until it lines up with the next
    s.slip[i] = (s.side[i] * (u < 512 ? ease(div(u * 17, 16)) : -ease(div((1024 - u) * 17, 16))) * s.open) >> 8;
    const z = Math.abs(s.slip[i]), arch = ((z * (HALF - z)) >> 16) + (((z * z) >> 16) * LIFT[i] >> 8); // it is off furthest where it is shut, and lies flat again where it lines up
    s.apart[i] = (s.off[i] * arch) >> 12;
    s.tilt[i] = div(((bent * s.lean[i]) >> 8) * ((ease(Math.min(u, 1024 - u) * 2) * s.open) >> 15), s.y1[i] - s.y0[i]); // so much from its top to its foot however tall it is, for one fold to a line and not a row of them
  }
}
function step(s) {
  const both = Math.abs(s.want[1] - s.k[1]) > 32 && Math.abs(s.want[2] - s.k[2]) > 16 ? 1 : 0, by = div(s.k[2] < 0 ? 35840 : 10240, many(s.k[1])); // a knob is caught up with, and however fast K2 and K3 are turned, only so many slits a second go by
  for (let i = 0; i < 4; i++) {
    const d = s.want[i] - s.k[i], most = i === 1 ? (s.k[1] < 512 ? 16 : 4) >> both : i === 2 ? by >> both : 64;
    s.k[i] += clip(div(d, 6) || Math.sign(d), -most, most);
  }
  s.clock = (s.clock + 26) | 0; // the lamps go once round in eighty-four seconds
  if (s.tap) {
    s.tap++;
    s.open = s.tap <= SHUT ? 256 - (ease(div(s.tap * 512, SHUT)) >> 7) : s.tap <= HOLD ? 0 : ease(div((s.tap - HOLD) * 512, BACK - HOLD)) >> 7;
    if (s.tap === HOLD) {
      s.way = -s.way, slant(s);
      for (let i = 0; i < N; i++) place(s, i), s.age[i] = (s.life[i] * (60 + some(s, 60))) >> 8;
    }
    if (s.tap >= BACK) s.tap = s.owe, s.owe = 0, s.open = 256;
  } else for (let i = 0; i < N; i++) if (++s.age[i] >= s.life[i]) place(s, i); // it lines up, so it can go anywhere and nobody sees it go
  settle(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (s.first) s.k[i] = s.want[i];
  }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) { if (s.tap) s.owe = 1; else s.tap = 1; }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256);
  for (let i = 0; i < 12; i++) s.pair[i] = (LAMP[l * 12 + i] * (256 - f) + LAMP[l * 12 + 12 + i] * f) >> 8;
}
function over(s, j, x, y) { // which sheets lie over this LED of a slit
  const v = y + s.cut[x];
  let on = 0;
  for (let i = 0; i < N; i++) if ((s.under[j] >> i) & 1 && v >= s.y0[i] && v < s.y1[i]) on |= 1 << i;
  return on;
}
export function draw(display, params) {
  const s = params.st, { sum, pair, edge, from, to, mid, under } = s, n = many(s.k[1]), m = (n + 255) >> 8;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const a = ((s.k[2] * 440) >> 8) - (((256 - Math.abs(s.k[2])) * 250) >> 8) + ((wave(s, s.clock * 2) * 200) >> 14);
  for (let j = 0; j <= m * 2; j++) { // the sheet from an angle, a line and the bar beside it getting smaller with how far off they are, in 1024ths of an LED, and what does not fit is squeezed against the left
    const u = Math.max(-1024, 1024 - div(j * 262144, n));
    edge[j] = 32768 + div((u + a) * 32768, 1024 + ((a * u) >> 10));
  }
  const c = wave(s, s.clock + 16384), q = wave(s, s.clock), r = 34 + (wave(s, s.clock >> 2) >> 11), lx = (c * 17) >> 14, ly = (q * r) >> 14; // the lamps go round the middle of the panel, across from each other
  for (let j = 0; j < m; j++) { // whole LEDs, and every line goes over to the next at a moment of its own
    const wide = (edge[j * 2] - edge[j * 2 + 2]) >> 2, odd = (j * 397 + 200) & 1023, at = Math.max(0, 2048 - div((j * 2 + 1) * 262144, n)) >> 5;
    from[j] = (edge[j * 2 + 2] + wide + odd) >> 10, to[j] = Math.max(from[j] + 1, (edge[j * 2] - wide + odd) >> 10), mid[j] = edge[j * 2 + 1] >> 10, under[j] = 0;
    for (let i = 0; i < N; i++) if (at >= s.x0[i] && at < s.x1[i]) under[j] |= 1 << i; // a slit is under a sheet or it is not
  }
  for (let y = 0; y < H; y++) {
    sum.fill(0);
    for (let j = 0; j < m; j++) {
      const x0 = from[j], x1 = to[j], stop = Math.min(W, x1), wide = x1 - x0, rise = mid[j] * 2 - 63;
      for (let x = x0, e = 0; x < stop; x = e) { // as far as the same sheets lie over it
        const on = over(s, j, x, y);
        for (e = under[j] ? x + 1 : stop; e < stop && over(s, j, e, y) === on; ) e++;
        for (let l = 0; l < 2; l++) {
          let lo = 0, hi = HALF;
          for (let i = 0; i < N; i++) if ((on >> i) & 1) {
            const o = turn(s.slip[i] + s.tilt[i] * ((y * 2 - s.y0[i] - s.y1[i] - ((rise * s.way * CUT) >> 7)) >> 1) + (l ? s.apart[i] : -s.apart[i]));
            if (o > lo) lo = o;
            if (o + HALF < hi) hi = o + HALF;
          }
          if (hi - lo < 512) continue;
          const dx = mid[j] - (l ? 32 + lx : 32 - lx), dy = y - (l ? 64 + ly : 64 - ly), i = s.far[(dx * dx + dy * dy) >> 5], f = (Math.min(256, (hi - lo) >> 6) * i) >> 8, g = l * 6;
          const a0 = x0 * 256 + ((wide * lo) >> 7), a1 = x0 * 256 + ((wide * hi) >> 7);
          const red = (((pair[g] << 8) + (pair[g + 3] - pair[g]) * f) >> 8) * i, green = (((pair[g + 1] << 8) + (pair[g + 4] - pair[g + 1]) * f) >> 8) * i, blue = (((pair[g + 2] << 8) + (pair[g + 5] - pair[g + 2]) * f) >> 8) * i;
          for (let p = Math.max(x, a0 >> 8); p < e && p * 256 < a1; p++) {
            const much = Math.min(a1, p * 256 + 256) - Math.max(a0, p * 256);
            sum[p * 3] += (red * much) >> 8, sum[p * 3 + 1] += (green * much) >> 8, sum[p * 3 + 2] += (blue * much) >> 8;
          }
        }
      }
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, Math.min(255, sum[x * 3] >> 8), Math.min(255, sum[x * 3 + 1] >> 8), Math.min(255, sum[x * 3 + 2] >> 8));
  }
}
