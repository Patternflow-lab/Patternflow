// ===== Patternflow pattern =====
// Title:   Beam Filaments
// Family:  filamentation
// Idea:    A wide laser beam crosses a self-focusing medium and the ripples on its flat face grow by modulational instability into bright filaments, a saturable nonlinear Schrödinger equation solved by split-step Fourier on the panel's own 64 by 128 torus, so that the filaments wander, merge, split and push each other about for as long as it runs, each drawn with a cream core and conical-emission rings coloured by the local wavenumber of its light over the blue pedestal of the beam.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: modulational instability of a plane wave in a self-focusing medium, where a ripple of wavenumber k grows at (k/2) sqrt(4 I0 F'(I0) - k^2) (Vladimir Bespalov and Vladimir Talanov, 1966, from memory); filamentation of intense laser beams, the collapse arrested by saturation and by nonlinear absorption (Marburger's review of self-focusing, 1975, and Couairon and Mysyrowicz, 2007, from memory); the saturable nonlinearity F(I) = g I / (1 + I / Is) of photorefractive and atomic-vapour media (from memory); conical emission round a filament (from memory); the split-step Fourier method for the nonlinear Schrödinger equation (Hardin and Tappert, 1973, from memory); original drawing, pattern round 287
// Round:   287
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Power=0.8..3, Spacing=-1..1, Tilt=-1..1
//
// Knob 1: Hue. Turns every colour once round the grey axis. At 0 a filament is cream at the core, then gold, rose, magenta, violet, blue and cyan as the wavenumber of its light grows toward the rim, over a deep blue pedestal. The pedestal leans only 70 degrees either way (a sine of the turn), so no setting of Hue lets it go brown.
// Knob 2: Power. 0.8 to 3, opening at 2. The beam's intensity as a share of the medium's saturation intensity, K2 / 2: 0.4, 1 and 1.5. The ripple wavelength stays where Spacing puts it, so Power changes what the filaments are made of, not how many there are (a mean of 41, 42 and 44 at the three). At 0.4 they are small round beads, 4.5 to 5 LED across at half height, peaking at 2.6 saturation intensities. At 1 the beads are brighter (3.8) and have short arcs between them. At 1.5 they peak at 4.2 and are about 5.5 LED across, and most of them are strung into chains and ribbons that bend round dark holes.
// Knob 3: Spacing. -1 to 1, opening at 0. The wavelength of the fastest-growing ripple: 14 x 2^(0.35 K3) LED below 0 and 14 x 2^(0.2 K3) above, so 11 at -1, 14 at the opening and 16.1 at 1. The filaments sit about one wavelength apart, so the panel holds a mean of 60 beads at -1, 42 at the opening and 33 at 1 (counted every second for 240 s), and a bead is 4.5, 5 and 6 LED across at half height. A change eases in over 0.5 s and the field takes some seconds to grow into it.
// Knob 4: Tilt. -1 to 1, opening at 0.06. The beam walks across the medium, and the whole pattern slides with it without changing: 6 x sign(K4) x |K4|^1.4 LED a second, 0.12 at the opening, 2.3 at 0.5 and 6 at 1, negative the other way. The direction is 0.9 + 1.3 sin(0.041 t) + 0.8 sin(0.0137 t + 1.3) + 0.5 sin(0.067 t + 0.4) radians with t in seconds, three slow sines of their own, so a slide never settles on a line that wraps the panel's 64 by 128 and brings the picture back (a fixed direction of 63 degrees did that: 64 / 3.6 and 128 / 7.1 are 17.8 s and 18.0 s, and the frames came back).
//
// The model. psi(x, y, z) is the field of a beam on a 64 by 128 torus, lengths in LED, and z, the distance down the medium, is the time of the panel. i psi_z = -1/2 del^2 psi - F(|psi|^2) psi - i beta |psi|^4 psi, with F(I) = g I / (1 + I) in units of the saturation intensity. A flat beam of intensity I0 is unstable to ripples. One of wavenumber k grows at (k/2) sqrt(4 I0 F'(I0) - k^2), fastest at k_m^2 = 2 g I0 / (1 + I0)^2, and g is set from Spacing so that k_m = 2 pi / spacing, which makes the fastest rate k_m^2 / 2, 0.100 a unit of z at 14 LED, whatever Power is. A panel second is 8 (spacing / 14)^2 units of z, 8 at the opening.
// One step is the nonlinear phase and the absorption in x space, a 2D FFT (radix-2, written out here), the free flight in k space, and the inverse FFT, twice a frame at dz = 8 (spacing / 14)^2 / 60. The free flight turns each mode by -k^2 dz / 2 and by -v.k dz for the walk-off, takes e^(-0.01 dz) off every mode but k = 0, and rolls off the high wavenumbers by exp(-4 (|k| / 2)^8 dz). The mean mode is pulled toward the beam's amplitude at 0.05 a unit of z with its own phase kept. The first update seeds a flat beam with 10 percent noise in a ring of wavenumbers 0.4 k_m wide and runs 220 steps of twice the size, 0.2 s of CPU in Node.
// What the loss and the pull are for. With the first version (no absorption, only the mean mode pulled) the filaments soaked the beam into flat-topped blobs 10 LED across at 40 to 95 saturation intensities, their count fell from 27 to 16 in 60 s as they coalesced, and the field between them sat at 0.01. With beta = 0.4 g / 36 nothing climbs past about 5 saturation intensities (a bead's own peak runs 2.6 to 4.2), as the plasma holds the intensity of a real filament, the excess leaves as the rings, the beam refills the gaps, and the beads come and go for as long as it runs. The beam's power breathes by 16 and 10 percent on two sines (periods 146 s and 367 s), which keeps the count from settling: over 240 s it ranges 27 to 64 at Power 0.8 and 31 to 54 at the opening.
//
// What was checked, with the file's own step:
// - Growth. A 1e-6 ripple on the flat beam, seeded in a copy with the loss, the pull and the absorption off and the slope taken between two late times, grows at 0.0986, 0.1625 and 0.0759 a unit of z at 14, 11 and 16.1 LED against 0.0988, 0.1628 and 0.0761 from the formula, at Power 0.4 and 1.5 alike.
// - Power. With the loss, the pull, the absorption and the roll-off all off, the mean intensity holds to 2e-15 over 300 steps. The roll-off alone takes 11.7 percent over 60 s at the opening, and it is the only thing that carries power out of the highest wavenumbers.
// - Time step. The intensity after 3 s against a run at dz / 16 differs by 1.1e-2 (relative L2) at the shipped dz at the opening, 6.1e-3 at Power 3 and spacing 16.1, and 5.7e-3 at Power 0.8 and spacing 11. At the opening it falls 2.1 and then 2.3 times a halving, which is first order: the split is the plain kick-then-flight one.
// - Staying alive. Beads (local maxima of the intensity above 1.5 times its mean, in a 5 by 5 window) counted every second for 900 s, mean and range, then the mean of each third: 41.9 (31 to 57; 41.9, 41.6, 42.2) at the opening, 58.8 (34 to 94; 58.2, 58.8, 59.4) with every knob at its minimum, 29.1 (20 to 47; 30.5, 29.2, 27.6) at its maximum, 39.8 (30 to 54; 39.5, 39.9, 40.1) and 39.3 (27 to 60; 38.8, 39.2, 39.9) at two places between. Nothing dies, and nothing collapses into a few big lumps.
// - Frame. 1.5 to 1.8 ms of CPU for the steps and 1.4 to 1.6 ms for the picture, 3.0 to 3.5 ms in all, in Node (the first update is 0.17 to 0.23 s).
//
// Drawn for the eye and not physics: the tone, a logarithm of the intensity over its brightest LED followed slowly (40 to 1, raised to 1.55), with a floor of 0.16 for the pedestal; the pedestal's blue; the ramp from cream to cyan, which is an arrangement by wavenumber, where the rings of a real conical emission are ordered by wavelength; the 0.2 sine of the direction that tints a filament by where it is heading; the whitening of the cores; the gentler exposure at high Power (divided by 1 + 0.15 (I0 - 1)); the limit on the pedestal's hue; the wandering walk-off direction; and the slow breathing of the beam's power. The local wavenumber is the current Im(psi* grad psi) over the intensity, each blurred once by a [1 2 1] / 4 kernel in x and in y, so that it does not jump at the zeros of the field.

