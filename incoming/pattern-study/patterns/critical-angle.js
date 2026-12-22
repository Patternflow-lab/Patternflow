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
// its way down through the glass's faint unevenness and any grease on it, and a draught leans on
// the wall and turns to a new lean every ten to thirty seconds; heavy streams run straighter,
// light ones wander. Streams that touch join and stay joined, and a broad stream that runs onto
// a greasy spot splits round it and closes again below. The pump does not push evenly: roll
// waves, thicker bands of water, run down the streams faster than the eye follows and grow as
// they go. Once in a while the pump stops: the streams thin from the top and drain away, and
// the last of each leaves beads behind on the glass, which the light, no longer spent on the
// streams, finds all at once. Then the pump starts again and a wet front runs down the old tracks
// and gathers up the beads.
//
// Everything is integer and runs at 30 ticks a second. Every tick the streams' paths are swept
// down the pane from the spouts two rows at a time, each keeping most of where it ran the tick
// before, so a change at the top runs down the pane in a few seconds; the water that fills them arrives at a
// row as many ticks after it left its spout as the row is far down, so roll waves, stops and the
// wet front fall at 30 rows a second. Light is scanned in from each lamp along every row and
// column, and what a LED lets out of it the beam loses: sixteen times what the LED shows. Only a
// tick moves the water, so the tick also works out what the water on each LED lets out. The
// device twin, critical-angle.h, draws the same frames; the random generator is a xorshift seeded
// from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second: the water falls a row a tick
const PRE = 300; // ticks the pump has run before the panel opens: ten seconds
const NS = 20; // streams in a row at most
const HS = H >> 1; // rows the paths are swept in: every other row of LEDs
const MS = 12; // spouts at most
const NB = 120; // beads at most
const NG = 10; // greasy spots on the glass
const QMIN = 6; // the least flow that wets the glass
const HYS = 200; // how much of where a row ran last tick it keeps, Q8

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

// 65536 over 128..255: a division by a flow done as a multiply
const RC = new Int32Array(128);
for (let i = 0; i < 128; i++) RC[i] = tdiv(65536, 128 + i);
// how wide water runs for the flow reaching it over its steady flow, Q6: a quarter of it goes as the root
const WQ = new Int32Array(256);
for (let r = 0; r < 256; r++) WQ[r] = 192 + isqrt(r << 6);
// how much of the light reaching it a wet LED lets out, by how far it is from dry glass in thirds of a
// LED, of 65536: the curved face near the edge lets out the most
const CU = new Int32Array(256);
for (let d = 0; d < 256; d++) CU[d] = ((d <= 4 ? 448 : d < 13 ? 448 - (d - 4) * 35 : 128) * 421) >> 8;
const FMAX = 3600; // the most a LED of water lets out, of 65536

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
const RUA = [300, 2100, 6000], RVA = [200, 1200, 2000]; // ticks the pump runs between stops, and how much more at most
const PLA = [256, 0, 0]; // how far a stream beads, Q8
const SCA = [160, 45, 15]; // what the glass scatters out of a beam a LED, of 65536
const TNR = [160, 35, 5], TNB = [110, 25, 3]; // what it drinks of the red and the blue beyond that, Q12
// the lamps, left, right and bottom: amber, teal and violet
const LR = [255, 0, 150], LG = [120, 190, 0], LB = [0, 230, 255];

