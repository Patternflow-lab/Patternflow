// ===== Patternflow pattern =====
// Title:   Beats Me
// Family:  sim
// Fabric:  reaction
// Idea:    Three enamels fill the panel and each one eats the next: ivory runs over gold, jade over ivory, gold over jade. None of them can win, so wherever the three meet they wind round one another in hooks that keep unrolling, each colour lying over the one it eats and under the one that eats it, and where one runs under another its edge glows like an ember.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 700; three kinds that beat each other in a ring, as in rock, paper, scissors (May and Leonard's equations, spread over a sheet), drawn as three sheets that overlap in the same ring
// Round:   700
// ===============================
// @matrix 64x128
// @knobs Order=-1..1, Reach=0..4, Linger=-1..1, Mirror=-1..1
//
// Knob 1: Order. Who sets the beat. At 0 nobody does and the colours curl where they like; towards -1 an order comes up from the bottom edge until the whole panel marches in chevrons; towards 1 it spreads from the middle until everything is rings.
// Knob 2: Reach. How far a colour spreads before it is eaten. At 0 tight little scrolls; at 2 hooks half the panel wide; at 4 two or three great sheets.
// Knob 3: Linger. How long a colour lasts. At -1 it burns out behind its own edge and leaves bright cords on the dark; at 0 it holds until it is eaten; at 1 it is laid down in stripes, like agate.
// Knob 4: Mirror. How the panel is folded. Towards -1 into smaller and smaller tiles, each the mirror of the next; at 0 not at all; towards 1 round the middle, into a flower of four, five, six and then eight.
// Buttons: K1 tap turns the ring round. Whoever was eating is eaten, the overlaps change sides and every hook unwinds. The next tap turns it back.

const W = 64, H = 128;
const NX = 34, NY = 66, N = NX * NY; // the colours are fought out at every second LED, one node past each edge
const TICK = 16667; // microseconds, 60 ticks a second
const ONE = 16384; // a node that is all one colour
const PACE = 30; // how fast one colour eats the next, Q10 a tick
const THIN = 320; // a colour thinner than this dies out
const HOLD = 22; // how hard the order holds a node it has reached
const EDGE = 112; // the lead over the next colour under which an LED is a mix of the two
const FACE = 52; // how light a colour lies, of 63
// each colour from under the one that eats it to its own front: gold, ivory, jade
const ENAMEL = [
  0x380c02, 0xb03c04, 0xf09008, 0xffcc18, 0xffec70,
  0x3c0e08, 0xb04424, 0xeca070, 0xffe6c4, 0xffffff,
  0x001c18, 0x045044, 0x089468, 0x30d89c, 0xc0ffe4,
];
const COS = [11585, 13255, 14189, 15137], SINE = [11585, 9630, 8192, 6270]; // the second mirror, an eighth, a tenth, a twelfth and a sixteenth of a turn from the first
const DRIFT = [2280000, 1830000, 1480000]; // how fast the pace of the place wanders, 2^32 a turn

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(257); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 128; i++) {
  const v = i * (128 - i), q = Math.floor((v * 65536) / (81920 - 4 * v));
  SIN[i] = q;
  SIN[i + 128] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
};
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
const LUT = new Int32Array(192);
for (let q = 0; q < 3; q++) for (let i = 0; i < 64; i++) {
  const g = Math.min(3, Math.floor((i * 4) / 63)), t = i * 4 - g * 63, a = ENAMEL[q * 5 + g], b = ENAMEL[q * 5 + g + 1];
  const m = (s) => Math.floor((((a >> s) & 255) * (63 - t) + ((b >> s) & 255) * t) / 63);
  LUT[q * 64 + i] = (m(16) << 16) | (m(8) << 8) | m(0);
}
// how much darker a colour lies where so much of it (the row) meets so much of the one that covers it
const COVER = new Uint8Array(1024);
for (let a = 0; a < 32; a++) for (let b = 0; b < 32; b++) {
  const q = Math.floor((b * 256) / Math.max(1, a + b));
  COVER[a * 32 + b] = Math.min(63, (q * q) >> 8);
}
const PART = Int32Array.from({ length: 17 }, (_, n) => (n ? Math.floor(4096 / n) : 0));

