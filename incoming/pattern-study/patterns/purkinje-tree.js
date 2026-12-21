// ===== Patternflow pattern =====
// Title:   Purkinje Tree
// Family:  entoptic
// Idea:    The blood vessels that lie in front of the retina cast a tree of shadow the eye never sees, because a shadow that stays on the same cells fades from sight, so the tree shows only while the lamp held up to the eye moves or the eye itself jumps: it rises dark on the edges it moves toward with a pale ghost on the edges it leaves, slides across the field with every jump of the gaze, sinks back into the glow while the hand rests and stands up whole after each blink, seen through a tear film whose lumps drift down and thicken until the next blink lays it smooth.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Purkinje tree, the entoptic shadow of the retinal vessels Jan Evangelista Purkyne described in 1823; Troxler fading, Ignaz Troxler 1804; the blue field entoptic phenomenon, Richard Scheerer 1924; the tear film's lumps and the afterimage of a light; original, pattern round 555
// Round:   555
// ===============================
// @matrix 64x128
// @knobs Sweep=-1..1, Vessels=0..4, Linger=-1..1, Lamp=-1..1
//
// Knob 1: Sweep. How the hand moves the lamp. At -1 it holds the lamp still for six seconds at a time and moves it a short way, so the tree shows mostly when the eye jumps or blinks; at the opening it strokes the lamp back and forth about once a second, a few LEDs each way, and now and then rests; at 1 it shakes the lamp in quick wide strokes with a tremor, so the tree stands sharp nearly all the time, doubled into a dark line and its pale ghost.
// Knob 2: Vessels. How much of the tree there is. At 0 only the four arcades bending round the centre of gaze and the four trunks up and down the side; each step adds a generation of branches off them, and at 4 the twigs reach in to the rim of the clear centre and out to the edges.
// Knob 3: Linger. How long the eye takes to forget, and how much of a still tree it never forgets. At -1 a fifth of a second and nearly all of it, so only the edges that are moving flash up thin; at the opening most of a second, with a faint trace of the tree left; at 1 four seconds and half the tree left, so the tree drags long ghosts and several copies stand at once. The eye's afterimage of the light itself lasts five times as long: where the lamp has shone a while the field dims and cools, and where it has just arrived it flares.
// Knob 4: Lamp. What the light is. At -1 a candle, whose red light spreads far through the wall of the eye, so the whole field glows a deep red and only the thick vessels show; at the opening a white torch, warm white where it comes in and rose farther off, with the white cells just showing; at 1 a blue lamp, whose glow stays a little tighter, where blood swallows the light, the shadows go darkest, the yellow of the macula shows as a dim spot at the centre and the white cells run round it as bright specks with dark tails, faster on every beat of the heart.
//
// The picture. The panel is the eye's own view of its retina. The centre of gaze sits a little above the middle and right of it, a clear oval with no vessels in it. The vessels come in from the optic disc at the left edge. Two arcades over the top and two under the bottom bend round the centre and stop short of a seam on the right that the branches from above and below never cross, trunks run up and down the left side, and branches off them reach in toward the centre and out to the edges. None of it is seen directly. The lamp lights the retina brightest where its light comes in and falls off across the field, white there and redder farther away as blood takes the blue and the green out of it, and the vessels throw their shadows on the cells behind them.
//
// What the eye sees. Every LED remembers, as the eye does, the shadow it has had lately, and shows only how the shadow now differs from that memory. Where a shadow has just arrived the LED goes dark; where one has just left, the cell is less tired than its neighbours and goes pale. So a still lamp shows the glow with only a faint trace of the thick vessels, and a moving one raises the tree in relief, dark on its leading edges and pale on its trailing ones, the shadow moving the opposite way to the lamp. Every block of 2 by 2 LEDs remembers the light as well, more slowly, and the tear film lies over the light in lumps of two sizes that drift down the eye.
//
// Time. The panel runs 60 ticks a second. The hand strokes the lamp back and forth round a centre that wanders on its own slow swings, turning the stroke a little each time, and now and then holds it still for a few seconds and lets the tree sink away. The eye jumps every three to seven seconds and twitches every second or so. The tree and both memories move with the retina, so each jump throws the tree up afresh in a new place. A blink comes every twenty-five seconds to a minute: the lid sweeps down and up with the lamp glowing red through it, the eye forgets the shadow and the tear film is laid down smooth, so when it opens the whole tree stands black and fades, and the film gathers into lumps over the next fifteen seconds. The heart beats about once a second and the vessels swell a little with each beat. The first update runs a second and a half so the lamp is already moving when the panel opens.
//
// The device twin, purkinje-tree.h, draws the same frames: every number is an integer, every table is built from integers at load, the clock counts microseconds and the only random number is one 32-bit draw that seeds a shift register.

