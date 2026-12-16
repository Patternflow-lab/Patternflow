// ===== Patternflow pattern =====
// Title:   Doodlebugs
// Family:  antlionpit
// Idea:    Antlion larvae keep their pits in dry sand by flicking sand out of them, and the sand they flick lands in their neighbours' pits, so pits that crowd each other fill up and their diggers plough away under the sand to dig again, until the ground settles into evenly spaced funnels that swallow the ants walking over their rims.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 546; the pit-building antlion larva (Myrmeleon), whose pits stand at the sand's angle of repose and are spread out over the ground because each larva's flung sand falls into the pits around it
// Round:   546
// ===============================
// @matrix 64x128
// @knobs Hunger=-1..1, Larvae=0..4, Room=-1..1, Sun=-1..1
//
// Knob 1: Hunger. How hungry the larvae are. At -1 they are fed and keep pits three LEDs in radius, flicking now and then; at the opening, 0, pits eight LEDs in radius and a steady patter of flung sand; at 1 they are starving, dig funnels fourteen LEDs in radius and throw sand hard and far, so it rains into the neighbours' pits.
// Knob 2: Larvae. How many larvae live in the patch: none, five, twelve at the opening, twenty-four, thirty-six. A new one surfaces where the ground is emptiest and digs at once; one that leaves lets its pit slump in.
// Knob 3: Room. How close a larva lets a neighbour dig. At -1 they put up with anyone, and the pits widen until their rims meet in sharp ridges; at the opening a pit stays a little smaller than the gap to its nearest neighbour allows; at 1 every larva wants the ground to itself, pits shrink away from each other and the crowded ones move off.
// Knob 4: Sun. How high the sun stands. At -1 it is six degrees over the sand, each pit is nearly all blue shadow with a thin lit rim, and the ripples stand out in long bars; at the opening, 22 degrees, the shadow fills more than half of each pit and the far wall shines warm white; at 1, 58 degrees, the sand turns pale and the pits are shallow-looking dishes lit on one side.
//
// The picture. Seen from straight above, a patch of fine dry sand under the sun. Each pit is a cone cut at the angle of repose, 35 degrees, lit on the wall that faces the sun and shadowed on the wall below it, with a halo of flung sand round its rim. The larva sits out of sight at the bottom; when it throws, its jaws show for a moment and a few grains fly out on arcs, their shadows racing under them. A larva that moves on ploughs a winding furrow under the surface, the doodle the larvae are named for, and starts a new pit where it finds room. Ants cross the sand; one that steps over a rim slides, the larva pelts it with sand, and most are pulled under. Later the larva throws the husk out.
//
// The weather. The sun swings slowly round the sky over minutes, cloud shadows half the panel wide drift over the sand, and every one to three minutes a gust blows: ripples rise across the sand at right angles to it, the furrows soften and the pits fill, then every larva digs itself out at once. The first update runs twenty seconds so the patch opens dug.
//
// The device twin, doodlebugs.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const WARM = 600; // ticks run before the first frame
const MAXP = 46; // pits
const MAXL = 36; // larvae
const MAXA = 10; // ants
const MAXG = 96; // grains in the air
const MAXK = 8; // husks on the sand
const SLOPE = 182; // the angle of repose as a slope, Q8 (35.4 degrees)
const LARV = [0, 5, 12, 24, 36];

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

// distance and its reciprocal from a squared distance in LED^2 x 16: Q8 LEDs and 64/sqrt(j) in Q10
const SQT = new Int32Array(4096), RC = new Int32Array(4096);
for (let j = 0; j < 4096; j++) {
  SQT[j] = isqrt(j << 12);
  RC[j] = j ? idiv(16777216, isqrt(j << 16)) : 0;
}
// the half chord of a unit circle at offset i/256, Q8
const CIRC = new Int32Array(257);
for (let i = 0; i <= 256; i++) CIRC[i] = isqrt(65536 - i * i);
// 1/sqrt(1 + i/256) in Q12, i the squared slope in Q8
const INVN = new Int32Array(256);
for (let i = 0; i < 256; i++) INVN[i] = idiv(16777216, isqrt((256 + i) << 16));
const INVS = INVN[(SLOPE * SLOPE) >> 8];
// the furrow's cross-section by squared distance from the larva in steps of 1/8 LED^2: 22 height steps deep
// at the middle, level at 1.4 LEDs, a ridge 8 high at 2 LEDs, level again at 2.6
const GROOVE = new Int32Array(56);
for (let k = 0; k < 56; k++) {
  const dq = isqrt(k * 32); // LEDs x 16
  if (dq < 22) GROOVE[k] = -idiv(22 * (484 - dq * dq), 484);
  else if (dq < 42) { const t = dq - 22; GROOVE[k] = idiv(8 * t * (20 - t), 100); }
}
// the mound a landed grain leaves, in height steps: (1 2 2 1) across times (1 2 2 1) down
const MOUND = [1, 2, 2, 1, 2, 4, 4, 2, 2, 4, 4, 2, 1, 2, 2, 1];
// smoothstep, Q8
const SMO = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMO[i] = (i * i * (768 - 2 * i)) >> 16;
// a wind ripple's profile over one wavelength of 256 steps: a long gentle stoss and a steep lee,
// rounded, in Q7 heights, and its slope per step in Q4
const PROF = new Int32Array(256), DPROF = new Int32Array(256);
{
  const raw = new Int32Array(256);
  for (let i = 0; i < 256; i++) raw[i] = i < 192 ? -128 + idiv(i * 256, 192) : 128 - (i - 192) * 4;
  for (let i = 0; i < 256; i++) {
    let sum = 0;
    for (let k = -12; k <= 12; k++) sum += raw[(i + k) & 255];
    PROF[i] = idiv(sum, 25);
  }
  for (let i = 0; i < 256; i++) DPROF[i] = (PROF[(i + 1) & 255] - PROF[(i - 1) & 255]) * 8;
}

