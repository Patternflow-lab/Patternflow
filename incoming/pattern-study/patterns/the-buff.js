// ===== Patternflow pattern =====
// Title:   The Buff
// Family:  buff
// Idea:    Spray cans loop fluorescent scrawls and fat bubbles over a wall and a crew rolls each one out with a rectangle of house paint that never quite matches, so the wall that is being kept blank turns into an abstract painting nobody means to make.
// Author:  patternflow-lab
// Date:    2026-12-21
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 646; after The Subconscious Art of Graffiti Removal (Matt McCormick, 2001)
// Round:   646
// ===============================
// @matrix 64x128
// @knobs Cover=-1..1, Writers=0..4, Mismatch=-1..1, Thinner=-1..1
//
// Knob 1: Cover. How the crew covers a tag. At -1 the roller follows the scrawl and leaves its
// outline standing as a blocky ghost; in the middle neat rectangles; at 1 wild strokes that run long,
// short and crooked with a wider roller. Turning it sends the crew back over the whole wall at once.
// Knob 2: Writers. How many cans are at work. At 0 nobody writes and the crew only touches up its own
// patches; at 4 the crew cannot keep up.
// Knob 3: Mismatch. How far the crew's paint is from the wall's. At -1 nearly the same tin, laid on
// smooth; at 1 whatever was left in the van, dark tins beside light ones and every stroke showing.
// Knob 4: Thinner. How thin the paint is. At -1 it stays where it is put and hides what is under it;
// at 1 cans and rollers both run down the wall and the tags buried under the patches show through.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NC = 64; // coats of house paint the wall remembers
const NT = 10; // tags on the wall
const NR = 3; // rollers
const ND = 40; // runs of paint
const MC = 11; // most strokes side by side in a patch
const WARM = 4200; // ticks of history before the panel opens

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 1024 to the turn, Q8
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(4096 * q, 1310720 - 4 * q);
  SIN[a] = a < 512 ? v : -v;
}
const sin = (a) => SIN[a & 1023];
const cos = (a) => SIN[(a + 256) & 1023];

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// the can's mark by the square of the distance from its middle, for four caps: solid paint, a soft
// edge, and a breath of overspray
const NB = 4, BL = 512;
const CAP = [210, 330, 450, 590]; // how far the solid part reaches, LEDs Q8
const BR = new Uint8Array(NB * BL);
for (let b = 0; b < NB; b++)
  for (let i = 0; i < BL; i++) {
    const d = isqrt(((i << 4) + 8) << 8) - CAP[b];
    BR[b * BL + i] = d <= 0 ? 255 : d < 256 ? 255 - tdiv(d * 215, 256) : d < 640 ? tdiv((640 - d) * 40, 384) : 0;
  }

// the wall as the landlord wants it
const WALLS = [
  [216, 170, 138], [134, 172, 210], [230, 200, 112], [208, 126, 116], [140, 190, 140], [232, 224, 210],
  [172, 146, 208], [98, 170, 176], [218, 146, 70], [230, 150, 180],
];
// what is in the van
const PAINTS = [
  [240, 122, 96], [242, 184, 74], [128, 200, 160], [44, 146, 162], [92, 124, 214], [244, 146, 166],
  [252, 230, 190], [168, 192, 104], [172, 104, 172], [128, 196, 236], [250, 170, 122], [150, 142, 152],
  [204, 64, 60], [190, 222, 204], [252, 214, 134], [84, 80, 150],
];
// what is in the cans: the first nine are for scrawls, the last three for outlines
const CANS = [
  [255, 24, 136], [0, 224, 255], [206, 255, 0], [255, 104, 0], [255, 255, 255], [156, 60, 255],
  [255, 16, 28], [0, 255, 116], [255, 226, 0], [18, 14, 34], [24, 30, 170], [96, 8, 60],
];
const PAIR = [[1, 10], [0, 4], [8, 6], [4, 10], [3, 11], [7, 9], [2, 5], [4, 6]]; // a bubble's fill and its line

const packed = (c) => ((c[0] << 16) | (c[1] << 8) | c[2]) >>> 0;
const CANP = CANS.map(packed);

// how much of a tag shows through one, two and three coats, of 256, with Thinner at -1, 0 and 1
const THRU = [[0, 0, 0], [30, 8, 0], [150, 92, 56]];

const newTag = () => ({
  st: 0, kind: 0, c: 0, c2: 0, cap: 0, i: 0, n: 0, x0: 0, y0: 0, w: 0, sl: 0, rx: 0, ry: 0, ph: 0, df: 0, m0: 0, dm: 0,
  px: 0, py: 0, wait: 0, nb: 0, b: 0, part: 0, sk: 0,
  cx: new Int32Array(4), cy: new Int32Array(4), bx: new Int32Array(4), by: new Int32Array(4), wo: new Int32Array(4),
  mn: new Uint8Array(32), mx: new Uint8Array(32),
});
const newCoat = () => ({
  on: 0, big: 0, done: 0, age: 0, x0: 0, nc: 0, pw: 0, top: 0, bot: 0, j: 0, y: 0, pr: 0, r: 0, g: 0, b: 0,
  ct: new Int32Array(MC), cb: new Int32Array(MC), ra: new Int32Array(MC), rb: new Int32Array(MC),
  xs: new Int32Array(MC), sl: new Int32Array(MC), tn: new Int32Array(MC),
});

