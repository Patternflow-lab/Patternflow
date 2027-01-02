// ===== Patternflow pattern =====
// Title:   Attenuation Length
// Family:  light-sheet
// Idea:    A sheet of light lies just under the panel, so thin that only what
//          cuts through it is lit. Two stacks of bent plates come up through
//          it. Where a plate is cut it burns white, and from there the light
//          soaks down into the plate and dies away, so every plate is seen
//          from its bright edge down into the dark. Above the sheet nothing is
//          seen at all. The two stacks stand at angles of their own and go
//          straight through each other, and the nearer one hides the other.
//          Every plate has an end, and the next one comes up dim from below,
//          reaches the light and catches. A stack is held back by as much of
//          it as is being cut, so it creeps while a long edge burns and slips
//          up quickly through a gap.
//          (Light sheet microscopes look at a thing this way, one thin slice
//          at a time, and the attenuation length is how far light gets into a
//          stuff before about a third of it is left. Both from memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 830, sheet 832
// Round:   832
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Whole=0..2, Lean=-1..1, Cross=0.06..1
// Buttons: K2 tap sends a pulse down every plate. From the frame it is pressed it leaves the burning edges and runs down the plates at one speed, lights what lay in the dark below, and is gone in half a second. A tap soon after another is weaker
//
// Knob 1: Bend. How far the plates are bent. Down here they are flat and every edge is a straight line. It opens halfway up, where an edge is one long bow. Up here the plates are folded back and forth and an edge runs in tight turns
// Knob 2: Whole. How much of a plate is left. Down here it is cut into needles with more gap than plate, and a slanting rain of them comes up. It opens up here, where the plates are whole
// Knob 3: Lean. How far the plates lie over. Down here they stand nearly upright and there is little to see but thin burning edges on black. It opens halfway up. Up here they lie almost flat under the light, and a few wide faces fill the panel
// Knob 4: Cross. How far the second stack is turned against the first. It opens down here, where the two stand the same way and no edge meets another. Up here they stand across each other, and every plate is cut through by others

