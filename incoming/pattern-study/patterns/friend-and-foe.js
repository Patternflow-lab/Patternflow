// ===== Patternflow pattern =====
// Title:   Friend and Foe
// Family:  heroescowards
// Idea:    Every player picks a friend and a foe in secret from those near them and keeps walking: a hero to the point halfway between the two, a coward to the spot behind the friend away from the foe, so while heroes are many the crowd pulls into knots, while cowards are many it scatters, and the share of each swells and ebbs on its own as the whole game wanders round the floor.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Heroes and Cowards game of theatre and drama workshops, as Uri Wilensky's NetLogo model Heroes and Cowards turned it into agents (2013); original code, pattern round 492.
// Round:   492
// ===============================
// @matrix 64x128
// @knobs Nerve=-1..1, Players=0..4, Grudge=-1..1, Circle=-1..1
//
// Knob 1: Nerve. Where the share of heroes sits: a tenth at -1, half at the opening, nine tenths at 1. The room's own nerve carries it up to four tenths either way, heading for a new level every 4 to 10 seconds. Each player changes over at their own point on the way, fading from coward blue to hero gold or back.
// Knob 2: Players. How many play: 24 at 0, 192 at the opening, 240 at 4.
// Knob 3: Grudge. How often someone picks a new friend and foe: once in ten seconds at -1, once a second at the opening, ten times a second at 1. Each new pick flashes white.
// Knob 4: Circle. How far a player looks for a friend and a foe: 5 LEDs at -1, 22 at the opening, the whole floor at 1. A small circle makes many small huddles, the whole floor one knot.
//
// What the picture is. Seen from straight above, players on a dark floor that wraps round at its edges, each a small round head in a hero's gold or a coward's blue with a short tail where they have just walked. Every six seconds one player is followed: a ring round them and two dotted threads, a pale one to their friend and a red one to their foe, so the rule shows on the floor.
// The model. Integers, 60 steps a second, positions in 256ths of an LED. A hero walks to the midpoint of friend and foe, a coward to the friend's place plus half the way from the foe to the friend, both measured the short way round. Each walks at up to 19 LEDs a second, slower as they come near, and pushes off anyone within 2 LEDs, found through a grid of 2-LED cells. Half the players choose their step on one step and half on the next, each closing a quarter of the way to the step they want. Play starts with everyone inside a ring 40 LEDs across in the middle of the floor, eight seconds before the first frame. On top of that everyone walks 1.4 LEDs a second the same way, a way that keeps turning, one way or the other, at a rate drawn again every two seconds, so the knots wander round the floor instead of standing where they formed. A pick takes the first of up to 24 random players inside the circle, the foe a different one.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const NMAX = 240; // players at most
const PRE = 480; // steps before the first frame, with the room's own nerve at zero
const HL = 8; // tail points a player keeps, one every second step
const VMAX = 80; // 256ths of an LED a step, about 19 LEDs a second
const NEAR = 13; // speed toward the target, 256ths of the distance a step
const TURN = 2; // a player's choice, every other step, closes 1/4 of the gap to the wanted velocity
const RP = 512; // personal space, 2 LEDs
const R2 = RP * RP;
const CELL = 9; // grid cells of 2 LEDs, so the nine round a player hold everyone within 2 LEDs
const GW = 32;
const GH = 64;
const FLASH = 24; // steps a new pick flashes
const WATCH = 360; // steps one player is followed
const FADE = 60; // steps the threads fade in and out
// picks a step, 65536ths, by Grudge: ten seconds to a tenth of a second between picks
const RATES = [109, 194, 345, 614, 1092, 1942, 3453, 6141, 10923, 10923];
const HERO = [
  [255, 176, 64],
  [255, 138, 52],
  [255, 206, 96],
  [246, 118, 72],
];
const COWARD = [
  [72, 160, 255],
  [96, 120, 255],
  [56, 204, 240],
  [128, 142, 255],
];

// the share of heroes swells and ebbs on its own, up to this far either way, 65536ths
const MOOD = 26000;
const DRIFT = 6; // everyone's walk together, 256ths of an LED a step
const TURNMAX = 1440; // its way turns at most a turn in 48 seconds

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

const FB = new Uint8Array(W * H * 3);

function isqrt(n) {
  if (n <= 0) return 0;
  let res = 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1); // the highest power of four not above n
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}

// a shift that rounds toward zero, so neither way is favoured
const sh = (v, k) => (v < 0 ? -(-v >> k) : v >> k);

