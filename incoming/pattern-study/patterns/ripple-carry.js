// ===== Patternflow pattern =====
// Title:   Ripple Carry
// Family:  marblelogic
// Idea:    Steel marbles roll down a walnut board of little toggles, and the board counts them in binary. Each toggle leans one way or the other; a marble that lands on it tips it over and rolls off the end that went down. A toggle that stood at 1 tips to 0 and sends the marble on to the next toggle below, the carry; a toggle at 0 tips to 1 and drops the marble out into the gutter. So most marbles turn one or two toggles and leave, and now and then one runs a whole column, turning every amber toggle back to teal on its way down.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the binary counter of mechanical marble computers, the Digi-Comp II of 1965 and Turing Tumble, where a ball tips a two-way bit and the bit's new lean decides where the ball goes next; original, pattern round 573
// Round:   573
// ===============================
// @matrix 64x128
// @knobs Links=-1..1, Marbles=0..4, Wear=-1..1, Pitch=-1..1
//
// Knob 1: Links. How many brass rods join a toggle to its neighbour in the next column. Joined toggles turn together, a few ticks apart, so they always show the same bit. At -1 there are none and the four columns count apart. At the opening about a quarter of the joins are made at random places. At 1 every row is one long rod and the four columns show one shared count.
// Knob 2: Marbles. How many marbles go round the board: 2, 5, 10 at the opening, 18 or 32. More marbles fill the two top rails and the lift, and the count runs faster.
// Knob 3: Wear. How worn the toggles are. At -1 they sit steep and clack once against their stops. At the opening they lean a little lower, bounce once or twice, and about one strike in forty slips: the toggle tips, lets the marble go and springs back glowing red, so the count skips. At 1 they lean low, rock a long time and one strike in five slips.
// Knob 4: Pitch. How many toggles each column holds: 5, 6, 8 at the opening, 10 or 12. The column keeps its count and the board is rebuilt; marbles caught in a column drop to the bottom rail.
//
// The picture. A dark walnut board with brass rails across the top and the bottom. Marbles climb a lift up the left edge, half hidden by the frame, roll right along the top rail, drop at its end to a shorter rail below and roll back left to a gate. The gate lets them one by one into a little tree of three pale brass toggles that hands them to the four columns in turn. Each column is a ladder of short toggles, amber with a warm glow when they hold 1 and dim teal when they hold 0. A toggle flashes white-gold as it tips, so a long carry runs down a column as a trail of light, and a toggle that slipped glows red as it springs back. Brass rods join some toggles across the columns, with a boss on each joined pivot. The marbles are steel balls, lit from the top left with a warm bounce from below. Out of each column they fall down a groove to the bottom rail and roll left to the foot of the lift.
//
// The device twin, ripple-carry.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and the one random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NBM = 12; // toggles a column holds at most
const NT = 3 + 4 * NBM; // the three toggles of the tree, then the columns
const NM = 32; // marbles at most
const NLK = 3 * NBM; // links between neighbouring columns
const WARM = 3600; // ticks run before the first frame: a minute

