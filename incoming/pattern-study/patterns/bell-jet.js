// ===== Patternflow pattern =====
// Title:   Bell Jet
// Family:  medusa
// Idea:    A few jellyfish swim through black water by jet propulsion, each bell snapping shut to throw itself upward and easing open again while friction stops it nearly dead before the next pulse, so they move in pulse, glide and pulse, and their tentacles, ropes of links that cannot stretch, stream out long behind a kick and then slump and tangle once it stops.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 346; the pulse-and-glide of jet-propelled medusae (John Dabiri, Sean Colin and John Costello on the vortex rings of Aurelia and fast hydromedusae, 2005 to 2007, years from memory) and follow-the-leader chains for hair and rope (Matthias Mueller, Tae-Yong Kim and Nuttapong Chentanez, 2012, year from memory)
// Round:   346
// ===============================
// @matrix 64x128
// @knobs Bell=-1..1, Strands=6..16, Squeeze=0.3..1, Crowd=3..9
//
// Knob 1: Bell. The shape of the bell, -1 to 1, opening at 0. Below 0 it is a flat saucer, a moon jelly, a quarter as tall as it is wide at -1. Above 0 it grows long and square-shouldered, nearly as tall as it is wide at 1, and a long bell kicks harder, hangs fewer tentacles and lets them out longer.
// Knob 2: Strands. How many tentacles hang from the margin, 6 to 16, opening at 6, the nearer the jelly the more of them. A few are thick and short and hang in heavy curtains; many are fine and long and tangle.
// Knob 3: Squeeze. How deep each pulse closes the bell, 0.3 to 1, opening at 0.3. At 0.3 the bell breathes and the jelly rises a little each pulse; at 1 it snaps shut to just over half its width and kicks more than three times as far, then glides to a stop.
// Knob 4: Crowd. How many jellyfish, 3 to 9 in three depth layers, opening at 3 with one in each. Far ones are small, dark and blue; near ones are big and bright violet, pink or teal. More come in from below at once, fewer fade away, and above 3 each jelly hangs fewer tentacles so a crowd stays light.
//
// The swimming. Each bell closes in 15 percent of its own period and opens over the other 85, a shape kept in a table. Every jelly draws its own period (2.2 to 5 s, the near ones slower) and its own starting phase, so they do not beat together and no scene comes round twice. While the bell closes it pushes the jelly up by an amount proportional to how fast the bell's radius is shrinking, in Q16, along an axis that wanders a few degrees either side of straight up. Water drag takes 1.9 percent off the speed each tick and a weak sink pulls the jelly down at rest, so a pulse leaves a kick, then a glide to a near stop. A jelly that has left the top comes back from below with a new size, period and colour, and a soft pull at the sides keeps them on the panel.
//
// The tentacles. Every tentacle is ten points on a rope. Each tick the points keep their velocity, lose a little to drag, sink a little and are shaken sideways by slow waves of their own, then each is pulled back to within one link of the point above it, from the bell margin down: the rope may slacken but never stretch. The links shorten as the jelly stops and lengthen as it swims, so tentacles stream straight and long behind a kick and curl up and tangle when the bell rests. A brightness bump runs down them once a pulse. Four short thick oral arms hang from the middle of a near bell, three from a middle one, none from a far one.
//
// The bell. A translucent dome seen from the side, drawn only inside its own bounding box. A LED is lit by the elliptic radius of a super-ellipse whose exponent grows with Bell: pale inside, bright at the rim, with a soft halo outside. Eight radial canals show as dark lines that slide as the bell slowly turns, a horseshoe of gonad glows in the middle, and the margin is a curved bright lip. Closing the bell makes it narrower, flatter and brighter, with a flash that runs down the tentacles. Lines and sea snow are soft 3 by 3 and 4 by 4 stamps from tables, and the snow drifts the other way, a speck at a time.
//
// The device twin, bell-jet.h, draws the same frames from integers on tables built at load, every random number one 32-bit draw.

const W = 64;
const H = 128;
const TICK_US = 16667;
const NJ = 9; // jelly slots
const NP = 10; // points on a rope, the first on the margin
const NSA = 16; // tentacles at most
const NST = 20; // plus four oral arms
const PRE_TICKS = 240;
const SNOW = 40;
const FADE_STEP = 6;
const GAM = 1250; // drag on a jelly per tick, Q16 (1.9 percent)
const SINK = 380; // the sink speed a resting jelly drifts at, Q16 a tick
const DR = 8; // drag on a rope point per tick, Q8
const SINKG = 3; // sink of a rope point, Q10 a tick squared

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// ---- tables -------------------------------------------------------------------

const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

