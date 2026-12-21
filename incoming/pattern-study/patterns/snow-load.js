// ===== Patternflow pattern =====
// Title:   Snow Load
// Family:  snowload
// Idea:    Snow builds on the boughs of a spruce until one bends past what it can hold and drops its load, and the freed bough springs up while the falling clump lands on the boughs below, so one release can run down the whole tree as a chain of white bursts before the snowfall loads it again.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 637
// Round:   637
// ===============================
// @matrix 64x128
// @knobs Wet=-1..1, Trees=0..4, Flurry=-1..1, Crown=-1..1
//
// Knob 1: Wet. What kind of snow is falling. At -1 it is dry powder: a bough holds a thin line of
// it, barely bends and lets it go often in small smoking puffs. In the middle the boughs carry
// pillows and drop clumps with a burst of powder. At 1 it is wet and heavy: the boughs bend far
// down under thick loads and let go rarely, all at once, in heavy clumps that knock the boughs
// below.
// Knob 2: Trees. How many trees stand in the snow: one at 0, three at 2, five at 4, the extra
// ones further back in the falling snow. Each turn to a new count plants them again.
// Knob 3: Flurry. How hard it snows. At -1 a few flakes drift through a clear night and the trees
// load slowly; at 1 big flakes pour down, the trees behind grey out and the boughs fill fast.
// Knob 4: Crown. The shape of the trees. At -1 a narrow fir spire whose short stiff boughs reach
// up; in the middle a spruce whose long boughs droop; at 1 wide flat shelves that hold slabs.
//
// Each bough is a spring: the snow on it bends it, and when the load is more than it can hold, or
// the bough is bent so steep that the snow slides, it lets go. The released snow leaves as clumps
// and a cloud of powder, and the bough whips up past its rest and rings. A clump that lands on a
// bough below adds its weight and a knock to it, so a full tree can unload from the top down in
// one run. Gusts come every few seconds and shake the boughs; now and then a strong one shakes a
// whole tree bare. Snowfall comes in bands, and the moon behind the cloud brightens and fades.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 240; // ticks run before the panel opens
const GW = 32, GH = 64, NG = GW * GH; // the powder grid, two LEDs a cell
const NB = 240; // bough slots
const NC = 96; // clump slots
const NF = 420; // flake slots
const NS = 160; // spark slots: the glitter thrown off as a bough lets go
const HZ = 116; // the horizon row
const FULL = 65536; // a bough's fill when it holds all it can

// trees for each count: x of the trunk, base row, height, scale (of 256), depth (0 near, 2 far);
// listed far first, so they are drawn in order
const LAY = [
  [[32, 124, 116, 256, 0]],
  [[50, 118, 70, 150, 1], [24, 124, 112, 248, 0]],
  [[6, 118, 64, 138, 2], [55, 119, 82, 172, 1], [27, 124, 114, 252, 0]],
  [[6, 118, 62, 130, 2], [40, 117, 52, 110, 2], [53, 120, 84, 180, 1], [23, 124, 112, 250, 0]],
  [[4, 118, 64, 140, 2], [36, 117, 56, 120, 2], [61, 117, 50, 110, 2], [50, 121, 90, 190, 1], [19, 124, 108, 240, 0]],
];
const HAZE = [0, 92, 150]; // how much of the sky each depth takes on

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const ihash = (v) => {
  let x = v | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
};
function isqrt(n) {
  let r = 0, b = 1 << 30;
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

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];

// how much of its length a bough keeps across when its mean slope is i/64
const COS1 = new Int32Array(256);
for (let i = 0; i < 256; i++) COS1[i] = tdiv(256 * 64 * 16, isqrt((4096 + i * i) * 256));

// the snow along a bough, trunk to tip: little in the shelter by the trunk, most past the middle
const P = new Int32Array(257);
let PAV = 0;
{
  let mx = 0;
  const raw = new Int32Array(257);
  for (let u = 0; u <= 256; u++) {
    let v = tdiv(u * (256 - u) * (64 + u), 256);
    if (u < 40) v = tdiv(v * u, 40);
    raw[u] = v;
    if (v > mx) mx = v;
  }
  let sum = 0;
  for (let u = 0; u <= 256; u++) {
    P[u] = tdiv(raw[u] * 256, mx);
    if (u < 256) sum += P[u];
  }
  PAV = sum >> 8;
}

