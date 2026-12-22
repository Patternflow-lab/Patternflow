// ===== Patternflow pattern =====
// Title:   Red Queen Ring
// Family:  redqueen
// Idea:    A host and a parasite population on a ring of genotypes chase each other round it for ever, drawn as a polar space-time diagram with the newest generation at the rim and the past winding inward, so two coloured spiral arms follow one another, stall, split and merge.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Red Queen hypothesis (Leigh Van Valen, 1973), matching-alleles host and parasite coevolution (J. B. S. Haldane 1949 on disease and evolution, W. D. Hamilton 1980, all from memory), Wright-Fisher sampling (Sewall Wright and R. A. Fisher, about 1930, from memory), original code, pattern round 283
// Round:   283
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Virulence=1..4, Mutation=-1..1, Flow=-1..1
//
// Knob 1: Hue. Turns the pair of colours once round the wheel about the grey axis: hosts teal and parasites rose-amber at 0, the same again at 1. Where they overlap the light is pale at every hue.
// Knob 2: Virulence. 1 to 4, opening at 2. How hard the parasites cut a host's chance of leaving offspring, 0.25 K2 per unit of parasite density, and how often a new clone turns up (0.4 + 0.4 K2 times the base rate). Low, the arms are wide and slow and the two populations sit on each other; high, thin arms run fast and split often.
// Knob 3: Mutation. -1 to 1, opening at 0. The chance that an offspring is a mutant, 0.11 x 4^K3: 0.027 at -1, 0.11 at 0 and 0.44 at 1. A mutant steps one genotype either way, now and then two or three. Low, a clone stands still until a mutant turns up and the arms are narrow; high, the clouds are wide and the arms fat.
// Knob 4: Flow. -1 to 1, opening at 0.06. How many LED of radius one row of history takes, 0.7 x 1.6^K4: 0.44 at -1, 0.72 at the opening and 1.12 at 1. Rows come 5 a second, so the past flows inward at 2.2, 3.6 and 5.6 LED a second. Down, the same chase winds tight with 160 rows on the panel; up, the arms open out.
//
// The model. A ring of 120 genotypes. Hosts and parasites are two populations of 360 individuals, kept as a count per genotype, and every generation is drawn afresh by sampling parents,
// so drift is real and the clouds wander without help. A host's chance of being a parent falls with the parasite density round its genotype, the parasite frequencies smoothed by a matching kernel
// that peaks at an exact match and falls with distance round the ring (78 percent of it a gaussian 6 genotypes wide, the rest a tail three times wider). Common hosts are punished and rare ones gain,
// which is negative frequency-dependent selection. A parasite's chance of being a parent rises as a power of the host density round its genotype, (density + 0.05) to the power 1, so parasites go
// where hosts are. Hosts leave the place parasites sit, parasites follow, and the pair go round the ring. Nothing in the code sends them round: the direction is the one the first offset happened to
// have, and it can reverse.
// What was added to keep it alive. With parasite fitness exponential in host density, a host cloud that left the kernel's reach was never found again and the chase died; a power of the density
// lets parasites find hosts at any distance, which is why the form was chosen. The kernel's width and the virulence wander by a slow random walk (the width between 64 and 157 percent of 6 genotypes, the virulence by a factor
// of about 1.6 either way), so the chase speeds up and stalls. Now and then a strong clone arrives, 10 to 25 percent of a population: hosts where the parasites are fewest, parasites where the hosts are
// commonest, each the best of five random tries. Smaller clones, 4 to 9 percent, land at a random genotype. Both are drawn at a rate that rises with Virulence. A fitness landscape of nine slow waves
// round the ring, random in size and phase, pulls on both populations a little and is the faint field behind the arms.
// How it is drawn. A row of history is the average of 3 generations. Its age becomes radius round the panel centre (32, 64): the newest row at 71 LED, past the corners, older rows nearer in, joined by a
// cubic B-spline across rows and linearly across genotypes so no step shows. Inside 20 LED a ring has fewer LEDs than genotypes, so the sharp detail gives way to the blurred copies there and all of it to the average inside 7 LED. Brightness is the frequency times 120
// (a uniform population would read 1) through f / (f + 3.2). Hosts and parasites are two lights added, so they go pale where they overlap. The haze round each arm is the same populations blurred over 7
// and over 22 genotypes. Each clone carries a tint that its descendants inherit and that drifts, turning its colour by up to about 13 degrees; it takes no part in the dynamics. The extra light at the rim, up to 30 percent and gone within about 10 LED, the colours, the tints, the haze and the time axis are drawing. The selection, the drift, the mutation, the clones and the chase are the model. The panel opens already
// full: 150 generations settle first and then the whole history is run with the knob values it is given.

