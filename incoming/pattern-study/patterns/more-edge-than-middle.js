// ===== Patternflow pattern =====
// Title:   More Edge Than Middle
// Family:  flatworm
// Idea:    A sea flatworm grows more edge than its middle has room for, so it can never lie flat, and it swims by running that spare edge down both its sides from head to tail as one ruffle after another, showing its painted back and its pale belly by turns.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 662
// Round:   662
// ===============================
// @matrix 64x128
// @knobs Frill=-1..1, Worms=1..5, Stroke=-1..1, Pleats=-1..1
//
// Knob 1: Frill. How much more edge there is than middle. At -1 a leaf that barely ripples; at 1 so
// much of it that every ruffle curls right over and shows what is under it.
// Knob 2: Worms. How many swim: one that fills the water at 1, five small ones at 5.
// Knob 3: Stroke. How the two sides keep time. At -1 they beat together and the whole animal bucks
// like a butterfly swimmer; at 1 one side is up where the other is down, and it screws through the water.
// Knob 4: Pleats. How many ruffles run down a side at once: at -1 one long wing beat, at 1 a lace hem.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const ND = 7; // places for worms: five, and two on their way out
const NR = 49, NC = 15; // ribs down the largest body and points along a rib, edge to edge
const NT = 9; // coats
const NM = 40; // specks adrift in the water

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int16Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = tdiv(16384 * (q >> 4), (5242880 - q) >> 6);
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[(a >> 4) & 4095]; // angles are 65536 to the turn
const cs = (a) => SIN[((a >> 4) + 1024) & 4095];

// how wide a body is from head to tail, 256ths of its widest, by 64ths of its length
const GIRTH = new Int16Array(66);
for (let i = 0; i <= 64; i++) {
  const q = i < 22 ? 22 - i : 0, r = i > 34 ? i - 34 : 0;
  GIRTH[i] = 256 - tdiv(q * q * q * 128, 10648) - tdiv(r * r * 236, 900);
}
GIRTH[65] = GIRTH[64];

// by how many swim: how long a body is and how wide to one side, LEDs Q8, and ribs and points to a side
const LONG = [23600, 20400, 16800, 14400, 12600];
const WIDE = [6900, 5500, 4500, 3800, 3300];
const RIBS = [13, 9, 9, 8, 7]; // and a few more for every ruffle
const SIDE = [6, 5, 4, 4, 3];
const ROOM = [16, 11, 7, 5, 4]; // and how much of the water it takes up, of 33

// the coats: back, back lit, mark, rim, inside the rim, belly, belly rim, spare
const COATS = [
  [0x9c0c22, 0xd82a30, 0xf08a60, 0xfff4e4, 0xf0648c, 0xf08478, 0xfff0e0, 0x600818], // the Spanish dancer
  [0x2a48c8, 0x4a86f0, 0xff8a1c, 0x3a1470, 0xd8e6ff, 0x9cbcf4, 0x5a30a0, 0xfff2d8], // blue, an orange line down it
  [0x181026, 0x30204a, 0xf4e040, 0xff7a10, 0xffc030, 0x8a62b0, 0xff9a40, 0x0c0818], // black and yellow
  [0xb01448, 0xe03468, 0xffe8f0, 0x5a18a8, 0xb890f0, 0xf0a0c0, 0x7a40c8, 0x700c30], // crimson with white dots
  [0x2c0e30, 0x5a1c54, 0x8a3070, 0xa01840, 0xff8a24, 0xb070a8, 0xff70a8, 0xff70a8], // velvet, three rims
  [0xe8d8b0, 0xfff4d8, 0x20140c, 0xf07818, 0x20140c, 0xffe8c8, 0xf09038, 0xf09028], // tiger
  [0x0c7c84, 0x20b8ac, 0xf8e048, 0xffe030, 0x083848, 0x8ce0cc, 0xffe868, 0x083848], // sea green with yellow dots
  [0x3a1430, 0x62204c, 0xf088a8, 0xf4c8d0, 0x201020, 0xd89cb0, 0xffe0e4, 0xfff0e8], // the Persian carpet
  [0xe89a10, 0xffc830, 0xfff0c0, 0x7a1cb0, 0xf4f0ff, 0xffdc90, 0x9a48d0, 0xb03c10], // gold with a purple hem
];

