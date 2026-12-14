// ===== Patternflow pattern =====
// Title:   Lighthouse Disk
// Family:  lagbeam
// Idea:    A young star's puffed-up inner rim of dust shades the ringed disk around it, so the disk stays dark except where the rim has a gap and the starlight runs out through it as a beam; the rim turns at a pace that wanders, and because the light takes seconds to cross the disk the beams bend into trailing spirals; an arm grows out from the rim when a gap opens and runs off outward when it closes, each gap breathes open and shut so its arm carries a string of pulses outward, the star flickers and now and then flares or dims, and a dust vortex lights up when a beam sweeps over it.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 468; the puffed-up inner rim that shadows a flared disk (Dullemond, Dominik and Natta, 2001), the moving shadows in scattered light of disks like HD 135344B and the travelling shadows of Hubble's Variable Nebula, the rings and gaps ALMA sees in HL Tau, a dust trap like Oph IRS 48's, light travel time over a scatterer's (r - z) / c, all from memory
// Round:   468
// ===============================
// @matrix 64x128
// @knobs Lag=-1..1, Tilt=0..4, Rim=-1..1, Flare=-1..1
//
// Knob 1: Lag. How long the light takes to cross the disk against one turn of the rim, from a thirtieth of a turn at
// -1 to 0.6 at 0 and 1.3 at 1. At -1 the beams are almost straight spokes that sweep round like a lighthouse's; at 0
// each bends into a trailing spiral; at 1 they wind over a turn, and an arm that has left the rim takes seconds to run
// out.
// Knob 2: Tilt. Our line of sight against the disk, from 30 degrees off its pole at 0 to 80 at 4. The more it leans,
// the shorter the light's road to the near side and the longer to the far side, so the arms open on one side and wind
// up on the other.
// Knob 3: Rim. How high the inner rim stands. High, it hides the whole disk and only the deepest gaps let a beam out;
// at 0 every gap throws one; low, the light pours over it and only the tallest clumps on it throw dark spirals across
// a lit disk.
// Knob 4: Flare. How much the disk's surface curves up into the light. Flat, the light grazes it and the beams die
// within the inner rings; flared, they run bright to the outer ring. Above the middle the outer disk starts to climb
// out of the rim's shadow, and at the top its rings light whole with the beams running on across them.

const W = 64;
const H = 128;
const NPIX = W * H;
const HW = 32; // the dust's light is gathered on a half-size grid and drawn back up smooth
const HH = 64;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 1800; // steps run before the first frame, 30 s
const CX8 = 32 * 256 + 128; // the star on the panel, the middle of LED (32, 64), in 256ths of an LED
const CY8 = 64 * 256 + 128;
const NG = 4000; // dust grains
const NT = 160; // tracks they run on, at most
const NRIM = 96; // grains on the rim's lit wall
const NS = 12; // places on the rim where a gap or a clump can stand
const RAMP = 64; // steps a gap takes to open or close
const HL = 2048; // steps of the star's light kept, longer than the light's longest road across the disk (1750)
const TB = 8; // steps between two rows of the rim's history
const NROW = 256; // rows of the rim's history, 2048 steps
const OMQ = 24745; // the rim's mean turn a step in 2^24ths of a turn, once in 11.3 s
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
  KEP[k] = Math.floor((OMQ * Math.floor((Math.floor((v * v) / 4096) * v) / 4096)) / 4096);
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
for (let i = 0; i < 4096; i++) TONE[i] = Math.max(0, Math.floor((262 * isqrt(Math.floor((65536 * i) / (i + 400)))) / 256) - 14);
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
  [480, 860, 192],
  [1140, 1560, 440],
  [1860, 2140, 424],
  [2700, 3020, 656],
  [3300, 3980, 2104],
  [2240, 2420, 184],
];