function newState() {
  return {
    init: 0, rs: 1, acc: 0, k1: 0, k2: 512, k3: 0, k4: 0, g1: 0, g3: 999,
    pid: new Uint8Array(N), sh: new Uint8Array(N), ta: new Uint8Array(N), tc: new Uint8Array(N),
    T: Array.from({ length: NT }, newTag), C: Array.from({ length: NC }, newCoat),
    cnt: new Int32Array(NC), ord: new Int32Array(NC), no: 0, wall: 0, lastp: 0, lastc: 0,
    R: Array.from({ length: NR }, () => ({ c: -1, tag: -1, hold: 0 })),
    D: Array.from({ length: ND }, () => ({ on: 0, x: 0, y: 0, e: 0, v: 0, c: 0, w: 0 })),
    next: 0, idle: 0, bigIn: 0, redo: H, lw: new Int32Array(4).fill(-1), q: { x: 0, y: 0, n: 0, h: 0, w: 0 }, col: new Uint32Array(NC), dirty: 1,
  };
}

function rndi(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return Math.imul(r >>> 16, n) >>> 16;
}

// ---- the cans

function ink(s, p, a, c) {
  const t = s.tc[p], e = s.ta[p];
  if (t < 16) {
    if (t === c) {
      if (a > e) s.ta[p] = a;
      return;
    }
    if (a < 140 && a <= e) return;
  } else if (a < 48 && e > a) return;
  s.ta[p] = a;
  s.tc[p] = c;
}

// one puff at x, y (LEDs Q8)
function puff(s, t, x, y, c, cap) {
  const r = cap + 3, X = x >> 8, Y = y >> 8, o = cap * BL;
  for (let j = Y - r; j <= Y + r; j++) {
    if (j < 0 || j >= H) continue;
    const dy = (j << 8) + 128 - y, d2 = dy * dy;
    for (let i = X - r; i <= X + r; i++) {
      if (i < 0 || i >= W) continue;
      const dx = (i << 8) + 128 - x, q = (d2 + dx * dx) >> 12;
      if (q >= BL) continue;
      const a = BR[o + q];
      if (a > 0) ink(s, (j << 6) + i, a, c);
    }
  }
  reach(t, X - cap, X + cap, Y - cap, Y + cap);
}

// a tag remembers how high and how low it goes in every pair of columns
function reach(t, xa, xb, ya, yb) {
  if (xb < 0 || xa >= W || yb < 0 || ya >= H) return;
  xa = xa < 0 ? 0 : xa;
  xb = xb >= W ? W - 1 : xb;
  ya = ya < 0 ? 0 : ya;
  yb = yb >= H ? H - 1 : yb;
  for (let c = xa >> 1; c <= xb >> 1; c++) {
    if (ya < t.mn[c]) t.mn[c] = ya;
    if (yb > t.mx[c]) t.mx[c] = yb;
  }
}

// the can moves to x, y, leaving no gap
function sweep(s, t, x, y, c, cap) {
  const dx = x - t.px, dy = y - t.py, m = iabs(dx) > iabs(dy) ? iabs(dx) : iabs(dy);
  let n = (m + 255) >> 8;
  if (n < 1) n = 1;
  if (n > 24) n = 24;
  for (let k = 1; k <= n; k++) puff(s, t, t.px + tdiv(dx * k, n), t.py + tdiv(dy * k, n), c, cap);
  t.px = x;
  t.py = y;
}

// how much fresh paint already lies about a place
function crowd(s, x, y, w, h) {
  let q = 0;
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 4; i++) {
      const X = x + tdiv(w * (2 * i + 1), 8), Y = y + tdiv(h * (2 * j + 1), 10);
      if (X < 0 || X >= W || Y < 0 || Y >= H) {
        q += 1;
        continue;
      }
      const p = (Y << 6) + X;
      if (s.tc[p] < 16 && s.ta[p] > 90) q += 4;
    }
  return q;
}

