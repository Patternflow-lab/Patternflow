// ===== Patternflow pattern =====
// Title:   Terminal Buzz
// Family:  echolocation
// Idea:    A bat's sonogram scrolls left with frequency running up the whole panel and shows one hunt after another in real call timing: long search calls, calls that shorten and quicken while the echo of an insect slides in toward them, a buzz where call and echo merge, a pause for the catch and a new search, with a bright falling sweep for each call, fainter harmonics above it, a rose ghost for the insect's echo and violet ghosts for the vegetation behind.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the search, approach and terminal phases of a bat's chase of a flying insect (Griffin, Webster and Michael, 1960; the first detection of a bat's ultrasonic cries by Pierce and Griffin, 1938), Doppler-shift compensation in horseshoe bats (Schnitzler, 1968), the sound spectrogram with time across and frequency up (Koenig, Dunn and Lacy, 1946), all from memory, pattern round 303
// Round:   305
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.5..3.5, Call=0..1, Clutter=-1..1
//
// Knob 1: Hue. Adds to the hue of every colour, 1 is one full turn. At the opening value 0 the calls are pale aqua with a white core, the harmonics azure, the insect's echo rose, the vegetation echoes violet, the ground indigo and the two bands of haze teal-blue and violet. At 0.25 the calls are violet and the echo gold, at 0.5 the calls are peach and the echo green. The ground and the haze turn only 0.07 to 0.09 of a turn either way, so they never go warm. Three things ride on top: a slow wander of the whole palette of up to 0.12 of a turn, a random shift of up to 0.09 for each call, and the same for each echo.
// Knob 2: Pace. 0.5 to 3.5, opening at 2. How many times slower than the bat the panel runs: 64 divided by the knob, so 128 times at 0.5, 32 at the opening value and 18 at 3.5. In the search phase the pen moves 0.38 to 0.6 columns for each real millisecond, drawn for each hunt, which is 3 to 5 columns a second at 0.5, 12 to 19 at the opening value and 21 to 33 at 3.5. Toward the buzz the pen speeds up to 1.3 to 2.3 columns a millisecond, also drawn for each hunt, so the calls stay apart, and a slow wobble of 20 percent rides on it. A hunt, from one lock to the next, takes 27 s on average at the opening value (12 to 59 s), four times that at 0.5 and 15 s at 3.5.
// Knob 3: Call. 0 to 1, opening at 0. From the steep broadband FM call of many bats to the constant-frequency call of a horseshoe bat. At 0 a search call falls from 92 to 58 kHz in 5 to 10 ms, an approach call from 108 to 34 kHz once the insect is nearer than 1 m, a buzz call from 62 to 24 kHz in under a millisecond. Those figures are multiplied by a pitch of 0.58 to 1.16 and a bandwidth of 0.4 to 1.35 that wander with the hunt, and each call then moves by up to 22 percent in pitch on its own. At 1 the call holds a constant frequency (52 to 94 kHz) for 62 percent of its length and then falls through a short FM tail of 16 percent of the frequency in search, 38 in approach and 50 in the buzz. It is also 3 times longer in search, so the plateau is a bar of 4 to 11 LEDs, and the bat lowers its calls by the Doppler shift of its own flight, so that the echo of the background comes back on the plateau frequency. In between the two blend, with a plateau share of 0.62 times the knob, and the calls turn 0.07 of a turn toward blue as the knob goes up.
// Knob 4: Clutter. -1 to 1, opening at 0.06. How loud the vegetation echoes are. Twenty-two leaves and branches stand 0.5 to 9.5 m ahead of the bat and come toward it at the bat's own speed, each throwing back a faint copy of every call after its own 2R/c. At -1 there are none. At the opening value the nearer ones show as a violet smear 1 to 8 LEDs behind each call, and toward 1 they run together into a solid violet block behind it that hides the insect's rose ghost. The gain is 2.4 ((k + 1) / 2) ^ 1.6 and the echoes are 18 dB louder per unit of the knob. Four other insects, far off, answer every call with a faint rose echo whatever the knob says.
//
// Exact: the timing. Every call is placed in real milliseconds. The insect closes on the bat at a speed drawn between 3.6 and 7.4 m/s that falls to 0.55 of that in the last 0.7 m, and a call sent from range R comes back after 2R / (c + v) with c = 343 m/s: about 17.5 ms from 3 m, 5.8 ms from 1 m, 0.58 ms from 10 cm. The echo is raised by the Doppler factor (c + v) / (c - v), 4 percent at 7 m/s, and shortened by the same factor. Its power falls as 1 / R^4, which is 40 log10 R in decibels, and the bat turns its own calls down by 20 log10 (3 / R) down to 18.5 dB so that the echo gains on the call as the range shrinks. A call lasts 4 R^0.55 ms (times 1 + 1.2 k with the Call knob at k and a random 0.78 to 1.3, and the search call times 1 + 2 k), never more than 0.8 of the echo delay (so call and echo do not overlap) and never less than 0.5 ms, which is why they must overlap in the last 10 cm. The next call goes out when the echo has been back for a lag of 30 (R / 3)^0.75 ms, give or take 35 percent, but no sooner than a floor of 4.8 to 7 ms: about 47 ms apart at 3 m, 19 ms at 1 m, then the buzz at 140 to 210 calls a second. Before the lock the search calls come every 68 to 125 ms, scaled by the square root of 4 m/s over the bat's speed. After a catch the next insect is sometimes already in range, and some hunts end in a miss: the insect turns away at 0.3 to 1.1 m and the calls slow down again as the range opens. A call is a hyperbolic sweep, the period 1 / f changing as a power of the time between 0.85 and 1.2, with a second and a third harmonic that are drawn only where they fall under 125 kHz. Dressing: the time axis. The pen runs 2 to 6 times faster as the hunt closes (a smoothed function of the range), so a buzz of 150 ms is about 5 s long at the opening Pace and its calls stay apart. Also dressing: the playback slowing of 64 / Pace, the frequencies of each hunt and the random pitch, level, harmonics and colour of each call (they belong to no single species), the brightness law (42 dB window, echoes capped at 0.7), the strengths of the twenty-two reflectors and the four far insects, the turning down of echoes and harmonics when many calls are on the panel, and everything in the ground: the indigo gradient, the two wavy bands of haze, and the slow wander of colour and level.

