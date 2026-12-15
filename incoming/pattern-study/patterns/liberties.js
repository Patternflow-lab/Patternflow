// ===== Patternflow pattern =====
// Title:   Liberties
// Family:  weiqi
// Idea:    Two players lay black and white stones in turn on the points of a lamplit board, and a group left with no empty point beside it is lifted off whole, so walls grow, fence off ground and die; when neither side has a move worth making the ground is counted, the stones of one part of the board go back to the bowls, and the fight opens there again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the capture rule of Go (weiqi, baduk), played by two rule-of-thumb players; original code, pattern round 501
// Round:   501
// ===============================
// @matrix 64x128
// @knobs Contact=-1..1, Lines=0..4, Height=-1..1, Handicap=-1..1
//
// Knob 1: Contact. How close the players come to each other's stones. At -1 they keep a point of air between the colours and add to their own stones in lines and one-point jumps, so black and white walls face each other across a gap, fence off big separate fields and little is ever taken; at the opening the groups touch here and there; at 1 they play against the enemy, cut and put groups in atari, so the colours knit into a tangle and groups are lifted off all the time.
// Knob 2: Lines. How the board is ruled: 6 by 12 points 10 LEDs apart at 0, 8 by 16 at 1, 10 by 21 at the opening 2, 12 by 25 at 3 and 16 by 32 points 4 LEDs apart at 4. A new ruling sets up a fresh game already half played.
// Knob 3: Height. Where the players like to stand. At -1 they keep low, on the second line, and the middle of the board stays open; at the opening they start on the third line, in the corners and along the sides; at 1 they play high and into the middle, so walls face outward and the edges are taken last.
// Knob 4: Handicap. Which side is stronger. At the opening 0.06 the two are even; toward 1 white plays more and more loosely and black starts every game with up to six stones on the star points, so black holds about twice as many stones as white; toward -1 the same for white.
//
// The board. A pale wooden board under one lamp that drifts slowly over it (periods of 71 and 113 seconds), lines ruled in dark brown and star points marked. The stones are lenses: black slate with a soft sheen and white shell with a warmer glow, lit from the upper left, each with a soft shadow to the lower right. A new stone lands with a short glint; a captured group fades off in the order its stones are picked up.
//
// The game. Every point is either empty, black or white. A group is a set of same-coloured stones joined along the lines, and its liberties are the empty points beside it. A move that leaves an enemy group without liberties takes it off the board; a move that leaves its own group without liberties is not played unless it takes something. A single stone taken in a ko may not be retaken by its own colour for twelve moves, a longer wait than the usual rule, which would let two or three kos cycle for ever. Each player scores every legal point with rules of thumb: taking, saving a group in atari, putting one in atari, not putting its own in atari, not filling its own eye, how near the enemy it stands and how it joins its own stones (Contact), which line it is on (Height), whether the ground round it is already its own or the enemy's, the corners first in a new game, an answer near the last move three times in four, and a little chance that is larger for the weaker side (Handicap). It plays the best, or passes when no point scores 3 before chance. After two passes, or a game twice as long as the board has points, the empty ground is counted, small black and white markers show whose it is, and then a third of the board, a band of rows or a half of the columns, whichever's stones have stood longest, is cleared in a wave and play starts again there. Quiet moves come every third to two thirds of a second, moves in a fight and small last moves faster, and a capture of three or more is followed by a pause of a second.
//
// The device twin, liberties.h, draws the same frames: the rules run on integers, the tables (wood, lamp falloff, the stone lenses at each ruling, a sine) are built without libm, the clocks count microseconds at 60 steps a second, the first update plays as many moves as two fifths of the points before anything is drawn, and each move draws one 32-bit random number that seeds the move's own small generator, so a .h that calls esp_random() where this calls Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const NMAX = 512; // points at most (16 by 32)
const PITCH = [10, 8, 6, 5, 4];
const LIFT = 30; // steps a taken stone takes to fade off
const LAND = 18; // steps a new stone glints
const COUNT = 150; // steps the count is shown
const BAND = 86; // a cleared band's share of the rows, in 256ths
const PASS = 3; // a move scoring below this, before chance, is not worth playing
const KOBAN = 12; // moves a ko's taken stone may not be retaken by its own colour
const SPAN = 13; // the stone tables reach 6 LEDs each way

// ---- tables ----

// sine, 1024 steps a turn, Q14, built without libm so the twin's table is the same
const SIN = new Int32Array(1024);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353590) / 256);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j < 256; j++) SIN[256 + j] = SIN[256 - j];
  for (let j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
}

