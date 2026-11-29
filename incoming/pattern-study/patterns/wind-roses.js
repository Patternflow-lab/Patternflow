// ===== Patternflow pattern =====
// Title:   Wind Roses
// Family:  windrose
// Idea:    Two wind roses stand one above the other, each a flower of 32 petals whose stacked colours count how hard the wind blew from that side, the petals swell on one side and shrink on the other as the lobes of the wind swing round, and bright streaks slide in from the rim into the bars they feed.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the wind rose, the polar histogram of the direction the wind blows from at a station with each bar stacked by wind-speed class (a meteorologists' diagram in use for centuries; the wind rose is the diagram form and no inventor is claimed), von Mises lobes for the direction (Richard von Mises, 1918, from memory) sampled by the Best and Fisher rejection method (1979, from memory), a Weibull law for the speed (Waloddi Weibull, 1951, from memory), an exponentially forgotten count for the histogram, original drawing, pattern round 284
// Round:   286
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Memory=0.4..3.4, Wind=-1..1, Focus=-1..1
//
// Knob 1: Hue. Turns the palette once round the wheel about the grey axis (the sum of the channels stays put). At 0 the five speed classes run from pale ice-teal through green-teal, gold and orange to hot magenta over a deep indigo ground. The ground turns only 0.6 rad (34 degrees) either way, so it stays in the blues and violets.
// Knob 2: Memory. 0.4 to 3.4, opening at 2. It is an exponent: the histogram forgets with a time constant T = 6 x 20 ^ ((K2 - 0.4) / 3) seconds, 6 s at 0.4, 29.6 s at the opening, 120 s at 3.4. At 6 s a rose holds about 70 samples and the bars jump about; at 120 s it holds about 1,400 and the bars are smooth and heavy and slow to follow the wind. After the knob moves the histogram runs 6 times faster for 0.4 T seconds (40 at most), so a turn shows within a few seconds.
// Knob 3: Wind. -1 to 1, opening at 0. Multiplies every wind speed by 2.5 ^ K3: 0.4 at -1, 1 at the opening, 2.5 at 1. The colour cuts are made from the stored speeds when the picture is drawn, so the classes move at once: a calm day is mostly ice-teal and green-teal, a gale is mostly orange and magenta. The lengths of the bars do not change.
// Knob 4: Focus. -1 to 1, opening at 0.06. Multiplies the concentration kappa of every von Mises lobe by 1.55 x 5.16 ^ K4: 0.3 at -1, 1.7 at the opening, 8 at 1. At 0.3 the lobes are broad and each rose is a rounded bloom with a petal on every side; at 8 each lobe is one or two sectors wide and the rose is a few spikes. The bars follow in about one memory time, shortened as for Memory.
//
// The model. Two stations, each with 32 direction sectors and, in every sector, a histogram of 48 raw wind speed bins 0.8 wide (0 to 38.4). A sampler draws 12 wind samples a second per station on average, as a Poisson stream. A sample picks one lobe with a probability proportional to the lobe's weight, draws the direction the wind blows from as the lobe's centre plus a von Mises angle of concentration kappa0 x Focus, and draws the speed from a Weibull law of shape 1.6 whose scale belongs to the lobe and is nudged by a slow gust factor (0.7 to 1.36) that the station shares. The sample adds 1 to its (sector, speed) cell, and every cell is multiplied by exp(-dt / T) at every step, so the histogram is the last T seconds of wind, forgotten exponentially.
// Station A is a sea-breeze pair: two lobes about opposite each other, their centres wandering by 0.75 to 1.15 rad and their weights swinging between 0.12 and 1 on periods of 23 to 72 s (sums of sines with no common period, so lobes split and merge), and a weak storm lobe whose weight now and then rises to 0.37 and whose speed scale is about twice as high. Station B is one strong prevailing lobe that slides round the compass at 0.057 rad a second, a turn in 110 s, with a wobble, and a second lobe that comes for a while and goes again. The lobes run on a clock 2.6 times the panel's and no time value is wrapped to a period, so the histogram always has something new to follow.
// The five speed classes are cut at 2.4, 5, 8.5 and 13 in raw speed times Wind, calm innermost. A class's count is read from the histogram by interpolating inside the 0.8 bins, so Wind moves the edges smoothly. Before the lengths are taken the counts of neighbouring sectors are mixed 0.2, 0.6, 0.2, so a bar is not a tooth of the count noise. A bar's length is R0 + (R - R0) x (total / range) ^ 0.7 with R0 = 3 and R = 29 LED, and the classes share it in proportion to their counts. A floor of 4 percent of the range, a small copy of the station's mean stack, keeps a quiet sector from falling to nothing. The range is the longest sector's total, eased up in 0.5 s and down in 5 s, so the longest bar always finds its way to the rim. The edges are eased in 0.14 s, so one new sample is not a one-frame step. The first update pre-runs 120 s of wind at the given knobs.
// What is drawn for the eye and is not meteorology: the bars are drawn per pixel in polar form, each a petal about 85 percent of its sector wide with a cosine-soft edge and a dim gap, lit dimmer toward the hub and full at the tip. Inside radius 6.6 the lengths blend from sector to sector and the gaps close, so the hub never turns into a noisy pie chart, and the gaps are fully open from radius 14. A faint halo of the class colours fills the gaps, a glow spills past every tip, and a small hub glows in the mean colour of the histogram. About 4 samples in 10 are drawn as a streak 2 LED wide that slides in from the rim along its wind direction at 13 to 17 LED a second and dissolves into its bar, and the sector flashes at the tip. The rings every 7.4 LED, the indigo to violet vignette that lights the corners, the slow light drifting over the ground (three plane waves 76 to 203 LED long) and the shimmer that runs out along the rings are decoration. The wind speed has no unit; the class cuts, the lobe widths, the rates and the times are my own choices.

