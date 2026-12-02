// ===== Patternflow pattern =====
// Title:   Skip List
// Family:  skiplist
// Idea:    A skip list runs down the whole tall panel as the real structure: keys as rounded blocks in sorted order down the rows, each with a tower of lanes grown by coin flips, every lane a chain of bridges joining the nodes at least that tall, so the upper lanes are express lanes. A cream probe enters at the top of the highest lane, runs each lane to the last key short of its target, steps down a lane and runs on until it lands on the bottom lane at the target, while cool inserts toss their coins lane by lane and warm deletes fold from the top down and close the chain behind them.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the skip list, a probabilistic stand-in for the balanced tree in which every node gets a height by repeated coin flips (height k with probability p to the k) and each level is a linked list of the nodes at least that tall (William Pugh, "Skip Lists: A Probabilistic Alternative to Balanced Trees", Communications of the ACM, 1990), from memory; search, insert and delete are Pugh's own walks, the top level is his MaxLevel = log base 1/p of N, and the keys are drawn by rank so they stay evenly spaced
// Round:   316
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Tempo=0.5..4, Height=-1..1, Size=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together with its brightness kept. At 0 the ground is ink-violet, the blocks run from slate-lilac in the bottom lane through mauve and rose to amber in the top lane, the search probe is cream, an insert is cool cyan and a delete is warm coral.
// Knob 2: Tempo. 0.5 to 4, opening at 2. How fast it all works: the probe runs 32 LED a second at 0.5, 70 at 2 and 120 at 4, a coin flip takes 1.1 s at 0.5 and 0.28 s at 2, and a second search probe runs beside the first from 2.7 up. The first frame is already twenty model seconds into the work, so the setting shows at once.
// Knob 3: Height. -1 to 1, opening at 0. The chance p that a tower grows one more lane: 0.15 at -1, 0.5 at 0, 0.72 at 1. Low, the list is nearly flat, four lanes wide and almost every node stands one block high; at 0 there are six lanes and a node in two stands taller than one; high, eight narrow lanes and towers of four or five. The lane count follows Pugh's MaxLevel, so the lanes widen or narrow as it turns, and the towers are re-tossed one by one to fit the new p.
// Knob 4: Size. -1 to 1, opening at 0.06. How many keys the list holds, 12 at -1, 21 at 0.06, 29 at 1. Inserts and deletes keep it within two of that, and a change of size is carried out at once as a quick run of inserts or deletes with every block sliding to its new row.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, log, pow, min, max, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const MAXL = 8;          // lanes the panel can hold
const YH = 2.8;          // centre row of the head bar and (from the bottom) of the nil bar
const INK = [22, 16, 40];
const RAMP = [[132, 136, 204], [176, 138, 206], [214, 136, 162], [224, 174, 104]];
const RU = [0, 0.38, 0.68, 1];
const PROBE = [[252, 240, 212], [112, 204, 228], [240, 118, 90]]; // search, insert, delete

// ---- colours, turned round the wheel by Hue with brightness kept ------------------
let rr = 0, rg = 0, rb = 0, m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
function rot(v) {
  rr = cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255);
  rg = cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255);
  rb = cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255);
  return [rr, rg, rb];
}
let cInk = INK, cRamp = RAMP, cProbe = PROBE;
function buildColours(h) {
  setHue(h);
  cInk = rot(INK);
  cRamp = RAMP.map(rot);
  cProbe = PROBE.map(rot);
}
let lr = 0, lg = 0, lb = 0;
function rampCol(u) {
  u = cl(u, 0, 1);
  let i = 0;
  while (i < 2 && u > RU[i + 1]) i++;
  const f = (u - RU[i]) / (RU[i + 1] - RU[i]);
  const a = cRamp[i], b = cRamp[i + 1];
  lr = a[0] + (b[0] - a[0]) * f;
  lg = a[1] + (b[1] - a[1]) * f;
  lb = a[2] + (b[2] - a[2]) * f;
}

// ---- the knobs ------------------------------------------------------------------
function knobSet(kv) {
  const k3 = cl(kv[2], -1, 1);
  return {
    hue: cl(kv[0], 0, 1),
    tempo: cl(kv[1], 0.5, 4),
    p: k3 < 0 ? 0.5 + 0.35 * k3 : 0.5 + 0.22 * k3,
    size: round(20.5 + 8.5 * cl(kv[3], -1, 1)),
  };
}

