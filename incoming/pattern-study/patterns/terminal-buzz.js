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
// Knob 1: Hue. Adds to the hue of every colour, 1 is one full turn. At the opening value 0 the calls are pale aqua with a white core, the harmonics azure, the insect's echo rose, the vegetation echoes violet and the ground indigo. At 0.25 the calls are violet and the echo gold, at 0.5 the calls are peach and the echo green. The ground swings only 0.09 of a turn either way, so it never goes warm. A slow wander of up to 0.075 of a turn rides on top (periods 131.3, 59.9 and 43.7 s).
// Knob 2: Pace. 0.5 to 3.5, opening at 2. How many times slower than the bat the panel runs: 64 divided by the knob, so 128 times at 0.5, 32 at the opening value and 18 at 3.5. In the search phase the pen moves 0.3 to 0.44 columns for each real millisecond, drawn for each hunt, which is 2 to 3 columns a second at 0.5, 9 to 14 at the opening value and 16 to 24 at 3.5. Toward the buzz the pen speeds up to 1.25 to 2.0 columns a millisecond, also drawn for each hunt, so the calls stay apart. A whole hunt takes about 36 s at the opening value, 140 s at 0.5 and 20 s at 3.5.
// Knob 3: Call. 0 to 1, opening at 0. From the steep broadband FM call of many bats to the constant-frequency call of a horseshoe bat. At 0 a search call falls from 86 to 56 kHz in 6.5 to 9.5 ms, an approach call from 108 to 32 kHz once the insect is nearer than 1 m, a buzz call from 62 to 24 kHz in under a millisecond, all times a figure for the hunt between 0.61 and 1.08. At 1 the call holds a constant frequency (54 to 92 kHz) for 62 percent of its length and then falls through a short FM tail of 16 percent of the frequency in search, 38 in approach and 50 in the buzz. It is also 2.4 times longer in search, so the plateau is a bar of 4 to 5 LEDs, and the bat lowers its calls by the Doppler shift of its own flight, so that the echo of the background comes back on the plateau frequency. In between the two blend, with a plateau share of 0.62 times the knob.
// Knob 4: Clutter. -1 to 1, opening at 0.06. How loud the vegetation echoes are. Twenty-two leaves and branches stand 0.5 to 9.5 m ahead of the bat and come toward it at the bat's own speed, each throwing back a faint copy of every call after its own 2R/c. At -1 there are none and only the insect answers each call. At the opening value the nearer ones show as a violet smear 1 to 6 LEDs behind each call, and toward 1 they run together into a solid violet block behind it that hides the insect's rose ghost. The gain is 1.15 ((k + 1) / 2) ^ 0.9, capped at 1, and the echoes are 14 dB louder per unit of the knob.
//
// Exact: the timing. Every call is placed in real milliseconds. The insect closes on the bat at a speed drawn between 3.6 and 7.4 m/s that falls to 0.55 of that in the last 0.7 m, and a call sent from range R comes back after 2R / (c + v) with c = 343 m/s: about 17.5 ms from 3 m, 5.8 ms from 1 m, 0.58 ms from 10 cm. The echo is raised by the Doppler factor (c + v) / (c - v), 4 percent at 7 m/s, and shortened by the same factor. Its power falls as 1 / R^4, which is 40 log10 R in decibels, and the bat turns its own calls down by 20 log10 (3 / R) down to 18.5 dB so that the echo gains on the call as the range shrinks. A call lasts 3.2 R^0.55 ms (times 1 + 1.2 k with the Call knob at k), never more than 0.8 of the echo delay (so call and echo do not overlap) and never less than 0.5 ms, which is why they must overlap in the last 10 cm. The next call goes out when the echo has been back for a lag of 30 (R / 3)^0.75 ms, but no sooner than a floor of 4.8 to 7 ms: 47 ms apart at 3 m, 19 ms at 1 m, then the buzz at 140 to 210 calls a second. Before the lock the search calls come every 82 to 118 ms, scaled by the square root of 4 m/s over the bat's speed. Some hunts end in a miss: the insect turns away at 0.3 to 1.1 m and the calls slow down again as the range opens. A call is a hyperbolic sweep, the period 1 / f changing as a power of the time between 0.85 and 1.2, with a second and a third harmonic that are drawn only where they fall under 125 kHz. Dressing: the time axis. The pen runs 3 to 7 times faster as the hunt closes (a smoothed function of the range), so a buzz of 150 ms is about 5 s long at the opening Pace and its calls stay apart. Also dressing: the playback slowing of 64 / Pace, the frequencies of each hunt (they belong to no single species), the brightness law (42 dB window, echoes capped at 0.7, a little random flutter of the insect's echo and of each call), the twenty-two reflectors and their strengths, and everything in the ground: the noise, three bands of haze, the ribbons of insect noise, the colours and the slow wander of colour and level.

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
const hash = (a, b, c) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul((c | 0) + 0x165667b1, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

const CS = 343; // speed of sound, m/s
const FLO = 20, FHI = 125; // kHz at the bottom row and the top row
const YK = (H - 1) / (FHI - FLO);
const yOf = (f) => 0.5 + (FHI - f) * YK;
// The pen speed is in columns per real millisecond. In the search phase it is a figure drawn for each hunt between 0.3 and 0.44; in the buzz it climbs to one between 1.25 and 2.0
const US0 = 0.36;
const HMS = 0.25; // real milliseconds per simulation step
const NVEG = 22;
const SLOW = 64; // screen seconds per real second is SLOW / Pace

// A Gaussian of sigma 0.85 LED (a line two LEDs wide at half height) tabulated on the squared distance
const GT_S = 20;
const GT = new Float32Array(130);
for (let i = 0; i < GT.length; i++) GT[i] = exp(-(i / GT_S) / (2 * 0.85 * 0.85));

function splat(L, x, y, a) {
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
      if (v > L[k]) L[k] = v;
    }
  }
}

