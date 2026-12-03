// ===== Patternflow pattern =====
// Title:   Rouleaux
// Family:  rouleaux
// Idea:    Red blood cells drift in straw-coloured plasma under a microscope, turn edge-on and stack face to face into rolls of coins that join end to end, branch into nets where a roll's end docks on another roll's side, and tear apart again in a counter-moving shear.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Rouleaux, red cells stacked like coins, and their link to fibrinogen and the sedimentation rate (Robin Fahraeus, 1920s, from memory); the counter-rotating rheoscope whose still middle layer lets one watch cells aggregate and break under shear (Holger Schmid-Schonbein and Roe Wells, around 1969, from memory); Jeffery's tumbling of a rigid body in shear (G. B. Jeffery, 1922, from memory); the cell model, the docking rules and the drawing original, pattern round 336
// Round:   336
// ===============================
// @matrix 64x128
// @knobs Fibrinogen=-1..1, Shear=0..4, Crowd=-1..1, Branch=0..1
//
// Knob 1: Fibrinogen. How sticky the plasma is. At -1 two cells in contact never dock, so the field is round discs only, healthy blood. At 0, the opening, two cells whose faces meet dock within about a second and the field holds rolls of three to twelve coins among a few loose discs. At 1 they dock eight times as fast and a seam breaks sixteen times less often, so rolls run to the cap of 16 coins, 48 LED, and the loose discs are gone. Every half unit of the knob changes how often a seam breaks by a factor of four.
// Knob 2: Shear. How hard the two plates of the rheoscope slide against each other. The flow runs sideways, leftward at the top and rightward at the bottom, still across the middle row. At 0 the plasma is still, only Brownian motion moves the cells, and the rolls lie every which way, a little bent. At 2, the opening, the top and bottom rows move at 7.7 LED a second, rolls drift past each other and turn to lie along the flow, where they linger and now and then tumble over. At 4 the edges move at 24 LED a second; two cells in contact dock a sixth as often as in still plasma, and seams break faster with the square of the shear rate and with the roll's length, so long rolls tear into pairs and singles that stream sideways.
// Knob 3: Crowd. The haematocrit: 50 cells at -1, 100 at 0, the opening, and 150 at 1. Turning it fades new cells in at random places over two thirds of a second, or fades the last ones out where they are, freeing their seams.
// Knob 4: Branch. The chance that a roll's free end, meeting the side of a coin inside another roll, docks there square to it, as a share of the chance two faces dock. The share is the knob squared: none at 0, straight rods only; about a third of a percent at the opening 0.06, a T now and then; all of it at 1, where rolls meet in Ts and knit into nets of up to 40 cells. A coin takes one branch, and not when the coin beside it already holds one, so the nets stay open.
//
// The picture. A brightfield microscope view: amber plasma, a little darker towards the corners, and cells that take light away from it rather than add any. A free cell lies flat and shows as a disc 7.5 LED across, crimson at the rim and a lighter rose in the middle where the biconcave cell is thinnest. A cell in a roll stands edge-on, a coin 3 LED thick and 7.5 LED long seen from its rim, darker because the light crosses the whole cell, darkest along the roll's middle and towards each face, so a darker line runs where two coins meet. Every cell has its own shade within about an eighth, so a roll reads as coins of a little different red. When two cells dock they tip from disc to coin over 0.4 s and slide together; when a seam breaks the freed coins tip back into discs.
//
// The model. Up to 150 cells, each a position in 1/256 LED, a Brownian velocity that is kicked at random and forgets itself in a sixth of a second, a tilt, an axis, two face bonds and one rim bond. A roll is a chain of face bonds 3 LED apart; a branch is a roll's end coin whose face is bonded to another coin's rim, held square to it. Bonds and bends are relaxed once a step, and soft overlaps between cells are pushed apart, each cell's outline taken as round when it lies flat and as a thin coin when it stands edge-on. A clump of bonded cells moves with the flow at its middle; a lone roll turns the way Jeffery found a rigid body turns in shear, along the flow when it is longer than wide and across it when it is shorter, and a branched clump turns as a ball does, at half the shear rate. Two cells may dock when their outlines come within 1.5 LED: a free disc from any side, a roll's end only when its free face looks at the other cell within 60 degrees. Seams break at random, faster with the shear rate squared times the roll's length, slower with fibrinogen; half the breaks peel an end coin. Rolls stop at 16 coins and clumps at 40 cells, so the field never sets into one mass. The left and right edges wrap, the top and bottom are walls 2 LED outside the panel. The simulation runs in steps of 20 ms. The first update lays the field out as rolls whose lengths follow the knobs, near where docking and breaking settle them (a geometric law, about five coins by cell on average at the opening), lying along the flow as far as shear turns them, and then runs 3 s of steps so the opening already shows mature rolls.
//
// The device twin, rouleaux.h, runs the same simulation with the same integers and draws the same frames: positions, bonds and probabilities are fixed point, square roots come from a table and one Newton step, the tilt is a 65-step table and the colours are a 256-step ramp from plasma to deep red, and every random number is one 32-bit draw in the same order, esp_random() there where this draws Math.random().