// ---- nodes and the list -----------------------------------------------------------
function newNode(st) {
  return { id: st.nid++, y: 0, vy: 0, ty: 0, sc: 0, lh: 1, p: new Float32Array(MAXL), hit: new Float32Array(MAXL), hk: 0, fl: 0, pin: 0, busy: false };
}
function relayout(st) {
  const L = st.list, n = L.length;
  const s = (H - 2 * YH) / (n + 1);
  st.s = s;
  for (let i = 0; i < n; i++) L[i].ty = YH + (i + 1) * s;
  st.hht = cl(0.36 * s, 1.3, 2.75);
}
function toss(st) {
  let h = 1;
  while (h < st.lc && Math.random() < st.p) h++;
  return h;
}
// the lane's centre column; the bridges and trails sit on it
function laneX(st, l) {
  const c = 0.5 * (st.e[l] + st.e[l + 1]);
  return st.settled ? round(c) : c;
}

// a path as Pugh walks it: from the head at the top lane, along each lane while the next key is short of the target,
// down a lane at the last node reached, and at the bottom the target itself (a search) or its predecessor (an insert)
function makePath(st, tgt, incl) {
  const L = st.list, top = st.lc - 1;
  const wp = [{ l: top, n: st.head }];
  let cur = -1;
  for (let l = top; l >= 0; l--) {
    for (let j = cur + 1; j < tgt; j++) {
      const q = L[j];
      if (q.lh > l && !q.busy) { cur = j; wp.push({ l, n: q }); }
    }
    if (l > 0) wp.push({ l: l - 1, n: cur < 0 ? st.head : L[cur] });
  }
  if (incl) wp.push({ l: 0, n: L[tgt] });
  return wp;
}
function launch(st, wp, kind) {
  const pr = { wp, seg: 0, f: 0, kind, tEnd: new Float32Array(wp.length), done: false, doneAt: 0 };
  for (const w of wp) w.n.pin++;
  st.probes.push(pr);
  return pr;
}
function stepProbe(st, pr, dt, v) {
  if (pr.done) return;
  const wp = pr.wp;
  let rem = v * dt;
  while (rem > 0 && pr.seg < wp.length - 1) {
    const a = wp[pr.seg], b = wp[pr.seg + 1];
    const len = abs(laneX(st, b.l) - laneX(st, a.l)) + abs(b.n.y - a.n.y);
    const left = (1 - pr.f) * len;
    if (left <= rem) {
      rem -= left;
      pr.f = 0;
      pr.tEnd[pr.seg] = st.t;
      pr.seg++;
      b.n.hit[b.l] = 1;
      b.n.hk = pr.kind;
    } else {
      pr.f += rem / max(len, 1e-3);
      rem = 0;
    }
  }
  if (pr.seg >= wp.length - 1) {
    pr.done = true;
    pr.doneAt = st.t;
    for (const w of wp) w.n.pin--;
  }
}

// the nearest members of a lane either side of the node at index i (not counting it)
function neighbours(st, i, l) {
  const L = st.list;
  let a = st.head, b = st.tail;
  for (let j = i - 1; j >= 0; j--) if (L[j].lh > l) { a = L[j]; break; }
  for (let j = i + 1; j < L.length; j++) if (L[j].lh > l) { b = L[j]; break; }
  return [a, b];
}
// mode 1: a lane takes a node in, the two new links light outward from it; mode 0: a lane lets one go and the chain closes
function spliceFx(st, q, l) {
  const [a, b] = neighbours(st, st.list.indexOf(q), l);
  st.fx.push({ l, n1: a, n2: q, mode: 1, k: 1, t: 0 });
  st.fx.push({ l, n1: b, n2: q, mode: 1, k: 1, t: 0 });
}
function joinFx(st, q, l, i, k) {
  const [a, b] = neighbours(st, i, l);
  st.fx.push({ l, n1: a, n2: b, mode: 0, k, t: 0 });
}

