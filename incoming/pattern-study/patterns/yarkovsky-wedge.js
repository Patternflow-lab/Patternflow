// ===== Patternflow pattern =====
// Title:   Yarkovsky Wedge
// Family:  yarkovsky
// Idea:    Asteroid families are born in a flash and drift apart by the Yarkovsky effect, each fragment sliding along the semi-major axis at a speed set by its size and the tilt of its spin, so a family opens into a V that widens toward the small fragments, its colour flipping from amber to cyan when the spin tips over, until a resonance band eats one wing and the family thins out and a new one is born elsewhere.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Yarkovsky effect, a sunlit asteroid re-radiating its heat late so that a small thrust along its orbit grows or shrinks the semi-major axis (I. O. Yarkovsky, early 1900s; the modern theory of D. Vokrouhlicky, W. F. Bottke and others, from memory); the drift rate da/dt proportional to cos(obliquity) / D, prograde spinners spiralling out and retrograde ones in; the V-shaped collisional family in semi-major axis against 1/D (M. Spoto, A. Milani and Z. Knezevic 2015, from memory); the YORP effect that drives the spin axis toward 0 or 180 degrees and sometimes flips it (D. P. Rubincam 2000); the mean-motion and secular resonances that clear the gaps in the belt (D. Kirkwood 1866, J. Wisdom 1982, from memory); simplified: the drift speed is a fixed constant times cos(obliquity) over D, the spin flips are a Poisson clock per fragment, and a resonance is a band that removes a fragment with some probability the moment it enters, not an integrated orbit
// Round:   326
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drift=1.4..3, YORP=-1..1, Resonance=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel with its brightness kept; at 0 a prograde fragment is amber, a retrograde one cyan, one caught mid-flip cream, a birth flash warm white and the sky deep indigo.
// Knob 2: Drift. 1.4 to 3, opening at 2. The strength of the thrust and the clock of every family with it: at 3 the arms of a V run 1.5 times as fast as at the opening and a family ages 1.33 times as fast, at 1.4 they run at seven tenths and age at 0.78.
// Knob 3: YORP. -1 to 1, opening at 0. How often a fragment's spin tips over, about 0.0035 a second for one half way up the V at 0, a quarter of that at -1 and four times that at 1. Low, the arms stay straight and keep their amber and cyan; high, fragments change colour and turn back half way along and the V blurs into a cloud round its vertex.
// Knob 4: Resonance. -1 to 1, opening near 0. The strength of the five resonance bands: the chance that a fragment entering one is thrown into chaos and removed is about 0.03 at -1, a quarter at the opening and a half at 1, and the bands themselves go from faint to a clear violet in step.
//
// The picture. The horizontal axis is the semi-major axis a, 2.0 to 3.36 AU over the 64 LED of the
// panel; the vertical axis is 1/D, the biggest bodies at the bottom and the smallest fragments at
// the top. Three to five families are alive at once, a new one being born whenever fewer than three
// are in the first 70 % of their life, each of 100 to 140 fragments drawn as a blob about 2 LED across
// with a short tail along its drift. The parent body is the biggest blob and the vertex of the V.
// A fragment moves along a at
//   da/dt = KD m s v,   v = 1/D scaled to 0..1,   s = cos(obliquity) in -1..1,
// with m the Drift knob over 2, so at height v the arms stand at KD m v t from where the family was
// born: a V whose edges are the fragments with s near +1 (amber, drifting out) and near -1 (cyan,
// drifting in). A fragment has a spin clock of its own that tips s to the other sign at random,
// faster the smaller the fragment (with v squared) and the higher the YORP knob. The spin turns over
// in about two seconds, and in that time the drift slows, stops and reverses and the colour goes
// through cream. A family leans its own way, in its share of prograde fragments, the slope of each
// arm and the height of its vertex, so no two Vs match. A faint periwinkle wedge fills the space
// between the arms. At birth the vertex flares for 1.2 s and the fragments burst out of it over
// 3 to 13 s; at the end each fragment fades at a moment of its own, spread over a third of the life.
// Five resonance bands stand at 2.10, 2.50 (3:1), 2.82 (5:2), 2.96 (7:3) and 3.27 AU (2:1), 2 to 3
// LED wide, each breathing on a period of its own, 41 to 113 s. A fragment that enters one is, with
// the probability the Resonance knob sets, thrown into chaos: it jitters and flares for a second or
// two and is gone, and the band lights at the height where it went. A family is born at least five
// LED from every band and, when there is room, twelve from the others, two to six seconds after the
// last birth. Fragments that drift off the side of the panel are gone. No clock in the file is
// shared, so the picture does not come round.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, log, pow } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const rnd = () => Math.random();
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const OPEN = [0, 2, 0, 0.06];
const NFRESH = 3; // families in the first 70 % of their life; the ones going come on top
const YB = 121, YT = 4; // screen rows of v = 0 (the biggest) and v = 1 (the smallest)
const KD = 1.3; // LED a second at the top of a V whose slope is 1, Drift 2
const A0 = 2.0, ALED = 47; // LED per AU
const PRERUN = 150; // seconds run before the first frame
const BANDS = [
  { a: 2.1, w: 3.0, per: 41, ph: 0 },
  { a: 2.5, w: 3.0, per: 57, ph: 0 },
  { a: 2.82, w: 2.2, per: 73, ph: 0 },
  { a: 2.96, w: 2.0, per: 91, ph: 0 },
  { a: 3.27, w: 2.8, per: 113, ph: 0 },
];
const NB = BANDS.length;
for (const b of BANDS) {
  b.x = (b.a - A0) * ALED;
  b.gl = new Float32Array(H);
  b.str = 1;
  b.pr = new Float32Array(W);
}

