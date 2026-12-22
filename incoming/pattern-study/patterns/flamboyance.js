// ===== Patternflow pattern =====
// Title:   Flamboyance
// Family:  flamingo
// Idea:    A flock of flamingos courts by copying: one bird stretches, bows or flashes its wings and the birds round it take the figure up a beat later, so waves of bending necks cross the flock, and where two birds end up face to face their necks close into a heart.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 651
// Round:   651
// ===============================
// @matrix 64x128
// @knobs Stretch=-1..1, Flock=0..4, Salute=-1..1, Pair=-1..1
//
// Knob 1: Stretch. What the necks do. At -1 they all go down, bowed to the water or curled up on the
// back; in the middle every figure of the dance takes its turn; at 1 they all stand straight up and
// flick their heads from side to side.
// Knob 2: Flock. How many birds: two or three filling the panel at 0, some ten in the middle, two
// dozen small ones at 4.
// Knob 3: Salute. How freely the wings open. At -1 never; in the middle a flash of crimson and black
// runs through the flock now and then; at 1 every bird stands with its wings spread.
// Knob 4: Pair. Who they dance with. At -1 nobody, the flock marches in file and turns as one; at 1
// every bird has a partner, and the necks of each two make a heart.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NJ = 9; // joints of a neck, the head last
const NB = 48; // most birds
const WADE = 17; // how far under its middle a bird meets the water
// by how many: rows, birds a row, LEDs between two of them Q8, how big a bird is Q8, the first row and the way to the next
const ROWS = [2, 3, 4, 5, 6];
const LINE = [4, 4, 6, 6, 8];
const GAP = [10240, 9728, 7168, 5632, 4480];
const SIZE = [404, 320, 244, 202, 156];
const TOPY = [70, 50, 40, 32, 25];
const STEP = [50, 39, 32, 25, 20];

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const isqrt = (v) => {
  let r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
};

// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(16384 * 4 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023];
const cs = (a) => SIN[(a + 256) & 1023];

// the figures: which way each length of neck goes, from the shoulders up, and then the head, in
// degrees from straight ahead, up is more
const FIG = [
  [70, 62, 38, 6, -30, -62, -84, -98, -140], // bowed to the water
  [62, 104, 138, 172, 216, 252, 262, 226, 196], // curled up on the back
  [44, 66, 74, 58, 24, -6, -20, -26, -30], // held out in front
  [24, 74, 116, 128, 104, 66, 16, -26, -52], // at rest, an S
  [60, 86, 98, 98, 84, 46, -12, -66, -100], // hooked over at the top
  [72, 88, 94, 92, 90, 88, 87, 86, -6], // straight up
  [116, 134, 131, 112, 80, 38, -12, -60, -76], // half a heart
  [140, 158, 146, 104, 52, 4, -44, -82, -104], // the same, bent low
];
const FA = FIG.map((f) => f.map((d) => tdiv(d * 1024, 360)));
const UP = 5, HEART = 6, LOW = 7;
// how hard each joint is pulled, and what holds it back, 16384ths
const PULL = [34, 36, 40, 44, 50, 56, 64, 74, 120];
const DRAG = PULL.map((k) => tdiv(isqrt(k << 14) * 27, 16));

// colours in shade, in plain light and in full light: eight birds, their wings, and the rest
const NP = 8;
const LV = [
  [164, 58, 76, 255, 150, 144, 255, 232, 220], // salmon
  [156, 48, 98, 255, 138, 176, 255, 226, 232], // rose
  [172, 60, 40, 255, 132, 96, 255, 218, 190], // coral
  [172, 100, 118, 255, 196, 196, 255, 248, 242], // blush
  [156, 26, 82, 255, 96, 142, 255, 200, 212], // hot pink
  [174, 78, 56, 255, 168, 128, 255, 236, 208], // apricot
  [118, 104, 130, 238, 222, 226, 255, 255, 250], // white
  [20, 8, 40, 66, 44, 96, 178, 150, 214], // the black one
  [130, 0, 30, 246, 62, 70, 255, 160, 146], // and the wings of each
  [118, 0, 60, 240, 44, 120, 255, 156, 190],
  [130, 6, 0, 244, 60, 26, 255, 156, 110],
  [140, 30, 56, 250, 122, 136, 255, 206, 200],
  [108, 0, 40, 226, 20, 74, 255, 128, 150],
  [130, 14, 10, 246, 92, 60, 255, 184, 140],
  [120, 70, 100, 250, 168, 180, 255, 226, 226],
  [12, 4, 26, 44, 26, 70, 130, 100, 170],
  [8, 4, 16, 56, 40, 100, 150, 130, 206], // 16 black
  [150, 90, 84, 255, 214, 188, 255, 248, 230], // 17 the bill
  [180, 130, 0, 255, 236, 120, 255, 255, 220], // 18 the eye
  [110, 0, 16, 238, 14, 44, 255, 96, 100], // 19 crimson
  [92, 10, 34, 206, 62, 84, 255, 140, 140], // 20 the legs
  [30, 110, 140, 150, 220, 240, 255, 255, 255], // 21 a ring in the water
];
const RAMP = new Int32Array(LV.length * 64); // 0xRRGGBB by colour and by shade
LV.forEach((K, m) => {
  for (let v = 0; v < 64; v++) {
    let rgb = 0;
    for (let c = 0; c < 3; c++) {
      const a = K[c], b = K[3 + c], d = K[6 + c];
      let q;
      if (v < 14) q = tdiv(a * (v + 6), 20);
      else if (v < 40) q = a + tdiv((b - a) * (v - 14), 26);
      else q = b + tdiv((d - b) * (v - 40), 23);
      rgb = (rgb << 8) | q;
    }
    RAMP[m * 64 + v] = rgb;
  }
});