const W = 64, H = 128, NP = W * H;
const { floor, ceil, min, max, abs, exp, log, pow, sqrt, sin, random } = Math;
const LN10 = Math.LN10;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * random();
const gauss = () => (random() + random() + random() + random() - 2) * 1.7320508;
const log10 = (v) => log(v) / LN10;
const TAU = 6.2831853;

const CS = 343; // speed of sound, m/s
const FLO = 20, FHI = 125; // kHz at the bottom row and the top row
const YK = (H - 1) / (FHI - FLO);
const yOf = (f) => 0.5 + (FHI - f) * YK;
// The pen speed is in columns per real millisecond. In the search phase it is a figure drawn for each hunt between 0.3 and 0.44; in the buzz it climbs to one between 1.25 and 2.0
const US0 = 0.36;
const HMS = 0.25; // real milliseconds per simulation step
const NVEG = 22;
const NINS = 4; // other insects, far off, that give the bat a faint echo or two
const SLOW = 64; // screen seconds per real second is SLOW / Pace

// A Gaussian of sigma 0.95 LED (a line 2.2 LEDs wide at half height) tabulated on the squared distance
const GT_S = 20;
const GT = new Float32Array(130);
for (let i = 0; i < GT.length; i++) GT[i] = exp(-(i / GT_S) / (2 * 0.95 * 0.95));

