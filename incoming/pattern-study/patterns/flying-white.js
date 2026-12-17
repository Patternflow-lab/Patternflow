// ===== Patternflow pattern =====
// Title:   Flying White
// Family:  drybrush
// Idea:    A brush holds one dip of ink, so every stroke runs dry hair by hair as it goes, and wherever the hand was quick or the hairs were spent the stroke breaks into white streaks.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: feibai, "flying white", the dry-brush streak of Chinese calligraphy that tradition credits to Cai Yong (2nd century); the hairs, the ink they carry and the gestures are original, pattern round 582
// Round:   582
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Hairs=0..4, Load=-1..1, Press=-1..1
//
// Knob 1: Reach. How far the brush travels before it lifts. At -1 it lifts all the time: short heavy bars set down like stones, a dip for every two or three. At the opening it writes characters that belong to no script, three to seven strokes each on one dip, and now and then a circle that does not quite close or a single sweep. At 1 it never lifts: one line looping down the paper on a single dip until the last hairs scratch.
// Knob 2: Hairs. The brush, and the size of the characters it writes: 5 clumps of hair 5 LEDs across when pressed, writing small characters three to a panel, 7, 10 at the opening, 14, or 19 clumps 20 LEDs across, writing characters as tall as the panel's width.
// Knob 3: Load. How much ink a dip takes up. At -1 a nearly dry brush that streaks from the first touch. At 1 a brush so full that the strokes go on solid to their ends.
// Knob 4: Press. How hard the hand bears down. At -1 the tip alone, a thin line. At 1 the brush splays to its full width and the clumps part.
//
// The paper. A long sheet hangs on the panel and is pulled up as the hand writes down it, so
// what was written climbs away and fresh paper comes in at the bottom. Its tooth, a mottle four
// LEDs across and a finer grain, is made from the row's own number, so every row of the sheet is
// its own.
//
// The brush. A brush is a row of clumps of hair, and each clump carries its own ink. Dipping fills
// them; the outer clumps take a little less and give it out a little faster. As the brush moves,
// each clump lays ink on the paper where it touches and loses what it lays. While a clump is full
// it lays a band that runs into its neighbours'. As it empties it lays ink only where the paper's
// tooth and its own hairs catch, a threshold that rises with the hand's speed, so the stroke
// breaks into streaks along its length, from the edges in, and a quick flick runs dry sooner than
// a slow pull. Pressing harder spreads the clumps across the stroke; lifting brings them to the
// tip.
//
// The hand. It writes one gesture at a time just below the last: a character of no script made
// of a few parts, a circle or a sweep, and then it rests. Before a gesture the sheet is pulled up
// until the gesture's top is in the lower part of the panel, and while the brush goes on down
// the sheet follows it. The hand dips before most gestures and whenever the brush is spent, now
// deeper and now shallower, and now and then into pale ink instead of dark. One character in five
// or so it takes up its seal and presses it beside what it wrote, or under it when there is no
// room: cinnabar paste nine LEDs square with four small marks carved in it.
//
// The device twin, flying-white.h, draws the same frames: every number is an integer, the sine
// table is built from integers, the clock counts 60 ticks a second and the one random generator
// is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const RW = 256; // rows of paper the ring holds; the panel shows 128 of them
const TICK = 16667; // 60 ticks a second
const MAXC = 20; // clumps of hair at most
const MAXP = 240; // points on a stroke's path at most
const MAXS = 8; // strokes in a gesture at most
const SPW = 12; // numbers that describe a stroke
const WARM = 2400; // ticks run at most before the first frame
const NCL = [5, 7, 10, 14, 19]; // clumps, by Hairs
const WMX = [1280, 2048, 2816, 3840, 5120]; // the brush's width pressed down, 1/256 LED
const WMN = [192, 256, 320, 384, 448]; // and at the tip
const LK = [2100, 2900, 4096, 6200, 9000]; // a dip's ink at each quarter of Load
const PK = [96, 160, 256, 360, 480]; // how far pressure goes at each quarter of Press, 1/256
const GS = [168, 208, 256, 320, 400]; // the size characters are written at, by Hairs, 1/256
// the stroke kinds
const KB = 0, KA = 1, KL = 2;
// the pressure and speed along a stroke
const E_TAPER = 0, E_SWELL = 1, E_NEEDLE = 2, E_BLUNT = 3, E_BAR = 4, E_DOT = 5, E_LINE = 6;
// what the hand is doing
const P_WAIT = 0, P_PULL = 1, P_STROKE = 2, P_SEAL = 3;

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

// the pull's ease, 65 steps of smoothstep in 1/256
const SM = new Int32Array(65);
for (let i = 0; i <= 64; i++) SM[i] = Math.floor((i * i * (192 - 2 * i)) / 1024);

// the paper by its tooth, 16 levels, and how much of the ink's colour each amount of ink lays
const PAPR = new Int32Array(16), PAPG = new Int32Array(16), PAPB = new Int32Array(16);
for (let t = 0; t < 16; t++) {
  const k = 244 + t; // the paper a shade lighter where its tooth stands up
  PAPR[t] = (174 * k) >> 8;
  PAPG[t] = (163 * k) >> 8;
  PAPB[t] = (138 * k) >> 8;
}
const MIX = new Int32Array(256);
for (let i = 0; i < 256; i++) MIX[i] = (i * (384 - (i >> 1))) >> 8;
const INKR = 12, INKG = 11, INKB = 16;
// the seal: cinnabar paste, 9 LEDs square, its four quarters each carved with one of eight marks
// of 3 by 3, a bit for each LED from the top left along the rows, with a red line between them
const SEALR = 196, SEALG = 44, SEALB = 34, SZ = 9, NSEAL = 4;
const MARK = [0x038, 0x092, 0x0ba, 0x1c9, 0x127, 0x054, 0x111, 0x097];

