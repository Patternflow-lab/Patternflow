// ===== Patternflow pattern =====
// Title:   Smocked Silk
// Family:  smocking
// Idea:    A length of two-colour shot silk is gathered by threads stitched through it in rows, so wherever a thread is drawn up the flat cloth stands up in a honeycomb of cells, two pleats drawn together into a bundle at every stitch, the slopes across the pleats showing the warp colour and the slopes along them the weft, and then the thread is let out and the silk lies smooth again.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 567; honeycomb and lattice smocking, where rows of stitches join neighbouring pleats of gathered cloth, and the changeant sheen of shot silk woven from a warp and a weft of different colours
// Round:   567
// ===============================
// @matrix 64x128
// @knobs Stagger=-1..1, Tucks=0..4, Cinch=-1..1, Hang=-1..1
//
// Knob 1: Stagger. How each row of stitches sits against the row above. At -1 every row joins the same pairs of pleats, so the cells stack in straight chains like links; at the opening the rows take turns, the honeycomb, and the pleats zigzag into diamonds; at 1 each row steps half a pleat further across and the pleats lean with it, so the cells run in slanted chains. In between, the pleats shift with the stitches, so a stitch always falls between two crests.
// Knob 2: Tucks. How finely the silk is pleated before it is stitched: pleats 20, 17, 14, 12 or 10 LEDs apart, with the rows of stitches half as far again.
// Knob 3: Cinch. How hard the threads are drawn. At -1 they are only taken up, the pleats are shallow ripples and most of the silk lies flat; at the opening the pleats stand deep and rather more than half the silk is gathered at a time; at 1 the threads are drawn tight, the bundles close hard and the silk is gathered nearly everywhere.
// Knob 4: Hang. How the silk hangs. At -1 it lies still on a table under the lamp; at the opening it hangs from a rod in soft folds and sways a little, most at its free bottom edge; at 1 it hangs loose in deep diagonal folds and swings.
//
// The picture. The panel is the silk, the pleats running down it. Where a stitch catches two neighbouring pleats it draws them together into one bundle with a short bar of gold thread across it, and between two rows of stitches the pleats open out again, so the gathered cloth stands in cells. Shot silk is woven from a warp of one colour and a weft of another and shows one or the other by the way the light meets it: here a slope across the pleats shows the warp and a slope along them the weft. A lamp hangs over the silk. Where a thread is slack the silk lies flat and its sheen turns from one colour to the other across the panel, by the angle the lamp makes with it.
//
// The motion. Each row's thread is drawn up from one side and let out again on two clocks of its own, so a ragged edge between gathered and smooth silk wanders over the panel and the cells rise and sink as it passes. The lamp drifts over the silk, and the silk sways on its rod and slides a pleat to and fro along it. Now and then a thread snaps: its row springs flat, the rows either side jump half open and settle, and the thread is drawn up again a few seconds later. Every few minutes the whole length is let out at once and gathered again row by row from the top, the threads now drawn from the other side, and the silk changes for another pair of colours.
//
// The device twin, smocked-silk.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const WARM = 90; // ticks run before the first frame
const NR = 14; // stitch row slots
const QS = [20, 17, 14, 12, 10]; // pleat pitch for each Tucks, LEDs
const FW = 10; // half width of the edge between gathered and smooth silk, LEDs
const NPAIR = 6;
// shot silk pairs: the warp colour, then the weft colour
const PA = [
  [20, 206, 180], [250, 190, 30], [236, 44, 176], [170, 230, 30], [156, 66, 246], [36, 236, 140],
];
const PB = [
  [110, 60, 250], [220, 30, 90], [252, 140, 20], [30, 110, 250], [234, 36, 76], [236, 70, 226],
];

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

