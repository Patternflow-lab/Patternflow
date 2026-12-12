// ===== Patternflow pattern =====
// Title:   Wet Brush
// Family:  coalesce
// Idea:    A brush of glowing strands hangs from a bar at the top of the panel, and every time a bath sinks away from its tips the wet strands pull together two by two, the pairs into fours and the fours into locks, as far as their stiffness lets them, so each drying zips a new tree of bundles; when the bath rises again the locks let go and spring apart, and each bath is a new ink that dyes the strands as far up as it came, so the brush keeps its dips as bands.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 441; elastocapillary coalescence of wet fibres (José Bico, Benoît Roman, Loïc Moulin and Arezki Boudaoud, 2004), neighbours pulled together by the liquid between them in a hierarchy of bundles whose size is set by the fibres' stiffness against surface tension
// Round:   441
// ===============================
// @matrix 64x128
// @knobs Stiffness=-1..1, Strands=0..4, Fan=-1..1, Twist=0..1
//
// Knob 1: Stiffness. How far the liquid can pull a strand sideways against its own spring: at -1 soft hair that dries into a few thick locks, at 0 bundles of four or so, at 1 stiff bristles that barely pair. Turning it up splits locks that are too wide to hold; turning it down lets them gather.
// Knob 2: Strands. How many strands hang from the bar, from 8 at 0 through 22 at 2 to 36 at 4.
// Knob 3: Fan. How the strands hang: at 0 a comb, roots spread along the whole bar and every strand straight down; towards -1 a tassel, the tips drawn in to a third of the width so the strands lean together; towards 1 a round brush, the roots gathered in a short ferrule and the strands fanning out to tips across the panel.
// Knob 4: Twist. How far the handle is turned: at 0 the strands hang as they dried; towards 1 the whole tuft winds round the brush's middle, not at all at the bar and most at the tips, so it narrows until at 1 it gathers to a point and the strands swung behind it dim. Below their zips the bundles wind into ropes as well, each level the other way.

const W = 64;
const H = 128;
const N = W * H;
const Y0 = 3; // the row the strands leave the bar
const Y1 = 121; // the row of their tips
const SPAN = Y1 - Y0;
const NMAX = 36;
const NODES = 2 * NMAX; // strands, then the bundles built from them
const TICK = 33333; // microseconds a step
const WARM = 150; // steps run before the first frame: 5 s, long enough to dry the first tree
const PITCH = 320; // how far apart two strands lie in a bundle, 256ths of an LED
const HWS = 205; // a strand's half width, 256ths of an LED
const KS = 20; // the tips' spring and its damping, 256ths a step
const KD = 40;
const KICK = 120; // how hard two halves of a bundle spring apart when the liquid lets them go, 256ths of an LED a step
const MERGE_EVERY = 5; // steps between two bundles zipping, 0.17 s
const RISE = 560; // the bath's speed rising, 256ths of an LED a step
const DRAIN = 150; // and sinking
// how strongly the liquid pulls, 256ths of its full reach: weakly while the brush is soaked, climbing a step at a
// time once the tips are out, so pairs zip first, then fours, then locks, over five or six seconds of drying
const CM0 = 112;
const CM1 = 280;
// how far the liquid can reach to pull a strand over, 256ths of an LED, at nine places on Stiffness
const LEC = [4096, 3300, 2600, 2050, 1600, 1250, 950, 680, 440];
// eight inks round a wheel, red, green and blue out of 255, read between stops: teal, sky, blue, violet, orchid, rose, coral, gold
// prettier-ignore
const PAL = [40, 230, 200, 60, 190, 255, 70, 110, 255, 140, 80, 255, 210, 70, 240, 255, 70, 160, 255, 120, 90, 235, 200, 70];
const NPAL = 8;
const FAN = 32768; // how far round the wheel the strands' colours run along the bar, 65536ths: four stops
const DYE = 10; // how fast a strand under the bath takes its ink, 256ths a step
const PALE = 196; // the grey a strand fades to under a weak ink
// a lamp beside the brush wanders along it on two slow swings, 128 and 199 seconds round, that never fall into step:
// the strands under it are lit fully and the light falls off to 140/256 a panel's width away
// at Twist 1 the handle has turned the tips this far round the brush's middle, 65536ths of a turn
const WIND = 15000;
const LAMP1 = 17;
const LAMP2 = 11;

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
// an ink's colour, h in 65536ths of the wheel
function hueRGB(h, o) {
  const s = (h & 65535) >> 1;
  const i = s >> 12;
  const f = s & 4095;
  const c0 = i * 3;
  const c1 = i < NPAL - 1 ? c0 + 3 : 0;
  o[0] = PAL[c0] + (((PAL[c1] - PAL[c0]) * f) >> 12);
  o[1] = PAL[c0 + 1] + (((PAL[c1 + 1] - PAL[c0 + 1]) * f) >> 12);
  o[2] = PAL[c0 + 2] + (((PAL[c1 + 2] - PAL[c0 + 2]) * f) >> 12);
}