// value noise for the blotches, 0..255
const hash = (x, y) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) & 255;
};
function noise(x, y) {
  const i = x >> 4, j = y >> 4, f = x & 15, g = y & 15;
  const a = hash(i, j) * (16 - f) + hash(i + 1, j) * f, b = hash(i, j + 1) * (16 - f) + hash(i + 1, j + 1) * f;
  return (a * (16 - g) + b * g) >> 8;
}
// Which of a coat's colours lies u 128ths down the body and v 32nds out from the middle.
function dye(c, u, v) {
  const a = 31 - v, n = noise(u * 3 + c * 97, v * 3 + c * 41);
  // dots in staggered rows
  const dot = (su, sv, r2) => {
    const j = tdiv(v, sv), x = (u + (j & 1 ? su >> 1 : 0)) % su, dx = x * 2 - su + 1, dy = (v % sv) * 2 - sv + 1;
    return dx * dx + dy * dy < r2 * 4;
  };
  if (c === 0) return a < 3 ? 3 : a < 6 ? 4 : n > 158 ? 2 : n > 110 ? 1 : 0;
  if (c === 1) return a < 3 ? 3 : a < 5 ? 4 : v < 3 ? 2 : v < 5 ? 7 : n > 120 ? 1 : 0;
  if (c === 2) return a < 5 ? 3 : a < 7 ? 4 : ((v * 3 + (SIN[(u * 97) & 4095] >> 10) + (n >> 4) + 4) >> 4) & 1 ? 2 : n > 120 ? 1 : 0;
  if (c === 3) return a < 3 ? 3 : a < 6 ? 4 : dot(10, 8, 6) ? 2 : n > 120 ? 1 : 0;
  if (c === 4) return a < 3 ? 3 : a < 6 ? 7 : a < 9 ? 4 : v < 2 ? 2 : n > 128 ? 1 : 0;
  if (c === 5) {
    const w = (u + (SIN[(v * 260 + 300) & 4095] >> 12) + (n >> 5)) % 13;
    return a < 3 ? 3 : v > 9 && w < 5 ? 2 : v < 7 && n > 118 ? 7 : n > 130 ? 1 : 0;
  }
  if (c === 6) return a < 3 ? 3 : a < 5 ? 4 : dot(14, 11, 10) ? 2 : dot(14, 11, 22) ? 7 : n > 126 ? 1 : 0;
  if (c === 7) return a < 2 ? 3 : a < 5 ? 4 : v < 2 ? 2 : (u + (v >> 1)) % 12 < 4 && v > 4 ? 2 : n > 126 ? 1 : 0;
  return a < 4 ? 3 : a < 6 ? 4 : v < 2 ? 7 : n > 170 ? 2 : n > 118 ? 1 : 0;
}
const TEX = new Uint8Array(NT * 4096);
for (let c = 0; c < NT; c++) for (let u = 0; u < 128; u++) for (let v = 0; v < 32; v++) TEX[c * 4096 + u * 32 + v] = dye(c, u, v);

// how much of the light a slope of q in 32 keeps, 256ths: 1 over the square root of 1 + slope squared
const LEAN = new Uint16Array(256);
for (let q = 0, r = 0; q < 256; q++) {
  while ((r + 1) * (r + 1) <= (1024 + q * q) * 64) r++;
  LEAN[q] = tdiv(65536, r);
}

// how bright a back and a belly are by how far they face the light, -256 to 256 in eights
const BACK = new Uint8Array(65), BELLY = new Uint8Array(65);
for (let i = 0; i <= 64; i++) {
  const d = i - 32; // -32..32
  BACK[i] = clip(9 + (d > 0 ? tdiv(d * 5, 4) : d >> 2) + (d > 26 ? (d - 26) * 3 : 0), 3, 63);
  BELLY[64 - i] = 16 + (d > 0 ? d : iabs(d) >> 1);
}

// the water, dark below to lit above
const SEA = [0x00081c, 0x001236, 0x002458, 0x00447e, 0x0070a4, 0x0aa4c4, 0x5cd8e0];
const WATER = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  const j = tdiv(i * 6, 256), f = i * 6 - j * 256, a = SEA[j], b = SEA[j + 1];
  let v = 0;
  for (let s = 16; s >= 0; s -= 8) v |= (((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * f >> 8)) << s;
  WATER[i] = v;
}

const rnd = (s, n) => {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return ((s.rs >>> 16) * n) >>> 16;
};

