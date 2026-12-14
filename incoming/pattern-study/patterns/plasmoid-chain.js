// ===== Patternflow pattern =====
// Title:   Plasmoid Chain
// Family:  reconnection
// Idea:    Above the dark edge of the Sun after a flare, the thin hot current sheet that rises out of the cusp of the loop arcade tears into a chain of magnetic islands: they are born along it, grow, slide away from the reconnection point up out of the panel or down onto the cusp, swallow each other where they touch and flash, and each one that falls lights a burst of new loops that close white-hot under the sheet, shrink from a cusp into a round arch and cool through gold to red.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 469; the standard flare model of a current sheet over a cusped loop arcade (Carmichael, Sturrock, Hirayama, Kopp and Pneuman), the plasmoid instability of long sheets and the hierarchy of islands it grows (Loureiro and others, 2007; Uzdensky and others, 2010), and the sheet and its blobs as AIA saw them over the limb on 10 September 2017, all from memory
// Round:   469
// ===============================
// @matrix 64x128
// @knobs Lundquist=-1..1, View=0..4, Inflow=-1..1, Lean=0..1
//
// Knob 1: Lundquist. How readily the sheet tears. Low, it stays nearly whole, a broad glowing sheet that now and then grows
// one big island, and it reconnects slowly under a small dim arcade; high, it breaks into a long chain of small islands that
// swallow each other all the time, and the faster reconnection builds a bigger, hotter arcade.
// Knob 2: View. Where we look from. At 0 we look along the arcade, the sheet is a thin line and the islands are rings seen
// end on; turning it swings us up to 26 degrees off the axis, the sheet opens into a narrow fan, the islands tilt into
// saucers and the loops part along the arcade.
// Knob 3: Inflow. How fast field is carried into the sheet: slow, it glows faintly, few loops close and the arcade stays
// small; fast, the islands race, the loops close hotter and more often and the arcade grows.
// Knob 4: Lean. How far the sheet leans from the upright, up to 26 degrees, when the field pressing on it is lopsided: the
// islands slide up a slanting track and the arcade under it leans the same way, its newest loops the most.