const W = 64, H = 128, NPX = W * H;
const BW = W >> 1, BH = H >> 1, NBK = BW * BH; // the light is worked out on blocks of 2 by 2 LEDs
const M = 34; // margin of the vessel map round the panel, LEDs, so the tree can follow the eye and its shadow shift
const GXR = 12, GYR = 22; // how far the eye looks from straight ahead, LEDs
const SLIM = 10 << 8; // the most the shadow shifts, Q8 LEDs
const FREE = 65535; // a memory with nothing in it yet
const VW = W + 2 * M, VH = H + 2 * M;
const TICK = 16667; // 60 ticks a second
const WARM = 90; // ticks run before the first frame
const FX = 37 << 8, FY = 62 << 8; // the centre of gaze, Q8 LEDs
const EYS = 196; // the arcades run on an oval: rows count 196/256 of a column round the centre
const DX = 3 << 8, DY = 78 << 8; // the optic disc
const FAZ = 7 << 8; // the radius of the field with no vessels
const CX = 32 << 8, CY = 64 << 8;
const NSTK = 1024; // vessels waiting to grow
const NP = 24, PL = 32; // the capillary paths round the centre and the points on each
const NS = 56; // white cells
const NR = 1024; // steps of the light's fall-off
// the tear film over the eye: two grids of lumps, 12 and 5 LEDs a cell, that wrap round
const C1 = 12, G1W = 8, G1H = 16, C2 = 5, G2W = 16, G2H = 40;
const TAMP = 260; // how much the film's lumps bend the light, Q8
const SHIFT = 200; // the shadow moves 200/256 of the way the hand's strokes move the light, the other way
const SHC = 40; // and 40/256 of where the strokes centre and where the eye looks, which the eye has long since stopped seeing

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const COS = (a) => SIN[(a + 256) & 1023];
// the arctangent of k/256 for k 0..256, in 1024ths of a turn, found from the sine table
const ATAN = new Int32Array(257);
{
  let a = 0;
  for (let k = 0; k <= 256; k++) {
    while (a < 128 && SIN[a] * 256 < k * SIN[a + 256]) a++;
    ATAN[k] = a;
  }
}
// the angle of (x, y) in 1024ths of a turn, -512..512
function iatan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  let a = ay <= ax ? ATAN[((ay * 256) / ax) | 0] : 256 - ATAN[((ax * 256) / ay) | 0];
  if (x < 0) a = 512 - a;
  return y < 0 ? -a : a;
}
// a turn's difference brought into -512..511
const wrapA = (a) => ((a + 512) & 1023) - 512;
// the length of (x, y) in Q8 LEDs, both in Q8
const len8 = (x, y) => isqrt(((x >> 4) * (x >> 4) + (y >> 4) * (y >> 4))) << 4;

// exp(-i/64) in Q12 for i 0..1023
const EXPD = new Int32Array(1024);
{
  let e = 1 << 24;
  for (let i = 0; i < 1024; i++) { EXPD[i] = (e + 2048) >> 12; e = Math.floor((e * 16128) / 16384); }
}
// a vessel's shadow across it: 255 on the axis, falling to 0 at the soft edge, by squared distance over squared reach, Q8
const PROF = new Int32Array(257);
for (let q = 0; q <= 256; q++) {
  const u = 256 - q; // 1 - (r/R)^2
  PROF[q] = (255 * isqrt(u * u * u)) >> 12; // (1 - (r/R)^2)^1.5
}
// the heart's swell through one beat, Q8: a quick rise and a slow fall
const PULSE = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  if (i < 96) PULSE[i] = (i * 256) / 96 | 0;
  else PULSE[i] = (256 * EXPD[clamp(((i - 96) * 64) / 170 | 0, 0, 1023)]) >> 12;
}
// smoothstep in Q8, for the film's lumps
const SM = new Int32Array(257);
for (let f = 0; f <= 256; f++) SM[f] = (f * f * (768 - 2 * f)) >> 16;
// the lamps, Q8 a channel: a candle through the eyelid, a white torch, a blue lamp
const CANDLE = [255, 120, 40], TORCH = [255, 240, 222], BLUE = [64, 120, 255];
// the most the panel shows
const PEAK = 205;
// the part of a still shadow the eye never quite forgets, Q8, at the opening; Linger takes it from 16 to 128
const RES = 72;
// how hard the eye's tiredness of the light shows, Q8
const KA = 300;
// per setting of Vessels: generations of branching, the thinnest vessel (Q8 LEDs) and steps between branches
const GENS = [0, 1, 2, 3, 5];
const WMIN = [400, 330, 270, 220, 180];
const BRSTEP = [28, 22, 17, 13, 10];

function newState() {
  return {
    init: 0, acc: 0, t: 0, sr: 1, seed: 1, pend: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, nv: -1,
    V: new Uint8Array(VW * VH), // the vessels' shadow, the map the light shifts
    A: new Uint16Array(NPX), // what each LED remembers of its shadow, Q8
    OUT: new Uint8Array(NPX * 3),
    RAMP: new Int32Array(NR * 3), RL: new Int32Array(NR), rk4: -9999,
    B: new Uint16Array(NBK), // what each block remembers of the light on it, Q8
    GK: new Int32Array(NBK * 3), // each block's light, red, green and blue gains, Q8
    btx: 0, bty: 0,
    fresh: 1,
    G1: new Int8Array(G1W * G1H), G2: new Int8Array(G2W * G2H), // the tear film's lumps
    t1x: 0, t1y: 0, t2x: 0, t2y: 0, tsb: 0, // how far the film has run, and the time since the last blink
    C1X: new Int32Array(BW * 3), C2X: new Int32Array(BW * 3),
    STK: new Int32Array(NSTK * 8),
    PX: new Int32Array(NP * PL), PY: new Int32Array(NP * PL),
    SU: new Int32Array(NS), // where each white cell is along its path, Q8 points
    SP: new Int32Array(NS), SV: new Int32Array(NS), // the path each cell is on and its pace, Q8
    // the hand: the place its strokes centre on, the stroke it is making, where it is, its tremor
    ph1: 0, ph2: 0, ph3: 0, ph4: 0, hcx: CX, hcy: CY,
    hold: 0, sdir: 0, sgn: 1, htx: CX, hty: CY, bx: CX, by: CY,
    q1: 0, q2: 0, q3: 0,
    hx: CX, hy: CY,
    // the eye: where it looks, where it is jumping to, the next jump and twitch, the lid
    gx: 0, gy: 0, gtx: 0, gty: 0, gjump: 0, sacN: 200, micN: 60, lid: -1, blinkN: 1800,
    beat: 0, beatLen: 56, pul: 0, pvel: 0,
    sx: 0, sy: 0, tx: 0, ty: 0,
  };
}

