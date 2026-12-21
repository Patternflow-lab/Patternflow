// ===== Patternflow pattern =====
// Title:   Bubble Net
// Family:  bubblenet
// Idea:    Seen from straight above, humpback whales swim an upward spiral under a school of small fish and blow a curtain of bubbles as they go, the bubbles come up as a ring of froth and pale water that closes round the school, and the whales come up through the middle with their mouths open.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: bubble-net feeding by humpback whales, from drone footage and field descriptions; original, pattern round 528; the bubbles are columns released along a path the leading whale swims, each coming up after a time that its depth sets and boiling there, the froth and the pale upwelling are byte fields that fade and drift, and the foam's lace is a cellular texture the froth is thresholded against
// Round:   528
// ===============================
// @matrix 64x128
// @knobs Spiral=-1..1, Whales=0..4, Dive=-1..1, Froth=-1..1
//
// Knob 1: Spiral. The path the leading whale blows its bubbles along. At -1 a straight line, a curtain the fish are pinned against; at the opening a little over one turn that closes on itself, a ring about twenty-five LEDs across; at 1 two and a half turns tightening inwards, a coil of rings inside each other.
// Knob 2: Whales. How many whales are feeding: none at 0, where the school drifts and the old froth fades; a pair at the opening, one blowing the net and both coming up through it; at 3 and 4 a second group works its own school in the other half of the panel.
// Knob 3: Dive. How deep the whale is when it blows. At -1 it blows just under the surface and the froth comes up right behind it, so the ring is drawn as you watch, thin and bright; at the opening the bubbles take two seconds or so to come up; at 1 they come from deep down, spread as they rise, and the ring blooms almost all at once, wide and soft, long after the whale has passed.
// Knob 4: Froth. How long the foam lasts. At -1 the bubbles burst and the sea is clear again in a couple of seconds, leaving only the pale water; at the opening the froth breaks into lace and lasts about a minute and a half, so the last net or two always shows; at 1 it lasts for minutes, and the old rings drift off downwind as streaks of lace.
//
// The sea. A school of small fish drifts at depth, a speckle of silver that mills round slowly. Whales find it, circle under it, and the leader swims the net: a faint trail of rising bubbles follows it, and where they come up the surface boils white and turns a pale green. The school is pressed into the middle of the ring and comes up, flashing. Gulls come in and circle. When the ring has closed the whales come up through the middle side by side: white water, open mouths, the throats ballooned, and then they fall back in a burst of foam. They lie at the surface and blow, show their flukes as they dive and leave a smooth slick behind, and the school, what is left of it, moves off and the next net is laid somewhere else. The wind drifts the froth slowly, and the swell runs across everything.

const W = 64;
const H = 128;
const N = W * H;
const STEP = 20; // ms a step
const NW = 4; // whales at most
const NT = 2; // groups at most
const NB = 480; // bubble columns at most
const NF = 48; // fish in a school
const NG = 3; // gulls a group
const NBL = 6; // blows
const NPT = 65; // points along a net's path
const WL = 3584; // a whale's length, Q8 LEDs
const PREFILL = 6000; // steps at most before the panel shows

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[(a >> 6) & 1023]; // a in Q16 of a turn
const cosq = (a) => SIN[((a >> 6) + 256) & 1023];

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a whale's half width along its length, Q8 LEDs, 0 at the snout and 64 at the root of the flukes
const HW = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  let v;
  if (i < 6) v = 60 + i * 30;
  else if (i < 22) v = 240 + (((i - 6) * 220) >> 4);
  else if (i < 30) v = 460;
  else v = 460 - ((((i - 30) * 380) / 34) | 0);
  HW[i] = v;
}
// how far apart two LEDs are, Q8, by whole-LED offsets
const DST = new Int32Array(256);
for (let i = 0; i < 256; i++) DST[i] = isqrt((((i >> 4) * (i >> 4) + (i & 15) * (i & 15)) << 16));
// the froth's lace: how far each LED is from the edge between two cells, on a 64 x 128 torus
const LACE = new Uint8Array(N);
// froth fade a step, Q8 levels, across the Froth knob in sixteen steps
const FDQ = [520, 317, 193, 118, 72, 44, 27, 16, 10, 8, 7, 5, 4, 4, 3, 3, 2];
// a soft shoulder so white water and froth go to white without clipping hard
const TONE = new Uint8Array(512);
for (let v = 0; v < 512; v++) {
  if (v <= 200) TONE[v] = v;
  else {
    const t = v - 200;
    TONE[v] = 200 + Math.floor((55 * t) / (t + 55));
  }
}

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rmod = (n) => rnd() % n;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a hash for what a frame shows, so drawing never draws from the sequence
const hsh = (a) => {
  let x = a >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return (x ^ (x >>> 15)) >>> 0;
};