function scrawl(s, t) {
  t.st = 1;
  t.i = 0;
  t.part = 0;
  t.b = 0;
  t.mn.fill(255);
  t.mx.fill(0);
  t.kind = rndi(s, 100) < 38 ? 1 : 0;
  let w, h;
  if (t.kind === 0) {
    w = 26 + rndi(s, 22);
    t.ry = 1900 + rndi(s, 2200);
    t.rx = tdiv(t.ry * (90 + rndi(s, 120)), 256);
    if (rndi(s, 2)) t.rx = -t.rx;
    h = (t.ry >> 7) + 8;
    t.cap = rndi(s, 3);
    t.df = 26 + rndi(s, 16);
    t.n = 110 + rndi(s, 60);
    t.ph = rndi(s, 1024);
    t.m0 = rndi(s, 1024);
    t.dm = 4 + rndi(s, 14);
    t.sl = rndi(s, 160) - 80;
    // the loops stand far enough apart for the cap, or the letters clog
    const room = (7 + 2 * t.cap) << 8;
    let pitch = tdiv(w * 262144, t.n * t.df);
    if (pitch < room) {
      pitch = room;
      t.df = tdiv(w * 262144, t.n * room);
    }
    const wide = (pitch * 5) >> 2;
    if (t.rx > wide) t.rx = wide;
    if (t.rx < -wide) t.rx = -wide;
  } else {
    t.nb = 2 + rndi(s, 3);
    w = 0;
    h = 0;
    for (let b = 0; b < t.nb; b++) {
      t.bx[b] = 7 + rndi(s, 5);
      t.by[b] = 9 + rndi(s, 10);
      t.wo[b] = rndi(s, 1024);
      if (b > 0) w += t.bx[b - 1] + t.bx[b] - 5 - rndi(s, 3);
      t.cx[b] = w;
      t.cy[b] = rndi(s, 9) - 4;
      h = h > t.by[b] ? h : t.by[b];
    }
    w += t.bx[0] + t.bx[t.nb - 1];
    h = 2 * h + 8;
    t.sk = rndi(s, 200) - 60;
  }
  // the emptiest of six places
  let bx = 0, by = 0, bq = 9999;
  for (let k = 0; k < 6; k++) {
    const x = rndi(s, W + 9 - w > 1 ? W + 9 - w : 1) - 4, y = rndi(s, H + 5 - h) - 2;
    const q = crowd(s, x, y, w, h);
    if (q < bq) {
      bq = q;
      bx = x;
      by = y;
    }
  }
  // of three cans, the one that stands out most from the wall there
  let bd = -1;
  for (let k = 0; k < 3; k++) {
    const q = rndi(s, t.kind ? 8 : 9), c = t.kind ? PAIR[q][0] : q;
    let d = 0;
    for (let j = 1; j < 4; j++) {
      const X = bx + ((w * j) >> 2), Y = by + (h >> 1);
      if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
      const o = s.C[s.pid[(Y << 6) + X]], n = CANS[c];
      d += iabs(n[0] - o.r) + iabs(n[1] - o.g) + iabs(n[2] - o.b);
    }
    if (c === s.lastc) d >>= 2;
    if (d > bd) {
      bd = d;
      t.c = c;
      if (t.kind) t.c2 = PAIR[q][1];
    }
  }
  s.lastc = t.c;
  if (t.kind === 0) {
    t.x0 = bx << 8;
    t.w = w << 8;
    t.y0 = (by + (h >> 1)) << 8;
    const r = tdiv(t.ry * (172 + ((84 * sin(t.m0)) >> 8)), 256);
    t.px = t.x0 + ((t.rx * cos(t.ph)) >> 8);
    t.py = t.y0 + ((r * sin(t.ph)) >> 8);
  } else {
    for (let b = 0; b < t.nb; b++) {
      t.cx[b] += bx + t.bx[0];
      t.cy[b] += by + (h >> 1);
    }
  }
}

// where the skin of bubble b is on row dy, right or left of its middle, LEDs Q8
function side(t, b, dy, right) {
  const ry = t.by[b], q = tdiv(dy * 256, ry), e = isqrt(65536 - q * q > 0 ? 65536 - q * q : 0);
  const wob = (e * sin(dy * 26 + t.wo[b] + (right ? 0 : 390))) >> 8;
  const r = t.bx[b] * e + ((wob * 480) >> 8);
  return (t.cx[b] << 8) - dy * t.sk + (right ? r : -r);
}

function write(s, t) {
  if (t.kind === 0) {
    const i = ++t.i;
    if (i <= t.n) {
      const u = tdiv(t.w * i, t.n);
      t.ph += t.df + ((t.df * sin(t.m0 + i * 9)) >> 10);
      const r = tdiv(t.ry * (172 + ((84 * sin(t.m0 + i * t.dm)) >> 8)), 256);
      sweep(s, t, t.x0 + u + ((t.rx * cos(t.ph)) >> 8), t.y0 + ((u * t.sl) >> 8) + ((r * sin(t.ph)) >> 8), t.c, t.cap);
      return;
    }
    // and a line under it
    const j = i - t.n;
    if (j > 34 || (t.m0 & 3) === 0) {
      t.st = 2;
      return;
    }
    const u = t.w + 1024 - tdiv((t.w + 2048) * j, 34);
    const y = t.y0 + ((u * t.sl) >> 8) + ((t.ry * 5) >> 2) + sin(j * 14) * 2;
    if (j === 1) {
      t.px = t.x0 + u;
      t.py = y;
    }
    sweep(s, t, t.x0 + u, y, t.c, t.cap);
    return;
  }
  const b = t.b, ry = t.by[b];
  if (t.part === 0) {
    // fill the bubble row by row, its shadow two rows ahead
    const dy = t.i - ry;
    t.i++;
    if (dy > ry) {
      t.part = 1;
      t.i = 0;
      t.px = side(t, b, -ry, true);
      t.py = (t.cy[b] - ry) << 8;
      return;
    }
    const xa = side(t, b, dy, false), xb = side(t, b, dy, true), y = t.cy[b] + dy;
    for (let k = 0; k < 2; k++) {
      const Y = k ? y : y + 3, o = k ? 0 : 2;
      if (Y < 0 || Y >= H) continue;
      for (let x = ((xa + 128) >> 8) + o; x < ((xb + 128) >> 8) + o; x++) if (x >= 0 && x < W) ink(s, (Y << 6) + x, 255, k ? t.c : t.c2);
    }
    t.px = t.i & 1 ? xa : xb;
    t.py = y << 8;
    return;
  }
  // the line round it, down the right and up the left, two rows a tick
  for (let k = 0; k < 2; k++) {
    const i = ++t.i;
    const dy = i <= 2 * ry ? i - ry : 3 * ry - i;
    sweep(s, t, side(t, b, dy, i <= 2 * ry), (t.cy[b] + dy) << 8, t.c2, 0);
    if (i >= 4 * ry) {
      // a glint high on the left
      const gx = t.cx[b] - (t.bx[b] >> 1) + ((ry * t.sk) >> 9), gy = t.cy[b] - (ry >> 1);
      for (let g = 0; g < 4; g++) {
        const X = gx + (g < 2 ? 1 : 0), Y = gy + g;
        if (X >= 0 && X < W - 1 && Y >= 0 && Y < H) {
          ink(s, (Y << 6) + X, 255, t.c === 4 ? t.c2 : 4);
          if (g < 3) ink(s, (Y << 6) + X + 1, 255, t.c === 4 ? t.c2 : 4);
        }
      }
      t.part = 0;
      t.i = 0;
      if (++t.b >= t.nb) t.st = 2;
      return;
    }
  }
}

