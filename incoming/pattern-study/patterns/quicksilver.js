// ===== Patternflow pattern =====
// Title:   Quicksilver
// Family:  quicksilver
// Idea:    Mercury spilt on a slab of honed slate gathers into beads that roll with the hand that holds it, swallow one another whenever they touch and burst apart under a knuckle's tap, and every bead is a curved mirror of the room above, so a flat puddle shows the skylight overhead as if through a hole while a small bead shrinks the whole room into a point of light ringed in dark.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 556; mercury does not wet stone, so a drop under its capillary length (about 2 mm) stands as a sphere and a bigger one spreads into a flat puddle with a rounded rim, and a horizontal mirror shows what is overhead at the place it lies
// Round:   556
// ===============================
// @matrix 64x128
// @knobs Tap=-1..1, Grooves=0..4, Rock=-1..1, Dish=-1..1
//
// Knob 1: Tap. How often a knuckle raps the slab. At -1 never, so the beads find each other and pool into a few broad mirrors; at the opening a rap every eight seconds or so bursts the puddles near it into beads that scatter and slowly gather again; at 1 the slab is rapped almost without pause and the mercury stays a glitter of small beads hopping over the stone.
// Knob 2: Grooves. How many grooves are cut into the slate: none, one long diagonal, two crossing at the opening, three side by side, or a lattice of four. Small beads drop into a groove and roll along it in strings like pearls, and meet in it.
// Knob 3: Rock. How the hand moves the slab. At -1 it barely moves, and small beads stay where they stopped while only the big puddles creep; at the opening it tips the slab slowly this way and that; at 1 it swirls the slab like a pan, so the beads chase each other round the tray and the reflections swing with it.
// Knob 4: Dish. The slab's shape. At -1 it is crowned, so the mercury runs off the middle and lines the rim; at the opening it is all but flat; at 1 it is a shallow bowl and everything rolls together into one pool in the middle.
//
// The picture. Seen from straight above, a dark slab of slate with a thin bevelled lip, under a room with a long skylight down the middle of its ceiling and a warm lamp hanging to one side. The slate itself has a faint sheen of the skylight. Each body of mercury is drawn as a mirror from its own shape: a bead smaller than the capillary length is a sphere, a bigger one is a flat puddle with a rim 2.2 LEDs wide. Where the surface faces up it shows the ceiling straight above that LED, skylight panes, glazing bars and drifting cloud; toward the rim it looks further and further away across the ceiling, then at the walls and the bright window in the north wall, and at the very edge down at the dark slab, so every body has a dark outline and a bright crescent on its window side. When the hand tips the slab, every puddle's mirror tips with it and the skylight slides across them all together.
//
// The motion. Gravity along the tilted slab rolls the mercury; a small bead is held by its contact line until the slope is steep enough, so the big puddles move first and the small beads hang back. Two bodies that touch become one, conserving mercury and momentum, and the new body wobbles. A rap bursts the bodies near it into two to four pieces flung apart, and jolts the rest; every couple of minutes the slab is set down hard and the whole tray bursts. Clouds cross the skylight. The first update runs fifteen seconds so the tray opens with the mercury already spilt and gathered.
//
// The device twin, quicksilver.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128;
const TICK = 33333; // 30 ticks a second
const WARM = 450; // ticks run before the first frame
const MAXB = 120; // bodies of mercury
const X0 = 2 << 8, X1 = 62 << 8, Y0 = 2 << 8, Y1 = 126 << 8; // the tray's inner edges, Q8
const TOTAL = 1400 * 16; // all the mercury, as area in LED^2, Q4
const AMIN = 5 * 16; // the smallest bead, Q4 (radius 1.26 LEDs)
const LC = 563; // the rim of a puddle, Q8 (2.2 LEDs)
const HC = 36; // the ceiling's height over the slab, LEDs
const FMAX = 80 * 16; // farthest a reflection looks across the ceiling, Q4 LEDs
const MAXV = 2048; // fastest a body moves, Q12 LEDs a tick
// the skylight: its outer frame in ceiling LEDs, glazing bars down the middle and across
const SKX0 = 17, SKX1 = 47, SKY0 = -26, SKY1 = 72;
const LX = 34, LY = 100; // the lamp, under the ceiling
// grooves by count: centre x, centre y (LEDs) and direction (1024 a turn), lines across the whole slab
const GRV = [
  [],
  [[32, 64, 176]],
  [[32, 60, 176], [32, 60, 336]],
  [[18, 64, 192], [32, 64, 192], [46, 64, 192]],
  [[32, 40, 128], [32, 88, 128], [20, 64, 384], [44, 64, 384]],
];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// u from u squared: u2 in Q12 (u = distance over radius), u in Q8, up to u = 2
const SQ12 = new Uint16Array(16384);
for (let i = 0; i < 16384; i++) SQ12[i] = isqrt(i << 4);
// 65536 / u, u in Q8
const RU = new Int32Array(520);
for (let i = 0; i < 520; i++) RU[i] = i ? idiv(65536, i) : 65536;
// by the surface's horizontal normal nr (Q8): how far across the ceiling the reflection lands (Q4 LEDs),
// and how much of it is ceiling, wall or the dark slab below the horizon, of 256
const FT = new Int32Array(257), FW = new Int32Array(257), WC = new Int32Array(257), WW = new Int32Array(257);
for (let nr = 0; nr <= 256; nr++) {
  const nz = isqrt(65536 - nr * nr); // Q8
  const rz = ((2 * nz * nz) >> 8) - 256; // the reflected ray's height, Q8
  const rh = (2 * nz * nr) >> 8; // its reach, Q8
  FT[nr] = rz > 16 ? Math.min(FMAX, idiv(HC * 16 * rh, rz)) : FMAX;
  FW[nr] = Math.min(256, idiv(FT[nr] * 256, 24 * 16));
  if (rz >= 64) { WC[nr] = 256; WW[nr] = 0; }
  else if (rz >= 0) { WC[nr] = rz * 4; WW[nr] = 256 - rz * 4; }
  else if (rz >= -128) { WC[nr] = 0; WW[nr] = 256 + rz * 2; }
  else { WC[nr] = 0; WW[nr] = 0; }
}
// the sky down the skylight, top to bottom, and the lamp's glow by squared distance
const SKR = new Int32Array(SKY1 - SKY0), SKG = new Int32Array(SKY1 - SKY0), SKB = new Int32Array(SKY1 - SKY0);
for (let i = 0; i < SKY1 - SKY0; i++) {
  const t = idiv(i * 256, SKY1 - SKY0 - 1);
  SKR[i] = 110 + ((t * 96) >> 8);
  SKG[i] = 160 + ((t * 70) >> 8);
  SKB[i] = 232 + ((t * 20) >> 8);
}
const LG = new Int32Array(200);
for (let i = 0; i < 200; i++) LG[i] = idiv(256 * 24, 24 + i * 2);

