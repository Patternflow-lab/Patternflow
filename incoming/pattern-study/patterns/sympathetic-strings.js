// ===== Patternflow pattern =====
// Title:   Sympathetic Strings
// Family:  sympathy
// Idea:    A row of strings hangs in the dark, each ringing at a pitch set by its length, and a plucked string can pass its ringing only to a string with a partial within a fraction of a semitone of one of its own, so ringing travels by kinship and not by distance: a pluck swells one string into a glowing spindle, and strings of the same colour across the panel swell after it and trade the ringing back and forth in slow beats while every other string stays a thin line.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 440; sympathetic resonance (the sympathetic strings of the viola d'amore and the sitar), drawn as coupled modes in a rotating frame, each pair of partials trading amplitude by an exact rotation every step
// Round:   440
// ===============================
// @matrix 64x128
// @knobs Tuning=-1..1, Strings=0..4, Partials=-1..1, Bridge=-1..1
//
// Knob 1: Tuning. How many strings are cut to one harmonic scale: at -1 every length is free and a pluck mostly rings alone; at 0 about half the strings take lengths that are small fractions of one long string, so families of one colour form; at 1 all of them do, and every pluck finds kin.
// Knob 2: Strings. How many strings hang across the panel, from 6 to 22.
// Knob 3: Partials. How much of each pluck goes into the overtones: at -1 none, so each string swells into one spindle and only strings of one pitch answer each other; at 0 a little, so octaves answer too; at 1 up to the sixth partial, so a string rings in two, three or more loops of different colours and answers fifths as well.
// Knob 4: Bridge. How loosely the strings share the bridge: at -1 hardly at all, so a pluck stays on its string; at 0 a twin answers within a few seconds and the two trade the ringing in slow beats; at 1 the ringing races through a family and reaches strings up to a semitone out of tune.

const W = 64;
const H = 128;
const N = W * H;
const NS = 22; // strings at most
const NH = 6; // partials a string
const NM = NS * NH; // modes
const TICK = 16667; // microseconds a step
const WARM = 420; // steps run before the first frame: 7 s
const FADE = 4; // a string fades in or out by 4/256 a step