// a unit vector in Q14 from (dx, dy), into UX, UY
let UX = 16384;
let UY = 0;
function unit(dx, dy) {
  let ax = dx < 0 ? -dx : dx;
  let ay = dy < 0 ? -dy : dy;
  let sh = 0;
  while (ax > 16384 || ay > 16384) {
    ax >>= 1;
    ay >>= 1;
    dx >>= 1;
    dy >>= 1;
    sh++;
  }
  const m = isqrt(dx * dx + dy * dy);
  if (m === 0) return 0;
  UX = ((dx * 16384) / m) | 0;
  UY = ((dy * 16384) / m) | 0;
  return m << sh;
}

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 8192,
    k3s: 0,
    k4s: 245,
    kn: { theta: 0, tight: 0, plen: 0, n: 0, rise: 0, spread: 0, fdq: 0, dep: 0, cap: 0, boil: 0, fsp: 0, keep: 0 },
    FO: new Uint8Array(N), // froth
    UP: new Uint8Array(N), // pale upwelled water
    SL: new Uint8Array(N), // the smooth slick a diving whale leaves
    // this frame: what of a whale is at each LED, and how much; light from fish and bubbles; white from gulls, blows and white water
    WK: new Uint8Array(N),
    WA: new Uint8Array(N),
    LT: new Uint8Array(N),
    OG: new Uint8Array(N),
    fq: 0, // the froth's fade, Q8 left over
    dq: 0,
    dx16: 0, // the wind's drift, Q16 LEDs not yet moved
    dy16: 0,
    lox: 0, // the lace's offset, as the froth has drifted
    loy: 0,
    wnd: 0,
    sw: 0, // the swell's slow clock
    ph1: 0, // the three trains' phases, Q4 of a sine step
    ph2: 0,
    ph3: 0,
    // groups: 0 looking, 1 blowing, 2 closing, 3 lunging, 4 after
    ts: new Uint8Array(NT),
    tt: new Int32Array(NT),
    tcx: new Int32Array(NT),
    tcy: new Int32Array(NT),
    tq: new Int32Array(NT), // progress along the path, Q16
    tem: new Int32Array(NT),
    tdur: new Int32Array(NT),
    tlead: new Int32Array(NT),
    tpl: new Int32Array(NT),
    tlast: new Int32Array(NT), // when the last bubble comes up
    tlx: new Int32Array(NT), // the lunge's axis, Q14
    tly: new Int32Array(NT),
    tmill: new Int32Array(NT),
    PX: new Int32Array(NT * NPT),
    PY: new Int32Array(NT * NPT),
    // schools
    scx: new Int32Array(NT),
    scy: new Int32Array(NT),
    sgx: new Int32Array(NT),
    sgy: new Int32Array(NT),
    srad: new Int32Array(NT),
    sdep: new Int32Array(NT),
    spause: new Int32Array(NT),
    fx: new Int32Array(NT * NF),
    fy: new Int32Array(NT * NF),
    fvx: new Int32Array(NT * NF),
    fvy: new Int32Array(NT * NF),
    fang: new Int32Array(NT * NF),
    frad: new Int32Array(NT * NF),
    fdead: new Int32Array(NT * NF),
    // whales: 0 off, 1 travelling, 2 to the path's start, 3 blowing, 4 waiting under the net, 5 lunging, 6 resting, 7 fluking
    ws: new Uint8Array(NW),
    wx: new Int32Array(NW),
    wy: new Int32Array(NW),
    wcx: new Int32Array(NW), // heading, Q14
    wcy: new Int32Array(NW),
    wdep: new Int32Array(NW), // 0 at the surface, 256 deep
    went: new Int32Array(NW), // how far it has come in or gone, 0..256
    wlv: new Uint8Array(NW),
    wt: new Int32Array(NW),
    wph: new Int32Array(NW),
    wbend: new Int32Array(NW),
    wang: new Int32Array(NW),
    wlx: new Int32Array(NW), // where it comes up
    wly: new Int32Array(NW),
    wblow: new Int32Array(NW),
    // bubble columns
    bon: new Uint8Array(NB),
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    bage: new Int32Array(NB),
    brise: new Int32Array(NB),
    bboil: new Int32Array(NB),
    bsp: new Int32Array(NB),
    // gulls: 0 away, 1 coming, 2 circling, 3 diving, 4 sitting, 5 leaving
    gs: new Uint8Array(NT * NG),
    gx: new Int32Array(NT * NG),
    gy: new Int32Array(NT * NG),
    gvx: new Int32Array(NT * NG),
    gvy: new Int32Array(NT * NG),
    gang: new Int32Array(NT * NG),
    grad: new Int32Array(NT * NG),
    gt: new Int32Array(NT * NG),
    gtx: new Int32Array(NT * NG),
    gty: new Int32Array(NT * NG),
    // blows
    blon: new Uint8Array(NBL),
    blx: new Int32Array(NBL),
    bly: new Int32Array(NBL),
    blage: new Int32Array(NBL),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  // the lace: one point in each cell of a 10 x 20 grid (6.4 LEDs a side), jittered, on a torus
  // (512 points are drawn and 200 used, so the timeline matches the 4 x 4 lace it replaced)
  const cpx = new Int32Array(16 * 32);
  const cpy = new Int32Array(16 * 32);
  for (let i = 0; i < 16 * 32; i++) {
    cpx[i] = 40 + rmod(944);
    cpy[i] = 40 + rmod(944);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // LED centre in cell units, Q10: 80 per half LED
      const ux = (x * 2 + 1) * 80;
      const uy = (y * 2 + 1) * 80;
      const gx = ux >> 10;
      const gy = uy >> 10;
      const px = ux & 1023;
      const py = uy & 1023;
      let d1 = 1 << 30;
      let d2 = 1 << 30;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const c = ((gy + oy + 20) % 20) * 10 + ((gx + ox + 10) % 10);
          const dx = (ox << 10) + cpx[c] - px;
          const dy = (oy << 10) + cpy[c] - py;
          const d = ((dx * dx) >> 8) + ((dy * dy) >> 8);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      // F2 - F1 of the distances, near 0 on the edges between cells; 80 is one LED off the edge
      const e = isqrt(d2 << 8) - isqrt(d1 << 8);
      LACE[y * W + x] = e > 1020 ? 255 : e >> 2;
    }
  }
  for (let t = 0; t < NT; t++) {
    st.scx[t] = (16 + rmod(32)) << 8;
    st.scy[t] = (t === 0 ? 20 + rmod(40) : 70 + rmod(40)) << 8;
    st.sgx[t] = st.scx[t];
    st.sgy[t] = st.scy[t];
    st.srad[t] = 2304;
    st.sdep[t] = 200;
    st.spause[t] = 0;
    st.tt[t] = 0;
    st.tlead[t] = -1;
    for (let i = 0; i < NF; i++) {
      const f = t * NF + i;
      st.fang[f] = rmod(65536);
      st.frad[f] = 40 + rmod(217);
      st.fx[f] = st.scx[t] + rmod(2049) - 1024;
      st.fy[f] = st.scy[t] + rmod(2049) - 1024;
    }
  }
  st.wnd = rmod(65536);
  st.sw = rmod(65536);
  st.ph1 = rmod(16384);
  st.ph2 = rmod(16384);
  st.ph3 = rmod(16384);
  st.built = true;
}

function knobs(st) {
  const k1 = st.k1s;
  const k3 = st.k3s;
  const k4 = st.k4s;
  const kn = st.kn;
  // the turn the path makes, Q16 turns, how much it tightens, Q8, and its length, Q8 LEDs
  kn.theta = k1 < 0 ? 75000 + ((k1 * 75000) >> 12) : 75000 + ((k1 * 95000) >> 12);
  kn.tight = k1 <= 0 ? 64 : 64 + ((k1 * 256) >> 12);
  kn.plen = k1 < 0 ? 23040 + ((k1 * 11776) >> 12) : 23040 + ((k1 * 12800) >> 12);
  kn.n = (st.k2s + 2048) >> 12;
  kn.rise = k3 < 0 ? 2400 + ((k3 * 1800) >> 12) : 2400 + ((k3 * 3600) >> 12);
  kn.spread = k3 < 0 ? 256 + ((k3 * 160) >> 12) : 256 + ((k3 * 600) >> 12);
  const u = (k4 + 4096) >> 1; // 0..16 in Q8
  const i = u >> 8;
  const f = u & 255;
  kn.fdq = i >= 16 ? FDQ[16] : (FDQ[i] * (256 - f) + FDQ[i + 1] * f) >> 8;
  kn.dep = 70 + (((k4 + 4096) * 45) >> 12);
  kn.cap = 120 + (((k4 + 4096) * 110) >> 13);
  // more froth boils up for longer and spreads wider, and old froth smears downwind as it drifts
  kn.boil = k4 < 0 ? 256 + ((k4 * 156) >> 12) : 256 + ((k4 * 256) >> 12);
  kn.fsp = k4 > 0 ? (k4 * 220) >> 12 : 0;
  kn.keep = k4 > 0 ? (k4 * 235) >> 12 : 0;
  return kn;
}

// the band of the panel a group works in, LEDs
function bandLo(st, t) {
  if (t === 1) return 66;
  return st.kn.n >= 3 ? 6 : 10;
}
function bandHi(st, t) {
  if (t === 1) return 122;
  return st.kn.n >= 3 ? 62 : 118;
}

// ---- the fields ----

function addFroth(st, x, y, r, v) {
  // a disc of froth, r in Q8 LEDs, x and y in Q8, up to the knob's cap
  const FO = st.FO;
  const cap = st.kn.cap;
  const cx = x >> 8;
  const cy = y >> 8;
  const R = (r >> 8) + 1;
  const rq = r * r;
  for (let py = cy - R; py <= cy + R; py++) {
    if (py < 0 || py >= H) continue;
    for (let px = cx - R; px <= cx + R; px++) {
      if (px < 0 || px >= W) continue;
      const dx = (px << 8) + 128 - x;
      const dy = (py << 8) + 128 - y;
      const d = dx * dx + dy * dy;
      if (d >= rq) continue;
      const p = py * W + px;
      const a = d > rq >> 1 ? v >> 1 : v;
      const s = FO[p] + a;
      if (s > cap) {
        if (FO[p] < cap) FO[p] = cap;
      } else FO[p] = s;
    }
  }
}

function addField(F, x, y, r, v) {
  // a soft disc into a field, kept at the larger
  const cx = x >> 8;
  const cy = y >> 8;
  const R = (r >> 8) + 1;
  const rq = (r * r) >> 8;
  if (rq <= 0) return;
  for (let py = cy - R; py <= cy + R; py++) {
    if (py < 0 || py >= H) continue;
    for (let px = cx - R; px <= cx + R; px++) {
      if (px < 0 || px >= W) continue;
      const dx = (px << 8) + 128 - x;
      const dy = (py << 8) + 128 - y;
      const d = (dx * dx + dy * dy) >> 8;
      if (d >= rq) continue;
      const a = v - ((((d << 8) / rq) | 0) * v >> 8);
      const p = py * W + px;
      if (a > F[p]) F[p] = a;
    }
  }
}

