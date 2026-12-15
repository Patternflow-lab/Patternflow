// ===== Patternflow pattern =====
// Title:   Bounce Diagram
// Family:  bouncediagram
// Idea:    The lattice diagram of a mismatched transmission line, position across the panel and time running down it, where every jump the source makes sends a bright front zigzagging between the two ends and an impedance step in the line, splitting at the step into a reflected and a transmitted front, and the voltage on the line is a mosaic of flat teal and magenta cells that changes value exactly as a front crosses.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the lattice (bounce) diagram of reflections on a lossless line, fronts drawn as straight lines at the wave speed on a position and time plane (L. V. Bewley, Traveling Waves on Transmission Systems, 1933, and Louis Bergeron's graphical method for waves in pipes and lines, Du coup de belier en hydraulique au coup de foudre en electricite, 1950), with the reflection coefficient Gamma = (Z2 - Z1) / (Z2 + Z1) and the transmission 1 + Gamma at each change of impedance; pattern round 280
// Round:   280
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..4, Mismatch=-1..1, Pulses=-1..1
//
// Knob 1: Hue. Added to every hue, on top of a slow drift of up to 0.17 round the wheel and a lean of 0.1 across the width, both wandering on clocks of 91 to 211 s, so a scene never comes back in the same tint. At 0 a positive voltage is teal, a negative one magenta, the fronts are warm and cool white and the ground is ink navy. At 0.25 positive is violet and negative is orange; at 0.5 positive is red and negative is green; at 1 it is back where it started.
// Knob 2: Speed. 0.5 to 4, opening at 2. Rows of time a second, 6 x K: 3 at 0.5, 12 where it opens, 24 at 4. A front crosses the 64 LED line in 44 rows, so it takes 14.7 s at 0.5, 3.7 s at the opening and 1.8 s at 4, and it moves 1.45 LED a row.
// Knob 3: Mismatch. -1 to 1, opening at 0. How hard the two ends and the step in the line reflect, as a scale m = 0.1 + 0.9 u^0.85 with u = (K + 1) / 2: 0.1 at -1, 0.60 at the opening, 1 at 1. The source end and the load end reflect up to 0.86 m and the step up to 0.72 (0.4 + 0.6 m), so up to 0.52, 0.52 and 0.55 where it opens. Turning it rebuilds the whole picture under the new coefficients: at -1 the fronts hardly come back, at 1 the lattice fills with echoes.
// Knob 4: Pulses. -1 to 1, opening at 0.06. How often the source pulses: one in p of a stream of candidates a mean 5.3 rows apart, p = 0.16 x 3^u with u = (K + 1) / 2, so a mean of 33 rows between pulses at -1, 18.5 where it opens and 11 at 1. A pulse lasts 4.8 / p rows, never more than 16, times a draw between a quarter and one, never less than 2.5, so at 1 the pulses are also short and the mosaic turns to slivers.
//
// What the picture is. The line runs from the left edge, the source, to the right edge, the load, and an impedance step stands 21 to 28 or 36 to 43 LEDs from the source, a pick made when the pattern starts. Time runs down the panel and the newest row is at the bottom, so the picture climbs as it scrolls. A front is a straight line at 1.45 LED a row, going down to the right or down to the left. Between fronts the voltage on the line is flat, so the panel is a mosaic of parallelograms, triangles and diamonds whose colour is the sum of every wave that has passed: teal above zero, magenta below, ink navy at zero. A dim rule at each end and at the step shows the reflection coefficient there at that time, warm for positive and cool for negative.
// The model. A source with Thevenin reflection Gamma_s at x = 0, a load Gamma_L at x = 64 and a step rho at the junction, the three drifting slowly and independently through zero on clocks of 509 to 1740 rows, so the ends flip between open-like and short-like. Each edge of a source pulse launches a forward front of half its size. A front that arrives at an end returns as Gamma times itself. At the step a forward front of amplitude A leaves rho A behind and carries (1 + rho) A on; a backward one leaves -rho A and carries (1 - rho) A. Every front keeps its birth time, place and amplitude, so V(x, t) is the exact sum of the fronts that have passed x, and a coefficient that drifts changes only the fronts that arrive after it.
// What is exact and what is drawn. The superposition is exact. Each row is sampled three times and averaged to anti-alias the slanted edges, and a front is drawn as a short horizontal stroke of the length it travels in one sample, so it stays one unbroken line at this slope. Fronts under 0.008 are dropped and fronts under 0.06 are not drawn. The colour scale follows the running rms of the voltage, so a reverberant line at full mismatch keeps the same contrast as a quiet one.