const W = 64, H = 128, NPX = W * H;
const { floor, sqrt, exp, log, sin, cos, atan2, min, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = () => Math.random();
const randn = () => sqrt(-2 * log(1 - rand())) * cos(TAU * rand());

const NB = 120;            // genotypes round the ring
const NH = 360;            // individuals in the host population
const NP = 360;            // and in the parasite population
const KSIG = 6;            // reach of the matching kernel, in genotypes
const VS = 0.25;           // host selection against parasite density, per unit of Virulence
const BETA = 1.0;          // how steeply parasites follow host density
const MU0 = 0.11;          // mutation chance at the opening, and the factor per step of the knob
const MUR = 4;
const MW = 1.0;            // mean extra step of a mutant
const CLONE = 34;          // generations between strong clones, at Virulence 1.5
const IMMI = 40;           // and between small clones at a random place
const LAM = 0.35;          // how hard the wandering landscape pulls on hosts
const LAMP = 0.20;         // and on parasites
const NM = 9;              // waves the landscape is made of
const TINT = 0.17;         // the most a lineage's tint turns its colour, radians
const TDRIFT = 0.012;      // how far a tint wanders a generation
const SUB = 3;             // generations in a row of history
const GR = 5.0;            // rows a second
const HMAX = 172;          // rows of history kept
const RNEW = 71;           // radius of the newest row, LED
const DR0 = 0.7, DRB = 1.6;   // LED of radius a row, and its factor per step of Flow
const CX = 32, CY = 64;
const BGL = [0.045, 0.055, 0.145], BGH = [0.15, 0.135, 0.30];   // haze over the dearest and the cheapest genotypes

function gauss(sig) {
  const R = Math.ceil(3.2 * sig), k = new Float32Array(2 * R + 1);
  let s = 0;
  for (let d = -R; d <= R; d++) { const v = exp(-d * d / (2 * sig * sig)); k[d + R] = v; s += v; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return { k, R };
}
const GK = { k: new Float32Array(2 * Math.ceil(9.6 * KSIG * 1.45) + 1), R: Math.ceil(9.6 * KSIG * 1.45), Re: 0 };
// the matching kernel: most of it within sig of an exact match, a tail three times as wide
function buildKernel(sig) {
  const k = GK.k, R = GK.R, Re = min(R, Math.ceil(9 * sig)), a = 0.78 / (sig * 2.5066), b = 0.22 / (sig * 3 * 2.5066);
  const qa = exp(-1 / (sig * sig)), qb = exp(-1 / (9 * sig * sig));
  let ea = 1, eb = 1, ra = exp(-0.5 / (sig * sig)), rb = exp(-0.5 / (9 * sig * sig)), s = a + b;
  k.fill(0);
  k[R] = a + b;
  for (let d = 1; d <= Re; d++) {
    ea *= ra; eb *= rb; ra *= qa; rb *= qb;
    const v = a * ea + b * eb;
    k[R + d] = v; k[R - d] = v; s += 2 * v;
  }
  for (let d = -Re; d <= Re; d++) k[R + d] /= s;
  GK.Re = Re;
}
const G1 = gauss(2.0), G2 = gauss(7), G3 = gauss(22);
const TRI = new Float32Array(3 * NB);
// circular convolution
function conv(src, dst, G, Re) {
  const k = G.k, R = G.R, n = Re === undefined ? R : Re;
  for (let g = 0; g < NB; g++) { const v = src[g]; TRI[g] = v; TRI[g + NB] = v; TRI[g + 2 * NB] = v; }
  for (let g = 0; g < NB; g++) {
    let a = 0;
    for (let d = -n, j = NB + g - n, q = R - n; d <= n; d++, j++, q++) a += k[q] * TRI[j];
    dst[g] = a;
  }
}

// ---- pixel tables
const PR = new Float32Array(NPX), PB = new Float32Array(NPX);
const RIM = new Float32Array(NPX), WF = new Float32Array(NPX), WM = new Float32Array(NPX);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, dx = x + 0.5 - CX, dy = y + 0.5 - CY, r = sqrt(dx * dx + dy * dy);
  PR[i] = r;
  let th = atan2(dx, -dy) / TAU; if (th < 0) th += 1;
  PB[i] = th * NB;
  RIM[i] = 0.85 * (1 + 0.3 * exp((r - RNEW) / 8));   // the light over the newest rows
  WF[i] = sm(5, 20, r);                              // how much of the sharp detail a ring this size can hold
  WM[i] = sm(1.5, 7, r);                             // and how much of any detail
}

// a fitness landscape round the ring that never holds still: nine slow waves of random size and phase
const COS = new Float32Array(NM * NB), SIN = new Float32Array(NM * NB);
for (let m = 0; m < NM; m++) for (let g = 0; g < NB; g++) { COS[m * NB + g] = cos(TAU * (m + 1) * g / NB); SIN[m * NB + g] = sin(TAU * (m + 1) * g / NB); }

export function setup(params) {
  const f = () => new Float32Array(NB);
  params.s = {
    k: null, gen: 0, acc: 0, frac: 0, dr: 1, env: 1, ex: 0, kx: 0, mu: 0.11, vir: 0.5, rs: 1, ready: false,
    h: new Int16Array(NB), p: new Int16Array(NB), h2: new Int16Array(NB), p2: new Int16Array(NB),
    fh: f(), fp: f(), rh: f(), rp: f(), ee: f(), tmp: f(), ah: f(), ap: f(), ath: f(), atp: f(),
    th: f(), tp: f(), th2: f(), tp2: f(), sh: f(), sp: f(), land: f(),
    cum: new Float64Array(NB), am: new Float32Array(NM), ph: new Float32Array(NM),
    hist: new Float32Array(HMAX * 9 * NB), head: 0, rows: 0, rot: new Float32Array(9),
  };
}

function pick(cum, tot) {
  if (!(tot > 0)) return floor(rand() * NB);
  const u = rand() * tot;
  let lo = 0, hi = NB - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < u) lo = mid + 1; else hi = mid; }
  return lo;
}
function mutate(g, mu) {
  if (rand() < mu) {
    let st = 1 + floor(-log(1 - rand()) * MW);
    if (rand() < 0.5) st = -st;
    g += st; if (g < 0) g += NB; else if (g >= NB) g -= NB;
  }
  return g;
}

