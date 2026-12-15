// ===== Patternflow pattern =====
// Title:   Jackstraws
// Family:  topmost
// Idea:    A handful of coloured sticks is let go on end and splays across a dark table, and a hand takes them away one at a time, but it may only lift a stick with nothing lying on it; a stick that slid under one neighbour and over another can close a ring in which each holds the next down, and when nothing is free the hand yanks the least buried stick out and the sticks that lay on it jump. When a quarter of the handful is left, the next is thrown in the other half of the table.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 439; the table game of jackstraws (pick-up sticks), the order it is played in read as a dependency graph
// Round:   439
// ===============================
// @matrix 64x128
// @knobs Weave=-1..1, Length=0..4, Pile=-1..1, Lean=-1..1
//
// Knob 1: Weave. How a landing stick comes to lie among the sticks it crosses. At -1 on top of them all, so the pile is a plain stack and the hand takes it apart from the last stick thrown; at 0, the opening, at any depth among them, with about one crossing in 256 woven the other way, so now and then a ring of sticks holds itself down and the hand has to yank one; at 1 every crossing is a coin toss, the sticks are woven through each other, hardly one is ever free, and the hand yanks stick after stick while the ones lying on them jump.
// Knob 2: Length. How long the sticks are: at 0 short matches about 12 LEDs long, at 2 about 42, at 4 long poles nearly the height of the panel.
// Knob 3: Pile. How many sticks a handful brings the pile back to: about 12 at -1, 28 at 0 and 54 at 1.
// Knob 4: Lean. Which way the sticks fall: at -1 nearly all across the panel, at 0 any way at all, at 1 nearly all upright.
//
// The table. A handful is thrown a stick every one to three steps, each lying across the middle of the handful shifted along itself, so the sticks splay out as a bundle let go on end does. Each round the bundle splays tighter or looser and lands in the other half of the table from the last. While it lies still the hand lifts a free stick every half second to second, from the oldest handful first and then the one nearest the stick it lifted last. When a quarter of the handful is left the table rests a second or two and the next handful is thrown over what is left. After a knob turns the hand clears down to that quarter at once and the next handful comes with the new setting. When the hand yanks a stick out of a ring, the sticks that lay on it are knocked into the air for a quarter second and come down a few LEDs over, turned a little, and the hand waits until they are down. A stick that is lifted rises and brightens for a fifth of a second, then is pulled out along itself off the nearer edge of the panel; a stick that lands comes down from above, a little wider and brighter than it will lie, its shadow sliding in under it as it settles.
//
// The light. Each stick is a round rod lit from the upper left, with a highlight along it. A stick lying on another darkens the lower one where it shows one and two LEDs down and to the right of the upper one's edge, and a stick in the air throws a longer, fainter shadow the higher it is. A stick looks darker the more sticks lie on it, so the free ones on top are the brightest. Sticks carry rings, a band or two tones in a second colour.
//
// The device twin, jackstraws.h, draws the same frames: positions are 256ths of an LED, angles 65536ths of a turn, a stick's direction comes from a sine table built with integers, every crossing test and every LED is integer arithmetic, and all randomness is one xorshift seeded from a single 32-bit draw. Both keep the resting sticks drawn in a layer between frames and draw it again only when a stick lands or is lifted.