// ---- the crew

// a stroke's top, bottom, sideways step, lean and width, as Cover has it
const G = { a: 0, b: 0, x: 0, s: 0, w: 0 };
function stroke(c, j, k1) {
  let a = c.top + (c.ra[j] >> 4), b = c.bot + (c.rb[j] >> 4);
  G.x = 0;
  G.s = 0;
  G.w = c.pw + 1;
  if (!c.big) {
    if (k1 < 0) {
      a += ((c.ct[j] - 2 - a) * -k1) >> 8;
      b += ((c.cb[j] + 2 - b) * -k1) >> 8;
    } else {
      a += (c.ra[j] * k1) >> 8;
      b += (c.rb[j] * k1) >> 8;
      const more = (k1 * 3) >> 8; // a wilder hand takes a wider roller
      G.w += more;
      G.x = ((c.xs[j] * k1) >> 8) - (more >> 1);
      G.s = (c.sl[j] * k1) >> 8;
    }
    if (b < a + 3) b = a + 3;
  }
  G.a = a;
  G.b = b;
}

// one row of one stroke
function roll(s, i, c, j, y, bury) {
  if (y < 0 || y >= H) return;
  const down = c.big || (j & 1) === 0, len = G.b - G.a;
  const u = tdiv((down ? y - G.a : G.b - y) * 256, len > 0 ? len : 1);
  let xa = c.x0 + j * c.pw + G.x + (((y - ((G.a + G.b) >> 1)) * G.s) >> 8);
  const xl = xa, xb = xa + G.w > W ? W : xa + G.w;
  xa = xa < 0 ? 0 : xa;
  const v = 204 + c.tn[j] - ((u * 20) >> 8);
  for (let x = xa, p = (y << 6) + xa; x < xb; x++, p++) {
    const o = s.pid[p];
    if (o !== i) {
      s.cnt[o]--;
      s.cnt[i]++;
      s.pid[p] = i;
    }
    s.sh[p] = v - (x === xl ? 20 : 0) + (sin(x * 311 + i * 77) >> 6);
    if (bury && s.ta[p] > 0 && s.tc[p] < 48) s.tc[p] += 16;
  }
}

// the runs of coat i stop
function dry(s, i) {
  for (let k = 0; k < ND; k++) if (s.D[k].c === 16 + i) s.D[k].on = 0;
}

function newSlot(s) {
  // coats nobody can see any more go first
  let m = 0;
  for (let k = 0; k < s.no; k++) {
    const i = s.ord[k], c = s.C[i];
    if (c.done && s.cnt[i] === 0 && i !== s.wall) {
      c.on = 0;
      dry(s, i);
    } else s.ord[m++] = i;
  }
  s.no = m;
  for (let i = 0; i < NC; i++) if (!s.C[i].on) return i;
  // no room: the smallest patch goes to whatever is beside it
  let v = -1;
  for (let k = 0; k < s.no; k++) {
    const i = s.ord[k];
    if (s.C[i].done && i !== s.wall && (v < 0 || s.cnt[i] < s.cnt[v])) v = i;
  }
  if (v < 0) return -1;
  for (let p = 0, q = s.wall; p < N; p++) {
    if (s.pid[p] === v) {
      s.pid[p] = q;
      s.cnt[q]++;
    } else q = s.pid[p];
  }
  s.cnt[v] = 0;
  s.C[v].on = 0;
  dry(s, v);
  m = 0;
  for (let k = 0; k < s.no; k++) if (s.ord[k] !== v) s.ord[m++] = s.ord[k];
  s.no = m;
  return v;
}

