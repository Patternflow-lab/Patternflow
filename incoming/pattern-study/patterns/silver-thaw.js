// ===== Patternflow pattern =====
// Title:   Silver Thaw
// Family:  icestorm
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 578
// Round:   578
// ===============================
// @matrix 64x128
// @knobs Habit=-1..1, Trees=0..4, Glaze=-1..1, Twigs=-1..1
//
// Knob 1: Habit. draft
// Knob 2: Trees. draft
// Knob 3: Glaze. draft
// Knob 4: Twigs. draft

const W = 64;
const H = 128;
const GY = 120;               // the ground's top row
const TICK_US = 33333;        // the storm is worked out 30 times a second
const MAXS = 320;             // branch segments in the stand
const MAXB = 6;               // broken limbs falling or lying, at once
const MAXP = 192;             // bits of ice in the air
const NTS = [1, 2, 3, 4, 6];
const HT = [112, 106, 100, 94, 86];  // tree height for each Trees stop, LED
const ICE_REF = 169;          // the glaze the trees are built for, Q8 LED
const PREWARM = 120;
const GRAV = 18;              // Q8 LED per tick^2

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine, 1024 steps a turn, Q14, Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// angles are Q16 of a turn
const sinA = (a) => SIN[(a >> 6) & 1023];
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];
// square roots of d^2 in 1/256 LED^2, answering in 1/16 LED
const SQ = new Uint8Array(16384);
for (let r = 0; r < 128; r++) for (let d = r * r; d < (r + 1) * (r + 1) && d < 16384; d++) SQ[d] = r;
// the sun's glow by a quarter of the squared distance in LED
const GLW = new Int32Array(1024);
for (let k = 0; k < 1024; k++) GLW[k] = Math.floor((256 * 48) / (48 + k));
// the sky by row, clear and in the storm
const SKC = new Int32Array(H * 3);
const SKS = new Int32Array(H * 3);
for (let y = 0; y < H; y++) {
  const yy = y < GY ? y : GY - 1;
  const t = Math.floor((yy * 256) / (GY - 1));
  const t2 = (t * t) >> 8;
  const t4 = (t2 * t2) >> 8;
  SKC[y * 3] = 5 + ((30 * t2) >> 8) + ((96 * t4) >> 8);
  SKC[y * 3 + 1] = 7 + ((22 * t2) >> 8) + ((44 * t4) >> 8);
  SKC[y * 3 + 2] = 24 + ((34 * t2) >> 8) + ((4 * t4) >> 8);
  SKS[y * 3] = 34 + ((26 * t) >> 8);
  SKS[y * 3 + 1] = 35 + ((26 * t) >> 8);
  SKS[y * 3 + 2] = 46 + ((24 * t) >> 8);
}

