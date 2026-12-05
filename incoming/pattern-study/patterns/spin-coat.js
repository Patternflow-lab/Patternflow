// ===== Patternflow pattern =====
// Title:   Spin Coat
// Family:  spincoat
// Idea:    A film of resist on a spinning wafer is painted in thin-film interference colours, black where it is thinnest, and each new front of resist that sweeps outward across it lays the colours up the scale again and then thins away behind itself, while striation arms swept back like spiral streaks curve through the bands.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: thin-film interference colours (Newton's scale, the order of colours a film shows as it thickens) and spin coating (Emslie, Bonner and Peck, 1958, thickness falling as the inverse square root of the time spun, year from memory); the front scheduler, the colour table and the drawing original, pattern round 353
// Round:   353
// ===============================
// @matrix 64x128
// @knobs Arms=-1..1, Viscosity=0..4, Dispense=-1..1, Index=-1..1
//
// Knob 1: Arms. How many striation arms run round the whole wafer: none at -1, where the film is pure concentric arcs, then 2 at -0.5, 7 at 0 (the opening), 16 at 0.5 and 28 at 1. Each arm is swept back as it runs outward and cuts a dark ridge into the film, shallower the more of them there are, so the panel sees a few thick streaks at 7 and a comb of thin ones at 28.
// Knob 2: Viscosity. How stiff the resist is, from 0 to 4 with 2 the opening. Runny resist at 0 runs fast in broad soft fronts, thins within about 7 s and leaves a faint bead at the rim; thick resist at 4 runs slowly in sharp fronts, lays a little more film, thins over about 14 s and piles a heavy bead of crowded fringes at the rim.
// Knob 3: Dispense. How often new resist is dropped: every 20 s on average at -1, every 7 s at 0 (the opening) and every 2.9 s at 1. Fronts also run 1.5 times faster at 1 and a third slower at -1 than at 0, and carry a quarter more film at 1 than at -1, so at the low end one slow thin front leaves a nearly settled film and at the high end fronts follow each other close in concentric rings.
// Knob 4: Index. The refractive index of the film, 1.3 at -1, 1.88 at the opening 0.06 and 2.4 at 1. It multiplies the optical thickness, so a higher index fits more fringes into the same film and carries the colours on to paler, higher orders, while a low one stretches the film over a few wide bands and, to keep the glass from going dark, lays a little more of it.
//
// The picture. The wafer is far bigger than the panel. Its centre lies 42 LEDs left of the left edge and 28 below the bottom, so the panel is a window 51 to 188 LEDs from the centre, full of arcs and swept spiral arms, never a target. Where the film is thinnest it is black. Thicker, a spot goes through straw, gold, magenta, blue and green and on to the pale pinks and greens of the high orders. No one hue tints it.
//
// The film. A dispense starts a front at the centre that runs outward, at the opening 5 to 10 LEDs a second. Behind it the film is fresh and thick and thins as the inverse square root of the time since the front passed, and thins again with the distance behind it, so each front leaves a wake that falls away inward and the colours at any spot walk down the scale until the next front arrives and sends them up. The newest front wins wherever it has passed, which keeps the thickness bounded for ever, and a front that has crossed the whole window is dropped with every older one. At most 12 fronts live at once. Fronts overtake each other, the gap to the next dispense is 0.6 to 1.4 times the mean, and the first frame already holds the last 110 s of dispenses. Slow swells ride on the settled film. At the rim the film piles into a bead that flares as each front reaches it, and past the rim the glass is bare. Each arm also leans the film a little in radius along its ridge, so it bends the fringes as well as darkening them.
//
// The device twin, spin-coat.h, draws the same frames: everything per LED is integer arithmetic on tables built at load (a sine, the ridge of an arm, a smoothstep, an inverse square root, the distance and angle of every LED from the wafer centre and the colour table, 2048 steps of optical thickness, each the sum of 24 wavelengths of the film's two-face interference), the clocks count microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NPX = W * H;
const CX = -42;
const CY = 156;
const NR = 224; // radial bins, one LED each
const MAXF = 12; // fronts alive at once
const RB = 164; // radius of the crest of the edge bead
const WB = 36; // the bead rises over this many LED
const WF = 26; // and the film falls to bare glass over this many more
const LN = 2048; // colour table: 256 steps an order, 8 orders
const JN = 24 * 32; // inverse square root table: 32 steps a decay length, 24 lengths
const FLOOR = 80; // the thinnest settled film at the opening, Q10 orders
const ASET = 55; // striation depth on the settled film, Q10 orders
const AFR = 130; // and just behind a fresh front
const PRIME_US = 110000000;
const GL = 6400; // and a wake wants this many (Q8 of 25)
const GW = 4275; // a step of one order in the film wants this many LED (Q8 of 16.7)
const SW0 = 110, SW1 = 70, SW2 = 50; // the swells, Q10 orders

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// a striation's cross-section over one arm, 0..256: a ridge (raised cosine to the 1.4)
const STR = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const c = 0.5 + 0.5 * Math.cos((i * 2 * Math.PI) / 1024);
  STR[i] = Math.round(256 * Math.pow(c, 1.1));
}
// smoothstep 0..256 in Q8
const SMS = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const t = i / 256;
  SMS[i] = Math.round(256 * t * t * (3 - 2 * t));
}
// 1/sqrt(1 + x/L) in Q10 at 32 steps a decay length
const ISQ = new Int32Array(JN + 2);
for (let j = 0; j < JN + 2; j++) ISQ[j] = Math.round(1024 / Math.sqrt(1 + j / 32));
// how far each LED lies from the wafer centre (Q6 LED) and at what angle (Q16 turns)
const RT = new Uint16Array(NPX);
const TT = new Uint16Array(NPX);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - CX;
    const dy = y + 0.5 - CY;
    RT[y * W + x] = Math.round(Math.sqrt(dx * dx + dy * dy) * 64);
    let a = Math.atan2(dy, dx) / (2 * Math.PI);
    a -= Math.floor(a);
    TT[y * W + x] = Math.round(a * 65536) & 0xffff;
  }
