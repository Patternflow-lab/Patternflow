// ===== Patternflow pattern =====
// Title:   Eight to Five
// Family:  drill
// Idea:    A marching band of ninety-six walks from one formation to the next in time, every player taking the same number of equal steps to a spot of their own, so lines, wedges, rings and spirals slide, wheel and pass through one another and lock for a held chord with the horns up before the next move begins.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 627
// Round:   627
// ===============================
// @matrix 64x128
// @knobs Drill=-1..1, Sections=0..4, Dress=-1..1, Interval=-1..1
//
// Knob 1: Drill. What the drill writer draws. At -1 every set is a straight thing, lines, blocks,
// boxes, wedges and staircases at right angles and diagonals, and the band gets there by flanking,
// across first and then up the field, in right-angled columns; in the middle the sets are mixed and
// everyone walks straight to the spot; at 1 the sets are arcs, rings, spirals and waves, and every
// section wheels about its own middle on the way, up to 150 degrees, so it turns as it changes
// shape and still reads as one figure while it walks.
// Knob 2: Sections. How many sections march as their own group, from one red band at 0 to five at
// 4: red, white, gold, blue and violet. Each section takes its own band of the field and its own
// shape, and between sets the bands change places, so sections pass through one another.
// Knob 3: Dress. How well the band is drilled. At -1 nobody quite finds the spot, a few start late,
// the lines bow and the set sways while it holds; at 1 every player lands on the dot on the count
// and stands still.
// Knob 4: Interval. How far apart the players stand: three and a half LEDs at -1, five in the
// middle, seven and a half at 1. Close intervals make small, dense figures with grass round them;
// wide ones fill the field.
//
// The field is seen from straight above with the yard lines across it, sixteen LEDs apart, and the
// audience off the left edge. The tempo is 120 and a step is two LEDs, eight steps to five yards. A
// move takes as many counts as the longest walk needs, between six and thirty-two, and every player
// takes that many steps, long or short, so they all arrive on the same count. Then the band halts,
// turns to the audience and holds for six to ten counts with the horns up: the brass flashes on the
// first count and a glint runs across the bells while the chord lasts. A player is a jacket three
// LEDs wide and two deep with a plume that bobs on every step and, in a hold, a bell held out in
// front, and a shadow falls to the lower right. When Sections or Interval is turned the band moves at once to the new set.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 720; // ticks marched before the panel opens: twelve seconds
const NM = 96; // players
const BEAT = 30; // ticks a count: 120 a minute
const STEP = 640; // the longest step a move asks for, Q8 LEDs
const ML = 6, MH = 32; // counts a move takes, at least and at most

// the knobs' anchors at -1, 0 and 1
const DSA = [900, 1280, 1900]; // interval, Q8 LEDs
const ERA = [700, 100, 0]; // how far a player misses the spot, Q8 LEDs
const LGA = [768, 192, 0]; // how late a player starts, at most, Q8 counts
const WBA = [360, 40, 0]; // how far a set sways while it holds, Q8 LEDs
const RTA = [0, 0, 1700]; // how far a section wheels on its way, 4096 to the turn
const FLA = [230, 40, 0]; // the chance a section flanks, of 256

// jackets: red, white, gold, blue, violet; and their plumes
const JK = [214, 34, 40, 226, 222, 204, 236, 168, 36, 44, 86, 226, 140, 58, 200];
const PL = [255, 250, 240, 224, 30, 40, 255, 250, 240, 255, 250, 240, 255, 250, 240];
const BELL = 544; // how far in front of the player the bell is held, Q8 LEDs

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
function vn2(x, y, sh, salt) {
  const i = x >> sh, j = y >> sh, m = (1 << sh) - 1, fx = x & m, fy = y & m;
  const a = hsh(i, j, salt), b = hsh(i + 1, j, salt), c = hsh(i, j + 1, salt), d = hsh(i + 1, j + 1, salt);
  const u = a + (((b - a) * fx) >> sh), v = c + (((d - c) * fx) >> sh);
  return u + (((v - u) * fy) >> sh);
}

// a step within its count, Q8 ticks: quick off the heel, slow onto the toe
const EZ = new Int32Array(BEAT + 1);
for (let f = 0; f <= BEAT; f++) EZ[f] = f * 256 - ((SIN[tdiv(f * 4096, BEAT) & 4095] * 860) >> 14);

