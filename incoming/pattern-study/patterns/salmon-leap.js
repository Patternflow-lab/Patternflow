// ===== Patternflow pattern =====
// Title:   Salmon Leap
// Family:  salmonrun
// Idea:    Salmon climb a staircase of falling water by throwing themselves at each fall, most leaps falling short into the foam and a few reaching the lip, or the sheet just under it and swimming the rest up through the white water, so the run backs up in the pool under the highest fall while the river rises and drops under them.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the salmon's leap at a fall, a throw against gravity from the standing wave at its foot that a fish of a given strength can make only so high, and its swim up the sheet when the water is thin enough; original, pattern round 636
// Round:   636
// ===============================
// @matrix 64x128
// @knobs Falls=-1..1, Run=0..4, Spate=-1..1, Tint=-1..1
//
// Knob 1: Falls. How tall the falls are. At -1 the river comes down three low steps over long
// pools and the fish hop each one at the first or second try, so the run streams up the panel.
// At 0 the middle fall is twice the others and many leaps fall back. At 1 it is a tall white fall
// over short pools: no leap clears it, the fish pile up beneath it, and only now and then a strong
// one lands high in the sheet and swims the rest of the way up.
// Knob 2: Run. How many fish are in the river: none yet at 0, a steady run at 2, and at 4
// the pools are crowded and somebody is always in the air.
// Knob 3: Spate. How much water comes down. At -1 the river is low, each fall a strand or two over
// the lowest notch of its lip with wet rock either side, and a fish that reaches the sheet swims up
// it easily. At 1 it is in flood, each fall a curtain across the gorge with foam over half the pool,
// and the water throws back most of the fish that reach it. The river also rises and drops by
// itself after rain upstream, a few times an hour.
// Knob 4: Tint. How far into the autumn the run is. At -1 it is early: the river is clear jade
// off the snow and the fish are fresh from the sea, steel blue backs and silver flanks that flash
// as they turn. At 0 the run is mixed. At 1 it is late: the water is the colour of tea from the
// leaves, the birches over the gorge have gone yellow and the fish are all deep red with olive
// heads and humped backs.
//
// The panel looks up a gorge at a river coming down three falls, each pouring off a ledge into a
// pool and out over the next ledge, with the forest and a strip of sky above the top pool. Each
// ledge has its notches, and the water fills them from the lowest up, so low water splits a fall
// into strands and high water joins them into one sheet. The water drops by gravity: its streaks
// stretch as they fall, and it boils white where it hits the pool. Foam drifts down each pool
// toward the next lip. The fish come in from below. In a pool they cruise and rest; when a fish is
// ready it noses up under a fall into the standing wave at its foot and jumps. Its jump is set by
// its strength and how tall the fall is, and how high it can jump at all is capped. If it reaches
// the lip it is over and swims on; if it reaches the sheet within a swim of the lip and the water
// is thin enough there it swims up through the falling water, tail going hard, until it makes the
// lip or tires and is thrown back. Fish that clear the top fall go on upstream and new ones come
// in below. Sun through the trees moves slowly over the rock and the water, and a cloud now and
// then takes it away.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 360; // ticks run before the panel opens
const NF = 48; // fish slots
const NS = 160; // spray slots
const SKY = 6; // rows of forest and sky over the top pool
const L0 = 13; // the top fall's lip
const GF = 8; // a fish's gravity, Q8 LEDs a tick a tick
const GW = 10; // falling water's, Q8

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const at3 = (A, v) => (v < 0 ? A[0] + tdiv((A[1] - A[0]) * (v + 256), 256) : A[1] + tdiv((A[2] - A[1]) * v, 256));
const cl8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];
const cs = (a) => SIN[(a + 1024) & 4095];
// the angle, of 4096, whose tangent is r/256, for r up to 256, found on the sine above
const AT = new Int32Array(257);
for (let r = 0, a = 0; r <= 256; r++) {
  while (a < 512 && sn(a) * 256 < r * cs(a)) a++;
  AT[r] = a;
}
function iatan2(y, x) {
  const ax = iabs(x), ay = iabs(y);
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? AT[tdiv(ay * 256, ax)] : 1024 - AT[tdiv(ax * 256, ay)];
  if (x < 0) a = 2048 - a;
  if (y < 0) a = 4096 - a;
  return a & 4095;
}
// how long falling water takes to drop u rows from a lip, in sixteenths of a tick: it leaves
// the lip at a third of an LED a tick and gains GW/256 of an LED a tick every tick
const TAU = new Int32Array(H);
for (let u = 0; u < H; u++) {
  const v0 = 85, d = Math.imul(v0, v0) + 2 * GW * 256 * u;
  TAU[u] = tdiv((isqrt(d) - v0) * 16, GW);
}
// the fish's half thickness along its length, tail (0) to snout (31), Q8 LEDs for a fish of
// eleven, and how far the tail swings at each point, of 256
const PRO = [300, 330, 250, 150, 110, 120, 170, 220, 260, 300, 330, 355, 375, 390, 400, 405,
  405, 400, 392, 380, 366, 350, 330, 310, 288, 265, 240, 214, 186, 156, 120, 80];
const SW = [256, 240, 222, 204, 186, 168, 150, 132, 114, 98, 84, 70, 58, 48, 40, 32,
  26, 20, 16, 12, 10, 8, 6, 6, 6, 6, 8, 10, 12, 14, 16, 18];
// the hump of a spawning male, added to the back, Q8 LEDs at full ripeness
const HUMP = [0, 0, 0, 0, 0, 0, 0, 20, 50, 90, 130, 165, 190, 205, 210, 205,
  190, 168, 140, 110, 80, 52, 28, 10, 0, 0, 0, 0, 0, 0, 0, 0];

// how many fish are in the river at each Run: none, sixteen at 2, forty-eight at 4
const runSize = (k2) => (k2 <= 512 ? (k2 * 16) >> 9 : 16 + (((k2 - 512) * 32) >> 9));

