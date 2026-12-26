// ===== Patternflow pattern =====
// Title:   Wide Berth
// Family:  line
// Fabric:  furrows
// Idea:    Fine copper lines run down the dark side by side, and wherever something unseen comes up between two of them they part, go round it and close again behind it. A little teal light spills off each line into the space it leaves.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 714; lines moved aside row by row by the long side of a right angle, so that they part round an opening and never cross or break
// Round:   714
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Lines=0..4, Run=-1..1, Spill=-1..1
// Knob 1: Part. What the lines go round. At -1 many small things, like pebbles in a stream; at 0 a few long openings; towards 1 these give way to one dark river that winds the whole way down, with the lines along its banks.
// Knob 2: Lines. How many. At 0 five, far apart; at 2 eight; at 4 ten, close together.
// Knob 3: Run. How they lie. At 0 they sway a little, all together; towards -1 they are drawn together where the lamp is, like a sheaf with a tie round it; towards 1 they swing in wide bends from side to side.
// Knob 4: Spill. How much light runs off a line into the space beside it. At -1 none, and only the bends shine, bare wire; at 1 every space fills with teal, brightest in the openings.
// Buttons: K1 tap makes every opening spring wide at once and push the lines together; they swing back and settle in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const N = 9, FEW = 4, MOST = 18; // the openings, how many of them are the large ones, and how many lines at most
const GAP = [3400, 2750, 2160, 1860, 1660]; // from one line to the next, 256ths of an LED, by the second knob
const GO = [3300000, 2150000, 1190000, 1730000, 2610000]; // how far each slow angle turns in a tick, 2^32 to a turn: the two sways, the lamp across and down, and across again
const INK = [0x000000, 0x201516, 0x5c3e38, 0xb89284, 0xf8e4cc, 0xfffaf0], FOLD = [0x000000, 0x06181c, 0x0e3840, 0x2a6c70, 0x70a89c, 0xc0dcc8]; // a line and the space beside it, from unlit to lit

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const LONG = new Int32Array(1025); // the root of one and a square, Q14
for (let i = 0; i <= 1024; i++) LONG[i] = Math.floor(Math.sqrt(268435456 + i * i * 256));
const hyp = (a, b) => (a > b ? (a * LONG[div(b * 1024, a)]) >> 14 : b ? (b * LONG[div(a * 1024, b)]) >> 14 : 0); // the long side of a right angle
const LEAF = new Int32Array(258), SOFT = new Int32Array(258), POOL = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const q = 65536 - i * i, p = 256 - i;
  LEAF[i] = Math.floor((q * (q >> 8)) / 1024); // Q14, how wide an opening is along its length, from its widest to its end
  SOFT[i] = (p * p * (256 + 2 * i)) >> 16; // the light across a line, from its middle out
}
for (let i = 0, g = 16777216; i < 1024; i++) POOL[i] = Math.min(65535, g >> 8), g -= div(g, 600) + 1; // the light by how far the lamp is, squared
const ramp = (S, i) => {
  const n = (i * 5) >> 10, f = (i * 5) & 1023;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = c * 256 + p + (((q - p) * f) >> 10); }
  return c;
};
const COL = Uint32Array.from({ length: 1024 }, (_, i) => ramp(INK, i)), DEEP = Uint32Array.from({ length: 1024 }, (_, i) => ramp(FOLD, i));

