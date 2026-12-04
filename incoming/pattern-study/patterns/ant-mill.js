// ===== Patternflow pattern =====
// Title:   Ant Mill
// Family:  antmill
// Idea:    Hundreds of blind army ants, each following the scent of the ant in front, close their columns into rotating rings on a dark forest floor at night, and the rings drift, swell, thin and break while a few ants peel off and run raid columns away across the leaf litter to start a mill somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the ant mill or death spiral of army ants, Eciton (Theodore Schneirla, 1940s; Iain Couzin and Nigel Franks on lanes in army ants, 2003; years from memory); stigmergy with agents that sense a scent field at a left and a right sensor, steer to the stronger and deposit (Jeff Jones's slime-mould agents, 2010, from memory); the mill, raid and scout bookkeeping and the drawing original, pattern round 341
// Round:   341
// ===============================
// @matrix 64x128
// @knobs Mills=-1..4, Squint=0..3, Linger=-1..1, Breakout=0..1
//
// Knob 1: Mills. How many mills stand at once, one at -1, two at the opening 0, six at 4. With one, the colony winds into a single thick ring of six or seven dashed lanes that swells and thins; with six it splits into a scatter of small rings of different sizes that come and go. Between whole numbers the next mill is born small and grows as ants find it.
// Knob 2: Squint. How wide the two scent sensors look to each side, none at 0, 25 degrees at 1, 50 at 2 (the opening) and 75 at 3. With none the ants ignore the scent and each mill is a clean stack of dashed lanes held by its centre alone; at 25 degrees the lanes smear into spirals; wide, the ants pull to the nearest brighter trail, the lanes merge into one or two tight glowing bands and the rings run thin.
// Knob 3: Linger. How long the scent stays on the floor, under a second at -1 and about half a minute at 1. Short, only the last LEDs behind each ant glow and the floor stays dark; long, the whole colony's trails stay lit, a ring leaves a violet ghost where it was and the raid tracks stay drawn across the floor. The scent an ant lays falls as the trail lasts longer, so a long trail does not wash the floor flat.
// Knob 4: Breakout. How many ants are out on the floor rather than in a mill, a sixth at 0 and two in five at 1, and how often a mill sends one out to another mill: about five ants a second at the opening, twenty-five at 1. At the opening a few raid columns run between the mills; at 1 most of the colony is on the move in straight tracks and the mills are small knots among them.
//
// The picture. A near-black umber floor of leaf litter under a faint moving dapple. Ants are amber dashes two LEDs long with a dimmer LED at each end, each laying a violet-brown scent that fades by an integer shift on a few rows a step. A mill is a ring of dashes running round a centre that drifts across the floor on its own clocks (the floor is a torus, so a ring on the edge carries on at the other side), its radius and width following how many ants it holds, and the ring is cut into lanes 2.5 LED apart, as many as the ants need up to six. Mills fill and empty on clocks of 43 to 173 s that do not divide each other, so the number, sizes and places of the rings never come round again. The first mill never dies, the others do. Two rings that overlap push their centres apart for a while.
//
// The ants. Each steers by three things: the scent at its left and right sensors (a turn towards the stronger side, 4 LED ahead), a pull to the radius of its own lane in its mill with the turn a circle of that radius needs, and a little noise. One in eight runs the other way round, so a ring shows two-way traffic like a raid column. Mills turn in alternate directions.
//
// The raids. A mill holds as many ants as its quota says. One ant at a time is looked at, two a step: if its mill holds too many it leaves along the line it was running and runs straight to the mill that is shortest of ants, a raid column; at a rate Breakout sets it also sends one to another mill for no reason but to keep the colony moving; if it is a scout (an ant of no mill, as many as the colony holds back) and some mill is short it runs straight there, and a scout that has been out 15 s joins any mill. A raider takes its place in the ring when it comes within two LED of it.
//
// The device twin, ant-mill.h, draws the same frames: positions are Q10 integers on a torus, headings are 2048 steps a turn in eighths, every table is built at load from integers (the sine is a series, so it matches to the bit), and the one random generator is a xorshift seeded by one draw, so a .h that seeds it with esp_random() where this draws Math.random() matches it frame for frame. The sim steps at 60 a second whatever the frame rate, and the first update runs 15 s of it before the first frame.

