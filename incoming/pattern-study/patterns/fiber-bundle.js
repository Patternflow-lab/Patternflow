// ===== Patternflow pattern =====
// Title:   Fiber Bundle
// Family:  fiberbundle
// Idea:    Twenty-two glowing strands hang under load from the top of the panel to the bottom, teal while slack and white-gold just before they go, and when one snaps the load jumps to its neighbours, which light up and snap in turn as a front of flashes crossing the bundle, while the stubs recoil to their anchors and fresh strands grow in from both ends.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the fibre bundle model of failure (Peirce's weakest-link chain, 1926; H. E. Daniels, 1945, equal load sharing with random strengths), local load sharing (Harlow and Phoenix, 1978), burst avalanches in bundles (Hemmer and Hansen, 1992; Kloster, Hansen and Hemmer, 1997) and creep rupture of fibres under load (Coleman, 1958); dates and names from memory; pattern round 281
// Round:   281
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Load=0.5..3, Sharing=-1..1, Disorder=-1..1
//
// Knob 1: Hue. Turns the whole palette once round the wheel: deep teal, cyan and a white-gold heat at 0, the same ramp a quarter of the way round at 0.25, back at 1.
// Knob 2: Load. 0.5 to 3, opening at 2. The applied load as a share of the bundle's critical load: 0.30 at 0.5, 0.69 at the opening, 0.96 at 3. Low, the strands stay cool and a fibre goes every few seconds. High, most are gold and white and cascades come back to back.
// Knob 3: Sharing. -1 to 1, opening at 0. How a break hands its load on: at -1 every survivor takes an equal part, so avalanches are global, flashes scattered all over the bundle at random heights; at 1 only the two nearest neighbours take it, so the damage stays in one crack that runs sideways across the bundle, each neighbour lighting hot at the crack tip.
// Knob 4: Disorder. -1 to 1, opening at 0.06. The spread of the fibre strengths, a Weibull shape from 14 (all nearly alike) at -1 to 1.4 (very mixed) at 1. Alike, every strand sits at the same colour and a break sets off a long run. Mixed, a few weak ones flash alone all the time and nothing runs far.
//
// The model. Twenty-two fibres sit side by side round a ring (the ends meet, so no fibre is an edge) and share one applied load F, in units of the bundle's critical load. A
// fibre has a strength s drawn from a Weibull law of shape m, kept as the fibre's own random number so that turning Disorder re-maps every strength at once. An intact
// fibre carries a stress that is a blend of the two sharing rules: s_eq = F N / n for n intact fibres, and s_loc = F (1 + (kl + kr) / 2) where kl and kr count the
// broken fibres to its left and right, so a broken run of k hands half of its k to each side. Sharing blends them. A fibre also wears: its damage D grows by (r^6) / T0
// per second where r = stress / (s (1 - D)), and it snaps when r reaches 1, so a loaded strand creeps from teal to white-gold and goes. Every break recomputes every
// stress; a fibre pushed past r = 1 snaps 0.04 to 0.13 s later, which is what makes the cascade run as a front. A broken fibre's two stubs recoil to their anchors, and its
// lane stays empty a moment before a new fibre, with a new strength, grows in from the top and the bottom and joins at a splice. The applied load carries three slow
// sines of 37, 89 and 157 s and now and then drops to about half and climbs back. Drawn and not modelled: the sway of each strand (a slack one wavers, a taut one is
// straight), the slow bend of the whole bundle, the pulses that run along a strand after a break, the glow, and the heat concentrating on a strand near the break
// that loaded it.