// ---- the work: searches in the reader slots, inserts / deletes / re-tosses in the writer slot ------
function pickFree(st, mustBeIdle) {
  const L = st.list, n = L.length;
  for (let tries = 0; tries < 14; tries++) {
    const i = floor(Math.random() * n);
    const q = L[i];
    if (!q.busy && (!mustBeIdle || q.pin === 0)) return i;
  }
  return -1;
}
function beginSearch(st) {
  const i = pickFree(st, false);
  if (i < 0) return;
  const pr = launch(st, makePath(st, i, true), 0);
  st.readers.push({ pr, q: st.list[i] });
}
function beginInsert(st, fast) {
  const g = floor(Math.random() * (st.list.length + 1));
  const op = { kind: 1, ph: 0, tm: 0, k: 1, node: null, slot: null, pr: null };
  if (fast) doInsert(st, op, g);
  else op.pr = launch(st, makePath(st, g, false), 1);
  st.wop = op;
}
function doInsert(st, op, idx) {
  const q = newNode(st);
  st.list.splice(idx, 0, q);
  relayout(st);
  q.y = q.ty;
  q.busy = true;
  op.node = q;
  op.ph = 1;
  op.tm = op.pr ? 0.25 : 0.05;
  spliceFx(st, q, 0);
}
function beginDelete(st, fast) {
  const i = pickFree(st, true);
  if (i < 0) return false;
  const q = st.list[i];
  const op = { kind: 2, ph: 0, tm: 0, node: q, pr: null };
  if (!fast) op.pr = launch(st, makePath(st, i, true), 2);
  else op.ph = 1;
  q.busy = true;
  st.wop = op;
  return true;
}
function beginRetoss(st, q, goal) {
  q.busy = true;
  st.wop = { kind: 3, ph: 1, tm: 0.05, node: q, goal };
}
function heightGap(st) {
  const L = st.list, n = L.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += L[i].lh;
  const p = st.p;
  const want = (1 - pow(p, st.lc)) / (1 - p);
  const tol = sqrt(p) / (1 - p) / sqrt(n) * 1.1 + 0.06;
  const d = sum / n - want;
  return abs(d) > tol ? d : 0;
}
function startWriter(st) {
  const L = st.list, n = L.length;
  for (let i = 0; i < n; i++) {
    const q = L[i];
    if (q.lh > st.lc && !q.busy && q.pin === 0) { beginRetoss(st, q, st.lc); st.quick = true; return; }
  }
  if (n < st.N - 2) { beginInsert(st, true); st.quick = true; return; }
  if (n > st.N + 2 && n > 7 && beginDelete(st, true)) { st.quick = true; return; }
  const gap = heightGap(st);
  if (gap !== 0) {
    for (let tries = 0; tries < 24; tries++) {
      const i = pickFree(st, true);
      if (i < 0) break;
      const q = L[i];
      const g = toss(st);
      if ((gap < 0 && g > q.lh) || (gap > 0 && g < q.lh)) { beginRetoss(st, q, g); st.quick = true; return; }
    }
  }
  st.quick = false;
  const pIns = cl(0.5 + 0.12 * (st.N - n), 0.12, 0.88);
  if (Math.random() < pIns || n <= 7) beginInsert(st, false);
  else if (!beginDelete(st, false)) beginInsert(st, false);
}
function endWriter(st) {
  st.wop = null;
  st.wwait = (st.quick ? 0.08 : 0.25 + 0.55 * Math.random()) / st.T;
}
function stepWriter(st, dt) {
  const op = st.wop;
  const T = st.T;
  const fs = max(0.1, 0.55 / T);
  if (op.ph === 0) {
    if (!op.pr.done) return;
    if (op.kind === 1) {
      const pred = op.pr.wp[op.pr.wp.length - 1].n;
      doInsert(st, op, pred === st.head ? 0 : st.list.indexOf(pred) + 1);
    } else {
      op.ph = 1;
      op.tm = 0.3;
    }
    return;
  }
  op.tm -= dt;
  if (op.tm > 0) return;
  const q = op.node;
  if (op.kind === 1) {
    if (op.ph === 1) {
      if (op.k >= st.lc) { q.busy = false; endWriter(st); return; }
      if (!op.slot) {
        op.slot = { n: q, l: op.k, t: 0, res: 0, tr: 0 };
        st.slots.push(op.slot);
        op.tm = fs;
      } else if (Math.random() < st.p) {
        op.slot.res = 1;
        q.lh = op.k + 1;
        spliceFx(st, q, op.k);
        op.k++;
        op.slot = null;
        op.tm = fs * 0.3;
      } else {
        op.slot.res = 2;
        op.slot = null;
        op.ph = 2;
        op.tm = 0.5;
      }
    } else {
      q.busy = false;
      endWriter(st);
    }
  } else if (op.kind === 2) {
    const fold = max(0.08, 0.38 / T);
    const i = st.list.indexOf(q);
    const l = q.lh - 1;
    q.lh = l;
    joinFx(st, q, l, i, 2);
    if (l <= 0) {
      st.list.splice(i, 1);
      relayout(st);
      q.ty = q.y;
      st.ghosts.push(q);
      q.busy = false;
      endWriter(st);
    } else op.tm = fold;
  } else {
    const fold = max(0.07, 0.3 / T);
    if (q.lh === op.goal) { q.busy = false; endWriter(st); return; }
    const i = st.list.indexOf(q);
    if (q.lh < op.goal) { q.lh++; spliceFx(st, q, q.lh - 1); } else { q.lh--; joinFx(st, q, q.lh, i, 2); }
    op.tm = fold;
  }
}

