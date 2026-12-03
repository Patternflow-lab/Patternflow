// ===== Patternflow pattern =====
// Title:   Swirl Marks
// Family:  swirlmarks
// Idea:    Dark metallic paint seen close under one wandering point lamp, where every fine scratch glints only at the spot where it runs square to the line from the highlight, so a surface of random scratches lights up in arcs round the highlight, and other ways of marking it light up as comets, a bar, a streak or an X.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The glint rule of scratch holograms, a scratch shines where its tangent is square to the eye and the lamp (William J. Beaty, hand-drawn holograms, 1995, year from memory); the surface, the marks, the pad and the drawing original, pattern round 337
// Round:   337
// ===============================
// @matrix 64x128
// @knobs Finish=0..4, Wear=0..4, Lamp=0..1, Pad=0..1
//
// Knob 1: Finish. What kind of marks the surface takes, and so what shape the glints make: at 0, the opening, random wash scratches whose glints stand in rings round the highlight; at 1 arcs swirled round four drifting buffer centres, which glint as comets and butterflies pointing at the highlight with a faint rainbow edge; at 2 rings turned about one fixed centre, which glint as one bar through that centre and the highlight; at 3 a straight brushed grain, which glints as one streak across the grain; at 4 crosshatch at 60 degrees, which glints as an X. Between whole numbers new marks are drawn from both neighbours in proportion.
// Knob 2: Wear. How fast new marks come, from 20 LED of scratch a second at 0 (a nearly clean surface with a few glints) through 180 at the opening 2 to 1620 at 4, where the halo is solid with glints and every mark is soon cut by newer ones.
// Knob 3: Lamp. The lamp's height, which also breathes a little on a 72 s clock: at 0, the opening, a hard highlight about 3 LED in radius and glints that fall to half strength 20 LED from it; at 1 a soft highlight about 25 LED in radius, glints at half strength still 90 LED out and a broad sheen over the whole panel.
// Knob 4: Pad. How often and how wide a polishing pad passes and wipes the marks from its path: at the opening 0.06 a pad 7 LED wide about every 28 s, at 1 one 24 LED wide every 1.5 s or so, leaving clean lanes that new marks fill again and a short milky trail.
//
// The surface. Every LED holds the direction of the newest mark across it (256 steps to a half turn) and how deep it is. A mark is a stroke 2 LED wide drawn in half-LED steps: a short straight or gently bent line, an arc about a centre, or a long straight line of the grain. Depth fades away over 45 s, new marks fade in over 0.4 s, and a new mark crossing an old one takes its LEDs.
//
// The light. The lamp's reflection wanders on six clocks (13.7, 19.3, 37, 53, 215 and 253 s). For each LED the angle and distance to it come from an octant arctangent with a reciprocal table; a mark glints by how near its direction is to square with that angle, through a profile 14 degrees either side of square, widened near the highlight so no glint there is under 4 LED long, times a falloff set by the lamp height. Under it the paint (midnight blue, black cherry, bottle green and aubergine, each turning into the next over 77 s, so the four come round in about 5 minutes) carries a soft gradient that turns on an 81 s clock and swells on a 116 s one, a broad sheen round the highlight and metal flake in 2 by 2 LED cells that shimmer as the lamp moves.
//
// Time and chance. The surface steps 30 times a second. At the start 45 s of marks and pad passes are laid down at once, each mark already as faded as its age, so the opening is a surface already worn. Each mark takes six 32-bit draws, a pad pass three and each wait one. Everything is integer on tables built at load, so the device twin, swirl-marks.h, drawing esp_random() where this draws Math.random(), matches it frame for frame.

const W = 64;
const H = 128;
const N = W * H;
const STEP_US = 33333;
const PRIME = 1350; // steps laid down at the start, 45 s
const DEC16 = 12371; // depth lost a step, Q16: 255 in 45 s
const FADE = 20; // depth gained a step while a new mark fades in
const PAD_SPEED = 5461; // Q12 LED a step, 40 LED a second
const PAD_WOB = 1365; // the pad's wobble, 1.6 s a swing
const NR = 368; // distance tables, half LED (the farthest LED is under 362)
const FMAX = 2048; // LEDs fading in at once, at most

// sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}
// arctangent of t/256 for t = 0..256, in 4096 steps a turn (0..512), from the tangent of the sine table
const ATAN = new Int32Array(257);
{
  const TQ = new Int32Array(129);
  for (let a = 0; a <= 128; a++) TQ[a] = ((SIN[a] * 65536) / SIN[256 - a]) | 0;
  let a = 0;
  for (let t = 0; t <= 256; t++) {
    const v = t << 8;
    while (a < 127 && TQ[a + 1] <= v) a++;
    const span = TQ[a + 1] - TQ[a];
    ATAN[t] = a * 4 + ((((v - TQ[a]) * 8 + span) / (2 * span)) | 0);
  }
}
// 65536 / m, and 16 sqrt(256^2 + t^2) for the distance along an octant
const RECIP = new Int32Array(512);
for (let m = 1; m < 512; m++) RECIP[m] = (65536 / m) | 0;
const SEC = new Int32Array(257);
{
  let r = 4096;
  for (let t = 0; t <= 256; t++) {
    const n = (65536 + t * t) * 256;
    while ((r + 1) * (r + 1) <= n) r++;
    SEC[t] = r;
  }
}
// glint profile across the angle from square, 0..127, flat-topped
const PROF = new Int32Array(128);
for (let u = 0; u < 128; u++) {
  const c = (16384 - u * u) >> 6;
  PROF[u] = (c * c * 255) >> 16;
}
// the profile's width: 20 steps (14 degrees) either side of square, widened near the highlight so a glint is never under 4 LED long
const KR = new Int32Array(NR);
for (let r = 0; r < NR; r++) {
  const k = ((2048 * r + 163) / 326) | 0;
  KR[r] = k < 51 ? 51 : k > 102 ? 102 : k;
}
// how deep a mark reads: an old mark keeps most of its glint and goes at the end
const SC = new Int32Array(256);
for (let v = 0; v < 256; v++) SC[v] = 255 - (((255 - v) * (255 - v)) >> 8);
// flake: a wide soft bump on the angle between a flake's tilt and the lamp
const FP = new Int32Array(129);
for (let a = 0; a <= 128; a++) {
  const c = a >= 22 ? 0 : (((484 - a * a) * 256) / 484) | 0;
  FP[a] = (c * c) >> 8;
}
// flake cells of 2 by 2 LED: a tilt and a small fixed level each
const FO = new Uint8Array(2048);
const FS = new Int32Array(2048);
for (let b = 0; b < 2048; b++) {
  let h = Math.imul(b + 1, 0x9e3779b1) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x85ebca77) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  FO[b] = h & 255;
  FS[b] = ((((h >>> 8) & 255) * 45) >> 8) - 22;
}
// the faint rainbow across a buffer arc's glint, three parts white
const HT = new Uint8Array(256 * 3);
for (let k = 0; k < 256; k++) {
  const p = (k * 1280) >> 8;
  const seg = p >> 8, f = p & 255;
  let r, g, b;
  if (seg === 0) { r = 255; g = f; b = 0; }
  else if (seg === 1) { r = 255 - f; g = 255; b = 0; }
  else if (seg === 2) { r = 0; g = 255; b = f; }
  else if (seg === 3) { r = 0; g = 255 - f; b = 255; }
  else { r = f >> 1; g = 0; b = 255; }
  HT[k * 3] = (765 + r) >> 2;
  HT[k * 3 + 1] = (765 + g) >> 2;
  HT[k * 3 + 2] = (765 + b) >> 2;
}
// the paint: midnight blue, black cherry, bottle green, aubergine
const PAL = [14, 28, 92, 90, 10, 36, 10, 72, 46, 58, 18, 84];
const HK = [23, 17, 19, 29, 13, 31, 26, 15]; // the buffer centres' clocks
const SX = 129024, SY = 204800; // the turned finish's centre, (31.5, 50) in Q12

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false,
    // the newest mark on each LED (direction, depth it fades in to, depth shown), the one under it, and flags:
    // bit 0 the newest is a buffer arc, bit 1 the one under it is, bit 2 it is fading in, bits 3..7 the pad's trail
    dir: new Uint8Array(N), tgt: new Uint8Array(N), str: new Uint8Array(N), dir1: new Uint8Array(N), str1: new Uint8Array(N), fl: new Uint8Array(N),
    fade: new Uint16Array(FMAX), nfade: 0,
    fq: 0, wq: 512, lq: 0, pq: 15, cov: 0, acc: 0, burst: 0, fast: 0, dacc: 0, sacc: 0,
    padOn: 0, padWait: 0, padX: 0, padY: 0, padB: 0, padW: 0, padC: 0, padN: 0, padR8: 768,
    grain: 0, hcx: new Int32Array(4), hcy: new Int32Array(4),
    oG: 0x2c000000, oGw: 0x5a3c0000, hc: new Uint32Array([0x0, 0x40000000, 0x9e000000, 0x31000000, 0x5d000000, 0xc7000000, 0xe2000000, 0x77000000]),
    oPx1: 0x18000000, oPx2: 0x7a000000, oPy1: 0x00000000, oPy2: 0xb3000000, oPx3: 0x50000000, oPy3: 0xe0000000, oLh: 0, oC: 0, oGr: 0x6e000000, oGa: 0x9c000000,
    lastL: -1, ENV: new Int32Array(NR), FEN: new Int32Array(NR), HIL: new Int32Array(NR), SHE: new Int32Array(NR), PR: new Int32Array(NR), PG: new Int32Array(NR), PB: new Int32Array(NR), FV: new Int32Array(32),
  };
}