// the grass: two mowing stripes a yard line apart, the lines, the sidelines
const BG = new Uint8Array(N * 3);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const st = (y >> 4) & 1;
    const n = vn2(x * 64, y * 64, 8, 7) + (vn2(x * 64, y * 64, 6, 11) >> 1);
    let r = (st ? 34 : 30) + (n >> 4), g = (st ? 76 : 68) + (n >> 3), b = (st ? 34 : 30) + (n >> 4);
    if ((y & 15) === 0 || x === 0 || x === W - 1) {
      r = 124 + (n >> 4);
      g = 134 + (n >> 4);
      b = 120 + (n >> 4);
    }
    BG[o] = r;
    BG[o + 1] = g;
    BG[o + 2] = b;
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
// a section's own generator, so a set can be drawn again at another interval
function gnext(g) {
  let x = g[0];
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  g[0] = x >>> 0;
  return g[0];
}
const gi = (g, k) => ((gnext(g) >>> 16) * k) >>> 16;

function newState() {
  return {
    init: 0,
    acc: 0,
    tk: 0,
    rs: 1,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    ph: 0, // 0 moving, 1 holding
    pc: 0, // ticks into the move or the hold
    mc: 8, // counts the move takes
    hc: 8, // counts the hold takes
    lg: 0, // ticks the latest starter adds to the move
    ss: 0, // sections in the set
    sd: 0, // interval of the set
    X: new Int32Array(NM), Y: new Int32Array(NM), // where each player is, Q8 LEDs
    X0: new Int32Array(NM), Y0: new Int32Array(NM), // where the move began
    TX: new Int32Array(NM), TY: new Int32Array(NM), // the spot
    RX: new Int32Array(NM), RY: new Int32Array(NM), // in a wheel, the spot from the section's middle, turned back
    EX: new Int32Array(NM), EY: new Int32Array(NM), // how far the player misses
    DL: new Int32Array(NM), // ticks late
    SC: new Uint8Array(NM), // which section the player marches in
    ly: 0, // how the sections share the field: 0 in bands, 1 in rows of two columns
    SE: new Uint32Array(5), // each section's generator seed for this set
    PM: new Int32Array(5), // which band of the field each section takes
    MD: new Int32Array(5), // how each section moves: 0 straight, 1 wheel, 2 across first, 3 up first
    BD: new Int32Array(5), // how far it wheels, signed, 4096 to the turn
    C0X: new Int32Array(5), C0Y: new Int32Array(5), // the section's middle where the move begins
    C1X: new Int32Array(5), C1Y: new Int32Array(5), // and where it ends
    LX: new Int32Array(NM), LY: new Int32Array(NM), // a shape's spots, before turning
    GX: new Int32Array(NM), GY: new Int32Array(NM), // the spots on the field
    Q: new Int32Array(NM), // which spot each player of the section walks to
    PX: new Int32Array(NM), PY: new Int32Array(NM), // the players and the spots as the pairing sees them
    SX: new Int32Array(NM), SY: new Int32Array(NM),
    G: new Uint32Array(1),
    FB: new Uint8Array(N * 3),
  };
}

// the half length a region of half size rx by ry allows along the direction (c, s), Q14
function halfAlong(rx, ry, c, s) {
  let h = 1 << 30;
  if (c !== 0) h = Math.min(h, tdiv(rx * 16384, iabs(c)));
  if (s !== 0) h = Math.min(h, tdiv(ry * 16384, iabs(s)));
  return h;
}

// lay n spots in a row of length (m - 1) * d centred on (u0, v0) along u, from index i
function row(s, i, m, d, u0, v0) {
  for (let j = 0; j < m; j++) {
    s.LX[i + j] = u0 + (((2 * j - (m - 1)) * d) >> 1);
    s.LY[i + j] = v0;
  }
}

