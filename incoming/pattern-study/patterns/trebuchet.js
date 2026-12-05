// ===== Patternflow pattern =====
// Title:   Trebuchet
// Family:  trebuchet
// Idea:    A counterweight trebuchet in silhouette against a dusk sky unwinds, its arm whipping the sling round until the pin lets the stone go on a comet-tailed arc to the far field, where it digs a crater that the grass slowly covers, and then winds itself back and takes a new stone.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the counterweight trebuchet as a double pendulum with a hinged weight (Lagrangian arm and sling, a standard textbook model, no named author); the pin release, the ground drag, the dust, craters and the drawing original, pattern round 352
// Round:   352
// ===============================
// @matrix 64x128
// @knobs Pin=-1..1, Ballast=1..3.5, Sling=-1..1, Breeze=-1..1
//
// Knob 1: Pin. The arm angle at which the pin lets the sling go, from -1, a pin that opens early (the stone climbs almost straight up and back and drops behind the frame), through 0, the opening, where the stone leaves at about 60 degrees and lands in the middle of the far field, to about 0.45, where it skims out of the panel, and on to 1, a pin that holds too long (the stone is flung low and ploughs into the ground in front of the frame, and at the very end is thrown back over it). It sets the shape of the arc more than any other knob.
// Knob 2: Ballast. The counterweight, 1 to 3.5 and 2 at the opening. The box really grows (6 LED wide at 1, 8.6 at 2, 12 at 3.5), the arm falls harder and swings through a different pose, and the stone leaves faster: from a low lob that comes down by the frame to a high one that drops at the right edge. Every throw also draws its own load, up to 16 percent either way.
// Knob 3: Sling. The sling's length, 6 LED at -1, 13 at the opening and 20 at 1. A short sling rides straight with the arm and throws a plain arc; a long one trails far behind, drags on the ground longer and whips round at the top, so the stone leaves higher and much faster.
// Knob 4: Breeze. The wind, from -1 (against the throw, 30 LED a second) to 1 (with it), 0.06 at the opening. It pushes the stone along its arc, so the comet tail and the ghost arcs of the last throws curve its way, and it blows the dust, lays the grass over, streams the pennant on the mast and sends the clouds across the sky at up to 35 LED a second. Each throw adds a gust of its own, up to 9 LED a second either way.
//
// The picture. A low sun sits behind the far ridges at the left, so the frame and the long arm stand in black against amber, and the sky climbs through rose and magenta to a deep violet at the top, where twelve stars twinkle. Four streaks of cloud drift across it with undersides lit orange, and slow clocks of 215 and 330 s shift the whole sky between two dusks. A tall A-frame carries the axle; the arm is a 22 LED lever with the sling and stone on the long end and a hinged box on the 10 LED short end that swings like a pendulum as the arm moves. A pennant on a short mast above the axle hangs in a calm and streams downwind. The stone glows cream and orange inside a wide bloom and trails a comet. The path it flew stays lit for 1.4 s, then holds as a dotted arc that fades over about 29 s. Craters are notches cut in the ground's lit edge. Dark grass tufts with lit tips stand along it, bend with the wind, and grow back over a crater in a minute or two.
//
// The throw. A catch holds the arm down. When it lets go the box falls and the arm turns about the axle. The long end lifts the sling, which first drags the stone along the ground (the stone slides under the rope until the rope is 50 degrees off the ground, then lifts) and then swings round as a free pendulum on the arm's tip. Arm angle b and sling angle g obey the two Lagrange equations of the arm (moment of inertia I) and the sling (length L, stone mass m). The stone flies with gravity, drag and the wind. After the release the arm swings on for a second as a damped pendulum with an empty sling, a winch wraps it back over 2.4 to 3.6 s, and the next stone is dropped in. The first throw starts 0.35 s in, after three earlier throws have been run at once so that their ghost arcs and craters are already there.
//
// What never repeats. Each throw draws its stone (2 to 3.3 LED in radius, so its mass), the load on the counterweight, the pin's own jitter (6 degrees either way), a gust, and how long the machine rests (0.6 to 3 s) and winds. Craters pile up and heal over minutes, grass grows back at its own rate, and the sky and the clouds keep their own slow clocks.
//
// The device twin, trebuchet.h, draws the same frames: the model is written in the same order of operations (every step rounded to single precision here with Math.fround), the tables are integer, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64;
const H = 128;
const F = Math.fround;
const STEP_US = 4000; // 250 model steps a second
const HS = F(0.004);
const MAXUS = 100000;

const PX = 35; // the axle, pixel column and row
const PY = 91;
const GY = 118; // the ground's lit edge
const HP = F(27); // axle height above the ground
const L1 = F(22); // long arm
const L2 = F(10); // short arm
const GRAV = F(100);
const KLD = F(0.6); // stone drag
const MADD = F(32.5); // the arm's own weight times its lever (5 x 6.5)
const IA = F(638); // the arm's moment of inertia
const BETA0 = F(0.43633232); // the arm at rest, 25 degrees back from straight down
const TWO_PI = F(6.2831855);
const PI = F(3.1415927);
const K_IDX = F(162.97466); // table steps a radian
const INV14 = F(1 / 16384);
const INV16 = F(1 / 65536);
const INV2PI = F(0.15915494);
const COS40 = F(0.76604444);
const MP = F(0.12); // the empty pouch
const WSC = F(30); // LED a second at Breeze 1
const WMAXF = F(40);

const NPATH = 4;
const PLEN = 160;
const NTAIL = 88;
const ND = 32; // dust grains at most
const NT = 14; // grass tufts
const SIM_PRE = 3; // throws run at once before the first frame

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// sine in Q14, 1024 steps a turn (Bhaskara's rational formula)
const SIN = new Int16Array(1024);
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
// acos(i / 64) in Q12 radians
const ACOS = new Int16Array([6434, 6370, 6306, 6242, 6178, 6114, 6049, 5985, 5921, 5856, 5791, 5726, 5661, 5596, 5531, 5465, 5399, 5333, 5266, 5199, 5132, 5065, 4997, 4928, 4859, 4790, 4720, 4650, 4579, 4508, 4436, 4363, 4289, 4215, 4140, 4064, 3987, 3909, 3830, 3750, 3669, 3586, 3502, 3416, 3329, 3240, 3149, 3056, 2960, 2862, 2761, 2657, 2549, 2437, 2321, 2199, 2070, 1934, 1788, 1630, 1456, 1259, 1027, 725, 0]);
// the arm angle that opens the pin for each eighth of Pin, in hundredths of a degree
const PINB = new Int16Array([10150, 10500, 10850, 11200, 11550, 11900, 12250, 12600, 12950, 13400, 13850, 14800, 17500, 20500, 23500, 25300, 27500]);

