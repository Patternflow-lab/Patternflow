// ===== Patternflow pattern =====
// Title:   Hold Still
// Family:  lamphold
// Idea:    Lamps wander through a dark room full of soap bubbles and whatever a lamp lights stops in time: a lit bubble hangs where it was, keeps the swirl it had and does not age, so the bubbles that drift into a lamp gather there whole and bright while the ones in the dark rise, drain and pop.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 586
// Round:   586
// ===============================
// @matrix 64x128
// @knobs Hold=-1..1, Lamps=0..4, Soap=-1..1, Roam=-1..1
//
// Knob 1: Hold. What the light does to a bubble's time, and the colour of the light. At -1 it hurries it: the lamps burn cold white, and a lit bubble races through the pool, drains through its colours and bursts, so every lamp is an empty pool ringed with pops. At the opening the lamps are lamplight, which stops a bubble dead in a lamp's core and slows it in the rim. Towards 1 the lamps warm, the core that stops a bubble widens, and a bubble stays stopped for up to eighteen seconds after the light has left it, keeping the brightest light it had, so each lamp leaves a wake of hanging bubbles that come back to life in the order it lit them.
// Knob 2: Lamps. How many lamps: 1, 2, 3 at the opening, 4 or 6, each smaller the more there are.
// Knob 3: Soap. The mix in the bubble pot. At -1 thin soap: a spray of small bubbles in bigger and more frequent puffs that drain from colour to gold to black in a few seconds and pop low in the room, so only the ones a lamp catches climb higher. At 1 rich glycerine: big bubbles with thick films in deep magenta and green bands that last most of a minute.
// Knob 4: Roam. How the lamps move. At -1 they stand still and the bubbles pile up on them. At the opening they drift and dwell a few seconds at a time. At 1 they dart about like searching torches, catching bubbles and dropping them again.
//
// The room. Moonlight from above lights the wall faintly and every bubble a little, so a bubble in
// the dark is a dim ring and its colours. A lamp throws a warm pool on the wall and lights the
// bubbles in it much more, with its reflection on the side of each bubble that faces it. The air
// rises slowly and turns in three slow eddies that drift on their own clocks, and every half minute
// to minute and a half a door lets in a gust that sweeps the moving bubbles sideways for a few
// seconds and leaves the held ones where they are. Every one to three minutes the lamps go out for
// a second or two, flicker and come back, and in the dark every held bubble moves on at once.
//
// The bubbles. Puffs of a few bubbles are blown in from the bottom and the sides. Each bubble
// keeps its own clock, which runs at the rate the light at its middle allows. On its own clock it
// rides the air, its film turns, and the film drains from thick to thin, the top first, so its
// colours run down the interference sequence from washed pastel through magenta, blue, green and
// gold to silver, then the thinnest film goes black and the bubble pops in a ring of spray. A pop
// that starts in a lamp's rim runs slowly, so the spray opens out over a second or more. A moving
// bubble that meets a stopped one comes to rest against it with the films touching, or slides
// round it, so the bubbles a lamp holds build into a raft rather than a heap. Now and then a giant
// bubble is blown, twice the size.
//
// The device twin, hold-still.h, draws the same frames: every number is an integer, the sine table
// is Bhaskara's approximation built from integers, the film colours are 65 constants, and the
// random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NB = 128; // bubbles at most
const NL = 6; // lamps at most
const COUNTS = [1, 2, 3, 4, 6];
const RADL = [30, 26, 23, 20, 16]; // a lamp's reach in LEDs, by count
const WARM = 600; // ticks run before the first frame
const POPT = 20 * 256; // a pop lasts 20 ticks of the bubble's own clock
const MOON = 84; // the moonlight on a bubble, of 256
const RISE = 300; // the air's rise, 1/4096 LED a tick (4.4 LEDs a second)
const DRAG = 7; // how fast a bubble takes up the air's speed, 1/256 a tick
const HOLDT = 1080; // at Hold 1 a bubble stays stopped this many ticks after the light leaves it
const GUST = 1300; // a gust at its peak, 1/4096 LED a tick
// the lamps' top speed at each quarter of Roam, 1/4096 LED a tick
const VM = [14, 120, 300, 800, 2000];
// where the lamps stand when Roam keeps them still, LEDs
const HOMEX = [
  [32, 0, 0, 0, 0, 0],
  [24, 40, 0, 0, 0, 0],
  [20, 44, 22, 0, 0, 0],
  [20, 44, 20, 44, 0, 0],
  [18, 46, 18, 46, 18, 46],
];
const HOMEY = [
  [64, 0, 0, 0, 0, 0],
  [40, 90, 0, 0, 0, 0],
  [30, 64, 100, 0, 0, 0],
  [24, 52, 80, 108, 0, 0],
  [18, 36, 56, 74, 94, 112],
];
// the soap at Soap -1, 0 and 1
const RMIN = [440, 620, 920]; // radius, 1/256 LED
const RMAX = [870, 1540, 2180];
const LMIN = [220, 720, 1500]; // life, ticks
const LMAX = [520, 1800, 3000];
const TMIN = [110, 150, 186]; // the film's first thickness, an index into the colours
const TMAX = [160, 210, 250];
const PK0 = [9, 3, 2]; // a puff is PK0 + a draw under PK1 bubbles
const PK1 = [9, 5, 3];
const PI0 = [20, 64, 90]; // and comes PI0 + a draw under PI1 ticks after the last
const PI1 = [36, 106, 120];
// the colour a soap film reflects in white light, every 15 nm of thickness from 0 to 960 nm
const FILM = [
  0, 0, 0, 60, 63, 76, 116, 120, 140, 164, 167, 190, 204, 204, 225, 235, 230, 243, 255, 246, 243, 255, 250, 227,
  255, 242, 193, 255, 223, 143, 255, 192, 74, 238, 154, 0, 202, 95, 53, 158, 7, 129, 103, 0, 185, 0, 92, 225,
  0, 157, 252, 0, 189, 250, 103, 219, 235, 166, 241, 205, 214, 251, 161, 251, 249, 100, 255, 234, 0, 255, 207, 9,
  255, 169, 104, 255, 120, 162, 255, 60, 204, 218, 0, 231, 160, 66, 242, 59, 124, 237, 0, 199, 239, 0, 238, 222,
  0, 249, 176, 71, 242, 99, 167, 243, 78, 225, 233, 103, 255, 213, 145, 255, 184, 182, 255, 150, 209, 255, 116, 224,
  255, 94, 226, 242, 101, 216, 195, 128, 196, 131, 160, 170, 0, 189, 146, 0, 226, 158, 0, 235, 157, 55, 226, 150,
  143, 223, 173, 197, 213, 193, 235, 198, 205, 255, 179, 209, 255, 160, 204, 255, 146, 192, 255, 139, 177, 249, 143, 162,
  222, 154, 154, 190, 169, 154, 154, 184, 163, 121, 196, 176, 102, 204, 188, 110, 208, 195, 137, 208, 197, 169, 204, 194,
  194, 198, 189,
];
// the three eddies: angle a 1/4096 LED for x and y, the push each way, and how fast each drifts
const EKX = [1170, 2114, 728], EKY = [910, 1489, 504];
const EAX = [220, 120, 230], EAY = [283, 170, 332];
const EWX = [37, -23, 11], EWY = [-29, 17, 13];
// a lamp's pool on the wall at full light, and what its light does to a bubble's colour, of 256,
// at Hold -1, 0 and 1: cold white where it hurries time, warm where it holds it
const POOLR = [112, 150, 160], POOLG = [126, 128, 124], POOLB = [150, 92, 80];
const LAMPR = [190, 220, 236], LAMPG = [205, 190, 180], LAMPB = [230, 150, 110];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
// a 16-bit angle, 65536 a turn
const sinF = (a) => SN[(a >> 4) & 4095];
const cosF = (a) => SN[((a >> 4) + 1024) & 4095];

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