// one section's shape, n spots in LX, LY around the origin; returns nothing
function shape(s, ty, n, d, hu, hv) {
  const g = s.G;
  if (ty <= 2) {
    // lines, blocks and staircases: ranks along u
    let cap;
    if (ty === 0) cap = tdiv(tdiv(2 * hu * (190 + gi(g, 67)), 256), d) + 1;
    else if (ty === 1) cap = isqrt(tdiv(n * hu, hv > 0 ? hv : 1)) + gi(g, 3) - 1;
    else cap = 4 + gi(g, 4);
    const lim = tdiv(2 * hu, d) + 1;
    if (cap > lim) cap = lim;
    if (cap < 2) cap = 2;
    if (cap > n) cap = n;
    const R = tdiv(n + cap - 1, cap);
    const stag = ty === 2 ? (gi(g, 2) ? d : -d) : 0;
    let i = 0;
    for (let k = 0; k < R; k++) {
      const m = Math.min(cap, n - i);
      const off = (2 * k - (R - 1)) >> 0;
      row(s, i, m, d, (off * stag) >> 1, (off * d) >> 1);
      i += m;
    }
    return;
  }
  if (ty === 3) {
    // a wedge: nested chevrons, the point to the front
    const al = 300 + gi(g, 260);
    const sa = SIN[al], ca = COS(al);
    let i = 0, k = 0;
    while (i < n) {
      const ay = -tdiv(hv * 2, 3) + ((k * d * 5) >> 2);
      s.LX[i] = 0;
      s.LY[i] = ay;
      i++;
      for (let j = 1; i < n; j++) {
        const lx = (j * d * sa) >> 14, ly = (j * d * ca) >> 14;
        if (lx > hu || ay + ly > hv) break;
        s.LX[i] = -lx;
        s.LY[i] = ay + ly;
        i++;
        if (i >= n) break;
        s.LX[i] = lx;
        s.LY[i] = ay + ly;
        i++;
      }
      k++;
      if (k > 12) {
        while (i < n) {
          s.LX[i] = 0;
          s.LY[i] = 0;
          i++;
        }
      }
    }
    return;
  }
  if (ty === 4) {
    // a box, and boxes inside it
    const f = 160 + gi(g, 80);
    let a = (2 * hu * f) >> 8, b = (2 * hv * f) >> 8;
    let i = 0;
    while (i < n) {
      if (a < d || b < d) {
        row(s, i, n - i, d, 0, 0);
        return;
      }
      const P = 2 * (a + b);
      const cap = Math.max(1, tdiv(P, d));
      const m = Math.min(cap, n - i);
      for (let j = 0; j < m; j++) {
        let q = tdiv(j * P, m);
        let lx, ly;
        if (q < a) {
          lx = -(a >> 1) + q;
          ly = -(b >> 1);
        } else if ((q -= a) < b) {
          lx = a >> 1;
          ly = -(b >> 1) + q;
        } else if ((q -= b) < a) {
          lx = (a >> 1) - q;
          ly = b >> 1;
        } else {
          q -= a;
          lx = -(a >> 1);
          ly = (b >> 1) - q;
        }
        s.LX[i + j] = lx;
        s.LY[i + j] = ly;
      }
      i += m;
      a -= 2 * d;
      b -= 2 * d;
    }
    return;
  }
  if (ty === 5 || ty === 6) {
    // an arc or a ring, with more inside it. The rings close up, to six tenths of an
    // interval, until everyone has a place on one; one may stand in the middle
    const r0 = Math.min(hu, hv);
    let R0 = (r0 * (200 + gi(g, 56))) >> 8;
    const span = ty === 5 ? 1500 + gi(g, 1700) : 4096;
    const a0 = gi(g, 4096);
    let dd = d;
    for (let it = 0; it < 16; it++) {
      let tot = 1;
      for (let R = R0; R >= dd; R -= dd) {
        const arc = tdiv(R * span, 652);
        tot += ty === 5 ? tdiv(arc, dd) + 1 : Math.max(1, tdiv(arc, dd));
      }
      if (tot >= n) break;
      // and if they are still too many the outer ring grows, and the set spills out of its part of the field
      if (it < 4) dd -= tdiv(d, 10);
      else R0 += dd;
    }
    let i = 0, k = 0;
    for (let R = R0; i < n && R >= dd; R -= dd, k++) {
      const arc = tdiv(R * span, 652);
      const cap = ty === 5 ? tdiv(arc, dd) + 1 : Math.max(1, tdiv(arc, dd));
      const m = Math.min(cap, n - i);
      for (let j = 0; j < m; j++) {
        let a;
        if (ty === 6) a = (a0 + k * 300 + tdiv(j * 4096, m)) & 4095;
        else a = (a0 + tdiv((2 * j - (m - 1)) * tdiv(dd * 652, R), 2)) & 4095;
        s.LX[i + j] = (R * COS(a)) >> 14;
        s.LY[i + j] = (R * SIN[a]) >> 14;
      }
      i += m;
    }
    // whoever is still without a place stands at the middle, half an interval apart
    const m = n - i;
    if (m > 0) {
      const c = isqrt(m - 1) + 1;
      for (let j = 0; j < m; j++) {
        s.LX[i + j] = ((2 * (j % c) - (c - 1)) * dd) >> 2;
        s.LY[i + j] = ((2 * tdiv(j, c) - (c - 1)) * dd) >> 2;
      }
    }
    return;
  }
  if (ty === 7) {
    // a spiral from the middle out, its arms a little more than an interval apart
    const dir = gi(g, 2) ? 1 : -1;
    const b = (d * 340) >> 8;
    let th = gi(g, 4096) << 4, r = (d * 3) >> 2;
    const t0 = th;
    for (let i = 0; i < n; i++) {
      const a = (th >> 4) & 4095;
      s.LX[i] = (r * COS(a)) >> 14;
      s.LY[i] = (dir * r * SIN[a]) >> 14;
      th += tdiv(d * 652 * 16, r);
      r = ((d * 3) >> 2) + tdiv((th - t0) * b, 65536);
    }
    return;
  }
  // waves: ranks of the same sine
  let cap = tdiv(tdiv(2 * hu * (200 + gi(g, 56)), 256), d) + 1;
  if (cap > n) cap = n;
  if (cap < 2) cap = 2;
  const R = tdiv(n + cap - 1, cap);
  let A = hv - (((R + 1) * d) >> 1);
  const amax = (hu * 3) >> 2;
  if (A > amax) A = amax;
  if (A < d) A = d;
  const lam = tdiv(2 * hu * 256, 256 + gi(g, 256));
  const ph = gi(g, 4096);
  let i = 0;
  for (let k = 0; k < R; k++) {
    const m = Math.min(cap, n - i);
    for (let j = 0; j < m; j++) {
      const u = ((2 * j - (m - 1)) * d) >> 1;
      const a = (ph + tdiv(u * 4096, lam)) & 4095;
      s.LX[i + j] = u;
      s.LY[i + j] = (((2 * k - (R - 1)) * d) >> 1) + ((A * SIN[a]) >> 14);
    }
    i += m;
  }
}