const W = 64, H = 128, N = 18;
const { floor, sqrt, exp, log, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const rnd = (a, b) => a + (b - a) * Math.random();

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
function rgb2h(r, g, b) {
  const mx = max(r, g, b), mn = min(r, g, b), d = mx - mn;
  if (d < 1e-6) return 0;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  return h < 0 ? h + 1 : h;
}

// ---- constants
const DT = 1 / 30;         // model step
const PRE = 90;            // seconds of model time run before the first frame
const RHO = 2.6;             // creep exponent: wear per second goes as r to this power
const TR = 5;              // seconds a spliced-in fibre takes to take up its load
const GB = 0.6;            // the grips pay out over this span of intact share above ga, which Disorder sets
const TF = 30, KB = 0.02;   // the load's climb time, and the share of it a break takes off
const GA0 = 0.05, GA1 = 0.05;
const CC = 0.5;            // compliance of the grips, as a share of the bundle's own stiffness; 0 is a dead weight
const AGE = 160;          // seconds a fibre would take to wear through on age alone
const WD = 6;              // how much faster strands wear when the strengths are very mixed
const T0 = 220;           // creep time scale, seconds
const PITCH = 3.5, XC = 32;
const CW = 64;             // speed of the pulse a break sends along a strand, LED a second
const LC = 9;              // length over which the extra load sits on a strand beside a break
const TARGET = 0.30;       // mean level the picture is held to, 0 to 1
const NEV = 48;            // events kept

export function setup(params) {
  const f64 = () => new Float64Array(N);
  const S = {
    t: 0, k: null, first: true,
    st: new Uint8Array(N),                     // 0 intact, 1 broken with stubs, 2 empty lane, 3 growing in
    u: f64(), D: f64(), yw: f64(), yb: f64(), tb: f64(), tw: f64(), doom: f64().fill(-1),
    ys: f64(), tgd: f64(), g1u: f64(), g1l: f64(), vu: f64(), vl: f64(), yt: f64(), tt: f64(),
    ag: f64(), fp: f64(), fq: f64(), fr: f64(), sig: f64(), sbase: f64(), om: f64(), dd: f64(), tj: f64().fill(-100), rp: f64(), rb: f64(), cy: f64(), cw: f64(), ten: f64(),
    f1: f64(), p1: f64(), w1: f64(), f2: f64(), p2: f64(), w2: f64(), wid: f64(), sgn: f64(),
    ev: [], bm: [], ecc: 0, gain: 1, ma: 0.3, nA: N, F: 0.8, ga: 0.2, wear: 0.02, sgl: 0.7, a: 0.66, m: 4, s0: 1,
    dph: 0, dr: 0, dnext: rnd(30, 70), ddep: 0.5, dhold: 0, dend: 0, dtau: 14,
    lp: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random()],
    bp: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random()],
    GX: new Float32Array(N * H), GR: new Float32Array(N * H), GK: new Float32Array(N * H),
    Pt: new Float32Array(H), Wb: new Float32Array(H),
    pal: new Float32Array(3 * 128), glow: new Float32Array(64), halo: new Float32Array(64),
    cx: new Float32Array(5), cy2: new Float32Array(5), ca: new Float32Array(5), cex: new Float32Array(5 * W), cey: new Float32Array(5),
    cph: [],
  };
  for (let i = 0; i < N; i++) {
    S.ag[i] = rnd(0.5, 1.5) / AGE; S.fp[i] = rnd(7, 16); S.fq[i] = TAU * Math.random(); S.fr[i] = rnd(19, 41);
    S.st[i] = 0; S.u[i] = rnd(0.003, 0.997); S.D[i] = Math.random() * 0.1;
    S.yw[i] = rnd(0.16, 0.84) * H;
    S.f1[i] = TAU / rnd(48, 90); S.p1[i] = TAU * Math.random(); S.w1[i] = TAU / rnd(4.3, 8.5) * (Math.random() < 0.5 ? 1 : -1);
    S.f2[i] = TAU / rnd(26, 44); S.p2[i] = TAU * Math.random(); S.w2[i] = TAU / rnd(2.9, 5.2) * (Math.random() < 0.5 ? 1 : -1);
    S.wid[i] = rnd(1.9, 2.6); S.sgn[i] = Math.random() < 0.5 ? -1 : 1;
    S.ten[i] = 0.4;
  }
  for (let k = 0; k < 64; k++) {
    const d = k / 8;
    S.glow[k] = exp(-d * d / (2 * 1.55 * 1.55));
    S.halo[k] = exp(-d * d / (2 * 4.3 * 4.3));
  }
  for (let k = 0; k < 5; k++) S.cph.push([rnd(17, 43), TAU * Math.random(), rnd(21, 59), TAU * Math.random(), rnd(13, 37), TAU * Math.random(), rnd(11, 18), rnd(26, 44)]);
  params.s = S;
}

