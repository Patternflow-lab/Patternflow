// ===== Patternflow pattern =====
// Title:   Synfire Learning
// Family:  stdp
// Idea:    Thirty-two leaky integrate-and-fire neurons are swept in order by pulses of drive while spike-timing-dependent plasticity writes the sweep into a band of strong synapses beside the diagonal of their weight matrix, teal above a gold spike raster, until the drive turns round or starts from the middle of the chain and the band is rewritten.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: spike-timing-dependent plasticity (Henry Markram and others, 1997; Guo-qiang Bi and Mu-ming Poo, 1998) in the competitive form of Sen Song with Kenneth Miller and Larry Abbott (2000), acting on a synfire chain (Moshe Abeles, 1982), from memory
// Round:   312
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Sweep=0.5..4, Depression=0.9..1.5, Noise=0..0.5
//
// Knob 1: Hue. Turns the whole palette round the wheel together: teal synapses, gold spikes and a navy ground at 0.
// Knob 2: Sweep. 0.5 to 4 in neurons per tenth of a second, opening at 2. How fast the pulses run along the chain: slow, neighbours fire far apart and the band is a thin line under shallow ribbons; fast, they fire close together and the band grows wide under steep ones.
// Knob 3: Depression. 0.9 to 1.5, opening at the bottom. How much stronger the weakening half of the learning window is than the strengthening half: near 0.9 the band is broad and bright, near 1.5 it is pruned to a thin line that fades where the pulses seldom run.
// Knob 4: Noise. 0 to 0.5, opening at 0.06. How many stray spikes each neuron fires between the pulses: low, the raster is clean diagonals; high, stray ticks fill it and chance pairs speckle the matrix.

const W = 64, H = 128;
const { floor, min, max, abs, exp, sqrt, log, sin, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the network -----------------------------------------------------------
const N = 32;
const DT = 0.001;                    // the inner step, one millisecond
const TAU_M = 0.02;                  // membrane time constant
const REFR = 3;                      // refractory steps
const SIG_B = 0.8;                   // width of the drive bump in neurons
const TAU_AD = 0.12;                 // a neuron tires after a few spikes and rests for about this long
const AD_STEP = 0.4;                 // how much each spike tires it, in units of threshold
const REACH = 5;                     // a neuron is wired to the five on either side of it and no further
const J_REC = 0.11;                  // membrane kick a spike of weight 1 gives its targets
const TAU_P = 0.05;                  // the strengthening half of the learning window, in seconds; the sweep puts 50 ms between neighbours
const TAU_D = 0.05;                  // the weakening half
const ETA = 0.17;                    // learning rate
const TAU_W = 40;                    // weights fade by themselves over this many seconds
const PRUNE = 0.045;                 // weight a second that chance pairs take from a synapse, per unit of depression above 0.88
const S_MAX = 4.2;                   // most total weight a neuron may take in
const STRAY_HZ = 3;                  // stray spikes a second per neuron at Noise 1

// ---- layout ----------------------------------------------------------------
const MAT_Y = 0;                     // the matrix, 2 LEDs a synapse, y 0..63
const RAS_Y = 66, RAS_H = 62;        // the raster, y 66..127, a neuron a little under 2 rows
const COL_0 = 0.04;                  // seconds a raster column stands for, on average
const LOG_N = 1600;
const MAXB = 6;                      // pulses on the chain at once at most

// ---- colour -----------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
const out = (v) => (v <= 0 ? 0 : v >= 200 ? 200 : (v + 0.5) | 0);

export function setup(params) {
  params.st = null;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 4), cl(kv[2], 0.9, 1.5), cl(kv[3], 0, 0.5)];
}