// a lattice hash and value noise over it: xq, yq in Q8 LEDs, cells of 1 << sh LEDs, 0..255
function hsh(x, y, sd) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(sd, 1103515245)) | 0;
  h = Math.imul(h ^ (h >>> 15), -2048144777);
  h ^= h >>> 13;
  return h & 255;
}
function vnoise(xq, yq, sh, sd) {
  const cx = xq >> (8 + sh), cy = yq >> (8 + sh);
  const fx = SMO[(xq >> sh) & 255], fy = SMO[(yq >> sh) & 255];
  const a = hsh(cx, cy, sd), b = hsh(cx + 1, cy, sd), c = hsh(cx, cy + 1, sd), d = hsh(cx + 1, cy + 1, sd);
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

function newState() {
  return {
    init: 0, acc: 0, tk: 0, seed: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    // pits: alive, centre (Q8 LEDs), radius and its target (Q8), fill (Q10 heights), owner larva, quick slump
    pa: new Uint8Array(MAXP), px: new Int32Array(MAXP), py: new Int32Array(MAXP),
    pr: new Int32Array(MAXP), pt: new Int32Array(MAXP), pf: new Int32Array(MAXP),
    po: new Int32Array(MAXP), pq: new Uint8Array(MAXP), pw: new Int32Array(MAXP),
    // larvae: alive, pit or -1, place (Q8), heading, turn, ticks wandering, size (Q8), fed, pressure, husk timer, throw timer
    la: new Uint8Array(MAXL), lp: new Int32Array(MAXL), lx: new Int32Array(MAXL), ly: new Int32Array(MAXL),
    lh: new Int32Array(MAXL), lt: new Int32Array(MAXL), lw: new Int32Array(MAXL), ls: new Int32Array(MAXL),
    lf: new Int32Array(MAXL), lb: new Int32Array(MAXL), lk: new Int32Array(MAXL), lj: new Int32Array(MAXL),
    lq: new Int32Array(MAXL), // patience: ticks left before a larva that has caught nothing moves on
    // ants: state (0 none, 1 walking, 2 caught), place, heading, strength, timer
    aa: new Uint8Array(MAXA), ax: new Int32Array(MAXA), ay: new Int32Array(MAXA), ah: new Int32Array(MAXA),
    ag: new Int32Array(MAXA), at: new Int32Array(MAXA),
    antT: 0,
    // grains in flight: alive, start, step, flight, age, husk
    ga: new Uint8Array(MAXG), gx: new Int32Array(MAXG), gy: new Int32Array(MAXG), gu: new Int32Array(MAXG),
    gv: new Int32Array(MAXG), gT: new Int32Array(MAXG), gt: new Int32Array(MAXG), gk: new Uint8Array(MAXG),
    // husks lying on the sand
    ka: new Uint8Array(MAXK), kx: new Int32Array(MAXK), ky: new Int32Array(MAXK), kt: new Int32Array(MAXK),
    // weather
    wind: 0, windT: 20, gustT: 0, gustL: 0,
    rdA: 0, raA: 0, rdB: 256, raB: 0, rs: 0, rph: 0,
    cdir: 0, cx: 0, cy: 0, az0: 0, ph1: 0, ph2: 0, ph3: 0,
    row: 0,
    BH: new Int16Array(NPX), ZB: new Int16Array(NPX), WARP: new Int16Array(NPX), ALB: new Int8Array(NPX),
    RM: new Uint8Array(NPX), // how much of the wind ripples a patch still has, 255 untouched
    // the open sand's light, kept between frames and redone for the rows that changed or when the sun moves
    LIT: new Uint16Array(NPX), DX0: new Int16Array(H), DX1: new Int16Array(H), // each row's changed span, x0 > x1 when clean
    // each LED's pit wall: its light, its shade from the depth, and how much of the LED the pit covers (0 none)
    PL: new Uint16Array(NPX), PA: new Uint16Array(NPX), PC: new Uint16Array(NPX),
    dk: new Int32Array(MAXP * 5), // each pit as the kept light has it: radius, floor, centre, wall slope
    rk: new Int32Array(10), // the ripple settings and the sun the kept light was made with
    cgT: -9, // the tick the cloud grid was made at
    LUT: new Int32Array(288 * 3), PLUT: new Int32Array(257 * 3), KLUT: new Int32Array(257 * 3), CC: new Int32Array(17),
    FB: new Uint8Array(NPX * 3), CG: new Int32Array(17 * 33),
  };
}

// the radius a larva wants, Q8: 3 LEDs when fed, 8 at the opening, 14 starving
function wantR(s, l) {
  const k1 = s.k1;
  let r = k1 < 0 ? 2048 + ((k1 * 1280) >> 8) : 2048 + ((k1 * 1536) >> 8);
  r = (r * s.ls[l]) >> 8;
  if (s.k3 < 0) r = (r * (256 - ((s.k3 * 128) >> 8))) >> 8; // nobody to argue with: wider pits
  if (s.lf[l] > 0) r = (r * 3) >> 2;
  return r > 4032 ? 4032 : r; // the distance tables stop at 15.75 LEDs
}
// how much of the gap to the nearest pit a pit may fill, Q8
function capF(s) {
  const k3 = s.k3;
  return k3 < 0 ? 128 - ((k3 * 54) >> 8) : 128 - ((k3 * 70) >> 8);
}
// the squared distance from a point to the nearest live pit centre other than skip, Q16 (capped)
function nearest2(s, x, y, skip) {
  let best = 1 << 30;
  for (let p = 0; p < MAXP; p++) {
    if (!s.pa[p] || p === skip) continue;
    const dx = (s.px[p] - x) >> 4, dy = (s.py[p] - y) >> 4;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return best; // Q8 squared, in (Q4)^2 = LED^2 x 256
}
function freePit(s) {
  for (let p = 0; p < MAXP; p++) if (!s.pa[p]) return p;
  return -1;
}
function startPit(s, l, x, y, r) {
  const p = freePit(s);
  if (p < 0) return;
  s.pa[p] = 1; s.px[p] = x; s.py[p] = y; s.pr[p] = r; s.pt[p] = r; s.pf[p] = 0;
  s.po[p] = l; s.pq[p] = 0; s.pw[p] = 0;
  s.lp[l] = p; s.lb[l] = 0; s.lj[l] = rndi(8); s.lq[l] = 450 + rndi(750);
}
// a new larva surfaces where the ground is emptiest and digs at once
function spawnLarva(s, l) {
  s.la[l] = 1; s.lp[l] = -1;
  s.ls[l] = 205 + rndi(116);
  s.lf[l] = 0; s.lb[l] = 0; s.lk[l] = 0; s.lw[l] = 0;
  s.lh[l] = rndi(1024); s.lt[l] = 0;
  let bx = 0, by = 0, bd = -1;
  for (let c = 0; c < 12; c++) {
    const x = (5 + rndi(54)) * 256 + 128, y = (5 + rndi(118)) * 256 + 128;
    const d = nearest2(s, x, y, -1);
    if (d > bd) { bd = d; bx = x; by = y; }
  }
  s.lx[l] = bx; s.ly[l] = by;
  startPit(s, l, bx, by, 256);
}
function leavePit(s, l, quick) {
  const p = s.lp[l];
  if (p >= 0) { s.po[p] = -1; s.pq[p] = quick; }
  s.lp[l] = -1;
}

// a box of the sand changed: its light is redone at the next frame
function dirty(s, x0, x1, y0, y1) {
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  for (let y = y0; y <= y1; y++) {
    if (x0 < s.DX0[y]) s.DX0[y] = x0;
    if (x1 > s.DX1[y]) s.DX1[y] = x1;
  }
}

// a filled pit leaves a disc of smooth sand in the ripples
function smoothDisc(s, px, py, R) {
  const r = (R >> 8) + 1, cx = px >> 8, cy = py >> 8, r2 = (R >> 4) * (R >> 4);
  dirty(s, cx - r, cx + r, cy - r, cy + r);
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const dx = ((x << 8) + 128 - px) >> 4, dy = ((y << 8) + 128 - py) >> 4;
    if (dx * dx + dy * dy < r2) s.RM[y * W + x] = 0;
  }
}

function throwGrain(s, x, y, ang, dist, husk) {
  for (let g = 0; g < MAXG; g++) {
    if (s.ga[g]) continue;
    const T = 6 + (dist >> 9);
    s.ga[g] = 1; s.gx[g] = x; s.gy[g] = y; s.gT[g] = T; s.gt[g] = 0; s.gk[g] = husk;
    s.gu[g] = idiv((cosq(ang) >> 6) * dist, T << 8);
    s.gv[g] = idiv((sinq(ang) >> 6) * dist, T << 8);
    return;
  }
}
// one flick of the head: a few grains out over the rim, aimed at an ant when there is one
function flick(s, l, p, aim) {
  const k1 = s.k1;
  const n = 1 + rndi(3) + (k1 > 128 ? 1 : 0);
  const reach = 1536 + (k1 + 256) * 12;
  const base = aim >= 0 ? aim : rndi(1024);
  const spread = aim >= 0 ? 90 : 400;
  for (let i = 0; i < n; i++) {
    const a = base + rndi(spread) - (spread >> 1);
    const dist = s.pr[p] + 256 + rndi(reach);
    throwGrain(s, s.px[p] + rndi(256) - 128, s.py[p] + rndi(256) - 128, a, dist, 0);
  }
  s.pf[p] = s.pf[p] > 96 ? s.pf[p] - 96 : 0;
  s.pw[p] = 4; // jaws show
}

function landGrain(s, g) {
  const x = s.gx[g] + s.gu[g] * s.gT[g], y = s.gy[g] + s.gv[g] * s.gT[g];
  if (s.gk[g]) {
    for (let k = 0; k < MAXK; k++) if (!s.ka[k]) { s.ka[k] = 1; s.kx[k] = x; s.ky[k] = y; s.kt[k] = 0; break; }
    return;
  }
  for (let p = 0; p < MAXP; p++) {
    if (!s.pa[p]) continue;
    const dx = (x - s.px[p]) >> 4, dy = (y - s.py[p]) >> 4, r = s.pr[p] >> 4;
    if (dx * dx + dy * dy < r * r) { s.pf[p] += 80; return; }
  }
  const cx = x >> 8, cy = y >> 8;
  dirty(s, cx - 2, cx + 3, cy - 2, cy + 3);
  for (let oy = -1; oy < 3; oy++) for (let ox = -1; ox < 3; ox++) {
    const xx = cx + ox, yy = cy + oy;
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const i = yy * W + xx;
    // the grain buries the ripple it lands on, and leaves a low mound four LEDs across
    s.RM[i] = s.RM[i] > 40 ? s.RM[i] - 40 : 0;
    const v = s.BH[i] + MOUND[(oy + 1) * 4 + ox + 1];
    s.BH[i] = v > 700 ? 700 : v;
  }
}

// the furrow a wandering larva ploughs: a rounded groove under three LEDs wide with the sand it pushes aside
// piled in a low ridge along each side
function plough(s, l) {
  const x = s.lx[l], y = s.ly[l];
  const cx = x >> 8, cy = y >> 8;
  dirty(s, cx - 4, cx + 4, cy - 4, cy + 4);
  for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) {
    const xx = cx + ox, yy = cy + oy;
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const dx = ((xx << 8) + 128 - x) >> 4, dy = ((yy << 8) + 128 - y) >> 4;
    const d2 = dx * dx + dy * dy; // LED^2 x 256
    if (d2 >= 1764) continue;
    const i = yy * W + xx;
    const g = GROOVE[d2 >> 5];
    if (g < 0) { if (s.BH[i] > g) s.BH[i] = g; s.RM[i] = 0; }
    else if (g > 0) { if (s.BH[i] < g) s.BH[i]++; s.RM[i] = s.RM[i] >> 1; }
  }
}

