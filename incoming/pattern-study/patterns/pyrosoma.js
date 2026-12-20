// ===== Patternflow pattern =====
// Title:   Pyrosoma
// Family:  pyrosome
// Idea:    Pyrosomes drift in dark water, each a hollow tube of thousands of zooids that flash when they see their neighbours flash, so a brush sends a ring of blue-green light running the length of the tube, rings that follow too closely break up until the tube boils with light, and a colony that lights up near another sets that one off too.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 629
// Round:   629
// ===============================
// @matrix 64x128
// @knobs Kindle=-1..1, Colonies=0..4, Rest=-1..1, Depth=-1..1
//
// Knob 1: Kindle. How readily a zooid answers the light it sees, and how long it glows. At -1 a
// brush lights a small patch that goes out where it was touched, and the tubes only glimmer; in
// the middle a brush sends a ring both ways along the tube; at 1 a single glimmer catches, the
// light lingers and catches again, and whole colonies stand alight.
// Knob 2: Colonies. How many colonies drift in view: one at 0, three at 2, five at 4.
// Knob 3: Rest. How long a zooid rests after it flashes. At -1 under half a second, so the rings
// follow so closely that they break up and the tube boils with light; in the middle a little over
// a second, so each ring runs the tube once and leaves it dark; at 1 four seconds, so a colony that
// has flashed stays dark through the next brushes.
// Knob 4: Depth. How far down the colonies are. At -1 the water is black and only the light shows;
// in the middle it is dark blue and the pale tunic shows against it; at 1 it is bright blue with
// the sun's rays slanting down through it, the tubes are pink and glassy, and the light is faint
// against the day.
//
// A colony is a tube closed at one end and open at the other, lying across the panel at its own
// distance; the far ones are smaller and dimmer and are drawn first. Each swims slowly, closed end
// first, wanders, turns back towards the middle near the edges and rolls about its own axis. Its
// wall is a lattice of zooids, 32 along and 16 round. Thirty times a second each zooid adds up the
// light of its eight neighbours, the four beside it twice and the four corners once, keeps three
// quarters of what it had seen, and flashes when the sum passes its threshold, a little higher for
// some zooids than for others. A flash drives the zooid's light up over two steps and lets it fade,
// and the zooid rests. Here and there a zooid glimmers by itself, too faintly to light its
// neighbours unless the colony is kindled. Every one and a half to five seconds something brushes
// a colony and lights a patch three zooids square, and while every colony is dark the next brush
// comes at once. A colony alight sets off a colony near it, on the side that faces it. To draw a
// tube, each LED it covers finds how far along the tube it is and how far off the middle line,
// looks up the angle round the tube on the near wall and on the far wall in an arcsine table, and
// takes the near wall's light from the four zooids round that spot and the far wall's, seen through
// it, from its nearest zooid. The light is brighter near the edges, where the eye looks through
// more of the wall, and a little brighter at each zooid.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 720; // ticks run before the panel opens: twelve seconds
const NC = 5; // most colonies
const NS = 32, NT = 16, NZ = NS * NT; // zooids along a colony and round it
const LM = 96; // the longest colony, LEDs

// the knobs' anchors at -1, 0 and 1
const THA = [2200, 1150, 520]; // the charge a zooid flashes at
const RSA = [12, 36, 120]; // steps a zooid rests after it flashes, thirty steps a second
const DKA = [48, 32, 12]; // how much of its light a zooid loses a step, of 256
const XCA = [0, 10, 40]; // the chance a bright colony sets off a near one, a step, of 256
const BGT = [0, 2, 6, 3, 14, 34, 26, 92, 150]; // the water at the top
const BGB = [0, 0, 1, 0, 3, 10, 6, 36, 76]; // and at the bottom
const TNA = [10, 6, 16, 62, 44, 84, 170, 120, 140]; // the tunic in that light
const BAA = [40, 104, 140]; // how much of the water the tunic hides, of 256
const GGA = [460, 400, 320]; // how bright the light shows against the water
const RYA = [0, -60, 200]; // the sun's rays, from a quarter of the way to shallow