// the film's colours, 256 steps of 3.75 nm
const PAL = new Int32Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const k = i >> 2, f = i & 3;
  for (let c = 0; c < 3; c++) {
    const a = FILM[k * 3 + c], b = FILM[(k + 1) * 3 + c];
    PAL[i * 3 + c] = a + (((b - a) * f) >> 2);
  }
}
// a lamp's light against the square of the distance, 256 at the lamp and 0 at its reach
const LP = new Int32Array(256);
for (let u = 0; u < 256; u++) LP[u] = ((256 - u) * (256 - u)) >> 8;
// the rim of a bubble against the distance from it, 1/256 LED in steps of 8, from 2.5 LEDs inside to 0.9 outside
const EP = new Int32Array(113);
for (let i = 0; i < 113; i++) {
  const e = i * 8 - 640;
  let a;
  if (e >= -80) a = 256 - (((e + 80) * 256) / 260 | 0);
  else a = ((e + 400) * 256) / 320 | 0;
  if (a < 0) a = 0;
  EP[i] = (a * a) >> 8;
}
// the face of a bubble, brighter toward the rim where the film is seen edge on
const FP = new Int32Array(256);
for (let u = 0; u < 256; u++) FP[u] = 8 + ((((u * u) >> 8) * u * 60) >> 16);
// a reflection on the film, against the square of the distance in 1/256 LED squared, by fours
const HP = new Int32Array(80);
for (let i = 0; i < 80; i++) {
  const t = 256 - ((i * 4 * 256) / 316 | 0);
  HP[i] = t > 0 ? (t * t) >> 8 : 0;
}
// a lamp's pool on the wall along one axis, 256·exp(-5u/256) against u, the square of the distance in
// 1/256 of the reach squared, so a pool is the product of its row's and its column's and lies round
const GP = new Int32Array(256);
for (let u = 0, v = 1 << 14; u < 256; u++, v = (v * 64269) >> 16) GP[u] = (v + 32) >> 6;
// the moonlit wall, a row's colour less a column's
const WY = new Int32Array(H * 3), WX = new Int32Array(W * 3);
for (let y = 0; y < H; y++) {
  const f = 256 - ((y * 150) >> 7);
  WY[y * 3] = (10 * f) >> 8;
  WY[y * 3 + 1] = (15 * f) >> 8;
  WY[y * 3 + 2] = (31 * f) >> 8;
}
for (let x = 0; x < W; x++) {
  const f = (x * 24) >> 6;
  WX[x * 3] = (10 * f + 128) >> 8;
  WX[x * 3 + 1] = (15 * f + 128) >> 8;
  WX[x * 3 + 2] = (31 * f + 128) >> 8;
}
// the film's two swirls, 22 and 12 steps of its colours at most, 1024 a turn
const S22 = new Int32Array(1024), S12 = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  S22[i] = (22 * SN[i * 4]) >> 14;
  S12[i] = (12 * SN[i * 4]) >> 14;
}
// the half width of a circle at 1/64 steps of its radius from the middle, 256 at the middle
const CW = new Int32Array(65);
for (let k = 0; k <= 64; k++) CW[k] = isqrt(65536 - 16 * k * k);
// what goes to the panel, a soft knee from 176 up
const TM = new Uint8Array(1024);
for (let v = 0; v < 1024; v++) TM[v] = v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79) | 0);

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1,
    hv: 0, ni: 2, n: 3, sv: 0, rv: 15,
    LX: new Int32Array(NL), LY: new Int32Array(NL), LVX: new Int32Array(NL), LVY: new Int32Array(NL),
    LTX: new Int32Array(NL), LTY: new Int32Array(NL), LD: new Int32Array(NL), LPH: new Int32Array(NL),
    LW: new Int32Array(NL), LV: new Int32Array(NL),
    EPX: new Int32Array(3), EPY: new Int32Array(3),
    BA: new Uint8Array(NB), BX: new Int32Array(NB), BY: new Int32Array(NB), BVX: new Int32Array(NB),
    BVY: new Int32Array(NB), BRU: new Int32Array(NB), BLU: new Int32Array(NB), BTU: new Int32Array(NB),
    BS: new Int32Array(NB), BAGE: new Int32Array(NB), BPOP: new Int32Array(NB), BPH: new Int32Array(NB),
    BSW: new Int32Array(NB), BD: new Int32Array(NB), BHT: new Int32Array(NB), BL: new Int32Array(NB),
    BLI: new Int32Array(NB), BH: new Uint8Array(NB), HL: new Int32Array(NB), hn: 0,
    pt: 30, gt: 2400, gk: -1, gd: 0, gdir: 1, gen: 0, ot: 6000, ok: -1, od: 0, gl: 256, bt: 3000,
    lb: 0,
    LB: new Uint16Array(W * H), FB: new Uint16Array(W * H * 3),
  };
}
// one lamp's pool along a row
const GX = new Int32Array(W);

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
// the soap's value at the knob
const soap = (s, A) => at3(A, s.sv);
const radiusOf = (s, i) => ((soap(s, RMIN) + (((soap(s, RMAX) - soap(s, RMIN)) * s.BRU[i]) >> 8)) * s.BS[i]) >> 8;
function lifeOf(s, i) {
  const l = soap(s, LMIN) + (((soap(s, LMAX) - soap(s, LMIN)) * s.BLU[i]) >> 8);
  return s.BS[i] > 256 ? l * 2 : l;
}

