// ===== Patternflow pattern =====
// Title:   Shadow Sculpture
// Family:  shadow
// Idea:    A loose cluster of dark metal bits hangs on a twisted thread between two lamps, a warm one above and a cold one below, and the bits are placed so that at one angle of the thread the top lamp's shadows close into one figure on the lower wall and the bottom lamp's into another on the upper wall, so as the thread winds and unwinds the shadows scatter into speckle and fall back into the two figures.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 570; the double shadow sculpture, a heap that throws two different shadows from two lamps (Shigeo Fukuda's shadow art of the 1980s and Tim Noble and Sue Webster's light projections, from memory), placed by the epipolar rule that two lamps at the same distance from a wall throw each point's shadows into one column
// Round:   570
// ===============================
// @matrix 64x128
// @knobs Pair=-1..1, Bits=0..4, Throw=-1..1, Turn=-1..1
//
// Knob 1: Pair. How the two figures answer each other: from -1 to -1/3 the top and bottom figures are the same shape; in the middle, the opening, they are two different shapes; from 1/3 to 1 the bottom figure is the other's cut-out, the box with the top shape taken away. Crossing a third re-hangs the bits over 3.5 s.
// Knob 2: Bits. How many bits hang: 20 at 0, 70 at 1, 200 at 2, the opening, 300 and 400 above. Twenty bits throw a dotted figure that only hints at its outline; four hundred throw a solid one with a clean edge.
// Knob 3: Throw. What the lamps are: at -1 two small hard spots with tight pools on a dark wall, so every bit's shadow is sharp; at 1 two wide soft floods that light the whole wall and blur the shadows of the bits nearest the lamps into a haze.
// Knob 4: Turn. Turns the hook the thread hangs from. The figures close only where the knob opens; a quarter turn either way at the ends shows the heap from the side and its shadows as two smears. The turn follows the knob's value cubed, so near the middle a detent turns the hook less than a degree and near the ends about ten.
//
// The scene. The wall is the panel. A lamp 24 LED above the panel and a lamp 24 LED below it both stand 320 LED out from the wall, and a heap of bits about 34 LED wide and 90 deep hangs between them, 35 to 125 LED out. The warm lamp above throws each bit's shadow onto the lower half, the cold lamp below throws it onto the upper half, and because both lamps stand on the line x = 32 at the same distance, the two shadows of a bit always fall in one column. So any two figures that cover the same columns can be built: for each bit, take one point of the top figure and one of the bottom figure in the same column, and the two rays from the lamps through them cross at one point in the air. The points are drawn from each figure worn in by a bit's shadow radius, so the shadows fill the figure out to its edge and keep its holes. Each lamp lights its own half of the wall and spills dimly onto the other, so the upper figure, where the cold lamp is blocked, is a dark amber, and the lower one a dark blue.
//
// The thread. The heap twists on its thread like a torsion pendulum, 7 s a swing, settling in about 5 s, and the air never quite stops: the rest angle wanders 1.5 degrees either way. Every 12 to 22 s a draught twists it 30 to 50 degrees one way or the other and rocks it about 4 degrees toward the wall and back on its hook, a 2.6 s swing that dies sooner. At the start the heap is let go wound by a draught's swing, so the first thing to see is the two figures coming together. Every 30 to 42 s the bits are re-hung for two new figures and glide to their new places over 3.5 s.
//
// The device twin, shadow-sculpture.h, draws the same frames: positions are Q8 LED, angles 65536 to a turn, the sine is an integer Bhaskara table, every random draw is one 32-bit number, and nothing in the frame loop calls libm.