// the lengths one harmonic scale gives, sixteenths of an LED, the long string 120 LEDs: 1, 1/2, 2/3, 3/4, 1/3, 3/5, 4/5, 2/5, 1/4, 5/6, 3/8, 5/8, 1/5, 4/9, 8/9, 1/6
// prettier-ignore
const TUNE = [1920, 960, 1280, 1440, 640, 1152, 1536, 768, 480, 1600, 720, 1200, 384, 853, 1707, 320];
const NT = 16;
// each place on the scale and its mirror, long for short: the longest and the shortest, the second longest and the second shortest
const TM = [15, 5, 7, 10, 6, 1, 4, 2, 9, 8, 3, 13, 14, 11, 12, 0];
const MIDL = 1100; // the middle length a set of strings is kept around, sixteenths of an LED: about 69 LEDs
// a partial's pitch above its string's, 256ths of a semitone: 12 log2 n
const H12 = [0, 3072, 4869, 6144, 7133, 7941];
// the twelve pitch classes' colours, red, green and blue: rose, orange, amber, yellow, lime, green, teal, azure, blue, violet, purple, magenta
// prettier-ignore
const PC = [255, 70, 95, 255, 115, 50, 255, 175, 40, 235, 230, 60, 150, 240, 60, 50, 230, 110, 30, 220, 200, 45, 170, 255, 75, 105, 255, 145, 80, 255, 215, 70, 255, 255, 60, 185];
// what a partial keeps a step, 65536ths: the first rings about 4.5 s, the sixth about 1.6 s
const DMP = [65303, 65200, 65097, 64994, 64892, 64790];
// each partial's weight, out of 4096, at nine places on Partials: in a pluck and in what the bridge hands on
// prettier-ignore
const PW = [
  4096, 0, 0, 0, 0, 0,
  4096, 600, 0, 0, 0, 0,
  4096, 1300, 300, 0, 0, 0,
  4096, 1900, 800, 250, 0, 0,
  4096, 2400, 1300, 650, 300, 100,
  4096, 2800, 1800, 1100, 650, 350,
  4096, 3200, 2300, 1600, 1100, 700,
  4096, 3500, 2800, 2100, 1600, 1150,
  4096, 3800, 3300, 2700, 2200, 1700,
];
// the bridge's coupling at nine places on Bridge, in 65536ths of a turn a step for two full-weight partials
const KAP = [2, 10, 40, 100, 160, 230, 320, 450, 640];
// how far apart in frequency two partials can be and still be paired, at the same nine places
const WIN = [40, 100, 220, 380, 520, 700, 950, 1300, 1800];
// the light of the spindles the player listens for, summed over the panel: above the first it waits, below the second it
// plucks sooner. A panel's worth of spindles in the middle of a minute's playing is about 120000.
const GHI = 140000;
const GLO = 105000;
const OMQ = 342; // a frequency unit turns the rotating frame by 342/256 of a 65536th of a turn a step: about 2 radians a second a semitone at 60 LEDs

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
// sin squared over half a turn in 256 steps, Q15: a partial's swing along its string
const SQ = new Int32Array(256);
for (let k = 0; k < 256; k++) {
  const s = SIN[k * 8];
  SQ[k] = (s * s) >> 15;
}
// a length in sixteenths of an LED, 256 to 2047, to its pitch class: 256ths of a semitone above 128 LEDs, from a
// base-2 logarithm worked out by repeated squaring in integers
const PCL = new Int32Array(2048);
for (let l = 256; l < 2048; l++) {
  let e = 8;
  let x = l * 256; // l = 2^e x / 65536, x in [65536, 131072)
  while (x >= 131072) {
    x = Math.floor(x / 2);
    e++;
  }
  let y = 0;
  for (let b = 15; b >= 0; b--) {
    x = Math.floor((x * x) / 65536);
    if (x >= 131072) {
      x = Math.floor(x / 2);
      y += 1 << b;
    }
  }
  // log2(l) = e + y / 65536; 12 log2(2048 / l) in 256ths
  const lg = (e - 11) * 65536 + y;
  PCL[l] = Math.floor((-lg * 3072 + 32768) / 65536);
}
// a partial's swing to the half-width of its spindle, sixteenths of an LED: about 3.2 LEDs at an amplitude of 1
const WT = new Int32Array(1024);
for (let k = 0; k < 1024; k++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= k * 256) r++;
  WT[k] = (r * 51) >> 8;
}
// a swing to the spindle's light, out of 255
const LT = new Int32Array(1024);
for (let k = 0; k < 1024; k++) LT[k] = Math.floor((255 * k) / (k + 24));
// how much of its time a swinging string spends left of x, out of 4096, for x from the middle (0) to the rim (256):
// 2048 + 4096 asin(x) / pi. A string spends longest at the ends of its swing, so its spindle has bright rims.
// The arcsine comes from searching the sine table, so the twin builds the same numbers.
const AC = new Int32Array(257);
for (let k = 0; k <= 256; k++) {
  const t = k * 128;
  let a = 0;
  while (a < 1024 && SIN[a + 1] <= t) a++;
  let a16 = a * 16;
  if (a < 1024) a16 += Math.floor(((t - SIN[a]) * 16) / (SIN[a + 1] - SIN[a]));
  AC[k] = 2048 + (a16 >> 3);
}
function acdf(k) {
  if (k >= 256) return 4096;
  if (k <= -256) return 0;
  return k >= 0 ? AC[k] : 4096 - AC[-k];
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    // the strings
    rl: new Int32Array(NS), // free length, sixteenths of an LED
    ri: new Int32Array(NS), // its place on the scale
    th: new Int32Array(NS), // where on Tuning it takes that place
    yr: new Int32Array(NS), // how far down the room left it hangs: a phase, 2^24 a turn, so it slides slowly up and down
    hr: new Int32Array(NS), // and that slide's step
    dp: new Int32Array(NS), // its slow drift out of tune, a phase, 2^24 a turn
    dr: new Int32Array(NS), // and that drift's step
    env: new Int32Array(NS),
    life: new Int32Array(NS), // 0 steady, -1 fading out, 1 fading in
    len: new Int32Array(NS), // this step's length, sixteenths
    // the partials: amplitude in Q12, real and imaginary, in a frame turning with each string's pitch
    re: new Int32Array(NM),
    im: new Int32Array(NM),
    fq: new Int32Array(NM), // this step's frequency
    ord: new Int32Array(NM), // the partials sorted by frequency
    nm: 0,
    pluck: 0,
    strum: 0,
    sdir: 0,
    sat: 0,
    sleft: 0,
    scd: 0,
    cue: 0,
    glow: -1, // the spindles' light at the last frame, -1 before the first
    restr: 0,
    OUT: new Uint8Array(N * 3),
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
  };
}