function newState() {
  return {
    rs: 1,
    tk: 0,
    acc: 0,
    init: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    kg: -9999,
    // the river
    LP: new Int32Array(3), // lip rows
    PB: new Int32Array(3), // the row each fall reaches its pool
    PT: new Int32Array(4), // each pool's first row: the top pool, then under each fall
    PE: new Int32Array(4), // and the row after its last
    RK: new Uint8Array(H), // what each row is: 0 sky, 1 pool, 2 fall
    RI: new Uint8Array(H), // which pool or fall
    NT: new Int32Array(3 * W), // how low each lip is at each column (water fills the lowest first)
    TH: new Int32Array(3 * W), // this frame: how thick each fall is at each column, 0 to 255
    FB: new Int32Array(3 * W), // and blurred sideways, for the foam and the mist
    RH: new Int32Array(3 * W), // this frame: how many rows of each ledge stand out of the water above its lip
    BH: new Uint8Array(3 * W), // boulders at the foot of each fall, rows
    CO: new Int32Array(W), // each column's streak phase
    STR: new Uint8Array(W * 64), // the streak texture, along the time the water left the lip
    NZ: new Uint8Array(64 * 64), // a noise tile
    SM: new Uint8Array(64 * 64), // and the same smoothed, for foam and churn
    ROCK: new Uint8Array(N * 3), // the wet rock
    TREE: new Int32Array(W), // the forest's edge against the sky
    WALL: new Int32Array(H * 2), // the gorge's walls, left and right, by row
    CX: new Int32Array(W),
    CY: new Int32Array(H),
    flow: 400,
    pul: 0,
    pgo: 0,
    ptm: 3600,
    cloud: 0,
    ctm: 2400,
    cgo: 0,
    // the fish
    FO: new Uint8Array(NF), // 0 none, 1 here
    FS: new Uint8Array(NF), // 0 cruise, 1 hold under a fall, 2 in the air, 3 swimming up a sheet, 4 thrown back, 5 coming in from below, 6 let go downstream
    FL: new Uint8Array(NF), // which pool: 0 the top, 3 the bottom
    FX: new Int32Array(NF),
    FY: new Int32Array(NF),
    VX: new Int32Array(NF),
    VY: new Int32Array(NF),
    TX: new Int32Array(NF),
    TY: new Int32Array(NF),
    FT: new Int32Array(NF),
    FN: new Int32Array(NF), // length, LEDs
    FD: new Int32Array(NF), // facing: 1 right, -1 left
    FP: new Int32Array(NF), // tail phase
    FA: new Int32Array(NF), // heading, of 4096
    FR: new Int32Array(NF), // ripeness against the run's
    FG: new Int32Array(NF), // strength, 160 to 255
    FW: new Int32Array(NF), // swim power left
    FF: new Int32Array(NF), // misses since its last fall cleared: each one lengthens the rest after
    nact: 0,
    spt: 0,
    PC: new Int32Array(4), // fish resting in each pool this tick
    // the spray
    SO: new Uint8Array(NS),
    SX: new Int32Array(NS),
    SY: new Int32Array(NS),
    SVX: new Int32Array(NS),
    SVY: new Int32Array(NS),
    SL: new Int32Array(NS),
    scur: 0,
    F: new Uint8Array(N * 3),
    FM: new Uint8Array(N), // how much foam covers each LED this frame
    HT: new Int32Array(32), // a fish's half thickness along it, under and over the middle line
    HU: new Int32Array(32),
    WO: new Int32Array(32), // and how far its tail has swung
    SC: new Int32Array(12), // this frame's season colours
    LIT: new Int32Array(257), // and its light
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// everything drawn that does not move: the rock, the lips' notches, the forest, the textures
function build(s) {
  for (let i = 0; i < 64 * 64; i++) s.NZ[i] = rnd(s) >>> 24;
  // smooth it: two box blurs five wide, wrapping, then stretched back to 0..255
  const A = new Int32Array(64 * 64), B = new Int32Array(64 * 64);
  for (let i = 0; i < 64 * 64; i++) A[i] = s.NZ[i];
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        let a = 0;
        for (let d = -2; d <= 2; d++) a += A[(y << 6) | ((x + d) & 63)];
        B[(y << 6) | x] = a;
      }
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        let a = 0;
        for (let d = -2; d <= 2; d++) a += B[(((y + d) & 63) << 6) | x];
        A[(y << 6) | x] = tdiv(a, 25);
      }
  }
  let mn = 255, mx = 0;
  for (let i = 0; i < 64 * 64; i++) {
    if (A[i] < mn) mn = A[i];
    if (A[i] > mx) mx = A[i];
  }
  for (let i = 0; i < 64 * 64; i++) s.SM[i] = tdiv((A[i] - mn) * 255, mx - mn + 1);
  // the streaks: each column a run of brighter and darker water, smoothed along the fall
  for (let x = 0; x < W; x++) {
    s.CO[x] = rndi(s, 1024);
    let v = 128;
    for (let j = 0; j < 64; j++) {
      v += rndi(s, 121) - 60;
      v = v < 20 ? 20 : v > 255 ? 255 : v;
      s.STR[x * 64 + j] = v;
    }
  }
  // the lips: a V into the lowest notch, with bumps and second notches
  for (let i = 0; i < 3; i++) {
    const c = i === 1 ? 34 + rndi(s, 14) : 14 + rndi(s, 14);
    const b1 = 6 + rndi(s, 52), b2 = 6 + rndi(s, 52), a1 = rndi(s, 260) - 120, a2 = rndi(s, 200) - 140;
    for (let x = 0; x < W; x++) {
      const d = iabs(x - c);
      let v = 150 + d * 21;
      const e1 = 7 - iabs(x - b1), e2 = 6 - iabs(x - b2);
      if (e1 > 0) v += tdiv(a1 * e1 * e1, 49);
      if (e2 > 0) v += tdiv(a2 * e2 * e2, 36);
      if (v < 120) v = 120;
      s.NT[i * W + x] = v;
    }
  }
  // boulders fallen at the foot of each fall
  for (let i = 0; i < 3; i++) {
    let h = 0;
    for (let x = 0; x < W; x++) {
      h += rndi(s, 3) - 1;
      h = h < -2 ? -2 : h > 3 ? 3 : h;
      s.BH[i * W + x] = h > 0 ? h : 0;
    }
  }
  // the gorge walls, wandering a little row by row
  let wl = 3, wr = 3;
  for (let y = 0; y < H; y++) {
    wl += rndi(s, 3) - 1;
    wr += rndi(s, 3) - 1;
    wl = wl < 1 ? 1 : wl > 5 ? 5 : wl;
    wr = wr < 1 ? 1 : wr > 5 ? 5 : wr;
    s.WALL[y * 2] = wl;
    s.WALL[y * 2 + 1] = W - 1 - wr;
  }
  // the forest's edge: a run of spruce tips
  for (let x = 0; x < W; x++) s.TREE[x] = 2 + rndi(s, 2);
  for (let k = 0; k < 9; k++) {
    const t = rndi(s, W), h = 1 + rndi(s, 3);
    for (let x = t - 2; x <= t + 2; x++) if (x >= 0 && x < W) s.TREE[x] = Math.min(s.TREE[x], 3 - h + iabs(x - t));
  }
  // wet slate in beds, lighter and darker in patches drawn out along the beds, with moss in
  // places and the joints between the beds darker
  const mo = new Int32Array(16 * 32);
  for (let i = 0; i < 16 * 32; i++) mo[i] = rndi(s, 256);
  const bo = rndi(s, 64);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const gx = x >> 2, gy = y >> 2, fx = x & 3, fy = y & 3;
      const g1 = gx + 1 > 15 ? 15 : gx + 1, h1 = gy + 1 > 31 ? 31 : gy + 1;
      const m0 = mo[gy * 16 + gx] * (4 - fx) + mo[gy * 16 + g1] * fx;
      const m1 = mo[h1 * 16 + gx] * (4 - fx) + mo[h1 * 16 + g1] * fx;
      const m = (m0 * (4 - fy) + m1 * fy) >> 4;
      const n = (s.SM[((y & 63) << 6) | ((x >> 1) & 63)] * 3 + s.SM[(((y + 29) & 63) << 6) | ((x + bo) & 63)]) >> 4; // 0..63
      const moss = m > 150 ? (m - 150) * 2 : 0;
      let r = 66 + (n >> 1), g = 69 + (n >> 1), b = 63 + (n >> 2);
      r -= moss >> 2;
      g += moss >> 3;
      b -= moss >> 2;
      // a joint between two beds every nine rows, wandering a row or two
      if ((y + (s.SM[(x + bo) & 63] >> 6) + 900) % 9 === 0) {
        r = (r * 150) >> 8;
        g = (g * 150) >> 8;
        b = (b * 150) >> 8;
      }
      const o = (y * W + x) * 3;
      s.ROCK[o] = cl8(r);
      s.ROCK[o + 1] = cl8(g);
      s.ROCK[o + 2] = cl8(b);
    }
}

