// ===== Patternflow pattern =====
// Title:   Repose
// Family:  photoelasticity
// Idea:    Clear plastic discs poured one by one onto the top of four staggered shelves pile into a heap on each, every heap sliding when it grows past its angle and spilling its edge onto the shelf below, and seen between crossed polarisers only the discs that carry weight light up, in interference colour along the paths the weight takes to the shelf.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: photoelastic disc experiments on granular force chains (Dantu 1957, Behringer's group from the 1990s) and the angle of repose of a heap built from a point source; Flamant's point load on an elastic half plane for the stress round each contact; original code, pattern round 487.
// Round:   487
// ===============================
// @matrix 64x128
// @knobs Mix=-1..1, Orders=0..4, Pour=-1..1, Friction=-1..1
//
// Knob 1: Mix. How the discs differ in size. At -1 every disc is 3 LEDs across the radius, so the heaps settle into a honeycomb and the weight runs down its lines in straight bright rods; at the opening half the discs are small and half large, the mix the experiments use, and the chains branch; at 1 the sizes spread from 2 to 4 LEDs and the heaps are a jumble with a few strong crooked chains. Turning it swells or shrinks the discs already lying there, and the heaps shift.
// Knob 2: Orders. How many fringe orders the load raises, as if the discs were thicker or the plastic softer. At 0 only the most loaded contacts reach a first-order grey and white; at the opening a loaded disc is white and yellow with red and blue rings at its contacts; at 4 the chains show four orders of colour and the rings crowd.
// Knob 3: Pour. How fast the discs come. At -1 one disc every second and a half at the same place by the wall; at the opening one about every half second, the pour wandering along the top shelf; at 1 a stream, seven a second, spread over the whole shelf, and the cascade runs all the time.
// Knob 4: Friction. How rough the plastic is. At -1 the discs roll and slide, the heaps are low and the pour runs straight through to the bottom; at the opening the heaps stand at about twenty degrees; at 1 they stand steep, arch over gaps and hold discs on the shelf lips until a slide knocks them off.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const SUB = 3; // sub-steps of the discs a step
const N = 160; // discs
const SL = 6; // contacts a disc remembers, those with discs of higher number
const RL = 10; // contacts a disc draws
const ONE = 65536; // an LED in positions, Q16
const OFFY = 1073741823; // where a disc out of play sits, so it sorts last
const G = 185; // gravity, Q16 LED a sub-step squared, about 90 LEDs a second squared
const KN = 1515; // normal stiffness over a 3 LED disc's mass, Q12 a sub-step squared
const CN = 1600; // normal damping
const KT = 761; // tangential stiffness
const CT = 427; // tangential damping
const CR = 341; // rolling damping
const VCAP = 53333; // fastest a disc moves, Q16 LED a sub-step
const VFAST = 8000; // faster than this, about 22 LEDs a second, a disc is drawn whole
const NEAR = 4096; // a sixteenth of an LED: closer than this a contact is remembered
const RMAXR = 311296; // the largest radius Mix gives, 4.75 LEDs
const PRE = 300; // steps run before the first frame
const NM = 384; // fringe colours, 64 to an order
const SOFT = 48; // softening of the point load, 16ths of an LED squared
const FCAP = 16000; // largest force drawn
const FMIN = 43; // smallest force a fading contact keeps
const FDRAW = 150; // smallest force drawn, about four fifths of a disc's weight
// shelves: surface row, left end, right end, in LEDs
const SHY = [34, 66, 98, 126];
const SHA = [0, 17, 0, 17];
const SHB = [47, 64, 47, 64];
const NSH = 4;
// steps between two discs of the pour, by Pour in eighths
const INTV = [100, 70, 50, 36, 26, 19, 14, 10, 7];

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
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

