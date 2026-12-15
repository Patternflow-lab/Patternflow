// ===== Patternflow pattern =====
// Title:   Frahm Reeds
// Family:  reedmeter
// Idea:    A comb of forty-two steel reeds, each tuned a step above the one before and tipped with white paint, stands in front of a coil whose alternating current wanders in frequency, and the reeds whose own pitch lies near the current swing so wide that their tips smear into long streaks: a bulge that rides up and down the comb, rings up as the frequency sweeps past a reed and leaves a trail of beating behind it.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the vibrating-reed frequency meter (Hermann Frahm, 1900s, year from memory); the damped oscillators, the wandering currents and the drawing original, pattern round 347
// Round:   347
// ===============================
// @matrix 64x128
// @knobs Sources=1..4, Ringing=0..3, Spread=0..1, Throw=-1..1
//
// Knob 1: Sources. How many alternating currents drive the coil at once, one at the opening and up to four. Each wanders on clocks of its own about the middle of its own share of the comb (all of it at 1, a half at 2, a third at 3, a quarter at 4), so the panel shows one bulge, two, three or four, and the reeds between two bulges beat at the difference of the two pitches. A current's strength drifts between 0.59 and 1 of full, and with more currents each is turned down (to 0.80 at 2, 0.69 at 3, 0.63 at 4) so the bulges stay apart.
// Knob 2: Ringing. How long a reed keeps swinging once the push has moved on, from 0, where it loses 1.7 of its swing a second and the bulge is one smooth hill 20 reeds across (counted between the points where a steady push gives 0.7 of the peak swing), to 3, where it loses 0.22 a second, rings for 4.6 s and the bulge is 2.6 reeds across with rows of beads trailing behind it. The opening, 2, loses 0.43 a second (2.3 s) and the bulge is 5 reeds across, with a bead or two after each sweep. The loss itself breathes 22 per cent either way on a 41 s clock.
// Knob 3: Spread. How the reeds are tuned. At 0 each reed sits one step above the one before, as on the instrument; at 0.5 the steps widen down the comb from 0.22 of a step at the top to 2.7 at the bottom, so a bulge is a wide hill up there and a single reed down here; at 1 the reeds stand in seven groups of six, 0.3 of a step apart inside a group and each mistuned by up to 0.15, so a bulge lights a whole block of six at once and the block beats inside itself. In between the three tunings blend.
// Knob 4: Throw. How far each current wanders from the middle of its share, from 1.5 reeds at -1, a narrow dither about one reed, to 14 at the opening, 0.06, and 25 at 1, where it can carry the pitch off both ends of the comb. The reach breathes between 0.69 and 1.31 of that on a 54 s clock, and a pitch that runs more than three reeds past an end bounces back.
//
// The picture. Forty-two reeds stand one above another at a pitch of three rows, two lit and one dark, from row 1 to row 126. Each shows its painted tip as a streak that spreads either way from the middle of the panel by exactly the reed's swing: a 2 by 2 LED dot at rest, 59 LED wide at full swing. Where the swing is small the streak is brass amber; as it grows the core goes through gold to ivory, and the ends stay amber with a soft last LED. A dim copper bar down the left edge is the bar the reeds are clamped to, the ground is ink teal, a little lighter toward the middle, and a teal tick on the right edge stands where each current's pitch falls on the comb, so the bulge can be seen following it.
//
// The model. Each reed is a damped oscillator kept as a complex envelope b, in the frame that turns with the reed, 1.0 being 65536: db/dt = g (sum of s e^(i (phi - p)) - b), where g is the loss, s a current's strength, phi the phase of that current and p the phase of the reed. Both phases are 32-bit counters that grow by the pitch times a constant a tick, so phi - p turns at 0.17 radians a second for each step of detuning, which is the same equation as da/dt = (i 2 pi (f drive - f reed) - g) a + F in the frame that turns with the drive, and the sine and cosine of the phase come from one 1024-step table. A reed rings up when a current's pitch comes near it, overshoots as the sweep passes and keeps beating against the push for as long as the loss lets it. The model steps 60 times a second from the microsecond clock, and the first update runs 720 steps, 12 s, so the comb opens already swinging (four updates of 180 steps, the panel dark for the first three frames); a knob that retunes it runs 180 more with the pitches held, so the new comb shows at once.
//
// The currents. A current's pitch is its zone's middle plus Throw times the sum of three slow sines (15.1, 6.3 and 3.3 s for the first, and other sets for the other three) read at a time that runs at between a fifth and 2.4 times the clock's speed, itself the product of two slow clocks (14.9 and 26.3 s), so the pitch dwells for seconds, then runs across the comb in one or two. Its strength rides a clock of 37 s. Twenty-six clocks in all, none a multiple of another, and their phases are drawn at power-up, so no two minutes look alike and no two power-ups open the same.
//
// The device twin, frahm-reeds.h, draws the same frames: the model and the clocks are integers, the one table is a sine built at load and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NR = 42; // reeds
const PITCH = 3; // rows a reed: two lit, one dark
const Y0 = 1;
const TICK_US = 16666; // the model steps 60 times a second
const PRE_TICKS = 720; // 12 s run before the first frame, 180 steps to an update
const PRE_CHUNK = 180;
const SETTLE_TICKS = 180; // 3 s with the drive held, when a knob retunes the comb
const KW = 7566; // phase a tick (2^32 to the turn) for each 1/256 of a reed step of pitch: 0.17 radians a second a step
const CSAT = 3072; // where the streak length starts to saturate, Q12 amplitude

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// 32-bit clock steps a tick, six a source: three that carry its place, two that stretch its time, one for its strength
const INC = new Uint32Array([
  4740582, 11362347, 21691754, 4804214, 2721779, 1929455,
  5549053, 9673350, 18354561, 4137733, 2243975, 1638050,
  4044225, 13015052, 24683720, 5636440, 3125886, 2149633,
  5005789, 10683998, 20452225, 4446136, 2410195, 1494421,
]);

