// ===== Patternflow pattern =====
// Title:   Primrose Hour
// Family:  nightbloom
// Idea:    Every bud of evening primrose waits for its own hour of the night. When the night reaches it the bud splits and throws its sepals back, and four lemon petals unfurl out of a twisted cone in a few jerks. Each spike holds only a few flowers at a time, opening one by one up the stalk; hawk moths come to them, and each one wilts, drops and leaves a pod while the next bud up waits for its hour.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the opening of evening primrose flowers (Oenothera) at dusk, where a bud opens in a minute or two once the light falls, the petals unrolling in visible jerks out of a twisted cone, and each flower lasts about a night before it wilts; the flowering spike, which opens a few buds a night from the bottom up, set round the stalk in a spiral; original, pattern round 571
// Round:   571
// ===============================
// @matrix 64x128
// @knobs Wait=-1..1, Spikes=0..4, Cup=-1..1, Wilt=-1..1
//
// Knob 1: Wait. How far apart in the night the buds' hours lie. At -1 every ripe bud waits for the same moment of dusk, and each spike springs open in one burst as far as it can hold. At the opening the hours spread from early dusk to dawn, a trickle through the whole night. At 1 they spread wider than the night: a quarter of the buds open the moment the light starts to fail, a quarter only in the deepest dark, and the rest between.
// Knob 2: Spikes. How many flowering stalks stand in the meadow: one, two, four at the opening, six or eight. More stalks stand nearer and farther, so the far ones are smaller. A spike holds four flowers at a time when it stands with one other or alone, three among four, and two in a crowd of six or eight, where the upper leaves are left out too.
// Knob 3: Cup. The flower's form. At -1 the petals bend back into a wide flat star with deep notches between them and a bright halo; at the opening each flower is an open saucer facing out; at 1 they stay small goblets seen from the side, the far rim lit inside and the near side in shade, and they hardly glow.
// Knob 4: Wilt. How long a flower lives. At -1 about a fifth of a night, so a flower is gone soon after it opens and few stand open at once; at the opening about half a night; at 1 a night and a half, and since a spike holds only a few at a time, tonight's buds wait for last night's flowers, paler and turning apricot, to fall.
//
// The picture. A meadow at night seen from low down, the grass black at the foot of the panel and a glow low on the horizon that slides from left to right through the night, warm at dusk and cool towards dawn. Tall stalks of evening primrose stand in it, leafy below and set with buds above. The stems and leaves are dark against the glow, and the flowers pale lemon and lit against the dark, the ones round the back of a stalk dimmer than those in front.
//
// The night. A night runs about a minute and never quite the same length twice: a long dusk, the dark, a dawn and a few seconds of day. Each night three to five buds ripen on each stalk, the next ones up, and each opens when the night has gone as far as that bud waits for. A bud first swells and shows a lemon seam, then its sepals split and spring back to hang under it, and the twisted cone of petals unfurls in four jerks into a flower facing out. The flower lasts its life, wilts from lemon to apricot and rose, crumples, droops and drops, and a seed pod stays on the stalk. A bud that has not opened by day aborts and turns to a pod as well. When a stalk has used its top bud it fades and a young stalk grows up in its place. Hawk moths come once the dark is deep, fly from open flower to open flower, hover at each and nod it, and leave. Now and then a breeze leans every stalk the same way, the near ones first.
//
// The device twin, primrose-hour.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and the one random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 33333; // 30 ticks a second
const NS = 8; // stalks at most
const NN = 14; // flowering nodes on a stalk
const NL = 9; // leaves on a stalk below its flowers
const NM = 3; // hawk moths at most
const GY = 123; // the row the stalks stand on
const HZ = 117; // the horizon's brightest row
const NLB = 1800; // ticks in a night, on average (60 s)
const OPN = 120; // ticks a bud takes to open
const FTK = 27; // ticks a spent flower takes to drop
const GRT = 150; // ticks a young stalk takes to grow
const FDT = 90; // ticks a spent stalk takes to fade
const WARM = 1800 + 420; // ticks run before the first frame: a night and a little dusk

