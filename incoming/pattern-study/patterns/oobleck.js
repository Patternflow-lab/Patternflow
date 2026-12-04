// ===== Patternflow pattern =====
// Title:   Oobleck
// Family:  oobleck
// Idea:    A thin layer of cornstarch paste lies on a loudspeaker cone seen edge-on, and when the bass thumps hard enough it stiffens and shoots up in fingers that whip in time with the sound, then loses its grip as the sound dies and slumps from the top, merges with its neighbours, sheds drops from the tip and runs back into a flat puddle, all lit from the left with a purple and teal glow rising through the cone.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: oobleck, the cornstarch and water suspension that stiffens under shear (named in Dr. Seuss, Bartholomew and the Oobleck, 1949, year from memory), and the fingers it grows on a vibrating loudspeaker, a museum demonstration; the rules for the fingers and the drawing original, pattern round 346
// Round:   346
// ===============================
// @matrix 64x128
// @knobs Drive=0.4..1, Starch=1..3, Burst=0..1, Droop=0.02..1
//
// Knob 1: Drive. How hard the speaker is driven, 0.4 where it opens to 1. Near the bottom the sound only just stiffens the paste: a few stubby fingers, 10 to 30 LED tall, stand and tremble, and whenever the hum dips they sink back into a puddle that only shivers. In the middle a forest of short fingers; at 1 tall columns up to 90 LED whip from side to side and throw drops from their tips.
// Knob 2: Starch. How thick the paste is, 1 to 3, opening at 2: at 1 a crowd of up to 14 thin fingers 4 LED across that whip far, at 2 about nine fingers 7 LED across, at 3 four fat stubs 11 LED across that barely sway.
// Knob 3: Burst. The shape of the drive, from 0 where it opens: an even hum that wanders up and down (the fingers stand and shake all the time) to 1: thumps every one to two seconds, each one raising fingers that sink again before the next. Half way is a hum with thumps on top, and the fingers stand at every height from stubs to columns.
// Knob 4: Droop. How fast the paste lets go once the sound drops, 0.02 to 1, opening at 0.06: low, a finger holds the height of the loudest recent sound for about eight seconds and then goes down slowly; high, it follows the sound down within half a second, bowing over, fattening and running into its neighbours.
//
// The model. A height field of 64 columns for the puddle, up to 16 fingers (position, height, whip phase, how much of its peak it has kept) and 8 drops. The drive is an envelope: four slow sines of 37.1, 13.7, 5.3 and 1.37 s plus thumps at random intervals, set against a threshold. A finger rises while the drive, held at its peak for a while, is over the threshold, and the height it aims for follows that held value; when the held value falls the finger sags from the top, leaning to one side and thickening. Fingers closer than their widths allow merge, and a finger that stands over 60 LED can shed a drop from its tip, which falls, bounces off the puddle while the drive is still on, and sinks into it when it is not.
//
// The picture. Paste is cut edge-on: milky white with a blue cast, a bright rim down the left of every finger where the lamp catches it and a dark blue shadow down the right. The strip across the bottom is the cone, with rings that brighten and travel outward with the drive, and the light from under it, purple and teal in turn, stains the lower part of the paste.
//
// The device twin, oobleck.h, draws the same frames: the model is integers (heights in sixteenths of an LED, drive in 1024ths), the sine is a table built at load from a rational approximation, and every random number is one 32-bit draw in the same order, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const TICK_US = 16667; // 60 model ticks a second
const PRE_TICKS = 420; // seven seconds run before the first frame, at the knobs it opens with
const YB0 = 113; // the top of the cone at rest
const PMAX = 16;
const DMAX = 8;
const TH = 170; // drive (of 1024) a finger needs to stand
const THS = 210; // and to start one
const HDIV = 1024 - TH;
const HREST = 1536; // puddle depth in Q8 LED: 6 LED
const HFMIN = 640;
const HFMAX = 3000;
const HMIN = 40; // Q4: a finger under 2.5 LED is dough again
const DROP_H = 960; // Q4: 60 LED
const GRAV = 10; // Q8 LED a tick, squared

// clocks, each a 32-bit phase advanced by a whole number a tick
const HA_INC = 1929455; // 37.1 s
const HB_INC = 13506186; // 5.3 s
const HC_INC = 5225021; // 13.7 s
const HD_INC = 52250210; // 1.37 s
const TM1_INC = 1733239; // 41.3 s
const TM2_INC = 3999038; // 17.9 s
const TR1_INC = 510385280; // 7.13 Hz
const TR2_INC = 809601335; // 11.31 Hz
const SH_INC = 957061879; // 13.37 Hz
const WHIP_INC = 143165577; // 2 Hz

