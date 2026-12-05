// ===== Patternflow pattern =====
// Title:   Water Wheel
// Family:  waterwheel
// Idea:    An overshot water wheel in side view turns under a wooden flume that pours a stream into its buckets, each bucket carrying its own water, tipping it out as it goes round, and the wheel's speed settling out of the balance of the water's weight, the millstone's friction and the centrifugal fling, so it stalls and lurches, spins steadily or over-revs as the rain upstream wanders.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the overshot water wheel of the grist mill (Roman and medieval mills, no single date); the bucket torque balance, the water as a level in each rotating cell and the drawing original, pattern round 349
// Round:   349
// ===============================
// @matrix 64x128
// @knobs Buckets=6..20, Sluice=0..1, Millstone=0..1, Lip=0..1
//
// Knob 1: Buckets. The number of buckets round the wheel, 6 to 20, and 6 when it opens. Six are big pots that each carry a lot of water and tip it out in one go; twenty make a fine toothed ring that carries a little in each and turns smoothly.
// Knob 2: Sluice. How far the gate at the end of the flume is lifted, 0 to 1, and 1 (wide open) when it opens. Open, the stream is five LED wide and the wheel runs full; shut to a crack, a thread of water fills one bucket at a time.
// Knob 3: Millstone. The load the wheel grinds against, 0 to 1, and 0 (idle) when it opens. A grey stone grows on the hub as it rises; at 1 with the sluice low the wheel stands still for seconds while the buckets fill, then lurches a bucket or two and stops again.
// Knob 4: Lip. The shape of the buckets, 0 to 1, and 0.06 when it opens. Low, they are shallow with boards nearly radial, and spill up the left side. High, they are deep with boards leaning back, so each carries about four times the water and empties some 25 degrees later, lower down.
//
// The picture is one thing, a water wheel in its pit. A flume with a lifted gate runs across the top left and the stream falls from its end into the buckets a little past the top of the wheel. The wheel is 56 LED across, a rim, eight spokes, a hub and the boards of the buckets with the lantern's light on their right sides, in front of a wet stone wall; the tail race runs out below. Droplets fly off the buckets and land as foam.
//
// The buckets are a real balance. Each one is a four sided cell that turns with the wheel, and the water in it is a level held square to gravity, which at speed leans toward the rim as the centrifugal pull grows. A cell holds what lies below its lower lip. The stream fills the cell under it and what a cell cannot hold runs over into its neighbour or off the wheel. The torque is the weight of each bucket's water times its arm to the shaft, and it is set against a bearing and millstone load that has to be beaten to start the wheel. Nothing leaks: water leaves a bucket only by running over its lip. The flow wanders as the rain upstream does, so no two turns are the same, and a stalled wheel slowly loosens until the water shoves it on.
//
// Device twin: the same model in whole numbers, a Q4 geometry, Q10 normals and a Q14 cosine table that the twin carries as a list of numbers, so the frames match to the LED. A step is 1/60 s and the update runs as many as the frame time asks, six at most. Cost. One frame draws the wall, the pool, the wheel's boards and the water polygons of the cells that hold some, by span; the back ring and the hub are worked out once in the twin's setup(). Nothing per LED calls libm. The first updates run the water in at eight steps each, so the picture is already full when it is first shown.

const W = 64;
const H = 128;
const STEP_US = 16666; // 60 model steps a second
const MAXSTEP = 6;
const NMAX = 20;
const CXQ = 512; // the wheel's centre, Q4 LED: (32, 72)
const CYQ = 1152;
const RT = 448; // rim tips at 28 LED
const PHI_S = 249642975; // where the stream meets the rim, 20.9 degrees from the top, in 2^32 of a turn
const XS8 = 22 * 256; // the stream's x, Q8
const YS8 = 734 * 16; // where it lands, Q8
const LEAN_MAX = 739730000; // the boards lean back at most 62 degrees
const PRE_UPDATES = 24;
const PRE_STEPS = 8;
const WMAX = 50000000; // fastest wheel, 0.7 turn a second, in 2^32 of a turn a step
const MAXP = 64;
const MAXF = 24;
const CEX = 40960; // most a cell keeps above what it holds, Q8: a bucket's worth
const DROP_V = 1280; // water in one droplet, Q8 LED^2
const GD = 19; // droplet gravity, Q8 a step a step
const POOL8 = 98 * 256;
const A0 = 53700; // what a torque of one full bucket does to the wheel, in 2^32 of a turn a step, a step
const QLO = 12; // sluice shut: the wheel's bucket volume a second, in 1/1000
const QHI = 330; // sluice open
const KB = 56; // friction of the bearing and the water, in 1/256 of a full wheel's torque
const KM = 97; // and what the millstone adds at its heaviest
const UC = 400; // the wheel's centrifugal speed, w >> 16: 0.37 turn a second

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// cosine in Q14, 1024 steps a turn, and one more to close it
const COS = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) COS[i] = Math.round(Math.cos((i * 2 * Math.PI) / 1024) * 16384);
// angle a in 2^32 of a turn
const cosI = (a) => {
  const i = a >>> 22;
  const c0 = COS[i];
  return c0 + (((COS[i + 1] - c0) * ((a >>> 12) & 1023)) >> 10);
};
const sinI = (a) => cosI((a - 1073741824) >>> 0);