const newWorm = () => ({
  on: 0, out: 0, x: 0, y: 0, a: 0, av: 0, // where its middle is, LEDs Q12, which way it swims, and how fast that turns, Q4
  tx: 0, ty: 0, tl: 0, // where it is bound and for how long
  ph: 0, g: 256, rest: 0, next: 0, // its beat, how hard it beats, how long it glides, and till it glides again
  roll: 0, rv: 0, loop: 0, whole: 0, flip: 1, // how far it leans over, how far through a somersault it is, half or whole, and which way it bucks
  sw: 0, coat: 0, deep: 0, sz: 256, life: 0, lv: 0, // a slow sway, its coat, how deep it swims, its size
  RAMP: new Uint32Array(16 * 64),
});
const newState = () => ({
  init: 0, acc: 0, rs: 1, t: 0, k1: 0, k2: 512, k3: 0, k4: 15, f: 0, came: 0,
  WORN: new Int32Array(NT).fill(-99), // which of all that came last wore a coat
  D: [0, 1, 2, 3, 4, 5, 6].map(newWorm),
  M: Array.from({ length: NM }, () => ({ x: 0, y: 0, vx: 0, vy: 0, h: 0 })), // the specks, LEDs Q12
  X: new Int16Array(NR * NC), Y: new Int16Array(NR * NC), Z: new Int16Array(NR * NC), // a body's points from its nose, LEDs Q8
  HB: new Uint8Array(NR * NC), HF: new Uint8Array(NR * NC), // how bright its back and its belly are there
  CB: new Int32Array(N), // an LED: how near what covers it is << 16, whose it is << 10, which colour << 6, how lit
  LAST: new Uint32Array(N), // the frame before, 0 where it was water
  DEEP: new Uint8Array(N), // the water, a place in WATER
  B: new Int32Array(W + 64),
});

const mix = (a, b, k) => {
  let v = 0;
  for (let s = 16; s >= 0; s -= 8) v |= (((a >> s) & 255) + (((((b >> s) & 255) - ((a >> s) & 255)) * k) >> 8)) << s;
  return v;
};
// the specks, from hardly there to a pale crumb
const SPECK = new Uint32Array(64);
for (let i = 0; i < 64; i++) SPECK[i] = mix(0x0a4c84, 0xd8f4e8, i * 3);

// A worm's colours from shade to full light, seen through the water it swims in: eight for its back, and after them
// its belly under each of those, where a mark shows through.
const THROUGH = [0, 16, 80, 0, 0, 0, 0, 56];
function dress(d) {
  const C = COATS[d.coat], far = d.deep * 22;
  for (let m = 0; m < 16; m++) {
    const c = m < 8 ? C[m] : m === 11 ? C[6] : mix(C[5], C[m - 8], THROUGH[m - 8]);
    const lit = mix(c, 0xfffaf0, 40 + (((c >> 16) + ((c >> 8) & 255)) >> 2)); // a dark skin shines less
    for (let i = 0; i < 64; i++) {
      const v = i < 40 ? mix(0x04102c, c, 40 + tdiv(i * 216, 40)) : mix(c, lit, (i - 40) * 10);
      d.RAMP[m * 64 + i] = mix(v, 0x00507c, far);
    }
  }
}

// sends a worm in, or sets it down in the picture when the piece begins
function enter(s, d, here) {
  const n = (s.k2 + 128) >> 8;
  d.on = 1;
  d.out = 0;
  d.lv = n - 1;
  // a coat nobody is wearing, nor the last six that came
  s.came++;
  for (let q = 0; q < 24; q++) {
    d.coat = rnd(s, NT);
    let same = q < 16 && s.came - s.WORN[d.coat] < 7;
    for (const e of s.D) if (e !== d && e.on && e.coat === d.coat) same = true;
    if (!same) break;
  }
  s.WORN[d.coat] = s.came;
  // a depth nobody is swimming at
  let used = 0;
  for (const e of s.D) if (e !== d && e.on) used |= 1 << e.deep;
  d.deep = 0;
  while ((used >> d.deep) & 1) d.deep++;
  d.sz = 266 - d.deep * 12 - rnd(s, 40);
  const from = rnd(s, d.lv < 2 ? 3 : 4), half = LONG[d.lv] >> 1; // which side it comes in from: below, above, left or right
  if (here) {
    d.x = (n < 2 ? 32 : (here & 1 ? 18 : 38) + rnd(s, 8)) << 12;
    d.y = (20 + tdiv((here * 2 - 1) * 44, n) + rnd(s, 8)) << 12;
    d.a = 49152 + rnd(s, 12000) - 6000 + (here & 1) * 32768;
  } else if (from < 3) {
    const up = from !== 1;
    d.x = (10 + rnd(s, 44)) << 12;
    d.y = up ? (H << 12) + (half << 4) + 24576 : -(half << 4) - 24576;
    d.a = up ? 49152 : 16384;
  } else {
    const r = rnd(s, 2);
    d.x = r ? (W << 12) + (half << 4) + 24576 : -(half << 4) - 24576;
    d.y = (24 + rnd(s, 80)) << 12;
    d.a = r ? 32768 : 0;
  }
  d.a &= 65535;
  d.av = 0;
  d.tl = 0;
  d.ph = rnd(s, 65536);
  d.g = 256;
  d.rest = 0;
  d.next = 240 + rnd(s, 500);
  d.roll = rnd(s, 12000) - 6000;
  d.rv = 0;
  d.loop = 0;
  d.whole = 0;
  d.flip = 1;
  d.sw = rnd(s, 65536);
  d.life = 800 + rnd(s, 700);
  dress(d);
}

