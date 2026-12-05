// ===== Patternflow pattern =====
// Title:   Wankel Rotor
// Family:  wankel
// Idea:    A curved-triangle rotor orbits on its eccentric shaft inside the peanut-shaped epitrochoid housing with its three apex seals always on the wall, and the three chambers between rotor and housing swell and shrink while each is painted by the gas inside it: dark blue on intake, yellow warming to near white as it is squeezed, a spark at the plug, an orange bloom that races through the chamber, then red cooling to ember on exhaust.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Wankel rotary engine (Felix Wankel, first running engine 1957, year from memory), its housing the epitrochoid and its rotor the inner envelope of it; the geometry, the gas model and the drawing original, pattern round 349
// Round:   349
// ===============================
// @matrix 64x128
// @knobs Rotors=1..3, Ratio=5..10, Spark=-1..1, Charge=0..1
//
// Knob 1: Rotors. How many housings are stacked on the one shaft, 1 at the opening (the minimum) up to 3. One housing is stood on its end, long axis up the panel, about 60 LEDs across and 80 tall; two lie side on, 58 wide and 30 tall, one above the other; three are 35 tall and fill the height. Their shaft phases are offset by 360 degrees over the count, so with 3 a combustion comes every 120 degrees of the shaft instead of every 360.
// Knob 2: Ratio. K, the housing's generating radius over the shaft's eccentricity, 5 at the opening (the minimum) up to 10. The housing is an epitrochoid and the rotor its inner envelope, so everything changes with it. At 5 the bore is an oval 1.38 to 1 with a waist at 0.92 of the shoulder height, and the rotor is a sharp triangle with a deep pocket in each flank; at 10 the bore is nearly round (1.22 to 1) and the rotor swells into a fat, rounded triangle that leaves thin chambers.
// Knob 3: Spark. When the plug fires, from early at -1 (184 degrees of shaft before top dead centre, in the middle of the squeeze) through 0, at the dead centre, the opening, to late at 1 (184 degrees after it, two thirds through the power stroke). Early, the flame front crosses the chamber in 8 degrees of rotor turn and burns hot and white in the thin sliver at the top of the stroke; late, it crawls for 36 degrees, the burn lingers and the flash smears into the red of the exhaust.
// Knob 4: Charge. How rich the mixture is, 0.06 at the opening, from 0 to 1. It sets the size of the combustion bloom (a core 0.39 of the rotor's apex radius at the opening, 1.24 at 1), how long the burn lasts before it cools (2.7 times longer at 1), how hot the burnt gas starts (orange at the opening, yellow-white at 1), and how far the heat reaches along the wall (3 LEDs either side of the plug at the opening, 15 at 1) and into the neighbouring chambers (2.5 LEDs in from the wall, 9.5 at 1).
//
// The picture. A black ground, the housing a steel band 2.5 LEDs wide, the rotor a slate body with a bright rim, a brass ring for its internal gear that rolls round a steel pinion at the shaft, and a white point at each apex seal. Unburnt gas is blue (12, 40, 128) at the start of intake, teal at 0.4 of the cycle, yellow at 0.45 and (255, 250, 226) at the top of the squeeze. Burnt gas runs from white and amber through orange (255, 112, 18) and red (225, 70, 14) down to an ember of (58, 10, 6) as the exhaust stroke ends. The spark is a white point on the wall at the top of the waist.
//
// The geometry. The housing is the curve x = e cos 3t + R cos t, y = e sin 3t + R sin t, with R = K e. The rotor centre sits at e on the shaft angle a, the rotor turns at a/3, and its flank between two apex seals is the envelope of the housing in the rotor's frame: the point at apex angle b is e E(3b + g) + R E(b) - e E(g) with cos(g + b/2) = -(3/K) cos(3b/2), E the unit vector. Each flank gets a pocket in the middle, a tenth of R deep. A LED is bore if a quadrant table of the wall's distance says so, rotor body if the rotor's radius at its angle round the rotor centre says so, and that angle also names the chamber, one of three. A chamber is thinnest, at the plug, when its flank middle faces the waist; it runs intake, compression, power and exhaust in 1080 degrees of shaft, 270 each.
//
// The gas. Each chamber carries a phase u from 0 to 1. Before the spark a LED is the unburnt colour at u, shifted a little along the chamber and by a slow noise field. At the spark a flame ball starts at the plug in the rotor's frame, so it rides round with the chamber; its front crosses the chamber, a hotter bloom follows, and the burnt gas cools over the rest of the stroke, hotter while the chamber is thin. Every firing draws its own strength (one in sixteen is a weak burn) and moves the flame start by up to 2 LEDs. The shaft speed drifts on clocks of 23.7, 9.3 and 4.1 s and a random walk, and the load on two more, so no two firings are alike.
//
// The device twin, wankel-rotor.h, draws the same frames to the byte: its tables are built at load by integer series, and every random number is one 32-bit draw.

