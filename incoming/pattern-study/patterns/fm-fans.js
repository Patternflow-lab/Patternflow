// ===== Patternflow pattern =====
// Title:   FM Fans
// Family:  fmsynthesis
// Idea:    Struck FM bells are drawn as a scrolling spectrum, each note a fan of thin glowing threads that opens from its carrier and closes as the modulation index swells and dies, with the Bessel zeros running along the threads as dark gaps and the left edge of the picture folding the lines back on themselves.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: frequency modulation synthesis (John Chowning, 1967 and 1973, bells, brass and woodwinds; the Yamaha DX7 was licensed from it, 1983), the sidebands of a frequency-modulated carrier with strengths given by Bessel functions of the first kind (John Carson, 1922, and the FM radio that followed), Miller's backward recurrence for the Bessel functions, from memory
// Round:   313
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Scroll=0..4, Index=-1..1, Detune=0..1
//
// Knob 1: Hue. Turns the whole picture once round the wheel over the range, and at 0 it opens on teal, blue, violet, magenta and red, because each note takes its own hue from a golden-angle step and the hues of one picture span about half the wheel. A second, slower colour clock (periods of 84 s and 131 s on the threads, 97 s and 61 s on the haze round them) moves every thread hue by up to 0.16 and the haze hue by up to 0.5 either way on its own, so the knob sets where the colour starts and not where it stays.
// Knob 2: Scroll. 0 to 4, opening at 2. How fast the waterfall runs down the panel: 8 rows a second at 0, 19.6 at 2 and 48 at 4 (8 times 6 to the power K2 over 4). At 8 rows a second the panel holds 16 s of history and many fans lie over each other, at 48 it holds 2.7 s and one or two fans fill it. The envelope times and the gap between strikes stretch with the speed to the power 0.65, so a fan keeps its proportions, a little longer in time when the scroll is slow. At 0 it still moves, the fans still open and close.
// Knob 3: Index. -1 to 1, opening at 0. Scales the modulation index of every note: by 0.25 at -1, 1 at 0 and 2 at 1 (4 to the power K3 below 0, 2 to the power K3 above). A note peaks at an index of 3.4 to 8.4 before the scale, and the bright edge of its fan sits at the order equal to the index, so it lies 4 to 15 LED from the carrier at -1 (a few thin threads with white cores, like comets), 15 to 60 at the opening and 30 to 120 at 1, where the fans are wider than the panel, the lines fold off the left edge and weave into a lattice.
// Knob 4: Detune. 0 to 1, opening at 0.06. How far the modulator ratio is pushed off its simple value, and how much the pitch sways. The ratio carrier over modulator moves by a random sign times 0.4 to 1 times 0.55 times the square root of the knob, in line spacings: 0.05 to 0.13 at the opening, 0.22 to 0.55 at 1. At 0 the notes with a ratio of 1, 0.5 or 2 have lines on an even comb and the lines folded back off the left edge land on top of the others, adding or cancelling, the notes with 3 have three combs side by side, and the notes with 1.4, 2.76 or 0.7071 stay inharmonic and metallic whatever the knob says. Towards 1 the folded lines slide off the comb and beat against it. The pitch also sways by up to 5 percent at 1 (0.7 percent at the opening) over 2 to 7 s, so the threads lean and wave.
//
// The model. A note is a carrier at fc, a modulator at fm and a modulation index beta that changes with the age of the note. The spectrum has a line at fc + n fm for every whole n, with the amplitude J_n(beta), the Bessel function of the first kind, and J_-n = (-1)^n J_n. Frequency runs across the panel, linear, 0 at the left edge, time runs down, and the newest row is at the top. A row is made when the picture has scrolled by one more row: for each live note the J_n for n up to 36 come from Miller's backward recurrence, the lines are drawn as gaussian threads 0.95 to 1.35 LED wide (0.2 of the spacing) into a row of 64 and kept as light, and the picture is the stored rows slid down by the fraction of a row between two of them, so the scroll is smooth. A line that lands below 0 Hz is folded back with its sign flipped, and amplitudes at one place are added with their signs before the brightness is taken, so lines that coincide can cancel.
// Each note is struck every 1.2 to 3 s (scaled as above) and fades over about 5 to 10 s, so 3 to 6 are in view at once. The spacing fm is 4.4 to 7.2 LED, and the ratio fm over fc comes from 1, 2, 3, 0.5, 1.4 (Chowning's bell), 2.76 and 0.7071; since moving the carrier by a whole spacing changes no line position, only the fraction of fc over fm matters at the fold, and the carrier is set a whole number of spacings out so that it falls between 10 and 52 LED from the left, in a different third of that range from the note before. The index goes up like u(2-u) over 0.9 to 1.8 s for a bell and 1.8 to 3 s for a brass note, so the fan opens from a point, then falls off exponentially over 1.8 to 3.5 s (2.4 to 4 s for brass). The strength of a line is its amplitude to the power 1.45 times the envelope of the note, which falls over 0.9 of the decay time. Where it passes 0.55 a white core is added. Notes add as light, the sum is blurred by a 5-tap binomial twice and the blur is added back at 0.45, 0.35 of it in its own colour and 0.65 in the colour of the slow clock, and each channel is soft-clipped as 1 minus exp(-1.8 c).
// Physics says the lines of a note do not sway or lean; the pitch glide of up to 2 percent a second a note has and the sway of the Detune knob are the picture's, to make the fibres curve instead of standing like bars. The strength is the amplitude (the square root of the power) so quiet lines stay visible, and the extra power of 1.45 is there to bring the black back between the threads.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const RR = H + 4;           // stored rows, one more than the panel shows
const NJ = 36;              // highest order kept
const QS = [1, 0.5, 1 / 3, 2, 1 / 1.4, 1 / 2.76, 1 / 0.7071067811865476]; // carrier over modulator, from the ratios 1, 2, 3, 0.5, 1.4, 2.76, 0.7071

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// Bessel functions of the first kind, orders 0..N, by Miller's backward recurrence
const JB = new Float64Array(NJ + 80);
function bessel(beta, N, out) {
  if (beta < 2e-3) {
    out[0] = 1;
    for (let n = 1; n <= N; n++) out[n] = (out[n - 1] * beta * 0.5) / n;
    return;
  }
  let M = max(N, ceil(beta)) + 16 + 2 * floor(sqrt(beta));
  M += M & 1;
  const inv = 2 / beta;
  let jp = 0, j = 1e-30, sum = 0;
  for (let k = M; k > 0; k--) {
    const jm = k * inv * j - jp;
    jp = j; j = jm;
    // j is now J_{k-1}
    if (k - 1 <= N) JB[k - 1] = j;
    if (((k - 1) & 1) === 0 && k - 1 > 0) sum += j;
  }
  const norm = 1 / (j + 2 * sum);
  for (let n = 0; n <= N; n++) out[n] = JB[n] * norm;
}

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    notes: [], zone: 0, next: 0.2, hueStep: 0,
    rows: new Float32Array(RR * W * 3), head: 0, s: 0,
    J: new Float64Array(NJ + 1), fld: new Float32Array(W + 16),
    T: new Float32Array(W * H * 3), B1: new Float32Array(W * H * 3), B2: new Float32Array(W * H * 3),
    ph: [],
  };
  for (let i = 0; i < 8; i++) st.ph.push(rnd(st) * TAU);
  st.hueStep = rnd(st);
  params.st = st;
}