function xr(s) { let x = s.sr; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; s.sr = x >>> 0; return s.sr; }
const rr = (s, n) => ((xr(s) >>> 16) * n) >>> 16;

// one step of shadow, a soft disc of radius w (Q8) at (x, y) (Q8), kept where it is darkest
function stamp(s, x, y, w) {
  const V = s.V;
  const R = w + 160;
  const R2 = (R * R) >> 8;
  const shade = Math.min(255, 120 + ((w * 100) >> 8));
  const x0 = (x - R) >> 8, x1 = (x + R) >> 8, y0 = (y - R) >> 8, y1 = (y + R) >> 8;
  for (let yy = y0; yy <= y1 + 1; yy++) {
    const Y = yy + M;
    if (Y < 0 || Y >= VH) continue;
    const dy = (yy << 8) - y;
    for (let xx = x0; xx <= x1 + 1; xx++) {
      const X = xx + M;
      if (X < 0 || X >= VW) continue;
      const dx = (xx << 8) - x;
      const d2 = (dx * dx + dy * dy) >> 8;
      const q = ((d2 << 8) / R2) | 0;
      if (q >= 256) continue;
      const v = (PROF[q] * shade) >> 8;
      const o = Y * VW + X;
      if (v > V[o]) V[o] = v;
    }
  }
}

// push a vessel to grow: where, which way, how wide, its generation, how long it may run, its kind, its side
function push(s, n, x, y, a, w, g, len, kind, side) {
  if (n >= NSTK) return n;
  const o = n * 8, K = s.STK;
  K[o] = x; K[o + 1] = y; K[o + 2] = a; K[o + 3] = w; K[o + 4] = g; K[o + 5] = len; K[o + 6] = kind; K[o + 7] = side;
  return n + 1;
}

// kinds of vessel: an arcade bending round the centre, a trunk running out from the disc,
// a branch running outward, a twig reaching in toward the centre
const ARC = 0, TRUNK = 1, OUTB = 2, INB = 3;