const W = 64;
const H = 128;
const LW = 50; // table reach along the long axis, pixels from the centre
const LH = 34; // and across it
const ONE = 16777216;
const mulq = (a, b) => Math.floor((a * b) / ONE);
const isqrt = (n) => Math.floor(Math.sqrt(n));

// sine in Q14, one quadrant at 6144 steps a turn, by an integer series
const QS = new Int16Array(1537);
for (let i = 0; i <= 1536; i++) {
  const x = Math.floor((i * 26353589) / 1536);
  const x2 = mulq(x, x);
  let t = ONE;
  t = ONE - Math.floor(mulq(x2, t) / 110);
  t = ONE - Math.floor(mulq(x2, t) / 72);
  t = ONE - Math.floor(mulq(x2, t) / 42);
  t = ONE - Math.floor(mulq(x2, t) / 20);
  t = ONE - Math.floor(mulq(x2, t) / 6);
  QS[i] = (mulq(x, t) + 512) >> 10;
}
const sinU = (a) => {
  a %= 6144;
  if (a < 0) a += 6144;
  const neg = a >= 3072;
  let q = neg ? a - 3072 : a;
  if (q > 1536) q = 3072 - q;
  return neg ? -QS[q] : QS[q];
};
const cosU = (a) => sinU(a + 1536);
// arctangent of j/1024 in 1/6144 turns, j = 0..1024, found by sweeping the sine table
const ATAN = new Uint16Array(1025);
{
  let a = 0;
  for (let j = 0; j <= 1024; j++) {
    while (a < 768 && QS[a + 1] * 1024 <= j * QS[1536 - (a + 1)]) a++;
    ATAN[j] = a;
  }
}
// angle of (x, y) in 1/6144 turns, 0..6143, anticlockwise from +x
function atan2u(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATAN[((ay << 10) / ax) | 0];
  else a = 1536 - ATAN[((ax << 10) / ay) | 0];
  if (x < 0) a = 3072 - a;
  if (y < 0) a = 6144 - a;
  return a >= 6144 ? a - 6144 : a;
}
// 65535 / i, so that a ratio is a multiply
const RCP = new Uint16Array(1024);
for (let i = 1; i < 1024; i++) RCP[i] = Math.floor(65535 / i);
// the same angle for a LED, ratio by the reciprocal table; both |x| and |y| are under 1024
function atan2q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATAN[(ay * RCP[ax]) >> 6];
  else a = 1536 - ATAN[(ax * RCP[ay]) >> 6];
  if (x < 0) a = 3072 - a;
  if (y < 0) a = 6144 - a;
  return a >= 6144 ? a - 6144 : a;
}
// arccosine of v (Q14) in 1/6144 turns, 0..3072
function acosU(v) {
  let lo = 0;
  let hi = 3072;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cosU(mid) > v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
// 255 e^(-i/32)
const EXP = new Uint8Array(256);
{
  let v = 255 * 65536;
  for (let i = 0; i < 256; i++) {
    EXP[i] = v >> 16;
    v = Math.floor((v * 63522) / 65536);
  }
}

// palettes by key points: [position, r, g, b]
function pal(keys) {
  const out = new Uint8Array(768);
  for (let k = 0; k + 1 < keys.length; k++) {
    const a = keys[k];
    const b = keys[k + 1];
    for (let i = a[0]; i <= b[0]; i++)
      for (let c = 0; c < 3; c++) out[i * 3 + c] = a[1 + c] + ((((b[1 + c] - a[1 + c]) * (i - a[0])) / (b[0] - a[0])) | 0);
  }
  return out;
}
// unburnt gas by phase, 0..255 over the cycle
const UPAL = pal([
  [0, 12, 40, 128],
  [56, 16, 56, 160],
  [72, 20, 80, 172],
  [88, 30, 128, 176],
  [102, 90, 178, 150],
  [114, 236, 210, 60],
  [122, 255, 236, 140],
  [128, 255, 250, 226],
  [136, 244, 222, 170],
  [146, 168, 140, 110],
  [158, 100, 86, 100],
  [176, 70, 70, 112],
  [255, 12, 40, 128],
]);
// burnt gas and bloom by heat, 0..255
const FPAL = pal([
  [0, 40, 8, 6],
  [24, 58, 10, 6],
  [48, 96, 16, 8],
  [72, 170, 36, 10],
  [96, 225, 70, 14],
  [120, 255, 112, 18],
  [150, 255, 160, 36],
  [190, 255, 210, 90],
  [226, 255, 238, 170],
  [255, 255, 252, 236],
]);

// the rotor body by depth under its edge, Q4, 0..104: slate, a dark line 4 to 6.5 LEDs in, a bright rim
const BODY = new Uint8Array(315);
for (let d = 0; d <= 104; d++) {
  let rr = 62, rg = 70, rb = 100;
  if (d > 64 && d < 104) {
    const t = d < 84 ? (d - 64) * 12 : (104 - d) * 12;
    rr -= (26 * t) >> 8;
    rg -= (28 * t) >> 8;
    rb -= (36 * t) >> 8;
  }
  if (d < 40) {
    const t = ((40 - d) * 410) >> 6;
    rr += ((176 - rr) * t) >> 8;
    rg += ((190 - rg) * t) >> 8;
    rb += ((215 - rb) * t) >> 8;
  }
  BODY[d * 3] = rr;
  BODY[d * 3 + 1] = rg;
  BODY[d * 3 + 2] = rb;
}

// a field of smooth value noise, 64 by 64 LEDs, a tile of 8 by 8 cells of 8 LEDs, hashed from the cell
const NB = new Uint8Array(4096);
{
  const cell = new Uint8Array(64);
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      cell[j * 8 + i] = h >>> 24;
    }
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 64; i++) {
      const i0 = i >> 3, j0 = j >> 3, i1 = (i0 + 1) & 7, j1 = (j0 + 1) & 7;
      let fx = (i & 7) * 32 + 16;
      let fy = (j & 7) * 32 + 16;
      fx = (fx * fx * (768 - 2 * fx)) >> 16;
      fy = (fy * fy * (768 - 2 * fy)) >> 16;
      const n00 = cell[j0 * 8 + i0], n01 = cell[j1 * 8 + i0];
      const na = n00 + (((cell[j0 * 8 + i1] - n00) * fx) >> 8);
      const nb = n01 + (((cell[j1 * 8 + i1] - n01) * fx) >> 8);
      NB[j * 64 + i] = na + (((nb - na) * fy) >> 8);
    }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// where each chamber's phase starts, and the rotor offsets of a stack, in 2^32 to the turn