function speedOf(k) { return 8 * pow(6, k / 4); }

// strike a note
function strike(st, t) {
  const ks = st.ks;
  const sp = speedOf(ks[1]);
  const tau = pow(19.6 / sp, 0.65);
  const d = 4.4 + 2.8 * rnd(st);
  const q = QS[floor(rnd(st) * QS.length) % QS.length];
  // the carrier sits a whole number of spacings from the picture's edge, off by the ratio's remainder
  // the next carrier lands in a different third of 10 to 52 LED than the last one, so the fans spread over the width
  const zone = (st.zone + 1 + floor(rnd(st) * 2)) % 3;
  st.zone = zone;
  const tgt = 10 + 14 * zone + 14 * rnd(st);
  const m = max(0, Math.round(tgt / d - q));
  const brass = rnd(st) < 0.3;
  st.hueStep += 0.381966 + 0.04 * (rnd(st) - 0.5);
  const hueV = 0.52 * (st.hueStep - floor(st.hueStep));
  const note = {
    t0: t, hue: hueV, d, Q: q + m, fc: d * (q + m),
    dsg: (rnd(st) < 0.5 ? -1 : 1) * (0.4 + 0.6 * rnd(st)),
    beta0: 3.4 + 5 * rnd(st),
    ta: tau * (brass ? 1.8 + 1.2 * rnd(st) : 0.9 + 0.9 * rnd(st)),
    td: tau * (brass ? 2.4 + 1.6 * rnd(st) : 1.8 + 1.7 * rnd(st)),
    gl: (rnd(st) - 0.5) * 0.04,
    vf: 0.15 + 0.3 * rnd(st), vp: rnd(st) * TAU,
    sg: 0, am: 0.85 + 0.3 * rnd(st),
  };
  note.sg = cl(0.2 * d, 0.95, 1.35);
  st.notes.push(note);
}