// ---- the model
function strengthOf(S, i) {
  return S.s0 * pow(-log(S.u[i]), 1 / S.m);
}

// stress on every intact fibre: the blend of equal and local sharing. A fibre that has just
// been spliced in is slack and takes up its share over TR seconds (om runs 0 to 1).
function stress(S) {
  const a = S.a, T = S.t, om = S.om;
  let n = 0;
  for (let i = 0; i < N; i++) {
    om[i] = S.st[i] === 0 ? sm(0, 1, (T - S.tj[i]) / TR) : 0;
    n += om[i];
    S.dd[i] = 1 - om[i];
  }
  S.nA = 0;
  for (let i = 0; i < N; i++) if (S.st[i] === 0) S.nA++;
  // the grips pay out when the bundle is mostly gone, so it never fails all at once
    // the load also flutters faster than the machine can follow
  const flut = 1 + 0.05 * sin(TAU * T / 13 + S.lp[0] * 2) + 0.04 * sin(TAU * T / 19 + S.lp[1] * 2) + 0.03 * sin(TAU * T / 29 + S.lp[2] * 2);
  const x = n / N, F = S.F * flut * (1 + CC) * x / (x + CC) * sm(S.ga, S.ga + GB, x);
  S.sgl = x > 0 ? F / x : 0;
  for (let i = 0; i < N; i++) {
    if (S.st[i] !== 0) { S.sig[i] = 0; continue; }
    let kl = 0, kr = 0;
    for (let j = (i + N - 1) % N, c = 0; S.dd[j] > 0.001 && c < N; j = (j + N - 1) % N, c++) kl += S.dd[j];
    for (let j = (i + 1) % N, c = 0; S.dd[j] > 0.001 && c < N; j = (j + 1) % N, c++) kr += S.dd[j];
    const loc = F * (1 + (kl + kr) * 0.5);
    // the tension is never quite even across a bundle: each fibre carries a share that wanders by about a tenth
    const fl = 1 + 0.2 * sin(TAU * T / S.fp[i] + S.fq[i]) + 0.12 * sin(TAU * T / S.fr[i] + S.fq[i] * 2.3);
    S.sig[i] = om[i] * fl * (1 + S.ecc * (i - (N - 1) / 2) / ((N - 1) / 2)) * ((1 - a) * S.sgl + a * loc);
    S.sbase[i] = min(S.sig[i], om[i] * S.sgl);
  }
}

function breakFibre(S, i) {
  const T = S.t;
  S.st[i] = 1; S.tb[i] = T; S.doom[i] = -1;
  // where it parts: near the crack that loaded it when sharing is local, at its own weak point otherwise
  let y = S.yw[i];
  const a = S.a;
  let best = -1, bt = 1e9;
  for (const d of [-1, 1]) {
    const j = (i + d + N) % N;
    if (S.st[j] === 1 && T - S.tb[j] < 4 && T - S.tb[j] < bt) { bt = T - S.tb[j]; best = j; }
  }
  if (best >= 0 && Math.random() < 0.25 + 0.75 * a) y = S.yb[best] + (Math.random() + Math.random() + Math.random() - 1.5) * 4.2;
  y = cl(y, 12, H - 12);
  S.yb[i] = y;
  S.g1u[i] = rnd(6, 12); S.g1l[i] = rnd(6, 12);
  S.vu[i] = (y - S.g1u[i]) / rnd(3.2, 5.5); S.vl[i] = (H - y - S.g1l[i]) / rnd(3.2, 5.5);
  S.sgn[i] = Math.random() < 0.5 ? -1 : 1;
  S.F *= 1 - KB;
  S.ev.push({ j: i, y, t: T, a: 1, k: 0 });
  if (S.ev.length > NEV) S.ev.shift();
}