// the steps for this Falls: the middle fall grows, the pools give it room
function lay(s) {
  const k1 = s.k1;
  const d0 = at3([5, 9, 12], k1), d1 = at3([5, 20, 50], k1), d2 = d0;
  const qb = 18;
  const q0 = tdiv(H - L0 - qb - d0 - d1 - d2, 2);
  s.LP[0] = L0;
  s.PB[0] = L0 + d0;
  s.LP[1] = s.PB[0] + q0;
  s.PB[1] = s.LP[1] + d1;
  s.LP[2] = s.PB[1] + (H - L0 - qb - d0 - d1 - d2 - q0);
  s.PB[2] = s.LP[2] + d2;
  s.PT[0] = SKY;
  s.PE[0] = L0;
  for (let i = 0; i < 3; i++) {
    s.PT[i + 1] = s.PB[i];
    s.PE[i + 1] = i < 2 ? s.LP[i + 1] : H;
  }
  for (let y = 0; y < H; y++) {
    if (y < SKY) {
      s.RK[y] = 0;
      s.RI[y] = 0;
      continue;
    }
    let k = 1, ix = 0;
    for (let i = 0; i < 3; i++) {
      if (y >= s.LP[i] && y < s.PB[i]) {
        k = 2;
        ix = i;
      }
    }
    if (k === 1) for (let i = 0; i < 4; i++) if (y >= s.PT[i] && y < s.PE[i]) ix = i;
    s.RK[y] = k;
    s.RI[y] = ix;
  }
}

function spray(s, x, y, vx, vy, life) {
  for (let n = 0; n < 8; n++) {
    const i = s.scur;
    s.scur = s.scur + 1 >= NS ? 0 : s.scur + 1;
    if (s.SO[i]) continue;
    s.SO[i] = 1;
    s.SX[i] = x;
    s.SY[i] = y;
    s.SVX[i] = vx;
    s.SVY[i] = vy;
    s.SL[i] = life;
    return;
  }
}
function splash(s, x, y, n, up) {
  for (let k = 0; k < n; k++) spray(s, x + (rndi(s, 512) - 256), y, rndi(s, 160) - 80, -(up >> 2) - rndi(s, up), 20 + rndi(s, 30));
}

// a column of a fall where the water is at least so thick, and under a tall fall where it is
// thin enough to swim, not one another fish is already waiting at, or -1
function pickColumn(s, i, least, most) {
  let any = -1;
  for (let t = 0; t < 12; t++) {
    const x = 4 + rndi(s, W - 8), th = s.TH[i * W + x];
    let near = 0;
    for (let g = 0; g < NF; g++) if (s.FO[g] && s.FS[g] === 1 && s.FL[g] === i + 1 && iabs((s.TX[g] >> 8) - x) < 5) near = 1;
    if (near) continue;
    if (th >= least) {
      if (th <= most) return x;
      any = x;
    }
  }
  return any;
}

function cruise(s, f, l, t) {
  s.FS[f] = 0;
  s.FL[f] = l;
  s.FT[f] = t;
  s.TX[f] = (8 + rndi(s, W - 16)) << 8;
  const top = s.PT[l], bot = s.PE[l];
  const span = bot - top - 4;
  s.TY[f] = (top + 2 + (span > 0 ? rndi(s, span) : 0)) << 8;
}

function spawn(s, f) {
  s.FO[f] = 1;
  s.FS[f] = 5;
  s.FL[f] = 3;
  s.FX[f] = (8 + rndi(s, W - 16)) << 8;
  s.FY[f] = (H + 6) << 8;
  s.VX[f] = 0;
  s.VY[f] = -60 - rndi(s, 40);
  s.FN[f] = 12 + rndi(s, 6);
  s.FD[f] = rndi(s, 2) ? 1 : -1;
  s.FP[f] = rndi(s, 4096);
  s.FA[f] = 3072;
  s.FR[f] = rndi(s, 129) - 64;
  s.FG[f] = 160 + rndi(s, 96);
  s.FT[f] = 0;
  s.FF[f] = 0;
}