// the interference colour of white light at each retardation, 64ths of an
// order: each channel the mean of sin squared over three wavelengths
const LAM = [680, 640, 610, 575, 545, 515, 485, 455, 425];
const MLR = new Uint8Array(NM);
const MLG = new Uint8Array(NM);
const MLB = new Uint8Array(NM);
for (let i = 0; i < NM; i++) {
  const ch = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let l = 0; l < 3; l++) {
      const a = (((i * 32 * 550) / LAM[c * 3 + l]) | 0) & 4095;
      const v = SIN[a];
      s += (v * v) >> 14;
    }
    ch[c] = (((s / 3) | 0) * 236) >> 14;
  }
  // what the panel would not light stays black, so a faint grey never flickers
  const top = ch[0] > ch[1] ? (ch[0] > ch[2] ? ch[0] : ch[2]) : ch[1] > ch[2] ? ch[1] : ch[2];
  MLR[i] = top < 20 ? 0 : ch[0];
  MLG[i] = top < 20 ? 0 : ch[1];
  MLB[i] = top < 20 ? 0 : ch[2];
}

// 2^20 over a squared distance, by the distance squared in quarters
const RECIP = new Uint16Array(4400);
for (let k = 0; k < 4400; k++) {
  const d = 4 * k + 2 < SOFT ? SOFT : 4 * k + 2;
  RECIP[k] = (1048576 / d) | 0;
}

// the same root by Newton's method from a guess at or above it, for a
// distance that is close to the guess
function rootFrom(n, x) {
  let y = (x + ((n / x) | 0)) >> 1;
  while (y < x) {
    x = y;
    y = (x + ((n / x) | 0)) >> 1;
  }
  return x;
}