// damping a tick in Q16, 1.70 a second down to 0.22 in 64 steps
const GAM = new Int32Array(65);
GAM[0] = 1857;
for (let i = 0; i < 64; i++) GAM[i + 1] = (GAM[i] * 63520) >> 16;

// the three ways to tune the comb, in 1/256 of a reed step: even, geometric (the steps widen twelvefold down the comb), grouped in sixes
const TUNE_E = new Int32Array(NR);
const TUNE_G = new Int32Array(NR);
const TUNE_C = new Int32Array(NR);
{
  let sp = 1024, cum = 0;
  const c = new Int32Array(NR);
  for (let k = 0; k < NR; k++) {
    c[k] = cum;
    cum += sp;
    sp = (sp * 69736) >> 16;
  }
  for (let k = 0; k < NR; k++) {
    TUNE_E[k] = k * 256;
    TUNE_G[k] = ((c[k] * ((NR - 1) * 256)) / c[NR - 1]) | 0;
    const g = (k / 6) | 0, i = k % 6;
    const jit = (((Math.imul(k + 1, 0x9e3779b1) >>> 24) - 128) * 77) >> 8;
    TUNE_C[k] = 6 * g * 256 + 640 + (2 * i - 5) * 38 + jit;
  }
}

// colour ramp, a streak's heat 0..255: dark brass, amber, gold, pale gold, ivory
const RAMP = new Uint8Array(256 * 3);
{
  const S = [[0, 60, 30, 6], [80, 190, 100, 14], [150, 240, 160, 40], [210, 255, 214, 120], [255, 255, 248, 226]];
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (s < S.length - 2 && i > S[s + 1][0]) s++;
    const a = S[s], b = S[s + 1];
    for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * (i - a[0])) / (b[0] - a[0]) | 0);
  }
}
// two more clock steps a tick: the breath of the damping (41 s) and of the throw (54 s)
const GINC = new Uint32Array([1733239, 1328067]);
// what each source's strength is scaled by when there are 1, 2, 3 or 4 of them, Q8
const GN = new Int32Array([0, 256, 205, 176, 160]);
const GR = 2, GG = 9, GB = 11; // the ink ground
const MK = [0, 214, 196]; // the pointer on the current
const CU = [74, 38, 14]; // the copper bar

