// ===== Patternflow pattern =====
// Title:   Propeller
// Family:  propeller
// Idea:    A white dwarf spinning far faster than its gas can orbit throws away the stream its red companion pours onto it: the gas falls from the companion's tip, is caught by the spinning magnetic field a few LEDs from the dwarf, glows gold as it is whipped round and is flung out in a widening fan that cools to red, while heavy trains of blobs fall deeper before they are thrown and draw long arcs through it.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 465; the magnetic propeller of AE Aquarii, a white dwarf turning every 33 seconds that flings its companion's gas out of the binary instead of taking it in (Wynn, King and Horne, 1997), the gas as diamagnetic blobs dragged by the field (King, 1993), and the Roche potential of a binary (Edouard Roche, 1849), all from memory
// Round:   465
// ===============================
// @matrix 64x128
// @knobs Spin=-1..1, Field=0..4, Ratio=-1..1, Clumps=-1..1
//
// Knob 1: Spin. How far the white dwarf's field outruns gas orbiting at the field's edge, 2 x 3^K: 2/3 at -1, 2 at the opening and 6 at 1. Below 1 the field turns slower than the gas and cannot throw it, so the stream winds in and lands on the dwarf, which brightens where it lands. Near -0.5 the stream loops once round the dwarf and is thrown back to the left in a ragged cloud. At the opening it is caught, glows gold and leaves in a curved fan. At 1 it turns white beside the dwarf and leaves hard in a straighter fan. The dwarf pulses as its two poles sweep past us, 0.6 times a second at -1, 1.3 at the opening and 3.5 at 1.
// Knob 2: Field. 0 to 4, opening at 2. The size of the magnetosphere, 0.04 x 1.4^K of the separation: 1.6 LEDs from the dwarf at 0, 3.1 at the opening and 6.1 at 4. A small field lets the stream swing close round the dwarf before it is caught and throws it back along a long arc down the left of the panel; a large one catches it early and sends it off to the right almost straight.
// Knob 3: Ratio. -1 to 1, opening at 0. The companion's mass over the dwarf's, 0.6 x 2.2^K: 0.27 at -1, 0.6 at the opening and 1.32 at 1. A heavier companion fills a larger lobe, about 23, 27 and 32 LEDs across, and the point it pours from moves toward the dwarf, 25, 22 and 19 LEDs from it, so the stream is shorter.
// Knob 4: Clumps. -1 to 1, opening at 0.06. How lumpy the gas is. At -1 every blob is small and alike, is caught early and glows gold, and the stream is whipped from side to side in one ribbon as the poles go round. At the opening the blobs come in five sizes and a train of 30 to 76 heavy blobs leaves every 5 to 34 s. At 1 they come in all eight sizes, trains of up to 103 leave every 5 to 20 s, and the big blobs fall deeper and fan out wider.
//
// What the picture is. A close binary seen from above its orbit, 40 LEDs to the separation, turning with the stars so that both stand still. The red companion fills its Roche lobe at the top left, dark at its limb and warmer toward the middle, and pours a red stream from its tip at the inner Lagrange point. The white dwarf is the blue point at LED 36, 46, two LEDs wide; it pulses as its two magnetic poles sweep past. The stream falls past it on the right, is caught at the edge of the field a few LEDs out, glows gold and white where it is whipped round, and is thrown down and to the right in a widening fan of blobs that cool to orange and red over four seconds. Now and then a train of heavy blobs leaves the companion, falls deeper before the field can turn it and draws a long red arc through the fan. Each blob is a box two LEDs wide placed to an eighth of an LED. An LED that would come out below the first step the panel shows is raised to that step when it has at least half of it and left dark when it has less.
// The model. Up to 2,048 blobs move in the binary's turning frame, the separation and the orbit's rate both 1, under the pull of both stars, the turn's push outward from the centre of mass and the Coriolis force; a step is 2^-9 of the time unit, so an orbit takes 54 s. The pull mu / r^3 comes from a table of r^2, 32 steps an octave. The field turns at Spin's multiple of the Kepler rate at the magnetosphere rm. Inside four times rm a blob is dragged toward the field's own velocity, with a grip of 1 / (1 + (r / rm)^8), stronger where the poles point, (90 + 166 cos^2) / 256, and stronger for smaller blobs, from eight sizes; the drag's lost energy warms the blob. Every other step the blobs are counted on 4x4-LED cells, and each gives up a share of its velocity against its cell's mean, in proportion to the cell's mass and spread of velocity, and takes the loss as heat, so the thrown gas holds together in streaks instead of spreading as single grains. Warmth falls by e every four seconds and sets the colour, from deep red through orange and gold to white and, hottest, blue. The companion's light at each LED is how far the effective potential there lies below its value at the inner Lagrange point.
// What is not exact. The orbit is run about 660 times faster than AE Aquarii's ten hours, and the dwarf's field turns once in 0.7 s at the opening, fifteen times slower against the orbit than the real 33 s; the poles sweep at about half that rate so that the pulse can be followed. The drag's fall with distance is a smooth step at rm, not the power of a dipole, the poles act in the orbital plane only, and the size classes, the stream's start at the inner Lagrange point and the cooling are for the picture. Collisions are counted on cells, not between blobs. The dwarf's two LEDs stand for a star smaller than one.