// mix a tin and set the strokes out; t is the tag it is for, or -1
function mix(s, t, big) {
  const i = newSlot(s);
  if (i < 0) return -1;
  const c = s.C[i];
  c.on = 1;
  c.big = big;
  c.done = 0;
  c.age = 0;
  c.j = 0;
  c.y = 0;
  c.pr = 0;
  let P;
  if (big) {
    // not one of the last four
    let k = rndi(s, 10);
    while (k === s.lw[0] || k === s.lw[1] || k === s.lw[2] || k === s.lw[3]) k = (k + 1) % 10;
    for (let q = 3; q > 0; q--) s.lw[q] = s.lw[q - 1];
    s.lw[0] = k;
    P = WALLS[k];
  } else {
    let k = rndi(s, 16);
    if (k === s.lastp) k = (k + 1 + rndi(s, 14)) & 15;
    s.lastp = k;
    P = PAINTS[k];
  }
  const v = rndi(s, 28) - 14;
  c.r = P[0] + v + rndi(s, 15) - 7;
  c.g = P[1] + v + rndi(s, 15) - 7;
  c.b = P[2] + v + rndi(s, 15) - 7;
  if (big) {
    c.pw = 6;
    c.nc = MC;
    c.x0 = -1;
    // now and then all of it; mostly the tin runs out first
    c.top = rndi(s, 5) ? rndi(s, 52) : -2;
    c.bot = c.top + (c.top < 0 ? H + 4 : 44 + rndi(s, 66));
    if (c.bot > H + 2) c.bot = H + 2;
  } else if (t) {
    let xa = 99, xb = 0;
    c.top = 999;
    c.bot = 0;
    for (let k = 0; k < 32; k++)
      if (t.mn[k] <= t.mx[k]) {
        if (xa > 90) xa = k * 2;
        xb = k * 2 + 1;
        if (t.mn[k] < c.top) c.top = t.mn[k];
        if (t.mx[k] > c.bot) c.bot = t.mx[k];
      }
    if (xa > 90) xa = 20;
    c.top -= 3;
    c.bot += 4;
    xa -= 3;
    xb += 3;
    c.pw = 5 + rndi(s, 3);
    c.nc = tdiv(xb - xa + c.pw - 1, c.pw);
    if (c.nc > MC) c.nc = MC;
    c.x0 = xa;
  } else {
    c.pw = s.q.w;
    c.nc = s.q.n;
    c.x0 = s.q.x;
    c.top = s.q.y;
    c.bot = c.top + s.q.h;
  }
  for (let j = 0; j < MC; j++) {
    c.ra[j] = rndi(s, 53) - 26;
    c.rb[j] = rndi(s, 53) - 26;
    c.xs[j] = rndi(s, 9) - 4;
    c.sl[j] = rndi(s, 121) - 60;
    c.tn[j] = rndi(s, 17) - 8;
    c.ct[j] = c.top + 3 + rndi(s, 6);
    c.cb[j] = c.bot - 3 - rndi(s, 6);
    if (t) {
      c.ct[j] = (c.top + c.bot) >> 1;
      c.cb[j] = c.ct[j];
      let lo = 255, hi = 0;
      for (let k = (c.x0 + j * c.pw) >> 1; k <= (c.x0 + (j + 1) * c.pw) >> 1; k++)
        if (k >= 0 && k < 32 && t.mn[k] <= t.mx[k]) {
          if (t.mn[k] < lo) lo = t.mn[k];
          if (t.mx[k] > hi) hi = t.mx[k];
        }
      if (lo <= hi) {
        c.ct[j] = lo;
        c.cb[j] = hi;
      }
    }
  }
  s.ord[s.no++] = i;
  s.dirty = 1;
  return i;
}

// whether another roller is at work where tag t is
function clash(s, t) {
  for (let k = 0; k < NR; k++) {
    if (s.R[k].c < 0) continue;
    const c = s.C[s.R[k].c];
    for (let q = 0; q < 32; q++)
      if (t.mn[q] <= t.mx[q] && q * 2 >= c.x0 - 4 && q * 2 < c.x0 + c.nc * c.pw + 4 && t.mn[q] < c.bot + 6 && t.mx[q] > c.top - 6) return true;
  }
  return false;
}

// a place with no tag on it that still wants paint: the one of eight with the most scraps left lying
function scraps(s, least) {
  let bq = least - 1;
  for (let k = 0; k < 8; k++) {
    const w = 5 + rndi(s, 3), n = 3 + rndi(s, 5), h = 14 + rndi(s, 28);
    const x = rndi(s, W + 6 - n * w) - 3, y = rndi(s, H + 4 - h) - 2;
    const q = crowd(s, x, y, n * w, h);
    if (q <= bq) continue;
    let free = true;
    for (let i = 0; i < NT && free; i++) {
      const t = s.T[i];
      if (t.st === 0 || t.st === 4) continue;
      for (let c = 0; c < 32; c++) if (t.mn[c] <= t.mx[c] && c * 2 >= x && c * 2 < x + n * w && t.mn[c] < y + h && t.mx[c] > y) free = false;
    }
    if (!free) continue;
    bq = q;
    s.q.x = x;
    s.q.y = y;
    s.q.n = n;
    s.q.h = h;
    s.q.w = w;
  }
  return bq >= least;
}

// the row the j-th of the big rollers has come to
const pace = (c, j) => G.a + ((c.pr * (236 + c.tn[j] * 5)) >> 16);

function crew(s, r) {
  if (r.hold > 0) {
    r.hold--;
    return;
  }
  const c = s.C[r.c];
  if (c.big) {
    // the whole crew abreast, each man at his own pace
    let left = 0;
    for (let j = 0; j < c.nc; j++) {
      stroke(c, j, 0);
      const y0 = pace(c, j);
      c.pr += 128;
      let y1 = pace(c, j);
      c.pr -= 128;
      if (y1 > G.b) y1 = G.b;
      for (let y = y0; y < y1; y++) roll(s, r.c, c, j, y, true);
      if (y1 < G.b && y1 < H) left = 1;
    }
    c.pr += 128;
    if (!left) {
      c.done = 1;
      s.wall = r.c;
      s.dirty = 1;
      for (let j = 0; j < c.nc; j++) {
        stroke(c, j, 0);
        weep(s, r.c, c.x0 + j * c.pw, c.pw, G.b - 1);
      }
      r.c = -1;
      for (let k = 0; k < NT; k++) if (s.T[k].st === 4) s.T[k].st = 0;
    }
    return;
  }
  stroke(c, c.j, s.k1);
  c.pr += 420;
  const len = G.b - G.a + 1, down = (c.j & 1) === 0;
  while (c.y < len && c.y << 8 < c.pr) {
    roll(s, r.c, c, c.j, down ? G.a + c.y : G.b - c.y, true);
    c.y++;
  }
  if (c.y < len) return;
  weep(s, r.c, c.x0 + c.j * c.pw + G.x + (((G.b - ((G.a + G.b) >> 1)) * G.s) >> 8), c.pw, G.b);
  c.y = 0;
  c.pr = 0;
  r.hold = 2;
  if (++c.j >= c.nc) {
    c.done = 1;
    r.c = -1;
    if (r.tag >= 0) s.T[r.tag].st = 0;
    r.tag = -1;
    r.hold = 20 + rndi(s, 50);
  }
}

