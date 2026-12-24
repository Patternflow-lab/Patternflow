// ===== Patternflow pattern =====
// Title:   Headlong
// Family:  particle
// Fabric:  swarm
// Idea:    A swarm of bright heads rushes along shared currents, each drawing a streak behind it, teal in one current and copper in the next, and on the black between them the currents squeeze together, fan out and split.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 694; particles carried by a flow along the contours of a warped phase field and pulled to tracks beside its bands, drawn as streaks in a buffer that fades
// Round:   694
// ===============================
// @matrix 64x128
// @knobs Law=-1..1, Tail=0..4, Corner=-1..1, Many=-1..1
//
// Knob 1: Law. What the currents obey. At -1 they are straight lanes, one up and the next down; at 0 they wander; at 1 everything is drawn into one whirlpool.
// Knob 2: Tail. How long a streak lasts. At 0 only the heads are left, and they march in ranks of twelve; at 2 each draws a streak of some twenty LEDs; at 4 the streaks run together into ropes.
// Knob 3: Corner. How a current turns. At -1 the swarm runs on straight wires and turns at right angles; at 0 the currents bend; at 1 they curl up into eddies.
// Knob 4: Many. How many there are, and how big. At -1 there are eleven heavy comets; at 0 a hundred and fifty heads, four abreast in each current; at 1 a crowd of 370 that fills the panel.
// Buttons: K1 tap throws the whole swarm outward from the middle; it finds its currents again within two seconds.

const W = 64, H = 128;
const GW = 17, GH = 33, NODES = GW * GH; // the current is worked out every fourth LED and read between
const MAXN = 480;
const TICK = 16667; // microseconds, 60 ticks a second
const PACE = 304; // how fast the water runs, 256ths of an LED a tick
const PULL = 150; // how hard a head is drawn to its own track
const LANE = 1640; // the tilt of the bands: 65536ths of a turn an LED, two bands to a turn
const EDDY = 32768; // how deep the eddies cut, 65536ths of a turn
const RATE = [330000, 1900000, 4300000, -5100000, 3700000, 1500000, 1130000, 2600000, 2100000, -3300000];
const TEAL = [0x000000, 0x04282a, 0x0e6264, 0x3cb0a4, 0xc0f0e0];
const COPPER = [0x000000, 0x301408, 0x90482a, 0xf09a68, 0xffdcc0];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine and cosine of an angle in 65536ths of a turn
const sin = (a) => SIN[(a >> 6) & 1023];
const cos = (a) => SIN[((a >> 6) + 256) & 1023];
const RCP = new Int32Array(1024); // one over n, Q16
for (let i = 0; i < 1024; i++) RCP[i] = Math.floor(65536 / Math.max(1, i));
const LOG = new Int32Array(200); // how far a spiral has wound by each LED out from its middle, 65536ths of a turn
for (let i = 1; i < 200; i++) LOG[i] = LOG[i - 1] + Math.floor(114736 / (2 * i - 1));
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
// what a level of light looks like, 64 of them in each colour; what a panel would not show is left out
const COL = new Int32Array(128);
for (let i = 1; i < 128; i++) {
  const P = i & 64 ? COPPER : TEAL, l = i & 63, k = Math.min(3, l >> 4), f = l - 16 * k;
  let c = 0, most = 0;
  for (let s = 16; s >= 0; s -= 8) {
    const a = (P[k] >> s) & 255, b = (P[k + 1] >> s) & 255, v = a + (((b - a) * f) >> 4);
    c |= v << s;
    if (v > most) most = v;
  }
  COL[i] = most < 20 ? 0 : c;
}
// the way out from the middle of the panel at each node, Q8
const OX = new Int32Array(NODES), OY = new Int32Array(NODES);
for (let j = 0, c = 0; j < GH; j++) for (let i = 0; i < GW; i++, c++) {
  const dx = i * 4 - 32, dy = j * 4 - 64, r = Math.max(1, root((dx * dx + dy * dy) * 256));
  OX[c] = ((dx * 4096) / r) | 0;
  OY[c] = ((dy * 4096) / r) | 0;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}
