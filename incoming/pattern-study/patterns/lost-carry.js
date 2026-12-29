// ===== Patternflow pattern =====
// Title:   Lost Carry
// Family:  carry
// Idea:    An adding machine that keeps time. Ten times a second a line is struck across the panel, one light to a column, and each light stands on the row that two numbers add up to, one for how far across it is and one for how many beats have gone by. A place of the sum that is full ought to hand one on to the next. Where that is dropped, the light comes down half a panel away from its line, and it comes down blue. The beats do not weigh the same. Every other line is gone in two and a half seconds, and one in sixteen stays for thirteen, so the lines stand behind the newest one like the marks on a ruler and close up in to one bent cloth, its crest wandering slowly from side to side, with pieces cut out of it and laid somewhere else
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 769, sheet 771; munching squares, the display hack Jackson Wright found on the PDP-1 at MIT in 1962 (HAKMEM, items 146 to 148), and addition inside one word with the carries held back at chosen places
// Round:   771
// ===============================
// @matrix 64x128
// @knobs Lose=-1..1, Apart=0..6, Slope=-1..2, Arch=0..1
// Buttons: K1 tap turns the places over, so that what was carried is lost and what was lost is carried, and after two seconds back again
//
// Knob 1: how much of what is carried gets lost. All the way down nothing is and the lines are one whole grey cloth, a little way up blue pieces of it already lie somewhere else, in the middle they lie half a panel away, and from there two places lose it and what was lost turns against the rest, until steep blue streams cross the white from the other side
// Knob 2: how far each line is from the one before. All the way down they lie on one another as one white wave with a lot of black round it, at the opening they are three rows apart, and from there they are turned as well, each a little more than the last, until they cross in sheaves that open and close
// Knob 3: how the lines lie. All the way down they climb in long low hills, at the opening they fall a little to the right, and all the way up they are few and steep and sweep down the panel in one long bend
// Knob 4: how they are bent. All the way down they are ruled straight, then one fold comes up in the middle and gets higher, and all the way up there are four folds and the light runs down their sides
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667; // sixty steps a second
const BEAT = 6, REST = [24, 36, 52, 80, 128]; // steps to a beat, and how many beats a line stays lit: every other one, every fourth, eighth and sixteenth, and one in sixteen
const CUT = [800, 420, 60], TIP = 170, SWING = 30000; // K1's stops, how steep the cuts lie, 256 for one row down to a column across, how far that sways, and how far their ends lean one way and the other
const ROAM = [0, 4096, 7400], SIDE = 40; // K1's too, how far the crest of a line wanders from the crest of the last ones, 256 to a column, and how many columns are kept either side of the panel for that
const TILT = [0, 0, 0, -190, -520], SWEEP = 400; // K1's last one, how far a light that landed wrong is turned away from its line, 256 for one row to a column, and K3's, how much higher the bend gets on the steep half, 256 for twice as high
const STRIDE = [170, 768, 820, 860], FAN = [0, 24, 210, 390]; // K2's, how far apart two lines are, 256 to a row, and how far one is turned from the next
const SLOPE = [-90, 154, 420, 760], SPACE = [256, 256, 400, 620], LIFE = [256, 256, 190, 110]; // K3's, how steep a line is, how much farther apart they are than K2 says, and how much of their time they stay, 256 for all of it
const WAVE = [0, 5200, 6500, 8500, 9500, 8600, 7000, 5400, 4200], TURN = [150, 165, 185, 215, 260, 340, 450, 600, 800]; // K4's, how high a line is bent, 256 to a row, and how much of a turn that takes from one column to the next, 16384 for a whole one
const FULL = 112, FRESH = 15, HEAD = 12; // how bright a line is of 127, how much brighter one just struck is, and for how many steps
const GLOW = [150, 96, 56]; // how much of its light the three rows behind it have
const STEEP = [256, 256, 220, 190, 166, 146, 130, 118, 108]; // and how much it has itself where the line runs down so many rows from one column to the next
const SMEAR = [256, 160, 120, 100, 86, 76, 69, 63], MOVE = [4, 6, 0, 3, 3, 0, 4, 0, 0, 4], HEAVY = 24; // turned by hand, a light is drawn along the way it has just come: what it has left over so many rows more than one, how many steps of that way, and which line stands still as K2 packs them
const RIGHT = [0, 0, 0, 34, 34, 38, 104, 104, 110, 206, 206, 210, 255, 255, 255], WRONG = [0, 0, 0, 14, 4, 84, 44, 22, 214, 112, 116, 255, 232, 238, 255]; // light that lands where the sum says, and light that does not
const LOW = [-256, 0, -256, 0], HIGH = [256, 1536, 512, 256], FAST = [6, 12, 6, 2];
const { imul, abs, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { lit: new Uint8Array(W * H), ink: new Uint8Array(768), sine: ints(256), k: ints(4), want: ints(4), now: ints(10), old: ints(10), fold: ints(W + 2 * SIDE), was: ints(W + 2 * SIDE), first: 1, us: 0, n: 0, sub: 0, base: 0, ask: 0, tie: 0, goal: 0, hold: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 256; i++) { // from no light to all of it, for either of the two
    const c = i > 127 ? WRONG : RIGHT, v = (i & 127) * 4, j = min(3, v >> 7), g = v - (j << 7), most = j < 3 ? 128 : 124;
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = ((c[j * 3 + z] * (most - g) + c[j * 3 + 3 + z] * g) / most) | 0;
  }
  s.n = Math.floor(Math.random() * 4294967296) >>> 16, s.base = Math.floor(Math.random() * 4294967296) >>> 17;
}
// What the knobs make of the sum: how far it goes on a beat, how far one line is turned from the next, how steep the cuts are, how far a lost carry sets a light back, 64 rows for the highest place and 32 for the next, how long a line stays, how it lies, how far its crest wanders, how far apart K2 alone would set them, how far what landed wrong is turned, and the bend itself
function lay(s) {
  const { k, now, old, fold, was } = s, turn = (s.tie * s.tie * (768 - 2 * s.tie)) >> 16, flat = pick(WAVE, k[3], 5), high = flat + ((((flat * clip(k[2] - 256, 0, 256)) >> 8) * (SWEEP - ((k[3] * SWEEP) >> 8))) >> 8), round = pick(TURN, k[3], 5) * 4;
  old.set(now), was.set(fold);
  now[5] = pick(LIFE, k[2] + 256, 8), now[8] = pick(STRIDE, k[1], 9), now[0] = (now[8] * pick(SPACE, k[2] + 256, 8)) >> 8, now[1] = pick(FAN, k[1], 9), now[2] = pick(CUT, k[0] + 256, 8);
  for (let m = 0; m < 2; m++) { const z = 256 - clip(k[0] + 256 - m * 256, 0, 256), q = 256 - (m ? z : (z * z) >> 8); now[3 + m] = (q + (((256 - 2 * q) * turn) >> 8)) * (64 >> m); }
  now[9] = (pick(TILT, k[0] + 256, 7) * (256 - turn)) >> 8, now[6] = pick(SLOPE, k[2] + 256, 8), now[7] = (pick(ROAM, k[0] + 256, 8) * (320 - k[3])) >> 8;
  for (let i = 0; i < W + 2 * SIDE; i++) fold[i] = (high * (16384 - wave(s, 16384 + (40 + SIDE - i) * round))) >> 14;
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  if (s.ask && !s.goal && !s.tie) s.ask = 0, s.goal = 256, s.hold = 90;
  if (s.tie !== s.goal) s.tie += s.tie < s.goal ? 8 : -8;
  else if (s.hold) s.hold--;
  else s.goal = 0;
  lay(s);
  if (++s.sub === BEAT) s.sub = 0, s.n = (s.n + 1) & 16777215, s.base = (s.base + s.now[0]) & 32767;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (s.first) s.first = 0, lay(s), lay(s);
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { lit, ink, now, old, fold, was } = s, [stride, fan, cut, , , , lean, roam, , tilt] = now, go = now.map((v, i) => abs(v - old[i]) * MOVE[i]);
  const off = [0, now[4], now[3], now[3] + now[4]].map((v) => (v + 128) >> 8), slide = [0, go[4], go[3], go[3] + go[4]];
  lit.fill(0);
  for (let j = REST[4] - 1; j >= 0; j--) { // every line that may still be lit, the oldest first
    const n = (s.n - j) & 16777215, rest = REST[n & 1 ? 0 : n & 2 ? 1 : n & 4 ? 2 : n & 8 ? 3 : 4] * BEAT * now[5] >> 8, age = j * BEAT + s.sub;
    if (age >= rest) continue;
    const u = 256 - ((age * 256 / rest) | 0), v = ((u * (384 - (u >> 1)) * FULL) >> 16) + (age < HEAD ? ((HEAD - age) * FRESH / HEAD) | 0 : 0);
    if (!v) continue;
    const tip = cut + ((wave(s, imul(n, 96)) * TIP) >> 14), turned = lean + ((wave(s, imul(n, 1810)) * fan) >> 14), lead = ((wave(s, imul(n, 128)) * SWING) >> 14) + imul(n, 21);
    const b = (s.base - imul(j, stride) + imul(HEAVY, now[8]) - lead) >> 8, late = abs(imul(j, stride - old[0]) - imul(HEAVY, now[8] - old[8])) * MOVE[0], top = 20 + (imul(n, 8) >> 8);
    const from = SIDE * 256 + ((wave(s, imul(n, 455)) * roam) >> 14), left = from >> 8, part = from & 255;
    for (let x = -1, last = 0, next = 0; x < W; x++) {
      const e = x - 28, f = fold[left + x], line = turned * e + f + (((fold[left + x + 1] - f) * part) >> 8) + lead, right = line >> 8, wrong = (line + tilt * e) >> 8, run = right - last, stray = wrong - next;
      last = right, next = wrong;
      if (x < 0) continue;
      const a = (line - tip * e) >> 8, sum = ((a & 79) + (b & 79)) ^ ((a ^ b) & 48), lost = (((a & b) | ((a | b) & ~sum)) >> 4) & 3; // added with nothing handed on out of two of the places, and which of them had something to hand on
      const back = off[lost], d = lost ? stray : run, tall = clip(abs(d), 1, 8), far = min(7, (late + abs(f - was[left + x]) * 4 + abs(e) * (go[1] + go[6] + (lost ? go[9] : 0)) + slide[lost]) >> 8), y = (lost ? wrong : right) + b - back + top + (d < 0 ? tall - 1 : 0), rows = far + tall, w = (((v * SMEAR[far]) >> 8) * STEEP[tall]) >> 8, tint = back ? 128 : 0;
      for (let i = 0; i < rows + 3; i++) { const l = i < rows ? w : (w * GLOW[i - rows]) >> 8, p = ((y - i) & 127) * W + x; if (l > (lit[p] & 127)) lit[p] = l | tint; }
    }
  }
  for (let i = 0; i < W * H; i++) { const c = lit[i] * 3; display.setPixel(i & 63, i >> 6, ink[c], ink[c + 1], ink[c + 2]); }
}