const W = 64, H = 128, DEEP = 5120, STEPS = DEEP >> 5; // how deep it is looked, 4096 to the way from one plate to the next, which is 58 LEDs, and how many colours there are on the way down
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, -1, 0.06], SPAN = [32768, 32768, 32768, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const PER = [6800, 8500, 28600], RATE = [1862, 1781, 4096], BACK = [36909876, 38587597, 33554432]; // the three ways a plate goes: up and down its face, along its edge, and through it to the next one. How much of a round goes by in an LED, 1048576 to all of it, in a step down, and how many steps down a round is
const THICK = 4400, TALL = 56000, MANY = 3, WANE = 6000; // how thick a plate is, how tall and how long, 65536 to the way to the next one. And how many needles it can be cut into, as a power of two
const LEAN = [1900, 6500, 3300, 1100], ACROSS = [16384, 14400, 1565], TURN = [3650, 1300, 600]; // how far the plates lie over with K3 down, what it adds and how far they rock, 65536 to a turn. How far K4 turns the second stack and how far that rocks. How far both turn back and forth, how far a plate's sides slant, and how far those rock
const SLOW = [60, 15, 18, 22, 28, 36, 31, 41, 47, 53]; // how fast each of the slow swings goes, 4194304 to a round in 1024ths of a second. The last four run along the bends
const PUSH = 3600000, HELD = [2867, 6]; // how hard a stack is pushed up, and what holds it back: always so much, and so much for every LED that is being cut
const RUN = 8, PULSE = 800, FULL = 1229; // how far down a pulse gets in 1024ths of a second, how long it is, and how long before a tap counts in full
const INK = [
  [[0, 0xfcfff8], [260, 0xc0f4f0], [760, 0x48c8cc], [1600, 0x0c7480], [2700, 0x06343e], [4000, 0x010d12], [5120, 0]],
  [[0, 0xfffaf0], [260, 0xe8d0ff], [760, 0xac68ec], [1600, 0x5c22a4], [2700, 0x280c4c], [4000, 0x0a0314], [5120, 0]],
], HOT = [0xd0fcf4, 0xf0dcff], SIDE = [205, 230, 256]; // the light on its way down, one list to a stack, what a pulse is, and how much of it the end, the side and the face of a plate give back

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    swing: new Uint32Array(SLOW.length), way: 0, pos: new Int32Array(6), m: new Int32Array(18), e: new Int32Array(4), c: new Int32Array(2), cut: new Int32Array(2), lag: new Uint16Array(64), high: new Uint16Array(2048),
    bow: new Int32Array(152), tone: new Uint32Array(2 * STEPS), ink: new Uint32Array(9 * STEPS), age: new Int32Array(8), loud: new Int32Array(8), next: 0, calm: FULL,
  };
  for (let i = 0; i < SLOW.length; i++) s.swing[i] = deal(s, 65536) * 64;
  s.way = deal(s, 65536) * 256;
  for (let i = 0; i < 6; i++) s.pos[i] = deal(s, 65536) * 8192;
  for (let i = 0; i < 64; i++) s.lag[i] = deal(s, 65536);
  for (let i = 0; i < 2048; i++) s.high[i] = deal(s, 65536);
  for (let f = 0; f < 2; f++) {
    s.cut[f] = 650, s.age[f] = 8192;
    for (let n = 0, j = 1; n < STEPS; n++) {
      const t = n * 32 + 16;
      while (t >= INK[f][j][0]) j++;
      const [a, from] = INK[f][j - 1], [b, into] = INK[f][j];
      s.tone[f * STEPS + n] = mix(from, into, div((t - a) * 256, b - a));
    }
  }
  s.age.fill(8192);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => (((a >>> n) & 255) * (256 - f) + ((b >>> n) & 255) * f) >> 8;
  return m(16) * 65536 + m(8) * 256 + m(0);
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  for (let i = 0; i < 8; i++) s.age[i] = min(8192, s.age[i] + t * RUN);
  if (input && input.btnPressed && input.btnPressed[1]) s.age[s.next] = 0, s.loud[s.next] = div(256 * s.calm, FULL), s.next = (s.next + 1) & 7, s.calm = 0;
  s.calm = min(FULL, s.calm + t);
  for (let i = 0; i < SLOW.length; i++) s.swing[i] += SLOW[i] * t;
  s.way = (s.way + 65 * t) & 16777215;
  const at = (i) => sine((s.swing[i] >>> 6) & 65535);
  for (let f = 0; f < 2; f++) { // how each stack stands. m holds for every way of the three how it runs across the panel, down the panel and into it, 16384 to one
    const a = (s.way >> 8) + ((TURN[0] * at(0)) >> 14) + (f ? ACROSS[0] + ((s.k[3] * (ACROSS[1] >> 2)) >> 14) + ((ACROSS[2] * at(1)) >> 14) : 0);
    const l = LEAN[0] + ((min(s.k[2], 32768) * LEAN[1]) >> 15) + ((max(s.k[2] - 32768, 0) * LEAN[2]) >> 15) + ((LEAN[3] * at(2 + f)) >> 14), b = TURN[1] + ((TURN[2] * at(4 + f)) >> 14);
    const ca = sine(a + 16384), sa = sine(a), c = sine(l + 16384), n = sine(l), cb = sine(b + 16384), sb = sine(b);
    const ex = f ? sa : -sa, ey = f ? -ca : ca, fx = -((n * ca) >> 14), fy = -((n * sa) >> 14), m = s.m, o = f * 9;
    s.e[f * 2] = ex, s.e[f * 2 + 1] = ey, s.c[f] = c; // the way along an edge
    m[o] = (cb * fx - sb * ex) >> 14, m[o + 1] = (cb * fy - sb * ey) >> 14, m[o + 2] = (cb * c) >> 14;
    m[o + 3] = (cb * ex + sb * fx) >> 14, m[o + 4] = (cb * ey + sb * fy) >> 14, m[o + 5] = (sb * c) >> 14;
    m[o + 6] = (c * ca) >> 14, m[o + 7] = (c * sa) >> 14, m[o + 8] = n;
    const up = div(PUSH, HELD[0] + HELD[1] * s.cut[f]) * t;
    for (let i = 0; i < 3; i++) s.pos[f * 3 + i] = (s.pos[f * 3 + i] - ((up * ((m[o + i * 3 + 2] * RATE[i]) >> 14)) >> 8)) & 536870911;
  }
}