function isqrt(n) {
  if (n <= 0) return 0;
  let res = 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1);
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}

const clampI = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// the wood across its grain: 256 steps over the board's width, light with fine darker lines
const GRAIN = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const a = SIN[(i * 7) & 1023] + (SIN[(i * 19 + 300) & 1023] >> 1) + (SIN[(i * 53 + 77) & 1023] >> 2);
  // a in about -28672..28672; dark lines where it peaks
  const v = (a + 28672) >> 8; // 0..224
  GRAIN[i] = clampI(v > 150 ? (v - 150) * 3 : 0, 0, 255);
}
// how the grain wanders down the board, in 16ths of an LED
const WOB = new Int16Array(H);
for (let y = 0; y < H; y++) WOB[y] = (SIN[(y * 9) & 1023] * 22 + SIN[(y * 23 + 500) & 1023] * 9) >> 14;
// the wood's colour by grain darkness
const WOOD = new Uint8Array(256 * 3);
for (let g = 0; g < 256; g++) {
  WOOD[g * 3] = 176 - ((g * 40) >> 8);
  WOOD[g * 3 + 1] = 150 - ((g * 40) >> 8);
  WOOD[g * 3 + 2] = 110 - ((g * 34) >> 8);
}
// the lamp's light by squared distance in quarter LEDs, shifted down 11 bits: 255 under it, about 180 in the far corners
const LT = new Uint8Array(256);
for (let i = 0; i < 256; i++) LT[i] = 150 + Math.floor((105 * 3000) / (3000 + 100 * i));

// ---- the scratch the rules use, rebuilt before every use ----

const GID = new Int16Array(NMAX);
const GCOL = new Uint8Array(NMAX);
const GSIZE = new Int16Array(NMAX);
const GLIBS = new Int16Array(NMAX);
const STK = new Int16Array(NMAX);
const MK = new Int16Array(NMAX);
const SAT = new Int16Array(2 * 17 * 33);
const DX2 = new Int32Array(W); // a frame's squared distance to the lamp across, by column

function newState() {
  return {
    L: -1, P: 6, NX: 10, NY: 21, N: 210, MX: 5, MY: 4,
    COLX: new Int8Array(72), DXT: new Int8Array(72), ROWY: new Int8Array(136), DYT: new Int8Array(136),
    NBR: new Int16Array(NMAX * 4), STAR: new Uint8Array(NMAX),
    COV: new Int16Array(SPAN * SPAN), SHD: new Int16Array(SPAN * SPAN),
    SBK: new Uint8Array(SPAN * SPAN * 3), SWH: new Uint8Array(SPAN * SPAN * 3), SPK: new Int16Array(SPAN * SPAN),
    b: new Uint8Array(NMAX), land: new Uint8Array(NMAX), lift: new Uint8Array(NMAX), ban: new Int32Array(NMAX), banC: new Uint8Array(NMAX), age: new Int32Array(NMAX),
    liftD: new Int16Array(NMAX), liftC: new Uint8Array(NMAX), terr: new Uint8Array(NMAX),
    turn: 1, ply: 0, last: -1, passes: 0, moves: 0,
    phase: 0, phaseT: 0, wait: 0,
    k1: 0, k2: 4096, k3: 0, k4: 245,
    tacc: 0, inited: false,
    lA: 0x2c1b3c6d, lB: 0x91e10da5,
  };
}

function readKnobs(st, kv) {
  st.k1 = clampI(Math.floor(kv[0] * 4096), -4096, 4096);
  st.k2 = clampI(Math.floor(kv[1] * 2048), 0, 8192);
  st.k3 = clampI(Math.floor(kv[2] * 4096), -4096, 4096);
  st.k4 = clampI(Math.floor(kv[3] * 4096), -4096, 4096);
}

const linesOf = (st) => (st.k2 + 1024) >> 11;

// ---- the board's geometry and the stone tables, at one ruling ----