function splat(L, x, y, a, Hl, hv) {
  if (x < -2.5 || x > W + 2.5 || y < -2.5 || y > H + 2.5) return;
  const px = floor(x), py = floor(y);
  for (let j = py - 2; j <= py + 2; j++) {
    if (j < 0 || j >= H) continue;
    const dy = j + 0.5 - y, dy2 = dy * dy;
    for (let i = px - 2; i <= px + 2; i++) {
      if (i < 0 || i >= W) continue;
      const dx = i + 0.5 - x, d2 = dx * dx + dy2;
      if (d2 >= 6.4) continue;
      const v = a * GT[(d2 * GT_S) | 0], k = j * W + i;
      if (v > L[k]) {
        L[k] = v;
        Hl[k] = hv;
      }
    }
  }
}

// the loudness along a call: a quick rise, level, a fall over the last third
const env = (rho) => sm(0, 0.1, rho) * (1 - 0.8 * sm(0.62, 1, rho));

// One call, or one echo of it, as a line: a constant-frequency stretch of share q, then a sweep from fs down to fe in which the period 1/f changes along a power p of the time
function stroke(L, x0, u, D, fs, fe, q, p, amp, Hl, hv) {
  if (amp < 0.012) return;
  const wd = u * D, xe = x0 + wd;
  if (xe < -3 || x0 > W + 3 || fe > FHI + 4) return;
  if (fs < fe + 0.5) fe = fs - 0.5;
  const ys = yOf(fs);
  if (q > 0.02) {
    const np = max(2, ceil((q * wd) / 0.6));
    for (let i = 0; i <= np; i++) {
      const rho = (q * i) / np;
      splat(L, x0 + wd * rho, ys, amp * env(rho), Hl, hv);
    }
  }
  const xp = x0 + q * wd, sw = (1 - q) * wd, ye = yOf(fe);
  const ifs = 1 / fs, ife = 1 / fe, dif = ife - ifs;
  const n = min(360, ceil((1.25 * (abs(ye - ys) + sw)) / 0.65) + 2);
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    const ff = fs + (fe - fs) * a;
    const rf = pow(max(0, (1 / ff - ifs) / dif), 1 / p);
    const r = 0.5 * (a + rf);
    const f = 1 / (ifs + dif * pow(r, p));
    splat(L, xp + sw * r, yOf(f), amp * env(q + (1 - q) * r), Hl, hv);
  }
}

// Slow wander: smooth random curves of the screen time, not sines, so that no moment comes back. Each channel draws a new random value every WT seconds and runs a smooth path between them, with a second octave on top. It stays between -1 and 1. The calls of a hunt are drawn from these as well as from the hunt's own dice, so two hunts, and two moments of one search, are never alike.
const WT = [41, 53, 47, 37, 59, 67, 43, 55, 49, 61, 51, 35, 47]; // seconds between draws: pitch, bandwidth, second harmonic, call level, plateau, palette, third harmonic, strength and width of both bands of haze, height of both
const hash = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
function wv(S, i, ts) {
  let v = 0;
  for (let o = 0; o < 2; o++) {
    const u = ts / (WT[i] / (o ? 2.3 : 1)) + 1000, k = floor(u), f = u - k, ff = f * f * (3 - 2 * f), key = i * 2 + o + S.seed * 31;
    v += (o ? 0.35 : 0.65) * (2 * mix(hash(k, key), hash(k + 1, key), ff) - 1);
  }
  return v;
}

// ---- the hunt ----
function newHunt(S, soon) {
  const h = S.h;
  h.v0 = rnd(3.6, 7.4); // the closing speed of the insect on the bat, m/s
  h.vb = cl(h.v0 * rnd(0.82, 1.15), 2.0, 8.0); // the bat's own speed past the vegetation
  h.Rd = rnd(2.2, 4.0); // the range at which the echo is strong enough to lock on
  // how long the bat searches before this insect comes in range, in real ms: a second insect right behind the first (soon) leaves almost none
  h.Rp = h.Rd + h.v0 * (soon ? rnd(15, 100) : 70 + 520 * random() * random()) * 1e-3;
  h.dir = 1;
  h.vp = h.v0;
  h.abortR = random() < 0.2 ? rnd(0.3, 1.1) : 0;
  h.aborted = false;
  h.fcf = rnd(60, 86);
  h.dm = rnd(-0.1, 0.1);
  h.dbw = rnd(-0.1, 0.1);
  h.pw = rnd(0.85, 1.2);
  h.Ps = rnd(68, 125);
  h.Ds = rnd(5, 10);
  h.pfl = rnd(4.8, 7.0);
  h.us = rnd(0.38, 0.6);
  h.ub = rnd(1.3, 2.3);
  h.bz = rnd(0.75, 1.3); // how far down the buzz sits
  h.sp = rnd(-12, -2); // the insect's echo strength, dB
  h.cl = rnd(-5, 5); // the vegetation's, dB
  S.lock = false;
}