// node states
const BUD = 0, OPENING = 1, OPEN = 2, WILTING = 3, FALLING = 4, POD = 5;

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
const cl8 = (v) => (v < 0 ? 0 : v > 256 ? 256 : v);
const hash = (n) => Math.imul(n | 0, -1640531535) >>> 24; // 0..255

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation; sin10 takes a Q10 turn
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
// atan of t = 0..256 (Q8) in Q10 of a turn, 0..128, from t(pi/4) - t(t - 1)(0.2447 + 0.0663 t)
const ATN = new Int32Array(257);
for (let t = 0; t <= 256; t++) {
  const num = t * (256 - t);
  const f = 16037 + ((4345 * t) >> 8);
  ATN[t] = ((t * 128) >> 8) + ((((num * f) >> 16) * 163) >> 16);
}
// reciprocal of 1..640 in Q16
const RCP = new Int32Array(641);
RCP[0] = 65536;
for (let i = 1; i <= 640; i++) RCP[i] = (65536 / i) | 0;
// atan2 of a Q4 offset in 128 bins of a turn
const bin128 = (x, y) => {
  let ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  while (ax > 640 || ay > 640) { ax >>= 1; ay >>= 1; }
  let a;
  if (ax >= ay) a = ATN[(ay * RCP[ax]) >> 8];
  else a = 256 - ATN[(ax * RCP[ay]) >> 8];
  // a is 0..256 in the first quadrant, Q10 of a turn
  if (x < 0) a = 512 - a;
  if (y < 0) a = 1024 - a;
  return (a >> 3) & 127;
};
// square root of q/1024 for q = 0..4095 (q is a ratio squared in Q8, read in steps of 4), Q8
const SQT = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SQT[i] = isqrt(i * 1024);
// widths along a blade, Q8 of its widest, for t = 0..256 of its length
const PRF = new Int32Array(5 * 257);
for (let t = 0; t <= 256; t++) {
  // 0 leaf: lanceolate, widest a third of the way out
  const lf = t < 85 ? ((t * 256) / 85) | 0 : (((256 - t) * 256) / 171) | 0;
  PRF[t] = isqrt(lf * 256);
  // 1 bud: fat a third of the way up, tapering to a point
  PRF[257 + t] = t < 80 ? 150 + (((106 * t) / 80) | 0) : (((256 - t) * 256) / 176) | 0;
  // 2 pod: a slim even capsule
  PRF[514 + t] = t < 24 ? 120 + t * 5 : t > 220 ? (((256 - t) * 240) / 36) | 0 : 240;
  // 3 thread: even
  PRF[771 + t] = 256;
  // 4 sepal: tapering strip
  PRF[1028 + t] = 256 - ((t * 200) >> 8);
}
// over the opening (q = 0..256): the bud swelling, the seam showing, the sepals springing back, the corolla unfurling
const SWL = new Int32Array(257), SEAM = new Int32Array(257), SEPF = new Int32Array(257), OPF = new Int32Array(257);
const ss8 = (t) => (t * t * (768 - 2 * t)) >> 16; // smoothstep, Q8
for (let q = 0; q <= 256; q++) {
  SWL[q] = q < 64 ? (q * 90) >> 6 : 90;
  SEAM[q] = q < 64 ? q * 4 : q < 96 ? 256 - (q - 64) * 8 : 0;
  SEPF[q] = q < 64 ? 0 : q < 90 ? ss8(((q - 64) * 256) / 26 | 0) : 256;
  // four jerks: each a quick rise over 12 steps and a hold
  let o = 0;
  if (q >= 84) {
    const j = q - 84; // 0..172
    const k = (j / 43) | 0, f = j - k * 43;
    const lo = k * 64, step = f < 12 ? (ss8(((f * 256) / 12) | 0) * 270) >> 8 : f < 20 ? 270 - (((f - 12) * 14) >> 3) : 256;
    o = lo + ((64 * step) >> 8);
    if (k >= 4) o = 256;
  }
  OPF[q] = o > 256 ? 256 : o;
}
// darkness (0 day .. 256 night) and how far the night has gone for a waiting bud (Q8), by the night's phase in 256ths
const DK = new Int32Array(257), TG = new Int32Array(257);
for (let p = 0; p <= 256; p++) {
  DK[p] = p < 90 ? ss8((p * 256) / 90 | 0) : p < 150 ? 256 : p < 220 ? 256 - ss8(((p - 150) * 256) / 70 | 0) : 0;
  TG[p] = p < 220 ? ((p * 656) / 220) | 0 : 656;
}
// the sky's rows: how near the horizon (t to the fourth, Q8) and the night colour
const SKT4 = new Int32Array(H), SKB = new Int32Array(H * 3);
for (let y = 0; y < H; y++) {
  const t = y <= HZ ? ((y * 256) / HZ) | 0 : (((H - 1 - y) * 256) / (H - 1 - HZ)) | 0;
  const t2 = (t * t) >> 8;
  SKT4[y] = (t2 * t2) >> 8;
  SKB[y * 3] = 2 + ((t2 * 6) >> 8);
  SKB[y * 3 + 1] = 3 + ((t2 * 5) >> 8);
  SKB[y * 3 + 2] = 9 + ((t2 * 8) >> 8);
}
// a flower's halo by its distance over its radius (Q8, out to 1.6), Q8
const HALO = new Int32Array(411);
for (let u = 0; u <= 410; u++) {
  const d = u < 180 ? 0 : u - 180; // starts at 0.7 of the radius
  HALO[u] = ((256 * 900) / (900 + ((d * d) >> 4))) | 0;
  if (u > 346) HALO[u] = (HALO[u] * (410 - u)) >> 6;
}

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1, n: 3,
    PT: 0, NLc: NLB, NC: 0, MT: 400, GT: 900, GA: 0, GS: 0,
    k1: 0, k3: 0, k4: 15,
    SX: new Int32Array(NS), SXT: new Int32Array(NS), STP: new Int32Array(NS), SLE: new Int32Array(NS), SSC: new Int32Array(NS),
    SST: new Int32Array(NS), SQ: new Int32Array(NS), SF: new Int32Array(NS), SR: new Int32Array(NS), SW1: new Int32Array(NS),
    SW2: new Int32Array(NS), SV1: new Int32Array(NS), SV2: new Int32Array(NS), SOR: new Int32Array(NS), SPH: new Int32Array(NS),
    LV: new Int32Array(NS * NL), LA: new Int32Array(NS * NL), LL: new Int32Array(NS * NL),
    NV: new Int32Array(NS * NN), NSD: new Int32Array(NS * NN), NR: new Int32Array(NS * NN), NZ: new Int32Array(NS * NN),
    NTH: new Int32Array(NS * NN), NST: new Int32Array(NS * NN), NQ: new Int32Array(NS * NN), NA: new Int32Array(NS * NN),
    NON: new Int32Array(NS * NN), NNOD: new Int32Array(NS * NN), NOX: new Int32Array(NS * NN), NDZ: new Int32Array(NS * NN),
    MX: new Int32Array(NM), MY: new Int32Array(NM), MVX: new Int32Array(NM), MVY: new Int32Array(NM), MST: new Int32Array(NM),
    MTG: new Int32Array(NM), MTM: new Int32Array(NM), MVS: new Int32Array(NM), MW: new Int32Array(NM),
    FX: new Int32Array(NS * NN), FY: new Int32Array(NS * NN),
    buf: new Int32Array(W * H * 3),
    EDR: new Int32Array(128), IRE: new Int32Array(128), R2E: new Int32Array(128),
    EA: new Int32Array(17), RA: new Int32Array(17), IA: new Int32Array(17),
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

// where each of n stalks stands, Q8 of x, and how near it is (its scale, Q8)
function slot(n, i) {
  return ((((i * 2 + 1) * 64) << 8) / (n * 2)) | 0;
}
function scaleOf(n, i) {
  if (n === 1) return 288;
  // alternate near and far so neighbours overlap in depth
  return (i & 1) ? 208 - ((n > 4 ? 24 : 0)) : 272 - (n > 4 ? (i % 4 === 0 ? 0 : 24) : 0);
}

