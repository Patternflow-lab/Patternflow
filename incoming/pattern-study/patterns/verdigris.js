// ===== Patternflow pattern =====
// Title:   Verdigris
// Family:  patina
// Idea:    A copper roof is mended sheet by sheet whenever a storm tears it, and every sheet browns, blackens and greens at its own pace from the day it was laid, so the roof is a quilt whose colours give each mend's age, while the rain carries green down from the old sheets onto the new.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 585
// Round:   585
// ===============================
// @matrix 64x128
// @knobs Mends=-1..1, Courses=0..4, Rain=-1..1, Salt=-1..1
//
// Knob 1: Mends. How often storms tear the roof and how much they take. At -1 a single sheet
// now and then, so the roof is green from end to end with a pink or brown sheet here and there.
// At 1 storms come every few seconds and take wide swathes, so the roof stays mostly young copper
// with green islands where the oldest sheets hold on.
// Knob 2: Courses. The size of the sheets: 5 courses of sheets 44 LEDs wide, 7, 9 at the
// opening, 12, or 16 courses of sheets 14 LEDs wide.
// Knob 3: Rain. The weather. At -1 a dry climate where copper browns and blackens and never
// turns green, with hardly a shower. At 1 showers come often and last, the patina greens fast,
// and every shower washes green down in streaks from the old sheets onto the young ones below.
// Knob 4: Salt. What the air carries. At -1 the soot of a city: the dark years last long, the
// green when it comes is olive, and black streaks run down from under every lap. At 1 sea air:
// the dark years pass quickly, the green is turquoise, and pale salt crust blooms on the oldest
// sheets.
//
// The roof. Flat-lock sheets in courses, each course half a sheet along from the one above, the
// lower edge of every sheet folded over the course below. Under the lap of the course above lies
// a line of shadow and at the folded edge a line of light. No sheet lies quite flat: each one has
// a bulge or a twist of its own, which a fresh sheet shows to the sun and a green one hardly at
// all. The sun moves round once a minute and the bulges catch it in turn.
//
// The patina. Every sheet remembers the tick it was laid. Its colour is its age times how quickly
// the air works on it, through salmon, copper, brown, black, olive and green to a pale verdigris.
// The air works faster where water stays: the folded lower edge, the seams and the strip under
// the lap, so the green comes first as a net along the joints. Inside a sheet the rate follows a
// streaky mottle, and each sheet's copper is a little quicker or slower than its neighbour's and
// stops greening at a point of its own, so a stretch nobody has mended for years is still a quilt.
//
// The storm. Now and then the wind gets under a patch of sheets. They flap for a second and a
// half, a dark gap opening and closing under their lower edges, then peel off upward and leave
// the boards bare, with the torn edges of the sheets around the hole shining pink. After a pause
// the roofer lays new sheets from the lowest course up, each sliding down into its slot, bright
// and new.
//
// The rain. Showers come and go. While it rains the roof darkens and rivulets start under each
// lap and run down their sheet to drip off its folded edge, and when it stops the roof dries in
// patches, the laps and the seams last. Between showers the shadows of clouds come in from the
// wind's side and cross the roof, darkening it by up to half. While the roof is wet the
// water running off green copper carries some of the green with it, so streaks of green grow down
// the young sheets below the old ones, one shower at a time, until the sheet they are on is torn
// off in its turn.
//
// The device twin, verdigris.h, draws the same frames: every number is an integer, the clock
// counts 60 ticks a second and the one random generator is a xorshift seeded from two 32-bit
// draws.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const MAXSH = 128; // sheet numbers: 16 courses of 8
const NCOL = 8;
const MAXK = 16; // sheets one storm takes at most
const NDR = 64; // rivulets at once at most
const WARM = 1800; // ticks run at most before the first frame
const AMAX = 65536; // an age past this counts as this
const SHINE = 600; // ticks a new sheet takes to lose its shine
const NCO = [5, 7, 9, 12, 16]; // courses, by Courses
const SWD = [44, 31, 24, 18, 14]; // a sheet's width in LEDs
// what the roofer is doing
const P_CALM = 0, P_LIFT = 1, P_GONE = 2, P_LAY = 3;
const LT = 84, PEEL = 16, GT = 90, LAYT = 22, LAYP = 8;
// a sheet's state
const S_ON = 0, S_LIFT = 1, S_GONE = 2, S_LAY = 3;
// the knobs' tables, at -1, -1/2, 0, 1/2 and 1
const MW = [1000, 600, 320, 175, 100]; // mean ticks between storms, by Mends
const RHT = [12, 22, 34, 46, 60]; // how far down a storm reaches, LEDs
const RWT = [14, 24, 34, 46, 64]; // and how far across
const TAU = [25000, 11000, 5000, 3200, 2100]; // a sheet's mean life on the roof the pattern opens on, ticks
const CRR = [105, 225, 384, 540, 705]; // how fast the patina grows, by Rain
const PCR = [128, 190, 255, 255, 255]; // how far it gets
const SWT = [4000, 2200, 1300, 700, 360]; // mean ticks between showers
const SLN = [200, 300, 420, 600, 840]; // a shower's mean length
const DRK = [60, 90, 130, 170, 220]; // how hard it rains
const SGN = [0, 60, 140, 220, 300]; // how much green a shower carries down
const SFR = [180, 220, 256, 310, 370]; // how fast the patina grows, by Salt
const CLW = [1400, 700, 380, 220, 140]; // mean ticks between clouds, by Rain
const NCL = 3; // cloud shadows at once at most
const CLD = 120; // how much a cloud's shadow darkens the roof, 1/256