function hash32(x) {
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x;
}
const lat = (a, b) => hash32((Math.imul(b, 0x27d4eb2d) + Math.imul(a, 0x165667b1)) >>> 0) & 255;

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

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1,
    reach: 0, ni: 2, lq: 0, pq: 0, nc: 10, wmx: 2560, wmn: 320, l0: 4096, pk: 256,
    INK: new Uint8Array(RW * W), TO: new Uint8Array(RW * W),
    top: 0, gen: 0, inkBot: 0, by: 0, low: 0, ng: 0,
    ph: P_WAIT, wait: 0, p0: 0, pd: 0, pt: 0, pdur: 1,
    // the gesture
    gn: 0, gi: 0, gy: 0, gh: 0, gk: 0, SP: new Int32Array(MAXS * SPW),
    // the stroke under way
    PX: new Int32Array(MAXP), PY: new Int32Array(MAXP), PP: new Int32Array(MAXP), PV: new Int32Array(MAXP),
    SL: new Int32Array(MAXP), TX: new Int32Array(MAXP), TY: new Int32Array(MAXP),
    GX: new Int32Array(MAXP), GY: new Int32Array(MAXP),
    pn: 0, pi: 0, pf: 0, arc: 0, dry: 0, eco: 0,
    // the brush
    CO: new Int32Array(MAXC), CL: new Int32Array(MAXC), CR: new Int32Array(MAXC), CS: new Int32Array(MAXC), CN: new Uint8Array(MAXC),
    conc: 256, dips: 0,
    // the gesture's reach across, and the seals on the sheet
    gx0: 0, gx1: 0, SR: new Int32Array(NSEAL), SX: new Int32Array(NSEAL), SS: new Int32Array(NSEAL), SU: new Uint8Array(NSEAL), ns: 0,
  };
}

// ---- the paper ----

function genRow(s, r) {
  const o = (r & (RW - 1)) * W;
  const jy = r >> 2, fy = r & 3;
  for (let x = 0; x < W; x++) {
    const ix = x >> 2, fx = x & 3;
    const a = lat(ix, jy), b = lat(ix + 1, jy), c = lat(ix, jy + 1), d = lat(ix + 1, jy + 1);
    const t0 = a + (((b - a) * fx) >> 2), t1 = c + (((d - c) * fx) >> 2);
    const m = t0 + (((t1 - t0) * fy) >> 2);
    const fine = hash32((Math.imul(r, 64) + x + 0x5bd1e995) >>> 0) & 255;
    s.TO[o + x] = (m * 5 + fine * 3) >> 3;
    s.INK[o + x] = 0;
  }
}

// rows are made a little below the panel too, for a brush that runs past its foot
function fillRows(s) {
  while (s.gen < s.top + H + 24) genRow(s, s.gen++);
}

// ---- the brush ----

function dip(s) {
  const nc = s.nc;
  s.dips++;
  const r = rndi(s, 100);
  const pale = r < 22; // now and then pale ink, thinned with water so it goes further
  s.conc = pale ? 104 : 256;
  // and the brush goes in deeper or shallower each time
  const deep = 184 + rndi(s, 176);
  const l0 = ((pale ? (s.l0 * 360) >> 8 : s.l0) * deep) >> 8;
  for (let j = 0; j < nc; j++) {
    // the clumps sit evenly across the brush, each a little off its place
    const base = (((2 * j + 1) * 256) / nc | 0) - 256;
    s.CO[j] = base + rndi(s, (170 / nc | 0) + 1) - (85 / nc | 0);
    const edge = s.CO[j] < 0 ? -s.CO[j] : s.CO[j];
    s.CL[j] = (l0 * (236 - ((edge * 40) >> 8) + rndi(s, 40))) >> 8;
    s.CR[j] = 220 + ((edge * 72) >> 8) + rndi(s, 48);
    s.CS[j] = rnd(s) & 0x3fffffff;
  }
}

// spent when the clumps hold on average less than the tooth of middling paper takes from a slow
// brush, so a stroke would leave little but scratches
const SPENT = 1700;
const HYS = 240; // a dry clump must hold this much over the threshold to start a mark again
function spent(s) {
  let sum = 0;
  for (let j = 0; j < s.nc; j++) sum += s.CL[j] > 0 ? s.CL[j] : 0;
  return ((sum / s.nc) | 0) < SPENT;
}

// ink into the four LEDs round a point in 1/256 LED, y down the sheet from its first row
function splat(s, x, y, a) {
  if (a <= 0) return;
  const ix = x >> 8, iy = y >> 8, fx = x & 255, fy = y & 255;
  const lo = s.gen - RW;
  for (let k = 0; k < 4; k++) {
    const px = ix + (k & 1), py = iy + (k >> 1);
    if (px < 0 || px >= W || py < lo || py >= s.gen) continue;
    const wx = k & 1 ? fx : 256 - fx, wy = k >> 1 ? fy : 256 - fy;
    const add = (a * ((wx * wy) >> 8)) >> 8;
    if (add <= 0) continue;
    const o = (py & (RW - 1)) * W + px;
    const v = s.INK[o] + add;
    s.INK[o] = v > 255 ? 255 : v;
  }
}

