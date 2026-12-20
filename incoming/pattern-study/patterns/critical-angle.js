// ===== Patternflow pattern =====
// Title:   Critical Angle
// Family:  lightguide
// Idea:    Lamps shine into the edges of a tall pane of glass and their light stays trapped inside it until it meets water, so a pumped wall of water running down from spouts at the top glows wherever it touches the glass while the dry glass stays dark, and each lamp's light is spent on the first water it meets, so the rivulets nearest a lamp burn in its colour and shadow the ones behind them, until the pump stops, the streams drain away and leave chains of beads that the unspent light finds all at once.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: frustrated total internal reflection in edge-lit glass; original, pattern round 624
// Round:   624
// ===============================
// @matrix 64x128
// @knobs Wetting=-1..1, Spouts=0..4, Pump=-1..1, Clarity=-1..1
//
// Knob 1: Wetting. How clean the glass is. At -1 it is greasy and the water runs down it as beads
// on a thread; in the middle each spout feeds a rivulet that meanders, joins its neighbours and
// splits round dirty spots; at 1 the glass is clean and the water spreads into one sheet with dry
// islands in it.
// Knob 2: Spouts. How many spouts the header pipe at the top has: one at 0, five in the middle,
// twelve at 4. The pump's water is shared between them.
// Knob 3: Pump. How hard the pump works. At -1 it trickles and stops every ten seconds or so; in the
// middle it runs steadily, sends roll waves down the streams and stops once a minute or two; at 1 it
// floods, the roll waves come thick and it hardly ever stops.
// Knob 4: Clarity. What the pane is made of. At -1 it is thick green float glass that drinks the
// light within a hand's width of each lamp and glows with it; at 1 it is low-iron glass and the
// light crosses the whole pane, unseen until it meets water.
//
// A tall pane of glass stands in the dark with a lamp along each side and one along the bottom:
// amber on the left, teal on the right, violet below. Their light enters the glass at its edges
// and runs inside it from face to face, past the critical angle, so none of it gets out, except
// where water touches the glass. There the water takes the light and gives it to the room, most
// of all where its face is curved: at the edges of a rivulet, all across a thin one, round a dry
// island and on a bead. Light taken by one rivulet is gone for the ones behind it, so the left
// side of the wall burns amber, the right side teal, the bottom violet, and the water between
// them shows only what is left. The faint glow of the glass itself shows the beams and the
// shadows the water casts in them.
//
// A pump lifts the water to a pipe at the top that lets it out through spouts. Each stream finds
// its way down through the glass's faint unevenness and any grease on it; heavy streams run
// straighter, light ones wander. Streams that touch join and stay joined, and a broad stream that
// runs onto a greasy spot splits round it and closes again below. The pump does not push evenly:
// roll waves, thicker bands of water, run down the streams faster than the eye follows and grow
// as they go. Once in a while the pump stops: the streams thin from the top and drain away, and
// the last of each leaves beads behind on the glass, which the light, no longer spent on the
// streams, finds all at once. Then the pump starts again and a wet front runs down the old tracks
// and gathers up the beads.
//
// Everything is integer and runs at 60 ticks a second. Every tick the streams' paths are swept
// down the pane from the spouts, each row keeping most of where it ran the tick before, so a
// change at the top runs down the pane in a few seconds; the water that fills them arrives at a
// row as many ticks after it left its spout as the row is far down, so roll waves, stops and the
// wet front fall at 60 rows a second. Light is scanned in from each lamp along every row and
// column, losing to the water what the water gives out. The device twin, critical-angle.h, draws
// the same frames; the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 600; // ticks the pump has run before the panel opens: ten seconds
const NS = 20; // streams in a row at most
const MS = 12; // spouts at most
const NB = 120; // beads at most
const NG = 10; // greasy spots on the glass
const QMIN = 6; // the least flow that wets the glass
const HYS = 180; // how much of where a row ran last tick it keeps, Q8

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
// the highest set bit of a mask
const top = (m) => 31 - Math.clz32(m);
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}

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

// a hash of two lattice points and a salt, -127..127
function hsh(i, j, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 255) - 127;
}