// ---- one step of the model ----------------------------------------------------------------
function step(st, dt) {
  const kn = st.kn;
  st.t += dt;
  st.p = kn.p;
  st.N = kn.size;
  st.T += (kn.tempo - st.T) * (1 - exp(-dt / 0.3));
  const T = st.T;
  st.wt += dt * (0.25 + 0.12 * T);

  // lanes: Pugh's MaxLevel, log base 1/p of N, plus two for the head room
  const lcf = log(max(st.N, 2)) / log(1 / st.p) + 2.0;
  if (abs(lcf - st.lc) > 0.65) st.lc = cl(round(lcf), 4, MAXL);
  const ea = 1 - exp(-dt / 0.35);
  st.lcs += (st.lc - st.lcs) * ea;
  let settled = true;
  for (let l = 0; l <= MAXL; l++) {
    const tg = l <= st.lc ? round((l * W) / st.lc) : W;
    const d = tg - st.e[l];
    if (abs(d) < 0.03) st.e[l] = tg;
    else { st.e[l] += d * ea; settled = false; }
  }
  st.settled = settled;

  // springs and eases
  const sub = dt > 0.04 ? 2 : 1;
  const sd = dt / sub;
  const all = st.list;
  for (let s = 0; s < sub; s++) {
    for (let i = 0; i < all.length; i++) {
      const q = all[i];
      q.vy += (70 * (q.ty - q.y) - 16 * q.vy) * sd;
      q.y += q.vy * sd;
    }
    for (let i = 0; i < st.ghosts.length; i++) {
      const q = st.ghosts[i];
      q.vy += (70 * (q.ty - q.y) - 16 * q.vy) * sd;
      q.y += q.vy * sd;
    }
  }
  const pa = 1 - exp(-dt / 0.09), pd = 1 - exp(-dt / 0.2), sa = 1 - exp(-dt / 0.13);
  const upd = (q, live, special) => {
    if (special) q.lh = st.lc;
    for (let l = 0; l < MAXL; l++) {
      q.p[l] += ((l < q.lh ? 1 : 0) - q.p[l]) * (l < q.lh ? pa : pd);
      if (q.hit[l] > 0) q.hit[l] = max(0, q.hit[l] - dt * 2.2);
    }
    q.sc += ((live ? 1 : 0) - q.sc) * sa;
    if (q.fl > 0) q.fl = max(0, q.fl - dt * 1.3);
  };
  for (let i = 0; i < all.length; i++) upd(all[i], true, false);
  for (let i = st.ghosts.length - 1; i >= 0; i--) {
    upd(st.ghosts[i], false, false);
    if (st.ghosts[i].sc < 0.03) st.ghosts.splice(i, 1);
  }
  upd(st.head, true, true);
  upd(st.tail, true, true);
  st.hh += (st.hht - st.hh) * sa;
  // how full each lane is, for the lane tint
  for (let l = 0; l < MAXL; l++) {
    let c = 0;
    for (let i = 0; i < all.length; i++) if (all[i].lh > l) c++;
    st.occ[l] += (c / max(1, all.length) - st.occ[l]) * (1 - exp(-dt / 0.6));
  }

  // probes
  const v = 20 + 25 * T;
  for (let i = st.probes.length - 1; i >= 0; i--) {
    const pr = st.probes[i];
    stepProbe(st, pr, dt, v);
    if (pr.done && st.t - pr.doneAt > 5.5) st.probes.splice(i, 1);
  }
  for (let i = st.readers.length - 1; i >= 0; i--) {
    const r = st.readers[i];
    if (r.pr.done) {
      r.q.fl = 1;
      st.readers.splice(i, 1);
      st.rwait = (0.2 + 0.7 * Math.random()) / T;
    }
  }
  st.rwait -= dt;
  if (st.rwait <= 0 && st.readers.length < (T > 2.7 ? 2 : 1) && all.length > 0) {
    beginSearch(st);
    st.rwait = 0.3 / T;
  }
  if (st.wop) stepWriter(st, dt);
  else {
    st.wwait -= dt;
    if (st.wwait <= 0) startWriter(st);
  }
  for (let i = st.fx.length - 1; i >= 0; i--) {
    st.fx[i].t += dt;
    if (st.fx[i].t > 0.9) st.fx.splice(i, 1);
  }
  for (let i = st.slots.length - 1; i >= 0; i--) {
    const s = st.slots[i];
    s.t += dt;
    if (s.res) s.tr += dt;
    if (s.tr > 0.5) st.slots.splice(i, 1);
  }
  if (abs(kn.hue - st.hue) > 0.002) {
    buildColours(kn.hue);
    st.hue = kn.hue;
  }
}

