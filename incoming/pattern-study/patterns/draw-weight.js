// ===== Patternflow pattern =====
// Title:   Draw Weight
// Family:  curling
// Idea:    Frost lies on a curling sheet, and each stone slid up it wipes a dark track through the white that bends toward the side the stone turns, more as it slows, while the sweepers scrub a wider lane ahead of a light one; the frost heals over a minute, so the last end or two stay drawn on the ice as paths that run into the house and stop where the stones stopped.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the curl of a curling stone, which turns a few times on its way down the ice and drifts toward the side it turns, most of all as it slows, and the frost a damp rink lays on the sheet, through which the stones and the brooms leave dark paths; original, pattern round 615
// Round:   615
// ===============================
// @matrix 64x128
// @knobs Weight=-1..1, Stones=0..4, Curl=-1..1, Sweep=-1..1
//
// Knob 1: Weight. How the two rinks play. At -1 every stone is thrown at draw weight: guards
// stack in front of the house and stones come round them and freeze to one another, so the house
// fills; in the middle a mix; at 1 they throw takeout weight at anything of the other colour, and
// stones crack together and fly out over the back line and into the side boards.
// Knob 2: Stones. How many stones each rink throws in an end: two at 0, five in the middle, eight
// at 4, as in a game.
// Knob 3: Curl. The ice, and the frost on it, since frost makes ice straight. At -1 the sheet is
// white with frost and straight, a stone runs nearly where it is aimed and leaves a sharp dark line;
// at 1 the frost is nearly gone, the ice is keen and swingy, a draw starts far out to the side and
// bends into the house, and the painted rings show through.
// Knob 4: Sweep. At -1 nobody sweeps, and a stone stops wherever its weight leaves it and draws
// only its own narrow track; in the middle the sweepers scrub in front of a stone that is light,
// and their lane through the frost is twice as wide as the track; at 1 they sweep hard and wide,
// and the thrower plays light, counting on them.
//
// The panel is the house end of one sheet seen from above: the 12, 8 and 4 foot rings round the
// button, the tee line, the centre line and the back line, the hog line at the foot and the side
// boards. Stones come up from below already turning. Each one is planned: the rink picks a draw,
// a guard, a freeze or a hit, the skip puts a broom down on the line, and the stone is aimed at it
// with a little error in weight and line. On its way the sweepers brush when the stone will stop
// short of where it was meant to go. Stones knock one another as discs that lose a little to the
// knock. A stone that touches a side board or runs past the back line is out and lifted away. When
// both rinks have thrown, the stones of the side with the stone nearest the button that lie
// nearer than any of the other side's glow in their colour; then the house is cleared toward the
// hack behind it and the next end begins, the side that scored throwing first.
//
// Frost lies over all of it. A moving stone's running band wipes a track three LEDs wide through
// the frost, the brooms a lane ahead of it, and a stone pushed off at the end of an end a line of
// its own. The frost grows back one LED in four every fifth tick, a sixty-fourth of the way each
// time, so a path fades over a minute or so. Where it has formed it lies as crystals; where it is
// still forming it is thinner, so healed ice looks grainy.
//
// Every number is an integer: positions are 1/65536 of an LED, the ice runs at 30 ticks a
// second, the square root is a digit-by-digit integer one and the random generator a xorshift
// seeded from two 32-bit draws. The device twin, draw-weight.h, draws the same frames.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 4500; // ticks played before the panel opens: two and a half minutes
const Q = 65536; // one LED
const NS = 16; // stones in an end at most
const D = NS; // the slot the planner slides its trial stones in
const RS = 3; // a stone's radius, LEDs
const RQ = RS * Q;
const HX = 32, HY = 40; // the button
const RH = 23; // the 12 foot ring's radius, LEDs
const BACK = 17; // the back line's row
const HOG = 120; // the hog line's first row
const SL = 2, SR = 62; // the ice between the side boards
const Y0 = 132 * Q; // where a stone comes onto the panel
const S1 = 2000; // the speed (Q12 LEDs a tick) below which a stone curls hardest
const AF = 385; // the ice's friction, Q16 LEDs a tick a tick