// draw the next set: fresh, or the same set again at a new interval
const dist = (dx, dy) => isqrt((dx >> 2) * (dx >> 2) + (dy >> 2) * (dy >> 2)) << 2;

function newSet(s, fresh) {
  const S = 1 + ((s.k2 + 128) >> 8);
  const d = at3(DSA, s.k4);
  const pcur = (s.k1 + 256) >> 1;
  if (fresh || S !== s.ss) {
    for (let j = 0; j < S; j++) s.SE[j] = rnd(s) | 1;
    // one set in three the sections change places on the field, and they cross to get there
    if (S !== s.ss || rndi(s, 3) === 0) {
      for (let j = 0; j < S; j++) s.PM[j] = j;
      for (let j = S - 1; j > 0; j--) {
        const t = rndi(s, j + 1), v = s.PM[j];
        s.PM[j] = s.PM[t];
        s.PM[t] = v;
      }
      s.ly = S > 1 ? rndi(s, 2) : 0;
    }
    const fl = at3(FLA, s.k1), rt = at3(RTA, s.k1);
    for (let j = 0; j < S; j++) {
      if (rndi(s, 256) < fl) {
        s.MD[j] = 2 + rndi(s, 2);
        s.BD[j] = 0;
      } else {
        s.MD[j] = rt > 0 ? 1 : 0;
        const a = (rt * (192 + rndi(s, 65))) >> 8;
        s.BD[j] = rndi(s, 2) ? a : -a;
      }
    }
  }
  s.ss = S;
  s.sd = d;
  const E = at3(ERA, s.k3), L = at3(LGA, s.k3);
  const bandH = tdiv(H * 256, S);
  for (let j = 0; j < S; j++) {
    const a0 = tdiv(j * NM, S), a1 = tdiv((j + 1) * NM, S), n = a1 - a0;
    const g = s.G;
    g[0] = s.SE[j];
    const curvy = gi(g, 256) < pcur;
    const ty = curvy ? 5 + gi(g, 4) : gi(g, 5);
    const rot = curvy ? gi(g, 4096) : gi(g, 8) << 9;
    const c = COS(rot), sn = SIN[rot];
    // the part of the field the section takes: a band across it, or a column of a row
    const b = s.PM[j];
    let x0r = 0, x1r = W * 256, y0 = b * bandH, y1 = y0 + bandH;
    if (s.ly === 1) {
      const odd = S & 1, rh = tdiv(H * 256, (S + 1) >> 1);
      if (odd && b === 0) {
        y0 = 0;
        y1 = rh;
      } else {
        const b2 = b - odd, rw = (b2 >> 1) + odd;
        x0r = (b2 & 1) * (W * 128);
        x1r = x0r + W * 128;
        y0 = rw * rh;
        y1 = y0 + rh;
      }
    }
    const rh2 = y1 - y0;
    const rx = ((x1r - x0r) >> 1) - 4 * 256, ry = (rh2 >> 1) - 384;
    const cx = ((x0r + x1r) >> 1) + gi(g, 1025) - 512;
    const cy = y0 + (rh2 >> 1) + gi(g, (rh2 >> 3) + 1) - (rh2 >> 4);
    const hu = halfAlong(rx, ry, c, sn), hv = halfAlong(rx, ry, -sn, c);
    shape(s, ty, n, d, hu, hv);
    // turn it, then fit it to its band and the field
    let x0 = 1 << 30, x1 = -(1 << 30), yy0 = 1 << 30, yy1 = -(1 << 30);
    for (let i = 0; i < n; i++) {
      const lx = s.LX[i], ly = s.LY[i];
      const gx = (lx * c - ly * sn) >> 14, gy = (lx * sn + ly * c) >> 14;
      s.GX[i] = gx;
      s.GY[i] = gy;
      if (gx < x0) x0 = gx;
      if (gx > x1) x1 = gx;
      if (gy < yy0) yy0 = gy;
      if (gy > yy1) yy1 = gy;
    }
    const slack = S > 1 ? d >> 1 : 0;
    let ax0 = x0r + 384 - slack, ax1 = x1r - 384 + slack;
    if (ax0 < 3 * 256) ax0 = 3 * 256;
    if (ax1 > (W - 4) * 256) ax1 = (W - 4) * 256;
    let ay0 = y0 + 384 - slack, ay1 = y1 - 384 + slack;
    if (ay0 < 3 * 256) ay0 = 3 * 256;
    if (ay1 > (H - 4) * 256) ay1 = (H - 4) * 256;
    let sc = 256;
    if (x1 - x0 > ax1 - ax0) sc = Math.min(sc, tdiv((ax1 - ax0) * 256, x1 - x0));
    if (yy1 - yy0 > ay1 - ay0) sc = Math.min(sc, tdiv((ay1 - ay0) * 256, yy1 - yy0));
    if (sc < 168) sc = 168; // squeezed any closer the players would stand on each other; let it spill instead
    const mx = (x0 + x1) >> 1, my = (yy0 + yy1) >> 1;
    let ox = cx, oy = cy;
    const hw = ((x1 - x0) * sc) >> 9, hh = ((yy1 - yy0) * sc) >> 9;
    if (ox - hw < ax0) ox = ax0 + hw;
    if (ox + hw > ax1) ox = ax1 - hw;
    if (oy - hh < ay0) oy = ay0 + hh;
    if (oy + hh > ay1) oy = ay1 - hh;
    if (ox - hw < 3 * 256) ox = 3 * 256 + hw;
    if (ox + hw > (W - 4) * 256) ox = (W - 4) * 256 - hw;
    if (oy - hh < 3 * 256) oy = 3 * 256 + hh;
    if (oy + hh > (H - 4) * 256) oy = (H - 4) * 256 - hh;
    for (let i = 0; i < n; i++) {
      s.GX[i] = ox + (((s.GX[i] - mx) * sc) >> 8);
      s.GY[i] = oy + (((s.GY[i] - my) * sc) >> 8);
    }
    // pair players with spots in the order the shape was laid, forwards or backwards,
    // whichever walks less, so neighbours stay neighbours through the move; then swap
    // any two whose walks cross, so no two walk through each other. A wheeling section
    // is paired as it will see itself, around its middle and turned back by the wheel
    const wh = s.MD[j] === 1;
    let c0x = 0, c0y = 0, c1x = 0, c1y = 0;
    for (let i = 0; i < n; i++) {
      c0x += s.X[a0 + i];
      c0y += s.Y[a0 + i];
      c1x += s.GX[i];
      c1y += s.GY[i];
    }
    c0x = tdiv(c0x, n);
    c0y = tdiv(c0y, n);
    c1x = tdiv(c1x, n);
    c1y = tdiv(c1y, n);
    s.C0X[j] = c0x;
    s.C0Y[j] = c0y;
    s.C1X[j] = c1x;
    s.C1Y[j] = c1y;
    const wc = COS(s.BD[j]), ws = SIN[s.BD[j] & 4095];
    for (let i = 0; i < n; i++) {
      const p = a0 + i;
      if (wh) {
        const vx = s.GX[i] - c1x, vy = s.GY[i] - c1y;
        s.PX[i] = s.X[p] - c0x;
        s.PY[i] = s.Y[p] - c0y;
        s.SX[i] = (vx * wc + vy * ws) >> 14;
        s.SY[i] = (vy * wc - vx * ws) >> 14;
      } else {
        s.PX[i] = s.X[p];
        s.PY[i] = s.Y[p];
        s.SX[i] = s.GX[i];
        s.SY[i] = s.GY[i];
      }
    }
    let fw = 0, bw = 0;
    for (let i = 0; i < n; i++) {
      s.SC[a0 + i] = j;
      fw += iabs(s.SX[i] - s.PX[i]) + iabs(s.SY[i] - s.PY[i]);
      bw += iabs(s.SX[n - 1 - i] - s.PX[i]) + iabs(s.SY[n - 1 - i] - s.PY[i]);
    }
    for (let i = 0; i < n; i++) s.Q[i] = bw < fw ? n - 1 - i : i;
    for (let pass = 0; pass < 3; pass++) {
      let swaps = 0;
      for (let a = 0; a < n; a++) {
        const xa = s.PX[a] >> 4, ya = s.PY[a] >> 4;
        for (let b = a + 1; b < n; b++) {
          const xb = s.PX[b] >> 4, yb = s.PY[b] >> 4;
          const qa = s.Q[a], qb = s.Q[b];
          const ax = s.SX[qa] >> 4, ay = s.SY[qa] >> 4, bx = s.SX[qb] >> 4, by = s.SY[qb] >> 4;
          const now = (ax - xa) * (ax - xa) + (ay - ya) * (ay - ya) + (bx - xb) * (bx - xb) + (by - yb) * (by - yb);
          const sw = (bx - xa) * (bx - xa) + (by - ya) * (by - ya) + (ax - xb) * (ax - xb) + (ay - yb) * (ay - yb);
          if (sw < now) {
            s.Q[a] = qb;
            s.Q[b] = qa;
            swaps++;
          }
        }
      }
      if (swaps === 0) break;
    }
    for (let i = 0; i < n; i++) {
      const p = a0 + i, q = s.Q[i];
      s.EX[p] = E > 0 ? rndi(s, 2 * E + 1) - E : 0;
      s.EY[p] = E > 0 ? rndi(s, 2 * E + 1) - E : 0;
      let tx = s.GX[q] + s.EX[p], ty2 = s.GY[q] + s.EY[p];
      if (tx < 2 * 256) tx = 2 * 256;
      if (tx > (W - 3) * 256) tx = (W - 3) * 256;
      if (ty2 < 2 * 256) ty2 = 2 * 256;
      if (ty2 > (H - 3) * 256) ty2 = (H - 3) * 256;
      s.TX[p] = tx;
      s.TY[p] = ty2;
      const vx = tx - c1x, vy = ty2 - c1y;
      s.RX[p] = (vx * wc + vy * ws) >> 14;
      s.RY[p] = (vy * wc - vx * ws) >> 14;
      s.DL[p] = L > 0 ? (rndi(s, L + 1) * BEAT) >> 8 : 0;
    }
  }
  // the move: as many counts as the longest walk needs at a full step
  let far = 0, lg = 0;
  for (let p = 0; p < NM; p++) {
    s.X0[p] = s.X[p];
    s.Y0[p] = s.Y[p];
    const j = s.SC[p];
    const dx = s.TX[p] - s.X[p], dy = s.TY[p] - s.Y[p];
    const md = s.MD[j];
    let len;
    if (md >= 2) len = iabs(dx) + iabs(dy);
    else if (md === 1) {
      // a wheel: the middle's walk, the change of shape, and the arc the player swings through
      const ox = s.X[p] - s.C0X[j], oy = s.Y[p] - s.C0Y[j];
      const r0 = dist(ox, oy), r1 = dist(s.RX[p], s.RY[p]);
      len = dist(s.C1X[j] - s.C0X[j], s.C1Y[j] - s.C0Y[j]) + dist(s.RX[p] - ox, s.RY[p] - oy);
      len += tdiv(((r0 + r1) >> 1) * iabs(s.BD[j]), 652);
    } else len = dist(dx, dy);
    if (len > far) far = len;
    if (s.DL[p] > lg) lg = s.DL[p];
  }
  let mc = tdiv(far + STEP - 1, STEP);
  mc = (mc + 1) & ~1;
  s.mc = mc < ML ? ML : mc > MH ? MH : mc;
  s.lg = lg;
  s.hc = 6 + rndi(s, 3) * 2;
  s.ph = 0;
  s.pc = 0;
}