const near = (a) => (((a + 32768) & 65535) - 32768); // a turn, the short way round

// how far over a place u down a body is, 65536 to the turn: a somersault runs down it from the head
function over(d, u) {
  if (!d.loop) return 0;
  const v = 16384 - cs(clip(d.loop - (u >> 1), 0, 65536) >> 1);
  return d.whole ? v * 2 : v;
}

function swim(s, d) {
  const half = (LONG[d.lv] >> 1) << 4;
  // where to next
  if (--d.tl <= 0) {
    let best = -1;
    d.ty = (d.y < H << 11 ? 92 : 12) + rnd(s, 24);
    for (let q = 0; q < 4; q++) {
      const x = 12 + rnd(s, 40);
      let v = 99;
      for (const e of s.D) if (e !== d && e.on) v = Math.min(v, iabs(x - e.tx));
      if (v > best) {
        best = v;
        d.tx = x;
      }
    }
    d.tl = 260 + rnd(s, 200);
    if (d.out) {
      // off by the nearer end
      d.ty = d.y < H << 11 ? -300 : H + 300;
      d.tl = 9999;
    }
  }
  if (!d.out && --d.life <= 0) {
    d.out = 1;
    d.tl = 0;
  }
  const ex = d.tx - (d.x >> 12), ey = d.ty - (d.y >> 12);
  // which side of its nose that is, and how far
  const side = ey * cs(d.a) - ex * sn(d.a), fore = ex * cs(d.a) + ey * sn(d.a);
  const to = d.loop ? 0 : fore > 0 && iabs(side) < fore >> 1 ? tdiv(iabs(side), (fore >> 10) + 1) >> 3 : 64, want = side > 0 ? to : -to;
  // There is no room to turn round in. What lies behind it, it reaches by going head over tail.
  if (fore < 0 && iabs(side) < -fore && !d.loop) {
    d.loop = 1;
    d.whole = 0;
  }
  d.av += (want * 34 - d.av) >> 5;
  d.a = (d.a + (d.av >> 4)) & 65535;
  // it beats, and now and then it lets go, spreads out and sinks
  if (d.rest > 0) {
    d.rest--;
    d.g += (40 - d.g) >> 5;
    d.y += 260;
    if (d.rest === 0) d.g = 400;
  } else {
    d.g += d.g > 256 ? -1 : (287 - d.g) >> 5;
    if (--d.next <= 0) {
      if (rnd(s, 5) < 2 && !d.loop) d.loop = d.whole = 1;
      else d.rest = 70 + rnd(s, 80);
      d.next = 380 + rnd(s, 700);
    }
  }
  // how much of its middle's way goes along the panel while it turns over
  let along = 16384;
  if (d.loop) {
    along = cs(over(d, 32768));
    d.loop += d.whole ? 400 : 560;
    if (d.loop > 98304) {
      d.loop = 0;
      if (!d.whole) {
        // head over tail and on its back is the same as the other way round and rolled over
        d.a ^= 32768;
        d.roll ^= 32768;
        d.flip = -d.flip;
      }
    }
  }
  if (!d.out && d.life < 5000) {
    // it is loath to leave
    const x = d.x >> 12, y = d.y >> 12;
    d.x += (x < 20 ? 20 - x : x > 44 ? 44 - x : 0) << 6;
    d.y += (y < 34 ? 34 - y : y > 94 ? 94 - y : 0) << 6;
  }
  const v = ((((400 + d.lv * 20) * d.g) >> 8) * (100 - iabs(want))) >> 6;
  d.x += ((cs(d.a) * v >> 13) * (along >> 4)) >> 10;
  d.y += ((sn(d.a) * v >> 13) * (along >> 4)) >> 10;
  d.ph = (d.ph + (((800 + d.lv * 80) * d.g) >> 8)) & 0xffffff;
  d.sw = (d.sw + 97 + d.deep * 9) & 0xffffff;
  // it leans into its turns and sways, and with its sides out of step it goes on turning over
  const lean = ((sn(d.sw) * 7000) >> 14) + ((sn((d.sw * 5) >> 1) * 2600) >> 14) + d.av * 2;
  if (s.k3 > 96) d.rv += (((s.k3 - 96) * 3) - d.rv) >> 5;
  else d.rv += ((near(lean - d.roll) >> 6) - d.rv) >> 3;
  d.roll = (d.roll + d.rv) & 65535;
  // gone
  if (d.out) {
    const x = d.x, y = d.y, m = half + 40960;
    if (x < -m || x > (W << 12) + m || y < -m || y > (H << 12) + m) d.on = 0;
  }
}