function newState() {
  const RS = 2 * HS * NS;
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    cur: 0, // which of the two sweeps is the latest
    nsp: 0,
    SPX: new Int32Array(MS), SPV: new Int32Array(MS), // each spout's place, Q8 LED, and the sway of its jet
    SPF: new Int32Array(MS), SPT: new Int32Array(MS), // its share of the pump, Q8, and the share it moves to
    QN: new Int32Array(MS), // the flow it gives while the pump runs steady
    QH: new Int16Array(MS * H), // the flow it gave over the last 128 ticks
    RN: new Int32Array(2 * HS), // streams in each row of each sweep
    X: new Int16Array(RS), V: new Int16Array(RS), // a stream's middle, Q8 LED, and its slope, Q8 LED a row
    WD: new Int16Array(RS), // its width when the pump runs steady, Q8 LED
    K: new Int16Array(RS), // the spouts that feed it
    S: new Int16Array(RS), // its share of their flow, Q8
    Q: new Int16Array(RS), // its flow while the pump runs steady
    QA: new Int16Array(H * NS), // the flow in it now, on each row of LEDs
    WE: new Int16Array(RS), // and the width that flow holds, Q8 LED
    US: new Uint8Array(NS),
    FX: new Int16Array(N), // the glass's pull sideways
    M: new Uint8Array(N), // the film the water leaves
    GX: new Int32Array(NG), GY: new Int32Array(NG), GR: new Int32Array(NG), GL: new Int32Array(NG), // greasy spots, Q8 LED, and the ticks they last
    GM: new Uint16Array(H), // the spots that reach each row
    G0: new Int32Array(NG), GC: new Int32Array(NG * 12), // each spot's first row, and its half width on each of its rows, Q8 LED
    nb: 0,
    BX: new Int32Array(NB), BY: new Int32Array(NB), BR: new Int32Array(NB), BT: new Int32Array(NB), // beads, Q8 LED, and when they were left
    pon: 1, pt: 0, qf: 0, rst: 0, // the pump: running, ticks to its next change, its flow, when it last started
    rpt: 0, rper: 40, // the roll waves' clock
    l1: 0, l2: 0, l3: 0, d2: 0, // the lamps' and the draught's slow clocks
    ln: 0, lg: 0, lt: 0, // the draught's lean now, Q8, the lean it turns to, and ticks until it turns
    WL: new Int32Array(NS), WR: new Int32Array(NS), // the water's edges on a row, Q8 LED
    RB: new Int32Array(W).fill(256), // how much thicker a roll wave makes the water in each column, Q8
    F: new Uint16Array(N), // how much of the light reaching it the water on each LED lets out, of 65536
    IB: new Int32Array(W), // the bottom lamp's light left in each column
    FR: new Int32Array(W), EL: new Int32Array(W), EB: new Int32Array(W), // what a row lets out, and what it shows of the left and bottom lamps
    TT: new Int32Array(3 * H), // what is left of each colour after so many LEDs of glass, beyond the green, Q12
    KL: new Int32Array(3 * W), KR: new Int32Array(3 * W), KB: new Int32Array(3 * H), // each lamp's colour where it has come to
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
  s.GL[k] = first ? rndi(s, 1800) : 600 + rndi(s, 1200);
}
function spotRows(s) {
  s.GM.fill(0);
  for (let k = 0; k < NG; k++) {
    const y0 = (s.GY[k] - s.GR[k]) >> 8, y1 = (s.GY[k] + s.GR[k]) >> 8, r = s.GR[k];
    s.G0[k] = y0;
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 8) + 128 - s.GY[k];
      s.GC[k * 12 + y - y0] = isqrt(r * r - dy * dy > 0 ? r * r - dy * dy : 0);
      if (y >= 0 && y < H) s.GM[y] |= 1 << k;
    }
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
function mv(s, d, e) {
  s.X[d] = s.X[e];
  s.V[d] = s.V[e];
  s.WD[d] = s.WD[e];
  s.K[d] = s.K[e];
  s.S[d] = s.S[e];
  s.Q[d] = s.Q[e];
  s.WE[d] = s.WE[e];
}

// keep a row's streams in order and join those that touch, unless a spot stands between them
function join(s, b, n, y) {
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0 && s.X[b + j] < s.X[b + j - 1]; j--) {
      const a = b + j, c = a - 1;
      for (const A of [s.X, s.V, s.WD, s.K, s.S, s.Q, s.WE]) {
        const t = A[a];
        A[a] = A[c];
        A[c] = t;
      }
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
      const qa = s.Q[a], qc = s.Q[c];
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
      s.Q[a] = q;
      s.WE[a] = weq(s, q);
      for (let k = i + 1; k < n - 1; k++) mv(s, b + k, b + k + 1);
      n--;
    } else i++;
  }
  return n;
}

// the push sideways on a stream on row y: the glass, the draught, the film the stream left before, a
// greasy spot pushing the water off it by how far the water lies over it, and the frame's gasket
function push(s, x, w, y, dy) {
  const cx = x >> 8;
  const ci = y * W + (cx < 0 ? 0 : cx > 63 ? 63 : cx);
  let f = s.FX[ci] + dy;
  const ml = cx - 2 >= 0 ? s.M[ci - 2] : 0, mr = cx + 2 < W ? s.M[ci + 2] : 0;
  f += (mr - ml) >> 2;
  let sm = s.GM[y];
  while (sm) {
    const k = top(sm);
    sm &= ~(1 << k);
    const hc = s.GC[k * 12 + y - s.G0[k]], gx = s.GX[k];
    const ov = x < gx ? x + (w >> 1) - (gx - hc) : gx + hc - (x - (w >> 1));
    if (ov > 0) f += x < gx ? -(ov >> 4) : ov >> 4;
  }
  const el = x - (w >> 1), er = 16384 - x - (w >> 1);
  if (el < 768) f += (768 - el) >> 5;
  if (er < 768) f -= (768 - er) >> 5;
  return f;
}