const OFFC = [1789569707, 3221225472, 357913941];
const OFFN = [0, 0, 715827882, 477218588];
const CYS = [[64], [32, 96], [22, 64, 106]];
const RBASE = 472; // rotor turns a microsecond, 0.11 a second: the shaft at 0.33 a second
const WALL = 40; // Q4

function newState() {
  const st = {
    n: 0, K64: 0, eQ8: 0, vert: false,
    RH2: new Int32Array(385), RHK: new Int32Array(385),
    RR2: new Int32Array(513), RRK: new Int32Array(513),
    DHQ: new Int16Array(LW * LH),
    TH: new Int32Array(513), TR: new Int32Array(513),
    rowH: new Uint8Array(H), rowX: new Uint8Array(H),
    eQ4: 0, rIn2: 0, plugY: 0, apexR: 0, MA: 0, Rg: 0, Rg2: 0, invRg: 0, Rs: 0, Rs2: 0, invRs: 0, Hub2: 0,
    a32: 0xce000000, p1: 0, p2: 0x5a827999, p3: 0x2545f491, p4: 0x7f4a7c15, p5: 0x1b873593,
    wob16: 0, wobT: 0, retarget: 4000000, mQ8: 256, nxc: 0x2a000000, nyc: 0x71000000, sparkAmp: new Int32Array(3),
    spark16: 0, ch8: 15,
    slot: new Uint32Array(9),
    // per frame
    cps: new Int32Array(3), sps: new Int32Array(3), pcx: new Int32Array(3), pcy: new Int32Array(3), wallAmp: new Int32Array(3),
    uidx: new Int32Array(9), mode: new Uint8Array(9),
    Fx: new Int32Array(9), Fy: new Int32Array(9), f2: new Int32Array(9), invF: new Int32Array(9),
    b2: new Int32Array(9), invB: new Int32Array(9), Hb: new Int32Array(9), ampB: new Int32Array(9), blAmt: new Int32Array(9),
    fade: new Int32Array(9),
  };
  // the first strengths and shifts
  for (let i = 0; i < 9; i++) st.slot[i] = rnd32();
  st.p1 = rnd32();
  return st;
}