const W = 64;
const H = 128;
const NMAX = 150;
const STEP = 20000; // us of simulation per step
const PRIME = 150; // steps run before the first frame, 3 s
const XM = 16383; // x wraps at 64 LED in 1/256 LED
const YMIN = -512; // walls 2 LED outside the panel
const YMAX = 33280;
const YC = 16384; // the still row of the shear
const R = 960; // a cell's radius, 3.75 LED
const R2 = 921600;
const HT = 384; // half a coin's thickness, so coins sit 3 LED apart
const LMAX = 16; // coins in a roll
const CMAX = 40; // cells in a joined clump
const FADE = 8;
const FLIP = 3;
const KICK = 26; // Brownian kick, 1/256 LED a step either way
const KB = 96; // share of a bond's error each end takes, /256
const KR = 64; // share of a branch's error, /256
const KBEND = 80; // share of a bend straightened, /256
const KREP = 36; // share of an overlap each side takes, /256
const DOCKM = 384; // how close two outlines come before they may dock
const CONE = 8192; // cos 60 degrees, Q14
const A0 = 800; // a seam's chance to break per step at rest, Q24, before fibrinogen
const A1 = 400; // the shear part, per coin, Q24 per unit of (G20^2 >> 12) / 1024

// cosine and sine of a cell's tilt, 64 steps from flat to edge-on, Q8
const CT = [256,256,256,255,255,254,253,252,251,250,248,247,245,243,241,239,237,234,231,229,226,223,220,216,213,209,206,202,198,194,190,185,181,177,172,167,162,157,152,147,142,137,132,126,121,115,109,104,98,92,86,80,74,68,62,56,50,44,38,31,25,19,13,6,0];
const ST = [0,6,13,19,25,31,38,44,50,56,62,68,74,80,86,92,98,104,109,115,121,126,132,137,142,147,152,157,162,167,172,177,181,185,190,194,198,202,206,209,213,216,220,223,226,229,231,234,237,239,241,243,245,247,248,250,251,252,253,254,255,255,256,256,256];

// integer square roots: a coarse table for small numbers, a fine one up to 2^26, then a Newton step
const SQS = new Int32Array(256);
const SQT = new Int32Array(1024);
{
  let r = 0;
  for (let k = 0; k < 256; k++) {
    while ((r + 1) * (r + 1) <= k * 256) r++;
    SQS[k] = r;
  }
  r = 0;
  for (let k = 0; k < 1024; k++) {
    while ((r + 1) * (r + 1) <= k * 65536) r++;
    SQT[k] = r;
  }
}
function isqrt(v) {
  if (v <= 0) return 0;
  let s;
  if (v < 65536) {
    s = SQS[v >> 8];
    if (s === 0) s = 1;
  } else if (v < 67108864) s = SQT[v >> 16];
  else {
    s = 8191;
    for (let k = 0; k < 5; k++) s = (s + ((v / s) | 0)) >> 1;
  }
  return (s + ((v / s) | 0)) >> 1;
}

// across a coin: sqrt(1 - q^2/R^2) in Q8, by q^2 >> 12
const WQ = new Int32Array(256);
for (let k = 0; k < 256; k++) WQ[k] = k >= 225 ? 0 : isqrt((((225 - k) * 65536) / 225) | 0);
// a flat cell's density by r^2 >> 12 (r scaled to the flat disc): a pale middle, a dark rim
const FACE = new Int32Array(256);
for (let k = 0; k < 256; k++) {
  const rho = isqrt(((k * 65536) / 225) | 0); // Q8, 256 at the rim
  let t = (((rho - 40) * 256) / 150) | 0;
  t = t < 0 ? 0 : t > 256 ? 256 : t;
  const s = (t * t * (768 - 2 * t)) >> 16;
  let v = 30 + ((84 * s) >> 8);
  if (rho > 200) v += ((rho - 200) * 16) >> 6;
  FACE[k] = v;
}
// colour by density: plasma, rose, crimson, deep red
const PAL = new Uint8Array(256 * 3);
{
  const AT = [0, 30, 75, 120, 180, 255];
  const K = [
    [166, 134, 70],
    [150, 86, 74],
    [128, 42, 46],
    [100, 18, 30],
    [68, 6, 18],
    [40, 2, 10],
  ];
  for (let o = 0; o < 256; o++) {
    let a = 0;
    while (a < 4 && o >= AT[a + 1]) a++;
    const u = (((o - AT[a]) * 256) / (AT[a + 1] - AT[a])) | 0;
    for (let c = 0; c < 3; c++) PAL[o * 3 + c] = K[a][c] + (((K[a + 1][c] - K[a][c]) * u) >> 8);
  }
}
// the illumination, a little darker towards the corners
const VX = new Int32Array(W);
const VY = new Int32Array(H);
for (let x = 0; x < W; x++) {
  const u = (2 * x + 1 - W) * 4; // -252..252
  VX[x] = 256 - ((((u * u) >> 8) * 34) >> 8);
}
for (let y = 0; y < H; y++) {
  const u = (2 * y + 1 - H) * 2;
  VY[y] = 256 - ((((u * u) >> 8) * 44) >> 8);
}
// the plasma alone, vignette and all, for every LED no cell darkens
const BG = new Uint8Array(W * H * 3);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const v = VX[x] * VY[y];
    for (let c = 0; c < 3; c++) BG[(y * W + x) * 3 + c] = (PAL[c] * v) >> 16;
  }
// a coin standing edge-on, by distance from its middle plane: darker towards each face
const EDG = new Int32Array(512);
for (let ap = 0; ap < 512; ap++) {
  let t = (ap * 43690) >> 16; // 43690 = 2^24 / HT
  t = t > 256 ? 256 : t;
  EDG[ap] = 70 + ((((t * t * (768 - 2 * t)) >> 16) * 110) >> 8);
}
// across a coin, darker along its middle; and a flat disc's half width by row
const W30 = new Int32Array(256);
const LIMD = new Int32Array(256);
for (let k = 0; k < 256; k++) {
  W30[k] = (30 * WQ[k]) >> 8;
  LIMD[k] = (R * WQ[k]) >> 8;
}
// 2^(4 - t/64), Q10, for the fibrinogen's hold on a seam
const EXPG = new Int32Array(513);
EXPG[0] = 16384;
for (let t = 1; t < 513; t++) EXPG[t] = (EXPG[t - 1] * 64830 + 32768) >> 16;