function spawnIns(S, v, first) {
  v.R = first ? rnd(2.5, 9) : rnd(6, 10);
  v.v = rnd(-1.5, 4.5);
  v.sg = rnd(-6, 2);
}

function spawnVeg(S, v, first) {
  v.R0 = first ? rnd(0.7, 9) : rnd(4.5, 9.5);
  v.tr = S.trav;
  v.sig = rnd(-15, -7);
}

export function setup(params) {
  const S = {
    t: 0, ts: 0, X: 0, u: US0, phi: 0, k: [0, 2, 0, 0.06], init: false, lock: false, next: 5, trav: 0, vv: 4,
    h: {}, ev: [], pend: [], seed: floor(random() * 1e5),
    vegs: [], ins: [], Lc: new Float32Array(NP), Lh: new Float32Array(NP), Le: new Float32Array(NP), Lk: new Float32Array(NP),
    Gc: new Float32Array(NP), Ge: new Float32Array(NP), T: new Float32Array(NP),
    Hc: new Float32Array(NP), Hh: new Float32Array(NP), He: new Float32Array(NP), Hk: new Float32Array(NP),
  };
  newHunt(S, false);
  for (let i = 0; i < NINS; i++) {
    const v = { R: 0, v: 0, sg: 0 };
    spawnIns(S, v, true);
    S.ins.push(v);
  }
  for (let i = 0; i < NVEG; i++) {
    const v = { R0: 0, tr: 0, sig: 0 };
    spawnVeg(S, v, true);
    S.vegs.push(v);
  }
  params.s = S;
}