function newState() {
  const nodes = () => new Int32Array(NODES), heads = () => new Int32Array(MAXN);
  return {
    B: new Uint8Array(W * H), // each LED's level, 0..63, and 64 for copper
    // at each node: the way the water runs, the pull to the middle of the band and the pull a quarter turn on, and which band it is
    VX: nodes(), VY: nodes(), SX: nodes(), SY: nodes(), CX: nodes(), CY: nodes(), BAND: nodes(),
    // the heads: place in Q8 LEDs, ticks to live, own speed and track, how it moves, and which way it goes on the wires
    x: heads(), y: heads(), life: heads(), spd: heads(), track: heads(), dir: heads(), vx: heads(), vy: heads(), left: heads(),
    STAMP: new Uint8Array(16 * 121), half: 0, size: -1,
    ph: new Uint32Array(10), rs: 1, acc: 0, fade: 0, tick: 0, all: 1, burst: 0,
    n: 0, T: 0, M: 1, gap: 0, step: 512, k1: 0, k2: 512, k3: 0, k4: 15,
  };
}

// The water. The currents are the bands of a phase, stripes bent by three waves, and the swarm runs along the bands: down the slope
// of the phase it is pulled, across the slope it runs. Law straightens the stripes or winds them into a spiral, and Corner cuts eddies
// into the same phase, so the same currents close up into rings. One row in four is worked out each tick.
function lay(s, from) {
  const { ph, k1, k3 } = s;
  const p = (i) => ph[i] >>> 16;
  const lanes = k1 < 0 ? -k1 : 0, free = 256 - lanes, reach = k1 > 0 ? 128 + ((k1 * 100) >> 4) : 0, e = k3 > 0 ? k3 : 0;
  const lean = (((sin(p(0)) * 12500 + sin(p(1)) * 5500) >> 14) * free) >> 8, g0 = LANE - ((LANE * e) >> 9), g1 = g0 + (((2048 - g0) * lanes) >> 8);
  const bx = (cos(lean) * g1) >> 14, by = (sin(lean) * g1) >> 14;
  const a0 = (11000 * free) >> 8, a1 = (9000 * free) >> 8, cut = (EDDY * e) >> 8, slope = (((cut * 6434) >> 10) * 1280) >> 16;
  const cx = 512 + ((sin(p(5)) * 110) >> 14), cy = 1024 + ((sin(p(6)) * 260) >> 14), spin = p(7); // the middle of the whirlpool, Q4
  const hold = Math.min(256, s.burst * 4), blast = 200 + s.burst * 6;
  for (let j = from; j < GH; j += 4) {
    const y = j * 4;
    for (let i = 0, c = j * GW; i < GW; i++, c++) {
      const x = i * 4;
      let eq = 0, ex = 0, ey = 0;
      if (e) {
        const X = x * 1280 + p(8) + ((sin(y * 500 + p(9)) * 8000) >> 14), Y = y * 1100 + p(9) + ((sin(x * 700 + p(3)) * 7000) >> 14);
        const sX = sin(X) >> 6, sY = sin(Y) >> 6;
        eq = (((sX * sY) >> 8) * cut) >> 8;
        ex = ((((cos(X) >> 6) * sY) >> 8) * slope) >> 8;
        ey = (((sX * (cos(Y) >> 6)) >> 8) * slope) >> 8;
      }
      let vx = 0, vy = 0, sx = 0, sy = 0, tx = 0, ty = 0, band = 0;
      const dx = x * 16 - cx, dy = y * 16 - cy, r = reach ? root(dx * dx + dy * dy) + 1 : 0, whirl = reach ? clip((reach - r) * 2, 0, 256) : 0;
      for (let part = 0; part < 2; part++) {
        const w = part ? whirl : 256 - whirl;
        if (!w) continue;
        let cq, sq, gx, gy, way = 256;
        if (!part) {
          let q = (x - 32) * bx + (y - 64) * by + 192 * lanes + eq;
          const q0 = x * 620 + y * 540 + p(2), q1 = -x * 760 + y * 420 + p(3), q2 = x * 260 - y * 900 + p(4);
          q += ((sin(q0) * a0) >> 14) + ((sin(q1) * a1) >> 14) + ((sin(q2) * a1) >> 14);
          const d0 = (((cos(q0) * a0) >> 14) * 6434) >> 10, d1 = (((cos(q1) * a1) >> 14) * 6434) >> 10, d2 = (((cos(q2) * a1) >> 14) * 6434) >> 10;
          gx = bx + ex + ((d0 * 620 - d1 * 760 + d2 * 260) >> 16);
          gy = by + ey + ((d0 * 540 + d1 * 420 - d2 * 900) >> 16);
          cq = cos(q), sq = sin(q);
          if (lanes > 40) way = clip(cq >> 4, -360, 360); // every other current runs the other way
        } else {
          // two turns of phase round the middle and a logarithm outward make four arms
          const ir = RCP[Math.min(1023, r >> 2)], ux = clip((dx * ir) >> 10, -256, 256), uy = clip((dy * ir) >> 10, -256, 256);
          const c2 = (ux * ux - uy * uy) >> 8, s2 = (2 * ux * uy) >> 8, a = LOG[Math.min(199, r >> 4)] + spin + eq, ca = cos(a), sa = sin(a);
          const g = Math.min(3500, (ir * 9) >> 4);
          cq = (c2 * ca - s2 * sa) >> 8, sq = (s2 * ca + c2 * sa) >> 8;
          gx = (((ux * 241 - uy * 87) >> 8) * g) >> 8, gy = (((uy * 241 + ux * 87) >> 8) * g) >> 8;
        }
        // squeezed bands are steep, and there the water runs faster
        const ax = abs(gx), ay = abs(gy), m = Math.max(ax, ay) + ((3 * Math.min(ax, ay)) >> 3) + 1, ir = RCP[Math.min(1023, (m >> 3) + 1)];
        const nx = clip((gx * ir) >> 11, -256, 256), ny = clip((gy * ir) >> 11, -256, 256);
        const sp = (((PACE * clip(150 + ((m * 15) >> 8), 170, 340)) >> 8) * way) >> 8;
        const s1 = -((((sq * cq) >> 13) * PULL) >> 14), c1 = (((cq * cq - sq * sq) >> 14) * PULL) >> 14;
        vx += ((-ny * sp) >> 8) * w, vy += ((nx * sp) >> 8) * w;
        sx += ((nx * s1) >> 8) * w, sy += ((ny * s1) >> 8) * w;
        tx += ((nx * c1) >> 8) * w, ty += ((ny * c1) >> 8) * w;
        band += (cq * w) >> 8;
      }
      vx >>= 8, vy >>= 8, sx >>= 8, sy >>= 8, tx >>= 8, ty >>= 8;
      if (hold) {
        vx += ((((OX[c] * blast) >> 8) - vx) * hold) >> 8, vy += ((((OY[c] * blast) >> 8) - vy) * hold) >> 8;
        sx -= (sx * hold) >> 8, sy -= (sy * hold) >> 8, tx -= (tx * hold) >> 8, ty -= (ty * hold) >> 8;
      }
      s.VX[c] = vx, s.VY[c] = vy, s.SX[c] = sx, s.SY[c] = sy, s.CX[c] = tx, s.CY[c] = ty, s.BAND[c] = band;
    }
  }
}
const node = (x, y) => clip((y + 512) >> 10, 0, GH - 1) * GW + clip((x + 512) >> 10, 0, GW - 1);
const wire = (v) => ((v >> 11) << 11) + 1024; // the wires stand 8 LEDs apart