const W = 64;
const H = 128;
const D = 320;              // the lamps stand this far out from the wall, LED
const LAY = -24;            // the warm lamp, above the panel
const LBY = 152;            // the cold lamp, below it
const S = LBY - LAY;        // 176
const VD = 640;             // the eye, this far out from the wall, level with the panel's middle
const TOPY = 30;            // the cold lamp's figure, upper wall
const BOTY = 98;            // the warm lamp's figure, lower wall
const R = 17;               // figure half size in its own cells
const FS = 352;             // a cell is 1.375 LED on the wall, Q8
const BOXV = 20;            // the cut-out's box reaches 3 cells further up and down
const NCOL = 2 * R + 1;
const MAXB = 400;
const COUNTS = [20, 70, 200, 300, 400];
const RADII = [600, 560, 500, 440, 380]; // Q8 LED
const STEP_US = 4167;       // the thread is stepped at 240 Hz
const HOOKY = -40;          // the thread's hook, above the panel: the heap rocks about it
const KICK = 7000;          // a draught's twist, turns a second Q16: a swing of about an eighth of a turn
const RKICK = 1900;         // and its rock toward the wall, a swing of about 5 degrees
const GLIDE_US = 3500000;

// sine, 1024 steps a turn, Q14, Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinA = (a) => SIN[(a >> 6) & 1023];
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];
// smoothstep, Q8
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
// the sphere's facing, 255 * sqrt(1 - q/256)
const NZ = new Int32Array(300);
for (let q = 0; q < 300; q++) {
  if (q >= 256) { NZ[q] = 0; continue; }
  const m = 65025 - ((65025 * q) >> 8);
  let r = 0;
  while ((r + 1) * (r + 1) <= m) r++;
  NZ[q] = r;
}
// a lamp's glint on a bit
const GLINT = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let v = i;
  for (let k = 0; k < 4; k++) v = (v * v) >> 8;
  GLINT[i] = v;
}

// the figures, u and v in LED from the figure's centre, inside |u|, |v| <= 17; every one covers every column
function inFigure(k, u, v) {
  const au = u < 0 ? -u : u, av = v < 0 ? -v : v, d2 = u * u + v * v;
  switch (k) {
    case 0: return d2 <= 306;                                     // disc
    case 1: return d2 <= 306 && d2 >= 100;                        // ring
    case 2: return true;                                          // square
    case 3: return v >= 2 * au - 17;                              // triangle, point up
    case 4: return v <= 17 - 2 * au;                              // triangle, point down
    case 5: return au <= 5 || av <= 5;                            // cross
    case 6: return au + av <= 17;                                 // diamond
    case 7: return au <= av;                                      // hourglass
    case 8: return av <= au;                                      // bow
    case 9: { const e = v - au + 8; return e <= 4 && e >= -4; }  // chevron
    case 10: { const e = au - av; return e <= 4 && e >= -4; }     // saltire
    case 11: return (au - 9) * (au - 9) + v * v <= 81;            // two discs
    case 12: return v <= 2 && d2 <= 306;                          // half disc
    case 13: return d2 <= 42 || (d2 >= 132 && d2 <= 306);         // target
    default: return d2 <= 306 && u * u + (v + 7) * (v + 7) > 200;  // crescent
  }
}
const NFIG = 15;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (m) => (((rnd32() >>> 16) * m) >>> 16);

function newState() {
  return {
    n: 0, rb: 560, mode: -1, logB: -1,
    // targets, the places they glide from, and where they are now (Q8)
    tx: new Int32Array(MAXB), ty: new Int32Array(MAXB), tz: new Int32Array(MAXB), sz: new Int32Array(MAXB),
    fx: new Int32Array(MAXB), fy: new Int32Array(MAXB), fz: new Int32Array(MAXB),
    px: new Int32Array(MAXB), py: new Int32Array(MAXB), pz: new Int32Array(MAXB),
    qx: new Int32Array(MAXB), qy: new Int32Array(MAXB), qz: new Int32Array(MAXB),
    pivX: 32 * 256, pivZ: 40 * 256, fromPX: 32 * 256, fromPZ: 40 * 256, toPX: 32 * 256, toPZ: 40 * 256,
    glide: GLIDE_US, piece: 0, figA: 0, figB: 1,
    ang: 0, vel: 0, rk: 0, rv: 0, rest: 0, sway: 0, acc: 0, draught: 0, lamp: 400, pool: 1300,
    sa: new Uint8Array(W * H), sb: new Uint8Array(W * H), fr: new Uint8Array(W * H * 3),
    rowsA: new Int8Array(NCOL * 41), rowsB: new Int8Array(NCOL * 41), nA: new Int32Array(NCOL), nB: new Int32Array(NCOL), cum: new Int32Array(NCOL),
    ready: false,
  };
}

