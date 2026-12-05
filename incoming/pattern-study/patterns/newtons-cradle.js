// ===== Patternflow pattern =====
// Title:   Newton's Cradle
// Family:  cradle
// Idea:    A row of polished steel balls hangs from a top bar on V-strings above a dark walnut table, each ball its own pendulum with Hertzian contact between neighbours, so a hand lifts one or a few balls and lets go and the same number leave the far end, or, with soft contacts, unequal masses or several balls raised, the pulse splits, clusters shuttle together and the row shimmers with small rattles until it settles and the hand lifts again.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Newton's cradle, the desk toy (Simon Prebble's frame, 1967, year from memory) and the Hertz contact law (1881, from memory); the integer chain model and the drawing original, pattern round 349
// Round:   349
// ===============================
// @matrix 64x128
// @knobs Balls=3..7, Lift=0..1, Contact=0..1, Heft=-1..1
//
// Knob 1: Balls. How many balls hang in the row: 3 at the opening, up to 7. Three balls are about 12 LED across in a row 36 LED wide, seven about 7 LED across in a row 50 LED wide, so the row always fills the middle of the panel and the swing keeps room at the sides. A new count hangs a new row, and the hand lifts it at once.
// Knob 2: Lift. What the hand does: how many balls it raises and how high. At 0 it takes one ball about a third of the way out to the panel edge, enough to see it swing; at 1, the opening, it takes up to half the row (two of the three balls at the opening) and raises the end ball nearly to the edge of the panel. Every lift draws its height within a quarter either way of what the knob says, so no two swings are the same size. The first lift after a change takes the most balls the knob allows. Later lifts draw the count at random between one ball and that most, leaning toward the most. Turning Lift lets go of the balls held, damps the swing in a second or two and lifts again at the new setting.
// Knob 3: Contact. How stiff the balls are where they touch, on a log scale of 1300 to 1. At 0, the opening, they are hard steel: one ball in and one out, with a bright flash at every touch and the middle balls left still. Halfway the contact is resin and the pulse smears, so the balls beside the one struck move a little as well. At 1 it is felt: the lifted balls sink into the row and a soft lump of balls slides to the far end and back. It also turns the steel to felt and the wire to cord, and dims the table's mirror.
// Knob 4: Heft. How the mass runs along the row, from -1, the left end heavy, to 1, the right end heavy, with 0.06 at the opening, nearly level. At the ends of the range the heavy end is four times the mass of the light end, and the balls are drawn larger and darker as they get heavier. A heavy ball sent into light ones throws several of them out ahead of it, and light balls hitting a heavy one bounce back off it.
//
// The picture. A pale steel bar across the top, a plank wall of walnut and umber lit by a lamp at the upper left, and below row 76 a polished table that gives back a soft mirror of the balls and strings. Each ball hangs on two strings that make a V from the bar, one lit by the lamp and one in shade, each throwing a short shadow on the wall. The balls are shaded from a 48 by 48 sphere in which the lamp is a soft box high on the left, with a small sharp highlight inside it and a dim rim light from the lower right. A hard touch puts a short flash across the contact that fades in about 0.15 s, larger for big balls and deep hits. Nine slow clocks, from 42 s to 187 s, move the light: how bright and how warm the room is, where the lamp stands along the wall and how high, how strong its glow is, the polish of the table, the tone of the bar and of the table, and the brightness of the balls and strings. No period is a multiple of another, so a row at rest does not look the same twice.
//
// The model. Every ball is a pendulum with a period of 1.4 s that swings along an arc, so it rises as it moves out. The balls push on each other with the Hertz law, a force that grows as the overlap to the power 1.5, in 2048 fixed steps a second, with a small loss that grows with how fast the two are closing and a little air drag. The hand lifts over 0.7 s, holds for 0.35 s and lets go. When no ball has swung more than a LED or two for 0.35 s plus a rest of 0 to 4 s, or after 40 s whatever the swing, the hand comes back: three draws, the side, the number of balls and a spread of 25 per cent on the height. The rest is one more draw, made when the hand lets go. At the opening the row rings for about 30 s before the hand comes back, and with five or seven balls for 15 to 25 s.
//
// The device twin, newtons-cradle.h, draws the same frames. The model and the drawing are integers throughout: a product that could pass 32 bits is taken in 64 and shifted down with a floor, the sphere sprites and the ramps from tone to colour are built at load from integers, and the one table that needs Math.exp, the stiffness by Contact, is written into the .h as numbers. The nine clocks of the light are 32-bit counters that add a fixed step a microsecond. Time counts in microseconds, a frame longer than 0.1 s is clipped, and each random number is one 32-bit draw.

