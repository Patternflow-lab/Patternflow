// ===== Patternflow pattern =====
// Title:   Hair Trigger
// Family:  chainreaction
// Idea:    A floor is laid with sprung traps, each loaded with balls that light up when they move; when a trap goes off it throws its balls and hops aside, and every ball that lands on a loaded trap sets that one off too, so one trap can fizzle in a few snaps or run through half the floor, while an unseen hand sets the spent traps again one by one and tosses the fallen balls back into them.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the mousetrap and ping-pong ball demonstration of a nuclear chain reaction, a branching process (Galton and Watson, 1874) that dies out below one new firing per firing and runs away above it; original code, pattern round 486.
// Round:   486
// ===============================
// @matrix 64x128
// @knobs Load=-1..1, Bounces=0..4, Throw=-1..1, Rearm=-1..1
//
// Knob 1: Load. How many balls each trap holds: one at -1, two at the opening, three at 1. With one, a firing sets off one more at most and a run dies out; with two, a full floor runs away and a thin one fizzles; with three, nearly every run takes the whole floor.
// Knob 2: Bounces. How lively the balls are. At 0 they land dead where they fall and a run barely holds; at the opening they bounce twice, each bounce another chance to hit a trap; at 4 they bounce seven times, keeping more of their speed each time, and skitter across the floor.
// Knob 3: Throw. How hard a trap throws. At -1 quick low hops to the next traps, so a run creeps as a front; at the opening a throw clears two or three traps; at 1 slow high lobs that land anywhere, and a run breaks out in islands far from where it began.
// Knob 4: Rearm. How fast the hand works. At -1 it takes nearly two seconds a trap and the floor lies strewn with balls long after a run; at the opening under half a second; at 1 it sets a trap every few steps, the floor fills again right behind a run, and loaded traps go off by themselves a little more often.
//
// What the picture is. Seen from straight above, a dark floor under one lamp at the upper left, laid with rows of small round wooden cups, each a sprung trap. A loaded trap holds one to three grey plastic balls touching in its cup. A trap that goes off flashes at the rim, hops aside and throws its balls high; the balls light up in their colours as soon as they move, grow as they rise, cast a shadow down and to the right and light the floor under them. Where one lands on a loaded trap, that trap snaps a moment later; a ball that misses bounces on, and when it has no bounces left it rolls to a stop and its light goes out within a second. A run burns through part of the floor and leaves it spent, empty cups among fallen grey balls, while the rest waits loaded. The unseen hand works over the floor from one spent trap to the next nearest, sets it again and tosses the nearest fallen balls into it, and they light up for the short hop. Any loaded trap may also go off by itself, the hair trigger, and whether that one fizzles or runs depends on how much of the floor has been loaded again.
// The model. Everything is integers, 60 steps a second: positions and heights in 256ths of an LED, flights under a fixed gravity, a launch at a random bearing whose length and time of flight Throw sets, a bounce that keeps some of the upward speed and most of the speed along the floor. A landing within 4.5 LEDs of a loaded trap's middle trips it, and the ball stops there. Each firing makes as many new flights as the trap holds balls, so a run is a branching process whose mean rises with Load, Bounces and the share of traps still loaded. A trap hops up to 2 LEDs as it snaps, never nearer than 8 LEDs to another, so the layout drifts. The hand sets the nearest spent trap again, give or take a random reach, at a period Rearm sets, and fills it with the fallen balls nearest it, or with new ones dropped from above when the floor has none. Each step every loaded trap has a small chance of going off by itself. Before the first frame the floor runs until ten traps have gone off, a run from the trap nearest the middle of the upper half first and, when that fizzles, another half a second after it.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const PREMAX = 900; // steps run at most before the first frame
const PREFIRED = 10; // and the traps the first run has set off by then
const PREQUIET = 30; // steps of quiet before another goes off while it warms up
const NT = 72; // traps: 13 rows of 6 and 5 alternately
const NB = 256; // balls at most
const G = 24; // gravity, 256ths of an LED a step a step
const ZR = 384; // a resting ball's centre height, its radius, 1.5 LEDs
const ZDROP = 4608; // a new ball starts 18 LEDs up
const TRIP = 3; // steps from a hit to the snap
const SNAPN = 4; // steps the rim flashes and the trap hops as it snaps
const RECOCK = 12; // steps the hand takes to set it again
const DROPGAP = 8; // steps between the balls it tosses on
const RHIT = 1152; // a landing this near a loaded trap's middle trips it, 4.5 LEDs
const RPAD = 56; // a trap's cup, 3.5 LEDs in 16ths
const HOP = 512; // a trap that snaps hops up to 2 LEDs aside
const MIND = 2048; // and never lands nearer than 8 LEDs to another
const EDGE = 1152; // nor nearer than 4.5 LEDs to the panel's edge
const RATES = [104, 76, 54, 38, 27, 19, 13, 9, 7]; // steps a trap for the hand, by Rearm
// by Bounces: how many, and the upward and the onward speed a bounce keeps, 256ths
const BOUNCES = [0, 1, 2, 4, 7];
const KEEPV = [192, 192, 192, 212, 228];
const KEEPH = [224, 224, 224, 232, 240];
// ball colours when lit
const PAL = [
  [255, 226, 176],
  [255, 70, 120],
  [50, 210, 255],
  [255, 150, 24],
  [130, 255, 70],
  [170, 96, 255],
];
const NPAL = PAL.length;
const PLASTIC = [100, 98, 93]; // an unlit ball under the lamp

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = Math.floor((x + 1) / 2);
  while (y < x) {
    x = y;
    y = Math.floor((x + Math.floor(n / x)) / 2);
  }
  return x;
}

