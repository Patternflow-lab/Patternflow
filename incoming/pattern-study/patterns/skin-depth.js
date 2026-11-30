// ===== Patternflow pattern =====
// Title:   Skin Depth
// Family:  skineffect
// Idea:    Two long wires carry alternating current in opposite directions, the return a little late, drawn in cross-section one above the other: the current crowds into a thin skin on each disk and lags in phase as it goes in, so reversed rings run toward a dark core, the skin bunches onto the facing sides where the wires are close, and the flux lines between them are squeezed.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: skin effect (Horace Lamb, 1883), the current in a round wire as Bessel modes of complex argument, the first reflection of the proximity effect, pattern round 291
// Round:   291
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Depth=0..1, Gap=0..1
//
// Knob 1: Hue. Turns the current, the flux lines and the haze round the wheel, once. At 0 current out of the page is copper-orange, current into it teal, the flux lines periwinkle and the haze violet; at 0.25 green and violet; at 0.5 rose-red and blue; at 0.75 lime and magenta. The two signs always stay 0.43 of the wheel apart, so they never fall on the same colour.
// Knob 2: Speed. The clock. The drive is ten tones: at 2 the slowest turns 0.28 times a second and the fastest 1.74, each drifting 12 percent on a slow beat of its own and swelling and fading on another, and the lower wire's current trails the upper one's by up to 0.8 s, so the rim flips sign about once a second and the picture does not come round again. At 0.2 everything runs ten times slower and the rim flips every ten seconds; at 3 half as fast again.
// Knob 3: Depth. How deep the skin goes, as the skin depth of the main tone: 1.9 LEDs at 0 and 16.8 at 1 (0.08 and 0.7 of the 24 LED radius), swinging 40 percent either way on periods of 47 and 83 s. At 0 the current is a bright ring a few LEDs thick at the rim with a reversed ring inside it that runs inward as the phase turns, and the core is black; at 0.25 the rings are about twice as thick; near 0.5 the core lights as one reversed lobe; at 1 the disk is one colour at a time, with a thin crescent of the other sign on the sides that face the other wire. Faint stray eddy currents, a tenth of the rim at 0 and a quarter at 1, keep the rings from being perfect circles.
// Knob 4: Gap. The space between the disks, 3 LEDs at 0 and 30 at 1 (centres 51 and 78 apart), swinging 40 percent either way on periods of 61 and 109 s and never under 1.2. Close together the current bunches onto the facing sides and the flux lines between the wires crowd into a neck; far apart they close into a loop round each disk. The pair also sways up to 6 LEDs sideways, and which wire carries the larger current drifts by a third.