const W = 64;
const H = 128;
const NPIX = W * H;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 900; // steps run before the first frame, 15 s
const NB = 2048; // blobs of gas
// a step is 2^-9 of the binary's time unit, one radian of its orbit, so an orbit takes 54 seconds
const WX8 = 36 * 256; // the white dwarf on the panel, in 256ths of an LED
const WY8 = 46 * 256;
const SPA = 10240; // 256ths of an LED to the separation, 40 LEDs
const RC = 12740; // the binary's axis tipped 0.68 radians on the panel, Q14
const RS = -10302;
const GCW = 16; // collision cells of 4x4 LEDs
const GCH = 32;
const NG = GCW * GCH;
const RWD2 = 52613; // the white dwarf's radius squared, 0.014 of the separation, Q28
const BOUND = 43620762; // a blob 2.6 separations from the white dwarf on either axis is gone

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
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
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of a square root by bisection, the same steps as the twin's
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

// the field's grip on a blob against (r / rm)^2 in 64ths: 4096 / (1 + (r / rm)^8)
const DR2 = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const i2 = i * i;
  DR2[i] = Math.floor(68719476736 / (16777216 + i2 * i2));
}

// the knobs' scales, 65 steps each, by repeated products in Q16 so the twin builds the same values
// Spin: how far the field outruns an orbit at its own edge, 2 x 3^K, 2/3 to 6
const OMG = new Int32Array(65);
// Field: the magnetosphere, 0.04 x 1.4^K of the separation, Q24
const RMT = new Int32Array(65);
// Ratio: the companion's mass over the dwarf's, 0.6 x 2.2^K, Q16
const QT = new Int32Array(65);
{
  let a = 131072;
  let b = 671089; // 0.04 in Q24
  let c = 39322; // 0.6 in Q16
  const up3 = 67825;
  const up14 = 66929;
  const up22 = 67171;
  const half3 = [];
  const half22 = [];
  let a0 = a;
  let c0 = c;
  for (let k = 0; k < 32; k++) {
    a0 = Math.floor((a0 * 65536) / up3);
    c0 = Math.floor((c0 * 65536) / up22);
    half3.push(a0);
    half22.push(c0);
  }
  for (let k = 0; k < 32; k++) {
    OMG[31 - k] = half3[k];
    QT[31 - k] = half22[k];
  }
  OMG[32] = a;
  QT[32] = c;
  for (let k = 33; k < 65; k++) {
    a = Math.floor((a * up3) / 65536);
    c = Math.floor((c * up22) / 65536);
    OMG[k] = a;
    QT[k] = c;
  }
  RMT[0] = b;
  for (let k = 1; k < 65; k++) {
    b = Math.floor((b * up14) / 65536);
    RMT[k] = b;
  }
}