// the light at a point in 1/4096 LED, of 256 a lamp's full light; s.lb gets the lamp that gives most
function light(s, x, y) {
  const R = RADL[s.ni];
  const RI = (65536 / (R * R)) | 0;
  const lim = R << 4;
  let L = 0, best = 0;
  s.lb = -1;
  for (let i = 0; i < s.n; i++) {
    const dx = (x - s.LX[i]) >> 8, dy = (y - s.LY[i]) >> 8;
    if (dx >= lim || dx <= -lim || dy >= lim || dy <= -lim) continue;
    const u = ((dx * dx + dy * dy) * RI) >> 16;
    if (u >= 256) continue;
    const l = (LP[u] * s.LV[i]) >> 8;
    L += l;
    if (l > best) {
      best = l;
      s.lb = i;
    }
  }
  return (L * s.gl) >> 8;
}

function target(s, i) {
  const m = s.rv + 256;
  let sp = m >> 2;
  if (sp > 64) sp = 64;
  let tx = HOMEX[s.ni][i], ty = HOMEY[s.ni][i];
  if (sp > 0) {
    tx += rndi(s, 2 * sp + 1) - sp;
    ty += rndi(s, 4 * sp + 1) - 2 * sp;
  }
  tx = tx < 6 ? 6 : tx > 58 ? 58 : tx;
  ty = ty < 8 ? 8 : ty > 120 ? 120 : ty;
  s.LTX[i] = tx << 12;
  s.LTY[i] = ty << 12;
}