function isqrt(n) {
  let r = 0;
  for (let b = 16384; b > 0; b >>= 1) {
    const t = r + b;
    if (t * t <= n) r = t;
  }
  return r;
}

function newState() {
  return {
    ready: false, acc: 0, pre: 0,
    N: 12, pitchA: 357913941, leanA: 0, ri: 288, lipk: 0, sl: 1024, mill: 0,
    th: 0x30000000, w: 0,
    tall: 65536, cavg: 1, kfric: 0, sfric: 0,
    v: new Int32Array(NMAX), sacc: new Int32Array(NMAX), cap: new Int32Array(NMAX),
    tx: new Int32Array(NMAX), ty: new Int32Array(NMAX), ix: new Int32Array(NMAX), iy: new Int32Array(NMAX),
    wn: new Int32Array(NMAX), wx: new Int32Array(NMAX * 6), wy: new Int32Array(NMAX * 6),
    nx: new Int32Array(NMAX), ny: new Int32Array(NMAX), lev: new Int32Array(NMAX), lipB: new Uint8Array(NMAX),
    fq: 1024, flowT: 0, qstep: 0, spl: 0,
    np: 0, px: new Int32Array(MAXP), py: new Int32Array(MAXP), pvx: new Int32Array(MAXP), pvy: new Int32Array(MAXP), pa: new Int32Array(MAXP),
    nf: 0, fx: new Int32Array(MAXF), fa: new Int32Array(MAXF),
    q: 0, jst: 0, torque: 0, still: 0,
    c1: 0, c2: 0x55555555, c3: 0x2aaaaaaa, fb: new Uint8Array(W * H * 3),
  };
}

// scratch polygons for the clip
const SX = new Int32Array(8);
const SY = new Int32Array(8);
const CVX = new Int32Array(4);
const CVY = new Int32Array(4);

// the cell's polygon, clipped to the half plane nx*x + ny*y >= t; the points come back in SX, SY
function clipCell(nx, ny, t) {
  let m = 0;
  let px = CVX[3];
  let py = CVY[3];
  let sp = nx * px + ny * py;
  for (let k = 0; k < 4; k++) {
    const qx = CVX[k];
    const qy = CVY[k];
    const sq = nx * qx + ny * qy;
    if (sp >= t !== sq >= t) {
      const num = t - sp;
      const den = sq - sp;
      SX[m] = px + (((qx - px) * num) / den | 0);
      SY[m] = py + (((qy - py) * num) / den | 0);
      m++;
    }
    if (sq >= t) {
      SX[m] = qx;
      SY[m] = qy;
      m++;
    }
    px = qx;
    py = qy;
    sp = sq;
  }
  return m;
}

// twice the signed area of the points in SX, SY
function cross2(m) {
  if (m < 3) return 0;
  let s = 0;
  let ax = SX[m - 1];
  let ay = SY[m - 1];
  for (let k = 0; k < m; k++) {
    s += ax * SY[k] - SX[k] * ay;
    ax = SX[k];
    ay = SY[k];
  }
  return s;
}

// the first moment of x over the points in SX, SY, signed with the area
function momentX(m) {
  if (m < 3) return 0;
  let s1 = 0;
  let sa = 0;
  let ax = SX[m - 1];
  let ay = SY[m - 1];
  for (let k = 0; k < m; k++) {
    const c = ax * SY[k] - SX[k] * ay;
    s1 += (ax + SX[k]) * c;
    sa += c;
    ax = SX[k];
    ay = SY[k];
  }
  return sa < 0 ? -((s1 / 6) | 0) : (s1 / 6) | 0;
}

// load the cell between board i and board j into CVX, CVY: tip, next tip, next foot, foot
function loadCell(st, i, j) {
  CVX[0] = st.tx[i];
  CVY[0] = st.ty[i];
  CVX[1] = st.tx[j];
  CVY[1] = st.ty[j];
  CVX[2] = st.ix[j];
  CVY[2] = st.iy[j];
  CVX[3] = st.ix[i];
  CVY[3] = st.iy[i];
}

// the boards' tips and feet for the wheel at angle th
function geom(st) {
  const N = st.N;
  for (let i = 0; i < N; i++) {
    const a = (st.th + Math.imul(i, st.pitchA)) >>> 0;
    const b = (a + st.leanA) >>> 0;
    st.tx[i] = -((RT * sinI(a)) >> 14);
    st.ty[i] = -((RT * cosI(a)) >> 14);
    st.ix[i] = -((st.ri * sinI(b)) >> 14);
    st.iy[i] = -((st.ri * cosI(b)) >> 14);
  }
}