const W = 64;
const H = 128;
const N = W * H;
const NMAX = 64; // stick slots
const NONE = 255;
const TICK = 16667; // microseconds a step, 60 steps a second
const WARM = 30; // steps run before the first frame, half a second
const EMPTY = 0;
const FALL = 1;
const REST = 2;
const LIFT = 3;
const FALL_T = 24; // steps a stick takes to land, 0.4 s
const LIFT_T = 40; // and to be lifted away, 0.67 s
const RISE = 12; // steps the hand raises a stick before it pulls it out, 0.2 s
const HOP_T = 14; // steps a stick knocked by a yank is in the air, 0.23 s
const HOP_H = 9; // and how high it goes, in the steps of a fall
const FRESH = 240; // after a knob turns, 4 s of quick dropping and lifting
// the rod's light across its width, 0 the side away from the light to 63 the lit edge, 256ths, and the highlight added to every channel
// prettier-ignore
const SHADE = [67, 67, 67, 67, 67, 67, 76, 87, 97, 106, 115, 123, 131, 138, 145, 152, 158, 164, 170, 176, 181, 186, 191, 196, 201, 205, 209, 213, 217, 221, 224, 227, 231, 234, 236, 239, 241, 244, 246, 248, 250, 251, 252, 254, 254, 255, 256, 256, 256, 256, 255, 254, 253, 251, 249, 247, 244, 240, 235, 230, 223, 213, 200, 161];
// prettier-ignore
const SPEC = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5, 7, 11, 15, 21, 28, 36, 46, 56, 66, 75, 84, 90, 95, 96, 95, 91, 84, 74, 64, 53, 42, 32, 23, 15, 10, 6, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0];
// stick colours: vermilion, saffron, green, teal, cobalt, violet, rose, ivory
// prettier-ignore
const PAL = [255, 72, 40, 255, 176, 24, 64, 210, 84, 24, 196, 200, 52, 104, 255, 156, 72, 255, 255, 72, 150, 250, 232, 196];
const IVORY = 7;
// how bright a stick is by the number of sticks lying on it, 256ths
const DEPTH = [256, 232, 214, 200, 188, 178, 170, 164, 160];
// half a stick's length in LEDs at nine places on Length
const LEN = [6, 8, 11, 15, 21, 27, 34, 42, 52];
// how many sticks the pile keeps at nine places on Pile
const COUNT = [12, 16, 20, 24, 28, 34, 40, 47, 54];

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
// the sine of a in 65536ths of a turn, Q12
const sin12 = (a) => SIN[(a & 65535) >> 4] >> 3;
const cos12 = (a) => sin12(a + 16384);
// integer division that rounds toward zero, as C does
const idiv = (a, b) => Math.trunc(a / b);
const iabs = (a) => (a < 0 ? -a : a);

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
// three draws summed, about a bell, -3072..3069
const bell = (st) => rndInt(st, 2048) + rndInt(st, 2048) + rndInt(st, 2048) - 3072;

function newState() {
  return {
    init: false,
    seed: 1,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 0,
    p1: 0,
    p2: 8192,
    p3: 0,
    p4: 0,
    nt: 28,
    tick: 0,
    liftT: 0,
    // the handful being thrown: its number, sticks left to drop, steps to the next, where it lands and how loosely it splays
    throwLeft: 0,
    throwN: 0,
    throwT: 0,
    thX: 0,
    thY: 0,
    thS: 4,
    // steps the table rests between the last pick and the next handful
    restT: 0,
    // the hand, at the last stick it lifted
    hx: 0,
    hy: 0,
    fresh: 0,
    // sticks
    state: new Uint8Array(NMAX),
    anim: new Int32Array(NMAX),
    // 1 for a stick in the air because a yank knocked it, and how high a stick in the air is this frame
    hop: new Uint8Array(NMAX),
    HT: new Int32Array(NMAX),
    cx: new Int32Array(NMAX),
    cy: new Int32Array(NMAX),
    ang: new Int32Array(NMAX),
    hl: new Int32Array(NMAX),
    rad: new Int32Array(NMAX),
    c0: new Uint8Array(NMAX),
    c1: new Uint8Array(NMAX),
    pat: new Uint8Array(NMAX),
    ux: new Int32Array(NMAX),
    uy: new Int32Array(NMAX),
    ls: new Int32Array(NMAX),
    // the depth each stick came to lie at, higher on top, the handful it came in, and the sticks one crosses as it lands
    lv: new Int32Array(NMAX),
    round: new Int32Array(NMAX),
    X: new Int32Array(NMAX),
    // ON[i * NMAX + j] is 1 when stick i lies on stick j
    ON: new Uint8Array(NMAX * NMAX),
    // the resting sticks, drawn again only when one lands or is lifted: which owns an LED, the shadow of its neighbour on it, and its colour
    dirty: true,
    BASE: new Uint8Array(N),
    RS: new Uint16Array(N),
    RC: new Uint8Array(N * 3),
    // and each frame: the owner once the sticks in the air are laid over them, and the shadows those throw
    ID: new Uint8Array(N),
    SH: new Uint16Array(N),
    BR: new Int32Array(NMAX),
    TOPN: new Int32Array(NMAX),
    // where each stick is drawn this frame: its offset, its radius and the shade step across it, signed by the side that faces the light
    DX: new Int32Array(NMAX),
    DY: new Int32Array(NMAX),
    DR: new Int32Array(NMAX),
    LSI: new Int32Array(NMAX),
  };
}

