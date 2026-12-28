// ===== Patternflow pattern =====
// Title:   Elastic Rebound
// Family:  rebound
// Idea:    Broad bands of light run across a panel that is cut from edge to edge, and nothing seems to happen. Both sides of every cut are being pushed along it and the cut will not give, so the bands lean over it further and further and light gathers where they are bent most. Then one cut lets go, somewhere along its length. The break runs out both ways, the bands spring straight behind it with a piece of themselves left on the other side, and what was held goes out over the panel as light and sets off the next cut
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 759, sheet 761; elastic rebound (H. F. Reid, 1910) and the bend beside a locked fault (J. C. Savage and R. O. Burford, 1973), both from memory
// Round:   761
// ===============================
// @matrix 64x128
// @knobs Hold=-1..1, Bands=0..4, Lay=-1..1, Dye=0..1
// Buttons: K1 tap lets the cut that holds the most go now, and it sets off the others
//
// Knob 1: how well the cuts hold. All the way down they hardly do, so the bands stay straight and slide past one another with small breaks one at a time. All the way up they hold for fifteen seconds, the bands bend over half the panel, and everything goes at once
// Knob 2: how many bands there are, from one that is wider than the panel to a dozen fine ones
// Knob 3: which way the bands lie. From one end to the other they turn half way round
// Knob 4: the two dyes. Rose and ultramarine, magenta and mint, crimson and cyan, violet and green, gold and plum
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, F = 3, FAR = 1280, LONG = 768, FAST = 26000; // distances are in eighths of an LED, and what happens after a break is kept every four thousandths of a second
const ONE = 1 << 20, TAP = 600000, RATE = 145, REST = 960, NEXT = 420; // a load of one is eighteen LEDs of push on either side, more or less with K1
const CUT = [ // which way each one runs, out of 65536 for all the way round, where the middle of it is, and which side of it is on top
  [-10950, 30, 66, -1], [4600, 32, 20, 1], [-8200, 40, 112, 1],
];
const WIDTH = [504, 936, 1638, 2520, 4096]; // the layers go by 65536 to about five of them, and this is how much of that an LED is
const WRAP = 262143, BED = 2048; // and come round again after twenty
const DYE = [ // for each, seven steps from still to breaking for the one layer and for the next
  0, 4, 16, 0, 20, 66, 0, 60, 160, 0, 130, 230, 60, 206, 255, 176, 240, 255, 255, 255, 255, 4, 0, 18, 20, 6, 80, 40, 40, 180, 30, 110, 240, 90, 190, 255, 190, 236, 255, 255, 255, 255,
  0, 0, 12, 14, 0, 70, 66, 0, 156, 170, 0, 170, 250, 50, 150, 255, 176, 170, 255, 250, 236, 0, 2, 14, 0, 20, 76, 26, 20, 176, 120, 20, 200, 236, 70, 190, 255, 180, 196, 255, 250, 240,
  8, 4, 0, 46, 22, 0, 126, 66, 0, 214, 128, 0, 255, 190, 40, 255, 230, 136, 255, 252, 230, 12, 2, 4, 56, 12, 6, 140, 44, 4, 230, 104, 0, 255, 176, 50, 255, 226, 150, 255, 252, 230,
  0, 6, 10, 0, 34, 40, 0, 96, 84, 20, 176, 100, 150, 236, 90, 246, 250, 130, 255, 255, 236, 0, 4, 14, 0, 24, 56, 0, 80, 110, 0, 170, 130, 110, 236, 120, 230, 250, 150, 255, 255, 236,
  0, 4, 16, 0, 20, 66, 0, 60, 160, 0, 130, 230, 60, 206, 255, 176, 240, 255, 255, 255, 255, 14, 4, 0, 62, 20, 0, 150, 60, 0, 236, 120, 0, 255, 184, 40, 255, 230, 140, 255, 252, 230,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const word = () => new Int32Array(F);
  const s = params.st = { sine: new Int32Array(257), bed: new Int32Array(BED), near: new Int32Array(FAR), bend: new Int32Array(FAR), dark: new Int32Array(FAR), fade: new Int32Array(LONG), calm: new Int32Array(LONG + 1), beat: new Int32Array(LONG + 1), ink: new Uint8Array(6144), k: new Int32Array(4), load: word(), most: word(), past: word(), go: word(), wait: word(), from: word(), over: word(), sway: new Uint32Array(F), slip: new Uint32Array(F), slow: word(), nx: word(), ny: word(), tx: word(), ty: word(), px: word(), py: word(), first: 1, lit: -1, held: -999, dice: 0, us: 0, flow: 0, owe: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0, x = 268435456, y = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0, n = 0; i < BED; n++) { // layers thick and thin, each as bright as it happens to be and few of them very. 1024 on top of it for every other one
    let t = 56 + ((draw16(s) * 116) >> 16);
    if (BED - i - t < 56) t = BED - i;
    const q = draw16(s) >> 6, l = (n & 1 ? 1024 + 300 : 130) + (((q * q) >> 10) * 11 >> 4);
    for (let j = 0; j < t; j++, i++) s.bed[i] = l;
  }
  for (let i = 0, a = 11744051; i < FAR; i++) s.dark[i] = 256 - (a >> 16), a = Math.floor(a * 64632 / 65536);
  for (let i = 0, b = 16777216; i < LONG; i++) s.fade[i] = b >> 12, b = Math.floor(b * 65210 / 65536);
  s.calm[0] = 4096;
  for (let i = 0, x = 268435456, y = 0, b = 16777216; i < LONG; i++) { // it springs back past where it will stay, and settles
    s.calm[i + 1] = x >> 16, s.beat[i + 1] = ((b >> 12) * Math.min(8, i + 1)) >> 3;
    const u = Math.floor((x * 64213 - y * 1798) / 65536);
    y = Math.floor((y * 64213 + x * 1798) / 65536), x = u, b = Math.floor(b * 64880 / 65536);
  }
  for (let i = 0; i < F; i++) {
    s.sway[i] = draw16(s) * 65536, s.slip[i] = draw16(s) * 65536, s.slow[i] = 36000 + (draw16(s) >> 2), s.past[i] = draw16(s) * 4;
    s.load[i] = draw16(s) * 6 + 480000, s.go[i] = -1, s.most[i] = ONE + draw16(s) * 6;
  }
}
const limit = (s, i) => { const k = s.k[0]; return div(s.most[i], 256) * (256 + (k < 0 ? (k * 170) >> 8 : k >> 2)); };
function snap(s, i) { // it lets go somewhere along its length, and is over a while after the break has come to the last corner
  s.go[i] = 0, s.wait[i] = 0, s.from[i] = (draw16(s) % 640) - 320, s.over[i] = 0;
  const a = turn(s, i), tx = wave(s, a + 16384), ty = wave(s, a);
  for (let c = 0; c < 4; c++) {
    const x = (c & 1) * 63 - CUT[i][1], y = (c >> 1) * 127 - CUT[i][2] - (wave(s, s.slip[i] >>> 16) * 14 >> 14);
    s.over[i] = Math.max(s.over[i], REST + Math.abs(((x * tx + y * ty) >> 11) - s.from[i]) + ((Math.abs(y * tx - x * ty) >> 11) * 11 >> 3));
  }
}
function set(s, i) { // and sets off those that hold enough, one after another
  const k = s.k[0], need = 400 - (k < 0 ? k * 6 : k);
  snap(s, i);
  for (let n = 1, at = NEXT; n < F; n++) {
    const j = (i + n) % F;
    if (s.go[j] >= 0 || s.wait[j] || (s.load[j] >> 10) * 1024 < (limit(s, j) >> 10) * need) continue;
    s.wait[j] = at, at += NEXT;
  }
}
const turn = (s, i) => CUT[i][0] + ((wave(s, s.sway[i] >>> 16) * 3300) >> 14); // the cuts themselves turn a little, back and forth, in a minute and a half
const push = (s, i, k, lay) => (Math.min(FAST, (18 + ((s.k[0] * (s.k[0] < 0 ? 6 : 10)) >> 8)) * k) * (wave(s, turn(s, i) + 16384 - lay) >> 2)) >> 12; // how far a load of one carries the bands along the cut, 65536 for five layers, and no further than that, so that fine ones do not flicker as they go by
const wide = (s) => { const g = Math.min(3, s.k[1] >> 8); return WIDTH[g] + (((WIDTH[g + 1] - WIDTH[g]) * (s.k[1] - g * 256)) >> 8); };
const lie = (s) => 22200 + s.k[2] * 64;
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], first = s.first;
  for (let i = 0; i < 4; i++) {
    const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i];
    s.k[i] = first ? w : s.k[i] + (div(d, 6) || Math.sign(d));
  }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.us, 1000);
  s.us -= d * 1000, s.flow = (s.flow + d * 2) & WRAP;
  if (first) s.first = 0, s.load[0] = limit(s, 0) - RATE * 400;
  if (input && input.btnPressed && input.btnPressed[0]) { // the one that holds the most of those that are still
    let j = -1;
    for (let i = 0; i < F; i++) if (s.go[i] < 0 && (j < 0 || s.load[i] > s.load[j])) j = i;
    if (j >= 0) s.load[j] = Math.max(s.load[j], TAP), set(s, j); else s.owe = 1; // with all of them going, the first to be done goes again
  }
  for (let i = 0; i < F; i++) {
    s.sway[i] += d * s.slow[i], s.slip[i] += d * (s.slow[i] + 9000);
    if (s.go[i] < 0) {
      s.load[i] += d * RATE;
      if (s.wait[i]) { if ((s.wait[i] -= d) <= 0) snap(s, i); }
      else if (s.load[i] > limit(s, i)) set(s, i);
    } else if ((s.go[i] += d) >= s.over[i]) { // what has moved stays where it is
      s.past[i] = (s.past[i] + (((s.load[i] >> 8) * push(s, i, wide(s), lie(s))) >> 12)) & WRAP;
      s.go[i] = -1, s.load[i] = 0, s.most[i] = ONE + draw16(s) * 6;
      if (s.owe) s.owe = 0, s.load[i] = TAP, set(s, i);
    }
  }
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (DYE[l * 42 + i] * (256 - f) + DYE[l * 42 + 42 + i] * f) >> 8;
  for (let p = 0; p < 2; p++) for (let i = 0; i < 1024; i++) {
    const j = div(i, 171), h = div((i - j * 171) * 256, 171);
    for (let z = 0; z < 3; z++) s.ink[(p * 1024 + i) * 3 + z] = (one(p * 21 + j * 3 + z) * (256 - h) + one(p * 21 + j * 3 + 3 + z) * h) >> 8;
  }
}
function hold(s) { // how far to either side of a cut the bands bend
  const k = s.held = s.k[0], far = 112 + ((k * (k < 0 ? 72 : 190)) >> 8), sq = far * far;
  for (let i = 0, sum = 0; i < FAR; i++) s.near[i] = div(4096 * sq, sq + i * i), s.bend[i] = div(sum * 163, far * 256), sum += s.near[i];
}
export function draw(display, params) {
  const s = params.st, { bed, near, bend, dark, fade, calm, beat, ink, go, from } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  if (s.k[0] !== s.held) hold(s);
  const k = wide(s), lay = lie(s), cx = (k * wave(s, lay + 16384)) >> 14, cy = (k * wave(s, lay)) >> 14, grip = s.k[0] < 0 ? 4096 + s.k[0] * 14 : 4096;
  const word = () => new Int32Array(F), own = word(), bent = word(), load = word(), lamp = word(), u = word(), v = word();
  for (let i = 0; i < F; i++) {
    const a = turn(s, i);
    s.tx[i] = wave(s, a + 16384), s.ty[i] = wave(s, a), s.px[i] = CUT[i][1] * 256, s.py[i] = CUT[i][2] * 256 + ((wave(s, s.slip[i] >>> 16) * 14) >> 6);
    const all = ((load[i] = s.load[i] >> 8) * push(s, i, k, lay)) >> 12;
    bent[i] = (all * (grip >> 4)) >> 8, own[i] = s.past[i] + all, lamp[i] = go[i] < 0 ? 0 : (load[i] * fade[go[i] >> 2]) >> 12;
  }
  for (let y = 0; y < H; y++) {
    let base = (y - 64) * cy - 32 * cx + s.flow;
    for (let i = 0; i < F; i++) {
      const a = -s.px[i], b = y * 256 - s.py[i];
      u[i] = ((b * s.tx[i]) >> 8) - ((a * s.ty[i]) >> 8), v[i] = ((a * s.tx[i]) >> 8) + ((b * s.ty[i]) >> 8);
    }
    for (let x = 0; x < W; x++, base += cx) {
      let ph = base, warm = 0, hit = 0, shut = 256;
      for (let i = 0; i < F; i++) {
        const d = u[i], n = Math.abs(d) >> 11, side = d < 0 ? -1 : 1, b = bent[i] * side;
        const t = go[i] < 0 ? -1 : go[i] * 8 - Math.abs((v[i] >> 11) - from[i]) * 8 - n * 11, z = t < 0 ? 0 : (t >> 5) + 1; // 0 where the break has not come by yet
        ph += own[i] * side + ((((bend[n] * b) >> 12) - b) * calm[z] >> 12), warm += (((near[n] * load[i]) >> 12) * calm[z]) >> 12, hit += (beat[z] * lamp[i]) >> 12;
        if (side === CUT[i][3]) shut = (shut * dark[n]) >> 8;
        u[i] -= s.ty[i], v[i] += s.tx[i];
      }
      const b = bed[(ph & WRAP) >> 7], lit = Math.max(0, 1750 + ((warm * 11 + hit * 14) >> 4)), g = Math.min(1023, ((((b & 1023) * lit) >> 12) * (256 + shut)) >> 9), j = ((b & 1024) + g) * 3;
      display.setPixel(x, y, ink[j], ink[j + 1], ink[j + 2]);
    }
  }
}