// The most the water can push the wheel standing still: pour into the cell under the stream until the chain of cells below it
// stops taking more, at four phases of a pitch, and keep the smallest. And the mean volume one cell holds.
function calib(st) {
  const N = st.N;
  const keep = st.th;
  const q = st.q;
  st.q = 0;
  let tmin = 0x7fffffff;
  let csum = 0;
  let cn = 0;
  for (let p = 0; p < 4; p++) {
    st.th = (PHI_S - Math.floor(((p * 2 + 1) * st.pitchA) / 8)) >>> 0;
    geom(st);
    st.v.fill(0);
    st.sacc.fill(0);
    let T = 0;
    for (let it = 0; it < 6; it++) T = fluid(st, 1 << 20, false);
    if (T < tmin) tmin = T;
    for (let i = 0; i < N; i++)
      if (st.cap[i] > 0) {
        csum += st.cap[i];
        cn++;
      }
  }
  st.v.fill(0);
  st.sacc.fill(0);
  st.th = keep;
  st.q = q;
  st.tall = tmin < 65536 ? 65536 : tmin;
  st.cavg = cn > 0 ? (csum / cn) | 0 : 256;
}

// the knobs, to what the model reads
function retune(st, kv) {
  const k1 = kv[0] < 6 ? 6 : kv[0] > 20 ? 20 : kv[0];
  const N = Math.floor(k1 + 0.5);
  const lip = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const lipk = Math.floor(lip * 1024);
  const s = kv[1] < 0 ? 0 : kv[1] > 1 ? 1 : kv[1];
  const m = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  st.sl = Math.floor(s * 1024);
  st.mill = Math.floor(m * 1024);
  if (N !== st.N || lipk !== st.lipk || !st.ready) {
    st.N = N;
    st.lipk = lipk;
    st.pitchA = Math.floor(4294967296 / N);
    st.leanA = Math.min(LEAN_MAX, (st.pitchA >> 10) * (410 + ((1536 * lipk) >> 10)));
    const pitch16 = (2815 / N) | 0;
    const dlo = clampi(pitch16 >> 1, 80, 168);
    const dhi = clampi((pitch16 * 230) >> 8, 120, 272);
    st.ri = RT - (dlo + (((dhi - dlo) * lipk) >> 10));
    geom(st);
    calib(st);
    st.kfric = 0;
  }
  st.kfric = (st.tall >> 8) * (KB + ((KM * st.mill) >> 10));
}

// the water in the cells for the wheel as it stands: what each cell can hold, what runs over, the level and the torque
function fluid(st, inflow, live) {
  const N = st.N;
  const jst = Math.min(N - 1, Math.floor(((((PHI_S - st.th) >>> 0) * N) / 4294967296)));
  st.jst = jst;

  // pass one: the water level each cell can hold
  for (let i = 0; i < N; i++) {
    const j = i + 1 < N ? i + 1 : 0;
    const phic = (st.th + Math.imul(i, st.pitchA) + (st.pitchA >> 1) + (st.leanA >> 1)) >>> 0;
    const sc = sinI(phic);
    const cc = cosI(phic);
    const gx = -((st.q * sc) >> 14);
    const gy = 1024 - ((st.q * cc) >> 14);
    const mag = isqrt(gx * gx + gy * gy);
    let nx;
    let ny;
    if (mag < 24) {
      nx = -sc >> 4;
      ny = -cc >> 4;
    } else {
      nx = ((gx * 1024) / mag) | 0;
      ny = ((gy * 1024) / mag) | 0;
    }
    st.nx[i] = nx;
    st.ny[i] = ny;
    loadCell(st, i, j);
    const sA = nx * CVX[0] + ny * CVY[0];
    const sB = nx * CVX[1] + ny * CVY[1];
    const lipB = sB >= sA ? 1 : 0;
    const tl = lipB ? sB : sA;
    st.lipB[i] = lipB;
    st.lev[i] = tl;
    st.cap[i] = Math.abs(cross2(clipCell(nx, ny, tl))) >> 1;
  }

  // pass two: the stream fills the cell under it, and what a cell cannot hold runs over its lip
  st.v[jst] += inflow;
  for (let i = 0; i < N; i++) {
    const c = st.cap[i];
    if (st.v[i] > c) {
      const ex = st.v[i] - c;
      let out = ((ex * 3) >> 3) + 1;
      if (out > ex) out = ex;
      st.v[i] -= out;
      const lipB = st.lipB[i];
      const nb = lipB ? (i + 1 < N ? i + 1 : 0) : i > 0 ? i - 1 : N - 1;
      if (st.cap[i] > 0 && st.cap[nb] > 0 && st.q <= 700) {
        st.v[nb] += out;
        out = 0;
      }
      if (out > 0 && live) {
        st.sacc[i] += out;
        let n = 0;
        const jx = lipB ? (i + 1 < N ? i + 1 : 0) : i;
        const lx = st.tx[jx];
        const ly = st.ty[jx];
        while (st.sacc[i] >= DROP_V && n < 3) {
          st.sacc[i] -= DROP_V;
          n++;
          const rr = rnd32();
          const wv = st.w >> 8;
          const vx = ((ly * wv) / 166887 | 0) + (rr & 31) - 16;
          const vy = ((-lx * wv) / 166887 | 0) + ((rr >>> 5) & 31) - 16;
          spawn(st, ((CXQ + lx) << 4) + ((rr >>> 10) & 31) - 16, ((CYQ + ly) << 4) + ((rr >>> 15) & 31) - 16, vx, vy);
        }
        if (st.sacc[i] > 4 * DROP_V) st.sacc[i] = 4 * DROP_V;
      }
    }
  }

  for (let i = 0; i < N; i++) if (st.v[i] > st.cap[i] + CEX) st.v[i] = st.cap[i] + CEX;

  // pass three: the level the water stands at, its shape, and the torque it gives
  let T = 0;
  for (let i = 0; i < N; i++) {
    const j = i + 1 < N ? i + 1 : 0;
    const v = st.v[i];
    st.wn[i] = 0;
    if (v < 16) continue;
    loadCell(st, i, j);
    const nx = st.nx[i];
    const ny = st.ny[i];
    let t = st.lev[i];
    if (v < st.cap[i]) {
      let hi = nx * CVX[0] + ny * CVY[0];
      for (let k = 1; k < 4; k++) {
        const s = nx * CVX[k] + ny * CVY[k];
        if (s > hi) hi = s;
      }
      let lo = t;
      for (let it = 0; it < 12; it++) {
        const mid = (lo + hi) >> 1;
        const a = Math.abs(cross2(clipCell(nx, ny, mid))) >> 1;
        if (a >= v) lo = mid;
        else hi = mid;
      }
      t = lo;
    }
    const m = clipCell(nx, ny, t);
    st.lev[i] = t;
    st.wn[i] = m;
    for (let k = 0; k < m; k++) {
      st.wx[i * 6 + k] = SX[k];
      st.wy[i * 6 + k] = SY[k];
    }
    T -= momentX(m);
  }
  return T;

}