// a stick's direction, made to point down the panel
function prep(st, i) {
  let a = st.ang[i] & 65535;
  if (sin12(a) < 0) a = (a + 32768) & 65535;
  st.ang[i] = a;
  const ux = cos12(a);
  const uy = sin12(a);
  st.ux[i] = ux;
  st.uy[i] = uy;
  // which side of the rod faces the light, up and to the left
  st.ls[i] = 4 * ux - 3 * uy > 0 ? 1 : -1;
}

// knob values, read into integers
function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

function lerp9(tab, t) {
  // t 0..32768 across the nine places, Q12 between them
  const p = t;
  const i = p >> 12;
  if (i >= 8) return tab[8] << 12;
  return (tab[i] << 12) + (tab[i + 1] - tab[i]) * (p & 4095);
}

// a new stick in slot i at (x, y), 256ths of an LED
function makeStick(st, i, x, y) {
  st.cx[i] = Math.max(0, Math.min(W * 256 - 1, x));
  st.cy[i] = Math.max(0, Math.min(H * 256 - 1, y));
  // Lean: the way the sticks fall and how far they spread from it
  const k4 = st.k4;
  const base = k4 >= 0 ? 16384 : 0;
  const spread = 16384 - ((iabs(k4) * 15000) >> 12);
  st.ang[i] = base + rndInt(st, 2 * spread + 1) - spread;
  // Length, Q12 of an LED, and each stick 75% to 125% of it
  const len = lerp9(LEN, st.k2 * 2) >> 4; // 256ths of an LED
  st.hl[i] = (len * (192 + rndInt(st, 129))) >> 8;
  st.rad[i] = 384 + rndInt(st, 128);
  const c0 = rndInt(st, 8);
  let c1 = rndInt(st, 7);
  if (c1 >= c0) c1++;
  if (c0 !== IVORY && rndInt(st, 8) < 5) c1 = IVORY;
  st.c0[i] = c0;
  st.c1[i] = c1;
  st.pat[i] = rndInt(st, 4);
  prep(st, i);
}

