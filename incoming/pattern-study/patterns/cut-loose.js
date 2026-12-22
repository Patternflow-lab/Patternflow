// ===== Patternflow pattern =====
// Title:   Cut Loose
// Family:  kitefight
// Idea:    Fighter kites have no tail and are steered only through the line: pulled, a kite darts the way its nose points, let slack, it spins where it is until the flyer sees the nose come round and pulls again, so the sky fills with diamonds that turn and dart, and wherever two glass-coated lines cross and saw, one parts and its kite drifts away downwind, tumbling, its cut line trailing under it.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the fighter kites (patang, gudiparan) of India, Pakistan and Afghanistan, flown at Uttarayan and Basant on manja, line coated in glue and powdered glass; original code, pattern round 497.
// Round:   497
// ===============================
// @matrix 64x128
// @knobs Tails=-1..1, Kites=0..4, Edge=-1..1, Hour=-1..1
//
// Knob 1: Tails. How much tail the kites carry. At -1 none has one: every kite is a fighter that spins when its line is slack and darts when it is pulled. At 1 every kite trails a long tail that keeps its nose up, so the sky hangs still and sways. In between each kite has its own share, the tailless ones fighting and the long-tailed ones looking on.
// Knob 2: Kites. How many fly: 3 at 0, 20 at the opening, 36 at 4. New kites climb in from the bottom; kites over the count are reeled in.
// Knob 3: Edge. How sharp the lines are and how keen the flyers. At -1 the lines are plain thread, crossed lines slide over each other and nobody hunts. At 1 every flyer goes after a line and a crossing parts in a second.
// Knob 4: Hour. Where the sun stands. At -1 it is high behind the viewer and the kites are flat colour on a blue sky; at the opening it is low behind the kites and every paper glows with its spars dark inside it; at 1 it has set and the kites are shapes against the afterglow.
//
// What the picture is. Looking up into the sky from among the flyers, whose hands are below the panel. Each kite is a paper diamond on a line that comes up from the bottom edge, nearer kites larger and higher, farther ones smaller, lower toward the horizon and paler in the haze. Where two lines cross and are moving, powdered glass glints at the crossing; when one line parts, its kite tumbles away and shrinks, the cut line hanging under it, the rest of the line falls slack, and a new kite of that flyer climbs from the bottom.
// The model. Integers, 60 steps a second, positions in 256ths of an LED. A kite is a point held within its line's length of a hand 14 LEDs below the panel, and its flyer keeps it over their own part of the sky unless they go hunting. Its flyer wants its nose toward a target: a point in the sky, or a point just under another kite on that kite's line. A fighter is pulled while its nose points within 30 degrees of the target and then moves along its nose; otherwise it is slack, spins toward the target's direction a turn in 1.1 seconds and drifts with the wind. A tail turns a pulled nose up into the wind and slows the spin in proportion; on a slack line nothing holds the nose. A flyer who is not hunting aims a little inside the line's reach and picks the next point on getting there; a hunter climbs to the end of the line to come down across the other one. Two lines crossing on the panel in the upper halves of both wear each other in proportion to how fast both kites move; the one that wears past its strength parts at the crossing.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const NMAX = 36; // kites at most
const PRE = 600; // steps before the first frame
const AY = (H + 14) << 8; // the flyers' hands, under the panel
const VP = 150; // a pulled near kite in an average wind, 256ths of an LED a step
const SPIN = 62; // a slack fighter's spin, 4096ths of a turn a step
const PULLW = 340; // a fighter is pulled while its nose is within this of the target (30 degrees)
const FALL = 90; // steps the parted line takes to fall away
const GLINT = 14; // steps a crossing glints after it last moved
const SNAP = 20; // steps the parting flashes
const LAUNCH = 24; // steps between two kites climbing in
const NT = 12; // points along a tail
const NPAL = 8; // the bright papers; two dark ones follow
const NALL = 10;
const PAPER = [
  [236, 32, 104],
  [255, 158, 24],
  [40, 184, 96],
  [32, 132, 236],
  [250, 242, 226],
  [232, 40, 40],
  [136, 64, 220],
  [255, 224, 40],
  [26, 30, 84],
  [36, 20, 24],
];

// the light at three hours: sun high behind the viewer, low behind the kites, set
const TOP = [
  [52, 112, 214],
  [20, 26, 84],
  [18, 16, 52],
];
const HOR = [
  [168, 208, 240],
  [252, 168, 96],
  [214, 84, 52],
];
const GLOWC = [
  [255, 252, 240],
  [255, 226, 150],
  [255, 150, 70],
];
const GS = [70, 200, 210]; // glow strength
const FL = [228, 64, 24]; // light falling on the paper's face
const BL = [36, 236, 150]; // light through the paper
const DS = [128, 220, 0]; // how much of it is the sun's own, not the sky's behind
const SUNY = [-70, 118, 146]; // the sun's height in LEDs
const SUNX = 14;
const LDARK = [
  [70, 80, 100],
  [60, 36, 40],
  [20, 12, 20],
];
const LGLINT = [
  [255, 255, 255],
  [255, 240, 190],
  [255, 190, 120],
];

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
// the angle off the vertical, 0..512, of a slope k/1024, 0 <= k <= 1024
const ATAN = new Int32Array(1025);
{
  let k = 0;
  for (let a = 0; a <= 512; a++) {
    const t = Math.floor((SIN[a] * 1024) / SIN[1024 - a]);
    while (k <= t && k <= 1024) ATAN[k++] = a;
  }
  while (k <= 1024) ATAN[k++] = 512;
}
// the sun's glow by squared distance in LEDs, a sixteenth at a time
const NG = 2600;
const GLOW = new Int32Array(NG);
for (let k = 0; k < NG; k++) {
  const d2 = k * 16;
  GLOW[k] = Math.floor((256 * 360) / (360 + d2)) + Math.floor((256 * 12) / (12 + d2)) * 2;
}

