// ===== Patternflow pattern =====
// Title:   Coincidence
// Family:  coincidence
// Idea:    Ten beams of coloured light sweep the dark panel and none of them can be seen, because an LED lights only where beams coincide: by default where two cross, and the more nearly at right angles the brighter, so two beams lying along each other light nothing and the picture is a scatter of points sliding along tracks nobody draws. Each point is the mix of its two colours and leaves a short tail; where three beams meet in one point it flashes white.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 437; coincidence counting (Walther Bothe, 1924; Bruno Rossi, 1930) and two-photon excitation (Maria Goeppert-Mayer, 1931), an LED lit by the pairs of beams that reach it, each pair weighed by the square of the sine of the angle between its beams, or above Order 0 by the triples
// Round:   437
// ===============================
// @matrix 64x128
// @knobs Order=-1..1, Splay=0..4, Width=-1..1, Trace=0..1
//
// Knob 1: Order. How many beams have to coincide before an LED lights: at -1 one is enough and every beam shows as a coloured line; at 0 two, so only the crossings glow; at 1 three, so the panel stays dark but for the rare points where three beams meet.
// Knob 2: Splay. How far the beams' directions spread: at 0 they run nearly parallel and their crossings stretch into long streaks that race along; at 2 a quarter turn apart, so the crossings are small points; at 4 every direction, a dense field of short sparks.
// Knob 3: Width. How wide each beam is and so how near a miss still counts: at -1 pins of light, at 0 soft points two or three LEDs across, at 1 broad lozenges that run together.
// Knob 4: Trace. How long the panel keeps the light of a crossing after it has moved on: at 0 not at all, at 0.06 for about a second, so each point draws a short tail, and at 1 for more than a minute, so the crossings, each sliding along its two beams, draw the beams nobody can see.

const W = 64;
const H = 128;
const N = W * H;
const NB = 10; // beams
const TICK = 33333; // microseconds a step
const WARM = 150; // steps run before the first frame: 5 s
const FADE = 6; // a beam fades in or out by 6/256 a step

// a beam's light across its width, out of 128: 64 steps to each half-width, four half-widths in all
// prettier-ignore
const PROF = [128, 128, 128, 128, 128, 127, 127, 127, 126, 126, 125, 125, 124, 124, 123, 122, 121, 121, 120, 119, 118, 117, 116, 115, 114, 112, 111, 110, 109, 108, 106, 105, 104, 102, 101, 99, 98, 97, 95, 94, 92, 91, 89, 88, 86, 85, 83, 82, 80, 79, 77, 76, 74, 73, 71, 70, 68, 67, 66, 64, 63, 61, 60, 59, 57, 56, 55, 53, 52, 51, 50, 49, 47, 46, 45, 44, 43, 42, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32, 31, 31, 30, 29, 28, 28, 27, 26, 26, 25, 24, 24, 23, 22, 22, 21, 21, 20, 20, 19, 19, 18, 18, 18, 17, 17, 16, 16, 16, 15, 15, 15, 14, 14, 14, 13, 13, 13, 13, 12, 12, 12, 12, 11, 11, 11, 11, 10, 10, 10, 10, 10, 9, 9, 9, 9, 9, 9, 8, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 6, 6, 6, 6, 6, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
// beam colours, red, green and blue out of 255: ember, amber, lime, green, cyan, azure, violet, purple, rose, coral, gold, mint, lavender, sky
// prettier-ignore
const PAL = [255, 60, 30, 255, 160, 20, 200, 255, 30, 30, 255, 110, 20, 230, 230, 40, 120, 255, 120, 60, 255, 230, 40, 255, 255, 40, 130, 255, 120, 90, 255, 215, 50, 120, 255, 190, 170, 130, 255, 90, 190, 255];
const NPAL = 14;
// how far the beams' directions spread, in 65536ths of a turn, at nine places on Splay
const SPREAD = [1800, 4000, 7000, 11000, 16000, 20000, 24000, 28000, 32768];
// a beam's half-width, 256ths of an LED, at nine places on Width
const WIDTH = [205, 250, 300, 360, 430, 500, 580, 670, 780];
// what the trace keeps a step, 65536ths, at 33 places on Trace: half-lives of 3 steps at 0, 30 at 0.06, 380 at 0.5 and 950 at 1
// prettier-ignore
const DEC = [52016, 63011, 64123, 64800, 65153, 65200, 65241, 65278, 65309, 65327, 65343, 65358, 65371, 65384, 65396, 65407, 65417, 65423, 65429, 65435, 65441, 65446, 65451, 65456, 65460, 65465, 65469, 65472, 65476, 65479, 65482, 65485, 65488];
const TK = 192; // the trace starts at three quarters of the light that made it
const BEAM = 67108864; // one beam in the count that sits above the light and green sums
const CUT = 6144; // and ends at 24 of 255: under that the panel hardly shows it, so it stops there

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
// the sine of a in 65536ths of a turn, Q15, read between table steps
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  const f = a & 15;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 4);
}

