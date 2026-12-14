// ===== Patternflow pattern =====
// Title:   Friend and Foe
// Family:  heroescowards
// Idea:    Every player picks a friend and a foe in secret and keeps walking: a hero to the point halfway between them, a coward to the spot behind the friend away from the foe, so with one share of heroes the crowd pulls into a knot, with another it bursts to the walls, and in between it wheels and churns while now and then someone changes their mind.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Heroes and Cowards game of theatre and drama workshops, as Uri Wilensky's NetLogo model Heroes and Cowards turned it into agents (2013); original code, pattern round 492.
// Round:   492
// ===============================
// @matrix 64x128
// @knobs Nerve=-1..1, Players=0..4, Grudge=-1..1, Cover=-1..1
//
// Knob 1: Nerve. The share of heroes: none at -1, half at the opening, all at 1. Turning it changes players over one by one, each fading from coward blue to hero gold or back. All cowards run for the walls; all heroes pull into one knot.
// Knob 2: Players. How many play: 24 at 0, 192 at the opening, 360 at 4.
// Knob 3: Grudge. How often someone picks a new friend and foe: once in ten seconds at -1, once a second at the opening, ten times a second at 1. Each new pick flashes white.
// Knob 4: Cover. How far behind the friend a coward stands: just behind at -1, half the distance between friend and foe again at the opening, nearly the whole distance at 1.
//
// What the picture is. Seen from straight above, players on a dark floor, each a small round head in a hero's gold or a coward's blue, with a short tail where they have just walked. Every few seconds one player is followed: a white ring round them and two dotted threads, a pale one to their friend and a red one to their foe, so the rule shows on the floor.
// The model. Integers, 60 steps a second, positions in 256ths of an LED. Each player walks toward their target at up to 19 LEDs a second, slower as they come near, turning a little each step, and pushes off anyone within 2.25 LEDs, found through a grid of 4-LED cells. The floor's edge stops them. A new pick takes a random friend and a different random foe from the players now on the floor.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const NMAX = 360; // players at most
const PRE = 150; // steps before the first frame
const HL = 8; // tail points a player keeps, one every second step
const VMAX = 80; // 256ths of an LED a step, about 19 LEDs a second
const NEAR = 13; // speed toward the target, 256ths of the distance a step
const TURN = 3; // a step closes 1/8 of the gap to the wanted velocity
const R2 = 576 * 576; // personal space, 2.25 LEDs, squared
const EDGE = 384; // nearest a player comes to the edge, 1.5 LEDs
// the oval a coward's target is held inside, half-widths 28 and 60 LEDs in 16ths, squared over 4096
const OX2 = (448 * 448) >> 12;
const OY2 = (960 * 960) >> 12;
const CELL = 10; // grid cells of 4 LEDs
const GW = 16;
const GH = 32;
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

// the share of heroes swells and ebbs on its own: two slow swings, 37 s and 23 s, 65536ths
const SWING1 = 1889; // phase a step, 4194304ths of a turn
const SWING2 = 3039;
const AMP1 = 16000;
const AMP2 = 10000;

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
  let res = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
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
    ph1: 0, // the two swings' phases
    ph2: 0,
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

const playersOf = (st) => 24 + ((st.k2 * 336) >> 13);
function shareOf(st) {
  let s = ((st.k1 + 4096) << 3) + ((SIN[(st.ph1 >> 10) & 4095] * AMP1 + SIN[(st.ph2 >> 10) & 4095] * AMP2) >> 14);
  if (s < 0) s = 0;
  if (s > 65536) s = 65536;
  return s; // 65536ths
}
const coverOf = (st) => 2048 + ((st.k4 * 1792) >> 12); // 4096ths
function rateOf(st) {
  const u = (st.k3 + 4096) << 3; // 0..65536
  const i = u >> 13;
  const f = u & 8191;
  return RATES[i] + (((RATES[i + 1] - RATES[i]) * f) >> 13);
}