function spawn(st, x8, y8, vx, vy) {
  if (st.np >= MAXP) return;
  const k = st.np++;
  st.px[k] = x8;
  st.py[k] = y8;
  st.pvx[k] = vx;
  st.pvy[k] = vy;
  st.pa[k] = 0;
}

function step(st) {
  const N = st.N;

  // the rain upstream: the flow wanders about the sluice's setting
  if (st.flowT-- <= 0) {
    st.flowT = 12;
    const r = rnd32() >>> 24;
    st.fq += ((1024 - st.fq) >> 5) + (r - 128);
    st.fq = clampi(st.fq, 300, 2200);
  }
  const sl2 = (st.sl * st.sl) >> 10;
  const qrel = QLO + (((QHI - QLO) * sl2) >> 10);
  st.qstep = ((((st.cavg >> 4) * N) * qrel) / 3750 | 0) * st.fq >> 10;

  st.th = (st.th + st.w) >>> 0;
  geom(st);

  // the centrifugal pull against gravity, Q10
  let u = st.w >> 16;
  u = u > 1000 ? 1000 : u;
  st.q = ((u * u * 1024) / (UC * UC)) | 0;

  const T = fluid(st, st.qstep, true);
  st.torque = T;

  // the wheel: torque against the load, with a stiction the load must beat to start it
  const tn = st.tall >> 6;
  if (st.w > 0) {
    const visc = ((st.w >> 12) * (st.tall >> 10)) >> 4;
    const un = (((T - st.kfric - visc) >> 6) * 256 / tn) | 0;
    st.w += (un * A0) >> 8;
    st.still = 0;
    if (st.w <= 0) {
      st.w = 0;
      st.sfric = st.kfric + (st.tall >> 8) * (30 + (rnd32() >>> 26));
      if (st.sfric > st.tall - (st.tall >> 4)) st.sfric = st.tall - (st.tall >> 4);
    } else if (st.w > WMAX) st.w = WMAX;
  } else if (T > st.sfric) {
    const un = (((T - st.kfric) >> 6) * 256 / tn) | 0;
    st.w = Math.max(1, (un * A0) >> 8);
  } else {
    if (st.sfric > st.kfric + (st.tall >> 10)) st.sfric -= st.tall >> 11;
    if (++st.still >= 1500) {
      st.still = 0;
      st.w = 8000000;
    }
  }

  // droplets
  for (let k = 0; k < st.np; ) {
    st.px[k] += st.pvx[k];
    st.py[k] += st.pvy[k];
    st.pvy[k] += GD;
    st.pa[k]++;
    let dead = false;
    if (st.py[k] >= POOL8) {
      if (st.nf < MAXF) {
        st.fx[st.nf] = st.px[k];
        st.fa[st.nf] = 0;
        st.nf++;
      }
      dead = true;
    } else if (st.px[k] < -1024 || st.px[k] > (W + 4) * 256 || st.py[k] < -2560) dead = true;
    if (dead) {
      st.np--;
      st.px[k] = st.px[st.np];
      st.py[k] = st.py[st.np];
      st.pvx[k] = st.pvx[st.np];
      st.pvy[k] = st.pvy[st.np];
      st.pa[k] = st.pa[st.np];
    } else k++;
  }
  for (let f = 0; f < st.nf; ) {
    st.fa[f]++;
    if (st.fa[f] >= 28) {
      st.nf--;
      st.fx[f] = st.fx[st.nf];
      st.fa[f] = st.fa[st.nf];
    } else f++;
  }

  // the splash where the stream lands
  if (st.qstep > 0 && ++st.spl >= 4) {
    st.spl = 0;
    const rr = rnd32();
    spawn(st, XS8 + ((rr & 255) - 128), YS8, ((rr >>> 8) & 63) - 40, -(((rr >>> 14) & 63) + 40));
  }
}