// the water: light from above, in shafts that wander. It changes slowly, so every other tick does sixteen rows
function water(s, y0) {
  const { B, DEEP } = s, t = s.t;
  for (let i = 0; i < W + 64; i++) {
    const a = sn(i * 900 + t * 21) + sn(i * 1493 - t * 13 + 20000), b = sn(i * 577 - t * 9 + 7000);
    B[i] = a > 0 && b > 0 ? ((a >> 7) * (b >> 7)) >> 7 : 0; // 0..255
  }
  // clouds go over
  const cloud = 146 + ((sn(t * 11) * 22 + sn(t * 29 + 9000) * 12) >> 14);
  for (let y = y0; y < y0 + 16; y++) {
    const g = cloud - y + ((y * y) >> 9), f = H - y, sl = (y * 100) >> 8;
    for (let x = 0, p = y * W; x < W; x++, p++) DEEP[p] = clip(g + ((B[x + sl] * f) >> 8), 0, 255);
  }
}

// The specks sink, and a worm that swims by leaves them going the other way. Every other tick.
function drift(s) {
  for (const m of s.M) {
    m.vx -= m.vx >> 4;
    m.vy += (60 + m.h * 4 - m.vy) >> 4;
    m.x = (m.x + m.vx) & 0x3ffff;
    m.y += m.vy;
    if (m.y & ~0x7ffff) {
      // out at the bottom and in at the top, somewhere else
      m.y &= 0x7ffff;
      m.x = rnd(s, W) << 12;
    }
  }
  for (const d of s.D)
    if (d.on) {
      const px = (cs(d.a) * d.g) >> 15, py = (sn(d.a) * d.g) >> 15;
      for (const m of s.M) {
        const dx = (m.x - d.x) >> 12, dy = (m.y - d.y) >> 12;
        if (iabs(dx) + iabs(dy) < 30) {
          m.vx -= px;
          m.vy -= py;
        }
      }
    }
}

function tick(s) {
  s.t = (s.t + 1) >>> 0;
  if (s.t & 1) water(s, ((s.t >> 1) & 7) * 16);
  else drift(s);
  const n = (s.k2 + 128) >> 8;
  let in_ = 0, room = 33 - ROOM[n - 1];
  for (const d of s.D)
    if (d.on) {
      room -= ROOM[d.lv];
      // one far too big or too small for the company makes way
      if (!d.out && iabs(d.lv - n + 1) > 1) {
        d.out = 1;
        d.tl = 0;
      }
      if (!d.out) in_++;
    }
  if (in_ < n) {
    if (room >= 0)
      for (const d of s.D)
        if (!d.on) {
          enter(s, d, 0);
          break;
        }
  } else if (in_ > n)
    for (const d of s.D)
      if (d.on && !d.out) {
        d.out = 1;
        d.tl = 0;
        break;
      }
  for (const d of s.D) if (d.on) swim(s, d);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 256, 1280);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.init = 1;
    const n = (s.k2 + 128) >> 8;
    for (let i = 0; i < n; i++) enter(s, s.D[i], i + 1);
    for (let y = 0; y < H; y += 16) water(s, y);
    for (const m of s.M) {
      m.x = rnd(s, W) << 12;
      m.y = rnd(s, H) << 12;
      m.h = rnd(s, 64);
    }
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// 1 / n, Q16
const PER = new Int32Array(24);
for (let i = 1; i < 24; i++) PER[i] = tdiv(65536, i);

