// ===== Patternflow pattern =====
// Title:   Comma Wheel
// Family:  temperament
// Idea:    A stained-glass rose window of the twelve keys round the circle of fifths, where a tuner who keeps modulating pushes the Pythagorean comma round the wheel, so the sweet keys follow the music, a hot patch of rough keys runs away from it, and the star made of the twelve stacked fifths always closes but its chords swing and bend.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Pythagorean comma, twelve pure fifths of 3:2 overshooting seven octaves by 23.46 cents (the cent measure of Alexander Ellis, 1885, from memory), the wolf fifth of quarter-comma meantone (Pietro Aron, 1523, years from memory), the well temperaments that put the comma on a few fifths so that each key has a colour of its own (Andreas Werckmeister, 1691, and Johann Kirnberger, 1770s, years from memory), the roughness of a chord as the sum of the beating of close partials (Reinier Plomp and Willem Levelt, 1965, and the curve fit of William Sethares, 1993 and 1998, constants from memory), pattern round 294
// Round:   294
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3, Purity=-1..1, Timbre=-1..1
//
// Knob 1: Hue. An offset round the colour wheel for every colour, one turn over the range, so 0 is never red. At 0 a sweet key is deep blue-teal and a rough one gold to amber to coral to pinkish white, flat fifths are blue and wide ones pink; at 0.25 sweet is purple and rough is green to lime, at 0.5 sweet is rust and rough is blue to cyan, at 0.75 sweet is green and rough is violet to magenta.
// Knob 2: Speed. How fast the music modulates and the tuning follows, the knob over 2. The main key centre jumps every 5.9 s on average at 2 (measured over 900 s), 3.9 s at 3 and 29 s at 0.4, by 2.1 keys on average and up to 6, and the tuning closes 63 percent of the way to its goal in 2.4 s at 2, 1.6 s at 3 and 12 s at 0.4. The widest fifth stays about 7.3 keys round the circle from the main key centre.
// Knob 3: Purity. How hard the tuner insists that the keys in use be pure, from -1 to 1. At -1 every key weighs the same, the comma is shared out, all fifths are 700 cents within a noise of 2 cents (5 at most), the thirds are 400 and the wheel is one calm colour round a regular star. At 0, where the Lab opens, the widest fifth is 8.2 cents wide on average (20 at most), 2 in 3 of the keys within 1.5 of the main key centre have a third under 392 cents, the thirds on the far side are 417 and the hottest key reads 0.81 on the roughness scale; at 1 the widest fifth is 10.6 cents wide (24 at most), 3 in 4 are that sweet, the far thirds are 418 and the hottest key reads 0.87, with 10 percent of the key-time at 0.85 or more where at 0 it is 6 percent.
// Knob 4: Timbre. How many harmonics each note carries, 4.5 plus 3.5 times the knob: 1 at -1, 4.7 at the opening 0.06, 8 at 1. With 1 or 2 harmonics no two partials of the chord meet close enough to beat, the hottest key reads 0.11 to 0.16 on the roughness scale and the outer ring stays blue-teal; at 4.7 it reads 0.81 and goes amber; at 8 it reads 1.52, with 61 percent of the key-time coral or white. The scale is the roughness above a just triad over 0.042.
//
// What the picture is. Twelve wedges of 30 degrees, key 0 at the top and the fifths going clockwise. Three rings of panes, with dark leads and dark gaps. The outer ring is the roughness of the major triad on each key, the middle ring how far the fifth that starts on that key is from 700 cents (blue flat, lilac at 700, pink wide), the inner ring the size of that key's major third against the pure 386.31 cents (pale gold-white pure, orange to red sharp). In the middle, the twelve fifths stacked into a star: note k stands at the angle of its pitch in the octave, 700 k plus 2.5 times the running sum of the errors, mod 1200 cents, and the chords join k to k+1, each in the colour of its fifth. The errors sum to 0 so the star always closes. Outside the wheel each sector casts its hue, strength and reach, drifting on clocks of its own, with soft arcs for the key centres and faint ripples for the octaves.
// The model. d_i is the size of fifth i less 700 cents, i = 0 to 11 going round, with the sum of the d_i fixed at 0. A major third on key i is four fifths less two octaves, 400 + d_i + d_i+1 + d_i+2 + d_i+3 cents, pure at 386.31. The music has three voices, each with a key centre that wanders round the circle: a jump of 1 key 46 percent of the time, 2 keys 28, 3 keys 14, a leap of 4 to 6 the rest, mostly in the direction it was going, a wait of 2 to 14 s between jumps (1.4 and 2.1 times longer for the second and third voice) and a glide to each new key with a time constant of 1.3 s. The voices count 1, about 0.45 and about 0.28, the last two wandering by a factor of 1.6 either way. How much a key is used is U = 1 - the product over voices of (1 - a exp(-x^2 / 23.1)) for its distance x from each centre, and its weight is w = exp(-14 g (1 - U)) with g = ((Purity + 1) / 2)^0.7, so a key far from every voice weighs 1 in 900 at Purity 0 and 1 in 63000 at 1; the 14 and the reach 3.4 wander by 28 and 14 percent. The tuner minimises the sum over keys of w (3 (d - 1.955)^2 + 2 (third - 386.31)^2) plus 0.002 d^2 on every fifth, a 13 by 13 linear system solved every frame; a fifth that would leave -34 to +24 cents is held at the limit and the rest solved again. The tuning relaxes to that goal with a time constant of 2.4 s, and a noise of 1.3 cents on every fifth, mean removed, rides on top. The roughness of the triad on key i is the sum over the three pairs of its notes, and over every partial m of one and n of the other, of (m n)^-0.6 (exp(-3.5 s df) - exp(-5.75 s df)), s = 0.24 / (0.021 fmin + 19), df the gap in Hz, the root at 261.63 Hz times a slow wander of the register (up to a third of an octave), the same on every key, less the same sum for a just triad, over 0.042. The star's angles are 2.5 times the cents, so 20 cents of drift shows as 15 degrees.