const BG = new Uint8Array(W * H * 3); // the floor under the lamp
const FB = new Uint8Array(W * H * 3); // this frame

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

function newState() {
  return {
    init: false,
    seed: 1,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 246,
    // traps
    tx: new Int32Array(NT), // centre, 256ths of an LED
    ty: new Int32Array(NT),
    ang: new Int32Array(NT), // which way its balls lie, 4096ths of a turn
    ts: new Int32Array(NT), // 0 loaded, 1 tripped, 2 snapping, 3 spent, 4 recocking, 5 loading
    tm: new Int32Array(NT),
    tg: new Int32Array(NT), // its balls' glow, 256ths, after they land on it
    got: new Int32Array(NT), // balls that have landed on it while loading
    sent: new Int32Array(NT), // balls the hand has sent to it while loading
    tc: new Int32Array(NT * 3), // its balls' colours
    jx: new Int32Array(NT), // its hop a step while it snaps
    jy: new Int32Array(NT),
    // balls
    bs: new Int32Array(NB), // -1 none, 0 flying, 1 on the floor, 2 on its way to a trap
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    bz: new Int32Array(NB),
    vx: new Int32Array(NB),
    vy: new Int32Array(NB),
    vz: new Int32Array(NB),
    left: new Int32Array(NB), // bounces left; for a ball on its way, the steps left, or -1 when it falls
    bc: new Int32Array(NB),
    bg: new Int32Array(NB), // glow, 4096ths
    own: new Int32Array(NB), // the trap a ball on its way goes to
    slot: new Int32Array(NB), // and its place there
    // the hand and the quiet
    hx: 0,
    hy: 0,
    hand: 0,
    quiet: 0,
    pre: 0,
    fired: 0,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const loadOf = (st) => Math.min(3, 1 + (((st.k1 + 4096) * 3) >> 13));
const bouncesOf = (st) => BOUNCES[(st.k2 + 1024) >> 11];
// the longest throw, 256ths of an LED, and the first hop's time, steps
const reachOf = (st) => (st.k3 < 0 ? 5120 - ((-st.k3 * 2816) >> 12) : 5120 + ((st.k3 * 6144) >> 12));
const flightOf = (st) => (st.k3 < 0 ? 28 - ((-st.k3 * 14) >> 12) : 28 + ((st.k3 * 22) >> 12));
function rearmOf(st) {
  const u = st.k4 + 4096; // 0..8192
  const j = u >> 10;
  if (j >= 8) return RATES[8];
  return RATES[j] + ((((RATES[j + 1] - RATES[j]) * (u & 1023)) / 1024) | 0);
}

// where ball j of n sits on trap k, 256ths of an LED: touching, a pair along the trap's
// angle or three round its middle, so a trap reads as one cluster and never as pips or a face
function slotA(st, k, n, j) {
  if (n === 2) return (st.ang[k] + j * 2048) & 4095;
  return (st.ang[k] + j * 1365) & 4095;
}
function slotX(st, k, n, j) {
  if (n === 1) return st.tx[k];
  const r = n === 2 ? 410 : 474;
  return st.tx[k] + ((r * SIN[(slotA(st, k, n, j) + 1024) & 4095]) >> 14);
}
function slotY(st, k, n, j) {
  if (n === 1) return st.ty[k];
  const r = n === 2 ? 410 : 474;
  return st.ty[k] + ((r * SIN[slotA(st, k, n, j)]) >> 14);
}

function freeBall(st) {
  for (let i = 0; i < NB; i++) if (st.bs[i] < 0) return i;
  return -1;
}

// whether a trap hopping to this point would land too near another
function crowded(st, k, x, y) {
  if (x < EDGE || x > W * 256 - EDGE || y < EDGE || y > H * 256 - EDGE) return true;
  for (let j = 0; j < NT; j++) {
    if (j === k) continue;
    const dx = (x - st.tx[j]) >> 4;
    const dy = (y - st.ty[j]) >> 4;
    if (dx * dx + dy * dy < (MIND >> 4) * (MIND >> 4)) return true;
  }
  return false;
}

// a trap goes off: its rim flashes, its balls fly and it hops aside
function fire(st, k) {
  const n = loadOf(st);
  const reach = reachOf(st);
  const T0 = flightOf(st);
  for (let j = 0; j < n; j++) {
    const i = freeBall(st);
    if (i < 0) break;
    st.bs[i] = 0;
    st.bx[i] = slotX(st, k, n, j);
    st.by[i] = slotY(st, k, n, j);
    st.bz[i] = ZR;
    const a = rndInt(st, 4096);
    const d = (reach * (64 + rndInt(st, 192))) >> 8;
    const T = T0 + rndInt(st, 1 + (T0 >> 2));
    const vh = (d / T) | 0;
    st.vx[i] = (vh * SIN[(a + 1024) & 4095]) >> 14;
    st.vy[i] = (vh * SIN[a]) >> 14;
    st.vz[i] = (G * T) >> 1;
    st.left[i] = bouncesOf(st);
    st.bc[i] = st.tc[k * 3 + j];
    st.bg[i] = 4096;
  }
  let ox = rndInt(st, 2 * HOP + 1) - HOP;
  let oy = rndInt(st, 2 * HOP + 1) - HOP;
  if (crowded(st, k, st.tx[k] + ox, st.ty[k] + oy)) {
    ox = 0;
    oy = 0;
  }
  st.jx[k] = (ox / SNAPN) | 0;
  st.jy[k] = (oy / SNAPN) | 0;
  st.ts[k] = 2;
  st.tm[k] = SNAPN;
  st.tg[k] = 0;
  st.fired++;
}

// the loaded trap whose base holds this point, or -1
function trapAt(st, x, y) {
  for (let k = 0; k < NT; k++) {
    if (st.ts[k] !== 0) continue;
    const dx = (x - st.tx[k]) >> 4;
    const dy = (y - st.ty[k]) >> 4;
    if (dx * dx + dy * dy < (RHIT >> 4) * (RHIT >> 4)) return k;
  }
  return -1;
}

// a ball reaches the trap the hand sent it to
function arrive(st, i) {
  const k = st.own[i];
  if (st.ts[k] === 5) {
    st.tc[k * 3 + st.slot[i]] = st.bc[i];
    st.got[k]++;
    st.tg[k] = 176;
  }
  st.bs[i] = -1;
}

function stepBalls(st) {
  const kv = KEEPV[(st.k2 + 1024) >> 11];
  const kh = KEEPH[(st.k2 + 1024) >> 11];
  let flying = 0;
  for (let i = 0; i < NB; i++) {
    const s = st.bs[i];
    if (s < 0) continue;
    if (s === 0) {
      flying++;
      st.bx[i] += st.vx[i];
      st.by[i] += st.vy[i];
      st.vz[i] -= G;
      st.bz[i] += st.vz[i];
      if (st.bz[i] <= ZR) {
        st.bz[i] = ZR;
        const k = trapAt(st, st.bx[i], st.by[i]);
        if (k >= 0) {
          st.ts[k] = 1;
          st.tm[k] = TRIP;
          st.bs[i] = 1;
          st.vx[i] = st.vx[i] >> 3;
          st.vy[i] = st.vy[i] >> 3;
          st.vz[i] = 0;
        } else if (st.left[i] > 0) {
          st.left[i]--;
          st.vz[i] = (-st.vz[i] * kv) >> 8;
          st.vx[i] = (st.vx[i] * kh) >> 8;
          st.vy[i] = (st.vy[i] * kh) >> 8;
        } else {
          st.bs[i] = 1;
          st.vz[i] = 0;
        }
      }
      if (st.bx[i] < -768 || st.bx[i] > W * 256 + 768 || st.by[i] < -768 || st.by[i] > H * 256 + 768) st.bs[i] = -1;
    } else if (s === 1) {
      st.bx[i] += st.vx[i];
      st.by[i] += st.vy[i];
      st.vx[i] = (st.vx[i] * 216) >> 8;
      st.vy[i] = (st.vy[i] * 216) >> 8;
      if (st.bg[i] > 0) {
        st.bg[i] -= (st.bg[i] >> 4) + 8;
        if (st.bg[i] < 0) st.bg[i] = 0;
      }
    } else {
      st.vz[i] -= G;
      st.bz[i] += st.vz[i];
      if (st.left[i] >= 0) {
        st.bx[i] += st.vx[i];
        st.by[i] += st.vy[i];
        if (--st.left[i] <= 0) arrive(st, i);
      } else if (st.bz[i] <= ZR) arrive(st, i);
    }
  }
  return flying;
}

// the hand sends ball j to trap k: the fallen ball nearest it, tossed in a short arc,
// or a new one dropped from above when none lies on the floor
function send(st, k, n, j) {
  const sx = slotX(st, k, n, j);
  const sy = slotY(st, k, n, j);
  let best = -1;
  let bd = 0x7fffffff;
  for (let i = 0; i < NB; i++) {
    if (st.bs[i] !== 1) continue;
    const dx = (st.bx[i] - sx) >> 4;
    const dy = (st.by[i] - sy) >> 4;
    const d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  let i = best;
  if (i >= 0) {
    const T = Math.min(60, 16 + (isqrt(bd) >> 5));
    st.vx[i] = ((sx - st.bx[i]) / T) | 0;
    st.vy[i] = ((sy - st.by[i]) / T) | 0;
    st.vz[i] = (G * (T + 1)) >> 1; // back on the floor after T steps
    st.left[i] = T;
  } else {
    i = freeBall(st);
    if (i < 0) return false;
    st.bx[i] = sx;
    st.by[i] = sy;
    st.bz[i] = ZDROP;
    st.vx[i] = 0;
    st.vy[i] = 0;
    st.vz[i] = 0;
    st.left[i] = -1;
    st.bc[i] = rndInt(st, NPAL);
  }
  st.bs[i] = 2;
  st.bg[i] = 2560;
  st.own[i] = k;
  st.slot[i] = j;
  // it lands where it was sent, whatever the rounding of its speed
  if (st.left[i] > 0) {
    st.bx[i] = sx - st.vx[i] * st.left[i];
    st.by[i] = sy - st.vy[i] * st.left[i];
  }
  return true;
}

function stepTraps(st) {
  const n = loadOf(st);
  let busy = 0;
  for (let k = 0; k < NT; k++) {
    switch (st.ts[k]) {
      case 0:
        if (st.tg[k] > 0) st.tg[k] -= (st.tg[k] >> 5) + 1;
        if (st.tg[k] < 0) st.tg[k] = 0;
        break;
      case 1:
        busy++;
        if (--st.tm[k] <= 0) fire(st, k);
        break;
      case 2:
        busy++;
        st.tx[k] += st.jx[k];
        st.ty[k] += st.jy[k];
        if (--st.tm[k] <= 0) st.ts[k] = 3;
        break;
      case 4:
        if (--st.tm[k] <= 0) {
          st.ts[k] = 5;
          st.got[k] = 0;
          st.sent[k] = 0;
          st.tm[k] = 0;
        }
        break;
      case 5:
        if (st.got[k] >= n) {
          st.ts[k] = 0;
        } else if (st.sent[k] < n && --st.tm[k] <= 0) {
          if (send(st, k, n, st.sent[k])) st.sent[k]++;
          st.tm[k] = DROPGAP;
        }
        if (st.tg[k] > 0) st.tg[k] -= (st.tg[k] >> 5) + 1;
        if (st.tg[k] < 0) st.tg[k] = 0;
        break;
      default:
        break;
    }
  }
  return busy;
}

// the hand resets the spent trap nearest it, give or take a random reach, run or no run
function stepHand(st) {
  if (++st.hand < rearmOf(st)) return;
  let best = -1;
  let bd = 0x7fffffff;
  for (let k = 0; k < NT; k++) {
    if (st.ts[k] !== 3) continue;
    const dx = (st.tx[k] - st.hx) >> 4;
    const dy = (st.ty[k] - st.hy) >> 4;
    const d = dx * dx + dy * dy + rndInt(st, 40000);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  if (best < 0) return;
  st.hand = 0;
  st.hx = st.tx[best];
  st.hy = st.ty[best];
  st.ts[best] = 4;
  st.tm[best] = RECOCK;
  st.ang[best] = rndInt(st, 4096); // the balls go back in at a new angle
}

function step(st) {
  const flying = stepBalls(st);
  const busy = stepTraps(st);
  stepHand(st);
  let c = 0;
  for (let k = 0; k < NT; k++) if (st.ts[k] === 0) c++;
  if (st.pre) {
    // while it warms up, a run that fizzles is followed by another
    if (flying + busy > 0) {
      st.quiet = 0;
      return;
    }
    if (++st.quiet < PREQUIET) return;
    st.quiet = 0;
  } else if (rndInt(st, 65536) >= c * ((405 / (rearmOf(st) + 27)) | 0)) {
    // any loaded trap may go off by itself, a little more often the faster the hand
    return;
  }
  if (c === 0) return;
  let pick = rndInt(st, c);
  for (let k = 0; k < NT; k++) {
    if (st.ts[k] !== 0) continue;
    if (pick-- === 0) {
      st.ts[k] = 1;
      st.tm[k] = 1;
      break;
    }
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  let k = 0;
  for (let r = 0; r < 13; r++) {
    const odd = r & 1;
    const cols = odd ? 5 : 6;
    for (let c = 0; c < cols; c++) {
      const px = (odd ? 12 : 7) + c * 10 + rndInt(st, 3) - 1;
      const py = 6 + ((r * 154) >> 4) + rndInt(st, 3) - 1;
      st.tx[k] = (px << 8) + 128;
      st.ty[k] = (py << 8) + 128;
      st.ang[k] = rndInt(st, 4096);
      st.ts[k] = 0;
      for (let j = 0; j < 3; j++) st.tc[k * 3 + j] = rndInt(st, NPAL);
      k++;
    }
  }
  for (let i = 0; i < NB; i++) st.bs[i] = -1;
  st.hx = 32 << 8;
  st.hy = 64 << 8;
  // the first run starts from the trap nearest the middle of the upper half, and the first
  // frame comes once ten traps have gone off, in that run or the ones after it fizzles
  let best = 0;
  let bd = 0x7fffffff;
  for (let k = 0; k < NT; k++) {
    const dx = (st.tx[k] >> 8) - 32;
    const dy = (st.ty[k] >> 8) - 44;
    if (dx * dx + dy * dy < bd) {
      bd = dx * dx + dy * dy;
      best = k;
    }
  }
  st.ts[best] = 1;
  st.tm[best] = 1;
  st.pre = 1;
  for (let s = 0; s < PREMAX && st.fired < PREFIRED; s++) step(st);
  st.pre = 0;
  st.quiet = 0;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    makeFloor();
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

// a dark floor, a little lighter in the lamp's pool at the upper left
function makeFloor() {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - 14;
      const dy = y - 30;
      let g = 256 - (((dx * dx + dy * dy) * 256) / 11000 | 0);
      if (g < 0) g = 0;
      const k = (y * W + x) * 3;
      BG[k] = 9 + ((g * 12) >> 8);
      BG[k + 1] = 9 + ((g * 11) >> 8);
      BG[k + 2] = 12 + ((g * 12) >> 8);
    }
  }
}

// a trap's cup, dark wood a little lighter than the floor; its rim flashes as it snaps
function cup(st, k) {
  const s = st.ts[k];
  const cx = st.tx[k] >> 8;
  const cy = st.ty[k] >> 8;
  const rr = RPAD * RPAD;
  const inv = ((8 << 16) / RPAD) | 0;
  const snap = s === 2 ? (st.tm[k] * 256) / SNAPN | 0 : 0;
  for (let py = cy - 4; py <= cy + 4; py++) {
    if (py < 0 || py >= H) continue;
    const dy = ((py << 8) + 128 - st.ty[k]) >> 4;
    for (let px = cx - 4; px <= cx + 4; px++) {
      if (px < 0 || px >= W) continue;
      const dx = ((px << 8) + 128 - st.tx[k]) >> 4;
      const d2 = dx * dx + dy * dy;
      let a = (((rr - d2) * inv) >> 16) + 128;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      // the rim: the outer LED of the cup
      const rim = d2 * 100 > rr * 49 ? 1 : 0;
      let r = rim ? 30 : 40;
      let g = rim ? 23 : 30;
      let b = rim ? 18 : 22;
      if (rim && snap > 0) {
        r += ((255 - r) * snap) >> 8;
        g += ((246 - g) * snap) >> 8;
        b += ((220 - b) * snap) >> 8;
      }
      const p = (py * W + px) * 3;
      FB[p] += ((r - FB[p]) * a) >> 8;
      FB[p + 1] += ((g - FB[p + 1]) * a) >> 8;
      FB[p + 2] += ((b - FB[p + 2]) * a) >> 8;
    }
  }
}

// light thrown on the floor round a glowing point, added: its radius, its colour and strength in 256ths
function pool(x, y, rq, cr, cg, cb, str) {
  const r = rq >> 8;
  const cx = x >> 8;
  const cy = y >> 8;
  const r2 = (rq >> 4) * (rq >> 4);
  const inv = ((1 << 24) / r2) | 0;
  for (let py = cy - r; py <= cy + r; py++) {
    if (py < 0 || py >= H) continue;
    const dy = ((py << 8) + 128 - y) >> 4;
    for (let px = cx - r; px <= cx + r; px++) {
      if (px < 0 || px >= W) continue;
      const dx = ((px << 8) + 128 - x) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      let u = 256 - ((d2 * inv) >> 16);
      u = (u * u) >> 8;
      const w = (u * str) >> 8;
      const p = (py * W + px) * 3;
      let v = FB[p] + ((cr * w) >> 8);
      FB[p] = v > 255 ? 255 : v;
      v = FB[p + 1] + ((cg * w) >> 8);
      FB[p + 1] = v > 255 ? 255 : v;
      v = FB[p + 2] + ((cb * w) >> 8);
      FB[p + 2] = v > 255 ? 255 : v;
    }
  }
}

// a ball's shadow on the floor, down and to the right of it as it rises
function shadow(x, y, z) {
  const h = z - ZR;
  if (h < 128) return;
  const sx = x + ((h * 77) >> 8);
  const sy = y + ((h * 102) >> 8);
  const rq = ZR + (h >> 4);
  const a = ((150 * 2048) / (2048 + h)) | 0;
  const r = (rq >> 8) + 1;
  const cx = sx >> 8;
  const cy = sy >> 8;
  const r16 = rq >> 4;
  const inv = ((8 << 16) / r16) | 0;
  for (let py = cy - r; py <= cy + r; py++) {
    if (py < 0 || py >= H) continue;
    const dy = ((py << 8) + 128 - sy) >> 4;
    for (let px = cx - r; px <= cx + r; px++) {
      if (px < 0 || px >= W) continue;
      const dx = ((px << 8) + 128 - sx) >> 4;
      let c = (((r16 * r16 - dx * dx - dy * dy) * inv) >> 16) + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      const m = 256 - ((c * a) >> 8);
      const p = (py * W + px) * 3;
      FB[p] = (FB[p] * m) >> 8;
      FB[p + 1] = (FB[p + 1] * m) >> 8;
      FB[p + 2] = (FB[p + 2] * m) >> 8;
    }
  }
}

// a ball: white plastic under the lamp when it is dark, its colour as it lights,
// whiter at the middle the brighter it is, and a glint toward the lamp
function ball(x, y, z, ci, glow) {
  const rq = ZR + (((z - ZR) * 20) >> 8);
  const r = (rq >> 8) + 1;
  const cx = x >> 8;
  const cy = y >> 8;
  const r16 = rq >> 4;
  const rr = r16 * r16;
  const inv = ((8 << 16) / r16) | 0;
  const invr = ((1 << 24) / rr) | 0;
  const c = PAL[ci];
  const dk = 256 - glow;
  const cr = (PLASTIC[0] * dk + c[0] * glow) >> 8;
  const cg = (PLASTIC[1] * dk + c[1] * glow) >> 8;
  const cb = (PLASTIC[2] * dk + c[2] * glow) >> 8;
  const core = (glow * glow) >> 9; // up to 128
  const gx = ((r16 * 2) / 5) | 0;
  for (let py = cy - r; py <= cy + r; py++) {
    if (py < 0 || py >= H) continue;
    const dy = ((py << 8) + 128 - y) >> 4;
    for (let px = cx - r; px <= cx + r; px++) {
      if (px < 0 || px >= W) continue;
      const dx = ((px << 8) + 128 - x) >> 4;
      const d2 = dx * dx + dy * dy;
      let a = (((rr - d2) * inv) >> 16) + 128;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      let u = 256 - ((d2 * invr) >> 16);
      if (u < 0) u = 0;
      const wc = (core * u) >> 8;
      let sr = cr + (((255 - cr) * wc) >> 8);
      let sg = cg + (((255 - cg) * wc) >> 8);
      let sb = cb + (((255 - cb) * wc) >> 8);
      const hx = dx + gx;
      const hy = dy + gx;
      const h2 = hx * hx + hy * hy;
      if (h2 * 6 < rr) {
        const wh = 160 - (((h2 * 6 * 160) / rr) | 0);
        sr += ((255 - sr) * wh) >> 8;
        sg += ((255 - sg) * wh) >> 8;
        sb += ((255 - sb) * wh) >> 8;
      }
      const p = (py * W + px) * 3;
      FB[p] += ((sr - FB[p]) * a) >> 8;
      FB[p + 1] += ((sg - FB[p + 1]) * a) >> 8;
      FB[p + 2] += ((sb - FB[p + 2]) * a) >> 8;
    }
  }
}

// how many balls trap k shows sitting on it
function held(st, k, n) {
  const s = st.ts[k];
  if (s === 0 || s === 1) return n;
  if (s === 5) return Math.min(st.got[k], n);
  return 0;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const n = loadOf(st);
  FB.set(BG);
  for (let k = 0; k < NT; k++) cup(st, k);
  // light on the floor: balls just landed on a trap, then every lit ball on the floor or in the air
  for (let k = 0; k < NT; k++) {
    const m = held(st, k, n);
    if (m === 0 || st.tg[k] < 24) continue;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let j = 0; j < m; j++) {
      const c = PAL[st.tc[k * 3 + j]];
      r += c[0];
      g += c[1];
      b += c[2];
    }
    pool(st.tx[k], st.ty[k], 1408, r >> 2, g >> 2, b >> 2, st.tg[k]);
  }
  for (let i = 0; i < NB; i++) {
    if (st.bs[i] < 0) continue;
    const gl = st.bg[i] >> 4;
    if (gl < 24) continue;
    const h = st.bz[i] - ZR;
    const c = PAL[st.bc[i]];
    const str = ((gl * 1024) / (1024 + (h >> 2))) | 0;
    pool(st.bx[i], st.by[i], 1280 + Math.min(h >> 3, 512), c[0] >> 1, c[1] >> 1, c[2] >> 1, str);
  }
  for (let i = 0; i < NB; i++) if (st.bs[i] === 0 || st.bs[i] === 2) shadow(st.bx[i], st.by[i], st.bz[i]);
  for (let i = 0; i < NB; i++) if (st.bs[i] === 1) ball(st.bx[i], st.by[i], ZR, st.bc[i], st.bg[i] >> 4);
  for (let k = 0; k < NT; k++) {
    const m = held(st, k, n);
    for (let j = 0; j < m; j++) ball(slotX(st, k, n, j), slotY(st, k, n, j), ZR, st.tc[k * 3 + j], st.tg[k]);
  }
  for (let i = 0; i < NB; i++) if (st.bs[i] === 0 || st.bs[i] === 2) ball(st.bx[i], st.by[i], st.bz[i], st.bc[i], st.bg[i] >> 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 3;
      display.setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  }
}