const W = 64;
const H = 128;

// ---- fixed-point helpers: a product too big for 32 bits, then a floor shift
const mulS = (a, b, k) => Math.floor((a * b) / 2 ** k);
const isqrt = (v) => {
  let r = 0;
  for (let b = 2048; b > 0; b >>= 1) {
    const t = r + b;
    if (t * t <= v) r = t;
  }
  return r;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// ---- the model
const RATE = 2048; // model steps a second
const UNIT = 1000000; // a step costs this much of (microseconds x RATE)
const MAXSUB = 140;
const W2 = 10312; // the pendulum's omega squared (a period of 1.4 s) times 512
const IW = 57; // 256 over omega
const DRAG = 60;
const LIFT_STEPS = 1434;
const HOLD_STEPS = 720;
const QUIET_STEPS = 720;
const SWING_CAP = 81920;
const WROW = [0, 0, 0, 36, 42, 46, 48, 50]; // the row's width in LED by ball count
const HOR = 76; // the table's far edge
// nine slow clocks that move the light: each adds its number to a 32-bit counter every microsecond, so the periods run from 42 s to 187 s and none divides another
const CLK = [101, -67, 52, -29, 37, 23, -43, 59, 31];
const CL0 = [0x7c0a3f91, 0x14c2b6e5, 0x3e7d19b3, 0x5a6e03c1, 0x69b84d27, 0x74d1e0a9, 0x72386cf5, 0x64a9c13b, 0x6c5d7e81];
const YC = 58 * 256;
const YATT = 9 * 256;
const YP = HOR * 256;
const L8 = YC - YATT;
const SWING = 0;
const SETTLE = 1;
const LIFT = 2;
const HOLD = 3;
// stiffness from hard steel (K 200000) to soft felt (150), 16 K in 34 steps of Contact
const KT = new Int32Array(34);
for (let i = 0; i < 34; i++) KT[i] = Math.round(16 * 200000 * Math.exp((-Math.log(200000 / 150) * Math.min(i, 32)) / 32));

function newState() {
  return {
    n: 0, hq: 0, ck: -1, mq: -1, liftUsed: 0, phase: SWING, tick: 0, quiet: 0, swing: 0, acc: 0, settle: 0,
    Kq: 0, lam: 0,
    u: new Int32Array(8), v: new Int32Array(8), mass: new Int32Array(8), invm: new Int32Array(8), rr: new Int32Array(8),
    rad: new Int32Array(8), cen: new Int32Array(8), pin: new Uint8Array(8), us: new Int32Array(8), ut: new Int32Array(8),
    glow: new Int32Array(8), dpk: new Int32Array(8),
    cl: Uint32Array.from(CL0), rest: 0,
  };
}

// masses, radii and rest positions for the count and the Heft
function shape(st) {
  const n = st.n;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = (((2 * i - (n - 1)) * 256) / (n - 1)) | 0;
    const m = 256 + ((st.hq * t * 154) >> 16);
    st.mass[i] = m;
    st.invm[i] = (16777216 / m) | 0;
    st.rr[i] = 256 + (((m - 256) * 100) >> 8);
    sum += st.rr[i];
  }
  const half = WROW[n] * 128;
  for (let i = 0; i < n; i++) {
    const r = ((st.rr[i] * half) / sum) | 0;
    st.rad[i] = r;
    st.cen[i] = i === 0 ? 32 * 256 - half + r : st.cen[i - 1] + st.rad[i - 1] + r;
  }
}

function contact(st) {
  const idx = st.ck >> 3;
  const fr = st.ck & 7;
  st.Kq = KT[idx] + (((KT[idx + 1] - KT[idx]) * fr) >> 3);
  st.lam = 150 + ((st.ck * 2400) >> 8);
}