// a lamp set down where it stands when Roam keeps it, or anywhere
function placeLamp(s, i) {
  target(s, i);
  s.LX[i] = s.LTX[i];
  s.LY[i] = s.LTY[i];
  s.LVX[i] = 0;
  s.LVY[i] = 0;
  s.LD[i] = rndi(s, 120);
  s.LPH[i] = rndi(s, 65536);
  s.LW[i] = 40 + rndi(s, 60);
  s.LV[i] = 216;
}

function free(s) {
  for (let i = 0; i < NB; i++) if (!s.BA[i]) return i;
  return -1;
}

// one bubble at x, y moving vx, vy, all in 1/4096 LED
function blow(s, x, y, vx, vy, big) {
  const i = free(s);
  if (i < 0) return -1;
  s.BA[i] = 1;
  s.BH[i] = 0;
  s.BX[i] = x;
  s.BY[i] = y;
  s.BVX[i] = vx;
  s.BVY[i] = vy;
  s.BRU[i] = rndi(s, 256);
  s.BLU[i] = rndi(s, 256);
  s.BTU[i] = rndi(s, 256);
  s.BS[i] = big ? 560 : 256;
  s.BAGE[i] = 0;
  s.BPOP[i] = -1;
  s.BPH[i] = rndi(s, 65536);
  s.BSW[i] = 200 + rndi(s, 500);
  s.BD[i] = rndi(s, 65536);
  s.BHT[i] = 0;
  s.BL[i] = 0;
  s.BLI[i] = -1;
  return i;
}

function puff(s) {
  const k = soap(s, PK0) + rndi(s, soap(s, PK1));
  const e = rndi(s, 10);
  let x, y, vx, vy;
  if (e < 5) {
    x = (6 + rndi(s, 52)) << 12;
    y = 133 << 12;
    vx = 0;
    vy = -1250;
  } else if (e < 8) {
    x = -6 << 12;
    y = (12 + rndi(s, 108)) << 12;
    vx = 1100;
    vy = -300;
  } else {
    x = 70 << 12;
    y = (12 + rndi(s, 108)) << 12;
    vx = -1100;
    vy = -300;
  }
  for (let j = 0; j < k; j++) {
    const jx = rndi(s, 6 * 4096 + 1) - 3 * 4096, jy = rndi(s, 6 * 4096 + 1) - 3 * 4096;
    const wx = rndi(s, 501) - 250, wy = rndi(s, 501) - 250;
    blow(s, x + jx, y + jy, vx + wx, vy + wy, 0);
  }
}

// the air at a point, 1/4096 LED a tick, into s.ax and s.ay
function air(s, x, y) {
  let vx = 0, vy = -RISE;
  for (let j = 0; j < 3; j++) {
    const ax = ((x * EKX[j]) >> 12) + s.EPX[j], ay = ((y * EKY[j]) >> 12) + s.EPY[j];
    const sx = sinF(ax), cx = cosF(ax), sy = sinF(ay), cy = cosF(ay);
    vx += (EAX[j] * ((sx * cy) >> 14)) >> 14;
    vy -= (EAY[j] * ((cx * sy) >> 14)) >> 14;
  }
  vx += (s.gdir * GUST * s.gen) >> 8;
  s.ax = vx;
  s.ay = vy;
}

