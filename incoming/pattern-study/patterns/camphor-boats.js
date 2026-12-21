// ===== Patternflow pattern =====
// Title:   Camphor Boats
// Family:  camphorboat
// Idea:    Small boats dart over a tray of talc-dusted water, each pushed by the camphor it sheds from its stern, and since camphor lowers the water's pull, the talc runs from every boat into banks and leaves a dark wake that heals only as the camphor evaporates, while a boat whose bow meets another's camphor loses its push and turns off towards clean water, so the boats keep writing new lanes into the talc and stall where the lanes have spent the surface.
// Author:  patternflow-lab
// Date:    2026-12-21
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 641; the camphor boat, a Marangoni swimmer (Charles Tomlinson, 1860s; Nakata and Suematsu, 2000s)
// Round:   641
// ===============================
// @matrix 64x128
// @knobs Camphor=-1..1, Boats=0..4, Talc=-1..1, Dish=-1..1
//
// Knob 1: Camphor. How much camphor each boat sheds. At -1 a thread of it, so the boats potter
// along slow narrow wakes that close behind them; in the middle the wakes stay open a few seconds
// and the boats steer between them; at 1 the camphor pours off, the boats race and the dark spreads
// until the tray is spent and every boat stalls, waiting for the surface to clear.
// Knob 2: Boats. How many boats are on the water: one at 0, six at 2, fifteen at 4.
// Knob 3: Talc. How thick the dusting is. At -1 a light sprinkle of flecks that the boats sweep
// into lines; in the middle an even dusting; at 1 a thick crust that hardly moves, so the wakes
// are narrow cuts with steep banks.
// Knob 4: Dish. The vessel. At -1 a round dish in the middle of the panel; in the middle a long
// tray that fills it; at 1 a ring channel round an island, where the boats go round and round and
// queue behind each other's camphor.
//
// The water is a grid of 32 by 64 cells, two LEDs to a side, holding how much camphor and soap
// lies on the surface and how much talc floats there. Each step the camphor and the soap spread to
// the next cells and evaporate; the talc runs down the slope of the two together, from where the
// surface pulls less to where it pulls more. Where the surface is clean the cells pass the talc
// between them, faster the more talc there is on either side, so a wake fills in from its banks
// with an edge, and the dusting keeps its amount. A boat sheds camphor at its stern and is pushed
// by the difference between the water's pull at its bow and at its stern. Camphor lowers the pull
// less the more of it there is already, so in water the lanes have spent a boat crawls. It turns
// away from the side with more camphor and away from the walls, and its camphor runs down until a
// fresh piece is put in. Every minute or two a drop of soap touches the water: a dark circle
// spreads from it, driving the talc before it into a ring, and the boats inside stop until the
// soap has gone. The talc a LED shows is the four cells round it weighed by a fixed grain, lit
// from the upper left.

const W = 64, H = 128, N = W * H;
const GW = 32, GH = 64, GN = GW * GH;
const TICK = 16667; // 60 ticks a second, the field steps every other tick
const PRE = 1200; // ticks run before the panel opens: twenty seconds
const NB = 15; // most boats
const NBT = [1, 3, 6, 10, 15]; // boats on the water at Boats 0..4
const CMAX = 4096; // a surface saturated with camphor
const SMAX = 8192; // the most soap a cell holds

// the knobs' anchors at -1, 0 and 1
const QA = [140, 360, 900]; // camphor a boat sheds a tick at full load
const EVA = [64, 64, 64]; // camphor that evaporates a step, of 4096
const P0A = [80, 256, 560]; // the talc on clean water, 256 an even dusting
const MOA = [480, 360, 150]; // how freely the talc runs down the slope
const HLA = [600, 480, 200]; // how fast the talc fills in a wake from its banks, of 4096 a step
const GCA = [250, 70, 40]; // how much the grain shows, of 128
const OFA = [150, 40, 24]; // how much talc a LED needs before it shows

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

// the square root of a non-negative integer, rounded down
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