function hash(a, b) {
  let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return h;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rn = (s, n) => (rnd(s) >>> 8) % n;
// the tree builder's own generator, so a tree comes out the same whatever happened before
function rndB(s) {
  let x = s.bs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.bs = x >>> 0;
  return s.bs;
}
const rnB = (s, n) => (rndB(s) >>> 8) % n;

function newState() {
  return {
    ready: false,
    rs: 1, bs: 1, seed: 1,
    T: 0, acc: 0,
    // knobs
    hb: 0, ntI: 2, nt: 3, iceMax: 160, tw: 0,
    hbQ: 99, twQ: 99, ntQ: 99,
    // weather
    phase: 0, left: 0, wet: 0, sun: 256, sx: 32 << 8, sy: 104 << 8, lvl: 0, calm: 0,
    wbuf: new Int32Array(64),
    // the stand
    n: 0,
    tbx: new Int32Array(6), tby: new Int32Array(6), cool: new Int32Array(6),
    tE: new Int32Array(6),
    par: new Int16Array(MAXS), tre: new Uint8Array(MAXS), dep: new Uint8Array(MAXS),
    rest: new Int32Array(MAXS), len: new Int32Array(MAXS), wr: new Int32Array(MAXS),
    kk: new Float64Array(MAXS), SS: new Float64Array(MAXS), w2: new Int32Array(MAXS),
    frc: new Int32Array(MAXS), b: new Int32Array(MAXS), bv: new Int32Array(MAXS),
    grow: new Int32Array(MAXS), st: new Uint8Array(MAXS), bod: new Uint8Array(MAXS),
    ax: new Int32Array(MAXS), x0: new Int32Array(MAXS), y0: new Int32Array(MAXS),
    x1: new Int32Array(MAXS), y1: new Int32Array(MAXS), rwE: new Int32Array(MAXS),
    M: new Float64Array(MAXS), MX: new Float64Array(MAXS), MY: new Float64Array(MAXS),
    F: new Float64Array(MAXS), FY: new Float64Array(MAXS), tq: new Float64Array(MAXS),
    rx0: new Int32Array(MAXS), ry0: new Int32Array(MAXS), rx1: new Int32Array(MAXS), ry1: new Int32Array(MAXS),
    // broken limbs
    bph: new Int32Array(MAXB), bt: new Int32Array(MAXB),
    bpx: new Int32Array(MAXB), bpy: new Int32Array(MAXB), bvx: new Int32Array(MAXB), bvy: new Int32Array(MAXB),
    brot: new Int32Array(MAXB), brv: new Int32Array(MAXB),
    // bits of ice
    np: 0,
    px: new Int32Array(MAXP), py: new Int32Array(MAXP), pvx: new Int32Array(MAXP), pvy: new Int32Array(MAXP),
    pl: new Int32Array(MAXP), pg: new Int32Array(MAXP),
    // glitter on the ground, by column
    gl: new Int32Array(W),
    // the far woods' outline
    HZ: new Int32Array(W),
    // the frame's layers
    L0: new Uint16Array(W * H), L1: new Uint16Array(W * H), LB: new Uint16Array(W * H), both: true,
    CT: new Uint16Array(128),
    BG: new Uint8Array(W * H * 3), IC: new Uint8Array(W * H * 3), fc: 0, bgOk: false,
    out: new Int32Array(W * H * 3),
  };
}

function knob256(v, lo, hi) {
  const q = Math.floor(v * 256);
  return q < lo ? lo : q > hi ? hi : q;
}

function setKnobs(s, kv) {
  s.hb = knob256(kv[0], -256, 256);
  let n = (knob256(kv[1], 0, 1024) + 128) >> 8;
  s.ntI = n > 4 ? 4 : n;
  const g = knob256(kv[2], -256, 256) + 256;          // 0..512
  s.iceMax = 31 + ((g * 276) >> 9);                    // Q8 LED of ice at full glaze
  s.tw = knob256(kv[3], -256, 256);
}

function addSeg(s, p, t, d, rest, len, wr) {
  const i = s.n++;
  s.par[i] = p;
  s.tre[i] = t;
  s.dep[i] = d;
  s.rest[i] = rest;
  s.len[i] = len;
  s.wr[i] = wr;
  s.w2[i] = d === 0 ? 5 : d === 1 ? 8 : 10 + 2 * d;
  s.b[i] = 0;
  s.bv[i] = 0;
  s.grow[i] = 256;
  s.st[i] = 0;
  s.bod[i] = 0;
  return i;
}

// The ice a limb carries, as weight: its length times the ring of ice around the wood.
function iceMass(L4, rw4, ro4) {
  return L4 * ((9 * (ro4 * ro4 - rw4 * rw4)) >> 3);
}

// A tree is built to carry a middling glaze: each limb's stiffness is set so that glaze would
// bend it by a set angle, and its strength so it would hold a set multiple of that load.
function temper(s, first, b01) {
  for (let i = s.n - 1; i >= first; i--) {
    const rw4 = s.wr[i] >> 4;
    const ro4 = (s.wr[i] + ICE_REF) >> 4;
    s.M[i] += iceMass(s.len[i] >> 4, rw4, ro4);
    const p = s.par[i];
    if (p >= 0) s.M[p] += s.M[i];
  }
  for (let i = first; i < s.n; i++) {
    const d = s.dep[i];
    const tc = s.M[i] * s.len[i];
    const bend = d === 0 ? 300 + ((b01 * 1100) >> 9) : d === 1 ? 700 + ((b01 * 1500) >> 9)
      : 1100 + 150 * (d - 2) + ((b01 * (1900 + 250 * (d - 2))) >> 9);
    let k = Math.trunc(tc / bend);
    s.kk[i] = k < 1 ? 1 : k;
    const safe = ((345 + ((b01 * 138) >> 8) + ((b01 * b01 * 345) >> 18)) * (d === 1 ? 333 : d < 4 ? 256 : 256 + 96 * (d - 3))) >> 8;
    s.SS[i] = Math.trunc((Math.trunc((tc * safe) / 256) * (180 + rnB(s, 153))) / 256);
  }
}

function buildStand(s) {
  const nt = NTS[s.ntI];
  s.nt = nt;
  const budget = Math.floor(MAXS / nt);
  const tw01 = s.tw + 256;
  const D = 3 + ((tw01 * 2 + 256) >> 9);
  const p3 = 40 + ((tw01 * 100) >> 9);
  s.n = 0;
  const span = Math.floor((W << 8) / nt);
  for (let t = 0; t < nt; t++) {
    s.bs = hash(s.seed, 101 + t) | 1;
    let x = span * t + (span >> 1) + (((rnB(s, 257) - 128) * span) >> 10);
    if (x < 5 << 8) x = 5 << 8;
    if (x > 59 << 8) x = 59 << 8;
    s.tbx[t] = x;
    s.tby[t] = (GY + 2) << 8;
    s.cool[t] = 0;
    let hbT = s.hb + rnB(s, 161) - 80;
    hbT = hbT < -256 ? -256 : hbT > 256 ? 256 : hbT;
    const b01 = 256 - hbT;                     // 0..512, how much of a birch
    const ht = (HT[s.ntI] * (184 + rnB(s, 96))) >> 8;   // LED
    const lr = 184 + ((b01 * 10) >> 9);        // a fork's limbs, against the one they grow from
    const lead = 208 + ((b01 * 16) >> 9);      // a leading shoot
    const leadP = 64 + ((b01 * 384) >> 9);     // how often a limb carries on as a leading shoot
    // the trunk's length, so the line of leading shoots reaches the tree's height
    let sum = 0;
    let term = 256;
    for (let k = 0; k <= D; k++) {
      sum += term;
      term = (term * ((lead * leadP + lr * (512 - leadP)) >> 9)) >> 8;
    }
    const L0 = Math.floor((ht * 65536 * (200 + rnB(s, 72))) / (sum * 256));
    const R0 = ((450 - ((b01 * 210) >> 9)) * ht) / 100 | 0;
    const spread = 6400 - ((b01 * 2400) >> 9);  // a fork's half angle
    const lat = 9000 - ((b01 * 1600) >> 9);     // a side limb's angle off a leading shoot
    const first = s.n;
    s.ax[first] = -16384 + rnB(s, 1601) - 800;
    addSeg(s, -1, t, 0, s.ax[first] + 16384, L0, R0);
    for (let q = first; q < s.n; q++) {
      const d = s.dep[q];
      if (d >= D || s.len[q] < 400) continue;
      if (s.n - first >= budget) break;
      const nk = rnB(s, 256) < p3 ? 3 : 2;
      const leader = rnB(s, 512) < leadP ? 1 : 0;
      let side = rnB(s, 2) ? 1 : -1;
      for (let k = 0; k < nk; k++) {
        if (s.n - first >= budget) break;
        let a, lk, rk;
        const jit = 192 + rnB(s, 128);
        const wob = rnB(s, 801) - 400;
        if (leader) {
          if (k === 0) {
            a = wob;
            lk = lead + rnB(s, 21) - 10;
            rk = 210;
          } else {
            a = side * ((lat * jit) >> 8) + wob;
            side = -side;
            lk = 150 + rnB(s, 41);
            rk = 150;
          }
        } else {
          // a fork leans: one limb goes on nearly straight, the other wide
          const sp = (spread * jit) >> 8;
          const nar = (sp * (64 + rnB(s, 128))) >> 8;
          a = (nk === 2 ? (k === 0 ? -side * nar : side * sp) : k === 0 ? -sp : k === 2 ? sp : 0) + wob;
          lk = lr + rnB(s, 41) - 20;
          rk = nk === 2 ? 189 : 159;
        }
        // keep the crown reaching up: pull back a limb that would point below the level
        const off = s.ax[q] + a + 16384;
        const lim = 13000;
        if (off > lim) a -= (off - lim) >> 1;
        if (off < -lim) a -= (off + lim) >> 1;
        let wr = (s.wr[q] * rk) >> 8;
        if (wr < 72) wr = 72;
        const c = addSeg(s, q, t, d + 1, a, (s.len[q] * lk) >> 8, wr);
        s.ax[c] = s.ax[q] + a;
      }
    }
    for (let i = first; i < s.n; i++) s.M[i] = 0;
    temper(s, first, b01);
  }
}

// one tick of the stand: where every limb is, what it carries and how it bends
function physics(s) {
  const n = s.n;
  for (let i = 0; i < n; i++) {
    if (s.st[i]) continue;
    const p = s.par[i];
    let a, x0, y0;
    if (p < 0) {
      a = -16384 + s.rest[i] + s.b[i];
      x0 = s.tbx[s.tre[i]];
      y0 = s.tby[s.tre[i]];
    } else {
      a = s.ax[p] + s.rest[i] + s.b[i];
      x0 = s.x1[p];
      y0 = s.y1[p];
    }
    const g = s.grow[i];
    const L = (s.len[i] * g) >> 8;
    s.ax[i] = a;
    s.x0[i] = x0;
    s.y0[i] = y0;
    s.x1[i] = x0 + ((L * cosA(a)) >> 14);
    s.y1[i] = y0 + ((L * sinA(a)) >> 14);
    s.rwE[i] = (s.wr[i] * (128 + (g >> 1))) >> 8;
    s.M[i] = 0;
    s.MX[i] = 0;
    s.MY[i] = 0;
    s.F[i] = 0;
    s.FY[i] = 0;
  }
  for (let i = n - 1; i >= 0; i--) {
    if (s.st[i]) continue;
    const t = s.tre[i];
    const L4 = ((s.len[i] * s.grow[i]) >> 8) >> 4;
    const rw4 = s.rwE[i] >> 4;
    const ro4 = (s.rwE[i] + ((s.iceMax * (s.frc[i] >> 4)) >> 12)) >> 4;
    const m = iceMass(L4, rw4, ro4);
    const cx = (s.x0[i] + s.x1[i]) >> 1;
    const cy = (s.y0[i] + s.y1[i]) >> 1;
    const f = (L4 * ro4 * s.tE[t]) >> 6;
    s.M[i] += m;
    s.MX[i] += m * cx;
    s.MY[i] += m * cy;
    s.F[i] += f;
    s.FY[i] += f * cy;
    const tq = s.MX[i] - s.M[i] * s.x0[i] - (s.FY[i] - s.F[i] * s.y0[i]);
    s.tq[i] = tq;
    const p = s.par[i];
    if (p >= 0) {
      s.M[p] += s.M[i];
      s.MX[p] += s.MX[i];
      s.MY[p] += s.MY[i];
      s.F[p] += s.F[i];
      s.FY[p] += s.FY[i];
    }
    let tg = Math.trunc(tq / s.kk[i]);
    tg = tg < -12000 ? -12000 : tg > 12000 ? 12000 : tg;
    const dmp = s.calm > 0 ? 64 : 10;
    let v = s.bv[i] + (((tg - s.b[i]) * s.w2[i]) >> 8);
    v -= ((v * dmp) / 256) | 0;
    s.bv[i] = v;
    let b = s.b[i] + v;
    b = b < -14000 ? -14000 : b > 14000 ? 14000 : b;
    s.b[i] = b;
  }
}

function addBit(s, x, y, vx, vy, life) {
  if (s.np >= MAXP) return;
  const k = s.np++;
  s.px[k] = x;
  s.py[k] = y;
  s.pvx[k] = vx;
  s.pvy[k] = vy;
  s.pl[k] = life;
  s.pg[k] = ((GY + 1) << 8) + rn(s, 1280);
}

// a limb gives way at segment i: it and everything it carries come off as one piece
function snap(s, i) {
  let k = -1;
  for (let j = 0; j < MAXB; j++) if (s.bph[j] === 0) { k = j; break; }
  if (k < 0) return;
  const M = s.M[i];
  const cx = M > 0 ? Math.trunc(s.MX[i] / M) : (s.x0[i] + s.x1[i]) >> 1;
  const cy = M > 0 ? Math.trunc(s.MY[i] / M) : (s.y0[i] + s.y1[i]) >> 1;
  s.st[i] = 1;
  s.bod[i] = k;
  for (let j = i + 1; j < s.n; j++) {
    const p = s.par[j];
    if (p >= i && s.st[p] === 1 && s.bod[p] === k && s.st[j] === 0) {
      s.st[j] = 1;
      s.bod[j] = k;
    }
  }
  for (let j = i; j < s.n; j++) {
    if (s.st[j] !== 1 || s.bod[j] !== k) continue;
    s.rx0[j] = s.x0[j] - cx;
    s.ry0[j] = s.y0[j] - cy;
    s.rx1[j] = s.x1[j] - cx;
    s.ry1[j] = s.y1[j] - cy;
  }
  s.bph[k] = 1;
  s.bt[k] = 0;
  s.bpx[k] = cx;
  s.bpy[k] = cy;
  s.bvx[k] = rn(s, 61) - 30;
  s.bvy[k] = 0;
  s.brot[k] = 0;
  s.brv[k] = (s.tq[i] > 0 ? 1 : -1) * (180 + rn(s, 160));
  // the bark tears and a puff of ice bursts from the break
  for (let q = 0; q < 4; q++) {
    const vx = rn(s, 161) - 80;
    const vy = -rn(s, 120);
    const life = 40 + rn(s, 30);
    addBit(s, s.x0[i], s.y0[i], vx, vy, life);
  }
  s.cool[s.tre[i]] = 45;
}

function bodies(s) {
  for (let k = 0; k < MAXB; k++) {
    const ph = s.bph[k];
    if (ph === 0) continue;
    s.bt[k]++;
    if (ph === 1) {
      s.bvy[k] += GRAV;
      s.bpx[k] += s.bvx[k];
      s.bpy[k] += s.bvy[k];
      s.brot[k] += s.brv[k];
      const c = cosA(s.brot[k]);
      const sn = sinA(s.brot[k]);
      let ymax = -1 << 30;
      let ymin = 1 << 30;
      for (let j = 0; j < s.n; j++) {
        if (s.st[j] !== 1 || s.bod[j] !== k) continue;
        s.x0[j] = s.bpx[k] + ((s.rx0[j] * c - s.ry0[j] * sn) >> 14);
        s.y0[j] = s.bpy[k] + ((s.rx0[j] * sn + s.ry0[j] * c) >> 14);
        s.x1[j] = s.bpx[k] + ((s.rx1[j] * c - s.ry1[j] * sn) >> 14);
        s.y1[j] = s.bpy[k] + ((s.rx1[j] * sn + s.ry1[j] * c) >> 14);
        const a = s.y0[j] > s.y1[j] ? s.y0[j] : s.y1[j];
        const b = s.y0[j] < s.y1[j] ? s.y0[j] : s.y1[j];
        if (a > ymax) ymax = a;
        if (b < ymin) ymin = b;
      }
      if (ymax >= (GY + 2) << 8) {
        // it lands: the ice shatters, the wood folds flat onto the ground
        s.bph[k] = 2;
        s.bt[k] = 0;
        const span = ymax - ymin + 256;
        for (let j = 0; j < s.n; j++) {
          if (s.st[j] !== 1 || s.bod[j] !== k) continue;
          const ice = (s.iceMax * (s.frc[j] >> 4)) >> 12;
          if (ice > 40 && s.np < MAXP) {
            const mx = (s.x0[j] + s.x1[j]) >> 1;
            const my = (s.y0[j] + s.y1[j]) >> 1;
            const nb = ice > 160 ? 2 : 1;
            for (let q = 0; q < nb; q++) {
              const vx = rn(s, 241) - 120;
              const vy = -60 - rn(s, 160);
              const life = 30 + rn(s, 40);
              addBit(s, mx, my < GY << 8 ? my : GY << 8, vx, vy, life);
            }
          }
          s.frc[j] = s.frc[j] / 3 | 0;
          // where it will lie: rows GY+1 .. GY+5
          s.rx0[j] = s.y0[j];
          s.ry0[j] = ((GY + 1) << 8) + Math.trunc(((s.y0[j] - ymin) * 1024) / span);
          s.rx1[j] = s.y1[j];
          s.ry1[j] = ((GY + 1) << 8) + Math.trunc(((s.y1[j] - ymin) * 1024) / span);
        }
      }
    } else if (ph === 2) {
      const t = s.bt[k] > 8 ? 8 : s.bt[k];
      for (let j = 0; j < s.n; j++) {
        if (s.st[j] !== 1 || s.bod[j] !== k) continue;
        s.y0[j] = s.rx0[j] + (((s.ry0[j] - s.rx0[j]) * t) >> 3);
        s.y1[j] = s.rx1[j] + (((s.ry1[j] - s.rx1[j]) * t) >> 3);
      }
      if (s.bt[k] >= 8) {
        s.bph[k] = 3;
        s.bt[k] = 0;
      }
    } else if (s.bt[k] >= 330) {
      // gone: the stub puts out a new limb, which grows from nothing
      for (let j = 0; j < s.n; j++) {
        if (s.st[j] !== 1 || s.bod[j] !== k) continue;
        s.st[j] = 0;
        s.grow[j] = 0;
        s.frc[j] = 0;
        s.b[j] = 0;
        s.bv[j] = 0;
      }
      s.bph[k] = 0;
    }
  }
}

function bits(s) {
  let w = 0;
  for (let k = 0; k < s.np; k++) {
    let vy = s.pvy[k] + GRAV;
    let vx = s.pvx[k];
    let x = s.px[k] + vx;
    let y = s.py[k] + vy;
    let l = s.pl[k] - 1;
    if (y >= s.pg[k] && vy > 0) {
      y = s.pg[k];
      if (vy > 90) {
        vy = -((vy / 3) | 0);
        vx = (vx / 2) | 0;
      } else {
        const gx = x >> 8;
        if (gx >= 0 && gx < W) s.gl[gx] = s.gl[gx] + 40 > 255 ? 255 : s.gl[gx] + 40;
        l = 0;
      }
    }
    if (l <= 0 || x < -256 || x >= W << 8) continue;
    s.px[w] = x;
    s.py[w] = y;
    s.pvx[w] = vx;
    s.pvy[w] = vy;
    s.pl[w] = l;
    s.pg[w] = s.pg[k];
    w++;
  }
  s.np = w;
}

function weather(s) {
  s.left--;
  if (s.left <= 0) {
    s.phase ^= 1;
    s.left = s.phase ? (50 + rn(s, 40)) * 30 : (40 + rn(s, 30)) * 30;
  }
  const tg = s.phase ? 256 : 0;
  if (s.wet < tg) s.wet++;
  else if (s.wet > tg) s.wet--;
  s.sun = 256 - s.wet;
  const T = s.T;
  // the sun slides along the far woods, once in 97 s
  s.sx = (32 << 8) + ((SIN[Math.floor(((T % 2910) * 1024) / 2910)] * 22) >> 6);
  s.sy = (103 << 8) + ((SIN[Math.floor(((T % 1730) * 1024) / 1730)] * 3) >> 6);
  // the wind: two slow swells and, in the storm, gusts; each tree feels it a little after the last
  let wd = (SIN[((T & 1023) * 7) & 1023] + (SIN[((T & 1023) * 3 + 300) & 1023] >> 1)) >> 6;
  wd = (wd * (48 + s.wet)) >> 8;
  s.wbuf[T & 63] = wd;
  for (let t = 0; t < s.nt; t++) s.tE[t] = s.wbuf[(T - (s.tbx[t] >> 10)) & 63];
}

function glaze(s) {
  const n = s.n;
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < n; i++) {
    if (s.st[i]) continue;
    let f = s.frc[i];
    if (s.wet > 0) {
      // rain freezes on what it lands on: a level limb catches more than an upright one
      const c = cosA(s.ax[i]);
      const cf = 160 + (((c < 0 ? -c : c) * 96) >> 14);
      f += (s.wet * cf) >> 10;
    }
    if (s.sun > 0) {
      f -= s.sun >> 5;
      // the low sun warms the bark and the ice lets go in sheets
      if (s.grow[i] === 256 && f > 8192) {
        const pr = (s.sun * (f >> 8)) >> 11;
        if ((hash(i * 977 + 13, s.T) & 65535) < pr) {
          const ice = (s.iceMax * (f >> 4)) >> 12;
          const nb = 1 + ((s.len[i] >> 8) * ice >> 9);
          for (let q = 0; q < nb && q < 4; q++) {
            const u = rn(s, 257);
            const vx = rn(s, 61) - 30;
            const vy = rn(s, 40);
            addBit(s, s.x0[i] + (((s.x1[i] - s.x0[i]) * u) >> 8), s.y0[i] + (((s.y1[i] - s.y0[i]) * u) >> 8), vx, vy, 90);
          }
          f >>= 2;
        }
      }
    }
    f = f < 0 ? 0 : f > 65535 ? 65535 : f;
    s.frc[i] = f;
    sum += f;
    cnt++;
  }
  s.lvl = cnt ? Math.trunc(sum / cnt) : 0;
  // a limb that carries more than it can hold gives way; one at a time
  for (let i = 0; i < n; i++) {
    if (s.st[i] || s.dep[i] === 0 || s.grow[i] !== 256) continue;
    const t = s.tre[i];
    if (s.cool[t] > 0) continue;
    const tq = s.tq[i];
    if ((tq < 0 ? -tq : tq) > s.SS[i]) {
      snap(s, i);
      break;
    }
  }
  for (let t = 0; t < s.nt; t++) if (s.cool[t] > 0) s.cool[t]--;
  // limbs grow back, each once the one it stands on is whole
  for (let i = 0; i < n; i++) {
    if (s.st[i] || s.grow[i] >= 256) continue;
    const p = s.par[i];
    if (p < 0 || (s.st[p] === 0 && s.grow[p] === 256)) s.grow[i] += 2 > 256 - s.grow[i] ? 256 - s.grow[i] : 2;
  }
  for (let x = 0; x < W; x++) s.gl[x] -= (s.gl[x] + 127) >> 7;
}