// the colours of the patina at eleven points of its 256 steps: in still air, in the soot of a
// city and in sea air
const DSAT = 56;
const KP = [0, 10, 24, 44, 70, 104, 136, 164, 190, 220, 255];
const KN = [240, 132, 88, 226, 112, 72, 196, 88, 54, 150, 66, 42, 100, 50, 36, 62, 40, 34, 50, 46, 38, 50, 70, 54, 56, 108, 86, 70, 142, 116, 98, 172, 146];
const KC = [236, 128, 84, 214, 102, 66, 170, 76, 48, 118, 54, 36, 72, 40, 30, 44, 30, 26, 38, 32, 28, 42, 48, 36, 58, 76, 54, 76, 104, 76, 102, 128, 98];
const KS = [240, 132, 88, 228, 114, 76, 200, 92, 60, 160, 74, 50, 118, 62, 46, 82, 62, 52, 62, 82, 74, 54, 108, 102, 60, 140, 132, 84, 172, 162, 132, 202, 192];

// a sine of 4096 steps, 16384 for 1, from integers (Bhaskara's rational sine)
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinF = (a) => SN[(a >> 4) & 4095];
const cosF = (a) => SN[((a >> 4) + 1024) & 4095];

function hash32(x) {
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x;
}
const hv = (seed, a, b) => hash32((Math.imul(b, 0x27d4eb2d) + Math.imul(a, 0x165667b1) + seed) >>> 0) & 255;
// value noise, 0..255, on cells 1 << bx across and 1 << by down
function vn(seed, x, y, bx, by) {
  const ix = x >> bx, iy = y >> by;
  const fx = ((x & ((1 << bx) - 1)) << 8) >> bx, fy = ((y & ((1 << by) - 1)) << 8) >> by;
  const a = hv(seed, ix, iy), b = hv(seed, ix + 1, iy), c = hv(seed, ix, iy + 1), d = hv(seed, ix + 1, iy + 1);
  const t0 = a + (((b - a) * fx) >> 8), t1 = c + (((d - c) * fx) >> 8);
  return t0 + (((t1 - t0) * fy) >> 8);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a knob's table read at v, -256..256
function tab(t, v) {
  const u = v + 256, i = u >> 7, f = u & 127;
  return i >= 4 ? t[4] : t[i] + (((t[i + 1] - t[i]) * f) >> 7);
}

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1, seed: 0, sa: 0,
    mends: 0, ni: 2, rv: 0, sv: 0, rsv: 9999, cr: 256, pc: 255, sg: 140,
    n: 9, sw: 24,
    // the roof, LED by LED: which sheet, how far down it, how the air works there, the light on it,
    // its two bulges, the streaks water takes, a speckle, and the green washed onto it
    ID: new Uint8Array(N), V: new Uint8Array(N), ER: new Uint8Array(N), SH: new Uint8Array(N),
    LA: new Int8Array(N), LB: new Int8Array(N), FL: new Uint8Array(N), SP: new Uint8Array(N),
    ST: new Uint8Array(N),
    // the sheets: when each was laid, its copper's pace, its state, and how it shows while it moves
    BI: new Int32Array(MAXSH), SR: new Int32Array(MAXSH), SC: new Int32Array(MAXSH), SS: new Uint8Array(MAXSH),
    LIM: new Int32Array(MAXSH), GAP: new Int32Array(MAXSH), FLP: new Int32Array(MAXSH),
    TB: new Int32Array(MAXSH), TR: new Int32Array(MAXSH),
    AG: new Int32Array(MAXSH), PA: new Int32Array(MAXSH), SHN: new Int32Array(MAXSH), DLK: new Int32Array(MAXSH), PK: new Int32Array(MAXSH), cs: 0, sn: 0, dryk: 256, wt2: -256,
    // the storm and the repair
    ph: P_CALM, wait: 0, pt: 0, aim: 0, CK: new Int32Array(MAXK), cn: 0, li: 0,
    // the weather
    rainT: 0, rainLen: 0, nextRain: 0, WT: 0, sc: 0, wind: 0, nextCloud: 0,
    CX: new Int32Array(NCL), CY: new Int32Array(NCL), CVX: new Int32Array(NCL), CVY: new Int32Array(NCL), CR: new Int32Array(NCL), CT: new Int32Array(NCL),
    FCX: new Int32Array(NCL), FCY: new Int32Array(NCL), FR2: new Int32Array(NCL), FK: new Int32Array(NCL), CDR: new Int32Array(W),
    DX: new Int32Array(NDR), DY: new Int32Array(NDR), DV: new Int32Array(NDR), DL: new Int32Array(NDR), DR: new Int32Array(NDR),
    // the patina's colours, and the green the rain carries
    RR: new Int32Array(256), RG: new Int32Array(256), RB: new Int32Array(256), RP: new Int32Array(256), PCT: new Int32Array(256), STR: 80, STG: 160, STB: 132,
  };
}

