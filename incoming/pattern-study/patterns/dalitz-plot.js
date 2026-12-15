// ===== Patternflow pattern =====
// Title:   Dalitz Plot
// Family:  dalitz
// Idea:    The Dalitz plot of a three-body decay, m12 squared across and m23 squared up the tall axis, lights only the bean of allowed kinematics with the density of four interfering Breit-Wigner resonances, a vertical, two horizontal and one 45 degree band in four colours whose spin-1 and spin-2 bands are cut by dark node lines, while the masses wander, the widths breathe and the phases turn so the crossings flicker with bright and dark fringes.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Dalitz plot, the plane of two squared invariant masses in which phase space is flat and a three-body decay shows its resonances as bands (R. H. Dalitz 1953, from memory); the Breit-Wigner line shape (G. Breit and E. Wigner 1936); the isobar model that adds each resonance as a complex amplitude c e^(i phi) Z_J(cos theta) BW and reads the interference fringes where two bands cross (C. Zemach 1964; D. Herndon, P. Soding and R. J. Cashmore 1975, both from memory); simplified: the angular part is the Legendre polynomial P_J of the helicity angle bent so that the lobes of a spin-1 and a spin-2 band come out equally bright, there are no barrier factors, the widths are set in LED rather than in mass, and 8 percent of the density is added without interfering to stand for the blur of a detector
// Round:   328
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Mass=0.5..2.3, Width=-1..1, Phase=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel; at 0 the vertical band is orange, the two horizontal ones cyan and lime, the diagonal one magenta, and the forbidden field deep indigo with a pale periwinkle rim.
// Knob 2: Mass. 0.5 to 2.3, opening at 2. The parent mass M, which sets how much energy the three daughters share: M = 0.90 at 0.5, 0.983 at the opening and 1.00 at 2.3 against daughters of 0.12, 0.08 and 0.48. Low, the bean is a small egg 31 LED across and 70 tall; at the opening it is 48 by 102 and at the top 52 by 109, each swelling and shrinking 8 percent round that. The picture glides to a new size in about a second.
// Knob 3: Width. -1 to 1, opening at 0. The half-width of the Breit-Wigner bands, 1.3 LED at -1 (a line 2.6 LED across at half height, the crossings cut into small fringes), 2.9 at 0 and 6.4 at 1, where the four bands run into one another and the colours blend over the whole bean.
// Knob 4: Phase. 0 to 1, opening at 0.06. A phase added to each resonance, 1.0, 1.6, -1.3 and 2.3 turns at 1 (so the four relative phases wind round at different rates as it rises); the node lines stay and the fringes where bands cross slide, and a crossing goes from a bright knot to a dark one and back.
//
// The picture. A particle of mass M decays to three, 1 2 3, of masses 0.12, 0.08 and 0.48 (arbitrary
// units, M about 1). The panel is the plane of s = m12^2 across (64 LED) and t = m23^2 up (128 LED),
// with u = m13^2 = M^2 + m1^2 + m2^2 + m3^2 - s - t on the diagonal. Only a bean is allowed. In the
// frame of the pair 12, E2 = (s - m1^2 + m2^2) / (2 sqrt s) and E3 = (M^2 - s - m3^2) / (2 sqrt s),
// p = sqrt(E^2 - m^2), and t runs from (E2 + E3)^2 - (p2 + p3)^2 to (E2 + E3)^2 - (p2 - p3)^2; the
// same with the roles turned gives the edge row by row. The masses are chosen so that the bean is
// as tall as it can be on a panel twice as high as wide, a rounded wedge with a straight left side
// where m12 sits at its threshold: at its biggest swell, M = 1.022, it is 57 by 119 LED and fills
// 0.62 of the panel. The scale of 226 by 237 LED per unit of mass squared is fixed for that bean,
// so a smaller M gives a smaller bean in the middle of the panel and the forbidden field round it
// grows.
// The density. Four resonances r, each with a mass that sits between the threshold of its pair and
// M minus the third mass, with the amplitude
//   A = sum_r c_r e^(i phi_r) Z_J(cos theta_r) w_r / (d_r - i w_r) + c_nr e^(i phi_nr),
// d_r the distance in LED from the line m_pair^2 = m_r^2 and w_r the half-width. The band of the pair
// 12 stands upright (d in s), the two of the pair 23 lie across (d in t), the one of 13 runs at 45
// degrees from upper left to lower right (d in u). cos theta_r is the helicity angle of the pair
// in its own rest frame, worked out from the same s, t and u: cos theta_12 = (m2^2 + m3^2 + 2 E2 E3
// - t) / (2 p2 p3) in the 12 frame, and the same shape for 23 and 13. The upright band has spin 1,
// the lower horizontal one spin 0, the diagonal one spin 2 and the upper horizontal one spin 1.
// Z_0 = 1; Z_1 = 1.35 c / (0.35 + |c|), which is zero on the curve c = 0 across the middle of the
// band and splits it into two lobes; Z_2 = P2(c) (1 + 0.9 (1 - c^2)), zero on c = +-0.577, three
// lobes along the band. Where two bands cross, their amplitudes add with the phases phi_r, and
// the density |A|^2 shows the bright and dark fringes that slide as a phase turns. The brightness
// is 1 - exp(-1.6 |A|^2) bent by a smoothstep, and the colour is the mix of the four hues and the
// indigo of the flat term weighted by each one's share of the amplitude squared, pushed 30 percent
// toward saturation. Outside the bean the same amplitude is drawn at 30 percent, without the
// smoothstep and with cos theta held at +-1, so the bands go on past the edge as faint ghosts,
// over an indigo field that brightens with the distance from the edge; the edge itself is a rim
// 2.5 LED across, pale, tinted by the colour under it, that follows the edge from the signed
// distance of the pixel.
// The clocks. Every mass fraction swings on three periods (43, 17 and 197 s; 37, 21 and 251; 45, 19
// and 229; 33, 15 and 283), so a band slides a tenth of the range of its pair in about eight
// seconds and the slow swing keeps it from coming back; the widths breathe by 28 percent on 29 to
// 71 s, the strengths by 35 percent on 59 to 127 s, the four phases turn at 1.05, -0.78, 0.72 and
// -1.45 rad/s (periods 4.3 to 8.7 s) with a wobble of their own, the flat term turns at 0.9 rad/s,
// each hue drifts 0.05 of the wheel on 173 to 293 s, and M swells and shrinks by 2.2 percent on
// 47, 79 and 233 s, which is 8 percent of the bean's size. Under it all, twenty-six soft lobes in
// the four hues and the indigo, twelve of them small and quick and kept to the corners and the
// edges, each wander on two periods (9 to 47 s), breathe on two more (3 to 9 s and 17 to 42 s)
// and drift on a slow one (110 to 280 s), so a corner cell's mean level swings by about a third
// in a few seconds and the forbidden field is never black and never still.