function shift(F, sx, sy) {
  if (sx !== 0) {
    for (let y = 0; y < H; y++) {
      const o = y * W;
      if (sx > 0) {
        F.copyWithin(o + 1, o, o + W - 1);
        F[o] = 0;
      } else {
        F.copyWithin(o, o + 1, o + W);
        F[o + W - 1] = 0;
      }
    }
  }
  if (sy > 0) {
    F.copyWithin(W, 0, N - W);
    F.fill(0, 0, W);
  } else if (sy < 0) {
    F.copyWithin(0, W, N);
    F.fill(0, N - W, N);
  }
}

function fields(st, kn) {
  // the wind drifts everything on the surface, slowly turning
  st.wnd = (st.wnd + 7) & 65535;
  const wa = 9000 + ((sinq(st.wnd) * 6000) >> 14);
  st.dx16 += (cosq(wa) * 340) >> 14;
  st.dy16 += (sinq(wa) * 340) >> 14;
  let sx = 0;
  let sy = 0;
  if (st.dx16 >= 65536) {
    st.dx16 -= 65536;
    sx = 1;
  } else if (st.dx16 <= -65536) {
    st.dx16 += 65536;
    sx = -1;
  }
  if (st.dy16 >= 65536) {
    st.dy16 -= 65536;
    sy = 1;
  } else if (st.dy16 <= -65536) {
    st.dy16 += 65536;
    sy = -1;
  }
  if (sx !== 0 || sy !== 0) {
    // the froth drifts; with Froth up some of it stays behind, so old rings draw out into streaks
    const keep = kn.keep;
    const T = st.LT;
    if (keep > 0) T.set(st.FO);
    shift(st.FO, sx, sy);
    if (keep > 0) {
      const FO = st.FO;
      for (let p = 0; p < N; p++) {
        const k = (T[p] * keep) >> 8;
        if (k > FO[p]) FO[p] = k;
      }
    }
    shift(st.UP, sx, sy);
    shift(st.SL, sx, sy);
    st.lox = (st.lox - sx) & 63;
    st.loy = (st.loy - sy) & 127;
  }
  // the fading, four steps at a time
  if ((st.now / STEP) % 4 === 0) {
    st.fq += kn.fdq * 4;
    const df = st.fq >> 8;
    st.fq &= 255;
    st.dq += 4;
    const du = st.dq >= 3 ? 1 : 0;
    if (du) st.dq -= 3;
    const FO = st.FO;
    const UP = st.UP;
    const SL = st.SL;
    for (let p = 0; p < N; p++) {
      const f = FO[p];
      if (f !== 0) FO[p] = f > df ? f - df : 0;
      const u = UP[p];
      if (u !== 0) UP[p] = u - 1;
      if (du) {
        const s = SL[p];
        if (s !== 0) SL[p] = s - 1;
      }
    }
  }
}

// ---- bubbles ----

function emit(st, kn, x, y, q) {
  for (let b = 0; b < NB; b++) {
    if (st.bon[b] !== 0) continue;
    st.bon[b] = 1;
    st.bx[b] = x + rmod(129) - 64;
    st.by[b] = y + rmod(129) - 64;
    st.bage[b] = 0;
    // later bubbles come from shallower water: the whale rises as it swims the spiral
    const r = (kn.rise * (256 - (((q >> 8) * 115) >> 8))) >> 8;
    st.brise[b] = r + rmod(1 + (r >> 3));
    st.bboil[b] = ((1400 + rmod(1200)) * kn.boil) >> 8;
    st.bsp[b] = ((kn.spread * (r + 600)) / (kn.rise + 600)) | 0;
    return st.brise[b];
  }
  return 0;
}

function bubbles(st, kn) {
  for (let b = 0; b < NB; b++) {
    if (st.bon[b] === 0) continue;
    const age = st.bage[b] + STEP;
    st.bage[b] = age;
    const rise = st.brise[b];
    if (age < rise) continue;
    const sp = st.bsp[b];
    if (age - STEP < rise) {
      // it breaks the surface
      addField(st.UP, st.bx[b], st.by[b], 400 + sp + (sp >> 1), 190);
      addFroth(st, st.bx[b], st.by[b], 200 + (sp >> 1), kn.dep);
    }
    if (age >= rise + st.bboil[b]) {
      st.bon[b] = 0;
      continue;
    }
    // it boils: froth where the bubbles come up, scattered across the column, every other step
    if ((((age / STEP) | 0) + b) & 1) continue;
    const sq = sp + kn.fsp;
    const ox = (rmod(2 * sq + 1) - sq) | 0;
    const oy = (rmod(2 * sq + 1) - sq) | 0;
    addFroth(st, st.bx[b] + ox, st.by[b] + oy, 150, kn.dep >> 2);
  }
}

// ---- nets ----

function buildNet(st, t, kn) {
  const o = t * NPT;
  const PX = st.PX;
  const PY = st.PY;
  const spin = rmod(2) === 0 ? 1 : -1;
  const seg = (kn.plen / 64) | 0;
  let h = 0;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  PX[o] = 0;
  PY[o] = 0;
  for (let i = 0; i < 64; i++) {
    const dh = ((kn.theta >> 6) * (128 + ((kn.tight * (2 * i + 1 - 64)) >> 8))) >> 7;
    const hm = h + (dh >> 1) * spin;
    x += (cosq(hm) * seg) >> 14;
    y += (sinq(hm) * seg) >> 14;
    h += dh * spin;
    PX[o + i + 1] = x;
    PY[o + i + 1] = y;
  }
  for (let i = 0; i < NPT; i++) {
    sx += PX[o + i];
    sy += PY[o + i];
  }
  sx = (sx / NPT) | 0;
  sy = (sy / NPT) | 0;
  // turn the path so it starts on the side of the net the leader is on
  const lw = st.tlead[t];
  const cx = st.tcx[t];
  const cy = st.tcy[t];
  let ax = 16384;
  let ay = 0;
  if (lw >= 0 && unit(st.wx[lw] - cx, st.wy[lw] - cy) > 0) {
    ax = UX;
    ay = UY;
  }
  let bx = 16384;
  let by = 0;
  if (unit(PX[o] - sx, PY[o] - sy) > 0) {
    bx = UX;
    by = UY;
  }
  const c = (ax * bx + ay * by) >> 14;
  const s = (ay * bx - ax * by) >> 14;
  for (let i = 0; i < NPT; i++) {
    const px = PX[o + i] - sx;
    const py = PY[o + i] - sy;
    PX[o + i] = cx + ((px * c - py * s) >> 14);
    PY[o + i] = cy + ((px * s + py * c) >> 14);
  }
  st.tq[t] = 0;
  st.tem[t] = 0;
  st.tpl[t] = kn.plen;
  st.tdur[t] = ((kn.plen >> 8) * 130) | 0;
  st.tlast[t] = 0;
}

// ---- whales ----

function steer(st, w, tx, ty, spd, turn) {
  const dx = tx - st.wx[w];
  const dy = ty - st.wy[w];
  const d = unit(dx, dy);
  if (d === 0) return 0;
  let cx = ((st.wcx[w] * (256 - turn) + UX * turn) >> 8) | 0;
  let cy = ((st.wcy[w] * (256 - turn) + UY * turn) >> 8) | 0;
  const ox = st.wcx[w];
  const oy = st.wcy[w];
  if (unit(cx, cy) > 0) {
    cx = UX;
    cy = UY;
  } else {
    cx = ox;
    cy = oy;
  }
  st.wcx[w] = cx;
  st.wcy[w] = cy;
  // how hard it is turning, for the bend of its body
  const tn = (ox * cy - oy * cx) >> 14;
  st.wbend[w] += (tn * 2 - st.wbend[w]) >> 3;
  if (st.wbend[w] > 4000) st.wbend[w] = 4000;
  if (st.wbend[w] < -4000) st.wbend[w] = -4000;
  let v = spd;
  if (d < spd * 6) v = (d / 6) | 0;
  st.wx[w] += (cx * v) >> 14;
  st.wy[w] += (cy * v) >> 14;
  st.wph[w] = (st.wph[w] + 300 + v * 4) & 65535;
  return d;
}