const isqrt = (n) => {
  let v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation (0.16 % off) by long division, so it is the same integer on every machine
const SIN = new Int16Array(1024);
for (let i = 0; i <= 512; i++) {
  const u = i * (512 - i);
  const den = 1310720 - 4 * u;
  let rem = u << 4, q = 0;
  for (let b = 0; b < 15; b++) {
    rem <<= 1;
    q <<= 1;
    if (rem >= den) { rem -= den; q |= 1; }
  }
  SIN[i] = (q + 1) >> 1;
}
for (let i = 513; i < 1024; i++) SIN[i] = -SIN[i - 512];

const BQ = new Uint8Array(256); // how a finger bends along its length: the square
const WPROF = new Uint8Array(256); // how its width runs from root to tip (Q8)
for (let t = 0; t < 256; t++) {
  BQ[t] = (t * t) >> 8;
  WPROF[t] = 256 - ((t * 56) >> 8);
}
const CAPT = new Uint8Array(16); // a round tip: half-width by rows from the tip (Q8)
for (let k = 0; k < 16; k++) {
  const a = 2 * k + 1;
  const v = isqrt((1024 - (32 - a) * (32 - a)) << 6);
  CAPT[k] = v > 255 ? 255 : v;
}
const FIL = [150, 100, 64, 38, 20, 8, 3, 0]; // the flare where a finger leaves the puddle (Q8 of its width)
// across a finger, left to right: rim, body, shadow, a faint bounce at the edge
const SHADE = [255, 250, 236, 214, 194, 176, 158, 140, 124, 108, 94, 80, 68, 58, 52, 60];
// darkening where a finger leaves the puddle (Q8)
const AO = [150, 164, 178, 192, 204, 216, 226, 235, 242, 247, 251, 253, 255, 255, 255, 255];
// the puddle from the top down
const PUDL = [214, 190, 168, 146, 126, 108, 94, 82, 72, 64, 58, 52, 48, 44, 42, 40];
const KERN = [1, 2, 3, 4, 3, 2, 1];

// paste colour by level: shadow blue to milk to white
const DOUGH = new Uint8Array(256 * 3);
{
  const A = [[0, 1, 2, 6], [40, 32, 44, 100], [110, 118, 138, 190], [200, 226, 234, 250], [255, 255, 255, 255]];
  for (let l = 0; l < 256; l++) {
    let s = 0;
    while (s < 3 && l > A[s + 1][0]) s++;
    const a = A[s], b = A[s + 1];
    for (let c = 0; c < 3; c++) DOUGH[l * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * (l - a[0])) / (b[0] - a[0]) | 0);
  }
}
// how far the glow from under the cone reaches up the paste, by LED above the cone
const TINTA = new Uint8Array(64);
for (let h = 0; h < 64; h++) TINTA[h] = h < 48 ? (((48 - h) * (48 - h) * 240) / 2304) | 0 : 0;
// the lamp's faint wash on the dark behind, strongest at the left
const BGX = new Uint8Array(64 * 3);
for (let x = 0; x < 64; x++) {
  const w = ((64 - x) * (64 - x)) >> 8;
  BGX[x * 3] = 2 + ((w * 5) >> 4);
  BGX[x * 3 + 1] = 3 + ((w * 6) >> 4);
  BGX[x * 3 + 2] = 9 + ((w * 12) >> 4);
}
const PUR = [150, 64, 255];
const TEA = [24, 226, 208];
// rings of the cone: radius table (half LED) of each cone pixel from a point above the strip, and their profile
const RD = new Uint8Array(64 * 16);
for (let x = 0; x < 64; x++)
  for (let d = 0; d < 16; d++) {
    const dx = Math.abs(2 * x - 63), dy = (d + 18) * 2;
    RD[x * 16 + d] = isqrt(dx * dx + dy * dy);
  }
