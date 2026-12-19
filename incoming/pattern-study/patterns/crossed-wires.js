// ===== Patternflow pattern =====
// Title:   Crossed Wires
// Family:  braitenberg
// Idea:    Little carts whose two light-eyes are wired to their two wheels drive about a dim floor under hanging bulbs, and the wiring alone makes each one's nature: wired straight a cart flees the light or creeps up and stops to gaze at it, wired crossed it charges the light or visits and wanders off, so a few wires make a crowd that rings the bulbs, hides in the corners and chases the carts that carry lights of their own.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Valentino Braitenberg, Vehicles: Experiments in Synthetic Psychology (1984), vehicles 2a, 2b, 3a and 3b; original, pattern round 610
// Round:   610
// ===============================
// @matrix 64x128
// @knobs Temper=-1..1, Carts=0..4, Beacons=-1..1, Drop=-1..1
//
// Knob 1: Temper. How the carts are wired. At -1 nearly every cart is wired straight and excited, so it turns away from light and runs from it into the dark corners; in the middle every wiring is in the crowd, the shy ones hiding, the fond ones stopped in a ring round each bulb, the curious ones going from pool to pool and the fierce ones racing through the bright middle; at 1 nearly every cart is wired crossed and charges the nearest light.
// Knob 2: Carts. How many carts are on the floor, from three to twenty-four. Turning it down lifts the last ones off the floor; turning it up puts them back where they were.
// Knob 3: Beacons. Lights of the carts' own. At -1 no cart carries a light and only the hanging bulbs light the floor; in the middle a third of the carts carry a coloured bulb that the others see and steer by; at 1 every cart carries one and the hanging bulbs are switched off, so the carts steer only by each other.
// Knob 4: Drop. How far the bulbs hang down from the ceiling. At -1 they hang high and light broad, soft pools that reach across the floor; at 1 they hang low over the tiles and throw small, hard, bright pools with dark floor between, and on their longer cords they swing slower.
//
// The floor is seen from straight above: square tiles in a dim blue room, three bare bulbs hanging on
// cords, each lighting a warm pool under it. A cart is a little shell on two wheels with a light-eye
// at each front corner. Each eye's reading drives a wheel. Wired straight, the left eye drives the
// left wheel; wired crossed, the right. Excited, more light means a faster wheel; inhibited, slower.
// Those two choices make Braitenberg's four natures: straight and excited runs away (2a), crossed and
// excited charges (2b), straight and inhibited turns toward the light and slows to a stop facing it
// (3a), crossed and inhibited slows near the light and turns away to find another (3b). Every cart
// has its own place on that line, and its shell is coloured by it: blue shy, rose fond, green curious,
// amber fierce. Its eyes glow with what they see. A cart that bumps a wall or another cart backs off
// and turns. Carts carrying a bulb light the floor round them in their colour, and every other cart
// sees that light as it sees the hanging bulbs.
//
// The bulbs hang from trolleys on the ceiling. Every few seconds a trolley rolls its bulb to a new
// place, the bulb swinging as it starts and stops, and the crowd breaks up and forms again round it:
// the fond ones follow, the shy ones scatter from its path. A draught sets the bulbs swinging too.
// Now and then a bulb blows instead of rolling, flickers out and comes back on at the new place, and
// every few minutes a fuse goes and the room is dark for some seconds but for the carts' own lights.
//
// The device twin, crossed-wires.h, draws the same frames: every number is an integer, the sine is a
// table from Bhaskara's approximation, the light falloff is a table built with an exact integer square
// root, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NC = 24; // cart slots
const NL = 3; // hanging bulbs
const COUNTS = [3, 6, 10, 16, 24];
const TN = 4096; // light table entries, by squared distance in quarter px²
const BR = 18; // a beacon's pool reaches this far, px
const CEIL = 64; // the ceiling's height over the floor, px

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