function geometry(st, L) {
  const P = PITCH[L];
  st.L = L;
  st.P = P;
  st.NX = (64 / P) | 0;
  st.NY = (128 / P) | 0;
  st.N = st.NX * st.NY;
  st.MX = (64 - (st.NX - 1) * P) >> 1;
  st.MY = (128 - (st.NY - 1) * P) >> 1;
  // the nearest column of x - 4 and the offset from it
  for (let i = 0; i < 72; i++) {
    const v = i - 4 - st.MX + (P >> 1);
    const c = clampI(v >= 0 ? (v / P) | 0 : -1, 0, st.NX - 1);
    st.COLX[i] = c;
    st.DXT[i] = clampI(i - 4 - (st.MX + c * P), -6, 6);
  }
  for (let i = 0; i < 136; i++) {
    const v = i - 4 - st.MY + (P >> 1);
    const r = clampI(v >= 0 ? (v / P) | 0 : -1, 0, st.NY - 1);
    st.ROWY[i] = r;
    st.DYT[i] = clampI(i - 4 - (st.MY + r * P), -6, 6);
  }
  const NX = st.NX, NY = st.NY;
  for (let p = 0; p < st.N; p++) {
    const x = p % NX, y = (p / NX) | 0;
    st.NBR[p * 4] = y > 0 ? p - NX : -1;
    st.NBR[p * 4 + 1] = x < NX - 1 ? p + 1 : -1;
    st.NBR[p * 4 + 2] = y < NY - 1 ? p + NX : -1;
    st.NBR[p * 4 + 3] = x > 0 ? p - 1 : -1;
    st.STAR[p] = 0;
  }
  // star points: the third or fourth line in from each side and the middle lines, where they fit
  const sx = NX >= 12 ? 3 : 2;
  const sy = NY >= 12 ? 3 : 2;
  const xs = [sx, NX - 1 - sx, NX >> 1];
  const ys = [sy, NY - 1 - sy, NY >> 1, (sy + (NY >> 1)) >> 1, (NY - 1 - sy + (NY >> 1) + 1) >> 1];
  const nxs = NX >= 9 ? 3 : 2;
  const nys = NY >= 19 ? 5 : NY >= 9 ? 3 : 2;
  for (let i = 0; i < nxs; i++) for (let j = 0; j < nys; j++) st.STAR[ys[j] * NX + xs[i]] = 1;
  stoneTables(st, P);
}

// one stone at this pitch, for each LED offset -6..6 from its point: how much of the LED it covers,
// its shadow's cover (the shadow is drawn one or two LEDs down and right), and its colour lit from the upper left
function stoneTables(st, P) {
  const R = Math.floor((P * 16 * 47 + 50) / 100); // radius in 16ths of an LED
  const RS = R + 6;
  for (let v = -6; v <= 6; v++)
    for (let u = -6; u <= 6; u++) {
      const k = (v + 6) * SPAN + u + 6;
      const ux = u * 16, vy = v * 16;
      const d = isqrt(ux * ux + vy * vy);
      st.COV[k] = clampI((R + 8 - d) * 16, 0, 256);
      st.SHD[k] = clampI((RS + 16 - d) * 8, 0, 256);
      let dif = 0, spc = 0;
      if (d < R + 8) {
        const dd = d < R ? d : R - 1;
        // a flattened lens: the height is a little over half a sphere's
        const z = (isqrt(R * R - dd * dd) * 150) >> 8;
        const nl = isqrt(ux * ux + vy * vy + z * z) || 1;
        dif = clampI(Math.floor((-108 * ux - 133 * vy + 189 * z) / nl), 0, 256);
        let nh = clampI(Math.floor((-58 * ux - 71 * vy + 239 * z) / nl), 0, 256);
        nh = (nh * nh) >> 8;
        nh = (nh * nh) >> 8;
        nh = (nh * nh) >> 8;
        spc = nh;
      }
      st.SPK[k] = spc;
      // black slate: dark, a broad soft sheen
      st.SBK[k * 3] = clampI(16 + ((dif * 26) >> 8) + ((spc * 120) >> 8), 0, 255);
      st.SBK[k * 3 + 1] = clampI(16 + ((dif * 26) >> 8) + ((spc * 122) >> 8), 0, 255);
      st.SBK[k * 3 + 2] = clampI(20 + ((dif * 30) >> 8) + ((spc * 130) >> 8), 0, 255);
      // white shell: warm white, shaded toward the lower right
      st.SWH[k * 3] = clampI(132 + ((dif * 118) >> 8) + ((spc * 30) >> 8), 0, 255);
      st.SWH[k * 3 + 1] = clampI(128 + ((dif * 118) >> 8) + ((spc * 30) >> 8), 0, 255);
      st.SWH[k * 3 + 2] = clampI(116 + ((dif * 112) >> 8) + ((spc * 28) >> 8), 0, 255);
    }
}

// ---- the rules ----