const W = 64;
const H = 128;
const NA = 480; // ants
const NS = 6; // mill slots
const XM = 65535; // 64 LED in Q10, a mask
const YM = 131071; // 128 LED in Q10
const STEP_US = 16666;
const PRIME = 900; // steps run before the first frame
const SPD0 = 260; // Q10 LED a step, 15.2 LED a second
const SENSE = 4096; // sensor distance, 4 LED in Q10
const TMAX = 200; // the sharpest turn in a step, in 1/8 of 2048ths of a turn
const SCOUT_MAX = 900; // steps a scout stays out when no mill is short of ants
const DEP = 5; // scent a splat leaves, every eighth step
const MILL = 0, SCOUT = 1, RAID = 2;

// sine in Q14, 2048 steps a turn, from a fifth-order series in integers so both sides agree to the bit
const SIN = new Int16Array(2048);
{
  for (let i = 0; i <= 512; i++) {
    const x = (i * 51472) >> 9; // Q15 radians, 0..pi/2
    const x2 = (x * (x >> 4)) >> 11; // x squared in Q15, 0..2.47
    let t = 32768;
    t = 32768 - Math.floor((x2 * (t >> 3)) / (72 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (42 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (20 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (6 * 4096));
    let v = (x * t) >> 16;
    if (i === 512) v = 16384;
    SIN[i] = v;
    SIN[1024 - i] = v;
    SIN[1024 + i] = -v;
    if (i > 0) SIN[2048 - i] = -v;
  }
}

// where the mills start, how they drift (Q10 a step), how far and how fast they wobble, how their size swells
const X0 = [32768, 30720, 12288, 52224, 14336, 50176];
const Y0 = [32768, 98304, 65536, 65536, 8192, 122880];
const VX = [12, -10, 8, -14, 6, -8];
const VY = [18, 14, -16, 12, -20, 10];
const WA = [6144, 5120, 7168, 4096, 6144, 5120];
const WB = [3072, 4096, 2048, 5120, 3072, 4096];
const PA = [1745921, 1523038, 1350618, 1213267, 1068399, 1008208];
const PB = [1934669, 1664716, 1173488, 980586, 804300, 708740];
const PQ = [862443, 737966, 633476, 546433, 474058, 413773];
const PR = [1068399, 1213267, 980586, 804300, 1745921, 1523038];
const OFF = [170, 96, 108, 92, 100, 90];
const FAMP = [14, 38, 40, 42, 38, 40];
const FLO = [80, 0, 0, 0, 0, 0];
const SPIN = [1, -1, 1, -1, 1, -1];

// scent glow: how fast the field fades, rows a step in Q8, from 21 rows a step (a trail gone in under a second) at Linger -1 to 0.7 (a ring's ghost lasts 25 s) at 1
const DECT = new Int32Array(33);
{
  let v = 5400;
  for (let i = 0; i < 33; i++) {
    DECT[i] = v;
    v = (v * 230) >> 8;
  }
}
// the scent an ant leaves in a splat, in 1/64: fifteen at Linger -1 down to one at 1, so a long-lasting trail does not wash the whole floor
const DEPT = new Int32Array(33);
{
  let v = 1000;
  for (let i = 0; i < 33; i++) {
    DEPT[i] = v;
    v = (v * 236) >> 8;
  }
}
// a mill's ring radius and half-width in Q10 from the ants it holds
const RT = new Int32Array(NA + 1);
const NLT = new Int32Array(NA + 1);
function isqrt(n) {
  let res = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}
for (let c = 0; c <= NA; c++) {
  let r = 4608 + ((isqrt(c << 20) * 1178) >> 10);
  if (r > 26624) r = 26624;
  RT[c] = r;
  // the ring's width is what its ants need at 5.5 LED squared each, cut into lanes 2.5 LED apart, up to six
  const lanes = 1 + Math.floor((2 * Math.floor((c * 459000) / r)) / 2560);
  NLT[c] = lanes > 6 ? 6 : lanes;
}

// the floor and the scent
const FC = new Uint8Array(256 * 3); // umber floor by its level
const SCC = new Uint8Array(256 * 3); // violet-brown scent added on top
for (let v = 0; v < 256; v++) {
  FC[v * 3] = 7 + ((v * 40) >> 8);
  FC[v * 3 + 1] = 4 + ((v * 23) >> 8);
  FC[v * 3 + 2] = 3 + ((v * 13) >> 8);
  const s = isqrt(v * 4145152) >> 8; // 0..127, a square root: rises fast and flattens
  SCC[v * 3] = (s * 104) >> 7;
  SCC[v * 3 + 1] = (s * 38) >> 7;
  SCC[v * 3 + 2] = (s * 72) >> 7;
}

// the leaf litter: two scales of lattice noise and a grain, from an integer hash
function hash2(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
function vnoise(x, y, cell, seed) {
  const gx = x / cell | 0, gy = y / cell | 0;
  const fx = ((x - gx * cell) * 256 / cell) | 0, fy = ((y - gy * cell) * 256 / cell) | 0;
  const nx = (W / cell) | 0, ny = (H / cell) | 0;
  const a = hash2(gx, gy, seed) & 255, b = hash2((gx + 1) % nx, gy, seed) & 255;
  const c = hash2(gx, (gy + 1) % ny, seed) & 255, d = hash2((gx + 1) % nx, (gy + 1) % ny, seed) & 255;
  const top = a * (256 - fx) + b * fx, bot = c * (256 - fx) + d * fx;
  return ((top * (256 - fy) + bot * fy) >> 16) & 255;
}
const LIT = new Uint8Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++)
    LIT[y * W + x] = (vnoise(x, y, 8, 11) * 3 + vnoise(x, y, 4, 29) * 3 + (hash2(x, y, 7) & 255) * 2) >> 3;

// one 32-bit random draw
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function rnd(st) {
  let x = st.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  st.rng = x;
  return x >>> 0;
}

function newState() {
  return {
    primed: false,
    F: new Uint8Array(W * H),
    A: new Uint8Array(W * H),
    colA: new Int32Array(W), colB: new Int32Array(W),
    ax: new Int32Array(NA), ay: new Int32Array(NA), ah: new Int16Array(NA),
    am: new Uint8Array(NA), as: new Uint8Array(NA), asp: new Int16Array(NA),
    alane: new Int16Array(NA), adir: new Int8Array(NA), alock: new Uint8Array(NA), aage: new Uint16Array(NA),
    cnt: new Int32Array(NS), quota: new Int32Array(NS),
    dx: new Int32Array(NS), dy: new Int32Array(NS), cx: new Int32Array(NS), cy: new Int32Array(NS),
    ox: new Int32Array(NS), oy: new Int32Array(NS),
    pa: new Uint32Array(NS), pb: new Uint32Array(NS), pq: new Uint32Array(NS), pr: new Uint32Array(NS),
    R10: new Int32Array(NS), NL: new Int32Array(NS), ff: new Int32Array(NS),
    rng: 0, bp: 0, acc: 0, dpos: 0, dacc: 0, tick: 0,
    mill256: 512, phi: 284, dec: 0, depq: 272, share256: 45, churn: 52,
    oA: 0x1c3a5f21, oB: 0x6a09e667, oC: 0x3c6ef372,
  };
}

// each mill's pull on the colony: its quota of ants this step
function quotas(st) {
  const f = [0, 0, 0, 0, 0, 0];
  let sum = 0;
  for (let k = 0; k < NS; k++) {
    const raw = (SIN[st.pq[k] >>> 21] * 5 + SIN[st.pr[k] >>> 21] * 3) >> 14;
    let v = OFF[k] + raw * FAMP[k];
    v = v < FLO[k] ? FLO[k] : v > 256 ? 256 : v;
    let g = st.mill256 - k * 256;
    g = g < 0 ? 0 : g > 256 ? 256 : g;
    v = (v * g) >> 8;
    f[k] = v;
    sum += v;
  }
  const nm = (NA * (256 - st.share256)) >> 8;
  const den = sum < 160 ? 160 : sum;
  for (let k = 0; k < NS; k++) st.quota[k] = Math.floor((nm * f[k]) / den);
}

// centres, rings and the turn each ring needs, for this step
function slots(st) {
  for (let k = 0; k < NS; k++) {
    st.dx[k] = (st.dx[k] + VX[k]) & XM;
    st.dy[k] = (st.dy[k] + VY[k]) & YM;
    st.pa[k] = (st.pa[k] + PA[k]) >>> 0;
    st.pb[k] = (st.pb[k] + PB[k]) >>> 0;
    st.pq[k] = (st.pq[k] + PQ[k]) >>> 0;
    st.pr[k] = (st.pr[k] + PR[k]) >>> 0;
    const c = st.cnt[k];
    st.R10[k] = RT[c];
    st.NL[k] = NLT[c];
    st.ff[k] = Math.floor((SPD0 * 2608) / RT[c]);
  }
  // two rings that overlap push their centres apart, and the push fades over about eight seconds
  for (let i = 0; i < NS; i++) {
    for (let j = i + 1; j < NS; j++) {
      if (st.cnt[i] < 8 || st.cnt[j] < 8) continue;
      const ddx = ((st.cx[i] - st.cx[j] + 32768) & XM) - 32768;
      const ddy = ((st.cy[i] - st.cy[j] + 65536) & YM) - 65536;
      const aq = ddx < 0 ? -ddx : ddx, bq = ddy < 0 ? -ddy : ddy;
      let d = aq > bq ? aq + ((bq * 3) >> 3) : bq + ((aq * 3) >> 3);
      const lim = ((st.R10[i] + st.R10[j]) * 3) >> 2;
      if (d < lim) {
        if (d < 1) d = 1;
        const push = (lim - d) >> 8;
        const nx = ((ddx * push) / d) | 0, ny = ((ddy * push) / d) | 0; // truncated, as an integer divide
        st.ox[i] += nx;
        st.oy[i] += ny;
        st.ox[j] -= nx;
        st.oy[j] -= ny;
      }
    }
  }
  for (let k = 0; k < NS; k++) {
    st.ox[k] -= st.ox[k] >> 9;
    st.oy[k] -= st.oy[k] >> 9;
    st.cx[k] = (st.dx[k] + ((SIN[st.pa[k] >>> 21] * WA[k]) >> 14) + st.ox[k]) & XM;
    st.cy[k] = (st.dy[k] + ((SIN[st.pb[k] >>> 21] * WB[k]) >> 14) + st.oy[k]) & YM;
  }
  quotas(st);
}

// the radius an ant keeps in its mill: the ring's radius plus its lane, lanes 2.5 LED apart round the middle
function laneRadius(st, i, k) {
  const nl = st.NL[k];
  const idx = ((st.alane[i] + 128) * nl) >> 8;
  return st.R10[k] + (2 * idx - nl + 1) * 1280;
}

function place(st, i, mode, k, rn) {
  st.am[i] = mode;
  st.as[i] = k;
  const ang = rn & 2047;
  if (mode === MILL) {
    const sg = SPIN[k] * st.adir[i];
    const r = laneRadius(st, i, k);
    st.ax[i] = (st.cx[k] + ((SIN[(ang + 512) & 2047] * r) >> 14)) & XM;
    st.ay[i] = (st.cy[k] + ((SIN[ang] * r) >> 14)) & YM;
    st.ah[i] = ((ang + (sg > 0 ? 512 : 1536)) & 2047) << 3;
  } else {
    st.ax[i] = (rn >>> 11) & XM;
    st.ay[i] = (rn >>> 5) & YM;
    st.ah[i] = (ang << 3) & 16383;
  }
}

function prime(st) {
  st.rng = rnd32() | 1;
  for (let k = 0; k < NS; k++) {
    st.dx[k] = (X0[k] + (rnd(st) & 8191) - 4096) & XM;
    st.dy[k] = (Y0[k] + (rnd(st) & 16383) - 8192) & YM;
    st.pa[k] = Math.imul(k + 1, 0x2545f491) >>> 0;
    st.pb[k] = Math.imul(k + 3, 0x9e3779b1) >>> 0;
    st.pq[k] = Math.imul(k + 5, 0x7f4a7c15) >>> 0;
    st.pr[k] = Math.imul(k + 7, 0x85ebca6b) >>> 0;
    st.cnt[k] = 0;
  }
  for (let i = 0; i < NA; i++) {
    let r = rnd(st);
    st.asp[i] = SPD0 - 28 + (r & 63);
    st.alane[i] = ((r >>> 6) & 255) - 128;
    st.adir[i] = ((r >>> 14) & 15) < 2 ? -1 : 1;
    st.alock[i] = 0;
  }
  // the first quotas and rings, then ants placed to fill them
  st.cnt.fill(0);
  slots(st);
  for (let k = 0; k < NS; k++) st.cnt[k] = st.quota[k];
  slots(st);
  for (let k = 0; k < NS; k++) st.cnt[k] = 0;
  let a = 0;
  for (let k = 0; k < NS; k++)
    for (let q = 0; q < st.quota[k] && a < NA; q++, a++) {
      place(st, a, MILL, k, rnd(st));
      st.cnt[k]++;
    }
  for (; a < NA; a++) place(st, a, SCOUT, 255, rnd(st));
  st.primed = true;
  for (let s = 0; s < PRIME; s++) step(st);
}

// the mill with the biggest shortfall other than k, or -1
function neediest(st, k) {
  let bj = -1, bd = 2;
  for (let j = 0; j < NS; j++) {
    const d = st.quota[j] - st.cnt[j];
    if (d > bd && j !== k) {
      bd = d;
      bj = j;
    }
  }
  return bj;
}

// a mill other than k that has ants, starting the search at a drawn one, or -1
function anyMill(st, k, r) {
  for (let n = 0; n < NS; n++) {
    const j = (r + n) % NS;
    if (j !== k && st.quota[j] > 2) return j;
  }
  return -1;
}

// one ant looked at: a mill with too many sends it to the mill with the biggest shortfall, every mill also sends a few
// to another at the rate Breakout sets, and a scout is sent to a mill with a shortfall
function balance(st) {
  const i = st.bp;
  st.bp = i + 1 === NA ? 0 : i + 1;
  const m = st.am[i];
  if (m === MILL) {
    const k = st.as[i];
    const rn = rnd(st);
    let j = -2;
    if (st.cnt[k] > st.quota[k] + 2) j = neediest(st, k);
    else if (((rn >>> 8) & 1023) < st.churn) j = anyMill(st, k, (rn >>> 20) % NS);
    if (j !== -2) {
      st.cnt[k]--;
      st.alock[i] = 120;
      if (j >= 0) {
        st.am[i] = RAID;
        st.as[i] = j;
        st.cnt[j]++;
      } else {
        st.am[i] = SCOUT;
        st.aage[i] = 0;
      }
    }
  } else if (m === SCOUT) {
    // a scout goes where a mill is short, or after 15 s on the floor to any mill (the mill then sends another out)
    let j = neediest(st, st.as[i]);
    if (j < 0 && st.aage[i] >= SCOUT_MAX) j = anyMill(st, 255, rnd(st) >>> 20);
    if (j >= 0) {
      st.am[i] = RAID;
      st.as[i] = j;
      st.cnt[j]++;
    }
  }
}

function step(st) {
  const F = st.F;
  slots(st);
  balance(st);
  balance(st);

  // the scent fades a few rows a step
  st.dacc += st.dec;
  while (st.dacc >= 256) {
    st.dacc -= 256;
    const base = (st.dpos & 127) << 6;
    st.dpos = (st.dpos + 1) & 127;
    for (let x = 0; x < 64; x++) {
      const v = F[base + x];
      F[base + x] = v - ((v + 7) >> 3);
    }
  }

  const phi = st.phi;
  const { ax, ay, ah, am, as, asp, alane, adir, alock } = st;
  for (let i = 0; i < NA; i++) {
    let X = ax[i], Y = ay[i], h = ah[i];
    const mode = am[i];
    if (mode === SCOUT && st.aage[i] < 65535) st.aage[i]++;
    let hi = h >> 3;
    let turn = 0;
    let lock = alock[i];
    if (lock > 0) alock[i] = lock - 1;

    // the two scent sensors
    if (lock === 0 && phi > 0) {
      const hl = (hi - phi) & 2047, hr = (hi + phi) & 2047;
      const l = F[((((Y + ((SIN[hl] * SENSE) >> 14)) & YM) >> 10) << 6) + (((X + ((SIN[(hl + 512) & 2047] * SENSE) >> 14)) & XM) >> 10)];
      const r = F[((((Y + ((SIN[hr] * SENSE) >> 14)) & YM) >> 10) << 6) + (((X + ((SIN[(hr + 512) & 2047] * SENSE) >> 14)) & XM) >> 10)];
      let p = ((r - l) * 6) >> 4;
      p = p < -48 ? -48 : p > 48 ? 48 : p;
      turn += mode === MILL ? p : mode === SCOUT ? p : p >> 1;
    }

    const rn = rnd(st);
    const k = as[i];
    if (mode === SCOUT) {
      turn += ((rn >>> 8) & 7) - 4;
    } else {
      const ddx0 = ((X - st.cx[k] + 32768) & XM) - 32768;
      const ddy0 = ((Y - st.cy[k] + 65536) & YM) - 65536;
      const dq = ddx0 >> 4, eq = ddy0 >> 4;
      const aq = dq < 0 ? -dq : dq, bq = eq < 0 ? -eq : eq;
      let r0 = (aq > bq ? aq + ((bq * 3) >> 3) : bq + ((aq * 3) >> 3));
      if (r0 < 1) r0 = 1;
      const r = (r0 + Math.floor((dq * dq + eq * eq) / r0)) >> 1 || 1;
      const inv = Math.floor(65536 / r);
      const ux = (dq * inv) >> 8, uy = (eq * inv) >> 8;
      const hx = SIN[(hi + 512) & 2047], hy = SIN[hi];
      if (mode === MILL) {
        const sg = SPIN[k] * adir[i];
        const pref = laneRadius(st, i, k) >> 4;
        let c = (r - pref) * 4;
        c = c < -200 ? -200 : c > 200 ? 200 : c;
        const tx = -uy * sg, ty = ux * sg;
        const ddx = tx - ((ux * c) >> 8), ddy = ty - ((uy * c) >> 8);
        const cross = hx * ddy - hy * ddx;
        turn += sg * st.ff[k] + ((cross * 50) >> 22) + (((rn >>> 8) & 31) - 16);
      } else {
        const cross = hx * -uy - hy * -ux;
        turn += ((cross * 120) >> 22) + (((rn >>> 8) & 15) - 8);
        if (r <= ((st.R10[k] + st.NL[k] * 1280) >> 4) + 128) am[i] = MILL;
      }
    }
    turn = turn < -TMAX ? -TMAX : turn > TMAX ? TMAX : turn;
    h = (h + turn) & 16383;
    hi = h >> 3;
    const sp = asp[i];
    X = (X + ((SIN[(hi + 512) & 2047] * sp + 8192) >> 14)) & XM;
    Y = (Y + ((SIN[hi] * sp + 8192) >> 14)) & YM;
    ax[i] = X;
    ay[i] = Y;
    ah[i] = h;

    // the scent: a 2 by 2 splat, every eighth step (2 LED apart, so the trail has no gaps)
    if (((st.tick + i) & 7) === 0) {
      const dep = (st.depq * (mode === MILL ? 4 : mode === SCOUT ? 7 : 10) + ((rn >>> 14) & 255)) >> 8;
      const x0 = ((X - 512) & XM) >> 10, y0 = ((Y - 512) & YM) >> 10;
      const x1 = (x0 + 1) & 63, y1 = (y0 + 1) & 127;
      const r0i = y0 << 6, r1i = y1 << 6;
      let v;
      v = F[r0i + x0] + dep; F[r0i + x0] = v > 255 ? 255 : v;
      v = F[r0i + x1] + dep; F[r0i + x1] = v > 255 ? 255 : v;
      v = F[r1i + x0] + dep; F[r1i + x0] = v > 255 ? 255 : v;
      v = F[r1i + x1] + dep; F[r1i + x1] = v > 255 ? 255 : v;
    }
  }
  st.tick = (st.tick + 1) & 0xffff;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const mills = kv[0] < -1 ? -1 : kv[0] > 4 ? 4 : kv[0];
  const squint = kv[1] < 0 ? 0 : kv[1] > 3 ? 3 : kv[1];
  const linger = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const breakout = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.mill256 = Math.floor((mills + 2) * 256);
  st.phi = Math.floor(squint * 142);
  let li = Math.floor((linger + 1) * 16);
  li = li < 0 ? 0 : li > 32 ? 32 : li;
  st.dec = DECT[li];
  st.depq = DEPT[li];
  st.share256 = 40 + Math.floor(breakout * 70);
  st.churn = 40 + Math.floor(breakout * 200);
  if (!st.primed) prime(st);

  const us = Math.round(dt * 1e6);
  st.oA = (st.oA + Math.imul(us, 113)) >>> 0;
  st.oB = (st.oB + Math.imul(us, 71)) >>> 0;
  st.oC = (st.oC + Math.imul(us, 97)) >>> 0;
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const { F, A, ax, ay, ah } = st;

  // the ants: two bright LEDs and a dimmer one at each end along the heading
  for (let i = 0; i < NA; i++) {
    const X = ax[i], Y = ay[i], hi = ah[i] >> 3;
    const dxl = SIN[(hi + 512) & 2047] >> 4, dyl = SIN[hi] >> 4;
    for (let o = -2; o <= 1; o++) {
      const p = ((((Y + o * dyl) & YM) >> 10) << 6) + (((X + o * dxl) & XM) >> 10);
      const a = o === -2 || o === 1 ? 90 : 255;
      if (A[p] < a) A[p] = a;
    }
  }

  // the dapple: two slow waves across the floor
  const s0 = st.oA >>> 21, s1 = st.oB >>> 21, s2 = st.oC >>> 21;
  const colA = st.colA, colB = st.colB;
  for (let x = 0; x < W; x++) {
    colA[x] = x * 37 + s0;
    colB[x] = -x * 23 + s1;
  }
  for (let y = 0; y < H; y++) {
    const ra = y * 19, rb = y * 41 + s2;
    for (let x = 0; x < W; x++) {
      const i = (y << 6) + x;
      const d = 128 + ((SIN[(colA[x] + ra) & 2047] + SIN[(colB[x] + rb) & 2047]) >> 8);
      const fv = (LIT[i] * 5 + (d > 255 ? 255 : d < 0 ? 0 : d) * 3) >> 3;
      let r = FC[fv * 3], g = FC[fv * 3 + 1], b = FC[fv * 3 + 2];
      const f = F[i];
      if (f) {
        r += SCC[f * 3];
        g += SCC[f * 3 + 1];
        b += SCC[f * 3 + 2];
      }
      const a = A[i];
      if (a) {
        A[i] = 0;
        r += ((255 - r) * a) >> 8;
        g += ((150 - g) * a) >> 8;
        b += ((28 - b) * a) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
