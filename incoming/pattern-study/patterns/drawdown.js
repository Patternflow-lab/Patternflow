// ===== Patternflow pattern =====
// Title:   Drawdown
// Family:  drawdown
// Idea:    Coloured sand pours from moving spouts and each colour lays the shape of the hills it builds down as one band, and when the floor opens the sand leaves through a hole in a funnel that drags every band down into nested V's, so the panel is a record of all the pouring and all the draining, written on top while it is eaten from below.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 433; the drain is the kinematic model of granular flow (Nedderman and Tüzün, 1979)
// Round:   433
// ===============================
// @matrix 64x128
// @knobs Repose=-1..1, Spouts=1..4, Outlet=-1..1, Sway=0..1
//
// Knob 1: Repose. The steepest slope the sand holds before it slides, flat terraces at -1 and steep peaks at 1, so every band is a long low wave or a row of sharp chevrons.
// Knob 2: Spouts. How many streams pour at once, each in its own lane, from one tall cone to four small hills side by side.
// Knob 3: Outlet. How wide the hole is, a narrow chimney that slowly pulls the middle of every band into a deep thin V at -1 and a broad bowl that lets the sand out more than twice as fast and lowers the bands almost flat at 1.
// Knob 4: Sway. How the spouts move, standing still for half a minute at 0 so the bands nest as cones, and sweeping their lanes at 1 so the bands lie in waves.

const W = 64;
const H = 128;
const MAXL = 40; // bands kept
const TOPQ = 127 * 256; // the highest a band's top may stand, 1/256 LED
const ROWS = 34; // drain table rows, 4 LEDs apart
const NC = 10; // colours
const HUES = 9; // rose round to violet
const CREAM = 9; // off the wheel
const RATE = 18432; // sand poured a second, all spouts together, 1/256 LED^2 (72 LED^2)
const DMAX = 38400; // the drain when fully open, 1/256 LED^2 a second (150 LED^2)
const FALL = 30720; // how fast a stream falls, 1/256 LED a second (120 LEDs)
const WARM = 1500; // steps of 1/30 s run before the first frame

// the sand, brightest channel about 250; a dark orange would read brown on the panel
const PAL = [
  250, 46, 118, // rose
  255, 84, 56, // coral
  255, 142, 24, // tangerine
  250, 222, 50, // lemon
  138, 232, 44, // lime
  40, 226, 150, // mint
  24, 196, 228, // turquoise
  52, 96, 255, // cobalt
  150, 66, 250, // violet
  236, 226, 206, // cream
];

