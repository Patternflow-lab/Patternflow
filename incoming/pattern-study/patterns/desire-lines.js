// ===== Patternflow pattern =====
// Title:   Desire Lines
// Family:  desireline
// Idea:    People crossing a lawn of fallen leaves between gates in its hedge each head for their own gate but lean toward ground already trodden bare, so the leaves are kicked aside into dark paths that pull more feet onto them, the paths merge into a few shared trunks that fork where the ways part, and when a gate is locked and another opened the old shortcut fills with fresh yellow leaves while a new one is worn across.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Dirk Helbing, Joachim Keltsch and Péter Molnár, Modelling the evolution of human trail systems, Nature 388 (1997); original, pattern round 611
// Round:   611
// ===============================
// @matrix 64x128
// @knobs Habit=-1..1, Gates=0..4, Leaffall=-1..1, Rush=-1..1
//
// Knob 1: Habit. How much a walker gives up going straight to keep to trodden ground. At -1 everyone walks the straight line to their gate and the lawn is crossed by a fan of chords, one between every two gates; in the middle the chords lean together and meet in a few forks; at 1 the paths gather into a few winding trunks that everyone shares, long detours and all.
// Knob 2: Gates. How many gates the hedge has, from three to seven. More gates bring more walkers and a finer net; turning it down locks the last gates and their paths fill in.
// Knob 3: Leaffall. How fast leaves come down. At -1 hardly any fall and every way anyone has gone stays bare a long time, a web of old and new paths; at 1 they fall so fast that only the busiest trunks stay open and a path left alone is yellow again in seconds.
// Knob 4: Rush. How many of the walkers go to or come from one busy gate. At -1 every gate is as busy as any other; at 1 more than half the trips run through one gate and the net becomes a star of trunks round it.
//
// The lawn is seen from straight above, carpeted with fallen leaves, brown and rust and ochre, inside
// a dark hedge with gaps for gates. Each walker comes in at one gate and heads for another. Its
// heading is the straight line to its gate plus a pull toward the trodden ground a few steps ahead,
// across the way it is going; the pull is the slope of the wear smoothed over a few LEDs, as in
// Helbing's active walker model. Every step kicks the leaves off the ground under the walker and
// a foot's width either side, so bare earth shows through; falling leaves cover it again at a
// steady rate. A path is ground walked faster than the leaves come down, and that is the whole of
// what makes the net. The leaves kicked aside lie yellow along the paths' edges, and the leaves that
// fall on bare ground are new ones, bright yellow, browning over a minute, so a shortcut no one takes
// any more stays on the lawn as a yellow line for a while after it has closed.
//
// Every eighty seconds or so one gate is locked and another opened somewhere else in the hedge, so the
// net never settles for good: walkers bound for the new gate cut across the leaves, the old paths that
// led to the locked one go yellow, and the trunks swing round to the new ways. Now and then a gust
// lays a drift of new leaves across part of the lawn and half buries the paths under it, and the
// walkers wear through it again. Over all of it sun and cloud shadow drift slowly down and across.
//
// The device twin, desire-lines.h, draws the same frames: every number is an integer, the walkers'
// headings are normalised with an exact integer square root, the wear lives on a grid of every other
// LED and is spread back over the LEDs between, and the random generator is a xorshift seeded from
// two 32-bit draws.

const W = 64, H = 128;
const GW = 32, GH = 64, NG = GW * GH; // the wear's grid: one cell for every 2 by 2 LEDs
const TICK = 16667; // 60 ticks a second
const ND = 7; // gate slots
const NW = 28; // walker slots
const PER = 320; // the hedge's length that can hold a gate, px: each side less 8 px at each corner
const MOVE = 4800; // ticks between one gate locked and another opened
// sixteen ways a gust can blow, Q14
const GC = [16384, 15137, 11585, 6270, 0, -6270, -11585, -15137, -16384, -15137, -11585, -6270, 0, 6270, 11585, 15137];
const GS = [0, 6270, 11585, 15137, 16384, 15137, 11585, 6270, 0, -6270, -11585, -15137, -16384, -15137, -11585, -6270];
const A_GUST = [2400, 1200, 600]; // ticks between gusts, about

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);