const FB = new Uint8Array(W * H * 3);
// the LEDs drawn this frame, so that only they are sent and cleared after
const TLN = 8192;
const TL = new Uint16Array(TLN);
let tn = 0;
// a disc's contacts as drawn: inward normal, Q12, and force
const RX = new Int32Array(N * RL);
const RY = new Int32Array(N * RL);
const RF = new Int32Array(N * RL);
const RC = new Int32Array(N);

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
  const z = (n) => new Int32Array(n);
  return {
    init: false,
    seed: 1,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    x: z(N),
    y: z(N),
    vx: z(N),
    vy: z(N),
    w: z(N), // spin, as the speed of the rim, Q16 LED a sub-step
    r: z(N),
    u: z(N), // where the disc sits in the size mix, 0..4095
    on: z(N),
    im: z(N), // a 3 LED disc's mass over this one's, Q12
    fx: z(N),
    fy: z(N),
    dw: z(N),
    sxi: z(N), // the shelf contact's tangential spring
    sfs: z(N), // and its force as drawn
    wfs: z(N), // the wall's
    wsg: z(N), // which wall, -1 or 1
    lfs: z(N), // a shelf lip's
    lnx: z(N),
    lny: z(N),
    sfd: z(N), // the three forces as shown, which move only by an eighth
    wfd: z(N),
    lfd: z(N),
    sx: z(N), // where the disc is shown, 16ths of an LED, which moves only by an eighth of an LED
    sy: z(N),
    ord: z(N), // discs by height
    // contacts remembered, now (a) and being built (b): partner + 1, tangential spring, force smoothed and as shown
    pa: z(N * SL),
    xa: z(N * SL),
    fa: z(N * SL),
    da: z(N * SL),
    ua: z(N * SL), // the normal as shown
    va: z(N * SL),
    ca: z(N),
    pb: z(N * SL),
    xb: z(N * SL),
    fb: z(N * SL),
    db: z(N * SL),
    ub: z(N * SL),
    vb: z(N * SL),
    cb: z(N),
    pwait: 0,
    px: 10 * ONE,
    ptx: 10 * ONE,
    pt: 0,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a disc's radius from Mix and its place in the mix, Q16
function radiusOf(st, u) {
  const k = st.k1;
  const sp = (u & 2048) !== 0 ? 1 : -1;
  const c = (u & 2047) - 1024;
  let a;
  let b;
  if (k <= 0) {
    a = ((k + 4096) * 32768) >> 12;
    b = 0;
  } else {
    a = 32768 + ((k * 8192) >> 12);
    b = (k * 36045) >> 12;
  }
  return 229376 + sp * a + ((c * b) >> 10);
}

function massOf(st, i) {
  const r8 = st.r[i] >> 8;
  const t = ((768 * 4096) / r8) | 0;
  st.im[i] = ((t * 768) / r8) | 0;
}

function intervalOf(st) {
  const v = st.k3 + 4096;
  const i = v >> 10;
  if (i >= 8) return INTV[8];
  return INTV[i] + (((INTV[i + 1] - INTV[i]) * (v & 1023)) >> 10);
}

function spawn(st, i, x, y) {
  st.on[i] = 1;
  st.u[i] = next(st) & 4095;
  st.r[i] = radiusOf(st, st.u[i]);
  massOf(st, i);
  st.x[i] = x;
  st.y[i] = y;
  st.vx[i] = 0;
  st.vy[i] = 0;
  st.w[i] = 0;
  st.sxi[i] = 0;
  st.sfs[i] = 0;
  st.wfs[i] = 0;
  st.lfs[i] = 0;
  st.sfd[i] = 0;
  st.wfd[i] = 0;
  st.lfd[i] = 0;
  st.sx[i] = x >> 12;
  st.sy[i] = y >> 12;
  st.ca[i] = 0;
}

function retire(st, i) {
  st.on[i] = 0;
  st.y[i] = OFFY;
  st.x[i] = 0;
  st.vx[i] = 0;
  st.vy[i] = 0;
  st.ca[i] = 0;
}

// a force as shown follows the smoothed one only when it has moved by an
// eighth, so a heap that hums under the pour keeps its colours
function shown(fs, fd) {
  const h = (fd >> 3) + 2;
  return fs - fd > h || fd - fs > h ? fs : fd;
}

// and a contact's direction as shown moves only by about two degrees
function keepNormal(st, q, nx, ny, ux, uy) {
  if (nx - ux > 160 || ux - nx > 160 || ny - uy > 160 || uy - ny > 160) {
    ux = nx;
    uy = ny;
  }
  st.ub[q] = ux;
  st.vb[q] = uy;
}

// a contact a hair apart keeps its slot and lets its force fade, so two
// discs that tick against each other under the pour do not blink
function fade(st, i, j, nx, ny) {
  const base = i * SL;
  const na = st.ca[i];
  for (let s = 0; s < na; s++) {
    if (st.pa[base + s] !== j + 1) continue;
    let fs = st.fa[base + s];
    fs -= fs >> 3;
    const fd = shown(fs, st.da[base + s]);
    if (fd < FMIN) return;
    const nb = st.cb[i];
    if (nb < SL) {
      const q = base + nb;
      st.pb[q] = j + 1;
      st.xb[q] = 0;
      st.fb[q] = fs;
      st.db[q] = fd;
      keepNormal(st, q, nx, ny, st.ua[base + s], st.va[base + s]);
      st.cb[i] = nb + 1;
    }
    return;
  }
}

function pair(st, i, j, mu, mur) {
  const dx = st.x[j] - st.x[i];
  const dy = st.y[j] - st.y[i];
  const rr = st.r[i] + st.r[j] + NEAR;
  if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) return;
  const dxq = dx >> 5;
  const dyq = dy >> 5;
  const nq = rr >> 5;
  const d2 = dxq * dxq + dyq * dyq;
  if (d2 >= nq * nq) return;
  let dist = d2 > 0 ? rootFrom(d2, nq) : 0;
  if (dist < 1) dist = 1;
  const nx = ((dxq * 4096) / dist) | 0;
  const ny = ((dyq * 4096) / dist) | 0;
  const rrq = (st.r[i] + st.r[j]) >> 5;
  if (dist >= rrq) {
    fade(st, i, j, nx, ny);
    return;
  }
  const ov = (rrq - dist) << 5;
  const rvx = st.vx[j] - st.vx[i];
  const rvy = st.vy[j] - st.vy[i];
  const vn = (rvx * nx + rvy * ny) >> 12;
  let f = ((KN * ov) >> 12) - ((CN * vn) >> 12);
  if (f < 0) f = 0;
  else if (f > 65535) f = 65535;
  const vt = ((rvy * nx - rvx * ny) >> 12) - (st.w[i] + st.w[j]);
  let xi = 0;
  let fs = 0;
  let fd = 0;
  let ux = nx;
  let uy = ny;
  const base = i * SL;
  const na = st.ca[i];
  for (let s = 0; s < na; s++) {
    if (st.pa[base + s] === j + 1) {
      xi = st.xa[base + s];
      fs = st.fa[base + s];
      fd = st.da[base + s];
      ux = st.ua[base + s];
      uy = st.va[base + s];
      break;
    }
  }
  xi += vt;
  let ft = -((KT * xi) >> 12) - ((CT * vt) >> 12);
  const lim = (mu * f) >> 12;
  if (ft > lim) {
    ft = lim;
    xi = -(((lim * 4096) / KT) | 0);
  } else if (ft < -lim) {
    ft = -lim;
    xi = ((lim * 4096) / KT) | 0;
  }
  fs += (f - fs) >> 4;
  fd = shown(fs, fd);
  const nb = st.cb[i];
  if (nb < SL) {
    const q = base + nb;
    st.pb[q] = j + 1;
    st.xb[q] = xi;
    st.fb[q] = fs;
    st.db[q] = fd;
    keepNormal(st, q, nx, ny, ux, uy);
    st.cb[i] = nb + 1;
  }
  const ex = (f * nx - ft * ny) >> 12;
  const ey = (f * ny + ft * nx) >> 12;
  st.fx[j] += ex;
  st.fy[j] += ey;
  st.fx[i] -= ex;
  st.fy[i] -= ey;
  let mr = -(((st.w[i] - st.w[j]) * CR) >> 12);
  const ml = (mur * f) >> 12;
  if (mr > ml) mr = ml;
  else if (mr < -ml) mr = -ml;
  st.dw[i] += mr - ft;
  st.dw[j] -= mr + ft;
}

