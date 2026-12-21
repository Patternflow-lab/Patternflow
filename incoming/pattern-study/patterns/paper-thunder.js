// ===== Patternflow pattern =====
// Title:   Paper Thunder
// Family:  firecracker
// Idea:    Strings of firecrackers hang from a beam at night and, lit at the bottom, bang their way up the braid one cracker after another, each crack flashing the smoke and the street with light and tearing its red paper into shreds that drift down and bank up on the ground, while the next string is hung and lit.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the braided strings of small firecrackers set off at the new year and at weddings in China and Korea, lit from the bottom so the fuse climbs the braid; original, pattern round 616
// Round:   616
// ===============================
// @matrix 64x128
// @knobs Braid=-1..1, Strings=0..4, Wind=-1..1, Smoke=-1..1
//
// Knob 1: Braid. How the crackers are tied. At -1 a short string of fat crackers that go off one
// by one with big flashes and tall puffs of smoke; in the middle the usual braid, about ten
// cracks a second; at 1 a long braid of tiny crackers that runs up in a roar of small flashes.
// Knob 2: Strings. How many strings hang from the beam: one at 0, three in the middle, five at 4.
// Knob 3: Wind. At -1 still air: the smoke climbs straight and pools under the beam and the paper
// falls straight down in a heap under each string; in the middle a breeze that turns from one way
// down the street to the other; at 1 a gusty wind that swings the strings, streams the smoke
// sideways and blows the paper along the street and up off it again.
// Knob 4: Smoke. At -1 dry powder that leaves little smoke, so each flash stands on the dark; at 1
// thick smoke that hangs for a minute, glows orange with every crack, and from 0.25 up drifts in
// front of the strings until they show grey through it.
//
// The panel is a shuttered shop front with a beam along the top and the street at the bottom. A
// shop window across the street lights it faintly, most in the middle. The strings hang from hooks
// on the beam. A string unrolls, hangs a while, and someone off the panel brings a glowing punk to
// its bottom end; the fuse spits and the crackers go off from the bottom up, each one a flash that
// lights everything near it, a spray of sparks, a puff of smoke and a handful of paper shreds. Now
// and then a cracker is thrown off unburnt and lies in the street, and some of those go off there
// later. The smoke rises, drifts with the wind and collects under the beam; the shreds tumble down,
// glinting as they turn toward a flash, and bank up on the street, where gusts lift them again. The
// lighter comes in bursts and lulls, and once in a while lights every waiting string at once.
//
// The device twin, paper-thunder.h, draws the same frames: every number is an integer, the sine
// is Bhaskara's in integers and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 2400; // ticks the night runs before the panel opens: eighty seconds
const EY = 6; // the first row under the beam
const GY = 116; // the first row of the street
const NHK = 5; // hooks
const NC = 80; // crackers on a string at most
const NP = 320; // paper shreds in the air at most
const NF = 40; // flashes at most
const NL = 16; // loose crackers at most
const NK = 48; // sparks at most
const SW = 32, SH = 64, SN = SW * SH; // the smoke, a cell for two by two LEDs
const LW = 17, LH = 33; // the light, a lattice point every four LEDs
const DG1 = 1611930, DG2 = 993651; // the breeze's two waves: a turn in 89 and in 144 seconds
const DPA = 1034437; // the lighter's pace: a turn in 138 seconds
const SLOPE = 110; // a cracker hangs down this much a column, of 256
const CREEP = 70; // how fast the wind moves the paper along the street
const FULL = 16384; // smoke this thick takes no more from below

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const abs = (v) => (v < 0 ? -v : v);
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Braid
const A_LEN = [8, 5, 3]; // a cracker's length, LEDs
const A_THK = [3, 3, 2]; // and its thickness
const A_PIT = [768, 384, 256]; // rows from one cracker to the next, Q8
const A_CNT = [16, 40, 72]; // crackers on a string, before the spread
const A_GAP = [2304, 768, 320]; // ticks from one crack to the next, Q8
const A_FR = [10, 6, 4]; // a flash's radius, LEDs
const A_FI = [360, 270, 190]; // and its light
const A_PAP = [6, 3, 1]; // shreds a crack throws
const A_SPN = [6, 4, 3]; // sparks a crack throws
const A_PUF = [20000, 11000, 5000]; // smoke a crack makes
// Wind
const A_WB = [0, 0, 60]; // the steady wind, Q8 LEDs a tick, to the right
const A_WG = [0, 44, 120]; // the breeze on top of it, either way
const A_SWA = [0, 80, 300]; // how far a string's end swings, Q8 LEDs
// Smoke
const A_SK = [60, 400, 900]; // smoke a crack makes, of 256
const A_SDC = [700, 80, 20]; // how fast it thins, of 65536 a tick
const VEIL = 160; // how much of the smoke hangs in front of the strings at Smoke 1, of 256; none below 0.25

const AMC = [255, 196, 140]; // the lamp's light, of 255 a channel
const SKC = [70, 96, 170]; // the night sky's, from above
const FLC = [255, 228, 186]; // a flash's
const SMA = [176, 168, 158]; // the smoke's colour
// paper: red, a fold of red, gold, buff
const PCOL = [[204, 30, 26], [140, 18, 16], [214, 172, 70], [176, 146, 104]];

// sine, Q14, 1024 steps a turn: Bhaskara I's approximation, in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  const v = Math.floor((65536 * p) / (327680 - p));
  SIN[i] = v;
  SIN[i + 512] = -v;
}