function step(st) {
  const n = st.n, u = st.u, v = st.v, pin = st.pin, invm = st.invm;
  for (let i = 0; i < n - 1; i++) {
    let d = u[i] - u[i + 1];
    st.glow[i] -= (st.glow[i] * 7) >> 11;
    st.dpk[i] -= (st.dpk[i] * 7) >> 11;
    if (d > 0 && !pin[i] && !pin[i + 1]) {
      if (d > 262144) d = 262144;
      const cl = v[i] - v[i + 1];
      let J = mulS(st.Kq, d * isqrt(d), 23);
      let M = 256 + mulS(st.lam, cl, 24);
      if (M < 0) M = 0;
      J = mulS(J, M, 8);
      if (J > 1500000) J = 1500000;
      v[i] -= mulS(J, invm[i], 16);
      v[i + 1] += mulS(J, invm[i + 1], 16);
      if (cl > 0) {
        const g = cl >> 5;
        const gg = g > 65280 ? 65280 : g;
        if (gg > st.glow[i]) st.glow[i] = gg;
      }
      if (d > st.dpk[i]) st.dpk[i] = d;
    }
  }
  const drag = DRAG + (st.settle ? 8192 : 0);
  for (let i = 0; i < n; i++) {
    if (pin[i]) continue;
    let vi = v[i];
    const ui = u[i];
    const rs = mulS(ui < 0 ? -ui : ui, W2, 20);
    vi += ui < 0 ? rs : -rs;
    const dr = mulS(vi < 0 ? -vi : vi, drag, 20);
    vi += vi < 0 ? dr : -dr;
    v[i] = vi;
    u[i] = ui + (vi < 0 ? -((-vi) >> 11) : vi >> 11);
  }
}

// the hand: how many balls, which end, how high; three draws in this order
function beginLift(st, lq, instant) {
  const n = st.n;
  const side = rnd32() >>> 31;
  const maxc = n >> 1 < 2 ? 2 : n >> 1;
  const cmax = 1 + ((lq * (maxc - 1) + 128) >> 8);
  const pick = rnd32();
  const count = instant ? cmax : cmax - Math.floor((cmax * (pick >>> 16) * (pick >>> 16)) / 4294967296);
  const jit = (rnd32() >>> 24) - 128;
  const room = (64 - WROW[n]) * 128 + 256;
  let u0 = (room * (77 + ((lq * 166) >> 8))) >> 8;
  u0 = (u0 * (256 + ((jit * 64) >> 7))) >> 8;
  if (u0 > room) u0 = 2 * room - u0;
  const target = (side ? 1 : -1) * (u0 << 8);
  for (let i = 0; i < n; i++) {
    const lifted = side ? i >= n - count : i < count;
    st.pin[i] = lifted ? 1 : 0;
    if (lifted) {
      st.us[i] = instant ? target : st.u[i];
      st.ut[i] = target;
      if (instant) {
        st.u[i] = target;
        st.v[i] = 0;
      }
    }
  }
  st.liftUsed = lq;
  st.phase = instant ? HOLD : LIFT;
  st.tick = instant ? -400 : 0;
  st.settle = 0;
  st.quiet = 0;
}

function release(st) {
  for (let i = 0; i < st.n; i++)
    if (st.pin[i]) {
      st.pin[i] = 0;
      st.v[i] = 0;
    }
  st.phase = SWING;
  st.tick = 0;
  st.quiet = 0;
  st.swing = 0;
  st.rest = (rnd32() >>> 20) * 2;
}