const W = 64, H = 128;
const { floor, round, exp, log, sin, cos, sqrt, min, max, pow, abs, atan2, acos, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const S1 = (x) => { const u = cl(x + 0.5, 0, 1); return u * u * (3 - 2 * u); };   // a one LED soft step

const NS = 32, NCL = 5, NB = 48, BW = 0.8;
const DT = 1 / 30;
const RATE = 12;                 // samples a second for each rose
const R0 = 3.0, RM = 29.0;       // inner and outer radius of the bars, LED
const CXC = 32;
const TH = [2.4, 5, 8.5, 13];
const WK = 1 / 1.6;              // Weibull shape 1.6
const GAMMA = 0.7, FLOORF = 0.04;
const RINGP = 7.4;               // ring spacing, LED
const NSTRK = 12;
const LS = 2.6;                  // the lobes run on a clock 2.6 times the panel's

// the five classes, calm to gale: pale ice-teal, green-teal, gold, orange, hot magenta
const CLS = [[0.56, 0.93, 0.94], [0.10, 0.74, 0.58], [0.98, 0.76, 0.14], [1.0, 0.40, 0.08], [0.96, 0.10, 0.60]];

// ---- the knobs
const memT = (k) => 6 * pow(20, (cl(k, 0.4, 3.4) - 0.4) / 3);
const windF = (k) => pow(2.5, cl(k, -1, 1));
const focusF = (k) => 1.55 * pow(5.16, cl(k, -1, 1));

// static tables: both roses are 64 x 64 and alike
const TR = new Float32Array(64 * 64);      // radius
const TI = new Uint8Array(64 * 64);        // nearest sector
const TI0 = new Uint8Array(64 * 64), TI1 = new Uint8Array(64 * 64);
const TFS = new Float32Array(64 * 64);     // smooth weight between the two sectors that bracket the pixel
const TG = new Float32Array(64 * 64);      // 1 where the sectors are wide enough to keep apart, 0 near the hub
const TA = new Float32Array(64 * 64);      // the petal's angular profile
const BG = new Float32Array(W * H * 3);
const RG = new Float32Array(W * H);
const RQ = new Uint16Array(W * H);         // index into the ring shimmer table
const SHN = 260;
const SHT = new Float32Array(SHN);

(function tables() {
  for (let ly = 0; ly < 64; ly++) for (let lx = 0; lx < 64; lx++) {
    const p = ly * 64 + lx, dx = lx + 0.5 - CXC, dy = ly + 0.5 - 32;
    const r = sqrt(dx * dx + dy * dy);
    let s = atan2(dx, -dy) / TAU * NS;
    s -= NS * floor(s / NS);
    TR[p] = r;
    const jn = floor(s + 0.5), u = s - jn;
    TI[p] = ((jn % NS) + NS) % NS;
    const i0 = floor(s), f = s - i0;
    TI0[p] = i0 % NS; TI1[p] = (i0 + 1) % NS; TFS[p] = f * f * (3 - 2 * f);
    const pw = TAU * r / NS;                       // a sector's width in LED at this radius
    const g = sm(1.3, 2.8, pw);
    const softu = cl(0.75 / max(pw, 0.01), 0.2, 0.5);
    TG[p] = g;
    TA[p] = mx(1, 0.28 + 0.72 * sm(0, 1, (0.5 - abs(u)) / softu), g);
  }
  const SM = 4.5;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, dx = x + 0.5 - CXC;
    const dA = sqrt(dx * dx + (y + 0.5 - 32) * (y + 0.5 - 32)), dB = sqrt(dx * dx + (y + 0.5 - 96) * (y + 0.5 - 96));
    // smooth minimum, so the rings of the two roses join like drops
    const rho = -SM * log(exp(-dA / SM) + exp(-dB / SM));
    const v = sm(14, 46, rho);
    BG[p * 3] = mx(0.040, 0.120, v); BG[p * 3 + 1] = mx(0.030, 0.050, v); BG[p * 3 + 2] = mx(0.160, 0.260, v);
    const q = 0.5 + 0.5 * cos(TAU * rho / RINGP);
    RG[p] = pow(q, 5);
    RQ[p] = cl(floor(rho * 4), 0, SHN - 1);
  }
})();

