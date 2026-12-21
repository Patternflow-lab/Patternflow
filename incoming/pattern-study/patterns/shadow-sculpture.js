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
// Knob 2: Bits. How many bits hang: 20 at 0, 60 at 1, 120 at 2, the opening, 170 and 210 above, each smaller as there are more. Twenty bits throw a dotted figure that only hints at its outline; two hundred and ten throw a solid one with a clean edge.
// Knob 3: Throw. What the lamps are: at -1 two small hard spots with tight pools on a dark wall, so every bit's shadow is sharp; at 1 two wide soft floods that light the whole wall and blur the shadows of the bits nearest the lamps into a haze.
// Knob 4: Turn. Turns the hook the thread hangs from. The figures close only where the knob opens; a quarter turn either way at the ends shows the heap from the side and its shadows as two smears. The turn follows the knob's value cubed, so near the middle a detent turns the hook less than a degree and near the ends about ten.
//
// The scene. The wall is the panel. A lamp 24 LED above the panel and a lamp 24 LED below it both stand 320 LED out from the wall, and a heap of bits about 34 LED wide and 90 deep hangs between them, 35 to 125 LED out. The warm lamp above throws each bit's shadow onto the lower half, the cold lamp below throws it onto the upper half, and because both lamps stand on the line x = 32 at the same distance, the two shadows of a bit always fall in one column. So any two figures that cover the same columns can be built: for each bit, take one point of the top figure and one of the bottom figure in the same column, and the two rays from the lamps through them cross at one point in the air. The points are drawn from each figure worn in by a bit's shadow radius, so the shadows fill the figure out to its edge and keep its holes, and in each column one bit sits at the top and one at the bottom of each figure, so the edges are traced column by column. Each lamp lights its own half of the wall and spills dimly onto the other, so the upper figure, where the cold lamp is blocked, is a dark amber, and the lower one a dark blue.
//
// The thread. The heap twists on its thread like a torsion pendulum, 7 s a swing, down to a tenth in about 6 s, and the air never quite stops: the rest angle wanders 1.5 degrees either way. The bits hang for two figures at a time, 16 to 20 s, and 6 to 10 s into that one draught twists the heap 17 to 32 degrees one way or the other and rocks it 2 to 4 degrees toward the wall and back on its hook, a 2.6 s swing that dies sooner. Then the bits are re-hung for the next two figures, one at a time, each moving for half a second, the last setting off 3 s after the first. The cold lamp's figures are dealt from a shuffled deck of fifteen, each once before the deck is shuffled again, and each pair is hung up to 6 LED to one side and up to 4 LED further from the middle of the wall, a different way each time. At the start the heap is let go wound 38 degrees, so the first thing to see is the two figures coming together.
//
// The device twin, shadow-sculpture.h, draws the same frames: positions are Q8 LED, angles 65536 to a turn, the sine is an integer Bhaskara table, every random draw is one 32-bit number, and nothing in the frame loop calls libm.

const W = 64;
const H = 128;
const SW = 32;              // the shadows are stamped on a grid of 2 LED cells
const SH = 64;
const D = 320;              // the lamps stand this far out from the wall, LED
const LAY = -24;            // the warm lamp, above the panel
const LBY = 152;            // the cold lamp, below it
const S = LBY - LAY;        // 176
const VD = 640;             // the eye, this far out from the wall, level with the panel's middle
const TOPY = 26;            // the cold lamp's figure, upper wall
const BOTY = 102;           // the warm lamp's figure, lower wall
const R = 17;               // figure half size in its own cells
const FS = 336;             // a cell is 1.3125 LED on the wall, Q8
const BOXV = 20;            // the cut-out's box reaches 3 cells further up and down
const NCOL = 2 * R + 1;
const MAXB = 210;
const COUNTS = [20, 60, 120, 170, 210];
const RADII = [620, 590, 570, 530, 500]; // Q8 LED
const STEP_US = 4167;       // the thread is stepped at 240 Hz
const HOOKY = -40;          // the thread's hook, above the panel: the heap rocks about it
const KICK = 7000;          // a draught's twist, turns a second Q16: a swing of about an eighth of a turn
const RKICK = 1900;         // and its rock toward the wall, a swing of about 5 degrees
const GLIDE_US = 3500000;
const MOVE_US = 524288;     // one bit's move, 2^19 us
const PIECE_US = 16000000;   // a piece lasts 16 to 20 s, and its one draught comes 6 to 10 s in
const DRAUGHT_US = 6000000;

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