// stone states
const FREE = -1, REST = 0, MOVE = 1, OUT = 2, FADE = 3, LIFT = 4;
// phases of an end
const GAP = 0, RUN = 1, SCORE = 2, CLEAR = 3;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Weight
const A_PH = [12, 90, 218]; // the chance of a hit when there is something to hit, of 256
const A_PG = [170, 90, 30]; // the chance of a guard among an end's first four stones, of 256
const A_BY = [60, 160, 420]; // how far past its target a hit would run, LEDs
// Curl
const A_CB = [30, 200, 330]; // how hard a slow stone curls, Q16 LEDs a tick a tick
// Sweep
const A_SW = [0, 72, 124]; // how much a brushed stone's friction drops, of 256
const A_LB = [0, 14, 34]; // how much short the thrower plays, counting on the brooms, of 512
const A_LR = [800, 1400, 1800]; // how wide the brooms scrub, Q8 LEDs from the lane's middle
// Curl: frost makes the ice straight, so the straight ice is the frosty one
const A_FT = [255, 190, 40]; // the frost the air lays on the sheet, of 256

const ICE = [30, 38, 56]; // keen ice
const FROST = [222, 230, 242];
const BLUE = [38, 86, 184];
const RED = [190, 36, 44];
const LINE = [96, 102, 112];
const HOGC = [150, 34, 40];
const BOARD = [44, 38, 36];
const TEAM = [
  [214, 40, 36],
  [236, 186, 24],
];
const CAP = [
  [255, 120, 104],
  [255, 236, 128],
];
// the heads of each rink's brooms
const BRM = [
  [176, 30, 28],
  [206, 150, 14],
];

// sine, Q14, 1024 steps a turn: Bhaskara I's approximation, in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  const v = Math.floor((65536 * p) / (327680 - p));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
const COS = (a) => SIN[(a + 256) & 1023];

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

// a fixed generator for the ice's texture, the same as the device's
let trs = 0x2545f491;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}

// how much of an LED a disc covers, from the LED centre's squared distance (Q8 squared) to its edge
function cover(d2, r8) {
  const lo = (r8 - 128) * (r8 - 128), hi = (r8 + 128) * (r8 + 128);
  if (d2 <= lo) return 256;
  if (d2 >= hi) return 0;
  return tdiv((hi - d2) * 256, hi - lo);
}

// the ice as painted: rings, lines, boards, a faint pebble and the light along the sheet
const BASE = new Uint8Array(N * 3);
const NZ = new Uint8Array(N); // where frost forms first, and when each LED's frost grows
{
  trs = 0x2545f491;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      if (x < SL || x >= SR) {
        const e = x === SL - 1 || x === SR ? 18 : 0;
        for (let c = 0; c < 3; c++) BASE[o + c] = BOARD[c] + e;
        trnd();
        continue;
      }
      const dx = x * 256 + 128 - HX * 256, dy = y * 256 + 128 - HY * 256;
      const d2 = dx * dx + dy * dy;
      const c12 = cover(d2, RH * 256), c8r = cover(d2, 3929), c4 = cover(d2, 1971), cb = cover(d2, 486);
      // the light: brightest over the house, falling off toward the boards and the hog line
      const ex = x < 32 ? x - SL : SR - 1 - x;
      let lt = 256 - (ex < 8 ? (8 - ex) * 3 : 0) - (y > 60 ? (y - 60) >> 2 : 0);
      const pb = (trnd() & 7) - 3;
      for (let c = 0; c < 3; c++) {
        let v = ICE[c];
        v += ((BLUE[c] - v) * (c12 - c8r)) >> 8;
        v += ((RED[c] - v) * (c4 - cb)) >> 8;
        v = ((v * lt) >> 8) + pb;
        BASE[o + c] = c8(v);
      }
      // lines a little darker: tee and centre (two rows each, they sit between LEDs), back, hog
      let ln = 0;
      if (y === HY - 1 || y === HY) ln = 110;
      if (x === HX - 1 || x === HX) ln = y >= BACK && y < HOG + 2 ? 110 : ln;
      if (y === BACK) ln = 180;
      if (ln)
        for (let c = 0; c < 3; c++) BASE[o + c] = BASE[o + c] + (((LINE[c] - BASE[o + c]) * ln) >> 8);
      if (y === HOG || y === HOG + 1) for (let c = 0; c < 3; c++) BASE[o + c] = HOGC[c];
    }
  for (let i = 0; i < N; i++) NZ[i] = trnd() & 255;
}

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    ph: GAP, pt: 30, thrown: 0, npt: 5, hammer: 1, first: 0,
    af: AF, cb: 200, sw: 72, lr: 1400,
    // the next shot: kind, line, weight, turn, target
    nk: 0, nx: 0, nv: 0, nt: 1, ntx: 0, nty: 0, mk: 0,
    FR: new Uint8Array(N), // the frost on the sheet
    FB: new Int32Array(N * 3),
    ST: new Int32Array(NS + 1).fill(FREE),
    X: new Int32Array(NS + 1), Y: new Int32Array(NS + 1),
    VX: new Int32Array(NS + 1), VY: new Int32Array(NS + 1),
    TN: new Int32Array(NS + 1), CU: new Int32Array(NS + 1),
    AN: new Int32Array(NS + 1), TM: new Int32Array(NS + 1),
    TY: new Int32Array(NS + 1), // the row a thrown stone is meant to stop at, Q16, or -1
    BR: new Int32Array(NS + 1), // ticks the brooms stay down
    EB: new Int32Array(NS + 1), // how far the sweepers overrate a stone's weight as it sets off, of 256
    FD: new Int32Array(NS + 1), // a fading or lifted stone's count
    CT: new Int32Array(NS + 1), // 1 for a stone that counts this end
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

