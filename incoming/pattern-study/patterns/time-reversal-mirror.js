// ===== Patternflow pattern =====
// Title:   Time-Reversal Mirror
// Family:  timereversal
// Idea:    A point gives off a ring, the transducers along the panel's edges light as it passes them, and a moment later they play what they heard backwards, last heard first, so that their wavelets close into an arc that collapses in a white flash on the very point the ring came from.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the time-reversal mirror of acoustics (Mathias Fink, around 1992, from memory), a wavefront as the sum of the wavelets of its sources (Christiaan Huygens, 1678, from memory), a wall of sources weighted by the cosine to its normal, as in Rayleigh's integral (from memory); simplified: no wave solver, every wavelet is a closed formula with the 1 / sqrt(r) falloff of a plane and no tail behind it, nothing reflects off the edges, the transducers replay a clean pulse at the recorded delay and strength and keep no waveform, and the field is summed on nodes 2 LED apart
// Round:   329
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..3, Wave=0..1, Aperture=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together. At 0 the outgoing crests are cyan, the incoming ones amber and the medium blue-violet; at 0.25 they are violet, green and crimson, at 0.5 red, blue and olive.
// Knob 2: Speed. 0.5 to 3, opening at 2. The units of shot time that pass in a second: the wave runs 21.33 LED a unit and the whole schedule runs on the same clock. At 2 a ring crosses the 128 LED of the panel in 3 s and a new shot starts every 1 to 1.85 s; at 0.5 the crossing takes 12 s, at 3 it takes 2 s.
// Knob 3: Wave. 0 to 1, opening at 0. The wavelength, 9 LED at 0 and 22 LED at 1, so a crest band is 4.5 to 11 LED wide. The spot a wave can be squeezed into is about half a wavelength, so the white focus grows from about 4 to about 10 LED across as the knob turns, and the wide bands are played 24% softer at 1.
// Knob 4: Aperture. -1 to 1, opening at 0.06. How far round the perimeter the mirror is populated, counted from the middle of the bottom edge: the bottom edge alone at -1, the bottom and both sides at 0.06, all four edges at 1, the last 12 LED of the row fading out. With the bottom edge alone the returning wave is a shallow arc that rises and only thickens near the source; with three edges it is a ring open at the top that closes to a round spot.
//
// The picture. A shot starts with a white flash at one to three points at least 12 LED from the edges. From each a
// cyan ring spreads at 21.33 LED a unit of shot time: a crest between two dark troughs, the pulse
//   w(u) = exp(-u^2 / (2 (0.5 L)^2)) cos(2 pi u / L),   u from -0.75 L to 0.75 L,   L the wavelength,
// drawn at sqrt(23 / (r + 3)) of full strength r LED from its point. Along the edges stand 72 transducers, blocks
// of 3 by 2 LED every 5 LED on the bottom and top and 2 by 3 LED every 5.17 LED up the sides. A block glows cyan
// while the ring passes it, stays a little brighter while it holds what it heard, and glows amber when it plays.
// The record window T is the longest path from a source to an element, plus 0.6 units. After a pause of 0.4 to
// 1.1 units the mirror replays: an element r LED from the source heard the pulse r / 21.33 units after the flash,
// so it plays it r / 21.33 units before the end of the replay, the far ones first. Every wavelet then reaches the
// source at the same instant, 2 T plus the pause after the flash, 4 to 7 s at Speed 2.
// The model. The incoming field at an LED is the sum over the elements of
//   g_i / sqrt(r_i + 3) * cos(angle to the wall's normal) / sqrt(d_i + 3) * w(c (t - t_i) - d_i),
// g_i the Aperture gain, r_i the distance element to source, d_i element to LED, t_i the firing time. The cosine
// is what keeps the arc the same strength all round and stops a wall from playing along itself. Between the
// transducers and at the ends of each edge sit 76 more elements, so the row is sampled every 2.5 LED, under half
// of 9 LED, and the wavelets leave the wall as one smooth front; past a wavelength of 13.5 LED the 72 carry the
// field alone. The sum is scaled so the crest at the focus stands at 28 (9 / L)^0.3 / sqrt(L) as long as the
// mirror spans 129 degrees seen from the source, and lower in proportion under that. At 9 LED that is about
// eleven times the strength of the arc when it is still 30 LED out, the gain a wave in a plane gets from
// closing in. Where the incoming crest passes a quarter of that height it leaves a white glow that fades in 0.7
// units and spreads as it fades, the flash at the focus. The wave runs through the focus and fades over the
// next 1.2 units.
// A faint dot marks each source from its flash until its wave has come back.
// How it is drawn. Both fields are summed on a grid of 36 by 68 nodes 2 LED apart, each wavelet over the rows
// and columns its annulus covers, from tables of distance and strength for every element and node, and are
// brought up to the LEDs by Catmull-Rom. Crests below a tenth of full strength are held dark.
// The clocks. Shots start 2 to 3.7 units apart, 74% with one source, 21% with two and 5% with three, the later
// sources of a shot up to 1.6 units late, so one or two rings are going out and one or two arcs coming in at
// any moment. The schedule is run for 26.8 units before the first frame. The medium is a base of 38 with 20
// lobes of sigma 11 to 24 LED, each on a path, a swell and a hue of its own with periods of 19 to 144 s, and a
// band of light 7 LED deep beside the populated part of the mirror. The cyan drifts by up to 0.036 of the wheel
// on 37.9 and 23.3 s, the amber by 0.03 on 53.3 and 31.1 s.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, round, random } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rnd = () => random();
const hyp = (a, b) => sqrt(a * a + b * b);