const W = 64, H = 128, CX = 31.5, CY = 63.5, R = 24, NR = 40, TWO_PI = 2 * Math.PI;
const { floor, sqrt, sin, cos, exp, abs, round, min, max, log, pow, atan2, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The drive is ten tones, each solved on its own because the wire is linear.
// Their rates are square roots, not ratios of whole numbers, so they never
// line up again, and each tone has the skin depth its own rate gives it.
const RATE = [1, 2.236, 0.618, 1.414, 3.317, 1.732, 2.646, 0.828, 3.873, 1.189];
const AMP = [1, 0.5, 0.6, 0.55, 0.35, 0.5, 0.4, 0.55, 0.3, 0.5];
const NT = RATE.length, F0 = 0.45, GAIN = 80, DA = 0.3, MM = 6;
// Stray fields: each wire also sits in the hum of other cables, 6 multipoles
// (m = 1 to 6) with 2 tones each. Every tone has its own rate, its own angle
// and a slow drift of that angle; the rates are spread by the golden-ratio
// conjugate so that no two are near each other or in a simple ratio.
const TPM = 2, PER = MM * TPM, NS = 2 * PER;
const SRATE = Array.from({ length: NS }, (_, q) => 0.55 + 3 * ((q * 0.7548776662) % 1));
const SROT = Array.from({ length: NS }, (_, q) => (q % 2 ? -1 : 1) * (0.03 + 0.1 * ((q * 0.5698402909) % 1)));
const STRAY = 0.1;
// The flux of the cables further off is a sum of NW smooth waves across the
// panel, each with its own direction, wavelength and rate.
const NW = 20, AW = 0.34;
const WK = Array.from({ length: NW }, (_, i) => {
  const lam = 60 + 140 * ((i * 0.6180339887) % 1), be = TWO_PI * ((i * 0.7548776662) % 1);
  return [(TWO_PI / lam) * cos(be), (TWO_PI / lam) * sin(be)];
});
const WR = Array.from({ length: NW }, (_, i) => 0.35 + 1.4 * ((i * 0.5698402909) % 1));

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

// J_m of a complex argument z by its power series,
//   J_m(z) = (z/2)^m sum_n (-z^2/4)^n / (n! (n+m)!),
// into o as [re, im]. |z| stays under 15 here, so about 50 terms do it and a
// digit or two goes to cancelling.
function bes(zr, zi, m, o) {
  const qr = -(zr * zr - zi * zi) / 4, qi = -(2 * zr * zi) / 4, hr = zr / 2, hi = zi / 2;
  let tr = 1, ti = 0;
  for (let i = 1; i <= m; i++) {
    const a = tr * hr - ti * hi, b = tr * hi + ti * hr;
    tr = a / i;
    ti = b / i;
  }
  let sr = tr, si = ti;
  for (let n = 0; n < 100; n++) {
    const a = tr * qr - ti * qi, b = tr * qi + ti * qr, d = (n + 1) * (n + 1 + m);
    tr = a / d;
    ti = b / d;
    sr += tr;
    si += ti;
    if (abs(tr) + abs(ti) < 1e-14 * (abs(sr) + abs(si))) break;
  }
  o[0] = sr;
  o[1] = si;
}

const tmp = new Float64Array(2), tmp2 = new Float64Array(2);

function mk() {
  return { g0r: new Float64Array(NR), g0i: new Float64Array(NR), g1r: new Float64Array(NR), g1i: new Float64Array(NR), br: 0, bi: 0, peak: 1 };
}

// One tone of the drive. Wire 1 sits at the origin of its own polar frame
// (r, theta) with theta measured toward wire 2 and carries a unit current;
// wire 2 is its mirror image with the current reversed. Inside a wire
//   J(r, theta) = c0 J0(k r) + c1 J1(k r) cos theta,   k = (1 - i) / delta,
// with the total current fixing c0 = k / (2 pi R J1(kR)). The other wire's
// field, A = -(r / D) cos theta in units of mu0 I / 2 pi, and the wire's own
// dipole echo from the other side set c1 = -k / (pi D J0(kR) (1 + (R/D)^2 rho))
// with rho = 2 J1(x) / (x J0(x)) - 1 and x = kR. What is left out is the next
// echo, of order (R/D)^4, and the m = 2 mode.
function tone(T, delta, D) {
  const kr = 1 / delta, ki = -1 / delta, xr = kr * R, xi = ki * R;
  bes(xr, xi, 0, tmp);
  bes(xr, xi, 1, tmp2);
  const j0r = tmp[0], j0i = tmp[1], j1r = tmp2[0], j1i = tmp2[1];
  // x J0(x) and 2 J1(x) / (x J0(x))
  const xj0r = xr * j0r - xi * j0i, xj0i = xr * j0i + xi * j0r;
  const nr = 2 * j1r, ni = 2 * j1i, dd = xj0r * xj0r + xj0i * xj0i;
  const rhor = (nr * xj0r + ni * xj0i) / dd - 1, rhoi = (ni * xj0r - nr * xj0i) / dd;
  const q = (R / D) * (R / D);
  const er = 1 + q * rhor, ei = q * rhoi;
  // c0 = k / (2 pi R J1(x))
  let den = 2 * PI * R * (j1r * j1r + j1i * j1i);
  const c0r = (kr * j1r + ki * j1i) / den, c0i = (ki * j1r - kr * j1i) / den;
  // c1 = -k / (pi D J0(x) e)
  const pr = j0r * er - j0i * ei, pi = j0r * ei + j0i * er;
  den = PI * D * (pr * pr + pi * pi);
  const c1r = -(kr * pr + ki * pi) / den, c1i = -(ki * pr - kr * pi) / den;
  // beta = -R^2 rho / (D e): the dipole that the field outside carries
  const bd = D * (er * er + ei * ei);
  T.br = (-R * R * (rhor * er + rhoi * ei)) / bd;
  T.bi = (-R * R * (rhoi * er - rhor * ei)) / bd;
  let peak = 0;
  for (let j = 0; j < NR; j++) {
    const r = (R * j) / (NR - 1);
    bes(kr * r, ki * r, 0, tmp);
    bes(kr * r, ki * r, 1, tmp2);
    T.g0r[j] = c0r * tmp[0] - c0i * tmp[1];
    T.g0i[j] = c0r * tmp[1] + c0i * tmp[0];
    T.g1r[j] = c1r * tmp2[0] - c1i * tmp2[1];
    T.g1i[j] = c1r * tmp2[1] + c1i * tmp2[0];
    const m = sqrt(T.g0r[j] * T.g0r[j] + T.g0i[j] * T.g0i[j]) + sqrt(T.g1r[j] * T.g1r[j] + T.g1i[j] * T.g1i[j]);
    if (m > peak) peak = m;
  }
  T.peak = peak;
}

// A stray field of multipole m that oscillates at this tone. A field
// A = gamma r^m cos(m theta - alpha) outside drives, in a round wire,
//   J = c J_m(k r) cos(m theta - alpha),   c = 2 m gamma R^(m-1) k / J_(m-1)(kR),
// from matching A and dA/dr at r = R. The strength is set so that the
// largest J is `amp`; what is kept is the phase of c, which is what makes
// the current lag the field by a different amount at every depth.
function stray(T, m, delta, amp) {
  const kr = 1 / delta, ki = -1 / delta;
  bes(kr * R, ki * R, m - 1, tmp);
  // c = 2 m R^(m-1) k / J_(m-1)(x)
  const dd = tmp[0] * tmp[0] + tmp[1] * tmp[1], sc = 2 * m * pow(R, m - 1);
  const cr = (sc * (kr * tmp[0] + ki * tmp[1])) / dd, ci = (sc * (ki * tmp[0] - kr * tmp[1])) / dd;
  let peak = 1e-30;
  for (let j = 0; j < NR; j++) {
    const r = (R * j) / (NR - 1);
    bes(kr * r, ki * r, m, tmp2);
    T.g0r[j] = cr * tmp2[0] - ci * tmp2[1];
    T.g0i[j] = cr * tmp2[1] + ci * tmp2[0];
    peak = max(peak, sqrt(T.g0r[j] * T.g0r[j] + T.g0i[j] * T.g0i[j]));
  }
  const k = amp / peak;
  for (let j = 0; j < NR; j++) {
    T.g0r[j] *= k;
    T.g0i[j] *= k;
  }
}

// Everything that depends only on where the two disks stand.
function geometry(S, D, xo) {
  const g = S.geo, y1 = CY - D / 2, y2 = CY + D / 2;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, dx = x - CX - xo, dy1 = y - y1, dy2 = y - y2;
      const r1 = max(0.6, sqrt(dx * dx + dy1 * dy1)), r2 = max(0.6, sqrt(dx * dx + dy2 * dy2));
      const l1 = log(r1), l2 = log(r2);
      // Each wire's log potential, zero 60 LEDs away, so that a net current does not push the haze off.
      g.Na[p] = -l1 + log(60);
      g.Nb[p] = l2 - log(60);
      g.Da[p] = dy1 / (r1 * r1);
      g.Db[p] = dy2 / (r2 * r2);
      let rr = 0, th = 0;
      if (r1 < R + 0.7) {
        g.id[p] = 1;
        rr = r1;
        g.ct[p] = dy1 / r1;
        th = atan2(dy1, dx);
      } else if (r2 < R + 0.7) {
        g.id[p] = 2;
        rr = r2;
        g.ct[p] = -dy2 / r2;
        th = atan2(dy2, dx);
      } else g.id[p] = 0;
      g.rr[p] = rr;
      for (let m = 1; m <= MM; m++) {
        g.cm[m - 1][p] = cos(m * th);
        g.sm[m - 1][p] = sin(m * th);
      }
      // Where this pixel falls in the radial tables.
      const f = (cl(rr, 0, R) / R) * (NR - 1), i0 = min(NR - 2, floor(f));
      g.i0[p] = i0;
      g.w[p] = f - i0;
    }
  S.gD = D;
  S.gX = xo;
}