// the shelves, the lips and the side walls on disc i
function bounds(st, i, mu, mur) {
  const x = st.x[i];
  const y = st.y[i];
  const r = st.r[i];
  let shelf = false;
  let lip = false;
  // only the first shelf below the disc's middle can hold it
  let s0 = 0;
  while (s0 < NSH && y >= SHY[s0] * ONE) s0++;
  for (let s = s0; s < s0 + 1 && s < NSH; s++) {
    const sy = SHY[s] * ONE;
    const ov = y + r - sy;
    if (ov <= 0) continue;
    const a = SHA[s] * ONE;
    const b = SHB[s] * ONE;
    if (x >= a && x <= b) {
      let f = ((KN * ov) >> 12) + ((CN * st.vy[i]) >> 12);
      if (f < 0) f = 0;
      else if (f > 65535) f = 65535;
      const vt = st.vx[i] - st.w[i];
      let xi = st.sxi[i] + vt;
      let ft = -((KT * xi) >> 12) - ((CT * vt) >> 12);
      const lim = (mu * f) >> 12;
      if (ft > lim) {
        ft = lim;
        xi = -(((lim * 4096) / KT) | 0);
      } else if (ft < -lim) {
        ft = -lim;
        xi = ((lim * 4096) / KT) | 0;
      }
      st.sxi[i] = xi;
      st.fy[i] -= f;
      st.fx[i] += ft;
      let mr = -((st.w[i] * CR) >> 12);
      const ml = (mur * f) >> 12;
      if (mr > ml) mr = ml;
      else if (mr < -ml) mr = -ml;
      st.dw[i] += mr - ft;
      st.sfs[i] += (f - st.sfs[i]) >> 4;
      st.sfd[i] = shown(st.sfs[i], st.sfd[i]);
      shelf = true;
    } else {
      const cx = x < a ? a : b;
      const ddx = (cx - x) >> 5;
      const ddy = (sy - y) >> 5;
      const q = ddx * ddx + ddy * ddy;
      const rq = r >> 5;
      if (q >= rq * rq) continue;
      let dist = q > 0 ? rootFrom(q, rq) : 0;
      if (dist < 1) dist = 1;
      const nx = ((ddx * 4096) / dist) | 0;
      const ny = ((ddy * 4096) / dist) | 0;
      const vn = (st.vx[i] * nx + st.vy[i] * ny) >> 12;
      let f = ((KN * ((rq - dist) << 5)) >> 12) + ((CN * vn) >> 12);
      if (f < 0) f = 0;
      else if (f > 65535) f = 65535;
      st.fx[i] -= (f * nx) >> 12;
      st.fy[i] -= (f * ny) >> 12;
      st.lfs[i] += (f - st.lfs[i]) >> 4;
      st.lfd[i] = shown(st.lfs[i], st.lfd[i]);
      st.lnx[i] = nx;
      st.lny[i] = ny;
      lip = true;
    }
  }
  if (!shelf) {
    st.sxi[i] = 0;
    st.sfs[i] = 0;
    st.sfd[i] = 0;
  }
  if (!lip) {
    st.lfs[i] = 0;
    st.lfd[i] = 0;
  }
  let wall = 0;
  if (x - r < 0) {
    let f = ((KN * (r - x)) >> 12) - ((CN * st.vx[i]) >> 12);
    if (f < 0) f = 0;
    else if (f > 65535) f = 65535;
    st.fx[i] += f;
    st.wfs[i] += (f - st.wfs[i]) >> 4;
    st.wfd[i] = shown(st.wfs[i], st.wfd[i]);
    st.wsg[i] = -1;
    wall = 1;
  } else if (x + r > W * ONE) {
    let f = ((KN * (x + r - W * ONE)) >> 12) + ((CN * st.vx[i]) >> 12);
    if (f < 0) f = 0;
    else if (f > 65535) f = 65535;
    st.fx[i] -= f;
    st.wfs[i] += (f - st.wfs[i]) >> 4;
    st.wfd[i] = shown(st.wfs[i], st.wfd[i]);
    st.wsg[i] = 1;
    wall = 1;
  }
  if (!wall) {
    st.wfs[i] = 0;
    st.wfd[i] = 0;
  }
}