function tickFish(s, f) {
  const st = s.FS[f], l = s.FL[f];
  let x = s.FX[f], y = s.FY[f], vx = s.VX[f], vy = s.VY[f];
  if (st === 5) {
    // coming up into the bottom pool from below the panel
    y += vy;
    s.FA[f] = 3072;
    s.FP[f] += 300;
    if (y < (H - 8) << 8) cruise(s, f, 3, 60 + rndi(s, 240));
  } else if (st === 0 || st === 1) {
    const top = s.PT[l] << 8, bot = (s.PE[l] - 1) << 8;
    let tx = s.TX[f], ty = s.TY[f];
    if (st === 1) {
      // nose up under the fall, into the standing wave, at one of four depths
      ty = (s.PB[l - 1] + 2 + (f & 3) * 3) << 8;
      // a place it can get to: the wall a row either side of that depth
      const wy = ty >> 8 < 1 ? 1 : ty >> 8 > H - 2 ? H - 2 : ty >> 8;
      let lo = s.WALL[wy * 2 - 2], hi = s.WALL[wy * 2 - 1];
      for (let r = wy; r <= wy + 1; r++) {
        if (s.WALL[r * 2] > lo) lo = s.WALL[r * 2];
        if (s.WALL[r * 2 + 1] < hi) hi = s.WALL[r * 2 + 1];
      }
      if (tx < (lo + 4) << 8) tx = (lo + 4) << 8;
      if (tx > (hi - 4) << 8) tx = (hi - 4) << 8;
    }
    const dx = tx - x, dy = ty - y;
    const amax = st === 1 ? 24 : 10, vmax = st === 1 ? 110 : 60;
    vx += dx > 0 ? amax : -amax;
    if (iabs(dx) < 512) vx = (vx * 200) >> 8;
    vx = vx > vmax ? vmax : vx < -vmax ? -vmax : vx;
    vy = tdiv(dy, 24);
    vy = vy > 40 ? 40 : vy < -40 ? -40 : vy;
    x += vx;
    y += vy;
    if (st === 0) {
      // keep a body's depth from the nearest fish alongside in the pool, and go on to another
      // depth so as not to come straight back
      for (let g = 0; g < NF; g++) {
        if (g === f || !s.FO[g] || s.FL[g] !== l || s.FS[g] > 1) continue;
        const ey = s.FY[g] - y;
        if (iabs(s.FX[g] - x) < 4096 && iabs(ey) < 1280) {
          y += ey > 0 ? -16 : 16;
          let t = y + (ey > 0 ? -1536 : 1536);
          if (t < (s.PT[l] + 2) << 8) t = (s.PT[l] + 2) << 8;
          if (t > (s.PE[l] - 2) << 8) t = (s.PE[l] - 2) << 8;
          s.TY[f] = t;
          break;
        }
      }
    }
    if (y < top + 256) y = top + 256;
    if (y > bot) y = bot;
    if (x < (s.WALL[(y >> 8) * 2] + 4) << 8) x = (s.WALL[(y >> 8) * 2] + 4) << 8;
    if (x > (s.WALL[(y >> 8) * 2 + 1] - 4) << 8) x = (s.WALL[(y >> 8) * 2 + 1] - 4) << 8;
    if (vx > 6) s.FD[f] = 1;
    else if (vx < -6) s.FD[f] = -1;
    s.FP[f] += 90 + iabs(vx) * 3;
    s.FT[f]--;
    if (st === 0) {
      // swim level, a little nose up or down with the depth change
      const want = s.FD[f] > 0 ? 0 : 2048;
      const tilt = vy * 3 * s.FD[f];
      s.FA[f] = (want + tilt) & 4095;
      if (iabs(dx) < 768 && s.FT[f] > 0) {
        s.TX[f] = (8 + rndi(s, W - 16)) << 8;
        s.TY[f] = (s.PT[l] + 2 + rndi(s, s.PE[l] - s.PT[l] - 3)) << 8;
      }
      if (s.FT[f] <= 0) {
        // tired out in a crowded pool, it lets the river take it, tail first, over the next lip
        let down = -1;
        if (l > 0 && s.FF[f] >= 2 && s.PC[l] > 12) down = l === 3 ? 8 + rndi(s, W - 16) : pickColumn(s, l, 40, 255);
        if (l === 0) {
          s.FO[f] = 0;
          s.nact--;
        } else if (down >= 0) {
          s.FS[f] = 6;
          s.TX[f] = down << 8;
          s.VY[f] = 0;
          return;
        } else {
          const c = pickColumn(s, l - 1, 24, s.PB[l - 1] - s.LP[l - 1] > 28 ? 110 : 255);
          if (c >= 0) {
            s.FS[f] = 1;
            s.TX[f] = c << 8;
            s.FT[f] = 40 + rndi(s, 90);
          } else s.FT[f] = 60 + rndi(s, 120);
        }
      }
    } else {
      // turn head up while waiting, then jump
      const d = (3072 - s.FA[f]) & 4095;
      s.FA[f] = (s.FA[f] + (d < 2048 ? tdiv(d, 10) : -tdiv(4096 - d, 10))) & 4095;
      if (s.FT[f] <= 0 && (iabs(dx) < 512 || s.FT[f] < -90)) {
        const i = l - 1;
        const tc = s.TH[i * W + (x >> 8)];
        if (tc < 8) cruise(s, f, l, 30 + rndi(s, 100));
        else {
          // the jump: as high as the fall wants, give or take, but never more than a fish can
          // a fish jumps as high as it can on the day, half to all of its best, and not much
          // higher than a low step needs
          const need = (s.PB[i] - s.LP[i] + 3) << 8;
          const cap = Math.imul(s.FG[f], 30); // its best, Q8 LEDs
          let h = (cap * (128 + rndi(s, 129))) >> 8;
          const over = (need * (300 + rndi(s, 120))) >> 8;
          if (h > over) h = over;
          vy = -isqrt(2 * GF * h);
          vx = rndi(s, 41) - 20;
          s.FS[f] = 2;
          s.FW[f] = 0;
          splash(s, x, y, 8, 220);
        }
      }
    }
  } else if (st === 2 || st === 4) {
    // in the air, or thrown back down the sheet
    const i = l - 1;
    vy += GF;
    x += vx;
    y += vy;
    if (st === 2) {
      s.FA[f] = iatan2(vy, vx);
      s.FP[f] += 260;
      const lip = s.LP[i] << 8;
      const col = x >> 8 < 0 ? 0 : x >> 8 > W - 1 ? W - 1 : x >> 8;
      const th = s.TH[i * W + col];
      if (vy < 0 && y < lip + (s.FN[f] << 6)) {
        // over the lip
        s.FY[f] = lip - 256;
        s.FX[f] = x;
        s.VX[f] = 0;
        s.VY[f] = 0;
        splash(s, x, lip, 6, 160);
        s.FF[f] = 0;
        cruise(s, f, i, i ? 120 + rndi(s, 400) : 50 + rndi(s, 60));
        s.FY[f] = (s.PE[i] - 2) << 8;
        return;
      }
      if (vy >= 0 && th > 24) {
        // at the top of the jump: can it swim the rest?
        const left = (y - lip) >> 8;
        const reach = (((s.FG[f] - 110) * (300 - th)) >> 10) + 6;
        if (left <= reach) {
          s.FS[f] = 3;
          s.FW[f] = 104 + (s.FG[f] >> 2);
          vy = 0;
        } else s.FS[f] = 4;
      }
    } else {
      // thrown back: tumble
      s.FA[f] = (s.FA[f] + 140) & 4095;
      s.FP[f] += 120;
    }
    if (y >= (s.PB[i] + 1) << 8 && vy > 0) {
      splash(s, x, y, 10, 260);
      s.FX[f] = x;
      s.FY[f] = y;
      // missed: rest, longer for every miss
      s.FF[f] = s.FF[f] < 8 ? s.FF[f] + 1 : 8;
      cruise(s, f, l, 150 + rndi(s, 400) + s.FF[f] * 150);
      s.TY[f] = y + 512;
      return;
    }
  } else if (st === 6) {
    // carried down the pool, head into the current and the tail slack
    vx += s.TX[f] > x ? 6 : -6;
    vx = vx > 40 ? 40 : vx < -40 ? -40 : vx;
    vy = vy < 36 ? vy + 1 : 36;
    x += vx;
    y += vy;
    s.FA[f] = (3072 + (sn(s.FP[f]) >> 9)) & 4095;
    s.FP[f] += 70;
    const wy = y >> 8 > H - 1 ? H - 1 : y >> 8;
    if (x < (s.WALL[wy * 2] + 4) << 8) x = (s.WALL[wy * 2] + 4) << 8;
    if (x > (s.WALL[wy * 2 + 1] - 4) << 8) x = (s.WALL[wy * 2 + 1] - 4) << 8;
    if (l === 3) {
      if (y > (H + 8) << 8) {
        s.FO[f] = 0;
        s.nact--;
        return;
      }
    } else if (y >= (s.LP[l] - 1) << 8) {
      // over the lip and down the next fall, the way a missed leap comes down
      s.FS[f] = 4;
      s.FL[f] = l + 1;
      y = s.LP[l] << 8;
      vy = 20;
      vx = rndi(s, 21) - 10;
    }
  } else if (st === 3) {
    // swimming up through the falling water, tail going hard
    const i = l - 1;
    const col = x >> 8 < 0 ? 0 : x >> 8 > W - 1 ? W - 1 : x >> 8;
    const th = s.TH[i * W + col];
    const push = 20 + ((th * 90) >> 8);
    s.FW[f] -= 1;
    vy = push - s.FW[f];
    vy = vy > 80 ? 80 : vy;
    y += vy;
    s.FA[f] = 3072 + (sn(s.FP[f]) >> 8);
    s.FP[f] += 420;
    if (rndi(s, 4) === 0) spray(s, x + rndi(s, 1024) - 512, y - (s.FN[f] << 7), rndi(s, 120) - 60, -40 - rndi(s, 60), 18);
    if (y < (s.LP[i] << 8) + (s.FN[f] << 6)) {
      splash(s, x, s.LP[i] << 8, 6, 160);
      s.FX[f] = x;
      s.FF[f] = 0;
      cruise(s, f, i, i ? 120 + rndi(s, 400) : 50 + rndi(s, 60));
      s.FY[f] = (s.PE[i] - 2) << 8;
      s.VX[f] = 0;
      s.VY[f] = 0;
      return;
    }
    if (vy > 30 || th < 6) s.FS[f] = 4;
  }
  s.FX[f] = x;
  s.FY[f] = y;
  s.VX[f] = vx;
  s.VY[f] = vy;
}