function gapU(S, i, tau) { return S.g1u[i] * (1 - exp(-tau / 0.3)) + S.vu[i] * tau; }
function gapL(S, i, tau) { return S.g1l[i] * (1 - exp(-tau / 0.3)) + S.vl[i] * tau; }

// the applied load: three slow sines, and now and then it drops to about half and climbs back
function loadNow(S, T) {
  const lp = S.lp;
  let mod = 1 + 0.09 * sin(TAU * T / 37 + lp[0]) + 0.07 * sin(TAU * T / 89 + lp[1]) + 0.05 * sin(TAU * T / 157 + lp[2]);
  if (S.dph === 0 && T > S.dnext) { S.dph = 1; S.ddep = rnd(0.25, 0.42); S.dhold = rnd(2, 6); S.dtau = rnd(6, 14); }
  if (S.dph === 1) { S.dr += DT / 1.4; if (S.dr >= 1) { S.dr = 1; S.dph = 2; S.dend = T + S.dhold; } }
  else if (S.dph === 2) { if (T > S.dend) S.dph = 3; }
  else if (S.dph === 3) { S.dr -= DT / S.dtau; if (S.dr <= 0) { S.dr = 0; S.dph = 0; S.dnext = T + rnd(50, 140); } }
  return mod * (1 - S.ddep * sm(0, 1, S.dr));
}

