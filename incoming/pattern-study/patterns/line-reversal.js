// ===== Patternflow pattern =====
// Title:   Line Reversal
// Family:  line-reversal
// Idea:    One gas hangs in front of a lamp and past its edge. In front of the
//          lamp it takes its own colours out of the light, and its lines are
//          dark. Past the edge the same lines shine. The panel is what a
//          spectroscope makes of that. The slit lies across it and the colours
//          run up and down, so a line is level while the gas is at rest. A
//          field gathers in a knot somewhere along the slit, and there every
//          line opens into two or three, each by a measure of its own. When
//          the knot lets go the openings run off both ways and shove the edge
//          of the lamp. All colour comes from how much gas the light has met,
//          ivory through teal to black in front of the lamp, and black through
//          vermilion to white beside it.
//          (Kirchhoff and Bunsen turned the lines dark, Zeeman split them.
//          From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 812, sheet 814
// Round:   814
// ===============================
// @matrix 64x128
// @knobs Split=-1..1, Gas=0..4, Lamp=-1..1, Spin=0.06..1
// Buttons: K1 tap opens every line from the middle out
//
// Knob 1: Split. How strong the field is. Down here every line is whole and lies nearly level. On the way up each opens into lenses, and up there they reach far over their neighbours and part of the field never lets go, so the panel is a net that swells and never quite shuts. The wider they open the more time they take
// Knob 2: Gas. How much gas the light goes through. Down here there is a breath of it, and only two lines are left, hairs on an empty panel that open and shut. On the way up they thicken and weaker ones come out one after another, and up there the whole panel is ruled with fine lines behind the strong ones
// Knob 3: Lamp. How much of the gas has the lamp behind it. Down here all of it, and every line is dark on ivory. On the way up the edge of the lamp comes in from the right, and up there the lamp is gone and the same lines burn on black. The lamp has weight and runs on between the clicks
// Knob 4: Spin. How fast the gas turns. Down here it hardly does and the lines run level. On the way up the end that comes toward us rises and the other sinks, more lines come in from above, and what was open closes. Up there no knot is left, and the lines pour down across the panel side by side
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, -1, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 96, OUT = 16; // how many cells of gas lie along the slit, one to an LED, and how many of them are off the panel on each side
const STEP = 10; // the longest step it takes, 1024 to a second
const BOLD = 15; // so many of the lines are the strong ones. The rest are drawn thinner
const LINES = [ // each line: where it lies, LEDs from the top, how far the field moves it, 256 to one, how much light it takes, 256 to one, and where on the way of K2 it comes out, 4096 to all. Some wait above the panel and under it until K4 brings them in
  [112, -256, 560, -900], [112, 220, 480, -900], [46, -330, 420, -900], [46, 260, 380, -900], [74, 0, 330, 100], [74, -380, 400, 350], [74, 310, 400, 450], [146, -120, 400, 600], [28, -200, 230, 900], [28, 210, 230, 1050], [-16, 100, 330, 1200], [-40, -120, 400, 700], [-62, 60, 420, 300], [172, 90, 420, 500], [17, -90, 190, 1500],
  [8, 30, 280, 2050], [57, -30, 340, 2050], [93, 40, 320, 2090], [124, 50, 340, 2190], [81, -50, 280, 2290], [36, 20, 300, 2390], [99, 30, 380, 2490], [66, 45, 260, 2590], [22, -20, 300, 2690],
  [87, 25, 340, 2790], [52, -30, 260, 2890], [118, -45, 280, 2990], [3, -25, 260, 3090], [105, 35, 300, 3190], [40, 25, 280, 3290], [62, 30, 280, 3390], [132, 20, 320, 3490],
];
const WAVE = 196, DAMP = 700, BACK = 500; // how fast an opening runs along the slit, in LEDs a second times itself, how soon it dies and how hard a line pulls itself together, 1024 to one
const KNOTS = 2, WIDE = 7, APART = 22, RATE = [9500, 9000]; // where the field gathers, half the width of a knot at least, how far the two stay apart, LEDs, and how soon one is full, 65536 to a second
const HOLD = 90, STILL = 9, LET = 13, REST = 15000; // how hard a knot holds the lines, how much it calms them, how hard it shoves the lamp when it lets go, LEDs a second, and how long until the next one starts, 65536 to a second
const SPLIT = [44, 700, 160], FULL = 2, SLOW = 400; // how far the lines open, 16 to an LED: with K1 down, how much more with it up, and how much of that is lost again on the way. With K1 up a line that is open far already opens less, by half at so many times as far as a knot does. And how much time they lose with it up, 1024 to all
const STAND = [2300, 1250, 2130, 5200, 3900]; // the part of the field that never lets go: how far it opens the lines with K1 up, 4096 to as far as a knot does, how close together its two waves lie, 65536 LEDs to a turn, and how fast they run, one each way
const KICK = 190000, SPAN = 34, TAPS = 14, PUSH = 210, TIRE = 2; // how fast a tap opens them, how narrow, how far, LEDs, how long it takes to, 1024 to a second, and how much less it does where they are open already
const BLOW = 1792, OVER = 5, SMEAR = 4, GUST = 6; // how fast a gust goes along the slit, 256 to an LED a second, how much faster its crest goes, how it smears, and how far it moves the lines, LEDs
const SPIN = [3, 66], RUSH = 900, ROLL = 600, HUB = 14, ROAM = 7, WASH = 3200, SHUT = 2700; // how far the far ends of the gas would shift the lines with K4 down and up, LEDs, how much more of that comes in the first clicks, 4096 to twice as much, how far from the middle of the gas that takes, 16 to an LED, where that middle is and how far it wanders, how much of the weak lines that washes out, and how much of what opens the others it shuts, 4096 to all
const HOME = 38, LEAN = 31, ENDS = [73, -12], BLUR = 16; // where the lamp ends, how much that edge leans, 256 to one, where it goes with K3 down and up, and how soft it is, 16 to an LED
const HEAVY = [400, 40]; // the lamp has weight, and the hand on K3 pushes it: how hard, and how soon it is at rest, so that it runs through the clicks and does not stop at each
const THIN = 150, THICK = [380, 170], FINE = 440, RISE = [500, 200]; // how thick a line is, 256 to an LED: with K2 down, how much more on the way and how much of that it loses, and how much thinner the weak ones are, 256 to as thick. And how much of K2 a strong one and a weak one take to come out, 4096 to all
const LAMP = [255, 250, 236], CUT = [320, 100, 85], GLOW = [255, 236, 216], LIT = [190, 42, 20]; // the lamp, how much of its red, green and blue the gas takes, 100 to one, and what the gas gives by itself

