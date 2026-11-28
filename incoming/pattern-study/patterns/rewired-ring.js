// ===== Patternflow pattern =====
// Title:   Rewired Ring
// Family:  smallworld
// Idea:    DRAFT
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: DRAFT
// Round:   279
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Spread=0.5..4, Rewiring=-1..1, Immunity=-1..1
//
// Knob 1: DRAFT
// Knob 2: DRAFT
// Knob 3: DRAFT
// Knob 4: DRAFT

const W = 64, H = 128;
const { floor, round, sqrt, exp, sin, cos, min, max, abs, pow, ceil, PI } = Math;
const random = () => Math.random();
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the network ----
const N = 56, KN = 2, E = N * KN;     // nodes, lattice reach each side, lattice edges
const DT = 0.05;                      // model step, s
const TI = 2.4;                       // mean time infected, s
const TRAVEL = 0.4;                   // s a spark takes along a chord
const PRE = 60;                       // s run before the first frame
const NMIN = 9, SEED = 2.5;           // below NMIN infected, strangers arrive up to SEED times a second
const EPS = 0.004;                    // spontaneous infection, per susceptible node per s

// ---- the ring on the panel: a squared-off ellipse that slowly breathes, nodes at equal arc length ----
const CX = 31.5, CY = 63.5, RA0 = 25, RB0 = 55;
const NT = 720;
const tx = new Float32Array(NT + 1), ty = new Float32Array(NT + 1), tl = new Float32Array(NT + 1);
const nx = new Float32Array(N), ny = new Float32Array(N);
const G = { a: RA0, b: RB0, sn: 2.7 };
let RING = 0;
const sp = (v, e) => (v < 0 ? -pow(-v, e) : pow(v, e));
function geometry(S) {
  const t = S.gt, ph = S.gph;
  G.a = RA0 + 1.6 * sin((TAU * t) / 97 + ph[0]);
  G.b = RB0 + 2.2 * sin((TAU * t) / 131 + ph[1]);
  G.sn = 2.7 + 0.5 * sin((TAU * t) / 71 + ph[2]);
  const p2 = (TAU * t) / 163 + ph[3], p3 = -(TAU * t) / 113 + ph[4];
  const l2 = 0.035 + 0.01 * sin((TAU * t) / 59 + ph[5]), l3 = 0.03 + 0.008 * sin((TAU * t) / 83 + ph[6]);
  const e = 2 / G.sn;
  for (let m = 0; m <= NT; m++) {
    const th = -PI / 2 + (TAU * m) / NT;
    const f = 1 + l2 * sin(2 * th + p2) + l3 * sin(3 * th + p3);
    tx[m] = CX + G.a * f * sp(cos(th), e);
    ty[m] = CY + G.b * f * sp(sin(th), e);
    tl[m] = m === 0 ? 0 : tl[m - 1] + Math.hypot(tx[m] - tx[m - 1], ty[m] - ty[m - 1]);
  }
  RING = tl[NT];
  let m = 0;
  for (let i = 0; i < N; i++) {
    const s = ((i + 0.5) * RING) / N;
    while (m < NT - 1 && tl[m + 1] < s) m++;
    const f = (s - tl[m]) / (tl[m + 1] - tl[m]);
    nx[i] = lerp(tx[m], tx[m + 1], f);
    ny[i] = lerp(ty[m], ty[m + 1], f);
  }
}

export function setup(params) {
  const s = {
    st: new Uint8Array(N), tm: new Float32Array(N), tmax: new Float32Array(N),
    vi: new Float32Array(N), vr: new Float32Array(N), age: new Float32Array(N), press: new Float32Array(N),
    hw: new Float32Array(E).fill(1), slotCh: new Array(E).fill(null), ch: [], sparks: [],
    gt: random() * 200, gph: [0, 1, 2, 3, 4, 5, 6, 7, 8].map(() => random() * TAU), hd: 0, k: null, acc: 0, adj: 0, ct: 1, dead: 0, nT: 0, p: 0, TR: 8,
    buf: new Float32Array(W * H * 3), gl: new Float32Array(32 * 64 * 3),
  };
  params.s = s;
}