// a smooth step 256 to 0 over 256 steps
const PROF = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const u = 256 - i;
  PROF[i] = (u * u * (768 - 2 * u)) >> 16;
}
// 2^24 over a segment's length in Q4
const RCP = new Int32Array(256);
for (let i = 1; i < 256; i++) RCP[i] = (16777216 / i) | 0;
// the weights of a soft line across the rows it touches, for each half width (20, 28, 32 and 40 Q4), each of four slopes and each of 16 places of its centre inside a row: the first row, how many rows, then their weights
const SWD = [20, 28, 32, 40];
const SCF = [247, 229, 210, 191];
const STW = new Uint8Array(4 * 4 * 16 * 8);
for (let hi = 0; hi < 4; hi++) {
  const hw = SWD[hi];
  const ihw = (65536 / hw) | 0;
  for (let ci = 0; ci < 4; ci++) {
    for (let f = 0; f < 16; f++) {
      const t = ((hi * 4 + ci) * 16 + f) * 8;
      let first = -1, last = -1;
      const wv = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let j = -4; j < 4; j++) {
        let d = j * 16 + 8 - f;
        d = d < 0 ? -d : d;
        const dp = (d * SCF[ci]) >> 8;
        let w = dp >= hw ? 0 : PROF[(dp * ihw) >> 8];
        w = w > 255 ? 255 : w < 30 ? 0 : w;
        wv[j + 4] = w;
        if (w > 0) {
          if (first < 0) first = j + 4;
          last = j + 4;
        }
      }
      STW[t] = first;
      STW[t + 1] = last - first + 1;
      for (let k = 0; k < last - first + 1 && k < 6; k++) STW[t + 2 + k] = wv[first + k];
    }
  }
}
// the sky by row, at two dusks, from keys at rows 0, 30, 58, 80, 94, 104, 112 and 118
const SKYA = new Uint8Array(H * 3);
const SKYB = new Uint8Array(H * 3);
{
  const KY = [0, 30, 58, 80, 94, 104, 112, 118];
  const KA = [[10, 4, 32], [20, 8, 50], [38, 14, 70], [70, 22, 82], [150, 44, 82], [236, 100, 60], [255, 160, 80], [255, 184, 100]];
  const KB = [[6, 6, 36], [10, 12, 52], [20, 18, 70], [42, 26, 84], [112, 36, 92], [206, 56, 68], [246, 108, 84], [255, 146, 110]];
  for (let y = 0; y < H; y++) {
    let k = 0;
    while (k < 6 && y >= KY[k + 1]) k++;
    const span = KY[k + 1] - KY[k];
    const u = y >= KY[7] ? span : y - KY[k];
    for (let c = 0; c < 3; c++) {
      SKYA[y * 3 + c] = KA[k][c] + (((KA[k + 1][c] - KA[k][c]) * u) / span | 0);
      SKYB[y * 3 + c] = KB[k][c] + (((KB[k + 1][c] - KB[k][c]) * u) / span | 0);
    }
  }
}
// the far ridge and the hills in front of it, the row each starts at by column
const RDG = new Uint8Array(W);
const HIL = new Uint8Array(W);
for (let x = 0; x < W; x++) {
  RDG[x] = 104 + ((SIN[(x * 14 + 100) & 1023] * 3) >> 14) + ((SIN[(x * 37 + 500) & 1023] * 2) >> 14);
  HIL[x] = 111 + ((SIN[(x * 23 + 700) & 1023] * 3) >> 14) + ((SIN[(x * 61 + 90) & 1023] * 1) >> 14);
}
// a crater's bowl, 256 in the middle to 0 at the rim, by sixteenths of its radius
const BOWL = new Uint16Array(17);
for (let i = 0; i <= 16; i++) BOWL[i] = 256 - ((i * i) >> 0);
// where the grass tufts stand, how tall each grows, and the lean that each row of a tuft takes of the wind
const CLA = [50, 130, 190, 200, 170, 140, 80]; // a cloud's rows: dark on top, a lit underside
const CLR = [40, 44, 52, 70, 150, 238, 255];
const CLG = [14, 16, 18, 26, 50, 116, 150];
const CLB = [70, 80, 88, 96, 100, 96, 100];
const TX = new Uint8Array(NT);
const TH = new Uint8Array(NT);
{
  let s = 12345;
  for (let i = 0; i < NT; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    TX[i] = 1 + i * 3 + ((s >>> 16) & 1);
    TH[i] = 3 + ((s >>> 20) % 3);
  }
}
// the first stars, high in the sky: where they stand and where each is in its twinkle
const NS = 12;
const SXT = new Uint8Array(NS);
const SYT = new Uint8Array(NS);
const SPT = new Uint16Array(NS);
{
  let s = 777;
  for (let i = 0; i < NS; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    SXT[i] = 2 + ((s >>> 16) % 60);
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    SYT[i] = 2 + ((s >>> 16) % 46);
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    SPT[i] = (s >>> 16) & 1023;
  }
}
// the comet: colour and strength by age in 16 ms samples
const TC = new Uint8Array(NTAIL * 3);
const TS = new Uint8Array(NTAIL);
{
  const KK = [[255, 250, 225], [255, 205, 120], [255, 128, 50], [214, 60, 70], [130, 34, 110]];
  const KP = [0, 10, 30, 58, 87];
  for (let s = 0; s < NTAIL; s++) {
    let k = 0;
    while (k < 3 && s >= KP[k + 1]) k++;
    const u = s - KP[k], sp = KP[k + 1] - KP[k];
    for (let c = 0; c < 3; c++) TC[s * 3 + c] = KK[k][c] + (((KK[k + 1][c] - KK[k][c]) * u) / sp | 0);
    const A = Math.floor(((NTAIL - s) * 4096) / NTAIL);
    TS[s] = ((((255 * A) >> 4) * (5325 - ((1229 * A) >> 12))) >> 20);
  }
}
// how bright a ghost arc is by its age, in 128 ms steps after the comet is gone
const GHA = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const u = 260 - i;
  GHA[i] = Math.floor((220 * u * u) / 67600);
}
// the comet's stamps: 7 by 7 weights for a big, a middle and a small head, flat in the middle and soft at the rim
const KL = new Uint8Array(49);
const KM = new Uint8Array(49);
const KS = new Uint8Array(49);
{
  const R2 = [207, 108, 46];
  const KK = [KL, KM, KS];
  for (let k = 0; k < 3; k++) {
    const ir = (16777216 / R2[k]) | 0;
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 7; i++) {
        const d2 = ((i - 3) * (i - 3) + (j - 3) * (j - 3)) * 16;
        const w = d2 >= R2[k] ? 0 : PROF[(d2 * ir) >> 16];
        KK[k][j * 7 + i] = w > 127 ? 255 : w * 2;
      }
  }
}
// a glow along the comet: 9 by 9 weights, soft all through
const KG = new Uint8Array(81);
{
  const R2 = 339;
  const ir = 49554;
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 9; i++) {
      const d2 = ((i - 4) * (i - 4) + (j - 4) * (j - 4)) * 16;
      KG[j * 9 + i] = d2 >= R2 ? 0 : PROF[(d2 * ir) >> 16] > 255 ? 255 : PROF[(d2 * ir) >> 16];
    }
}

// sine and cosine of an angle in radians, from the table and linear between its steps
let SN = 0;
let CS = 0;
function sincos(x) {
  const f = F(x * K_IDX);
  const i = Math.floor(f);
  const fr = F(f - i);
  const s0 = SIN[i & 1023], s1 = SIN[(i + 1) & 1023];
  const c0 = SIN[(i + 256) & 1023], c1 = SIN[(i + 257) & 1023];
  SN = F(F(s0 + F(F(s1 - s0) * fr)) * INV14);
  CS = F(F(c0 + F(F(c1 - c0) * fr)) * INV14);
}

