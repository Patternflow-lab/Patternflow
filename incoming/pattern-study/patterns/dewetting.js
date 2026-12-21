// ===== Patternflow pattern =====
// Title:   Dewetting
// Family:  dewet
// Idea:    A film of oil too thin to hold itself together is drawn up a dark glass plate and pulls itself apart as it rises: holes open where dust sits and grow, each pushing the oil it clears into a rim, the rims meet in a net of ridges and the ridges break into rows of drops, every part painted in the interference colour of its own thickness, so fresh film climbs in smooth bands at the bottom while the top is a scatter of coloured beads on black.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 566; the dewetting of thin liquid films (Gunter Reiter, 1992): holes nucleate, grow behind a rim of the liquid they clear, meet in a polygon network of ridges, and the ridges decay into drops by the Rayleigh-Plateau instability
// Round:   566
// ===============================
// @matrix 64x128
// @knobs Film=-1..1, Dust=0..4, Draw=-1..1, Slip=-1..1
//
// Knob 1: Film. How thick the coater lays the oil, from 205 nanometres at -1 through 230 at the opening to 420 at 1. Thin film is straw and dark violet and tears early, near the coater, into a net of thin gold ridges; the opening's film is blue; thick film runs in bands of magenta, gold and green, holds together longer and opens fewer holes, each ringed by the colours of the rim it pushes up.
// Knob 2: Dust. How much dust sits on the plate, from none to a hole for every row and a half. At 0 only the odd large grain opens a hole, and the film tears by itself instead, into a lattice of small cells that ring in colour before they break; at 2 a hole opens every four or five rows; at 4 the holes crowd, stay small and leave a fine net of short ridges.
// Knob 3: Draw. How fast the plate is drawn up, from under two LEDs a second at -1 through four at the opening to nine at 1. Drawn slowly, the film breaks just above the coater and most of the plate is drops on black; drawn fast, fresh film fills the plate and its holes have only begun to open as they leave at the top.
// Knob 4: Slip. How freely the oil slides on the glass. At -1 it clings: holes open slowly and push up tall wide rims with broad fringes of colour. Turned up, holes race open, their rims thin and low, and past a tenth of the way their edges finger into jagged teeth and the ridges they leave are straight thin bars.
//
// The picture. A tall plate of dark glass rises out of a bath of oil. At the bottom the bath's meniscus is a bright lip, and above it fresh film climbs in smooth soft bands of one interference colour. Holes open in it, black, each with a bright rim of the oil it has cleared; the rims grow until they meet in a polygon net of ridges, every ridge coloured by its own thickness, and higher up the ridges thin and break into rows of beads, each bead the colour of its height, scattered on black.
//
// The motion. The plate climbs four LEDs a second, so everything rises and the film's whole life passes upward: laid at the bottom, torn by its holes within five to twelve seconds, a ridge net by fifteen, drops by thirty. The holes widen visibly as they rise and the net closes as they meet. Every minute or two the drive stalls for six to twelve seconds and the plate stands while its holes keep growing, so a band of the net comes out coarser. Every half minute or so the coater surges and lays a thicker band in a new colour, and now and then a grain of dust opens one hole early that grows wide before its neighbours start.
//
// The device twin, dewetting.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const WARM = 1200; // ticks run before the first frame
const NH = 256; // hole slots, a ring
const NR = 512; // plate rows remembered, a ring
const INF = 0x7fffffff; // no hole reaches this LED
const ND = 320; // drops drawn in a frame at most
// rows the plate is moved back by once it has run far, so its position stays in range; a whole
// number of the noise's 1024-row turns, of the 512-row ring and of 65536 drop cells of 6 rows
const RB = 393216;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
// 256 times two to the power x / 256, for x from -512 to 512
const P2 = [64, 70, 76, 83, 91, 99, 108, 117, 128, 140, 152, 166, 181, 197, 215, 235, 256, 279, 304, 332, 362, 395, 431, 470, 512, 558, 609, 664, 724, 790, 861, 939, 1024];
function pow2(x) {
  let e = x + 512;
  e = e < 0 ? 0 : e > 1024 ? 1024 : e;
  const i = e >> 5, f = e & 31;
  return i >= 32 ? P2[32] : P2[i] + (((P2[i + 1] - P2[i]) * f) >> 5);
}
// sqrt of a radius in sixteenths of an LED, in sixteenths of sqrt(LED)
const SQR = new Int32Array(1024);
for (let r = 0; r < 1024; r++) SQR[r] = isqrt(r * 16);