// each column's distance from the middle in 1/256 LED, and the ground there: ink teal, a little lighter toward the middle
const DX = new Int32Array(W);
const BR = new Uint8Array(W), BG = new Uint8Array(W), BB = new Uint8Array(W);
for (let x = 0; x < W; x++) {
  const a = Math.abs(2 * x - 63);
  DX[x] = a * 128;
  const w = (((63 - a) * (63 - a)) << 8) / 3969 | 0;
  BR[x] = GR;
  BG[x] = GG + ((16 * w) >> 8);
  BB[x] = GB + ((18 * w) >> 8);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (n) => {
  let v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
};

function newState() {
  const st = {
    ready: false, pre: 0, acc: 0, n: 0, sq: -1, rq: -1, g: GAM[32], th: 3000,
    tun: new Int32Array(NR), dp: new Uint32Array(NR), pr: new Uint32Array(NR),
    re: new Int32Array(NR), im: new Int32Array(NR),
    cl: new Uint32Array(24), gc: new Uint32Array(2), gm: 256, tm: 256, tph: new Uint32Array(4), fd: new Int32Array(4), cen: new Int32Array(4), sg: new Int32Array(4), se: new Int32Array(4),
  };
  for (let i = 0; i < 24; i++) st.cl[i] = rnd32();
  for (let i = 0; i < 4; i++) st.tph[i] = rnd32();
  for (let i = 0; i < 2; i++) st.gc[i] = rnd32();
  for (let k = 0; k < NR; k++) st.pr[k] = rnd32();
  return st;
}

function retune(st, sq) {
  const a = Math.min(32 * sq, 1024), b = Math.max(32 * sq - 1024, 0);
  for (let k = 0; k < NR; k++) {
    let t = TUNE_E[k] + (((TUNE_G[k] - TUNE_E[k]) * a) >> 10);
    t += ((TUNE_C[k] - t) * b) >> 10;
    st.tun[k] = t;
    st.dp[k] = Math.imul(t, KW) >>> 0;
  }
}

// one step of the model; held keeps the drive where it is
function tick(st, held) {
  const n = st.n, cl = st.cl;
  if (!held) {
    st.gc[0] += GINC[0];
    st.gc[1] += GINC[1];
    st.gm = 256 + ((SIN[st.gc[0] >>> 22] * 56) >> 14);
    st.tm = 256 + ((SIN[st.gc[1] >>> 22] * 80) >> 14);
  }
  const g = (st.g * st.gm) >> 8;
  for (let j = 0; j < 4; j++) {
    const o = j * 6;
    if (!held) {
      const u1 = (SIN[cl[o + 3] >>> 22] + 16384) >> 7;
      const u2 = (SIN[cl[o + 4] >>> 22] + 16384) >> 7;
      const rate = 14 + ((u1 * u2 * 140) >> 16);
      cl[o] += (INC[o] * rate) >>> 6;
      cl[o + 1] += (INC[o + 1] * rate) >>> 6;
      cl[o + 2] += (INC[o + 2] * rate) >>> 6;
      cl[o + 3] += INC[o + 3];
      cl[o + 4] += INC[o + 4];
      cl[o + 5] += INC[o + 5];
    }
    const P = (SIN[cl[o] >>> 22] * 1500 + SIN[cl[o + 1] >>> 22] * 400 + SIN[cl[o + 2] >>> 22] * 148) >> 11;
    let f = st.cen[j] + ((((st.th * st.tm) >> 8) * P) >> 14);
    // the pitch bounces off a point three reeds past either end of the comb
    if (f < -768) f = -1536 - f;
    else if (f > 11264) f = 22528 - f;
    st.fd[j] = f;
    st.sg[j] = 150 + ((((SIN[cl[o + 5] >>> 22] + 16384) >> 7) * 106) >> 8);
    st.se[j] = (st.sg[j] * GN[n]) >> 8;
    st.tph[j] += Math.imul(st.fd[j], KW);
  }
  for (let k = 0; k < NR; k++) {
    st.pr[k] += st.dp[k];
    const pk = st.pr[k];
    let sx = 0, sy = 0;
    for (let j = 0; j < n; j++) {
      const idx = (st.tph[j] - pk) >>> 22;
      sx += (SIN[(idx + 256) & 1023] * st.se[j]) >> 8;
      sy += (SIN[idx] * st.se[j]) >> 8;
    }
    const dr = (sx << 2) - st.re[k], di = (sy << 2) - st.im[k];
    st.re[k] += dr >= 0 ? (dr * g + 32768) >> 16 : -((-dr * g + 32768) >> 16);
    st.im[k] += di >= 0 ? (di * g + 32768) >> 16 : -((-di * g + 32768) >> 16);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 2, 0, 0.06];
  const n = clampi(Math.floor(kv[0] + 0.5), 1, 4);
  const rq = clampi(Math.floor((kv[1] * 64) / 3 + 0.5), 0, 64);
  const sq = clampi(Math.floor(kv[2] * 64 + 0.5), 0, 64);
  const tq = clampi(Math.floor((kv[3] + 1) * 128 + 0.5), 0, 256);
  st.th = 384 + ((6144 * tq) >> 8);
  const changed = n !== st.n || rq !== st.rq || sq !== st.sq;
  if (rq !== st.rq) {
    st.rq = rq;
    st.g = GAM[rq];
  }
  if (sq !== st.sq) {
    st.sq = sq;
    retune(st, sq);
  }
  if (n !== st.n || changed) {
    st.n = n;
    // each source wanders about the middle of its own share of the comb, read off the comb as tuned
    for (let j = 0; j < n; j++) {
      const pos = (41 * 256 * (2 * j + 1)) / (2 * n) | 0;
      const k = pos >> 8;
      st.cen[j] = st.tun[k] + (((st.tun[k + 1] - st.tun[k]) * (pos & 255)) >> 8);
    }
  }
  if (!st.ready) {
    for (let t = 0; t < PRE_CHUNK; t++) tick(st, false);
    st.pre += PRE_CHUNK;
    if (st.pre >= PRE_TICKS) st.ready = true;
    return;
  }
  if (changed) for (let t = 0; t < SETTLE_TICKS; t++) tick(st, true);
  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= TICK_US && steps < 8) {
    st.acc -= TICK_US;
    tick(st, false);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  if (!st.ready) return;
  for (let y = 0; y < Y0; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, BR[x], BG[x], BB[x]);
  for (let y = Y0 + PITCH * NR; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, BR[x], BG[x], BB[x]);
  for (let k = 0; k < NR; k++) {
    const a = st.re[k] >> 4, b = st.im[k] >> 4;
    const A = isqrt(a * a + b * b); // Q12
    const sat = ((A * (4096 + CSAT)) / (A + CSAT)) | 0;
    const s15 = (sat * isqrt(sat << 12)) >> 12;
    let L = 256 + ((7296 * s15) >> 12);
    if (L > 8064) L = 8064;
    const inv = (16777216 / L) | 0;
    const h = A > 2730 ? 255 : (A * 3 * 255) >> 13;
    const y = Y0 + PITCH * k;
    for (let x = 0; x < W; x++) {
      let r = BR[x], g = BG[x], bl = BB[x];
      if (x < 2) {
        r = CU[0]; g = CU[1]; bl = CU[2];
      } else {
        const d = DX[x];
        let cov = L + 128 - d;
        if (cov > 0) {
          if (cov > 256) cov = 256;
          let rho = (d * inv) >> 16;
          if (rho > 255) rho = 255;
          const hc = (h * (255 - ((rho * rho) >> 8))) >> 8;
          const T = 110 + ((145 * hc) >> 8);
          r += ((RAMP[T * 3] - r) * cov) >> 8;
          g += ((RAMP[T * 3 + 1] - g) * cov) >> 8;
          bl += ((RAMP[T * 3 + 2] - bl) * cov) >> 8;
        }
      }
      display.setPixel(x, y, r, g, bl);
      display.setPixel(x, y + 1, r, g, bl);
      if (x < 2) display.setPixel(x, y + 2, CU[0], CU[1], CU[2]);
      else display.setPixel(x, y + 2, BR[x], BG[x], BB[x]);
    }
  }
  // where each current's pitch stands on the comb: a teal tick at the right edge, at the place between the reeds it falls
  for (let j = 0; j < st.n; j++) {
    const f = st.fd[j], tun = st.tun;
    let kf;
    if (f <= tun[0]) kf = 0;
    else if (f >= tun[NR - 1]) kf = (NR - 1) * 16;
    else {
      let k = 0;
      while (tun[k + 1] <= f) k++;
      kf = k * 16 + (((f - tun[k]) * 16) / (tun[k + 1] - tun[k]) | 0);
    }
    const yc = Y0 + ((3 * kf) >> 4);
    const s = st.sg[j];
    const r = (MK[0] * s) >> 8, g = (MK[1] * s) >> 8, b = (MK[2] * s) >> 8;
    for (let x = 60; x < W; x++) {
      display.setPixel(x, yc, r, g, b);
      display.setPixel(x, yc + 1, r, g, b);
    }
  }
}
