// ===== Patternflow pattern =====
// Title:   Follow Suit
// Family:  followsuit
// Fabric:  cards
// Idea:    Big square cards are laid one over another along a line that loops up and down the panel, on a ground of deep violet, each turned a little from the last, so that they stand like a spiral stair. Every four seconds the top card turns over to a new colour and every card under it follows, one after another, down to the first.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The blend tool of drawing programs, which lays copies of one shape along a line, and the ribbon spread of a card table, turned over by pushing its first card. Pattern round 732
// Round:   732
// ===============================
// @matrix 64x128
// @knobs Coil=-1..1, Cards=1..8, Twist=-1..1, Colour=0..1
// Buttons: K1 tap turns the top card over, and the new colour runs down through all of them.
// Knob 1: Coil. How they lie: one big open loop at one end, a tight pile of curls at the other.
// Knob 2: Cards. How many cards there are, from a few wide apart to a thick deck.
// Knob 3: Twist. How far each card is turned from the last: all square with each other at one end, a tight screw at the other.
// Knob 4: Colour. From the violet of night through deep blue to a bright day, with the cards in the colours that shine on it.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, TURN = 1 << 24, NIP = TURN >> 9; // a tick is in microseconds, 60 a second; a turn, and the piece of one the path is walked in
const LONG = 230 * 256, MOST = 80, RUNS = 8, SUITS = 4, SIDE = 13 * 64, WAVE = 26 * 256; // the line of cards, 256ths of an LED; cards at most; colours on their way at once; suits; half the side of a card, 64ths of an LED; how much of the line is turning over at once
const GAP = [3500, 2050, 1600, 1330, 1150, 1010, 900, 800]; // from one card to the next, 256ths of an LED
const LIE = [[19, 47, 0, 900], [13, 45, 11, 950], [6, 42, 13, 1500]]; // how wide and how tall the big round is, how wide the small one, LEDs, and how many small ones go to a big one, 256ths
const DARK = 0x100030, SETS = [ // the ground at the top and at the foot, and four suits, each from its light end to its deep end
  { ground: [0x2010a0, 0x680890], suit: [[0xfff080, 0xff9020, 0xe01858], [0xb0ffe8, 0x18c0e0, 0x2050e0], [0xffd0e0, 0xff50a0, 0xa020d0], [0xf0ff80, 0x40d870, 0x008898]] },
  { ground: [0x005890, 0x1028a0], suit: [[0xfff080, 0xff8828, 0xe02048], [0xd0fff0, 0x40d8e0, 0x1880e0], [0xffd8d8, 0xff6090, 0xb020b0], [0xf8ff90, 0x70e060, 0x00a088]] },
  { ground: [0x90f0f0, 0x40a8f0], suit: [[0xfff8a0, 0xffa020, 0xf03038], [0xffffff, 0x80a0ff, 0x2828c0], [0xffe0e8, 0xff5898, 0xa01890], [0xffffa0, 0x60c840, 0x006868]] },
];
const LOW = [-256, 256, -256, 0], HIGH = [256, 2048, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(16384, Math.floor((v * 65536) / (327680 - v))); SIN[i] = q, SIN[i + 512] = -q; }
const sine = (p) => { const i = (p >> 14) & 1023, a = SIN[i]; return a + (((SIN[i + 1] - a) * ((p >> 6) & 255)) >> 8); };
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const root = (v) => { let r = 0; for (let b = 2048; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), u: 0, v: 0, gone: 0, dash: 0, pace: 0, sway: 0, lean: 0, rest: 0, slip: 0, born: 0, left: 0, suit: 0, runs: 0, at: ints(RUNS), hue: ints(RUNS), tone: -1, ramp: ints(SUITS * 64), ground: ints(H), px: 0, py: 0, lie: ints(4), n: 0, x: ints(MOST), y: ints(MOST), a: ints(MOST), b: ints(MOST), c: ints(MOST), s: ints(MOST), hi: ints(MOST), ink: ints(MOST) });