function newState() {
  return {
    ready: false, acc: 0, smp: 0, sm4: 0,
    // the knobs as floats in their ranges, and what follows from them
    pin: 0, ball: F(2), sling: 0, breeze: F(0.06), wBase: F(1.2),
    // the machine
    ph: 0, beta: BETA0, bd: 0, bdd: 0, gam: 0, gd: 0, phi: 0, pw: 0, tsw: 0, tfree: 0, rwt: 0, rwT: F(1), rwB: 0, hold: 300000, loadT: 350000,
    // this throw
    rS: F(2.6), jM: 1, jP: 0, gust: 0, rwUs: 2800000,
    Ls: F(13), invLs: F(1 / 13), mc: F(12), I: F(1838), Kr: F(87.5), mS: 1, m: 1, betaRel: F(2.3), betaLift: 0, hLift: F(10), aK: 0, GKb: 0, Ib: 0, mu: 0, mL: 0, dampB: 0, dampG: 0,
    bw: F(8.6), bh: F(7), ell: F(5.5),
    // the stone in flight
    fly: false, fx: 0, fy: 0, fvx: 0, fvy: 0, ft: 0, flash: 0, flx: 0, fly2: 0,
    // sample paths of the last throws
    pc: 0, pn: new Int32Array(NPATH), ps: new Int32Array(NPATH),
    pxq: new Int16Array(NPATH * PLEN), pyq: new Int16Array(NPATH * PLEN),
    // the ground
    terr: new Int32Array(W), gr: new Int32Array(W), healUs: 0, growUs: 0,
    // dust
    dx: new Float32Array(ND), dy: new Float32Array(ND), dvx: new Float32Array(ND), dvy: new Float32Array(ND), dl: new Int32Array(ND), dm: new Int32Array(ND), dsz: new Uint8Array(ND), dn: 0, dragUs: 0, dragN: 0,
    // slow clocks, 32-bit microsecond counters
    c1: 0x2f1a9c35, c2: 0x7b3e0d12, c3: 0x41c8e6a7, c4: 0x13579bdf, c5: 0x9e3779b9, c6: 0x5bd1e995,
    cph: new Int32Array(4),
    fb: new Uint8Array(W * H * 3),
  };
}

// the arm angle that opens the pin, from the knob: linear between eighths of its range
function pinBeta(pin) {
  const f = F(F(pin + 1) * 8);
  let i = Math.floor(f);
  i = clampi(i, 0, 15);
  const fr = F(f - i);
  const a = PINB[i], b = PINB[i + 1];
  const deg = F(a + F(F(b - a) * fr));
  return F(deg * F(0.000174532925));
}

// the rope's angle from straight down when it lies on the ground from the arm's tip: minus the angle whose cosine is the tip's height over the rope's length
function gamRest(st, cB) {
  const hh = F(F(HP - st.rS) - F(L1 * cB));
  const cg = F(hh * st.invLs);
  if (cg >= 1) return 0;
  const x = F((cg < 0 ? 0 : cg) * 64);
  let i = Math.floor(x);
  i = i > 63 ? 63 : i;
  const fr = F(x - i);
  const a = ACOS[i], b = ACOS[i + 1];
  return F(-F(F(a + F(F(b - a) * fr)) * F(1 / 4096)));
}

// what the knobs and this throw's draws make of the machine, and the constants of its equations
function derive(st, kv) {
  const k0 = F(kv[0]), k1 = F(kv[1]), k2 = F(kv[2]), k3 = F(kv[3]);
  st.pin = k0 < -1 ? F(-1) : k0 > 1 ? F(1) : k0;
  st.ball = k1 < 1 ? F(1) : k1 > 3.5 ? F(3.5) : k1;
  st.sling = k2 < -1 ? F(-1) : k2 > 1 ? F(1) : k2;
  st.breeze = k3 < -1 ? F(-1) : k3 > 1 ? F(1) : k3;
  st.wBase = F(st.breeze * WSC);
  st.Ls = F(13 + F(7 * st.sling));
  st.invLs = F(1 / st.Ls);
  const bm = F(st.ball * st.jM);
  st.mc = F(13 * F(F(0.55) + F(F(0.225) * bm)));
  st.I = F(IA + F(st.mc * 100));
  st.Kr = F(F(st.mc * L2) - MADD);
  st.mS = F(F(F(st.rS * st.rS) * st.rS) * F(0.0569));
  st.betaRel = F(pinBeta(st.pin) + st.jP);
  st.hLift = F(st.Ls * COS40);
  st.bw = F(F(3.8) + F(F(2.4) * bm));
  st.bh = F(F(3.2) + F(F(1.9) * bm));
  st.ell = F(F(2) + F(st.bh * F(0.5)));
  st.aK = F(F(GRAV * st.Kr) / st.I);
}

// the constants of the arm-and-sling equations for a stone of mass m on the sling
function massive(st, m) {
  st.m = m;
  st.Ib = F(st.I + F(m * F(L1 * L1)));
  st.mu = F(m * L1);
  st.mL = F(m * F(L1 * L1));
  st.GKb = F(GRAV * F(st.Kr - F(m * L1)));
}

// the next stone: its size, the counterweight's load, the pin's jitter, a gust, how long the machine rests and winds
function load(st) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32();
  st.rS = F(F(2) + F(F(1.3) * F((r1 & 0xffff) * INV16)));
  st.jM = F(F(0.84) + F(F(0.32) * F((r1 >>> 16) * INV16)));
  st.jP = F(F(F((r2 & 0xffff) * INV16) - F(0.5)) * F(0.22));
  st.gust = F(F(F((r2 >>> 16) * INV16) - F(0.5)) * F(18));
  st.hold = 600000 + (r3 & 0xffff) * 36;
  st.rwUs = 2400000 + (r3 >>> 16) * 18;
  st.loadT = 0;
}

// the machine wound back, the stone on the ground, the sling laid out
function rewound(st) {
  st.ph = 0;
  st.beta = BETA0;
  st.bd = 0;
  st.bdd = 0;
  sincos(BETA0);
  st.gam = gamRest(st, CS);
  st.gd = 0;
  st.phi = 0;
  st.pw = 0;
}

function dustAdd(st, x, y, vx, vy, life, size) {
  const i = st.dn % ND;
  st.dn++;
  st.dx[i] = x;
  st.dy[i] = y;
  st.dvx[i] = vx;
  st.dvy[i] = vy;
  st.dl[i] = life;
  st.dm[i] = life;
  st.dsz[i] = size;
}

// the wind the dust and the grass feel: the knob with a slow gust over it
function windVis(st) {
  return F(st.wBase + F(F(SIN[st.c3 >>> 22] * INV14) * F(2.5)));
}