// ---- colours (Hue turns them all round the wheel, luma kept) ------------------------------
const BG_TOP = [9, 12, 52];
const BG_BOT = [14, 16, 66];
const BAND_C = [24, 17, 54];
const AMBER = [255, 150, 26];
const CYAN = [34, 200, 238];
const CREAM = [255, 238, 205];
const FLASH = [255, 232, 196];
const SPARK = [196, 232, 255];
const TINT = [40, 52, 150]; // the wedge, a lighter indigo than the sky
const RIM = [120, 150, 255]; // its two edges, pale periwinkle

let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = 0.299 + 0.956 * ri0 + 0.621 * rq0; m01 = 0.587 + 0.956 * ri1 + 0.621 * rq1; m02 = 0.114 + 0.956 * ri2 + 0.621 * rq2;
  m10 = 0.299 - 0.272 * ri0 - 0.647 * rq0; m11 = 0.587 - 0.272 * ri1 - 0.647 * rq1; m12 = 0.114 - 0.272 * ri2 - 0.647 * rq2;
  m20 = 0.299 - 1.106 * ri0 + 1.703 * rq0; m21 = 0.587 - 1.106 * ri1 + 1.703 * rq1; m22 = 0.114 - 1.106 * ri2 + 1.703 * rq2;
}
const rot = (v) => [
  cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255),
  cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255),
  cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255),
];
let P = null;
function buildPalette(h) {
  setHue(h);
  P = {
    top: rot(BG_TOP), bot: rot(BG_BOT), band: rot(BAND_C), amber: rot(AMBER), cyan: rot(CYAN),
    cream: rot(CREAM), flash: rot(FLASH), spark: rot(SPARK), tint: rot(TINT), rim: rot(RIM),
  };
}

