// ===== Patternflow pattern =====
// Title:   Wax Resist
// Family:  batik
// Idea:    Wax laid on a cloth keeps the colour the cloth has at that moment, so a hand stamps wax motifs on a lattice and brushes bleach over one side of the cloth, then stamps the same motifs a size larger before each dye bath, and every motif comes out as rings of the colours the cloth wore bath by bath, its core the oldest; the wax cracks as the cloth is handled and every crack drinks the later baths as a dark vein, and when the wax is boiled off the next set of motifs is stamped on the cloth the last set left.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 443; wax-resist dyeing (batik), with its crackle and discharge baths
// Round:   443
// ===============================
// @matrix 64x128
// @knobs Motif=-1..1, Baths=2..5, Crackle=-1..1, Spread=-1..1
//
// Knob 1: Motif. The shape of the wax stamp: at -1 a dot whose later rings are rings of small wax dots; at 0 a four- or eight-petal flower; at 1 a diamond, and the last wax of a set also draws bands along the lattice's diagonals, joining the diamonds.
// Knob 2: Baths. How many dye baths a set of motifs goes through before the wax is boiled off: at 2 a motif is a core of the old cloth, a pale ring the bleach left and one ring of dye; at 5 it carries four rings of dye.
// Knob 3: Crackle. How hard the cloth is handled before each bath: at -1 the wax stays whole and the rings have clean edges; at 0 a few cracks run through the wax; at 1 the wax is shattered and dark veins cross every motif.
// Knob 4: Spread. How far apart the motifs sit: at -1 a close lattice of small motifs, at 1 a few large ones with a wide ground between them.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const MAXP = 160; // lattice points
const MAXC = 64; // crack tips
const STAMP = 3; // steps between stamps
const CRACK = 40; // steps the cracks run
const UP = 70; // steps the bath rises
const TOP = 16;
const DOWN = 56;
const DRY = 24;
const DEPTH = H + 4; // how high the bath's surface rises
const HOLD = 420; // steps the boiled cloth hangs

// the cloth before any dye
const BASE = [246, 236, 212];
// what a bleach bath leaves: a colour discharge, the bleach carrying a pale dye of its own
// prettier-ignore
const PALE = [246, 236, 212, 250, 230, 146, 246, 198, 196, 196, 220, 248, 200, 238, 206, 222, 204, 242, 252, 212, 166];
const NPALE = 7;
// dyes as what they let through, out of 256: turmeric, madder, indigo, soga brown, leaf, rose, teal, logwood
// prettier-ignore
const DYE = [250, 190, 60, 214, 82, 70, 60, 92, 176, 164, 106, 60, 112, 182, 100, 236, 128, 158, 70, 162, 172, 132, 70, 152];
const NDYE = 8;
// four dyes that sit well on each dye
// prettier-ignore
const FOLLOW = [1, 2, 6, 3, 2, 3, 7, 3, 3, 1, 2, 3, 2, 3, 7, 2, 2, 3, 1, 2, 6, 7, 2, 6, 2, 1, 7, 2, 2, 3, 2, 3];
const WAX = [255, 222, 150];

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
const sin12 = (a) => SIN[a & 4095];
const cos12 = (a) => SIN[(a + 1024) & 4095];
// smoothstep in Q12
const EASE = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) EASE[i] = (((i * i) >> 12) * (12288 - 2 * i)) >> 12;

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

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    tick: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 0,
    C: new Uint8Array(N * 3), // the cloth's colour
    WX: new Uint8Array(N), // wax: 0 none, 170 settled, up to 255 just stamped
    CK: new Uint8Array(N), // a crack in the wax: 0 none, 60 old, up to 255 just opened
    OUT: new Uint8Array(N * 3),
    wet: new Int32Array(H),
    yl: new Int32Array(W),
    // the lattice of this set
    np: 0,
    px: new Int32Array(MAXP),
    py: new Int32Array(MAXP),
    pj: new Int32Array(MAXP), // size, out of 256
    cell: 22,
    petals: 4,
    turn: 1,
    // the set's field, which the bleach divides: a diagonal half, a band, a medallion or a frame
    ft: 1,
    flip: 0,
    ox: 0,
    oy: 0,
    fa: 0,
    fy: 64,
    fh: 16,
    fw: 24,
    sweep: 0,
    baths: 2,
    // crack tips
    nc: 0,
    cx: new Int32Array(MAXC),
    cy: new Int32Array(MAXC),
    ca: new Int32Array(MAXC),
    cl: new Int32Array(MAXC),
    // the process
    phase: 0,
    pt: 0,
    level: 0, // which wax of the set, 1 to baths
    stamped: 0,
    kind: 0, // 0 a dye bath, 1 the bleach brush, 2 boiling water
    dye: 0,
    tr: Int32Array.of(256, 256, 256), // what this bath lets through, out of 256
    lastDye: -1,
    firstDye: 0,
    wl: 0, // the bath's surface, rows from the bottom
    pale: 0, // the colour of the last bleach
    applied: 0, // rows the bath has reached
    lp1: 0,
    lp2: 0,
    sheen: 0,
    sets: 0,
  };
}