// a new strong clone: hosts resistant where parasites are few, parasites matched to the commonest hosts;
// or, with any, a small one at a place picked at random
function clone(S, hostEv, any) {
  const arr = hostEv ? S.h : S.p, nn = hostEv ? NH : NP, dens = hostEv ? S.rp : S.rh;
  let best = 0, bv = hostEv ? 1e9 : -1;
  for (let c = 0; c < 5; c++) { const g = floor(rand() * NB), v = dens[g]; if (hostEv ? v < bv : v > bv) { bv = v; best = g; } }
  if (any) best = floor(rand() * NB);
  const n = floor((any ? 0.04 + 0.05 * rand() : 0.10 + 0.15 * rand()) * nn);
  for (let i = 0; i < n; i++) {
    let r = floor(rand() * nn), g = 0;
    while (r >= arr[g]) { r -= arr[g]; g++; }
    arr[g]--;
  }
  const tn = hostEv ? S.th : S.tp, tau = (rand() < 0.5 ? -1 : 1) * (0.35 + 0.65 * rand());
  for (let i = 0; i < n; i++) {
    let g = best + floor(0.5 + 0.8 * randn()); g = ((g % NB) + NB) % NB;
    arr[g]++; tn[g] = (tn[g] * (arr[g] - 1) + tau) / arr[g];
  }
}