// the two figures of a piece: the warm lamp's (lower wall) and the cold lamp's (upper wall)
function pickFigures(st) {
  st.figB = rndi(NFIG);
  if (st.mode === 0) st.figA = st.figB;
  else if (st.mode === 1) st.figA = rndi(NFIG - 1) + (rndi(NFIG - 1) >= st.figB ? 1 : 0);
  else st.figA = st.figB;
  if (st.mode === 1 && st.figA === st.figB) st.figA = (st.figB + 7) % NFIG;
}

// inside figure k, within its box
const inBox = (k, u, v) => u >= -R && u <= R && v >= -R && v <= R && inFigure(k, u, v);
// the warm lamp's figure: the same or another one, or the box with the cold lamp's figure taken out
function inA(st, u, v) {
  if (st.mode !== 2) return inBox(st.figA, u, v);
  return u >= -R && u <= R && v >= -BOXV && v <= BOXV && !inBox(st.figB, u, v);
}
// a cell at least e cells inside its figure, so the bits' shadows fill the figure out to its edge and no further
function deepA(st, u, v, e, d) {
  return inA(st, u, v) && inA(st, u - e, v) && inA(st, u + e, v) && inA(st, u, v - e) && inA(st, u, v + e) &&
    inA(st, u - d, v - d) && inA(st, u + d, v - d) && inA(st, u - d, v + d) && inA(st, u + d, v + d);
}
function deepB(k, u, v, e, d) {
  return inBox(k, u, v) && inBox(k, u - e, v) && inBox(k, u + e, v) && inBox(k, u, v - e) && inBox(k, u, v + e) &&
    inBox(k, u - d, v - d) && inBox(k, u + d, v - d) && inBox(k, u - d, v + d) && inBox(k, u + d, v + d);
}

// hang the bits for the current figures; their places go to tx, ty, tz
function hang(st) {
  const fb = st.figB;
  const e = (st.rb * 4 + 512) >> 10, d = (e * 3 + 2) >> 2;
  let total = 0;
  for (let c = 0; c < NCOL; c++) {
    const u = c - R;
    let na = 0, nb = 0;
    for (let v = -BOXV; v <= BOXV; v++) {
      if (deepB(fb, u, v, e, d)) st.rowsB[c * 41 + nb++] = v;
      if (deepA(st, u, v, e, d)) st.rowsA[c * 41 + na++] = v;
    }
    st.nA[c] = na;
    st.nB[c] = nb;
    total += na > 0 && nb > 0 ? (na > nb ? na : nb) : 0;
    st.cum[c] = total;
  }
  let sx = 0, sz = 0;
  for (let i = 0; i < st.n; i++) {
    const pick = rndi(total);
    let c = 0;
    while (st.cum[c] <= pick) c++;
    const va = st.rowsA[c * 41 + rndi(st.nA[c])];
    const vb = st.rowsB[c * 41 + rndi(st.nB[c])];
    const ju = rndi(256) - 128, ja = rndi(256) - 128, jb = rndi(256) - 128;
    st.sz[i] = (st.rb * (192 + rndi(128))) >> 8;
    const x = 32 * 256 + ((((c - R) * 256 + ju) * FS) >> 8);
    const ya = BOTY * 256 + (((va * 256 + ja) * FS) >> 8);
    const yb = TOPY * 256 + (((vb * 256 + jb) * FS) >> 8);
    // the rays from the two lamps through ya and yb cross at t of the way from the lamps to the wall
    const t14 = Math.floor((S * 256 * 16384) / (ya - yb + S * 256));
    const px = 32 * 256 + (((x - 32 * 256) * t14) >> 14);
    const py = LAY * 256 + (((ya - LAY * 256) * t14) >> 14);
    const pz = (D * 256 * (16384 - t14)) >> 14;
    st.tx[i] = px;
    st.ty[i] = py;
    st.tz[i] = pz;
    sx += px;
    sz += pz;
  }
  st.toPX = Math.trunc(sx / st.n);
  st.toPZ = Math.trunc(sz / st.n);
}