function initState(params, kv) {
  const kn = knobSet(kv);
  const st = {
    t: 0, wt: 0, kn, hue: -9, nid: 1, T: kn.tempo, p: kn.p, N: kn.size, lc: 0, lcs: 0,
    list: [], ghosts: [], probes: [], readers: [], fx: [], slots: [], wop: null, quick: false,
    wwait: 0.5, rwait: 0.2, s: 0, hht: 2, hh: 2, settled: false,
    e: new Float32Array(MAXL + 1), occ: new Float32Array(MAXL),
    head: null, tail: null,
    // per-frame work
    buf: new Float32Array(NPX * 3), am: new Float32Array(MAXL * H), lanex: new Int8Array(W),
    lcr: new Float32Array(MAXL), lcg: new Float32Array(MAXL), lcb: new Float32Array(MAXL), lbr: new Float32Array(MAXL), lw: new Float32Array(MAXL * H),
  };
  const lcf = log(max(st.N, 2)) / log(1 / st.p) + 2.0;
  st.lc = cl(round(lcf), 4, MAXL);
  st.lcs = st.lc;
  for (let l = 0; l <= MAXL; l++) st.e[l] = l <= st.lc ? round((l * W) / st.lc) : W;
  st.settled = true;
  st.head = newNode(st);
  st.tail = newNode(st);
  for (const q of [st.head, st.tail]) { q.sc = 1; q.lh = st.lc; q.y = q.ty = q === st.head ? YH : H - YH; q.p.fill(0); for (let l = 0; l < st.lc; l++) q.p[l] = 1; }
  for (let i = 0; i < st.N; i++) {
    const q = newNode(st);
    q.lh = toss(st);
    q.sc = 1;
    for (let l = 0; l < q.lh; l++) q.p[l] = 1;
    st.list.push(q);
  }
  relayout(st);
  for (const q of st.list) q.y = q.ty;
  st.hh = st.hht;
  buildColours(kn.hue);
  st.hue = kn.hue;
  params.st = st;
  // the work is already twenty model seconds along when the first frame comes
  for (let i = 0; i < 600; i++) step(st, 1 / 30);
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) step(st, d);
}