function begin(st) {
  st.ready = true;
  st.w = 2000000;
  st.pre = PRE_UPDATES;
  st.sfric = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const first = !st.ready;
  retune(st, kv);
  if (first) begin(st);

  const us = Math.round(dt * 1e6);
  st.c1 = (st.c1 + Math.imul(us, 1237)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 701)) >>> 0;
  st.c3 = (st.c3 + Math.imul(us, 311)) >>> 0;
  st.acc += us;
  let steps = 0;
  while (st.acc >= STEP_US && steps < MAXSTEP) {
    st.acc -= STEP_US;
    step(st);
    steps++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
  if (st.pre > 0) {
    for (let k = 0; k < PRE_STEPS; k++) step(st);
    st.pre--;
  }
}

// ---- the picture -----------------------------------------------------------------------------

// colours: wall, timber lit and in shade, water
const WALL = [30, 40, 54];
const WOOD_L = [236, 168, 84];
const WOOD_M = [168, 108, 52];
const WOOD_D = [92, 58, 30];
const WAT_S = [196, 246, 252];
const WAT_M = [44, 178, 218];
const WAT_D = [16, 108, 152];
const PY0 = 98; // the pool's surface row

function blend(fb, p, r, g, b, a) {
  fb[p] += ((r - fb[p]) * a) >> 8;
  fb[p + 1] += ((g - fb[p + 1]) * a) >> 8;
  fb[p + 2] += ((b - fb[p + 2]) * a) >> 8;
}

function lite(fb, p, r, g, b, a) {
  const rr = fb[p] + ((r * a) >> 8);
  const gg = fb[p + 1] + ((g * a) >> 8);
  const bb = fb[p + 2] + ((b * a) >> 8);
  fb[p] = rr > 255 ? 255 : rr;
  fb[p + 1] = gg > 255 ? 255 : gg;
  fb[p + 2] = bb > 255 ? 255 : bb;
}

// a soft disc of radius r8 (Q8 LED) at (cx8, cy8), blended at strength amt of 256, or added as light
function disc(fb, cx8, cy8, r8, col, amt, add) {
  const r2 = r8 * r8;
  const xa = clampi((cx8 - r8) >> 8, 0, W - 1);
  const xb = clampi((cx8 + r8) >> 8, 0, W - 1);
  const ya = clampi((cy8 - r8) >> 8, 0, H - 1);
  const yb = clampi((cy8 + r8) >> 8, 0, H - 1);
  for (let y = ya; y <= yb; y++) {
    const dy = y * 256 + 128 - cy8;
    for (let x = xa; x <= xb; x++) {
      const dx = x * 256 + 128 - cx8;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      let a = (((r2 - d2) * 256) / r2) | 0;
      a = (a * a) >> 8;
      a = (a * amt) >> 8;
      if (add) lite(fb, (y * W + x) * 3, col[0], col[1], col[2], a);
      else blend(fb, (y * W + x) * 3, col[0], col[1], col[2], a);
    }
  }
}

// timber: light from the upper right. l runs 0..255 from dark to lit wood
function wood(l, dim) {
  const k = l * dim >> 8;
  const a = k < 128 ? k * 2 : (k - 128) * 2;
  const lo = k < 128 ? WOOD_D : WOOD_M;
  const hi = k < 128 ? WOOD_M : WOOD_L;
  return [lo[0] + (((hi[0] - lo[0]) * a) >> 8), lo[1] + (((hi[1] - lo[1]) * a) >> 8), lo[2] + (((hi[2] - lo[2]) * a) >> 8)];
}

// a box of timber, x0..x1 and y0..y1 in whole LED, lit along its right edge and top, in shade at its left and foot
function plank(fb, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || x >= W) continue;
      let l = 130;
      if (x === x1) l += 90;
      else if (x === x0) l -= 50;
      if (y === y0) l += 36;
      else if (y === y1) l -= 36;
      const c = wood(clampi(l, 0, 255), 256);
      const p = (y * W + x) * 3;
      fb[p] = c[0];
      fb[p + 1] = c[1];
      fb[p + 2] = c[2];
    }
  }
}