// one tick of a sliding stone: friction along its path, curl across it, sweeping easing both
function step(s, i, swp) {
  let vx = s.VX[i], vy = s.VY[i];
  const ux = vx >> 4, uy = vy >> 4;
  const sp = isqrt(ux * ux + uy * uy);
  const a = (s.af * (256 - swp)) >> 8;
  if (sp === 0 || sp * 16 <= a) {
    s.VX[i] = 0;
    s.VY[i] = 0;
    return 0;
  }
  const fx = tdiv(a * ux, sp), fy = tdiv(a * uy, sp);
  let c = tdiv(s.cb * S1, sp + S1);
  c = (c * s.CU[i]) >> 8;
  c = (c * (256 - ((swp * 3) >> 2))) >> 8;
  const t = s.TN[i];
  vx = vx - fx + t * tdiv(-uy * c, sp);
  vy = vy - fy + t * tdiv(ux * c, sp);
  s.VX[i] = vx;
  s.VY[i] = vy;
  s.X[i] += vx;
  s.Y[i] += vy;
  s.AN[i] = (s.AN[i] + t * ((sp * 3) >> 6)) & 0xffff;
  return 1;
}

// slide a trial stone straight up at v0 with this turn; where it stops, and its x when it passes row ty
function trial(s, v0, turn, ty) {
  s.X[D] = 0;
  s.Y[D] = Y0;
  s.VX[D] = 0;
  s.VY[D] = -v0;
  s.TN[D] = turn;
  s.CU[D] = 256;
  let xat = 0, crossed = 0;
  for (let n = 0; n < 1500; n++) {
    if (!step(s, D, 0)) break;
    if (!crossed && s.Y[D] <= ty) {
      crossed = 1;
      xat = s.X[D];
    }
  }
  s.tx = s.X[D];
  s.ty = s.Y[D];
  s.txat = crossed ? xat : s.X[D];
}

// the weight that stops a stone at row ty
function weightFor(s, turn, ty) {
  let lo = 16000, hi = 240000;
  for (let k = 0; k < 13; k++) {
    const m = (lo + hi) >> 1;
    trial(s, m, turn, ty);
    if (s.ty > ty) lo = m;
    else hi = m;
  }
  return (lo + hi) >> 1;
}

const dist2 = (s, i) => {
  const dx = (s.X[i] >> 8) - HX * 256, dy = (s.Y[i] >> 8) - HY * 256;
  return dx * dx + dy * dy;
};
const HOUSE2 = (RH + RS) * 256 * ((RH + RS) * 256);