// an LED's cells: of the two columns round its middle, the nearer weighs three and the other one,
// and the same for rows, so four cells give an LED its value in sixteenths
const XA = new Int32Array(W), XB = new Int32Array(W), YA = new Int32Array(H), YB = new Int32Array(H);
for (let x = 0; x < W; x++) {
  const i = x >> 1;
  XA[x] = i;
  XB[x] = x & 1 ? (i < GW - 1 ? i + 1 : i) : i > 0 ? i - 1 : 0;
}
for (let y = 0; y < H; y++) {
  const j = y >> 1;
  YA[y] = j * GW;
  YB[y] = (y & 1 ? (j < GH - 1 ? j + 1 : j) : j > 0 ? j - 1 : 0) * GW;
}

// the talc's grain: a value a LED, 0 to 255, from two hashed lattices of two LEDs offset by one
const GR = new Int32Array(N);
{
  const hash = (a, b) => {
    let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = hash(x >> 1, y >> 1) & 255, b = hash(((x + 1) >> 1) + 97, ((y + 1) >> 1) + 31) & 255;
      GR[y * W + x] = (a + b) >> 1;
    }
}

// the talc's colour over the dark water by how much a LED shows, 0 bare water to 255 a heaped bank,
// as 0xRRGGBB
const TP = new Int32Array(256);
{
  const K = [0, 30, 30, 26, 70, 120, 112, 92, 190, 196, 184, 152, 255, 250, 244, 226];
  const WC = [6, 24, 40];
  for (let k = 0; k < 3; k++) {
    const a = K[k * 4], b = K[k * 4 + 4];
    for (let v = a; v <= b; v++) {
      const al = v > 80 ? 256 : v * 3 + 16;
      let rgb = 0;
      for (let c = 0; c < 3; c++) {
        const p = K[k * 4 + 1 + c], q = K[k * 4 + 5 + c];
        const t = p + tdiv((q - p) * (v - a), b - a);
        rgb = (rgb << 8) | (WC[c] + (((t - WC[c]) * al) >> 8));
      }
      TP[v] = rgb;
    }
  }
}

// the boats' paint
const BC = [232, 64, 40, 250, 196, 36, 56, 186, 92, 52, 108, 236, 226, 72, 150, 250, 128, 30, 124, 84, 224, 40, 196, 200];

// the signed distance from a point (Q4 LEDs) to a rounded box round the middle of the panel
function sdBox(px, py, hx, hy, r) {
  const qx = iabs(px - 512) - (hx - r), qy = iabs(py - 1024) - (hy - r);
  const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
  const m = qx > qy ? qx : qy;
  return isqrt(ox * ox + oy * oy) + (m < 0 ? m : 0) - r;
}