// a ring of timber about the wheel's centre, radii r0..r1 in Q4 (r0 = 0 is the hub, a dome), lit from the upper right
function rim(fb, r0, r1, dim) {
  const o2 = (r1 + 8) * (r1 + 8);
  const i2 = r0 > 8 ? (r0 - 8) * (r0 - 8) : 0;
  const x0 = clampi((CXQ - r1 - 8) >> 4, 0, W - 1);
  const x1 = clampi((CXQ + r1 + 8) >> 4, 0, W - 1);
  const y0 = clampi((CYQ - r1 - 8) >> 4, 0, H - 1);
  const y1 = clampi((CYQ + r1 + 8) >> 4, 0, H - 1);
  const mid = (r0 + r1) >> 1;
  const hw = (r1 - r0) >> 1;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - CYQ;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - CXQ;
      const d2 = dx * dx + dy * dy;
      if (d2 >= o2 || d2 < i2) continue;
      const d = isqrt(d2) || 1;
      let cov = 256;
      if (d > r1) cov = 256 - (((d - r1) * 256) >> 3);
      else if (d < r0) cov = 256 - (((r0 - d) * 256) >> 3);
      if (cov <= 0) continue;
      const nl = ((dx * 110 - dy * 230) / d) | 0;
      const side = (((d - mid) * 128) / hw) | 0;
      const l = r0 === 0 ? 128 + (((nl * d) / r1 | 0) >> 1) : 128 + (nl >> 1) + ((side * nl) >> 9);
      const c = wood(clampi(l, 0, 255), dim);
      blend(fb, (y * W + x) * 3, c[0], c[1], c[2], cov);
    }
  }
}

// a timber capsule from (ax, ay) to (bx, by), Q4 on the canvas, half thickness hw (Q4), lit from the upper right
function segment(fb, ax, ay, bx, by, hw, dim) {
  const ex = bx - ax;
  const ey = by - ay;
  const len = isqrt(ex * ex + ey * ey);
  if (len === 0) return;
  const ux = ((ex * 256) / len) | 0;
  const uy = ((ey * 256) / len) | 0;
  const nl = (uy * 110 + ux * 230) >> 8;
  const face = nl < 0 ? -nl : nl;
  const sgn = nl < 0 ? -1 : 1;
  const ro = hw + 8;
  const ri = hw - 8;
  const ro2 = ro * ro;
  const ri2 = ri * ri;
  const inv = ((256 * 65536) / (ro2 - ri2)) | 0;
  const xa = clampi((Math.min(ax, bx) - ro) >> 4, 0, W - 1);
  const xb = clampi((Math.max(ax, bx) + ro) >> 4, 0, W - 1);
  const ya = clampi((Math.min(ay, by) - ro) >> 4, 0, H - 1);
  const yb = clampi((Math.max(ay, by) + ro) >> 4, 0, H - 1);
  for (let y = ya; y <= yb; y++) {
    const py = y * 16 + 8;
    for (let x = xa; x <= xb; x++) {
      const px = x * 16 + 8;
      const dx = px - ax;
      const dy = py - ay;
      const t = (dx * ux + dy * uy) >> 8;
      const perp = (dx * uy - dy * ux) >> 8;
      let d2;
      let side = 0;
      if (t < 0) d2 = dx * dx + dy * dy;
      else if (t > len) d2 = (px - bx) * (px - bx) + (py - by) * (py - by);
      else {
        d2 = perp * perp;
        side = sgn * perp;
      }
      if (d2 >= ro2) continue;
      const cov = d2 <= ri2 ? 256 : ((ro2 - d2) * inv) >> 16;
      let l = 128 + ((side * 128) / hw | 0);
      l = clampi(l, 0, 256);
      l = (l * (110 + ((face * 146) >> 8))) >> 8;
      const c = wood(clampi(l, 0, 255), dim);
      blend(fb, (y * W + x) * 3, c[0], c[1], c[2], cov);
    }
  }
}

const ACC = new Int32Array(W);

// one cell's water: the polygon the model kept, filled with a level surface, lighter at the top
function fillWater(st, fb, i) {
  const m = st.wn[i];
  if (m < 3) return;
  const nx = st.nx[i];
  const ny = st.ny[i];
  const lev = st.lev[i];
  const wx = st.wx;
  const wy = st.wy;
  const o = i * 6;
  let ymin = wy[o];
  let ymax = wy[o];
  for (let k = 1; k < m; k++) {
    if (wy[o + k] < ymin) ymin = wy[o + k];
    if (wy[o + k] > ymax) ymax = wy[o + k];
  }
  const ya = clampi((CYQ + ymin) >> 4, 0, H - 1);
  const yb = clampi((CYQ + ymax) >> 4, 0, H - 1);
  for (let y = ya; y <= yb; y++) {
    ACC.fill(0);
    let xlo = W;
    let xhi = -1;
    for (let sub = 0; sub < 2; sub++) {
      const yc = y * 16 + 4 + sub * 8 - CYQ;
      let xl = 1 << 20;
      let xr = -(1 << 20);
      for (let k = 0; k < m; k++) {
        const k2 = k + 1 < m ? k + 1 : 0;
        const y1 = wy[o + k];
        const y2 = wy[o + k2];
        if (y1 <= yc !== y2 <= yc) {
          const x = wx[o + k] + ((((wx[o + k2] - wx[o + k]) * (yc - y1)) / (y2 - y1)) | 0);
          if (x < xl) xl = x;
          if (x > xr) xr = x;
        }
      }
      if (xr < xl) continue;
      const a = CXQ + xl;
      const b = CXQ + xr;
      const pa = clampi(a >> 4, 0, W - 1);
      const pb = clampi(b >> 4, 0, W - 1);
      for (let x = pa; x <= pb; x++) {
        const l = a > x * 16 ? a : x * 16;
        const r = b < x * 16 + 16 ? b : x * 16 + 16;
        if (r > l) ACC[x] += r - l;
      }
      if (pa < xlo) xlo = pa;
      if (pb > xhi) xhi = pb;
    }
    const py = y * 16 + 8 - CYQ;
    for (let x = xlo; x <= xhi; x++) {
      if (ACC[x] === 0) continue;
      const px = x * 16 + 8 - CXQ;
      let depth = (nx * px + ny * py - lev) >> 10;
      depth = depth < 0 ? 0 : depth;
      let r;
      let g;
      let b;
      if (depth < 20) {
        const a = (depth * 256 / 20) | 0;
        r = WAT_S[0] + (((WAT_M[0] - WAT_S[0]) * a) >> 8);
        g = WAT_S[1] + (((WAT_M[1] - WAT_S[1]) * a) >> 8);
        b = WAT_S[2] + (((WAT_M[2] - WAT_S[2]) * a) >> 8);
      } else {
        const a = clampi(((depth - 20) * 256 / 64) | 0, 0, 256);
        r = WAT_M[0] + (((WAT_D[0] - WAT_M[0]) * a) >> 8);
        g = WAT_M[1] + (((WAT_D[1] - WAT_M[1]) * a) >> 8);
        b = WAT_M[2] + (((WAT_D[2] - WAT_M[2]) * a) >> 8);
      }
      blend(fb, (y * W + x) * 3, r, g, b, clampi(ACC[x] * 16, 0, 256));
    }
  }
}