// the crew goes back over rows y0 to y1 with every coat the wall still shows, oldest first
function redo(s, y0, y1) {
  for (let k = 0; k < s.no; k++) {
    const i = s.ord[k], c = s.C[i];
    for (let j = 0; j < c.nc; j++) {
      stroke(c, j, s.k1);
      let a = G.a, b = G.b;
      if (!c.done) {
        if (c.big) b = pace(c, j) - 1;
        else if (j > c.j) break;
        else if (j === c.j) {
          if ((j & 1) === 0) b = a + c.y - 1;
          else a = b - c.y + 1;
        }
      }
      a = a > y0 ? a : y0;
      b = b < y1 - 1 ? b : y1 - 1;
      for (let y = a; y <= b; y++) roll(s, i, c, j, y, false);
    }
  }
}

// ---- runs of paint: c is a can under 16, and 16 more than a coat's slot when it is house paint

function run(s, x, y, len, v, c, w) {
  for (let k = 0; k < ND; k++) {
    const d = s.D[k];
    if (d.on) continue;
    d.on = 1;
    d.x = x;
    d.y = y << 8;
    d.e = (y + len) << 8;
    d.v = v;
    d.c = c;
    d.w = w;
    return;
  }
}

// a stroke of coat i that ends on row y may run from its foot
function weep(s, i, x, w, y) {
  const k4 = s.k4, q = k4 > 0 ? k4 : 0;
  if (rndi(s, 256) >= (k4 < 0 ? (40 * (k4 + 256)) >> 8 : 40 + k4)) return;
  const X = x + 1 + rndi(s, w - 2), len = 4 + rndi(s, 8 + (q >> 3)), v = 26 + rndi(s, 40 + (q >> 3));
  if (X < 0 || X >= W || y < 0 || y >= H - 1) return;
  run(s, X, y, len, v, 16 + i, 1 + (rndi(s, 256) < 60 + q ? 1 : 0));
}

function runs(s) {
  const k4 = s.k4, q = k4 > 0 ? k4 : 0;
  let n = k4 < 0 ? (2 * (k4 + 256)) >> 8 : 2 + ((4 * k4) >> 8);
  for (; n > 0; n--) {
    const p = rndi(s, N - 4 * W), x = p & 63;
    if (s.ta[p] < 170 || s.tc[p] > 15) continue;
    // only from a lower edge, and not beside another run
    let clear = true;
    for (let i = x < 2 ? 0 : x - 2; i <= x + 2 && i < W; i++) {
      const o = p - x + i + 3 * W;
      if (s.ta[o] > 60 && s.tc[o] < 16) clear = false;
    }
    if (!clear) continue;
    const len = 5 + rndi(s, 12 + (q >> 3)) + (q >> 5), v = 40 + rndi(s, 50 + (q >> 2));
    run(s, x, p >> 6, len, v, s.tc[p], 1 + (rndi(s, 256) < q ? 1 : 0));
  }
  for (let k = 0; k < ND; k++) {
    const d = s.D[k];
    if (!d.on) continue;
    let v = ((d.e - d.y) >> 5) + 14;
    v = v > d.v ? d.v : v;
    const y0 = d.y >> 8, o = (y0 << 6) + d.x, coat = d.c - 16;
    if (coat >= 0 ? s.pid[o] !== coat : s.tc[o] > 15 && s.ta[o] > 0) {
      d.on = 0; // rolled over
      continue;
    }
    d.y += v;
    const y1 = d.y >> 8;
    for (let y = y0 + 1; y <= y1 && y < H; y++)
      for (let x = d.x; x < d.x + d.w && x < W; x++) {
        const p = (y << 6) + x;
        if (coat < 0) {
          if (s.tc[p] < 16 && s.ta[p] > 200 && s.tc[p] !== d.c) d.y = d.e; // into another tag
          else ink(s, p, 225, d.c);
          continue;
        }
        if (s.pid[p] !== coat) {
          s.cnt[s.pid[p]]--;
          s.cnt[coat]++;
          s.pid[p] = coat;
        }
        s.sh[p] = x === d.x ? 200 : 188;
        if (s.ta[p] > 0 && s.tc[p] < 48) s.tc[p] += 16;
      }
    if (d.y >= d.e || y1 >= H - 1) d.on = 0;
  }
}