function tick(s) {
  s.tk++;
  s.pc++;
  if (s.ph === 0) {
    const T = s.mc * BEAT;
    for (let p = 0; p < NM; p++) {
      const tm = s.pc - s.DL[p];
      let t;
      if (tm <= 0) t = 0;
      else if (tm >= T) t = 4096;
      else {
        const c = tdiv(tm, BEAT), f = tm - c * BEAT;
        t = tdiv((c * BEAT * 256 + EZ[f]) * 16, T);
      }
      const j = s.SC[p], md = s.MD[j];
      const x0 = s.X0[p], y0 = s.Y0[p], tx = s.TX[p], ty = s.TY[p];
      let nx, ny;
      if (md === 1) {
        // the section turns about its walking middle while its shape changes
        const a = ((s.BD[j] * t) >> 12) & 4095, ca = COS(a), sa = SIN[a];
        const o0x = x0 - s.C0X[j], o0y = y0 - s.C0Y[j];
        const ox = o0x + (((s.RX[p] - o0x) * t) >> 12), oy = o0y + (((s.RY[p] - o0y) * t) >> 12);
        const cx = s.C0X[j] + (((s.C1X[j] - s.C0X[j]) * t) >> 12), cy = s.C0Y[j] + (((s.C1Y[j] - s.C0Y[j]) * t) >> 12);
        nx = cx + ((ox * ca - oy * sa) >> 14);
        ny = cy + ((ox * sa + oy * ca) >> 14);
      } else if (md >= 2) {
        const dx = tx - x0, dy = ty - y0, adx = iabs(dx), ady = iabs(dy);
        const tr = ((adx + ady) * t) >> 12;
        if (md === 2) {
          if (tr <= adx) {
            nx = x0 + (dx < 0 ? -tr : tr);
            ny = y0;
          } else {
            nx = tx;
            ny = y0 + (dy < 0 ? adx - tr : tr - adx);
          }
        } else if (tr <= ady) {
          ny = y0 + (dy < 0 ? -tr : tr);
          nx = x0;
        } else {
          ny = ty;
          nx = x0 + (dx < 0 ? ady - tr : tr - ady);
        }
      } else {
        nx = x0 + (((tx - x0) * t) >> 12);
        ny = y0 + (((ty - y0) * t) >> 12);
      }
      s.X[p] = nx;
      s.Y[p] = ny;
    }
    if (s.pc >= T + s.lg) {
      s.ph = 1;
      s.pc = 0;
    }
  } else {
    const wb = at3(WBA, s.k3);
    for (let p = 0; p < NM; p++) {
      let x = s.TX[p], y = s.TY[p];
      if (wb > 0) {
        const a = (s.tk * 5 + p * 977) & 4095;
        x += (wb * SIN[a]) >> 14;
        y += (wb * SIN[(a * 2 + 700) & 4095]) >> 15;
      }
      s.X[p] = x;
      s.Y[p] = y;
    }
    if (s.pc >= s.hc * BEAT) newSet(s, true);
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
    for (let p = 0; p < NM; p++) {
      s.X[p] = (8 + rndi(s, 48)) << 8;
      s.Y[p] = (8 + rndi(s, 112)) << 8;
    }
    newSet(s, true);
    for (let p = 0; p < NM; p++) {
      s.X[p] = s.TX[p];
      s.Y[p] = s.TY[p];
    }
    s.ph = 1;
    s.pc = rndi(s, s.hc * BEAT);
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
    // and on to a second before the band lands, so the panel opens on a set coming together
    while (s.ph !== 0 || s.pc < s.mc * BEAT + s.lg - 60) tick(s);
  }
  const S = 1 + ((s.k2 + 128) >> 8), d = at3(DSA, s.k4);
  if (S !== s.ss) newSet(s, true);
  else if (iabs(d - s.sd) * 16 > s.sd) newSet(s, false);
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// lay a patch hw LEDs wide and two deep, centred on (x, y), Q8, over the frame:
// k 0 darkens it by a, else paints it
function splat(F, x, y, hw, r, g, b, a, k) {
  const xl = x - hw * 128, yt = y - 256;
  const ix = xl >> 8, iy = yt >> 8, fx = xl & 255, fy = yt & 255;
  for (let j = 0; j < 3; j++) {
    const yy = iy + j;
    if (yy < 0 || yy >= H) continue;
    const cy = j === 0 ? 256 - fy : j === 1 ? 256 : fy;
    if (cy === 0) continue;
    for (let i = 0; i <= hw; i++) {
      const xx = ix + i;
      if (xx < 0 || xx >= W) continue;
      const cx = i === 0 ? 256 - fx : i < hw ? 256 : fx;
      const w = (((cx * cy) >> 8) * a) >> 8;
      if (w === 0) continue;
      const o = (yy * W + xx) * 3;
      if (k === 0) {
        F[o] -= (F[o] * w) >> 8;
        F[o + 1] -= (F[o + 1] * w) >> 8;
        F[o + 2] -= (F[o + 2] * w) >> 8;
      } else {
        F[o] += ((r - F[o]) * w) >> 8;
        F[o + 1] += ((g - F[o + 1]) * w) >> 8;
        F[o + 2] += ((b - F[o + 2]) * w) >> 8;
      }
    }
  }
}

function put(F, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  F[o] = r;
  F[o + 1] = g;
  F[o + 2] = b;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const F = s.FB;
  F.set(BG);
  // shadows to the lower right
  for (let p = 0; p < NM; p++) splat(F, s.X[p] + 256, s.Y[p] + 320, 3, 0, 0, 0, 210, 0);
  // jackets
  for (let p = 0; p < NM; p++) {
    const j = s.SC[p];
    splat(F, s.X[p], s.Y[p], 3, JK[j * 3], JK[j * 3 + 1], JK[j * 3 + 2], 256, 1);
  }
  // count, and how far into it: the plume bobs from one foot to the other
  const cnt = tdiv(s.pc, BEAT), hold = s.ph === 1;
  const glint = (s.tk * 3) & 511;
  for (let p = 0; p < NM; p++) {
    const j = s.SC[p];
    const late = !hold && s.pc < s.DL[p];
    const ft = tdiv(s.pc - (hold ? 0 : s.DL[p]), BEAT) & 1;
    const px = (s.X[p] - 128) >> 8, py = (s.Y[p] - 128) >> 8;
    put(F, px + (late ? 0 : ft), py, PL[j * 3], PL[j * 3 + 1], PL[j * 3 + 2]);
    const hx = (s.X[p] - BELL) >> 8, hy = s.Y[p] >> 8;
    if (hold) {
      let r = 255, g = 206, b = 78;
      const gd = iabs(((hx + hy) * 2) - glint + 64);
      if (cnt === 0) {
        r = 255;
        g = 250;
        b = 214;
        put(F, hx - 1, hy, 255, 236, 150);
      } else if (gd < 10) {
        g += tdiv((250 - g) * (10 - gd), 10);
        b += tdiv((220 - b) * (10 - gd), 10);
      }
      put(F, hx, hy, r, g, b);
    }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