// geometry, Q8 of a pixel
const CX = [2432, 6272, 10112, 13952]; // 9.5, 24.5, 39.5 and 54.5 px
const TRX = [32 << 8, 17 << 8, 47 << 8];
const TRY = [17 << 8, 27 << 8, 27 << 8];
const TRHL = 1152; // half length of a tree toggle, 4.5 px
const Y0 = 38 << 8, Y1 = 112 << 8; // the first and last toggle of a column
const RN = 730; // a marble rides 2.85 px above the bar's axis
const TOPY = 640; // marbles on the upper rail, 2.5 px, rolling right
const LOWY = 2432; // and on the lower rail under it, 9.5 px, rolling left to the gate
const LX = 0; // the lift up the left edge, half behind the frame
const UEND = 15744; // the end of the upper rail, 61.5 px, where marbles drop to the lower
const GATEX = 37 << 8;
const RAILY = 30848; // marbles on the bottom rail, 120.5 px
const GUTX = 1664; // a column's gutter, 6.5 px left of its toggles
const SP = 1178; // queue spacing, 4.6 px
const G = 20, VMAX = 704, V0 = 96; // falling, Q8 px a tick
const RACC = 10; // rolling along a toggle's arm
const TOPV = 256, LOWV = 256, RAILV = 358;
const LV = 128; // the lift climbs half a pixel a tick
const GATE = 10; // ticks the gate stays shut after it lets a marble go
const AACC = 900; // a tipping toggle's angular push, Q8 of a 1024th of a turn per tick
const AMIN = 1800; // a bounce slower than two pushes ends: the toggle lies on its stop
const BMAX = 6; // and so does the sixth bounce, whatever its speed
const GD = 3; // ticks a turn takes to pass along a rod
const HW = 224; // half the width of a toggle's bar, 0.875 px
const PNB = [5, 6, 8, 10, 12];
const PHL = [1408, 1280, 1152, 1024, 896];
const POOL = [2, 5, 10, 18, 32];

// marble modes and where a fall ends
const OFF = 0, LIFT = 1, TOP = 2, FALL = 3, WAIT = 4, RIDE = 5, RAIL = 6, LOW = 7;
const FT_TOG = 0, FT_GUT = 1, FT_RAIL = 2, FT_LOW = 3;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
const hash = (n) => Math.imul(n | 0, -1640531535) >>> 24; // 0..255

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1025);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
SIN[1024] = SIN[0];
const sin10 = (a) => SIN[a & 1023];
const cos10 = (a) => SIN[(a + 256) & 1023];
// square root of i << 12, so a distance in Q8 is SQT[d2 >> 12]
const SQT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) SQT[i] = isqrt(i << 12);

const tg = (c, i) => 3 + c * NBM + i;

function newState() {
  const I = (n) => new Int32Array(n);
  return {
    init: 0, acc: 0, rs: 1, T: 0, GT: 0,
    np: 10, wa: 256, ps: 2, nb: 8, A: 61, E: 92, p16: 1664, thr: 16384,
    TB: I(NT), TA: I(NT), TV: I(NT), TT: I(NT), TM: I(NT), TC: I(NT), TD: I(NT), TDB: I(NT), TDR: I(NT),
    TR: I(NT), TF: I(NT), TS: I(NT), TK: I(NT), TPX: I(NT), TPY: I(NT), THL: I(NT),
    LK: I(NLK), LA: I(NLK),
    MM: I(NM), MX: I(NM), MY: I(NM), MV: I(NM), MS: I(NM), ML: I(NM), MUX: I(NM), MUY: I(NM),
    MX0: I(NM), MY0: I(NM), MX1: I(NM), MY1: I(NM), MK: I(NM), MT: I(NM), MSD: I(NM), MRR: I(NM), MRV: I(NM),
    bg: new Uint8Array(W * H * 3), buf: new Uint8Array(W * H * 3),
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
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

const lean = (s, b) => (b ? -(s.A << 8) : (s.A << 8));

// pivots and arm lengths for the current pitch
function lay(s) {
  for (let t = 0; t < 3; t++) { s.TPX[t] = TRX[t]; s.TPY[t] = TRY[t]; s.THL[t] = TRHL; }
  const nb = s.nb;
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < NBM; i++) {
      const t = tg(c, i);
      s.TPX[t] = CX[c];
      s.TPY[t] = i < nb ? Y0 + (((Y1 - Y0) * i) / (nb - 1) | 0) : Y1;
      s.THL[t] = PHL[s.ps];
    }
  }
}