// grow the whole tree for this setting of Vessels into V
function buildTree(s) {
  s.V.fill(0);
  const nv = s.nv;
  const G = GENS[nv], wmin = WMIN[nv], brs = BRSTEP[nv];
  // the tree is the same eye whatever the setting: its own shift register from the seed
  const keep = s.sr;
  s.sr = (s.seed ^ 0x9e3779b9) >>> 0 || 1;
  let n = 0;
  // the arcades, vein and artery above and below, and the trunks up and down the left side
  n = push(s, n, DX, DY, -200, 760, 0, 400, ARC, 1);
  n = push(s, n, DX, DY - 300, -176, 590, 0, 400, ARC, 1);
  n = push(s, n, DX, DY, 196, 740, 0, 400, ARC, -1);
  n = push(s, n, DX, DY + 300, 172, 580, 0, 400, ARC, -1);
  n = push(s, n, DX, DY, -286, 600, 0, 300, TRUNK, 1);
  n = push(s, n, DX, DY, 290, 610, 0, 300, TRUNK, -1);
  n = push(s, n, DX, DY, -340, 470, 0, 260, TRUNK, 1);
  n = push(s, n, DX, DY, 350, 460, 0, 260, TRUNK, -1);
  const K = s.STK;
  while (n > 0) {
    n--;
    const o = n * 8;
    let x = K[o], y = K[o + 1], a = K[o + 2], w = K[o + 3];
    const g = K[o + 4], kind = K[o + 6], side = K[o + 7];
    let len = K[o + 5];
    let kap = 0, nextBr = (brs >> 1) + rr(s, brs), bside = (rr(s, 2) << 1) - 1;
    let a0 = a;
    let swept = 0, angp = iatan2(((y - FY) * EYS) >> 8, x - FX);
    const R = kind === ARC ? (w > 650 ? 23 << 8 : 20 << 8) : 0;
    while (len-- > 0) {
      const rx = x - FX, ry = y - FY;
      const r = len8(rx, ry);
      const ang = iatan2(ry, rx);
      let want;
      if (kind === ARC) {
        // round the centre on the oval, pulled in or out to the arcade's size, until it nears the line to the right of the centre
        const ey = (ry * EYS) >> 8;
        const re = len8(rx, ey), ae = iatan2(ey, rx);
        swept += wrapA(ae - angp);
        angp = ae;
        const pull = clamp(((re - R) * 12) >> 8, -170, 170);
        if ((swept < 0 ? -swept : swept) < 290) {
          const t = (ae + side * 256 + side * pull) & 1023;
          want = iatan2(((SIN[t] * 256) / EYS) | 0, COS(t));
        } else want = a; // past it, the arcade runs straight on

      } else if (kind === TRUNK) {
        want = iatan2(y - DY, x - DX); // straight out from the disc
      } else if (kind === OUTB) {
        want = a0 + (wrapA(ang - a0) >> 2); // on the way it set out, bending a little away from the centre
        // keep off the line through the centre to the right, which no vessel crosses
        if (x > FX && ((side > 0 && y > FY - (5 << 8)) || (side < 0 && y < FY + (5 << 8)))) want = ang - side * 120;
      } else {
        want = ang + 512; // toward the centre
      }
      const turn = clamp(wrapA(want - a) >> 3, -6, 6);
      kap = clamp(kap + rr(s, 5) - 2, -7, 7);
      a = (a + turn + (kap >> 1)) & 1023;
      x += (COS(a) * 128) >> 14;
      y += (SIN[a] * 128) >> 14;
      // a twig thins to a point as it nears the clear centre
      let sw = kind === INB ? (w * clamp((r - FAZ) >> 4, 64, 256)) >> 8 : w;
      // and every vessel thins to a point over the last eight LEDs before the line to the right of the centre
      if (x > FX + (2 << 8)) sw = (sw * clamp((side > 0 ? FY - (4 << 8) - y : y - FY - (4 << 8)) >> 3, 64, 256)) >> 8;
      stamp(s, x, y, sw);
      // where a vessel stops: off the map, into the clear centre, or thinned out
      if (x < -(M - 2) << 8 || x > (W + M - 2) << 8 || y < -(M - 2) << 8 || y > (H + M - 2) << 8) break;
      if (r < FAZ + (kind === INB ? 256 : 768)) break;
      // no vessel crosses the line that runs out from the centre to the right: those from above stop short of it, and those from below
      if (x > FX + (2 << 8) && (side > 0 ? y > FY - (4 << 8) : y < FY + (4 << 8))) break;
      // a vessel narrows a little as it runs
      if ((len & 15) === 0) w = (w * 250) >> 8;
      // the arcades and trunks run on to their end however thin; a branch stops when it is too thin
      if (g === 0 && w < 300) w = 300;
      if (w < wmin) break;
      if (--nextBr <= 0) {
        nextBr = (brs >> 1) + rr(s, brs + (brs >> 1));
        if (g < G) {
          if (rr(s, 3)) bside = -bside;
          const da = 80 + rr(s, 110);
          const ca = (a + bside * da) & 1023;
          let cw = (w * (150 + rr(s, 44))) >> 8;
          // a branch that points toward the centre and starts near it reaches in as a twig
          const toward = COS(ca) * (-rx >> 8) + SIN[ca] * (-ry >> 8) > 0;
          const ck = toward && r < (34 << 8) ? INB : OUTB;
          if (ck === INB) cw = (cw * 200) >> 8; // the twigs into the centre are fine
          if (cw >= wmin) n = push(s, n, x, y, ca, cw, g + 1, ck === INB ? (r - FAZ) >> 7 : 60 + ((cw * 120) >> 8), ck, side);
          w = (w * (g === 0 ? 246 : 236)) >> 8;
          // the vessel gives way to its branch: an arcade or a trunk kinks a little, a branch forks
          const kink = g === 0 ? da >> 3 : da >> 1;
          a = (a - bside * kink) & 1023;
          a0 = (a0 - bside * kink) & 1023;
        }
      }
    }
  }
  s.sr = keep;
}

// the capillary paths the white cells run: in from round the centre to the rim of the clear field, along it and out again
function buildPaths(s) {
  const keep = s.sr;
  s.sr = (s.seed ^ 0x7f4a7c15) >>> 0 || 1;
  for (let p = 0; p < NP; p++) {
    const th0 = ((p * 1024) / NP | 0) + rr(s, 40);
    const dth = (50 + rr(s, 70)) * ((p & 1) ? 1 : -1);
    const rout = (13 << 8) + rr(s, 9 << 8), rin = FAZ + 256 + rr(s, 3 << 8);
    const ph = rr(s, 1024);
    for (let i = 0; i < PL; i++) {
      let r, th;
      if (i < 10) { r = rout + (((rin - rout) * i) / 10 | 0); th = th0 + ((dth * 2 * i) / 100 | 0); }
      else if (i < 22) { r = rin; th = th0 + ((dth * (20 + ((i - 10) * 60) / 12)) / 100 | 0); }
      else { r = rin + (((rout - rin) * (i - 21)) / 10 | 0); th = th0 + ((dth * (80 + ((i - 21) * 20) / 10)) / 100 | 0); }
      r += (SIN[(ph + i * 97) & 1023] * 150) >> 14; // the capillary wanders a little
      th &= 1023;
      s.PX[p * PL + i] = FX + ((COS(th) * (r >> 4)) >> 10);
      s.PY[p * PL + i] = FY + ((SIN[th] * (r >> 4)) >> 10);
    }
  }
  for (let j = 0; j < NS; j++) { s.SU[j] = rr(s, (PL - 1) << 8); s.SP[j] = rr(s, NP); s.SV[j] = 150 + rr(s, 210); }
  s.sr = keep;
}

