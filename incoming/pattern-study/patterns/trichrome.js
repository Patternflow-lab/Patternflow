// ===== Patternflow pattern =====
// Title:   Trichrome
// Family:  timesplit
// Idea:    Each colour channel shows the same white pieces at a different moment, red now, green a moment ago and blue a moment before that, so a piece that holds still is white and a piece that turns or slides fans out into red, yellow, green, cyan and blue, and now and then the whole set swings half a turn together.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Harris shutter (Robert S. Harris, Kodak), three exposures through red, green and blue filters on one frame
// Round:   430
// ===============================
// @matrix 64x128
// @knobs Restless=-1..1, Lag=0..4, Turn=-1..1, Curl=0..1
//
// Knob 1: Restless. How long the pieces rest between moves, four times longer at -1 and four times shorter at 1, so the picture is a white still life with a coloured move now and then, or never white at all.
// Knob 2: Lag. How far apart the three moments are, none at 0 (everything white), 0.14 s at 2 and 0.4 s at 4, where a moving piece leaves three separate copies.
// Knob 3: Turn. How a move is made: a slide to a new place at -1, a turn about the piece's own centre at 1, and both at 0, so the colours fall into offset copies or into fans.
// Knob 4: Curl. How far each piece is bent, from a shallow 40 degree arc at 0 to a ring with a small gap at 1.

const W = 64;
const H = 128;
const N = 9; // pieces
const HIST = 4; // moves each piece remembers

// sizes in 1/16 LED: half the arc's length and half its thickness
const LEN = [368, 304, 240, 208, 176, 144, 128, 96, 80];
const RAD = [29, 35, 42, 26, 48, 32, 54, 38, 26];

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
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