const PH_WAX = 0;
const PH_CRACK = 1;
const PH_BATH = 2;
const PH_HOLD = 3;
const PH_BLEACH = 4;

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(8192, Math.min(20480, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a new lattice of motifs, half-drop, for the next set of baths
function newSet(st) {
  st.baths = (st.k2 + 2048) >> 12;
  // the spread knob sets the cell, and each set strays up to a fifth from it
  const c0 = 22 + ((st.k4 * 12) >> 12);
  const c = c0 + Math.trunc((c0 * (rndInt(st, 81) - 40)) / 200);
  st.cell = c;
  st.petals = rndInt(st, 2) ? 8 : 4;
  st.turn = rndInt(st, 2) ? 1 : -1;
  const ox = rndInt(st, c);
  const oy = rndInt(st, c);
  st.ox = ox;
  st.oy = oy;
  const half = c >> 1;
  let n = 0;
  for (let j = -1; j * c - half <= H + c; j++) {
    for (let i = -1; i * c <= W + c; i++) {
      if (n >= MAXP) break;
      const x = ox + i * c;
      const y = oy + j * c + ((i & 1) ? half : 0);
      if (x < -half || x > W + half || y < -half || y > H + half) continue;
      if (rndInt(st, 16) === 0) continue; // a gap in the lattice now and then
      st.px[n] = x;
      st.py[n] = y;
      st.pj[n] = 228 + rndInt(st, 56);
      n++;
    }
  }
  st.np = n;
  st.ft = 1 + rndInt(st, 4);
  st.fa = rndInt(st, 4096);
  st.fy = 24 + rndInt(st, 80);
  st.fh = 14 + rndInt(st, 20);
  st.fw = 20 + rndInt(st, 11);
  st.level = 1;
  st.stamped = 0;
  st.sweep = 0;
  st.phase = PH_WAX;
  st.pt = 0;
  st.sets++;
}

function inField(st, x, y) {
  const t = st.ft;
  if (t === 1) {
    const dx = x - 32;
    const dy = y - 64;
    const along = (dy * cos12(st.fa) - dx * sin12(st.fa)) >> 15;
    return dx * cos12(st.fa) + dy * sin12(st.fa) + sin12(along * 160 + st.fy * 32) * 2 > 0;
  }
  if (t === 2) {
    const d = y - st.fy + ((sin12(x * 128 + st.fa) * 3) >> 15);
    return d < st.fh && d > -st.fh;
  }
  if (t === 3) {
    const dx = x - 32;
    const dy = y - st.fy;
    const ry = st.fw + st.fh;
    return Math.floor((dx * dx * 256) / (st.fw * st.fw)) + Math.floor((dy * dy * 256) / (ry * ry)) <= 256;
  }
  if (t === 4) {
    let d = x < W - 1 - x ? x : W - 1 - x;
    if (y < d) d = y;
    if (H - 1 - y < d) d = H - 1 - y;
    return d < (st.fh >> 1) + 2;
  }
  return false;
}

// is (dx, dy) inside a motif of radius r (in 16ths of an LED)
function inside(st, dx, dy, r16) {
  const q2 = dx * dx + dy * dy;
  const r2 = (r16 * r16) >> 8;
  const m = st.k1;
  const t = m > 0 ? m : 0; // toward a diamond
  const a = ((4096 - (m < 0 ? -m : m)) * 900) >> 12; // petal depth, Q12
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  const l1 = ax + ay;
  const d2 = (q2 * (4096 - t) + ((l1 * l1 * 168) >> 8) * t) >> 12;
  let lim = r2 << 12;
  if (a > 0 && q2 > 0) {
    const dx2 = dx * dx;
    const dy2 = dy * dy;
    const u = dx2 - dy2;
    const num = u * u - 4 * dx2 * dy2;
    let c = Math.trunc((num * 256) / (q2 * q2)); // cos 4 theta, Q8
    if (st.petals === 8) c = ((2 * c * c) >> 8) - 256;
    c *= st.turn;
    lim = r2 * (4096 + ((2 * a * c) >> 8));
  }
  return d2 << 12 <= lim;
}

function radius16(st, k, level) {
  // level L of B + 1 reaches (2L + 1) / (4B + 6) of the cell, in 16ths of an LED
  return Math.floor((st.cell * (2 * level + 1) * st.pj[k]) / ((4 * st.baths + 6) * 16));
}

function waxAt(st, p) {
  if (st.WX[p]) return;
  st.WX[p] = 255;
  st.CK[p] = 0;
}

function stamp(st, k) {
  const x0 = st.px[k];
  const y0 = st.py[k];
  const r16 = radius16(st, k, st.level);
  let solid = r16;
  if (st.k1 < 0 && st.level >= 2) {
    // toward -1 the new ring is a ring of dots instead of a whole disc
    const rp = radius16(st, k, st.level - 1);
    solid = rp + (((r16 - rp) * (4096 + st.k1)) >> 12);
    const rd = ((((r16 - rp) * -st.k1) >> 12) * 9) >> 4;
    if (rd >= 10) {
      const rc = r16 - rd;
      let nd = Math.floor((rc * 5) / (rd * 2));
      if (nd < 5) nd = 5;
      if (nd > 24) nd = 24;
      const ph = (k * 1187 + st.level * 640) & 4095;
      const rd2 = rd * rd;
      const rp1 = (rd >> 4) + 1;
      for (let i = 0; i < nd; i++) {
        const a = Math.floor((i * 4096) / nd) + ph;
        const cx = x0 * 16 + ((rc * cos12(a)) >> 15);
        const cy = y0 * 16 + ((rc * sin12(a)) >> 15);
        const bx = cx >> 4;
        const by = cy >> 4;
        for (let y = by - rp1; y <= by + rp1; y++) {
          if (y < 0 || y >= H) continue;
          const dy = y * 16 - cy;
          for (let x = bx - rp1; x <= bx + rp1; x++) {
            if (x < 0 || x >= W) continue;
            const dx = x * 16 - cx;
            if (dx * dx + dy * dy <= rd2) waxAt(st, y * W + x);
          }
        }
      }
    }
  }
  const rr = (solid >> 4) + 3;
  for (let y = y0 - rr; y <= y0 + rr; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0 - rr; x <= x0 + rr; x++) {
      if (x < 0 || x >= W) continue;
      const p = y * W + x;
      if (st.WX[p]) continue;
      if (inside(st, x - x0, y - y0, solid)) waxAt(st, p);
    }
  }
}

// toward 1 the last wax of a set also draws bands along the lattice's diagonals, joining the motifs
function bands(st, y) {
  const w = 1 + ((st.k1 * 8) >> 12);
  const c2 = st.cell * 2;
  const row = y * W;
  const yy = 2 * (y - st.oy);
  for (let x = 0; x < W; x++) {
    const xx = x - st.ox + c2 * 8;
    let a = (xx - yy + c2 * 64) % c2;
    let b = (xx + yy + c2 * 64) % c2;
    if (a > c2 - a) a = c2 - a;
    if (b > c2 - b) b = c2 - b;
    if (a < w || b < w) waxAt(st, row + x);
  }
}

function startCracks(st) {
  const s = (st.k3 + 4096) >> 1; // 0 to 4096
  const n = (s * 36) >> 12;
  st.nc = 0;
  for (let i = 0; i < n && st.nc < MAXC; i++) {
    const k = st.nc++;
    st.cx[k] = (rndInt(st, W) << 8) + 128;
    st.cy[k] = (rndInt(st, H) << 8) + 128;
    st.ca[k] = rndInt(st, 4096);
    st.cl[k] = 18 + rndInt(st, 24) + ((s * 40) >> 12);
  }
}

function runCracks(st) {
  const n = st.nc;
  for (let k = 0; k < n; k++) {
    for (let s = 0; s < 2; s++) {
      if (st.cl[k] <= 0) break;
      st.ca[k] = (st.ca[k] + rndInt(st, 321) - 160) & 4095;
      st.cx[k] += cos12(st.ca[k]) >> 7;
      st.cy[k] += sin12(st.ca[k]) >> 7;
      st.cl[k]--;
      const x = st.cx[k] >> 8;
      const y = st.cy[k] >> 8;
      if (x < 0 || x >= W || y < 0 || y >= H) {
        st.cl[k] = 0;
        break;
      }
      const p = y * W + x;
      if (st.WX[p]) st.CK[p] = 255;
      if (st.nc < MAXC && rndInt(st, 28) === 0) {
        const b = st.nc++;
        st.cx[b] = st.cx[k];
        st.cy[b] = st.cy[k];
        st.ca[b] = (st.ca[k] + (rndInt(st, 2) ? 900 : -900)) & 4095;
        st.cl[b] = st.cl[k] >> 1;
      }
    }
  }
}

function startBath(st) {
  st.phase = PH_BATH;
  st.pt = 0;
  st.wl = 0;
  st.applied = 0;
  if (st.level > st.baths + 1) {
    st.kind = 2;
    return;
  }
  // the first bath of a set is bleach, brushed over the darker side of the set's field
  if (st.level === 1) {
    st.phase = PH_BLEACH;
    st.kind = 1;
    st.lastDye = -1;
    let t = rndInt(st, NPALE - 1);
    if (t >= st.pale) t++;
    st.pale = t;
    st.sweep = 0;
    let si = 0;
    let ni = 0;
    let so = 0;
    let no = 0;
    const C = st.C;
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        const q = (y * W + x) * 3;
        const v = C[q] + C[q + 1] + C[q + 2];
        if (inField(st, x, y)) {
          si += v;
          ni++;
        } else {
          so += v;
          no++;
        }
      }
    }
    // inside lighter than outside, on the mean: bleach outside
    st.flip = ni > 0 && no > 0 && si * no > so * ni ? 1 : 0;
    if (ni === 0) st.flip = 1;
    return;
  }
  st.kind = 0;
  let d;
  if (st.lastDye < 0) {
    // the first dye after bleach is never the one the last set began with
    d = rndInt(st, NDYE - 1);
    if (d >= st.firstDye) d++;
    st.firstDye = d;
  } else d = FOLLOW[st.lastDye * 4 + rndInt(st, 4)];
  st.dye = d;
  st.lastDye = d;
  // the more baths a set takes, the weaker each, so the last ring is not black
  const s = Math.floor(512 / st.baths);
  for (let i = 0; i < 3; i++) st.tr[i] = 256 - (((256 - DYE[d * 3 + i]) * s) >> 8);
}