function step(s) {
  s.T++;
  weather(s);
  physics(s);
  glaze(s);
  bodies(s);
  bits(s);
  if (s.calm > 0) s.calm--;
}

function rebuild(s) {
  const keep = s.ready ? s.lvl : 52000;
  for (let k = 0; k < MAXB; k++) s.bph[k] = 0;
  buildStand(s);
  for (let i = 0; i < s.n; i++) s.frc[i] = keep;
  s.calm = 30;
  s.both = true;
}

function first(s) {
  s.rs = (rnd32() ^ 0x5bd1e995) >>> 0 || 1;
  s.seed = rnd32() | 1;
  s.phase = 0;
  s.left = (38 + rn(s, 14)) * 30;
  s.wet = 0;
  s.sun = 256;
  // the far woods
  let h = 0;
  for (let x = 0; x < W; x++) {
    h += rn(s, 5) - 2;
    h = h < -3 ? -3 : h > 3 ? 3 : h;
    s.HZ[x] = GY - 6 + h - (hash(s.seed, x) & 1);
  }
}

export function setup(params) {
  params.s = newState();
}

export function update(dt, input, params) {
  if (!params.s) params.s = newState();
  const s = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(s, kv);
  const hbQ = (s.hb + 32) >> 6;
  const twQ = (s.tw + 32) >> 6;
  if (!s.ready) first(s);
  if (hbQ !== s.hbQ || twQ !== s.twQ || s.ntI !== s.ntQ) {
    s.hbQ = hbQ;
    s.twQ = twQ;
    s.ntQ = s.ntI;
    s.hb = hbQ << 6;
    s.tw = twQ << 6;
    rebuild(s);
    if (!s.ready) for (let t = 0; t < PREWARM; t++) step(s);
    s.ready = true;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK_US) {
    s.acc -= TICK_US;
    step(s);
  }
}

