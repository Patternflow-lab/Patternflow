// ===== Patternflow pattern =====
// Title:   Recto Verso
// Family:  both-sides
// Idea:    A sheet hangs in the panel, cut into bands. Every other band is paper and shows only the light that falls on its front. The ones between are open and show only the light behind the sheet, in another color. Glowing plates stand right through it. A plate leans over one half of the front, so behind the sheet it leans over the other half, and all along the line where it goes through, whatever is lit on the paper is dark in the opening next to it. Nothing on the sheet changes color. The plates turn, lean over and go across, and every band they pass changes places with its neighbors
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 786, sheet 788. R. Bunsen held a sheet with a spot of grease between two lamps (1843). The spot is dark on the bright side of the paper and bright on the dark side. From memory
// Round:   788
// ===============================
// @matrix 64x128
// @knobs Plates=0..1, Cut=0..4, Side=-1..1, Fold=0.06..1
// Buttons: K2 tap hangs a new sheet in the frame it is pressed, cut in other places
//
// Knob 1: how many of the first plate stand behind one another. It opens with one, nearly ninety LEDs high, and its light lies over the sheet in one broad field. To the right it gets lower and more of them come in from the edges, until there is a row of low plates forty LEDs apart and every band is crossed by parallel strips of light. The second plate gets low and is gone by the middle. A third kind comes in instead, halfway between the first and leaning the other way, so all the strips lie side by side
// Knob 2: how often the sheet is cut. All the way to the left it has a few cuts and the light is hardly broken. To the right a band of the other kind opens inside every band and grows, and then one more in each of those. It opens in the middle, at 2, where the first of them are fully grown
// Knob 3: which side of the sheet there is more of. It opens in the middle, at 0, as it was cut. To the left the openings close until only slits are left in the paper. To the right the paper shrinks until only thin strips of it hang before the light behind
// Knob 4: how the cuts run. It opens at 0.06, all the way to the left, where they are arcs round a point off the edge of the panel. To the right the arcs open until they are straight, a little before the middle, and then they fold into a steep zigzag
//
// Everything after this line is whole numbers, and firmware does the same sums. No knob has to wait, because the sheet is cut anew in the frame a knob moves.
const W = 64, H = 128, ALL = W * H, REACH = 1664, FROM = 800; // the panel, how long the ruler is that the cuts are marked on, eight marks to an LED, and where on it the middle of the panel lies
const TURN = [252921, -198233], SWING = [615214, 499006], ACROSS = [477000, 225577], DOWN = [198234, 293934], SLIDE = [389636, 485336]; // how far each plate gets round in a millisecond, 4294967296 to a turn: the line it cuts the sheet along, how it leans, where it is, and how much of it is in front
const FULL = 22400, HALVED = 720, WIDE = [352, 736]; // how high a plate is, 256 to an LED, how often knob 1 halves the first, 256 to once, and how far the second wanders from the middle, sixteen to an LED
const FRONT = [[0, 0, 0], [84, 94, 110], [255, 255, 250]];
const BACK = [[0, 0, 0], [196, 6, 112], [255, 104, 190]]; // the color of the paper and of an opening in the light of no plate, of one and of two
const LOW = [0, 0, -256, 15], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const wave = (sin, a) => { const j = (a & 65535) >> 6; return sin[j] + (((sin[j + 1] - sin[j]) * (a & 63)) >> 6); }; // 16384 to one, 65536 to a turn

export function setup(params) {
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: new Int32Array(1025), ink: new Uint8Array(2 * 257 * 3), cell: new Uint8Array(ALL), hard: new Uint8Array(REACH + 8), soft: new Uint8Array(REACH), way: new Uint32Array(10), seed: new Uint32Array(2), part: 0, stale: 3 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  [FRONT, BACK].forEach((list, side) => {
    for (let i = 0; i <= 256; i++) for (let z = 0, j = i >> 7 ? 1 : 0; z < 3; z++) s.ink[(side * 257 + i) * 3 + z] = list[j][z] + (((list[j + 1][z] - list[j][z]) * (i - j * 128)) >> 7);
  });
  const dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0; i < 10; i++) s.way[i] = mix(dice, i + 1);
  for (let i = 2; i < 4; i++) s.way[i] = (s.way[i] & 2147483648) + 805306368 + (s.way[i] & 536870911); // both plates begin well over to one side, so there is light at once
  s.seed[0] = mix(dice, 20), s.seed[1] = mix(dice, 21);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const v = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (v !== s.k[i]) { s.k[i] = v; if (i) s.stale = 3; }
  }
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000;
  const was = (s.way[4] + 1073741824) >>> 31;
  for (let i = 0; i < 2; i++) [TURN, SWING, ACROSS, DOWN, SLIDE].forEach((pace, j) => { s.way[j * 2 + i] += Math.imul(ms, pace[i]); });
  if ((s.way[4] + 1073741824) >>> 31 !== was) fresh(s, was); // out there it turns round, and the side it hides gets a new cut
  if (input && input.btnPressed && input.btnPressed[1]) fresh(s, 0), fresh(s, 1);
}