function tick(s) {
  // the river rises after rain upstream and falls away again
  if (--s.ptm <= 0) {
    s.pgo = s.pgo ? 0 : 120 + rndi(s, 240);
    s.ptm = s.pgo ? 900 + rndi(s, 1500) : 4000 + rndi(s, 9000);
  }
  s.pul += s.pgo > s.pul ? (s.pgo - s.pul + 255) >> 8 : -((s.pul - s.pgo + 511) >> 9);
  s.flow = at3([170, 390, 700], s.k3) + s.pul;
  // a cloud over the sun now and then
  if (--s.ctm <= 0) {
    s.cgo = s.cgo ? 0 : 1;
    s.ctm = s.cgo ? 600 + rndi(s, 1800) : 2400 + rndi(s, 6000);
  }
  s.cloud += s.cgo ? (s.cloud < 160 ? 1 : 0) : s.cloud > 0 ? -1 : 0;
  // how thick each fall is at each column, and blurred
  for (let i = 0; i < 3; i++) {
    for (let x = 0; x < W; x++) {
      const wob = (sn(x * 97 + Math.imul(s.tk, 23) + i * 1300) + sn(x * 61 - Math.imul(s.tk, 17))) >> 10;
      const v = (s.flow - s.NT[i * W + x] + wob) * 2;
      s.TH[i * W + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    for (let x = 0; x < W; x++) {
      let a = 0;
      for (let d = -3; d <= 3; d++) {
        const q = x + d < 0 ? 0 : x + d > W - 1 ? W - 1 : x + d;
        a += s.TH[i * W + q];
      }
      s.FB[i * W + x] = tdiv(a, 7);
      const e = s.NT[i * W + x] - s.flow;
      s.RH[i * W + x] = e <= 0 ? 0 : e >= 240 ? 7 : 1 + tdiv(e, 40);
    }
  }
  // spray off the foot of each fall
  for (let i = 0; i < 3; i++) {
    const x = 3 + rndi(s, W - 6), th = s.TH[i * W + x];
    if (th > 0 && rndi(s, 256) < th) spray(s, (x << 8) + rndi(s, 256), (s.PB[i] - 1) << 8, rndi(s, 100) - 50, -60 - rndi(s, 90 + (th >> 1)), 16 + rndi(s, 24));
  }
  for (let i = 0; i < NS; i++) {
    if (!s.SO[i]) continue;
    s.SVY[i] += 5;
    s.SX[i] += s.SVX[i];
    s.SY[i] += s.SVY[i];
    if (--s.SL[i] <= 0 || s.SY[i] >= H << 8) s.SO[i] = 0;
  }
  // the run: keep it at its size, a fish at a time
  const want = runSize(s.k2);
  if (s.spt > 0) s.spt--;
  if (s.nact < want && s.spt === 0) {
    for (let f = 0; f < NF; f++)
      if (!s.FO[f]) {
        spawn(s, f);
        s.nact++;
        break;
      }
    s.spt = 20 + rndi(s, 50);
  }
  if (s.nact > want) {
    // the extra ones drop back out of the bottom pool
    for (let f = NF - 1; f >= 0; f--)
      if (s.FO[f] && s.FL[f] === 3 && s.FS[f] === 0) {
        s.FO[f] = 0;
        s.nact--;
        break;
      }
  }
  // how full each pool is
  for (let l = 0; l < 4; l++) s.PC[l] = 0;
  for (let f = 0; f < NF; f++) if (s.FO[f] && s.FS[f] <= 1) s.PC[s.FL[f]]++;
  for (let f = 0; f < NF; f++) if (s.FO[f]) tickFish(s, f);
  s.tk++;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (s.k1 !== s.kg) {
    s.kg = s.k1;
    lay(s);
  }
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    build(s);
    s.ptm = 1800 + rndi(s, 3600);
    s.ctm = 1200 + rndi(s, 3000);
    // a run already in the river: fish in every pool
    const want = runSize(s.k2);
    for (let f = 0; f < want && f < NF; f++) {
      spawn(s, f);
      s.nact++;
      const l = 1 + rndi(s, 3);
      s.FY[f] = (s.PT[l] + 2) << 8;
      cruise(s, f, l, 30 + rndi(s, 400));
      s.FY[f] = s.TY[f];
      s.FX[f] = s.TX[f];
    }
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

function add(F, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  const R = F[o] + r, G = F[o + 1] + g, B = F[o + 2] + b;
  F[o] = R > 255 ? 255 : R;
  F[o + 1] = G > 255 ? 255 : G;
  F[o + 2] = B > 255 ? 255 : B;
}

// the season's colours, early, in the middle and late: the pool at its top and its bottom, the
// falling water, the woods along the sky
const SEA = [
  [18, 92, 108, 4, 52, 84, 214, 240, 252, 14, 34, 28],
  [22, 86, 84, 6, 54, 68, 222, 240, 246, 14, 34, 24],
  [86, 70, 30, 46, 34, 12, 244, 236, 204, 96, 72, 16],
];
// 65536 over each reach of the boil under a fall
const RC = new Int32Array(64);
for (let r = 1; r < 64; r++) RC[r] = tdiv(65536, r);

// the fish's colours at each ripeness: back, flank, belly, head; silver to red
const CS = [
  [52, 78, 104], [176, 190, 200], [214, 220, 224], [70, 92, 112],
];
const CR = [
  [96, 18, 20], [196, 34, 30], [170, 60, 48], [58, 86, 50],
];

// how much of a fish in a pool shows: less the deeper it is, and fading out as it goes on
// upstream from the top pool under the glassy water
function poolVis(s, f) {
  const l = s.FL[f];
  let vis = 256 - ((s.FY[f] >> 8) - s.PT[l]) * 3;
  vis = vis < 208 ? 208 : vis > 256 ? 256 : vis;
  if (l === 0) {
    const fade = s.FT[f] * 4;
    if (fade < vis) vis = fade < 0 ? 0 : fade;
  }
  return vis;
}

// a fish's shadow on the bed of the pool, down and right of it: a soft ellipse
function drawShadow(s, f, F) {
  const len = s.FN[f];
  const X = s.FX[f] + 384, Y = s.FY[f] + 640;
  const L = len << 7, Hh = tdiv(len * 400, 11);
  const kx = tdiv(1 << 24, L), ky = tdiv(1 << 24, Hh);
  const ex = (L >> 8) + 1, ey = (Hh >> 8) + 1, cx = X >> 8, cy = Y >> 8;
  const str = (poolVis(s, f) * 5) >> 3;
  for (let y = cy - ey; y <= cy + ey; y++) {
    if (y < 0 || y >= H || s.RK[y] !== 1) continue;
    const uy = (((y << 8) + 128 - Y) * ky) >> 16;
    const e0 = uy * uy;
    if (e0 >= 65536) continue;
    for (let x = cx - ex; x <= cx + ex; x++) {
      if (x < 0 || x >= W) continue;
      const ux = (((x << 8) + 128 - X) * kx) >> 16;
      const e = ux * ux + e0;
      if (e >= 65536) continue;
      const p = y * W + x, o = p * 3;
      const w = (((((65536 - e) >> 8) * str) >> 8) * (255 - s.FM[p])) >> 8;
      F[o] -= (F[o] * w) >> 8;
      F[o + 1] -= (F[o + 1] * w) >> 8;
      F[o + 2] -= (F[o + 2] * w) >> 8;
    }
  }
}

function drawFish(s, f, F) {
  const st = s.FS[f], l = s.FL[f];
  const X = s.FX[f], Y = s.FY[f], len = s.FN[f];
  const half = len << 7;
  const a = s.FA[f], c = cs(a), sa = sn(a);
  const mir = st <= 1 && s.FD[f] < 0 ? -1 : 1;
  const inv = tdiv(32 << 16, half * 2);
  const rp0 = s.k4 + s.FR[f];
  const rp = rp0 < -256 ? 0 : rp0 > 256 ? 256 : (rp0 + 256) >> 1; // 0 silver .. 256 red
  const col = [0, 0, 0, 0].map((_, k) => [
    CS[k][0] + (((CR[k][0] - CS[k][0]) * rp) >> 8),
    CS[k][1] + (((CR[k][1] - CS[k][1]) * rp) >> 8),
    CS[k][2] + (((CR[k][2] - CS[k][2]) * rp) >> 8),
  ]);
  const hump = (rp * rp) >> 8;
  const wag = st === 3 ? 260 : st === 2 ? 170 : 120;
  const fp = s.FP[f];
  // how much of the fish shows: all of it in the air or a sheet, less the deeper it is in a pool
  const vis = st <= 1 || st >= 5 ? poolVis(s, f) : 256;
  const flash = st === 2 || st === 3 ? (sn(fp >> 1) > 9000 ? ((256 - rp) * 140) >> 8 : 0) : sn(fp >> 2) > 15500 ? ((256 - rp) * 90) >> 8 : 0;
  // its thickness under and over the middle line, and the tail's swing, along its length
  const HT = s.HT, HU = s.HU, WO = s.WO;
  let mh = 0;
  for (let i = 0; i < 32; i++) {
    HT[i] = tdiv(PRO[i] * len, 11);
    HU[i] = HT[i] + ((HUMP[i] * hump) >> 8);
    if (HU[i] > mh) mh = HU[i];
    WO[i] = (sn(fp - i * 150) * wag * SW[i]) >> 22;
  }
  // one LED of the fish, v across it and iu along it
  const lay = (x, y, v, iu) => {
      const ht = v < 0 ? HU[iu] : HT[iu];
      const av = iabs(v);
      const m = ht - av;
      if (m <= -64) return;
      let cov = m >= 64 ? 256 : (m + 64) << 1;
      // the forked tail: a notch in the middle of the fin
      if (iu < 3 && av < 110) cov = tdiv(cov * av, 110);
      let k = 1;
      if (iu >= 26) k = 3;
      else if (v < -(ht >> 2)) k = 0;
      else if (v > ht >> 1) k = 2;
      let r = col[k][0], g = col[k][1], b = col[k][2];
      if (k === 1 && flash) {
        r += flash;
        g += flash;
        b += flash;
      }
      if (iu < 5) {
        r = (r * 180) >> 8;
        g = (g * 180) >> 8;
        b = (b * 180) >> 8;
      }
      // the eye
      if (iu === 28 && v < 0 && v > -(ht >> 1) - 40) {
        r = 20;
        g = 20;
        b = 16;
      }
      let w = (cov * vis) >> 8;
      const o = (y * W + x) * 3;
      if (st <= 1 || st >= 5) {
        // in a pool it goes behind the rock: the walls, a ledge out of the water, a boulder
        const fv = s.FM[y * W + x];
        if (fv === 255) return;
        w = (w * (255 - (fv >> 2))) >> 8;
      }
      F[o] = F[o] + (((r > 255 ? 255 : r) - F[o]) * w >> 8);
      F[o + 1] = F[o + 1] + (((g > 255 ? 255 : g) - F[o + 1]) * w >> 8);
      F[o + 2] = F[o + 2] + (((b > 255 ? 255 : b) - F[o + 2]) * w >> 8);
  };
  if (st === 0) {
    // cruising, it lies nearly level: a column at a time, and only the rows its body covers there
    const fd = s.FD[f];
    for (let x = (X >> 8) - (len >> 1) - 1; x <= (X >> 8) + (len >> 1) + 1; x++) {
      if (x < 0 || x >= W) continue;
      const dx = (x << 8) + 128 - X;
      const u = dx * fd;
      if (u <= -half || u >= half) continue;
      const iu = ((u + half) * inv) >> 16;
      const vc = ((dx * sa * fd) >> 14) + WO[iu];
      const ya = ((Y - 128 + vc - HU[iu] - 64) >> 8) + 1, yb = (Y - 129 + vc + HT[iu] + 64) >> 8;
      for (let y = ya; y <= yb; y++) if (y >= 0 && y < H) lay(x, y, (y << 8) + 128 - Y - vc, iu);
    }
    return;
  }
  // turned any way: the box it fits in, its length, its depth and the tail's swing
  const Ru = half + 256, Rv = mh + wag + 64, ac = iabs(c), as = iabs(sa);
  const ex = ((ac * Ru + as * Rv) >> 22) + 1, ey = ((as * Ru + ac * Rv) >> 22) + 1;
  const x0 = (X >> 8) - ex, x1 = (X >> 8) + ex, y0 = (Y >> 8) - ey, y1 = (Y >> 8) + ey;
  for (let y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    const dy = (y << 8) + 128 - Y;
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || x >= W) continue;
      const dx = (x << 8) + 128 - X;
      const u = (dx * c + dy * sa) >> 14;
      if (u <= -half || u >= half) continue;
      const iu = ((u + half) * inv) >> 16;
      lay(x, y, ((-dx * sa + dy * c) >> 14) * mir - WO[iu], iu);
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  const F = s.F, FM = s.FM;
  const t = s.tk;
  // sun through the trees: two slow ripples across and down, multiplied; a cloud flattens it
  for (let x = 0; x < W; x++) s.CX[x] = 8192 + ((sn(x * 53 + (Math.imul(t, 7) >> 2)) + sn(x * 29 - (Math.imul(t, 11) >> 3) + 900)) >> 2);
  for (let y = 0; y < H; y++) s.CY[y] = 8192 + ((sn(y * 23 + (Math.imul(t, 5) >> 2)) + sn(y * 41 - (Math.imul(t, 13) >> 4) + 2100)) >> 2);
  // the light for each product of the two ripples; under a cloud it all goes to one grey level
  const cloud = s.cloud, LIT = s.LIT;
  for (let q = 0; q <= 256; q++) {
    const li = 150 + ((q * 5) >> 3);
    LIT[q] = li + (((180 - li) * cloud) >> 8);
  }
  // the season
  const SC = s.SC, k4 = s.k4;
  for (let k = 0; k < 12; k++) SC[k] = k4 < 0 ? SEA[1][k] + tdiv((SEA[0][k] - SEA[1][k]) * -k4, 256) : SEA[1][k] + tdiv((SEA[2][k] - SEA[1][k]) * k4, 256);
  const p0 = SC[0], p1 = SC[1], p2 = SC[2], p3 = SC[3], p4 = SC[4], p5 = SC[5];
  const w0 = SC[6], w1 = SC[7], w2 = SC[8], t0r = SC[9], t0g = SC[10], t0b = SC[11];
  const fl7 = s.flow >> 7;
  for (let y = 0; y < H; y++) {
    const rk = s.RK[y], ri = s.RI[y];
    const wl = s.WALL[y * 2], wr = s.WALL[y * 2 + 1];
    const cy = s.CY[y];
    // what stays the same along the row
    let u = 0, ru = 0, d = 0, depth = 1, fr = 0, pr = 0, pg = 0, pb = 0, rw = 0, rr = 0, n1r = 0, n2r = 0, thr = 0;
    if (rk === 2) {
      u = y - s.LP[ri];
      ru = tdiv(u << 8, s.PB[ri] - s.LP[ri]);
    } else if (rk === 1) {
      d = y - s.PT[ri];
      depth = s.PE[ri] - s.PT[ri];
      fr = tdiv(d * 256, depth);
      pr = p0 + (((p3 - p0) * fr) >> 8);
      pg = p1 + (((p4 - p1) * fr) >> 8);
      pb = p2 + (((p5 - p2) * fr) >> 8);
      if (d < 2) {
        pr += 26;
        pg += 30;
        pb += 30;
      }
      if (d === depth - 1) {
        // the front lip, where the water bends over into the next fall
        pr += 30;
        pg += 40;
        pb += 40;
      }
      rw = tdiv((depth - d) << 8, depth);
      rr = ((((d << 3) - (t >> 1)) >> 3) & 63) << 6;
      n1r = ((d * 3 + (t >> 1)) & 63) << 6;
      n2r = ri > 0 ? ((((d << 4) - t) >> 4) & 63) << 6 : ((((d << 3) + (t >> 2)) >> 3) & 63) << 6;
      thr = 165 - ((s.flow - 390) >> 4) + ((fr * 70) >> 8);
    }
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3, p = y * W + x;
      // light on this LED
      const li = LIT[Math.imul(s.CX[x], cy) >> 20];
      let r, g, b;
      FM[p] = 0;
      if (rk === 0) {
        // sky and the forest's edge
        if (y < s.TREE[x]) {
          r = 150 + y * 6;
          g = 176 + y * 4;
          b = 186;
        } else {
          r = t0r;
          g = t0g;
          b = t0b;
        }
        r = (r * li) >> 8;
        g = (g * li) >> 8;
        b = (b * li) >> 8;
      } else if (x < wl || x > wr) {
        FM[p] = 255;
        r = (s.ROCK[o] * li) >> 8;
        g = (s.ROCK[o + 1] * li) >> 8;
        b = (s.ROCK[o + 2] * li) >> 8;
      } else if (rk === 2) {
        // a fall: the rock face behind, the falling water over it
        const t0 = s.TH[ri * W + x], tb = (s.FB[ri * W + x] * ru) >> 8;
        const th = t0 > tb ? t0 : tb;
        // the face under the ledge is in its shadow at the top
        const sh = u < 3 ? 120 + u * 30 : 200;
        r = (((s.ROCK[o] * li) >> 8) * sh) >> 8;
        g = (((s.ROCK[o + 1] * li) >> 8) * sh) >> 8;
        b = (((s.ROCK[o + 2] * li) >> 8) * sh) >> 8;
        if (th > 0) {
          const ph = ((t << 4) - TAU[u] + s.CO[x]) >> 6;
          const sv = s.STR[x * 64 + (ph & 63)];
          let wr2, wg, wb;
          if (u < 2) {
            // the glassy tongue over the lip
            wr2 = 70 + (sv >> 2);
            wg = 120 + (sv >> 2);
            wb = 112 + (sv >> 2);
            if (u === 0) {
              wr2 += 80;
              wg += 70;
              wb += 60;
            }
          } else {
            const wv = 120 + ((sv * 135) >> 8);
            wr2 = (wv * w0) >> 8;
            wg = (wv * w1) >> 8;
            wb = (wv * w2) >> 8;
          }
          wr2 = (wr2 * li) >> 8;
          wg = (wg * li) >> 8;
          wb = (wb * li) >> 8;
          const op = th > 127 ? 256 : th << 1;
          r += ((wr2 - r) * op) >> 8;
          g += ((wg - g) * op) >> 8;
          b += ((wb - b) * op) >> 8;
        }
        // mist rising off the foot of the fall
        const md = s.PB[ri] - y;
        if (md < 8) {
          const mv = (s.FB[ri * W + x] * (8 - md)) >> 4;
          r += mv;
          g += mv;
          b += mv;
        }
      } else {
        // a pool: green water, white where its fall lands, foam drifting down to the next lip
        const l = ri;
        if (l < 3 && y >= s.LP[l] - s.RH[l * W + x]) {
          // the next ledge standing out of the water, its top lit
          const top = y === s.LP[l] - s.RH[l * W + x];
          const k = top ? 360 : 230;
          F[o] = cl8((((s.ROCK[o] * li) >> 8) * k) >> 8);
          F[o + 1] = cl8((((s.ROCK[o + 1] * li) >> 8) * k) >> 8);
          F[o + 2] = cl8((((s.ROCK[o + 2] * li) >> 8) * k) >> 8);
          FM[p] = 255;
          continue;
        }
        if (l > 0 && d < s.BH[(l - 1) * W + x] && s.TH[(l - 1) * W + x] < 40) {
          // a boulder at the foot of the fall
          F[o] = cl8((s.ROCK[o] * li) >> 9);
          F[o + 1] = cl8((s.ROCK[o + 1] * li) >> 9);
          F[o + 2] = cl8((s.ROCK[o + 2] * li) >> 9);
          FM[p] = 255;
          continue;
        }
        r = pr;
        g = pg;
        b = pb;
        // small waves running down the pool, and the fall's light broken in them; the water and
        // its light are worked out for each pair of columns
        const xe = x & ~1;
        const lw = LIT[Math.imul(s.CX[xe], cy) >> 20];
        const rip = s.SM[((x >> 1) & 63) | rr] - 128;
        r += rip >> 4;
        g += rip >> 3;
        b += rip >> 3;
        let fm = 0;
        if (l > 0) {
          const fb = s.FB[(l - 1) * W + xe];
          const rf = (((fb * rw) >> 8) * (rip > 0 ? 96 + rip : 96)) >> 10;
          r += rf;
          g += rf;
          b += rf;
          // the boil: thick where the water lands, churning
          const reach = 2 + (fb >> 5) + fl7;
          if (d < reach) {
            const n1 = s.SM[(((xe << 1) + (t >> 2)) & 63) | n1r];
            fm = (((fb * (reach - d) * RC[reach]) >> 16) * (120 + n1)) >> 8;
          }
          // and rafts of it drifting down the pool
          const n2 = s.SM[((xe + l * 21) & 63) | n2r];
          if (n2 > thr) fm += (n2 - thr) * 4;
        } else {
          // the top pool: glassy, ripples running to the lip
          const n2 = s.SM[((xe + (t >> 4)) & 63) | n2r];
          r += 30 + (n2 >> 3);
          g += 36 + (n2 >> 3);
          b += 36 + (n2 >> 3);
        }
        fm = fm > 230 ? 230 : fm;
        FM[p] = fm;
        r = (r * lw) >> 8;
        g = (g * lw) >> 8;
        b = (b * lw) >> 8;
        if (fm) {
          const fv = (230 * lw) >> 8;
          r += ((fv - r) * fm) >> 8;
          g += ((((fv * 250) >> 8) - g) * fm) >> 8;
          b += ((((fv * 248) >> 8) - b) * fm) >> 8;
        }
      }
      F[o] = cl8(r);
      F[o + 1] = cl8(g);
      F[o + 2] = cl8(b);
    }
  }
  // the fish under water first, their shadows under them, then the ones in the air over everything
  for (let f = 0; f < NF; f++) if (s.FO[f] && (s.FS[f] <= 1 || s.FS[f] >= 5)) drawShadow(s, f, F);
  for (let f = 0; f < NF; f++) if (s.FO[f] && (s.FS[f] <= 1 || s.FS[f] >= 5)) drawFish(s, f, F);
  for (let f = 0; f < NF; f++) if (s.FO[f] && s.FS[f] >= 2 && s.FS[f] <= 4) drawFish(s, f, F);
  // spray: two LEDs across, white
  for (let i = 0; i < NS; i++) {
    if (!s.SO[i]) continue;
    const x = s.SX[i], y = s.SY[i];
    const ix = x >> 8, iy = y >> 8, fx = (x >> 4) & 15, fy = (y >> 4) & 15;
    const lv = s.SL[i] > 16 ? 200 : s.SL[i] * 12;
    const ax = [16 - fx, fx], ay = [16 - fy, fy];
    for (let j = 0; j < 2; j++)
      for (let q = 0; q < 2; q++) {
        const w = (ax[q] * ay[j] * lv) >> 8;
        add(F, ix + q, iy + j, w, w, w);
      }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