const W = 64, H = 128, P = W * H, NK = 12;
const CX = 32, CY = 64;
// Ring edges: outer, roughness of the triad; middle, size of the fifth; inner, size of the third.
const RO0 = 26.2, RO1 = 31, RM0 = 21.2, RM1 = 24.4, RI0 = 16.4, RI1 = 19.4, RSTAR = 13.2;
const RING = [[RO0, RO1], [RM0, RM1], [RI0, RI1]];
const STAR_GAIN = 2.5;
const PURE_FIFTH = 1.955, PURE_THIRD = -13.686;
const WF = 3, WT = 2, LAM = 0.002, CMAX = 14, SIG = 3.4, BSIG = 2.2;
const LO = -34, HI = 24;
const NORM = 0.042, AMPEXP = 0.6;
const F0 = 261.63;                       // the root, in Hz, before the register drifts
const TAU_D = 2.4;
const NV = 3, WAITK = [1, 1.4, 2.1], AMPK = [1, 0.45, 0.28];
const { floor, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log, atan2, ceil } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random();
  const r = sqrt(-2 * log(u));
  spare = r * sin(2 * PI * v);
  return r * cos(2 * PI * v);
}

// ------------------------------------------------------------------ tables
const RHO = new Float32Array(P), PHI = new Float32Array(P), WEDGE = new Uint8Array(P);
const COV = new Float32Array(3 * P), GLOW = new Float32Array(3 * P), SHADE = new Float32Array(3 * P);
const UU = new Float32Array(P), HRAD = new Float32Array(P), OUT = new Float32Array(P);
const starPix = [];
const STAR_R = RI0 - 1.0;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const p = y * W + x, dx = x + 0.5 - CX, dy = y + 0.5 - CY;
    const rho = sqrt(dx * dx + dy * dy), phi = atan2(dy, dx) * 180 / PI;
    RHO[p] = rho;
    PHI[p] = phi;
    const u = (phi + 90) / 30;
    const uf = floor(u + 0.5);
    WEDGE[p] = ((uf % NK) + NK) % NK;
    const f = u + 0.5 - uf;
    const aedge = min(f, 1 - f) * (PI / 6) * rho;
    const cova = sm(0.45, 1.45, aedge);
    const a2 = 2 * abs(f - 0.5);
    for (let r = 0; r < 3; r++) {
      const r0 = RING[r][0], r1 = RING[r][1];
      const covr = cl(rho - r0 + 0.5, 0, 1) * cl(r1 - rho + 0.5, 0, 1);
      const dr = max(0, r0 - rho, rho - r1);
      const cv = covr * cova;
      COV[r * P + p] = cv;
      GLOW[r * P + p] = 0.13 * exp(-dr * dr / 2.2) * (1 - 0.6 * cv);
      const rp = cl((rho - r0) / (r1 - r0), 0, 1);
      SHADE[r * P + p] = (1 - 0.24 * a2 * a2) * (0.86 + 0.14 * rp);
    }
    // for the light cast outside the wheel: the two panes whose centres lie either side
    UU[p] = u;
    const out = rho - RO1;
    OUT[p] = max(out, 0);
    HRAD[p] = sm(-0.3, 1.5, out);
    if (rho < STAR_R) starPix.push(p);
  }
}