function depthTo(st, w, d, r) {
  const e = d - st.wdep[w];
  if (e > r) st.wdep[w] += r;
  else if (e < -r) st.wdep[w] -= r;
  else st.wdep[w] = d;
}

// a point just off the panel, into EX, EY
let EX = 0;
let EY = 0;
function edgePoint() {
  const s = rmod(4);
  if (s === 0) {
    EX = -2560;
    EY = rmod(H) << 8;
  } else if (s === 1) {
    EX = (W + 10) << 8;
    EY = rmod(H) << 8;
  } else if (s === 2) {
    EX = rmod(W) << 8;
    EY = -2560;
  } else {
    EX = rmod(W) << 8;
    EY = (H + 10) << 8;
  }
}

function teamOf(w) {
  return w < 2 ? 0 : 1;
}

function whales(st, kn) {
  for (let w = 0; w < NW; w++) {
    const want = w < kn.n;
    const t = teamOf(w);
    if (st.ws[w] === 0) {
      if (!want) continue;
      // it comes up out of the deep beside its school
      st.ws[w] = 1;
      st.wlv[w] = 0;
      st.went[w] = 0;
      st.wdep[w] = 256;
      const a = rmod(65536);
      st.wx[w] = st.scx[t] + ((cosq(a) * 3072) >> 14);
      st.wy[w] = st.scy[t] + ((sinq(a) * 3072) >> 14);
      st.wcx[w] = -sinq(a);
      st.wcy[w] = cosq(a);
      st.wang[w] = a;
      st.wbend[w] = 0;
      st.wt[w] = 0;
      continue;
    }
    if (!want) st.wlv[w] = 1;
    else if (st.ws[w] !== 5) st.wlv[w] = 0;
    if (st.wlv[w] !== 0 && st.ws[w] !== 5) {
      // it sounds and is gone
      st.went[w] -= 7;
      depthTo(st, w, 256, 6);
      steer(st, w, st.wx[w] + (st.wcx[w] >> 4), st.wy[w] + (st.wcy[w] >> 4), 60, 8);
      if (st.went[w] <= 0) {
        st.ws[w] = 0;
        st.went[w] = 0;
        if (st.tlead[t] === w) st.tlead[t] = -1;
      }
      continue;
    }
    if (st.went[w] < 256) st.went[w] = st.went[w] + 9 > 256 ? 256 : st.went[w] + 9;
    const s = st.ws[w];
    const ts = st.ts[t];
    if (s === 1) {
      // circling the school, or waiting under the net
      st.wang[w] = (st.wang[w] + 90 + w * 13) & 65535;
      if (ts === 1 || ts === 2) {
        const r = ts === 1 ? 1280 : 512;
        steer(st, w, st.tcx[t] + ((cosq(st.wang[w]) * r) >> 14), st.tcy[t] + ((sinq(st.wang[w]) * r) >> 14), 70, 22);
        depthTo(st, w, 215, 3);
      } else {
        const r = 3072;
        steer(st, w, st.scx[t] + ((cosq(st.wang[w]) * r) >> 14), st.scy[t] + ((sinq(st.wang[w]) * r) >> 14), 60, 18);
        depthTo(st, w, 165, 2);
      }
    } else if (s === 2) {
      // the leader goes to where the net starts
      const o = t * NPT;
      const d = steer(st, w, st.PX[o], st.PY[o], 90, 40);
      depthTo(st, w, 200, 4);
      if (d < 200) st.ws[w] = 3;
    } else if (s === 3) {
      // blowing: along the path, rising, a column of bubbles every half LED or so
      const o = t * NPT;
      const dq = ((65536 * STEP) / st.tdur[t]) | 0;
      let q = st.tq[t] + dq;
      if (q > 65535) q = 65535;
      st.tq[t] = q;
      const i = q >> 10;
      const f = q & 1023;
      const tx = st.PX[o + i] + (((st.PX[o + i + 1] - st.PX[o + i]) * f) >> 10);
      const ty = st.PY[o + i] + (((st.PY[o + i + 1] - st.PY[o + i]) * f) >> 10);
      const ox = st.wx[w];
      const oy = st.wy[w];
      st.wx[w] = tx;
      st.wy[w] = ty;
      if (unit(tx - ox, ty - oy) > 0) {
        const pcx = st.wcx[w];
        const pcy = st.wcy[w];
        st.wcx[w] = (pcx * 3 + UX) >> 2;
        st.wcy[w] = (pcy * 3 + UY) >> 2;
        if (unit(st.wcx[w], st.wcy[w]) > 0) {
          st.wcx[w] = UX;
          st.wcy[w] = UY;
        }
        const tn = (pcx * st.wcy[w] - pcy * st.wcx[w]) >> 14;
        st.wbend[w] += (tn * 3 - st.wbend[w]) >> 3;
        if (st.wbend[w] > 4000) st.wbend[w] = 4000;
        if (st.wbend[w] < -4000) st.wbend[w] = -4000;
      }
      st.wph[w] = (st.wph[w] + 700) & 65535;
      const d0 = 200 - (((q >> 8) * 90) >> 8);
      depthTo(st, w, d0, 4);
      st.tem[t] += dq;
      const eq = ((65536 * 141) / st.tpl[t]) | 0;
      while (st.tem[t] >= eq) {
        st.tem[t] -= eq;
        const r = emit(st, kn, tx, ty, q);
        if (st.now + r > st.tlast[t]) st.tlast[t] = st.now + r;
      }
      if (q >= 65535) {
        st.ws[w] = 1;
        st.wang[w] = rmod(65536);
      }
    } else if (s === 5) {
      // up through the middle of the net
      st.wt[w] += STEP;
      const u = st.wt[w];
      if (u < 0) st.wdep[w] = 256;
      else if (u < 900) st.wdep[w] = 256 - (((u * 256) / 900) | 0);
      else st.wdep[w] = 0;
      if (u >= 900 && u - STEP < 900) eat(st, t, st.wlx[w], st.wly[w]);
      if (u >= 1900 && u - STEP < 1900) {
        addFroth(st, st.wlx[w], st.wly[w], 1300, 250);
        addField(st.UP, st.wlx[w], st.wly[w], 2000, 230);
      }
      if (u >= 3600) {
        // it surfaces beside where it came up, lying flat
        st.ws[w] = 6;
        st.wt[w] = 0;
        st.wdep[w] = 40;
        const a = rmod(65536);
        st.wcx[w] = cosq(a);
        st.wcy[w] = sinq(a);
        st.wx[w] = st.wlx[w] - ((cosq(a) * 1024) >> 14);
        st.wy[w] = st.wly[w] - ((sinq(a) * 1024) >> 14);
        st.wblow[w] = 300 + rmod(500);
      }
    } else if (s === 6) {
      // resting at the surface, blowing
      st.wt[w] += STEP;
      depthTo(st, w, 0, 4);
      steer(st, w, st.wx[w] + (st.wcx[w] >> 3), st.wy[w] + (st.wcy[w] >> 3), 18, 2);
      st.wblow[w] -= STEP;
      if (st.wblow[w] <= 0) {
        blow(st, st.wx[w] + ((st.wcx[w] * 1280) >> 14), st.wy[w] + ((st.wcy[w] * 1280) >> 14));
        st.wblow[w] = 2600 + rmod(1400);
      }
      if (st.wt[w] >= 4200 + w * 600) {
        st.ws[w] = 7;
        st.wt[w] = 0;
      }
    } else if (s === 7) {
      // the flukes come up and it is gone, leaving a slick
      st.wt[w] += STEP;
      steer(st, w, st.wx[w] + (st.wcx[w] >> 3), st.wy[w] + (st.wcy[w] >> 3), 40, 2);
      if (st.wt[w] < 900) depthTo(st, w, 110, 4);
      else depthTo(st, w, 230, 8);
      if (st.wt[w] >= 900 && st.wt[w] - STEP < 900) {
        addField(st.SL, st.wx[w] - ((st.wcx[w] * 1536) >> 14), st.wy[w] - ((st.wcy[w] * 1536) >> 14), 1000, 220);
      }
      if (st.wt[w] >= 1800) {
        st.ws[w] = 1;
        st.wang[w] = rmod(65536);
      }
    }
  }
}