// the chance, Q16, that a roll laid out at the start goes on by one more coin:
// by fibrinogen in eighths of its range, then the share shear leaves, by eighths of its range
const QF = [0, 6554, 22938, 39322, 52429, 56361, 58982, 60293, 60948];
const QS = [65536, 64881, 63570, 60948, 58327, 52429, 45875, 39322, 35389];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

const wd = (d) => ((d + 8192) & XM) - 8192;
const cl16 = (v) => (v < -16383 ? -16383 : v > 16383 ? 16383 : v);

function newState() {
  return {
    primed: false,
    dirty: 1,
    acc: 0,
    n: 100,
    g20: 0,
    pff: 0,
    prim: 0,
    gfib: 1024,
    q0: 0,
    spr: 64,
    pb: 0,
    px: new Int32Array(NMAX),
    py: new Int32Array(NMAX),
    vx: new Int32Array(NMAX),
    vy: new Int32Array(NMAX),
    ox: new Int32Array(NMAX),
    oy: new Int32Array(NMAX),
    ldx: new Int32Array(NMAX),
    ldy: new Int32Array(NMAX),
    f0: new Int16Array(NMAX).fill(-1),
    f1: new Int16Array(NMAX).fill(-1),
    rim: new Int16Array(NMAX).fill(-1),
    phi: new Int32Array(NMAX),
    ax: new Int32Array(NMAX).fill(16384),
    ay: new Int32Array(NMAX),
    vis: new Int32Array(NMAX),
    shade: new Int32Array(NMAX),
    live: new Uint8Array(NMAX),
    cl: new Int16Array(NMAX),
    clN: new Int16Array(NMAX),
    touched: new Uint8Array(NMAX),
    sk: new Int16Array(NMAX),
    sOrder: new Int16Array(NMAX),
    sStart: new Int16Array(NMAX),
    cStart: new Int16Array(NMAX),
    nc: 0,
    sLen: new Int16Array(NMAX),
    ns: 0,
    rx: new Int32Array(NMAX),
    ry: new Int32Array(NMAX),
    head: new Int16Array(105),
    next: new Int16Array(NMAX),
    queue: new Int16Array(NMAX),
    od: new Uint8Array(W * H),
  };
}

// a cell's half extent along its axis: its radius when flat, a coin's half thickness edge-on
const cext = (st, i) => (HT * ST[st.phi[i]] + R * CT[st.phi[i]]) >> 8;

function spawn(st, i, vis) {
  const r = rnd32();
  const r2 = rnd32();
  st.px[i] = r & XM;
  st.py[i] = YMIN + (((r >>> 16) * (YMAX - YMIN)) >>> 16);
  st.vx[i] = 0;
  st.vy[i] = 0;
  st.ldx[i] = 0;
  st.ldy[i] = 0;
  st.f0[i] = -1;
  st.f1[i] = -1;
  st.rim[i] = -1;
  st.phi[i] = 0;
  st.ax[i] = 16384;
  st.ay[i] = 0;
  st.shade[i] = 216 + (r2 >>> 26);
  st.vis[i] = vis;
  st.live[i] = 1;
  st.dirty = 1;
}

function unFace(st, i, j) {
  st.dirty = 1;
  if (st.f0[i] === j) st.f0[i] = -1;
  else if (st.f1[i] === j) st.f1[i] = -1;
  if (st.f0[j] === i) st.f0[j] = -1;
  else if (st.f1[j] === i) st.f1[j] = -1;
}
function unRim(st, s) {
  st.dirty = 1;
  const b = st.rim[s];
  st.rim[s] = -1;
  if (st.f0[b] === s) st.f0[b] = -1;
  else if (st.f1[b] === s) st.f1[b] = -1;
}
function unSlot(st, i, j) {
  if (st.rim[j] === i) unRim(st, j);
  else unFace(st, i, j);
}
function freeAll(st, i) {
  if (st.f0[i] >= 0) unSlot(st, i, st.f0[i]);
  if (st.f1[i] >= 0) unSlot(st, i, st.f1[i]);
  if (st.rim[i] >= 0) unRim(st, i);
}
// a coin that has lost its last face bond is no longer in a roll and lets its branch go
function release(st) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < NMAX; i++)
      if (st.rim[i] >= 0 && st.f0[i] < 0 && st.f1[i] < 0) {
        unRim(st, i);
        changed = true;
      }
  }
}

// the face-bonded neighbour in slot k, not a branch's rim bond
function ffNb(st, i, k) {
  const j = k ? st.f1[i] : st.f0[i];
  return j >= 0 && st.rim[j] !== i ? j : -1;
}

