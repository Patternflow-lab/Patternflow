// ===== Patternflow pattern =====
// Title:   Lighthouse Disk
// Family:  lagbeam
// Idea:    A young star's puffed-up inner rim of dust shades the ringed disk around it, so the disk stays dark except where the rim has a gap and the starlight runs out through it as a beam; the rim turns, and because the light takes seconds to cross the disk the beams bend into trailing spirals, an arm grows out from the rim when a gap opens and runs off outward when it closes, now and then a flare sends a pulse out along every arm or a dimming sends a dark one, and a slow dust vortex lights up when a beam sweeps over it.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 468; the puffed-up inner rim that shadows a flared disk (Dullemond, Dominik and Natta, 2001), the moving shadows in scattered light of disks like HD 135344B and the travelling shadows of Hubble's Variable Nebula, the rings and gaps ALMA sees in HL Tau, a dust trap like Oph IRS 48's, light travel time over a scatterer's (r - z) / c, all from memory
// Round:   468
// ===============================
// @matrix 64x128
// @knobs Lag=-1..1, Tilt=0..4, Rim=-1..1, Flare=-1..1
//
// Knob 1: Lag. How long the light takes to cross the disk against one turn of the rim. At -1 the beams are almost
// straight spokes that sweep round like a lighthouse's; at 0 each bends into an open trailing spiral; at 1 they wind
// over a turn and more, and an arm that has left the rim takes seconds to run out.
// Knob 2: Tilt. Our line of sight against the disk, from 30 degrees off its pole at 0 to 80 at 4. The more it leans,
// the shorter the light's road to the near side and the longer to the far side, so the arms open on one side and wind
// up on the other.
// Knob 3: Rim. How high the inner rim stands. High, it hides the whole disk and only the deepest gaps let a beam out;
// at 0 every gap throws one; low, the light pours over it and only the tallest clumps on it throw dark spirals across
// a lit disk.
// Knob 4: Flare. How much the disk's surface curves up into the light. Flat, the light grazes it and the beams die
// within the inner rings; flared, they run bright to the outer ring and the far side of the disk bulges like a bowl.

const W = 64;
const H = 128;
const NPIX = W * H;
const HW = 32; // the dust's light is gathered on a half-size grid and drawn back up smooth
const HH = 64;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 1800; // steps run before the first frame, 30 s
const CX8 = 32 * 256 + 128; // the star on the panel, the middle of LED (32, 64), in 256ths of an LED
const CY8 = 64 * 256 + 128;
const NG = 8000; // dust grains
const NRIM = 96; // grains on the rim's lit wall
const NS = 32; // places on the rim where a gap or a clump can stand
const RAMP = 64; // steps a gap takes to open or close
const HL = 2048; // steps of the star's light kept, longer than the light's longest road across the disk
const MAXD = 1880; // that road, in steps, with RAMP over
const OMQ = 24745; // the rim's turn a step in 2^24ths of a turn, once in 11.3 s
const RRIM = 410; // the rim's radius, Q12 of the disk's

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