// sine in Q14, 1024 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(1024);
{
  const ONE = 16777216;
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353590) / 256); // pi/2 in Q24
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / ONE) + 512) / 1024);
  }
  for (let j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
  for (let j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
}

// exp(-j/64) in Q15 for j = 0..1023, by integer steps in Q24
const EXPN = new Int32Array(1024);
{
  let v = 1 << 24;
  for (let j = 0; j < 1024; j++) {
    EXPN[j] = v >> 9;
    v = Math.floor((v * 64520) / 65536); // times exp(-1/64)
  }
}

// a fixed grain for the sand, 196..255, from an integer hash
const GRAIN = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  let h = Math.imul(i + 1, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  GRAIN[i] = 196 + (((h >>> 8) & 255) * 60 >> 8);
}
// the streams' grain, 64 steps of soft value noise
const NOISE = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  let h = Math.imul(i + 77, 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  NOISE[i] = (h >>> 24) & 255;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndInt = (n) => (((rnd32() >>> 16) * n) >>> 16); // 0..n-1, n up to 65536

function newState() {
  const st = {
    t: 0,
    n: 1,
    T: new Uint16Array(MAXL * W), // the top of band k at column i is T[k * W + i]
    col: new Uint8Array(MAXL),
    tmp: new Int32Array(W),
    mix: new Int32Array(W),
    E0: new Int32Array(MAXL), // the band tops a quarter LED left of the column
    E1: new Int32Array(MAXL), // and a quarter LED right
    PT: new Int32Array(ROWS * W), // the drain: share of the flow left of each column's right edge, Q16
    G: new Int32Array(W),
    tabX: -1,
    tabB: -1,
    sx: new Int32Array(4), // spout centres, 1/256 LED
    tx: new Int32Array(4),
    retarget: new Uint32Array(4),
    on: new Uint8Array(4),
    toggle: new Uint32Array(4),
    front: new Int32Array(4), // how far the stream's head has fallen from the top, 1/256 LED
    tail: new Int32Array(4), // how far its tail has fallen, once it is shut
    color: 0,
    hue: 0, // where the walk round the wheel stands; cream is off the wheel
    dir: 1,
    next: 0,
    // a colour change falls down the streams before it reaches the sand
    pending: -1,
    pfront: 0,
    phase: 0,
    drain: 0,
    sliding: 0,
    w1: 0,
    w2: 0,
    flow: 0,
    frame: 0,
    boost: 1,
    warm: false,
    k1: 0,
    nsp: 2,
    k3: 0,
    k4: 245,
  };
  st.color = rndInt(HUES);
  st.hue = st.color;
  st.col[0] = st.color;
  for (let s = 0; s < 4; s++) {
    st.sx[s] = (8 + rndInt(48)) << 8;
    st.tx[s] = st.sx[s];
    st.retarget[s] = 0;
    st.on[s] = 1;
    st.toggle[s] = (6000 + rndInt(16000)) * 1000;
    st.front[s] = 0;
    st.tail[s] = 0;
  }
  st.next = (1200 + rndInt(3300)) * 1000;
  st.w1 = rnd32();
  st.w2 = rnd32();
  return st;
}

// the drain's flow at every height for the hole at xc (1/256 LED) and spread B (1/256 LED)
function buildTable(st, xc, B) {
  const G = st.G;
  for (let zb = 0; zb < ROWS; zb++) {
    const s2 = B * (zb * 4 + 2); // the spread squared, 1/256 LED^2
    const inv = Math.floor(33554432 / s2);
    const lim = s2 * 32;
    let S = 0;
    for (let i = 0; i < W; i++) {
      const dx = (i * 256 + 128 - xc) >> 4;
      const dsq = dx * dx;
      const g = dsq >= lim ? 0 : EXPN[(dsq * inv) >>> 20];
      G[i] = g;
      S += g;
    }
    const invS = Math.floor(2147483648 / S);
    let cum = 0;
    for (let i = 0; i < W; i++) {
      cum += Math.floor((G[i] * invS) / 32768);
      st.PT[zb * W + i] = cum;
    }
  }
}

function surfaceDepth(st, x) {
  let i = x >> 8;
  if (i < 0) i = 0;
  if (i > W - 1) i = W - 1;
  return H * 256 - st.T[(st.n - 1) * W + i];
}

// the surface slides wherever it is steeper than m, moving (excess >> sh) a pair a sweep; the slide
// takes sand from whatever band lies at the crest and lays it down the slope as the top band
function relax(st, m, sh) {
  const T = st.T;
  const top = (st.n - 1) * W;
  let most = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let q = 0; q < W - 1; q++) {
      const i = pass === 0 ? q : W - 2 - q;
      const a = T[top + i];
      const b = T[top + i + 1];
      const d = a - b;
      let from = -1;
      let mv = 0;
      if (d > m) {
        mv = (d - m) >> sh;
        from = i;
      } else if (-d > m) {
        mv = (-d - m) >> sh;
        from = i + 1;
      }
      if (mv <= 0) continue;
      const to = from === i ? i + 1 : i;
      const h = T[top + from] - mv;
      T[top + from] = h;
      T[top + to] += mv;
      for (let k = top - W; k >= 0; k -= W) {
        if (T[k + from] <= h) break;
        T[k + from] = h;
      }
      if (mv > most) most = mv;
    }
  }
  return most;
}

// is any slope of the surface past m?
function steep(st, m) {
  const T = st.T;
  const top = (st.n - 1) * W;
  for (let i = 0; i < W - 1; i++) {
    const d = T[top + i] - T[top + i + 1];
    if (d > m || -d > m) return true;
  }
  return false;
}

// drop the band whose greatest thickness is least, its sand going to the band above
function mergeThinnest(st) {
  const T = st.T;
  let best = 0;
  let bestThick = 1 << 30;
  for (let k = 0; k < st.n - 1; k++) {
    let th = 0;
    for (let i = 0; i < W; i++) {
      const d = T[k * W + i] - (k > 0 ? T[(k - 1) * W + i] : 0);
      if (d > th) th = d;
    }
    if (th < bestThick) {
      bestThick = th;
      best = k;
    }
  }
  for (let k = best; k < st.n - 1; k++) {
    for (let i = 0; i < W; i++) T[k * W + i] = T[(k + 1) * W + i];
    st.col[k] = st.col[k + 1];
  }
  st.n--;
}