const RING = new Uint8Array(64);
for (let k = 0; k < 64; k++) {
  let s = (SIN[(k * 16) & 1023] + 16384) >> 7;
  if (s > 255) s = 255;
  RING[k] = (s * s) >> 8;
}
// the cone, row by row from its top edge
const DB = [
  142, 152, 178, 72, 78, 102, 46, 50, 70, 36, 39, 56, 30, 32, 48, 27, 29, 44, 25, 27, 41, 23, 25, 38,
  21, 23, 35, 19, 21, 32, 17, 19, 29, 15, 17, 26, 13, 14, 22, 11, 12, 19, 9, 10, 16, 7, 8, 13,
];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const hf = new Int16Array(64);
  hf.fill(HREST);
  return {
    ready: false, acc: 0,
    ha: 0x02000000, hb: 0x8d2c1a77, hc: 0x5a3ec4d1, hd: 0x2468ace0,
    tm1: 0x5851f42d, tm2: 0x14057b7e, tr1: 0x01234567, tr2: 0x089abcde, sh: 0, rph: 0,
    bt: 12, be: 0, E: 0, eh: 0, shk: 0, gv: 800, gt: 800, gc: 1,
    scale: 720, wb: 60, nmax: 9, hms: 1580, kb: 27, bq: 0, re: 2, sag: 8,
    hf, tr: new Int32Array(64),
    pact: new Uint8Array(PMAX), px: new Int32Array(PMAX), pH: new Int32Array(PMAX), pHp: new Int32Array(PMAX),
    pw: new Int32Array(PMAX), pwx: new Int32Array(PMAX), pwxT: new Int32Array(PMAX), pwe: new Int32Array(PMAX),
    pep: new Int32Array(PMAX), pf: new Int32Array(PMAX), pfw: new Int32Array(PMAX),
    pph: new Uint32Array(PMAX), pinc: new Uint32Array(PMAX), pamp: new Int32Array(PMAX), plean: new Int32Array(PMAX),
    pdir: new Int32Array(PMAX), psf: new Int32Array(PMAX),
    dact: new Uint8Array(DMAX), dx: new Int32Array(DMAX), dy: new Int32Array(DMAX), dvx: new Int32Array(DMAX),
    dvy: new Int32Array(DMAX), dr: new Int32Array(DMAX), dbn: new Uint8Array(DMAX),
    img: new Uint8Array(W * H), trow: new Uint8Array(H),
  };
}

function spawn(st, E) {
  let i = -1;
  for (let k = 0; k < PMAX; k++)
    if (!st.pact[k]) { i = k; break; }
  if (i < 0) return;
  const pfw = 218 + (((rnd32() >>> 24) * 76) >> 8);
  const wq = (st.wb * pfw) >> 8;
  let c = 0, ok = false;
  for (let a = 0; a < 6 && !ok; a++) {
    c = rnd32() >>> 22;
    const lo = wq + 24, hi = 1023 - wq - 24;
    if (c < lo) c = lo;
    if (c > hi) c = hi;
    ok = true;
    for (let j = 0; j < PMAX; j++) {
      if (!st.pact[j]) continue;
      const gap = ((((st.pwe[j] + wq) * 5) >> 2) + 16);
      if (Math.abs(c - st.px[j]) < gap) { ok = false; break; }
    }
  }
  if (!ok) return;
  st.pact[i] = 1;
  st.px[i] = c;
  st.pH[i] = 24;
  st.pHp[i] = 24;
  st.pw[i] = wq;
  st.pwx[i] = 0;
  st.pwxT[i] = 0;
  st.pwe[i] = wq;
  st.pfw[i] = pfw;
  st.pep[i] = E;
  st.pf[i] = 160 + (((rnd32() >>> 24) * 96) >> 8);
  const fm = 205 + (((rnd32() >>> 24) * 153) >> 8);
  st.pinc[i] = ((WHIP_INC >>> 8) * fm) >>> 0;
  st.pph[i] = rnd32();
  st.pdir[i] = rnd32() >>> 31 ? 1 : -1;
  st.pamp[i] = 0;
  st.plean[i] = 0;
  st.psf[i] = 0;
}

// the centre line of finger i at t (0 root .. 255 tip), Q4
function centre(st, i, t) {
  const b = BQ[t];
  const idx = ((st.pph[i] >>> 22) + t * 3) & 1023;
  return st.px[i] + ((st.plean[i] * b) >> 8) + ((((st.pamp[i] * b) >> 8) * SIN[idx]) >> 14);
}

function bump(hf, x16, v, sh) {
  const c = x16 >> 4;
  for (let k = -3; k <= 3; k++) {
    let col = c + k;
    col = col < 0 ? 0 : col > 63 ? 63 : col;
    let h = hf[col] + ((v * KERN[k + 3]) >> sh);
    h = h < HFMIN ? HFMIN : h > HFMAX ? HFMAX : h;
    hf[col] = h;
  }
}