function newString(st, i) {
  st.rl[i] = 288 + rndInt(st, 1697); // 18 to 124 LEDs
  st.ri[i] = rndInt(st, NT);
  st.th[i] = rndInt(st, 7373) - 3687; // spread over Tuning's middle nine tenths
  st.yr[i] = rndInt(st, 65536) << 8;
  st.dp[i] = rndInt(st, 65536) << 8;
  st.dr[i] = 2800 + rndInt(st, 4200); // a drift in 100 to 250 s
  st.hr[i] = 1100 + rndInt(st, 1700); // a slide down and back up in 100 to 250 s
  for (let n = 0; n < NH; n++) {
    st.re[i * NH + n] = 0;
    st.im[i * NH + n] = 0;
  }
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let i = 0; i < NS; i++) {
    newString(st, i);
    st.env[i] = 256;
    st.life[i] = 0;
  }
  st.pluck = 30;
  st.cue = WARM - 24;
  st.glow = -1;
  st.strum = 900 + rndInt(st, 1800);
  st.restr = 240 + rndInt(st, 480);
  st.sleft = 0;
  st.OUT.fill(0);
}

// a value at nine places across a knob's range, read between them; t runs 0..4096
function lerp9(tab, t) {
  const p = t * 8;
  const i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}

function count(st) {
  return 6 + (st.k2 >> 10);
}

// pluck string i at a point 0.12 to 0.35 of the way along: each partial gets sin(n pi p) / n, weighed by Partials
function pluck(st, i, amp) {
  if (st.env[i] < 128) return;
  const pos = 7864 + rndInt(st, 15073); // 65536ths of the length, 0.12 to 0.35
  const t3 = (st.k3 + 4096) >> 1;
  for (let n = 0; n < NH; n++) {
    const w = (lerp9Col(PW, n, t3) * amp) >> 12;
    if (w <= 0) continue;
    const s = sinQ(((n + 1) * pos) >> 1); // half a turn is 32768
    const a = Math.floor((((s * w) >> 15) * 3) / (2 * (n + 1))); // Q12
    const q = rndInt(st, 65536);
    const m = i * NH + n;
    st.re[m] += (a * sinQ(q + 16384)) >> 15;
    st.im[m] += (a * sinQ(q)) >> 15;
    if (st.re[m] > 16383) st.re[m] = 16383;
    if (st.re[m] < -16383) st.re[m] = -16383;
    if (st.im[m] > 16383) st.im[m] = 16383;
    if (st.im[m] < -16383) st.im[m] = -16383;
  }
}
// column n of the nine-row table, read at t
function lerp9Col(tab, n, t) {
  const p = t * 8;
  const i = p >> 12;
  if (i >= 8) return tab[8 * NH + n];
  return tab[i * NH + n] + (((tab[(i + 1) * NH + n] - tab[i * NH + n]) * (p & 4095)) >> 12);
}

function lengthOf(st, i) {
  // Tuning moves a string from its free length to its place on the scale across a tenth of the knob
  const k = st.k1 - st.th[i];
  let f = k <= -205 ? 0 : k >= 205 ? 410 : k + 205;
  const base = st.rl[i] + Math.floor(((TUNE[st.ri[i]] - st.rl[i]) * f) / 410);
  // and a drift of 1.5% either way, slow, its own for each string
  return base + ((base * ((sinQ(st.dp[i] >> 8) * 61) >> 15)) >> 12);
}

