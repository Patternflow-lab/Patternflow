// ===== Patternflow pattern =====
// Title:   Over and Under
// Family:  maypole
// Idea:    Dancers holding ribbons from the top of a pole go round it in two rings that pass through each other, every dancer going outside the next one met and inside the one after, so the ribbons plait themselves down the pole as a woven sleeve whose pattern is the dance itself, and when the dancers turn and dance the other way the sleeve comes undone row by row.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the plaited maypole (ribbon dances round a pole, England, from the 1830s); original, pattern round 604
// Round:   604
// ===============================
// @matrix 64x128
// @knobs Figure=-1..1, Dancers=0..4, Ring=-1..1, Breeze=-1..1
//
// Knob 1: Figure. The dance, and so the weave. At -1 the barber's pole: everyone goes the same way and the ribbons wind on as plain stripes; at -0.5 the spider's web: half the dancers stand and the other half weave round them, so the ribbons wind over still uprights like a basket; at the opening the plait, the two rings passing through each other one dancer at a time; at 0.5 the double plait, over two and under two, and at 1 over three and under three, the sleeve in long chevrons.
// Knob 2: Dancers. Four dancers at 0, eight at the opening, then twelve and sixteen at 4, each with a ribbon of their own colour. More dancers make a finer weave. A new dancer takes up a ribbon where the ring stands; one who leaves lets theirs go.
// Knob 3: Ring. How far from the pole the dancers dance. Close in at -1, the ribbons hang slack and fall almost straight down the pole in a narrow sheaf; at 1 they dance wide and the ribbons spread in a broad tent across the panel.
// Knob 4: Breeze. At -1 still air under a clear sky, and the ribbons stretch straight; at the opening a breeze that bows them and runs ripples down them, with clouds going by; at 1 a gusty wind under low cloud that throws them out in a bow and runs quick waves down them.
//
// The dance. The ribbons are tied under a garland at the top of a green pole. Every dancer holds one
// and goes round at a walk, a turn in 24 seconds, the dancers taking turns between two rings that go
// opposite ways. Each time the rings meet, every dancer of one ring passes outside the dancer met and
// every dancer of the other ring inside, and at the next meeting the other way about. Where the
// ribbons reach the pole they wind on, so the line where the ribbons leave the pole walks down it as
// the dancers go, and below that line the ribbons hang free to the dancers' hands. Each row of the
// sleeve is laid down from where the dancers are at that moment, the ribbon of whoever is outside on
// top, so the sleeve is a record of the dance. When the sleeve is long enough the dancers turn about
// and dance it off again, the line climbing back to the garland. Then they stand a moment, a few of
// them change places with a neighbour, and they start again, the other way round this time or not.
// Now and then a dancer passes on the wrong side, and the sleeve keeps the slip as a ribbon that
// floats over two crossings. The breeze gusts every several seconds and swings round slowly. Behind,
// an evening sky warms and cools, the glow on the horizon comes and goes, and the clouds drift by,
// thinning and thickening, each on a slow cycle of its own.
//
// The device twin, over-and-under.h, draws the same frames: every number is an integer, the sine is
// a table built from Bhaskara's rational approximation, the angle of each pole column is found by
// search in that table, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 2400; // forty seconds of dancing before the first frame
const CX = 32; // the pole's axis
const PR = 8; // the pole's radius, LEDs
const GY = 108; // where the pole stands
const TOP = 12; // the first row the ribbons wind onto, under the garland
const HZ = 90; // the horizon
const HANDH = 11 << 8; // the dancers' hands above the ground, Q8 LEDs
const NA = 64; // azimuth steps round the pole in the sleeve
const NS = 10; // segments of a free ribbon
const LIFT = 24; // a ribbon is held a little off the pole where it leaves it, in depth units of a sixteenth of an LED
const OMEGA = 11651; // a turn in 24 s, Q24 turns a tick
const K_WIND = [40, 26, 18]; // rows the sleeve grows for each turn of the ring, by the figure: a spiral winds on quickest
const LOWMIN = 64, LOWSPAN = 26; // how far down a sleeve goes
const K_RING = [12 << 8, 24 << 8, 34 << 8]; // the ring's radius, Q8 LEDs
const RIN = (PR + 4) << 8; // the ring draws in towards this as the ribbons shorten
const SLACK = 128; // how much a ribbon droops for each LED the ring comes in, Q8
const K_BOW = [0, 5 << 8, 11 << 8]; // how far the breeze bows a ribbon at its middle, Q8 LEDs
const K_SAG = [1600, 700, 300]; // and how far a ribbon droops there, Q8 LEDs
const K_FLAP = [40, 400, 1500]; // ripples, Q8 LEDs
const K_CLOUD = [168, 100, 76]; // where the cloud noise starts to show: a still evening is clear, a windy one overcast
const K_DRIFT = [1, 4, 12]; // how fast the clouds go by, Q8 columns a tick; a higher layer goes at five eighths of that
const K_FLV = [500, 820, 1300]; // how fast the ripples run, Q16 turns a tick
const LIGHT = 1851; // the evening light's swing from blue hour to a rose dusk and back, Q24 turns a tick: 151 s
const GLOW = 2475; // and the afterglow's at the horizon, 113 s
const WEATHER = 2883, WCUT = 18; // and the clouds', 97 s, and how far it moves where the cloud starts
const COUNT = [4, 6, 8, 12, 16];
const REL = 24 << 24; // 24 turns, Q24

