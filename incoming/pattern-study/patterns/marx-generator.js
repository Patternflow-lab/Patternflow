// ===== Patternflow pattern =====
// Title:   Marx Generator
// Family:  marxstack
// Idea:    A tower of capacitors charges side by side until its lowest spark gap gives way, and that puts the stages above in series one by one, so each gap fires because the one under it fired and the spark climbs the tower gap by gap, adding up the whole stack, until it leaves the top as one bolt to the ground and the tower goes dark to charge again.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Marx generator (Erwin Otto Marx, 1924); original, pattern round 598
// Round:   598
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Stages=0..4, Gap=-1..1, Air=-1..1
//
// Knob 1: Reach. Where the ground stands. At -1 two grounded balls hang beside the top electrode and the bolt is a short fat jump; at the opening they stand on poles halfway down; at 1 the bolt has to cross the whole panel to the floor's corners, long, jagged and forked.
// Knob 2: Stages. How many stages the tower has: four tall ones with long sparks at 0, eight at the opening, twelve short ones at 4. More stages add up to a longer, brighter bolt.
// Knob 3: Gap. How wide the spark gaps are set. Narrow at -1: the tower fires every second or so with a thin bolt. Wide at 1: it charges for seconds, the corona creeps far out of the top in violet brushes, the bolt is heavy and branched, and now and then the climb stalls halfway.
// Knob 4: Air. What the bolt burns through. Dry at -1, a cold blue spark; violet at the opening; at 1 damp, salty air that burns pink and orange and glows longer after the bolt.
//
// The tower. Each stage is a plate with a sphere gap at its middle, the gaps alternating left and right.
// While it charges, corona creeps over the plates' edges and out of the top electrode in brushes that
// reach further as the charge rises. When the bottom gap breaks, the stage above sees two stages'
// worth across its gap and breaks a moment later, then three, and so on up: the spark climbs the tower.
// When the top gap fires, the sum of the stack leaves the top electrode along its longest brush as a
// bolt to whichever ground it reaches, flashes, strikes again once or twice, and its channel cools
// orange and rises as a breath of glowing air. Now and then the climb stalls at a stage and either
// starts again or bleeds away; now and then the bolt forks to both grounds or runs down the tower's side.
//
// The air remembers. Each cooled channel hangs on as a thread of smoke, and each gap's spark leaves a
// curl of it; a slow draft carries them off and eddies bend their kinks into curves, and every flash
// lights them again. A faint haze from the gaps drifts up off the tower.
//
// The device twin, marx-generator.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's approximation, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 1800; // thirty seconds before the first frame
const CX = 32; // the tower's middle
const FLOOR = 123; // the floor's top row
const YB = 118, YT = 38; // the bottom plate and the top plate
const TX = 32, TY = 27, TR = 7; // the top electrode, a ring
const NSM = 12; // stages at most
const NST = 5; // corona brushes
const NSP = 12; // points along a brush
const NBM = 100; // points along the bolt
const NBB = 6, NBP = 9; // branches and their points
const NFL = 32; // sparks of hot metal
const GW = 32, GR = 66; // the glowing air, a cell every 2 LEDs
const SIDEX = 9; // a gap's distance from the middle
const SW = 16, SR = 32; // the ozone haze, a cell every 4 LEDs
const OPEN = 90; // ticks from the opening frame to the climb
const NGH = 10, NGP = 50; // the spent channels hanging in the air, and their points
const GLIFE = 2400; // ticks a channel's smoke lasts
const NPF = 16, NPP = 6; // puffs of smoke from the gaps, and their points
const PLIFE = 1200; // ticks a puff lasts

// knob tables at -1, 0, 1
const K_GX = [16, 27, 28]; // the ground balls' distance from the middle, LEDs
const K_GY = [24, 66, 120]; // and their height
const K_VF = [1500, 2400, 3500]; // the charge a stage holds when its gap breaks, of 4096
const K_BR = [6, 14, 26]; // how far the brushes reach at full charge, LEDs
const K_STALL = [0, 24, 140]; // the chance the climb stalls, of 4096 a firing
const K_BRAN = [20, 46, 80]; // the chance of a branch at a bolt step, of 256
// colours at Air -1, 0, 1: bolt core, bolt halo, hot air, cold air
const C_CORE = [200, 214, 255, 250, 228, 255, 255, 236, 214];
const C_HALO = [60, 90, 255, 160, 70, 255, 255, 96, 150];
const C_HOT = [120, 140, 255, 196, 110, 255, 255, 150, 90];
const C_COLD = [10, 18, 120, 60, 10, 150, 170, 40, 10];
const C_SMK = [60, 84, 130, 96, 70, 140, 140, 92, 80]; // the spent channels' smoke
const K_AFT = [14, 22, 40]; // ticks the bolt's channel glows after
const K_WIG = [150, 190, 240]; // how far a bolt step wanders, of 256 of a step

const rnd32 = () => Math.floor(Math.random() * 4294967296);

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

const md = (a, b, c) => Math.trunc((a * b) / c);
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
const at3c = (A, j, v) => (v < 0 ? A[j] + (((A[j + 3] - A[j]) * (v + 256)) >> 8) : A[j + 3] + (((A[j + 6] - A[j + 3]) * v) >> 8));
// a vector's length, near enough: the larger part and three eighths of the smaller
function vlen(dx, dy) {
  if (dx < 0) dx = -dx;
  if (dy < 0) dy = -dy;
  return dx > dy ? dx + ((3 * dy) >> 3) : dy + ((3 * dx) >> 3);
}

// falloff of a spark's core and halo by squared distance over squared radius, 256 to a radius squared, of 256
const PC = new Int32Array(1024);
const PH = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  PC[i] = i < 256 ? 256 - ((i * i) >> 8) : 0;
  PH[i] = Math.trunc((256 * 16) / (16 + i)) - Math.trunc((256 * 16) / (16 + 1023));
}
// light on the tower by distance in LEDs
const LT = new Int32Array(128);
for (let d = 0; d < 128; d++) LT[d] = Math.trunc((256 * 64) / (64 + d * d));
// and a wider one, for a flash lighting the haze
const LF = new Int32Array(192);
for (let d = 0; d < 192; d++) LF[d] = Math.trunc((256 * 144) / (144 + d * d));

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
const rnds = (s, n) => rndi(s, 2 * n + 1) - n;