function newState() {
  return {
    rs: 1,
    init: 0,
    nt: 0,
    acc: 0,
    tk: 0,
    // trees
    TX: new Int32Array(5), TB: new Int32Array(5), TH: new Int32Array(5), TS: new Int32Array(5), TD: new Int32Array(5),
    T0: new Int32Array(5), T1: new Int32Array(5),
    // boughs: tree, side, tier (of 256 down the tree), root row, length jitter, seed,
    // fill (of FULL), bend and its speed (Q12 slope)
    nb: 0,
    BT: new Int32Array(NB), BS: new Int32Array(NB), BF: new Int32Array(NB), BY: new Int32Array(NB),
    BJ: new Int32Array(NB), BR: new Int32Array(NB),
    BM: new Int32Array(NB), BD: new Int32Array(NB), BV: new Int32Array(NB),
    // worked out each tick: length, base slope, droop (Q8), span, snow peak (Q8), what it holds
    BL: new Int32Array(NB), BA: new Int32Array(NB), BC: new Int32Array(NB), BX: new Int32Array(NB),
    BP: new Int32Array(NB), BK: new Int32Array(NB),
    // clumps: Q8 position and speed, mass, tree, the bough it left
    CX: new Int32Array(NC), CY: new Int32Array(NC), CU: new Int32Array(NC), CV: new Int32Array(NC),
    CM: new Int32Array(NC), CT: new Int32Array(NC), CB: new Int32Array(NC), CS: new Uint8Array(NC),
    // flakes: Q8 position, fall speed, sway phase, near or far
    FX: new Int32Array(NF), FY: new Int32Array(NF), FV: new Int32Array(NF), FP: new Int32Array(NF), FZ: new Uint8Array(NF),
    // sparks: Q8 position and speed, ticks left, and the next slot to take
    SX: new Int32Array(NS), SY: new Int32Array(NS), SU: new Int32Array(NS), SV: new Int32Array(NS), SL: new Int32Array(NS),
    sk: 0,
    // the powder in the air, and the snow piled under the near tree (Q8 rows)
    M: new Int32Array(NG), M2: new Int32Array(NG), MR: new Int32Array(GH),
    G: new Int32Array(W),
    RID: new Int32Array(W),
    // weather
    fall: 160, wx: 0, gt: 300, gp: 0, gl: 1, gm: 0, gd: 1, ga: 0, moon: 200,
    F: new Uint8Array(N * 3),
    SR: new Int32Array(H), SG: new Int32Array(H), SB: new Int32Array(H),
    k1: 0, k2: 512, k3: 0, k4: 15,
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

// plant the trees for the count, and their boughs
function layout(s) {
  const L = LAY[s.nt - 1];
  let nb = 0;
  for (let t = 0; t < s.nt; t++) {
    const e = L[t];
    s.TX[t] = e[0];
    s.TB[t] = e[1];
    s.TH[t] = e[2];
    s.TS[t] = e[3];
    s.TD[t] = e[4];
    const top = e[1] - e[2];
    let tiers = tdiv(e[2], 5);
    if (tiers > 22) tiers = 22;
    if (tiers < 6) tiers = 6;
    s.T0[t] = nb;
    for (let i = 0; i < tiers; i++) {
      const y = top + 3 + tdiv((e[2] - 7) * i, tiers - 1);
      const f = tdiv(i * 256, tiers - 1);
      for (let side = -1; side <= 1; side += 2) {
        if (nb >= NB) break;
        s.BT[nb] = t;
        s.BS[nb] = side;
        s.BF[nb] = f;
        s.BY[nb] = y + (i > 0 && i < tiers - 1 ? rndi(s, 3) - 1 : 0);
        s.BJ[nb] = 176 + rndi(s, 120);
        s.BR[nb] = rnd(s) & 0xffff;
        s.BM[nb] = 16384 + rndi(s, 40000);
        s.BD[nb] = 0;
        s.BV[nb] = 0;
        nb++;
      }
    }
    s.T1[t] = nb;
  }
  s.nb = nb;
  for (let c = 0; c < NC; c++) s.CS[c] = 0;
  for (let i = 0; i < NS; i++) s.SL[i] = 0;
  for (let i = 0; i < NG; i++) s.M[i] = 0;
  for (let y = 0; y < GH; y++) s.MR[y] = 0;
  for (let x = 0; x < W; x++) {
    s.G[x] = 0;
    s.RID[x] = 2 + ((ihash(x * 7 + 3) >>> 29) & 3) + ((ihash((x >> 2) + 101) >>> 30) & 3);
  }
  shapeAll(s);
  // settle each bough under its load
  for (let b = 0; b < nb; b++) s.BD[b] = target(s, b);
  shapeAll(s);
}

// the shape of every bough this tick, from the crown, the snow and its bend
function shapeAll(s) {
  const k4 = s.k4, k1 = s.k1;
  const wq = at3([118, 256, 330], k4);
  const a0 = at3([-150, 26, -12], k4);
  const c0 = at3([28, 124, 40], k4);
  const capT = at3([300, 900, 1600], k1);
  for (let b = 0; b < s.nb; b++) {
    const t = s.BT[b], f = s.BF[b];
    let L = 384 + 29 * f;
    L = (L * s.TS[t]) >> 8;
    L = (L * wq) >> 8;
    L = (L * s.BJ[b]) >> 8;
    L >>= 8;
    if (L < 1) L = 1;
    s.BL[b] = L;
    const d8 = s.BD[b] >> 4;
    const A = a0 + (d8 >> 1);
    const C = ((((c0 * (154 + ((f * 102) >> 8))) >> 8) * (176 + ((s.BR[b] >> 8) & 127))) >> 8) + (d8 >> 2);
    s.BA[b] = A;
    s.BC[b] = C;
    let m = A + C;
    if (m < 0) m = -m;
    m >>= 2;
    if (m > 255) m = 255;
    let lx = (L * COS1[m]) >> 8;
    if (lx < 1) lx = 1;
    s.BX[b] = lx;
    const cap = (L * capT * (200 + (s.BR[b] & 127))) >> 8;
    s.BK[b] = cap;
    const mass = ((s.BM[b] >> 4) * cap) >> 12;
    let tp = tdiv(mass * 256, lx * PAV);
    if (tp > 1900) tp = 1900;
    s.BP[b] = tp;
  }
}

// how far the snow on a bough bends it (Q12 slope)
function target(s, b) {
  const stiff = at3([4200, 2300, 1900], s.k4);
  const mass = ((s.BM[b] >> 4) * s.BK[b]) >> 12;
  return tdiv(mass * s.BL[b] * 16, stiff);
}

// the row (Q8) of a bough's top, under its snow, at h LEDs out from the trunk
const topAt = (s, b, h) => (s.BY[b] << 8) + s.BA[b] * h + tdiv(s.BC[b] * h * h, s.BX[b]);

function addMist(s, x, y, v) {
  // x and y are LED rows and columns
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y >> 1) * GW + (x >> 1);
  const m = s.M[i] + v;
  s.M[i] = m > 60000 ? 60000 : m;
  s.MR[y >> 1] |= 1 << (x >> 1);
}

function spawn(s, x, y, u, v, m, t, b) {
  for (let c = 0; c < NC; c++) {
    if (s.CS[c]) continue;
    s.CS[c] = 1;
    s.CX[c] = x;
    s.CY[c] = y;
    s.CU[c] = u;
    s.CV[c] = v;
    s.CM[c] = m;
    s.CT[c] = t;
    s.CB[c] = b;
    return;
  }
}

// a bough lets go of part of its load
function shed(s, b, frac) {
  const cap = s.BK[b];
  const rel = (((s.BM[b] * frac) >> 8) >> 4) * cap >> 12;
  s.BM[b] -= (s.BM[b] * frac) >> 8;
  const k1 = s.k1;
  const pw = at3([190, 110, 34], k1);
  const csz = at3([260, 900, 2400], k1);
  const powder = (rel * pw) >> 8;
  let cm = rel - powder;
  const t = s.BT[b], side = s.BS[b], lx = s.BX[b], cx = s.TX[t];
  // the powder smokes off along the outer part
  const pe = powder >> 1;
  for (let i = 0; i < 8; i++) {
    const h = (lx * (60 + rndi(s, 196))) >> 8;
    const yq = topAt(s, b, h) - ((s.BP[b] * P[tdiv(h * 256, lx)]) >> 8);
    const x = cx + side * h, y = (yq >> 8) - 1;
    addMist(s, x, y, pe);
    addMist(s, x, y + 3, pe >> 1);
    addMist(s, x + side * 2, y + 1, pe >> 1);
  }
  // and glitters for a moment as it goes
  let ns = 4 + (rel >> 9);
  if (ns > 16) ns = 16;
  for (let i = 0; i < ns; i++) {
    const h = (lx * (80 + rndi(s, 176))) >> 8;
    const yq = topAt(s, b, h) - ((s.BP[b] * P[tdiv(h * 256, lx)]) >> 8);
    const u = side * rndi(s, 48) + rndi(s, 64) - 32 + (s.wx >> 1);
    const v = -16 - rndi(s, 56);
    const life = 18 + rndi(s, 18);
    const k = s.sk;
    s.sk = k + 1 >= NS ? 0 : k + 1;
    s.SX[k] = ((cx + side * h) << 8) + 128;
    s.SY[k] = yq - 128;
    s.SU[k] = u;
    s.SV[k] = v;
    s.SL[k] = life;
  }
  let n = 1 + tdiv(cm, csz);
  if (n > 5) n = 5;
  if (cm > 120) {
    const each = tdiv(cm, n);
    for (let i = 0; i < n; i++) {
      const h = (lx * (120 + rndi(s, 130))) >> 8;
      const yq = topAt(s, b, h) - ((s.BP[b] * P[tdiv(h * 256, lx)]) >> 8);
      const u = side * (8 + rndi(s, 30)) + (s.wx >> 1);
      const v = -rndi(s, 40);
      spawn(s, ((cx + side * h) << 8) + 128, yq - 256, u, v, each, t, b);
    }
  }
  // the freed bough whips up past where it rests
  s.BV[b] -= tdiv(rel * 3, (s.BL[b] + 4) * 4);
}

function weather(s) {
  const t = s.tk;
  const base = at3([26, 160, 420], s.k3);
  const band = 256 + ((sn(Math.imul(t, 7500) >>> 16) * 92 + sn(Math.imul(t, 4700) >>> 16) * 58) >> 14);
  s.fall = (base * band) >> 8;
  s.moon = 196 + ((sn(Math.imul(t, 6602) >>> 16) * 36 + sn(Math.imul(t, 3998) >>> 16) * 24) >> 14) - (s.fall >> 5);
  if (s.moon > 255) s.moon = 255;
  // gusts: most of them stir the boughs, a strong one now and then shakes a tree bare
  if (s.gp > 0) {
    s.gp--;
    const ph = s.gl - s.gp;
    const half = s.gl >> 1;
    s.ga = ph < half ? tdiv(s.gm * ph, half) : tdiv(s.gm * (s.gl - ph), s.gl - half);
  } else {
    s.ga = 0;
    if (--s.gt <= 0) {
      const big = rndi(s, 10) === 0;
      s.gm = big ? 230 + rndi(s, 26) : 50 + rndi(s, 110);
      s.gl = 150 + rndi(s, 150);
      s.gp = s.gl;
      s.gd = rndi(s, 2) ? 1 : -1;
      s.gt = 500 + rndi(s, 2600);
    }
  }
  const drift = (sn(Math.imul(t, 2203) >>> 16) * 14 + sn(Math.imul(t, 1301) >>> 16) * 9) >> 14;
  s.wx = drift + ((s.gd * s.ga) >> 3);
}

function tick(s) {
  weather(s);
  shapeAll(s);
  const k1 = s.k1;
  const slide = at3([420, 560, 720], k1); // tip slope (Q8) past which the snow slides
  const whip = at3([140, 220, 360], k1); // bend speed past which it is thrown off
  const stiff = at3([4200, 2300, 1900], s.k4);
  const fall = s.fall, ga = s.ga;
  for (let b = 0; b < s.nb; b++) {
    const L = s.BL[b];
    // the snow that reaches it, past the bough above
    let ex = L;
    if (b >= 2 && s.BT[b - 2] === s.BT[b]) ex = L - ((s.BL[b - 2] * 3) >> 2);
    if (ex < tdiv(L + 2, 3)) ex = tdiv(L + 2, 3);
    s.BM[b] += tdiv(ex * fall * 128, s.BK[b] + 64);
    // the spring
    const mass = ((s.BM[b] >> 4) * s.BK[b]) >> 12;
    const tg = tdiv(mass * L * 16, stiff);
    let v = s.BV[b] + (((tg - s.BD[b]) * 25) >> 10);
    v -= (v * 12) >> 8;
    // a gust sways each bough on its own beat
    if (ga > 0) v += (sn((Math.imul(s.tk, 61 + (s.BR[b] & 31)) >> 2) + s.BR[b]) * s.gd * ga * (L + 6)) >> 22;
    s.BV[b] = v;
    s.BD[b] += v;
    // letting go
    const tip = s.BA[b] + 2 * s.BC[b];
    if (s.BM[b] >= FULL) shed(s, b, at3([200, 228, 244], k1));
    else if (tip > slide && s.BM[b] > 16384) shed(s, b, 216);
    else if (iabs(v) > whip && s.BM[b] > 22000) shed(s, b, 150);
  }
  // just after the panel opens the top of the near tree lets go, so the first run comes early
  if (s.tk === PRE + 20) {
    const t = s.nt - 1;
    for (let b = s.T0[t]; b < s.T1[t]; b++)
      if (s.BL[b] >= 7 && s.BM[b] > 26000) {
        shed(s, b, 236);
        break;
      }
  }
  // now and then a bough lets go of its own accord
  if ((rnd(s) & 1023) < 4) {
    const b = rndi(s, s.nb);
    if (s.BM[b] > 30000) shed(s, b, 160);
  }
  // clumps
  const er = at3([22, 9, 3], k1);
  for (let c = 0; c < NC; c++) {
    if (!s.CS[c]) continue;
    let v = s.CV[c] + 9;
    v -= v >> 5;
    const u = s.CU[c] + ((s.wx - s.CU[c]) >> 4);
    s.CU[c] = u;
    s.CV[c] = v;
    const y0 = s.CY[c];
    const x = s.CX[c] + u, y = y0 + v;
    s.CX[c] = x;
    s.CY[c] = y;
    const lx = x >> 8, ly = y >> 8;
    let m = s.CM[c];
    const e = ((m * er) >> 10) + 1;
    m -= e;
    addMist(s, lx, ly, e * 3);
    if (m < 40 || lx < -4 || lx > W + 4) {
      s.CS[c] = 0;
      continue;
    }
    s.CM[c] = m;
    const t = s.CT[c];
    let hit = -1;
    for (let b = s.CB[c] + 1; b < s.T1[t]; b++) {
      const h = ((x - (s.TX[t] << 8)) * s.BS[b]) >> 8;
      if (h < 1 || h > s.BX[b]) continue;
      const ys = topAt(s, b, h) - ((s.BP[b] * P[tdiv(h * 256, s.BX[b])]) >> 8);
      if (y0 < ys && y >= ys) {
        hit = b;
        break;
      }
    }
    if (hit >= 0) {
      const b = hit;
      const dep = (m * 3) >> 2;
      s.BM[b] += tdiv(dep << 8, s.BK[b] + 64) << 8;
      if (s.BM[b] > 2 * FULL) s.BM[b] = 2 * FULL;
      s.BV[b] += tdiv(m * 6, s.BL[b] + 4);
      addMist(s, lx, ly - 1, (m - dep) * 2);
      s.CS[c] = 0;
      continue;
    }
    const gy = (s.TB[t] << 8) - (s.TD[t] === 0 && lx >= 0 && lx < W ? s.G[lx] : 0);
    if (y >= gy) {
      if (s.TD[t] === 0) {
        for (let q = -2; q <= 2; q++) {
          const xx = lx + q;
          if (xx < 0 || xx >= W) continue;
          s.G[xx] += (m * (3 - iabs(q))) >> 5;
          if (s.G[xx] > 2300) s.G[xx] = 2300;
        }
      }
      addMist(s, lx, ly - 1, m);
      s.CS[c] = 0;
    }
  }
  // sparks
  for (let i = 0; i < NS; i++) {
    if (s.SL[i] <= 0) continue;
    let v = s.SV[i] + 4;
    v -= v >> 4;
    const u = s.SU[i] + ((s.wx - s.SU[i]) >> 4);
    s.SU[i] = u;
    s.SV[i] = v;
    s.SX[i] += u;
    s.SY[i] += v;
    s.SL[i]--;
    if (s.SX[i] < 0 || s.SX[i] >= W << 8 || s.SY[i] < 0 || s.SY[i] >= H << 8) s.SL[i] = 0;
  }
  // the pile under the tree settles
  if ((s.tk & 7) === 0) for (let x = 0; x < W; x++) s.G[x] -= (s.G[x] >> 9) + (s.G[x] > 0 ? 1 : 0);
  // the powder in the air sinks, drifts with the wind, spreads and thins
  // (a row's bits in MR cover every cell of it that holds any, so clear rows are passed over)
  const M = s.M, M2 = s.M2, MR = s.MR;
  for (let y = GH - 1; y >= 0; y--) {
    if (MR[y] === 0) continue;
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const m = M[i];
      if (m === 0) continue;
      const dn = m >> 6;
      M[i] = m - dn;
      if (y < GH - 1 && dn > 0) {
        M[i + GW] += dn;
        MR[y + 1] |= 1 << x;
      }
    }
  }
  const aw = iabs(s.wx);
  if (aw > 0) {
    const dir = s.wx > 0 ? 1 : -1;
    if (dir > 0) {
      for (let y = 0; y < GH; y++) {
        if (MR[y] === 0) continue;
        for (let x = GW - 1; x >= 0; x--) {
          const i = y * GW + x, mv = (M[i] * aw) >> 8;
          if (mv === 0) continue;
          M[i] -= mv;
          if (x < GW - 1) {
            M[i + 1] += mv;
            MR[y] |= 1 << (x + 1);
          }
        }
      }
    } else {
      for (let y = 0; y < GH; y++) {
        if (MR[y] === 0) continue;
        for (let x = 0; x < GW; x++) {
          const i = y * GW + x, mv = (M[i] * aw) >> 8;
          if (mv === 0) continue;
          M[i] -= mv;
          if (x > 0) {
            M[i - 1] += mv;
            MR[y] |= 1 << (x - 1);
          }
        }
      }
    }
  }
  if ((s.tk & 7) === 0) {
    for (let y = 0; y < GH; y++)
      for (let x = 0; x < GW; x++) {
        const i = y * GW + x;
        const l = x > 0 ? M[i - 1] : M[i], r = x < GW - 1 ? M[i + 1] : M[i];
        const u = y > 0 ? M[i - GW] : M[i], d = y < GH - 1 ? M[i + GW] : M[i];
        M2[i] = (M[i] * 12 + l + r + u + d) >> 4;
      }
    for (let y = 0; y < GH; y++) {
      let any = 0;
      for (let x = 0; x < GW; x++) {
        const i = y * GW + x;
        M[i] = M2[i];
        if (M2[i] > 0) any |= 1 << x;
      }
      MR[y] = any;
    }
  }
  // a trace too faint to show is let go, and each row keeps a bit for each cell that still
  // holds any, so a frame passes over the clear air
  for (let y = 0; y < GH; y++) {
    if (MR[y] === 0) continue;
    let any = 0;
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const m = M[i];
      if (m === 0) continue;
      let k = m - (m >> 7) - (m >> 9) - 1;
      if (k < 6) k = 0;
      M[i] = k;
      if (k > 0) any |= 1 << x;
    }
    MR[y] = any;
  }
  // flakes
  const nf = 40 + ((fall * 380) >> 9);
  for (let i = 0; i < NF; i++) {
    if (i >= nf) {
      s.FY[i] = -512;
      continue;
    }
    if (s.FY[i] < -256) {
      const y = rndi(s, H << 8);
      newFlake(s, i, y);
    } else if (s.FY[i] >= H << 8) newFlake(s, i, -256);
    s.FP[i] = (s.FP[i] + 37 + (i & 15)) & 4095;
    s.FX[i] += s.wx + ((sn(s.FP[i]) * (s.FZ[i] ? 9 : 5)) >> 14);
    s.FY[i] += s.FV[i];
    if (s.FX[i] < 0) s.FX[i] += W << 8;
    if (s.FX[i] >= W << 8) s.FX[i] -= W << 8;
  }
  s.tk++;
}