// The colour light reflected from a film takes from its thickness: eleven wavelengths, each
// reflected as sin squared of pi times the optical path 2 n h over the wavelength, n = 1.45,
// weighed into red, green and blue. Index is the thickness in nanometres.
const WL = [420, 445, 470, 495, 520, 545, 570, 595, 620, 645, 670];
const CR = [8, 4, 0, 0, 0, 20, 60, 95, 100, 70, 35];
const CGr = [0, 2, 20, 60, 100, 100, 80, 45, 15, 2, 0];
const CB = [60, 100, 90, 40, 10, 0, 0, 0, 0, 0, 0];
const COL = new Uint8Array(1024 * 3);
for (let h = 0; h < 1024; h++) {
  let r = 0, g = 0, b = 0;
  for (let k = 0; k < 11; k++) {
    const s = SIN[idiv(14848 * h, 10 * WL[k]) & 1023];
    const rf = (s * s) >> 14; // Q14
    r += rf * CR[k];
    g += rf * CGr[k];
    b += rf * CB[k];
  }
  // each channel's white is its weights' sum; scale so a white film reaches 230
  r = idiv(idiv(r, 392) * 230, 16384);
  g = idiv(idiv(g, 424) * 230, 16384);
  b = idiv(idiv(b, 300) * 230, 16384);
  COL[h * 3] = r > 255 ? 255 : r;
  COL[h * 3 + 1] = g > 255 ? 255 : g;
  COL[h * 3 + 2] = b > 255 ? 255 : b;
}
// the least cover at which each thickness lights the panel: its brightest channel times the cover
// over 256 reaches 10; under 24 nanometres the glass is bare
const LT = new Int32Array(1024);
for (let h = 0; h < 1024; h++) {
  const m = Math.max(COL[h * 3], COL[h * 3 + 1], COL[h * 3 + 2]);
  LT[h] = h < 24 || m === 0 ? 512 : idiv(2559, m) + 1;
}
// a rim seen across it, by distance from the hole's edge in 256ths of the rim width:
// a steep wall up to its crest by q 80, flat to q 256, then an even slope down to the film by q 768,
// gentle enough that its colours step from LED to LED instead of flickering
const RUP = new Int32Array(257);
for (let q = 0; q <= 256; q++) RUP[q] = q >= 80 ? 256 : isqrt(idiv(q * 65536, 80));
const RDN = new Int32Array(513);
for (let z = 0; z <= 512; z++) RDN[z] = z >> 1;
// the thick lip of the meniscus where the plate leaves the oil, by rows above the bottom
const MEN = [300, 210, 140, 85, 45, 18, 5];
// a ridge seen across it, by distance from its middle in 256ths of its half width: flat, then a steep side;
// a drop is the same shape seen by squared distance over squared radius
const RX = new Int32Array(257);
for (let q = 0; q <= 256; q++) { const e = q < 150 ? 0 : q - 150; RX[q] = 256 - idiv(e * e * 256, 106 * 106); }
// the waves the film's own breakup is made of, in plate coordinates (a turn is 1024)
const SKX = [61, -44, 13, -70, 37];
const SKY = [38, 57, -72, -9, -64];
const DTHR = [0, 32, 64, 128, 192];
// half a circle's chord at height t of its radius, in 256ths, never short of it
const CH = new Int32Array(257);
for (let t = 0; t <= 256; t++) CH[t] = isqrt(65536 - t * t) + 1;
// the square root of a share in 256ths, in 256ths
const SQB = new Int32Array(257);
for (let b = 0; b <= 256; b++) SQB[b] = isqrt(b * 256);
const hsh = (a, b) => {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ b;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const CAPB = [304, 304, 224, 160, 112]; // the largest a hole grows, in sixteenths of an LED

function newState() {
  return {
    init: 0, acc: 0, now: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    pl: 0, v: 34, nextRow: H, stall: 256, stT: 0, stOn: 0,
    grT: 0, suT: 0, suOn: 0, suK: 256, suG: 256, hn: 0,
    coatT: new Int32Array(NR), rowK: new Int32Array(NR),
    hx: new Int32Array(NH), hp: new Int32Array(NH), hc: new Int32Array(NH), hd: new Int32Array(NH),
    hg: new Int32Array(NH), hr: new Int32Array(NH), hcf: new Int32Array(NH), alive: new Uint8Array(NH),
    // per hole each frame: centre on the panel, radius, rim width and height, and its box
    cx: new Int32Array(NH), cy: new Int32Array(NH), rr: new Int32Array(NH), ww: new Int32Array(NH), hh: new Int32Array(NH),
    qk: new Int32Array(NH), r2: new Int32Array(NH), lm: new Int32Array(NH), fk: new Int32Array(NH),
    ro: new Int32Array(NH), iro: new Int32Array(NH), x0: new Int32Array(NH), x1: new Int32Array(NH), y0: new Int32Array(NH), y1: new Int32Array(NH), act: new Uint8Array(NH), na: 0,
    dl: new Uint8Array(NH), ndl: 0, DRW: new Uint8Array(H),
    // one row: the nearest two holes at each LED, power distance times 256 plus the hole's slot, and the rims' noise
    R1: new Int32Array(W), R2: new Int32Array(W), RN: new Int32Array(W), rc: new Int32Array(11),
    FR: new Int32Array(W), CVR: new Int32Array(W / 2), SPR: new Int32Array(W / 2 + 1),
    // the ridges met this frame: each pair of holes once, whichever is nearer, in 64 slots
    PK: new Int32Array(64), PQ: new Int32Array(64), PH: new Int32Array(64), sa: 0,
    // the liquid, thickness and cover, kept between frames: a frame works out a share of the rows
    T: new Uint16Array(NPX), L: new Uint16Array(NPX), RF: new Int32Array(H), BT: new Int32Array(H),
    fc: 0, lastNow: 0, drawn: 0, nd: 0,
    DM: new Uint16Array(NPX), DT: new Uint16Array(NPX),
    DX: new Int32Array(ND), DY: new Int32Array(ND), DR: new Int32Array(ND), DH: new Int32Array(ND),
  };
}

function addHole(s, x16, p16, delay, cap, rank) {
  const k = s.hn & (NH - 1);
  s.hn++;
  s.hx[k] = x16;
  s.hp[k] = p16;
  s.hc[k] = s.now;
  s.hd[k] = delay;
  s.hg[k] = 200 + rndi(112);
  s.hr[k] = rank;
  s.hcf[k] = cap;
  s.alive[k] = 1;
}

// lay one row of fresh film at the bottom of the plate
function coat(s) {
  const row = s.nextRow;
  s.coatT[row & (NR - 1)] = s.now;
  s.rowK[row & (NR - 1)] = s.suK;
  for (let t = 0; t < 2; t++) {
    if (rndi(256) < 112) addHole(s, rndi(1024), row * 16 + rndi(16), rndi(256), 200 + rndi(130), rndi(256));
  }
  s.nextRow = row + 1;
}

function tick(s) {
  s.now++;
  // the plate is drawn up; now and then the drive stalls for a few seconds
  if (s.stT > 0) s.stT--;
  else {
    s.stOn ^= 1;
    s.stT = s.stOn ? 180 + rndi(180) : 1800 + rndi(2400);
  }
  if (s.stOn) { if (s.stall > 0) s.stall -= 8; } else if (s.stall < 256) s.stall += 8;
  if (s.stall < 0) s.stall = 0;
  if (s.stall > 256) s.stall = 256;
  s.v = (((34 * pow2((s.k3 * 307) >> 8)) >> 8) * s.stall) >> 8;
  s.pl += s.v;
  // the coater's feed surges now and then, laying a band thicker or thinner
  if (s.suT > 0) s.suT--;
  else {
    s.suOn ^= 1;
    s.suT = s.suOn ? 60 + rndi(120) : 900 + rndi(900);
    if (s.suOn) s.suG = 290 + rndi(3) * 40;
  }
  const tgt = s.suOn ? s.suG : 256;
  if (s.suK > tgt) s.suK -= 2; else if (s.suK < tgt) s.suK += 2;
  while (s.nextRow <= (s.pl >> 8) + H) coat(s);
  // a grain of dust on the plate opens one hole early and lets it grow large
  if (s.grT > 0) s.grT--;
  else {
    s.grT = 750 + rndi(750);
    addHole(s, 96 + rndi(832), s.nextRow * 16 - 8, 0, 460, -1);
  }
  if (s.pl >= 0x40000000) {
    s.pl -= RB * 256;
    s.nextRow -= RB;
    for (let k = 0; k < NH; k++) s.hp[k] -= RB * 16;
  }
  // holes carried off the top are forgotten
  const top = (s.pl >> 4) - 60 * 16;
  for (let k = 0; k < NH; k++) if (s.alive[k] && s.hp[k] < top) s.alive[k] = 0;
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
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    for (let r = 0; r < NR; r++) { s.coatT[r] = -9999; s.rowK[r] = 256; }
    s.stOn = 0;
    s.stT = 1500 + rndi(1500);
    s.grT = 300 + rndi(300);
    s.suT = 300 + rndi(600);
    // the plate starts full: rows already laid above the coater, aged as if drawn up at the opening speed
    for (let y = 0; y < H; y++) {
      s.nextRow = y;
      s.now = -((H - y) * 256 / 34 | 0);
      coat(s);
    }
    s.now = 0;
    s.nextRow = H;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// what the film at panel row y needs, into s.rc: the streaks' phases, how far its breakup has
// gone, its thickness as laid, the breakup waves' phases and the rims' noise phases
function rowCtx(s, y, h0, sp1) {
  const pq = (y << 8) + s.pl;
  const row = pq >> 8;
  const rw = row & 1023, fr = pq & 255;
  const age = s.now - s.coatT[row & (NR - 1)];
  let A = age > sp1 ? idiv((age - sp1) * 256, 360) : 0;
  if (A > 600) A = 600;
  const rc = s.rc;
  rc[0] = (rw * 23 + ((23 * fr) >> 8)) & 1023;
  rc[1] = (rw * 9 + ((9 * fr) >> 8)) & 1023;
  rc[2] = A;
  rc[3] = (h0 * s.rowK[row & (NR - 1)]) >> 8;
  for (let j = 0; j < 5; j++) rc[4 + j] = SKY[j] * rw + ((SKY[j] * fr) >> 8) + j * 211;
  rc[9] = (rw * 95 + ((95 * fr) >> 8)) & 1023;
  rc[10] = (rw * 160 + ((160 * fr) >> 8)) & 1023;
}

// the film's breakup waves at an even x, Q8, about -256..256
function spinAt(x, rc) {
  let n = 0;
  for (let j = 0; j < 5; j++) n += SIN[(SKX[j] * x + rc[4 + j]) & 1023];
  return (n * 51) >> 14;
}

// the film as laid at x: the coater's band, two slow streaks and, on old film, its own breakup;
// all of them so broad that they are worked out at even x, the odd x between them halfway
function filmAt(x, rc) {
  const xe = x & ~1;
  const cv = (SIN[(xe * 7 + rc[0]) & 1023] * 20 + SIN[(xe * 19 - rc[1] + 200) & 1023] * 12) >> 14;
  let f = (rc[3] * (256 + cv)) >> 8;
  const A = rc[2];
  if (A > 0) {
    const n = x === xe ? spinAt(x, rc) : (spinAt(x - 1, rc) + spinAt(x + 1, rc)) >> 1;
    f = (f * (256 + ((A * n) >> 8))) >> 8;
    if (f < 0) f = 0;
  }
  return f;
}

// fingering noise for the rims' edges, -64..64
const noiseAt = (x, rc) => (SIN[(x * 170 + rc[9]) & 1023] + SIN[(rc[10] - x * 120 + 300) & 1023]) >> 9;

// the liquid at an LED from its nearest two holes and the film: thickness times 512 plus cover.
// h is the thickness, which sets the colour; l is how much of the LED the liquid covers,
// so a wall too steep to show its colours goes dark instead
function liquid(s, e1, e2, f) {
  if (e1 === INF) return f * 512 + 256;
  const a = e1 & 255, p1 = e1 >> 8;
  let h, l = 256;
  if (p1 >= 0) {
    // outside the nearest hole: the film rises over its rim, and over the next one's
    const q = Math.floor((p1 * s.qk[a]) / 16777216);
    if (q < 256) { h = f + s.hh[a]; l = RUP[q]; }
    else h = f + ((s.hh[a] * RDN[q > 768 ? 0 : 768 - q]) >> 8);
    if (e2 !== INF) {
      const q2 = Math.floor(((e2 >> 8) * s.qk[e2 & 255]) / 16777216);
      if (q2 < 256) l = (l * RUP[q2]) >> 8;
      else if (q2 < 768) h += (s.hh[e2 & 255] * RDN[768 - q2]) >> 8;
    }
  } else if (e2 !== INF && e2 < 0) {
    // inside two holes: the ridge they left where they met, its width over the distance between them
    const b = e2 & 255;
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const pk = lo * 256 + hi, slot = (lo * 31 + hi) & 63;
    if (s.PK[slot] !== pk) {
      s.PK[slot] = pk;
      const dcx = s.cx[b] - s.cx[a], dcy = s.cy[b] - s.cy[a];
      const d12 = isqrt(dcx * dcx + dcy * dcy) + 1;
      const wr = ((s.ww[a] + s.ww[b]) * 120) >> 8;
      s.PQ[slot] = Math.floor(4294967296 / (2 * d12 * (wr + 1)));
      s.PH[slot] = s.hh[a] + s.hh[b];
    }
    const qq = Math.floor((((e2 >> 8) - p1) * s.PQ[slot]) / 16777216);
    h = ((s.PH[slot] + f) * 180) >> 8;
    l = qq < 256 ? RX[qq] : 0;
  } else return 0;
  return h * 512 + l;
}

// the liquid at one LED of a drained row, where only the drops need it: its thickness times its cover
function pointAt(s, x, y, h0, sp1) {
  rowCtx(s, y, h0, sp1);
  const rc = s.rc, nz = s.sa > 0 ? noiseAt(x, rc) : 0;
  let e1 = INF, e2 = INF;
  for (let j = 0; j < s.ndl; j++) {
    const k = s.dl[j];
    if (y < s.y0[k] || y > s.y1[k] || x < s.x0[k] || x > s.x1[k]) continue;
    const dx = x * 16 + 8 - s.cx[k], dy = y * 16 + 8 - s.cy[k];
    const p = dx * dx + dy * dy - s.r2[k];
    if (p > s.lm[k]) continue;
    const key = (p + ((s.fk[k] * nz) >> 6)) * 256 + k;
    if (key < e1) { e2 = e1; e1 = key; } else if (key < e2) e2 = key;
  }
  const v = liquid(s, e1, e2, filmAt(x, rc));
  let h = (v >> 9) + (H - 1 - y < 7 ? MEN[H - 1 - y] : 0);
  if (h > 1023) h = 1023;
  return (h * (v & 511)) >> 8;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const now = s.now, pl = s.pl, k1 = s.k1, k4 = s.k4;
  // Film: thickness in nanometres, and how soon and how fast holes open and how wide their rims are
  const h0 = k1 < 0 ? 230 + ((k1 * 25) >> 8) : 230 + ((k1 * 190) >> 8);
  const fs = pow2((k1 * 180) >> 8); // later and slower as the film thickens
  const db = (150 * fs) >> 8, ds = (210 * fs) >> 8;
  const slip = k4;
  const gq = idiv(164 * pow2((slip * 150) >> 8), fs); // growth, sixteenths of an LED per tick, Q8
  const dk = (s.k2 + 128) >> 8;
  const dthr = DTHR[dk], capb = CAPB[dk];
  const wk = 120 + ((k1 * 30) >> 8) - ((slip * 50) >> 8);
  const sa = slip > 26 ? ((slip - 26) * 150) >> 8 : 0; // fingering, once the oil slips freely
  const hk = 256 - ((slip * 90) >> 8); // rims stand taller the less the oil slips
  const plq = pl >> 4;
  const hmax = (h0 * 230) >> 8;
  // each open hole: its centre on the panel, radius, rim width and rim height, and the box its rim reaches
  let na = 0;
  for (let k = 0; k < NH; k++) {
    if (!s.alive[k] || (s.hr[k] >= 0 && s.hr[k] >= dthr)) continue;
    const tn = s.hc[k] + db + ((s.hd[k] * ds) >> 8);
    if (now <= tn) continue;
    let r = (((now - tn) * gq) >> 8) * s.hg[k] >> 8;
    const cap = (capb * s.hcf[k]) >> 8;
    if (r > cap) r = cap;
    if (r < 4) continue;
    const cx = s.hx[k], cy = s.hp[k] - plq;
    const sq = SQR[r > 1023 ? 1023 : r];
    const w = 14 + ((sq * wk) >> 8);
    const hr = (((h0 * (64 + ((sq * 80) >> 6))) >> 8) * hk) >> 8;
    // the rim falls to the film by three rim widths past the edge, q 768: p = 3 (2r + w) w
    const lim = 3 * (2 * r + w) * w;
    const ro = isqrt(lim + r * r) + 1;
    let y0 = (cy - ro) >> 4, y1 = (cy + ro) >> 4, x0 = (cx - ro) >> 4, x1 = (cx + ro) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (y0 > y1) continue;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    s.cx[k] = cx; s.cy[k] = cy; s.rr[k] = r; s.ww[k] = w; s.hh[k] = hr > hmax ? hmax : hr;
    // 2^32 over (2r + w) w, so the distance past the edge in 256ths of the rim width is a multiply
    s.qk[k] = Math.floor(4294967296 / ((2 * r + w) * w));
    s.r2[k] = r * r;
    s.lm[k] = lim;
    s.fk[k] = (r * r * sa) >> 8;
    s.ro[k] = ro;
    s.iro[k] = idiv(65536, ro);
    s.x0[k] = x0; s.x1[k] = x1; s.y0[k] = y0; s.y1[k] = y1;
    s.act[na++] = k;
  }
  s.na = na;
  s.sa = sa;
  s.PK.fill(-1);
  // how far each row has drained into drops
  const sp0 = s.k2 < 128 ? 240 : 660; // when the film starts to break up by itself, in ticks of age
  const sp1 = (sp0 * fs) >> 8;
  const bt0 = (600 * fs) >> 8, bt1 = 240;
  const BT = s.BT, T = s.T, L = s.L, RF = s.RF, act = s.act;
  for (let y = 0; y < H; y++) {
    const age = now - s.coatT[((y << 8) + pl) >> 8 & (NR - 1)];
    let bt = age > bt0 ? idiv((age - bt0) * 256, bt1) : 0;
    BT[y] = bt > 256 ? 256 : bt;
  }
  // the holes that reach the drained rows at the top, all that a drop there can meet
  let yd = 0;
  while (yd < H && BT[yd] >= 256) yd++;
  s.ndl = 0;
  for (let j = 0; j < na; j++) if (s.y0[act[j]] < yd) s.dl[s.ndl++] = act[j];
  // the liquid, a row in four each frame, in three or two as the plate runs faster, so that no row
  // lags the plate by half an LED; all of it after a jump, and any row left older than its turn
  const nph = s.v > 48 ? 2 : s.v > 40 ? 3 : 4;
  s.fc++;
  const fc = s.fc;
  const full = !s.drawn || now - s.lastNow > 4;
  s.drawn = 1;
  s.lastNow = now;
  const R1 = s.R1, R2 = s.R2, RN = s.RN, rc = s.rc, FR = s.FR, CVR = s.CVR, SPR = s.SPR;
  for (let y = 0; y < H; y++) {
    if (BT[y] >= 256) continue;
    if (!full && (y + fc) % nph !== 0 && fc - RF[y] < nph) continue;
    RF[y] = fc;
    rowCtx(s, y, h0, sp1);
    R1.fill(INF);
    R2.fill(INF);
    if (sa > 0) for (let x = 0; x < W; x++) RN[x] = noiseAt(x, rc);
    // the film along the row, as filmAt gives it, its broad parts once for each even x
    const A = rc[2];
    for (let j = 0; j < W / 2; j++) {
      const xe = j * 2;
      CVR[j] = (SIN[(xe * 7 + rc[0]) & 1023] * 20 + SIN[(xe * 19 - rc[1] + 200) & 1023] * 12) >> 14;
    }
    if (A > 0) for (let j = 0; j <= W / 2; j++) SPR[j] = spinAt(j * 2, rc);
    for (let x = 0; x < W; x++) {
      let f = (rc[3] * (256 + CVR[x >> 1])) >> 8;
      if (A > 0) {
        const n = x & 1 ? (SPR[x >> 1] + SPR[(x >> 1) + 1]) >> 1 : SPR[x >> 1];
        f = (f * (256 + ((A * n) >> 8))) >> 8;
        if (f < 0) f = 0;
      }
      FR[x] = f;
    }
    const yc = y * 16 + 8;
    for (let j = 0; j < na; j++) {
      const k = act[j];
      if (y < s.y0[k] || y > s.y1[k]) continue;
      const cx = s.cx[k], dy = yc - s.cy[k];
      const dyr = dy * dy - s.r2[k], lim = s.lm[k], fk = s.fk[k];
      // only the circle's chord across this row, a little wide
      let t = ((dy < 0 ? -dy : dy) * s.iro[k]) >> 8;
      if (t > 256) t = 256;
      const half = ((s.ro[k] * CH[t]) >> 8) + 16;
      let x0 = (cx - 8 - half) >> 4, x1 = (cx - 8 + half) >> 4;
      if (x0 < s.x0[k]) x0 = s.x0[k];
      if (x1 > s.x1[k]) x1 = s.x1[k];
      // the power distance steps from LED to LED: (dx + 16)^2 is dx^2 + 32 dx + 256
      let dx = x0 * 16 + 8 - cx;
      let p = dx * dx + dyr, st = 32 * dx + 256;
      for (let x = x0; x <= x1; x++) {
        const kp = (fk === 0 ? p : p + ((fk * RN[x]) >> 6)) * 256 + k;
        const key = p > lim ? INF : kp;
        p += st;
        st += 512;
        const b1 = R1[x];
        if (key < b1) { R1[x] = key; R2[x] = b1; }
        else if (key < R2[x]) R2[x] = key;
      }
    }
    const men = H - 1 - y < 7 ? MEN[H - 1 - y] : 0;
    for (let x = 0, i = y * W; x < W; x++, i++) {
      const v = liquid(s, R1[x], R2[x], FR[x]);
      const h = (v >> 9) + men;
      T[i] = h > 1023 ? 1023 : h;
      L[i] = v & 511;
    }
  }
  // last frame's drops leave the drop layer, which is clear outside them
  const DM = s.DM, DT = s.DT;
  for (let d = 0; d < s.nd; d++) {
    const cx = s.DX[d], cy = s.DY[d], rd = s.DR[d];
    let y0 = (cy - rd) >> 4, y1 = (cy + rd) >> 4, x0 = (cx - rd) >> 4, x1 = (cx + rd) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) DM[y * W + x] = 0;
  }
  // the drops: on old film every 6 x 6 LED cell of the plate gathers what liquid lies at the
  // thicker of two points in it into one round drop, and the film around it drains away
  let nd = 0;
  const DX = s.DX, DY = s.DY, DR = s.DR, DH = s.DH;
  const c0 = idiv(plq - 96, 96), c1 = idiv(plq + H * 16, 96);
  for (let cr = c0 > 0 ? c0 : 0; cr <= c1; cr++) {
    for (let cc = 0; cc < 11 && nd < ND; cc++) {
      const hv = hsh(cc, cr & 65535);
      let best = -1, bx = 0, by = 0;
      for (let j = 0; j < 2; j++) {
        const sh = j * 16;
        const x16 = cc * 96 + ((((hv >>> sh) & 255) * 96) >> 8);
        const y16 = cr * 96 + ((((hv >>> (sh + 8)) & 255) * 96) >> 8) - plq;
        const x = x16 >> 4, y = y16 >> 4;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const t = BT[y] >= 256 ? pointAt(s, x, y, h0, sp1) : (T[y * W + x] * L[y * W + x]) >> 8;
        if (t > best) { best = t; bx = x16; by = y16; }
      }
      if (best < 140) continue;
      const bt = BT[by >> 4];
      if (bt === 0) continue;
      const rd = ((16 + ((best * 5) >> 6)) * SQB[bt]) >> 8; // sixteenths of an LED
      if (rd < 12) continue;
      const dh = 210 + ((best * 3) >> 2) + ((hv >>> 24) & 127) - 64;
      DX[nd] = bx; DY[nd] = by; DR[nd] = rd; DH[nd] = dh > 1023 ? 1023 : dh;
      nd++;
    }
  }
  s.nd = nd;
  const DRW = s.DRW;
  DRW.fill(0);
  for (let d = 0; d < nd; d++) {
    const cx = DX[d], cy = DY[d], rd = DR[d], hd = DH[d];
    const r2 = rd * rd, inv = idiv(16777216, r2); // 2^24 over r^2, so d^2 / r^2 in 256ths is a multiply
    let y0 = (cy - rd) >> 4, y1 = (cy + rd) >> 4, x0 = (cx - rd) >> 4, x1 = (cx + rd) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 16 + 8 - cy;
      DRW[y] = 1;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const t = RX[(d2 * inv) >> 16];
        const i = y * W + x;
        if (t > DM[i]) { DM[i] = t; DT[i] = hd; }
      }
    }
  }
  // the film drains from old rows, and a drop stands where it covers more than the film left
  for (let y = 0; y < H; y++) {
    const m = 256 - BT[y];
    if (m === 0) {
      // drained: only the drops
      for (let x = 0, i = y * W; x < W; x++, i++) if (DM[i] !== 0) put(display, x, y, DT[i], DM[i]);
      continue;
    }
    if (m === 256 && !DRW[y]) {
      // fresh film and no drop: the liquid as it is
      for (let x = 0, i = y * W; x < W; x++, i++) put(display, x, y, T[i], L[i]);
      continue;
    }
    for (let x = 0, i = y * W; x < W; x++, i++) {
      const l = (L[i] * m) >> 8, dm = DM[i];
      const dp = dm > l;
      put(display, x, y, dp ? DT[i] : T[i], dp ? dm : l);
    }
  }
}

// an LED of liquid h thick covering l of it; bare glass, and liquid too dim to light, stay dark
function put(display, x, y, h, l) {
  if (l < LT[h]) return;
  const c = h * 3;
  display.setPixel(x, y, (COL[c] * l) >> 8, (COL[c + 1] * l) >> 8, (COL[c + 2] * l) >> 8);
}