// the angle of (dx, dy) in 4096 steps a turn, |dx| and |dy| under 512
function ang(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const mx = ax >= ay ? ax : ay, mn = ax >= ay ? ay : ax;
  let a = ATAN[(mn * RECIP[mx]) >> 8];
  if (ay > ax) a = 1024 - a;
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = -a;
  return a & 4095;
}

// one dab of a mark at (X, Y) in Q12: two LEDs across the stroke, so the stroke is 2 LED wide at any angle
function put(st, X, Y, d8, s, holo, inst) {
  const flat = d8 < 64 || d8 >= 192;
  const x0 = flat ? X >> 12 : (X - 2048) >> 12, y0 = flat ? (Y - 2048) >> 12 : Y >> 12;
  for (let j = 0; j < 2; j++) {
    const x = flat ? x0 : x0 + j, y = flat ? y0 + j : y0;
    if (y < 0 || y >= H || x < 0 || x >= W) continue;
    {
      const p = y * W + x;
      const e = ((st.dir[p] - d8 + 128) & 255) - 128;
      if (e > 10 || e < -10) {
        // a crossing: the mark that was on top goes under, the one under it is lost
        if (st.tgt[p]) {
          st.dir1[p] = st.dir[p];
          st.str1[p] = st.str[p];
          st.fl[p] = (st.fl[p] & 0xfd) | ((st.fl[p] & 1) << 1);
        }
        st.str[p] = 0;
      }
      st.dir[p] = d8;
      st.tgt[p] = s;
      st.fl[p] = (st.fl[p] & 0xfe) | holo;
      if (inst || st.str[p] > s) st.str[p] = s;
      else if (st.str[p] < s && !(st.fl[p] & 4)) {
        // fading in: on the list until it gets there
        if (st.nfade < FMAX) {
          st.fade[st.nfade++] = p;
          st.fl[p] |= 4;
        } else st.str[p] = s;
      }
    }
  }
}

// a stroke of n half-LED steps from (X, Y), heading h (65536 a turn) turning dh a step
function stroke(st, X, Y, h, dh, n, s, holo, inst) {
  for (let k = 0; k < n; k++) {
    const a = h >>> 6;
    put(st, X, Y, (h & 32767) >> 7, s, holo, inst);
    X += SIN[(a + 256) & 1023] >> 3;
    Y += SIN[a] >> 3;
    h = (h + dh) & 65535;
  }
}

// an arc about (cx, cy) of radius rho8 (Q8 LED), starting at angle al, n half-LED steps at most a full turn
function arc(st, cx, cy, rho8, al, n, s, holo, inst) {
  const dh = ((5215 * 256 + (rho8 >> 1)) / rho8) | 0;
  const most = (65536 / dh) | 0;
  if (n > most) n = most;
  const a = al >>> 6;
  stroke(st, cx + ((SIN[(a + 256) & 1023] * rho8) >> 10), cy + ((SIN[a] * rho8) >> 10), (al + 16384) & 65535, dh, n, s, holo, inst);
  return n;
}