// the floor wraps: the shorter way round from b to a
const XM = (W << 8) - 1;
const YM = (H << 8) - 1;
const wx_ = (d) => ((d + (W << 7)) & XM) - (W << 7);
const wy_ = (d) => ((d + (H << 7)) & YM) - (H << 7);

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
    steps: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    n: 0,
    pick: 0, // re-pick accumulator, 65536ths
    ph3: 0, // the way everyone walks together, 4194304ths of a turn
    mood: 0, // the room's nerve on top of Nerve, 65536ths of the share
    moodTo: 0,
    moodT: 0, // steps until it heads somewhere new
    turn: 0, // how fast the way everyone walks is turning, 4194304ths a step
    turnT: 0,
    who: 0, // the player followed
    wt: 0, // steps into following them
    x: new Int32Array(NMAX),
    y: new Int32Array(NMAX),
    vx: new Int32Array(NMAX),
    vy: new Int32Array(NMAX),
    fr: new Int32Array(NMAX), // friend
    fo: new Int32Array(NMAX), // foe
    rank: new Int32Array(NMAX), // hero when below the share, 65536ths
    role: new Int32Array(NMAX), // 0 coward .. 256 hero, eased
    flash: new Int32Array(NMAX),
    hx: new Int32Array(NMAX * HL),
    hy: new Int32Array(NMAX * HL),
    head: new Int32Array(GW * GH),
    link: new Int32Array(NMAX),
    ax: new Int32Array(NMAX), // pushes this step
    ay: new Int32Array(NMAX),
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// 24 at 0, 192 at the opening, 240 at 4
const playersOf = (st) => (st.k2 <= 4096 ? 24 + ((st.k2 * 168) >> 12) : 192 + (((st.k2 - 4096) * 48) >> 12));
function shareOf(st) {
  let s = ((st.k1 + 4096) << 3) + st.mood;
  if (s < 0) s = 0;
  if (s > 65536) s = 65536;
  return s; // 65536ths
}
const COVER = 2048; // a coward stands half the friend-foe distance behind the friend
// how far a player looks for a friend and a foe, LEDs, by Circle
const CIRCLES = [5, 7, 10, 14, 20, 28, 40, 64, 144, 144];
function circleOf(st) {
  const u = (st.k4 + 4096) << 3;
  const i = u >> 13;
  const f = u & 8191;
  const r = (CIRCLES[i] << 8) + ((((CIRCLES[i + 1] - CIRCLES[i]) << 8) * f) >> 13);
  return r >= 144 << 8 ? 0x7fffffff : r * r;
}
function rateOf(st) {
  const u = (st.k3 + 4096) << 3; // 0..65536
  const i = u >> 13;
  const f = u & 8191;
  return RATES[i] + (((RATES[i + 1] - RATES[i]) * f) >> 13);
}

const TRIES = 24;
function near(st, i, j, r2) {
  const dx = wx_(st.x[i] - st.x[j]);
  const dy = wy_(st.y[i] - st.y[j]);
  return dx * dx + dy * dy <= r2;
}
// a friend and a different foe, each the first of a few random tries that stands within the circle
function pickFor(st, i, n) {
  const r2 = circleOf(st);
  let a = 0;
  for (let t = 0; t < TRIES; t++) {
    a = rndInt(st, n);
    while (a === i) a = rndInt(st, n);
    if (near(st, i, a, r2)) break;
  }
  let b = 0;
  for (let t = 0; t < TRIES; t++) {
    b = rndInt(st, n);
    while (b === i || b === a) b = rndInt(st, n);
    if (near(st, i, b, r2)) break;
  }
  st.fr[i] = a;
  st.fo[i] = b;
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.mood = 0;
  st.moodTo = 0;
  st.moodT = PRE;
  for (let i = 0; i < NMAX; i++) {
    // everyone starts in the middle of the room, inside a ring 40 LEDs across
    let ox, oy;
    do {
      ox = rndInt(st, 40 << 8) - (20 << 8);
      oy = rndInt(st, 40 << 8) - (20 << 8);
    } while (ox * ox + oy * oy > (20 << 8) * (20 << 8));
    st.x[i] = (W << 7) + ox;
    st.y[i] = (H << 7) + oy;
    st.rank[i] = next(st) >>> 16;
    for (let j = 0; j < HL; j++) {
      st.hx[i * HL + j] = st.x[i];
      st.hy[i * HL + j] = st.y[i];
    }
  }
  const n = playersOf(st);
  st.n = n;
  for (let i = 0; i < NMAX; i++) pickFor(st, i, n);
  const share = shareOf(st);
  for (let i = 0; i < NMAX; i++) st.role[i] = st.rank[i] < share ? 256 : 0;
  st.who = rndInt(st, n);
  st.wt = 0;
  for (let s = 0; s < PRE; s++) step(st);
}