function newState() {
  return {
    X: new Int32Array(NB), // where the boat is, LEDs Q8
    Y: new Int32Array(NB),
    HD: new Int32Array(NB), // which way it points, Q8 of 4096 to the turn
    HW: new Int32Array(NB), // and how fast that turns
    V: new Int32Array(NB), // how fast it goes, LEDs Q8 a tick
    LD: new Int32Array(NB), // the camphor left in it, Q8
    C: new Int32Array(GN), // camphor on the surface
    S: new Int32Array(GN), // soap
    P: new Int32Array(GN), // talc
    T: new Int32Array(GN),
    SD: new Int32Array(GN), // how far inside the vessel a cell is, Q4 LEDs, negative inside
    NM: new Int32Array(GN), // which of a cell's four neighbours are water: left, right, up, down
    M: new Uint8Array(N), // what a LED shows: 0 water, 1 the vessel's rim, 2 the table
    GF: new Int32Array(256), // the talc a LED shows for each grain value, this frame
    R: new Int32Array(GW), // a row of cells' talc, two rows weighed three and one
    B: new Int32Array(GN), // how bright the talc of a cell shows; in a step, the camphor and soap together
    off: 0, // the talc it takes to show at all, this frame
    init: 0,
    acc: 0,
    rs: 1,
    tk: 0,
    nb: 0,
    sdk: 9999,
    soap: 0, // ticks to the next drop of soap
    sx: 0, // where it falls, and the ticks it still drips
    sy: 0,
    sdrip: 0,
    smax: 0, // the most soap on any cell, the step before
    sc: 0, // how much of its talc each cell gains or loses this step, of 65536
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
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

// the vessel for the Dish knob: a round dish, a tray that fills the panel, or a ring channel
function vessel(s) {
  const v = s.k4;
  let hy, ro;
  if (v < 0) {
    hy = 1008 - tdiv(512 * -v, 256);
    ro = 160 + tdiv(336 * -v, 256);
  } else {
    hy = 1008;
    ro = 160;
  }
  const ti = v > 40 ? tdiv((v - 40) * 256, 216) : 0;
  const ix = tdiv(272 * ti, 256), iy = tdiv(784 * ti, 256);
  if (ti > 0) ro = 160 + tdiv(336 * ti, 256);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const px = (2 * i + 1) * 16, py = (2 * j + 1) * 16;
      let d = sdBox(px, py, 496, hy, ro);
      if (ti > 0) {
        const e = -sdBox(px, py, ix, iy, ix);
        if (e > d) d = e;
      }
      s.SD[j * GW + i] = d;
    }
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const p = j * GW + i;
      s.NM[p] = s.SD[p] >= 0 ? 0 : (i > 0 && s.SD[p - 1] < 0 ? 1 : 0) | (i < GW - 1 && s.SD[p + 1] < 0 ? 2 : 0) |
        (j > 0 && s.SD[p - GW] < 0 ? 4 : 0) | (j < GH - 1 && s.SD[p + GW] < 0 ? 8 : 0);
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const sd = (3 * (3 * s.SD[YA[y] + XA[x]] + s.SD[YA[y] + XB[x]]) + 3 * s.SD[YB[y] + XA[x]] + s.SD[YB[y] + XB[x]]) >> 4;
      s.M[y * W + x] = sd >= 16 ? 2 : sd > -16 ? 1 : 0;
    }
  for (let p = 0; p < GN; p++)
    if (s.SD[p] >= 0) {
      s.C[p] = 0;
      s.S[p] = 0;
      s.P[p] = 0;
    }
  s.sdk = v;
  // a boat the new wall has left outside is put back on the water
  if (s.init) for (let b = 0; b < NB; b++) if (sdAt(s, s.X[b], s.Y[b]) > -48) launch(s, b);
}

// how far inside the vessel a point is, from its nearest cell, Q4 LEDs
function sdAt(s, x, y) {
  let i = x >> 9, j = y >> 9;
  i = i < 0 ? 0 : i > GW - 1 ? GW - 1 : i;
  j = j < 0 ? 0 : j > GH - 1 ? GH - 1 : j;
  return s.SD[j * GW + i];
}
// the camphor a boat feels at a point; past the wall the water pulls no harder than spent water
function cAt(s, x, y) {
  let i = x >> 9, j = y >> 9;
  i = i < 0 ? 0 : i > GW - 1 ? GW - 1 : i;
  j = j < 0 ? 0 : j > GH - 1 ? GH - 1 : j;
  const p = j * GW + i;
  return s.SD[p] < 0 ? s.C[p] : CMAX;
}

// a boat put on the water somewhere inside the vessel
function launch(s, b) {
  for (let t = 0; t < 40; t++) {
    const x = (4 + rndi(s, 57)) << 8, y = (4 + rndi(s, 121)) << 8;
    s.X[b] = x;
    s.Y[b] = y;
    if (sdAt(s, x, y) < -64) break;
  }
  s.HD[b] = rndi(s, 4096) << 8;
  s.HW[b] = 0;
  s.V[b] = 0;
  s.LD[b] = 160 + rndi(s, 97);
}