// a fixed generator for the textures, the same as the device's
let trs = 0x2545f491;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}
// eased steps between lattice points eight LEDs apart
const SS8 = new Int32Array(8);
for (let i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
// a 64 by 64 tile of value noise on an 8 by 8 lattice
const NT = new Uint8Array(4096);
{
  const L = new Int32Array(64);
  for (let i = 0; i < 64; i++) L[i] = trnd() & 255;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
      const a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
      const c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
      const t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
      NT[y * 64 + x] = t + (((u - t) * fy) >> 8);
    }
}
// what each LED is made of, the lamp's light on it, and the grain of the paper on the street
const ALB = new Uint8Array(N * 3);
const AL = new Int32Array(N * 3); // the lamp's and the sky's light on each LED, of 256 a channel
const PTX = new Uint8Array(N);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const p = y * W + x, o = p * 3;
    const n = NT[(y & 63) * 64 + x], g = NT[((y >> 2) & 63) * 64 + ((x * 5) & 63)];
    let r, gg, b;
    if (y < 2) (r = 36), (gg = 30), (b = 32);
    else if (y < EY) {
      // the beam
      const k = 200 + ((NT[((y * 9) & 63) * 64 + ((x * 2) & 63)] - 128) >> 2);
      r = (110 * k) >> 8;
      gg = (70 * k) >> 8;
      b = (44 * k) >> 8;
      if (y === EY - 1) (r = (r * 3) >> 2), (gg = (gg * 3) >> 2), (b = (b * 3) >> 2);
    } else if (y < GY - 12) {
      // a dark plastered wall
      const k = 196 + ((n - 128) >> 2) + ((g - 128) >> 3);
      r = (62 * k) >> 8;
      gg = (68 * k) >> 8;
      b = (74 * k) >> 8;
    } else if (y < GY) {
      // the stone plinth
      const v = y - (GY - 12), row = (v / 6) | 0, u = (x + row * 5) % 11;
      if (v % 6 === 5 || u === 0) (r = 54), (gg = 50), (b = 46);
      else {
        const k = 200 + ((n - 128) >> 2);
        r = (128 * k) >> 8;
        gg = (120 * k) >> 8;
        b = (108 * k) >> 8;
      }
      if (v === 0) (r = 40), (gg = 36), (b = 32);
    } else {
      // the street: setts in staggered rows
      const v = y - GY, row = (v / 4) | 0, u = (x + row * 4) % 8;
      if (v % 4 === 3 || u === 0) (r = 50), (gg = 48), (b = 46);
      else {
        const k = 190 + ((n - 128) >> 2) + (((NT[((row * 7) & 63) * 64 + (((x + row * 4) >> 3) * 9 & 63)]) - 128) >> 2);
        r = (118 * k) >> 8;
        gg = (112 * k) >> 8;
        b = (104 * k) >> 8;
      }
    }
    ALB[o] = c8(r);
    ALB[o + 1] = c8(gg);
    ALB[o + 2] = c8(b);
    // a shop window across the street lights the front, most in the middle
    const dx = x - 30, dy = y - 76;
    const d2 = dx * dx * 4 + dy * dy;
    const lamp = 40 + tdiv(150 * 4000, 4000 + (d2 >> 1));
    const sky = y < EY ? 20 : y < GY ? 40 + ((GY - y) >> 2) : 60;
    for (let c = 0; c < 3; c++) AL[o + c] = (lamp * AMC[c] + sky * SKC[c]) >> 8;
    PTX[p] = (NT[((y * 3) & 63) * 64 + ((x * 3 + y) & 63)] + (trnd() & 127)) >> 1;
  }
// which of the four papers lies where on the street: a shred two LEDs long, every other row moved one along
const PCK = new Uint8Array(33 * 32);
for (let i = 0; i < 33 * 32; i++) {
  const r = trnd() & 15;
  PCK[i] = r < 9 ? 0 : r < 12 ? 1 : r < 14 ? 2 : 3;
}
// the light of a flash at a distance: index d squared over 16, of 256
const LT = new Int32Array(1281);
for (let i = 0; i <= 1280; i++) LT[i] = tdiv(256 * 160, 160 + i * 16);
// a flash's own glow, by its heat of 255: white, then yellow, orange and red
const FC = new Uint8Array(256 * 3);
for (let e = 0; e < 256; e++) {
  let r, g, b;
  if (e > 170) (r = 255), (g = 238 + (((e - 170) * 17) >> 7)), (b = 150 + (((e - 170) * 90) >> 7));
  else if (e > 90) (r = 255), (g = 150 + (((e - 90) * 88) / 80) | 0), (b = 40 + (((e - 90) * 110) / 80) | 0);
  else (r = (e * 255) / 90 | 0), (g = (e * 150) / 90 | 0), (b = (e * 40) / 90 | 0);
  FC[e * 3] = r;
  FC[e * 3 + 1] = c8(g);
  FC[e * 3 + 2] = c8(b);
}
// a flash's glow by its distance: index d squared of 256 times its radius squared. A small hot
// core and a long orange skirt that comes down to nothing at the radius
const FP = new Int32Array(257);
for (let i = 0; i <= 256; i++) FP[i] = tdiv(256 * 16, 16 + i) - tdiv(15 * i, 256);
// how much a cell of smoke hides, by its density over 16
const OP = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) OP[i] = tdiv(240 * i, i + 100);