function buildRamp(s) {
  const sv = s.sv, a = sv < 0 ? -sv : sv, K = sv < 0 ? KC : KS;
  const kr = new Int32Array(33);
  for (let j = 0; j < 33; j++) kr[j] = KN[j] + (((K[j] - KN[j]) * a) >> 8);
  // the panel lifts saturation by 1.62, so each colour is drawn a fifth of the way to its own grey
  for (let j = 0; j < 33; j += 3) {
    const l = (kr[j] * 77 + kr[j + 1] * 150 + kr[j + 2] * 29) >> 8;
    kr[j] += ((l - kr[j]) * DSAT) >> 8;
    kr[j + 1] += ((l - kr[j + 1]) * DSAT) >> 8;
    kr[j + 2] += ((l - kr[j + 2]) * DSAT) >> 8;
  }
  for (let j = 0; j < 10; j++) {
    const p0 = KP[j], p1 = KP[j + 1];
    for (let p = p0; p <= p1; p++) {
      const f = (((p - p0) << 8) / (p1 - p0)) | 0;
      s.RR[p] = kr[j * 3] + (((kr[j * 3 + 3] - kr[j * 3]) * f) >> 8);
      s.RG[p] = kr[j * 3 + 1] + (((kr[j * 3 + 4] - kr[j * 3 + 1]) * f) >> 8);
      s.RB[p] = kr[j * 3 + 2] + (((kr[j * 3 + 5] - kr[j * 3 + 2]) * f) >> 8);
      s.RP[p] = (s.RR[p] << 16) | (s.RG[p] << 8) | s.RB[p];
    }
  }
  s.rsv = sv;
}

function stainColour(s) {
  const q = s.pc < 205 ? s.pc : 205;
  s.STR = s.RR[q];
  s.STG = s.RG[q];
  s.STB = s.RB[q];
}

// a sheet's bulge, -128..127, by its kind and where on the sheet
function lobe(t, a, b) {
  if (t === 0) return (a * 3) >> 2;
  if (t === 1) return (b * 3) >> 2;
  if (t === 2) return 80 - (((a * a + b * b) * 160) >> 15);
  return (((a * b) >> 7) * 3) >> 2;
}