// one step of the brush, at (x, y) heading (tx, ty) in 1/4096, pressing p, moving v a tick, at
// fr, 0-256 along the stroke
function lay(s, x, y, tx, ty, p, v, fr) {
  const pe = (p * s.pk) >> 8;
  const pw = pe > 256 ? 256 : pe;
  let wh = (s.wmn + (((s.wmx - s.wmn) * pw) >> 8)) >> 1;
  // pressed past its full width the brush splays: the clumps part and the hairs fan out
  if (pe > 256) wh = (wh * (256 + (((pe - 256) * 3) >> 2))) >> 8;
  const nx = -ty, ny = tx;
  // the brush's foot is round: where it is set down the middle clumps lie behind the outer
  // ones, and where it is lifted they lie ahead, so a stroke starts and ends on a curve
  const lead = (wh * (2 * fr - 256)) >> 8;
  const sp = (v * 3) >> 1;
  const touch = 128 + (pw >> 1);
  let laid = 0;
  for (let j = 0; j < s.nc; j++) {
    const L = s.CL[j];
    if (L <= 0) continue;
    const off = (s.CO[j] * wh) >> 8;
    const bk = (lead * (256 - ((s.CO[j] * s.CO[j]) >> 8))) >> 8;
    const cx = x + ((nx * off + tx * bk) >> 12), cy = y + ((ny * off + ty * bk) >> 12);
    // what the clump's own hairs and the paper's tooth catch here. The hairs' share changes over
    // six LEDs along the stroke, so a clump that runs dry leaves a line with breaks in it, a
    // streak, rather than a speckle
    const id = (s.arc / 1536) | 0, f = s.arc - id * 1536;
    const h0 = hash32((s.CS[j] + id) >>> 0) & 255, h1 = hash32((s.CS[j] + id + 1) >>> 0) & 255;
    const n1 = h0 + (((h1 - h0) * f) / 1536 | 0);
    const px = cx >> 8, py = cy >> 8;
    const m = px >= 0 && px < W && py >= s.gen - RW && py < s.gen ? s.TO[(py & (RW - 1)) * W + px] : 128;
    const g = (n1 * 6 + m * 2) >> 3;
    const thr = 500 + ((g * 2400) >> 8) + sp;
    if (L <= thr + (s.CN[j] ? 0 : HYS)) {
      s.CN[j] = 0;
      s.CL[j] = L - 2;
      continue;
    }
    s.CN[j] = 1;
    // a hair that touches with ink on it leaves nearly all of its mark, so as the brush dries the
    // streaks thin out in number more than they pale
    let a = ((L - thr) * 4000) >> 12;
    if (a > 70) a = 70;
    a = (a * touch) >> 8;
    const ink = (a * s.conc) >> 8;
    splat(s, cx, cy, ink);
    laid++;
    // a full clump lays a band wider than its own hairs
    if (L > 3400) {
      let spr = ((L - 3400) * 40) >> 10;
      if (spr > 150) spr = 150;
      const ox = (nx * spr) >> 12, oy = (ny * spr) >> 12;
      splat(s, cx + ox, cy + oy, ink >> 1);
      splat(s, cx - ox, cy - oy, ink >> 1);
    }
    s.CL[j] = L - (((((a * 3) >> 4) * s.CR[j]) >> 8) >> s.eco) - 1;
  }
  return laid;
}

// ---- the strokes ----

// pressure 0-256 and speed (256 for the hand's pace) at f, 0-256 along the stroke
function envP(e, f) {
  switch (e) {
    case E_TAPER:
      return f < 16 ? 150 + f * 6 : f < 160 ? 246 - (((f - 16) * 60) / 144 | 0) : 186 - (((f - 160) * 170) / 96 | 0);
    case E_SWELL:
      return f < 200 ? 50 + (((f * 200) / 200) | 0) : 250;
    case E_NEEDLE:
      return f < 20 ? 236 : f < 170 ? 236 - (((f - 20) * 36) / 150 | 0) : 200 - (((f - 170) * 190) / 86 | 0);
    case E_BLUNT:
      return f < 20 || f > 236 ? 256 : 236;
    case E_BAR:
      return 256;
    case E_DOT:
      return 256 - (f >> 2);
    default:
      return 150 + ((sinF(f * 640) * 60) >> 14);
  }
}
function envV(e, f) {
  switch (e) {
    case E_TAPER:
      return f < 16 ? 80 : f < 200 ? 80 + (((f - 16) * 176) / 184 | 0) : 256 + (f - 200) * 2;
    case E_SWELL:
      return f < 180 ? 220 : 220 - (f - 180);
    case E_NEEDLE:
      return f < 30 ? 90 : 90 + (((f - 30) * 210) / 226 | 0);
    case E_BLUNT:
      return f < 30 ? 60 + f * 3 : f > 210 ? 150 - (f - 210) * 2 : 150;
    case E_BAR:
      return 90;
    case E_DOT:
      return 50;
    default:
      return 180;
  }
}

const VB = 210; // the hand's pace, 1/256 LED a tick
const YTOP = 98; // the highest a gesture starts on the panel, so what is above stays in view
const FOLLOW = H - 22; // below this the sheet is pulled up after the brush