// bands with no sand left anywhere go
function dropEmpty(st) {
  const T = st.T;
  let k = 0;
  while (k < st.n - 1) {
    let empty = true;
    for (let i = 0; i < W; i++) {
      if (T[k * W + i] !== (k > 0 ? T[(k - 1) * W + i] : 0)) {
        empty = false;
        break;
      }
    }
    if (empty) {
      for (let j = k; j < st.n - 1; j++) {
        for (let i = 0; i < W; i++) T[j * W + i] = T[(j + 1) * W + i];
        st.col[j] = st.col[j + 1];
      }
      st.n--;
    } else k++;
  }
}

function step(st, us) {
  st.t = (st.t + us) >>> 0;
  const t = st.t;
  st.frame++;
  const T = st.T;
  const nsp = st.nsp;
  const k1 = st.k1;
  const md = k1 <= 0 ? 64 + (((k1 + 4096) * 166) >> 12) : 230 + ((k1 * 333) >> 12);
  const ms = md + (md >> 2) + 24;
  const fall = Math.floor((FALL * (us >> 4)) / 62500);
  st.flow = (st.flow + fall) & 131071; // the stream grain repeats every 512 LEDs

  // the spouts
  const lane = Math.floor((W * 256) / nsp);
  const speed = 384 + ((st.k4 * 4608) >> 12); // 1.5 to 19.5 LEDs a second
  const stepX = Math.floor((speed * (us >> 4)) / 62500);
  const rate = Math.floor(RATE / nsp) * st.boost;
  const amt = Math.floor((rate * (us >> 4)) / 62500);
  for (let s = 0; s < 4; s++) {
    const live = s < nsp;
    if (live) {
      if (((t - st.retarget[s]) | 0) >= 0 || Math.abs(st.tx[s] - st.sx[s]) < 64) {
        const lo = s * lane + 1024;
        const span = lane - 2048;
        st.tx[s] = lo + rndInt(span > 256 ? span : 256);
        const hold = 24000 - ((st.k4 * 21000) >> 12);
        st.retarget[s] = (t + (hold + rndInt(hold >> 1)) * 1000) >>> 0;
      }
      const dx = st.tx[s] - st.sx[s];
      if (dx > stepX) st.sx[s] += stepX;
      else if (dx < -stepX) st.sx[s] -= stepX;
      else st.sx[s] = st.tx[s];
      if (((t - st.toggle[s]) | 0) >= 0) {
        if (st.on[s]) {
          st.on[s] = 0;
          st.toggle[s] = (t + (1500 + rndInt(3500)) * 1000) >>> 0;
        } else {
          st.on[s] = 1;
          st.toggle[s] = (t + (7000 + rndInt(17000)) * 1000) >>> 0;
        }
      }
    }
    const pouring = live && st.on[s];
    if (pouring) {
      if (st.tail[s] > 0) {
        st.tail[s] = 0;
        st.front[s] = 0;
      }
      st.front[s] += fall;
      if (st.front[s] > H * 256) st.front[s] = H * 256;
      const depth = surfaceDepth(st, st.sx[s]);
      if (st.front[s] >= depth) {
        const xi = st.sx[s] >> 8;
        const f = st.sx[s] & 255;
        const top = (st.n - 1) * W;
        const a0 = (amt * (256 - f)) >> 8;
        let v = T[top + xi] + a0;
        T[top + xi] = v > TOPQ ? TOPQ : v;
        if (xi + 1 < W) {
          v = T[top + xi + 1] + (amt - a0);
          T[top + xi + 1] = v > TOPQ ? TOPQ : v;
        }
      }
    } else if (st.front[s] > 0) {
      st.tail[s] += fall;
      if (st.tail[s] >= st.front[s] || st.tail[s] >= surfaceDepth(st, st.sx[s])) {
        st.front[s] = 0;
        st.tail[s] = 0;
      }
    }
  }

  // the sand slides in fits: it steepens until the static slope is passed, then runs down to the moving one
  if (st.sliding) {
    if (relax(st, md, 1) <= 2) st.sliding = 0;
  } else if (steep(st, ms)) st.sliding = 1;

  // a new colour starts at the spouts and falls; the band begins where it lands
  if (st.pending < 0 && ((t - st.next) | 0) >= 0) {
    // the colour walks round the wheel a step or two at a time, so the beds run in gradients,
    // and now and then a cream bed falls in as a marker
    const r = rndInt(16);
    let c;
    if (r < 2 && st.color !== CREAM) c = CREAM;
    else {
      if (r < 6) st.dir = -st.dir;
      st.hue = (st.hue + st.dir * (1 + (r & 1)) + HUES) % HUES;
      c = st.hue;
    }
    st.pending = c;
    st.pfront = 0;
  }
  if (st.pending >= 0) {
    st.pfront += fall;
    let deep = 0;
    for (let s = 0; s < nsp; s++) {
      const d = surfaceDepth(st, st.sx[s]);
      if (d > deep) deep = d;
    }
    if (st.pfront >= deep) {
      if (st.n === MAXL) mergeThinnest(st);
      const top = (st.n - 1) * W;
      for (let i = 0; i < W; i++) T[top + W + i] = T[top + i];
      st.col[st.n] = st.pending;
      st.n++;
      st.color = st.pending;
      st.pending = -1;
      st.next = (t + Math.floor(((1200 + rndInt(3300)) * 1000) / st.boost)) >>> 0; // as thick while the bed is laid fast
    }
  }

  // the drain opens when the sand stands high and shuts when it is low
  const top = (st.n - 1) * W;
  let sum = 0;
  for (let i = 0; i < W; i++) sum += T[top + i];
  const level = sum >> 6;
  if (st.phase === 0 && level > 100 * 256) st.phase = 1;
  else if (st.phase === 1 && level < 54 * 256) st.phase = 0;
  const ramp = Math.floor((4096 * (us >> 4)) / 187500); // three seconds end to end
  st.drain += st.phase ? ramp : -ramp;
  if (st.drain < 0) st.drain = 0;
  if (st.drain > 4096) st.drain = 4096;

  // the hole wanders along the floor on two slow clocks
  st.w1 = (st.w1 + Math.imul(us, 25)) >>> 0; // 172 s
  st.w2 = (st.w2 + Math.imul(us, 70)) >>> 0; // 61 s
  const xh = 32 * 256 + ((SIN[st.w1 >>> 22] * 3584) >> 14) + ((SIN[st.w2 >>> 22] * 1280) >> 14);
  const xq = xh >> 6;
  const k3 = st.k3;
  const B = k3 <= 0 ? 77 + (((k3 + 4096) * 230) >> 12) : 307 + ((k3 * 1229) >> 12);
  // a wider outlet lets the sand out faster (Beverloo), from 0.7 to 1.6 of the full drain
  const out = k3 <= 0 ? 2867 + (((k3 + 4096) * 1229) >> 12) : 4096 + ((k3 * 2458) >> 12);
  const qf = Math.floor(((((DMAX * st.drain) >> 12) * out) >> 12) * (us >> 4) / 62500);
  if (qf > 0) {
    if (xq !== st.tabX || B !== st.tabB) {
      buildTable(st, xq << 6, B);
      st.tabX = xq;
      st.tabB = B;
    }
    const PT = st.PT;
    const tmp = st.tmp;
    const mix = st.mix;
    for (let k = 0; k < st.n; k++) {
      const row = k * W;
      for (let i = 0; i < W; i++) tmp[i] = T[row + i];
      for (let i = 0; i < W; i++) {
        const z = tmp[i];
        if (z === 0) {
          mix[i] = 0;
          continue;
        }
        let zb = z >> 10;
        let f = z & 1023;
        if (zb > ROWS - 2) {
          zb = ROWS - 2;
          f = 1023;
        }
        const r0 = zb * W + i;
        const r1 = r0 + W;
        const P0 = PT[r0];
        const P1 = PT[r1];
        const q0 = i > 0 ? P0 - PT[r0 - 1] : P0;
        const q1 = i > 0 ? P1 - PT[r1 - 1] : P1;
        const p = q0 + (((q1 - q0) * f) >> 10);
        const wd = (qf * p) >> 16;
        const u = (qf * (P1 - P0)) >> 18;
        let sl = 0;
        if (u > 0) sl = i > 0 ? z - tmp[i - 1] : 0;
        else if (u < 0) sl = i < W - 1 ? tmp[i + 1] - z : 0;
        let nz = z - wd - ((u * sl) >> 8);
        if (nz < 0) nz = 0;
        if (nz > TOPQ) nz = TOPQ;
        T[row + i] = nz;
        const au = u < 0 ? -u : u;
        mix[i] = au > 32 ? 64 : au * 2;
      }
      // where the sand shears past itself it mixes, so the band's top spreads sideways by the shear
      for (let i = 0; i < W; i++) tmp[i] = T[row + i];
      for (let i = 0; i < W; i++) {
        const c = mix[i];
        if (c === 0) continue;
        const a = i > 0 ? tmp[i - 1] : tmp[i];
        const b = i < W - 1 ? tmp[i + 1] : tmp[i];
        let nz = tmp[i] + ((c * (a + b - 2 * tmp[i])) >> 8);
        if (nz < 0) nz = 0;
        if (nz > TOPQ) nz = TOPQ;
        T[row + i] = nz;
      }
    }
    for (let k = 1; k < st.n; k++) {
      const a = (k - 1) * W;
      const b = k * W;
      for (let i = 0; i < W; i++) if (T[b + i] < T[a + i]) T[b + i] = T[a + i];
    }
  }
  if ((st.frame & 15) === 0) dropEmpty(st);
}