// label every group with its colour, size and liberties
function label(st) {
  const N = st.N, b = st.b, NBR = st.NBR;
  for (let p = 0; p < N; p++) {
    GID[p] = -1;
    MK[p] = 0;
  }
  let ng = 0;
  for (let p = 0; p < N; p++) {
    if (b[p] === 0 || GID[p] >= 0) continue;
    const c = b[p];
    let sp = 0, size = 0, libs = 0;
    GID[p] = ng;
    STK[sp++] = p;
    while (sp > 0) {
      const q = STK[--sp];
      size++;
      for (let k = 0; k < 4; k++) {
        const n = NBR[q * 4 + k];
        if (n < 0) continue;
        if (b[n] === 0) {
          if (MK[n] !== ng + 1) {
            MK[n] = ng + 1;
            libs++;
          }
        } else if (b[n] === c && GID[n] < 0) {
          GID[n] = ng;
          STK[sp++] = n;
        }
      }
    }
    GCOL[ng] = c;
    GSIZE[ng] = size;
    GLIBS[ng] = libs;
    ng++;
  }
  // stones of each colour, summed over the rectangle above and left of each point
  const NX = st.NX, NY = st.NY, S = NX + 1;
  for (let i = 0; i < S; i++) {
    SAT[i] = 0;
    SAT[561 + i] = 0;
  }
  for (let y = 0; y < NY; y++) {
    let rb = 0, rw = 0;
    SAT[(y + 1) * S] = 0;
    SAT[561 + (y + 1) * S] = 0;
    for (let x = 0; x < NX; x++) {
      const v = b[y * NX + x];
      if (v === 1) rb++;
      else if (v === 2) rw++;
      SAT[(y + 1) * S + x + 1] = SAT[y * S + x + 1] + rb;
      SAT[561 + (y + 1) * S + x + 1] = SAT[561 + y * S + x + 1] + rw;
    }
  }
}

// stones of colour c (1 or 2) within two points of (x, y)
function around(st, x, y, c) {
  const S = st.NX + 1, o = c === 1 ? 0 : 561;
  const x0 = x > 2 ? x - 2 : 0, y0 = y > 2 ? y - 2 : 0;
  const x1 = x + 3 < st.NX ? x + 3 : st.NX, y1 = y + 3 < st.NY ? y + 3 : st.NY;
  return SAT[o + y1 * S + x1] - SAT[o + y0 * S + x1] - SAT[o + y1 * S + x0] + SAT[o + y0 * S + x0];
}

// the next number of a move's own generator
function xs(st) {
  let s = st.rs;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  st.rs = s >>> 0;
  return st.rs;
}

