// ===== Patternflow pattern =====
// Title:   Variable Area
// Family:  opticalsound
// Idea:    A hand-width of motion-picture film runs down the panel under a lamp: two bilateral sound tracks, left and right channel, each a dark emulsion with a warm clear area whose width follows a plucked, gliding voice and a slow bass written row by row down the film, edges drawn by area coverage, between two rails of perforations, with film grain, a few specks of dust, a scratch or two and a slow sideways weave all carried along with the strip.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: variable-area optical sound recording, sound written on the film as a picture: a clear area of the track whose width follows the waveform, read by a lamp and a photocell, from the RCA Photophone and the Western Electric tracks of the late 1920s to the Dolby SVA stereo track of 1975, from memory; here one additive voice (a few partials, a note that steps and glides among scale degrees, an attack and a decay, a touch of vibrato) is drawn analytically per scanline into two bilateral tracks that differ in phase and balance
// Round:   316
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Transport=0..4, Pitch=-1..1, Timbre=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the lamp round the wheel with its brightness kept; the emulsion stays dark brown-black and the grain stays cool grey. At 0 the light is cream-amber with an orange bleed into the emulsion.
// Knob 2: Transport. 0 to 4, opening at 2. How fast the film runs down the panel: 6 rows a second at 0, 19 at 2, 60 at 4. The notes are written on the film, so a faster strip plays the voice faster and the perforations stream past.
// Knob 3: Pitch. -1 to 1, opening at 0. The wavelength of the voice's highest note, in rows: 20 at -1, 11.7 at 0, 6.8 at 1; the lowest note is an octave longer. At -1 the screen holds three to six waves and the edges lean slowly; at 1 nine to nineteen, the shortest 6.4 rows. Turning it stretches the film about its middle row.
// Knob 4: Timbre. -1 to 1, opening at 0.06. At -1 a pure sine, the edge swinging smoothly. Toward 1 the overtones come in and the track is driven harder, so the swing flattens into a square with hard steps on both sides and the edge turns buzzy.

const W = 64, H = 128;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the strip ----------------------------------------------------------------------
const CXL = 17.6, CXR = 46.4;       // centres of the two tracks
const HMAX = 12.2, HMIN = 1.0;      // half-width of the clear area, in LEDs
const DEPTH = 5.2, DEPTHB = 1.7;                   // how far a full-scale voice swings the edge
const PERF_X = [2.8, 61.2];         // perforation columns
const PERF_HW = 1.5, PERF_HH = 3.1, PERF_R = 1.25, PERF_P = 12;
const CAP = 206;                    // brightest channel any LED may take
const NS = 3;                       // sub-rows to a row, for the area under the edge

// ---- the film, written as it runs ---------------------------------------------------
const OS = 4;                       // film samples to a row
const DS = 1 / OS;
const NRING = 1024, MASK = NRING - 1;   // 256 rows of film kept
const FLOOR = 0.24;                 // the voice never dies away entirely
const NP = 7;                       // partials
const SCALE = [0.5, 0.5625, 0.6, 0.667, 0.75, 0.8, 0.9, 1.0];

// ---- colour -------------------------------------------------------------------------
const EMUL = [21, 12, 9];           // dark brown-black emulsion
const AMBER = [204, 149, 86];
const CREAM = [204, 181, 135];
const HALO = [204, 92, 42];
const COOL = [150, 160, 176];
const lampA = [0, 0, 0], lampC = [0, 0, 0], lampH = [0, 0, 0];
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  // rotation about the grey axis in YIQ: brightness is kept
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
function rot(src, out) {
  out[0] = cl(m00 * src[0] + m01 * src[1] + m02 * src[2], 0, 255);
  out[1] = cl(m10 * src[0] + m11 * src[1] + m12 * src[2], 0, 255);
  out[2] = cl(m20 * src[0] + m21 * src[1] + m22 * src[2], 0, 255);
}