export function setup(params) {
  params.st = newState();
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  const k2 = Math.max(4096, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.nsp = (k2 + 2048) >> 12;
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 50000) us = 50000;
  if (!st.warm) {
    st.warm = true;
    st.boost = 4;
    for (let k = 0; k < WARM; k++) {
      if (st.boost > 1) {
        let sum = 0;
        for (let i = 0; i < W; i++) sum += st.T[(st.n - 1) * W + i];
        if (sum >> 6 >= 84 * 256) st.boost = 1;
      }
      step(st, 33333);
    }
    st.boost = 1;
  }
  step(st, us);
}

// one half of an LED: the bands that cover it, by how much of it each covers, shaded by depth
let hr = 0;
let hg = 0;
let hb = 0;
function lightHalf(E, k, n, col, x, lo, S) {
  const hi = lo + 256;
  let depth = (S - lo) >> 8;
  if (depth > 112) depth = 112;
  const shade = 256 - ((depth * 80) >> 7);
  let r = 0;
  let g = 0;
  let b = 0;
  let a = lo;
  let j = k;
  while (a < hi && j < n) {
    const tj = E[j];
    const e = tj < hi ? tj : hi;
    const w = e - a;
    if (w > 0) {
      const bottom = j > 0 ? E[j - 1] : 0;
      const gr = GRAIN[x + ((((lo - bottom) >> 8) + 37 * j) & 127) * W];
      const c = col[j] * 3;
      r += (((PAL[c] * gr) >> 8) * w) >> 8;
      g += (((PAL[c + 1] * gr) >> 8) * w) >> 8;
      b += (((PAL[c + 2] * gr) >> 8) * w) >> 8;
    }
    a = e;
    j++;
  }
  hr = (r * shade) >> 8;
  hg = (g * shade) >> 8;
  hb = (b * shade) >> 8;
}

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  const T = st.T;
  const n = st.n;
  const col = st.col;
  // a band top that climbs more than four LEDs a column is read a quarter LED to either side,
  // leaned toward the neighbour, so a thin band on a steep wall reads as a line and not as a run
  // of dashes; the gentler tops stay where they are and the LEDs among them are read once
  const E0 = st.E0;
  const E1 = st.E1;
  for (let x = 0; x < W; x++) {
    const xl = x > 0 ? x - 1 : x;
    const xr = x < W - 1 ? x + 1 : x;
    let steepCol = 0;
    for (let j = 0; j < n; j++) {
      const d = T[j * W + xr] - T[j * W + xl];
      if (d > 2048 || d < -2048) {
        steepCol = 1;
        break;
      }
    }
    let row = H - 1;
    if (!steepCol) {
      for (let j = 0; j < n; j++) E0[j] = T[j * W + x];
      const S = E0[n - 1];
      let k = 0;
      for (; row >= 0; row--) {
        const lo = (H - 1 - row) << 8;
        if (lo >= S) break;
        while (E0[k] <= lo) k++;
        if (E0[k] >= lo + 256) {
          let depth = (S - lo) >> 8;
          if (depth > 112) depth = 112;
          const shade = 256 - ((depth * 80) >> 7);
          const bottom = k > 0 ? E0[k - 1] : 0;
          const gr = (GRAIN[x + ((((lo - bottom) >> 8) + 37 * k) & 127) * W] * shade) >> 8;
          const c = col[k] * 3;
          display.setPixel(x, row, (PAL[c] * gr) >> 8, (PAL[c + 1] * gr) >> 8, (PAL[c + 2] * gr) >> 8);
        } else {
          lightHalf(E0, k, n, col, x, lo, S);
          display.setPixel(x, row, hr, hg, hb);
        }
      }
    } else {
      for (let j = 0; j < n; j++) {
        const tc = T[j * W + x];
        const tl = T[j * W + xl];
        const tr = T[j * W + xr];
        let e0 = tc;
        let e1 = tc;
        if (tr - tl > 2048 || tl - tr > 2048) {
          e0 = (3 * tc + tl) >> 2;
          e1 = (3 * tc + tr) >> 2;
        }
        if (j > 0) {
          if (e0 < E0[j - 1]) e0 = E0[j - 1];
          if (e1 < E1[j - 1]) e1 = E1[j - 1];
        }
        E0[j] = e0;
        E1[j] = e1;
      }
      const S0 = E0[n - 1];
      const S1 = E1[n - 1];
      const Sm = S0 > S1 ? S0 : S1;
      let k0 = 0;
      let k1 = 0;
      for (; row >= 0; row--) {
        const lo = (H - 1 - row) << 8;
        if (lo >= Sm) break;
        const hi = lo + 256;
        if (lo < S0) while (E0[k0] <= lo) k0++;
        if (lo < S1) while (E1[k1] <= lo) k1++;
        let r = 0;
        let g = 0;
        let b = 0;
        if (k0 === k1 && lo < S0 && lo < S1 && E0[k0] >= hi && E1[k0] >= hi) {
          // wholly inside one band
          const k = k0;
          let depth = (((S0 + S1) >> 1) - lo) >> 8;
          if (depth > 112) depth = 112;
          const shade = 256 - ((depth * 80) >> 7);
          const bottom = k > 0 ? (E0[k - 1] + E1[k - 1]) >> 1 : 0;
          const gr = (GRAIN[x + ((((lo - bottom) >> 8) + 37 * k) & 127) * W] * shade) >> 8;
          const c = col[k] * 3;
          r = (PAL[c] * gr) >> 8;
          g = (PAL[c + 1] * gr) >> 8;
          b = (PAL[c + 2] * gr) >> 8;
        } else if (k0 === k1 && lo < S0 && E0[k0] === E1[k0]) {
          lightHalf(E0, k0, n, col, x, lo, S0);
          r = hr;
          g = hg;
          b = hb;
        } else {
          if (lo < S0) {
            lightHalf(E0, k0, n, col, x, lo, S0);
            r = hr;
            g = hg;
            b = hb;
          }
          if (lo < S1) {
            lightHalf(E1, k1, n, col, x, lo, S1);
            r += hr;
            g += hg;
            b += hb;
          }
          r >>= 1;
          g >>= 1;
          b >>= 1;
        }
        display.setPixel(x, row, r, g, b);
      }
    }
    for (; row >= 0; row--) display.setPixel(x, row, 0, 0, 0);
  }
  // the streams, two LEDs wide, the new colour falling down them ahead of the old
  for (let s = 0; s < 4; s++) {
    if (st.front[s] <= 0) continue;
    const depth = surfaceDepth(st, st.sx[s]);
    const y0 = st.tail[s];
    let y1 = st.front[s];
    if (y1 > depth) y1 = depth;
    if (y1 <= y0) continue;
    const r0 = y0 >> 8;
    const r1 = (y1 + 255) >> 8;
    const xa = st.sx[s] - 256;
    const xb = st.sx[s] + 256;
    for (let cx = xa >> 8; cx <= (xb - 1) >> 8; cx++) {
      if (cx < 0 || cx >= W) continue;
      const ca = cx * 256 > xa ? cx * 256 : xa;
      const cb = cx * 256 + 256 < xb ? cx * 256 + 256 : xb;
      const cov = cb - ca;
      if (cov <= 0) continue;
      for (let ry = r0; ry < r1 && ry < H; ry++) {
        const p = ry * 256 - st.flow + s * 4096;
        const ni = (p >> 11) & 63;
        const nf = (p >> 3) & 255;
        const nv = NOISE[ni] + (((NOISE[(ni + 1) & 63] - NOISE[ni]) * nf) >> 8);
        const v = 150 + ((nv * 105) >> 8);
        const c = (st.pending >= 0 && ry * 256 < st.pfront ? st.pending : st.color) * 3;
        const a = (v * cov) >> 8;
        display.setPixel(cx, ry, (PAL[c] * a) >> 8, (PAL[c + 1] * a) >> 8, (PAL[c + 2] * a) >> 8);
      }
    }
  }
}