const W = 64, H = 128;
const { floor, abs, exp, sqrt, sin, cos, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const OPEN = [0, 2, 0, 0.06];

// ---- the decay: A (mass M) -> 1 2 3, in arbitrary units ---------------------------------------
const M1 = 0.12, M2 = 0.08, M3 = 0.48;
const M1S = M1 * M1, M2S = M2 * M2, M3S = M3 * M3;
const MREF = 1.025; // the parent mass whose bean just fits the panel
const SUMSQ = M1S + M2S + M3S;
// pixels per unit of mass squared, across (s = m12^2) and up (t = m23^2), from the bean at MREF
const BOXW = 58, BOXH = 120;
const KX = BOXW / ((MREF - M3) * (MREF - M3) - (M1 + M2) * (M1 + M2));
const KY = BOXH / ((MREF - M1) * (MREF - M1) - (M2 + M3) * (M2 + M3));
const KD = 1 / sqrt(1 / (KX * KX) + 1 / (KY * KY)); // pixels per unit of u = m13^2 across a diagonal band

// ---- the four resonances -----------------------------------------------------------------------
// pair: 0 = 12 (vertical band), 1 = 23 (horizontal), 2 = 13 (diagonal); J: spin; f: where the mass
// stands in its allowed range (0 at the threshold, 1 at the top); the two (A, T) pairs are the
// slow swings of f; wr: its width relative to the Width knob; c: strength; hue: its colour on
// the wheel; rate: how fast its phase turns, rad/s
const RES = [
  { pair: 0, J: 1, f: 0.52, a1: 0.15, t1: 43, a2: 0.07, t2: 17, a3: 0.1, t3: 197, th: 173, wr: 1.0, c: 1.0, hue: 0.075, ph0: 0.0, rate: 1.05, tw: 37, tc: 83, q: 1.0 },
  { pair: 1, J: 0, f: 0.22, a1: 0.1, t1: 37, a2: 0.05, t2: 21, a3: 0.08, t3: 251, th: 211, wr: 1.15, c: 0.85, hue: 0.5, ph0: 1.3, rate: -0.78, tw: 53, tc: 101, q: 1.6 },
  { pair: 2, J: 2, f: 0.42, a1: 0.16, t1: 45, a2: 0.06, t2: 19, a3: 0.1, t3: 229, th: 257, wr: 0.9, c: 1.05, hue: 0.915, ph0: 2.7, rate: 0.72, tw: 71, tc: 59, q: -1.3 },
  { pair: 1, J: 1, f: 0.8, a1: 0.09, t1: 33, a2: 0.05, t2: 15, a3: 0.07, t3: 283, th: 293, wr: 1.25, c: 0.8, hue: 0.2, ph0: 4.1, rate: -1.45, tw: 29, tc: 127, q: 2.3 },
];
const NR = RES.length;
const CNR = 0.27; // the flat nonresonant term

// ---- colours -----------------------------------------------------------------------------------
function hsv(h, s, v) {
  h = (((h % 1) + 1) % 1) * 6;
  const i = floor(h), f = h - i;
  const p = v * (1 - s), q = v * (1 - s * (1 - f)), tt = v * (1 - s * f);
  switch (i % 6) {
    case 0: return [v, q, p];
    case 1: return [tt, v, p];
    case 2: return [p, v, q];
    case 3: return [p, tt, v];
    case 4: return [q, p, v];
    default: return [v, p, tt];
  }
}
let PAL = null;
// every hue also drifts a little on a clock of its own (0.05 of the wheel, 173 to 293 s)
function buildPalette(h, t, res) {
  PAL = { res: [], fog: [] };
  for (let r = 0; r < NR; r++) PAL.res.push(hsv(RES[r].hue + h + 0.05 * (sin((TAU * t) / RES[r].th + res[r].pth) - sin(res[r].pth)), 0.9, 1));
  PAL.nr = hsv(0.66 + h, 0.8, 0.9);
  PAL.rim = hsv(0.56 + h, 0.28, 1);
  PAL.base = hsv(0.68 + h, 0.85, 1);
  const src = [PAL.res[0], PAL.res[1], PAL.res[2], PAL.res[3], PAL.base, PAL.nr];
  for (let k = 0; k < NL; k++) PAL.fog.push(src[k % src.length]);
}

// ---- the slow lobes under the picture ---------------------------------------------------------
const NL = 26;
// the first twelve lobes keep to the corners and edges and are the small, quick ones
const CORNER = [[9, 14], [55, 14], [9, 114], [55, 114], [57, 50], [57, 86], [22, 122], [44, 122], [22, 6], [44, 6], [6, 50], [6, 86]];
// a lobe is a soft ellipse that wanders round (cx, cy) on a period of its own in each axis (tx, ty)
// and breathes on two periods (ta, tb)
function makeLobes() {
  const lobes = [];
  for (let k = 0; k < NL; k++) {
    const c = k < CORNER.length;
    lobes.push({
      cx: c ? CORNER[k][0] : 32, cy: c ? CORNER[k][1] : 64,
      ax: c ? 6 + 8 * rnd() : 10 + 28 * rnd(), tx: c ? 9 + 14 * rnd() : 14 + 28 * rnd(), px: TAU * rnd(),
      ay: c ? 10 + 16 * rnd() : 30 + 46 * rnd(), ty: c ? 11 + 16 * rnd() : 17 + 30 * rnd(), py: TAU * rnd(),
      sx: c ? 7 + 5 * rnd() : 10 + 10 * rnd(), sy: c ? 11 + 7 * rnd() : 18 + 20 * rnd(),
      ta: c ? 3 + 3 * rnd() : 4 + 5 * rnd(), pa: TAU * rnd(), tb: 17 + 25 * rnd(), pb: TAU * rnd(), tz: 110 + 170 * rnd(), pz: TAU * rnd(),
      gain: c ? 1.4 : 1, gx: new Float32Array(W), gy: new Float32Array(H), a: 0,
    });
  }
  return lobes;
}

// ---- state -------------------------------------------------------------------------------------
function initState() {
  const st = { t: 0, kn: null, lobes: makeLobes(), res: [] };
  // each resonance keeps the phases of its own clocks; every swing is taken from its value at t = 0,
  // so the opening picture is the one the table above describes
  for (const r0 of RES) {
    const r = { ...r0 };
    r.p1 = TAU * rnd(); r.p2 = TAU * rnd(); r.pth = TAU * rnd(); r.p3 = TAU * rnd(); r.s3 = sin(r.p3); r.pw = TAU * rnd(); r.pc = TAU * rnd(); r.ph = TAU * rnd();
    r.s1 = sin(r.p1); r.s2 = sin(r.p2); r.sw = sin(r.pw); r.sc = sin(r.pc); r.sh = sin(2 * r.ph);
    st.res.push(r);
  }
  st.pM1 = TAU * rnd(); st.pM2 = TAU * rnd(); st.pM3 = TAU * rnd(); st.pN = TAU * rnd();
  return st;
}

function knobs(kv) {
  return {
    hue: (((+kv[0] || 0) % 1) + 1) % 1,
    mass: cl(kv[1] === undefined ? 2 : +kv[1], 0.5, 2.3),
    width: cl(+kv[2] || 0, -1, 1),
    phase: cl(+kv[3] || 0, 0, 1),
  };
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const target = knobs(kv);
  if (!params.st) {
    params.st = initState();
    params.st.kn = { ...target };
  }
  const st = params.st;
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  // the knobs glide a little so a turn is a motion, not a cut
  const k = 1 - exp(-d / 0.3), kn = st.kn;
  kn.mass += (target.mass - kn.mass) * k;
  kn.width += (target.width - kn.width) * k;
  kn.phase += (target.phase - kn.phase) * k;
  kn.hue = target.hue;
}

// ---- the drawing -------------------------------------------------------------------------------
// per column (s) and per row (t) tables
const SX = new Float32Array(W), TY = new Float32Array(H);
const COLV = new Uint8Array(W), ROWV = new Uint8Array(H);
const TMIN = new Float32Array(W), TMAX = new Float32Array(W);
const SMIN = new Float32Array(H), SMAX = new Float32Array(H);
const KA12 = new Float32Array(W), INV12 = new Float32Array(W), D0 = new Float32Array(W);
const KB23 = new Float32Array(H), INV23 = new Float32Array(H), D1 = new Float32Array(H), D3 = new Float32Array(H);
const WP = new Float32Array(NR), CR = new Float32Array(NR), CPH = new Float32Array(NR), SPH = new Float32Array(NR), MR2 = new Float32Array(NR);

// keeps a mass fraction between 0.1 and 0.9 without a hard stop
const soft = (f) => (f < 0.2 ? 0.2 + 0.1 * Math.tanh((f - 0.2) / 0.1) : f > 0.8 ? 0.8 + 0.1 * Math.tanh((f - 0.8) / 0.1) : f);

function pairRange(r, M) {
  // allowed range of the pair mass: m_i + m_j up to M - m_k
  if (r.pair === 0) return [M1 + M2, M - M3];
  if (r.pair === 1) return [M2 + M3, M - M1];
  return [M1 + M3, M - M2];
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st, kn = st.kn, t = st.t;
  buildPalette(kn.hue, t, st.res);
  // ---- the parent mass breathes round the Mass knob
  const M0 = 0.9 + (0.1 * (kn.mass - 0.5)) / 1.8;
  const M = M0 * (1 + 0.011 * sin((TAU * t) / 47 + st.pM1) + 0.005 * sin((TAU * t) / 79 + st.pM2) + 0.006 * sin((TAU * t) / 233 + st.pM3));
  const MS = M * M;
  const C = MS + SUMSQ;
  const slo = (M1 + M2) * (M1 + M2), shi = (M - M3) * (M - M3);
  const tlo = (M2 + M3) * (M2 + M3), thi = (M - M1) * (M - M1);
  const sc = 0.5 * (slo + shi), tc = 0.5 * (tlo + thi);
  // ---- the resonances
  const gk = 2.9 * Math.pow(2.2, kn.width);
  for (let r = 0; r < NR; r++) {
    const R = st.res[r];
    const f = R.f + R.a1 * (sin((TAU * t) / R.t1 + R.p1) - R.s1) + R.a2 * (sin((TAU * t) / R.t2 + R.p2) - R.s2) + R.a3 * (sin((TAU * t) / R.t3 + R.p3) - R.s3);
    const rg = pairRange(R, M);
    const mr = rg[0] + (rg[1] - rg[0]) * soft(f);
    MR2[r] = mr * mr;
    WP[r] = gk * R.wr * (1 + 0.28 * (sin((TAU * t) / R.tw + R.pw) - R.sw));
    CR[r] = R.c * (1 + 0.35 * (sin((TAU * t) / R.tc + R.pc) - R.sc));
    const ph = R.ph0 + R.rate * t + 0.4 * (sin((TAU * t) / (31 + 7 * r) + 2 * R.ph) - R.sh) + TAU * kn.phase * R.q;
    CPH[r] = cos(ph); SPH[r] = sin(ph);
  }
  const phn = st.pN + 0.9 * t;
  const cnr = CNR * (1 + 0.25 * sin((TAU * t) / 67 + st.pN));
  const nre = cnr * cos(phn), nim = cnr * sin(phn);
  // ---- columns: s = m12^2, the 12 frame, the bean's vertical extent
  for (let x = 0; x < W; x++) {
    const s = max(0.01, sc + (x + 0.5 - 32) / KX);
    SX[x] = s;
    const rs = sqrt(s);
    const E2 = (s - M1S + M2S) / (2 * rs), E3 = (MS - s - M3S) / (2 * rs);
    const a = E2 * E2 - M2S, b = E3 * E3 - M3S;
    const p2 = sqrt(max(a, 1e-4)), p3 = sqrt(max(b, 1e-4));
    KA12[x] = M2S + M3S + 2 * E2 * E3;
    INV12[x] = 1 / (2 * p2 * p3);
    D0[x] = (MR2[0] - s) * KX;
    if (a > 0 && b > 0) {
      const c2 = (E2 + E3) * (E2 + E3);
      TMIN[x] = c2 - (p2 + p3) * (p2 + p3);
      TMAX[x] = c2 - (p2 - p3) * (p2 - p3);
      COLV[x] = 1;
    } else COLV[x] = 0;
  }
  // ---- rows: t = m23^2, the 23 frame, the bean's horizontal extent
  for (let y = 0; y < H; y++) {
    const tt = max(0.01, tc + (64 - (y + 0.5)) / KY);
    TY[y] = tt;
    const rt = sqrt(tt);
    const E2 = (tt - M3S + M2S) / (2 * rt), E1 = (MS - tt - M1S) / (2 * rt);
    const a = E2 * E2 - M2S, b = E1 * E1 - M1S;
    const p2 = sqrt(max(a, 1e-4)), p1 = sqrt(max(b, 1e-4));
    KB23[y] = M1S + M2S + 2 * E1 * E2;
    INV23[y] = 1 / (2 * p1 * p2);
    D1[y] = (MR2[1] - tt) * KY;
    D3[y] = (MR2[3] - tt) * KY;
    if (a > 0 && b > 0) {
      const c2 = (E1 + E2) * (E1 + E2);
      SMIN[y] = c2 - (p1 + p2) * (p1 + p2);
      SMAX[y] = c2 - (p1 - p2) * (p1 - p2);
      ROWV[y] = 1;
    } else ROWV[y] = 0;
  }
  // ---- the lobes
  const lobes = st.lobes;
  for (const L of lobes) {
    const cx = L.cx + L.ax * sin((TAU * t) / L.tx + L.px) + 8 * sin((TAU * t) / (1.31 * L.tz) + 2 * L.pz);
    const cy = L.cy + L.ay * sin((TAU * t) / L.ty + L.py) + 12 * sin((TAU * t) / (1.73 * L.tz) + 3 * L.pz);
    for (let x = 0; x < W; x++) { const d = (x + 0.5 - cx) / L.sx; L.gx[x] = exp(-0.5 * d * d); }
    for (let y = 0; y < H; y++) { const d = (y + 0.5 - cy) / L.sy; L.gy[y] = exp(-0.5 * d * d); }
    L.a = L.gain * (0.8 + 0.3 * sin((TAU * t) / L.tz + L.pz)) * max(0, 0.68 + 0.5 * sin((TAU * t) / L.ta + L.pa) + 0.18 * sin((TAU * t) / L.tb + L.pb));
  }
  const wr0 = WP[0], wr1 = WP[1], wr2 = WP[2], wr3 = WP[3];
  const c0 = CR[0], c1 = CR[1], c2 = CR[2], c3 = CR[3];
  const col0 = PAL.res[0], col1 = PAL.res[1], col2 = PAL.res[2], col3 = PAL.res[3], colN = PAL.nr;
  const rimc = PAL.rim, basec = PAL.base;
  const GI = 1.6;
  const INC = 0.08; // the share of the density that does not interfere
  const FOG = 0.115;
  const GHOST = 0.3;
  for (let y = 0; y < H; y++) {
    const tt = TY[y];
    const d1 = D1[y], d3 = D3[y], kb = KB23[y], iv = INV23[y];
    const rowv = ROWV[y], smin = SMIN[y], smax = SMAX[y];
    const ry = (y - 63.5) / 64;
    for (let x = 0; x < W; x++) {
      const s = SX[x];
      const rx = (x - 31.5) / 32, rr = 0.5 * (rx * rx + ry * ry); // 0 in the middle, 1 in a corner
      // signed distance to the bean's edge in LED, positive inside
      let dist;
      const colv = COLV[x];
      if (colv && rowv) {
        const dv = min(tt - TMIN[x], TMAX[x] - tt) * KY, dh = min(s - smin, smax - s) * KX;
        const hp = sqrt(dv * dv + dh * dh) + 1e-6;
        const m = abs(dv * dh) / hp;
        dist = dv > 0 && dh > 0 ? m : -m;
      } else if (colv) dist = min(tt - TMIN[x], TMAX[x] - tt) * KY;
      else if (rowv) dist = min(s - smin, smax - s) * KX;
      else {
        const ex = (s < slo ? slo - s : s - shi) * KX, ey = (tt < tlo ? tlo - tt : tt - thi) * KY;
        dist = -(sqrt(ex * ex + ey * ey) + 10);
      }
      // helicity angles
      let cs0 = (KA12[x] - tt) * INV12[x];
      cs0 = cs0 < -1 ? -1 : cs0 > 1 ? 1 : cs0;
      let cs1 = (kb - s) * iv;
      cs1 = cs1 < -1 ? -1 : cs1 > 1 ? 1 : cs1;
      // the 13 pair, from u
      const u = max(0.02, C - s - tt);
      const ru = sqrt(u);
      const Ea = (u - M3S + M1S) / (2 * ru), Eb = (MS - u - M2S) / (2 * ru);
      const pa = sqrt(max(Ea * Ea - M1S, 1e-4)), pb = sqrt(max(Eb * Eb - M2S, 1e-4));
      let cs2 = (M1S + M2S + 2 * Ea * Eb - s) / (2 * pa * pb);
      cs2 = cs2 < -1 ? -1 : cs2 > 1 ? 1 : cs2;
      const d2 = (MR2[2] - u) * KD;
      // the four Breit-Wigner factors w / (d - i w) and their Zemach-like angular parts
      const d0 = D0[x];
      const i0 = 1 / sqrt(d0 * d0 + wr0 * wr0), i1 = 1 / sqrt(d1 * d1 + wr1 * wr1);
      const i2 = 1 / sqrt(d2 * d2 + wr2 * wr2), i3 = 1 / sqrt(d3 * d3 + wr3 * wr3);
      const z0 = 1.35 * cs0 / (0.35 + abs(cs0)), z1 = 1, z2 = (1.5 * cs2 * cs2 - 0.5) * (1 + 0.9 * (1 - cs2 * cs2)), z3 = 1.35 * cs1 / (0.35 + abs(cs1));
      const m0 = c0 * z0 * wr0 * i0, m1 = c1 * z1 * wr1 * i1, m2 = c2 * z2 * wr2 * i2, m3 = c3 * z3 * wr3 * i3;
      // m * e^(i phi) * (d + i w) / sqrt(d^2 + w^2)
      const b0r = d0 * i0, b0i = wr0 * i0, b1r = d1 * i1, b1i = wr1 * i1;
      const b2r = d2 * i2, b2i = wr2 * i2, b3r = d3 * i3, b3i = wr3 * i3;
      const re = m0 * (CPH[0] * b0r - SPH[0] * b0i) + m1 * (CPH[1] * b1r - SPH[1] * b1i) + m2 * (CPH[2] * b2r - SPH[2] * b2i) + m3 * (CPH[3] * b3r - SPH[3] * b3i) + nre;
      const im = m0 * (CPH[0] * b0i + SPH[0] * b0r) + m1 * (CPH[1] * b1i + SPH[1] * b1r) + m2 * (CPH[2] * b2i + SPH[2] * b2r) + m3 * (CPH[3] * b3i + SPH[3] * b3r) + nim;
      const I = re * re + im * im + INC * (m0 * m0 + m1 * m1 + m2 * m2 + m3 * m3);
      // colour: each resonance's share of the amplitude
      const a0 = m0 * m0, a1 = m1 * m1, a2 = m2 * m2, a3 = m3 * m3, an = cnr * cnr * 0.6;
      const sum = a0 + a1 + a2 + a3 + an + 1e-6, isum = 1 / sum;
      let cr = (a0 * col0[0] + a1 * col1[0] + a2 * col2[0] + a3 * col3[0] + an * colN[0]) * isum;
      let cg = (a0 * col0[1] + a1 * col1[1] + a2 * col2[1] + a3 * col3[1] + an * colN[1]) * isum;
      let cb = (a0 * col0[2] + a1 * col1[2] + a2 * col2[2] + a3 * col3[2] + an * colN[2]) * isum;
      const lum = 0.299 * cr + 0.587 * cg + 0.114 * cb;
      cr = max(0, lum + (cr - lum) * 1.3); cg = max(0, lum + (cg - lum) * 1.3); cb = max(0, lum + (cb - lum) * 1.3);
      const inside = sstep(-1, 1, dist);
      const Yb = 1 - exp(-I * GI);
      const Y = (Yb + (Yb * Yb * (3 - 2 * Yb) - Yb) * inside) * (GHOST + (1 - GHOST) * inside);
      let r = cr * Y, g = cg * Y, b = cb * Y;
      // the forbidden field's own tint
      const out = 1 - inside;
      const vg = out * (0.02 + 0.04 * (1 - exp(dist * 0.055)) + 0.04 * rr) + inside * 0.05;
      r += basec[0] * vg; g += basec[1] * vg; b += basec[2] * vg;
      // the rim
      const sg = dist > 0 ? 0.95 : 1.25;
      const rm = exp(-0.5 * (dist / sg) * (dist / sg)) * 0.8;
      r += (rimc[0] * 0.6 + cr * 0.4) * rm; g += (rimc[1] * 0.6 + cg * 0.4) * rm; b += (rimc[2] * 0.6 + cb * 0.4) * rm;
      // the lobes
      let fr = 0, fg = 0, fb = 0;
      for (let k = 0; k < NL; k++) {
        const L = lobes[k];
        const w = L.a * L.gx[x] * L.gy[y];
        const fc = PAL.fog[k];
        fr += w * fc[0]; fg += w * fc[1]; fb += w * fc[2];
      }
      r += fr * FOG; g += fg * FOG; b += fb * FOG;
      let R8 = r * 255, G8 = g * 255, B8 = b * 255;
      const mx = max(R8, G8, B8);
      if (mx > 255) { const q = 255 / mx; R8 *= q; G8 *= q; B8 *= q; }
      display.setPixel(x, y, R8 | 0, G8 | 0, B8 | 0);
    }
  }
}