function lie(s) {
  const w = (s.k[0] + 256) >> 1, i = w < 128 ? 0 : 1, t = (w - i * 128) * 2;
  for (let j = 0; j < 4; j++) s.lie[j] = mix(LIE[i][j] * (j < 3 ? 256 : 1), LIE[i + 1][j] * (j < 3 ? 256 : 1), t);
}
function spot(s, u, v) { // where the line is, 256ths of an LED: a small round riding on a big one
  const w = s.lie, q = TURN >> 2;
  s.px = 8192 + ((w[0] * sine(u) + w[2] * sine(v)) >> 14), s.py = 16384 + ((w[1] * sine(u + q) + w[2] * sine(v + q)) >> 14);
}
const gapOf = (s) => { const k = clip(s.k[1] - 256, 0, 1792), i = k >> 8; return i < 7 ? mix(GAP[i], GAP[i + 1], k & 255) : GAP[7]; };
const twistOf = (s) => { const k = s.k[2], t = k < 0 ? mix(200, 0, -k) : mix(200, 620, k); return t + ((t * (sine(s.sway) >> 6)) >> 10); }; // 2^24ths of a turn for a 256th of an LED, and the stair winds and unwinds a little by itself
function turn(s) { // the top card goes over
  if (s.runs === RUNS) s.runs--;
  for (let i = s.runs; i; i--) s.at[i] = s.at[i - 1], s.hue[i] = s.hue[i - 1];
  s.suit = (s.suit + 1) & 3, s.runs++, s.at[0] = -WAVE >> 1, s.hue[0] = s.suit, s.left = 250;
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.pace = (s.pace + 80000) & (TURN - 1), s.sway = (s.sway + 40000) & (TURN - 1), s.rest -= s.rest > 0 ? 1 : 0;
  lie(s), spot(s, s.u, s.v);
  const x = s.px, y = s.py, dv = (NIP * s.lie[3]) >> 8;
  spot(s, s.u + NIP, s.v + dv);
  const far = Math.max(40, root((s.px - x) * (s.px - x) + (s.py - y) * (s.py - y))), want = 105 + ((sine(s.pace) * 45) >> 14) + s.dash; // the line grows as fast in a tight curl as in a wide one
  const du = Math.min(Math.floor((TURN * 12) / s.lie[3]), Math.floor((NIP * want) / far)), go = (du * far) >> 15, gap = gapOf(s);
  s.dash -= (s.dash + 15) >> 4, s.u = (s.u + du) & (TURN - 1), s.v = (s.v + (du >> 8) * s.lie[3]) & (TURN - 1), s.gone = Math.min(LONG, s.gone + go);
  s.lean = (s.lean + go * twistOf(s)) & (TURN - 1);
  for (s.slip += go; s.slip >= gap; s.born = (s.born + 1) % 5040) s.slip -= gap; // the top card moves on, and leaves another where it was
  for (let i = 0; i < s.runs; i++) s.at[i] += 340;
  while (s.runs && s.at[s.runs - 1] > LONG + WAVE) s.runs--;
  if (--s.left <= 0) turn(s);
}
function paint(s) {
  const t = Math.min(511, s.k[3] * 2), A = SETS[t >> 8], B = SETS[(t >> 8) + 1], f = t & 255;
  for (let c = 0; c < SUITS; c++) {
    const p = A.suit[c].map((a, i) => blend(a, B.suit[c][i], f));
    for (let i = 0; i < 64; i++) s.ramp[c * 64 + i] = i < 32 ? blend(p[0], p[1], i * 8) : blend(p[1], p[2], (i - 32) * 8);
  }
  const a = blend(A.ground[0], B.ground[0], f), b = blend(A.ground[1], B.ground[1], f);
  for (let y = 0; y < H; y++) s.ground[y] = blend(a, b, y * 2);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    const h = Math.floor(Math.random() * 4294967296);
    s.first = 0, s.k.set(s.want), s.u = (h >>> 8) & (TURN - 1), s.v = (h & 0xffff) << 8, s.suit = h & 3, s.lean = (h & 0xfff0) << 8, s.dash = 2600, s.left = 50;
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) turn(s), s.rest = 36; // one card has to be over before it turns again
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
// Every card from the top one back: where it is and half its sides, 64ths of an LED, the way it is turned, and its colour.
function deal(s) {
  const gap = gapOf(s), twist = twistOf(s), dv = (NIP * s.lie[3]) >> 8;
  let u = s.u, v = s.v, n = 0, next = 0, along = 0;
  spot(s, u, v);
  let x = s.px, y = s.py;
  for (let g = 0; g < 900 && n < MOST && along <= s.gone; g++) {
    u = (u - NIP) & (TURN - 1), v = (v - dv) & (TURN - 1), spot(s, u, v);
    const dx = s.px - x, dy = s.py - y, d = Math.max(1, root(dx * dx + dy * dy));
    for (; next <= along + d && next <= s.gone && n < MOST; next = n ? next + gap : s.slip, n++) {
      const f = Math.floor(((next - along) * 256) / d);
      let c = -1, lift = 0, wide = 256;
      for (let j = 0; j < s.runs; j++) {
        const z = s.at[j] - next;
        if (c < 0 && z >= 0) c = s.hue[j]; // the last suit to have gone by
        if (z > -WAVE >> 1 && z < WAVE >> 1) { // it is on edge half way over, and lifts off the others as it goes
          const p = Math.floor(((z + (WAVE >> 1)) * 512) / WAVE); // half a turn, 1024ths
          lift = SIN[p] >> 6, wide = Math.max(12, Math.abs(SIN[p + 256]) >> 6);
        }
      }
      if (c < 0) c = s.runs ? (s.hue[s.runs - 1] + 3) & 3 : s.suit;
      const e = Math.min(256, (s.gone - next + 2048) >> 4), r = (((SIDE * e) >> 8) * (1024 + lift)) >> 10, p = (s.lean - next * twist) & (TURN - 1);
      const id = (s.born - n + 5040) % 12;
      s.x[n] = (x + ((dx * f) >> 8)) >> 2, s.y[n] = (y + ((dy * f) >> 8)) >> 2, s.a[n] = (r * wide) >> 8, s.b[n] = r;
      s.c[n] = sine(p + (TURN >> 2)), s.s[n] = sine(p), s.ink[n] = c * 256 + 36 + (id < 6 ? id : 12 - id) * 30;
      s.hi[n] = ((Math.abs(s.s[n]) * s.a[n] + Math.abs(s.c[n]) * s.b[n]) >> 14) + 33;
    }
    along += d, x = s.px, y = s.py;
  }
  s.n = n;
  return gap;
}
const bare = ints(W), red = ints(W), green = ints(W), blue = ints(W), shade = ints(W), ends = ints(2); // one row of LEDs: how much of each is still to be covered, what is on it, and the shadow there
function reach(cx, dy, c, s, a, b) { // the first and the last LED of a row that a card can touch
  let lo = 0, hi = W - 1;
  if (c > 400 || c < -400) { const m = cx - Math.trunc((dy * s) / c), w = Math.trunc((a * 16384) / Math.abs(c)); lo = Math.max(lo, (m - w - 40) >> 6), hi = Math.min(hi, (m + w + 40) >> 6); }
  if (s > 400 || s < -400) { const m = cx + Math.trunc((dy * c) / s), w = Math.trunc((b * 16384) / Math.abs(s)); lo = Math.max(lo, (m - w - 40) >> 6), hi = Math.min(hi, (m + w + 40) >> 6); }
  ends[0] = lo, ends[1] = hi;
}
export function draw(display, params) {
  const s = params.st, { ramp, x: X, y: Y, a: A, b: B, c: C, s: S, hi: T, ink } = s;
  if (s.tone !== s.k[3]) s.tone = s.k[3], paint(s);
  lie(s);
  const gap = deal(s), n = s.n, back = Math.floor((3600 + gap - 1) / gap), skip = Math.floor((1500 + gap - 1) / gap); // a card throws its shadow on what lies 14 LEDs or more further down the line, and one for every six LEDs is enough
  for (let y = 0; y < H; y++) {
    const cy = y * 64 + 32;
    let open = W;
    bare.fill(256), red.fill(0), green.fill(0), blue.fill(0), shade.fill(0);
    for (let j = 0; j < n + back && open; j++) { // from the top card back, so that an LED is done as soon as it is covered
      const m = j - back;
      if (m >= 0 && m < n && (s.born - m + 5040) % skip === 0) {
        const dy = cy - Y[m] - 300, c = C[m], w = S[m];
        if (dy < T[m] + 180 && dy > -T[m] - 180) {
          const cx = X[m] + 190, a = A[m] + 120, b = B[m] + 120;
          reach(cx, dy, c, w, a, b);
          for (let q = ends[0]; q <= ends[1]; q++) if (bare[q]) {
            const dx = q * 64 + 32 - cx, v = Math.min(256, Math.min(a - Math.abs((dx * c + dy * w) >> 14), b - Math.abs((dy * c - dx * w) >> 14)));
            if (v > shade[q]) shade[q] = v;
          }
        }
      }
      if (j >= n) continue;
      const dy = cy - Y[j];
      if (dy >= T[j] || dy <= -T[j]) continue;
      const cx = X[j], c = C[j], w = S[j], a = A[j], b = B[j], suit = (ink[j] >> 8) * 64, base = ink[j] & 255;
      reach(cx, dy, c, w, a + 32, b + 32);
      for (let q = ends[0]; q <= ends[1]; q++) {
        if (!bare[q]) continue;
        const dx = q * 64 + 32 - cx, p = (dx * c + dy * w) >> 14, r = (dy * c - dx * w) >> 14, ip = a - Math.abs(p), ir = b - Math.abs(r), edge = Math.min(ip, ir) + 32; // how far inside the nearest side, 64ths of an LED
        if (edge <= 0) continue;
        let v = ramp[suit + (clip(base + ((dx * 3 + dy * 5) >> 7), 0, 255) >> 2)]; // each card is lighter towards the lamp, up and to the left
        if (edge < 120) { // and has one lit edge and one dark one
          const f = ip < ir ? (p > 0 ? c + w * 2 : -c - w * 2) : (r > 0 ? c * 2 - w : w - c * 2), g = Math.min(256, (120 - edge) * 4);
          v = f < 0 ? blend(v, 0xffffff, (g * (-f >> 7)) >> 9) : blend(v, DARK, (g * (f >> 7)) >> 9);
        }
        if (shade[q]) v = blend(v, DARK, (shade[q] * 150) >> 8);
        const h = (Math.min(256, edge * 4) * bare[q]) >> 8;
        red[q] += ((v >> 16) & 255) * h, green[q] += ((v >> 8) & 255) * h, blue[q] += (v & 255) * h, bare[q] -= h;
        if (!bare[q]) open--;
      }
    }
    for (let q = 0; q < W; q++) {
      const m = bare[q];
      if (m) {
        const v = shade[q] ? blend(s.ground[y], DARK, (shade[q] * 140) >> 8) : s.ground[y];
        red[q] += ((v >> 16) & 255) * m, green[q] += ((v >> 8) & 255) * m, blue[q] += (v & 255) * m;
      }
      display.setPixel(q, y, red[q] >> 8, green[q] >> 8, blue[q] >> 8);
    }
  }
}