function newState() {
  return {
    A: new Int16Array(N), B: new Int16Array(N), C: new Int16Array(N), up: new Int32Array(NX * 3), mark: new Uint8Array(N), far: new Int16Array(N), P: new Int32Array(N),
    MI: new Int16Array(W * H), MF: new Uint8Array(W * H), RX: new Int32Array(NX), k: new Int32Array(4), ph: new Uint32Array(3), share: new Int32Array(3),
    dir: 0, turn: 0, acc: 0, n: 0, run: 0, fold: 9999, next: 240, sx: 0, sy: 0, zx: 0, zy: 0, sq: 0, sz: 0, st: 999,
  };
}
const rnd = () => Math.floor(Math.random() * 4294967296) >>> 0;

// a little of colour q seeps in round a node, most in the middle, and takes hold by itself
function seep(s, cx, cy, q) {
  const { A, B, C } = s;
  for (let y = Math.max(0, cy - 4); y <= Math.min(NY - 1, cy + 4); y++) for (let x = Math.max(0, cx - 4); x <= Math.min(NX - 1, cx + 4); x++) {
    const g = 18 - (x - cx) * (x - cx) - (y - cy) * (y - cy), i = y * NX + x;
    if (g <= 0) continue;
    A[i] += (((q === 0 ? ONE : 0) - A[i]) * g) >> 9;
    B[i] += (((q === 1 ? ONE : 0) - B[i]) * g) >> 9;
    C[i] += (((q === 2 ? ONE : 0) - C[i]) * g) >> 9;
  }
}
// Something new: the colour that eats what lies there seeps in, and a second later, on one side of it, the one that eats that. Where the three meet a pair of hooks starts to wind.
function begin(s) {
  const h = rnd(), a = h >>> 16, e = s.dir ? 2 : 1, { share } = s;
  s.sx = 6 + (h & 255) % 22, s.sy = 8 + ((h >>> 8) & 255) % 50;
  s.zx = s.sx + ((sin(a + 16384) * 5 + 8192) >> 14), s.zy = s.sy + ((sin(a) * 5 + 8192) >> 14);
  let m = s.mark[s.sy * NX + s.sx] & 3;
  if (Math.min(share[0], share[1], share[2]) < 160) m = share[0] >= share[1] ? (share[0] >= share[2] ? 0 : 2) : share[1] >= share[2] ? 1 : 2; // the one that is winning
  s.sq = (m + e) % 3, s.sz = (s.sq + e) % 3, s.st = 0;
}