// the water by turns: its own colour and what glints on it
const SEA = [
  [10, 112, 146, 40, 190, 236], // noon
  [14, 82, 170, 70, 170, 255],
  [62, 52, 150, 236, 140, 190], // dusk
  [22, 60, 132, 150, 160, 250],
  [6, 112, 112, 60, 226, 196],
];
const PINK = [236, 70, 110]; // a bird in the water
const WS = 2300; // ticks from one to the next
const LAP = WS * 5 * 256; // every turn of every sine and every water comes out even here, some thirteen hours on

// Pictures the birds are made of, four cells to the unit: a shade and one of four colours, and how far
// a cell lies inside the outline, 16ths of a cell, 128 on it.
const inside = (P, x, y) => {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
    if (yi > y !== yj > y) {
      const q = (xj - xi) * (y - yi) - (x - xi) * (yj - yi);
      if (yj > yi ? q > 0 : q < 0) c = !c;
    }
  }
  return c;
};
// the angle of a way, 0..1023, by halving
const angle = (x, y) => {
  let a = y < 0 ? 512 : 0;
  if (y < 0) {
    x = -x;
    y = -y;
  }
  let lo = 0;
  for (let b = 256; b; b >>= 1) if (cs(lo + b) * y - sn(lo + b) * x >= 0) lo += b;
  return (a + lo) & 1023;
};
function picture(w, h, x0, y0, look) {
  const C = new Uint8Array(w * h), E = new Uint8Array(w * h), I = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const v = look(i * 2 + 1 + x0 * 8, j * 2 + 1 + y0 * 8); // 8ths of a unit
      if (v >= 0) {
        I[j * w + i] = 1;
        C[j * w + i] = v;
      }
    }
  // outside, the colour of the nearest cell inside, for the edge
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const me = I[j * w + i];
      let best = 25, bc = C[j * w + i];
      for (let q = -4; q <= 4; q++)
        for (let p = -4; p <= 4; p++) {
          const y = j + q, x = i + p, d = p * p + q * q;
          if (d >= best || (x >= 0 && y >= 0 && x < w && y < h ? I[y * w + x] : 0) === me) continue;
          best = d;
          if (!me) bc = C[y * w + x];
        }
      const d = isqrt(best * 256) - 8;
      E[j * w + i] = me ? 128 + d : 128 - d;
      C[j * w + i] = bc;
    }
  return { w, h, x0, y0, C, E };
}
const M0 = 0, M1 = 64, M2 = 128, M3 = 192;
// whether a place lies in a limb from x0, y0 to x1, y1, so thick at either end
const seg = (u, v, x0, y0, x1, y1, r0, r1) => {
  const dx = x1 - x0, dy = y1 - y0, q = dx * dx + dy * dy;
  const t = clip((u - x0) * dx + (v - y0) * dy, 0, q);
  const ex = u - x0 - tdiv(dx * t, q), ey = v - y0 - tdiv(dy * t, q), r = r0 + tdiv((r1 - r0) * t, q);
  return ex * ex + ey * ey < r * r;
};
// a body with its wing folded, facing right
const BODY = [90, 6, 82, -18, 66, -38, 46, -50, 22, -56, -4, -54, -34, -46, -62, -30, -90, -8, -122, 12, -118, 18, -90, 24, -56, 34, -24, 46, 8, 52, 40, 50, 66, 38, 82, 22];
const bodyPic = picture(112, 64, -16, -8, (u, v) => {
  if (!inside(BODY, u, v)) return -1;
  let l = 36 - tdiv(v * 7, 16);
  const top = -56 + tdiv((u - 16) * (u - 16), 260);
  if (u < 44 && v > top + 12) {
    // the wing: rows of feathers, the long black ones showing at the back
    const low = 30 + tdiv((u + 20) * 10, 64);
    if (seg(u, v, -100, 15, -10, 36, 4, 9)) return M2 | ((u + v + 256) % 22 < 5 ? 44 : 16);
    if (v < low) {
      const r = v + tdiv(u, 3) + 256, row = r >> 4, f = (u + (row & 1) * 11 + 440) % 22;
      l += (r & 15) > 11 ? -9 : 3;
      if (f < 4) l -= 7;
      return M1 | clip(l, 6, 63);
    }
  }
  if (u < -100) return M1 | clip(l - 4, 6, 63);
  return M0 | clip(l + (u > 60 ? tdiv(u - 60, 5) : 0), 6, 63);
});
// a head, facing right, the neck coming in from the left
const headPic = picture(104, 104, -10, -11, (u, v) => {
  const eu = u - 10, ev = v + 5;
  if (eu * eu + ev * ev < 44) return M3 | 44;
  if (seg(u, v, 54, 12, 66, 40, 13, 6)) return M2 | (u + v < 66 ? 40 : 22);
  if (seg(u, v, 26, 1, 52, 10, 16, 13)) return M1 | clip(44 - v, 6, 63);
  if (seg(u, v, 2, 0, 14, 0, 19, 20)) return M0 | clip(42 - v, 6, 63);
  return -1;
});
// an open wing, its shoulder at 0, 0, reaching out to the right
const WING = [0, -16, 34, -70, 78, -116, 124, -138, 162, -134, 176, -112, 172, -76, 152, -36, 122, -4, 84, 20, 42, 32, 0, 30];
const wingPic = picture(96, 96, 0, -18, (u, v) => {
  if (!inside(WING, u, v)) return -1;
  const x = u - 26, y = v + 104, a = angle(x, y) + 128 & 1023, r = isqrt(x * x + y * y);
  const f = a % 34, e = f < 17 ? f : 34 - f, cov = 88 + e;
  if (r > 124 + e + tdiv(iabs(a - 230), 6)) return -1;
  if (r > cov) return M2 | (f > 28 ? 34 : 12 + (f >> 2));
  if (r > cov - 18) return M1 | (f < 5 ? 20 : 38);
  const g = (a + ((r >> 4) & 1) * 16) & 31;
  return ((r >> 4) & 1 ? M1 : M0) | clip(44 - (g < 5 ? 12 : 0) - tdiv(r, 12), 6, 63);
});