// a fresh tear film, laid by a blink
function film(s) {
  for (let i = 0; i < G1W * G1H; i++) s.G1[i] = rr(s, 256) - 128;
  for (let i = 0; i < G2W * G2H; i++) s.G2[i] = rr(s, 256) - 128;
  s.tsb = 0;
}

function tick(s) {
  s.t++;
  const k1 = s.k1;
  // the hand: how much it moves, from Sweep
  const move = k1 + 256; // 0..512
  // it wiggles the light back and forth in strokes, each held a moment; at -1 the holds are long, at 1 there are hardly any
  if (--s.hold <= 0) {
    const base = move < 256 ? 50 + (((256 - move) * 330) >> 8) : 50 - (((move - 256) * 34) >> 8);
    s.hold = base + rr(s, base + 20);
    if (rr(s, 65536) < ((512 - move) * (512 - move)) >> 4) s.hold += 90 + rr(s, 60 + ((512 - move) >> 1)); // now and then it holds still, often when it hardly moves
    s.sdir = (s.sdir + rr(s, 161) - 80) & 1023; // the stroke turns a little each time
    s.sgn = -s.sgn; // and comes back the other way
    const amp = (((6 << 8) + rr(s, 8 << 8) + ((move * (6 << 8)) >> 9)) * 128) >> 8;
    s.htx = s.hcx + ((s.sgn * COS(s.sdir) * (amp >> 4)) >> 10);
    s.hty = s.hcy + ((s.sgn * SIN[s.sdir] * (amp >> 4)) >> 10);
  }
  // the place the strokes centre on wanders slowly over the eye
  s.ph1 = (s.ph1 + 23) & 0xfffff; s.ph2 = (s.ph2 + 15) & 0xfffff; s.ph3 = (s.ph3 + 9) & 0xfffff; s.ph4 = (s.ph4 + 31) & 0xfffff;
  s.hcx = CX + ((SIN[(s.ph1 >> 10) & 1023] * 14) >> 6) + ((SIN[(s.ph3 >> 10) & 1023] * 8) >> 6);
  s.hcy = CY + ((SIN[((s.ph2 >> 10) + 300) & 1023] * 30) >> 6) + ((SIN[(s.ph4 >> 10) & 1023] * 10) >> 6);
  // the hand gets there in a few ticks, faster the more it moves
  const sp = 24 + ((move * 40) >> 9);
  s.bx += ((s.htx - s.bx) * sp) >> 8;
  s.by += ((s.hty - s.by) * sp) >> 8;
  // a small tremor on top, larger the more it moves
  s.q1 = (s.q1 + 22) & 1023; s.q2 = (s.q2 + 47) & 1023; s.q3 = (s.q3 + 61) & 1023;
  const tw = (move * move) >> 9;
  s.hx = s.bx + (((SIN[s.q1] + SIN[s.q3]) * tw) >> 13);
  s.hy = s.by + (((SIN[(s.q2 + 200) & 1023] + SIN[s.q1]) * tw) >> 13);
  // the eye: a jump every three to seven seconds, a twitch every second or so
  if (--s.sacN <= 0) {
    s.sacN = 180 + rr(s, 240);
    s.gtx = (rr(s, 2 * GXR + 1) - GXR) << 8; s.gty = (rr(s, 2 * GYR + 1) - GYR) << 8;
    s.gjump = 3;
  } else if (--s.micN <= 0) {
    s.micN = 30 + rr(s, 60);
    s.gtx = clamp(s.gtx + rr(s, 257) - 128, -(GXR << 8), GXR << 8); s.gty = clamp(s.gty + rr(s, 257) - 128, -(GYR << 8), GYR << 8);
    s.gjump = 2;
  }
  if (s.gjump > 0) {
    s.gx += ((s.gtx - s.gx) / s.gjump) | 0;
    s.gy += ((s.gty - s.gy) / s.gjump) | 0;
    s.gjump--;
  }
  // the lid
  if (s.lid >= 0) { s.lid++; if (s.lid === 7) film(s); if (s.lid > 20) s.lid = -1; }
  else if (--s.blinkN <= 0) { s.blinkN = 1500 + rr(s, 2100); s.lid = 0; }
  // the tear film runs down the eye and slowly thins between blinks
  s.t1y = (s.t1y + 5) % ((G1H * C1) << 8); s.t1x = (s.t1x + 1) % ((G1W * C1) << 8);
  s.t2y = (s.t2y + 9) % ((G2H * C2) << 8); s.t2x = (s.t2x + (G2W * C2 << 8) - 2) % ((G2W * C2) << 8);
  if (s.tsb < 100000) s.tsb++;
  // the heart
  s.beat += (1024 << 8) / s.beatLen | 0;
  if (s.beat >= 1024 << 8) { s.beat -= 1024 << 8; s.beatLen = 50 + rr(s, 12); }
  const bp = s.beat >> 8;
  s.pul = PULSE[bp];
  s.pvel = bp < 96 ? 256 : 0;
  // the white cells run their paths, faster on the beat
  const v = 60 + ((s.pul * 3) >> 2) + s.pvel;
  for (let j = 0; j < NS; j++) {
    s.SU[j] += (v * s.SV[j]) >> 8;
    // at the end of its path a cell comes round on another, at its own pace
    if (s.SU[j] >= (PL - 1) << 8) { s.SU[j] -= (PL - 1) << 8; s.SP[j] = rr(s, NP); s.SV[j] = 150 + rr(s, 210); }
  }
  s.pend++;
}