function substep(st, mu, mur) {
  const ord = st.ord;
  const y = st.y;
  for (let i = 1; i < N; i++) {
    const d = ord[i];
    const yd = y[d];
    let j = i - 1;
    while (j >= 0 && y[ord[j]] > yd) {
      ord[j + 1] = ord[j];
      j--;
    }
    ord[j + 1] = d;
  }
  st.fx.fill(0);
  st.fy.fill(0);
  st.dw.fill(0);
  st.cb.fill(0);
  for (let ii = 0; ii < N; ii++) {
    const a = ord[ii];
    if (st.on[a] === 0) break;
    const ra = st.r[a] + NEAR + RMAXR;
    for (let jj = ii + 1; jj < N; jj++) {
      const b = ord[jj];
      if (st.on[b] === 0) break;
      const dy = y[b] - y[a];
      if (dy >= ra) break;
      const rr = st.r[a] + st.r[b] + NEAR;
      const dx = st.x[b] - st.x[a];
      if (dy >= rr || dx >= rr || dx <= -rr) continue;
      if (a < b) pair(st, a, b, mu, mur);
      else pair(st, b, a, mu, mur);
    }
  }
  for (let i = 0; i < N; i++) {
    if (st.on[i] === 0) continue;
    bounds(st, i, mu, mur);
    const im = st.im[i];
    let fx = st.fx[i];
    let fy = st.fy[i];
    let dw = st.dw[i];
    if (fx > 131071) fx = 131071;
    else if (fx < -131071) fx = -131071;
    if (fy > 131071) fy = 131071;
    else if (fy < -131071) fy = -131071;
    if (dw > 65535) dw = 65535;
    else if (dw < -65535) dw = -65535;
    let vx = st.vx[i] + ((fx * im) >> 12);
    let vy = st.vy[i] + G + ((fy * im) >> 12);
    let w = st.w[i] + ((2 * dw * im) >> 12);
    vx -= vx >> 9;
    vy -= vy >> 9;
    w -= w >> 7;
    if (vx > VCAP) vx = VCAP;
    else if (vx < -VCAP) vx = -VCAP;
    if (vy > VCAP) vy = VCAP;
    else if (vy < -VCAP) vy = -VCAP;
    if (w > VCAP) w = VCAP;
    else if (w < -VCAP) w = -VCAP;
    st.vx[i] = vx;
    st.vy[i] = vy;
    st.w[i] = w;
    st.x[i] += vx;
    st.y[i] += vy;
    if (st.y[i] > (H + 10) * ONE || st.x[i] < -8 * ONE || st.x[i] > (W + 8) * ONE) retire(st, i);
  }
  let t = st.pa;
  st.pa = st.pb;
  st.pb = t;
  t = st.xa;
  st.xa = st.xb;
  st.xb = t;
  t = st.fa;
  st.fa = st.fb;
  st.fb = t;
  t = st.da;
  st.da = st.db;
  st.db = t;
  t = st.ua;
  st.ua = st.ub;
  st.ub = t;
  t = st.va;
  st.va = st.vb;
  st.vb = t;
  t = st.ca;
  st.ca = st.cb;
  st.cb = t;
}

