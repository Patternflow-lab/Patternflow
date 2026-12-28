// ===== Patternflow pattern =====
// Title:   Succession
// Family:  cyclic
// Idea:    Every LED waits for a neighbour that is one ahead of it and then takes its place, round and round. From that alone the panel folds itself into long slabs that climb out of a few turning points, and one lamp lights each face by the way it leans
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 750; the cyclic cellular automaton (D. Griffeath, about 1988, from memory), read as a height and lit from one side
// Round:   750
// ===============================
// @matrix 64x128
// @knobs Points=-1..1, Slab=0..4, Lamp=-1..1, Light=0..1
// Buttons: K1 tap turns it over: what stood out sinks in
//
// Knob 1: how many turning points there are, from one that fills the panel to a crowd
// Knob 2: how wide a slab is: 12, 20, 28, 36 or 44 LEDs
// Knob 3: where the lamp stands. It goes a third of the way round to either side
// Knob 4: the light. Orange and crimson over violet, sky over blue, vermilion over teal, sea green over magenta, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, M = 8, UNDER = 28, X = W + 2 * M, Y = H + M + UNDER, N = X * Y; // the panel, the rim round it nobody sees and the deeper one below, and all of it together
const TICK = 33333, HOLD = 240, FULL = 24, FAR = 9999; // a step in microseconds, 30 a second; the most steps from one change to the next; the most turning points there can be
const LIGHT = [ // the face away from the lamp, the two between, and the one that looks at it. Each has the colour of its foot and the colour of its edge
  24, 0, 110, 84, 14, 236, 110, 0, 90, 230, 0, 88, 170, 10, 20, 255, 105, 0, 255, 84, 0, 255, 242, 208,
  20, 0, 90, 30, 24, 170, 10, 0, 130, 0, 80, 230, 0, 50, 180, 20, 185, 245, 0, 130, 225, 246, 252, 255,
  14, 0, 90, 0, 56, 160, 0, 46, 120, 0, 156, 146, 130, 0, 40, 244, 52, 10, 236, 80, 0, 255, 230, 176,
  70, 0, 120, 168, 0, 130, 40, 0, 140, 0, 60, 232, 0, 64, 170, 0, 206, 216, 0, 170, 170, 250, 255, 240,
  10, 10, 18, 40, 42, 54, 20, 20, 32, 92, 94, 108, 44, 46, 60, 172, 172, 178, 90, 92, 104, 255, 255, 250,
];
const FOLD = [2, 0, 1, 3], LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256]; // the folds one after the other: 1 has the neighbours on one diagonal, 2 on the other, 3 on both
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const root = (v) => Math.floor(Math.sqrt(v));
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
const wide = (s) => (s.n + 4) >> 3; // half the side of the square whose rim is as long as there are numbers
export function setup(params) {
  const s = params.st = { acc: 0, tapped: 0, k: ints(4), want: ints(4), first: 1, sin: ints(1024), at: new Uint8Array(N), n: 28, back: 0, was: 0, turn: 0, fold: 0, since: 120, far: 34, steps: 0, sx: 0, sy: 0, hand: 1, side: 1, more: 8, cores: [], tone: ints(81), tint: ints(33 * 64), slope: ints(128), level: ints(65), lit: -1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { // which of 32 ways a face leans, and 32 is a flat one
    let best = 0, t = 32;
    if (Math.abs(i) + Math.abs(j) > 1) for (let a = 0; a < 32; a++) { const v = i * sine(s, a * 2048 + 16384) + j * sine(s, a * 2048); if (v > best) best = v, t = a; }
    s.tone[(j + 4) * 9 + i + 4] = t;
  }
  add(s, M + 50, M + 8), add(s, M + 14, M + 44), add(s, M + 42, M + 80), add(s, M + 20, M + 122);
  for (let i = 0; i < 150; i++) look(s), take(s);
  look(s);
}
const apart = (c, x, y) => Math.max((Math.abs(c.x - x) * 5) >> 3, Math.abs(c.y - y));
const room = (s) => (s.k[0] < 0 ? 34 - ((s.k[0] * 76) >> 8) : 34 - ((s.k[0] * 17) >> 8)); // how far apart they are kept
function stamp(s, c) { // a turning point: once round it all the numbers are there, and that is enough to keep it turning
  const r = wide(s), n = s.n;
  for (let j = -r; j < r; j++) for (let i = -r; i < r; i++) {
    const x = c.x + i, y = c.y + j, u = i * 2 + 1, v = j * 2 + 1, p = Math.abs(u), q = Math.abs(v), m = Math.max(p, q);
    const a = div((p === m ? (u > 0 ? m + v : 5 * m - v) : v > 0 ? 3 * m - u : 7 * m + u) * n, 8 * m);
    if (x >= 0 && x < X && y >= 0 && y < Y) s.at[y * X + x] = (c.from + (c.hand > 0 ? a : n - 1 - a)) % n;
  }
}
function add(s, x, y) {
  const c = { x, y, hand: (s.hand = -s.hand), from: random() % s.n, late: 1 };
  s.cores.push(c), stamp(s, c);
}
function deal(s) { // a knob has changed the lot: not too few of them, not too many, and the panel wiped for them to fill
  const list = s.cores, far = s.far = room(s);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length;) if (apart(list[i], list[j].x, list[j].y) * 5 < far * 4) list.splice(j, 1); else j++;
  while (list.length < FULL) {
    let best = 0, bx = 0, by = 0;
    for (let i = 0; i < 24; i++) {
      const a = random(), x = M + 6 + ((a >>> 16) % (W - 12)), y = M + 6 + ((a & 65535) % (Y - M - 14)); let near = FAR;
      for (const c of list) near = Math.min(near, apart(c, x, y));
      if (near > best) best = near, bx = x, by = y;
    }
    if (best <= far) break;
    add(s, bx, by);
  }
  s.at.fill(0), s.since = 0;
  for (const c of list) c.late = 0, stamp(s, c);
}
function drift(s) { // the panel looks a little further down, and now and then a little to the side
  const A = s.at; let dx = 0, dy = 0;
  s.sy += 51, s.sx += (7 * sine(s, s.steps * 21)) >> 14;
  if (s.sy >= 256) s.sy -= 256, dy = 1;
  if (s.sx >= 256) s.sx -= 256, dx = 1; else if (s.sx <= -256) s.sx += 256, dx = -1;
  if (!dx && !dy) return;
  if (dy) A.copyWithin(0, X);
  if (dx > 0) { A.copyWithin(0, 1); for (let y = 0; y < Y; y++) A[y * X + X - 1] = A[y * X + X - 2]; }
  if (dx < 0) { A.copyWithin(1, 0, N - 1); for (let y = 0; y < Y; y++) A[y * X] = A[y * X + 1]; }
  for (const c of s.cores) c.x -= dx, c.y -= dy;
  s.cores = s.cores.filter((c) => c.x > 2 && c.x < X - 2 && c.y > 2);
  if (dy && s.cores.length < FULL) { // the next one is made in the rim below, where there is room
    const x = M + (s.side > 0 ? 36 : 6) + (random() % 22), y = Y - 1 - wide(s); let near = FAR;
    for (const c of s.cores) near = Math.min(near, apart(c, x, y));
    if (near > room(s) + ((room(s) * s.more) >> 6)) add(s, x, y), s.side = -s.side, s.more = random() & 15;
  }
}
function step(s) {
  const A = s.at, n = 12 + ((s.k[1] + 128) >> 8) * 8;
  take(s);
  if (n !== s.n || (Math.abs(room(s) - s.far) > 2 && !(s.steps & 3))) s.n = n, deal(s);
  s.steps++, drift(s);
  let now = s.tapped || ++s.since >= HOLD; // the panel folds another way when a new turning point has come in, so that it gets ground of its own
  for (const c of s.cores) if (c.late && c.y < M + H + 8 && s.since > 140) now = 1;
  if (now) {
    for (const c of s.cores) if (c.y < M + H + 8) c.late = 0;
    if (!s.tapped) s.turn = (s.turn + 1) % 3;
    if (s.tapped || !s.turn) s.back ^= 1; // from here on it counts the other way
    else s.fold = (s.fold + 1) & 3;
    s.since = 0, s.tapped = 0;
  }
  look(s);
}
function take(s) { // whoever is to move on does
  const A = s.at, last = s.n - 1;
  for (let p = 0; p < N; p++) if (A[p] & 64) { const v = A[p] & 63; A[p] = s.was ? (v ? v - 1 : last) : v === last ? 0 : v + 1; }
}
function look(s) { // and who will be next: whoever has a neighbour one ahead
  s.was = s.back;
  const A = s.at, m = s.n, one = FOLD[s.fold] & 1, two = FOLD[s.fold] & 2;
  for (let y = 1; y < Y - 1; y++) for (let x = 1, p = y * X + 1; x < X - 1; x++, p++) {
    const v = A[p] & 63, next = s.back ? (v ? v - 1 : m - 1) : v === m - 1 ? 0 : v + 1, is = (d) => (A[p + d] & 63) === next;
    if (is(-1) || is(1) || is(-X) || is(X) || (one && (is(-X - 1) || is(X + 1))) || (two && (is(1 - X) || is(X - 1)))) A[p] = v | 64;
  }
  for (let x = 0; x < X; x++) A[x] = A[x + X], A[N - X + x] = A[N - 2 * X + x];
  for (let y = 0; y < Y; y++) A[y * X] = A[y * X + 1], A[y * X + X - 1] = A[y * X + X - 2];
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want);
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += div(d, 6) || Math.sign(d); }
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function light(s) { // the colour of a face for each way it can lean, and up the slab from its foot to its edge
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  const facing = (t, a) => -((sine(s, t * 2048 + 16384) * sine(s, a + 16384) + sine(s, t * 2048) * sine(s, a)) >> 20); // how much it looks at a lamp that stands there, out of 256
  for (let t = 0; t <= 32; t++) { // a face keeps its own colour. The lamp makes it brighter, or leaves it in the shade
    const own = t < 32 ? facing(t, 13400) : -256, now = t < 32 ? facing(t, s.k[2] * 85 + 13400) : -256, more = now - own, gain = 256 + (more < 0 ? (more * 120) >> 8 : (more * 200) >> 8), shade = more < 0 ? (-more * 80) >> 8 : 0;
    const q = clip((own + 240) * 6, 0, 3071), i = q >> 10, g = clip((q - i * 1024 - 256) >> 1, 0, 256);
    for (let v = 0; v < 64; v++) {
      const b = t < 32 ? 26 + ((v * (90 + ((v * 166) >> 6)) * 230) >> 14) : 60, w = clip((v - 56) * 32, 0, 256), up = (w * (38 + clip((now + 77) >> 1, 0, 128))) >> 8;
      let c = 0;
      for (let z = 2; z >= 0; z--) {
        const one = (o) => (LIGHT[l * 24 + o * 3 + z] * (256 - f) + LIGHT[l * 24 + 24 + o * 3 + z] * f) >> 8, face = (o) => (one(o * 2) * (63 - v) + one(o * 2 + 1) * v) >> 6, base = (face(i) * (256 - g) + face(i + 1) * g) >> 8, h = Math.min(255, (((base * b) >> 8) * gain + ((one(1) * b) >> 8) * shade) >> 8);
        c = (c << 8) | (h + (((255 - h) * up) >> 8));
      }
      s.tint[t * 64 + v] = c;
    }
  }
}
export function draw(display, params) {
  const s = params.st, A = s.at, n = s.n, lit = (s.k[2] + 256) * 1024 + s.k[3], part = div(s.acc * 64, TICK), half = n >> 1;
  if (lit !== s.lit) s.lit = lit, light(s);
  for (let i = 0; i < 128; i++) { let d = i - 64; if (d > half) d -= n; if (d < -half) d += n; s.slope[i] = clip(d, -4, 4) + 4; }
  for (let i = 0; i <= n; i++) s.level[i] = div(i * 4032, n); // 64ths of a level
  const put = (x, y, v, on, tone) => {
    let e = s.level[v];
    if (on) e = s.was ? (v ? e - (((e - s.level[v - 1]) * part) >> 6) : (s.level[n - 1] * part) >> 6) : v === n - 1 ? (e * (64 - part)) >> 6 : e + (((s.level[v + 1] - e) * part) >> 6);
    const c = s.tint[tone * 64 + (e >> 6)];
    display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
  };
  const across = (p) => s.slope[(A[p + 2] & 63) - (A[p - 2] & 63) + 64], down = (p) => s.slope[(A[p + 2 * X] & 63) - (A[p - 2 * X] & 63) + 64];
  for (let y = 0; y < H; y++) for (let x = 0, p = (y + M) * X + M; x < W; x++, p++) put(x, y, A[p] & 63, A[p] & 64, s.tone[down(p) * 9 + across(p)]);
  const r = wide(s) + 2, rim = r * 2 + 3;
  for (const c of s.cores) for (let j = -r; j < r; j++) for (let i = -r; i < r; i++) { // over a turning point the faces round it are carried on to the middle
    const x = c.x + i, y = c.y + j, u = i * 2 + 1, v = j * 2 + 1, m = Math.max(Math.abs(u), Math.abs(v));
    if (x < M || x >= M + W || y < M || y >= M + H) continue;
    const ex = clip(c.x + (div(u * rim, m) >> 1), 2, X - 3), ey = clip(c.y + (div(v * rim, m) >> 1), 2, Y - 3), p = ey * X + ex, a = across(p), b = down(p);
    put(x - M, y - M, ((A[p] & 63) + (((a - 4) * (x - ex) + (b - 4) * (y - ey)) >> 2) + n * 4) % n, A[p] & 64, s.tone[b * 9 + a]);
  }
}