// ---- the wind
function lobes(S, R, t, o) {
  const P = S.ph[R];
  const gust = 1 + 0.22 * sin(0.067 * t + P[0]) + 0.14 * sin(0.0311 * t + P[1]);
  o.gust = max(0.7, gust);
  const w = o.w, c = o.c, kp = o.kp, sc = o.sc;
  if (R === 0) {
    const s1 = 0.6 * sin(0.105 * t + P[2]) + 0.4 * sin(0.0413 * t + P[3]);
    const s2 = 0.55 * sin(0.083 * t + P[4]) + 0.45 * sin(0.0337 * t + P[5]);
    const q1 = 0.5 + 0.5 * s1, q2 = 0.5 - 0.5 * s2;
    w[0] = 0.12 + 0.88 * q1 * q1 * (3 - 2 * q1);
    w[1] = 0.12 + 0.88 * q2 * q2 * (3 - 2 * q2);
    const st = max(0, sin(0.0557 * t + P[6])) * (0.6 + 0.4 * sin(0.0229 * t + P[7]));
    w[2] = 0.03 + 0.34 * st * st;
    c[0] = P[8] + 0.5 * sin(0.0383 * t + P[9]) + 0.25 * sin(0.0127 * t + P[10]);
    c[1] = c[0] + PI + 0.4 * sin(0.0301 * t + P[11]);
    c[2] = P[12] + 0.6 * sin(0.0203 * t + P[13]) + 0.007 * t;
    kp[0] = 3.6; kp[1] = 3.0; kp[2] = 2.4;
    sc[0] = 6.6; sc[1] = 5.0; sc[2] = 12.5;
    o.n = 3;
  } else {
    c[0] = P[8] + 0.022 * t + 0.45 * sin(0.0329 * t + P[9]);
    w[0] = 1;
    const g = 0.6 * sin(0.0527 * t + P[2]) + 0.4 * sin(0.0247 * t + P[3]);
    const q = sm(0.05, 0.6, g);
    w[1] = 0.85 * q;
    c[1] = P[12] - 0.013 * t + 0.6 * sin(0.0175 * t + P[13]);
    kp[0] = 4.6; kp[1] = 2.8;
    sc[0] = 8.2; sc[1] = 5.4;
    o.n = 2;
  }
}

