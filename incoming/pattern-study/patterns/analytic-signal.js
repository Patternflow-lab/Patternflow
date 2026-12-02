// ===== Patternflow pattern =====
// Title:   Analytic Signal
// Family:  analyticsignal
// Idea:    A real signal made of two slowly wandering tones and a faint sweeping third is lifted into the complex plane as z = x + iH[x], and time, laid down the panel, turns it into one glowing coil inside a glass sleeve whose radius is the envelope |z|, so that where the two tones beat the sleeve pinches to the axis, the phase slips by half a turn there and a gold spark marks the slip.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the analytic signal and instantaneous frequency (Dennis Gabor, 1946; Jean Ville, 1948), the Hilbert transform (David Hilbert, 1905), the Bedrosian theorem (Edward Bedrosian, 1963), from memory; pattern round 308
// Round:   310
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Ratio=0.15..1.15, Beat=0.4..1.4, Chirp=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel together: teal for the slow part of the signal, magenta for the fast part, gold for the slip and a dark indigo ground at 0.
// Knob 2: Ratio. 0.15 to 1.15, opening at the top. The size of the second tone against the first. Near 1 the two cancel at the beat and the coil is pulled through the axis with a half-turn slip, below 1 the first tone leads the winding, above it the second does and the coil turns the other way round the slip; at 0.15 it is a plain spring.
// Knob 3: Beat. 0.4 to 1.4, opening at the bottom. The gap between the two tones, so how often the sleeve swells and pinches: about 70 LEDs apart at 0.4, about 20 at 1.4, where the beat is faster than the winding.
// Knob 4: Chirp. -1 to 1, opening near 0. How hard the whole signal sweeps up and down in frequency, and which way, so the turns crowd together or spread apart as they run down the panel, and the third tone rides the coil as a ripple that grows with it.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, sqrt, sin, cos, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const SUB = 4;                       // samples a row, so a coil is a polyline of quarter-row steps
const VEL = 13;                      // rows a second: the panel holds about ten seconds of the signal
const LEAD = 3;                      // rows above the panel where new samples are made
const NR = (H + LEAD + 8) * SUB;     // samples kept
const CX = 31.5;                     // the axis
const REACH = 26;                    // the coil may swing this far from the axis
const ELEV = 0.28;                   // how far the near side of a turn is drawn below the far side, per LED of radius
const U1 = 0.031;                    // turns a row of the first tone
const D0 = 0.036;                    // turns a row of the gap, for a Beat of 1
const NP = W * H;

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// the colour of a frequency: slow turns are teal, fast ones magenta
const ULO = 0.028, UHI = 0.062;
let drift = 0;
const pal = (u) => 0.47 + drift + 0.41 * cl((u - ULO) / (UHI - ULO), 0, 1);

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function setup(params) {
  const f32 = (n) => new Float32Array(n);
  const st = {
    init: false, t: 0, acc: 0, n: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 1.15, 0.4, 0.06], ks: [0, 1.15, 0.4, 0.06],
    p1: 0, p2: 0, p3: 0, o: [0, 0, 0, 0, 0],
    // the ring of samples: cosine and sine of each tone's phase
    c1: f32(NR), s1: f32(NR), c2: f32(NR), s2: f32(NR), c3: f32(NR), s3: f32(NR),
  };
  st.p1 = rnd(st) * TAU; st.p2 = rnd(st) * TAU; st.p3 = rnd(st) * TAU;
  for (let i = 0; i < 5; i++) st.o[i] = rnd(st) * TAU;
  st.t = rnd(st) * 300;
  params.st = st;
}