// a fresh stalk in slot i: its height, lean, leaves and buds
function freshSpike(s, i, grown) {
  const n = s.n;
  const sc = scaleOf(n, i);
  s.SSC[i] = sc;
  s.SXT[i] = slot(n, i) + ((rndi(s, 7) - 3) << 8);
  if (!grown) s.SX[i] = s.SXT[i];
  // nearer stalks stand taller
  s.STP[i] = (GY - ((80 + rndi(s, 24)) * sc >> 8)) << 8;
  if (s.STP[i] < (6 << 8)) s.STP[i] = 6 << 8;
  s.SLE[i] = (rndi(s, 9) - 4) << 8;
  s.SW1[i] = rnd(s) & 0xffff;
  s.SW2[i] = rnd(s) & 0xffff;
  s.SV1[i] = 150 + rndi(s, 60);
  s.SV2[i] = 337 + rndi(s, 90);
  s.SOR[i] = rndi(s, 2) ? 1 : -1;
  s.SPH[i] = rndi(s, 1024);
  for (let l = 0; l < NL; l++) {
    const j = i * NL + l;
    s.LV[j] = 10 + ((l * 120) / NL | 0) + rndi(s, 8);
    // angle above the horizontal in Q10 of a turn, and the side by its sign
    const side = (l & 1) ? s.SOR[i] : -s.SOR[i];
    s.LA[j] = side * (60 + rndi(s, 70));
    s.LL[j] = ((11 - ((l * 5) / NL | 0)) * 256 + rndi(s, 384)) * sc >> 8;
  }
  for (let k = 0; k < NN; k++) {
    const j = i * NN + k;
    s.NV[j] = 100 + ((k * 150) / NN | 0);
    // round the stalk by the golden angle: how far out to the side, and whether in front of it
    const ang = (k * 391 + s.SPH[i]) & 1023;
    s.NOX[j] = sin10(ang) >> 6;
    s.NDZ[j] = cos10(ang) >> 6;
    s.NSD[j] = s.NOX[j] < 0 ? -1 : 1;
    s.NR[j] = rndi(s, 256);
    s.NZ[j] = 226 + rndi(s, 60);
    s.NTH[j] = rndi(s, 32);
    s.NST[j] = BUD;
    s.NQ[j] = 0;
    s.NA[j] = 0;
    s.NON[j] = 0;
    s.NNOD[j] = 0;
  }
  s.SF[i] = 0;
  s.SR[i] = 3 + rndi(s, 3);
  s.SST[i] = grown ? 1 : 0;
  s.SQ[i] = grown ? 256 : 0;
}

// the stalk's sway at its top, Q8 of an LED
function sway(s, i) {
  const a = (SIN[(s.SW1[i] >> 6) & 1023] * 300) >> 14;
  const b = (SIN[(s.SW2[i] >> 6) & 1023] * 120) >> 14;
  // the breeze reaches the near stalks first
  const lag = (s.SXT[i] >> 8) * 2;
  let g = s.GS - lag;
  g = g < 0 ? 0 : g > 256 ? 256 : g;
  const gg = (s.GA * ss8(g)) >> 8;
  return a + b + ((gg * s.SSC[i]) >> 8);
}

// the top of a stalk as it stands now, Q8 row
function topOf(s, i) {
  const g = s.SST[i] === 0 ? ss8(s.SQ[i]) : 256;
  return (GY << 8) - ((((GY << 8) - s.STP[i]) * g) >> 8);
}
// a point v (Q8, 0 at the ground, 256 at the top) up stalk i: x and y, Q8
function stemX(s, i, v, sw) {
  const v2 = (v * v) >> 8;
  return s.SX[i] + ((s.SLE[i] * v) >> 8) + ((sw * v2) >> 8);
}

// how long a flower lives, in ticks: a fifth of a night, half of one, a night and a half
function lifeOf(s) {
  const k4 = s.k4;
  return (NLB * (k4 <= 0 ? 128 + ((k4 * 80) >> 8) : 128 + k4)) >> 8;
}
function wiltOf(s) {
  return 120 + (((s.k4 + 256) * 360) >> 9);
}
// the darkness a bud waits for, on the TG scale
function thresh(s, r) {
  const k1 = s.k1;
  // -1: all near the middle of the dusk; 0: from early dusk to late night; 1: wider than the night
  const c = k1 <= 0 ? 150 + (((k1 + 256) * 180) >> 8) : 330;
  const sp = k1 <= 0 ? 12 + (((k1 + 256) * 308) >> 8) : 320 + ((k1 * 320) >> 8);
  let th = c + (((r - 128) * sp) >> 7);
  return th < 4 ? 4 : th > 620 ? 620 : th;
}

function newNight(s) {
  s.NC++;
  s.PT = 0;
  s.NLc = (NLB * (232 + rndi(s, 49))) >> 8;
  for (let i = 0; i < s.n; i++) {
    if (s.SST[i] !== 1) continue;
    for (let k = s.SF[i]; k < s.SF[i] + s.SR[i] && k < NN; k++) {
      const j = i * NN + k;
      if (s.NST[j] === BUD) { s.NST[j] = POD; s.NON[j] = s.NC; }
    }
    s.SF[i] += s.SR[i];
    s.SR[i] = 3 + rndi(s, 3);
  }
}

// the flower's place for node j on stalk i, written to FX, FY (Q8)
function place(s, i, k, sw, top) {
  const j = i * NN + k;
  const v = s.NV[j];
  const y = (GY << 8) - ((((GY << 8) - top) * v) >> 8);
  const x = stemX(s, i, v, sw);
  const sc = s.SSC[i];
  const r = (1400 * sc * s.NZ[j]) >> 16; // Q8 radius
  s.FX[j] = x + ((s.NOX[j] * (((r * 190) >> 8) + ((300 * sc) >> 8))) >> 8);
  s.FY[j] = y - ((r * 150) >> 8) - ((400 * sc) >> 8);
}