function step(st) {
  // the room's nerve heads for a new level every 4 to 10 seconds
  if (--st.moodT <= 0) {
    st.moodTo = rndInt(st, 2 * MOOD + 1) - MOOD;
    st.moodT = 240 + rndInt(st, 360);
  }
  st.mood += sh(st.moodTo - st.mood, 6);
  // the way everyone walks together turns, faster or slower, one way or the other
  if (--st.turnT <= 0) {
    st.turn = rndInt(st, 2 * TURNMAX + 1) - TURNMAX;
    st.turnT = 120;
  }
  st.ph3 = (st.ph3 + st.turn) & 4194303;
  const DX = sh(SIN[((st.ph3 >> 10) + 1024) & 4095] * DRIFT, 14);
  const DY = sh(SIN[(st.ph3 >> 10) & 4095] * DRIFT, 14);
  const n = playersOf(st);
  st.n = n;
  const share = shareOf(st);
  const { x, y, vx, vy, fr, fo, ax, ay, head, link } = st;

  // picks that point past the players now on the floor, then the grudges
  for (let i = 0; i < n; i++) if (fr[i] >= n || fo[i] >= n) pickFor(st, i, n);
  st.pick += rateOf(st);
  while (st.pick >= 65536) {
    st.pick -= 65536;
    const i = rndInt(st, n);
    pickFor(st, i, n);
    st.flash[i] = FLASH;
  }

  // who is followed
  st.wt++;
  if (st.wt >= WATCH || st.who >= n) {
    st.wt = 0;
    st.who = rndInt(st, n);
  }

  // the grid
  head.fill(-1);
  for (let i = 0; i < n; i++) {
    const c = (y[i] >> CELL) * GW + (x[i] >> CELL);
    link[i] = head[c];
    head[c] = i;
  }

  // half the players, every other one, look round and choose their step this
  // step, the other half the next, each choosing twice as much at a time
  const half = st.steps & 1;

  // pushes off anyone too near
  for (let i = half; i < n; i += 2) {
    let px = 0;
    let py = 0;
    const cx = x[i] >> CELL;
    const cy = y[i] >> CELL;
    for (let oy = -1; oy <= 1; oy++) {
      const row = ((cy + oy) & (GH - 1)) * GW;
      for (let ox = -1; ox <= 1; ox++) {
        for (let j = head[row + ((cx + ox) & (GW - 1))]; j >= 0; j = link[j]) {
          if (j === i) continue;
          const dx = wx_(x[i] - x[j]);
          if (dx >= RP || dx <= -RP) continue;
          const dy = wy_(y[i] - y[j]);
          if (dy >= RP || dy <= -RP) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= R2) continue;
          if (d2 === 0) {
            px += i > j ? 8 : -8;
            continue;
          }
          const f = (R2 - d2) >> 10;
          px += sh(dx * f, 10);
          py += sh(dy * f, 10);
        }
      }
    }
    ax[i] = px;
    ay[i] = py;
  }

  // each walks toward their target
  for (let i = half; i < n; i += 2) {
    const a = fr[i];
    const b = fo[i];
    let tx;
    let ty;
    if (st.rank[i] < share) {
      tx = x[a] + sh(wx_(x[b] - x[a]), 1);
      ty = y[a] + sh(wy_(y[b] - y[a]), 1);
    } else {
      tx = x[a] + sh(wx_(x[a] - x[b]) * COVER, 12);
      ty = y[a] + sh(wy_(y[a] - y[b]) * COVER, 12);
    }
    const dx = wx_(tx - x[i]);
    const dy = wy_(ty - y[i]);
    const d = isqrt(dx * dx + dy * dy);
    let wx = 0;
    let wy = 0;
    if (d > 0) {
      let s = (d * NEAR) >> 8;
      if (s > VMAX) s = VMAX;
      wx = Math.trunc((dx * s) / d);
      wy = Math.trunc((dy * s) / d);
    }
    wx += DX;
    wy += DY;
    vx[i] += sh(wx - vx[i], TURN) + (ax[i] << 1);
    vy[i] += sh(wy - vy[i], TURN) + (ay[i] << 1);
  }

  for (let i = 0; i < n; i++) {
    x[i] = (x[i] + vx[i]) & XM;
    y[i] = (y[i] + vy[i]) & YM;
    const want = st.rank[i] < share ? 256 : 0;
    if (st.role[i] < want) st.role[i] = Math.min(want, st.role[i] + 16);
    else if (st.role[i] > want) st.role[i] = Math.max(want, st.role[i] - 16);
    if (st.flash[i] > 0) st.flash[i]--;
  }

  st.steps = (st.steps + 1) & 0x3fffffff;
  if ((st.steps & 1) === 0) {
    const j = (st.steps >> 1) % HL;
    for (let i = 0; i < n; i++) {
      st.hx[i * HL + j] = x[i];
      st.hy[i * HL + j] = y[i];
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
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function add(px, py, r, g, b, w) {
  if (w <= 0) return;
  const p = ((py & (H - 1)) * W + (px & (W - 1))) * 3;
  let v = FB[p] + ((r * w) >> 16);
  FB[p] = v > 255 ? 255 : v;
  v = FB[p + 1] + ((g * w) >> 16);
  FB[p + 1] = v > 255 ? 255 : v;
  v = FB[p + 2] + ((b * w) >> 16);
  FB[p + 2] = v > 255 ? 255 : v;
}

// a point one LED across
function dotAt(x, y, r, g, b) {
  const X = (x - 128) >> 8;
  const Y = (y - 128) >> 8;
  const fx = (x - 128) & 255;
  const fy = (y - 128) & 255;
  add(X, Y, r, g, b, (256 - fx) * (256 - fy));
  add(X + 1, Y, r, g, b, fx * (256 - fy));
  add(X, Y + 1, r, g, b, (256 - fx) * fy);
  add(X + 1, Y + 1, r, g, b, fx * fy);
}

// a dotted thread between two players
function thread(x0, y0, x1, y1, r, g, b) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const ad = Math.max(Math.abs(dx), Math.abs(dy));
  const steps = ad >> 8;
  if (steps < 4) return;
  for (let k = 2; k < steps - 1; k += 2) {
    dotAt(x0 + Math.trunc((dx * k) / steps), y0 + Math.trunc((dy * k) / steps), r, g, b);
  }
}

function ring(x, y, r, g, b) {
  const X = x >> 8;
  const Y = y >> 8;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 >= 6 && d2 <= 12) add(X + dx, Y + dy, r, g, b, 65536);
    }
  }
}

