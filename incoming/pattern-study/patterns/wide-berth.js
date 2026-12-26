// ===== Patternflow pattern =====
// Title:   Wide Berth
// Family:  line
// Fabric:  furrows
// Idea:    One broad band of crimson light runs down the dark without a break, swelling and narrowing as things nobody sees rise through it, and two lines give it a wide berth: a gold one on its right, thick where a lamp is near and thin and garnet away from it, and a finer one on its left.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 714; lines moved aside row by row by the long side of a right angle, so that they part round an opening and never cross or break; new colours and knobs, 26 December
// Round:   714
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Lines=0..6, Weight=-1..1, Tint=-1..1
// Knob 1: Part. How far the lines part. At -1 they run close together with a thread of light between them; at 0 the band is a quarter of the panel wide; at 1 it takes most of the panel and pushes them out to its edges.
// Knob 2: Lines. How many. At 0 the gold one alone; at 2, where it opens, two; from there more come in from the edges and gather to the right of the band, until at 6 there are about eight.
// Knob 3: Weight. How thick the lines are. At -1 they are hairs, an LED or two across; at 0 the gold one is thick and the other thin; at 1 both are broad and the band between them is the narrow one.
// Knob 4: Tint. The colours, both at once and one way round. At -1 an amber band between red lines; at 0 a crimson band between gold lines; at 1 an indigo band between gold lines.
// Buttons: K1 tap makes the band spring wide and push the lines out; they swing back and settle in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const N = 4, MOST = 10; // the openings, and how many lines at most, some of them off the panel
const PITCH = [9000, 9000, 8000, 4500, 3650, 3150, 2850]; // from one line to the next outside the band, 256ths of an LED, by the second knob
const TIGHT = [256, 256, 256, 220, 190, 165, 146]; // and how much of its room the band keeps beside them, 256ths
const GO = [2500000, 2200000, 1310000, 1810000, 2390000]; // how far each slow angle turns in a tick, 2^32 to a turn: the two sways, the lamp across and down, and across again
// A line, and the band of light, from unlit to lit, at five places of the fourth knob. The panel makes them stronger than they are here.
const INK = [
  [0x000000, 0x52000c, 0x971d1d, 0xba3530, 0xca5140],
  [0x000000, 0x651900, 0xb34629, 0xd47943, 0xdc955a],
  [0x000000, 0x701d1c, 0xa24728, 0xc26f35, 0xe1a955],
  [0x000000, 0x622200, 0xb77436, 0xdba453, 0xe6bb6c],
  [0x000000, 0x5f2b00, 0xbf8641, 0xe5b763, 0xeccc7b],
];
const FOLD = [
  [0x000000, 0x5a2d00, 0xb87737, 0xe1a955, 0xe5b763],
  [0x000000, 0x471100, 0x8d2d21, 0xbd4b30, 0xce6244],
  [0x000000, 0x3e122b, 0x781d39, 0xa7293d, 0xbc3948],
  [0x000000, 0x31113e, 0x65256a, 0x8b3990, 0x9c4da1],
  [0x000000, 0x150b3d, 0x2e1b6e, 0x472da0, 0x593db4],
];
const ROOM = [2000, 3200, 4500, 5200, 5800], OPEN = [50, 150, 248, 360, 540]; // how wide the band is where nothing opens it, 256ths of an LED, and how large the openings are, 256ths of what they mean to be, at five places of the first knob
const NEAR = [256, 222, 236, 206, 226, 200, 226, 196], SIZE = [366, 620, 680, 620, 680, 620, 680, 232]; // how bright and how thick each line is, 256ths: the gold one first, then those to its right, and from the end back those to its left
const WEIGHT = [40, 182, 300, 550, 1060]; // how thick they all are, 256ths of the thickness they open at, at five places of the third knob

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
// the 256 steps of a line or of the band, unlit to lit, for where the fourth knob is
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
    at: ints(N), y: ints(N), v: ints(N), big: ints(N), // each opening: where across the band it is, how far down, how fast it goes and how large it is
    X: ints((H + 2) * MOST), c: ints(N), row: ints(W), amp: ints(W), fold: ints(W), cov: ints(W), // where each line is on each row, from the one above the panel to the one below, 256ths of an LED
    part: ints(N),
  };
}
// what a table says at place k, 256ths of a step
const pick = (T, k) => { const i = Math.min(T.length - 2, k >> 8); return mix(T[i], T[i + 1], k - i * 256); };
// one of them starts again below the panel, a little behind the last and, of six places, where there is the most room
function born(s, i) {
  s.big[i] = 1100 + rnd(s, 2400), s.v[i] = 5400 + rnd(s, 700);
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
  for (let i = 0; i < N; i++) { s.y[i] -= s.v[i]; if (s.y[i] < -100 * 65536) born(s, i); }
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
  const s = params.st, { k, X, c, row, amp, fold, cov, part, col, deep } = s;
  if (s.dyed !== k[3]) s.dyed = k[3], dye(INK, k[3], col), dye(FOLD, k[3], deep);
  const wide = (k[0] + 256) * 2, g = pick(PITCH, k[1]), tight = pick(TIGHT, k[1]);
  const band = (pick(ROOM, wide) * tight) >> 8, open = (pick(OPEN, wide) * tight) >> 8; // it gives the others a little room when there are many
  for (let i = 0; i < N; i++) part[i] = clip((((s.big[i] * (256 + (s.breath >> 8))) >> 8) * open) >> 8, 0, 9000), c[i] = ((s.at[i] - 8192) * band) >> 14;
  // Where every line is on every row. Two of them stand either side of the band and the rest outside, one after another. Each
  // opening in turn moves them all away from its own middle: what was d away is as far as the long side of a right angle on d and
  // on how wide it is there. So a line never crosses another one, none is ever cut, and turning the first knob up only ever moves
  // them outwards. The openings overlap, so the band swells and narrows and never ends. Then the whole row swings to one side.
  // The more lines there are, the further left the band is, and they gather to the right of it.
  const p0 = s.ph[0] >>> 16, p1 = s.ph[1] >>> 16, mid = 7900 - ((k[1] * 450) >> 8), half = Math.min(MOST >> 1, 2 + div(10240, g)), many = half * 2;
  for (let y = -1; y <= H; y++) {
    const o = (y + 1) * MOST, sway = mid + ((sin(p0 + y * 490) * 1350 + sin(y * 900 - p1) * 250) >> 14);
    for (let n = 0; n < half; n++) X[o + half + n] = (band >> 1) + n * g, X[o + half - 1 - n] = -(band >> 1) - n * g;
    for (let i = 0; i < N; i++) {
      const dy = y * 256 - (s.y[i] >> 8), z = dy < 0 ? div(-dy * 16, 60) : div(dy * 16, 96);
      if (z >= 4096) continue;
      const h = (part[i] * (LEAF[z >> 4] + (((LEAF[(z >> 4) + 1] - LEAF[z >> 4]) * (z & 15)) >> 4))) >> 14, C = c[i];
      if (h < 2) continue;
      for (let n = 0; n < many; n++) { const v = X[o + n] - C; X[o + n] = v < 0 ? C - hyp(-v, h) : C + hyp(v, h); }
    }
    for (let n = 0; n < many; n++) X[o + n] += sway;
  }

  const lx = 8192 + ((sin(s.ph[2] >>> 16) * 4300 + sin(s.ph[4] >>> 16) * 1700) >> 14), ly = 16384 + ((sin(s.ph[3] >>> 16) * 11000) >> 14);
  const thick = (620 * pick(WEIGHT, (k[2] + 256) * 2)) >> 8;
  for (let y = 0; y < H; y++) {
    const o = (y + 1) * MOST, fy = (y * 256 - ly) >> 4, fy2 = (fy * fy) >> 1;
    let left = X[o + half - 1], right = X[o + half];
    row.fill(0), amp.fill(0), fold.fill(0), cov.fill(0);
    for (let n = 0; n < many; n++) {
      const v = X[o + n], at = (n - half) & 7;
      if (at && at !== 7 && (v > 17408 || v < -1024)) continue; // the two beside the band are read even off the panel, for where the band ends
      const m = Math.abs(X[o + n + MOST] - X[o + n - MOST]) >> 1, fx = (v - lx) >> 4, pool = POOL[Math.min(1023, (fx * fx + fy2) >> 10)];
      // the gold line keeps its light whatever is turned; the others come up out of the dark as the second knob brings them in
      let by = NEAR[at];
      if (at) by = (by * clip(k[1] - (at === 7 ? 64 : 512), 0, 256)) >> 8;
      const lamp = 400 + ((pool * 623) >> 16), light = (((lamp * by) >> 8) * clip((Math.min(v, 16128 - v) + 384) >> 2, 0, 256)) >> 8;
      const before = n ? v - X[o + n - 1] : 65536, after = n + 1 < many ? X[o + n + 1] - v : 65536;
      // as thick on a slant as upright, thicker where the lamp is near, never under an LED and a half, and never so thick that the dark before the next one is gone, or the band between
      let t = (((hyp(256, m) * ((thick * SIZE[at]) >> 8)) >> 8) * (110 + ((pool * 290) >> 16))) >> 8;
      t = Math.max(345, Math.min(t, n === half ? (before - 1300) >> 1 : (before * 160) >> 8, n === half - 1 ? (after - 1300) >> 1 : (after * 160) >> 8));
      if (n === half - 1) left = v + t; else if (n === half) right = v - t;
      const inv = div(4194304, t), x0 = Math.max(0, (v - t + 255) >> 8), x1 = Math.min(W - 1, (v + t) >> 8);
      for (let x = x0; x <= x1; x++) {
        const q = SOFT[Math.min(256, (Math.abs(x * 256 - v) * inv) >> 14)], tone = (light * (110 + ((q * 146) >> 8))) >> 8;
        cov[x] = Math.max(cov[x], q);
        if (tone * q > row[x] * amp[x]) row[x] = tone, amp[x] = q;
      }
    }
    // the band of light: dark where it meets the line on either side, brightest between them, and the wider it is the more light it has
    const span = right - left;
    if (span > 256) {
      const fx = (left + (span >> 1) - lx) >> 4, pool = POOL[Math.min(1023, (fx * fx + fy2) >> 10)], ib = div(8388608, span);
      const full = ((690 + ((pool * 333) >> 16)) * Math.min(256, 140 + div(span * 116, 3600))) >> 8, x0 = Math.max(0, (left + 255) >> 8), x1 = Math.min(W - 1, right >> 8);
      for (let x = x0; x <= x1; x++) { const e = x * 256 - left; fold[x] = (full * SOFT[256 - Math.min(256, (Math.min(e, span - e) * ib) >> 14)]) >> 8; }
    }
    // a line hides the light behind it, all but at its very edge, and there the two add up
    for (let x = 0; x < W; x++) {
      const a = row[x], f = Math.min(256, (amp[x] * 5) >> 2), b = (fold[x] * Math.max(0, 256 - cov[x] * 6)) >> 8;
      if (a <= 30 && b <= 30) continue;
      const p = col[Math.min(255, a >> 2)], q = deep[Math.min(255, b >> 2)];
      display.setPixel(x, y, Math.min(255, (((p >>> 16) * f) >> 8) + (q >>> 16)), Math.min(255, ((((p >> 8) & 255) * f) >> 8) + ((q >> 8) & 255)), Math.min(255, (((p & 255) * f) >> 8) + (q & 255)));
    }
  }
}