// A limb into the frame's layers: wood, ice, and how bright the ice is. Each LED is measured
// along the limb and across it, both stepping by a constant from one column to the next, so
// beside the limb a test is two additions; only past the ends is a square root looked up.
function capsule(s, LA, x0, y0, x1, y1, len4, rw, ro, fade) {
  const rw4 = rw >> 4;
  const ro4 = ro >> 4;
  let RR = ro4 + 8;                   // the reach of the test, 1/16 LED
  if (RR > 127) RR = 127;
  const R = RR << 4;                  // and in 1/256 LED
  let by0 = ((y0 < y1 ? y0 : y1) - R) >> 8;
  let by1 = ((y0 > y1 ? y0 : y1) + R) >> 8;
  if (by0 < 0) by0 = 0;
  if (by1 > H - 1) by1 = H - 1;
  let gx0 = ((x0 < x1 ? x0 : x1) - R) >> 8;
  let gx1 = ((x0 > x1 ? x0 : x1) + R) >> 8;
  if (gx0 < 0) gx0 = 0;
  if (gx1 > W - 1) gx1 = W - 1;
  if (gx0 > gx1 || by0 > by1) return;
  // what a pixel gets at each distance: the ice in the high byte, the wood in the low
  const CT = s.CT;
  const cW = rw4 * 32 > 255 ? 255 : rw4 * 32;
  const cO = ro4 * 32 > 255 ? 255 : ro4 * 32;
  for (let d = 0; d <= RR; d++) {
    let cw = (rw4 + 8 - d) * 16;
    cw &= ~(cw >> 31);
    let t = cw - cW;
    cw -= t & ~(t >> 31);
    let co = (ro4 + 8 - d) * 16;
    co &= ~(co >> 31);
    t = co - cO;
    co -= t & ~(t >> 31);
    CT[d] = (((co * fade) >> 8) << 8) | ((cw * fade) >> 8);
  }
  const ex = x1 - x0;
  const ey = y1 - y0;
  const dx = ex >> 4;
  const dy = ey >> 4;
  const L = len4;
  const ux = L > 0 ? Math.trunc((dx * 4096) / L) : 4096;
  const uy = L > 0 ? Math.trunc((dy * 4096) / L) : 0;
  const Lu = L << 12;
  const steep = ey > 256 || ey < -256;
  const sl = steep ? Math.trunc((ex * 65536) / ey) : 0;
  const lo = ey < 0 ? ey : 0;
  const hi = ey < 0 ? 0 : ey;
  // how far either side of the limb's line, along a row, the reach goes, and a quarter LED more
  const HW = steep ? Math.trunc((R * L) / (dy < 0 ? -dy : dy)) + 64 : 0;
  for (let y = by0; y <= by1; y++) {
    const yc = (y << 8) + 128;
    let xa = gx0, xb = gx1;
    if (steep) {
      // only the part of the limb within reach of this row, and the columns within reach of it
      let oa = yc - R - y0;
      let ob = yc + R - y0;
      oa = oa < lo ? lo : oa > hi ? hi : oa;
      ob = ob < lo ? lo : ob > hi ? hi : ob;
      const xq = x0 + Math.floor((oa * sl) / 65536);
      const xr = x0 + Math.floor((ob * sl) / 65536);
      const u = ((xq < xr ? xq : xr) - R - 128) >> 8;
      const v = ((xq > xr ? xq : xr) + R - 128) >> 8;
      const xm = x0 + Math.floor(((yc - y0) * sl) / 65536);
      const um = (xm - HW - 128) >> 8;
      const vm = (xm + HW - 128) >> 8;
      xa = u > xa ? u : xa;
      xa = um > xa ? um : xa;
      xb = v < xb ? v : xb;
      xb = vm < xb ? vm : xb;
    }
    if (xa > xb) continue;
    const cy = (yc - y0) >> 4;
    const cx = ((xa << 8) + 128 - x0) >> 4;
    let al = cx * ux + cy * uy;
    let ac = cy * ux - cx * uy;
    const al1 = al + (xb - xa) * (ux << 4);
    const row = y * W;
    if (al >= 0 && al <= Lu && al1 >= 0 && al1 <= Lu) {
      // the whole row is beside the limb, not past an end: the distance is straight across
      for (let x = xa; x <= xb; x++, ac -= uy << 4) {
        const a4 = (ac < 0 ? -ac : ac) >> 12;
        const v = CT[a4 < RR ? a4 : RR];
        const p = row + x;
        if (v > LA[p]) LA[p] = v;
      }
      continue;
    }
    for (let x = xa; x <= xb; x++, al += ux << 4, ac -= uy << 4) {
      // past either end the distance is to the end; beside the limb it is straight across
      const e4 = (al < 0 ? -al : al > Lu ? al - Lu : 0) >> 12;
      const a4 = (ac < 0 ? -ac : ac) >> 12;
      let d2 = e4 * e4 + a4 * a4;
      d2 = d2 > 16383 ? 16383 : d2;
      const d = SQ[d2];
      const v = CT[d < RR ? d : RR];
      const p = row + x;
      if (v > LA[p]) LA[p] = v;
    }
  }
}