// re-hang: the bits glide from where they hang now to their new places
function rehang(st) {
  for (let i = 0; i < st.n; i++) {
    st.fx[i] = st.px[i];
    st.fy[i] = st.py[i];
    st.fz[i] = st.pz[i];
  }
  st.fromPX = st.pivX;
  st.fromPZ = st.pivZ;
  hang(st);
  st.glide = 0;
}

function begin(st, n, rb) {
  st.n = n;
  st.rb = rb;
  hang(st);
  for (let i = 0; i < n; i++) {
    st.px[i] = st.fx[i] = st.tx[i];
    st.py[i] = st.fy[i] = st.ty[i];
    st.pz[i] = st.fz[i] = st.tz[i];
  }
  st.pivX = st.fromPX = st.toPX;
  st.pivZ = st.fromPZ = st.toPZ;
  st.glide = GLIDE_US;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const pair = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  let logB = Math.floor(kv[1] + 0.5);
  logB = logB < 0 ? 0 : logB > 4 ? 4 : logB;
  const thr = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const turn = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const mode = pair < -1 / 3 ? 0 : pair > 1 / 3 ? 2 : 1;
  // lamp radius, Q8 LED: 0.5 at -1, 3 at the opening, 14 at 1; and how wide its pool spreads
  const s = Math.floor((thr + 1) * 2048); // 0..4096
  const s2 = (s * s) >> 12;
  st.lamp = 128 + (s2 >> 1) + (((s2 * s) >> 14) * 11 >> 3);
  st.pool = 200 + (s2 >> 1);
  // where the hook holds the thread at rest: a quarter turn either way at the ends, cubed so the
  // middle of the knob is a fine adjustment; the figures close at 0
  const c = Math.floor((turn + 1) * 2048) - 2048;
  st.rest = ((((c * c) >> 11) * c) >> 11) * 8;

  if (!st.ready) {
    st.mode = mode;
    st.logB = logB;
    pickFigures(st);
    begin(st, COUNTS[logB], RADII[logB]);
    st.piece = 30000000 + rndi(12000000);
    st.draught = 2600000 + rndi(1500000);
    // the heap starts wound by about the swing a draught gives, and is let go
    st.ang = st.rest - KICK;
    st.rv = RKICK;
    st.ready = true;
  } else if (logB !== st.logB) {
    st.logB = logB;
    begin(st, COUNTS[logB], RADII[logB]);
  } else if (mode !== st.mode) {
    st.mode = mode;
    pickFigures(st);
    rehang(st);
  }

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;

  // the thread: a torsion pendulum, 7 s a swing, dying away in about 6 s
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    // the air in the room never quite stops: the rest angle wanders 1.5 degrees either way, 19.5 s a round
    st.sway = (st.sway + 14) & 65535;
    const rest = st.rest + ((sinA(st.sway) * 273) >> 14);
    st.vel += (-((st.ang - rest) * 3520) - st.vel * 3200) >> 20;
    st.ang += (st.vel * 4369) >> 20;
    // the heap also rocks on its thread toward the wall and back, 2.6 s a swing, dying in about 2.5 s
    st.rv += (-(st.rk * 25520) - st.rv * 3495) >> 20;
    st.rk += (st.rv * 4369) >> 20;
  }
  st.draught -= us;
  if (st.draught <= 0) {
    const r = rnd32();
    const sign = r >>> 31 ? 1 : -1, sign2 = (r >>> 30) & 1 ? 1 : -1;
    st.vel += sign * ((KICK * (180 + rndi(152))) >> 8);
    st.rv += sign2 * ((RKICK * (180 + rndi(152))) >> 8);
    st.draught = 12000000 + rndi(10000000);
  }
  st.piece -= us;
  if (st.piece <= 0) {
    pickFigures(st);
    rehang(st);
    st.piece = 30000000 + rndi(12000000);
  }

  // where the bits hang now
  let e = 256;
  if (st.glide < GLIDE_US) {
    st.glide += us;
    if (st.glide > GLIDE_US) st.glide = GLIDE_US;
    e = SM[Math.floor((st.glide * 256) / GLIDE_US)];
  }
  for (let i = 0; i < st.n; i++) {
    st.px[i] = st.fx[i] + (((st.tx[i] - st.fx[i]) * e) >> 8);
    st.py[i] = st.fy[i] + (((st.ty[i] - st.fy[i]) * e) >> 8);
    st.pz[i] = st.fz[i] + (((st.tz[i] - st.fz[i]) * e) >> 8);
  }
  st.pivX = st.fromPX + (((st.toPX - st.fromPX) * e) >> 8);
  st.pivZ = st.fromPZ + (((st.toPZ - st.fromPZ) * e) >> 8);
}