// housing and rotor tables for a ratio and a count
function rebuild(st) {
  const n = st.n;
  const K16 = st.K64 * 16; // R in Q10 units of e
  const TH = st.TH, TR = st.TR;
  // the housing, one quadrant: its radius at each of 385 angles
  let ymax = 0;
  for (let k = 0; k <= 384; k++) {
    const f = 4 * k;
    const x = (cosU(3 * f) >> 4) + ((K16 * cosU(f)) >> 14);
    const y = (sinU(3 * f) >> 4) + ((K16 * sinU(f)) >> 14);
    TH[k] = atan2u(y, x);
    TR[k] = isqrt(x * x + y * y);
    if (y > ymax) ymax = y;
  }
  const RHu = new Int32Array(385);
  {
    let k = 0;
    for (let g = 0; g <= 384; g++) {
      const target = 4 * g;
      while (k < 383 && TH[k + 1] < target) k++;
      const d = TH[k + 1] - TH[k];
      RHu[g] = d === 0 ? TR[k] : TR[k] + (((TR[k + 1] - TR[k]) * (target - TH[k])) / d | 0);
    }
  }
  // scale: the housing fits the room the count leaves it
  const wl = n === 1 ? 118 : 58;
  const hl = n === 1 ? 58 : n === 2 ? 60 : 35;
  const eW = Math.floor((wl * 262144) / (2 * (K16 + 1024)));
  const eH = Math.floor((hl * 262144) / (2 * ymax));
  const eQ8 = eW < eH ? eW : eH;
  st.eQ8 = eQ8;
  st.eQ4 = eQ8 >> 4;
  st.vert = n === 1;
  for (let g = 0; g <= 384; g++) {
    const rq = (RHu[g] * eQ8) >> 14;
    st.RH2[g] = rq * rq;
    const p = RHu[g > 0 ? g - 1 : 1];
    const nx = RHu[g < 384 ? g + 1 : 383];
    const rp = ((nx - p) * 977) >> 3;
    const r = RHu[g];
    const kq = Math.floor((r * 65536) / isqrt(r * r + rp * rp));
    st.RHK[g] = Math.floor(kq / (2 * rq));
  }
  st.plugY = (RHu[384] * eQ8) >> 14;
  // the wall's distance for every LED of a quadrant, Q4, positive in the bore: static for a ratio and a count
  for (let j = 0; j < LH; j++)
    for (let i = 0; i < LW; i++) {
      const g = (atan2u(2 * j + 1, 2 * i + 1) + 2) >> 2;
      const r2o = ((2 * i + 1) * (2 * i + 1) + (2 * j + 1) * (2 * j + 1)) << 6;
      let d = ((st.RH2[g] - r2o) * st.RHK[g]) >> 16;
      d = d < -64 ? -64 : d > 1023 ? 1023 : d;
      st.DHQ[j * LW + i] = d;
    }
  // the rotor, half a flank: its radius at each of 513 angles from the apex to the flank middle
  for (let k = 0; k <= 512; k++) {
    const b = 2 * k;
    const gm = -k + acosU(Math.trunc((-(cosU(3 * k) * 192)) / st.K64));
    const A = 6 * k + gm;
    const x = (cosU(A) >> 4) + ((K16 * cosU(b)) >> 14) - (cosU(gm) >> 4);
    const y = (sinU(A) >> 4) + ((K16 * sinU(b)) >> 14) - (sinU(gm) >> 4);
    let ang = atan2u(y, x);
    if (ang > 3072) ang -= 6144;
    TH[k] = ang;
    TR[k] = isqrt(x * x + y * y);
  }
  const PD = (st.K64 * 13) >> 3;
  const RRu = new Int32Array(513);
  {
    let k = 0;
    for (let m2 = 0; m2 <= 512; m2++) {
      const target = 2 * m2;
      while (k < 511 && TH[k + 1] < target) k++;
      const d = TH[k + 1] - TH[k];
      let r = d === 0 ? TR[k] : TR[k] + (((TR[k + 1] - TR[k]) * (target - TH[k])) / d | 0);
      const t = 1024 - target;
      if (t < 560) {
        const q = (t << 10) / 560 | 0;
        const bb = 1024 - ((q * q) >> 10);
        r -= (PD * ((bb * bb) >> 10)) >> 10;
      }
      RRu[m2] = r;
    }
  }
  for (let m2 = 0; m2 <= 512; m2++) {
    const rq = (RRu[m2] * eQ8) >> 14;
    st.RR2[m2] = rq * rq;
    let dR;
    let sc;
    if (m2 === 0) {
      dR = RRu[1] - RRu[0];
      sc = 489;
    } else if (m2 === 512) {
      dR = 0;
      sc = 245;
    } else {
      dR = RRu[m2 + 1] - RRu[m2 - 1];
      sc = 245;
    }
    const rp = dR * sc;
    const r = RRu[m2];
    const kq = Math.floor((r * 65536) / isqrt(r * r + rp * rp));
    st.RRK[m2] = Math.floor(kq / (2 * rq));
  }
  let rmin = RRu[0];
  for (let m2 = 1; m2 <= 512; m2++) if (RRu[m2] < rmin) rmin = RRu[m2];
  const rin = ((rmin * eQ8) >> 14) - 112;
  st.rIn2 = rin > 0 ? rin * rin : 0;
  st.apexR = (RRu[0] * eQ8) >> 14;
  st.MA = Math.floor(25000 / st.apexR);
  st.Rg = Math.floor((21 * st.eQ4) / 10);
  st.Rg2 = st.Rg * st.Rg;
  st.invRg = Math.floor(65536 / (2 * st.Rg));
  st.Rs = Math.floor((11 * st.eQ4) / 10);
  st.Rs2 = st.Rs * st.Rs;
  st.invRs = Math.floor(65536 / (2 * st.Rs));
  const hub = Math.floor((5 * st.eQ4) / 10);
  st.Hub2 = hub * hub;
  // which housing a row belongs to
  for (let y = 0; y < H; y++) st.rowH[y] = n === 1 ? 0 : n === 2 ? (y < 64 ? 0 : 1) : y < 43 ? 0 : y < 85 ? 1 : 2;
  // the first LED of each row that is not black, from the left; the row is symmetric, so the last is 63 minus it
  const vert = n === 1;
  for (let y = 0; y < H; y++) {
    const oy2 = 2 * y + 1 - 2 * CYS[n - 1][st.rowH[y]];
    let x0 = 32;
    for (let x = 0; x < 32; x++) {
      const ox2 = 2 * x + 1 - 64;
      const fx2 = vert ? -oy2 : ox2;
      const fy2 = vert ? -ox2 : -oy2;
      const ai = (fx2 < 0 ? -fx2 : fx2) >> 1;
      const aj = (fy2 < 0 ? -fy2 : fy2) >> 1;
      if (ai < LW && aj < LH && st.DHQ[aj * LW + ai] >= -(WALL + 8)) {
        x0 = x;
        break;
      }
    }
    st.rowX[y] = x0;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 5, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 1 ? 1 : n > 3 ? 3 : n;
  let K64 = Math.floor(kv[1] * 64 + 0.5);
  K64 = K64 < 320 ? 320 : K64 > 640 ? 640 : K64;
  const sp = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const ch = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.spark16 = Math.floor(sp * 65536);
  st.ch8 = Math.floor(ch * 256);
  if (n !== st.n || K64 !== st.K64) {
    st.n = n;
    st.K64 = K64;
    rebuild(st);
  }

  const us = Math.round(dt * 1e6);
  // the clocks of the speed and the load
  st.p1 = (st.p1 + Math.imul(us, 181)) >>> 0;
  st.p2 = (st.p2 + Math.imul(us, 463)) >>> 0;
  st.p3 = (st.p3 + Math.imul(us, 1047)) >>> 0;
  st.p4 = (st.p4 + Math.imul(us, 139)) >>> 0;
  st.p5 = (st.p5 + Math.imul(us, 313)) >>> 0;
  st.nxc = (st.nxc + Math.imul(us, 10)) >>> 0;
  st.nyc = (st.nyc - Math.imul(us, 7)) >>> 0;
  st.retarget -= us;
  if (st.retarget <= 0) {
    st.wobT = ((rnd32() >>> 16) & 0xffff) - 32768;
    st.retarget = 5000000 + ((rnd32() >>> 0) % 7000000);
  }
  st.wob16 += ((st.wobT - st.wob16) * Math.min(us >> 8, 4095)) >> 13;
  const sinSum = (sinU(((st.p1 >>> 16) * 6144) >>> 16) * 40 + sinU(((st.p2 >>> 16) * 6144) >>> 16) * 22 + sinU(((st.p3 >>> 16) * 6144) >>> 16) * 10) >> 14;
  st.mQ8 = 256 + sinSum + ((st.wob16 * 70) >> 16);
  const rate = (RBASE * st.mQ8) >> 8;
  const a0 = st.a32;
  st.a32 = (a0 + Math.imul(us, rate)) >>> 0;
  // a chamber that wraps to the start of intake draws its next firing
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      const off = (OFFN[n] * i + OFFC[c]) >>> 0;
      if (((st.a32 + off) >>> 0) < ((a0 + off) >>> 0)) st.slot[i * 3 + c] = rnd32();
    }
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const n = st.n;
  const eQ4 = st.eQ4;
  const ch8 = st.ch8;
  const s16 = st.spark16;
  const early = s16 < 0 ? -s16 : 0;
  const late = s16 > 0 ? s16 : 0;
  const nox = st.nxc >>> 20;
  const noy = st.nyc >>> 20;
  const RR2 = st.RR2, RRK = st.RRK, DHQ = st.DHQ;
  const load8 = 256 + ((sinU(((st.p4 >>> 16) * 6144) >>> 16) * 22 + sinU(((st.p5 >>> 16) * 6144) >>> 16) * 14) >> 14);

  const us32 = (2147483648 + s16 * 11141) >>> 0;
  const tauInt = (2147483648 - s16 * 11141) >>> 0;
  const apexR = st.apexR;
  const RQ = apexR;

  // where the flame starts in each chamber's frame: the plug, as the rotor stood when it fired, pulled 1.2 LEDs into the gas
  const fx0 = new Int32Array(3);
  const fy0 = new Int32Array(3);
  for (let c = 0; c < 3; c++) {
    const ps = (512 + ((s16 * 737) >> 16) - 2048 * c + 12288) % 6144;
    const as = (ps * 3) % 6144;
    const dx = -((eQ4 * cosU(as)) >> 14);
    const dy = st.plugY - ((eQ4 * sinU(as)) >> 14);
    const cp = cosU(ps);
    const sp = sinU(ps);
    let fx = (dx * cp + dy * sp) >> 14;
    let fy = (-dx * sp + dy * cp) >> 14;
    const len = isqrt(fx * fx + fy * fy);
    if (len > 19) {
      fx = Math.trunc((fx * (len - 19)) / len);
      fy = Math.trunc((fy * (len - 19)) / len);
    }
    fx0[c] = fx;
    fy0[c] = fy;
  }

  const spreadQ4 = 40 + ((112 * ch8) >> 8);
  const kProx = Math.floor(65280 / spreadQ4);
  const wallSpreadQ4 = (3 + ((12 * ch8) >> 8)) * 16;
  const kWall = Math.floor(65280 / wallSpreadQ4);

  // per rotor and chamber
  for (let i = 0; i < n; i++) {
    const a = (st.a32 + OFFN[n] * i) >>> 0;
    const psi = ((a >>> 16) * 6144) >>> 16;
    st.cps[i] = cosU(psi);
    st.sps[i] = sinU(psi);
    const al = (psi * 3) % 6144;
    st.pcx[i] = (eQ4 * cosU(al)) >> 14;
    st.pcy[i] = (eQ4 * sinU(al)) >> 14;
    let wallMax = 0;
    let spk = 0;
    for (let c = 0; c < 3; c++) {
      const j = i * 3 + c;
      const u32 = (a + OFFC[c]) >>> 0;
      const uidx = u32 >>> 24;
      const tau32 = (u32 - us32) >>> 0;
      st.uidx[j] = uidx;
      st.ampB[j] = 0;
      st.blAmt[j] = 0;
      if (tau32 >= tauInt) {
        st.mode[j] = 0;
        continue;
      }
      const tau16 = tau32 >>> 16;
      const slot = st.slot[j];
      let strength = 192 + (slot & 63);
      if (((slot >>> 8) & 15) === 0) strength = 118;
      const jx = (((slot >>> 12) & 255) - 128) >> 2;
      const jy = (((slot >>> 20) & 255) - 128) >> 2;
      st.Fx[j] = fx0[c] + jx;
      st.Fy[j] = fy0[c] + jy;
      // the front: fast, covers the chamber
      const Tf = 1500 + (((s16 + 65536) * 5000) >> 17);
      let x = Math.floor((tau16 * 256) / Tf);
      x = x > 256 ? 256 : x;
      st.mode[j] = x >= 256 ? 2 : 1;
      const ease = 256 - (((256 - x) * (256 - x)) >> 8);
      const fFull = (RQ * 17) >> 3;
      const fq = 24 + (((fFull - 24) * ease) >> 8);
      st.f2[j] = fq * fq;
      st.invF[j] = Math.floor(268435456 / (fq * fq));
      // the bloom
      let xb = Math.floor((tau16 * 256) / 1600);
      xb = xb > 256 ? 256 : xb;
      const easeb = 256 - (((256 - xb) * (256 - xb)) >> 8);
      const bmax = ((((RQ * (87 + ((230 * ch8) >> 8))) >> 8) * load8) >> 8);
      const bq = 28 + (((bmax - 28) * easeb) >> 8);
      st.b2[j] = bq * bq;
      st.invB[j] = Math.floor(268435456 / (bq * bq));
      const L = ((((3400 * (256 + 2 * ch8)) >> 8) * (256 + ((late * 154) >> 16))) >> 8);
      let ei = Math.floor((tau16 * 32) / L);
      ei = ei > 255 ? 255 : ei;
      const A0 = 255 + ((early * 90) >> 16);
      const amp = (((A0 * EXP[ei]) >> 8) * strength) >> 8;
      st.ampB[j] = amp;
      // the burnt gas cools
      let eb = Math.floor((tau16 * 6) / L);
      eb = eb > 255 ? 255 : eb;
      const Hb0 = 150 + ((90 * ch8) >> 8);
      let cb = 0;
      if (u32 < 3221225472) cb = (16384 + cosU((((u32 >>> 20) * 3 - 6144) + 6144) % 6144)) >> 7;
      let hb = 30 + (((Hb0 - 30) * EXP[eb]) >> 8) + ((cb * 70) >> 8);
      hb = hb > 255 ? 255 : hb;
      st.Hb[j] = hb;
      // fade back to intake as the chamber closes toward the bottom of the waist
      let fd = Math.floor((tauInt - tau32) / 671088);
      fd = fd > 256 ? 256 : fd;
      st.fade[j] = fd;
      if (amp > wallMax) wallMax = amp;
      if (tau16 < 1500) {
        let se = Math.floor((tau16 * 32) / 260);
        se = se > 255 ? 255 : se;
        const sa = (EXP[se] * strength) >> 8;
        if (sa > spk) spk = sa;
      }
    }
    st.wallAmp[i] = wallMax;
    st.sparkAmp[i] = spk;
    // the heat that reaches the neighbours
    for (let c = 0; c < 3; c++) {
      const a1 = st.ampB[i * 3 + ((c + 1) % 3)];
      const a2 = st.ampB[i * 3 + ((c + 2) % 3)];
      const m = a1 > a2 ? a1 : a2;
      st.blAmt[i * 3 + c] = (m * (60 + ((195 * ch8) >> 8))) >> 8;
    }
  }

  const vert = st.vert;
  const rowH = st.rowH;
  const rowX = st.rowX;
  const MA = st.MA;
  const rIn2 = st.rIn2;
  const Rg2 = st.Rg2, invRg = st.invRg, Rs2 = st.Rs2, invRs = st.invRs, Hub2 = st.Hub2;
  for (let y = 0; y < H; y++) {
    const h = rowH[y];
    const oy2 = 2 * y + 1 - 2 * CYS[n - 1][h];
    const cx = st.pcx[h], cy = st.pcy[h], cps = st.cps[h], sps = st.sps[h];
    for (let x = rowX[y]; x < W - rowX[y]; x++) {
      const ox2 = 2 * x + 1 - 64;
      const fx2 = vert ? -oy2 : ox2;
      const fy2 = vert ? -ox2 : -oy2;
      const ai = (fx2 < 0 ? -fx2 : fx2) >> 1;
      const aj = (fy2 < 0 ? -fy2 : fy2) >> 1;
      if (ai >= LW || aj >= LH) continue;
      const dh = DHQ[aj * LW + ai]; // Q4, positive in the bore
      if (dh < -(WALL + 8)) continue;
      let R, G, B;
      let wr = 0, wg = 0, wb = 0;
      if (dh < 8) {
        // the wall: bright inside, darker toward the outside
        let wt = dh >= 0 ? 0 : ((-dh) * 205) >> 5;
        wt = wt > 256 ? 256 : wt;
        wr = 150 + (((74 - 150) * wt) >> 8);
        wg = 164 + (((86 - 164) * wt) >> 8);
        wb = 194 + (((112 - 194) * wt) >> 8);
        if (fy2 > 0) {
          if (ai < 2) {
            wr = 236; wg = 240; wb = 252;
          }
          const wa = st.wallAmp[h];
          if (wa > 0 && ai * 16 < wallSpreadQ4) {
            const wwt = ((255 - ((ai * 16 * kWall) >> 8)) * wa) >> 8;
            if (wwt > 0) {
              const hi = (120 + (wwt >> 1)) > 255 ? 255 : 120 + (wwt >> 1);
              const mw = wwt > 255 ? 256 : wwt;
              wr += ((FPAL[hi * 3] - wr) * mw) >> 8;
              wg += ((FPAL[hi * 3 + 1] - wg) * mw) >> 8;
              wb += ((FPAL[hi * 3 + 2] - wb) * mw) >> 8;
            }
          }
        }
        if (dh < -WALL + 8) {
          const t = ((dh + WALL + 8) * 16) < 0 ? 0 : ((dh + WALL + 8) * 16) > 255 ? 256 : (dh + WALL + 8) * 16;
          wr = (wr * t) >> 8;
          wg = (wg * t) >> 8;
          wb = (wb * t) >> 8;
        }
      }
      if (dh < -8) {
        display.setPixel(x, y, wr, wg, wb);
        continue;
      }
      // the gas side: round the rotor centre
      const dx = fx2 * 8 - cx;
      const dy = fy2 * 8 - cy;
      const qx = (dx * cps + dy * sps) >> 14;
      const qy = (dy * cps - dx * sps) >> 14;
      const r2 = qx * qx + qy * qy;
      let th = 0, c = 0, m = 1024, dr = -1000;
      if (r2 >= rIn2) {
        th = atan2q(qy, qx);
        c = th >> 11;
        const fold = th & 2047;
        m = fold <= 1024 ? fold : 2048 - fold;
        const m2 = m >> 1;
        dr = ((r2 - RR2[m2]) * RRK[m2]) >> 16; // Q4, positive in the gas
      }
      if (dr > 8) {
        const j = h * 3 + c;
        const dmin = dh < dr ? dh : dr;
        gas(st, j, qx, qy, th, dmin, kProx, nox, noy);
        R = gR; G = gG; B = gB;
      } else {
        // rotor, with its rim, ring, pinion
        const depth = dr < 0 ? -dr : 0;
        const bi = (depth < 104 ? depth : 104) * 3;
        let rr = BODY[bi], rg = BODY[bi + 1], rb = BODY[bi + 2];
        const dg = ((r2 - Rg2) * invRg) >> 16;
        const adg = dg < 0 ? -dg : dg;
        if (adg < 20) {
          const t = (20 - adg) * 13;
          rr += ((214 - rr) * t) >> 8;
          rg += ((170 - rg) * t) >> 8;
          rb += ((86 - rb) * t) >> 8;
        }
        const r2o = ((2 * ai + 1) * (2 * ai + 1) + (2 * aj + 1) * (2 * aj + 1)) << 6;
        const ds = ((Rs2 - r2o) * invRs) >> 16;
        if (ds > -8) {
          let t = (ds + 8) * 16;
          t = t > 256 ? 256 : t;
          let pr = 120, pg = 134, pb = 162;
          if (r2o < Hub2) {
            pr = 200; pg = 208; pb = 222;
          }
          rr += ((pr - rr) * t) >> 8;
          rg += ((pg - rg) * t) >> 8;
          rb += ((pb - rb) * t) >> 8;
        }
        // apex seals
        if (m < MA && dr > -40) {
          const arc = (m * st.apexR * 67) >> 16;
          const d2 = arc * arc + dr * dr;
          if (d2 < 676) {
            const t = ((676 - d2) * 256) / 676 | 0;
            rr += ((255 - rr) * t) >> 8;
            rg += ((252 - rg) * t) >> 8;
            rb += ((238 - rb) * t) >> 8;
          }
        }
        R = rr; G = rg; B = rb;
        if (dr > -8) {
          const j = h * 3 + c;
          gas(st, j, qx, qy, th, dh < 0 ? 0 : dh, kProx, nox, noy);
          const t = (8 - dr) * 16;
          R = gR + (((rr - gR) * t) >> 8);
          G = gG + (((rg - gG) * t) >> 8);
          B = gB + (((rb - gB) * t) >> 8);
        }
      }
      if (dh < 8) {
        const t = (dh + 8) * 16;
        R = wr + (((R - wr) * t) >> 8);
        G = wg + (((G - wg) * t) >> 8);
        B = wb + (((B - wb) * t) >> 8);
      }
      if (fy2 > 0 && ai < 8) {
        const sa = st.sparkAmp[h];
        if (sa > 6) {
          const sx = fx2 * 8;
          const sy = fy2 * 8 - st.plugY;
          const d2 = sx * sx + sy * sy;
          if (d2 < 16384) {
            const w = (((16384 - d2) >> 6) * sa) >> 8;
            const w2 = (w * w) >> 8;
            R += ((226 - R) * w2) >> 8;
            G += ((238 - G) * w2) >> 8;
            B += ((255 - B) * w2) >> 8;
          }
        }
      }
      display.setPixel(x, y, R, G, B);
    }
  }
}