const OPEN = [0, 2, 0, 0.06];
const C0 = 21.33; // LED a unit of shot time; Speed is the units that pass in a second
const R0 = 3, AREF = sqrt(20 + R0);
const FOC = 28, SMIN = 0.45; // the focus peak is FOC / sqrt(lambda)
const PRE = 26.8; // units of shot time scheduled before the first frame

// ---- the field grid: a node every 2 LED, two spare columns and rows on each side
const GW = 36, GH = 68, GN = GW * GH;
const UO = new Float32Array(GN), UI = new Float32Array(GN), GL = new Float32Array(GN), GT = new Float32Array(GN);

// ---- the wavelet, by phase in cycles
const Q = 256, SPAN = 0.75, TABN = 2 * SPAN * Q, SIG2 = 2 * 0.5 * 0.5;
const WT = new Float32Array(TABN + 1);
for (let k = 0; k < TABN; k++) {
  const f = (k - TABN / 2) / Q;
  WT[k] = exp((-f * f) / SIG2) * cos(TAU * f);
}

// ---- the mirror: 12 transducers on the bottom edge, 24 up each side, 12 along the top. Elements 0 to 71
// are the transducers that are drawn; 72 to 147 sit between them and at the ends of each edge, so the row
// plays every 2.5 LED, under half the shortest wavelength.
const NT = 72, NE = 148;
const TX = new Float32Array(NE), TY = new Float32Array(NE), TS = new Float32Array(NE), TFAR = new Float32Array(NE);
const TNX = new Float32Array(NE), TNY = new Float32Array(NE);
const TMAP = new Uint8Array(N);
const TDA = new Float32Array(NE * GN * 2); // for each element and node: the distance, then the amplitude it plays there
const emit = (e, dx, dy) => {
  const d = hyp(dx, dy);
  return max(0, TNX[e] * dx + TNY[e] * dy) / max(d, 0.7) / sqrt(d + R0);
};
(function buildMirror() {
  let ne = NT;
  const put = (i, x, y, s, nx, ny) => {
    TX[i] = x; TY[i] = y; TS[i] = s; TNX[i] = nx; TNY[i] = ny;
  };
  const block = (i, bx, by, bw, bh) => {
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) TMAP[y * W + x] = i + 1;
  };
  for (let n = 0; n < 12; n++) {
    const x = 4.5 + 5 * n, d = abs(x - 32);
    put(n, x, 127, d, 0, -1);
    put(60 + n, x, 1, 192 - d, 0, 1);
    block(n, x - 1.5, 126, 3, 2);
    block(60 + n, x - 1.5, 0, 3, 2);
  }
  for (let n = 0; n <= 12; n++) {
    const x = 2 + 5 * n, d = abs(x - 32);
    put(ne++, x, 127, d, 0, -1);
    put(ne++, x, 1, 192 - d, 0, 1);
  }
  const P = 119 / 23;
  for (let n = 0; n < 24; n++) {
    const by = round(3 + n * P);
    put(12 + n, 1, by + 1.5, 158.5 - by, 1, 0);
    put(36 + n, 63, by + 1.5, 158.5 - by, -1, 0);
    block(12 + n, 0, by, 2, 3);
    block(36 + n, 62, by, 2, 3);
  }
  for (let n = 0; n <= 24; n++) {
    const y = 4.5 + (n - 0.5) * P;
    put(ne++, 1, y, 160 - y, 1, 0);
    put(ne++, 63, y, 160 - y, -1, 0);
  }
  for (let e = 0; e < NE; e++) {
    const o = e * GN * 2;
    for (let j = 0; j < GH; j++)
      for (let k = 0; k < GW; k++) {
        const dx = 2 * k - 3 - TX[e], dy = 2 * j - 3 - TY[e], q = o + 2 * (j * GW + k);
        TDA[q] = hyp(dx, dy);
        TDA[q + 1] = emit(e, dx, dy);
      }
    TFAR[e] = hyp(max(TX[e], W - TX[e]), max(TY[e], H - TY[e]));
  }
})();
const TG = new Float32Array(NE), TW = new Float32Array(NE), TREC = new Float32Array(NT), TFIRE = new Float32Array(NT), THOLD = new Float32Array(NT);