// The best point for colour c, or -1 to pass. Fills st.cap with what it would take.
function choose(st, c) {
  const N = st.N, NX = st.NX, NY = st.NY, b = st.b, NBR = st.NBR;
  const o = 3 - c;
  const k1 = st.k1, k3 = st.k3, k4 = st.k4;
  // Contact
  const con = (k1 * 12) >> 12; // per enemy stone beside it: -12..12
  const atk = 6 + (((k1 + 4096) * 10) >> 13); // per stone put in atari: 6..16
  const keep = ((4096 - k1) * 4) >> 13; // per enemy stone corner to corner with it, kept off: 4..0
  const wall = ((4096 - k1) * 8) >> 13; // a stone a jump from its own along a line, away from the enemy: 8..0
  const cut = k1 > 0 ? (k1 * 14) >> 12 : 0; // touching two enemy groups at once
  const join = k1 < 0 ? -2 + ((-k1 * 6) >> 12) : -2 - ((k1 * 3) >> 12); // per own stone beside it: 4 at -1, -2, -5 at 1
  // Height: the line it likes, 1 (the second line) at -1 up to the middle at 1
  const half = (NX < NY ? NX : NY) >> 1;
  const lp = 1 + (((k3 + 4096) * (half - 1) * 3) >> 15);
  // Handicap: the weaker side's chance
  const weak = c === 1 ? (k4 < 0 ? -k4 : 0) : k4 > 0 ? k4 : 0;
  const jit = 6 + ((weak * 60) >> 12);
  const late = st.moves > (N >> 1) ? 1 : 0;
  const opening = st.moves < (N >> 4) ? 1 : 0;
  // three moves in four answer the last one, near it
  const lm = st.last;
  const answer = lm >= 0 && (xs(st) & 3) !== 0;
  const lx = lm >= 0 ? lm % NX : 0, lyy = lm >= 0 ? (lm / NX) | 0 : 0;
  let best = -1, bs = -1000000, top = -1000000;
  const gs = [0, 0, 0, 0];
  for (let p = 0; p < N; p++) {
    if (b[p] !== 0 || (st.ban[p] > st.ply && st.banC[p] === c)) continue;
    let empty = 0, own = 0, opp = 0, edge = 0, cap = 0, save = 0, att = 0, est = 0, ng = 0, oppG = 0;
    for (let k = 0; k < 4; k++) {
      const n = NBR[p * 4 + k];
      if (n < 0) {
        edge++;
        continue;
      }
      const v = b[n];
      if (v === 0) {
        empty++;
        continue;
      }
      if (v === c) own++;
      else opp++;
      const g = GID[n];
      let seen = false;
      for (let i = 0; i < ng; i++) if (gs[i] === g) seen = true;
      if (seen) continue;
      gs[ng++] = g;
      if (GCOL[g] === o) {
        oppG++;
        if (GLIBS[g] === 1) cap += GSIZE[g];
        else if (GLIBS[g] === 2) att += GSIZE[g];
      } else {
        est += GLIBS[g] - 1;
        if (GLIBS[g] === 1) save += GSIZE[g];
      }
    }
    est += empty;
    if (cap > 0) est++;
    if (est <= 0 && cap === 0) continue; // suicide
    if (own + edge === 4 && cap === 0) continue; // its own eye
    let s = 0;
    if (cap > 0) s += 48 + cap * 64;
    if (save > 0 && est >= 2) s += 24 + save * 40;
    if (est === 1 && cap === 0) s -= 70 + own * 10;
    if (att > 0 && est >= 2) s += att * atk;
    s += opp * con + own * join;
    if (oppG >= 2) s += cut;
    const x = p % NX, y = (p / NX) | 0;
    // the four corner-to-corner neighbours
    let dOwn = 0, dOpp = 0;
    if (y > 0) {
      if (x > 0) dOwn += b[p - NX - 1] === c ? 1 : 0, dOpp += b[p - NX - 1] === o ? 1 : 0;
      if (x < NX - 1) dOwn += b[p - NX + 1] === c ? 1 : 0, dOpp += b[p - NX + 1] === o ? 1 : 0;
    }
    if (y < NY - 1) {
      if (x > 0) dOwn += b[p + NX - 1] === c ? 1 : 0, dOpp += b[p + NX - 1] === o ? 1 : 0;
      if (x < NX - 1) dOwn += b[p + NX + 1] === c ? 1 : 0, dOpp += b[p + NX + 1] === o ? 1 : 0;
    }
    s -= dOpp * keep;
    if (own === 0 && opp === 0 && dOpp === 0) {
      // a one-point jump along a line from its own stone, or, for half as much, a step corner to corner
      let jump = 0;
      for (let k = 0; k < 4; k++) {
        const n = NBR[p * 4 + k];
        if (n < 0 || b[n] !== 0) continue;
        const n2 = NBR[n * 4 + k];
        if (n2 >= 0 && b[n2] === c) jump = 1;
      }
      if (jump) s += wall;
      else if (dOwn > 0) s += wall >> 1;
    }
    const nOwn = around(st, x, y, c), nOpp = around(st, x, y, o);
    if (nOpp === 0 && nOwn >= 3) s -= 26; // already its own ground
    else if (nOwn === 0 && nOpp >= 4) s -= 12; // deep in the enemy's
    else if (nOwn === 0 && nOpp === 0) s += 6; // open ground
    if (answer) {
      const ax = x > lx ? x - lx : lx - x, ay = y > lyy ? y - lyy : lyy - y;
      const dl = ax > ay ? ax : ay;
      if (dl <= 3) s += dl === 1 ? 8 : dl === 2 ? 6 : 3;
    }
    // the line
    let ln = x < NX - 1 - x ? x : NX - 1 - x;
    const ly = y < NY - 1 - y ? y : NY - 1 - y;
    if (ly < ln) ln = ly;
    const off = ln > lp ? ln - lp : lp - ln;
    s -= off * (late ? 1 : 3);
    if (ln === 0) s -= 10;
    // the first moves of a game go to the corners
    if (opening && nOwn === 0 && nOpp === 0) {
      const cx = x < NX - 1 - x ? x : NX - 1 - x, cy = ly;
      if (cx <= 4 && cy <= 4 && cx >= 2 && cy >= 2) s += 8;
    }
    if (s > top) top = s;
    s += xs(st) % jit;
    if (s > bs) {
      bs = s;
      best = p;
      st.cap = cap;
      st.hot = cap > 0 || save > 0 || att > 0;
    }
  }
  st.top = top;
  // pass when nothing is worth more than filling a neutral point
  return top >= PASS ? best : -1;
}