// the sine of a in 65536ths of a turn, Q15, read between table steps
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  const f = a & 15;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

// a row's place down the strand, 4096ths, the bend of a strand loaded at its tip, t^2 (3 - t) / 2, and its light
const TY = new Int32Array(H);
const BEAM = new Int32Array(H);
const LUM = new Int32Array(H);
for (let y = Y0; y <= Y1; y++) {
  const t = (((y - Y0) * 4096) / SPAN) | 0;
  TY[y] = t;
  BEAM[y] = (((t * t) >> 12) * (12288 - t)) >> 13;
  LUM[y] = 96 + ((160 * t) >> 12);
}
// the square root of m bundled strands, 256ths, for m up to 36
const SQ = new Int32Array(NMAX + 1);
for (let m = 1; m <= NMAX; m++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= m * 65536) r++;
  SQ[m] = r;
}
// a tip's glow by the square of its distance in 16ths of an LED, out of 255
const GL = new Int32Array(256);
for (let i = 0; i < 256; i++) GL[i] = i < 192 ? (((192 - i) * (192 - i) * 255) / 36864) | 0 : 0;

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
    init: false,
    tacc: 0,
    n: 0,
    // nodes: 0..n-1 the strands, the rest bundles. par -1 for a bundle that hangs free
    par: new Int32Array(NODES),
    ka: new Int32Array(NODES),
    kb: new Int32Array(NODES),
    lo: new Int32Array(NODES),
    hi: new Int32Array(NODES),
    lvl: new Int32Array(NODES), // how many zips deep a bundle is
    used: new Int32Array(NODES),
    z: new Int32Array(NODES), // how much of a bundle's length, from the tip, is zipped, 4096ths
    zt: new Int32Array(NODES),
    cl: new Int32Array(NODES), // how far a new bundle has closed, 4096ths
    off: new Int32Array(NODES), // a child's offset from its bundle's tip when they met, 256ths of an LED
    tip: new Int32Array(NODES), // a free bundle's tip, 256ths of an LED
    vel: new Int32Array(NODES),
    ph: new Int32Array(NODES), // its sway
    top: new Int32Array(NMAX), // the free bundles left to right
    ntop: 0,
    jr: new Int32Array(NMAX), // each strand's own small error in its root and its tip
    jt: new Int32Array(NMAX),
    gw: new Int32Array(NMAX), // the gaps between tips as the bath's current left them, 4096ths of an even gap
    ho: new Int32Array(H), // the ink each row of the strands holds, 65536ths of the wheel, from the dips that reached it
    ink: 0, // the bath's ink, a new one each dip
    sa: new Int32Array(H), // and how deep a colour each row holds, 256ths: low is pale
    is: 256, // how strong the bath's ink is
    lt: 0, // the lamp's two swings
    lu: 0,
    tc: new Int32Array(H), // how far each row has turned with the handle, its cosine and sine, Q15
    ts: new Int32Array(H),
    lm: new Int32Array(W), // and how much of it each column gets this frame, 256ths
    rgb: new Int32Array(3),
    ca: 0, // that current: how hard it crowds and spreads the tips, its waves along the brush and where they start
    cf: 0,
    cp: 0,
    root: new Int32Array(NMAX),
    rest: new Int32Array(NMAX),
    sr: new Int32Array(NMAX + 1), // their running sums
    st: new Int32Array(NMAX + 1),
    X: new Int32Array(NODES * H), // every node's line down the panel, 256ths of an LED
    DZ: new Int32Array(NODES * H), // and how far in front of its bundle it lies
    stack: new Int32Array(NODES),
    phase: 0, // 0 dry, 1 the bath rising, 2 soaking, 3 sinking
    timer: 0,
    lev: H * 256 + 1024, // the bath's surface, 256ths of an LED down the panel
    goal: 0,
    mg: 0,
    cm: CM0,
    ACC: new Uint16Array(N * 3),
    k1: 0,
    k3: 0,
    k4: 0,
  };
}