function newFlake(s, i, y) {
  s.FX[i] = rndi(s, W << 8);
  s.FY[i] = y;
  s.FZ[i] = rndi(s, 3) === 0 ? 1 : 0;
  s.FV[i] = s.FZ[i] ? 52 + rndi(s, 30) : 24 + rndi(s, 18);
  s.FP[i] = rndi(s, 4096);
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
  const nt = 1 + ((s.k2 + 128) >> 8);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.nt = nt;
    layout(s);
    for (let i = 0; i < NF; i++) {
      const y = rndi(s, H << 8);
      newFlake(s, i, y);
    }
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (nt !== s.nt) {
    s.nt = nt;
    layout(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

function put(F, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  F[o] = r;
  F[o + 1] = g;
  F[o + 2] = b;
}
function mix(F, x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  F[o] += ((r - F[o]) * a) >> 8;
  F[o + 1] += ((g - F[o + 1]) * a) >> 8;
  F[o + 2] += ((b - F[o + 2]) * a) >> 8;
}
function add(F, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  const R = F[o] + r, G = F[o + 1] + g, B = F[o + 2] + b;
  F[o] = R > 255 ? 255 : R;
  F[o + 1] = G > 255 ? 255 : G;
  F[o + 2] = B > 255 ? 255 : B;
}

export function draw(display, params) {
  const s = params.st;
  const F = s.F;
  let ov = tdiv(s.fall * 256, 420); // how overcast
  if (ov > 256) ov = 256;
  const moon = s.moon;
  // the sky, and the snowfield below the horizon
  const SR = s.SR, SG = s.SG, SB = s.SB;
  for (let y = 0; y < H; y++) {
    let r, g, b;
    if (y < HZ) {
      const f = tdiv(y * 256, HZ);
      r = 6 + ((34 * f) >> 8);
      g = 10 + ((44 * f) >> 8);
      b = 32 + ((58 * f) >> 8);
      r += ((52 - r) * ov) >> 8;
      g += ((58 - g) * ov) >> 8;
      b += ((76 - b) * ov) >> 8;
    } else {
      const f = tdiv((y - HZ) * 256, H - HZ);
      r = 70 + ((84 * f) >> 8);
      g = 78 + ((90 * f) >> 8);
      b = 104 + ((96 * f) >> 8);
      r = (r * moon) >> 8;
      g = (g * moon) >> 8;
      b = (b * (moon + 16)) >> 8;
    }
    SR[y] = r;
    SG[y] = g;
    SB[y] = b > 255 ? 255 : b;
  }
  for (let y = 0; y < H; y++) {
    const r = SR[y], g = SG[y], b = SB[y];
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      F[o] = r;
      F[o + 1] = g;
      F[o + 2] = b;
    }
  }
  // a far line of forest on the horizon
  for (let x = 0; x < W; x++) {
    const h = s.RID[x];
    for (let y = HZ - h; y < HZ + 1; y++) mix(F, x, y, 24, 34, 52, 150);
  }
  const lit = (moon * 236) >> 8;
  for (let t = 0; t < s.nt; t++) {
    const hz = HAZE[s.TD[t]] + ((ov * s.TD[t]) >> 3);
    const cx = s.TX[t], top = s.TB[t] - s.TH[t], base = s.TB[t];
    const sc = s.TS[t];
    // the dark core of the crown and the trunk
    const wq = at3([118, 256, 330], s.k4);
    for (let y = top + 2; y < base; y++) {
      const f = tdiv((y - top) * 256, s.TH[t]);
      const hw = (((((384 + 29 * f) * sc) >> 8) * wq >> 8) * 77) >> 16;
      const yr = SR[y], yg = SG[y], yb = SB[y];
      const r = 14 + (((yr - 14) * hz) >> 8), g = 34 + (((yg - 34) * hz) >> 8), b = 28 + (((yb - 28) * hz) >> 8);
      for (let x = cx - hw; x <= cx + hw; x++) put(F, x, y, r, g, b);
    }
    for (let y = top; y < base + 1; y++) {
      const r = 40 + (((SR[y] - 40) * hz) >> 8), g = 30 + (((SG[y] - 30) * hz) >> 8), b = 28 + (((SB[y] - 28) * hz) >> 8);
      put(F, cx, y, r, g, b);
    }
    const nbw = s.TD[t] === 0 ? 3 : s.TD[t] === 1 ? 2 : 1;
    for (let b = s.T0[t]; b < s.T1[t]; b++) {
      const side = s.BS[b], lx = s.BX[b], tp = s.BP[b];
      for (let h = 0; h <= lx; h++) {
        const x = cx + side * h;
        if (x < 0 || x >= W) break;
        const yq = topAt(s, b, h);
        const yt = yq >> 8;
        // needles: a band thinning to the tip, with a ragged fringe hanging under it
        const nb = 1 + tdiv(nbw * (lx - h), lx);
        const fr = (ihash(s.BR[b] + h) >>> 30) >> 1;
        for (let j = 0; j < nb + fr; j++) {
          const y = yt + j;
          if (y < 0 || y >= H) continue;
          let r = 20, g = 50, bb = 36;
          if (j === 0) {
            r = 34;
            g = 70;
            bb = 54;
          } else if (j >= nb) {
            r = 12;
            g = 32;
            bb = 26;
          }
          if (hz > 0) {
            r += ((SR[y] - r) * hz) >> 8;
            g += ((SG[y] - g) * hz) >> 8;
            bb += ((SB[y] - bb) * hz) >> 8;
          }
          put(F, x, y, r, g, bb);
        }
        // snow on top
        const th = (tp * P[tdiv(h * 256, lx)]) >> 8;
        if (th < 40) continue;
        const ys = yq - th;
        const y0 = ys >> 8;
        const n = yt - y0;
        for (let j = 0; j < n; j++) {
          const y = y0 + j;
          if (y < 0 || y >= H) continue;
          // lit on top, blue in its own shade lower down; the side the moon is on brighter
          const sh = tdiv(j * 256, n + 1);
          const lb = lit + 14 > 255 ? 255 : lit + 14;
          let r = lit - ((((lit * 116) >> 8) * sh) >> 8);
          let g = lit + 4 - (((((lit + 4) * 104) >> 8) * sh) >> 8);
          let bb = lb - ((((lb * 64) >> 8) * sh) >> 8);
          if (side > 0) {
            r = (r * 222) >> 8;
            g = (g * 222) >> 8;
            bb = (bb * 222) >> 8;
          }
          if (hz > 0) {
            r += ((SR[y] - r) * hz) >> 8;
            g += ((SG[y] - g) * hz) >> 8;
            bb += ((SB[y] - bb) * hz) >> 8;
          }
          if (j === 0) mix(F, x, y, r, g, bb, 256 - (ys & 255));
          else put(F, x, y, r, g, bb);
        }
      }
    }
    // the near tree stands in the snow it has dropped
    if (s.TD[t] === 0) {
      for (let x = 0; x < W; x++) {
        const g = s.G[x];
        const hgt = 1 + (g >> 8);
        for (let j = 0; j < hgt + 1; j++) {
          const y = base + 1 - hgt + j;
          if (y < HZ || y >= H) continue;
          const v = j === 0 ? (lit * 200) >> 8 : (lit * 168) >> 8;
          put(F, x, y, (v * 214) >> 8, (v * 226) >> 8, v > 230 ? 255 : v + 25);
        }
      }
    }
  }
  // the powder in the air, lit by the moon
  const M = s.M;
  const mr = (moon * 226) >> 8, mg = (moon * 232) >> 8, mb = (moon * 250) >> 8;
  for (let y = 0; y < H; y++) {
    const gy = y >> 1, gy2 = (y & 1) ? (gy < GH - 1 ? gy + 1 : gy) : gy > 0 ? gy - 1 : gy;
    const mk = s.MR[gy] | s.MR[gy2];
    if (mk === 0) continue;
    const near = mk | (mk << 1) | (mk >>> 1);
    for (let x = 0; x < W; x++) {
      if (((near >>> (x >> 1)) & 1) === 0) continue;
      const gx = x >> 1, gx2 = (x & 1) ? (gx < GW - 1 ? gx + 1 : gx) : gx > 0 ? gx - 1 : gx;
      const v = M[gy * GW + gx] * 9 + M[gy * GW + gx2] * 3 + M[gy2 * GW + gx] * 3 + M[gy2 * GW + gx2];
      // thin powder does not show; where it is thick it is white
      let a = (v >> 8) - 20;
      if (a <= 0) continue;
      a *= 2;
      if (a > 230) a = 230;
      mix(F, x, y, mr, mg, mb, a);
    }
  }
  // the clumps, brighter than the snow still lying
  const cl = lit + 56 > 255 ? 255 : lit + 56;
  const cb = cl + 10 > 255 ? 255 : cl + 10;
  for (let c = 0; c < NC; c++) {
    if (!s.CS[c]) continue;
    const x = s.CX[c] >> 8, y = s.CY[c] >> 8, m = s.CM[c];
    const r = m < 400 ? 0 : m < 1600 ? 1 : 2;
    for (let j = -r; j <= r + 1; j++)
      for (let i = -r; i <= r + 1; i++) {
        const di = i * 2 - 1, dj = j * 2 - 1, d = di * di + dj * dj;
        const R = (2 * r + 1) * (2 * r + 1);
        if (d > R + 1) continue;
        const sh = i + j > r ? 196 : 256;
        put(F, x + i, y + j, (cl * sh) >> 8, (cl * sh) >> 8, (cb * sh) >> 8);
      }
  }
  // the sparks, white while they are fresh and fading out
  for (let i = 0; i < NS; i++) {
    const l = s.SL[i];
    if (l <= 0) continue;
    const w = l * 12 > 255 ? 255 : l * 12;
    add(F, s.SX[i] >> 8, s.SY[i] >> 8, w, w, w);
  }
  // the flakes, each spread over the four LEDs it straddles
  for (let i = 0; i < NF; i++) {
    const fy = s.FY[i];
    if (fy < 0) continue;
    const x = s.FX[i] >> 8, y = fy >> 8, fx = (s.FX[i] >> 4) & 15, fz = (fy >> 4) & 15;
    const br = s.FZ[i] ? 170 : 84;
    const w00 = ((16 - fx) * (16 - fz) * br) >> 8, w10 = (fx * (16 - fz) * br) >> 8;
    const w01 = ((16 - fx) * fz * br) >> 8, w11 = (fx * fz * br) >> 8;
    const x1 = x + 1 >= W ? 0 : x + 1;
    add(F, x, y, (w00 * 220) >> 8, (w00 * 228) >> 8, w00);
    add(F, x1, y, (w10 * 220) >> 8, (w10 * 228) >> 8, w10);
    add(F, x, y + 1, (w01 * 220) >> 8, (w01 * 228) >> 8, w01);
    add(F, x1, y + 1, (w11 * 220) >> 8, (w11 * 228) >> 8, w11);
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