// put a stone of the side to move on p and take what it leaves without liberties
function place(st, p, animate) {
  const b = st.b, NBR = st.NBR, c = st.turn, o = 3 - c;
  b[p] = c;
  st.age[p] = st.ply;
  st.land[p] = animate ? LAND : 0;
  st.lift[p] = 0;
  let taken = 0, lastTaken = -1;
  for (let k = 0; k < 4; k++) {
    const n = NBR[p * 4 + k];
    if (n < 0 || b[n] !== o) continue;
    // does this enemy group have a liberty left?
    const g = GID[n];
    if (GLIBS[g] !== 1) continue;
    for (let q = 0; q < st.N; q++) {
      if (GID[q] === g && b[q] === o) {
        b[q] = 0;
        st.land[q] = 0;
        if (animate) {
          st.lift[q] = LIFT;
          st.liftD[q] = taken * 3;
          st.liftC[q] = o;
        }
        taken++;
        lastTaken = q;
      }
    }
  }
  // ko: one stone taken by a stone that now stands alone with one liberty. The simple rule bars
  // retaking it for one move; here its colour may not retake it for KOBAN moves, which ends the
  // cycles of two or three kos that the simple rule lets run for ever
  if (taken === 1) {
    let libs = 0, mates = 0;
    for (let k = 0; k < 4; k++) {
      const n = NBR[p * 4 + k];
      if (n < 0) continue;
      if (b[n] === 0) libs++;
      else if (b[n] === c) mates++;
    }
    if (libs === 1 && mates === 0) {
      st.ban[lastTaken] = st.ply + KOBAN;
      st.banC[lastTaken] = o;
    }
  }
  st.last = p;
  st.moves++;
  st.passes = 0;
  return taken;
}

function move(st, animate) {
  label(st);
  st.rs = (rnd32() | 1) >>> 0;
  const c = st.turn;
  const p = choose(st, c);
  let taken = 0;
  if (p < 0) st.passes++;
  else taken = place(st, p, animate);
  st.ply++;
  st.turn = 3 - c;
  // the pause before the next: a big take is followed by a pause, a fight goes quickly, and so
  // do the small moves at the end, as players play them
  const r = xs(st) % 18;
  if (p < 0) st.wait = 24;
  else if (taken >= 3) st.wait = 60 + r;
  else if (st.hot) st.wait = 12 + r;
  else if (st.top < 4) st.wait = 10 + (r >> 1);
  else st.wait = 18 + r;
  return p;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the favoured side's stones on the star points inside rows y0..y1 and columns x0..x1
function handicap(st, x0, y0, x1, y1) {
  const k4 = st.k4;
  const n = (((k4 < 0 ? -k4 : k4) * 6 + 2048) >> 12);
  if (n === 0) return;
  const c = k4 > 0 ? 1 : 2;
  let put = 0;
  for (let p = 0; p < st.N && put < n; p++) {
    const x = p % st.NX, y = (p / st.NX) | 0;
    if (!st.STAR[p] || st.b[p] !== 0 || x < x0 || x > x1 || y < y0 || y > y1) continue;
    st.b[p] = c;
    st.land[p] = 0;
    put++;
  }
  // the other side moves first after a handicap
  st.turn = 3 - c;
}

// a fresh game at this ruling, already about two fifths played
function begin(st) {
  geometry(st, linesOf(st));
  for (let p = 0; p < NMAX; p++) {
    st.b[p] = 0;
    st.land[p] = 0;
    st.lift[p] = 0;
    st.terr[p] = 0;
    st.ban[p] = 0;
    st.age[p] = 0;
  }
  st.turn = 1;
  st.ply = 0;
  st.last = -1;
  st.passes = 0;
  st.moves = 0;
  st.phase = 0;
  handicap(st, 0, 0, st.NX - 1, st.NY - 1);
  const pre = (st.N * 2) / 5 | 0;
  for (let i = 0; i < pre; i++) {
    move(st, false);
    if (st.passes >= 2) break;
  }
  st.passes = 0;
  st.wait = 20;
}

// whose each empty region is: 1 black, 2 white, 0 both or neither
function count(st) {
  const N = st.N, b = st.b, NBR = st.NBR;
  for (let p = 0; p < N; p++) {
    st.terr[p] = 0;
    GID[p] = -1;
  }
  for (let p = 0; p < N; p++) {
    if (b[p] !== 0 || GID[p] >= 0) continue;
    let sp = 0, touch = 0, n0 = 0;
    GID[p] = 0;
    STK[sp++] = p;
    const start = n0;
    // collect the region in MK
    MK[n0++] = p;
    while (sp > 0) {
      const q = STK[--sp];
      for (let k = 0; k < 4; k++) {
        const n = NBR[q * 4 + k];
        if (n < 0) continue;
        if (b[n] === 0) {
          if (GID[n] < 0) {
            GID[n] = 0;
            STK[sp++] = n;
            MK[n0++] = n;
          }
        } else touch |= b[n];
      }
    }
    const owner = touch === 1 || touch === 2 ? touch : 0;
    for (let i = start; i < n0; i++) st.terr[MK[i]] = owner;
  }
}

// stones in rows y0..y1 and columns x0..x1, weighed by how long they have stood, over the area
function oldness(st, x0, y0, x1, y1) {
  let sum = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const p = y * st.NX + x;
      if (st.b[p] !== 0) {
        const a = st.ply - st.age[p];
        sum += (a > 4095 ? 4095 : a) + 1;
      }
    }
  return ((sum * 16) / ((x1 - x0 + 1) * (y1 - y0 + 1))) | 0;
}