// 256 * 4^(-i/64) for i = -128..128, by integer steps so the twin builds the same table
const EXP = new Int32Array(257);
{
  let v = 1 << 24; // i = 0, Q24
  EXP[128] = 256;
  let up = v;
  let dn = v;
  for (let i = 1; i <= 128; i++) {
    up = Math.floor((up * 67001) / 65536); // times 4^(1/64) = 1.02190
    dn = Math.floor((dn * 65536) / 67001);
    EXP[128 - i] = (up >> 16) | 0;
    EXP[128 + i] = (dn >> 16) | 0;
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a draw in lo..hi: rndSmall for spans up to 65536, rndBig for spans of microseconds (to 4096 us)
const rndSmall = (lo, hi) => lo + (((rnd32() >>> 16) * (hi - lo)) >>> 16);
const rndBig = (lo, hi) => lo + (((rnd32() >>> 16) * ((hi - lo) >>> 12)) >>> 4);

function newState() {
  const st = {
    t: 0,
    x: new Int32Array(N),
    y: new Int32Array(N),
    a: new Int32Array(N),
    // the moves, HIST per piece, oldest first
    m0: new Uint32Array(N * HIST),
    md: new Int32Array(N * HIST),
    ma: new Int32Array(N * HIST),
    mda: new Int32Array(N * HIST),
    mx: new Int32Array(N * HIST),
    my: new Int32Array(N * HIST),
    mdx: new Int32Array(N * HIST),
    mdy: new Int32Array(N * HIST),
    morb: new Uint8Array(N * HIST),
    mn: new Uint8Array(N),
    next: new Uint32Array(N),
    gust: 0,
    w1: 0,
    w2: 0,
    warm: false,
    k1: 0,
    lag: 140000,
    k3: 0,
    k4: 246,
  };
  for (let i = 0; i < N; i++) {
    const [x, y] = place(st, i, i);
    st.x[i] = x;
    st.y[i] = y;
    st.a[i] = rnd32() >>> 16;
    st.next[i] = rndBig(0, 2000000);
  }
  st.gust = 30000000 + rndBig(0, 30000000);
  return st;
}

// a spot for piece i, the farthest of three from the pieces before `upto`
function place(st, i, upto) {
  let bx = 0;
  let by = 0;
  let bd = -1;
  for (let c = 0; c < 3; c++) {
    const x = rndSmall(160, 864);
    const y = rndSmall(192, 1856);
    let d = 1 << 30;
    for (let j = 0; j < upto; j++) {
      if (j === i) continue;
      const [jx, jy] = endOf(st, j);
      const dx = (x - jx) >> 2;
      const dy = (y - jy) >> 2;
      const q = dx * dx + dy * dy;
      if (q < d) d = q;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  return [bx, by];
}

// where piece j will stand once its moves are done
function endOf(st, j) {
  const n = st.mn[j];
  if (n === 0) return [st.x[j], st.y[j]];
  const k = j * HIST + n - 1;
  if (st.morb[k]) return [W * 16 - st.mx[k], H * 16 - st.my[k]];
  return [st.mx[k] + st.mdx[k], st.my[k] + st.mdy[k]];
}

function pushMove(st, i, t0, dur, da, dx, dy, orb) {
  const s = stateAt(st, i, t0);
  let n = st.mn[i];
  if (n === HIST) {
    // the oldest move is long over: fold it into the base pose
    const k = i * HIST;
    const e = poseAfter(st, k);
    st.x[i] = e[0];
    st.y[i] = e[1];
    st.a[i] = e[2];
    for (let h = 0; h < HIST - 1; h++) {
      const a = k + h;
      const b = a + 1;
      st.m0[a] = st.m0[b];
      st.md[a] = st.md[b];
      st.ma[a] = st.ma[b];
      st.mda[a] = st.mda[b];
      st.mx[a] = st.mx[b];
      st.my[a] = st.my[b];
      st.mdx[a] = st.mdx[b];
      st.mdy[a] = st.mdy[b];
      st.morb[a] = st.morb[b];
    }
    n = HIST - 1;
  }
  const k = i * HIST + n;
  st.m0[k] = t0;
  st.md[k] = dur;
  st.ma[k] = s[2];
  st.mda[k] = da;
  st.mx[k] = s[0];
  st.my[k] = s[1];
  st.mdx[k] = dx;
  st.mdy[k] = dy;
  st.morb[k] = orb;
  st.mn[i] = n + 1;
}

function poseAfter(st, k) {
  if (st.morb[k]) return [W * 16 - st.mx[k], H * 16 - st.my[k], (st.ma[k] + st.mda[k]) | 0];
  return [st.mx[k] + st.mdx[k], st.my[k] + st.mdy[k], (st.ma[k] + st.mda[k]) | 0];
}

const POSE = [0, 0, 0];

// piece i's centre (1/16 LED) and angle (1/65536 turn) at time t (µs, wrapping)
function stateAt(st, i, t) {
  let x = st.x[i];
  let y = st.y[i];
  let a = st.a[i];
  const n = st.mn[i];
  for (let h = 0; h < n; h++) {
    const k = i * HIST + h;
    const dt = (t - st.m0[k]) | 0;
    if (dt < 0) break;
    const dur = st.md[k];
    let e = 4096;
    if (dt < dur) {
      const u = ((dt << 8) / (dur >> 4)) | 0; // Q12
      e = (((u * u) >> 12) * (12288 - 2 * u)) >> 12;
    }
    a = (st.ma[k] + ((st.mda[k] * e) >> 12)) | 0;
    if (st.morb[k]) {
      // the whole set turns half a turn about the panel's centre
      const ph = (st.mda[k] * e) >> 18; // the same half turn, in 1/1024 turn
      const c = SIN[(ph + 256) & 1023];
      const s = SIN[ph & 1023];
      const rx = st.mx[k] - W * 8;
      const ry = st.my[k] - H * 8;
      x = W * 8 + ((rx * c - ry * s) >> 14);
      y = H * 8 + ((rx * s + ry * c) >> 14);
    } else {
      x = st.mx[k] + ((st.mdx[k] * e) >> 12);
      y = st.my[k] + ((st.mdy[k] * e) >> 12);
    }
  }
  POSE[0] = x;
  POSE[1] = y;
  POSE[2] = a;
  return POSE;
}

function busyUntil(st, i) {
  const n = st.mn[i];
  if (n === 0) return st.t;
  const k = i * HIST + n - 1;
  return (st.m0[k] + st.md[k]) >>> 0;
}

function step(st, us) {
  st.t = (st.t + us) >>> 0;
  const t = st.t;
  st.w1 = (st.w1 + Math.imul(us, 91)) >>> 0; // a 47 s wave
  st.w2 = (st.w2 + Math.imul(us, 52)) >>> 0; // an 83 s wave
  const weather = ((SIN[st.w1 >>> 22] * 18) >> 14) + ((SIN[st.w2 >>> 22] * 12) >> 14);
  const wT = (4096 + st.k3) >> 1; // the share of a move that turns, Q12
  const wS = 4096 - wT;
  // a gust: the whole set swings half a turn about the centre together
  if (((t - st.gust) | 0) >= 0) {
    const dir = rnd32() & 1 ? 32768 : -32768;
    for (let i = 0; i < N; i++) {
      pushMove(st, i, t, 2600000, dir, 0, 0, 1);
      st.next[i] = (t + 2600000 + 2500000 + rndBig(0, 2500000)) >>> 0;
    }
    st.gust = (t + 40000000 + rndBig(0, 50000000)) >>> 0;
    return;
  }
  for (let i = 0; i < N; i++) {
    if (((t - st.next[i]) | 0) < 0) continue;
    if (((t - busyUntil(st, i)) | 0) < 0) continue;
    const dur = rndBig(700000, 2200000);
    const r = rnd32();
    const turn = (8000 + ((r >>> 16) * 40000 >>> 16)) * (r & 1 ? 1 : -1);
    const [tx, ty] = place(st, i, N);
    const s = stateAt(st, i, t);
    const dx = ((tx - s[0]) * wS) >> 12;
    const dy = ((ty - s[1]) * wS) >> 12;
    const da = (turn * wT) >> 12;
    pushMove(st, i, t, dur, da, dx, dy, 0);
    let ri = 128 + (st.k1 >> 6) + weather; // 128 is "as long as drawn"
    if (ri < 0) ri = 0;
    if (ri > 256) ri = 256;
    const rest = (rndBig(300000, 2600000) >> 8) * EXP[ri];
    st.next[i] = (t + dur + rest) >>> 0;
  }
}

export function setup(params) {
  params.st = newState();
}

const R = new Uint8Array(W * H);
const G = new Uint8Array(W * H);
const B = new Uint8Array(W * H);

// stamp one piece at pose (x, y, a) into channel buffer buf
function stamp(buf, x, y, a, len, rad, curl) {
  // alpha: half the arc's angle in Q12 radians, 0.35 to 2.8
  const alpha = 1434 + ((curl * 10035) >> 12);
  const rho = ((len << 12) / alpha) | 0; // circle radius, 1/16 LED
  const ai = (alpha * 163) >> 12; // in 1/1024 turn
  const S = SIN[ai & 1023];
  const C = SIN[(ai + 256) & 1023];
  const cy = ((((rho * S) >> 14) << 12) / alpha) | 0; // centroid to circle centre
  // the right end of the arc, relative to the circle centre
  const ex = (rho * S) >> 14;
  const ey = -((rho * C) >> 14);
  const at = (a >> 6) & 1023;
  const ca = SIN[(at + 256) & 1023];
  const sa = SIN[at];
  // the circle centre in panel coordinates (rotate (0, cy) by a)
  const ccx = x - ((cy * sa) >> 14);
  const ccy = y + ((cy * ca) >> 14);
  // the box round nine points along the arc
  let bx0 = 1 << 20;
  let bx1 = -(1 << 20);
  let by0 = 1 << 20;
  let by1 = -(1 << 20);
  for (let j = 0; j <= 8; j++) {
    const ph = (-ai + ((ai * j) >> 2)) & 1023;
    const lx = (rho * SIN[ph]) >> 14;
    const ly = -((rho * SIN[(ph + 256) & 1023]) >> 14);
    const px = ccx + ((lx * ca - ly * sa) >> 14);
    const py = ccy + ((lx * sa + ly * ca) >> 14);
    if (px < bx0) bx0 = px;
    if (px > bx1) bx1 = px;
    if (py < by0) by0 = py;
    if (py > by1) by1 = py;
  }
  const pad = rad + 24;
  let x0 = (bx0 - pad) >> 4;
  let x1 = (bx1 + pad) >> 4;
  let y0 = (by0 - pad) >> 4;
  let y1 = (by1 + pad) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const rin = rho - rad - 8;
  const rin2 = rin > 0 ? rin * rin : -1;
  const rout2 = (rho + rad + 8) * (rho + rad + 8);
  const fin = rho - rad + 8;
  const fin2 = fin > 0 ? fin * fin : 0;
  const fout2 = (rho + rad - 8) * (rho + rad - 8);
  const cap2 = (rad + 8) * (rad + 8);
  const capf2 = rad > 8 ? (rad - 8) * (rad - 8) : 0;
  for (let py = y0; py <= y1; py++) {
    const dy = py * 16 + 8 - ccy;
    for (let px = x0; px <= x1; px++) {
      const dx = px * 16 + 8 - ccx;
      // into the piece's frame: circle centre at the origin, the arc's middle straight down
      const qx = (dx * ca + dy * sa) >> 14;
      const qy = (dy * ca - dx * sa) >> 14;
      const ax = qx < 0 ? -qx : qx;
      let cov;
      if (S * qy + C * ax <= 0) {
        // within the arc's angle: the distance to the circle
        const r2 = ax * ax + qy * qy;
        if (r2 > rout2 || r2 < rin2) continue;
        if (r2 >= fin2 && r2 <= fout2) cov = 255;
        else {
          let d = isqrt(r2) - rho;
          if (d < 0) d = -d;
          cov = (rad + 8 - d) << 4;
        }
      } else {
        // past an end: the distance to the end
        const ux = ax - ex;
        const uy = qy - ey;
        const d2 = ux * ux + uy * uy;
        if (d2 > cap2) continue;
        if (d2 <= capf2) cov = 255;
        else cov = (rad + 8 - isqrt(d2)) << 4;
      }
      if (cov <= 0) continue;
      if (cov > 255) cov = 255;
      const p = py * W + px;
      if (buf[p] < cov) buf[p] = cov;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  const k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  const a2 = (k2 * 15000) >> 12;
  st.lag = ((k2 >> 4) * (40000 + a2)) >> 8;
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
  let us = Math.round(dt * 1e6);
  if (us > 50000) us = 50000;
  if (!st.warm) {
    st.warm = true;
    for (let k = 0; k < 600; k++) step(st, 33333);
  }
  step(st, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  R.fill(0);
  G.fill(0);
  B.fill(0);
  const t = st.t;
  const t1 = (t - st.lag) >>> 0;
  const t2 = (t - 2 * st.lag) >>> 0;
  for (let i = 0; i < N; i++) {
    let s = stateAt(st, i, t);
    stamp(R, s[0], s[1], s[2], LEN[i], RAD[i], st.k4);
    s = stateAt(st, i, t1);
    stamp(G, s[0], s[1], s[2], LEN[i], RAD[i], st.k4);
    s = stateAt(st, i, t2);
    stamp(B, s[0], s[1], s[2], LEN[i], RAD[i], st.k4);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      display.setPixel(x, y, R[p], G[p], B[p]);
    }
}