function newState() {
  return {
    init: 0,
    rs: 1,
    acc: 0,
    tk: 0,
    rv: 0,
    nv: 2,
    gv: 0,
    av: 0,
    ns: 8,
    q: 0, // each stage's charge, of 4096
    vf: 2400, // where this firing breaks
    load: 0,
    loadN: 0,
    loadT: 0,
    // the climb: 0 charging, 1 climbing, 2 bolt, 3 stalled
    ph: 0,
    fk: 0, // the next gap to fire
    ft: 0, // ticks to it
    stall: -1, // the gap the climb stalls at
    sw: 0, // ticks stalled
    bt: 0, // the bolt's age
    bn: 0, // its points
    bs: 1, // its side, -1 left
    restrike: 0,
    fork: 0,
    SP: new Int32Array(NSM), // each gap's spark, of 256
    SH: new Int32Array(NSM), // each gap's spheres' heat
    SJ: new Int32Array(NSM * 3), // each spark's bend
    // the brushes
    BX: new Int32Array(NST * NSP),
    BY: new Int32Array(NST * NSP),
    BL: new Int32Array(NST), // points grown
    BF: new Int32Array(NST), // how far each reaches this charge, of 96
    // the bolt and its branches
    LX: new Int32Array(NBM),
    LY: new Int32Array(NBM),
    RX: new Int32Array(NBB * NBP),
    RY: new Int32Array(NBB * NBP),
    RN: new Int32Array(NBB),
    nb: 0,
    // a second bolt when it forks
    FX: new Int32Array(NBM),
    FY: new Int32Array(NBM),
    fn: 0,
    // hot metal
    MX: new Int32Array(NFL),
    MY: new Int32Array(NFL),
    MVX: new Int32Array(NFL),
    MVY: new Int32Array(NFL),
    MT: new Int32Array(NFL),
    // the glowing air
    G: new Int32Array(GW * GR),
    gp: 0,
    // the haze, its flow's phases and the draft across the room
    D: new Int32Array(SW * SR),
    D2: new Int32Array(SW * SR),
    f1: 0,
    f2: 0,
    f3: 0,
    f4: 0,
    dr: 0,
    drN: 0,
    drT: 0,
    CL: new Int32Array(SW * SR * 3),
    // the spent channels' smoke
    HX: new Int32Array(NGH * NGP),
    HY: new Int32Array(NGH * NGP),
    HN: new Int32Array(NGH),
    HA: new Int32Array(NGH),
    // the gaps' puffs
    PX: new Int32Array(NPF * NPP),
    PY: new Int32Array(NPF * NPP),
    PA: new Int32Array(NPF),
    SX: new Int32Array(3),
    SY: new Int32Array(3),
    FB: new Uint8Array(W * H * 3),
  };
}

// the plates' rows, bottom to top, and the gaps between them
const plateY = (s, k) => YB - Math.trunc(((YB - YT) * k) / s.ns);
const gapX = (k) => (k & 1 ? CX + SIDEX : CX - SIDEX);
const gapY = (s, k) => (plateY(s, k) + plateY(s, k + 1)) >> 1;
const groundX = (s, side) => CX + side * at3(K_GX, s.rv);
const groundY = (s) => at3(K_GY, s.rv);

// a brush of corona: a wandering walk out of the top electrode
function brush(s, i) {
  const side = i < 2 ? -1 : i < 4 ? 1 : rndi(s, 2) ? 1 : -1;
  // set off round the ring, leaning to its side and a little down
  let a = (side < 0 ? 32768 : 0) + rnds(s, 9000) + (side < 0 ? -3000 : 3000);
  let x = (TX << 8) + 128 + ((cosQ(a) * TR) >> 6);
  let y = (TY << 8) + 128 + ((sinQ(a) * TR) >> 6);
  const b = i * NSP;
  for (let p = 0; p < NSP; p++) {
    s.BX[b + p] = x;
    s.BY[b + p] = y;
    a += rnds(s, 7000);
    x += (cosQ(a) * 2) >> 6;
    y += (sinQ(a) * 2) >> 6;
  }
  s.BL[i] = 0;
}

// a bolt from (x0, y0) to (x1, y1) in steps of three LEDs, each wandering off the straight way
function bolt(s, X, Y, x0, y0, x1, y1, branches) {
  const step = 3 << 8;
  const wig = at3(K_WIG, s.av);
  let x = x0, y = y0, n = 0;
  X[n] = x;
  Y[n++] = y;
  while (n < NBM - 2) {
    const dx = x1 - x, dy = y1 - y;
    const d = vlen(dx, dy);
    if (d < (step * 5) >> 2) break;
    const ux = md(dx, step, d), uy = md(dy, step, d);
    const j = rnds(s, wig);
    let nx = x + ux - ((uy * j) >> 8), ny = y + uy + ((ux * j) >> 8);
    // a half step between, bent the other way, so the line is jagged at a LED and a half
    const mx = (x + nx) >> 1, my = (y + ny) >> 1;
    const k2 = rnds(s, 70);
    X[n] = mx - ((uy * k2) >> 8);
    Y[n++] = my + ((ux * k2) >> 8);
    X[n] = nx;
    Y[n++] = ny;
    if (branches && s.nb < NBB && rndi(s, 256) < at3(K_BRAN, s.gv)) {
      // a branch leaves at an angle and dies out
      const r = s.nb++;
      const t = rndi(s, 2) ? 1 : -1;
      let bx = nx, by = ny;
      const sa = 150 + rndi(s, 120), sb = 150 + rndi(s, 120);
      const vx = ux - ((t * uy * sa) >> 8), vy = uy + ((t * ux * sb) >> 8);
      const m = 3 + rndi(s, NBP - 3);
      const rb = r * NBP;
      s.RX[rb] = bx;
      s.RY[rb] = by;
      for (let p = 1; p < m; p++) {
        const jj = rnds(s, 200);
        bx += ((vx * 180) >> 8) - ((vy * jj) >> 9);
        by += ((vy * 180) >> 8) + ((vx * jj) >> 9);
        s.RX[rb + p] = bx;
        s.RY[rb + p] = by;
      }
      s.RN[r] = m;
    }
    x = nx;
    y = ny;
  }
  X[n] = x1;
  Y[n++] = y1;
  return n;
}