// strands sit along the bar and their tips below, for this Fan
function place(st) {
  const n = st.n;
  const k = st.k3;
  // the roots spread 56 LEDs along the bar, closing to 10 in a ferrule towards Fan 1; the tips hang
  // over 58 LEDs, gathering to 20 in a tassel towards Fan -1
  const span = k > 0 ? 14336 - ((11776 * k) >> 12) : 14336;
  const tspan = k < 0 ? 14848 + ((9728 * k) >> 12) : 14848;
  // the current crowds the tips on one stretch and spreads them on the next
  let tot = 0;
  for (let i = 0; i + 1 < n; i++) {
    const g = 4096 + ((st.ca * sinQ(st.cp + (((i * st.cf) / (n - 1)) | 0))) >> 15);
    st.gw[i] = g;
    tot += g;
  }
  const sc = (((tspan << 12) / tot) | 0);
  let cum = 0;
  st.sr[0] = 0;
  st.st[0] = 0;
  for (let i = 0; i < n; i++) {
    const u = 2 * i - (n - 1);
    const r = 8192 + (((u * (span >> 1)) / (n - 1)) | 0) + st.jr[i];
    st.root[i] = r;
    st.rest[i] = 8192 - (tspan >> 1) + ((cum * sc) >> 12) + st.jt[i];
    if (i + 1 < n) cum += st.gw[i];
    st.sr[i + 1] = st.sr[i] + st.root[i];
    st.st[i + 1] = st.st[i] + st.rest[i];
  }
}
const rootOf = (st, k) => ((st.sr[st.hi[k] + 1] - st.sr[st.lo[k]]) / (st.hi[k] - st.lo[k] + 1)) | 0;
const restOf = (st, k) => ((st.st[st.hi[k] + 1] - st.st[st.lo[k]]) / (st.hi[k] - st.lo[k] + 1)) | 0;
const size = (st, k) => st.hi[k] - st.lo[k] + 1;

// the strands hang loose and apart
function loosen(st) {
  const n = st.n;
  for (let k = 0; k < NODES; k++) st.used[k] = 0;
  for (let i = 0; i < n; i++) {
    st.par[i] = -1;
    st.lo[i] = i;
    st.hi[i] = i;
    st.lvl[i] = 0;
    st.used[i] = 1;
    st.top[i] = i;
    st.tip[i] = st.rest[i];
    st.vel[i] = 0;
  }
  st.ntop = n;
}

function lec(st) {
  const p = (st.k1 + 4096) * 4;
  const i = p >> 12;
  if (i >= 8) return LEC[8];
  return LEC[i] + (((LEC[i + 1] - LEC[i]) * (p & 4095)) >> 12);
}

// how far two neighbouring bundles' tips sit apart at rest against how far the liquid can pull them: under 0 they zip
function pull(st, a, b, reach) {
  const ma = size(st, a);
  const mb = size(st, b);
  const gap = restOf(st, b) - restOf(st, a) - (((ma - 1) * PITCH) >> 1) - (((mb - 1) * PITCH) >> 1);
  return gap * (SQ[ma] + SQ[mb]) - reach * 512;
}

function zipTarget(st, k, L) {
  const d = restOf(st, st.kb[k]) - restOf(st, st.ka[k]);
  const z = ((2000 * L) / ((d < 0 ? -d : d) + 384)) | 0;
  return z < 400 ? 400 : z > 2950 ? 2950 : z;
}