function tick(s) {
  let wr = 0, sit = 0, free = -1;
  for (let k = 0; k < NT; k++) {
    const t = s.T[k];
    if (t.st === 1) {
      write(s, t);
      wr++;
      if (t.st === 2) t.wait = 90 + rndi(s, 260);
    } else if (t.st === 2) {
      sit++;
      t.wait--;
    } else if (t.st === 0) free = k;
  }
  let big = 0, busy = 0;
  for (let k = 0; k < NR; k++)
    if (s.R[k].c >= 0) {
      busy++;
      if (s.C[s.R[k].c].big) big = 1;
    }
  // a can comes up
  if (s.next > 0) s.next--;
  else if (!big && free >= 0 && s.k2 >= 64 && wr < (s.k2 + 255) >> 8 && s.bigIn > 0) {
    scrawl(s, s.T[free]);
    s.next = 20 + rndi(s, tdiv(46000, s.k2));
  }
  // once in a while the whole wall
  if (s.bigIn > 0) s.bigIn--;
  else if (!big && busy === 0) {
    const i = mix(s, null, 1);
    if (i >= 0) {
      s.R[0].c = i;
      s.R[0].tag = -1;
      s.R[0].hold = 30;
      for (let k = 0; k < NT; k++) if (s.T[k].st) s.T[k].st = 4;
      s.bigIn = 60 * (70 + rndi(s, 60));
      big = 1;
    }
  }
  const men = s.k2 > 640 ? 3 : 2;
  for (let k = 0; k < NR; k++) {
    const r = s.R[k];
    if (r.c >= 0) {
      crew(s, r);
      continue;
    }
    if (r.hold > 0) {
      r.hold--;
      continue;
    }
    if (big || k >= men || s.bigIn === 0) continue;
    let b = -1;
    for (let q = 0; q < NT; q++)
      if (s.T[q].st === 2 && s.T[q].wait <= 0 && (b < 0 || s.T[q].wait < s.T[b].wait) && !clash(s, s.T[q])) b = q;
    if (b >= 0) {
      const i = mix(s, s.T[b], 0);
      if (i < 0) continue;
      s.T[b].st = 3;
      r.c = i;
      r.tag = b;
      s.idle = 0;
    } else if (++s.idle > 60) {
      s.idle = 0;
      if (!scraps(s, sit + wr > 0 ? 10 : 0)) continue;
      const i = mix(s, null, 0);
      if (i < 0) continue;
      r.c = i;
      r.tag = -1;
    }
  }
  for (let k = 0; k < s.no; k++) {
    const c = s.C[s.ord[k]];
    if (c.done && c.age < 240) {
      c.age++;
      s.dirty = 1;
    }
  }
  runs(s);
}

// whether nothing has gone over the bubbles of tag t
function whole(s, t) {
  if (t.kind === 0) return false;
  for (let b = 0; b < t.nb; b++) {
    if (t.cx[b] < 4 || t.cx[b] >= W - 4 || t.cy[b] < 4 || t.cy[b] >= H - 4) return false;
    for (let k = -1; k < 2; k++) {
      const p = ((t.cy[b] + ((k * t.by[b]) >> 1)) << 6) + t.cx[b] - ((k * t.by[b] * t.sk) >> 9);
      if (p < 0 || p >= N || s.ta[p] < 200 || s.tc[p] > 15 || (s.tc[p] !== t.c && s.tc[p] !== t.c2)) return false;
    }
  }
  return true;
}