// lays out a body's points and how each faces the light, and returns how many ribs it took
function build(s, d) {
  const { X, Y, Z, HB, HF } = s;
  const lv = d.lv, nv = SIDE[lv];
  const kf = s.k1 + 256, kp = s.k4 + 256; // 0..512
  const len = (LONG[lv] * d.sz) >> 8, wide = (((((WIDE[lv] * d.sz) >> 8) * (1105 - ((kf * 5) >> 4))) >> 10) * (940 + ((kp * 5) >> 4))) >> 10;
  const g = d.g > 256 ? 256 : d.g;
  const frill = ((((3400 + kf * 54) * (90 + ((g * 166) >> 8))) >> 8) * (kp < 271 ? 3182 - kp * 4 : 2640 - kp * 2)) >> 11; // how far the edge curls, 65536 to the turn
  const waves = ((78000 + kp * 256 + ((kp * kp * 3) >> 2)) * (16 - lv)) >> 4; // ruffles down a side, Q16, fewer on a small one
  const nu = RIBS[lv] + ((waves * (20 - lv)) >> 18);
  const reach = Math.min(frill, 30000) >> 4; // and how far it slides along the body
  const flat = 8 + ((kp * (180 - (kf >> 2))) >> 9); // how much of the half width from the middle stays flat, 256ths
  const lag = 32768 * (s.k3 + 256) >> 9; // how far one side is behind the other
  const buck = 900 + (s.k3 < 0 ? 2300 - s.k3 * 30 : tdiv((256 - s.k3) * 2300, 256)); // how far the whole body bucks
  const bend = clip(d.av * 7, -16000, 16000);
  const seg = tdiv(len, nu), ear = (nv + 1) >> 1;
  // by how far out a point is: how much of the curl it has, in the middle of the step to it and at it, 256ths
  const E = [0], F = [0];
  for (let j = 1; j <= nv; j++) {
    const m = tdiv((j * 2 - 1) * 128, nv), q = tdiv(j * 256, nv);
    const e = m > flat ? tdiv((m - flat) * 256, 256 - flat) : 0, f = q > flat ? tdiv((q - flat) * 256, 256 - flat) : 0;
    E.push((e * e) >> 8);
    F.push((f * f) >> 8);
  }
  // each point's place on the rib before, how far out and how far up, and which way that rib leant
  const RB = new Array(NC).fill(0), QB = new Array(NC).fill(0), ks = tdiv(2097152, seg);
  let sx = 0, sy = 0, sz = 0, rb = 0;
  for (let i = 0; i <= nu; i++) {
    const u = tdiv(i * 65536, nu); // Q16 down the body
    const pu = ((u >> 8) * (waves >> 8)) & 0xffffff, ph = pu - d.ph;
    const an = d.a + ((bend * (32768 - u)) >> 16);
    const pt = over(d, u) + ((sn((u * 5 >> 2) - (d.ph >> 1)) * buck) >> 14) * d.flip;
    const ro = d.roll + ((sn(ph + 9000) * (s.k3 + 256) * 9) >> 14);
    const ca = cs(an), sa = sn(an), cp = cs(pt), sp = sn(pt), cr = cs(ro), sr = sn(ro);
    const Tx = (ca * cp) >> 14, Ty = (sa * cp) >> 14, Tz = sp;
    const Ax = (-sp * ca) >> 14, Ay = (-sp * sa) >> 14, Az = cp; // up out of a body that does not lean
    const Nx = (-sa * cr + Ax * sr) >> 14, Ny = (ca * cr + Ay * sr) >> 14, Nz = (Az * sr) >> 14;
    const Ux = (Ax * cr + sa * sr) >> 14, Uy = (Ay * cr - ca * sr) >> 14, Uz = (Az * cr) >> 14;
    const gi = u >> 10, gw = (wide * (GIRTH[gi] + (((GIRTH[gi + 1] - GIRTH[gi]) * ((u >> 2) & 255)) >> 8))) >> 8;
    // the light, from above and a little to the left, along each of the three, 256ths
    const Ln = (Nz * 179 - Nx * 90 - Ny * 159) >> 14, Lu = (Uz * 179 - Ux * 90 - Uy * 159) >> 14, Lt = (Tz * 179 - Tx * 90 - Ty * 159) >> 14;
    const turn = i ? ro - rb : 0;
    rb = ro;
    const row = i * NC + nv, st = (gw * PER[nv]) >> 16;
    const brow = i ? 0 : wide >> 3; // its nose is round
    X[row] = sx + ((Tx * brow) >> 14);
    Y[row] = sy + ((Ty * brow) >> 14);
    Z[row] = sz + ((Tz * brow) >> 14);
    HB[row] = BACK[clip((Lu + 256) >> 3, 0, 64)];
    HF[row] = BELLY[clip((Lu + 256) >> 3, 0, 64)];
    const tame = 110 + ((sn(u >> 1) * 146) >> 14); // less ruffle at the two ends
    for (let sd = -1; sd < 2; sd += 2) {
      const pp = ph + (sd < 0 ? lag : 0) + (sn((d.sw >> 1) + (u >> 1)) >> 3);
      const c = (((sn(pp) * frill) >> 14) * tame) >> 8, ax = ((((cs(pp) * reach) >> 14) * tame) >> 8) * gw >> 8;
      let r = 0, h = 0;
      for (let j = 1; j <= nv; j++) {
        const th = (c * E[j]) >> 7, co = cs(th), si = sn(th);
        r += co;
        h += si;
        const R = sd * ((r * st) >> 14), Q = (h * st) >> 14;
        let A = ((ax * F[j] * 5) >> 14) + tdiv(brow * (nv - j), nv);
        // two ears at the front, folds of the edge that it feels its way with
        if (i < 2 && j === ear) A += i ? wide >> 4 : wide >> 2;
        const p = row + sd * j;
        X[p] = sx + ((Nx * R + Ux * Q + Tx * A) >> 14);
        Y[p] = sy + ((Ny * R + Uy * Q + Ty * A) >> 14);
        Z[p] = sz + ((Nz * R + Uz * Q + Tz * A) >> 14);
        // how steeply it climbs from the rib before, in 32nds, and what that leaves of the light
        const o = nv + sd * j, dR = i ? R - RB[o] - ((((Q * turn) >> 14) * 25) >> 4) : 0, dQ = i ? Q - QB[o] + ((((R * turn) >> 14) * 25) >> 4) : 0;
        RB[o] = R;
        QB[o] = Q;
        const e = clip((((co * dQ - sd * si * dR) >> 14) * ks) >> 16, -255, 255), k = LEAN[iabs(e)];
        const l = clip(((((((co * Lu - sd * si * Ln) >> 14) * k) >> 8) + ((((Lt * k) >> 8) * e) >> 5)) + 256) >> 3, 0, 64);
        HB[p] = BACK[l];
        HF[p] = BELLY[l];
      }
    }
    sx -= (Tx * seg) >> 14;
    sy -= (Ty * seg) >> 14;
    sz -= (Tz * seg) >> 14;
  }
  return nu;
}