// sine over 1024 steps of a turn in Q14, Bhaskara's rational form
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
// a pleat's cross section over 256 steps of its pitch, Q8: the crest at 0
const PL = new Int32Array(256);
for (let p = 0; p < 256; p++) PL[p] = cosq(p * 4) >> 6;
// how a stitch gathers the cloth beside it: an LED a fraction t of a pleat from
// the stitch shows the cloth from 1 - (1 - t)^3 of a pleat away, so the two
// crests beside it are drawn in to a fifth of a pleat, Q8
const GA = new Int32Array(257);
for (let t = 0; t <= 256; t++) { const v = 256 - t; GA[t] = 256 - ((v * v * v) >> 16); }
// smoothstep in Q8
const SM = new Int32Array(257);
for (let u = 0; u <= 256; u++) SM[u] = (u * u * (768 - 2 * u)) >> 16;
// the sheen's lobe: s^8 for s in Q8, broad, as satin's is
const POW = new Int32Array(257);
for (let s = 0; s <= 256; s++) {
  let v = s;
  for (let k = 0; k < 3; k++) v = (v * v) >> 8;
  POW[s] = v;
}
// slopes come as g, 32 to an LED of rise per LED, and are read through a square
// root into 31 steps each way, fine near flat where the eye sees banding and
// coarse on the steep flanks; GMAX is a slope of 3
const GMAX = 96, NS = 31, NG = 2 * NS + 1;
const QI = new Int32Array(256);
for (let g = 0; g < 256; g++) {
  const gg = g > GMAX ? GMAX : g;
  let i = isqrt(idiv(gg * NS * NS * 256, GMAX)); // 16 * idx
  QI[g] = (i + 8) >> 4;
}
// each step's slope in Q8 LED per LED, and the surface normal for each pair
const SL = new Int32Array(NG);
for (let i = -NS; i <= NS; i++) SL[i + NS] = (i < 0 ? -1 : 1) * idiv(GMAX * i * i * 8, NS * NS);
// a slope's step, read straight from the slope: heights stay inside 400 sixteenths
// of an LED either way, so a slope and the lamp's offset stay inside 2048
const GO = 2048;
const GI = new Int32Array(2 * GO);
for (let g = -GO; g < GO; g++) GI[g + GO] = g < 0 ? NS - QI[g < -255 ? 255 : -g] : NS + QI[g > 255 ? 255 : g];
// the light, the shot colour and the sheen for each slope pair, the lamp overhead:
// how much light it takes, which of the two colours it shows (0 the warp, 256
// the weft) and how bright its highlight is. A slope across the pleats shows the
// warp, a slope along them the weft. A table row is 64 wide, the last one unused
const NT = NG * 64;
const DIF = new Int32Array(NT), MIX = new Int32Array(NT), SPC = new Int32Array(NT);
for (let j = 0; j < NG; j++) {
  for (let i = 0; i < NG; i++) {
    const a = SL[i], b = SL[j];
    const len = isqrt(a * a + b * b + 65536);
    const nx = idiv(-a * 256, len), ny = idiv(-b * 256, len), nz = idiv(65536, len);
    const k = (j << 6) + i;
    DIF[k] = 44 + ((nz * nz * 212) >> 16);
    const ax = nx < 0 ? -nx : nx, ay = ny < 0 ? -ny : ny;
    const m = 128 + ((ay - ax) * 3 >> 1);
    MIX[k] = m < 0 ? 0 : m > 256 ? 256 : m;
    SPC[k] = POW[nz > 256 ? 256 : nz];
  }
}
// a bump (1 - u^2)^2 over u in Q8, 0 past 1
function bump(uq) {
  if (uq >= 256 || uq <= -256) return 0;
  const t = 256 - ((uq * uq) >> 8);
  return (t * t) >> 8;
}

function newState() {
  return {
    init: 0, acc: 0, now: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    q: 14, r: 21, nr: 0, yc: 0,
    ph: new Int32Array(NR), om: new Int32Array(NR), // each row's front clock and its rate, 65536 to a turn
    ph2: new Int32Array(NR), om2: new Int32Array(NR), // and a slower one under it
    dep: new Int32Array(NR), vel: new Int32Array(NR), tgt: new Int32Array(NR), // the thread's take-up, Q8, as a spring
    hold: new Int32Array(NR), // ticks a snapped row waits before it is threaded again
    side: 1, // 1: threads drawn from the left, -1: from the right
    snapT: 0, shakeT: 0, shake: 0, shakeRow: 0,
    lph1: 0, lph2: 0, dph1: 0, dph2: 0, dph3: 0,
    sw1: 0, sw2: 0, sl: 0, SX: new Int32Array(H), // the silk's swing on its rod, and each LED row's sideways shift, Q8 LED
    pair: 0, next: 1, cf: 256, cfT: 0,
    off: new Int32Array(NR), // each row's stitch offset, Q8 LED
    PS: new Int32Array(NR), // and how far its pleats are shifted so its stitches fall between two crests
    G: new Int32Array(NR * W), D: new Int32Array(NR * W), P: new Int32Array(NR * W), M: new Uint8Array(NR * W),
    JA: new Int32Array(H), FY: new Int32Array(H), WDA: new Int32Array(H), WDB: new Int32Array(H), WPA: new Int32Array(H), WPB: new Int32Array(H), MK: new Int32Array(H),
    Hf: new Int16Array(NPX),
    DA: new Int32Array(1024), DB: new Int32Array(1024), lh: -1, // the drape's two waves at this Hang
    lq: -1, ck: -1,
    OX: new Int32Array(W), OY: new Int32Array(H),
    CR: new Uint8Array(NT), CG: new Uint8Array(NT), CB: new Uint8Array(NT),
  };
}