function moths(s, D) {
  // a new moth once the dark is deep and something is open
  let open = 0;
  for (let i = 0; i < s.n; i++) for (let k = 0; k < NN; k++) if (s.NST[i * NN + k] === OPEN) open++;
  if (s.MT > 0) s.MT--;
  if (s.MT === 0 && D >= 140 && open > 0) {
    for (let m = 0; m < NM; m++) {
      if (s.MST[m]) continue;
      const left = rndi(s, 2);
      s.MX[m] = left ? -(6 << 8) : (W + 6) << 8;
      s.MY[m] = (20 + rndi(s, 60)) << 8;
      s.MVX[m] = left ? 160 : -160;
      s.MVY[m] = 0;
      s.MST[m] = 1;
      s.MTG[m] = -1;
      s.MVS[m] = 3 + rndi(s, 6);
      s.MTM[m] = 0;
      break;
    }
    s.MT = 60 + rndi(s, 150);
  }
  for (let m = 0; m < NM; m++) {
    if (!s.MST[m]) continue;
    s.MW[m] = (s.MW[m] + 23) & 1023;
    let tx = 0, ty = 0;
    if (s.MST[m] === 1 || s.MST[m] === 2) {
      let t = s.MTG[m];
      if (t >= 0 && (s.NST[t] !== OPEN || ((t / NN) | 0) >= s.n)) t = -1;
      if (t < 0) {
        // the nearest open flower
        if (s.MVS[m] <= 0) { s.MST[m] = 3; continue; }
        let best = -1, bd = 1 << 30;
        for (let i = 0; i < s.n; i++) for (let k = 0; k < NN; k++) {
          const j = i * NN + k;
          if (s.NST[j] !== OPEN) continue;
          const dx = (s.FX[j] - s.MX[m]) >> 8, dy = (s.FY[j] - s.MY[m]) >> 8;
          const d = dx * dx + dy * dy + rndi(s, 400);
          if (d < bd) { bd = d; best = j; }
        }
        if (best < 0) { s.MST[m] = 3; continue; }
        s.MTG[m] = best;
        s.MST[m] = 1;
        t = best;
      }
      const sd = s.NSD[t];
      tx = s.FX[t] + sd * 900;
      ty = s.FY[t] - 300;
      if (s.MST[m] === 2) {
        s.MTM[m]--;
        tx += (SIN[(s.MW[m] * 3) & 1023] * 120) >> 14;
        ty += (SIN[(s.MW[m] * 5 + 300) & 1023] * 90) >> 14;
        s.NNOD[t] = 256;
        if (s.MTM[m] <= 0) {
          s.MVS[m]--;
          s.MTG[m] = -1;
          s.MST[m] = 1;
          s.MVY[m] -= 120;
        }
      } else {
        const dx = tx - s.MX[m], dy = ty - s.MY[m];
        if (dx > -260 && dx < 260 && dy > -260 && dy < 260) { s.MST[m] = 2; s.MTM[m] = 50 + rndi(s, 70); }
      }
    } else {
      // leaving: away from the middle and up
      tx = s.MX[m] < (32 << 8) ? -(12 << 8) : (W + 12) << 8;
      ty = s.MY[m] - (20 << 8);
      if (s.MX[m] < -(10 << 8) || s.MX[m] > ((W + 10) << 8)) { s.MST[m] = 0; continue; }
    }
    // steer: a spring toward the target with damping, and a wander
    let ax = ((tx - s.MX[m]) * 18) >> 8, ay = ((ty - s.MY[m]) * 18) >> 8;
    ax += (SIN[(s.MW[m] * 2 + m * 333) & 1023] * 24) >> 14;
    ay += (SIN[(s.MW[m] * 7 + m * 171) & 1023] * 20) >> 14;
    s.MVX[m] = ((s.MVX[m] * 200) >> 8) + ax;
    s.MVY[m] = ((s.MVY[m] * 200) >> 8) + ay;
    const lim = s.MST[m] === 2 ? 90 : 220;
    if (s.MVX[m] > lim) s.MVX[m] = lim;
    if (s.MVX[m] < -lim) s.MVX[m] = -lim;
    if (s.MVY[m] > lim) s.MVY[m] = lim;
    if (s.MVY[m] < -lim) s.MVY[m] = -lim;
    s.MX[m] += s.MVX[m];
    s.MY[m] += s.MVY[m];
  }
}

function tick(s) {
  s.T++;
  s.PT++;
  if (s.PT >= s.NLc) newNight(s);
  const p = ((s.PT * 256) / s.NLc) | 0;
  const D = DK[p], G = TG[p];
  // sway and the breeze
  for (let i = 0; i < NS; i++) {
    s.SW1[i] = (s.SW1[i] + s.SV1[i]) & 0xffff;
    s.SW2[i] = (s.SW2[i] + s.SV2[i]) & 0xffff;
  }
  if (s.GT > 0) s.GT--;
  else {
    s.GT = 1200 + rndi(s, 1500);
    s.GS = 0;
    s.GA = (rndi(s, 2) ? 1 : -1) * (500 + rndi(s, 400));
  }
  if (s.GA !== 0) {
    s.GS += 6;
    if (s.GS > 1100) { s.GA = 0; s.GS = 0; }
    else if (s.GS > 700) s.GA = (s.GA * 247) >> 8;
  }
  const life = lifeOf(s), wt = wiltOf(s);
  const cap = s.n <= 2 ? 4 : s.n <= 4 ? 3 : 2;
  for (let i = 0; i < s.n; i++) {
    // glide to its slot
    if (s.SX[i] !== s.SXT[i]) {
      const d = s.SXT[i] - s.SX[i];
      s.SX[i] += d > 64 ? 64 : d < -64 ? -64 : d;
    }
    if (s.SST[i] === 0) { s.SQ[i] += ((256 / GRT) | 0) + 1; if (s.SQ[i] >= 256) { s.SQ[i] = 256; s.SST[i] = 1; } }
    else if (s.SST[i] === 2) { s.SQ[i] -= ((256 / FDT) | 0) + 1; if (s.SQ[i] <= 0) freshSpike(s, i); continue; }
    // a spike carries only a few flowers at a time; a bud past that waits for one to wilt, or aborts
    let held = 0;
    for (let k = 0; k < NN; k++) {
      const st = s.NST[i * NN + k];
      if (st === OPENING || st === OPEN || st === WILTING) held++;
    }
    for (let k = 0; k < NN; k++) {
      const j = i * NN + k;
      const st = s.NST[j];
      if (s.NNOD[j] > 0) s.NNOD[j] -= 8;
      if (st === BUD) {
        if (s.SST[i] === 1 && k >= s.SF[i] && k < s.SF[i] + s.SR[i] && D > 0 && held < cap && G >= thresh(s, s.NR[j])) {
          s.NST[j] = OPENING;
          s.NQ[j] = 0;
          s.NON[j] = s.NC;
          held++;
        }
      } else if (st === OPENING) {
        if (++s.NQ[j] >= OPN) { s.NST[j] = OPEN; s.NA[j] = 0; }
      } else if (st === OPEN) {
        if (++s.NA[j] >= life) { s.NST[j] = WILTING; s.NQ[j] = 0; }
      } else if (st === WILTING) {
        if (++s.NQ[j] >= wt) { s.NST[j] = FALLING; s.NQ[j] = 0; }
      } else if (st === FALLING) {
        if (++s.NQ[j] >= FTK) s.NST[j] = POD;
      }
    }
    if (s.SST[i] === 1 && s.SF[i] >= NN) { s.SST[i] = 2; s.SQ[i] = 256; }
  }
  // the flowers' places, which the moths steer by
  for (let i = 0; i < s.n; i++) {
    const sw = sway(s, i), top = topOf(s, i);
    for (let k = 0; k < NN; k++) place(s, i, k, sw, top);
  }
  moths(s, D);
}