// the stroke's path from its description, every 2 LEDs or so, in 1/256 LED on the sheet
function build(s, k) {
  const sp = s.SP, o = k * SPW;
  const kind = sp[o], env = sp[o + 1], pace = sp[o + 2];
  const oy = s.gy << 8;
  let n = 0;
  const put = (x, y, f, pp) => {
    if (n >= MAXP) return;
    s.PX[n] = x;
    s.PY[n] = y + oy;
    s.PP[n] = pp === undefined ? envP(env, f) : pp;
    s.PV[n] = (((envV(env, f) * VB) >> 8) * pace) >> 8;
    n++;
  };
  if (kind === KB) {
    // a cubic from four points in 1/16 LED, sampled evenly in its parameter
    const x0 = sp[o + 3], y0 = sp[o + 4], x1 = sp[o + 5], y1 = sp[o + 6];
    const x2 = sp[o + 7], y2 = sp[o + 8], x3 = sp[o + 9], y3 = sp[o + 10];
    const d = (a, b, c, e) => {
      const dx = (a - c) >> 4, dy = (b - e) >> 4;
      return isqrt(dx * dx + dy * dy);
    };
    const est = (d(x0, y0, x1, y1) + d(x1, y1, x2, y2) + d(x2, y2, x3, y3) + d(x0, y0, x3, y3)) >> 1;
    let m = (est >> 1) + 2;
    if (m > MAXP - 1) m = MAXP - 1;
    for (let i = 0; i <= m; i++) {
      const t = ((i * 256) / m) | 0;
      const l = (a, b) => a + (((b - a) * t) >> 8);
      const ax = l(x0, x1), ay = l(y0, y1), bx = l(x1, x2), by = l(y1, y2), cx = l(x2, x3), cy = l(y2, y3);
      const dx = l(ax, bx), dy = l(ay, by), ex = l(bx, cx), ey = l(by, cy);
      put(l(dx, ex) << 4, l(dy, ey) << 4, t);
    }
  } else if (kind === KA) {
    // an arc round (cx, cy) in 1/16 LED, radius r LEDs, from angle a0 through span
    const cx = sp[o + 3], cy = sp[o + 4], r = sp[o + 5], a0 = sp[o + 6], span = sp[o + 7];
    const len = ((r * (span < 0 ? -span : span)) / 10430) | 0;
    let m = (len >> 1) + 2;
    if (m > MAXP - 1) m = MAXP - 1;
    for (let i = 0; i <= m; i++) {
      const t = ((i * 256) / m) | 0;
      const a = a0 + ((span * t) >> 8);
      put((cx << 8) + ((cosF(a) * r) >> 6), (cy << 8) + ((sinF(a) * r) >> 6), t);
    }
  } else {
    // a line looping down: x0, y0, the height and the sway in LEDs, the loops' radius and their
    // pitch in 1/16 LED
    const x0 = sp[o + 3], y0 = sp[o + 4], hh = sp[o + 5], r0 = sp[o + 6], pitch = sp[o + 7], ph = sp[o + 8], sway = sp[o + 9];
    // a turn is 65536; it goes down pitch a turn, so it takes (hh*16 - 2r)/pitch turns
    let turns256 = (((hh * 16 - 2 * r0) * 256) / pitch) | 0;
    if (turns256 < 256) turns256 = 256;
    let m = (turns256 * 32) >> 8;
    if (m > MAXP - 1) m = MAXP - 1;
    for (let i = 0; i <= m; i++) {
      const t = ((i * 256) / m) | 0;
      const th = ((turns256 * 256 * i) / m) | 0; // the angle, 65536 a turn
      const r = r0 + ((sinF(((th >> 3) * 3) + ph) * (r0 >> 2)) >> 14);
      const cxx = x0 * 16 + ((sinF((th >> 4) + ph * 3) * sway) >> 10);
      const x = cxx + ((sinF(th + ph) * r) >> 14);
      const y = y0 * 16 + r0 + (((th >> 8) * pitch) >> 8) - ((cosF(th + ph) * r) >> 14);
      // a light hand, heavier on the way down
      put(x << 4, y << 4, t, 120 + ((sinF(th + ph) * 80) >> 14));
    }
  }
  // the lengths of the pieces between points, and the heading at each point, the mean of the
  // pieces on either side, so the brush turns smoothly instead of at every point
  for (let i = 0; i + 1 < n; i++) {
    const dx = s.PX[i + 1] - s.PX[i], dy = s.PY[i + 1] - s.PY[i];
    const qx = dx >> 4, qy = dy >> 4;
    let L = isqrt(qx * qx + qy * qy) << 4;
    if (L < 16) L = 16;
    s.SL[i] = L;
    s.GX[i] = ((dx * 4096) / L) | 0;
    s.GY[i] = ((dy * 4096) / L) | 0;
  }
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? i - 1 : 0, b = i < n - 1 ? i : n - 2;
    s.TX[i] = (s.GX[a] + s.GX[b]) >> 1;
    s.TY[i] = (s.GY[a] + s.GY[b]) >> 1;
  }
  // how far down the sheet it reaches, with the brush's half width, and how far across
  for (let i = 0; i < n; i++) {
    const b = (s.PY[i] >> 8) + (s.wmx >> 9) + 2;
    if (b > s.low) s.low = b;
    const px = s.PX[i] >> 8;
    if (px < s.gx0) s.gx0 = px;
    if (px > s.gx1) s.gx1 = px;
  }
  s.pn = n;
  s.pi = 0;
  s.pf = 0;
  s.arc = 0;
  s.dry = 0;
  for (let j = 0; j < MAXC; j++) s.CN[j] = 0;
  // the looping line is written with the brush barely down, and it gives its ink up at half
  // the rate
  s.eco = kind === KL ? 1 : 0;
}