function board(s) {
  const s1 = rndi(s, 1024), s2 = rndi(s, 1024);
  const bg = s.bg;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ph = x * 40 + ((sin10(y * 3 + s1) * 30) >> 14) + ((sin10(y * 11 + x * 7 + s2) * 10) >> 14);
      const g = (sin10(ph * 3) + 16384) >> 11; // 0..16
      const n = hash(x * 131 + y * 7919) & 3;
      const o = (y * W + x) * 3;
      bg[o] = 8 + ((g * 9) >> 4) + n;
      bg[o + 1] = 5 + ((g * 7) >> 4) + (n >> 1);
      bg[o + 2] = 3 + ((g * 5) >> 4) + (n >> 1);
    }
  }
  // the gutters: a groove down the left of each column
  for (let c = 0; c < 4; c++) {
    const x = (CX[c] - GUTX) >> 8;
    for (let y = 34; y < 122; y++) {
      const o = (y * W + x) * 3;
      bg[o] = (bg[o] * 150) >> 8; bg[o + 1] = (bg[o + 1] * 150) >> 8; bg[o + 2] = (bg[o + 2] * 150) >> 8;
    }
  }
  const put = (x, y, r, g, b) => { const o = (y * W + x) * 3; bg[o] = r; bg[o + 1] = g; bg[o + 2] = b; };
  for (let x = 0; x < W; x++) { put(x, 5, 92, 66, 28); put(x, 6, 4, 3, 2); }
  for (let x = 34; x < W; x++) { put(x, 12, 92, 66, 28); put(x, 13, 4, 3, 2); }
  for (let y = 7; y < 12; y++) put(34, y, 70, 50, 22);
  for (let x = 0; x < W; x++) { put(x, 123, 92, 66, 28); put(x, 124, 4, 3, 2); }
}

function first(s) {
  s.rs = (rnd32() | 1) >>> 0;
  s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
  if (s.rs === 0) s.rs = 1;
  for (let t = 0; t < NT; t++) s.TB[t] = rnd(s) >>> 31;
  for (let l = 0; l < NLK; l++) s.LK[l] = rnd(s) >>> 16;
  board(s);
  lay(s);
  for (let t = 0; t < NT; t++) { s.TA[t] = s.TT[t] = lean(s, s.TB[t]); }
  for (let m = 0; m < NM; m++) s.MM[m] = OFF;
}

function idle(s, t) {
  return !s.TM[t] && !s.TC[t] && !s.TD[t] && !s.TR[t];
}
// a marble can land on a toggle that still rocks, not on one that carries or is about to turn
function free(s, t) {
  return !s.TC[t] && !s.TD[t] && !s.TR[t];
}

// is the toggle, or anything joined to it by a rod, carrying or about to turn
function busy(s, t) {
  if (t < 3) return !free(s, t);
  const c = ((t - 3) / NBM) | 0, i = (t - 3) % NBM;
  let lo = c, hi = c;
  while (lo > 0 && s.LA[i * 3 + lo - 1]) lo--;
  while (hi < 3 && s.LA[i * 3 + hi]) hi++;
  for (let k = lo; k <= hi; k++) if (!free(s, tg(k, i))) return true;
  return false;
}

function tip(s, t, nb, mis) {
  if (mis) s.TR[t] = 1;
  else s.TB[t] = nb;
  s.TT[t] = lean(s, nb);
  s.TM[t] = 1;
  s.TK[t] = 0;
}

function fall(s, m, x1, y1, kind, tgt) {
  const dx = x1 - s.MX[m], dy = y1 - s.MY[m];
  let L = isqrt(dx * dx + dy * dy);
  if (L < 1) L = 1;
  s.MUX[m] = ((dx * 4096) / L) | 0;
  s.MUY[m] = ((dy * 4096) / L) | 0;
  s.MS[m] = 0; s.ML[m] = L;
  s.MX0[m] = s.MX[m]; s.MY0[m] = s.MY[m]; s.MX1[m] = x1; s.MY1[m] = y1;
  s.MK[m] = kind; s.MT[m] = tgt;
  if (s.MV[m] < V0) s.MV[m] = V0;
  s.MM[m] = FALL;
}

// fall onto a toggle: aim where its arm will be
function fallTo(s, m, t) {
  const a = lean(s, s.TB[t]) >> 8;
  fall(s, m, s.TPX[t] + ((RN * sin10(a)) >> 14), s.TPY[t] - ((RN * cos10(a)) >> 14), FT_TOG, t);
}