function vonMises(k) {
  if (k < 0.02) return (Math.random() * 2 - 1) * PI;
  const tau = 1 + sqrt(1 + 4 * k * k), rho = (tau - sqrt(2 * tau)) / (2 * k), r = (1 + rho * rho) / (2 * rho);
  for (let n = 0; n < 24; n++) {
    const z = cos(PI * Math.random()), f = (1 + r * z) / (r + z), c = k * (r - f), u2 = Math.random() + 1e-12;
    if (c * (2 - c) - u2 > 0 || log(c / u2) + 1 - c >= 0) {
      const th = acos(cl(f, -1, 1));
      return Math.random() < 0.5 ? -th : th;
    }
  }
  return 0;
}

const mkLobes = () => ({ w: new Float64Array(4), c: new Float64Array(4), kp: new Float64Array(4), sc: new Float64Array(4), n: 0, gust: 1 });

export function setup(params) {
  const S = {
    t: 0, tm: 0, acc: 0, first: true, ready: false, k: null,
    T: 30, foc: 1.7, gain: 1, wind: 1, m: 1, boost: 0, pT: 0, pF: 0,
    cnt: [new Float64Array(NS * NB), new Float64Array(NS * NB)], g: [1, 1],
    next: [0.05, 0.1], pre: true,
    ph: [[], []], lb: [mkLobes(), mkLobes()],
    E: [new Float32Array(NS * NCL), new Float32Array(NS * NCL)],
    Fl: [new Float32Array(NS), new Float32Array(NS)],
    M: [4, 4], hub: [[0.8, 0.95, 1], [0.8, 0.95, 1]],
    strk: [[], []],
    sb: new Float32Array(2 * 64 * 64 * 3),
    pre_: new Float64Array(NB + 1), sc: new Float64Array(NS * NCL), cum: new Float64Array(NS * NCL), ff: new Float64Array(NCL),
  };
  for (let R = 0; R < 2; R++) for (let i = 0; i < 16; i++) S.ph[R].push(rnd(0, TAU));
  params.s = S;
}

// one wind sample for rose R
function sample(S, R) {
  const L = S.lb[R], n = L.n;
  let tot = 0;
  for (let i = 0; i < n; i++) tot += L.w[i];
  let u = Math.random() * tot, j = 0;
  while (j < n - 1 && u > L.w[j]) { u -= L.w[j]; j++; }
  let th = L.c[j] + vonMises(L.kp[j] * S.foc);
  th -= TAU * floor(th / TAU);
  const sec = floor(th / TAU * NS + 0.5) % NS;
  const v = L.sc[j] * L.gust * pow(-log(1 - Math.random() + 1e-12), WK);
  const bin = min(NB - 1, floor(v / BW));
  S.cnt[R][sec * NB + bin] += 1 / S.g[R];
  if (!S.pre && S.strk[R].length < NSTRK && Math.random() < 0.42) {
    let cls = 0;
    while (cls < 4 && v * S.wind >= TH[cls]) cls++;
    const cen = sec * TAU / NS;
    let d = th - cen; d -= TAU * round(d / TAU);
    S.strk[R].push({ th: cen + d * 0.45, sec, cls, r: RM + 2.5, v: rnd(13, 17), a: 1, hit: false });
  }
}