// Lays a body down as points close enough together that no LED between them is missed. The nearest at an LED stays.
function paint(s, d) {
  const { X, Y, Z, HB, HF, CB } = s;
  const nu = build(s, d), nv = SIDE[d.lv], T = d.coat * 4096;
  const base = ((6 - d.deep) * 2200 + 1100) * 65536 + s.D.indexOf(d) * 1024;
  // The middle rib goes to where the worm is, a quarter of an LED to one side in one frame and to the other in the next.
  const mid = (nu >> 1) * NC + nv, q = s.f & 1 ? 64 : -64;
  const ox = (d.x >> 4) - X[mid] - ((sn(d.a) * q) >> 14), oy = (d.y >> 4) - Y[mid] + ((cs(d.a) * q) >> 14), oz = Z[mid] * 4;
  const du = tdiv(32768, nu), dv = tdiv(8192, nv);
  for (let i = 0; i < nu; i++) {
    const u0 = tdiv(i * 32768, nu);
    let a = i * NC, b = a + NC, ax = X[b] - X[a], ay = Y[b] - Y[a];
    for (let j = 0; j < nv * 2; j++, a++, b++) {
      // two sides down the body, a and b, and two across it, c and e
      const bx = X[b + 1] - X[a + 1], by = Y[b + 1] - Y[a + 1], cx = X[a + 1] - X[a], cy = Y[a + 1] - Y[a], ex = X[b + 1] - X[b], ey = Y[b + 1] - Y[b];
      const x = X[a] + ox, y = Y[a] + oy, px = ax, py = ay;
      ax = bx;
      ay = by;
      if (x < -2048 || x > 18432 || y < -2048 || y > 34816) continue;
      const back = (px + bx) * (cy + ey) - (py + by) * (cx + ex) < 0;
      const ku = Math.min((Math.max(iabs(px) + iabs(py), iabs(bx) + iabs(by)) * 233 + 65280) >> 16, 20) || 1, kv = Math.min((Math.max(iabs(cx) + iabs(cy), iabs(ex) + iabs(ey)) * 233 + 65280) >> 16, 20) || 1;
      const ru = PER[ku], rv = PER[kv], G = back ? HB : HF;
      const h = G[a], ha = G[b] - h, hc = G[a + 1] - h, he = G[b + 1] - G[b];
      // steps down either side and across, then half of how the step across changes on the way down
      const dax = (px * ru) >> 16, day = (py * ru) >> 16, sx = (cx * rv) >> 16, sy = (cy * rv) >> 16;
      const tx = ((((bx - px) * ru) >> 16) * rv) >> 17, ty = ((((by - py) * ru) >> 16) * rv) >> 17;
      const dh = (ha * ru) >> 8, sh = (hc * rv) >> 8, th = ((((he - hc) * ru) >> 8) * rv) >> 17;
      const dA = ((day + ty) * 65536 + dax + tx) | 0, dS = (ty * 131072 + tx * 2) | 0;
      let A = ((y + ((day + sy + ty) >> 1)) * 65536 + x + ((dax + sx + tx) >> 1)) | 0, S = ((sy + ty) * 65536 + sx + tx) | 0;
      const vv = (dv * rv) >> 16, v0 = j < nv ? (nv - j) * dv - (vv >> 1) : (j - nv) * dv + (vv >> 1), vs = j < nv ? -vv : vv;
      let VA = (h * 256 + ((dh + sh + th) >> 1)) * 65536 + v0, VS = (sh + th) * 65536 + vs;
      const at = base + (back ? 0 : 512) + ((Z[a] + Z[b] + Z[a + 1] + Z[b + 1] - oz) >> 7) * 65536, us = (du * ru) >> 16;
      for (let k = 0, u = u0 + (us >> 1); k < ku; k++, u += us) {
        const R = T + (u >> 8) * 32;
        for (let m = 0, w = A, v = VA; m < kv; m++, w = (w + S) | 0, v += VS) {
          if (w & 0x8000c000) continue;
          const p = ((w >> 18) & 0x1fc0) | ((w >> 8) & 63), c = at + TEX[R + ((v >> 8) & 255)] * 64 + (v >> 24);
          if (c > CB[p]) CB[p] = c;
        }
        A = (A + dA) | 0;
        S = (S + dS) | 0;
        VA += (dh + th) * 65536;
        VS += th * 131072;
      }
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const { CB, LAST, DEEP, D } = s;
  // the first frame has none before it, and makes one
  for (let first = !s.f, go = true; go; first = false) {
    go = first;
    CB.fill(0);
    for (const m of s.M) CB[(m.y >> 12) * W + (m.x >> 12)] = 7168 + m.h;
    for (const d of D) if (d.on) paint(s, d);
    for (let y = 0, p = 0; y < H; y++)
      for (let x = 0; x < W; x++, p++) {
        const c = CB[p], w = WATER[DEEP[p]], l = LAST[p];
        let v = !c ? 0 : (c & 7168) < 7168 ? D[(c >> 10) & 7].RAMP[c & 1023] : SPECK[c & 63];
        // whatever swims nearer keeps the light off
        const n = p < 6 * W ? 0 : CB[p - 6 * W];
        if (c && n > c && (n ^ c) & 0x1c00) v = ((v >> 1) & 0x7f7f7f) + ((v >> 4) & 0x0f0f0f);
        LAST[p] = v;
        // half this frame and half the last, which stood half an LED to one side of it
        const a = v || w, b = l || w, o = (a & b) + (((a ^ b) >> 1) & 0x7f7f7f);
        if (!first) display.setPixel(x, y, o >> 16, (o >> 8) & 255, o & 255);
      }
    s.f = (s.f + 1) & 0xffff || 2;
  }
}