function eat(st, t, x, y) {
  for (let i = 0; i < NF; i++) {
    const f = t * NF + i;
    if (st.fdead[f] > 0) continue;
    const dx = (st.fx[f] - x) >> 4;
    const dy = (st.fy[f] - y) >> 4;
    if (dx * dx + dy * dy < 1900 && rmod(4) !== 0) st.fdead[f] = 6000 + rmod(9000);
  }
}

function blow(st, x, y) {
  for (let b = 0; b < NBL; b++) {
    if (st.blon[b] !== 0) continue;
    st.blon[b] = 1;
    st.blx[b] = x;
    st.bly[b] = y;
    st.blage[b] = 0;
    return;
  }
}

// ---- groups ----

function groups(st, kn) {
  for (let t = 0; t < NT; t++) {
    st.tt[t] += STEP;
    let n = 0;
    let lead = -1;
    for (let w = t * 2; w < t * 2 + 2; w++) {
      if (st.ws[w] === 0 || st.wlv[w] !== 0) continue;
      n++;
      if (lead < 0) lead = w;
    }
    const s = st.ts[t];
    const lo = bandLo(st, t);
    const hi = bandHi(st, t);
    if (s === 0) {
      st.tmill[t] = (st.tmill[t] + 24) & 65535;
      // the school drifts from place to place
      const dx = st.sgx[t] - st.scx[t];
      const dy = st.sgy[t] - st.scy[t];
      const d = unit(dx, dy);
      const there = d <= 768;
      if (!there) {
        st.scx[t] += (UX * 11) >> 14;
        st.scy[t] += (UY * 11) >> 14;
      } else {
        st.spause[t] -= STEP;
        if (st.spause[t] <= 0) {
          st.sgx[t] = (16 + rmod(33)) << 8;
          st.sgy[t] = (lo + 12 + rmod(hi - lo - 23)) << 8;
          st.spause[t] = 2000 + rmod(3000);
        }
      }
      if (st.srad[t] > 2304) st.srad[t] -= 6;
      else st.srad[t] += 2;
      if (t === 1 && kn.n < 3) {
        if (st.sdep[t] < 256) st.sdep[t] += 2;
      } else if (st.sdep[t] < 200) st.sdep[t] += 1;
      else if (st.sdep[t] > 200) st.sdep[t] -= 2;
      // the whales are round it: lay the net
      if (n > 0 && st.tt[t] >= 6000 && (there || st.tt[t] >= 14000)) {
        let near = true;
        for (let w = t * 2; w < t * 2 + 2; w++) {
          if (st.ws[w] !== 1 || st.wlv[w] !== 0) continue;
          const ex = (st.wx[w] - st.scx[t]) >> 8;
          const ey = (st.wy[w] - st.scy[t]) >> 8;
          if (ex * ex + ey * ey > 400) near = false;
        }
        if (near) {
          let cx = st.scx[t];
          let cy = st.scy[t];
          if (cx < 4096) cx = 4096;
          if (cx > 12288) cx = 12288;
          if (cy < (lo + 13) << 8) cy = (lo + 13) << 8;
          if (cy > (hi - 13) << 8) cy = (hi - 13) << 8;
          st.tcx[t] = cx;
          st.tcy[t] = cy;
          st.tlead[t] = lead;
          buildNet(st, t, kn);
          st.ws[lead] = 2;
          st.ts[t] = 1;
          st.tt[t] = 0;
        }
      }
    } else if (s === 1) {
      // the school is herded into the middle and comes up
      st.tmill[t] = (st.tmill[t] + 60) & 65535;
      st.scx[t] += (st.tcx[t] - st.scx[t]) >> 5;
      st.scy[t] += (st.tcy[t] - st.scy[t]) >> 5;
      if (st.srad[t] > 1536) st.srad[t] -= 3;
      if (st.sdep[t] > 90) st.sdep[t] -= 1;
      const lw = st.tlead[t];
      const going = lw >= 0 && (st.ws[lw] === 2 || st.ws[lw] === 3) && st.wlv[lw] === 0;
      if (!going) {
        st.ts[t] = 2;
        st.tt[t] = 0;
      }
    } else if (s === 2) {
      st.tmill[t] = (st.tmill[t] + 110) & 65535;
      st.scx[t] += (st.tcx[t] - st.scx[t]) >> 4;
      st.scy[t] += (st.tcy[t] - st.scy[t]) >> 4;
      if (st.srad[t] > 900) st.srad[t] -= 8;
      if (st.sdep[t] > 20) st.sdep[t] -= 2;
      if (st.now >= st.tlast[t] + 1200 && st.tt[t] >= 1500) {
        if (n === 0) {
          st.ts[t] = 4;
          st.tt[t] = 0;
        } else {
          // up together, side by side across the net
          const a = rmod(65536);
          st.tlx[t] = cosq(a);
          st.tly[t] = sinq(a);
          let k = 0;
          for (let w = t * 2; w < t * 2 + 2; w++) {
            if (st.ws[w] === 0 || st.wlv[w] !== 0) continue;
            const off = n === 1 ? 0 : k === 0 ? -860 : 860;
            st.wlx[w] = st.tcx[t] + ((st.tlx[t] * off) >> 14);
            st.wly[w] = st.tcy[t] + ((st.tly[t] * off) >> 14);
            st.wx[w] = st.wlx[w];
            st.wy[w] = st.wly[w];
            st.ws[w] = 5;
            st.wt[w] = -k * 260;
            k++;
          }
          st.ts[t] = 3;
          st.tt[t] = 0;
        }
      }
    } else if (s === 3) {
      if (st.tt[t] > 1200 && st.srad[t] < 3072) st.srad[t] += 40;
      if (st.sdep[t] < 120) st.sdep[t] += 2;
      let busy = false;
      for (let w = t * 2; w < t * 2 + 2; w++) if (st.ws[w] === 5 || st.ws[w] === 6 || st.ws[w] === 7) busy = true;
      if (!busy) {
        st.ts[t] = 4;
        st.tt[t] = 0;
      }
    } else {
      if (st.sdep[t] < 200) st.sdep[t] += 2;
      if (st.srad[t] > 2304) st.srad[t] -= 10;
      // the school moves off; the next net is laid somewhere else
      if (st.tt[t] >= 600) {
        let gx = 16 + rmod(33);
        let gy = lo + 12 + rmod(hi - lo - 23);
        for (let k = 0; k < 4; k++) {
          const ex = gx - (st.tcx[t] >> 8);
          const ey = gy - (st.tcy[t] >> 8);
          if (ex * ex + ey * ey >= 700) break;
          gx = 16 + rmod(33);
          gy = lo + 12 + rmod(hi - lo - 23);
        }
        st.sgx[t] = gx << 8;
        st.sgy[t] = gy << 8;
        st.spause[t] = 1500;
        st.ts[t] = 0;
        st.tt[t] = rmod(2500);
      }
    }
    // keep the school inside its band
    const sl = (lo + 6) << 8;
    const sh = (hi - 6) << 8;
    if (st.scy[t] < sl) st.scy[t] += 16;
    if (st.scy[t] > sh) st.scy[t] -= 16;
  }
}

// ---- fish ----