// One row of what lies behind the trees: the sky, the sun, the far woods and the ground, and
// the light the glaze would carry at each LED of it. A frame refreshes every eighth row.
function background(s, y) {
  const sun = s.sun, wet = s.wet;
  const BG = s.BG, IC = s.IC;
  const sx4 = s.sx >> 4;
  const sy4 = s.sy >> 4;
  const br = (SKC[y * 3] * sun + SKS[y * 3] * wet) >> 8;
  const bg = (SKC[y * 3 + 1] * sun + SKS[y * 3 + 1] * wet) >> 8;
  const bb = (SKC[y * 3 + 2] * sun + SKS[y * 3 + 2] * wet) >> 8;
  const gh = (SKC[(GY - 1) * 3] * sun + SKS[(GY - 1) * 3] * wet) >> 8;
  const gg = (SKC[(GY - 1) * 3 + 1] * sun + SKS[(GY - 1) * 3 + 1] * wet) >> 8;
  const gb = (SKC[(GY - 1) * 3 + 2] * sun + SKS[(GY - 1) * 3 + 2] * wet) >> 8;
  const dy = (y << 4) + 8 - sy4;
  for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    let r, g, b;
    const dx = (x << 4) + 8 - sx4;
    const d2 = dx * dx + dy * dy;
    if (y < GY) {
      r = br;
      g = bg;
      b = bb;
      if (sun > 0) {
        let k = d2 >> 10;
        if (k > 1023) k = 1023;
        const gw = (GLW[k] * sun) >> 8;
        r += (gw * 250) >> 8;
        g += (gw * 150) >> 8;
        b += (gw * 70) >> 8;
        if (k < 2) {
          r += (sun * 120) >> 8;
          g += (sun * 110) >> 8;
          b += (sun * 70) >> 8;
        }
      }
      if (y >= s.HZ[x]) {
        const a = 120 + ((sun * 70) >> 8);
        r = r - ((r * a) >> 8) + ((14 * a) >> 8);
        g = g - ((g * a) >> 8) + ((14 * a) >> 8);
        b = b - ((b * a) >> 8) + ((24 * a) >> 8);
      }
    } else {
      // glazed snow: the horizon's light, and the sun's path across the ice
      r = ((gh * 180) >> 8) + 14;
      g = ((gg * 180) >> 8) + 16;
      b = ((gb * 180) >> 8) + 24;
      if (sun > 0) {
        let ax = dx < 0 ? -dx : dx;
        ax >>= 3;
        const sp = ax < 40 ? ((((40 - ax) * (40 - ax)) >> 4) * sun) >> 8 : 0;
        const fy = 8 - (y - GY);
        r += (sp * fy * 2) >> 4;
        g += (sp * fy * 3) >> 5;
        b += (sp * fy) >> 5;
      }
    }
    r = r > 255 ? 255 : r;
    g = g > 255 ? 255 : g;
    b = b > 255 ? 255 : b;
    BG[q] = r;
    BG[q + 1] = g;
    BG[q + 2] = b;
    // the glaze carries the light behind it, gold toward the sun and silver away
    // from it, over the sky it sits on: the colour a pixel of full ice takes
    let lr = 116, lg = 122, lb = 136;
    if (sun > 0) {
      let k = d2 >> 13;
      if (k > 1023) k = 1023;
      const pr = GLW[k];
      const cr = 72 + ((pr * 200) >> 8);
      const cg = 84 + ((pr * 170) >> 8);
      const cb = 112 + ((pr * 40) >> 8);
      lr = (lr * wet + cr * sun) >> 8;
      lg = (lg * wet + cg * sun) >> 8;
      lb = (lb * wet + cb * sun) >> 8;
    }
    lr = ((r * 455) >> 8) + (((lr > 255 ? 255 : lr) * 255) >> 8);
    lg = ((g * 455) >> 8) + (((lg > 255 ? 255 : lg) * 255) >> 8);
    lb = ((b * 455) >> 8) + (((lb > 255 ? 255 : lb) * 255) >> 8);
    IC[q] = lr > 255 ? 255 : lr;
    IC[q + 1] = lg > 255 ? 255 : lg;
    IC[q + 2] = lb > 255 ? 255 : lb;
  }
}