// the rink whose turn it is picks a shot, and the skip's broom goes down on its line
function plan(s) {
  const team = (s.thrown & 1) === 0 ? s.first : 1 - s.first;
  s.nteam = team;
  let ob = -1, obd = 0, og = -1;
  for (let i = 0; i < NS; i++) {
    if (s.ST[i] !== REST || s.TM[i] === team) continue;
    const d2 = dist2(s, i);
    if (d2 < HOUSE2) {
      if (ob < 0 || d2 < obd) {
        ob = i;
        obd = d2;
      }
    } else if (s.Y[i] > (HY + RH) * Q && Math.abs(s.X[i] - HX * Q) < 14 * Q) og = i;
  }
  let gd = -1; // any guard, either colour, for a come-around
  for (let i = 0; i < NS; i++)
    if (s.ST[i] === REST && s.Y[i] > (HY + RH) * Q && Math.abs(s.X[i] - HX * Q) < 12 * Q) gd = i;
  const ph = at3(A_PH, s.k1), pg = at3(A_PG, s.k1);
  const turn = rnd(s) & 1 ? 1 : -1;
  let kind = 0, tx = 0, ty = 0;
  if (ob >= 0 && rndi(s, 256) < ph) {
    kind = 2;
    tx = s.X[ob] + (rndi(s, 9) - 4) * (RQ >> 2);
    ty = s.Y[ob];
  } else if (og >= 0 && rndi(s, 256) < ph >> 1) {
    kind = 2;
    tx = s.X[og] + (rndi(s, 9) - 4) * (RQ >> 2);
    ty = s.Y[og];
  } else if (s.thrown < 4 && rndi(s, 256) < pg) {
    // a guard: in the middle, or off to a corner
    kind = 1;
    const cn = rndi(s, 3);
    tx = (cn === 0 ? HX - 6 + rndi(s, 13) : cn === 1 ? HX - 22 + rndi(s, 10) : HX + 12 + rndi(s, 10)) * Q;
    ty = (HY + RH + 9 + rndi(s, 30)) * Q;
  } else if (ob >= 0 && rndi(s, 256) < 70) {
    kind = 3;
    tx = s.X[ob] + (rndi(s, 3) - 1) * (Q >> 1);
    ty = s.Y[ob] + 2 * RQ + (Q >> 2);
  } else if (gd >= 0 && rndi(s, 256) < 120) {
    kind = 0;
    tx = s.X[gd] + (rndi(s, 5) - 2) * Q;
    ty = (HY - 4 + rndi(s, 9)) * Q;
  } else {
    kind = 0;
    tx = (HX - 20 + rndi(s, 21) + rndi(s, 21)) * Q;
    ty = (HY - 14 + rndi(s, 15) + rndi(s, 15)) * Q;
  }
  let v0;
  if (kind === 2) {
    v0 = weightFor(s, turn, ty - at3(A_BY, s.k1) * Q);
    trial(s, v0, turn, ty);
    s.nx = tx - s.txat;
  } else {
    v0 = weightFor(s, turn, ty);
    trial(s, v0, turn, ty);
    s.nx = tx - s.tx;
    v0 -= (v0 * at3(A_LB, s.k4)) >> 9;
  }
  // the thrower's error, in weight and in line
  v0 += (v0 * (rndi(s, 13) - 6)) >> 9;
  s.nx += (rndi(s, 5) - 2) * (Q >> 2);
  const lo = (SL + RS) * Q + (Q >> 1), hi = (SR - RS) * Q - (Q >> 1);
  s.nx = s.nx < lo ? lo : s.nx > hi ? hi : s.nx;
  s.nk = kind;
  s.nv = v0;
  s.nt = turn;
  s.ntx = tx;
  s.nty = ty;
  s.mk = 1; // the skip's broom is down
}

function release(s) {
  let i = 0;
  while (i < NS && s.ST[i] !== FREE) i++;
  if (i >= NS) return;
  s.ST[i] = MOVE;
  s.X[i] = s.nx;
  s.Y[i] = Y0;
  s.VX[i] = 0;
  s.VY[i] = -s.nv;
  s.TN[i] = s.nt;
  s.CU[i] = 256;
  s.AN[i] = rnd(s) & 0xffff;
  s.TM[i] = s.nteam;
  s.TY[i] = s.nk === 2 ? -1 : s.nty;
  s.BR[i] = 0;
  s.EB[i] = 40 + rndi(s, 160);
  s.FD[i] = 0;
  s.CT[i] = 0;
  s.thrown++;
}