// the bath reaches row y
function soak(st, y) {
  const C = st.C;
  const WX = st.WX;
  const CK = st.CK;
  const row = y * W;
  if (st.kind === 2) {
    for (let x = 0; x < W; x++) {
      WX[row + x] = 0;
      CK[row + x] = 0;
    }
    return;
  }
  const t0 = st.tr[0];
  const t1 = st.tr[1];
  const t2 = st.tr[2];
  for (let x = 0; x < W; x++) {
    const p = row + x;
    if (WX[p] && !CK[p]) continue;
    const q = p * 3;
    C[q] = (C[q] * t0 + 128) >> 8;
    C[q + 1] = (C[q + 1] * t1 + 128) >> 8;
    C[q + 2] = (C[q + 2] * t2 + 128) >> 8;
  }
}

function step(st) {
  st.tick++;
  st.pt++;
  st.lp1 = (st.lp1 + 3) & 4095;
  st.lp2 = (st.lp2 + 4093) & 4095;
  st.sheen = (st.sheen + 1) & 511;
  // fresh wax and fresh cracks settle
  const WX = st.WX;
  const CK = st.CK;
  for (let p = 0; p < N; p++) {
    if (WX[p] > 170) WX[p] -= 3;
    if (CK[p] > 60) CK[p] -= 5;
  }
  for (let y = 0; y < H; y++) if (st.wet[y] > 0) st.wet[y] -= 4;

  if (st.phase === PH_WAX) {
    if (st.stamped < st.np) {
      if (st.pt >= STAMP) {
        st.pt = 0;
        stamp(st, st.stamped++);
        st.sweep = 0;
      }
    } else if (st.k1 > 0 && st.level === st.baths + 1 && st.sweep < H) {
      for (let r = 0; r < 4 && st.sweep < H; r++) bands(st, st.sweep++);
      st.pt = 0;
    } else if (st.pt >= 14) {
      st.pt = 0;
      startCracks(st);
      st.phase = st.nc > 0 ? PH_CRACK : PH_BATH;
      if (st.phase === PH_BATH) startBath(st);
    }
  } else if (st.phase === PH_CRACK) {
    if (st.pt <= CRACK) runCracks(st);
    if (st.pt >= CRACK + 12) startBath(st);
  } else if (st.phase === PH_BATH) {
    const t = st.pt;
    let wl;
    if (t <= UP) wl = (EASE[Math.floor((t * 4096) / UP)] * DEPTH) >> 12;
    else if (t <= UP + TOP) wl = DEPTH;
    else if (t <= UP + TOP + DOWN) wl = ((4096 - EASE[Math.floor(((t - UP - TOP) * 4096) / DOWN)]) * DEPTH) >> 12;
    else wl = 0;
    // rows the falling bath leaves are wet
    if (wl < st.wl) for (let r = wl; r < st.wl; r++) if (r < H) st.wet[H - 1 - r] = 255;
    st.wl = wl;
    while (st.applied < wl && st.applied < H) {
      soak(st, H - 1 - st.applied);
      st.applied++;
    }
    if (t >= UP + TOP + DOWN + DRY) {
      if (st.kind === 2) {
        st.phase = PH_HOLD;
        st.pt = 0;
      } else {
        st.level++;
        if (st.level > st.baths + 1) startBath(st);
        else {
          st.phase = PH_WAX;
          st.pt = 0;
          st.stamped = 0;
        }
      }
    }
  } else if (st.phase === PH_BLEACH) {
    // a brush of bleach goes down the cloth, three rows a step, over one side of the field
    for (let r = 0; r < 3 && st.sweep < H; r++, st.sweep++) {
      const y = st.sweep;
      const row = y * W;
      const t = st.pale * 3;
      const C = st.C;
      let any = 0;
      for (let x = 0; x < W; x++) {
        const p = row + x;
        if (WX[p] && !CK[p]) continue;
        // the darker side takes the bleach full, the other side a thin wash of it
        const k = (inField(st, x, y) ? 1 : 0) === st.flip ? 96 : 210;
        const q = p * 3;
        C[q] += ((PALE[t] - C[q]) * k + 128) >> 8;
        C[q + 1] += ((PALE[t + 1] - C[q + 1]) * k + 128) >> 8;
        C[q + 2] += ((PALE[t + 2] - C[q + 2]) * k + 128) >> 8;
        any = 1;
      }
      if (any) st.wet[y] = 255;
    }
    if (st.sweep >= H && st.pt >= 64) {
      st.level++;
      st.phase = PH_WAX;
      st.pt = 0;
      st.stamped = 0;
    }
  } else if (st.phase === PH_HOLD) {
    if (st.pt >= HOLD) newSet(st);
  }
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  const C = st.C;
  for (let p = 0; p < N; p++) {
    C[p * 3] = BASE[0];
    C[p * 3 + 1] = BASE[1];
    C[p * 3 + 2] = BASE[2];
  }
  newSet(st);
  // two sets of baths before the first frame, so the panel opens on a finished cloth
  let guard = 0;
  while (!(st.sets >= 3 && st.phase === PH_HOLD && st.pt >= HOLD - 100) && guard < 20000) {
    step(st);
    guard++;
  }
}

