// ===== Patternflow pattern =====
// Title:   Lamian
// Family:  kitchen
// Idea:    A rope of dough hangs in a loop between two hands that swing it until its own weight stretches it to twice its length, then the hands meet, the loop is hooked and pulled out again, so every fold doubles its strands and one thick rope turns in a minute into a hank of fine noodles that swings, twists and sheds flour before the cook carries it off to the pot and the next rope comes down.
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
// Knob 4: Twist. How the hands roll the ends. At -1 hard to the left: the hank winds into two plies
// like a rope, and its two sides wind round each other and draw the hands in; in the middle flat,
// the strands lying side by side; at 1 hard to the right.
//
// Seen from the front, under a lamp up to the left. The ends of the rope are held just above the
// panel. The hands swing it up and down and spread apart while the dough lengthens under its own
// weight, then bring the ends together so the rope hangs doubled from one hand, and the other
// hand hooks the bottom of the loop and pulls it out to the right: the rope is half as long with
// twice the strands, and the swinging starts again. A dusting of flour falls at each fold. Now and
// then the cook rests the rope or slaps it down on the floured board at the bottom. When the hank
// has its folds the cook carries it off to the pot at one side, trailing, while a fresh rope comes
// down from the top in another dough, somewhere between plain wheat, yolk, spinach, buckwheat, beet
// and pumpkin. Steam from the pot behind the board rises and leans in a slow draught, and the lamp
// warms, cools and breathes over minutes.
//
// The rope is a chain of 40 points in Q8 with Verlet steps and 20 rounds of length constraints a
// tick at 30 ticks a second, and every other round any two points two links apart are pushed to at
// least 1.6 links, so the dough bows instead of folding into a zigzag. It is drawn as a chain of
// capsules, each link looking only at its own stretch and the outside corners of its joints: every
// LED keeps the link nearest it and how far across the rope it lies, and that distance picks the
// strand, its roundness and the light on the rope's round face from tables. The device twin,
// lamian.h, draws the same frames with the same integer sums.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const M = 40; // points on the rope
const PRE = 1800; // ticks of pulling before the panel opens at most: a minute
const BY = 119; // the board's top row
const Y0 = -3 * 256; // the lowest the hands hold the ends, Q8: just above the panel
const NP = 48; // flour motes at most
const NS = 24; // puffs of steam from the pot at most
const D1 = 600000; // the lamp's warmth: a turn in 600 s, in ticks of 1/1000 s
const D2 = 137000; // the lamp's flicker of brightness: a turn in 137 s
const D3 = 371000; // the daylight from the window behind, brightening and dimming as clouds pass: a turn in 371 s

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
const CYL = new Int32Array(513), SQ = new Int32Array(513), EDG = new Int32Array(513);
for (let i = 0, a = 0; i <= 256; i++) {
  while (a < 1024 && SIN[a] < i * 64) a++; // the angle whose sine is i/256, 1024 to a quarter turn
  CYL[256 + i] = (1024 + a) * 2;
  CYL[256 - i] = (1024 - a) * 2;
  SQ[256 + i] = SQ[256 - i] = isqrt(65536 - i * i);
  // the last tenth of the way round darkens into the rope's edge
  EDG[256 + i] = EDG[256 - i] = i > 226 ? 256 - (i - 226) * 5 : 256;
}
// square roots of the squared distances inside the rope, Q8 LEDs, by 2048ths of a squared LED-eighth:
// the rope is at most 2351 wide each side, so 2700 steps reach it
const SQT = new Int32Array(2816);
for (let i = 0; i < 2816; i++) SQT[i] = isqrt((i << 11) + 1024);
// one strand's roundness across it, Q8 in and out
const SP = new Int32Array(256);
for (let f = 0; f < 256; f++) {
  const x = 2 * f - 255;
  SP[f] = isqrt(65536 - tdiv(x * x * 256, 255));
}
// a glossy highlight from the cosine to the half-vector, Q8: c to the 24th
const SPEC = new Int32Array(257);
const SPF = new Int32Array(512); // each rope's strand roundness for the frame, blurred to a sheen where its strands are fine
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
const BGL = new Int16Array(195), STL = new Int16Array(195); // a frame's wall colour for each glow, and how far the steam moves it
const LUX = new Int16Array(2 * M), LUY = new Int16Array(2 * M), LLN = new Int32Array(2 * M), LEJ = new Int32Array(2 * M); // each link's direction and length, and how far past each joint it reaches
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x + 14, dy = y + 30, d = isqrt(dx * dx + dy * dy * 2);
    const v = 64 - ((d * 50) >> 7);
    GLOW[y * W + x] = v < 0 ? 0 : v;
  }

