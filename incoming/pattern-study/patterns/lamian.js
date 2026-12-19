// ===== Patternflow pattern =====
// Title:   Lamian
// Family:  kitchen
// Idea:    A rope of dough hangs in a loop between two hands that swing it until its own weight stretches it to twice its length, then the hands meet, the loop is hooked and pulled out again, so every fold doubles its strands and one thick rope turns in a minute into a hank of fine noodles that swings, twists and sheds flour before it drops into the pot and the next rope comes up.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: hand-pulled noodles (lamian), stretched and folded by hand; original, pattern round 620
// Round:   620
// ===============================
// @matrix 64x128
// @knobs Gluten=-1..1, Folds=0..4, Flour=-1..1, Twist=-1..1
//
// Knob 1: Gluten. How strong the dough is. At -1 slack: it stretches far and fast under its own
// weight, the loop hangs to the board and piles on it, and the swing is slow and heavy; in the
// middle a good dough; at 1 strong and springy: the loop stays short and high and the swing is
// quick and snaps back.
// Knob 2: Folds. How many times the rope is folded before it goes in the pot: three at 0, eight
// strands; five in the middle, thirty-two strands; seven at 4, a hank of a hundred and twenty-eight.
// Knob 3: Flour. At -1 no flour: the dough is wet and glossy and every strand has its own
// highlight; in the middle a dusting at every fold; at 1 the strands are white with it and every
// slap on the board throws up a cloud.
// Knob 4: Twist. How the hands roll the ends. At -1 hard to the left, the strands wound round each
// other like a rope; in the middle flat, the strands lying side by side; at 1 hard to the right.
//
// Seen from the front, under a lamp up to the left. The ends of the rope are held just above the
// panel. The hands swing it up and down and spread apart while the dough lengthens under its own
// weight, then bring the ends together so the rope hangs doubled from one hand, and the other
// hand hooks the bottom of the loop and pulls it out to the right: the rope is half as long with
// twice the strands, and the swinging starts again. A dusting of flour falls at each fold. Now and
// then the cook rests the rope or slaps it down on the floured board at the bottom. When the hank
// has its folds it is lowered off the bottom into the pot, and a fresh rope comes down from the
// top in another dough: plain wheat, yolk yellow, spinach green or buckwheat.
//
// The rope is a chain of 40 points in Q8 with Verlet steps and 20 rounds of length constraints a
// tick at 30 ticks a second. It is drawn as a capsule round each link: every LED keeps the link
// nearest it and how far across the rope it lies, and that distance picks the strand, its
// roundness and the light on the rope's round face from tables. The device twin, lamian.h, draws
// the same frames with the same integer sums.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const M = 40; // points on the rope
const PRE = 1800; // ticks of pulling before the panel opens at most: a minute
const BY = 119; // the board's top row
const Y0 = -3 * 256; // where the hands hold the ends, Q8: just above the panel
const NP = 48; // flour motes at most
const D1 = 600000; // the lamp's warmth: a turn in 600 s, in ticks of 1/1000 s
const D2 = 137000; // the lamp's flicker of brightness: a turn in 137 s

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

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