// ---- families and fragments -----------------------------------------------------------------
function newFamily(st) {
  // a birth place: anywhere from 10 to 54, at least five LED from every band and, if it can
  // be had in a few tries, twelve from the families still young
  let bx = 32, bs = -1;
  for (let k = 0; k < 24; k++) {
    const x = 10 + 44 * rnd();
    let dm = 30, bm = 30;
    for (const f of st.fams) if (f.age < f.life * 0.7) dm = min(dm, abs(f.x0 - x));
    for (const b of BANDS) bm = min(bm, abs(b.x - x));
    if (bm < 5) continue;
    if (dm >= 12) { bx = x; break; }
    if (dm > bs) { bs = dm; bx = x; }
  }
  // bias: the share of fragments that start prograde; life: seconds on the family clock; vmax: the
  // 1/D of its smallest fragment, v0 that of its biggest (0 puts the vertex on the bottom edge);
  // kl and kr: the slopes of the two arms; br: brightness; yk: how readily its spins flip
  const f = {
    x0: bx, age: 0, real: 0, D: 0, ps: [], bias: 0.2 + 0.6 * rnd(),
    life: 40 + 30 * rnd(),
    vmax: 0.75 + 0.25 * rnd(),
    v0: rnd() < 0.5 ? 0 : 0.08 + 0.2 * rnd(),
    kl: 0.45 + 1.15 * rnd(), kr: 0.45 + 1.15 * rnd(),
    br: 0.85 + 0.4 * rnd(), yk: 0.5 + 1.3 * rnd(),
  };
  f.yp = YB - max(0.02, f.v0) * (YB - YT);
  const n = 100 + floor(40 * rnd());
  for (let k = 0; k < n; k++) {
    const v = k === 0 ? max(0.02, f.v0) : f.v0 + 0.04 + (f.vmax - f.v0 - 0.04) * pow(rnd(), 0.8);
    const sg = rnd() < f.bias ? 1 : -1;
    const mag = k === 0 ? 0.3 : rnd() < 0.78 ? 1 - 0.28 * rnd() * rnd() : 0.15 + 0.7 * rnd();
    const tb = 3 + 10 * rnd();
    f.ps.push({
      v, s: sg * mag, tg: sg * (0.7 + 0.3 * rnd()), xd: 0, dx0: (rnd() - 0.5) * (2 + 8 * v), bj: (rnd() - 0.5) * 12, by: (rnd() - 0.5) * 14,
      fl: -log(1 - rnd() * 0.999), tb, t: 0, die: f.life * (0.7 + 0.4 * rnd()), inb: 0, sc: 0,
      jx: 0, jy: 0, jt: 0, wp: 6 + 14 * rnd(), wph: TAU * rnd(), tw: 5 + 9 * rnd(), twph: TAU * rnd(),
      big: k === 0,
    });
  }
  st.flashes.push({ x: bx, y: f.yp, t: 0 });
  return f;
}

function advanceParticles(st, kn, dt) {
  const m = kn.m, fc = pow(m, 0.7), yr = 0.004 * kn.yorp;
  const pk = 0.03 + 0.55 * pow(kn.res, 1.3);
  const kt = 1 - exp(-dt / 2.2);
  for (const f of st.fams) {
    f.age += dt * fc;
    f.real += dt;
    f.D += KD * m * dt;
    const ps = f.ps;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.t += dt;
      if (p.sc > 0) {
        p.sc -= dt;
        p.jt -= dt;
        if (p.jt <= 0) { p.jt = 0.05 + 0.08 * rnd(); p.jx = (rnd() - 0.5) * 3.4; p.jy = (rnd() - 0.5) * 2.6; }
        if (p.sc <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      } else {
        p.fl -= dt * yr * f.yk * (0.35 + 1.65 * p.v * p.v);
        if (p.fl <= 0) {
          p.fl = -log(1 - rnd() * 0.999);
          p.tg = (p.tg > 0 ? -1 : 1) * (0.65 + 0.35 * rnd());
        }
      }
      p.s += (p.tg - p.s) * kt;
      p.xd += p.s * KD * (p.s > 0 ? f.kr : f.kl) * m * p.v * dt;
      const x = f.x0 + p.dx0 + p.xd;
      if (x < -6 || x > 70 || f.age > p.die + 9) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      if (p.sc <= 0 && p.t > p.tb) {
        for (let b = 0; b < NB; b++) {
          const B = BANDS[b], inside = abs(x - B.x) < B.w * 0.5, bit = 1 << b;
          if (inside) {
            if (!(p.inb & bit)) {
              p.inb |= bit;
              if (rnd() < pk * B.str) {
                p.sc = 0.7 + 1.2 * rnd();
                p.jt = 0;
                const y = YB - p.v * (YB - YT);
                const gl = B.gl;
                for (let yy = max(0, floor(y) - 4); yy <= min(H - 1, floor(y) + 4); yy++) gl[yy] = min(1.4, gl[yy] + 0.7 * exp(-((yy - y) * (yy - y)) / 5));
              }
            }
          } else p.inb &= ~bit;
        }
      }
    }
  }
}