// ---- painting ---------------------------------------------------------------------------------
let buf = null;
function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}
// a rounded block (or its outline when ring), by distance to its edge, so the edges are area-covered
function rrect(cx, cy, hw, hh, r, g, b, a0, ring) {
  const rad = min(1.5, hw, hh);
  const x0 = max(0, floor(cx - hw - 1.5)), x1 = min(W - 1, ceil(cx + hw + 1.5));
  const y0 = max(0, floor(cy - hh - 1.5)), y1 = min(H - 1, ceil(cy + hh + 1.5));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - cy;
    const dy = abs(py) - (hh - rad);
    const oy = dy > 0 ? dy : 0;
    for (let x = x0; x <= x1; x++) {
      const dx = abs(x + 0.5 - cx) - (hw - rad);
      const ox = dx > 0 ? dx : 0;
      const d = sqrt(ox * ox + oy * oy) + min(max(dx, dy), 0) - rad;
      let c = ring ? 0.5 - (abs(d + 0.8) - 0.8) : 0.5 - d;
      if (c <= 0) continue;
      if (c > 1) c = 1;
      blend((y * W + x) * 3, r, g, b, c * a0);
    }
  }
}
// an axis-aligned bar, area-covered
function bar(xa, ya, xb, yb, r, g, b, a0) {
  if (xb < xa) { const t = xa; xa = xb; xb = t; }
  if (yb < ya) { const t = ya; ya = yb; yb = t; }
  const x0 = max(0, floor(xa)), x1 = min(W - 1, ceil(xb) - 1);
  const y0 = max(0, floor(ya)), y1 = min(H - 1, ceil(yb) - 1);
  for (let y = y0; y <= y1; y++) {
    const cy = min(yb, y + 1) - max(ya, y);
    if (cy <= 0) continue;
    for (let x = x0; x <= x1; x++) {
      const cx = min(xb, x + 1) - max(xa, x);
      if (cx > 0) blend((y * W + x) * 3, r, g, b, cx * cy * a0);
    }
  }
}
function disk(cx, cy, R, r, g, b, a0, soft) {
  const x0 = max(0, floor(cx - R - 1)), x1 = min(W - 1, ceil(cx + R + 1));
  const y0 = max(0, floor(cy - R - 1)), y1 = min(H - 1, ceil(cy + R + 1));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const d = sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
      let c;
      if (soft) { c = 1 - d / R; if (c <= 0) continue; c *= c; } else { c = R + 0.5 - d; if (c <= 0) continue; if (c > 1) c = 1; }
      blend((y * W + x) * 3, r, g, b, c * a0);
    }
}
// a lane's bridge between two rows, with the slow traffic that runs down every lane
function vbridge(st, l, ya, yb, xc, lr_, lg_, lb_, a0) {
  if (yb < ya) { const t = ya; ya = yb; yb = t; }
  const y0 = max(0, floor(ya)), y1 = min(H - 1, ceil(yb) - 1);
  const xa = xc - 1, xb = xc + 1;
  const x0 = max(0, floor(xa)), x1 = min(W - 1, ceil(xb) - 1);
  for (let y = y0; y <= y1; y++) {
    const cy = min(yb, y + 1) - max(ya, y);
    if (cy <= 0) continue;
    const m = st.am[l * H + y];
    const r = min(250, lr_ * m), g = min(250, lg_ * m), b = min(250, lb_ * m);
    for (let x = x0; x <= x1; x++) {
      const cx = min(xb, x + 1) - max(xa, x);
      if (cx > 0) blend((y * W + x) * 3, r, g, b, cx * cy * a0);
    }
  }
}