// across the rope, Q8 from -256 at one edge to 256 at the other: how far round its face that is,
// Q12 of half a turn (0 at one edge, 4096 at the other), and the face's depth toward the eye, Q8
const CYL = new Int32Array(513), SQ = new Int32Array(513);
for (let i = 0, a = 0; i <= 256; i++) {
  while (a < 1024 && SIN[a] < i * 64) a++; // the angle whose sine is i/256, 1024 to a quarter turn
  CYL[256 + i] = (1024 + a) * 2;
  CYL[256 - i] = (1024 - a) * 2;
  SQ[256 + i] = SQ[256 - i] = isqrt(65536 - i * i);
}
// square roots of the squared distances inside the rope, Q8 LEDs, by 2048ths of a squared LED-eighth:
// the rope is at most 2090 wide each side, so 2134 steps reach it
const SQT = new Int32Array(2176);
for (let i = 0; i < 2176; i++) SQT[i] = isqrt((i << 11) + 1024);
// one strand's roundness across it, Q8 in and out
const SP = new Int32Array(256);
for (let f = 0; f < 256; f++) {
  const x = 2 * f - 255;
  SP[f] = isqrt(65536 - tdiv(x * x * 256, 255));
}
// a glossy highlight from the cosine to the half-vector, Q8: c to the 24th
const SPEC = new Int32Array(257);
for (let c = 0; c <= 256; c++) {
  const c2 = (c * c) >> 8, c4 = (c2 * c2) >> 8, c8 = (c4 * c4) >> 8, c16 = (c8 * c8) >> 8;
  SPEC[c] = (c16 * c8) >> 8;
}
// the lamp up to the left, and the half-vector between it and the eye, Q8
const LX = -115, LY = -141, LZ = 179;
const HX = -62, HY = -76, HZ = 236;

// a hash, 0..255
function hsh(i, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) & 255;
}
// each strand a shade lighter or darker than its neighbours, Q8
const HV = new Int32Array(64);
for (let j = 0; j < 64; j++) HV[j] = 212 + ((hsh(j, 5) * 44) >> 8);
// the board's grain, 0..31 per column and row
const GRN = new Int32Array(64 * 9);
for (let y = 0; y < 9; y++) for (let x = 0; x < 64; x++) GRN[y * 64 + x] = (hsh(x * 3 + (y >> 1) * 197, 9) >> 4) + (hsh(x >> 2, y + 30) >> 5);
// the dark behind the rope: a warm glow under the lamp falling away to the right and down, 0..64
const GLOW = new Uint8Array(N);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x + 14, dy = y + 30, d = isqrt(dx * dx + dy * dy * 2);
    const v = 64 - ((d * 50) >> 7);
    GLOW[y * W + x] = v < 0 ? 0 : v;
  }

// the rope's half-width for each number of folds made, Q8
const RW = [920, 1060, 1230, 1400, 1580, 1760, 1930, 2090];
// the doughs: plain wheat, yolk yellow, spinach green, buckwheat
const DOUGH = [
  [236, 206, 150],
  [248, 196, 86],
  [140, 200, 106],
  [184, 152, 126],
];
const FLW = [246, 242, 232]; // flour
// gluten at -1, 0 and 1
const T_REST = [1920, 1700, 1440]; // each link at full stretch, Q8
const T_STIFF = [150, 205, 256]; // how much of a link's error a round takes back, of 256
const T_DAMP = [247, 250, 253]; // how much of its speed a point keeps a tick, of 256
const T_BOB = [1300, 1800, 2300]; // the swing's height, Q8
const T_BOBP = [46, 39, 32]; // and its length, ticks
const T_SPRD = [44, 50, 54]; // the hands' spread, LEDs

