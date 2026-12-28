// ===== Patternflow pattern =====
// Title:   Succession
// Family:  arrival
// Idea:    A few points keep telling something new. Every LED hears it from the one beside it, passes it on, and keeps the moment. Read as heights under one lamp, those moments fold the panel into long slabs that never stop moving out
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 750; a front that moves one LED at a step (C. Huygens, 1690; H. Blum's grass fire, 1967, both from memory), kept as the step it came at, read as a height and lit from one side
// Round:   750
// ===============================
// @matrix 64x128
// @knobs Points=-1..1, Slab=0..4, Stretch=-1..1, Light=0..1
// Buttons: K1 tap tells the next one at once, and turns it over: what stood out sinks in
//
// Knob 1: how many points there are, from one that fills the panel to a crowd
// Knob 2: how wide a slab is: 12, 18, 28, 40 or 56 LEDs
// Knob 3: how the shapes are stretched, from tall and narrow to low and wide
// Knob 4: the light. Orange and crimson over violet, sky over blue, vermilion over teal, sea green over magenta, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, M = 8, UNDER = 40, X = W + 2 * M, Y = H + M + UNDER, N = X * Y; // the panel, the rim round it nobody sees and the deeper one below, and all of it together
const HOLD = 6000, FULL = 24, FAR = 9999; // the milliseconds from one time to the next, and the most points there can be
const LIGHT = [ // the face away from the lamp, the two between, and the one that looks at it. Each has the colour of its foot and the colour of its edge
  24, 0, 110, 84, 14, 236, 110, 0, 90, 230, 0, 88, 170, 10, 20, 255, 105, 0, 255, 84, 0, 255, 242, 208,
  20, 0, 90, 30, 24, 170, 10, 0, 130, 0, 80, 230, 0, 50, 180, 20, 185, 245, 0, 130, 225, 246, 252, 255,
  14, 0, 90, 0, 56, 160, 0, 46, 120, 0, 156, 146, 130, 0, 40, 244, 52, 10, 236, 80, 0, 255, 230, 176,
  70, 0, 120, 168, 0, 130, 40, 0, 140, 0, 60, 232, 0, 64, 170, 0, 206, 216, 0, 170, 170, 250, 255, 240,
  10, 10, 18, 40, 42, 54, 20, 20, 32, 92, 94, 108, 44, 46, 60, 172, 172, 178, 90, 92, 104, 255, 255, 250,
];
const WIDE = [12, 18, 28, 40, 56], PACE = [70000, 48000, 33333, 28000, 23000]; // how wide a slab can be, and how long a step is then, in microseconds. A slab takes about a second to go by
const FOLD = [1, 3, 2, 3, 0, 3]; // the folds one after the other: 3 is squares, 0 diamonds, and 1 and 2 lean one way and the other
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
const wrap = (d, n) => (d > n >> 1 ? d - n : d < -(n >> 1) ? d + n : d);
export function setup(params) {
  const s = params.st = { acc: 0, tapped: 0, k: ints(4), want: ints(4), first: 1, sin: ints(1024), at: new Uint8Array(N), n: 28, pace: 33333, t: 0, now: 0, up: 0, fold: 3, told: 0, wait: 2000, busy: 0, idle: 0, far: 34, long: 0, sy: 0, go: ints(2), cores: [], tone: ints(81), tint: ints(33 * 64), slope: ints(128), twice: ints(128), high: ints(256), lit: -1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { // which of 32 ways a face leans, and 32 is a flat one
    let best = 0, t = 32;
    if (Math.abs(i) + Math.abs(j) > 1) for (let a = 0; a < 32; a++) { const v = i * sine(s, a * 2048 + 16384) + j * sine(s, a * 2048); if (v > best) best = v, t = a; }
    s.tone[(j + 4) * 9 + i + 4] = t;
  }
  for (const [x, y] of [[63, 10], [-1, 46], [65, 84], [0, 124]]) s.cores.push({ x: M + x, y: M + y, late: 0 });
  tell(s);
  for (let i = 0; i < 150; i++) s.t++, spread(s);
}
const apart = (s, c, x, y) => Math.max((Math.abs(c.x - x) * (s.far > 26 ? 3 : 5)) >> 3, Math.abs(c.y - y));
const room = (s) => (s.k[0] < 0 ? 34 - ((s.k[0] * 76) >> 8) : 34 - ((s.k[0] * 17) >> 8)); // how far apart they are kept
function fill(s, top) { // one more point, and one more, in the widest gap there is, until there is no room. A few stand at the sides and a crowd stands anywhere
  const list = s.cores;
  while (list.length < FULL) {
    let best = 0, bx = 0, by = 0;
    for (let i = 0; i < 24; i++) {
      const a = random(), b = (a >>> 16) & 15, x = s.far > 26 ? (b < 8 ? M - 6 + b : M + W - 10 + b) : M + 4 + ((a >>> 16) % (W - 8)), y = top + ((a & 65535) % (Y - 4 - top)); let near = FAR;
      for (const c of list) near = Math.min(near, apart(s, c, x, y));
      if (near > best) best = near, bx = x, by = y;
    }
    if (best <= s.far) break;
    list.push({ x: bx, y: by, late: 0 });
  }
}
function tell(s) { // something new to tell. It starts at the points, a little sooner at one than at another
  const A = s.at;
  for (let p = 0; p < N; p++) A[p] = (A[p] & 191) | s.now;
  s.now ^= 64, s.busy = 1, s.long = s.k[2], s.go.fill(0);
  for (const c of s.cores) c.late = 1 + (random() % s.n);
}
function drift(s) { // the panel looks a little further down
  const A = s.at, n = s.n;
  if ((s.sy += div(s.pace, 980)) < 256) return;
  s.sy -= 256, A.copyWithin(0, X);
  for (let p = N - 2 * X; p < N; p++) { const a = A[p - X], b = A[p - 2 * X]; A[p] = (a ^ b) & 192 ? a : (a & 192) | (((a & 63) + clip(wrap((a & 63) - (b & 63), n), -3, 3) + n) % n); } // a face goes on as it was
  for (const c of s.cores) c.y--;
  s.cores = s.cores.filter((c) => c.y > 2);
}
function spread(s) { // whoever has not heard it and stands next to one who has, hears it now, and keeps the time
  if (!s.busy) return;
  const A = s.at, E = s.now, mark = ((s.t + (s.up ? 0 : 5)) % s.n) | E | s.up, g = s.go, most = Math.min(172, 256 - div(2048, s.n)), rate = [256 + ((Math.min(0, s.long) * most) >> 8), 256 - ((Math.max(0, s.long) * most) >> 8)], ok = [0, 0]; let some = 0;
  for (let i = 0; i < 2; i++) { g[i] += rate[i]; if (g[i] >= 256) g[i] -= 256, ok[i] = 1; }
  const [across, down] = ok, a = across && down && s.fold & 1, b = across && down && s.fold & 2, heard = (p) => !((A[p] ^ E) & 64);
  for (let y = 1; y < Y - 1; y++) for (let x = 1, p = y * X + 1; x < X - 1; x++, p++) {
    if (heard(p)) continue;
    if ((down && (heard(p - X) || heard(p + X))) || (across && (heard(p + 1) || heard(p - 1))) || (a && (heard(p - X - 1) || heard(p + X + 1))) || (b && (heard(p + 1 - X) || heard(p + X - 1)))) A[p] |= 63, some = 1;
  }
  for (const c of s.cores) if (c.late) { some = 1; if (!--c.late && !heard(c.y * X + c.x)) A[c.y * X + c.x] |= 63; }
  if (some) for (let p = 0; p < N; p++) if ((A[p] & 63) === 63) A[p] = mark;
  for (let x = 0; x < X; x++) A[x] = A[x + X], A[N - X + x] = A[N - 2 * X + x];
  for (let y = 0; y < Y; y++) A[y * X] = A[y * X + 1], A[y * X + X - 1] = A[y * X + X - 2];
  s.busy = some;
}
function step(s) {
  const A = s.at, n = WIDE[(s.k[1] + 128) >> 8], far = room(s), still = s.k[0] === s.want[0] && s.k[2] === s.want[2];
  s.t = (s.t + 1) % 2520, s.idle++, drift(s);
  let again = s.idle > 5 && (n !== s.n || Math.abs(far - s.far) > (still ? 0 : 3) || Math.abs(s.long - s.k[2]) > (still ? 0 : 40));
  if (n !== s.n && again) { // the faces keep their places
    for (let p = 0; p < N; p++) A[p] = (A[p] & 192) | ((s.t + n - div(((s.t + s.n - (A[p] & 63)) % s.n) * n, s.n)) % n);
    s.n = n, s.pace = PACE[WIDE.indexOf(n)];
  }
  if (far !== s.far && again) {
    const list = s.cores; s.far = far;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length;) if (apart(s, list[i], list[j].x, list[j].y) * 5 < far * 4) list.splice(j, 1); else j++;
    fill(s, M + 4);
  }
  s.wait -= div(s.pace, 1000);
  if (s.tapped || (s.wait <= 0 && !s.busy) || s.wait < -HOLD) { // every few seconds there is something new, once the last has been all round
    fill(s, M + H - 14), again = 1, s.wait = HOLD;
    if (!s.tapped) s.told = (s.told + 1) % 9;
    if (s.tapped || s.told % 3 === 0) s.up ^= 128; // and now and then what stood out sinks in
    else s.fold = FOLD[s.told - 1 - div(s.told, 3)];
    s.tapped = 0;
  }
  if (again) s.idle = 0, tell(s);
  spread(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want);
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += div(d, 6) || Math.sign(d); }
  while (s.acc >= s.pace) s.acc -= s.pace, step(s);
}
function light(s) { // the colour of a face for each way it can lean, and up the slab from its foot to its edge
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256), lx = sine(s, 13400 + 16384), ly = sine(s, 13400);
  for (let t = 0; t <= 32; t++) {
    const to = t < 32 ? -((sine(s, t * 2048 + 16384) * lx + sine(s, t * 2048) * ly) >> 20) : -256; // how much it looks at the lamp, out of 256
    const q = clip((to + 240) * 6, 0, 3071), i = q >> 10, g = clip((q - i * 1024 - 256) >> 1, 0, 256);
    for (let v = 0; v < 64; v++) {
      const b = t < 32 ? 26 + ((v * (90 + ((v * 166) >> 6)) * 230) >> 14) : 60, w = clip((v - 56) * 32, 0, 256), up = (w * (38 + clip((to + 77) >> 1, 0, 128))) >> 8;
      let c = 0;
      for (let z = 2; z >= 0; z--) {
        const one = (o) => (LIGHT[l * 24 + o * 3 + z] * (256 - f) + LIGHT[l * 24 + 24 + o * 3 + z] * f) >> 8, face = (o) => (one(o * 2) * (63 - v) + one(o * 2 + 1) * v) >> 6, base = (face(i) * (256 - g) + face(i + 1) * g) >> 8, h = (base * b) >> 8;
        c = (c << 8) | (h + (((255 - h) * up) >> 8));
      }
      s.tint[t * 64 + v] = c;
    }
  }
}
export function draw(display, params) {
  const s = params.st, A = s.at, n = s.n, part = div(s.acc * 64, s.pace);
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  for (let i = 0; i < 128; i++) s.slope[i] = clip(wrap(i - 64, n) * 2, -4, 4), s.twice[i] = clip(wrap(i - 64, n) * 4, -4, 4);
  for (let v = 0; v < n; v++) { // how high it stands: how long ago it heard, round and round
    const h = div((((s.t + n - v) % n) * 64 + part) * 63, n * 64);
    s.high[v] = h, s.high[v | 128] = 63 - h;
  }
  const lean = (p, d) => { // across the line between those who have heard and those who have not, only this side counts
    const c = A[p], a = A[p - d], b = A[p + d];
    if ((a ^ b) & 64) return (a ^ c) & 64 ? s.twice[(b & 63) - (c & 63) + 64] : s.twice[(c & 63) - (a & 63) + 64];
    return s.slope[(b & 63) - (a & 63) + 64];
  };
  for (let y = 0; y < H; y++) for (let x = 0, p = (y + M) * X + M; x < W; x++, p++) {
    const v = A[p], i = lean(p, X) * 9 + lean(p, 1), c = s.tint[s.tone[v & 128 ? 40 + i : 40 - i] * 64 + s.high[v & 191]];
    display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
  }
}