function boats(s) {
  const q0 = at3(QA, s.k1);
  for (let b = 0; b < s.nb; b++) {
    const h = s.HD[b] >> 8, dx = COS(h), dy = SIN[h];
    const x = s.X[b], y = s.Y[b];
    // the camphor at the stern, at the bow and either side of it
    const cs = cAt(s, x - ((dx * 640) >> 14), y - ((dy * 640) >> 14));
    const cb = cAt(s, x + ((dx * 896) >> 14), y + ((dy * 896) >> 14));
    const ax = x + ((dx * 640) >> 14), ay = y + ((dy * 640) >> 14);
    const cl = cAt(s, ax + ((dy * 640) >> 14), ay - ((dx * 640) >> 14));
    const cr = cAt(s, ax - ((dy * 640) >> 14), ay + ((dx * 640) >> 14));
    // the push: the surface pulls harder on the bow than on the stern, and
    // camphor lowers the pull less the more of it there is already, so a boat
    // in a lane that is spent gets little out of its own piece
    let f = tdiv(cs << 10, cs + 1024) - tdiv(cb << 10, cb + 1024);
    if (f < 0) f = 0;
    const sp = s.S[(y >> 9 < 0 ? 0 : y >> 9 > GH - 1 ? GH - 1 : y >> 9) * GW + (x >> 9 < 0 ? 0 : x >> 9 > GW - 1 ? GW - 1 : x >> 9)];
    const so = sp > 2048 ? 0 : 2048 - sp;
    f = (f * so) >> 11;
    let v = s.V[b] - ((s.V[b] + 15) >> 4) + (f >> 6);
    if (v > 90) v = 90;
    s.V[b] = v;
    // turn away from the side with more camphor, wander a little
    let hw = s.HW[b] + (((cl - cr) * 3) >> 2) + rndi(s, 801) - 400;
    hw -= hw >> 3;
    // and away from the wall ahead
    const lx = x + ((dx * 1792) >> 14), ly = y + ((dy * 1792) >> 14);
    const sa = sdAt(s, lx, ly);
    if (sa > -80) {
      let i = lx >> 9, j = ly >> 9;
      i = i < 1 ? 1 : i > GW - 2 ? GW - 2 : i;
      j = j < 1 ? 1 : j > GH - 2 ? GH - 2 : j;
      const nx = s.SD[j * GW + i + 1] - s.SD[j * GW + i - 1], ny = s.SD[(j + 1) * GW + i] - s.SD[(j - 1) * GW + i];
      const cr2 = dy * nx - dx * ny;
      const k = (sa + 80) * 40;
      hw += cr2 > 0 ? k : -k;
    }
    if (hw > 9000) hw = 9000;
    if (hw < -9000) hw = -9000;
    s.HW[b] = hw;
    s.HD[b] = (s.HD[b] + hw) & 1048575;
    let nx = x + ((dx * v) >> 14), ny = y + ((dy * v) >> 14);
    // a boat that touches the wall is pushed back in and loses its way
    const s0 = sdAt(s, nx, ny);
    if (s0 > -24) {
      let i = nx >> 9, j = ny >> 9;
      i = i < 1 ? 1 : i > GW - 2 ? GW - 2 : i;
      j = j < 1 ? 1 : j > GH - 2 ? GH - 2 : j;
      const gx = s.SD[j * GW + i + 1] - s.SD[j * GW + i - 1], gy = s.SD[(j + 1) * GW + i] - s.SD[(j - 1) * GW + i];
      const gl = isqrt(gx * gx + gy * gy) + 1;
      nx -= tdiv(gx * 96, gl);
      ny -= tdiv(gy * 96, gl);
      s.V[b] = (v * 3) >> 2;
    }
    s.X[b] = nx < 256 ? 256 : nx > (W - 1) << 8 ? (W - 1) << 8 : nx;
    s.Y[b] = ny < 256 ? 256 : ny > (H - 1) << 8 ? (H - 1) << 8 : ny;
    // camphor off the stern
    const ex = s.X[b] - ((dx * 640) >> 14), ey = s.Y[b] - ((dy * 640) >> 14);
    let i = ex >> 9, j = ey >> 9;
    i = i < 0 ? 0 : i > GW - 1 ? GW - 1 : i;
    j = j < 0 ? 0 : j > GH - 1 ? GH - 1 : j;
    const p = j * GW + i;
    if (s.SD[p] < 0) {
      const c = s.C[p] + ((q0 * (64 + s.LD[b])) >> 8);
      s.C[p] = c > CMAX ? CMAX : c;
    }
    // the camphor wears down; a spent boat gets a fresh piece now and then
    if ((s.tk & 31) === b) {
      if (s.LD[b] > 24) s.LD[b]--;
      if (s.LD[b] < 70 && rndi(s, 64) === 0) s.LD[b] = 256;
    }
  }
  // boats that meet push each other apart
  for (let a = 0; a < s.nb; a++)
    for (let b = a + 1; b < s.nb; b++) {
      const ddx = s.X[b] - s.X[a], ddy = s.Y[b] - s.Y[a];
      if (ddx > 1536 || ddx < -1536 || ddy > 1536 || ddy < -1536) continue;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 >= 1536 * 1536) continue;
      const d = isqrt(d2) + 1, o = (1536 - d) >> 1;
      const px = tdiv(ddx * o, d), py = tdiv(ddy * o, d);
      s.X[a] -= px;
      s.Y[a] -= py;
      s.X[b] += px;
      s.Y[b] += py;
      s.V[a] = (s.V[a] * 3) >> 2;
      s.V[b] = (s.V[b] * 3) >> 2;
    }
}

