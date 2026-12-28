// ===== Patternflow pattern =====
// Title:   Place Value
// Family:  placevalue
// Idea:    A panel has no half light. It makes one out of sheets that are only on or off, the first worth a half, the next a quarter, the next an eighth, and laid exactly over one another these three add up to eight even steps from dark to light. Here they are taken apart. Each turns and bends its own way, so wherever a sheet goes from off to on there is an edge, and the heavier the sheet the harder the edge. They swing open and back again and never all lie flat at once. Only a tap does that
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 766, sheet 768; brightness from weighted bits, the way an LED panel is driven (binary code modulation), and the place values of binary numbers
// Round:   768
// ===============================
// @matrix 64x128
// @knobs Fold=0..1, Weight=0..4, Bend=-1..1, Spread=-1..1
// Buttons: K1 tap lays the sheets flat on one another, and if they are that already, pries them open
//
// Knob 1: how sharply the whole pile is folded, like paper. All the way down it lies smooth, from there it bends along one long crease, and all the way up the creases have come closer together and every edge crosses the panel in pleats
// Knob 2: how the light is shared out. All the way down the first sheet has nearly all of it and is one hard plate, bright on black, in the middle each sheet has half of what the one before it has, and all the way up the lightest has the most and its stripes run over everything
// Knob 3: how the light underneath is bent. In the middle the big edges are wide arcs, all the way up they close into whole rounds, one for each sheet, and all the way down they bend away from each other
// Knob 4: how far the sheets are turned from one another. All the way down they lie together and the light goes up in even bands side by side, and all the way up they lie right across each other
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, SHEETS = 3; // sixty steps a second
const DEEP = [-40, -256, 140], OWN = [0, 120, -150], BIG = [0, -100, 110], NEAR = [0, 0, 7000]; // for each sheet, how far it turns, how much it bends by itself, how much finer it gets, and how much nearer the middle of its light comes, by which its bands go from broad to narrow
const TURN = 14000, SLIDE = 14, STEEP = 48000, MIDDLE = 590558003, LEAN = 8000; // how far the second one goes of 65536 to a turn, how many LEDs it slides, one over 22400 for the slope of the light, the light at the middle of the panel, and how far the light swings from side to side
const APART = 7500, SWING = 5000, WRING = 2500, PRY = 11000, UP = 14000; // how far open the sheets are, 16384 for as far as DEEP says, and how far they go to either side of that. How much further round an end of the panel is than its middle, how far a tap pries them, and how far K4 opens them on top of that
const FOLD = 256, CREASE = 400, PLEAT = 1000; // how steep a side of a fold is, 256 for as far across as up, how far one row goes of 65536 from one fold to the next, and how much farther it goes with K1 all the way up
const FAN = 50, PULL = 4, HOLD = 66, CALM = 96, BLUR = 16; // the round goes on this much a step, and a tap this much of 256. How long it holds them. From what speed an edge is smeared, and how many steps of going it is smeared over
const SHARE = [230, 26, 0, 196, 52, 8, 146, 73, 37, 90, 86, 80, 56, 80, 120]; // K2's five stops, and in each what every sheet is worth of 256
const TINT = [0, 0, 0, 0, 30, 38, 0, 66, 78, 6, 122, 132, 78, 72, 216, 138, 140, 244, 226, 220, 255, 255, 253, 248]; // eight lights, and between the fourth and the fifth, where the first sheet comes in, another colour
const LOW = [0, 0, -256, -256], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(257), sum: ints(W), ink: new Uint8Array(3072), coef: ints(18), spin: ints(3), k: ints(4), want: ints(4), first: 1, us: 0, fan: 3600, tie: 0, goal: 0, hold: 0, ask: 0, open: 0, wrung: 0, fold: 0, crease: 0, was: 0, wound: 0, a: 0, b: 0, c: 0, d: 0, side: 0, way: 0, steep: 0, co: 0, mu: 0, mw: 0, sx: 0, sy: 0, ph: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 1024; i++) { // from one light to the next
    const v = i * 7, j = (v >> 10) * 3, g = v & 1023;
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (TINT[j + z] * (1024 - g) + TINT[j + 3 + z] * g) >> 10;
  }
  const some = () => Math.floor(Math.random() * 4294967296) >>> 16;
  s.a = some(), s.b = some(), s.c = some(), s.d = some(), s.side = some() & 32768;
}
// How far open the sheets are, how much further round they are at an end of the panel, and how far they are folded
function gape(s) {
  const { k, tie } = s, f = wave(s, s.fan), e = Math.abs(tie), t = (e * e * (768 - 2 * e)) >> 16, down = Math.min(0, k[3]), up = Math.max(0, k[3]), n = k[0];
  s.crease = CREASE + ((n * n * PLEAT) >> 16);
  const own = APART + ((APART * down + UP * up) >> 8) + ((f * (SWING + ((4200 * down - 2000 * up) >> 8))) >> 14), end = WRING + ((wave(s, s.b) * WRING) >> 14), fold = div((n < 128 ? n * 2 : 128 + n) * FOLD * 64, s.crease);
  s.open = tie < 0 ? own + ((PRY * t) >> 8) : (own * (256 - t)) >> 8, s.wrung = tie < 0 ? end : (end * (256 - t)) >> 8, s.fold = tie < 0 ? fold : (fold * (256 - t)) >> 8;
}
function step(s) {
  s.was = s.open, s.wound = s.wrung;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i], top = i === 1 ? 28 : i ? 12 : 5; s.k[i] += clip(div(d, 8) || Math.sign(d), -top, top); }
  if (s.ask && (s.tie === s.goal || (!s.goal && Math.abs(s.tie) < 128))) s.ask = 0, s.goal = Math.abs(s.open) < 3000 ? -256 : 256, s.hold = HOLD;
  if (s.tie !== s.goal) s.tie = s.tie < s.goal ? Math.min(s.goal, s.tie + PULL) : Math.max(s.goal, s.tie - PULL);
  else if (s.hold) s.hold--;
  else s.goal = 0;
  s.fan = (s.fan + FAN) & 65535;
  s.a = (s.a + 11) & 65535, s.b = (s.b + 17) & 65535, s.c = (s.c + 22) & 65535, s.d = (s.d + 7) & 65535;
  gape(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (s.first) gape(s), s.was = s.open, s.wound = s.wrung;
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
// The light is one curve, u u + c w w, from dark to light and back again, with its own middle outside the panel. A sheet is that same curve turned about the middle of the panel.
function lay(s) {
  const { k } = s, bend = Math.abs(k[2]);
  s.co = -25 + ((k[2] * (k[2] < 0 ? 225 : 281)) >> 8);
  s.steep = STEEP + (k[2] < 0 ? 50 : 200) * bend + (k[1] < 512 ? 80 * (512 - k[1]) : 0);
  s.mu = 19968 - (k[2] < 0 ? 30 : 46) * bend + ((wave(s, s.a) * 12) >> 6), s.mw = (wave(s, s.b) * 40) >> 6;
  s.way = s.side + ((wave(s, s.c) * LEAN) >> 14); // which way the light rises. It never goes so far round that it lies level
  s.sx = wave(s, s.d + 16384), s.sy = wave(s, s.d);
  s.ph = MIDDLE + wave(s, s.a * 3) * 10486;
}
// Along a row the light of a sheet is a square, so three numbers give all of it: where it starts, how it goes on, and how that changes
function row(s, y, to) {
  const { coef, spin } = s, now = ((y * 2 - 127) * s.wrung) >> 7, then = ((y * 2 - 127) * s.wound) >> 7, big = Math.min(16384, Math.abs(s.open)), turn = ((((y * 2 - 127) * s.crease) >> 1) + s.b * 3) & 65535, folded = (((turn < 32768 ? turn : 65535 - turn) - 16384) * s.fold) >> 14;
  for (let j = 0; j < SHEETS; j++) {
    const at = (s.open * DEEP[j]) >> 8, r = ((at + now) * TURN) >> 14, a = wave(s, s.way + r + 16384), b = wave(s, s.way + r), o = to + j * 3;
    const dx = folded - 8064 - ((((at * s.sx) >> 14) * SLIDE) >> 6), dy = y * 256 - 16256 - ((((at * s.sy) >> 14) * SLIDE) >> 6);
    const st = s.steep + div(s.steep * ((big * BIG[j]) >> 14), 256), c = s.co + ((big * OWN[j]) >> 14), m = s.mu - ((big * NEAR[j]) >> 14);
    const u = ((dx * a + dy * b) >> 14) - m, w = ((dy * a - dx * b) >> 14) - s.mw;
    coef[o] = s.ph + Math.floor((st * Math.floor(((u * u - m * m) * 256 + c * (w * w - s.mw * s.mw)) / 256)) / 65536);
    coef[o + 1] = Math.floor((st * Math.floor((u * a * 256 - c * w * b) / 32768)) / 16384);
    coef[o + 2] = Math.floor((st * (((a * a) >> 14) * 256 + c * ((b * b) >> 14))) / 4194304);
    spin[j] = Math.max(0, Math.abs(r - (((((s.was * DEEP[j]) >> 8) + then) * TURN) >> 14)) - CALM) * BLUR;
  }
}
export function draw(display, params) {
  const s = params.st, { ink, sum, k, coef, spin } = s, l = Math.min(3, k[1] >> 8), g = k[1] - l * 256;
  lay(s), row(s, 0, 0);
  for (let y = 0; y < H; y++) {
    sum.fill(0), row(s, y + 1, 9);
    for (let j = 0; j < SHEETS; j++) {
      const o = j * 3, v0 = coef[o], g0 = coef[o + 1], dd = coef[o + 2], dv = (coef[o + 9] - v0) | 0, dg = coef[o + 10] - g0, dp = coef[o + 11] - dd, p = 32768 >> j, top = 65536 - p;
      const w = (SHARE[l * 3 + j] * (256 - g) + SHARE[l * 3 + 3 + j] * g) >> 8;
      const thin = (x, g) => { // how much of a sheet one LED takes in, and how far it goes by in a fraction of a second
        const across = g >> 14, down = (dv + x * (dg + x * dp)) >> 14;
        return div(8388608, clip(Math.abs(across) + Math.abs(down) + Math.floor((Math.abs(down * (x - 32) - across * (y - 64)) * spin[j]) / 10430), 128, 131072));
      };
      let v = v0, gx = g0 + dd, next = thin(0, gx), inv = 0, on = 0;
      for (let x = 0; x < W; x++) {
        if (!(x & 7)) inv = next, next = thin(x + 8, gx + 16 * dd), on = (next - inv) >> 3;
        const u = (v >>> 14) & 131071, t = u > 65535 ? 131071 - u : u, q = t & (p - 1), high = q * 2 >= p, fold = high ? t >= top : t < p, near = Math.min(128, ((high !== fold ? p - q : q) * inv) >>> 16);
        sum[x] += (t & p ? 128 + near : 128 - near) * w;
        v = (v + gx) | 0, gx += 2 * dd, inv += on;
      }
      coef[o] = coef[o + 9], coef[o + 1] = coef[o + 10], coef[o + 2] = coef[o + 11];
    }
    for (let x = 0; x < W; x++) { const i = (clip(sum[x], 0, 65535) >> 6) * 3; display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]); }
  }
}