function emit(S, tc, t1, kap) {
  const h = S.h, u = S.u;
  let locked = S.lock;
  if (!locked && h.dir > 0 && h.Rp < h.Rd) {
    locked = true;
    S.lock = true;
  }
  const R = locked ? h.Rp : 99;
  const vp = h.vp;
  const slDb = locked ? -cl(20 * log10(3 / max(R, 0.01)), 0, 18.5) : 0;
  const dlp = (2 * h.Rp) / (CS + vp) * 1000; // the delay of the insect's echo, ms
  const ts = S.ts;
  const msp = exp(cl(-0.2 + 0.75 * wv(S, 0, ts) + h.dm, -0.55, 0.15)); // the pitch of the whole call, 0.61 to 1.1 of the middle
  const bwp = cl(0.9 + 0.7 * wv(S, 1, ts) + h.dbw + rnd(-0.25, 0.25), 0.4, 1.35); // the share of the sweep that is used
  const h2 = cl(0.75 + 0.3 * wv(S, 2, ts), 0.35, 0.98), h3 = cl(0.3 + 0.3 * wv(S, 6, ts), 0.08, 0.5);
  const lv = 0.9 + 0.1 * wv(S, 3, ts);
  const fcf = cl(h.fcf + 20 * wv(S, 4, ts), 52, 94);
  let D;
  if (locked) {
    D = 4 * pow(R, 0.55) * (1 + 1.2 * kap);
    D = min(D, h.Ds * (1 + 2 * kap), 0.8 * dlp);
    D = max(D * rnd(0.78, 1.3), 0.5);
  } else D = h.Ds * (1 + 2 * kap) * rnd(0.93, 1.07);
  // frequencies in kHz: the hyperbolic sweep of an FM bat and the constant-frequency call of a horseshoe bat
  const w1 = 1 - sm(1.0, 3.2, R), w2 = 1 - sm(0.2, 0.9, R);
  const pj = exp(rnd(-0.22, 0.22)); // no two calls of a train sit at quite the same pitch
  const jit = () => pj * (1 + rnd(-0.02, 0.02));
  const fsFM = mix(mix(92, 108, w1), 62 * h.bz, w2) * msp * jit();
  const feFM = max(21, fsFM - (fsFM - mix(mix(58, 34, w1), 24 * h.bz, w2) * msp) * bwp * jit());
  const fsCF = fcf * mix(1, 0.8, w2) * jit();
  const feCF = fcf * mix(mix(0.84, 0.62, w1), 0.5, w2) * jit();
  const vb = S.vv;
  const cp = { fsFM, feFM, fsCF, feCF, p: h.pw * rnd(0.95, 1.05), dopB: (CS + vb) / (CS - vb), h2: cl(h2 * (1 + 0.4 * gauss()), 0.15, 1), h3: cl(h3 * (1 + 0.4 * gauss()), 0.05, 0.6), hd: rnd(-0.09, 0.09), he: rnd(-0.09, 0.09) };
  const x0 = S.X + u * (tc - t1);
  const bCall = cl((slDb + 42) / 42, 0, 1) * lv * rnd(0.8, 1.05);
  S.ev.push({ k: 0, x0, u, D, cp, b: bCall, db: 0, dop: 1 });
  // the echo of the insect
  if (h.Rp < 14 && h.Rp > 0.02) {
    const db = slDb - 40 * log10(h.Rp) + h.sp + 5 * gauss();
    const be = 0.7 * pow(cl((db + 42) / 42, 0, 1), 1.2);
    if (be > 0.015) {
      const dop = (CS + vp) / (CS - vp);
      pushPend(S, { k: 1, ts: tc + dlp, u, D: D / dop, cp, b: be, db, dop });
    }
  }
  // the echoes of the other insects
  for (let j = 0; j < NINS; j++) {
    const v = S.ins[j];
    const db = slDb - 40 * log10(v.R) + v.sg + 4 * gauss();
    const be = 0.6 * pow(cl((db + 42) / 42, 0, 1), 1.2);
    if (be < 0.03) continue;
    const dop = (CS + v.v) / (CS - v.v);
    pushPend(S, { k: 1, ts: tc + ((2 * v.R) / (CS + v.v)) * 1000, u, D: D / dop, cp, b: be, db, dop });
  }
  // the echoes of the vegetation
  const vegDop = (CS + vb) / (CS - vb);
  for (let j = 0; j < NVEG; j++) {
    const v = S.vegs[j];
    let Rj = v.R0 - (S.trav - v.tr);
    if (Rj < 0.5) {
      spawnVeg(S, v, false);
      Rj = v.R0;
    }
    const db = slDb - 40 * log10(Rj) + v.sig + h.cl + 1.5 * gauss();
    if (db + 10 + 42 < 1) continue;
    const dl = (2 * Rj) / (CS + vb) * 1000;
    pushPend(S, { k: 2, ts: tc + dl, u, D: D / vegDop, cp, b: 0, db, dop: vegDop });
  }
  // the next call
  if (locked) {
    if (h.dir > 0 && h.Rp < 0.065) {
      newHunt(S, random() < 0.55);
      S.next = tc + rnd(28, 62);
    } else if (h.dir < 0 && h.Rp > h.Rd * 1.1) {
      newHunt(S, false);
      S.next = tc + h.Ps;
    } else {
      const lag = 30 * pow(min(R, 3.3) / 3, 0.75);
      S.next = tc + max(h.pfl * rnd(0.88, 1.12), dlp + lag * rnd(0.65, 1.35));
    }
  } else S.next = tc + h.Ps * cl(sqrt(4 / h.vb), 0.8, 1.15) * rnd(0.8, 1.2);
}