const W = 64, H = 128;
const { floor, sin, exp, min, max, abs, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

const TR = 44;                  // rows a front takes to cross the whole line
const VEL = W / TR;             // LED a row
const SUB = 3;                  // samples a row
const KEEP = 0.008;             // fronts smaller than this are dropped
const WINDOW = H + 8;           // rows of history the panel can ask for
const RW = 0.8;                 // half width of a front, LED

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

const HZ = 600;                 // rows of history rebuilt when a knob moves
const MAXF = 1800;              // most fronts kept

export function setup(params) {
  const xj = Math.random() < 0.5 ? 21 + floor(Math.random() * 8) : 36 + floor(Math.random() * 8);
  const s = {
    xj,
    fr: [], pend: [], baseA: 0, baseB: 0,
    tau: 0, lastT: -HZ, pul: [], genT: -HZ - WMAX - 150, idx: 0, u0: Math.random(),
    mis: 0.68, p: 0.34, bm: -1, bp: -1, gt: 0, gain: 0,
    hp: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
    ph: [0, 1, 2, 3, 4, 5].map(() => Math.random() * TAU),
    k: null,
    vb: new Float32Array(H * W), rp: new Float32Array(H * W), rn: new Float32Array(H * W),
    dd: new Float32Array(W + 3), vt: new Float32Array(W + 3),
  };
  params.s = s;
  rebuild(s);
}

// ---- the three coefficients, drifting through zero on their own slow clocks ----
const cf = { gs: 0, gl: 0, rho: 0 };
function coefs(S, t) {
  const p = S.ph, m = S.mis;
  const a = 0.62 * sin(TAU * t / 1310 + p[0]) + 0.38 * sin(TAU * t / 577 + p[1]);
  const b = 0.62 * sin(TAU * t / 1740 + p[2]) + 0.38 * sin(TAU * t / 691 + p[3]);
  const c = 0.62 * sin(TAU * t / 1130 + p[4]) + 0.38 * sin(TAU * t / 509 + p[5]);
  cf.gs = 0.86 * m * tanh(2.4 * a);
  cf.gl = 0.86 * m * tanh(2.4 * b);
  cf.rho = 0.72 * (0.4 + 0.6 * m) * tanh(2.4 * c);
  return cf;
}

// ---- fronts: { tb, td, x0, dir, amp, sec, done } ----
function spawn(S, tb, x0, dir, amp, sec) {
  if (abs(amp) < KEEP || S.fr.length > MAXF) return;
  const xend = dir > 0 ? (sec === 0 ? S.xj : W) : sec === 0 ? 0 : S.xj;
  const f = { tb, td: tb + abs(xend - x0) / VEL, x0, dir, amp, sec, done: false };
  S.fr.push(f);
  S.pend.push(f);
}

// the source is a stream of rectangular pulses; a pulse is on when its draw is under p, so p thins them all at once,
// and the pulses get shorter as they get more frequent
const WMAX = 62;
function candidates(S) {
  while (S.genT < S.tau + 240) {
    S.genT += 2.5 - Math.log(1 - Math.random()) * 2.8;
    // the draw that decides whether a pulse is on walks the golden ratio round 0..1, so the pulses that are on stay evenly spread whatever p is
    S.idx++;
    const u = (S.u0 + S.idx * 0.6180339887 + 0.05 * Math.random()) % 1;
    // for stretches of a couple of minutes one polarity leads
    const pos = 0.5 + 0.38 * sin(TAU * S.genT / 1530 + S.ph[0] * 1.7);
    const a = (Math.random() < pos ? 1 : -1) * (0.45 + 0.55 * Math.random());
    S.pul.push({ t: S.genT, amp: 0.5 * a, u, wu: 0.25 + 0.75 * Math.random() });
  }
  const old = S.tau - HZ - WMAX - 20;
  let n = 0;
  while (n < S.pul.length && S.pul[n].t < old) n++;
  if (n > 0) S.pul.splice(0, n);
}

function advance(S) {
  candidates(S);
  const E = S.pul, w0 = cl(4.8 / S.p, 2.5, 16);
  let lo = 0, hi = E.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (E[m].t < S.lastT - WMAX) lo = m + 1; else hi = m; }
  for (let i = lo; i < E.length && E[i].t <= S.tau; i++) {
    const e = E[i];
    if (e.u >= S.p) continue;
    if (e.t > S.lastT) spawn(S, e.t, 0, 1, e.amp, 0);
    const tf = e.t + max(2.5, w0 * e.wu);
    if (tf > S.lastT && tf <= S.tau) spawn(S, tf, 0, 1, -e.amp, 0);
  }
  S.lastT = S.tau;
  // fronts that have reached an end or the step
  for (let again = true; again;) {
    again = false;
    for (let i = S.pend.length - 1; i >= 0; i--) {
      const f = S.pend[i];
      if (f.td > S.tau) continue;
      S.pend[i] = S.pend[S.pend.length - 1];
      S.pend.pop();
      f.done = true;
      again = true;
      const c = coefs(S, f.td);
      if (f.sec === 0 && f.dir > 0) {
        spawn(S, f.td, S.xj, -1, c.rho * f.amp, 0);
        spawn(S, f.td, S.xj, 1, (1 + c.rho) * f.amp, 1);
      } else if (f.sec === 1 && f.dir < 0) {
        spawn(S, f.td, S.xj, 1, -c.rho * f.amp, 1);
        spawn(S, f.td, S.xj, -1, (1 - c.rho) * f.amp, 0);
      } else if (f.sec === 0) {
        spawn(S, f.td, 0, 1, c.gs * f.amp, 0);
      } else {
        spawn(S, f.td, W, -1, c.gl * f.amp, 1);
      }
    }
  }
  // a front that finished before the oldest row on the panel is only a flat level now
  const old = S.tau - WINDOW - 2;
  for (let i = S.fr.length - 1; i >= 0; i--) {
    const f = S.fr[i];
    if (f.done && f.td < old) {
      if (f.sec === 0) S.baseA += f.amp; else S.baseB += f.amp;
      S.fr[i] = S.fr[S.fr.length - 1];
      S.fr.pop();
    }
  }
}

