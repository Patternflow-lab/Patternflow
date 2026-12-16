// ===== Patternflow pattern =====
// Title:   Stratified Heap
// Family:  selfstrata
// Idea:    Fine pale sand and coarse coloured sand poured together into a narrow upright cell sort themselves into stripes, because each avalanche down the heap stops at the foot and its stopping point climbs back up the slope as a small step that lays a pale layer under a coloured one, and whenever the cell is full a gate in the floor drains its top so the old stripes sag into a funnel under the new ones, a new colour of sand every time.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: spontaneous stratification of granular mixtures (Hernán Makse, Shlomo Havlin, Peter King, H. Eugene Stanley, Nature 1997), where grains of two sizes and roughnesses poured into a Hele-Shaw cell lay alternating layers by a kink that climbs the slope; the kinematic model of funnel flow (Nedderman and Tüzün, 1979); original, pattern round 559
// Round:   559
// ===============================
// @matrix 64x128
// @knobs Grit=-1..1, Spouts=1..5, Gap=-1..1, Gate=-1..1
//
// Knob 1: Grit. Which grains are rougher. At the opening the coarse grains are rougher, so each avalanche sorts itself into a pale layer under a coloured one and the heap is all stripes; toward -1 the fine grains are rougher and stop near the spout while the coarse ones roll to the foot, so stripes give way to a pale core and coloured flanks; toward 1 both are alike and nothing sorts, so the heap is a speckled salt and pepper.
// Knob 2: Spouts. How many spouts pour into the cell, one to five, each wandering slowly along the top. One builds a single slope; two, at the opening, build two heaps whose stripes meet in a valley; five build a row of small peaks with V-shaped stripes between them.
// Knob 3: Gap. How wide the cell is, and so how thick an avalanche lays its pair of layers: hairline pairs at -1, three LEDs a layer at the opening, five at 1.
// Knob 4: Gate. How the floor drains. At -1 a narrow slot opens for twenty seconds at a time, every forty, and digs a deep, narrow funnel into a cell that stays nearly full; at the opening a wider slot opens about every half minute and drains the top quarter of the cell into a broad V; at 1 the gate stays open, so the heap never fills and the stripes laid on top keep sinking into the funnel as they are laid.
//
// The picture. A narrow upright cell between two glass plates, dark behind, lit from the front. Spouts at the top pour a mixed stream of fine pale quartz and coarse coloured sand. The heap under each spout grows by avalanches: a sheet of grains slides down one flank to the foot, then a small step climbs back up the slope and leaves behind a pale layer and a coloured one, so the flanks are ruled with stripes parallel to the slope, chevrons under a peak and V's in a valley.
//
// The record. When the heap is nearly up to the spouts, a gate opens in the floor and the sand above it runs out: the grains over the slot fall fastest and those at the sides barely move, so every old stripe bends down into a funnel and the corners stand still. The gate closes, the next bag of coloured sand is poured, and the new stripes drape over the bent old ones, so the cell keeps a record of the last few bags, each a V inside the one before. A bag is never the colour of the one before it: brick, slate, olive, ochre, teal.
//
// Time. The cell runs 60 ticks a second. Under each spout an avalanche runs down in under a second, its step climbs back in one to two, and after a short pause the next one takes the other flank, so a flank takes a new pair every four to six seconds. A spout now and then runs dry for six to twenty seconds while another pours. At the opening the gate opens about every half minute and drains for about ten seconds, never more than twenty. The first update pours and drains a whole bag at once, then runs forty seconds, so the panel opens on stripes over a bent record of the bags before.
//
// The device twin, stratified-heap.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 2400; // ticks run before the first frame, after the first bag
const NS = 112; // segments a column can hold
const NID = 4096; // layer ids kept, a ring
const NB = 5; // bags
const NSP = 5; // spouts at most
const HMAX = 32512; // the highest a heap may reach, Q8 LEDs (127)
const SLQ = 160; // the slope of repose, Q8 (0.625)
const VF = 154; // how far an avalanche's front runs in a tick, Q8 LEDs
const FT = 384; // the flowing sheet's depth, Q8 LEDs

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const idiv = (a, b) => (a / b) | 0;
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
const hash = (a) => {
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d);
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b);
  return (a ^ (a >>> 16)) >>> 0;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1025);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