// lays the roof out in courses, carrying each new sheet's age over from the old sheet under its middle
function layout(s, ni, carry) {
  const n = NCO[ni], sw = SWD[ni], gsh = (sw / 3) | 0;
  if (carry) {
    for (let r = 0; r < 16; r++) {
      let yc = ((2 * r + 1) * 64 / n) | 0;
      if (yc > H - 1) yc = H - 1;
      const sh = gsh + ((r & 1) ? sw >> 1 : 0);
      for (let c = 0; c < NCOL; c++) {
        let xc = c * sw + (sw >> 1) - sh;
        xc = xc < 0 ? 0 : xc > W - 1 ? W - 1 : xc;
        const o = s.ID[yc * W + xc], k = r * NCOL + c;
        s.TB[k] = s.SS[o] !== S_ON ? s.T : s.BI[o];
        s.TR[k] = s.SR[o];
      }
    }
    for (let k = 0; k < MAXSH; k++) {
      s.BI[k] = s.TB[k];
      s.SR[k] = s.TR[k];
      s.SS[k] = S_ON;
      s.LIM[k] = 256;
      s.GAP[k] = 0;
      s.FLP[k] = 0;
    }
    s.ph = P_CALM;
    s.wait = 60;
    s.cn = 0;
  }
  s.n = n;
  s.sw = sw;
  const sd = s.seed;
  for (let y = 0; y < H; y++) {
    const r = (y * n) >> 7;
    const v = ((y * n) & 127) << 1;
    const top = y === 0 || ((y - 1) * n) >> 7 !== r;
    const bot = y === H - 1 || ((y + 1) * n) >> 7 !== r;
    const top2 = !top && (y < 2 || ((y - 2) * n) >> 7 !== r);
    const sh = gsh + ((r & 1) ? sw >> 1 : 0);
    for (let x = 0; x < W; x++) {
      const xx = x + sh, c = (xx / sw) | 0, uu = xx - c * sw, u = ((uu << 8) / sw) | 0;
      const i = y * W + x, k = r * NCOL + c;
      s.ID[i] = k;
      s.V[i] = v;
      // how quickly the air works here: a streaky mottle, quicker where water stays
      const e0 = (vn(sd, x, y, 2, 3) * 4 + vn((sd ^ 0x9e3779b9) >>> 0, x, y, 4, 4) * 3 + vn((sd + 5) >>> 0, x, y, 0, 4)) >> 3;
      let e = 20 + ((e0 * e0) >> 8);
      if (bot) e += 80;
      else if (v >= 200) e += 40;
      if (top) e += 50;
      if (uu === 0 || uu === sw - 1) e += 60;
      else if (uu === 1 || uu === sw - 2) e += 25;
      s.ER[i] = e > 255 ? 255 : e;
      // the light: the fold catches it, the lap above shades it, the seam is a dark line with a bright one beside it
      const hk = hash32((Math.imul(k, 0x9e3779b1) + sd) >>> 0);
      const sp = (((hash32((i + Math.imul(sd, 31)) >>> 0) & 255) * 3) + vn((sd + 191) >>> 0, x, y, 2, 2) * 5) >> 3;
      let d = 128 + (hk & 15) - 8 + ((sp - 128) >> 3);
      if (bot) d += 30;
      if (top) d -= 52;
      else if (top2) d -= 24;
      if (uu === 0) d -= 40;
      else if (uu === 1) d += 16;
      // the sheet's two bulges, which the sun lights in turn
      const t1 = (hk >>> 4) & 3, t2 = (t1 + 1 + ((hk >>> 6) % 3)) & 3, am = 64 + ((hk >>> 8) & 63);
      const a = u - 128, b = v - 128;
      let la = (lobe(t1, a, b) * am) >> 7, lb = (lobe(t2, a, b) * am) >> 7;
      la = la < -127 ? -127 : la > 127 ? 127 : la;
      lb = lb < -127 ? -127 : lb > 127 ? 127 : lb;
      s.LA[i] = la;
      s.LB[i] = lb;
      // an old sheet's bulges, lit from the upper left and no longer moving with the sun
      d += ((la + lb) * 3) >> 5;
      s.SH[i] = d < 0 ? 0 : d > 255 ? 255 : d;
      // where the water runs: one LED wide streaks
      const f = vn((sd + 77) >>> 0, x, y, 0, 6);
      const fl = (f - 100) * 2;
      s.FL[i] = fl < 0 ? 0 : fl > 255 ? 255 : fl;
      // where salt crust gathers: soft patches four LEDs across with a finer edge
      s.SP[i] = (vn((sd + 191) >>> 0, x, y, 2, 2) * 3 + vn((sd + 303) >>> 0, x, y, 1, 1)) >> 2;
    }
  }
}

// how far along its patina an LED of sheet k is, 0..255
function pat(s, i, k) {
  let age = s.T - s.BI[k];
  age = age < 0 ? 0 : age > AMAX ? AMAX : age;
  const p = (((age * s.SC[k]) >> 8) * (112 + s.ER[i])) >> 12, pc = s.pc - (((255 - s.ER[i]) * 5) >> 4);
  return p > pc ? pc : p;
}

// the rain running down one column of LEDs, carrying the green of the sheets it leaves onto the ones it reaches
function stainCol(s, x, g, init) {
  let acc = 0;
  for (let y = 0; y < H; y++) {
    const i = y * W + x, k = s.ID[i];
    if (s.SS[k] !== S_ON) {
      acc = 0;
      continue;
    }
    const p = pat(s, i, k);
    const gr = p > 176 ? (p - 176) * 3 : 0;
    acc += ((gr - acc) * 24) >> 8;
    if (p < 176 && acc > 0) {
      let add = (((acc * s.FL[i]) >> 8) * g) >> 12;
      if (init) {
        let age = s.T - s.BI[k];
        age = age < 0 ? 0 : age > 4096 ? 4096 : age;
        add = (add * age) >> 8;
      }
      const t = s.ST[i] + add;
      s.ST[i] = t > 255 ? 255 : t;
    }
  }
}

// ---- the storm and the repair ----

function addSheet(s, k) {
  for (let j = 0; j < s.cn; j++) if (s.CK[j] === k) return;
  if (s.cn < MAXK) s.CK[s.cn++] = k;
}