const W = 64, H = 128, N = W * H;
const { sqrt, sin, cos, atan2, exp, min, max, pow, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- radix-2 FFT
function plan(n) {
  const lg = Math.round(Math.log2(n)), rev = new Uint16Array(n), c = new Float64Array(n / 2), s = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < lg; b++) if (i & (1 << b)) r |= 1 << (lg - 1 - b);
    rev[i] = r;
  }
  for (let i = 0; i < n / 2; i++) { c[i] = cos((TAU * i) / n); s[i] = -sin((TAU * i) / n); }
  return { n, rev, c, s };
}
const PX = plan(W), PY = plan(H);
const TR = new Float64Array(H), TI = new Float64Array(H);
function fft(p, re, im, o, inv) {
  const { n, rev, c, s } = p, sg = inv ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      let t = re[o + i]; re[o + i] = re[o + j]; re[o + j] = t;
      t = im[o + i]; im[o + i] = im[o + j]; im[o + j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len;
    for (let i = o; i < o + n; i += len)
      for (let k = 0, t = 0; k < half; k++, t += step) {
        const wr = c[t], wi = sg * s[t], a = i + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
  }
}
function fft2(re, im, inv) {
  for (let y = 0; y < H; y++) fft(PX, re, im, y * W, inv);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) { TR[y] = re[y * W + x]; TI[y] = im[y * W + x]; }
    fft(PY, TR, TI, 0, inv);
    for (let y = 0; y < H; y++) { re[y * W + x] = TR[y]; im[y * W + x] = TI[y]; }
  }
}