function landscape(S) {
  const L = S.land;
  for (let m = 0; m < NM; m++) {
    S.am[m] += (1 / sqrt(m + 1) - S.am[m]) / 120 + 0.06 * randn() / sqrt(m + 1);
    S.ph[m] += 0.07 * randn();
  }
  L.fill(0);
  for (let m = 0; m < NM; m++) {
    const a = S.am[m] * cos(S.ph[m]), b = S.am[m] * sin(S.ph[m]);
    for (let g = 0; g < NB; g++) L[g] += a * COS[m * NB + g] - b * SIN[m * NB + g];
  }
}

// one generation
function step(S) {
  const { h, p, h2, p2, fh, fp, rh, rp, ee, cum } = S;
  buildKernel(KSIG * exp(S.kx));
  const vir = S.vir * S.env, mu = S.mu, beta = BETA * S.env;
  for (let g = 0; g < NB; g++) { fh[g] = h[g] / NH; fp[g] = p[g] / NP; }
  conv(fh, rh, GK, GK.Re); conv(fp, rp, GK, GK.Re);
  landscape(S);
  const L = S.land;
  // hosts: fitness falls with the parasite density at the genotype (weights shifted so the best is 1)
  let mn = 1e9, tot = 0;
  for (let g = 0; g < NB; g++) { const e = vir * NB * rp[g] + LAM * L[g]; ee[g] = e; if (fh[g] > 0 && e < mn) mn = e; }
  for (let g = 0; g < NB; g++) { tot += fh[g] * exp(mn - ee[g]); cum[g] = tot; }
  h2.fill(0); S.sh.fill(0);
  for (let i = 0; i < NH; i++) { const gp = pick(cum, tot), g = mutate(gp, mu); h2[g]++; S.sh[g] += S.th[gp]; }
  // parasites: fitness rises as a power of the host density at the genotype
  tot = 0;
  for (let g = 0; g < NB; g++) { tot += fp[g] * exp(beta * log(NB * rh[g] + 0.05) - LAMP * L[g]); cum[g] = tot; }
  p2.fill(0); S.sp.fill(0);
  for (let i = 0; i < NP; i++) { const gp = pick(cum, tot), g = mutate(gp, mu); p2[g]++; S.sp[g] += S.tp[gp]; }
  // lineage tints are inherited
  for (let g = 0; g < NB; g++) {
    S.th2[g] = h2[g] > 0 ? cl(S.sh[g] / h2[g] + TDRIFT * randn(), -1.3, 1.3) : S.th[g];
    S.tp2[g] = p2[g] > 0 ? cl(S.sp[g] / p2[g] + TDRIFT * randn(), -1.3, 1.3) : S.tp[g];
  }
  let sw = S.th; S.th = S.th2; S.th2 = sw; sw = S.tp; S.tp = S.tp2; S.tp2 = sw;
  S.h = h2; S.h2 = h; S.p = p2; S.p2 = p;
  if (rand() < S.rs / CLONE) clone(S, rand() < 0.5, false);
  if (rand() < S.rs / IMMI) clone(S, rand() < 0.5, true);
  S.ex += -S.ex / 70 + 0.085 * randn();
  S.kx = cl(S.kx - S.kx / 90 + 0.045 * randn(), -0.45, 0.45);
  S.env = exp(S.ex);
  S.gen++;
}

// one row of history: the populations averaged over SUB generations, then blurred three ways
function advanceRow(S) {
  const ah = S.ah, ap = S.ap, ath = S.ath, atp = S.atp, tmp = S.tmp;
  ah.fill(0); ap.fill(0); ath.fill(0); atp.fill(0);
  for (let n = 0; n < SUB; n++) {
    step(S);
    for (let g = 0; g < NB; g++) {
      const a = S.h[g] * (NB / NH / SUB), b = S.p[g] * (NB / NP / SUB);
      ah[g] += a; ap[g] += b; ath[g] += a * S.th[g]; atp[g] += b * S.tp[g];
    }
  }
  S.head = (S.head + 1) % HMAX;
  const base = S.head * 9 * NB;
  conv(ah, tmp, G1); S.hist.set(tmp, base);
  conv(ap, tmp, G1); S.hist.set(tmp, base + NB);
  conv(ah, tmp, G2); S.hist.set(tmp, base + 2 * NB);
  conv(ap, tmp, G2); S.hist.set(tmp, base + 3 * NB);
  conv(ah, tmp, G3); S.hist.set(tmp, base + 4 * NB);
  conv(ap, tmp, G3); S.hist.set(tmp, base + 5 * NB);
  conv(ath, tmp, G1); S.hist.set(tmp, base + 6 * NB);
  conv(atp, tmp, G1); S.hist.set(tmp, base + 7 * NB);
  S.hist.set(S.land, base + 8 * NB);
  if (S.rows < HMAX) S.rows++;
}