function stroke(s) {
  const i = s.pi;
  const L = s.SL[i];
  const f = s.pf;
  let v = s.PV[i] + (((s.PV[i + 1] - s.PV[i]) * f) / L | 0);
  if (v < 24) v = 24;
  let left = v;
  while (left > 0) {
    let st = left > 128 ? 128 : left;
    left -= st;
    let pi = s.pi, pf = s.pf + st;
    while (pi + 1 < s.pn && pf >= s.SL[pi]) {
      pf -= s.SL[pi];
      pi++;
    }
    if (pi + 1 >= s.pn) {
      s.pi = pi;
      return true;
    }
    s.pi = pi;
    s.pf = pf;
    s.arc += st;
    const sl = s.SL[pi];
    const x = s.PX[pi] + (((s.PX[pi + 1] - s.PX[pi]) * pf) / sl | 0);
    const y = s.PY[pi] + (((s.PY[pi + 1] - s.PY[pi]) * pf) / sl | 0);
    const p = s.PP[pi] + (((s.PP[pi + 1] - s.PP[pi]) * pf) / sl | 0);
    const tx = s.TX[pi] + (((s.TX[pi + 1] - s.TX[pi]) * pf) / sl | 0);
    const ty = s.TY[pi] + (((s.TY[pi + 1] - s.TY[pi]) * pf) / sl | 0);
    s.by = y >> 8;
    // the hand lifts once the brush has left nothing for 12 LEDs
    if (lay(s, x, y, tx, ty, p, v, ((pi * 256 + ((pf * 256) / sl | 0)) / (s.pn - 1)) | 0)) s.dry = 0;
    else if (++s.dry > 24) return true;
  }
  return false;
}

// ---- the gestures ----

function spec(s, k, kind, env, pace, a, b, c, d, e, f, g, h) {
  const o = k * SPW, sp = s.SP;
  sp[o] = kind;
  sp[o + 1] = env;
  sp[o + 2] = pace;
  sp[o + 3] = a;
  sp[o + 4] = b;
  sp[o + 5] = c;
  sp[o + 6] = d;
  sp[o + 7] = e;
  sp[o + 8] = f;
  sp[o + 9] = g;
  sp[o + 10] = h;
}

// bars set down like stones; points in 1/16 LED from the gesture's top
function planBars(s) {
  const n = 3 + rndi(s, 4);
  const hg = 30 + rndi(s, 30);
  for (let k = 0; k < n; k++) {
    const len = 8 + rndi(s, 11);
    const cx = 10 + rndi(s, 44), cy = 4 + rndi(s, hg - 8);
    const up = rndi(s, 100) < 30;
    const a = up ? 16384 + rndi(s, 4000) - 2000 : rndi(s, 5000) - 3600;
    const dx = (cosF(a) * len) >> 11, dy = (sinF(a) * len) >> 11; // half the bar, 1/16 LED
    spec(s, k, KB, E_BAR, 256, cx * 16 - dx, cy * 16 - dy, cx * 16 - (dx >> 1), cy * 16 - (dy >> 1), cx * 16 + (dx >> 1), cy * 16 + (dy >> 1), cx * 16 + dx, cy * 16 + dy);
  }
  s.gn = n;
  s.gk = 0;
  return hg;
}

// a stroke from (ax, ay) to (bx, by) in LEDs from the gesture's top, bowed by (ox, oy) in 1/16 LED
function seg(s, k, env, pace, ax, ay, bx, by, ox, oy) {
  const dx = bx - ax, dy = by - ay;
  spec(s, k, KB, env, pace, ax * 16, ay * 16, ax * 16 + ((dx * 16) / 3 | 0) + ox, ay * 16 + ((dy * 16) / 3 | 0) + oy, ax * 16 + ((dx * 32) / 3 | 0) + ox, ay * 16 + ((dy * 32) / 3 | 0) + oy, bx * 16, by * 16);
}
function dotAt(s, k, x, y, side) {
  const dx = x < 6 ? 6 : x > 58 ? 58 : x;
  spec(s, k, KB, E_DOT, 256, dx * 16, y * 16, dx * 16 + 16 * side, y * 16 + 24, dx * 16 + 24 * side, y * 16 + 48, dx * 16 + 16 * side, y * 16 + 80);
}

// strokes are added to the gesture one after another, up to MAXS
function add(s, env, pace, ax, ay, bx, by, ox, oy) {
  if (s.gn >= MAXS) return;
  seg(s, s.gn, env, pace, ax, ay, bx, by, ox, oy);
  s.gn++;
}
function addDot(s, x, y, side) {
  if (s.gn >= MAXS) return;
  dotAt(s, s.gn, x, y, side);
  s.gn++;
}
// across and down in one stroke, round a corner
function addTurn(s, ax, ay, cx, cy, bx, by) {
  if (s.gn >= MAXS) return;
  spec(s, s.gn, KB, E_BLUNT, 256, ax * 16, ay * 16, cx * 16, cy * 16, cx * 16, cy * 16, bx * 16, by * 16);
  s.gn++;
}