// do two sticks touch? Their axes in quarter LEDs, the distance between the segments against the two radii
function segPointClose(px, py, ax, ay, bx, by, r2) {
  const dx = bx - ax;
  const dy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const n = wx * dx + wy * dy;
  const den = dx * dx + dy * dy;
  if (n <= 0 || den === 0) return wx * wx + wy * wy < r2;
  if (n >= den) {
    const ex = px - bx;
    const ey = py - by;
    return ex * ex + ey * ey < r2;
  }
  // |w|^2 - n^2/den < r2, times den
  return (wx * wx + wy * wy) * den - n * n < r2 * den;
}
function ends(st, i, e) {
  const ex = (st.ux[i] * st.hl[i]) >> 12;
  const ey = (st.uy[i] * st.hl[i]) >> 12;
  e[0] = (st.cx[i] - ex) >> 6;
  e[1] = (st.cy[i] - ey) >> 6;
  e[2] = (st.cx[i] + ex) >> 6;
  e[3] = (st.cy[i] + ey) >> 6;
}
const EA = [0, 0, 0, 0];
const EB = [0, 0, 0, 0];
function crosses(st, i, j) {
  ends(st, i, EA);
  ends(st, j, EB);
  const ax = EA[0], ay = EA[1], bx = EA[2], by = EA[3];
  const cx = EB[0], cy = EB[1], dx = EB[2], dy = EB[3];
  // boxes first
  const rr = (st.rad[i] + st.rad[j]) >> 6;
  if (Math.min(ax, bx) - rr > Math.max(cx, dx) || Math.min(cx, dx) - rr > Math.max(ax, bx)) return false;
  if (Math.min(ay, by) - rr > Math.max(cy, dy) || Math.min(cy, dy) - rr > Math.max(ay, by)) return false;
  // the axes cross
  const o1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const o2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const o3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const o4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  // or an end of one comes within both radii of the other
  const r2 = rr * rr;
  return (
    segPointClose(ax, ay, cx, cy, dx, dy, r2) ||
    segPointClose(bx, by, cx, cy, dx, dy, r2) ||
    segPointClose(cx, cy, ax, ay, bx, by, r2) ||
    segPointClose(dx, dy, ax, ay, bx, by, r2)
  );
}

function clearRel(st, i) {
  for (let j = 0; j < NMAX; j++) {
    st.ON[i * NMAX + j] = 0;
    st.ON[j * NMAX + i] = 0;
  }
}

function liveCount(st) {
  let n = 0;
  for (let i = 0; i < NMAX; i++) if (st.state[i] === FALL || st.state[i] === REST) n++;
  return n;
}

// a stick lands at one depth among the resting sticks it crosses, set by Weave, and a few of the crossings are woven the other way
function land(st, i) {
  st.dirty = true;
  st.state[i] = REST;
  st.anim[i] = 0;
  st.hop[i] = 0;
  const X = st.X;
  const lv = st.lv;
  let nc = 0;
  let lo = 0;
  let hi = 0;
  for (let j = 0; j < NMAX; j++) {
    if (j === i || st.state[j] !== REST) continue;
    if (!crosses(st, i, j)) continue;
    if (nc === 0 || lv[j] < lo) lo = lv[j];
    if (nc === 0 || lv[j] > hi) hi = lv[j];
    X[nc++] = j;
  }
  // on top of them all at -1, at any depth from 0 up
  const k1 = st.k1;
  const r = rndInt(st, 65536);
  const w = k1 < 0 ? r + (((65536 - r) * -k1) >> 12) : r;
  const L = lo - 1 + Math.floor(((hi - lo + 2) * w) / 65536);
  lv[i] = L;
  // the odds a crossing is woven the other way, 65536ths: none at -1, one in 256 at 0, a coin toss at 1
  const flip = k1 < 0 ? (4096 + k1) >> 4 : 256 + ((32512 * ((k1 * k1) >> 12)) >> 12);
  for (let m = 0; m < nc; m++) {
    const j = X[m];
    let over = L > lv[j];
    if (rndInt(st, 65536) < flip) over = !over;
    if (over) st.ON[i * NMAX + j] = 1;
    else st.ON[j * NMAX + i] = 1;
  }
}

function drop(st, x, y) {
  let i = 0;
  while (i < NMAX && st.state[i] !== EMPTY) i++;
  if (i >= NMAX) return -1;
  clearRel(st, i);
  makeStick(st, i, x, y);
  st.state[i] = FALL;
  st.anim[i] = 0;
  st.hop[i] = 0;
  return i;
}

function onTop(st, i) {
  let n = 0;
  for (let j = 0; j < NMAX; j++) if (st.state[j] === REST && st.ON[j * NMAX + i]) n++;
  return n;
}