function initState(params, kv) {
  const st = {
    k: clampKnobs(kv), t: 0, rest: 0,
    w: new Float32Array(N * N), v: new Float32Array(N), refr: new Int16Array(N),
    xp: new Float32Array(N), yd: new Float32Array(N), act: new Float32Array(N), trail: new Float32Array(N), adapt: new Float32Array(N), kick: new Float32Array(N),
    // the drive
    nb: 0, bq: new Float32Array(MAXB), bq1: new Float32Array(MAXB), bd: new Int8Array(MAXB), bm: new Float32Array(MAXB), bw: new Float32Array(MAXB), bs: new Float32Array(MAXB), ba: new Float32Array(MAXB), bh: new Float32Array(MAXB), bg: new Float32Array(MAXB), fired: new Uint8Array(N), cur: new Float32Array(N), since: 99, sinceN: 99, idle: 0, gap: 1, mode: 0, src: 16, rev: 40 + 50 * Math.random(), u: 0, ipPh: Math.random() * TAU,
    // the spike log, newest at head
    lt: new Float32Array(LOG_N), ln: new Uint8Array(LOG_N), lh: new Float32Array(LOG_N), lg: new Float32Array(LOG_N), head: 0, nlog: 0,
    stepN: 0,
    glow: new Float32Array(W * N), glowH: new Float32Array(W * N),
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) st.w[i * N + j] = i === j || abs(i - j) > REACH ? 0 : 0.03 + 0.25 * Math.random();
  params.st = st;
  // the matrix has already been learning for forty seconds
  const n = 40000;
  for (let s = 0; s < n; s++) step(st);
  return st;
}

function logSpike(st, i, pulse) {
  st.head = (st.head + 1) % LOG_N;
  st.lt[st.head] = st.t;
  st.ln[st.head] = i;
  st.lh[st.head] = pulse >= 0 ? st.bh[pulse] : 0;
  st.lg[st.head] = pulse >= 0 ? st.bg[pulse] : 0.9;
  if (st.nlog < LOG_N) st.nlog++;
}

// a pulse that runs from neuron lo to neuron hi in the direction given; its position is kept
// along its own path, so a pulse running down the chain counts from the far end
function addPulse(st, dir, lo, hi) {
  const b = st.nb++;
  st.bq[b] = dir > 0 ? lo : N - 1 - hi;
  st.bq1[b] = dir > 0 ? hi : N - 1 - lo;
  st.bd[b] = dir;
  st.bm[b] = exp(-0.22 + 0.44 * Math.random());
  st.bw[b] = 0;
  st.bs[b] = 0.65 + 0.5 * Math.random();
  st.ba[b] = 0.85 + 0.3 * Math.random();
  st.bh[b] = -0.02 + 0.04 * Math.random();
  st.bg[b] = 0.86 + 0.24 * Math.random();
}

// every minute or so the drive changes how it runs: it turns round most often, and now and then
// it starts to run out from a point in the chain or in towards one
function newEpoch(st) {
  const r = Math.random();
  const m = st.mode;
  if (m < 2) st.mode = r < 0.6 ? 1 - m : r < 0.82 ? 2 : 3;
  else st.mode = r < 0.4 ? 0 : r < 0.8 ? 1 : 5 - m;
  st.src = 9 + 14 * Math.random();
  st.rev = 40 + 50 * Math.random();
}

const rnd3 = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;   // about unit variance