const met = { f: 0, side: 2, v: 0 }; // what the last look ran into: which stack, which side of a plate, and how far in from the plate's back

export function draw(display, params) {
  const s = params.st, [k1, k2] = s.k, { m, e, lag, high, bow, ink, cut } = s;
  const bend = k1 < 32768 ? (k1 * 24000) >> 15 : 24000 + (((k1 - 32768) * 8192) >> 12), gone = 65536 - k2, slit = gone < 2731 ? gone * 5 : 13655 + (((gone - 2731) * 7200) >> 14); // how far the plates are bent, 65536 to the way to the next, and how much of a needle's room is gap
  for (let f = 0; f < 2; f++) for (let n = 0; n < STEPS; n++) { // what comes back from every depth, with the pulses on their way down
    let c = s.tone[f * STEPS + n], lit = 0;
    for (let i = 0; i < 8; i++) if (s.age[i] < 8192) lit = max(lit, ((PULSE - abs(n * 32 + 16 - s.age[i])) * s.loud[i]) >> 10);
    if (lit > 0) c = mix(c, HOT[f], (min(lit, 256) * (12288 - n * 32)) >> 14);
    for (let w = 0; w < 3; w++) ink[(f * 4 + w) * STEPS + n] = mix(0, c, 256 - (((256 - SIDE[w]) * min(n, 24) * 43) >> 10));
    ink[(f * 4 + 3) * STEPS + n] = c;
  }
  const gx = [], gy = [], r = [], inv = [], at0 = [], edge = [], left = 65536 - slit;
  for (let f = 0; f < 2; f++) {
    for (let i = 0; i < 3; i++) {
      const o = f * 9 + i * 3, j = f * 3 + i;
      gx[j] = (m[o] * PER[i]) >> 14, gy[j] = (m[o + 1] * PER[i]) >> 14, r[j] = (m[o + 2] * RATE[i]) >> 14, inv[j] = div(BACK[i], m[o + 2]);
      at0[j] = (s.pos[j] >> 4) - ((gx[j] * 63 + gy[j] * 127) >> 1);
    }
    edge[f] = div(16777216, (PER[2] * s.c[f]) >> 14);
    const a = (s.swing[6 + f] >>> 6) & 65535, c = (s.swing[8 + f] >>> 6) & 65535, b = f * 76;
    for (let i = 0; i < 76; i++) bow[b + i] = (((bend >> 2) * ((27525 * sine(a + i * 980) + 10486 * sine(i * 1878 + 65536 - c)) >> 14)) >> 14) + (bend >> 2);
  }
  const id = new Int32Array(196), far = new Int32Array(196), into = new Int32Array(196), much = slit ? 16 : 16 + MANY, half = slit >> 1, deep = DEEP - ((gone * 3) >> 7); // three rows of LEDs, and one more
  let row = 0, many0 = 0, many1 = 0;
  const see = (x, o, by0, by1) => { // what is met straight down from an LED: which plate, which side of it, how far down, and how far in from the plate's back. by looks past a plate's back edge
    let hit = 8 << 16, end = deep, v0 = 0, left0 = 0;
    for (let f = 0; f < 2 && end; f++) {
      const j = f * 3, q = ((e[f * 2] * (2 * x - 63) + e[f * 2 + 1] * (2 * row - 127)) >> 1) + 1228800, i = f * 76 + (q >> 15); // 75 LEDs in is the middle of the panel
      const a = ((at0[j + 2] + gx[j + 2] * x + gy[j + 2] * row) >> 4) + bow[i] + (((bow[i + 1] - bow[i]) * ((q >> 7) & 255)) >> 8) - (f ? by1 : by0) - (32768 - (THICK >> 1)), v = a & 65535;
      let t = (max(v - THICK, 0) * inv[j + 2] + 32767) >> 15;
      if (t >= end) continue;
      const u0 = ((at0[j] + gx[j] * x + gy[j] * row) >> 4) - (32768 - (TALL >> 1)), u1 = (at0[j + 1] + gx[j + 1] * x + gy[j + 1] * row) >> 4;
      let plate = a >> 16, side = t ? 2 : 3, out = (v * inv[j + 2]) >> 15;
      do { // one plate after another. A way down that is beside one, or in a gap of it, moves to where the plate begins, if it is still in it there
        const b = u1 - ((r[j + 1] * t) >> 8) + lag[f * 32 + (plate & 31)], c = (b << MANY) - half, z = c & 65535;
        const d = (u0 - ((r[j] * t) >> 8) + high[f * 1024 + (plate & 31)] + ((high[f * 1024 + (((c >> 16) * 7 + plate * 11) & 1023)] * (gone >> 2)) >> 14)) & 65535;
        if (z <= left + 64 && d <= TALL + 16) { hit = ((f * 4 + side) << 16) | ((plate & 31) << 8) | ((c >> much) & 255), end = t, v0 = v, left0 = clip((WANE - d) >> 1, t, DEEP - 1); break; }
        if (z > left + 64) t += (((z - left) * inv[j + 1]) >> (14 + MANY)) + 1, side = 1;
        else t += (((d - TALL) * inv[j]) >> 14) + 1, side = 0;
        if (t >= out) plate--, out += inv[j + 2] * 2, t = out - ((THICK * inv[j + 2]) >> 15) + 1, side = 2;
      } while (t < end);
    }
    id[o] = hit, far[o] = left0, into[o] = v0;
  };
  const fill = (o, n) => { // between two LEDs that meet the same side of the same plate every LED does
    for (let i = 1; i < n; i++) id[o + i] = id[o], far[o + i] = far[o] + (((far[o + n] - far[o]) * i) >> (n >> 1)), into[o + i] = into[o] + (((into[o + n] - into[o]) * i) >> (n >> 1));
  };
  const seen = (o) => ink[(id[o] >> 16) * STEPS + (far[o] >> 5)];
  const paint = (o) => {
    for (let x = 0; x < W; x++, o++) {
      let c = seen(o);
      if (((id[o] >> 16) & 3) === 3) { // cut. Along its back the edge of a plate ends in the middle of an LED, and there what is behind it shows too
        const f = (id[o] >> 18) & 1, q = (into[o] * edge[f]) >> 12, by = into[o] + 40;
        if (f) many1++; else many0++;
        if (q < 256) see(x, 195, f ? 0 : by, f ? by : 0), c = mix(seen(195), c, q);
      }
      display.setPixel(x, row, c >>> 16, (c >> 8) & 255, c & 255);
    }
  };
  for (let y = 0; y <= H; y += 2) {
    const o = y & 2 ? 65 : 0;
    row = y;
    for (let x = 0; x <= W; x += 4) see(x, o + x, 0, 0);
    for (let x = 0; x < W; x += 4) {
      if (id[o + x] === id[o + x + 4]) { fill(o + x, 4); continue; }
      see(x + 2, o + x + 2, 0, 0);
      for (let i = x; i < x + 4; i += 2) if (id[o + i] === id[o + i + 2]) fill(o + i, 2); else see(i + 1, o + i + 1, 0, 0);
    }
    if (y < H) paint(o);
    if (!y) continue;
    row = y - 1;
    for (let x = 0; x < W;) { // the row between two. Where the two differ an edge runs, and it is halfway along
      if (id[x] === id[65 + x]) { id[130 + x] = id[x], far[130 + x] = (far[x] + far[65 + x]) >> 1, into[130 + x] = (into[x] + into[65 + x]) >> 1, x++; continue; }
      let n = x + 1;
      while (n < W && id[n] !== id[65 + n]) n++;
      const a = x ? id[129 + x] : -1, b = n < W ? id[n] : -1;
      for (const half = (x + n) >> 1; x < n; x++) {
        const want = x < half ? a : b, o = id[x] === want ? x : 65 + x;
        if (id[o] === want) id[130 + x] = want, far[130 + x] = far[o], into[130 + x] = into[o];
        else see(x, 130 + x, 0, 0);
      }
    }
    paint(130);
  }
  cut[0] += (many0 - cut[0]) >> 3, cut[1] += (many1 - cut[1]) >> 3;
}