// a new mark of the finish the knob asks for; age is how many steps ago it was made (0 now). Returns its half-LED steps.
function addMark(st, age) {
  const rm = rnd32(), rs = rnd32(), ra = rnd32(), rb = rnd32(), rc = rnd32(), rd = rnd32();
  let mode = st.fq >> 8;
  const frac = st.fq & 255;
  if (frac && rm >>> 24 < frac) mode++;
  let s = 150 + (((rs >>> 24) * 105) >> 8);
  const inst = age > 0 ? 1 : 0;
  if (inst) {
    s -= (DEC16 * age) >> 16;
    if (s < 0) s = 0;
  }
  const rx = (((ra >>> 16) * 72) >> 4) - 16384, ry = (((rb >>> 16) * 136) >> 4) - 16384;
  if (mode === 0) {
    // wash: a short line, a little bent, any way at all
    const n = 16 + (((rd >>> 24) * 32) >> 8);
    stroke(st, rx, ry, rc >>> 16, ((rd >>> 16) & 255) - 128, n, s, 0, inst);
    return n;
  }
  if (mode === 1) {
    // buffer: an arc about one of four drifting centres, a little off it
    const k = ra >>> 30;
    const cx = st.hcx[k] + ((((ra >>> 16) & 255) - 128) << 4), cy = st.hcy[k] + ((((ra >>> 8) & 255) - 128) << 4);
    const rho8 = 1536 + (((rb >>> 16) * 7680) >>> 16);
    return arc(st, cx, cy, rho8, rc >>> 16, 24 + (((rd >>> 24) * 56) >> 8), s, 1, inst);
  }
  if (mode === 2) {
    // turned: an arc about the one fixed centre, radii spread evenly over the area
    const u = ra >>> 16 > rb >>> 16 ? ra >>> 16 : rb >>> 16;
    const rho8 = 512 + ((u * 18944) >>> 16);
    return arc(st, SX, SY, rho8, rc >>> 16, 20 + (((rd >>> 24) * 60) >> 8), s, 0, inst);
  }
  // brushed: long lines along the grain; crosshatch: shorter lines at 30 degrees either side of it
  let h = st.grain + ((((rc >>> 16) & 255) - 128) << 1);
  let n;
  if (mode === 3) n = 40 + (((rd >>> 24) * 100) >> 8);
  else {
    h += rc >>> 31 ? 5461 : -5461;
    n = 16 + (((rd >>> 24) * 40) >> 8);
  }
  h &= 65535;
  const a = h >>> 6;
  stroke(st, rx - ((SIN[(a + 256) & 1023] * n) >> 4), ry - ((SIN[a] * n) >> 4), h, 0, n, s, 0, inst);
  return n;
}

function padWaitSteps(st) {
  const q = 256 - st.pq;
  const tw = ((900 * q * q) >> 16) + 45;
  return (tw * (128 + (rnd32() >>> 24))) >> 8;
}

function padStart(st) {
  const ra = rnd32(), rb = rnd32(), rc = rnd32();
  st.padR8 = 768 + ((2304 * st.pq) >> 8);
  const m = (st.padR8 << 4) + 4096;
  const side = ra >>> 30, along = ra & 65535;
  let x, y;
  if (side < 2) {
    x = side ? (W << 12) + m : -m;
    y = (along * H) >> 4;
  } else {
    y = side === 3 ? (H << 12) + m : -m;
    x = (along * W) >> 4;
  }
  const tx = 8 + (((rb >>> 16) * 48) >>> 16), ty = 16 + (((rb & 65535) * 96) >>> 16);
  st.padB = ang(tx - (x >> 12), ty - (y >> 12)) << 4;
  st.padC = ((rc >>> 24) - 128) >> 1;
  st.padW = rc & 65535;
  st.padX = x;
  st.padY = y;
  st.padN = 0;
  st.padOn = 1;
}