// the rows of stitches for this pitch, and each LED row's place between two of them
function rows(s) {
  const q = QS[s.k2 >> 8 > 4 ? 4 : s.k2 >> 8];
  s.q = q;
  s.r = q + (q >> 1);
  const r = s.r;
  s.nr = idiv(H + 2 * r, r) + 1;
  if (s.nr > NR) s.nr = NR;
  s.yc = (H - idiv(H, r) * r) >> 1;
  const sd = (r * 115) >> 8; // the reach of a stitch's pull up and down, about 0.45 of a row
  const sp = (r * 77) >> 8; // the reach of the bundle it makes, 0.3 of a row
  for (let y = 0; y < H; y++) {
    const j = idiv(y + r - s.yc, r);
    const ya = j * r - r + s.yc;
    const d = y - ya; // 0 .. r-1
    s.JA[y] = j;
    s.FY[y] = idiv(d * 256, r);
    s.WDA[y] = bump(idiv(d * 256, sd));
    s.WDB[y] = bump(idiv((r - d) * 256, sd));
    s.WPA[y] = bump(idiv(d * 256, sp));
    s.WPB[y] = bump(idiv((r - d) * 256, sp));
    s.MK[y] = d === 0 ? 1 : 0;
  }
}

function snapRow(s) {
  // the thread of a row that is drawn up and on the panel snaps
  let best = -1, bd = 96;
  const start = rndi(s.nr);
  for (let i = 0; i < s.nr; i++) {
    const j = (start + i) % s.nr;
    const y = j * s.r - s.r + s.yc;
    if (y < 8 || y > H - 8) continue;
    if (s.hold[j] > 0) continue;
    if (s.dep[j] > bd) { bd = s.dep[j]; best = j; }
  }
  if (best < 0) return;
  s.tgt[best] = 0;
  s.vel[best] = -40;
  s.hold[best] = 100 + rndi(90);
  // the cloth it held jumps: the rows either side are jolted half open and settle back
  if (best > 0) s.vel[best - 1] -= 30;
  if (best + 1 < s.nr) s.vel[best + 1] -= 30;
}