function pushPend(S, e) {
  const a = S.pend;
  let i = a.length;
  a.push(e);
  while (i > 0 && a[i - 1].ts < e.ts) {
    a[i] = a[i - 1];
    i--;
  }
  a[i] = e;
}

function step(S, hh, t1, kap) {
  const h = S.h;
  // the insect and the bat
  let vp = h.dir * h.v0 * (0.55 + 0.45 * sm(0.05, 0.7, h.Rp));
  h.Rp -= vp * hh * 1e-3;
  h.vp = vp;
  if (!h.aborted && h.abortR > 0 && h.Rp < h.abortR) {
    h.aborted = true;
    h.dir = -rnd(0.9, 1.7);
  }
  for (let j = 0; j < NINS; j++) {
    const v = S.ins[j];
    v.R -= v.v * hh * 1e-3;
    if (v.R < 1.5 || v.R > 11) spawnIns(S, v, false);
  }
  const g = S.lock ? 0.6 + 0.4 * sm(0.05, 0.8, h.Rp) : 1;
  S.vv = h.vb * g;
  S.trav += S.vv * hh * 1e-3;
  // the pen speed follows how close the hunt is
  const pt = S.lock ? 1 - sm(0.3, 2.4, h.Rp) : 0;
  S.phi += (pt - S.phi) * (1 - exp(-hh / (pt > S.phi ? 40 : 25)));
  S.u += (h.us * pow(h.ub / h.us, S.phi) * (1 + 0.2 * wv(S, 4, S.ts + 29)) - S.u) * (1 - exp(-hh / 12));
  S.X += S.u * hh;
  while (S.next <= t1) emit(S, S.next, t1, kap);
  const pe = S.pend;
  while (pe.length && pe[pe.length - 1].ts <= t1) {
    const e = pe.pop();
    e.x0 = S.X - S.u * (t1 - e.ts);
    e.u = S.u;
    S.ev.push(e);
  }
}

function advance(S, dtms, kap) {
  const n = ceil(dtms / HMS), hh = dtms / n;
  for (let i = 0; i < n; i++) {
    const t1 = S.t + hh;
    step(S, hh, t1, kap);
    S.t = t1;
  }
  const lim = S.X - 64 - 12, ev = S.ev;
  let m = 0;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    if (e.x0 + e.u * e.D > lim) ev[m++] = e;
  }
  ev.length = m;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  const pace = cl(kn[1], 0.5, 3.5), kap = cl(kn[2], 0, 1);
  const msPerS = (1000 * pace) / SLOW;
  if (!S.init) {
    S.init = true;
    S.ts = -8;
    for (let i = 0; i < 240; i++) {
      S.ts += 1 / 30;
      advance(S, msPerS / 30, kap);
    }
  }
  S.ts += d;
  advance(S, d * msPerS, kap);
}

// ---- the picture ----
function hsv(h, s, v, o) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  const m = i % 6;
  o[0] = m === 0 || m === 5 ? v : m === 1 ? q : m === 2 || m === 3 ? p : t;
  o[1] = m === 0 ? t : m === 1 || m === 2 ? v : m === 3 ? q : p;
  o[2] = m === 0 || m === 1 ? p : m === 2 ? t : m === 3 || m === 4 ? v : q;
}
function tint(h, s, v, o) {
  h -= floor(h);
  const warm = h > 0.88 ? sm(0.88, 0.96, h) : h < 0.26 ? 1 - sm(0.16, 0.26, h) : 0;
  hsv(h, s * (1 - 0.5 * warm), min(1, v * (1 + 0.25 * warm)), o);
}