// the pad wipes a soft disc: full in the inner half of its area, fading to nothing at the rim
function wipe(st, age) {
  const R8 = st.padR8, X8 = st.padX >> 4, Y8 = st.padY >> 4, RR = R8 * R8, R2s = RR >> 4;
  let x0 = ((X8 - R8) >> 8) - 1, x1 = ((X8 + R8) >> 8) + 1, y0 = ((Y8 - R8) >> 8) - 1, y1 = ((Y8 + R8) >> 8) + 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - Y8;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - X8, d2 = dx * dx + dy * dy;
      if (d2 >= RR) continue;
      const q = (((d2 >> 4) << 8) / R2s) | 0;
      if (q >= 256) continue;
      const c = q < 100 ? 256 : (((256 - q) * 256) / 156) | 0;
      const p = y * W + x;
      st.tgt[p] = (st.tgt[p] * (256 - c)) >> 8;
      st.str[p] = (st.str[p] * (256 - c)) >> 8;
      st.str1[p] = (st.str1[p] * (256 - c)) >> 8;
      const hv = ((31 * c) >> 8) - ((age * 3) >> 2);
      if (hv > st.fl[p] >> 3) st.fl[p] = (st.fl[p] & 7) | (hv << 3);
    }
  }
}

function padStep(st, age) {
  if (!st.padOn) {
    st.padWait--;
    if (st.padWait <= 0) padStart(st);
    return;
  }
  wipe(st, age);
  st.padW = (st.padW + PAD_WOB) & 65535;
  st.padB = (st.padB + st.padC) & 65535;
  const h = (st.padB + ((SIN[st.padW >>> 6] * 2000) >> 14)) & 65535;
  const a = h >>> 6;
  st.padX += (SIN[(a + 256) & 1023] * PAD_SPEED) >> 14;
  st.padY += (SIN[a] * PAD_SPEED) >> 14;
  st.padN++;
  const m = (st.padR8 << 4) + 8192;
  const out = st.padX < -m || st.padX > (W << 12) + m || st.padY < -m || st.padY > (H << 12) + m;
  if ((out && st.padN > 10) || st.padN > 400) {
    st.padOn = 0;
    st.padWait = padWaitSteps(st);
  }
}

// the clocks the marks read: the grain and the buffer centres
function tickMarks(st, us) {
  st.oG = (st.oG + Math.imul(us, 4)) >>> 0;
  st.oGw = (st.oGw + Math.imul(us, 50)) >>> 0;
  for (let k = 0; k < 8; k++) st.hc[k] = (st.hc[k] + Math.imul(us, HK[k])) >>> 0;
  st.grain = ((st.oG >>> 16) + ((SIN[st.oGw >>> 22] * 2000) >> 14)) & 65535;
  for (let k = 0; k < 4; k++) {
    st.hcx[k] = 131072 + ((SIN[st.hc[2 * k] >>> 22] * 22) >> 2);
    st.hcy[k] = 262144 + ((SIN[st.hc[2 * k + 1] >>> 22] * 46) >> 2);
  }
}

function step(st, age) {
  st.acc += st.cov;
  if (st.burst > 0) {
    let b = (st.burst >> 4) + 65536;
    if (b > st.burst) b = st.burst;
    st.acc += b;
    st.burst -= b;
  }
  while (st.acc > 0) st.acc -= addMark(st, age) << 15;
  padStep(st, age);
}

// new marks fade in; on the steps where a whole unit of depth is due (about one in five), depth fades and the pad's trail dries
function settle(st) {
  const tgt = st.tgt, str = st.str, str1 = st.str1, fl = st.fl, fade = st.fade;
  let w = 0;
  for (let i = 0; i < st.nfade; i++) {
    const p = fade[i], t = tgt[p], s = str[p] + FADE;
    if (s >= t) {
      str[p] = t;
      fl[p] &= 0xfb;
    } else {
      str[p] = s;
      fade[w++] = p;
    }
  }
  st.nfade = w;
  st.dacc += st.fast > 0 ? DEC16 * 4 : DEC16;
  if (st.fast > 0) st.fast--;
  const d = st.dacc >> 16;
  st.dacc &= 65535;
  if (!d) return;
  for (let p = 0; p < N; p++) {
    let t = tgt[p] - d;
    if (t < 0) t = 0;
    tgt[p] = t;
    if (str[p] > t) str[p] = t;
    const u = str1[p] - d;
    str1[p] = u < 0 ? 0 : u;
    const f = fl[p];
    if (f >= 8) fl[p] = f >= 32 ? f - 32 : f & 7;
  }
}

