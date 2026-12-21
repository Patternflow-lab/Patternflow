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
// Knob 1: Syrup. How thick the liquid is. At -1 it is water: the glitter drops in a few seconds
// and the jar is disturbed again about four seconds after nearly all of it lands. In the middle
// it is syrup: the gold is down in about twenty seconds and the silver in about a minute, and the
// next disturbance comes within eighty seconds. At 1 it is thick enough that the fine silver and
// the powder hang for minutes, and the jar is disturbed again after 160 seconds whether or not
// the haze has cleared.
// Knob 2: Grades. How many sizes of glitter are in the jar. Gold alone at 0; fine silver joins at
// 1 and pearl powder at 2; copper sequins at 3 and gold leaf at 4. Each turn to a new count fills
// the jar again and disturbs it at once.
// Knob 3: Shake. How the jar is disturbed. At -1 it is swirled, and the glitter spins down into a
// cone with a heap in the middle of the floor. In the middle it is mostly shaken, the cloud
// thrown up in lumps, with now and then a swirl or a turn. At 1 it is turned over, and the old
// floor falls from the roof as one layered slab with a band of pearl left under the roof.
// Knob 4: Tilt. How far the jar leans, up to about 35 degrees either way. The floor slopes to the
// low wall and the falling flakes drift towards it.
//
// The panel is the jar seen from the side, lit by a window beside it. Five rows of air stand over
// the syrup. Each size sinks at its own speed, copper first and pearl last, so after each
// disturbance the cloud clears from the top in layers and the floor builds up in bands sorted by
// size. Where flakes crowd they fall together faster. A flake that lands on the steep side of a
// heap rolls down it. The pearl powder is a field that drifts down as one body and spreads into
// its neighbours. The beam from the window wanders across the jar on beats of 97, 151 and 211
// seconds, and it catches each tumbling flake for a moment as a glint.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 150; // ticks run before the panel opens
const BM = 64; // bed cells a column can hold
const SURF = 6; // the first row of liquid: air above it, under the lid
const GW = 32, GH = 64, NG = GW * GH; // the powder grid, two LEDs a cell
const CM = 2048; // powder in one bed cell
const PCELLS = 256; // bed cells of powder in the jar
const NP = 1600; // flake slots
// kinds: 0 gold flakes, 1 copper sequins, 2 pearl powder, 3 fine silver, 4 gold leaf;
// Grades keeps so many of them, in the order of RANK: gold, silver, powder, copper, leaf
const RANK = [0, 3, 2, 1, 4];
const KN = [560, 96, 0, 520, 30]; // flakes of each kind
// sinking speed in the middle syrup, sixteenths of an LED a second
const VT = [96, 150, 21, 38, 26];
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
// the liquid's colour by how much light reaches it, up to 430: the beam and the line
// together at full sun
const TC = new Uint8Array(432 * 3);
for (let v = 0; v < 432; v++) {
  TC[v * 3] = (12 * v) >> 8;
  TC[v * 3 + 1] = (52 * v) >> 8;
  TC[v * 3 + 2] = (58 * v) >> 8;
}
// how bright a cell of powder looks, by its amount over eight: up to 512, the even
// spread is 256 and reads 171
const TN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) TN[i] = tdiv((i * 8 + 4) * 512, i * 8 + 4 + 512);
// the two grid columns either side of each LED, and how far along it sits
const XA = new Uint8Array(W), XB = new Uint8Array(W), XF = new Uint8Array(W);
for (let x = 0; x < W; x++) {
  const xq = 2 * x - 1, c0 = xq >> 2;
  XA[x] = c0 < 0 ? 0 : c0;
  XB[x] = c0 + 1 > GW - 1 ? GW - 1 : c0 + 1;
  XF[x] = xq & 3;
}
// and less of it lower down
const RY = new Int32Array(H);
for (let y = 0; y < H; y++) RY[y] = 256 - ((y * 70) >> 7);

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
    CL: new Int32Array(5 * 9),
    DN: new Int32Array(8 * 16),
    F: new Uint8Array(N * 3),
    LX: new Int32Array(W),
    LF: new Int32Array(W),
    U: new Int32Array(GW),
    PL: new Int32Array(W * 3),
    rs: 1,
    tk: 0,
    acc: 0,
    E: 0,
    S: 0,
    last: 0,
    calm: 0,
    cur: 0,
    lift: 0,
    reach: 256,
    cx: 32,
    FX: 0,
    fy: 0,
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
    // fine silver turns slowly, so a twinkle holds for a moment
    const rr = rndi(s, 6), r = k === 3 ? 1 + (rr >> 1) : 3 + rr;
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
    if (RANK[k] >= s.nk) continue;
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
      // shaken: anywhere up to the shake's reach
      const span = ((H - 2 - SURF) * s.reach) >> 8;
      const y = ((H - 2) << 12) - (rndi(s, span << 4) << 8);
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
      const nx = s.cx + ((r * cs(a)) >> 14);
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