// a crater and a burst of dust where the stone lands
function impact(st) {
  const xl = F(PX + st.fx);
  const v = F(Math.sqrt(F(F(st.fvx * st.fvx) + F(st.fvy * st.fvy))));
  let R = F(F(3) + F(F(F(0.7) * st.rS) + F(F(0.035) * v)));
  R = R > 9 ? F(9) : R;
  let D = F(F(0.9) + F(F(0.022) * v));
  D = D < F(1.2) ? F(1.2) : D > F(3.8) ? F(3.8) : D;
  const dq = Math.floor(F(D * 256));
  const ir = F(16 / R);
  const x0 = Math.floor(F(xl - R)), x1 = Math.floor(F(xl + R));
  for (let xi = x0; xi <= x1; xi++) {
    if (xi < 0 || xi >= W) continue;
    let d = F(F(xi + F(0.5)) - xl);
    d = d < 0 ? F(-d) : d;
    const bi = Math.floor(F(d * ir));
    if (bi > 16) continue;
    const add = (dq * BOWL[bi]) >> 8;
    let t = st.terr[xi] + add;
    t = t > 1280 ? 1280 : t;
    st.terr[xi] = t;
  }
  const g0 = Math.floor(F(xl - F(R + 1))), g1 = Math.floor(F(xl + F(R + 1)));
  for (let xi = g0; xi <= g1; xi++) if (xi >= 0 && xi < W) st.gr[xi] = 0;
  // dust: up to 22 grains thrown up and out, carried by the wind
  const n = clampi(10 + Math.floor(F(v * F(0.15))), 10, 24);
  const yg = F(GY - F(st.terr[clampi(Math.floor(xl), 0, W - 1)] * F(-1 / 256)));
  for (let k = 0; k < n; k++) {
    const r1 = rnd32(), r2 = rnd32();
    const u1 = F(F((r1 & 0xffff) * INV16) - F(0.5));
    const u2 = F((r1 >>> 16) * INV16);
    const u3 = F((r2 & 0xffff) * INV16);
    const sp = F(F(14) + F(v * F(0.25)));
    const vx = F(F(F(u1 * F(1.8)) * sp) + F(st.fvx * F(0.12)));
    const vy = F(-F(sp * F(F(0.4) + F(F(0.6) * u2))));
    const life = 1200 + Math.floor(F(u3 * 1800));
    dustAdd(st, F(xl + F(u1 * 2)), F(yg - 1), vx, vy, life, (r2 >>> 16) & 1);
  }
}

// terrain height at a pixel column, in LED below the ground's edge, from the stone's x
function digAt(st, x) {
  const xi = Math.floor(F(PX + x));
  return xi < 0 || xi >= W ? 0 : F(st.terr[xi] * F(1 / 256));
}

function release(st) {
  sincos(st.beta);
  const sB = SN, cB = CS;
  sincos(st.gam);
  const sG = SN, cG = CS;
  st.fx = F(-F(L1 * sB) - F(st.Ls * sG));
  st.fy = F(-F(L1 * cB) - F(st.Ls * cG));
  st.fvx = F(-F(F(L1 * st.bd) * cB) - F(F(st.Ls * st.gd) * cG));
  st.fvy = F(F(F(L1 * st.bd) * sB) + F(F(st.Ls * st.gd) * sG));
  st.fly = true;
  st.ft = 0;
  st.flash = 140000;
  st.flx = st.fx;
  st.fly2 = st.fy;
  st.pc = (st.pc + 1) % NPATH;
  st.pn[st.pc] = 0;
  st.ps[st.pc] = st.smp;
  massive(st, MP);
  st.dampB = F(2.2);
  st.dampG = F(1.2);
  st.ph = 3;
  st.tfree = 1000000;
}

function trigger(st) {
  massive(st, st.mS);
  st.dampB = F(0.08);
  st.dampG = F(0.05);
  st.ph = 1;
  st.bd = 0;
  st.tsw = 0;
  st.dragUs = 0;
  st.dragN = 0;
}

function startRewind(st) {
  st.ph = 4;
  st.rwt = 0;
  st.rwB = st.beta;
  st.rwT = F(st.rwUs * F(0.000001));
}