function pour(st) {
  if (--st.pt <= 0) {
    const span = 1 + (((st.k3 + 4096) * 30) >> 13);
    st.ptx = 6 * ONE + rndInt(st, span * 16) * 4096;
    st.pt = 120 + rndInt(st, 180);
  }
  st.px += (st.ptx - st.px) >> 5;
  if (st.pwait > 0) {
    st.pwait--;
    return;
  }
  let free = -1;
  for (let i = 0; i < N; i++) {
    if (st.on[i] === 0) {
      free = i;
      break;
    }
  }
  if (free < 0) return;
  for (let i = 0; i < N; i++) {
    if (st.on[i] === 0) continue;
    if (st.y[i] < 4 * ONE && st.x[i] - st.px < 9 * ONE && st.px - st.x[i] < 9 * ONE) return;
  }
  const jit = (rndInt(st, 2049) - 1024) * 16;
  spawn(st, free, st.px + jit, -5 * ONE);
  st.vy[free] = 10667;
  const iv = intervalOf(st);
  st.pwait = iv + rndInt(st, (iv >> 1) + 1);
}

function step(st) {
  const k4 = st.k4;
  const mu = 2100 + ((k4 * 1700) >> 12);
  const mur = k4 <= 0 ? 0 : (k4 * 160) >> 12;
  for (let i = 0; i < N; i++) {
    if (st.on[i] === 0) continue;
    const tr = radiusOf(st, st.u[i]);
    const d = tr - st.r[i];
    if (d !== 0) {
      st.r[i] += d > 1024 ? 1024 : d < -1024 ? -1024 : d;
      massOf(st, i);
    }
  }
  pour(st);
  for (let s = 0; s < SUB; s++) substep(st, mu, mur);
  for (let i = 0; i < N; i++) {
    if (st.on[i] === 0) continue;
    const x4 = st.x[i] >> 12;
    const y4 = st.y[i] >> 12;
    if (x4 - st.sx[i] > 2 || st.sx[i] - x4 > 2) st.sx[i] = x4;
    if (y4 - st.sy[i] > 2 || st.sy[i] - y4 > 2) st.sy[i] = y4;
  }
}