// a level to the LED: dark below about 40, 171 for one crossing, near full for three
const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.floor((255 * i * i) / (i * i + 8100));
// how far past the colour a level goes towards white, out of 256
const WHITE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) WHITE[i] = i < 180 ? 0 : Math.min(200, Math.floor(((i - 180) * 256) / 600));
// 65536 over n, so a sum of colours over a sum of light is their mean colour
const RCP = new Int32Array(1025);
for (let i = 1; i <= 1024; i++) RCP[i] = Math.floor(65536 / i);

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => (((next(st) >>> 16) * n) >>> 16);

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    pa: new Int32Array(NB), // phases, 2^24 a turn
    pb: new Int32Array(NB),
    ps: new Int32Array(NB),
    ra: new Int32Array(NB), // their steps
    rb: new Int32Array(NB),
    rs: new Int32Array(NB),
    col: new Int32Array(NB),
    env: new Int32Array(NB),
    life: new Int32Array(NB), // 0 steady, -1 fading out, 1 fading in
    swap: 0,
    pm: 0,
    pw: 0,
    pz: 0,
    pt: 0,
    // this step's beams
    bc: new Int32Array(NB),
    bs: new Int32Array(NB),
    bp: new Int32Array(NB),
    bq: new Int32Array(NB),
    TR: new Uint16Array(N * 3), // the trace, 256ths
    OUT: new Uint8Array(N * 3),
    // a row's sums: light, green and the count of beams packed together, pairs, triples, the light
    // along twice each beam's angle in two halves of one word, red and blue packed together
    SG: new Int32Array(W),
    E2: new Int32Array(W),
    E3: new Int32Array(W),
    Q: new Int32Array(W),
    RB: new Uint32Array(W),
    PV: new Int32Array(NB * 128), // each beam's profile at its present strength
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
  };
}

function freeColour(st, j) {
  for (;;) {
    const c = rndInt(st, NPAL);
    let used = false;
    for (let i = 0; i < NB; i++) if (i !== j && st.col[i] === c) used = true;
    if (!used) return c;
  }
}

function aim(st, i) {
  st.pa[i] = rndInt(st, 65536) << 8;
  st.pb[i] = rndInt(st, 65536) << 8;
  st.ps[i] = rndInt(st, 65536) << 8;
  st.ra[i] = 6151 + rndInt(st, 12863); // 0.011 to 0.034 a second
  st.rb[i] = 7270 + rndInt(st, 15100); // 0.013 to 0.040
  st.rs[i] = 3355 + rndInt(st, 7270); // 0.006 to 0.019
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let i = 0; i < NB; i++) st.col[i] = -1;
  for (let i = 0; i < NB; i++) {
    st.col[i] = freeColour(st, i);
    aim(st, i);
    st.env[i] = 256;
    st.life[i] = 0;
  }
  st.pm = rndInt(st, 65536) << 8;
  st.pw = rndInt(st, 65536) << 8;
  st.pz = rndInt(st, 65536) << 8;
  st.pt = rndInt(st, 65536) << 8;
  st.swap = 300 + rndInt(st, 600);
  st.TR.fill(0);
}

// a value at nine places across a knob's range, read between them; t runs 0..4096
function lerp9(tab, t) {
  const p = t * 8;
  const i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}
// the same at 33 places
function lerp33(tab, t) {
  const p = t * 32;
  const i = p >> 12;
  if (i >= 32) return tab[32];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}