// ---- chords ----
function curveFor(c, ds) {
  const ax = nx[c.a], ay = ny[c.a], bx = nx[c.b], by = ny[c.b];
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const dx = bx - ax, dy = by - ay, len = sqrt(dx * dx + dy * dy) || 1;
  const px0 = -dy / len, py0 = dx / len;
  const dm = Math.hypot(CX - mx, CY - my);
  const sgn = dm > 0.25 * len ? ((CX - mx) * px0 + (CY - my) * py0 >= 0 ? 1 : -1) : c.side >= 0 ? 1 : -1;
  const ia = 1 / (G.a * 0.9), ib = 1 / (G.b * 0.9);
  // the bulge shrinks until the whole curve stays inside the ring, and the shrinking is eased
  let target = 1;
  for (let tries = 0; tries < 4; tries++) {
    const bulge = len * (0.36 + 0.14 * abs(c.side)) * sgn * target;
    const cx = mx + px0 * bulge, cy = my + py0 * bulge;
    let out = false;
    for (let i = 1; i < 12; i++) {
      const u = i / 12, v = 1 - u;
      const ex = (v * v * ax + 2 * u * v * cx + u * u * bx - CX) * ia, ey = (v * v * ay + 2 * u * v * cy + u * u * by - CY) * ib;
      if (ex * ex + ey * ey > 1) { out = true; break; }
    }
    if (!out) break;
    target *= 0.65;
  }
  c.sc = c.sc === undefined ? target : c.sc + (target - c.sc) * 0.25;
  const bulge = len * (0.36 + 0.14 * abs(c.side)) * sgn * c.sc;
  const cx = mx + px0 * bulge, cy = my + py0 * bulge;
  let L = 0, px = ax, py = ay;
  for (let i = 1; i <= 12; i++) {
    const u = i / 12, v = 1 - u;
    const x = v * v * ax + 2 * u * v * cx + u * u * bx, y = v * v * ay + 2 * u * v * cy + u * u * by;
    L += Math.hypot(x - px, y - py); px = x; py = y;
  }
  const np = max(6, ceil(L / ds)) + 1;
  if (!c.pts || c.pts.length < np * 2) c.pts = new Float32Array(np * 2 + 16);
  const pts = c.pts;
  for (let i = 0; i < np; i++) {
    const u = i / (np - 1), v = 1 - u;
    pts[i * 2] = v * v * ax + 2 * u * v * cx + u * u * bx;
    pts[i * 2 + 1] = v * v * ay + 2 * u * v * cy + u * u * by;
  }
  c.np = np; c.L = L; c.ds = L / (np - 1);
}

function circDist(i, j) { const d = abs(i - j); return min(d, N - d); }

function newChord(S, slot, instant) {
  const i = floor(slot / KN);
  for (let tries = 0; tries < 30; tries++) {
    const j = floor(random() * N);
    if (circDist(i, j) <= KN) continue;
    let dup = false;
    for (const c of S.ch) if (c.alive && ((c.a === i && c.b === j) || (c.a === j && c.b === i))) dup = true;
    if (dup) continue;
    const c = { a: i, b: j, slot, alive: true, w: instant ? 1 : 0, hot: 0, age: instant ? 9 : 0, side: random() * 2 - 1 };
    S.ch.push(c);
    S.slotCh[slot] = c;
    return c;
  }
  return null;
}

function dropChord(S, c, home) {
  c.alive = false;
  if (home && S.slotCh[c.slot] === c) S.slotCh[c.slot] = null;
}

function aliveCount(S) { let n = 0; for (const c of S.ch) if (c.alive) n++; return n; }

function randomSlot(S, wantChord) {
  const list = [];
  for (let s = 0; s < E; s++) if ((S.slotCh[s] !== null) === wantChord) list.push(s);
  return list.length ? list[floor(random() * list.length)] : -1;
}