function strike(s, t, m) {
  const b = s.TB[t], nb = b ^ 1;
  const mis = (rnd(s) & 0xffff) < s.p16 ? 1 : 0;
  tip(s, t, nb, mis);
  s.TF[t] = 256;
  s.TC[t] = m + 1;
  s.MM[m] = RIDE; s.MT[m] = t; s.MSD[m] = b ? 1 : -1; s.MRR[m] = 0; s.MRV[m] = 0; s.MV[m] = 0;
  if (t >= 3) {
    const c = ((t - 3) / NBM) | 0, i = (t - 3) % NBM;
    let lo = c, hi = c;
    while (lo > 0 && s.LA[i * 3 + lo - 1]) lo--;
    while (hi < 3 && s.LA[i * 3 + hi]) hi++;
    for (let k = lo; k <= hi; k++) {
      if (k === c) continue;
      const f = tg(k, i);
      s.TD[f] = (k > c ? k - c : c - k) * GD;
      s.TDB[f] = nb;
      s.TDR[f] = mis;
    }
  }
}

// a marble leaves the end of toggle t's arm
function leave(s, m, t) {
  s.TC[t] = 0;
  s.MV[m] = s.MRV[m];
  const sd = s.MSD[m];
  if (t === 0) fallTo(s, m, sd > 0 ? 2 : 1);
  else if (t < 3) fallTo(s, m, tg((t - 1) * 2 + (sd > 0 ? 1 : 0), 0));
  else {
    const c = ((t - 3) / NBM) | 0, i = (t - 3) % NBM;
    if (sd < 0) fall(s, m, CX[c] - GUTX, s.MY[m] + 768, FT_GUT, 0);
    else if (i + 1 < s.nb) fallTo(s, m, tg(c, i + 1));
    else fall(s, m, s.MX[m], RAILY, FT_RAIL, 0);
  }
}

function toggles(s) {
  const nb = s.nb;
  for (let q = 0; q < 3 + 4 * nb; q++) {
    const t = q < 3 ? q : tg(((q - 3) / nb) | 0, (q - 3) % nb);
    if (s.TD[t] > 0) {
      s.TD[t]--;
      if (s.TD[t] === 0) {
        if (lean(s, s.TDB[t]) !== s.TA[t]) s.TF[t] = 200;
        tip(s, t, s.TDB[t], s.TDR[t]);
      }
    }
    if (s.TM[t]) {
      const d = s.TT[t] - s.TA[t];
      if (d === 0 && s.TV[t] === 0) s.TM[t] = 0;
      else {
        s.TV[t] += d > 0 ? AACC : d < 0 ? -AACC : 0;
        s.TA[t] += s.TV[t];
        const sg = s.TT[t] > 0 ? 1 : -1;
        if ((s.TA[t] - s.TT[t]) * sg > 0) {
          s.TA[t] = s.TT[t];
          s.TV[t] = -((s.TV[t] * s.E) >> 8);
          s.TK[t]++;
          if ((s.TV[t] < AMIN && s.TV[t] > -AMIN) || s.TK[t] >= BMAX) { s.TV[t] = 0; s.TM[t] = 0; }
        }
      }
    }
    if (s.TF[t]) s.TF[t] = (s.TF[t] * 242) >> 8; // a tip glows for about a fifth of a second
    if (s.TS[t]) s.TS[t] = (s.TS[t] * 248) >> 8;
    if (!s.TM[t] && !s.TC[t] && !s.TD[t]) {
      if (s.TR[t]) {
        // a slipped toggle springs back to where it was, and glows red: the count skipped
        s.TR[t] = 0;
        s.TS[t] = 256;
        s.TT[t] = lean(s, s.TB[t]);
        s.TM[t] = 1;
        s.TK[t] = 0;
      } else {
        s.TA[t] = s.TT[t] = lean(s, s.TB[t]);
      }
    }
  }
}

