// ===== Patternflow pattern =====
// Title:   Glitter Jar
// Family:  glitterjar
// Idea:    A tall jar of syrup holds glitter of several sizes; every so often it is shaken, swirled or turned over, and then each size sinks at its own speed, so the cloud clears from the top in layers and the floor fills with bands sorted by size.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 632
// Round:   632
// ===============================
// @matrix 64x128
// @knobs Syrup=-1..1, Grades=0..4, Shake=-1..1, Tilt=-1..1
//
// Knob 1: Syrup. How thick the liquid is.
// Knob 2: Grades. How many sizes of glitter are in the jar.
// Knob 3: Shake. How the jar is disturbed: swirled, shaken or turned over.
// Knob 4: Tilt. How far the jar leans.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 150; // ticks run before the panel opens
const BM = 64; // bed cells a column can hold
const GW = 32, GH = 64, NG = GW * GH; // the powder grid, two LEDs a cell
const CM = 2048; // powder in one bed cell
const PCELLS = 256; // bed cells of powder in the jar
const NP = 1600; // flake slots
// kinds: 0 gold flakes, 1 copper sequins, 2 pearl powder, 3 fine silver, 4 gold leaf;
// Grades keeps the first so many
const KN = [560, 96, 0, 840, 30]; // flakes of each kind
// sinking speed in the middle syrup, sixteenths of an LED a second
const VT = [96, 150, 14, 38, 26];
const KC = [
  [240, 168, 56],
  [222, 96, 64],
  [214, 152, 172],
  [190, 206, 228],
  [255, 216, 128],
];

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];
const cs = (a) => SIN[(a + 1024) & 4095];

// how much a face turned a (of 256) from the lamp catches it
const GT = new Int32Array(256);
for (let a = 0; a < 256; a++) {
  const d = a < 128 ? a : 256 - a;
  GT[a] = d >= 12 ? 0 : 255 - tdiv(d * d * 255, 144);
}
// how deep the jar is at each column, Q12: the half chord of a circle 64 across
const ZM = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const dx = 2 * x - 63;
  let r = 0;
  while ((r + 1) * (r + 1) * 4 + dx * dx <= 64 * 64) r++;
  ZM[x] = r << 12;
}
// the liquid, lit from the upper left
const BG = new Uint8Array(N * 3);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const l = 256 - ((x * 70) >> 6) - ((y * 70) >> 7);
    BG[o] = (12 * l) >> 8;
    BG[o + 1] = (52 * l) >> 8;
    BG[o + 2] = (58 * l) >> 8;
  }