// the knobs' anchors at -1, 0 and 1
const SPA = [1, 3, 5, 8, 12]; // spouts
const WKA = [20, 70, 260]; // a stream's width to the root of its flow, Q8 LED
const QTA = [300, 1400, 4000]; // the pump's flow
const RWA = [10, 64, 150]; // how thick a roll wave is, Q8 of the flow
const RUA = [600, 4200, 12000], RVA = [400, 2400, 4000]; // ticks the pump runs between stops, and how much more at most
const PLA = [256, 0, 0]; // how far a stream beads, Q8
const ABR = [250, 60, 10], ABG = [90, 25, 5], ABB = [200, 50, 8]; // what the glass drinks of the light a LED, Q12
const SCA = [260, 120, 40]; // what it scatters, Q12
// the lamps: left, right and bottom
const LR = [255, 20, 150], LG = [120, 190, 40], LB = [20, 230, 255];

function newState() {
  const RS = 2 * H * NS;
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    cur: 0, // which of the two sweeps is the latest
    nsp: 0,
    SPX: new Int32Array(MS), SPV: new Int32Array(MS), // each spout's place, Q8 LED, and the sway of its jet
    SPF: new Int32Array(MS), SPT: new Int32Array(MS), // its share of the pump, Q8, and the share it moves to
    QN: new Int32Array(MS), // the flow it gives while the pump runs steady
    QH: new Int16Array(MS * H), // the flow it gave over the last 128 ticks
    RN: new Int32Array(2 * H), // streams in each row of each sweep
    X: new Int16Array(RS), V: new Int16Array(RS), // a stream's middle, Q8 LED, and its slope, Q8 LED a row
    WD: new Int16Array(RS), // its width when the pump runs steady, Q8 LED
    K: new Int16Array(RS), // the spouts that feed it
    S: new Int16Array(RS), // its share of their flow, Q8
    US: new Uint8Array(NS),
    FX: new Int16Array(N), // the glass's pull sideways
    M: new Uint8Array(N), // the film the water leaves
    GX: new Int32Array(NG), GY: new Int32Array(NG), GR: new Int32Array(NG), GL: new Int32Array(NG), // greasy spots, Q8 LED, and the ticks they last
    GM: new Uint16Array(H), // the spots that reach each row
    nb: 0,
    BX: new Int32Array(NB), BY: new Int32Array(NB), BR: new Int32Array(NB), BT: new Int32Array(NB), // beads, Q8 LED, and when they were left
    pon: 1, pt: 0, qf: 0, rst: 0, // the pump: running, ticks to its next change, its flow, when it last started
    rpt: 0, rper: 40, // the roll waves' clock
    l1: 0, l2: 0, l3: 0, d1: 0, d2: 0, // the lamps' and the draught's slow clocks
    C: new Uint16Array(N), // how much of each LED the water covers, of 256
    T: new Uint16Array(N), // how much of the light it takes gets out
    D: new Uint8Array(N), // how far it is from dry glass, thirds of a LED
    E: new Uint16Array(N * 3), // the frame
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

// the glass's unevenness at a point: noise on lattices 12 and 5 LEDs apart
function uneven(seed, x, y) {
  let u = 0;
  for (let o = 0; o < 2; o++) {
    const c = o === 0 ? 12 : 5;
    const gx = tdiv(x * 256, c), gy = tdiv(y * 256, c);
    const ix = gx >> 8, iy = gy >> 8, fx = gx & 255, fy = gy & 255;
    const sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
    const a = hsh(ix, iy, seed + o), b = hsh(ix + 1, iy, seed + o);
    const cc = hsh(ix, iy + 1, seed + o), d = hsh(ix + 1, iy + 1, seed + o);
    const t = a + (((b - a) * sx) >> 8), bt = cc + (((d - cc) * sx) >> 8);
    u += (o === 0 ? 3 : 1) * (t + (((bt - t) * sy) >> 8));
  }
  return u;
}
function glass(s) {
  const seed = rndi(s, 65536);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) s.FX[y * W + x] = (uneven(seed, x, y) - uneven(seed, x + 2, y)) >> 3;
}