function fresh(s, e) { s.seed[e] = mix(s.seed[e], 77), s.stale |= 1 << e; }
function rule(s, seed, edge) { // marks the bands on the ruler: a band of one side opens inside every band of the other, and then one inside each of those
  const { hard, soft, k } = s, deep = k[1] >> 1;
  let from = 0, to = 0, side = -1;
  const lay = () => { // knob 3 takes the bands of one side away from both their edges
    if (side < 0) return;
    const less = min(256, (max(0, side ? -k[2] : k[2]) * 226) >> 8), cut = ((to - from) * less) >> 9, a = clip(from, 0, REACH + 8), b = clip(to, 0, REACH + 8), c = clip(from + cut, a, b), d = less < 256 ? clip(to - cut, c, b) : c;
    hard.fill(1 - side, a, c), hard.fill(side, c, d), hard.fill(1 - side, d, b);
  };
  const split = (a, b, q, level, h) => {
    const grown = clip(deep - level * 256, 0, 256), long = b - a;
    if (!grown || long < 64) {
      if (q === side) to = b;
      else lay(), from = a, to = b, side = q;
      return;
    }
    const w = (((long * (87 + ((56 * (h >>> 20)) >> 12))) >> 8) * grown) >> 8, m = a + ((long * (92 + ((72 * (h & 4095)) >> 12))) >> 8) - (w >> 1);
    split(a, m, q, level + 1, mix(h, 1)), split(m, m + w, 1 - q, level + 1, mix(h, 2)), split(m + w, b, q, level + 1, mix(h, 3));
  };
  for (let a = -(mix(seed, 94) % 640), i = 0, q = mix(seed, 95) & 1; a < REACH + 8; i++, q ^= 1) {
    const w = 624 + (mix(seed, 100 + i) & 255);
    split(a, a + w, q, 0, mix(seed, 300 + i)), a += w;
  }
  lay();
  hard.fill(hard[edge + 48], 0, edge + 48); // nothing ends less than six LEDs from the edge or from the point the arcs run round
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += hard[i];
  for (let i = 0; i < REACH; i++) soft[i] = (sum * 7 + 4) >> 3, sum += hard[i + 8] - hard[i]; // the edge of a band is one LED wide
}
function cut(s, e) { // puts the ruler on the panel, across or down, and bends it round a point off its edge
  const { cell, soft, k } = s, seed = s.seed[e], down = e, near = mix(seed, 91) & 1 ? 1 : -1;
  const far = (down ? 50 : 80) + (mix(seed, 97) % 17), flat = max(0, 96 - k[3]), bend = div((flat * flat * 1284) >> 7, far), fold = ((max(0, k[3] - 84) * 13) >> 3) * near; // 65536 divided by how far away the point is
  rule(s, seed, FROM - 4 * min(div(65536, max(1, bend)), down ? 64 : 128));
  const aside = down ? (mix(seed, 93) % 90) - 45 : (mix(seed, 92) % 56) - 28, shift = e * 3, keep = 255 - (7 << shift);
  let r = 1024;
  for (let y = 0; y < H; y++) for (let x = 0, last = 0; x <= W; x += 4) { // exact at every fourth LED, and straight between
    const p = x * 2 + 1 - W, q = y * 2 + 1 - H, a = near * (down ? p : q), b = (down ? q : p) - aside * 2;
    const t = a * 256 + ((bend * (a * a + b * b)) >> 10), v = max(1024, 1048576 + ((bend * t) >> 4));
    for (let i = x ? 2 : 6; i; i--) r = (r + div(v, r)) >> 1;
    const next = div(t * 128, 1024 + r) + ((fold * (abs((b & 127) - 64) - 32) * 16) >> 7) + FROM * 4;
    if (x) for (let i = 0; i < 4; i++) { const o = y * W + x - 4 + i; cell[o] = (cell[o] & keep) | (soft[clip((last + (((next - last) * i) >> 2)) >> 2, 0, REACH - 1)] << shift); }
    last = next;
  }
}
export function draw(display, params) {
  const s = params.st, { k, sin, ink, cell, way } = s, less = (k[0] * (HALVED * 2 - ((k[0] * HALVED) >> 8))) >> 8;
  const per = [div(83886080, (FULL * (512 - (less & 255))) >> ((less >> 8) + 9)), div(83886080, FULL)], half = per[0] * 8, low = max(0, ((((256 - k[0]) * (256 - k[0]) * (256 - k[0])) >> 13) * 9 >> 6) - 32), more = min(256, k[0] * 3); // a sixteenth of an LED and half of one. There are 16777216 from a plate to the next of its kind, a bit more than three times its height. The second plate gets low as knob 1 goes up, and the third kind gets high
  const u = [0, 0], dx = [0, 0], dy = [0, 0], ends = new Int32Array(12), fade = [min(256, low * 64), min(256, more * 64)];
  for (let i = 0; i < 2; i++) {
    const at = (j) => wave(sin, way[j * 2 + i] >>> 16), turn = way[i] >>> 16, nx = wave(sin, turn + 16384), ny = wave(sin, turn);
    const o = clip((at(1) * 720) >> 8, -16384, 16384), lean = (14700 * ((o * (49152 - ((o * o) >> 14))) >> 15)) >> 14, c = wave(sin, lean), h = wave(sin, lean + 16384); // it leans to one side, comes up fast and goes over to the other
    for (let side = 0; side < 2; side++) { // a place is lit where the plate takes up more than a third of its sky. That is all of it from the line to a straight edge, and one edge lies before the line and one past it
      const long = 25600 + (((side ? -11000 : 11000) * at(4)) >> 14), over = (((side ? -long : long) * c) >> 14), up = (((long * h) >> 14) * 90) >> 8, n = (i * 2 + side) * 2;
      ends[n] = div((up + over) * 1024, 5), ends[n + 1] = div((up - over) * 1024, 5);
    }
    dx[i] = (nx * per[i]) >> 10, dy[i] = (ny * per[i]) >> 10;
    if (i) u[1] = -((((WIDE[0] * at(2)) >> 14) * dx[1] + ((WIDE[1] * at(3)) >> 14) * dy[1]) >> 4); // the second wanders about the middle
    else { const p = (way[4] >>> 16) + 16384, go = 16384 - abs((p & 65535) - 32768); u[0] = -((((32 * abs(nx) + 64 * abs(ny)) >> 10) * ((go * 35) >> 5)) >> 14) * per[0]; } // the first goes all the way across and off the panel
    u[i] -= (63 * dx[i] + 127 * dy[i]) >> 1;
  }
  for (let i = 0; i < 4; i++) ends[8 + i] = (ends[i ^ 1] >> 8) * more, ends[4 + i] = (ends[4 + i] >> 8) * low; // the third kind leans the other way
  for (let e = 0; e < 2; e++) if (s.stale & (1 << e)) cut(s, e);
  s.stale = 0;
  let R = 0, G = 0, B = 0;
  const till = (end, v, p) => clip(div((end - v) * 16, p) + 128, 0, 256); // how much of an LED lies before an edge, 256 for all of it
  const lit = (n, far, p) => {
    const a = ((far + 8388608) & 16777215) - 8388608, h = p * 8;
    if (a < -h) return till(ends[n + 1], -a, p);
    if (a >= h) return till(ends[n], a, p);
    const f = div((a + h) * 16, p);
    return (till(ends[n], 0, p) * f + till(ends[n + 1], 0, p) * (256 - f)) >> 8;
  };
  const seen = (side, a, b) => { // the light of the first, the second and the third kind, 256 for one plate and never more than two
    let sum = lit(side * 2, a, per[0]);
    if (fade[0]) sum += (lit(side * 2 + 4, b, per[1]) * fade[0]) >> 8;
    if (fade[1]) sum += (lit(side * 2 + 8, a + 8388608, per[0]) * fade[1]) >> 8;
    return min(512, sum);
  };
  const tone = (part, a, b, all) => { // the front where it is paper, the back where it is open, and both on the cut between them
    for (let side = 0; side < 2; side++) {
      const open = (part * 293) >> 3, much = ((side ? open : 256 - open) * all) >> 8;
      if (!much) continue;
      const n = (side * 257 + (seen(side, a, b) >> 1)) * 3;
      R += ink[n] * much, G += ink[n + 1] * much, B += ink[n + 2] * much;
    }
  };
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) { // the sheet past the line of the first plate is cut one way, and the sheet before it the other
    const a = u[0] + y * dy[0] + x * dx[0], b = u[1] + y * dy[1] + x * dx[1], on = a < -half ? 0 : a < half ? div((a + half) * 16, per[0]) : 256;
    R = G = B = 0;
    if (on) tone(cell[o] & 7, max(a, half), b, on);
    if (on < 256) tone(cell[o] >> 3, min(a, -half - 1), b, 256 - on);
    display.setPixel(x, y, R >> 8, G >> 8, B >> 8);
  }
}