// a grain's turn a step by its radius in sixteenths of the Q12 radius: Kepler, (RRIM / r)^1.5 of the rim's
const KEP = new Int32Array(257);
for (let k = 0; k <= 256; k++) {
  const v = isqrt(Math.floor((RRIM * 16777216) / (k * 16 + 8))); // sqrt(RRIM / r), Q12
  KEP[k] = Math.floor((OMQ * (((v * v) >> 12) * v >> 12)) / 4096);
}
// the light a flat disk catches by radius, (0.15 / r)^2.5, and a flared one, (0.15 / r)^0.5, Q12, at most 1
const BFLAT = new Int32Array(257);
const BFLR = new Int32Array(257);
// and how high the flared surface stands, 0.18 of the radius times (r / R)^0.25, Q12 of the disk's radius
const HFLR = new Int32Array(257);
for (let k = 0; k <= 256; k++) {
  const r = k * 16 + 8;
  const q = Math.min(4096, Math.floor((614 * 4096) / r)); // 0.15 / r, Q12
  const s = isqrt(q * 4096); // q^0.5, Q12
  BFLAT[k] = Math.floor((Math.floor((q * q) / 4096) * s) / 4096);
  BFLR[k] = s;
  const r4 = isqrt(isqrt(r * 4096) * 4096); // (r / R)^0.25, Q12
  HFLR[k] = Math.floor((737 * Math.floor((r * r4) / 4096)) / 4096);
}
// forward scattering, Henyey-Greenstein with g = 0.3, by the cosine of the turn the light makes, (mu + 1) * 128, Q12
// over its value side on
const PH = new Int32Array(257);
for (let j = 0; j <= 256; j++) {
  const mu = j * 32 - 4096; // Q12
  const x = 4096 + 369 - Math.floor((2458 * mu) / 4096); // 1 + g^2 - 2 g mu, Q12
  const x15 = Math.floor((x * isqrt(x * 4096)) / 4096); // x^1.5
  PH[j] = Math.floor((3727 * 4096) / x15); // (1 - g^2) / x^1.5
}
const PH0 = PH[128];
for (let j = 0; j <= 256; j++) PH[j] = Math.floor((PH[j] * 4096) / PH0);
// a gap's or a clump's shape across the rim, 1 / (1 + (d / w)^2)^2 with w at 64 steps of the index, Q12
const PROF = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const t = Math.floor((4096 * 4096) / (4096 + i * i));
  PROF[i] = (t * t) >> 12;
}
// how much starlight gets past the rim, by how far below its top the light's path runs: a smoothstep over half the
// gap's depth either side, Q12, by (depth >> 5) + 128
const TRANS = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const s = Math.max(0, Math.min(4096, Math.floor(((i - 64) * 4096) / 128)));
  TRANS[i] = Math.floor((s * Math.floor((s * (12288 - 2 * s)) / 4096)) / 4096);
}

// the tone: the square root of the light over the light plus a knee
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((236 * isqrt(Math.floor((65536 * i) / (i + 800)))) / 256);
// scattered starlight: the faint dust a cold grey blue where the small grains send back mostly blue, the bright
// beams a warm ivory where the star's own light is strong
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 120, 140, 255],
    [70, 150, 170, 255],
    [140, 210, 214, 250],
    [200, 255, 240, 214],
    [255, 255, 236, 196],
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
// a box two LEDs wide centred on a grain of the rim or the star: its share of the nine LEDs round it, by its place
// in eighths
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++)
  for (let fx = 0; fx < 8; fx++)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }
// the star's glow on the LEDs round it, 9 x 9, Q8: 1 / (1 + (d / 1.2)^2)^2
const BLOOM = new Int32Array(81);
for (let j = 0; j < 9; j++)
  for (let i = 0; i < 9; i++) {
    const d2 = (i - 4) * (i - 4) + (j - 4) * (j - 4);
    const t = Math.floor((4096 * 36) / (36 + d2 * 25));
    BLOOM[j * 9 + i] = (t * t) >> 16;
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

// the rings of dust, Q12 of the disk's radius, and how many grains each holds; the last is the vortex
const RINGS = [
  [480, 860, 380],
  [1140, 1560, 880],
  [1860, 2140, 850],
  [2700, 3020, 1320],
  [3300, 3980, 4200],
  [2240, 2420, 370],
];

function newState() {
  return {
    seed: 1,
    // a grain: radius Q12, where it was at step 0 in 2^24ths of a turn, and its turn a step
    gr: new Int32Array(NG),
    gp: new Int32Array(NG),
    gw: new Int32Array(NG),
    // a place on the rim: the step it opens and the step it starts to close, where it stands on the rim in 2^24ths
    // of a turn and its drift a step, its width as the index step per 4096th of a turn, Q8, and its height, Q12
    // (a gap below the rim's top, a clump above)
    sb: new Int32Array(NS),
    sd: new Int32Array(NS),
    sp: new Int32Array(NS),
    sv: new Int32Array(NS),
    sw: new Int32Array(NS),
    sa: new Int32Array(NS),
    spw: 0, // steps to the next gap or clump
    // the star's light, Q12, and where it is heading, and the steps to its next flare and its next dimming
    lh: new Int32Array(HL),
    lv: 4096,
    lt: 4096,
    lj: 0,
    fw: 0,
    dw: 0,
    dl: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    kf: -99999,
    bt: new Int32Array(257),
    ht: new Int32Array(257),
    hr: new Int32Array(257),
    n: 0,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

function step(st) {
  const n = st.n;
  // a new gap or clump on the rim every 0.7 to 1.7 s, in the first place whose last light has left the disk
  st.spw--;
  if (st.spw <= 0) {
    st.spw = 40 + rndInt(st, 60);
    for (let s = 0; s < NS; s++) {
      if (n - st.sd[s] > RAMP + MAXD) {
        st.sb[s] = n;
        st.sd[s] = n + 300 + rndInt(st, 600);
        st.sp[s] = (next(st) >>> 8) & 16777215;
        st.sv[s] = rndInt(st, 1601) - 800;
        st.sw[s] = 220 + rndInt(st, 200); // a quarter of its depth 3.4 to 6.5 degrees out
        st.sa[s] = rndInt(st, 5) < 3 ? -(4915 + rndInt(st, 3277)) : 4915 + rndInt(st, 3277);
        break;
      }
    }
  }
  // the star: a little restless; once in 35 to 90 s it flares, once in 50 to 120 s a clump crosses it and it dims
  st.fw--;
  if (st.fw <= 0) {
    st.lt += 6144 + rndInt(st, 8192);
    st.fw = 2100 + rndInt(st, 3300);
  }
  st.dw--;
  if (st.dw <= 0) {
    st.dl = 150 + rndInt(st, 120);
    st.dw = 3000 + rndInt(st, 4200);
  }
  st.lj += rndInt(st, 41) - 20 - (st.lj >> 5);
  st.lt -= (st.lt - 4096) >> 7;
  const target = st.dl > 0 ? 600 : st.lt + st.lj;
  if (st.dl > 0) st.dl--;
  st.lv += (target - st.lv) >> 4;
  st.lh[n & (HL - 1)] = st.lv;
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
    let g = 0;
    for (let k = 0; k < RINGS.length; k++) {
      const lo = RINGS[k][0];
      const span = RINGS[k][1] - lo;
      const vortex = k === RINGS.length - 1;
      const vp = (next(st) >>> 8) & 16777215;
      for (let c = 0; c < RINGS[k][2]; c++, g++) {
        // evenly over the ring's area
        const r = isqrt(lo * lo + rndInt(st, span) * (RINGS[k][1] + lo));
        st.gr[g] = r;
        if (vortex) {
          // a dust trap: its grains crowd round one place on the ring, 67 degrees either way at most, and turn together
          st.gp[g] = (vp + (next(st) >>> 11) + (next(st) >>> 11) + (next(st) >>> 11) - 3145728) & 16777215;
          st.gw[g] = KEP[2320 >> 4];
        } else {
          st.gp[g] = (next(st) >>> 8) & 16777215;
          st.gw[g] = KEP[r >> 4];
        }
      }
    }
    for (let s = 0; s < NS; s++) st.sd[s] = -100000;
    for (let i = 0; i < HL; i++) st.lh[i] = 4096;
    st.fw = 600 + rndInt(st, 2400);
    st.dw = 1500 + rndInt(st, 3000);
    for (let k = 0; k < PRE; k++) {
      step(st);
      st.n++;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
    st.n++;
  }
}

const LO = new Int32Array(HW * HH); // the dust's light, half size
const LL = new Int32Array(NPIX); // the light on the LEDs
// the places on the rim whose light is still on the disk this frame: the least and most road a grain's light may
// have come to see it, where it stands now and its drift and shape
const AL = new Int32Array(NS);
const AH = new Int32Array(NS);
const AP = new Int32Array(NS);
const AV = new Int32Array(NS);
const AW = new Int32Array(NS);
const AA = new Int32Array(NS);

// the rim's height over its top where the light left it, Q12, for a light that left d steps ago at the rim's
// place psi (2^24ths of a turn), from the na places that were lit
function rimHeight(na, psi, d) {
  let h = 0;
  for (let j = 0; j < na; j++) {
    if (d <= AL[j] || d >= AH[j]) continue;
    const age = AH[j] - d;
    const tail = d - AL[j];
    let env = age < tail ? age : tail;
    env = env >= 64 ? 256 : env << 2;
    let q = (((psi - AP[j] + Math.imul(AV[j], d)) & 16777215) >> 12) - 2048;
    q = q < 0 ? q + 2048 : 2048 - q; // distance round the rim, 4096ths of a turn
    const idx = (q * AW[j]) >> 8;
    if (idx < 256) h += (((AA[j] * env) >> 8) * PROF[idx]) >> 12;
  }
  return h;
}

function splatBox(X8, Y8, l) {
  const cx = (X8 >> 8) - 1;
  const cy = (Y8 >> 8) - 1;
  const kb = (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  for (let jy = 0; jy < 3; jy++) {
    const y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < 3; jx++) {
      const x = cx + jx;
      if (x < 0 || x >= W) continue;
      LL[y * W + x] += (l * KW[kb + jy * 3 + jx]) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const n = st.n;
  LO.fill(0);
  LL.fill(0);
  // the flare of the disk's surface, 0 to 4096: the light it catches and how high it stands, made again when it turns
  if (st.k4 !== st.kf) {
    st.kf = st.k4;
    const f = (st.k4 + 4096) >> 1;
    for (let k = 0; k <= 256; k++) {
      st.bt[k] = ((4096 - f) * BFLAT[k] + f * BFLR[k]) >> 12;
      st.ht[k] = (HFLR[k] * f) >> 12;
      st.hr[k] = Math.floor((st.ht[k] * 16384) / (k * 16 + 8)); // over the radius, Q14
    }
  }
  // the tilt, 30 to 80 degrees, and the disk's radius on the panel: as wide as the panel lets, at most 60 LEDs
  const inc = 341 + ((st.k2 * 569) >> 14);
  const si = SIN[inc];
  const ci = COS(inc);
  const rp8 = Math.min(15360, Math.floor((30 * 256 * 16384) / ci));
  // the light's road across the disk against the rim's turn: steps a Q12 of (r - z) takes
  const lam = st.k1 < 0 ? 1843 + ((st.k1 * 1720) >> 12) : 1843 + ((st.k1 * 3481) >> 12); // turns at the rim, Q12
  const lagq = (lam * 678) >> 12;
  // the rim's top: high, only the deepest gaps let light out; low, only the tallest clumps stop it
  const r0 = st.k3 < 0 ? 2048 + ((st.k3 * 4915) >> 12) : 2048 + ((st.k3 * 2048) >> 12);
  const th = Math.imul(OMQ, n) & 16777215; // the rim's turn now
  let na = 0;
  for (let s = 0; s < NS; s++) {
    const hi = n - st.sb[s];
    const lo = n - st.sd[s] - RAMP;
    if (hi <= 0 || lo >= MAXD) continue;
    AL[na] = lo;
    AH[na] = hi;
    AP[na] = (st.sp[s] + Math.imul(st.sv[s], hi)) & 16777215;
    AV[na] = st.sv[s];
    AW[na] = st.sw[s];
    AA[na] = st.sa[s];
    na++;
  }
  const tr0 = TRANS[Math.max(0, Math.min(255, (-r0 >> 5) + 128))];
  for (let g = 0; g < NG; g++) {
    const r = st.gr[g];
    const ph = (st.gp[g] + Math.imul(st.gw[g], n)) & 16777215;
    const a = ph >> 12;
    const ca = COS(a);
    const sa = SIN[a];
    const k = r >> 4;
    const wz = st.ht[k];
    const v = (r * sa) >> 14;
    const u = (r * ca) >> 14;
    const z = ((v * si) >> 14) + ((wz * ci) >> 14); // toward us
    const xs = ((v * ci) >> 14) - ((wz * si) >> 14);
    let d = ((r - z) * lagq) >> 12;
    if (d < 0) d = 0;
    // where on the rim this light left from, in the rim's own turning frame
    const psi = (ph - th + Math.imul(OMQ, d)) & 16777215;
    let tr = tr0;
    if (na > 0) {
      const h = r0 + rimHeight(na, psi, d);
      tr = TRANS[Math.max(0, Math.min(255, (-h >> 5) + 128))];
    }
    const lt = st.lh[(n - d) & (HL - 1)];
    const mu = ((sa * si) >> 16) + ((st.hr[k] * ci) >> 16);
    const bph = (st.bt[k] * PH[Math.max(0, Math.min(256, (mu + 4096) >> 5))]) >> 12;
    const l = ((((tr + 10) * lt) >> 12) * bph) >> 12;
    if (l <= 0) continue;
    const X8 = CX8 + ((xs * rp8) >> 12);
    const Y8 = CY8 - ((u * rp8) >> 12);
    const hx = (X8 >> 1) - 128;
    const hy = (Y8 >> 1) - 128;
    const bx = hx >> 8;
    const by = hy >> 8;
    if (bx < -1 || bx >= HW || by < -1 || by >= HH) continue;
    const fx = hx & 255;
    const fy = hy & 255;
    const w1 = (l * fy) >> 8;
    const w0 = l - w1;
    const w01 = (w0 * fx) >> 8;
    const w11 = (w1 * fx) >> 8;
    if (by >= 0) {
      if (bx >= 0) LO[by * HW + bx] += w0 - w01;
      if (bx + 1 < HW) LO[by * HW + bx + 1] += w01;
    }
    if (by + 1 < HH) {
      if (bx >= 0) LO[(by + 1) * HW + bx] += w1 - w11;
      if (bx + 1 < HW) LO[(by + 1) * HW + bx + 1] += w11;
    }
  }
  // the half grid drawn back up: each LED a quarter of the way between its cell and the next, 9 3 3 1
  for (let y = 0; y < H; y++) {
    const cy = y >> 1;
    const oy = y & 1 ? (cy + 1 < HH ? cy + 1 : cy) : cy > 0 ? cy - 1 : 0;
    const ra = cy * HW;
    const rb = oy * HW;
    for (let x = 0; x < W; x++) {
      const cx = x >> 1;
      const ox = x & 1 ? (cx + 1 < HW ? cx + 1 : cx) : cx > 0 ? cx - 1 : 0;
      const s = 9 * LO[ra + cx] + 3 * LO[ra + ox] + 3 * LO[rb + cx] + LO[rb + ox];
      if (s > 0) LL[y * W + x] = s >> 4;
    }
  }
  // the rim's wall, lit straight by the star: bright where it stands high, gone at a gap, brightest on the far side
  // where we look into it
  const lnow = st.lh[n & (HL - 1)];
  for (let j = 0; j < NRIM; j++) {
    const psi = (j * 174763) & 16777215;
    const ph = (psi + th) & 16777215;
    const a = ph >> 12;
    const h = r0 + (na > 0 ? rimHeight(na, psi, 0) : 0);
    if (h <= 0) continue;
    const sa = SIN[a];
    const v = (RRIM * sa) >> 14;
    const u = (RRIM * COS(a)) >> 14;
    const face = 4096 - ((sa * si) >> 16); // 0 near, 8192 far
    const l = (((h < 6144 ? h : 6144) * face) >> 12) * (lnow >> 4) >> 8;
    splatBox(CX8 + (((v * ci) >> 14) * rp8 >> 12), CY8 - ((u * rp8) >> 12), l);
  }
  // the star
  const ls = lnow;
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 9; i++) LL[(60 + j) * W + 28 + i] += (ls * BLOOM[j * 9 + i]) >> 6;
  for (let p = 0; p < NPIX; p++) {
    const v = LL[p];
    if (v <= 0) continue;
    const t = TONE[v >= 32760 ? 4095 : v >> 3];
    if (t < 20) continue;
    display.setPixel(p & 63, p >> 6, (RR[t] * t) >> 8, (RG[t] * t) >> 8, (RB[t] * t) >> 8);
  }
}