SIN[1024] = SIN[0];
const sin16 = (a) => {
  const i = (a >> 6) & 1023, f = a & 63;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 6);
};
// a bell, (1 - (z/64)^2)^8 for z = 0..63, Q8: z/16 is the distance in widths
const GT = new Int32Array(64);
for (let z = 0; z < 64; z++) {
  const t = 4096 - z * z;
  let g = 4096;
  for (let i = 0; i < 8; i++) g = (g * t) >> 12;
  GT[z] = g >> 4;
}
// the pale fine sand, and the coarse sand of each bag
const PALE = [232, 216, 180];
const BAG = [
  [140, 70, 58], // brick
  [86, 98, 120], // slate
  [110, 130, 70], // olive
  [190, 132, 64], // ochre
  [44, 100, 104], // teal
];

function newState() {
  return {
    init: 0, acc: 0, T: 0,
    CT: new Uint16Array(W * NS), CI: new Uint16Array(W * NS), CN: new Int32Array(W),
    LS: new Uint8Array(NID), LB: new Uint8Array(NID), LM: new Uint8Array(NID), nid: 0,
    PA: new Uint32Array(NSP), PB: new Uint32Array(NSP), FA: new Int32Array(NSP), FB: new Int32Array(NSP),
    SX: new Int32Array(NSP), SD: new Int32Array(NSP),
    SJ: new Int32Array(NSP), SO: new Int32Array(NSP), SN: new Int32Array(NSP), SY0: new Int32Array(NSP), SY1: new Int32Array(NSP),
    nsp: 2, bag: 0, avn: 0, fp: 0,
    // each spout's avalanche: 0 none, 1 the sheet runs down, 2 the step climbs back, 3 a pause
    AV: new Int32Array(NSP), AD: new Int32Array(NSP), AX: new Int32Array(NSP), AFT: new Int32Array(NSP),
    AF: new Int32Array(NSP), AK: new Int32Array(NSP), AN: new Int32Array(NSP), AIA: new Int32Array(NSP), AIB: new Int32Array(NSP),
    ATV: new Int32Array(NSP), ASG: new Int32Array(NSP), AVK: new Int32Array(NSP), AT: new Int32Array(NSP),
    dr: 0, dx0: 32, dt: 0, dc: 0, dopen: 0, dh: 0, hv: 0,
    VA: new Int32Array(128), INV: new Int32Array(128), gk: -9999,
    k1: 0, k3: 0, k4: 15,
  };
}

const top = (s, x) => (s.CN[x] ? s.CT[x * NS + s.CN[x] - 1] : 0);

function push(s, x, h, id) {
  const b = x * NS;
  if (s.CN[x] >= NS) {
    // full: the lowest layer gives way to the one above it
    for (let j = 1; j < NS; j++) { s.CT[b + j - 1] = s.CT[b + j]; s.CI[b + j - 1] = s.CI[b + j]; }
    s.CN[x] = NS - 1;
  }
  s.CT[b + s.CN[x]] = h;
  s.CI[b + s.CN[x]] = id;
  s.CN[x]++;
}

function newId(s, sp) {
  const id = s.nid;
  s.nid = (s.nid + 1) & 65535;
  const r = id & (NID - 1);
  s.LS[r] = sp;
  s.LB[r] = s.bag;
  s.LM[r] = s.k1 > 255 ? 255 : s.k1 > 0 ? s.k1 : 0; // a byte: 1 would wrap to 0
  return id;
}

// where the spouts stand: spread along the top, each set off its share's middle by up to a third
// of the share for as long as one bag lasts, and wandering in nearly a third of it
function spouts(s) {
  const n = s.nsp;
  for (let j = 0; j < n; j++) {
    const c = idiv((2 * j + 1) * 32 * 256, n) + idiv(64 * s.SJ[j], n);
    const amp = idiv(64 * 77, n); // Q8 LEDs
    const w = 3 * sin16((s.PA[j] >>> 16) & 65535) + 2 * sin16((s.PB[j] >>> 16) & 65535);
    let x = c + idiv(amp * w, 5 * 16384);
    x = x < 512 ? 512 : x > 15872 ? 15872 : x;
    s.SX[j] = x;
  }
}

// the drain: how fast a layer's top at height h sinks at a distance from the slot, by a bell that
// widens with height, and slower where it is wide
function gateTables(s) {
  const q = s.k4;
  const s0 = 384 + (((q + 256) * 896) >> 9); // the slot's half width, Q8 LEDs, 1.5 to 5
  const v0 = 26 + (((q + 256) * 77) >> 9); // the sink at the slot, Q8 LEDs a tick
  for (let h = 0; h < 128; h++) {
    const sg = s0 + h * 77;
    s.VA[h] = (v0 * isqrt(idiv(s0 * 65536, sg))) >> 8;
    s.INV[h] = idiv(1048576, sg);
  }
  s.gk = q;
}