function advance(st, kn, dt) {
  st.t += dt;
  for (let b = 0; b < NB; b++) {
    const B = BANDS[b];
    B.str = 0.82 + 0.18 * sin((TAU * st.t) / B.per + B.ph);
    const k = exp(-dt / 1.1), gl = B.gl;
    for (let y = 0; y < H; y++) gl[y] *= k;
  }
  advanceParticles(st, kn, dt);
  for (const e of st.flashes) e.t += dt;
  while (st.flashes.length && st.flashes[0].t > 1.2) st.flashes.shift();
  // a family is done when its fragments are gone or its life is spent; a new one is born
  // whenever fewer than NFRESH families are still in the first 70 % of their life
  let fresh = 0;
  for (let i = st.fams.length - 1; i >= 0; i--) {
    const f = st.fams[i];
    if ((f.ps.length < 5 && f.age > 10) || f.age > f.life * 1.15 + 14) st.fams.splice(i, 1);
    else if (f.age < f.life * 0.7) fresh++;
  }
  st.wait -= dt;
  if (fresh < NFRESH && st.wait <= 0) {
    st.fams.push(newFamily(st));
    st.wait = 2 + 4 * rnd();
  }
}

function initState(kn) {
  const st = { t: 0, fams: [], flashes: [], wait: 0, hue: -1, kn };
  for (const b of BANDS) {
    b.ph = TAU * rnd();
    b.gl.fill(0);
  }
  for (let s = 0; s < PRERUN * 10; s++) advance(st, kn, 0.1);
  st.flashes.length = 0;
  return st;
}

// ---- knobs and the update -------------------------------------------------------------------
function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const dr = cl(kv[1] === undefined ? 2 : +kv[1], 1.4, 3);
  const yo = cl(+kv[2] || 0, -1, 1);
  const re = cl(+kv[3] || 0, -1, 1);
  return { hue, m: dr / 2, yorp: pow(4, yo), res: 0.5 + 0.5 * re };
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  if (abs(kn.hue - st.hue) > 0.001) {
    buildPalette(kn.hue);
    st.hue = kn.hue;
  }
  let left = cl(dt || 0, 0, 0.1);
  while (left > 1e-6) {
    const d = min(left, 0.05);
    advance(st, kn, d);
    left -= d;
  }
}

// ---- drawing --------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
// the fragment layer: where blobs overlap the stronger one keeps its own colour, so a crowd of
// amber and cyan does not add up to white
const LR = new Float32Array(N), LG = new Float32Array(N), LB = new Float32Array(N), LS = new Float32Array(N);
const col = [0, 0, 0];
const WEDGE_FILL = 0.2, WEDGE_RIM = 0.6;

// a square blob of side S, centred on (x, y): each LED takes the share of itself the square covers
function blob(x, y, S, c, a) {
  const h = S * 0.5;
  const x0 = max(0, floor(x - h)), x1 = min(W - 1, floor(x + h));
  const y0 = max(0, floor(y - h)), y1 = min(H - 1, floor(y + h));
  for (let yy = y0; yy <= y1; yy++) {
    const wy = min(yy + 1, y + h) - max(yy, y - h);
    if (wy <= 0) continue;
    for (let xx = x0; xx <= x1; xx++) {
      const wx = min(xx + 1, x + h) - max(xx, x - h);
      if (wx <= 0) continue;
      const w = a * wx * wy, i = yy * W + xx;
      if (w > LS[i]) { LS[i] = w; LR[i] = c[0] * w; LG[i] = c[1] * w; LB[i] = c[2] * w; }
    }
  }
}
// a short tail behind a blob, running from x toward x + dir * len and fading out, 1.6 LED tall
function tail(x, y, dir, len, c, a) {
  const xa = dir > 0 ? x : x - len, xb = dir > 0 ? x + len : x;
  const y0 = max(0, floor(y - 0.8)), y1 = min(H - 1, floor(y + 0.8));
  for (let yy = y0; yy <= y1; yy++) {
    const wy = min(yy + 1, y + 0.8) - max(yy, y - 0.8);
    if (wy <= 0) continue;
    for (let xx = max(0, floor(xa)); xx <= min(W - 1, floor(xb)); xx++) {
      const cov = min(xx + 1, xb) - max(xx, xa);
      if (cov <= 0) continue;
      const f = 1 - cl(abs(xx + 0.5 - x) / len, 0, 1);
      const w = a * 0.5 * f * f * cov * wy, i = yy * W + xx;
      if (w > LS[i]) { LS[i] = w; LR[i] = c[0] * w; LG[i] = c[1] * w; LB[i] = c[2] * w; }
    }
  }
}