// what the shares rounded away, or over, one grain a cell from row g0 down, so the
// powder in the jar stays the same however often it is shaken
function spread(s, g0, m) {
  const G = s.G;
  let rem = m;
  for (let c = g0 * GW; c < NG; c++) rem -= G[c];
  let c = g0 * GW;
  while (rem !== 0) {
    if (rem > 0) {
      G[c]++;
      rem--;
    } else if (G[c] > 0) {
      G[c]--;
      rem++;
    }
    c = c + 1 >= NG ? g0 * GW : c + 1;
  }
}

function shake(s) {
  // no two shakes alike: how much of the bed flies and how high
  const f = s.init ? 128 + rndi(s, 129) : 256;
  s.reach = s.init ? 144 + rndi(s, 113) : 256;
  for (let x = 0; x < W; x++) liftColumn(s, x, s.HT[x] - ((s.HT[x] * f) >> 8), 0);
  // the powder below the reach: spread through it in soft clouds
  const g0 = (H - 2 - (((H - 2 - SURF) * s.reach) >> 8)) >> 1;
  let m = 0;
  for (let c = g0 * GW; c < NG; c++) m += s.G[c];
  const CL = s.CL;
  // clouds with clear water between them, a new lay each shake
  for (let j = 0; j < 45; j++) CL[j] = 16 + rndi(s, 480);
  // each cell's share: the cloud there times how deep the jar is, then all of m handed out
  let sum = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let gy = g0; gy < GH; gy++)
      for (let c = 0; c < GW; c++) {
        const bx = c >> 3, by = gy >> 3, fx = c & 7, fy = gy & 7;
        const n =
          (CL[by * 5 + bx] * (8 - fx) * (8 - fy) + CL[by * 5 + bx + 1] * fx * (8 - fy) + CL[(by + 1) * 5 + bx] * (8 - fx) * fy + CL[(by + 1) * 5 + bx + 1] * fx * fy) >> 6;
        const nw = n * (ZM[2 * c] >> 12);
        if (pass === 0) sum += nw;
        else s.G[gy * GW + c] = tdiv((m >> 4) * nw, (sum >> 4) + 1);
      }
  spread(s, g0, m);
  s.fy = rndi(s, 4096);
  s.E = 255;
  s.S = 0;
}