function tick(s) {
  s.tk++;
  const k1 = s.k1;
  // gusts: every one to three and a half minutes the wind gets up for five to fifteen seconds
  if (--s.gustT <= 0) {
    if (s.gustL > 0) { s.gustL = 0; s.windT = 18; s.gustT = 1800 + rndi(4500); }
    else {
      s.gustL = 1; s.windT = 170 + rndi(80); s.gustT = 150 + rndi(300);
      const d = rndi(1024);
      s.rs = s.raA < s.raB ? 0 : 1;
      if (s.rs === 0) s.rdA = d; else s.rdB = d;
    }
  }
  s.wind += (s.windT - s.wind) >> 5;
  if (s.windT > s.wind) s.wind++;
  // ripples: the set that matches the gust grows while it blows, the other dies away over a minute
  if (s.wind > 70) {
    const g = (s.wind - 70) >> 5;
    if (s.rs === 0) { s.raA = Math.min(256, s.raA + g); if ((s.tk & 3) === 0 && s.raB > 0) s.raB--; }
    else { s.raB = Math.min(256, s.raB + g); if ((s.tk & 3) === 0 && s.raA > 0) s.raA--; }
    s.rph = (s.rph + (s.wind >> 2)) & 65535;
  } else if ((s.tk & 63) === 0) {
    if (s.raA > 0) s.raA--;
    if (s.raB > 0) s.raB--;
  }
  // clouds drift, the sun swings
  if ((s.tk & 63) === 0) s.cdir = (s.cdir + rndi(41) - 20) & 1023;
  const cs = 24 + (s.wind >> 4);
  s.cx = (s.cx + ((cosq(s.cdir) * cs) >> 14)) & 16777215;
  s.cy = (s.cy + ((sinq(s.cdir) * cs) >> 14)) & 16777215;
  s.ph1 = (s.ph1 + 5) & 65535; s.ph2 = (s.ph2 + 2) & 65535; s.ph3 = (s.ph3 + 6) & 65535;

  // larvae come and go with the knob, one a tick
  const want = LARV[(s.k2 + 128) >> 8];
  let alive = 0;
  for (let l = 0; l < MAXL; l++) alive += s.la[l];
  if (alive < want) {
    for (let l = 0; l < MAXL; l++) if (!s.la[l]) { spawnLarva(s, l); break; }
  } else if (alive > want) {
    for (let l = MAXL - 1; l >= 0; l--) if (s.la[l]) { leavePit(s, l, 1); s.la[l] = 0; break; }
  }

  const cf = capF(s);
  for (let l = 0; l < MAXL; l++) {
    if (!s.la[l]) continue;
    if (s.lf[l] > 0) s.lf[l]--;
    const p = s.lp[l];
    if (p < 0) {
      // ploughing along under the sand
      s.lw[l]++;
      if ((s.tk & 15) === 0) s.lt[l] = s.lt[l] + rndi(9) - 4;
      if (s.lt[l] > 9) s.lt[l] = 9; else if (s.lt[l] < -9) s.lt[l] = -9;
      s.lh[l] = (s.lh[l] + s.lt[l]) & 1023;
      const x = s.lx[l], y = s.ly[l];
      if (x < 1024 || x > (W - 4) * 256 || y < 1024 || y > (H - 4) * 256) {
        const tx = (W * 128) - x, ty = (H * 128) - y;
        const a = (cosq(s.lh[l]) >> 8) * (tx >> 8) + (sinq(s.lh[l]) >> 8) * (ty >> 8);
        if (a < 0) s.lh[l] = (s.lh[l] + 24) & 1023;
      }
      s.lx[l] += (cosq(s.lh[l]) * 21) >> 14;
      s.ly[l] += (sinq(s.lh[l]) * 21) >> 14;
      plough(s, l);
      if (s.lw[l] > 150 && (s.tk & 7) === 0) {
        const w = wantR(s, l);
        const d2 = nearest2(s, s.lx[l], s.ly[l], -1);
        const room = (isqrt(d2) * 16 * cf) >> 8;
        if (room * 8 >= w * 7 || s.lw[l] > 750) startPit(s, l, s.lx[l], s.ly[l], 256);
      }
      continue;
    }
    // keeping a pit
    const w = wantR(s, l);
    const nn = isqrt(nearest2(s, s.px[p], s.py[p], p)) * 16; // Q8 LEDs
    const cap = (nn * cf) >> 8;
    let tgt = w < cap ? w : cap;
    if (tgt < 768) tgt = 768;
    s.pt[p] = tgt;
    const grow = s.pr[p] < tgt - 64;
    if (s.pr[p] < tgt) s.pr[p] = Math.min(tgt, s.pr[p] + 22);
    else if (s.pr[p] > tgt) s.pr[p] = Math.max(tgt, s.pr[p] - 12);
    // an ant on the wall
    let aim = -1;
    for (let a = 0; a < MAXA; a++) {
      if (s.aa[a] !== 1) continue;
      const dx = (s.ax[a] - s.px[p]) >> 4, dy = (s.ay[a] - s.py[p]) >> 4, r = s.pr[p] >> 4;
      if (dx * dx + dy * dy < r * r) {
        // the angle to the ant from the sign pattern and a table-free octant estimate
        aim = angleOf(dx, dy);
        break;
      }
    }
    const D = (s.pr[p] * SLOPE) >> 10; // depth, Q6
    const fill = s.pf[p] >> 4;
    if (--s.lj[l] <= 0) {
      let next;
      if (aim >= 0) next = 4;
      else if (grow) next = 3;
      else if (fill > 4) next = 6;
      else next = 40 - ((k1 * 20) >> 8) + rndi(70);
      flick(s, l, p, aim);
      s.lj[l] = next;
    }
    if (s.lk[l] > 0 && --s.lk[l] === 0) {
      throwGrain(s, s.px[p], s.py[p], rndi(1024), s.pr[p] + 768 + rndi(1024), 1);
      s.pw[p] = 6;
    }
    // pressure to move: squeezed by neighbours or filled faster than it can dig, or nothing caught for a minute or two
    if (cap * 2 < w) s.lb[l] += 2;
    if (fill * 3 > D) s.lb[l] += 1;
    else if (s.lb[l] > 0) s.lb[l]--;
    if (s.lf[l] === 0 && --s.lq[l] <= 0) s.lb[l] = 361;
    if (s.lb[l] > 360) {
      leavePit(s, l, 0);
      s.lx[l] = s.px[p]; s.ly[l] = s.py[p];
      s.lh[l] = rndi(1024); s.lt[l] = rndi(9) - 4; s.lw[l] = 0; s.lb[l] = 0;
    }
  }

  // pits: wind blows sand in, empty ones slump
  const wf = (s.wind * s.wind) >> 12;
  for (let p = 0; p < MAXP; p++) {
    if (!s.pa[p]) continue;
    if (s.pw[p] > 0) s.pw[p]--;
    s.pf[p] += wf;
    if (s.po[p] < 0) s.pf[p] += s.pq[p] ? 160 : 24;
    const D = (s.pr[p] * SLOPE) >> 10;
    if ((s.pf[p] >> 4) >= D) {
      if (s.po[p] < 0) { s.pa[p] = 0; smoothDisc(s, s.px[p], s.py[p], s.pr[p]); }
      else s.pf[p] = D << 4;
    }
  }

  // grains in the air
  for (let g = 0; g < MAXG; g++) {
    if (!s.ga[g]) continue;
    if (++s.gt[g] >= s.gT[g]) { landGrain(s, g); s.ga[g] = 0; }
  }
  // husks sink into the sand
  for (let k = 0; k < MAXK; k++) if (s.ka[k] && ++s.kt[k] > 1800 + (s.wind << 1)) s.ka[k] = 0;

  // ants come in from the edges
  if (--s.antT <= 0) {
    s.antT = 90 + rndi(180);
    for (let a = 0; a < MAXA; a++) {
      if (s.aa[a]) continue;
      const e = rndi(4);
      let x, y, h;
      if (e === 0) { x = rndi(W << 8); y = -256; h = 256; }
      else if (e === 1) { x = rndi(W << 8); y = (H << 8) + 255; h = 768; }
      else if (e === 2) { x = -256; y = rndi(H << 8); h = 0; }
      else { x = (W << 8) + 255; y = rndi(H << 8); h = 512; }
      s.aa[a] = 1; s.ax[a] = x; s.ay[a] = y; s.ah[a] = (h + rndi(300) - 150) & 1023;
      s.ag[a] = 12 + rndi(18); s.at[a] = 0;
      break;
    }
  }
  for (let a = 0; a < MAXA; a++) {
    if (!s.aa[a]) continue;
    if (s.aa[a] === 2) {
      if (++s.at[a] > 50) s.aa[a] = 0;
      continue;
    }
    s.ah[a] = (s.ah[a] + rndi(41) - 20) & 1023;
    let vx = (cosq(s.ah[a]) * 26) >> 14, vy = (sinq(s.ah[a]) * 26) >> 14;
    // on a pit wall the sand runs under its feet
    for (let p = 0; p < MAXP; p++) {
      if (!s.pa[p]) continue;
      const dx = s.ax[a] - s.px[p], dy = s.ay[a] - s.py[p];
      const ex = dx >> 4, ey = dy >> 4, r = s.pr[p] >> 4;
      const e2 = ex * ex + ey * ey;
      if (e2 >= r * r) continue;
      const D = (s.pr[p] * SLOPE) >> 10;
      if ((s.pf[p] >> 4) * 4 > D * 3) break;
      const j = e2 >> 4;
      const rc = RC[j > 4095 ? 4095 : j];
      const nx = (dx * rc) >> 10, ny = (dy * rc) >> 10; // Q12 unit vector outward
      // scrabble outward at its strength, slide inward at 2.6 LEDs a second
      vx = ((vx * 5) >> 4) + ((nx * (s.ag[a] - 22)) >> 12);
      vy = ((vy * 5) >> 4) + ((ny * (s.ag[a] - 22)) >> 12);
      if (j < 20 && s.po[p] >= 0) {
        s.aa[a] = 2; s.at[a] = 0; s.ax[a] = s.px[p]; s.ay[a] = s.py[p];
        const l = s.po[p];
        s.lf[l] = 1800; s.lk[l] = 240 + rndi(240); s.lq[l] = 450 + rndi(750);
        s.pw[p] = 50;
      }
      break;
    }
    if (s.aa[a] !== 1) continue;
    s.ax[a] += vx; s.ay[a] += vy;
    if (s.ax[a] < -512 || s.ax[a] > (W << 8) + 512 || s.ay[a] < -512 || s.ay[a] > (H << 8) + 512) s.aa[a] = 0;
  }
  // a flung grain that hits an ant knocks it down the wall
  for (let a = 0; a < MAXA; a++) {
    if (s.aa[a] !== 1) continue;
    for (let g = 0; g < MAXG; g++) {
      if (!s.ga[g] || s.gt[g] !== s.gT[g] - 1) continue;
      const x = s.gx[g] + s.gu[g] * s.gT[g], y = s.gy[g] + s.gv[g] * s.gT[g];
      const dx = (x - s.ax[a]) >> 4, dy = (y - s.ay[a]) >> 4;
      if (dx * dx + dy * dy < 900) { s.ag[a] = s.ag[a] > 4 ? s.ag[a] - 2 : 2; }
    }
  }

  // the sand settles: four rows a tick (eight in a gust) soften and sink back toward level
  const rows = s.wind > 100 ? 8 : 4;
  const dec = s.wind > 100 ? 5 : 7;
  const rr = s.wind > 90 ? (s.wind - 90) >> 3 : 0;
  const BH = s.BH, RM = s.RM;
  for (let n = 0; n < rows; n++) {
    const y = s.row;
    s.row = (s.row + 1) % H;
    const up = y > 0 ? -W : 0, dn = y < H - 1 ? W : 0;
    let h0 = W, h1 = -1, m0 = W, m1 = -1;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const c = BH[i];
      const lf = x > 0 ? BH[i - 1] : c, rt = x < W - 1 ? BH[i + 1] : c;
      let v = c + ((lf + rt + BH[i + up] + BH[i + dn] - 4 * c) >> 4);
      v -= v >> dec;
      if (v !== c) { BH[i] = v; if (x < h0) h0 = x; h1 = x; }
      if (rr && RM[i] < 255) { const m = RM[i] + rr; RM[i] = m > 255 ? 255 : m; if (x < m0) m0 = x; m1 = x; }
    }
    if (h1 >= 0) dirty(s, h0 - 1, h1 + 1, y - 1, y + 1);
    if (m1 >= 0) dirty(s, m0, m1, y, y);
  }
}

