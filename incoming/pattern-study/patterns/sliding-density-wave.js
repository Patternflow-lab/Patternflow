// ===== Patternflow pattern =====
// Title:   Sliding Density Wave
// Family:  cdw
// Idea:    Sixteen parallel atomic chains of a quasi-one-dimensional metal each carry a standing wave of charge, rose bars on a plum bed with the pale atoms bunched under every bar, and an electric field pushes the whole wave along the chains once it beats the pinning of the impurities, so the bars creep, stick, slip in pulses or glide, neighbouring chains lean the stripes over, and a new crest is born at one contact for every turn of the phase.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Peierls transition (Rudolf Peierls, 1930s), sliding charge-density-wave conduction (Herbert Frohlich, 1954; Patrick Lee and Maurice Rice, with Philip Anderson, 1974) and its pinning and depinning threshold (George Gruner, 1988), from memory
// Round:   312
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Field=0..4, Temperature=0.2..1.2, Disorder=0..1
//
// Knob 1: Hue. Turns the whole palette round the wheel together: a magenta to rose glow with a lavender lattice at 0.
// Knob 2: Field. 0 to 4 in units where the depinning threshold of the lightly pinned crystal sits a little above 1, opening at 2. At 0 nothing slides and the crystal only shimmers; near 1 the bars creep; at 2 they slide in stick-slip pulses; at 4 they glide fast and smooth.
// Knob 3: Temperature. 0.2 to 1.2 as a fraction of the Peierls temperature, opening at the bottom. The wave amplitude is the square root of one minus that fraction: the bars and the bunching of the atoms fade together, and past 1 only an even lattice and a faint fluctuating glow are left.
// Knob 4: Disorder. 0 to 1, opening at 0.06. The strength of the impurity pinning: weak, the wave slides almost freely; strong, it sticks, the threshold climbs above the field and the crystal lets go in avalanches. Dark specks between the atoms mark the strong impurities.

const W = 64, H = 128;
const { floor, min, max, abs, exp, sqrt, sin, cos, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- layout ------------------------------------------------------------------
const NC = 16;                // chains, 8 LEDs apart
const NA = 16;                // atoms in a chain, 4 LEDs apart
const PITCH = 8, SP = 4;
const NCELL = NC * NA;

// ---- the crystal ----------------------------------------------------------------
const Q0 = TAU / 10.2;        // wave number of the charge wave, in radians an LED
const U0 = 0.75;              // how far the Peierls distortion moves an atom, in LEDs
const GAM = 0.5;              // damping of the phase
const KY = 1.0;               // how hard a chain's phase is pulled toward its two neighbours
const PIN0 = 3.35;            // pinning force of a chain at full disorder and full amplitude
const DRESS = 1.8;            // how far the wave bends round a strong impurity, in radians
const SUB = 1 / 90;           // step of the integrator, seconds
const FLASH_TAU = 0.38;       // a new crest at a contact glows this long

// the landscape each chain's phase slides over: one tooth per turn with a second and a third one riding on it,
// scaled so its steepest rise is 1; and the impurity sites along the chain, fixed at the start
function makeCrystal(st) {
  for (let i = 0; i < NCELL; i++) {
    const r = Math.random();
    st.site[i] = 0.3 + 1.4 * r * r * (3 - 2 * r);
    st.th[i] = TAU * Math.random();
  }
  for (let c = 0; c < NC; c++) {
    st.chainPin[c] = 0.6 + 0.8 * Math.random();
    const o = c * 6;
    // the chains share one landscape up to a random shift of each tooth
    st.land[o] = 0.4 + 2.6 * (Math.random() - 0.5);
    st.land[o + 1] = 0.3 + 0.35 * Math.random();
    st.land[o + 2] = 2.1 + 2.6 * (Math.random() - 0.5);
    st.land[o + 3] = 0.12 + 0.2 * Math.random();
    st.land[o + 4] = 4.6 + 2.6 * (Math.random() - 0.5);
    let m = 0;
    for (let k = 0; k < 96; k++) {
      const v = abs(landForce(st.land, o, TAU * k / 96));
      if (v > m) m = v;
    }
    st.land[o + 5] = 1 / m;
    st.Phi[c] = TAU * Math.random();
    // each chain's own slow wanderings: the pinning landscape slides a little, and the amplitude breathes
    const q = c * 8;
    st.mod[q] = 23 + 37 * Math.random();
    st.mod[q + 1] = TAU * Math.random();
    st.mod[q + 2] = 41 + 54 * Math.random();
    st.mod[q + 3] = TAU * Math.random();
    st.mod[q + 4] = 17 + 27 * Math.random();
    st.mod[q + 5] = TAU * Math.random();
    st.mod[q + 6] = 47 + 43 * Math.random();
    st.mod[q + 7] = TAU * Math.random();
  }
}
function landForce(l, o, p) {
  return sin(p - l[o]) + l[o + 1] * sin(2 * p - l[o + 2]) + l[o + 3] * sin(3 * p - l[o + 4]);
}

// ---- colour --------------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
function tone(v) {
  if (v <= 0.6) return Math.round(255 * (v < 0 ? 0 : v));
  return Math.round(255 * (0.6 + 0.2 * (1 - exp(-(v - 0.6) / 0.2))));
}

function gauss() {
  return (Math.random() + Math.random() + Math.random() - 1.5) * 2;
}

export function setup(params) {
  params.st = null;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 0.2, 1.2), cl(kv[3], 0, 1)];
}