// a neck's shade, by how the light falls across it, 32 ways, and by where across it, 32nds of its half from the middle
const NK = new Uint8Array(32 * 128);
for (let a = 0; a < 32; a++)
  for (let i = 0; i < 128; i++) {
    const u = clip(i * 2 - 127, -64, 64);
    NK[a * 128 + i] = clip(8 + ((isqrt(65536 - u * u * 16) * 34) >> 8) + ((u * (a * 16 - 248)) >> 9), 0, 63);
  }

const rnd = (s, n) => {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return ((s.rs >>> 16) * n) >>> 16;
};

const newBird = () => ({
  x: 0, y: 0, r: 0, i: 0, // where, LEDs Q8, its row and its place in the row
  f: 1, ff: 256, hf: 256, // which way it faces, and how far it and its head have turned, -256..256
  A: new Int32Array(NJ), V: new Int32Array(NJ), // its neck, 1024 to the turn Q6, and how fast it bends
  roll: 0, nr: 0, wait: 0, fig: 0, // which figure it dances, the one it has seen, and when it takes it up
  fw: 0, nf: 0, // when it turns, and which way
  wo: 0, wt: 0, ww: 0, wr: 0, // how far its wings are open, for how long yet, when they open, how willing it is
  ph: 0, st: 0, pl: 0, pr: 0, hy: 0, sz: 256,
  X: new Int32Array(17), Y: new Int32Array(17), DX: new Int32Array(16), DY: new Int32Array(16),
});
const newState = () => ({
  init: 0, t: 0, acc: 0, rs: 1, n: -1, k1: 0, k2: 512, k3: 0, k4: 15,
  B: Array.from({ length: NB }, newBird), nb: 0,
  dir: 1, turn: 500, next: 60, flash: 700, // the march, and when it turns, when somebody starts a figure and when a salute
  RV: new Int32Array(6), PA: new Int32Array(6), PT: new Int32Array(6), TH: new Int32Array(24), // by row: how fast, who pairs with whom, how long yet, how willing
  R: new Uint8Array(N), G: new Uint8Array(N), BL: new Uint8Array(N), L: new Uint16Array(N), // what is painted, and how much shows through
  SB: new Uint8Array(N), TL: new Int32Array(N), tn: 0, // what lies in the dark round something nearer
  Q: [], // a row of birds by how near they are
  PK: new Int32Array(W), WT: new Int32Array(22 * 192), // the birds' pink in a row of water, and the water by how much of that and how much light it gives back
  WC: new Uint8Array(N * 3), fr: 0, wt: 0, // the water as it was worked out last, a row in eight a frame
});

