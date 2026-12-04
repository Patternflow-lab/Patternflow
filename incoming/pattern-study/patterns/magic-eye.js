// ===== Patternflow pattern =====
// Title:   Magic Eye
// Family:  magiceye
// Idea:    A valve radio drifts its dial across a band of stations that fade in and out, and two tubes read the signal: a round electron-ray eye whose shadow wedge snaps nearly shut on a station and gapes between them, and a bar eye whose gap closes more slowly, while an orange needle slides along a scale above them and a lightning crackle makes both flicker.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the electron-ray tuning indicator of 1930s valve radios, the magic eye (RCA 6E5, 1935; the Philips EM series, 1930s to 1950s; years from memory), whose green fluorescent target is shadowed by an electrode driven from the receiver's automatic gain control voltage; the band of stations, the dial, the fades, the crackle and the drawing original, pattern round 347
// Round:   347
// ===============================
// @matrix 64x128
// @knobs Sectors=1..4, Squelch=0..4, Wander=-1..1, Rim=-1..1
//
// Knob 1: Sectors. How many shadow wedges the round eye has and how many strips the bar tube has: one at the opening, the classic 6E5 with its wedge pointing down and one bar 24 LED wide, then 2, 3 and 4 (the bar splits into strips 14, 11 and 8 LED wide). The wedges stand evenly round the target, the first always pointing down, and close and open together; each is narrower as there are more of them, so about two fifths of the target is in shadow at full gape whatever the count. The strips close like a level meter: each wants 0.07 more signal than the one to its left before its gap shuts.
// Knob 2: Squelch. The signal the round eye wants before its shadow starts to close, 0.02 of full scale at 0 and 0.66 at 4 (0.34 at the opening, 2), and how hard it snaps once it does: the closing takes 0.49 of full scale at 0 and 0.23 at 4. At 0 the wedge shuts on any station and on the skirts between them and is shut or nearly so most of the time; at 4 it gapes wide nearly all the time and slams shut only on a strong, well tuned station. The bar tube takes the same knob as an offset, from none at 0 to 0.34 of full scale at 4.
// Knob 3: Wander. How far the dial roams, and the needle with it. At -1 it is parked on one station (the signal still drifts a hair either side and fades, so the wedge breathes); at 0, the opening, it hops between the four stations within 0.27 of the band round a point between the home station and the middle, staying 1.3 to 4.7 s each; at 1 it scans the whole band, leaving each station after 0.7 to 2.6 s and sweeping past the others, so the shadow snaps shut as it crosses each. The oscillator drift grows from 0.002 to 0.010 of the band with it.
// Knob 4: Rim. The form of the glowing target and of the bar. At -1 the target is a ring 5.5 LED wide round a big dark middle, and the bar is two bright edges round a dim core; at 1 the phosphor fills in to 1.5 LED of the orange cathode cap and the bar is filled. The opening, 0.06, is a ring 11 LED wide that fades inward toward the middle.
//
// The picture. A near-black panel. At the top a scale with a tick for each of the seven stations, each tick brightening and dimming as its station fades, and an orange needle 2 LED wide at the dial's place. Below it the round tube: glass 54 LED across with a bezel of dark steel 2 LED wide, a faint glass highlight at the upper left, a green target brightest at its rim, an orange glow at the centre cap and a faint halo outside. Below that a window 46 LED wide and 60 tall with rounded corners, in which the bar tube holds green bars up to 42 LED long with a dark gap across the middle that closes to a hair line on a signal and opens to 32 LED without one, and a small orange cathode glow at the foot.
//
// The radio. Seven stations stand along the band at uneven spacing, strengths 0.41 to 1.0 and widths of 0.010 to 0.016 of the band. Each fades down to between 0.18 and 0.73 of its strength on two slow clocks of 2.3 to 13.7 s that do not divide each other. The dial is a critically damped spring after a target, with a hand tremor and a slow oscillator drift on top. After its dwell it picks a new target in the reach Wander allows, five times in eight the nearest station but not the one it is on, mistuned by up to 0.8 of the station's width, and otherwise anywhere. The signal is the sum of the stations' resonance curves (one over one plus the square of the distance in widths) and a hiss of 0.02 to 0.09. The automatic gain control follows it, half the gap closed each 1/60 s on the way up and one twenty-fourth on the way down. A lightning crackle comes every 1.7 to 8.7 s and runs 0.2 to 1 s: on five steps in eight a gust of random noise is mixed into the control voltage at 75 to 100 percent, so the shadow flickers, and the glass flares.
//
// The eyes. The round eye closes its half-angle through the squelch curve and a phosphor persistence that shuts by half the gap a step and opens by a sixteenth, so the wedge takes a quarter of a second to gape again. The bar tube reads a meter of its own, a quarter of the gap on the way up and a sixty-fourth on the way down, so it remembers a station for a second after the dial has left it.
//
// The device twin, magic-eye.h, draws the same frames: every number is an integer, the sine is a series, the polar angle of each LED is a CORDIC and its radius an integer root, both built once at load; the one random generator is a xorshift seeded by one draw, so a .h that seeds it with esp_random() where this draws Math.random() matches it frame for frame. The radio steps at 60 a second whatever the frame rate, and the first update runs 25 s of it before the first frame.