// ---- colours
const hsv = (h, s, v, out) => {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
};
const TQ = 64, KM = 4 * TQ;
const LC = new Float32Array(3 * (KM + 1)), LW = new Float32Array(3 * (KM + 1)), TMV = new Float32Array(KM + 1);
for (let k = 0; k <= KM; k++) {
  const v = 1 - exp((-1.05 * k) / TQ);
  TMV[k] = v * sm(0, 0.26, v); // a knee, so the faint spray between the fronts stays dark
}
const TCO = [0, 0, 0], TCI = [0, 0, 0], CBASE = [0, 0, 0], CMIR = [0, 0, 0], COOL = [0, 0, 0], WARM = [0, 0, 0], tmp = [0, 0, 0];
let palC = -9, palW = -9, HUE = 0, REACH = 154;
const ap = (s) => 1 - sm(REACH, REACH + 12, s);
function palette(hue, tr) {
  HUE = hue;
  const hc = hue + 0.485 + 0.022 * sin(tr * TAU / 37.9) + 0.014 * sin(tr * TAU / 23.3);
  const hw = hue + 0.1 + 0.018 * sin(tr * TAU / 53.3) + 0.012 * sin(tr * TAU / 31.1);
  if (abs(hc - palC) < 0.002 && abs(hw - palW) < 0.002) return;
  palC = hc; palW = hw;
  for (let k = 0; k <= KM; k++) {
    const v = TMV[k], wh = sm(0.6, 0.98, v);
    hsv(hc, 0.64 * (1 - wh), 1, tmp);
    LC[3 * k] = 255 * v * tmp[0]; LC[3 * k + 1] = 255 * v * tmp[1]; LC[3 * k + 2] = 255 * v * tmp[2];
    hsv(hw, 0.7 * (1 - wh), 1, tmp);
    LW[3 * k] = 255 * v * tmp[0]; LW[3 * k + 1] = 255 * v * tmp[1]; LW[3 * k + 2] = 255 * v * tmp[2];
  }
  hsv(hc + 0.07, 0.8, 22, TCO);
  hsv(hw - 0.09, 0.7, 24, TCI);
  hsv(hue + 0.7, 0.62, 38, CBASE);
  hsv(hue + 0.73, 0.4, 30, CMIR);
  hsv(hc, 0.5, 1, COOL);
  hsv(hw, 0.6, 1, WARM);
}

function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const sp = cl(kv[1] === undefined ? 2 : +kv[1], 0.5, 3);
  const wv = cl(+kv[2] || 0, 0, 1);
  const ap = cl(kv[3] === undefined ? 0.06 : +kv[3], -1, 1);
  return { hue, sp, lam: 9 + 13 * wv, reach: ap < 0.06 ? 26 + ((ap + 1) * 128) / 1.06 : 154 + ((ap - 0.06) * 46) / 0.94 };
}