function seed(S) {
  const c0 = rand() * NB, dir = rand() < 0.5 ? -1 : 1;
  S.h.fill(0); S.p.fill(0); S.th.fill(0.5 * randn()); S.tp.fill(0.5 * randn());
  for (let i = 0; i < NH; i++) { let g = floor(c0 + 3 * randn()); g = ((g % NB) + NB) % NB; S.h[g]++; }
  for (let i = 0; i < NP; i++) { let g = floor(c0 - dir * 8 + 3 * randn()); g = ((g % NB) + NB) % NB; S.p[g]++; }
}

// the matrix that turns a colour a given angle about the grey axis
function hueRot(S, a) {
  const c = cos(a), s = sin(a), t = 1 / 3, q = sqrt(t) * s, m = S.rot;
  m[0] = c + (1 - c) * t; m[1] = t * (1 - c) - q; m[2] = t * (1 - c) + q;
  m[3] = t * (1 - c) + q; m[4] = c + t * (1 - c); m[5] = t * (1 - c) - q;
  m[6] = t * (1 - c) - q; m[7] = t * (1 - c) + q; m[8] = c + t * (1 - c);
}

function apply(S, kn) {
  S.vir = VS * kn[1];
  S.rs = 0.4 + 0.4 * kn[1];
  S.mu = MU0 * Math.pow(MUR, cl(kn[2], -1, 1));
  S.dr = DR0 * Math.pow(DRB, cl(kn[3], -1, 1));
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) { S.k = [0, 2, 0, 0.06]; for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i]; }
  else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  apply(S, S.k);
  if (!S.ready) {
    S.ready = true;
    seed(S);
    for (let n = 0; n < 150; n++) step(S);
    for (let n = 0; n < HMAX + 4; n++) advanceRow(S);
    S.acc = 0;
  }
  S.acc += d * GR;
  while (S.acc >= 1) { advanceRow(S); S.acc -= 1; }
  S.frac = S.acc;
}