function merge(st, j) {
  const a = st.top[j];
  const b = st.top[j + 1];
  let k = st.n;
  while (st.used[k]) k++;
  st.used[k] = 1;
  st.par[k] = -1;
  st.ka[k] = a;
  st.kb[k] = b;
  st.lo[k] = st.lo[a];
  st.hi[k] = st.hi[b];
  st.lvl[k] = (st.lvl[a] > st.lvl[b] ? st.lvl[a] : st.lvl[b]) + 1;
  const ma = size(st, a);
  const mb = size(st, b);
  st.tip[k] = ((st.tip[a] * ma + st.tip[b] * mb) / (ma + mb)) | 0;
  st.vel[k] = ((st.vel[a] * ma + st.vel[b] * mb) / (ma + mb)) | 0;
  st.ph[k] = st.ph[a];
  st.off[a] = st.tip[a] - st.tip[k];
  st.off[b] = st.tip[b] - st.tip[k];
  st.par[a] = k;
  st.par[b] = k;
  st.z[k] = 0;
  st.cl[k] = 0;
  st.zt[k] = zipTarget(st, k, lec(st));
  st.top[j] = k;
  for (let i = j + 1; i < st.ntop - 1; i++) st.top[i] = st.top[i + 1];
  st.ntop--;
}

// a bundle lets go: its two halves hang free again where they are and spring apart
function release(st, j) {
  const k = st.top[j];
  const a = st.ka[k];
  const b = st.kb[k];
  for (let i = st.ntop; i > j + 1; i--) st.top[i] = st.top[i - 1];
  st.top[j] = a;
  st.top[j + 1] = b;
  st.ntop++;
  st.par[a] = -1;
  st.par[b] = -1;
  st.tip[a] = st.X[a * H + Y1];
  st.tip[b] = st.X[b * H + Y1];
  st.vel[a] = st.vel[k] - KICK;
  st.vel[b] = st.vel[k] + KICK;
  st.ph[a] = st.ph[k];
  st.ph[b] = (st.ph[k] + 21000) & 65535;
  st.used[k] = 0;
}

// while the tips float the bath's current moves them, and where it leaves them they dry
function current(st) {
  st.ca = rndInt(st, 2801);
  st.cf = 26000 + 2 * rndInt(st, 39501);
  st.cp = rndInt(st, 65536);
  for (let i = 0; i < NMAX; i++) st.jt[i] = rndInt(st, 241) - 120;
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let i = 0; i < NMAX; i++) {
    st.jr[i] = rndInt(st, 161) - 80;
    st.jt[i] = rndInt(st, 241) - 120;
  }
  for (let k = 0; k < NODES; k++) st.ph[k] = rndInt(st, 65536);
  current(st);
  // the brush has been dipped before: one ink down to somewhere on its length, an older one above
  st.ink = rndInt(st, 65536);
  st.is = 160 + rndInt(st, 97);
  const os = 160 + rndInt(st, 97);
  const old = (st.ink + 65536 - 12288 - rndInt(st, 20480)) & 65535;
  const yb = 40 + rndInt(st, 50);
  const dd = ((st.ink - old + 32768) & 65535) - 32768;
  for (let y = 0; y < H; y++) {
    const u = y - yb + 6;
    st.ho[y] = u <= 0 ? old : u >= 6 ? st.ink : (old + (((dd * u) / 6) | 0)) & 65535;
    st.sa[y] = u <= 0 ? os : u >= 6 ? st.is : os + ((((st.is - os) * u) / 6) | 0);
  }
  st.lt = rndInt(st, 65536);
  st.lu = rndInt(st, 65536);
  place(st);
  loosen(st);
  st.phase = 0;
  st.timer = WARM + 150 + rndInt(st, 90);
  st.lev = H * 256 + 1024;
  // the brush opens three seconds into a drying: its pairs have zipped and its fours are zipping
  st.cm = 210 - WARM;
}