// ---- the signal -------------------------------------------------------------
// Three tones, each a phase that grows a little with every sample. Their frequencies wander on slow sines whose
// rates (0.013, 0.019, 0.029, 0.037, 0.043, 0.053, 0.071 Hz) share no factor, so the same stretch of signal never comes twice.
function makeSample(st) {
  const t = st.t, o = st.o, beat = st.ks[2], chirp = st.ks[3];
  // the whole signal sweeps in pitch: a slow wave of the common factor, as deep as the chirp is hard
  const sw = 0.62 * sin(TAU * 0.043 * t + o[0]) + 0.38 * sin(TAU * 0.071 * t + o[1]);
  const g = 1 + 0.4 * chirp * sw;
  const u1 = U1 * (1 + 0.17 * sin(TAU * 0.037 * t + o[2]) + 0.3 * sin(TAU * 0.013 * t + o[4])) * g;
  const gap = D0 * beat * (1 + 0.32 * sin(TAU * 0.053 * t + o[3]) + 0.12 * sin(TAU * 0.071 * t + o[0]) + 0.3 * sin(TAU * 0.019 * t + o[1]));
  const u2 = u1 + gap * (0.5 + 0.5 * g);
  const u3 = (0.06 + 0.035 * chirp * sin(TAU * 0.029 * t + o[4])) * (1 + 0.3 * sin(TAU * 0.071 * t + o[2])) * g;
  const k = TAU / SUB;
  st.p1 = (st.p1 + k * u1) % TAU;
  st.p2 = (st.p2 + k * u2) % TAU;
  st.p3 = (st.p3 + k * u3) % TAU;
  // the tones also swell and fade a little, so a slip is deep at one beat and shallow at the next
  const m2 = 1 + 0.16 * sin(TAU * 0.023 * t + o[3]) + 0.05 * sin(TAU * 0.061 * t + o[1]);
  const m3 = 0.9 + 0.55 * sin(TAU * 0.017 * t + o[0]);
  const i = st.n % NR;
  st.c1[i] = cos(st.p1); st.s1[i] = sin(st.p1);
  st.c2[i] = m2 * cos(st.p2); st.s2[i] = m2 * sin(st.p2);
  st.c3[i] = m3 * cos(st.p3); st.s3[i] = m3 * sin(st.p3);
  st.n++;
  st.t += 1 / (SUB * VEL);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 1.15, 0.4, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.15, 1.15), cl(kv[2], 0.4, 1.4), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // the panel is already full of signal made at these knobs when the first frame comes
    for (let i = 0; i < NR + 400; i++) makeSample(st);
  }
  const a = 1 - exp(-d / 0.25);
  st.ks[0] = st.k[0];
  st.ks[1] = st.k[1];
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] += (st.k[3] - st.ks[3]) * a;
  st.acc += d;
  const h = 1 / (SUB * VEL);
  while (st.acc >= h) { st.acc -= h; makeSample(st); }
}

// ---- layers -----------------------------------------------------------------
// a layer keeps, for every LED, how much of it a stroke covers and in what colour
function layer() {
  return { a: new Float32Array(NP), r: new Float32Array(NP), g: new Float32Array(NP), b: new Float32Array(NP) };
}
const LB = layer(), LF = layer(), LL = layer();
const SR = new Float32Array(NP), SG = new Float32Array(NP), SB = new Float32Array(NP);
const TR = new Float32Array(NP), TG = new Float32Array(NP), TB = new Float32Array(NP);
const GR = new Float32Array(NP), GG = new Float32Array(NP), GB = new Float32Array(NP);

function clearLayer(l) { l.a.fill(0); }

// the stroke of a segment: full inside rad, a soft edge about a LED wide outside it. The strongest stroke on an LED
// keeps it, so joints and crossings of one layer do not add up.
function stroke(l, x0, y0, x1, y1, rad, w, r, g, b) {
  const lo = rad + 0.55;
  const xa = max(0, floor(min(x0, x1) - lo)), xb = min(W - 1, ceil(max(x0, x1) + lo));
  const ya = max(0, floor(min(y0, y1) - lo)), yb = min(H - 1, ceil(max(y0, y1) + lo));
  if (xa > xb || ya > yb) return;
  const ex = x1 - x0, ey = y1 - y0, e2 = ex * ex + ey * ey, ie = e2 > 1e-9 ? 1 / e2 : 0;
  const r0 = rad - 0.5, ri = 1 / (lo - r0);
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5 - y0;
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5 - x0;
      const t = cl((px * ex + py * ey) * ie, 0, 1);
      const dx = px - t * ex, dy = py - t * ey;
      const q = sqrt(dx * dx + dy * dy);
      if (q >= lo) continue;
      const u = cl((q - r0) * ri, 0, 1);
      const v = w * (1 - u * u * (3 - 2 * u));
      const o = y * W + x;
      if (v > l.a[o]) { l.a[o] = v; l.r[o] = r; l.g[o] = g; l.b[o] = b; }
    }
  }
}