// the wheel: the pit's shadow, the back ring, spokes, then the water, the floors and boards of the cells, the hub
function wheel(st, fb) {
  const N = st.N;
  for (let y = 44; y < 100; y++)
    for (let x = 4; x < 60; x++) {
      const dx = x * 16 + 8 - CXQ;
      const dy = y * 16 + 8 - CYQ;
      if (dx * dx + dy * dy < 168100) blend(fb, (y * W + x) * 3, 2, 4, 9, 150);
    }
  rim(fb, 410, 458, 150);
  for (let k = 0; k < 8; k++) {
    const a = (st.th + (k << 29)) >>> 0;
    const ex = CXQ - ((st.ri * sinI(a)) >> 14);
    const ey = CYQ - ((st.ri * cosI(a)) >> 14);
    segment(fb, CXQ, CYQ, ex, ey, 14, 96);
  }
  const bw = 20 - ((((N - 6) * 6) / 14) | 0);
  for (let i = 0; i < N; i++) fillWater(st, fb, i);
  for (let i = 0; i < N; i++) {
    const j = i + 1 < N ? i + 1 : 0;
    segment(fb, CXQ + st.ix[i], CYQ + st.iy[i], CXQ + st.ix[j], CYQ + st.iy[j], bw - 2, 200);
  }
  for (let i = 0; i < N; i++) segment(fb, CXQ + st.tx[i], CYQ + st.ty[i], CXQ + st.ix[i], CYQ + st.iy[i], bw, 256);
  rim(fb, 0, 76, 256);
  const rs = 76 + ((st.mill * 84) >> 10);
  if (st.mill > 32) {
    const o2 = (rs + 8) * (rs + 8);
    for (let y = clampi((CYQ - rs - 8) >> 4, 0, H - 1); y <= clampi((CYQ + rs + 8) >> 4, 0, H - 1); y++)
      for (let x = clampi((CXQ - rs - 8) >> 4, 0, W - 1); x <= clampi((CXQ + rs + 8) >> 4, 0, W - 1); x++) {
        const dx = x * 16 + 8 - CXQ;
        const dy = y * 16 + 8 - CYQ;
        const d2 = dx * dx + dy * dy;
        if (d2 >= o2) continue;
        const d = isqrt(d2) || 1;
        const nl = ((dx * 110 - dy * 230) / d) | 0;
        let l = 150 + (((nl * d) / rs | 0) >> 1);
        const cov = d > rs ? 256 - (((d - rs) * 256) >> 3) : 256;
        l = clampi(l, 60, 255);
        blend(fb, (y * W + x) * 3, (l * 120) >> 8, (l * 126) >> 8, (l * 136) >> 8, cov);
      }
    for (let k = 0; k < 3; k++) {
      const a = (st.th + k * 1431655765) >>> 0;
      disc(fb, (CXQ - ((rs * 5 * sinI(a)) >> 17)) * 16, (CYQ - ((rs * 5 * cosI(a)) >> 17)) * 16, 300, [20, 24, 32], 230, false);
    }
  }
}

// the flume, its gate and the stream
function stream(st, fb) {
  const t2 = st.c2 >>> 22;
  const sl2 = (st.sl * st.sl) >> 10;
  const wq = (sl2 * st.fq) >> 10;
  if (st.qstep <= 0) return;
  const hw = 220 + ((wq * 420) >> 10);
  for (let k = 0; k <= 12; k++) {
    const u = (k << 8) / 12 | 0;
    const x8 = 18 * 256 + ((u * 4 * 256) >> 8);
    const y8 = 35 * 256 + ((u * u * 11 * 256) >> 16);
    const r8 = hw - (k * 8);
    disc(fb, x8, y8, r8 + 90, WAT_M, 256, false);
    disc(fb, x8, y8, r8, WAT_S, 220, false);
    const band = (COS[(k * 83 - (t2 << 3)) & 1023] >> 8) + 64;
    if (band > 0) disc(fb, x8, y8, r8 >> 1, [255, 255, 255], band, true);
  }
}