// the hand: a free stick, from the oldest handful first and then the nearest to the last one it lifted, or, when a ring of sticks leaves none free, a yank of the least buried
function lift(st) {
  st.dirty = true;
  let best = -1;
  let bd = 0;
  for (let i = 0; i < NMAX; i++) {
    if (st.state[i] !== REST || onTop(st, i) > 0) continue;
    const dx = (st.cx[i] - st.hx) >> 8;
    const dy = (st.cy[i] - st.hy) >> 8;
    const d = dx * dx + dy * dy;
    if (best < 0 || st.round[i] < st.round[best] || (st.round[i] === st.round[best] && d < bd)) {
      best = i;
      bd = d;
    }
  }
  if (best >= 0) {
    st.hx = st.cx[best];
    st.hy = st.cy[best];
    clearRel(st, best);
    st.state[best] = LIFT;
    st.anim[best] = 0;
    return;
  }
  let yank = -1;
  let yn = 0;
  for (let i = 0; i < NMAX; i++) {
    if (st.state[i] !== REST) continue;
    const n = onTop(st, i);
    if (yank < 0 || n < yn) {
      yank = i;
      yn = n;
    }
  }
  if (yank < 0) return;
  st.hx = st.cx[yank];
  st.hy = st.cy[yank];
  // the sticks lying on it jump
  const moved = [];
  for (let j = 0; j < NMAX; j++) if (st.state[j] === REST && st.ON[j * NMAX + yank]) moved.push(j);
  clearRel(st, yank);
  st.state[yank] = LIFT;
  st.anim[yank] = 0;
  // knocked into the air, a few LEDs over and turned a little; each lands again as any stick does
  for (const j of moved) {
    st.cx[j] = Math.max(0, Math.min(W * 256 - 1, st.cx[j] + ((bell(st) * 5) >> 4)));
    st.cy[j] = Math.max(0, Math.min(H * 256 - 1, st.cy[j] + ((bell(st) * 5) >> 4)));
    st.ang[j] = st.ang[j] + (bell(st) >> 2);
    prep(st, j);
    clearRel(st, j);
    st.state[j] = FALL;
    st.anim[j] = 0;
    st.hop[j] = 1;
  }
}

// a handful: as many sticks as take the pile back to its count, around a place on the table, and the hand goes there
function startThrow(st, n) {
  st.throwN++;
  st.throwLeft = st.nt - n > 1 ? st.nt - n : 1;
  st.throwT = 1;
  st.thX = 4096 + rndInt(st, 8192);
  // the other half of the table from the last handful
  st.thY = (st.thY < H * 128 ? H * 128 : 6144) + rndInt(st, 10240);
  st.thS = 2 + rndInt(st, 5); // how loosely it splays
  st.hx = st.thX;
  st.hy = st.thY;
  st.fresh = 0;
}
// one stick of it: a bundle let go on end splays, so each stick lies across the middle, shifted along itself
function throwOne(st) {
  const x = st.thX + ((bell(st) * st.thS) >> 2);
  const y = st.thY + ((bell(st) * st.thS) >> 2);
  const i = drop(st, x, y);
  if (i >= 0) {
    st.round[i] = st.throwN;
    const f = rndInt(st, 2049) - 1024; // -1..1 of its half length, 1024ths
    const sh = (st.hl[i] * f) >> 10;
    st.cx[i] = Math.max(0, Math.min(W * 256 - 1, st.cx[i] + ((st.ux[i] * sh) >> 12)));
    st.cy[i] = Math.max(0, Math.min(H * 256 - 1, st.cy[i] + ((st.uy[i] * sh) >> 12)));
  }
  return i;
}

