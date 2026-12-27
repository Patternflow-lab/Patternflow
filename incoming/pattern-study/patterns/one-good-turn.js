// ===== Patternflow pattern =====
// Title:   One Good Turn
// Family:  line
// Fabric:  sail
// Idea:    One thread of light turns slowly in the dark, and a sail of light opens behind it. The thread burns thick and hot where it hardly moves and thin where it hurries, and what it has passed over comes up a few seconds later, glows and cools away. Neither ever lies the same way twice, as the place the thread turns about is wandering too.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 727. Each LED keeps only the moment the thread last went over it, to a sixteenth of a tick, and how strong the thread was there. The sail is worked out from that when the picture is drawn, so all of it answers a knob at once
// Round:   727
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Trail=1..3, Gap=-1..1, Hue=0..1
// Buttons: K1 tap throws the thread round, and the whole sail opens at once.
// Knob 1: Bend. How far the thread is bent, from a straight rod to a deep S.
// Knob 2: Trail. How long the light stays, from a narrow ribbon to a broad sail with the last one still showing behind it.
// Knob 3: Gap. How far behind the thread the sail comes up, from right against it to well behind.
// Knob 4: Hue. The sail and the thread together, from an emerald sail with an amber thread through blue, violet and rose with a gold one to red with a violet one.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, QUARTER = 1073741824; // a tick is in microseconds, 60 a second
const PAST = 16, LONGEST = 33000, CLOCK = 0xfffff; // the clock counts sixteenths of a tick in 20 bits, and nothing is seen for longer than LONGEST of them
const THICK = 770, THIN = 380, FINE = 210; // the thread from its middle to its edge, 256ths of an LED, and how fine it may get where it is steep
const TURN = 1080000, ROAM = 1400000, RISE = 900000; // about a minute a round, and as slow from side to side and up and down
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const SIN = new Int16Array(1281); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; if (i <= 256) SIN[i + 1024] = q; }
const sine = (a) => { const i = a >>> 22, f = (a >>> 14) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const cosine = (a) => sine((a + QUARTER) | 0);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const SAILS = [ // five sails, dark to bright: emerald where it opens, blue, violet, rose, red
  [0x000000, 0x1d6067, 0x31a888, 0x50d38e, 0x94eaa6, 0xd9f4ca],
  [0x000000, 0x0f126d, 0x1633b3, 0x2263c0, 0x549ed4, 0xb4e1ef],
  [0x000000, 0x1d135a, 0x46309f, 0x7a50c6, 0xb17fd8, 0xdcbaeb],
  [0x000000, 0x390c48, 0x8e245d, 0xc63c5f, 0xd4707c, 0xe7b2ad],
  [0x000000, 0x64101a, 0xc02f27, 0xc9513b, 0xd88754, 0xeac383],
];
const THREADS = [ // and the thread each goes with: amber, three golds, violet
  [0x000000, 0x4b1c10, 0xb86433, 0xdfa25b, 0xecca8f, 0xf6e8bb],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x1d1651, 0x463aa7, 0x7369cb, 0xa89ede, 0xd8d3f0],
];
const pose = () => ({ x: 0, y: 0, c: 0, s: 0, reach: 256, inv: 0, bend: 0, near: 0, rest: 0, steep: 0, curl: 0, end: 4200, wide: THICK, tame: 0, along: 0 }); // where the thread is: its middle in 256ths of an LED, the way it points, half its length, 2^26 over that, how far it bends, which end is nearer, where along it it hardly moves, how steep it gets, how much it is curled, where along it it ends, how far from it its light reaches, and how fast the distance to it and the distance along it can change from an LED to the next, both upside down
const newState = () => ({ acc: 0, first: 1, k: new Int32Array(4), want: new Int32Array(4), turn: 0, roam: 0, rise: 0, grow: 0, sway: 0, lean: 0, drift: 0, run: 0, rush: 0, rate: TURN, now: 0, span: 17800, stay: 942, hue: -1, at: [pose(), pose()], mark: new Uint32Array(W * H), left: new Uint16Array(W * H), glow: new Int32Array(513), sail: new Uint32Array(512), thread: new Uint32Array(512), from: new Int32Array(H).fill(W), to: new Int32Array(H).fill(-1), rows: [new Int32Array(W), new Int32Array(W), new Int32Array(W)] });
function place(s, p) {
  const { k } = s, aim = (s.turn + k[0] * (k[0] < 0 ? -350153 : 699496)) | 0, c = cosine(aim), n = sine(aim), bent = k[0] < 0 ? mix(230, 0, -k[0]) : mix(230, 720, k[0]); // bending it turns its middle one way, and half of that is taken back
  p.c = c, p.s = n;
  p.reach = 20500 + ((sine(s.grow) * 1200) >> 14);
  p.inv = Math.floor(67108864 / p.reach);
  p.curl = (bent * (170 + ((sine(s.lean) * 86) >> 14))) >> 8, p.bend = (p.reach * p.curl) >> 8;
  p.x = 8192 + ((sine(s.roam) * 4200) >> 14), p.y = 16384 + ((sine(s.rise) * 7600) >> 14);
  p.near = (sine(s.grow) * 62) >> 14;
  const vx = ((cosine(s.roam) * 4200) >> 14) * (ROAM >> 10), vy = ((cosine(s.rise) * 7600) >> 14) * (RISE >> 10); // how fast its middle goes, in the units of its turning
  p.rest = clip(Math.trunc(((((vx >> 9) * n - (vy >> 9) * c) >> 14) * 4096) / ((((s.rate >> 10) * p.reach) >> 9) + 1)), -9000, 9000);
  p.steep = (bent * 23) >> 3, p.end = k[0] < 0 ? 4200 : mix(4200, 3000, k[0]), p.wide = Math.max(THICK, (FINE * slant(p, (p.end * p.end) >> 12)) >> 8);
  p.tame = Math.min(20000, Math.floor(65536 / ((Math.abs(n) >> 6) + ((Math.abs(c) * p.steep) >> 14) + 1))), p.along = Math.floor(65536 / ((Math.abs(c) >> 6) + 1));
}
const O = { f: 0, u: 0, z: 0 }; // how far an LED is to one side of the thread, 256ths of an LED, how far along it, 4096 at the end, and the square of that
function side(p, X, Y) {
  const u = (X * p.inv) >> 14, w = clip(u, -4300, 4300), z = (w * w) >> 12;
  O.u = u, O.z = z, O.f = Y - ((((w * (z - 1843)) >> 12) * p.bend) >> 12);
}
const slant = (p, z) => { const a = (Math.abs(3 * z - 1843) * p.curl) >> 12, b = Math.min(a, 256); return Math.max(a, 256) + ((b * b * 106) >> 16); }; // how much longer than its shadow the thread is there, 256ths
const strong = (p, u) => (ease(clip(((p.end - Math.abs(u)) * 57) >> 9, 0, 256)) * (194 + ((u * p.near) >> 12))) >> 8; // how strong the thread is there: it thins away to its ends, and one end is nearer
const since = (s, m) => Math.min(512, (Math.min(LONGEST, (s.now - (m >>> 12)) & CLOCK) * s.stay) >> 15); // which part of its stay a mark is in
const past = (p, u) => ((((Math.abs(u) - 4300) * p.reach) >> 16) * p.along) >> 12; // how many LEDs of a row lie beyond the end of the thread from here
function sweep(s, a, b, ticks) { // marks every LED the thread went over between two places
  const { mark, left, glow } = s, span = ticks * PAST;
  const dc = Math.abs(b.c - a.c), ds = Math.abs(b.s - a.s), wide = Math.max(Math.abs(128 - b.x), Math.abs(16256 - b.x)), shift = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const least = ((shift * (256 + b.steep)) >> 8) + Math.abs(b.bend - a.bend) + ((Math.abs(b.inv - a.inv) * b.bend) >> 9) + 64;
  for (let y = 0; y < H; y++) {
    const ax = (128 - a.x) * a.c + (y * 256 + 128 - a.y) * a.s, ay = (y * 256 + 128 - a.y) * a.c - (128 - a.x) * a.s;
    const bx = (128 - b.x) * b.c + (y * 256 + 128 - b.y) * b.s, by = (y * 256 + 128 - b.y) * b.c - (128 - b.x) * b.s;
    const high = Math.abs(y * 256 + 128 - b.y), most = Math.max(b.wide, least + ((high * dc + wide * ds) >> 14) + ((((wide * dc + high * ds) >> 14) * b.steep) >> 8)); // the most that the distance from an LED in this row to the thread can have changed between the two, and enough to see all of the thread itself
    s.from[y] = W, s.to[y] = -1;
    for (let x = 0; x < W;) {
      side(b, (bx + x * 256 * b.c) >> 14, (by - x * 256 * b.s) >> 14);
      const f = O.f, u = O.u, far = Math.abs(f);
      if (far > most) { // the thread cannot have been here: go on to the next LED it could have reached
        x += Math.max(1, ((far - most) * b.tame) >> 16, past(b, u));
        continue;
      }
      if (far < b.wide && u > -4300 && u < 4300) s.from[y] = Math.min(s.from[y], x), s.to[y] = x; // the thread itself lies here
      side(a, (ax + x * 256 * a.c) >> 14, (ay - x * 256 * a.s) >> 14);
      const g = O.f, l = f > 0 === g > 0 ? 0 : strong(b, u); // nothing if it is on the same side before and after
      if (l > 0) {
        const i = y * W + x, m = mark[i];
        if (m) left[i] = Math.min(4095, left[i] + ((glow[since(s, m)] * (m & 255)) >> 6)); // what the last sail still gave here melts away under the new one
        mark[i] = ((((s.now - span + Math.trunc((span * g) / (g - f))) & CLOCK) << 12) | l) >>> 0;
      }
      x++;
    }
  }
}
function step(s, ticks) {
  const { k, left, glow } = s;
  for (let n = 0; n < ticks; n++) {
    for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
    s.run -= (s.run + 31) >> 5, s.rush += (s.run - s.rush) >> 3; // a tap
    s.rate = TURN + sine(s.sway) * 28 + s.rush * 65536; // it nearly stops and then goes on, twice in a round
    s.turn = (s.turn + s.rate) | 0;
    s.roam = (s.roam + ROAM) | 0, s.rise = (s.rise + RISE) | 0, s.grow = (s.grow + 730000) | 0, s.sway = (s.sway + 1310000) | 0, s.lean = (s.lean + 940000) | 0, s.drift = (s.drift + 239000) | 0;
    s.now = (s.now + PAST) & CLOCK;
  }
  const t = k[1] - 256, far = t < 256 ? 0 : ((t - 256) * t) >> 9, peak = k[2] < 0 ? mix(3200, 260, -k[2]) : mix(3200, 7400, k[2]), tail = t < 256 ? mix(1300, 7600, t) : mix(7600, 24500, far), low = mix(64, 8, far); // the sail is brightest 3.3 seconds behind the thread, 0.3 to 7.7, and gone 7.9 after that, 1.4 to 26
  const up = Math.floor(16777216 / peak), down = Math.floor(16777216 / tail), melt = Math.floor(380000 / tail) * ticks;
  s.span = peak + tail, s.stay = Math.floor(16777216 / s.span);
  for (let i = 0; i < 512; i++) { // how bright the sail is, 1024ths, over the 512 parts of its stay
    const age = (i * s.span) >> 9, v = clip(((s.span - age) * down) >> 16, 0, 256);
    glow[i] = 4 * (age < peak ? ease(clip(((age * up) >> 15) - 256, 0, 256)) : ((low + ((v * v * (256 - low)) >> 16)) * Math.min(256, v * 14)) >> 8); // it cools to a quarter and ends quickly there, so there is no haze, and a long one cools almost to nothing
  }
  for (let i = 0; i < W * H; i++) if (left[i]) left[i] = Math.max(0, left[i] - ((left[i] * melt) >> 12) - 1);
  s.at.reverse();
  place(s, s.at[1]);
  sweep(s, s.at[0], s.at[1], ticks);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : i === 3 ? 0 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.k.set(s.want);
    s.turn = hash(seed) | 0, s.roam = hash(seed + 1) | 0, s.rise = hash(seed + 2) | 0, s.grow = hash(seed + 3) | 0, s.sway = hash(seed + 4) | 0, s.lean = hash(seed + 5) | 0, s.drift = hash(seed + 6) | 0;
    s.now = 0;
    place(s, s.at[1]);
    for (let i = 0; i < 300; i++) step(s, 4); // it has been turning for a while
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const due = Math.floor(s.acc / TICK);
  if (due) s.acc -= due * TICK, step(s, due);
}
function dye(T, all, t, far) { // 512 amounts of light in the colours the last knob chooses, between two sets. For the thread the stronger light wins there, as the mean of two far colours is grey
  const A = all[t >> 8], B = all[Math.min(4, (t >> 8) + 1)], r = far ? clip(((t & 255) - 96) * 4, 0, 256) : t & 255, a = Math.min(256, 512 - r * 2), b = Math.min(256, r * 2);
  for (let i = 0; i < 512; i++) {
    const v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    let c = 0;
    for (let k = 16; k >= 0; k -= 8) {
      const g = mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), h = mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f);
      c = (c << 8) | (far ? Math.max((g * a) >> 8, (h * b) >> 8) : mix(g, h, r));
    }
    T[i] = c;
  }
}
export function draw(display, params) {
  const s = params.st, { mark, left, glow, sail, thread, rows } = s, p = s.at[1];
  const own = clip(((s.k[3] - 15) * 1087) >> 8, 0, 1023), hue = clip(own + ((sine(s.drift) * 36) >> 14), 0, 1023); // the first set as far as 0.06, where the knob opens, and the sail drifts a little way to the next and back in five minutes
  if (s.hue !== hue * 1024 + own) s.hue = hue * 1024 + own, dye(sail, SAILS, hue, 0), dye(thread, THREADS, own, 1);
  const read = (y, R) => { // the light in one row, each LED with a little of the two beside it
    let a = 0, b = 0;
    for (let x = 0; x <= W; x++) {
      let c = b;
      if (x < W) {
        const i = y * W + x, m = mark[i];
        c = left[i];
        if (m) {
          if (((s.now - (m >>> 12)) & CLOCK) >= LONGEST) mark[i] = 0;
          else c = Math.min(4095, c + ((glow[since(s, m)] * (m & 255)) >> 6));
        }
        if (!x) a = b = c;
      }
      if (x) R[x - 1] = a + 2 * b + c;
      a = b, b = c;
    }
  };
  read(0, rows[1]), rows[0].set(rows[1]);
  for (let y = 0; y < H; y++) {
    if (y < H - 1) read(y + 1, rows[2]); else rows[2].set(rows[1]);
    const [A, B, C] = rows, px = (128 - p.x) * p.c + (y * 256 + 128 - p.y) * p.s, py = (y * 256 + 128 - p.y) * p.c - (128 - p.x) * p.s;
    for (let x = 0; x < W; x++) {
      let c = sail[(A[x] + 2 * B[x] + C[x]) >> 7];
      if (x >= s.from[y] && x <= s.to[y]) { // the thread itself, over the sail and soft at its edge
        side(p, (px + x * 256 * p.c) >> 14, (py - x * 256 * p.s) >> 14);
        const d = Math.abs(O.f), q = d < p.wide ? strong(p, O.u) : 0;
        if (q > 0) {
          const slow = ease(clip(256 - ((Math.abs(O.u - p.rest) * 77) >> 10), 0, 256)), thick = Math.max(mix(THIN, THICK, slow), (FINE * slant(p, O.z)) >> 8); // the slower it goes the thicker and hotter it burns
          const e = (ease(clip(Math.trunc(((thick - d) * 256) / (thick - 60)), 0, 256)) * Math.min(256, q * 2)) >> 8, b = thread[(mix(205, 256, slow) * q) >> 7];
          c = (mix(c >> 16, b >> 16, e) << 16) | (mix((c >> 8) & 255, (b >> 8) & 255, e) << 8) | mix(c & 255, b & 255, e);
        }
      }
      if (c & 0xf0f0f0) display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); // under 16 the panel shows nothing
    }
    rows.push(rows.shift());
  }
}