function rebuild(st, n, lq) {
  st.n = n;
  st.u.fill(0);
  st.v.fill(0);
  st.glow.fill(0);
  st.dpk.fill(0);
  st.pin.fill(0);
  shape(st);
  beginLift(st, lq, true);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [3, 1, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 3 ? 3 : n > 7 ? 7 : n;
  const lk = kv[1] < 0 ? 0 : kv[1] > 1 ? 1 : kv[1];
  const ck = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const hk = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const lq = Math.floor(lk * 256 + 0.5);
  const hq = Math.floor(hk * 256 + 0.5);
  st.ck = Math.floor(ck * 256 + 0.5);
  contact(st);
  if (st.n !== n) {
    st.hq = hq;
    rebuild(st, n, lq);
  } else if (st.hq !== hq) {
    st.hq = hq;
    shape(st);
  }
  if ((st.phase === SWING || st.phase === LIFT || st.phase === HOLD) && (lq - st.liftUsed > 20 || st.liftUsed - lq > 20)) {
    for (let i = 0; i < st.n; i++) st.pin[i] = 0;
    st.phase = SETTLE;
    st.settle = 1;
    st.quiet = 0;
  }

  let us = Math.round(dt * 1e6);
  us = us > 100000 ? 100000 : us < 0 ? 0 : us;
  for (let i = 0; i < 9; i++) st.cl[i] = st.cl[i] + Math.imul(us, CLK[i]);

  st.acc += us * RATE;
  let steps = 0;
  while (st.acc >= UNIT && steps < MAXSUB) {
    st.acc -= UNIT;
    steps++;
    step(st);
    if (st.phase === LIFT) {
      st.tick++;
      const s12 = ((st.tick * 4096) / LIFT_STEPS) | 0;
      const a = (s12 * s12) >> 12;
      const e12 = (a * (12288 - 2 * s12)) >> 12;
      for (let i = 0; i < st.n; i++)
        if (st.pin[i]) {
          st.u[i] = st.us[i] + ((((st.ut[i] - st.us[i]) >> 4) * e12) >> 8);
          st.v[i] = 0;
        }
      if (st.tick >= LIFT_STEPS) {
        st.phase = HOLD;
        st.tick = 0;
      }
    } else if (st.phase === HOLD) {
      st.tick++;
      if (st.tick >= HOLD_STEPS) release(st);
    }
  }
  if (st.acc >= UNIT) st.acc = 0;

  if (st.phase === SWING || st.phase === SETTLE) {
    st.swing += steps;
    let mx = 0;
    for (let i = 0; i < st.n; i++) {
      const ua = st.u[i] >> 8;
      const va = (((st.v[i] >> 8) * IW) >> 8);
      const a2 = ua * ua + va * va;
      if (a2 > mx) mx = a2;
    }
    const room = (64 - WROW[st.n]) * 128 + 256;
    const lift = st.liftUsed;
    const u0 = (room * (77 + ((lift * 166) >> 8))) >> 8;
    const th = 115 + ((u0 * 31) >> 8);
    if (mx < th * th) st.quiet += steps;
    else st.quiet = 0;
    if (st.quiet >= QUIET_STEPS + (st.settle ? 0 : st.rest) || st.swing > SWING_CAP) beginLift(st, lq, false);
  }
}

// ---- the picture: tables built from integers only
const BAR = [104, 92, 78, 206, 184, 150, 190, 168, 136, 154, 134, 108, 116, 100, 82, 78, 66, 54, 50, 42, 34];
const ROW = new Uint8Array(H * 3); // a row of the wall, the bar or the table
const GLX = new Uint8Array(128); // the lamp's glow across, centred on 64 so the lamp can stand anywhere
const GLY = new Uint8Array(H); // and down, for the bar and the table
const GLW = new Uint8Array(72); // and down the wall, by the distance from the lamp
const PL = new Uint8Array(W); // the wall's planks, a brightness for each column
const REFL = new Uint8Array(H); // how much of the scene the table gives back, by row
const SP = 48;
const BC = new Uint8Array(SP * SP); // ball body, polished
const SC = new Uint8Array(SP * SP); // ball highlight, polished
const BM = new Uint8Array(SP * SP); // ball body, matte
const SM = new Uint8Array(SP * SP);
const BX = new Uint8Array(SP * SP); // the two mixed for the Contact in use
const SX = new Uint8Array(SP * SP);
const RS = new Uint8Array(768); // tone to colour, steel
const RF = new Uint8Array(768); // and felt
const RAMP = new Uint8Array(768);
const CX = new Int32Array(8);
const CY = new Int32Array(8);

const bump = (d, r) => {
  const q = 256 - ((d * d * 256) / (r * r) | 0);
  return q <= 0 ? 0 : (q * q) >> 8;
};
{
  for (let y = 0; y < H; y++) {
    let r, g, b;
    if (y < 2) {
      r = 24; g = 15; b = 11;
    } else if (y < 9) {
      r = BAR[(y - 2) * 3]; g = BAR[(y - 2) * 3 + 1]; b = BAR[(y - 2) * 3 + 2];
    } else if (y < HOR) {
      let t = y - 12;
      t = t < 0 ? 0 : t;
      const tt = HOR - 12;
      r = 46 - ((14 * t / tt) | 0); g = 27 - ((8 * t / tt) | 0); b = 16 - ((4 * t / tt) | 0);
      if (y < 18) {
        const sh = 100 + (y - 9) * 19;
        r = (r * sh) >> 8; g = (g * sh) >> 8; b = (b * sh) >> 8;
      }
    } else if (y === HOR) {
      r = 96; g = 72; b = 52;
    } else if (y === HOR + 1) {
      r = 62; g = 46; b = 34;
    } else {
      const t = y - HOR - 2;
      const tt = H - 1 - HOR - 2;
      r = 40 - ((16 * t / tt) | 0); g = 24 - ((10 * t / tt) | 0); b = 15 - ((6 * t / tt) | 0);
    }
    ROW[y * 3] = r; ROW[y * 3 + 1] = g; ROW[y * 3 + 2] = b;
    let gy;
    if (y < 10) gy = 150;
    else if (y < HOR + 2) gy = 0;
    else gy = (bump(y > HOR + 12 ? y - HOR - 12 : HOR + 12 - y, 30) * 110) >> 8;
    GLY[y] = gy > 255 ? 255 : gy;
    REFL[y] = y <= HOR + 1 ? 0 : 236 - (((y - HOR - 2) * 206) / (H - 3 - HOR) | 0);
  }
  for (let x = 0; x < W; x++) {
    const pk = [248, 232, 255, 240][x >> 4];
    PL[x] = (x & 15) === 0 ? (pk * 205) >> 8 : pk;
  }
  for (let x = 0; x < 128; x++) {
    const g = bump(x > 64 ? x - 64 : 64 - x, 46);
    GLX[x] = g > 255 ? 255 : g;
  }
  for (let d = 0; d < 72; d++) GLW[d] = bump(d, 70);
  // the ramps: a tone 0..255 to a colour, piecewise linear between stops
  const steel = [0, 20, 16, 16, 40, 46, 40, 40, 90, 84, 86, 92, 140, 132, 134, 140, 190, 196, 188, 170, 230, 250, 226, 178, 255, 255, 248, 228];
  const felt = [0, 24, 15, 10, 60, 62, 40, 28, 120, 104, 72, 48, 180, 142, 100, 66, 230, 180, 128, 86, 255, 206, 150, 104];
  const ramp = (out, s) => {
    for (let t = 0; t < 256; t++) {
      let k = 0;
      while (k + 8 < s.length && t > s[k + 4]) k += 4;
      const t0 = s[k], t1 = s[k + 4];
      for (let c = 0; c < 3; c++) {
        const c0 = s[k + 1 + c], c1 = s[k + 5 + c];
        out[t * 3 + c] = c0 + ((((c1 - c0) * (t - t0)) / (t1 - t0)) | 0);
      }
    }
  };
  ramp(RS, steel);
  ramp(RF, felt);
  // the ball sprites: the body and the highlight of a unit sphere on a 48 by 48 grid, lit from the upper left
  const done = new Uint8Array(SP * SP);
  const ER = [-1024, -600, -200, 60, 120, 150, 300, 520, 760, 1024];
  const EE = [132, 152, 138, 118, 104, 44, 34, 46, 80, 112];
  const env = (ny) => {
    if (ny <= ER[0]) return EE[0];
    for (let k = 1; k < 10; k++) if (ny <= ER[k]) return EE[k - 1] + ((((EE[k] - EE[k - 1]) * (ny - ER[k - 1])) / (ER[k] - ER[k - 1])) | 0);
    return EE[9];
  };
  for (let iy = 0; iy < SP; iy++)
    for (let ix = 0; ix < SP; ix++) {
      const nx = (((2 * ix + 1 - SP) * 1024) / SP) | 0;
      const ny = (((2 * iy + 1 - SP) * 1024) / SP) | 0;
      const rho2 = nx * nx + ny * ny;
      if (rho2 >= 1048576) continue;
      const k = iy * SP + ix;
      done[k] = 1;
      const nz = isqrt(1048576 - rho2);
      let dif = (nx * -430 + ny * -563 + nz * 737) >> 10;
      dif = dif < 0 ? 0 : dif;
      let c = (nx * -231 + ny * -303 + nz * 927) >> 10;
      c = c < 0 ? 0 : c > 1024 ? 1024 : c;
      const c2 = (c * c) >> 10;
      const c4 = (c2 * c2) >> 10;
      const c8 = (c4 * c4) >> 10;
      const c16 = (c8 * c8) >> 10;
      const c32 = (c16 * c16) >> 10;
      const c64 = (c32 * c32) >> 10;
      // the lamp's soft box in the polished ball, and a dim rim from the lower right
      const sd2 = (nx + 430) * (nx + 430) + (ny + 520) * (ny + 520);
      let q = 256 - ((sd2 * 11) >> 14);
      q = q < 0 ? 0 : q;
      const soft = (((q * q) >> 8) * 64) >> 8;
      const r2q = rho2 >> 10;
      const rho4 = (r2q * r2q) >> 10;
      let rd = (nx * 635 + ny * 563) >> 10;
      rd = rd < 0 ? 0 : rd;
      const rim = (((rd * rho4) >> 10) * 110) >> 10;
      let b = env(ny) + ((nx * -24) >> 10) + soft + rim;
      BC[k] = b > 255 ? 255 : b;
      let s = ((c64 * 255) >> 10) + ((c8 * 40) >> 10);
      SC[k] = s > 255 ? 255 : s;
      b = 20 + ((dif * 168) >> 10) + (((1024 - ny) * 26) >> 11) + (rim >> 1);
      BM[k] = b > 255 ? 255 : b;
      SM[k] = (c8 * 70) >> 10;
    }
  for (let iy = 0; iy < SP; iy++)
    for (let ix = 0; ix < SP; ix++) {
      const k = iy * SP + ix;
      if (done[k]) continue;
      let jx = ix, jy = iy;
      while (!done[jy * SP + jx]) {
        jx += jx < 24 ? 1 : -1;
        jy += jy < 24 ? 1 : -1;
      }
      const j = jy * SP + jx;
      BC[k] = BC[j]; SC[k] = SC[j]; BM[k] = BM[j]; SM[k] = SM[j];
    }
}

// the material for a Contact: polished steel at 0 to felt at 1
function material(st) {
  const m = st.ck;
  for (let i = 0; i < SP * SP; i++) {
    BX[i] = BC[i] + (((BM[i] - BC[i]) * m) >> 8);
    SX[i] = SC[i] + (((SM[i] - SC[i]) * m) >> 8);
  }
  for (let i = 0; i < 768; i++) RAMP[i] = RS[i] + (((RF[i] - RS[i]) * m) >> 8);
}

// a ball, shaded from the sprite; flip draws its reflection in the table
function ball(fb, cx, cy, r, dk, amul, flip) {
  const x0 = ((cx - r) >> 8) - 1, x1 = ((cx + r) >> 8) + 1;
  const y0 = ((cy - r) >> 8) - 1, y1 = ((cy + r) >> 8) + 1;
  const r2 = r * r;
  const inv2r = (16777216 / (2 * r)) | 0;
  const sc = ((24 * 65536) / r) | 0;
  const lim = (r + 256) * (r + 256);
  for (let y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
    const dy = y * 256 + 128 - cy;
    const fa = flip ? (REFL[y] * amul) >> 8 : amul;
    if (fa === 0) continue;
    let iy = ((flip ? -dy : dy) * sc >> 16) + 24;
    iy = iy < 0 ? 0 : iy > 47 ? 47 : iy;
    for (let x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
      const dx = x * 256 + 128 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= lim) continue;
      let a = 256;
      const diff = r2 - d2;
      if (diff < 512 * r) {
        let e8 = mulS(diff, inv2r, 24);
        if (flip) e8 >>= 1;
        a = (e8 + 256) >> 1;
        if (a <= 0) continue;
        if (a > 256) a = 256;
      }
      a = (a * fa) >> 8;
      let ix = ((dx * sc) >> 16) + 24;
      ix = ix < 0 ? 0 : ix > 47 ? 47 : ix;
      const k = iy * SP + ix;
      let t = ((BX[k] * dk) >> 8) + SX[k];
      t = t > 255 ? 255 : t;
      const p = (y * W + x) * 3;
      const q = t * 3;
      fb[p] += ((RAMP[q] - fb[p]) * a) >> 8;
      fb[p + 1] += ((RAMP[q + 1] - fb[p + 1]) * a) >> 8;
      fb[p + 2] += ((RAMP[q + 2] - fb[p + 2]) * a) >> 8;
    }
  }
}