// one 4 ms step of everything that moves
function step(st) {
  st.sm4++;
  let sB = 0, cB = 1;
  // the arm
  if (st.ph === 1) {
    sincos(st.beta);
    sB = SN;
    const bdd = F(st.aK * sB);
    st.bdd = bdd;
    st.bd = F(st.bd + F(F(bdd - F(st.dampB * st.bd)) * HS));
    st.beta = F(st.beta + F(st.bd * HS));
    sincos(st.beta);
    sB = SN;
    cB = CS;
    st.tsw += STEP_US;
    // the stone slides under the rope until the rope is 50 degrees off the ground, kicking up a little dust
    const hh = F(F(HP - st.rS) - F(L1 * cB));
    st.dragUs += STEP_US;
    if (st.dragUs >= 40000 && st.dragN < 6) {
      st.dragUs = 0;
      st.dragN++;
      const cg = F(hh * st.invLs);
      if (cg < 1) {
        const xs = F(F(-F(L1 * sB)) + F(st.Ls * F(Math.sqrt(F(1 - F(cg * cg))))));
        const r1 = rnd32();
        const u1 = F(F((r1 & 0xffff) * INV16) - F(0.5));
        dustAdd(st, F(PX + F(xs + F(F(2) * st.rS))), F(GY - 1), F(F(14) + F(u1 * 8)), F(F(-8) - F(F((r1 >>> 16) * INV16) * 8)), 500 + ((r1 >>> 8) & 0x1ff), 0);
      }
    }
    if (hh >= st.hLift) {
      st.ph = 2;
      st.betaLift = st.beta;
      st.gam = gamRest(st, cB);
      sincos(st.gam);
      const sg = SN;
      const ssg = sg < 0 ? F(-sg) : sg;
      const den = F(st.Ls * (ssg < F(0.45) ? F(0.45) : ssg));
      st.gd = ssg < F(0.02) ? 0 : F(F(F(L1 * sB) * st.bd) * F(1 / den));
    }
  } else if (st.ph === 2 || st.ph === 3) {
    sincos(st.beta);
    sB = SN;
    cB = CS;
    sincos(st.gam);
    const sG = SN, cG = CS;
    const c = F(F(cB * cG) + F(sB * sG));
    const s = F(F(sB * cG) - F(cB * sG));
    const gd2 = F(st.gd * st.gd);
    const bd2 = F(st.bd * st.bd);
    const R1 = F(F(st.GKb * sB) - F(F(F(st.mu * st.Ls) * s) * gd2));
    const R2 = F(F(-F(GRAV * sG)) + F(F(L1 * s) * bd2));
    const den = F(st.Ib - F(F(st.mL * c) * c));
    const inv = F(1 / den);
    const bdd = F(F(R1 - F(F(st.mu * c) * R2)) * inv);
    const gdd = F(F(F(F(st.Ib * R2) - F(F(L1 * c) * R1)) * inv) * st.invLs);
    st.bdd = bdd;
    st.bd = F(st.bd + F(F(bdd - F(st.dampB * st.bd)) * HS));
    st.beta = F(st.beta + F(st.bd * HS));
    st.gd = F(st.gd + F(F(gdd - F(st.dampG * st.gd)) * HS));
    st.gam = F(st.gam + F(st.gd * HS));
    sincos(st.beta);
    sB = SN;
    cB = CS;
    st.tsw += STEP_US;
    if (st.ph === 2) {
      const bl = F(st.betaLift + F(0.2));
      const br = st.betaRel > bl ? st.betaRel : bl;
      if (st.beta >= br || st.bd <= 0 || st.tsw > 3000000) release(st);
    } else {
      st.tfree -= STEP_US;
      if (st.tfree <= 0) startRewind(st);
    }
  } else if (st.ph === 4) {
    st.rwt = F(st.rwt + HS);
    let u = F(st.rwt / st.rwT);
    const done = u >= 1;
    u = done ? F(1) : u;
    const e = F(F(u * u) * F(3 - F(2 * u)));
    const e1 = F(F(6 * u) * F(1 - u));
    const e2 = F(6 - F(12 * u));
    const dB = F(st.rwB - BETA0);
    const iT = F(1 / st.rwT);
    st.beta = F(BETA0 + F(dB * F(1 - e)));
    st.bd = F(-F(F(dB * e1) * iT));
    st.bdd = F(-F(F(F(dB * e2) * iT) * iT));
    sincos(st.beta);
    sB = SN;
    cB = CS;
    const gt = gamRest(st, cB);
    const d = F(st.gam - gt);
    const kw = Math.floor(F(F(d * INV2PI) + F(0.5)));
    st.gam = F(st.gam - F(kw * TWO_PI));
    st.gam = F(st.gam + F(F(gt - st.gam) * F(0.03)));
    if (done) {
      rewound(st);
      load(st);
      st.hold = st.hold < 400000 ? 400000 : st.hold;
    }
  } else {
    // at rest: the catch holds the arm; the stone is dropped in, then the catch lets go
    sB = 0;
    cB = 1;
    sincos(BETA0);
    sB = SN;
    cB = CS;
    st.bdd = 0;
    st.gam = gamRest(st, cB);
    if (st.loadT < 350000) st.loadT += STEP_US;
    st.hold -= STEP_US;
    if (st.hold <= 0 && st.loadT >= 350000) trigger(st);
  }

  // the counterweight's box swings from its hinge on the short arm
  {
    const aCx = F(L2 * F(F(st.bdd * cB) - F(F(st.bd * st.bd) * sB)));
    const aCy = F(-F(L2 * F(F(st.bdd * sB) + F(F(st.bd * st.bd) * cB))));
    sincos(st.phi);
    const sp = SN, cp = CS;
    const acc = F(-F(F(F(F(GRAV + aCy) * sp) + F(aCx * cp)) / st.ell));
    st.pw = F(st.pw + F(F(acc - F(F(0.9) * st.pw)) * HS));
    st.phi = F(st.phi + F(st.pw * HS));
    if (st.phi > F(2.2)) {
      st.phi = F(2.2);
      st.pw = F(-F(st.pw * F(0.3)));
    } else if (st.phi < F(-2.2)) {
      st.phi = F(-2.2);
      st.pw = F(-F(st.pw * F(0.3)));
    }
  }

  // the stone in the air
  if (st.fly) {
    const w = F(st.wBase + st.gust);
    st.fvx = F(st.fvx + F(F(-F(KLD * F(st.fvx - w))) * HS));
    st.fvy = F(st.fvy + F(F(-GRAV - F(KLD * st.fvy)) * HS));
    st.fx = F(st.fx + F(st.fvx * HS));
    st.fy = F(st.fy + F(st.fvy * HS));
    st.ft += STEP_US;
    const gl = F(F(-HP) + F(st.rS - digAt(st, st.fx)));
    if (st.fy <= gl && st.ft > 40000) {
      st.fly = false;
      impact(st);
    } else if (st.ft > 5000000) st.fly = false;
  }

  // a sample of the path every 16 ms
  if (st.sm4 >= 4) {
    st.sm4 = 0;
    if (st.fly) {
      const k = st.pc * PLEN + st.pn[st.pc];
      if (st.pn[st.pc] < PLEN) {
        st.pxq[k] = Math.floor(F(F(PX + st.fx) * 16));
        st.pyq[k] = Math.floor(F(F(PY - st.fy) * 16));
        st.pn[st.pc]++;
      }
    }
    st.smp++;
  }
  if (st.flash > 0) st.flash -= STEP_US;

  // dust grains
  const wv = F(windVis(st) * F(0.9));
  for (let i = 0; i < ND; i++) {
    if (st.dl[i] <= 0) continue;
    st.dl[i] -= STEP_US / 1000;
    st.dvx[i] = F(st.dvx[i] + F(F(-F(F(1.6) * F(st.dvx[i] - wv))) * HS));
    st.dvy[i] = F(st.dvy[i] + F(F(F(60) - F(F(1.6) * st.dvy[i])) * HS));
    st.dx[i] = F(st.dx[i] + F(st.dvx[i] * HS));
    st.dy[i] = F(st.dy[i] + F(st.dvy[i] * HS));
    if (st.dy[i] > GY + 1) st.dl[i] = 0;
  }

  // the ground heals and the grass grows
  st.healUs += STEP_US;
  if (st.healUs >= 100000) {
    st.healUs = 0;
    for (let x = 0; x < W; x++) {
      const t = st.terr[x];
      if (t > 0) st.terr[x] = t - (t >> 9) - 1 < 0 ? 0 : t - (t >> 9) - 1;
    }
  }
  st.growUs += STEP_US;
  if (st.growUs >= 500000) {
    st.growUs = 0;
    for (let x = 0; x < W; x++) if (st.gr[x] < 1280) st.gr[x] += 6;
  }
}

// run the model for us microseconds: the slow clocks, then fixed steps
function advance(st, us) {
  st.c1 = (st.c1 + Math.imul(us, 28)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 19)) >>> 0;
  st.c3 = (st.c3 + Math.imul(us, 44)) >>> 0;
  st.c4 = (st.c4 + Math.imul(us, 81)) >>> 0;
  st.c5 = (st.c5 + Math.imul(us, 137)) >>> 0;
  st.c6 = (st.c6 + Math.imul(us, 64)) >>> 0;
  const wq = Math.floor(F(windVis(st) * 256));
  st.cph[0] = (st.cph[0] + (((2 + ((wq * 190) >> 16)) * us) >> 12)) | 0;
  st.cph[1] = (st.cph[1] + (((3 + ((wq * 280) >> 16)) * us) >> 12)) | 0;
  st.cph[2] = (st.cph[2] + (((1 + ((wq * 130) >> 16)) * us) >> 12)) | 0;
  st.cph[3] = (st.cph[3] + (((2 + ((wq * 230) >> 16)) * us) >> 12)) | 0;
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

// two throws made at once: ghost arcs, craters and a grown field, so the first frame has a past
function init(st, kv) {
  for (let x = 0; x < W; x++) st.gr[x] = 1280;
  for (let k = 0; k < SIM_PRE; k++) {
    load(st);
    derive(st, kv);
    rewound(st);
    st.hold = 300000;
    st.loadT = 350000;
    let guard = 0;
    while (!st.fly && st.ph < 3 && guard < 2000) {
      step(st);
      guard++;
    }
    while (st.fly && guard < 5000) {
      step(st);
      guard++;
    }
  }
  // the first frame finds the arm wound down and the stone going in; the catch lets go 0.35 s later
  load(st);
  derive(st, kv);
  rewound(st);
  st.hold = 0;
  st.loadT = 0;
  st.ready = true;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (!st.ready) init(st, kv);
  else if (st.ph === 0 || st.ph === 4) derive(st, kv);
  else {
    const k3 = F(kv[3]);
    st.breeze = k3 < -1 ? F(-1) : k3 > 1 ? F(1) : k3;
    st.wBase = F(st.breeze * WSC);
  }
  let us = Math.round(dt * 1e6);
  us = us > MAXUS ? MAXUS : us < 0 ? 0 : us;
  advance(st, us);
}