// floor(sqrt(n)) for n under 2^31, bit by bit
function isqrt(v) {
  let r = 0, b = 1 << 30;
  while (b > v) b >>>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >>> 1) + b;
    } else r >>>= 1;
    b >>>= 2;
  }
  return r;
}

// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

const A_HABIT = [0, 7680, 30720]; // Q8 of the pull of trodden ground: 0, 30, 120
const A_FALL = [48, 184, 736]; // Q16 of the wear the leaves cover in four ticks
const A_RUSH = [0, 51, 141]; // Q8 of the trips that go through the busy gate

// a fixed generator for the leaves on the ground, the same as the device's
let trs = 0x9e3779b9;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}

// the carpet: drifts of old leaves in broad patches of colour, and over them single leaves, each a small
// ellipse halfway between its own colour and the patch's, laid one over another
const PATCH = [
  [125, 68, 35],
  [108, 65, 38],
  [152, 105, 42],
  [135, 52, 32],
];
const PAL = [
  [152, 75, 32],
  [172, 68, 35],
  [185, 115, 42],
  [125, 62, 30],
  [175, 58, 38],
  [195, 145, 52],
];
const LR = new Uint8Array(W * H), LG = new Uint8Array(W * H), LB = new Uint8Array(W * H);
{
  trs = 0x9e3779b9;
  // the patches: a colour every 8 LEDs, blended between
  const PC = new Int32Array(9 * 17);
  for (let k = 0; k < 9 * 17; k++) PC[k] = trnd() % 4;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y >> 3) * 9 + (x >> 3), wx = (x & 7) * 32, wy = (y & 7) * 32;
      const a = PATCH[PC[i]], b = PATCH[PC[i + 1]], c = PATCH[PC[i + 9]], d = PATCH[PC[i + 10]];
      const o = y * W + x;
      for (let ch = 0; ch < 3; ch++) {
        const t = a[ch] + (((b[ch] - a[ch]) * wx) >> 8);
        const u = c[ch] + (((d[ch] - c[ch]) * wx) >> 8);
        const v = t + (((u - t) * wy) >> 8) - 4 + (trnd() % 9);
        if (ch === 0) LR[o] = v;
        else if (ch === 1) LG[o] = v;
        else LB[o] = v;
      }
    }
  for (let k = 0; k < 900; k++) {
    const cx = trnd() % W, cy = trnd() % H;
    const c = PAL[trnd() % 6];
    const rx = 1 + (trnd() % 2), ry = 1 + (trnd() % 3);
    const sh = 216 + (trnd() % 40);
    const rr = rx * rx * ry * ry + ((rx * ry) >> 1);
    const o0 = cy * W + cx;
    const br = (c[0] + LR[o0]) >> 1, bg = (c[1] + LG[o0]) >> 1, bb = (c[2] + LB[o0]) >> 1;
    for (let dy = -ry; dy <= ry; dy++)
      for (let dx = -rx; dx <= rx; dx++) {
        const q = dx * dx * ry * ry + dy * dy * rx * rx;
        if (q > rr) continue;
        const x = cx + dx, y = cy + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        // the leaf's rim a little darker than its middle
        const s = q * 4 > rr * 3 ? (sh * 224) >> 8 : sh;
        const o = y * W + x;
        LR[o] = (br * s) >> 8;
        LG[o] = (bg * s) >> 8;
        LB[o] = (bb * s) >> 8;
      }
  }
}

// the light: sun and cloud shadow drifting over the lawn, a field of 16 by 16 values one every 16 LEDs,
// wrapping round, that the wind carries slowly down and across
const LT = new Int32Array(256);
for (let k = 0; k < 256; k++) LT[k] = trnd() % 256;