function storm(s) {
  const hh = tab(RHT, s.mends), ww = tab(RWT, s.mends);
  const h2 = (hh >> 1) + rndi(s, hh), w2 = (ww >> 1) + rndi(s, ww);
  let x0 = rndi(s, W) - (w2 >> 1), y0 = rndi(s, H) - (h2 >> 1);
  // the first storm, the one the pattern opens on, tears the middle of the roof
  if (s.aim) {
    x0 = (W >> 2) + (x0 >> 1);
    y0 = (H >> 2) + (y0 >> 1);
    s.aim = 0;
  }
  s.cn = 0;
  for (let r = 0; r < s.n; r++) {
    const yc = ((2 * r + 1) * 64 / s.n) | 0;
    if (yc < y0 || yc >= y0 + h2) continue;
    for (let xx = x0; xx < x0 + w2; xx += 2) {
      const xc = xx < 0 ? 0 : xx > W - 1 ? W - 1 : xx;
      addSheet(s, s.ID[yc * W + xc]);
    }
  }
  if (s.cn === 0) {
    let xc = x0 + (w2 >> 1), yc = y0 + (h2 >> 1);
    xc = xc < 0 ? 0 : xc > W - 1 ? W - 1 : xc;
    yc = yc < 0 ? 0 : yc > H - 1 ? H - 1 : yc;
    addSheet(s, s.ID[yc * W + xc]);
  }
  // the wind leaves some sheets in the patch where they were
  let m = 1;
  for (let j = 1; j < s.cn; j++) if (rndi(s, 100) >= 18) s.CK[m++] = s.CK[j];
  s.cn = m;
  for (let j = 0; j < s.cn; j++) s.SS[s.CK[j]] = S_LIFT;
  s.ph = P_LIFT;
  s.pt = 0;
}

function repair(s) {
  if (s.ph === P_CALM) {
    if (--s.wait <= 0) storm(s);
    return;
  }
  s.pt++;
  if (s.ph === P_LIFT) {
    const env = s.pt >= 48 ? 256 : ((s.pt << 8) / 48) | 0;
    for (let j = 0; j < s.cn; j++) {
      const k = s.CK[j];
      const w = sinF((Math.imul(s.T, 2400) + Math.imul(k, 11000)) | 0);
      s.GAP[k] = (env * (48 + (w >> 9))) >> 8;
      s.FLP[k] = (env * (w >> 8)) >> 8;
      s.LIM[k] = s.pt > LT - PEEL ? 256 - (s.pt - (LT - PEEL)) * 16 : 256;
    }
    if (s.pt >= LT) {
      for (let j = 0; j < s.cn; j++) {
        const k = s.CK[j];
        s.SS[k] = S_GONE;
        s.LIM[k] = 0;
        s.GAP[k] = 0;
        s.FLP[k] = 0;
      }
      s.ph = P_GONE;
      s.pt = 0;
    }
    return;
  }
  if (s.ph === P_GONE) {
    if (s.pt >= GT) {
      // the roofer works from the lowest course up, and along each course from the left
      for (let j = 1; j < s.cn; j++) {
        const k = s.CK[j], key = (15 - (k >> 3)) * 8 + (k & 7);
        let q = j - 1;
        while (q >= 0 && (15 - (s.CK[q] >> 3)) * 8 + (s.CK[q] & 7) > key) {
          s.CK[q + 1] = s.CK[q];
          q--;
        }
        s.CK[q + 1] = k;
      }
      s.ph = P_LAY;
      s.pt = 0;
      s.li = 0;
    }
    return;
  }
  // laying: each sheet slides down into its slot, then a pause while the seams are folded
  const k = s.CK[s.li];
  if (s.pt <= LAYT) {
    if (s.pt === 1) {
      // a new sheet, new copper
      s.SS[k] = S_LAY;
      s.BI[k] = s.T;
      s.SR[k] = 200 + rndi(s, 112);
      s.SC[k] = (s.SR[k] * s.cr) >> 8;
      for (let i = 0; i < N; i++) if (s.ID[i] === k) s.ST[i] = 0;
    }
    s.LIM[k] = ((s.pt << 8) / LAYT) | 0;
    if (s.pt === LAYT) {
      s.SS[k] = S_ON;
      s.LIM[k] = 256;
    }
  } else if (s.pt >= LAYT + LAYP) {
    s.li++;
    s.pt = 0;
    if (s.li >= s.cn) {
      s.ph = P_CALM;
      const mw = tab(MW, s.mends);
      s.wait = (mw >> 1) + rndi(s, mw);
      s.cn = 0;
    }
  }
}

// ---- the weather ----