function stepModel(S) {
  S.tm += DT * LS;
  for (let R = 0; R < 2; R++) {
    lobes(S, R, S.tm, S.lb[R]);
    const dec = exp(-DT * S.m / S.T);
    S.g[R] *= dec;
    if (S.g[R] < 1e-9) { const c = S.cnt[R], g = S.g[R]; for (let i = 0; i < c.length; i++) c[i] *= g; S.g[R] = 1; }
    S.next[R] -= DT;
    while (S.next[R] <= 0) { sample(S, R); S.next[R] += -log(1 - Math.random() + 1e-12) / (RATE * S.m); }
    // the streaks
    const arr = S.strk[R], E = S.E[R], Fl = S.Fl[R];
    for (let i = arr.length - 1; i >= 0; i--) {
      const st = arr[i];
      st.r -= st.v * DT;
      const tip = max(E[st.sec * NCL + 4], R0 + 1);
      if (!st.hit && st.r < tip + 0.5) { st.hit = true; Fl[st.sec] = min(1.2, Fl[st.sec] + 0.45); }
      const target = tip - 2.5;
      st.a = sm(target - 0.5, target + 3.5, st.r);
      if (st.a < 0.02 || st.r < R0) arr.splice(i, 1);
    }
    const fd = exp(-DT / 0.45);
    for (let i = 0; i < NS; i++) Fl[i] *= fd;
  }
}

// the class edges from the histogram
function edges(S, d, jump) {
  const wind = S.wind, pre = S.pre_;
  const ez = jump ? 1 : 1 - exp(-d / 0.14);
  let area = 0;
  for (let R = 0; R < 2; R++) {
    const c = S.cnt[R], g = S.g[R], E = S.E[R];
    const cum = S.cum;
    const cs = [0, 0, 0, 0, 0];
    for (let i = 0; i < NS; i++) {
      const b = i * NB;
      let acc = 0;
      pre[0] = 0;
      for (let j = 0; j < NB; j++) { acc += c[b + j] * g; pre[j + 1] = acc; }
      let last = 0;
      for (let k = 0; k < 4; k++) {
        const x = min(NB, TH[k] / (wind * BW)), jf = min(NB - 1, floor(x)), fr = x - jf;
        const v = x >= NB ? acc : pre[jf] + fr * (pre[jf + 1] - pre[jf]);
        cum[i * NCL + k] = v; cs[k] += v - last; last = v;
      }
      cum[i * NCL + 4] = acc; cs[4] += acc - last;
    }
    // 0.2 0.6 0.2 across neighbouring sectors
    const sc = S.sc;
    for (let i = 0; i < NS; i++) {
      const a = ((i + NS - 1) % NS) * NCL, b = i * NCL, e = ((i + 1) % NS) * NCL;
      for (let k = 0; k < NCL; k++) sc[b + k] = 0.2 * cum[a + k] + 0.6 * cum[b + k] + 0.2 * cum[e + k];
    }
    let maxT = 0;
    for (let i = 0; i < NS; i++) if (sc[i * NCL + 4] > maxT) maxT = sc[i * NCL + 4];
    const tgt = max(3, maxT);
    S.M[R] = jump ? tgt : S.M[R] + (tgt - S.M[R]) * (1 - exp(-d / (tgt > S.M[R] ? 0.5 : 5)));
    const M = max(3, S.M[R]), fl = FLOORF * M, D = M + fl;
    // the floor is a small copy of the station's mean stack
    let tt = 0;
    for (let k = 0; k < 5; k++) tt += cs[k];
    const ff = S.ff;
    let run = 0;
    for (let k = 0; k < 5; k++) { run += tt > 0 ? cs[k] / tt : 0.2; ff[k] = run; }
    for (let i = 0; i < NS; i++) {
      const tot = sc[i * NCL + 4] + fl, Lt = (RM - R0) * pow(min(1, tot / D), GAMMA);
      for (let k = 0; k < NCL; k++) {
        const o = i * NCL + k, v = R0 + Lt * (sc[o] + fl * ff[k]) / tot;
        E[o] += (v - E[o]) * ez;
      }
    }
    for (let i = 0; i < NS; i++) area += E[i * NCL + 4] * E[i * NCL + 4];
    // the hub takes the mean colour of the histogram
    const H0 = S.hub[R];
    H0[0] = 0.55; H0[1] = 0.62; H0[2] = 0.7;
    if (tt > 0) {
      let hr = 0, hg = 0, hb = 0;
      for (let k = 0; k < 5; k++) { const f = cs[k] / tt; hr += f * CLS[k][0]; hg += f * CLS[k][1]; hb += f * CLS[k][2]; }
      H0[0] = mx(0.8, hr, 0.55); H0[1] = mx(0.92, hg, 0.55); H0[2] = mx(1, hb, 0.55);
    }
  }
  // when the roses fill most of the panel the light is turned down, down to 0.62 (a power and eye limit)
  const gt = cl(2700 / (area * PI / NS), 0.62, 1);
  S.gain = jump ? gt : S.gain + (gt - S.gain) * (1 - exp(-d / 2));
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  S.T = memT(S.k[1]); S.foc = focusF(S.k[3]); S.wind = windF(S.k[2]);
  if (S.first) {
    S.first = false;
    S.pre = true; S.pT = S.T; S.pF = S.foc;
    // 120 s of wind first, the histogram sped up when the memory is long
    S.m = max(1, S.T / 48);
    for (let n = 0; n < 3600; n++) stepModel(S);
    S.m = 1; S.pre = false;
    for (let R = 0; R < 2; R++) { S.strk[R].length = 0; S.Fl[R].fill(0); }
    edges(S, 0, true);
    S.ready = true;
  } else {
    // a turn of Memory or Focus runs the histogram faster for a while
    const mv = abs(log(S.T / S.pT)) + 0.5 * abs(log(S.foc / S.pF));
    S.pT = S.T; S.pF = S.foc;
    if (mv > 0.002) S.boost = min(40, 0.4 * S.T);
    S.boost = max(0, S.boost - d);
    S.m = S.boost > 0 ? 6 : 1;
  }
  S.acc += d;
  while (S.acc >= DT) { stepModel(S); S.acc -= DT; }
  S.t += d;
  edges(S, d, false);
}