function tick(s) {
  s.tc++;
  // the pump: it stops now and then, and starts again with a surge
  s.pt--;
  if (s.pt <= 0) {
    s.pon = 1 - s.pon;
    if (s.pon) {
      s.pt = at3(RUA, s.k3) + rndi(s, at3(RVA, s.k3));
      s.rst = s.tc;
    } else s.pt = 150 + rndi(s, 100);
  }
  const qt = at3(QTA, s.k3);
  let tgt = s.pon ? qt : 0;
  if (s.pon && s.tc - s.rst < 60) tgt = qt + ((qt * (60 - (s.tc - s.rst))) >> 6);
  s.qf += (tgt - s.qf) >> 3;
  if (!s.pon && s.qf < 8) s.qf = 0;
  // roll waves: a pulse every half to one second
  s.rpt++;
  if (s.rpt >= s.rper) {
    s.rpt = 0;
    s.rper = 14 + rndi(s, 15);
  }
  const rw = s.rpt < 3 ? s.rpt * 85 : s.rpt < 13 ? 256 - (s.rpt - 3) * 25 : 0;
  const rwk = at3(RWA, s.k3);
  // the spouts: their shares wander and their jets sway
  const t0 = s.tc & (H - 1);
  for (let i = 0; i < MS; i++) {
    if (i >= s.nsp) {
      s.QN[i] = 0;
      s.QH[i * H + t0] = 0;
      continue;
    }
    if (rndi(s, 200) === 0) s.SPT[i] = 128 + rndi(s, 256);
    s.SPF[i] += (s.SPT[i] - s.SPF[i]) >> 5;
    s.SPV[i] += rndi(s, 13) - 6;
    s.SPV[i] -= s.SPV[i] >> 4;
    s.QN[i] = tdiv(qt * s.SPF[i], s.nsp * 256);
    const q = tdiv(s.qf * s.SPF[i], s.nsp * 256);
    s.QH[i * H + t0] = q + ((q * rw * rwk) >> 16);
  }
  s.l1 = (s.l1 + 360) & 1048575; // the lamps breathe: once in 97 s
  s.l2 = (s.l2 + 603) & 1048575; // 58 s
  s.l3 = (s.l3 + 479) & 1048575; // 73 s
  // a draught leans on the wall and turns to a new lean every 10 to 30 s
  if (--s.lt <= 0) {
    s.lt = 300 + rndi(s, 600);
    s.lg = rndi(s, 25) - 12;
  }
  s.ln += ((s.lg << 8) - s.ln) >> 7;
  s.d2 = (s.d2 + 971) & 1048575; // and ripples run up it, one every 9 s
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
  // the paths, swept from the spouts down two rows of LEDs at a time, each keeping most of where it ran
  // last tick
  const A = s.cur, B = 1 - s.cur;
  s.cur = B;
  let n = 0;
  const b0 = B * HS * NS;
  for (let i = 0; i < s.nsp; i++) {
    s.X[b0 + n] = s.SPX[i];
    s.V[b0 + n] = s.SPV[i];
    s.Q[b0 + n] = s.QN[i];
    s.WE[b0 + n] = weq(s, s.QN[i]);
    s.WD[b0 + n] = s.WE[b0 + n];
    s.K[b0 + n] = 1 << i;
    s.S[b0 + n] = 256;
    n++;
  }
  s.RN[B * HS] = join(s, b0, n, 0);
  const dr = s.ln >> 8;
  for (let sr = 1; sr < HS; sr++) {
    const y = sr << 1;
    const bp = (B * HS + sr - 1) * NS, bc = (B * HS + sr) * NS, bo = (A * HS + sr) * NS;
    let pn = s.RN[B * HS + sr - 1];
    const on = s.RN[A * HS + sr];
    s.US.fill(0);
    // the draught on the two rows of LEDs this row covers, and the ripples running up it
    const dy1 = dr + ((SIN[((y - 1) * 96 + (s.d2 >> 6)) & 4095] * 8) >> 14);
    const dy0 = dr + ((SIN[(y * 96 + (s.d2 >> 6)) & 4095] * 8) >> 14);
    for (let i = 0; i < pn; i++) {
      const a = bc + i;
      mv(s, a, bp + i);
      let x = s.X[a], v = s.V[a], w = s.WD[a];
      // a heavy stream turns less: the push over its flow, the division done by the reciprocal table and
      // rounded toward nought both ways, so no stream leans either way of its own
      const qe = s.Q[a] + 300, qt = top(qe), rq = 300 * RC[(qe >> (qt - 7)) - 128], sh = qt + 9;
      // down the two rows of LEDs, each pushing where the stream is on it
      for (let h = 1; h >= 0; h--) {
        const f = push(s, x, w, y - h, h ? dy1 : dy0);
        const af = f < 0 ? (f < -8191 ? 8191 : -f) : f > 8191 ? 8191 : f, tv = (af * rq) >> sh;
        v += f < 0 ? -tv : tv;
        v -= v >> 3;
        v = v > 320 ? 320 : v < -320 ? -320 : v;
        x += v;
      }
      // where this row ran last tick: the nearest stream from the same spouts, of about this width
      let best = -1, bd = 512;
      for (let j = 0; j < on; j++) {
        const xo = s.X[bo + j];
        if (xo - x >= bd) break;
        if (x - xo >= bd || s.US[j] || (s.K[bo + j] & s.K[a]) === 0 || iabs(s.WD[bo + j] - w) > (w >> 2) + 256) continue;
        const d = iabs(xo - x);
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
      for (let h = 0; h < 2; h++) {
        let dw = (s.WE[a] - w) >> 3;
        dw = dw > 72 ? 72 : dw < -72 ? -72 : dw;
        w += dw;
      }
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
        const sl = tdiv(s.S[a] * (gx - l), w), ql = tdiv(s.Q[a] * (gx - l), w);
        for (let j = pn; j > i + 1; j--) mv(s, bc + j, bc + j - 1);
        pn++;
        mv(s, a + 1, a);
        s.X[a] = (l + gx) >> 1;
        s.WD[a] = gx - l;
        s.S[a] = sl > 1 ? sl : 1;
        s.Q[a] = ql;
        s.WE[a] = weq(s, ql);
        s.V[a] -= 24;
        s.X[a + 1] = (gx + r) >> 1;
        s.WD[a + 1] = r - gx;
        s.S[a + 1] = s.S[a + 1] - sl > 1 ? s.S[a + 1] - sl : 1;
        s.Q[a + 1] -= ql;
        s.WE[a + 1] = weq(s, s.Q[a + 1]);
        s.V[a + 1] += 24;
        i++;
      }
    }
    s.RN[B * HS + sr] = join(s, bc, pn, y);
  }
  // the film the water leaves dries
  if ((s.tc & 1) === 0) for (let i = 0; i < N; i++) s.M[i] -= (s.M[i] >> 5) + (s.M[i] > 0 ? 1 : 0);
  // then row by row: the flow in each stream now and a tick on, the film it leaves, a bead where the last
  // of the water passes, and what the water on each LED lets out of the light. Only a tick changes that,
  // so draw() only lights it. The water is as wide as the flow reaching the row holds, and a wet LED lets
  // out more the nearer it is to dry glass, where the water's face curves; the pane's own edges are not
  // the water's.
  const F = s.F;
  F.fill(0);
  const pd = at3(PLA, s.k1);
  const WL = s.WL, WR = s.WR, RB = s.RB;
  let wn = 0, rbs = 0;
  for (let y = 0; y < H; y++) {
    // an odd row lies a step down the slope from the swept row above it
    const bc = (B * HS + (y >> 1)) * NS, rn = s.RN[B * HS + (y >> 1)], qc = y * NS, odd = y & 1;
    const h0 = (s.tc - y) & (H - 1), h1 = (h0 + 1) & (H - 1);
    for (let i = 0; i < rn; i++) {
      const a = bc + i, k = s.K[a], sa = s.S[a];
      let q0 = 0, q1 = 0;
      for (let m = k; m; ) {
        const j = top(m);
        m &= ~(1 << j);
        q0 += s.QH[j * H + h0];
        q1 += s.QH[j * H + h1];
      }
      s.QA[qc + i] = (q0 * sa) >> 8;
      const qa = s.QA[qc + i];
      if (qa < QMIN) continue;
      const x = odd ? s.X[a] + s.V[a] : s.X[a], wd = s.WD[a];
      let fl = (x - (wd >> 1) + 128) >> 8, fr = (x + (wd >> 1) - 128) >> 8;
      fl = fl < 0 ? 0 : fl;
      fr = fr > 63 ? 63 : fr;
      for (let c = fl; c <= fr; c++) s.M[y * W + c] = 255;
      if (y > 3 && y < H - 3 && (q1 * sa) >> 8 < QMIN && s.nb < NB && rndi(s, 4) === 0) {
        s.BX[s.nb] = x + (((rndi(s, 129) - 64) * wd) >> 8);
        s.BY[s.nb] = (y << 8) + 128;
        s.BR[s.nb] = 300 + rndi(s, 140) + (wd > 900 ? 60 : 0);
        s.BT[s.nb] = s.tc;
        s.nb++;
      }
      const qn = s.Q[a];
      let w = wd, rb = 256;
      if (qn > 0) {
        // the flow reaching the row over the flow it runs at steady, Q6, up to four times
        const e = top(qn), m = e >= 7 ? qn >> (e - 7) : qn << (7 - e);
        let r6 = (qa * RC[m - 128]) >> (e + 3);
        r6 = r6 > 255 ? 255 : r6;
        w = (w * WQ[r6]) >> 8;
        // a roll wave is a thicker band, and grows as it runs down
        if (r6 > 64) rb += ((r6 - 64) * y) >> 5;
      }
      if (pd > 0) {
        // on greasy glass the water runs as beads on a thread, each spout's beads at their own spacing and
        // speed, bunched and spread by a slow wave along the thread, and each bead keeping its own size
        const jb = top(k);
        const P = y * (380 + ((jb * 53) & 127)) - s.tc * (30 + ((jb * 29) & 31)) + jb * 1300 +
          (SIN[(y * 97 + jb * 911 + s.tc * 6) & 4095] >> 4);
        let pf = 256 - pd + ((pd * (SIN[P & 4095] + 4096)) >> 13);
        pf = pf < 0 ? 0 : pf;
        const hz = Math.imul(((P + 1024) >> 12) + jb * 7919, 0x9e3779b1) >>> 24;
        pf = (pf * (256 + (((hz - 128) * pd) >> 9))) >> 8;
        w = (w * pf) >> 8;
      }
      if (w < 96) continue;
      // the water on this row, kept in order of its left edge
      const l = x - (w >> 1), r = x + (w >> 1);
      let j = wn++;
      while (j > 0 && WL[j - 1] > l) {
        WL[j] = WL[j - 1];
        WR[j] = WR[j - 1];
        j--;
      }
      WL[j] = l;
      WR[j] = r;
      if (rb > 256) {
        // a roll wave thickens the water it runs in
        let c0 = l >> 8, c1 = (r - 1) >> 8;
        c0 = c0 < 0 ? 0 : c0;
        c1 = c1 > 63 ? 63 : c1;
        for (let c = c0; c <= c1; c++) if (RB[c] < rb) RB[c] = rb;
        rbs = 1;
      }
    }
    // streams that overlap, or lie less than a LED apart, are one water, and a LED lets out more the
    // nearer it is to dry glass
    const o = y * W;
    for (let i = 0; i < wn; ) {
      const l = WL[i];
      let r = WR[i++];
      while (i < wn && WL[i] < r + 256) {
        if (WR[i] > r) r = WR[i];
        i++;
      }
      const lx = l <= 0 ? -65536 : l, rx = r >= W << 8 ? 81920 : r;
      let c0 = l >> 8, c1 = (r - 1) >> 8;
      c0 = c0 < 0 ? 0 : c0;
      c1 = c1 > 63 ? 63 : c1;
      for (let c = c0; c <= c1; c++) {
        const lo = c << 8, hi = lo + 256;
        const cov = (r < hi ? r : hi) - (l > lo ? l : lo);
        // thirds of a LED to the nearer edge
        const e = lo + 128 - lx < rx - lo - 128 ? lo + 128 - lx : rx - lo - 128;
        let d = ((e * 3) >> 8) + 2;
        d = d < 0 ? 0 : d > 255 ? 255 : d;
        F[o + c] += (cov * CU[d] * RB[c]) >> 16;
      }
    }
    if (rbs) {
      RB.fill(256);
      rbs = 0;
    }
    wn = 0;
  }
  // beads dry up, or are taken up by water running over them
  for (let i = 0; i < s.nb; ) {
    let gone = 0;
    if ((s.tc + i) % 7 === 0) s.BR[i] -= 2;
    if (s.BR[i] < 200) gone = 1;
    else if (s.tc - s.BT[i] > 20) {
      const y = s.BY[i] >> 8, bc = (B * HS + (y >> 1)) * NS, rn = s.RN[B * HS + (y >> 1)], odd = y & 1;
      for (let j = 0; j < rn; j++)
        if (iabs(s.X[bc + j] + (odd ? s.V[bc + j] : 0) - s.BX[i]) < s.WD[bc + j] >> 1 && s.QA[y * NS + j] >= QMIN) {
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
  // the beads
  for (let i = 0; i < s.nb; i++) {
    const bx = s.BX[i], by = s.BY[i], br = s.BR[i];
    const x0 = (bx - br) >> 8, x1 = (bx + br) >> 8, y0 = (by - br) >> 8, y1 = (by + br) >> 8;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x << 8) + 128 - bx, dy = (y << 8) + 128 - by;
        const cv = br + 128 - isqrt(dx * dx + dy * dy);
        if (cv <= 0) continue;
        let d = (((cv - 128) * 3) >> 8) + 2;
        d = d < 0 ? 0 : d > 255 ? 255 : d;
        const o = y * W + x;
        const v = F[o] + (((cv > 256 ? 256 : cv) * CU[d]) >> 8);
        F[o] = v > FMAX ? FMAX : v;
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
    s.pt = 1200 + rndi(s, 600); // the first stop comes half a minute to a minute in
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

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const F = s.F;
  // the lamps' light: violet scanned up each column, amber along each row from the left, teal from the
  // right. What a LED lets out the beam loses, the water most and the glass's own haze a little, and a
  // sixteenth of it is what the LED shows. The glass drinks the red and the blue and lets the green
  // through, so a lamp's colour shifts with the distance it has come.
  const sc = at3(SCA, s.k4);
  const AC = [at3(TNR, s.k4), 0, at3(TNB, s.k4)];
  const TT = s.TT;
  for (let c = 0; c < 3; c++) {
    TT[c * H] = 4096;
    for (let d = 1; d < H; d++) TT[c * H + d] = (TT[c * H + d - 1] * (4096 - AC[c])) >> 12;
  }
  // each lamp breathes a third brighter and a third dimmer
  const iL = 26000 + ((SIN[(s.l1 >> 8) & 4095] * 9000) >> 14);
  const iR = 26000 + ((SIN[(s.l2 >> 8) & 4095] * 9000) >> 14);
  const iB = 26000 + ((SIN[(s.l3 >> 8) & 4095] * 9000) >> 14);
  // each lamp's colour by how far it has come, Q8
  const KL = s.KL, KR = s.KR, KB = s.KB;
  for (let c = 0; c < 3; c++) {
    const A = c === 0 ? LR : c === 1 ? LG : LB, t = c * H;
    for (let x = 0; x < W; x++) {
      KL[c * W + x] = (A[0] * TT[t + x]) >> 12;
      KR[c * W + x] = (A[1] * TT[t + W - 1 - x]) >> 12;
    }
    for (let y = 0; y < H; y++) KB[c * H + y] = (A[2] * TT[t + H - 1 - y]) >> 12;
  }
  const IB = s.IB, FR = s.FR, EL = s.EL, EB = s.EB, M = s.M;
  // the glass takes nothing more of the green, so the two greens stay as the lamps make them
  const gl = LG[0], gr = LG[1];
  IB.fill(iB);
  for (let y = H - 1; y >= 0; y--) {
    const o = y * W, kr = KB[y], kb = KB[2 * H + y];
    let I = iL;
    for (let x = 0; x < W; x++) {
      const p = o + x;
      const f = ((M[p] * 61) >> 8) + F[p] + sc;
      FR[x] = f;
      const eb = (IB[x] * f) >> 16;
      EB[x] = eb;
      IB[x] -= eb << 4;
      const el = (I * f) >> 16;
      EL[x] = el;
      I -= el << 4;
    }
    I = iR;
    // the amber lamp has no blue in it, the teal no red and the violet no green
    for (let x = W - 1; x >= 0; x--) {
      const er = (I * FR[x]) >> 16;
      I -= er << 4;
      const el = EL[x], eb = EB[x];
      const r = (el * KL[x] + eb * kr) >> 8;
      const g = (el * gl + er * gr) >> 8;
      const b = (er * KR[2 * W + x] + eb * kb) >> 8;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