// amplitude of the density wave: sqrt(1 - T / T_P), scaled so the bottom of the knob is 1
const ampOf = (T) => sqrt(max(0, 1 - T) / 0.8);

function initState(params, kv) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    t: 0, rest: 0,
    k: clampKnobs(kv), ks: clampKnobs(kv),
    Phi: f64(NC), nPhi: f64(NC), land: f64(NC * 6), chainPin: f64(NC), mod: f64(NC * 8), cam: f64(NC),
    site: f64(NCELL), th: f64(NCELL), ps: f64(NCELL), g: f64(NCELL),
    // crests counted at the two contacts of every chain: born at the left, lost at the right
    cntL: new Int32Array(NC), cntR: new Int32Array(NC), fl: f64(NC), fr: f64(NC),
    // what draw reads, filled at the end of every update
    pxPh: f64(NC * W), pxA: f64(NC * W), cph: f64(NCELL), q: Q0, tilt: 0, vm: 0, flA: 1,
    buf: new Float32Array(W * H * 3),
  };
  makeCrystal(st);
  for (let i = 0; i < NCELL; i++) st.g[i] = gauss();
  st.q = waveNumber(0);
  for (let c = 0; c < NC; c++) {
    st.cntL[c] = floor(st.Phi[c] / TAU);
    st.cntR[c] = floor((st.Phi[c] - st.q * 62) / TAU);
  }
  params.st = st;
  // the wave has already been sliding or sticking for half a minute at these knobs
  for (let n = 0; n < 30 / SUB; n++) step(st, SUB);
  prepare(st);
  return st;
}

// the wave has a small component across the chains too, so each chain's phase leans a little on its neighbour's: the stripes slant, and the lean wanders from left to right over minutes
const tiltNow = (t) => 0.8 * sin(TAU * t / 71 + 1.3) + 0.45 * sin(TAU * t / 113 + 4.2) + 0.25 * sin(TAU * t / 47 + 2.6);
// the wave number drifts a few percent over minutes
const waveNumber = (t) => Q0 * (1 + 0.045 * sin(TAU * t / 97 + 0.8) + 0.03 * sin(TAU * t / 151 + 3.1));

// the field in force: the knob with three slow independent sines, within 30 percent
function fieldNow(st, c) {
  const t = st.t;
  const w = 0.55 * sin(TAU * t / 37 + 0.7) + 0.3 * sin(TAU * t / 59 + 2.1) + 0.15 * sin(TAU * t / 101 + 4.0);
  const own = 0.2 * sin(TAU * t / (23 + 3.1 * c) + 1.9 * c);
  return st.ks[1] * (1 + 0.3 * w + own);
}