function genRow(st, tr) {
  const ks = st.ks, J = st.J, fld = st.fld;
  const kIdx = ks[2];
  const scale = kIdx < 0 ? pow(4, kIdx) : pow(2, kIdx);
  const k4 = ks[3];
  const dmax = 0.55 * sqrt(k4);
  const vdep = 0.05 * pow(k4, 0.7);
  const base = ks[0] + 0.46;
  const clk = 0.09 * sin(TAU * tr / 83.9 + st.ph[0]) + 0.07 * sin(TAU * tr / 131.3 + st.ph[1]);
  const o = st.head * W * 3;
  const row = st.rows;
  for (let i = 0; i < W * 3; i++) row[o + i] = 0;
  const notes = st.notes;
  for (let ni = 0; ni < notes.length; ni++) {
    const n = notes[ni];
    const age = tr - n.t0;
    if (age < 0) continue;
    const u = age / n.ta, e = u < 1 ? u * (2 - u) : exp((1 - u) * n.ta / n.td);
    const amp = n.am * (1 - exp(-age / 0.05)) * exp(-age / (0.9 * n.td));
    if (amp < 0.01) continue;
    const beta = n.beta0 * scale * e;
    bessel(beta, NJ, J);
    const p = 1 + n.gl * age + vdep * sin(TAU * n.vf * age + n.vp);
    const d = n.fc / (n.Q + n.dsg * dmax);
    const sg = n.sg, inv2 = 1 / (2 * sg * sg), reach = 3.3 * sg;
    for (let i = 0; i < W + 16; i++) fld[i] = 0;
    for (let k = -NJ; k <= NJ; k++) {
      let x = p * (n.fc + k * d), sgn = (k < 0 && (k & 1)) ? -1 : 1;
      if (x < 0) { x = -x; sgn = -sgn; }
      if (x > W + reach) continue;
      const A = sgn * J[k < 0 ? -k : k] * amp * 2.5;
      if (abs(A) < 0.02) continue;
      const x0 = max(0, ceil(x - reach - 0.5)), x1 = min(W - 1, floor(x + reach - 0.5));
      for (let px = x0; px <= x1; px++) { const dx = px + 0.5 - x; fld[px] += A * exp(-dx * dx * inv2); }
    }
    hsv(base + n.hue + clk, 0.9, 1);
    for (let px = 0; px < W; px++) {
      let b = abs(fld[px]);
      if (b < 0.01) continue;
      b = pow(b, 1.45);
      const wh = b > 0.55 ? 0.55 * (b - 0.55) : 0; // white-hot where a thread is strongest
      row[o + px * 3] += cr * b + wh; row[o + px * 3 + 1] += cg * b + wh; row[o + px * 3 + 2] += cb * b + wh;
    }
  }
}

