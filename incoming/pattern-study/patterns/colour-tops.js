// ===== Patternflow pattern =====
// Title:   Colour Tops
// Family:  colourtop
// Idea:    Painted tops spin on a felt table: while one is fast the eye blends each ring of its paint into a single colour, so it is a set of soft concentric rings; as it slows the rings break back into the arms of its paint, it starts to wobble and wander, falls and shows its painted face, and a hand lifts it and spins a fresh one.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: James Clerk Maxwell's colour top (1855), whose spinning discs mix their painted sectors in the eye; the sleeping, wobbling and falling of a spinning top; original code, pattern round 482.
// Round:   482
// ===============================
// @matrix 64x128
// @knobs Tops=-1..1, Spin=0..4, Arms=-1..1, Linger=-1..1
//
// Knob 1: Tops. How many tops share the table: one wide top at -1, four at the opening and seven small ones at 1. Few tops are big and slow to cross the table; many are small and knock into each other.
// Knob 2: Spin. How hard the hand spins them. At 0 a top barely sleeps: it wobbles from the start, shows its arms and soon falls. At the opening a top sleeps in rings for half a minute. At 4 it sleeps long and the table is mostly rings. Turning it gives the tops already spinning a push or a brake.
// Knob 3: Arms. How the tops are painted. At -1 each top is two plain halves with one ring of a third colour, so a fast top is one flat blend and a slow one a pair of half moons. At the opening three arms twist a little and their widths change from the hub to the rim, so a fast top is a smooth run of colours. At 1 six tight spirals are cut into dashes, so a fast top is a target of stripes.
// Knob 4: Linger. How long the eye holds what it sees. At -1 it holds one step, a sixtieth of a second, so even a fast top shows its arms turning; at the opening a quarter of a second, so a fast top is rings and a slow one shows its arms; at 1 a whole second, so only a top near falling shows its paint.
//
// What the picture is. Seen from straight above, a few wooden tops spin on a dark felt table under one lamp at the upper left, each with a painted face, a band of lacquer round its rim, a brass knob on its stem and a shadow down and to the right. A fast top sleeps: it stands upright and still, and the eye blends what passes under each point of its face during a quarter of a second, so its paint becomes rings. It loses spin to the table and the air. Below about three quarters of a turn a second it can no longer stand: it leans, the lean grows, the stem circles as it precesses, faster as it slows, and its tip rolls so it wanders in small loops. Its face tilts into an ellipse with its side showing below it, and the lacquer flashes when the face turns toward the lamp. When the lean passes forty degrees it falls onto its rim, rolls round a little and lies still at sixty degrees with its paint showing. After a few seconds a hand lifts it away, and a moment later a fresh top drops onto a free place, spun hard, leaning a little until it rises upright. Tops that touch clack apart, kicked sideways by each other's spinning rims.
// The model. Each top is a tip position, a velocity, a spin and its phase, a lean and the direction of the lean, and a small nutation. Everything is integers, 60 steps a second. Spin falls by a fixed part each step and more when the top leans; while it is above the critical spin the lean decays, and below it the lean grows with the shortfall and with itself. Precession goes as one over the spin. The face is drawn by turning each LED into the face's own polar coordinates through one table, and its colour is the exact average of the paint over the arc of the face that passed that LED while the eye held it: in each ring the paint is three runs within one arm's period, so the average is a difference of piecewise linear sums, with no table per top.
// What is not exact. The eye is a box average over a fixed time, the lean and the precession follow rules of thumb rather than the equations of a heavy top, the shadow is a circle, and the tops never fall off the table.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const MAXT = 7; // tops at most
const S = 40; // the polar table's half width
const PW = 2 * S + 1;
const EDGE = 200; // the rim's radius in the polar table's radius units
const HUB = 20; // the hub's, under the stem's knob
const BAND = 188; // where the lacquer band starts
const NR = 16; // painted rings
const WC = 820; // the critical spin, 65536ths of a turn a step (0.75 turns a second)
const FALL = 7300; // the lean a top falls at, 65536ths of a turn (40 degrees)
const REST = 10900; // the lean a fallen top lies at (60 degrees)
const PRE = 300; // steps run before the first frame
// the lamp, Q14: up and to the left of the table, and the half vector toward the eye above
const LX = -6881;
const LY = -8192;
const LZ = 12452;
const HX = -3670;
const HY = -4358;
const HZ = 15352;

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
// angles are 65536ths of a turn
const sinA = (a) => SIN[(a >> 4) & 4095];
const cosA = (a) => SIN[((a >> 4) + 1024) & 4095];

function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the arctangent of t/256 for t in 0..256, in 4096ths of a turn
const ATN = new Int32Array(257);
{
  let k = 0;
  for (let t = 0; t <= 256; t++) {
    // tan(k) = SIN[k] / SIN[1024 - k]; the first k whose tangent reaches t/256
    while (k < 512 && SIN[k] * 256 < t * SIN[1024 - k]) k++;
    ATN[t] = k;
  }
}