// clumps (all bonds) and rolls (face bonds only)
function label(st) {
  const { cl, clN, sk, queue, f0, f1, rim, live } = st;
  for (let i = 0; i < NMAX; i++) {
    cl[i] = -1;
    sk[i] = -1;
    st.touched[i] = 0;
  }
  let nc = 0;
  let qt = 0;
  for (let i = 0; i < NMAX; i++) {
    if (!live[i] || cl[i] >= 0) continue;
    const q0 = qt;
    let qh = qt;
    queue[qt++] = i;
    cl[i] = nc;
    st.cStart[nc] = q0;
    while (qh < qt) {
      const c = queue[qh++];
      const nb0 = f0[c], nb1 = f1[c], nb2 = rim[c];
      if (nb0 >= 0 && cl[nb0] < 0) {
        cl[nb0] = nc;
        queue[qt++] = nb0;
      }
      if (nb1 >= 0 && cl[nb1] < 0) {
        cl[nb1] = nc;
        queue[qt++] = nb1;
      }
      if (nb2 >= 0 && cl[nb2] < 0) {
        cl[nb2] = nc;
        queue[qt++] = nb2;
      }
    }
    clN[nc++] = qt - q0;
  }
  st.nc = nc;
  let ns = 0;
  let pos = 0;
  for (let i = 0; i < NMAX; i++) {
    if (!live[i] || sk[i] >= 0) continue;
    if (ffNb(st, i, 0) >= 0 && ffNb(st, i, 1) >= 0) continue;
    st.sStart[ns] = pos;
    let prev = -1;
    let cur = i;
    let len = 0;
    while (cur >= 0 && len < NMAX) {
      sk[cur] = ns;
      st.sOrder[pos++] = cur;
      len++;
      const a = ffNb(st, cur, 0);
      const b = ffNb(st, cur, 1);
      const nxt = a >= 0 && a !== prev ? a : b >= 0 && b !== prev ? b : -1;
      prev = cur;
      cur = nxt;
    }
    st.sLen[ns++] = len;
  }
  st.ns = ns;
}

const flowAt = (st, y) => ((y - YC) * st.g20 + 524288) >> 20;

// how far a cell's outline reaches towards unit direction (ux, uy), Q14: its radius,
// less the share of the coin's thinness that the direction's squared cosine takes
function radius(st, i, ux, uy) {
  const c = cext(st, i);
  if (c >= R) return R;
  const dt = (ux * st.ax[i] + uy * st.ay[i]) >> 14;
  return R - (((R - c) * ((dt * dt) >> 20)) >> 8);
}

// may cell i offer a face towards unit direction (ux, uy)?
function canFace(st, i, ux, uy) {
  const a = st.f0[i] >= 0, b = st.f1[i] >= 0;
  if (!a && !b) return true;
  if (a && b) return false;
  return (ux * st.ax[i] + uy * st.ay[i]) >> 14 > CONE;
}
// may coin j take a branch on its side: a coin inside a roll, with no branch on it or next to it
function hostOK(st, j) {
  const a = ffNb(st, j, 0), c = ffNb(st, j, 1);
  return a >= 0 && c >= 0 && st.rim[j] < 0 && st.rim[a] < 0 && st.rim[c] < 0;
}
// may a face dock on cell j's rim from direction (ux, uy)?
function rimOK(st, j, ux, uy) {
  if (!hostOK(st, j) || st.phi[j] < 48) return false;
  const d = (ux * st.ax[j] + uy * st.ay[j]) >> 14;
  return d > -8192 && d < 8192;
}

function tryDock(st, i, j, ux, uy) {
  if (i >= st.n || j >= st.n || st.vis[i] < 256 || st.vis[j] < 256) return;
  const ci = st.cl[i], cj = st.cl[j];
  if (ci === cj || st.touched[ci] || st.touched[cj]) return;
  if (st.clN[ci] + st.clN[cj] > CMAX) return;
  const fi = canFace(st, i, ux, uy);
  const fj = canFace(st, j, -ux, -uy);
  if (fi && fj) {
    if (st.pff > 0 && st.sLen[st.sk[i]] + st.sLen[st.sk[j]] <= LMAX && rnd32() >>> 16 < st.pff) {
      if (st.f0[i] < 0 && st.f1[i] < 0) {
        st.ax[i] = -ux;
        st.ay[i] = -uy;
      }
      if (st.f0[j] < 0 && st.f1[j] < 0) {
        st.ax[j] = ux;
        st.ay[j] = uy;
      }
      if (st.f0[i] < 0) st.f0[i] = j;
      else st.f1[i] = j;
      if (st.f0[j] < 0) st.f0[j] = i;
      else st.f1[j] = i;
      st.dirty = 1;
      st.touched[ci] = 1;
      st.touched[cj] = 1;
    }
    return;
  }
  if (st.prim <= 0) return;
  // a branch is a roll's free end meeting another roll's side
  let b = -1, s = -1;
  if (fi && (st.f0[i] >= 0 || st.f1[i] >= 0) && rimOK(st, j, ux, uy)) {
    b = i;
    s = j;
  } else if (fj && (st.f0[j] >= 0 || st.f1[j] >= 0) && rimOK(st, i, ux, uy)) {
    b = j;
    s = i;
  }
  if (b < 0) return;
  if (rnd32() >>> 16 < st.prim) {
    if (st.f0[b] < 0) st.f0[b] = s;
    else st.f1[b] = s;
    st.rim[s] = b;
    st.dirty = 1;
    st.touched[ci] = 1;
    st.touched[cj] = 1;
  }
}

