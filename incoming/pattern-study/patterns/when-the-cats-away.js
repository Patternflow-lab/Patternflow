// ===== Patternflow pattern =====
// Title:   When the Cat's Away
// Family:  underthecloth
// Fabric:  cloth
// Idea:    A red cloth with white spots lies flat, and something runs about underneath it. It can only be seen by what it does to the spots: they climb over it, stretch round it and lie down again behind it. Two of them tear about by turns, then both stop dead and flatten themselves, shaking, and a breath later they are off again.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the lump that runs about under the carpet in the old cartoons, and the wave equation of a stretched sheet, pushed up by whatever is beneath it. Pattern round 735
// Round:   735
// ===============================
// @matrix 64x128
// @knobs Spots=-1..1, Mice=1..5, Body=-1..1, Colour=0..1
// Buttons: K1 tap bangs on the cloth. It jumps in the middle, everything under it goes flat, and half a second later they all come up again and run. For a second and a half after a tap another does nothing.
// Knob 1: Spots. The pattern of the cloth, from stripes that lie across, by way of spots, to stripes that stand up.
// Knob 2: Mice. How many there are, from one great lump to five small ones.
// Knob 3: Body. What is under there, from a small ball to a long snake.
// Knob 4: Colour. The cloth is red, then magenta, then blue, then green.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, GW = 36, GH = 76, CELLS = GW * GH, MOST = 5, PAST = 32; // a tick is in microseconds, 60 a second; the cloth is worked out on cells two LEDs wide, two cells more on each side than can be seen; and it goes on below the foot of the panel, because what is there rises into sight
const SETS = [ // the spots and the cloth, each lit, lying flat and turned away from the lamp. The panel makes every colour stronger than it is written
  [0xffffff, 0xf7efe5, 0x955373, 0xdc8d80, 0x8d1f2b, 0x360a1c],
  [0xffffff, 0xf9ebf5, 0x82559f, 0xe7a7d9, 0x8a2576, 0x2d0a40],
  [0xffffff, 0xebf0f9, 0x5a5ca1, 0x82b8df, 0x22398b, 0x0b042b],
  [0xffffff, 0xf1f6e7, 0x3f7384, 0xb7e995, 0x216542, 0x0b242b],
];
const SIZE = [5120, 4096, 3200, 2650, 2250], FIT = [256, 204, 232, 188, 240]; // how big one is when there are so many, 256ths of an LED, and how big each is of that
const LONG = [19, 19, 17, 14, 12]; // and how many beads long
const LOW = [-256, 256, -256, 0], HIGH = [256, 1280, 256, 256]; // where the knobs begin and end, 256ths
const SPOT = 300; // how big a spot is from the middle, 64ths of an LED. It is 16 LEDs from one to the next beside it and 28 to the next but one below it
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // red and blue at once, then green
const over = (a, b) => Math.trunc(a / b);
const root = (v) => { let r = 0; for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const DOME = ints(257), LEAN = ints(512), PART = ints(128), LEVEL = ints(528), row = ints(GW), top = ints(GH), shades = new Uint32Array(8 * 128), spots = new Uint8Array(64 * 64);
const newState = () => ({
  acc: 0, first: 1, seed: 0, count: 0, tone: -1, print: 999, rest: 0, duck: 0, hush: 0, left: 0, beat: 0, k: ints(4), want: ints(4),
  h: new Int16Array(CELLS), v: new Int16Array(CELLS), b: new Int16Array(CELLS), // how high the cloth is, 512ths of an LED, how fast it is rising, 4096ths a tick, and what is under it
  x: ints(MOST), y: ints(MOST), vx: ints(MOST), vy: ints(MOST), tx: ints(MOST), ty: ints(MOST), up: ints(MOST), wait: ints(MOST), go: ints(MOST), run: ints(MOST), at: ints(MOST), px: new Int16Array(MOST * PAST), py: new Int16Array(MOST * PAST),
});
const roll = (s) => { let h = Math.imul((s.seed + s.count++) | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const many = (s) => clip((s.k[1] + 128) >> 8, 1, MOST);

function aim(s, i, n) { // somewhere a good run away, and not where another one is going
  let best = -1000000;
  for (let t = 0; t < 6; t++) {
    const h = roll(s), x = (13 + (h % 38)) << 8, y = (24 + ((h >>> 8) % 84)) << 8, far = root(((x - s.x[i]) >> 3) ** 2 + ((y - s.y[i]) >> 3) ** 2);
    let c = -Math.abs(far - 2100);
    for (let j = 0; j < n; j++) if (j !== i) c -= Math.max(0, 1500 - root(((x - s.tx[j]) >> 3) ** 2 + ((y - s.ty[j]) >> 3) ** 2));
    if (c > best) best = c, s.tx[i] = x, s.ty[i] = y;
  }
  const dx = (s.tx[i] - s.x[i]) >> 3, dy = (s.ty[i] - s.y[i]) >> 3, d = root(dx * dx + dy * dy) + 1, side = roll(s) & 1 ? 4600 : -4600; // it sets off to one side and curves round
  s.vx[i] += over(-dy * side, d), s.vy[i] += over(dx * side, d), s.go[i] = 1, s.wait[i] = 55;
}
const busy = (s) => { let c = 0; for (let i = 0; i < MOST; i++) c += s.go[i]; return c; };
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i], e = d >> 3; s.k[i] += e ? e : d > 0 ? 1 : 0; }
  const n = many(s), big = SIZE[n - 1], { h, v, b } = s;
  s.rest -= s.rest > 0 ? 1 : 0, s.duck -= s.duck > 0 ? 1 : 0, s.beat++;
  if (--s.left <= 0) { // they all stop dead together, and they are all off again together
    s.hush ^= 1, s.left = s.hush ? 48 + (roll(s) & 31) : 130 + (roll(s) & 127);
    for (let i = 0; i < MOST; i++) s.go[i] = 0, s.wait[i] = 1 + i * 5;
  }
  b.fill(0);
  const body = s.k[2], gap = ((body + 256) * (body + 256)) >> 8, skip = Math.min(18, over(1024, gap + 1) + 1), fast = 4300 - gap, stout = body < 0 ? big + ((big * body) >> 9) : big; // it is a string of beads, and this is how far one is from the next, 0 to 4 LEDs, how many can be left out, how fast it goes, for a long one has more to carry, and how thick it is
  for (let i = 0; i < MOST; i++) {
    const awake = i < n;
    if (awake && !s.hush && --s.wait[i] <= 0) {
      if (s.go[i]) s.go[i] = 0, s.wait[i] = 12 + (roll(s) & 31);
      else if (busy(s) < (n > 3 ? 2 : 1)) aim(s, i, n);
      else s.wait[i] = 3;
    }
    if (s.go[i]) {
      const dx = (s.tx[i] - s.x[i]) >> 3, dy = (s.ty[i] - s.y[i]) >> 3, d = root(dx * dx + dy * dy) + 1, speed = Math.min(fast, d * 7 + 400);
      s.vx[i] += ((over(dx * speed, d) - s.vx[i]) * 46) >> 8, s.vy[i] += ((over(dy * speed, d) - s.vy[i]) * 46) >> 8;
      if (d < 160) s.wait[i] = Math.min(s.wait[i], 2);
    } else s.vx[i] -= over(s.vx[i], 4), s.vy[i] -= over(s.vy[i], 4);
    s.x[i] += s.vx[i] >> 3, s.y[i] += s.vy[i] >> 3;
    s.run[i] += root((s.vx[i] >> 2) ** 2 + (s.vy[i] >> 2) ** 2) >> 1;
    const o = i * PAST;
    if (s.run[i] >= 1024) s.run[i] -= 1024, s.at[i] = (s.at[i] + 1) & (PAST - 1), s.px[o + s.at[i]] = s.x[i] >> 1, s.py[o + s.at[i]] = s.y[i] >> 1; // where it has been, every four LEDs
    const to = !awake || s.duck ? 0 : s.hush ? 1500 + ((s.beat + i * 3) & 4 ? 160 : 0) : s.go[i] ? 4096 : 3300, e = to - s.up[i]; // when they hide they hold their breath, but they shake
    s.up[i] += e > 0 ? (e * 38 + 255) >> 8 : (e * (s.duck ? 74 : 18)) >> 8;
    if (s.up[i] < 60) continue;
    const r0 = (stout * FIT[i]) >> 8;
    for (let q = 0; q < LONG[n - 1]; q += skip) {
      const back = q * gap;
      let X = s.x[i], Y = s.y[i];
      if (back) {
        const past = back - s.run[i], a = past < 0 ? -1 : past >> 10, f = past < 0 ? over(back * 256, s.run[i]) : (past & 1023) >> 2; // between which two of the places it has been
        const ax = a < 0 ? X : s.px[o + ((s.at[i] - a) & (PAST - 1))] * 2, ay = a < 0 ? Y : s.py[o + ((s.at[i] - a) & (PAST - 1))] * 2, z = o + ((s.at[i] - a - 1) & (PAST - 1));
        X = ax + (((s.px[z] * 2 - ax) * f) >> 8), Y = ay + (((s.py[z] * 2 - ay) * f) >> 8);
      }
      const r = (r0 * (256 - q * 6)) >> 9, high = ((r * 4) * s.up[i]) >> 12, cx = (X >> 1) + 512, cy = (Y >> 1) + 512, rr = (r * r) >> 8, inv = over(4194304, rr);
      const x1 = Math.min(GW - 1, (cx + r) >> 8), y1 = Math.min(GH - 1, (cy + r) >> 8), x0 = Math.max(0, (cx - r + 255) >> 8);
      for (let y = Math.max(0, (cy - r + 255) >> 8); y <= y1; y++) {
        const dy = y * 256 - cy, e = rr - ((dy * dy) >> 8);
        for (let x = x0, p = y * GW + x0; x <= x1; x++, p++) {
          const dx = x * 256 - cx, g = e - ((dx * dx) >> 8);
          if (g > 0) { const z = (high * DOME[(g * inv) >> 14]) >> 8; if (z > b[p]) b[p] = z; }
        }
      }
      if (!gap) break;
    }
  }
  for (let x = 0; x < GW; x++) row[x] = h[x];
  for (let y = 1; y < GH - 1; y++) for (let x = 1, p = y * GW + 1, l = h[p - 1], u = h[p]; x < GW - 1; x++, p++) { // the cloth pulls itself flat, and what is under it holds it up
    const r = h[p + 1], t = b[p];
    let w = v[p] + (((l + r + row[x] + h[p + GW]) * 105 - u * 429) >> 5);
    w = clip(w - ((w * 190) >> 10), -16000, 16000), l = u + (w >> 3);
    if (l < t) w = Math.min(9800, Math.max(w, (t - u) * 4)), l = t;
    v[p] = w, h[p] = l, row[x] = l = u, u = r;
  }
  for (let p = 0; p < CELLS; p += GW) h[p] = h[p + 1], h[p + GW - 1] = h[p + GW - 2];
  for (let x = 0; x < GW; x++) h[x] = h[GW + x], h[CELLS - GW + x] = h[CELLS - 2 * GW + x];
}
function bang(s) {
  for (let y = 24; y < 45; y++) for (let x = 7; x < 28; x++) { const e = 100 - (x - 17) ** 2 - (y - 34) ** 2; if (e > 0) s.v[y * GW + x] += (e * e * 12) >> 2; }
  s.hush = 1, s.left = 35, s.duck = 30;
  for (let i = 0; i < MOST; i++) s.go[i] = 0;
}
function paint(s) {
  const t = clip(s.k[3] * 3 - 48, 0, 720) , f = t & 255, A = SETS[t >> 8], B = SETS[(t >> 8) + 1];
  const [L, M, N, l, m, n] = A.map((a, c) => blend(a, B[c], f));
  for (let i = 0; i < 128; i++) { // every colour there is: how light it is, and how much of it is spot
    const a = i < 70 ? blend(N, M, over(i * 256, 70)) : blend(M, L, over((i - 70) * 256, 58)), b = i < 70 ? blend(n, m, over(i * 256, 70)) : blend(m, l, over((i - 70) * 256, 58));
    for (let j = 0; j < 8; j++) shades[i * 8 + j] = blend(b, a, over(j * 256, 7));
  }
}
export function setup(params) {
  for (let i = 0; i <= 256; i++) DOME[i] = root(i * 256);
  for (let i = 0; i < 512; i++) LEAN[i] = over(65536, root((16 + i) * 4096)); // one over the length of a normal, by the square of the slope in 16ths
  for (let i = 0; i < 128; i++) PART[i] = over(8192, i + 1);
  for (let i = 0; i < 528; i++) LEVEL[i] = i < 440 ? Math.max(1, 70 - (((440 - i) * 5) >> 4)) : Math.min(121, 70 + (((i - 440) * 55) >> 6)); // how light a place is by how squarely it faces the lamp
  params.st = newState();
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // the first one is already on its way in
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.left = 210;
    for (let i = 0; i < MOST; i++) {
      s.x[i] = (i ? -10 - i * 9 : 2) << 8, s.y[i] = (104 - i * 3) << 8, s.up[i] = i ? 0 : 3300, s.wait[i] = 1 + i * 8;
      for (let q = 0; q < PAST; q++) s.at[i] = 0, s.px[i * PAST + ((PAST - q) & (PAST - 1))] = (s.x[i] - q * 1024) >> 1, s.py[i * PAST + ((PAST - q) & (PAST - 1))] = s.y[i] >> 1;
    }
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.rest = 100, bang(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

function weave(s) { // half of the pattern, a quarter of an LED at a time, for the other half is the same one moved over: how much of each place is spot, sevenths. The spots stand in two sets, each in the middle of the other
  const across = Math.max(0, -s.k[0]), upright = Math.max(0, s.k[0]), size = SPOT - ((upright * 165) >> 8) - ((across * 60) >> 8), edge = over(65536, size), full = size * size, wide = 256 - across, tall = 256 - upright; // a spot drawn out sideways runs into the next one and is a stripe
  for (let c = 0; c < 64; c++) for (let a = 0; a < 64; a++) {
    const o = Math.abs(a * 16 - 512), t = 896 - c * 14, ax = (o * wide) >> 8, ay = (t * tall) >> 8, bx = ((512 - o) * wide) >> 8, by = ((896 - t) * tall) >> 8;
    spots[c * 64 + a] = (clip((((full - Math.min(ax * ax + ay * ay, bx * bx + by * by)) * edge) >> 15) + 128, 0, 256) * 7 + 128) >> 8;
  }
}
const cols = [ints(GH), ints(GH), ints(GH), ints(GH)]; // two columns of cells side by side, and for each cell where on the panel it is seen, 64ths of an LED and 24 LEDs more, and its light in one number, and which part of the cloth is there in another
function look(s, x, P, Q) {
  const h = s.h, pull = 128 + ((Math.max(0, s.k[0]) * 110) >> 8);
  for (let y = GH - 2, p = y * GW + x; y > 0; y--, p -= GW) {
    const u = h[p], dx = h[p + 1] - h[p - 1], dy = h[p + GW] - h[p - GW];
    const shut = top[y - 1] - 1058, d = shut - u; // the lamp is up and to the left, and this is how high its light is shut out by what stands in the way
    let l = ((((dx * 128 + dy * 141 + 352256) >> 11) * LEAN[Math.min(511, (dx * dx + dy * dy) >> 18)]) >> 8) + 268;
    top[y] = u;
    if (d > 0) l -= Math.min(77, (d * 7) >> 8), top[y] = shut;
    P[y] = (Math.max(1536, y * 128 + 1344 - ((u * 195) >> 11)) << 16) | LEVEL[clip(l, 0, 527)];
    Q[y] = ((((dx * pull) >> 12) + 1024) << 16) | (((dy * 73) >> 11) + y * 73 + 2048); // in the second one LED is 64, and 28 LEDs are 1024
  }
  top[0] = h[x], P[0] = 1536 * 65536 + (P[1] & 65535), Q[0] = Q[1] - 73, P[GH - 1] = P[GH - 2] + 128 * 65536, Q[GH - 1] = Q[GH - 2] + 73;
}
export function draw(display, params) {
  const s = params.st;
  if (s.tone !== s.k[3]) s.tone = s.k[3], paint(s);
  if (s.print !== s.k[0]) s.print = s.k[0], weave(s);
  let [P, Q, R, S] = cols;
  for (let y = 0; y < GH; y++) top[y] = s.h[y * GW];
  look(s, 1, R, S);
  for (let c = 1; c < GW - 2; c++) {
    let t = P; P = R, R = t, t = Q, Q = S, S = t;
    look(s, c + 1, R, S);
    for (let x = Math.max(0, c * 2 - 3); x < Math.min(W, c * 2 - 1); x++) { // a column of LEDs stands a quarter of the way from one column of cells to the other
      const M = x & 1 ? P : R, N = x & 1 ? R : P, O = x & 1 ? Q : S, T = x & 1 ? S : Q, K = ((x * 128 + 80) << 16) - 423;
      let Y = H - 1, y = (Y + 24) * 256 + 128, near = y + 512, i = GH - 1, nl = (M[i] * 3 + N[i]) & 65535, ne = O[i] * 3 + T[i] + K; // the next LED up, where the place just nearer is seen, its light, and which part of the cloth it is
      while (Y >= 0) { // from the near end of the cloth to the far one, and what is behind something higher is hidden by it
        i--;
        const A = M[i] * 3 + N[i], E = O[i] * 3 + T[i] + K, at = A >>> 16, l = A & 65535;
        if (y >= at) {
          const wide = near - at, part = wide < 1024 ? PART[wide >> 3] : over(65536, wide), f = ((y - at) * part) >> 8, dl = nl - l, du = (ne >> 16) - (E >> 16), dw = (ne & 65535) - (E & 65535);
          const down = (((du * part) >> 8) << 21) + (((dw * part) >> 8) << 9) + ((dl * part) >> 8);
          let e = (((E >> 16) + ((du * f) >> 8)) << 21) + ((((E & 65535) + ((dw * f) >> 8)) & 4095) << 9) + l + ((dl * f) >> 8); // across, down and light, side by side in one number
          do { // the cloth is stretched over what is under it
            const v = shades[((e << 1) & 1016) | spots[((e ^ ((e & 1048576) << 11)) >>> 26) | ((e >> 8) & 4032)]];
            display.setPixel(x, Y, v >>> 16, (v >>> 8) & 255, v & 255);
            Y--, e = (e - down) | 0, y -= 256;
          } while (y >= at);
        }
        near = at, nl = l, ne = E;
      }
    }
  }
}