// the whole history again under the knobs as they stand, so a turn shows on every row at once
function rebuild(S) {
  S.fr.length = 0; S.pend.length = 0; S.baseA = 0; S.baseB = 0;
  S.lastT = S.tau - HZ;
  S.bm = S.mis; S.bp = S.p;
  advance(S);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  const k = S.k;
  S.mis = 0.1 + 0.9 * Math.pow(cl((k[2] + 1) / 2, 0, 1), 0.85);
  S.p = 0.16 * Math.pow(3.0, cl((k[3] + 1) / 2, 0, 1));
  S.tau += d * 6 * cl(k[1], 0.5, 4);
  S.gt += d;
  if (abs(S.mis - S.bm) > 0.003 || abs(S.p - S.bp) > 0.003) rebuild(S);
  else advance(S);
}

// one set of colours for each column: the tint also leans a little across the line, and the lean drifts
const PC = { pos: new Float32Array(W * 3), neg: new Float32Array(W * 3), gnd: new Float32Array(W * 3), ray: new Float32Array(W * 3), rayn: new Float32Array(W * 3) };
const TMP = [0, 0, 0];
function palette(hue, lean, ph) {
  for (let x = 0; x < W; x++) {
    const h = hue + lean * sin(TAU * x / W + ph);
    hsv(0.5 + h, 0.86, 1, TMP); PC.pos.set(TMP, x * 3);
    hsv(0.9 + h, 0.80, 1, TMP); PC.neg.set(TMP, x * 3);
    hsv(0.64 + h, 0.85, 1, TMP); PC.gnd.set(TMP, x * 3);
    hsv(0.11 + h, 0.30, 1, TMP); PC.ray.set(TMP, x * 3);
    hsv(0.56 + h, 0.28, 1, TMP); PC.rayn.set(TMP, x * 3);
  }
}