// the string with the most kin inside the bridge's window, partial against partial and weighed as the bridge weighs
// them: the opening plucks it, so the first seconds show one string answering another
function kinned(st) {
  const ns = count(st);
  const t3 = (st.k3 + 4096) >> 1;
  const win = lerp9(WIN, (st.k4 + 4096) >> 1);
  let best = 0;
  let top = -1;
  for (let i = 0; i < ns; i++) {
    if (st.env[i] < 128) continue;
    const fi = Math.floor(4194304 / st.len[i]);
    let sc = 0;
    for (let j = 0; j < ns; j++) {
      if (j === i || st.env[j] < 128) continue;
      const fj = Math.floor(4194304 / st.len[j]);
      for (let n = 0; n < NH; n++) {
        const wn = lerp9Col(PW, n, t3);
        if (wn <= 0) continue;
        for (let m = 0; m < NH; m++) {
          const wm = lerp9Col(PW, m, t3);
          if (wm <= 0) continue;
          let df = (n + 1) * fi - (m + 1) * fj;
          if (df < 0) df = -df;
          if (df >= win) continue;
          sc += (((wn * wm) >> 12) * (4096 - Math.floor((df * 4096) / win))) >> 12;
        }
      }
    }
    if (sc > top) {
      top = sc;
      best = i;
    }
  }
  return best;
}