// a new count of strands: they hang loose and zip straight into a tree
function recount(st, n) {
  st.n = n;
  place(st);
  loosen(st);
  const L = lec(st);
  for (;;) {
    let best = -1;
    let bv = 0;
    for (let j = 0; j + 1 < st.ntop; j++) {
      const v = pull(st, st.top[j], st.top[j + 1], (L * st.cm) >> 8);
      if (v < bv) {
        bv = v;
        best = j;
      }
    }
    if (best < 0) break;
    merge(st, best);
    const k = st.top[best];
    st.z[k] = st.zt[k];
    st.cl[k] = 4096;
  }
  for (let j = 0; j < st.ntop; j++) {
    const k = st.top[j];
    st.tip[k] = restOf(st, k);
    st.vel[k] = 0;
  }
}

// every node's line down the panel: a free bundle bends from its roots to its tip like a strand
// loaded at the end, and a bundle's two halves run beside each other below its zip and part above it
function lines(st) {
  const { X, DZ, stack } = st;
  const rate = (st.k4 * 131072) >> 12; // at 1 two turns down the whole length
  for (let j = 0; j < st.ntop; j++) {
    const k = st.top[j];
    const r = rootOf(st, k);
    const d = st.tip[k] - r;
    const base = k * H;
    for (let y = Y0; y <= Y1; y++) {
      X[base + y] = r + ((d * BEAM[y]) >> 12);
      DZ[base + y] = 0;
    }
    let sp = 0;
    if (k >= st.n) stack[sp++] = k;
    while (sp > 0) {
      const p = stack[--sp];
      const T = 4096 - st.z[p];
      const inv = ((16777216 / T) | 0);
      const dir = st.lvl[p] & 1 ? -1 : 1;
      const rp = rootOf(st, p);
      const mid = st.lo[p] + st.hi[p];
      for (let side = 0; side < 2; side++) {
        const c = side ? st.kb[p] : st.ka[p];
        // where this half lies in the closed bundle, and where it was when they met
        const pk = (((st.lo[c] + st.hi[c] - mid) * PITCH) >> 1);
        const pp = pk + (((st.off[c] - pk) * (4096 - st.cl[p])) >> 12);
        const dd = rootOf(st, c) - rp - pp;
        const pb = p * H;
        const cb = c * H;
        for (let y = Y0; y <= Y1; y++) {
          const t = TY[y];
          let e;
          let dz = 0;
          if (t >= T) {
            const th = dir * ((rate * (t - T)) >> 12);
            e = (pp * cosQ(th)) >> 15;
            dz = (pp * sinQ(th)) >> 15;
          } else {
            let u = (t * inv) >> 12;
            if (u > 4096) u = 4096;
            const u2 = (u * u) >> 12;
            const s = (u2 * (12288 - 2 * u)) >> 12;
            e = pp + ((dd * (4096 - s)) >> 12);
          }
          X[cb + y] = X[pb + y] + e;
          DZ[cb + y] = DZ[pb + y] + dz;
        }
        if (c >= st.n) stack[sp++] = c;
      }
    }
  }
}