function drain(s) {
  const x0 = s.dx0;
  for (let x = 0; x < W; x++) {
    const b = x * NS, n = s.CN[x];
    const dx = x < x0 ? x0 - x : x - x0;
    let prev = 0, w = 0;
    for (let j = 0; j < n; j++) {
      const h = s.CT[b + j];
      const hl = h >> 8;
      const z = (dx * s.INV[hl]) >> 8;
      let nh = z >= 64 ? h : h - ((s.VA[hl] * GT[z]) >> 8);
      if (nh < prev) nh = prev;
      if (nh > prev) {
        s.CT[b + w] = nh;
        s.CI[b + w] = s.CI[b + j];
        w++;
        prev = nh;
      }
    }
    s.CN[x] = w;
  }
}

// lay an avalanche's pair at one column: the new surface is the slope through the apex, half a pair up,
// and the deposit splits into the pale layer below and the coloured one above
function deposit(s, j, x) {
  const px = s.AX[j], atv = s.ATV[j];
  const dx = x < px ? px - x : x - px;
  const ap = top(s, px);
  let lb = ap + (atv >> 1) - SLQ * dx;
  if (lb > HMAX) lb = HMAX;
  const S = top(s, x);
  if (lb <= S + 8) return;
  const span = s.AFT[j] > px ? s.AFT[j] - px : px - s.AFT[j];
  const u = span ? idiv(dx * 256, span) : 0;
  let fa = 112 + ((s.ASG[j] * (128 - u)) >> 8);
  fa = fa < 0 ? 0 : fa > 256 ? 256 : fa;
  // an avalanche carries only so much: a hollow fills over several
  if (lb - S > atv + (atv >> 1)) lb = S + atv + (atv >> 1);
  const d = lb - S;
  const la = S + ((d * fa) >> 8);
  if (la > S + 8) push(s, x, la, s.AIA[j]);
  if (lb > (la > S + 8 ? la : S) + 8) push(s, x, lb, s.AIB[j]);
}

// start an avalanche under spout j, down the flank it did not take last time
function start(s, j) {
  let dir = s.SD[j];
  s.SD[j] = -dir;
  const px = s.SX[j] >> 8;
  if (px + dir < 0 || px + dir >= W) dir = -dir;
  const atv = s.k3 <= 0 ? 1792 + ((s.k3 * 1024) >> 8) : 1792 + ((s.k3 * 1280) >> 8);
  s.AD[j] = dir;
  s.AX[j] = px;
  s.ASG[j] = s.k1 < 0 ? -s.k1 : 0;
  s.ATV[j] = atv;
  const ap = top(s, px);
  let foot = px;
  for (let x = px + dir; x >= 0 && x < W; x += dir) {
    const dx = x < px ? px - x : x - px;
    if (ap + (atv >> 1) - SLQ * dx <= top(s, x) + 8) break;
    foot = x;
  }
  s.AFT[j] = foot;
  s.AIA[j] = newId(s, 0);
  s.AIB[j] = newId(s, 1);
  s.AF[j] = px << 8;
  s.AN[j] = foot;
  s.AVK[j] = 64 + rndi(48);
  s.AV[j] = 1;
  s.avn++;
  if (s.avn >= 80) { s.avn = 0; newBag(s); }
}

// one tick of spout j's avalanche
function avalanche(s, j) {
  const a = s.AV[j];
  if (a === 0) {
    if (s.SO[j]) start(s, j);
  } else if (a === 1) {
    const dir = s.AD[j], ft = s.AFT[j] << 8;
    s.AF[j] += dir * VF;
    if ((dir > 0 && s.AF[j] >= ft) || (dir < 0 && s.AF[j] <= ft)) {
      s.AF[j] = ft;
      s.AK[j] = ft;
      s.AV[j] = 2;
    }
  } else if (a === 2) {
    const dir = s.AD[j];
    s.AK[j] -= dir * s.AVK[j];
    for (;;) {
      const nx = s.AN[j];
      const reached = dir > 0 ? (nx << 8) >= s.AK[j] : (nx << 8) <= s.AK[j];
      if (!reached) break;
      deposit(s, j, nx);
      if (nx === s.AX[j]) { s.AV[j] = 3; s.AT[j] = 10 + rndi(24); break; }
      s.AN[j] = nx - dir;
    }
  } else {
    if (--s.AT[j] <= 0) s.AV[j] = 0;
  }
}