// ------------------------------------------------------------------ colours
// stops: [position, r, g, b] in 0..255
const RAMP_ROUGH = [
  [0, 16, 92, 150], [0.2, 16, 140, 160], [0.38, 58, 176, 124], [0.54, 214, 192, 72],
  [0.7, 255, 146, 46], [0.86, 255, 112, 98], [1, 255, 238, 230],
];
// fifths: z = d / 14 from -1.6 to 2
const RAMP_FIFTH = [
  [-1.6, 40, 52, 230], [-1, 56, 84, 240], [-0.45, 84, 140, 232], [0, 138, 144, 184],
  [0.5, 226, 118, 196], [1, 255, 78, 150], [2, 255, 214, 236],
];
// thirds: e = (third - 386.31) / 20, from a third a quarter-tone narrow to 48 cents wide of pure
const RAMP_THIRD = [
  [-1, 70, 150, 232], [-0.4, 126, 214, 226], [0, 236, 244, 196], [0.4, 198, 222, 96], [0.9, 244, 178, 60],
  [1.4, 246, 106, 50], [2.4, 232, 56, 66],
];
// the light cast outside the wheel stays cool so a dim amber does not go brown: cyan, periwinkle, violet
const RAMP_HALO = [[0, 20, 190, 210], [0.35, 40, 170, 190], [0.6, 100, 140, 255], [0.85, 205, 105, 245], [1, 245, 150, 225]];
function ramp(R, v, o) {
  const n = R.length;
  if (v <= R[0][0]) {
    o[0] = R[0][1]; o[1] = R[0][2]; o[2] = R[0][3];
    return;
  }
  for (let i = 1; i < n; i++) {
    if (v <= R[i][0] || i === n - 1) {
      const a = R[i - 1], b = R[i];
      const t = cl((v - a[0]) / (b[0] - a[0]), 0, 1);
      o[0] = a[1] + (b[1] - a[1]) * t;
      o[1] = a[2] + (b[2] - a[2]) * t;
      o[2] = a[3] + (b[3] - a[3]) * t;
      return;
    }
  }
}

// turn a colour (0..255) round the grey axis by the angle whose cosine and sine are ca and sa
const K3R = 1 / sqrt(3);
function rotc(o, ca, sa) {
  const r = o[0], g = o[1], b = o[2], dot = (r + g + b) / 3 * (1 - ca);
  o[0] = cl(r * ca + (b - g) * K3R * sa + dot, 0, 255);
  o[1] = cl(g * ca + (r - b) * K3R * sa + dot, 0, 255);
  o[2] = cl(b * ca + (g - r) * K3R * sa + dot, 0, 255);
}