// one step of the surface: camphor and soap spread and go, talc runs and fills in
function field(s) {
  const C = s.C, S = s.S, P = s.P, T = s.T, SD = s.SD, NM = s.NM;
  const ev = at3(EVA, s.k3), mo = at3(MOA, s.k3), hl = at3(HLA, s.k3), p0 = at3(P0A, s.k3);
  // camphor
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const p = j * GW + i;
      if (SD[p] >= 0) {
        T[p] = 0;
        continue;
      }
      const c = C[p], m = NM[p];
      const l = (m & 1 ? C[p - 1] : c) + (m & 2 ? C[p + 1] : c) + (m & 4 ? C[p - GW] : c) + (m & 8 ? C[p + GW] : c) - 4 * c;
      const n = c + ((l * 14) >> 8) - ((c * ev) >> 12) - (c > 0 ? 1 : 0);
      T[p] = n < 0 ? 0 : n;
    }
  C.set(T);
  // soap, while there is any
  if (s.smax > 0 || s.sdrip > 0) {
    if (s.sdrip > 0) {
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const p = (s.sy + dj) * GW + s.sx + di;
          if (SD[p] < 0) S[p] = SMAX;
        }
      s.sdrip--;
    }
    let mx = 0;
    for (let j = 0; j < GH; j++)
      for (let i = 0; i < GW; i++) {
        const p = j * GW + i;
        if (SD[p] >= 0) {
          T[p] = 0;
          continue;
        }
        const c = S[p], m = NM[p];
        const l = (m & 1 ? S[p - 1] : c) + (m & 2 ? S[p + 1] : c) + (m & 4 ? S[p - GW] : c) + (m & 8 ? S[p + GW] : c) - 4 * c;
        let n = c + ((l * 60) >> 8) - (c >> 9) - (c > 0 ? 1 : 0);
        n = n < 0 ? 0 : n;
        T[p] = n;
        if (n > mx) mx = n;
      }
    S.set(T);
    s.smax = mx;
  }
  // the camphor and soap together, for the talc
  const G = s.B;
  if (s.smax > 0) for (let p = 0; p < GN; p++) G[p] = C[p] + S[p];
  else G.set(C);
  // the talc runs down the slope of camphor and soap
  T.fill(0);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const p = j * GW + i;
      const pv = P[p];
      if (pv === 0 || SD[p] >= 0) {
        T[p] += pv;
        continue;
      }
      const g = G[p], m = NM[p];
      const gl = m & 1 ? G[p - 1] : g;
      const gr = m & 2 ? G[p + 1] : g;
      const gu = m & 4 ? G[p - GW] : g;
      const gd = m & 8 ? G[p + GW] : g;
      const fx = ((gl - gr) * mo) >> 12, fy = ((gu - gd) * mo) >> 12;
      // what leaves, of 256, toward the cells with less camphor and soap; at most two fifths each way
      let ax = iabs(fx), ay = iabs(fy);
      if (ax > 100) ax = 100;
      if (ay > 100) ay = 100;
      if (ax > 0 && !(m & (fx > 0 ? 2 : 1))) ax = 0;
      if (ay > 0 && !(m & (fy > 0 ? 8 : 4))) ay = 0;
      const ox = (pv * ax) >> 8, oy = (pv * ay) >> 8;
      T[p] += pv - ox - oy;
      if (ox) T[fx > 0 ? p + 1 : p - 1] += ox;
      if (oy) T[fy > 0 ? p + GW : p - GW] += oy;
    }
  // the cells pass talc between them where the surface is clean, the more the more talc there is
  // on either side, so a wake fills in from its banks with an edge instead of greying all over;
  // a cell's talc is settled once it has traded with the cells right and below, and the dusting
  // keeps its amount: what the steps gain or lose to rounding, or the Talc knob asks for, is made up
  // by a share of each cell's own talc, so a bare wake stays bare
  const ip = tdiv(65536, p0);
  let tot = 0, wn = 0;
  for (let p = 0; p < GN; p++) {
    if (SD[p] >= 0) {
      P[p] = 0;
      continue;
    }
    const g = G[p], mm = NM[p];
    if (mm & 2) {
      const m = g > G[p + 1] ? g : G[p + 1];
      if (m < 1024) {
        let fc = ((T[p] + T[p + 1]) * ip) >> 9;
        if (fc > 768) fc = 768;
        const f = ((((T[p] - T[p + 1]) * ((hl * (1024 - m)) >> 10)) >> 6) * fc + 8192) >> 14;
        T[p] -= f;
        T[p + 1] += f;
      }
    }
    if (mm & 8) {
      const m = g > G[p + GW] ? g : G[p + GW];
      if (m < 1024) {
        let fc = ((T[p] + T[p + GW]) * ip) >> 9;
        if (fc > 768) fc = 768;
        const f = ((((T[p] - T[p + GW]) * ((hl * (1024 - m)) >> 10)) >> 6) * fc + 8192) >> 14;
        T[p] -= f;
        T[p + GW] += f;
      }
    }
    const v = T[p] + ((T[p] * s.sc + 32768) >> 16);
    P[p] = v;
    tot += v;
    wn++;
  }
  const want = p0 * wn, e = want - tot;
  const d = tdiv(e * 64, (want >> 10) + 1);
  s.sc = d > 128 ? 128 : d < -128 ? -128 : d;
  // how bright each cell's talc shows, lit from the upper left
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const p = j * GW + i;
      const a = i > 0 && j > 0 ? P[p - GW - 1] : P[p];
      const c = i < GW - 1 && j < GH - 1 ? P[p + GW + 1] : P[p];
      let e = ((a - c) * 3) >> 3;
      if (e > 90) e = 90;
      if (e < -90) e = -90;
      const v = P[p] + e;
      s.B[p] = v < 0 ? 0 : v > 4095 ? 4095 : v;
    }
}