// a bit's face, by how far out from its middle (q, in 8 steps) and how high (ny, in 32 rows): dark metal,
// warm where it looks up at the warm lamp, cold where it looks down at the cold one, with a glint of each
const FR = new Uint8Array(37 * 32), FG = new Uint8Array(37 * 32), FB = new Uint8Array(37 * 32);
for (let qi = 0; qi < 37; qi++) {
  const q = qi * 8 + 4;
  const nz = NZ[q < 299 ? q : 299];
  for (let k = 0; k < 32; k++) {
    const ny = k * 16 - 248;
    let wa = (60 * nz - 236 * ny) >> 8, wb = (60 * nz + 236 * ny) >> 8;
    wa = wa < 0 ? 0 : wa > 255 ? 255 : wa;
    wb = wb < 0 ? 0 : wb > 255 ? 255 : wb;
    const ga = GLINT[wa], gb = GLINT[wb];
    FR[qi * 32 + k] = 9 + ((wa * 92 + wb * 14 + ga * 150 + gb * 30) >> 8);
    FG[qi * 32 + k] = 7 + ((wa * 52 + wb * 34 + ga * 110 + gb * 90) >> 8);
    FB[qi * 32 + k] = 7 + ((wa * 18 + wb * 84 + ga * 50 + gb * 170) >> 8);
  }
}
// and how much of the LED it covers, soft over its last few steps
const COV = new Int32Array(300);
for (let q = 0; q < 300; q++) COV[q] = q < 236 ? 256 : q >= 290 ? 0 : Math.floor(((290 - q) * 256) / 54);
// a square root rounded up, for the half width of a disc's row: SQ[k] >= sqrt(e2) for e2 below (k + 1) << 14
const SQ = new Int32Array(2048);
for (let k = 0, r = 0; k < 2048; k++) {
  while (r * r < (k + 1) * 16384) r++;
  SQ[k] = r;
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
    glide: GLIDE_US, piece: 0, figA: 0, figB: 1, deck: new Int8Array(NFIG), dealt: NFIG + 1,
    ang: 0, vel: 0, rk: 0, rv: 0, rest: 0, sway: 0, acc: 0, draught: 0, lamp: 400, pool: 1300,
    // the shadows at half the panel's resolution, and widened to its width; the two lamps' light on the bare wall
    sa: new Uint8Array(SW * SH), sb: new Uint8Array(SW * SH), ea: new Uint8Array(W * SH), eb: new Uint8Array(W * SH), lo: new Int32Array(SH), hi: new Int32Array(SH),
    pa: new Uint8Array(W * H), pb: new Uint8Array(W * H), lit: new Uint8Array(W * H * 3), litPool: -1, fr: new Uint8Array(W * H * 3),
    slot: new Int16Array(MAXB), perm: new Int16Array(MAXB), rowsA: new Int8Array(NCOL * 41), rowsB: new Int8Array(NCOL * 41), nA: new Int32Array(NCOL), nB: new Int32Array(NCOL), cum: new Int32Array(NCOL),
    ready: false,
  };
}