// ------------------------------------------------------------------ the dissonance of a major triad
const AMP = new Float64Array(10);
for (let n = 1; n < 10; n++) AMP[n] = pow(n, -AMPEXP);
const fr = new Float64Array(3);
function tri(third, fifth, nf, f0) {
  fr[0] = f0;
  fr[1] = f0 * pow(2, third / 1200);
  fr[2] = f0 * pow(2, fifth / 1200);
  const N = ceil(nf - 1e-9);
  let R = 0;
  for (let a = 0; a < 3; a++) {
    for (let b = a + 1; b < 3; b++) {
      for (let m = 1; m <= N; m++) {
        const wm = min(1, nf - m + 1) * AMP[m], f1 = fr[a] * m;
        for (let n = 1; n <= N; n++) {
          const f2 = fr[b] * n, df = abs(f1 - f2), fm = min(f1, f2);
          const x = df * 0.24 / (0.021 * fm + 19);
          R += wm * min(1, nf - n + 1) * AMP[n] * (exp(-3.5 * x) - exp(-5.75 * x));
        }
      }
    }
  }
  return R;
}

// ------------------------------------------------------------------ the tuner
// Minimise sum w (WF (d - pure)^2 + WT (third error)^2) + LAM d^2 with the sum of d fixed at 0.
const NA = NK + 1;
const MA = [];
for (let i = 0; i < NA; i++) MA.push(new Float64Array(NA));
const MB = new Float64Array(NA), MX = new Float64Array(NA);
const fixedV = new Float64Array(NK), fixedF = new Uint8Array(NK);
function tune(w, out) {
  fixedF.fill(0);
  for (let it = 0; it < 6; it++) {
    for (let i = 0; i < NA; i++) {
      MA[i].fill(0);
      MB[i] = 0;
    }
    for (let i = 0; i < NK; i++) {
      MA[i][i] += 2 * (WF * w[i] + LAM);
      MB[i] += 2 * WF * w[i] * PURE_FIFTH;
      for (let a = 0; a < 4; a++) {
        const p = (i + a) % NK;
        for (let b = 0; b < 4; b++) MA[p][(i + b) % NK] += 2 * WT * w[i];
        MB[p] += 2 * WT * w[i] * PURE_THIRD;
      }
    }
    for (let i = 0; i < NK; i++) {
      MA[i][NK] = 1;
      MA[NK][i] = 1;
    }
    for (let i = 0; i < NK; i++) {
      if (fixedF[i]) {
        MA[i].fill(0);
        MA[i][i] = 1;
        MB[i] = fixedV[i];
      }
    }
    // elimination with pivoting
    for (let i = 0; i < NA; i++) {
      let p = i;
      for (let r = i + 1; r < NA; r++) if (abs(MA[r][i]) > abs(MA[p][i])) p = r;
      if (p !== i) {
        const t = MA[i];
        MA[i] = MA[p];
        MA[p] = t;
        const tb = MB[i];
        MB[i] = MB[p];
        MB[p] = tb;
      }
      const piv = MA[i][i] || 1e-12;
      for (let r = i + 1; r < NA; r++) {
        const f = MA[r][i] / piv;
        if (f === 0) continue;
        for (let c = i; c < NA; c++) MA[r][c] -= f * MA[i][c];
        MB[r] -= f * MB[i];
      }
    }
    for (let i = NA - 1; i >= 0; i--) {
      let s = MB[i];
      for (let c = i + 1; c < NA; c++) s -= MA[i][c] * MX[c];
      MX[i] = s / (MA[i][i] || 1e-12);
    }
    let bad = false;
    for (let i = 0; i < NK; i++) {
      if (!fixedF[i] && (MX[i] > HI || MX[i] < LO)) {
        fixedF[i] = 1;
        fixedV[i] = MX[i] > HI ? HI : LO;
        bad = true;
      }
    }
    if (!bad) break;
  }
  let m = 0;
  for (let i = 0; i < NK; i++) m += MX[i];
  m /= NK;
  for (let i = 0; i < NK; i++) out[i] = cl(MX[i] - m, LO - 4, HI + 4);
}