// ---- the medium
const NS = 2;               // split steps a frame
const ZPS0 = 8;             // model z a second at the opening spacing; it scales as the spacing squared
const LAM0 = 14;            // opening spacing of the ripples, LED
const GAMMA = 0.01;         // loss on every mode but the mean, per unit of z
const GP = 0.05;            // pull of the mean mode toward the beam's amplitude, per unit of z
const BETA = 0.4 / 36;      // three-photon-like absorption beta |psi|^4, as a share of g: clamps the peak near 5 saturation intensities
const KC = 2.0;             // spectral roll-off, rad per LED
const PRE = 220;            // steps of the first update, each twice the usual
const VMAX = 6;             // fastest walk-off, LED a second

// ---- the picture
const TONE = 40, PED = 0.16, GAM = 1.55;
const sm = (a, b, v) => { v = cl((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
// colour by wavenumber, from the core out: cream, gold, rose, magenta, violet, blue, cyan
const RAMP = [[0, 1.0, 0.92, 0.78], [0.18, 1.0, 0.72, 0.22], [0.4, 1.0, 0.3, 0.32], [0.62, 0.85, 0.15, 0.85], [0.85, 0.3, 0.3, 1.0], [1.1, 0.1, 0.75, 1.0], [1.5, 0.1, 0.9, 0.65]];

export function setup(params) {
  const S = {
    first: true, k: null, acc: 0, t: 0,
    re: new Float64Array(N), im: new Float64Array(N),
    I: new Float32Array(N), jx: new Float32Array(N), jy: new Float32Array(N),
    tx: new Float32Array(N), ty: new Float32Array(N), ti: new Float32Array(N),
    ax: new Float64Array(W), bx: new Float64Array(W), ay: new Float64Array(H), by: new Float64Array(H),
    kx: new Float64Array(W), ky: new Float64Array(H),
    i0: 1, lam: 12, vx: 0, vy: 0, hue: 0, pk: 4,
  };
  for (let i = 0; i < W; i++) S.kx[i] = (TAU / W) * (i <= W / 2 ? i : i - W);
  for (let i = 0; i < H; i++) S.ky[i] = (TAU / H) * (i <= H / 2 ? i : i - H);
  params.s = S;
}

// model z a second: it scales as the spacing squared, so that every spacing grows its ripples in the same time
const zps = (S) => ZPS0 * pow(S.lam / LAM0, 2);

function knobs(S, jump, d) {
  const K = S.k;
  const k3 = cl(K[2], -1, 1), i0 = cl(K[1], 0.8, 3) * 0.5, lam = LAM0 * pow(2, (k3 < 0 ? 0.35 : 0.2) * k3);
  const a = jump ? 1 : 1 - exp(-d / 0.5);
  S.i0 += (i0 - S.i0) * a; S.lam += (lam - S.lam) * a;
  // walk-off: LED a second, turned into LED per unit of z, along a direction that wanders on slow sines of its own
  const kv = cl(K[3], -1, 1), t = S.t, th = 0.9 + 1.3 * sin(0.041 * t) + 0.8 * sin(0.0137 * t + 1.3) + 0.5 * sin(0.067 * t + 0.4);
  const v = (kv < 0 ? -1 : 1) * pow(abs(kv), 1.4) * VMAX / zps(S);
  S.vx += (v * cos(th) - S.vx) * a; S.vy += (v * sin(th) - S.vy) * a;
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.3));
}

function seed(S) {
  const { re, im } = S;
  const a0 = sqrt(S.i0);
  for (let i = 0; i < N; i++) { re[i] = Math.random() - 0.5; im[i] = Math.random() - 0.5; }
  fft2(re, im, false);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = sqrt(S.kx[x] * S.kx[x] + S.ky[y] * S.ky[y]), km = TAU / S.lam;
    const f = exp(-pow((k - km) / (0.4 * km), 2));
    const o = y * W + x;
    re[o] *= f; im[o] *= f;
  }
  fft2(re, im, true);
  let s2 = 0;
  for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; s2 += re[i] * re[i] + im[i] * im[i]; }
  const sc = 0.1 * a0 / sqrt(s2 / N);
  for (let i = 0; i < N; i++) { re[i] = a0 + re[i] * sc; im[i] = im[i] * sc; }
}