export function setup(params) {
  const cells = () => new Int32Array(N), falls = () => new Int32Array(1024);
  const s = params.st = {
    k: Int32Array.of(32768, 32768, 32768, 0), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, rest: 0, clock: 0, tap: 0,
    b: cells(), v: cells(), u: cells(), uv: cells(), d: cells(), e: cells(), // how far the lines are open in each cell and how fast that grows, 65536 to one, the same from a tap, and the wind
    x: new Int32Array(KNOTS), wide: new Int32Array(KNOTS), grow: new Int32Array(KNOTS), rate: new Int32Array(KNOTS), way: new Int32Array(KNOTS), held: new Int32Array(KNOTS), // the knots
    edge: HOME * 65536, push: 0, at: 0, haul: 0, // where the lamp ends, 65536 to an LED, and how fast that moves, by itself and then with the hand on it
    open: cells(), all: cells(), shaped: -1, far: 0, much: new Int32Array(LINES.length),
    bell: falls(), body: falls(), flat: new Int32Array(321), curve: new Int32Array(1025), side: new Int32Array(256),
    tau: new Int32Array(H), cut: new Uint8Array(1536), lit: new Uint8Array(1536),
  };
  for (let i = 0; i < 1024; i++) s.bell[i] = fade((i * i) >> 4) >> 4;
  for (let i = 0; i <= 320; i++) s.flat[i] = div(1048576, root(65536 + 64 * i * i));
  for (let i = 0; i <= 1024; i++) s.curve[i] = div(i * 65536, root((ROLL * ROLL + i * i) * 256));
  for (let i = 0; i < 256; i++) { const f = fade(div(mag(i - 128) * 4096, BLUR)); s.side[i] = clip(div((div(256 * (i < 128 ? 65536 : f), 65536 + f) - 128) * 280, 256) + 128, 0, 256); }
  for (let i = 0; i < 512; i++) {
    const t = div(i * 4096, 96), r = (t * root(root(t * 4096) * 4096)) >> 12;
    for (let c = 0; c < 3; c++) s.cut[i * 3 + c] = (LAMP[c] * fade(div(t * CUT[c], 100)) + 32768) >> 16, s.lit[i * 3 + c] = (GLOW[c] * (65536 - fade(div(r * LIT[c], 100))) + 32768) >> 16;
  }
  s.clock = deal(s, 32768) * 256;
  for (let i = 0; i < KNOTS; i++) s.way[i] = i ? -1 : 1;
  for (let i = 0; i < KNOTS; i++) place(s, i), s.grow[i] = i ? 20000 : 48000;
  for (let i = 0; i < 500; i++) step(s, STEP); // it has been going on before anyone looks
}
const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1
function root(n) {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function fade(x) { // e to the minus x, 4096 to one, 65536 to all
  const t = (x * 5909) >> 12, f = t & 4095;
  return t >> 12 > 16 ? 0 : (65536 - ((f * (45426 - ((f * (15743 - ((f * (3638 - ((f * 553) >> 12))) >> 12))) >> 12))) >> 12)) >> (t >> 12);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const turn = (s, rate) => Math.floor((s.clock * rate) / 1024) & 65535; // where something is that goes round so fast, 65536 to a turn a second
function place(s, i) { // where the field gathers next, not where the other is
  for (let z = 0; z < 8; z++) { s.x[i] = (OUT + 2 + deal(s, 60)) * 256; if (mag(s.x[i] - s.x[1 - i]) > APART * 256) break; }
  s.wide[i] = WIDE + deal(s, 7), s.rate[i] = RATE[0] + deal(s, RATE[1]), s.grow[i] = 0, s.held[i] = 1;
  if (deal(s, 10) < 7) s.way[i] = -s.way[i];
}
function run(b, v, h) { // an opening goes both ways along the slit, and out at the ends
  for (let x = 1; x < N - 1; x++) v[x] += (((b[x - 1] + b[x + 1] - 2 * b[x]) * WAVE) >> 10) * h - (((((v[x] >> 4) * DAMP) >> 10) * h) >> 6) - (((((b[x] >> 4) * BACK) >> 10) * h) >> 6);
  for (let x = 1; x < N - 1; x++) b[x] += (v[x] * h) >> 10;
  b[0] += ((b[1] - b[0]) * 14 * h) >> 10, b[N - 1] += ((b[N - 2] - b[N - 1]) * 14 * h) >> 10;
}
function step(s, h) {
  const { b, v, d, e, bell } = s;
  s.clock = (s.clock + h) & 0x7fffffff;
  for (let i = 0; i < KNOTS; i++) {
    s.grow[i] += (s.rate[i] * h) >> 10;
    if (!s.held[i]) { if (s.grow[i] > REST) place(s, i); continue; }
    if (s.grow[i] > 65536) { s.held[i] = 0, s.grow[i] = 0, s.push += s.way[i] * LET * 65536; continue; }
    const g = s.grow[i] >> 4, to = (((g * g) >> 12) * (8192 - g)) >> 12; // slow at first and slow at last, 4096 to one
    for (let x = 1; x < N - 1; x++) {
      const q = div(mag(x * 256 - s.x[i]), s.wide[i]);
      if (q >= 700) continue;
      const f = bell[q];
      v[x] += (((((s.way[i] * ((to * f) >> 8) - b[x]) >> 4) * HOLD >> 6) * f) >> 12) * h - ((((v[x] >> 4) * STILL >> 6) * f) >> 12) * h;
    }
  }
  if (s.tap > 0) for (let x = 1; x < N - 1; x++) s.uv[x] += ((((KICK - TIRE * s.u[x] - s.uv[x]) >> 6) * bell[min(1023, mag(x - N / 2) * SPAN)]) >> 12) * h;
  s.tap = max(0, s.tap - h);
  run(b, v, h), run(s.u, s.uv, h);
  d[N - 1] = (sine((turn(s, 15000) + sine(turn(s, 3700))) & 65535) * 9 + sine((turn(s, 9300) + 20000) & 65535) * 7) >> 2; // the wind comes in at the right and its crests catch up with its hollows
  for (let x = 0; x < N - 1; x++) e[x] = d[x] + (((((d[x + 1] - d[x]) >> 2) * (BLOW + ((d[x] * OVER) >> 8)) >> 6) * h) >> 10) + (((d[max(0, x - 1)] + d[x + 1] - 2 * d[x]) * SMEAR * h) >> 10);
  for (let x = 0; x < N - 1; x++) d[x] = e[x];
  s.push += ((HOME * 65536 - s.edge) >> 10) * h - (s.push >> 10) * h;
  s.edge += (s.push >> 10) * h;
}
const reach = (i, v) => (i === 1 ? v >> 2 : i === 3 ? Math.floor((v - 3932) * 65536 / 61604) : (v + 65536) >> 1); // where each knob is on its way, 65536 to all

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = reach(i, Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5)), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  const still = s.on;
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = PUSH;
  const wide = s.k[0] >> 6;
  s.rest += t * (1024 - ((((wide * wide) >> 10) * SLOW) >> 10));
  let n = s.rest >> 10;
  s.rest &= 1023;
  for (let i = div(n + STEP - 1, STEP); i > 0; i--) { const h = div(n, i); n -= h, step(s, h); }
  const k = s.k[2] >> 3, home = s.edge >> 8, low = ENDS[0] * 256, top = ENDS[1] * 256, to = (k < 4096 ? low + (((home - low) * k) >> 12) : home + (((top - home) * (k - 4096)) >> 12)) * 256;
  if (!still) s.at = to;
  for (let i = div(t + STEP - 1, STEP), m = t; i > 0; i--) { const h = div(m, i); m -= h, s.haul += ((to - s.at) >> 10) * h * HEAVY[0] - (s.haul >> 10) * h * HEAVY[1], s.at += (s.haul >> 10) * h; }
}