// the rope's half-width for each number of folds made, Q8, and that for a rope thickened by tk of 256
// and drawn tighter by twisting to tw of 256
const RW = [920, 1060, 1230, 1400, 1580, 1760, 1930, 2090];
const rwOf = (k, tk, tw) => (((RW[k > 7 ? 7 : k] * tk) >> 8) * tw) >> 8;
// the doughs: plain wheat, yolk yellow, spinach green, buckwheat, beetroot, pumpkin
const DOUGH = [
  [236, 206, 150],
  [248, 196, 86],
  [140, 200, 106],
  [176, 140, 116],
  [214, 104, 124],
  [242, 156, 72],
];
const FLW = [246, 242, 232]; // flour
// gluten at -1, 0 and 1
const T_REST = [1920, 1700, 1440]; // each link at full stretch, Q8
const T_STIFF = [150, 205, 256]; // how much of a link's error a round takes back, of 256
const T_BEND = [96, 160, 224]; // how hard a fold sharper than about 74 degrees is pushed open, of 256: dough's stiffness against bending
const T_DAMP = [247, 250, 253]; // how much of its speed a point keeps a tick, of 256
const T_BOB = [1300, 1800, 2300]; // the swing's height, Q8
const T_BOBP = [46, 39, 32]; // and its length, ticks
const T_SPRD = [44, 50, 54]; // the hands' spread, LEDs
const T_GAP = [-512, 1536, 2560]; // how far above the board the cook folds the loop, Q8; slack dough gets there first