function swirl(s) {
  s.lift = 0;
  let was = 0;
  for (let c = (GH / 4) * GW; c < NG; c++) was += s.G[c];
  // the whirl stands a little off the middle, somewhere new each time
  s.cx = 20 + rndi(s, 25);
  for (let x = 0; x < W; x++) {
    const d = iabs(x - s.cx);
    const keep = tdiv(s.HT[x] * (8 + d), 60);
    liftColumn(s, x, keep, 1);
  }
  // the powder rises in a soft cone over the middle
  let ws = 0;
  for (let gy = GH / 4; gy < GH; gy++) {
    const r = 3 + ((GH - gy) >> 2);
    for (let c = 0; c < GW; c++) {
      const d = iabs(2 * c + 1 - s.cx) >> 1;
      if (d < r) ws += tdiv((r - d) * 16, r);
    }
  }
  for (let gy = GH / 4; gy < GH; gy++) {
    const r = 3 + ((GH - gy) >> 2);
    for (let c = 0; c < GW; c++) {
      const d = iabs(2 * c + 1 - s.cx) >> 1;
      if (d < r) s.G[gy * GW + c] += tdiv(s.lift * tdiv((r - d) * 16, r), ws);
    }
  }
  spread(s, GH / 4, was + s.lift);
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
  // what would now hang in the air goes back under the surface
  for (let r = 0; r < SURF >> 1; r++)
    for (let c = 0; c < GW; c++) {
      G[(SURF >> 1) * GW + c] += G[r * GW + c];
      G[r * GW + c] = 0;
    }
  // the floor is now the roof, the heaviest at the very top
  let pm = 0, pl = 0, pn = 0;
  for (let x = 0; x < W; x++) {
    for (let l = s.HT[x] - 1; l >= 0; l--) {
      const c = s.ST[x * BM + l], k = (c & 7) - 1;
      s.ST[x * BM + l] = 0;
      if (k === 2) {
        pm += CM;
        pl += l;
        pn++;
        continue;
      }
      spawn(s, k, (x << 12) + rndi(s, 4096), ((l + SURF) << 12) + rndi(s, 4096), depth(s, x), 0, 0, 0);
    }
    pm += s.PAC[x];
    s.PAC[x] = 0;
    s.HT[x] = 0;
  }
  // the powder that lay on the bed hangs under the roof as one even band
  if (pm > 0) {
    const th = pn >> 7 > 2 ? pn >> 7 : 2;
    let g0 = ((pn ? tdiv(pl, pn) : 0) + SURF >> 1) - (th >> 1);
    g0 = g0 < SURF >> 1 ? SURF >> 1 : g0 > GH - th ? GH - th : g0;
    let was = 0;
    for (let c = g0 * GW; c < NG; c++) was += G[c];
    let wsum = 0;
    for (let c = 0; c < GW; c++) wsum += ZM[2 * c] >> 12;
    const per = tdiv(pm, th);
    for (let gy = g0; gy < g0 + th; gy++) for (let c = 0; c < GW; c++) G[gy * GW + c] += tdiv(per * (ZM[2 * c] >> 12), wsum);
    spread(s, g0, was + pm);
  }
  s.E = 30;
  s.S = 0;
}