// the ribbons: the warm ones go to one ring, the cool ones to the other
const COL = [
  [236, 30, 46], [255, 192, 30], [255, 110, 20], [255, 120, 170],
  [200, 24, 100], [255, 224, 140], [236, 70, 20], [255, 160, 90],
  [30, 90, 255], [240, 242, 236], [20, 200, 210], [140, 60, 240],
  [40, 190, 80], [170, 214, 255], [60, 50, 200], [120, 220, 170],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

// a hash for the textures
function hash(i) {
  let h = Math.imul(i + 7919, 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  return h;
}

// the pole's columns: which way round each looks, how lit, how near, and how far its rows drop
const PA = new Int32Array(2 * PR), PSH = new Int32Array(2 * PR), PZ = new Int32Array(2 * PR), PO = new Int32Array(2 * PR);
for (let c = 0; c < 2 * PR; c++) {
  // the column's centre across the pole, Q14 of the radius: (2c + 1 - 2PR) / (2PR)
  const want = (2 * c + 1 - 2 * PR) * 16384; // and the angle whose sine times 2PR is that
  let best = -16384, bd = 1 << 30;
  for (let a = -16384; a <= 16384; a += 4) {
    const d = sinQ(a) * 2 * PR - want;
    const ad = d < 0 ? -d : d;
    if (ad < bd) {
      bd = ad;
      best = a;
    }
  }
  PA[c] = best;
  const lit = cosQ(best + 7900); // the light comes from the left, a little in front
  PSH[c] = 96 + (((lit > 0 ? lit : 0) * 160) >> 14);
  PZ[c] = (PR * 256 * cosQ(best)) >> 14;
  PO[c] = (PR * 256 - PZ[c] + 256) >> 9; // a ring round the pole seen from above
}
// a ribbon's bow, 4 s (1 - s) in Q8 at each joint
const BOW = new Int32Array(NS + 1);
for (let i = 0; i <= NS; i++) BOW[i] = Math.floor((1024 * i * (NS - i)) / (NS * NS));
// the sky by row, at two warmths, and the grass
const SKY = new Int32Array(HZ * 6);
const GLW = new Int32Array(HZ); // how much of the afterglow each row holds
for (let y = 0; y < HZ; y++) {
  let r, g, b, r2, g2, b2;
  if (y < 56) {
    const t = (y * 256) / 56 | 0;
    r = 2 + ((12 * t) >> 8);
    g = 4 + ((24 * t) >> 8);
    b = 18 + ((40 * t) >> 8);
    r2 = 8 + ((30 * t) >> 8);
    g2 = 3 + ((14 * t) >> 8);
    b2 = 16 + ((34 * t) >> 8);
  } else {
    const t = ((y - 56) * 256) / (HZ - 56) | 0, tt = (t * t) >> 8;
    r = 14 + ((130 * tt) >> 8);
    g = 28 + ((44 * tt) >> 8);
    b = 58 - ((20 * tt) >> 8);
    r2 = 30 + ((186 * tt) >> 8);
    g2 = 16 + ((44 * tt) >> 8);
    b2 = 50 - ((30 * tt) >> 8);
  }
  SKY.set([r, g, b, r2, g2, b2], y * 6);
  GLW[y] = y < 56 ? 0 : (((y - 56) * 256) / (HZ - 56) | 0);
}
// clouds: value noise, CW wide so they can drift round without coming back inside four minutes,
// densest in a band of the upper sky
const CW = 256;
const CT = new Uint8Array(CW * HZ);
const BAND = new Int32Array(HZ);
const YB = new Int32Array(HZ); // the row the higher layer is read from: the noise upside down, so that it has no seam
{
  const lat = (cx, cy, sx, sy) => hash(((cy & (sy - 1)) * 977 + (cx & (sx - 1)) * 131 + sx) | 0) & 255;
  const oct = (x, y, cw, ch) => {
    const sx = CW / cw, sy = 64;
    const gx = Math.floor(x / cw), gy = Math.floor(y / ch);
    const fx = Math.floor(((x - gx * cw) * 256) / cw), fy = Math.floor(((y - gy * ch) * 256) / ch);
    const a = lat(gx, gy, sx, sy), b = lat(gx + 1, gy, sx, sy), c = lat(gx, gy + 1, sx, sy), d = lat(gx + 1, gy + 1, sx, sy);
    const ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
    return ab + (((cd - ab) * fy) >> 8);
  };
  // the clouds lie in a band between rows 8 and 74, thin at its edges
  for (let y = 0; y < HZ; y++) BAND[y] = y < 8 ? 0 : y > 74 ? 0 : y < 22 ? ((y - 8) * 1024) / 14 | 0 : y > 58 ? ((74 - y) * 1024) / 16 | 0 : 1024;
  for (let y = 0; y < HZ; y++) YB[y] = (HZ - 1 - y) * CW;
  for (let y = 0; y < HZ; y++)
    for (let x = 0; x < CW; x++) {
      const n = (oct(x, y, 32, 12) * 2 + oct(x + 7, y + 3, 16, 6) + oct(x + 3, y + 1, 8, 3)) >> 2;
      CT[y * CW + x] = n;
    }
}
// the far hedge and the grass
const HEDGE = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const a = hash(x >> 2) & 7, b = hash((x >> 2) + 1) & 7;
  HEDGE[x] = 2 + ((a * (4 - (x & 3)) + b * (x & 3)) >> 2);
}
const GT = new Uint8Array(W * (H - HZ));
for (let i = 0; i < W * (H - HZ); i++) GT[i] = hash(i + 4001) & 15;

function newState() {
  return {
    init: 0, rs: 1, acc: 0,
    fv: 0, nk: 2, rv: 0, bv: 0, n: 8, m: 4,
    thA: 0, rel: 0, vA: 0, vB: 0, run: 1, dirA: 1,
    off: new Int32Array(16), flip: new Int32Array(16), slipT: 0,
    wrap: TOP << 16, baked: TOP, low: 80, phase: 0, rest: 0,
    ord: new Int32Array(16), swA: -1, swB: -1, swT: 0, swaps: 0,
    gust: 0, gT: 0, psi: 0, dpsi: 0, flp: 0, tw: 0, cs: 0, cs2: 0, wc: 0, wp: 0, warm: 128, lp: 0, gp: 0, step: 0,
    tex: new Uint8Array(H * NA),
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
// the colour of dancer k's ribbon: ring A takes the warm eight, ring B the cool eight
const colOf = (s, k) => ((k & 1) << 3) | s.ord[((k & 1) << 3) | (k >> 1)];

// ring B's turn, from ring A's and how far the two have gone through each other, Q24 turns
const thB = (s) => (s.thA - s.rel) & 0xffffff;
// where a dancer stands in their ring: A at whole steps, B half a step on, Q16 turns
const place = (s, k) =>
  (k & 1) === 0 ? (s.thA >> 8) + Math.floor(((k >> 1) * 65536) / s.m) : (thB(s) >> 8) + Math.floor(((2 * (k >> 1) + 1) * 32768) / s.m);
// where dancer k is: angle round the pole, Q16 turns
function angleOf(s, k) {
  let a = place(s, k);
  if (s.swT > 0 && (k === s.swA || k === s.swB)) {
    // two neighbours changing places, one passing outside the other
    const o = k === s.swA ? s.swB : s.swA;
    const b = place(s, o);
    const d = ((b - a + 32768) & 65535) - 32768;
    const e = SMOOTH[s.swT];
    a += (d * e) >> 8;
  }
  return a & 65535;
}
// 0 to 256 along a change of places, eased
const SWN = 150;
const SMOOTH = new Int32Array(SWN + 1);
for (let i = 0; i <= SWN; i++) {
  const t = Math.floor((i * 256) / SWN);
  SMOOTH[SWN - i] = (t * t * (768 - 2 * t)) >> 16;
}

// a row of the sleeve, laid from where the dancers are now. Where an A ribbon and a B ribbon
// both lie, the one on top is the one whose dancer went outside when those two met: the meeting
// nearest now that belongs to that pair, A outside at even meetings (or even runs of meetings)
function bake(s, y) {
  const m = s.m, hw = Math.floor(23593 / m);
  const ta = s.thA >> 8, tb = thB(s) >> 8;
  const U = (s.rel >> 8) * m, n0 = U >> 16;
  const row = y * NA;
  for (let a = 0; a < NA; a++) {
    const phi = a * 1024 + 512;
    // the nearest A ribbon and the nearest B ribbon
    const dA = (phi - ta) & 65535, i = ((dA * m + 32768) >>> 16) % m;
    let eA = ((dA - Math.floor((i * 65536) / m) + 32768) & 65535) - 32768;
    eA = eA < 0 ? -eA : eA;
    const dB = (phi - tb) & 65535, j = ((dB * m) >>> 16) % m;
    let eB = ((dB - Math.floor(((2 * j + 1) * 32768) / m) + 32768) & 65535) - 32768;
    eB = eB < 0 ? -eB : eB;
    let best = -1, bd = 0;
    if (eA < hw && eB < hw) {
      let d = (((j - i - n0) % m) + m) % m;
      if (2 * d > m) d -= m;
      const nc = (((n0 + d) % 24) + 24) % 24;
      let top = (Math.floor(nc / s.run) & 1) === 0;
      if (s.flip[2 * i] > 0) top = !top;
      if (s.flip[2 * j + 1] > 0) top = !top;
      best = top ? 2 * i : 2 * j + 1;
      bd = top ? eA : eB;
    } else if (eA < hw) {
      best = 2 * i;
      bd = eA;
    } else if (eB < hw) {
      best = 2 * j + 1;
      bd = eB;
    }
    if (best < 0) {
      s.tex[row + a] = 0;
      continue;
    }
    // the ribbon's colour, how far across it this is, and a shadow where it comes out from under the row above
    const id = colOf(s, best) + 1;
    const up = y > TOP ? s.tex[row - NA + a] & 31 : id;
    s.tex[row + a] = id | (((bd * 4) / hw | 0) << 5) | (up !== id ? 128 : 0);
  }
}

function startDance(s) {
  s.phase = 0;
  s.dirA = rndi(s, 2) ? 1 : -1;
  s.low = LOWMIN + rndi(s, LOWSPAN);
}

function tick(s) {
  const m = s.m;
  // where the rings are going
  let tA = 0, tB = 0, run = 1;
  const fv = s.fv;
  const bWay = fv <= 0 ? -256 - 2 * fv : -256; // B's speed as a share of A's, Q8
  if (fv > 0) run = 1 + ((fv * 3 - 1) >> 8);
  s.run = run;
  if (s.phase === 0) {
    tA = s.dirA * OMEGA;
    tB = (s.dirA * OMEGA * bWay) >> 8;
  } else if (s.phase === 1) {
    tA = -s.dirA * OMEGA;
    tB = -((s.dirA * OMEGA * bWay) >> 8);
  }
  s.vA += (tA - s.vA) >> 6;
  s.vB += (tB - s.vB) >> 6;
  s.thA = (s.thA + s.vA) & 0xffffff;
  // the meetings: how far the rings have gone through each other, kept over 24 turns so that
  // the count of meetings is whole for every ring size and every run
  const rel = s.vA - s.vB;
  s.rel += rel;
  if (s.rel < 0) s.rel += REL;
  else if (s.rel >= REL) s.rel -= REL;
  const ar = rel < 0 ? -rel : rel;
  let amp = Math.floor((ar * 256) / OMEGA);
  if (amp > 256) amp = 256;
  // who goes outside: ring A at even meetings, or even runs of meetings, ring B at the others
  const X = (s.rel >> 8) * m - run * 32768 + run * 131072;
  const tOff = (cosQ(Math.floor(X / (2 * run))) * amp) >> 14;
  for (let k = 0; k < s.n; k++) {
    let t = (k & 1) === 0 ? tOff : -tOff;
    if (s.flip[k] > 0) {
      t = -t;
      s.flip[k]--;
    }
    s.off[k] += (t - s.off[k]) >> 4;
  }
  // now and then someone passes on the wrong side
  if (s.phase === 0 && --s.slipT <= 0) {
    s.flip[rndi(s, s.n)] = 150;
    s.slipT = 1800 + rndi(s, 3600);
  }
  // the ribbons wind on and off as ring A goes round
  s.wrap += (s.vA * s.dirA * at3(K_WIND, s.fv)) >> 8;
  if (s.wrap < TOP << 16) s.wrap = TOP << 16;
  if (s.wrap > 100 << 16) s.wrap = 100 << 16;
  const wr = s.wrap >> 16;
  while (s.baked < wr) bake(s, s.baked++);
  while (s.baked > wr) {
    s.baked--;
    s.tex.fill(0, s.baked * NA, s.baked * NA + NA);
  }
  // a wide ring takes up more of each ribbon, so the sleeve stops higher
  if (s.phase === 0 && wr >= s.low - ((at3(K_RING, s.rv) - RIN) >> 9)) s.phase = 1;
  else if (s.phase === 1 && wr <= TOP) {
    s.phase = 2;
    s.rest = 360 + rndi(s, 240);
    s.swaps = 1 + rndi(s, 3);
  } else if (s.phase === 2) {
    if (s.swT > 0) {
      if (--s.swT === 0) {
        const ia = ((s.swA & 1) << 3) | (s.swA >> 1), ib = ((s.swB & 1) << 3) | (s.swB >> 1);
        const c = s.ord[ia];
        s.ord[ia] = s.ord[ib];
        s.ord[ib] = c;
        s.swA = s.swB = -1;
      }
    } else if (s.swaps > 0 && s.rest < 420) {
      s.swaps--;
      s.swA = rndi(s, s.n);
      s.swB = (s.swA + 2) % s.n;
      s.swT = SWN;
    }
    if (--s.rest <= 0 && s.swT === 0) startDance(s);
  }
  // the breeze
  if (--s.gT <= 0) {
    s.gust = 140 + rndi(s, 116);
    s.gT = 240 + rndi(s, 600);
  }
  s.gust -= (s.gust + 63) >> 7;
  if (rndi(s, 400) === 0) s.dpsi = rndi(s, 9) - 4;
  s.psi += s.dpsi;
  if (s.psi > 9000) s.psi = 9000;
  if (s.psi < -9000) s.psi = -9000;
  s.flp = (s.flp + at3(K_FLV, s.bv) + ((s.gust * 3) >> 2)) & 65535;
  s.tw = (s.tw + 311) & 65535;
  const dr = at3(K_DRIFT, s.bv);
  s.cs = (s.cs + dr + (s.gust >> 5)) & (CW * 256 - 1);
  s.cs2 = (s.cs2 + ((dr * 5) >> 3) + 1) & (CW * 256 - 1);
  // the weather: the evening clears and clouds over again, slowly
  s.wp = (s.wp + WEATHER) & 0xffffff;
  s.wc = (sinQ(s.wp >> 8) * WCUT) >> 14;
  // the light goes from blue hour to a rose dusk and back every 151 seconds, out of step with the dance,
  // and the afterglow at the horizon brightens and fades on a beat of its own
  s.gp = (s.gp + GLOW) & 0xffffff;
  s.lp = (s.lp + LIGHT) & 0xffffff;
  s.warm = 128 + ((sinQ(s.lp >> 8) * 116) >> 14);
  s.step = (s.step + 1600) & 65535;
}

function count(s, nk) {
  s.nk = nk;
  s.n = COUNT[nk];
  s.m = s.n >> 1;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.fv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  s.rv = cl(kv[2], -256, 256);
  s.bv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let i = 0; i < 16; i++) s.ord[i] = i & 7;
    for (let g = 0; g < 16; g += 8)
      for (let i = 7; i > 0; i--) {
        const j = rndi(s, i + 1);
        const c = s.ord[g + i];
        s.ord[g + i] = s.ord[g + j];
        s.ord[g + j] = c;
      }
    count(s, nk);
    s.thA = rnd(s) & 0xffffff;
    s.rel = rnd(s) & 0xffffff;
    s.psi = rndi(s, 8000) - 4000;
    s.gT = 60 + rndi(s, 300);
    s.slipT = 600 + rndi(s, 2400);
    s.cs = rndi(s, CW) << 8;
    s.cs2 = rndi(s, CW) << 8;
    s.wp = rnd(s) & 0xffffff;
    s.gp = rnd(s) & 0xffffff;
    s.lp = rnd(s) & 0xffffff;
    startDance(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (nk !== s.nk) count(s, nk);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

const EMPTY = -32768;
// a ribbon on the sleeve is rounded a little: bright down its middle, darker to its edges
const ACROSS = [256, 240, 190, 80];
const ZB = new Int16Array(W * H);
const FB = new Uint8Array(W * H * 3);
const AL = new Uint8Array(W * H); // how much of an LED a ribbon's edge covers, 0 for all of it
const ROW = new Int32Array(H * 3);

function put(x, y, z, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = y * W + x;
  if (z <= ZB[p]) return;
  ZB[p] = z;
  AL[p] = 0;
  const q = p * 3;
  FB[q] = r;
  FB[q + 1] = g;
  FB[q + 2] = b;
}
// the edge of a ribbon, covering a of the LED in 256ths: over whatever is already there it is mixed
// in now, over nothing it waits for the sky
function edge(x, y, z, r, g, b, a) {
  if (a >= 256) {
    put(x, y, z, r, g, b);
    return;
  }
  if (a <= 0 || x < 0 || x >= W || y < 0 || y >= H) return;
  const p = y * W + x;
  if (z <= ZB[p]) return;
  const q = p * 3;
  if (ZB[p] === EMPTY) {
    AL[p] = a;
    FB[q] = r;
    FB[q + 1] = g;
    FB[q + 2] = b;
  } else {
    FB[q] += ((r - FB[q]) * a) >> 8;
    FB[q + 1] += ((g - FB[q + 1]) * a) >> 8;
    FB[q + 2] += ((b - FB[q + 2]) * a) >> 8;
  }
  ZB[p] = z;
}
// a ribbon three LEDs across, lit side, middle and shadow side, laid at c (Q8) along a row or a
// column: the LEDs it half covers take their share
function across(c, w, horiz, z, r1, g1, b1, r0, g0, b0, r2, g2, b2) {
  const L = c - 384, l = L >> 8, f = L & 255, e = 256 - f;
  const ra = (r1 * f + r0 * e) >> 8, ga = (g1 * f + g0 * e) >> 8, ba = (b1 * f + b0 * e) >> 8;
  const rb = (r0 * f + r2 * e) >> 8, gb = (g0 * f + g2 * e) >> 8, bb = (b0 * f + b2 * e) >> 8;
  if (horiz) {
    edge(l, w, z, r1, g1, b1, e);
    put(l + 1, w, z, ra, ga, ba);
    put(l + 2, w, z, rb, gb, bb);
    edge(l + 3, w, z, r2, g2, b2, f);
  } else {
    edge(w, l, z, r1, g1, b1, e);
    put(w, l + 1, z, ra, ga, ba);
    put(w, l + 2, z, rb, gb, bb);
    edge(w, l + 3, z, r2, g2, b2, f);
  }
}

// one ribbon from where it leaves the pole to the dancer's hand
const RX = new Int32Array(NS + 1), RY = new Int32Array(NS + 1), RZ = new Int32Array(NS + 1);
function ribbon(s, k, a, r, hy, wx, wz, flap, sag) {
  const sa = sinQ(a), ca = cosQ(a);
  const wy = s.wrap >> 8; // Q8 rows
  const x0 = (PR * 256 * sa) >> 14, z0 = (PR * 256 * ca) >> 14;
  const y0 = wy + ((z0 - PR * 256) >> 1);
  const x1 = (r * sa) >> 14, z1 = (r * ca) >> 14;
  const y1 = (GY << 8) - hy + (z1 >> 1);
  const col = COL[colOf(s, k)];
  const back = ca < 0 ? 200 : 256;
  for (let i = 0; i <= NS; i++) {
    const b = BOW[i];
    const f = (sinQ(s.flp + i * 5200 + k * 9973) * flap) >> 14;
    const dx = ((wx * b) >> 8) + ((f * b) >> 8);
    const dz = (wz * b) >> 8;
    const lx = x0 + (((x1 - x0) * i) / NS | 0);
    const lz = z0 + (((z1 - z0) * i) / NS | 0);
    RX[i] = (CX << 8) + lx + dx;
    RZ[i] = lz + dz;
    RY[i] = y0 + (((y1 - y0) * i) / NS | 0) + ((sag * b) >> 8) + ((RZ[i] - lz) >> 1) + ((f * b) >> 10);
  }
  for (let i = 0; i < NS; i++) {
    const ax = RX[i], ay = RY[i], az = RZ[i];
    const dx = RX[i + 1] - ax, dy = RY[i + 1] - ay, dz = RZ[i + 1] - az;
    const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
    if (ady === 0 && adx === 0) continue;
    const steep = ady >= adx;
    // the satin catches the light where the ribbon turns
    const gl = sinQ(s.tw + i * 6100 + k * 23117);
    const sh = (((150 + (((gl > 0 ? gl : 0) * 106) >> 14)) * back) >> 8);
    const r0 = (col[0] * sh) >> 8, g0 = (col[1] * sh) >> 8, b0 = (col[2] * sh) >> 8;
    const r1 = (r0 * 196) >> 8, g1 = (g0 * 196) >> 8, b1 = (b0 * 196) >> 8;
    const r2 = (r0 * 140) >> 8, g2 = (g0 * 140) >> 8, b2 = (b0 * 140) >> 8;
    // one LED for each row the piece crosses (or each column, when it runs flatter than 45
    // degrees), read at the row's middle, so that as the ribbon moves its edges move one way
    if (steep) {
      const lo = dy < 0 ? ay + dy : ay;
      const y0 = (lo + 127) >> 8, y1 = ((lo + ady + 127) >> 8) - 1;
      const kx = ((dx * 256) / dy) | 0, kz = ((dz * 256) / dy) | 0;
      for (let py = y0; py <= y1; py++) {
        const t = py * 256 + 128 - ay;
        const zz = ((az + ((t * kz) >> 8)) >> 4) + LIFT;
        across(ax + ((t * kx) >> 8), py, true, zz, r1, g1, b1, r0, g0, b0, r2, g2, b2);
      }
    } else {
      const lo = dx < 0 ? ax + dx : ax;
      const x0 = (lo + 127) >> 8, x1 = ((lo + adx + 127) >> 8) - 1;
      const ky = ((dy * 256) / dx) | 0, kz = ((dz * 256) / dx) | 0;
      for (let px = x0; px <= x1; px++) {
        const t = px * 256 + 128 - ax;
        const zz = ((az + ((t * kz) >> 8)) >> 4) + LIFT;
        across(ay + ((t * ky) >> 8), px, false, zz, r1, g1, b1, r0, g0, b0, r2, g2, b2);
      }
    }
  }
}

// a dancer from the top of the head down: the first and last column of each row, and what is there
// (0 hair, 1 face, 2 blouse, 3 sash, 4 skirt, 5 its hem, 6 stockings, drawn at the two columns only)
const DR = [
  [-1, 1, 0], [-1, 1, 1], [-1, 1, 1], [0, 0, 1], [-1, 1, 2], [-2, 2, 2], [-2, 2, 2], [-1, 1, 3],
  [-1, 1, 4], [-2, 2, 4], [-2, 2, 4], [-3, 3, 4], [-3, 3, 5], [-1, 1, 6], [-1, 1, 6],
];
const DCOL = [[70, 44, 30], [214, 168, 128], [226, 222, 210], [0, 0, 0], [0, 0, 0], [0, 0, 0], [54, 44, 44]];
const DSH = [0, 0, 0, 230, 160, 110, 0]; // the ribbon's colour, scaled, for the sash, the skirt and the hem
function dancer(fx, fy, z, col, stride) {
  for (let i = 0; i < 15; i++) {
    const y = fy - 16 + i, d = DR[i], kind = d[2];
    let r, g, b;
    if (DSH[kind]) {
      r = (col[0] * DSH[kind]) >> 8;
      g = (col[1] * DSH[kind]) >> 8;
      b = (col[2] * DSH[kind]) >> 8;
    } else {
      r = DCOL[kind][0];
      g = DCOL[kind][1];
      b = DCOL[kind][2];
    }
    if (kind === 6) {
      put(fx + d[0], y, z, r, g, b);
      put(fx + d[1], y, z, r, g, b);
    } else {
      for (let x = d[0]; x <= d[1]; x++) put(fx + x, y, z, r, g, b);
    }
  }
  // the foot on the ground, the other one lifted, left and right in turn
  put(stride ? fx + 1 : fx - 1, fy - 1, z, 54, 44, 44);
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  ZB.fill(EMPTY);
  AL.fill(0);
  // the pole: the sleeve above the line where the ribbons leave it, white paint below
  const wr = s.wrap >> 16;
  for (let c = 0; c < 2 * PR; c++) {
    const x = CX - PR + c, sh = PSH[c], z = PZ[c] >> 4, ai = ((PA[c] & 65535) >> 10) & (NA - 1), po = PO[c];
    const wr0 = (70 * sh) >> 8, wg0 = (96 * sh) >> 8, wb0 = (70 * sh) >> 8;
    for (let y = 4; y < GY; y++) {
      const ty = y + po;
      let r = wr0, g = wg0, b = wb0;
      if (ty >= TOP && ty < wr) {
        const v = s.tex[ty * NA + ai];
        if (v) {
          const cc = COL[(v & 31) - 1], e = ACROSS[(v >> 5) & 3] * (v & 128 ? 110 : 256) >> 8, k = (sh * e) >> 8;
          r = (cc[0] * k) >> 8;
          g = (cc[1] * k) >> 8;
          b = (cc[2] * k) >> 8;
        }
      } else if (ty === wr && ty > TOP) {
        r = (r * 160) >> 8;
        g = (g * 160) >> 8;
        b = (b * 160) >> 8;
      }
      put(x, y, z, r, g, b);
    }
  }
  // the gilt top and the garland
  put(31, 2, 200, 255, 214, 90);
  put(32, 2, 200, 230, 180, 60);
  put(31, 3, 200, 214, 160, 50);
  put(32, 3, 200, 190, 130, 40);
  for (let i = 0; i < 96; i++) {
    const a = i * 683, sa = sinQ(a), ca = cosQ(a);
    const x = CX + ((9 * sa) >> 14) - (sa < 0 ? 1 : 0), z = (9 * 256 * ca) >> 14;
    const y = TOP - 4 + ((z + 256) >> 9);
    const fl = hash(i) % 7 === 0;
    const lt = 160 + ((sa < 0 ? -sa : 0) * 96 >> 14);
    const r = fl ? 255 : (60 * lt) >> 8, g = fl ? 150 : (150 * lt) >> 8, b = fl ? 190 : (60 * lt) >> 8;
    put(x, y, (z >> 4) + 1, r, g, b);
    put(x, y + 1, (z >> 4) + 1, (r * 180) >> 8, (g * 180) >> 8, (b * 180) >> 8);
  }
  // the dancers and their ribbons
  const p = s.wrap > TOP << 16 ? (((s.wrap >> 8) - (TOP << 8)) / 84) | 0 : 0;
  const base = at3(K_RING, s.rv);
  const ring = RIN + (((base - RIN) * (256 - ((p * 80) >> 8))) >> 8);
  const bow = (at3(K_BOW, s.bv) * (256 + (s.gust >> 1))) >> 8;
  const wx = (bow * cosQ(s.psi)) >> 14, wz = (bow * sinQ(s.psi)) >> 14;
  const flap = (at3(K_FLAP, s.bv) * (256 + s.gust)) >> 8;
  // dancers who come in closer than the opening ring have ribbon to spare, and it hangs slack
  const sag = at3(K_SAG, s.bv) + (base < K_RING[1] ? ((K_RING[1] - base) * SLACK) >> 8 : 0);
  for (let k = 0; k < s.n; k++) {
    const a = angleOf(s, k);
    let r = ring + ((s.off[k] * 3) >> 0);
    if (s.swT > 0 && k === s.swA) r += (sinQ((SMOOTH[s.swT] * 128) | 0) * 4 * 256) >> 14;
    const stride = sinQ(s.step + k * 8192) > 0 ? 1 : 0;
    ribbon(s, k, a, r, HANDH, wx, wz, flap, sag);
    const sa = sinQ(a), ca = cosQ(a);
    const fx = CX + (((r * sa) >> 14) + 128 >> 8), fz = (r * ca) >> 14;
    const fy = GY + ((fz >> 1) + 128 >> 8);
    dancer(fx, fy, (fz >> 4) + 2, COL[colOf(s, k)], stride);
  }
  // the sky, the clouds, the far hedge and the grass behind everything
  const wm = s.warm, gv = (sinQ(s.gp >> 8) * 72) >> 14;
  for (let y = 0; y < HZ; y++) {
    const q = y * 6, k = 256 + ((GLW[y] * gv) >> 8);
    for (let c = 0; c < 3; c++) {
      const v = ((SKY[q + c] + (((SKY[q + 3 + c] - SKY[q + c]) * wm) >> 8)) * k) >> 8;
      ROW[y * 3 + c] = v > 255 ? 255 : v;
    }
  }
  const cs = s.cs >> 8, cs2 = s.cs2 >> 8;
  const cut = at3(K_CLOUD, s.bv) + s.wc;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const pi = y * W + x;
      let r, g, b;
      if (ZB[pi] !== EMPTY && AL[pi] === 0) {
        display.setPixel(x, y, FB[pi * 3], FB[pi * 3 + 1], FB[pi * 3 + 2]);
        continue;
      }
      if (y < HZ - HEDGE[x]) {
        r = ROW[y * 3];
        g = ROW[y * 3 + 1];
        b = ROW[y * 3 + 2];
        const nv = (CT[y * CW + ((x + cs) & (CW - 1))] * 5 + CT[YB[y] + ((x + cs2) & (CW - 1))] * 3) >> 3;
        let d = ((nv - cut) * BAND[y]) >> 8;
        if (d > 255) d = 255;
        if (d > 0) {
          // lit from below by the low sun: pink at the bottom of the band, grey-violet above
          const cr = 60 + y, cg = 40 + (y >> 2), cb = 70;
          r += ((cr - r) * d) >> 8;
          g += ((cg - g) * d) >> 8;
          b += ((cb - b) * d) >> 8;
        }
      } else if (y < HZ) {
        r = 6;
        g = 12;
        b = 16;
      } else {
        const t = GT[(y - HZ) * W + x], u = y - HZ;
        r = 5 + (u >> 1) + (t >> 2);
        g = 13 + u + (t >> 1);
        b = 8 + (u >> 2);
      }
      if (ZB[pi] !== EMPTY) {
        // a ribbon's edge over the sky or the grass
        const a = AL[pi], q = pi * 3;
        r += ((FB[q] - r) * a) >> 8;
        g += ((FB[q + 1] - g) * a) >> 8;
        b += ((FB[q + 2] - b) * a) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