function newBag(s) {
  s.bag = (s.bag + 1 + rndi(NB - 1)) % NB;
  for (let j = 0; j < NSP; j++) s.SJ[j] = rndi(180) - 90;
}

function maxTop(s) {
  let m = 0;
  for (let x = 0; x < W; x++) { const t = top(s, x); if (t > m) m = t; }
  return m;
}

function tick(s) {
  s.T = (s.T + 1) >>> 0;
  for (let j = 0; j < NSP; j++) { s.PA[j] = (s.PA[j] + s.FA[j]) >>> 0; s.PB[j] = (s.PB[j] + s.FB[j]) >>> 0; }
  spouts(s);
  // a spout now and then runs dry for a while, as long as another still pours
  let on = 0;
  for (let j = 0; j < s.nsp; j++) on += s.SO[j];
  if (on === 0) { s.SO[0] = 1; s.SY0[0] = 0; s.SY1[0] = 0; }
  for (let j = 0; j < s.nsp; j++) {
    if (--s.SN[j] <= 0) {
      if (s.SO[j]) {
        let others = 0;
        for (let k = 0; k < s.nsp; k++) if (k !== j && s.SO[k]) others++;
        if (others > 0) { s.SO[j] = 0; s.SN[j] = 360 + rndi(900); }
        else s.SN[j] = 600 + rndi(1800);
      } else {
        s.SO[j] = 1;
        s.SN[j] = 1200 + rndi(2400);
        s.SY0[j] = 0;
        s.SY1[j] = 0;
      }
    }
    // the stream's head falls from the spout, and its tail follows when the spout stops
    if (s.SO[j]) { s.SY1[j] += 384; if (s.SY1[j] > 32768) s.SY1[j] = 32768; }
    else { s.SY0[j] += 384; if (s.SY0[j] > 32768) s.SY0[j] = 32768; }
  }
  s.fp = (s.fp + VF) | 0;
  // the gate
  const q = s.k4;
  const hon = (q > 0 ? 29696 - ((q * 9216) >> 8) : 29696 - ((q * 1024) >> 8)) - s.hv;
  const hoff = hon - (q > 0 ? 7168 - ((q * 6656) >> 8) : 7168 - ((q * 8192) >> 8)) - s.dh;
  // and stays shut a while before it opens again: long at -1, not at all at 1
  const cmin = q < 0 ? 300 + ((-q * 900) >> 8) : ((256 - q) * 300) >> 8;
  const mh = maxTop(s);
  if (!s.dr && mh >= hon && s.dc >= cmin) {
    s.dr = 1;
    if (s.dc > 300 || s.dopen === 0) s.dx0 = 10 + rndi(44);
    s.dh = q > 0 ? (rndi(36 * 256) * (256 - q)) >> 8 : rndi(36 * 256);
    s.dopen = 1;
    s.dt = 0;
  } else if (s.dr && (top(s, s.dx0) <= hoff || s.dt >= 1200)) {
    // shut when the sand over the slot is down, or after twenty seconds at most
    s.dr = 0;
    if (s.dt > 60) { newBag(s); s.avn = 0; }
    // the next fill stops at a height of its own
    s.hv = q > 0 ? (rndi(20 * 256) * (256 - q)) >> 8 : rndi(20 * 256);
    s.dc = 0;
  }
  if (s.dr) { s.dt++; drain(s); } else s.dc++;
  // the avalanches, one under each spout
  for (let j = 0; j < s.nsp; j++) avalanche(s, j);
}