function drawNode(st, q, isEnd, tailDim) {
  const hh0 = isEnd ? min(2.7, st.hh + 0.45) : st.hh * q.sc;
  const vb = isEnd ? (tailDim ? 0.56 : 1.0) : 0.9 + 0.12 * ((q.id * 0.618) % 1);
  for (let l = 0; l < MAXL; l++) {
    const pl = q.p[l];
    if (pl < 0.03) continue;
    const lw = st.e[l + 1] - st.e[l];
    if (lw < 3) continue;
    const mm = vb * (1 + 0.14 * (st.am[l * H + min(H - 1, max(0, round(q.y)))] - 1));
    let r = st.lcr[l] * 0.82 * mm, g = st.lcg[l] * 0.82 * mm, b = st.lcb[l] * 0.82 * mm;
    const h = q.hit[l];
    if (h > 0.02) {
      const pc = cProbe[q.hk], k = h * 0.65;
      r += (pc[0] - r) * k; g += (pc[1] - g) * k; b += (pc[2] - b) * k;
    }
    let ex = 0;
    if (q.fl > 0.02) {
      const pc = cProbe[0], k = q.fl * 0.85;
      r += (pc[0] - r) * k; g += (pc[1] - g) * k; b += (pc[2] - b) * k;
      ex = q.fl * 0.65;
    }
    const cx = 0.5 * (st.e[l] + st.e[l + 1]);
    const hw = (lw * 0.5 - 1.0) * pl + ex;
    rrect(cx, q.y, hw, hh0 + ex, r, g, b, 1, false);
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buf = st.buf;
  const { am, lanex, e } = st;
  const t = st.t, wt = st.wt;
  const nl = MAXL;

  // lane colours, the tint of every lane and the traffic down it
  for (let l = 0; l < nl; l++) {
    const u = (st.lcs > 1 ? l / (st.lcs - 1) : 0) + 0.07 * sin(TAU * t / (131 + 11 * l) + 1.3 * l);
    rampCol(u);
    st.lcr[l] = lr; st.lcg[l] = lg; st.lcb[l] = lb;
    st.lbr[l] = (0.8 + 0.4 * st.occ[l]) * (1 + 0.26 * sin(TAU * t / (43 + 13 * l) + 2.1 * l) + 0.16 * sin(TAU * t / (97 + 19 * l) + 0.7 * l));
    const ph = 1.9 * l, sp = 0.5 + 0.12 * l;
    for (let y = 0; y < H; y++) {
      const s = sin(TAU * (y / 47 - wt * sp) + ph);
      const pw = s > 0 ? s * s : 0;
      am[l * H + y] = 1 + 0.5 * pw;
      st.lw[l * H + y] = 1 + 0.2 * sin(TAU * (y / 71 - wt * 0.55 * (1 + 0.13 * l)) + 1.1 * l);
    }
  }
  for (let x = 0; x < W; x++) {
    let l = 0;
    while (l < nl - 1 && e[l + 1] <= x + 0.5) l++;
    lanex[x] = l;
  }
  // the ground: ink-violet with each lane's own tint, a soft band running down each
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const l = lanex[x];
      const br = 0.2 * st.lbr[l] * st.lw[l * H + y] * ((l & 1) ? 0.86 : 1.0);
      const p = (y * W + x) * 3;
      buf[p] = cInk[0] + st.lcr[l] * br;
      buf[p + 1] = cInk[1] + st.lcg[l] * br;
      buf[p + 2] = cInk[2] + st.lcb[l] * br;
    }
  }

  // the bridges: every lane is a chain from the head through the nodes at least that tall to the nil bar
  const L = st.list;
  const nlive = ceil(st.lcs - 0.001);
  for (let l = 0; l < min(nl, max(nlive, st.lc)); l++) {
    if (e[l + 1] - e[l] < 3) continue;
    const gain = (0.82 + 0.3 * st.occ[l]) * (1 + 0.14 * sin(TAU * t / (43 + 13 * l) + 2.1 * l));
    const bk = 0.6 + 0.16 * (st.lcs > 1 ? l / (st.lcs - 1) : 0);
    const r = st.lcr[l] * bk * gain, g = st.lcg[l] * bk * gain, b = st.lcb[l] * bk * gain;
    const xc = laneX(st, l);
    let prev = st.head;
    for (let i = 0; i < L.length; i++) {
      const q = L[i];
      if (q.lh > l) {
        vbridge(st, l, prev.y, q.y, xc, r, g, b, 1);
        prev = q;
      }
    }
    vbridge(st, l, prev.y, st.tail.y, xc, r, g, b, 1);
  }

  // the blocks
  drawNode(st, st.head, true, false);
  drawNode(st, st.tail, true, true);
  for (let i = 0; i < L.length; i++) drawNode(st, L[i], false, false);
  for (let i = 0; i < st.ghosts.length; i++) drawNode(st, st.ghosts[i], false, false);

  // links lighting as a lane takes a node in or lets it go
  for (const f of st.fx) {
    const xc = laneX(st, f.l);
    const pc = cProbe[f.k];
    const prog = cl(f.t / 0.28, 0, 1);
    const al = 0.9 * (1 - cl((f.t - 0.28) / 0.6, 0, 1));
    if (al <= 0.01) continue;
    const ya = f.n1.y, yb = f.n2.y;
    if (f.mode === 0) {
      const mid = 0.5 * (ya + yb);
      bar(xc - 1.2, ya, xc + 1.2, ya + (mid - ya) * prog, pc[0], pc[1], pc[2], al);
      bar(xc - 1.2, yb + (mid - yb) * prog, xc + 1.2, yb, pc[0], pc[1], pc[2], al);
    } else {
      bar(xc - 1.2, yb, xc + 1.2, yb + (ya - yb) * prog, pc[0], pc[1], pc[2], al);
    }
  }
  // coin flips: an empty slot in the next lane, which fills for heads and fades for tails
  for (const s of st.slots) {
    const q = s.n;
    const lw = e[s.l + 1] - e[s.l];
    if (lw < 3) continue;
    const cx = 0.5 * (e[s.l] + e[s.l + 1]);
    const hw = lw * 0.5 - 1.0, hh = st.hh * q.sc;
    if (s.res === 0) {
      const a = cl(s.t / 0.12, 0, 1) * (0.8 + 0.2 * sin(TAU * s.t * 3.2));
      const pc = cProbe[1];
      rrect(cx, q.y, hw, hh, pc[0], pc[1], pc[2], a * 0.22, false);
      rrect(cx, q.y, hw + 0.5, hh + 0.5, pc[0], pc[1], pc[2], a, true);
    } else if (s.res === 1) {
      const a = 1 - cl(s.tr / 0.3, 0, 1);
      const pc = cProbe[1];
      if (a > 0.02) rrect(cx, q.y, hw + 0.6 * s.tr * 4, hh + 0.6 * s.tr * 4, pc[0], pc[1], pc[2], a * 0.8, true);
    } else {
      const a = 0.8 * (1 - cl(s.tr / 0.45, 0, 1));
      const pc = cProbe[2];
      if (a > 0.02) rrect(cx, q.y, hw * (1 - 0.3 * s.tr) + 0.5, hh + 0.5, pc[0], pc[1], pc[2], a, true);
    }
  }

  // probes: the path stays lit and fades, the head is a small bright comet
  for (const pr of st.probes) {
    const pc = cProbe[pr.kind], wp = pr.wp;
    const last = pr.done ? wp.length - 1 : pr.seg;
    for (let i = 0; i < last; i++) {
      const age = t - pr.tEnd[i];
      const al = 0.66 * exp(-age / 1.7);
      if (al < 0.02) continue;
      const a = wp[i], b = wp[i + 1];
      const ax = laneX(st, a.l), bx = laneX(st, b.l);
      bar(min(ax, bx) - 1.2, min(a.n.y, b.n.y) - (ax === bx ? 0 : 1.2), max(ax, bx) + 1.2, max(a.n.y, b.n.y) + (ax === bx ? 0 : 1.2), pc[0], pc[1], pc[2], al);
    }
    if (!pr.done) {
      const a = wp[pr.seg], b = wp[pr.seg + 1];
      const ax = laneX(st, a.l), bx = laneX(st, b.l);
      const tx = ax + (bx - ax) * pr.f, ty = a.n.y + (b.n.y - a.n.y) * pr.f;
      const vert = ax === bx;
      bar(min(ax, tx) - 1.2, min(a.n.y, ty) - (vert ? 0 : 1.2), max(ax, tx) + 1.2, max(a.n.y, ty) + (vert ? 0 : 1.2), pc[0], pc[1], pc[2], 0.8);
      disk(tx, ty, 5.4, pc[0], pc[1], pc[2], 0.32, true);
      disk(tx, ty, 2.5, 255, 252, 244, 0.95, false);
    } else {
      const k = exp(-(t - pr.doneAt) / 0.3);
      if (k > 0.03) {
        const w = wp[wp.length - 1];
        const tx = laneX(st, w.l), ty = w.n.y;
        disk(tx, ty, 5.4, pc[0], pc[1], pc[2], 0.32 * k, true);
        disk(tx, ty, 2.5, 255, 252, 244, 0.95 * k, false);
      }
    }
  }

  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    display.setPixel(i % W, (i / W) | 0, cl(buf[p], 0, 255) | 0, cl(buf[p + 1], 0, 255) | 0, cl(buf[p + 2], 0, 255) | 0);
  }
}