function rewire(S, dt, instant) {
  const p = S.p, nT = round(p * E);
  const alive = aliveCount(S);
  S.adj -= dt;
  if (alive < nT && (instant || S.adj <= 0)) {
    const s = randomSlot(S, false);
    if (s >= 0) newChord(S, s, instant);
    S.adj = 0.07;
    return;
  }
  if (alive > nT && (instant || S.adj <= 0)) {
    const s = randomSlot(S, true);
    if (s >= 0) dropChord(S, S.slotCh[s], true);
    S.adj = 0.07;
    return;
  }
  S.ct -= dt;
  if (S.ct <= 0 && alive > 0) {
    S.ct = (0.7 + 0.6 * random()) / min(4, alive / 8);
    const s = randomSlot(S, true);
    if (s < 0) return;
    const old = S.slotCh[s];
    if (random() < 0.3 && alive < E) {
      // the lattice breaks somewhere else: this edge goes home, another one rewires
      dropChord(S, old, true);
      const s2 = randomSlot(S, false);
      if (s2 >= 0) newChord(S, s2, false);
    } else {
      dropChord(S, old, false);
      newChord(S, s, false);
    }
  }
}

// ---- the epidemic ----
function infect(S, i) {
  S.st[i] = 1;
  S.tm[i] = TI * (0.75 + 0.5 * random());
  S.tmax[i] = S.tm[i];
}

