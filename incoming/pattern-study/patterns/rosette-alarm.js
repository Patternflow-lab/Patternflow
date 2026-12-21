// ===== Patternflow pattern =====
// Title:   Rosette Alarm
// Family:  woundalarm
// Idea:    Caterpillars chew the margins of small rosettes seen under a fluorescence lamp, the leaves glowing a dim chlorophyll red, and every fresh bite fires a green calcium wave that races down the bitten leaf's midrib to the middle of the plant and out again along the leaves that share its veins, so the alarm draws the rosette's own spiral, and a leaf the alarm has reached turns bitter and blushes violet for a while, sending the caterpillar off to one the wave missed.
// Author:  patternflow-lab
// Date:    2026-12-21
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 643; wound-triggered systemic calcium waves in Arabidopsis (Toyota et al., Science 2018)
// Round:   643
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Larvae=0..4, Spiral=-1..1, Age=-1..1
//
// Knob 1: Reach. How far the alarm goes. At -1 it stays in a small patch round the bite, the
// leaf hardly turns bitter and the caterpillars eat leaf after leaf down to the stalk; in the
// middle it runs the bitten leaf end to end and on into the leaves that share its veins; at 1 it
// floods the whole plant and drifts through the air to the plants beside it, and the caterpillars
// have to keep moving.
// Knob 2: Larvae. How many caterpillars are on the bed: one at 0, six at 2, fifteen at 4.
// Knob 3: Spiral. The angle between one leaf and the next. At -1 half a turn, so the leaves stack
// in two ranks like a fan and the alarm lights one rank; in the middle the golden angle, 137.5
// degrees, and the alarm lights every fifth and eighth leaf; at 1 a quarter turn, four ranks in a
// cross, and the alarm lights one arm.
// Knob 4: Age. How old the plants are. At -1 a tray of a dozen seedlings, each a pair of seed
// leaves and a few small true ones; in the middle six rosettes; at 1 three big ones that fill the bed.
//
// Each plant puts out a leaf every seven seconds at the spiral's angle from the last. A leaf grows
// for thirty-five seconds, lives a minute and a half, yellows and goes; when a plant has made all its leaves
// it dies and a seedling comes up in the widest gap. A caterpillar crawls to the margin of the leaf
// it likes best, the nearest one that does not taste of the alarm, and chews notches into it. A
// bite starts a wave at the wound unless the leaf fired in the last eight seconds: the wave runs
// along the midrib at about twenty LEDs a second and spreads into the blade at four, and from the
// leaf's base it goes on into each leaf of the plant that points within a set angle of the bitten
// one, weaker the wider the angle. Where it passes the leaf flares green to white and fades over a
// few seconds. The leaf is bitter for about half a minute after: its red turns violet and a thread
// of green stays in its veins.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 1800; // ticks run before the panel opens: thirty seconds
const NP = 12; // most plants
const LN = 24; // the leaves of one plant over its life: two seed leaves, then 22 true ones
const NLIFE = 22;
const NL = NP * LN;
const NBI = 8; // the notches a leaf can take before it is eaten up
const NC = 15; // most caterpillars
const NCT = [1, 3, 6, 10, 15]; // caterpillars at Larvae 0..4
const NS = 7; // a caterpillar's segments, head first
// a plant's clock, in ticks: the seed leaves alone, a leaf every PL, growing for GRW, living LIFE,
// yellowing for YEL; the seed leaves go once the sixth true leaf is out
const SPR = 300, PL = 420, GRW = 2100, LIFE = 5460, YEL = 840, COTL = SPR + 6 * PL;
const DEATH = SPR + (NLIFE - 1) * PL + LIFE + YEL;
const REFR = 480; // ticks before a leaf can fire again
// how many ticks the wave takes over a LED, times 256: along a vein, through the blade, through the air
const KV = 640, KB = 3840, KAIR = 1536, HOP = 20;
const GT = 400; // ticks a passing wave glows
const BRM = 150; // a notch's full radius, of the leaf's half width
const JLEAVE = 1200; // the bitterness that sends a caterpillar off

// the knobs' anchors at -1, 0 and 1
const DIVA = [2048, 1565, 1024]; // the angle between leaves, 4096 to the turn
const LSA = [90, 256, 420]; // how long the leaves grow, of 256
const NPA = [3072, 1536, 640]; // plants, Q8
const LRA = [768, 6144, 16384]; // how far the wave goes in the bitten leaf, LEDs Q8
const SIGA = [0, 800, 2600]; // the widest angle between leaves that share the alarm
const SAKA = [0, 240, 256]; // how strong it arrives there
const JWA = [350, 900, 2000]; // the bitterness a wave leaves in the bitten leaf
const JSA = [0, 1100, 1600]; // and in the leaves it reaches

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