// the light falling across the field from where it comes in: by squared distance in 16 LED steps, Q8 a channel,
// and its brightness, worked out again only when Lamp turns
function ramp(s) {
  const k4 = s.k4;
  if (k4 === s.rk4) return;
  s.rk4 = k4;
  const lamp = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    lamp[c] = k4 < 0 ? TORCH[c] + (((CANDLE[c] - TORCH[c]) * -k4) >> 8) : TORCH[c] + (((BLUE[c] - TORCH[c]) * k4) >> 8);
  }
  // how far each colour gets through the eye before blood takes it, LEDs
  const LEN = [60, 34, 25];
  for (let i = 0; i < NR; i++) {
    const d = isqrt(((i * 16 + 8) << 8)); // Q4 LEDs
    for (let c = 0; c < 3; c++) {
      const e = EXPD[Math.min(1023, ((d * 4) / LEN[c]) | 0)];
      s.RAMP[i * 3 + c] = (lamp[c] * (PEAK * (30 + ((226 * e) >> 12)) >> 8)) >> 8;
    }
    s.RL[i] = (s.RAMP[i * 3] * 3 + s.RAMP[i * 3 + 1] * 4 + s.RAMP[i * 3 + 2]) >> 3;
  }
}

function knobs(s) {
  s.nv = clamp((s.k2 + 128) >> 8, 0, 4);
}

export function setup(params) {
  params.st = newState();
}