function step(S, dz) {
  const { re, im, kx, ky, ax, bx, ay, by } = S;
  const I0 = S.i0, km = TAU / S.lam, g = km * km * (1 + I0) * (1 + I0) / (2 * I0), beta = BETA * g;
  // kick
  for (let i = 0; i < N; i++) {
    const r = re[i], m = im[i], I = r * r + m * m, th = g * I / (1 + I) * dz, ab = exp(-beta * I * I * dz);
    const c = cos(th) * ab, s = sin(th) * ab;
    re[i] = r * c - m * s; im[i] = r * s + m * c;
  }
  fft2(re, im, false);
  // zero mode pump
  const a0 = sqrt(re[0] * re[0] + im[0] * im[0]), A0 = sqrt(I0 * (1 + 0.16 * sin(0.043 * S.t + 0.7) + 0.1 * sin(0.0171 * S.t + 2.1))) * N;
  if (!(a0 < 1e12)) { seed(S); return; }
  const f0 = a0 > 1e-9 ? (a0 + GP * dz * (A0 - a0)) / a0 : 1;
  const r0 = re[0] * f0, m0 = im[0] * f0;
  // free flight
  const dm = exp(-GAMMA * dz) / N;
  for (let x = 0; x < W; x++) {
    const k = kx[x], ph = -0.5 * k * k * dz - S.vx * k * dz, dmp = exp(-pow(abs(k) / KC, 8) * dz * 4);
    ax[x] = cos(ph) * dmp; bx[x] = sin(ph) * dmp;
  }
  for (let y = 0; y < H; y++) {
    const k = ky[y], ph = -0.5 * k * k * dz - S.vy * k * dz, dmp = exp(-pow(abs(k) / KC, 8) * dz * 4);
    ay[y] = cos(ph) * dmp; by[y] = sin(ph) * dmp;
  }
  for (let y = 0; y < H; y++) {
    const cy = ay[y] * dm, sy = by[y] * dm;
    for (let x = 0; x < W; x++) {
      const o = y * W + x, cr = ax[x] * cy - bx[x] * sy, ci = ax[x] * sy + bx[x] * cy;
      const r = re[o], m = im[o];
      re[o] = r * cr - m * ci; im[o] = r * ci + m * cr;
    }
  }
  re[0] = r0 / N; im[0] = m0 / N;
  fft2(re, im, true);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  const frame = () => {
    const dz = zps(S) / (30 * NS);
    for (let n = 0; n < NS; n++) step(S, dz);
  };
  if (S.first) {
    S.first = false;
    knobs(S, true, 0);
    seed(S);
    const dz2 = 2 * zps(S) / (30 * NS);
    for (let n = 0; n < PRE; n++) step(S, dz2);
  } else knobs(S, false, d);
  S.t += d;
  S.acc += d;
  while (S.acc >= 1 / 30) { frame(); S.acc -= 1 / 30; }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const { re, im, I, jx, jy, tx, ty, ti } = S;
  let imax = 0;
  for (let y = 0; y < H; y++) {
    const ym = ((y + H - 1) % H) * W, y0 = y * W, yp = ((y + 1) % H) * W;
    for (let x = 0; x < W; x++) {
      const xm = (x + W - 1) % W, xp = (x + 1) % W, o = y0 + x;
      const v = re[o] * re[o] + im[o] * im[o];
      I[o] = v; if (v > imax) imax = v;
      jx[o] = 0.5 * (re[o] * (im[y0 + xp] - im[y0 + xm]) - im[o] * (re[y0 + xp] - re[y0 + xm]));
      jy[o] = 0.5 * (re[o] * (im[yp + x] - im[ym + x]) - im[o] * (re[yp + x] - re[ym + x]));
    }
  }
  // auto exposure: the brightest LED, followed slowly
  S.pk += (imax - S.pk) * 0.03;
  const pk = max(S.pk, 0.5);
  const blur = (src, dst) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const xm = (x + W - 1) % W, xp = (x + 1) % W, o = y * W;
      tx[o + x] = 0.25 * src[o + xm] + 0.5 * src[o + x] + 0.25 * src[o + xp];
    }
    for (let y = 0; y < H; y++) {
      const ym = ((y + H - 1) % H) * W, yp = ((y + 1) % H) * W, o = y * W;
      for (let x = 0; x < W; x++) dst[o + x] = 0.25 * tx[ym + x] + 0.5 * tx[o + x] + 0.25 * tx[yp + x];
    }
  };
  blur(jx, ty); jx.set(ty);
  blur(jy, ty); jy.set(ty);
  blur(I, ti);
  // a saturated beam is lit more gently, so that Power at its top does not wash the panel out
  const eps = 0.01 * pk, lg = 1 / Math.log(1 + TONE), ks = 0.6 * TAU / S.lam, ex = 1 / (1 + 0.15 * max(0, S.i0 - 1));
  // hue about the grey axis
  const ang = S.hue * TAU, c = cos(ang), sn = sin(ang), kk = (1 - c) / 3, hh = sn / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  // the pedestal's own turn of hue, at most 70 degrees either way
  const pa = 1.22 * sin(S.hue * TAU), pc = cos(pa), ps = sin(pa), pk2 = (1 - pc) / 3, ph2 = ps / sqrt(3);
  const pr = (pc + pk2) * 0.12 + (pk2 - ph2) * 0.3 + (pk2 + ph2) * 0.95, pg = (pk2 + ph2) * 0.12 + (pc + pk2) * 0.3 + (pk2 - ph2) * 0.95, pb = (pk2 - ph2) * 0.12 + (pk2 + ph2) * 0.3 + (pc + pk2) * 0.95;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y * W + x;
    const kxx = jx[o] / (ti[o] + eps), kyy = jy[o] / (ti[o] + eps);
    const km = sqrt(kxx * kxx + kyy * kyy);
    const xx = min(I[o] / pk, 1);
    const v = PED + (1 - PED) * ex * pow(Math.log(1 + TONE * xx) * lg, GAM);
    const q = cl(km / ks + 0.2 * sin(atan2(kyy, kxx) + 1), 0, 1.5);
    // ramp
    let j = 1;
    while (j < RAMP.length - 1 && q > RAMP[j][0]) j++;
    const a = RAMP[j - 1], b = RAMP[j], f = cl((q - a[0]) / (b[0] - a[0]), 0, 1);
    let r = a[1] + (b[1] - a[1]) * f, g = a[2] + (b[2] - a[2]) * f, bl = a[3] + (b[3] - a[3]) * f;
    const wh = sm(0.6, 1, v) * 0.6;
    r += (1 - r) * wh; g += (1 - g) * wh; bl += (1 - bl) * wh;
    let R2 = m00 * r + m01 * g + m02 * bl, G2 = m10 * r + m00 * g + m12 * bl, B2 = m20 * r + m21 * g + m00 * bl;
    // the dim part is the beam's pedestal, a deep blue that leans a little with the hue knob; only the bright part takes the ramp
    const pd = 1 - sm(0.2, 0.55, v);
    R2 += (pr - R2) * pd; G2 += (pg - G2) * pd; B2 += (pb - B2) * pd;
    display.setPixel(x, y, (cl(R2, 0, 1) * v * 255) | 0, (cl(G2, 0, 1) * v * 255) | 0, (cl(B2, 0, 1) * v * 255) | 0);
  }
}