function newState() {
  return {
    seed: 1,
    // a grain: where it was at step 0 in 2^24ths of a turn
    gp: new Int32Array(NG),
    // a track, a sixteenth of the Q12 radius wide: its first grain, its radius, Q12, and its turn a step
    ts: new Int32Array(NT + 1),
    tr: new Int32Array(NT),
    tw: new Int32Array(NT),
    nt: 0,
    // a place on the rim: the step it opens and the step it starts to close, where it stands on the rim in 2^24ths
    // of a turn and its drift a step, its width as the index step per 4096th of a turn, Q8, and its height, Q12
    // (a gap below the rim's top, a clump above)
    sb: new Int32Array(NS),
    sd: new Int32Array(NS),
    sp: new Int32Array(NS),
    sv: new Int32Array(NS),
    sw: new Int32Array(NS),
    sa: new Int32Array(NS),
    sf: new Int32Array(NS),
    sq: new Int32Array(NS),
    spw: 0, // steps to the next gap or clump
    // the rim's history: a row every TB steps of how far the gaps and clumps stood below or above its top at each of
    // 256 places round it, in its own turning frame, 64ths of the Q12 height over 128
    rt: new Uint8Array(NROW * 256),
    rh: new Int32Array(256),
    // the rim's turn by step, 2^24ths of a turn, and how far its pace strays from the mean
    th: new Int32Array(HL),
    ov: 0,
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
  // a new gap or clump on the rim every 0.5 to 1.5 s, in the first place that has closed: a gap while fewer than
  // ten stand open, a clump while fewer than two stand, and after that either
  st.spw--;
  if (st.spw <= 0) {
    st.spw = 30 + rndInt(st, 60);
    let ng = 0;
    let nc = 0;
    let free = -1;
    for (let s = 0; s < NS; s++) {
      if (n - st.sd[s] > RAMP) {
        if (free < 0) free = s;
      } else if (st.sa[s] < 0) ng++;
      else nc++;
    }
    if (free >= 0) {
      const gap = ng < 10 ? true : nc < 2 ? false : rndInt(st, 2) === 0;
      st.sb[free] = n;
      st.sd[free] = n + 200 + rndInt(st, 500);
      st.sp[free] = (next(st) >>> 8) & 16777215;
      st.sv[free] = rndInt(st, 1601) - 800;
      st.sw[free] = 860 + rndInt(st, 440); // a quarter of its depth 1.1 to 1.7 degrees out
      st.sa[free] = gap ? -(4915 + rndInt(st, 3277)) : 4915 + rndInt(st, 3277);
      st.sf[free] = 11 + rndInt(st, 24); // it breathes once in 2 to 6 s
      st.sq[free] = rndInt(st, 4096);
    }
  }
  // the star: it flickers by a quarter over a second or so, once in 35 to 90 s it flares, once in 50 to 120 s a clump
  // crosses it and it dims
  st.fw--;
  if (st.fw <= 0) {
    st.lt += 3072 + rndInt(st, 4096);
    st.fw = 2100 + rndInt(st, 3300);
  }
  st.dw--;
  if (st.dw <= 0) {
    st.dl = 150 + rndInt(st, 120);
    st.dw = 3000 + rndInt(st, 4200);
  }
  st.lj += rndInt(st, 613) - 306 - (st.lj >> 6);
  st.lt -= (st.lt - 4096) >> 7;
  const target = st.dl > 0 ? 600 : st.lt + st.lj;
  if (st.dl > 0) st.dl--;
  st.lv += (target - st.lv) >> 4;
  st.lh[n & (HL - 1)] = st.lv;
  // the rim: its pace wanders a sixth either way over tens of seconds, as the inner disk's gas pushes on it
  st.ov += rndInt(st, 569) - 284 - (st.ov >> 10);
  const om = OMQ + Math.max(-9000, Math.min(9000, st.ov));
  st.th[n & (HL - 1)] = (st.th[(n - 1) & (HL - 1)] + om) & 16777215;
  // every TB steps a row of the rim's history: the gaps and clumps that stand now, each laid over the places it reaches
  if ((n & (TB - 1)) === 0) {
    const rh = st.rh;
    rh.fill(0);
    for (let s = 0; s < NS; s++) {
      const age = n - st.sb[s];
      const tail = st.sd[s] + RAMP - n;
      if (age <= 0 || tail <= 0) continue;
      let env = age < tail ? age : tail;
      env = env >= 64 ? 256 : env << 2;
      // and it breathes: its depth swings from nothing to twice over two to six seconds
      const amp = (((st.sa[s] * env) >> 8) * (4096 + ((SIN[(st.sq[s] + Math.imul(st.sf[s], age)) & 4095] * 4096) >> 14))) >> 12;
      const ps = (st.sp[s] + Math.imul(st.sv[s], age)) & 16777215;
      const sw = st.sw[s];
      // the places within reach: the index runs past the table at 65536 / sw 4096ths of a turn, 16 to a place
      const reach = (Math.floor(65536 / sw) + 15) >> 4;
      const c = ps >> 16;
      for (let j = -reach; j <= reach; j++) {
        const b = (c + j) & 255;
        let q = ((((b << 16) - ps) & 16777215) >> 12) - 2048;
        q = q < 0 ? q + 2048 : 2048 - q;
        const idx = (q * sw) >> 8;
        if (idx < 256) rh[b] += (amp * PROF[idx]) >> 12;
      }
    }
    const row = ((n >> 3) & (NROW - 1)) * 256;
    for (let b = 0; b < 256; b++) st.rt[row + b] = Math.max(-128, Math.min(127, rh[b] >> 6)) + 128;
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
    // the grains, track by track, as many on each as its area holds and in order round it: a track turns as one, so its
    // grains stay in order and a frame meets the lit ones in runs
    let g = 0;
    let nt = 0;
    for (let kr = 0; kr < RINGS.length; kr++) {
      const lo = RINGS[kr][0];
      const hi = RINGS[kr][1];
      const cnt = RINGS[kr][2];
      const vortex = kr === RINGS.length - 1;
      const vp = (next(st) >>> 8) & 16777215;
      const den = hi * hi - lo * lo;
      let prev = 0;
      for (let k = lo >> 4; k <= (hi - 1) >> 4; k++) {
        const a = Math.max(lo, k * 16);
        const b = Math.min(hi, k * 16 + 16);
        const cum = Math.floor((cnt * (b * b - lo * lo)) / den);
        const c = cum - prev;
        prev = cum;
        if (c <= 0) continue;
        st.ts[nt] = g;
        st.tr[nt] = (a + b) >> 1;
        // a dust trap turns as one at its middle's pace
        st.tw[nt] = KEP[vortex ? 2320 >> 4 : k];
        const stride = Math.floor(16777216 / c);
        for (let i = 0; i < c; i++, g++) {
          if (vortex) {
            // the trap's grains crowd round one place on the ring, 67 degrees either way at most
            st.gp[g] = (vp + (next(st) >>> 11) + (next(st) >>> 11) + (next(st) >>> 11) - 3145728) & 16777215;
            // and go into order round the track
            for (let j = g; j > st.ts[nt] && st.gp[j - 1] > st.gp[j]; j--) {
              const p = st.gp[j];
              st.gp[j] = st.gp[j - 1];
              st.gp[j - 1] = p;
            }
          } else {
            // one in each equal share of the track, anywhere in it
            st.gp[g] = i * stride + (((next(st) >>> 16) * (stride >>> 8)) >>> 8);
          }
        }
        nt++;
      }
    }
    st.ts[nt] = g;
    st.nt = nt;
    for (let s = 0; s < NS; s++) st.sd[s] = -100000;
    for (let i = 0; i < HL; i++) st.lh[i] = 4096;
    // before step 0 the rim turned at its mean pace and stood at 0 at step 0
    for (let i = 0; i < HL; i++) st.th[i] = Math.imul(OMQ, i - HL) & 16777215;
    st.rt.fill(128);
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
// made again each frame: by a grain's radius, how far its surface stands toward us and to the side and how much it
// leans toward us, and by a height out of the rim's history, how much light gets past
const ZK = new Int32Array(257);
const XK = new Int32Array(257);
const MK = new Int32Array(257);
const TT = new Int32Array(256);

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
  const m = st.n - 1; // the last step taken
  LO.fill(0);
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
  for (let k = 0; k <= 256; k++) {
    ZK[k] = (st.ht[k] * ci) >> 14;
    XK[k] = (st.ht[k] * si) >> 14;
    MK[k] = (st.hr[k] * ci) >> 16;
  }
  // the light's road across the disk against the rim's turn: steps a Q12 of (r - z) takes
  const lam = st.k1 < 0 ? 2600 + ((st.k1 * 2477) >> 12) : 2600 + ((st.k1 * 2724) >> 12); // turns at the rim, Q12
  const lagq = (lam * 678) >> 12;
  // the rim's top: high, only the deepest gaps let light out; low, only the tallest clumps stop it
  const r0 = st.k3 < 0 ? 2048 + ((st.k3 * 4915) >> 12) : 2048 + ((st.k3 * 2048) >> 12);
  for (let q = 0; q < 256; q++) TT[q] = TRANS[Math.max(0, Math.min(255, (-(r0 + ((q - 128) << 6)) >> 5) + 128))];
  const th = st.th;
  const rt = st.rt;
  const lh = st.lh;
  const gp = st.gp;
  // first the grains the light reaches, listed in LL, which the LEDs do not need yet: the grain, its track and how many
  // steps ago its light left the star, in one number. Every grain is written and only a lit one kept, so the list is
  // made without a branch
  let nl = 0;
  for (let t = 0; t < st.nt; t++) {
    const r = st.tr[t];
    const zk = ZK[r >> 4];
    // a flared surface stands up out of the rim's shadow: how far, in steps of the rim's history
    const lq = Math.max(0, 4 * st.hr[r >> 4] - 6252) >> 6;
    const wm = Math.imul(st.tw[t], m);
    const g1 = st.ts[t + 1];
    for (let g = st.ts[t]; g < g1; g++) {
      const ph = (gp[g] + wm) & 16777215;
      const v = (r * SIN[ph >> 12]) >> 14;
      // the steps since the light it shows left the star: its road less how far it stands toward us
      let d = ((r - ((v * si) >> 14) - zk) * lagq) >> 12;
      if (d < 0) d = 0;
      // where on the rim that light left from, in the rim's own turning frame, and how much of it got past
      const psi = (ph - th[(m - d) & (HL - 1)]) & 16777215;
      const row = (((m - d) >> 3) & (NROW - 1)) << 8;
      const b = psi >> 16;
      const h0 = rt[row + b];
      const tr = TT[Math.max(0, ((h0 * 256 + (rt[row + ((b + 1) & 255)] - h0) * ((psi >> 8) & 255) + 128) >> 8) - lq)];
      LL[nl] = g | (t << 13) | (d << 21);
      nl += tr > 64 ? 1 : 0;
    }
  }
  // then each of them on the half grid, by the light the star gave then, how much the surface catches and how much
  // of it turns toward us
  for (let i = 0; i < nl; i++) {
    const e = LL[i];
    const g = e & 8191;
    const t = (e >>> 13) & 255;
    const d = e >>> 21;
    const r = st.tr[t];
    const k = r >> 4;
    const lq = Math.max(0, 4 * st.hr[k] - 6252) >> 6;
    const ph = (gp[g] + Math.imul(st.tw[t], m)) & 16777215;
    const a = ph >> 12;
    const sa = SIN[a];
    const v = (r * sa) >> 14;
    const psi = (ph - th[(m - d) & (HL - 1)]) & 16777215;
    const row = (((m - d) >> 3) & (NROW - 1)) << 8;
    const b = psi >> 16;
    const h0 = rt[row + b];
    const tr = TT[Math.max(0, ((h0 * 256 + (rt[row + ((b + 1) & 255)] - h0) * ((psi >> 8) & 255) + 128) >> 8) - lq)];
    const mu = ((sa * si) >> 16) + MK[k];
    const bph = (st.bt[k] * PH[Math.max(0, Math.min(256, (mu + 4096) >> 5))]) >> 12;
    const l = (((((tr * lh[(m - d) & (HL - 1)]) >> 12) * bph) >> 12) * 5) >> 2;
    if (l <= 0) continue;
    const X8 = CX8 + (((((v * ci) >> 14) - XK[k]) * rp8) >> 12);
    const Y8 = CY8 - ((((r * COS(a)) >> 14) * rp8) >> 12);
    const hx = (X8 >> 1) - 128;
    const hy = (Y8 >> 1) - 128;
    const bx = hx >> 8;
    const by = hy >> 8;
    const fx = hx & 255;
    const fy = hy & 255;
    const w1 = (l * fy) >> 8;
    const w0 = l - w1;
    const w01 = (w0 * fx) >> 8;
    const w11 = (w1 * fx) >> 8;
    if (bx >= 0 && bx < HW - 1 && by >= 0 && by < HH - 1) {
      const o = by * HW + bx;
      LO[o] += w0 - w01;
      LO[o + 1] += w01;
      LO[o + HW] += w1 - w11;
      LO[o + HW + 1] += w11;
      continue;
    }
    if (bx < -1 || bx >= HW || by < -1 || by >= HH) continue;
    if (by >= 0) {
      if (bx >= 0) LO[by * HW + bx] += w0 - w01;
      if (bx + 1 < HW) LO[by * HW + bx + 1] += w01;
    }
    if (by + 1 < HH) {
      if (bx >= 0) LO[(by + 1) * HW + bx] += w1 - w11;
      if (bx + 1 < HW) LO[(by + 1) * HW + bx + 1] += w11;
    }
  }
  LL.fill(0);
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
  const lnow = lh[m & (HL - 1)];
  const rnow = ((m >> 3) & (NROW - 1)) << 8;
  for (let j = 0; j < NRIM; j++) {
    const psi = (j * 174763) & 16777215;
    const a = ((psi + th[m & (HL - 1)]) & 16777215) >> 12;
    const h = r0 + ((rt[rnow + (psi >> 16)] - 128) << 6);
    if (h <= 0) continue;
    const sa = SIN[a];
    const v = (RRIM * sa) >> 14;
    const u = (RRIM * COS(a)) >> 14;
    const face = 4096 - ((sa * si) >> 16); // 0 near, 8192 far
    const l = (((h < 6144 ? h : 6144) * face) >> 12) * (lnow >> 4) >> 8;
    splatBox(CX8 + (((v * ci) >> 14) * rp8 >> 12), CY8 - ((u * rp8) >> 12), l);
  }
  // the star
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 9; i++) LL[(60 + j) * W + 28 + i] += (lnow * BLOOM[j * 9 + i]) >> 6;
  for (let p = 0; p < NPIX; p++) {
    const v = LL[p];
    if (v <= 0) continue;
    const t = TONE[v >= 32760 ? 4095 : v >> 3];
    if (t < 20) continue;
    display.setPixel(p & 63, p >> 6, (RR[t] * t) >> 8, (RG[t] * t) >> 8, (RB[t] * t) >> 8);
  }
}