// ---- shots
function newShot(st, t0) {
  const r = rnd(), ns = r < 0.74 ? 1 : r < 0.95 ? 2 : 3, src = [];
  let T = 0;
  for (let j = 0; j < ns; j++) {
    let x = 32, y = 64;
    for (let n = 0; n < 40; n++) {
      x = 12 + 40 * rnd();
      y = 12 + 104 * rnd();
      let ok = true;
      for (const o of src) if (hyp(x - o.x, y - o.y) < 42) ok = false;
      for (const o of st.last) if (hyp(x - o.x, y - o.y) < 24) ok = false;
      if (ok) break;
    }
    const s = { x, y, del: j ? 1.6 * rnd() : 0, te: 0, F: 0, far: hyp(max(x, W - x), max(y, H - y)), DA: new Float32Array(2 * GN), r: new Float32Array(NE), w: new Float32Array(NE), wc: new Float32Array(NE) };
    for (let q = 0; q < GH; q++)
      for (let k = 0; k < GW; k++) {
        const d = hyp(2 * k - 3 - x, 2 * q - 3 - y);
        s.DA[2 * (q * GW + k)] = d;
        s.DA[2 * (q * GW + k) + 1] = AREF / sqrt(d + R0);
      }
    for (let i = 0; i < NE; i++) {
      s.r[i] = hyp(TX[i] - x, TY[i] - y);
      s.w[i] = 1 / sqrt(s.r[i] + R0);
      s.wc[i] = s.w[i] * emit(i, x - TX[i], y - TY[i]);
      T = max(T, s.del + s.r[i] / C0);
    }
    src.push(s);
  }
  T += 0.6;
  const rs = t0 + T + 0.4 + 0.7 * rnd();
  for (const s of src) {
    s.te = t0 + s.del;
    s.F = rs + T - s.del;
  }
  st.last = src;
  st.shots.push({ t0, T, rs, src, amp: 0.85 + 0.3 * rnd(), end: rs + T + 2.2 });
}

function schedule(st) {
  while (st.ts >= st.next) {
    newShot(st, st.next);
    st.next += 2.0 + 1.7 * rnd();
  }
  if (st.shots.length && st.ts > st.shots[0].end) st.shots.shift();
}

function init() {
  const st = { tr: 0, ts: -PRE, next: -PRE + 0.5, dacc: 0, shots: [], last: [], lobes: [], kn: null };
  for (let k = 0; k < 20; k++) {
    st.lobes.push({
      sig: 11 + 13 * rnd(),
      wx: TAU / (37 + 61 * rnd()), wy: TAU / (43 + 67 * rnd()), wl: TAU / (19 + 53 * rnd()), wh: TAU / (61 + 83 * rnd()),
      px: TAU * rnd(), py: TAU * rnd(), pl: TAU * rnd(), ph: TAU * rnd(),
      ax: 26 + 22 * rnd(), ay: 58 + 30 * rnd(), lv: 0.5 + 0.5 * rnd(), hf: 0.26 * (rnd() - 0.5), hd: 0.08 * (rnd() - 0.5),
    });
  }
  for (; st.ts < 0; st.ts += 0.25) schedule(st);
  st.ts = 0;
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  if (!params.st) params.st = init();
  const st = params.st;
  st.kn = knobs(kv);
  const d = cl(dt || 0, 0, 0.1);
  st.tr += d;
  st.ts += d * st.kn.sp;
  st.dacc += d * st.kn.sp;
  schedule(st);
}

// ---- drawing
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
const FO = new Float32Array(N), FI = new Float32Array(N), FG = new Float32Array(N);
const FX = 17, FY = 33;
const MR = new Float32Array(FX * FY), MG = new Float32Array(FX * FY), MB = new Float32Array(FX * FY);
const TMPU = new Float32Array(GH * W);
const TCOL = new Float32Array(NT * 3);