// an angle in 1024ths of a turn from a vector, by a 32-step search of the sine table's octant
function angleOf(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) a = idiv(ay * 128, ax); else a = 256 - idiv(ax * 128, ay);
  // a is roughly linear in the angle: 0..256 over the first quadrant
  if (dx < 0) a = 512 - a;
  if (dy < 0) a = 1024 - a;
  return a & 1023;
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
  if (!s.init) {
    s.init = 1;
    s.seed = rndi(65536);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const xq = x << 8, yq = y << 8;
      s.WARP[i] = (vnoise(xq, yq, 4, s.seed) - 128) * 3 + ((vnoise(xq, yq, 3, s.seed + 1) - 128) >> 1);
      s.RM[i] = 255;
      s.ALB[i] = ((vnoise(xq, yq, 2, s.seed + 2) * 3) >> 5) + (vnoise(xq, yq, 4, s.seed + 3) >> 4) - 19;
    }
    s.DX0.fill(0); s.DX1.fill(W - 1);
    s.rk[0] = -1;
    s.az0 = rndi(1024); s.ph1 = rndi(65536); s.ph2 = rndi(65536); s.ph3 = rndi(65536);
    s.cdir = rndi(1024); s.cx = rndi(1 << 20); s.cy = rndi(1 << 20);
    s.gustT = 600 + rndi(2400); s.wind = 18;
    s.rdA = rndi(1024); s.raA = 90 + rndi(70); s.rdB = rndi(1024); s.rs = 1;
    s.antT = 30;
    // the larvae start in their pits, a few still ploughing
    const n = LARV[(s.k2 + 128) >> 8];
    for (let l = 0; l < n; l++) {
      spawnLarva(s, l);
      const p = s.lp[l];
      if (rndi(4) === 0) { leavePit(s, l, 1); s.pa[p] = 0; s.lw[l] = rndi(120); }
      else s.pr[p] = (wantR(s, l) * (150 + rndi(100))) >> 8;
    }
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB, BH = s.BH, ZB = s.ZB, ALB = s.ALB, WARP = s.WARP, CG = s.CG, RM = s.RM;
  // the sun: its height from the knob, 6 to 58 degrees, 22 at the opening; its bearing swings slowly round
  const k4 = s.k4;
  const el = k4 < 0 ? 58 + ((k4 * 40) >> 8) : 58 + ((k4 * 107) >> 8);
  const az = (s.az0 + ((sinq(s.ph1 >> 6) * 70) >> 14) + ((sinq(s.ph2 >> 6) * 40) >> 14)) & 1023;
  const se = sinq(el), ce = cosq(el); // Q14
  const ux = cosq(az), uy = sinq(az); // toward the sun, Q14
  const Lx = (ux * ce) >> 16, Ly = (uy * ce) >> 16, Lz = se >> 2; // Q12
  const tanE = idiv(se * 256, ce); // Q8
  // the flat sand is set to one colour per sun height and the sun's share is scaled to reach it,
  // so a low sun is no darker on the flat but burns on the walls that face it; the light warms as it sinks
  const f = el < 80 ? 0 : el > 205 ? 256 : idiv((el - 80) * 256, 125);
  const lo = el > 80 ? 0 : el < 18 ? 256 : idiv((80 - el) * 256, 62);
  // picked for the panel, which raises saturation 1.62 times: pale sand, blue-grey shade
  const KR = 66 - ((lo * 12) >> 8) + ((f * 44) >> 8), KG = 72 - ((lo * 13) >> 8) + ((f * 43) >> 8), KB = 104 - ((lo * 2) >> 8) + ((f * 36) >> 8);
  const TR = 206 + ((lo * 2) >> 8) + ((f * 10) >> 8), TG = 192 - ((lo * 14) >> 8) + ((f * 16) >> 8), TB = 168 - ((lo * 20) >> 8) + ((f * 28) >> 8);
  let litF = (Lz * INVN[0]) >> 16;
  if (litF < 16) litF = 16;
  const SR = idiv((TR - KR) * 256, litF), SG = idiv((TG - KG) * 256, litF), SB = idiv((TB - KB) * 256, litF);
  // light past the flat's share goes toward the sun's own warm white
  const over = 256 - litF < 32 ? 32 : 256 - litF;
  const HR = idiv((255 - TR) * 256, over), HG = idiv((236 - TG) * 256, over), HB = idiv((192 - TB) * 256, over);
  // a pit's sunlit wall, banked toward the sun, goes a little more golden
  const QG = idiv((224 - TG) * 256, over), QB = idiv((160 - TB) * 256, over);
  // cloud shadows: value noise over a grid of 4-LED steps, two octaves, made every fourth tick
  const cov = 70 + ((sinq(s.ph3 >> 6) * 24) >> 14);
  const thr = 255 - cov;
  if (s.tk - s.cgT >= 4 || s.tk < s.cgT) {
  s.cgT = s.tk;
  for (let gy = 0; gy < 33; gy++) for (let gx = 0; gx < 17; gx++) {
    const xq = (gx << 10) + s.cx, yq = (gy << 10) + s.cy;
    const v = (vnoise(xq, yq, 5, s.seed + 7) * 2 + vnoise(xq, yq, 4, s.seed + 8)) / 3 | 0;
    const m = v - thr;
    CG[gy * 17 + gx] = m <= -24 ? 256 : m >= 24 ? 150 : 256 - (((m + 24) * 106) / 48 | 0);
  }
  }
  // ripples, two sets, a crest every 13 LEDs
  const kAx = (20 * cosq(s.rdA)) >> 14, kAy = (20 * sinq(s.rdA)) >> 14;
  const kBx = (20 * cosq(s.rdB)) >> 14, kBy = (20 * sinq(s.rdB)) >> 14;
  const aA = (22 * s.raA) >> 8, aB = (22 * s.raB) >> 8;
  const rp = s.rph >> 8;
  const rk = s.rk;
  if (rk[0] !== aA || rk[1] !== aB || rk[2] !== rp || rk[3] !== kAx || rk[4] !== kAy || rk[5] !== kBx || rk[6] !== kBy ||
      rk[7] !== Lx || rk[8] !== Ly || rk[9] !== Lz) {
    rk[0] = aA; rk[1] = aB; rk[2] = rp; rk[3] = kAx; rk[4] = kAy; rk[5] = kBx; rk[6] = kBy; rk[7] = Lx; rk[8] = Ly; rk[9] = Lz;
    s.DX0.fill(0); s.DX1.fill(W - 1);
  }
  // the pits as they will be drawn: the radius in eighths of an LED and the floor in eighths of a height step,
  // so a pit is drawn again only when it has changed by that much. A kept pit has walls at the angle of repose
  // and a floor where the sand has run in; a left one slumps, its walls easing flatter as it fills, down to a cone
  const dk = s.dk;
  for (let p = 0; p < MAXP; p++) {
    let R = 0, zq = 0, X = 0, Y = 0, sl = 0;
    if (s.pa[p]) {
      const Rr = s.pr[p] & ~31;
      if (Rr >= 256) {
        const D = (Rr * SLOPE) >> 10;
        let zf, sp = SLOPE;
        if (s.po[p] >= 0) zf = (((s.pf[p] >> 4) - D) >> 3) << 3;
        else {
          const rem = D - (s.pf[p] >> 4);
          sp = rem > 0 ? (idiv(SLOPE * rem, D) >> 3) << 3 : 0;
          zf = -((Rr * sp) >> 10);
        }
        if (zf < -1) { R = Rr; zq = zf; X = s.px[p]; Y = s.py[p]; sl = sp; }
      }
    }
    const k = p * 5;
    if (R !== dk[k] || zq !== dk[k + 1] || X !== dk[k + 2] || Y !== dk[k + 3] || sl !== dk[k + 4]) {
      if (dk[k]) dirty(s, (dk[k + 2] - dk[k]) >> 8, (dk[k + 2] + dk[k]) >> 8, (dk[k + 3] - dk[k]) >> 8, (dk[k + 3] + dk[k]) >> 8);
      if (R) dirty(s, (X - R) >> 8, (X + R) >> 8, (Y - R) >> 8, (Y + R) >> 8);
      dk[k] = R; dk[k + 1] = zq; dk[k + 2] = X; dk[k + 3] = Y; dk[k + 4] = sl;
    }
  }

  // the light on the rows that changed: the open sand from the height map's slope and the ripples',
  // then each pit across the row, nearest surface first
  const LIT = s.LIT, PL = s.PL, PA = s.PA, PC = s.PC, DX0 = s.DX0, DX1 = s.DX1, CC = s.CC;
  const LUT = s.LUT, PLUT = s.PLUT, KLUT = s.KLUT;
  const L8 = Lz << 8;
  const ua = ux << 8, ub = uy << 8;
  for (let y = 0; y < H; y++) {
    const sa = DX0[y], sb = DX1[y];
    if (sa > sb) continue;
    DX0[y] = W; DX1[y] = -1;
    for (let x = sa; x <= sb; x++) {
      const i = y * W + x;
      const c = BH[i];
      const lf = x > 0 ? BH[i - 1] : c, rt = x < W - 1 ? BH[i + 1] : c;
      const up = y > 0 ? BH[i - W] : c, dn = y < H - 1 ? BH[i + W] : c;
      let gxs = (rt - lf) * 2, gys = (dn - up) * 2; // Q8 slope
      const rm = RM[i];
      if (aA && rm) {
        const ia = (x * kAx + y * kAy + (WARP[i] >> 2) + rp) & 255;
        const d = (aA * DPROF[ia] * rm) >> 8;
        gxs += (d * kAx) >> 9; gys += (d * kAy) >> 9;
      }
      if (aB && rm) {
        const ib = (x * kBx + y * kBy + (WARP[i] >> 2) + rp) & 255;
        const d = (aB * DPROF[ib] * rm) >> 8;
        gxs += (d * kBx) >> 9; gys += (d * kBy) >> 9;
      }
      let g2 = (gxs * gxs + gys * gys) >> 8;
      if (g2 > 255) g2 = 255;
      let lit = ((L8 - gxs * Lx - gys * Ly) >> 8) * INVN[g2] >> 16; // Q8
      if (lit < 0) lit = 0; else if (lit > 256) lit = 256;
      // the grain of the sand: a little more or less of the sun's light
      LIT[i] = (lit * (256 + ALB[i])) >> 8;
      ZB[i] = 32767; PC[i] = 0;
    }
    for (let p = 0; p < MAXP; p++) {
      const k = p * 5, R = dk[k];
      if (!R) continue;
      const py = dk[k + 3], dy = (y << 8) + 128 - py;
      if (dy >= R || dy <= -R) continue;
      const zf = dk[k + 1], px = dk[k + 2], sl = dk[k + 4], inv = INVN[(sl * sl) >> 8];
      // a left pit fades into the sand round it as its walls lie down, ripples and grain showing through
      let oq = idiv(sl * 384, SLOPE);
      if (oq > 256) oq = 256;
      const R2 = R * R, dy2 = dy * dy;
      let x0 = (px - R) >> 8, x1 = (px + R) >> 8;
      if (x0 < sa) x0 = sa; if (x1 > sb) x1 = sb;
      if (x0 > x1) continue;
      const invR = idiv(16777216, R);
      // the sun-ward and across projections step along the row
      const dx0 = (x0 << 8) + 128 - px;
      let aq = dx0 * ux + dy * uy, bq = dy * ux - dx0 * uy;
      for (let x = x0; x <= x1; x++, aq += ua, bq -= ub) {
        const dx = (x << 8) + 128 - px;
        const d2 = dx * dx + dy2;
        if (d2 >= R2) continue;
        const j = d2 >> 12;
        let z = -(((R - SQT[j]) * sl) >> 10);
        let flat = 0;
        if (z <= zf) { z = zf; flat = 1; }
        const i = y * W + x;
        if (z >= ZB[i]) continue;
        ZB[i] = z;
        let lq;
        if (flat) lq = Lz;
        else {
          const rc = RC[j];
          const nx = (dx * rc) >> 10, ny = (dy * rc) >> 10;
          const rd = (nx * Lx + ny * Ly) >> 12;
          lq = ((Lz - ((sl * rd) >> 8)) * inv) >> 12;
        }
        let lit = lq >> 4;
        if (lit < 0) lit = 0;
        // the rim's shadow, with half an LED of penumbra
        const a = aq >> 14, b = bq >> 14;
        let ci = ((b < 0 ? -b : b) * invR) >> 16;
        if (ci > 256) ci = 256;
        const t = ((R * CIRC[ci]) >> 8) - a;
        const dep = -z * 4;
        const m = ((t * tanE) >> 8) - dep;
        const sf = m >= 128 ? 256 : m <= -128 ? 0 : m + 128;
        lit = (lit * sf) >> 8;
        let amb = 256 - (dep >> 3);
        if (amb < 120) amb = 120;
        const cov = R - SQT[j];
        PL[i] = lit > 256 ? 256 : lit; PA[i] = amb; PC[i] = ((cov < 256 ? cov : 256) * oq) >> 8;
      }
    }
  }
  // the sand's colour for each amount of light, Q8; in a pit, the sun's part and the sky's part, which the depth dims.
  // A slope that faces the sun past the flat's share goes toward the same warm white as a pit wall, no further
  for (let le = 0; le < 288; le++) {
    let r, g, b;
    if (le > litF) {
      const e = le - litF;
      r = TR + ((HR * e) >> 8); g = TG + ((HG * e) >> 8); b = TB + ((HB * e) >> 8);
    } else { r = ((SR * le) >> 8) + KR; g = ((SG * le) >> 8) + KG; b = ((SB * le) >> 8) + KB; }
    LUT[le * 3] = r > 255 ? 255 : r; LUT[le * 3 + 1] = g > 255 ? 255 : g; LUT[le * 3 + 2] = b > 255 ? 255 : b;
  }
  for (let v = 0; v <= 256; v++) {
    const q = v * 3;
    if (v > litF) {
      // light past the flat's share goes toward the warm white
      const e = v - litF;
      PLUT[q] = TR - KR + ((HR * e) >> 8); PLUT[q + 1] = TG - KG + ((QG * e) >> 8); PLUT[q + 2] = TB - KB + ((QB * e) >> 8);
    } else {
      PLUT[q] = (SR * v) >> 8; PLUT[q + 1] = (SG * v) >> 8; PLUT[q + 2] = (SB * v) >> 8;
    }
    KLUT[q] = (KR * v) >> 8; KLUT[q + 1] = (KG * v) >> 8; KLUT[q + 2] = (KB * v) >> 8;
  }

  // every LED: the kept light under this frame's cloud
  for (let y = 0; y < H; y++) {
    const fy = (y & 3) << 6;
    const r0 = (y >> 2) * 17, r1 = r0 + 17;
    // the cloud grid down the columns for this row, then across each LED
    for (let gx = 0; gx < 17; gx++) CC[gx] = CG[r0 + gx] + (((CG[r1 + gx] - CG[r0 + gx]) * fy) >> 8);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const gx = x >> 2;
      const cl = CC[gx] + (((CC[gx + 1] - CC[gx]) * ((x & 3) << 6)) >> 8);
      const u = ((LIT[i] * cl) >> 8) * 3;
      let r = LUT[u], g = LUT[u + 1], b = LUT[u + 2];
      const cov = PC[i];
      if (cov) {
        // inside a pit, on fresh sand: its wall's light, and the sky's, darkened by the depth
        const up = ((PL[i] * cl) >> 8) * 3, uk = PA[i] * 3;
        let pr = PLUT[up] + KLUT[uk], pg = PLUT[up + 1] + KLUT[uk + 1], pb = PLUT[up + 2] + KLUT[uk + 2];
        if (pr > 255) pr = 255; if (pg > 255) pg = 255; if (pb > 255) pb = 255;
        if (cov < 256) {
          // the last LED inside the rim takes its share of the sand outside
          r += ((pr - r) * cov) >> 8; g += ((pg - g) * cov) >> 8; b += ((pb - b) * cov) >> 8;
        } else { r = pr; g = pg; b = pb; }
      }
      const q = i * 3;
      FB[q] = r; FB[q + 1] = g; FB[q + 2] = b;
    }
  }
  // the larvae's jaws at the bottom while they throw
  for (let p = 0; p < MAXP; p++) {
    if (!s.pa[p] || s.pw[p] <= 0 || s.po[p] < 0) continue;
    const cx = s.px[p] >> 8, cy = s.py[p] >> 8;
    darken(FB, cx, cy, 90); darken(FB, cx + 1, cy, 140);
  }

  // husks, ants and flying grains, each with a shadow cast away from the sun
  // a shadow falls away from the sun by its height over the sun's slope: shx, shy are that per LED of height, Q14
  const shx = idiv(-ux * 256, tanE < 40 ? 40 : tanE), shy = idiv(-uy * 256, tanE < 40 ? 40 : tanE);
  for (let k = 0; k < MAXK; k++) {
    if (!s.ka[k]) continue;
    const x = s.kx[k] >> 8, y = s.ky[k] >> 8;
    darken(FB, x, y, 120);
  }
  for (let a = 0; a < MAXA; a++) {
    if (!s.aa[a]) continue;
    let x = s.ax[a], y = s.ay[a];
    if (s.aa[a] === 2) { x += rndj(s, a, 0); y += rndj(s, a, 1); }
    const hx = (cosq(s.ah[a]) * 230) >> 14, hy = (sinq(s.ah[a]) * 230) >> 14;
    darken(FB, ((x + (shx >> 7)) >> 8), ((y + (shy >> 7)) >> 8), 200);
    put(FB, (x + hx) >> 8, (y + hy) >> 8, 46, 26, 18);
    put(FB, (x - hx) >> 8, (y - hy) >> 8, 30, 16, 12);
  }
  for (let g = 0; g < MAXG; g++) {
    if (!s.ga[g]) continue;
    const t = s.gt[g], T = s.gT[g];
    const x = s.gx[g] + s.gu[g] * t, y = s.gy[g] + s.gv[g] * t;
    const hgt = idiv(t * (T - t) * 1280, T * T); // Q8 LEDs, up to 1.25 LEDs
    darken(FB, (x + ((shx * hgt) >> 14)) >> 8, (y + ((shy * hgt) >> 14)) >> 8, 200);
    if (s.gk[g]) put(FB, x >> 8, y >> 8, 60, 40, 30);
    else lighten(FB, x >> 8, y >> 8, 120);
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}

// a caught ant thrashes: a small offset from the tick and the ant's slot, no draw of randomness
function rndj(s, a, k) {
  return ((hsh(s.tk >> 1, a, k) & 255) - 128) * 3;
}
function put(FB, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const q = (y * W + x) * 3;
  FB[q] = r; FB[q + 1] = g; FB[q + 2] = b;
}
function lighten(FB, x, y, k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const q = (y * W + x) * 3;
  FB[q] += ((255 - FB[q]) * k) >> 8; FB[q + 1] += ((255 - FB[q + 1]) * k) >> 8; FB[q + 2] += ((255 - FB[q + 2]) * k) >> 8;
}
function darken(FB, x, y, k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const q = (y * W + x) * 3;
  FB[q] = (FB[q] * k) >> 8; FB[q + 1] = (FB[q + 1] * k) >> 8; FB[q + 2] = (FB[q + 2] * k) >> 8;
}