function tick(st) {
  const hf = st.hf;
  st.ha = (st.ha + HA_INC) >>> 0;
  st.hb = (st.hb + HB_INC) >>> 0;
  st.hc = (st.hc + HC_INC) >>> 0;
  st.hd = (st.hd + HD_INC) >>> 0;
  st.tm1 = (st.tm1 + TM1_INC) >>> 0;
  st.tm2 = (st.tm2 + TM2_INC) >>> 0;
  st.tr1 = (st.tr1 + TR1_INC) >>> 0;
  st.tr2 = (st.tr2 + TR2_INC) >>> 0;
  st.sh = (st.sh + SH_INC) >>> 0;

  // the drive: a hum that wanders, and thumps
  const sa = SIN[st.ha >>> 22];
  // gusts: the level the hum is pulled toward is redrawn every half second or so
  if (--st.gc <= 0) {
    st.gt = 420 + (((rnd32() >>> 22) * 604) >> 10);
    st.gc = 24 + (rnd32() % 40);
  }
  st.gv += (st.gt - st.gv) >> 4;
  let hum = 720 + ((150 * sa) >> 14) + ((120 * SIN[st.hb >>> 22]) >> 14) + ((80 * SIN[st.hc >>> 22]) >> 14) + ((60 * SIN[st.hd >>> 22]) >> 14);
  // every 37 s or so the hum sinks away for a few seconds, and the thumps stop
  hum = (hum * st.gv) >> 10;
  if (sa < -12700) hum = (hum * (1024 - (((-sa - 12700) * 285) >> 10))) >> 10;
  if (--st.bt <= 0) {
    const thump = 700 + (((rnd32() >>> 22) * 500) >> 10);
    if (sa >= -12700) st.be = thump;
    st.bt = (rnd32() & 3) === 0 ? 18 : 66 + (rnd32() % 66);
  } else if (st.be > 0) {
    st.be -= (st.be >> 5) + 1;
    if (st.be < 0) st.be = 0;
  }
  const env = (hum * (256 - ((st.bq * 180) >> 8)) + st.be * st.bq) >> 8;
  let E = (env * st.scale) >> 10;
  if (E > 1280) E = 1280;
  st.E = E;
  let eh = st.eh - st.re;
  if (E > eh) eh = E;
  st.eh = eh;
  const sk = E > 600 ? ((SIN[st.sh >>> 22] * (E - 600)) / 4194304) | 0 : 0;
  st.shk = sk;
  st.rph = (st.rph + 4 + (E >> 6)) >>> 0;

  // the puddle flows (walls turn it back) and settles toward its depth
  let prev = hf[0];
  for (let i = 0; i < 64; i++) {
    const cur = hf[i];
    const l = i > 0 ? prev : cur;
    const r = i < 63 ? hf[i + 1] : cur;
    hf[i] = cur + (((l + r - 2 * cur) / 4) | 0) + (((HREST - cur) / 64) | 0);
    prev = cur;
  }

  // the fingers
  let nAct = 0;
  for (let i = 0; i < PMAX; i++) {
    if (!st.pact[i]) continue;
    nAct++;
    let ep = st.pep[i] - st.re;
    if (E > ep) ep = E;
    st.pep[i] = ep;
    const d = ep - TH;
    let ht = d > 0 ? (((((d * st.hms) / HDIV) | 0) * st.pf[i]) >> 8) : 0;
    if (ht > 1600) ht = 1600;
    let pH = st.pH[i];
    const before = pH;
    if (pH < ht) {
      let up = 20 + ((ht - pH) >> 3);
      if (up > 80) up = 80;
      if (up > ht - pH) up = ht - pH;
      pH += up;
    } else if (pH > ht) {
      let dn = pH - ht;
      if (dn > st.sag) dn = st.sag;
      pH -= dn;
    }
    st.pH[i] = pH;
    const px = st.px[i];
    // the paste it takes from the puddle going up, and gives back going down
    if (pH > before) bump(hf, px, -((pH - before) * st.pw[i]), 11);
    else if (pH < before) bump(hf, px, (before - pH) * st.pw[i], 9);
    let hp = st.pHp[i] - 1;
    if (pH > hp) hp = pH;
    st.pHp[i] = hp;
    let sf = hp > 64 ? (((hp - pH) * 256) / hp) | 0 : 0;
    sf = sf > 256 ? 256 : sf;
    st.psf[i] = sf;
    const leanT = st.pdir[i] * ((sf * pH * 130) >> 16);
    st.plean[i] += (leanT - st.plean[i]) >> 3;
    const ea = E < 256 ? E * 2 : 512 + (((E - 256) * 2) / 3 | 0);
    let A = (((pH * st.kb) >> 8) * ea) >> 10;
    A = (A * (256 - sf)) >> 8;
    st.pamp[i] += (A - st.pamp[i]) >> 2;
    const pwt = (st.wb * st.pfw[i]) >> 8;
    st.pw[i] += ((pwt - st.pw[i]) / 16) | 0;
    st.pwx[i] += ((st.pwxT[i] - st.pwx[i]) / 8) | 0;
    if (st.pwxT[i] > 0) st.pwxT[i] -= (st.pwxT[i] >> 8) + 1;
    if (st.pwxT[i] < 0) st.pwxT[i] = 0;
    st.pwe[i] = st.pw[i] + st.pwx[i];
    st.pph[i] = (st.pph[i] + st.pinc[i]) >>> 0;

    // a long finger can shed a drop from its tip
    if (pH > DROP_H && E > 520 && sf < 64 && (rnd32() & 1023) < 5) {
      let k = -1;
      for (let q = 0; q < DMAX; q++)
        if (!st.dact[q]) { k = q; break; }
      if (k >= 0) {
        const tipx = centre(st, i, 255);
        const idx = ((st.pph[i] >>> 22) + 255 * 3 + 256) & 1023;
        const r = 40 + (st.pwe[i] >> 2);
        st.dact[k] = 1;
        st.dx[k] = tipx * 16;
        st.dy[k] = (YB0 * 256) - pH * 16;
        st.dvx[k] = (SIN[idx] * st.pamp[i]) >> 16;
        st.dvy[k] = -(40 + ((rnd32() >>> 26) << 1));
        st.dr[k] = r;
        st.dbn[k] = 0;
        st.pH[i] = pH - r * 3;
        st.pHp[i] = st.pH[i];
      }
    }
    if (st.pH[i] < HMIN && ht < HMIN) {
      st.pact[i] = 0;
      nAct--;
      continue;
    }
    // a sagging finger crawls toward the nearest neighbour
    if (sf > 80) {
      let best = -1, bd = 224;
      for (let j = 0; j < PMAX; j++) {
        if (j === i || !st.pact[j]) continue;
        const dd = Math.abs(st.px[j] - px);
        if (dd < bd) { bd = dd; best = j; }
      }
      if (best >= 0) st.px[i] += (st.px[best] > px ? 1 : -1) * (1 + (sf >> 7));
    }
  }

  // fingers that overlap run together: the softer one goes into the other
  for (let i = 0; i < PMAX; i++) {
    if (!st.pact[i]) continue;
    for (let j = i + 1; j < PMAX; j++) {
      if (!st.pact[j]) continue;
      const lim = ((st.pwe[i] + st.pwe[j]) * 5) >> 3;
      if (Math.abs(st.px[i] - st.px[j]) >= lim) continue;
      let a = i, b = j;
      if (st.psf[i] > st.psf[j] || (st.psf[i] === st.psf[j] && st.pH[i] < st.pH[j])) { a = j; b = i; }
      st.pwxT[a] += st.pwe[b] >> 1;
      if (st.pwxT[a] > 120) st.pwxT[a] = 120;
      st.pact[b] = 0;
      nAct--;
    }
  }

  // drops
  for (let k = 0; k < DMAX; k++) {
    if (!st.dact[k]) continue;
    st.dvy[k] += GRAV;
    st.dx[k] += st.dvx[k];
    st.dy[k] += st.dvy[k];
    const wall = st.dr[k] << 4;
    if (st.dx[k] < wall) { st.dx[k] = 2 * wall - st.dx[k]; st.dvx[k] = -st.dvx[k]; }
    else if (st.dx[k] > 16383 - wall) { st.dx[k] = 2 * (16383 - wall) - st.dx[k]; st.dvx[k] = -st.dvx[k]; }
    let col = st.dx[k] >> 8;
    col = col < 0 ? 0 : col > 63 ? 63 : col;
    const gnd = YB0 * 256 - hf[col];
    const rr = st.dr[k] << 4;
    if (st.dy[k] + rr > gnd) {
      if (E > THS && st.dbn[k] < 2) {
        st.dy[k] = gnd - rr;
        st.dvy[k] = -((st.dvy[k] * 5) >> 3);
        st.dbn[k]++;
      } else {
        bump(hf, st.dx[k] >> 4, st.dr[k] * st.dr[k], 5);
        st.dact[k] = 0;
      }
    }
  }

  // new fingers come up while the drive is over the threshold
  let g = (eh - TH) * 2;
  g = g < 0 ? 0 : g > 1024 ? 1024 : g;
  const nt = 2 + (((st.nmax - 2) * g) >> 10);
  if (eh > THS && nAct < nt && (rnd32() & 3) === 0) spawn(st, eh);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0.4, 2, 0, 0.06];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const u1 = Math.floor((clamp(kv[0], 0.4, 1) - 0.4) * (1024 / 0.6) + 0.5);
  const u2 = Math.floor((clamp(kv[1], 1, 3) - 1) * 512 + 0.5);
  const u3 = Math.floor(clamp(kv[2], 0, 1) * 1024 + 0.5);
  const dq = Math.floor(clamp(kv[3], 0.02, 1) * 256 + 0.5);
  st.scale = 720 + ((u1 * 304) >> 10);
  st.wb = 30 + ((u2 * 60) >> 10);
  st.nmax = 11 - ((u2 * 7) >> 10);
  st.hms = 1750 - ((u2 * 340) >> 10);
  st.kb = 48 - ((u2 * 26) >> 10);
  st.bq = u3 >> 2;
  st.re = 2 + ((dq * dq * 60) >> 16);
  st.sag = 4 + st.re * 2;

  if (!st.ready) {
    for (let n = 0; n < PRE_TICKS; n++) tick(st);
    st.ready = true;
    return;
  }
  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= TICK_US && steps < 8) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