// a lattice hash and value noise that tiles over 64 x 128
function hsh(x, y, sd) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(sd, 1103515245)) | 0;
  h = Math.imul(h ^ (h >>> 15), -2048144777);
  h ^= h >>> 13;
  return h & 255;
}
const SMO = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMO[i] = (i * i * (768 - 2 * i)) >> 16;
function tnoise(x, y, sh, sd) {
  const cw = 64 >> sh, ch = 128 >> sh;
  const cx = x >> sh, cy = y >> sh;
  const fx = SMO[((x << 8) >> sh) & 255], fy = SMO[((y << 8) >> sh) & 255];
  const a = hsh(cx % cw, cy % ch, sd), b = hsh((cx + 1) % cw, cy % ch, sd);
  const c = hsh(cx % cw, (cy + 1) % ch, sd), d = hsh((cx + 1) % cw, (cy + 1) % ch, sd);
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

function newState() {
  return {
    init: 0, acc: 0, seed: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, ng: -1,
    // bodies: alive, place (Q8), speed (Q12 a tick), area (Q4), radius (Q8), wobble (Q8) and its phase, cool-down
    ba: new Uint8Array(MAXB), bx: new Int32Array(MAXB), by: new Int32Array(MAXB),
    bu: new Int32Array(MAXB), bv: new Int32Array(MAXB), bA: new Int32Array(MAXB),
    bR: new Int32Array(MAXB), bw: new Int32Array(MAXB), bp: new Int32Array(MAXB), bc: new Int32Array(MAXB),
    // the hand: its tilt now (Q12 a tick squared) and four slow phases and the swirl's
    gx: 0, gy: 0, ph1: 0, ph2: 0, ph3: 0, ph4: 0, phs: 0,
    // where the tipped mirrors put the ceiling, LEDs, moved only once the tilt has gone three quarters of an LED past it
    tx: 0, ty: 0,
    // raps: ticks to the next, ticks to the next hard set-down
    tapT: 0, jolT: 0,
    // clouds: drift (Q8 LEDs) and the sky's brightness phase
    cxo: 0, cyo: 0, ph5: 0,
    SL: new Uint8Array(W * H * 3), // the slate with its lip and grooves
    SH: new Uint8Array(W * H), // the skylight's sheen on the slate, by place
    CN: new Uint8Array(W * H), // clouds, tiling
    // the slate with the sheen laid on, kept until the tilt's step, the sky's brightness or the grooves change
    SB: new Uint8Array(W * H * 3), sbx: 0, sby: 0, sbk: -1,
    FB: new Uint8Array(W * H * 3),
  };
}

function radiusOf(a) { return isqrt(a * 1304); } // Q8 radius from Q4 area: sqrt(a / 16 / pi) * 256

function freeBody(s) {
  for (let i = 0; i < MAXB; i++) if (!s.ba[i]) return i;
  return -1;
}
// a new body is set down inside the lip, so a piece thrown past it does not jump back a frame later
function setBody(s, i, x, y, u, v, a) {
  const R = radiusOf(a);
  x = x < X0 + R ? X0 + R : x > X1 - R ? X1 - R : x;
  y = y < Y0 + R ? Y0 + R : y > Y1 - R ? Y1 - R : y;
  s.ba[i] = 1; s.bx[i] = x; s.by[i] = y; s.bu[i] = u; s.bv[i] = v;
  s.bA[i] = a; s.bR[i] = R; s.bw[i] = 0; s.bp[i] = 0; s.bc[i] = 0;
}

// the slate, its lip and the grooves of this count
function buildSlate(s, n) {
  const SL = s.SL, gl = GRV[n];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    let t = 230 + ((tnoise(x, y, 3, s.seed) * 30) >> 8) + ((tnoise(x, y, 1, s.seed + 1) * 18) >> 8) - 24;
    let r = (34 * t) >> 8, g = (38 * t) >> 8, b = (46 * t) >> 8;
    // grooves: a dark floor with a lit far wall and a shadowed near wall
    for (let k = 0; k < gl.length; k++) {
      const gx = gl[k][0], gy = gl[k][1], ga = gl[k][2];
      const p = ((((x << 8) + 128 - (gx << 8)) * -sinq(ga)) + (((y << 8) + 128 - (gy << 8)) * cosq(ga))) >> 14; // Q8
      const ap = p < 0 ? -p : p;
      if (ap < 300) { r = 14; g = 15; b = 19; }
      else if (ap < 520) {
        if (p > 0) { r = 50; g = 54; b = 62; } else { r = 20; g = 22; b = 27; }
      }
    }
    // the lip: a dark outer edge and a bevel lit from the window side
    if (x < 1 || x >= W - 1 || y < 1 || y >= H - 1) { r = 10; g = 10; b = 12; }
    else if (x < 2 || y < 2) { r = 74; g = 78; b = 88; }
    else if (x >= W - 2 || y >= H - 2) { r = 18; g = 19; b = 23; }
    SL[q] = r; SL[q + 1] = g; SL[q + 2] = b;
  }
  s.ng = n;
  s.sbk = -1;
}