function step(st) {
  place(st);
  const L = lec(st);
  const wet = st.lev < (Y1 + 3) * 256;

  if (st.phase === 0) {
    if (--st.timer <= 0) {
      st.phase = 1;
      st.cm = CM0;
      st.ink = (st.ink + 12288 + rndInt(st, 20480)) & 65535;
      st.is = 160 + rndInt(st, 97);
      // mostly the bath comes up over the tips and the lower locks; one time in three it climbs near the bar
      st.goal = rndInt(st, 3) === 0 ? (12 + rndInt(st, 20)) * 256 : (58 + rndInt(st, 40)) * 256;
      if (st.lev > H * 256) st.lev = H * 256 + 512;
    }
  } else if (st.phase === 1) {
    st.lev -= RISE;
    if (st.lev <= st.goal) {
      st.lev = st.goal;
      st.phase = 2;
      st.timer = 40 + rndInt(st, 50);
      current(st);
    }
    // a bundle lets go once the liquid covers half its zipped length, the biggest first since they zip shortest
    for (let j = 0; j < st.ntop; j++) {
      const k = st.top[j];
      if (k < st.n) continue;
      const yz = Y0 + ((SPAN * (4096 - (st.z[k] >> 1))) >> 12);
      if (yz * 256 >= st.lev) {
        release(st, j);
        j++;
      }
    }
  } else if (st.phase === 2) {
    if (--st.timer <= 0) st.phase = 3;
  } else {
    st.lev += DRAIN;
    if (st.lev > H * 256 + 512) {
      st.phase = 0;
      st.timer = 270 + rndInt(st, 240);
    }
  }

  st.lt = (st.lt + LAMP1) & 65535;
  st.lu = (st.lu + LAMP2) & 65535;

  // under the bath the strands take its ink, row by row
  for (let y = st.lev < 0 ? 0 : st.lev >> 8; y < H; y++) {
    const d = ((st.ink - st.ho[y] + 32768) & 65535) - 32768;
    st.ho[y] = (st.ho[y] + ((d * DYE) >> 8)) & 65535;
    st.sa[y] += ((st.is - st.sa[y]) * DYE) >> 8;
  }

  if (!wet && st.cm < CM1) st.cm++;

  // zipping, once the bath is below the tips: the closest pair against its reach, one at a time;
  // and when dry, a bundle too wide for its stiffness lets go
  if ((st.phase === 0 || st.phase === 3) && !wet && ++st.mg >= MERGE_EVERY) {
    st.mg = 0;
    const reach = (L * st.cm) >> 8;
    let best = -1;
    let bv = 0;
    for (let j = 0; j + 1 < st.ntop; j++) {
      const v = pull(st, st.top[j], st.top[j + 1], reach);
      if (v < bv) {
        bv = v;
        best = j;
      }
    }
    if (best >= 0) merge(st, best);
    else if (st.phase === 0) {
      for (let j = 0; j < st.ntop; j++) {
        const k = st.top[j];
        if (k < st.n) continue;
        if (pull(st, st.ka[k], st.kb[k], (L * 320) >> 8) > 0) {
          release(st, j);
          break;
        }
      }
    }
  }

  // free tips swing to rest on a spring and sway, more while they float
  const amp = wet ? 640 : 300;
  for (let j = 0; j < st.ntop; j++) {
    const k = st.top[j];
    st.ph[k] = (st.ph[k] + 170 + (k % 7) * 23) & 65535;
    const target = restOf(st, k) + ((sinQ(st.ph[k]) * amp) >> 15);
    st.vel[k] += (((target - st.tip[k]) * KS) >> 8) - ((st.vel[k] * KD) >> 8);
    st.tip[k] += st.vel[k];
  }
  // bundles close and zip up to where their stiffness lets them
  for (let k = st.n; k < NODES; k++) {
    if (!st.used[k]) continue;
    st.zt[k] = zipTarget(st, k, L);
    st.z[k] += ((st.zt[k] - st.z[k]) * 24) >> 8;
    st.cl[k] += ((4096 - st.cl[k]) * 40) >> 8;
    if (st.cl[k] > 4090) st.cl[k] = 4096;
  }
  lines(st);
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  const s = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
  return 8 + ((s * 7 + 2048) >> 12);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const n = readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.n = n;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
  } else if (n !== st.n) {
    recount(st, n);
    lines(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const { ACC, X, DZ, ho, sa, rgb, lm, tc, ts } = st;
  ACC.fill(0);
  const n = st.n;
  const ly = st.lev >> 8;
  // the bar
  const bx0 = (st.root[0] >> 8) - 2;
  const bx1 = (st.root[n - 1] >> 8) + 2;
  for (let y = 0; y < Y0; y++)
    for (let x = bx0 < 0 ? 0 : bx0; x <= bx1 && x < W; x++) {
      const p = (y * W + x) * 3;
      ACC[p] = 46;
      ACC[p + 1] = 52;
      ACC[p + 2] = 70;
    }
  // the bath, its ink dim under a bright surface
  hueRGB(st.ink + (FAN >> 1), rgb);
  const br = (rgb[0] * 44) >> 8;
  const bg = (rgb[1] * 44) >> 8;
  const bb = (rgb[2] * 44) >> 8;
  const er = (rgb[0] * 150) >> 8;
  const eg = (rgb[1] * 150) >> 8;
  const eb = (rgb[2] * 150) >> 8;
  for (let y = ly < 0 ? 0 : ly; y < H; y++) {
    const edge = y === ly;
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      ACC[p] += edge ? er : br;
      ACC[p + 1] += edge ? eg : bg;
      ACC[p + 2] += edge ? eb : bb;
    }
  }
  // Twist turns the handle: the tuft winds round the brush's middle, not at all at the bar and most at the
  // tips, so it narrows towards a point and the strands swung behind it dim
  const tw = (st.k4 * WIND) >> 12;
  for (let y = Y0; y <= Y1; y++) {
    const a = (tw * TY[y]) >> 12;
    tc[y] = cosQ(a);
    ts[y] = sinQ(a);
  }
  // the strands
  for (let i = 0; i < n; i++) {
    const bp = ((i * FAN) / (n - 1)) | 0;
    const base = i * H;
    // a row holds the same ink as the one above it through a whole band, so its colour is worked out once a band
    let cr = 0;
    let cg = 0;
    let cb = 0;
    let lh = -1;
    let ls = -1;
    for (let y = Y0; y <= Y1; y++) {
      if (ho[y] !== lh || sa[y] !== ls) {
        lh = ho[y];
        ls = sa[y];
        hueRGB(bp + lh, rgb);
        cr = PALE + (((rgb[0] - PALE) * ls) >> 8);
        cg = PALE + (((rgb[1] - PALE) * ls) >> 8);
        cb = PALE + (((rgb[2] - PALE) * ls) >> 8);
      }
      const xo = X[base + y] - 8192;
      const x = 8192 + ((xo * tc[y]) >> 15);
      let sh = 256 + (DZ[base + y] >> 4) + (((xo * ts[y]) >> 15) >> 5);
      sh = sh < 150 ? 150 : sh > 320 ? 320 : sh;
      let k = (LUM[y] * sh) >> 8;
      if (y >= ly) k = (k * 160) >> 8;
      const x0 = x - HWS;
      const x1 = x + HWS;
      const row = y * W;
      for (let px = x0 >> 8; px <= x1 >> 8; px++) {
        if (px < 0 || px >= W) continue;
        const l = px << 8;
        const cov = (x1 < l + 256 ? x1 : l + 256) - (x0 > l ? x0 : l);
        if (cov <= 0) continue;
        const a = k * cov;
        const p = (row + px) * 3;
        ACC[p] += (cr * a) >> 16;
        ACC[p + 1] += (cg * a) >> 16;
        ACC[p + 2] += (cb * a) >> 16;
      }
    }
    // its tip, a small glow paled towards white
    const tx = 8192 + (((X[base + Y1] - 8192) * tc[Y1]) >> 15);
    hueRGB(bp + ho[Y1], rgb);
    const gr = (rgb[0] + 255) >> 1;
    const gg = (rgb[1] + 255) >> 1;
    const gb = (rgb[2] + 255) >> 1;
    const tk = Y1 >= ly ? 110 : 170;
    for (let yy = Y1 - 3; yy <= Y1 + 3; yy++) {
      if (yy < 0 || yy >= H) continue;
      const dy = (yy - Y1) * 16;
      for (let xx = (tx >> 8) - 3; xx <= (tx >> 8) + 3; xx++) {
        if (xx < 0 || xx >= W) continue;
        const dx = (xx * 256 + 128 - tx) >> 4;
        const d2 = (dx * dx + dy * dy) >> 4;
        if (d2 >= 192) continue;
        const g = (GL[d2] * tk) >> 8;
        const p = (yy * W + xx) * 3;
        ACC[p] += (gr * g) >> 8;
        ACC[p + 1] += (gg * g) >> 8;
        ACC[p + 2] += (gb * g) >> 8;
      }
    }
  }
  // the lamp
  const lx = 8192 + ((sinQ(st.lt) * 6000 + sinQ(st.lu) * 4500) >> 15);
  for (let x = 0; x < W; x++) {
    let d = x * 256 + 128 - lx;
    if (d < 0) d = -d;
    lm[x] = 256 - ((d * 116) >> 14);
  }
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = (row + x) * 3;
      const m = lm[x];
      const r = (ACC[p] * m) >> 8;
      const g = (ACC[p + 1] * m) >> 8;
      const b = (ACC[p + 2] * m) >> 8;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
