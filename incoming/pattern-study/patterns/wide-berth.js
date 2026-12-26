// ===== Patternflow pattern =====
// Title:   Wide Berth
// Family:  line
// Fabric:  furrows
// Idea:    Lines of light run down the dark side by side, gold where a lamp is near them and orange and then red away from it, and wherever something unseen comes up between two of them they part, go round it and close again behind it. The gap they leave fills with indigo light.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 714; lines moved aside row by row by the long side of a right angle, so that they part round an opening and never cross or break; new colours and knobs, 26 December
// Round:   714
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Lines=0..6, Weight=-1..1, Tint=-1..1
// Knob 1: Part. How far the lines part. At -1 they run side by side and nothing comes between them; at 0 they part round openings more than half as long as the panel; at 1 one opening takes the whole panel and pushes them out to its edges.
// Knob 2: Lines. How many. At 0 two or three, far apart; at 2, where it opens, four or five; at 6 eight, with the dark still showing between them.
// Knob 3: Weight. How thick the lines are. At -1 they are hairs, an LED or two across; at 0 some are thin and some thick; at 1 they are broad bands with only a dark seam between them.
// Knob 4: Tint. The colours, both at once. At -1 wisteria lines and sapphire light between them; at 0 gold, orange and red lines and indigo light; at 1 lemon-gold lines and cobalt light.
// Buttons: K1 tap makes every opening spring wide at once and push the lines together; they swing back and settle in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const N = 4, MOST = 12; // the openings, and how many lines at most, some of them off the panel
const MANY = [640, 896, 1152, 1400, 1640, 1860, 2048]; // 256ths of a line across the panel, by the second knob
const GO = [3380000, 3850000, 1310000, 1810000, 2390000]; // how far each slow angle turns in a tick, 2^32 to a turn: the two sways, the lamp across and down, and across again
// A line, and the light in an opening, from unlit to lit, at five places of the fourth knob. The panel makes them stronger than they are here.
const INK = [
  [0x000000, 0x2a1250, 0x6628a6, 0x9856cc, 0xc28ae0],
  [0x000000, 0x560a2a, 0xb41c48, 0xdc5a68, 0xeca090],
  [0x000000, 0x711a00, 0xc04c00, 0xdaa000, 0xeed678],
  [0x000000, 0x7f3c00, 0xd48900, 0xe3c100, 0xf2e486],
  [0x000000, 0x8c5b00, 0xe3c100, 0xebe200, 0xf7f39f],
];
const FOLD = [
  [0x000000, 0x11225f, 0x274faa, 0x4f91d2, 0x94c8e4],
  [0x000000, 0x0a2850, 0x1f5ca0, 0x3c8cc8, 0x70b4e0],
  [0x000000, 0x140040, 0x3500ab, 0x593ebe, 0x6d55c6],
  [0x000000, 0x0e094a, 0x282db4, 0x485cc3, 0x6076cc],
  [0x000000, 0x00174b, 0x004ab6, 0x346fc5, 0x588fd1],
];
const OPEN = [20, 215, 297, 385, 485], SHUT = [20, 168, 228, 138, 0]; // how large the openings are, 256ths of what they mean to be, at five places of the first knob: every other one, and those between them
const NEAR = [256, 165, 222, 182, 246, 170, 210, 192]; // some lines stand nearer than others: how bright each of eight side by side is, 256ths, and the brighter the thicker
const WEIGHT = [46, 165, 256, 440, 1000]; // how thick they all are, 256ths of the thickness they open at, at five places of the third knob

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
for (let i = 0, g = 16777216; i < 1024; i++) POOL[i] = Math.min(65535, g >> 8), g -= div(g, 450) + 1; // the light by how far the lamp is, squared
// the 256 steps of a line or of an opening, unlit to lit, for where the fourth knob is
function dye(S, k, out) {
  const n = Math.min(3, (k + 256) >> 7), u = (k + 256 - n * 128) * 2;
  for (let i = 0; i < 256; i++) {
    const j = i >> 6, f = i & 63;
    let c = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const p = mix((S[n][j] >> b) & 255, (S[n + 1][j] >> b) & 255, u), q = mix((S[n][j + 1] >> b) & 255, (S[n + 1][j + 1] >> b) & 255, u);
      c = c * 256 + p + (((q - p) * f) >> 6);
    }
    out[i] = c;
  }
}