// joined toggles that disagree are brought together, left to right
function sync(s) {
  for (let i = 0; i < s.nb; i++) {
    for (let c = 0; c < 3; c++) {
      if (!s.LA[i * 3 + c]) continue;
      const a = tg(c, i), b = tg(c + 1, i);
      if (s.TB[a] !== s.TB[b] && idle(s, a) && idle(s, b)) {
        tip(s, b, s.TB[a], 0);
        s.TF[b] = 160;
      }
    }
  }
}

// is the foot of the lift clear for another marble
function liftIn(s) {
  for (let j = 0; j < NM; j++) if (s.MM[j] === LIFT && s.MY[j] > RAILY - SP) return 0;
  return 1;
}

function marbles(s) {
  for (let m = 0; m < NM; m++) {
    const md = s.MM[m];
    if (md === OFF) {
      if (m < s.np && liftIn(s)) { s.MM[m] = LIFT; s.MX[m] = LX; s.MY[m] = RAILY; s.MV[m] = 0; }
    } else if (md === LIFT) {
      let lim = TOPY;
      for (let j = 0; j < NM; j++) {
        if (j !== m && s.MM[j] === LIFT && s.MY[j] < s.MY[m] && s.MY[j] + SP > lim) lim = s.MY[j] + SP;
      }
      let y = s.MY[m] - LV;
      if (y < lim) y = lim;
      if (y < s.MY[m]) s.MY[m] = y;
      if (s.MY[m] === TOPY) {
        let room = 1;
        for (let j = 0; j < NM; j++) if (s.MM[j] === TOP && s.MX[j] < LX + SP) room = 0;
        if (room) s.MM[m] = TOP;
      }
    } else if (md === TOP) {
      let lim = UEND, low = 1;
      for (let j = 0; j < NM; j++) {
        if (j !== m && s.MM[j] === TOP && s.MX[j] > s.MX[m] && s.MX[j] - SP < lim) lim = s.MX[j] - SP;
        if (s.MM[j] === FALL && s.MK[j] === FT_LOW) { low = 0; if (UEND - SP < lim) lim = UEND - SP; }
        if (s.MM[j] === LOW && s.MX[j] > UEND - SP) low = 0;
      }
      let x = s.MX[m] + TOPV;
      if (x > lim) x = lim;
      if (x > s.MX[m]) s.MX[m] = x;
      if (s.MX[m] === UEND && low) { s.MV[m] = V0; fall(s, m, UEND, LOWY, FT_LOW, 0); }
    } else if (md === LOW) {
      let lim = GATEX;
      for (let j = 0; j < NM; j++) {
        if (j !== m && s.MM[j] === LOW && s.MX[j] < s.MX[m] && s.MX[j] + SP > lim) lim = s.MX[j] + SP;
      }
      let x = s.MX[m] - LOWV;
      if (x < lim) x = lim;
      if (x < s.MX[m]) s.MX[m] = x;
    } else if (md === FALL) {
      let v = s.MV[m] + G;
      if (v > VMAX) v = VMAX;
      s.MV[m] = v;
      s.MS[m] += v;
      if (s.MS[m] >= s.ML[m]) {
        s.MX[m] = s.MX1[m]; s.MY[m] = s.MY1[m];
        const k = s.MK[m];
        if (k === FT_TOG) s.MM[m] = WAIT;
        else if (k === FT_GUT) fall(s, m, s.MX[m], RAILY, FT_RAIL, 0);
        else if (k === FT_LOW) s.MM[m] = LOW;
        else s.MM[m] = RAIL;
      } else {
        s.MX[m] = s.MX0[m] + ((s.MUX[m] * s.MS[m]) >> 12);
        s.MY[m] = s.MY0[m] + ((s.MUY[m] * s.MS[m]) >> 12);
      }
    } else if (md === WAIT) {
      if (!busy(s, s.MT[m])) strike(s, s.MT[m], m);
    } else if (md === RIDE) {
      const t = s.MT[m];
      s.MRV[m] += RACC;
      s.MRR[m] += s.MRV[m];
      const a = s.TA[t] >> 8, c = cos10(a), sn = sin10(a), r = s.MRR[m] * s.MSD[m];
      s.MX[m] = s.TPX[t] + ((r * c) >> 14) + ((RN * sn) >> 14);
      s.MY[m] = s.TPY[t] + ((r * sn) >> 14) - ((RN * c) >> 14);
      if (s.MRR[m] >= s.THL[t]) leave(s, m, t);
    } else if (md === RAIL) {
      let lim = LX;
      for (let j = 0; j < NM; j++) {
        if (j !== m && s.MM[j] === RAIL && s.MX[j] < s.MX[m] && s.MX[j] + SP > lim) lim = s.MX[j] + SP;
      }
      let x = s.MX[m] - RAILV;
      if (x < lim) x = lim;
      if (x < s.MX[m]) s.MX[m] = x;
      if (s.MX[m] === LX) {
        if (m >= s.np) s.MM[m] = OFF;
        else if (liftIn(s)) s.MM[m] = LIFT;
      }
    }
  }
}