// the first bag, poured and drained at once
function first(s) {
  for (let j = 0; j < NSP; j++) {
    s.PA[j] = rnd32() >>> 0;
    s.PB[j] = rnd32() >>> 0;
    s.FA[j] = 800000 + rndi(600000);
    s.FB[j] = 1600000 + rndi(1000000);
    s.SD[j] = (rnd32() & 1) ? 1 : -1;
    s.SO[j] = 1;
    s.SN[j] = 600 + rndi(2400);
    s.SY0[j] = 0;
    s.SY1[j] = 32768;
  }
  s.bag = rndi(NB);
  for (let j = 0; j < NSP; j++) s.SJ[j] = rndi(180) - 90;
  spouts(s);
  const goal = 22528 + rndi(4096);
  for (let i = 0; i < 400 && maxTop(s) < goal; i++) {
    const j = i % s.nsp;
    start(s, j);
    for (let x = s.AFT[j]; ; x -= s.AD[j]) { deposit(s, j, x); if (x === s.AX[j]) break; }
    s.AV[j] = 0;
  }
  s.dx0 = 14 + rndi(36);
  for (let t = 0; t < 420; t++) drain(s);
  s.dc = 0;
  s.dopen = 1;
  newBag(s);
  s.avn = 0;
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
  const k2 = cl(kv[1], 256, 1280);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const n = (k2 + 128) >> 8;
  if (n !== s.nsp) {
    for (let j = n; j < NSP; j++) s.AV[j] = 0;
    s.nsp = n;
  }
  if (s.k4 !== s.gk) gateTables(s);
  if (!s.init) {
    s.init = 1;
    first(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const CT = s.CT, CI = s.CI;
  const fpos = s.fp;
  const T = s.T;
  for (let x = 0; x < W; x++) {
    const b = x * NS, n = s.CN[x];
    const st = n ? CT[b + n - 1] : 0;
    // the flowing sheet over this column, if an avalanche runs here
    let fl = 0;
    for (let k = 0; k < s.nsp && !fl; k++) {
      const a = s.AV[k];
      if (a !== 1 && a !== 2) continue;
      const e = a === 1 ? s.AF[k] >> 8 : s.AK[k] >> 8, px = s.AX[k];
      if (s.AD[k] > 0 ? x >= px && x <= e : x <= px && x >= e) fl = s.AD[k];
    }
    // the stream from a spout over this column
    let sw = 0, sy0 = 0, sy1 = 0;
    for (let j = 0; j < s.nsp; j++) {
      if (s.SY0[j] >= s.SY1[j]) continue;
      const c = s.SX[j] >> 8;
      let k = 0;
      if (x === c) k = 2;
      else if (x === c + 1 && (s.SX[j] & 255) >= 128) k = 1;
      else if (x === c - 1 && (s.SX[j] & 255) < 128) k = 1;
      if (k > sw) { sw = k; sy0 = s.SY0[j]; sy1 = s.SY1[j]; }
    }
    let j = 0;
    for (let y = H - 1; y >= 0; y--) {
      const hc = ((H - 1 - y) << 8) + 128;
      while (j < n && CT[b + j] <= hc) j++;
      let r = 5, g = 6, bl = 9;
      if (j < n) {
        const id = CI[b + j], ri = id & (NID - 1);
        const depth = (CT[b + j] - hc) >> 8;
        const hv = hash(Math.imul(id, 0x9e3779b1) ^ Math.imul(x + 1, 0x85ebca77) ^ Math.imul(depth + 1, 0xc2b2ae3d));
        let sp = s.LS[ri];
        if (((hv >>> 8) & 511) < s.LM[ri]) sp ^= 1;
        let lum = 196 + (hv & 63);
        if (j === n - 1 && depth === 0) lum += 34;
        let cr, cg, cb;
        if (sp === 0) {
          cr = PALE[0]; cg = PALE[1]; cb = PALE[2];
          if (((hv >>> 20) & 255) < 5) lum += 70;
        } else {
          const c = BAG[s.LB[ri]];
          cr = c[0]; cg = c[1]; cb = c[2];
        }
        r = (cr * lum) >> 8; g = (cg * lum) >> 8; bl = (cb * lum) >> 8;
      } else if (fl && hc < st + FT) {
        // grains sliding down the flank
        const hv = hash(Math.imul(((x << 8) - fl * fpos) >> 8, 0x85ebca77) ^ Math.imul(y + 7, 0xc2b2ae3d));
        const lum = 150 + (hv & 127);
        if ((hv >>> 12) & 1) { r = (PALE[0] * lum) >> 8; g = (PALE[1] * lum) >> 8; bl = (PALE[2] * lum) >> 8; }
        else { const c = BAG[s.bag]; r = (c[0] * lum) >> 8; g = (c[1] * lum) >> 8; bl = (c[2] * lum) >> 8; }
      } else if (sw && (y << 8) >= sy0 && (y << 8) < sy1) {
        // the falling stream
        const hv = hash(Math.imul(x + 3, 0x85ebca77) ^ Math.imul(y - ((T * 3) >> 1), 0xc2b2ae3d));
        const on = sw === 2 ? (hv & 3) !== 0 : (hv & 3) === 0;
        if (on) {
          const lum = 120 + ((hv >>> 4) & 127);
          if ((hv >>> 12) & 1) { r = (PALE[0] * lum) >> 8; g = (PALE[1] * lum) >> 8; bl = (PALE[2] * lum) >> 8; }
          else { const c = BAG[s.bag]; r = (c[0] * lum) >> 8; g = (c[1] * lum) >> 8; bl = (c[2] * lum) >> 8; }
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