function stepTime(st, dt) {
  const ks = st.ks, k = st.k;
  const a = 1 - exp(-dt / 0.25);
  for (let i = 0; i < 4; i++) ks[i] += (k[i] - ks[i]) * a;
  const t0 = st.time;
  st.time += dt;
  // strikes
  while (st.next <= st.time) {
    strike(st, st.next);
    const sp = speedOf(ks[1]);
    st.next += (1.2 + 1.8 * rnd(st)) * pow(19.6 / sp, 0.65);
  }
  // rows
  const sp = speedOf(ks[1]);
  const s0 = st.s;
  st.s += sp * dt;
  let kk = floor(s0) + 1;
  while (kk <= floor(st.s)) {
    const tr = t0 + (kk - s0) / sp;
    st.head = (st.head + 1) % RR;
    genRow(st, tr);
    kk++;
  }
  // drop dead notes
  const notes = st.notes;
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i], age = st.time - n.t0;
    if (age > 8 * n.td + 2) notes.splice(i, 1);
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.next = 0.2;
    for (let i = 0; i < 1500; i++) stepTime(st, 1 / 30);
  }
  stepTime(st, cl(dt || 0, 0, 0.1));
}

function blurPass(src, dst, horiz) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let a, b, c, d;
      if (horiz) {
        a = x > 1 ? i - 6 : i - 3 * x; b = x > 0 ? i - 3 : i; c = x < W - 1 ? i + 3 : i; d = x < W - 2 ? i + 6 : i + 3 * (W - 1 - x);
      } else {
        a = y > 1 ? i - 6 * W : i - 3 * W * y; b = y > 0 ? i - 3 * W : i; c = y < H - 1 ? i + 3 * W : i; d = y < H - 2 ? i + 6 * W : i + 3 * W * (H - 1 - y);
      }
      for (let ch = 0; ch < 3; ch++) dst[i + ch] = (src[a + ch] + 4 * src[b + ch] + 6 * src[i + ch] + 4 * src[c + ch] + src[d + ch]) * 0.0625;
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { T, B1, B2, rows } = st;
  const frac = st.s - floor(st.s);
  for (let y = 0; y < H; y++) {
    const u = y - frac;
    let r0 = floor(u), w = u - r0;
    if (r0 < 0) { r0 = 0; w = 0; }
    const oa = ((st.head - r0 + RR) % RR) * W * 3, ob = ((st.head - r0 - 1 + 2 * RR) % RR) * W * 3;
    const row = y * W * 3;
    for (let i = 0; i < W * 3; i++) T[row + i] = st.rows[oa + i] * (1 - w) + st.rows[ob + i] * w;
  }
  blurPass(T, B1, true); blurPass(B1, B2, false);
  blurPass(B2, B1, true); blurPass(B1, B2, false);
  const hc = st.ks[0] + 0.46 + 0.3 + 0.3 * sin(TAU * st.time / 97.3 + st.ph[2]) + 0.2 * sin(TAU * st.time / 61.1 + st.ph[3]);
  hsv(hc, 0.75, 1);
  const tr = cr, tg = cg, tb = cb;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const hr = B2[i], hg = B2[i + 1], hb = B2[i + 2];
      const lum = 0.3 * hr + 0.59 * hg + 0.11 * hb;
      const r = T[i] + 0.45 * (0.35 * hr + 0.65 * lum * tr * 1.6);
      const g = T[i + 1] + 0.45 * (0.35 * hg + 0.65 * lum * tg * 1.6);
      const b = T[i + 2] + 0.45 * (0.35 * hb + 0.65 * lum * tb * 1.6);
      display.setPixel(x, y, (255 * (1 - exp(-1.8 * r))) | 0, (255 * (1 - exp(-1.8 * g))) | 0, (255 * (1 - exp(-1.8 * b))) | 0);
    }
  }
}