function gate(s) {
  if (s.GT > 0) { s.GT--; return; }
  let f = -1;
  for (let m = 0; m < NM; m++) if (s.MM[m] === LOW && (f < 0 || s.MX[m] < s.MX[f])) f = m;
  if (f < 0 || s.MX[f] > GATEX + 64) return;
  if (!free(s, 0)) return;
  for (let m = 0; m < NM; m++) {
    const md = s.MM[m];
    if (s.MT[m] === 0 && (md === WAIT || md === RIDE || (md === FALL && s.MK[m] === FT_TOG))) return;
  }
  s.GT = GATE;
  s.MV[f] = V0;
  fallTo(s, f, 0);
}

function tick(s) {
  s.T++;
  sync(s);
  toggles(s);
  marbles(s);
  gate(s);
}

// the pitch changed: rebuild the columns, keep their counts, drop the marbles in them
function repitch(s) {
  lay(s);
  for (let t = 3; t < NT; t++) {
    s.TC[t] = 0; s.TM[t] = 0; s.TV[t] = 0; s.TD[t] = 0; s.TR[t] = 0; s.TS[t] = 0;
    s.TA[t] = s.TT[t] = lean(s, s.TB[t]);
  }
  for (let m = 0; m < NM; m++) {
    const md = s.MM[m];
    const inCol = ((md === WAIT || md === RIDE) && s.MT[m] >= 3) ||
      (md === FALL && (s.MK[m] === FT_GUT || (s.MK[m] === FT_TOG && s.MT[m] >= 3)));
    if (inCol) { s.MV[m] = V0; fall(s, m, s.MX[m], RAILY, FT_RAIL, 0); }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  const u = cl(kv[0], -256, 256) + 256;
  s.thr = (u * u) >> 2;
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.np = POOL[ni];
  const wa = cl(kv[2], -256, 256) + 256;
  s.wa = wa;
  s.A = 90 - ((wa * 56) >> 9);
  s.E = 60 + ((((wa * wa) >> 9) * 130) >> 9);
  s.p16 = ((((wa * wa) >> 9) * wa) >> 9) * 26;
  let ps = ((cl(kv[3], -256, 256) + 256) * 5) >> 9;
  if (ps > 4) ps = 4;
  if (!s.init) {
    s.init = 1;
    s.ps = ps; s.nb = PNB[ps];
    first(s);
    for (let l = 0; l < NLK; l++) s.LA[l] = s.LK[l] < s.thr ? 1 : 0;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  for (let l = 0; l < NLK; l++) s.LA[l] = s.LK[l] < s.thr ? 1 : 0;
  if (ps !== s.ps) {
    s.ps = ps; s.nb = PNB[ps];
    repitch(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// ---- drawing ----

function rod(buf, x0, x1, y, fl) {
  const r = 150 + (((255 - 150) * fl) >> 9), g = 108 + (((236 - 108) * fl) >> 9), b = 46 + (((190 - 46) * fl) >> 9);
  const ya = (y - 320) >> 8, yb = (y + 320) >> 8;
  for (let yy = ya; yy <= yb; yy++) {
    if (yy < 0 || yy >= H) continue;
    let dy = yy * 256 + 128 - y;
    if (dy < 0) dy = -dy;
    let cov = 176 + 128 - dy;
    if (cov <= 0) continue;
    if (cov > 256) cov = 256;
    for (let x = x0 >> 8; x < x1 >> 8; x++) {
      const o = (yy * W + x) * 3;
      buf[o] += ((r - buf[o]) * cov) >> 8;
      buf[o + 1] += ((g - buf[o + 1]) * cov) >> 8;
      buf[o + 2] += ((b - buf[o + 2]) * cov) >> 8;
    }
  }
}

// a toggle's glow, or its bar, from the distance (Q8) of each LED's centre to the bar
function bar(s, buf, t, glow, cr, cg, cb, am) {
  const px = s.TPX[t], py = s.TPY[t], hl = s.THL[t];
  const a = s.TA[t] >> 8, c = cos10(a), sn = sin10(a);
  const mg = glow ? 896 : HW + 256, reach = glow ? 768 : HW + 128;
  const rx = ((hl * (c < 0 ? -c : c)) >> 14) + mg, ry = ((hl * (sn < 0 ? -sn : sn)) >> 14) + mg;
  const xa = (px - rx) >> 8, xb = (px + rx) >> 8, ya = (py - ry) >> 8, yb = (py + ry) >> 8;
  for (let y = ya; y <= yb; y++) {
    if (y < 0 || y >= H) continue;
    const dy = y * 256 + 128 - py;
    for (let x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 256 + 128 - px;
      let al = (dx * c + dy * sn) >> 14;
      let pe = (dy * c - dx * sn) >> 14;
      if (al < 0) al = -al;
      if (pe < 0) pe = -pe;
      const ex = al - hl;
      if (pe >= reach || ex >= reach) continue;
      const d = ex > 0 ? SQT[(pe * pe + ex * ex) >> 12] : pe;
      const o = (y * W + x) * 3;
      if (glow) {
        if (d >= 768) continue;
        let gq = ((768 - d) * 85) >> 8;
        gq = (gq * gq) >> 8;
        const add = (gq * am) >> 8;
        let v = buf[o] + ((84 * add) >> 8); buf[o] = v > 255 ? 255 : v;
        v = buf[o + 1] + ((42 * add) >> 8); buf[o + 1] = v > 255 ? 255 : v;
        v = buf[o + 2] + ((8 * add) >> 8); buf[o + 2] = v > 255 ? 255 : v;
      } else {
        let cov = HW + 128 - d;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        buf[o] += ((cr - buf[o]) * cov) >> 8;
        buf[o + 1] += ((cg - buf[o + 1]) * cov) >> 8;
        buf[o + 2] += ((cb - buf[o + 2]) * cov) >> 8;
      }
    }
  }
}

function pin(buf, x, y, cov) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  buf[o] += ((190 - buf[o]) * cov) >> 8;
  buf[o + 1] += ((142 - buf[o + 1]) * cov) >> 8;
  buf[o + 2] += ((66 - buf[o + 2]) * cov) >> 8;
}

function amber(s, t) {
  const A8 = s.A << 8;
  let n = A8 - s.TA[t];
  if (n < 0) n = 0;
  if (n > 2 * A8) n = 2 * A8;
  return ((n * 128) / A8) | 0;
}

function ball(buf, mx, my) {
  const xa = (mx - 704) >> 8, xb = (mx + 704) >> 8, ya = (my - 704) >> 8, yb = (my + 704) >> 8;
  for (let y = ya; y <= yb; y++) {
    if (y < 0 || y >= H) continue;
    const dy = y * 256 + 128 - my;
    for (let x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 256 + 128 - mx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 495616) continue;
      const d = SQT[d2 >> 12];
      let cov = 704 - d;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      const nz = d2 < 331776 ? SQT[(331776 - d2) >> 12] : 0;
      let lam = ((-115 * dx - 154 * dy + 169 * nz) * 455) >> 18;
      if (lam < 0) lam = 0;
      if (lam > 256) lam = 256;
      const l2 = (lam * lam) >> 8, l4 = (l2 * l2) >> 8, l8 = (l4 * l4) >> 8, l16 = (l8 * l8) >> 8;
      let wb = dy - 64;
      wb = wb < 0 ? 0 : (wb * 3) >> 3;
      const sh = 60 + ((lam * 196) >> 8);
      let r = ((128 * sh) >> 8) + ((255 * l16) >> 8) + ((120 * wb) >> 8);
      let g = ((134 * sh) >> 8) + ((248 * l16) >> 8) + ((70 * wb) >> 8);
      let b = ((146 * sh) >> 8) + ((230 * l16) >> 8) + ((20 * wb) >> 8);
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      const o = (y * W + x) * 3;
      buf[o] += ((r - buf[o]) * cov) >> 8;
      buf[o + 1] += ((g - buf[o + 1]) * cov) >> 8;
      buf[o + 2] += ((b - buf[o + 2]) * cov) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const buf = s.buf;
  buf.set(s.bg);
  const nb = s.nb;
  for (let i = 0; i < nb; i++) {
    for (let c = 0; c < 3; c++) {
      if (!s.LA[i * 3 + c]) continue;
      const a = tg(c, i), b = tg(c + 1, i);
      rod(buf, CX[c], CX[c + 1], s.TPY[a], s.TF[a] > s.TF[b] ? s.TF[a] : s.TF[b]);
    }
  }
  const n = 3 + 4 * nb;
  for (let q = 3; q < n; q++) {
    const t = tg(((q - 3) / nb) | 0, (q - 3) % nb);
    const am = amber(s, t);
    if (am > 0) bar(s, buf, t, 1, 0, 0, 0, am);
  }
  for (let q = 0; q < n; q++) {
    const t = q < 3 ? q : tg(((q - 3) / nb) | 0, (q - 3) % nb);
    let r, g, b;
    if (t < 3) { r = 150; g = 116; b = 64; }
    else {
      const am = amber(s, t);
      r = 36 + (((250 - 36) * am) >> 8);
      g = 112 + (((160 - 112) * am) >> 8);
      b = 136 + (((50 - 136) * am) >> 8);
    }
    const f = s.TF[t];
    r += ((255 - r) * f) >> 8;
    g += ((236 - g) * f) >> 8;
    b += ((190 - b) * f) >> 8;
    const sl = s.TS[t];
    r += ((232 - r) * sl) >> 8;
    g += ((52 - g) * sl) >> 8;
    b += ((36 - b) * sl) >> 8;
    bar(s, buf, t, 0, r, g, b, 0);
    // the pivot: a pin, or the boss a rod is fixed to
    let joined = 0;
    if (t >= 3) {
      const c = ((q - 3) / nb) | 0, i = (q - 3) % nb;
      joined = (c > 0 && s.LA[i * 3 + c - 1]) || (c < 3 && s.LA[i * 3 + c]) ? 1 : 0;
    }
    const hx = s.TPX[t] >> 8, hy = s.TPY[t] >> 8;
    pin(buf, hx, hy, joined ? 220 : 160);
    if (joined) {
      pin(buf, hx - 1, hy, 120);
      pin(buf, hx + 1, hy, 120);
      pin(buf, hx, hy - 1, 120);
      pin(buf, hx, hy + 1, 120);
    }
  }
  for (let m = 0; m < NM; m++) {
    const md = s.MM[m];
    if (md === OFF) continue;
    if (s.MX[m] < -768 || s.MX[m] > (W << 8) + 768) continue;
    ball(buf, s.MX[m], s.MY[m]);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    display.setPixel(x, y, buf[o], buf[o + 1], buf[o + 2]);
  }
}