function newState() {
  return {
    init: 0, acc: 0, rs: 1, ks: 1, tc: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    nh: 3, g1: 0, g2: 0, pa: 0, wnd: 0,
    HX: new Int32Array(NHK), // where each hook is, LEDs
    HS: new Int32Array(NHK), // stage: 0 empty, 1 unrolling, 2 hanging, 3 being lit, 4 burning
    HT: new Int32Array(NHK), HD: new Int32Array(NHK), // ticks in the stage, and how long it lasts
    HN: new Int32Array(NHK), // crackers on the string
    HM: new Int32Array(NHK), // crackers left, from the top
    HL: new Int32Array(NHK), HK: new Int32Array(NHK), // a cracker's length and thickness
    HP: new Int32Array(NHK), HG: new Int32Array(NHK), // rows between crackers, Q8, and ticks between cracks, Q8
    HB: new Int32Array(NHK), // the braid it was tied with, Q8
    HA: new Int32Array(NHK), // the fuse's count toward the next crack, Q8
    HW: new Int32Array(NHK), // the swing's phase
    HE: new Int32Array(NHK), // the swing at its end, Q8 LEDs
    HU: new Int32Array(NHK), // which side the lighter comes from
    HZ: new Int32Array(NHK), // how the braid is turned
    HC: new Uint8Array(NHK * NC), // 1 a cracker, 2 one that will not go off
    FX: new Int32Array(NF), FY: new Int32Array(NF), FI: new Int32Array(NF), FR: new Int32Array(NF), FO: new Int32Array(NF),
    PX: new Int32Array(NP), PY: new Int32Array(NP), PU: new Int32Array(NP), PV: new Int32Array(NP),
    PH: new Int32Array(NP), PR: new Int32Array(NP), PT: new Int32Array(NP).fill(-1), PZ: new Int32Array(NP),
    LX: new Int32Array(NL), LY: new Int32Array(NL), LU: new Int32Array(NL), LV: new Int32Array(NL),
    LS: new Int32Array(NL), LT: new Int32Array(NL), LL: new Int32Array(NL), LF: new Int32Array(NL), LB: new Int32Array(NL),
    KX: new Int32Array(NK), KY: new Int32Array(NK), KU: new Int32Array(NK), KV: new Int32Array(NK), KL: new Int32Array(NK),
    PA: new Int32Array(W), // paper on the street in each column, Q8 shreds
    SM: new Int32Array(SN), S2: new Int32Array(SN), // the smoke
    LG: new Int32Array(LW * LH), // the light this frame
    LI: new Int32Array(N >> 1), // on every other row
    FB: new Int32Array(N * 3),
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
// the sparks' own generator, so they take nothing from the night's
function krnd(s) {
  let x = s.ks;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.ks = x >>> 0;
  return s.ks;
}

// the row of a string's top cracker
const TOPY = EY + 4;
const crackY = (s, j, i) => TOPY + ((i * s.HP[j]) >> 8);
// which way a cracker points round the cord: 0 to the right, 256 toward the viewer
const crackAz = (s, j, i) => (i * 397 + s.HZ[j] + ((SIN[(s.HW[j] * 3) & 1023] * 60) >> 14)) & 1023;
// how far it reaches across the panel, LEDs, signed
const reach = (s, j, i) => (s.HL[j] * SIN[(crackAz(s, j, i) + 256) & 1023]) >> 14;
// how far a string is swung at a row
const swing = (s, j, y) => tdiv(s.HE[j] * (y - EY), (GY - EY) * 256);
// how many rows of paper stand above the street in a column
const PCOV = 256 * 24, PHR = 256 * 20;
const heap = (s, x) => {
  const a = s.PA[x] - PCOV;
  if (a <= 0) return 0;
  const h = tdiv(a, PHR);
  return h > 10 ? 10 : h;
};

function hang(s, j) {
  const v = s.k1;
  // a hook somewhere in its share of the beam
  const nh = s.nh, jit = tdiv(W >> 1, nh) - 3;
  s.HX[j] = tdiv((2 * j + 1) * W, 2 * nh) + (jit > 0 ? rndi(s, 2 * jit + 1) - jit : 0);
  s.HB[j] = v;
  s.HL[j] = at3(A_LEN, v);
  s.HK[j] = at3(A_THK, v);
  s.HP[j] = at3(A_PIT, v);
  s.HG[j] = at3(A_GAP, v);
  const nmax = tdiv((GY - 22 - TOPY) * 256, s.HP[j]);
  let n = (at3(A_CNT, v) * (150 + rndi(s, 160))) >> 8;
  if (n > nmax) n = nmax;
  if (n > NC) n = NC;
  if (n < 6) n = 6;
  s.HN[j] = n;
  s.HM[j] = n;
  for (let i = 0; i < NC; i++) s.HC[j * NC + i] = i < n ? (rndi(s, 40) === 0 ? 2 : 1) : 0;
  s.HS[j] = 1;
  s.HT[j] = 0;
  s.HD[j] = 24;
  s.HA[j] = 0;
  s.HU[j] = rndi(s, 2);
  s.HZ[j] = rnd(s) & 1023;
}

function addFlash(s, x, y, i, r) {
  for (let f = 0; f < NF; f++)
    if (s.FI[f] <= 0) {
      s.FX[f] = x;
      s.FY[f] = y;
      s.FI[f] = i;
      s.FR[f] = r;
      s.FO[f] = rnd(s) & 4095;
      return;
    }
}
function addSmoke(s, x, y, a) {
  const cx = x >> 1, cy = y >> 1;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const u = cx + dx, v = cy + dy;
      if (u < 0 || u >= SW || v < 0 || v >= SH) continue;
      const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
      s.SM[v * SW + u] += (a * w) >> 4;
    }
}
function addShred(s, x, y, vx, vy) {
  for (let p = 0; p < NP; p++)
    if (s.PT[p] < 0) {
      const r = rndi(s, 16);
      s.PT[p] = r < 9 ? 0 : r < 12 ? 1 : r < 14 ? 2 : 3;
      s.PX[p] = x;
      s.PY[p] = y;
      s.PU[p] = vx;
      s.PV[p] = vy;
      s.PH[p] = rnd(s) & 1023;
      s.PR[p] = 18 + rndi(s, 50);
      s.PZ[p] = rndi(s, 11);
      return;
    }
}
// a crack at an LED: light, smoke and paper
function bang(s, x, y, v, up) {
  addFlash(s, x, y, at3(A_FI, v), at3(A_FR, v));
  addSmoke(s, x, y, (at3(A_PUF, v) * at3(A_SK, s.k4)) >> 8);
  const n = at3(A_PAP, v);
  for (let k = 0; k < n; k++) {
    let a = rnd(s) & 1023;
    if (up && a < 512) a += 512;
    const sp = 70 + rndi(s, 190);
    addShred(s, x << 8, y << 8, (SIN[(a + 256) & 1023] * sp) >> 14, ((SIN[a] * sp) >> 14) - 24);
  }
  // and sparks, out in every direction, gone in a few ticks
  const ns = at3(A_SPN, v);
  for (let k = 0; k < ns; k++) {
    const a = krnd(s) & 1023, sp = 380 + (((krnd(s) >>> 16) * 420) >>> 16);
    const life = 3 + (((krnd(s) >>> 16) * 3) >>> 16);
    for (let q = 0; q < NK; q++)
      if (s.KL[q] <= 0) {
        s.KX[q] = x << 8;
        s.KY[q] = y << 8;
        s.KU[q] = (SIN[(a + 256) & 1023] * sp) >> 14;
        s.KV[q] = (SIN[a] * sp) >> 14;
        s.KL[q] = life;
        break;
      }
  }
}
function loose(s, x, y, len, v) {
  for (let l = 0; l < NL; l++)
    if (s.LS[l] === 0) {
      s.LS[l] = 1;
      s.LX[l] = x << 8;
      s.LY[l] = y << 8;
      s.LU[l] = rndi(s, 160) - 80;
      s.LV[l] = -40 - rndi(s, 60);
      s.LL[l] = len;
      s.LB[l] = v;
      s.LF[l] = rndi(s, 2) ? 30 + rndi(s, 150) : -1;
      s.LT[l] = 0;
      return;
    }
}

function tick(s) {
  s.tc++;
  // the wind and the lighter's pace
  s.g1 = (s.g1 + DG1) >>> 0;
  s.g2 = (s.g2 + DG2) >>> 0;
  s.pa = (s.pa + DPA) >>> 0;
  // the breeze turns: two slow waves, either way along the street
  const g = SIN[s.g1 >>> 22] + (SIN[s.g2 >>> 22] >> 1);
  s.wnd = at3(A_WB, s.k3) + ((at3(A_WG, s.k3) * g) >> 14);
  const pace = 256 + ((SIN[s.pa >>> 22] * 120) >> 14);
  // hooks: as many as the knob says, spread along the beam
  const nh = 1 + ((s.k2 + 128) >> 8);
  if (nh !== s.nh) {
    for (let j = s.nh; j < nh; j++) {
      s.HS[j] = 0;
      s.HT[j] = 0;
      s.HD[j] = 20 + rndi(s, 60);
    }
    s.nh = nh;
  }
  // now and then everyone waiting is lit at once
  let all = 0;
  if (rndi(s, 3600) === 0) all = 1;
  // when nothing is going off, the lighter goes to the first string that has hung a little while
  let quiet = 1;
  for (let j = 0; j < nh; j++) if (s.HS[j] >= 3) quiet = 0;
  for (let j = 0; j < nh; j++) {
    // the swing: the wind leans the string and it sways on top
    s.HW[j] = (s.HW[j] + 9 + j * 2) & 1023;
    s.HE[j] = s.wnd * 4 + ((SIN[s.HW[j]] * at3(A_SWA, s.k3)) >> 14);
    const st = s.HS[j];
    s.HT[j]++;
    if (st === 0) {
      if (s.HT[j] >= s.HD[j]) hang(s, j);
    } else if (st === 1) {
      if (s.HT[j] >= s.HD[j]) {
        s.HS[j] = 2;
        s.HT[j] = 0;
        s.HD[j] = ((30 + rndi(s, 90)) * pace) >> 8;
      }
    } else if (st === 2) {
      if (s.HT[j] >= s.HD[j] || all || (quiet && s.HT[j] >= 20)) {
        quiet = 0;
        s.HS[j] = 3;
        s.HT[j] = 0;
        s.HD[j] = 44;
      }
    } else if (st === 3) {
      // the punk reaches the fuse and it spits
      if (s.HT[j] > 30 && (s.tc & 3) === 0) {
        const y = crackY(s, j, s.HM[j] - 1) + 3;
        addFlash(s, s.HX[j] + swing(s, j, y), y, 40, 2);
      }
      if (s.HT[j] >= s.HD[j]) {
        s.HS[j] = 4;
        s.HT[j] = 0;
        s.HA[j] = 0;
      }
    } else {
      s.HA[j] += 256;
      let gap = s.HG[j];
      while (s.HM[j] > 0 && s.HA[j] >= gap) {
        s.HA[j] -= gap;
        const i = s.HM[j] - 1;
        const y = crackY(s, j, i);
        const rc = reach(s, j, i);
        const x = s.HX[j] + swing(s, j, y) + (rc >> 1) + (rc < 0 ? -1 : 1);
        const yy = y + ((s.HL[j] * SLOPE) >> 9);
        if (s.HC[j * NC + i] === 2) loose(s, x, yy, s.HL[j], s.HB[j]);
        else bang(s, x, yy, s.HB[j], 0);
        s.HC[j * NC + i] = 0;
        s.HM[j]--;
        gap = (s.HG[j] * (176 + rndi(s, 160))) >> 8;
      }
      if (s.HM[j] === 0) {
        s.HS[j] = 0;
        s.HT[j] = 0;
        s.HD[j] = 20 + rndi(s, 40);
      }
    }
  }
  // sparks fly out, slow and drop
  for (let q = 0; q < NK; q++)
    if (s.KL[q] > 0) {
      s.KX[q] += s.KU[q];
      s.KY[q] += s.KV[q];
      s.KU[q] = (s.KU[q] * 200) >> 8;
      s.KV[q] = ((s.KV[q] * 200) >> 8) + 18;
      s.KL[q]--;
    }
  // flashes die fast
  for (let f = 0; f < NF; f++)
    if (s.FI[f] > 0) {
      s.FI[f] = (s.FI[f] * 90) >> 8;
      if (s.FI[f] < 10) s.FI[f] = 0;
    }
  // loose crackers fall to the street, and some of them go off where they lie
  for (let l = 0; l < NL; l++) {
    if (s.LS[l] === 0) continue;
    s.LT[l]++;
    if (s.LS[l] === 1) {
      s.LV[l] += 14;
      s.LX[l] += s.LU[l];
      s.LY[l] += s.LV[l];
      const xi = s.LX[l] >> 8;
      if (xi < 0 || xi >= W) {
        s.LS[l] = 0;
        continue;
      }
      if (s.LY[l] >> 8 >= GY + 3 - heap(s, xi)) {
        s.LY[l] = (GY + 3 - heap(s, xi)) << 8;
        s.LS[l] = 2;
        s.LT[l] = 0;
      }
    } else {
      if (s.LF[l] >= 0 && s.LT[l] >= s.LF[l]) {
        const xi = s.LX[l] >> 8, yi = s.LY[l] >> 8;
        bang(s, xi, yi - 1, s.LB[l], 1);
        // the crack blows the paper round it into the air
        for (let d = -3; d <= 3; d++) {
          const x = xi + d;
          if (x < 0 || x >= W) continue;
          let k = 2;
          while (k-- > 0 && s.PA[x] > 256) {
            s.PA[x] -= 256;
            addShred(s, x << 8, (GY + 2) << 8, d * 40 + rndi(s, 60) - 30, -120 - rndi(s, 160));
          }
        }
        s.LS[l] = 0;
      } else if (s.LT[l] > 1500) s.LS[l] = 0;
    }
  }
  // the shreds: drag, wind, a flutter and a slow fall
  const wnd = s.wnd;
  for (let p = 0; p < NP; p++) {
    if (s.PT[p] < 0) continue;
    s.PH[p] = (s.PH[p] + s.PR[p]) & 1023;
    const face = abs(SIN[s.PH[p]]);
    const fall = 46 + ((16384 - face) * 54 >> 14);
    s.PU[p] += ((wnd - s.PU[p]) * 22) >> 8;
    s.PV[p] += ((fall - s.PV[p]) * 20) >> 8;
    s.PX[p] += s.PU[p] + ((SIN[(s.PH[p] + 256) & 1023] * 24) >> 14);
    s.PY[p] += s.PV[p];
    const xi = s.PX[p] >> 8;
    if (xi < -2 || xi > W + 1) {
      s.PT[p] = -1;
      continue;
    }
    if (s.PY[p] < EY << 8) {
      s.PY[p] = EY << 8;
      if (s.PV[p] < 0) s.PV[p] = 0;
    }
    if (xi >= 0 && xi < W && s.PY[p] >> 8 >= GY + s.PZ[p] - heap(s, xi)) {
      s.PA[xi] += 256;
      s.PT[p] = -1;
    }
  }
  // the paper on the street slumps where it is piled steep, and slowly thins
  for (let x = 0; x < W - 1; x++) {
    const d = s.PA[x] - s.PA[x + 1];
    if (d > 1536) {
      const m = (d - 1536) >> 3;
      s.PA[x] -= m;
      s.PA[x + 1] += m;
    } else if (d < -1536) {
      const m = (-d - 1536) >> 3;
      s.PA[x] += m;
      s.PA[x + 1] -= m;
    }
  }
  for (let x = 0; x < W; x++) {
    s.PA[x] -= s.PA[x] >> 12;
    if (s.PA[x] > 65535) s.PA[x] = 65535;
  }
  // the wind pushes it along the street and off the panel
  const aw = abs(wnd);
  if (wnd > 0)
    for (let x = W - 1; x >= 0; x--) {
      const m = (s.PA[x] * aw * CREEP) >> 16;
      s.PA[x] -= m;
      if (x + 1 < W) s.PA[x + 1] += m;
    }
  else if (wnd < 0)
    for (let x = 0; x < W; x++) {
      const m = (s.PA[x] * aw * CREEP) >> 16;
      s.PA[x] -= m;
      if (x > 0) s.PA[x - 1] += m;
    }
  // and a strong gust lifts some of it
  if (aw > 50) {
    let n = (aw - 50) >> 4;
    while (n-- > 0) {
      const x = rndi(s, W);
      if (s.PA[x] > 512) {
        s.PA[x] -= 256;
        addShred(s, x << 8, (GY + rndi(s, 8)) << 8, wnd * 2, -60 - rndi(s, 120));
      }
    }
  }
  // the smoke rises, blows with the wind, gathers under the beam and thins
  {
    const SM = s.SM, S2 = s.S2;
    const ry = 12; // of 256 a cell a tick
    let ux = wnd >> 1; // of 256 a cell a tick
    if (ux > 200) ux = 200;
    if (ux < -200) ux = -200;
    const dec = at3(A_SDC, s.k4);
    const spread = (s.tc & 3) === 0;
    for (let cy = 0; cy < SH; cy++)
      for (let cx = 0; cx < SW; cx++) {
        const c = cy * SW + cx;
        let v = SM[c];
        // up: what leaves this cell for the one above, and what comes from below; smoke rises
        // more slowly into smoke, so the layer under the beam fills and deepens
        const rm = SM[c] >= FULL ? 0 : FULL - SM[c];
        if (cy > 0) {
          const a = SM[c - SW];
          v -= (((SM[c] * ry) >> 8) * (a >= FULL ? 0 : FULL - a)) >> 14;
        }
        if (cy + 1 < SH) v += (((SM[c + SW] * ry) >> 8) * rm) >> 14;
        // across
        if (ux > 0) v += (((cx > 0 ? SM[c - 1] : SM[c]) - SM[c]) * ux) >> 8;
        else v += (((cx < SW - 1 ? SM[c + 1] : SM[c]) - SM[c]) * -ux) >> 8;
        if (!spread) {
          v -= (v * dec) >> 16;
          v = v < 0 ? 0 : v > 65535 ? 65535 : v;
        }
        S2[c] = v;
      }
    if (!spread) {
      // the scratch copy is the smoke now
      s.SM = S2;
      s.S2 = SM;
    } else {
      // every fourth tick it spreads, more under the beam
      for (let cy = 0; cy < SH; cy++)
        for (let cx = 0; cx < SW; cx++) {
          const c = cy * SW + cx;
          const l = cx > 0 ? S2[c - 1] : S2[c], r = cx < SW - 1 ? S2[c + 1] : S2[c];
          const u = cy > 0 ? S2[c - SW] : S2[c], d = cy < SH - 1 ? S2[c + SW] : S2[c];
          let v = (S2[c] * 4 + l + r + u + d) >> 3;
          if (cy < 3) v = (v * 2 + l + r) >> 2;
          v -= (v * dec) >> 16;
          SM[c] = v < 0 ? 0 : v > 65535 ? 65535 : v;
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
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ks = (s.rs ^ 0x6d2b79f5) >>> 0;
    if (s.ks === 0) s.ks = 1;
    s.g1 = rnd(s);
    s.g2 = rnd(s);
    s.pa = rnd(s);
    s.nh = 0;
    for (let t = 0; t < PRE; t++) tick(s);
    // the panel opens on a string burning: if none is, the longest hanging one is lit
    let burning = 0, best = -1;
    for (let j = 0; j < s.nh; j++) {
      if (s.HS[j] === 4) burning = 1;
      if (s.HS[j] >= 1 && s.HS[j] <= 3 && (best < 0 || s.HM[j] > s.HM[best])) best = j;
    }
    if (!burning) {
      if (best < 0) {
        best = 0;
        hang(s, 0);
      }
      s.HS[best] = 4;
      s.HT[best] = 0;
      s.HA[best] = 0;
    }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a sprite pixel lit by the light where it sits
function put(s, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = y * W + x, o = p * 3;
  const l = s.LI[(y >> 1) * W + x];
  s.FB[o] = (r * (AL[o] + ((l * FLC[0]) >> 8))) >> 8;
  s.FB[o + 1] = (g * (AL[o + 1] + ((l * FLC[1]) >> 8))) >> 8;
  s.FB[o + 2] = (b * (AL[o + 2] + ((l * FLC[2]) >> 8))) >> 8;
}
// a sprite pixel greyed by the smoke in front of it, vl of 256
function pv(s, vl, x, y, r, g, b) {
  if (vl > 0) {
    r += ((SMA[0] - r) * vl) >> 8;
    g += ((SMA[1] - g) * vl) >> 8;
    b += ((SMA[2] - b) * vl) >> 8;
  }
  put(s, x, y, r, g, b);
}
// how much smoke hangs in front of an LED on a string, of 256
function veil(s, x, y, k) {
  if (k <= 0) return 0;
  let cx = x >> 1, cy = y >> 1;
  cx = cx < 0 ? 0 : cx >= SW ? SW - 1 : cx;
  cy = cy < 0 ? 0 : cy >= SH ? SH - 1 : cy;
  let v = s.SM[cy * SW + cx] >> 4;
  if (v > 4096) v = 4096;
  return (OP[v] * k) >> 8;
}
// a cracker on the braid: rc LEDs across (signed), toward the viewer as dz is above 0 (Q14)
function braided(s, cx, y, rc, thk, dz, vl) {
  const side = rc < 0 ? -1 : 1, r = rc < 0 ? -rc : rc;
  const k8 = 196 + ((dz * 60) >> 14);
  if (r < 2) {
    // end on: its plug when it points at the viewer, a little red when it points away
    const x = cx + side;
    for (let t = 0; t < thk; t++)
      for (let u = 0; u < thk; u++) {
        const edge = t === 0 || u === 0 || t === thk - 1 || u === thk - 1;
        if (dz > 0 && (!edge || thk === 2 && t === 0 && u === 0)) pv(s, vl, x + side * u, y + t, (176 * k8) >> 8, (150 * k8) >> 8, (112 * k8) >> 8);
        else pv(s, vl, x + side * u, y + t, (190 * k8) >> 8, (30 * k8) >> 8, (24 * k8) >> 8);
      }
    return;
  }
  for (let k = 0; k < r; k++) {
    const x = cx + side * (1 + k), yk = y + ((k * SLOPE) >> 8);
    for (let t = 0; t < thk; t++) {
      if (k === r - 1 && dz > 0) pv(s, vl, x, yk + t, (176 * k8) >> 8, (150 * k8) >> 8, (112 * k8) >> 8);
      else if (t === 0) pv(s, vl, x, yk, (226 * k8) >> 8, (52 * k8) >> 8, (36 * k8) >> 8);
      else if (t === thk - 1) pv(s, vl, x, yk + t, (120 * k8) >> 8, (16 * k8) >> 8, (14 * k8) >> 8);
      else pv(s, vl, x, yk + t, (184 * k8) >> 8, (30 * k8) >> 8, (24 * k8) >> 8);
    }
  }
}
// a cracker on its side or hanging: len along, thk across, side the way it points
function cracker(s, x0, y0, len, thk, side, slope) {
  for (let k = 0; k < len; k++) {
    const x = x0 + side * k, yk = y0 + ((k * slope) >> 8);
    for (let t = 0; t < thk; t++) {
      if (k === len - 1) put(s, x, yk + t, 176, 150, 112);
      else if (t === 0) put(s, x, yk, 226, 52, 36);
      else if (t === thk - 1) put(s, x, yk + t, 120, 16, 14);
      else put(s, x, yk + t, 184, 30, 24);
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const s = params.st, FB = s.FB, LI = s.LI, LG = s.LG;
  // the light of the flashes, the burning fuses and the punks, on a lattice four LEDs apart
  LG.fill(0);
  const lights = [];
  for (let f = 0; f < NF; f++) if (s.FI[f] > 0) lights.push(s.FX[f], s.FY[f], s.FI[f]);
  for (let j = 0; j < s.nh; j++) {
    if (s.HS[j] === 4 && s.HM[j] > 0) {
      const y = crackY(s, j, s.HM[j] - 1) + 3;
      lights.push(s.HX[j] + swing(s, j, y), y, 26);
    }
  }
  for (let q = 0; q < lights.length; q += 3) {
    const lx = lights[q], ly = lights[q + 1], li = lights[q + 2];
    for (let gy = 0; gy < LH; gy++) {
      const dy = gy * 4 - ly, dy2 = dy * dy;
      for (let gx = 0; gx < LW; gx++) {
        const dx = gx * 4 - lx;
        let i = (dx * dx + dy2) >> 4;
        if (i > 1280) i = 1280;
        LG[gy * LW + gx] += (li * LT[i]) >> 8;
      }
    }
  }
  // the light at each LED, from the lattice: on every other row, and the row under it shares it
  for (let yh = 0; yh < H >> 1; yh++) {
    const gy = yh >> 1, fy = (yh & 1) * 2;
    for (let gx = 0; gx < LW - 1; gx++) {
      const a = LG[gy * LW + gx], b = LG[gy * LW + gx + 1];
      const c = LG[(gy + 1) * LW + gx], d = LG[(gy + 1) * LW + gx + 1];
      const l = a * 4 + (c - a) * fy, r = b * 4 + (d - b) * fy;
      for (let fx = 0; fx < 4; fx++) LI[yh * W + gx * 4 + fx] = (l * 4 + (r - l) * fx) >> 4;
    }
  }
  // the shop front and the beam: what each LED is made of, in the lamp's light and the flashes'
  for (let y = 0; y < GY - 10; y++) {
    const lr = (y >> 1) * W;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3, l = LI[lr + x];
      FB[o] = (ALB[o] * (AL[o] + ((l * FLC[0]) >> 8))) >> 8;
      FB[o + 1] = (ALB[o + 1] * (AL[o + 1] + ((l * FLC[1]) >> 8))) >> 8;
      FB[o + 2] = (ALB[o + 2] * (AL[o + 2] + ((l * FLC[2]) >> 8))) >> 8;
    }
  }
  // the plinth and the street, with the paper on them
  for (let y = GY - 10; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      let r = ALB[o], g = ALB[o + 1], b = ALB[o + 2];
      const a = s.PA[x];
      let paper = 0;
      if (y >= GY) {
        const cov = a >= PCOV ? 256 : tdiv(a * 256, PCOV);
        paper = PTX[p] < cov ? 1 : 0;
      } else if (y >= GY - heap(s, x)) paper = 1;
      if (paper) {
        const c = PCK[(y & 31) * 33 + ((x + (y & 1)) >> 1)];
        r = PCOL[c][0];
        g = PCOL[c][1];
        b = PCOL[c][2];
      }
      const l = LI[(y >> 1) * W + x];
      FB[o] = (r * (AL[o] + ((l * FLC[0]) >> 8))) >> 8;
      FB[o + 1] = (g * (AL[o + 1] + ((l * FLC[1]) >> 8))) >> 8;
      FB[o + 2] = (b * (AL[o + 2] + ((l * FLC[2]) >> 8))) >> 8;
    }
  // loose crackers, falling or lying in the street
  for (let l = 0; l < NL; l++) {
    if (s.LS[l] === 0) continue;
    const x = s.LX[l] >> 8, y = s.LY[l] >> 8;
    if (s.LS[l] === 1) cracker(s, x, y - (s.LL[l] >> 1), 2, s.LL[l] > 6 ? 3 : 2, 1, 256 * 3);
    else cracker(s, x - (s.LL[l] >> 1), y - 1, s.LL[l], 2, 1, 0);
  }
  // the smoke, lit by the lamp and the flashes, over the wall and the street
  {
    const SM = s.SM;
    const tx = (s.tc >> 2) & 63, ty = (s.tc >> 3) & 63;
    for (let cy = 0; cy < SH; cy++) {
      const cy1 = cy + 1 < SH ? cy + 1 : cy;
      for (let cx = 0; cx < SW; cx++) {
        const cx1 = cx + 1 < SW ? cx + 1 : cx;
        const a = SM[cy * SW + cx], b = SM[cy * SW + cx1], c = SM[cy1 * SW + cx], d = SM[cy1 * SW + cx1];
        if (a < 64 && b < 64 && c < 64 && d < 64) continue;
        // a cell's four LEDs share the smoke's colour, lit where the first of them is
        const p0 = cy * 2 * W + cx * 2, o0 = p0 * 3, l = LI[cy * W + cx * 2];
        const sr = (SMA[0] * (AL[o0] + ((l * FLC[0]) >> 8))) >> 8;
        const sg = (SMA[1] * (AL[o0 + 1] + ((l * FLC[1]) >> 8))) >> 8;
        const sb = (SMA[2] * (AL[o0 + 2] + ((l * FLC[2]) >> 8))) >> 8;
        // and its grain
        const nz = 128 + (NT[((cy * 2 + ty) & 63) * 64 + ((cx * 2 + tx) & 63)] >> 1);
        for (let k = 0; k < 4; k++) {
          const fx = k & 1, fy = k >> 1;
          let v = fy ? (fx ? (a + b + c + d) >> 2 : (a + c) >> 1) : fx ? (a + b) >> 1 : a;
          if (v < 64) continue;
          v >>= 4;
          if (v > 4096) v = 4096;
          const x = cx * 2 + fx, y = cy * 2 + fy, o = (y * W + x) * 3;
          const op = (OP[v] * nz) >> 8;
          FB[o] += ((sr - FB[o]) * op) >> 8;
          FB[o + 1] += ((sg - FB[o + 1]) * op) >> 8;
          FB[o + 2] += ((sb - FB[o + 2]) * op) >> 8;
        }
      }
    }
  }
  // the hooks and the strings, in front of most of the smoke
  const vk = s.k4 > 64 ? tdiv((s.k4 - 64) * VEIL, 192) : 0;
  for (let j = 0; j < s.nh; j++) {
    const hx = s.HX[j];
    put(s, hx, EY, 150, 140, 120);
    put(s, hx, EY + 1, 110, 100, 90);
    const st = s.HS[j];
    if (st === 0) continue;
    const n = s.HM[j];
    if (n <= 0) continue;
    const vis = st === 1 ? TOPY + tdiv(s.HT[j] * (crackY(s, j, s.HN[j] - 1) + 4 - TOPY), s.HD[j]) : H;
    const len = s.HL[j], thk = s.HK[j];
    const yb = crackY(s, j, n - 1) + 2;
    // the crackers behind the cord, the cord, then the ones in front
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 1)
        for (let y = EY + 2; y <= yb && y < vis; y++) {
          const x = hx + swing(s, j, y), vl = veil(s, x, y, vk);
          pv(s, vl, x, y, 96, 40, 30);
          if (thk > 2) pv(s, vl, x + 1, y, 70, 30, 24);
        }
      for (let i = 0; i < n; i++) {
        const y = crackY(s, j, i);
        if (y >= vis) break;
        if (!s.HC[j * NC + i]) continue;
        const az = crackAz(s, j, i), dz = SIN[az];
        if ((dz >= 0) !== (pass === 1)) continue;
        const rc = (len * SIN[(az + 256) & 1023]) >> 14;
        const x = hx + swing(s, j, y);
        braided(s, x, y, rc, thk, dz, veil(s, x, y, vk));
      }
    }
  }
  // the shreds: a red, gold or buff glint as they turn
  for (let p = 0; p < NP; p++) {
    if (s.PT[p] < 0) continue;
    const x = s.PX[p] >> 8, y = s.PY[p] >> 8;
    const face = abs(SIN[s.PH[p]]) >> 6;
    const k = 150 + ((face * 106) >> 8);
    const C = PCOL[s.PT[p]];
    const r = (C[0] * k) >> 8, g = (C[1] * k) >> 8, b = (C[2] * k) >> 8;
    put(s, x, y, r, g, b);
    if (face > 128) put(s, x + 1, y, r, g, b);
    else put(s, x, y + 1, (r * 3) >> 2, (g * 3) >> 2, (b * 3) >> 2);
  }
  // the flashes' own glow
  for (let f = 0; f < NF; f++) {
    const fi = s.FI[f];
    if (fi <= 0) continue;
    const fx = s.FX[f], fy = s.FY[f], R = s.FR[f];
    const R2 = R * R, ox = s.FO[f] & 63, oy = s.FO[f] >> 6;
    for (let dy = -R; dy <= R; dy++) {
      const y = fy + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -R; dx <= R; dx++) {
        const x = fx + dx;
        if (x < 0 || x >= W) continue;
        let d2 = dx * dx + dy * dy;
        d2 = (d2 * (128 + NT[((dy + oy) & 63) * 64 + ((dx + ox) & 63)])) >> 8;
        if (d2 >= R2) continue;
        let e = (fi * FP[tdiv(d2 * 256, R2)]) >> 8;
        if (e <= 0) continue;
        if (e > 255) e = 255;
        const o = (y * W + x) * 3;
        FB[o] += FC[e * 3];
        FB[o + 1] += FC[e * 3 + 1];
        FB[o + 2] += FC[e * 3 + 2];
      }
    }
  }
  // the sparks: a white head and an orange tail back along the way they came
  for (let q = 0; q < NK; q++) {
    if (s.KL[q] <= 0) continue;
    const k = s.KL[q] > 1 ? 256 : 150;
    const hx = s.KX[q], hy = s.KY[q], u = s.KU[q], v = s.KV[q];
    add(s, hx >> 8, hy >> 8, (255 * k) >> 8, (226 * k) >> 8, (140 * k) >> 8);
    add(s, (hx - (u >> 1)) >> 8, (hy - (v >> 1)) >> 8, (230 * k) >> 8, (130 * k) >> 8, (40 * k) >> 8);
    add(s, (hx - u) >> 8, (hy - v) >> 8, (130 * k) >> 8, (50 * k) >> 8, (10 * k) >> 8);
  }
  // the fuses burning up the braids, and the punks bringing the light
  for (let j = 0; j < s.nh; j++) {
    const st = s.HS[j];
    if (st === 4 && s.HM[j] > 0) {
      const y = crackY(s, j, s.HM[j] - 1) + 3, x = s.HX[j] + swing(s, j, y);
      const fl = 180 + (rnd32f(s) & 63);
      add(s, x, y, fl, (fl * 3) >> 2, fl >> 2);
      add(s, x, y + 1, fl >> 1, fl >> 2, 10);
    } else if (st === 3) {
      const y = crackY(s, j, s.HM[j] - 1) + 4, x = s.HX[j] + swing(s, j, y);
      // the punk comes in from low on one side and goes back out
      const t = s.HT[j], reach = t < 30 ? t : t < 44 ? 30 : 30 - (t - 44);
      const sx = s.HU[j] ? W + 4 : -5, sy = GY - 2;
      const tx = sx + tdiv((x - sx) * reach, 30), ty = sy + tdiv((y + 1 - sy) * reach, 30);
      for (let k = 1; k < 16; k++) {
        const px = tx + tdiv((sx - tx) * k, 24), py = ty + tdiv((sy - ty) * k, 24);
        put(s, px, py, 90, 70, 50);
      }
      const gl = 200 + ((SIN[(s.tc * 37) & 1023] * 40) >> 14);
      add(s, tx, ty, gl, gl >> 1, gl >> 3);
      add(s, tx + (s.HU[j] ? 1 : -1), ty, gl >> 2, gl >> 3, 0);
      if (t >= 30 && t < 44 && (s.tc & 1)) add(s, x + (s.tc & 2 ? 1 : -1), y - 1, 255, 220, 120);
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, c8(FB[o]), c8(FB[o + 1]), c8(FB[o + 2]));
    }
}

function add(s, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  s.FB[o] += r;
  s.FB[o + 1] += g;
  s.FB[o + 2] += b;
}
// the fuse's flicker, from the tick count so drawing takes nothing from the generator
function rnd32f(s) {
  let x = Math.imul(s.tc, 0x9e3779b1) >>> 0;
  x ^= x >>> 15;
  return x;
}