// a leaf's half width along its length, of its widest, in 64 steps from base to tip: a stalk to a
// third of the way, then a spoon of a blade widest two thirds of the way out; and a seed leaf's
const HT = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 33, 56, 75, 91, 106, 120, 132, 144, 156, 166, 176, 186, 195, 203, 211, 218, 225, 231, 236, 241, 245, 249, 251, 254, 255, 256, 256, 255, 253, 251, 248, 243, 238, 232, 225, 216, 207, 195, 183, 168, 152, 132, 109, 77, 0];
const HC = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 72, 117, 143, 163, 178, 191, 202, 212, 220, 227, 233, 238, 243, 246, 249, 252, 254, 255, 256, 256, 256, 255, 253, 251, 248, 245, 241, 236, 231, 224, 217, 208, 198, 187, 173, 156, 134, 103, 0];
// how long each true leaf grows, of the longest: the first ones small, the last ones a little shorter
const HB = [120, 140, 165, 188, 208, 224, 236, 246, 252, 256, 256, 256, 256, 252, 248, 242, 236, 228, 220, 212, 204, 196];
// 65536 over a half width, in steps of an eighth of a LED, so a LED's nearness to the margin needs no division
const RT = new Int32Array(512);
for (let j = 0; j < 512; j++) RT[j] = tdiv(65536, (j << 3) + 4);

// how a passing wave glows, of 256, by the ticks since it passed: up in a fifth of a second, then
// down by a little over a hundredth each tick
const GC = new Int32Array(GT + 1);
{
  let v = 256 << 16;
  for (let t = 0; t < GT; t++) {
    if (t < 12) GC[t] = tdiv((t + 1) * 256, 12);
    else {
      GC[t] = v >> 16;
      v -= (v * 48) >> 12;
    }
  }
}

// a leaf's own colour, 0xRRGGBB, by what part of it an LED shows and how near its edge: blade,
// midrib, vein, stalk, 256 each; and how much of the green thread each part keeps, of 64
const CLT = new Int32Array(1024);
const VN = [0, 2, 1, 2];
for (let c = 0; c < 4; c++)
  for (let e = 0; e < 256; e++) {
    let r = 150 - ((e * 92) >> 8), g = 20 - ((e * 12) >> 8), b = 46 - ((e * 22) >> 8);
    if (c === 1) {
      r += 26;
      g += 10;
      b += 16;
    } else if (c === 2) {
      r = (r * 13) >> 4;
      b = (b * 14) >> 4;
    } else if (c === 3) {
      r = 74;
      g = 12;
      b = 30;
    }
    if (e >= 200) {
      const f = 256 - (e - 200) * 3;
      r = (r * f) >> 8;
      g = (g * f) >> 8;
      b = (b * f) >> 8;
    }
    CLT[(c << 8) | e] = (r << 16) | (g << 8) | b;
  }

// the glow's colour by how strong it is, green to near white, as 0xRRGGBB
const GLO = new Int32Array(256);
for (let g = 0; g < 256; g++) {
  let r, gg, b;
  if (g <= 140) {
    r = tdiv(6 * g, 140);
    gg = tdiv(200 * g, 140);
    b = tdiv(72 * g, 140);
  } else {
    const q = tdiv((g - 140) * 256, 115);
    r = 6 + ((204 * q) >> 8);
    gg = 200 + ((55 * q) >> 8);
    b = 72 + ((118 * q) >> 8);
  }
  GLO[g] = (r << 16) | (gg << 8) | b;
}

// the soil: a grain a LED from two hashed lattices, and its colour by the grain
const SG = new Int32Array(N);
{
  const hash = (a, b) => {
    let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = hash(x, y) & 255, b = hash((x >> 1) + 57, (y >> 1) + 13) & 255;
      const g = (a * 3 + b * 5) >> 3;
      SG[y * W + x] = ((8 + ((g * 12) >> 8)) << 16) | ((6 + ((g * 8) >> 8)) << 8) | (5 + ((g * 5) >> 8));
    }
}

// a caterpillar's segments, head first: radius, LEDs Q8
const RS = [380, 440, 460, 460, 440, 390, 300];