function step(st) {
  const ns = count(st);
  // the slow life of the strings: now and then one is taken down and another hung in its place
  if (--st.restr <= 0) {
    st.restr = 480 + rndInt(st, 480); // one every 8 to 16 s
    const j = rndInt(st, ns);
    if (st.life[j] === 0) st.life[j] = -1;
  }
  for (let i = 0; i < NS; i++) {
    st.dp[i] = (st.dp[i] + st.dr[i]) & 0xffffff;
    st.yr[i] = (st.yr[i] + st.hr[i]) & 0xffffff;
    if (st.life[i] < 0) {
      st.env[i] -= FADE;
      if (st.env[i] <= 0) {
        st.env[i] = 0;
        newString(st, i);
        // keep the set even: a set of long strings glows nearly twice as much as a set of short ones, so a new string
        // that would push the set further the way it already leans is mirrored, its free length and its place on the scale
        const ns2 = count(st);
        if (i < ns2) {
          let tot = 0;
          for (let j = 0; j < ns2; j++) if (j !== i) tot += st.len[j];
          const long = tot > MIDL * (ns2 - 1);
          if (long === lengthOf(st, i) > MIDL) {
            st.rl[i] = 2272 - st.rl[i];
            st.ri[i] = TM[st.ri[i]];
          }
        }
        st.life[i] = 1;
      }
    } else if (st.life[i] > 0) {
      st.env[i] += FADE;
      if (st.env[i] >= 256) {
        st.env[i] = 256;
        st.life[i] = 0;
      }
    }
    st.len[i] = lengthOf(st, i);
  }
  // a pluck every 0.6 to 2 s, but the player listens: while the panel still glows it waits, and when the ringing has
  // died down it plucks sooner; and now and then a strum across four to seven neighbours
  if (--st.pluck <= 0) {
    if (st.glow > GHI) st.pluck = 12;
    else {
      st.pluck = st.glow >= 0 && st.glow < GLO ? 18 + rndInt(st, 42) : 36 + rndInt(st, 84);
      pluck(st, rndInt(st, ns), 4096);
    }
  }
  // and the opening's own, 0.4 s before the first frame
  if (st.cue > 0 && --st.cue === 0) pluck(st, kinned(st), 4096);
  if (--st.strum <= 0) {
    st.strum = 1800 + rndInt(st, 2400);
    st.sleft = 4 + rndInt(st, 4);
    st.sdir = rndInt(st, 2) * 2 - 1;
    st.sat = st.sdir > 0 ? rndInt(st, ns >> 1) : ns - 1 - rndInt(st, ns >> 1);
    st.scd = 0;
  }
  if (st.sleft > 0 && --st.scd <= 0) {
    st.scd = 7;
    if (st.sat >= 0 && st.sat < ns) pluck(st, st.sat, 3000);
    st.sat += st.sdir;
    st.sleft--;
  }
  // each partial's frequency, and its turn in the rotating frame; strings past the count are silent
  const t3 = (st.k3 + 4096) >> 1;
  let nm = 0;
  for (let i = 0; i < NS; i++) {
    const on = i < ns && st.env[i] > 0;
    const inv = Math.floor(4194304 / st.len[i]); // 2^22 over the length
    for (let n = 0; n < NH; n++) {
      const m = i * NH + n;
      if (!on) {
        st.re[m] = 0;
        st.im[m] = 0;
        continue;
      }
      const f = (n + 1) * inv;
      st.fq[m] = f;
      // turn by its frequency and keep what the string keeps
      const a = (f * OMQ) >> 8;
      const c = sinQ(a + 16384);
      const s = sinQ(a);
      let r = st.re[m];
      let q = st.im[m];
      const r2 = (r * c + q * s) >> 15;
      const q2 = (q * c - r * s) >> 15;
      r = (r2 * DMP[n]) >> 16;
      q = (q2 * DMP[n]) >> 16;
      if (r > -3 && r < 3) r = 0;
      if (q > -3 && q < 3) q = 0;
      st.re[m] = r;
      st.im[m] = q;
      if (lerp9Col(PW, n, t3) > 0) st.ord[nm++] = m;
    }
  }
  // sort by frequency; the order barely changes from step to step, so insertion is quick
  const { ord, fq, re, im } = st;
  for (let a = 1; a < nm; a++) {
    const m = ord[a];
    const f = fq[m];
    let b = a - 1;
    while (b >= 0 && (fq[ord[b]] > f || (fq[ord[b]] === f && ord[b] > m))) {
      ord[b + 1] = ord[b];
      b--;
    }
    ord[b + 1] = m;
  }
  // every pair of partials close enough in frequency trades amplitude by an exact rotation:
  // A' = A cos k + i B sin k, B' = B cos k + i A sin k, which keeps the pair's energy
  const t4 = (st.k4 + 4096) >> 1;
  const kap = lerp9(KAP, t4);
  const win = lerp9(WIN, t4);
  for (let a = 0; a < nm; a++) {
    const u = ord[a];
    const iu = (u / NH) | 0;
    const wu = lerp9Col(PW, u - iu * NH, t3);
    for (let b = a + 1; b < nm; b++) {
      const v = ord[b];
      const df = fq[v] - fq[u];
      if (df >= win) break;
      const iv = (v / NH) | 0;
      if (iv === iu) continue;
      const wv = lerp9Col(PW, v - iv * NH, t3);
      // full strength when they match, falling to nothing at the edge of the window
      const near = 4096 - Math.floor((df * 4096) / win);
      const k = (((((kap * wu) >> 12) * wv) >> 12) * near) >> 12;
      if (k <= 0) continue;
      const c = sinQ(k + 16384);
      const s = sinQ(k);
      const ar = re[u];
      const ai = im[u];
      const br = re[v];
      const bi = im[v];
      re[u] = (ar * c - bi * s) >> 15;
      im[u] = (ai * c + br * s) >> 15;
      re[v] = (br * c - ai * s) >> 15;
      im[v] = (bi * c + ar * s) >> 15;
    }
  }
}