const W = 64;
const H = 128;
const NPIX = W * H;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 3600; // steps run before the first frame, 60 s
const CX8 = 32 * 256; // the sheet's middle on the panel, 256ths of an LED
const YB = 121; // the row where heights start, the Sun's edge
const YB8 = YB * 256;
const AX = 4096; // the arcade's half length along its axis, 16 LEDs in 256ths
const NP = 40; // islands at most
const NL = 56; // loops at most
const NB = 280; // bins of half an LED up the sheet
const NA = 16; // strands of the sheet along the arcade, two LEDs apart

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of a square root by bisection, the same steps as the twin's
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// 2^(k / 256) in Q12 for k from -1024 to 1024, by multiplying up and down from one
const P2 = new Int32Array(2049);
{
  P2[1024] = 4096;
  let e = 4096 * 65536;
  for (let k = 1; k <= 1024; k++) {
    e = Math.floor((e * 65713) / 65536);
    P2[1024 + k] = Math.floor((e + 32768) / 65536);
  }
  e = 4096 * 65536;
  for (let k = 1; k <= 1024; k++) {
    e = Math.floor((e * 65359) / 65536);
    P2[1024 - k] = Math.floor((e + 32768) / 65536);
  }
}
// the outflow's shape across the reconnection point, tanh(u / 32) in Q12 for u from -128 to 128, from e^(-u/16)
const TANH = new Int32Array(257);
{
  let e = 65536;
  for (let u = 0; u <= 128; u++) {
    const t = Math.floor((4096 * (65536 - e)) / (65536 + e));
    TANH[128 + u] = t;
    TANH[128 - u] = -t;
    e = Math.floor((e * 61566) / 65536);
  }
}
// a cusped arch: (1 - |sin|)^0.75 in Q14, by 1 - |sin| in 64ths of Q14
const CUSP = new Int32Array(257);
for (let k = 0; k <= 256; k++) {
  // x^0.75 = sqrt(x sqrt(x)), x = k / 256 in Q14
  const x = k * 64;
  const r = isqrt(x * 16384);
  CUSP[k] = isqrt(((x * r) >> 14) * 16384);
}
// knots along a loop, one period over 256: a soft bump on a floor, Q12
const KNOT = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const s = SIN[(i * 16) & 4095];
  const b = s > 0 ? (s * s) >> 16 : 0; // sin^2 of the upper half, Q12
  KNOT[i] = 2560 + ((b * b) >> 12);
}
// an island's light by its squared distance from the middle over its radius, Q8 of r^2 up to 2: a filled
// ellipse with a bright rim, seen end on as a ring
const RING = new Int32Array(513);
for (let q = 0; q <= 512; q++) {
  const r = isqrt(q * 256); // r in Q8
  const dr = r - 205;
  const rim = Math.floor((4096 * 1600) / (1600 + dr * dr));
  let f = 900 + Math.floor((rim * 3400) / 4096);
  if (r > 256) {
    const o = r - 256;
    f = Math.floor((f * 2304) / (2304 + o * o * 4));
  }
  RING[q] = f;
}
// the sheet's narrowing away from the reconnection point: sqrt(1 - (r / 4096)^2) in Q12, r by sixteens
const SQ = new Int32Array(251);
for (let k = 0; k <= 250; k++) SQ[k] = isqrt(16777216 - k * 16 * (k * 16));
// the loop-top flash: 7 x 7, Q8, 1 / (1 + d^2)^2
const BLOOM = new Int32Array(49);
for (let j = 0; j < 7; j++)
  for (let i = 0; i < 7; i++) {
    const d2 = (i - 3) * (i - 3) + (j - 3) * (j - 3);
    const t = Math.floor((4096 * 4) / (4 + d2 * 2));
    BLOOM[j * 7 + i] = (t * t) >> 16;
  }

// the tone: the square root of the light over the light plus a knee
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((230 * isqrt(Math.floor((65536 * i) / (i + 220)))) / 256);
// the light by how hot the gas is: cool loops a deep red, then orange and gold, the newest loops and the islands near white
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 150, 16, 6],
    [56, 235, 58, 12],
    [112, 255, 128, 28],
    [164, 255, 190, 80],
    [212, 255, 228, 160],
    [255, 222, 236, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k][0];
    const b = st[k + 1][0];
    for (let i = a; i <= b; i++) {
      RR[i] = st[k][1] + Math.floor(((st[k + 1][1] - st[k][1]) * (i - a)) / (b - a));
      RG[i] = st[k][2] + Math.floor(((st[k + 1][2] - st[k][2]) * (i - a)) / (b - a));
      RB[i] = st[k][3] + Math.floor(((st[k + 1][3] - st[k][3]) * (i - a)) / (b - a));
    }
  }
}
// the panel shows nothing below 20 on the brightest channel: the least tone each colour needs to reach that
const FL = new Uint8Array(256);
for (let c = 0; c < 256; c++) {
  const m = Math.max(RR[c], RG[c], RB[c]);
  FL[c] = Math.floor((5120 + m - 1) / m);
}
// a box two LEDs wide: its share of the nine LEDs round it, for its place in eighths
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++)
  for (let fx = 0; fx < 8; fx++)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    // islands: height Q8, size Q12 (half height in LEDs), place along the arcade Q8, half length Q8, flash Q12
    ph: new Int32Array(NP),
    pw: new Int32Array(NP),
    pa: new Int32Array(NP),
    pl: new Int32Array(NP),
    pf: new Int32Array(NP),
    pon: new Uint8Array(NP),
    // loops: half the distance between the feet Q8, height and the height it relaxes to Q8, roundness Q12,
    // heat Q12, light and the light it heads for Q12, apex along the arcade Q8, the phase of its knots
    ld: new Int32Array(NL),
    lh: new Int32Array(NL),
    lt: new Int32Array(NL),
    lm: new Int32Array(NL),
    lk: new Int32Array(NL),
    lb: new Int32Array(NL),
    lg: new Int32Array(NL),
    la: new Int32Array(NL),
    lp: new Int32Array(NL),
    lon: new Uint8Array(NL),
    // the sheet's grain, Q12 about 4096, by half LEDs of height, and a buffer to carry it
    sd: new Int32Array(NA * NB),
    sb: new Int32Array(NB), // where each bin's grain comes from, Q8 of a bin
    sv: new Int32Array(NB), // and the scratch to carry one strand
    // slow wanders: three phases in 2^24ths of a turn, a mean-reverting walk, the surges
    w1: 0,
    w4: 0,
    // three slow wanders with no period: each heads for a target drawn afresh every 10 to 40 s, through two lags
    dg: new Int32Array(3),
    d1: new Int32Array(3),
    d2: new Int32Array(3),
    dt: new Int32Array(3),
    sw: 0,
    tl: 0, // the lean's tangent, Q12
    del: 512, // the sheet's thickness, Q8
    rw: 0,
    pu: 0,
    put: 0,
    puw: 0,
    cf: 0, // the cusp's flash Q12
    cfa: 0, // where along the arcade the last island fell
    dn: 3840,
    hc: 6400,
    hx: 12544,
    fin: 4096,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    n: 0,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the outflow at height h (Q8): away from the reconnection point both ways, Q8 a step