function newState() {
  return {
    // plants
    PA: new Uint8Array(NP), // growing
    PX: new Int32Array(NP), // where, LEDs Q8
    PY: new Int32Array(NP),
    PB: new Int32Array(NP), // the tick it came up
    PR: new Int32Array(NP), // which way its seed leaves point, 4096 to the turn
    PS: new Int32Array(NP), // how big it grows, of 256
    // leaves, a plant's 24 one after the other
    JT: new Int32Array(NL), // a leaf's own small turn, 4096 to the turn
    LV: new Int32Array(NL), // and its own length, of 256
    EG: new Uint8Array(NL), // eaten up or fallen
    NB: new Int32Array(NL), // notches
    BU: new Int32Array(NL * NBI), // a notch's middle, along the leaf of 256 and across it of the half width
    BV: new Int32Array(NL * NBI),
    BR: new Int32Array(NL * NBI), // and its radius, of the half width
    WT: new Int32Array(NL), // the tick of the last bite that fired
    WF: new Int32Array(NL), // where it was, along of 256 and across of the half width
    WV: new Int32Array(NL),
    WD: new Int32Array(NL), // the ticks the wave took from the wound to the midrib
    WR: new Int32Array(NL), // how far it goes in the leaf, LEDs Q8
    WI: new Int32Array(NL), // and 512 << 16 over that
    ST: new Int32Array(NL), // the tick the wave reaches the leaf's base from elsewhere
    SA: new Int32Array(NL), // and how strong, of 256
    J: new Int32Array(NL), // how bitter the leaf is, of 4096
    // a leaf's shape this tick
    LL: new Int32Array(NL), // length, LEDs Q8, 0 when the leaf is not there
    LW: new Int32Array(NL), // widest half width
    LA: new Int32Array(NL), // which way it points
    LX: new Int32Array(NL), // as a vector, Q14
    LY: new Int32Array(NL),
    LYE: new Int32Array(NL), // how yellow, of 256
    LIV: new Int32Array(NL), // 64 << 16 over the length
    LPW: new Int32Array(NL), // the stalk's half width
    LPU: new Int32Array(NL), // where the stalk ends, LEDs Q8
    LBR: new Int32Array(NL), // how bright it shows, of 256
    LCA: new Int32Array(NL), // this frame: how a leaf's red shows through its violet, brightness and yellow,
    LCR: new Int32Array(NL), // as red times LCA plus LCR, Q16
    LCG: new Int32Array(NL),
    LCB: new Int32Array(NL),
    LGF: new Int32Array(NL), // and whether its own wave shows (1), the plant's (2), any glow (4)
    // caterpillars
    CX: new Int32Array(NC * NS), // segments, LEDs Q8
    CY: new Int32Array(NC * NS),
    CK: new Int32Array(NC), // the leaf it is after, -1 none
    CM: new Int32Array(NC), // 0 crawling, 1 eating
    CT: new Int32Array(NC), // where on the leaf, along of 256
    CS: new Int32Array(NC), // and which side, -1 or 1
    CB: new Int32Array(NC), // the notch it is eating
    CP: new Int32Array(NC), // the phase of its crawl
    CG: new Int32Array(NC), // how full its gut is, of 256
    CW: new Int32Array(NC), // ticks before it looks for a leaf again
    CTX: new Int32Array(NC), // where it wanders when it has no leaf
    CTY: new Int32Array(NC),
    // the frame
    PK: new Int16Array(N), // which leaf a LED shows, -1 the soil
    PU: new Int16Array(N), // where on it, LEDs Q8 along and across
    PV: new Int16Array(N),
    PE: new Uint8Array(N), // how near the margin, of 256
    FB: new Int32Array(N), // the colour, 0xRRGGBB
    init: 0,
    acc: 0,
    rs: 1,
    tk: 0,
    nc: 0,
    np: 0,
    mx: 0,
    my: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    div: 1565,
    lf: 4096,
    lr: 6144,
    sig: 600,
    sak: 220,
    air: 0,
    jw: 900,
    js: 1100,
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

function knobs(s) {
  s.div = at3(DIVA, s.k3);
  s.lf = (4608 * at3(LSA, s.k4)) >> 8;
  s.np = (at3(NPA, s.k4) + 128) >> 8;
  s.lr = at3(LRA, s.k1);
  s.sig = at3(SIGA, s.k1);
  s.sak = at3(SAKA, s.k1);
  s.air = s.k1 > 80 ? tdiv((s.k1 - 80) * 12800, 176) : 0;
  s.jw = at3(JWA, s.k1);
  s.js = at3(JSA, s.k1);
  s.nc = NCT[(s.k2 + 128) >> 8];
}

// a seedling comes up in the widest gap between the plants growing
function sprout(s, p, born) {
  s.PA[p] = 0;
  let bx = 0, by = 0, bs = -1;
  for (let t = 0; t < 20; t++) {
    const x = (2 + rndi(s, 61)) << 8, y = (2 + rndi(s, 125)) << 8;
    let m = 2 * Math.min(x, (W << 8) - x, y, (H << 8) - y);
    for (let q = 0; q < NP; q++) {
      if (!s.PA[q]) continue;
      const dx = x - s.PX[q], dy = y - s.PY[q];
      const d = isqrt(dx * dx + dy * dy);
      if (d < m) m = d;
    }
    if (m > bs) {
      bs = m;
      bx = x;
      by = y;
    }
  }
  s.PX[p] = bx;
  s.PY[p] = by;
  s.PB[p] = born;
  s.PR[p] = rndi(s, 4096);
  s.PS[p] = 216 + rndi(s, 64);
  for (let n = 0; n < LN; n++) {
    const k = p * LN + n;
    s.JT[k] = rndi(s, 65) - 32;
    s.LV[k] = 232 + rndi(s, 49);
    s.EG[k] = 0;
    s.NB[k] = 0;
    s.WT[k] = -100000;
    s.ST[k] = -100000;
    s.SA[k] = 0;
    s.J[k] = 0;
  }
  s.PA[p] = 1;
}

function plants(s) {
  for (let p = 0; p < NP; p++) {
    if (p >= s.np) {
      s.PA[p] = 0;
      continue;
    }
    if (!s.PA[p] || s.tk - s.PB[p] >= DEATH) sprout(s, p, s.tk);
  }
}

// every leaf's shape this tick
function shape(s) {
  for (let p = 0; p < NP; p++)
    for (let n = 0; n < LN; n++) {
      const k = p * LN + n;
      s.LL[k] = 0;
      if (!s.PA[p] || s.EG[k]) continue;
      let age, lf, life, a, grw;
      if (n < 2) {
        age = s.tk - s.PB[p];
        lf = (s.lf * 60) >> 8;
        life = COTL;
        grw = 600;
        a = s.PR[p] + n * 2048;
      } else {
        age = s.tk - s.PB[p] - SPR - (n - 2) * PL;
        lf = (s.lf * HB[n - 2]) >> 8;
        life = LIFE;
        grw = GRW;
        a = s.PR[p] + 1024 + (n - 2) * s.div;
      }
      if (age < 0) continue;
      let ye = 0;
      if (age >= life) {
        ye = tdiv((age - life) * 256, YEL);
        if (ye >= 256) {
          s.EG[k] = 1;
          continue;
        }
      }
      lf = (((lf * s.PS[p]) >> 8) * s.LV[k]) >> 8;
      let gr = 256;
      if (age < grw) {
        const q = tdiv(age * 256, grw);
        gr = (q * (512 - q)) >> 8;
      }
      const L = (lf * gr) >> 8;
      if (L < 96) continue;
      a = (a + s.JT[k]) & 4095;
      const wd = (L * (n < 2 ? 120 : 80)) >> 8;
      s.LL[k] = L;
      s.LW[k] = wd;
      s.LA[k] = a;
      s.LX[k] = COS(a);
      s.LY[k] = SIN[a];
      s.LYE[k] = ye;
      s.LIV[k] = tdiv(64 << 16, L);
      const pw = (wd * 72) >> 8;
      s.LPW[k] = pw < 60 ? 60 : pw > 110 ? 110 : pw;
      s.LPU[k] = (L * (n < 2 ? 102 : 80)) >> 8;
      // the young leaves on top show brighter than the old ones under them
      s.LBR[k] = 256 - tdiv((age < life ? age : life) * 96, life);
    }
}

// a point on a leaf's margin, along of 256, on side sd, off LEDs Q8 in from the edge, into s.mx, s.my
function margin(s, k, tb, sd, off) {
  const p = (k / LN) | 0, L = s.LL[k], wd = s.LW[k], dx = s.LX[k], dy = s.LY[k];
  const u = (tb * L) >> 8;
  let hw = (((k - p * LN < 2 ? HC : HT)[tb >> 2] * wd) >> 8) - off;
  if (hw < 0) hw = 0;
  const v = sd * hw;
  s.mx = s.PX[p] + ((dx * u - dy * v) >> 14);
  s.my = s.PY[p] + ((dy * u + dx * v) >> 14);
}

// a bite at (bu, bv) on leaf k starts a wave
function fire(s, k, bu, bv) {
  const p = (k / LN) | 0, L = s.LL[k], wd = s.LW[k];
  const av = bv < 0 ? -bv : bv;
  s.WT[k] = s.tk;
  s.WF[k] = bu;
  s.WV[k] = bv;
  s.WD[k] = (((av * wd) >> 8) * KB) >> 16;
  s.WR[k] = s.lr;
  s.WI[k] = tdiv(512 << 16, s.lr);
  const j0 = s.J[k] + s.jw;
  s.J[k] = j0 > 4096 ? 4096 : j0;
  const d0 = s.WD[k] + ((((bu * L) >> 8) * KV) >> 16);
  // on into the leaves that point near the same way, through the veins they share
  if (s.sig > 0) {
    const a0 = s.LA[k];
    for (let n = 0; n < LN; n++) {
      const j = p * LN + n;
      if (j === k || s.LL[j] === 0 || s.tk - s.ST[j] < REFR) continue;
      let d = (s.LA[j] - a0) & 4095;
      if (d > 2048) d = 4096 - d;
      if (d >= s.sig) continue;
      const a = (tdiv((s.sig - d) << 8, s.sig) * s.sak) >> 8;
      if (a < 16) continue;
      s.ST[j] = s.tk + d0 + HOP;
      s.SA[j] = a;
      const jj = s.J[j] + ((a * s.js) >> 8);
      s.J[j] = jj > 4096 ? 4096 : jj;
    }
  }
  // and through the air to the plants nearby
  if (s.air > 0)
    for (let q = 0; q < NP; q++) {
      if (q === p || !s.PA[q]) continue;
      const dx = s.PX[q] - s.PX[p], dy = s.PY[q] - s.PY[p];
      const d = isqrt(dx * dx + dy * dy);
      if (d >= s.air) continue;
      const a = tdiv((s.air - d) * 220, s.air);
      if (a < 16) continue;
      const t0 = s.tk + d0 + HOP + ((d * KAIR) >> 16);
      for (let n = 0; n < LN; n++) {
        const j = q * LN + n;
        if (s.LL[j] === 0 || s.tk - s.ST[j] < REFR) continue;
        s.ST[j] = t0;
        s.SA[j] = a;
        const jj = s.J[j] + ((a * s.js) >> 8);
        s.J[j] = jj > 4096 ? 4096 : jj;
      }
    }
}

// a caterpillar picks the nearest leaf that is not bitter and not taken
function choose(s, c) {
  const hx = s.CX[c * NS], hy = s.CY[c * NS];
  let best = -1, bc = 0x7fffffff;
  for (let k = 0; k < NL; k++) {
    const L = s.LL[k];
    if (L < 640 || s.LYE[k] > 0 || s.NB[k] >= NBI) continue;
    const p = (k / LN) | 0, u = (L * 150) >> 8;
    const mx = s.PX[p] + ((s.LX[k] * u) >> 14), my = s.PY[p] + ((s.LY[k] * u) >> 14);
    let cost = ((iabs(mx - hx) + iabs(my - hy)) >> 1) + s.J[k] * 6 + rndi(s, 4096);
    for (let o = 0; o < s.nc; o++) {
      const ko = s.CK[o];
      if (o !== c && ko >= 0) cost += ko === k ? 8192 : ((ko / LN) | 0) === p ? 3072 : 0;
    }
    if (cost < bc) {
      bc = cost;
      best = k;
    }
  }
  s.CK[c] = best;
  s.CM[c] = 0;
  if (best >= 0) {
    s.CT[c] = 130 + rndi(s, 100);
    s.CS[c] = rnd(s) & 1 ? 1 : -1;
  } else {
    s.CTX[c] = (4 + rndi(s, 56)) << 8;
    s.CTY[c] = (4 + rndi(s, 120)) << 8;
    s.CW[c] = 90;
  }
}

function cats(s) {
  for (let c = 0; c < s.nc; c++) {
    const b = c * NS;
    let k = s.CK[c];
    if (k >= 0 && (s.LL[k] === 0 || s.LYE[k] > 0)) {
      k = s.CK[c] = -1;
      s.CM[c] = 0;
      s.CW[c] = 0;
    }
    if (k < 0 && --s.CW[c] <= 0) {
      choose(s, c);
      k = s.CK[c];
    }
    s.CP[c] = (s.CP[c] + 70) & 4095;
    let hx = s.CX[b], hy = s.CY[b];
    if (s.CM[c] === 1) {
      // chewing: the notch grows and the head sits in it
      const bi = k * NBI + s.CB[c];
      let br = s.BR[bi];
      if (br < BRM) s.BR[bi] = br = br + 2 > BRM ? BRM : br + 2;
      if (s.CG[c] < 256) s.CG[c] += 2;
      margin(s, k, s.CT[c] + ((SIN[(s.tk * 300 + c * 911) & 4095] * 6) >> 14), s.CS[c], (((br * s.LW[k]) >> 8) * 200) >> 8);
      hx = s.mx;
      hy = s.my;
      if (br >= BRM) {
        if (s.NB[k] >= NBI) {
          s.EG[k] = 1;
          s.CK[c] = -1;
          s.CM[c] = 0;
          s.CW[c] = 0;
        } else if (s.J[k] > JLEAVE && rnd(s) & 1) choose(s, c);
        else {
          s.CT[c] -= 34;
          if (s.CT[c] < 80) {
            s.CT[c] = 150 + rndi(s, 90);
            s.CS[c] = -s.CS[c];
          }
          s.CM[c] = 0;
        }
      }
    } else {
      if (s.CG[c] > 0 && (s.tk & 7) === 0) s.CG[c]--;
      let tx, ty;
      if (k >= 0) {
        margin(s, k, s.CT[c], s.CS[c], 64);
        tx = s.mx < 0 ? 0 : s.mx > W << 8 ? W << 8 : s.mx;
        ty = s.my < 0 ? 0 : s.my > H << 8 ? H << 8 : s.my;
      } else {
        tx = s.CTX[c];
        ty = s.CTY[c];
      }
      const dx = tx - hx, dy = ty - hy, d = isqrt(dx * dx + dy * dy);
      if (k >= 0 && d < 128) {
        // a new notch, and the wound fires unless the leaf has just fired
        if (s.NB[k] < NBI) {
          const i = s.NB[k]++, bi = k * NBI + i;
          s.CB[c] = i;
          s.BU[bi] = s.CT[c];
          s.BV[bi] = s.CS[c] * (k - ((k / LN) | 0) * LN < 2 ? HC : HT)[s.CT[c] >> 2];
          s.BR[bi] = 0;
          s.CM[c] = 1;
          if (s.tk - s.WT[k] >= REFR) fire(s, k, s.BU[bi], s.BV[bi]);
        } else {
          s.EG[k] = 1;
          s.CK[c] = -1;
          s.CW[c] = 0;
        }
      } else if (d > 0) {
        // the head goes in pulses, swaying
        const sp = (14 * (256 + (SIN[s.CP[c]] >> 6))) >> 8;
        const sw = (SIN[(s.CP[c] * 2 + c * 700) & 4095] * 3) >> 14;
        if (d <= sp) {
          hx = tx;
          hy = ty;
        } else {
          hx += tdiv(dx * sp - dy * sw, d);
          hy += tdiv(dy * sp + dx * sw, d);
        }
      }
    }
    s.CX[b] = hx < 0 ? 0 : hx > W << 8 ? W << 8 : hx;
    s.CY[b] = hy < 0 ? 0 : hy > H << 8 ? H << 8 : hy;
    // the body follows the head
    for (let i = 1; i < NS; i++) {
      const j = b + i;
      const dx = s.CX[j] - s.CX[j - 1], dy = s.CY[j] - s.CY[j - 1];
      const d = isqrt(dx * dx + dy * dy);
      const g = s.CM[c] ? 290 : 330 + ((SIN[(s.CP[c] - i * 585) & 4095] * 46) >> 14);
      if (d > g) {
        s.CX[j] = s.CX[j - 1] + tdiv(dx * g, d);
        s.CY[j] = s.CY[j - 1] + tdiv(dy * g, d);
      }
    }
  }
}

function tick(s) {
  plants(s);
  shape(s);
  if ((s.tk & 7) === 0) for (let k = 0; k < NL; k++) s.J[k] -= s.J[k] >> 8;
  cats(s);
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
  knobs(s);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let p = 0; p < s.np; p++) sprout(s, p, -(2400 + rndi(s, 10800)));
    // a caterpillar starts by each plant in turn
    for (let c = 0; c < NC; c++) {
      const p = c % s.np, a = rndi(s, 4096);
      const x = s.PX[p] + ((COS(a) * 2048) >> 14), y = s.PY[p] + ((SIN[a] * 2048) >> 14);
      for (let i = 0; i < NS; i++) {
        s.CX[c * NS + i] = x + ((COS(a) * i * 330) >> 14);
        s.CY[c * NS + i] = y + ((SIN[a] * i * 330) >> 14);
      }
      s.CK[c] = -1;
      s.CW[c] = 0;
      s.CP[c] = rndi(s, 4096);
    }
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a leaf's half width and 65536 over it, half a LED at a time along it, and which of its bites
// lie within reach of each half, a bit a bite; and how near its midrib an LED can be and still lie
// by one
const HWS = new Int32Array(80), RHS = new Int32Array(80), NM = new Int32Array(80);
let NV = 0;
const NBX = new Int32Array(NBI), NBY = new Int32Array(NBI), NR2 = new Int32Array(NBI), NE2 = new Int32Array(NBI);

// the LEDs of leaf k from u0 to u1 along it, none wider than m: which leaf each shows and where on it
function span(s, k, u0, u1, m) {
  const p = (k / LN) | 0, cx = s.PX[p], cy = s.PY[p], dx = s.LX[k], dy = s.LY[k];
  const PK = s.PK, PU = s.PU, PV = s.PV, PE = s.PE;
  const M = (m + 1) << 14;
  // its box, from the four corners
  const ax = cx + ((dx * u0) >> 14), ay = cy + ((dy * u0) >> 14), bx = cx + ((dx * u1) >> 14), by = cy + ((dy * u1) >> 14);
  const ox = ((iabs(dy) * m) >> 14) + 128, oy = ((iabs(dx) * m) >> 14) + 128;
  let x0 = ((ax < bx ? ax : bx) - ox) >> 8, x1 = ((ax > bx ? ax : bx) + ox) >> 8;
  let y0 = ((ay < by ? ay : by) - oy) >> 8, y1 = ((ay > by ? ay : by) + oy) >> 8;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  if (x0 > x1 || y0 > y1) return;
  // a row's LEDs that can fall within the part's length and width: bounds on where they lie from
  // the plant, LEDs Q16, each a start at the top row and a step a row; a leaf within four degrees
  // of upright or level is bounded that way by its box alone
  const ry0 = (y0 << 8) + 128 - cy, uo = dx >= 1024 || dx <= -1024, vo = dy >= 1024 || dy <= -1024;
  let ua = 0, ub = 0, su = 0, va = 0, vb = 0, sv = 0;
  if (uo) {
    ua = tdiv((u0 << 14) - ry0 * dy, dx) << 8;
    ub = tdiv((u1 << 14) - ry0 * dy, dx) << 8;
    su = -tdiv(dy << 16, dx);
    if (dx < 0) {
      const t = ua;
      ua = ub;
      ub = t;
    }
  }
  if (vo) {
    va = tdiv(ry0 * dx - M, dy) << 8;
    vb = tdiv(ry0 * dx + M, dy) << 8;
    sv = tdiv(dx << 16, dy);
    if (dy < 0) {
      const t = va;
      va = vb;
      vb = t;
    }
  }
  for (let y = y0; y <= y1; y++) {
    const ry = (y << 8) + 128 - cy;
    let xa = x0, xb = x1;
    if (uo) {
      const a = ((ua >> 8) + cx - 130) >> 8, b = ((ub >> 8) + cx - 126) >> 8;
      if (a > xa) xa = a;
      if (b < xb) xb = b;
      ua += su;
      ub += su;
    }
    if (vo) {
      const a = ((va >> 8) + cx - 130) >> 8, b = ((vb >> 8) + cx - 126) >> 8;
      if (a > xa) xa = a;
      if (b < xb) xb = b;
      va += sv;
      vb += sv;
    }
    const rx0 = (xa << 8) + 128 - cx;
    let ru = rx0 * dx + ry * dy, rv = ry * dx - rx0 * dy;
    for (let x = xa; x <= xb; x++, ru += dx << 8, rv -= dy << 8) {
      const u = ru >> 14;
      if (u < u0 || u >= u1) continue;
      const i = u >> 7, hw = HWS[i], v = rv >> 14, av = v < 0 ? -v : v;
      if (av > hw) continue;
      let e = (av * RHS[i]) >> 8;
      let hole = 0;
      let mk = NM[i];
      if (mk !== 0 && av > NV)
        for (let j = 0; mk !== 0; j++, mk >>= 1) {
          if ((mk & 1) === 0) continue;
          const ex = u - NBX[j], ey = v - NBY[j], d2 = ex * ex + ey * ey;
          if (d2 < NR2[j]) {
            hole = 1;
            break;
          }
          if (d2 < NE2[j]) e = 250;
        }
      if (hole) continue;
      const q = y * W + x;
      PK[q] = k;
      PU[q] = u;
      PV[q] = v;
      PE[q] = e > 255 ? 255 : e;
    }
  }
}

// the leaves, oldest first so the young ones lie on top, each as its stalk and its blade
function raster(s) {
  s.PK.fill(-1);
  for (let p = 0; p < NP; p++) {
    if (!s.PA[p]) continue;
    for (let n = 0; n < LN; n++) {
      const k = p * LN + n, L = s.LL[k];
      if (L === 0) continue;
      const wd = s.LW[k], iv = s.LIV[k], pw = s.LPW[k];
      const T = n < 2 ? HC : HT, pe = n < 2 ? 26 : 20;
      // the stalk, then the blade, each no wider than its widest half LED; the half the stalk
      // ends within counts for both
      const ni = (L >> 7) + 1, lp = (L * pe) >> 6;
      let m1 = 0, m2 = 0;
      for (let i = 0; i < ni; i++) {
        let tq = (((i << 7) + 64) * iv) >> 14;
        tq = tq > 255 ? 255 : tq;
        const ti = tq >> 2, fr = tq & 3;
        let hw = ((T[ti] + (((T[ti + 1] - T[ti]) * fr) >> 2)) * wd) >> 8;
        if (hw < pw && (ti < pe || hw > 0)) hw = pw;
        HWS[i] = hw;
        const hi = hw >> 3;
        RHS[i] = RT[hi > 511 ? 511 : hi];
        NM[i] = 0;
        if (i << 7 < lp && hw > m1) m1 = hw;
        if ((i + 1) << 7 > lp && hw > m2) m2 = hw;
      }
      const nb = s.NB[k];
      NV = 1 << 20;
      for (let j = 0; j < nb; j++) {
        const bi = k * NBI + j, r = (s.BR[bi] * wd) >> 8, re = r + 140;
        NBX[j] = (s.BU[bi] * L) >> 8;
        NBY[j] = (s.BV[bi] * wd) >> 8;
        NR2[j] = r * r;
        NE2[j] = re * re;
        const nv = iabs(NBY[j]) - re;
        if (nv < NV) NV = nv;
        let i0 = (NBX[j] - re) >> 7, i1 = (NBX[j] + re) >> 7;
        i0 = i0 < 0 ? 0 : i0;
        i1 = i1 > ni - 1 ? ni - 1 : i1;
        for (let i = i0; i <= i1; i++) NM[i] |= 1 << j;
      }
      span(s, k, 0, lp, m1);
      span(s, k, lp, L, m2);
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  raster(s);
  // each leaf's red shows through its violet, then its brightness, then its yellow: one sum a channel
  for (let k = 0; k < NL; k++) {
    if (s.LL[k] === 0) continue;
    let jv = s.J[k] >> 3;
    jv = jv > 230 ? 230 : jv;
    const lb = s.LBR[k], ye = s.LYE[k], a = ((256 - jv) * lb) >> 8, f = ((jv * lb) >> 8) * (256 - ye), y = ye << 8;
    s.LCA[k] = a * (256 - ye);
    s.LCR[k] = 92 * f + 50 * y;
    s.LCG[k] = 22 * f + 24 * y;
    s.LCB[k] = 150 * f + 8 * y;
    // a wave shows until its slowest LED has dimmed: the bite's within its reach, the plant's to
    // the leaf's far corner; with neither, only a thread a sixty-fourth of a bitter leaf's J
    const L = s.LL[k], wd = s.LW[k], pw = s.LPW[k], wt = s.tk - s.WT[k], st = s.tk - s.ST[k];
    const wo = wt < 1280 && wt < GT + s.WD[k] + ((s.WR[k] * KB) >> 16) + 1 ? 1 : 0;
    const so = st >= 0 && st < 1280 && st < GT + ((L * KV + (wd > pw ? wd : pw) * KB) >> 16) + 1 ? 2 : 0;
    s.LGF[k] = wo | so | (wo | so || s.J[k] >= 32 ? 4 : 0);
  }
  const PK = s.PK, PU = s.PU, PV = s.PV, PE = s.PE, FB = s.FB, tk = s.tk;
  for (let q = 0; q < N; q++) {
    const k = PK[q];
    if (k < 0) {
      FB[q] = SG[q];
      continue;
    }
    const u = PU[q], v = PV[q], e = PE[q], av = v < 0 ? -v : v;
    const L = s.LL[k], wd = s.LW[k];
    // chlorophyll red, darker to the margin, paler on the stalk and the veins
    const vt = ((((u - ((av * 5) >> 2)) * s.LIV[k]) >> 14) * 5) & 255;
    const cl = u < s.LPU[k] ? 3 : av < 80 ? 1 : e < 210 && vt < 48 ? 2 : 0;
    const c0 = CLT[(cl << 8) | e];
    // a bitter leaf blushes violet, an old one is darker, a dying one yellows
    const ca = s.LCA[k];
    let r = ((c0 >> 16) * ca + s.LCR[k]) >> 16;
    let g = (((c0 >> 8) & 255) * ca + s.LCG[k]) >> 16;
    let b = ((c0 & 255) * ca + s.LCB[k]) >> 16;
    const fl = s.LGF[k];
    if (fl & 4) {
      // the wave from a bite on this leaf
      let gl = 0;
      if (fl & 1) {
        const wt = tk - s.WT[k], wr = s.WR[k], s0 = (s.WF[k] * L) >> 8, vw = (s.WV[k] * wd) >> 8;
        const du = iabs(u - s0), dv = iabs(v - vw), dl = du + av;
        const via = s.WD[k] + ((du * KV + av * KB) >> 16);
        const dr = ((du > dv ? du + (dv >> 1) : dv + (du >> 1)) * KB) >> 16;
        let tau = wt - (via < dr ? via : dr);
        tau = tau >= 0 && tau < GT ? tau : GT;
        let d = wr - dl;
        d = d < 0 ? 0 : d;
        let a = (d * s.WI[k]) >> 16;
        a = a > 256 ? 256 : a;
        gl = (a * GC[tau]) >> 8;
      }
      // and the wave arriving at its base from the rest of the plant
      if (fl & 2) {
        let tau = tk - s.ST[k] - ((u * KV + av * KB) >> 16);
        tau = tau >= 0 && tau < GT ? tau : GT;
        const g2 = (s.SA[k] * GC[tau]) >> 8;
        gl = g2 > gl ? g2 : gl;
      }
      gl = av < 96 ? (gl * 5) >> 2 : gl;
      // and keeps a green thread in its veins
      let jg = (s.J[k] * VN[cl]) >> 6;
      jg = jg > 120 ? 120 : jg;
      gl = gl < jg ? jg : gl;
      gl = (gl * (256 - s.LYE[k])) >> 8;
      gl = gl > 255 ? 255 : gl;
      if (gl > 0) {
        let kk = 256 - gl * 2;
        kk = kk < 0 ? 0 : kk;
        const c = GLO[gl];
        r = ((r * kk) >> 8) + (c >> 16);
        g = ((g * kk) >> 8) + ((c >> 8) & 255);
        b = ((b * kk) >> 8) + (c & 255);
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      }
    }
    FB[q] = (r << 16) | (g << 8) | b;
  }
  // the caterpillars, tail first so the head lies on top: a straw-yellow body lit from the upper
  // left, its gut red with the leaf it has eaten, a dark head
  for (let c = 0; c < s.nc; c++) {
    const gut = s.CG[c];
    for (let i = NS - 1; i >= 0; i--) {
      const sx = s.CX[c * NS + i], sy = s.CY[c * NS + i], R = RS[i], R2 = R * R, R1 = (R - 130) * (R - 130), C2 = (R * 115) >> 8;
      const iR = tdiv(70 << 16, R), iA = tdiv(256 << 16, R2 - R1);
      let x0 = (sx - R) >> 8, x1 = (sx + R) >> 8, y0 = (sy - R) >> 8, y1 = (sy + R) >> 8;
      x0 = x0 < 0 ? 0 : x0;
      y0 = y0 < 0 ? 0 : y0;
      x1 = x1 > W - 1 ? W - 1 : x1;
      y1 = y1 > H - 1 ? H - 1 : y1;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const ex = (x << 8) + 128 - sx, ey = (y << 8) + 128 - sy, d2 = ex * ex + ey * ey;
          if (d2 >= R2) continue;
          let sh = 200 + (((-ex - ey) * iR) >> 16);
          sh = sh < 110 ? 110 : sh > 290 ? 290 : sh;
          let r, g, b;
          if (i === 0) {
            r = 54;
            g = 36;
            b = 22;
          } else {
            r = 200;
            g = 168;
            b = 64;
            if (i & 1) {
              r = (r * 27) >> 5;
              g = (g * 27) >> 5;
              b = (b * 27) >> 5;
            }
          }
          r = (r * sh) >> 8;
          g = (g * sh) >> 8;
          b = (b * sh) >> 8;
          if (i > 0 && d2 < C2 * C2) {
            const m = (gut * 200) >> 8;
            r += ((170 - r) * m) >> 8;
            g += ((22 - g) * m) >> 8;
            b += ((36 - b) * m) >> 8;
          }
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          b = b > 255 ? 255 : b;
          const q = y * W + x;
          if (d2 > R1) {
            const al = ((R2 - d2) * iA) >> 16, o = FB[q], o1 = o >> 16, o2 = (o >> 8) & 255, o3 = o & 255;
            r = o1 + (((r - o1) * al) >> 8);
            g = o2 + (((g - o2) * al) >> 8);
            b = o3 + (((b - o3) * al) >> 8);
          }
          FB[q] = (r << 16) | (g << 8) | b;
        }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = FB[y * W + x];
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
}