// the tone: the square root of the light over the light plus a knee of 600, so a lone cool blob still shows and the
// crowded turn beside the dwarf does not burn flat
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((235 * isqrt(Math.floor((65536 * i) / (i + 150)))) / 256);
// the gas's own glow by its warmth: deep red where it is cool, through orange and gold to white and, hottest, a
// blue white, the colour of the white dwarf itself
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 120, 8, 2],
    [40, 190, 30, 6],
    [90, 245, 92, 18],
    [140, 255, 160, 52],
    [190, 255, 220, 140],
    [225, 250, 240, 215],
    [255, 150, 190, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k][0];
    const b = st[k + 1][0];
    for (let i = a; i <= b; i++) {
      RR[i] = st[k][1] + Math.floor(((st[k + 1][1] - st[k][1]) * (i - a)) / (b - a));
      RG[i] = st[k][2] + Math.floor(((st[k + 1][2] - st[k][2]) * (i - a)) / (b - a));
      RB[i] = st[k][3] + Math.floor(((st[k + 1][3] - st[k][3]) * (i - a)) / (b - a));
    }
  }
}
// the panel shows nothing below 20 on the brightest channel: the least tone each colour needs to reach that
const FL = new Uint8Array(256);
for (let c = 0; c < 256; c++) FL[c] = Math.floor((5120 + RR[c] - 1) / RR[c]);
// a blob is a box two LEDs wide centred on it: its share of the nine LEDs round it, for its place in eighths
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++)
  for (let fx = 0; fx < 8; fx++)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }
// drag a step for each size of blob, Q12 of the velocity it gives up where the field grips hardest
const KS = [2800, 1980, 1400, 990, 700, 494, 350, 248];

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
// a draw near a bell curve, standard deviation 4096
function gauss(st) {
  const g = (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) - 8190;
  return (g * 1773) >> 10;
}