function step(st) {
  // the slow life of the beams: now and then one fades out and comes back in a new colour on a new course
  if (--st.swap <= 0) {
    st.swap = 450 + rndInt(st, 900);
    const j = rndInt(st, NB);
    if (st.life[j] === 0) st.life[j] = -1;
  }
  for (let i = 0; i < NB; i++) {
    st.pa[i] = (st.pa[i] + st.ra[i]) & 0xffffff;
    st.pb[i] = (st.pb[i] + st.rb[i]) & 0xffffff;
    st.ps[i] = (st.ps[i] + st.rs[i]) & 0xffffff;
    if (st.life[i] < 0) {
      st.env[i] -= FADE;
      if (st.env[i] <= 0) {
        st.env[i] = 0;
        st.col[i] = freeColour(st, i);
        aim(st, i);
        st.life[i] = 1;
      }
    } else if (st.life[i] > 0) {
      st.env[i] += FADE;
      if (st.env[i] >= 256) {
        st.env[i] = 256;
        st.life[i] = 0;
      }
    }
  }
  st.pm = (st.pm + 3290) & 0xffffff; // a turn in 170 s
  st.pw = (st.pw + 7457) & 0xffffff; // 0.013 a second
  st.pz = (st.pz + 8347) & 0xffffff; // a sweep across the spread and back in 67 s
  st.pt = (st.pt + 11912) & 0xffffff; // the pivots' heights, up and down in 47 s

  const spread = lerp9(SPREAD, st.k2 >> 2);
  const w8 = lerp9(WIDTH, (st.k3 + 4096) >> 1);
  const kq = Math.floor(4194304 / w8); // 64 table steps to a half-width
  const r8 = 2 * w8; // past two half-widths a beam is under 12/128, and a crossing of it lights nothing
  const mean = (st.pm >> 8) + ((sinQ(st.pw >> 8) * 4000) >> 15);
  for (let i = 0; i < NB; i++) {
    // the beam's place in the spread, -2048..2047: the ten sweep it together a tenth of a sweep
    // apart, each wobbling by a fortieth on its own, so they never bunch on one side, where
    // their crossings would fall off the panel
    const sl = sinQ((st.pz >> 8) + i * 6554 + ((sinQ(st.ps[i] >> 8) * 1638) >> 15)) >> 4;
    const rel = (spread * sl) >> 12;
    const ph = (mean + rel) & 65535;
    // twice the beam's angle, which a pair of beams compares: two beams at right angles count
    // as a whole pair, two lying along each other as none. Under a quarter turn of spread the
    // angles are read as if the spread were a quarter turn, so the most opposed beams still count.
    const fi = spread <= 16384 ? sl * 8 : rel * 2;
    // as an arrow 50 long, its two parts packed in the two halves of one word
    const qk = (sinQ((fi + 16384) & 65535) * 50 + 16384) >> 15;
    const ql = (sinQ(fi & 65535) * 50 + 16384) >> 15;
    st.bq[i] = qk * 65536 + ql;
    const c = sinQ(ph + 16384);
    const s = sinQ(ph);
    // the point the beam turns about wanders over the middle three quarters of the panel, 256ths of an LED from the middle;
    // any wider and the crossings of beams with pivots far apart fall off the panel, down to one or two at a time
    const px = (sinQ(st.pa[i] >> 8) * 6144) >> 15;
    // their heights sweep together too, three tenths of a sweep apart, so the pivots never bunch at one height
    const py = (sinQ((st.pt >> 8) + i * 19661 + ((sinQ(st.pb[i] >> 8) * 1638) >> 15)) * 12288) >> 15;
    st.bc[i] = c;
    st.bs[i] = s;
    st.bp[i] = (c * px + s * py) >> 15;
  }

  const dec = lerp33(DEC, st.k4);
  const k1 = st.k1;
  const { SG, E2, E3, Q, RB, PV, TR, OUT } = st;
  for (let i = 0; i < NB; i++) {
    const env = st.env[i];
    // 0..64: ten beams at their brightest, times an arrow 50 long, stay inside half a word
    for (let a = 0; a < 128; a++) PV[i * 128 + a] = (PROF[a] * env) >> 9;
  }
  for (let y = 0; y < H; y++) {
    // the sums start each row at 0: the loop below clears every one it reads
    const y2 = 2 * y - 127;
    for (let i = 0; i < NB; i++) {
      if (st.env[i] === 0) continue;
      const c2 = 2 * st.bc[i];
      const a0 = -63 * st.bc[i] + y2 * st.bs[i];
      const p8 = st.bp[i];
      // the LEDs of this row the beam reaches: where the distance across it is under two half-widths
      let x0 = 0;
      let x1 = W - 1;
      if (c2 > 16 || c2 < -16) {
        const lo = 256 * (p8 - r8) - a0;
        const hi = 256 * (p8 + r8) + 255 - a0;
        let qa = (lo / c2) | 0;
        let qb = (hi / c2) | 0;
        if (qa > qb) {
          const t = qa;
          qa = qb;
          qb = t;
        }
        x0 = qa - 1 < 0 ? 0 : qa - 1;
        x1 = qb + 1 > W - 1 ? W - 1 : qb + 1;
      } else {
        // a beam lying nearly along the rows: the whole row, or none of it
        const da = (a0 >> 8) - p8;
        const db = ((a0 + c2 * (W - 1)) >> 8) - p8;
        if ((da >= r8 && db >= r8) || (da <= -r8 && db <= -r8)) continue;
      }
      if (x0 > x1) continue;
      const ci = st.col[i] * 3;
      // the beam's colour in six bits a channel, packed beside a 1 that counts its light; above
      // both, the count of beams that reach the LED, one a beam
      const crb = ((PAL[ci] >> 2) << 16) | (PAL[ci + 2] >> 2);
      const cgs = ((PAL[ci + 1] >> 2) << 10) | 1;
      const pv = i * 128;
      const bq = st.bq[i];
      // the distance across the beam in table steps, 65536ths, one add a LED
      const dx = (c2 * kq) >> 8;
      let t = ((a0 >> 8) - p8) * kq + dx * x0;
      for (let x = x0; x <= x1; x++, t += dx) {
        const a = (t < 0 ? -t : t) >> 16;
        if (a < 128) {
          const v = PV[pv + a];
          // above 0 on Order, the plain sums of pairs and of triples, each new beam taken against the ones before it
          if (k1 > 0) {
            const e2 = E2[x];
            E3[x] += v * e2;
            E2[x] = e2 + v * (SG[x] & 1023);
          }
          SG[x] += v * cgs + BEAM;
          RB[x] += v * crb;
          Q[x] += v * bq;
        }
      }
    }
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const sg = SG[x];
      const p = (row + x) * 3;
      if (sg !== 0) {
        const s = sg & 1023;
        let lv = 0;
        // from Order 0 up, one beam alone lights nothing, and nor does light of 16 or less: no pair
        // of it is bright enough to show
        if (k1 < 0 || (sg >= BEAM * 2 && s > 16)) {
          // the pairs, each weighed by the square of the sine of the angle between its two beams:
          // a quarter of (the light squared less the length of the summed twice-angle arrows, squared)
          const q = Q[x];
          const ql = (q << 16) >> 16;
          const qk = (q - ql) >> 16;
          const s50 = s * 50;
          let w2 = s50 * s50 - qk * qk - ql * ql;
          if (w2 < 0) w2 = 0;
          const l2 = ((w2 >> 8) * 157) >> 16;
          if (k1 === 0) {
            lv = l2;
          } else if (k1 < 0) {
            lv = (l2 * (4096 + k1) + ((s * 308) >> 8) * -k1) >> 12;
          } else {
            lv = (l2 * (4096 - k1) + (((E3[x] >> 11) * 384) >> 8) * k1) >> 12;
          }
        }
        if (lv > 1023) lv = 1023;
        const rb = RB[x];
        SG[x] = 0;
        if (k1 > 0) {
          E2[x] = 0;
          E3[x] = 0;
        }
        Q[x] = 0;
        RB[x] = 0;
        // under 6 the tone is 0, and the LED shows only its trace, as where no beam is
        if (lv > 5) {
          // the mean colour of the beams here, times four, then the level
          const t = TONE[lv];
          const wh = WHITE[lv];
          const rc = RCP[s];
          let r = ((((rb >>> 16) * rc) >> 14) * t) >> 8;
          let g = (((((sg >> 10) & 65535) * rc) >> 14) * t) >> 8;
          let b = ((((rb & 65535) * rc) >> 14) * t) >> 8;
          r += ((255 - r) * wh) >> 8;
          g += ((255 - g) * wh) >> 8;
          b += ((255 - b) * wh) >> 8;
          let tr = (TR[p] * dec) >>> 16;
          if (tr < CUT) tr = 0;
          let tg = (TR[p + 1] * dec) >>> 16;
          if (tg < CUT) tg = 0;
          let tb = (TR[p + 2] * dec) >>> 16;
          if (tb < CUT) tb = 0;
          if (r * TK > tr) tr = r * TK;
          if (g * TK > tg) tg = g * TK;
          if (b * TK > tb) tb = b * TK;
          TR[p] = tr;
          TR[p + 1] = tg;
          TR[p + 2] = tb;
          OUT[p] = r > tr >> 8 ? r : tr >> 8;
          OUT[p + 1] = g > tg >> 8 ? g : tg >> 8;
          OUT[p + 2] = b > tb >> 8 ? b : tb >> 8;
          continue;
        }
      }
      // only the trace, and most of the panel has none. Where the trace is 0 the frame already is:
      // an LED shows the larger of its light and its trace, and its light goes into its trace
      let tr = TR[p];
      let tg = TR[p + 1];
      let tb = TR[p + 2];
      if ((tr | tg | tb) === 0) continue;
      tr = (tr * dec) >>> 16;
      if (tr < CUT) tr = 0;
      tg = (tg * dec) >>> 16;
      if (tg < CUT) tg = 0;
      tb = (tb * dec) >>> 16;
      if (tb < CUT) tb = 0;
      TR[p] = tr;
      TR[p + 1] = tg;
      TR[p + 2] = tb;
      OUT[p] = tr >> 8;
      OUT[p + 1] = tg >> 8;
      OUT[p + 2] = tb >> 8;
    }
  }
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const OUT = params.st.OUT;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = (row + x) * 3;
      display.setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
}