// the climb has reached the top: the bolt leaves along the longest brush
function fireBolt(s) {
  s.ph = 2;
  s.bt = 0;
  s.nb = 0;
  s.fn = 0;
  let best = 0, bi = 0;
  for (let i = 0; i < NST; i++)
    if (s.BL[i] > best) {
      best = s.BL[i];
      bi = i;
    }
  const side = s.BX[bi * NSP] < TX << 8 ? -1 : 1;
  s.bs = side;
  const r = rndi(s, 64);
  const x0 = s.BX[bi * NSP], y0 = s.BY[bi * NSP];
  if (r === 0) {
    // it runs down the tower's side to the floor
    s.bn = bolt(s, s.LX, s.LY, x0, y0, (CX + side * 15) << 8, (FLOOR << 8) + 128, 1);
  } else {
    s.bn = bolt(s, s.LX, s.LY, x0, y0, groundX(s, side) << 8, (groundY(s) << 8) - 512, 1);
    if (r < 6) {
      s.fork = 1;
      s.fn = bolt(s, s.FX, s.FY, s.BX[(bi === 0 ? 2 : 0) * NSP], s.BY[(bi === 0 ? 2 : 0) * NSP], groundX(s, -side) << 8, (groundY(s) << 8) - 512, 0);
    }
  }
  s.restrike = rndi(s, 3);
  stampLine(s, s.LX, s.LY, 0, s.bn, 900);
  for (let i = 0; i < 6; i++) {
    const p = rndi(s, 2) ? s.bn - 1 : 0;
    flame(s, s.LX[p], s.LY[p]);
  }
  for (let k = 0; k < s.ns; k++) s.SH[k] += 300;
}

function flame(s, x, y) {
  for (let i = 0; i < NFL; i++) {
    if (s.MT[i] > 0) continue;
    s.MX[i] = x;
    s.MY[i] = y;
    s.MVX[i] = rnds(s, 260);
    s.MVY[i] = -rndi(s, 200) + 20;
    s.MT[i] = 200 + rndi(s, 56);
    return;
  }
}

function stampG(s, x, y, amt) {
  const cx = (x - 256) >> 1, cy = (y - 256 + s.gp) >> 1;
  const i0 = cx >> 8, j0 = cy >> 8;
  const fx = cx & 255, fy = cy & 255;
  for (let dj = 0; dj < 2; dj++) {
    const j = j0 + dj;
    if (j < 0 || j >= GR) continue;
    const wy = dj ? fy : 256 - fy;
    for (let di = 0; di < 2; di++) {
      const i = i0 + di;
      if (i < 0 || i >= GW) continue;
      const wx = di ? fx : 256 - fx;
      const q = j * GW + i;
      const v = s.G[q] + ((((amt * wx) >> 8) * wy) >> 8);
      s.G[q] = v > 4095 ? 4095 : v;
    }
  }
}

function stampLine(s, X, Y, b, n, amt) {
  for (let i = 0; i < n; i++) stampG(s, X[b + i], Y[b + i], amt);
}

// smoke into the haze at (x, y), Q8 LEDs
function stampD(s, x, y, amt) {
  const cx = (x - 512) >> 2, cy = (y - 512) >> 2;
  const i0 = cx >> 8, j0 = cy >> 8;
  const fx = cx & 255, fy = cy & 255;
  for (let dj = 0; dj < 2; dj++) {
    const j = j0 + dj;
    if (j < 0 || j >= SR) continue;
    const wy = dj ? fy : 256 - fy;
    for (let di = 0; di < 2; di++) {
      const i = i0 + di;
      if (i < 0 || i >= SW) continue;
      const wx = di ? fx : 256 - fx;
      const q = j * SW + i;
      const v = s.D[q] + ((((amt * wx) >> 8) * wy) >> 8);
      s.D[q] = v > 4095 ? 4095 : v;
    }
  }
}

// the haze drifts: it rises off the tower, a slow draft pushes it across, eddies turn it
function hazeStep(s) {
  if (--s.drT <= 0) {
    s.drT = 150 + rndi(s, 450);
    s.drN = rnds(s, 70);
  }
  s.dr += s.drN > s.dr ? 1 : s.drN < s.dr ? -1 : 0;
  s.f1 = (s.f1 + 149) & 65535;
  s.f2 = (s.f2 + 97) & 65535;
  s.f3 = (s.f3 + 211) & 65535;
  s.f4 = (s.f4 + 61) & 65535;
  const D = s.D, E = s.D2;
  for (let j = 0; j < SR; j++)
    for (let i = 0; i < SW; i++) {
      // the flow, Q8 cells a step
      // it rises faster off the tower
      const lift = i >= 4 && i < 12 ? 22 : 10;
      const vx = ((sinQ(j * 5200 + s.f1) * 40) >> 14) + ((sinQ(i * 9300 - j * 6100 + s.f2) * 30) >> 14) + s.dr;
      const vy = -lift + ((sinQ(i * 6100 + s.f3) * 24) >> 14) + ((sinQ(j * 8100 + i * 4500 + s.f4) * 20) >> 14);
      let px = (i << 8) - vx;
      const py = (j << 8) - vy;
      if (px < 0) px = 0;
      if (px > (SW - 1) << 8) px = (SW - 1) << 8;
      const i0 = px >> 8, fx = px & 255;
      const i1 = i0 + 1 < SW ? i0 + 1 : i0;
      const j0 = py >> 8, fy = py & 255;
      let top = 0, bot = 0;
      if (j0 >= 0 && j0 < SR) top = D[j0 * SW + i0] * (256 - fx) + D[j0 * SW + i1] * fx;
      if (j0 + 1 >= 0 && j0 + 1 < SR) bot = D[(j0 + 1) * SW + i0] * (256 - fx) + D[(j0 + 1) * SW + i1] * fx;
      // rounded, or the haze would leak away a unit a step
      const v = (((top + 128) >> 8) * (256 - fy) + ((bot + 128) >> 8) * fy + 128) >> 8;
      E[j * SW + i] = v - ((v + 511) >> 9);
    }
  D.set(E);
}

function layout(s, nk) {
  s.ns = 4 + 2 * nk;
  s.nv = nk;
  s.ph = 0;
  s.q = 0;
  s.SP.fill(0);
  s.SH.fill(0);
  newCharge(s);
}

function newCharge(s) {
  s.ph = 0;
  s.q = 0;
  for (let i = 0; i < NST; i++) s.BF[i] = rndi(s, 96);
  s.vf = (at3(K_VF, s.gv) * (232 + rndi(s, 48))) >> 8;
  s.stall = rndi(s, 4096) < at3(K_STALL, s.gv) ? 1 + rndi(s, s.ns - 1) : -1;
  for (let i = 0; i < NST; i++) brush(s, i);
}