const W = 64;
const H = 128;
const STEP_US = 16666;
const PRIME = 1500; // steps run before the first frame
const NST = 7;

// round eye: the box that holds it (62 by 62 LED round (32, 33)) and the radii in 1/16 LED
const EX0 = 1, EY0 = 2, EW = 62, EH = 62;
const RP = 384; // phosphor edge, 24 LED
const ROUT = 432; // outer edge of the bezel, 27 LED
// bar window: 46 by 60 LED, x 9..54, y 66..125, centre (32, 96)
const BX0 = 9, BY0 = 66, BW = 46, BH = 60;
const BAR_HALF = 336; // half a bar's length, 21 LED
// the bar tube's strips by how many there are (Sectors): centres and half widths in 1/16 LED
const SC = [[0, 0, 0, 0], [-144, 144, 0, 0], [-224, 0, 224, 0], [-252, -84, 84, 252]];
const SBW = [192, 112, 88, 64];

// the band: station positions (Q16), strengths (Q8), widths (Q16), fade depths (Q8) and fade clocks (phase a microsecond)
const SP = [5600, 14300, 21200, 31000, 39400, 49800, 59200];
const SS = [150, 235, 120, 256, 175, 215, 105];
const SW = [900, 760, 1000, 640, 880, 700, 1050];
const SF = [90, 150, 200, 70, 130, 170, 210];
const FA = [380, 544, 810, 314, 472, 641, 877];
const FB = [1161, 999, 1481, 728, 1301, 914, 1867];
const HOME = 4;
const BAND_LO = 2600;
const BAND_HI = 62900;