// a greasy spot somewhere on the glass, for a while
function spot(s, k, first) {
  s.GX[k] = (4 + rndi(s, 56)) << 8;
  s.GY[k] = (14 + rndi(s, 104)) << 8;
  s.GR[k] = 448 + rndi(s, 640);
  s.GL[k] = first ? rndi(s, 3600) : 1200 + rndi(s, 2400);
}
function spotRows(s) {
  s.GM.fill(0);
  for (let k = 0; k < NG; k++) {
    const y0 = (s.GY[k] - s.GR[k]) >> 8, y1 = (s.GY[k] + s.GR[k]) >> 8;
    for (let y = y0; y <= y1; y++) if (y >= 0 && y < H) s.GM[y] |= 1 << k;
  }
}

// the spouts along the pipe, evenly spaced and each a little off
function spouts(s) {
  const n = SPA[(s.k2 + 128) >> 8];
  const g = tdiv(16384, n);
  s.nsp = n;
  for (let i = 0; i < MS; i++) {
    s.SPX[i] = i < n ? g * i + (g >> 1) + tdiv((rndi(s, 256) - 128) * g, 1024) : 0;
    s.SPF[i] = i < n ? 192 + rndi(s, 128) : 0;
    s.SPT[i] = s.SPF[i];
    s.SPV[i] = 0;
  }
}

// a stream's width for its flow
const weq = (s, q) => (at3(WKA, s.k1) * isqrt((q > 1 ? q : 1) << 8)) >> 4;
// the steady flow of the spouts in a mask
function qsum(s, k) {
  let q = 0;
  while (k) {
    const i = top(k);
    k &= ~(1 << i);
    q += s.QN[i];
  }
  return q;
}
// the flow from the spouts in a mask that reaches row y at tick t
function qat(s, k, y, t) {
  let q = 0;
  const h = (t - y) & (H - 1);
  while (k) {
    const i = top(k);
    k &= ~(1 << i);
    q += s.QH[i * H + h];
  }
  return q;
}

function mv(s, d, e) {
  s.X[d] = s.X[e];
  s.V[d] = s.V[e];
  s.WD[d] = s.WD[e];
  s.K[d] = s.K[e];
  s.S[d] = s.S[e];
}

// keep a row's streams in order and join those that touch, unless a spot stands between them
function join(s, b, n, y) {
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0 && s.X[b + j] < s.X[b + j - 1]; j--) {
      const a = b + j, c = a - 1;
      let t = s.X[a];
      s.X[a] = s.X[c];
      s.X[c] = t;
      t = s.V[a];
      s.V[a] = s.V[c];
      s.V[c] = t;
      t = s.WD[a];
      s.WD[a] = s.WD[c];
      s.WD[c] = t;
      t = s.K[a];
      s.K[a] = s.K[c];
      s.K[c] = t;
      t = s.S[a];
      s.S[a] = s.S[c];
      s.S[c] = t;
    }
  }
  let i = 0;
  while (i < n - 1) {
    const a = b + i, c = a + 1;
    let apart = 0;
    let m = s.GM[y];
    while (m) {
      const k = top(m);
      m &= ~(1 << k);
      if (s.GX[k] > s.X[a] && s.GX[k] < s.X[c]) apart = 1;
    }
    if (!apart && s.X[c] - s.X[a] < (s.WD[a] + s.WD[c]) >> 1) {
      const qa = (qsum(s, s.K[a]) * s.S[a]) >> 8, qc = (qsum(s, s.K[c]) * s.S[c]) >> 8;
      const q = qa + qc > 1 ? qa + qc : 1;
      const la = s.X[a] - (s.WD[a] >> 1), lc = s.X[c] - (s.WD[c] >> 1);
      const ra = s.X[a] + (s.WD[a] >> 1), rc = s.X[c] + (s.WD[c] >> 1);
      const l = la < lc ? la : lc, r = ra > rc ? ra : rc;
      s.X[a] = (l + r) >> 1;
      s.V[a] = tdiv(s.V[a] * qa + s.V[c] * qc, q);
      s.WD[a] = r - l < 16384 ? r - l : 16384;
      s.K[a] |= s.K[c];
      const qs = qsum(s, s.K[a]);
      const sc = qs > 0 ? tdiv(q * 256, qs) : 256;
      s.S[a] = sc > 256 ? 256 : sc;
      for (let k = i + 1; k < n - 1; k++) mv(s, b + k, b + k + 1);
      n--;
    } else i++;
  }
  return n;
}