function tick(s) {
  s.tk++;
  const ns = s.ns;
  // the supply wanders
  if (--s.loadT <= 0) {
    s.loadT = 400 + rndi(s, 1400);
    s.loadN = rnds(s, 40);
  }
  if ((s.tk & 7) === 0) s.load += s.loadN > s.load ? 1 : s.loadN < s.load ? -1 : 0;
  if (s.ph === 0) {
    // charging: each stage fills towards the supply
    s.q += ((4096 - s.q) * (30 + (s.load >> 3))) >> 12;
    if (s.q >= s.vf) {
      s.ph = 1;
      s.fk = 0;
      s.ft = 0;
    }
  }
  // corona brushes: they reach further as the charge rises, and flicker
  const qf = s.ph === 0 ? Math.trunc((s.q * 256) / s.vf) : s.ph === 1 || s.ph === 3 ? 256 : 0;
  const reach = (at3(K_BR, s.gv) * ((qf * qf) >> 8)) >> 8; // LEDs
  for (let i = 0; i < NST; i++) {
    if (rndi(s, 8) === 0) brush(s, i);
    let L = Math.trunc((reach * (160 + s.BF[i])) / 512) + rndi(s, 2);
    if (L > NSP) L = NSP;
    s.BL[i] = L;
  }
  if (s.ph === 1) {
    // the climb: a gap fires once the one below it has, sooner the more stages stand on it
    if (--s.ft <= 0) {
      const k = s.fk;
      if (k === s.stall) {
        s.ph = 3;
        s.sw = 20 + rndi(s, 50);
      } else {
        s.SP[k] = 256;
        s.SH[k] += 120;
        for (let j = 0; j < 3; j++) s.SJ[k * 3 + j] = rnds(s, 200);
        stampG(s, gapX(k) << 8, (gapY(s, k) << 8) + 128, 1200);
        stampD(s, gapX(k) << 8, (gapY(s, k) << 8) + 128, 7000);
        if (rndi(s, 2)) puff(s, k);
        s.fk = k + 1;
        s.ft = 1 + (k < 2 ? 3 : k < 4 ? 2 : k < 7 ? 1 : 0) + rndi(s, 2);
        if (s.fk >= ns) fireBolt(s);
      }
    }
  } else if (s.ph === 3) {
    // stalled: start again, or let the charge bleed away
    if (--s.sw <= 0) {
      if (rndi(s, 2)) {
        s.ph = 1;
        s.stall = -1;
        s.ft = 1;
      } else {
        newCharge(s);
        s.q = s.vf >> 2;
      }
    }
  } else if (s.ph === 2) {
    s.bt++;
    if (s.bt <= 14) stampLine(s, s.LX, s.LY, 0, s.bn, s.bt === 7 && s.restrike ? 700 : 120);
    if (s.bt > 15 + at3(K_AFT, s.av)) {
      s.fork = 0;
      leaveTrail(s);
      newCharge(s);
    }
  }
  // the sparks burn while the stack conducts, then die
  for (let k = 0; k < NSM; k++) {
    if (s.SP[k] > 0 && !(s.ph === 1 || s.ph === 3 || (s.ph === 2 && s.bt < 15))) s.SP[k] = (s.SP[k] * 200) >> 8;
    if (s.SP[k] > 0 && (s.ph === 1 || s.ph === 3)) {
      if (rndi(s, 3) === 0) s.SJ[k * 3 + rndi(s, 3)] = rnds(s, 200);
      if (s.ph === 3) s.SP[k] = (s.SP[k] * 252) >> 8;
    }
    if (s.SH[k] > 0) s.SH[k] -= (s.SH[k] >> 6) + 1;
    if (s.SH[k] > 1200) s.SH[k] = 1200;
  }
  // hot metal falls
  for (let i = 0; i < NFL; i++) {
    if (s.MT[i] <= 0) continue;
    s.MVY[i] += 6;
    s.MX[i] += s.MVX[i];
    s.MY[i] += s.MVY[i];
    if (s.MY[i] >= FLOOR << 8) {
      s.MY[i] = FLOOR << 8;
      s.MVY[i] = -((s.MVY[i] * 80) >> 8);
      s.MVX[i] = (s.MVX[i] * 150) >> 8;
      s.MT[i] -= 10;
    }
    s.MT[i] -= 5;
    if (s.MX[i] < 0 || s.MX[i] >= W << 8) s.MT[i] = 0;
  }
  // the glowing air cools and rises
  const G = s.G;
  for (let q = 0; q < GW * GR; q++) G[q] = (G[q] * 242) >> 8;
  s.gp += 30;
  while (s.gp >= 512) {
    s.gp -= 512;
    G.copyWithin(0, GW, GW * GR);
    G.fill(0, GW * (GR - 1));
  }
  if ((s.tk & 3) === 0) hazeStep(s);
  if ((s.tk & 1) === 0) drift(s);
}

// the bolt's channel, cooled, stays in the air as a thread of smoke
function leaveTrail(s) {
  let slot = 0, old = -1;
  for (let g = 0; g < NGH; g++) {
    const a = s.HA[g] === 0 ? GLIFE + 1 : s.HA[g];
    if (a > old) {
      old = a;
      slot = g;
    }
  }
  let n = 0;
  for (let p = 0; p < s.bn && n < NGP; p += 2) {
    s.HX[slot * NGP + n] = s.LX[p];
    s.HY[slot * NGP + n] = s.LY[p];
    n++;
  }
  s.HN[slot] = n;
  s.HA[slot] = 1;
}

// a gap's spark leaves a short curl of smoke beside it
function puff(s, k) {
  let slot = 0, old = -1;
  for (let f = 0; f < NPF; f++) {
    const a = s.PA[f] === 0 ? PLIFE + 1 : s.PA[f];
    if (a > old) {
      old = a;
      slot = f;
    }
  }
  const side = k & 1 ? 1 : -1;
  let x = ((gapX(k) + side * 2) << 8) + 128, y = (gapY(s, k) << 8) + 128;
  let a = (side > 0 ? 0 : 32768) + rnds(s, 6000);
  for (let p = 0; p < NPP; p++) {
    s.PX[slot * NPP + p] = x;
    s.PY[slot * NPP + p] = y;
    a += 4000 + rnds(s, 3000);
    x += (cosQ(a) * 2) >> 6;
    y += (sinQ(a) * 2) >> 6;
  }
  s.PA[slot] = 1;
}