function simStep(S) {
  const T = (S.t += DT), K = S.k;
  const uL = cl((K[1] - 0.5) / 2.5, 0, 1);
  S.a = pow(cl(0.5 + 0.5 * K[2], 0, 1), 0.6);
  S.m = 14 * pow(0.1, cl(0.5 + 0.5 * K[3], 0, 1));
  S.s0 = pow(S.m * 2.718281828, 1 / S.m);
  S.wear = (1 + WD * cl(0.5 + 0.5 * K[3], 0, 1)) / T0;
  S.ga = GA0 + GA1 * cl(0.5 + 0.5 * K[3], 0, 1);
  // the machine: the load creeps up toward the cap the knob sets, and every break knocks it back a little
  // the pull is never quite along the axis, so one side of the bundle carries more than the other and that side rolls from one edge to the other
  S.ecc = 0.12 * sin(TAU * T / 29 + S.lp[1]) + 0.09 * sin(TAU * T / 47 + S.lp[2]) + 0.05 * sin(TAU * T / 73 + S.lp[0]);
  S.F += ((0.3 + 0.7 * uL) * loadNow(S, T) - S.F) * (DT / TF);
  stress(S);
  // wear, then the ones that have passed r = 1 are marked to snap a moment later
  for (let i = 0; i < N; i++) {
    if (S.st[i] !== 0) continue;
    const s = strengthOf(S, i);
    let r = S.sig[i] / (s * (1 - S.D[i]));
    if (r < 3) S.D[i] += DT * (pow(r, RHO) * S.wear + S.ag[i]);
    if (S.D[i] > 0.995) S.D[i] = 0.995;
    r = S.sig[i] / (s * (1 - S.D[i]));
    if (r >= 1 && S.doom[i] < 0) S.doom[i] = T + rnd(0.04, 0.13);
    else if (r < 0.94 && S.doom[i] >= 0) S.doom[i] = -1;       // the load has been taken off it in time
  }
  // snaps that are due
  let again = true, guard = 0;
  while (again && guard++ < N) {
    again = false;
    for (let i = 0; i < N; i++) {
      if (S.st[i] === 0 && S.doom[i] >= 0 && S.doom[i] <= T) {
        breakFibre(S, i);
        stress(S);
        for (let j = 0; j < N; j++) {
          if (S.st[j] !== 0 || S.doom[j] >= 0) continue;
          const r = S.sig[j] / (strengthOf(S, j) * (1 - S.D[j]));
          if (r >= 1) S.doom[j] = T + rnd(0.06, 0.14);
        }
        again = true;
      }
    }
  }
  // stubs recoil and retract, empty lanes wait, new fibres grow in
  for (let i = 0; i < N; i++) {
    const st = S.st[i];
    if (st === 1) {
      const tau = T - S.tb[i];
      if (S.yb[i] - gapU(S, i, tau) <= 0 && S.yb[i] + gapL(S, i, tau) >= H) { S.st[i] = 2; S.tw[i] = T + rnd(0.2, 0.8); }
    } else if (st === 2) {
      if (T >= S.tw[i]) {
        S.st[i] = 3; S.ag[i] = rnd(0.5, 1.5) / AGE; S.tt[i] = T; S.ys[i] = rnd(0.22, 0.78) * H; S.tgd[i] = rnd(2, 3.2);
        S.u[i] = rnd(0.003, 0.997);
      }
    } else if (st === 3) {
      if (T - S.tt[i] >= S.tgd[i]) {
        S.st[i] = 0; S.D[i] = 0; S.yw[i] = S.ys[i]; S.doom[i] = -1; S.tj[i] = T;
        S.ev.push({ j: i, y: S.ys[i], t: T, a: 0.6, k: 1 });
        if (S.ev.length > NEV) S.ev.shift();
      }
    }
  }
  // small stress waves that run along the strands that carry load
  for (let i = 0; i < N; i++) {
    if (S.st[i] !== 0 || S.om[i] < 0.9) continue;
    const r = S.sig[i] / (strengthOf(S, i) * (1 - S.D[i]));
    if (Math.random() < DT * (0.42 + 0.6 * min(r, 1)) && S.bm.length < 120) S.bm.push({ i, y: rnd(8, H - 8), v: rnd(14, 38) * (Math.random() < 0.5 ? 1 : -1), t: T, l: rnd(2, 3.6), a: rnd(0.4, 0.6), w: rnd(5, 10) });
  }
  while (S.bm.length && T - S.bm[0].t > 3.7) S.bm.shift();
  while (S.ev.length && T - S.ev[0].t > 3.2) S.ev.shift();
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
  if (S.first) {
    S.first = false;
    for (let a = 0; a < PRE; a += DT) simStep(S);
    S.acc = 0;
  }
  S.acc = (S.acc || 0) + d;
  while (S.acc >= DT) { simStep(S); S.acc -= DT; }
}