function step(S, dt) {
  const { st, tm, tmax, press, hw, slotCh, ch } = S;
  const beta = 0.4 + 0.18 * S.k[1];
  S.p = S.pOf(S.k[2]);
  rewire(S, dt, false);
  // fades of the edges
  for (let s = 0; s < E; s++) {
    const tgt = slotCh[s] ? 0 : 1;
    hw[s] += cl(tgt - hw[s], -dt / 1.2, dt / 1.2);
  }
  for (let q = ch.length - 1; q >= 0; q--) {
    const c = ch[q];
    c.age += dt;
    c.hot = max(0, c.hot - dt * 1.1);
    if (c.alive) c.w = min(1, c.w + dt / 0.9);
    else { c.w -= dt / 1.6; if (c.w <= 0) ch.splice(q, 1); }
  }
  // timers
  let nI = 0;
  for (let i = 0; i < N; i++) {
    const s = st[i];
    if (s === 0) continue;
    tm[i] -= dt;
    if (s === 1) {
      if (tm[i] <= 0) { st[i] = 2; tm[i] = S.TR * (0.75 + 0.5 * random()); tmax[i] = tm[i]; }
      else nI++;
    } else if (s === 2) {
      if (tm[i] <= 0) st[i] = 0;
    } else if (tm[i] <= 0) { infect(S, i); nI++; }
    else nI++;
  }
  // lattice pressure
  press.fill(0);
  for (let s = 0; s < E; s++) {
    const w = hw[s];
    if (w < 0.03) continue;
    const a = floor(s / KN), b = (a + (s % KN) + 1) % N;
    if (st[a] === 1 && st[b] === 0) press[b] += w;
    else if (st[b] === 1 && st[a] === 0) press[a] += w;
  }
  // chords carry a spark that arrives TRAVEL seconds later
  for (const c of ch) {
    if (c.w < 0.3) continue;
    const pr = 1 - exp(-beta * 1.4 * c.w * dt);
    if (st[c.a] === 1 && st[c.b] === 0 && random() < pr) { st[c.b] = 3; tm[c.b] = TRAVEL; S.sparks.push({ c, from: 0, t: 0 }); c.hot = 1; }
    else if (st[c.b] === 1 && st[c.a] === 0 && random() < pr) { st[c.a] = 3; tm[c.a] = TRAVEL; S.sparks.push({ c, from: 1, t: 0 }); c.hot = 1; }
  }
  for (let q = S.sparks.length - 1; q >= 0; q--) { const sp = S.sparks[q]; sp.t += dt; if (sp.t >= TRAVEL) S.sparks.splice(q, 1); }
  for (let i = 0; i < N; i++) {
    if (st[i] !== 0) continue;
    const rate = beta * press[i] + EPS;
    if (random() < 1 - exp(-rate * dt)) { infect(S, i); nI++; }
  }
  // it never ends: a stranger arrives more often the fewer are infected
  if (nI < NMIN && random() < dt * SEED * (1 - nI / NMIN)) {
    const cand = [];
    for (let i = 0; i < N; i++) if (st[i] === 0) cand.push(i);
    if (cand.length) infect(S, cand[floor(random() * cand.length)]);
  }
  // what the eye follows
  for (let i = 0; i < N; i++) {
    const wantI = st[i] === 1 ? 1 : 0;
    S.vi[i] += (wantI - S.vi[i]) * (wantI > S.vi[i] ? 1 - exp(-dt / 0.08) : 1 - exp(-dt / 0.35));
    const wantR = st[i] === 2 ? sm(0, 0.45, tm[i] / tmax[i]) * 0.3 + 0.7 * min(1, tm[i] / tmax[i] * 1.2) * 1 : 0;
    S.vr[i] += (st[i] === 2 ? wantR - S.vr[i] : -S.vr[i]) * (1 - exp(-dt / (st[i] === 2 ? 0.2 : 0.3)));
    S.age[i] = st[i] === 1 ? 1 - tm[i] / tmax[i] : S.age[i];
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.pOf = (k) => { const u = cl((k + 1) / 2, 0, 1); return pow(10, -2.4 * (1 - u)) * sm(0.0, 0.08, u); };
  let first = false;
  S.gt += d;
  S.hd = 0.045 * sin((TAU * S.gt) / 173 + S.gph[7]) + 0.03 * sin((TAU * S.gt) / 109 + S.gph[8]);
  geometry(S);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    first = true;
  } else {
    const al = 1 - exp(-d / 0.2);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  S.TR = 4.2 * pow(3.5, cl(S.k[3], -1, 1));
  if (first) {
    S.p = S.pOf(S.k[2]);
    for (let n = 0; n < E; n++) rewire(S, 0, true);
    for (let s = 0; s < E; s++) S.hw[s] = S.slotCh[s] ? 0 : 1;
    for (const c of S.ch) c.w = 1;
    // a few seeds, then the epidemic runs on its own
    for (let i = 0; i < 3; i++) infect(S, floor(random() * N));
    const n = floor(PRE / DT);
    for (let i = 0; i < n; i++) step(S, DT);
    S.sparks.length = 0;
  } else {
    S.acc += d;
    while (S.acc >= DT) { S.acc -= DT; step(S, DT); }
  }
}

// ---- drawing ----
const C = { s: [0, 0, 0], r: [0, 0, 0], q: [0, 0, 0], hot: [0, 0, 0], bg: [0, 0, 0] };
const tmp = [0, 0, 0];
function colours(h) {
  const set = (o, hh, sa, v) => { hsv(hh + h, sa, v, tmp); o[0] = tmp[0] * 255; o[1] = tmp[1] * 255; o[2] = tmp[2] * 255; };
  set(C.s, 0.56, 0.72, 0.62);
  set(C.r, 0.77, 0.70, 0.52);
  set(C.q, 0.47, 0.70, 0.80);
  set(C.hot, 0.93, 0.30, 1.0);
  set(C.bg, 0.64, 0.45, 0.19);
}

function splat(buf, x, y, rad, r, g, b) {
  const x0 = max(0, floor(x - rad)), x1 = min(W - 1, ceil(x + rad)), y0 = max(0, floor(y - rad)), y1 = min(H - 1, ceil(y + rad));
  const r2 = rad * rad;
  for (let py = y0; py <= y1; py++) {
    const dy = py + 0.5 - y;
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const k = 1 - d2 / r2, w = k * k, o = (py * W + px) * 3;
      buf[o] += r * w; buf[o + 1] += g * w; buf[o + 2] += b * w;
    }
  }
}