function step(st, d) {
  const ks = st.ks;
  const A = ampOf(ks[2]);
  const pa = 0.2 + 0.8 * A;
  const pscale = PIN0 * (0.36 + 0.64 * ks[3]) * pa;
  const nz = (0.4 + 0.6 * ks[2]) * sqrt(d);
  const Phi = st.Phi, nPhi = st.nPhi, kd = d / GAM;
  for (let c = 0; c < NC; c++) {
    const p = Phi[c], o = c * 6, q = c * 8;
    const sh = 1.0 * sin(TAU * st.t / st.mod[q] + st.mod[q + 1]) + 0.6 * sin(TAU * st.t / st.mod[q + 2] + st.mod[q + 3]);
    const pu = Phi[c > 0 ? c - 1 : c], pd = Phi[c < NC - 1 ? c + 1 : c];
    const f = fieldNow(st, c) - pscale * st.chainPin[c] * st.land[o + 5] * landForce(st.land, o, p - sh) + KY * (pu + pd - 2 * p);
    nPhi[c] = p + f * kd + nz * gauss();
  }
  let dm = 0;
  for (let c = 0; c < NC; c++) dm += nPhi[c] - Phi[c];
  st.vm += (abs(dm) / NC / d - st.vm) * (d / 1.5);
  st.Phi = nPhi;
  st.nPhi = Phi;
  st.t += d;
  st.q = waveNumber(st.t);
  // a crystal at rest keeps its stripes straight; the more it slides, the more they lean
  st.tilt = tiltNow(st.t) * (0.25 + 0.75 * sstep(0.4, 2.6, st.vm));
  // keep the numbers small: every chain moves by whole turns together
  let m = 0;
  for (let c = 0; c < NC; c++) m += st.Phi[c];
  const turns = Math.round(m / NC / TAU);
  if (turns !== 0) {
    for (let c = 0; c < NC; c++) { st.Phi[c] -= turns * TAU; st.cntL[c] -= turns; st.cntR[c] -= turns; }
  }
  // the wave bends where it crosses an impurity, then straightens: the local share of the pinning
  const dr = DRESS * (0.3 + 0.7 * ks[3]) * pa, ra = 1 - exp(-d / 0.12);
  for (let c = 0; c < NC; c++) {
    const o = c * NA, P = st.Phi[c];
    for (let n = 0; n < NA; n++) st.cph[o + n] = -dr * st.site[o + n] * sin(P - st.th[o + n]);
    for (let n = 0; n < NA; n++) {
      const tg = 0.25 * st.cph[o + (n > 0 ? n - 1 : n)] + 0.5 * st.cph[o + n] + 0.25 * st.cph[o + (n < NA - 1 ? n + 1 : n)];
      st.ps[o + n] += (tg - st.ps[o + n]) * ra;
    }
  }
  // a crest is born at the left contact when its phase passes a whole turn, and is lost at the right one
  const df = exp(-d / FLASH_TAU);
  for (let c = 0; c < NC; c++) {
    st.fl[c] *= df;
    st.fr[c] *= df;
    const lean = st.tilt * (c - 7.5);
    const pL = st.Phi[c] + lean + st.ps[c * NA], pR = st.Phi[c] + lean + st.ps[c * NA + NA - 1] - st.q * 62;
    if (pL > (st.cntL[c] + 1) * TAU) { st.cntL[c]++; st.fl[c] = 1; }
    else if (pL < st.cntL[c] * TAU - 0.6) st.cntL[c]--;
    if (pR > (st.cntR[c] + 1) * TAU) { st.cntR[c]++; st.fr[c] = 1; }
    else if (pR < st.cntR[c] * TAU - 0.6) st.cntR[c]--;
  }
  // short stretches of wave that come and go above the transition
  const a = d / 3, b = sqrt(2 * a);
  for (let i = 0; i < NCELL; i++) st.g[i] += -st.g[i] * a + b * gauss();
}

// the phase and the amplitude at every LED of every chain
function prepare(st) {
  const A = ampOf(st.ks[2]);
  st.flA = 0.25 + 0.75 * A;
  for (let c = 0; c < NC; c++) {
    const o = c * NA, q = c * 8;
    st.cam[c] = 1 + 0.22 * sin(TAU * st.t / st.mod[q + 4] + st.mod[q + 5]) + 0.12 * sin(TAU * st.t / st.mod[q + 6] + st.mod[q + 7]);
    for (let x = 0; x < W; x++) {
      const u = cl((x + 0.5 - SP / 2) / SP, 0, NA - 1);
      const i0 = min(floor(u), NA - 2), f = u - i0;
      st.pxPh[c * W + x] = st.Phi[c] + st.tilt * (c - 7.5) + st.ps[o + i0] * (1 - f) + st.ps[o + i0 + 1] * f;
      const g = st.g[o + i0] * (1 - f) + st.g[o + i0 + 1] * f;
      const am = max(A * st.cam[c] * (1 + 0.28 * cl(g, -1.5, 1.5)), 0.3 * min(abs(g), 1.5));
      // the eye reads the glow a little stronger than the amplitude: half the temperature range keeps a bright wave
      st.pxA[c * W + x] = am < 1 ? Math.pow(am, 0.75) : am;
    }
  }
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0.2, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.2);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  let rem = d + st.rest;
  while (rem >= SUB) {
    step(st, SUB);
    rem -= SUB;
  }
  st.rest = rem;
  prepare(st);
}

