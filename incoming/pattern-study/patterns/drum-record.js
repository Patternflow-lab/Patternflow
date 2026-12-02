// ===== Patternflow pattern =====
// Title:   Drum Record
// Family:  drumrecord
// Idea:    A seismometer's pen writes one unbroken trace line by line on a slowly rising drum page, 64 columns and 15 minutes to a line, so that ocean noise wobbles quietly until a small, middling or clipped earthquake comes in as a P burst, a stronger S burst and a long chirp of surface waves, and the ink runs from white-cyan through amber to hot pink-white as the trace grows.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the drum seismogram, one seismometer's pen writing a page of lines at 15 minutes to a line (from memory); the frequency-magnitude law of earthquakes (Beno Gutenberg and Charles Richter, 1944, from memory); the dispersed Rayleigh wave train that ends in an Airy phase (as in Lay and Wallace, Modern Global Seismology, 1995, from memory); microseisms (Michael Longuet-Higgins, 1950, from memory). Original here: the sampling at 24 to a column drawn as a min and max stroke, the dimmed inside of a tall stroke, the colour that follows the local amplitude, the ranges of distance and rate, the lamp wash; pattern round 320.
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Gain=0.4..4, Pace=-1..1, Storm=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the ink round the wheel about the grey axis with its brightness kept. At 0 a quiet trace is white-cyan, a middling earthquake amber and a clipped one hot pink going to pink-white. At 0.25 the quiet trace is a pale green, at 0.5 a pale rose and at 0.75 a lilac, and the warm end of the ramp turns with it. The paper and the minute ticks stay ink blue at every setting.
// Knob 2: Gain. 0.4 to 4, opening at 2. Multiplies the whole signal before it clips at 5 LED above and below the centre of its lane. The weakest earthquake the model keeps has an amplitude of 0.5, so at gain 2 anything over 2.5 clips with a flat top, at 4 anything over 1.25 and at 0.4 only a signal over 12.5. Gain also sets thickness: the trace is 2 LED thick where nothing moves and one LED thicker for each LED of swing in a column. At 0.4 most earthquakes shrink to a wiggle in the line, and at 4 a middling one fills three lanes. The knob acts on the whole page at once, because every column keeps its raw minimum and maximum.
// Knob 3: Pace. -1 to 1, opening at 0. The pace is 3 to the power of the knob, so 0.33 at -1, 1 where it opens and 3 at 1. At 1 the pen runs 5 columns a second, which is 70 s of record every second, so a lane takes 12.8 s and the page 6.8 minutes. At 0.33 a lane takes 38 s and at 3 it takes 4.3 s. Earthquakes arrive at 0.7 a lane times the square root of the pace, so a viewer sees one every 18 s at pace 1, one every 95 s at 0.33 and one every 3.5 s at 3. The record already on the page at the start is written with the pace the knob has then.
// Knob 4: Storm. 0 to 1, opening at 0.06. The level of the microseism, the ocean's noise. Its standard deviation is 0.012 + 0.34 K^1.15 LED at gain 1, which is 0.047 at 0.06 and 0.35 at 1, times a storm swell that wanders between 0.3 and 1.95 on its own. At 0.06 and gain 2 the trace is a 2 LED line that fattens by about a third of an LED. At 1 the baseline is 4 to 6 LED thick, has turned amber, and the lanes run into one another. Each column stores the microseism apart from the rest, so the knob moves the whole page and not only the newest lane.
//
// The model. One seismometer, one pen, one page. The page is 32 lanes of 4 LED rows, and a lane is 64 columns of time. A lane holds 900 s of record, so a column is 14.06 s. The signal is sampled 24 times a column, 0.586 s apart, and what a column prints is the lowest and highest of its samples together with the last sample of the column before, so a spike draws as a vertical stroke and the line stays joined from one column to the next. The pen writes along the lowest lane. When it reaches column 64 the page rises one lane in 0.4 s, the top lane leaves, and the pen starts the next lane below. The pen does not wait for the move, so at pace 1 the first two columns of a new lane are written while it is still sliding in. Before the first picture the record has already run 31 lanes and 44 columns, 7.9 hours of it, so the page opens full with the pen at the right of its lane.
// The signal is three things added. The first is the microseism: noise from a damped resonator with its poles at radius 0.93, driven by white noise and scaled to unit variance, whose centre sits between 0.15 and 0.3 Hz and wanders on two sines of 3100 and 1370 s. A storm swell of three sines of 5300, 2150 and 877 s, kept between 0.3 and 1.95, multiplies it. The second is cultural noise, white noise of 0.08 LED that swells and fades on 1900 and 713 s, with a baseline drift of up to 0.12 LED. The third is earthquakes, a Poisson process at 0.7 a lane at pace 1. Each draws its distance first: 40 % between 90 and 650 km, 30 % between 650 and 3050 km and 30 % between 3100 and 9400 km. Its magnitude follows the Gutenberg-Richter law with b = 1 above the magnitude that would just reach an amplitude of 0.5 at that distance, so a far earthquake on the page is always a bigger one than a near earthquake on it. The median magnitude comes out at 5.1, the 90th percentile at 6.1 and the 99th at 7.1, and none goes above 8.2. Amplitude goes as 10 to the power of 0.8 (M - 5). An S wave of magnitude 5 has 0.42 (D / 1000)^-1.3, a surface wave 1.5 (D / 1000)^-1.1 (1 - e^(-D/450)), and the P wave is 0.3 of the S. At gain 2, 14 % of earthquakes clip, 18 % reach 2.5 to 5 LED and 68 % stay below 2.5.
// Each earthquake has the same parts in the same order. P arrives first as a burst of about 9 s. S comes (S minus P) = 0.11 D / (1 + D / 9000) seconds later: 11 s at 100 km, which is under a column, 32 s at 300 km, 2.3 columns, 99 s at 1000 km, 7 columns, 248 s at 3000 km, 18 columns, and 495 s at 9000 km, 35 columns. S is a burst that decays with a time constant of 12 s times 10^(0.2 (M - 5)), followed by a coda that decays with 20 s times 10^(0.3 (M - 5)). The surface waves start 1.15 (S minus P) + 12 s after P and last 0.6 (S minus P) + 50 s. They are a chirp whose period falls in a straight line from 160 s to 52 s, the long periods first, as Rayleigh waves are on a continent, so that the train ends at the shortest period in an Airy phase, where it is strongest. The envelope rises over the first 30 % of the train and then grows from 0.5 to 1 as the cube of the train's progress. Two slow beats of 97 and 53 s roughen it. After the train the waves ring at the shortest period and fall with a time constant of 105 s times 10^(0.4 (M - 6)) + 45 s. At gain 2 a magnitude 7 earthquake at 8000 km is still over 1 LED 1670 s after P, nearly two lanes on, and a magnitude 7.9 one is over it for 3150 s, three and a half lanes.
// What is drawn. A column's stroke is the interval from its lowest to its highest value, gained and clipped. A pixel is inked at 1.35 minus its distance in LED from the interval, up to 1, so a still trace is 2 LED thick on a row boundary and a little more off it, and a soft glow of 0.14 falls away over the next LED. Inside a stroke taller than that the ink dims to 0.42 except within a LED of either end, because a pen spends its time at the turns of a wave: crests and troughs print as bright lines and a clipped top is a flat bright dash. Strokes are laid over the paper and over each other, oldest lane first. A column's colour comes from its amplitude, the larger of its two distances from the centre line over 5 LED, smoothed over three columns, and runs along the ink ramp from white-cyan at 0 through pale amber at 0.26, amber at 0.38, deep amber at 0.56 and hot pink at 0.76 to pink-white at 1, at 85 % of full strength to keep the page's power down. The paper is (16, 30, 80) with every other lane (21, 40, 102). Along the top row of each lane run 15 ticks of 2 LED, one a minute, at columns 0, 4, 9, 13 and on, 4.27 columns apart rounded. The pen is a soft white head of about 1.5 LED radius, and the ink in the 3 columns behind it is up to 90 % brighter. A slow wash of light, three plane waves of 29, 43 and 61 s, lifts and lowers the whole page by up to 16 %. Colours are written as they should look on the panel and sent out with their chroma divided by the panel's 1.62.
// Where the code departs from the physics. The record is sampled at 1.7 Hz, so the P wave of 1 Hz and the S wave of 0.5 Hz alias: they print as bursts whose size is right and whose waveform is not. The surface-wave periods are 160 to 52 s where a continental train runs from 100 s or more down to an Airy phase near 20 s, because a cycle has to span about four columns of 14 s to be seen. The chirp is a straight fall of period with time, not a group velocity curve turned round. The gaps between the phases are shortened: the surface waves of a 9000 km earthquake start 9.7 minutes after P here and about 27 minutes after it in the world, which would spread one earthquake over four or five lanes before its ring began. Amplitudes are power laws and not an attenuation model, and are capped at 14. They grow as 10 to the 0.8 of the magnitude and not 1, which keeps a page from being half clipped. The station keeps nothing below 0.5, so 0.7 a lane, 2.8 an hour of record, is the rate of earthquakes the page can show, and the Earth makes far fewer of that size. There are no depth phases, core phases, radiation pattern or second component, and distances stop at 9400 km. The microseism has one resonance where the ocean has two, and its storm swell is three sines that have nothing to do with the earthquakes. A column keeps the minimum and maximum of the microseism apart from those of everything else and prints the sum of the two minima and the sum of the two maxima, which is wider than the true range when the two swing against each other. The lamp wash is no part of a seismometer. It is there so that the page does not stand still between line breaks, which at pace 0.33 are 38 s apart.