function faceCon(st, i, j) {
  const { px, py } = st;
  const dx = cl16(wd(px[j] - px[i]));
  const dy = cl16(py[j] - py[i]);
  const d = isqrt(dx * dx + dy * dy);
  if (d === 0) return;
  const corr = ((d - cext(st, i) - cext(st, j)) * KB) >> 8;
  const mx = ((dx * corr) / d) | 0;
  const my = ((dy * corr) / d) | 0;
  px[i] += mx;
  py[i] += my;
  px[j] -= mx;
  py[j] -= my;
}
// a branch coin b held square to the rim of coin s
function rimCon(st, b, s) {
  const { px, py } = st;
  const nx = -st.ay[s], ny = st.ax[s];
  const dx = cl16(wd(px[b] - px[s]));
  const dy = cl16(py[b] - py[s]);
  const L = R + cext(st, b);
  let tx = (nx * L) >> 14, ty = (ny * L) >> 14;
  if (dx * nx + dy * ny < 0) {
    tx = -tx;
    ty = -ty;
  }
  const ex = cl16(wd(px[s] + tx - px[b]));
  const ey = cl16(py[s] + ty - py[b]);
  const mx = (ex * KR) >> 8, my = (ey * KR) >> 8;
  px[b] += mx;
  py[b] += my;
  px[s] -= mx;
  py[s] -= my;
}
// straighten the bend at i between its two face neighbours, across the line only
function bendCon(st, i) {
  const { px, py } = st;
  const a = st.f0[i], c = st.f1[i];
  const dax = cl16(wd(px[a] - px[i])), day = cl16(py[a] - py[i]);
  const dcx = cl16(wd(px[c] - px[i])), dcy = cl16(py[c] - py[i]);
  const tx = dcx - dax, ty = dcy - day;
  const tl = isqrt(tx * tx + ty * ty);
  if (tl === 0) return;
  const ux = ((tx * 16384) / tl) | 0, uy = ((ty * 16384) / tl) | 0;
  let ex = (dax + dcx) >> 1, ey = (day + dcy) >> 1;
  const s = (ex * ux + ey * uy) >> 14;
  ex -= (ux * s) >> 14;
  ey -= (uy * s) >> 14;
  const hx = ((ex * KBEND) / 512) | 0, hy = ((ey * KBEND) / 512) | 0;
  px[i] += 2 * hx;
  py[i] += 2 * hy;
  px[a] -= hx;
  py[a] -= hy;
  px[c] -= hx;
  py[c] -= hy;
}

function bonded(st, i, j) {
  return st.f0[i] === j || st.f1[i] === j || st.rim[i] === j || st.rim[j] === i;
}

// two cells near each other: push their overlap apart (into rx, ry) and let them try to dock
function pair(st, i, j) {
  const { px, py, vis } = st;
  let dx = wd(px[j] - px[i]);
  const dy = py[j] - py[i];
  if (dx > 2240 || dx < -2240 || dy > 2240 || dy < -2240) return;
  const dd = dx * dx + dy * dy;
  if (dd >= 5017600 || bonded(st, i, j)) return;
  let d = isqrt(dd);
  if (d === 0) {
    d = 1;
    dx = 1;
  }
  const ux = ((dx * 16384) / d) | 0, uy = ((dy * 16384) / d) | 0;
  const rs = radius(st, i, ux, uy) + radius(st, j, ux, uy);
  if (d < rs) {
    const v = vis[i] < vis[j] ? vis[i] : vis[j];
    const push = ((rs - d) * KREP * v) >> 16;
    const mx = (ux * push) >> 14, my = (uy * push) >> 14;
    st.rx[i] -= mx;
    st.ry[i] -= my;
    st.rx[j] += mx;
    st.ry[j] += my;
  }
  if (d < rs + DOCKM) tryDock(st, i, j, ux, uy);
}