function tick(s) {
  s.tc++;
  // the pump: runs, stops, and starts again with a surge
  s.pt--;
  if (s.pt <= 0) {
    s.pon = 1 - s.pon;
    if (s.pon) {
      s.pt = at3(RUA, s.k3) + rndi(s, at3(RVA, s.k3));
      s.rst = s.tc;
    } else s.pt = 300 + rndi(s, 200);
  }
  const qt = at3(QTA, s.k3);
  let tgt = s.pon ? qt : 0;
  if (s.pon && s.tc - s.rst < 120) tgt = qt + ((qt * (120 - (s.tc - s.rst))) >> 7);
  s.qf += (tgt - s.qf) >> 4;
  if (!s.pon && s.qf < 8) s.qf = 0;
  // roll waves: a pulse every half to one second
  s.rpt++;
  if (s.rpt >= s.rper) {
    s.rpt = 0;
    s.rper = 28 + rndi(s, 30);
  }
  const rw = s.rpt < 5 ? s.rpt * 51 : s.rpt < 26 ? 256 - (s.rpt - 5) * 12 : 0;
  const rwk = at3(RWA, s.k3);
  // the spouts: their shares wander and their jets sway
  const t0 = s.tc & (H - 1);
  for (let i = 0; i < MS; i++) {
    if (i >= s.nsp) {
      s.QN[i] = 0;
      s.QH[i * H + t0] = 0;
      continue;
    }
    if (rndi(s, 400) === 0) s.SPT[i] = 128 + rndi(s, 256);
    s.SPF[i] += (s.SPT[i] - s.SPF[i]) >> 6;
    s.SPV[i] += rndi(s, 9) - 4;
    s.SPV[i] -= s.SPV[i] >> 5;
    s.QN[i] = tdiv(qt * s.SPF[i], s.nsp * 256);
    const q = tdiv(s.qf * s.SPF[i], s.nsp * 256);
    s.QH[i * H + t0] = q + ((q * rw * rwk) >> 16);
  }
  s.l1 = (s.l1 + 3) & 1048575; // the lamps breathe: once in 97 s
  s.l2 = (s.l2 + 5) & 1048575; // 58 s
  s.l3 = (s.l3 + 4) & 1048575; // 73 s
  s.d1 = (s.d1 + 7) & 1048575; // a draught leans on the wall: once in 42 s
  s.d2 = (s.d2 + 11) & 1048575; // and ripples up it
  // greasy spots come and go
  let moved = 0;
  for (let k = 0; k < NG; k++) {
    s.GL[k]--;
    if (s.GL[k] <= 0) {
      spot(s, k, 0);
      moved = 1;
    }
  }
  if (moved) spotRows(s);
  // the paths, swept from the spouts down, each row keeping most of where it ran last tick
  const A = s.cur, B = 1 - s.cur;
  s.cur = B;
  let n = 0;
  const b0 = B * H * NS;
  for (let i = 0; i < s.nsp; i++) {
    s.X[b0 + n] = s.SPX[i];
    s.V[b0 + n] = s.SPV[i];
    s.WD[b0 + n] = weq(s, s.QN[i]);
    s.K[b0 + n] = 1 << i;
    s.S[b0 + n] = 256;
    n++;
  }
  s.RN[B * H] = join(s, b0, n, 0);
  const dr = (SIN[(s.d1 >> 8) & 4095] * 30) >> 14;
  for (let y = 1; y < H; y++) {
    const bp = (B * H + y - 1) * NS, bc = (B * H + y) * NS, bo = (A * H + y) * NS;
    let pn = s.RN[B * H + y - 1];
    const on = s.RN[A * H + y];
    s.US.fill(0);
    const dy = dr + ((SIN[(y * 24 - (s.d2 >> 6)) & 4095] * 20) >> 14);
    for (let i = 0; i < pn; i++) {
      const a = bc + i;
      mv(s, a, bp + i);
      let x = s.X[a], v = s.V[a], w = s.WD[a];
      const q = (qsum(s, s.K[a]) * s.S[a]) >> 8;
      const cx = x >> 8;
      const ci = y * W + (cx < 0 ? 0 : cx > 63 ? 63 : cx);
      // the glass, the draught, and the film the stream left before
      let f = s.FX[ci] + dy;
      const ml = cx - 2 >= 0 ? s.M[ci - 2] : 0, mr = cx + 2 < W ? s.M[ci + 2] : 0;
      f += (mr - ml) >> 2;
      // a greasy spot pushes water off it, by how far the water lies over it
      let sm = s.GM[y];
      while (sm) {
        const k = top(sm);
        sm &= ~(1 << k);
        const dyy = (y << 8) + 128 - s.GY[k], r = s.GR[k];
        const hc = isqrt(r * r - dyy * dyy > 0 ? r * r - dyy * dyy : 0);
        const gx = s.GX[k];
        const ov = x < gx ? x + (w >> 1) - (gx - hc) : gx + hc - (x - (w >> 1));
        if (ov > 0) f += x < gx ? -(ov >> 4) : ov >> 4;
      }
      // and the frame's gasket
      const el = x - (w >> 1), er = 16384 - x - (w >> 1);
      if (el < 768) f += (768 - el) >> 5;
      if (er < 768) f -= (768 - er) >> 5;
      // a heavy stream turns less
      v += tdiv(f * 300 * 16, q + 300) >> 4;
      v -= v >> 3;
      v = v > 320 ? 320 : v < -320 ? -320 : v;
      x += v;
      // where this row ran last tick: the nearest stream from the same spouts, of about this width
      let best = -1, bd = 512;
      for (let j = 0; j < on; j++) {
        if (s.US[j] || (s.K[bo + j] & s.K[a]) === 0 || iabs(s.WD[bo + j] - w) > (w >> 2) + 256) continue;
        const d = iabs(s.X[bo + j] - x);
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      if (best >= 0) {
        s.US[best] = 1;
        x += ((s.X[bo + best] - x) * HYS) >> 8;
        v += ((s.V[bo + best] - v) * HYS) >> 8;
      }
      // the width spreads or draws in toward what its flow holds, a little a row
      let dw = (weq(s, q) - w) >> 3;
      dw = dw > 72 ? 72 : dw < -72 ? -72 : dw;
      w += dw;
      w = w < 160 ? 160 : w > 16384 ? 16384 : w;
      if (x - (w >> 1) < 0) {
        x = w >> 1;
        if (v < 0) v = 0;
      }
      if (x + (w >> 1) > 16384) {
        x = 16384 - (w >> 1);
        if (v > 0) v = 0;
      }
      s.X[a] = x;
      s.V[a] = v;
      s.WD[a] = w;
    }
    // a broad stream that runs square onto a spot splits round it
    let m = s.GM[y];
    while (m) {
      const k = top(m);
      m &= ~(1 << k);
      const gx = s.GX[k];
      for (let i = 0; i < pn && pn < NS; i++) {
        const a = bc + i;
        const x = s.X[a], w = s.WD[a];
        const l = x - (w >> 1), r = x + (w >> 1);
        if (gx - l < 512 || r - gx < 512) continue;
        const sl = tdiv(s.S[a] * (gx - l), w);
        for (let j = pn; j > i + 1; j--) mv(s, bc + j, bc + j - 1);
        pn++;
        mv(s, a + 1, a);
        s.X[a] = (l + gx) >> 1;
        s.WD[a] = gx - l;
        s.S[a] = sl > 1 ? sl : 1;
        s.V[a] -= 24;
        s.X[a + 1] = (gx + r) >> 1;
        s.WD[a + 1] = r - gx;
        s.S[a + 1] = s.S[a + 1] - sl > 1 ? s.S[a + 1] - sl : 1;
        s.V[a + 1] += 24;
        i++;
      }
    }
    s.RN[B * H + y] = join(s, bc, pn, y);
  }
  // beads dry up, or are taken up by water running over them
  for (let i = 0; i < s.nb; ) {
    let gone = 0;
    if ((s.tc + i) % 7 === 0) s.BR[i]--;
    if (s.BR[i] < 200) gone = 1;
    else if (s.tc - s.BT[i] > 40) {
      const y = s.BY[i] >> 8, bc = (B * H + y) * NS, rn = s.RN[B * H + y];
      for (let j = 0; j < rn; j++)
        if (iabs(s.X[bc + j] - s.BX[i]) < s.WD[bc + j] >> 1 && (qat(s, s.K[bc + j], y, s.tc) * s.S[bc + j]) >> 8 >= QMIN) {
          gone = 1;
          break;
        }
    }
    if (gone) {
      s.nb--;
      s.BX[i] = s.BX[s.nb];
      s.BY[i] = s.BY[s.nb];
      s.BR[i] = s.BR[s.nb];
      s.BT[i] = s.BT[s.nb];
    } else i++;
  }
  // the film the water leaves dries, and the last water past a row leaves beads
  if ((s.tc & 3) === 0) for (let i = 0; i < N; i++) s.M[i] -= (s.M[i] >> 5) + (s.M[i] > 0 ? 1 : 0);
  for (let y = 0; y < H; y++) {
    const bc = (B * H + y) * NS, rn = s.RN[B * H + y];
    for (let i = 0; i < rn; i++) {
      const a = bc + i, k = s.K[a];
      if ((qat(s, k, y, s.tc) * s.S[a]) >> 8 < QMIN) continue;
      const x = s.X[a], w = s.WD[a];
      let l = (x - (w >> 1) + 128) >> 8, r = (x + (w >> 1) - 128) >> 8;
      l = l < 0 ? 0 : l;
      r = r > 63 ? 63 : r;
      for (let c = l; c <= r; c++) s.M[y * W + c] = 255;
      if (y > 3 && y < H - 3 && (qat(s, k, y, s.tc + 1) * s.S[a]) >> 8 < QMIN && s.nb < NB && rndi(s, 4) === 0) {
        s.BX[s.nb] = x + (((rndi(s, 129) - 64) * w) >> 8);
        s.BY[s.nb] = (y << 8) + 128;
        s.BR[s.nb] = 300 + rndi(s, 140) + (w > 900 ? 60 : 0);
        s.BT[s.nb] = s.tc;
        s.nb++;
      }
    }
  }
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
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    glass(s);
    for (let k = 0; k < NG; k++) spot(s, k, 1);
    spotRows(s);
    spouts(s);
    s.pt = 2400 + rndi(s, 1200); // the first stop comes half a minute to a minute in
    s.qf = at3(QTA, s.k3);
    s.l1 = rndi(s, 4096) << 8;
    s.l2 = rndi(s, 4096) << 8;
    s.l3 = rndi(s, 4096) << 8;
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (SPA[(s.k2 + 128) >> 8] !== s.nsp) spouts(s);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// one lamp's light scanned in along n lines of len LEDs, losing to the water what it gives out
function scan(s, o0, step, len, lines, lstep, ii, cr, cg, cb, ar, ag, ab, sc) {
  const C = s.C, T = s.T, M = s.M, E = s.E;
  for (let li = 0; li < lines; li++) {
    let r = (ii * cr) >> 8, g = (ii * cg) >> 8, b = (ii * cb) >> 8;
    let o = o0 + li * lstep;
    for (let k = 0; k < len; k++, o += step) {
      const f = ((C[o] * T[o] * 421) >> 16) + ((M[o] * 61) >> 8);
      E[o * 3] += (r * (f + sc)) >> 16;
      E[o * 3 + 1] += (g * (f + sc)) >> 16;
      E[o * 3 + 2] += (b * (f + sc)) >> 16;
      r -= (r * (f + ar)) >> 12;
      g -= (g * (f + ag)) >> 12;
      b -= (b * (f + ab)) >> 12;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const C = s.C, T = s.T, D = s.D, E = s.E;
  C.fill(0);
  T.fill(0);
  E.fill(0);
  const pd = at3(PLA, s.k1);
  const B = s.cur;
  // the water on the glass, as wide as the flow reaching each row holds
  for (let y = 0; y < H; y++) {
    const bc = (B * H + y) * NS, rn = s.RN[B * H + y];
    for (let i = 0; i < rn; i++) {
      const a = bc + i, x = s.X[a], k = s.K[a];
      const qa = (qat(s, k, y, s.tc) * s.S[a]) >> 8;
      if (qa < QMIN) continue;
      const qn = (qsum(s, k) * s.S[a]) >> 8;
      let w = s.WD[a];
      if (qn > 0) w = (w * (192 + isqrt(tdiv(qa << 12, qn)))) >> 8;
      // a roll wave is a thicker band, and grows as it runs down
      const rb = 256 + tdiv((qa - qn > 0 ? qa - qn : 0) * y * 2, (qn > 0 ? qn : 1) + 1);
      if (pd > 0) {
        // on greasy glass the water runs as beads on a thread
        const ph = (y * 455 - s.tc * 20 + top(k) * 1300) & 4095;
        let pf = 256 - pd + ((pd * (SIN[ph] + 4096)) >> 13);
        pf = pf < 0 ? 0 : pf;
        w = (w * pf) >> 8;
      }
      if (w < 96) continue;
      const l = x - (w >> 1), r = x + (w >> 1);
      let c0 = l >> 8, c1 = (r - 1) >> 8;
      c0 = c0 < 0 ? 0 : c0;
      c1 = c1 > 63 ? 63 : c1;
      for (let c = c0; c <= c1; c++) {
        const lo = c << 8, hi = lo + 256;
        const cov = (r < hi ? r : hi) - (l > lo ? l : lo);
        if (cov <= 0) continue;
        const o = y * W + c;
        C[o] = C[o] + cov > 256 ? 256 : C[o] + cov;
        if (rb > T[o]) T[o] = rb;
      }
    }
  }
  // the beads
  for (let i = 0; i < s.nb; i++) {
    const bx = s.BX[i], by = s.BY[i], br = s.BR[i];
    const x0 = (bx - br) >> 8, x1 = (bx + br) >> 8, y0 = (by - br) >> 8, y1 = (by + br) >> 8;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x << 8) + 128 - bx, dy = (y << 8) + 128 - by;
        let cov = br + 128 - isqrt(dx * dx + dy * dy);
        if (cov <= 0) continue;
        cov = cov > 256 ? 256 : cov;
        const o = y * W + x;
        C[o] = C[o] + cov > 256 ? 256 : C[o] + cov;
        if (T[o] < 256) T[o] = 256;
      }
    }
  }
  // how far each wet LED is from dry glass: the water's face curves near its edge, all the way round
  for (let o = 0; o < N; o++) D[o] = C[o] >= 256 ? 255 : (C[o] * 3) >> 8;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      let d = D[o];
      if (d < 3) continue;
      if (x > 0 && D[o - 1] + 3 < d) d = D[o - 1] + 3;
      if (y > 0) {
        if (D[o - W] + 3 < d) d = D[o - W] + 3;
        if (x > 0 && D[o - W - 1] + 4 < d) d = D[o - W - 1] + 4;
        if (x < W - 1 && D[o - W + 1] + 4 < d) d = D[o - W + 1] + 4;
      }
      D[o] = d;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const o = y * W + x;
      let d = D[o];
      if (d < 3) continue;
      if (x < W - 1 && D[o + 1] + 3 < d) d = D[o + 1] + 3;
      if (y < H - 1) {
        if (D[o + W] + 3 < d) d = D[o + W] + 3;
        if (x < W - 1 && D[o + W + 1] + 4 < d) d = D[o + W + 1] + 4;
        if (x > 0 && D[o + W - 1] + 4 < d) d = D[o + W - 1] + 4;
      }
      D[o] = d;
    }
  for (let o = 0; o < N; o++) {
    if (C[o] === 0) continue;
    const d = D[o];
    const cu = d <= 4 ? 448 : d < 13 ? 448 - (d - 4) * 35 : 128;
    T[o] = (cu * T[o]) >> 8;
  }
  // the lamps' light, in from the left, the right and the bottom
  const ar = at3(ABR, s.k4), ag = at3(ABG, s.k4), ab = at3(ABB, s.k4), sc = at3(SCA, s.k4);
  const iL = 20000 + ((SIN[(s.l1 >> 8) & 4095] * 5000) >> 14);
  const iR = 20000 + ((SIN[(s.l2 >> 8) & 4095] * 5000) >> 14);
  const iB = 20000 + ((SIN[(s.l3 >> 8) & 4095] * 5000) >> 14);
  scan(s, 0, 1, W, H, W, iL, LR[0], LG[0], LB[0], ar, ag, ab, sc);
  scan(s, W - 1, -1, W, H, W, iR, LR[1], LG[1], LB[1], ar, ag, ab, sc);
  scan(s, (H - 1) * W, -W, H, W, 1, iB, LR[2], LG[2], LB[2], ar, ag, ab, sc);
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    const r = E[o], g = E[o + 1], b = E[o + 2];
    display.setPixel(p & 63, p >> 6, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
  }
}