function vel(st, h) {
  let u = (h - st.hx) >> 6; // in 32nds of 8 LEDs
  u = u < -128 ? -128 : u > 128 ? 128 : u;
  const v = ((16 + ((st.fin * 20) >> 12)) * TANH[u + 128]) >> 12;
  return v;
}

function newLoop(st, d, heat, a) {
  // the dimmest slot when all are taken
  let j = -1;
  let low = 1 << 30;
  for (let i = 0; i < NL; i++) {
    if (!st.lon[i]) {
      j = i;
      break;
    }
    if (st.lg[i] < low) {
      low = st.lg[i];
      j = i;
    }
  }
  st.lon[j] = 1;
  st.ld[j] = d;
  st.lh[j] = Math.floor((d * 3) / 2) + 512; // it closes at the cusp's tip, tall and pointed
  st.lt[j] = d + (d >> 3); // and relaxes to a round arch a little taller than half wide
  st.lm[j] = 0;
  st.lk[j] = heat;
  const r = 1024 + rndInt(st, 3073);
  st.lg[j] = (r * r) >> 12; // most loops faint, a few bright
  st.lb[j] = (st.lg[j] * 3) >> 2;
  st.la[j] = a;
  st.lp[j] = rndInt(st, 65536);
}

function step(st) {
  st.tl = (st.k4 * 1998) >> 12; // up to 26 degrees
  st.del = (512 * P2[1024 - ((st.k1 * 256) >> 12)]) >> 12; // thinner the higher the Lundquist number, 1 to 4 LEDs
  // the slow wander of the ribbons' spread, and with it the cusp's tip and the reconnection point
  st.w1 = (st.w1 + 1129) & 16777215; // 248 s a turn
  for (let q = 0; q < 3; q++) {
    st.dt[q]--;
    if (st.dt[q] <= 0) {
      st.dg[q] = rndInt(st, 32769) - 16384;
      st.dt[q] = 600 + rndInt(st, 1801);
    }
    st.d1[q] += (st.dg[q] - st.d1[q]) >> 9;
    st.d2[q] += (st.d1[q] - st.d2[q]) >> 9;
  }
  st.rw += rndInt(st, 129) - 64 - (st.rw >> 9);
  const wv = (SIN[st.w1 >> 12] >> 1) + (st.d2[0] >> 1); // Q14
  // more flux carried in, or reconnected faster in a sheet that tears, builds a bigger arcade
  const dm = (3840 * P2[1024 + ((st.k3 * 160) >> 12) + ((st.k1 * 112) >> 12)]) >> 12;
  st.dn = dm + ((wv * (dm >> 3)) >> 14) + (st.rw >> 2);
  if (st.dn < 1792) st.dn = 1792;
  if (st.dn > 7168) st.dn = 7168;
  st.hc = Math.floor((st.dn * 3) / 2) + 512;
  st.hx = st.hc + 6400 + ((st.d2[1] * 2304) >> 14);
  st.w4 = (st.w4 + 1543) & 16777215; // 181 s
  st.sw = ((SIN[st.w4 >> 12] * 3) >> 3) + ((st.d2[2] * 5) >> 3);
  // now and then the inflow surges for some seconds
  st.puw--;
  if (st.puw <= 0) {
    st.put = 2048 + rndInt(st, 6144);
    st.puw = 2400 + rndInt(st, 4200);
  }
  st.pu += (st.put - st.pu) >> 6;
  st.put -= st.put >> 8;
  const base = P2[1024 + (st.k3 >> 4)]; // 2^(k3), half to double
  st.fin = (base * (4096 + st.pu)) >> 12;
  // the sheet's grain is carried away from the reconnection point and fed afresh there, strand by strand, every
  // other step by two steps' way
  const amp = 2560 + ((st.k1 * 1280) >> 12); // rougher the higher the Lundquist number
  if ((st.n & 1) === 0)
    for (let k = 0; k < NB; k++) {
      const h = k * 128 + 64;
      st.sb[k] = (h - vel(st, h) * 2) * 2; // Q8 of a bin, the height it came from
    }
  for (let j = 0; (st.n & 1) === 0 && j < NA; j++) {
    const o = j * NB;
    for (let k = 0; k < NB; k++) {
      const src = st.sb[k];
      const b = src >> 8;
      const f = src & 255;
      st.sv[k] = b < 0 || b >= NB - 1 ? 4096 : (st.sd[o + b] * (256 - f) + st.sd[o + b + 1] * f) >> 8;
    }
    for (let k = 0; k < NB; k++) {
      let v = st.sv[k];
      let dh = k * 128 + 64 - st.hx;
      if (dh < 0) dh = -dh;
      if (dh < 1024 && rndInt(st, 4) === 0) v = 4096 + (((rndInt(st, 8193) - 4096) * amp) >> 12);
      v += (4096 - v) >> 8;
      st.sd[o + k] = v;
    }
  }
  // islands are born along the sheet; the sheet tears more readily the higher its Lundquist number
  const lu = st.k1;
  const rate = (P2[1024 + ((lu * 660) >> 12)] * st.fin * 3) >> 13; // 65536ths a step, about six a second at the opening
  if (rndInt(st, 65536) < rate) {
    for (let i = 0; i < NP; i++)
      if (!st.pon[i]) {
        st.pon[i] = 1;
        st.ph[i] = st.hc + 768 + rndInt(st, 25600);
        st.pw[i] = 2048 + rndInt(st, 2048);
        st.pa[i] = rndInt(st, 2 * 2458) - 2458;
        st.pl[i] = 1536 + rndInt(st, 2048);
        st.pf[i] = 2048;
        break;
      }
  }
  const grow = (P2[1024 - ((lu * 307) >> 12)] * 34) >> 12; // Q12 LED a step: faster in a sheet that tears less
  for (let i = 0; i < NP; i++) {
    if (!st.pon[i]) continue;
    const w = st.pw[i];
    if (w < 16384) st.pw[i] = w + Math.floor((grow * (16384 - w)) / 16384);
    const v = vel(st, st.ph[i]);
    st.ph[i] += v > 0 ? v : Math.trunc((v * 32768) / (32768 + w));
    st.pf[i] -= st.pf[i] >> 5;
  }
  // an island sweeps the strands it lies across, so a dark wake trails it
  for (let i = 0; i < NP; i++) {
    if (!st.pon[i]) continue;
    const w8 = st.pw[i] >> 4;
    if (st.ph[i] >= st.hx) continue; // only a falling one: the wake is above it
    const k0 = (st.ph[i] + (w8 >> 1)) >> 7;
    const k1 = (st.ph[i] + w8 * 2) >> 7;
    for (let j = 0; j < NA; j++) {
      const aj = Math.floor((AX * (2 * j + 1 - NA)) / NA);
      let da = aj - st.pa[i];
      if (da < 0) da = -da;
      if (da > st.pl[i]) continue;
      for (let k = Math.max(0, k0); k <= Math.min(NB - 1, k1); k++) st.sd[j * NB + k] -= st.sd[j * NB + k] >> 5;
    }
  }
  // islands that touch along the sheet and along the arcade become one
  for (let i = 0; i < NP; i++) {
    if (!st.pon[i]) continue;
    for (let j = i + 1; j < NP; j++) {
      if (!st.pon[j]) continue;
      let dh = st.ph[i] - st.ph[j];
      if (dh < 0) dh = -dh;
      if (dh * 16 >= ((st.pw[i] + st.pw[j]) * 9) >> 3) continue;
      let da = st.pa[i] - st.pa[j];
      if (da < 0) da = -da;
      if (da >= st.pl[i] + st.pl[j]) continue;
      const wi = st.pw[i] >> 4;
      const wj = st.pw[j] >> 4;
      const qi = wi * wi;
      const qj = wj * wj;
      const qs = qi + qj;
      st.ph[i] += Math.trunc(((st.ph[j] - st.ph[i]) * qj) / qs);
      st.pa[i] += Math.trunc(((st.pa[j] - st.pa[i]) * qj) / qs);
      st.pl[i] = Math.max(st.pl[i], st.pl[j]) + (Math.min(st.pl[i], st.pl[j]) >> 2);
      st.pw[i] = isqrt(qs) << 4;
      st.pf[i] = Math.min(12288, st.pf[i] + st.pf[j] + 4096 + Math.floor((qj * 4) / (qi + 1)));
      st.pon[j] = 0;
    }
  }
  // islands that leave the top go; those that fall onto the cusp close a burst of new loops there
  for (let i = 0; i < NP; i++) {
    if (!st.pon[i]) continue;
    const w8 = st.pw[i] >> 4;
    if (st.ph[i] > 36864) st.pon[i] = 0;
    else if (st.ph[i] < st.hc + (w8 >> 1) && st.ph[i] < st.hx) {
      st.pon[i] = 0;
      const big = w8 >> 8; // LEDs
      st.cf = Math.min(16384, st.cf + 2048 + big * big * 384);
      st.cfa = st.pa[i];
      const nb = 1 + (big >> 1);
      for (let k = 0; k < nb; k++)
        newLoop(st, st.dn + rndInt(st, 513) - 256, 4096, st.pa[i] + rndInt(st, st.pl[i] * 2 + 1) - st.pl[i]);
    }
  }
  st.cf -= st.cf >> 6;
  // loops close steadily under the sheet, hotter and more often the faster the inflow
  // and the faster the sheet tears, the faster it reconnects
  const lrate = (((st.fin * 9) >> 6) * P2[1024 + ((st.k1 * 640) >> 12)]) >> 12; // 65536ths a step, about 0.5 a second at the opening
  if (rndInt(st, 65536) < lrate) {
    const heat = Math.min(4096, 2900 + ((st.fin * 300) >> 12) + ((st.k1 * 500) >> 12) + rndInt(st, 600));
    const d = st.dn + rndInt(st, 2049) - 1024;
    newLoop(st, d, heat, rndInt(st, AX + 1) + rndInt(st, AX + 1) - AX); // more of them in the arcade's middle
  }
  for (let i = 0; i < NL; i++) {
    if (!st.lon[i]) continue;
    st.lh[i] += (st.lt[i] - st.lh[i]) >> 9;
    st.lm[i] += (4096 - st.lm[i]) >> 9;
    st.lk[i] -= st.lk[i] >> 11;
    st.lb[i] += (st.lg[i] - st.lb[i]) >> 6;
    st.lg[i] -= st.lg[i] >> 10;
    // hot loops draw gas up from their feet; cool ones rain it down
    st.lp[i] = (st.lp[i] + (st.lk[i] > 2300 ? 180 : -140)) & 65535;
    if (st.lg[i] < 160) st.lon[i] = 0;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    for (let k = 0; k < NA * NB; k++) st.sd[k] = 4096;
    st.rw = rndInt(st, 2049) - 1024;
    st.w1 = (next(st) >>> 8) & 16777215;
    st.w4 = (next(st) >>> 8) & 16777215;
    for (let q = 0; q < 3; q++) {
      st.dg[q] = rndInt(st, 32769) - 16384;
      st.d1[q] = st.dg[q];
      st.d2[q] = st.dg[q];
      st.dt[q] = rndInt(st, 1801);
    }
    st.puw = 600 + rndInt(st, 2400);
    for (let k = 0; k < PRE; k++) {
      step(st);
      st.n = (st.n + 1) % 262144;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
    st.n = (st.n + 1) % 262144;
  }
}

const LL = new Int32Array(NPIX); // light
const LT = new Int32Array(NPIX); // light times heat

// the offset at height h, Q8: the sheet leans by Lean from the Sun's edge, the whole object kept on the panel by
// the cusp's lean and half the arcade's, and above the cusp it bends slowly, up to three LEDs at the top
function off(st, h) {
  let d = h - st.hc;
  if (d < 0) d = 0;
  const dl = d >> 8;
  return ((h * st.tl) >> 12) - ((st.hc * st.tl) >> 12) - ((st.dn * st.tl) >> 12) + ((st.sw * ((dl * dl * 140) >> 10)) >> 14);
}

function splat(X8, Y8, l, c) {
  const cx = (X8 >> 8) - 1;
  const cy = (Y8 >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const kb = (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  for (let jy = 0; jy < 3; jy++) {
    const y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < 3; jx++) {
      const x = cx + jx;
      if (x < 0 || x >= W) continue;
      const e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e === 0) continue;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LL.fill(0);
  LT.fill(0);
  // where we look from: along the arcade at 0, 26 degrees off it at the top of the knob
  const u2 = st.k2 >> 4;
  const u4 = (u2 * u2) >> 10;
  const phi = (((u4 * u2) >> 10) * 300) >> 10; // 4096ths of a turn: 37, three degrees, at the opening
  const sp = SIN[phi];
  const cp = COS(phi);
  // the sheet: strands across the arcade, each a slab two LEDs long and del thick, laid side by side along the axis and
  // narrowing away from the reconnection point. Seen end on they fall on one line; seen across, they fan out into rays
  const yTip = YB - (st.hc >> 8);
  const del = st.del;
  let wq = ((del * cp) >> 14) + ((((2 * AX) / NA) * sp) >> 14);
  if (wq < 512) wq = 512;
  const iw = Math.floor(16777216 / wq);
  const sa = Math.floor(((2 * AX) / NA) * del) >> 8; // a strand's cross-section, Q8 LED^2
  for (let y = 0; y < yTip; y++) {
    const h = (YB - y) * 256 - 128;
    const dh = h - st.hc;
    if (dh <= 0) continue;
    const xc = CX8 + off(st, h);
    let r = Math.trunc(((h - st.hx) * 4096) / 20480); // over 80 LEDs
    if (r < 0) r = -r;
    const ah = r >= 4000 ? (AX * 870) >> 12 : (AX * SQ[r >> 4]) >> 12;
    // denser low down, fading up the sheet, and hottest about the reconnection point
    const fade = Math.floor((4096 * 25600) / (25600 + ((dh * 16 * (dh >> 4)) >> 8)));
    let dx = h - st.hx;
    if (dx < 0) dx = -dx;
    const hot = Math.floor((1536 * 1048576) / (1048576 + dx * (dx >> 4)));
    const tip = dh < 512 ? dh * 8 : 4096; // the sheet joins the cusp softly
    let e = (fade * (2560 + hot)) >> 12; // Q12
    e = (e * tip) >> 12;
    // brighter with more inflow, and dimmer where the sheet tears into islands that take its light
    e = (((e * (1024 + (st.fin >> 1))) >> 12) * (4096 - ((st.k1 * 3072) >> 12))) >> 12;
    e = (e * sa) >> 12;
    const col = 196 + ((hot * 40) >> 12);
    const k = h >> 7;
    for (let j = 0; j < NA; j++) {
      const aj = Math.floor((AX * (2 * j + 1 - NA)) / NA);
      let ea = aj < 0 ? -aj : aj;
      ea = (ah + 1024 - ea) >> 3; // the strand's share inside the narrowing sheet, soft over eight LEDs
      if (ea <= 0) continue;
      if (ea > 256) ea = 256;
      const g = k < NB ? st.sd[j * NB + k] : 4096;
      const l = (((e * g) >> 12) * ea) >> 8;
      if (l <= 0) continue;
      const X8 = xc + ((aj * sp) >> 14);
      const x0 = X8 - (wq >> 1);
      const x1 = x0 + wq;
      const xa = Math.max(0, x0 >> 8);
      const xb = Math.min(W - 1, (x1 - 1) >> 8);
      for (let x = xa; x <= xb; x++) {
        const ov = Math.min(x * 256 + 256, x1) - Math.max(x * 256, x0);
        if (ov <= 0) continue;
        const lx = (((l * ov) >> 8) * iw) >> 16;
        if (lx <= 0) continue;
        LL[y * W + x] += lx;
        LT[y * W + x] += lx * col;
      }
    }
  }
  // the loops: each in a plane across the arcade, its feet pulled apart along the axis by the shear
  const lc = ((st.hc * st.tl) >> 12) + ((st.dn * st.tl) >> 12);
  for (let i = 0; i < NL; i++) {
    if (!st.lon[i]) continue;
    const d = st.ld[i];
    const hh = st.lh[i];
    const m = st.lm[i];
    const half = Math.min(25, ((d + hh) * 17) >> 13) + 2; // points each side of the top, about every LED and a half
    let col = (st.lk[i] * 255) >> 12;
    // a hot loop shines brighter, and the newest, still pointed, carries a bright knot at its top
    const hk = st.lk[i];
    const lv = (((st.lb[i] * 9) >> 5) * (1400 + ((hk * 2696) >> 12))) >> 12;
    const top = (((lv * (4096 - m)) >> 12) * hk) >> 11;
    for (let s = -half; s <= half; s++) {
      const th = Math.trunc((1024 * s) / half);
      const si = SIN[th & 4095];
      const co = COS(th & 4095);
      const as = si < 0 ? -si : si;
      const prof = ((m * co) >> 12) + (((4096 - m) * CUSP[(16384 - as) >> 6]) >> 12);
      const hgt = (hh * prof) >> 14;
      const c = (d * si) >> 14;
      const a = st.la[i];
      // a new loop's tip is pulled over with the sheet; it stands up as it rounds
      const X8 = CX8 + ((c * cp + a * sp) >> 14) + ((((hgt * st.tl) >> 12) * (4096 - (m >> 2))) >> 12) - lc;
      const Y8 = YB8 - hgt;
      const j = s < 0 ? -s : s;
      let l = (lv * KNOT[(j * 60 + (st.lp[i] >> 8)) & 255]) >> 12;
      if (j < 3) l += (top * (3 - j)) / 3 | 0;
      // the feet glow where the loop's gas meets the chromosphere: the ribbons
      if (as > 15400) l += (lv * (as - 15400)) >> 10;
      splat(X8, Y8, l, col);
    }
  }
  // the islands: flux ropes along the arcade, rings end on, bars side on
  for (let i = 0; i < NP; i++) {
    if (!st.pon[i]) continue;
    const w8 = st.pw[i] >> 4; // half height, Q8
    const rc = (w8 * 9) >> 4; // half thickness across the sheet
    const xc = CX8 + off(st, st.ph[i]) + ((st.pa[i] * sp) >> 14);
    const yc = YB8 - st.ph[i];
    const ex = (st.pl[i] * sp) >> 14;
    const ec = ((rc * cp) >> 14) + 160;
    const ey = w8 + 160;
    // its light grows with the path through it: long end on, short side on
    const w1 = (2 * rc * cp) >> 14;
    const w2 = (2 * st.pl[i] * sp) >> 14;
    const path = Math.floor((4 * rc * st.pl[i]) / Math.max(w1, w2, 128)); // Q8
    // thinner gas higher up
    let up = st.ph[i] - st.hx;
    if (up < 0) up = 0;
    const thin = Math.floor((4096 * 4096) / (4096 + ((up * (up >> 4)) >> 8)));
    const lt = ((((4500 + st.pf[i]) * Math.min(path, 3072)) >> 11) * thin) >> 12;
    const col = Math.min(255, 190 + (st.pf[i] >> 7));
    const ix = Math.floor(16777216 / (ec + ex));
    const iy = Math.floor(16777216 / ey);
    const x0 = Math.max(0, (xc - ex - ec - 384) >> 8);
    const x1 = Math.min(W - 1, (xc + ex + ec + 384) >> 8);
    const y0 = Math.max(0, (yc - ey - 384) >> 8);
    const y1 = Math.min(H - 1, (yc + ey + 384) >> 8);
    for (let y = y0; y <= y1; y++) {
      const qy = ((y * 256 + 128 - yc) * iy) >> 16;
      const qy2 = qy * qy;
      if (qy2 > 131072) continue;
      for (let x = x0; x <= x1; x++) {
        const qx = ((x * 256 + 128 - xc) * ix) >> 16;
        const q = (qx * qx + qy2) >> 8;
        if (q > 512) continue;
        const l = (lt * RING[q]) >> 12;
        LL[y * W + x] += l;
        LT[y * W + x] += l * col;
      }
    }
  }
  // the cusp's tip flashes where an island lands
  if (st.cf > 64) {
    const X8 = CX8 + off(st, st.hc) + ((st.cfa * sp) >> 14);
    const Y8 = YB8 - st.hc;
    const cx = (X8 >> 8) - 3;
    const cy = (Y8 >> 8) - 3;
    const lf = st.cf;
    for (let j = 0; j < 7; j++) {
      const y = cy + j;
      if (y < 0 || y >= H) continue;
      for (let i = 0; i < 7; i++) {
        const x = cx + i;
        if (x < 0 || x >= W) continue;
        const e = (lf * BLOOM[j * 7 + i]) >> 8;
        if (e === 0) continue;
        LL[y * W + x] += e;
        LT[y * W + x] += e * 220;
      }
    }
  }
  for (let p = 0; p < NPIX; p++) {
    const v = LL[p];
    if (v <= 0) continue;
    const t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 8) continue;
    const c = Math.min(255, Math.floor(LT[p] / v));
    const fl = FL[c];
    if (t0 < fl >> 1) continue;
    const t = t0 < fl ? fl : t0;
    display.setPixel(p & 63, p >> 6, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
  }
}