function fish(st) {
  for (let t = 0; t < NT; t++) {
    const cx = st.scx[t];
    const cy = st.scy[t];
    const R = st.srad[t];
    const mill = st.tmill[t];
    for (let i = 0; i < NF; i++) {
      const f = t * NF + i;
      if (st.fdead[f] > 0) {
        if (st.fdead[f] > STEP) st.fdead[f] -= STEP;
        else if (st.ts[t] === 0) {
          st.fdead[f] = 0;
          st.fx[f] = cx + rmod(2049) - 1024;
          st.fy[f] = cy + rmod(2049) - 1024;
          st.fvx[f] = 0;
          st.fvy[f] = 0;
        }
        continue;
      }
      const a = (st.fang[f] + mill) & 65535;
      const r = (R * st.frad[f]) >> 8;
      const tx = cx + ((cosq(a) * r) >> 14);
      const ty = cy + ((sinq(a) * r) >> 14);
      let vx = st.fvx[f];
      let vy = st.fvy[f];
      vx += (tx - st.fx[f]) >> 5;
      vy += (ty - st.fy[f]) >> 5;
      vx -= vx >> 2;
      vy -= vy >> 2;
      // a twitch now and then
      const h = rnd();
      if ((h & 63) === 0) {
        vx += ((h >> 8) & 127) - 64;
        vy += ((h >> 16) & 127) - 64;
      }
      st.fvx[f] = vx;
      st.fvy[f] = vy;
      st.fx[f] += vx;
      st.fy[f] += vy;
    }
  }
}

// ---- gulls ----

function leave(st, g) {
  st.gs[g] = 5;
  edgePoint();
  st.gtx[g] = EX;
  st.gty[g] = EY;
}

function gulls(st) {
  for (let t = 0; t < NT; t++) {
    const s = st.ts[t];
    for (let i = 0; i < NG; i++) {
      const g = t * NG + i;
      const gs = st.gs[g];
      if (gs === 0) {
        // the boil brings them in
        if (((s === 1 && st.tq[t] > 26000) || s === 2) && rmod(90) === 0) {
          edgePoint();
          st.gs[g] = 1;
          st.gx[g] = EX;
          st.gy[g] = EY;
          st.gvx[g] = 0;
          st.gvy[g] = 0;
          st.gang[g] = rmod(65536);
          st.grad[g] = 1800 + rmod(1100);
          st.gt[g] = 0;
        }
        continue;
      }
      st.gt[g] += STEP;
      let tx = st.tcx[t];
      let ty = st.tcy[t];
      let sp = 54;
      if (gs === 1) {
        st.gang[g] = (st.gang[g] + ((i & 1) !== 0 ? 150 : -150)) & 65535;
        tx += (cosq(st.gang[g]) * st.grad[g]) >> 14;
        ty += (sinq(st.gang[g]) * st.grad[g]) >> 14;
        if (s === 3) {
          st.gs[g] = 3;
          st.gtx[g] = st.tcx[t] + rmod(1025) - 512;
          st.gty[g] = st.tcy[t] + rmod(1025) - 512;
          st.gt[g] = 0;
        } else if (s === 0 || s === 4) leave(st, g);
      } else if (gs === 3) {
        tx = st.gtx[g];
        ty = st.gty[g];
        sp = 80;
        if (st.gt[g] > 1600) {
          st.gs[g] = 4;
          st.gt[g] = 0;
        }
      } else if (gs === 4) {
        tx = st.gtx[g];
        ty = st.gty[g];
        sp = 0;
        if (st.gt[g] > 1500 + i * 700) leave(st, g);
      }
      if (st.gs[g] === 5) {
        tx = st.gtx[g];
        ty = st.gty[g];
        sp = 60;
        const x = st.gx[g] >> 8;
        const y = st.gy[g] >> 8;
        if (x < -6 || x > W + 6 || y < -6 || y > H + 6) {
          st.gs[g] = 0;
          continue;
        }
      }
      // a gull flies with some momentum
      if (unit(tx - st.gx[g], ty - st.gy[g]) > 0) {
        st.gvx[g] += (((UX * sp) >> 14) - st.gvx[g]) >> 3;
        st.gvy[g] += (((UY * sp) >> 14) - st.gvy[g]) >> 3;
      }
      st.gx[g] += st.gvx[g];
      st.gy[g] += st.gvy[g];
    }
  }
}

function step(st) {
  st.now += STEP;
  const kn = knobs(st);
  groups(st, kn);
  whales(st, kn);
  bubbles(st, kn);
  fish(st);
  gulls(st);
  for (let b = 0; b < NBL; b++) {
    if (st.blon[b] === 0) continue;
    st.blage[b] += STEP;
    st.blx[b] += 4;
    st.bly[b] += 6;
    if (st.blage[b] >= 3200) st.blon[b] = 0;
  }
  fields(st, kn);
  // the swell: each train's speed wanders on its own slow clock, so the trains never line up the same way twice
  st.sw = (st.sw + 1) & 65535;
  st.ph1 = (st.ph1 + 47 + ((sinq(st.sw * 3) * 14) >> 14)) & 16383;
  st.ph2 = (st.ph2 + 67 + ((sinq(st.sw * 5 + 20000) * 22) >> 14)) & 16383;
  st.ph3 = (st.ph3 + 141 + ((sinq(st.sw * 2 + 41000) * 40) >> 14)) & 16383;
}