// the colony's light, dark to brightest
const GK = [0, 0, 0, 0, 48, 0, 34, 50, 112, 0, 120, 150, 176, 30, 210, 200, 255, 170, 255, 235];

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const at3c = (T, c, v) => at3([T[c], T[3 + c], T[6 + c]], v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

// the square root of a non-negative integer, rounded down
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

// where on the tube an LED looks: the angle round it, 4096 to the turn, from how far off the
// middle line it sits (Q8); and how much brighter the light and the tunic are near the edge,
// where the eye looks through more of the wall
const ASN = new Int32Array(257);
const RIMG = new Int32Array(257);
const RIMA = new Int32Array(257);
for (let u = 0, a = 0; u <= 256; u++) {
  while (a < 1024 && SIN[a] < u * 64) a++;
  ASN[u] = a;
  const rim = tdiv(65536, isqrt(65536 - u * u + 1500));
  const g = 170 + ((rim - 256) * 70 >> 8);
  RIMG[u] = g > 480 ? 480 : g;
  const t = 90 + ((rim - 256) * 120 >> 8);
  RIMA[u] = t > 256 ? 256 : t;
}

// the light's colours
const GR = new Uint8Array(256 * 3);
for (let k = 0; k < 4; k++) {
  const a = GK[k * 4], b = GK[k * 4 + 4];
  for (let v = a; v <= b; v++)
    for (let c = 0; c < 3; c++) {
      const p = GK[k * 4 + 1 + c], q = GK[k * 4 + 5 + c];
      GR[v * 3 + c] = p + tdiv((q - p) * (v - a), b - a);
    }
}

function newState() {
  return {
    CX: new Int32Array(NC), // the middle of the colony, Q16
    CY: new Int32Array(NC),
    HD: new Int32Array(NC), // which way its closed end points, Q8 of 4096 to the turn
    HW: new Int32Array(NC), // and how fast that turns
    SP: new Int32Array(NC), // how far it swims a tick, Q16
    RO: new Int32Array(NC), // how far it has rolled, Q8 of 4096 to the turn
    RW: new Int32Array(NC), // and how fast it rolls
    LN: new Int32Array(NC), // its length, LEDs
    RA: new Int32Array(NC), // its radius, Q8
    ZD: new Int32Array(NC), // how far from the eye, 0 near to 255 far
    MS: new Int32Array(NC), // zooid rows to an LED along it, Q16
    TT: new Int32Array(NC), // steps to the next touch
    EL: new Int32Array(NC), // all its light, the last step
    RB: new Int32Array(NC * LM), // its radius LED by LED along it, Q8
    IB: new Int32Array(NC * LM), // and one over that, Q24
    L: new Int32Array(NC * NZ), // a zooid's light
    D: new Int32Array(NC * NZ), // what drives the light up after a flash
    Q: new Int32Array(NC * NZ), // the light it has seen
    R: new Int32Array(NC * NZ), // steps left of its rest
    J: new Int32Array(NC * NZ), // how much more it needs than the others, of 512
    NB: new Int32Array(NZ),
    OR: new Int32Array(NC),
    BG: new Int32Array(H * 3),
    RY: new Int32Array(W + H / 4 + 1),
    F: new Uint8Array(N * 3),
    init: 0,
    acc: 0,
    rs: 1,
    tk: 0,
    nc: 0,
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

// a colony comes into the water: in lane i of n at the start, anywhere later
function spawn(s, i, n, fresh) {
  const x = fresh ? 6 + tdiv(52 * (2 * i + 1), 2 * n) - 4 + rndi(s, 9) : 10 + rndi(s, 45);
  s.CX[i] = x << 16;
  s.CY[i] = (24 + rndi(s, 81)) << 16;
  const up = rndi(s, 2);
  s.HD[i] = ((up ? 1024 : 3072) - 300 + rndi(s, 601)) << 8;
  s.HW[i] = 0;
  s.SP[i] = 600 + rndi(s, 1000);
  s.RO[i] = rndi(s, 4096) << 8;
  const rw = 100 + rndi(s, 250);
  s.RW[i] = rndi(s, 2) ? rw : -rw;
  const z = rndi(s, 256);
  s.ZD[i] = z;
  const f = 256 - ((z * 70) >> 8);
  let ln = ((52 + rndi(s, 45)) * f) >> 8;
  if (ln > LM) ln = LM;
  const ra = (((6 << 8) + rndi(s, 3 << 8)) * f) >> 8;
  s.LN[i] = ln;
  s.RA[i] = ra;
  s.MS[i] = tdiv(NS << 16, ln);
  s.TT[i] = 20 + rndi(s, 120);
  s.EL[i] = 0;
  // a rounded closed end, then a tube that widens from three fifths to the whole radius at the
  // open end
  const r0 = (ra * 154) >> 8, cap = r0 >> 8;
  for (let k = 0; k < LM; k++) {
    let r = ra;
    if (k < cap) {
      const t = tdiv(((k << 8) + 128) << 8, r0);
      const e = 256 - t;
      r = (r0 * isqrt(65536 - e * e)) >> 8;
    } else if (k < ln) r = r0 + tdiv((ra - r0) * (k - cap), ln - cap);
    if (r < 64) r = 64;
    s.RB[i * LM + k] = r;
    s.IB[i * LM + k] = tdiv(1 << 24, r);
  }
  const b = i * NZ;
  for (let k = 0; k < NZ; k++) {
    s.L[b + k] = 0;
    s.D[b + k] = 0;
    s.Q[b + k] = 0;
    s.R[b + k] = 0;
    s.J[b + k] = rndi(s, 256);
  }
}

// zooid k of colony c flashes, at full strength or a glimmer
function flash(s, c, k, v, rest) {
  const p = c * NZ + k;
  if (s.R[p] > 0) return;
  s.D[p] = v;
  s.R[p] = rest + (s.J[p] >> 5);
  s.Q[p] = 0;
}

// a patch three rows long and three zooids round, centred on row i and zooid j
function touch(s, c, i, j, rest) {
  if (i < 1) i = 1;
  if (i > NS - 2) i = NS - 2;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) flash(s, c, (i + a) * NT + ((j + b) & 15), 255, rest);
}

function step(s) {
  const thr = at3(THA, s.k1), rest = at3(RSA, s.k3), xc = at3(XCA, s.k1), dk = at3(DKA, s.k1);
  const L = s.L, D = s.D, Q = s.Q, R = s.R, J = s.J, NB = s.NB;
  // while every colony is dark, the next brush comes at once
  let all = 0;
  for (let c = 0; c < s.nc; c++) all += s.EL[c];
  const hurry = all < s.nc * NZ * 24 ? 30 : 1;
  for (let c = 0; c < s.nc; c++) {
    const base = c * NZ;
    // the light each zooid sees: its four neighbours twice, the four corners once
    for (let i = 0; i < NS; i++) {
      const row = base + i * NT;
      for (let j = 0; j < NT; j++) {
        const jl = (j + 15) & 15, jr = (j + 1) & 15;
        let n = 2 * (L[row + jl] + L[row + jr]);
        if (i > 0) n += 2 * L[row - NT + j] + L[row - NT + jl] + L[row - NT + jr];
        if (i < NS - 1) n += 2 * L[row + NT + j] + L[row + NT + jl] + L[row + NT + jr];
        NB[i * NT + j] = n;
      }
    }
    let el = 0;
    for (let k = 0; k < NZ; k++) {
      const p = base + k;
      if (R[p] > 0) {
        R[p]--;
        Q[p] = 0;
      } else {
        const q = Q[p] - (Q[p] >> 2) + NB[k];
        if (q > thr + ((thr * J[p]) >> 9)) {
          D[p] = 255;
          R[p] = rest + (J[p] >> 5);
          Q[p] = 0;
        } else Q[p] = q;
      }
      const d = D[p];
      let l = L[p];
      if (d > l) l += (d - l) >> 1;
      l -= (l * dk) >> 8;
      L[p] = l;
      D[p] = d - (d >> 3);
      el += l;
    }
    s.EL[c] = el;
    // a glimmer somewhere, and now and then something brushes the colony
    if (rndi(s, 8) === 0) flash(s, c, rndi(s, NZ), 120, rest);
    s.TT[c] -= hurry;
    if (s.TT[c] <= 0) {
      const ti = rndi(s, NS);
      touch(s, c, ti, rndi(s, NT), rest);
      s.TT[c] = 40 + rndi(s, 120);
    }
  }
  // a colony alight sets off the colonies near it, on the side that faces it
  for (let c = 0; c < s.nc; c++) {
    if (s.EL[c] < NZ * 40) continue;
    for (let e = 0; e < s.nc; e++) {
      if (e === c) continue;
      const vx = (s.CX[c] - s.CX[e]) >> 8, vy = (s.CY[c] - s.CY[e]) >> 8;
      if (iabs(vx) + iabs(vy) > 40 << 8) continue;
      if (rndi(s, 256) >= xc) continue;
      const h = s.HD[e] >> 8, ln = s.LN[e];
      const ax = -COS(h), ay = -SIN[h];
      // from the closed end of e to the middle of c, Q8
      const tx = vx - ((COS(h) * ln) >> 7), ty = vy - ((SIN[h] * ln) >> 7);
      let sl = (tx * ax + ty * ay) >> 22;
      if (sl < 1) sl = 1;
      if (sl > ln - 2) sl = ln - 2;
      const dd = ty * ax - tx * ay;
      const ph = dd > 0 ? 1024 : 3072;
      touch(s, e, (sl * s.MS[e]) >> 16, (((ph + (s.RO[e] >> 8)) & 4095) >> 8), rest);
    }
  }
}

function tick(s) {
  for (let c = 0; c < s.nc; c++) {
    // a slow wander, turned back towards the middle near the edges
    let hw = s.HW[c] + rndi(s, 33) - 16;
    hw -= hw >> 6;
    const x = s.CX[c] >> 16, y = s.CY[c] >> 16;
    if (x < 14 || x > 50 || y < 30 || y > 98) {
      const h = s.HD[c] >> 8;
      const vx = (32 << 8) - (s.CX[c] >> 8), vy = (64 << 8) - (s.CY[c] >> 8);
      const cr = ((COS(h) >> 4) * vy - (SIN[h] >> 4) * vx);
      hw += cr > 0 ? 24 : -24;
    }
    if (hw > 300) hw = 300;
    if (hw < -300) hw = -300;
    s.HW[c] = hw;
    s.HD[c] = (s.HD[c] + hw) & 1048575;
    const h = s.HD[c] >> 8;
    let cx = s.CX[c] + ((COS(h) * s.SP[c]) >> 14), cy = s.CY[c] + ((SIN[h] * s.SP[c]) >> 14);
    if (cx < -24 << 16) cx = -24 << 16;
    if (cx > 88 << 16) cx = 88 << 16;
    if (cy < -24 << 16) cy = -24 << 16;
    if (cy > 152 << 16) cy = 152 << 16;
    s.CX[c] = cx;
    s.CY[c] = cy;
    s.RO[c] = (s.RO[c] + s.RW[c]) & 1048575;
  }
  if ((s.tk & 1) === 0) step(s);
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
  const nc = 1 + ((s.k2 + 128) >> 8);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let i = 0; i < nc; i++) spawn(s, i, nc, 1);
    s.nc = nc;
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (nc !== s.nc) {
    for (let i = s.nc; i < nc; i++) spawn(s, i, nc, 0);
    s.nc = nc;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the light of colony base at zooid row iq and angle jq, both Q8, between the four zooids round it
function bil(L, base, iq, jq) {
  const i0 = iq >> 8, fi = iq & 255, j0 = jq >> 8, fj = jq & 255, j1 = (j0 + 1) & 15;
  const r0 = base + i0 * NT, r1 = r0 + NT;
  const a = L[r0 + j0] * (256 - fj) + L[r0 + j1] * fj;
  const b = L[r1 + j0] * (256 - fj) + L[r1 + j1] * fj;
  return (a * (256 - fi) + b * fi) >> 16;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const F = s.F, L = s.L, k4 = s.k4;
  // the water, lighter towards the top, and the sun's rays when it is shallow
  for (let c = 0; c < 3; c++) {
    const t = at3c(BGT, c, k4), b = at3c(BGB, c, k4);
    for (let y = 0; y < H; y++) s.BG[y * 3 + c] = b + tdiv((t - b) * (H - 1 - y), H - 1);
  }
  const ry = at3(RYA, k4);
  if (ry > 0) {
    for (let p = 0; p < W + H / 4 + 1; p++) {
      const v = SIN[(p * 110 + s.tk * 7) & 4095] + SIN[(p * 47 - s.tk * 5 + 1000) & 4095];
      s.RY[p] = v > 8000 ? ((v - 8000) >> 7) * ry >> 8 : 0;
    }
    for (let y = 0; y < H; y++) {
      const fy = 256 - 2 * y;
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 3;
        const r = (s.RY[x + (y >> 2)] * fy) >> 8;
        const a = s.BG[y * 3] + (r >> 2), g = s.BG[y * 3 + 1] + (r >> 1), b = s.BG[y * 3 + 2] + r;
        F[o] = a > 255 ? 255 : a;
        F[o + 1] = g > 255 ? 255 : g;
        F[o + 2] = b > 255 ? 255 : b;
      }
    }
  } else
    for (let y = 0; y < H; y++) {
      const a = s.BG[y * 3], g = s.BG[y * 3 + 1], b = s.BG[y * 3 + 2];
      for (let o = y * W * 3; o < (y + 1) * W * 3; o += 3) {
        F[o] = a;
        F[o + 1] = g;
        F[o + 2] = b;
      }
    }
  const tr = at3c(TNA, 0, k4), tg = at3c(TNA, 1, k4), tb = at3c(TNA, 2, k4);
  const ba = at3(BAA, k4), gg = at3(GGA, k4);
  // far colonies first
  const OR = s.OR;
  for (let c = 0; c < s.nc; c++) {
    let k = c;
    while (k > 0 && s.ZD[OR[k - 1]] < s.ZD[c]) {
      OR[k] = OR[k - 1];
      k--;
    }
    OR[k] = c;
  }
  for (let n = 0; n < s.nc; n++) {
    const c = OR[n];
    const h = s.HD[c] >> 8, ln = s.LN[c], ra = s.RA[c], ms = s.MS[c], ro = s.RO[c] >> 8;
    const base = c * NZ, rb = c * LM;
    const zg = (gg * (256 - ((s.ZD[c] * 120) >> 8))) >> 8;
    const ax = -COS(h), ay = -SIN[h];
    const tx = (s.CX[c] >> 8) + ((COS(h) * ln) >> 7), ty = (s.CY[c] >> 8) + ((SIN[h] * ln) >> 7);
    const mx = tx + ((ax * ln) >> 6), my = ty + ((ay * ln) >> 6);
    const pad = (ra >> 7) + 2;
    let x0 = ((tx < mx ? tx : mx) >> 8) - pad, x1 = ((tx > mx ? tx : mx) >> 8) + pad;
    let y0 = ((ty < my ? ty : my) >> 8) - pad, y1 = ((ty > my ? ty : my) >> 8) + pad;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    const lim = ln << 8;
    const gx = ax << 8, gy = ay << 8, wr = (ra + 256) << 14, wl = (ln + 1) << 22, w0 = -(1 << 22);
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 8) + 128 - ty;
      const dx = (x0 << 8) + 128 - tx;
      const S0 = dx * ax + dy * ay, D0 = dy * ax - dx * ay;
      // only the stretch of the row the tube can reach: from an LED before the closed end to an
      // LED past the open one, and no farther off the middle line than the widest radius and an LED
      let ka = 0, kb = x1 - x0;
      if (gx > 0) {
        ka = Math.max(ka, tdiv(w0 - S0, gx) - 1);
        kb = Math.min(kb, tdiv(wl - S0, gx) + 1);
      } else if (gx < 0) {
        ka = Math.max(ka, tdiv(wl - S0, gx) - 1);
        kb = Math.min(kb, tdiv(w0 - S0, gx) + 1);
      } else if (S0 < w0 || S0 > wl) continue;
      if (gy > 0) {
        ka = Math.max(ka, tdiv(D0 - wr, gy) - 1);
        kb = Math.min(kb, tdiv(D0 + wr, gy) + 1);
      } else if (gy < 0) {
        ka = Math.max(ka, tdiv(-wr - D0, -gy) - 1);
        kb = Math.min(kb, tdiv(wr - D0, -gy) + 1);
      } else if (D0 < -wr || D0 > wr) continue;
      let S = S0 + ka * gx, Dd = D0 - ka * gy;
      for (let x = x0 + ka; x <= x0 + kb; x++, S += gx, Dd -= gy) {
        const s8 = S >> 14;
        if (s8 < 0 || s8 >= lim) continue;
        const si = s8 >> 8, r = s.RB[rb + si], d8 = Dd >> 14;
        if (d8 >= r || d8 <= -r) continue;
        const u = (d8 * s.IB[rb + si]) >> 16, au = u < 0 ? -u : u;
        const ph = u < 0 ? -ASN[au] : ASN[au];
        let iq = (s8 * ms) >> 16;
        if (iq > (NS - 1) * 256 - 1) iq = (NS - 1) * 256 - 1;
        const jf = (ph + ro) & 4095, jb = (2048 - ph + ro) & 4095;
        // the far wall, seen through the near one, from its nearest zooid
        const f = bil(L, base, iq, jf), bk = L[base + ((iq + 128) >> 8) * NT + (((jb + 128) >> 8) & 15)];
        // the light sits in the zooids, a little brighter at each one
        const ti = iabs((iq & 255) - 128), tj = iabs((jf & 255) - 128);
        const dw = (ti * tj) >> 6;
        const fl = (f * (110 + ((dw * 146) >> 8))) >> 8;
        let g = ((fl + ((bk * 128) >> 8)) * RIMG[au]) >> 8;
        g = (g * zg) >> 8;
        if (g > 255) g = 255;
        const al = (ba * RIMA[au]) >> 8;
        const o = (y * W + x) * 3, gc = g * 3;
        const a = F[o] + (((tr - F[o]) * al) >> 8) + GR[gc];
        const b = F[o + 1] + (((tg - F[o + 1]) * al) >> 8) + GR[gc + 1];
        const e = F[o + 2] + (((tb - F[o + 2]) * al) >> 8) + GR[gc + 2];
        F[o] = a > 255 ? 255 : a < 0 ? 0 : a;
        F[o + 1] = b > 255 ? 255 : b < 0 ? 0 : b;
        F[o + 2] = e > 255 ? 255 : e < 0 ? 0 : e;
      }
    }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