// a soft disc into a shadow buffer, centre and radius Q8, edge the width of the soft rim Q8
function stamp(buf, cx, cy, r, edge) {
  const ro = r + (edge >> 1);
  let ri = r - (edge >> 1);
  if (ri < 0) ri = 0;
  const ro2 = ro * ro, ri2 = ri * ri;
  const inv = Math.floor((255 * 65536) / (ro2 - ri2 + 1));
  let x0 = (cx - ro) >> 8, x1 = (cx + ro) >> 8, y0 = (cy - ro) >> 8, y1 = (cy + ro) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 256 + 128 - cy, dy2 = dy * dy;
    if (dy2 >= ro2) continue;
    let i = y * W + x0;
    for (let x = x0; x <= x1; x++, i++) {
      const dx = x * 256 + 128 - cx, d2 = dx * dx + dy2;
      if (d2 >= ro2) continue;
      let c = d2 <= ri2 ? 255 : ((ro2 - d2) * inv) >> 16;
      if (c > 255) c = 255;
      if (c > buf[i]) buf[i] = c;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const sa = st.sa, sb = st.sb;
  sa.fill(0);
  sb.fill(0);
  const ca = cosA(st.ang), sn = sinA(st.ang), cr = cosA(st.rk), sr = sinA(st.rk);
  const n = st.n, lamp = st.lamp, qx = st.qx, qy = st.qy, qz = st.qz;
  // where each bit is after the twist about the thread and the rock about the hook
  for (let i = 0; i < n; i++) {
    const dx = st.px[i] - st.pivX, dz = st.pz[i] - st.pivZ;
    qx[i] = st.pivX + ((dx * ca - dz * sn) >> 14);
    const tz = (dx * sn + dz * ca) >> 14, dy = st.py[i] - HOOKY * 256;
    qy[i] = HOOKY * 256 + ((dy * cr - tz * sr) >> 14);
    let rz = st.pivZ + ((dy * sr + tz * cr) >> 14);
    if (rz < 256) rz = 256;
    if (rz > (D - 16) * 256) rz = (D - 16) * 256;
    qz[i] = rz;
  }
  // and its two shadows
  for (let i = 0; i < n; i++) {
    const rx = qx[i], rz = qz[i], py = qy[i];
    const sc = Math.floor((D * 256 * 4096) / (D * 256 - rz)); // Q12
    const ax = 32 * 256 + (((rx - 32 * 256) * sc) >> 12);
    const ay = LAY * 256 + (((py - LAY * 256) * sc) >> 12);
    const by = LBY * 256 + (((py - LBY * 256) * sc) >> 12);
    const rs = (st.sz[i] * sc) >> 12;
    const pen = Math.floor((lamp * rz) / (D * 256 - rz));
    const edge = 180 + pen;
    stamp(sa, ax, ay, rs, edge);
    stamp(sb, ax, by, rs, edge);
  }
  // the wall: the warm lamp's pool on the lower wall, the cold lamp's on the upper, each spilling over the other
  const fr = st.fr, pool = st.pool;
  for (let y = 0; y < H; y++) {
    const ea = y - BOTY, eb = y - TOPY;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, ex = x - 32, ex2 = ex * ex;
      const qa = ex2 * 2 + ea * ea, qb = ex2 * 2 + eb * eb;
      const pa = 8 + Math.floor((247 * pool) / (pool + qa)), pb = 8 + Math.floor((247 * pool) / (pool + qb));
      const a = (pa * (255 - sa[i])) >> 8;
      const b = (pb * (255 - sb[i])) >> 8;
      let r = 5 + ((a * 250 + b * 60) >> 8);
      let g = 4 + ((a * 160 + b * 132) >> 8);
      let bl = 7 + ((a * 56 + b * 250) >> 8);
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      fr[i * 3] = r;
      fr[i * 3 + 1] = g;
      fr[i * 3 + 2] = bl;
    }
  }
  // the heap itself, seen from the eye: dark metal, warm on the faces that look up, cold on those that look down
  for (let i = 0; i < n; i++) {
    const rx = qx[i], rz = qz[i];
    const vs = Math.floor((VD * 256 * 4096) / (VD * 256 - rz));
    const cx = 32 * 256 + (((rx - 32 * 256) * vs) >> 12);
    const cy = 64 * 256 + (((qy[i] - 64 * 256) * vs) >> 12);
    const rv = (st.sz[i] * vs) >> 12;
    const ro = rv + 64, ro2 = ro * ro;
    const inv2 = Math.floor((65536 * 256) / (rv * rv));
    const invr = Math.floor((65536 * 255) / rv);
    let x0 = (cx - ro) >> 8, x1 = (cx + ro) >> 8, y0 = (cy - ro) >> 8, y1 = (cy + ro) >> 8;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (let y = y0; y <= y1; y++) {
      const ddy = y * 256 + 128 - cy, dy2 = ddy * ddy;
      const ny = (ddy * invr) >> 16;
      for (let x = x0; x <= x1; x++) {
        const ddx = x * 256 + 128 - cx, d2 = ddx * ddx + dy2;
        if (d2 >= ro2) continue;
        let q = (d2 * inv2) >> 16;
        if (q > 299) q = 299;
        const nz = NZ[q];
        let wa = (60 * nz - 236 * ny) >> 8, wb = (60 * nz + 236 * ny) >> 8;
        wa = wa < 0 ? 0 : wa > 255 ? 255 : wa;
        wb = wb < 0 ? 0 : wb > 255 ? 255 : wb;
        const ga = GLINT[wa], gb = GLINT[wb];
        const r = 9 + ((wa * 92 + wb * 14 + ga * 150 + gb * 30) >> 8);
        const g = 7 + ((wa * 52 + wb * 34 + ga * 110 + gb * 90) >> 8);
        const bl = 7 + ((wa * 18 + wb * 84 + ga * 50 + gb * 170) >> 8);
        const cov = q < 236 ? 256 : q >= 290 ? 0 : ((290 - q) * 256) / 54 | 0;
        const j = (y * W + x) * 3;
        fr[j] += ((r - fr[j]) * cov) >> 8;
        fr[j + 1] += ((g - fr[j + 1]) * cov) >> 8;
        fr[j + 2] += ((bl - fr[j + 2]) * cov) >> 8;
      }
    }
  }
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j += 3) display.setPixel(x, y, fr[j], fr[j + 1], fr[j + 2]);
}