// the stones of the side holding the stone nearest the button that lie nearer than any of the other side's
function score(s) {
  let best = -1, bd = 0;
  for (let i = 0; i < NS; i++) {
    s.CT[i] = 0;
    if (s.ST[i] !== REST) continue;
    const d2 = dist2(s, i);
    if (d2 < HOUSE2 && (best < 0 || d2 < bd)) {
      best = i;
      bd = d2;
    }
  }
  if (best < 0) return -1;
  const team = s.TM[best];
  let od = HOUSE2;
  for (let i = 0; i < NS; i++) if (s.ST[i] === REST && s.TM[i] !== team) od = Math.min(od, dist2(s, i));
  for (let i = 0; i < NS; i++) if (s.ST[i] === REST && s.TM[i] === team && dist2(s, i) < od) s.CT[i] = 1;
  return team;
}

// wipe the frost along a stone's step, in a disc of radius r8 (Q8) set off by (dx, dy) (Q16), keeping keep of 256
function wipe(s, x0, y0, x1, y1, dx0, dy0, r8, keep) {
  const ax = x1 - x0 < 0 ? x0 - x1 : x1 - x0, ay = y1 - y0 < 0 ? y0 - y1 : y1 - y0;
  const n = 1 + ((ax > ay ? ax : ay) >> 16);
  const rr = r8 * r8, e = (r8 >> 8) + 1, FR = s.FR;
  for (let k = 1; k <= n; k++) {
    const cx = (x0 + dx0 + tdiv((x1 - x0) * k, n)) >> 8, cy = (y0 + dy0 + tdiv((y1 - y0) * k, n)) >> 8;
    const bx = cx >> 8, by = cy >> 8;
    for (let y = by - e; y <= by + e; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = bx - e; x <= bx + e; x++) {
        if (x < SL || x >= SR) continue;
        const dx = x * 256 + 128 - cx, dd = y * 256 + 128 - cy;
        if (dx * dx + dd * dd >= rr) continue;
        const p = y * W + x;
        FR[p] = (FR[p] * keep) >> 8;
      }
    }
  }
}

function collide(s) {
  const L2 = 2 * RS * 256;
  for (let i = 0; i < NS; i++) {
    const si = s.ST[i];
    if (si !== REST && si !== MOVE && si !== OUT) continue;
    for (let j = i + 1; j < NS; j++) {
      const sj = s.ST[j];
      if (sj !== REST && sj !== MOVE && sj !== OUT) continue;
      if (si === REST && sj === REST) continue;
      const dx = s.X[j] - s.X[i], dy = s.Y[j] - s.Y[i];
      if (dx >= 2 * RQ || dx <= -2 * RQ || dy >= 2 * RQ || dy <= -2 * RQ) continue;
      const ex = dx >> 8, ey = dy >> 8;
      const e2 = ex * ex + ey * ey;
      if (e2 >= L2 * L2) continue;
      let d = isqrt(e2);
      if (d === 0) d = 1;
      const nx = tdiv(ex * 256, d), ny = tdiv(ey * 256, d);
      const rv = ((s.VX[j] - s.VX[i]) * nx + (s.VY[j] - s.VY[i]) * ny) >> 8;
      if (rv < 0) {
        const imp = (rv * 474) >> 9; // granite gives back 0.85 of the knock
        s.VX[i] += (imp * nx) >> 8;
        s.VY[i] += (imp * ny) >> 8;
        s.VX[j] -= (imp * nx) >> 8;
        s.VY[j] -= (imp * ny) >> 8;
        // after a knock the brooms come off both, and a struck stone barely turns, so it hardly curls
        s.TY[i] = -1;
        s.TY[j] = -1;
        s.BR[i] = 0;
        s.BR[j] = 0;
        if (si === REST) {
          s.ST[i] = MOVE;
          s.CU[i] = 40;
          s.TY[i] = -1;
        }
        if (sj === REST) {
          s.ST[j] = MOVE;
          s.CU[j] = 40;
          s.TY[j] = -1;
        }
      }
      const o = (L2 - d) * 128; // half the overlap, Q16
      s.X[i] -= (o >> 8) * nx;
      s.Y[i] -= (o >> 8) * ny;
      s.X[j] += (o >> 8) * nx;
      s.Y[j] += (o >> 8) * ny;
    }
  }
}

function newEnd(s, scored) {
  for (let i = 0; i < NS; i++) s.ST[i] = FREE;
  s.thrown = 0;
  if (scored >= 0) s.first = scored;
  s.npt = 2 + ((s.k2 * 6) >> 10);
}