const knob256 = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.k1 = knob256(kv[0], -256, 256);
  s.k2 = knob256(kv[1], 0, 1024);
  s.k3 = knob256(kv[2], -256, 256);
  s.k4 = knob256(kv[3], -256, 256);
  const nv0 = s.nv;
  knobs(s);
  if (!s.init) {
    s.init = 1;
    s.sr = (rnd32() | 1) >>> 0;
    s.seed = xr(s);
    buildPaths(s);
    film(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (s.nv !== nv0) buildTree(s);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
  paint(s);
}

// how much of the way the memory follows the shadow over n ticks, Q12. Its time is
// 12 ticks at -1, 54 at the opening and 240 at 1, twenty times over the knob's turn
function follow(k3, n, mul) {
  const tau = ((mul * 12 * 4096) / EXPD[((k3 + 256) * 3) >> 3]) | 0;
  const step = (4096 / tau) | 0;
  let keep = 4096;
  for (let i = 0; i < n; i++) keep -= (keep * step) >> 12;
  return 4096 - keep;
}

// move a memory with the retina by (dx, dy) LEDs; what comes in at the edge has nothing in it yet
function scroll(Q, w, h, dx, dy) {
  const y0 = dy > 0 ? h - 1 : 0, y1 = dy > 0 ? -1 : h, ys = dy > 0 ? -1 : 1;
  const x0 = dx > 0 ? w - 1 : 0, x1 = dx > 0 ? -1 : w, xs = dx > 0 ? -1 : 1;
  for (let y = y0; y !== y1; y += ys) {
    const sy = y - dy;
    for (let x = x0; x !== x1; x += xs) {
      const sx = x - dx;
      Q[y * w + x] = sx >= 0 && sx < w && sy >= 0 && sy < h ? Q[sy * w + sx] : FREE;
    }
  }
}

function paint(s) {
  const n = Math.min(s.pend, 8);
  s.pend = 0;
  const f = follow(s.k3, n, 1), fl = follow(s.k3, n, 5);
  // where the light comes into the eye, and the shadow's shift the other way
  s.sx = clamp(-(((s.hx - s.hcx) * SHIFT + (s.hcx - CX - s.gx) * SHC) >> 8), -SLIM, SLIM);
  s.sy = clamp(-(((s.hy - s.hcy) * SHIFT + (s.hcy - CY - s.gy) * SHC) >> 8), -SLIM, SLIM);
  // the tree is on the retina, so it goes where the eye goes, in whole LEDs, and the retina's memory with it
  const tx = (s.gx + 128) >> 8, ty = (s.gy + 128) >> 8;
  if (tx !== s.tx || ty !== s.ty) { scroll(s.A, W, H, tx - s.tx, ty - s.ty); s.tx = tx; s.ty = ty; }
  const btx = tx >> 1, bty = ty >> 1; // the light's memory goes with it in whole blocks
  if (btx !== s.btx || bty !== s.bty) { scroll(s.B, BW, BH, btx - s.btx, bty - s.bty); s.btx = btx; s.bty = bty; }
  ramp(s);
  const k4 = s.k4;
  const tgtk = 256 - (RES + ((s.k3 * 56) >> 8)); // the longer the eye lingers, the more of a still tree it keeps
  const blue = k4 > 0 ? k4 : 0;
  const gD = 330 + ((blue * 80) >> 8) - (k4 < 0 ? (-k4 * 90) >> 8 : 0), gB = 150;
  // the vessels swell on the beat
  const sw = 256 + ((s.pul * 18) >> 8);
  // the bilinear weights of the shift, the same for every LED
  const ox = s.sx >> 8, oy = s.sy >> 8, fx = s.sx & 255, fy = s.sy & 255;
  const w00 = (256 - fx) * (256 - fy), w01 = fx * (256 - fy), w10 = (256 - fx) * fy, w11 = fx * fy;
  // the lid: its edge, in Q8 rows from the top
  let lidY = -(4 << 8);
  if (s.lid >= 0) {
    const L = s.lid;
    lidY = L < 5 ? ((L * (H + 8)) << 8) / 5 | 0 : L < 9 ? (H + 8) << 8 : (((20 - L) * (H + 8)) << 8) / 11 | 0;
  }
  const ex4 = s.hx >> 4, ey4 = s.hy >> 4; // the light itself stays where the hand holds it
  const V = s.V, A = s.A, B = s.B, OUT = s.OUT, RAMP = s.RAMP, RL = s.RL;
  // the film: which cells and how far across, for each column of blocks, in both grids
  for (let bx = 0; bx < BW; bx++) {
    const X1 = ((bx << 9) + s.t1x) % ((G1W * C1) << 8), X2 = ((bx << 9) + s.t2x) % ((G2W * C2) << 8);
    const c1 = (X1 / (C1 << 8)) | 0, c2 = (X2 / (C2 << 8)) | 0;
    s.C1X[bx * 3] = c1; s.C1X[bx * 3 + 1] = SM[(((X1 % (C1 << 8)) / C1) | 0)]; s.C1X[bx * 3 + 2] = (c1 + 1) % G1W;
    s.C2X[bx * 3] = c2; s.C2X[bx * 3 + 1] = SM[(((X2 % (C2 << 8)) / C2) | 0)]; s.C2X[bx * 3 + 2] = (c2 + 1) % G2W;
  }
  const G1 = s.G1, G2 = s.G2, C1X = s.C1X, C2X = s.C2X, GK = s.GK;
  // a new film is smooth; it gets lumpier for fifteen seconds
  const tc = 150 + Math.min(106, ((s.tsb * 106) / 900) | 0);
  const fbl = s.fresh ? 4096 : fl;
  // red light spreads far through the eye's wall, blue hardly at all: the glow is wider by candle and tighter in blue
  const kz = 256 + ((s.k4 * (s.k4 < 0 ? 140 : 50)) >> 8);
  s.fresh = 0;
  // the light on each block: how bright it comes in there, how tired the eye is of it, the film over it
  for (let by = 0; by < BH; by++) {
    const y = by << 1;
    const lr = clamp(((lidY - (y << 8)) * 43) >> 8, 0, 256);
    const open = 256 - lr;
    const fy2 = ((y << 4) + 8 - ey4) * ((y << 4) + 8 - ey4);
    const Y1 = ((y << 8) - s.t1y + ((G1H * C1) << 8)) % ((G1H * C1) << 8), Y2 = ((y << 8) - s.t2y + ((G2H * C2) << 8)) % ((G2H * C2) << 8);
    const r1 = (Y1 / (C1 << 8)) | 0, f1 = SM[(((Y1 % (C1 << 8)) / C1) | 0)], r2 = (Y2 / (C2 << 8)) | 0, f2 = SM[(((Y2 % (C2 << 8)) / C2) | 0)];
    const a1 = r1 * G1W, b1 = ((r1 + 1) % G1H) * G1W, a2 = r2 * G2W, b2 = ((r2 + 1) % G2H) * G2W;
    for (let bx = 0; bx < BW; bx++) {
      const j = by * BW + bx;
      const dx = (bx << 5) + 8 - ex4;
      const d2 = (((dx * dx + fy2) >> 8) * kz) >> 8;
      const kb = (d2 >> 4) > NR - 1 ? NR - 1 : d2 >> 4;
      const L = RL[kb];
      // the eye tires of the light too, more slowly: brighter where it has just come, dim and cool where it has been
      let b = B[j];
      if (b === FREE) b = L << 8;
      const g = clamp(256 + (((L - (b >> 8)) * KA) >> 8), 40, 420);
      B[j] = b + (((((L * open) >> 8) << 8) - b) * fbl >> 12);
      let gr = g, gg = g, gb = g;
      if (g < 256) { const t = 256 - g; gr = Math.max(0, 256 - ((t * 300) >> 8)); gb = 256 - ((t * 140) >> 8); }
      // the film's lumps, two grids, the finer at a quarter weight
      const c1 = C1X[bx * 3], e1 = C1X[bx * 3 + 1], n1 = C1X[bx * 3 + 2];
      const c2 = C2X[bx * 3], e2 = C2X[bx * 3 + 1], n2 = C2X[bx * 3 + 2];
      const u1 = (G1[a1 + c1] << 8) + (G1[a1 + n1] - G1[a1 + c1]) * e1, v1 = (G1[b1 + c1] << 8) + (G1[b1 + n1] - G1[b1 + c1]) * e1;
      const u2 = (G2[a2 + c2] << 8) + (G2[a2 + n2] - G2[a2 + c2]) * e2, v2 = (G2[b2 + c2] << 8) + (G2[b2 + n2] - G2[b2 + c2]) * e2;
      const T = (((u1 << 8) + (v1 - u1) * f1) >> 16) + ((((u2 << 8) + (v2 - u2) * f2) >> 16) >> 2);
      const tf = 256 + ((((T * tc) >> 8) * TAMP) >> 8);
      GK[j * 3] = (RAMP[kb * 3] * ((gr * tf) >> 8)) >> 8; GK[j * 3 + 1] = (RAMP[kb * 3 + 1] * ((gg * tf) >> 8)) >> 8; GK[j * 3 + 2] = (RAMP[kb * 3 + 2] * ((gb * tf) >> 8)) >> 8;
    }
  }
  for (let y = 0; y < H; y++) {
    // the lid covers rows above its edge, with a soft edge six rows deep
    const lr = clamp(((lidY - (y << 8)) * 43) >> 8, 0, 256);
    const open = 256 - lr;
    const fy2 = ((y << 4) - ey4) * ((y << 4) - ey4);
    const fo = lr > 128 ? 900 : f; // in the dark the eye forgets fast
    const vrow = (y - ty + M + oy) * VW + M - tx + ox;
    const grow = (y >> 1) * BW;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = vrow + x;
      let S = (V[o] * w00 + V[o + 1] * w01 + V[o + VW] * w10 + V[o + VW + 1] * w11) >> 16;
      S = (S * sw) >> 8;
      let a = A[i];
      if (a === FREE) a = S * tgtk; // retina just come into view: used to its shadow already
      const c = S - (a >> 8);
      let m = c > 0 ? 256 - ((c * gD) >> 8) : 256 + ((-c * gB) >> 8);
      m = clamp(m, 24, 400);
      m = (m * open) >> 8;
      // remember: toward this shadow, or toward none in the dark
      const tgt = lr > 128 ? 0 : S * tgtk;
      A[i] = clamp(a + (((tgt - a) * fo) >> 12), 0, 65535);
      const dx = (x << 4) - ex4;
      const d2 = (dx * dx + fy2) >> 8;
      const ri = ((d2 >> 4) > NR - 1 ? NR - 1 : d2 >> 4) * 3;
      const gk = (grow + (x >> 1)) * 3;
      const q = i * 3;
      // under the lid the light still comes through it, red
      OUT[q] = Math.min(255, ((GK[gk] * m) >> 8) + ((RAMP[ri] * lr * 115) >> 16));
      OUT[q + 1] = Math.min(255, ((GK[gk + 1] * m) >> 8) + ((RAMP[ri + 1] * lr * 20) >> 16));
      OUT[q + 2] = Math.min(255, ((GK[gk + 2] * m) >> 8) + ((RAMP[ri + 2] * lr * 8) >> 16));
    }
  }
  // in blue light the macula's yellow shows as a dim spot, and the white cells come out
  if (blue > 0) {
    const mac = (blue * 70) >> 8;
    const mx = (FX >> 8) + tx, my = (FY >> 8) + ty;
    for (let y = my - 6; y <= my + 6; y++) for (let x = mx - 6; x <= mx + 6; x++) {
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const dx = (x - mx) << 8, dy = (y - my) << 8;
      const q2 = ((dx * dx + dy * dy) >> 8) / 36 | 0; // over 6 LEDs squared
      if (q2 >= 256) continue;
      const k = (PROF[q2] * mac) >> 8;
      const q = (y * W + x) * 3;
      OUT[q] = (OUT[q] * (256 - (k >> 1))) >> 8; OUT[q + 1] = (OUT[q + 1] * (256 - (k >> 1))) >> 8; OUT[q + 2] = (OUT[q + 2] * (256 - k)) >> 8;
    }
  }
  const vis = clamp(((k4 + 200) * 256) / 456 | 0, 0, 256);
  if (vis > 0 && s.lid < 0) {
    for (let j = 0; j < NS; j++) {
      const p = s.SP[j];
      cell(s, p, s.SU[j], (vis * 400) >> 8, 1);
      cell(s, p, s.SU[j] - 400, (vis * 110) >> 8, -1);
      cell(s, p, s.SU[j] - 800, (vis * 70) >> 8, -1);
    }
  }
}