// the medium: a base that is never black and 20 slow lobes, on nodes 4 LED apart
function medium(st) {
  const t = st.tr;
  MR.fill(0); MG.fill(0); MB.fill(0);
  for (const L of st.lobes) {
    const cx = 32 + L.ax * sin(L.wx * t + L.px), cy = 64 + L.ay * sin(L.wy * t + L.py);
    hsv(HUE + 0.72 + L.hf + L.hd * sin(L.wh * t + L.ph), 0.7, 74 * L.lv * (0.5 + 0.5 * sin(L.wl * t + L.pl)), tmp);
    const k = 1 / (2 * L.sig * L.sig);
    const x0 = max(0, floor((cx - 3 * L.sig) / 4)), x1 = min(FX - 1, ceil((cx + 3 * L.sig) / 4));
    const y0 = max(0, floor((cy - 3 * L.sig) / 4)), y1 = min(FY - 1, ceil((cy + 3 * L.sig) / 4));
    for (let y = y0; y <= y1; y++) {
      const dy = y * 4 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 4 - cx, w = exp(-(dx * dx + dy * dy) * k), i = y * FX + x;
        MR[i] += tmp[0] * w; MG[i] += tmp[1] * w; MB[i] += tmp[2] * w;
      }
    }
  }
  for (let i = 0; i < FX * FY; i++) {
    MR[i] = CBASE[0] + 66 * (1 - exp(-MR[i] / 66));
    MG[i] = CBASE[1] + 66 * (1 - exp(-MG[i] / 66));
    MB[i] = CBASE[2] + 66 * (1 - exp(-MB[i] / 66));
  }
  // the mirror lights the medium beside it, so the eye sees how far round the row is populated
  for (let j = 0; j < FY; j++) {
    const y = 4 * j, gs = ap(160 - y), eb = exp((y - 128) / 7), et = exp(-y / 7);
    for (let i = 0; i < FX; i++) {
      const x = 4 * i, d = abs(x - 32), q = j * FX + i;
      const gl = min(1.3, eb * ap(d) + et * ap(192 - d) + gs * (exp(-x / 7) + exp((x - 64) / 7)));
      MR[q] += gl * CMIR[0]; MG[q] += gl * CMIR[1]; MB[q] += gl * CMIR[2];
    }
  }
  for (let y = 0; y < H; y++) {
    const u = (y + 0.5) / 4, iy = cl(floor(u), 0, FY - 2), fy = u - iy;
    for (let x = 0; x < W; x++) {
      const v = (x + 0.5) / 4, ix = cl(floor(v), 0, FX - 2), fx = v - ix;
      const a = iy * FX + ix, b = a + 1, c = a + FX, d = c + 1;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy, p = y * W + x;
      R8[p] = MR[a] * w0 + MR[b] * w1 + MR[c] * w2 + MR[d] * w3;
      G8[p] = MG[a] * w0 + MG[b] * w1 + MG[c] * w2 + MG[d] * w3;
      B8[p] = MB[a] * w0 + MB[b] * w1 + MB[c] * w2 + MB[d] * w3;
    }
  }
}

// one wavelet of radius R about (cx, cy), added to U from a table of distance and amplitude pairs.
// Only the nodes inside the annulus R - L to R + L are visited, row by row.
function ring(U, DA, off, R, L, kq, gain, cx, cy) {
  const ro = R + L, ri = R - L, b = R * kq + TABN / 2;
  const j0 = max(0, floor((cy - ro + 3) / 2)), j1 = min(GH - 1, ceil((cy + ro + 3) / 2));
  for (let j = j0; j <= j1; j++) {
    const dy = abs(2 * j - 3 - cy), h2 = ro * ro - dy * dy;
    if (h2 <= 0) continue;
    const xo = sqrt(h2), row = j * GW;
    const a0 = max(0, floor((cx - xo + 3) / 2)), a1 = min(GW - 1, ceil((cx + xo + 3) / 2));
    let m0 = a1, m1 = a1 + 1;
    if (ri > dy + 2) {
      const xi = sqrt(ri * ri - dy * dy);
      m0 = min(a1, ceil((cx - xi + 3) / 2));
      m1 = max(a0, floor((cx + xi + 3) / 2));
    }
    for (let h = 0; h < 2; h++) {
      const e = row + (h ? a1 : m0);
      for (let p = row + (h ? m1 : a0), q = off + 2 * p; p <= e; p++, q += 2) {
        const k = (b - DA[q] * kq) | 0;
        if (k >= 0 && k < TABN) U[p] += gain * WT[k] * DA[q + 1];
      }
    }
  }
}