function step(st) {
  const { px, py, vx, vy, f0, f1, rim, live, vis } = st;
  const N = st.n;

  // the crowd: cells fade in at random places or fade out where they are
  for (let i = 0; i < NMAX; i++) {
    const act = i < N;
    if (act && !live[i]) spawn(st, i, 0);
    if (!live[i]) continue;
    if (act) {
      if (vis[i] < 256) vis[i] = vis[i] + FADE > 256 ? 256 : vis[i] + FADE;
    } else {
      if (f0[i] >= 0 || f1[i] >= 0 || rim[i] >= 0) freeAll(st, i);
      vis[i] -= FADE;
      if (vis[i] <= 0) {
        vis[i] = 0;
        live[i] = 0;
        st.dirty = 1;
      }
    }
  }
  release(st);
  // clumps and rolls are labelled again only when a bond or a cell has come or gone
  if (st.dirty) {
    st.dirty = 0;
    label(st);
  }

  // Brownian kicks, a fifth of a second of memory
  for (let i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    const r = rnd32();
    vx[i] += (((r & 65535) - 32768) * KICK + 32768) >> 16;
    vx[i] -= vx[i] < 0 ? -(-vx[i] >> 3) : vx[i] >> 3;
    vy[i] += (((r >>> 16) - 32768) * KICK + 32768) >> 16;
    vy[i] -= vy[i] < 0 ? -(-vy[i] >> 3) : vy[i] >> 3;
    st.ox[i] = px[i];
    st.oy[i] = py[i];
  }
  // a clump moves with the flow at its middle; a lone roll turns as Jeffery's body does,
  // a branched clump as a ball does, at half the shear rate
  const g20 = st.g20;
  const queue = st.queue;
  for (let k = 0; k < st.nc; k++) {
    const c0 = st.cStart[k];
    const len = st.clN[k];
    const first = queue[c0];
    if (len === 1) {
      px[first] += vx[first] + flowAt(st, py[first]);
      py[first] += vy[first];
      continue;
    }
    let sx = 0, sy = 0;
    for (let m = 0; m < len; m++) {
      const c = queue[c0 + m];
      sx += wd(px[c] - px[first]);
      sy += py[c] - py[first];
    }
    const cx = (sx / len) | 0, cy = (sy / len) | 0;
    const flow = flowAt(st, py[first] + cy);
    let w = 0;
    if (g20 > 0) {
      const sk = st.sk[first];
      let frac = 8192;
      if (st.sLen[sk] === len) {
        const e0 = st.sOrder[st.sStart[sk]], e1 = st.sOrder[st.sStart[sk] + len - 1];
        const dx = cl16(wd(px[e1] - px[e0])), dy = cl16(py[e1] - py[e0]);
        const d = isqrt(dx * dx + dy * dy);
        if (d > 0) {
          const ux = ((dx * 16384) / d) | 0, uy = ((dy * 16384) / d) | 0;
          const L = len * 768;
          let cl = ux, sl = uy, r2;
          if (L >= 2 * R) r2 = (((L * L) >> 8) / ((4 * R2) >> 16)) | 0;
          else {
            cl = -uy;
            sl = ux;
            r2 = ((4 * R2) >> 8) / ((L * L) >> 16) | 0;
          }
          const s2 = (sl * sl) >> 14, c2 = (cl * cl) >> 14;
          frac = ((r2 * s2 + 256 * c2) / (r2 + 256)) | 0;
        }
      }
      w = -((g20 * frac) >> 14);
    }
    for (let m = 0; m < len; m++) {
      const c = queue[c0 + m];
      const rx = wd(px[c] - px[first]) - cx, ry = py[c] - py[first] - cy;
      px[c] += vx[c] + flow + ((-ry * w + 524288) >> 20);
      py[c] += vy[c] + ((rx * w + 524288) >> 20);
    }
  }

  // bonds, branches and bends, relaxed once
  for (let i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    const a = f0[i], c = f1[i];
    if (a >= 0) {
      if (rim[a] === i) rimCon(st, i, a);
      else if (i < a) faceCon(st, i, a);
    }
    if (c >= 0) {
      if (rim[c] === i) rimCon(st, i, c);
      else if (i < c) faceCon(st, i, c);
    }
    if (a >= 0 && c >= 0) bendCon(st, i);
  }

  // overlaps and docking, through a grid of 7 by 15 bins of about 9 LED
  const head = st.head, next = st.next, rxs = st.rx, rys = st.ry;
  head.fill(-1);
  for (let i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    px[i] &= XM;
    if (py[i] < YMIN) py[i] = YMIN;
    else if (py[i] > YMAX) py[i] = YMAX;
    const b = ((((py[i] - YMIN) * 7) >> 14) * 7) + ((px[i] * 7) >> 14);
    next[i] = head[b];
    head[b] = i;
    rxs[i] = 0;
    rys[i] = 0;
  }
  // each pair once: the rest of a cell's own bin, then the bins right, below left, below and below right
  for (let by = 0; by < 15; by++)
    for (let bx = 0; bx < 7; bx++) {
      const b = by * 7 + bx;
      const right = by * 7 + (bx + 1) % 7;
      const down = by < 14 ? (by + 1) * 7 : -1;
      for (let i = head[b]; i >= 0; i = next[i]) {
        for (let j = next[i]; j >= 0; j = next[j]) pair(st, i, j);
        for (let j = head[right]; j >= 0; j = next[j]) pair(st, i, j);
        if (down < 0) continue;
        for (let j = head[down + (bx + 6) % 7]; j >= 0; j = next[j]) pair(st, i, j);
        for (let j = head[down + bx]; j >= 0; j = next[j]) pair(st, i, j);
        for (let j = head[down + (bx + 1) % 7]; j >= 0; j = next[j]) pair(st, i, j);
      }
    }
  for (let i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    px[i] = (px[i] + rxs[i]) & XM;
    py[i] += rys[i];
    if (py[i] < YMIN) {
      py[i] = YMIN;
      if (vy[i] < 0) vy[i] = 0;
    } else if (py[i] > YMAX) {
      py[i] = YMAX;
      if (vy[i] > 0) vy[i] = 0;
    }
    st.ldx[i] = wd(px[i] - st.ox[i]);
    st.ldy[i] = py[i] - st.oy[i];
  }

  // seams break at random: shear squared times length speeds it, fibrinogen slows it
  const perCoin = (A1 * ((g20 * g20) >> 12)) >> 10;
  const gf = st.gfib;
  for (let k = 0; k < st.ns; k++) {
    const len = st.sLen[k];
    if (len < 2) continue;
    let p = ((((A0 + perCoin * len) >> 4) * gf) >> 6) * (len - 1);
    if (p > 4194304) p = 4194304;
    if (rnd32() >>> 8 >= p) continue;
    // half the breaks peel an end coin, half fall anywhere
    const r2 = rnd32();
    const seam = r2 >>> 31 ? ((r2 >>> 30) & 1 ? len - 2 : 0) : ((r2 & 65535) * (len - 1)) >>> 16;
    const a = st.sOrder[st.sStart[k] + seam], b = st.sOrder[st.sStart[k] + seam + 1];
    if ((f0[a] === b || f1[a] === b) && rim[a] !== b && rim[b] !== a) unFace(st, a, b);
  }
  let pr = (((A0 + perCoin * 8) >> 4) * gf) >> 5;
  if (pr > 4194304) pr = 4194304;
  for (let s = 0; s < NMAX; s++) {
    if (rim[s] < 0) continue;
    if (rnd32() >>> 8 < pr) unRim(st, s);
  }
  release(st);

  // tilt and axis
  for (let i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    const a = f0[i], c = f1[i];
    if (a >= 0 || c >= 0) {
      st.phi[i] = st.phi[i] + FLIP > 64 ? 64 : st.phi[i] + FLIP;
      let dx, dy;
      if (a >= 0 && c >= 0) {
        dx = wd(px[c] - px[a]);
        dy = py[c] - py[a];
      } else {
        const p = a >= 0 ? a : c;
        dx = wd(px[i] - px[p]);
        dy = py[i] - py[p];
      }
      dx = cl16(dx);
      dy = cl16(dy);
      const d = isqrt(dx * dx + dy * dy);
      if (d > 0) {
        st.ax[i] = ((dx * 16384) / d) | 0;
        st.ay[i] = ((dy * 16384) / d) | 0;
      }
    } else st.phi[i] = st.phi[i] - FLIP < 0 ? 0 : st.phi[i] - FLIP;
  }
}