// where the air moves at (x, y), LEDs, Q8 LEDs every two ticks; lift is how much it rises
function flowX(s, x, y) {
  return (s.dr >> 1) + ((sinQ(y * 1300 + s.f1) * 30) >> 14) + ((sinQ(x * 2300 - y * 1500 + s.f2) * 20) >> 14);
}
function flowY(s, x, y, lift) {
  return -lift + ((sinQ(x * 1500 + s.f3) * 18) >> 14) + ((sinQ(y * 2000 + x * 1100 + s.f4) * 12) >> 14);
}

// the threads drift: they rise, the draft carries them, the eddies bend them
function drift(s) {
  for (let f = 0; f < NPF; f++) {
    if (s.PA[f] === 0) continue;
    s.PA[f] += 2;
    if (s.PA[f] > PLIFE) {
      s.PA[f] = 0;
      continue;
    }
    const b = f * NPP;
    const lift = 3 + (s.PA[f] < 200 ? ((200 - s.PA[f]) * 12) / 200 | 0 : 0);
    for (let p = 0; p < NPP; p++) {
      const x = s.PX[b + p] >> 8, y = s.PY[b + p] >> 8;
      s.PX[b + p] += flowX(s, x, y) + rnds(s, 5);
      s.PY[b + p] += flowY(s, x, y, lift) + rnds(s, 5);
    }
  }
  for (let g = 0; g < NGH; g++) {
    if (s.HA[g] === 0) continue;
    s.HA[g] += 2;
    if (s.HA[g] > GLIFE) {
      s.HA[g] = 0;
      continue;
    }
    const b = g * NGP;
    // hot at first, it rises; cooled, it only hangs
    const lift = 2 + (s.HA[g] < 300 ? ((300 - s.HA[g]) * 26) / 300 | 0 : 0);
    for (let p = 0; p < s.HN[g]; p++) {
      const x = s.HX[b + p] >> 8, y = s.HY[b + p] >> 8;
      s.HX[b + p] += flowX(s, x, y) + rnds(s, 5);
      s.HY[b + p] += flowY(s, x, y, lift) + rnds(s, 5);
    }
    // its kinks soften into curls
    for (let p = 1; p < s.HN[g] - 1; p++) {
      s.HX[b + p] += (s.HX[b + p - 1] + s.HX[b + p + 1] - 2 * s.HX[b + p]) >> 5;
      s.HY[b + p] += (s.HY[b + p - 1] + s.HY[b + p + 1] - 2 * s.HY[b + p]) >> 5;
    }
  }
}

// ticks until the climb, if the supply held where it is
function toClimb(s) {
  let q = s.q, n = 0;
  while (q < s.vf && n < 4000) {
    q += ((4096 - q) * (30 + (s.load >> 3))) >> 12;
    n++;
  }
  return n;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.rv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  s.gv = cl(kv[2], -256, 256);
  s.av = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    layout(s, nk);
    for (let t = 0; t < WARM; t++) tick(s);
    // open on a tower charging, its climb a second and a half away, so the bolt falls at two seconds
    let guard = 0, armed = 0;
    while (guard++ < 3000) {
      if (s.ph !== 0) armed = 1;
      else if (armed && toClimb(s) <= OPEN) break;
      tick(s);
    }
  }
  if (nk !== s.nv) layout(s, nk);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

function addPx(FB, x, y, r, g, b) {
  const i = (y * W + x) * 3;
  const R = FB[i] + r, G2 = FB[i + 1] + g, B = FB[i + 2] + b;
  FB[i] = R > 255 ? 255 : R;
  FB[i + 1] = G2 > 255 ? 255 : G2;
  FB[i + 2] = B > 255 ? 255 : B;
}

// solid metal stands in front of the haze
function setPx(FB, x, y, r, g, b) {
  const i = (y * W + x) * 3;
  FB[i] = r > 255 ? 255 : r;
  FB[i + 1] = g > 255 ? 255 : g;
  FB[i + 2] = b > 255 ? 255 : b;
}

function maxPx(FB, x, y, r, g, b) {
  const i = (y * W + x) * 3;
  if (r > FB[i]) FB[i] = r > 255 ? 255 : r;
  if (g > FB[i + 1]) FB[i + 1] = g > 255 ? 255 : g;
  if (b > FB[i + 2]) FB[i + 2] = b > 255 ? 255 : b;
}

// a spark along n points: a white core inside a coloured halo, radii in Q8 LEDs
function arc(FB, X, Y, b, n, cr, cg, cb, hr, hg, hb, rc, rh) {
  const ic = Math.trunc((1 << 24) / (rc * rc)), ih = Math.trunc((1 << 24) / (rh * rh));
  const R = rh > 400 ? 2 : 1;
  for (let i = 1; i < n; i++) {
    const x0 = X[b + i - 1], y0 = Y[b + i - 1];
    const dx = X[b + i] - x0, dy = Y[b + i] - y0;
    const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    const ns = ((ax > ay ? ax : ay) >> 7) + 1;
    for (let k = 0; k < ns; k++) {
      const px = x0 + md(dx, k, ns), py = y0 + md(dy, k, ns);
      const xi = px >> 8, yi = py >> 8;
      for (let yy = yi - R; yy <= yi + R; yy++) {
        if (yy < 0 || yy >= H) continue;
        const ddy = (yy << 8) + 128 - py;
        const dy2 = (ddy * ddy) >> 8;
        for (let xx = xi - R; xx <= xi + R; xx++) {
          if (xx < 0 || xx >= W) continue;
          const ddx = (xx << 8) + 128 - px;
          const d2 = dy2 + ((ddx * ddx) >> 8);
          let jc = (d2 * ic) >> 8;
          let jh = (d2 * ih) >> 8;
          jc = jc > 1023 ? 1023 : jc;
          jh = jh > 1023 ? 1023 : jh;
          const vc = PC[jc], vh = PH[jh];
          if (vc === 0 && vh < 4) continue;
          maxPx(FB, xx, yy, ((hr * vh) >> 8) + ((cr * vc) >> 8), ((hg * vh) >> 8) + ((cg * vc) >> 8), ((hb * vh) >> 8) + ((cb * vc) >> 8));
        }
      }
    }
  }
}