function tick(s) {
  s.now++;
  const cin = s.k3 + 256; // 0..512
  const full = 150 + ((cin * 106) >> 9); // how far a drawn thread takes up, Q8
  for (let j = 0; j < s.nr; j++) {
    s.ph[j] = (s.ph[j] + s.om[j]) & 65535;
    s.ph2[j] = (s.ph2[j] + s.om2[j]) & 65535;
    if (s.hold[j] > 0) {
      s.hold[j]--;
      if (s.hold[j] === 0) s.tgt[j] = full;
    } else if (!s.shake) s.tgt[j] = full;
    // the take-up is a spring: a snap leaves it shivering, a rethreading eases it back
    const snapping = s.tgt[j] === 0 && s.hold[j] > 0;
    const ks = snapping ? 22 : 3, kd = snapping ? 34 : 26;
    s.vel[j] += ((s.tgt[j] - s.dep[j]) * ks >> 8) - ((s.vel[j] * kd) >> 8);
    s.dep[j] += s.vel[j];
    if (s.dep[j] < 0) { s.dep[j] = 0; s.vel[j] = 0; } // a slack thread lets the silk lie flat, no further
  }
  // a snapped thread now and then
  if (--s.snapT <= 0) {
    snapRow(s);
    s.snapT = 900 + rndi(1500);
  }
  // every few minutes the whole length is let out and gathered again from the other side
  if (--s.shakeT <= 0) {
    if (!s.shake) {
      s.shake = 1;
      for (let j = 0; j < s.nr; j++) { s.tgt[j] = 0; s.hold[j] = 0; }
      s.shakeT = 150;
    } else if (s.shake === 1) {
      s.shake = 2;
      s.side = -s.side;
      s.next = (s.pair + 1 + rndi(NPAIR - 1)) % NPAIR;
      s.cfT = 1; s.cf = 0;
      s.shakeRow = 0;
      s.shakeT = 12;
    } else {
      // thread the rows again one after another, from the top
      if (s.shakeRow < s.nr) { s.tgt[s.shakeRow] = full; s.shakeRow++; s.shakeT = 14; }
      else { s.shake = 0; s.shakeT = 5400 + rndi(3600); }
    }
  }
  if (s.cfT) {
    s.cf += 2;
    if (s.cf >= 256) { s.cf = 256; s.cfT = 0; s.pair = s.next; }
  }
  // the lamp and the drape
  s.lph1 = (s.lph1 + 19) & 65535;
  s.lph2 = (s.lph2 + 13) & 65535;
  const hang = s.k4 + 256;
  s.dph1 = (s.dph1 + 40 + ((hang * 60) >> 9)) & 65535;
  s.dph2 = (s.dph2 + 23 + ((hang * 37) >> 9)) & 65535;
  s.dph3 = (s.dph3 + 13) & 65535;
  s.sw1 = (s.sw1 + 197) & 65535;
  s.sw2 = (s.sw2 + 127) & 65535;
  s.sl = (s.sl + 31) & 65535;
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
    rows(s);
    s.lq = s.k2 >> 8;
    const base = rnd32() & 65535;
    for (let j = 0; j < NR; j++) {
      s.om[j] = 34 + rndi(60);
      s.ph[j] = (base + j * 3100 + rndi(1400)) & 65535;
      s.om2[j] = 7 + rndi(14);
      s.ph2[j] = rnd32() & 65535;
      s.dep[j] = 0;
      s.tgt[j] = 0;
    }
    s.side = (rnd32() & 1) ? 1 : -1;
    s.pair = rndi(NPAIR);
    s.next = s.pair;
    s.lph1 = rnd32() & 65535;
    s.lph2 = rnd32() & 65535;
    s.dph1 = rnd32() & 65535;
    s.dph2 = rnd32() & 65535;
    s.dph3 = rnd32() & 65535;
    s.sw1 = rnd32() & 65535;
    s.sw2 = rnd32() & 65535;
    s.sl = rnd32() & 65535;
    s.snapT = 400 + rndi(900);
    s.shakeT = 4800 + rndi(3600);
    // the opening: the rows already gathered, the edge across the middle
    const cin = s.k3 + 256;
    const full = 150 + ((cin * 106) >> 9);
    for (let j = 0; j < NR; j++) { s.dep[j] = full; s.tgt[j] = full; }
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (s.k2 >> 8 !== s.lq) { s.lq = s.k2 >> 8; rows(s); }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const q = s.q, r = s.r, q8 = q << 8, p2 = q << 9;
  const cin = s.k3 + 256, hang = s.k4 + 256;
  // the swing: hung from the rod at the top, the silk sways more the further down,
  // the sway running down it a little late; on the table it lies still
  const swa = (hang * 64) >> 8; // at the bottom edge, Q4 LED
  // and the rings it hangs by slide to and fro along the rod, a pleat each way
  const slide = (sinq(s.sl >> 6) * q) >> 6;
  for (let y = 0; y < H; y++) {
    const sv = (sinq((s.sw1 >> 6) - y * 3) * 170 + sinq((s.sw2 >> 6) - y * 2) * 86) >> 8;
    s.SX[y] = ((((swa * y) >> 7) * sv) >> 10) + slide;
  }
  // each row's stitch offset from Stagger: -1 aligned, 0 alternate, 1 stepping half a pleat a row
  for (let j = 0; j < s.nr; j++) {
    const alt = (j & 1) << 8; // in 256ths of a pleat
    const step = ((j * 128) & 511); // half a pleat a row, wrapped at two pleats
    let o;
    if (s.k1 <= 0) o = (alt * (256 + s.k1)) >> 8;
    else o = (alt * (256 - s.k1) + step * s.k1) >> 8;
    s.off[j] = (o * q) | 0; // Q8 LED
    let fr = s.off[j] % q8;
    if (fr >= (q8 >> 1)) fr -= q8;
    s.PS[j] = fr;
  }
  // each row's take-up across the panel: drawn up from one side as far as its front
  const fc = (38 << 4) + ((s.k3 * 40) >> 4); // the fronts' middle, Q4 LED
  const fa = 34 << 4; // how far they swing
  const fb = 24 << 4; // and the slow wave under it
  const pull = 160 + ((cin * 96) >> 9); // how strongly a stitch draws its pleats in, Q8
  const Aq = (q * (56 + ((cin * 51) >> 9))) >> 4; // a pleat's half depth, Q4 LED
  const Bq = (Aq * 3) >> 1; // how high the two crests drawn together stand at the stitch
  const invq = idiv(65536, q);
  const invp = idiv(1 << 24, (q8 * 77) >> 8); // 256 over a pinch's half width, Q16
  for (let j = 0; j < s.nr; j++) {
    const f = fc + ((fa * sinq(s.ph[j] >> 6)) >> 14) + ((fb * sinq(s.ph2[j] >> 6)) >> 14);
    const dep = s.dep[j];
    let yj = j * r - r + s.yc;
    yj = yj < 0 ? 0 : yj > H - 1 ? H - 1 : yj;
    const sx = s.SX[yj];
    const o = s.off[j] + sx;
    const fs = f + (sx >> 4);
    const b = j * W;
    // where the first LED sits in its stitch's period of two pleats
    let m = (-o) % p2;
    if (m < 0) m += p2;
    for (let x = 0; x < W; x++) {
      const xx = s.side > 0 ? x : W - 1 - x;
      let u = (((fs - (xx << 4)) << 4) / FW | 0) + 128;
      u = u < 0 ? 0 : u > 256 ? 256 : u;
      const g = (dep * SM[u]) >> 8;
      // the pleat's depth here, scaled
      s.G[b + x] = (g * Aq) >> 8;
      const dx = q8 - m; // toward the stitch, Q8 LED
      const adx = dx < 0 ? -dx : dx;
      const t = (adx * invq) >> 16; // the fraction of a pleat to the stitch, Q8
      // pull the neighbouring pleats' crests in to the stitch
      const sh = (((GA[t > 256 ? 256 : t] - t) * q * pull) >> 8) * g >> 8;
      s.D[b + x] = dx > 0 ? -sh : sh;
      // the two crests the stitch draws together meet in one bundle, the valley between them filled
      s.P[b + x] = (((bump((adx * invp) >> 16) * g) >> 8) * Bq) >> 8;
      s.M[b + x] = adx < 400 && g > 120 ? 1 : 0;
      m += 256;
      if (m >= p2) m -= p2;
    }
  }
  // the height field, Q4 LED
  if (hang !== s.lh) {
    s.lh = hang;
    const da = 6 + ((hang * 84) >> 9); // drape amplitude, Q4 LED
    const db = 4 + ((hang * 30) >> 9);
    for (let i = 0; i < 1024; i++) { s.DA[i] = (da * SIN[i]) >> 14; s.DB[i] = (db * SIN[i]) >> 14; }
  }
  const DA = s.DA, DB = s.DB;
  const dk = 3 + ((hang * 11) >> 9); // drape slant
  const p1 = s.dph1 >> 6, p2d = s.dph2 >> 6, p3 = s.dph3 >> 6;
  const Hf = s.Hf;
  for (let y = 0; y < H; y++) {
    const ja = s.JA[y], jb = ja + 1;
    const fy = SM[s.FY[y]];
    const ps = s.PS[ja] + (((s.PS[jb] - s.PS[ja]) * fy) >> 8);
    const wda = s.WDA[y], wdb = s.WDB[y], wpa = s.WPA[y], wpb = s.WPB[y];
    const ba = ja * W, bb = jb * W;
    const dyb = sinq(y * 5 + p3) >> 6; // the drape's slow sway down the cloth
    const sxy = s.SX[y];
    const pa = y * dk + p1 + (dyb >> 2) - ((sxy * 22) >> 8), pb = p2d - y * 4 - ((sxy * 9) >> 8);
    for (let x = 0; x < W; x++) {
      const ga = s.G[ba + x], gb = s.G[bb + x];
      const g = ga + (((gb - ga) * fy) >> 8);
      const D = (s.D[ba + x] * wda + s.D[bb + x] * wdb) >> 8;
      const P = (s.P[ba + x] * wpa + s.P[bb + x] * wpb) >> 8;
      const u = (x << 8) + D - (q << 7) - sxy - ps;
      const ph = ((u * invq) >> 16) & 255;
      const dr = DA[(x * 22 + pa) & 1023] + DB[(x * 9 + pb) & 1023];
      Hf[y * W + x] = ((PL[ph] * g) >> 8) + P + dr;
    }
  }
  // the lamp: a point over the silk that drifts round it. A flat stretch of silk
  // takes the light at the angle its slope would have under a lamp straight
  // overhead, so the tables keep the lamp overhead and each LED adds the slope
  // that points it at the lamp
  const lx = (32 << 4) + ((sinq(s.lph1 >> 6) * (24 << 4)) >> 14); // Q4 LED
  const ly = (64 << 4) + ((sinq(s.lph2 >> 6) * (50 << 4)) >> 14);
  const hl = 74 + ((sinq((s.lph1 >> 5) + 300) * 18) >> 14); // its height, LEDs
  const kp = idiv(32 << 8, hl); // g per LED, Q8
  for (let x = 0; x < W; x++) s.OX[x] = (((x << 4) - lx) * kp) >> 12;
  for (let y = 0; y < H; y++) s.OY[y] = (((y << 4) - ly) * kp) >> 12;
  // the silk's two colours, crossfading when it changes
  const ck = s.pair * 4096 + s.next * 512 + s.cf;
  if (ck !== s.ck) {
    s.ck = ck;
    const a0 = PA[s.pair], b0 = PB[s.pair], a1 = PA[s.next], b1 = PB[s.next], cf = s.cf, icf = 256 - cf;
    const Ar = (a0[0] * icf + a1[0] * cf) >> 8, Ag = (a0[1] * icf + a1[1] * cf) >> 8, Ab = (a0[2] * icf + a1[2] * cf) >> 8;
    const Br = (b0[0] * icf + b1[0] * cf) >> 8, Bg = (b0[1] * icf + b1[1] * cf) >> 8, Bb = (b0[2] * icf + b1[2] * cf) >> 8;
    for (let k = 0; k < NT; k++) {
      const m = MIX[k], im = 256 - m;
      const cr = (Ar * im + Br * m) >> 8, cg = (Ag * im + Bg * m) >> 8, cb = (Ab * im + Bb * m) >> 8;
      const v = DIF[k], sp = SPC[k];
      // the sheen: half white, half the silk's own colour
      const R = ((cr * v) >> 8) + ((((128 + (cr >> 1)) >> 1) * sp) >> 8);
      const G = ((cg * v) >> 8) + ((((128 + (cg >> 1)) >> 1) * sp) >> 8);
      const B = ((cb * v) >> 8) + ((((128 + (cb >> 1)) >> 1) * sp) >> 8);
      s.CR[k] = R > 240 ? 240 : R; s.CG[k] = G > 240 ? 240 : G; s.CB[k] = B > 240 ? 240 : B;
    }
  }
  // the gold thread on a stitch, lit by the lamp's height
  const tl = 220;
  const TR = (250 * tl) >> 8, TG = (206 * tl) >> 8, TB = (120 * tl) >> 8;
  for (let y = 0; y < H; y++) {
    const yu = y > 0 ? y - 1 : 0, yd = y < H - 1 ? y + 1 : H - 1;
    const mk = s.MK[y], mb = s.JA[y] * W, oy = s.OY[y];
    for (let x = 0; x < W; x++) {
      const ox = s.OX[x];
      const xl = x > 0 ? x - 1 : 0, xr = x < W - 1 ? x + 1 : W - 1;
      if (mk && s.M[mb + x]) { display.setPixel(x, y, TR, TG, TB); continue; }
      const gx = Hf[y * W + xr] - Hf[y * W + xl];
      const gy = Hf[yd * W + x] - Hf[yu * W + x];
      const k = (GI[gy + oy + GO] << 6) + GI[gx + ox + GO];
      display.setPixel(x, y, s.CR[k], s.CG[k], s.CB[k]);
    }
  }
}