// the angle of (x, y) in 65536ths of a turn, counted from +x toward +y
function iatan2(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) a = ATN[Math.trunc((ay * 256) / ax)] << 4;
  else a = 16384 - (ATN[Math.trunc((ax * 256) / ay)] << 4);
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
}

// each point of the polar table: its radius (EDGE at the rim) and its angle in 256ths of a turn
const POLR = new Uint8Array(PW * PW);
const POLA = new Uint8Array(PW * PW);
for (let v = -S; v <= S; v++) {
  for (let u = -S; u <= S; u++) {
    const k = (v + S) * PW + (u + S);
    const d2 = u * u + v * v;
    const r = (isqrt(d2 * 100) + 1) >> 1; // 5 times the distance, rounded
    POLR[k] = r > 255 ? 255 : r;
    POLA[k] = (iatan2(v, u) >> 8) & 255;
  }
}
// the painted ring of each radius, 254 on the hub and 255 on the lacquer band and beyond
const RING = new Uint8Array(256);
for (let r = 0; r < 256; r++) RING[r] = r < HUB ? 254 : r >= BAND ? 255 : Math.floor(((r - HUB) * NR) / (BAND - HUB));

// the lacquer's highlight across its spot, by squared distance in 64ths of the spot's radius squared
const SPOT = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  const t = 64 - i; // 0 at the edge
  SPOT[i] = Math.floor((t * t * t) / 1024); // 0..256
}

// paints: a strong colour, a light one and a dark one for the face, the lacquer band and the stem's knob
const PAL = [
  [196, 40, 32, 246, 234, 204, 24, 22, 28, 232, 176, 48, 196, 150, 72],
  [30, 64, 180, 250, 226, 70, 14, 18, 44, 200, 40, 40, 210, 170, 90],
  [24, 130, 76, 240, 240, 232, 66, 12, 20, 238, 220, 180, 200, 160, 80],
  [180, 30, 110, 250, 222, 232, 38, 14, 58, 30, 150, 150, 190, 140, 70],
  [220, 110, 20, 250, 232, 160, 50, 26, 14, 36, 70, 180, 150, 110, 60],
  [200, 32, 32, 244, 242, 236, 20, 20, 24, 236, 226, 200, 210, 170, 90],
  [24, 150, 160, 224, 246, 240, 12, 36, 52, 240, 120, 40, 200, 160, 80],
  [104, 50, 176, 228, 216, 250, 28, 12, 38, 240, 236, 226, 196, 150, 72],
];
const NPAL = 8;

const BG = new Uint8Array(W * H * 3); // the felt under the lamp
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

// a top: where its tip stands and how it moves (4096ths of an LED), its size (256ths), spin and phase,
// lean and its direction, nutation, what it is doing, and its paint
function newTop() {
  return {
    mode: 0, // 0 empty, 1 dropping on, 2 spinning, 3 falling, 4 lying, 5 lifted away
    tm: 0, // steps in this mode
    wait: 0, // steps until the next thing happens
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r8: 2560,
    w: 0, // spin, 65536ths of a turn a step, signed
    ph: 0, // the spin's phase
    th: 0, // lean
    ps: 0, // the lean's direction
    hd: 0, // the way it creeps while it sleeps
    wf: 0, // the spin's loss carried below a step, 65536ths
    nut: 0, // nutation's size
    nph: 0, // and phase
    al: 0, // how much of it shows, 0..256
    pal: 0,
    perm: 0, // which colour is which in the paint
    flip: 0, // the paint's runs read from the rim in
    kx: 0, // an extra arm
    twq: 256, // the twist's share, 256ths
    tsg: 1, // and its sense
    hard: 256, // this top's own spin, 256ths of the hand's
    k: 3, // arms
    tw: 0, // twist, 65536ths of a turn for each unit of radius
    bA: new Int32Array(NR), // the runs' ends in each ring, 65536ths of an arm's period
    bB: new Int32Array(NR),
  };
}