// A head sets out in the middle of a current, where the water comes in if the last one went out, else anywhere. A rank sets out
// together, as many abreast as there are tracks, and row behind row.
function spawn(s, g, edge) {
  const { T, M } = s;
  let x = 0, y = 0, c = 0;
  for (let t = 0; t < 16; t++) {
    let in_ = 61;
    if (edge && t < 6) {
      const u = rnd(s, 384), v = u & 127;
      x = u < 128 ? 0 : u < 256 ? W * 256 - 1 : (v & 63) * 256 + 128;
      y = u < 256 ? v * 256 + 128 : v < 64 ? 0 : H * 256 - 1;
      c = node(x, y);
      in_ = u < 128 ? s.VX[c] : u < 256 ? -s.VX[c] : v < 64 ? s.VY[c] : -s.VY[c];
    } else {
      x = rnd(s, W * 256);
      y = rnd(s, H * 256);
      c = node(x, y);
    }
    if (in_ > 60 && abs(s.BAND[c]) > 13500) break;
  }
  const vx = s.VX[c], vy = s.VY[c], life = 60 + rnd(s, 150), side = s.k1 < -40 ? (s.BAND[c] < 0 ? -3 : 3) : 5;
  const dir = abs(vx) > abs(vy) ? (vx > 0 ? 0 : 2) : vy > 0 ? 1 : 3;
  s.left[g] = M;
  for (let t = 0, i = g * M; t < M; t++, i++) {
    const o = 2 * ((M > 1 ? t : i) % T) - T + 1, off = o * s.gap * side, back = ((t / T) | 0) * 6;
    s.x[i] = x + ((vy * off) >> 8) - vx * back;
    s.y[i] = y - ((vx * off) >> 8) - vy * back;
    if (s.k3 < -100) if (dir & 1) s.x[i] = wire(s.x[i]); else s.y[i] = wire(s.y[i]);
    s.track[i] = o;
    s.life[i] = life;
    s.spd[i] = 216 + rnd(s, 81);
    s.dir[i] = dir, s.vx[i] = vx, s.vy[i] = vy;
  }
}
// The mark a head leaves: a round spot, R sixteenths of an LED from its middle to its rim, at each of 4 x 4 places inside an LED.
function stamps(s, R) {
  const h = (R + 21) >> 4, side = 2 * h - 1, R2 = R * R;
  s.size = R;
  s.half = h - 1;
  for (let p = 0, o = 0; p < 16; p++) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++, o++) {
    const dx = (i - h + 1) * 16 + 6 - (p & 3) * 4, dy = (j - h + 1) * 16 + 6 - (p >> 2) * 4, d = R2 - dx * dx - dy * dy;
    s.STAMP[o] = d <= 0 ? 0 : Math.min(63, Math.floor((d * 110) / R2));
  }
}