// ---- a cheap hash --------------------------------------------------------------------
function hash01(n) {
  let x = (n | 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

// ---- knobs ---------------------------------------------------------------------------
function knobModel(kv) {
  const k0 = cl(kv[0], 0, 1);
  const k1 = cl(kv[1], 0, 4);
  const k2 = cl(kv[2], -1, 1);
  const k3 = cl(kv[3], -1, 1);
  const L0 = 20 * pow(6.8 / 20, (k2 + 1) / 2);
  return { hue: k0, speed: 6 * pow(10, k1 / 4), g: 1 / L0, tim: (k3 + 1) / 2 };
}

// ---- the voice, one sample at a time as the film runs --------------------------------
function newNote(v) {
  const u = Math.random();
  v.left = u < 0.34 ? 12 + 14 * Math.random() : u < 0.8 ? 26 + 30 * Math.random() : 56 + 56 * Math.random();
  v.age = 0;
  v.attack = true;
  // a step on the scale, drawn back toward the middle
  const pull = (3.5 - v.deg) * 0.12;
  let step;
  const r = Math.random();
  if (r < 0.1) step = 0;
  else if (r < 0.5) step = Math.random() < 0.5 + pull ? 1 : -1;
  else if (r < 0.82) step = (Math.random() < 0.5 + pull ? 1 : -1) * 2;
  else step = (Math.random() < 0.5 + pull ? 1 : -1) * (3 + floor(2 * Math.random()));
  v.deg = cl(v.deg + step, 0, SCALE.length - 1);
  v.r0 = v.rc;
  v.r1 = SCALE[v.deg];
  v.gs = 0;
  const gu = Math.random();
  v.gl = gu < 0.55 ? 2 + 2 * Math.random() : gu < 0.85 ? 6 + 8 * Math.random() : 18 + 16 * Math.random();
  v.pk = Math.random() < 0.15 ? 0.3 + 0.12 * Math.random() : 0.55 + 0.45 * Math.random();
  const tu = Math.random();
  v.ta = tu < 0.7 ? 1.2 + 1.8 * Math.random() : 7 + 8 * Math.random();
  v.td = Math.random() < 0.25 ? 110 + 90 * Math.random() : 22 + 34 * Math.random();
  v.vdepth = 0.02 + 0.04 * Math.random();
  v.vl = 20 + 12 * Math.random();
}

function genSample(st) {
  const v = st.vo;
  if (v.left <= 0) newNote(v);
  v.left -= DS;
  v.age += DS;
  let r = v.r1;
  if (v.gs < v.gl) {
    v.gs += DS;
    const t = v.gs / v.gl;
    r = v.r0 + (v.r1 - v.r0) * (t >= 1 ? 1 : t * t * (3 - 2 * t));
  }
  v.rc = r;
  v.vph += DS / v.vl;
  const vib = 1 + v.vdepth * sstep(6, 22, v.age) * sin(TAU * v.vph);
  v.P += r * vib * DS;
  if (v.attack) {
    v.e += (v.pk - v.e) * (1 - exp(-DS / v.ta));
    if (v.age > 3 * v.ta) v.attack = false;
  } else {
    v.e = FLOOR + (v.e - FLOOR) * exp(-DS / v.td);
  }
  const k = v.i & MASK;
  st.Pr[k] = v.P;
  st.Er[k] = v.e;
  v.sm += (v.e - v.sm) * (1 - exp(-DS / 14));
  st.Mr[k] = v.sm;
  // a slow bass line under the voice, its own wavelength and loudness wandering between 16 and 64 rows
  const bs = st.bs;
  bs.left -= DS;
  if (bs.left <= 0) {
    bs.left = 40 + 90 * Math.random();
    bs.lT = 16 * pow(4, Math.random());
    bs.aT = 0.25 + 0.65 * Math.random();
  }
  bs.l += (bs.lT - bs.l) * (1 - exp(-DS / 25));
  bs.a += (bs.aT - bs.a) * (1 - exp(-DS / 25));
  bs.ph += DS / bs.l;
  st.Br[k] = bs.a * sin(TAU * bs.ph);
  v.i++;
}

function Pat(st, s) {
  const x = s * OS, i0 = floor(x), f = x - i0;
  const a = st.Pr[i0 & MASK], b = st.Pr[(i0 + 1) & MASK];
  return a + (b - a) * f;
}

// ---- state ---------------------------------------------------------------------------
function initState(params, kv) {
  const km = knobModel(kv);
  const st = {
    rt: 0,
    sTop: 260,
    v: km.speed, g: km.g, C: 0, tim: km.tim, hue: -999,
    Pr: new Float64Array(NRING), Er: new Float64Array(NRING), Mr: new Float64Array(NRING), Br: new Float64Array(NRING),
    bs: { left: 0, l: 30, lT: 30, a: 0.5, aT: 0.5, ph: Math.random() },
    vo: {
      i: 0, P: 0, e: 0, sm: 0, pk: 0, ta: 2, td: 40, left: 0, age: 0, attack: false,
      rc: 0.75, r0: 0.75, r1: 0.75, gs: 1, gl: 1, deg: 4, vph: 0, vdepth: 0.03, vl: 24,
    },
    gain: new Float64Array(NP + 1), cpsi: new Float64Array(NP + 1), spsi: new Float64Array(NP + 1),
    base: new Float64Array(NP + 1), norm: 1, drv: 0.02, inv: 1,
    ph: [], gr: new Float32Array(256 * W), gtop: 0,
    cov: new Float32Array(W * H), tmp: new Float32Array(W * H), glow: new Float32Array(W * H),
    dk: new Float32Array(W * H), bt: new Float32Array(W * H), sc: new Float32Array(W * H),
    seed: floor(Math.random() * 1e6),
  };
  for (let i = 0; i < 24; i++) st.ph.push(TAU * Math.random());
  while (st.vo.i < (st.sTop + 2) * OS) genSample(st);
  st.gtop = floor(st.sTop) - 256;
  for (let n = st.gtop; n <= floor(st.sTop) + 1; n++) genGrain(st, n);
  st.gtop = floor(st.sTop) + 2;
  partialBase(st);
  return st;
}

function partialBase(st) {
  const k = st.tim;
  st.base[1] = 1;
  let s2 = 1;
  for (let n = 2; n <= NP; n++) {
    const odd = n & 1;
    const a = odd ? pow(k, 0.7) / pow(n, 0.8) : pow(k, 1.4) * 0.9 / pow(n, 0.8);
    st.base[n] = a;
    s2 += a * a;
  }
  st.norm = 1 / sqrt(s2);
  // and the track is driven harder as the timbre opens: the swing flattens toward a square
  st.drv = 0.02 + 5 * pow(k, 1.4);
  st.inv = (0.56 + 0.44 * k) / Math.tanh(st.drv);
}

function genGrain(st, n) {
  const row = (n & 255) * W;
  const g = st.gr;
  // grain a little wider than an LED: the row is a random line, smoothed across
  let a = Math.random(), b = Math.random(), c;
  for (let x = 0; x < W; x++) {
    c = Math.random();
    g[row + x] = cl(0.5 + 1.6 * (0.5 * b + 0.25 * (a + c) - 0.5), 0, 1);
    a = b;
    b = c;
  }
}

// ---- the lab's two entry points -------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(params, kv));
  const d = cl(dt || 0, 0, 0.1);
  const km = knobModel(kv);
  st.rt += d;
  st.v += (km.speed - st.v) * (1 - exp(-d / 0.35));
  st.sTop += st.v * d;
  while (st.vo.i < (st.sTop + 2) * OS) genSample(st);
  while (st.gtop <= floor(st.sTop) + 1) genGrain(st, st.gtop++);
  // the pitch stretches the film about its middle row: the phase there stays where it was
  const g1 = st.g + (km.g - st.g) * (1 - exp(-d / 0.12));
  st.C -= Pat(st, st.sTop - 64) * (g1 - st.g);
  st.g = g1;
  st.tim += (km.tim - st.tim) * (1 - exp(-d / 0.15));
  partialBase(st);
  if (abs(km.hue - st.hue) > 0.0015) {
    st.hue = km.hue;
    setHue(km.hue);
    rot(AMBER, lampA);
    rot(CREAM, lampC);
    rot(HALO, lampH);
  }
}

// ---- per-row slow things, in film coordinates ----------------------------------------
// smooth value noise along the film, -1 to 1, one lattice point every L rows: it never comes round again
function nz(st, s, L, k) {
  const x = s / L, i = floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash01(i * 131 + k * 7919 + st.seed), b = hash01((i + 1) * 131 + k * 7919 + st.seed);
  return 2 * (a + (b - a) * u) - 1;
}
function weave(st, s) {
  return 0.9 * nz(st, s, 130, 1) + 0.5 * nz(st, s, 55, 2);
}
// the noise-reduction shutters: the clear area opens with the loudness, as a recorder's did
function biasAt(st, s) {
  const x = s * OS, i0 = floor(x), f = x - i0;
  const a = i0 & MASK, b = (i0 + 1) & MASK;
  const m = st.Mr[a] + (st.Mr[b] - st.Mr[a]) * f;
  return 4.5 + 3.8 * m + 0.8 * nz(st, s, 170, 3) + 0.5 * nz(st, s, 70, 4);
}
function rowSetup(st, s) {
  for (let n = 2; n <= NP; n++) {
    st.gain[n] = st.base[n] * (0.72 + 0.28 * nz(st, s, 90 + 17 * n, 20 + n));
  }
  st.gain[1] = 1;
  for (let n = 1; n <= NP; n++) {
    const psi = (n === 1 ? 0.3 : 1.1) * nz(st, s, 100 + 23 * n, 40 + n);
    st.cpsi[n] = cos(psi);
    st.spsi[n] = sin(psi);
  }
}

// the voice's value, envelope included, at a film position
function voiceAt(st, s) {
  const x = s * OS, i0 = floor(x), f = x - i0;
  const a = i0 & MASK, b = (i0 + 1) & MASK;
  const bass = st.Br[a] + (st.Br[b] - st.Br[a]) * f;
  const P0 = st.Pr[a], P1 = st.Pr[b];
  const P = P0 + (P1 - P0) * f;
  const fr = (P1 - P0) * OS;
  const e = st.Er[a] + (st.Er[b] - st.Er[a]) * f;
  let ph = st.g * P + st.C;
  ph -= floor(ph);
  const th = TAU * ph;
  const c1 = cos(th), s1 = sin(th);
  let sn = s1, cn = c1;
  const gain = st.gain, cpsi = st.cpsi, spsi = st.spsi;
  let acc = gain[1] * (sn * cpsi[1] + cn * spsi[1]);
  const wl1 = 1 / max(st.g * fr, 1e-4);
  for (let n = 2; n <= NP; n++) {
    const t = sn * c1 + cn * s1;
    cn = cn * c1 - sn * s1;
    sn = t;
    const fade = sstep(2.6, 4.4, wl1 / n);
    if (fade > 0) acc += gain[n] * fade * (sn * cpsi[n] + cn * spsi[n]);
  }
  return DEPTH * e * Math.tanh(st.drv * acc * st.norm) * st.inv + DEPTHB * bass;
}

// ---- coverage of the lit areas --------------------------------------------------------
function addSpan(cov, row, x0, x1, k) {
  let a = floor(x0);
  if (a < 0) a = 0;
  const b = min(W - 1, floor(x1));
  for (let xi = a; xi <= b; xi++) {
    const ov = min(x1, xi + 1) - max(x0, xi);
    if (ov > 0) cov[row + xi] += ov * k;
  }
}

function perfCov(dx, dy) {
  const qx = abs(dx) - (PERF_HW - PERF_R), qy = abs(dy) - (PERF_HH - PERF_R);
  const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
  const d = sqrt(ox * ox + oy * oy) + min(max(qx, qy), 0) - PERF_R;
  return cl(0.5 - d, 0, 1);
}

// ---- dust, scratches ------------------------------------------------------------------
const CH = 40;
function paintDisc(buf, cx, cy, rx, ry, amp) {
  const x0 = max(0, floor(cx - rx - 1)), x1 = min(W - 1, ceil(cx + rx + 1));
  const y0 = max(0, floor(cy - ry - 1)), y1 = min(H - 1, ceil(cy + ry + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const ex = (x + 0.5 - cx) / rx, ey = (y + 0.5 - cy) / ry;
      const dd = sqrt(ex * ex + ey * ey) * min(rx, ry);
      const c = cl(min(rx, ry) + 0.5 - dd, 0, 1) * amp;
      if (c > buf[y * W + x]) buf[y * W + x] = c;
    }
  }
}

function paintDust(st) {
  const dk = st.dk, bt = st.bt;
  dk.fill(0);
  bt.fill(0);
  const sTop = st.sTop;
  const n0 = floor((sTop - H - 8) / CH), n1 = floor((sTop + 8) / CH);
  for (let n = n0; n <= n1; n++) {
    for (let j = 0; j < 2; j++) {
      const key = n * 11 + j * 5 + st.seed;
      if (hash01(key) > 0.4) continue;
      const sy = n * CH + CH * hash01(key + 1);
      const ys = sTop - sy;
      if (ys < -4 || ys > H + 4) continue;
      const kind = hash01(key + 2);
      const sh = weave(st, sy);
      const r = 1.0 + 0.55 * hash01(key + 3);
      if (kind < 0.55) {
        // a dark speck, on one of the tracks
        const tc = hash01(key + 4) < 0.5 ? CXL : CXR;
        const x = tc + sh + (hash01(key + 5) - 0.5) * 12;
        paintDisc(dk, x, ys, r, r * (hash01(key + 6) < 0.25 ? 2.2 : 1), 0.45 + 0.4 * hash01(key + 7));
      } else {
        // a pale one, anywhere
        const x = 4 + 56 * hash01(key + 5) + sh;
        paintDisc(bt, x, ys, r, r * (hash01(key + 6) < 0.2 ? 2 : 1), 0.4 + 0.4 * hash01(key + 7));
      }
    }
  }
}

const SCR_LEN = [613, 877];
function paintScratches(st) {
  const sc = st.sc;
  sc.fill(0);
  const sTop = st.sTop;
  for (let k = 0; k < 2; k++) {
    const L = SCR_LEN[k];
    for (let y = 0; y < H; y++) {
      const s = sTop - y - 0.5;
      const seg = floor(s / L + 0.001 * k);
      const u = s / L - seg;
      const key = seg * 13 + k * 101 + st.seed;
      const live = hash01(key + 9) < 0.72 ? 1 : 0;
      if (!live) continue;
      const env = sin(PI * u);
      const amp = env * env * (0.55 + 0.45 * hash01(key + 1));
      if (amp < 0.02) continue;
      const xk = 7 + 50 * hash01(key + 2) + 2 * nz(st, s, 45, 60 + k) + weave(st, s);
      const x0 = max(0, floor(xk - 3)), x1 = min(W - 1, ceil(xk + 3));
      for (let x = x0; x <= x1; x++) {
        const dd = x + 0.5 - xk;
        const v = amp * exp(-dd * dd / 1.5);
        sc[y * W + x] = sc[y * W + x] + v > 1 ? 1 : sc[y * W + x] + v;
      }
    }
  }
}

// ---- blur for the lamp's bleed ---------------------------------------------------------
function blur(st) {
  const { cov, tmp, glow } = st;
  // 7-tap binomial, across then down
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (let x = 0; x < W; x++) {
      const xm3 = x - 3 < 0 ? 0 : x - 3, xm2 = x - 2 < 0 ? 0 : x - 2, xm1 = x - 1 < 0 ? 0 : x - 1;
      const xp1 = x + 1 > W - 1 ? W - 1 : x + 1, xp2 = x + 2 > W - 1 ? W - 1 : x + 2, xp3 = x + 3 > W - 1 ? W - 1 : x + 3;
      tmp[r + x] = (cov[r + xm3] + 6 * cov[r + xm2] + 15 * cov[r + xm1] + 20 * cov[r + x] + 15 * cov[r + xp1] + 6 * cov[r + xp2] + cov[r + xp3]) / 64;
    }
  }
  for (let y = 0; y < H; y++) {
    const ym3 = max(0, y - 3) * W, ym2 = max(0, y - 2) * W, ym1 = max(0, y - 1) * W;
    const yp1 = min(H - 1, y + 1) * W, yp2 = min(H - 1, y + 2) * W, yp3 = min(H - 1, y + 3) * W;
    const r = y * W;
    for (let x = 0; x < W; x++) {
      glow[r + x] = (tmp[ym3 + x] + 6 * tmp[ym2 + x] + 15 * tmp[ym1 + x] + 20 * tmp[r + x] + 15 * tmp[yp1 + x] + 6 * tmp[yp2 + x] + tmp[yp3 + x]) / 64;
    }
  }
}