function newState() {
  return {
    PX: new Int32Array(NP),
    PY: new Int32Array(NP),
    PZ: new Int32Array(NP),
    VX: new Int32Array(NP),
    VY: new Int32Array(NP),
    VZ: new Int32Array(NP),
    PA: new Uint8Array(NP),
    PR: new Int32Array(NP),
    PK: new Uint8Array(NP),
    PS: new Uint8Array(NP),
    ST: new Uint8Array(W * BM),
    HT: new Int32Array(W),
    PAC: new Int32Array(W),
    G: new Int32Array(NG),
    G2: new Int32Array(NG),
    FY: new Int32Array(GW),
    CL: new Int32Array(5 * 9),
    DN: new Int32Array(8 * 16),
    F: new Uint8Array(N * 3),
    rs: 1,
    tk: 0,
    acc: 0,
    E: 0,
    S: 0,
    last: 0,
    calm: 0,
    cur: 0,
    lift: 0,
    FX: 0,
    nfree: 0,
    nk: 3,
    init: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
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

function spawn(s, k, x, y, z, vx, vy, vz) {
  for (let n = 0; n < NP; n++) {
    const i = s.cur;
    s.cur = s.cur + 1 >= NP ? 0 : s.cur + 1;
    if (s.PS[i]) continue;
    s.PS[i] = 1;
    s.PK[i] = k;
    s.PX[i] = x;
    s.PY[i] = y;
    s.PZ[i] = z;
    s.VX[i] = vx;
    s.VY[i] = vy;
    s.VZ[i] = vz;
    s.PA[i] = rndi(s, 256);
    const r = 3 + rndi(s, 6);
    s.PR[i] = rndi(s, 2) ? r : -r;
    s.nfree++;
    return;
  }
}

// a random depth inside the jar at column x
function depth(s, x) {
  const zm = ZM[x];
  return zm ? (rndi(s, 8192) * (zm >> 11)) - zm : 0;
}

// the jar as it is bought: everything lies on the floor, the heaviest lowest
function fill(s) {
  s.PS.fill(0);
  s.ST.fill(0);
  s.HT.fill(0);
  s.PAC.fill(0);
  s.G.fill(0);
  s.nfree = 0;
  const order = [1, 0, 4, 3, 2];
  for (let o = 0; o < 5; o++) {
    const k = order[o];
    if (k >= s.nk) continue;
    const n = k === 2 ? PCELLS : KN[k];
    for (let j = 0; j < n; j++) {
      // spread evenly across the floor with a little scatter
      let x = tdiv(j * W, n) + rndi(s, 3) - 1;
      x = x < 0 ? 0 : x > W - 1 ? W - 1 : x;
      if (s.HT[x] < BM) s.ST[x * BM + s.HT[x]++] = (k + 1) | (rndi(s, 32) << 3);
    }
  }
}

// cells above level lo in column x go back into the liquid: how is the event's
function liftColumn(s, x, lo, how) {
  for (let l = s.HT[x] - 1; l >= lo; l--) {
    const c = s.ST[x * BM + l], k = (c & 7) - 1;
    s.ST[x * BM + l] = 0;
    if (how === 0) {
      // shaken: anywhere in the jar
      const y = rndi(s, (H - 2) << 4) << 8;
      if (k === 2) {
        s.G[(y >> 13) * GW + (x >> 1)] += CM;
        continue;
      }
      const vx = rndi(s, 3000) - 1500;
      const vy = rndi(s, 3000) - 1500;
      const vz = rndi(s, 3000) - 1500;
      spawn(s, k, (x << 12) + rndi(s, 4096), y, depth(s, x), vx, vy, vz);
    } else {
      // swirled: up into a turning cone over the middle of the floor
      const hy = H - 4 - rndi(s, 20 + tdiv((H - 40) * (l - lo + 1), s.HT[x] - lo + 1));
      const r = (rndi(s, 4096) * (6 + tdiv((H - hy) * 20, H))) >> 12;
      const a = rndi(s, 4096);
      const nx = 32 + ((r * cs(a)) >> 14);
      const xx = nx < 0 ? 0 : nx > W - 1 ? W - 1 : nx;
      if (k === 2) {
        s.lift += CM;
        continue;
      }
      spawn(s, k, (xx << 12) + rndi(s, 4096), hy << 12, (r * sn(a)) >> 2, 0, -rndi(s, 600), 0);
    }
  }
  if (s.PAC[x] > 0) {
    if (how === 0) {
      const gy = (H - 1 - lo) >> 1;
      s.G[(gy < 0 ? 0 : gy) * GW + (x >> 1)] += s.PAC[x];
    } else s.lift += s.PAC[x];
    s.PAC[x] = 0;
  }
  if (s.HT[x] > lo) s.HT[x] = lo;
}

function shake(s) {
  for (let x = 0; x < W; x++) liftColumn(s, x, 0, 0);
  // the powder: spread through the jar in soft clouds
  let m = 0;
  for (let c = 0; c < NG; c++) m += s.G[c];
  const CL = s.CL;
  for (let j = 0; j < 45; j++) CL[j] = 160 + rndi(s, 192);
  let wsum = 0;
  for (let c = 0; c < GW; c++) wsum += ZM[2 * c] >> 12;
  for (let gy = 0; gy < GH; gy++)
    for (let c = 0; c < GW; c++) {
      const bx = c >> 3, by = gy >> 3, fx = c & 7, fy = gy & 7;
      const n =
        (CL[by * 5 + bx] * (8 - fx) * (8 - fy) + CL[by * 5 + bx + 1] * fx * (8 - fy) + CL[(by + 1) * 5 + bx] * (8 - fx) * fy + CL[(by + 1) * 5 + bx + 1] * fx * fy) >> 6;
      const w = ZM[2 * c] >> 12;
      s.G[gy * GW + c] = tdiv(tdiv(tdiv(m, GH) * w, wsum) * n, 256);
    }
  for (let c = 0; c < GW; c++) s.FY[c] = rndi(s, 4096);
  s.E = 255;
  s.S = 0;
}

function swirl(s) {
  s.lift = 0;
  for (let x = 0; x < W; x++) {
    const d = x < 32 ? 31 - x : x - 32;
    const keep = tdiv(s.HT[x] * (8 + d), 60);
    liftColumn(s, x, keep, 1);
  }
  // the powder rises in a soft cone over the middle
  let ws = 0;
  for (let gy = GH / 4; gy < GH; gy++) {
    const r = 3 + ((GH - gy) >> 2);
    for (let c = 0; c < GW; c++) {
      const d = c < 16 ? 15 - c : c - 16;
      if (d < r) ws += tdiv((r - d) * 16, r);
    }
  }
  for (let gy = GH / 4; gy < GH; gy++) {
    const r = 3 + ((GH - gy) >> 2);
    for (let c = 0; c < GW; c++) {
      const d = c < 16 ? 15 - c : c - 16;
      if (d < r) s.G[gy * GW + c] += tdiv(s.lift * tdiv((r - d) * 16, r), ws);
    }
  }
  s.E = 60;
  s.S = 255;
}

function flip(s) {
  for (let i = 0; i < NP; i++) {
    if (s.PS[i] !== 1) continue;
    s.PY[i] = (H << 12) - 1 - s.PY[i];
    s.VY[i] = -s.VY[i];
  }
  const G = s.G, G2 = s.G2;
  for (let gy = 0; gy < GH; gy++) for (let c = 0; c < GW; c++) G2[(GH - 1 - gy) * GW + c] = G[gy * GW + c];
  G.set(G2);
  // the floor is now the roof, the heaviest at the very top
  for (let x = 0; x < W; x++) {
    for (let l = s.HT[x] - 1; l >= 0; l--) {
      const c = s.ST[x * BM + l], k = (c & 7) - 1;
      s.ST[x * BM + l] = 0;
      if (k === 2) {
        G[(l >> 1) * GW + (x >> 1)] += CM;
        continue;
      }
      spawn(s, k, (x << 12) + rndi(s, 4096), (l << 12) + rndi(s, 4096), depth(s, x), 0, 0, 0);
    }
    if (s.PAC[x] > 0) {
      G[(s.HT[x] >> 1) * GW + (x >> 1)] += s.PAC[x];
      s.PAC[x] = 0;
    }
    s.HT[x] = 0;
  }
  s.E = 30;
  s.S = 0;
}

function event(s) {
  if (s.k3 < -85) swirl(s);
  else if (s.k3 > 85) flip(s);
  else shake(s);
  s.last = s.tk;
  s.calm = 0;
}

function tick(s) {
  const th = (s.k4 * 400) >> 8; // the lean, up to about 35 degrees, of 4096 to the turn
  const gx = sn(th), gy = cs(th);
  const mul = at3([800, 256, 80], s.k1);
  const rsh = s.k1 < -85 ? 5 : s.k1 > 85 ? 2 : 3;
  // where the flakes crowd, they sink together faster
  const DN = s.DN;
  DN.fill(0);
  for (let i = 0; i < NP; i++) {
    if (s.PS[i] !== 1) continue;
    const cy = s.PY[i] >> 15;
    DN[(cy > 15 ? 15 : cy) * 8 + (s.PX[i] >> 15)]++;
  }
  const E = s.E, S = s.S;
  const wa = (S * 24) >> 8; // the swirl's turn this tick, of 4096
  const ca = cs(wa), sa = sn(wa);
  for (let i = 0; i < NP; i++) {
    if (s.PS[i] !== 1) continue;
    const k = s.PK[i];
    let x = s.PX[i], y = s.PY[i], z = s.PZ[i];
    const cy = y >> 15;
    const dn = DN[(cy > 15 ? 15 : cy) * 8 + (x >> 15)];
    const vt = (((VT[k] * mul) >> 8) * 17 >> 2) + dn * 8;
    let tvx = (vt * gx) >> 14, tvy = (vt * gy) >> 14;
    if (k === 1 || k === 4) {
      // a flat flake rocks from side to side as it falls
      const fl = (((k === 4 ? 900 : 380) * mul) >> 8) * sn(s.PA[i] << 4) >> 14;
      tvx += (fl * gy) >> 14;
      tvy -= (fl * gx) >> 14;
    }
    let vx = s.VX[i], vy = s.VY[i], vz = s.VZ[i];
    if (E > 0) {
      const a = rndi(s, 4096) - 2048;
      vx += (a * E) >> 10;
      const b = rndi(s, 4096) - 2048;
      vy += (b * E) >> 10;
      const c = rndi(s, 4096) - 2048;
      vz += (c * E) >> 10;
    }
    vx += (tvx - vx) >> rsh;
    vy += (tvy - vy) >> rsh;
    vz -= vz >> rsh;
    x += vx;
    y += vy;
    z += vz;
    if (x < 0) {
      x = 0;
      if (vx < 0) vx = -vx >> 1;
    } else if (x >= W << 12) {
      x = (W << 12) - 1;
      if (vx > 0) vx = -vx >> 1;
    }
    let zm = ZM[x >> 12];
    if (z > zm) z = zm;
    else if (z < -zm) z = -zm;
    if (S > 0) {
      const dx = x - (32 << 12);
      let nx = ((dx * ca) >> 14) - ((z * sa) >> 14);
      let nz = ((dx * sa) >> 14) + ((z * ca) >> 14);
      if (y > (H - 24) << 12) {
        // the tea leaves: along the floor the turning water runs inwards
        nx -= nx >> 6;
        nz -= nz >> 6;
      }
      x = nx + (32 << 12);
      x = x < 0 ? 0 : x >= W << 12 ? (W << 12) - 1 : x;
      zm = ZM[x >> 12];
      z = nz > zm ? zm : nz < -zm ? -zm : nz;
    }
    const col = x >> 12;
    if (y < 0) {
      y = 0;
      if (vy < 0) vy = -vy >> 1;
    }
    s.VX[i] = vx;
    s.VY[i] = vy;
    s.VZ[i] = vz;
    s.PA[i] = (s.PA[i] + ((s.PR[i] * mul) >> 8) + ((iabs(vx) + iabs(vy)) >> 9)) & 255;
    if (y >= (H - s.HT[col]) << 12) {
      if (s.HT[col] < BM) s.ST[col * BM + s.HT[col]++] = (k + 1) | ((s.PA[i] >> 3) << 3);
      s.PS[i] = 0;
      s.nfree--;
      continue;
    }
    s.PX[i] = x;
    s.PY[i] = y;
    s.PZ[i] = z;
  }
  // the powder: each grid column sinks as one, a heavier column faster
  const vp = ((VT[2] * mul) >> 8) * 17 >> 3; // Q12 of a grid cell a tick
  const G = s.G;
  let mt = 0;
  for (let c = 0; c < NG; c++) mt += G[c];
  const ma = (mt >> 5) + 1;
  for (let c = 0; c < GW; c++) {
    let m = 0;
    for (let gy = 0; gy < GH; gy++) m += G[gy * GW + c];
    let v = ((vp * gy) >> 14) + tdiv(vp * m, ma * 2);
    s.FY[c] += v;
    while (s.FY[c] >= 4096) {
      s.FY[c] -= 4096;
      const b = G[(GH - 1) * GW + c];
      s.PAC[2 * c] += b >> 1;
      s.PAC[2 * c + 1] += b - (b >> 1);
      for (let gy = GH - 1; gy > 0; gy--) G[gy * GW + c] = G[(gy - 1) * GW + c];
      G[c] = 0;
    }
    // what reaches the bed settles on it
    for (let j = 0; j < 2; j++) {
      const x = 2 * c + j;
      for (let gy = (H - s.HT[x]) >> 1; gy < GH; gy++) {
        const g = G[gy * GW + c];
        if (g > 0) {
          const d = g >> 2;
          s.PAC[x] += d;
          G[gy * GW + c] = g - d;
        }
      }
    }
  }
  // and drifts towards the low wall when the jar leans
  s.FX += (vp * gx) >> 14;
  while (s.FX >= 4096) {
    s.FX -= 4096;
    for (let gy = 0; gy < GH; gy++) {
      const r = gy * GW;
      s.PAC[W - 1] += G[r + GW - 1];
      for (let c = GW - 1; c > 0; c--) G[r + c] = G[r + c - 1];
      G[r] = 0;
    }
  }
  while (s.FX <= -4096) {
    s.FX += 4096;
    for (let gy = 0; gy < GH; gy++) {
      const r = gy * GW;
      s.PAC[0] += G[r];
      for (let c = 0; c < GW - 1; c++) G[r + c] = G[r + c + 1];
      G[r + GW - 1] = 0;
    }
  }
  for (let x = 0; x < W; x++) {
    while (s.PAC[x] >= CM && s.HT[x] < BM) {
      s.PAC[x] -= CM;
      s.ST[x * BM + s.HT[x]++] = 3 | (rndi(s, 32) << 3);
    }
  }
  // the bed slumps to the slope the lean asks for
  const sl = tdiv(gx * 256, gy);
  const dir = s.tk & 1;
  for (let j = 0; j < W - 1; j++) {
    const x = dir ? j : W - 2 - j;
    const d = ((s.HT[x + 1] - s.HT[x]) << 8) - sl;
    if (d > 512 && s.HT[x] < BM) {
      s.HT[x + 1]--;
      s.ST[x * BM + s.HT[x]++] = s.ST[(x + 1) * BM + s.HT[x + 1]];
      s.ST[(x + 1) * BM + s.HT[x + 1]] = 0;
    } else if (d < -512 && s.HT[x + 1] < BM) {
      s.HT[x]--;
      s.ST[(x + 1) * BM + s.HT[x + 1]++] = s.ST[x * BM + s.HT[x]];
      s.ST[x * BM + s.HT[x]] = 0;
    }
  }
  if (s.E > 0) s.E -= 1 + (s.E >> 5);
  if (S > 0 && (s.tk & 1)) s.S--;
  // the next disturbance: once the flakes are down and the jar has stood a while
  const since = s.tk - s.last;
  if (s.nfree * 40 < NP) s.calm++;
  const rest = at3([240, 480, 900], s.k1);
  const most = at3([1800, 4800, 9600], s.k1);
  if (s.calm > rest || since > most) event(s);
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
  const nk = 1 + ((s.k2 + 128) >> 8);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.nk = nk;
    fill(s);
    event(s);
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (nk !== s.nk) {
    s.nk = nk;
    fill(s);
    event(s);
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

export function draw(display, params) {
  const s = params.st;
  const F = s.F;
  F.set(BG);
  const t = s.tk;
  const la = ((sn(t * 3) * 20) >> 14) + ((sn(t * 7 + 900) * 9) >> 14) + 40;
  // the powder, a soft pearl haze
  const G = s.G, P = KC[2];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // between the two grid columns either side of this LED, each at its own depth
      const xq = 2 * x - 1, c0 = xq >> 2, fx = xq & 3;
      let v = 0;
      for (let j = 0; j < 2; j++) {
        let c = c0 + j;
        c = c < 0 ? 0 : c > GW - 1 ? GW - 1 : c;
        const wx = j ? fx : 4 - fx;
        const gq = (y << 7) - (s.FY[c] >> 4) - 128; // Q8 grid row
        const g0 = gq >> 8, f = gq & 255;
        let u = 0;
        if (g0 >= 0 && g0 < GH) u += (G[g0 * GW + c] * (256 - f)) >> 8;
        if (g0 + 1 >= 0 && g0 + 1 < GH) u += (G[(g0 + 1) * GW + c] * f) >> 8;
        v += u * wx;
      }
      v >>= 2;
      if (v <= 0) continue;
      const a = tdiv(v * 512, v + 512); // up to 512, the even spread is 256 and reads 171
      add(F, x, y, (P[0] * a) >> 10, (P[1] * a) >> 10, (P[2] * a) >> 10);
    }
  }
  // the bed, seen through the glass
  for (let x = 0; x < W; x++) {
    const h = s.HT[x];
    for (let l = 0; l < h; l++) {
      const c = s.ST[x * BM + l], k = (c & 7) - 1;
      const kc = KC[k];
      const g = GT[((c & 0xf8) - la) & 255];
      const d = (k === 2 ? 120 : 96) + ((g * 120) >> 8);
      const o = ((H - 1 - l) * W + x) * 3;
      const r = ((kc[0] * d) >> 8) + (g >> 3), gg = ((kc[1] * d) >> 8) + (g >> 3), b = ((kc[2] * d) >> 8) + (g >> 3);
      F[o] = r > 255 ? 255 : r;
      F[o + 1] = gg > 255 ? 255 : gg;
      F[o + 2] = b > 255 ? 255 : b;
    }
  }
  // the flakes
  for (let i = 0; i < NP; i++) {
    if (s.PS[i] !== 1) continue;
    const k = s.PK[i], kc = KC[k];
    const df = 128 + ((((s.PZ[i] >> 12) + 32) * 128) >> 6);
    const g = GT[(s.PA[i] - la) & 255];
    const d = ((70 + ((g * 186) >> 8)) * df) >> 8;
    const wh = (g * df) >> 9;
    const r = ((kc[0] * d) >> 8) + wh, gg = ((kc[1] * d) >> 8) + wh, b = ((kc[2] * d) >> 8) + wh;
    const x = s.PX[i], y = s.PY[i];
    const ix = x >> 12, iy = y >> 12, fx = (x >> 8) & 15, fy = (y >> 8) & 15;
    if (k === 1 || k === 4) {
      // a disc that narrows to a line as it turns edge on
      const cc = iabs(cs(s.PA[i] << 4)) >> 6;
      for (let j = -1; j <= 1; j++)
        for (let q = -1; q <= 1; q++) {
          let w = j === 0 ? 256 : cc;
          if (q !== 0) w = (w * 150) >> 8;
          if (j !== 0 && q !== 0) w >>= 1;
          add(F, ix + q, iy + j, (r * w) >> 8, (gg * w) >> 8, (b * w) >> 8);
        }
      continue;
    }
    if (k === 0) {
      // two LEDs across, spread over the three it straddles
      const ax = [16 - fx, 16, fx], ay = [16 - fy, 16, fy];
      for (let j = 0; j < 3; j++)
        for (let q = 0; q < 3; q++) {
          const w = ax[q] * ay[j];
          if (w) add(F, ix + q, iy + j, (r * w) >> 8, (gg * w) >> 8, (b * w) >> 8);
        }
      continue;
    }
    const w00 = (16 - fx) * (16 - fy), w10 = fx * (16 - fy), w01 = (16 - fx) * fy, w11 = fx * fy;
    add(F, ix, iy, (r * w00) >> 8, (gg * w00) >> 8, (b * w00) >> 8);
    add(F, ix + 1, iy, (r * w10) >> 8, (gg * w10) >> 8, (b * w10) >> 8);
    add(F, ix, iy + 1, (r * w01) >> 8, (gg * w01) >> 8, (b * w01) >> 8);
    add(F, ix + 1, iy + 1, (r * w11) >> 8, (gg * w11) >> 8, (b * w11) >> 8);
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