function step(st) {
  st.tick++;
  let falling = 0;
  for (let i = 0; i < NMAX; i++) {
    if (st.state[i] === FALL) {
      st.anim[i]++;
      if (st.anim[i] >= (st.hop[i] ? HOP_T : FALL_T)) land(st, i);
      else falling++;
    } else if (st.state[i] === LIFT) {
      st.anim[i]++;
      if (st.anim[i] >= LIFT_T) {
        st.state[i] = EMPTY;
        clearRel(st, i);
      }
    }
  }
  if (st.fresh > 0) st.fresh--;
  const n = liveCount(st);
  const low = st.nt >> 2 > 2 ? st.nt >> 2 : 2;
  if (st.throwLeft > 0) {
    st.throwT--;
    if (st.throwT <= 0) {
      throwOne(st);
      st.throwLeft--;
      st.throwT = 1 + rndInt(st, 3);
    }
  } else if (falling === 0) {
    if (n <= low) {
      // the table rests a moment, then the next handful
      st.restT--;
      if (st.restT <= 0 || st.fresh > 0) {
        startThrow(st, n);
        st.restT = 40 + rndInt(st, 80);
      }
    } else {
      // the hand picks while the handful lies still, quickly after a knob turns
      st.liftT--;
      if (st.liftT <= 0) {
        lift(st);
        st.liftT = st.fresh > 0 ? 3 + rndInt(st, 4) : 26 + rndInt(st, 30);
      }
    }
  }
}

function init(st) {
  st.seed = rnd32() || 1;
  st.nt = lerp9(COUNT, (st.k3 + 4096) * 4) >> 12;
  st.liftT = 50;
  st.restT = 60;
  // a handful to open on, its middle within two LEDs of the panel's and splayed neither tight nor loose, landed
  startThrow(st, 0);
  st.thX = 7680 + ((st.thX - 4096) >> 3);
  st.thY = 15872 + ((st.thY - 16384) >> 3);
  st.thS = 4;
  st.hx = st.thX;
  st.hy = st.thY;
  while (st.throwLeft > 0) {
    const i = throwOne(st);
    if (i >= 0) land(st, i);
    st.throwLeft--;
  }
}

// one stick's rod (mode 0) or, for a stick in the air, its shadow (mode 1), laid over the frame row by row
function lay(st, i, mode, ox, oy, R, level, ID) {
  const hl = st.hl[i];
  const ux = st.ux[i];
  const uy = st.uy[i];
  const cx = st.cx[i] + ox;
  const cy = st.cy[i] + oy;
  const ex = iabs((ux * hl) >> 12);
  const ey = (uy * hl) >> 12;
  let xmin = (cx - ex - R) >> 8;
  let xmax = (cx + ex + R) >> 8;
  let ymin = (cy - ey - R) >> 8;
  let ymax = (cy + ey + R) >> 8;
  if (xmin < 0) xmin = 0;
  if (xmax > W - 1) xmax = W - 1;
  if (ymin < 0) ymin = 0;
  if (ymax > H - 1) ymax = H - 1;
  const steep = uy >= 512;
  const invs = steep ? idiv(ux << 12, uy) : 0;
  const hw = steep ? idiv(R << 12, uy) + 16 : 0;
  const R2 = R * R;
  const ON = st.ON;
  const SH = st.SH;
  const anim = st.state[i] === FALL || st.state[i] === LIFT;
  const sx = uy << 8; // what S and T gain from one LED to the right, before the shift
  const tx = ux << 8;
  for (let y = ymin; y <= ymax; y++) {
    const dyc = y * 256 + 128 - cy;
    let xa = xmin;
    let xb = xmax;
    if (steep) {
      const xc = cx + ((dyc * invs) >> 12);
      const a = (xc - hw) >> 8;
      const b = (xc + hw) >> 8;
      if (a > xa) xa = a;
      if (b < xb) xb = b;
    }
    const dx0 = xa * 256 + 128 - cx;
    let Sf = dx0 * uy - dyc * ux;
    let Tf = dx0 * ux + dyc * uy;
    for (let x = xa; x <= xb; x++, Sf += sx, Tf += tx) {
      const S = Sf >> 12;
      if (S > R || S < -R) continue;
      const e = iabs(Tf >> 12) - hl;
      if (e > 0 && (e > R || S * S + e * e > R2)) continue;
      const p = y * W + x;
      const o = ID[p];
      if (mode === 0) {
        // the rod takes the LED when nothing is there or it lies on what is
        if (o !== NONE && o !== i && !anim) {
          if (st.state[o] !== REST || !ON[i * NMAX + o]) continue;
        }
        ID[p] = i;
      } else if (o !== NONE && o !== i && st.state[o] === REST && level < SH[p]) SH[p] = level;
    }
  }
}