// where an LED sits between the grid's cells, per axis: the lower cell and the upper one's weight, Q8
const IX = new Int32Array(W), WX = new Int32Array(W), IY = new Int32Array(H), WY = new Int32Array(H);
for (let x = 0; x < W; x++) {
  let c = x * 128 - 64; // the LED's middle in cells, Q8
  if (c < 0) c = 0;
  let i = c >> 8;
  if (i > GW - 2) i = GW - 2;
  IX[x] = i;
  WX[x] = c - (i << 8) > 256 ? 256 : c - (i << 8);
}
for (let y = 0; y < H; y++) {
  let c = y * 128 - 64;
  if (c < 0) c = 0;
  let i = c >> 8;
  if (i > GH - 2) i = GH - 2;
  IY[y] = i;
  WY[y] = c - (i << 8) > 256 ? 256 : c - (i << 8);
}

const COAT = [
  [236, 226, 200],
  [70, 150, 235],
  [30, 190, 170],
  [150, 96, 224],
  [235, 96, 156],
];
const GOLD = [236, 172, 36];
const EARTH = [54, 40, 30];
const HEDGE = [18, 46, 24];
const HEAD = [70, 46, 34];
// a walker's three by three: corners, coat and head, and its shadow's darkening
const PART = [0, 1, 0, 1, 2, 1, 0, 1, 0];
const SHADE = [184, 120, 184, 120, 120, 120, 184, 120, 184];