// the panel as it stood when it came on: the last net's froth drifting, the next one being blown
function prefill(st) {
  for (let k = 0; k < PREFILL; k++) {
    step(st);
    if (st.now >= 30000) {
      if (st.kn.n === 0 && st.now >= 40000) break;
      if (st.ts[0] === 1 && st.tq[0] > 22000 && st.now >= 40000) break;
    }
  }
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// ---- drawing ----

// the colours a whale's parts are drawn in, into CR, CG, CB
let CR = 0;
let CG = 0;
let CB = 0;
function COL(k) {
  if (k === 1) {
    CR = 6;
    CG = 14;
    CB = 22;
  } else if (k === 2) {
    CR = 150;
    CG = 225;
    CB = 210;
  } else if (k === 3) {
    CR = 220;
    CG = 225;
    CB = 225;
  } else if (k === 4) {
    CR = 200;
    CG = 120;
    CB = 128;
  } else if (k === 5) {
    CR = 120;
    CG = 96;
    CB = 104;
  } else if (k === 6) {
    CR = 225;
    CG = 190;
    CB = 190;
  } else {
    CR = 34;
    CG = 34;
    CB = 38;
  }
}

// a whale seen from above at (x, y) Q8, heading (cx, cy) Q14, as kind 1 body, 2 fins and 3 lifted flukes into WK and WA;
// top is 8 when it is at the surface, so it is drawn over the froth
function drawWhale(st, w, a0, top) {
  const WK = st.WK;
  const WA = st.WA;
  const x = st.wx[w];
  const y = st.wy[w];
  const cs = st.wcx[w];
  const sn = st.wcy[w];
  const bend = st.wbend[w];
  const flap = sinq(st.wph[w]);
  const fl = st.ws[w] === 7;
  const fu = fl ? (st.wt[w] < 900 ? 256 + ((st.wt[w] * 90) / 900 | 0) : 346) : 256 + (flap >> 7);
  // diving: the body slides under, the flukes come up pale and go
  let fa1 = 256;
  let fa3 = 256;
  if (fl) {
    const t = st.wt[w];
    fa1 = t < 700 ? 256 - ((t * 200) / 700 | 0) : 56;
    fa3 = t < 900 ? 256 : t < 1500 ? 256 - (((t - 900) * 256) / 600 | 0) : 0;
  }
  const bx = x >> 8;
  const by = y >> 8;
  // the fins sweep back, and flex a little with each stroke
  const fa = 10500 + (flap >> 4);
  const fdu = -cosq(fa);
  const fdw = sinq(fa);
  for (let py = by - 9; py <= by + 9; py++) {
    if (py < 0 || py >= H) continue;
    for (let px = bx - 9; px <= bx + 9; px++) {
      if (px < 0 || px >= W) continue;
      const qx = (px << 8) + 128 - x;
      const qy = (py << 8) + 128 - y;
      const u = (qx * cs + qy * sn) >> 14; // forward
      let v = (qy * cs - qx * sn) >> 14; // across
      v -= (bend * ((u * u) >> 8)) >> 14;
      // body: u from +WL/2 at the snout to -WL/2 at the flukes
      const s = ((WL / 2 - u) * 64) / WL | 0;
      let e = -1024;
      let kind = 1;
      const av = v < 0 ? -v : v;
      if (s >= 0 && s <= 56) e = HW[s] - av;
      // the flukes: a crescent with a notch, wider as they lift
      if (s > 50 && s < 72) {
        const sp = (av * 256) / fu | 0;
        const lead = 54 + ((sp * 5) >> 8);
        const trail = 58 + ((sp * 6) >> 8);
        if (s >= lead && s <= trail && sp <= 720) {
          const ef = (sp <= 640 ? 128 : (720 - sp) << 1) + 0;
          if (ef > e) {
            e = ef;
            kind = fl ? 3 : 1;
          }
        }
      }
      // the long pectoral fins
      if (!fl) {
        for (let sd = -1; sd <= 1; sd += 2) {
          const rx = u - 1100;
          const ry = v - sd * 380;
          const t = (rx * fdu + ry * fdw * sd) >> 14;
          const p = (ry * sd * fdu - rx * fdw) >> 14;
          const ap = p < 0 ? -p : p;
          if (t > 0 && t < 1250) {
            const wd = 130 - ((t * 70) / 1250 | 0);
            const ef = wd - ap;
            if (ef > -128 && ef + 30 > e) {
              e = ef + 30;
              kind = 2;
            }
          }
        }
      }
      if (e <= -128) continue;
      let a = e >= 128 ? 256 : e + 128;
      a = (a * (kind === 3 ? fa3 : kind === 1 ? fa1 : fa1)) >> 8;
      a = (a * a0) >> 8;
      if (a <= 0) continue;
      const p = py * W + px;
      if (a > WA[p] || kind === 2) {
        WA[p] = a > 255 ? 255 : a;
        WK[p] = kind | (kind === 3 ? 8 : top);
      }
    }
  }
}

// an ellipse's edge distance, Q8 LEDs, positive inside: centre f0 along the head, half axes fa along and ga across
function ell(f, g, f0, fa, ga) {
  const q = (((f - f0) * 256) / fa) | 0;
  const r = ((g * 256) / ga) | 0;
  const n = q * q + r * r;
  if (n > 200704) return -1024;
  const d = isqrt(n);
  return ((256 - d) * (fa < ga ? fa : ga)) >> 8;
}

// a whale coming up through the net, from above: the snout, the open mouth, the throat filled and the fall
function drawLunge(st, w) {
  const WK = st.WK;
  const WA = st.WA;
  const OG = st.OG;
  const t = teamOf(w);
  const u = st.wt[w];
  if (u < 0) return;
  const x = st.wlx[w];
  const y = st.wly[w];
  // the head points across the line the two come up on, the second the other way
  const sd = (w & 1) !== 0 ? -1 : 1;
  const hx = -st.tly[t] * sd;
  const hy = st.tlx[t] * sd;
  const bx = x >> 8;
  const by = y >> 8;
  // white water: a dome, then a ring thrown out
  let rw = 0;
  let aw = 0;
  if (u > 400) {
    rw = 500 + (((u - 400) * 1800) / 3200 | 0);
    aw = u < 1000 ? ((u - 400) * 255) / 600 | 0 : 255 - (((u - 1000) * 235) / 2600 | 0);
  }
  // how far up out of the water the head is
  const lift = u < 900 ? 0 : u < 2600 ? 256 : u < 3400 ? 256 - (((u - 2600) * 256) / 800 | 0) : 0;
  for (let py = by - 9; py <= by + 9; py++) {
    if (py < 0 || py >= H) continue;
    for (let px = bx - 9; px <= bx + 9; px++) {
      if (px < 0 || px >= W) continue;
      const qx = (px << 8) + 128 - x;
      const qy = (py << 8) + 128 - y;
      const p = py * W + px;
      if (aw > 0) {
        const ax = px - bx < 0 ? bx - px : px - bx;
        const ay = py - by < 0 ? by - py : py - by;
        const e = DST[(ay << 4) + ax] - rw;
        let a = 0;
        if (e < 0) a = (aw * (384 + (e < -768 ? -256 : e / 3 | 0))) >> 9;
        else if (e < 384) a = (aw * (384 - e)) / 384 | 0;
        const h = hsh(p * 131 + (u >> 6));
        if (e < 0 && (h & 7) === 0) a += 80;
        if (a > 255) a = 255;
        if (a > OG[p]) OG[p] = a;
      }
      const f = (qx * hx + qy * hy) >> 14; // along the head
      const g = (qy * hx - qx * hy) >> 14; // across
      let a = 0;
      let k = 0;
      if (u < 900) {
        // rising: a dark shape that sharpens under the dome
        const e = ell(f, g, 0, 700 + ((u * 560) / 900 | 0), 420 + ((u * 280) / 900 | 0));
        if (e > -128) {
          a = ((e >= 128 ? 256 : e + 128) * (60 + ((u * 180) / 900 | 0))) >> 8;
          k = 1;
        }
      } else if (u < 1900) {
        // the jaws open: the lower jaw and the pink of the mouth, the upper jaw over them
        const lo = ell(f, g, -220, 1180, 840);
        const mo = ell(f, g, 80, 840, 640);
        const up = ell(f, g, 760, 1180, 420);
        if (lo > -128) {
          a = lo >= 128 ? 256 : lo + 128;
          k = 9;
        }
        if (mo > -128) {
          const b = mo >= 128 ? 256 : mo + 128;
          if (k === 0 || b > 128) {
            a = k === 0 ? b : 256;
            k = 12;
          }
        }
        if (up > -128) {
          const b = up >= 128 ? 256 : up + 128;
          if (k === 0 || b > 128) {
            a = k === 0 ? b : 256;
            k = 9;
          }
        }
      } else if (u < 3400) {
        // the throat filled, pleated, sinking back with the upper jaw on top
        const th = ell(f, g, -280, 1400, 1060);
        const up = ell(f, g, 840, 1060, 390);
        if (th > -128) {
          a = th >= 128 ? 256 : th + 128;
          const ag = g < 0 ? -g : g;
          k = ((ag + 64) >> 8) & 1 ? 13 : 14;
        }
        if (up > -128) {
          const b = up >= 128 ? 256 : up + 128;
          if (k === 0 || b > 128) {
            a = k === 0 ? b : 256;
            k = 9;
          }
        }
        a = (a * (lift + 40 > 256 ? 256 : lift + 40)) >> 8;
      }
      if (k !== 0 && a > 0) {
        if (a > 255) a = 255;
        if (a > WA[p] || (k & 8) !== 0) {
          WA[p] = a;
          WK[p] = k;
        }
      }
    }
  }
}

function putG(st, px, py, a, k) {
  if (px < 0 || py < 0 || px >= W || py >= H) return;
  const p = py * W + px;
  if (k === 0) {
    if (a > st.OG[p]) st.OG[p] = a;
  } else {
    st.WA[p] = a;
    st.WK[p] = k;
    st.OG[p] = 0;
  }
}

function drawGull(st, g) {
  const x = st.gx[g];
  const y = st.gy[g];
  const sitting = st.gs[g] === 4;
  let dx = st.gvx[g];
  let dy = st.gvy[g];
  if (unit(dx, dy) === 0) {
    UX = 16384;
    UY = 0;
  }
  dx = UX;
  dy = UY;
  const cx = x >> 8;
  const cy = y >> 8;
  putG(st, cx, cy, 250, 0);
  if (sitting) {
    putG(st, (x - (dx >> 6)) >> 8, (y - (dy >> 6)) >> 8, 160, 0);
    return;
  }
  const fl = sinq(((st.gt[g] * 70) & 65535) + g * 9000);
  const span = 320 + ((fl + 16384) >> 6); // Q8 LEDs
  for (let sd = -1; sd <= 1; sd += 2) {
    for (let k = 1; k <= 2; k++) {
      const r = (span * k) >> 1;
      const bk = k === 2 ? 110 : 40;
      const px = (x + ((-dy * sd * r) >> 14) - ((dx * bk) >> 14)) >> 8;
      const py = (y + ((dx * sd * r) >> 14) - ((dy * bk) >> 14)) >> 8;
      if (k === 2) putG(st, px, py, 200, 15);
      else putG(st, px, py, 220, 0);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const WK = st.WK;
  const WA = st.WA;
  const LT = st.LT;
  const OG = st.OG;
  WK.fill(0);
  WA.fill(0);
  LT.fill(0);
  OG.fill(0);
  const now = st.now;
  // whales under the water and at the top of it
  for (let w = 0; w < NW; w++) {
    const s = st.ws[w];
    if (s === 0) continue;
    if (s === 5) {
      drawLunge(st, w);
      continue;
    }
    const d = st.wdep[w];
    const a = ((256 - ((d * 110) >> 8)) * st.went[w]) >> 8;
    drawWhale(st, w, a, d < 64 ? 8 : 0);
  }
  // fish: silver specks, brighter and flashing nearer the top
  for (let t = 0; t < NT; t++) {
    const base = ((256 - st.sdep[t]) * 200) >> 8;
    if (base <= 4) continue;
    for (let i = 0; i < NF; i++) {
      const f = t * NF + i;
      if (st.fdead[f] > 0) continue;
      const px = st.fx[f] >> 8;
      const py = st.fy[f] >> 8;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const h = hsh(f * 7919 + (now >> 7));
      let a = base + ((((h & 63) - 32) * base) >> 7);
      if (((h >> 8) & 15) === 0) a += base >> 1;
      if (a <= 6) continue;
      if (a > 255) a = 255;
      const p = py * W + px;
      if (a > LT[p]) LT[p] = a;
    }
  }
  // bubbles on their way up, a faint trail that brightens as it nears the top; boiling ones fizz
  for (let b = 0; b < NB; b++) {
    if (st.bon[b] === 0) continue;
    const age = st.bage[b];
    const rise = st.brise[b];
    let px = st.bx[b] >> 8;
    let py = st.by[b] >> 8;
    if (age < rise) {
      const f = ((age << 8) / rise) | 0;
      const a = 16 + ((f * f * 120) >> 16);
      if (px >= 0 && py >= 0 && px < W && py < H) {
        const p = py * W + px;
        if (a > LT[p]) LT[p] = a;
      }
    } else {
      const sp = st.bsp[b] + 128;
      const h = hsh(b * 2654435 + (now >> 6));
      px = (st.bx[b] + (((h & 1023) * sp) >> 9) - sp) >> 8;
      py = (st.by[b] + ((((h >> 10) & 1023) * sp) >> 9) - sp) >> 8;
      if (px >= 0 && py >= 0 && px < W && py < H) {
        const p = py * W + px;
        if (200 > OG[p]) OG[p] = 200;
      }
    }
  }
  // blows: a puff of mist drifting off
  for (let b = 0; b < NBL; b++) {
    if (st.blon[b] === 0) continue;
    const age = st.blage[b];
    const r = 200 + ((age * 900) / 3200 | 0);
    const a0 = 230 - ((age * 230) / 3200 | 0);
    const x = st.blx[b];
    const y = st.bly[b];
    const R = (r >> 8) + 1;
    for (let py = (y >> 8) - R; py <= (y >> 8) + R; py++) {
      if (py < 0 || py >= H) continue;
      for (let px = (x >> 8) - R; px <= (x >> 8) + R; px++) {
        if (px < 0 || px >= W) continue;
        const dx = (px << 8) + 128 - x;
        const dy = (py << 8) + 128 - y;
        const d = isqrt(dx * dx + dy * dy);
        if (d >= r) continue;
        const a = (a0 * (r - d)) / r | 0;
        const p = py * W + px;
        if (a > OG[p]) OG[p] = a;
      }
    }
  }
  // gulls
  for (let g = 0; g < NT * NG; g++) if (st.gs[g] !== 0) drawGull(st, g);

  // the sea, LED by LED
  const FO = st.FO;
  const UP = st.UP;
  const SL = st.SL;
  const lox = st.lox;
  const loy = st.loy;
  const tg = now >> 8;
  // the swell's phases: each comes round only after 16384 steps, so the sea never repeats inside five minutes
  const p1 = st.ph1 >> 4;
  const p2 = (st.ph2 >> 4) - 300;
  const p3 = st.ph3 >> 4;
  for (let y = 0; y < H; y++) {
    const ly = ((y + loy) & 127) << 6;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      // the swell: two long trains and a short chop
      const s1 = SIN[(x * 5 + y * 13 - p1) & 1023];
      const s2 = SIN[(x * -11 + y * 7 - p2) & 1023];
      const s3 = SIN[(x * 29 + y * 23 - p3) & 1023];
      let v = (s1 * 3 + s2 * 2 + s3) >> 10; // about -96..96
      const sl = SL[p];
      if (sl !== 0) v = (v * (256 - sl)) >> 8;
      let r = 12 + (v >> 4);
      let g = 64 + ((v * 3) >> 4);
      let b = 86 + ((v * 7) >> 5);
      // sun glints on the crests: two by two LEDs at a time, each lit as far as the crest is high
      if (sl === 0 && v > 66) {
        const h = hsh((((y >> 1) << 5) + (x >> 1)) * 977 + tg);
        if ((h & 255) < 3) {
          const k = (v - 66) << 3;
          r += (150 * k) >> 8;
          g += (140 * k) >> 8;
          b += (120 * k) >> 8;
        }
      }
      // pale upwelled water
      const up = UP[p];
      if (up !== 0) {
        const a = (up * 190) >> 8;
        r += ((50 - r) * a) >> 8;
        g += ((190 - g) * a) >> 8;
        b += ((150 - b) * a) >> 8;
      }
      // a whale under the water
      const wa = WA[p];
      const wk = WK[p];
      if (wa !== 0 && (wk & 8) === 0) {
        const k = wk & 7;
        COL(k);
        r += ((CR - r) * wa) >> 8;
        g += ((CG - g) * wa) >> 8;
        b += ((CB - b) * wa) >> 8;
      }
      // fish and rising bubbles
      const lt = LT[p];
      if (lt !== 0) {
        r += ((200 - r) * lt) >> 8;
        g += ((225 - g) * lt) >> 8;
        b += ((235 - b) * lt) >> 8;
      }
      // froth, broken into lace as it thins
      const fo = FO[p];
      if (fo !== 0) {
        const l = LACE[ly + ((x + lox) & 63)];
        // the holes open as the froth thins, but a strand never gets narrower than two LEDs;
        // past that the strands only fade
        let h = 72 + ((fo * fo * fo) >> 16);
        if (h > 176) h = 176;
        let a = fo >> 4;
        if (l < h) {
          let e = (h - l) << 2;
          if (e > 255) e = 255;
          a += (e * (fo > 63 ? 255 : fo << 2)) >> 8;
        }
        if (a > 0) {
          if (a > 255) a = 255;
          r += ((245 - r) * a) >> 8;
          g += ((250 - g) * a) >> 8;
          b += ((248 - b) * a) >> 8;
        }
      }
      const og = OG[p];
      if (og !== 0) {
        r += ((255 - r) * og) >> 8;
        g += ((255 - g) * og) >> 8;
        b += ((252 - b) * og) >> 8;
      }
      // a whale at the surface, over the froth
      if (wa !== 0 && (wk & 8) !== 0) {
        COL(wk & 7);
        r += ((CR - r) * wa) >> 8;
        g += ((CG - g) * wa) >> 8;
        b += ((CB - b) * wa) >> 8;
      }
      // every channel stays inside 0..255: the swell keeps v within -96..96, a glint lifts it
      // below 230, and each layer after that only moves a channel toward a colour of 0..255
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