// one millisecond
function step(st) {
  const k = st.k, w = st.w, v = st.v, kick = st.kick;
  // ---- the drive: pulses of current, each a bump that runs along the chain. A new one starts
  // after the last has gone a random way, so one to four are on the chain at once. Each has its
  // own speed, so they drift through one another and never keep a fixed distance apart.
  const base = k[1] * 10 * exp(st.u);
  let nb = 0;
  for (let b = 0; b < st.nb; b++) {
    st.bw[b] += -st.bw[b] * DT / 2.5 + 0.0112 * rnd3();
    st.bq[b] += base * st.bm[b] * exp(cl(st.bw[b], -0.7, 0.6)) * DT;
    if (st.bq[b] <= st.bq1[b]) {
      st.bq[nb] = st.bq[b]; st.bq1[nb] = st.bq1[b]; st.bd[nb] = st.bd[b]; st.bm[nb] = st.bm[b]; st.bw[nb] = st.bw[b];
      st.bs[nb] = st.bs[b]; st.ba[nb] = st.ba[b]; st.bh[nb] = st.bh[b]; st.bg[nb] = st.bg[b];
      nb++;
    }
  }
  st.nb = nb;
  st.since += DT;
  st.sinceN += base * DT;
  st.idle = nb === 0 ? st.idle + DT : 0;
  if (((st.since >= st.gap && st.sinceN >= REACH + 4) || st.idle > 0.35) && nb < MAXB - 1) {
    if (st.rev <= 0) newEpoch(st);
    const t = st.t;
    if (st.mode < 2) {
      // a pulse does not always run the whole chain. They gather round a stretch of it that
      // wanders up and down the chain over minutes, so the band is written hardest there
      const c = 15.5 + 7 * sin(TAU * t / 83 + st.ipPh) + 4 * sin(TAU * t / 47 + 2.2), hw = 12 + 4 * sin(TAU * t / 61 + 4.4);
      let lo = -1.5, hi = N + 1.5;
      if (Math.random() < 0.8) {
        lo = max(-1.5, c - hw * (0.55 + 0.5 * Math.random()));
        hi = min(N + 1.5, c + hw * (0.55 + 0.5 * Math.random()));
      }
      addPulse(st, st.mode === 0 ? 1 : -1, lo, hi);
    } else if (st.mode === 2) {
      // out from a source in the middle of the chain, both ways at once
      addPulse(st, 1, st.src - 0.5, N + 1.5);
      addPulse(st, -1, -1.5, st.src + 0.5);
    } else {
      // in from both ends to the same place
      addPulse(st, 1, -1.5, st.src + 0.5);
      addPulse(st, -1, st.src - 0.5, N + 1.5);
    }
    st.since = 0;
    st.sinceN = 0;
    // how busy the drive is swells and falls over a minute or so
    const busy = exp(0.2 * sin(TAU * st.t / 71 + 1.7) + 0.12 * sin(TAU * st.t / 43 + 0.2));
    st.gap = (0.3 + 0.9 * Math.random() + (Math.random() < 0.15 ? 0.6 + 0.6 * Math.random() : 0)) * busy;
  }
  st.rev -= DT;
  // the common speed wanders by a random walk that is pulled back to the knob
  st.u += -st.u * DT / 11 + 0.0038 * rnd3();
  st.u = cl(st.u, -0.7, 0.6);
  // the drive's strength breathes a little
  const ip = 1.55 + 0.25 * sin(TAU * st.t / 37 + st.ipPh) + 0.12 * sin(TAU * st.t / 23 + 1.3);
  const pn = k[3] * STRAY_HZ * DT;
  // the window is a little wider when the sweep is slow and narrower when it is fast, so the band forms at every Sweep
  const tw = exp(-0.45 * log(k[1] / 2));
  const decP = exp(-DT / (TAU_P * tw)), decD = exp(-DT / (TAU_D * tw));
  // the learning rate breathes over a minute or two
  const eta = ETA * (1 + 0.3 * sin(TAU * st.t / 83 + st.ipPh) + 0.2 * sin(TAU * st.t / 47 + 2.1)), aP = 1, aD = k[2];

  // the bump is narrower when it moves slowly, so a neuron does not stay lit for most of a second
  const sgs = exp(0.3 * log(k[1] / 2));
  const cur = st.cur;
  cur.fill(0);
  for (let b = 0; b < st.nb; b++) {
    const pb = st.bd[b] > 0 ? st.bq[b] : N - 1 - st.bq[b];
    const sg = st.bs[b] * sgs, lo = max(0, floor(pb - 4)), hi = min(N - 1, floor(pb + 4)), amp = ip * st.ba[b];
    for (let i = lo; i <= hi; i++) {
      const d = i - pb;
      cur[i] += amp * exp(-d * d / (2 * sg * sg));
    }
  }
  let nf = 0;
  const fired = st.fired, adDec = exp(-DT / TAU_AD);
  for (let i = 0; i < N; i++) {
    let vi = v[i] + (DT / TAU_M) * (cur[i] - st.adapt[i] - v[i]) + kick[i];
    st.adapt[i] *= adDec;
    kick[i] = 0;
    if (st.refr[i] > 0) {
      st.refr[i]--;
      vi = 0;
    } else if (pn > 0 && Math.random() < pn) {
      vi = 1.2;
    }
    if (vi >= 1) {
      vi = 0;
      st.refr[i] = REFR;
      // it is credited to the pulse nearest to it
      let near = -1, nd = 6;
      for (let b = 0; b < st.nb; b++) {
        const d = abs(i - (st.bd[b] > 0 ? st.bq[b] : N - 1 - st.bq[b]));
        if (d < nd) { nd = d; near = b; }
      }
      logSpike(st, i, near);
      st.adapt[i] += AD_STEP;
      fired[nf++] = i;
    }
    v[i] = vi;
  }
  // the learning rule reads the traces as they stood before this millisecond, so two spikes in
  // the same millisecond change nothing between them
  for (let f = 0; f < nf; f++) {
    const i = fired[f], wi = i * N;
    // as the post-synaptic neuron: the ones that fired just before it are strengthened
    const j0 = max(0, i - REACH), j1 = min(N - 1, i + REACH);
    for (let j = j0; j <= j1; j++) {
      const x = st.xp[j];
      if (x > 0.002 && j !== i) w[wi + j] += eta * aP * x * (1 - w[wi + j]);
    }
    // as the pre-synaptic neuron: the ones that fired just before it are weakened
    for (let q = j0; q <= j1; q++) {
      const y = st.yd[q];
      if (y > 0.002 && q !== i) w[q * N + i] -= eta * aD * y * w[q * N + i];
    }
  }
  for (let f = 0; f < nf; f++) {
    const i = fired[f];
    // and its spike reaches its targets
    for (let q = max(0, i - REACH); q <= min(N - 1, i + REACH); q++) kick[q] += J_REC * w[q * N + i];
    st.xp[i] = 1;
    st.yd[i] = 1;
    st.act[i] = 1;
    st.trail[i] = min(1, st.trail[i] + 0.5);
  }
  for (let i = 0; i < N; i++) {
    st.xp[i] *= decP;
    st.yd[i] *= decD;
    st.act[i] *= 0.99;
    st.trail[i] *= 0.998;
  }
  st.t += DT;
  // slow things, every 10 ms
  if (++st.stepN % 10 === 0) {
    // spikes that meet by chance weaken a synapse more than they strengthen it once the
    // depression is above 0.88 of the strengthening half, so every weight is worn down a little
    // all the time; only the ones the sweep keeps feeding stay up
    const wear = PRUNE * (aD - 0.88) * 0.01, keep = 1 - 0.01 / TAU_W;
    for (let a = 0; a < N * N; a++) {
      const x = w[a] * keep - wear;
      w[a] = x > 0 ? x : 0;
    }
    if (st.stepN % 50 === 0) {
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let j = 0; j < N; j++) s += w[i * N + j];
        if (s > S_MAX) {
          const f = S_MAX / s, g = 1 - 0.5 * (1 - f);
          for (let j = 0; j < N; j++) w[i * N + j] *= g;
        }
      }
    }
  }
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0.9, 0.06];
  const st = params.st || initState(params, kv);
  st.k = clampKnobs(kv);
  const d = cl(dt || 0, 0, 0.1);
  let rem = d + st.rest;
  while (rem >= DT) {
    step(st);
    rem -= DT;
  }
  st.rest = rem;
}