// ---------------------------------------------------------------- drawing
let FB = null;
const SKY = new Uint8Array(H * 3);

function over(p, r, g, b, a) {
  FB[p] += ((r - FB[p]) * a) >> 8;
  FB[p + 1] += ((g - FB[p + 1]) * a) >> 8;
  FB[p + 2] += ((b - FB[p + 2]) * a) >> 8;
}

// a soft round disc at (xq, yq) Q4 of radius rq, laid over what is there at strength k (0..256); flat when flat is set
function blob(xq, yq, rq, cr, cg, cb, k, flat) {
  const r2 = rq * rq;
  const ir = (16777216 / r2) | 0;
  let x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - yq;
    const dy2 = dy * dy;
    let p = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, p += 3) {
      const dx = (x << 4) + 8 - xq;
      const d2 = dx * dx + dy2;
      if (d2 >= r2) continue;
      let w = PROF[(d2 * ir) >> 16];
      if (flat) w = w > 127 ? 256 : w * 2;
      const a = (w * k) >> 8;
      if (a > 0) over(p, cr, cg, cb, a);
    }
  }
}

// a glow added to what is there
function glow(xq, yq, rq, cr, cg, cb, k) {
  const r2 = rq * rq;
  const ir = (16777216 / r2) | 0;
  let x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - yq;
    const dy2 = dy * dy;
    let p = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, p += 3) {
      const dx = (x << 4) + 8 - xq;
      const d2 = dx * dx + dy2;
      if (d2 >= r2) continue;
      const a = (PROF[(d2 * ir) >> 16] * k) >> 8;
      const rr = FB[p] + ((cr * a) >> 8), gg = FB[p + 1] + ((cg * a) >> 8), bb = FB[p + 2] + ((cb * a) >> 8);
      FB[p] = rr > 255 ? 255 : rr;
      FB[p + 1] = gg > 255 ? 255 : gg;
      FB[p + 2] = bb > 255 ? 255 : bb;
    }
  }
}

// a soft line of width index hi from (x0, y0) to (x1, y1) in Q4, laid over at strength k: one LED step along the long axis, the weights of its rows from the table
function line(x0, y0, x1, y1, cr, cg, cb, k, hi) {
  let dx = x1 - x0, dy = y1 - y0;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return;
  if (ax >= ay) {
    if (dx < 0) {
      let t = x0; x0 = x1; x1 = t;
      t = y0; y0 = y1; y1 = t;
      dx = -dx;
      dy = -dy;
    }
    const rc = ax < 256 ? RCP[ax] : (16777216 / ax) | 0;
    const sl = (dy * rc) >> 12;
    const tb0 = (hi * 4 + (ay >= ax ? 3 : ((ay * rc) >> 22))) * 128;
    let xa = (x0 + 7) >> 4, xb = (x1 - 8) >> 4;
    xa = xa < 0 ? 0 : xa;
    xb = xb > W - 1 ? W - 1 : xb;
    for (let x = xa; x <= xb; x++) {
      const yc = y0 + ((sl * (((x << 4) + 8) - x0)) >> 12);
      const tb = tb0 + (yc & 15) * 8;
      const yb = (yc >> 4) + STW[tb] - 4;
      const n = STW[tb + 1];
      for (let j = 0; j < n; j++) {
        const y = yb + j;
        if (y < 0 || y >= H) continue;
        const a = (STW[tb + 2 + j] * k) >> 8;
        if (a > 0) over((y * W + x) * 3, cr, cg, cb, a);
      }
    }
  } else {
    if (dy < 0) {
      let t = x0; x0 = x1; x1 = t;
      t = y0; y0 = y1; y1 = t;
      dx = -dx;
      dy = -dy;
    }
    const rc = ay < 256 ? RCP[ay] : (16777216 / ay) | 0;
    const sl = (dx * rc) >> 12;
    const tb0 = (hi * 4 + ((ax * rc) >> 22)) * 128;
    let ya = (y0 + 7) >> 4, yb = (y1 - 8) >> 4;
    ya = ya < 0 ? 0 : ya;
    yb = yb > H - 1 ? H - 1 : yb;
    for (let y = ya; y <= yb; y++) {
      const xc = x0 + ((sl * (((y << 4) + 8) - y0)) >> 12);
      const tb = tb0 + (xc & 15) * 8;
      const xs = (xc >> 4) + STW[tb] - 4;
      const n = STW[tb + 1];
      for (let j = 0; j < n; j++) {
        const x = xs + j;
        if (x < 0 || x >= W) continue;
        const a = (STW[tb + 2 + j] * k) >> 8;
        if (a > 0) over((y * W + x) * 3, cr, cg, cb, a);
      }
    }
  }
}

// a 7 by 7 stamp of the comet at pixel (px, py), the brighter of what is there and the stamp winning
function stamp(kern, px, py, cr, cg, cb, s) {
  for (let j = 0; j < 7; j++) {
    const y = py + j - 3;
    if (y < 0 || y >= H) continue;
    for (let i = 0; i < 7; i++) {
      const x = px + i - 3;
      if (x < 0 || x >= W) continue;
      const w = kern[j * 7 + i];
      if (w === 0) continue;
      const a = (w * s) >> 8;
      const p = (y * W + x) * 3;
      const r = (cr * a) >> 8, g = (cg * a) >> 8, b = (cb * a) >> 8;
      if (r > FB[p]) FB[p] = r;
      if (g > FB[p + 1]) FB[p + 1] = g;
      if (b > FB[p + 2]) FB[p + 2] = b;
    }
  }
}

// a 9 by 9 halo added at pixel (px, py)
function halo(px, py, cr, cg, cb, s) {
  for (let j = 0; j < 9; j++) {
    const y = py + j - 4;
    if (y < 0 || y >= H) continue;
    for (let i = 0; i < 9; i++) {
      const x = px + i - 4;
      if (x < 0 || x >= W) continue;
      const w = KG[j * 9 + i];
      if (w === 0) continue;
      const a = (w * s) >> 8;
      const p = (y * W + x) * 3;
      const r = FB[p] + ((cr * a) >> 8), g = FB[p + 1] + ((cg * a) >> 8), b = FB[p + 2] + ((cb * a) >> 8);
      FB[p] = r > 255 ? 255 : r;
      FB[p + 1] = g > 255 ? 255 : g;
      FB[p + 2] = b > 255 ? 255 : b;
    }
  }
}