function colourOf(st, i, out) {
  const h = HERO[i & 3];
  const c = COWARD[i & 3];
  const t = st.role[i];
  out[0] = c[0] + (((h[0] - c[0]) * t) >> 8);
  out[1] = c[1] + (((h[1] - c[1]) * t) >> 8);
  out[2] = c[2] + (((h[2] - c[2]) * t) >> 8);
  const f = st.flash[i];
  if (f > 0) {
    const u = ((f * 256) / FLASH) | 0;
    out[0] += ((255 - out[0]) * u) >> 8;
    out[1] += ((255 - out[1]) * u) >> 8;
    out[2] += ((255 - out[2]) * u) >> 8;
  }
}

const COL = [0, 0, 0];
const CR = new Int32Array(NMAX * 3); // this frame's colours

export function draw(display, params) {
  const st = params.st;
  FB.fill(0);
  if (st && st.init) {
    const n = st.n;
    const cur = (st.steps >> 1) % HL;
    // tails, oldest faintest
    for (let i = 0; i < n; i++) {
      colourOf(st, i, COL);
      CR[i * 3] = COL[0];
      CR[i * 3 + 1] = COL[1];
      CR[i * 3 + 2] = COL[2];
      for (let a = 3; a < HL; a++) {
        const j = (cur + a) % HL;
        const w = a * a * 2; // 18..98 of 256, the newest brightest; the two before 18 would hardly show
        add((st.hx[i * HL + j] + 128) >> 8, (st.hy[i * HL + j] + 128) >> 8, COL[0], COL[1], COL[2], w << 8);
      }
    }
    // the threads of the one followed
    const k = st.who;
    if (k < n) {
      let u = 256;
      if (st.wt < FADE) u = ((st.wt * 256) / FADE) | 0;
      else if (st.wt > WATCH - FADE) u = (((WATCH - st.wt) * 256) / FADE) | 0;
      const a = st.fr[k];
      const b = st.fo[k];
      thread(st.x[k], st.y[k], st.x[k] + wx_(st.x[a] - st.x[k]), st.y[k] + wy_(st.y[a] - st.y[k]), (200 * u) >> 8, (230 * u) >> 8, (210 * u) >> 8);
      thread(st.x[k], st.y[k], st.x[k] + wx_(st.x[b] - st.x[k]), st.y[k] + wy_(st.y[b] - st.y[k]), (255 * u) >> 8, (40 * u) >> 8, (70 * u) >> 8);
      ring(st.x[k], st.y[k], (150 * u) >> 8, (150 * u) >> 8, (150 * u) >> 8);
    }
    // heads
    for (let i = 0; i < n; i++) dotAt(st.x[i], st.y[i], CR[i * 3], CR[i * 3 + 1], CR[i * 3 + 2]);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
  }
}