// a white cell brightens, the red ones piled behind it darken: a 2 by 2 splat at point u (Q8) along path p
function cell(s, p, u, k, sign) {
  if (u < 0) return;
  const i = u >> 8, fu = u & 255;
  const b = p * PL + i;
  const px = s.PX[b] + (((s.PX[b + 1] - s.PX[b]) * fu) >> 8) + (s.tx << 8);
  const py = s.PY[b] + (((s.PY[b + 1] - s.PY[b]) * fu) >> 8) + (s.ty << 8);
  const x0 = px >> 8, y0 = py >> 8, fx = px & 255, fy = py & 255;
  const OUT = s.OUT;
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
    const x = x0 + dx, y = y0 + dy;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const wgt = ((dx ? fx : 256 - fx) * (dy ? fy : 256 - fy)) >> 8;
    const g = (k * wgt) >> 8;
    const mm = sign > 0 ? 256 + g : 256 - g;
    const q = (y * W + x) * 3;
    OUT[q] = Math.min(255, (OUT[q] * mm) >> 8);
    OUT[q + 1] = Math.min(255, (OUT[q + 1] * mm) >> 8);
    OUT[q + 2] = Math.min(255, (OUT[q + 2] * mm) >> 8);
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const OUT = s.OUT;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, OUT[q], OUT[q + 1], OUT[q + 2]);
  }
}