function rnd(s, n) {
  let r = s.seed;
  r = (r ^ (r << 13)) >>> 0, r = (r ^ (r >>> 17)) >>> 0, r = (r ^ (r << 5)) >>> 0;
  s.seed = r;
  return (r >>> 8) % n;
}
const ints = (n) => new Int32Array(n);
function newState() {
  return {
    seed: 1, acc: 0, first: 1, ph: new Uint32Array(5), k: ints(4), want: ints(4), breath: 0, push: 0, dyed: 999, col: new Uint32Array(256), deep: new Uint32Array(256),
    at: ints(N), lane: ints(N), y: ints(N), v: ints(N), big: ints(N), r: ints(N), // each opening: where across it means to be, between which lines it is, how far down, how fast it goes, how large it means to be and how large it is
    X: ints((H + 2) * MOST), c: ints(N), row: ints(W), fold: ints(W), cov: ints(W), // where each line is on each row, from the one above the panel to the one below, 256ths of an LED
    part: ints(N), up: ints(N), down: ints(N),
  };
}
// from one line to the next, 256ths of an LED
const gap = (s) => { const i = Math.min(5, s.k[1] >> 8); return div(4194304, mix(MANY[i], MANY[i + 1], s.k[1] - i * 256)); };
// one of them starts again below the panel, a little behind the last and, of six places, where there is the most room
function born(s, i) {
  s.lane[i] = 0, s.r[i] = 0, s.big[i] = 2700 + rnd(s, 1500), s.v[i] = 7050 + rnd(s, 800);
  let last = 136, best = -1;
  for (let j = 0; j < N; j++) if (j !== i) last = Math.max(last, s.y[j] >> 16);
  for (let n = 0; n < 6; n++) {
    const x = 2560 + rnd(s, 11264), y = last + 54 + rnd(s, 16);
    let near = 1 << 30;
    for (let j = 0; j < N; j++) if (j !== i) { const dx = (x - s.at[j]) >> 8, dy = (y - (s.y[j] >> 16)) >> 1; near = Math.min(near, dx * dx + dy * dy); }
    if (near > best) best = near, s.at[i] = x, s.y[i] = y * 65536;
  }
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  const g = gap(s), near = 256 - Math.max((Math.max(0, k[0]) * 3) >> 2, 96);
  for (let i = 0; i < N; i++) {
    s.y[i] -= s.v[i];
    // it keeps to the space between two lines, the one nearest where it means to be, and the larger it is the nearer the middle; to change over it closes first
    const to = Math.floor((((s.at[i] - 8192) * near >> 8) + (g >> 1)) / g), gone = s.y[i] < -100 * 65536;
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
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1536 : 256);
  if (s.first) {
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) || 1;
    for (let i = 0; i < GO.length; i++) s.ph[i] = rnd(s, 65536) * 65536;
    s.ph[2] = s.ph[3] = 0; // the lamp opens near the middle, and so does the first of them
    s.k.set(s.want);
    for (let i = 0; i < N; i++) s.y[i] = -100 * 65536, s.at[i] = 8192;
    for (let i = 0; i < N; i++) born(s, i);
    for (let i = 0; i < N; i++) s.y[i] -= 100 * 65536;
    s.at[0] = 5632 + rnd(s, 5120);
    for (let i = 0; i < 300; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 3900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { k, X, c, row, fold, cov, part, up, down, col, deep } = s, g = gap(s);
  const wide = Math.max(0, k[0]), heavy = Math.max(0, k[2]), few = Math.max(0, 512 - k[1]), crowd = Math.max(0, k[1] - 512);
  if (s.dyed !== k[3]) s.dyed = k[3], dye(INK, k[3], col), dye(FOLD, k[3], deep);
  // how large each opening is now, and how far it reaches ahead of its middle and behind; turned right, every other one grows and those between them close
  const at = Math.min(3, (k[0] + 256) >> 7), on = (k[0] + 256 - at * 128) * 2;
  for (let i = 0; i < N; i++) {
    const S = i & 1 ? SHUT : OPEN, r = (s.r[i] * (256 + (s.breath >> 8))) >> 8, size = clip((r * mix(S[at], S[at + 1], on)) >> 8, 0, 7600);
    const long = (size * (840 - ((wide * 60) >> 8))) >> 8;
    part[i] = size, up[i] = (long * 236) >> 8, down[i] = (long * 330) >> 8;
    if (size < 8) up[i] = down[i] = 0;
  }
  // Where every line is on every row. They start out even, and each opening in turn moves all of them, and the openings after it,
  // away from its own middle: what was d away is as far as the long side of a right angle on d and on how wide it is there. So a
  // line never crosses another one, and none is ever cut. Then the whole row swings to one side.
  const p0 = s.ph[0] >>> 16, p1 = s.ph[1] >>> 16;
  const half = Math.min(MOST >> 1, div(8992 + 1750 + (g >> 1), g) + 1), many = half * 2; // as many as still reach both edges when they swing
  for (let y = -1; y <= H; y++) {
    const o = (y + 1) * MOST, sway = 8192 + ((sin(p0 + y * 490) * 1500 + sin(y * 900 - p1) * 250) >> 14);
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
    for (let n = 0; n < many; n++) X[o + n] += sway;
  }

  const lx = 8192 + ((sin(s.ph[2] >>> 16) * 4300 + sin(s.ph[4] >>> 16) * 1700) >> 14), ly = 16384 + ((sin(s.ph[3] >>> 16) * 11000) >> 14);
  // the more lines there are, and the thicker, the less light each has far from the lamp and near it
  const low = 475 + ((few * 60) >> 8) - (Math.max(crowd * 44, heavy * 50) >> 8), strong = 540 - (Math.max(crowd * 76, heavy * 250) >> 8);
  const place = Math.min(3, (k[2] + 256) >> 7), thick = (620 * mix(WEIGHT[place], WEIGHT[place + 1], (k[2] + 256 - place * 128) * 2)) >> 8, per = div(1048576, Math.min(g, 5400));
  const flat = (heavy * 180) >> 8; // a broad band is lit more evenly across
  for (let y = 0; y < H; y++) {
    const o = (y + 1) * MOST, fy = (y * 256 - ly) >> 4, fy2 = (fy * fy) >> 1;
    row.fill(0), fold.fill(0), cov.fill(0);
    for (let n = 0; n < many; n++) {
      const v = X[o + n], next = n + 1 < many ? X[o + n + 1] : v;
      if (v > 17152 || (v < -768 && next <= 0)) continue;
      const m = Math.abs(X[o + n + MOST] - X[o + n - MOST]) >> 1, fx = (v - lx) >> 4, pool = POOL[Math.min(1023, (fx * fx + fy2) >> 10)];
      const by = NEAR[(n - half) & 7], lamp = low + ((pool * strong) >> 16), light = (lamp * by) >> 8, room = next - v;
      // where the next line is further off than it was, light runs into the opening, brightest at this line and gone by the next
      const full = room > g ? clip((lamp * Math.min(512, (((room - g) * per) >> 12) - 24)) >> 8, 0, 800) : 0;
      if (full > 30) {
        const inv = div(4194304, room), x0 = Math.max(0, (v + 255) >> 8), x1 = Math.min(W - 1, next >> 8);
        for (let x = x0; x <= x1; x++) { const q = 256 - (((x * 256 - v) * inv) >> 14); fold[x] = (full * q * q) >> 16; }
      }
      // as thick on a slant as upright, thicker where the lamp is near, and never so thick that the dark between it and the next one is gone
      let t = (hyp(256, m) * Math.max(260, (thick * (by * 3 - 370)) >> 8)) >> 8;
      t += ((t >> 2) * pool) >> 15;
      t = clip((Math.min(room > 0 ? room : 65536, n ? v - X[o + n - 1] : 65536) * 126) >> 8, 200, t);
      const inv = div(4194304, t), x0 = Math.max(0, (v - t + 255) >> 8), x1 = Math.min(W - 1, (v + t) >> 8);
      for (let x = x0; x <= x1; x++) { const e = Math.min(256, (Math.abs(x * 256 - v) * inv) >> 14), q = SOFT[e - ((((e * (256 - e)) >> 8) * flat) >> 8)]; cov[x] = Math.max(cov[x], q), row[x] = Math.max(row[x], (light * q) >> 8); }
    }
    // a line hides the light behind it, all but at its very edge, and there the two add up
    for (let x = 0; x < W; x++) {
      const a = row[x], b = (fold[x] * Math.max(0, 256 - cov[x] * 6)) >> 8;
      if (a <= 30 && b <= 30) continue;
      const p = col[Math.min(255, a >> 2)], q = deep[b >> 2];
      display.setPixel(x, y, Math.min(255, (p >>> 16) + (q >>> 16)), Math.min(255, ((p >> 8) & 255) + ((q >> 8) & 255)), Math.min(255, (p & 255) + (q & 255)));
    }
  }
}