// wall, lantern light, posts, flume, pool: everything behind the wheel
function scenery(st, fb) {
  const t2 = st.c2 >>> 22;
  const flick = 230 + (COS[st.c3 >>> 22] >> 10);
  for (let y = 0; y < H; y++) {
    const course = ((y + 4) / 10) | 0;
    const ry = (y + 4) % 10;
    const off = (course * 13) % 29;
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      const jx = (x + off) % 29;
      const mortar = ry < 2 || jx < 2;
      const bid = (course * 7 + (((x + off) / 29) | 0) * 5) & 7;
      const k = mortar ? 130 : 226 + bid * 6;
      const dx = x - 54;
      const dy = y - 15;
      const d2 = dx * dx + dy * dy;
      let wr = 0;
      let wg = 0;
      let wb = 0;
      if (d2 < 1764) {
        let a = (((1764 - d2) * 256) / 1764) | 0;
        a = (((a * a) >> 8) * flick) >> 8;
        wr = (96 * a) >> 8;
        wg = (54 * a) >> 8;
        wb = (16 * a) >> 8;
      }
      fb[p] = ((WALL[0] * k) >> 8) + wr;
      fb[p + 1] = ((WALL[1] * k) >> 8) + wg;
      fb[p + 2] = ((WALL[2] * k) >> 8) + wb;
    }
  }

  // the pool and the tail race: the ripples run to the right
  for (let y = PY0; y < H; y++) {
    const t = clampi(y - PY0, 0, 29);
    const pr = 14 - ((8 * t) / 29 | 0);
    const pg = 76 - ((46 * t) / 29 | 0);
    const pb = 104 - ((56 * t) / 29 | 0);
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      const ph = (x * 23 + y * 61 - (t2 << 2)) & 1023;
      const ph2 = (x * 41 - y * 29 - (t2 << 1) * 3) & 1023;
      const rip = COS[ph] + (COS[ph2] >> 1);
      const k = 256 + (rip >> 8);
      let r = (pr * k) >> 8;
      let g = (pg * k) >> 8;
      let b = (pb * k) >> 8;
      if (rip > 22500) {
        r += 80;
        g += 70;
        b += 60;
      }
      if (y === PY0) {
        r = 170;
        g = 236;
        b = 248;
      }
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }

  // the lantern on its bracket
  plank(fb, 50, 6, 62, 7);
  plank(fb, 55, 8, 55, 11);
  plank(fb, 53, 12, 57, 12);
  plank(fb, 53, 19, 57, 19);
  for (let y = 13; y < 19; y++)
    for (let x = 53; x <= 57; x++) {
      const p = (y * W + x) * 3;
      const e = x === 53 || x === 57 ? 150 : 256;
      fb[p] = (255 * e * flick) >> 16;
      fb[p + 1] = (204 * e * flick) >> 16;
      fb[p + 2] = (118 * e * flick) >> 16;
    }

  // the posts, and the flume on its trestle with the gate and the water in it
  plank(fb, 0, 38, 3, PY0);
  plank(fb, 61, 0, 63, PY0);
  const gap = 1 + ((st.sl * 5) >> 10);
  const up = 28 + ((st.sl * 5) >> 10) - ((st.fq - 1024) >> 8);
  for (let x = 0; x < 19; x++) {
    const top = x < 10 ? clampi(up, 24, 34) : 35 - gap;
    for (let y = top; y <= 35; y++) {
      const p = (y * W + x) * 3;
      const d = y - top;
      const wob = (COS[(x * 61 + (t2 << 3)) & 1023] >> 13);
      const surf = d === 0 || (d === 1 && wob > 0);
      const c = surf ? WAT_S : d < 3 ? WAT_M : WAT_D;
      fb[p] = c[0];
      fb[p + 1] = c[1];
      fb[p + 2] = c[2];
    }
  }
  plank(fb, 0, 36, 19, 37);
  plank(fb, 9, 20, 10, 35 - gap);
  plank(fb, 7, 18, 12, 19);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  scenery(st, fb);
  wheel(st, fb);
  stream(st, fb);

  // droplets with a short trail, and the foam where they land
  for (let k = 0; k < st.np; k++) {
    disc(fb, st.px[k] - st.pvx[k] * 3, st.py[k] - st.pvy[k] * 3, 300, WAT_M, 170, false);
    disc(fb, st.px[k], st.py[k], 460, WAT_S, 256, false);
  }
  for (let f = 0; f < st.nf; f++) disc(fb, st.fx[f], PY0 * 256, 300 + st.fa[f] * 22, WAT_S, 256 - st.fa[f] * 8, true);
  for (let y = 0; y < H; y++) {
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
}