function tick(s) {
  // the hand: a slow wander on four incommensurate phases, and a swirl that Rock adds
  s.ph1 = (s.ph1 + 61) & 65535; s.ph2 = (s.ph2 + 37) & 65535; s.ph3 = (s.ph3 + 47) & 65535; s.ph4 = (s.ph4 + 26) & 65535;
  s.phs = (s.phs + 310) & 65535;
  const k3 = s.k3;
  const a1 = k3 < 0 ? 10 + ((k3 * 8) >> 8) : 10 - ((k3 * 4) >> 8); // Q12 a tick squared
  const a2 = k3 > 0 ? (k3 * 15) >> 8 : 0;
  const wx = (sinq(s.ph1 >> 6) + ((sinq(s.ph2 >> 6) * 154) >> 8)) >> 4; // Q10
  const wy = (cosq(s.ph3 >> 6) + ((sinq(s.ph4 >> 6) * 154) >> 8)) >> 4;
  s.gx = ((wx * a1) >> 10) + ((cosq(s.phs >> 6) * a2) >> 14);
  s.gy = ((wy * a1) >> 10) + ((sinq(s.phs >> 6) * a2) >> 14);
  {
    const qx = s.gx * 56, qy = s.gy * 56; // Q8 LEDs
    if (qx - (s.tx << 8) > 192 || qx - (s.tx << 8) < -192) s.tx = (qx + 128) >> 8;
    if (qy - (s.ty << 8) > 192 || qy - (s.ty << 8) < -192) s.ty = (qy + 128) >> 8;
  }
  const kd = (s.k4 * 130) >> 8;
  const gl = GRV[s.ng < 0 ? 2 : s.ng];

  // roll
  for (let i = 0; i < MAXB; i++) {
    if (!s.ba[i]) continue;
    const R = s.bR[i];
    let ax = s.gx - (((s.bx[i] - (32 << 8)) * kd) >> 16);
    let ay = s.gy - (((s.by[i] - (64 << 8)) * kd) >> 16);
    let u = s.bu[i], v = s.bv[i];
    let pin = idiv(4000, R);
    // a small bead in a groove is pulled to its floor and rolls along it
    if (R < 820) {
      for (let k = 0; k < gl.length; k++) {
        const nx = -sinq(gl[k][2]), ny = cosq(gl[k][2]);
        const p = (((s.bx[i] - (gl[k][0] << 8)) * nx) + ((s.by[i] - (gl[k][1] << 8)) * ny)) >> 14; // Q8
        if (p > -620 && p < 620) {
          ax -= (p * nx) >> 19; ay -= (p * ny) >> 19;
          const vp = ((u * nx) + (v * ny)) >> 14;
          u -= (vp * nx) >> 16; v -= (vp * ny) >> 16;
          pin = pin >> 2;
        }
      }
    }
    const aa = (ax < 0 ? -ax : ax) + (ay < 0 ? -ay : ay);
    const sp = (u < 0 ? -u : u) + (v < 0 ? -v : v);
    if (sp < 24 && aa < pin) { u = 0; v = 0; }
    else {
      u += ax; v += ay;
      const c = 4 + (R >> 8);
      u -= (u * c) >> 8; v -= (v * c) >> 8;
      if (u > MAXV) u = MAXV; else if (u < -MAXV) u = -MAXV;
      if (v > MAXV) v = MAXV; else if (v < -MAXV) v = -MAXV;
    }
    let x = s.bx[i] + (u >> 4), y = s.by[i] + (v >> 4);
    // the lip stops a body dead
    if (x < X0 + R) { x = X0 + R; if (u < 0) u = 0; }
    else if (x > X1 - R) { x = X1 - R; if (u > 0) u = 0; }
    if (y < Y0 + R) { y = Y0 + R; if (v < 0) v = 0; }
    else if (y > Y1 - R) { y = Y1 - R; if (v > 0) v = 0; }
    s.bx[i] = x; s.by[i] = y; s.bu[i] = u; s.bv[i] = v;
    if (s.bc[i] > 0) s.bc[i]--;
    s.bw[i] = s.bw[i] < 6 ? 0 : (s.bw[i] * 246) >> 8;
    s.bp[i] = (s.bp[i] + 32) & 1023;
  }

  // bodies that touch become one, and the pass runs again until none touch, so a chain joins in one tick
  for (let again = 1; again;) {
  again = 0;
  for (let i = 0; i < MAXB; i++) {
    if (!s.ba[i] || s.bc[i]) continue;
    for (let j = i + 1; j < MAXB; j++) {
      if (!s.ba[j] || s.bc[j]) continue;
      const rr = ((s.bR[i] + s.bR[j]) * 245) >> 8;
      const dx = s.bx[j] - s.bx[i], dy = s.by[j] - s.by[i];
      if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) continue;
      if (dx * dx + dy * dy >= rr * rr) continue;
      const A = s.bA[i] + s.bA[j];
      s.bx[i] = idiv(s.bx[i] * s.bA[i] + s.bx[j] * s.bA[j], A);
      s.by[i] = idiv(s.by[i] * s.bA[i] + s.by[j] * s.bA[j], A);
      s.bu[i] = idiv(s.bu[i] * s.bA[i] + s.bu[j] * s.bA[j], A);
      s.bv[i] = idiv(s.bv[i] * s.bA[i] + s.bv[j] * s.bA[j], A);
      s.bA[i] = A; s.bR[i] = radiusOf(A);
      s.bw[i] = Math.min(40, s.bw[i] + 32); s.bp[i] = 0;
      s.ba[j] = 0;
      again = 1;
    }
  }
  }

  // raps: Tap sets how often and how hard; a hard set-down now and then whatever Tap says
  if (--s.jolT <= 0) { s.jolT = 2400 + rndi(3600); rap(s, X0 + rndi(X1 - X0), Y0 + rndi(Y1 - Y0), 256, 1); }
  if (s.k1 > -230) {
    if (--s.tapT <= 0) {
      const k1 = s.k1;
      // 60 s at -230, 8 s at the opening, under a second at 1
      const mean = k1 < 0 ? 240 + idiv((-k1) * (-k1) * 1560, 52900) : 240 - idiv(k1 * 216, 256);
      s.tapT = (mean >> 1) + rndi(mean);
      const S = 190 + ((k1 * 60) >> 8);
      rap(s, X0 + rndi(X1 - X0), Y0 + rndi(Y1 - Y0), S, 0);
    }
  }

  // clouds cross the skylight
  s.cxo = (s.cxo + 3) & 16383; s.cyo = (s.cyo + 7) & 32767; s.ph5 = (s.ph5 + 11) & 65535;
}