function rnd(s, n) {
  let r = s.seed;
  r = (r ^ (r << 13)) >>> 0, r = (r ^ (r >>> 17)) >>> 0, r = (r ^ (r << 5)) >>> 0;
  s.seed = r;
  return (r >>> 8) % n;
}
const ints = (n) => new Int32Array(n);
function newState() {
  return {
    seed: 1, acc: 0, first: 1, ph: new Uint32Array(5), k: ints(4), want: ints(4), breath: 0, push: 0, flow: 0,
    at: ints(N), lane: ints(N), y: ints(N), v: ints(N), big: ints(N), r: ints(N), // each opening: where across it means to be, between which lines it is, how far down, how fast it goes, how large it means to be and how large it is
    X: ints((H + 2) * MOST), c: ints(N), row: ints(W), fold: ints(W), // where each line is on each row, from the one above the panel to the one below, 256ths of an LED
    part: ints(N), up: ints(N), down: ints(N),
  };
}
const lampX = (s) => 8192 + ((sin(s.ph[2] >>> 16) * 4300 + sin(s.ph[4] >>> 16) * 1700) >> 14);
const lampY = (s) => 16384 + ((sin(s.ph[3] >>> 16) * 11000) >> 14);
// from one line to the next, and wider when they are to be drawn together
const gap = (s) => {
  const i = Math.min(3, s.k[1] >> 8), g = mix(GAP[i], GAP[i + 1], s.k[1] - i * 256);
  return g + ((g * Math.max(0, -s.k[2])) >> 9);
};
// one of them starts again below the panel, a little behind the last of its kind and, of six places, where there is the most room
function born(s, i) {
  const few = i < FEW, from = few ? 0 : FEW, to = few ? FEW : N, wait = few ? 54 : 30;
  s.lane[i] = 0, s.r[i] = 0, s.big[i] = few ? 2500 + rnd(s, 1700) : 1500 + rnd(s, 900), s.v[i] = 6000 + rnd(s, 1100);
  let last = 172 - wait, best = -1;
  for (let j = from; j < to; j++) if (j !== i) last = Math.max(last, s.y[j] >> 16);
  for (let n = 0; n < 6; n++) {
    const x = 2560 + rnd(s, 11264), y = last + wait + rnd(s, 16);
    let near = 1 << 30;
    for (let j = 0; j < to; j++) if (j !== i) { const dx = (x - s.at[j]) >> 8, dy = (y - (s.y[j] >> 16)) >> 1; near = Math.min(near, dx * dx + dy * dy); }
    if (near > best) best = near, s.at[i] = x, s.y[i] = y * 65536;
  }
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  s.flow = (s.flow + 12288) & 0xffffff; // the river goes by as fast as the openings do
  const g = gap(s);
  for (let i = 0; i < N; i++) {
    s.y[i] -= s.v[i];
    // it keeps to the space between two lines, the one nearest where it means to be; to change over it closes first
    const to = Math.floor((s.at[i] - 8192 + (g >> 1)) / g), gone = s.y[i] < -24 * 65536;
    if (gone || to !== s.lane[i]) s.r[i] -= (s.r[i] >> 4) + 4;
    else s.r[i] += (s.big[i] - s.r[i]) >> 5;
    if (s.r[i] <= 0) { s.r[i] = 0, s.lane[i] = to; if (gone) born(s, i); }
  }
  // a tap makes them all spring wide, and they swing back
  s.push -= ((s.breath * 149) >> 16) + ((s.push * 13) >> 9);
  s.breath = clip(s.breath + s.push, -46000, 76800);
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) || 1;
    for (let i = 0; i < GO.length; i++) s.ph[i] = rnd(s, 65536) * 65536;
    s.ph[2] = s.ph[3] = 0; // the lamp opens near the middle, and so does the first of them
    s.k.set(s.want);
    for (let i = 0; i < N; i++) s.y[i] = -100 * 65536, s.at[i] = 8192;
    for (let i = 0; i < N; i++) born(s, i);
    for (let i = 0; i < N; i++) s.y[i] -= 78 * 65536;
    s.at[0] = 5632 + rnd(s, 5120);
    for (let i = 0; i < 300; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 3900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { k, X, c, row, fold, part, up, down } = s, g = gap(s), half = Math.min(MOST >> 1, div(12288, g) + 2), many = half * 2;
  const wide = Math.max(0, k[0]), small = Math.max(0, -k[0]), bend = Math.max(0, k[2]), tied = Math.max(0, -k[2]);
  // how large each opening is now, and how far it reaches ahead of its middle and behind
  for (let i = 0; i < N; i++) {
    const r = (s.r[i] * (256 + (s.breath >> 8))) >> 8, few = i < FEW;
    const size = Math.min(7400, (r * (few ? 256 - ((small * 100 + tied * 110) >> 8) : small)) >> 8), long = (size * (few ? 820 - (small >> 1) : 860)) >> 8;
    part[i] = (size * (256 - wide)) >> 8;
    up[i] = (long * 236) >> 8, down[i] = (long * 330) >> 8;
    if (part[i] < 8) up[i] = down[i] = 0;
  }
  // Where every line is on every row. They start out even, and each opening in turn moves all of them, and the openings after it,
  // away from its own middle: what was d away is as far as the long side of a right angle on d and on how wide it is there. So a
  // line never crosses another one, and none is ever cut.
  const p0 = s.ph[0] >>> 16, p1 = s.ph[1] >>> 16, a0 = mix(1700, 4200, bend), a1 = mix(500, 1400, bend), p2 = s.flow >> 8;
  const lx = lampX(s), ly = lampY(s), river = (wide * (256 + (s.breath >> 8))) >> 8;
  for (let y = -1; y <= H; y++) {
    const o = (y + 1) * MOST;
    for (let n = 0; n < many; n++) X[o + n] = (n - half) * g + (g >> 1);
    for (let i = 0; i < N; i++) c[i] = s.lane[i] * g;
    for (let i = 0; i < N; i++) {
      const dy = y * 256 - (s.y[i] >> 8), far = dy < 0 ? up[i] : down[i], d = Math.abs(dy);
      if (d >= far) continue;
      const z = div(d * 4096, far), h = (part[i] * (LEAF[z >> 4] + (((LEAF[(z >> 4) + 1] - LEAF[z >> 4]) * (z & 15)) >> 4))) >> 14, C = c[i];
      if (h < 2) continue;
      for (let n = 0; n < many; n++) { const v = X[o + n] - C; X[o + n] = v < 0 ? C - hyp(-v, h) : C + hyp(v, h); }
      for (let j = i + 1; j < N; j++) { const v = c[j] - C; c[j] = v < 0 ? C - hyp(-v, h) : C + hyp(v, h); }
    }
    // turned right, one dark river the whole way down in place of the openings, and its banks widen and narrow as they go by
    const at = p2 + y * 512, bank = (river * (2000 + ((sin(at) * 800) >> 14) + ((sin(at * 2 + 9000) * 450) >> 14))) >> 8;
    const sway = 8192 + ((sin(p0 + y * 360) * a0) >> 14) + ((sin(y * 620 - p1) * a1) >> 14) + ((((sin(at + 20000) * 2600) >> 14) * wide) >> 8);
    // turned left, all of them drawn together where the lamp is
    const e = Math.min(256, Math.abs(y * 256 - ly) >> 6), tie = 4096 - ((tied * (((LEAF[e] * 3800) >> 14) - 1000)) >> 8);
    for (let n = 0; n < many; n++) {
      const u = X[o + n], v = u - ((u * bank) >> 15) + (n < half ? -bank : bank) + sway;
      X[o + n] = tied ? lx + (((v - lx) * tie) >> 12) : v;
    }
  }

  const strong = 572 - (Math.max(0, k[1] - 512) >> 3) - (tied >> 1); // many lines or close ones, each a little less
  const bare = Math.max(0, -k[3]), spill = mix(240 + ((wide * 130) >> 8), 0, bare) + ((Math.max(0, k[3]) * 190) >> 8);
  for (let y = 0; y < H; y++) {
    const o = (y + 1) * MOST, fy = (y * 256 - ly) >> 4, fy2 = (fy * fy * 3) >> 3, side = clip(fy, -512, 512);
    row.fill(0), fold.fill(0);
    for (let n = 0; n < many; n++) {
      const v = X[o + n], next = n + 1 < many ? X[o + n + 1] : v;
      if (v > 16896 || (v < -512 && next <= 0)) continue;
      const m = (X[o + n + MOST] - X[o + n - MOST]) >> 1, fx = (v - lx) >> 4, pool = POOL[Math.min(1023, (fx * fx + fy2) >> 10)];
      const face = clip((((m * clip(fx, -512, 512)) >> 9) * side) >> 9, -180, 180); // the side of a bend that looks to the lamp takes more of it
      let light = 154 + ((((pool * strong) >> 16) * (256 + face)) >> 8);
      if (tied) light = (light * clip(256 - (((Math.abs(n * 2 + 1 - many) - 7) * tied) >> 2), 0, 256)) >> 8; // the ones far out go dark, so that what is tied stands alone
      if (bare) light = (light * mix(256, 128 + Math.min(200, Math.abs(m) * 2), bare)) >> 8; // or only the bends shine
      const full = (light * spill * 210) >> 16, room = next - v;
      if (full > 30 && room > 128) { // what runs off it, bright at the line and gone by the next
        const inv = div(4194304, room), x0 = Math.max(0, (v + 255) >> 8), x1 = Math.min(W - 1, next >> 8);
        for (let x = x0; x <= x1; x++) { const q = 256 - (((x * 256 - v) * inv) >> 14); fold[x] = Math.max(fold[x], (full * q * q) >> 16); }
      }
      let w = (hyp(256, Math.abs(m)) * 410) >> 8; // as thick on a slant as upright, and thicker where the lamp is near
      w += (w * pool) >> 17;
      const inv = div(4194304, w), x0 = Math.max(0, (v - w + 255) >> 8), x1 = Math.min(W - 1, (v + w) >> 8);
      for (let x = x0; x <= x1; x++) row[x] = Math.max(row[x], (light * SOFT[Math.min(256, (Math.abs(x * 256 - v) * inv) >> 14)]) >> 8);
    }
    for (let x = 0; x < W; x++) {
      if (row[x] <= 30 && fold[x] <= 30) continue;
      const p = COL[Math.min(1023, row[x])], q = DEEP[Math.min(1023, fold[x])];
      display.setPixel(x, y, Math.max(p >>> 16, q >>> 16), Math.max((p >> 8) & 255, (q >> 8) & 255), Math.max(p & 255, q & 255));
    }
  }
}