function newState() {
  const tops = [];
  for (let i = 0; i < MAXT; i++) tops.push(newTop());
  return {
    seed: 1,
    init: false,
    tacc: 0,
    n: 0,
    tops,
    clackT: 0, // the clack's glint: steps left, and where (256ths of an LED)
    clackX: 0,
    clackY: 0,
    w0: 0, // the hand's spin
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    k3Was: -99999,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const countOf = (st) => 1 + (((st.k1 + 4096) * 6 + 4096) >> 13);
const RADII = [0, 7168, 6144, 4864, 3840, 3712, 3456, 3200]; // 256ths of an LED, by count
const handOf = (st) => 880 + Math.trunc((st.k2 * 2833) / 8192); // a fresh top's spin
// the eye's hold, 16ths of a step
const eyeOf = (st) => (st.k4 < 0 ? 192 + ((st.k4 * 176) >> 12) : 192 + ((st.k4 * 832) >> 12));

// the paint of one top: its arms, twist and the runs of its three colours in each ring
function paint(st, t) {
  const a = st.k3; // -4096 halves .. 0 pinwheel .. 4096 dashes
  const kb = 1 + (((a + 4096) * 5) >> 13);
  t.k = kb === 1 ? 1 : kb + t.kx;
  let tw = a < 0 ? ((a + 4096) * 115) >> 12 : 115 + ((a * 278) >> 12);
  t.tw = (((tw * t.twq) >> 8) * t.tsg) | 0;
  for (let r = 0; r < NR; r++) {
    const q = t.flip ? NR - 1 - r : r;
    const u = (q * 2 + 1) * 2048; // the ring's middle, 65536ths of the way to the rim
    // halves: two even halves, with the third colour as one ring
    let hA = 32768;
    let hB = 65536;
    if (q === 9 || q === 10) {
      hA = 0;
      hB = 0;
    }
    // pinwheel: the first colour narrows toward the rim, the second widens
    const pA = 40632 - ((u * 32768) >> 16);
    const pB = pA + 11796 + ((u * 20972) >> 16);
    // dashes: bands of rings alternate between two blends
    const band = Math.floor(q / 3) & 1;
    const dA = band ? 6554 : 55706;
    const dB = band ? 6554 : 65536;
    let fA;
    let fB;
    if (a < 0) {
      const m = a + 4096;
      fA = hA + (((pA - hA) * m) >> 12);
      fB = hB + (((pB - hB) * m) >> 12);
    } else {
      fA = pA + (((dA - pA) * a) >> 12);
      fB = pB + (((dB - pB) * a) >> 12);
    }
    if (fA < 0) fA = 0;
    if (fB < fA) fB = fA;
    if (fB > 65536) fB = 65536;
    t.bA[r] = fA;
    t.bB[r] = fB;
  }
}

// each top's own place on the table: down the panel in a zigzag, LEDs
const SLOTX = [
  [32], [30, 34], [20, 44, 20], [19, 45, 19, 45], [16, 48, 16, 48, 16], [15, 49, 15, 49, 15, 49], [14, 50, 14, 50, 14, 50, 14],
];

function place(st, i) {
  const t = st.tops[i];
  for (let tries = 0; tries < 16; tries++) {
    const r = t.r8 >> 8;
    let x;
    let y;
    if (tries < 4) {
      // its own place first, a little off
      x = (SLOTX[st.n - 1][i] - 3 + rndInt(st, 7)) * 4096 + rndInt(st, 4096);
      y = (Math.trunc(((i * 2 + 1) * H) / (st.n * 2)) - 3 + rndInt(st, 7)) * 4096 + rndInt(st, 4096);
    } else {
      x = (r + 1 + rndInt(st, W - 2 * r - 2)) * 4096 + rndInt(st, 4096);
      y = (r + 1 + rndInt(st, H - 2 * r - 2)) * 4096 + rndInt(st, 4096);
    }
    const lo = (r + 1) << 12;
    if (x < lo) x = lo;
    if (x > (W << 12) - lo) x = (W << 12) - lo;
    if (y < lo) y = lo;
    if (y > (H << 12) - lo) y = (H << 12) - lo;
    let ok = true;
    for (let j = 0; j < st.n; j++) {
      const o = st.tops[j];
      if (j === i || o.mode === 0) continue;
      const dx = (o.x - x) >> 4;
      const dy = (o.y - y) >> 4;
      const rr = o.r8 + t.r8 + 512;
      if (dx * dx + dy * dy < rr * rr) {
        ok = false;
        break;
      }
    }
    if (ok) {
      t.x = x;
      t.y = y;
      return true;
    }
  }
  return false;
}

// a fresh top drops onto the table, spun
function launch(st, i) {
  const t = st.tops[i];
  t.r8 = (RADII[st.n] * (226 + rndInt(st, 46))) >> 8;
  if (!place(st, i)) {
    t.mode = 0;
    t.wait = 30;
    return;
  }
  t.pal = rndInt(st, NPAL);
  t.perm = rndInt(st, 2);
  t.flip = rndInt(st, 2);
  t.kx = rndInt(st, 2);
  t.twq = 200 + rndInt(st, 112);
  t.tsg = rndInt(st, 2) ? 1 : -1;
  t.hard = 218 + rndInt(st, 76);
  if (rndInt(st, 8) === 0) t.hard = 372; // now and then a hard spin
  paint(st, t);
  t.mode = 1;
  t.tm = 0;
  t.vx = 0;
  t.vy = 0;
  t.w = ((st.w0 * t.hard) >> 8) * (rndInt(st, 2) ? 1 : -1);
  t.ph = rndInt(st, 65536);
  t.th = 1500 + rndInt(st, 1500);
  t.ps = rndInt(st, 65536);
  t.hd = rndInt(st, 65536);
  t.nut = 900;
  t.nph = 0;
  t.al = 0;
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.n = countOf(st);
  st.w0 = handOf(st);
  st.k3Was = st.k3;
  st.clackT = 0;
  for (let i = 0; i < MAXT; i++) {
    const t = st.tops[i];
    t.mode = 0;
    t.wait = 0;
  }
  // the tops start at different ages, one in each share of a life, in a shuffled order
  const off = rndInt(st, st.n);
  for (let i = 0; i < st.n; i++) {
    launch(st, i);
    const t = st.tops[i];
    if (t.mode !== 1) continue;
    t.mode = 2;
    t.al = 256;
    t.th = 300;
    t.nut = 200;
    const life = Math.trunc((((i + off) % st.n) * 256 + rndInt(st, 256)) / st.n); // 0 just spun .. 255 near falling
    const sg = t.w < 0 ? -1 : 1;
    const top = (st.w0 * t.hard) >> 8;
    const low = (WC * 300) >> 8;
    const aw = top - (((top - low) * life) >> 8);
    t.w = sg * (aw > 60 ? aw : 60);
    if (aw < WC) t.th = 300 + (((WC - aw) * 9) >> 0);
  }
  for (let s = 0; s < PRE; s++) step(st);
}

function setCount(st) {
  const n = countOf(st);
  if (n === st.n) return;
  begin(st);
}

function setPaint(st) {
  if (st.k3 === st.k3Was) return;
  st.k3Was = st.k3;
  for (let i = 0; i < st.n; i++) if (st.tops[i].mode !== 0) paint(st, st.tops[i]);
}

function setSpin(st) {
  const w0 = handOf(st);
  if (w0 === st.w0) return;
  // the hand gives the tops already spinning a push or a brake
  for (let i = 0; i < st.n; i++) {
    const t = st.tops[i];
    if (t.mode === 1 || t.mode === 2) t.w = Math.trunc((t.w * w0) / st.w0);
  }
  st.w0 = w0;
}

function step(st) {
  const n = st.n;
  for (let i = 0; i < n; i++) {
    const t = st.tops[i];
    t.tm++;
    if (t.mode === 0) {
      if (t.wait > 0) t.wait--;
      else launch(st, i);
      continue;
    }
    const aw = t.w < 0 ? -t.w : t.w;
    const sg = t.w < 0 ? -1 : 1;
    if (t.mode === 1 || t.mode === 2) {
      if (t.mode === 1) {
        t.al += 16;
        if (t.al >= 256) {
          t.al = 256;
          t.mode = 2;
          t.tm = 0;
        }
      }
      // spin lost to the table and the air, more when leaning
      t.wf += aw * 44;
      let nw = aw - (t.wf >> 16) - (t.th >> 10);
      t.wf &= 65535;
      if (nw < 0) nw = 0;
      t.w = sg * nw;
      if (aw > WC) {
        t.th -= (t.th >> 7) + 1; // a sleeping top rises
        if (t.th < 0) t.th = 0;
      } else t.th += ((WC - aw) >> 4) + (t.th >> 9) + 2;
      t.nut -= (t.nut >> 7) + (t.nut > 0 ? 1 : 0);
      if (t.nut < 0) t.nut = 0;
      let pr = Math.trunc(520000 / (aw + 200));
      if (pr > 1100) pr = 1100;
      t.ps = (t.ps + sg * pr) & 65535;
      t.nph = (t.nph + ((aw * 3) >> 1) + 400) & 65535;
      // the tip rolls across the lean, so a leaning top wanders in loops
      const roll = (t.th * aw) >> 13; // 4096ths of an LED a step
      // and no tip is quite sharp: a top creeps on a slow curve, faster the faster it spins
      t.hd = (t.hd + rndInt(st, 1025) - 512) & 65535;
      const creep = aw >> 6;
      t.vx += (((-sinA(t.ps) * roll) >> 14) * sg + ((cosA(t.hd) * creep) >> 14) - t.vx) >> 4;
      t.vy += (((cosA(t.ps) * roll) >> 14) * sg + ((sinA(t.hd) * creep) >> 14) - t.vy) >> 4;
      // and the felt is not quite flat
      t.vx += rndInt(st, 9) - 4;
      t.vy += rndInt(st, 9) - 4;
      if (t.mode === 2 && t.th >= FALL) {
        t.mode = 3;
        t.tm = 0;
      }
    } else if (t.mode === 3) {
      // it falls onto its rim and rolls round on it a little
      t.th += (REST - t.th) >> 3;
      t.w = aw < 16 ? 0 : sg * ((aw * 15) >> 4);
      let pr = (aw * 3) >> 2;
      t.ps = (t.ps + sg * pr) & 65535;
      t.nut = 0;
      if (t.tm > 40) {
        t.mode = 4;
        t.tm = 0;
        t.wait = 150 + rndInt(st, 180);
      }
    } else if (t.mode === 4) {
      t.th = REST;
      t.w = aw < 16 ? 0 : sg * ((aw * 7) >> 3);
      if (--t.wait <= 0) {
        t.mode = 5;
        t.tm = 0;
      }
    } else if (t.mode === 5) {
      t.al -= 12;
      if (t.al <= 0) {
        t.al = 0;
        t.mode = 0;
        t.wait = 30 + rndInt(st, 150);
      }
    }
    t.ph = (t.ph + t.w) & 65535;
    t.vx -= t.vx >> 5;
    t.vy -= t.vy >> 5;
    t.x += t.vx;
    t.y += t.vy;
    // the table's edges
    const lo = ((t.r8 + 256) << 4);
    if (t.x < lo) {
      t.x = lo;
      if (t.vx < 0) t.vx = -t.vx >> 1;
      if (cosA(t.hd) < 0) t.hd = (32768 - t.hd) & 65535;
    }
    if (t.x > (W << 12) - lo) {
      t.x = (W << 12) - lo;
      if (t.vx > 0) t.vx = -t.vx >> 1;
      if (cosA(t.hd) > 0) t.hd = (32768 - t.hd) & 65535;
    }
    if (t.y < lo) {
      t.y = lo;
      if (t.vy < 0) t.vy = -t.vy >> 1;
      if (sinA(t.hd) < 0) t.hd = -t.hd & 65535;
    }
    if (t.y > (H << 12) - lo) {
      t.y = (H << 12) - lo;
      if (t.vy > 0) t.vy = -t.vy >> 1;
      if (sinA(t.hd) > 0) t.hd = -t.hd & 65535;
    }
  }
  // tops that touch clack apart
  for (let i = 0; i < n; i++) {
    const a = st.tops[i];
    if (a.mode < 2 || a.mode > 4) continue;
    for (let j = i + 1; j < n; j++) {
      const b = st.tops[j];
      if (b.mode < 2 || b.mode > 4) continue;
      const dx = (b.x - a.x) >> 4; // 256ths
      const dy = (b.y - a.y) >> 4;
      const rr = a.r8 + b.r8;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = isqrt(d2) || 1;
      const nx = Math.trunc((dx * 4096) / d); // Q12
      const ny = Math.trunc((dy * 4096) / d);
      const push = ((rr - d) << 4) >> 1; // 4096ths, each
      a.x -= (nx * push) >> 12;
      a.y -= (ny * push) >> 12;
      b.x += (nx * push) >> 12;
      b.y += (ny * push) >> 12;
      const vn = (((b.vx - a.vx) * nx) >> 12) + (((b.vy - a.vy) * ny) >> 12);
      if (vn < 0) {
        const imp = (-vn * 13) >> 4;
        a.vx -= (nx * imp) >> 12;
        a.vy -= (ny * imp) >> 12;
        b.vx += (nx * imp) >> 12;
        b.vy += (ny * imp) >> 12;
      }
      // the spinning rims kick each other sideways
      const rub = ((a.w * (a.r8 >> 8)) + (b.w * (b.r8 >> 8))) >> 9;
      const kick = rub > 96 ? 96 : rub < -96 ? -96 : rub;
      a.vx += (ny * kick) >> 12;
      a.vy -= (nx * kick) >> 12;
      b.vx -= (ny * kick) >> 12;
      b.vy += (nx * kick) >> 12;
      if (vn < -40) {
        if (a.mode === 2) {
          a.nut = 1800;
          a.th += 400;
          a.w -= a.w >> 5;
        }
        if (b.mode === 2) {
          b.nut = 1800;
          b.th += 400;
          b.w -= b.w >> 5;
        }
        st.clackT = 9;
        st.clackX = (a.x >> 4) + ((nx * a.r8) >> 12);
        st.clackY = (a.y >> 4) + ((ny * a.r8) >> 12);
      }
    }
  }
  if (st.clackT > 0) st.clackT--;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    makeFelt();
    begin(st);
  }
  setCount(st);
  setSpin(st);
  setPaint(st);
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

// dark felt, lighter in the lamp's pool, with a faint nap
function makeFelt() {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - 18;
      const dy = y - 34;
      let d = dx * dx + ((dy * dy * 3) >> 2); // the pool, a little long
      let p = 256 - Math.trunc((d * 256) / 9000);
      if (p < 0) p = 0;
      p = (p * p) >> 8;
      const nap = ((Math.imul(x * 73 + y * 151, 2654435761) >>> 24) & 7) - 3;
      const k = (y * W + x) * 3;
      BG[k] = 12 + ((26 * p) >> 8) + nap;
      BG[k + 1] = 30 + ((50 * p) >> 8) + nap;
      BG[k + 2] = 38 + ((48 * p) >> 8) + nap;
    }
  }
}