// a rap at (px, py), strength S of 256: bodies near it burst, the rest jump; wide spreads it over the whole tray
function rap(s, px, py, S, wide) {
  for (let i = 0; i < MAXB; i++) {
    if (!s.ba[i]) continue;
    const dx = (s.bx[i] - px) >> 8, dy = (s.by[i] - py) >> 8;
    const d = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
    const si = idiv(S * 256, 256 + d * (wide ? 3 : 12));
    const R = s.bR[i];
    if (((R * si) >> 8) > 400 && s.bA[i] >= AMIN * 2 && !s.bc[i]) {
      burst(s, i, si);
    } else {
      const ang = rndi(1024), m = (si * 700) >> 8;
      s.bu[i] += (cosq(ang) * m) >> 14; s.bv[i] += (sinq(ang) * m) >> 14;
    }
  }
}

function burst(s, i, si) {
  const A = s.bA[i], R = s.bR[i];
  let n = 2 + rndi(2 + (si >> 8));
  while (n > 1 && idiv(A, n) < AMIN) n--;
  if (n < 2) return;
  const wts = [0, 0, 0, 0];
  let sum = 0;
  for (let k = 0; k < n; k++) { wts[k] = 64 + rndi(192); sum += wts[k]; }
  const a0 = rndi(1024);
  const cx = s.bx[i], cy = s.by[i], cu = s.bu[i], cv = s.bv[i];
  // every piece gets the smallest bead's worth and a weighted share of the rest
  let left = A;
  const spare = A - n * AMIN;
  const speed = 300 + ((si * 900) >> 8);
  for (let k = 0; k < n; k++) {
    const a = k === n - 1 ? left : AMIN + idiv(spare * wts[k], sum);
    left -= a;
    const j = k === 0 ? i : freeBody(s);
    if (j < 0) { s.bA[i] += a; s.bR[i] = radiusOf(s.bA[i]); continue; }
    const ang = (a0 + idiv(k * 1024, n) + rndi(64)) & 1023;
    const off = (R * 3) >> 2;
    setBody(s, j, cx + ((cosq(ang) * off) >> 14), cy + ((sinq(ang) * off) >> 14),
      cu + ((cosq(ang) * speed) >> 14), cv + ((sinq(ang) * speed) >> 14), a);
    s.bc[j] = 18;
    s.bw[j] = 28;
  }
}

