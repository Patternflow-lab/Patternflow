// ===== Patternflow pattern =====
// Title:   Jackstraws
// Family:  topmost
// Idea:    Coloured sticks keep falling onto a dark table while a hand lifts them away one at a time, and it may only lift a stick with nothing lying on it, so the pile is taken apart from whatever happens to be on top while new sticks land; a stick that slid under one neighbour and over another can close a ring in which each holds the next down, and when nothing is free the hand yanks the least buried stick out and the sticks that lay on it jump.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 439; the table game of jackstraws (pick-up sticks), the order it is played in read as a dependency graph
// Round:   439
// ===============================
// @matrix 64x128
// @knobs Weave=-1..1, Length=0..4, Pile=-1..1, Lean=-1..1
//
// Knob 1: Weave. Where a new stick lands among the sticks it crosses. At -1 it always lands on top, so the pile is a plain stack and the hand digs down through it; at 0, the opening, each crossing is a coin toss, the sticks go over and under like a loose weave and rings of sticks pin each other until the hand yanks one out; at 1 every new stick slips under the ones it crosses, so it waits buried until the old ones above it are gone.
// Knob 2: Length. How long the sticks are: at 0 short matches about 12 LEDs long that rarely touch, at 2 about 36, at 4 long poles nearly the height of the panel that cross everything.
// Knob 3: Pile. How many sticks the pile keeps, about 12 at -1, 28 at 0 and 54 at 1.
// Knob 4: Lean. Which way the sticks fall: at -1 nearly all across the panel, at 0 any way at all, at 1 nearly all upright.
//
// The table. A stick lands every half second to second while the pile is short of its count, and the hand lifts one as often while the pile is over it. The hand takes the free stick nearest the last one it lifted, so it clears one part of the pile while new sticks land anywhere. Every 40 to 90 s a handful of five to nine sticks is dropped at once in one place, and the hand works faster until the pile is back to its count. A stick that is lifted rises, brightens and fades as it slides out along itself; a stick that lands comes down from above, large and faint, and settles.
//
// The light. Each stick is a round rod lit from the upper left, with a highlight along it, and throws a shadow down and to the right onto any stick it lies on. A stick looks darker the more sticks lie on it, so the free ones on top are the brightest. Sticks carry rings, a band or two tones in a second colour.
//
// The device twin, jackstraws.h, draws the same frames: positions are 256ths of an LED, angles 65536ths of a turn, a stick's direction comes from a sine table built with integers, every crossing test and every LED is integer arithmetic, and all randomness is one xorshift seeded from a single 32-bit draw.

const W = 64;
const H = 128;
const N = W * H;
const NMAX = 64; // stick slots
const NONE = 255;
const TICK = 16667; // microseconds a step, 60 steps a second
const WARM = 600; // steps run before the first frame, 10 s
const EMPTY = 0;
const FALL = 1;
const REST = 2;
const LIFT = 3;
const FALL_T = 24; // steps a stick takes to land, 0.4 s
const LIFT_T = 40; // and to be lifted away, 0.67 s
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
const DEPTH = [256, 212, 182, 160, 142, 128, 118, 110, 104];
// half a stick's length in LEDs at nine places on Length
const LEN = [5, 7, 10, 14, 18, 24, 31, 40, 50];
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
    p4: 0,
    nt: 28,
    tick: 0,
    dropT: 0,
    liftT: 0,
    spillGap: 0,
    spillLeft: 0,
    spillT: 0,
    spX: 0,
    spY: 0,
    fresh: 0,
    hx: 8192,
    hy: 16384,
    // sticks
    state: new Uint8Array(NMAX),
    anim: new Int32Array(NMAX),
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
    // ON[i * NMAX + j] is 1 when stick i lies on stick j
    ON: new Uint8Array(NMAX * NMAX),
    // per-frame buffers: which stick owns an LED, where on its rod, its colour, and the shadow on it
    ID: new Uint8Array(N),
    SI: new Uint8Array(N),
    CI: new Uint8Array(N),
    SH: new Uint16Array(N),
    BR: new Int32Array(NMAX),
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