// which paint colour each run takes, by the top's order: the strong one is always the middle run, so the light and the dark never share a ring's blend
const PERM = [1, 0, 2, 2, 0, 1];
const FC = new Int32Array(9); // this top's three face colours
const INV = new Int32Array(NR); // the eye's arc in each ring: its reciprocal
const SPN = new Int32Array(NR); // and its width
const SHF = new Int32Array(NR); // and the shift that keeps it below 65536

// lays a colour over the frame at one LED, a in 256ths
function blend(kk, cr, cg, cb, a) {
  if (a === 256) {
    FB[kk] = cr;
    FB[kk + 1] = cg;
    FB[kk + 2] = cb;
    return;
  }
  FB[kk] += ((cr - FB[kk]) * a) >> 8;
  FB[kk + 1] += ((cg - FB[kk + 1]) * a) >> 8;
  FB[kk + 2] += ((cb - FB[kk + 2]) * a) >> 8;
}

function shadow(st, t) {
  // the face stands about half its radius above the felt; the shadow falls away from the lamp
  let hf = 256;
  if (t.mode === 1) hf = 256 + (((256 - t.al) * 384) >> 8);
  else if (t.mode === 5) hf = 256 + (((256 - t.al) * 384) >> 8);
  const lean = (((t.r8 * 115) >> 8) * sinA(t.th)) >> 14; // 256ths
  const up = ((((t.r8 * 115) >> 8) * cosA(t.th)) >> 14) * hf >> 8;
  const sx = (t.x >> 4) + ((lean * cosA(t.ps)) >> 14) + ((up * 9045) >> 14);
  const sy = (t.y >> 4) + ((lean * sinA(t.ps)) >> 14) + ((up * 10770) >> 14);
  const r = t.r8 + ((hf - 256) * t.r8 >> 9);
  const r2 = (r >> 4) * (r >> 4); // 16ths squared
  const soft = (((r + 512) >> 4) * ((r + 512) >> 4)) - r2;
  let dark = (150 * t.al) >> 8;
  if (hf > 256) dark = (dark * 256) / hf | 0;
  // where the face will cover its own shadow whole, the shadow is not worked out
  let core2 = -1;
  let fx = 0;
  let fy = 0;
  if (t.al === 256) {
    let th = t.th + ((t.nut * sinA(t.nph)) >> 14);
    if (th < 0) th = 0;
    if (th > 12000) th = 12000;
    const fl = (((t.r8 * 115) >> 8) * sinA(th)) >> 14;
    fx = (t.x >> 4) + ((fl * cosA(t.ps)) >> 14);
    fy = (t.y >> 4) + ((fl * sinA(t.ps)) >> 14);
    const rc = (((((t.r8 * cosA(th)) >> 14) * 215) >> 8) >> 4); // 84% of the face's narrow half, 16ths
    core2 = rc * rc;
  }
  const x0 = Math.max(0, (sx - r - 512) >> 8);
  const x1 = Math.min(W - 1, (sx + r + 512) >> 8);
  const y0 = Math.max(0, (sy - r - 512) >> 8);
  const y1 = Math.min(H - 1, (sy + r + 512) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = ((y << 8) + 128 - sy) >> 4;
    const fdy = ((y << 8) + 128 - fy) >> 4;
    const fdy2 = fdy * fdy;
    for (let x = x0; x <= x1; x++) {
      const dx = ((x << 8) + 128 - sx) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2 + soft) continue;
      const fdx = ((x << 8) + 128 - fx) >> 4;
      if (fdx * fdx + fdy2 < core2) continue;
      let f = dark;
      if (d2 > r2) f = (dark * (r2 + soft - d2)) / soft | 0;
      const k = (y * W + x) * 3;
      FB[k] = (FB[k] * (256 - f)) >> 8;
      FB[k + 1] = (FB[k + 1] * (256 - f)) >> 8;
      FB[k + 2] = (FB[k + 2] * (256 - f)) >> 8;
    }
  }
}