const HUES = [0, 1, 2, 3, 4, 5, 0, 1, 3, 4, 1, 0, 3, 4, 1, 0];
const dress = (s) => (rnd(s, 26) === 0 ? 6 : rnd(s, 90) === 0 ? 7 : HUES[rnd(s, 16)]);

function setup(s, n) {
  s.n = n;
  const R = ROWS[n], P = LINE[n];
  s.nb = R * P;
  for (let r = 0; r < R; r++) {
    s.PA[r] = r & 1;
    s.PT[r] = 700 + rnd(s, 900);
    s.RV[r] = 0;
    const off = 8192 - s.PA[r] * GAP[n] - (GAP[n] >> 1) + rnd(s, 5120) - 2560; // a couple in the middle
    for (let q = 0; q < P >> 1; q++) s.TH[r * 4 + q] = tdiv((q * 2 + 1) * 256, P);
    for (let i = 0; i < P; i++) {
      const b = s.B[r * P + i];
      b.r = r;
      b.sz = sizeOf(s, r);
      b.i = i;
      b.x = (i - s.PA[r] > P >> 1 ? i - P : i) * GAP[n] + off;
      b.y = b.hy = (TOPY[n] + r * STEP[n]) * 256 + (((rnd(s, 2400) - 1200) * SIZE[n]) >> 8);
      b.f = b.nf = s.dir;
      b.ff = b.hf = s.dir * 256;
      b.roll = i >> 1 === 0 || rnd(s, 3) ? 124 + rnd(s, 80) : rnd(s, 256);
      b.wait = b.fw = b.wt = b.ww = b.wo = 0;
      b.wr = rnd(s, 256);
      b.ph = rnd(s, 1024);
      b.pl = dress(s);
      b.fig = 3;
      for (let j = 0; j < NJ; j++) {
        b.A[j] = FA[3][j] * 64;
        b.V[j] = 0;
      }
    }
  }
}

// how big the birds of a row are: the far ones smaller
const sizeOf = (s, r) => tdiv(SIZE[s.n] * (236 + tdiv(r * 40, ROWS[s.n] - 1)), 256);
// how far two birds stand apart, LEDs
const apart = (a, b) => {
  const x = iabs(a.x - b.x) >> 8, y = iabs(a.y - b.y) >> 8;
  return x > y ? x + (y >> 1) : y + (x >> 1);
};

