// ===== Patternflow pattern =====
// Title:   Hot Ice
// Family:  supercooled
// Idea:    A shallow tray of melted sodium acetate, cooled far below its freezing point, stays clear as water until something touches it, then white needles race out from the touch and freeze the pool in a few seconds, each needle lit amber by a lamp on one side or blue by a window on the other according to which way it points, while warm spots wandering under the tray melt holes back into clear liquid that, once it has cooled, waits for the next touch.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 560; the sodium acetate trihydrate of reusable hand warmers ("hot ice"), which stays liquid far below its 58 C melting point until a seed crystal starts it, and the needle spherulites a crystal front grows in an undercooled melt
// Round:   560
// ===============================
// @matrix 64x128
// @knobs Habit=-1..1, Seeds=0..4, Undercool=-1..1, Thaw=-1..1
//
// Knob 1: Habit. The shape the crystals grow in. At -1 long single needles in wide sharp spokes that shoot far ahead of the front; at the opening fans of needles that split as they spread; at 1 the fan hardly splits and grows broad blades, each a ridge with one face turned to the lamp and the other to the window.
// Knob 2: Seeds. How many fingertips touch the pool at once: one, two, three, five or eight, so a touch grows one wide star or a mosaic of small ones that meet along their seams.
// Knob 3: Undercool. How far below its melting point the liquid is. At -1 the front creeps about eight LEDs a second with blunt tips; at the opening it runs about twenty-five a second with bundles of needles a little ahead; at 1 it crosses the tray in about a second with long needles out in front, and specks of dust start crystals of their own.
// Knob 4: Thaw. How hard the warm plate under the tray works. At -1 it opens a few small holes slowly and they stand black a long while before a touch; at the opening it melts holes, lets them cool, and a touch freezes them again about every ten seconds; at 1 holes open often and glow a long while, and the tray melts and freezes about twice as often.
//
// The picture. A tray seen from above, lit from the side so the clear liquid is black. A crystal is a fan of needles from the point it started, its needles doubling every time the fan doubles its radius so each stays two to five LEDs wide. A needle lying across the lamp's light glows amber and one lying across the window's glows blue, so every fan is split into warm and cold quarters, and the quarters turn as the lamp swings slowly and the window dims when cloud passes. Fresh frost is white for a moment as the front goes by. Two fans that meet leave a dark seam. Frost that is warming goes thin and dark before it melts, liquid still warm from the plate glows a dull red that fades as it cools, and only black liquid can freeze.
//
// The motion. When about a sixth of the tray is black liquid a hand touches it, and the front runs out from each fingertip, round in open liquid with bundles of needles a little ahead, and stops at frost and at warm liquid, which freezes from the frost's edge once it has cooled. Three warm spots wander under the tray, and a thermostat switches the plate on and off at uneven times, so holes open, grow, merge and cool. Now and then someone knocks the tray and a dozen crystals start at once. It opens with half the tray melted and cooled, and the first touch lands at 1.7 seconds.
//
// The device twin, hot-ice.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const CW = 32, CH = 64, NC = CW * CH; // the pool is grown and melted in 2 x 2 LED cells
const TICK = 33333; // 30 ticks a second
const WARM = 900; // ticks run before the first frame
const NG = 64; // crystal slots; 0 in a cell means liquid
const NBK = 256; // ticks the front can be scheduled ahead
const HOT = 120; // liquid at or above this heat is not undercooled and will not freeze
const SEEDN = [1, 2, 3, 5, 8];
const NSP = 3; // warm spots under the tray
const NBX = [1, -1, 0, 0, 1, -1, 1, -1];
const NBY = [0, 0, 1, -1, 1, 1, -1, -1];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// atan over the first octant by ratio small / large in Q8, in 4096ths of a turn
const AT = new Int32Array(257);
for (let r = 0; r <= 256; r++) AT[r] = (512 * r + ((178 * r * (256 - r)) >> 8)) >> 8;
// the angle of (dx, dy) in 4096ths of a turn, 0 along +x and growing toward +y
function ang(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? AT[idiv(ay * 256, ax)] : 1024 - AT[idiv(ax * 256, ay)];
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
const hsh = (a, b) => {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ b;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

// the level of a fan by distance from its centre in LEDs: it doubles its needles at 4, 8, 16, 32, 64 and 128
const LV = new Int32Array(256);
for (let d = 0; d < 256; d++) { let l = 0; while (l < 6 && (4 << l) <= d) l++; LV[d] = l; }
// how many needles a fan has at level l: five doubled at each level, and at Habit above 0 fewer and broader, never under three
function nk(l, k1) {
  const n = 5 << l;
  if (k1 <= 0) return n;
  const m = (n * (256 - ((k1 * 208) >> 8))) >> 8;
  return m < 3 ? 3 : m;
}
// across a needle, 0 at its edges and 256 on its axis
const TRI = new Int32Array(256);
for (let f = 0; f < 256; f++) { const u = (f < 128 ? f : 255 - f) * 2; TRI[f] = 256 - (((256 - u) * (256 - u)) >> 8); }
// how far a needle leads the front, by its draw: most a little, a few far
const LEAD = new Int32Array(256);
for (let h = 0; h < 256; h++) LEAD[h] = (h * h) >> 8;
// the white of fresh frost by its age in ticks
const FL = new Int32Array(64);
for (let a = 0; a < 64; a++) FL[a] = (255 * (64 - a) * (64 - a)) >> 12;
// frost settling over half a minute, by age in sixteen-tick steps
const SET = new Int32Array(64);
for (let a = 0; a < 64; a++) SET[a] = 256 - ((a * 66) >> 6);
// the plate under the tray is warmest in the middle and cool at the rim, Q8
const EB = new Int32Array(NC);
for (let c = 0; c < NC; c++) {
  const tx = SIN[((c & 31) * 2 + 1) * 8] >> 6, ty = SIN[((c >> 5) * 2 + 1) * 4] >> 6;
  EB[c] = (tx * ty) >> 8;
}
// a warm spot's bump by distance squared over its radius squared, Q8
const GB = new Int32Array(257);
for (let i = 0; i <= 256; i++) { const v = 256 - i; GB[i] = (v * v * v) >> 16; }

function newState() {
  return {
    init: 0, acc: 0, now: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    G: new Uint8Array(NC), SK: new Uint8Array(NC), HT: new Uint8Array(NC), MT: new Uint8Array(NC), FT: new Int32Array(NC),
    SA: new Int32Array(NC), SG: new Uint8Array(NC), SB: new Int16Array(NC).fill(-1),
    NX: new Int16Array(NC), PV: new Int16Array(NC), TMP: new Int16Array(NC), HD: new Int16Array(NBK).fill(-1),
    P: new Uint16Array(NPX), D: new Uint8Array(NPX), SV: new Uint8Array(NPX), FF: new Uint8Array(NPX), lk: -999,
    gx: new Int32Array(NG), gy: new Int32Array(NG), t0: new Int32Array(NG), gv: new Int32Array(NG),
    ga: new Int32Array(NG), gh: new Uint32Array(NG), go: new Int32Array(NG), cnt: new Int32Array(NG), gq: new Int32Array(NG),
    gp: 0,
    spX: new Int32Array(NSP), spY: new Int32Array(NSP), cX: new Int32Array(NSP), cY: new Int32Array(NSP),
    aX: new Int32Array(NSP), aY: new Int32Array(NSP), fX: new Int32Array(NSP), fY: new Int32Array(NSP),
    pX: new Int32Array(NSP), pY: new Int32Array(NSP), sR: new Int32Array(NSP),
    therm: 0, thOn: 0, thT: 0, touchT: 0, knockT: 0, nLiq: 0, nFr: 0,
    CR: new Int32Array(256), CG: new Int32Array(256), CB: new Int32Array(256), TE: new Int32Array(256), ST: new Int32Array(256),
  };
}

function unlink(s, c) {
  const b = s.SB[c];
  if (b < 0) return;
  const p = s.PV[c], n = s.NX[c];
  if (p >= 0) s.NX[p] = n; else s.HD[b] = n;
  if (n >= 0) s.PV[n] = p;
  s.SB[c] = -1;
}
function link(s, c, b) {
  const h = s.HD[b];
  s.NX[c] = h;
  s.PV[c] = -1;
  if (h >= 0) s.PV[h] = c;
  s.HD[b] = c;
  s.SB[c] = b;
}
// put cell c on crystal g's front at time arr, in sixteenths of a tick, unless a front reaches it sooner;
// SB is the cell's bucket, -1 when it is not waiting and -2 while this tick's list is walked
function schedule(s, c, g, arr) {
  const sb = s.SB[c];
  if (sb !== -1) {
    if (arr >= s.SA[c]) return;
    s.gq[s.SG[c]]--;
    if (sb >= 0) unlink(s, c);
  }
  s.SA[c] = arr;
  s.SG[c] = g;
  s.gq[g]++;
  if (sb === -2) return;
  let due = arr >> 4;
  if (due < s.now) due = s.now;
  if (due - s.now > NBK - 1) due = s.now + NBK - 1;
  link(s, c, due & (NBK - 1));
}

// the time crystal g's needle takes to grow a step at (dx, dy) from its start, d from it, Q8 of the round
// front's: most needles a little faster, a few far faster
function lead(s, g, dx, dy, d) {
  const a = (ang(dx, dy) + s.go[g]) & 4095;
  const dl = d >> 4;
  // a needle keeps the lead of the bundle it split from, so a fast bundle shoots out as one arm
  const lv = LV[dl > 255 ? 255 : dl];
  const l = lv < 3 ? lv : 3;
  const k = (a * nk(l, s.k1)) >> 12;
  return 256 - ((s.ga[g] * LEAD[hsh((s.gh[g] + l * 7919) >>> 0, k) & 255]) >> 8);
}

// a frozen LED's needle: its shade, 136 to 255, and where across the needle it lies, 0 to 255
function paint(s, i, g) {
  const a = (s.P[i] + s.go[g]) & 4095, l = LV[s.D[i]];
  const u = a * nk(l, s.k1);
  s.FF[i] = (u >> 4) & 255;
  s.SV[i] = 136 + (hsh((s.gh[g] + l * 7919) >>> 0, u >> 12) & 119);
}
// Habit changes the needles of all the frost already grown
function repaint(s) {
  for (let c = 0; c < NC; c++) {
    const g = s.G[c];
    if (g === 0) continue;
    const i = (c >> 5) * 2 * W + (c & 31) * 2;
    paint(s, i, g);
    paint(s, i + 1, g);
    paint(s, i + W, g);
    paint(s, i + W + 1, g);
  }
}

function freeze(s, c, g) {
  s.G[c] = g;
  s.FT[c] = s.now;
  s.cnt[g]++;
  const cx = c & 31, cy = c >> 5;
  for (let j = 0; j < 4; j++) {
    const x = cx * 2 + (j & 1), y = cy * 2 + (j >> 1);
    const dx = (x << 4) + 8 - s.gx[g], dy = (y << 4) + 8 - s.gy[g];
    const i = y * W + x;
    s.P[i] = ang(dx, dy);
    const d = isqrt(dx * dx + dy * dy) >> 4;
    s.D[i] = d > 255 ? 255 : d;
    paint(s, i, g);
  }
  // a cell melts at a heat set by the needle it lies on, so the gaps between needles go first
  {
    const i = cy * 2 * W + cx * 2 + 1;
    const a = (s.P[i] + s.go[g]) & 4095, l = LV[s.D[i]];
    const k = (a * nk(l, s.k1)) >> 12;
    s.MT[c] = 150 + ((hsh((s.gh[g] + l * 7919) >>> 0, k) & 127) * 105 >> 7);
  }
  // a cell's front time is the later of the round front's and this cell's plus the hop along its needle
  const ho = idiv(8192, s.gv[g]), hd = idiv(11584, s.gv[g]);
  const t0 = s.t0[g] << 4, sa = s.SA[c];
  for (let j = 0; j < 8; j++) {
    const nx = cx + NBX[j], ny = cy + NBY[j];
    if (nx < 0 || nx >= CW || ny < 0 || ny >= CH) continue;
    const n = ny * CW + nx;
    if (s.G[n] !== 0) continue;
    // warm liquid holds the front back, and freezes from this crystal once it cools
    if (s.HT[n] >= HOT) { s.SK[n] = g; continue; }
    const dx = ((nx * 2 + 1) << 4) - s.gx[g], dy = ((ny * 2 + 1) << 4) - s.gy[g];
    const d = isqrt(dx * dx + dy * dy);
    const kf = lead(s, g, dx, dy, d);
    let arr = t0 + idiv(d * kf, s.gv[g]);
    const hop = sa + (((j < 4 ? ho : hd) * kf) >> 8);
    if (arr < hop) arr = hop;
    schedule(s, n, g, arr);
  }
}

// the cells whose tick has come, and any a fast front reaches within the same tick
function front(s) {
  const b = s.now & (NBK - 1);
  for (;;) {
    let n = 0;
    for (let c = s.HD[b]; c >= 0; c = s.NX[c]) { s.TMP[n++] = c; s.SB[c] = -2; }
    if (n === 0) break;
    s.HD[b] = -1;
    for (let j = 0; j < n; j++) {
      const c = s.TMP[j];
      s.SB[c] = -1;
      const g = s.SG[c];
      if ((s.SA[c] >> 4) > s.now) {
        let due = s.SA[c] >> 4;
        if (due - s.now > NBK - 1) due = s.now + NBK - 1;
        link(s, c, due & (NBK - 1));
      } else {
        s.gq[g]--;
        if (s.G[c] === 0 && s.HT[c] < HOT) freeze(s, c, g);
      }
    }
  }
}

// how fast a front runs, Q8 LEDs a tick, and how far its needles lead, Q8
function speed(k3) {
  return k3 <= 0 ? 64 + (((k3 + 256) * 128) >> 8) : 192 + ((k3 * 768) >> 8);
}
function leadAmp(k1, k3) {
  const base = 96 + (((k3 + 256) * 128) >> 9);
  const a = (base * (256 - ((k1 * 96) >> 8))) >> 8;
  return a > 224 ? 224 : a;
}

// a crystal starts in cell c after delay ticks, its front at vm/256 of the usual speed
function seed(s, c, delay, vm) {
  let g = 0;
  for (let j = 0; j < NG - 1; j++) {
    const q = 1 + ((s.gp + j) % (NG - 1));
    if (s.cnt[q] === 0 && s.gq[q] === 0) { g = q; break; }
  }
  if (g === 0) return;
  s.gp = g;
  s.gx[g] = (((c & 31) * 2) << 4) + rndi(32);
  s.gy[g] = (((c >> 5) * 2) << 4) + rndi(32);
  s.t0[g] = s.now + delay;
  s.gv[g] = (speed(s.k3) * vm) >> 8;
  s.ga[g] = leadAmp(s.k1, s.k3);
  s.gh[g] = rnd32();
  s.go[g] = rndi(4096);
  schedule(s, c, g, (s.now + 1 + delay) << 4);
}

// n crystals at cool liquid cells, the first now and the rest a moment later
function touch(s, n, vm) {
  for (let j = 0; j < n; j++) {
    let c = -1;
    for (let t = 0; t < 48; t++) {
      const q = rndi(NC);
      if (s.G[q] === 0 && s.HT[q] < HOT && s.SB[q] < 0) { c = q; break; }
    }
    if (c < 0) continue;
    seed(s, c, j === 0 ? 0 : rndi(10), vm);
  }
}

// the plate: warm spots wander, the thermostat cycles, the cells warm and cool, frost melts
function heat(s) {
  const k4 = s.k4;
  if (--s.thT <= 0) {
    s.thOn ^= 1;
    s.thT = s.thOn ? 60 + rndi(200) + (((256 - k4) * 100) >> 9) : 150 + rndi(270) - (((k4 + 256) * 40) >> 9);
  }
  const target = s.thOn ? 256 : 0;
  s.therm += (target - s.therm) >> 4;
  const amp = 90 + (((k4 + 256) * 42) >> 9); // the plate's heat a tick, Q12 over 256
  for (let k = 0; k < NSP; k++) {
    s.pX[k] += s.fX[k];
    s.pY[k] += s.fY[k];
    s.spX[k] = s.cX[k] + ((s.aX[k] * sinq(s.pX[k] >> 8)) >> 14);
    s.spY[k] = s.cY[k] + ((s.aY[k] * sinq(s.pY[k] >> 8)) >> 14);
  }
  const rr = 8 + (((k4 + 256) * 6) >> 9); // spot radius in cells
  const ir = idiv(65536, rr * rr), lim = rr * rr * 256;
  const gain = (amp * s.therm) >> 8;
  const base = 40 + (((k4 + 256) * 110) >> 9); // the whole plate warms too, more slowly
  let liq = 0, fr = 0;
  for (let c = 0; c < NC; c++) {
    const cx = ((c & 31) << 4) + 8, cy = ((c >> 5) << 4) + 8;
    let w = (base * EB[c]) >> 8;
    for (let k = 0; k < NSP; k++) {
      const dx = cx - s.spX[k], dy = cy - s.spY[k];
      const d2 = dx * dx + dy * dy;
      if (d2 < lim) w += GB[(d2 * ir) >> 16];
    }
    let h = s.HT[c] + ((w * gain + (((s.now + c * 7) & 15) << 8)) >> 12) - 2;
    h = h < 0 ? 0 : h > 255 ? 255 : h;
    const g = s.G[c];
    if (g !== 0 && h >= s.MT[c]) {
      s.G[c] = 0;
      s.SK[c] = 0;
      s.cnt[g]--;
      h = 255;
    }
    s.HT[c] = h;
    if (s.G[c] !== 0) fr++;
    else if (h < HOT) {
      liq++;
      const k = s.SK[c];
      if (k !== 0) {
        s.SK[c] = 0;
        const x = c & 31;
        if ((x > 0 && s.G[c - 1] === k) || (x < 31 && s.G[c + 1] === k) || (c >= CW && s.G[c - CW] === k) || (c < NC - CW && s.G[c + CW] === k)) schedule(s, c, k, (s.now + 2) << 4);
      }
    }
  }
  s.nLiq = liq;
  s.nFr = fr;
}

function tick(s) {
  s.now++;
  heat(s);
  front(s);
  if (s.nLiq >= 600 && s.touchT > 50) s.touchT = 50;
  if (--s.touchT <= 0) {
    if (s.nLiq >= 320) {
      touch(s, SEEDN[(s.k2 + 128) >> 8], 256);
      s.touchT = 90 + rndi(180);
    } else s.touchT = 12;
  }
  if (--s.knockT <= 0) {
    if (s.nLiq >= 300) touch(s, 10 + rndi(8), 384);
    s.knockT = 1800 + rndi(2400);
  }
  if (s.k3 > 0 && s.nLiq >= 24 && rndi(23040) < s.k3) touch(s, 1, 256);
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
  if (s.k1 !== s.lk) { repaint(s); s.lk = s.k1; }
  if (!s.init) {
    s.init = 1;
    for (let k = 0; k < NSP; k++) {
      s.cX[k] = (8 + rndi(16)) << 4;
      s.cY[k] = (10 + rndi(44)) << 4;
      s.aX[k] = (6 + rndi(8)) << 4;
      s.aY[k] = (10 + rndi(16)) << 4;
      s.fX[k] = 70 + rndi(140);
      s.fY[k] = 70 + rndi(140);
      s.pX[k] = rnd32() >>> 14;
      s.pY[k] = rnd32() >>> 14;
    }
    s.thOn = 1;
    s.thT = 200 + rndi(200);
    s.therm = 256;
    s.touchT = 20;
    s.knockT = 1200 + rndi(2400);
    for (let t = 0; t < WARM; t++) tick(s);
    // the opening: the plate melts about half the pool, then cools it, and a touch lands a second in
    s.thOn = 1;
    s.thT = 9999;
    for (let t = 0; t < 600 && s.nFr > 1100; t++) { s.touchT = 99; tick(s); }
    s.thOn = 0;
    s.thT = 9999;
    for (let t = 0; t < 240 && s.nLiq < 700; t++) { s.touchT = 99; tick(s); }
    s.thT = 90 + rndi(60);
    s.touchT = 50;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const now = s.now;
  // the lamp on the left swings slowly; the window at the top dims as cloud passes
  const lw = (sinq(idiv((now % 1597) * 1024, 1597)) * 280) >> 14;
  const lc = 1024 + ((sinq(idiv((now % 2311) * 1024, 2311)) * 220) >> 14);
  const iw = 250;
  const ic = 200 + ((sinq(idiv((now % 1109) * 1024, 1109)) * 70) >> 14) + ((sinq(idiv((now % 677) * 1024, 677)) * 30) >> 14);
  const k1 = s.k1;
  const bw = k1 > 0 ? k1 : 0;
  const con = 256 - ((k1 * 96) >> 8);
  const edge = 120 - ((k1 * 100) >> 8);
  const cut = k1 < 0 ? ((-k1) * 180) >> 8 : 0;
  const CR = s.CR, CG = s.CG, CB = s.CB, TE = s.TE, ST = s.ST;
  for (let a = 0; a < 256; a++) {
    const sw = SIN[((a * 16 - lw) >> 2) & 1023], sc = SIN[((a * 16 - lc) >> 2) & 1023];
    const w2 = (sw * sw) >> 20, c2 = (sc * sc) >> 20;
    const mw = (((w2 * w2) >> 8) * iw) >> 8, mc = (((c2 * c2) >> 8) * ic) >> 8;
    // a needle pointing at angle a: amber from the lamp, blue from the window, and the room's grey
    CR[a] = 255 * mw + 50 * mc + 70 * 256;
    CG[a] = 160 * mw + 150 * mc + 80 * 256;
    CB[a] = 40 * mw + 255 * mc + 96 * 256;
    // dark at a needle's edges, less so for broad blades
    TE[a] = 256 - (((256 - TRI[a]) * edge) >> 8);
    // a needle's shade after Habit's contrast; below 0 only the strongest needles stand
    let sv = 196 + (((a - 196) * con) >> 8);
    sv = sv < 16 ? 16 : sv > 255 ? 255 : sv;
    if (cut > 0) { const e = sv - cut; sv = e <= 0 ? 0 : e >= 48 ? sv : (sv * e) / 48 | 0; }
    ST[a] = sv;
  }
  const G = s.G, HT = s.HT, FT = s.FT, P = s.P, SV = s.SV, FF = s.FF;
  for (let cy = 0; cy < CH; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      const c = cy * CW + cx;
      const g = G[c];
      const ht = HT[c];
      if (g === 0) {
        // liquid still warm from the plate glows a dull amber and cannot freeze; cooled, it is black
        const warm = ht > 96 ? ht - 96 : 0;
        const wr = 2 + ((warm * 72) >> 8), wg = 4 + ((warm * 22) >> 8), wb = 10 - ((warm * 8) >> 8);
        for (let j = 0; j < 4; j++) {
          const x = cx * 2 + (j & 1), y = cy * 2 + (j >> 1);
          const sheen = (x + ((127 - y) >> 1)) >> 4;
          display.setPixel(x, y, wr, wg + (sheen >> 1), wb + sheen);
        }
        continue;
      }
      const age = now - FT[c];
      const ag = age >> 4;
      // warming frost goes thin, and frost settles from white to its colour over half a minute
      const cf = ((256 - ((ht * 3) >> 2)) * SET[ag > 63 ? 63 : ag]) >> 8;
      const fl = age < 63 ? FL[age] : 0;
      // a dark seam where two crystals meet
      const nr = cx < CW - 1 ? G[c + 1] : 0, nd = cy < CH - 1 ? G[c + CW] : 0;
      const sr = nr !== 0 && nr !== g, sd = nd !== 0 && nd !== g;
      for (let j = 0; j < 4; j++) {
        const x = cx * 2 + (j & 1), y = cy * 2 + (j >> 1);
        const i = y * W + x;
        const f = FF[i];
        const sv = ST[SV[i]];
        const ln = (sv * TE[f]) >> 8;
        const lum = (ln * cf) >> 8;
        // a broad blade is a ridge: one face turned toward the lamp, the other toward the window
        const ld = bw > 0 ? (P[i] + (((f < 128 ? -560 : 560) * bw) >> 8)) & 4095 : P[i];
        const q = ld >> 4;
        let r = (lum * CR[q]) >> 16, gg = (lum * CG[q]) >> 16, b = (lum * CB[q]) >> 16;
        if (fl > 0) {
          // fresh frost: the needles go white for a moment as the front passes
          const wl = 40 + ln;
          r += ((wl - r) * fl) >> 8;
          gg += ((wl + 8 - gg) * fl) >> 8;
          b += ((wl + 20 - b) * fl) >> 8;
        }
        if (((j & 1) && sr) || ((j & 2) && sd)) { r = (r * 160) >> 8; gg = (gg * 160) >> 8; b = (b * 160) >> 8; }
        display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
      }
    }
  }
}