// the parts a character is made of, each in a box in LEDs from the gesture's top
// strokes across, one down through them, and the strokes that fall away to either side
function partCross(s, x0, y0, x1, y1) {
  const w = x1 - x0, h = y1 - y0;
  const nh = 1 + rndi(s, 3);
  const vx = x0 + (w >> 2) + rndi(s, (w >> 1) + 1);
  const vert = rndi(s, 100) < 75;
  const fall = rndi(s, 4); // none, to the left, to the right, both
  const low = fall ? y0 + ((h * 3) / 5 | 0) : y1 - 6;
  for (let i = 0; i < nh; i++) {
    const yy = nh === 1 ? y0 + 2 + rndi(s, (h >> 2) + 1) : y0 + 2 + (((low - y0 - 2) * i) / (nh - 1) | 0);
    const inset = rndi(s, (w >> 3) + 2);
    const rise = 1 + rndi(s, 3);
    const env = rndi(s, 2) ? E_BLUNT : E_TAPER;
    const bow = 16 + rndi(s, 24);
    add(s, env, 256, x0 + inset, yy + 1, x1 - inset, yy - rise, 0, -bow);
    if (i === 0 && vert) {
      const bot = fall ? y0 + ((h * 4) / 5 | 0) : y1 - 2;
      const env2 = rndi(s, 2) ? E_NEEDLE : E_BLUNT;
      const lean = rndi(s, 3) - 1;
      const bw = rndi(s, 25) - 12;
      add(s, env2, 256, vx, yy - 3, vx + lean, bot, bw, 0);
      // now and then it kicks up at the foot
      if (rndi(s, 100) < 30) add(s, E_NEEDLE, 300, vx + lean, bot, vx + lean - 6, bot - 5, 0, 8);
    }
  }
  if (fall === 1 || fall === 3) {
    const lb = 24 + rndi(s, 24);
    add(s, E_TAPER, 256, vx - 1, low + 3, x0, y1 - 2, lb, -8);
  }
  if (fall >= 2) {
    const rb = 16 + rndi(s, 24);
    add(s, E_SWELL, 256, vx + 1, low + (fall === 3 ? 5 : 3), x1, y1 - 3, -rb, -16);
  }
}
// a frame: the left side down, the top across and down the right, a stroke inside, the foot
function partBox(s, x0, y0, x1, y1) {
  const yt = y0 + 2 + rndi(s, 4);
  const yb = y1 - 2 - rndi(s, 4);
  const xl = x0 + 2 + rndi(s, 3);
  const xr = x1 - 2 - rndi(s, 3);
  const bw = rndi(s, 13) - 6;
  add(s, E_BLUNT, 256, xl, yt, xl + 1, yb, bw, 0);
  addTurn(s, xl, yt - 1, xr, yt - 2, xr - 1, yb);
  if (rndi(s, 100) < 50) add(s, E_TAPER, 256, xl + 2, (yt + yb) >> 1, xr - 2, ((yt + yb) >> 1) - 1, 0, -12);
  add(s, E_BLUNT, 256, xl + 1, yb, xr - 1, yb - 1, 0, -8);
}
// two strokes falling apart from the top, and now and then one across them
function partFalls(s, x0, y0, x1, y1) {
  const w = x1 - x0, h = y1 - y0;
  const tx = x0 + (w >> 1) + rndi(s, 7) - 3;
  const lb = 24 + rndi(s, 24);
  add(s, E_TAPER, 256, tx + 2, y0 + 2, x0 + 1, y1 - 2, lb, -4);
  const my = y0 + (h >> 2) + rndi(s, (h >> 2) + 1);
  const rb = 16 + rndi(s, 24);
  add(s, E_SWELL, 256, tx - 1, my, x1 - 1, y1 - 3, -rb, -16);
  if (rndi(s, 100) < 40) {
    const yy = y0 + ((h * 2) / 5 | 0);
    add(s, E_TAPER, 256, x0 + (w >> 3), yy, x1 - (w >> 3), yy - 2, 0, -16);
  }
}
// dots down a narrow column, the last one now and then flicked up to the right
function partDots(s, x0, y0, x1, y1) {
  const h = y1 - y0;
  const n = 2 + rndi(s, 2);
  const xc = (x0 + x1) >> 1;
  for (let k = 0; k < n; k++) {
    const y = y0 + 3 + ((((h - 12) * k) / (n - 1)) | 0);
    if (k === n - 1 && rndi(s, 2)) add(s, E_NEEDLE, 300, x0 + 1, y + 6, x1 + 2, y - 2, 0, 8);
    else addDot(s, xc + rndi(s, 5) - 2, y, 1);
  }
}
function partBody(s, x0, y0, x1, y1) {
  const r = rndi(s, 100);
  if (r < 50) partCross(s, x0, y0, x1, y1);
  else if (r < 75) partBox(s, x0, y0, x1, y1);
  else partFalls(s, x0, y0, x1, y1);
}

// a character that belongs to no script: a dot on top now and then, and one part, or a narrow
// part on the left and a body beside it, written top to bottom and left to right
function planGlyph(s) {
  // a bigger brush writes bigger characters
  const gs = GS[s.ni];
  let hg = ((44 + rndi(s, 22)) * gs) >> 8;
  if (hg > 112) hg = 112;
  let hw = ((15 + rndi(s, 12)) * gs) >> 8;
  const split = rndi(s, 100) < 45;
  const wide = (21 * gs) >> 8;
  if (split && hw < wide) hw = wide;
  if (hw > 29) hw = 29;
  let cx = 18 + rndi(s, 29);
  if (cx - hw < 3) cx = hw + 3;
  if (cx + hw > 61) cx = 61 - hw;
  const x0 = cx - hw, x1 = cx + hw;
  s.gn = 0;
  let top = 1;
  if (rndi(s, 100) < 30) {
    const dx = cx + rndi(s, 9) - 4;
    const side = rndi(s, 2) ? 1 : -1;
    addDot(s, dx, 1, side);
    top = 9;
  }
  if (split) {
    const xm = x0 + ((hw * 2 * (28 + rndi(s, 12))) / 100 | 0);
    if (rndi(s, 2)) partDots(s, x0, top, xm - 2, hg);
    else partCross(s, x0, top, xm - 2, hg);
    partBody(s, xm + 2, top, x1, hg);
  } else partBody(s, x0, top, x1, hg);
  s.gk = 3;
  return hg;
}