function tick(s) {
  s.T++;
  // the air's eddies drift
  for (let j = 0; j < 3; j++) {
    s.EPX[j] = (s.EPX[j] + EWX[j]) & 65535;
    s.EPY[j] = (s.EPY[j] + EWY[j]) & 65535;
  }
  // a gust from a door now and then
  if (s.gk >= 0) {
    s.gk++;
    if (s.gk >= s.gd) {
      s.gk = -1;
      s.gen = 0;
    } else s.gen = SN[((s.gk * 32768) / s.gd | 0) >> 4] >> 6;
  } else if (--s.gt <= 0) {
    s.gk = 0;
    s.gd = 150 + rndi(s, 100);
    s.gdir = rndi(s, 2) ? 1 : -1;
    s.gt = 1800 + rndi(s, 3600);
  }
  // the lamps go out now and then, flicker and come back
  if (s.ok >= 0) {
    s.ok++;
    const k = s.ok;
    if (k >= s.od) {
      s.ok = -1;
      s.gl = 256;
    } else if (k < 12) s.gl = (k & 2) ? 200 : 30;
    else if (k < s.od - 30) s.gl = 0;
    else s.gl = (((k - (s.od - 30)) * 256) / 30) | 0;
  } else if (--s.ot <= 0) {
    s.ok = 0;
    s.od = 72 + rndi(s, 60);
    s.ot = 4800 + rndi(s, 6000);
  }
  // the lamps
  const m = s.rv + 256;
  const ri = m >> 7, rf = m & 127;
  const vmax = ri >= 4 ? VM[4] : VM[ri] + (((VM[ri + 1] - VM[ri]) * rf) >> 7);
  for (let i = 0; i < s.n; i++) {
    s.LPH[i] = (s.LPH[i] + s.LW[i]) & 65535;
    s.LV[i] = 216 + ((40 * sinF(s.LPH[i])) >> 14);
    const dx = s.LTX[i] - s.LX[i], dy = s.LTY[i] - s.LY[i];
    if (s.LD[i] > 0) {
      if (--s.LD[i] === 0) target(s, i);
    } else if (dx < 8192 && dx > -8192 && dy < 8192 && dy > -8192) {
      s.LD[i] = (((30 + rndi(s, 200)) * (600 - m)) >> 8) + 1;
    }
    let ux = dx >> 5, uy = dy >> 5;
    ux = ux > vmax ? vmax : ux < -vmax ? -vmax : ux;
    uy = uy > vmax ? vmax : uy < -vmax ? -vmax : uy;
    s.LVX[i] += (ux - s.LVX[i]) >> 4;
    s.LVY[i] += (uy - s.LVY[i]) >> 4;
    s.LX[i] += s.LVX[i];
    s.LY[i] += s.LVY[i];
  }
  // bubbles are blown in
  if (--s.pt <= 0) {
    puff(s);
    s.pt = soap(s, PI0) + rndi(s, soap(s, PI1));
  }
  if (--s.bt <= 0) {
    const x = (14 + rndi(s, 36)) << 12;
    blow(s, x, 142 << 12, 0, -900, 1);
    s.bt = 2400 + rndi(s, 3600);
  }
  // each bubble on its own clock
  const hv = s.hv;
  for (let i = 0; i < NB; i++) {
    if (!s.BA[i]) continue;
    const x = s.BX[i], y = s.BY[i];
    const L = light(s, x, y);
    const li = s.lb;
    let rate;
    if (hv <= 0) {
      const coef = -512 + (((-hv) * 1280) >> 8);
      rate = 256 + ((L * coef) >> 8);
      rate = rate < 0 ? 0 : rate > 1024 ? 1024 : rate;
    } else {
      rate = 256 - (((512 + 2 * hv) * L) >> 8);
      if (rate <= 0) {
        rate = 0;
        s.BHT[i] = (hv * HOLDT) >> 8;
      } else if (s.BHT[i] > 0) {
        s.BHT[i]--;
        rate = 0;
      }
    }
    // a stopped bubble keeps the brightest light it has had since its clock stopped
    if (rate === 0) {
      s.BH[i] = 1;
      if (L >= s.BL[i]) {
        s.BL[i] = L;
        s.BLI[i] = li;
      }
      continue;
    }
    s.BH[i] = 0;
    s.BL[i] = L;
    s.BLI[i] = li;
    if (s.BPOP[i] >= 0) {
      s.BPOP[i] += rate;
      if (s.BPOP[i] >= POPT) s.BA[i] = 0;
      continue;
    }
    air(s, x, y);
    s.BVX[i] += (((s.ax - s.BVX[i]) * DRAG) >> 8) * rate >> 8;
    s.BVY[i] += (((s.ay - s.BVY[i]) * DRAG) >> 8) * rate >> 8;
    s.BX[i] += (s.BVX[i] * rate) >> 8;
    s.BY[i] += (s.BVY[i] * rate) >> 8;
    if (s.hn > 0) touch(s, i);
    s.BAGE[i] += rate;
    s.BPH[i] = (s.BPH[i] + ((s.BSW[i] * rate) >> 8)) & 65535;
    if (s.BAGE[i] >= lifeOf(s, i) << 8) s.BPOP[i] = 0;
    const r = (radiusOf(s, i) >> 8) + 3;
    const bx = s.BX[i] >> 12, by = s.BY[i] >> 12;
    if (by < -r || bx < -r - 8 || bx > W + r + 8 || by > H + 40) s.BA[i] = 0;
  }
  // the stopped bubbles the moving ones will meet next tick
  s.hn = 0;
  for (let i = 0; i < NB; i++) if (s.BA[i] && s.BH[i] && s.BPOP[i] < 0) s.HL[s.hn++] = i;
}

