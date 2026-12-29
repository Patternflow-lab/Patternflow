// ===== Patternflow pattern =====
// Title:   Lyapunov Time
// Family:  hardrods
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 783, sheet 785
// Round:   785
// ===============================
// @matrix 64x128
// @knobs Tail=-1..1, Hair=0..4, Waist=-1..1, Lean=0.06..1
// Buttons: K2 tap picks one run, and the others take after it
const W = 64, H = 128, N = 5, ONE = 1 << 20, SPAN = 120 * 256, GAP = 300, ROOM = SPAN - N * GAP, SPEED = 540, MOST = 160, TERM = 5000000;
const MASS = [8, 1, 20, 1, 7], ALL = 37; // three heavy ones and two light ones between them
const LOW = [-256, 0, -256, 15], HIGH = [256, 1024, 256, 256];
const INKS = [[[0, 0, 0], [30, 28, 34], [104, 98, 108], [196, 190, 196], [255, 252, 250]], [[0, 0, 0], [70, 0, 28], [206, 14, 60], [255, 120, 96], [255, 240, 220]]]; // ahead of the picked one, and behind it
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const until = (gap, r) => (r > 0 ? Math.floor(max(0, gap) * 65536 / r) : 1 << 30); // how long a gap lasts that closes at r

function run(s, h, c) { // the whole of one run from when they were all alike, 65536 to 1.05 s
  const { x, v } = s, d = (c * s.hair) >> 5;
  for (let i = 0; i < N; i++) x[i] = h.x[i], v[i] = h.v[i] + ((d * h.lean[i]) >> 8);
  for (let n = 0, left = h.since >> 4; n < MOST; n++) {
    let soon = left, who = -1;
    for (let i = 0; i < N; i++) { // the last of them runs into the first again, there are no walls
      const j = i ? i - 1 : N - 1, t = until(x[i] - x[j] + (i ? 0 : ONE), v[j] - v[i]);
      if (t < soon) soon = t, who = i;
    }
    for (let i = 0; i < N; i++) x[i] += Math.floor(v[i] * soon / 65536);
    left -= soon;
    if (who < 0) return;
    const a = who ? who - 1 : N - 1, both = (2 * (MASS[a] * v[a] + MASS[who] * v[who]) / (MASS[a] + MASS[who])) | 0; // nothing is lost when two of them meet
    v[a] = both - v[a], v[who] = both - v[who];
  }
}
const waist = (s, h) => (s.k[2] < 0 ? (h.from * (256 + s.k[2])) >> 8 : h.from + (((127 - h.from) * s.k[2]) >> 8)); // the line they all take after
const lay = (s, far) => (far * s.lean * 27) >> 4; // how far a line is pushed over that is so far from it
function pick(s) { // one run is picked and the others take after it, and from there they part again
  const h = s.now, g = s.was, old = waist(s, h);
  g.from = 24 + roll(s, 80);
  const far = waist(s, g) - old;
  run(s, h, far * 256);
  let e = 0, on = 0;
  for (let i = 0; i < N; i++) on += MASS[i] * s.v[i];
  on = (on / ALL) | 0;
  for (let i = 0; i < N; i++) s.v[i] -= on; // and as many go one way as the other
  for (let i = 0; i < N; i++) e += MASS[i] * (s.v[i] >> 9) * (s.v[i] >> 9);
  const turns = Math.floor(s.x[0] / ONE), now = max(1, root((e / ALL) | 0));
  for (let i = 0; i < N; i++) g.x[i] = s.x[i] - turns * ONE, g.v[i] = (s.v[i] * SPEED / now) | 0, g.lean[i] = (128 + roll(s, 129)) * (roll(s, 2) ? 1 : -1);
  g.base = ((h.base + lay(s, far) - turns * ROOM) % SPAN + SPAN) % SPAN, g.since = 0;
  s.now = g, s.was = h;
}
export function setup(params) {
  const ints = (n) => new Int32Array(n), set = () => ({ x: ints(N), v: ints(N), lean: ints(N), base: 0, from: 64, since: 0 });
  const s = params.st = { x: ints(N), v: ints(N), k: ints(4), ink: ints(512), line: new Uint8ClampedArray(W * 3), wall: [ints(N), ints(N)], now: set(), was: set(), hair: 0, lean: 0, full: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let z = 0; z < 2; z++) for (let i = 0; i < 256; i++) {
    const lit = 220 + ((i * 803) >> 8), j = lit >> 8, f = lit & 255, ramp = INKS[z];
    for (let c = 0; c < 3; c++) s.ink[z * 256 + i] = s.ink[z * 256 + i] * 256 + ((ramp[j][c] * (256 - f) + ramp[min(4, j + 1)][c] * f) >> 8);
  }
  for (let i = 0; i < N; i++) s.now.x[i] = (((i * 256 + 50 + roll(s, 156)) * ONE) / (N * 256)) | 0, s.now.v[i] = (80000 + roll(s, 260000)) * (roll(s, 2) ? 1 : -1);
  s.now.base = roll(s, SPAN);
  pick(s), pick(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.hair = k[1] < 512 ? 80 + ((k[1] * 140) >> 9) : 220 + (((k[1] - 512) * 600) >> 9), s.lean = k[3] - 15;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.now.since += us, s.was.since += us;
  if (s.now.since >= TERM || s.now.since > 1600000 && s.full > 5600 || input && input.btnPressed && input.btnPressed[1]) pick(s);
}
export function draw(display, params) {
  const s = params.st, { x, k, ink, line, wall } = s, news = 2 + ((s.now.since / 4000) | 0); // the news of who was picked goes 250 lines a second
  const place = (h, i) => Math.floor((x[i] >> 8) * ROOM / 4096) + i * GAP - h.base;
  for (const h of [s.now, s.was]) { run(s, h, 0); for (let i = 0; i < N; i += 2) wall[h === s.now ? 0 : 1][i] = place(h, i); }
  const near = waist(s, s.now), gone = waist(s, s.was);
  s.full = 0;
  for (let y = 0; y < H; y++) {
    const is = abs(y - near) <= news, h = is ? s.now : s.was, far = y - (is ? near : gone), off = lay(s, far);
    run(s, h, far * 256), line.fill(0);
    for (let i = 0; i < N; i += 2) { // light goes from where the picked one has it to where this one has it, and the two light ones are not shown
      const a = wall[is ? 0 : 1][i] - off, b = place(h, i) - off, wide = abs(b - a), side = b > a ? 0 : 256;
      const tail = k[0] < 0 ? max(384, (wide * (256 + k[0])) >> 8) : wide + ((wide * k[0]) >> 6), len = min(tail, SPAN), left = b > a ? b - len : b;
      s.full += min(wide, 32 * 256) >> 8;
      for (let shift = -Math.floor((left + len) / SPAN) * SPAN; left + shift < W * 256; shift += SPAN) {
        const lo = left + shift, hi = lo + len, from = a + shift;
        for (let u = max(0, lo >> 8), end = min(W, (hi + 255) >> 8), o = u * 3; u < end; u++, o += 3) {
          const p = min(hi, u * 256 + 256) - max(lo, u * 256), tone = ink[side + min(255, ((abs(u * 256 + 128 - from) + wide) * 4) >> 8)]; // the further apart the brighter
          line[o] = max(line[o], ((tone >> 16) * p) >> 8), line[o + 1] = max(line[o + 1], (((tone >> 8) & 255) * p) >> 8), line[o + 2] = max(line[o + 2], ((tone & 255) * p) >> 8);
        }
      }
    }
    for (let u = 0, o = 0; u < W; u++, o += 3) display.setPixel(u, y, line[o], line[o + 1], line[o + 2]);
  }
}