// Shake picks the kind: swirled at one end, turned over at the other, mostly shaken
// in between with now and then one of the others
function event(s) {
  const u = s.k3 + 256;
  const ws = u < 320 ? 320 - u : 0, wf = u > 192 ? u - 192 : 0, wk = 256 - iabs(u - 256);
  // the first one, as the panel opens, is the plain kind at full strength
  const r = s.init ? rndi(s, ws + wk + wf) : u < 171 ? 0 : u > 341 ? ws + wk : ws;
  if (r < ws) swirl(s);
  else if (r < ws + wk) shake(s);
  else flip(s);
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
      // a quarter of the precision, so the products stay inside 32 bits
      const dx = (x - (s.cx << 12)) >> 2, dz = z >> 2;
      let nx = ((dx * ca) >> 12) - ((dz * sa) >> 12);
      let nz = ((dx * sa) >> 12) + ((dz * ca) >> 12);
      if (y > (H - 24) << 12) {
        // the tea leaves: along the floor the turning water runs inwards
        nx -= nx >> 6;
        nz -= nz >> 6;
      }
      x = nx + (s.cx << 12);
      x = x < 0 ? 0 : x >= W << 12 ? (W << 12) - 1 : x;
      zm = ZM[x >> 12];
      z = nz > zm ? zm : nz < -zm ? -zm : nz;
    }
    const col = x >> 12;
    if (y < SURF << 12) {
      y = SURF << 12;
      if (vy < 0) vy = -vy >> 1;
    }
    s.VX[i] = vx;
    s.VY[i] = vy;
    s.VZ[i] = vz;
    s.PA[i] = (s.PA[i] + ((s.PR[i] * mul) >> 8) + ((iabs(vx) + iabs(vy)) >> 9)) & 255;
    if (y >= (H - s.HT[col]) << 12) {
      // it rolls off the steep side of a heap before it settles
      let c = col;
      for (let n = 0; n < 8; n++) {
        const h = s.HT[c], hl = c > 0 ? s.HT[c - 1] : BM, hr = c < W - 1 ? s.HT[c + 1] : BM;
        if (h - hl > 2 && hl <= hr) c--;
        else if (h - hr > 2) c++;
        else break;
      }
      if (s.HT[c] < BM) s.ST[c * BM + s.HT[c]++] = (k + 1) | ((s.PA[i] >> 3) << 3);
      s.PS[i] = 0;
      s.nfree--;
      continue;
    }
    s.PX[i] = x;
    s.PY[i] = y;
    s.PZ[i] = z;
  }
  // the powder is all one size, so the whole cloud sinks as one, its front level
  const vp = ((VT[2] * mul) >> 8) * 17 >> 3; // Q12 of a grid cell a tick
  const G = s.G;
  s.fy += (vp * gy) >> 14;
  while (s.fy >= 4096) {
    s.fy -= 4096;
    for (let c = 0; c < GW; c++) {
      const b = G[(GH - 1) * GW + c];
      s.PAC[2 * c] += b >> 1;
      s.PAC[2 * c + 1] += b - (b >> 1);
    }
    G.copyWithin(GW, 0, (GH - 1) * GW);
    G.fill(0, 0, GW);
  }
  // every sixteenth tick the powder spreads a little into its neighbours, a sixteenth of the
  // difference, so a band or a cloud's edge goes soft; never up into the air
  if ((s.tk & 15) === 0) {
    for (let r = SURF >> 1; r < GH - 1; r++)
      for (let c = 0; c < GW; c++) {
        const a = r * GW + c, d = G[a] - G[a + GW];
        const f = d >= 0 ? d >> 4 : -(-d >> 4);
        G[a] -= f;
        G[a + GW] += f;
      }
    for (let r = SURF >> 1; r < GH; r++)
      for (let c = 0; c < GW - 1; c++) {
        const a = r * GW + c, d = G[a] - G[a + 1];
        const f = d >= 0 ? d >> 4 : -(-d >> 4);
        G[a] -= f;
        G[a + 1] += f;
      }
  }
  // what reaches the bed settles on it
  for (let c = 0; c < GW; c++) {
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
  // daylight from a window beside the jar: where it comes in wanders over minutes,
  // on beats of 97, 151 and 211 seconds, and a cloud now and then dims it
  const t = s.tk;
  const sx = tdiv(sn(Math.imul(t, 46123) >>> 16) * 3 + sn(Math.imul(t, 29629) >>> 16) * 2, 5);
  const li = 208 + ((sn(Math.imul(t, 21203) >>> 16) * 48) >> 14);
  const xc = 32 + ((sx * 34) >> 14), xk = 63 - xc;
  const side = iabs(xc - 32) > 10 ? (iabs(xc - 32) - 10) * 16 : 0;
  const LX = s.LX, LF = s.LF;
  for (let x = 0; x < W; x++) {
    // the beam through the glass, and where the round jar brings it to a line
    const q = (x - xc) * (x - xc);
    let l = 120 + (q < 324 ? tdiv(220 * (324 - q), 324) : 0);
    const e = iabs(x - xk);
    if (e < 3) l += ((3 - e) * (side > 256 ? 256 : side) * 30) >> 8;
    LX[x] = (l * li) >> 8;
    // the flakes take the light too, less steeply
    LF[x] = tdiv((LX[x] + 96) * 256, 352);
  }
  const la = 40 + ((sx * 40) >> 14);
  // the pearl powder's colour in each column's light
  const G = s.G, P = KC[2], U = s.U, PL = s.PL;
  for (let x = 0; x < W; x++) {
    PL[x * 3] = (P[0] * LX[x]) >> 8;
    PL[x * 3 + 1] = (P[1] * LX[x]) >> 8;
    PL[x * 3 + 2] = (P[2] * LX[x]) >> 8;
  }
  // the air under the lid, and the surface where it meets the glass
  for (let y = 0; y < SURF; y++) {
    const ry = RY[y];
    let o = y * W * 3;
    for (let x = 0; x < W; x++, o += 3) {
      const v = (LX[x] * ry) >> 8;
      const m = y === SURF - 1 || (y === SURF - 2 && (x < 2 || x > W - 3)) ? 112 : 36;
      F[o] = (v * m) >> 8;
      F[o + 1] = (v * (m + 2)) >> 8;
      F[o + 2] = (v * (m + 6)) >> 8;
    }
  }
  for (let y = SURF; y < H; y++) {
    // the powder, a soft haze: each grid column read once a row and toned, then shared
    // between the LEDs either side of it
    const gq = (y << 7) - (s.fy >> 4) - 128; // Q8 grid row
    const g0 = gq >> 8, f = gq & 255;
    let any = 0;
    for (let c = 0; c < GW; c++) {
      let u = 0;
      if (g0 >= 0 && g0 < GH) u += (G[g0 * GW + c] * (256 - f)) >> 8;
      if (g0 + 1 >= 0 && g0 + 1 < GH) u += (G[(g0 + 1) * GW + c] * f) >> 8;
      const tn = u > 0 ? TN[u >= 8192 ? 1023 : u >> 3] : 0;
      U[c] = tn;
      any |= tn;
    }
    // over the liquid, lit by the window
    const ry = RY[y];
    let o = y * W * 3;
    for (let x = 0; x < W; x++, o += 3) {
      const v = (LX[x] * ry) >> 8;
      if (any) {
        // at most 512 of the pearl in the brightest light: 196, 204 and 230, never past 255
        const a = (U[XA[x]] * (4 - XF[x]) + U[XB[x]] * XF[x]) >> 2;
        F[o] = TC[v * 3] + ((PL[x * 3] * a) >> 10);
        F[o + 1] = TC[v * 3 + 1] + ((PL[x * 3 + 1] * a) >> 10);
        F[o + 2] = TC[v * 3 + 2] + ((PL[x * 3 + 2] * a) >> 10);
      } else {
        F[o] = TC[v * 3];
        F[o + 1] = TC[v * 3 + 1];
        F[o + 2] = TC[v * 3 + 2];
      }
    }
  }
  // the bed, seen through the glass
  for (let x = 0; x < W; x++) {
    const h = s.HT[x];
    for (let l = 0; l < h; l++) {
      const c = s.ST[x * BM + l], k = (c & 7) - 1;
      const kc = KC[k];
      const g = GT[((c & 0xf8) - la) & 255];
      const d = (((k === 2 ? 120 : 96) + ((g * 120) >> 8)) * LF[x]) >> 8;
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
    // fine silver shows only while a face catches the light
    if (k === 3 && g === 0) continue;
    const x = s.PX[i], y = s.PY[i];
    const ix = x >> 12, iy = y >> 12, fx = (x >> 8) & 15, fy = (y >> 8) & 15;
    const lf = LF[ix];
    const lo = k === 3 ? 0 : 70;
    const d = ((((lo + ((g * (256 - lo)) >> 8)) * df) >> 8) * lf) >> 8;
    const wh = (((g * df) >> 9) * lf) >> 8;
    const r = ((kc[0] * d) >> 8) + wh, gg = ((kc[1] * d) >> 8) + wh, b = ((kc[2] * d) >> 8) + wh;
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
    // gold and silver: two LEDs across, spread over the three it straddles
    const ax = [16 - fx, 16, fx], ay = [16 - fy, 16, fy];
    if (ix < W - 2 && iy < H - 2) {
      // clear of the right and bottom edges, so no LED needs checking
      let o = (iy * W + ix) * 3;
      for (let j = 0; j < 3; j++, o += (W - 3) * 3) {
        const wy = ay[j];
        const ry = r * wy, gy = gg * wy, by = b * wy;
        for (let q = 0; q < 3; q++, o += 3) {
          const wx = ax[q];
          const R = F[o] + ((ry * wx) >> 8), Gg = F[o + 1] + ((gy * wx) >> 8), B = F[o + 2] + ((by * wx) >> 8);
          F[o] = R > 255 ? 255 : R;
          F[o + 1] = Gg > 255 ? 255 : Gg;
          F[o + 2] = B > 255 ? 255 : B;
        }
      }
      continue;
    }
    for (let j = 0; j < 3; j++)
      for (let q = 0; q < 3; q++) {
        const w = ax[q] * ay[j];
        if (w) add(F, ix + q, iy + j, (r * w) >> 8, (gg * w) >> 8, (b * w) >> 8);
      }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