function step(s) {
  const { B, VX, VY, SX, SY, CX, CY, BAND, STAMP, ph } = s;
  for (let i = 0; i < 10; i++) ph[i] += RATE[i];
  if (s.burst) s.burst--;
  if (s.all) for (let k = 0; k < 4; k++) lay(s, k); else lay(s, s.tick & 3);
  s.all = 0;
  s.tick++;
  // the streaks fade, each LED by as much, so a streak lasts so many ticks and no longer
  s.fade += Math.floor(16128 / (4 + ((s.k2 * s.k2 * 15) >> 18) - (s.k2 >> 8)));
  const d = s.fade >> 8;
  s.fade &= 255;
  if (d) for (let i = 0; i < W * H; i++) if (B[i]) B[i] = (B[i] & 63) > d ? B[i] - d : 0;
  const h = s.half, side = 2 * h + 1, pace = s.size * 20, wires = s.k3 < 0 ? Math.min(256, (-s.k3 * 5) >> 2) : 0;
  const ex = 8192 + ((sin(ph[5] >>> 16) * 110) >> 10), ey = 16384 + ((sin(ph[6] >>> 16) * 260) >> 10);
  for (let i = 0; i < s.n; i++) {
    if (s.life[i] < 0) continue;
    let x = s.x[i], y = s.y[i], dir = s.dir[i];
    if ((i ^ s.tick) & 1) { // every other tick it looks where the water goes
      const gx = clip(x >> 10, 0, GW - 2), gy = clip(y >> 10, 0, GH - 2), fx = clip((x >> 2) - gx * 256, 0, 256), fy = clip((y >> 2) - gy * 256, 0, 256);
      const c = gy * GW + gx, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2;
      const at = (A) => (A[c] * w0 + A[c + 1] * w1 + A[c + GW] * w2 + A[c + GW + 1] * w3) >> 8;
      const o = s.track[i] * s.gap * 128, co = cos(o), so = sin(o), q = 256 + (((s.spd[i] - 256) * s.step) >> 9);
      s.vx[i] = ((at(VX) * q) >> 8) + ((at(SX) * co + at(CX) * so) >> 14);
      s.vy[i] = ((at(VY) * q) >> 8) + ((at(SY) * co + at(CY) * so) >> 14);
    }
    let vx = s.vx[i], vy = s.vy[i];
    if (wires) {
      // on the wires it goes straight on and turns only at a crossing, when the water has turned; at one crossing in four a little is enough
      const ax = abs(vx), ay = abs(vy), sp = Math.max(ax, ay) + ((3 * Math.min(ax, ay)) >> 3), go = dir < 2 ? sp : -sp, along = dir & 1 ? y : x;
      if ((along - 1024) >> 11 !== (along + go - 1024) >> 11) {
        const on = dir & 1 ? vy : vx, post = ((((dir < 2 ? along + go : along) - 1024) >> 11) << 11) + 1024;
        const across = (dir & 1 ? x : post) >> 11, down = (dir & 1 ? post : y) >> 11, bend = ((across * 37 + down * 101 + across * down * 13) >> 2) & 3;
        if ((dir & 1 ? ax : ay) * 4 > (dir < 2 ? on : -on) * (bend ? 5 : 1)) {
          if (dir & 1) dir = vx > 0 ? 0 : 2, y = post; else dir = vy > 0 ? 1 : 3, x = post;
          s.dir[i] = dir;
        }
      }
      const run = dir < 2 ? sp : -sp, tx = dir & 1 ? (wire(x) - x) >> 2 : run, ty = dir & 1 ? run : (wire(y) - y) >> 2;
      vx += ((tx - vx) * wires) >> 8, vy += ((ty - vy) * wires) >> 8;
    }
    // it takes the colour of the current it is in, or on the wires copper going down and teal any other way
    const hue = (wires > 128 ? dir === 1 : BAND[node(x, y)] < 0) ? 64 : 0;
    const m = Math.max(abs(vx), abs(vy)), sh = m < pace ? 0 : m < 2 * pace ? 1 : m < 4 * pace ? 2 : 3;
    for (let k = 1; k <= 1 << sh; k++) {
      const px = x + ((vx * k) >> sh), py = y + ((vy * k) >> sh), X = (px >> 8) - h, Y = (py >> 8) - h;
      const from = (((py >> 6) & 3) * 4 + ((px >> 6) & 3)) * side * side, i0 = Math.max(0, -X), i1 = Math.min(side, W - X), j1 = Math.min(side, H - Y);
      for (let j = Math.max(0, -Y); j < j1; j++) for (let i = i0; i < i1; i++) {
        const l = STAMP[from + j * side + i], t = (Y + j) * W + X + i;
        if (l > (B[t] & 63)) B[t] = l | hue;
      }
    }
    s.x[i] = x += vx, s.y[i] = y += vy;
    let gone = (x < -512 && vx < 0) || (y < -512 && vy < 0) || (x > W * 256 + 512 && vx > 0) || (y > H * 256 + 512 && vy > 0) ? 1 : 0;
    if (s.k1 > 0 && abs(x - ex) < 700 && abs(y - ey) < 700) gone = 1; // down the whirlpool
    if (m < 130) s.life[i] -= 12; // caught in the eye of an eddy
    if (--s.life[i] < 0 || gone) {
      s.life[i] = -1;
      const g = (i / s.M) | 0;
      if (--s.left[g] <= 0) spawn(s, g, gone);
    }
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const k1 = kn(kv[0], -256, 256), k3 = kn(kv[2], -256, 256), k4 = kn(kv[3], -256, 256);
  if (k1 !== s.k1 || k3 !== s.k3) s.all = 1; // the water turns at once
  s.k1 = k1, s.k2 = kn(kv[1], 0, 1024), s.k3 = k3, s.k4 = k4;
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 10; i++) s.ph[i] = rnd(s, 65536) << 16;
    for (let k = 0; k < 4; k++) lay(s, k);
  }
  // How many tracks a current has, how far apart they are, in 512ths of a band, and how many heads there are. When the streaks
  // are short the heads grow, all keep one pace, and march in ranks of twelve.
  const short = s.k2 < 512 ? 512 - s.k2 : 0;
  const T = k4 < -170 ? 1 : k4 < -85 ? 2 : k4 > 85 ? 6 : k1 < -40 ? 3 : 4, M = s.k2 < 320 && T > 2 ? 12 : 1;
  s.gap = T < 3 ? 60 * (T - 1) : T === 3 ? 60 : T === 4 ? 50 + (short >> 6) : 43;
  s.step = 512 - short;
  let want = k4 < 0 ? 11 + (((256 + k4) * (256 + k4) * 139) >> 16) : 150 + ((k4 * 220) >> 8);
  want -= (want * short) >> 11;
  want += (want * (k3 > 0 ? k3 : 0)) >> 10;
  want -= (want * (k1 < 0 ? -k1 : 0)) >> 10;
  want = M > 1 ? (T === 6 ? 34 : 32) : Math.min(want, MAXN);
  let g = s.n / s.M | 0;
  if (T !== s.T || M !== s.M) {
    if (M !== s.M) g = 0;
    s.T = T, s.M = M;
    for (let i = 0; i < g; i++) s.track[i] = 2 * (i % T) - T + 1;
  }
  for (; g < want; g++) spawn(s, g, 0);
  s.n = want * M;
  const R = (k4 < 0 ? 22 + ((k4 * k4 * 62) >> 16) : 22 - ((k4 * 4) >> 8)) + ((short * 6) >> 9);
  if (R !== s.size) stamps(s, R);
  if (first) for (let i = 0; i < 150; i++) step(s);
  if (input && input.btnPressed && input.btnPressed[0]) s.burst = 90, s.all = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const B = params.st.B;
  for (let i = 0; i < W * H; i++) {
    const c = COL[B[i]];
    if (c) display.setPixel(i & 63, i >> 6, c >> 16, (c >> 8) & 255, c & 255);
  }
}