function planMixed(s) {
  const r = rndi(s, 100);
  if (r < 20) {
    // a circle that does not quite close, and now and then a dot
    const R = 16 + rndi(s, 13);
    const cx = R + 4 + rndi(s, 57 - 2 * R);
    const cw = rndi(s, 2) ? 1 : -1;
    const span = cw * (46000 + rndi(s, 14000));
    const a0 = rndi(s, 65536);
    spec(s, 0, KA, E_TAPER, 230, cx, R + 3, R, a0, span, 0, 0, 0);
    s.gn = 1;
    if (rndi(s, 100) < 30) {
      const dx = cx + (rndi(s, 2) ? R + 6 : -R - 6);
      const dy = 4 + rndi(s, R);
      dotAt(s, 1, dx, dy, 1);
      s.gn = 2;
    }
    s.gk = 1;
    return 2 * R + 6;
  }
  if (r < 34) {
    // a sweep across, and now and then a shorter one against it
    const hg = 40 + rndi(s, 46);
    const flip = rndi(s, 2);
    const fx = (x) => (flip ? 64 * 16 - x : x);
    const x0 = 5 + rndi(s, 10);
    const y0 = 2 + rndi(s, hg / 3 | 0);
    const x3 = 49 + rndi(s, 10);
    const y3 = hg - 2 - rndi(s, hg / 3 | 0);
    const x1 = 18 + rndi(s, 24);
    const y1 = rndi(s, hg);
    const x2 = 22 + rndi(s, 24);
    const y2 = rndi(s, hg);
    const env = rndi(s, 100) < 62 ? E_TAPER : E_SWELL;
    spec(s, 0, KB, env, 256, fx(x0 * 16), y0 * 16, fx(x1 * 16), y1 * 16, fx(x2 * 16), y2 * 16, fx(x3 * 16), y3 * 16);
    s.gn = 1;
    if (rndi(s, 100) < 35) {
      const a0 = 30 + rndi(s, 20);
      const b0 = 2 + rndi(s, 8);
      const a3 = 8 + rndi(s, 20);
      const b3 = hg - 4 - rndi(s, 10);
      spec(s, 1, KB, E_NEEDLE, 280, fx(a0 * 16), b0 * 16, fx((a0 - 4) * 16), (b0 + (hg / 3 | 0)) * 16, fx((a3 + 6) * 16), (b3 - 8) * 16, fx(a3 * 16), b3 * 16);
      s.gn = 2;
    }
    s.gk = 2;
    return hg;
  }
  return planGlyph(s);
}

// a line looping down the sheet in loops wider than the brush, open more often than closed
function planLine(s) {
  const hg = 80 + rndi(s, 36);
  const r0 = 112 + rndi(s, 112); // the loops' radius, 1/16 LED
  const pitch = 380 + rndi(s, 320); // how far it goes down a turn, 1/16 LED
  const sway = 3 + rndi(s, 6); // in LEDs
  let room = 27 - ((r0 * 5) >> 6) - sway;
  if (room < 0) room = 0;
  const x0 = 32 + rndi(s, 2 * room + 1) - room;
  const ph = rndi(s, 65536);
  spec(s, 0, KL, E_LINE, 256, x0, 2, hg - 4, r0, pitch, ph, sway, 0);
  s.gn = 1;
  s.gk = 5;
  return hg;
}

function gesture(s) {
  s.ng++;
  const r = s.reach;
  const wb = r < 0 ? -r : 0, wl = r > 0 ? r : 0, wm = 300 - (r < 0 ? -r : r);
  const pick = rndi(s, wb + wl + wm);
  let hg = pick < wb ? planBars(s) : pick < wb + wm ? planMixed(s) : planLine(s);
  if (hg > 118) hg = 118;
  s.gh = hg;
  s.gi = 0;
  // it is written just below what is already on the sheet. The sheet is pulled up until the
  // gesture's top is in the lower third of the panel, and the rest is written with the sheet
  // following the brush up, so what was written before stays in view
  let ys = H - 4 - hg - rndi(s, 3);
  if (ys < YTOP) ys = YTOP;
  const gap = 5 + rndi(s, 8);
  s.gy = s.inkBot + gap;
  s.low = s.gy;
  s.gx0 = W;
  s.gx1 = -1;
  const need = s.gy - s.top - ys;
  if (rndi(s, 100) < 94 || spent(s)) dip(s);
  if (need > 0) {
    s.ph = P_PULL;
    s.p0 = s.top;
    s.pd = need;
    s.pt = 0;
    s.pdur = 40 + need;
  } else {
    s.ph = P_WAIT;
    s.wait = 10;
  }
}

function next(s) {
  if (s.gi >= s.gn) {
    gesture(s);
    return;
  }
  // bars take a dip every two or three, and any stroke one when the brush is spent
  if (s.gi > 0 && ((s.gk === 0 && rndi(s, 100) < 40) || spent(s))) dip(s);
  build(s, s.gi);
  s.gi++;
  s.ph = P_STROKE;
}

// the sheet's rows are counted from its first, and every 2^20 rows the count starts again a
// whole number of rings back, so the numbers stay small however long it runs
const REBASE = 1 << 20;
// the seal is pressed beside the gesture just written, on whichever side has room, level with
// its lower part. With no room beside, it goes under one of its corners, and the next gesture
// starts below the seal
function stamp(s) {
  const half = (s.wmx >> 9) + 2;
  const right = s.gx1 + half + 2, left = s.gx0 - half - 2 - SZ;
  const canR = right + SZ <= W - 2, canL = left >= 2;
  let row, x;
  if (canR || canL) {
    const pickR = canR && (!canL || rndi(s, 2) === 1);
    x = pickR ? right : left;
    row = s.inkBot - SZ - 6 - rndi(s, 8);
    if (row < s.top + 2) row = s.top + 2;
  } else {
    x = rndi(s, 2) ? s.gx1 - SZ + 1 : s.gx0;
    if (x < 2) x = 2;
    if (x > W - 2 - SZ) x = W - 2 - SZ;
    row = s.inkBot - 3;
    s.inkBot = row + SZ + 2;
  }
  const k = s.ns & (NSEAL - 1);
  s.SR[k] = row;
  s.SX[k] = x;
  s.SS[k] = rnd(s) & 0xfff;
  s.SU[k] = 1;
  s.ns++;
}