// ------------------------------------------------------------------ the model
export function setup(params) {
  const S = {
    hue: 0, speed: 2, g: 0.5, glow: 0.8, nf: 4.7,
    clock: 0,
    // three voices of the music, each with a key centre c, the place it is going to, its own jitter and wait
    c: [], cT: [], cv: [0, 0, 0], wait: [], dir: [], amp: [1, 0.45, 0.28], ao: [0, 0, 0],
    d: new Float64Array(NK), tgt: new Float64Array(NK), ou: new Float64Array(NK), dd: new Float64Array(NK),
    w: new Float64Array(NK), bump: new Float64Array(NK), shim: new Float64Array(NK), ph: [],
    col: [new Float64Array(3 * NK), new Float64Array(3 * NK), new Float64Array(3 * NK)],
    halo: new Float64Array(3 * NK), beam: new Float64Array(NK),
    rough: new Float64Array(NK), warm: false, reg: 0, og: 0, os: 0, reach: new Float64Array(NK), pc: [], tc: [], pa: [], pb: [], ta: [], tb: [],
  };
  for (let i = 0; i < NK; i++) {
    S.pa.push(random() * 2 * PI);
    S.pb.push(random() * 2 * PI);
    S.pc.push(random() * 2 * PI);
    S.tc.push(11 + 26 * random());
    S.ta.push(7 + 20 * random());
    S.tb.push(15 + 35 * random());
  }
  for (let v = 0; v < NV; v++) {
    S.c.push(random() * NK);
    S.cT.push(S.c[v]);
    S.wait.push(2 + 4 * random());
    S.dir.push(random() < 0.5 ? -1 : 1);
  }
  for (let i = 0; i < 6 * NK; i++) S.ph.push(random() * 2 * PI);
  params.s = S;
}

// how much each key is used: the voices' bumps put together
function weights(S) {
  // how hard the music insists, and how wide a key centre reaches, both wander a little
  const gc = S.g * CMAX * exp(0.28 * cl(S.og, -2, 2)), sg = SIG * exp(0.14 * cl(S.os, -2, 2));
  for (let i = 0; i < NK; i++) {
    let pw = 1, pb = 1;
    for (let v = 0; v < NV; v++) {
      let x = (((i - S.c[v]) % NK) + NK) % NK;
      if (x > NK / 2) x = NK - x;
      const a = S.amp[v];
      pw *= 1 - a * exp(-x * x / (2 * sg * sg));
      pb *= 1 - a * exp(-x * x / (2 * BSIG * BSIG));
    }
    S.bump[i] = 1 - pb;
    S.w[i] = exp(-gc * pw);
  }
}