function isqrt(n) {
  let v = n >>> 0, r = 0, b = 1 << 30;
  while (b > v) b >>>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >>> 1) + b;
    } else r >>>= 1;
    b >>>= 2;
  }
  return r;
}

function hash2(a, b) {
  let h = Math.imul(a ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul((b + 0x7f4a7c15) | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

const sm = (q) => (q * q * (768 - 2 * q)) >> 16; // smoothstep, 0..256 to 0..256
const R = (s, a, b) => (s <= a ? 0 : s >= b ? 256 : sm((((s - a) * 256) / (b - a)) | 0));

// the pulse: closes in the first 15 percent of the period, then opens slowly and puffs out a little
const PC = 154;
const CT = new Int16Array(1024);
for (let p = 0; p < 1024; p++) {
  let c;
  if (p < PC) c = sm(((p * 256) / PC) | 0);
  else {
    const q = (((p - PC) * 256) / (1024 - PC)) | 0;
    const t = 256 - sm(q);
    c = (t * t) >> 8;
    c -= (26 * ((4 * q * (256 - q)) >> 8)) >> 8;
  }
  CT[p] = c;
}

// rho^n in Q8 for n = 2, 2.5, 3, 3.5, by Q7 distance (128 is the rim)
const POWU = [new Int16Array(192), new Int16Array(192), new Int16Array(192), new Int16Array(192)];
for (let i = 0; i < 192; i++) {
  const sq = isqrt(i * 512);
  const a = (i * i) >> 6;
  const b = (i * i * i) >> 13;
  POWU[0][i] = Math.min(511, a);
  POWU[1][i] = Math.min(511, (a * sq) >> 8);
  POWU[2][i] = Math.min(511, b);
  POWU[3][i] = Math.min(511, (b * sq) >> 8);
}
// the same by height above the margin, with 32 steps of margin below it that climb steeply
const BV = [new Int16Array(224), new Int16Array(224), new Int16Array(224), new Int16Array(224)];
for (let k = 0; k < 4; k++)
  for (let j = 0; j < 224; j++) {
    const v = j - 32;
    BV[k][j] = v >= 0 ? POWU[k][v] : 256 + -v * 12;
  }
// 1 over the root of one minus the height squared, Q7: where a canal on the far side of the dome shows
const WT = new Int16Array(224);
for (let j = 0; j < 224; j++) {
  const v = j - 32;
  WT[j] = v <= 0 ? 128 : v >= 127 ? 1024 : Math.min(1024, ((128 * 128) / isqrt(16384 - v * v)) | 0);
}
// the sag of the margin, Q8 of its depth, by Q7 distance from the middle
const SQ128 = new Int16Array(129);
for (let i = 0; i <= 128; i++) SQ128[i] = isqrt((16384 - i * i) * 4);
const SQ256 = new Int16Array(256);
for (let i = 0; i < 256; i++) SQ256[i] = isqrt((65536 - i * i) * 1);

// weights of the bell's interior colour and its rim colour by the shape value, near and far
const WI = [new Uint8Array(640), new Uint8Array(640)];
const WR = [new Uint8Array(640), new Uint8Array(640)];
for (let s = 0; s < 640; s++) {
  let wr, wi;
  if (s < 256) wr = (255 * R(s, 110, 252)) >> 8;
  else if (s < 300) wr = 255 - ((175 * R(s, 256, 300)) >> 8);
  else wr = (80 * (256 - R(s, 300, 480))) >> 8;
  if (s < 200) wi = 190 + ((34 * R(s, 0, 200)) >> 8);
  else if (s < 256) wi = 224 - ((84 * R(s, 200, 256)) >> 8);
  else wi = (140 * (256 - R(s, 256, 330))) >> 8;
  WR[0][s] = wr;
  WI[0][s] = wi;
  if (s < 256) wr = (255 * R(s, 40, 252)) >> 8;
  else if (s < 330) wr = 255 - ((145 * R(s, 256, 330)) >> 8);
  else wr = (110 * (256 - R(s, 330, 560))) >> 8;
  if (s < 256) wi = 150 + ((20 * R(s, 0, 256)) >> 8);
  else wi = (170 * (256 - R(s, 256, 380))) >> 8;
  WR[1][s] = wr;
  WI[1][s] = wi;
}
// how far in from the rim a canal still shows, by shape value over four
const CMASK = new Uint8Array(160);
for (let q = 0; q < 160; q++) {
  const s = q * 4;
  CMASK[q] = s < 180 ? 255 : (255 * (256 - R(s, 180, 300))) >> 8;
}
// the gonad horseshoe: an ellipse in the middle of the dome, open at the top
const GVT = new Int16Array(224);
for (let j = 0; j < 224; j++) {
  const v = j - 32 - 58;
  let g = (v * v * 256) / (52 * 52);
  if (v > 14) g += (v - 14) * (v - 14) * 12;
  GVT[j] = Math.min(1023, g | 0);
}
const RING = new Uint8Array(640);
for (let g = 0; g < 640; g++) {
  const dg = g > 256 ? g - 256 : 256 - g;
  if (dg >= 80) continue;
  const t = (((6400 - dg * dg) * 256) / 6400) | 0;
  RING[g] = (t * t * 190) >> 16;
}
// the canals: the angle round the dome of a point at a given sideways offset, and the width of a canal
const ACOS = new Int16Array(513);
{
  let p = 512;
  for (let i = 0; i <= 512; i++) {
    const s = (i - 256) * 64;
    while (p > 0 && SIN[(p - 1 + 256) & 1023] <= s) p--;
    ACOS[i] = p;
  }
}
const CANB = new Uint8Array(65);
for (let d = 0; d < 65; d++) CANB[d] = d >= 14 ? 0 : Math.min(255, sm(256 - (((d * 256) / 14) | 0)));

// soft stamps for lines and specks: 8 by 8 sub-LED phases of a smooth bump. The thin one is 3 by 3 around the
// nearest LED, the thick one 4 by 4 from the LED below and left of the point.
const KSIZE = [3, 4];
const KRAD = [24, 32]; // radius in Q4 LED
const STAMP = [new Uint8Array(64 * 9), new Uint8Array(64 * 16)];
for (let k = 0; k < 2; k++) {
  const ks = KSIZE[k], r2 = KRAD[k] * KRAD[k];
  for (let fy = 0; fy < 8; fy++)
    for (let fx = 0; fx < 8; fx++)
      for (let b = 0; b < ks; b++)
        for (let a = 0; a < ks; a++) {
          const dx = k === 0 ? (a - 1) * 16 - (2 * fx - 7) : (a - 1) * 16 - (2 * fx + 1);
          const dy = k === 0 ? (b - 1) * 16 - (2 * fy - 7) : (b - 1) * 16 - (2 * fy + 1);
          const d2 = dx * dx + dy * dy;
          STAMP[k][(fy * 8 + fx) * ks * ks + b * ks + a] = d2 >= r2 ? 0 : (((r2 - d2) * (r2 - d2)) * 255 / (r2 * r2)) | 0;
        }
}
const AMPK = [210, 142];

// colours: rim, interior, tentacle, gonad for violet, pink, teal and blue
const PAL = [
  176, 96, 255, 96, 52, 200, 200, 120, 255, 255, 130, 230,
  255, 96, 170, 190, 60, 140, 255, 140, 200, 255, 214, 130,
  40, 235, 214, 20, 150, 180, 110, 255, 230, 220, 130, 255,
  70, 140, 255, 36, 80, 200, 110, 180, 255, 170, 230, 255,
];
const PALS = [[0, 1, 2, 2], [0, 2, 3, 1, 2, 3], [3, 3, 2, 3]]; // by layer: near, middle, far
const LGAIN = [230, 180, 115];
const KICK = [100, 74, 46];
const ARMS = [4, 3, 0];
const SNOWV = [655, 1311, 2621];
const SNOWA = [18, 30, 50];

const LF = new Uint8Array(NSA); // a tentacle's length against its neighbours, Q8 less 0
const PHJ = new Int16Array(NSA);
for (let j = 0; j < NSA; j++) {
  LF[j] = 200 + (((hash2(j, 3) >>> 24) % 56) | 0);
  PHJ[j] = hash2(j, 5) >>> 22;
}

// scratch for one jelly
const RAMP = new Uint8Array(160 * 3);
const CAN = new Uint8Array(513);
const COLA = new Int16Array(96);
const COLU = new Int16Array(96);
const COLY = new Int32Array(96);
const COLG = new Int16Array(96);

// ---- state --------------------------------------------------------------------

function newState() {
  return {
    ready: false, acc: 0, w1: 0x2f6e2b1d, w2: 0x7a1c5e93,
    // knobs read this frame
    N: 3, S: 6, fringe: 256, crowdK: 256, sq: 77, asp: 243, wsc: 256, kickK: 256, kx: 100, ky: 110, ke: 0, linkFrac: 77,
    live: new Uint8Array(NJ), fade: new Int16Array(NJ), layer: new Uint8Array(NJ), pal: new Uint8Array(NJ), ns: new Uint8Array(NJ),
    rxB: new Int16Array(NJ),
    jx: new Int32Array(NJ), jy: new Int32Array(NJ), jvx: new Int32Array(NJ), jvy: new Int32Array(NJ),
    ph: new Uint32Array(NJ), inc: new Uint32Array(NJ), psi: new Uint32Array(NJ), psiInc: new Uint32Array(NJ),
    hA: new Uint32Array(NJ), hAi: new Uint32Array(NJ), hB: new Uint32Array(NJ), hBi: new Uint32Array(NJ),
    cc: new Int16Array(NJ), cp: new Int16Array(NJ), glow: new Int16Array(NJ), spd: new Int16Array(NJ),
    grx: new Int16Array(NJ), gry: new Int16Array(NJ), ge: new Int16Array(NJ),
    pts: new Int32Array(NJ * NST * NP * 4),
    sx: new Int32Array(SNOW), sy: new Int32Array(SNOW), sph: new Uint32Array(SNOW), sinc: new Uint32Array(SNOW), sv: new Int32Array(SNOW),
    fb: new Uint8Array(W * H * 3),
  };
}

// the bell's size this tick, Q4 LED
function geometry(st, i) {
  const cc = st.cc[i];
  const rxE = (st.rxB[i] * st.wsc) >> 8;
  let rx = (rxE * (256 - ((cc * st.kx) >> 8))) >> 8;
  let ry = (((rxE * st.asp) >> 8) * (256 - ((cc * st.ky) >> 8))) >> 8;
  if (rx < 16) rx = 16;
  if (ry < 16) ry = 16;
  st.grx[i] = rx;
  st.gry[i] = ry;
  st.ge[i] = (rx * 46) >> 8;
}

// where tentacle j hangs from, in Q10 LED, left in ANX and ANY, and how long its links are
let ANX = 0, ANY = 0, ALEN = 0, AAMP = 0;
function anchor(st, i, j) {
  const ns = st.ns[i];
  const rxq = st.grx[i], eq = st.ge[i];
  const jx = st.jx[i] >> 6, jy = st.jy[i] >> 6;
  const base = ((st.rxB[i] * 64) * st.linkFrac) >> 8;
  if (j < NSA) {
    // spread evenly across the width, every other one on the far side of the rim, the whole row swaying a little
    const u = ((((2 * j + 1) * 256) / ns) | 0) - 256 + ((SIN[st.psi[i] >>> 22] * 12) >> 14);
    const uu = (u * 230) >> 8;
    const rf = 168 + ((st.spd[i] * 88) >> 8);
    ANX = jx + ((rxq * uu) >> 2);
    const rim = (eq * SQ256[uu < 0 ? -uu : uu > 255 ? 255 : uu]) >> 8;
    ANY = jy + ((j & 1) ? -(rim >> 1) * 64 : rim * 64);
    ALEN = (((base * (LF[j] + 0)) >> 8) * rf) >> 8;
    AAMP = base >> 9;
  } else {
    const na = ARMS[st.layer[i]];
    const a = j - NSA;
    const ab = ((st.rxB[i] * 64) * 100) >> 8;
    const rf = 200 + ((st.spd[i] * 56) >> 8);
    ANX = jx + (2 * a - (na - 1)) * rxq * 5;
    ANY = jy + eq * 48;
    ALEN = (ab * rf) >> 8;
    AAMP = ab >> 7;
  }
}

function hang(st, i, j) {
  anchor(st, i, j);
  let o = (i * NST + j) * NP * 4;
  for (let k = 0; k < NP; k++, o += 4) {
    const y = ANY + k * ALEN;
    st.pts[o] = ANX;
    st.pts[o + 1] = y;
    st.pts[o + 2] = ANX;
    st.pts[o + 3] = y;
  }
}

function spawn(st, i, initial, fade) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32(), r4 = rnd32(), r5 = rnd32(), r6 = rnd32(), r7 = rnd32(), r8 = rnd32(), r9 = rnd32();
  const layer = i % 3;
  st.layer[i] = layer;
  const rxLo = [176, 120, 72][layer], rxSp = [56, 40, 28][layer];
  const peLo = [210, 170, 130][layer], peSp = [90, 80, 80][layer];
  st.rxB[i] = rxLo + (((r3 >>> 16) * rxSp) >> 16);
  st.pal[i] = PALS[layer][(r6 >>> 16) % PALS[layer].length];
  const pt = peLo + (((r4 >>> 16) * peSp) >> 16);
  st.inc[i] = Math.floor(4294967296 / pt);
  st.ph[i] = r5 >>> 0;
  st.psi[i] = r7 >>> 0;
  const rt = 2100 + (((r8 >>> 8) & 0xffff) % 3300);
  const pi = Math.floor(4294967296 / rt);
  st.psiInc[i] = (r8 & 1 ? pi : 4294967296 - pi) >>> 0;
  st.hA[i] = r9 >>> 0;
  st.hAi[i] = Math.floor(4294967296 / (1500 + ((r1 >>> 4) & 0x3ff))) >>> 0;
  st.hB[i] = (r9 * 7 + r2) >>> 0;
  st.hBi[i] = Math.floor(4294967296 / (2300 + ((r2 >>> 4) & 0x3ff))) >>> 0;
  st.jx[i] = (9 << 16) + (r1 >>> 16) * 46;
  if (initial) st.jy[i] = (r2 >>> 16) * 84 + (28 << 16);
  else st.jy[i] = ((H + ((st.rxB[i] * 3) >> 5) + 3) << 16) + (r2 >>> 16) * 16;
  st.jvx[i] = 0;
  st.jvy[i] = 0;
  st.cc[i] = 0;
  st.cp[i] = 0;
  st.glow[i] = 0;
  st.spd[i] = 0;
  st.live[i] = 1;
  st.fade[i] = fade;
  st.ns[i] = 0;
  setStrands(st, i);
  geometry(st, i);
  for (let j = 0; j < NST; j++) hang(st, i, j);
}

// how many tentacles this jelly hangs, for the Strands knob, nearer jellies more
function setStrands(st, i) {
  const l = st.layer[i];
  let n = l === 0 ? st.S : l === 1 ? (st.S * 200) >> 8 : (st.S * 140) >> 8;
  n = (((n * st.fringe) >> 8) * st.crowdK) >> 8;
  st.ns[i] = n < 3 ? 3 : n > NSA ? NSA : n;
}

function initSnow(st) {
  for (let n = 0; n < SNOW; n++) {
    st.sx[n] = (rnd32() >>> 16) * 64;
    st.sy[n] = (rnd32() >>> 16) * 128;
    st.sph[n] = rnd32() >>> 0;
    const h = hash2(n, 9);
    st.sinc[n] = 6000000 + ((h >>> 12) % 6000000);
    st.sv[n] = (SNOWV[n % 3] * (192 + ((h >>> 24) % 128))) >> 8;
  }
}

// ---- the world ------------------------------------------------------------------

function tick(st) {
  st.w1 = (st.w1 + 42000000) >>> 0;
  st.w2 = (st.w2 + 24700000) >>> 0;
  for (let n = 0; n < SNOW; n++) {
    st.sph[n] = (st.sph[n] + st.sinc[n]) >>> 0;
    st.sx[n] += (SIN[st.sph[n] >>> 22] * 90) >> 14;
    st.sy[n] += st.sv[n];
    if (st.sy[n] > (H + 3) << 16) {
      st.sy[n] -= (H + 6) << 16;
      st.sx[n] = (rnd32() >>> 16) * 64;
    }
  }
  for (let i = 0; i < NJ; i++) {
    if (!st.live[i]) continue;
    if (i < st.N) {
      if (st.fade[i] < 256) st.fade[i] = Math.min(256, st.fade[i] + FADE_STEP);
    } else {
      st.fade[i] -= FADE_STEP;
      if (st.fade[i] <= 0) {
        st.live[i] = 0;
        st.fade[i] = 0;
        continue;
      }
    }
    const layer = st.layer[i];
    st.ph[i] = (st.ph[i] + st.inc[i]) >>> 0;
    st.psi[i] = (st.psi[i] + st.psiInc[i]) >>> 0;
    st.hA[i] = (st.hA[i] + st.hAi[i]) >>> 0;
    st.hB[i] = (st.hB[i] + st.hBi[i]) >>> 0;

    // the bell shuts and the water goes out behind it
    const c0 = CT[st.ph[i] >>> 22];
    const cc = (c0 * st.sq) >> 8;
    const dcc = cc - st.cp[i];
    st.cp[i] = cc;
    st.cc[i] = (c0 * (100 + ((st.sq * 154) >> 8))) >> 8; // how far the bell shows shut: shallow pulses still show
    let gl = st.glow[i] - 3;
    if (cc > gl) gl = cc;
    st.glow[i] = gl < 0 ? 0 : gl;
    let vx = st.jvx[i], vy = st.jvy[i];
    if (dcc > 0) {
      const k = ((dcc * KICK[layer]) * st.kickK) >> 8;
      const t = (SIN[st.hA[i] >>> 22] * 40 + SIN[st.hB[i] >>> 22] * 22) >> 14;
      vx += (k * SIN[t & 1023]) >> 14;
      vy -= (k * SIN[(t + 256) & 1023]) >> 14;
    }
    vx -= (vx * GAM) >> 16;
    vy += ((SINK - vy) * GAM) >> 16;
    const xl = st.jx[i];
    if (xl < 7 << 16) vx += ((7 << 16) - xl) >> 11;
    else if (xl > 57 << 16) vx -= (xl - (57 << 16)) >> 11;
    st.jvx[i] = vx;
    st.jvy[i] = vy;
    st.jx[i] += vx;
    st.jy[i] += vy;
    const av = (vy < 0 ? -vy : vy) + ((vx < 0 ? -vx : vx) >> 1);
    let target = av >> 7;
    if (target > 256) target = 256;
    st.spd[i] += (target - st.spd[i]) >> 4;
    geometry(st, i);

    // the tentacles
    const ns = st.ns[i];
    const na = ARMS[layer];
    const g1 = (st.w1 >>> 22) + i * 173, g2 = (st.w2 >>> 22) + i * 91;
    let tipMax = -2147483647;
    for (let jj = 0; jj < ns + na; jj++) {
      const j = jj < ns ? jj : NSA + (jj - ns);
      anchor(st, i, j);
      let o = (i * NST + j) * NP * 4;
      st.pts[o] = ANX;
      st.pts[o + 1] = ANY;
      let lx = ANX, ly = ANY;
      const L = ALEN, L2 = L * L, amp = AAMP;
      const pj = PHJ[j & 15];
      for (let k = 1; k < NP; k++) {
        o += 4;
        let x = st.pts[o], y = st.pts[o + 1];
        let wx = x - st.pts[o + 2], wy = y - st.pts[o + 3];
        wx -= (wx * DR) >> 8;
        wy -= (wy * DR) >> 8;
        const a1 = SIN[(g1 + pj + k * 83) & 1023], a2 = SIN[(g2 - j * 61 + k * 47) & 1023];
        const lat = ((a1 * 5 + a2 * 3) * amp * k) >> 20;
        st.pts[o + 2] = x;
        st.pts[o + 3] = y;
        x += wx + lat;
        y += wy + SINKG;
        let dx = x - lx, dy = y - ly;
        dx = dx > 32000 ? 32000 : dx < -32000 ? -32000 : dx;
        dy = dy > 32000 ? 32000 : dy < -32000 ? -32000 : dy;
        const d2 = dx * dx + dy * dy;
        if (d2 > L2) {
          const r = isqrt(d2);
          x = lx + ((dx * L) / r | 0);
          y = ly + ((dy * L) / r | 0);
        }
        st.pts[o] = x;
        st.pts[o + 1] = y;
        lx = x;
        ly = y;
      }
      if (ly > tipMax) tipMax = ly;
    }
    // gone off the top, or sunk away below: a new one comes in from underneath
    if (i < st.N && ((st.jy[i] < -(3 << 16) && tipMax < -3072) || st.jy[i] > (H + 90) << 16)) spawn(st, i, false, 256);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 6, 0.3, 3];
  const bell = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const bq = Math.floor(bell * 256 + 0.5);
  let S = Math.floor(kv[1] + 0.5);
  S = S < 6 ? 6 : S > 16 ? 16 : S;
  const sqz = kv[2] < 0.3 ? 0.3 : kv[2] > 1 ? 1 : kv[2];
  let N = Math.floor(kv[3] + 0.5);
  N = N < 3 ? 3 : N > 9 ? 9 : N;
  const bpos = bq > 0 ? bq : 0;
  st.sq = Math.floor(sqz * 256 + 0.5);
  st.asp = bq < 0 ? 243 + ((bq * 115) >> 8) : 243 + ((bq * 192) >> 8);
  st.wsc = bq < 0 ? 256 - ((bq * 56) >> 8) : 256 - ((bq * 72) >> 8);
  st.kickK = 256 + ((bq * 70) >> 8);
  st.kx = 115 - ((bq * 30) >> 8);
  st.ky = 100 + (bq < 0 ? (bq * 34) >> 8 : (bq * 46) >> 8);
  st.ke = bpos < 64 ? 0 : bpos < 128 ? 1 : bpos < 192 ? 2 : 3;
  st.linkFrac = ((90 + (S - 6) * 9) * (256 + ((bq * 56) >> 8))) >> 8;
  const fr = 256 - ((bq * 90) >> 8);
  const ck = N <= 3 ? 256 : (640 / N) | 0;
  st.N = N;

  if (!st.ready) {
    st.fringe = fr;
    st.crowdK = ck;
    st.S = S;
    initSnow(st);
    for (let i = 0; i < N; i++) spawn(st, i, true, 256);
    for (let n = 0; n < PRE_TICKS; n++) tick(st);
    st.ready = true;
    st.acc = 0;
    return;
  }
  if (S !== st.S || fr !== st.fringe || ck !== st.crowdK) {
    st.S = S;
    st.fringe = fr;
    st.crowdK = ck;
    for (let i = 0; i < NJ; i++) {
      if (!st.live[i]) continue;
      const old = st.ns[i];
      setStrands(st, i);
      for (let j = old; j < st.ns[i]; j++) hang(st, i, j);
    }
  }
  for (let i = 0; i < N; i++) if (!st.live[i]) spawn(st, i, true, 0);

  const us = Math.round(dt * 1e6);
  st.acc += us;
  let steps = 0;
  while (st.acc >= TICK_US && steps < 6) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

// ---- the frame ------------------------------------------------------------------

// one soft stamp at (x, y) in Q10 LED, with colour amplitude r g b in 0..300
function splat(fb, X, Y, k, r, g, b) {
  const ks = KSIZE[k];
  const sx = k === 0 ? X + 512 : X, sy = k === 0 ? Y + 512 : Y;
  const bx = (sx >> 10) - 1, by = (sy >> 10) - 1;
  const tab = STAMP[k];
  let t = (((sy >> 7) & 7) * 8 + ((sx >> 7) & 7)) * ks * ks;
  for (let q = 0; q < ks; q++) {
    const py = by + q;
    if (py < 0 || py >= H) {
      t += ks;
      continue;
    }
    for (let p = 0; p < ks; p++, t++) {
      const px = bx + p;
      const w = tab[t];
      if (w === 0 || px < 0 || px >= W) continue;
      const o = (py * W + px) * 3;
      let v = fb[o] + ((w * r) >> 8);
      fb[o] = v > 255 ? 255 : v;
      v = fb[o + 1] + ((w * g) >> 8);
      fb[o + 1] = v > 255 ? 255 : v;
      v = fb[o + 2] + ((w * b) >> 8);
      fb[o + 2] = v > 255 ? 255 : v;
    }
  }
}

function drawBell(st, i, fb, G) {
  const layer = st.layer[i];
  const ke = st.ke;
  const rxq = st.grx[i], ryq = st.gry[i], eq = st.ge[i];
  const cxq = st.jx[i] >> 12, cyq = st.jy[i] >> 12;
  const gl = st.glow[i];
  const Gt = (G * (190 + ((gl * 80) >> 8))) >> 8;
  const X0 = Math.max(0, ((cxq - ((rxq * 3) >> 1)) >> 4) - 1), X1 = Math.min(W - 1, ((cxq + ((rxq * 3) >> 1)) >> 4) + 2);
  const Y0 = Math.max(0, ((cyq - ((ryq * 3) >> 1)) >> 4) - 1), Y1 = Math.min(H - 1, ((cyq + eq + 64) >> 4) + 1);
  if (X1 < X0 || Y1 < Y0) return;

  // colours: rim, interior, gonad, from the palette, by the jelly's brightness
  const pb = st.pal[i] * 12;
  const tw = layer === 2 ? 1 : 0;
  const wi = WI[tw], wr = WR[tw];
  for (let q = 0; q < 160; q++) {
    const s = q * 4 + 2;
    const a = wi[s], b = wr[s];
    for (let c = 0; c < 3; c++) {
      let v = (((PAL[pb + 3 + c] * a + PAL[pb + c] * b) >> 8) * Gt) >> 8;
      RAMP[q * 3 + c] = v > 255 ? 255 : v;
    }
  }
  const gr = (PAL[pb + 9] * Gt) >> 8, gg = (PAL[pb + 10] * Gt) >> 8, gb = (PAL[pb + 11] * Gt) >> 8;

  // the canals: eight, dark, sliding round as the bell turns
  const psiq = (st.psi[i] >>> 22) & 127;
  for (let q = 0; q <= 512; q++) {
    const phi = ACOS[q];
    const m1 = (phi + psiq) & 127, m2 = (psiq - phi) & 127;
    const d1 = m1 > 64 ? 128 - m1 : m1, d2 = m2 > 64 ? 128 - m2 : m2;
    let d = CANB[d1] + CANB[d2];
    if (d > 255) d = 255;
    CAN[q] = (d * 215) >> 8;
  }

  // per column: how far across the bell it is, and where its margin hangs
  const nc = X1 - X0 + 1;
  const powu = POWU[ke];
  for (let c = 0; c < nc; c++) {
    const dxq = ((X0 + c) << 4) - cxq;
    const ad = dxq < 0 ? -dxq : dxq;
    let uq = ((ad << 7) / rxq) | 0;
    if (uq > 191) uq = 191;
    COLA[c] = powu[uq];
    COLU[c] = dxq < 0 ? -uq : uq;
    COLY[c] = cyq + (uq < 128 ? (eq * SQ128[uq]) >> 8 : 0);
    const g = (uq * uq * 256) / 3000;
    COLG[c] = g > 1023 ? 1023 : g | 0;
  }
  const invRy = ((128 << 16) / ryq) | 0;
  const bv = BV[ke];
  for (let Y = Y0; Y <= Y1; Y++) {
    const Yq = Y << 4;
    let o = (Y * W + X0) * 3;
    for (let c = 0; c < nc; c++, o += 3) {
      const A = COLA[c];
      if (A >= 400) continue;
      const vq = ((COLY[c] - Yq) * invRy) >> 16;
      if (vq < -32 || vq > 191) continue;
      const s = A + bv[vq + 32];
      if (s >= 560) continue;
      const q3 = (s >> 2) * 3;
      let r = RAMP[q3], g = RAMP[q3 + 1], b = RAMP[q3 + 2];
      if (s < 330) {
        let si = (((COLU[c] * WT[vq + 32]) >> 6) + 256);
        si = si < 0 ? 0 : si > 512 ? 512 : si;
        const dk = (CAN[si] * CMASK[s >> 2]) >> 8;
        if (dk > 0) {
          r = (r * (256 - dk)) >> 8;
          g = (g * (256 - dk)) >> 8;
          b = (b * (256 - dk)) >> 8;
        }
        const gs = COLG[c] + GVT[vq + 32];
        if (gs < 640) {
          const w = RING[gs];
          if (w) {
            r += (gr * w) >> 8;
            g += (gg * w) >> 8;
            b += (gb * w) >> 8;
          }
        }
      }
      let v = fb[o] + r;
      fb[o] = v > 255 ? 255 : v;
      v = fb[o + 1] + g;
      fb[o + 1] = v > 255 ? 255 : v;
      v = fb[o + 2] + b;
      fb[o + 2] = v > 255 ? 255 : v;
    }
  }
}

function drawStrands(st, i, fb, G) {
  const layer = st.layer[i];
  const ns = st.ns[i], na = ARMS[layer];
  const pb = st.pal[i] * 12;
  const kn = layer === 0 && ns <= 9 ? 1 : 0;
  const amp = AMPK[kn];
  const Gt = (G * (205 + ((st.glow[i] * 50) >> 8))) >> 8;
  const tr = (((PAL[pb + 6] * Gt) >> 8) * amp) >> 8, tg = (((PAL[pb + 7] * Gt) >> 8) * amp) >> 8, tb = (((PAL[pb + 8] * Gt) >> 8) * amp) >> 8;
  const ar = (((PAL[pb + 9] * Gt) >> 8) * AMPK[1]) >> 10, ag = (((PAL[pb + 10] * Gt) >> 8) * AMPK[1]) >> 10, ab = (((PAL[pb + 11] * Gt) >> 8) * AMPK[1]) >> 10;
  const bc = (((st.ph[i] >>> 24) * 3) >> 1) - 40;
  const pts = st.pts;
  for (let jj = 0; jj < ns + na; jj++) {
    const arm = jj >= ns;
    const j = arm ? NSA + (jj - ns) : jj;
    const jo = (PHJ[j & 15] & 63);
    let o = (i * NST + j) * NP * 4;
    let m0 = 0;
    for (let k = 0; k < NP; k++, o += 4) {
      const t = ((k * 256) / (NP - 1)) | 0;
      let d = t - bc - jo;
      d = d < 0 ? -d : d;
      const bump = d >= 90 ? 0 : 256 - ((d * 256 / 90) | 0);
      const m1 = arm ? 200 + ((bump * 40) >> 8) : ((256 - ((t * 150) >> 8)) * (176 + ((bump * 112) >> 8))) >> 8;
      if (k > 0) {
        const x0 = pts[o - 4], y0 = pts[o - 3], dx = pts[o] - x0, dy = pts[o + 1] - y0;
        const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
        const len = adx > ady ? adx + (ady >> 1) : ady + (adx >> 1);
        const n = 1 + ((len * 5) >> 13);
        for (let s = 0; s < n; s++) {
          const m = m0 + (((m1 - m0) * s) / n | 0);
          if (arm) splat(fb, x0 + ((dx * s) / n | 0), y0 + ((dy * s) / n | 0), 1, (ar * m) >> 8, (ag * m) >> 8, (ab * m) >> 8);
          else splat(fb, x0 + ((dx * s) / n | 0), y0 + ((dy * s) / n | 0), kn, (tr * m) >> 8, (tg * m) >> 8, (tb * m) >> 8);
        }
      }
      m0 = m1;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  fb.fill(0);
  for (let n = 0; n < SNOW; n++) {
    const a = SNOWA[n % 3];
    splat(fb, st.sx[n] >> 6, st.sy[n] >> 6, 0, (a * 190) >> 8, (a * 225) >> 8, a);
  }
  for (let i = 0; i < NJ; i++) {
    if (!st.live[i]) continue;
    const G = (LGAIN[st.layer[i]] * st.fade[i]) >> 8;
    drawBell(st, i, fb, G);
    drawStrands(st, i, fb, G);
  }
  let o = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
}