let gR = 0, gG = 0, gB = 0;
// the colour of the gas at a point of a chamber, in the rotor's frame
function gas(st, j, qx, qy, th, dmin, kProx, nox, noy) {
  const delta = (th & 2047) - 1024; // along the chamber, trailing apex to leading
  const nv = NB[(((qy + noy) >> 4) & 63) * 64 + (((qx + nox) >> 4) & 63)];
  const idx = (st.uidx[j] + ((delta * 14) >> 10) + (((nv - 128) * 24) >> 8)) & 255;
  let r = UPAL[idx * 3], g = UPAL[idx * 3 + 1], b = UPAL[idx * 3 + 2];
  if (st.mode[j]) {
    const ex = qx - st.Fx[j];
    const ey = qy - st.Fy[j];
    const rho2 = ex * ex + ey * ey;
    let cov = 256;
    if (st.mode[j] === 1) {
      cov = 0;
      if (rho2 < st.f2[j]) {
        const fr = (((st.f2[j] - rho2) * st.invF[j]) >> 20) * 3;
        cov = fr > 256 ? 256 : fr;
      }
    }
    if (cov > 0) {
      let heat = st.Hb[j] + ((delta * 20) >> 10) + (((nv - 128) * 60) >> 8);
      heat = heat < 0 ? 0 : heat > 255 ? 255 : heat;
      const amp = st.ampB[j];
      if (amp > 4 && rho2 < st.b2[j]) {
        const fb = ((st.b2[j] - rho2) * st.invB[j]) >> 20;
        const hb = (((fb * fb) >> 8) * amp) >> 8;
        heat += (hb * (255 - heat)) >> 8;
        if (heat > 255) heat = 255;
      }
      cov = (cov * st.fade[j]) >> 8;
      r += ((FPAL[heat * 3] - r) * cov) >> 8;
      g += ((FPAL[heat * 3 + 1] - g) * cov) >> 8;
      b += ((FPAL[heat * 3 + 2] - b) * cov) >> 8;
    }
  }
  const bl = st.blAmt[j];
  if (bl > 0) {
    const wp = 255 - ((dmin * kProx) >> 8);
    if (wp > 0) {
      const w = (bl * wp) >> 8;
      const hi = 130 + (bl >> 2);
      r += ((FPAL[hi * 3] - r) * w) >> 9;
      g += ((FPAL[hi * 3 + 1] - g) * w) >> 9;
      b += ((FPAL[hi * 3 + 2] - b) * w) >> 9;
    }
  }
  const sc = 230 + ((nv * 52) >> 8);
  r = (r * sc) >> 8;
  g = (g * sc) >> 8;
  b = (b * sc) >> 8;
  gR = r > 255 ? 255 : r;
  gG = g > 255 ? 255 : g;
  gB = b > 255 ? 255 : b;
}