function rebase(s) {
  for (let k = 0; k < NSEAL; k++) s.SR[k] -= REBASE;
  s.top -= REBASE;
  s.gen -= REBASE;
  s.inkBot -= REBASE;
  s.gy -= REBASE;
  s.low -= REBASE;
  s.by -= REBASE;
  s.p0 -= REBASE;
  for (let i = 0; i < s.pn; i++) s.PY[i] -= REBASE << 8;
}

function tick(s) {
  s.T++;
  if (s.top >= REBASE) rebase(s);
  if (s.ph === P_PULL) {
    s.pt++;
    let i = ((s.pt * 64) / s.pdur) | 0;
    if (i > 64) i = 64;
    const want = s.p0 + ((s.pd * SM[i]) >> 8);
    while (s.top < want) {
      s.top++;
      fillRows(s);
    }
    if (s.pt >= s.pdur) {
      s.ph = P_WAIT;
      s.wait = 12 + rndi(s, 20);
    }
  } else if (s.ph === P_WAIT) {
    if (--s.wait <= 0) next(s);
  } else if (s.ph === P_SEAL) {
    if (--s.wait <= 0) {
      stamp(s);
      s.ph = P_WAIT;
      s.wait = 40 + rndi(s, 60);
    }
  } else {
    if (stroke(s)) {
      // where the gesture's ink reaches now
      if (s.low > s.inkBot) s.inkBot = s.low;
      s.ph = P_WAIT;
      s.wait = s.gi >= s.gn ? 50 + rndi(s, 110) : 10 + rndi(s, 26);
      // now and then, a character finished, the hand takes up the seal
      if (s.gi >= s.gn && s.gk === 3 && rndi(s, 100) < 20) {
        s.ph = P_SEAL;
        s.wait = 30 + rndi(s, 30);
      }
    } else {
      // the sheet follows a brush that comes near the panel's foot
      const ex = s.by - s.top - FOLLOW;
      if (ex > 0) {
        s.top += 1 + (ex >> 3);
        fillRows(s);
      }
    }
  }
}

// ---- the knobs ----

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
  s.reach = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  if (ni !== s.ni || !s.init) {
    s.ni = ni;
    s.nc = NCL[ni];
    s.wmx = WMX[ni];
    s.wmn = WMN[ni];
  }
  const lv = cl(kv[2], -256, 256) + 256;
  const li = lv >> 7, lf = lv & 127;
  s.l0 = li >= 4 ? LK[4] : LK[li] + (((LK[li + 1] - LK[li]) * lf) >> 7);
  const pv = cl(kv[3], -256, 256) + 256;
  const qi = pv >> 7, qf = pv & 127;
  s.pk = qi >= 4 ? PK[4] : PK[qi] + (((PK[qi + 1] - PK[qi]) * qf) >> 7);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.top = 0;
    s.gen = 0;
    fillRows(s);
    s.inkBot = 0;
    dip(s);
    s.ph = P_WAIT;
    s.wait = 1;
    // run until two gestures are on the sheet and the brush is on the paper in the third
    for (let t = 0; t < WARM; t++) {
      tick(s);
      if (s.ng >= 3 && s.ph === P_STROKE && s.pi > 3) break;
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

// ---- the picture ----

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  for (let y = 0; y < H; y++) {
    const o = ((s.top + y) & (RW - 1)) * W;
    for (let x = 0; x < W; x++) {
      const t = s.TO[o + x] >> 4, m = MIX[s.INK[o + x]];
      const pr = PAPR[t], pg = PAPG[t], pb = PAPB[t];
      display.setPixel(x, y, pr + (((INKR - pr) * m) >> 8), pg + (((INKG - pg) * m) >> 8), pb + (((INKB - pb) * m) >> 8));
    }
  }
  // the seals, drawn again over the paper they were pressed on: the paste is thinner where the
  // paper's tooth stands up, and the carved marks keep the paper's own colour
  for (let k = 0; k < NSEAL; k++) {
    if (!s.SU[k]) continue;
    const y0 = s.SR[k] - s.top;
    if (y0 <= -SZ || y0 >= H) continue;
    for (let v = 0; v < SZ; v++) {
      const y = y0 + v;
      if (y < 0 || y >= H) continue;
      const o = ((s.top + y) & (RW - 1)) * W;
      for (let u = 0; u < SZ; u++) {
        const x = s.SX[k] + u;
        let cut = 0;
        if (u > 0 && v > 0 && u < SZ - 1 && v < SZ - 1 && u !== 4 && v !== 4) {
          const iu = u < 4 ? u - 1 : u - 5, iv = v < 4 ? v - 1 : v - 5;
          const q = (v > 4 ? 2 : 0) + (u > 4 ? 1 : 0);
          const mk = MARK[(s.SS[k] >> (3 * q)) & 7];
          cut = (mk >> (iv * 3 + iu)) & 1;
        }
        const tt = s.TO[o + x], t = tt >> 4, m = MIX[s.INK[o + x]];
        let pr = PAPR[t], pg = PAPG[t], pb = PAPB[t];
        if (!cut) {
          const w = 192 + (tt >> 2);
          pr += ((SEALR - pr) * w) >> 8;
          pg += ((SEALG - pg) * w) >> 8;
          pb += ((SEALB - pb) * w) >> 8;
        }
        display.setPixel(x, y, pr + (((INKR - pr) * m) >> 8), pg + (((INKG - pg) * m) >> 8), pb + (((INKB - pb) * m) >> 8));
      }
    }
  }
}