function blur(src, dst, tmp) {
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (let x = 0; x < W; x++) {
      const a = src[r + (x > 1 ? x - 2 : 0)], b = src[r + (x > 0 ? x - 1 : 0)], c = src[r + x], d = src[r + (x < W - 1 ? x + 1 : x)], e = src[r + (x < W - 2 ? x + 2 : W - 1)];
      tmp[r + x] = 0.1 * a + 0.2 * b + 0.4 * c + 0.2 * d + 0.1 * e;
    }
  }
  for (let y = 0; y < H; y++) {
    const r = y * W, ra = (y > 1 ? y - 2 : 0) * W, rb = (y > 0 ? y - 1 : 0) * W, rd = (y < H - 1 ? y + 1 : y) * W, re = (y < H - 2 ? y + 2 : H - 1) * W;
    for (let x = 0; x < W; x++) dst[r + x] = 0.1 * tmp[ra + x] + 0.2 * tmp[rb + x] + 0.4 * tmp[r + x] + 0.2 * tmp[rd + x] + 0.1 * tmp[re + x];
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const kn = S.k, ts = S.ts, hue0 = cl(kn[0], 0, 1), kap = cl(kn[2], 0, 1), k4 = cl(kn[3], -1, 1);
  const hue = hue0 + 0.12 * wv(S, 5, ts); // the palette drifts by up to 0.2 of a turn between one hunt and the next
  const lw0 = 0.93 + 0.07 * wv(S, 3, ts + 31);
  const g4 = 2.4 * pow((k4 + 1) / 2, 1.6), off = 18 * k4;
  const { Lc, Lh, Le, Lk, Gc, Ge, T, Hc, Hh, He, Hk } = S;
  Lc.fill(0);
  Lh.fill(0);
  Le.fill(0);
  Lk.fill(0);
  const X = S.X, q = 0.62 * kap, comp = kap * kap;
  const ev = S.ev;
  let nc = 0;
  for (let i = 0; i < ev.length; i++) if (ev[i].k === 0 && ev[i].x0 - X + 64 > -4) nc++;
  const lw = lw0 / (1 + 0.2 * max(0, nc - 1)), lc = lw0 / (1 + 0.04 * max(0, nc - 2)); // a train of many calls turns its echoes and harmonics down more than its calls
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i], cp = e.cp;
    const x0 = e.x0 - X + 64;
    if (x0 > W + 3 || x0 + e.u * e.D < -3) continue;
    const m = pow(cp.dopB, -comp) * e.dop;
    const fs = mix(cp.fsFM, cp.fsCF, kap) * m, fe = mix(cp.feFM, cp.feCF, kap) * m;
    if (e.k === 0) {
      stroke(Lc, x0, e.u, e.D, fs, fe, q, cp.p, e.b, Hc, cp.hd);
      stroke(Lh, x0, e.u, e.D, fs * 2, fe * 2, q, cp.p, e.b * cp.h2, Hh, cp.hd);
      stroke(Lh, x0, e.u, e.D, fs * 3, fe * 3, q, cp.p, e.b * cp.h3, Hh, cp.hd);
    } else if (e.k === 1) {
      stroke(Le, x0, e.u, e.D, fs, fe, q, cp.p, e.b, He, cp.he);
      stroke(Le, x0, e.u, e.D, fs * 2, fe * 2, q, cp.p, e.b * cp.h2 * 0.55, He, cp.he);
    } else {
      const b = g4 * cl((e.db + off + 42) / 42, 0, 1);
      stroke(Lk, x0, e.u, e.D, fs, fe, q, cp.p, b, Hk, 0);
      if (b > 0.15) stroke(Lk, x0, e.u, e.D, fs * 2, fe * 2, q, cp.p, b * 0.4, Hk, 0);
    }
  }
  blur(Lc, Gc, T);
  blur(Le, Ge, T);
  const cc = [0, 0, 0], ch = [0, 0, 0], ce = [0, 0, 0], ck = [0, 0, 0], cg = [0, 0, 0], c1 = [0, 0, 0], c2 = [0, 0, 0], tc = [0, 0, 0], th = [0, 0, 0], te = [0, 0, 0];
  tint(0.49 + hue + 0.07 * kap, 0.5, 1, cc);
  tint(0.6 + hue + 0.05 * kap, 0.8, 0.95, ch);
  tint(0.82 + hue, 0.7, 1, ce);
  tint(0.72 + hue, 0.7, 0.95, ck);
  hsv(0.66 + 0.07 * sin(TAU * hue0) + 0.04 * wv(S, 5, ts + 40), 0.85, 1, cg);
  hsv(0.54 + 0.09 * sin(TAU * hue0), 0.75, 1, c1);
  hsv(0.74 + 0.08 * sin(TAU * hue0), 0.8, 1, c2);
  // the ground: a smooth indigo that brightens toward the low frequencies, and two broad bands of haze, one teal-blue and one violet. Each band slides up and down the frequency axis on its own clock and its middle bends along the time axis as it scrolls, so no two moments of the ground are alike.
  const gw = 1 + 0.2 * wv(S, 4, ts + 17) + 0.12 * wv(S, 1, ts + 5);
  const HZ = [[0.9, c1, 109, 61, 43, 11], [2.4, c2, 137, 73, 37, 12]];
  const bm = S.bm || (S.bm = new Float32Array(2 * W)), bc = S.bc || (S.bc = new Float32Array(2 * W)), ba = S.ba || (S.ba = new Float32Array(2)), bw = S.bw || (S.bw = new Float32Array(2));
  for (let k = 0; k < 2; k++) {
    const [ph, , la, lb, lc, ch0] = HZ[k], yc = 64 + 62 * wv(S, ch0, ts);
    ba[k] = 0.05 + 0.11 * (0.5 + 0.5 * wv(S, 7 + k, ts));
    bw[k] = 19 + 15 * (0.5 + 0.5 * wv(S, 9 + k, ts));
    for (let x = 0; x < W; x++) {
      const xa = X - 64 + x + 0.5;
      bm[k * W + x] = 0.55 + 0.45 * sin((TAU * xa) / (lc * 1.9) + ph * 7) * sin((TAU * xa) / (la * 0.7) + ph);
      bc[k * W + x] = yc + 15 * sin((TAU * xa) / la + ph * 3) + 9 * sin((TAU * xa) / lb + ph) + 7 * sin((TAU * xa) / lc + ph * 5);
    }
  }
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5, gi = (0.075 + 0.07 * pow(yy / H, 1.5)) * gw;
    const g0 = cg[0] * gi, g1 = cg[1] * gi, g2 = cg[2] * gi;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const d0 = (yy - bc[x]) / bw[0], d1 = (yy - bc[W + x]) / bw[1];
      const a0 = ba[0] * bm[x] * exp(-0.5 * d0 * d0), a1 = ba[1] * bm[W + x] * exp(-0.5 * d1 * d1);
      const c = Lc[p], gc = Gc[p], hh = Lh[p], e = Le[p], ge = Ge[p], k = Lk[p];
      const vc = (c + 0.22 * gc) * lc, ve = (e + 0.22 * ge) * lw, w = c * c * 0.6 * lc;
      let pc = cc, ph2 = ch, pe = ce;
      if (c > 0.004) {
        tint(0.49 + hue + 0.07 * kap + Hc[p], 0.5, 1, tc);
        pc = tc;
      }
      if (hh > 0.004) {
        tint(0.6 + hue + 0.05 * kap + Hh[p], 0.8, 0.95, th);
        ph2 = th;
      }
      if (e > 0.004) {
        tint(0.82 + hue + He[p], 0.7, 1, te);
        pe = te;
      }
      let r = g0 + a0 * c1[0] + a1 * c2[0] + pc[0] * vc + ph2[0] * hh * lw + pe[0] * ve + ck[0] * k * 0.9 * lw + w;
      let g = g1 + a0 * c1[1] + a1 * c2[1] + pc[1] * vc + ph2[1] * hh * lw + pe[1] * ve + ck[1] * k * 0.9 * lw + w;
      let b = g2 + a0 * c1[2] + a1 * c2[2] + pc[2] * vc + ph2[2] * hh * lw + pe[2] * ve + ck[2] * k * 0.9 * lw + w;
      r = 1 - exp(-2 * r);
      g = 1 - exp(-2 * g);
      b = 1 - exp(-2 * b);
      display.setPixel(x, y, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0);
    }
  }
}