function newState() {
  return {
    init: 0, acc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    // two ropes: the one in the hands, points 0..39, and the finished hank on its way to the pot, 40..79
    PX: new Int32Array(2 * M), PY: new Int32Array(2 * M), OX: new Int32Array(2 * M), OY: new Int32Array(2 * M),
    SA: new Int32Array(2 * M), // the arc to each point, Q4 LEDs
    rest: 400, n: 1, k: 0, kmax: 5,
    ax: 0, ay: 0, bx: 0, by: 0, // the hands, Q8
    ph: 0, pt: 0, dur: 40, // the step of the pull, ticks into it, and its length
    sx: 0, sy: 0, // where the moving hand set off from
    // the hank going to the pot: whether it is there, its hands, where they set off from, ticks into the move,
    // its link length, strands, folds, dough, and which way it goes
    gon: 0, gax: 0, gay: 0, gbx: 0, gby: 0, gsx: 0, gsx2: 0, gsy: 0, gsy2: 0, gpt: 0, grest: 0, gn: 1, gk: 0, gdir: 1,
    cx: 32, sprd: 50, // the middle of the hands and their spread, LEDs
    bob: 0, slap: 0, // the swing's angle, and whether this one slaps the board
    dg: 0, // the dough
    DC: new Int32Array(6), // each rope's colour: the dough with a little of another kneaded in
    lt1: 0, lt2: 0, lt3: 0, // the lamp's two clocks and the daylight's, ms
    FX: new Int32Array(NP), FY: new Int32Array(NP), FVX: new Int32Array(NP), FVY: new Int32Array(NP), FL: new Int32Array(NP),
    BFL: new Int32Array(W), // flour lying on the board per column, of 256
    // the steam: each puff's place and rise, Q8, its size, Q8 LEDs, and its life left and at the start, ticks
    SX: new Int32Array(NS), SY: new Int32Array(NS), SV: new Int32Array(NS), SR: new Int32Array(NS), SL: new Int32Array(NS), SL0: new Int32Array(NS),
    wt: 0, bt: 0, boil: 128, // the draught's clock, the pot's, and how hard it boils, of 256
    sdv: 0, // how much wider or narrower this rope is pulled, LEDs
    hy: 0, tl: 0, // how high this rope is held, Q8, and how much higher the right hand is than the left this swing, LEDs
    tk: 256, lf: 256, gtk: 256, // how thick this rope is and how far it stretches, of 256, and the hank's thickness
    cs: 32, ss: 0, // where the hands swing this time, LEDs, and how much wider apart
    tw: 256, roll: 0, // how much the twist draws the rope in, of 256, and how far the hands have rolled the plies, Q12 of a ply
    STM: new Int32Array(17 * 33), STR: new Int32Array(17), // the steam on a grid four LEDs apart, and one row of it
    D: new Int16Array(N), A: new Int16Array(N), SG: new Uint8Array(N), S: new Int16Array(N), FB: new Uint8Array(N),
    SD: new Int32Array(2 * M), SH: new Int32Array(2 * M), // each link's side facing: its normal against the lamp and the half-vector, Q8
    NX: new Int32Array(M), NY: new Int32Array(M), NOX: new Int32Array(M), NOY: new Int32Array(M), // the doubled rope while it is made
    RP: new Int32Array(16), // each rope's look for the frame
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
  let d = rndi(s, 5);
  if (d >= s.dg) d++;
  s.dg = d;
  const e = rndi(s, 6), t = rndi(s, 112);
  for (let c = 0; c < 3; c++) s.DC[c] = DOUGH[d][c] + (((DOUGH[e][c] - DOUGH[d][c]) * t) >> 8);
  s.n = 1;
  s.k = 0;
  s.cx = 20 + rndi(s, 25);
  s.sdv = rndi(s, 17) - 8;
  s.hy = Y0 - rndi(s, 20) * 256;
  s.tk = 208 + rndi(s, 81);
  s.lf = 224 + rndi(s, 65);
  s.cs = s.cx;
  s.ss = 0;
  s.ax = (s.cx - 12) * 256;
  s.bx = (s.cx + 12) * 256;
  s.ay = s.by = s.hy - 52 * 256;
  s.rest = 640;
  for (let i = 0; i < M; i++) {
    const u = tdiv(i * 256, M - 1);
    s.PX[i] = s.OX[i] = s.ax + (((s.bx - s.ax) * u) >> 8);
    s.PY[i] = s.OY[i] = s.ay + ((((u * (256 - u)) >> 6) * 40 * 256) >> 8);
  }
  s.ph = 0;
  s.pt = 0;
  s.dur = 32;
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
  s.tl = rndi(s, 13) - 6;
  s.cs = s.cx + rndi(s, 15) - 7;
  s.ss = rndi(s, 11) - 5;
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
    s.ay = s.by = s.hy - (((256 - e) * 52 * 256) >> 8);
    s.rest = 640 + ((e * 200) >> 8);
    if (s.pt >= s.dur) nextSwing(s);
  } else if (s.ph === 1) {
    // swing and spread, the dough lengthening under its weight
    const sp = ((s.sprd + s.ss) * 256) >> 1;
    let hold = s.dur > 140 && s.pt < 40 ? 1 : 0;
    const e = ease(s.pt < 20 ? s.pt : 20, 20);
    const tx = s.cs * 256;
    s.ax += ((tx - sp - s.ax) * e) >> 10;
    s.bx += ((tx + sp - s.bx) * e) >> 10;
    if (!hold) s.bob = (s.bob + tdiv(4096, G.bobp)) & 4095;
    let amp = G.bobA;
    if (s.slap && s.pt > 50 && s.pt < 50 + 2 * G.bobp) {
      // a slap: the swing swells over two beats to three times as deep, but no deeper than lets the hands
      // drop at six tenths of the rope's fall, and back
      const cap = (G.bobp * G.bobp * 17) >> 3;
      const top = amp * 3 < cap ? amp * 3 : cap > amp ? cap : amp;
      amp += ((top - amp) * SIN[tdiv((s.pt - 50) * 2048, 2 * G.bobp)]) >> 14;
    }
    const yb = s.hy + ((SIN[s.bob] * amp) >> 14);
    const tl = tdiv(s.tl * 128 * (s.pt < 30 ? s.pt : 30), 30);
    s.ay = yb + tl;
    s.by = yb - tl;
    // the arms flex in and out with the swing
    const fl = (COS(s.bob) * 2 * 256) >> 14;
    s.ax -= fl >> 3;
    s.bx += fl >> 3;
    s.rest += ((((G.rest * s.lf) >> 8) - s.rest) * 7) >> 8;
    // the cook folds once the loop comes down near the board, unless this swing is a slap
    if (s.pt > 40 && !(s.slap && s.pt < 50 + 2 * G.bobp)) {
      let lo = 0;
      for (let i = 1; i < M - 1; i++) if (s.PY[i] > lo) lo = s.PY[i];
      if (lo > BY * 256 - G.rw - G.gap) s.dur = s.pt;
    }
    if (s.pt >= s.dur) {
      if (s.k >= s.kmax) {
        // the hank is done: it goes to the pot on its own while a fresh rope comes down
        for (let i = 0; i < M; i++) {
          s.PX[M + i] = s.PX[i];
          s.PY[M + i] = s.PY[i];
          s.OX[M + i] = s.OX[i];
          s.OY[M + i] = s.OY[i];
        }
        s.gon = 1;
        s.gpt = 0;
        s.gsx = s.gax = s.ax;
        s.gsx2 = s.gbx = s.bx;
        s.gsy = s.gay = s.ay;
        s.gsy2 = s.gby = s.by;
        s.grest = s.rest;
        s.gn = s.n;
        s.gk = s.k;
        s.gtk = s.tk;
        s.DC[3] = s.DC[0];
        s.DC[4] = s.DC[1];
        s.DC[5] = s.DC[2];
        s.gdir = s.cx < 32 ? -1 : 1;
        newRope(s);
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
    const tx = (s.cs * 256) + (((s.sprd + s.ss) * 256) >> 1);
    s.bx = s.sx + (((tx - s.sx) * e) >> 8);
    s.by = s.sy + (((s.ay - s.sy) * e) >> 8);
    if (s.pt >= s.dur) nextSwing(s);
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

// one rope's step: points o..o+39, held at its two ends, its links pulled toward rest, lying on the board
function phys(s, o, rest, ax, ay, bx, by, rw) {
  const G = s.G, PX = s.PX, PY = s.PY, OX = s.OX, OY = s.OY;
  const e = o + M - 1;
  // Verlet steps
  for (let i = o + 1; i < e; i++) {
    const vx = ((PX[i] - OX[i]) * G.damp) >> 8, vy = ((PY[i] - OY[i]) * G.damp) >> 8;
    OX[i] = PX[i];
    OY[i] = PY[i];
    PX[i] += vx;
    PY[i] += vy + 150;
  }
  PX[o] = OX[o] = ax;
  PY[o] = OY[o] = ay;
  PX[e] = OX[e] = bx;
  PY[e] = OY[e] = by;
  // each link pulled back toward its length, without a square root: half of
  // 1 - rest^2 / (d^2 + rest^2), taken in Q6 so the squares stay small, is close to (d - rest) / 2d
  const r6 = rest >> 2, r2 = r6 * r6, q6 = (rest * 410) >> 10, q2 = q6 * q6;
  for (let it = 0; it < 20; it++) {
    if (it & 1) {
      // dough will not fold sharp: two links apart, points closer than 1.6 links are pushed apart, so a
      // pushed rope bows into a curve instead of a zigzag, and nothing shortens a link to do it
      for (let i = o; i < e - 1; i++) {
        const dx = PX[i + 2] - PX[i], dy = PY[i + 2] - PY[i];
        const ex = dx >> 2, ey = dy >> 2, dd = ex * ex + ey * ey;
        if (dd >= q2) continue;
        const c = ((128 - tdiv(q2 * 256, dd + q2)) * G.bend) >> 8;
        const cx = (dx * c) >> 8, cy = (dy * c) >> 8;
        if (i > o) {
          PX[i] += cx;
          PY[i] += cy;
        }
        if (i + 2 < e) {
          PX[i + 2] -= cx;
          PY[i + 2] -= cy;
        }
      }
    }
    // every other round from the other end, so the stretch does not gather at one hand
    for (let j = o; j < e; j++) {
      const i = it & 1 ? e - 1 - (j - o) : j;
      const dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
      const ex = dx >> 2, ey = dy >> 2;
      const c = ((128 - tdiv(r2 * 256, ex * ex + ey * ey + r2)) * G.stiff) >> 8; // Q8 of the link to take back
      const cx = (dx * c) >> 8, cy = (dy * c) >> 8;
      if (i > o) {
        PX[i] += cx;
        PY[i] += cy;
      } else {
        PX[i + 1] -= cx;
        PY[i + 1] -= cy;
      }
      if (i + 1 < e) {
        PX[i + 1] -= cx;
        PY[i + 1] -= cy;
      } else {
        PX[i] += cx;
        PY[i] += cy;
      }
    }
  }
  // the board: the rope lies on it and pushes its flour aside, and a hard landing throws up a puff
  const top = (BY * 256) - rw;
  for (let i = o + 1; i < e; i++) {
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
}

function tick(s) {
  const G = s.G;
  script(s);
  // the hands roll the ends as they swing, so the plies of a twisted hank wind along it
  s.roll = (s.roll + ((s.k4 * 3) >> 3)) & 4095;
  phys(s, 0, s.rest, s.ax, s.ay, s.bx, s.by, G.rw);
  if (s.gon) {
    // the finished hank is carried off to the pot at the side with more room, trailing
    s.gpt++;
    const e = tdiv(s.gpt * s.gpt * 256, 40 * 40);
    const mv = ((e * 110 * 256) >> 8) * s.gdir;
    s.gax = s.gsx + mv;
    s.gbx = s.gsx2 + mv;
    s.gay = s.gsy - ((e * 24 * 256) >> 8);
    s.gby = s.gsy2 - ((e * 24 * 256) >> 8);
    phys(s, M, s.grest, s.gax, s.gay, s.gbx, s.gby, rwOf(s.gk, s.gtk, s.tw));
    if (s.gpt >= 40) s.gon = 0;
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
  // steam from the pot behind the board rises, spreads and thins, and a slow draught leans it
  s.wt = (s.wt + 1) % 7919;
  const wind = (SIN[tdiv(s.wt * 4096, 7919)] * 3 + SIN[tdiv((s.wt % 2903) * 4096, 2903)] * 2) >> 13; // Q8 a tick
  // the pot comes to a rolling boil and settles back, on two clocks of 5.5 and 2.4 minutes
  s.bt = (s.bt + 1) % 9973;
  s.boil = 128 + ((SIN[tdiv(s.bt * 4096, 9973)] * 5 + SIN[tdiv((s.bt % 4271) * 4096, 4271)] * 3) >> 13);
  for (let i = 0; i < NS; i++) {
    if (s.SL[i] <= 0) {
      if (rndi(s, 1024) < s.boil) {
        s.SX[i] = rndi(s, W) * 256;
        s.SY[i] = (BY + 6) * 256;
        s.SV[i] = 130 + rndi(s, 130);
        s.SR[i] = 2048 + rndi(s, 1536);
        s.SL0[i] = s.SL[i] = 300 + rndi(s, 200);
      }
      continue;
    }
    s.SL[i]--;
    s.SY[i] -= s.SV[i];
    s.SV[i] = (s.SV[i] * 255) >> 8;
    s.SX[i] += wind + ((SIN[((s.SY[i] >> 6) + i * 397) & 4095] * 24) >> 14);
    s.SR[i] += 12;
  }
}

function geo(s) {
  const k1 = s.k1;
  return {
    rest: at3(T_REST, k1),
    stiff: at3(T_STIFF, k1),
    bend: at3(T_BEND, k1),
    damp: at3(T_DAMP, k1),
    bobA: at3(T_BOB, k1),
    bobp: at3(T_BOBP, k1),
    fla: (s.k3 + 256) >> 1,
    bfl: 30 + (((s.k3 + 256) >> 1) * 150 >> 8),
    rw: rwOf(s.k, s.tk, s.tw),
    gap: at3(T_GAP, k1),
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
  s.tw = 256 - ((iabs(s.k4) * 3) >> 4);
  // a twisted hank winds its two sides round each other and draws the hands in
  s.sprd = ((at3(T_SPRD, s.k1) + s.sdv) * (256 - ((iabs(s.k4) * 9) >> 4))) >> 8;
  s.G = geo(s);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.dg = 3;
    newRope(s);
    s.dg = 0; // the first rope is plain wheat
    for (let c = 0; c < 3; c++) s.DC[c] = DOUGH[0][c];
    for (let x = 0; x < W; x++) s.BFL[x] = s.G.bfl;
    s.lt1 = rnd(s) % D1;
    s.lt2 = rnd(s) % D2;
    s.lt3 = rnd(s) % D3;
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
    s.lt3 += 33;
    if (s.lt3 >= D3) s.lt3 -= D3;
  }
}

// every LED within reach of one rope's links keeps the link nearest it so far: points o..o+39, half-width R.
// Each link covers its own stretch of rope, reaching past each joint only as far as the joint's outside
// corner needs (the half-angle's tangent of the turn, times R), and rounded off there by the joint's circle,
// so the rope is the same chain of capsules as before at about a third of the LEDs looked at.
function raster(s, o, R) {
  const PX = s.PX, PY = s.PY, D = s.D, A = s.A, SG = s.SG, S = s.S;
  const R2 = R * R, e = o + M - 1;
  let arc = 0;
  for (let i = o; i < e; i++) {
    s.SA[i] = arc;
    const dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
    const len = isqrt(dx * dx + dy * dy);
    arc += len >> 4;
    let ux = 0, uy = 4096;
    if (len > 0) {
      ux = tdiv(dx * 4096, len);
      uy = tdiv(dy * 4096, len);
    }
    LUX[i] = ux;
    LUY[i] = uy;
    LLN[i] = len;
    // the normal across the link is (uy, -ux)
    s.SD[i] = (uy * LX - ux * LY) >> 12;
    s.SH[i] = (uy * HX - ux * HY) >> 12;
  }
  for (let i = o + 1; i < e; i++) {
    const dot = (LUX[i - 1] * LUX[i] + LUY[i - 1] * LUY[i]) >> 12;
    const cr = (LUX[i - 1] * LUY[i] - LUY[i - 1] * LUX[i]) >> 12;
    const t = dot <= 0 ? R : tdiv(R * (cr < 0 ? -cr : cr), 4096 + dot) + 32;
    LEJ[i] = t < R ? t : R;
  }
  LEJ[o] = R;
  LEJ[e] = R;
  for (let i = o; i < e; i++) {
    const ux = LUX[i], uy = LUY[i], len = LLN[i], eb = LEJ[i], ea = LEJ[i + 1];
    const dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
    const ax = PX[i] - ((eb * ux) >> 12), ay = PY[i] - ((eb * uy) >> 12);
    const bx = PX[i + 1] + ((ea * ux) >> 12), by = PY[i + 1] + ((ea * uy) >> 12);
    const rx = ((R * (uy < 0 ? -uy : uy)) >> 12) + 64, ry = ((R * (ux < 0 ? -ux : ux)) >> 12) + 64;
    const x0 = Math.max(0, ((ax < bx ? ax : bx) - rx) >> 8);
    const x1 = Math.min(W - 1, ((ax > bx ? ax : bx) + rx) >> 8);
    const y0 = Math.max(0, ((ay < by ? ay : by) - ry) >> 8);
    const y1 = Math.min(H - 1, ((ay > by ? ay : by) + ry) >> 8);
    for (let y = y0; y <= y1; y++) {
      const qy = y * 256 + 128 - PY[i];
      for (let x = x0; x <= x1; x++) {
        const qx = x * 256 + 128 - PX[i];
        let al = (qx * ux + qy * uy) >> 12;
        if (al < -eb || al > len + ea) continue;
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
}

// rope q's look into RP[q * 8 ..]: strands, 2^24 over its half-width, its colour, gloss, sheen and strand shift
function look(s, q, n, k, tk) {
  const RP = s.RP, o = q * 8, R = rwOf(k, tk, s.tw), DC = s.DC, d = q * 3;
  const coat = (s.G.fla * (40 + k * 26)) >> 8;
  RP[o] = n;
  RP[o + 1] = tdiv(16777216, R);
  for (let c = 0; c < 3; c++) RP[o + 2 + c] = DC[d + c] + (((FLW[c] - DC[d + c]) * coat) >> 8);
  RP[o + 5] = 256 - (s.G.fla > 200 ? 200 : s.G.fla) - (coat >> 1);
  // strands narrower than about an LED and a half blur into a sheen
  const sw = tdiv(R * 2, n); // a strand's width, Q8
  const fine = sw >= 384 ? 0 : sw <= 96 ? 220 : tdiv((384 - sw) * 220, 288);
  RP[o + 6] = fine;
  for (let f = 0; f < 256; f++) SPF[q * 256 + f] = SP[f] + (((200 - SP[f]) * fine) >> 8);
  let gsh = 0;
  while ((sw << gsh) < 256 && gsh < 6) gsh++;
  RP[o + 7] = gsh;
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const D = s.D, A = s.A, SG = s.SG, S = s.S, FB = s.FB;
  D.fill(32767);
  if (s.gon) raster(s, M, rwOf(s.gk, s.gtk, s.tw));
  raster(s, 0, rwOf(s.k, s.tk, s.tw));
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
  const dl = 192 + (SIN[tdiv(s.lt3 * 4096, D3) & 4095] >> 8); // 128..256, of 256
  for (let v = 0; v <= 64; v++) {
    const gl = (v * dl) >> 8, sl = 96 + gl * 2, q = v * 3;
    BGL[q] = 10 + ((gl * (52 + lw)) >> 6);
    BGL[q + 1] = 8 + ((gl * 34) >> 6);
    BGL[q + 2] = 7 + ((gl * (22 - (lw >> 1))) >> 6);
    // the steam is lit more where the lamp's glow is
    STL[q] = sl + (lw >> 1) - BGL[q];
    STL[q + 1] = sl - 4 - BGL[q + 1];
    STL[q + 2] = sl - 10 - (lw >> 2) - BGL[q + 2];
  }
  const lbd = (lb * (192 + (dl >> 2))) >> 8; // the lamp on the rope
  // each rope's look: its dough coated by the flour of its folds so far, and how fine its strands are
  const RP = s.RP;
  look(s, 0, s.n, s.k, s.tk);
  if (s.gon) look(s, 1, s.gn, s.gk, s.gtk);
  const TWK = tdiv(s.k4 * 4096, 1280); // the strands' slant: half a turn of the hank in 80 LEDs at the ends of the knob
  // twisted, the hank winds into two plies with a groove between them, once round in 18 LEDs at the ends of the knob
  const TWP = s.k4 * 28, wpl = iabs(s.k4), roll = s.roll;
  // the steam, each puff a soft round heap on the grid, thickest in the middle of its life
  const STM = s.STM, STR = s.STR;
  STM.fill(0);
  for (let i = 0; i < NS; i++) {
    const l = s.SL[i];
    if (l <= 0) continue;
    const age = s.SL0[i] - l;
    const amp = tdiv((age < 40 ? age * 6 : 240) * l, s.SL0[i]) * (s.boil + 64) >> 8;
    const r = s.SR[i] >> 4, r2 = r * r, ir = tdiv(16777216, r2); // Q4
    const qx = s.SX[i] >> 4, qy = s.SY[i] >> 4;
    const c0 = Math.max(0, (qx - r) >> 6), c1 = Math.min(16, (qx + r) >> 6);
    const r0 = Math.max(0, (qy - r) >> 6), r1 = Math.min(32, (qy + r) >> 6);
    for (let gy = r0; gy <= r1; gy++) {
      const dy = gy * 64 - qy, w2 = r2 - dy * dy;
      if (w2 <= 0) continue;
      // the row's reach, from the root table rounded up, so the test below seldom fails
      const sw = SQT[(w2 >> 11) + 1];
      const g0 = Math.max(c0, (qx - sw + 63) >> 6), g1 = Math.min(c1, (qx + sw) >> 6);
      for (let gx = g0; gx <= g1; gx++) {
        const dx = gx * 64 - qx, d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        STM[gy * 17 + gx] += (amp * (256 - ((d2 * ir) >> 16))) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    {
      const fy = y & 3, gy = y >> 2;
      for (let c = 0; c <= 16; c++) STR[c] = (STM[gy * 17 + c] * (4 - fy) + STM[(gy + 1) * 17 + c] * fy) >> 2;
    }
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r, g, b;
      if (D[p] !== 32767) {
        const i = SG[p], o = i >= M ? 8 : 0;
        const n = RP[o], gloss = RP[o + 5], gsh = RP[o + 7];
        const an = (A[p] * RP[o + 1]) >> 16; // inside -256..256, as |A| < R
        const sq = SQ[an + 256];
        const ndl = ((s.SD[i] * an) >> 8) + ((LZ * sq) >> 8);
        const ndh = ((s.SH[i] * an) >> 8) + ((HZ * sq) >> 8);
        const c = (CYL[an + 256] + ((S[p] * TWK) >> 8)) * n;
        const j = c >> 12, f = (c >> 4) & 255;
        const sp = SPF[(o << 5) + f];
        const hv = HV[(j >> gsh) & 63];
        let lum = 64 + (((ndl > 0 ? ndl : 0) * 200) >> 8);
        lum = (((lum * sp) >> 8) * hv) >> 8;
        lum = (lum * EDG[an + 256]) >> 8;
        lum = (lum * lbd) >> 8;
        let spc = (((SPEC[ndh < 0 ? 0 : ndh > 256 ? 256 : ndh] * sp) >> 8) * gloss) >> 8;
        if (wpl >= 26) {
          const cp = CYL[an + 256] + ((S[p] * TWP) >> 8) + roll;
          const pl = 256 - ((wpl * (196 - ((SP[(cp >> 4) & 255] * 196) >> 8))) >> 8);
          lum = (lum * pl) >> 8;
          spc = (spc * pl) >> 8;
        }
        r = ((RP[o + 2] * lum) >> 8) + ((spc * 250) >> 8);
        g = ((RP[o + 3] * lum) >> 8) + ((spc * 238) >> 8);
        b = ((RP[o + 4] * lum) >> 8) + ((spc * 214) >> 8);
      } else if (y >= BY) {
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
        const v = GLOW[p] * 3;
        r = BGL[v];
        g = BGL[v + 1];
        b = BGL[v + 2];
        // the steam
        const fx = x & 3, c = x >> 2;
        let st = (STR[c] * 4 + fx * (STR[c + 1] - STR[c])) >> 2;
        if (st > 0) {
          if (st > 360) st = 360;
          r += (STL[v] * st) >> 9;
          g += (STL[v + 1] * st) >> 9;
          b += (STL[v + 2] * st) >> 9;
        }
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