// a grid field brought up to the LEDs, Catmull-Rom along x and then along y
const CA = -0.0234375, CB = 0.2265625, CC = 0.8671875, CD = -0.0703125;
function upsample(src, dst) {
  for (let j = 0; j < GH; j++) {
    let q = j * GW, o = j * W;
    for (let a = 0; a < 32; a++, q++, o += 2) {
      const s0 = src[q], s1 = src[q + 1], s2 = src[q + 2], s3 = src[q + 3], s4 = src[q + 4];
      TMPU[o] = CA * s0 + CB * s1 + CC * s2 + CD * s3;
      TMPU[o + 1] = CD * s1 + CC * s2 + CB * s3 + CA * s4;
    }
  }
  for (let b = 0; b < 64; b++) {
    const q = b * W, o = 2 * b * W;
    for (let x = 0; x < W; x++) {
      const s0 = TMPU[q + x], s1 = TMPU[q + W + x], s2 = TMPU[q + 2 * W + x], s3 = TMPU[q + 3 * W + x], s4 = TMPU[q + 4 * W + x];
      dst[o + x] = CA * s0 + CB * s1 + CC * s2 + CD * s3;
      dst[o + W + x] = CD * s1 + CC * s2 + CB * s3 + CA * s4;
    }
  }
}