function face(st, t) {
  const r8 = t.r8;
  let th = t.th + ((t.nut * sinA(t.nph)) >> 14);
  if (th < 0) th = 0;
  if (th > 12000) th = 12000;
  const sT = sinA(th);
  const cT = cosA(th);
  const cP = cosA(t.ps);
  const sP = sinA(t.ps);
  const fh = (r8 * 115) >> 8; // the face's height above the felt
  const lean = (fh * sT) >> 14;
  const cx = (t.x >> 4) + ((lean * cP) >> 14);
  const cy = (t.y >> 4) + ((lean * sP) >> 14);
  const kU = Math.floor((S * 1073741824) / (r8 * cT));
  const kV = Math.floor((S * 65536) / r8);
  const side = Math.trunc((sT * 6554) / cT) >> 10; // the side's width in table units
  const aaM = Math.floor((r8 * 65536) / 200);
  // light on the face: its normal against the lamp, and the lacquer's flash
  const nx = (sT * cP) >> 14;
  const ny = (sT * sP) >> 14;
  const nL = ((nx * LX) >> 14) + ((ny * LY) >> 14) + ((cT * LZ) >> 14);
  const shade = 150 + ((nL * 106) >> 14);
  let nH = ((nx * HX) >> 14) + ((ny * HY) >> 14) + ((cT * HZ) >> 14);
  if (nH < 0) nH = 0;
  for (let i = 0; i < 5; i++) nH = (nH * nH) >> 14; // to the 32nd
  const gloss = (nH * 200) >> 14;
  const spx = cx + ((r8 * -98) >> 8) - ((nx * r8 * 2) >> 14);
  const spy = cy + ((r8 * -117) >> 8) - ((ny * r8 * 2) >> 14);
  const sr = (r8 * 150) >> 8; // the spot's radius
  const spK = Math.floor((64 * 65536) / (((sr >> 4) * (sr >> 4)) || 1));
  // the eye's arc, in 65536ths of an arm's period, and its least width in each ring (about an LED)
  const aw = t.w < 0 ? -t.w : t.w;
  const k = t.k;
  const span = (aw * eyeOf(st) * k) >> 4;
  for (let r = 0; r < NR; r++) {
    const rho = HUB + Math.floor(((r * 2 + 1) * (BAND - HUB)) / (NR * 2)); // the ring's middle
    let mn = Math.floor((k * 10430 * 200 * 256) / (rho * r8));
    if (mn > 65536 * k) mn = 65536 * k;
    const e = span > mn ? span : mn;
    SPN[r] = e;
    // the weights come from a reciprocal of the arc, kept to at least nine bits
    let sh = 0;
    while (e >> sh > 65535) sh++;
    SHF[r] = sh;
    INV[r] = Math.floor(16777216 / (e >> sh));
  }
  const rim = PAL[t.pal];
  for (let c = 0; c < 3; c++) {
    const o = PERM[t.perm * 3 + c] * 3;
    FC[c * 3] = rim[o];
    FC[c * 3 + 1] = rim[o + 1];
    FC[c * 3 + 2] = rim[o + 2];
  }
  const al = t.al;
  const ext = r8 + ((((r8 * 41) >> 8) * sT) >> 14) + 384;
  const x0 = Math.max(0, (cx - ext) >> 8);
  const x1 = Math.min(W - 1, (cx + ext) >> 8);
  const y0 = Math.max(0, (cy - ext) >> 8);
  const y1 = Math.min(H - 1, (cy + ext) >> 8);
  const base = (t.ps - t.ph) & 65535;
  // the polar table's coordinates step by these for each LED across, in 65536ths of a table unit
  const dTU = (cP * kU) >> 6;
  const dTV = (-sP * kV) >> 6;
  const tw = t.tw;
  const fwd = t.w >= 0;
  // the face's colours in the lamp's light
  const c6 = (FC[6] * shade) >> 8;
  const c7 = (FC[7] * shade) >> 8;
  const c8 = (FC[8] * shade) >> 8;
  const aR = ((FC[0] * shade) >> 8) - c6;
  const aG = ((FC[1] * shade) >> 8) - c7;
  const aB = ((FC[2] * shade) >> 8) - c8;
  const bR = ((FC[3] * shade) >> 8) - c6;
  const bG = ((FC[4] * shade) >> 8) - c7;
  const bB2 = ((FC[5] * shade) >> 8) - c8;
  const hubR = ((rim[12] >> 1) * shade) >> 8;
  const hubG = ((rim[13] >> 1) * shade) >> 8;
  const hubB = ((rim[14] >> 1) * shade) >> 8;
  const bandR = (rim[9] * shade) >> 8;
  const bandG = (rim[10] * shade) >> 8;
  const bandB = (rim[11] * shade) >> 8;
  const sideR = (rim[9] * 96) >> 8;
  const sideG = (rim[10] * 96) >> 8;
  const sideB = (rim[11] * 96) >> 8;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy;
    const ey = ((y << 8) + 128 - spy) >> 4;
    const eyy = ey * ey;
    const gRow = gloss > 0 && eyy * spK < 4194304; // the lacquer's spot reaches this row
    const dx0 = (x0 << 8) + 128 - cx;
    let TU = ((dx0 * cP + dy * sP) >> 14) * kU;
    let TV = ((dy * cP - dx0 * sP) >> 14) * kV;
    for (let x = x0; x <= x1; x++, TU += dTU, TV += dTV) {
      const tv = TV >> 16;
      if (tv < -S || tv > S) continue;
      const tu = TU >> 16;
      let rq = 255;
      let ia = 0;
      if (tu >= -S && tu <= S) {
        const idx = (tv + S) * PW + tu + S;
        rq = POLR[idx];
        ia = POLA[idx];
      }
      let cr;
      let cg;
      let cb;
      let a;
      if (rq <= EDGE + 3) {
        const ring = RING[rq];
        if (ring === 254) {
          cr = hubR;
          cg = hubG;
          cb = hubB;
        } else if (ring === 255) {
          cr = bandR;
          cg = bandG;
          cb = bandB;
        } else {
          // the paint that passed this LED while the eye held it
          const ang = ((ia << 8) + base - rq * tw) & 65535;
          const A0 = ang * k;
          const e = SPN[ring];
          const s0 = fwd ? A0 : A0 - e;
          const s1 = s0 + e;
          const bA = t.bA[ring];
          const lb = t.bB[ring] - bA;
          // each colour's share of the arc: whole periods crossed, then the two ends' partial runs
          const dq = (s1 >> 16) - (s0 >> 16);
          const r0 = s0 & 65535;
          const r1 = s1 & 65535;
          const gb0 = r0 - bA;
          const gb1 = r1 - bA;
          const nA = dq * bA + (r1 < bA ? r1 : bA) - (r0 < bA ? r0 : bA);
          const nB = dq * lb + (gb1 < 0 ? 0 : gb1 > lb ? lb : gb1) - (gb0 < 0 ? 0 : gb0 > lb ? lb : gb0);
          const wv = INV[ring];
          const sh = SHF[ring];
          const wA = ((nA >> sh) * wv) >> 16;
          const wB = ((nB >> sh) * wv) >> 16;
          // the rest is the third colour: (wA A + wB B + (256 - wA - wB) C) / 256
          cr = c6 + ((wA * aR + wB * bR) >> 8);
          cg = c7 + ((wA * aG + wB * bG) >> 8);
          cb = c8 + ((wA * aB + wB * bB2) >> 8);
        }
        if (gRow) {
          const ex = ((x << 8) + 128 - spx) >> 4;
          const si = ((ex * ex + eyy) * spK) >> 16;
          if (si < 64) {
            const g = (SPOT[si] * gloss) >> 8;
            cr += (g * 255) >> 8;
            cg += (g * 244) >> 8;
            cb += (g * 220) >> 8;
          }
        }
        a = rq >= EDGE - 12 ? 128 + (((EDGE - rq) * aaM) >> 16) : 256;
      } else if (side > 0) {
        // the side of the disc, under the face where it leans down
        const tu = TU >> 16;
        const tu2 = tu + side;
        if (tu2 < -S || tu2 > S) continue;
        const rq2 = POLR[(tv + S) * PW + tu2 + S];
        if (rq2 > EDGE + 3) continue;
        cr = sideR;
        cg = sideG;
        cb = sideB;
        a = rq2 >= EDGE - 12 ? 128 + (((EDGE - rq2) * aaM) >> 16) : 256;
      } else continue;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      if (al !== 256) a = (a * al) >> 8;
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
      blend((y * W + x) * 3, cr, cg, cb, a);
    }
  }
  // the stem's brass knob, higher than the face, so it swings wider as the top leans
  const sh = fh + ((r8 * 51) >> 8);
  const sl = (sh * sT) >> 14;
  const kx = (t.x >> 4) + ((sl * cP) >> 14);
  const ky = (t.y >> 4) + ((sl * sP) >> 14);
  let kr = (r8 * 33) >> 8;
  if (kr < 420) kr = 420;
  const kr2 = (kr >> 4) * (kr >> 4);
  const ke = (((kr + 256) >> 4) * ((kr + 256) >> 4)) - kr2;
  const gx = kx - ((kr * 98) >> 8);
  const gy = ky - ((kr * 117) >> 8);
  const gr = ((kr * 150) >> 8) >> 4;
  const gr2 = gr * gr || 1;
  for (let y = Math.max(0, (ky - kr - 256) >> 8); y <= Math.min(H - 1, (ky + kr + 256) >> 8); y++) {
    for (let x = Math.max(0, (kx - kr - 256) >> 8); x <= Math.min(W - 1, (kx + kr + 256) >> 8); x++) {
      const dx = ((x << 8) + 128 - kx) >> 4;
      const dy = ((y << 8) + 128 - ky) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= kr2 + ke) continue;
      let a = d2 <= kr2 ? 256 : ((kr2 + ke - d2) * 256) / ke | 0;
      a = (a * al) >> 8;
      const ex = ((x << 8) + 128 - gx) >> 4;
      const ey = ((y << 8) + 128 - gy) >> 4;
      let g = 256 - (((ex * ex + ey * ey) * 256) / gr2 | 0);
      if (g < 0) g = 0;
      const lit = 120 + ((136 * (d2 < kr2 ? kr2 - d2 : 0)) / kr2 | 0);
      let cr = ((rim[12] * lit) >> 8) + ((g * 200) >> 8);
      let cg = ((rim[13] * lit) >> 8) + ((g * 190) >> 8);
      let cb = ((rim[14] * lit) >> 8) + ((g * 160) >> 8);
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
      blend((y * W + x) * 3, cr, cg, cb, a);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  FB.set(BG);
  const n = st.n;
  for (let i = 0; i < n; i++) if (st.tops[i].mode !== 0) shadow(st, st.tops[i]);
  // lying tops first, then the spinning ones, then any in the hand
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      const t = st.tops[i];
      const m = t.mode;
      const p = m === 3 || m === 4 ? 0 : m === 2 ? 1 : m === 0 ? -1 : 2;
      if (p === pass) face(st, t);
    }
  }
  // the clack's glint
  if (st.clackT > 0) {
    const g = st.clackT * 28;
    const cx = st.clackX;
    const cy = st.clackY;
    for (let y = Math.max(0, (cy >> 8) - 1); y <= Math.min(H - 1, (cy >> 8) + 1); y++) {
      for (let x = Math.max(0, (cx >> 8) - 1); x <= Math.min(W - 1, (cx >> 8) + 1); x++) {
        const dx = ((x << 8) + 128 - cx) >> 4;
        const dy = ((y << 8) + 128 - cy) >> 4;
        let f = 256 - (((dx * dx + dy * dy) * 256) >> 10);
        if (f <= 0) continue;
        f = (f * g) >> 8;
        const kk = (y * W + x) * 3;
        FB[kk] += ((255 - FB[kk]) * f) >> 8;
        FB[kk + 1] += ((250 - FB[kk + 1]) * f) >> 8;
        FB[kk + 2] += ((230 - FB[kk + 2]) * f) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 3;
      display.setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  }
}