function tick(s) {
  s.tc++;
  s.af = AF;
  s.cb = at3(A_CB, s.k3);
  s.sw = at3(A_SW, s.k4);
  s.lr = at3(A_LR, s.k4);
  // the frost creeps back, each LED in its turn
  if (s.tc % 5 === 0) {
    const ft = at3(A_FT, s.k3), tn = tdiv(s.tc, 5) & 3, FR = s.FR;
    for (let i = 0; i < N; i++) {
      if ((NZ[i] & 3) !== tn) continue;
      const f = FR[i];
      if (f < ft) FR[i] = f + ((ft - f + 63) >> 6);
      else if (f > ft) FR[i] = f - ((f - ft + 63) >> 6);
    }
  }
  if (s.ph === GAP) {
    if (--s.pt <= 0) {
      release(s);
      s.ph = RUN;
    }
  } else if (s.ph === RUN) {
    let moving = 0;
    for (let i = 0; i < NS; i++) {
      const st = s.ST[i];
      if (st !== MOVE && st !== OUT) continue;
      let swp = 0;
      if (st === MOVE && s.TY[i] >= 0) {
        const ux = s.VX[i] >> 4, uy = s.VY[i] >> 4;
        const sp = isqrt(ux * ux + uy * uy);
        const reach = tdiv(sp * sp, 2 * s.af); // Q8 LEDs it would still run unswept
        // the sweepers judge the weight badly far out and well near the house, and sweep in bursts
        const left = (s.Y[i] - s.TY[i]) >> 8, span = (Y0 - s.TY[i]) >> 8;
        const fr = left <= 0 ? 0 : tdiv(left * 256, span);
        const est = reach + ((reach * ((s.EB[i] * fr) >> 8)) >> 8);
        if (s.sw > 0 && est + 128 < left) s.BR[i] = 10;
        if (s.sw > 0 && s.BR[i] > 0) swp = s.sw;
      }
      const ox = s.X[i], oy = s.Y[i];
      if (step(s, i, swp)) {
        moving = 1;
        // the running band wipes a track through the frost, and the brooms a lane ahead of it
        wipe(s, ox, oy, s.X[i], s.Y[i], 0, 0, 360, 64);
        if (swp) {
          // the brooms work just ahead of the stone, along its way
          const ux = s.VX[i] >> 4, uy = s.VY[i] >> 4;
          const sp = isqrt(ux * ux + uy * uy);
          if (sp > 0) {
            const ex = tdiv(ux * 256, sp), ey = tdiv(uy * 256, sp);
            wipe(s, ox, oy, s.X[i], s.Y[i], (ex * (RS + 2)) << 8, (ey * (RS + 2)) << 8, s.lr, 140);
          }
        }
      }
      else if (st === MOVE) {
        s.ST[i] = REST;
        // a thrown stone that never crossed the hog line comes off
        if (s.TY[i] >= 0 && s.Y[i] + RQ > HOG * Q) s.ST[i] = FADE;
      } else s.ST[i] = FADE;
      if (s.BR[i] > 0) s.BR[i]--;
      // out of play: on a side board, or wholly past the back line
      if (s.ST[i] === MOVE || s.ST[i] === REST) {
        if (s.X[i] - RQ < SL * Q || s.X[i] + RQ > SR * Q) {
          s.ST[i] = FADE;
          s.VX[i] = 0;
          s.VY[i] = 0;
        } else if (s.Y[i] + RQ < BACK * Q) s.ST[i] = s.ST[i] === MOVE ? OUT : FADE;
      }
      if (s.Y[i] < -RQ - Q || s.Y[i] > (H + 8) * Q) s.ST[i] = FREE;
    }
    collide(s);
    for (let i = 0; i < NS; i++) if (s.ST[i] === MOVE || s.ST[i] === OUT) moving = 1;
    if (!moving) {
      s.mk = 0;
      if (s.thrown >= 2 * s.npt) {
        s.ph = SCORE;
        s.pt = 110;
        s.scored = score(s);
      } else {
        s.ph = GAP;
        s.pt = 12 + rndi(s, 20);
        plan(s);
      }
    }
  } else if (s.ph === SCORE) {
    if (--s.pt <= 0) {
      s.ph = CLEAR;
      s.pt = 0;
      // pushed back toward the hack, the top of the house first
      for (let i = 0; i < NS; i++) {
        s.CT[i] = 0;
        if (s.ST[i] === REST) {
          s.ST[i] = LIFT;
          s.FD[i] = -((s.Y[i] >> 16) >> 2) - rndi(s, 6);
        }
      }
    }
  } else if (s.ph === CLEAR) {
    let left = 0;
    for (let i = 0; i < NS; i++) {
      if (s.ST[i] !== LIFT) continue;
      left = 1;
      if (++s.FD[i] > 0) {
        s.Y[i] -= 2 * Q;
        wipe(s, s.X[i], s.Y[i] + 2 * Q, s.X[i], s.Y[i], 0, 0, 420, 48);
      }
      if (s.Y[i] < -RQ - Q) s.ST[i] = FREE;
    }
    if (!left) {
      newEnd(s, s.scored);
      s.ph = GAP;
      s.pt = 40;
      plan(s);
    }
  }
  for (let i = 0; i < NS; i++)
    if (s.ST[i] === FADE && ++s.FD[i] > 24) s.ST[i] = FREE;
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
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.first = rnd(s) & 1;
    s.cb = at3(A_CB, s.k3);
    newEnd(s, -1);
    plan(s);
    s.FR.fill(at3(A_FT, s.k3));
    for (let t = 0; t < PRE; t++) tick(s);
    // open in the middle of an end, with stones in the house
    for (let t = 0; t < 4000 && !(s.ph === GAP && s.thrown >= s.npt); t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a stone: granite, its dark striking band, the handle across it in its colour
function stone(s, i, FB, al) {
  const cx = s.X[i] >> 8, cy = s.Y[i] >> 8; // Q8
  const x0 = (cx >> 8) - RS - 1, y0 = (cy >> 8) - RS - 1;
  const a = s.AN[i] >> 6;
  const ca = COS(a), sa = SIN[a];
  const tm = s.TM[i];
  const r8 = RS * 256;
  for (let y = y0; y < y0 + 2 * RS + 3; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0; x < x0 + 2 * RS + 3; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
      const d2 = dx * dx + dy * dy;
      const cov = (cover(d2, r8) * al) >> 8;
      if (cov <= 0) continue;
      // granite, lit from the upper left, with its band darker
      let g = 104 - ((dx + dy) >> 6);
      const band = cover(d2, r8 - 230);
      g = g + (((62 - g) * (256 - band)) >> 8);
      let r = g, gg = g, b = g + 6;
      // the handle: a bar across the stone, turning with it
      const u = (dx * ca + dy * sa) >> 14, v = (-dx * sa + dy * ca) >> 14;
      const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
      if (au < 560 && av < 200) {
        const T = d2 < 280 * 280 ? CAP[tm] : TEAM[tm];
        const e = av > 120 ? 150 : 256;
        r += ((T[0] - r) * e) >> 8;
        gg += ((T[1] - gg) * e) >> 8;
        b += ((T[2] - b) * e) >> 8;
      }
      const o = (y * W + x) * 3;
      FB[o] += ((r - FB[o]) * cov) >> 8;
      FB[o + 1] += ((gg - FB[o + 1]) * cov) >> 8;
      FB[o + 2] += ((b - FB[o + 2]) * cov) >> 8;
    }
  }
}

function shadow(s, i, FB, al) {
  const cx = (s.X[i] >> 8) + 180, cy = (s.Y[i] >> 8) + 260;
  const x0 = (cx >> 8) - RS - 1, y0 = (cy >> 8) - RS - 1;
  for (let y = y0; y < y0 + 2 * RS + 3; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0; x < x0 + 2 * RS + 3; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
      const cov = (cover(dx * dx + dy * dy, RS * 256 + 60) * al) >> 8;
      if (cov <= 0) continue;
      const o = (y * W + x) * 3;
      const k = 256 - ((cov * 96) >> 8);
      FB[o] = (FB[o] * k) >> 8;
      FB[o + 1] = (FB[o + 1] * k) >> 8;
      FB[o + 2] = (FB[o + 2] * k) >> 8;
    }
  }
}