// floor(sqrt(n)) for n up to 2^31
function isqrt(n) {
  let y = Math.floor(Math.sqrt(n));
  while (y * y > n) y--;
  while ((y + 1) * (y + 1) <= n) y++;
  return y;
}

// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (A, v) => (v < 0 ? A[0] + tdiv((A[1] - A[0]) * (v + 256), 256) : A[1] + tdiv((A[2] - A[1]) * v, 256));
// a cart's nature between four anchors at -256, -85, 85 and 256
function pw4(A, t) {
  if (t < -85) return A[0] + tdiv((A[1] - A[0]) * (t + 256), 171);
  if (t < 85) return A[1] + tdiv((A[2] - A[1]) * (t + 85), 170);
  return A[2] + tdiv((A[3] - A[2]) * (t - 85), 171);
}

// the natures' wiring: how crossed (Q8), how excited (signed Q8) and the pace in the dark (Q8 px a tick)
const CROSS = [0, 0, 256, 256];
const SIGN = [256, -256, -256, 256];
const BASE = [14, 84, 84, 26];
// an inhibited wheel's slowest, at the brightest: the fond stop, the curious keep creeping
const FLOOR = [0, 0, 22, 0];
// their shells and their lights: shy, fond, curious, fierce
const SHELL = [
  [70, 150, 255],
  [255, 86, 150],
  [96, 232, 120],
  [255, 140, 40],
];

// the floor's albedo, Q8: tiles of 16 px with darker joints and a little tone of their own
const ALB = new Int32Array(W * H);
{
  let h = 0x9e3779b9 >>> 0;
  const hash = () => {
    h ^= h << 13;
    h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    return h;
  };
  const TT = new Int32Array(4 * 8);
  for (let k = 0; k < 32; k++) TT[k] = 196 + (hash() % 25) - 12;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let a = TT[(y >> 4) * 4 + (x >> 4)] + (hash() % 9) - 4;
      if ((x & 15) === 0 || (y & 15) === 0) a = 132;
      ALB[y * W + x] = a;
    }
}

// a beacon's light by squared distance: a bulb 5 px over the floor
const BT = new Int32Array(TN);
// a hanging bulb's glare seen from above, by squared distance in sixteenths of px²
const HALO = new Int32Array(577);
// one over the distance, Q16 of 1/px, by the same squared distance as the light tables
const RS = new Int32Array(TN);
{
  for (let i = 0; i < TN; i++) RS[i] = Math.floor(16777216 / isqrt((i * 4 + 2) << 16));
  const hb = 5;
  for (let i = 0; i < TN; i++) {
    const d2 = i * 4 + 2;
    const r = Math.floor((hb * hb * 4096) / (d2 + hb * hb));
    const q = (r * isqrt(r << 12)) >> 12;
    BT[i] = (q * 230) >> 12;
  }
  for (let i = 0; i <= 576; i++) HALO[i] = Math.floor((255 * 24) / (24 + i));
}

// a hanging bulb's light by squared distance, for the drop the knob gives: Lambert's falloff
function lampTable(s, k4) {
  const LT = s.LTB;
  const h = at3([34, 18, 8], k4);
  const pk = at3([150, 190, 300], k4);
  for (let i = 0; i < TN; i++) {
    const d2 = i * 4 + 2;
    const r = Math.floor((h * h * 4096) / (d2 + h * h));
    const q = (r * isqrt(r << 12)) >> 12;
    LT[i] = (q * pk) >> 12;
  }
  s.ltFor = k4;
}