const W = 64, H = 128;
const { floor, ceil, abs, exp, sin, cos, sqrt, pow, log, log10, max, min, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const COLS = 64;                 // columns of time in a lane
const LANE_H = 4;                // LED rows in a lane
const LANES = 32;                // lanes on the page
const BUF = 36;                  // lanes kept: the page and the two above it that still reach it
const SPC = 24;                  // signal samples in a column
const LANE_SEC = 900;            // record seconds in a lane
const DTS = LANE_SEC / COLS / SPC;   // record seconds between samples
const COL_RATE = 5;              // columns a second at pace 1
const CLIP = 5;                  // the trace clips at this many LED from the centre line
const SCROLL = 0.4;              // seconds the page takes to move up one lane
const PRE_COLS = 44;             // columns of the newest lane already written at the start

const AMIN = 0.5;                // weakest earthquake the station keeps, in LED at gain 1
const ALPHA = 0.8;               // amplitude grows as ten to this power of the magnitude
const RATE = 0.7;                // earthquakes a lane at pace 1

// ---- hue turned by YIQ rotation, brightness kept ---------------------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
// The panel raises saturation by 1.62 about luma, so colours are written as they should look on the
// panel and go out with their chroma divided by 1.62.
const PRE = 1 / 1.62;
function pre(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return [y + (c[0] - y) * PRE, y + (c[1] - y) * PRE, y + (c[2] - y) * PRE];
}
function rot(c) {
  const p = pre(c);
  return [
    cl(m00 * p[0] + m01 * p[1] + m02 * p[2], 0, 255),
    cl(m10 * p[0] + m11 * p[1] + m12 * p[2], 0, 255),
    cl(m20 * p[0] + m21 * p[1] + m22 * p[2], 0, 255),
  ];
}

// ---- the ink, from a faint trace to a clipped one ----------------------------------
const INK = [
  [0.00, 176, 238, 255],
  [0.12, 226, 250, 255],
  [0.26, 255, 228, 150],
  [0.38, 255, 184, 90],
  [0.56, 255, 140, 70],
  [0.76, 255, 110, 160],
  [1.00, 255, 218, 240],
];
const NLUT = 256;
const INK_GAIN = 0.85;     // the ink as a share of the full colour, to keep the page's power down
function buildInk(st, hue) {
  setHue(hue);
  const lut = st.lut;
  for (let i = 0; i <= NLUT; i++) {
    const x = i / NLUT;
    let k = 0;
    while (k < INK.length - 2 && x > INK[k + 1][0]) k++;
    const a = INK[k], b = INK[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    const c = rot([a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]);
    c[0] *= INK_GAIN; c[1] *= INK_GAIN; c[2] *= INK_GAIN;
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
  st.hueNow = hue;
}
// the paper, two lanes in turn, and the minute ticks along each lane's top edge
const PAPER0 = pre([16, 30, 80]);
const PAPER1 = pre([21, 40, 102]);
const TICK = pre([22, 44, 84]);
const TICK_COL = [];
for (let k = 0; k < 15; k++) TICK_COL.push(floor(k * COLS / 15 + 0.5));

// ---- the station -------------------------------------------------------------------
const normal = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;

function initState() {
  return {
    micLo: new Float32Array(BUF * COLS), micHi: new Float32Array(BUF * COLS),
    resLo: new Float32Array(BUF * COLS), resHi: new Float32Array(BUF * COLS),
    lut: new Float32Array((NLUT + 1) * 3), hueNow: -1,
    N: 0, col: 0, sIn: 0, acc: 0, n: 0,
    y1: 0, y2: 0, pm: 0, pr: 0,
    ev: [], tNext: 0,
    sc0: 0, scAge: 9,
    kh: 0, kg: 2, kp: 0, ks: 0.06, rt: 0,
    prerolling: true,
  };
}

// An earthquake arrives: a distance first, then a magnitude from the Gutenberg-Richter law with b = 1
// above the weakest one the station would still keep at that distance.
function newEvent(st, tP) {
  const u = Math.random();
  const D = u < 0.4 ? 90 + 560 * pow(Math.random(), 1.3) : u < 0.7 ? 650 + 2400 * Math.random() : 3100 + 6300 * Math.random();
  const dk = D / 1000;
  const sU = 0.42 * pow(dk, -1.3);
  const rU = 1.5 * pow(dk, -1.1) * (1 - exp(-D / 450));
  const m0 = 5 + log10(AMIN / max(sU, rU)) / ALPHA;
  let M = m0 - log10(1 - Math.random());
  if (M > 8.2) M = 7.9 + Math.random() * 0.3;
  const k = pow(10, ALPHA * (M - 5));
  const aS = min(14, sU * k), aR = min(14, rU * k), aP = 0.3 * aS;
  const tSP = 0.11 * D / (1 + D / 9000);
  const fT = cl(0.6 + D / 6000, 0.6, 1);
  const TA = 52 * fT, T0 = 160 * fT;
  const rR0 = 1.15 * tSP + 12, Ltr = 0.6 * tSP + 50;
  const tauC = 20 * pow(10, 0.3 * (M - 5));
  const tauS = 12 * pow(10, 0.2 * (M - 5));
  const tauR = 105 * pow(10, 0.4 * (M - 6)) + 45;
  const life = max(
    tSP + tauC * log(max(1.001, 0.3 * aS / 0.05)),
    rR0 + Ltr + tauR * log(max(1.001, aR / 0.05)),
    20,
  );
  st.ev.push({
    t0: tP, aP, aS, aR, tSP, rR0, Ltr, TA, dT: T0 - TA, T0, tauC, tauS, tauR, life,
    ph: Math.random() * TAU, ph2: Math.random() * TAU, ph3: Math.random() * TAU, ph4: Math.random() * TAU,
  });
}

function eventSum(st, t) {
  let v = 0;
  for (let i = st.ev.length - 1; i >= 0; i--) {
    const e = st.ev[i];
    const r = t - e.t0;
    if (r < 0) continue;
    if (r > e.life) { st.ev.splice(i, 1); continue; }
    // P
    v += e.aP * (1 - exp(-r / 1.4)) * exp(-r / 9) * sin(TAU * 0.9 * r + e.ph);
    // S and its coda
    const x = r - e.tSP;
    if (x > 0) {
      const ramp = 1 - exp(-x / 1.2);
      v += e.aS * ramp * exp(-x / e.tauS) * sin(TAU * 0.45 * x + e.ph2);
      v += 0.3 * e.aS * ramp * exp(-x / e.tauC) * normal() * 0.8;
    }
    // surface waves: a chirp from the long periods to the Airy phase, then the ring
    const y = r - e.rR0;
    if (y > 0) {
      const u = y / e.Ltr;
      let env, ph;
      if (u < 1) {
        const rp = u < 0.3 ? sin(PI / 2 * u / 0.3) : 1;
        env = rp * rp * (0.5 + 0.5 * u * u * u);
        ph = (TAU * e.Ltr / e.dT) * log(e.T0 / (e.TA + e.dT * (1 - u)));
      } else {
        env = exp(-(y - e.Ltr) / e.tauR);
        ph = (TAU * e.Ltr / e.dT) * log(e.T0 / e.TA) + TAU * (y - e.Ltr) / e.TA;
      }
      const beat = 1 + 0.25 * sin(TAU * r / 97 + e.ph3) + 0.15 * sin(TAU * r / 53 + e.ph4);
      v += e.aR * env * beat * sin(ph + e.ph);
    }
  }
  return v;
}

// how loud the ocean is: a slow storm in record time
function swell(t) {
  return max(0.3, 1 + 0.45 * sin(TAU * t / 5300 + 0.6) + 0.30 * sin(TAU * t / 2150 + 2.2) + 0.2 * sin(TAU * t / 877 + 4.1));
}
// where the microseism band stands, between 0.15 and 0.3 Hz
function micFreq(t) {
  return 0.225 + 0.05 * sin(TAU * t / 3100 + 1.7) + 0.025 * sin(TAU * t / 1370 + 3.4);
}
// the cultural noise, which swells and fades
function culture(t) {
  const q = sin(TAU * t / 1900 + 1.3) + 0.6 * sin(TAU * t / 713 + 4.2) - 0.2;
  return q > 0 ? pow(q, 1.5) : 0;
}
function drift(t) {
  return 0.07 * sin(TAU * t / 1250 + 0.4) + 0.05 * sin(TAU * t / 487 + 2.9);
}

function pushSample(st) {
  const t = st.n * DTS;
  st.n++;
  while (st.tNext <= t) {
    newEvent(st, st.tNext);
    st.tNext += -log(1 - Math.random()) * LANE_SEC / (RATE * pow(st.kp, 0.5));
  }
  // microseism: narrow-band noise, a damped resonator driven by white noise
  const th = TAU * micFreq(t) * DTS;
  const r = 0.93, a1 = 2 * r * cos(th), a2 = -r * r;
  const vf = (1 - a2) / ((1 + a2) * ((1 - a2) * (1 - a2) - a1 * a1));
  const y = a1 * st.y1 + a2 * st.y2 + normal() / sqrt(vf);
  st.y2 = st.y1; st.y1 = y;
  const mv = y * swell(t);
  const rv = eventSum(st, t) + 0.08 * culture(t) * normal() + drift(t);
  const slot = (st.N % BUF) * COLS + st.col;
  if (st.sIn === 0) {
    st.micLo[slot] = st.micHi[slot] = st.pm;
    st.resLo[slot] = st.resHi[slot] = st.pr;
  }
  if (mv < st.micLo[slot]) st.micLo[slot] = mv; else if (mv > st.micHi[slot]) st.micHi[slot] = mv;
  if (rv < st.resLo[slot]) st.resLo[slot] = rv; else if (rv > st.resHi[slot]) st.resHi[slot] = rv;
  st.pm = mv; st.pr = rv;
  if (++st.sIn === SPC) {
    st.sIn = 0;
    if (++st.col === COLS) {
      st.col = 0;
      st.N++;
      if (!st.prerolling) { st.sc0 = scrollNow(st) + LANE_H; st.scAge = 0; }
    }
  }
}
function scrollNow(st) {
  if (st.scAge >= SCROLL) return 0;
  const x = st.scAge / SCROLL;
  return st.sc0 * (1 - x * x * (3 - 2 * x));
}

// ---- hooks -------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let st = params.st;
  if (!st) {
    st = params.st = initState();
    st.kh = cl(kv[0], 0, 1); st.kg = cl(kv[1], 0.4, 4); st.kp = pow(3, cl(kv[2], -1, 1)); st.ks = cl(kv[3], 0, 1);
    buildInk(st, st.kh);
    st.tNext = -log(1 - Math.random()) * LANE_SEC / (RATE * pow(st.kp, 0.5));
    const total = (LANES - 1) * COLS * SPC + PRE_COLS * SPC;
    for (let i = 0; i < total; i++) pushSample(st);
    st.prerolling = false;
    return;
  }
  const d = cl(dt || 0, 0, 0.1);
  const sm = 1 - exp(-d / 0.12);
  st.kh = cl(kv[0], 0, 1);
  st.kg += (cl(kv[1], 0.4, 4) - st.kg) * sm;
  st.kp += (pow(3, cl(kv[2], -1, 1)) - st.kp) * sm;
  st.ks += (cl(kv[3], 0, 1) - st.ks) * sm;
  if (abs(st.kh - st.hueNow) > 0.002) buildInk(st, st.kh);
  st.scAge += d;
  st.rt += d;
  st.acc += d * COL_RATE * SPC * st.kp;
  let n = floor(st.acc);
  if (n > 400) n = 400;
  st.acc -= floor(st.acc);
  for (let i = 0; i < n; i++) pushSample(st);
}

// ---- drawing -----------------------------------------------------------------------
const CAP = 224;
const KNEE = 160;
const CORE = 0.85;       // half thickness of the trace in LED: 2 LED at its thinnest
const FLOOR = 0.42;       // ink inside a tall stroke, away from its two ends
const GLOW = 0.14;
const GLOW_W = 0.9;

const bufR = new Float32Array(W * H), bufG = new Float32Array(W * H), bufB = new Float32Array(W * H);
const LAMP = 0.16;
const WV = [
  { lx: 83, ly: 151, T: -29, p: 0.9, a: 0.42 },
  { lx: -121, ly: 97, T: 43, p: 3.8, a: 0.34 },
  { lx: 71, ly: -203, T: 61, p: 5.6, a: 0.26 },
];
const NW = WV.length;
const colS = new Float32Array(NW * W), colC = new Float32Array(NW * W);
const rowS = new Float32Array(NW * H), rowC = new Float32Array(NW * H);
const lowV = new Float32Array(COLS), highV = new Float32Array(COLS), ampS = new Float32Array(COLS);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const N = st.N;
  const sc = scrollNow(st);
  const gain = st.kg;
  const sMic = 0.012 + 0.34 * pow(st.ks, 1.15);
  const lut = st.lut;

  // paper and ticks
  for (let y = 0; y < H; y++) {
    const u = y - sc;
    const L0 = floor(u / LANE_H), L1 = floor((u + 0.999) / LANE_H);
    const wa = L1 === L0 ? 1 : LANE_H * (L0 + 1) - u;
    const pa = ((L0 + N - LANES + 1) & 1) ? PAPER1 : PAPER0, pb = ((L1 + N - LANES + 1) & 1) ? PAPER1 : PAPER0;
    let tw = max(0, min(u + 1, LANE_H * L0 + 1) - max(u, LANE_H * L0));
    if (L1 !== L0) tw += max(0, min(u + 1, LANE_H * L1 + 1) - max(u, LANE_H * L1));
    const pr = pa[0] * wa + pb[0] * (1 - wa), pg = pa[1] * wa + pb[1] * (1 - wa), pbl = pa[2] * wa + pb[2] * (1 - wa);
    const o = y * W;
    for (let x = 0; x < W; x++) { bufR[o + x] = pr; bufG[o + x] = pg; bufB[o + x] = pbl; }
    if (tw > 0) {
      for (let k = 0; k < 15; k++) {
        const x0 = TICK_COL[k];
        for (let x = x0; x < x0 + 2; x++) { bufR[o + x] += TICK[0] * tw; bufG[o + x] += TICK[1] * tw; bufB[o + x] += TICK[2] * tw; }
      }
    }
  }

  // the lanes, oldest first
  let penY = 0, penX = 0;
  for (let k = N - LANES - 2; k <= N; k++) {
    const yc = LANE_H * (k - N + LANES - 1) + sc + LANE_H / 2;
    if (yc < -CLIP - 6 || yc > H + CLIP + 6) continue;
    const last = k === N ? st.col + (st.sIn > 0 ? 1 : 0) : COLS;
    if (last <= 0) continue;
    const base = (((k % BUF) + BUF) % BUF) * COLS;
    for (let c = 0; c < last; c++) {
      const i = base + c;
      let lo = gain * (st.resLo[i] + sMic * st.micLo[i]);
      let hi = gain * (st.resHi[i] + sMic * st.micHi[i]);
      lo = cl(lo, -CLIP, CLIP); hi = cl(hi, -CLIP, CLIP);
      lowV[c] = lo; highV[c] = hi;
      ampS[c] = max(abs(lo), abs(hi));
    }
    for (let c = 0; c < last; c++) {
      const a = 0.5 * ampS[c] + 0.25 * (ampS[c > 0 ? c - 1 : c] + ampS[c < last - 1 ? c + 1 : c]);
      let m = a / CLIP;
      if (m > 1) m = 1;
      const li = ((m * NLUT) | 0) * 3;
      const cr = lut[li], cg = lut[li + 1], cb = lut[li + 2];
      const top = yc - highV[c], bot = yc - lowV[c];
      let y0 = floor(top - 3.5), y1 = ceil(bot + 3.5);
      if (y0 < 0) y0 = 0;
      if (y1 > H - 1) y1 = H - 1;
      const boost = k === N ? 1 + 0.9 * exp(-(st.col + st.sIn / SPC - c) / 3) : 1;
      for (let y = y0; y <= y1; y++) {
        const p = y + 0.5;
        let ink;
        if (p < top || p > bot) {
          const dd = p < top ? top - p : p - bot;
          const core = cl(CORE + 0.5 - dd, 0, 1);
          ink = core + (1 - core) * GLOW / (1 + (dd / GLOW_W) * (dd / GLOW_W));
        } else {
          const de = p - top < bot - p ? p - top : bot - p;
          ink = FLOOR + (1 - FLOOR) * cl(CORE + 0.5 - de, 0, 1);
        }
        ink *= boost;
        const o = y * W + c;
        const a = ink > 1 ? 1 : ink;
        bufR[o] += (cr - bufR[o]) * a; bufG[o] += (cg - bufG[o]) * a; bufB[o] += (cb - bufB[o]) * a;
      }
    }
    if (k === N) {
      penX = st.col + st.sIn / SPC;
      penY = yc - cl(gain * (st.pr + sMic * st.pm), -CLIP, CLIP);
    }
  }

  // the pen: a bright head
  {
    const px = penX, py = penY;
    for (let y = max(0, floor(py - 3)); y <= min(H - 1, ceil(py + 3)); y++) {
      for (let x = max(0, floor(px - 3)); x <= min(W - 1, ceil(px + 2)); x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py;
        const f = exp(-(dx * dx + dy * dy) / 2.2);
        const o = y * W + x;
        bufR[o] += 255 * f; bufG[o] += 250 * f; bufB[o] += 245 * f;
      }
    }
  }

  // the lamp: a slow wash of light over the page, three plane waves of 29 to 61 s
  for (let k = 0; k < NW; k++) {
    const w = WV[k];
    for (let x = 0; x < W; x++) { const a = TAU * x / w.lx; colS[k * W + x] = sin(a); colC[k * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const b = TAU * (y / w.ly - st.rt / w.T) + w.p; rowS[k * H + y] = sin(b); rowC[k * H + y] = cos(b); }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      let lamp = 0;
      for (let k = 0; k < NW; k++) lamp += WV[k].a * (colS[k * W + x] * rowC[k * H + y] + colC[k * W + x] * rowS[k * H + y]);
      const lg = 1 + LAMP * lamp;
      let r = bufR[o] * lg, g = bufG[o] * lg, b = bufB[o] * lg;
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (mx > KNEE) {
        const q = (mx - KNEE) / (CAP - KNEE);
        const s = (KNEE + (CAP - KNEE) * (q / (1 + q))) / mx;
        r *= s; g *= s; b *= s;
      }
      display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
    }
  }
}