// ---- draw ---------------------------------------------------------------------
// weight of the glow on each of the eight rows of a chain: a dark gap above and below
const WROW = [0.1, 0.88, 1, 1, 1, 1, 0.88, 0.1];

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0.2, 0.06] }, params);
  const st = params.st;
  const hs = st.ks[0], q = st.q;
  const D = st.ks[3];
  const buf = st.buf;
  for (let y = 0; y < H; y++) {
    const r = y & 7;
    const cc = (y + 0.5 - 4) / PITCH;
    let c0 = floor(cc);
    const fy = cc - c0;
    let c1 = c0 + 1;
    if (c0 < 0) c0 = 0;
    if (c1 > NC - 1) c1 = NC - 1;
    if (c0 > NC - 1) c0 = NC - 1;
    if (c1 < 0) c1 = 0;
    const wr = WROW[r] * (r === 3 || r === 4 ? 0.82 : 1);
    const o0 = c0 * W, o1 = c1 * W;
    for (let x = 0; x < W; x++) {
      const ph = st.pxPh[o0 + x] * (1 - fy) + st.pxPh[o1 + x] * fy;
      const am = st.pxA[o0 + x] * (1 - fy) + st.pxA[o1 + x] * fy;
      const s = 0.5 + 0.5 * cos(q * x - ph);
      const s2 = s * s;
      const b = 0.75 * s2 * s + 0.25 * s2;
      // contact glow of a new crest
      const ch = (y >> 3);
      let fx = 0;
      if (x < 9) fx = st.flA * st.fl[ch] * exp(-x / 3.2);
      else if (x > 54) fx = 0.55 * st.flA * st.fr[ch] * exp(-(63 - x) / 3.2);
      const bb = am * b * (1 + 0.55 * fx) + 0.22 * fx * (0.4 + 0.6 * b);
      // value: bed to crest
      let v = 0.1 + 0.6 * bb;
      let h = 0.8 + 0.11 * min(bb, 1);
      let sat = 0.78;
      const rim = sstep(0.62, 1, bb);
      h += 0.045 * rim;
      sat -= 0.22 * rim;
      v += 0.1 * rim;
      hsv(h + hs, sat, v < 0.9 ? v : 0.9);
      const i3 = (y * W + x) * 3;
      buf[i3] = cr * wr;
      buf[i3 + 1] = cg * wr;
      buf[i3 + 2] = cb * wr;
    }
  }

  // impurity specks between the atoms, dark on the glow
  const dk = sstep(0.12, 0.5, D);
  if (dk > 0.01) {
    for (let c = 0; c < NC; c++) {
      for (let n = 0; n < NA - 1; n++) {
        const sv = st.site[c * NA + n] * st.chainPin[c];
        const e = cl((sv - 1.05) / 0.55, 0, 1) * dk;
        if (e < 0.05) continue;
        const f = 1 - 0.7 * e;
        for (let rr = 3; rr <= 4; rr++) {
          const o = ((c * PITCH + rr) * W + SP * n + 3) * 3;
          for (let k = 0; k < 6; k++) buf[o + k] *= f;
        }
      }
    }
  }

  // the atoms: pale 2 by 2 dots, moved by the Peierls distortion, shared between neighbouring LEDs
  hsv(0.74 + hs, 0.13, 0.72);
  const ar = cr, ag = cg, ab = cb;
  for (let c = 0; c < NC; c++) {
    for (let n = 0; n < NA; n++) {
      const i = c * NA + n;
      const x0 = SP * n + SP / 2;
      const gg = st.g[i];
      const am = max(ampOf(st.ks[2]) * st.cam[c] * (1 + 0.28 * cl(gg, -1.5, 1.5)), 0.3 * min(abs(gg), 1.5));
      const xc = x0 - U0 * am * sin(q * x0 - (st.Phi[c] + st.tilt * (c - 7.5) + st.ps[i]));
      const lo = xc - 1;
      const p0 = floor(lo);
      for (let p = p0; p <= p0 + 2; p++) {
        if (p < 0 || p >= W) continue;
        const w = max(0, min(p + 1, xc + 1) - max(p, lo));
        if (w <= 0) continue;
        for (let rr = 3; rr <= 4; rr++) {
          const o = ((c * PITCH + rr) * W + p) * 3;
          buf[o] += (ar - buf[o]) * w;
          buf[o + 1] += (ag - buf[o + 1]) * w;
          buf[o + 2] += (ab - buf[o + 2]) * w;
        }
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i3 = (y * W + x) * 3;
      display.setPixel(x, y, tone(buf[i3]), tone(buf[i3 + 1]), tone(buf[i3 + 2]));
    }
  }
}