function weather(s) {
  if (s.rainT > 0) {
    s.rainT--;
    const up = (s.rainLen - s.rainT) * 8, down = s.rainT * 8;
    let I = up < down ? up : down;
    if (I > 256) I = 256;
    if (s.WT < I) s.WT = s.WT + 6 > I ? I : s.WT + 6;
    const dk = (I * tab(DRK, s.rv)) >> 8;
    for (let a = 0; a < 2; a++) {
      if (rndi(s, 256) < dk) {
        for (let d = 0; d < NDR; d++) {
          if (s.DL[d] > 0) continue;
          // a rivulet starts under the lap at the top of a course and runs down its sheet
          const r = rndi(s, s.n);
          s.DX[d] = rndi(s, W);
          s.DY[d] = (((r * H + s.n - 1) / s.n) | 0) << 8;
          s.DV[d] = 40 + rndi(s, 70);
          s.DL[d] = 1;
          s.DR[d] = r;
          break;
        }
      }
    }
  } else {
    if (s.WT > 0) s.WT--;
    if (--s.nextRain <= 0) {
      const sl = tab(SLN, s.rv), swt = tab(SWT, s.rv);
      s.rainLen = (sl >> 1) + rndi(s, sl);
      s.rainT = s.rainLen;
      s.nextRain = (swt >> 1) + rndi(s, swt);
    }
  }
  // a cloud's shadow comes in from the wind's side, a disc of 28 to 75 LEDs across the roof
  if (--s.nextCloud <= 0) {
    const cw = tab(CLW, s.rv);
    s.nextCloud = (cw >> 1) + rndi(s, cw);
    for (let c = 0; c < NCL; c++) {
      if (s.CT[c] > 0) continue;
      const a = s.wind + rndi(s, 12000) - 6000;
      const r = 28 + rndi(s, 48), sp = 70 + rndi(s, 90);
      const ca = cosF(a), sa = sinF(a);
      const dist = r + 72, lat = rndi(s, 96) - 48;
      s.CX[c] = (32 << 8) - ((ca * dist) >> 6) - ((sa * lat) >> 6);
      s.CY[c] = (64 << 8) - ((sa * dist) >> 6) + ((ca * lat) >> 6);
      s.CVX[c] = (ca * sp) >> 14;
      s.CVY[c] = (sa * sp) >> 14;
      s.CR[c] = r;
      s.CT[c] = (((2 * dist) << 8) / sp) | 0;
      break;
    }
  }
  for (let c = 0; c < NCL; c++) {
    if (s.CT[c] <= 0) continue;
    s.CX[c] += s.CVX[c];
    s.CY[c] += s.CVY[c];
    s.CT[c]--;
  }
  for (let d = 0; d < NDR; d++) {
    if (s.DL[d] <= 0) continue;
    s.DY[d] += s.DV[d];
    // and drips off the sheet's folded edge
    const y = s.DY[d] >> 8;
    if (y >= H || (y * s.n) >> 7 !== s.DR[d]) s.DL[d] = 0;
  }
  if (s.WT > 160 && s.sg > 0) {
    stainCol(s, s.sc, s.sg, false);
    s.sc = (s.sc + 1) & 63;
    stainCol(s, s.sc, s.sg, false);
    s.sc = (s.sc + 1) & 63;
  }
}

// how many LEDs belong to sheets in state st
function count(s, st) {
  let c = 0;
  for (let i = 0; i < N; i++) if (s.SS[s.ID[i]] === st) c++;
  return c;
}

function tick(s) {
  s.T++;
  s.sa = (s.sa + 18) & 65535;
  weather(s);
  repair(s);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.mends = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.rv = cl(kv[2], -256, 256);
  s.sv = cl(kv[3], -256, 256);
  s.pc = tab(PCR, s.rv);
  s.sg = tab(SGN, s.rv);
  s.cr = (tab(CRR, s.rv) * tab(SFR, s.sv)) >> 8;
  if (s.sv !== s.rsv) buildRamp(s);
  stainColour(s);
  if (s.init && ni !== s.ni) {
    s.ni = ni;
    layout(s, ni, true);
  }
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.seed = rnd(s);
    s.ni = ni;
    layout(s, ni, false);
    // a roof already old: each sheet's age drawn from the spread a roof mended at this pace settles to
    const step = tab(TAU, s.mends) >> 6;
    for (let k = 0; k < MAXSH; k++) {
      let a = rndi(s, step + 1);
      while (rndi(s, 64) !== 0 && a < AMAX) a += step;
      s.BI[k] = -a;
      s.SR[k] = 200 + rndi(s, 112);
      s.SS[k] = S_ON;
      s.LIM[k] = 256;
    }
    for (let k = 0; k < MAXSH; k++) s.SC[k] = (s.SR[k] * s.cr) >> 8;
    // the green the rains have already carried down
    for (let x = 0; x < W; x++) stainCol(s, x, s.sg, true);
    s.nextRain = rndi(s, tab(SWT, s.rv));
    s.wind = rndi(s, 65536);
    s.nextCloud = rndi(s, tab(CLW, s.rv));
    s.ph = P_CALM;
    s.wait = 20 + rndi(s, 40);
    s.aim = 1;
    // run until the wind is under a patch of 600 LEDs or more, so the first seconds show it torn off and the roofer starting
    for (let t = 0; t < WARM; t++) {
      tick(s);
      if (s.ph === P_LIFT && s.pt === 60 && count(s, S_LIFT) >= 600) break;
    }
  }
  for (let k = 0; k < MAXSH; k++) s.SC[k] = (s.SR[k] * s.cr) >> 8;
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