function render(st) {
  const OUT = st.OUT;
  OUT.fill(0);
  let glow = 0;
  const ns = count(st);
  const sp16 = Math.floor(1024 / ns); // the spacing, sixteenths of an LED
  const wmax = Math.min(96, Math.floor((sp16 * 7) / 8)); // a spindle reaches at most 7/8 of the way to its neighbour, and 6 LEDs
  const en = new Int32Array(NH);
  const cr = new Int32Array(NH);
  const cg = new Int32Array(NH);
  const cb = new Int32Array(NH);
  for (let i = 0; i < ns; i++) {
    const env = st.env[i];
    if (env === 0) continue;
    const xc = (((i * 2 + 1) * sp16) >> 1) >> 4;
    const l16 = st.len[i];
    const L = l16 >> 4;
    const yq = 32768 + ((sinQ(st.yr[i] >> 8) * 32767) >> 15); // 65536ths of the room left
    const y0 = 1 + (((125 - L) * yq) >> 16);
    const pcs = PCL[l16];
    for (let n = 0; n < NH; n++) {
      const m = i * NH + n;
      const r = st.re[m];
      const q = st.im[m];
      en[n] = (r * r + q * q) >> 14; // Q10
      // the partial's colour, from its pitch class
      const p = (pcs + H12[n]) % 3072;
      const c = p >> 8;
      const f = p & 255;
      const c2 = c === 11 ? 0 : c + 1;
      cr[n] = PC[c * 3] + (((PC[c2 * 3] - PC[c * 3]) * f) >> 8);
      cg[n] = PC[c * 3 + 1] + (((PC[c2 * 3 + 1] - PC[c * 3 + 1]) * f) >> 8);
      cb[n] = PC[c * 3 + 2] + (((PC[c2 * 3 + 2] - PC[c * 3 + 2]) * f) >> 8);
    }
    // the string at rest: a thin line of its own colour
    const br = (cr[0] * 72 * env) >> 16;
    const bg = (cg[0] * 72 * env) >> 16;
    const bb = (cb[0] * 72 * env) >> 16;
    const rl = Math.floor(16777216 / L);
    for (let yy = 0; yy <= L; yy++) {
      const y = y0 + yy;
      const t = (yy * rl) >> 16; // 0..256 along the string
      let tot = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let n = 0; n < NH; n++) {
        if (en[n] === 0) continue;
        const mm = (en[n] * SQ[(t * (n + 1)) & 255]) >> 15;
        tot += mm;
        sr += mm * cr[n];
        sg += mm * cg[n];
        sb += mm * cb[n];
      }
      const row = y * W;
      // the line itself
      {
        const p = (row + xc) * 3;
        OUT[p] = Math.min(255, OUT[p] + br);
        OUT[p + 1] = Math.min(255, OUT[p + 1] + bg);
        OUT[p + 2] = Math.min(255, OUT[p + 2] + bb);
      }
      if (tot < 4) continue;
      const ti = tot >> 2 > 1023 ? 1023 : tot >> 2;
      let w16 = WT[ti];
      if (w16 > wmax) w16 = wmax;
      if (w16 < 6) w16 = 6;
      const lv = (LT[ti] * env) >> 8;
      const r = Math.floor(sr / tot);
      const g = Math.floor(sg / tot);
      const b = Math.floor(sb / tot);
      // each LED takes the share of the swing that falls across its width, scaled so the rims are full
      const rw = Math.floor(65536 / w16);
      const gain = (w16 * 2 + 16) * 11;
      const R = (w16 >> 4) + 1;
      for (let dx = -R; dx <= R; dx++) {
        const x = xc + dx;
        if (x < 0 || x >= W) continue;
        const x16 = dx * 16;
        const sh = acdf(((x16 + 8) * rw) >> 8) - acdf(((x16 - 8) * rw) >> 8);
        if (sh <= 0) continue;
        let pv = (sh * gain) >> 8;
        if (pv > 4096) pv = 4096;
        const v = (lv * pv) >> 12;
        glow += v;
        const p = (row + x) * 3;
        OUT[p] = Math.min(255, OUT[p] + ((r * v) >> 8));
        OUT[p + 1] = Math.min(255, OUT[p + 1] + ((g * v) >> 8));
        OUT[p + 2] = Math.min(255, OUT[p + 2] + ((b * v) >> 8));
      }
    }
    // the two pegs, short and pale
    const pv = (90 * env) >> 8;
    for (let e = 0; e < 2; e++) {
      const y = e === 0 ? y0 : y0 + L;
      for (let dx = -1; dx <= 1; dx++) {
        const x = xc + dx;
        if (x < 0 || x >= W) continue;
        const p = (y * W + x) * 3;
        OUT[p] = Math.min(255, OUT[p] + ((230 * pv) >> 8));
        OUT[p + 1] = Math.min(255, OUT[p + 1] + ((205 * pv) >> 8));
        OUT[p + 2] = Math.min(255, OUT[p + 2] + ((180 * pv) >> 8));
      }
    }
  }
  st.glow = glow;
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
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
  render(st);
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