function newState() {
  return {
    init: 0,
    lit: 0, // the light laid on every LED yet
    lt: 0, // and the tick it was last laid on
    acc: 0,
    rs: 1,
    t: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    nd: 5,
    G: new Int32Array(NG), // wear, Q16: 0 a full carpet of leaves, 65535 bare earth
    V: new Int32Array(NG), // the wear smoothed, as a walker feels it
    F: new Int32Array(NG), // how much of the cover is new leaves, Q16
    TB: new Int32Array(NG),
    U: new Int32Array(ND), // each gate's place along the hedge, px
    DX: new Int32Array(ND), // and where a walker comes in or goes out there, Q8
    DY: new Int32Array(ND),
    X: new Int32Array(NW),
    Y: new Int32Array(NW),
    D: new Int32Array(NW), // the gate it is going to
    S: new Int32Array(NW), // its pace, Q8 px a tick
    C: new Int32Array(NW), // its coat
    ON: new Int32Array(NW),
    mv: MOVE,
    gn: 300, // ticks to the next gust
    gt: 0, // ticks left of this one
    gx: 0, // where its drift lies, cells
    gy: 0,
    gd: 0, // which way it blows
    ga: 1, // the drift's length and breadth, cells
    gb: 1,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// a gate's place along the hedge, px, to the point inside the gap where walkers come and go, Q8
function gatePoint(s, d) {
  const u = s.U[d];
  let x, y;
  if (u < 48) {
    x = 8 + u;
    y = 1;
  } else if (u < 160) {
    x = 62;
    y = 8 + u - 48;
  } else if (u < 208) {
    x = 55 - (u - 160);
    y = 126;
  } else {
    x = 1;
    y = 119 - (u - 208);
  }
  s.DX[d] = (x << 8) + 128;
  s.DY[d] = (y << 8) + 128;
}

// the distance between two places along the hedge, the short way round
function hedgeGap(a, b) {
  let d = a - b;
  if (d < 0) d = -d;
  return d > PER - d ? PER - d : d;
}

// a new place for gate d, the best of a few tries at keeping clear of the gates already there
function placeGate(s, d, upto) {
  let best = 0, bu = 0;
  for (let t = 0; t < 12; t++) {
    const u = rndi(s, PER);
    let m = PER;
    for (let e = 0; e < upto; e++) {
      if (e === d) continue;
      const g = hedgeGap(u, s.U[e]);
      if (g < m) m = g;
    }
    if (m > best) {
      best = m;
      bu = u;
    }
  }
  s.U[d] = bu;
  gatePoint(s, d);
}

function pickGate(s, not) {
  const rush = at3(A_RUSH, s.k4);
  for (let t = 0; t < 16; t++) {
    const d = rndi(s, 256) < rush ? 0 : rndi(s, s.nd);
    if (d !== not) return d;
  }
  return not === 0 ? 1 : 0;
}

function spawn(s, i) {
  const a = pickGate(s, -1);
  s.D[i] = pickGate(s, a);
  s.X[i] = s.DX[a];
  s.Y[i] = s.DY[a];
  s.S[i] = 108 + rndi(s, 32);
  s.C[i] = rndi(s, 5);
  s.ON[i] = 1;
}

// the wear smoothed over a few cells, (1 2 3 4 3 2 1) / 16 each way, as a walker feels it ahead
function smooth(s) {
  const G = s.G, T = s.TB, V = s.V;
  for (let y = 0; y < GH; y++) {
    const r = y * GW;
    for (let x = 0; x < GW; x++) {
      let a = 0;
      for (let d = -3; d <= 3; d++) {
        let xx = x + d;
        xx = xx < 0 ? 0 : xx > GW - 1 ? GW - 1 : xx;
        a += G[r + xx] * (4 - (d < 0 ? -d : d));
      }
      T[r + x] = a >> 4;
    }
  }
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      let a = 0;
      for (let d = -3; d <= 3; d++) {
        let yy = y + d;
        yy = yy < 0 ? 0 : yy > GH - 1 ? GH - 1 : yy;
        a += T[yy * GW + x] * (4 - (d < 0 ? -d : d));
      }
      V[y * GW + x] = a > 65535 ? a >> 4 : 0;
    }
}

// one foot's worth of leaves kicked off the ground at Q8 (x, y), shared over the four cells round it
function tread(s, x, y, amt) {
  const cx = (x >> 1) - 128, cy = (y >> 1) - 128;
  const x0 = cx >> 8, y0 = cy >> 8, fx = cx & 255, fy = cy & 255;
  for (let k = 0; k < 4; k++) {
    const gx = x0 + (k & 1), gy = y0 + (k >> 1);
    if (gx < 0 || gx >= GW || gy < 0 || gy >= GH) continue;
    const wx = k & 1 ? fx : 256 - fx, wy = k >> 1 ? fy : 256 - fy;
    const w = (wx * wy) >> 8; // Q8 share
    const o = gy * GW + gx;
    const g = s.G[o];
    s.G[o] = g + ((((65535 - g) * amt) >> 8) * w >> 8);
  }
}

function tick(s) {
  s.t++;
  const G = s.G, F = s.F, V = s.V;
  // a gate locked and another opened
  s.mv--;
  if (s.mv <= 0) {
    s.mv = MOVE - 300 + rndi(s, 600);
    const d = rndi(s, s.nd);
    placeGate(s, d, s.nd);
  }
  // a gust: for half a second it blows a drift of new leaves over part of the lawn, half covering the paths
  s.gn--;
  if (s.gn <= 0) {
    const iv = at3(A_GUST, s.k3);
    s.gn = (iv >> 1) + rndi(s, iv);
    s.gt = 30;
    s.gx = 3 + rndi(s, GW - 6);
    s.gy = 4 + rndi(s, GH - 8);
    s.gd = rndi(s, 16);
    s.ga = 9 + rndi(s, 8);
    s.gb = 3 + rndi(s, 4);
  }
  if (s.gt > 0) {
    s.gt--;
    const c = GC[s.gd], sn = GS[s.gd];
    const ia = tdiv(65536, s.ga * s.ga), ib = tdiv(65536, s.gb * s.gb);
    for (let y = s.gy - s.ga; y <= s.gy + s.ga; y++) {
      if (y < 0 || y >= GH) continue;
      for (let x = s.gx - s.ga; x <= s.gx + s.ga; x++) {
        if (x < 0 || x >= GW) continue;
        const dx = x - s.gx, dy = y - s.gy;
        const al = (dx * c + dy * sn) >> 8, ac = (dy * c - dx * sn) >> 8; // Q6 cells
        const q = (((al * al) >> 4) * ia + ((ac * ac) >> 4) * ib) >> 16; // Q8, 256 at the drift's edge
        if (q >= 256) continue;
        const w = ((256 - q) * (256 - q)) >> 8;
        const o = y * GW + x;
        const f = F[o] + w * 5;
        F[o] = f > 65535 ? 65535 : f;
        G[o] -= (G[o] * w) >> 14;
      }
    }
  }
  // leaves fall: the wear is covered at a steady rate, the new cover is new leaves, and new leaves brown
  if ((s.t & 3) === 0) {
    const fall = at3(A_FALL, s.k3);
    for (let o = 0; o < NG; o++) {
      const g = G[o];
      if (g > 0) {
        const c = (g * fall + 65535) >> 16;
        const ng = g - c > 1535 ? g - c : 0;
        G[o] = ng;
        let f = F[o] + (g - ng);
        F[o] = f > 65535 ? 65535 : f;
      }
      const f = F[o];
      if (f > 0) {
        const nf = f - ((f * 160 + 65535) >> 16);
        F[o] = nf > 6143 ? nf : 0;
      }
    }
  }
  if ((s.t & 7) === 0) smooth(s);
  const habit = at3(A_HABIT, s.k1);
  const nw = 4 * s.nd;
  for (let i = 0; i < NW; i++) {
    if (i >= nw) {
      s.ON[i] = 0;
      continue;
    }
    if (!s.ON[i] || s.D[i] >= s.nd) spawn(s, i);
    const d = s.D[i];
    let dx = s.DX[d] - s.X[i], dy = s.DY[d] - s.Y[i];
    const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    if (ax < 384 && ay < 384) {
      spawn(s, i);
      continue;
    }
    // the straight way to its gate, Q14
    const sh = ax > 16383 || ay > 16383 ? 4 : 0;
    dx >>= sh;
    dy >>= sh;
    const dl = isqrt(dx * dx + dy * dy) || 1;
    const ex = tdiv(dx * 16384, dl), ey = tdiv(dy * 16384, dl);
    // the slope of the trodden ground six LEDs ahead, across that way
    let gx = (s.X[i] + tdiv(ex * 6, 64)) >> 9, gy = (s.Y[i] + tdiv(ey * 6, 64)) >> 9;
    gx = gx < 1 ? 1 : gx > GW - 2 ? GW - 2 : gx;
    gy = gy < 1 ? 1 : gy > GH - 2 ? GH - 2 : gy;
    const o = gy * GW + gx;
    let vx = (V[o + 1] - V[o - 1]) >> 1, vy = (V[o + GW] - V[o - GW]) >> 1;
    const al = (vx * ex + vy * ey) >> 14;
    vx -= (al * ex) >> 14;
    vy -= (al * ey) >> 14;
    let ux = ex + ((habit * (vx >> 2)) >> 8), uy = ey + ((habit * (vy >> 2)) >> 8);
    // keep the sum small enough to square
    let m = ux < 0 ? -ux : ux;
    const my = uy < 0 ? -uy : uy;
    if (my > m) m = my;
    while (m > 32767) {
      ux >>= 1;
      uy >>= 1;
      m >>= 1;
    }
    const ul = isqrt(ux * ux + uy * uy) || 1;
    s.X[i] += tdiv(ux * s.S[i], ul);
    s.Y[i] += tdiv(uy * s.S[i], ul);
    // a foot either side of the line it walks
    const px = tdiv(-uy * 384, ul), py = tdiv(ux * 384, ul);
    tread(s, s.X[i], s.Y[i], 3);
    tread(s, s.X[i] + px, s.Y[i] + py, 2);
    tread(s, s.X[i] - px, s.Y[i] - py, 2);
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
  let ci = (s.k2 + 128) >> 8;
  ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
  s.nd = 3 + ci;
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let d = 0; d < ND; d++) placeGate(s, d, d);
    // people have been crossing the lawn a while when the panel opens
    for (let t = 0; t < 6000; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the frame
const FR = new Uint8Array(W * H), FG = new Uint8Array(W * H), FB = new Uint8Array(W * H);

// the ground's bareness and yellow between two rows of the grid, for one row of LEDs
const RE = new Int32Array(GW), RQ = new Int32Array(GW), RZ = new Int32Array(GW);
// the light's field down one row of LEDs, and where each column sits across it
const RL = new Int32Array(16), KL = new Int32Array(W), WL = new Int32Array(W);
// the light on each LED less 232, Q8, relit every eighth tick: it moves a sixteenth of an LED between
const ML = new Uint8Array(W * H);

// one row of LEDs relit
function light(y, oy) {
  const p = ((y << 8) + oy) & 65535, f = (p >> 4) & 255;
  const wy = (f * f * (768 - 2 * f)) >> 16;
  const r0 = (p >> 12) << 4, r1 = (((p >> 12) + 1) & 15) << 4;
  for (let j = 0; j < 16; j++) RL[j] = LT[r0 + j] + (((LT[r1 + j] - LT[r0 + j]) * wy) >> 8);
  for (let x = 0; x < W; x++) {
    const la = RL[KL[x]], lb = RL[(KL[x] + 1) & 15];
    ML[y * W + x] = ((la + (((lb - la) * WL[x]) >> 8)) * 72) >> 8;
  }
}

// one LED of the hedge, unless a gate's gap is there
function hedge(s, x, y) {
  let u = -1;
  if (y <= 1 && x >= 8 && x < 56) u = x - 8;
  else if (x >= W - 2 && y >= 8 && y < 120) u = 48 + y - 8;
  else if (y >= H - 2 && x >= 8 && x < 56) u = 160 + 55 - x;
  else if (x <= 1 && y >= 8 && y < 120) u = 208 + 119 - y;
  if (u >= 0) for (let d = 0; d < s.nd; d++) if (hedgeGap(u, s.U[d]) <= 3) return;
  const o = y * W + x;
  const t = (LR[o] * 3) >> 5;
  FR[o] = HEDGE[0] + (t >> 1);
  FG[o] = HEDGE[1] + t;
  FB[o] = HEDGE[2] + (t >> 1);
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const G = s.G, V = s.V, F = s.F;
  // the light has moved half an LED a second across and a quarter down
  const ox = (s.t & 32767) << 1, oy = s.t & 65535;
  for (let x = 0; x < W; x++) {
    const p = ((x << 8) + ox) & 65535, f = (p >> 4) & 255;
    KL[x] = p >> 12;
    WL[x] = (f * f * (768 - 2 * f)) >> 16;
  }
  if (!s.lit || s.t - s.lt >= 8) {
    s.lit = 1;
    s.lt = s.t;
    for (let y = 0; y < H; y++) light(y, oy);
  }
  for (let y = 0; y < H; y++) {
    // down the row's two lines of cells first: how bare the ground is, and how much yellow is on it, new
    // leaves and the leaves kicked aside that heap up along a path's edges
    const i0 = IY[y] * GW, wy = WY[y];
    for (let c = 0; c < GW; c++) {
      const a = i0 + c, b = a + GW;
      const g = G[a] + (((G[b] - G[a]) * wy) >> 8);
      const v = V[a] + (((V[b] - V[a]) * wy) >> 8);
      const f = F[a] + (((F[b] - F[a]) * wy) >> 8);
      let e = (g * 9) >> 10;
      e = e > 255 ? 255 : e;
      let q = f >> 9;
      const h = v * 2 - g;
      if (h > 8191) q += (h > 65535 ? 65535 : h) >> 10;
      q = q > 3 ? q : 0;
      RE[c] = e;
      RQ[c] = q;
      RZ[c] = e | q;
    }
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const i = IX[x], wx = WX[x];
      // the light on this LED, from cloud shadow at 232 to full sun at 303, Q8
      const m = 232 + ML[o];
      if ((RZ[i] | RZ[i + 1]) === 0) {
        // leaves no one has walked on lately: never brighter than 195, so never past 255 in the sun
        FR[o] = (LR[o] * m) >> 8;
        FG[o] = (LG[o] * m) >> 8;
        FB[o] = (LB[o] * m) >> 8;
        continue;
      }
      const e = RE[i] + (((RE[i + 1] - RE[i]) * wx) >> 8);
      const q = RQ[i] + (((RQ[i + 1] - RQ[i]) * wx) >> 8);
      let r = LR[o], gg = LG[o], b = LB[o];
      if (q > 0) {
        r += ((GOLD[0] - r) * q) >> 8;
        gg += ((GOLD[1] - gg) * q) >> 8;
        b += ((GOLD[2] - b) * q) >> 8;
      }
      // bare earth where the leaves are gone
      if (e > 0) {
        r += ((EARTH[0] - r) * e) >> 8;
        gg += ((EARTH[1] - gg) * e) >> 8;
        b += ((EARTH[2] - b) * e) >> 8;
      }
      r = (r * m) >> 8;
      gg = (gg * m) >> 8;
      b = (b * m) >> 8;
      FR[o] = r > 255 ? 255 : r;
      FG[o] = gg > 255 ? 255 : gg;
      FB[o] = b > 255 ? 255 : b;
    }
  }
  // the hedge, with a gap at each gate
  for (let x = 0; x < W; x++) {
    hedge(s, x, 0);
    hedge(s, x, 1);
    hedge(s, x, H - 2);
    hedge(s, x, H - 1);
  }
  for (let y = 2; y < H - 2; y++) {
    hedge(s, 0, y);
    hedge(s, 1, y);
    hedge(s, W - 2, y);
    hedge(s, W - 1, y);
  }
  // the walkers seen from above, a head in a round of coat, each with its shadow down and to the right
  const nw = 4 * s.nd;
  for (let i = 0; i < nw; i++) {
    if (!s.ON[i]) continue;
    const cx = s.X[i] >> 8, cy = s.Y[i] >> 8;
    for (let k = 0; k < 9; k++) {
      const x = cx + (k % 3), y = cy + ((k / 3) | 0);
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const o = y * W + x, m = SHADE[k];
      FR[o] = (FR[o] * m) >> 8;
      FG[o] = (FG[o] * m) >> 8;
      FB[o] = (FB[o] * m) >> 8;
    }
    const c = COAT[s.C[i]];
    for (let k = 0; k < 9; k++) {
      const x = cx - 1 + (k % 3), y = cy - 1 + ((k / 3) | 0);
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const o = y * W + x, part = PART[k];
      if (part === 0) {
        // the round's corners, half ground
        FR[o] = (FR[o] + c[0]) >> 1;
        FG[o] = (FG[o] + c[1]) >> 1;
        FB[o] = (FB[o] + c[2]) >> 1;
      } else if (part === 1) {
        FR[o] = c[0];
        FG[o] = c[1];
        FB[o] = c[2];
      } else {
        FR[o] = HEAD[0];
        FG[o] = HEAD[1];
        FB[o] = HEAD[2];
      }
    }
  }
  for (let o = 0; o < W * H; o++) display.setPixel(o & 63, o >> 6, FR[o], FG[o], FB[o]);
}