// ---- draw -----------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -100) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const sTop = st.sTop;
  const cov = st.cov;
  cov.fill(0);
  const p = st.ph;
  const kw = 1 / NS;
  for (let y = 0; y < H; y++) {
    const sm = sTop - y - 0.5;
    rowSetup(st, sm);
    const sh = weave(st, sm);
    const bias = biasAt(st, sm);
    const gL = 0.82 + 0.18 * nz(st, sm, 230, 5), gR = 0.82 + 0.18 * nz(st, sm, 260, 6);
    const dly = 5 + 3.6 * nz(st, sm, 300, 7);
    const bL = bias + 1.4 * nz(st, sm, 140, 8) + 1.1 * nz(st, sm, 19, 10), bR = bias - 1.4 * nz(st, sm, 120, 9) + 1.1 * nz(st, sm, 23, 11);
    const cL = CXL + sh, cR = CXR + sh;
    const row = y * W;
    for (let k = 0; k < NS; k++) {
      const s = sTop - y - (k + 0.5) * kw;
      const wl = cl(bL + gL * voiceAt(st, s), HMIN, HMAX);
      const wr = cl(bR + gR * voiceAt(st, s - dly), HMIN, HMAX);
      addSpan(cov, row, cL - wl, cL + wl, kw);
      addSpan(cov, row, cR - wr, cR + wr, kw);
      // the perforations
      // the holes drift in their spacing, 10 to 14 rows apart, as stretched film does
      const q = (s + PERF_P / 2) / PERF_P + 1.3 * nz(st, s, 220, 12);
      const dy = (q - floor(q) - 0.5) * PERF_P;
      const hb = 0.84 + 0.1 * hash01(floor(q) * 3 + st.seed);
      for (let side = 0; side < 2; side++) {
        const px = PERF_X[side] + sh;
        const xa = max(0, floor(px - 3)), xb = min(W - 1, ceil(px + 3));
        for (let x = xa; x <= xb; x++) cov[row + x] += perfCov(x + 0.5 - px, dy) * hb * kw;
      }
    }
  }
  blur(st);
  paintDust(st);
  paintScratches(st);

  const { glow, dk, bt, sc, gr } = st;
  const flick = 1 + 0.022 * sin(1.7 * st.rt + p[9]) + 0.015 * sin(4.9 * st.rt + p[10]) + 0.01 * sin(0.37 * st.rt + p[11]);
  const lampMax = 0.92 * flick;
  for (let y = 0; y < H; y++) {
    // grain rows: film position of this LED row against the rows kept
    const sm = sTop - y - 0.5;
    const gm = sm - 0.5;
    const g0 = floor(gm), gf = gm - g0;
    const ra = (g0 & 255) * W, rb = ((g0 + 1) & 255) * W;
    for (let x = 0; x < W; x++) {
      const q = y * W + x;
      const C = cov[q] > 1 ? 1 : cov[q];
      const B = glow[q] > 1 ? 1 : glow[q];
      const gn = gr[ra + x] * (1 - gf) + gr[rb + x] * gf;
      const vx = (x - 31.5) / 32;
      const lamp = lampMax * (1 - 0.1 * vx * vx);
      const t = sstep(0.55, 1, B);
      const lr = lampA[0] + (lampC[0] - lampA[0]) * t;
      const lg = lampA[1] + (lampC[1] - lampA[1]) * t;
      const lb = lampA[2] + (lampC[2] - lampA[2]) * t;
      const core = C * (0.84 + 0.16 * B) * lamp * (1 - 0.13 * gn) * (1 - 0.8 * dk[q]);
      const halo = (1 - C) * pow(B, 1.25) * 0.55 * lampMax;
      const cool = (1 - C) * 0.06 * gn + sc[q] * 0.2 * (1 - 0.6 * C) + bt[q] * 0.5 * (1 - 0.5 * C);
      let r = EMUL[0] + core * lr + halo * lampH[0] + cool * COOL[0];
      let g = EMUL[1] + core * lg + halo * lampH[1] + cool * COOL[1];
      let b = EMUL[2] + core * lb + halo * lampH[2] + cool * COOL[2];
      // no channel above CAP: a colour that would go over is scaled down whole, so its hue stays
      const top = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (top > CAP) {
        const k = CAP / top;
        r *= k;
        g *= k;
        b *= k;
      }
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