function shapes(s, k) { // how a line falls off to both sides, 16 to an LED, and how much of each there is, by K2, 4096 to all
  const { bell, body, much } = s, more = (k * k) >> 12, wide = THIN + ((THICK[0] * k - THICK[1] * more) >> 12);
  s.shaped = k, s.far = 0;
  for (let i = 0; i < 1024; i++) {
    body[i] = (132 * bell[min(1023, div(i * 4096, wide))]) >> 12;
    if (body[i]) s.far = i;
  }
  LINES.forEach(([, , q, from], i) => { much[i] = (q * clip(div((k - from) * 256, RISE[i < BOLD ? 0 : 1]), 0, 256)) >> 8; });
}

export function draw(display, params) {
  const s = params.st, { b, u, d, body, much, tau, cut, lit, side, curve, flat, open, all } = s, k0 = s.k[0] >> 4, at = s.at >> 8;
  if (s.shaped !== s.k[1] >> 4) shapes(s, s.k[1] >> 4);
  const k3 = s.k[3] >> 4, wide = SPLIT[0] + ((k0 * (SPLIT[1] - ((k0 * SPLIT[2]) >> 12))) >> 12), split = (wide * (4096 - ((k3 * SHUT) >> 12))) >> 12, wash = 4096 - ((k3 * WASH) >> 12);
  const spin = SPIN[0] * 64 + (((SPIN[1] - SPIN[0]) * ((k3 * (4096 + RUSH - ((k3 * RUSH) >> 12))) >> 12)) >> 6), hub = (OUT + HUB) * 256 + ((sine(turn(s, 5200)) * ROAM) >> 6);
  const stand = (((k0 * k0) >> 12) * STAND[0]) >> 12, one = turn(s, STAND[3]), two = turn(s, STAND[4]);
  for (let c = OUT - 1; c <= OUT + W; c++) { // how far the lines are open there and how far they have all gone, 256 to an LED
    const w = (b[c] >> 4) + ((((sine((c * STAND[1] + one) & 65535) + sine((c * STAND[2] - two) & 65535)) >> 3) * stand) >> 12), o = c * 256 - hub, i = mag(o), j = i >> 4, y = ((curve[j] + (((curve[j + 1] - curve[j]) * (i & 15)) >> 4)) * spin) >> 10;
    open[c] = ((div(w * 4096, 4096 + div((mag(w) * k0) >> 12, FULL)) * split) >> 8) + (((u[c] >> 4) * TAPS) >> 4), all[c] = ((d[c] * GUST) >> 8) + (o < 0 ? -y : y);
  }
  for (let x = 0; x < W; x++) {
    const c = x + OUT;
    tau.fill(0); // how much gas the light meets there, 96 to where a little more than a third is left
    for (let l = 0; l < LINES.length; l++) {
      const q = l < BOLD ? much[l] : (much[l] * wash) >> 12, moves = LINES[l][1];
      if (!q) continue;
      const y = LINES[l][0] * 16 + ((((open[c] * moves) >> 8) + all[c]) >> 4), i = min(320, mag((((open[c + 1] - open[c - 1]) * moves) >> 8) + all[c + 1] - all[c - 1]) >> 4), by = l < BOLD ? flat[i] : (flat[i] * FINE) >> 8; // 16 to an LED, and how steep it is there, so that it stays as thick
      const r = min(640, div(s.far * 4096, by));
      for (let j = max(0, (y - r + 15) >> 4), z = min(H - 1, (y + r) >> 4); j <= z; j++) tau[j] += (body[(mag(j * 16 - y) * by) >> 12] * q) >> 8;
    }
    for (let y = 0; y < H; y++) {
      const e = side[clip((x * 256 - at + (y - 64) * LEAN) >> 4, -128, 127) + 128], g = 256 - e, i = min(511, tau[y]) * 3;
      display.setPixel(x, y, (cut[i] * e + lit[i] * g) >> 8, (cut[i + 1] * e + lit[i + 1] * g) >> 8, (cut[i + 2] * e + lit[i + 2] * g) >> 8);
    }
  }
}