// heaps laid against each shelf's wall, to settle before the first frame
function begin(st) {
  st.seed = rnd32() | 1;
  for (let i = 0; i < N; i++) {
    retire(st, i);
    st.ord[i] = i;
  }
  let n = 0;
  for (let s = 0; s < NSH; s++) {
    const left = SHA[s] === 0;
    for (let row = 0; row < 4; row++) {
      for (let c = 0; c < 5 - row; c++) {
        const off = (((c * 80 + row * 40 + 40) * ONE) / 10) | 0;
        const x = left ? off : W * ONE - off;
        const y = SHY[s] * ONE - ((((40 + row * 69) * ONE) / 10) | 0);
        spawn(st, n, x, y);
        n++;
      }
    }
  }
  st.pt = 0;
  st.pwait = 0;
  for (let s = 0; s < PRE; s++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function addContact(i, nx, ny, f) {
  const c = RC[i];
  if (c >= RL) return;
  const q = i * RL + c;
  RX[q] = nx;
  RY[q] = ny;
  // forces in the units of the sub-step, nine sixteenths of them in the units the colours were set in
  const g = (f * 9) >> 4;
  RF[q] = g > FCAP ? FCAP : g;
  RC[i] = c + 1;
}

const CX = new Int32Array(RL);
const CY = new Int32Array(RL);
// a disc's LEDs: offset from its middle, distance squared, place in the frame, and the two stresses
const PXO = new Int32Array(128);
const PYO = new Int32Array(128);
const PQ = new Int32Array(128);
const PO = new Int32Array(128);
const PH = new Int32Array(128);
const PS = new Int32Array(128);

function drawDisc(st, i, sc) {
  const cx = st.sx[i];
  const cy = st.sy[i];
  const r4 = st.r[i] >> 12;
  let xa = (cx - r4) >> 4;
  let xb = (cx + r4) >> 4;
  let ya = (cy - r4) >> 4;
  let yb = (cy + r4) >> 4;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  if (ya < 0) ya = 0;
  if (yb > H - 1) yb = H - 1;
  if (xa > xb || ya > yb) return;
  const rq = r4 * r4;
  // a disc in flight is a faint whole disc, one at rest a faint rim
  const sp = (st.vx[i] < 0 ? -st.vx[i] : st.vx[i]) + (st.vy[i] < 0 ? -st.vy[i] : st.vy[i]);
  const ri = r4 > 12 && sp < VFAST ? (r4 - 12) * (r4 - 12) : 0;
  const nc = RC[i];
  if (nc === 0) {
    // no load: only the rim, or the whole disc in flight
    for (let py = ya; py <= yb; py++) {
      const oy = py * 16 + 8 - cy;
      for (let px = xa; px <= xb; px++) {
        const ox = px * 16 + 8 - cx;
        const q = ox * ox + oy * oy;
        if (q > rq || q < ri) continue;
        const t = py * W + px;
        if (tn < TLN) TL[tn] = t;
        tn++;
        const o = t * 3;
        if (FB[o] < 30) FB[o] = 30;
        if (FB[o + 1] < 34) FB[o + 1] = 34;
        if (FB[o + 2] < 42) FB[o + 2] = 42;
      }
    }
    return;
  }
  const base = i * RL;
  for (let k = 0; k < nc; k++) {
    CX[k] = (RX[base + k] * r4) >> 12;
    CY[k] = (RY[base + k] * r4) >> 12;
  }
  // the LEDs inside the disc
  let np = 0;
  for (let py = ya; py <= yb; py++) {
    const oy = py * 16 + 8 - cy;
    for (let px = xa; px <= xb; px++) {
      const ox = px * 16 + 8 - cx;
      const q = ox * ox + oy * oy;
      if (q > rq) continue;
      PXO[np] = ox;
      PYO[np] = oy;
      PQ[np] = q;
      const t = py * W + px;
      if (tn < TLN) TL[tn] = t;
      tn++;
      PO[np] = t * 3;
      PH[np] = 0;
      PS[np] = 0;
      np++;
    }
  }
  // the half difference of the normal stresses and the shear, summed over
  // the contacts, each a point load on the rim
  for (let k = 0; k < nc; k++) {
    const rx = RX[base + k];
    const ry = RY[base + k];
    const f = RF[base + k];
    const kx = CX[k];
    const ky = CY[k];
    for (let p = 0; p < np; p++) {
      const vx = PXO[p] - kx;
      const vy = PYO[p] - ky;
      const dot = -((vx * rx + vy * ry) >> 12);
      if (dot <= 0) continue;
      const xx = vx * vx;
      const yy = vy * vy;
      let d2 = xx + yy;
      if (d2 > 17599) d2 = 17599;
      const rc = RECIP[d2 >> 2];
      const a = (f * ((dot * rc) >> 6)) >> 10;
      PH[p] += (a * (((xx - yy) * rc) >> 9)) >> 12;
      PS[p] += (a * ((vx * vy * rc) >> 8)) >> 12;
    }
  }
  for (let p = 0; p < np; p++) {
    let hx = PH[p];
    let sxy = PS[p];
    const q = PQ[p];
    // the largest shear, its size by max plus three eighths of min
    if (hx < 0) hx = -hx;
    if (sxy < 0) sxy = -sxy;
    const tau = hx > sxy ? hx + ((sxy * 3) >> 3) : sxy + ((hx * 3) >> 3);
    let n = (tau * sc) >> 12;
    if (n > NM - 1) n = NM - 1;
    let cr = MLR[n];
    let cg = MLG[n];
    let cb = MLB[n];
    if (q >= ri) {
      cr += 30;
      cg += 34;
      cb += 42;
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
    }
    const o = PO[p];
    if (cr > FB[o]) FB[o] = cr;
    if (cg > FB[o + 1]) FB[o + 1] = cg;
    if (cb > FB[o + 2]) FB[o + 2] = cb;
  }
}

function shelves() {
  for (let s = 0; s < NSH; s++) {
    for (let yy = SHY[s]; yy < SHY[s] + 2 && yy < H; yy++) {
      for (let x = SHA[s]; x < SHB[s]; x++) {
        const t = yy * W + x;
        if (tn < TLN) TL[tn] = t;
        tn++;
        const o = t * 3;
        FB[o] = 40;
        FB[o + 1] = 38;
        FB[o + 2] = 46;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  tn = 0;
  shelves();
  RC.fill(0);
  for (let i = 0; i < N; i++) {
    if (st.on[i] === 0) continue;
    const base = i * SL;
    for (let s = 0; s < st.ca[i]; s++) {
      const f = st.da[base + s];
      if (f < FDRAW) continue;
      const j = st.pa[base + s] - 1;
      addContact(i, st.ua[base + s], st.va[base + s], f);
      addContact(j, -st.ua[base + s], -st.va[base + s], f);
    }
    if (st.sfd[i] >= FDRAW) addContact(i, 0, 4096, st.sfd[i]);
    if (st.wfd[i] >= FDRAW) addContact(i, st.wsg[i] * 4096, 0, st.wfd[i]);
    if (st.lfd[i] >= FDRAW) addContact(i, st.lnx[i], st.lny[i], st.lfd[i]);
  }
  const sc = 128 + ((st.k2 * 5) >> 4);
  for (let i = 0; i < N; i++) if (st.on[i] !== 0) drawDisc(st, i, sc);
  if (tn > TLN) {
    // more LEDs than the list holds: send the whole frame
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        display.setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
      }
    }
    FB.fill(0);
    return;
  }
  // the frame starts dark, so only the LEDs drawn are sent, then cleared for the next
  for (let k = 0; k < tn; k++) {
    const t = TL[k];
    const o = t * 3;
    display.setPixel(t & (W - 1), t >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  for (let k = 0; k < tn; k++) {
    const o = TL[k] * 3;
    FB[o] = 0;
    FB[o + 1] = 0;
    FB[o + 2] = 0;
  }
}