function tick(s) {
  const { B } = s, n = s.n, R = ROWS[n], P = LINE[n], ring = P * GAP[n];
  if (++s.t === LAP) s.t = 0;
  // somebody starts a figure, and those who see it take it up, the near ones first
  if (--s.next <= 0) {
    const o = B[rnd(s, s.nb)], big = rnd(s, 5) === 0, far = big ? 400 : (30 + rnd(s, 50)), roll = rnd(s, 256);
    for (let k = 0; k < s.nb; k++) {
      const b = B[k], d = apart(b, o);
      if (d > far || (b !== o && rnd(s, 8) === 0)) continue;
      b.nr = clip(roll + rnd(s, 25) - 12, 0, 255);
      b.wait = 1 + ((d * 3) >> 1) + (b === o ? 0 : rnd(s, 12));
    }
    s.next = big ? 260 + rnd(s, 240) : 70 + rnd(s, 170);
  }
  if (--s.flash <= 0) {
    const o = B[rnd(s, s.nb)];
    for (let k = 0; k < s.nb; k++) B[k].ww = 1 + apart(B[k], o) + rnd(s, 8);
    s.flash = 640 + rnd(s, 800);
  }
  if (--s.turn <= 0) {
    s.dir = -s.dir;
    const o = B[rnd(s, s.nb)];
    for (let k = 0; k < s.nb; k++) {
      B[k].nf = s.dir;
      B[k].fw = 1 + (apart(B[k], o) >> 1) + rnd(s, 10);
    }
    s.turn = 500 + rnd(s, 900);
  }
  const want = s.k4 < 0 ? tdiv((256 + s.k4) * 140, 256) : 140 + tdiv(s.k4 * 130, 256); // how many of 256 have a partner
  const lo = s.k1 > 0 ? tdiv(s.k1 * 214, 256) : 0, hi = s.k1 < 0 ? 256 + tdiv(s.k1 * 178, 256) : 256;
  for (let r = 0; r < R; r++) {
    if (--s.PT[r] <= 0) {
      s.PA[r] ^= 1;
      s.PT[r] = 800 + rnd(s, 1100);
      for (let q = 0; q < P >> 1; q++) s.TH[r * 4 + q] = rnd(s, 256);
    }
    let nc = 0;
    for (let q = 0; q < P >> 1; q++) if (s.TH[r * 4 + q] < want) nc++;
    const S = B[r * P].sz, near = S * 23; // from one of a couple to the other, LEDs Q8
    const free = P > nc ? tdiv(ring - nc * near, P - nc) : 0;
    const al = P - nc * 2;
    let go = tdiv(S * 26 * al * al, P * P * 256) + 4; // LEDs Q8 a tick, the more dance alone the faster
    if (n === 0 && nc) {
      // two big couples a row: they hurry while none of them is in the middle
      let off = 1 << 20;
      for (let q = 0; q < 2; q++) {
        const b = B[r * P + ((q * 2 + s.PA[r]) % P)];
        if (s.TH[r * 4 + q] < want) off = Math.min(off, iabs(b.x + (near >> 1) - 8192));
      }
      go = (go * (256 + clip(off >> 3, 0, 1024))) >> 8;
    }
    go *= s.dir;
    s.RV[r] += clip(go * 16 - s.RV[r], -12, 12);
    for (let i = 0; i < P; i++) {
      const b = B[r * P + i], h = (i + P - s.PA[r]) % P, q = h >> 1, pair = s.TH[r * 4 + q] < want;
      const a = B[r * P + ((i + P - 1) % P)], c = B[r * P + ((i + 1) % P)];
      const dl = (b.x - a.x + ring * 4) % ring, dr = (c.x - b.x + ring * 4) % ring;
      const wl = pair && h & 1 ? near : free, wr = pair && !(h & 1) ? near : free;
      b.x += (s.RV[r] >> 4) + clip((dr - wr - dl + wl) >> 6, -60, 60);
      if (b.x < 8192 - (ring >> 1) || b.x >= 8192 + (ring >> 1)) {
        b.x += b.x < 8192 ? ring : -ring;
        b.pl = dress(s);
      }
      const ho = pair ? (b.hy + (h & 1 ? a : c).hy) >> 1 : b.hy;
      b.y += clip((ho - b.y) >> 5, -24, 24);
      // which way it faces
      if (b.fw > 0 && --b.fw === 0) b.f = b.nf;
      const f = pair ? (h & 1 ? -1 : 1) : b.f;
      b.ff += clip(((f * 256 - b.ff) * 3) >> 5, -14, 14) + (f * 256 > b.ff ? 1 : f * 256 < b.ff ? -1 : 0);
      // which figure
      if (b.wait > 0 && --b.wait === 0) b.roll = b.nr;
      const v = lo + ((b.roll * (hi - lo)) >> 8);
      const g = pair ? (v < 74 ? LOW : v < 214 ? HEART : UP) : v < 50 ? 0 : v < 90 ? 1 : v < 120 ? 2 : v < 168 ? 3 : v < 200 ? 4 : UP;
      b.fig = g;
      b.pr = pair ? 1 : 0;
      // the wings
      if (b.ww > 0 && --b.ww === 0 && s.k3 > -200) b.wt = 60 + tdiv((s.k3 + 256) * 60, 256);
      if (b.wt > 0) b.wt--;
      const open = b.wt > 0 || b.wr < s.k3 ? 256 - (sn(s.t * 9 + b.ph) >> 11) : 0;
      b.wo += clip((open - b.wo) >> 3, -10, 14);
      if (b.wo < 8 && open === 0) b.wo = 0;
      // the neck follows, the head first
      const F = FA[b.wt > 0 && g < 3 ? 3 : g];
      for (let j = 0; j < NJ; j++) {
        const sw = (sn(s.t * 3 + b.ph + j * 90) * 640) >> 14;
        const e = F[j] * 64 + sw - b.A[j];
        b.V[j] += (e * PULL[j] - b.V[j] * DRAG[j]) >> 14;
        b.A[j] += b.V[j];
      }
      // a straight neck flicks its head from side to side
      const fk = g === UP ? sn(s.t * 7 + b.ph) : 0;
      const hf = fk < -3000 ? -f : f;
      b.hf += clip((hf * 256 - b.hf) >> 2, -40, 40);
      b.st = (b.st + (iabs(s.RV[r]) >> 5) + 1) & 1023;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const c = (s.k2 + 128) >> 8;
  if (!s.init) s.rs = rnd32() >>> 0;
  if (s.n !== c) {
    setup(s, c);
    if (!s.init) s.next = 270, s.flash = 460; // it opens on hearts, and the first wings open some four seconds in
    for (let i = 0; i < 240; i++) tick(s);
    s.init = 1;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// lays a colour on an LED, as much of it as shows
function plot(s, p, al, m, sh) {
  const l = s.L[p];
  if (l === 0) return;
  const c = RAMP[m * 64 + (s.SB[p] ? (sh * 26) >> 6 : sh)];
  const a = al >= 256 ? l : (l * al) >> 8;
  s.R[p] += ((c >> 16) * a) >> 8;
  s.G[p] += (((c >> 8) & 255) * a) >> 8;
  s.BL[p] += ((c & 255) * a) >> 8;
  s.L[p] = l - a < 8 ? 0 : l - a;
  if (al > 100) s.TL[s.tn++] = p;
}
// what was laid since the last time throws the LEDs round it into the dark
function edge(s) {
  const { SB, TL } = s;
  for (let i = 0; i < s.tn; i++) {
    const p = TL[i], x = p & 63;
    SB[p] = 1;
    if (x > 0) SB[p - 1] = 1;
    if (x < W - 1) SB[p + 1] = 1;
    if (p >= W) SB[p - W] = 1;
    if (p < N - W) SB[p + W] = 1;
    if (x < W - 1 && p < N - W) SB[p + W + 1] = 1;
  }
  s.tn = 0;
}

// Lays a picture: its 0, 0 at x, y (LEDs Q8), and how far across it and down it one LED right and one
// LED down go, cells Q12. M the four colours, dk how much darker, sz how big for the soft edge.
function stamp(s, T, x, y, ux, uy, vx, vy, rx0, rx1, ry0, ry1, M, dk, sz) {
  const x0 = clip((x + rx0) >> 8, 0, W), x1 = clip(((x + rx1) >> 8) + 1, 0, W);
  const y0 = clip((y + ry0) >> 8, 0, H), y1 = clip(((y + ry1) >> 8) + 1, 0, H);
  for (let j = y0; j < y1; j++) {
    const dx = x0 * 256 + 128 - x, dy = j * 256 + 128 - y;
    let u = ((dx * ux + dy * uy) >> 8) - T.x0 * 16384, v = ((dx * vx + dy * vy) >> 8) - T.y0 * 16384;
    for (let i = x0; i < x1; i++, u += ux, v += vx) {
      const a = u >> 12, b = v >> 12;
      if (a < 0 || b < 0 || a >= T.w || b >= T.h) continue;
      const q = b * T.w + a, al = 128 + (((T.E[q] - 128) * sz) >> 6);
      if (al <= 0) continue;
      const c = T.C[q];
      plot(s, j * W + i, al, M[c >> 6], clip((c & 63) - dk, 0, 63));
    }
  }
}

function bird(s, b) {
  const S = b.sz, f = b.ff, dk = tdiv((ROWS[s.n] - 1 - b.r) * 12, ROWS[s.n]);
  const cx = b.x, cy = b.y + ((sn(b.st * 2) * S) >> 16);
  if (cx < -36 * S || cx > W * 256 + 36 * S) return;
  const pl = b.pl, inv = tdiv(4 * 4096 * 256, S); // cells an LED, Q12
  // where its neck runs
  const { X, Y, DX, DY } = b, sl = (S * 717) >> 8; // a sixteenth of it, LEDs Q8
  X[0] = cx + ((f * S * 8) >> 8);
  Y[0] = cy - S * 2;
  for (let j = 0; j < 16; j++) {
    const i = j >> 1, k = clip(j & 1 ? i + 1 : i - 1, 0, 7);
    const a = (b.A[i] * 3 + b.A[k]) >> 8, c = cs(a), n = sn(a);
    const dx = (((c * sl) >> 14) * f) >> 8, dy = -((n * sl) >> 14);
    X[j + 1] = X[j] + dx;
    Y[j + 1] = Y[j] + dy;
    // which way that is, Q8
    if (f === 256 || f === -256) {
      DX[j] = (c * f) >> 14;
      DY[j] = -(n >> 6);
      continue;
    }
    const m = isqrt(dx * dx + dy * dy);
    DX[j] = m < 8 ? 0 : tdiv(dx * 256, m);
    DY[j] = m < 8 ? 0 : tdiv(dy * 256, m);
  }
  // the head
  {
    const a = b.A[8] >> 6, hf = b.fig === UP ? b.hf : f;
    const w = iabs(hf) < 90 ? 90 : iabs(hf), sg = hf < 0 ? -1 : 1;
    const c = cs(a), n = sn(a), iw = tdiv(inv * 256, w) * sg;
    stamp(s, headPic, X[16], Y[16], (iw * (c >> 4)) >> 10, (-inv * (n >> 4)) >> 10, (iw * (n >> 4)) >> 10, (inv * (c >> 4)) >> 10,
      -11 * S, 11 * S, -11 * S, 11 * S, [pl, 17, 16, 18], dk, S);
  }
  // the neck, from the head down
  let tn = 0;
  for (let j = 15; j >= 0; j--) {
    if (j === 2) tn = s.tn;
    neck(s, b, j, S, pl, dk);
  }
  s.tn = tn; // it grows out of the body without a seam
  edge(s);
  // the wings
  if (b.wo > 0) {
    const M = [pl, 19, 16, 19], sx = cx + ((f * S * 3) >> 8), sy = cy - S * 3;
    for (let sd = -1; sd < 2; sd += 2) {
      if (b.pr && sd * f > 0) continue; // a couple keeps the space between it clear
      const w = 40 + ((b.wo * 216) >> 8);
      stamp(s, wingPic, sx, sy, sd * tdiv(inv * 256, w), 0, 0, inv, sd > 0 ? 0 : -24 * S, sd > 0 ? 24 * S : 0, -18 * S, 6 * S, M, dk, S);
    }
    edge(s);
  }
  // the body
  {
    const w = iabs(f) < 150 ? 150 : iabs(f);
    stamp(s, bodyPic, cx, cy, tdiv(inv * 256, w) * (f < 0 ? -1 : 1), 0, 0, inv, -16 * S, 16 * S, -8 * S, 8 * S, [pl, pl + 8, 16, 17], dk, S);
  }
  edge(s);
  // the legs
  const lw = S < 200 ? 200 : S, foot = cy + S * WADE;
  for (let k = 0; k < 2; k++) {
    const g = sn(b.st * 2 + k * 512), hx = cx + (k ? 1 : -1) * S * 2 + ((f * S) >> 8);
    for (let y = clip((cy + S * 5) >> 8, 0, H); y < clip(foot >> 8, 0, H); y++) {
      const d = y * 256 + 128 - cy - S * 5, x = hx + ((((g * 3) >> 6) * d) >> 14);
      const a = x - (lw >> 1), z = x + (lw >> 1);
      for (let i = clip(a >> 8, 0, W); i < clip((z >> 8) + 1, 0, W); i++) {
        const al = Math.min(z, i * 256 + 256) - Math.max(a, i * 256);
        if (al > 20) plot(s, y * W + i, al, 20, clip(36 - dk - (k ? 0 : 10), 0, 63));
      }
    }
    // and the ring each makes in the water
    const y = foot >> 8, x = hx + ((((g * 3) >> 6) * S * (WADE - 5)) >> 14), e = S + ((sn(s.t * 11 + b.ph + k * 400) * S) >> 15);
    if (y >= 0 && y < H)
      for (let i = clip((x - e) >> 8, 0, W); i < clip(((x + e) >> 8) + 1, 0, W); i++) plot(s, y * W + i, 120, 21, 30 - (dk >> 1));
  }
  edge(s);
}

// a sixteenth of a neck
const steep = (x, y) => iabs(y) >= iabs(x);
function neck(s, b, j, S, pl, dk) {
  const { X, Y, DX, DY } = b, dx = DX[j], dy = DY[j];
  if (dx === 0 && dy === 0) return;
  const x0 = X[j], y0 = Y[j], x1 = X[j + 1], y1 = Y[j + 1];
  const w = (S * (500 - j * 14 + (j < 3 ? (3 - j) * 40 : 0))) >> 8; // half its width, LEDs Q8
  // where it is cut: along a row while the neck climbs, along a column while it runs level, and where the
  // one turns into the other across the way halfway between the two
  const up = steep(dx, dy);
  const cut = (i) => {
    const ex = i < 0 || i > 15 ? 0 : DX[i], ey = i < 0 || i > 15 ? 0 : DY[i];
    if (dx * ex + dy * ey > 0 && (steep(ex, ey) !== up || (up ? dy * ey : dx * ex) < 0)) return [dx + ex, dy + ey];
    return up ? [0, dy < 0 ? -1 : 1] : [dx < 0 ? -1 : 1, 0];
  };
  const [ax, ay] = cut(j - 1), [bx, by] = cut(j + 1), r = ((w + 128) * 3) >> 1;
  const lx = clip((Math.min(x0, x1) - r) >> 8, 0, W), rx = clip(((Math.max(x0, x1) + r) >> 8) + 1, 0, W);
  const ty = clip((Math.min(y0, y1) - r) >> 8, 0, H), uy = clip(((Math.max(y0, y1) + r) >> 8) + 1, 0, H);
  const iw = tdiv(1 << 14, w), lt = ((dy * 118 - dx * 190 + 65536) >> 12) * 128 + 64; // the light comes from up and to the left
  for (let y = ty; y < uy; y++)
    for (let x = lx; x < rx; x++) {
      const px = x * 256 + 128, py = y * 256 + 128;
      if ((px - x0) * ax + (py - y0) * ay < 0 || (px - x1) * bx + (py - y1) * by >= 0) continue;
      const c = ((py - y0) * dx - (px - x0) * dy) >> 8, al = w - iabs(c) + 128;
      if (al > 0) plot(s, y * W + x, al, pl, clip(NK[lt + ((c * iw) >> 9)] - dk, 0, 63));
    }
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const { R, G, BL, L, SB } = s;
  R.fill(0);
  G.fill(0);
  BL.fill(0);
  L.fill(256);
  SB.fill(0);
  s.tn = 0;
  const P = LINE[s.n];
  for (let r = ROWS[s.n] - 1; r >= 0; r--) {
    // from the nearest to the farthest
    const Q = s.Q;
    for (let i = 0; i < P; i++) {
      const b = s.B[r * P + i];
      let j = i;
      while (j > 0 && Q[j - 1].y < b.y) {
        Q[j] = Q[j - 1];
        j--;
      }
      Q[j] = b;
    }
    for (let i = 0; i < P; i++) bird(s, Q[i]);
  }
  // the water shows where nothing stands, and the birds in it
  const t = s.t, { PK, WT } = s;
  {
    const i = tdiv(t, WS), m = tdiv((t - i * WS) * 256, WS), a = SEA[i % 5], b = SEA[(i + 1) % 5];
    for (let q = 0; q < 64; q++)
      for (let c = 0; c < 3; c++) {
        const lo = a[c] * 256 + (b[c] - a[c]) * m, hi = a[c + 3] * 256 + (b[c + 3] - a[c + 3]) * m;
        const v = q < 40 ? (lo * (q + 14)) >> 13 : (lo + ((hi - lo) >> 5) * (q - 40)) >> 8;
        WT[q * 3 + c] = v;
        for (let e = 1; e < 22; e++) WT[(e * 64 + q) * 3 + c] = v + (((PINK[c] - v) * (e * 8 + 4)) >> 8);
      }
  }
  // the water moves slowly: a row in eight is worked out anew each frame
  const all = !s.fr || iabs(t - s.wt) > 12, turn = [0, 4, 2, 6, 1, 5, 3, 7][s.fr & 7], { WC } = s;
  s.fr = ((s.fr + 1) & 7) | 8;
  s.wt = t;
  for (let y = 0; y < H; y++) {
    if (!all && (y & 7) !== turn) continue;
    PK.fill(0);
    for (let k = 0; k < s.nb; k++) {
      const b = s.B[k], S = b.sz, v = tdiv((y * 256 + 128 - b.y) * 16, S) - WADE * 16; // 16ths of a unit under the water line
      if (v < 24 || v > 320) continue;
      const e = v - 192, h = 256 - tdiv(e * e, v < 192 ? 144 : 100);
      if (h <= 0) continue;
      const cx = b.x + (sn(y * 190 + t * 9) >> 6), rx = S * 13 + ((S * b.wo * 10) >> 8), iv = tdiv(1 << 20, rx);
      for (let x = clip((cx - rx) >> 8, 0, W); x < clip((cx + rx) >> 8, 0, W); x++) {
        const d = ((x * 256 + 128 - cx) * iv) >> 12, z = h - ((d * d) >> 8);
        if (z > PK[x]) PK[x] = z;
      }
    }
    const a = y * 172 + t * 5, c = y * 113, f = 34 - (y >> 3);
    for (let x = 0; x < W; x++) {
      const k = (sn(a + (sn(x * 21 + t * 3) >> 6)) * (sn(x * f - t * 2 + c) >> 7)) >> 14; // -128..127
      const q = Math.min(13 + (y >> 4) + (k > 58 ? k - 26 : k >> 4), 63) + ((PK[x] * (k > 10 ? 90 : 170)) >> 11) * 64;
      for (let i = 0; i < 3; i++) WC[(y * W + x) * 3 + i] = WT[q * 3 + i];
    }
  }
  for (let p = 0; p < N; p++) {
    const a = (L[p] * (SB[p] ? 184 : 256)) >> 8;
    display.setPixel(p & 63, p >> 6, R[p] + ((WC[p * 3] * a) >> 8), G[p] + ((WC[p * 3 + 1] * a) >> 8), BL[p] + ((WC[p * 3 + 2] * a) >> 8));
  }
}