function newState() {
  return {
    init: 0, acc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    PX: new Int32Array(M), PY: new Int32Array(M), OX: new Int32Array(M), OY: new Int32Array(M),
    SA: new Int32Array(M), // the arc to each point, Q4 LEDs
    rest: 400, restT: 1700, n: 1, k: 0, kmax: 5,
    ax: 0, ay: 0, bx: 0, by: 0, // the hands, Q8
    ph: 0, pt: 0, dur: 40, // the step of the pull, ticks into it, and its length
    sx: 0, sy: 0, // where the moving hand set off from
    cx: 32, sprd: 50, // the middle of the hands and their spread, LEDs
    bob: 0, bobA: 1800, rest0: 0, slap: 0, // the swing: its angle, height, and whether this one slaps the board
    dg: 0, // the dough
    lt1: 0, lt2: 0, // the lamp's two clocks, ms
    FX: new Int32Array(NP), FY: new Int32Array(NP), FVX: new Int32Array(NP), FVY: new Int32Array(NP), FL: new Int32Array(NP),
    BFL: new Int32Array(W), // flour lying on the board per column, of 256
    D: new Int16Array(N), A: new Int16Array(N), SG: new Uint8Array(N), S: new Int16Array(N), FB: new Uint8Array(N),
    SD: new Int32Array(M), SH: new Int32Array(M), // each link's side facing: its normal against the lamp and the half-vector, Q8
    NX: new Int32Array(M), NY: new Int32Array(M), NOX: new Int32Array(M), NOY: new Int32Array(M), // the doubled rope while it is made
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

// a burst of flour motes at (x, y), Q8, moving out at up to sp and up by up, Q8 a tick
function flour(s, x, y, cnt, sp, up) {
  for (let i = 0; i < NP && cnt > 0; i++) {
    if (s.FL[i] > 0) continue;
    cnt--;
    s.FX[i] = x + rndi(s, 1024) - 512;
    s.FY[i] = y + rndi(s, 512) - 256;
    s.FVX[i] = tdiv((rndi(s, 512) - 256) * sp, 256);
    s.FVY[i] = -up + rndi(s, 64) - 32;
    s.FL[i] = 160 + rndi(s, 96);
  }
}

// a fresh rope, hanging short between the hands above the panel
function newRope(s) {
  let d = rndi(s, 3);
  if (d >= s.dg) d++;
  s.dg = d;
  s.n = 1;
  s.k = 0;
  s.cx = 28 + rndi(s, 9);
  s.ax = (s.cx - 12) * 256;
  s.bx = (s.cx + 12) * 256;
  s.ay = s.by = Y0 - 70 * 256;
  s.rest = 640;
  for (let i = 0; i < M; i++) {
    const u = tdiv(i * 256, M - 1);
    s.PX[i] = s.OX[i] = s.ax + (((s.bx - s.ax) * u) >> 8);
    s.PY[i] = s.OY[i] = s.ay + ((((u * (256 - u)) >> 6) * 40 * 256) >> 8);
  }
  s.ph = 0;
  s.pt = 0;
  s.dur = 40;
}

const ease = (t, d) => {
  // smoothstep of t over d, Q8
  const u = tdiv(t * 256, d);
  return (u * u * (768 - 2 * u)) >> 16;
};

function nextSwing(s) {
  s.ph = 1;
  s.pt = 0;
  s.dur = 100 + rndi(s, 50);
  s.rest0 = s.rest;
  s.slap = s.k >= 2 && rndi(s, 5) === 0 ? 1 : 0;
  // now and then the cook holds the rope still for a moment before swinging
  if (rndi(s, 6) === 0) s.dur += 40;
}

// the hands' moves for one tick
function script(s) {
  const G = s.G;
  s.pt++;
  if (s.ph === 0) {
    // the fresh rope comes down from above
    const e = ease(s.pt, s.dur);
    s.ay = s.by = Y0 - (((256 - e) * 70 * 256) >> 8);
    s.rest = 640 + ((e * 200) >> 8);
    if (s.pt >= s.dur) nextSwing(s);
  } else if (s.ph === 1) {
    // swing and spread, the dough lengthening under its weight
    const sp = (s.sprd * 256) >> 1;
    let hold = s.dur > 140 && s.pt < 40 ? 1 : 0;
    const e = ease(s.pt < 20 ? s.pt : 20, 20);
    const tx = s.cx * 256;
    s.ax += ((tx - sp - s.ax) * e) >> 10;
    s.bx += ((tx + sp - s.bx) * e) >> 10;
    if (!hold) s.bob = (s.bob + tdiv(4096, G.bobp)) & 4095;
    let amp = G.bobA;
    if (s.slap && s.pt > 50 && s.pt < 50 + G.bobp) amp = amp * 3;
    const yb = Y0 + ((SIN[s.bob] * amp) >> 14);
    s.ay = s.by = yb;
    // the arms flex in and out with the swing
    const fl = (COS(s.bob) * 2 * 256) >> 14;
    s.ax -= fl >> 3;
    s.bx += fl >> 3;
    s.rest += ((G.rest - s.rest) * 7) >> 8;
    if (s.pt >= s.dur) {
      if (s.k >= s.kmax) {
        s.ph = 4;
        s.pt = 0;
        s.dur = 44;
        s.sy = s.ay;
      } else {
        s.ph = 2;
        s.pt = 0;
        s.dur = 16;
        s.sx = s.bx;
        s.sy = s.by;
      }
    }
  } else if (s.ph === 2) {
    // the hands come together
    const e = ease(s.pt, s.dur);
    s.bx = s.sx + ((((s.ax + 600) - s.sx) * e) >> 8);
    s.by = s.sy + (((s.ay - s.sy) * e) >> 8);
    if (s.pt >= s.dur) fold(s);
  } else if (s.ph === 3) {
    // the free hand pulls the bottom of the loop out to the right
    const e = ease(s.pt, s.dur);
    const tx = (s.cx * 256) + ((s.sprd * 256) >> 1);
    s.bx = s.sx + (((tx - s.sx) * e) >> 8);
    s.by = s.sy + (((s.ay - s.sy) * e) >> 8);
    if (s.pt >= s.dur) nextSwing(s);
  } else {
    // lowered into the pot
    const e = tdiv(s.pt * s.pt * 256, s.dur * s.dur);
    s.ay = s.by = s.sy + ((e * 200 * 256) >> 8);
    if (s.pt >= s.dur) newRope(s);
  }
}

// the ends meet: the rope hangs doubled, half as long with twice the strands
function fold(s) {
  const PX = s.PX, PY = s.PY, OX = s.OX, OY = s.OY;
  const nx = s.NX, ny = s.NY, ox = s.NOX, oy = s.NOY;
  for (let i = 0; i < M; i++) {
    // point i of the doubled rope lies at i/2 down one half and i/2 up the other
    const a = i >> 1, b = M - 1 - a;
    if (i & 1) {
      nx[i] = (PX[a] + PX[a + 1] + PX[b] + PX[b - 1]) >> 2;
      ny[i] = (PY[a] + PY[a + 1] + PY[b] + PY[b - 1]) >> 2;
      ox[i] = (OX[a] + OX[a + 1] + OX[b] + OX[b - 1]) >> 2;
      oy[i] = (OY[a] + OY[a + 1] + OY[b] + OY[b - 1]) >> 2;
    } else {
      nx[i] = (PX[a] + PX[b]) >> 1;
      ny[i] = (PY[a] + PY[b]) >> 1;
      ox[i] = (OX[a] + OX[b]) >> 1;
      oy[i] = (OY[a] + OY[b]) >> 1;
    }
  }
  PX.set(nx);
  PY.set(ny);
  OX.set(ox);
  OY.set(oy);
  s.rest >>= 1;
  s.n <<= 1;
  s.k++;
  s.bx = PX[M - 1];
  s.by = PY[M - 1];
  s.sx = s.bx;
  s.sy = s.by;
  s.ph = 3;
  s.pt = 0;
  s.dur = 22;
  // a dusting over the hank
  const cnt = (s.G.fla * 14) >> 8;
  flour(s, s.ax + 2048, 4 * 256, cnt, 180, 0);
}

function tick(s) {
  const G = s.G;
  script(s);
  const PX = s.PX, PY = s.PY, OX = s.OX, OY = s.OY;
  // Verlet steps
  for (let i = 1; i < M - 1; i++) {
    const vx = ((PX[i] - OX[i]) * G.damp) >> 8, vy = ((PY[i] - OY[i]) * G.damp) >> 8;
    OX[i] = PX[i];
    OY[i] = PY[i];
    PX[i] += vx;
    PY[i] += vy + 150;
  }
  PX[0] = OX[0] = s.ax;
  PY[0] = OY[0] = s.ay;
  PX[M - 1] = OX[M - 1] = s.bx;
  PY[M - 1] = OY[M - 1] = s.by;
  // each link pulled back toward its length, without a square root: half of
  // 1 - rest^2 / (d^2 + rest^2), taken in Q6 so the squares stay small, is close to (d - rest) / 2d
  const r6 = s.rest >> 2, r2 = r6 * r6;
  for (let it = 0; it < 20; it++) {
    for (let i = 0; i < M - 1; i++) {
      const dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
      const ex = dx >> 2, ey = dy >> 2;
      const c = ((128 - tdiv(r2 * 256, ex * ex + ey * ey + r2)) * G.stiff) >> 8; // Q8 of the link to take back
      const cx = (dx * c) >> 8, cy = (dy * c) >> 8;
      if (i > 0) {
        PX[i] += cx;
        PY[i] += cy;
      } else {
        PX[i + 1] -= cx;
        PY[i + 1] -= cy;
      }
      if (i + 1 < M - 1) {
        PX[i + 1] -= cx;
        PY[i + 1] -= cy;
      } else {
        PX[i] += cx;
        PY[i] += cy;
      }
    }
  }
  // the board: the rope lies on it and pushes its flour aside, and a hard landing throws up a puff
  const top = (BY * 256) - G.rw;
  for (let i = 1; i < M - 1; i++) {
    if (PY[i] > top) {
      const vy = PY[i] - OY[i];
      PY[i] = top;
      OY[i] = top + (vy >> 2);
      OX[i] = PX[i] - (((PX[i] - OX[i]) * 160) >> 8);
      const x = PX[i] >> 8;
      if (x >= 0 && x < W) {
        if (vy > 500 && G.fla > 0) flour(s, PX[i], BY * 256, 1 + ((G.fla * vy) >> 17), 400, 220);
        if (s.BFL[x] > 8) {
          s.BFL[x] -= 3;
          if (x > 0) s.BFL[x - 1]++;
          if (x < W - 1) s.BFL[x + 1]++;
        }
      }
    }
  }
  // the flour motes drift down and settle on the board
  for (let i = 0; i < NP; i++) {
    if (s.FL[i] <= 0) continue;
    s.FVY[i] += 5;
    s.FVX[i] = (s.FVX[i] * 244) >> 8;
    s.FVY[i] = (s.FVY[i] * 244) >> 8;
    s.FX[i] += s.FVX[i];
    s.FY[i] += s.FVY[i];
    s.FL[i] -= 2;
    if (s.FY[i] >= BY * 256) {
      const x = s.FX[i] >> 8;
      if (x >= 0 && x < W && s.BFL[x] < 250) s.BFL[x] += 6;
      s.FL[i] = 0;
    }
  }
  // the board's flour is spread back a little by the cook's hand
  for (let x = 0; x < W; x++) s.BFL[x] += (G.bfl - s.BFL[x]) >> 7;
}

function geo(s) {
  const k1 = s.k1;
  return {
    rest: at3(T_REST, k1),
    stiff: at3(T_STIFF, k1),
    damp: at3(T_DAMP, k1),
    bobA: at3(T_BOB, k1),
    bobp: at3(T_BOBP, k1),
    fla: (s.k3 + 256) >> 1,
    bfl: 30 + (((s.k3 + 256) >> 1) * 150 >> 8),
    rw: RW[s.k > 7 ? 7 : s.k],
  };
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
  s.kmax = 3 + ((s.k2 + 128) >> 8);
  s.sprd = at3(T_SPRD, s.k1);
  s.G = geo(s);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.dg = 3;
    newRope(s);
    s.dg = 0; // the first rope is plain wheat
    for (let x = 0; x < W; x++) s.BFL[x] = s.G.bfl;
    s.lt1 = rnd(s) % D1;
    s.lt2 = rnd(s) % D2;
    // the panel opens partway through a rope, two folds short of the pot
    const ko = s.kmax - 2;
    for (let t = 0; t < PRE; t++) {
      tick(s);
      s.G = geo(s);
      if (s.k >= ko && s.ph === 1 && s.pt >= 30) break;
    }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
    s.G = geo(s);
    s.lt1 += 33;
    if (s.lt1 >= D1) s.lt1 -= D1;
    s.lt2 += 33;
    if (s.lt2 >= D2) s.lt2 -= D2;
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const PX = s.PX, PY = s.PY, D = s.D, A = s.A, SG = s.SG, S = s.S, FB = s.FB;
  const n = s.n, R = RW[s.k > 7 ? 7 : s.k];
  const invR = tdiv(16777216, R), R2 = R * R;
  D.fill(32767);
  // the arc along the rope and each link's facing
  let arc = 0;
  for (let i = 0; i < M - 1; i++) {
    s.SA[i] = arc;
    const dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
    const len = isqrt(dx * dx + dy * dy);
    arc += len >> 4;
    let ux = 0, uy = 4096;
    if (len > 0) {
      ux = tdiv(dx * 4096, len);
      uy = tdiv(dy * 4096, len);
    }
    // the normal across the link is (uy, -ux)
    s.SD[i] = (uy * LX - ux * LY) >> 12;
    s.SH[i] = (uy * HX - ux * HY) >> 12;
    // every LED within reach of the link keeps it if it is the nearest so far
    const x0 = Math.max(0, ((PX[i] < PX[i + 1] ? PX[i] : PX[i + 1]) - R) >> 8);
    const x1 = Math.min(W - 1, ((PX[i] > PX[i + 1] ? PX[i] : PX[i + 1]) + R) >> 8);
    const y0 = Math.max(0, ((PY[i] < PY[i + 1] ? PY[i] : PY[i + 1]) - R) >> 8);
    const y1 = Math.min(H - 1, ((PY[i] > PY[i + 1] ? PY[i] : PY[i + 1]) + R) >> 8);
    for (let y = y0; y <= y1; y++) {
      const qy = y * 256 + 128 - PY[i];
      for (let x = x0; x <= x1; x++) {
        const qx = x * 256 + 128 - PX[i];
        let al = (qx * ux + qy * uy) >> 12;
        const pr = (qx * uy - qy * ux) >> 12;
        let dd;
        if (al < 0) {
          const d2 = qx * qx + qy * qy;
          if (d2 >= R2) continue;
          dd = SQT[d2 >> 11];
          al = 0;
        } else if (al > len) {
          const ex = qx - dx, ey = qy - dy, d2 = ex * ex + ey * ey;
          if (d2 >= R2) continue;
          dd = SQT[d2 >> 11];
          al = len;
        } else dd = pr < 0 ? -pr : pr;
        if (dd >= R) continue;
        const p = y * W + x;
        if (dd < D[p]) {
          D[p] = dd;
          A[p] = pr < 0 ? -dd : dd;
          SG[p] = i;
          S[p] = s.SA[i] + (al >> 4);
        }
      }
    }
  }
  // flour in the air
  FB.fill(0);
  for (let i = 0; i < NP; i++) {
    if (s.FL[i] <= 0) continue;
    const cx = s.FX[i] >> 8, cy = s.FY[i] >> 8, l = s.FL[i];
    for (let dy = -1; dy <= 1; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= W) continue;
        const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1); // 4 in the middle, 1 at the corners
        const p = y * W + x;
        const v = FB[p] + ((l * w) >> 3);
        FB[p] = v > 255 ? 255 : v;
      }
    }
  }
  // the lamp warms and cools slowly, and breathes a little brighter and dimmer
  const lw = SIN[tdiv(s.lt1 * 4096, D1) & 4095] >> 9; // -32..32
  const lb = 232 + (SIN[tdiv(s.lt2 * 4096, D2) & 4095] >> 10); // 216..248
  // the dough, coated by the flour of the folds so far
  const dg = DOUGH[s.dg];
  const coat = (s.G.fla * (40 + s.k * 26)) >> 8;
  const br = dg[0] + (((FLW[0] - dg[0]) * coat) >> 8), bg = dg[1] + (((FLW[1] - dg[1]) * coat) >> 8), bb = dg[2] + (((FLW[2] - dg[2]) * coat) >> 8);
  const gloss = 256 - (s.G.fla > 200 ? 200 : s.G.fla) - (coat >> 1);
  // strands narrower than about an LED and a half blur into a sheen
  const sw = tdiv(R * 2, n); // a strand's width, Q8
  const fine = sw >= 384 ? 0 : sw <= 96 ? 220 : tdiv((384 - sw) * 220, 288);
  let gsh = 0;
  while ((sw << gsh) < 256 && gsh < 6) gsh++;
  const TWK = tdiv(s.k4 * 4096, 1280); // the strands' slant: half a turn of the hank in 80 LEDs at the ends of the knob
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r, g, b;
      if (y >= BY) {
        // the board, dusted
        const gr = GRN[(y - BY) * 64 + x];
        const f = s.BFL[x] + ((GRN[((y - BY + 4) % 9) * 64 + ((x * 7) & 63)] - 24) * 2);
        const fc = f < 0 ? 0 : f > 255 ? 255 : f;
        r = 92 + gr;
        g = 60 + (gr >> 1);
        b = 38 + (gr >> 2);
        if (y === BY) {
          r += 30;
          g += 22;
          b += 14;
        }
        r += ((220 - r) * fc) >> 8;
        g += ((214 - g) * fc) >> 8;
        b += ((204 - b) * fc) >> 8;
      } else {
        const gl = GLOW[p];
        r = 10 + ((gl * (52 + lw)) >> 6);
        g = 8 + ((gl * 34) >> 6);
        b = 7 + ((gl * (22 - (lw >> 1))) >> 6);
      }
      const dd = D[p];
      if (dd < R) {
        let an = (A[p] * invR) >> 16;
        an = an < -256 ? -256 : an > 256 ? 256 : an;
        const i = SG[p], sq = SQ[an + 256];
        const ndl = ((s.SD[i] * an) >> 8) + ((LZ * sq) >> 8);
        const ndh = ((s.SH[i] * an) >> 8) + ((HZ * sq) >> 8);
        const c = (CYL[an + 256] + ((S[p] * TWK) >> 8)) * n;
        const j = c >> 12, f = (c >> 4) & 255;
        let sp = SP[f];
        sp = sp + (((200 - sp) * fine) >> 8);
        const hv = HV[(j >> gsh) & 63];
        let lum = 64 + (((ndl > 0 ? ndl : 0) * 200) >> 8);
        lum = (((lum * sp) >> 8) * hv) >> 8;
        const ea = an < 0 ? -an : an;
        if (ea > 226) lum = (lum * (256 - (ea - 226) * 5)) >> 8;
        lum = (lum * lb) >> 8;
        const spc = (((SPEC[ndh < 0 ? 0 : ndh > 256 ? 256 : ndh] * sp) >> 8) * gloss) >> 8;
        r = ((br * lum) >> 8) + ((spc * 250) >> 8);
        g = ((bg * lum) >> 8) + ((spc * 238) >> 8);
        b = ((bb * lum) >> 8) + ((spc * 214) >> 8);
      }
      const fb = FB[p];
      if (fb > 0) {
        r += ((FLW[0] - r) * fb) >> 8;
        g += ((FLW[1] - g) * fb) >> 8;
        b += ((FLW[2] - b) * fb) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