// the colour of stick o at LED (x, y) under a shadow of level sh, as 0xRRGGBB
function shade(st, o, x, y, sh) {
  const ux = st.ux[o];
  const uy = st.uy[o];
  const dx = x * 256 + 128 - st.cx[o] - st.DX[o];
  const dyc = y * 256 + 128 - st.cy[o] - st.DY[o];
  // across and along the rod
  const S = (dx * uy - dyc * ux) >> 12;
  const T = (dx * ux + dyc * uy) >> 12;
  const aS = iabs(S);
  const aT = iabs(T);
  const hl = st.hl[o];
  const e = aT - hl;
  const dd = e > 0 ? (aS > e ? aS + (e >> 1) : e + (aS >> 1)) : aS;
  let si = 32 + (((S < 0 ? -dd : dd) * st.LSI[o]) >> 16);
  if (si < 0) si = 0;
  if (si > 63) si = 63;
  // rings near the ends, a band, two tones, or tipped ends
  const pat = st.pat[o];
  let c = st.c0[o];
  if (pat === 0) {
    if ((aT >= hl - 896 && aT < hl - 512) || (aT >= hl - 1536 && aT < hl - 1280)) c = st.c1[o];
  } else if (pat === 1) {
    if (aT < 640 || (aT >= 1280 && aT < 1536)) c = st.c1[o];
  } else if (pat === 2) {
    if (T >= 0) c = st.c1[o];
  } else if (aT >= hl - 384) c = st.c1[o];
  const br = st.BR[o];
  const v = (((SHADE[si] * br) >> 8) * sh) >> 8;
  const sp = (SPEC[si] * br) >> 8;
  const k = c * 3;
  let r = ((PAL[k] * v) >> 8) + sp;
  let g = ((PAL[k + 1] * v) >> 8) + sp;
  let b = ((PAL[k + 2] * v) >> 8) + sp;
  if (r > 255) r = 255;
  if (g > 255) g = 255;
  if (b > 255) b = 255;
  return (r << 16) | (g << 8) | b;
}

// the resting sticks drawn once: owners, then each LED's colour under the shadow of a stick lying on it, read one and two LEDs up and to the left
function bake(st) {
  const BASE = st.BASE;
  const ON = st.ON;
  BASE.fill(NONE);
  for (let i = 0; i < NMAX; i++) if (st.state[i] === REST) lay(st, i, 0, 0, 0, st.DR[i], 0, BASE);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const o = BASE[p];
      if (o === NONE) continue;
      let rs = 256;
      if (x > 0 && y > 0) {
        const q = BASE[p - W - 1];
        if (q !== NONE && q !== o && ON[q * NMAX + o]) rs = 118;
        else if (y > 1) {
          const q2 = BASE[p - 2 * W - 1];
          if (q2 !== NONE && q2 !== o && ON[q2 * NMAX + o]) rs = 172;
        }
      }
      st.RS[p] = rs;
      const c = shade(st, o, x, y, rs);
      st.RC[p * 3] = c >> 16;
      st.RC[p * 3 + 1] = (c >> 8) & 255;
      st.RC[p * 3 + 2] = c & 255;
    }
  }
  st.dirty = false;
}