const FB = new Uint8Array(W * H * 3);
const SKY = new Uint8Array(W * H * 3); // the sky alone, painted again only when the hour turns
let skyK = -99999;
const ROW = new Int32Array(H * 3); // the sky's colour by row

function isqrt(n) {
  if (n <= 0) return 0;
  let res = 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1);
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}

// the heading of (dx, dy): 0 up, 1024 right, 2048 down, 3072 left
function angleOf(dx, dy) {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax <= ay) a = ATAN[((ax * 1024) / ay) | 0];
  else a = 1024 - ATAN[((ay * 1024) / ax) | 0];
  if (dy <= 0) return dx >= 0 ? a : (4096 - a) & 4095;
  return dx >= 0 ? 2048 - a : 2048 + a;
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
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const iabs = (v) => (v < 0 ? -v : v);
// a shift that rounds toward zero, so neither way is favoured
const sh = (v, k) => (v < 0 ? -(-v >> k) : v >> k);
// v a 2^k-th of the way to t, and at least one unit while it is not there
function ease(v, t, k) {
  let d = sh(t - v, k);
  if (d === 0 && t !== v) d = t > v ? 1 : -1;
  return v + d;
}

function newState() {
  const a = () => new Int32Array(NMAX);
  return {
    init: false,
    seed: 1,
    tacc: 0,
    steps: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    g: 256, // the wind, 256ths of its average
    gTo: 256,
    gT: 0,
    lx: 0, // the wind across, 256ths of an LED a step
    lxTo: 0,
    lxT: 0,
    lt: 0, // steps until the next kite may climb in
    on: a(),
    mode: a(), // 0 flown, 1 cut loose, 2 reeled in
    ax: a(), // the flyer's hand
    R: a(), // the line's length
    z: a(), // 0 near .. 255 far
    x: a(),
    y: a(),
    vx: a(),
    vy: a(),
    hd: a(), // the nose, 4096ths of a turn from straight up
    pull: a(),
    toff: a(), // this kite's tail against the knob
    tgt: a(), // the kite whose line it hunts, or -1
    tx: a(),
    ty: a(),
    planT: a(),
    wear: a(),
    str: a(),
    c1: a(),
    c2: a(),
    pat: a(),
    ph: a(),
    slack: a(), // how far short of its length the line is, 16ths of an LED
    cutT: a(),
    dl: a(), // the cut line hanging under a loose kite
    gx: a(), // where its line last sawed another
    gy: a(),
    gt: a(),
    fx: a(), // where its line parted
    fy: a(),
    ft: a(),
    ord: a(), // drawing order, far first
    tlx: new Int32Array(NMAX * NT), // the tail, from the kite's foot down
    tly: new Int32Array(NMAX * NT),
  };
}

function readKnobs(st, kv) {
  st.k1 = clamp(Math.floor(kv[0] * 4096), -4096, 4096);
  st.k2 = clamp(Math.floor(kv[1] * 2048), 0, 8192);
  st.k3 = clamp(Math.floor(kv[2] * 4096), -4096, 4096);
  st.k4 = clamp(Math.floor(kv[3] * 4096), -4096, 4096);
}

// 3 at 0, 20 at the opening, 36 at 4
const countOf = (st) => (st.k2 <= 4096 ? 3 + ((st.k2 * 17) >> 12) : 20 + (((st.k2 - 4096) * 16) >> 12));
const tauOf = (st, i) => clamp(96 + ((st.k1 * 176) >> 12) + st.toff[i], 0, 256);
const aggOf = (st) => {
  const e = (st.k3 + 4096) >> 5;
  return (e * e) >> 8; // 0 at -1, 64 at the opening, 256 at 1
};
// 0 at -1, 10 at -0.5, 48 at the opening, 256 at 1
const edgeOf = (st) => {
  const e = (st.k3 + 4096) >> 5;
  const e2 = (e * e) >> 8;
  return (e2 + ((e2 * e) >> 8)) >> 1;
};