function blob(x, y, sig, r, g, b) {
  const k = 1 / (2 * sig * sig), rad = ceil(3 * sig);
  const x0 = max(0, floor(x - rad)), x1 = min(W - 1, ceil(x + rad)), y0 = max(0, floor(y - rad)), y1 = min(H - 1, ceil(y + rad));
  for (let py = y0; py <= y1; py++)
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y, w = exp(-(dx * dx + dy * dy) * k), p = py * W + px;
      R8[p] += r * w; G8[p] += g * w; B8[p] += b * w;
    }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st, kn = st.kn, ts = st.ts, lam = kn.lam, kq = Q / lam, L = SPAN * lam;
  const soft = (9 / lam) ** 0.3, foc = (FOC * soft) / sqrt(lam); // a wide band carries more light, so it is played softer
  REACH = kn.reach;
  palette(kn.hue, st.tr);
  medium(st);
  // past a wavelength of 13.5 LED the 72 drawn transducers carry the field alone, at twice the weight
  const ws = 1 - sm(11.5, 13.5, lam);
  for (let i = 0; i < NE; i++) {
    TG[i] = ap(TS[i]);
    TW[i] = TG[i] * (i < NT ? 2 - ws : ws);
  }
  UO.fill(0); UI.fill(0); TREC.fill(0); TFIRE.fill(0); THOLD.fill(0);
  for (const sh of st.shots)
    for (const s of sh.src) {
      const R = C0 * (ts - s.te);
      if (R > -L && R - L < s.far) ring(UO, s.DA, 0, R, L, kq, sh.amp * soft, s.x, s.y);
      const fade = 1 - sm(s.F + 0.15, s.F + 1.3, ts), playing = ts > sh.rs - 2 && fade > 0;
      let sum = 0;
      for (let i = 0; i < NE; i++) sum += TW[i] * s.wc[i];
      const nrm = (foc * sh.amp * fade) / max(sum, 2 * SMIN);
      for (let i = 0; i < NE; i++) {
        const g = TG[i], gw = TW[i];
        if (g < 0.01) continue;
        const f = (R - s.r[i]) / lam, Ri = C0 * (ts - s.F) + s.r[i];
        if (i < NT) {
          if (f > -1 && f < 1) TREC[i] += g * exp(-f * f * 6) * min(1, 1.5 * AREF * s.w[i]);
          if (f > 0 && Ri < 0) THOLD[i] += g;
        }
        if (!playing || gw < 0.01 || Ri <= -L || Ri - L >= TFAR[i]) continue;
        ring(UI, TDA, i * GN * 2, Ri, L, kq, nrm * gw * s.w[i], TX[i], TY[i]);
        const fi = Ri / lam;
        if (i < NT && fi < 1) TFIRE[i] += g * fade * exp(-fi * fi * 6);
      }
      // the source: a flash when it emits, then a faint mark that waits for the wave to come back
      const a = ts - s.te;
      if (a > -0.4 && ts < s.F + 1.5) {
        const fl = a < 0 ? exp(a / 0.12) : exp(-a / 0.8), mk = sm(-0.2, 0.6, a) * (1 - sm(s.F, s.F + 1.5, ts));
        if (fl > 0.01) {
          blob(s.x, s.y, 1.9, 225 * fl, 235 * fl, 245 * fl);
          blob(s.x, s.y, 4.2, 60 * fl * COOL[0], 60 * fl * COOL[1], 60 * fl * COOL[2]);
        }
        blob(s.x, s.y, 1.5, 34 * mk, 38 * mk, 46 * mk);
      }
    }
  // the focus leaves a glow where the incoming crest stood highest
  const dec = exp(-st.dacc / 0.7), add = st.dacc * 200, kd = min(0.1, st.dacc * 1.4);
  st.dacc = 0;
  for (let j = 1; j < GH - 1; j++)
    for (let p = j * GW + 1, e = p + GW - 2; p < e; p++) GT[p] = GL[p] + kd * (GL[p - 1] + GL[p + 1] + GL[p - GW] + GL[p + GW] - 4 * GL[p]);
  for (let p = 0; p < GN; p++) {
    const u = UI[p] / foc - 0.26;
    GL[p] = min(8, GT[p] * dec + (u > 0 ? add * u * u : 0));
  }
  upsample(UO, FO);
  upsample(UI, FI);
  upsample(GL, FG);
  for (let i = 0; i < NT; i++) {
    const g = TG[i], bs = 30 + 62 * g + 24 * min(2, THOLD[i]), rc = 215 * min(1, TREC[i]), fr = 235 * min(1, TFIRE[i]);
    TCOL[3 * i] = bs * 0.7 + rc * COOL[0] + fr * WARM[0];
    TCOL[3 * i + 1] = bs * 0.68 + rc * COOL[1] + fr * WARM[1];
    TCOL[3 * i + 2] = bs + rc * COOL[2] + fr * WARM[2];
  }
  for (let p = 0; p < N; p++) {
    let r = R8[p], g = G8[p], b = B8[p];
    const ti = TMAP[p];
    if (ti) {
      r = TCOL[3 * ti - 3]; g = TCOL[3 * ti - 2]; b = TCOL[3 * ti - 1];
    } else {
      const uo = FO[p], ui = FI[p];
      let dk = 1, ar = 0, ag = 0, ab = 0;
      if (uo > 0) {
        const j = min(KM, (uo * TQ) | 0), k = 3 * j;
        dk -= 0.4 * TMV[j]; ar = LC[k]; ag = LC[k + 1]; ab = LC[k + 2];
      } else {
        const v = TMV[min(KM, (-uo * TQ) | 0)];
        dk -= 0.55 * v; ar = v * TCO[0]; ag = v * TCO[1]; ab = v * TCO[2];
      }
      if (ui > 0) {
        const j = min(KM, (ui * TQ) | 0), k = 3 * j;
        dk -= 0.55 * TMV[j]; ar += LW[k]; ag += LW[k + 1]; ab += LW[k + 2];
      } else {
        const v = TMV[min(KM, (-ui * TQ) | 0)];
        dk -= 0.55 * v; ar += v * TCI[0]; ag += v * TCI[1]; ab += v * TCI[2];
      }
      if (dk < 0.3) dk = 0.3;
      const gl = FG[p] > 0.003 ? 1 - exp(-FG[p]) : 0, g2 = gl * gl;
      r = r * dk + ar + 250 * gl; g = g * dk + ag + 195 * gl + 40 * g2; b = b * dk + ab + 170 * gl + 55 * g2;
    }
    const mx = max(r, g, b);
    if (mx > 215) {
      const k = (215 + 40 * (1 - exp(-(mx - 215) / 40))) / mx;
      r *= k; g *= k; b *= k;
    }
    display.setPixel(p % W, (p / W) | 0, r | 0, g | 0, b | 0);
  }
}