function knobs(st, kv) {
  const f = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const s = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const c = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const b = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const fib8 = Math.floor(f * 256 + 0.5);
  const sh8 = Math.floor(s * 64 + 0.5);
  const cr8 = Math.floor(c * 256 + 0.5);
  const br8 = Math.floor(b * 256 + 0.5);
  st.n = 100 + ((cr8 * 50) >> 8);
  st.g20 = (sh8 * 8828 + sh8 * sh8 * 89) >> 10;
  const a = fib8 + 256;
  // two cells in contact dock less often the faster the flow carries them past each other
  const s4 = (st.g20 * st.g20) >> 12;
  st.pff = ((((a * a) >> 8) * a) >> 5) * 3072 / (3072 + s4) | 0;
  st.prim = (st.pff * br8 * br8) >> 16;
  st.gfib = EXPG[a];
  // how the field is laid out at the start, near where the docking and breaking settle it
  const ia = a >> 6, ib = sh8 >> 5;
  const qa = ia >= 8 ? QF[8] : QF[ia] + (((QF[ia + 1] - QF[ia]) * (a & 63)) >> 6);
  const qb = ib >= 8 ? QS[8] : QS[ib] + (((QS[ib + 1] - QS[ib]) * (sh8 & 31)) >> 5);
  st.q0 = ((qa >> 2) * (qb >> 2)) >> 12;
  st.spr = sh8 >= 128 ? 44 : 64 - ((sh8 * 20) >> 7);
  st.pb = (br8 * br8 * 160) >> 8;
}

// the field at the start: rolls with lengths drawn from a geometric law, laid at random
// places where they do not land on cells already down, lying along the flow as far as shear
// turns them; with Branch up, some start square on the side of a coin already down
function seed(st) {
  const { px, py, f0, f1, ax, ay, cl, clN } = st;
  const n = st.n;
  let i = 0, nc = 0;
  while (i < n) {
    let len = 1;
    while (len < LMAX && i + len < n && rnd32() >>> 16 < st.q0) len++;
    let cx = 0, cy = 0, ux = 16384, uy = 0, host = -1;
    if (len > 1 && st.pb > 0 && rnd32() >>> 16 < st.pb) {
      const r = rnd32();
      const j = ((r & 65535) * i) >>> 16;
      if (hostOK(st, j) && clN[cl[j]] + len <= CMAX) {
        host = j;
        ux = r >>> 31 ? ay[j] : -ay[j];
        uy = r >>> 31 ? -ax[j] : ax[j];
        const o = R + HT + (len - 1) * 384;
        cx = (px[j] + ((ux * o) >> 14)) & XM;
        cy = py[j] + ((uy * o) >> 14);
      }
    }
    if (host < 0)
      for (let t = 0; t < 8; t++) {
        const r = rnd32();
        cx = r & XM;
        cy = r >>> 17;
        ux = 16384;
        uy = 0;
        if (len > 1) {
          const th = ((((rnd32() & 255) - 128) * st.spr) >> 7) & 127;
          ux = th < 64 ? CT[th] * 64 : -ST[th - 64] * 64;
          uy = th < 64 ? ST[th] * 64 : CT[th - 64] * 64;
        }
        let hit = false;
        for (let m = 0; m < len && !hit; m++) {
          const o = m * 768 - (len - 1) * 384;
          const x = (cx + ((ux * o) >> 14)) & XM, y = cy + ((uy * o) >> 14);
          for (let j = 0; j < i; j++) {
            const dx = wd(px[j] - x), dy = py[j] - y;
            if (dx < 1400 && dx > -1400 && dy < 1400 && dy > -1400) {
              hit = true;
              break;
            }
          }
        }
        if (!hit) break;
      }
    const id = host >= 0 ? cl[host] : nc++;
    if (host < 0) clN[id] = 0;
    clN[id] += len;
    for (let m = 0; m < len; m++) {
      const c = i + m;
      const o = m * 768 - (len - 1) * 384;
      px[c] = (cx + ((ux * o) >> 14)) & XM;
      py[c] = cy + ((uy * o) >> 14);
      st.vx[c] = 0;
      st.vy[c] = 0;
      st.ldx[c] = 0;
      st.ldy[c] = 0;
      f0[c] = m > 0 ? c - 1 : host;
      f1[c] = m < len - 1 ? c + 1 : -1;
      st.rim[c] = -1;
      st.phi[c] = len > 1 || host >= 0 ? 64 : 0;
      ax[c] = ux;
      ay[c] = uy;
      st.shade[c] = 216 + (rnd32() >>> 26);
      st.vis[c] = 256;
      st.live[c] = 1;
      cl[c] = id;
    }
    if (host >= 0) st.rim[host] = i;
    i += len;
  }
  st.dirty = 1;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  knobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  if (!st.primed) {
    st.primed = true;
    seed(st);
    for (let k = 0; k < PRIME; k++) step(st);
  }
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// a flat cell: a disc with a pale middle, each row only as wide as the disc there
function disc(od, xd, yd, sv) {
  let y0 = (yd - R - 160) >> 8, y1 = (yd + R + 160) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 256 + 128 - yd;
    const aq = dy < 0 ? -dy : dy;
    if (aq >= R + 128) continue;
    const k = (aq * aq) >> 12;
    const lim = LIMD[k > 255 ? 255 : k];
    let cq = R + 128 - aq;
    if (cq > 256) cq = 256;
    const q2 = dy * dy;
    const row = y * W;
    const x1 = (xd + lim + 256) >> 8;
    for (let x = (xd - lim - 256) >> 8; x <= x1; x++) {
      const dx = x * 256 + 128 - xd;
      const ap = dx < 0 ? -dx : dx;
      let cp = lim + 128 - ap;
      if (cp <= 0) continue;
      if (cp > 256) cp = 256;
      let kk = (dx * dx + q2) >> 12;
      if (kk > 255) kk = 255;
      const idx = row + (x & 63);
      const v = od[idx] + ((((FACE[kk] * ((cp * cq) >> 8)) >> 8) * sv) >> 8);
      od[idx] = v > 255 ? 255 : v;
    }
  }
}