// how far an arm has swept back by each radius, Q16 turns
const SWB = new Int32Array(NR + 2);
for (let i = 0; i < NR + 2; i++) SWB[i] = Math.round(0.32 * 65536 * Math.pow(i / RB, 0.75));
// the bead rising to the crest, and the film falling away past it, Q8
const BR = new Int32Array(NR + 2);
const MR = new Int32Array(NR + 2);
for (let i = 0; i < NR + 2; i++) {
  const u = Math.min(1, Math.max(0, (i - (RB - WB)) / WB));
  BR[i] = Math.round(256 * u * u * (3 - 2 * u));
  const v = Math.min(1, Math.max(0, (i - RB) / WF));
  MR[i] = Math.round(256 * (1 - v * v * (3 - 2 * v)));
}
// how deep a striation cuts into the film, Q8, by the number of arms: shallower as they crowd
const AMN = new Int32Array(32);
for (let i = 0; i < 32; i++) AMN[i] = Math.round(256 * 0.92 * Math.min(1, Math.pow(7 / Math.max(1, i), 0.5)));
// how often (microseconds) and how fast and how much, by Dispense in 65 steps
const TAU = new Int32Array(65);
const FLR = new Int32Array(65);
const SPDS = new Int32Array(65);
const AMT = new Int32Array(65);
for (let i = 0; i < 65; i++) {
  const k = (i - 32) / 32;
  TAU[i] = Math.round(7e6 * Math.pow(k < 0 ? 2.9 : 2.4, -k));
  SPDS[i] = Math.round(256 * Math.pow(1.5, k));
  AMT[i] = Math.round(256 * (0.9 + 0.25 * (k + 1) * 0.5));
  FLR[i] = Math.round(FLOOR + 380 * Math.max(0, -k) * Math.max(0, -k));
}
// the colour of a film by optical thickness: 24 wavelengths of the interference of its two faces, through the eye's response
const LUT = new Uint8Array(LN * 3);
{
  const NL = 24;
  const g = (l, mu, s1, s2) => {
    const t = (l - mu) / (l < mu ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  };
  const wl = new Float64Array(NL), wr = new Float64Array(NL), wg = new Float64Array(NL), wb = new Float64Array(NL);
  let sr = 0, sg = 0, sb = 0;
  for (let m = 0; m < NL; m++) {
    const l = 400 + m * 13;
    wl[m] = l;
    const X = 1.056 * g(l, 599.8, 37.9, 31) + 0.362 * g(l, 442, 16, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    const Y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    const Z = 1.217 * g(l, 437, 11.8, 36) + 0.681 * g(l, 459, 26, 13.8);
    wr[m] = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
    wg[m] = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
    wb[m] = 0.0557 * X - 0.204 * Y + 1.057 * Z;
    sr += wr[m];
    sg += wg[m];
    sb += wb[m];
  }
  // a film that reflects everything equally is white
  for (let m = 0; m < NL; m++) {
    wr[m] /= sr;
    wg[m] /= sg;
    wb[m] /= sb;
  }
  const enc = (v) => {
    v = v < 0 ? 0 : v > 1 ? 1 : v;
    return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  };
  for (let i = 0; i < LN; i++) {
    const nh = (i / 256) * 275; // optical thickness in nm, 275 nm to an order
    let r = 0, gg = 0, b = 0;
    for (let m = 0; m < NL; m++) {
      const I = 0.5 - 0.5 * Math.cos((4 * Math.PI * nh) / wl[m]);
      r += I * wr[m];
      gg += I * wg[m];
      b += I * wb[m];
    }
    // the first order is a dark glass: it climbs from black to the gold of the second
    const t = Math.min(1, Math.max(0, (i / 256 - 0.55) / 0.35));
    const d = t * t * (3 - 2 * t);
    const gd = 0.92 * Math.pow(d, 1.3);
    LUT[i * 3] = enc(r * gd);
    LUT[i * 3 + 1] = enc(gg * gd);
    LUT[i * 3 + 2] = enc(b * gd);
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false,
    nf: 0,
    R: new Int32Array(MAXF), AGE: new Int32Array(MAXF), V: new Int32Array(MAXF), S: new Int32Array(MAXF), X: new Uint8Array(MAXF),
    wait: 0, flare: 0,
    se: new Int32Array(MAXF), Lk: new Int32Array(MAXF), hw: new Int32Array(MAXF), wk: new Int32Array(MAXF), iw: new Int32Array(MAXF),
    PF: new Int32Array(NR + 2), AM: new Int32Array(NR + 2), SW: new Int32Array(NR + 2), DR: new Int32Array(NR + 2),
    // knob-derived
    N: 10, ki3: 32, nq: 480, SV: 256, Lq: 0, wq: 0, TE: 0, FL: 80, am: 256, sm: 256, bead: 0, vsQ: 256, amtQ: 256, swq: 256,
    // 32-bit clocks
    rot: 0, slow: 0x2545f491, c0: 0x9e3779b9, c1: 0x7f4a7c15, c2: 0x6a09e667,
  };
}

// a new front, which has been running for age microseconds
function addFront(st, age) {
  const u2 = rnd32() >>> 16;
  const u3 = rnd32() >>> 16;
  const v = 1250 + ((u2 * 1250) >> 16); // base speed, Q8 LED a second: about 5 to 10
  const s0 = 1300 + ((u3 * 500) >> 16); // base strength, Q10 orders
  if (st.nf === MAXF) dropOldest(st, 1);
  const k = st.nf++;
  const vel = (v * st.vsQ) >> 8;
  st.R[k] = Math.floor((vel * age) / 1048576);
  st.AGE[k] = age;
  st.V[k] = v;
  st.S[k] = (s0 * st.amtQ) >> 8;
  st.X[k] = 0;
}

function dropOldest(st, n) {
  for (let k = n; k < st.nf; k++) {
    st.R[k - n] = st.R[k];
    st.AGE[k - n] = st.AGE[k];
    st.V[k - n] = st.V[k];
    st.S[k - n] = st.S[k];
    st.X[k - n] = st.X[k];
  }
  st.nf -= n;
}

// microseconds to the next dispense, 0.6 to 1.4 times the mean
function interval(st) {
  const u = rnd32() >>> 16;
  const f = 39322 + ((u * 13) >> 4);
  return Math.floor((TAU[st.ki3] * f) / 65536);
}

// the dispenses of the last 110 s, so the first frame already has its fronts in place
function prime(st) {
  let t = -PRIME_US + interval(st);
  while (t < 0) {
    addFront(st, -t);
    t += interval(st);
  }
  st.wait = t;
  for (let k = 0; k < st.nf; k++) st.X[k] = st.R[k] >= RB * 256 ? 1 : 0;
  retire(st);
  st.primed = true;
}

// a front past the whole window covers every older one
function retire(st) {
  const cut = (RB + WF + 40) * 256;
  for (let k = st.nf - 1; k > 0; k--)
    if (st.R[k] >= cut + (st.wq >> 1)) {
      dropOldest(st, k);
      break;
    }
}

function derive(st, kv) {
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const q = (k1 + 1) * 0.5;
  st.N = Math.floor(28 * q * q + 0.4);
  const ki3 = Math.floor((k3 + 1) * 32 + 0.5);
  const vq = k2 * 0.25;
  // runny resist and a low index both make a thin film, so they lay a little more down to keep the glass from going dark
  const sv = Math.floor((1.1 + 0.5 * vq + 0.6 * Math.max(0, 0.5 - vq)) * 256);
  st.SV = (sv * (256 + Math.floor((0.06 - k4) * (k4 < 0.06 ? 64 : 28) + 0.5))) >> 8;
  st.nq = Math.floor((1.3 + 0.55 * (k4 + 1)) * 256 + 0.5);
  st.Lq = Math.floor(((60 - 30 * vq) * 256 * st.nq) / 486);
  st.TE = Math.floor((7 + 7 * vq) * 1000000);
  st.wq = Math.floor((62 - 30 * vq) * 256);
  st.bead = Math.floor((0.15 + 0.7 * vq) * 1024);
  st.vsQ = (SPDS[ki3] * Math.floor((1.35 - 0.7 * vq) * 256)) >> 8;
  st.amtQ = AMT[ki3];
  // the swells keep their optical depth as the index rises
  st.sm = Math.floor((256 * 486) / st.nq);
  st.am = AMN[st.N];
  st.FL = FLR[ki3];
  return ki3;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const ki3 = derive(st, kv);
  if (!st.primed) {
    st.ki3 = ki3;
    prime(st);
  } else if (ki3 !== st.ki3) {
    // a new rate takes the wait for the next dispense along with it
    st.wait = Math.floor((st.wait * TAU[ki3]) / TAU[st.ki3]);
    st.ki3 = ki3;
  }

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  st.rot = (st.rot + Math.imul(us, 9)) >>> 0;
  st.slow = (st.slow + Math.imul(us, 13)) >>> 0;
  st.c0 = (st.c0 + Math.imul(us, 215)) >>> 0;
  st.c1 = (st.c1 - Math.imul(us, 133)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 176)) >>> 0;

  // the fronts run, and the bead flares as each reaches it
  for (let k = 0; k < st.nf; k++) {
    const vel = (st.V[k] * st.vsQ) >> 8;
    st.R[k] += (vel * us + 524288) >> 20;
    st.AGE[k] += us;
    if (!st.X[k] && st.R[k] >= RB * 256) {
      st.X[k] = 1;
      st.flare += (st.S[k] * 150) >> 10;
      if (st.flare > 450) st.flare = 450;
    }
  }
  st.flare -= ((st.flare * ((us * 17) >> 10)) + 65535) >> 16;
  if (st.flare < 0) st.flare = 0;

  st.wait -= us;
  while (st.wait <= 0) {
    addFront(st, -st.wait);
    st.wait += interval(st);
  }
  retire(st);
  fold(st);
}

// this frame's film along the radius, and how deep its striations run
function fold(st) {
  const nf = st.nf, Lq = st.Lq;
  const se = st.se, Lk = st.Lk, hw = st.hw, wk = st.wk, iw = st.iw;
  for (let k = 0; k < nf; k++) {
    // thinning with the time since the dispense: 1/sqrt(1 + age/TE)
    const ja = st.AGE[k] >= 24 * st.TE ? JN * 256 : Math.floor((st.AGE[k] * 8192) / st.TE);
    const ia = ja >> 8;
    const dec = ISQ[ia] + (((ISQ[ia + 1] - ISQ[ia]) * (ja & 255)) >> 8);
    se[k] = ((((st.S[k] * st.SV) >> 8) * dec) >> 10) | 0;
    // the front's width: the one the resist gives it, or wider if its step would crowd the fringes
    const wg = (((se[k] * st.nq) >> 8) * GW) >> 10;
    wk[k] = wg > st.wq ? wg : st.wq;
    hw[k] = wk[k] >> 1;
    // and the wake's length, so the film does not fall away faster than the fringes can show
    const lg = (((se[k] * st.nq) >> 8) * GL) >> 10;
    Lk[k] = lg > Lq ? lg : Lq;
    iw[k] = Math.floor(16777216 / wk[k]);
  }
  const bead = st.bead + st.flare;
  const swq = 256 + ((90 * SIN[st.slow >>> 22]) >> 14);
  const PF = st.PF, AM = st.AM, SW = st.SW;
  for (let ri = 0; ri < NR + 2; ri++) {
    const rq = ri << 8;
    let F = st.FL, A = ASET;
    for (let k = 0; k < nf; k++) {
      const x = st.R[k] - rq;
      const t = x + hw[k];
      if (t <= 0) continue;
      const U = t >= wk[k] ? 256 : SMS[(t * iw[k]) >> 16];
      const xx = x > 0 ? x : 0;
      const jf = xx >= 24 * Lk[k] ? JN * 256 : Math.floor((xx * 8192) / Lk[k]);
      const j = jf >> 8, fr = jf & 255;
      const isq = ISQ[j] + (((ISQ[j + 1] - ISQ[j]) * fr) >> 8);
      const q = (isq * isq) >> 10;
      const b = st.FL + ((se[k] * ((q * q) >> 10)) >> 10);
      F += ((b - F) * U) >> 8;
      const a = (((((isq * isq) >> 10) * isq) >> 10) * AFR) >> 10;
      A += ((a - A) * U) >> 8;
    }
    // slow swells on the settled film
    const s0 = SIN[(((ri * 936 + (st.c0 >>> 16)) & 0xffff) >> 6)];
    const s1 = SIN[(((ri * 580 + (st.c1 >>> 16)) & 0xffff) >> 6)];
    const s2 = SIN[(((ri * 1237 + (st.c2 >>> 16)) & 0xffff) >> 6)];
    let f = ((F * (256 - ((190 * BR[ri]) >> 8))) >> 8) + ((((SW0 * s0 + SW1 * s1 + SW2 * s2) >> 14) * st.sm) >> 8) + ((bead * BR[ri]) >> 8);
    f = f < 0 ? 0 : f;
    PF[ri] = (f * MR[ri]) >> 8;
    AM[ri] = (((((st.am * A) / AFR) | 0) * MR[ri]) >> 8);
    SW[ri] = (st.N * ((SWB[ri] * swq) >> 8)) & 0xffff;
    // how far an arm leans the film's radius
    const dm = st.N ? Math.min(192, Math.floor((12 * ri) / st.N)) : 0;
    st.DR[ri] = Math.floor((dm * A) / AFR);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const N = st.N, nq = st.nq, PF = st.PF, AM = st.AM, SW = st.SW, DR = st.DR;
  const rho = (N * (st.rot >>> 16)) & 0xffff;
  let p = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, p++) {
      let r = RT[p];
      let ph = 0;
      if (N) {
        const r0 = r >> 6;
        ph = ((N * TT[p] + SW[r0] + rho) & 0xffff) >> 6;
        r += (DR[r0] * SIN[ph]) >> 14;
        r = r < 0 ? 0 : r;
      }
      const ri = r >> 6, fr = r & 63;
      const f0 = PF[ri];
      let F = f0 + (((PF[ri + 1] - f0) * fr) >> 6);
      if (N) F -= (F * AM[RT[p] >> 6] * STR[ph]) >> 16;
      F = F < 0 ? 0 : F;
      let i = (F * nq) >> 10;
      i = i > LN - 1 ? LN - 1 : i;
      const k = i * 3;
      display.setPixel(x, y, LUT[k], LUT[k + 1], LUT[k + 2]);
    }
  }
}