// a good moment to open on: bubbles that no roller has reached, and a can at work
function fair(s) {
  let up = 0, fat = -1;
  for (let k = 0; k < NT; k++) {
    if (s.T[k].st === 1) up++;
    if (s.T[k].st === 2 && whole(s, s.T[k]) && !clash(s, s.T[k])) fat = k;
  }
  if (s.k2 < 64) return true;
  if (s.bigIn < 900 || up < 1 || fat < 0) return false;
  s.T[fat].wait = 400; // and the crew lets it stand a while
  return true;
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
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.bigIn = 60 * 185;
    s.g1 = s.k1;
    s.cnt[0] = N;
    const i = mix(s, null, 1), c = s.C[i];
    c.top = -2;
    c.bot = H + 2;
    for (let j = 0; j < c.nc; j++) {
      stroke(c, j, 0);
      for (let y = 0; y < H; y++) roll(s, i, c, j, y, false);
    }
    c.done = 1;
    c.age = 240;
    s.wall = i;
    for (let k = 0; k < WARM; k++) tick(s);
    for (let k = 0; k < 6000 && !fair(s); k++) tick(s);
    s.bigIn = 60 * (25 + rndi(s, 40));
    s.init = 1;
  }
  // a turn of Cover sends the crew back over the wall from the top, eight rows a frame
  if (s.k1 !== s.g1) {
    s.g1 = s.k1;
    s.redo = 0;
  }
  if (s.redo < H) {
    redo(s, s.redo, s.redo + 8);
    s.redo += 8;
  }
  if (s.k3 !== s.g3) {
    s.g3 = s.k3;
    s.dirty = 1;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the lamp: a pool of light up on the right
const GX = new Int32Array(W), GY = new Int32Array(H);
for (let x = 0; x < W; x++) {
  const d = x - 38;
  GX[x] = tdiv(256 * 900, 900 + d * d);
}
for (let y = 0; y < H; y++) {
  const d = y - 40;
  GY[y] = tdiv(256 * 3600, 3600 + d * d);
}

const byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// how light a stroke lies, pulled together or apart by Mismatch
const TONE = new Uint8Array(256);
const DARK = [0, 112, 40, 144];

function tins(s) {
  s.dirty = 0;
  const w = s.C[s.wall], k3 = s.k3;
  const m = k3 < 0 ? 200 + ((184 * k3) >> 8) : 200 + ((260 * k3) >> 8);
  const gn = k3 < 0 ? 256 + ((180 * k3) >> 8) : 256 + ((520 * k3) >> 8);
  for (let v = 0; v < 256; v++) TONE[v] = byte(196 + (((v - 196) * gn) >> 8));
  for (let k = 0; k < s.no; k++) {
    const i = s.ord[k], c = s.C[i], q = c.big ? 256 : m;
    // the further from the wall the more a tin is dark or light, slot by slot
    const dk = c.big || k3 < 0 ? 256 : 256 - ((DARK[i & 3] * k3) >> 8);
    const wet = ((c.done ? 208 + ((48 * c.age) >> 8) + 3 : 208) * dk) >> 8;
    const r = byte(w.r + (((c.r - w.r) * q) >> 8)), g = byte(w.g + (((c.g - w.g) * q) >> 8)), b = byte(w.b + (((c.b - w.b) * q) >> 8));
    s.col[i] = ((((r * wet) >> 8) << 16) | (((g * wet) >> 8) << 8) | ((b * wet) >> 8)) >>> 0;
  }
}

// a dot of a tool: 0 steel, 1 its shade, 2 the grip
const TOOL = [[226, 230, 236], [26, 20, 30], [236, 70, 40]];
function dot(display, x, y, k) {
  if (x >= 0 && x < W && y >= 0 && y < H) display.setPixel(x, y, TOOL[k][0], TOOL[k][1], TOOL[k][2]);
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  if (s.dirty) tins(s);
  const k4 = s.k4;
  const TH = [256, 0, 0, 0];
  for (let d = 0; d < 3; d++) TH[d + 1] = k4 < 0 ? THRU[1][d] + (((THRU[1][d] - THRU[0][d]) * k4) >> 8) : THRU[1][d] + (((THRU[2][d] - THRU[1][d]) * k4) >> 8);
  for (let y = 0, p = 0; y < H; y++) {
    const gy = GY[y];
    for (let x = 0; x < W; x++, p++) {
      const L = 208 + ((GX[x] * gy) >> 9);
      let m = (TONE[s.sh[p]] * L) >> 8;
      m = m > 256 ? 256 : m;
      const c = s.col[s.pid[p]];
      let rb = (Math.imul(c & 0xff00ff, m) >>> 8) & 0xff00ff, g = ((c & 0xff00) * m) >>> 8 & 0xff00;
      const a = s.ta[p];
      if (a > 0) {
        const t = s.tc[p], e = (a * TH[t >> 4]) >> 8;
        if (e > 3) {
          const n = CANP[t & 15], f = 256 - e;
          rb = ((Math.imul(rb, f) >>> 8) & 0xff00ff) + ((Math.imul(n & 0xff00ff, e) >>> 8) & 0xff00ff);
          g = (((g * f) >>> 8) & 0xff00) + ((((n & 0xff00) * e) >>> 8) & 0xff00);
        }
      }
      display.setPixel(x, y, rb >>> 16, g >>> 8, rb & 255);
    }
  }
  // the cans, held just off the wall: a nozzle, a cap in the paint's own colour and a steel can with a band
  for (let k = 0; k < NT; k++) {
    const t = s.T[k];
    if (t.st !== 1) continue;
    const X = t.kind === 1 && t.part === 0 ? t.cx[t.b] + (sin(t.i * 60) >> 6) : (t.px >> 8) + 1, Y = (t.py >> 8) + 1, n = CANS[t.c];
    dot(display, X, Y, 0);
    dot(display, X + 1, Y, 0);
    for (let q = 1; q < 9; q++) {
      for (let x = X - 1; x < X + 3; x++) {
        if (q > 2 && q !== 5) dot(display, x, Y + q, 0);
        else if (x >= 0 && x < W && Y + q >= 0 && Y + q < H) display.setPixel(x, Y + q, n[0], n[1], n[2]);
      }
      dot(display, X + 3, Y + q, 1);
    }
  }
  // the rollers, each on its wire arm and its pole
  for (let k = 0; k < NR; k++) {
    const r = s.R[k];
    if (r.c < 0) continue;
    const c = s.C[r.c], col = s.col[r.c];
    for (let j = c.big ? 0 : c.j; j < (c.big ? c.nc : c.j + 1); j++) {
      stroke(c, j, s.k1);
      let y;
      if (c.big) y = pace(c, j);
      else y = (c.j & 1) === 0 ? G.a + c.y : G.b - c.y;
      const xa = c.x0 + j * c.pw + G.x + (((y - ((G.a + G.b) >> 1)) * G.s) >> 8);
      for (let q = -1; q <= 1; q++) {
        const Y = y + q;
        if (Y < 0 || Y >= H) continue;
        const f = q < 0 ? 380 : q === 0 ? 300 : 150, ad = q < 0 ? 40 : q === 0 ? 14 : 0;
        for (let x = xa < 0 ? 0 : xa; x < xa + G.w && x < W; x++)
          display.setPixel(x, Y, byte((((col >>> 16) * f) >> 8) + ad), byte(((((col >> 8) & 255) * f) >> 8) + ad), byte((((col & 255) * f) >> 8) + ad));
      }
      const cx = xa + ((G.w - 1) >> 1), ex = xa + G.w;
      if (!c.big) {
        for (let q = 0; q < 4; q++) dot(display, ex, y + q, 0);
        for (let x = cx; x < ex; x++) dot(display, x, y + 4, 0);
      }
      for (let q = c.big ? 2 : 5; q < 17; q++) {
        dot(display, cx, y + q, q < 11 ? 0 : 2);
        dot(display, cx + 1, y + q, q < 11 ? 1 : 2);
      }
    }
  }
}