function pad(FB, px, py, w, h, C) {
  for (let y = py; y < py + h; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = px; x < px + w; x++) {
      if (x < 0 || x >= W) continue;
      const o = (y * W + x) * 3;
      FB[o] = C[0];
      FB[o + 1] = C[1];
      FB[o + 2] = C[2];
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const FB = s.FB, FR = s.FR;
  for (let i = 0; i < N; i++) {
    const o = i * 3, x = i & 63;
    if (x < SL || x >= SR) {
      FB[o] = BASE[o];
      FB[o + 1] = BASE[o + 1];
      FB[o + 2] = BASE[o + 2];
      continue;
    }
    // frost: crystals where it has formed, a thin bloom where it is forming
    const f = FR[i];
    let a = f + (f >> 2);
    a = a > 216 ? 216 : a;
    if (f <= NZ[i]) a = (a * 7) >> 3;
    FB[o] = BASE[o] + (((FROST[0] - BASE[o]) * a) >> 8);
    FB[o + 1] = BASE[o + 1] + (((FROST[1] - BASE[o + 1]) * a) >> 8);
    FB[o + 2] = BASE[o + 2] + (((FROST[2] - BASE[o + 2]) * a) >> 8);
  }
  const alpha = (i) => {
    const st = s.ST[i];
    if (st === FADE) return 256 - s.FD[i] * 10;
    return 256;
  };
  for (let i = 0; i < NS; i++) if (s.ST[i] !== FREE) shadow(s, i, FB, alpha(i));
  // the skip's broom on the line the next stone is aimed along
  if (s.mk && s.ph === GAP) pad(FB, (s.nx >> 16) - 1, HY - 10, 3, 2, BRM[s.nteam]);
  for (let i = 0; i < NS; i++) if (s.ST[i] !== FREE) stone(s, i, FB, alpha(i));
  // the brooms scrubbing in front of a stone
  for (let i = 0; i < NS; i++) {
    if (s.ST[i] !== MOVE || s.BR[i] <= 0) continue;
    const ux = s.VX[i] >> 4, uy = s.VY[i] >> 4;
    const sp = isqrt(ux * ux + uy * uy);
    if (sp === 0) continue;
    const ex = tdiv(ux * 256, sp), ey = tdiv(uy * 256, sp);
    // two heads ahead of the stone along its way, each swinging across it
    const w1 = (SIN[(s.tc * 83 + i * 300) & 1023] * 3) >> 14, w2 = (SIN[(s.tc * 71 + i * 500 + 400) & 1023] * 3) >> 14;
    const cx = s.X[i] >> 8, cy = s.Y[i] >> 8;
    const C = BRM[s.TM[i]];
    pad(FB, ((cx + ex * (RS + 2) - ey * w1) >> 8) - 1, ((cy + ey * (RS + 2) + ex * w1) >> 8) - 1, 3, 2, C);
    pad(FB, ((cx + ex * (RS + 6) - ey * w2) >> 8) - 1, ((cy + ey * (RS + 6) + ex * w2) >> 8) - 1, 3, 2, C);
  }
  // the counting stones glow in their colour
  if (s.ph === SCORE) {
    const pu = 140 + ((SIN[(s.tc * 24) & 1023] * 100) >> 14);
    for (let i = 0; i < NS; i++) {
      if (!s.CT[i] || s.ST[i] !== REST) continue;
      const T = TEAM[s.TM[i]];
      const cx = s.X[i] >> 8, cy = s.Y[i] >> 8;
      const x0 = (cx >> 8) - RS - 3, y0 = (cy >> 8) - RS - 3;
      for (let y = y0; y < y0 + 2 * RS + 7; y++) {
        if (y < 0 || y >= H) continue;
        for (let x = x0; x < x0 + 2 * RS + 7; x++) {
          if (x < 0 || x >= W) continue;
          const dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
          const d2 = dx * dx + dy * dy;
          const ring = cover(d2, RS * 256 + 420) - cover(d2, RS * 256 + 90);
          if (ring <= 0) continue;
          const k = (ring * pu) >> 8;
          const o = (y * W + x) * 3;
          FB[o] += ((T[0] - FB[o]) * k) >> 8;
          FB[o + 1] += ((T[1] - FB[o + 1]) * k) >> 8;
          FB[o + 2] += ((T[2] - FB[o + 2]) * k) >> 8;
        }
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, c8(FB[o]), c8(FB[o + 1]), c8(FB[o + 2]));
    }
}