// ---- the picture
const BC = [0, 0, 0];
// the colour of the stacked classes at radius r, from the four inner edges, each cut one LED soft
function bandCol(r, e0, e1, e2, e3) {
  let a = CLS[0][0], b = CLS[0][1], c = CLS[0][2], t;
  t = S1(r - e0); a = mx(a, CLS[1][0], t); b = mx(b, CLS[1][1], t); c = mx(c, CLS[1][2], t);
  t = S1(r - e1); a = mx(a, CLS[2][0], t); b = mx(b, CLS[2][1], t); c = mx(c, CLS[2][2], t);
  t = S1(r - e2); a = mx(a, CLS[3][0], t); b = mx(b, CLS[3][1], t); c = mx(c, CLS[3][2], t);
  t = S1(r - e3); a = mx(a, CLS[4][0], t); b = mx(b, CLS[4][1], t); c = mx(c, CLS[4][2], t);
  BC[0] = a; BC[1] = b; BC[2] = c;
}

function hueMat(ang, o) {
  const c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  o[0] = c + kk; o[1] = kk - hh; o[2] = kk + hh; o[3] = kk + hh; o[4] = kk - hh; o[5] = kk - hh; o[6] = kk + hh;
}
const MP = new Float64Array(7), MG = new Float64Array(7);
// the drifting ground light is three plane waves, the column halves tabled
const XS = new Float32Array(W * 3), XC = new Float32Array(W * 3), RY = new Float64Array(6);
for (let x = 0; x < W; x++) {
  const k = [0.083, 0.031, 0.052];
  for (let q = 0; q < 3; q++) { XS[x * 3 + q] = sin(k[q] * x); XC[x * 3 + q] = cos(k[q] * x); }
}