export function setup(params) {
  const n = W * H, ts = [], ph = [], ss = [], sp = [];
  for (let k = 0; k < NT; k++) {
    ts.push(mk());
    ph.push(1.3 * k * k + 0.7 * k);
  }
  for (let q = 0; q < NS; q++) {
    ss.push(mk());
    sp.push(2.1 * q + 0.37 * q * q);
  }
  const prof = () => Array.from({ length: 2 * MM }, () => new Float64Array(NR));
  const cm = [], sm2 = [];
  for (let m = 0; m < MM; m++) {
    cm.push(new Float32Array(n));
    sm2.push(new Float32Array(n));
  }
  params.s = {
    hue: 0, speed: 2, depth: 0, gap: 0.06, dq: 0,
    T: 0, eps: 0, ph, sp, gD: -1, gX: 0, c: [0, 0, 0], c2: [0, 0, 0], ts, ss,
    geo: { Na: new Float32Array(n), Nb: new Float32Array(n), Da: new Float32Array(n), Db: new Float32Array(n), id: new Uint8Array(n), rr: new Float32Array(n), ct: new Float32Array(n), i0: new Uint8Array(n), w: new Float32Array(n), cm, sm: sm2 },
    A: new Float32Array(n), amb: new Float32Array(n), aph: Array.from({ length: NW }, (_, i) => 2.3 * i),
    colC: WK.map((k) => Float32Array.from({ length: W }, (_, x) => cos(k[0] * (x - CX)))),
    colS: WK.map((k) => Float32Array.from({ length: W }, (_, x) => sin(k[0] * (x - CX)))),
    rowC: WK.map(() => new Float32Array(H)), rowS: WK.map(() => new Float32Array(H)),
    G0: new Float64Array(NR), G1: new Float64Array(NR), G0b: new Float64Array(NR), G1b: new Float64Array(NR),
    // [wire][2 (m - 1) + 0 or 1] the cos and sin parts of each multipole
    GS: [prof(), prof()],
    u: { l: 0, d: 0, l2: 0, d2: 0, pk: 1 },
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.hue = k[0];
  S.speed = cl(k[1], 0.2, 3);
  S.depth = cl(k[2], 0, 1);
  S.gap = cl(k[3], 0, 1);
  // The clock runs at Speed / 2, so a Speed of 2 is one second a second.
  const h = d * S.speed / 2;
  S.T += h;
  const T = S.T;
  // The skin depth, the gap and the split of the current between the two wires
  // each wander on two periods between 40 and 120 seconds, none of which
  // divides another: skin depth 47 and 83, gap 61 and 109, split 71 and 97.
  const wd = 0.6 * sin((TWO_PI * T) / 47 + 0.5) + 0.4 * sin((TWO_PI * T) / 83 + 1.7);
  const wg = 0.6 * sin((TWO_PI * T) / 61 + 2.1) + 0.4 * sin((TWO_PI * T) / 109 + 0.3);
  S.eps = 0.35 * (0.6 * sin((TWO_PI * T) / 71 + 1.1) + 0.4 * sin((TWO_PI * T) / 97 + 2.9));
  const delta = 0.08 * pow(8.75, S.depth) * R * (1 + 0.4 * wd);
  const D = 2 * R + cl((3 + 27 * S.gap) * (1 + 0.4 * wg), 1.2, 30);
  // The pair also sways sideways by up to 6 LEDs on periods of 53 and 89.
  const xo = 6 * (0.6 * sin((TWO_PI * T) / 53 + 0.2) + 0.4 * sin((TWO_PI * T) / 89 + 1.4));
  if (abs(D - S.gD) > 0.08 || abs(xo - S.gX) > 0.08) geometry(S, D, xo);
  for (let i = 0; i < NW; i++) {
    S.aph[i] += TWO_PI * F0 * WR[i] * (1 + 0.15 * sin((TWO_PI * T) / (29 + 3.7 * i) + i)) * h;
    for (let y = 0; y < H; y++) {
      const a = WK[i][1] * (y - CY) + S.aph[i];
      S.rowC[i][y] = cos(a);
      S.rowS[i][y] = sin(a);
    }
  }
  // The return current is the same current a little late, as on a line with a
  // length to it: a delay of up to 0.8 seconds that swings on periods of 43 and 79.
  const tau = 0.8 * (0.6 * sin((TWO_PI * T) / 43 + 0.9) + 0.4 * sin((TWO_PI * T) / 79 + 2.2));
  const G0 = S.G0, G1 = S.G1, G0b = S.G0b, G1b = S.G1b, u = S.u;
  G0.fill(0);
  G1.fill(0);
  G0b.fill(0);
  G1b.fill(0);
  for (const wire of S.GS) for (const a of wire) a.fill(0);
  u.l = 0;
  u.d = 0;
  u.l2 = 0;
  u.d2 = 0;
  let pk2 = 0;
  for (let q = 0; q < NT; q++) {
    // Each tone drifts in rate on its own slow beat.
    const f = F0 * RATE[q] * (1 + 0.12 * sin((TWO_PI * T) / (23 + 3.1 * q) + 1.7 * q));
    S.ph[q] += TWO_PI * f * h;
    const t = S.ts[q];
    tone(t, delta / sqrt(RATE[q]), D);
    // Each tone's strength also swells and fades on a period of its own,
    // between 37 and 148 seconds, so the mix of skin depths keeps changing.
    const a = AMP[q] * (1 + 0.6 * sin((TWO_PI * T) / (37 + 11.3 * q) + 2.3 * q)), cp = cos(S.ph[q]), sp = sin(S.ph[q]);
    const dl = TWO_PI * F0 * RATE[q] * tau, cq = cos(S.ph[q] - dl), sq = sin(S.ph[q] - dl);
    for (let j = 0; j < NR; j++) {
      G0[j] += a * (t.g0r[j] * cp - t.g0i[j] * sp);
      G1[j] += a * (t.g1r[j] * cp - t.g1i[j] * sp);
      G0b[j] += a * (t.g0r[j] * cq - t.g0i[j] * sq);
      G1b[j] += a * (t.g1r[j] * cq - t.g1i[j] * sq);
    }
    // The current in each wire now, and the dipole's share of the flux function.
    u.l += a * cp;
    u.d += a * (t.br * cp - t.bi * sp);
    u.l2 += a * cq;
    u.d2 += a * (t.br * cq - t.bi * sq);
    pk2 += (a * t.peak) * (a * t.peak);
  }
  // The stray tables only follow the skin depth, which drifts slowly, so they
  // are rebuilt when it has moved by 1.5 percent.
  const dq = round(log(delta) / 0.015);
  const rebuild = dq !== S.dq;
  S.dq = dq;
  const amp = (STRAY + 0.15 * S.depth) * S.ts[0].peak;
  for (let q = 0; q < NS; q++) {
    const wire = q >= PER ? 1 : 0, m = floor((q % PER) / TPM) + 1;
    const f = F0 * SRATE[q] * (1 + 0.1 * sin((TWO_PI * T) / (19 + 2.3 * q) + 0.9 * q));
    S.sp[q] += TWO_PI * f * h;
    const t = S.ss[q];
    if (rebuild) stray(t, m, exp(dq * 0.015) / sqrt(SRATE[q]), 1);
    const ka = amp;
    // The angle of the stray field turns slowly and wobbles.
    const al = 0.9 * q + TWO_PI * SROT[q] * T + 0.5 * sin((TWO_PI * T) / (17 + 2.3 * q));
    const cp = cos(S.sp[q]), sp = sin(S.sp[q]), ca = cos(al), sa = sin(al);
    const A = S.GS[wire][2 * (m - 1)], B = S.GS[wire][2 * (m - 1) + 1];
    for (let j = 0; j < NR; j++) {
      const v = ka * (t.g0r[j] * cp - t.g0i[j] * sp);
      A[j] += v * ca;
      B[j] += v * sa;
    }
  }
  // Ten tones rarely peak together, so the picture is scaled to what the
  // wire carries this frame, with a floor so that a moment of nearly no
  // current is not blown up to full.
  let top = 0;
  for (let j = 0; j < NR; j++) {
    let v = max(abs(G0[j]) + abs(G1[j]), abs(G0b[j]) + abs(G1b[j]));
    for (let w = 0; w < 2; w++) {
      let e = 0;
      for (let a = 0; a < 2 * MM; a++) e += abs(S.GS[w][a][j]);
      top = max(top, v + e);
    }
  }
  u.pk = max(top * (1 + abs(S.eps)), 0.5 * sqrt(pk2 / 2));
}

export function draw(display, params) {
  const S = params.s;
  if (!S || S.gD < 0) return;
  const g = S.geo, A = S.A, u = S.u, G0 = S.G0, G1 = S.G1, G0b = S.G0b, G1b = S.G1b, c = S.c, c2 = S.c2;
  const inv = 1 / u.pk, lg = 1 / log(1 + GAIN);
  const h0 = S.hue + 0.06, hOut = h0, hIn = h0 + 0.43, hLine = h0 + 0.6;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      A[p] = (1 + S.eps) * (u.l * g.Na[p] + u.d * g.Da[p]) + (1 - S.eps) * (u.l2 * g.Nb[p] + u.d2 * g.Db[p]);
      let a = 0;
      for (let i = 0; i < NW; i++) a += AW * (S.colC[i][x] * S.rowC[i][y] - S.colS[i][x] * S.rowS[i][y]);
      S.amb[p] = a;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      // The flux function outside the wires: a line wherever it crosses a
      // level, and a cool haze that follows its sign.
      const a0 = A[p];
      const ax = (A[y * W + min(W - 1, x + 1)] - A[y * W + max(0, x - 1)]) * 0.5;
      const ay = (A[min(H - 1, y + 1) * W + x] - A[max(0, y - 1) * W + x]) * 0.5;
      const gr = sqrt(ax * ax + ay * ay) + 1e-4;
      const q = a0 / DA - 0.5, fr = abs(q - round(q)) * DA;
      const dist = fr / gr, pitch = DA / gr;
      const line = exp(-(dist * dist) / 1.8) * sm(2.5, 5, pitch);
      // The cables further off move the haze but not the lines.
      const am = S.amb[p], haze = 0.5 + 0.5 * Math.tanh((0.6 * a0 + am) / 0.45);
      hsv(hLine + 0.07 * Math.tanh(am / 0.4), 0.62 - 0.25 * line, 0.1 + 0.24 * haze + 0.4 * line, c);
      let r = c[0], gg = c[1], bb = c[2];
      const id = g.id[p];
      if (id) {
        const rr = g.rr[p], ct = g.ct[p], i0 = g.i0[p], w = g.w[p], i1 = i0 + 1, v = 1 - w;
        const cov = cl(R + 0.5 - rr, 0, 1);
        // The current density here, from the radial profiles the tones add up to.
        let j;
        if (id === 1) j = (1 + S.eps) * (G0[i0] * v + G0[i1] * w + ct * (G1[i0] * v + G1[i1] * w));
        else j = -(1 - S.eps) * (G0b[i0] * v + G0b[i1] * w + ct * (G1b[i0] * v + G1b[i1] * w));
        const GS = S.GS[id - 1];
        for (let m = 0; m < MM; m++) {
          const a = GS[2 * m], b = GS[2 * m + 1];
          j += (a[i0] * v + a[i1] * w) * g.cm[m][p] + (b[i0] * v + b[i1] * w) * g.sm[m][p];
        }
        const s = j * inv;
        const lvl = log(1 + GAIN * min(1, abs(s))) * lg;
        hsv(s >= 0 ? hOut : hIn, 0.92 - 0.55 * lvl * lvl * lvl, 0.04 + 0.96 * lvl, c2);
        // The rim of the metal shows even where the current crosses zero.
        const rim = 0.2 * exp(-((rr - R + 0.3) * (rr - R + 0.3)) / 0.5);
        r = r * (1 - cov) + (c2[0] + rim) * cov;
        gg = gg * (1 - cov) + (c2[1] + rim * 0.8) * cov;
        bb = bb * (1 - cov) + (c2[2] + rim * 0.7) * cov;
      }
      display.setPixel(x, y, round(cl(r, 0, 1) * 255), round(cl(gg, 0, 1) * 255), round(cl(bb, 0, 1) * 255));
    }
}