function pickFor(st, i, n) {
  let a = rndInt(st, n);
  while (a === i) a = rndInt(st, n);
  let b = rndInt(st, n);
  while (b === i || b === a) b = rndInt(st, n);
  st.fr[i] = a;
  st.fo[i] = b;
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.ph1 = (next(st) >>> 10) & 4194303;
  st.ph2 = (next(st) >>> 10) & 4194303;
  for (let i = 0; i < NMAX; i++) {
    st.x[i] = EDGE + rndInt(st, (W << 8) - 2 * EDGE);
    st.y[i] = EDGE + rndInt(st, (H << 8) - 2 * EDGE);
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
  st.ph1 = (st.ph1 + SWING1) & 4194303;
  st.ph2 = (st.ph2 + SWING2) & 4194303;
  const n = playersOf(st);
  st.n = n;
  const share = shareOf(st);
  const cover = coverOf(st);
  const { x, y, vx, vy, fr, fo, ax, ay, head, link } = st;
  const XMAX = (W << 8) - EDGE;
  const YMAX = (H << 8) - EDGE;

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

  // pushes off anyone too near
  for (let i = 0; i < n; i++) {
    let px = 0;
    let py = 0;
    const cx = x[i] >> CELL;
    const cy = y[i] >> CELL;
    for (let gy = cy - 1; gy <= cy + 1; gy++) {
      if (gy < 0 || gy >= GH) continue;
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        if (gx < 0 || gx >= GW) continue;
        for (let j = head[gy * GW + gx]; j >= 0; j = link[j]) {
          if (j === i) continue;
          const dx = x[i] - x[j];
          const dy = y[i] - y[j];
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
  for (let i = 0; i < n; i++) {
    const a = fr[i];
    const b = fo[i];
    let tx;
    let ty;
    if (st.rank[i] < share) {
      tx = (x[a] + x[b]) >> 1;
      ty = (y[a] + y[b]) >> 1;
    } else {
      tx = x[a] + sh((x[a] - x[b]) * cover, 12);
      ty = y[a] + sh((y[a] - y[b]) * cover, 12);
      // a target past the oval inside the floor's edge comes in to it
      const ox = tx - (W << 7);
      const oy = ty - (H << 7);
      const o16 = sh(ox, 4);
      const p16 = sh(oy, 4);
      const u = Math.trunc((o16 * o16) / OX2) + Math.trunc((p16 * p16) / OY2);
      if (u > 4096) {
        const q = isqrt(u << 12); // 4096ths
        tx = (W << 7) + Math.trunc((ox * 4096) / q);
        ty = (H << 7) + Math.trunc((oy * 4096) / q);
      }
    }
    const dx = tx - x[i];
    const dy = ty - y[i];
    const d = isqrt(dx * dx + dy * dy);
    let wx = 0;
    let wy = 0;
    if (d > 0) {
      let s = (d * NEAR) >> 8;
      if (s > VMAX) s = VMAX;
      wx = Math.trunc((dx * s) / d);
      wy = Math.trunc((dy * s) / d);
    }
    vx[i] += sh(wx - vx[i], TURN) + ax[i];
    vy[i] += sh(wy - vy[i], TURN) + ay[i];
  }

  for (let i = 0; i < n; i++) {
    x[i] += vx[i];
    y[i] += vy[i];
    if (x[i] < EDGE) {
      x[i] = EDGE;
      vx[i] = 0;
    }
    if (x[i] > XMAX) {
      x[i] = XMAX;
      vx[i] = 0;
    }
    if (y[i] < EDGE) {
      y[i] = EDGE;
      vy[i] = 0;
    }
    if (y[i] > YMAX) {
      y[i] = YMAX;
      vy[i] = 0;
    }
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
  if (px < 0 || px >= W || py < 0 || py >= H || w <= 0) return;
  const p = (py * W + px) * 3;
  let v = FB[p] + ((r * w) >> 16);
  FB[p] = v > 255 ? 255 : v;
  v = FB[p + 1] + ((g * w) >> 16);
  FB[p + 1] = v > 255 ? 255 : v;
  v = FB[p + 2] + ((b * w) >> 16);
  FB[p + 2] = v > 255 ? 255 : v;
}

// a head: a box two LEDs across at its exact place
function headAt(x, y, r, g, b) {
  const X = x >> 8;
  const Y = y >> 8;
  const fx = x & 255;
  const fy = y & 255;
  const wx0 = 256 - fx;
  const wy0 = 256 - fy;
  add(X - 1, Y - 1, r, g, b, wx0 * wy0);
  add(X, Y - 1, r, g, b, 256 * wy0);
  add(X + 1, Y - 1, r, g, b, fx * wy0);
  add(X - 1, Y, r, g, b, wx0 * 256);
  add(X, Y, r, g, b, 65536);
  add(X + 1, Y, r, g, b, fx * 256);
  add(X - 1, Y + 1, r, g, b, wx0 * fy);
  add(X, Y + 1, r, g, b, 256 * fy);
  add(X + 1, Y + 1, r, g, b, fx * fy);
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

export function draw(display, params) {
  const st = params.st;
  FB.fill(0);
  if (st && st.init) {
    const n = st.n;
    const cur = (st.steps >> 1) % HL;
    // tails, oldest faintest
    for (let i = 0; i < n; i++) {
      colourOf(st, i, COL);
      for (let a = 1; a < HL; a++) {
        const j = (cur + a) % HL;
        const w = (a * 20) | 0; // 20..140 of 256
        dotAt(st.hx[i * HL + j], st.hy[i * HL + j], (COL[0] * w) >> 8, (COL[1] * w) >> 8, (COL[2] * w) >> 8);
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
      thread(st.x[k], st.y[k], st.x[a], st.y[a], (200 * u) >> 8, (230 * u) >> 8, (210 * u) >> 8);
      thread(st.x[k], st.y[k], st.x[b], st.y[b], (255 * u) >> 8, (40 * u) >> 8, (70 * u) >> 8);
      ring(st.x[k], st.y[k], (150 * u) >> 8, (150 * u) >> 8, (150 * u) >> 8);
    }
    // heads
    for (let i = 0; i < n; i++) {
      colourOf(st, i, COL);
      dotAt(st.x[i], st.y[i], COL[0], COL[1], COL[2]);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
  }
}