// the two figures of a piece: the warm lamp's (lower wall) and the cold lamp's (upper wall).
// The cold lamp's is dealt from a shuffled deck of the fifteen, so none comes back until all have been
function pickFigures(st) {
  const deck = st.deck;
  if (st.dealt >= NFIG) {
    const last = st.dealt === NFIG + 1 ? -1 : st.figB;
    for (let i = 0; i < NFIG; i++) deck[i] = i;
    for (let i = NFIG - 1; i > 0; i--) {
      const j = rndi(i + 1), t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    if (deck[0] === last) {
      const j = 1 + rndi(NFIG - 1), t = deck[0];
      deck[0] = deck[j];
      deck[j] = t;
    }
    st.dealt = 0;
  }
  st.figB = deck[st.dealt++];
  if (st.mode === 0) st.figA = st.figB;
  else if (st.mode === 1) {
    const a = rndi(NFIG - 1);
    st.figA = a >= st.figB ? a + 1 : a;
  } else st.figA = st.figB;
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
  const fb = st.figB, n = st.n;
  let e = (st.rb * 4 + 512) >> 10, d = (e * 3 + 1) >> 2, total = 0;
  for (let tries = 0; tries < 2 && total === 0; tries++) {
    // a cut-out of a full figure can be thinner than a bit: then the figures are not worn in
    if (tries === 1) e = d = 0;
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
  }
  // each hanging puts the two figures somewhere a little different on the wall: both the same way
  // sideways, since a bit's two shadows share a column, and each a little away from the heap
  const ox = rndi(13) - 6, oa = rndi(5), ob = -rndi(5);
  // the bits go to shuffled slots, so a re-hang moves them across the wall in no order
  const slot = st.slot, perm = st.perm;
  for (let i = 0; i < n; i++) slot[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = rndi(i + 1), t = slot[i];
    slot[i] = slot[j];
    slot[j] = t;
  }
  let sx = 0, sz = 0, k = 0, before = 0;
  for (let c = 0; c < NCOL; c++) {
    // each column takes its share of the bits, spread evenly down the rows of both figures there,
    // and the two figures' rows are paired in a shuffled order so the heap has depth everywhere
    const upto = Math.floor((st.cum[c] * n) / total), m = upto - before;
    before = upto;
    if (m <= 0) continue;
    const na = st.nA[c], nb = st.nB[c];
    for (let j = 0; j < m; j++) perm[j] = j;
    for (let j = m - 1; j > 0; j--) {
      const q = rndi(j + 1), t = perm[j];
      perm[j] = perm[q];
      perm[q] = t;
    }
    for (let j = 0; j < m; j++) {
      let ia = Math.floor((j * na + rndi(na)) / m);
      let ib = Math.floor((perm[j] * nb + rndi(nb)) / m);
      // with two or more bits in a column, one sits at each end of each figure's rows, so the
      // figures' edges are traced column by column
      if (m > 1) {
        if (j === 0) ia = 0;
        else if (j === m - 1) ia = na - 1;
        if (perm[j] === 0) ib = 0;
        else if (perm[j] === m - 1) ib = nb - 1;
      }
      const va = st.rowsA[c * 41 + ia];
      const vb = st.rowsB[c * 41 + ib];
      const ju = rndi(256) - 128, ja = rndi(256) - 128, jb = rndi(256) - 128;
      const i = slot[k++];
      st.sz[i] = (st.rb * (192 + rndi(128))) >> 8;
      const x = (32 + ox) * 256 + ((((c - R) * 256 + ju) * FS) >> 8);
      const ya = (BOTY + oa) * 256 + (((va * 256 + ja) * FS) >> 8);
      const yb = (TOPY + ob) * 256 + (((vb * 256 + jb) * FS) >> 8);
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
  }
  st.toPX = Math.trunc(sx / n);
  st.toPZ = Math.trunc(sz / n);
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
  // lamp radius, Q8 LED: 0.5 at -1, 3 at the opening, 12 at 1; and how wide its pool spreads
  const s = Math.floor((thr + 1) * 2048); // 0..4096
  const s2 = (s * s) >> 12;
  st.lamp = 128 + (s2 >> 1) + (((s2 * s) >> 14) * 7 >> 3);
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
    st.piece = PIECE_US + rndi(400) * 10000;
    st.draught = DRAUGHT_US + rndi(400) * 10000;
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
    st.piece = PIECE_US + rndi(400) * 10000;
    st.draught = DRAUGHT_US + rndi(400) * 10000;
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
    st.draught = 1 << 30;
  }
  st.piece -= us;
  if (st.piece <= 0) {
    pickFigures(st);
    rehang(st);
    st.piece = PIECE_US + rndi(400) * 10000;
    st.draught = DRAUGHT_US + rndi(400) * 10000;
  }

  // where the bits hang now: re-hung one at a time, each moving for half a second, the last setting
  // off 3 s after the first, so halfway the wall holds half of each pair of figures
  let e = 256;
  if (st.glide < GLIDE_US) {
    st.glide += us;
    if (st.glide > GLIDE_US) st.glide = GLIDE_US;
    e = SM[Math.floor((st.glide * 256) / GLIDE_US)];
  }
  const step = Math.floor((GLIDE_US - MOVE_US) / st.n);
  for (let i = 0; i < st.n; i++) {
    let k = (st.glide - i * step) >> 11;
    k = k < 0 ? 0 : k > 256 ? 256 : k;
    const ek = SM[k];
    st.px[i] = st.fx[i] + (((st.tx[i] - st.fx[i]) * ek) >> 8);
    st.py[i] = st.fy[i] + (((st.ty[i] - st.fy[i]) * ek) >> 8);
    st.pz[i] = st.fz[i] + (((st.tz[i] - st.fz[i]) * ek) >> 8);
  }
  st.pivX = st.fromPX + (((st.toPX - st.fromPX) * e) >> 8);
  st.pivZ = st.fromPZ + (((st.toPZ - st.fromPZ) * e) >> 8);
}

// a soft disc into a shadow buffer, centre and radius Q8, edge the width of the soft rim Q8
function stamp(buf, lo, hi, cx, cy, ro, ro2, inv) {
  // on the half-resolution grid, SW by SH; lo and hi keep the first and last cell each row was
  // touched in. Each row runs over its chord from the square-root table, a little wide, and the
  // cells past the true edge come out zero
  let y0 = (cy - ro + 127) >> 8, y1 = (cy + ro - 128) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > SH - 1) y1 = SH - 1;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 256 + 128 - cy, e2 = ro2 - dy * dy;
    if (e2 <= 0) continue;
    const hw = e2 < 33554432 ? SQ[e2 >> 14] : ro;
    let x0 = (cx - hw + 127) >> 8, x1 = (cx + hw - 128) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > SW - 1) x1 = SW - 1;
    if (x0 > x1) continue;
    if (x0 < lo[y]) lo[y] = x0;
    if (x1 > hi[y]) hi[y] = x1;
    const row = y * SW;
    // full inside the umbra, falling off across the rim
    for (let x = x0; x <= x1; x++) {
      const dx = x * 256 + 128 - cx;
      let c = ((e2 - dx * dx) * inv) >> 16;
      c = c < 0 ? 0 : c > 255 ? 255 : c;
      const o = buf[row + x];
      buf[row + x] = c > o ? c : o;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const sa = st.sa, sb = st.sb, lo = st.lo, hi = st.hi;
  sa.fill(0);
  sb.fill(0);
  lo.fill(SW);
  hi.fill(-1);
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
    if (rz > (D - 64) * 256) rz = (D - 64) * 256;
    qz[i] = rz;
  }
  // and its two shadows, stamped at half resolution: positions and sizes halve
  for (let i = 0; i < n; i++) {
    const rx = qx[i], rz = qz[i], py = qy[i];
    const sc = Math.floor((D * 256 * 4096) / (D * 256 - rz)); // Q12
    const ax = 32 * 256 + (((rx - 32 * 256) * sc) >> 12);
    const ay = LAY * 256 + (((py - LAY * 256) * sc) >> 12);
    const by = LBY * 256 + (((py - LBY * 256) * sc) >> 12);
    // the shadow's radius and its soft rim, the penumbra a lamp of radius lamp throws, in half cells
    const r = (st.sz[i] * sc) >> 13, edge = (180 + ((lamp * (sc - 4096)) >> 12)) >> 1;
    const ro = r + (edge >> 1);
    let ri = r - (edge >> 1);
    if (ri < 0) ri = 0;
    const ro2 = ro * ro, ri2 = ri * ri;
    const inv = Math.floor((255 * 65536) / (ro2 - ri2 + 1));
    stamp(sa, lo, hi, ax >> 1, ay >> 1, ro, ro2, inv);
    stamp(sb, lo, hi, ax >> 1, by >> 1, ro, ro2, inv);
  }
  // widened to the panel's width, each LED a quarter and three quarters of its two nearest cells
  const ea = st.ea, eb = st.eb;
  for (let j = 0; j < SH; j++) {
    const row = j * SW, out = j * W;
    ea.fill(0, out, out + W);
    eb.fill(0, out, out + W);
    if (hi[j] < 0) continue;
    // a cell reaches the LED either side of it, so one cell past each end of the row's span
    const ks = lo[j] > 0 ? lo[j] - 1 : 0, ke = hi[j] < SW - 1 ? hi[j] + 1 : SW - 1;
    for (let k = ks; k <= ke; k++) {
      const l = k > 0 ? k - 1 : 0, r = k < SW - 1 ? k + 1 : SW - 1;
      ea[out + 2 * k] = (sa[row + l] + sa[row + k] * 3) >> 2;
      ea[out + 2 * k + 1] = (sa[row + k] * 3 + sa[row + r]) >> 2;
      eb[out + 2 * k] = (sb[row + l] + sb[row + k] * 3) >> 2;
      eb[out + 2 * k + 1] = (sb[row + k] * 3 + sb[row + r]) >> 2;
    }
  }
  // the bare wall: the warm lamp's pool on the lower wall, the cold lamp's on the upper, each spilling dimly over the other
  const pa = st.pa, pb = st.pb, lit = st.lit, pool = st.pool;
  if (st.litPool !== pool) {
    st.litPool = pool;
    for (let y = 0; y < H; y++) {
      const ya = y - BOTY, yb = y - TOPY;
      for (let x = 0; x < W; x++) {
        const ex = x - 32, ex2 = ex * ex, i = y * W + x;
        const a = 8 + Math.floor((247 * pool) / (pool + ex2 * 2 + ya * ya));
        const b = 8 + Math.floor((247 * pool) / (pool + ex2 * 2 + yb * yb));
        pa[i] = a;
        pb[i] = b;
        const r = 5 + ((a * 250 + b * 60) >> 8), g = 4 + ((a * 160 + b * 132) >> 8), bl = 7 + ((a * 56 + b * 250) >> 8);
        lit[i * 3] = r > 255 ? 255 : r;
        lit[i * 3 + 1] = g > 255 ? 255 : g;
        lit[i * 3 + 2] = bl > 255 ? 255 : bl;
      }
    }
  }
  // the wall, darkened where each lamp is blocked
  const fr = st.fr;
  for (let y = 0; y < H; y++) {
    const m = y >> 1;
    let j0, j1, w0, w1;
    if (y & 1) { j0 = m; j1 = m < SH - 1 ? m + 1 : SH - 1; w0 = 3; w1 = 1; }
    else { j0 = m > 0 ? m - 1 : 0; j1 = m; w0 = 1; w1 = 3; }
    const r0 = j0 * W, r1 = j1 * W, base = y * W * 3;
    // only the columns the two rows' shadows reach, each half cell spreading to four LED
    const l0 = lo[j0] < lo[j1] ? lo[j0] : lo[j1], h0 = hi[j0] > hi[j1] ? hi[j0] : hi[j1];
    if (h0 < 0) {
      fr.set(lit.subarray(base, base + W * 3), base);
      continue;
    }
    const xs = l0 > 0 ? 2 * l0 - 1 : 0, xe = 2 * h0 + 2 < W - 1 ? 2 * h0 + 2 : W - 1;
    fr.set(lit.subarray(base, base + xs * 3), base);
    fr.set(lit.subarray(base + (xe + 1) * 3, base + W * 3), base + (xe + 1) * 3);
    for (let x = xs; x <= xe; x++) {
      const i = y * W + x;
      const ka = (ea[r0 + x] * w0 + ea[r1 + x] * w1) >> 2, kb = (eb[r0 + x] * w0 + eb[r1 + x] * w1) >> 2;
      if ((ka | kb) === 0) {
        fr[i * 3] = lit[i * 3];
        fr[i * 3 + 1] = lit[i * 3 + 1];
        fr[i * 3 + 2] = lit[i * 3 + 2];
        continue;
      }
      const a = (pa[i] * (255 - ka)) >> 8;
      const b = (pb[i] * (255 - kb)) >> 8;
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
  // the heap itself, seen from the eye
  for (let i = 0; i < n; i++) {
    const rx = qx[i], rz = qz[i];
    const vs = Math.floor((VD * 256 * 4096) / (VD * 256 - rz));
    const cx = 32 * 256 + (((rx - 32 * 256) * vs) >> 12);
    const cy = 64 * 256 + (((qy[i] - 64 * 256) * vs) >> 12);
    const rv = (st.sz[i] * vs) >> 12;
    const ro = rv + 64, ro2 = ro * ro;
    const inv2 = Math.floor((65536 * 256) / (rv * rv));
    const invr = Math.floor((65536 * 255) / rv);
    let y0 = (cy - ro + 127) >> 8, y1 = (cy + ro - 128) >> 8;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (let y = y0; y <= y1; y++) {
      const ddy = y * 256 + 128 - cy, dy2 = ddy * ddy, e2 = ro2 - dy2;
      if (e2 <= 0) continue;
      let ny = (ddy * invr) >> 16;
      ny = ny < -256 ? -256 : ny > 255 ? 255 : ny;
      const k = (ny + 256) >> 4;
      const hw = e2 < 33554432 ? SQ[e2 >> 14] : ro;
      let x0 = (cx - hw + 127) >> 8, x1 = (cx + hw - 128) >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      // across the row's chord; past the lump's edge the cover is zero and the wall stays as it was
      for (let x = x0, j = (y * W + x0) * 3; x <= x1; x++, j += 3) {
        const ddx = x * 256 + 128 - cx, d2 = ddx * ddx + dy2;
        let q = (d2 * inv2) >> 16;
        if (q > 295) q = 295;
        const out = (ro2 - 1 - d2) >> 31;
        q = (q & ~out) | (295 & out);
        const f = (q >> 3) * 32 + k, cov = COV[q];
        fr[j] += ((FR[f] - fr[j]) * cov) >> 8;
        fr[j + 1] += ((FG[f] - fr[j + 1]) * cov) >> 8;
        fr[j + 2] += ((FB[f] - fr[j + 2]) * cov) >> 8;
      }
    }
  }
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j += 3) display.setPixel(x, y, fr[j], fr[j + 1], fr[j + 2]);
}