// a soft shadow of a ball on the wall behind it
function shadow(fb, cx, cy, r) {
  const x0 = ((cx - r) >> 8) - 1, x1 = ((cx + r) >> 8) + 1;
  const y0 = ((cy - r) >> 8) - 1, y1 = ((cy + r) >> 8) + 1;
  const r2 = r * r;
  const inv2r = (16777216 / (2 * r)) | 0;
  const lim = (r + 384) * (r + 384);
  for (let y = y0 < 0 ? 0 : y0; y <= (y1 > HOR - 1 ? HOR - 1 : y1); y++) {
    const dy = y * 256 + 128 - cy;
    for (let x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
      const dx = x * 256 + 128 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= lim) continue;
      const e8 = mulS(r2 - d2, inv2r, 24) >> 1;
      let a = (e8 + 256) >> 1;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      const f = 256 - ((a * 104) >> 8);
      const p = (y * W + x) * 3;
      fb[p] = (fb[p] * f) >> 8;
      fb[p + 1] = (fb[p + 1] * f) >> 8;
      fb[p + 2] = (fb[p + 2] * f) >> 8;
    }
  }
}

// a string, 2.2 LED wide with soft edges, from the bar to a ball; refl draws it as the table shows it
function strand(fb, xa, ya, xb, yb, cr, cg, cb, mode, rk) {
  const refl = mode === 1;
  const slope = (((xb - xa) * 256) / (yb - ya)) | 0;
  const y0 = refl ? (YP >> 8) + 1 : ya >> 8;
  const y1 = refl ? H - 1 : mode === 2 ? (yb >> 8 > HOR - 1 ? HOR - 1 : yb >> 8) : yb >> 8;
  for (let y = y0; y <= y1; y++) {
    const yc = y * 256 + 128;
    const yo = refl ? 2 * YP - yc : yc;
    if (yo < ya || yo > yb) continue;
    const x = xa + ((slope * (yo - ya)) >> 8);
    const fa = refl ? (REFL[y] * rk) >> 8 : 256;
    for (let px = (x - 340) >> 8; px <= (x + 340) >> 8; px++) {
      if (px < 0 || px >= W) continue;
      let d = px * 256 + 128 - x;
      d = d < 0 ? -d : d;
      let cov = 340 - d;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * fa) >> 8;
      const p = (y * W + px) * 3;
      if (mode === 2) {
        const f = 256 - ((cov * 96) >> 8);
        fb[p] = (fb[p] * f) >> 8;
        fb[p + 1] = (fb[p + 1] * f) >> 8;
        fb[p + 2] = (fb[p + 2] * f) >> 8;
        continue;
      }
      fb[p] += ((cr - fb[p]) * cov) >> 8;
      fb[p + 1] += ((cg - fb[p + 1]) * cov) >> 8;
      fb[p + 2] += ((cb - fb[p + 2]) * cov) >> 8;
    }
  }
}