// clear the part of the board whose stones have stood longest, a band of a third of the rows
// or a half of the columns, in a wave, and play on there
function sweep(st) {
  const NX = st.NX, NY = st.NY;
  const band = (NY * BAND) >> 8;
  let x0 = 0, y0 = 0, x1 = NX - 1, y1 = NY - 1, dir = 0, best = -1;
  for (let r = 0; r < 7; r++) {
    let a0 = 0, b0 = 0, a1 = NX - 1, b1 = NY - 1;
    if (r < 5) {
      b0 = ((NY - band) * r) >> 2;
      b1 = b0 + band - 1;
    } else if (r === 5) a1 = (NX >> 1) - 1;
    else a0 = NX >> 1;
    const o = oldness(st, a0, b0, a1, b1) * 8 + (rnd32() & 7);
    if (o > best) {
      best = o;
      x0 = a0;
      y0 = b0;
      x1 = a1;
      y1 = b1;
      dir = r >= 5 ? 1 : 0;
    }
  }
  for (let p = 0; p < st.N; p++) {
    st.terr[p] = 0;
    const x = p % NX, y = (p / NX) | 0;
    if (x < x0 || x > x1 || y < y0 || y > y1 || st.b[p] === 0) continue;
    st.lift[p] = LIFT;
    st.liftC[p] = st.b[p];
    st.liftD[p] = dir ? (x - x0) * 6 + (y & 1) * 2 : (y - y0) * 5 + (x & 1) * 2;
    st.b[p] = 0;
    st.land[p] = 0;
  }
  st.passes = 0;
  st.moves = 0;
  st.last = -1;
  handicap(st, x0, y0, x1, y1);
  st.phase = 2;
  st.phaseT = 90;
}