// light over a colour: past 0.75 it bends towards 1 and never reaches it
const knee = (v) => { if (v <= 0.75) return v < 0 ? 0 : v; const z = (v - 0.75) * 4; return 0.75 + 0.25 * z / (1 + z); };

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.ready) return;
  const hist = S.hist, dr = S.dr, a0 = 1 - S.frac, head = S.head, last = S.rows - 1, RS = 9 * NB;
  hueRot(S, TAU * S.k[0]);
  const m = S.rot;
  const hb0 = 0.10, hb1 = 0.86, hb2 = 0.80, pb0 = 1.0, pb1 = 0.42, pb2 = 0.30;   // teal and rose-amber
  const Ch0 = m[0] * hb0 + m[1] * hb1 + m[2] * hb2, Ch1 = m[3] * hb0 + m[4] * hb1 + m[5] * hb2, Ch2 = m[6] * hb0 + m[7] * hb1 + m[8] * hb2;
  const Cp0 = m[0] * pb0 + m[1] * pb1 + m[2] * pb2, Cp1 = m[3] * pb0 + m[4] * pb1 + m[5] * pb2, Cp2 = m[6] * pb0 + m[7] * pb1 + m[8] * pb2;
  // a tint turns a colour about the grey axis: c' = cos a c + sin a (k x c) + (1 - cos a)(k . c) k
  const hx0 = (Ch2 - Ch1) * 0.57735, hx1 = (Ch0 - Ch2) * 0.57735, hx2 = (Ch1 - Ch0) * 0.57735, hg = (Ch0 + Ch1 + Ch2) / 3;
  const px0 = (Cp2 - Cp1) * 0.57735, px1 = (Cp0 - Cp2) * 0.57735, px2 = (Cp1 - Cp0) * 0.57735, pg = (Cp0 + Cp1 + Cp2) / 3;
  for (let i = 0, x = 0, y = 0; i < NPX; i++, x++) {
    if (x === W) { x = 0; y++; }
    const r = PR[i];
    // the age of this radius in rows, and the four rows a cubic B-spline joins
    let a = a0 + (RNEW - r) / dr; if (a < 0) a = 0;
    const k = floor(a), u = a - k, u2 = u * u, u3 = u2 * u, v = 1 - u;
    const w0 = v * v * v / 6, w1 = (3 * u3 - 6 * u2 + 4) / 6, w2 = (-3 * u3 + 3 * u2 + 3 * u + 1) / 6, w3 = u3 / 6;
    let g0 = k - 1, g1 = k, g2 = k + 1, g3 = k + 2;
    if (g0 < 0) g0 = 0; if (g1 > last) g1 = last; if (g2 > last) g2 = last; if (g3 > last) g3 = last;
    let o0 = head - g0, o1 = head - g1, o2 = head - g2, o3 = head - g3;
    if (o0 < 0) o0 += HMAX; if (o1 < 0) o1 += HMAX; if (o2 < 0) o2 += HMAX; if (o3 < 0) o3 += HMAX;
    o0 *= RS; o1 *= RS; o2 *= RS; o3 *= RS;
    const bf = PB[i], b0 = floor(bf), t = bf - b0, s0 = 1 - t, b1 = b0 + 1 >= NB ? 0 : b0 + 1;
    // the sharp arrays: a cubic B-spline across the rows, linear across genotypes
    let dh = w0 * (hist[o0 + b0] * s0 + hist[o0 + b1] * t) + w1 * (hist[o1 + b0] * s0 + hist[o1 + b1] * t) + w2 * (hist[o2 + b0] * s0 + hist[o2 + b1] * t) + w3 * (hist[o3 + b0] * s0 + hist[o3 + b1] * t);
    let dp = w0 * (hist[o0 + NB + b0] * s0 + hist[o0 + NB + b1] * t) + w1 * (hist[o1 + NB + b0] * s0 + hist[o1 + NB + b1] * t) + w2 * (hist[o2 + NB + b0] * s0 + hist[o2 + NB + b1] * t) + w3 * (hist[o3 + NB + b0] * s0 + hist[o3 + NB + b1] * t);
    const xh = w0 * (hist[o0 + 6 * NB + b0] * s0 + hist[o0 + 6 * NB + b1] * t) + w1 * (hist[o1 + 6 * NB + b0] * s0 + hist[o1 + 6 * NB + b1] * t) + w2 * (hist[o2 + 6 * NB + b0] * s0 + hist[o2 + 6 * NB + b1] * t) + w3 * (hist[o3 + 6 * NB + b0] * s0 + hist[o3 + 6 * NB + b1] * t);
    const xp = w0 * (hist[o0 + 7 * NB + b0] * s0 + hist[o0 + 7 * NB + b1] * t) + w1 * (hist[o1 + 7 * NB + b0] * s0 + hist[o1 + 7 * NB + b1] * t) + w2 * (hist[o2 + 7 * NB + b0] * s0 + hist[o2 + 7 * NB + b1] * t) + w3 * (hist[o3 + 7 * NB + b0] * s0 + hist[o3 + 7 * NB + b1] * t);
    // the haze arrays and the landscape: linear between the two rows either side
    const q1 = o1, q2 = o2;
    let bh = v * (hist[q1 + 2 * NB + b0] * s0 + hist[q1 + 2 * NB + b1] * t) + u * (hist[q2 + 2 * NB + b0] * s0 + hist[q2 + 2 * NB + b1] * t);
    let bp = v * (hist[q1 + 3 * NB + b0] * s0 + hist[q1 + 3 * NB + b1] * t) + u * (hist[q2 + 3 * NB + b0] * s0 + hist[q2 + 3 * NB + b1] * t);
    let wh = v * (hist[q1 + 4 * NB + b0] * s0 + hist[q1 + 4 * NB + b1] * t) + u * (hist[q2 + 4 * NB + b0] * s0 + hist[q2 + 4 * NB + b1] * t);
    let wp = v * (hist[q1 + 5 * NB + b0] * s0 + hist[q1 + 5 * NB + b1] * t) + u * (hist[q2 + 5 * NB + b0] * s0 + hist[q2 + 5 * NB + b1] * t);
    const lf = v * (hist[q1 + 8 * NB + b0] * s0 + hist[q1 + 8 * NB + b1] * t) + u * (hist[q2 + 8 * NB + b0] * s0 + hist[q2 + 8 * NB + b1] * t);
    let ath = xh / (dh + 0.05), atp = xp / (dp + 0.05);
    ath = (ath < -1.3 ? -1.3 : ath > 1.3 ? 1.3 : ath) * TINT; atp = (atp < -1.3 ? -1.3 : atp > 1.3 ? 1.3 : atp) * TINT;
    // near the centre a ring has fewer LEDs than genotypes: fall back to the blurred arrays, then to the average
    const wf = WF[i], wm = WM[i];
    dh = bh + (dh - bh) * wf; dp = bp + (dp - bp) * wf;
    dh = 1 + (dh - 1) * wm; dp = 1 + (dp - 1) * wm; bh = 1 + (bh - 1) * wm; bp = 1 + (bp - 1) * wm; wh = 1 + (wh - 1) * wm; wp = 1 + (wp - 1) * wm;
    const rim = RIM[i];
    const ih = dh / (dh + 3.2) * rim, ip = dp / (dp + 3.2) * rim;
    const zh = 0.3 * (bh > 0.35 ? bh - 0.35 : 0) / (bh + 1), zp = 0.3 * (bp > 0.35 ? bp - 0.35 : 0) / (bp + 1);
    const ah = ih + zh + 0.3 * (wh > 0.5 ? wh - 0.5 : 0) / (wh + 1), ap = ip + zp + 0.3 * (wp > 0.5 ? wp - 0.5 : 0) / (wp + 1);
    // the landscape sets the haze behind: dim indigo where genotypes are dear, lighter violet where they are cheap
    const zl = -0.9 * lf * wm, fb = 0.5 + 0.5 * zl / (1 + (zl < 0 ? -zl : zl)), fc = 1 - fb;
    // cos and sin of a turn of at most 0.25 radian
    const th2 = ath * ath, tp2 = atp * atp;
    const ch = 1 - th2 * 0.5 + th2 * th2 / 24, sh = ath * (1 - th2 / 6), cp = 1 - tp2 * 0.5 + tp2 * tp2 / 24, sp = atp * (1 - tp2 / 6);
    const hh0 = ah * (ch * Ch0 + sh * hx0 + (1 - ch) * hg), hh1 = ah * (ch * Ch1 + sh * hx1 + (1 - ch) * hg), hh2 = ah * (ch * Ch2 + sh * hx2 + (1 - ch) * hg);
    const pp0 = ap * (cp * Cp0 + sp * px0 + (1 - cp) * pg), pp1 = ap * (cp * Cp1 + sp * px1 + (1 - cp) * pg), pp2 = ap * (cp * Cp2 + sp * px2 + (1 - cp) * pg);
    const R = 1 - (hh0 < 1 ? 1 - hh0 : 0) * (pp0 < 1 ? 1 - pp0 : 0) * (1 - (BGL[0] * fc + BGH[0] * fb));
    const G = 1 - (hh1 < 1 ? 1 - hh1 : 0) * (pp1 < 1 ? 1 - pp1 : 0) * (1 - (BGL[1] * fc + BGH[1] * fb));
    const B = 1 - (hh2 < 1 ? 1 - hh2 : 0) * (pp2 < 1 ? 1 - pp2 : 0) * (1 - (BGL[2] * fc + BGH[2] * fb));
    display.setPixel(x, y, knee(R) * 255, knee(G) * 255, knee(B) * 255);
  }
}