// ---- the picture
const STOPS = [
  [0.00, 0.02, 0.10, 0.14], [0.30, 0.03, 0.27, 0.36], [0.55, 0.05, 0.50, 0.62], [0.75, 0.22, 0.78, 0.86],
  [0.88, 0.78, 0.95, 0.80], [0.97, 1.00, 0.86, 0.42], [1.20, 1.00, 0.92, 0.66],
];
function buildPalette(S, hue) {
  const o = [0, 0, 0], P = S.pal;
  for (let q = 0; q < 128; q++) {
    const r = (q / 127) * 1.2;
    let k = 0;
    while (k < STOPS.length - 2 && r > STOPS[k + 1][0]) k++;
    const a = STOPS[k], b = STOPS[k + 1], f = cl((r - a[0]) / (b[0] - a[0]), 0, 1);
    const R = a[1] + (b[1] - a[1]) * f, G = a[2] + (b[2] - a[2]) * f, B = a[3] + (b[3] - a[3]) * f;
    const mx = max(R, G, B), mn = min(R, G, B);
    const h = rgb2h(R, G, B) + hue + 0.0;
    const sat = mx > 0 ? (mx - mn) / mx : 0;
    hsv(h, sat, mx, o);
    P[q * 3] = o[0]; P[q * 3 + 1] = o[1]; P[q * 3 + 2] = o[2];
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const T = S.t, hue = S.k[0] + 0.0;
  buildPalette(S, hue);
  const { GX, GR, GK, Pt, Wb, pal, glow, halo, st, ev, bm } = S;
  // the bundle's own geometry: pitch breathes with height, the whole bundle bends slowly
  const bp = S.bp;
  const nd = 0.12 + 0.13 * (0.5 + 0.5 * sin(TAU * T / 67 + bp[1] * 3)), yn = 64 + 34 * sin(TAU * T / 53 + bp[2]) * sin(TAU * T / 131 + bp[0] * 2);
  const wf = 0.96 + 0.06 * sin(TAU * T / 41 + bp[0]) + 0.025 * sin(TAU * T / 97 + bp[1]), sh = 2.4 * sin(TAU * T / 37 + bp[2]);
  for (let y = 0; y < H; y++) {
    const yy = (y + 0.5) / H;
    const nk = (y - yn) / 38;
    Pt[y] = PITCH * wf * (1.04 - nd * exp(-nk * nk) + 0.05 * sin(TAU * (yy * 0.9 - T / 61) + bp[0]));
    Wb[y] = (2.7 * sin(TAU * T / 43 + bp[1]) * sin(PI * yy) + 1.8 * sin(TAU * T / 71 + bp[2]) * sin(TAU * yy) + 1.0 * sin(TAU * (yy * 1.7 - T / 19) + bp[0]) * sin(PI * yy)) + sh * (2 * yy - 1);
  }
  // peak and base stress as a share of each fibre's present strength, and where the extra load sits
  for (let i = 0; i < N; i++) {
    S.cw[i] = 0;
    if (st[i] !== 0) continue;
    const s = strengthOf(S, i) * (1 - S.D[i]);
    S.rp[i] = S.sig[i] / s; S.rb[i] = S.sbase[i] / s;
    let wBest = 0, yc = 0;
    for (let d = -2; d <= 2; d++) {
      if (!d) continue;
      const j = (i + d + N) % N;
      if (st[j] !== 1) continue;
      const w = exp(-(T - S.tb[j]) / 10) * (abs(d) === 1 ? 1 : 0.4);
      if (w > wBest) { wBest = w; yc = S.yb[j]; }
    }
    S.cw[i] = wBest; S.cy[i] = yc;
    const tn = cl(S.rp[i] / 0.7, 0, 1);
    S.ten[i] += (tn - S.ten[i]) * 0.12;
  }
  // per fibre and row: where it is, how hot, how bright
  for (let i = 0; i < N; i++) {
    const s = st[i], o = i * H, c0 = i - (N - 1) / 2;
    if (s === 2) { for (let y = 0; y < H; y++) GK[o + y] = 0; continue; }
    const tau = T - S.tb[i];
    let amp = s === 0 ? 0.12 + 0.95 * pow(1 - S.ten[i], 2) : s === 1 ? 1.1 : 0.8;
    let yu = -1, yl = H + 1, ytop = -1, ybot = H + 1, ember = 0;
    if (s === 1) {
      yu = S.yb[i] - gapU(S, i, tau); yl = S.yb[i] + gapL(S, i, tau);
      ember = exp(-tau / 2.1);
    } else if (s === 3) {
      const x = cl((T - S.tt[i]) / S.tgd[i], 0, 1), e = 1 - (1 - x) * (1 - x);
      ytop = S.ys[i] * e; ybot = H - (H - S.ys[i]) * e;
    }
    const decay = s === 1 ? cl(1 - 0.6 * (tau / 5), 0.3, 1) : 1;
    const cI = S.cy[i], wI = S.cw[i], rP = S.rp[i], rB = S.rb[i];
    const dm = s === 0 && S.doom[i] >= 0 ? 1 : 0;
    const lj = 1.2 * sin(TAU * T / S.fr[i] + S.fq[i]) + 0.7 * sin(TAU * T / S.fp[i] + S.fq[i] * 1.7);
    for (let y = 0; y < H; y++) {
      const yc = y + 0.5;
      let X = XC + c0 * Pt[y] + Wb[y] + lj + amp * (sin(S.f1[i] * yc + S.p1[i] + S.w1[i] * T) + 0.6 * sin(S.f2[i] * yc + S.p2[i] - S.w2[i] * T));
      let r = 0, K = 1;
      if (s === 0) {
        const conc = wI > 0.01 ? 1 - wI + wI * exp(-((yc - cI) / LC) * ((yc - cI) / LC)) : 1;
        r = rB + (rP - rB) * conc;
        if (dm) { r += 0.25 + 0.2 * sin(T * 90 + i); }
      } else if (s === 1) {
        if (yc <= yu) {
          const dd = (yc - yu) / 2.2;
          r = 0.07 + 0.55 * exp(-tau / 0.7) * exp(-dd * dd);
          K = decay * sm(yu, yu - 3, yc);
        } else if (yc >= yl) {
          const dd = (yc - yl) / 2.2;
          r = 0.07 + 0.55 * exp(-tau / 0.7) * exp(-dd * dd);
          K = decay * sm(yl, yl + 3, yc);
        } else { r = 0.30 * ember; K = 0.8 * ember; }
      } else {
        if (yc <= ytop) {
          const dd = (yc - ytop) / 2.5;
          r = 0.16 + 0.5 * exp(-dd * dd); K = 0.8 * sm(ytop, ytop - 4, yc);
        } else if (yc >= ybot) {
          const dd = (yc - ybot) / 2.5;
          r = 0.16 + 0.5 * exp(-dd * dd); K = 0.8 * sm(ybot, ybot + 4, yc);
        } else K = 0;
      }
      // pulses from breaks that ran along this lane and its neighbours
      if (K > 0) {
        for (let e = 0; e < ev.length; e++) {
          const E = ev[e];
          if (E.k !== 0) continue;
          let dj = abs(E.j - i); if (dj > N / 2) dj = N - dj;
          if (dj > 2) continue;
          const te = T - E.t;
          const lf = dj === 0 ? 1 : dj === 1 ? 0.38 : 0.16;
          const dd = abs(yc - E.y) - CW * te;
          const wv = lf * exp(-te / 1.3) * exp(-dd * dd / (dj === 0 ? 70 : 36));
          r += 0.95 * wv;
          if (dj === 0) X += S.sgn[i] * 2.4 * exp(-te / 0.8) * exp(-dd * dd / 110) * (yc < E.y ? 1 : -1) * 0.5;
        }
      }
      if (K > 0 && s === 0) {
        for (let b = 0; b < bm.length; b++) {
          const B = bm[b];
          if (B.i !== i) continue;
          const tb = T - B.t;
          if (tb > B.l) continue;
          const dd = (yc - (B.y + B.v * tb)) / B.w;
          const add = B.a * sm(0, 0.4, tb) * sm(B.l, B.l - 0.8, tb) * exp(-dd * dd);
          r = r + add > 0.7 && r < 0.7 ? 0.7 : r + add;
        }
      }
      GX[o + y] = X; GR[o + y] = r; GK[o + y] = K;
    }
  }
  // background and bloom, then the pixels
  const evb = [];
  for (let e = 0; e < ev.length; e++) {
    const E = ev[e], te = T - E.t;
    if (te > 0.9) continue;
    const row = cl(floor(E.y), 0, H - 1);
    const ex = st[E.j] === 2 ? XC : GX[E.j * H + row];
    evb.push([ex, E.y, exp(-te / 0.2) * E.a * 0.95, 2.2 + 6 * te]);
  }
  // a dim haze behind the strands: five soft clouds that drift on their own slow clocks
  const gain = S.gain;
  let acc = 0;
  const bgh = hue + 0.52;
  const bg = [0, 0, 0], cx = S.cx, cyy = S.cy2, ca = S.ca, ex = S.cex, ey = S.cey;
  for (let k = 0; k < 5; k++) {
    const P = S.cph[k];
    cx[k] = 32 + 26 * sin(TAU * T / P[0] + P[1]);
    cyy[k] = 64 + 66 * sin(TAU * T / P[2] + P[3]);
    ca[k] = 0.5 + 0.5 * sin(TAU * T / P[4] + P[5]);
    for (let x = 0; x < W; x++) { const d = (x + 0.5 - cx[k]) / P[6]; ex[k * W + x] = exp(-d * d); }
  }
  for (let y = 0; y < H; y++) {
    for (let k = 0; k < 5; k++) { const d = (y + 0.5 - cyy[k]) / S.cph[k][7]; ey[k] = ca[k] * exp(-d * d); }
    for (let x = 0; x < W; x++) {
      const xc = x + 0.5;
      let hv = 0;
      for (let k = 0; k < 5; k++) hv += ex[k * W + x] * ey[k];
      hsv(bgh + 0.03 * hv, 0.85, 0.03 + 0.14 * (hv > 1 ? 1 : hv), bg);
      let R = bg[0], G = bg[1], B = bg[2];
      const ic = floor((xc - XC) / PITCH + (N - 1) / 2 + 0.5);
      for (let i = ic - 3; i <= ic + 3; i++) {
        if (i < 0 || i >= N) continue;
        const idx = i * H + y, K = GK[idx];
        if (K < 0.004) continue;
        const ad = abs(xc - GX[idx]);
        if (ad > 8.5) continue;
        const r = GR[idx];
        const q = cl(r * 1.06, 0, 1.2) / 1.2 * 127, q0 = floor(q), qf = q - q0, q1 = min(127, q0 + 1);
        const pr = pal[q0 * 3] + (pal[q1 * 3] - pal[q0 * 3]) * qf;
        const pg = pal[q0 * 3 + 1] + (pal[q1 * 3 + 1] - pal[q0 * 3 + 1]) * qf;
        const pb = pal[q0 * 3 + 2] + (pal[q1 * 3 + 2] - pal[q0 * 3 + 2]) * qf;
        const hw = S.wid[i] * 0.5;
        const cov = cl(hw - ad + 0.5, 0, 1);
        const gi = min(63, (ad * 8) | 0);
        let w = (cov + glow[gi] * (0.16 + 0.2 * min(r, 1.1)) + halo[gi] * 0.05) * K;
        if (w > 1) w = 1;
        R = 1 - (1 - R) * (1 - pr * w); G = 1 - (1 - G) * (1 - pg * w); B = 1 - (1 - B) * (1 - pb * w);
      }
      for (let e = 0; e < evb.length; e++) {
        const b = evb[e], dx = xc - b[0], dy = (y + 0.5 - b[1]) * 1.5, s2 = b[3] * b[3];
        const d2 = dx * dx + dy * dy;
        if (d2 > 9 * s2) continue;
        const g = b[2] * exp(-d2 / (2 * s2)) * 0.9;
        R += 1.0 * g; G += 0.9 * g; B += 0.62 * g;
      }
      R *= gain; G *= gain; B *= gain;
      R = R < 0.8 ? R : 0.8 + 0.2 * (1 - exp(-(R - 0.8) / 0.2));
      G = G < 0.8 ? G : 0.8 + 0.2 * (1 - exp(-(G - 0.8) / 0.2));
      B = B < 0.8 ? B : 0.8 + 0.2 * (1 - exp(-(B - 0.8) / 0.2));
      acc += R + G + B;
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
  // the picture holds its mean brightness the way an eye adapts: a load that drops dims the colour, not the light
  S.ma += (acc / (W * H * 3) / gain - S.ma) * 0.12;
  S.gain = cl(TARGET / S.ma, 0.6, 1.7);
}