function launch(st, i, inAir) {
  st.on[i] = 1;
  st.mode[i] = 0;
  const z = rndInt(st, 256);
  st.z[i] = z;
  st.ax[i] = (rndInt(st, 72) - 4) << 8;
  st.R[i] = (132 - ((z * 60) >> 8) - rndInt(st, 24)) << 8; // a far flyer's kite stands lower, toward the horizon
  st.toff[i] = rndInt(st, 193) - 96;
  st.c1[i] = rndInt(st, NPAL);
  st.c2[i] = (st.c1[i] + 1 + rndInt(st, NALL - 1)) % NALL;
  st.pat[i] = rndInt(st, 4);
  st.str[i] = (1400 + rndInt(st, 1400)) << 3;
  st.wear[i] = 0;
  st.ph[i] = rndInt(st, 4096);
  st.gt[i] = 0;
  st.ft[i] = 0;
  st.cutT[i] = 0;
  st.planT[i] = 0;
  st.tgt[i] = -1;
  st.pull[i] = 1;
  st.vx[i] = 0;
  st.vy[i] = 0;
  st.slack[i] = 0;
  if (inAir) {
    const a = rndInt(st, 1100) - 550;
    const S = SIN[a & 4095];
    const C = SIN[(a + 1024) & 4095];
    st.x[i] = st.ax[i] + ((S * (st.R[i] >> 8)) >> 6);
    st.y[i] = AY - ((C * (st.R[i] >> 8)) >> 6);
    st.hd[i] = rndInt(st, 4096);
  } else {
    st.x[i] = clamp(st.ax[i], 6 << 8, 58 << 8) + ((rndInt(st, 17) - 8) << 8);
    st.y[i] = (H + 6) << 8;
    st.hd[i] = (4096 - 160 + rndInt(st, 321)) & 4095;
  }
  for (let k = 0; k < NT; k++) {
    st.tlx[i * NT + k] = st.x[i];
    st.tly[i * NT + k] = st.y[i];
  }
}