function step(s) {
  const k1 = (s.k[0] + 128) >> 8, k2 = (s.k[1] + 128) >> 8, { A, B, C, up, mark, far, RX, ph, share } = s;
  const D = 7 + ((k2 * (9 + (k2 >> 5))) >> 9); // how far a colour seeps in a tick, Q10
  s.n++;
  for (let i = 0; i < 3; i++) ph[i] += DRIFT[i];
  for (let x = 0; x < NX; x++) RX[x] = sin((ph[0] >>> 16) + x * 1500) >> 8, up[x] = A[x], up[NX + x] = B[x], up[2 * NX + x] = C[x];
  s.run += s.dir ? -280 : 280;
  const come = k1 < -8 ? (-8 - k1) * 10 : k1 > 8 ? (k1 - 8) * 3 : 0; // how far the order has come
  const older = s.n & 3 ? 0 : 4, back = s.dir;
  let na = 0, nb = 0, nc = 0;
  for (let y = 0, i = 0; y < NY; y++) {
    const ry = sin((ph[1] >>> 16) + y * 900), dn = y < NY - 1 ? NX : 0, sway = (y * 32) + (sin((ph[2] >>> 16) + y * 700) >> 7), rise = come - 2112 + y * 32;
    let la = A[i], lb = B[i], lc = C[i];
    for (let x = 0; x < NX; x++, i++) {
      const a = A[i], b = B[i], c = C[i], r = PACE + ((RX[x] * ry) >> 17), o = x < NX - 1 ? 1 : 0;
      const slope = (x * 2 < 33 ? 33 - x * 2 : x * 2 - 33) * 11;
      const ea = back ? c : b, eb = back ? a : c, ec = back ? b : a, all = a + b + c; // who eats each
      let u = a + ((((a * (ONE - a - 3 * ea - ((all - a - ea) >> 3))) >> 14) * r + D * (la + A[i + o] + up[x] + A[i + dn] - 4 * a) + 512) >> 10);
      let v = b + ((((b * (ONE - b - 3 * eb - ((all - b - eb) >> 3))) >> 14) * r + D * (lb + B[i + o] + up[NX + x] + B[i + dn] - 4 * b) + 512) >> 10);
      let w = c + ((((c * (ONE - c - 3 * ec - ((all - c - ec) >> 3))) >> 14) * r + D * (lc + C[i + o] + up[2 * NX + x] + C[i + dn] - 4 * c) + 512) >> 10);
      up[x] = la = a, up[NX + x] = lb = b, up[2 * NX + x] = lc = c;
      u = clip(u < THIN ? u - 6 : u, 0, ONE), v = clip(v < THIN ? v - 6 : v, 0, ONE), w = clip(w < THIN ? w - 6 : w, 0, ONE);
      if (come) {
        const g = Math.min(HOLD, (k1 > 0 ? come - (far[i] >> 1) : rise) >> 3);
        if (g > 0) {
          const t = (((s.run - (k1 > 0 ? far[i] : sway + slope) * 85) >> 6) % 768 + 768) % 768 >> 8; // whose turn it is
          u += (((t === 0 ? ONE : 0) - u) * g) >> 9, v += (((t === 1 ? ONE : 0) - v) * g) >> 9, w += (((t === 2 ? ONE : 0) - w) * g) >> 9;
        }
      }
      A[i] = u, B[i] = v, C[i] = w;
      const m = u >= v ? (u >= w ? 0 : 2) : v >= w ? 1 : 2, was = mark[i];
      if ((was & 3) !== m) mark[i] = m;
      else if (was < 252) mark[i] = was + older;
      if (m === 0) na++;
      else if (m === 1) nb++;
      else nc++;
    }
  }
  share[0] = na, share[1] = nb, share[2] = nc;
  if (s.st < 130) {
    if (s.st < 60) seep(s, s.sx, s.sy, s.sq);
    if (s.st >= 50) seep(s, s.zx, s.zy, s.sz);
    s.st++;
  }
  if (--s.next <= 0 || (s.st >= 130 && Math.min(na, nb, nc) < 160)) begin(s), s.next = 420 + (rnd() & 511);
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  const tick = () => {
    for (let i = 0; i < 4; i++) s.k[i] += (want[i] - s.k[i]) >> 2;
    if (s.turn < s.dir * 16) s.turn++;
    if (s.turn > s.dir * 16) s.turn--;
    step(s);
  };
  if (first) {
    for (let i = 0; i < 4; i++) s.k[i] = want[i];
    for (let i = 0; i < 3; i++) s.ph[i] = rnd();
    for (let y = 0, i = 0; y < NY; y++) for (let x = 0; x < NX; x++, i++) s.far[i] = root(((2 * x - 33) * (2 * x - 33) + (2 * y - 65) * (2 * y - 65)) * 256);
    // thirty blots to begin with, and ten seconds of it before anyone looks
    for (let n = 0; n < 30; n++) {
      const h = rnd(), cx = (h & 255) % NX, cy = ((h >>> 8) & 255) % NY, c = n % 3;
      for (let y = Math.max(0, cy - 6); y <= Math.min(NY - 1, cy + 6); y++) for (let x = Math.max(0, cx - 6); x <= Math.min(NX - 1, cx + 6); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > 40) continue;
        const i = y * NX + x;
        s.A[i] = c === 0 ? ONE : 0, s.B[i] = c === 1 ? ONE : 0, s.C[i] = c === 2 ? ONE : 0;
      }
    }
    for (let i = 0; i < 600; i++) tick();
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.dir ^= 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, tick();
}