function newState() {
  return {
    init: 0,
    rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    n: 0,
    X: new Int32Array(NC), Y: new Int32Array(NC), A: new Int32Array(NC),
    NU: new Int32Array(NC), RK: new Int32Array(NC),
    BK: new Int32Array(NC), BT: new Int32Array(NC),
    SA: new Int32Array(NC), SB: new Int32Array(NC),
    LX: new Int32Array(NL), LY: new Int32Array(NL), LP: new Int32Array(NL), LS: new Int32Array(NL), LC: new Int32Array(NL),
    TX: new Int32Array(NL), TY: new Int32Array(NL), UX: new Int32Array(NL), UY: new Int32Array(NL),
    SX: new Int32Array(NL), SY: new Int32Array(NL), VX: new Int32Array(NL), VY: new Int32Array(NL),
    gust: 0, bo: 0, bon: 0,
    LTB: new Int32Array(TN), ltFor: -9999,
    acc: 0,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => Math.floor(((rnd(s) >>> 16) * k) / 65536);

// a place for bulb l to go on the floor, away from where the other bulbs are going
function placeLamp(s, l) {
  let bx = 0, by = 0;
  for (let t = 0; t < 8; t++) {
    bx = (14 << 8) + rndi(s, 36 << 8);
    by = (18 << 8) + rndi(s, 92 << 8);
    let ok = 1;
    for (let m = 0; m < NL; m++) {
      if (m === l) continue;
      const dx = (bx - s.TX[m]) >> 4, dy = (by - s.TY[m]) >> 4;
      if (dx * dx + dy * dy < 36 * 36 * 256) ok = 0;
    }
    if (ok) break;
  }
  s.TX[l] = bx;
  s.TY[l] = by;
}

function seed(s) {
  for (let l = 0; l < NL; l++) {
    s.TX[l] = -(200 << 8);
    s.TY[l] = -(200 << 8);
  }
  for (let l = 0; l < NL; l++) {
    placeLamp(s, l);
    s.LX[l] = s.TX[l];
    s.LY[l] = s.TY[l];
    s.LP[l] = 256;
    s.LS[l] = 0;
    s.LC[l] = 120 + rndi(s, 900);
  }
  for (let i = 0; i < NC; i++) {
    s.X[i] = (5 << 8) + rndi(s, 54 << 8);
    s.Y[i] = (5 << 8) + rndi(s, 118 << 8);
    s.A[i] = rndi(s, 65536);
    s.NU[i] = rndi(s, 256);
    s.RK[i] = (i * 167 + 40) & 255;
  }
  s.gust = 300 + rndi(s, 600);
  s.bo = 9000 + rndi(s, 9000);
}

// what a cart's nature is: its place on the line from shy (-256) to fierce (256)
function temperOf(s, i) {
  const k = s.k1, ak = k < 0 ? -k : k;
  const sp = 512 - ((ak * 352) >> 8);
  let t = k + tdiv((s.NU[i] - 128) * sp, 256);
  t = t < -256 ? -256 : t > 256 ? 256 : t;
  // pulled toward the nearest of the four natures, so the crowd falls into kinds
  const a = t < -170 ? -256 : t < 0 ? -85 : t < 170 ? 85 : 256;
  return a + tdiv(t - a, 4);
}
const beaconOn = (s, i) => s.RK[i] < at3([0, 88, 257], s.k3);
const master = (s) => (s.k3 <= 0 ? 256 : 256 - s.k3);

// the light an eye at (ex, ey) Q8 facing (fx, fy) Q14 sees, before it saturates: an eye sees
// a light ahead of it fully and one behind it not at all
function sense(s, ex, ey, fx, fy, me) {
  const LT = s.LTB;
  let e = 0;
  for (let l = 0; l < NL; l++) {
    const p = s.LP[l];
    if (p === 0) continue;
    const dx = (s.LX[l] + s.SX[l] - ex) >> 4, dy = (s.LY[l] + s.SY[l] - ey) >> 4;
    let i = (dx * dx + dy * dy) >> 10;
    if (i >= TN) i = TN - 1;
    let c = (tdiv(dx * fx + dy * fy, 1024) * RS[i]) >> 16;
    c = c < -256 ? -256 : c > 256 ? 256 : c;
    e += (((LT[i] * p) >> 8) * (256 + c)) >> 9;
  }
  for (let j = 0; j < s.n; j++) {
    if (j === me || !beaconOn(s, j)) continue;
    const dx = (s.X[j] - ex) >> 4, dy = (s.Y[j] - ey) >> 4;
    let i = (dx * dx + dy * dy) >> 10;
    if (i >= TN) i = TN - 1;
    let c = (tdiv(dx * fx + dy * fy, 1024) * RS[i]) >> 16;
    c = c < -256 ? -256 : c > 256 ? 256 : c;
    e += (BT[i] * (256 + c)) >> 9;
  }
  return e;
}

// a wheel's pace for what its eye sends it: excited, faster with more light; inhibited, slower
function wheel(i, g, b, f) {
  let me = b + ((i * 140) >> 8);
  if (me > 120) me = 120;
  const mi = f + tdiv((b - f) * (256 - i), 256);
  return tdiv(me * (256 + g) + mi * (256 - g), 512);
}

function tick(s) {
  const mst = master(s);
  // the fuse: every few minutes the hanging bulbs go out for some seconds
  s.bo--;
  if (s.bo <= 0) {
    if (s.bon === 0) {
      s.bon = 1;
      s.bo = 300 + rndi(s, 240);
    } else {
      s.bon = 0;
      s.bo = 9000 + rndi(s, 9000);
    }
  }
  const fl = s.bo < 40 && rndi(s, 3) === 0 ? 1 : 0; // a flicker as it goes and comes
  // a draught now and then sets the bulbs swinging
  s.gust--;
  let gx = 0, gy = 0;
  if (s.gust <= 0) {
    const a = rndi(s, 65536), m = 40 + rndi(s, 90);
    gx = tdiv(cosQ(a) * m, 16384);
    gy = tdiv(sinQ(a) * m, 16384);
    s.gust = 240 + rndi(s, 900);
  }
  const h = at3([34, 18, 8], s.k4);
  for (let l = 0; l < NL; l++) {
    // the bulb's own life: it rests a few seconds, then its trolley rolls it to a new place,
    // or now and then it blows instead and comes back on there
    // 0 resting, 2 blowing, 3 dark while it is moved, 4 coming back on, 5 rolling
    s.LC[l]--;
    const st0 = s.LS[l];
    if (st0 === 5) {
      const dx = s.TX[l] - s.LX[l], dy = s.TY[l] - s.LY[l];
      let wx = tdiv(dx, 40), wy = tdiv(dy, 40);
      const aw = Math.max(wx < 0 ? -wx : wx, wy < 0 ? -wy : wy);
      if (aw > 28) {
        wx = tdiv(wx * 28, aw);
        wy = tdiv(wy * 28, aw);
      }
      let ax = wx - s.UX[l], ay = wy - s.UY[l];
      ax = ax < -2 ? -2 : ax > 2 ? 2 : ax;
      ay = ay < -2 ? -2 : ay > 2 ? 2 : ay;
      s.UX[l] += ax;
      s.UY[l] += ay;
      s.LX[l] += s.UX[l];
      s.LY[l] += s.UY[l];
      // the bulb lags its trolley as it starts and stops, and swings
      s.VX[l] -= ax * 3;
      s.VY[l] -= ay * 3;
      const ux = s.UX[l] < 0 ? -s.UX[l] : s.UX[l], uy = s.UY[l] < 0 ? -s.UY[l] : s.UY[l];
      if (dx < 128 && dx > -128 && dy < 128 && dy > -128 && ux <= 2 && uy <= 2) {
        s.LS[l] = 0;
        s.UX[l] = 0;
        s.UY[l] = 0;
        s.LC[l] = 240 + rndi(s, 900);
      }
    } else if (s.LC[l] <= 0) {
      if (st0 === 0) {
        placeLamp(s, l);
        if (rndi(s, 5) === 0) {
          s.LS[l] = 2;
          s.LC[l] = 120;
        } else s.LS[l] = 5;
      } else if (st0 === 2) {
        s.LS[l] = 3;
        s.LX[l] = s.TX[l];
        s.LY[l] = s.TY[l];
        s.SX[l] = 0;
        s.SY[l] = 0;
        s.VX[l] = 0;
        s.VY[l] = 0;
        s.LC[l] = 90 + rndi(s, 120);
      } else if (st0 === 3) {
        s.LS[l] = 4;
        s.LC[l] = 60;
      } else {
        s.LS[l] = 0;
        s.LC[l] = 240 + rndi(s, 900);
      }
    }
    const st = s.LS[l];
    let p = 256;
    if (st === 2) p = rndi(s, 3) === 0 ? 0 : Math.floor((s.LC[l] * 256) / 120);
    else if (st === 3) p = 0;
    else if (st === 4) p = 256 - Math.floor((s.LC[l] * 256) / 60);
    if (s.bon && s.bo > 40) p = 0;
    else if (fl) p = 0;
    s.LP[l] = (p * mst) >> 8;
    // the swing: a pendulum on a cord as long as the ceiling is over the bulb
    const cord = CEIL - h + l * 6;
    const ks = Math.floor((480 * 40) / cord);
    s.VX[l] += gx - tdiv(s.SX[l] * ks, 65536) - tdiv(s.VX[l], 400);
    s.VY[l] += gy - tdiv(s.SY[l] * ks, 65536) - tdiv(s.VY[l], 400);
    s.SX[l] += tdiv(s.VX[l], 16);
    s.SY[l] += tdiv(s.VY[l], 16);
  }
  // the carts
  const n = s.n;
  for (let i = 0; i < n; i++) {
    const a = s.A[i];
    const ca = cosQ(a), sa = sinQ(a);
    // the eyes: 3 px ahead, 2 px to either side, each looking half a right angle out
    const fx = tdiv(ca * 768, 16384), fy = tdiv(sa * 768, 16384);
    const lx = tdiv(-sa * 512, 16384), ly = tdiv(ca * 512, 16384);
    let ea = sense(s, s.X[i] + fx + lx, s.Y[i] + fy + ly, cosQ(a + 8192), sinQ(a + 8192), i);
    let eb = sense(s, s.X[i] + fx - lx, s.Y[i] + fy - ly, cosQ(a - 8192), sinQ(a - 8192), i);
    ea = Math.floor((ea * 256) / (ea + 36));
    eb = Math.floor((eb * 256) / (eb + 36));
    s.SA[i] = ea;
    s.SB[i] = eb;
    let v, w;
    if (s.BK[i] > 0) {
      s.BK[i]--;
      v = -40;
      w = s.BT[i];
    } else {
      const t = temperOf(s, i);
      const c = pw4(CROSS, t), g = pw4(SIGN, t), b = pw4(BASE, t), f = pw4(FLOOR, t);
      const ia = ((256 - c) * ea + c * eb) >> 8, ib = ((256 - c) * eb + c * ea) >> 8;
      const ma = wheel(ia, g, b, f), mb = wheel(ib, g, b, f);
      v = (ma + mb) >> 1;
      w = (mb - ma) * 10 + rndi(s, 97) - 48;
    }
    s.A[i] = (a + w) & 65535;
    let x = s.X[i] + tdiv(cosQ(s.A[i]) * v, 16384);
    let y = s.Y[i] + tdiv(sinQ(s.A[i]) * v, 16384);
    let hit = 0;
    if (x < 3 << 8) { x = 3 << 8; hit = 1; }
    if (x > 61 << 8) { x = 61 << 8; hit = 1; }
    if (y < 3 << 8) { y = 3 << 8; hit = 1; }
    if (y > 125 << 8) { y = 125 << 8; hit = 1; }
    s.X[i] = x;
    s.Y[i] = y;
    if (hit && s.BK[i] === 0) {
      s.BK[i] = 14 + rndi(s, 16);
      s.BT[i] = (rndi(s, 2) ? 1 : -1) * (500 + rndi(s, 700));
    }
  }
  // carts press each other apart, and a cart pushed from the front backs off
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const dx = s.X[j] - s.X[i], dy = s.Y[j] - s.Y[i];
      const qx = dx >> 4, qy = dy >> 4;
      const d2 = qx * qx + qy * qy;
      if (d2 >= 9216) continue;
      const f = Math.floor(((9216 - d2) * 64) / 9216);
      const px = tdiv(dx * f, 256), py = tdiv(dy * f, 256);
      s.X[i] -= px;
      s.Y[i] -= py;
      s.X[j] += px;
      s.Y[j] += py;
      if (d2 < 4096) {
        if (s.BK[i] === 0 && tdiv(dx * cosQ(s.A[i]) + dy * sinQ(s.A[i]), 16384) > 0) {
          s.BK[i] = 10 + rndi(s, 12);
          s.BT[i] = (rndi(s, 2) ? 1 : -1) * (400 + rndi(s, 600));
        }
        if (s.BK[j] === 0 && tdiv(-dx * cosQ(s.A[j]) - dy * sinQ(s.A[j]), 16384) > 0) {
          s.BK[j] = 10 + rndi(s, 12);
          s.BT[j] = (rndi(s, 2) ? 1 : -1) * (400 + rndi(s, 600));
        }
      }
    }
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
  if (s.ltFor !== s.k4) lampTable(s, s.k4);
  let ci = (s.k2 + 128) >> 8;
  ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
  s.n = COUNTS[ci];
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    seed(s);
    // the carts have been about the floor a while when the panel opens
    for (let t = 0; t < 1200; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the frame: first the light on the floor by colour, then the floor and what stands on it
const FR = new Int32Array(W * H), FG = new Int32Array(W * H), FB = new Int32Array(W * H);
const DX2 = new Int32Array(W);
const TC = new Int32Array(NC); // each cart's nature this frame
const CR = new Int32Array(NC), CG = new Int32Array(NC), CB = new Int32Array(NC); // the light where it stands
const AMB = [34, 40, 58];
const WARM = [255, 194, 126];

// an emissive point at Q8 (x, y), split over the four LEDs round it
function splat(x, y, c, cr, cg, cb) {
  const px = x - 128, py = y - 128;
  const x0 = px >> 8, y0 = py >> 8, fx = px & 255, fy = py & 255;
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const o = yy * W + xx;
    const wx = k & 1 ? fx : 256 - fx, wy = k >> 1 ? fy : 256 - fy;
    const wgt = (((wx * wy) >> 8) * c) >> 8;
    FR[o] += (cr * wgt) >> 8;
    FG[o] += (cg * wgt) >> 8;
    FB[o] += (cb * wgt) >> 8;
  }
}

export function draw(display, params) {
  const s = params.st;
  const LT = s.LTB;
  // the room's own dim light
  FR.fill(AMB[0]);
  FG.fill(AMB[1]);
  FB.fill(AMB[2]);
  // the hanging bulbs' pools
  for (let l = 0; l < NL; l++) {
    const p = s.LP[l];
    if (p === 0) continue;
    const bx = s.LX[l] + s.SX[l], by = s.LY[l] + s.SY[l];
    for (let x = 0; x < W; x++) {
      const q = ((x << 8) + 128 - bx) >> 4;
      DX2[x] = q * q;
    }
    const cr = (WARM[0] * p) >> 8, cg = (WARM[1] * p) >> 8, cb = (WARM[2] * p) >> 8;
    for (let y = 0; y < H; y++) {
      const q = ((y << 8) + 128 - by) >> 4;
      const dy2 = q * q;
      const o0 = y * W;
      for (let x = 0; x < W; x++) {
        let i = (DX2[x] + dy2) >> 10;
        if (i >= TN) i = TN - 1;
        const e = LT[i];
        FR[o0 + x] += (e * cr) >> 8;
        FG[o0 + x] += (e * cg) >> 8;
        FB[o0 + x] += (e * cb) >> 8;
      }
    }
  }
  // the beacons' pools, each in its own colour
  const n = s.n;
  for (let i = 0; i < n; i++) TC[i] = temperOf(s, i);
  for (let i = 0; i < n; i++) {
    if (!beaconOn(s, i)) continue;
    const t = TC[i];
    const cr = pw4([SHELL[0][0], SHELL[1][0], SHELL[2][0], SHELL[3][0]], t);
    const cg = pw4([SHELL[0][1], SHELL[1][1], SHELL[2][1], SHELL[3][1]], t);
    const cb = pw4([SHELL[0][2], SHELL[1][2], SHELL[2][2], SHELL[3][2]], t);
    const cx = s.X[i] >> 8, cy = s.Y[i] >> 8;
    for (let y = cy - BR; y <= cy + BR; y++) {
      if (y < 0 || y >= H) continue;
      const q = ((y << 8) + 128 - s.Y[i]) >> 4;
      const dy2 = q * q;
      for (let x = cx - BR; x <= cx + BR; x++) {
        if (x < 0 || x >= W) continue;
        const r = ((x << 8) + 128 - s.X[i]) >> 4;
        let k = (r * r + dy2) >> 10;
        if (k >= TN) k = TN - 1;
        const e = BT[k];
        const o = y * W + x;
        FR[o] += (e * cr) >> 8;
        FG[o] += (e * cg) >> 8;
        FB[o] += (e * cb) >> 8;
      }
    }
  }
  // the light where each cart stands, which lights its shell
  for (let i = 0; i < n; i++) {
    const co = (s.Y[i] >> 8) * W + (s.X[i] >> 8);
    CR[i] = FR[co] + 40;
    CG[i] = FG[co] + 40;
    CB[i] = FB[co] + 40;
  }
  // the floor: its albedo under that light
  for (let o = 0; o < W * H; o++) {
    const a = ALB[o];
    FR[o] = (FR[o] * a) >> 8;
    FG[o] = (FG[o] * a) >> 8;
    FB[o] = (FB[o] * a) >> 8;
  }
  // the carts
  for (let i = 0; i < n; i++) {
    const t = TC[i];
    const ca = cosQ(s.A[i]), sa = sinQ(s.A[i]);
    const cx = s.X[i], cy = s.Y[i];
    const lr = CR[i], lg = CG[i], lb = CB[i];
    const shr = pw4([SHELL[0][0], SHELL[1][0], SHELL[2][0], SHELL[3][0]], t);
    const shg = pw4([SHELL[0][1], SHELL[1][1], SHELL[2][1], SHELL[3][1]], t);
    const shb = pw4([SHELL[0][2], SHELL[1][2], SHELL[2][2], SHELL[3][2]], t);
    // its shadow on the floor, thrown away from the brightest bulb over it
    let best = 0, sx = 0, sy = 0;
    for (let l = 0; l < NL; l++) {
      if (s.LP[l] === 0) continue;
      const dx = cx - s.LX[l] - s.SX[l], dy = cy - s.LY[l] - s.SY[l];
      const qx = dx >> 4, qy = dy >> 4;
      let k = (qx * qx + qy * qy) >> 10;
      if (k >= TN) k = TN - 1;
      const e = (LT[k] * s.LP[l]) >> 8;
      if (e > best) {
        best = e;
        const hh = at3([34, 18, 8], s.k4);
        sx = tdiv(dx * 2, hh);
        sy = tdiv(dy * 2, hh);
      }
    }
    const sl = sx * sx + sy * sy;
    if (sl > 1024 * 1024) {
      const m = isqrt(sl);
      sx = tdiv(sx * 1024, m);
      sy = tdiv(sy * 1024, m);
    }
    const sk = best > 200 ? 200 : best;
    const x0 = (cx >> 8) - 6, x1 = (cx >> 8) + 6, y0 = (cy >> 8) - 6, y1 = (cy >> 8) + 6;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const o = y * W + x;
        const dx = (x << 8) + 128 - cx, dy = (y << 8) + 128 - cy;
        // the shadow: the same footprint, shifted
        {
          const ux = dx - sx, uy = dy - sy;
          const ax = tdiv(ux * ca + uy * sa, 16384), ay = tdiv(uy * ca - ux * sa, 16384);
          const ex = (ax < 0 ? -ax : ax) - 640, ey = (ay < 0 ? -ay : ay) - 384;
          if (ex < 256 && ey < 256 && (ex < 0 || ey < 0 || ex * ex + ey * ey < 65536)) {
            const f = 256 - ((sk * 150) >> 8);
            FR[o] = (FR[o] * f) >> 8;
            FG[o] = (FG[o] * f) >> 8;
            FB[o] = (FB[o] * f) >> 8;
          }
        }
        const ax = tdiv(dx * ca + dy * sa, 16384), ay = tdiv(dy * ca - dx * sa, 16384);
        const bx = ax < 0 ? -ax : ax, by = ay < 0 ? -ay : ay;
        const ex = bx - 640, ey = by - 384;
        if (ex >= 256 || ey >= 256) continue;
        if (ex >= 0 && ey >= 0 && ex * ex + ey * ey >= 65536) continue;
        let r, g, b;
        if (by > 320 && bx < 420) {
          // a wheel
          r = 26; g = 26; b = 30;
        } else {
          // the shell, lit by the floor's light where it stands, a little brighter toward the middle
          const lift = 220 + ((by < 256 && bx < 420) ? 50 : 0);
          r = (((shr * lr) >> 8) * lift) >> 8;
          g = (((shg * lg) >> 8) * lift) >> 8;
          b = (((shb * lb) >> 8) * lift) >> 8;
        }
        FR[o] = r;
        FG[o] = g;
        FB[o] = b;
      }
    }
    // the eyes glow with what they see
    for (let e = 0; e < 2; e++) {
      const lat = e === 0 ? 384 : -384;
      const ex = cx + tdiv(ca * 640 - sa * lat, 16384), ey = cy + tdiv(sa * 640 + ca * lat, 16384);
      const sv = e === 0 ? s.SA[i] : s.SB[i];
      splat(ex, ey, 70 + ((sv * 185) >> 8), 255, 236, 190);
    }
    // a beacon: a coloured bulb on its back
    if (beaconOn(s, i)) {
      const bx = cx - tdiv(ca * 128, 16384), by = cy - tdiv(sa * 128, 16384);
      splat(bx, by, 255, 255, 255, 255);
      splat(bx - 160, by, 160, shr, shg, shb);
      splat(bx + 160, by, 160, shr, shg, shb);
      splat(bx, by - 160, 160, shr, shg, shb);
      splat(bx, by + 160, 160, shr, shg, shb);
    }
  }
  // the hanging bulbs, between the eye and the floor
  for (let l = 0; l < NL; l++) {
    const p = s.LP[l];
    const bx = s.LX[l] + s.SX[l], by = s.LY[l] + s.SY[l];
    const cx = bx >> 8, cy = by >> 8;
    for (let y = cy - 6; y <= cy + 6; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - 6; x <= cx + 6; x++) {
        if (x < 0 || x >= W) continue;
        const qx = ((x << 8) + 128 - bx) >> 6, qy = ((y << 8) + 128 - by) >> 6;
        const k = qx * qx + qy * qy;
        if (k > 576) continue;
        const o = y * W + x;
        // a dark bulb is a pale glass ball; a lit one a white-hot glare
        const v = (HALO[k] * p) >> 8;
        const dark = k < 24 ? 60 : 0;
        FR[o] += ((v * 255) >> 8) + dark;
        FG[o] += ((v * 236) >> 8) + dark;
        FB[o] += ((v * 200) >> 8) + dark;
      }
    }
  }
  for (let o = 0; o < W * H; o++) {
    const r = FR[o], g = FG[o], b = FB[o];
    display.setPixel(o & 63, o >> 6, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
  }
}