function step(S, dt) {
  const mt = dt * S.speed / 2;
  S.clock += dt;
  // the key centres
  for (let v = 0; v < NV; v++) {
    S.wait[v] -= mt;
    if (S.wait[v] <= 0) {
      const r = random();
      const m = r < 0.46 ? 1 : r < 0.74 ? 2 : r < 0.88 ? 3 : 4 + floor(random() * 3);
      if (random() < (m > 3 ? 0.5 : 0.24)) S.dir[v] = -S.dir[v];
      S.cT[v] += S.dir[v] * m;
      S.wait[v] = (2 + 8 * random() * (0.4 + random()) * 1.1) * WAITK[v];
    }
    S.cv[v] += -S.cv[v] * mt / 7 + 0.14 * sqrt(2 * mt / 7) * gauss();
    S.cT[v] += S.cv[v] * mt;
    S.c[v] += (S.cT[v] - S.c[v]) * (1 - exp(-mt / 1.3));
    if (S.cT[v] > 3 * NK || S.cT[v] < -3 * NK) {
      const sh = S.cT[v] > 0 ? 2 * NK : -2 * NK;
      S.cT[v] -= sh;
      S.c[v] -= sh;
    }
    if (v > 0) {
      S.ao[v] += -S.ao[v] * mt / 10 + sqrt(2 * mt / 10) * gauss();
      S.amp[v] = min(0.9, AMPK[v] * exp(0.45 * S.ao[v]));
    }
  }
  S.reg += -S.reg * mt / 14 + sqrt(2 * mt / 14) * gauss();
  S.og += -S.og * mt / 12 + sqrt(2 * mt / 12) * gauss();
  S.os += -S.os * mt / 15 + sqrt(2 * mt / 15) * gauss();
  weights(S);
  tune(S.w, S.tgt);
  const k = 1 - exp(-mt / TAU_D);
  const sn = 1.3 * sqrt(2 * mt / 2);
  let m = 0;
  for (let i = 0; i < NK; i++) {
    S.d[i] += (S.tgt[i] - S.d[i]) * k;
    S.ou[i] += -S.ou[i] * mt / 2 + sn * gauss();
    m += S.ou[i];
  }
  m /= NK;
  for (let i = 0; i < NK; i++) S.dd[i] = S.d[i] + S.ou[i] - m;
}