// the loudness along a call: a quick rise, level, a fall over the last third
const env = (rho) => sm(0, 0.1, rho) * (1 - 0.8 * sm(0.62, 1, rho));

// One call, or one echo of it, as a line: a constant-frequency stretch of share q, then a sweep from fs down to fe in which the period 1/f changes along a power p of the time
function stroke(L, x0, u, D, fs, fe, q, p, amp) {
  if (amp < 0.012) return;
  const wd = u * D, xe = x0 + wd;
  if (xe < -3 || x0 > W + 3 || fe > FHI + 4) return;
  if (fs < fe + 0.5) fe = fs - 0.5;
  const ys = yOf(fs);
  if (q > 0.02) {
    const np = max(2, ceil((q * wd) / 0.6));
    for (let i = 0; i <= np; i++) {
      const rho = (q * i) / np;
      splat(L, x0 + wd * rho, ys, amp * env(rho));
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
    splat(L, xp + sw * r, yOf(f), amp * env(q + (1 - q) * r));
  }
}

// ---- the hunt ----
function newHunt(S, soon) {
  const h = S.h;
  h.v0 = rnd(3.6, 7.4); // the closing speed of the insect on the bat, m/s
  h.vb = cl(h.v0 * rnd(0.82, 1.15), 2.0, 8.0); // the bat's own speed past the vegetation
  h.Rd = rnd(2.2, 4.0); // the range at which the echo is strong enough to lock on
  h.Rp = h.Rd + (h.v0 * (soon ? rnd(120, 260) : rnd(200, 560))) * 1e-3;
  h.dir = 1;
  h.vp = h.v0;
  h.abortR = random() < 0.2 ? rnd(0.3, 1.1) : 0;
  h.aborted = false;
  h.fcf = rnd(54, 92);
  h.msp = exp(rnd(-0.5, 0.08));
  h.bwp = rnd(0.75, 1.25);
  h.pw = rnd(0.85, 1.2);
  h.Ps = rnd(82, 118);
  h.Ds = rnd(6.5, 9.5);
  h.pfl = rnd(4.8, 7.0);
  h.us = rnd(0.3, 0.44);
  h.ub = rnd(1.25, 2.0);
  h.h2 = rnd(0.15, 0.8); // the loudness of the second and third harmonics against the first
  h.h3 = rnd(0.03, 0.5);
  h.bz = rnd(0.75, 1.3); // how far down the buzz sits
  h.lv = rnd(0.72, 1);
  h.sp = rnd(-12, -2); // the insect's echo strength, dB
  h.cl = rnd(-5, 5); // the vegetation's, dB
  S.lock = false;
}

function spawnVeg(S, v, first) {
  v.R0 = first ? rnd(0.7, 9) : rnd(4.5, 9.5);
  v.tr = S.trav;
  v.sig = rnd(-15, -7);
}

export function setup(params) {
  const S = {
    t: 0, ts: 0, X: 0, u: US0, phi: 0, k: [0, 2, 0, 0.06], init: false, lock: false, next: 5, trav: 0, vv: 4,
    h: {}, ev: [], pend: [],
    vegs: [], Lc: new Float32Array(NP), Lh: new Float32Array(NP), Le: new Float32Array(NP), Lk: new Float32Array(NP),
    Gc: new Float32Array(NP), Ge: new Float32Array(NP), T: new Float32Array(NP), Rb: new Float32Array(NP), seed: floor(random() * 1e6),
  };
  newHunt(S, false);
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
  let D;
  if (locked) {
    D = 3.2 * pow(R, 0.55) * (1 + 1.2 * kap);
    D = min(D, h.Ds * (1 + 1.4 * kap), 0.8 * dlp);
    D = max(D, 0.5);
  } else D = h.Ds * (1 + 1.4 * kap) * rnd(0.93, 1.07);
  // frequencies in kHz: the hyperbolic sweep of an FM bat and the constant-frequency call of a horseshoe bat
  const w1 = 1 - sm(1.0, 3.2, R), w2 = 1 - sm(0.2, 0.9, R);
  const jit = () => 1 + rnd(-0.03, 0.03);
  const fsFM = mix(mix(86, 108, w1), 62 * h.bz, w2) * h.msp * jit();
  const feFM = max(21, fsFM - (fsFM - mix(mix(56, 32, w1), 24 * h.bz, w2) * h.msp) * h.bwp * jit());
  const fsCF = h.fcf * mix(1, 0.8, w2) * jit();
  const feCF = h.fcf * mix(mix(0.84, 0.62, w1), 0.5, w2) * jit();
  const vb = S.vv;
  const cp = { fsFM, feFM, fsCF, feCF, p: h.pw * rnd(0.95, 1.05), dopB: (CS + vb) / (CS - vb), h2: h.h2, h3: h.h3 };
  const x0 = S.X + u * (tc - t1);
  const bCall = cl((slDb + 42) / 42, 0, 1) * h.lv * cl(1 + 0.16 * gauss(), 0.6, 1.1);
  S.ev.push({ k: 0, x0, u, D, cp, b: bCall, db: 0, dop: 1 });
  // the echo of the insect
  if (h.Rp < 14 && h.Rp > 0.02) {
    const db = slDb - 40 * log10(h.Rp) + h.sp + 3.5 * gauss();
    const be = 0.7 * pow(cl((db + 42) / 42, 0, 1), 1.2);
    if (be > 0.015) {
      const dop = (CS + vp) / (CS - vp);
      pushPend(S, { k: 1, ts: tc + dlp, u, D: D / dop, cp, b: be, db, dop });
    }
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
      newHunt(S, false);
      S.next = tc + rnd(28, 62);
    } else if (h.dir < 0 && h.Rp > h.Rd * 1.1) {
      newHunt(S, false);
      S.next = tc + h.Ps;
    } else {
      const lag = 30 * pow(min(R, 3.3) / 3, 0.75);
      S.next = tc + max(h.pfl, dlp + lag) * rnd(0.97, 1.03);
    }
  } else S.next = tc + h.Ps * sqrt(4 / h.vb) * rnd(0.9, 1.1);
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
  const g = S.lock ? 0.6 + 0.4 * sm(0.05, 0.8, h.Rp) : 1;
  S.vv = h.vb * g;
  S.trav += S.vv * hh * 1e-3;
  // the pen speed follows how close the hunt is
  const pt = S.lock ? 1 - sm(0.3, 2.4, h.Rp) : 0;
  S.phi += (pt - S.phi) * (1 - exp(-hh / (pt > S.phi ? 40 : 25)));
  S.u += (h.us * pow(h.ub / h.us, S.phi) - S.u) * (1 - exp(-hh / 12));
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
  S.ts += d;
  const pace = cl(kn[1], 0.5, 3.5), kap = cl(kn[2], 0, 1);
  const msPerS = (1000 * pace) / SLOW;
  if (!S.init) {
    S.init = true;
    for (let i = 0; i < 240; i++) advance(S, msPerS / 30, kap);
  }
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

// smooth value noise on a lattice of cells cw columns by ch rows
function vnoise(xc, yr, cw, ch, seed) {
  const u = xc / cw, v = yr / ch, iu = floor(u), iv = floor(v);
  let fu = u - iu, fv = v - iv;
  fu = fu * fu * (3 - 2 * fu);
  fv = fv * fv * (3 - 2 * fv);
  const a = hash(iu, iv, seed), b = hash(iu + 1, iv, seed), c = hash(iu, iv + 1, seed), d = hash(iu + 1, iv + 1, seed);
  return mix(mix(a, b, fu), mix(c, d, fu), fv);
}

// Faint ribbons of insect noise, each a narrow band of frequency that fades in and out over some tens to hundreds of columns. They hang in the pen's own coordinate, so they scroll with the calls.
const BLK = 160;
function ribbons(S, Rb, X, kk) {
  Rb.fill(0);
  const x0 = X - 64;
  for (let kb = floor(x0 / BLK) - 2; kb <= floor(X / BLK); kb++) {
    const n = floor(hash(kb, 11, S.seed) * 5.4);
    for (let r = 0; r < n; r++) {
      const hs = (a) => hash(kb * 7 + r, a, S.seed);
      const len = 50 + 190 * hs(1), xs = kb * BLK + BLK * hs(2) - 0.3 * len;
      if (xs + len < x0 - 2 || xs > X + 2) continue;
      const y0 = yOf(21 + 52 * hs(3) * hs(3) * 1.4 + 6 * hs(3)), sy = 1.2 + 1.4 * hs(4), amp = (0.07 + 0.14 * hs(5)) * kk;
      const lam = 14 + 36 * hs(6), ph = 6.2832 * hs(7);
      for (let x = 0; x < W; x++) {
        const xa = x0 + x + 0.5;
        if (xa < xs || xa > xs + len) continue;
        const sh = sm(xs, xs + 0.25 * len, xa) * (1 - sm(xs + 0.7 * len, xs + len, xa)) * (0.75 + 0.25 * sin(6.2832 * xa / lam + ph));
        for (let y = max(0, floor(y0 - 3 * sy)); y <= min(H - 1, floor(y0 + 3 * sy)); y++) {
          const dy = (y + 0.5 - y0) / sy;
          Rb[y * W + x] += amp * sh * exp(-0.5 * dy * dy);
        }
      }
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const kn = S.k, ts = S.ts, hue0 = cl(kn[0], 0, 1), hue = hue0 + 0.035 * sin((6.2832 * ts) / 131.3 + 1.3) + 0.025 * sin((6.2832 * ts) / 59.9 + 4.1) + 0.015 * sin((6.2832 * ts) / 43.7 + 2.2), kap = cl(kn[2], 0, 1), k4 = cl(kn[3], -1, 1);
  const lw = 0.9 + 0.12 * sin((6.2832 * ts) / 97.3 + 0.7) + 0.07 * sin((6.2832 * ts) / 41.9 + 3.3) - 0.05, gw = 1 + 0.3 * sin((6.2832 * ts) / 71.9 + 5.1) + 0.15 * sin((6.2832 * ts) / 33.1 + 1.9);
  const g4 = min(1, 1.15 * pow((k4 + 1) / 2, 0.9)), off = 14 * k4;
  const { Lc, Lh, Le, Lk, Gc, Ge, T, Rb } = S;
  Lc.fill(0);
  Lh.fill(0);
  Le.fill(0);
  Lk.fill(0);
  const X = S.X, q = 0.62 * kap, comp = kap * kap;
  const ev = S.ev;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i], cp = e.cp;
    const x0 = e.x0 - X + 64;
    if (x0 > W + 3 || x0 + e.u * e.D < -3) continue;
    const m = pow(cp.dopB, -comp) * e.dop;
    const fs = mix(cp.fsFM, cp.fsCF, kap) * m, fe = mix(cp.feFM, cp.feCF, kap) * m;
    if (e.k === 0) {
      stroke(Lc, x0, e.u, e.D, fs, fe, q, cp.p, e.b);
      stroke(Lh, x0, e.u, e.D, fs * 2, fe * 2, q, cp.p, e.b * cp.h2);
      stroke(Lh, x0, e.u, e.D, fs * 3, fe * 3, q, cp.p, e.b * cp.h3);
    } else if (e.k === 1) {
      stroke(Le, x0, e.u, e.D, fs, fe, q, cp.p, e.b);
      stroke(Le, x0, e.u, e.D, fs * 2, fe * 2, q, cp.p, e.b * cp.h2 * 0.55);
    } else {
      const b = g4 * cl((e.db + off + 42) / 42, 0, 1);
      stroke(Lk, x0, e.u, e.D, fs, fe, q, cp.p, b);
      if (b > 0.15) stroke(Lk, x0, e.u, e.D, fs * 2, fe * 2, q, cp.p, b * 0.4);
    }
  }
  ribbons(S, Rb, X, 1);
  blur(Lc, Gc, T);
  blur(Le, Ge, T);
  const cc = [0, 0, 0], ch = [0, 0, 0], ce = [0, 0, 0], ck = [0, 0, 0], cg = [0, 0, 0], cr = [0, 0, 0], c2 = [0, 0, 0];
  tint(0.5 + hue, 0.55, 1, cc);
  tint(0.57 + hue, 0.8, 0.9, ch);
  tint(0.9 + hue, 0.72, 1, ce);
  tint(0.74 + hue, 0.7, 0.9, ck);
  hsv(0.65 + 0.09 * sin(6.2832 * hue), 0.85, 1, cg);
  hsv(0.55 + 0.1 * sin(6.2832 * hue), 0.6, 1, cr);
  hsv(0.73 + 0.08 * sin(6.2832 * hue), 0.8, 1, c2);
  // three broad bands of haze that slide up and down the frequency axis on unrelated clocks
  const hz = S.hz || (S.hz = new Float32Array(H * 3));
  const HZ = [[47.3, 0.9, 20, cr], [83.9, 2.4, 28, c2], [131.1, 4.1, 36, cg]];
  for (let y = 0; y < H; y++) hz[y * 3] = hz[y * 3 + 1] = hz[y * 3 + 2] = 0;
  for (let k = 0; k < 3; k++) {
    const [per, ph, wd, col] = HZ[k], yc = 64 + 62 * sin((6.2832 * ts) / per + ph), am = 0.06 * (0.7 + 0.3 * sin((6.2832 * ts) / (per * 0.61) + ph * 2));
    for (let y = max(0, floor(yc - 3 * wd)); y <= min(H - 1, floor(yc + 3 * wd)); y++) {
      const dy = (y + 0.5 - yc) / wd, a = am * exp(-0.5 * dy * dy);
      hz[y * 3] += a * col[0]; hz[y * 3 + 1] += a * col[1]; hz[y * 3 + 2] += a * col[2];
    }
  }
  const x0n = X - 64;
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5, tilt = 1 + 0.9 * (y / H) * (y / H);
    for (let x = 0; x < W; x++) {
      const p = y * W + x, xa = x0n + x + 0.5;
      const n = 0.55 * vnoise(xa, yy, 9, 3.2, S.seed) + 0.45 * vnoise(xa, yy, 3.5, 7, S.seed + 1), cn = vnoise(xa, yy, 55, 42, S.seed + 2), hn = vnoise(xa, yy, 16, 6, S.seed + 3);
      const gi = (0.025 + 0.1 * n * n + 0.08 * cn * cn) * tilt * gw, rb = Rb[p], tm = hn * hn * 0.9;
      const c = Lc[p], gc = Gc[p], hh = Lh[p], e = Le[p], ge = Ge[p], k = Lk[p];
      const vc = (c + 0.35 * gc) * lw, ve = (e + 0.35 * ge) * lw, w = c * c * 0.5 * lw;
      let r = hz[y * 3] * (0.5 + cn) + cr[0] * rb + (cg[0] + (c2[0] - cg[0]) * tm) * gi + cc[0] * vc + ch[0] * hh * lw + ce[0] * ve + ck[0] * k * 0.9 * lw + w;
      let g = hz[y * 3 + 1] * (0.5 + cn) + cr[1] * rb + (cg[1] + (c2[1] - cg[1]) * tm) * gi + cc[1] * vc + ch[1] * hh * lw + ce[1] * ve + ck[1] * k * 0.9 * lw + w;
      let b = hz[y * 3 + 2] * (0.5 + cn) + cr[2] * rb + (cg[2] + (c2[2] - cg[2]) * tm) * gi + cc[2] * vc + ch[2] * hh * lw + ce[2] * ve + ck[2] * k * 0.9 * lw + w;
      r = 1 - exp(-1.9 * r);
      g = 1 - exp(-1.9 * g);
      b = 1 - exp(-1.9 * b);
      display.setPixel(x, y, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0);
    }
  }
}