const DKR = 112, DKG = 82, DKB = 56; // the boards under the copper
const RIMR = 226, RIMG = 136, RIMB = 92; // a torn edge
const SKR = 206, SKG = 212, SKB = 220; // the sky in a rivulet
const HIR = 255, HIG = 226, HIB = 196; // the sun on new copper
const CRR2 = 208, CRG2 = 230, CRB2 = 222; // salt crust
const OVT = [200, 150, 110, 76, 48, 24]; // a rivulet's head and tail

// what a frame shares: the sun, how wet the roof is, and each sheet's age, patina pace and shine
function frameConsts(s) {
  // how far the patina gets, LED by LED: the less the air works on a spot, the sooner it stops
  for (let e = 0; e < 256; e++) s.PCT[e] = s.pc - (((255 - e) * 5) >> 4);
  s.cs = cosF(s.sa);
  s.sn = sinF(s.sa);
  s.dryk = 256 - s.WT;
  s.wt2 = s.WT * 2 - 256;
  for (let k = 0; k < MAXSH; k++) {
    let age = s.T - s.BI[k];
    age = age < 0 ? 0 : age > AMAX ? AMAX : age;
    s.AG[k] = age;
    s.PA[k] = (age * s.SC[k]) >> 8;
    s.SHN[k] = age < SHINE ? 256 - (((age << 8) / SHINE) | 0) : 0;
    s.DLK[k] = (s.SHN[k] * 176) >> 8;
    // each sheet's metal stops greening at its own point, so old sheets stay a quilt
    s.PK[k] = (s.SR[k] * 13) & 31;
  }
  for (let c = 0; c < NCL; c++) {
    if (s.CT[c] <= 0) {
      s.FR2[c] = 0;
      continue;
    }
    const r = s.CR[c], e = ((r / 3) | 0) + 4;
    s.FCX[c] = s.CX[c] >> 8;
    s.FCY[c] = s.CY[c] >> 8;
    s.FR2[c] = r * r;
    s.FK[c] = ((256 << 16) / (2 * r * e)) | 0;
  }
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

// how deep in cloud shadow an LED is, 0..256
function cloud(s, x, y) {
  let sh = 0;
  for (let c = 0; c < NCL; c++) {
    const r2 = s.FR2[c];
    if (!r2) continue;
    const dx = x - s.FCX[c], dy = y - s.FCY[c], d2 = dx * dx + dy * dy;
    if (d2 < r2) {
      const f = ((r2 - d2) * s.FK[c]) >> 16;
      sh += f > 256 ? 256 : f;
    }
  }
  return sh > 256 ? 256 : sh;
}

// the colour of one LED, r << 16 | g << 8 | b
function shade(s, i, x, y, cd) {
  const k = s.ID[i], moving = s.SS[k] !== S_ON;
  let r, g, b, v = 0, lim = 256;
  // a sheet lifting, gone or sliding in: the boards where it is not, its shadow under its lifted edge
  if (moving) {
    v = s.V[i];
    lim = s.LIM[k];
  }
  if (v >= lim) {
    // the boards: planks four LEDs high, each its own tone, with a dark line between them
    const ph = hash32((Math.imul(y >> 2, 0x51ed27) + s.seed) >>> 0);
    let tone = 150 + (ph & 63) + (hash32((i ^ s.seed) >>> 0) & 31);
    if ((y & 3) === 3) tone = (tone * 110) >> 8;
    tone = (tone * cd) >> 8;
    r = (DKR * tone) >> 8;
    g = (DKG * tone) >> 8;
    b = (DKB * tone) >> 8;
    // the torn edges of the sheets still on the roof
    if (s.SS[k] === S_GONE) {
      let rim = 0;
      if (x > 0 && s.SS[s.ID[i - 1]] <= S_LIFT) rim = 1;
      else if (x < W - 1 && s.SS[s.ID[i + 1]] <= S_LIFT) rim = 1;
      else if (y > 0 && s.SS[s.ID[i - W]] <= S_LIFT) rim = 1;
      else if (y < H - 1 && s.SS[s.ID[i + W]] <= S_LIFT) rim = 1;
      if (rim) {
        r += ((RIMR - r) * 180) >> 8;
        g += ((RIMG - g) * 180) >> 8;
        b += ((RIMB - b) * 180) >> 8;
      }
    }
    return (r << 16) | (g << 8) | b;
  }
  if (moving && s.GAP[k] > 0 && v + s.GAP[k] >= lim) return (22 << 16) | (17 << 8) | 14; // under a lifting sheet
  const er = s.ER[i];
  let p = (s.PA[k] * (112 + er)) >> 12;
  const pc = s.PCT[er] - s.PK[k];
  if (p > pc) p = pc;
  const rp = s.RP[p];
  r = rp >> 16;
  g = (rp >> 8) & 255;
  b = rp & 255;
  // green washed down from above
  const st = s.ST[i];
  if (st && p < 200) {
    const a = (st * 150) >> 8;
    r += ((s.STR - r) * a) >> 8;
    g += ((s.STG - g) * a) >> 8;
    b += ((s.STB - b) * a) >> 8;
  }
  const sv = s.sv;
  // sea air: salt crust on the oldest copper
  if (sv > 24 && p > 190) {
    const c = s.SP[i] + (p - 190) * 2 - 215;
    if (c > 0) {
      let a = (c * 6 * sv) >> 8;
      if (a > 200) a = 200;
      r += ((CRR2 - r) * a) >> 8;
      g += ((CRG2 - g) * a) >> 8;
      b += ((CRB2 - b) * a) >> 8;
    }
  }
  // city air: soot runs down from under the lap above
  const age = sv < -24 ? s.AG[k] : 0;
  if (age > 200) {
    let a = (((s.FL[i] * (256 - s.V[i])) >> 8) * -sv) >> 8;
    const ag = age > 1736 ? 2048 : (age - 200) * 4 / 3 | 0;
    a = (a * ag) >> 11;
    r -= (r * a * 3) >> 10;
    g -= (g * a * 3) >> 10;
    b -= (b * a * 3) >> 10;
  }
  // the light
  const shine = s.SHN[k];
  let m = s.SH[i] + 128, lob = 0;
  if (cd !== 256) m = (m * cd) >> 8;
  // a new sheet's bulges catch the sun as it goes round
  if (shine > 0) {
    lob = (s.LA[i] * s.cs + s.LB[i] * s.sn) >> 14;
    m = (m * (256 + ((lob * s.DLK[k]) >> 8))) >> 8;
  }
  if (moving) {
    m = (m * (256 + s.FLP[k])) >> 8;
    if (lim < 256 && v + 24 >= lim) m += 60;
  }
  if (s.WT > 0) {
    let wl = s.wt2 + er;
    wl = wl < 0 ? 0 : wl > 256 ? 256 : wl;
    m = (m * (256 - ((wl * 60) >> 8))) >> 8;
  }
  r = (r * m) >> 8;
  g = (g * m) >> 8;
  b = (b * m) >> 8;
  if (shine > 0 && lob > 8 && cd > 170) {
    const sp = (((((shine * (lob - 8)) >> 7) * s.dryk) >> 8) * (cd - (256 - cd) * 2)) >> 8;
    r += ((HIR - r) * sp) >> 9;
    g += ((HIG - g) * sp) >> 9;
    b += ((HIB - b) * sp) >> 9;
  }
  // every blend above stays between its ends and every factor is positive, so only the top needs a clamp
  if (r > 255) r = 255;
  if (g > 255) g = 255;
  if (b > 255) b = 255;
  return (r << 16) | (g << 8) | b;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  frameConsts(s);
  for (let y = 0; y < H; y++) {
    // the clouds' shadows on this row, LED by LED over the stretch each one covers; CDR is clear
    // between rows
    const CDR = s.CDR;
    let x0 = W, x1 = -1;
    for (let c = 0; c < NCL; c++) {
      const r2 = s.FR2[c];
      if (!r2) continue;
      const dy = y - s.FCY[c], q0 = r2 - dy * dy;
      if (q0 <= 0) continue;
      const hw = isqrt(q0 - 1), cx = s.FCX[c], fk = s.FK[c];
      let a = cx - hw, b = cx + hw;
      if (a < 0) a = 0;
      if (b > W - 1) b = W - 1;
      if (a > b) continue;
      if (a < x0) x0 = a;
      if (b > x1) x1 = b;
      let dx = a - cx, q = q0 - dx * dx;
      for (let x = a; x <= b; x++) {
        const f = (q * fk) >> 16;
        CDR[x] += f > 256 ? 256 : f;
        q -= 2 * dx + 1;
        dx++;
      }
    }
    for (let x = 0; x < W; x++) {
      let cd = 256;
      if (x >= x0 && x <= x1) {
        const sh = CDR[x] > 256 ? 256 : CDR[x];
        cd = 256 - ((sh * CLD) >> 8);
      }
      const c = shade(s, y * W + x, x, y, cd);
      display.setPixel(x, y, c >>> 16, (c >>> 8) & 255, c & 255);
    }
    for (let x = x0; x <= x1; x++) CDR[x] = 0;
  }
  // the rivulets, drawn again over the roof with their tails
  for (let d = 0; d < NDR; d++) {
    if (s.DL[d] <= 0) continue;
    const x = s.DX[d], y0 = s.DY[d] >> 8;
    for (let j = 0; j < 6; j++) {
      const y = y0 - j;
      if (y < 0 || y >= H || (y * s.n) >> 7 !== s.DR[d]) continue;
      const c = shade(s, y * W + x, x, y, 256 - ((cloud(s, x, y) * CLD) >> 8)), o3 = OVT[j] * 3;
      let r = c >>> 16, g = (c >>> 8) & 255, b = c & 255;
      r += ((SKR - r) * o3) >> 10;
      g += ((SKG - g) * o3) >> 10;
      b += ((SKB - b) * o3) >> 10;
      display.setPixel(x, y, r, g, b);
    }
  }
}