// colours of the panes from the present tuning
function paint(S) {
  const dd = S.dd, t = S.clock;
  const tmp = [0, 0, 0];
  const f0 = F0 * pow(2, 0.3 * cl(S.reg, -1.6, 1.6));
  const base = tri(386.31, 701.955, S.nf, f0);
  const ca = cos(2 * PI * S.hue), sa = sin(2 * PI * S.hue);
  const rot = (o) => rotc(o, ca, sa);
  for (let i = 0; i < NK; i++) {
    const s4 = dd[i] + dd[(i + 1) % NK] + dd[(i + 2) % NK] + dd[(i + 3) % NK];
    const third = 400 + s4;
    const rough = max(0, tri(third, 700 + dd[i], S.nf, f0) - base) / NORM;
    S.rough[i] = rough;
    const sh = 1 + 0.15 * sin(0.7 * t + S.ph[i]) * sin(0.31 * t + S.ph[NK + i]);
    S.shim[i] = sh;
    ramp(RAMP_ROUGH, rough, tmp);
    rot(tmp);
    const bm = 0.88 + 0.26 * S.bump[i];
    const o = S.col[0];
    o[3 * i] = tmp[0] * bm * sh;
    o[3 * i + 1] = tmp[1] * bm * sh;
    o[3 * i + 2] = tmp[2] * bm * sh;
    // each sector's light drifts a little in hue and strength on clocks of its own
    const xs = 0.5 * sin(2 * PI * t / S.ta[i] + S.pa[i]) + 0.5 * sin(2 * PI * t / S.tb[i] + S.pb[i]);
    S.beam[i] = 0.7 + 0.3 * xs;
    S.reach[i] = 10 * exp(0.55 * sin(2 * PI * t / S.tc[i] + S.pc[i]));
    ramp(RAMP_HALO, rough, tmp);
    const hr = 2 * PI * (S.hue + 0.12 * xs);
    rotc(tmp, cos(hr), sin(hr));
    const mx = max(tmp[0], tmp[1], tmp[2], 1);
    S.halo[3 * i] = tmp[0] / mx;
    S.halo[3 * i + 1] = tmp[1] / mx;
    S.halo[3 * i + 2] = tmp[2] / mx;
    ramp(RAMP_FIFTH, dd[i] / 14, tmp);
    rot(tmp);
    const o1 = S.col[1], sh1 = 1 + 0.07 * sin(0.53 * t + S.ph[2 * NK + i]) * sin(0.23 * t + S.ph[3 * NK + i]);
    o1[3 * i] = tmp[0] * sh1;
    o1[3 * i + 1] = tmp[1] * sh1;
    o1[3 * i + 2] = tmp[2] * sh1;
    ramp(RAMP_THIRD, (third - 386.31) / 20, tmp);
    rot(tmp);
    const o2 = S.col[2], sh2 = 1 + 0.07 * sin(0.61 * t + S.ph[4 * NK + i]) * sin(0.19 * t + S.ph[5 * NK + i]);
    o2[3 * i] = tmp[0] * sh2;
    o2[3 * i + 1] = tmp[1] * sh2;
    o2[3 * i + 2] = tmp[2] * sh2;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.speed = cl(k[1], 0.4, 3);
  S.g = pow((cl(k[2], -1, 1) + 1) / 2, 0.7);
  S.glow = 0.4 + 0.6 * S.g;
  S.nf = 4.5 + 3.5 * cl(k[3], -1, 1);
  if (!S.warm) {
    S.warm = true;
    for (let i = 0; i < 40 * 30; i++) step(S, 1 / 30);
  }
  step(S, cl(dt || 0, 0, 0.1));
  paint(S);
}

// ------------------------------------------------------------------ drawing
const vx = new Float64Array(NK), vy = new Float64Array(NK);
const sc = new Float64Array(3 * NK);
const acc = new Float64Array(3);

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const dd = S.dd, t = S.clock;
  // the star: note k at the angle of its pitch in the octave
  let run = 0;
  for (let k = 0; k < NK; k++) {
    const pos = (((700 * k + STAR_GAIN * run) % 1200) + 1200) % 1200;
    const a = (-90 + pos * 0.3) * PI / 180;
    vx[k] = RSTAR * cos(a);
    vy[k] = RSTAR * sin(a);
    run += dd[k];
  }
  const tmp = [0, 0, 0];
  const ca = cos(2 * PI * S.hue), sa = sin(2 * PI * S.hue);
  for (let k = 0; k < NK; k++) {
    ramp(RAMP_FIFTH, dd[k] / 14, tmp);
    rotc(tmp, ca, sa);
    sc[3 * k] = tmp[0] / 255;
    sc[3 * k + 1] = tmp[1] / 255;
    sc[3 * k + 2] = tmp[2] / 255;
  }
  // the boss at the middle of the window
  tmp[0] = 255;
  tmp[1] = 252;
  tmp[2] = 236;
  rotc(tmp, ca, sa);
  const bossR = tmp[0] / 255, bossG = tmp[1] / 255, bossB = tmp[2] / 255;
  const star = S.starImg || (S.starImg = new Float32Array(3 * P));
  star.fill(0);
  for (let q = 0; q < starPix.length; q++) {
    const p = starPix[q], px = (p % W) + 0.5 - CX, py = floor(p / W) + 0.5 - CY;
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < NK; k++) {
      const k1 = (k + 1) % NK;
      const ax = vx[k], ay = vy[k], bx = vx[k1] - ax, by = vy[k1] - ay;
      const l2 = bx * bx + by * by;
      let u = ((px - ax) * bx + (py - ay) * by) / (l2 || 1);
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = px - ax - u * bx, ey = py - ay - u * by;
      const dist = sqrt(ex * ex + ey * ey);
      // a chord is brightest at its two notes and a little dimmer between them, where all twelve cross
      const e = 2 * u - 1, c = (1 - sm(0.55, 1.4, dist)) * (0.55 + 0.45 * e * e);
      if (c > 0) {
        r += sc[3 * k] * c;
        g += sc[3 * k + 1] * c;
        b += sc[3 * k + 2] * c;
      }
    }
    const bo = 1.2 * (1 - sm(1.2, 2.3, sqrt(px * px + py * py))) * (0.88 + 0.12 * sin(0.9 * t));
    star[3 * p] = r + bossR * bo;
    star[3 * p + 1] = g + bossG * bo;
    star[3 * p + 2] = b + bossB * bo;
  }
  // light cast outside the wheel
  const cA = [], aA = [];
  for (let v = 0; v < NV; v++) {
    cA.push((-90 + 30 * S.c[v]) % 360);
    aA.push(v === 0 ? 0.55 : 0.4 * S.amp[v]);
  }
  const rip = t * 0.17;
  // the light cast outside slips a little round the wheel, on two clocks
  const shift = 0.4 * sin(2 * PI * t / 53 + S.ph[0]) + 0.3 * sin(2 * PI * t / 31 + S.ph[1]);
  const col0 = S.col[0], col1 = S.col[1], col2 = S.col[2], halo = S.halo, bump = S.bump, shim = S.shim, beam = S.beam, reachA = S.reach;
  const PANE = 0.78 / 255;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, rho = RHO[p], wi = WEDGE[p];
      let r = 0, g = 0, b = 0;
      if (rho > RO1 - 2) {
        const un = (((UU[p] + shift) % NK) + NK) % NK, i0 = floor(un), i1 = (i0 + 1) % NK, f = sm(0, 1, un - i0);
        const hm = HRAD[p];
        if (hm > 0.002) {
          const bi = bump[i0] * (1 - f) + bump[i1] * f, si = (shim[i0] * (1 - f) + shim[i1] * f) * (beam[i0] * (1 - f) + beam[i1] * f);
          const ripple = 0.87 + 0.13 * cos(2 * PI * (rho / 9.5 - rip));
          const reach = reachA[i0] * (1 - f) + reachA[i1] * f;
          let v = (0.4 + 0.34 * S.glow * bi) * hm * (0.74 + 0.26 * exp(-OUT[p] / reach)) * ripple * si;
          const dr = rho - 33.8;
          let arc = 0;
          if (dr * dr < 18) {
            for (let q = 0; q < NV; q++) {
              let dA = PHI[p] - cA[q];
              dA -= 360 * floor((dA + 180) / 360);
              arc += aA[q] * exp(-(dA * dA) / 760 - dr * dr / 5);
            }
          }
          v += arc;
          const hr0 = halo[3 * i0] * (1 - f) + halo[3 * i1] * f, hg0 = halo[3 * i0 + 1] * (1 - f) + halo[3 * i1 + 1] * f, hb0 = halo[3 * i0 + 2] * (1 - f) + halo[3 * i1 + 2] * f;
          const wh = 0.5 * min(arc, 0.55) / (v + 0.001);
          r = v * (hr0 + (1 - hr0) * wh);
          g = v * (hg0 + (1 - hg0) * wh);
          b = v * (hb0 + (1 - hb0) * wh);
        }
      }
      if (rho < RO1 + 3) {
        const j = 3 * wi;
        let cv = COV[p], gl = GLOW[p], sh = SHADE[p];
        r += col0[j] * PANE * (cv * sh + gl);
        g += col0[j + 1] * PANE * (cv * sh + gl);
        b += col0[j + 2] * PANE * (cv * sh + gl);
        cv = COV[P + p]; gl = GLOW[P + p]; sh = SHADE[P + p];
        r += col1[j] * PANE * (cv * sh + gl);
        g += col1[j + 1] * PANE * (cv * sh + gl);
        b += col1[j + 2] * PANE * (cv * sh + gl);
        cv = COV[2 * P + p]; gl = GLOW[2 * P + p]; sh = SHADE[2 * P + p];
        r += col2[j] * PANE * (cv * sh + gl);
        g += col2[j + 1] * PANE * (cv * sh + gl);
        b += col2[j + 2] * PANE * (cv * sh + gl);
        if (rho < STAR_R) {
          r += star[3 * p];
          g += star[3 * p + 1];
          b += star[3 * p + 2];
        }
      }
      // keep a bright mix from clipping to white
      const mx = max(r, g, b);
      if (mx > 1) {
        const k = 1 / (1 + 0.35 * (mx - 1)) / mx;
        r *= k;
        g *= k;
        b *= k;
      }
      display.setPixel(x, y, (min(1, r) * 255 + 0.5) | 0, (min(1, g) * 255 + 0.5) | 0, (min(1, b) * 255 + 0.5) | 0);
    }
  }
}