function render(st) {
  const ON = st.ON;
  const TOPN = st.TOPN;
  if (st.dirty) {
    TOPN.fill(0);
    for (let i = 0; i < NMAX; i++) {
      if (st.state[i] !== REST) continue;
      const row = i * NMAX;
      for (let j = 0; j < NMAX; j++) if (ON[row + j] && st.state[j] === REST) TOPN[j]++;
    }
  }
  // brightness: by the sticks lying on each, and through a fall or a lift; and where each is drawn
  for (let i = 0; i < NMAX; i++) {
    const s = st.state[i];
    if (s === EMPTY) continue;
    const a = st.anim[i];
    let R = st.rad[i];
    st.DX[i] = 0;
    st.DY[i] = 0;
    if (s === REST) {
      const n = TOPN[i];
      st.BR[i] = DEPTH[n > 8 ? 8 : n];
    } else if (s === FALL) {
      // how high it is, in the steps of a fall: coming straight down, or on the arc of a hop
      const h = st.hop[i] ? idiv(4 * HOP_H * a * (HOP_T - a), HOP_T * HOP_T) : FALL_T - a;
      st.HT[i] = h;
      // a little brighter and wider the higher it is; the shadow off to the side says how high
      st.BR[i] = 256 + idiv(40 * h, FALL_T);
      R = (R * (256 + idiv(96 * h, FALL_T))) >> 8;
    } else {
      // raised for a fifth of a second, then pulled out along itself off the nearer edge, about 80 LEDs by the end
      const h = a < RISE ? a : RISE;
      st.BR[i] = 256 + h * 8;
      let sl = (a * a * a * 21) >> 6; // 256ths of an LED
      if ((st.cx[i] - W * 128) * st.ux[i] + (st.cy[i] - H * 128) * st.uy[i] < 0) sl = -sl;
      st.DX[i] = (st.ux[i] * sl) >> 12;
      st.DY[i] = (st.uy[i] * sl) >> 12;
      R = (R * (256 + h * 4)) >> 8;
    }
    st.DR[i] = R;
    st.LSI[i] = st.ls[i] * idiv(31 << 16, R);
  }
  if (st.dirty) bake(st);
  st.ID.set(st.BASE);
  st.SH.fill(256);
  // falling sticks over the resting ones, and lifted sticks over everything
  for (let i = 0; i < NMAX; i++) if (st.state[i] === FALL) lay(st, i, 0, 0, 0, st.DR[i], 0, st.ID);
  for (let i = 0; i < NMAX; i++) if (st.state[i] === LIFT) lay(st, i, 0, st.DX[i], st.DY[i], st.DR[i], 0, st.ID);
  // sticks in the air throw shadows down and to the right, longer and fainter the higher they are
  for (let i = 0; i < NMAX; i++) {
    const s = st.state[i];
    if (s === FALL) {
      const h = st.HT[i];
      lay(st, i, 1, 230 + h * 40, 330 + h * 56, (st.rad[i] * (320 + h * 8)) >> 8, 118 + h * 4, st.ID);
    } else if (s === LIFT) {
      const h = st.anim[i] < RISE ? st.anim[i] : RISE;
      lay(st, i, 1, st.DX[i] + 230 + h * 40, st.DY[i] + 330 + h * 56, (st.rad[i] * (320 + h * 8)) >> 8, 118 + h * 4, st.ID);
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
    st.p1 = st.k1;
    st.p2 = st.k2;
    st.p3 = st.k3;
    st.p4 = st.k4;
  }
  st.nt = lerp9(COUNT, (st.k3 + 4096) * 4) >> 12;
  if (st.k1 !== st.p1 || st.k2 !== st.p2 || st.k3 !== st.p3 || st.k4 !== st.p4) st.fresh = FRESH;
  st.p1 = st.k1;
  st.p2 = st.k2;
  st.p3 = st.k3;
  st.p4 = st.k4;
  st.tacc = (st.tacc || 0) + us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  render(st);
  const ID = st.ID;
  const SH = st.SH;
  const RS = st.RS;
  const RC = st.RC;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const o = ID[p];
      if (o === NONE) {
        display.setPixel(x, y, 0, 0, 0);
      } else if (st.state[o] === REST && SH[p] >= RS[p]) {
        display.setPixel(x, y, RC[p * 3], RC[p * 3 + 1], RC[p * 3 + 2]);
      } else {
        // a stick in the air, or the shadow of one, darker than the resting shadow
        const c = shade(st, o, x, y, st.state[o] === REST ? SH[p] : 256);
        display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
  }
}