// the colour of a spin: cyan for retrograde, cream for the moment of the flip, amber for prograde
function spinColour(s) {
  const u = sstep(-0.5, 0.5, s);
  const a = P.cyan, b = P.cream, c = P.amber;
  if (u < 0.5) {
    const k = u * 2;
    col[0] = mix(a[0], b[0], k); col[1] = mix(a[1], b[1], k); col[2] = mix(a[2], b[2], k);
  } else {
    const k = u * 2 - 1;
    col[0] = mix(b[0], c[0], k); col[1] = mix(b[1], c[1], k); col[2] = mix(b[2], c[2], k);
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!P) buildPalette(st.kn ? st.kn.hue : 0);
  const res = st.kn ? st.kn.res : 0.53;
  const t = st.t;
  // the band strength the picture shows: faint at the bottom of the knob, plain at the top
  const bs = 0.3 + 0.6 * res;
  for (let b = 0; b < NB; b++) {
    const B = BANDS[b], hw = B.w * 0.5;
    for (let x = 0; x < W; x++) B.pr[x] = 1 - sstep(hw - 0.5, hw + 0.9, abs(x + 0.5 - B.x));
  }
  const top = P.top, bot = P.bot, bc = P.band;
  for (let y = 0; y < H; y++) {
    const gy = y / (H - 1);
    const r0 = mix(top[0], bot[0], gy), g0 = mix(top[1], bot[1], gy), b0 = mix(top[2], bot[2], gy);
    for (let x = 0; x < W; x++) {
      let wb = 0, wg = 0;
      for (let b = 0; b < NB; b++) {
        const pr = BANDS[b].pr[x];
        if (pr > 0) { wb += pr * BANDS[b].str; wg += pr * BANDS[b].gl[y]; }
      }
      const i = y * W + x;
      const k = wb * bs;
      R8[i] = r0 + bc[0] * k; G8[i] = g0 + bc[1] * k; B8[i] = b0 + bc[2] * k;
      if (wg > 0.01) {
        const sp = P.spark;
        R8[i] += sp[0] * wg * 0.35; G8[i] += sp[1] * wg * 0.35; B8[i] += sp[2] * wg * 0.35;
      }
    }
  }
  // the collision flash: a warm disc that swells and fades in 1.2 s
  for (const e of st.flashes) {
    const u = e.t / 1.2, fade = (1 - u) * (1 - u);
    const rr = 4 + 15 * (1 - (1 - u) * (1 - u));
    const sg = rr * 0.5, fc = P.flash;
    const x0 = max(0, floor(e.x - rr * 2)), x1 = min(W - 1, ceil(e.x + rr * 2));
    const y0 = max(0, floor(e.y - rr * 2)), y1 = min(H - 1, ceil(e.y + rr * 2));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - e.x, dy = y + 0.5 - e.y;
        const w = 1.3 * fade * exp(-(dx * dx + dy * dy) / (2 * sg * sg));
        const i = y * W + x;
        R8[i] += fc[0] * w; G8[i] += fc[1] * w; B8[i] += fc[2] * w;
      }
  }
  // the wedge: the V the family would fill if every fragment kept its first spin, a lighter
  // indigo between two thin pale edges
  for (const f of st.fams) {
    const fa = sstep(3, 14, f.real) * (1 - sstep(f.life * 0.65, f.life * 1.12, f.age));
    if (fa <= 0.01) continue;
    const vtop = f.vmax + 0.04;
    for (let y = 0; y < H; y++) {
      const v = (YB - (y + 0.5)) / (YB - YT);
      if (v < f.v0 - 0.05 || v > vtop) continue;
      const eR = f.D * f.kr * v + 1.2 + 3 * v, eL = f.D * f.kl * v + 1.2 + 3 * v;
      const lim = ceil(max(eR, eL) + 3);
      const top = (1 - sstep(f.vmax - 0.5, vtop, v)) * sstep(f.v0 - 0.04, f.v0 + 0.14, v) * (1 - 0.45 * v);
      const x0 = max(0, floor(f.x0 - lim)), x1 = min(W - 1, ceil(f.x0 + lim));
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - f.x0, d = abs(dx), edge = dx > 0 ? eR : eL;
        const inside = 1 - sstep(edge - 1.2, edge + 0.6, d);
        const rim = exp(-((d - edge) * (d - edge)) / 1.2);
        const wf = fa * top * WEDGE_FILL * inside, wr = fa * top * WEDGE_RIM * rim;
        if (wf + wr <= 0.002) continue;
        const i = y * W + x;
        R8[i] += P.tint[0] * wf + P.rim[0] * wr;
        G8[i] += P.tint[1] * wf + P.rim[1] * wr;
        B8[i] += P.tint[2] * wf + P.rim[2] * wr;
      }
    }
  }
  LS.fill(0); LR.fill(0); LG.fill(0); LB.fill(0);
  // the fragments, each a square blob with a short tail pointing back along its drift
  for (const f of st.fams) {
    const young = (1 + 0.12 * exp(-f.real / 16) + 0.8 * exp(-f.real / 2.4)) * (1 - 0.5 * sstep(0.3, 0.9, f.age / f.life));
    for (const p of f.ps) {
      const u = p.t < p.tb ? p.t / p.tb : 1;
      const e = 1 - (1 - u) * (1 - u) * (1 - u);
      const ex = 1 - (1 - u) * (1 - u);
      const yf = YB - p.v * (YB - YT);
      let x = f.x0 + p.dx0 * ex + p.bj * sin(PI * u) + p.xd + 0.7 * sin((TAU * t) / p.wp + p.wph);
      let y = mix(f.yp, yf, e) + p.by * sin(PI * u) + 0.3 * sin((TAU * t) / (p.wp * 1.37) + p.wph * 2);
      let a = sstep(0, 0.7, p.t) * (1 - sstep(p.die, p.die + 9, f.age));
      // the light curve: each fragment tumbles on a period of its own and swells and dims with it
      const lc = 0.5 + 0.5 * sin((TAU * t) / p.tw + p.twph);
      let br = f.br * (0.8 + 0.3 * (1 - p.v)) * (0.5 + 1.0 * lc * lc) * young;
      if (p.sc > 0) {
        x += p.jx; y += p.jy;
        const k = min(1, p.sc / 0.35);
        a *= k;
        br *= 1.5;
      }
      if (a <= 0.01) continue;
      const S = p.big ? 3 : 1.8 + 0.3 * (1 - p.v);
      const vx = p.s * KD * (p.s > 0 ? f.kr : f.kl) * st.kn.m * p.v;
      if (p.sc > 0) {
        col[0] = P.spark[0]; col[1] = P.spark[1]; col[2] = P.spark[2];
      } else spinColour(p.s);
      if (p.sc <= 0) {
        const L = 4.6 * min(1, abs(vx) / 0.5);
        if (L > 1.2) tail(x, y, vx >= 0 ? -1 : 1, L, col, a * br);
      }
      blob(x, y, S, col, a * br);
    }
  }
  for (let i = 0; i < N; i++) {
    let r = R8[i] + LR[i], g = G8[i] + LG[i], b = B8[i] + LB[i];
    const mx = max(r, g, b);
    if (mx > 255) { const k = 255 / mx; r *= k; g *= k; b *= k; }
    display.setPixel(i % W, (i / W) | 0, r | 0, g | 0, b | 0);
  }
}