// a disc of radius r (Q8) at (x, y) Q8, shaded from the upper left, coverage at its rim
function ball(FB, x, y, r, br, bg, bb, lit) {
  const x0 = (x - r) >> 8, x1 = (x + r) >> 8, y0 = (y - r) >> 8, y1 = (y + r) >> 8;
  const r2 = (r * r) >> 8;
  for (let yy = y0; yy <= y1; yy++) {
    if (yy < 0 || yy >= H) continue;
    const dy = (yy << 8) + 128 - y;
    for (let xx = x0; xx <= x1; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = (xx << 8) + 128 - x;
      const d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const sh = 160 + Math.trunc(((-dx - dy) * 96) / (r + 1)); // brighter up and left
      const e = d2 * 4 > r2 * 3 ? 200 : 256;
      const k = (((sh < 40 ? 40 : sh) * e) >> 8) + lit;
      setPx(FB, xx, yy, (br * k) >> 8, (bg * k) >> 8, (bb * k) >> 8);
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const FB = s.FB;
  FB.fill(0);
  const av = s.av, ns = s.ns;
  const hot = [at3c(C_HOT, 0, av), at3c(C_HOT, 1, av), at3c(C_HOT, 2, av)];
  const cold = [at3c(C_COLD, 0, av), at3c(C_COLD, 1, av), at3c(C_COLD, 2, av)];
  const core = [at3c(C_CORE, 0, av), at3c(C_CORE, 1, av), at3c(C_CORE, 2, av)];
  const halo = [at3c(C_HALO, 0, av), at3c(C_HALO, 1, av), at3c(C_HALO, 2, av)];
  const smk = [at3c(C_SMK, 0, av), at3c(C_SMK, 1, av), at3c(C_SMK, 2, av)];
  // how bright the bolt is now: flash, a strike again, then the channel cooling
  let bI = 0;
  if (s.ph === 2) {
    const t = s.bt;
    const aft = at3(K_AFT, av);
    bI = t <= 3 ? 256 : t <= 6 ? 160 : t <= 9 ? (s.restrike ? 240 : 140) : t <= 14 ? 150 - (t - 9) * 8 : Math.trunc((100 * (15 + aft - t)) / aft);
    if (bI < 0) bI = 0;
  }
  // the flash lights the room
  const flash = s.ph === 2 && s.bt <= 14 ? bI : 0;
  const qf = s.ph === 0 ? Math.trunc((s.q * 256) / s.vf) : s.ph === 1 || s.ph === 3 ? 256 : 0;
  const cor = (qf * qf * qf) >> 16; // corona, 0..256

  // the glowing air
  const G = s.G;
  for (let y = 0; y < FLOOR; y++) {
    let cy = ((y << 8) - 128 + s.gp) >> 1;
    if (cy < 0) cy = 0;
    const j0 = cy >> 8, fy = cy & 255;
    const j1 = j0 + 1 < GR ? j0 + 1 : j0;
    for (let x = 0; x < W; x++) {
      let cx = (x << 7) - 64;
      if (cx < 0) cx = 0;
      const i0 = cx >> 8, fx = cx & 255;
      const i1 = i0 + 1 < GW ? i0 + 1 : i0;
      const top = G[j0 * GW + i0] * (256 - fx) + G[j0 * GW + i1] * fx;
      const bot = G[j1 * GW + i0] * (256 - fx) + G[j1 * GW + i1] * fx;
      const v = (((top >> 8) * (256 - fy) + (bot >> 8) * fy) >> 8) >> 4;
      if (v < 2) continue;
      const t = v > 255 ? 255 : v;
      const r = (cold[0] * (256 - t) + hot[0] * t) >> 8;
      const g = (cold[1] * (256 - t) + hot[1] * t) >> 8;
      const b = (cold[2] * (256 - t) + hot[2] * t) >> 8;
      addPx(FB, x, y, (r * t) >> 9, (g * t) >> 9, (b * t) >> 9);
    }
  }
  // the haze, lit by the corona, the sparks and the flash, a colour for each cell
  {
    const D = s.D, CL = s.CL;
    const fl = [(core[0] + halo[0]) >> 1, (core[1] + halo[1]) >> 1, (core[2] + halo[2]) >> 1];
    const amb = [24 + ((cold[0] * 200) >> 8), 28 + ((cold[1] * 200) >> 8), 38 + ((cold[2] * 200) >> 8)];
    const step = s.bn > 24 ? 3 : 2;
    for (let j = 0; j < SR; j++)
      for (let i = 0; i < SW; i++) {
        const q = j * SW + i;
        const dn = D[q];
        if (dn < 16) {
          CL[q * 3] = CL[q * 3 + 1] = CL[q * 3 + 2] = 0;
          continue;
        }
        const x = (i << 2) + 2, y = (j << 2) + 2;
        // the corona round the top electrode
        let dd = vlen(x - TX, y - TY) - TR;
        if (dd < 0) dd = 0;
        const wc = (cor * LF[dd > 191 ? 191 : dd]) >> 8;
        // the sparks in the gaps
        let ws = 0;
        for (let k = 0; k < ns; k++)
          if (s.SP[k] > 0) {
            dd = vlen(x - gapX(k), y - gapY(s, k));
            ws += (s.SP[k] * LT[dd > 127 ? 127 : dd]) >> 8;
          }
        // the bolt, from its nearest point
        let wf = 0;
        if (flash > 0) {
          let best = 999;
          for (let p = 0; p < s.bn; p += step) {
            const e = vlen(x - (s.LX[p] >> 8), y - (s.LY[p] >> 8));
            if (e < best) best = e;
          }
          wf = (flash * LF[best > 191 ? 191 : best]) >> 8;
        }
        ws = ws > 256 ? 256 : ws;
        const r = (dn * (amb[0] + ((halo[0] * wc) >> 8) + ((fl[0] * (ws + wf)) >> 8))) >> 12;
        const g = (dn * (amb[1] + ((halo[1] * wc) >> 8) + ((fl[1] * (ws + wf)) >> 8))) >> 12;
        const b = (dn * (amb[2] + ((halo[2] * wc) >> 8) + ((fl[2] * (ws + wf)) >> 8))) >> 12;
        CL[q * 3] = r > 255 ? 255 : r;
        CL[q * 3 + 1] = g > 255 ? 255 : g;
        CL[q * 3 + 2] = b > 255 ? 255 : b;
      }
    for (let y = 0; y < FLOOR; y++) {
      let cy = ((y << 8) - 384) >> 2;
      if (cy < 0) cy = 0;
      const j0 = cy >> 8, fy = cy & 255;
      const j1 = j0 + 1 < SR ? j0 + 1 : j0;
      for (let x = 0; x < W; x++) {
        let cx = ((x << 8) - 384) >> 2;
        if (cx < 0) cx = 0;
        const i0 = cx >> 8, fx = cx & 255;
        const i1 = i0 + 1 < SW ? i0 + 1 : i0;
        const a = (j0 * SW + i0) * 3, b = (j0 * SW + i1) * 3, c = (j1 * SW + i0) * 3, d = (j1 * SW + i1) * 3;
        const r = (((CL[a] * (256 - fx) + CL[b] * fx) >> 8) * (256 - fy) + ((CL[c] * (256 - fx) + CL[d] * fx) >> 8) * fy) >> 8;
        const g = (((CL[a + 1] * (256 - fx) + CL[b + 1] * fx) >> 8) * (256 - fy) + ((CL[c + 1] * (256 - fx) + CL[d + 1] * fx) >> 8) * fy) >> 8;
        const bb = (((CL[a + 2] * (256 - fx) + CL[b + 2] * fx) >> 8) * (256 - fy) + ((CL[c + 2] * (256 - fx) + CL[d + 2] * fx) >> 8) * fy) >> 8;
        if (r + g + bb > 0) addPx(FB, x, y, r, g, bb);
      }
    }
  }
  // the spent channels' smoke, lit again by each flash
  for (let g = 0; g < NGH; g++) {
    const a = s.HA[g];
    if (a === 0) continue;
    const u = a < 40 ? Math.trunc((a * 256) / 40) : Math.trunc(((GLIFE - a) * 256) / (GLIFE - 40));
    const k = (((u * u) >> 8) * (256 + flash * 2)) >> 8;
    // it spreads as it ages, so wider and fainter
    const rr = 300 + Math.trunc((a * 900) / GLIFE);
    const kk = Math.trunc((k * 420) / rr);
    const r = (smk[0] * kk) >> 8, gg = (smk[1] * kk) >> 8, bb = (smk[2] * kk) >> 8;
    const b = g * NGP;
    for (let p = 1; p < s.HN[g]; p++) seg(FB, s.HX[b + p - 1], s.HY[b + p - 1], s.HX[b + p], s.HY[b + p], r, gg, bb, rr);
  }
  // the gaps' puffs
  for (let f = 0; f < NPF; f++) {
    const a = s.PA[f];
    if (a === 0) continue;
    const u = a < 30 ? Math.trunc((a * 256) / 30) : Math.trunc(((PLIFE - a) * 256) / (PLIFE - 30));
    const rr = 300 + Math.trunc((a * 700) / PLIFE);
    const k = Math.trunc((((((u * u) >> 8) * (256 + flash * 2)) >> 8) * 300) / rr);
    const r = (smk[0] * k) >> 8, gg = (smk[1] * k) >> 8, bb = (smk[2] * k) >> 8;
    const b = f * NPP;
    for (let p = 1; p < NPP; p++) seg(FB, s.PX[b + p - 1], s.PY[b + p - 1], s.PX[b + p], s.PY[b + p], r, gg, bb, rr);
  }
  // the floor, catching the flash
  for (let y = FLOOR; y < H; y++)
    for (let x = 0; x < W; x++) {
      const e = y === FLOOR ? 2 : 1;
      addPx(FB, x, y, 10 * e + ((flash * 30 * e) >> 8), 10 * e + ((flash * 26 * e) >> 8), 14 * e + ((flash * 44 * e) >> 8));
    }
  // the ground balls on their poles
  const gy = groundY(s);
  for (let side = -1; side <= 1; side += 2) {
    const gx = groundX(s, side);
    const lit = (flash * (s.bs === side || s.fork ? 200 : 60)) >> 8;
    for (let y = gy + 3; y < FLOOR; y++)
      for (let x = gx - 1; x <= gx; x++) if (x >= 0 && x < W) setPx(FB, x, y, 34 + lit, 36 + lit, 44 + lit);
    ball(FB, gx << 8, gy << 8, 3 << 8, 70, 74, 90, lit);
  }
  // the tower: two insulating posts, the plates, and the gaps with their spheres
  for (let y = YT; y <= YB; y++) {
    for (let side = -1; side <= 1; side += 2) {
      const x = CX + side * 5;
      setPx(FB, x, y, 40, 22, 12);
      setPx(FB, x - side, y, 22, 12, 6);
    }
  }
  for (let k = 0; k <= ns; k++) {
    const y = plateY(s, k);
    // corona creeps over the plates' edges as they charge, more near the top
    const cK = (cor * (96 + Math.trunc((160 * k) / ns))) >> 8;
    let L = (flash * 150) >> 8;
    for (let j = 0; j < ns; j++) if (s.SP[j] > 0) {
      let d = y - gapY(s, j);
      if (d < 0) d = -d;
      L += (LT[d > 127 ? 127 : d] * s.SP[j]) >> 9;
    }
    L = L > 256 ? 256 : L;
    for (let x = CX - 12; x <= CX + 12; x++) {
      const edge = x <= CX - 11 || x >= CX + 11 ? 1 : 0;
      const r = 40 + ((L * 120) >> 8) + ((halo[0] * cK * edge) >> 9);
      const g = 46 + ((L * 110) >> 8) + ((halo[1] * cK * edge) >> 9);
      const b = 60 + ((L * 150) >> 8) + ((halo[2] * cK * edge) >> 9);
      setPx(FB, x, y, r, g, b);
      if (y + 1 < H) setPx(FB, x, y + 1, r >> 1, g >> 1, b >> 1);
    }
    for (let side = -1; side <= 1; side += 2) {
      const x = CX + side * 13;
      addPx(FB, x, y, (halo[0] * cK) >> 9, (halo[1] * cK) >> 9, (halo[2] * cK) >> 9);
    }
  }
  const sx = s.SX, sy = s.SY;
  for (let k = 0; k < ns; k++) {
    const x = gapX(k), y = gapY(s, k);
    const lo = plateY(s, k), hi = plateY(s, k + 1);
    // stems from the plates to the spheres
    for (let yy = hi + 2; yy <= y - 3; yy++) setPx(FB, x, yy, 50, 54, 66);
    for (let yy = y + 3; yy <= lo - 1; yy++) setPx(FB, x, yy, 50, 54, 66);
    const heat = s.SH[k];
    const hr = heat >> 3 > 200 ? 200 : heat >> 3, hg = heat > 900 ? (heat - 900) >> 3 : 0;
    const lit = (s.SP[k] >> 1) + ((flash * 80) >> 8) + ((cor * 50) >> 8);
    ball(FB, (x << 8) + 128, (y << 8) - 256 + 128, 400, 90 + hr, 92 + hg, 108, lit);
    ball(FB, (x << 8) + 128, (y << 8) + 512 + 128, 400, 90 + hr, 92 + hg, 108, lit);
    if (s.SP[k] > 4) {
      const f = s.SP[k];
      sx[0] = (x << 8) + 128 + s.SJ[k * 3];
      sy[0] = (y << 8) - 64;
      sx[1] = (x << 8) + 128 + s.SJ[k * 3 + 1];
      sy[1] = (y << 8) + 128;
      sx[2] = (x << 8) + 128 + s.SJ[k * 3 + 2];
      sy[2] = (y << 8) + 320;
      arc(FB, sx, sy, 0, 3, (core[0] * f) >> 8, (core[1] * f) >> 8, (core[2] * f) >> 8, (halo[0] * f) >> 8, (halo[1] * f) >> 8, (halo[2] * f) >> 8, 160, 560);
    }
  }
  // the top electrode, a ring
  {
    const L = ((flash * 200) >> 8) + (cor >> 2);
    const r2o = (TR + 1) * (TR + 1) * 256, r2i = (TR - 2) * (TR - 2) * 256;
    for (let yy = TY - TR - 2; yy <= TY + TR + 2; yy++)
      for (let xx = TX - TR - 2; xx <= TX + TR + 2; xx++) {
        const dx = (xx << 4) + 8 - (TX << 4) - 8, dy = (yy << 4) + 8 - (TY << 4) - 8;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2o || d2 < r2i) continue;
        const sh = 150 + ((-dx - dy) >> 1);
        const k = (sh < 50 ? 50 : sh) + L;
        setPx(FB, xx, yy, (86 * k) >> 8, (90 * k) >> 8, (108 * k) >> 8);
      }
  }
  // the corona's brushes
  for (let i = 0; i < NST; i++) {
    const n = s.BL[i];
    if (n < 2) continue;
    const w = (cor * (140 + rndPix(s, i))) >> 8;
    const b = i * NSP;
    for (let p = 1; p < n; p++) {
      const f = (w * (n - p)) / n | 0;
      seg(FB, s.BX[b + p - 1], s.BY[b + p - 1], s.BX[b + p], s.BY[b + p], (halo[0] * f) >> 8, (halo[1] * f) >> 8, (halo[2] * f) >> 8, 420);
    }
  }
  // hot metal
  for (let i = 0; i < NFL; i++) {
    const T = s.MT[i];
    if (T <= 0) continue;
    const t = T > 256 ? 256 : T;
    const w = (t * t) >> 8;
    splat(FB, s.MX[i], s.MY[i], w, ((90 + ((t * 150) >> 8)) * w) >> 8, t > 220 ? ((t - 220) * 4 * w) >> 8 : 0);
  }
  // the bolt
  if (s.ph === 2 && bI > 0) {
    const fresh = s.bt <= 14;
    const cw = fresh ? 190 + (ns * 10) : 120;
    const hw = fresh ? 600 + ns * 20 : 380;
    // cooling, its colour slides from the bolt's into the hot air's
    const c0 = fresh ? core : hot, h0 = fresh ? halo : cold;
    arc(FB, s.LX, s.LY, 0, s.bn, (c0[0] * bI) >> 8, (c0[1] * bI) >> 8, (c0[2] * bI) >> 8, (h0[0] * bI) >> 8, (h0[1] * bI) >> 8, (h0[2] * bI) >> 8, cw, hw);
    if (fresh) {
      for (let r = 0; r < s.nb; r++) {
        const f = (bI * 150) >> 8;
        arc(FB, s.RX, s.RY, r * NBP, s.RN[r], (core[0] * f) >> 8, (core[1] * f) >> 8, (core[2] * f) >> 8, (halo[0] * f) >> 8, (halo[1] * f) >> 8, (halo[2] * f) >> 8, 110, 380);
      }
      if (s.fork && s.fn > 1) {
        const f = (bI * 200) >> 8;
        arc(FB, s.FX, s.FY, 0, s.fn, (core[0] * f) >> 8, (core[1] * f) >> 8, (core[2] * f) >> 8, (halo[0] * f) >> 8, (halo[1] * f) >> 8, (halo[2] * f) >> 8, 150, 480);
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}

// the brushes' flicker, from the tick and the brush, without touching the generator
function rndPix(s, i) {
  let h = Math.imul(s.tk + i * 977, 2654435761) >>> 0;
  h ^= h >>> 15;
  return h & 115;
}

// a soft segment, rr its squared radius in 1/256 LED
function seg(FB, x0, y0, x1, y1, r, g, b, rr) {
  const R = rr > 560 ? 2 : 1;
  const dx = x1 - x0, dy = y1 - y0;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const ns = ((ax > ay ? ax : ay) >> 7) + 1;
  for (let k = 0; k < ns; k++) {
    const px = x0 + md(dx, k, ns), py = y0 + md(dy, k, ns);
    const xi = px >> 8, yi = py >> 8;
    for (let yy = yi - R; yy <= yi + R; yy++) {
      if (yy < 0 || yy >= H) continue;
      const ddy = (yy << 8) + 128 - py;
      const dy2 = (ddy * ddy) >> 8;
      for (let xx = xi - R; xx <= xi + R; xx++) {
        if (xx < 0 || xx >= W) continue;
        const ddx = (xx << 8) + 128 - px;
        const d2 = dy2 + ((ddx * ddx) >> 8);
        if (d2 >= rr) continue;
        const v = 256 - ((d2 * 256) / rr | 0);
        maxPx(FB, xx, yy, (r * v) >> 8, (g * v) >> 8, (b * v) >> 8);
      }
    }
  }
}

function splat(FB, x, y, r, g, b) {
  const cx = x - 128, cy = y - 128;
  const x0 = cx >> 8, y0 = cy >> 8, fx = cx & 255, fy = cy & 255;
  for (let dj = 0; dj < 2; dj++) {
    const yy = y0 + dj;
    if (yy < 0 || yy >= H) continue;
    const wy = dj ? fy : 256 - fy;
    for (let di = 0; di < 2; di++) {
      const xx = x0 + di;
      if (xx < 0 || xx >= W) continue;
      const w = ((di ? fx : 256 - fx) * wy) >> 8;
      maxPx(FB, xx, yy, (r * w) >> 7, (g * w) >> 7, (b * w) >> 7);
    }
  }
}