// ---- draw -------------------------------------------------------------------
const XS = new Float32Array(NR), YS = new Float32Array(NR), SS = new Float32Array(NR), RS = new Float32Array(NR);
const US = new Float32Array(NR), AS = new Float32Array(NR), UR = new Float32Array(H + 2), RR = new Float32Array(H + 2);

const BW = [0.04, 0.09, 0.15, 0.2, 0.24, 0.2, 0.15, 0.09, 0.04];
const BT = new Float32Array(NP * 3);
function bloom(src, dst) {
  // src is the premultiplied tube; blur it across and then down
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -4; k <= 4; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < W) s += BW[k + 4] * src[y * W + xx];
      }
      BT[y * W + x] = s;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -4; k <= 4; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < H) s += BW[k + 4] * BT[yy * W + x];
      }
      dst[y * W + x] = s;
    }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.ks[0], ratio = st.ks[1];
  // the palette itself slides a little, over a minute or two, so the signal is never the same colour twice
  drift = 0.1 * sin(TAU * 0.0071 * st.t + st.o[2]) + 0.05 * sin(TAU * 0.0113 * st.t + st.o[4]);
  // and the glow round the coil swells and ebbs on its own slow beat
  const glow = 1 + 0.36 * sin(TAU * 0.0173 * st.t + st.o[0]) + 0.14 * sin(TAU * 0.0311 * st.t + st.o[3]);
  const elev = ELEV * (1 + 0.3 * sin(TAU * 0.0087 * st.t + st.o[1]));
  const A3 = 0.2;
  // the whole signal also swells and relaxes by a tenth, on a beat of its own
  const A = REACH / (1.3 + 1.1 * ratio) * (0.97 + 0.12 * sin(TAU * 0.0137 * st.t + st.o[3]) + 0.04 * sin(TAU * 0.0239 * st.t + st.o[1]));
  const y0 = -LEAD + st.acc * VEL;
  const JN = floor((H + LEAD + 4 - y0) * SUB);

  // the signal at every sample, newest first
  for (let j = 0; j < JN; j++) {
    const m = st.n - 1 - j, i = ((m % NR) + NR) % NR;
    const zr = st.c1[i] + ratio * st.c2[i] + A3 * st.c3[i];
    const zi = st.s1[i] + ratio * st.s2[i] + A3 * st.s3[i];
    const rho = sqrt(zr * zr + zi * zi);
    RS[j] = rho;
    AS[j] = atan2(zi, zr);
    SS[j] = zi / (rho + 1e-6);
    let x = A * zr;
    x = abs(x) > 24 ? (x > 0 ? 1 : -1) * (24 + 3 * Math.tanh((abs(x) - 24) / 3)) : x;
    XS[j] = CX + x;
    YS[j] = y0 + j / SUB + elev * A * zi;
  }
  // instantaneous frequency: how far the phase moved from the sample before, smoothed along the coil
  let us = 0.05;
  for (let j = JN - 2; j >= 0; j--) {
    let d = AS[j] - AS[j + 1];
    d -= TAU * Math.round(d / TAU);
    const u = cl(d * SUB / TAU, 0, 0.12);
    us += (u - us) * 0.28 * sstep(0.12, 0.5, min(RS[j], RS[j + 1]));
    US[j] = us;
  }
  US[JN - 1] = US[JN - 2];

  // ground
  hsv(0.64 + hue, 0.9, 0.095);
  const g0 = cr, g1 = cg, g2 = cb;
  for (let i = 0; i < NP; i++) { SR[i] = g0; SG[i] = g1; SB[i] = g2; }
  clearLayer(LB); clearLayer(LF); clearLayer(LL);

  // the envelope: the radius of the sleeve at each row, and the glass body inside it
  for (let y = 0; y <= H + 1; y++) {
    const f = (y - y0) * SUB, j = cl(floor(f), 0, JN - 2), q = cl(f - j, 0, 1);
    RR[y] = (RS[j] * (1 - q) + RS[j + 1] * q) * A;
    UR[y] = US[j] * (1 - q) + US[j + 1] * q;
  }
  for (let y = 0; y < H; y++) {
    const rad = (RR[y] + RR[y + 1]) * 0.5, uu = (UR[y] + UR[y + 1]) * 0.5;
    hsv(pal(uu) + hue, 0.7, 1);
    const x0 = max(0, floor(CX - rad - 2)), x1 = min(W - 1, ceil(CX + rad + 2));
    for (let x = x0; x <= x1; x++) {
      const q = (x + 0.5 - CX) / (rad + 0.3);
      const edge = 1 - sstep(0.92, 1.1, abs(q));
      const body = (0.2 + 0.8 * q * q) * edge * 0.3 * glow;
      const o = y * W + x;
      SR[o] += body * cr; SG[o] += body * cg; SB[o] += body * cb;
    }
  }
  for (let y = 0; y < H; y++) {
    const uu = UR[y];
    hsv(pal(uu) + hue, 0.75, 0.26);
    const ca = cr, cgg = cg, cbb = cb;
    stroke(LL, CX - RR[y], y, CX - RR[y + 1], y + 1, 0.8, 1, ca, cgg, cbb);
    stroke(LL, CX + RR[y], y, CX + RR[y + 1], y + 1, 0.8, 1, ca, cgg, cbb);
  }
  // the two shadows on the walls: the real part on the right, the imaginary part on the left
  const WA = 3.2 / (1.3 + 1.1 * ratio);
  for (let j = 0; j + SUB <= JN - 1; j += 2) {
    const ja = j, jb = j + 2;
    const m1 = st.n - 1 - ja, i1 = ((m1 % NR) + NR) % NR, m2 = st.n - 1 - jb, i2 = ((m2 % NR) + NR) % NR;
    const r1 = st.c1[i1] + ratio * st.c2[i1] + A3 * st.c3[i1], r2 = st.c1[i2] + ratio * st.c2[i2] + A3 * st.c3[i2];
    const q1 = st.s1[i1] + ratio * st.s2[i1] + A3 * st.s3[i1], q2 = st.s1[i2] + ratio * st.s2[i2] + A3 * st.s3[i2];
    const ya = y0 + ja / SUB, yb = y0 + jb / SUB;
    hsv(pal(US[ja]) + hue, 0.75, 0.3);
    stroke(LL, 60.4 + WA * r1, ya, 60.4 + WA * r2, yb, 0.75, 1, cr, cg, cb);
    stroke(LL, 3.6 + WA * q1, ya, 3.6 + WA * q2, yb, 0.75, 1, cr, cg, cb);
  }
  for (let i = 0; i < NP; i++) {
    const a = LL.a[i];
    if (a > 0) { SR[i] += a * LL.r[i]; SG[i] += a * LL.g[i]; SB[i] += a * LL.b[i]; }
  }

  // the coil: a tube two LEDs thick at its near side, thinner and dimmer round the back
  for (let j = 0; j < JN - 1; j++) {
    const sd = 0.5 * (SS[j] + SS[j + 1]);
    const near = sstep(-0.3, 0.3, sd);
    const depth = 0.5 + 0.5 * sd;
    const rad = 0.85 + 0.45 * depth;
    const u = 0.5 * (US[j] + US[j + 1]), rm = 0.5 * (RS[j] + RS[j + 1]);
    const h = pal(u) + hue;
    hsv(h, 0.68 - 0.1 * depth, 0.5 + 0.38 * depth);
    const wg = exp(-(rm / 0.42) * (rm / 0.42));
    if (wg > 0.02) {
      hsv(0.115 + hue, 0.8, 0.55 + 0.35 * depth);
      const gr = cr, gg = cg, gb = cb;
      hsv(h, 0.68 - 0.1 * depth, 0.5 + 0.38 * depth);
      cr += (gr - cr) * wg; cg += (gg - cg) * wg; cb += (gb - cb) * wg;
    }
    if (near < 1) stroke(LB, XS[j], YS[j], XS[j + 1], YS[j + 1], rad, 1 - near, cr, cg, cb);
    if (near > 0) stroke(LF, XS[j], YS[j], XS[j + 1], YS[j + 1], rad, near, cr, cg, cb);
  }
  for (let i = 0; i < NP; i++) {
    const ab = LB.a[i], af = LF.a[i];
    let r = SR[i], g = SG[i], b = SB[i];
    if (ab > 0) { r = r * (1 - ab) + LB.r[i] * ab; g = g * (1 - ab) + LB.g[i] * ab; b = b * (1 - ab) + LB.b[i] * ab; }
    // glow source: what the tube lays down, front over back
    let tr = ab > 0 ? LB.r[i] * ab : 0, tg = ab > 0 ? LB.g[i] * ab : 0, tb = ab > 0 ? LB.b[i] * ab : 0;
    if (af > 0) {
      r = r * (1 - af) + LF.r[i] * af; g = g * (1 - af) + LF.g[i] * af; b = b * (1 - af) + LF.b[i] * af;
      tr = tr * (1 - af) + LF.r[i] * af; tg = tg * (1 - af) + LF.g[i] * af; tb = tb * (1 - af) + LF.b[i] * af;
    }
    SR[i] = r; SG[i] = g; SB[i] = b;
    TR[i] = tr; TG[i] = tg; TB[i] = tb;
  }
  bloom(TR, GR); bloom(TG, GG); bloom(TB, GB);
  for (let i = 0; i < NP; i++) { SR[i] += 0.75 * glow * GR[i]; SG[i] += 0.75 * glow * GG[i]; SB[i] += 0.75 * glow * GB[i]; }

  // the slip: where the sleeve has pinched to the axis the phase turns by half a turn, and a gold spark sits there
  hsv(0.115 + hue, 0.85, 1);
  const gr = cr, gg = cg, gb = cb;
  for (let j = 6; j < JN - 7; j++) {
    const v = RS[j];
    if (v > 0.5) continue;
    let low = true;
    for (let k = -6; k <= 6; k++) if (RS[j + k] < v) { low = false; break; }
    if (!low) continue;
    const power = exp(-(v / 0.3) * (v / 0.3)) * (1 - 0.4 * sstep(0.8, 1.4, st.ks[2]));
    const x = XS[j], y = YS[j];
    const xa = max(0, floor(x - 11)), xb = min(W - 1, ceil(x + 11));
    const ya = max(0, floor(y - 11)), yb = min(H - 1, ceil(y + 11));
    for (let yy = ya; yy <= yb; yy++) {
      const dy = yy + 0.5 - y;
      for (let xx = xa; xx <= xb; xx++) {
        const dx = xx + 0.5 - x, r2 = dx * dx + dy * dy;
        const s = power * (0.55 * exp(-r2 / 3.6) + 0.2 * exp(-r2 / 22));
        if (s < 0.004) continue;
        const o = yy * W + xx;
        SR[o] += s * gr; SG[o] += s * gg; SB[o] += s * gb;
      }
    }
  }

  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, tone(SR[o]), tone(SG[o]), tone(SB[o]));
}

// a soft shoulder, so the brightest part saturates into its own colour near 200 and not into white
function tone(v) {
  if (v <= 0.62) return v <= 0 ? 0 : Math.round(255 * 0.62 * Math.pow(v / 0.62, 0.86));
  return Math.round(255 * (0.62 + 0.18 * (1 - exp(-(v - 0.62) / 0.18))));
}