// a coin edge-on, along the axis (p) and across it (q), stepped exactly one LED at a time;
// ph is its tilt, 64 for a coin standing fully edge-on, less while it tips over
function coin(od, xd, yd, ax, ay, ph, sv) {
  const Cc = CT[ph], Ss = ST[ph];
  const ext = (HT * Ss + R * Cc) >> 8;
  const lw = (R * Cc) >> 8;
  const invA = ((R << 12) / ext) | 0;
  const invE = ((1 << 24) / ext) | 0;
  const aax = ax < 0 ? -ax : ax, aay = ay < 0 ? -ay : ay;
  const bx = ((aax * ext + aay * R) >> 14) + 160;
  const by = ((aay * ext + aax * R) >> 14) + 160;
  const x0 = (xd - bx) >> 8, x1 = (xd + bx) >> 8;
  let y0 = (yd - by) >> 8, y1 = (yd + by) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const sP = ax * 256, sQ = -ay * 256;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 256 + 128 - yd;
    const dx0 = x0 * 256 + 128 - xd;
    const row = y * W;
    let P = dx0 * ax + dy * ay - sP;
    let Q = dy * ax - dx0 * ay - sQ;
    // the outline is convex, so a row crosses it once: stop at the far side
    let inside = false;
    for (let x = x0; x <= x1; x++) {
      P += sP;
      Q += sQ;
      const q = Q >> 14;
      const aq = q < 0 ? -q : q;
      if (aq >= R + 128) {
        if (inside) break;
        continue;
      }
      const p = P >> 14;
      const ap = p < 0 ? -p : p;
      const k = (aq * aq) >> 12;
      const kc = k > 255 ? 255 : k;
      let o, cp;
      if (ph === 64) {
        cp = HT + 128 - ap;
        if (cp <= 0) {
          if (inside) break;
          continue;
        }
        // darker towards each face, smoothly, so the seam between two coins is a soft dark line
        o = EDG[ap] + W30[kc];
      } else {
        const wq = WQ[kc];
        cp = ((HT * Ss) >> 8) + ((lw * wq) >> 8) + 128 - ap;
        if (cp <= 0) {
          if (inside) break;
          continue;
        }
        o = 0;
        if (Ss < 256) {
          const pn = (p * invA) >> 12;
          let kk = (pn * pn + q * q) >> 12;
          if (kk > 255) kk = 255;
          o = FACE[kk] * (256 - Ss);
        }
        let t = (ap * invE) >> 16;
        t = t > 256 ? 256 : t;
        o += (70 + ((30 * wq) >> 8) + ((((t * t * (768 - 2 * t)) >> 16) * 110) >> 8)) * Ss;
        o >>= 8;
      }
      inside = true;
      if (cp > 256) cp = 256;
      let cq = R + 128 - aq;
      if (cq > 256) cq = 256;
      const idx = row + (x & 63);
      const v = od[idx] + ((((o * ((cp * cq) >> 8)) >> 8) * sv) >> 8);
      od[idx] = v > 255 ? 255 : v;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const od = st.od;
  od.fill(0);
  const acc = st.acc;
  for (let i = 0; i < NMAX; i++) {
    if (!st.live[i] || st.vis[i] <= 0) continue;
    const xd = st.px[i] + (((st.ldx[i] * acc) / STEP) | 0);
    const yd = st.py[i] + (((st.ldy[i] * acc) / STEP) | 0);
    const sv = (st.shade[i] * st.vis[i]) >> 8;
    if (st.phi[i] === 0) disc(od, xd, yd, sv);
    else coin(od, xd, yd, st.ax[i], st.ay[i], st.phi[i], sv);
  }
  for (let y = 0; y < H; y++) {
    const vy = VY[y];
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const o = od[k] * 3;
      if (o === 0) display.setPixel(x, y, BG[k * 3], BG[k * 3 + 1], BG[k * 3 + 2]);
      else {
        const v = VX[x] * vy;
        display.setPixel(x, y, (PAL[o] * v) >> 16, (PAL[o + 1] * v) >> 16, (PAL[o + 2] * v) >> 16);
      }
    }
  }
}