// where each LED looks: the node above and to the left of it, and how far past that, in quarters
function maps(s, k4) {
  s.fold = k4;
  const deep = k4 < -20 ? -20 - k4 : k4 > 20 ? k4 - 20 : 0; // to 236
  const h = 1024 - Math.floor((deep * 768) / 236), zoom = 256 + ((deep * 5) >> 3); // half a tile, in 16ths of an LED
  const n = Math.min(3, (deep * 4) >> 8), co = COS[n], si = SINE[n];
  const tri = (a) => {
    const m = ((a % (2 * h)) + 2 * h) % (2 * h);
    return m > h ? 2 * h - m : m;
  };
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    let X = x * 16 + 8, Y = y * 16 + 8;
    if (deep && k4 < 0) {
      let u = tri(X - 512 + (h >> 1)), v = tri(Y - 1024 + (h >> 1));
      const off = (h - 256) >> 1; // and each tile is folded once more, across its corner
      if (v - u > off) {
        const q = v - off;
        v = u + off, u = q;
      }
      X = 512 + (((u - (h >> 1)) * zoom) >> 8), Y = 1024 + (((v - (h >> 1)) * zoom) >> 8);
    } else if (deep) {
      let a = X < 512 ? 512 - X : X - 512, b = Y - 1024; // across and along the first mirror
      for (let i = 0; i < 5; i++) {
        const d = (a * co - b * si) >> 13;
        if (d > 0) a -= (d * co) >> 14, b += (d * si) >> 14;
        if (a < 0) a = -a;
      }
      X = 80 + deep * 3 + ((a * 5) >> 2), Y = 324 + deep * 3 + b;
    }
    X = clip((X >> 3) + 2, 0, 131), Y = clip((Y >> 3) + 2, 0, 259); // quarters of a node
    s.MI[p] = (Y >> 2) * NX + (X >> 2), s.MF[p] = (Y & 3) * 4 + (X & 3);
  }
}
// q of 32 parts of the colour b in the colour a
const mixed = (a, b, q) => {
  const rb = ((a & 0xff00ff) * (32 - q) + (b & 0xff00ff) * q) >>> 5, g = ((a & 0xff00) * (32 - q) + (b & 0xff00) * q) >>> 5;
  return (rb & 0xff00ff) | (g & 0xff00);
};

export function draw(display, params) {
  const s = params.st, { A, B, C, P, MI, MF, mark, turn } = s, k3 = (s.k[2] + 128) >> 8, k4 = (s.k[3] + 128) >> 8;
  if (k4 !== s.fold) maps(s, k4);
  for (let i = 0; i < N; i++) P[i] = ((A[i] * 63) >> 14) | (((B[i] * 63) >> 14) << 10) | (((C[i] * 63) >> 14) << 20); // three colours in one number
  // what age does to a colour, by quarters of a second: it dulls a little, burns out, or is laid down in stripes
  const AGED = s.AGED || (s.AGED = new Int32Array(64)), brief = k3 < -12 ? -12 - k3 : 0, stripe = k3 > 12 ? k3 - 12 : 0;
  for (let i = 0; i < 64; i++) {
    let d = (i * 15) >> 6;
    if (brief) d += Math.max(0, ((i * 4 - 250 + brief) * brief) >> 8);
    if (stripe && (i * 4) % 36 >= 18) d += (stripe * 34) >> 8;
    AGED[i] = FACE - Math.min(d, 63);
  }
  const lie = (own, over, under, face) => clip(face - COVER[(own >> 5) * 32 + (over >> 5)] + (under >> 5), 0, 63);
  for (let p = 0; p < W * H; p++) {
    const i = MI[p], fx = MF[p] & 3, fy = MF[p] >> 2, w0 = (4 - fx) * (4 - fy), w1 = fx * (4 - fy), w2 = (4 - fx) * fy, w3 = fx * fy;
    const all = P[i] * w0 + P[i + 1] * w1 + P[i + NX] * w2 + P[i + NX + 1] * w3;
    const a = all & 1023, b = (all >> 10) & 1023, c = all >> 20;
    // the colour of the LED, the one that eats it, and the one it eats
    let m = 0, own = a, f = b, g = c;
    if (b > a && b >= c) m = 1, own = b, f = c, g = a;
    else if (c > a && c > b) m = 2, own = c, f = a, g = b;
    const over = (f * (16 - turn) + g * turn) >> 4, under = f + g - over;
    let sum = 0, ws = 0;
    for (let j = 0; j < 4; j++) {
      const q = mark[i + (j & 1) + (j >> 1) * NX], w = j === 0 ? w0 : j === 1 ? w1 : j === 2 ? w2 : w3;
      if ((q & 3) === m) sum += (q >> 2) * w, ws += w;
    }
    let q = LUT[m * 64 + lie(own, over, under, AGED[(sum * PART[ws]) >> 12])];
    const next = f > g ? f : g, lead = own - next;
    if (lead < EDGE) {
      // the next colour's own light here: the one that eats this one is at its front, the one it eats is about to go under
      const z = (m + (f > g ? 1 : 2)) % 3, rest = f + g - next, front = f > g ? 16 - turn : turn;
      const o = (rest * front + own * (16 - front)) >> 4;
      q = mixed(LUT[z * 64 + lie(next, o, own + rest - o, FACE)], q, 16 + ((lead * 16) / EDGE | 0));
    }
    if (q) display.setPixel(p & 63, p >> 6, q >> 16, (q >> 8) & 255, q & 255);
  }
}