// a stick lands: over or under each resting stick it crosses, by Weave
function land(st, i) {
  st.state[i] = REST;
  st.anim[i] = 0;
  const under = (st.k1 + 4096) * 8; // 0..65536, the odds of slipping under
  for (let j = 0; j < NMAX; j++) {
    if (j === i || st.state[j] !== REST) continue;
    if (!crosses(st, i, j)) continue;
    if (rndInt(st, 65536) < under) st.ON[j * NMAX + i] = 1;
    else st.ON[i * NMAX + j] = 1;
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
  return i;
}

function onTop(st, i) {
  let n = 0;
  for (let j = 0; j < NMAX; j++) if (st.state[j] === REST && st.ON[j * NMAX + i]) n++;
  return n;
}

// the hand: the free stick nearest the last one lifted, or, when none is free, a yank
function lift(st) {
  let best = -1;
  let bd = 0;
  for (let i = 0; i < NMAX; i++) {
    if (st.state[i] !== REST || onTop(st, i) > 0) continue;
    const dx = (st.cx[i] - st.hx) >> 8;
    const dy = (st.cy[i] - st.hy) >> 8;
    const d = dx * dx + dy * dy;
    if (best < 0 || d < bd) {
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
  // nothing is free: yank the least buried stick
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
  // the sticks lying on it jump
  const moved = [];
  for (let j = 0; j < NMAX; j++) if (st.state[j] === REST && st.ON[j * NMAX + yank]) moved.push(j);
  st.hx = st.cx[yank];
  st.hy = st.cy[yank];
  clearRel(st, yank);
  st.state[yank] = LIFT;
  st.anim[yank] = 0;
  for (const j of moved) {
    st.cx[j] = Math.max(0, Math.min(W * 256 - 1, st.cx[j] + ((bell(st) * 3) >> 4)));
    st.cy[j] = Math.max(0, Math.min(H * 256 - 1, st.cy[j] + ((bell(st) * 3) >> 4)));
    st.ang[j] = st.ang[j] + (bell(st) >> 3);
    prep(st, j);
    for (let k = 0; k < NMAX; k++) {
      if (k === j || st.state[k] !== REST) continue;
      if (!crosses(st, j, k)) {
        st.ON[j * NMAX + k] = 0;
        st.ON[k * NMAX + j] = 0;
      } else if (!st.ON[j * NMAX + k] && !st.ON[k * NMAX + j]) st.ON[j * NMAX + k] = 1;
    }
  }
}

function step(st) {
  st.tick++;
  for (let i = 0; i < NMAX; i++) {
    if (st.state[i] === FALL) {
      st.anim[i]++;
      if (st.anim[i] >= FALL_T) land(st, i);
    } else if (st.state[i] === LIFT) {
      st.anim[i]++;
      if (st.anim[i] >= LIFT_T) {
        st.state[i] = EMPTY;
        clearRel(st, i);
      }
    }
  }
  if (st.fresh > 0) st.fresh--;
  const nt = st.nt;
  const n = liveCount(st);
  // a handful dropped at once
  if (st.spillLeft > 0) {
    st.spillT--;
    if (st.spillT <= 0) {
      drop(st, st.spX + ((bell(st) * 3) >> 2), st.spY + ((bell(st) * 3) >> 2));
      st.spillLeft--;
      st.spillT = 5 + rndInt(st, 5);
    }
  } else {
    st.spillGap--;
    if (st.spillGap <= 0) {
      st.spillLeft = 5 + rndInt(st, 5);
      st.spillT = 1;
      st.spX = 2560 + rndInt(st, 11264);
      st.spY = 3072 + rndInt(st, 26624);
      st.spillGap = 2400 + rndInt(st, 3000);
    }
  }
  st.dropT--;
  if (st.dropT <= 0) {
    if (n < nt + 2) drop(st, 512 + rndInt(st, 15360), 512 + rndInt(st, 31744));
    st.dropT = st.fresh > 0 ? 6 + rndInt(st, 8) : 30 + rndInt(st, 36);
  }
  st.liftT--;
  if (st.liftT <= 0) {
    if (n > nt - 2) lift(st);
    st.liftT = st.fresh > 0 ? 6 + rndInt(st, 8) : n > nt + 3 ? 14 + rndInt(st, 12) : 30 + rndInt(st, 36);
  }
}

function init(st) {
  st.seed = rnd32() || 1;
  st.nt = lerp9(COUNT, (st.k3 + 4096) * 4) >> 12;
  st.spillGap = 1200 + rndInt(st, 3000);
  st.dropT = 1;
  st.liftT = 20;
  // a pile to open on: its count of sticks dropped and landed in turn
  for (let k = 0; k < st.nt; k++) {
    const i = drop(st, 512 + rndInt(st, 15360), 512 + rndInt(st, 31744));
    if (i >= 0) land(st, i);
  }
  st.hx = st.cx[0];
  st.hy = st.cy[0];
}

// one stick's rod, or its shadow, laid over the frame
function lay(st, i, ox, oy, scale, mode, level) {
  const R = (st.rad[i] * scale) >> 8;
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
  const hw = steep ? idiv(R << 12, uy) + 256 : 0;
  const R2 = R * R;
  const idx = idiv(31 << 16, R);
  const ls = st.ls[i];
  const hl15 = hl - 384; // the end tips
  const ring1a = hl - 896;
  const ring1b = hl - 512;
  const ring2a = hl - 1536;
  const ring2b = hl - 1280;
  const pat = st.pat[i];
  const c0 = st.c0[i];
  const c1 = st.c1[i];
  const ID = st.ID;
  const ON = st.ON;
  const anim = st.state[i] === FALL || st.state[i] === LIFT;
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
    for (let x = xa; x <= xb; x++) {
      const dx = x * 256 + 128 - cx;
      const S = (dx * uy - dyc * ux) >> 12;
      const aS = iabs(S);
      if (aS > R) continue;
      const T = (dx * ux + dyc * uy) >> 12;
      const aT = iabs(T);
      const e = aT - hl;
      let dd = aS;
      if (e > 0) {
        if (e > R || S * S + e * e > R2) continue;
        dd = aS > e ? aS + (e >> 1) : e + (aS >> 1);
      }
      const p = y * W + x;
      const o = ID[p];
      if (mode === 0) {
        // the rod: it takes the LED when nothing is there or it lies on what is
        if (o !== NONE && o !== i) {
          const oAnim = st.state[o] === FALL || st.state[o] === LIFT;
          if (!anim && (oAnim || !ON[i * NMAX + o])) continue;
        }
        ID[p] = i;
        let si = 32 + (((S < 0 ? -dd : dd) * ls * idx) >> 16);
        if (si < 0) si = 0;
        if (si > 63) si = 63;
        st.SI[p] = si;
        let c = c0;
        if (pat === 0) {
          if ((aT >= ring1a && aT < ring1b) || (aT >= ring2a && aT < ring2b)) c = c1;
        } else if (pat === 1) {
          if (aT < 640 || (aT >= 1280 && aT < 1536)) c = c1;
        } else if (pat === 2) {
          if (T >= 0) c = c1;
        } else if (aT >= hl15) c = c1;
        st.CI[p] = c;
      } else if (o !== NONE && o !== i) {
        // the shadow: it falls on a stick this one lies on
        if (anim ? st.state[o] === REST : ON[i * NMAX + o]) {
          if (level < st.SH[p]) st.SH[p] = level;
        }
      }
    }
  }
}

function render(st) {
  st.ID.fill(NONE);
  st.SH.fill(256);
  // brightness: by the sticks lying on each, and through a fall or a lift
  for (let i = 0; i < NMAX; i++) {
    const s = st.state[i];
    if (s === EMPTY) continue;
    const a = st.anim[i];
    if (s === REST) {
      const n = onTop(st, i);
      st.BR[i] = DEPTH[n > 8 ? 8 : n];
    } else if (s === FALL) st.BR[i] = 90 + idiv(166 * a, FALL_T);
    else st.BR[i] = a < 16 ? 256 + a * 6 : 352 - idiv((a - 16) * 352, LIFT_T - 16);
  }
  for (let i = 0; i < NMAX; i++) {
    const s = st.state[i];
    if (s === REST) lay(st, i, 0, 0, 256, 0, 0);
    else if (s === FALL) lay(st, i, 0, 0, 512 - idiv(256 * st.anim[i], FALL_T), 0, 0);
  }
  // lifted sticks over everything, rising and sliding out along themselves
  for (let i = 0; i < NMAX; i++) {
    if (st.state[i] !== LIFT) continue;
    const a = st.anim[i];
    const sl = ((a * a) >> 2) * 3; // 256ths of an LED
    lay(st, i, (st.ux[i] * sl) >> 12, (st.uy[i] * sl) >> 12, 256 + a * 3, 0, 0);
  }
  // shadows, down and to the right, longer and fainter the higher the stick
  for (let i = 0; i < NMAX; i++) {
    const s = st.state[i];
    if (s === REST) lay(st, i, 230, 330, 320, 1, 118);
    else if (s === FALL) {
      const h = FALL_T - st.anim[i];
      lay(st, i, 230 + h * 40, 330 + h * 56, 320 + h * 8, 1, 118 + h * 4);
    } else if (s === LIFT) {
      const a = st.anim[i];
      const sl = ((a * a) >> 2) * 3;
      lay(st, i, ((st.ux[i] * sl) >> 12) + 230 + a * 30, ((st.uy[i] * sl) >> 12) + 330 + a * 42, 320 + a * 6, 1, 118 + a * 3);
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
    st.p4 = st.k4;
  }
  st.nt = lerp9(COUNT, (st.k3 + 4096) * 4) >> 12;
  if (st.k1 !== st.p1 || st.k2 !== st.p2 || st.k4 !== st.p4) st.fresh = FRESH;
  st.p1 = st.k1;
  st.p2 = st.k2;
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
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = row + x;
      const o = ID[p];
      if (o === NONE) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const si = st.SI[p];
      const v = (((SHADE[si] * st.BR[o]) >> 8) * st.SH[p]) >> 8;
      const sp = (SPEC[si] * st.BR[o]) >> 8;
      const c = st.CI[p] * 3;
      let r = ((PAL[c] * v) >> 8) + sp;
      let g = ((PAL[c + 1] * v) >> 8) + sp;
      let b = ((PAL[c + 2] * v) >> 8) + sp;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      display.setPixel(x, y, r, g, b);
    }
  }
}