function plan(st, i, n) {
  const tau = tauOf(st, i);
  st.tgt[i] = -1;
  if (rndInt(st, 256) < ((aggOf(st) * (256 - tau)) >> 8)) {
    let best = -1;
    let bd = 1 << 30;
    for (let t = 0; t < 4; t++) {
      const j = rndInt(st, n);
      if (j === i || !st.on[j] || st.mode[j] !== 0) continue;
      const d = iabs(st.x[j] - st.x[i]) + iabs(st.y[j] - st.y[i]);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (best >= 0) {
      st.tgt[i] = best;
      st.planT[i] = 180 + rndInt(st, 300);
      return;
    }
  }
  st.tx[i] = clamp(st.ax[i] + ((rndInt(st, 45) - 22) << 8), 6 << 8, 58 << 8); // in its own flyer's part of the sky
  st.ty[i] = (6 + rndInt(st, 70)) << 8;
  st.planT[i] = 120 + rndInt(st, 240);
}

function cut(st, i, px, py) {
  st.mode[i] = 1;
  st.cutT[i] = 0;
  const dx = (px - st.x[i]) >> 4;
  const dy = (py - st.y[i]) >> 4;
  st.dl[i] = clamp(isqrt(dx * dx + dy * dy) << 4, 16 << 8, 70 << 8);
  st.fx[i] = px;
  st.fy[i] = py;
  st.ft[i] = FALL;
  st.gt[i] = 0;
}

function flyStep(st, i, n) {
  const tau = tauOf(st, i);
  const fighter = 256 - tau;
  if (st.planT[i] <= 0 || (st.tgt[i] >= 0 && (!st.on[st.tgt[i]] || st.mode[st.tgt[i]] !== 0))) plan(st, i, n);
  st.planT[i]--;
  let tx = st.tx[i];
  let ty = st.ty[i];
  const j = st.tgt[i];
  if (j >= 0) {
    // just under the hunted kite, on its line
    tx = st.x[j] + (((st.ax[j] - st.x[j]) * 64) >> 8);
    ty = st.y[j] + (((AY - st.y[j]) * 64) >> 8);
  }
  const x = st.x[i];
  const y = st.y[i];
  if (y > (H - 14) << 8) ty = 20 << 8; // too low: up
  else if (y < 3 << 8) ty = 50 << 8; // too high: down
  if (x < -6 << 8) tx = 20 << 8;
  else if (x > 70 << 8) tx = 44 << 8;
  if (j < 0) {
    // the line is only so long: a flyer not hunting aims a little inside its reach
    const rx = (tx - st.ax[i]) >> 4;
    const ry = (ty - AY) >> 4;
    const rd = isqrt(rx * rx + ry * ry);
    const rr = (st.R[i] >> 4) - (10 << 4);
    if (rd > rr) {
      tx = st.ax[i] + ((rx * rr) / rd | 0) * 16;
      ty = AY + ((ry * rr) / rd | 0) * 16;
    }
    // there: the flyer picks the next place soon
    if (iabs(tx - x) + iabs(ty - y) < 6 << 8 && st.planT[i] > 20) st.planT[i] = 20;
  }
  const want = angleOf((tx - x) >> 4, (ty - y) >> 4);
  let hd = st.hd[i];
  const e = ((want - hd + 2048) & 4095) - 2048;
  const up = (st.lx * 5) & 4095;
  const eu = ((up - hd + 2048) & 4095) - 2048;
  let pull = iabs(e) < PULLW || (st.pull[i] && iabs(e) < PULLW + 200) ? 1 : 0;
  if (tau > 128) pull = 1;
  let dh = 0;
  if (!pull) dh += sh((e > 0 ? SPIN : -SPIN) * fighter, 8);
  else dh += sh(sh(e, 4) * fighter, 8);
  if (pull) dh += sh(eu * tau, 12); // on a slack line nothing holds it into the wind
  dh += sh(SIN[(st.ph[i] + st.steps * 9) & 4095] * tau, 19);
  hd = (hd + dh) & 4095;
  st.hd[i] = hd;
  st.pull[i] = pull;
  // speed along the nose, or a slack drift
  const depthF = 256 - ((st.z[i] * 150) >> 8);
  let sp = (((VP * st.g) >> 8) * depthF) >> 8;
  sp = (sp * (256 - (tau >> 1))) >> 8;
  let wvx;
  let wvy;
  if (pull) {
    wvx = sh(SIN[hd] * sp, 14);
    wvy = -sh(SIN[(hd + 1024) & 4095] * sp, 14);
  } else {
    wvx = st.lx;
    wvy = 24 - (st.g >> 4);
  }
  st.vx[i] += sh(wvx - st.vx[i], 3);
  st.vy[i] += sh(wvy - st.vy[i], 3);
  let nx = x + st.vx[i];
  let ny = y + st.vy[i];
  // the line holds it within its length of the hand
  const dx4 = (nx - st.ax[i]) >> 4;
  const dy4 = (ny - AY) >> 4;
  const d4 = isqrt(dx4 * dx4 + dy4 * dy4);
  const R4 = st.R[i] >> 4;
  if (d4 > R4) {
    nx = st.ax[i] + (((nx - st.ax[i]) * R4) / d4 | 0);
    ny = AY + (((ny - AY) * R4) / d4 | 0);
    const vr = ((st.vx[i] * dx4 + st.vy[i] * dy4) / d4) | 0;
    if (vr > 0) {
      st.vx[i] -= ((vr * dx4) / d4) | 0;
      st.vy[i] -= ((vr * dy4) / d4) | 0;
    }
    st.slack[i] = 0;
  } else st.slack[i] = R4 - d4;
  st.x[i] = nx;
  st.y[i] = ny;
}

function looseStep(st, i) {
  const t = ++st.cutT[i];
  // it flutters as the line goes, then settles into a slow turn
  st.hd[i] = (st.hd[i] + 40 + (t < 40 ? (40 - t) * 3 : 0)) & 4095;
  const vy = t < 60 ? -10 : clamp(-10 + ((t - 60) >> 3), -10, 22);
  st.vx[i] += sh(st.lx * 2 - st.vx[i], 5);
  st.vy[i] += sh(vy - st.vy[i], 5);
  st.x[i] += st.vx[i];
  st.y[i] += st.vy[i];
  // it falls away downwind, quickly at first
  st.z[i] = Math.min(255, st.z[i] + (t < 90 ? 2 : 1));
  const x = st.x[i];
  const y = st.y[i];
  if (st.z[i] >= 255 || x < -24 << 8 || x > 88 << 8 || y > (H + 24) << 8 || y < -30 << 8) st.on[i] = 0;
}

function reelStep(st, i) {
  st.vx[i] += sh(sh(st.ax[i] - st.x[i], 6) - st.vx[i], 3);
  st.vy[i] += sh(220 - st.vy[i], 3);
  st.x[i] += st.vx[i];
  st.y[i] += st.vy[i];
  st.hd[i] = (st.hd[i] + ((((0 - st.hd[i] + 2048) & 4095) - 2048) >> 4)) & 4095;
  if (st.y[i] > (H + 12) << 8) st.on[i] = 0;
}

// a tail's length in 256ths of an LED, for a kite of half spine a
const tailLen = (a, tau) => (((tau * a) >> 8) * 1080) >> 8;

// the tail hangs from the kite's foot as a chain: each point is drawn down and
// downwind, then set back one segment from the point above it
function tailStep(st, i) {
  const o = i * NT;
  const tau = st.mode[i] === 2 ? 0 : tauOf(st, i);
  const a = 2560 - ((st.z[i] * 1664) >> 8);
  const hd = st.hd[i];
  const fx = st.x[i] - ((SIN[hd] * a) >> 14);
  const fy = st.y[i] + ((SIN[(hd + 1024) & 4095] * a) >> 14);
  st.tlx[o] = fx;
  st.tly[o] = fy;
  const seg = (tailLen(a, tau) / (NT - 1)) | 0;
  if (seg < 64) {
    for (let k = 1; k < NT; k++) {
      st.tlx[o + k] = fx;
      st.tly[o + k] = fy;
    }
    return;
  }
  // one Newton step toward 1/length puts each point back near one segment away
  const s4 = seg >> 4;
  const inv = ((2048 << 12) / (s4 * s4)) | 0;
  for (let k = 1; k < NT; k++) {
    const sway = sh(SIN[(st.ph[i] + st.steps * 40 - k * 300) & 4095] * seg, 16);
    const dx = st.tlx[o + k] + st.lx * 4 + sway - st.tlx[o + k - 1];
    const dy = st.tly[o + k] + (seg >> 2) - st.tly[o + k - 1];
    const r2 = Math.min((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4), 3 * s4 * s4);
    const f = clamp(6144 - ((r2 * inv) >> 12), 1024, 6144);
    st.tlx[o + k] = st.tlx[o + k - 1] + sh(dx * f, 12);
    st.tly[o + k] = st.tly[o + k - 1] + sh(dy * f, 12);
  }
}

// do the lines of i and j cross on the panel? Positions in 16ths of an LED.
function fight(st, i, j, er) {
  const x1 = st.ax[i] >> 4;
  const y1 = AY >> 4;
  const x2 = st.x[i] >> 4;
  const y2 = st.y[i] >> 4;
  const x3 = st.ax[j] >> 4;
  const y3 = y1;
  const x4 = st.x[j] >> 4;
  const y4 = st.y[j] >> 4;
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (d === 0) return;
  const un = (x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3);
  const vn = (x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1);
  if (d > 0) {
    if (un <= 0 || un >= d || vn <= 0 || vn >= d) return;
  } else if (un >= 0 || un <= d || vn >= 0 || vn <= d) return;
  // they saw only up among the kites, in the upper half of both lines
  const t = ((un * 256) / d) | 0;
  if (t < 128 || (((vn * 256) / d) | 0) < 128) return;
  const px = x1 + (((x2 - x1) * t) >> 8);
  const py = y1 + (((y2 - y1) * t) >> 8);
  if (py >= (H - 2) << 4 || py < 0 || px < 0 || px >= W << 4) return;
  const si = iabs(st.vx[i]) + iabs(st.vy[i]);
  const sj = iabs(st.vx[j]) + iabs(st.vy[j]);
  const rate = ((si + sj - 40) * er) >> 9;
  if (rate <= 0) return;
  st.wear[i] += rate;
  st.wear[j] += rate;
  const moving = si + sj > 40;
  if (moving) {
    st.gx[i] = px << 4;
    st.gy[i] = py << 4;
    st.gt[i] = GLINT;
  }
  if (st.wear[i] >= st.str[i]) cut(st, i, px << 4, py << 4);
  else if (st.wear[j] >= st.str[j]) cut(st, j, px << 4, py << 4);
}

function step(st) {
  st.steps++;
  // the wind
  if (--st.gT <= 0) {
    st.gTo = rndInt(st, 8) === 0 ? 420 : 140 + rndInt(st, 232);
    st.gT = 120 + rndInt(st, 420);
  }
  st.g = ease(st.g, st.gTo, 6);
  if (--st.lxT <= 0) {
    st.lxTo = rndInt(st, 41) - 20;
    st.lxT = 300 + rndInt(st, 600);
  }
  st.lx = ease(st.lx, st.lxTo, 5);
  const n = countOf(st);
  if (st.lt > 0) st.lt--;
  for (let i = 0; i < NMAX; i++) {
    if (st.ft[i] > 0) st.ft[i]--;
    if (!st.on[i]) {
      if (i < n && st.lt === 0) {
        launch(st, i, false);
        st.lt = LAUNCH;
      }
      continue;
    }
    if (i >= n && st.mode[i] === 0) st.mode[i] = 2;
    if (st.mode[i] === 0) flyStep(st, i, n);
    else if (st.mode[i] === 1) looseStep(st, i);
    else reelStep(st, i);
    if (st.on[i]) tailStep(st, i);
    if (st.gt[i] > 0) st.gt[i]--;
    st.wear[i] -= st.wear[i] >> 11;
  }
  const er = edgeOf(st);
  for (let i = 0; i < NMAX; i++) {
    if (!st.on[i] || st.mode[i] !== 0) continue;
    for (let j = i + 1; j < NMAX; j++) {
      if (!st.on[j] || st.mode[j] !== 0) continue;
      fight(st, i, j, er);
      if (st.mode[i] !== 0) break;
    }
  }
}

function begin(st) {
  st.seed = rnd32() || 1;
  const n = countOf(st);
  for (let i = 0; i < n; i++) launch(st, i, true);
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

// the hour's two keyframes and the weight between them
const lerp = (a, b, w) => a + (((b - a) * w) >> 8);
const LT = { sx: SUNX, sy: 0, gs: 0, fl: 0, bl: 0, ds: 0, gr: 0, gg: 0, gb: 0, dr: 0, dg: 0, db: 0, lr: 0, lg: 0, lb: 0 };
function light(st) {
  const h = st.k4;
  const k = h <= 0 ? 0 : 1;
  const w = h <= 0 ? (h + 4096) >> 4 : h >> 4;
  const a = k;
  const b = k + 1;
  LT.sy = lerp(SUNY[a], SUNY[b], w);
  LT.gs = lerp(GS[a], GS[b], w);
  LT.fl = lerp(FL[a], FL[b], w);
  LT.bl = lerp(BL[a], BL[b], w);
  LT.ds = lerp(DS[a], DS[b], w);
  LT.gr = lerp(GLOWC[a][0], GLOWC[b][0], w);
  LT.gg = lerp(GLOWC[a][1], GLOWC[b][1], w);
  LT.gb = lerp(GLOWC[a][2], GLOWC[b][2], w);
  LT.dr = lerp(LDARK[a][0], LDARK[b][0], w);
  LT.dg = lerp(LDARK[a][1], LDARK[b][1], w);
  LT.db = lerp(LDARK[a][2], LDARK[b][2], w);
  LT.lr = lerp(LGLINT[a][0], LGLINT[b][0], w);
  LT.lg = lerp(LGLINT[a][1], LGLINT[b][1], w);
  LT.lb = lerp(LGLINT[a][2], LGLINT[b][2], w);
  for (let y = 0; y < H; y++) {
    const f = (y * y) >> 6;
    for (let c = 0; c < 3; c++) {
      const t = lerp(TOP[a][c], TOP[b][c], w);
      const o = lerp(HOR[a][c], HOR[b][c], w);
      ROW[y * 3 + c] = t + (((o - t) * f) >> 8);
    }
  }
}

// the sun's glow, 0..256, at an LED
function glowAt(x, y) {
  const dx = x - LT.sx;
  const dy = y - LT.sy;
  const k = (dx * dx + dy * dy) >> 4;
  return k < NG ? (GLOW[k] * LT.gs) >> 8 : 0;
}

function sky() {
  for (let y = 0; y < H; y++) {
    const r0 = ROW[y * 3];
    const g0 = ROW[y * 3 + 1];
    const b0 = ROW[y * 3 + 2];
    const dy = y - LT.sy;
    const dy2 = dy * dy;
    for (let x = 0; x < W; x++) {
      const dx = x - LT.sx;
      const k = (dx * dx + dy2) >> 4;
      let gw = k < NG ? (GLOW[k] * LT.gs) >> 8 : 0;
      if (gw > 256) gw = 256;
      const p = (y * W + x) * 3;
      SKY[p] = r0 + (((LT.gr - r0) * gw) >> 8);
      SKY[p + 1] = g0 + (((LT.gg - g0) * gw) >> 8);
      SKY[p + 2] = b0 + (((LT.gb - b0) * gw) >> 8);
    }
  }
}

// blend a colour into an LED, a of 256
function mix(x, y, r, g, b, a) {
  if (a <= 0 || x < 0 || y < 0 || x >= W || y >= H) return;
  if (a > 256) a = 256;
  const p = (y * W + x) * 3;
  FB[p] = FB[p] + (((r - FB[p]) * a) >> 8);
  FB[p + 1] = FB[p + 1] + (((g - FB[p + 1]) * a) >> 8);
  FB[p + 2] = FB[p + 2] + (((b - FB[p + 2]) * a) >> 8);
}

// a thread from (x0, y0) through the pull of (cx, cy) to (x1, y1), fading to nothing at (x0, y0)
function thread(x0, y0, cx, cy, x1, y1, a, hz) {
  const adx = iabs(x1 - x0);
  const ady = iabs(y1 - y0);
  const steep = ady >= adx;
  const n = clamp((steep ? ady : adx) >> 8, 4, 200);
  // the curve by forward differences, in 65536ths of an LED
  const Ax = (((cx - x0) * 512) / n) | 0;
  const Ay = (((cy - y0) * 512) / n) | 0;
  const Bx = (((x0 - 2 * cx + x1) * 256) / (n * n)) | 0;
  const By = (((y0 - 2 * cy + y1) * 256) / (n * n)) | 0;
  // the stretch under the panel is skipped: the curve hangs below its chord
  let k = 1;
  const lim = (H + 3) << 8;
  if (y0 > lim && y1 < y0) k = Math.max(1, (((y0 - lim) * n) / (y0 - y1)) | 0);
  let fx = (x0 << 8) + Ax * k + Bx * k * k;
  let fy = (y0 << 8) + Ay * k + By * k * k;
  let gx = Ax + Bx * (2 * k + 1);
  let gy = Ay + By * (2 * k + 1);
  const tstep = (65536 / n) | 0;
  let t16 = tstep * k;
  const alk = (a * (256 - hz)) >> 8;
  let r = 0;
  let g = 0;
  let b = 0;
  let ck = -99;
  for (; k <= n; k++, fx += gx, gx += Bx * 2, fy += gy, gy += By * 2, t16 += tstep) {
    const px = fx >> 8;
    const py = fy >> 8;
    if (py >= (H + 1) << 8 || py < -256 || px < -256 || px >= (W + 1) << 8) continue;
    if (k - ck >= 8) {
      // every eighth point, against the sky behind it: a pale thread on dark sky, a dark one on bright
      ck = k;
      const sp = (clamp(py >> 8, 0, H - 1) * W + clamp(px >> 8, 0, W - 1)) * 3;
      let L = SKY[sp] > SKY[sp + 1] ? SKY[sp] : SKY[sp + 1];
      if (SKY[sp + 2] > L) L = SKY[sp + 2];
      const w = clamp((L - 96) * 3, 0, 256);
      r = LT.lr + (((LT.dr - LT.lr) * w) >> 8);
      g = LT.lg + (((LT.dg - LT.lg) * w) >> 8);
      b = LT.lb + (((LT.db - LT.lb) * w) >> 8);
    }
    const al = (alk * (t16 >> 8)) >> 8;
    // split across the two LEDs either side of the curve
    if (steep) {
      const X = (px - 128) >> 8;
      const f = (px - 128) & 255;
      mix(X, py >> 8, r, g, b, (al * (256 - f)) >> 8);
      mix(X + 1, py >> 8, r, g, b, (al * f) >> 8);
    } else {
      const Y = (py - 128) >> 8;
      const f = (py - 128) & 255;
      mix(px >> 8, Y, r, g, b, (al * (256 - f)) >> 8);
      mix(px >> 8, Y + 1, r, g, b, (al * f) >> 8);
    }
  }
}

// a kite's eight colours: either paper, over a spar or not, upper or lower half
const KC8 = new Int32Array(24);

function kite(st, i) {
  const z = st.z[i];
  const hz = (z * 110) >> 8;
  const a = 2560 - ((z * 1664) >> 8); // half the spine, 10 LEDs near, 3.5 far
  const b = (a * 230) >> 8;
  const ia = (1 << 16) / a | 0;
  const ib = (1 << 16) / b | 0;
  const hd = st.hd[i];
  const S = SIN[hd];
  const C = SIN[(hd + 1024) & 4095];
  const cx = st.x[i];
  const cy = st.y[i];
  // the light through the paper and the haze, once, from the sky behind its middle
  const sp = (clamp(cy >> 8, 0, H - 1) * W + clamp(cx >> 8, 0, W - 1)) * 3;
  const sr = SKY[sp];
  const sg = SKY[sp + 1];
  const sb = SKY[sp + 2];
  let L = sr > sg ? sr : sg;
  if (sb > L) L = sb;
  const lit0 = LT.fl + ((LT.bl * (LT.ds + (((256 - LT.ds) * L) >> 8))) >> 8);
  const litS = (lit0 * (256 - ((LT.bl * 150) >> 8))) >> 8; // a spar's shadow
  for (let q = 0; q < 8; q++) {
    const c = PAPER[q & 1 ? st.c2[i] : st.c1[i]];
    let lit = q & 2 ? litS : lit0;
    if (q & 4) lit = (lit * 232) >> 8;
    for (let k = 0; k < 3; k++) {
      let v = (c[k] * lit) >> 8;
      if (v > 255) v = 255;
      const s = k === 0 ? sr : k === 1 ? sg : sb;
      KC8[q * 3 + k] = v + (((s - v) * hz) >> 8);
    }
  }
  const pat = st.pat[i];
  const pu = (a * 40) >> 8;
  const pv = (b * 60) >> 8;
  const aS = (a * iabs(S)) >> 14;
  const aC = (a * iabs(C)) >> 14;
  const bS = (b * iabs(S)) >> 14;
  const bC = (b * iabs(C)) >> 14;
  const rX = ((aS > bC ? aS : bC) >> 8) + 2;
  const rY = ((aC > bS ? aC : bS) >> 8) + 2;
  const X0 = Math.max(0, (cx >> 8) - rX);
  const X1 = Math.min(W - 1, (cx >> 8) + rX);
  const Y0 = Math.max(0, (cy >> 8) - rY);
  const Y1 = Math.min(H - 1, (cy >> 8) + rY);
  const spars = a >= 768;
  const bow = (a * 80) >> 8;
  for (let Y = Y0; Y <= Y1; Y++) {
    const ry = (Y << 8) + 128 - cy;
    const rx0 = (X0 << 8) + 128 - cx;
    let U = rx0 * S - ry * C;
    let V = rx0 * C + ry * S;
    for (let X = X0; X <= X1; X++, U += S << 8, V += C << 8) {
      const u = U >> 14;
      const v = V >> 14;
      const m = (iabs(u) * ia + iabs(v) * ib) >> 8;
      if (m >= 256 + 64) continue;
      let cov = (((256 - m) * b) >> 8) + 128;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      let q = (pat === 0 ? v < 0 : pat === 1 ? u > pu : pat === 2 ? m < 120 : iabs(v) < pv) ? 1 : 0;
      if (spars && (iabs(v) < 90 || iabs(u - bow) < 90)) q |= 2;
      if (v < 0) q |= 4;
      const o = q * 3;
      if (cov === 256) {
        const p = (Y * W + X) * 3;
        FB[p] = KC8[o];
        FB[p + 1] = KC8[o + 1];
        FB[p + 2] = KC8[o + 2];
      } else mix(X, Y, KC8[o], KC8[o + 1], KC8[o + 2], cov);
    }
  }
}

function tail(st, i) {
  const o = i * NT;
  const hz = (st.z[i] * 110) >> 8;
  const c = PAPER[st.c2[i]];
  const lit = LT.fl + ((LT.bl * (LT.ds + (((256 - LT.ds) * 160) >> 8))) >> 8);
  let r = (c[0] * lit) >> 8;
  let g = (c[1] * lit) >> 8;
  let b = (c[2] * lit) >> 8;
  if (r > 255) r = 255;
  if (g > 255) g = 255;
  if (b > 255) b = 255;
  for (let k = 1; k < NT; k++) {
    const x0 = st.tlx[o + k - 1];
    const y0 = st.tly[o + k - 1];
    const dx = st.tlx[o + k] - x0;
    const dy = st.tly[o + k] - y0;
    const steep = iabs(dy) >= iabs(dx);
    const m = ((steep ? iabs(dy) : iabs(dx)) >> 8) + 1;
    const al = ((256 - hz) * (256 - (((k * 170) / NT) | 0))) >> 8;
    const sx = (dx / m) | 0;
    const sy = (dy / m) | 0;
    for (let j = 1, px = x0 + sx, py = y0 + sy; j <= m; j++, px += sx, py += sy) {
      if (steep) {
        const f = (px - 128) & 255;
        mix((px - 128) >> 8, py >> 8, r, g, b, (al * (256 - f)) >> 8);
        mix(((px - 128) >> 8) + 1, py >> 8, r, g, b, (al * f) >> 8);
      } else {
        const f = (py - 128) & 255;
        mix(px >> 8, (py - 128) >> 8, r, g, b, (al * (256 - f)) >> 8);
        mix(px >> 8, ((py - 128) >> 8) + 1, r, g, b, (al * f) >> 8);
      }
    }
  }
}

// the line parting: a flash that spreads and fades
function snap(st, i, age) {
  const X = st.fx[i] >> 8;
  const Y = st.fy[i] >> 8;
  const a = (((SNAP - age) * 256) / SNAP) | 0;
  const L = 1 + (age >> 1);
  mix(X, Y, 255, 250, 230, a);
  for (let k = 1; k <= L; k++) {
    const w = ((a * (L + 1 - k)) / (L + 1)) | 0;
    mix(X - k, Y, 255, 236, 190, w);
    mix(X + k, Y, 255, 236, 190, w);
    mix(X, Y - k, 255, 236, 190, w);
    mix(X, Y + k, 255, 236, 190, w);
  }
}

function glint(st, i) {
  const X = st.gx[i] >> 8;
  const Y = st.gy[i] >> 8;
  const f = (st.steps + i) & 1 ? 256 : 150;
  const a = (st.gt[i] * f) / GLINT | 0;
  mix(X, Y, 255, 250, 225, a);
  mix(X - 1, Y, 255, 240, 200, a >> 1);
  mix(X + 1, Y, 255, 240, 200, a >> 1);
  mix(X, Y - 1, 255, 240, 200, a >> 1);
  mix(X, Y + 1, 255, 240, 200, a >> 1);
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.init) {
    FB.fill(0);
  } else {
    if (st.k4 !== skyK) {
      skyK = st.k4;
      light(st);
      sky();
    }
    FB.set(SKY);
    // far first
    let m = 0;
    for (let i = 0; i < NMAX; i++) if (st.on[i] || st.ft[i] > 0) st.ord[m++] = i;
    for (let a = 1; a < m; a++) {
      const v = st.ord[a];
      let b = a - 1;
      while (b >= 0 && st.z[st.ord[b]] < st.z[v]) {
        st.ord[b + 1] = st.ord[b];
        b--;
      }
      st.ord[b + 1] = v;
    }
    for (let q = 0; q < m; q++) {
      const i = st.ord[q];
      const hz = (st.z[i] * 110) >> 8;
      const la = 190;
      if (st.ft[i] > 0) {
        // the parted line falling away
        const f = st.ft[i];
        const mx = (st.ax[i] + st.fx[i]) >> 1;
        const my = ((AY + st.fy[i]) >> 1) + (FALL - f) * 90;
        thread(st.ax[i], AY, mx, my, st.fx[i], st.fy[i], (la * f) / FALL | 0, hz);
      }
      if (!st.on[i]) continue;
      if (st.mode[i] === 1) {
        // the cut line hanging under it
        const ex = st.x[i] - st.vx[i] * 24;
        const ey = st.y[i] + st.dl[i];
        thread(ex, ey, st.x[i] - st.vx[i] * 6, st.y[i] + (st.dl[i] >> 1), st.x[i], st.y[i], la, hz);
      } else {
        const sag = 1024 + (st.slack[i] << 6);
        const mx = (st.ax[i] + st.x[i]) >> 1;
        const my = ((AY + st.y[i]) >> 1) + sag;
        thread(st.ax[i], AY, mx, my, st.x[i], st.y[i], la, hz);
      }
      if (st.mode[i] !== 2 && tauOf(st, i) > 40) tail(st, i);
      kite(st, i);
      if (st.gt[i] > 0 && st.mode[i] === 0) glint(st, i);
    }
    // the partings over everything
    for (let i = 0; i < NMAX; i++) if (st.ft[i] > FALL - SNAP) snap(st, i, FALL - st.ft[i]);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
  }
}