// the flash where two balls meet: a lens, taller than wide, as bright as the knock was hard
function flash(fb, cx, cy, hw, hh, g) {
  const x0 = ((cx - hw) >> 8) - 1, x1 = ((cx + hw) >> 8) + 1;
  const y0 = ((cy - hh) >> 8) - 1, y1 = ((cy + hh) >> 8) + 1;
  for (let y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
    const qy = (((y * 256 + 128 - cy) * 256) / hh) | 0;
    for (let x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
      const qx = (((x * 256 + 128 - cx) * 256) / hw) | 0;
      const q2 = qx * qx + qy * qy;
      if (q2 >= 65536) continue;
      let w = (65536 - q2) >> 8;
      w = (w * w) >> 8;
      const add = (w * g) >> 8;
      const p = (y * W + x) * 3;
      const r = fb[p] + ((add * 255) >> 8), gg = fb[p + 1] + ((add * 214) >> 8), b = fb[p + 2] + ((add * 140) >> 8);
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = gg > 255 ? 255 : gg;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }
}

const tri = (p) => {
  const t = p < 128 ? p : 255 - p;
  return (t * t * (768 - 2 * t)) >> 16;
};

const fbuf = new Uint8Array(W * H * 3);

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const fb = fbuf;
  const n = st.n;
  if (st.mq !== st.ck) {
    st.mq = st.ck;
    material(st);
  }
  // the wall, the bar and the table under the lamp, which breathes a little
  // each clock moves one thing: osc(i, a) is 0 to a-1 and slow
  const osc = (i, a) => (tri(st.cl[i] >>> 24) * a) >> 7;
  const ex = 214 + osc(0, 42); // the room's light
  const wm = osc(1, 24); // how much blue and green it loses
  const bk = 226 + osc(6, 30); // the bar
  const tt = 216 + osc(7, 40); // the table's tone
  const bs = 226 + osc(8, 30); // balls and strings
  // a felt-lined table gives back less, and a polish that comes and goes on its own clock
  const rk = ((256 - ((st.ck * 160) >> 8)) * (170 + osc(4, 86))) >> 8;
  const tk = 256 - ((st.ck * 56) >> 8); // and is darker
  const lamp = 168 + osc(5, 80);
  const lo = 60 - osc(2, 20); // the lamp stands 4 to 23 LED from the left, an offset into GLX
  const ly = 14 + osc(3, 12); // and how high, row 14 to 25
  const gr = (60 * lamp) >> 8, gg = (34 * lamp) >> 8, gb = (12 * lamp) >> 8;
  for (let y = 0; y < H; y++) {
    const tab = y > HOR + 1;
    const r0 = tab ? (ROW[y * 3] * tk) >> 8 : ROW[y * 3], g0 = tab ? (ROW[y * 3 + 1] * tk) >> 8 : ROW[y * 3 + 1], b0 = tab ? (ROW[y * 3 + 2] * tk) >> 8 : ROW[y * 3 + 2];
    const wall = y >= 10 && y < HOR;
    const wy = tab ? (GLY[y] * rk) >> 8 : wall ? GLW[y > ly ? y - ly : ly - y] : GLY[y];
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) {
      const g = (GLX[x + lo] * wy) >> 8;
      const pk = wall ? PL[x] : 256;
      fb[p] = ((r0 * pk) >> 8) + ((g * gr) >> 8);
      fb[p + 1] = ((g0 * pk) >> 8) + ((g * gg) >> 8);
      fb[p + 2] = ((b0 * pk) >> 8) + ((g * gb) >> 8);
    }
  }
  // where each ball is
  for (let i = 0; i < n; i++) {
    const u8 = st.u[i] >> 8;
    CX[i] = st.cen[i] + u8;
    CY[i] = YC - ((u8 * u8) / (2 * L8) | 0);
  }
  for (let i = 0; i < n; i++) {
    shadow(fb, CX[i] + 922, CY[i] + 1075, st.rad[i] + 154);
    const hs = (st.rad[i] * 56) >> 8;
    const top = CY[i] - st.rad[i] + 256;
    strand(fb, st.cen[i] - hs + 768, YATT + 512, CX[i] + 768, top + 512, 0, 0, 0, 2, 0);
    strand(fb, st.cen[i] + hs + 768, YATT + 512, CX[i] + 768, top + 512, 0, 0, 0, 2, 0);
  }
  // wire of steel at hard contacts, cord at soft ones: a lit strand and one in shade
  const lr = ((214 - ((14 * st.ck) >> 8)) * bs) >> 8, lg = ((202 - ((48 * st.ck) >> 8)) * bs) >> 8, lb = ((180 - ((74 * st.ck) >> 8)) * bs) >> 8;
  const dr = ((132 - ((18 * st.ck) >> 8)) * bs) >> 8, dg = ((126 - ((38 * st.ck) >> 8)) * bs) >> 8, db = ((116 - ((52 * st.ck) >> 8)) * bs) >> 8;
  // the table's mirror: strings, then balls
  for (let i = 0; i < n; i++) {
    const hs = (st.rad[i] * 56) >> 8;
    const top = CY[i] - st.rad[i] + 256;
    strand(fb, st.cen[i] - hs, YATT, CX[i], top, lr, lg, lb, 1, rk);
    strand(fb, st.cen[i] + hs, YATT, CX[i], top, dr, dg, db, 1, rk);
  }
  for (let i = 0; i < n; i++) ball(fb, CX[i], 2 * YP - CY[i], st.rad[i], ((256 - (((st.mass[i] - 256) * 90) >> 8)) * bs) >> 8, (150 * rk) >> 8, true);
  // the strings, a lit one and one in shade
  for (let i = 0; i < n; i++) {
    const hs = (st.rad[i] * 56) >> 8;
    const top = CY[i] - st.rad[i] + 256;
    strand(fb, st.cen[i] - hs, YATT, CX[i], top, lr, lg, lb, 0, 0);
    strand(fb, st.cen[i] + hs, YATT, CX[i], top, dr, dg, db, 0, 0);
  }
  for (let i = 0; i < n; i++) ball(fb, CX[i], CY[i], st.rad[i], ((256 - (((st.mass[i] - 256) * 90) >> 8)) * bs) >> 8, 256, false);
  for (let i = 0; i < n - 1; i++) {
    const g = st.glow[i] >> 8;
    if (g < 8) continue;
    const ri = st.rad[i], rj = st.rad[i + 1];
    const a8 = isqrt(((ri * rj) / (ri + rj) | 0) * (st.dpk[i] >> 8));
    flash(fb, ((CX[i] + ri + CX[i + 1] - rj) >> 1), (CY[i] + CY[i + 1]) >> 1, 150 + a8, 300 + ((a8 * 3) >> 1), g);
  }
  // the room's light and warmth over the whole frame, the bar and the table each with a tone of their own
  for (let y = 0; y < H; y++) {
    const rf = y < 10 ? bk : y > HOR + 1 ? tt : 256;
    const fr = (ex * rf) >> 8;
    const fg = (((ex * (256 - (wm >> 1))) >> 8) * rf) >> 8;
    const fl = (((ex * (256 - wm)) >> 8) * rf) >> 8;
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, (fb[p] * fr) >> 8, (fb[p + 1] * fg) >> 8, (fb[p + 2] * fl) >> 8);
  }
}