// 45 s of marks and passes laid down at once, each mark as faded as its age
function prime(st) {
  const back = Math.imul(PRIME, STEP_US);
  st.oG = (st.oG - Math.imul(back, 4)) >>> 0;
  st.oGw = (st.oGw - Math.imul(back, 50)) >>> 0;
  for (let k = 0; k < 8; k++) st.hc[k] = (st.hc[k] - Math.imul(back, HK[k])) >>> 0;
  st.padWait = (padWaitSteps(st) * (rnd32() >>> 24)) >> 8;
  for (let k = 0; k < PRIME; k++) {
    tickMarks(st, STEP_US);
    step(st, PRIME - k);
  }
}

// coverage a step in Q16 LED: 20 x 3^Wear LED a second
function coverage(wq) {
  let c = 5120;
  for (let j = 0; j < wq >> 6; j++) c = (c * 1348) >> 10;
  c += ((((c * 1348) >> 10) - c) * (wq & 63)) >> 6;
  return ((c << 8) / 30) | 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const finish = kv[0] < 0 ? 0 : kv[0] > 4 ? 4 : kv[0];
  const wear = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const lamp = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const pad = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const fq = Math.floor(finish * 256), wq = Math.floor(wear * 256), pq = Math.floor(pad * 256);
  st.lq = Math.floor(lamp * 256);
  const cov = coverage(wq);
  if (st.primed) {
    // a turned knob: a burst of the new marks, the old ones fading four times as fast for 5 s
    if (fq !== st.fq || wq > st.wq) {
      st.burst = cov * 240;
      st.fast = 150;
    }
    if (pq > st.pq && !st.padOn) st.padWait = 1;
  }
  st.fq = fq;
  st.wq = wq;
  st.pq = pq;
  st.cov = cov;
  if (!st.primed) {
    st.primed = true;
    prime(st);
  }

  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  tickMarks(st, us);
  st.oPx1 = (st.oPx1 + Math.imul(us, 116)) >>> 0;
  st.oPx2 = (st.oPx2 + Math.imul(us, 313)) >>> 0;
  st.oPy1 = (st.oPy1 + Math.imul(us, 81)) >>> 0;
  st.oPy2 = (st.oPy2 + Math.imul(us, 223)) >>> 0;
  st.oPx3 = (st.oPx3 + Math.imul(us, 20)) >>> 0;
  st.oPy3 = (st.oPy3 + Math.imul(us, 17)) >>> 0;
  st.oLh = (st.oLh + Math.imul(us, 60)) >>> 0;
  st.oC = (st.oC + Math.imul(us, 14)) >>> 0;
  st.oGr = (st.oGr + Math.imul(us, 53)) >>> 0;
  st.oGa = (st.oGa + Math.imul(us, 37)) >>> 0;
  st.sacc += us;
  while (st.sacc >= STEP_US) {
    st.sacc -= STEP_US;
    step(st, 0);
    settle(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const dir = st.dir, str = st.str, dir1 = st.dir1, str1 = st.str1, fl = st.fl;
  const ENV = st.ENV, FEN = st.FEN, HIL = st.HIL, SHE = st.SHE, PR = st.PR, PG = st.PG, PB = st.PB, FV = st.FV;

  // the paint, always drifting from one colour to the next
  const ci = st.oC >>> 30, cn = (ci + 1) & 3;
  const f = (st.oC >>> 22) & 255;
  const pr = PAL[ci * 3] + (((PAL[cn * 3] - PAL[ci * 3]) * f) >> 8);
  const pg = PAL[ci * 3 + 1] + (((PAL[cn * 3 + 1] - PAL[ci * 3 + 1]) * f) >> 8);
  const pb = PAL[ci * 3 + 2] + (((PAL[cn * 3 + 2] - PAL[ci * 3 + 2]) * f) >> 8);
  const ga = st.oGr >>> 22;
  const gA = 28 + ((SIN[st.oGa >>> 22] * 14) >> 14);
  const gx = (SIN[(ga + 256) & 1023] * gA) >> 14, gy = (SIN[ga] * gA) >> 14;

  // the lamp's reflection in quarter LED, and its height 0..256 breathing a little
  const px = 128 + ((SIN[st.oPx1 >>> 22] * 60 + SIN[st.oPx2 >>> 22] * 20 + SIN[st.oPx3 >>> 22] * 36) >> 14);
  const py = 256 + ((SIN[st.oPy1 >>> 22] * 130 + SIN[st.oPy2 >>> 22] * 40 + SIN[st.oPy3 >>> 22] * 60) >> 14);
  let L = st.lq + ((SIN[st.oLh >>> 22] * 36) >> 14);
  L = L < 0 ? 0 : L > 256 ? 256 : L;
  // by distance: the glint falloff, the flake falloff, the highlight and the sheen, remade when the height moves
  if (L !== st.lastL) {
    st.lastL = L;
    const Rh = 40 + ((140 * L) >> 8), Rh2 = Rh * Rh;
    const sg = 6 + ((44 * L) >> 8), sg2 = sg * sg;
    const Rs = 44 + ((76 * L) >> 8), Rs2 = Rs * Rs;
    const Rf = 28 + ((40 * L) >> 8), Rf2 = Rf * Rf;
    const peak = 236 - ((36 * L) >> 8);
    for (let r = 0; r < NR; r++) {
      const r2 = r * r;
      ENV[r] = ((Rh2 << 8) / (Rh2 + r2)) | 0;
      const l = ((sg2 << 8) / (sg2 + r2)) | 0;
      HIL[r] = (peak * l * l) >> 16;
      SHE[r] = (110 * (((Rs2 << 8) / (Rs2 + r2)) | 0)) >> 8;
      FEN[r] = 40 + ((130 * (((Rf2 << 8) / (Rf2 + r2)) | 0)) >> 8);
    }
  }
  // the sheen in the paint and the highlight in the lamp's warm white
  for (let r = 0; r < NR; r++) {
    PR[r] = pr * SHE[r] + 255 * HIL[r];
    PG[r] = pg * SHE[r] + 246 * HIL[r];
    PB[r] = pb * SHE[r] + 232 * HIL[r];
  }

  for (let y = 0; y < H; y++) {
    const dy = (y << 2) + 2 - py, ay = dy < 0 ? -dy : dy;
    const rowShade = 150 + (((y - 64) * gy - 32 * gx) >> 6);
    const even = !(y & 1);
    for (let x = 0; x < W; x++) {
      const dx = (x << 2) + 2 - px, ax = dx < 0 ? -dx : dx;
      const mx = ax >= ay ? ax : ay, mn = ax >= ay ? ay : ax;
      const t = (mn * RECIP[mx]) >> 8;
      let a = ATAN[t];
      if (ay > ax) a = 1024 - a;
      if (dx < 0) a = 2048 - a;
      if (dy < 0) a = -a;
      const phi = (a & 2047) >> 3;
      let r = (mx * SEC[t]) >> 13;
      if (r > NR - 1) r = NR - 1;

      // a flake cell takes its light from its top left LED
      if (even && !(x & 1)) {
        const b = ((y >> 1) << 5) + (x >> 1);
        const ef = ((phi - FO[b] + 128) & 255) - 128;
        FV[x >> 1] = FS[b] + ((FP[ef < 0 ? -ef : ef] * FEN[r]) >> 8);
      }
      const shade = rowShade + ((x * gx) >> 6) + FV[x >> 1];
      let R = pr * shade + PR[r], G = pg * shade + PG[r], B = pb * shade + PB[r];
      const p = y * W + x, fp = fl[p];
      if (fp >= 8) {
        // the pad's milky trail
        const hz = ((fp >> 3) * 5) >> 3;
        R += 255 * hz;
        G += 246 * hz;
        B += 232 * hz;
      }

      // each of the two marks glints by how near square it lies to the line from the highlight
      for (let m = 0; m < 2; m++) {
        const s = m ? str1[p] : str[p];
        if (!s) continue;
        const e = ((phi - (m ? dir1[p] : dir[p])) & 255) - 128;
        const u = ((e < 0 ? -e : e) * KR[r]) >> 4;
        if (u >= 128) continue;
        const g = (((PROF[u] * SC[s]) >> 8) * ENV[r]) >> 6;
        if ((fp >> m) & 1) {
          const k = (((e * KR[r]) >> 4) + 128) * 3;
          R += HT[k] * g;
          G += HT[k + 1] * g;
          B += HT[k + 2] * g;
        } else {
          R += 226 * g;
          G += 234 * g;
          B += 255 * g;
        }
      }
      R >>= 8;
      G >>= 8;
      B >>= 8;
      display.setPixel(x, y, R > 255 ? 255 : R, G > 255 ? 255 : G, B > 255 ? 255 : B);
    }
  }
}