function step(st) {
  for (let p = 0; p < st.N; p++) {
    if (st.land[p] > 0) st.land[p]--;
    if (st.lift[p] > 0) {
      if (st.liftD[p] > 0) st.liftD[p]--;
      else st.lift[p]--;
    }
  }
  // the lamp's clocks: 71 s and 113 s a turn
  st.lA = (st.lA + 1008208) >>> 0; // 2^32 / (71 * 60) per step
  st.lB = (st.lB + 633476) >>> 0; // 2^32 / (113 * 60)
  if (st.phase === 1) {
    if (--st.phaseT <= 0) sweep(st);
    return;
  }
  if (st.phase === 2) {
    if (--st.phaseT <= 0) {
      st.phase = 0;
      st.wait = 10;
    }
    return;
  }
  if (--st.wait > 0) return;
  move(st, true);
  if (st.passes >= 2 || st.moves >= st.N * 2) {
    count(st);
    st.phase = 1;
    st.phaseT = COUNT;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.inited || linesOf(st) !== st.L) {
    st.inited = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// ---- drawing ----

export function draw(display, params) {
  if (!params.st || !params.st.inited) update(0, null, params);
  const st = params.st;
  const NX = st.NX, b = st.b, P = st.P;
  const COLX = st.COLX, DXT = st.DXT, ROWY = st.ROWY, DYT = st.DYT;
  const COV = st.COV, SHD = st.SHD, SBK = st.SBK, SWH = st.SWH;
  const so = P >= 8 ? 2 : 1; // the shadow's offset
  const x0 = st.MX, x1 = st.MX + (NX - 1) * P, y0 = st.MY, y1 = st.MY + (st.NY - 1) * P;
  // the lamp, in quarter LEDs
  const lx = 128 + ((SIN[st.lA >>> 22] * 44) >> 14);
  const ly = 256 + ((SIN[st.lB >>> 22] * 140) >> 14);
  for (let x = 0; x < W; x++) {
    const d = x * 4 + 2 - lx;
    DX2[x] = d * d;
  }
  const counting = st.phase === 1 ? COUNT - st.phaseT : 0;
  const mk = P >= 8 ? 2 : P >= 5 ? 1 : 0; // a count marker's half size
  for (let y = 0; y < H; y++) {
    const ry = ROWY[y + 4], dy = DYT[y + 4];
    const ryS = ROWY[y + 4 - so], dyS = DYT[y + 4 - so];
    const rowB = ry * NX, rowS = ryS * NX;
    const wob = WOB[y];
    const dly = y * 4 + 2 - ly;
    const dy2 = dly * dly;
    const onRow = dy === 0 && y >= y0 && y <= y1;
    const inY = y >= y0 && y <= y1;
    for (let x = 0; x < W; x++) {
      const cx = COLX[x + 4], dx = DXT[x + 4];
      const pt = rowB + cx;
      // the wood
      const g = GRAIN[(((x << 4) + wob) >> 2) & 255] * 3;
      let li = LT[(dy2 + DX2[x]) >> 11];
      let r = WOOD[g], gg = WOOD[g + 1], bb = WOOD[g + 2];
      // the lines and star points
      if ((onRow && x >= x0 && x <= x1) || (dx === 0 && inY && x >= x0 && x <= x1) || (st.STAR[pt] && dx * dx + dy * dy <= (P >= 6 ? 1 : 0))) {
        r = (r * 76) >> 8;
        gg = (gg * 68) >> 8;
        bb = (bb * 60) >> 8;
      }
      // a shadow from the stone up and left
      const ps = rowS + COLX[x + 4 - so];
      if (b[ps] !== 0 || st.lift[ps] > 0) {
        let sa = SHD[(dyS + 6) * SPAN + DXT[x + 4 - so] + 6];
        if (b[ps] === 0) sa = (sa * st.lift[ps]) / LIFT | 0;
        r -= (r * sa) >> 9;
        gg -= (gg * sa) >> 9;
        bb -= (bb * sa) >> 9;
      }
      // a count marker
      if (counting > 0 && b[pt] === 0 && st.terr[pt] !== 0 && dx >= -mk && dx <= mk && dy >= -mk && dy <= mk) {
        const a = counting * 16 > 256 ? 256 : counting * 16;
        const mr = st.terr[pt] === 1 ? 26 : 236;
        const mb = st.terr[pt] === 1 ? 32 : 222;
        r += ((mr - r) * a) >> 8;
        gg += ((mr - gg) * a) >> 8;
        bb += ((mb - bb) * a) >> 8;
      }
      // the stone on this point
      const s = b[pt] !== 0 ? b[pt] : st.lift[pt] > 0 ? st.liftC[pt] : 0;
      if (s !== 0) {
        const k = (dy + 6) * SPAN + dx + 6;
        let a = COV[k];
        if (a > 0) {
          const T = s === 1 ? SBK : SWH;
          let cr = T[k * 3], cg = T[k * 3 + 1], cb = T[k * 3 + 2];
          if (b[pt] === 0) {
            // being lifted off: it brightens a little toward the lamp and fades
            const f = st.lift[pt];
            a = (a * f) / LIFT | 0;
            const up = ((LIFT - f) * 40) / LIFT | 0;
            cr += up;
            cg += up;
            cb += up;
          } else if (st.land[pt] > 0) {
            // landing: a glint that dies away
            const gl = (st.SPK[k] * st.land[pt] * 5) / LAND | 0;
            cr += gl >> 2;
            cg += gl >> 2;
            cb += gl >> 2;
          }
          r += ((cr - r) * a) >> 8;
          gg += ((cg - gg) * a) >> 8;
          bb += ((cb - bb) * a) >> 8;
        }
      }
      r = (r * li) >> 8;
      gg = (gg * li) >> 8;
      bb = (bb * li) >> 8;
      display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, bb > 255 ? 255 : bb);
    }
  }
}