// ---- draw ------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0.9, 0.06] }, params);
  const st = params.st;
  // the teal of the weights and the gold of the spikes each drift a little, on their own clocks
  const t = st.t;
  const hs = st.k[0];
  const hm = hs + 0.05 * sin(TAU * t / 97 + 0.6) + 0.03 * sin(TAU * t / 61 + 2.5);
  const hg = hs + 0.02 * sin(TAU * t / 79 + 1.9) + 0.01 * sin(TAU * t / 53 + 0.4);
  const hn = hs + 0.03 * sin(TAU * t / 113 + 4.1);
  const gm = 0.88 + 0.12 * sin(TAU * t / 67 + 3.3), gg = 0.92 + 0.08 * sin(TAU * t / 41 + 5.1);
  const w = st.w;

  // ---- the weight matrix: post-synaptic neuron down, pre-synaptic across
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const x = i === j ? 0 : w[i * N + j];
      const tw = cl(x / 0.7, 0, 1);
      const g = tw < 0.14 ? 0 : exp(1.5 * log((tw - 0.12) / 0.88));
      const ac = st.act[j];
      hsv(0.5 + hm + 0.13 * (1 - sstep(0, 0.35, g)), 0.5 + 0.45 * sstep(0, 0.12, g) - 0.82 * g * g * g - 0.2 * ac * g, 0.15 + 0.09 * ac + 0.595 * g * gm * (1 + 0.6 * ac + 0.5 * st.trail[j]));
      const R = out(cr * 255 + 38 * ac * g), G = out(cg * 255 + 24 * ac * g), B = out(cb * 255);
      const x0 = 2 * j, y0 = MAT_Y + 2 * i;
      display.setPixel(x0, y0, R, G, B);
      display.setPixel(x0 + 1, y0, R, G, B);
      display.setPixel(x0, y0 + 1, R, G, B);
      display.setPixel(x0 + 1, y0 + 1, R, G, B);
    }
  }
  hsv(0.64 + hn, 0.5, 0.1);
  for (let y = 64; y < RAS_Y; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, out(cr * 255), out(cg * 255), out(cb * 255));

  // ---- the raster
  // the time axis breathes: the window is two to three seconds wide at the opening sweep, longer when
  // the sweep is slower and shorter when it is faster, so the diagonals keep a slope that reads
  const COL_S = COL_0 * sqrt(2 / st.k[1]) * exp(0.17 * sin(TAU * t / 89 + 1.1) + 0.09 * sin(TAU * t / 53 + 3.7)), WIN = W * COL_S;
  const gl = st.glow, gh = st.glowH;
  gl.fill(0);
  gh.fill(0);
  const now = st.t;
  let idx = st.head;
  for (let n = 0; n < st.nlog; n++) {
    const age = now - st.lt[idx];
    if (age > WIN + 0.3) break;
    const nn = st.ln[idx];
    const xs = W - age / COL_S;
    const fade = 1 - 0.38 * (age / WIN);
    const x0 = max(0, floor(xs - 1)), x1 = min(W - 1, floor(xs + 5));
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - xs;
      const b = (dx < -1 ? 0 : dx < 0 ? 1 + dx : exp(-dx / 1.9)) * fade * st.lg[idx], bh = b * st.lh[idx];
      gl[nn * W + x] += b;
      gh[nn * W + x] += bh;
      if (nn > 0) { gl[(nn - 1) * W + x] += 0.3 * b; gh[(nn - 1) * W + x] += 0.3 * bh; }
      if (nn < N - 1) { gl[(nn + 1) * W + x] += 0.3 * b; gh[(nn + 1) * W + x] += 0.3 * bh; }
    }
    idx = (idx - 1 + LOG_N) % LOG_N;
  }
  const hh = 0.145 + hg;
  for (let y = RAS_Y; y < H; y++) {
    const a = (y - RAS_Y) * N / RAS_H, b = (y - RAS_Y + 1) * N / RAS_H;
    const n0 = floor(a), n1 = min(N - 1, floor(b - 1e-6));
    const w0 = n0 === n1 ? 1 : (n0 + 1 - a) / (b - a), w1 = 1 - w0;
    // the drive: a faint warm column at the newest edge, standing where the bump is
    const yc = (a + b) * 0.5 - 0.5;
    let drive = 0;
    for (let q = 0; q < st.nb; q++) {
      const dd = yc - (st.bd[q] > 0 ? st.bq[q] : N - 1 - st.bq[q]);
      drive += exp(-dd * dd / (2 * SIG_B * SIG_B * 1.4));
    }
    drive = drive > 1 ? 1 : drive;
    for (let x = 0; x < W; x++) {
      const gA = gl[n0 * W + x] * w0 + (n1 !== n0 ? gl[n1 * W + x] * w1 : 0);
      let g = gA > 1.3 ? 1.3 : gA;
      hsv(0.64 + hn, 0.5, (n0 & 1) ? 0.2 : 0.14);
      let R = cr * 255, G = cg * 255, B = cb * 255;
      if (x >= W - 2 && drive > 0.01) {
        hsv(0.09 + hg, 0.8, 0.3 * drive);
        R += cr * 255; G += cg * 255; B += cb * 255;
      }
      if (g > 0.001) {
        const hq = (gh[n0 * W + x] * w0 + (n1 !== n0 ? gh[n1 * W + x] * w1 : 0)) / gA;
        hsv(hh + hq - 0.02 * g, 0.88 - 0.32 * g, 0.84 * g * gg);
        R += cr * 255; G += cg * 255; B += cb * 255;
      }
      display.setPixel(x, y, out(R), out(G), out(B));
    }
  }
}