function render(st) {
  const C = st.C;
  const WX = st.WX;
  const CK = st.CK;
  const OUT = st.OUT;
  const bathing = st.phase === PH_BATH && st.wl > 0;
  let br = 0;
  let bg = 0;
  let bb = 0;
  if (bathing) {
    if (st.kind === 0) {
      br = (BASE[0] * st.tr[0]) >> 8;
      bg = (BASE[1] * st.tr[1]) >> 8;
      bb = (BASE[2] * st.tr[2]) >> 8;
    } else {
      br = 196;
      bg = 184;
      bb = 160;
    }
    for (let x = 0; x < W; x++) st.yl[x] = H - st.wl + ((sin12(x * 96 + st.tick * 37) * 3) >> 15);
  }
  const LC = [];
  for (let x = 0; x < W; x++) LC.push(226 + ((sin12(x * 70 + st.lp2) * 26) >> 15));
  for (let y = 0; y < H; y++) {
    const lr = 214 + ((sin12(y * 41 + st.lp1) * 30) >> 15);
    const wet = st.wet[y];
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = row + x;
      const q = p * 3;
      let r = C[q];
      let g = C[q + 1];
      let b = C[q + 2];
      if (wet > 0) {
        const k = 256 - ((wet * 70) >> 8);
        r = (r * k) >> 8;
        g = (g * k) >> 8;
        b = (b * k) >> 8;
      }
      const w = WX[p];
      if (w) {
        r = (r * 212 + WAX[0] * 44) >> 8;
        g = (g * 212 + WAX[1] * 44) >> 8;
        b = (b * 212 + WAX[2] * 44) >> 8;
        let add = (w - 170) >> 1;
        const ck = CK[p];
        if (ck) add += 34 + ((ck - 60) >> 1);
        const s = (x * 2 + y + 512 - st.sheen) & 255;
        if (s < 24) add += 30 - (s > 12 ? s - 12 : 12 - s) * 2;
        r += add;
        g += add;
        b += add;
      }
      if (bathing && y >= st.yl[x]) {
        const d = y - st.yl[x];
        r = (r * 176 + br * 40) >> 8;
        g = (g * 176 + bg * 40) >> 8;
        b = (b * 176 + bb * 40) >> 8;
        if (d < 2) {
          r += 40;
          g += 40;
          b += 40;
        }
      }
      const l = (lr * LC[x]) >> 8;
      r = (r * l) >> 8;
      g = (g * l) >> 8;
      b = (b * l) >> 8;
      r = (r * 236) >> 8;
      g = (g * 236) >> 8;
      b = (b * 236) >> 8;
      OUT[q] = r > 255 ? 255 : r;
      OUT[q + 1] = g > 255 ? 255 : g;
      OUT[q + 2] = b > 255 ? 255 : b;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
  render(st);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const OUT = params.st.OUT;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = (row + x) * 3;
      display.setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
}