function newState() {
  return {
    seed: 1,
    // blobs: place from the white dwarf in Q24 of the separation, x toward the companion and y the way the orbit
    // turns; velocity in the turning frame, Q20 of the separation a time unit; warmth Q16; mass 1 to 4, 0 when gone;
    // size class 0 to 7
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    vx: new Int32Array(NB),
    vy: new Int32Array(NB),
    bt: new Int32Array(NB),
    bm: new Uint8Array(NB),
    bs: new Uint8Array(NB),
    bc: new Int16Array(NB), // the collision cell, -1 off the panel
    nx: 0,
    // gravity: mu / r^3 of the dwarf and of the companion, by r^2 from 2^-14 up, 32 steps an octave
    ft1: new Int32Array(609),
    ft2: new Int32Array(609),
    // the companion on the panel: its light by LED, its box
    dl: new Int32Array(NPIX),
    dc: new Int32Array(NPIX),
    dx0: 0,
    dx1: 0,
    dy0: 0,
    dy1: 0,
    // collision cells: mass, momentum, and mass times speed squared
    gm: new Int32Array(NG),
    gx: new Float64Array(NG),
    gy: new Float64Array(NG),
    gq: new Float64Array(NG),
    gux: new Int32Array(NG),
    guy: new Int32Array(NG),
    grc: new Int32Array(NG),
    // the binary for the knobs as they stand
    qi: -1,
    ri: -1,
    si: -1,
    mu1: 0,
    mu2: 0,
    b1: 0, // the white dwarf to the inner Lagrange point, Q24
    rm: 0, // the magnetosphere, Q24
    inv: 0, // 2^38 over rm^2 in Q28
    w1: 0, // the field's turn in the binary's frame, Q12 radians a time unit
    psi: 0, // the field's poles, in 2^32 of a turn
    dpsi: 0,
    // the stream
    rate: 0, // blobs a step, Q16
    racc: 0,
    wob: 0, // the stream's slow wander, Q12
    wobv: 0,
    train: 0, // blobs left in a heavy train
    trainWait: 0,
    flash: 0, // light of gas that landed on the dwarf
    n: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// gravity tables: mu / r^3 in Q9, at r^2 = (32 + m) 2^(e - 5) in Q28 for e from 13
function buildGravity(st) {
  for (let e = 13; e < 32; e++)
    for (let m = 0; m < 32; m++) {
      const r2 = (32 + m) * 2 ** (e - 5);
      const r3 = r2 * isqrt(r2); // Q42
      const i = (e - 13) * 32 + m;
      st.ft1[i] = Math.min(2147483647, Math.floor((st.mu1 * 34359738368) / r3));
      st.ft2[i] = Math.min(2147483647, Math.floor((st.mu2 * 34359738368) / r3));
    }
  st.ft1[608] = st.ft1[607];
  st.ft2[608] = st.ft2[607];
}

// the effective potential of the turning binary, negated, Q16, at a place from the white dwarf in Q24
function depth(st, X, Y) {
  const r1 = isqrt(X * X + Y * Y);
  const dX = X - 16777216;
  const r2 = isqrt(dX * dX + Y * Y);
  const cx = X - st.mu2 * 256;
  return (
    Math.floor((st.mu1 * 16777216) / Math.max(r1, 1)) +
    Math.floor((st.mu2 * 16777216) / Math.max(r2, 1)) +
    Math.floor((cx * cx + Y * Y) / 8589934592)
  );
}

function setBinary(st) {
  const qi = (st.k3 + 4096) >> 7;
  const ri = st.k2 >> 8;
  const si = (st.k1 + 4096) >> 7;
  if (qi === st.qi && ri === st.ri && si === st.si) return;
  const qChanged = qi !== st.qi;
  st.qi = qi;
  st.ri = ri;
  st.si = si;
  if (qChanged) {
    const q = QT[qi];
    st.mu1 = Math.floor(4294967296 / (65536 + q));
    st.mu2 = 65536 - st.mu1;
    buildGravity(st);
    // the inner Lagrange point, where the pulls and the turn balance, by bisection between the two stars
    let lo = 1677722;
    let hi = 15099494;
    for (let k = 0; k < 26; k++) {
      const X = (lo + hi) >> 1;
      const d2 = 16777216 - X;
      const f =
        Math.floor((st.mu2 * 16777216) / Math.floor((d2 * d2) / 16777216)) -
        Math.floor((st.mu1 * 16777216) / Math.floor((X * X) / 16777216)) +
        ((X - st.mu2 * 256) >> 8);
      if (f > 0) hi = X;
      else lo = X;
    }
    st.b1 = lo;
    // the companion: every LED inside its Roche lobe, lit by how far inside
    const pl = depth(st, st.b1, 0);
    st.dl.fill(0);
    st.dc.fill(0);
    st.dx0 = W;
    st.dx1 = -1;
    st.dy0 = H;
    st.dy1 = -1;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const sx = x * 256 + 128 - WX8;
        const sy = y * 256 + 128 - WY8;
        // back to the binary's frame, Q24
        const X = Math.floor(((sx * RS - sy * RC) * 16) / SPA) * 64;
        const Y = Math.floor(((sx * RC + sy * RS) * 16) / SPA) * 64;
        if (X < st.b1) continue;
        const dX = X - 16777216;
        if (dX * dX + Y * Y > 101330991615590) continue; // 0.6 of the separation from the companion
        const d = depth(st, X, Y) - pl;
        if (d <= 0) continue;
        // brighter and warmer toward the middle, darker at the limb
        const sd = isqrt(Math.min(1048575, d));
        const l = Math.floor(((120 + Math.min(1400, sd * 3)) * 3) / 10);
        st.dl[y * W + x] = l;
        st.dc[y * W + x] = l * (12 + Math.min(30, sd >> 4));
        if (x < st.dx0) st.dx0 = x;
        if (x > st.dx1) st.dx1 = x;
        if (y < st.dy0) st.dy0 = y;
        if (y > st.dy1) st.dy1 = y;
      }
  }
  st.rm = RMT[ri];
  const rm16 = st.rm >> 8;
  const rm2 = Math.floor((rm16 * rm16) / 16); // Q28
  st.inv = Math.floor(274877906944 / rm2);
  // the Kepler turn at the magnetosphere, Q12, and the field's: Spin times it
  const ks = Math.floor((st.mu1 * 68719476736) / (rm16 * rm16 * rm16));
  const ok = isqrt(ks * 1048576);
  st.w1 = Math.floor((OMG[si] * ok) / 65536) - 4096;
  if (st.w1 < 0) st.w1 = 0;
  // the poles' sweep for the eye, a slow echo of the field's turn: from about one pass a second to four
  st.dpsi = 20000000 + Math.floor((OMG[si] - 43690) * 300);
}

// mu / r^3, Q9, from a table, for r^2 in Q28
function pull(t, r2s) {
  let e = 31 - Math.clz32(r2s);
  if (e < 13) e = 13;
  const sh = e - 13;
  const v = r2s >>> sh;
  const m = (v >>> 8) & 31;
  const f = v & 255;
  const i = sh * 32 + m;
  const a = t[i];
  return a + Math.floor(((t[i + 1] - a) * f) / 256);
}

function release(st) {
  // a free slot, looking a little way on from the last
  let i = -1;
  for (let k = 0; k < 16; k++) {
    const j = (st.nx + k) & (NB - 1);
    if (st.bm[j] === 0) {
      i = j;
      break;
    }
  }
  if (i < 0) return;
  st.nx = (i + 1) & (NB - 1);
  const spread = st.k4 + 4096; // 0 to 8192
  // small blobs alike at -1, size class 2; at 1 from 0 to 7 about 4
  let s = 2 + Math.floor((spread * 2) / 8192) + Math.floor(((rndInt(st, 8) - 4) * spread) / 8192);
  let m = 1;
  if (st.train > 0) {
    st.train--;
    s += 3;
    m = 3;
  }
  if (s < 0) s = 0;
  if (s > 7) s = 7;
  st.bs[i] = s;
  st.bm[i] = m;
  st.bx[i] = st.b1 - 50000;
  st.by[i] = Math.floor((gauss(st) * 100) / 4096) * 1000 + st.wob * 30;
  st.vx[i] = -60000 - rndInt(st, 40000);
  st.vy[i] = Math.floor((gauss(st) * 10000) / 4096);
  st.bt[i] = 0;
}

function step(st) {
  // the stream: a rate that wanders, and now and then a heavy train
  st.wobv += Math.floor(gauss(st) / 64) - (st.wobv >> 6) - (st.wob >> 10);
  st.wob += st.wobv >> 4;
  const lump = st.k4 + 4096;
  st.racc += Math.max(0, 65536 + st.wob * 2) + (st.train > 0 ? 65536 : 0);
  while (st.racc >= 65536) {
    st.racc -= 65536;
    release(st);
  }
  if (st.train <= 0) {
    st.trainWait--;
    if (st.trainWait <= 0) {
      st.train = 30 + Math.floor((rndInt(st, 60) * (lump + 2048)) / 8192);
      st.trainWait = 300 + Math.floor((rndInt(st, 1800) * (12288 - lump)) / 8192);
    }
  }
  // collisions, every other step at twice the strength: each cell's mass, mean velocity and spread
  const coll = (st.n & 1) === 0;
  if (coll) {
    st.gm.fill(0);
    st.gx.fill(0);
    st.gy.fill(0);
    st.gq.fill(0);
    for (let i = 0; i < NB; i++) {
      const m = st.bm[i];
      if (m === 0) continue;
      const X = st.bx[i];
      const Y = st.by[i];
      const sx = WX8 + Math.floor((Math.floor((X * RS + Y * RC) / 16384) * SPA) / 16777216);
      const sy = WY8 - Math.floor((Math.floor((X * RC - Y * RS) / 16384) * SPA) / 16777216);
      if (sx < -3072 || sx > 19456 || sy < -3072 || sy > 35840) {
        // twelve LEDs off the panel: gone
        st.bm[i] = 0;
        continue;
      }
      const cx = sx >> 10;
      const cy = sy >> 10;
      if (cx < 0 || cy < 0 || cx >= GCW || cy >= GCH) {
        st.bc[i] = -1;
        continue;
      }
      const c = cy * GCW + cx;
      st.bc[i] = c;
      const ux = st.vx[i] >> 6;
      const uy = st.vy[i] >> 6;
      st.gm[c] += m;
      st.gx[c] += m * ux;
      st.gy[c] += m * uy;
      st.gq[c] += m * Math.floor((ux * ux + uy * uy) / 256);
    }
    for (let c = 0; c < NG; c++) {
      const M = st.gm[c];
      st.grc[c] = 0;
      if (M < 3) continue;
      const mx = Math.floor(st.gx[c] / M);
      const my = Math.floor(st.gy[c] / M);
      const s2 = Math.floor((st.gq[c] * 256) / M) - mx * mx - my * my;
      if (s2 <= 0) continue;
      const sd = isqrt(s2); // Q14
      st.gux[c] = mx;
      st.guy[c] = my;
      st.grc[c] = Math.min(2048, Math.floor((M * sd) / 1024));
    }
  }
  // the field's poles
  st.psi = (st.psi + st.dpsi) >>> 0;
  const pa = st.psi >>> 20;
  const pc = COS(pa);
  const ps = SIN[pa];
  const lim = 4 * st.rm;
  for (let i = 0; i < NB; i++) {
    const m = st.bm[i];
    if (m === 0) continue;
    let X = st.bx[i];
    let Y = st.by[i];
    let vx = st.vx[i];
    let vy = st.vy[i];
    let t = st.bt[i];
    const c = st.bc[i];
    if (coll && c >= 0 && st.grc[c] > 0) {
      // a share of the gas in the cell meets the rest: it gives up its velocity against the mean as heat
      const rc = st.grc[c];
      const ux = (vx >> 6) - st.gux[c];
      const uy = (vy >> 6) - st.guy[c];
      t += Math.floor((Math.floor((ux * ux + uy * uy) / 65536) * rc) / 4096) * 2;
      vx -= Math.floor((ux * rc) / 4096) * 64;
      vy -= Math.floor((uy * rc) / 4096) * 64;
    }
    const r2 = X * X + Y * Y;
    const r2s = Math.min(4294967295, Math.floor(r2 / 1048576));
    if (r2s < RWD2) {
      // onto the white dwarf: a flash
      st.flash += m * 8;
      st.bm[i] = 0;
      continue;
    }
    const dX = X - 16777216;
    const d2s = Math.min(4294967295, Math.floor((dX * dX + Y * Y) / 1048576));
    if (d2s < 16777216) {
      // back into the companion, a quarter of the separation from its centre
      st.bm[i] = 0;
      continue;
    }
    const f1 = pull(st.ft1, r2s);
    const f2 = pull(st.ft2, d2s);
    // gravity, the turn's push outward from the centre of mass, and Coriolis; the places in sixteenths so that
    // every product stays below 2^53
    const x4 = X >> 4;
    const y4 = Y >> 4;
    const d4 = dX >> 4;
    vx += -Math.floor((x4 * f1) / 262144) - Math.floor((d4 * f2) / 262144) + ((X - st.mu2 * 256) >> 13) + (vy >> 8);
    vy += -Math.floor((y4 * f1) / 262144) - Math.floor((y4 * f2) / 262144) + (Y >> 13) - (vx >> 8);
    if (X < lim && X > -lim && Y < lim && Y > -lim) {
      // the magnetosphere: drag toward the field, hardest near the dwarf and where its poles point
      const di = Math.floor((r2s * st.inv) / 4294967296);
      if (di < 1024) {
        const p = Math.floor((X * pc + Y * ps) / 16384);
        const cos2 = Math.floor((p * p) / Math.max(1, Math.floor(r2 / 256)));
        const pole = 90 + Math.floor((cos2 * 166) / 256);
        const kh = Math.floor((Math.floor((KS[st.bs[i]] * DR2[di]) / 4096) * pole) / 256);
        const fx = -Math.floor((st.w1 * Y) / 65536);
        const fy = Math.floor((st.w1 * X) / 65536);
        const ux = vx - fx;
        const uy = vy - fy;
        vx -= Math.floor((ux * kh) / 4096);
        vy -= Math.floor((uy * kh) / 4096);
        const u2 = Math.floor((Math.floor((ux >> 8) * (ux >> 8)) + Math.floor((uy >> 8) * (uy >> 8))) / 4096);
        t += Math.floor((u2 * kh) / 4096);
      }
    }
    X += vx >> 5;
    Y += vy >> 5;
    if (X > BOUND || X < -BOUND || Y > BOUND || Y < -BOUND) {
      st.bm[i] = 0;
      continue;
    }
    if (t > 65535) t = 65535;
    t -= t >> 8;
    st.bx[i] = X;
    st.by[i] = Y;
    st.vx[i] = vx;
    st.vy[i] = vy;
    st.bt[i] = t;
  }
  st.flash -= st.flash >> 4;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  setBinary(st);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    st.trainWait = 200;
    for (let k = 0; k < PRE; k++) {
      step(st);
      st.n = (st.n + 1) % 262144;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
    st.n = (st.n + 1) % 262144;
  }
}

const LL = new Int32Array(NPIX); // light
const LT = new Int32Array(NPIX); // light times warmth

function splat(X8, Y8, l, c) {
  const cx = (X8 >> 8) - 1;
  const cy = (Y8 >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const kb = (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  for (let jy = 0; jy < 3; jy++) {
    const y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < 3; jx++) {
      const x = cx + jx;
      if (x < 0 || x >= W) continue;
      const e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e === 0) continue;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LL.fill(0);
  LT.fill(0);
  // the companion: a dim red star filling its lobe
  for (let y = st.dy0; y <= st.dy1; y++)
    for (let x = st.dx0; x <= st.dx1; x++) {
      const p = y * W + x;
      const l = st.dl[p];
      if (l === 0) continue;
      LL[p] += l;
      LT[p] += st.dc[p];
    }
  // the gas
  for (let i = 0; i < NB; i++) {
    const m = st.bm[i];
    if (m === 0) continue;
    const X = st.bx[i];
    const Y = st.by[i];
    const sx = WX8 + Math.floor((Math.floor((X * RS + Y * RC) / 16384) * SPA) / 16777216);
    const sy = WY8 - Math.floor((Math.floor((X * RC - Y * RS) / 16384) * SPA) / 16777216);
    const t = st.bt[i];
    const l = m * (1800 + (t >> 3));
    const c = 30 + Math.floor((t * 225) / 65536);
    splat(sx, sy, l, c);
  }
  // the white dwarf, pulsing as its poles sweep past us
  const pa = st.psi >>> 20;
  const pul = 1500 + (((COS((pa * 2) & 4095) + 16384) * 5) >> 3) + Math.min(40000, st.flash * 8);
  splat(WX8, WY8, pul, 255);
  for (let p = 0; p < NPIX; p++) {
    const v = LL[p];
    if (v <= 0) continue;
    const t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 8) continue;
    const c = Math.min(255, Math.floor(LT[p] / v));
    const fl = FL[c];
    if (t0 < fl >> 1) continue;
    const t = t0 < fl ? fl : t0;
    display.setPixel(p & 63, p >> 6, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
  }
}