// an LED a glint, a bit of ice or a raindrop lands on, set again with what it adds
function lift(s, display, x, y, r, g, b) {
  const out = s.out;
  const q = (y * W + x) * 3;
  out[q] += r;
  out[q + 1] += g;
  out[q + 2] += b;
  const R = out[q] > 255 ? 255 : out[q];
  const G = out[q + 1] > 255 ? 255 : out[q + 1];
  const B = out[q + 2] > 255 ? 255 : out[q + 2];
  display.setPixel(x, y, R, G, B);
}

export function draw(display, params) {
  const s = params.s;
  if (!s || !s.ready) return;
  const out = s.out, L0 = s.L0, L1 = s.L1, LB = s.LB;
  const sun = s.sun, wet = s.wet;
  // the standing limbs are drawn in two halves, odd and even, each into its own
  // layer on alternate frames; the limbs falling and lying are drawn every frame
  const par = s.fc & 1;
  const all = s.both;
  s.both = false;
  if (all) {
    L0.fill(0);
    L1.fill(0);
  } else (par ? L1 : L0).fill(0);
  LB.fill(0);
  for (let i = 0; i < s.n; i++) {
    const st = s.st[i];
    if (st === 0 && s.grow[i] === 0) continue;
    if (st === 0 && !all && (i & 1) !== par) continue;
    const LA = st ? LB : (i & 1) ? L1 : L0;
    let fade = 256;
    if (st === 1) {
      const k = s.bod[i];
      if (s.bph[k] === 3 && s.bt[k] > 240) fade = ((330 - s.bt[k]) * 256) / 90 | 0;
    }
    const rw = st ? s.wr[i] : s.rwE[i];
    const ice = (s.iceMax * (s.frc[i] >> 4)) >> 12;
    capsule(s, LA, s.x0[i], s.y0[i], s.x1[i], s.y1[i], ((s.len[i] * s.grow[i]) >> 8) >> 4, rw, rw + ice, fade);
  }
  // icicles under the level limbs of a heavy glaze
  for (let i = 0; i < s.n; i++) {
    if (s.st[i] || s.grow[i] !== 256 || s.dep[i] === 0) continue;
    if (!all && (i & 1) !== par) continue;
    const ice = (s.iceMax * (s.frc[i] >> 4)) >> 12;
    if (ice < 90) continue;
    const LA = (i & 1) ? L1 : L0;
    const c = cosA(s.ax[i]);
    if (c > -5700 && c < 5700) continue;
    const nI = s.len[i] >> 9;
    for (let j = 0; j < nI; j++) {
      const h = hash(i * 31 + j, s.seed);
      const u = (((2 * j + 1) * 256) / (2 * nI) | 0) + (h & 31) - 16;
      const ix = (s.x0[i] + (((s.x1[i] - s.x0[i]) * u) >> 8)) >> 8;
      const iy = (s.y0[i] + (((s.y1[i] - s.y0[i]) * u) >> 8) + s.rwE[i] + ice) >> 8;
      const ln = ((ice - 90) * (2 + ((h >> 5) & 3))) >> 7;
      if (ix < 0 || ix >= W) continue;
      for (let k = 0; k <= ln; k++) {
        const y = iy + k;
        if (y < 0 || y >= GY) break;
        const p = y * W + ix;
        const a = 230 - k * 40;
        if (a <= 0) break;
        if (a > LA[p] >> 8) LA[p] = (a << 8) | (LA[p] & 255);
      }
    }
  }
  // what lies behind, a few rows fresh each frame; then the ice and the wood over it
  s.fc++;
  if (!s.bgOk) {
    for (let y = 0; y < H; y++) background(s, y);
    s.bgOk = true;
  } else {
    for (let y = s.fc & 15; y < H; y += 16) background(s, y);
  }
  const BG = s.BG, IC = s.IC;
  const woodR = (10 * sun + 26 * wet) >> 8;
  const woodG = (8 * sun + 24 * wet) >> 8;
  const woodB = (10 * sun + 28 * wet) >> 8;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const q = p * 3;
      let r = BG[q], g = BG[q + 1], b = BG[q + 2];
      let v = L0[p] > L1[p] ? L0[p] : L1[p];
      v = LB[p] > v ? LB[p] : v;
      if (v) {
        const ia = v >> 8;
        const wa = v & 255;
        r += ((IC[q] - r) * ia) >> 8;
        g += ((IC[q + 1] - g) * ia) >> 8;
        b += ((IC[q + 2] - b) * ia) >> 8;
        r += ((woodR - r) * wa) >> 8;
        g += ((woodG - g) * wa) >> 8;
        b += ((woodB - b) * wa) >> 8;
      }
      out[q] = r;
      out[q + 1] = g;
      out[q + 2] = b;
      display.setPixel(x, y, r, g, b);
    }
  }
  // glints where the low sun catches the ice
  if (sun > 0) {
    const env = (s.T & 3) === 1 ? 255 : (s.T & 3) === 2 ? 150 : (s.T & 3) === 0 ? 70 : 110;
    for (let i = 0; i < s.n; i++) {
      if (s.st[i] || s.grow[i] !== 256) continue;
      const f = s.frc[i];
      if (f < 16384) continue;
      const h = hash(i * 131 + 7, (s.T >> 2) ^ s.seed);
      if ((h & 4095) >= ((sun * (f >> 8)) >> 9)) continue;
      const u = (h >> 12) & 255;
      const ice = (s.iceMax * (f >> 4)) >> 12;
      const gx = (s.x0[i] + (((s.x1[i] - s.x0[i]) * u) >> 8)) >> 8;
      const gy = (s.y0[i] + (((s.y1[i] - s.y0[i]) * u) >> 8) - s.rwE[i] - ice + 128) >> 8;
      if (gx < 0 || gx >= W || gy < 0 || gy >= H) continue;
      const e = (env * sun) >> 8;
      lift(s, display, gx, gy, e, (e * 235) >> 8, (e * 190) >> 8);
    }
  }
  // bits of ice in the air
  for (let k = 0; k < s.np; k++) {
    const x = s.px[k] >> 8;
    const y = s.py[k] >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const e = s.pl[k] > 20 ? 200 : s.pl[k] * 10;
    lift(s, display, x, y, e, (e * 230) >> 8, (e * 210) >> 8);
  }
  // glitter on the ground where ice came down
  for (let x = 0; x < W; x++) {
    const gv = s.gl[x];
    if (gv < 8) continue;
    for (let y = GY + 1; y < H; y++) {
      const h = hash(x * 131 + y, (s.T >> 1) ^ s.seed);
      if ((h & 255) >= gv >> 2) continue;
      const e = 90 + ((h >> 8) & 127);
      lift(s, display, x, y, e, e, e);
    }
  }
  // freezing rain, fine and grey
  if (wet > 0) {
    const nr = (wet * 40) >> 8;
    const lean = s.tE[0];
    for (let k = 0; k < nr; k++) {
      const h = hash(k * 7 + 3, s.seed);
      const y = (((s.T % 150) * 5 + (h & 1023)) % 150) - 12;
      const x = ((h >>> 10) % 84) - 10 + ((y * lean) >> 10);
      for (let j = 0; j < 3; j++) {
        const yy = y - j * 2;
        const xx = x - ((j * 2 * lean) >> 10);
        if (yy < 0 || yy >= H || xx < 0 || xx >= W) continue;
        const e = ((22 - j * 6) * wet) >> 8;
        lift(s, display, xx, yy, e, e, e + 4);
      }
    }
  }
}