function pour(s) {
  let left = TOTAL;
  let i = 0;
  while (left > AMIN && i < 70) {
    let a = rndi(4) === 0 ? 40 * 16 + rndi(120 * 16) : AMIN + rndi(16 * 16);
    if (a > left) a = left;
    left -= a;
    setBody(s, i, X0 + 1024 + rndi(X1 - X0 - 2048), Y0 + 1024 + rndi(Y1 - Y0 - 2048), 0, 0, a);
    i++;
  }
  if (left > 0 && i > 0) { s.bA[0] += left; s.bR[0] = radiusOf(s.bA[0]); }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const ng = (s.k2 + 128) >> 8;
  if (!s.init) {
    s.init = 1;
    s.seed = rndi(65536);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const n = tnoise(x, y, 3, s.seed + 7) + ((tnoise(x, y, 2, s.seed + 8) - 128) >> 1);
      s.CN[y * W + x] = n < 0 ? 0 : n > 255 ? 255 : n;
      // the sheen: the skylight seen dimly in the honed stone, softened at its sides
      const ex = x < SKX0 ? SKX0 - x : x >= SKX1 ? x - SKX1 + 1 : 0;
      const ey = y < SKY0 ? SKY0 - y : y >= SKY1 ? y - SKY1 + 1 : 0;
      const e = ex + ey;
      s.SH[y * W + x] = e > 15 ? 0 : 255 - e * 17;
    }
    buildSlate(s, ng);
    s.ph1 = rndi(65536); s.ph2 = rndi(65536); s.ph3 = rndi(65536); s.ph4 = rndi(65536);
    s.phs = rndi(65536); s.ph5 = rndi(65536);
    s.cxo = rndi(64 << 8); s.cyo = rndi(128 << 8);
    s.tapT = 60 + rndi(120); s.jolT = 1800 + rndi(3600);
    pour(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ng !== s.ng) buildSlate(s, ng);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// what the ceiling shows at (u, v), LEDs: the skylight with its bars and clouds, the plaster, the lamp
let cr = 0, cg = 0, cb = 0;
function ceiling(s, u, v, skyK) {
  if (u >= SKX0 && u < SKX1 && v >= SKY0 && v < SKY1) {
    if (u === SKX0 || u === SKX1 - 1 || v === SKY0 || v === SKY1 - 1 || u === 31 || u === 32 || v === 6 || v === 7 || v === 38 || v === 39) {
      cr = 26; cg = 24; cb = 24; return;
    }
    const i = v - SKY0;
    const c = s.CN[(((v + (s.cyo >> 8)) & 127) << 6) + ((u + (s.cxo >> 8)) & 63)];
    const k = c > 112 ? (c - 112) * 3 : 0;
    const kk = k > 255 ? 255 : k;
    cr = (SKR[i] + (((250 - SKR[i]) * kk) >> 8)) * skyK >> 8;
    cg = (SKG[i] + (((250 - SKG[i]) * kk) >> 8)) * skyK >> 8;
    cb = (SKB[i] + (((254 - SKB[i]) * kk) >> 8)) * skyK >> 8;
    return;
  }
  const ex = u < SKX0 ? SKX0 - u : u >= SKX1 ? u - SKX1 + 1 : 0;
  const ey = v < SKY0 ? SKY0 - v : v >= SKY1 ? v - SKY1 + 1 : 0;
  let e = ex > ey ? ex + (ey >> 1) : ey + (ex >> 1);
  if (e > 48) e = 48;
  const pb = 256 - e * 2;
  // beams cross the ceiling every 12 LEDs, lit on the skylight side
  const bm = (v + 240) % 12;
  if (bm < 3) {
    const k = bm === 0 ? 150 : 64;
    cr = ((k - 4) * pb) >> 8; cg = ((k - 2) * pb) >> 8; cb = ((k + 4) * pb) >> 8;
  } else {
    cr = (186 * pb) >> 8; cg = (182 * pb) >> 8; cb = (176 * pb) >> 8;
  }
  const dl = (u - LX) * (u - LX) + (v - LY) * (v - LY);
  if (dl < 10) { cr = 255; cg = 240; cb = 214; }
  else if (dl < 200) {
    const g = LG[dl];
    cr += (255 * g) >> 8; cg += (196 * g) >> 8; cb += (128 * g) >> 8;
    if (cr > 255) cr = 255;
    if (cg > 255) cg = 255;
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB, SL = s.SL, SH = s.SH;
  const skyK = 232 + ((sinq(s.ph5 >> 6) * 22) >> 14);
  // the hand's tilt tips every mirror: the reflection slides by twice the tilt over the ceiling height
  const tx = s.tx, ty = s.ty;

  // the slate, with the skylight's sheen sliding with the tilt
  if (tx !== s.sbx || ty !== s.sby || skyK !== s.sbk) {
    s.sbx = tx; s.sby = ty; s.sbk = skyK;
    const SB = s.SB;
    for (let y = 0; y < H; y++) {
      let sy = y + ty;
      sy = sy < 0 ? 0 : sy > H - 1 ? H - 1 : sy;
      for (let x = 0; x < W; x++) {
        let sx = x + tx;
        sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
        const q = (y * W + x) * 3;
        const sh = (SH[sy * W + sx] * skyK) >> 8;
        SB[q] = SL[q] + ((sh * 14) >> 8);
        SB[q + 1] = SL[q + 1] + ((sh * 18) >> 8);
        SB[q + 2] = SL[q + 2] + ((sh * 26) >> 8);
      }
    }
  }
  FB.set(s.SB);

  // a dark ring round each body where it sits on the stone
  for (let i = 0; i < MAXB; i++) {
    if (!s.ba[i]) continue;
    const R = s.bR[i];
    const band = R < 410 ? R : 410; // Q8 LEDs
    const reach = R + band;
    const x0 = Math.max(0, (s.bx[i] - reach) >> 8), x1 = Math.min(W - 1, (s.bx[i] + reach) >> 8);
    const y0 = Math.max(0, (s.by[i] - reach) >> 8), y1 = Math.min(H - 1, (s.by[i] + reach) >> 8);
    const r2 = (R * R) >> 6, o2 = (reach * reach) >> 6;
    const invSpan = idiv(116 << 16, o2 - r2);
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 8) + 128 - s.by[i];
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 8) + 128 - s.bx[i];
        const d2 = (dx * dx + dy * dy) >> 6;
        if (d2 <= r2 || d2 >= o2) continue;
        const k = 140 + (((d2 - r2) * invSpan) >> 16);
        const q = (y * W + x) * 3;
        FB[q] = (FB[q] * k) >> 8; FB[q + 1] = (FB[q + 1] * k) >> 8; FB[q + 2] = (FB[q + 2] * k) >> 8;
      }
    }
  }

  // the mercury: each LED a mirror facing up through the flat and outward round the rim
  for (let i = 0; i < MAXB; i++) {
    if (!s.ba[i]) continue;
    const R = s.bR[i];
    const wob = (s.bw[i] * cosq(s.bp[i])) >> 14;
    const sxk = 256 + wob, syk = 256 - wob;
    const reach = R + (R >> 2) + 256;
    const x0 = Math.max(0, (s.bx[i] - reach) >> 8), x1 = Math.min(W - 1, (s.bx[i] + reach) >> 8);
    const y0 = Math.max(0, (s.by[i] - reach) >> 8), y1 = Math.min(H - 1, (s.by[i] + reach) >> 8);
    const R2s = (R * R) >> 6;
    const invR = idiv(1 << 26, R2s);
    const invR1 = idiv(1 << 24, R);
    const ui = R > LC ? idiv((R - LC) << 8, R) : 0;
    const invRim = idiv(65536, 256 - ui);
    const ulim = 256 + idiv(128 << 8, R); // half an LED past the edge, in u
    const u2lim = (ulim * ulim) >> 4;
    const gk = R < 768 ? 256 : R < 1536 ? idiv((1536 - R) * 256, 768) : 0; // the glint fades out from 3 to 6 LEDs
    for (let y = y0; y <= y1; y++) {
      const dys = ((((y << 8) + 128 - s.by[i]) * syk) >> 8);
      for (let x = x0; x <= x1; x++) {
        const dxs = ((((x << 8) + 128 - s.bx[i]) * sxk) >> 8);
        const d2s = (dxs * dxs + dys * dys) >> 6;
        const u2 = (d2s * invR) >> 14;
        if (u2 >= u2lim || u2 >= 16384) continue;
        const u = SQ12[u2];
        let al = 128 - (((u - 256) * R) >> 8);
        if (al <= 0) continue;
        if (al > 256) al = 256;
        let nr = u <= ui ? 0 : ((u - ui) * invRim) >> 8;
        if (nr > 256) nr = 256;
        const ru = RU[u < 1 ? 1 : u];
        const dirx = ((((dxs * invR1) >> 16) * ru) >> 8), diry = ((((dys * invR1) >> 16) * ru) >> 8);
        const wc = WC[nr], ww = WW[nr];
        let r = 0, g = 0, b = 0;
        if (wc) {
          const F = FT[nr];
          ceiling(s, x + tx + ((dirx * F) >> 12), y + ty + ((diry * F) >> 12), skyK);
          // far across the ceiling the rim squeezes it to a blur: fade toward its mean
          const wf = FW[nr];
          r += ((cr * (256 - wf) + 150 * wf) >> 8) * wc;
          g += ((cg * (256 - wf) + 148 * wf) >> 8) * wc;
          b += ((cb * (256 - wf) + 146 * wf) >> 8) * wc;
        }
        if (ww) {
          // the walls: the north window bright, the rest dim plaster
          let wn = (-diry - 80) * 2;
          wn = wn < 0 ? 0 : wn > 256 ? 256 : wn;
          const bar = ((dirx + 256) >> 5) & 3 ? 256 : 120;
          wn = (wn * bar) >> 8;
          r += (64 + (((236 - 64) * wn) >> 8)) * ww;
          g += (60 + (((244 - 60) * wn) >> 8)) * ww;
          b += (58 + (((255 - 58) * wn) >> 8)) * ww;
        }
        const wd = 256 - wc - ww;
        r += 10 * wd; g += 11 * wd; b += 14 * wd;
        r = (r * 205) >> 16; g = (g * 210) >> 16; b = (b * 222) >> 16;
        if (gk) {
          // the window and the lamp shrunk to a point on a small bead, up and to the left of its middle
          const hx = (dxs * invR1 >> 16) + 77, hy = (dys * invR1 >> 16) + 115; // Q8 of the radius
          const h2 = (hx * hx + hy * hy) >> 8;
          if (h2 < 52) {
            const k = ((52 - h2) * gk) >> 6;
            r += (k * 250) >> 8; g += (k * 250) >> 8; b += (k * 255) >> 8;
            if (r > 255) r = 255;
            if (g > 255) g = 255;
            if (b > 255) b = 255;
          }
        }
        const q = (y * W + x) * 3;
        FB[q] += ((r - FB[q]) * al) >> 8;
        FB[q + 1] += ((g - FB[q + 1]) * al) >> 8;
        FB[q + 2] += ((b - FB[q + 2]) * al) >> 8;
      }
    }
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}