function tick(s) {
  boats(s);
  if ((s.tk & 1) === 0) {
    // now and then a drop of soap touches the water
    if (--s.soap <= 0) {
      s.soap = 2100 + rndi(s, 2700);
      for (let t = 0; t < 20; t++) {
        const i = 3 + rndi(s, GW - 6), j = 4 + rndi(s, GH - 8);
        if (s.SD[j * GW + i] < -96) {
          s.sx = i;
          s.sy = j;
          s.sdrip = 45;
          break;
        }
      }
    }
    field(s);
  }
  s.tk++;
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
  const nb = NBT[(s.k2 + 128) >> 8];
  if (s.k4 !== s.sdk) vessel(s);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    const p0 = at3(P0A, s.k3);
    for (let p = 0; p < GN; p++) s.P[p] = s.SD[p] < 0 ? p0 : 0;
    s.sc = 0;
    for (let b = 0; b < NB; b++) launch(s, b);
    s.nb = nb;
    s.soap = 1200 + rndi(s, 1200);
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (nb !== s.nb) {
    for (let b = s.nb; b < nb; b++) launch(s, b);
    s.nb = nb;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// what a LED shows under the boats: talc on the water, the vessel's rim or the table, as 0xRRGGBB
function ground(s, x, y) {
  const p = y * W + x, m = s.M[p];
  if (m === 0) {
    const B = s.B, ra = YA[y], rb = YB[y], a = XA[x], b = XB[x];
    const v = (3 * (3 * B[ra + a] + B[ra + b]) + 3 * B[rb + a] + B[rb + b]) >> 4;
    let d = ((v * s.GF[GR[p]]) >> 8) - s.off;
    d = d < 0 ? 0 : d > 255 ? 255 : d;
    return TP[d];
  }
  // the vessel's rim catches the lamp; the table is darker away from it
  if (m === 1) {
    const t = 130 - ((x + y) >> 1);
    return (t << 16) | ((t + 4) << 8) | (t + 10);
  }
  const t = 14 - ((x + y) >> 4);
  return ((t + 4) << 16) | ((t + 2) << 8) | t;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const GF = s.GF;
  // the talc a LED shows for each grain value: the cell's talc over an even dusting, more or less
  // by the grain, less what it takes to show at all
  const inv = tdiv(65536, at3(P0A, s.k3)), gc = at3(GCA, s.k3);
  s.off = at3(OFA, s.k3);
  for (let g = 0; g < 256; g++) GF[g] = (inv * (256 + (((g - 128) * gc) >> 7))) >> 8;
  // the same sums ground() makes, a row of cells at a time: each cell's two rows weighed first
  const B = s.B, M = s.M, R = s.R, off = s.off;
  for (let y = 0; y < H; y++) {
    const ra = YA[y], rb = YB[y];
    for (let i = 0; i < GW; i++) R[i] = 3 * B[ra + i] + B[rb + i];
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let c;
      if (M[p] === 0) {
        let d = ((((3 * R[XA[x]] + R[XB[x]]) >> 4) * GF[GR[p]]) >> 8) - off;
        d = d < 0 ? 0 : d > 255 ? 255 : d;
        c = TP[d];
      } else c = ground(s, x, y);
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
  // the boats, an egg-shaped hull with a white piece of camphor at the stern, its edge blended
  for (let b = 0; b < s.nb; b++) {
    const h = s.HD[b] >> 8, dx = COS(h) >> 6, dy = SIN[h] >> 6;
    const cx = s.X[b], cy = s.Y[b];
    const c0 = (b % 8) * 3;
    let x0 = (cx >> 8) - 4, x1 = (cx >> 8) + 4, y0 = (cy >> 8) - 4, y1 = (cy >> 8) + 4;
    x0 = x0 < 0 ? 0 : x0;
    y0 = y0 < 0 ? 0 : y0;
    x1 = x1 > W - 1 ? W - 1 : x1;
    y1 = y1 > H - 1 ? H - 1 : y1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const rx = (x << 8) + 128 - cx, ry = (y << 8) + 128 - cy;
        const u = (rx * dx + ry * dy) >> 8, w = (ry * dx - rx * dy) >> 8;
        // (u/a)^2 + (w/b)^2, Q16: a is 3.3 LEDs to the bow and 2.7 to the stern, b is 1.65
        const ua = u > 0 ? (u * 78) >> 8 : (u * 95) >> 8, wb = (w * 155) >> 8;
        const e = ua * ua + wb * wb;
        if (e >= 81920) continue;
        const al = e <= 49152 ? 256 : (81920 - e) >> 7;
        let r = BC[c0], g = BC[c0 + 1], bl = BC[c0 + 2];
        const du = u + 400;
        if (du * du + w * w < 300 * 300) {
          r = 250;
          g = 248;
          bl = 240;
        } else {
          // lit from the upper left: the side away from it in shade
          const lw = (w * (dx + dy) + u * (dy - dx)) >> 8;
          const sh = 232 - (lw >> 3);
          const k = sh < 150 ? 150 : sh > 300 ? 300 : sh;
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          bl = (bl * k) >> 8;
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          bl = bl > 255 ? 255 : bl;
        }
        const c = ground(s, x, y), c1 = c >> 16, c2 = (c >> 8) & 255, c3 = c & 255;
        display.setPixel(x, y, c1 + (((r - c1) * al) >> 8), c2 + (((g - c2) * al) >> 8), c3 + (((bl - c3) * al) >> 8));
      }
  }
}