function first(s) {
  s.rs = (rnd32() | 1) >>> 0;
  s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
  if (s.rs === 0) s.rs = 1;
  for (let i = 0; i < NS; i++) {
    freshSpike(s, i, 0);
    s.SST[i] = 1;
    s.SQ[i] = 256;
    // stalks met part way up their flowering
    s.SF[i] = rndi(s, 8);
    for (let k = 0; k < s.SF[i]; k++) { s.NST[i * NN + k] = POD; s.NON[i * NN + k] = -2; }
  }
  s.NLc = NLB;
  s.PT = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  const k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const ni = (k2 + 128) >> 8;
  const n = ni === 0 ? 1 : ni === 1 ? 2 : ni === 2 ? 4 : ni === 3 ? 6 : 8;
  if (!s.init) {
    s.init = 1;
    s.n = n;
    first(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (n !== s.n) {
    const was = s.n;
    s.n = n;
    for (let i = 0; i < n; i++) {
      s.SXT[i] = slot(n, i) + ((rndi(s, 7) - 3) << 8);
      s.SSC[i] = scaleOf(n, i);
    }
    for (let i = was; i < n; i++) {
      freshSpike(s, i, 0);
      s.SST[i] = 1;
      s.SQ[i] = 256;
      s.SF[i] = rndi(s, 8);
      for (let k = 0; k < s.SF[i]; k++) { s.NST[i * NN + k] = POD; s.NON[i * NN + k] = s.NC - 2; }
    }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// one blade (a leaf, a bud, a pod, a thread, a sepal) from (bx, by) along the Q8 unit (ux, uy), L long and wm at its widest, Q8;
// from tt along it on, the colour is (r2, g2, b2)
function blade(buf, bx, by, ux, uy, L, wm, prof, r, g, b, a, tt = 1 << 30, r2 = 0, g2 = 0, b2 = 0) {
  if (L < 64 || a <= 0) return;
  const tx = bx + ((ux * L) >> 8), ty = by + ((uy * L) >> 8);
  let x0 = ((bx < tx ? bx : tx) - wm - 256) >> 8, x1 = ((bx > tx ? bx : tx) + wm + 256) >> 8;
  let y0 = ((by < ty ? by : ty) - wm - 256) >> 8, y1 = ((by > ty ? by : ty) + wm + 256) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const iL = ((1 << 24) / L) | 0;
  const pb = prof * 257;
  // on each row only the LEDs within the widest half-width and a half LED of the line can be touched
  const K = (wm + 128) << 8;
  const auy = uy < 0 ? -uy : uy, aux = ux < 0 ? -ux : ux;
  for (let y = y0; y <= y1; y++) {
    const ry = (y << 8) + 128 - by;
    let xa = x0, xb = x1;
    if (auy >= 32) {
      // |rx uy - ry ux| <= K, so rx lies between (ry ux - K) / uy and (ry ux + K) / uy, two 256ths either side to spare
      let ra = ((ry * ux - K) / uy) | 0, rb = ((ry * ux + K) / uy) | 0;
      if (ra > rb) { const sw = ra; ra = rb; rb = sw; }
      const ea = (bx + ra - 130) >> 8, eb = (bx + rb - 126) >> 8;
      if (ea > xa) xa = ea;
      if (eb < xb) xb = eb;
    }
    if (aux >= 32) {
      // and 0 <= rx ux + ry uy <= L << 8 keeps it within the blade's length
      let ra = ((-ry * uy - 256) / ux) | 0, rb = (((L << 8) - ry * uy + 256) / ux) | 0;
      if (ra > rb) { const sw = ra; ra = rb; rb = sw; }
      const ea = (bx + ra - 130) >> 8, eb = (bx + rb - 126) >> 8;
      if (ea > xa) xa = ea;
      if (eb < xb) xb = eb;
    }
    for (let x = xa; x <= xb; x++) {
      const rx = (x << 8) + 128 - bx;
      const t = (rx * ux + ry * uy) >> 8;
      if (t < 0 || t > L) continue;
      let d = (rx * uy - ry * ux) >> 8;
      if (d < 0) d = -d;
      const hw = (wm * PRF[pb + ((t * iL) >> 16)]) >> 8;
      let c = hw - d + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      c = (c * a) >> 8;
      const o = (y * W + x) * 3;
      if (t < tt) {
        buf[o] += ((r - buf[o]) * c) >> 8;
        buf[o + 1] += ((g - buf[o + 1]) * c) >> 8;
        buf[o + 2] += ((b - buf[o + 2]) * c) >> 8;
      } else {
        buf[o] += ((r2 - buf[o]) * c) >> 8;
        buf[o + 1] += ((g2 - buf[o + 1]) * c) >> 8;
        buf[o + 2] += ((b2 - buf[o + 2]) * c) >> 8;
      }
    }
  }
}

// a corolla at (cx, cy), radius R (Q8), narrowed by ix and squashed by is (Q8, 256 round), turned by th (128ths), open o and wilted w (Q8)
function corolla(s, buf, cx, cy, R, ix, is, th, o, w, glow, al, seed) {
  if (R < 200 || al <= 0) return;
  const k3 = s.k3;
  const cup = k3 > 0 ? k3 : 0, refl = k3 < 0 ? -k3 : 0;
  // the outline of a petal by its angle from its middle: a notch at the tip, a crease where it meets the next
  const nd = ((40 + ((refl * 24) >> 8) - ((cup * 30) >> 8)) * o) >> 8;
  let bd = 150 - ((refl * 60) >> 8) + ((cup * 70) >> 8);
  bd = 100 + (((bd - 100) * o) >> 8);
  bd = bd + (((128 - bd) * w) >> 8);
  const EDR = s.EDR, IRE = s.IRE, R2E = s.R2E;
  let rmax = 0;
  // the outline in 128 directions; while nothing has wilted it depends only on the angle from the petal's middle, 17 of them
  const EA = s.EA, RA = s.RA, IA = s.IA;
  const n17 = w > 0 ? 0 : 17;
  for (let ap = 0; ap < n17; ap++) {
    let f = 256;
    if (ap < 3) f -= (nd * (3 - ap) * (3 - ap)) / 9 | 0;
    else if (ap > 8) { const e = ap - 8; f -= ((256 - bd) * e * e) >> 6; }
    const re = (R * f) >> 8;
    EA[ap] = re;
    const re4 = re >> 4;
    const r2 = re4 * re4;
    RA[ap] = r2 > 16 ? r2 : 16;
    IA[ap] = ((1 << 24) / RA[ap]) | 0;
    if (re > rmax) rmax = re;
  }
  for (let a = 0; a < 128; a++) {
    const ps = ((a - th) & 31) - 16;
    const ap = ps < 0 ? -ps : ps;
    if (n17) { EDR[a] = EA[ap]; R2E[a] = RA[ap]; IRE[a] = IA[ap]; continue; }
    let f = 256;
    if (ap < 3) f -= (nd * (3 - ap) * (3 - ap)) / 9 | 0;
    else if (ap > 8) { const e = ap - 8; f -= ((256 - bd) * e * e) >> 6; }
    f -= (w * hash(a * 7 + seed)) >> 9;
    const re = (R * f) >> 8;
    EDR[a] = re;
    const re4 = re >> 4;
    const r2 = re4 * re4;
    R2E[a] = r2 > 16 ? r2 : 16;
    IRE[a] = ((1 << 24) / R2E[a]) | 0;
    if (re > rmax) rmax = re;
  }
  // the goblet: the rim above seen edge-on and squashed, the bowl below drawn out
  const isu = (is * (256 + ((cup * 300) >> 8))) >> 8, isd = (is * (256 - ((cup * 100) >> 8))) >> 8;
  // beyond the longest petal and a LED more no petal colour lands (Q4, warped), and the halo ends at 1.6 radii (Q4)
  const RB = (rmax + 256) >> 4, RB2 = RB * RB;
  const R4 = R >> 4, IR = ((1 << 24) / (R4 * R4 > 16 ? R4 * R4 : 16)) | 0;
  const HQ = glow > 0 ? ((R4 * 410) >> 8) + 2 : 0, HQ2 = HQ * HQ;
  const pyr = (((RB + 1) << 12) / (isu < isd ? isu : isd)) | 0;
  const yr = (HQ << 4) > pyr ? HQ << 4 : pyr;
  let y0 = (cy - yr - 256) >> 8, y1 = (cy + yr + 256) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  // colours: the petal lemon, the throat green-gold, the wilt to apricot and rose
  let pr = 252, pg = 226, pb = 92;
  if (w > 0) {
    if (w < 128) { pg -= (w * 70) >> 7; pb -= (w * 20) >> 7; pr -= (w * 12) >> 7; }
    else { const u = w - 128; pr = 240 - ((u * 64) >> 7); pg = 156 - ((u * 74) >> 7); pb = 72 + ((u * 14) >> 7); }
  }
  const shade = 256 - ((cup * 120) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy;
    const ly = (dy * (dy < 0 ? isu : isd)) >> 12; // Q4
    const dyr = dy >> 4;
    // this row's reach: the petals' chord, widened by the narrowing, and the halo's
    let hx = -1;
    const pl = RB2 - ly * ly;
    if (pl >= 0) hx = ((((isqrt(pl) + 2) << 12) / ix) | 0) + 16;
    const hl = HQ2 - dyr * dyr;
    if (hl > 0) { const hh = (isqrt(hl) + 2) << 4; if (hh > hx) hx = hh; }
    if (hx < 0) continue;
    let x0 = (cx - hx - 256) >> 8, x1 = (cx + hx + 256) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx;
      const lx = (dx * ix) >> 12;
      const r2 = lx * lx + ly * ly;
      const o3 = (y * W + x) * 3;
      // the distance over the edge, squared, Q8: only within twice the edge, so the product stays in 32 bits
      const a = r2 <= RB2 ? bin128(lx, ly) : 0;
      const q = r2 <= RB2 && r2 < R2E[a] * 4 ? (r2 * IRE[a]) >> 16 : 1024;
      if (q < 1024) {
        const u = SQT[q >> 2]; // Q8 of the edge
        let c = (((256 - u) * EDR[a]) >> 8) + 128;
        if (c > 0) {
          if (c > 256) c = 256;
          c = (c * al) >> 8;
          // the petal's own light: the throat, the body, the crease, the cup's shade
          const ps = ((a - th) & 31) - 16;
          const ap = ps < 0 ? -ps : ps;
          let lr = pr, lg = pg, lb = pb;
          if (u < 100) {
            // the throat, green-gold
            const t = 100 - u;
            lr -= (t * 70) / 100 | 0; lg -= (t * 24) / 100 | 0; lb -= (t * 60) / 100 | 0;
          } else if (u > 150) {
            // the rim, paler
            const t = u - 150;
            lg += (t * 18) >> 7; lb += (t * 70) >> 7;
          }
          let k = 256;
          if (ap > 10) k -= (ap - 10) * 16;
          if (u > 215) k -= (u - 215) * 2;
          // the trailing half of each petal lies under the next while the twist lasts
          if (o < 256 && ps < 0) k -= ((256 - o) * 60) >> 8;
          if (cup > 0 && ly > 0) {
            k = (k * shade) >> 8;
            if (u > 210) k += ((u - 210) * cup) >> 6;
          }
          if (refl > 0) k -= ((refl * (u > 128 ? 0 : 128 - u)) >> 9);
          lr = (lr * k) >> 8; lg = (lg * k) >> 8; lb = (lb * k) >> 8;
          // past the edge k goes below zero, and the fringe darkens to black, no further
          lr = lr > 255 ? 255 : lr < 0 ? 0 : lr;
          lg = lg > 255 ? 255 : lg < 0 ? 0 : lg;
          lb = lb > 255 ? 255 : lb < 0 ? 0 : lb;
          buf[o3] += ((lr - buf[o3]) * c) >> 8;
          buf[o3 + 1] += ((lg - buf[o3 + 1]) * c) >> 8;
          buf[o3 + 2] += ((lb - buf[o3 + 2]) * c) >> 8;
          if (c >= 250) continue;
        }
      }
      if (glow > 0) {
        const r2g = (dx >> 4) * (dx >> 4) + dyr * dyr;
        let qg = (r2g * IR) >> 16;
        if (qg >= 1024) continue;
        const ug = SQT[qg >> 2];
        if (ug >= 410) continue;
        const hv = (HALO[ug] * glow) >> 8;
        // the light adds up but saturates here, so every value stays a byte
        const hr = buf[o3] + ((hv * 220) >> 8), hg = buf[o3 + 1] + ((hv * 190) >> 8), hb = buf[o3 + 2] + ((hv * 70) >> 8);
        buf[o3] = hr > 255 ? 255 : hr;
        buf[o3 + 1] = hg > 255 ? 255 : hg;
        buf[o3 + 2] = hb > 255 ? 255 : hb;
      }
    }
  }
}

// the flower at node k of stalk i, from the bud's tip as it opens to its own place, and wilting and dropping
function flower(s, buf, i, k, sc, al, sw, span, D) {
  const j = i * NN + k;
  const st = s.NST[j];
  if (st !== OPENING && st !== OPEN && st !== WILTING && st !== FALLING) return;
  const v = s.NV[j];
  const by = (GY << 8) - ((span * v) >> 8);
  const bx = stemX(s, i, v, sw);
  const sd = s.NSD[j];
  let o = 256, w = 0, q = 0;
  if (st === OPENING) { q = ((s.NQ[j] * 256) / OPN) | 0; o = OPF[q]; }
  else if (st === WILTING) w = ((s.NQ[j] * 256) / wiltOf(s)) | 0;
  else if (st === FALLING) w = 256;
  if (w > 256) w = 256;
  // the bud's tip, where the corolla comes out of, and the flower's own place
  const L = (1800 * sc) >> 8;
  const nx = s.NOX[j];
  const tipx = bx + ((nx * 120) >> 8) + ((((nx * 70) >> 8) * L) >> 8), tipy = by - 64 - ((246 * L) >> 8);
  let fx = s.FX[j], fy = s.FY[j];
  if (s.NNOD[j] > 0) fx += (sd * s.NNOD[j] * 140) >> 8, fy += (s.NNOD[j] * 60) >> 8;
  fy += (w * 700) >> 8;
  fx -= (sd * w * 300) >> 8;
  let cx = tipx + (((fx - tipx) * o) >> 8), cy = tipy + (((fy - tipy) * o) >> 8);
  let fal = s.NDZ[j] < 0 ? (al * 210) >> 8 : al;
  if (st === FALLING) {
    const t = s.NQ[j];
    cy += (t * t * 9) >> 1;
    cx += sd * t * 12;
    fal = (al * (FTK - t) * 9) >> 8;
  }
  const cup = s.k3 > 0 ? s.k3 : 0, refl = s.k3 < 0 ? -s.k3 : 0;
  let R = (1400 * sc * s.NZ[j]) >> 16;
  R = (R * (256 + ((refl * 104) >> 8) - ((cup * 100) >> 8))) >> 8;
  R = (R * (64 + ((192 * o) >> 8))) >> 8;
  R = (R * (256 - ((w * 120) >> 8))) >> 8;
  // squash: a tall swirl as it comes out, a face-on saucer, a goblet from the side
  const isF = 280 + ((refl * 16) >> 8);
  const is = 170 + (((isF - 170) * o) >> 8) + ((w * 60) >> 8);
  const tw = ((256 - o) * 24 + w * 10) >> 8;
  // the floral tube from the node up to the flower
  if (st !== FALLING) {
    const dx = cx - bx, dy = cy - by;
    const len = isqrt(dx * dx + dy * dy);
    if (len > 256) blade(buf, bx, by, ((dx << 8) / len) | 0, ((dy << 8) / len) | 0, len, 64, 3, 40, 54, 22, al);
  }
  // the sepals, from hugging the bud to thrown back and hanging under the flower
  const sep = st === OPENING ? SEPF[q] : 256;
  if (sep > 0 && st !== FALLING) {
    const an = 24 + ((sep * 380) >> 8);
    const sx = cx, sy = cy + ((R * 3) >> 3);
    for (let e = -1; e <= 1; e += 2) {
      const a2 = 256 + e * an;
      blade(buf, sx, sy, cos10(a2) >> 6, -(sin10(a2) >> 6), (R * 7) >> 3, (90 * sc) >> 8, 4, 84, 40, 28, (al * 220) >> 8);
    }
  }
  // a flat star throws its light wide, a goblet keeps it inside
  let glow = st === FALLING ? 0 : (((o * (256 - w)) >> 8) * (22 + ((D * 22) >> 8))) >> 8;
  glow = (glow * (256 + ((refl * 160) >> 8) - ((cup * 220) >> 8))) >> 8;
  // one turned aside is seen narrower
  const ix = 256 + (((nx < 0 ? -nx : nx) * 110) >> 8);
  corolla(s, buf, cx, cy, R, ix, is, (s.NTH[j] + tw) & 127, o, w, glow, fal, j * 37);
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const buf = s.buf;
  const p = ((s.PT * 256) / s.NLc) | 0;
  const D = DK[p];
  // the sky: dusk to night by the darkness, a glow along the horizon, warm after sunset and cool before sunrise;
  // the twilight that stays low all night walks along the horizon from the sunset side to the sunrise side
  const L = 256 - D;
  const wm = p < 110 ? 256 : p < 170 ? 256 - (((p - 110) * 256) / 60 | 0) : p < 220 ? 0 : (((p - 220) * 256) / 36) | 0;
  const hr = 50 + ((wm * 74) >> 8), hg = 80 - ((wm * 24) >> 8), hb = 86 - ((wm * 44) >> 8);
  const gx = -16 + ((p * 96) >> 8);
  const nres = (D * 90) >> 8;
  for (let x = 0; x < W; x++) {
    let dx = x - gx;
    if (dx < 0) dx = -dx;
    const wx = dx >= 40 ? 0 : 256 - ((dx * 256) / 40 | 0);
    const gl = ((L * (40 + ((wx * 216) >> 8))) >> 8) + ((nres * wx) >> 8);
    for (let y = 0; y < H; y++) {
      const t4 = SKT4[y], g4 = (gl * t4) >> 8;
      const o = (y * W + x) * 3;
      buf[o] = SKB[y * 3] + ((L * 8) >> 8) + ((g4 * (hr - 8)) >> 8);
      buf[o + 1] = SKB[y * 3 + 1] + ((L * 14) >> 8) + ((g4 * (hg - 14)) >> 8);
      buf[o + 2] = SKB[y * 3 + 2] + ((L * 34) >> 8) + ((g4 * (hb - 34)) >> 8);
    }
  }
  // the stalks, far ones first
  const order = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < s.n; i++) order[i] = i;
  for (let a = 1; a < s.n; a++) {
    const v = order[a];
    let b = a - 1;
    while (b >= 0 && s.SSC[order[b]] > s.SSC[v]) { order[b + 1] = order[b]; b--; }
    order[b + 1] = v;
  }
  for (let oi = 0; oi < s.n; oi++) {
    const i = order[oi];
    const sc = s.SSC[i];
    const al = s.SST[i] === 2 ? s.SQ[i] : 256;
    const sw = sway(s, i), top = topOf(s, i);
    const span = (GY << 8) - top;
    // the flowers on the far side of the stalk
    for (let k = 0; k < NN; k++) if (s.NDZ[i * NN + k] < 0) flower(s, buf, i, k, sc, al, sw, span, D);
    // the stem
    const sr = 30, sg = 30, sb = 22;
    const ty = top >> 8;
    for (let y = ty < 0 ? 0 : ty; y <= GY; y++) {
      const v = span > 0 ? ((((GY << 8) - (y << 8) - 128) * 256) / span) | 0 : 0;
      if (v < 0 || v > 256) continue;
      const xc = stemX(s, i, v, sw);
      const hw = (sc * (150 - ((v * 80) >> 8))) >> 8;
      const xa = (xc - hw - 256) >> 8, xb = (xc + hw + 256) >> 8;
      for (let x = xa < 0 ? 0 : xa; x <= (xb > W - 1 ? W - 1 : xb); x++) {
        let d = (x << 8) + 128 - xc;
        if (d < 0) d = -d;
        let c = hw - d + 128;
        if (c <= 0) continue;
        if (c > 256) c = 256;
        c = (c * al) >> 8;
        const o = (y * W + x) * 3;
        buf[o] += ((sr - buf[o]) * c) >> 8;
        buf[o + 1] += ((sg - buf[o + 1]) * c) >> 8;
        buf[o + 2] += ((sb - buf[o + 2]) * c) >> 8;
      }
    }
    // the leaves below the flowers
    const grow = s.SST[i] === 0 ? s.SQ[i] : 256;
    // in a crowd the upper leaves are lost among the other stalks, and left out
    const nl = s.n > 4 ? NL - 3 : NL;
    for (let l = 0; l < nl; l++) {
      const j = i * NL + l;
      const v = s.LV[j];
      if (v > grow) continue;
      const by = (GY << 8) - ((span * v) >> 8);
      const bx = stemX(s, i, v, sw);
      const la = s.LA[j];
      const side = la < 0 ? -1 : 1, an = la < 0 ? -la : la;
      const ux = (side * cos10(an)) >> 6, uy = -(sin10(an) >> 6);
      const L = (s.LL[j] * (grow < 256 ? 128 + (grow >> 1) : 256)) >> 8;
      blade(buf, bx, by, ux, uy, L, (330 * sc) >> 8, 0, 16, 26, 12, al);
    }
    // nodes: bracts, pods and buds, then the flowers from the bottom up
    for (let k = 0; k < NN; k++) {
      const j = i * NN + k;
      const v = s.NV[j];
      if (v > grow) continue;
      const by = (GY << 8) - ((span * v) >> 8);
      const bx = stemX(s, i, v, sw);
      const sd = s.NSD[j];
      // the bract under every node that still holds a bud
      if (k >= s.SF[i] - 1) blade(buf, bx, by + 128, sd * 200, -160, (800 * sc) >> 8, (150 * sc) >> 8, 0, 18, 30, 14, al);
      const st = s.NST[j];
      if (st === POD || st === FALLING || st === WILTING) {
        const age = s.NC - s.NON[j];
        const br = age > 3 ? 256 : age * 85;
        blade(buf, bx + ((s.NOX[j] * 64) >> 8), by, (s.NOX[j] * 40) >> 8, -253, (1100 * sc) >> 8, (150 * sc) >> 8, 2,
          30 + ((br * 12) >> 8), 46 - ((br * 10) >> 8), 20, al);
      }
      if (st === BUD || (st === OPENING && s.NQ[j] < 100)) {
        // buds: the ripe ones long, those above them shorter toward the tip
        const dk = k - s.SF[i];
        let L;
        if (dk < 0) L = 0;
        else if (dk < s.SR[i]) L = 1800;
        else L = 1500 - (dk - s.SR[i]) * 260;
        if (L < 420) L = 420;
        L = (L * sc) >> 8;
        let wm = (230 * sc) >> 8;
        const q = st === OPENING ? ((s.NQ[j] * 256) / OPN) | 0 : 0;
        wm = (wm * (256 + SWL[q])) >> 8;
        const ux = (s.NOX[j] * 70) >> 8, uy = -246, ox = bx + ((s.NOX[j] * 120) >> 8);
        const fade = st === OPENING ? (q < 64 ? 256 : 256 - (q - 64) * 7) : 256;
        if (fade > 0) {
          // green, the sepal tips red
          blade(buf, ox, by - 64, ux, uy, L, wm, 1, 52, 60, 22, (fade * al) >> 8, (L * 5) >> 3, 64, 40, 24);
          // the lemon seam as the bud swells
          const sm = st === OPENING ? SEAM[q] : (dk >= 0 && dk < s.SR[i] ? ((D * 40) >> 8) : 0);
          if (sm > 0) blade(buf, ox + ((ux * L) >> 10), by - 64 + ((uy * L) >> 10), ux, uy, (L * 5) >> 3, 80, 3, 240, 220, 110, (((sm * fade) >> 8) * al) >> 8);
        }
      }
    }
    for (let k = 0; k < NN; k++) if (s.NDZ[i * NN + k] >= 0) flower(s, buf, i, k, sc, al, sw, span, D);
  }
  // the grass along the horizon, in front of the stalks' feet
  for (let x = 0; x < W; x++) {
    const h = 2 + (hash(x * 13 + 5) % 7) + (hash(x * 7 + 1) % 3);
    const lean = (hash(x * 3 + 9) & 3) - 1;
    for (let d = 0; d < h; d++) {
      const y = GY + 1 - d;
      const xx = x + ((lean * d) >> 2);
      if (xx < 0 || xx >= W) continue;
      const o = (y * W + xx) * 3;
      buf[o] = (buf[o] * 40) >> 8; buf[o + 1] = (buf[o + 1] * 48) >> 8; buf[o + 2] = (buf[o + 2] * 52) >> 8;
    }
  }
  for (let y = GY + 2; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    buf[o] = 3; buf[o + 1] = 4; buf[o + 2] = 6;
  }
  // hawk moths: a dark body under a haze of wings
  for (let m = 0; m < NM; m++) {
    if (!s.MST[m]) continue;
    const mx = s.MX[m], my = s.MY[m];
    const dir = s.MVX[m] >= 0 ? 1 : -1;
    const hov = s.MST[m] === 2;
    const wa = 150 + ((SIN[(s.MW[m] * 4) & 1023] * 40) >> 14);
    // the wings: a soft ellipse 9 LEDs across and under 3 high
    for (let y = (my >> 8) - 3; y <= (my >> 8) + 2; y++) {
      if (y < 0 || y >= H) continue;
      const dy = (y << 8) + 128 - (my - 200);
      for (let x = (mx >> 8) - 5; x <= (mx >> 8) + 5; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x << 8) + 128 - mx;
        // 5166 and 425 are 4.5 and 1.3 LEDs (1150 and 330 in Q8) squared and taken down 8 bits
        const e = ((((dx * dx) >> 8) * 256) / 5166 | 0) + ((((dy * dy) >> 8) * 256) / 425 | 0);
        if (e >= 256) continue;
        const c = (((256 - e) * wa) >> 8);
        const o = (y * W + x) * 3;
        buf[o] += ((92 - buf[o]) * c) >> 8;
        buf[o + 1] += ((82 - buf[o + 1]) * c) >> 8;
        buf[o + 2] += ((70 - buf[o + 2]) * c) >> 8;
      }
    }
    blade(buf, mx - dir * 400, my + (hov ? 200 : 0), dir * 236, hov ? -100 : -40, 900, 170, 2, 64, 52, 42, 256);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    display.setPixel(x, y, buf[o], buf[o + 1], buf[o + 2]);
  }
}