function toQ(v) {
  return Math.floor(F(v * 16));
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  FB = st.fb;
  const fb = FB;

  // ---- the sky: two dusks mixed on slow clocks, by row
  const mix = clampi(128 + ((SIN[st.c1 >>> 22] * 70) >> 14) + ((SIN[st.c2 >>> 22] * 58) >> 14), 0, 256);
  for (let i = 0; i < GY * 3; i++) SKY[i] = SKYA[i] + (((SKYB[i] - SKYA[i]) * mix) >> 8);
  for (let y = 0; y < GY; y++) {
    const r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) {
      fb[p] = r;
      fb[p + 1] = g;
      fb[p + 2] = b;
    }
  }

  // ---- stars, each twinkling on its own beat
  for (let i = 0; i < NS; i++) {
    const a = 70 + (((SIN[(((st.c5 >>> 22) * (9 + (i & 3) * 3)) + SPT[i]) & 1023] + 16384) * 90) >> 15);
    over((SYT[i] * W + SXT[i]) * 3, 226, 214, 255, a);
  }

  // ---- four streaks of cloud, dark on top and lit orange underneath
  for (let i = 0; i < 4; i++) {
    const hw = 14 + ((i * 5) & 7) + (i >> 1) * 2;
    const span = W + 2 * hw;
    let xc = ((st.cph[i] >> 8) % span);
    xc = (xc < 0 ? xc + span : xc) - hw;
    const yc = 24 + i * 16 + ((SIN[(st.cph[i] >> 9) & 1023] * 2) >> 14);
    for (let j = -3; j <= 3; j++) {
      const y = yc + j;
      const al = CLA[j + 3];
      const cr = CLR[j + 3], cg = CLG[j + 3], cb = CLB[j + 3];
      for (let x = xc - hw; x <= xc + hw; x++) {
        if (x < 0 || x >= W) continue;
        const e = hw - (x < xc ? xc - x : x - xc);
        const a = e >= 7 ? al : (al * e) / 7 | 0;
        if (a > 0) over((y * W + x) * 3, cr, cg, cb, a);
      }
    }
  }

  // ---- the sun behind the far ridge, and the ridges, the hills and the ground
  const sunx = 17 * 16 + 8 + ((SIN[st.c4 >>> 22] * 56) >> 14);
  const suny = 108 * 16 + ((SIN[st.c6 >>> 22] * 28) >> 14);
  glow(sunx, suny, 260, 255, 140, 60, 70 + ((SIN[(st.c4 >>> 22) * 3 & 1023] * 24) >> 14));
  blob(sunx, suny, 100, 255, 228, 150, 256, 1);
  const ter = st.terr;
  for (let x = 0; x < W; x++) {
    let y = RDG[x];
    let p = (y * W + x) * 3;
    for (; y < GY; y++, p += W * 3) {
      fb[p] = 172;
      fb[p + 1] = 66;
      fb[p + 2] = 92;
    }
    y = HIL[x];
    p = (y * W + x) * 3;
    for (; y < GY; y++, p += W * 3) {
      fb[p] = 88;
      fb[p + 1] = 34;
      fb[p + 2] = 76;
    }
  }
  for (let x = 0; x < W; x++) {
    let yt = GY + (ter[x] >> 8);
    let p = (yt * W + x) * 3;
    fb[p] = 150;
    fb[p + 1] = 62;
    fb[p + 2] = 54;
    for (yt++, p += W * 3; yt < H; yt++, p += W * 3) {
      const d = yt - GY;
      const g = d < 4 ? 3 - d : 0;
      fb[p] = 22 + g * 12;
      fb[p + 1] = 8 + g * 4;
      fb[p + 2] = 26 + g * 4;
    }
  }

  // ---- grass tufts, bending with the wind: dark against the hills, the tip lit
  const wi = Math.floor(windVis(st));
  for (let i = 0; i < NT; i++) {
    const x = TX[i];
    const hgt = Math.min(TH[i], st.gr[x] >> 8);
    if (hgt < 1) continue;
    const yt = GY + (ter[x] >> 8);
    for (let k = 0; k < hgt; k++) {
      const lean = (wi * (k + 1) * (k + 1) * 13) >> 11;
      const xx = x + lean;
      const y = yt - 1 - k;
      if (xx < 0 || xx >= W - 1 || y < 0) continue;
      const p = (y * W + xx) * 3;
      const tip = k === hgt - 1;
      fb[p] = tip ? 176 : 22;
      fb[p + 1] = tip ? 98 : 8;
      fb[p + 2] = tip ? 46 : 26;
      if (k < 2) {
        fb[p + 3] = 22;
        fb[p + 4] = 8;
        fb[p + 5] = 26;
      }
    }
  }

  // ---- ghost arcs and the comet
  for (let k = 0; k < NPATH; k++) {
    const n = st.pn[k];
    if (n === 0) continue;
    const base = k * PLEN;
    const age0 = st.smp - st.ps[k];
    if (age0 - n > 1800) {
      st.pn[k] = 0;
      continue;
    }
    for (let j = 0; j < n; j++) {
      const sa = age0 - j;
      if (sa < NTAIL) {
        const x = st.pxq[base + j] >> 4, y = st.pyq[base + j] >> 4;
        if (sa < 64 && (sa & 3) === 0) halo(x, y, 255, 120, 56, (TS[sa] * 110) >> 8);
        if (sa >= 20 && (sa & 1) === 1) continue;
        stamp(sa < 10 ? KL : sa < 36 ? KM : KS, x, y, TC[sa * 3], TC[sa * 3 + 1], TC[sa * 3 + 2], TS[sa]);
      } else if ((j & 3) === 0) {
        const gi = (sa - NTAIL) >> 3;
        const a = GHA[gi > 255 ? 255 : gi];
        if (a === 0) continue;
        const x = st.pxq[base + j] >> 4, y = st.pyq[base + j] >> 4;
        for (let dj = 0; dj < 2; dj++)
          for (let di = 0; di < 2; di++) {
            const xx = x + di, yy = y + dj;
            if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
            over((yy * W + xx) * 3, 244, 184, 176, a);
          }
      }
    }
  }

  // ---- the machine
  sincos(st.beta);
  const sB = SN, cB = CS;
  const ai = Math.floor(F(st.beta * K_IDX)) & 1023;
  const sAi = SIN[ai], cAi = SIN[(ai + 256) & 1023];
  const pxq = PX * 16 + 8, pyq = PY * 16 + 8;
  const tipx = pxq - ((Math.floor(F(L1 * 16)) * sAi) >> 14);
  const tipy = pyq + ((Math.floor(F(L1 * 16)) * cAi) >> 14);
  const shx = pxq + ((Math.floor(F(L2 * 16)) * sAi) >> 14);
  const shy = pyq - ((Math.floor(F(L2 * 16)) * cAi) >> 14);

  // the A-frame
  const WD = [48, 34, 30];
  const fxq = (PX - 9) * 16 + 8, fxq2 = (PX + 9) * 16 + 8, gyq = GY * 16;
  line(pxq, pyq, fxq, gyq, 40, 22, 26, 256, 2);
  line(pxq, pyq, fxq2, gyq, 40, 22, 26, 256, 2);
  line(fxq + 3 * 16 + 6, gyq - 10 * 16, fxq2 - 3 * 16 - 6, gyq - 10 * 16, 40, 22, 26, 256, 1);
  line(fxq - 16, gyq - 4, fxq2 + 16, gyq - 4, 34, 18, 24, 256, 2);

  // the pennant on the mast above the axle: it hangs in a calm and streams out downwind, waving
  {
    const mxq = pxq, myq = (PY - 10) * 16 + 8;
    line(pxq, pyq, mxq, myq, 52, 36, 40, 256, 0);
    const wl = Math.floor(windVis(st));
    const aw = (wl < 0 ? -wl : wl) > 18 ? 18 : (wl < 0 ? -wl : wl);
    const sx = (wl < 0 ? -aw : aw) * 14 >> 4;
    const sy = 12 - ((aw * 5) >> 4);
    let fx = mxq, fy = myq;
    for (let k = 0; k < 12; k++) {
      const wv = (SIN[((st.c5 >>> 22) + k * 70) & 1023] * 7) >> 14;
      fx += sx + wv;
      fy += sy + (k > 0 ? wv : 0);
      const u = k * 21;
      const xi = fx >> 4, yi = fy >> 4;
      const sz = k < 4 ? 3 : k < 8 ? 2 : 1;
      for (let dj = 0; dj < sz; dj++)
        for (let di = 0; di < sz; di++) {
          const xx = xi + di, yy = yi + dj;
          if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
          const p = (yy * W + xx) * 3;
          fb[p] = 255 - (u >> 3);
          fb[p + 1] = 214 - ((u * 120) >> 8);
          fb[p + 2] = 140 - ((u * 80) >> 8);
        }
    }
  }

  // the catch: a stake in the ground under the tip, and the ring that holds the tip down
  if (st.ph === 0) {
    const sx = (tipx >> 4) * 16 + 8;
    line(sx, gyq - 5 * 16, sx, gyq, 52, 40, 44, 256, 1);
    line(tipx, tipy, sx, gyq - 5 * 16, 70, 52, 48, 256, 0);
  }

  // the arm, the box's hinge rods and the box
  line(shx, shy, tipx, tipy, 52, 28, 28, 256, 2);
  {
    const bw16 = Math.floor(F(st.bw * 8)), bh16 = Math.floor(F(st.bh * 8));
    const ell16 = Math.floor(F(st.ell * 16));
    sincos(st.phi);
    const sp = Math.floor(F(SN * 16384)), cp = Math.floor(F(CS * 16384));
    const bcx = shx + ((ell16 * sp) >> 14), bcy = shy + ((ell16 * cp) >> 14);
    // rods from the hinge to the top corners
    const topx = (-bh16 * sp) >> 14, topy = (-bh16 * cp) >> 14;
    const tlx = bcx + topx - ((bw16 * 3 >> 2) * cp >> 14), tly = bcy + topy + ((bw16 * 3 >> 2) * sp >> 14);
    const trx = bcx + topx + ((bw16 * 3 >> 2) * cp >> 14), try_ = bcy + topy - ((bw16 * 3 >> 2) * sp >> 14);
    line(shx, shy, tlx, tly, 74, 60, 62, 256, 0);
    line(shx, shy, trx, try_, 74, 60, 62, 256, 0);
    const rr = bw16 + bh16 + 8;
    let x0 = (bcx - rr) >> 4, x1 = (bcx + rr) >> 4, y0 = (bcy - rr) >> 4, y1 = (bcy + rr) >> 4;
    x0 = x0 < 0 ? 0 : x0;
    y0 = y0 < 0 ? 0 : y0;
    x1 = x1 > W - 1 ? W - 1 : x1;
    y1 = y1 > H - 1 ? H - 1 : y1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 4) + 8 - bcx, dy = (y << 4) + 8 - bcy;
        const du = (dx * cp - dy * sp) >> 14;
        const dv = (dx * sp + dy * cp) >> 14;
        const au = du < 0 ? -du : du, av = dv < 0 ? -dv : dv;
        const eu = bw16 - au, ev = bh16 - av;
        if (eu <= -8 || ev <= -8) continue;
        const e = eu < ev ? eu : ev;
        const p = (y * W + x) * 3;
        if (e < 8) {
          const a = e <= -8 ? 0 : ((e + 8) * 16);
          over(p, 74, 54, 60, a > 256 ? 256 : a);
        } else if (e < 24) over(p, 78, 56, 60, 256);
        else over(p, 34, 26, 38, 256);
      }
  }
  // the axle
  blob(pxq, pyq, 40, 46, 40, 50, 256, 1);

  // ---- the sling and the stone
  sincos(st.gam);
  const sG = SN, cG = CS;
  const rq = toQ(st.rS);
  let scx, scy;
  const onGround = st.ph === 0 || st.ph === 1 || st.ph === 4;
  if (st.ph === 1) {
    // dragging: the rope lies from the tip to the ground
    const hh = F(F(HP - st.rS) - F(L1 * cB));
    const cg = F(hh * st.invLs);
    const sg = cg >= 1 ? 0 : F(Math.sqrt(F(1 - F(cg * cg))));
    scx = tipx + toQ(F(st.Ls * sg));
    scy = pyq - 8 + toQ(F(HP - st.rS));
    scy = (PY * 16 + 8) + toQ(F(HP - st.rS));
  } else {
    scx = tipx - toQ(F(st.Ls * sG));
    scy = tipy + toQ(F(st.Ls * cG));
  }
  if (onGround && st.ph !== 1) {
    if (scy > (PY * 16 + 8) + toQ(F(HP - st.rS))) scy = (PY * 16 + 8) + toQ(F(HP - st.rS));
  }
  if (st.ph === 0 && st.loadT < 350000) {
    const u = F((350000 - st.loadT) / 350000);
    scy -= Math.floor(F(F(F(u * u) * 18) * 16));
  }
  line(tipx, tipy, scx, scy, 70, 44, 34, st.ph < 3 ? 256 : 200, 1);
  // the pin on the arm's tip, tilted as the knob says
  {
    const pa = F(F(1.3) - F(F(0.5) * F(st.pin + 1)));
    sincos(F(st.beta + F(pa + F(1.5707964))));
    const pxd = Math.floor(F(CS * 40)), pyd = Math.floor(F(SN * 40));
    line(tipx, tipy, tipx + pxd, tipy + pyd, 214, 190, 170, 256, 0);
  }
  if (st.fly) {
    const wX = toQ(F(PX + st.fx)), wY = toQ(F(PY - st.fy));
    glow(wX, wY, 240, 255, 130, 60, 90);
    glow(wX, wY, 128, 255, 160, 70, 150);
    blob(wX, wY, rq + 18, 255, 150, 60, 230, 1);
    blob(wX, wY, rq, 255, 236, 190, 256, 1);
    blob(wX - (rq >> 2), wY - (rq >> 2), rq >> 1, 255, 252, 236, 220, 1);
  } else if (st.ph < 3) {
    blob(scx, scy, rq + 18, 255, 150, 60, 200, 1);
    blob(scx, scy, rq, 255, 236, 190, 256, 1);
    blob(scx - (rq >> 2), scy - (rq >> 2), rq >> 1, 255, 252, 236, 200, 1);
  }
  if (st.flash > 0) glow(toQ(F(PX + st.flx)), toQ(F(PY - st.fly2)), 140, 255, 220, 140, (st.flash * 200 / 140000) | 0);

  // ---- dust: puffs that swell as they thin out
  for (let i = 0; i < ND; i++) {
    if (st.dl[i] <= 0) continue;
    const x = Math.floor(F(st.dx[i] * 16)), y = Math.floor(F(st.dy[i] * 16));
    const lf = st.dl[i] > 900 ? 256 : (st.dl[i] * 256 / 900) | 0;
    const rd = (st.dsz[i] ? 34 : 26) + ((st.dm[i] - st.dl[i]) >> 5);
    blob(x, y, rd > 96 ? 96 : rd, 218, 150, 100, (lf * 150) >> 8, 0);
  }

  for (let y = 0; y < H; y++) {
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
}