// the sum of every front that has passed each column at time t, added into row y with weight w
function sample(S, t, y, w, wgt) {
  const dd = S.dd, vt = S.vt, xj = S.xj;
  dd.fill(0); vt.fill(0);
  let bA = S.baseA, bB = S.baseB;
  const fr = S.fr;
  for (let i = 0; i < fr.length; i++) {
    const f = fr[i];
    if (f.tb > t) continue;
    if (t >= f.td) { if (f.sec === 0) bA += f.amp; else bB += f.amp; continue; }
    const p = f.x0 + f.dir * VEL * (t - f.tb);
    const sl = f.sec === 0 ? 0 : xj, sr = f.sec === 0 ? xj : W;
    if (f.dir > 0) {
      if (p > sl) {
        const c = floor(p);
        dd[sl] += f.amp;
        if (c >= sr) dd[sr] -= f.amp; else { dd[c] -= f.amp; vt[c] += f.amp * (p - c); }
      }
    } else if (p < sr) {
      const c = floor(p);
      vt[c] += f.amp * (min(c + 1, sr) - p);
      if (c + 1 < sr) { dd[c + 1] += f.amp; dd[sr] -= f.amp; }
    }
    // the front itself, a stroke as long as it travels in one sample
    const hw = VEL / (2 * SUB) + RW;
    const a = max(0, p - hw), b = min(W, p + hw);
    const am = abs(f.amp);
    const bright = am < 0.06 ? 0 : (0.2 + 0.8 * min(1, am / 0.6)) * min(1, (am - 0.06) / 0.07);
    const arr = f.amp > 0 ? S.rp : S.rn;
    for (let c = floor(a); c < b && c < W; c++) {
      const ov = min(c + 1, b) - max(c, a);
      if (ov > 0) arr[y * W + c] += bright * ov * (0.8 / (2 * RW)) * wgt;
    }
  }
  let run = 0;
  const vb = S.vb;
  for (let c = 0; c < W; c++) {
    run += dd[c];
    vb[y * W + c] += (run + vt[c] + (c < xj ? bA : bB)) * wgt;
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  // the colours wander a little round the wheel, so a scene never comes back in the same tint
  const hue = S.k[0] + 0.11 * sin(TAU * S.gt / 211 + S.hp[0]) + 0.06 * sin(TAU * S.gt / 97 + S.hp[1]);
  palette(hue, 0.1, TAU * S.gt / 137 + S.hp[2]);
  S.vb.fill(0); S.rp.fill(0); S.rn.fill(0);
  const wgt = 1 / SUB;
  for (let y = 0; y < H; y++) {
    for (let s = 0; s < SUB; s++) {
      const t = S.tau - (H - 1 - y) - 0.5 + (s + 0.5) / SUB - 0.5;
      sample(S, t, y, wgt, wgt);
    }
  }
  const { vb, rp, rn } = S;
  const xj = S.xj;
  let ss = 0;
  for (let i = 0; i < H * W; i++) ss += vb[i] * vb[i];
  const target = max(0.7, 2.4 * Math.sqrt(ss / (H * W)));
  S.gain = S.gain === 0 ? target : S.gain + (target - S.gain) * 0.05;
  for (let y = 0; y < H; y++) {
    const t = S.tau - (H - 1 - y) - 0.5;
    const cc = coefs(S, t);
    const gs = cc.gs, gl = cc.gl, rho = cc.rho;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = vb[i] / S.gain;
      const a = min(1, abs(v));
      const lv = 0.7 * Math.pow(a, 0.7);
      const x3 = x * 3, col = v >= 0 ? PC.pos : PC.neg;
      let r = PC.gnd[x3] * 0.13 + col[x3] * lv, g = PC.gnd[x3 + 1] * 0.13 + col[x3 + 1] * lv, b = PC.gnd[x3 + 2] * 0.13 + col[x3 + 2] * lv;
      let e = 0, ec = PC.pos, ex = x3;
      // the ends and the step, as dim rules whose strength is the coefficient at that time
      if (x === 0) { e = abs(gs); ec = gs > 0 ? PC.ray : PC.rayn; }
      else if (x === W - 1) { e = abs(gl); ec = gl > 0 ? PC.ray : PC.rayn; }
      else if (x === xj) { e = abs(rho); ec = rho > 0 ? PC.ray : PC.rayn; }
      if (e > 0) {
        const m = 0.55 * e;
        r = lerp(r, ec[ex], m); g = lerp(g, ec[ex + 1], m); b = lerp(b, ec[ex + 2], m);
      }
      const fp = min(1.4, rp[i]), fn = min(1.4, rn[i]);
      r += PC.ray[x3] * fp + PC.rayn[x3] * fn;
      g += PC.ray[x3 + 1] * fp + PC.rayn[x3 + 1] * fn;
      b += PC.ray[x3 + 2] * fp + PC.rayn[x3 + 2] * fn;
      r *= 255; g *= 255; b *= 255;
      if (r > 190) r = 190 + 65 * (1 - exp(-(r - 190) / 65));
      if (g > 190) g = 190 + 65 * (1 - exp(-(g - 190) / 65));
      if (b > 190) b = 190 + 65 * (1 - exp(-(b - 190) / 65));
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