function splat(sb, R, st) {
  const sx = sin(st.th), cy = -cos(st.th);   // d = (sx, cy), n = (cos th, sin th)
  const cth = cos(st.th), sth = sin(st.th);
  const L = 4.4, h = st.r;
  const p1x = sx * (h - 2), p1y = cy * (h - 2), p2x = sx * (h + 3 * L), p2y = cy * (h + 3 * L);
  const x0 = max(0, floor(CXC + min(p1x, p2x) - 3)), x1 = min(63, floor(CXC + max(p1x, p2x) + 3));
  const y0 = max(0, floor(32 + min(p1y, p2y) - 3)), y1 = min(63, floor(32 + max(p1y, p2y) + 3));
  const col = CLS[st.cls], base = R * 64 * 64;
  const cr = mx(col[0], 1, 0.22), cg = mx(col[1], 1, 0.22), cb = mx(col[2], 1, 0.22);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - CXC, py = y + 0.5 - 32;
    const along = px * sx + py * cy, lat = px * cth + py * sth;
    const dl = along - h;
    const lon = dl < 0 ? exp(-(dl / 0.8) * (dl / 0.8)) : exp(-dl / L) * (1 - sm(0, 3 * L, dl));
    const I = exp(-lat * lat / (2 * 0.85 * 0.85)) * lon * st.a * 0.95;
    if (I < 0.004) continue;
    const o = (base + y * 64 + x) * 3;
    sb[o] += I * cr; sb[o + 1] += I * cg; sb[o + 2] += I * cb;
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.ready) return;
  const t = S.t, K = S.k;
  const sb = S.sb;
  sb.fill(0);
  for (let R = 0; R < 2; R++) for (const st of S.strk[R]) splat(sb, R, st);
  for (let q = 0; q < SHN; q++) SHT[q] = 0.8 + 0.3 * sin(0.55 * t - q * 0.0875);
  const w1 = 0.37 * t + S.ph[0][14], w2 = -0.23 * t + S.ph[1][14], w3 = 0.151 * t + S.ph[0][15];
  const ga = S.gain, ang = K[0] * TAU;
  hueMat(ang, MP);
  hueMat(0.6 * sin(ang), MG);
  const p00 = MP[0], p01 = MP[1], p02 = MP[2], p10 = MP[3], p12 = MP[4], p20 = MP[5], p21 = MP[6];
  const g00 = MG[0], g01 = MG[1], g02 = MG[2], g10 = MG[3], g12 = MG[4], g20 = MG[5], g21 = MG[6];
  for (let y = 0; y < H; y++) {
    const R = y >> 6, ly = y & 63;
    const E = S.E[R], Fl = S.Fl[R], hub = S.hub[R];
    const hr = hub[0], hgc = hub[1], hbc = hub[2];
    { const b1 = 0.047 * y + w1, b2 = -0.071 * y + w2, b3 = 0.019 * y + w3;
      RY[0] = cos(b1); RY[1] = sin(b1); RY[2] = cos(b2); RY[3] = sin(b2); RY[4] = cos(b3); RY[5] = sin(b3); }
    for (let x = 0; x < W; x++) {
      const p8 = y * W + x, p = ly * 64 + x, r = TR[p];
      const ring = RG[p8] * SHT[RQ[p8]] * 0.15;
      const wa = XS[x * 3] * RY[0] + XC[x * 3] * RY[1] + XS[x * 3 + 1] * RY[2] + XC[x * 3 + 1] * RY[3] + XS[x * 3 + 2] * RY[4] + XC[x * 3 + 2] * RY[5];
      const wsh = 0.11 * wa;
      let Gr = BG[p8 * 3] * (1 + wsh) + ring * 0.55 + 0.05 * max(0, wsh), Gg = BG[p8 * 3 + 1] * (1 + wsh) + ring * 0.42, Gb = BG[p8 * 3 + 2] * (1 + 0.7 * wsh) + ring * 1.0;
      let Pr = 0, Pg = 0, Pb = 0;
      if (r < 34) {
        const iN = TI[p] * NCL, i0 = TI0[p] * NCL, i1 = TI1[p] * NCL, fs = TFS[p], g = TG[p];
        const l0 = E[i0] + (E[i1] - E[i0]) * fs, l1 = E[i0 + 1] + (E[i1 + 1] - E[i0 + 1]) * fs, l2 = E[i0 + 2] + (E[i1 + 2] - E[i0 + 2]) * fs;
        const l3 = E[i0 + 3] + (E[i1 + 3] - E[i0 + 3]) * fs, l4 = E[i0 + 4] + (E[i1 + 4] - E[i0 + 4]) * fs;
        const e0 = l0 + (E[iN] - l0) * g, e1 = l1 + (E[iN + 1] - l1) * g, e2 = l2 + (E[iN + 2] - l2) * g, e3 = l3 + (E[iN + 3] - l3) * g, e4 = l4 + (E[iN + 4] - l4) * g;
        const hf = 1;
        // the soft halo under the gaps
        const covS = S1((l4 - r) / 1.4) * hf;
        if (covS > 0.002) {
          bandCol(r, l0, l1, l2, l3);
          Pr = BC[0] * 0.22 * covS; Pg = BC[1] * 0.22 * covS; Pb = BC[2] * 0.22 * covS;
        }
        // the petal
        const cov = S1(e4 - r) * hf * TA[p];
        // the colour of the top class, for the glow past the tip
        let kt = 4;
        if (l4 - l3 < 0.6) { kt = 3; if (l3 - l2 < 0.6) { kt = 2; if (l2 - l1 < 0.6) { kt = 1; if (l1 - l0 < 0.6) kt = 0; } } }
        const ct = CLS[kt];
        if (cov > 0.002) {
          bandCol(r, e0, e1, e2, e3);
          // dim toward the hub, full at the tip
          const sh = 0.78 + 0.22 * cl((r - R0) / max(e4 - R0, 2), 0, 1);
          Pr = Pr * (1 - cov) + BC[0] * sh * cov; Pg = Pg * (1 - cov) + BC[1] * sh * cov; Pb = Pb * (1 - cov) + BC[2] * sh * cov;
          Gr *= 1 - cov; Gg *= 1 - cov; Gb *= 1 - cov;
          // a lit tip, and the flash where a streak landed
          const dn = e4 - r;
          const rim = exp(-dn * dn / 1.3) * 0.28 * cov;
          const fl = (Fl[i0 / NCL] + (Fl[i1 / NCL] - Fl[i0 / NCL]) * fs) * exp(-dn * dn / 5) * cov * 0.55;
          Pr += (mx(ct[0], 1, 0.5)) * (rim + fl); Pg += (mx(ct[1], 1, 0.5)) * (rim + fl); Pb += (mx(ct[2], 1, 0.5)) * (rim + fl);
        }
        const dd = r - l4;
        if (dd > -1.2) {
          const gl = exp(-max(0, dd) / 2.4) * 0.30 * S1((dd + 0.2) / 1.4) * hf * (1 - cov);
          Pr += ct[0] * gl; Pg += ct[1] * gl; Pb += ct[2] * gl;
        }
        if (r < 12) {
          const hw = exp(-r * r / (2 * 2.3 * 2.3));
          const hubI = 0.5 * exp(-r * r / (2 * 1.3 * 1.3)) + 0.12 * exp(-r * r / (2 * 5 * 5));
          Pr = Pr * (1 - hw) + hr * hw + hr * hubI; Pg = Pg * (1 - hw) + hgc * hw + hgc * hubI; Pb = Pb * (1 - hw) + hbc * hw + hbc * hubI;
          Gr *= 1 - hw; Gg *= 1 - hw; Gb *= 1 - hw;
        }
        const o = ((R * 64 + ly) * 64 + x) * 3;
        Pr = (Pr + sb[o]) * ga; Pg = (Pg + sb[o + 1]) * ga; Pb = (Pb + sb[o + 2]) * ga;
      }
      let rr = p00 * Pr + p01 * Pg + p02 * Pb + g00 * Gr + g01 * Gg + g02 * Gb;
      let gg = p10 * Pr + p00 * Pg + p12 * Pb + g10 * Gr + g00 * Gg + g12 * Gb;
      let bb = p20 * Pr + p21 * Pg + p00 * Pb + g20 * Gr + g21 * Gg + g00 * Gb;
      rr = rr < 0 ? 0 : rr > 1 ? 1 : rr; gg = gg < 0 ? 0 : gg > 1 ? 1 : gg; bb = bb < 0 ? 0 : bb > 1 ? 1 : bb;
      display.setPixel(x, y, (rr * 255) | 0, (gg * 255) | 0, (bb * 255) | 0);
    }
  }
}