// sine in Q14, 2048 steps a turn, from a fifth-order series in integers so both sides agree to the bit
const SIN = new Int16Array(2048);
{
  for (let i = 0; i <= 512; i++) {
    const x = (i * 51472) >> 9; // Q15 radians, 0..pi/2
    const x2 = (x * (x >> 4)) >> 11; // x squared in Q15, 0..2.47
    let t = 32768;
    t = 32768 - Math.floor((x2 * (t >> 3)) / (72 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (42 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (20 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (6 * 4096));
    let v = (x * t) >> 16;
    if (i === 512) v = 16384;
    SIN[i] = v;
    SIN[1024 - i] = v;
    SIN[1024 + i] = -v;
    if (i > 0) SIN[2048 - i] = -v;
  }
}

function isqrt(n) {
  let res = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}

// smoothstep in Q16 over 0..256
const SMT = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMT[i] = (i * i * (768 - 2 * i)) >> 8;
// the shadow's edge: 0..255 over 129 steps
const SOFTC = new Uint8Array(129);
for (let j = 0; j <= 128; j++) SOFTC[j] = (SMT[j << 1] * 255) >> 16;
// a station's resonance curve in Q16, at 1/32 of a width a step
const LOR = new Int32Array(256);
for (let i = 0; i < 256; i++) LOR[i] = Math.floor((65536 * 1024) / (1024 + i * i));

// atan(2^-i) in 65536ths of a turn, for the CORDIC
const ATN = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1];
function angle4096(y, x) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  let X = ax << 6, Y = ay << 6, z = 0;
  for (let i = 0; i < 14; i++) {
    if (Y > 0) {
      const nx = X + (Y >> i);
      Y -= X >> i;
      X = nx;
      z += ATN[i];
    } else {
      const nx = X - (Y >> i);
      Y += X >> i;
      X = nx;
      z -= ATN[i];
    }
  }
  let a;
  if (x >= 0) a = y >= 0 ? z : 65536 - z;
  else a = y >= 0 ? 32768 - z : 32768 + z;
  return ((a + 8) >> 4) & 4095;
}

// colour ramps from key points, built in integers
function ramp(keys) {
  const out = new Uint8Array(256 * 3);
  for (let s = 0; s + 1 < keys.length; s++) {
    const i0 = keys[s][0], i1 = keys[s + 1][0];
    for (let i = i0; i <= i1; i++)
      for (let c = 0; c < 3; c++) out[i * 3 + c] = keys[s][c + 1] + ((((keys[s + 1][c + 1] - keys[s][c + 1]) * (i - i0)) / (i1 - i0)) | 0);
  }
  return out;
}
// phosphor green, black to hot white-green
const GRN = ramp([[0, 0, 0, 0], [24, 0, 18, 6], [64, 2, 70, 26], [128, 8, 156, 56], [192, 44, 226, 94], [232, 120, 250, 132], [255, 210, 255, 196]]);
// cathode orange, black to pale yellow
const ORG = ramp([[0, 0, 0, 0], [50, 70, 12, 0], [110, 200, 56, 4], [170, 255, 120, 8], [220, 255, 180, 44], [255, 255, 232, 150]]);

// the round eye: each LED's polar angle (4096 a turn, 0 to the right, up to 1024 down) and radius (1/16 LED)
const RQ = new Uint16Array(EW * EH);
const AQ = new Uint16Array(EW * EH);
for (let y = 0; y < EH; y++)
  for (let x = 0; x < EW; x++) {
    const dx = 16 * (EX0 + x) - 504, dy = 16 * (EY0 + y) - 520;
    RQ[y * EW + x] = isqrt(dx * dx + dy * dy);
    AQ[y * EW + x] = angle4096(dy, dx);
  }
// the bar window: signed distance to its rounded edge, inside positive, and the foot's glow
const BD = new Int16Array(BW * BH);
const BHEAT = new Uint8Array(BW * BH);
const BHI = new Uint8Array(BW * BH); // the glass highlight, a short streak up the left side
for (let y = 0; y < BH; y++)
  for (let x = 0; x < BW; x++) {
    const dx = Math.abs(16 * (BX0 + x) + 8 - 512), dy = Math.abs(16 * (BY0 + y) + 8 - 1536);
    const qx = dx - 224, qy = dy - 336;
    const sd = qx > 0 && qy > 0 ? isqrt(qx * qx + qy * qy) - 144 : (qx > qy ? qx : qy) - 144;
    BD[y * BW + x] = -sd;
    // the foot's glow sits 23.5 LED below the middle: an ellipse 4.5 LED wide and 2.75 tall
    const hy = dy - 376;
    const q = 16 * (BY0 + y) + 8 > 1536 ? (((dx * dx * 256) / 5184 + (hy * hy * 256) / 1936) | 0) : 256;
    const w = q >= 256 ? 0 : ((256 - q) * (256 - q)) >> 8;
    BHEAT[y * BW + x] = w > 255 ? 255 : w;
    const hxs = Math.abs(16 * (BX0 + x) + 8 - 200), hys = Math.abs(16 * (BY0 + y) + 8 - 1272);
    const hq = ((hxs * hxs * 256) / 576 + (hys * hys * 256) / 30976) | 0;
    const hw2 = hq >= 256 ? 0 : ((256 - hq) * (256 - hq)) >> 8;
    BHI[y * BW + x] = hw2 > 255 ? 255 : hw2;
  }
// the bezel, by depth below the glass's outer edge in 1/8 LED steps (0..19), as colour
const BZ = ramp([[0, 10, 14, 12], [2, 50, 62, 56], [4, 74, 92, 84], [14, 74, 92, 84], [16, 36, 44, 40], [18, 8, 10, 9], [19, 0, 0, 0]]);
// the cathode cap's glow, by radius in 1/4 LED steps
const CAPW = new Uint8Array(125);
for (let i = 0; i < 125; i++) {
  const rc = i * 4 + 2;
  let v = rc >= 96 ? 0 : (((96 - rc) * 256) / 56) | 0;
  v = v > 256 ? 256 : v;
  CAPW[i] = (SMT[v] * 255) >> 16;
}
// the halo round the glass
const HAL = new Uint8Array(16);
for (let i = 0; i < 16; i++) HAL[i] = (((16 - i) * (16 - i) * 56) >> 8) | 0;
// the glass highlight: round the upper left, as a bump in angle and in radius
const HIA = new Uint8Array(128);
for (let j = 0; j < 128; j++) {
  const d = j > 80 ? j - 80 : 80 - j;
  HIA[j] = d >= 11 ? 0 : (SMT[((11 - d) * 256) / 11 | 0] * 255) >> 16;
}
const HIR = new Uint8Array(125);
for (let i = 0; i < 125; i++) {
  const rc = i * 4 + 2;
  const d = rc > 352 ? rc - 352 : 352 - rc;
  HIR[i] = d >= 30 ? 0 : (SMT[((30 - d) * 256) / 30 | 0] * 255) >> 16;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function rnd(st) {
  let x = st.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  st.rng = x;
  return x >>> 0;
}

function newState() {
  return {
    primed: false, rng: 1,
    // knobs as the sim reads them
    N: 1, th: 0, inv: 0, wan: 128, wanPick: 128, rim: 128,
    // the dial
    D: SP[HOME] << 8, Vq: 0, T: SP[HOME], dwell: 0,
    pa: new Uint32Array(NST), pb: new Uint32Array(NST), pd1: 0x2545f491, pd2: 0x9e3779b1, pt1: 0x6d2b79f5, pt2: 0x85ebca6b,
    // the receiver
    v: 0, m: 0, hp: 65536, clLeft: 0, clWait: 150, cr: 0,
    // draw state
    qQ: 32768, acc: 0, dd: SP[HOME], AMP: new Int32Array(NST), NDL: new Int32Array(W), TIC: new Int32Array(W), BGH: new Int32Array(4), SID: new Uint8Array(BW),
    RB: new Int32Array(125), HR: new Int32Array(125), KK: new Int32Array(125), HX: new Int32Array(BW), CO: new Int32Array(BW),
  };
}

// pick where the dial goes next and how long it stays
function pickTarget(st) {
  const w = st.wan;
  const reach = (w * 36000) >> 8;
  const cen = SP[HOME] + (((32768 - SP[HOME]) * w) >> 8);
  const lo = cen - reach < BAND_LO ? BAND_LO : cen - reach;
  const hi = cen + reach > BAND_HI ? BAND_HI : cen + reach;
  const r = rnd(st);
  let pos = lo + (((r >>> 16) * ((hi - lo) >> 4)) >> 12);
  if (((r >>> 8) & 7) < 5 || hi - lo < 4000) {
    let best = 0, bd = 1 << 30, sec = 0, sd = 1 << 30;
    for (let k = 0; k < NST; k++) {
      const d = Math.abs(SP[k] - pos);
      if (d < bd) {
        sec = best;
        sd = bd;
        best = k;
        bd = d;
      } else if (d < sd) {
        sec = k;
        sd = d;
      }
    }
    // never the station the dial is on, unless the reach holds no other: then it is the home station
    if (hi - lo < 4000) best = HOME;
    else if (Math.abs(SP[best] - (st.D >> 8)) < 2500) best = sec;
    pos = SP[best] + ((((((r >>> 11) & 255) - 128) * SW[best]) >> 8) * 3 >> 2);
  }
  st.T = pos < BAND_LO ? BAND_LO : pos > BAND_HI ? BAND_HI : pos;
  const base = 90 + ((rnd(st) >>> 8) % 240);
  st.dwell = (base * (320 - ((w * 200) >> 8))) >> 8;
  st.wanPick = w;
}

// one step of the radio, 1/60 s
function step(st) {
  for (let k = 0; k < NST; k++) {
    st.pa[k] = (st.pa[k] + Math.imul(STEP_US, FA[k])) >>> 0;
    st.pb[k] = (st.pb[k] + Math.imul(STEP_US, FB[k])) >>> 0;
  }
  st.pd1 = (st.pd1 + Math.imul(STEP_US, 253)) >>> 0;
  st.pd2 = (st.pd2 + Math.imul(STEP_US, 681)) >>> 0;
  st.pt1 = (st.pt1 + Math.imul(STEP_US, 5333)) >>> 0;
  st.pt2 = (st.pt2 + Math.imul(STEP_US, 3187)) >>> 0;

  // the dial: a critically damped spring after its target
  st.dwell--;
  const dw = st.wan - st.wanPick;
  if (st.dwell <= 0 || dw > 24 || dw < -24) pickTarget(st);
  const e = st.T - (st.D >> 8);
  st.Vq += (e * 369) >> 8;
  st.Vq -= ((st.Vq >> 3) * 1229) >> 10;
  st.D += st.Vq;
  if (st.D < BAND_LO << 8) {
    st.D = BAND_LO << 8;
    st.Vq = 0;
  } else if (st.D > BAND_HI << 8) {
    st.D = BAND_HI << 8;
    st.Vq = 0;
  }
  // drift of the oscillator and the hand's tremor
  const drA = 150 + ((st.wan * 480) >> 8);
  const drift = (SIN[st.pd1 >>> 21] * ((drA * 3) >> 2) + SIN[st.pd2 >>> 21] * (drA >> 2)) >> 14;
  const trem = (SIN[st.pt1 >>> 21] * 70 + SIN[st.pt2 >>> 21] * 40) >> 14;
  const dd = (st.D >> 8) + drift + trem;
  st.dd = dd;

  // the signal: the stations' resonance curves
  let A = 0;
  for (let k = 0; k < NST; k++) {
    const f = 128 + ((SIN[st.pa[k] >>> 21] + SIN[st.pb[k] >>> 21]) >> 8);
    const fq = 256 - ((SF[k] * (256 - f)) >> 8);
    const amp = (SS[k] * fq) >> 8;
    st.AMP[k] = amp;
    const dx = dd > SP[k] ? dd - SP[k] : SP[k] - dd;
    let idx = (dx << 5) / SW[k] | 0;
    idx = idx > 255 ? 255 : idx;
    A += (amp * LOR[idx]) >> 8;
  }
  const r1 = rnd(st);
  A += 1600 + (r1 & 4095);
  A = A > 65535 ? 65535 : A;

  // lightning crackle: bursts of random gusts every few seconds
  if (st.clLeft > 0) {
    st.clLeft--;
    const r = rnd(st);
    st.cr = (r & 7) < 5 ? 190 + ((r >>> 3) & 63) : 0;
    if (st.clLeft === 0) {
      st.cr = 0;
      st.clWait = 100 + ((rnd(st) >>> 8) % 420);
    }
  } else if (--st.clWait <= 0) {
    st.clLeft = 14 + ((rnd(st) >>> 8) % 50);
  }

  // automatic gain control: fast attack, slow release
  if (A > st.v) st.v += (A - st.v) >> 1;
  else st.v -= ((st.v - A) * 2731) >> 16;
  // what the eye is driven by: the control voltage, with gusts mixed in
  const vc = st.v + ((((r1 >>> 16) - st.v) * st.cr) >> 8);
  let x = ((vc - st.th) * st.inv) >> 8;
  x = x < 0 ? 0 : x > 65535 ? 65535 : x;
  const c = SMT[x >> 8];
  const gt = 65536 - c;
  // phosphor persistence: shuts fast, opens slowly
  if (gt < st.hp) st.hp += (gt - st.hp) >> 1;
  else st.hp += (gt - st.hp) >> 4;
  // the bar eye's meter
  let Ab = A + st.cr * 100;
  Ab = Ab > 65535 ? 65535 : Ab;
  if (Ab > st.m) st.m += (Ab - st.m) >> 2;
  else st.m -= (st.m - Ab) >> 6;
}

function prime(st) {
  st.rng = rnd32() | 1;
  st.primed = true;
  for (let s = 0; s < PRIME; s++) step(st);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 2, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  st.N = n < 1 ? 1 : n > 4 ? 4 : n;
  const sq = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const qQ = Math.floor((sq / 4) * 65536);
  st.qQ = qQ;
  st.th = 1500 + (((qQ >> 4) * 42000) >> 12);
  st.inv = (16777216 / (32000 - (((qQ >> 4) * 17000) >> 12))) | 0;
  let w = Math.floor((kv[2] + 1) * 128);
  st.wan = w < 0 ? 0 : w > 256 ? 256 : w;
  let t = Math.floor((kv[3] + 1) * 128);
  st.rim = t < 0 ? 0 : t > 256 ? 256 : t;
  if (!st.primed) prime(st);

  const us = Math.round(dt * 1e6);
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const N = st.N, rim = st.rim;
  const { RB, HR, KK, HX, CO, BGH, SID, NDL, TIC, AMP } = st;

  // this frame's levels
  const cl = st.cr;
  const open = st.hp;
  const hmin = 44 * N;
  const hfold = hmin + (((780 - hmin) * open) >> 16);
  let gain = 216 + ((65536 - open) >> 11) + (cl >> 2);
  gain = gain > 300 ? 300 : gain;
  const capG = 200 + (SIN[st.pd2 >>> 21] >> 9) + (cl >> 1);
  const haloG = 150 + (cl >> 1);
  // the bar tube's strips: each wants a little more signal than the one before to close its gap
  const thb = ((st.qQ >> 4) * 22000) >> 12;
  for (let k = 0; k < N; k++) {
    let mq = ((st.m - thb - k * 4500) * 5) >> 2;
    mq = mq < 0 ? 0 : mq > 65536 ? 65536 : mq;
    BGH[k] = 14 + ((242 * (65536 - mq)) >> 16);
  }

  // the round eye's rows of the radius: phosphor, the shadow's half-angle and the softness of its edge
  const rin = 296 - ((176 * rim) >> 8);
  const span = RP - rin;
  for (let i = 0; i < 125; i++) {
    const rc = i * 4 + 2;
    let u = ((rc - rin) * 256 / span) | 0;
    u = u < 0 ? 0 : u > 256 ? 256 : u;
    const c1 = (u * u) >> 8, c3 = isqrt(u << 8);
    const cu = rim < 128 ? c1 + (((u - c1) * (rim * 2)) >> 8) : u + (((c3 - u) * ((rim - 128) * 2)) >> 8);
    let ed = ((RP + 10 - rc) * 256 / 20) | 0;
    ed = ed < 0 ? 0 : ed > 256 ? 256 : ed;
    const b = (cu * (SMT[ed] >> 8)) >> 8;
    RB[i] = b > 255 ? 255 : b;
    HR[i] = (hfold * (150 + ((106 * (rc > RP ? RP : rc)) / RP | 0))) >> 8;
    KK[i] = (rc * 1609 / (N * (14 + (rc >> 4)))) | 0;
  }
  // the bar: its profile across, with a haze beyond its edge, and how far the rounded ends bow
  const flo = 30 + ((185 * rim) >> 8);
  const bw = SBW[N - 1];
  for (let x = 0; x < BW; x++) {
    const cx = 16 * (BX0 + x) + 8 - 512;
    let dx = 1 << 20, ks = 0;
    for (let k = 0; k < N; k++) {
      const c = cx - SC[N - 1][k];
      const a = c < 0 ? -c : c;
      if (a < dx) {
        dx = a;
        ks = k;
      }
    }
    SID[x] = ks;
    let u = (dx * 256 / bw) | 0;
    u = u > 256 ? 256 : u;
    const pr = flo + (((256 - flo) * ((u * u) >> 8)) >> 8);
    let ed = ((bw + 12 - dx) * 256 / 24) | 0;
    ed = ed < 0 ? 0 : ed > 256 ? 256 : ed;
    let hz = ((bw + 12 + 96 - dx) * 256 / 96) | 0;
    hz = hz < 0 ? 0 : hz > 256 ? 256 : hz;
    const hx = (pr * (SMT[ed] >> 8)) >> 8;
    const haze = (((hz * hz) >> 8) * 56) >> 8;
    HX[x] = hx > haze ? hx : haze;
    CO[x] = (((u * u) >> 8) * 20) >> 8;
  }

  // the dial scale along the top: the needle at the dial's place (2 LED wide, edges by overlap) and a tick for each station
  // that glows as the station fades
  const pc = 96 + ((st.dd * 816) >> 16);
  for (let x = 0; x < W; x++) {
    const hi = pc + 16 < 16 * x + 16 ? pc + 16 : 16 * x + 16;
    const lo = pc - 16 > 16 * x ? pc - 16 : 16 * x;
    NDL[x] = hi > lo ? (hi - lo) * 15 : 0;
    TIC[x] = 0;
  }
  for (let k = 0; k < NST; k++) TIC[6 + ((SP[k] * 51) >> 16)] = 36 + ((AMP[k] * 100) >> 8);

  const foldAdd = (4096 - 1024 * N) & 4095;
  for (let y = 0; y < H; y++) {
    const inEye = y >= EY0 && y < EY0 + EH;
    const inBar = y >= BY0 && y < BY0 + BH;
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, bl = 0;
      if (inEye && x >= EX0 && x < EX0 + EW) {
        const i = (y - EY0) * EW + (x - EX0);
        const rq = RQ[i];
        if (rq < 496) {
          const idx = rq >> 2;
          const pb = RB[idx];
          if (pb) {
            // the shadow: fold the angle to the nearest wedge and measure past its edge
            const u = (AQ[i] * N + foldAdd) & 4095;
            const e = u < 2048 ? u : 4096 - u;
            let tt = HR[idx] - e;
            tt = tt < -1023 ? -1023 : tt > 1023 ? 1023 : tt;
            let j = 64 + ((tt * KK[idx]) >> 14);
            j = j < 0 ? 0 : j > 128 ? 128 : j;
            const cov = SOFTC[j];
            let b = (pb * (256 - ((cov * 246) >> 8))) >> 8;
            b = (b * gain) >> 8;
            b = b > 255 ? 255 : b;
            r = GRN[b * 3];
            g = GRN[b * 3 + 1];
            bl = GRN[b * 3 + 2];
          }
          if (rq >= 397) {
            const d = ROUT - rq;
            if (d >= 0) {
              const k = (d >> 1) * 3;
              r += BZ[k];
              g += BZ[k + 1];
              bl += BZ[k + 2];
            } else {
              const hv = (HAL[(-d) >> 2] * haloG) >> 8;
              r += GRN[hv * 3];
              g += GRN[hv * 3 + 1];
              bl += GRN[hv * 3 + 2];
            }
          } else if (rq < 96) {
            let cw = (CAPW[idx] * capG) >> 8;
            cw = cw > 255 ? 255 : cw;
            r += ORG[cw * 3];
            g += ORG[cw * 3 + 1];
            bl += ORG[cw * 3 + 2];
          }
          const hr = HIR[idx];
          if (hr) {
            const hl = (HIA[AQ[i] >> 5] * hr) >> 8;
            r += (hl * 70) >> 8;
            g += (hl * 90) >> 8;
            bl += (hl * 80) >> 8;
          }
        }
      } else if (inBar && x >= BX0 && x < BX0 + BW) {
        const i = (y - BY0) * BW + (x - BX0);
        const d = BD[i];
        if (d >= 0) {
          if (d < 36) {
            const k = (d >> 1) * 3;
            r = BZ[k];
            g = BZ[k + 1];
            bl = BZ[k + 2];
          }
          // along the bar: the dark gap in the middle, the far end, both bowed by CO, and a hotter tip beside the gap
          const dy = Math.abs(16 * y + 8 - 1536), off = CO[x - BX0];
          const ge = dy - BGH[SID[x - BX0]] - off;
          let gc = ((ge + 20) * 13) >> 1;
          gc = gc < 0 ? 0 : gc > 256 ? 256 : gc;
          let en = (BAR_HALF - off + 14 - dy) * 9;
          en = en < 0 ? 0 : en > 256 ? 256 : en;
          let b = (HX[x - BX0] * (((SMT[gc] >> 8) * (SMT[en] >> 8)) >> 8)) >> 8;
          if (ge >= 0 && ge < 128) b = (b * (256 + (((128 - ge) * (128 - ge)) >> 8))) >> 8;
          b = (b * gain) >> 8;
          b = b > 255 ? 255 : b;
          if (b && d >= 40) {
            r += GRN[b * 3];
            g += GRN[b * 3 + 1];
            bl += GRN[b * 3 + 2];
          }
          const hs = BHI[i];
          if (hs && d >= 36) {
            r += (hs * 56) >> 8;
            g += (hs * 72) >> 8;
            bl += (hs * 64) >> 8;
          }
          const hw = BHEAT[i];
          if (hw && d >= 36) {
            let cw = (hw * capG) >> 8;
            cw = cw > 255 ? 255 : cw;
            r += ORG[cw * 3];
            g += ORG[cw * 3 + 1];
            bl += ORG[cw * 3 + 2];
          }
        }
      }
      if (y < 5) {
        const nd = NDL[x];
        if (nd) {
          const o = (nd * 200) >> 8;
          r += ORG[o * 3];
          g += ORG[o * 3 + 1];
          bl += ORG[o * 3 + 2];
        }
        const tc = TIC[x];
        if (tc && y >= 2) {
          r += (tc * 205) >> 8;
          g += tc;
          bl += (tc * 235) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