// one row of one shape, left edge L to right edge R in Q4 LED, lit from the left
function span(img, y, L, R, gain) {
  if (R <= L || R <= 0 || L >= 1024 || y < 0) return;
  let x0 = L >> 4, x1 = (R - 1) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  const inv = ((16 << 12) / (R - L)) | 0;
  const row = y * W;
  for (let x = x0; x <= x1; x++) {
    const lo = x << 4;
    const c = Math.min(lo + 16, R) - Math.max(lo, L);
    let u = (((lo + 8 - L) * inv) >> 12);
    u = u < 0 ? 0 : u > 15 ? 15 : u;
    const lv = (((SHADE[u] * gain) >> 8) * c) >> 4;
    if (lv > img[row + x]) img[row + x] = lv;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const img = st.img, hf = st.hf, tr = st.tr, trow = st.trow;
  const yB = YB0 + st.shk;
  const E = st.E;

  // the puddle
  const ampT = 150 + ((E * 250) >> 10);
  const i1 = st.tr1 >>> 22, i2 = st.tr2 >>> 22;
  for (let x = 0; x < 64; x++) tr[x] = hf[x] + ((ampT * (SIN[(x * 53 + i1) & 1023] + SIN[(x * 131 - i2) & 1023])) >> 15);
  for (let x = 0; x < 64; x++) {
    const hv = tr[x];
    const n = hv >> 8, fr = (hv >> 4) & 15;
    const sl = tr[x < 63 ? x + 1 : x] - tr[x > 0 ? x - 1 : x];
    let boost = sl >> 3;
    boost = boost > 40 ? 40 : boost < -40 ? -40 : boost;
    const ytop = yB - n;
    for (let dd = 0; dd < n; dd++) {
      let lv = PUDL[dd > 15 ? 15 : dd];
      if (dd < 2) lv += boost;
      img[(ytop + dd) * W + x] = lv;
    }
    if (ytop > 0) {
      let lv = PUDL[0] + boost;
      img[(ytop - 1) * W + x] = (lv * fr) >> 4;
    }
  }

  // the fingers
  for (let i = 0; i < PMAX; i++) {
    if (!st.pact[i]) continue;
    const pH = st.pH[i];
    const n = pH >> 4;
    if (n < 1) continue;
    let rc = st.px[i] >> 4;
    rc = rc < 0 ? 0 : rc > 63 ? 63 : rc;
    const jr0 = hf[rc] >> 8;
    const jStart = jr0 > 1 ? jr0 - 1 : 0;
    const inv = ((255 << 12) / n) | 0;
    const pwe = st.pwe[i], sf = st.psf[i];
    const lastGain = ((pH & 15) + 1) << 4;
    for (let j = jStart; j <= n; j++) {
      const y = yB - 1 - j;
      if (y < 0) break;
      let t = (j * inv) >> 12;
      if (t > 255) t = 255;
      const cx = centre(st, i, t);
      let hw = (pwe * WPROF[t]) >> 8;
      hw += (hw * ((sf * t) >> 9)) >> 8;
      const fi = j - jStart;
      if (fi < 8) hw += (pwe * FIL[fi]) >> 8;
      const r = n - j;
      let R = hw >> 4;
      R = R < 2 ? 2 : R;
      if (r < R) hw = (hw * CAPT[(r * 16 / R) | 0]) >> 8;
      let gain = AO[fi > 15 ? 15 : fi];
      if (r === 0) gain = (gain * lastGain) >> 8;
      span(img, y, cx - hw, cx + hw, gain);
    }
  }

  // the drops
  for (let k = 0; k < DMAX; k++) {
    if (!st.dact[k]) continue;
    const cx = st.dx[k] >> 4, cy = (st.dy[k] >> 4) + st.shk * 16, r = st.dr[k];
    const y0 = (cy - r) >> 4, y1 = (cy + r) >> 4;
    for (let y = y0; y <= y1; y++) {
      if (y >= yB) break;
      let dyr = y * 16 + 8 - cy;
      dyr = dyr < 0 ? -dyr : dyr;
      if (dyr >= r) continue;
      let q = 15 - ((dyr * 16 / r) | 0);
      q = q < 0 ? 0 : q;
      const hw = (r * CAPT[q]) >> 8;
      span(img, y, cx - hw, cx + hw, 256);
    }
  }

  // the colour of the light from under the cone
  const m = 128 + ((100 * SIN[st.tm1 >>> 22]) >> 14) + ((27 * SIN[st.tm2 >>> 22]) >> 14);
  const t0 = (PUR[0] * (256 - m) + TEA[0] * m) >> 8, t1 = (PUR[1] * (256 - m) + TEA[1] * m) >> 8, t2 = (PUR[2] * (256 - m) + TEA[2] * m) >> 8;
  const tintS = 150 + ((E * 50) >> 10);
  for (let y = 0; y < yB; y++) {
    const hy = yB - 1 - y;
    trow[y] = (TINTA[hy > 63 ? 63 : hy] * tintS) >> 8;
  }
  let ringAmp = 90 + ((E * 165) >> 10);
  if (ringAmp > 255) ringAmp = 255;
  const rp = st.rph >> 4;

  for (let y = 0; y < H; y++) {
    if (y < yB) {
      const a = trow[y];
      for (let x = 0; x < W; x++) {
        const o = y * W + x;
        const v = img[o];
        if (v === 0) {
          display.setPixel(x, y, BGX[x * 3], BGX[x * 3 + 1], BGX[x * 3 + 2]);
          continue;
        }
        img[o] = 0;
        const k = v * 3;
        const c0 = DOUGH[k], c1 = DOUGH[k + 1], c2 = DOUGH[k + 2];
        const w = (v + 90) * 190;
        const r0 = c0 + ((((t0 * w) >> 16) - c0) * a >> 8);
        const r1 = c1 + ((((t1 * w) >> 16) - c1) * a >> 8);
        const r2 = c2 + ((((t2 * w) >> 16) - c2) * a >> 8);
        display.setPixel(x, y, r0, r1, r2);
      }
    } else {
      const dy = y - yB;
      const b = dy * 3;
      for (let x = 0; x < W; x++) {
        const g = RING[((RD[x * 16 + dy] * 8) - rp) & 63];
        const a = (g * ringAmp) >> 8;
        let r0 = DB[b] + ((t0 * a) >> 8), r1 = DB[b + 1] + ((t1 * a) >> 8), r2 = DB[b + 2] + ((t2 * a) >> 8);
        if (dy === 0) { r0 = DB[b] + (t0 >> 3); r1 = DB[b + 1] + (t1 >> 3); r2 = DB[b + 2] + (t2 >> 3); }
        display.setPixel(x, y, r0 > 255 ? 255 : r0, r1 > 255 ? 255 : r1, r2 > 255 ? 255 : r2);
      }
    }
  }
}