function disc(buf, x, y, rad, r, g, b) {
  const x0 = max(0, floor(x - rad - 1)), x1 = min(W - 1, ceil(x + rad + 1)), y0 = max(0, floor(y - rad - 1)), y1 = min(H - 1, ceil(y + rad + 1));
  for (let py = y0; py <= y1; py++) {
    const dy = py + 0.5 - y;
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, d = sqrt(dx * dx + dy * dy), w = cl(rad + 0.5 - d, 0, 1);
      if (w <= 0) continue;
      const o = (py * W + px) * 3;
      buf[o] = buf[o] * (1 - w) + r * w; buf[o + 1] = buf[o + 1] * (1 - w) + g * w; buf[o + 2] = buf[o + 2] * (1 - w) + b * w;
    }
  }
}

const nodeCol = new Float32Array(N * 3);
function nodeColours(S) {
  for (let i = 0; i < N; i++) {
    const vr = cl(S.vr[i], 0, 1), vi = cl(S.vi[i], 0, 1), a = S.age[i];
    let r = lerp(C.s[0], C.r[0], vr), g = lerp(C.s[1], C.r[1], vr), b = lerp(C.s[2], C.r[2], vr);
    // infected: white-hot at first, magenta later
    const f = sm(0.0, 0.7, a);
    const hr = lerp(C.hot[0], 255, 0), hg = lerp(C.hot[1], 60, f), hb = lerp(C.hot[2], 190, f);
    const hrr = lerp(C.hot[0], 255, f);
    r = lerp(r, hrr, vi); g = lerp(g, hg, vi); b = lerp(b, hb, vi);
    nodeCol[i * 3] = r; nodeCol[i * 3 + 1] = g; nodeCol[i * 3 + 2] = b;
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  colours(S.k[0] + S.hd);
  nodeColours(S);
  S.frame = (S.frame || 0) + 1;
  let nAlive = 0;
  for (const c of S.ch) if (c.alive) nAlive++;
  const dsp = 0.6 + 0.5 * sm(15, 90, nAlive);
  for (let q = 0; q < S.ch.length; q++) if (!S.ch[q].pts || (S.frame + q) % 3 === 0) curveFor(S.ch[q], dsp);
  const buf = S.buf, gl = S.gl;
  // background: a blue wash, and a soft light round every node
  gl.fill(0);
  for (let i = 0; i < N; i++) {
    const gx = nx[i] / 2, gy = ny[i] / 2, vi = S.vi[i], vr = S.vr[i];
    const amp = 0.09 + 0.20 * vi + 0.12 * vr;
    const cr = nodeCol[i * 3] * amp, cg = nodeCol[i * 3 + 1] * amp, cb = nodeCol[i * 3 + 2] * amp;
    const R = 5;
    const x0 = max(0, floor(gx - R)), x1 = min(31, ceil(gx + R)), y0 = max(0, floor(gy - R)), y1 = min(63, ceil(gy + R));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - gx, dy = y + 0.5 - gy, d2 = (dx * dx + dy * dy) / (R * R);
      if (d2 >= 1) continue;
      const k = (1 - d2) * (1 - d2), o = (y * 32 + x) * 3;
      gl[o] += cr * k; gl[o + 1] += cg * k; gl[o + 2] += cb * k;
    }
  }
  for (let y = 0; y < H; y++) {
    const gy = cl((y + 0.5) / 2 - 0.5, 0, 62.999), iy = floor(gy), fy = gy - iy;
    for (let x = 0; x < W; x++) {
      const gx = cl((x + 0.5) / 2 - 0.5, 0, 30.999), ix = floor(gx), fx = gx - ix;
      const o = (y * W + x) * 3;
      const a = (iy * 32 + ix) * 3, b = a + 3, c = a + 96, d = c + 3;
      for (let k = 0; k < 3; k++) {
        const v = (gl[a + k] * (1 - fx) + gl[b + k] * fx) * (1 - fy) + (gl[c + k] * (1 - fx) + gl[d + k] * fx) * fy;
        buf[o + k] = C.bg[k] + v;
      }
    }
  }
  // the lattice band, thinner where its edges have been rewired
  const bw = new Float32Array(N);
  const per = KN * (KN + 1) / 2;
  for (let s = 0; s < E; s++) {
    const a = floor(s / KN), d = (s % KN) + 1, w = S.hw[s];
    for (let t = 0; t < d; t++) bw[(a + t) % N] += w / per;
  }
  const ds = RING / N;
  for (let m = 0; m < NT; m++) {
    const q = tl[m] / ds - 0.5, i0 = floor(q), f = q - i0, ia = (i0 + N) % N, ib = (i0 + 1 + N) % N;
    const w = bw[ia] * (1 - f) + bw[ib] * f;
    if (w < 0.02) continue;
    const vi = S.vi[ia] * (1 - f) + S.vi[ib] * f;
    const amp = w * (0.40 + 0.50 * vi) * 0.56;
    const r = (nodeCol[ia * 3] * (1 - f) + nodeCol[ib * 3] * f) * amp;
    const g = (nodeCol[ia * 3 + 1] * (1 - f) + nodeCol[ib * 3 + 1] * f) * amp;
    const b = (nodeCol[ia * 3 + 2] * (1 - f) + nodeCol[ib * 3 + 2] * f) * amp;
    splat(buf, tx[m], ty[m], 2.4, r, g, b);
  }
  // chords
  const quiet = 0.55 / (1 + nAlive / 13), gain = 0.3 + 0.7 / (1 + nAlive / 12);
  for (const c of S.ch) {
    const ea = S.vi[c.a], eb = S.vi[c.b], ca = c.a * 3, cb = c.b * 3, np = c.np, pts = c.pts, w = c.w;
    const flash = max(0, 1 - c.age / 1.4) * (c.alive ? 1 : 0);
    const stepAmp = c.ds / 2.13;
    for (let j = 0; j < np; j++) {
      const u = j / (np - 1);
      const act = cl(max(ea * (1 - u) * (1 - u) + eb * u * u, c.hot * 0.9), 0, 1);
      const amp = (quiet + gain * act + 0.8 * flash) * w * stepAmp;
      let r = lerp(C.q[0], C.hot[0] * 0.6 + 255 * 0.4, act), g = lerp(C.q[1], 120, act), b = lerp(C.q[2], 230, act);
      r = lerp(r, 255, flash * 0.5); g = lerp(g, 255, flash * 0.5); b = lerp(b, 255, flash * 0.5);
      // pull towards the end colour on that side
      const e = u < 0.5 ? ca : cb, ue = u < 0.5 ? 1 - 2 * u : 2 * u - 1;
      const mix = act * ue * 0.0;
      splat(buf, pts[j * 2], pts[j * 2 + 1], 2.0, (r + (nodeCol[e] - r) * mix) * amp, (g + (nodeCol[e + 1] - g) * mix) * amp, (b + (nodeCol[e + 2] - b) * mix) * amp);
    }
  }
  // sparks on the chords
  for (const sp of S.sparks) {
    const c = sp.c, u = sp.t / TRAVEL;
    for (let tail = 0; tail < 6; tail++) {
      const uu = max(0, u - tail * 0.02), pos = (sp.from === 0 ? uu : 1 - uu) * (c.np - 1);
      const j = cl(round(pos), 0, c.np - 1);
      const k = 1 - tail / 6;
      splat(buf, c.pts[j * 2], c.pts[j * 2 + 1], 2.6, 255 * k * 0.8, 230 * k * 0.8, 255 * k * 0.8);
    }
  }
  // nodes, with a halo while they burn
  for (let i = 0; i < N; i++) {
    const vi = S.vi[i];
    if (vi > 0.02) splat(buf, nx[i], ny[i], 3.8, nodeCol[i * 3] * 0.22 * vi, nodeCol[i * 3 + 1] * 0.22 * vi, nodeCol[i * 3 + 2] * 0.22 * vi);
  }
  for (let i = 0; i < N; i++) disc(buf, nx[i], ny[i], 1.85, nodeCol[i * 3], nodeCol[i * 3 + 1], nodeCol[i * 3 + 2]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      let r = buf[o], g = buf[o + 1], b = buf[o + 2];
      if (r > 190) r = 190 + 65 * (1 - exp(-(r - 190) / 65));
      if (g > 190) g = 190 + 65 * (1 - exp(-(g - 190) / 65));
      if (b > 190) b = 190 + 65 * (1 - exp(-(b - 190) / 65));
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