// a moving bubble that meets a stopped one stops against it: it is set back to where their films touch,
// a little shared, and loses the part of its speed that runs into it, so it slides round it or rests there
function touch(s, i) {
  const r0 = soap(s, RMIN), rd = soap(s, RMAX) - r0;
  const ri = ((r0 + ((rd * s.BRU[i]) >> 8)) * s.BS[i]) >> 8;
  for (let k = 0; k < s.hn; k++) {
    const j = s.HL[k];
    if (j === i || !s.BA[j]) continue;
    const rc = ((ri + (((r0 + ((rd * s.BRU[j]) >> 8)) * s.BS[j]) >> 8)) * 232) >> 8;
    const dx = (s.BX[i] - s.BX[j]) >> 4, dy = (s.BY[i] - s.BY[j]) >> 4;
    if (dx >= rc || dx <= -rc || dy >= rc || dy <= -rc) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rc * rc) continue;
    let d = isqrt(d2), nx = dx, ny = dy, push = rc - d;
    if (d < 16) {
      // right on top of it: out upward
      nx = 0;
      ny = -256;
      d = 256;
      push = rc;
    }
    s.BX[i] += (((nx * push) / d) | 0) << 4;
    s.BY[i] += (((ny * push) / d) | 0) << 4;
    const vn = ((s.BVX[i] * nx + s.BVY[i] * ny) / d) | 0;
    if (vn < 0) {
      s.BVX[i] -= ((vn * nx) / d) | 0;
      s.BVY[i] -= ((vn * ny) / d) | 0;
    }
  }
}

function scatter(s) {
  for (let j = 0; j < 52; j++) {
    const i = blow(s, (2 + rndi(s, 60)) << 12, (4 + rndi(s, 120)) << 12, 0, -RISE, 0);
    if (i >= 0) s.BAGE[i] = ((lifeOf(s, i) * rndi(s, 256)) >> 8) << 8;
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
  s.hv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.sv = cl(kv[2], -256, 256);
  s.rv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ni = ni;
    s.n = COUNTS[ni];
    for (let i = 0; i < NL; i++) placeLamp(s, i);
    for (let j = 0; j < 3; j++) {
      s.EPX[j] = rndi(s, 65536);
      s.EPY[j] = rndi(s, 65536);
    }
    s.gt = 900 + rndi(s, 2400);
    s.ot = 3600 + rndi(s, 4800);
    s.bt = 1200 + rndi(s, 2400);
    scatter(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ni !== s.ni) {
    // the new lamps come on where they stand, the old ones stay
    const n = COUNTS[ni];
    s.ni = ni;
    for (let i = s.n; i < n; i++) placeLamp(s, i);
    s.n = n;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

function bubble(s, i) {
  const FB = s.FB;
  const pop = s.BPOP[i];
  const r8 = radiusOf(s, i);
  const r4 = r8 >> 4;
  const cx4 = s.BX[i] >> 8, cy4 = s.BY[i] >> 8;
  const p = pop >= 0 ? ((pop * 256) / POPT) | 0 : 0;
  const rr4 = pop >= 0 ? r4 + ((r4 * p * 3) >> 9) : r4;
  const rsq = rr4 * rr4;
  const I8 = ((8 << 16) / rr4) | 0;
  const RN = ((1 << 16) / r4) | 0;
  const RIB = ((1 << 24) / (r4 * r4)) | 0;
  // the rim adds nothing from 168/256 LED outside it, and that is at most 11/16 LED out
  const ro = rr4 + 11;
  const QO = ((64 << 16) / ro) | 0;
  let y0 = (cy4 - ro + 7) >> 4, y1 = (cy4 + ro - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (y0 > y1 || cx4 + ro < 0 || cx4 - ro > W * 16) return;
  let Lb = s.BL[i];
  if (Lb > 300) Lb = 300;
  const gR = (MOON * 150 + Lb * at3(LAMPR, s.hv)) >> 8, gG = (MOON * 180 + Lb * at3(LAMPG, s.hv)) >> 8;
  const gB = (MOON * 256 + Lb * at3(LAMPB, s.hv)) >> 8;
  // the film's thickness at the middle, draining over the bubble's life
  const life = lifeOf(s, i) << 8;
  let af = ((s.BAGE[i] >> 8) * 256 / (life >> 8)) | 0;
  if (af > 256) af = 256;
  const T0 = soap(s, TMIN) + (((soap(s, TMAX) - soap(s, TMIN)) * s.BTU[i]) >> 8);
  const Tb = 6 + (((T0 - 6) * (256 - af)) >> 8);
  const ph1 = s.BPH[i], ph2 = (-((s.BPH[i] * 3) >> 1)) & 65535;
  const da = (s.BD[i] + (s.BPH[i] >> 3)) & 65535;
  const c = cosF(da), sn = sinF(da);
  // the film's two swirls and a pop's spray turn along the bubble's own axes, in angle per 1/16 LED times 16
  const RC = (RN * c) >> 8, RS = (RN * sn) >> 8;
  const U1 = (RC * 140) >> 10, V1 = (RS * 140) >> 10;
  const U2 = (RS * 90) >> 10, V2 = -((RC * 90) >> 10);
  const U3 = (RC * 900) >> 10, V3 = (RS * 900) >> 10;
  // inside this the rim is down to a twentieth and the face is all that is left, too faint on a bubble in the dark
  // to draw; a pop draws only outside its ring
  const hole = pop >= 0 ? rsq - 1 : Lb < 24 ? rsq - 40 * rr4 - 64 : 0;
  const rh = hole > 0 ? isqrt(hole) : 0;
  const QH = rh > 0 ? (((64 << 16) + rh - 1) / rh) | 0 : 0;
  for (let y = y0; y <= y1; y++) {
    const dy4 = y * 16 + 8 - cy4;
    const ady = dy4 < 0 ? -dy4 : dy4;
    if (ady >= ro) continue;
    const dy2 = dy4 * dy4;
    // the row's columns: a little wider than the circle, and the hole a little narrower than its own
    const w = (ro * (CW[(ady * QO) >> 16] + 1) + 255) >> 8;
    let xa = (cx4 - w + 7) >> 4, xb = (cx4 + w - 8) >> 4;
    if (xa < 0) xa = 0;
    if (xb > W - 1) xb = W - 1;
    // the columns of the hollow, ka to kb, which the row skips
    let ka = W, kb = W;
    if (ady < rh) {
      const wh = (rh * CW[(ady * QH + 65535) >> 16]) >> 8;
      ka = (cx4 - wh + 7) >> 4;
      kb = (cx4 + wh - 8) >> 4;
      if (ka > kb) ka = kb = W;
    }
    const dyn = (dy4 * RN) >> 8;
    const td = Tb + ((dyn * 34) >> 8);
    for (let part = 0; part < 2; part++) {
      const xs = part === 0 ? xa : kb + 1 > xa ? kb + 1 : xa;
      const xe = part === 0 ? (ka - 1 < xb ? ka - 1 : xb) : xb;
      if (xs > xe) continue;
      const ox = xs * 16 + 8 - cx4;
      let o = (y * W + xs) * 3;
      if (pop >= 0) {
        // the spray of a pop, a ring that opens and breaks into drops
        let b3 = ((ox * U3 + dy4 * V3) >> 4) + ph1;
        for (let dx4 = ox, x = xs; x <= xe; x++, dx4 += 16, o += 3, b3 += U3) {
          const e8 = ((dx4 * dx4 + dy2 - rsq) * I8) >> 16;
          if (e8 >= 168 || e8 < 0) continue;
          const fr = SN[(b3 >> 4) & 4095];
          if (fr <= 0) continue;
          const a = (((EP[(e8 + 640) >> 3] * (256 - p)) >> 8) * (fr >> 6)) >> 8;
          FB[o] += (200 * a * gR) >> 16;
          FB[o + 1] += (205 * a * gG) >> 16;
          FB[o + 2] += (215 * a * gB) >> 16;
        }
        continue;
      }
      let b1 = ((ox * U1 + dy4 * V1) >> 4) + ph1;
      let b2 = ((ox * U2 + dy4 * V2) >> 4) + ph2;
      for (let dx4 = ox, x = xs; x <= xe; x++, dx4 += 16, o += 3, b1 += U1, b2 += U2) {
        const d2 = dx4 * dx4 + dy2;
        const e8 = ((d2 - rsq) * I8) >> 16;
        if (e8 >= 168) continue;
        let a = EP[e8 < -640 ? 0 : (e8 + 640) >> 3];
        const u = (d2 * RIB) >> 16;
        if (u < 256) a += FP[u];
        if (a > 256) a = 256;
        let t = td + S22[(b1 >> 6) & 1023] + S12[(b2 >> 6) & 1023];
        t = (t < 0 ? 0 : t > 255 ? 255 : t) * 3;
        FB[o] += (PAL[t] * a * gR) >> 16;
        FB[o + 1] += (PAL[t + 1] * a * gG) >> 16;
        FB[o + 2] += (PAL[t + 2] * a * gB) >> 16;
      }
    }
  }
  if (pop >= 0) return;
  // the lamp's reflection on the side that faces it, and the moon's at the top left
  const li = s.BLI[i];
  if (li >= 0 && Lb > 0) {
    let hx = 0, hy = -((r4 * 150) >> 8);
    const vx = (s.LX[li] - s.BX[i]) >> 8, vy = (s.LY[li] - s.BY[i]) >> 8;
    const len = isqrt(vx * vx + vy * vy);
    if (len > 16) {
      hx = ((vx * ((r4 * 150) >> 8)) / len) | 0;
      hy = ((vy * ((r4 * 150) >> 8)) / len) | 0;
    }
    spot(FB, cx4 + hx, cy4 + hy, (Lb > 256 ? 256 : Lb) * 200, 255, 236, 200);
  }
  const m = -((r4 * 108) >> 8);
  spot(FB, cx4 + m, cy4 + m, 60 * 256, 170, 200, 255);
}

// a reflection of strength k/65536 around (hx4, hy4) in 1/16 LED, in the colour r, g, b
function spot(FB, hx4, hy4, k, r, g, b) {
  let y0 = (hy4 - 17 + 7) >> 4, y1 = (hy4 + 17 - 8) >> 4;
  let x0 = (hx4 - 17 + 7) >> 4, x1 = (hx4 + 17 - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (x0 < 0) x0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (x1 > W - 1) x1 = W - 1;
  for (let y = y0; y <= y1; y++) {
    const ey = y * 16 + 8 - hy4;
    for (let x = x0; x <= x1; x++) {
      const ex = x * 16 + 8 - hx4;
      const h2 = ex * ex + ey * ey;
      if (h2 >= 316) continue;
      const h = (HP[h2 >> 2] * k) >> 16;
      const o = (y * W + x) * 3;
      FB[o] += (h * r) >> 8;
      FB[o + 1] += (h * g) >> 8;
      FB[o + 2] += (h * b) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const LB = s.LB, FB = s.FB;
  // the lamps' light on the wall, each pool the product of its row's light and its column's
  LB.fill(0);
  const R = RADL[s.ni];
  const RI = (65536 / (R * R)) | 0;
  for (let i = 0; i < s.n; i++) {
    const lx4 = s.LX[i] >> 8, ly4 = s.LY[i] >> 8;
    let x0 = (lx4 >> 4) - R, x1 = (lx4 >> 4) + R, y0 = (ly4 >> 4) - R, y1 = (ly4 >> 4) + R;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    const lv = s.LV[i];
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - lx4;
      const u = (dx * dx * RI) >> 16;
      GX[x] = u < 256 ? GP[u] : 0;
    }
    for (let y = y0; y <= y1; y++) {
      const dy = y * 16 + 8 - ly4;
      const u = (dy * dy * RI) >> 16;
      if (u >= 256) continue;
      const gy = (GP[u] * lv) >> 8;
      const row = y * W;
      for (let x = x0; x <= x1; x++) LB[row + x] += (GX[x] * gy) >> 8;
    }
  }
  // the wall in the moonlight, brighter at the top and a little toward the left, and the pools on it
  const gl = s.gl;
  const pr = (at3(POOLR, s.hv) * gl) >> 8, pg = (at3(POOLG, s.hv) * gl) >> 8, pb = (at3(POOLB, s.hv) * gl) >> 8;
  for (let y = 0, p = 0; y < H; y++) {
    const r = WY[y * 3], g = WY[y * 3 + 1], b = WY[y * 3 + 2];
    for (let x = 0; x < W; x++, p++) {
      const o = p * 3, L = LB[p];
      FB[o] = r - WX[x * 3] + ((L * pr) >> 8);
      FB[o + 1] = g - WX[x * 3 + 1] + ((L * pg) >> 8);
      FB[o + 2] = b - WX[x * 3 + 2] + ((L * pb) >> 8);
    }
  }
  for (let i = 0; i < NB; i++) if (s.BA[i]) bubble(s, i);
  for (let y = 0, o = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) {
      const r = FB[o], g = FB[o + 1], b = FB[o + 2];
      display.setPixel(x, y, TM[r > 1023 ? 1023 : r], TM[g > 1023 ? 1023 : g], TM[b > 1023 ? 1023 : b]);
    }
}
