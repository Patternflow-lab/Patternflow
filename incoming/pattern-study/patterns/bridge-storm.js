// ===== Patternflow pattern =====
// Title:   Bridge Storm
// Family:  spanningtree
// Idea:    About twenty Ethernet switches stand on the panel joined by cables that form many loops, and a broadcast frame loops round them and multiplies into a storm until the spanning tree protocol, which every switch runs by trading BPDUs, elects the lowest bridge ID as root, blocks the surplus ports and leaves a clean teal tree that the frames fan out along, until a cable is cut, a switch reboots, a priority changes or a cable returns and the tree is worked out again, sometimes through a short storm.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the spanning tree protocol, Radia Perlman, 1985, in the timer and port-state form of IEEE 802.1D, with its timers sped up so a storm can be watched; original, pattern round 301.
// Round:   301
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Loops=0..4, Traffic=2..8, Mayhem=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel; at 0 the live tree is teal, the frames are amber, the blocked ports violet, the BPDU pulses pale cyan and a storm runs red and white.
// Knob 2: Loops. 0 to 4, opening at 2. How many cables the network keeps beyond a bare tree, from about 1.1 cables per switch to 2.2, and the cables come and go one at a time after a turn. Low leaves branches with a few blocked ports and small storms, high leaves a mesh of loops that floods hard whenever the tree is down.
// Knob 3: Traffic. 2 to 8, opening at 2. How often a switch sends a broadcast, from one every 2 seconds to 2 a second. Each one fans along the live tree and ends at the leaves, and in a loop it splits at every switch and swells until the links are full.
// Knob 4: Mayhem. -1 to 1, opening near the middle. How often a failure strikes, from one every 15 seconds to one every 4, and how short the forward-delay timers run: a short timer lets a port forward before the news that should block it has arrived, so a high setting storms more.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const rnd = (a, b) => a + (b - a) * Math.random();
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;

const SUB = 1 / 30, PRE = 52, QUIET = 24;
const LMAX = 64, FMAX = 600, BMAX = 200, SPK = 80;
const RS = 3.6;            // switch radius, LEDs
const CAP = 5;             // frames one cable carries one way at a time
const VF = 34, VB = 28;    // frame and BPDU speed, LEDs a second
const GAP = 3.5;           // spacing of frames queued on one cable
const MAXAGE = 7, HOPAGE = 0.45;
const LEV = [0.22, 0.4, 0.62, 1];

function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}

// ---- layout -----------------------------------------------------------------
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, t = cl(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const ex = ax + t * dx - px, ey = ay + t * dy - py;
  return sqrt(ex * ex + ey * ey);
}
function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
  const o = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return o(ax, ay, bx, by, cx, cy) * o(ax, ay, bx, by, dx, dy) < 0 && o(cx, cy, dx, dy, ax, ay) * o(cx, cy, dx, dy, bx, by) < 0;
}

// Blue-noise points, then every short cable that crosses no other and passes no third switch, shortest first.
function layout(st) {
  const n = st.n, ax = st.ax, ay = st.ay;
  for (let i = 0; i < n; i++) {
    let bx = 32, by = 64, bd = -1;
    for (let k = 0; k < (i ? 28 : 1); k++) {
      const x = rnd(8, 56), y = rnd(8, 120);
      let d = 1e9;
      for (let j = 0; j < i; j++) d = min(d, (x - ax[j]) ** 2 + (y - ay[j]) ** 2);
      if (d > bd) {
        bd = d;
        bx = x;
        by = y;
      }
    }
    ax[i] = bx;
    ay[i] = by;
  }
  const pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([sqrt((ax[i] - ax[j]) ** 2 + (ay[i] - ay[j]) ** 2), i, j]);
  pairs.sort((p, q) => p[0] - q[0]);
  const cap = floor(2.4 * n), deg = new Int32Array(n);
  for (let dm = 29; ; dm += 6) {
    st.nl = 0;
    deg.fill(0);
    for (const [d, i, j] of pairs) {
      if (d > dm || st.nl >= cap || deg[i] >= 5 || deg[j] >= 5) continue;
      let ok = true;
      for (let k = 0; k < n && ok; k++) if (k !== i && k !== j && segDist(ax[k], ay[k], ax[i], ay[i], ax[j], ay[j]) < RS + 2.6) ok = false;
      for (let l = 0; l < st.nl && ok; l++) if (crosses(ax[i], ay[i], ax[j], ay[j], ax[st.la[l]], ay[st.la[l]], ax[st.lb[l]], ay[st.lb[l]])) ok = false;
      if (!ok) continue;
      st.la[st.nl] = i;
      st.lb[st.nl] = j;
      st.lc[st.nl] = max(1, Math.round(d / 9));
      st.nl++;
      deg[i]++;
      deg[j]++;
    }
    const comp = new Int32Array(n).map((_, i) => i);
    const find = (a) => (comp[a] === a ? a : (comp[a] = find(comp[a])));
    for (let l = 0; l < st.nl; l++) comp[find(st.la[l])] = find(st.lb[l]);
    let one = true;
    for (let i = 1; i < n; i++) if (find(i) !== find(0)) one = false;
    if (one || dm > 70) break;
  }
}

// ---- state ------------------------------------------------------------------
export function setup(params) {
  const n = 19 + floor(Math.random() * 5);
  const F32 = (m) => new Float32Array(m), U8 = (m) => new Uint8Array(m), I32 = (m) => new Int32Array(m);
  const PM = 2 * LMAX;
  const st = (params.st = {
    t: -PRE, init: false, acc: 0, k: [0, 2, 2, 0.06], n, nl: 0, fd: 1.2,
    ax: F32(n), ay: F32(n), ox: F32(n), oy: F32(n), x: F32(n), y: F32(n), vx: F32(n), vy: F32(n),
    prio: new Float64Array(n), bid: new Float64Array(n), down: U8(n).fill(1), dn: F32(n), rid: new Float64Array(n), rc: I32(n),
    rp: I32(n).fill(-1), off: F32(n), rage: F32(n), helloT: F32(n), heat: F32(n), flash: F32(n), glow: F32(n), ph: F32(n), sp: [], vis: U8(n),
    la: I32(LMAX), lb: I32(LMAX), lc: I32(LMAX), pres: U8(LMAX), lu: U8(LMAX), lg: F32(LMAX), len: F32(LMAX), ld: F32(LMAX), fault: F32(LMAX),
    po: I32(PM), role: U8(PM), pst: U8(PM), ptm: F32(PM), iok: U8(PM), iR: new Float64Array(PM), iC: I32(PM), iS: new Float64Array(PM),
    iP: I32(PM), iMa: F32(PM), iAge: F32(PM), rcool: F32(PM),
    fn: 0, fp: new Int16Array(FMAX), ft: F32(FMAX), occ: I32(PM), last: F32(PM).fill(1),
    bn: 0, bp: new Int16Array(BMAX), bt: F32(BMAX), bR: new Float64Array(BMAX), bC: I32(BMAX), bS: new Float64Array(BMAX), bP: I32(BMAX), bM: F32(BMAX),
    kn: 0, kx: F32(SPK), ky: F32(SPK), kvx: F32(SPK), kvy: F32(SPK), kl: F32(SPK),
    evT: 6, ev: [], ctl: 0, sT: 0, trafT: 0, rph: 0, storm: 0, nstorm: 0, events: 0,
    pal: F32(30), hue: -9, R: F32(NPX), G: F32(NPX), B: F32(NPX),
  });
  layout(st);
  for (let i = 0; i < n; i++) {
    st.x[i] = st.ax[i];
    st.y[i] = st.ay[i];
    st.prio[i] = floor(rnd(3000, 9000));
    st.bid[i] = st.prio[i] * 32 + i;
    st.dn[i] = rnd(0.1, 1.6);
    st.helloT[i] = rnd(0, 1.3);
    st.ph[i] = Math.random() * TAU;
    st.sp.push([]);
  }
  for (let l = 0; l < st.nl; l++) {
    st.po[2 * l] = st.la[l];
    st.po[2 * l + 1] = st.lb[l];
    st.sp[st.la[l]].push(2 * l);
    st.sp[st.lb[l]].push(2 * l + 1);
    st.len[l] = sqrt((st.ax[st.la[l]] - st.ax[st.lb[l]]) ** 2 + (st.ay[st.la[l]] - st.ay[st.lb[l]]) ** 2);
  }
  // a spanning tree of the shorter cables first, so the net starts connected; the loop controller adds the rest
  const order = [];
  for (let l = 0; l < st.nl; l++) order.push([st.len[l] * rnd(0.8, 1.7), l]);
  order.sort((a, b) => a[0] - b[0]);
  const comp = new Int32Array(n).map((_, i) => i);
  const find = (a) => (comp[a] === a ? a : (comp[a] = find(comp[a])));
  for (const [, l] of order) {
    const a = find(st.la[l]), b = find(st.lb[l]);
    if (a !== b) {
      comp[a] = b;
      st.pres[l] = 1;
    }
  }
}

// ---- the protocol -----------------------------------------------------------
function better(r1, c1, s1, p1, r2, c2, s2, p2) {
  if (r1 !== r2) return r1 < r2;
  if (c1 !== c2) return c1 < c2;
  if (s1 !== s2) return s1 < s2;
  return p1 < p2;
}
function setLu(st, l) {
  st.lu[l] = st.pres[l] && !st.down[st.la[l]] && !st.down[st.lb[l]] ? 1 : 0;
}
function resetPort(st, p) {
  st.iok[p] = 0;
  st.role[p] = 0;
  st.pst[p] = 0;
  st.ptm[p] = 0;
}
function sendOne(st, s, p) {
  if (st.bn >= BMAX) return;
  const rp = st.rp[s], n = st.bn++;
  st.bp[n] = p;
  st.bt[n] = 0;
  st.bR[n] = st.rid[s];
  st.bC[n] = st.rc[s];
  st.bS[n] = st.bid[s];
  st.bP[n] = p;
  st.bM[n] = rp < 0 ? 0 : st.iMa[rp] + st.iAge[rp] + HOPAGE;
}
function sendDes(st, s) {
  for (const p of st.sp[s]) if (st.role[p] === 2 && st.lu[p >> 1]) sendOne(st, s, p);
}

// Work out a switch's root, root port and the role of every port from what its ports last heard.
function recompute(st, s) {
  if (st.down[s]) return false;
  const ps = st.sp[s], bid = st.bid[s];
  let bR = bid, bC = 0, bS = bid, bP = -1, rp = -1;
  for (const p of ps) {
    if (!st.lu[p >> 1] || !st.iok[p]) continue;
    const c = st.iC[p] + st.lc[p >> 1];
    if (better(st.iR[p], c, st.iS[p], st.iP[p], bR, bC, bS, bP)) {
      bR = st.iR[p];
      bC = c;
      bS = st.iS[p];
      bP = st.iP[p];
      rp = p;
    }
  }
  let sent = false;
  const moved = rp !== st.rp[s] || bR !== st.rid[s];
  let ch = bR !== st.rid[s] || bC !== st.rc[s];
  st.rid[s] = bR;
  st.rc[s] = bC;
  st.rp[s] = rp;
  if (moved) {
    st.flash[s] = 1;
    st.rage[s] = 0;
  }
  for (const p of ps) {
    let nr;
    if (!st.lu[p >> 1]) nr = 0;
    else if (p === rp) nr = 1;
    else if (!st.iok[p] || better(bR, bC, bid, p, st.iR[p], st.iC[p], st.iS[p], st.iP[p])) nr = 2;
    else nr = 3;
    const or = st.role[p];
    if (nr === or) continue;
    if (nr === 1 || nr === 2) {
      if (or === 0 || or === 3) {
        st.pst[p] = 1;
        st.ptm[p] = 0;
      }
      if (nr === 2) ch = true;
    } else st.pst[p] = 0;
    st.role[p] = nr;
  }
  if (ch) {
    sendDes(st, s);
    sent = true;
  }
  return sent;
}

function rx(st, p, r, c, sd, sP, ma) {
  const s = st.po[p];
  if (st.down[s] || st.off[s] > 0 || !st.lu[p >> 1] || ma >= MAXAGE - 0.3) return;
  let upd = !st.iok[p] || (st.iS[p] === sd && st.iP[p] === sP);
  if (!upd) upd = better(r, c, sd, sP, st.iR[p], st.iC[p], st.iS[p], st.iP[p]);
  if (upd) {
    st.iok[p] = 1;
    st.iR[p] = r;
    st.iC[p] = c;
    st.iS[p] = sd;
    st.iP[p] = sP;
    st.iMa[p] = ma;
    st.iAge[p] = 0;
  } else if (st.role[p] === 2 && st.rcool[p] <= 0 && better(st.rid[s], st.rc[s], st.bid[s], p, r, c, sd, sP)) {
    // an inferior BPDU on a designated port is answered at once with the better news
    st.rcool[p] = 0.5;
    sendOne(st, s, p);
  }
  const sent = recompute(st, s);
  if (upd && p === st.rp[s] && !sent) sendDes(st, s);
}

function purge(st, l) {
  for (let i = st.fn - 1; i >= 0; i--)
    if (st.fp[i] >> 1 === l) {
      const e = --st.fn;
      st.fp[i] = st.fp[e];
      st.ft[i] = st.ft[e];
    }
  for (let i = st.bn - 1; i >= 0; i--)
    if (st.bp[i] >> 1 === l) {
      const e = --st.bn;
      st.bp[i] = st.bp[e];
      st.bt[i] = st.bt[e];
      st.bR[i] = st.bR[e];
      st.bC[i] = st.bC[e];
      st.bS[i] = st.bS[e];
      st.bP[i] = st.bP[e];
      st.bM[i] = st.bM[e];
    }
  st.occ[2 * l] = st.occ[2 * l + 1] = 0;
  st.last[2 * l] = st.last[2 * l + 1] = 1;
}
function spark(st, x, y, n, sp) {
  for (let i = 0; i < n && st.kn < SPK; i++) {
    const k = st.kn++, a = Math.random() * TAU, v = sp * rnd(0.3, 1);
    st.kx[k] = x;
    st.ky[k] = y;
    st.kvx[k] = cos(a) * v;
    st.kvy[k] = sin(a) * v;
    st.kl[k] = rnd(0.45, 0.95);
  }
}

// A cable dies: its ports forget what they heard and its two switches work again.
function linkDrop(st, l, flash) {
  const a = st.la[l], b = st.lb[l];
  if (flash) spark(st, (st.x[a] + st.x[b]) / 2, (st.y[a] + st.y[b]) / 2, 12, 26);
  setLu(st, l);
  resetPort(st, 2 * l);
  resetPort(st, 2 * l + 1);
  purge(st, l);
  recompute(st, a);
  recompute(st, b);
}
function linkRaise(st, l) {
  setLu(st, l);
  if (!st.lu[l]) return;
  resetPort(st, 2 * l);
  resetPort(st, 2 * l + 1);
  recompute(st, st.la[l]);
  recompute(st, st.lb[l]);
}
function swDown(st, s, t) {
  st.down[s] = 1;
  st.dn[s] = t;
  st.heat[s] = 0;
  st.rp[s] = -1;
  spark(st, st.x[s], st.y[s], 12, 24);
  const nb = [];
  for (const p of st.sp[s]) {
    const l = p >> 1;
    resetPort(st, p);
    if (st.lu[l]) {
      setLu(st, l);
      resetPort(st, p ^ 1);
      purge(st, l);
      nb.push(st.po[p ^ 1]);
    }
  }
  for (const m of nb) recompute(st, m);
}
// A rebooted switch comes up forwarding on every port, before its spanning tree software has started. Its
// neighbours hear no BPDUs from it, so their ports to it open after two forward delays and the loops through it flood.
function swUp(st, s) {
  st.down[s] = 0;
  st.rid[s] = st.bid[s];
  st.rc[s] = 0;
  st.rp[s] = -1;
  st.glow[s] = 1;
  st.rage[s] = 0;
  st.off[s] = st.t < -PRE + 3 ? 0.01 : 2 * st.fd + rnd(2.2, 4.6);
  const nb = [];
  for (const p of st.sp[s]) {
    const l = p >> 1;
    setLu(st, l);
    if (st.lu[l]) {
      resetPort(st, p);
      resetPort(st, p ^ 1);
      st.role[p] = 2;
      st.pst[p] = 3;
      nb.push(st.po[p ^ 1]);
    }
  }
  for (const m of nb) recompute(st, m);
}
function stpStart(st, s) {
  st.off[s] = 0;
  st.glow[s] = 1;
  for (const p of st.sp[s]) resetPort(st, p);
  recompute(st, s);
}

// ---- the failures -----------------------------------------------------------
function connected(st, skipL, skipS) {
  const n = st.n, vis = st.vis, stack = [];
  vis.fill(0);
  const s0 = skipS === 0 ? 1 : 0;
  vis[s0] = 1;
  stack.push(s0);
  let c = 1;
  while (stack.length) {
    const s = stack.pop();
    for (const p of st.sp[s]) {
      const l = p >> 1, m = st.po[p ^ 1];
      if (l === skipL || !st.pres[l] || m === skipS || vis[m]) continue;
      vis[m] = 1;
      c++;
      stack.push(m);
    }
  }
  return c === n - (skipS >= 0 ? 1 : 0);
}
// How far a point is from the failures of the last half minute, so that they do not crowd in one place.
function room(st, x, y) {
  let d = 99;
  for (const e of st.ev) if (st.t - e[2] < 30) d = min(d, sqrt((x - e[0]) ** 2 + (y - e[1]) ** 2));
  return d;
}
function note(st, x, y, w) {
  st.ev.push([x, y, st.t]);
  if (st.dbg) st.dbg.push([st.t, w]);
  if (st.ev.length > 4) st.ev.shift();
  st.events++;
}
function pickBest(list, score) {
  let best = -1, bs = -1e9;
  for (const c of list) {
    const v = score(c) + Math.random() * 4;
    if (v > bs) {
      bs = v;
      best = c;
    }
  }
  return best;
}
function cutEvent(st, why) {
  const c = [];
  for (let l = 0; l < st.nl; l++) if (st.pres[l] && st.lu[l] && connected(st, l, -1)) c.push(l);
  if (!c.length) return false;
  const pick = [];
  for (let i = 0; i < 8; i++) pick.push(c[floor(Math.random() * c.length)]);
  const mid = (l) => [(st.x[st.la[l]] + st.x[st.lb[l]]) / 2, (st.y[st.la[l]] + st.y[st.lb[l]]) / 2];
  const l = pickBest(pick, (q) => {
    const m = mid(q);
    return room(st, m[0], m[1]) * 0.25 + (st.pst[2 * q] === 3 && st.role[2 * q] !== 3 && st.role[2 * q + 1] !== 3 ? 3 : 0);
  });
  const m = mid(l);
  note(st, m[0], m[1], 'cut');
  st.pres[l] = 0;
  st.fault[l] = why === 'storm' ? rnd(4, 7) : rnd(8, 26);
  linkDrop(st, l, true);
  return true;
}
function restoreEvent(st) {
  const c = [];
  for (let l = 0; l < st.nl; l++) if (st.fault[l] > 0) c.push(l);
  if (!c.length) return false;
  const l = c[floor(Math.random() * c.length)];
  st.fault[l] = 0;
  st.pres[l] = 1;
  linkRaise(st, l);
  note(st, (st.x[st.la[l]] + st.x[st.lb[l]]) / 2, (st.y[st.la[l]] + st.y[st.lb[l]]) / 2, 'restore');
  return true;
}
function ports(st, s) {
  let c = 0;
  for (const p of st.sp[s]) if (st.lu[p >> 1]) c++;
  return c;
}
function rebootEvent(st) {
  const c = [];
  for (let s = 0; s < st.n; s++) if (!st.down[s] && connected(st, -1, s)) c.push(s);
  if (!c.length) return false;
  const pick = [];
  for (let i = 0; i < 6; i++) pick.push(c[floor(Math.random() * c.length)]);
  const s = pickBest(pick, (q) => room(st, st.x[q], st.y[q]) * 0.25 + 3 * ports(st, q));
  note(st, st.x[s], st.y[s], 'reboot');
  swDown(st, s, rnd(1.6, 3.6));
  return true;
}
function shiftPrio(st, delta) {
  const dd = delta * 32;
  for (let s = 0; s < st.n; s++) {
    st.prio[s] += delta;
    st.bid[s] += dd;
    st.rid[s] += dd;
  }
  for (let p = 0; p < 2 * LMAX; p++) st.iR[p] += dd;
  for (let i = 0; i < st.bn; i++) st.bR[i] += dd;
  for (let i = 0; i < st.bn; i++) st.bS[i] += dd;
  for (let p = 0; p < 2 * LMAX; p++) st.iS[p] += dd;
}
function prioEvent(st) {
  let lo = 1e9, hi = 0, root = 0;
  for (let s = 0; s < st.n; s++) {
    if (st.prio[s] < lo) {
      lo = st.prio[s];
      root = s;
    }
    hi = max(hi, st.prio[s]);
  }
  let s;
  if (Math.random() < 0.55) {
    const c = [];
    for (let q = 0; q < st.n; q++) if (q !== root && !st.down[q]) c.push(q);
    const pick = [];
    for (let i = 0; i < 6; i++) pick.push(c[floor(Math.random() * c.length)]);
    s = pickBest(pick, (q) => room(st, st.x[q], st.y[q]) * 0.25);
    st.prio[s] = lo - floor(rnd(200, 600));
  } else {
    s = root;
    st.prio[s] = hi + floor(rnd(200, 600));
  }
  st.bid[s] = st.prio[s] * 32 + s;
  note(st, st.x[s], st.y[s], 'prio');
  st.flash[s] = 1;
  if (st.prio[s] < 800) shiftPrio(st, 30000);
  if (!st.down[s]) {
    recompute(st, s);
    sendDes(st, s);
    for (const p of st.sp[s]) if (st.role[p] === 3) sendOne(st, s, p);
  }
  for (const p of st.sp[s]) if (st.iok[p ^ 1]) st.rcool[p ^ 1] = 0;
}
function fireEvent(st) {
  const r = Math.random();
  if (r < 0.27) cutEvent(st) || restoreEvent(st);
  else if (r < 0.6) rebootEvent(st) || cutEvent(st);
  else if (r < 0.77) prioEvent(st);
  else restoreEvent(st) || cutEvent(st);
}

// The cables the knob asks for: one is plugged in or pulled out every second or so until the count is near the target.
function control(st) {
  const target = Math.round(st.n * (1.1 + 0.275 * st.k[1]));
  let e = 0;
  const free = [];
  for (let l = 0; l < st.nl; l++) {
    if (st.pres[l]) e++;
    else if (st.fault[l] <= 0) free.push(l);
  }
  if (e < target - 1 && free.length) {
    const l = free[floor(Math.random() * free.length)];
    st.pres[l] = 1;
    linkRaise(st, l);
    return abs(target - e) > 3 ? 0.5 : 1.4;
  }
  if (e > target + 1) {
    const c = [];
    for (let l = 0; l < st.nl; l++) if (st.pres[l] && connected(st, l, -1)) c.push(l);
    if (c.length) {
      const l = c[floor(Math.random() * c.length)];
      st.pres[l] = 0;
      linkDrop(st, l, true);
      return abs(target - e) > 3 ? 0.5 : 1.4;
    }
  }
  return 1;
}

// ---- one physics step -------------------------------------------------------
function spawn(st, p) {
  if (st.fn >= FMAX || st.occ[p] >= CAP) return;
  const l = p >> 1, n = st.fn++;
  const t0 = min(0, st.last[p] - GAP / max(8, st.len[l]));
  st.fp[n] = p;
  st.ft[n] = t0;
  st.last[p] = t0;
  st.occ[p]++;
}
function flood(st, s, from) {
  for (const p of st.sp[s]) if (p !== from && st.pst[p] === 3 && st.lu[p >> 1]) spawn(st, p);
}

function step(st, d) {
  const t = (st.t += d), k = st.k, n = st.n, nl = st.nl;
  const m = (k[3] + 1) / 2;
  st.fd = 1.9 - 1.35 * m;
  const hello = 1.9 - 1.2 * m;

  // the switches drift a little round slowly wandering homes, on weak springs
  const a1 = exp(-d / 45), s1 = 3.2 * sqrt(1 - a1 * a1);
  for (let s = 0; s < n; s++) {
    st.ox[s] = st.ox[s] * a1 + s1 * gauss();
    st.oy[s] = st.oy[s] * a1 + s1 * gauss();
    const hx = cl(st.ax[s] + cl(st.ox[s], -7, 7), 7, 57), hy = cl(st.ay[s] + cl(st.oy[s], -7, 7), 7, 121);
    st.vx[s] += ((hx - st.x[s]) * 5 - st.vx[s] * 1.6 + 4 * gauss()) * d;
    st.vy[s] += ((hy - st.y[s]) * 5 - st.vy[s] * 1.6 + 4 * gauss()) * d;
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const dx = st.x[j] - st.x[i], dy = st.y[j] - st.y[i], q = dx * dx + dy * dy;
      if (q < 169 && q > 1e-4) {
        const r = sqrt(q), f = (13 - r) * 3 * d / r;
        st.vx[i] -= dx * f;
        st.vy[i] -= dy * f;
        st.vx[j] += dx * f;
        st.vy[j] += dy * f;
      }
    }
  for (let s = 0; s < n; s++) {
    st.x[s] += st.vx[s] * d;
    st.y[s] += st.vy[s] * d;
  }
  for (let l = 0; l < nl; l++) {
    const a = st.la[l], b = st.lb[l];
    st.len[l] = sqrt((st.x[a] - st.x[b]) ** 2 + (st.y[a] - st.y[b]) ** 2);
    const up = st.lu[l] ? 1 : 0;
    st.lg[l] = up ? min(1, st.lg[l] + d * 3) : max(0, st.lg[l] - d * 4);
  }

  // reboots end, cut cables come back
  for (let s = 0; s < n; s++) if (st.down[s] && (st.dn[s] -= d) <= 0) swUp(st, s);
  for (let l = 0; l < nl; l++)
    if (st.fault[l] > 0 && (st.fault[l] -= d) <= 0) {
      st.fault[l] = 0;
      st.pres[l] = 1;
      linkRaise(st, l);
    }

  // the failures, the cables the knob asks for
  const calm = t > -PRE + 8 && (t < -QUIET || t >= 0);
  if (t >= -QUIET && t < 0) st.evT = 3 + rnd(0, 3);
  else if (calm && st.storm < 0.3) {
    st.evT -= d;
    st.ctl -= d;
    if (st.evT <= 0) {
      fireEvent(st);
      st.evT = rnd(0.7, 1.3) * (15 - 11 * m);
    }
    if (st.ctl <= 0) st.ctl = control(st);
  }

  // hellos from every switch that thinks it is the root; BPDUs and ports age
  const dirty = [];
  for (let s = 0; s < n; s++) {
    if (st.down[s]) continue;
    st.glow[s] = max(0, st.glow[s] - d / 1.2);
    if (st.off[s] > 0) {
      if ((st.off[s] -= d) <= 0) stpStart(st, s);
      continue;
    }
    if (st.rp[s] < 0) {
      st.rage[s] += d;
      if ((st.helloT[s] += d) >= hello) {
        st.helloT[s] = 0;
        sendDes(st, s);
      }
    }
    for (const p of st.sp[s]) {
      if (st.rcool[p] > 0) st.rcool[p] -= d;
      if (st.iok[p] && (st.iAge[p] += d) + st.iMa[p] >= MAXAGE) {
        st.iok[p] = 0;
        dirty.push(s);
      }
      const ps = st.pst[p];
      if ((ps === 1 || ps === 2) && (st.ptm[p] += d) >= st.fd) {
        st.pst[p] = ps + 1;
        st.ptm[p] = 0;
      }
    }
  }
  for (const s of dirty) recompute(st, s);

  for (let i = st.bn - 1; i >= 0; i--) {
    const p = st.bp[i];
    if ((st.bt[i] += (d * VB) / max(8, st.len[p >> 1])) < 1) continue;
    const r = st.bR[i], c = st.bC[i], sd = st.bS[i], sP = st.bP[i], ma = st.bM[i], e = --st.bn;
    st.bp[i] = st.bp[e];
    st.bt[i] = st.bt[e];
    st.bR[i] = st.bR[e];
    st.bC[i] = st.bC[e];
    st.bS[i] = st.bS[e];
    st.bP[i] = st.bP[e];
    st.bM[i] = st.bM[e];
    rx(st, p ^ 1, r, c, sd, sP, ma);
  }

  // broadcasts: now and then some switch sends one out of every forwarding port
  st.trafT -= d;
  if (st.trafT <= 0) {
    st.trafT = -Math.log(1 - Math.random()) / (0.5 * k[2]);
    const s = floor(Math.random() * n);
    if (!st.down[s]) {
      st.heat[s] += 0.1;
      flood(st, s, -1);
    }
  }
  for (let p = 0; p < 2 * nl; p++) st.last[p] += (d * VF) / max(8, st.len[p >> 1]);
  for (let i = st.fn - 1; i >= 0; i--) {
    const p = st.fp[i];
    if ((st.ft[i] += (d * VF) / max(8, st.len[p >> 1])) < 1) continue;
    const e = --st.fn;
    st.fp[i] = st.fp[e];
    st.ft[i] = st.ft[e];
    st.occ[p]--;
    if (st.occ[p] <= 0) {
      st.occ[p] = 0;
      st.last[p] = 1;
    }
    const q = p ^ 1, s = st.po[q];
    if (st.pst[q] === 3 && !st.down[s] && st.lu[q >> 1]) {
      st.heat[s] += 0.1;
      flood(st, s, q);
    }
  }

  // heat, load, flashes, sparks
  const hd = exp(-d / 0.8), fl = d / 0.9;
  for (let s = 0; s < n; s++) {
    st.heat[s] *= hd;
    st.flash[s] = max(0, st.flash[s] - fl);
    st.ph[s] += d * (6 + (s % 5));
  }
  const la = 1 - exp(-d / 0.3);
  for (let l = 0; l < nl; l++) st.ld[l] += ((st.occ[2 * l] + st.occ[2 * l + 1]) / (2 * CAP) - st.ld[l]) * la;
  st.rph += d / 2.6;
  for (let i = st.kn - 1; i >= 0; i--) {
    if ((st.kl[i] -= d) <= 0) {
      const e = --st.kn;
      st.kx[i] = st.kx[e];
      st.ky[i] = st.ky[e];
      st.kvx[i] = st.kvx[e];
      st.kvy[i] = st.kvy[e];
      st.kl[i] = st.kl[e];
      continue;
    }
    st.kx[i] += st.kvx[i] * d;
    st.ky[i] += st.kvy[i] * d;
    st.kvx[i] *= exp(-d * 3);
    st.kvy[i] *= exp(-d * 3);
  }

  // storm control: a switch that sees its cable flooded for long shuts the busiest one
  let np = 0;
  for (let l = 0; l < nl; l++) if (st.lu[l]) np++;
  const lvl = st.fn / (2 * CAP * max(1, np));
  st.storm += (lvl - st.storm) * (1 - exp(-d / 0.5));
  if (lvl > 0.4) st.sT += d;
  else st.sT = max(0, st.sT - d * 2);
  if (st.sT > 4.5) {
    st.sT = 1.5;
    let bl = -1, bv = 0;
    for (let l = 0; l < nl; l++) if (st.lu[l] && st.ld[l] > bv && connected(st, l, -1)) {
      bv = st.ld[l];
      bl = l;
    }
    if (bl >= 0) {
      st.pres[bl] = 0;
      st.fault[bl] = rnd(4, 7);
      linkDrop(st, bl, true);
    }
  }
  if (st.storm > 0.3) st.nstorm += d;
}

// ---- update and draw --------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 2, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 2, 8), cl(kv[3], -1, 1)];
  if (!st.init) {
    st.init = true;
    while (st.t < 0) step(st, SUB);
  }
  st.acc += cl(dt || 0, 0, 0.1);
  while (st.acc >= SUB) {
    step(st, SUB);
    st.acc -= SUB;
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B, pal, n, nl } = st;
  const h = st.k[0];
  hsv(0.47 + h, 0.72, 1, pal, 0); // live tree
  hsv(0.47 + h, 0.3, 1, pal, 3); // BPDU
  hsv(0.105 + h, 0.95, 1, pal, 6); // frame
  hsv(0.995 + h, 0.9, 1, pal, 9); // hot
  hsv(0.78 + h, 0.75, 0.62, pal, 12); // blocked
  hsv(0.46 + h, 0.8, 0.34, pal, 15); // switch body
  hsv(0.12 + h, 0.22, 1, pal, 18); // white hot
  hsv(0.5 + h, 0.12, 1, pal, 21); // root
  hsv(0.8 + h, 0.4, 1, pal, 24); // boot
  R.fill(3);
  G.fill(4);
  B.fill(9);
  const over = (o, r, g, b, a) => {
    R[o] += (r - R[o]) * a;
    G[o] += (g - G[o]) * a;
    B[o] += (b - B[o]) * a;
  };
  const disc = (cx, cy, rad, c, a, sf) => {
    const x0 = max(0, floor(cx - rad - sf)), x1 = min(W - 1, floor(cx + rad + sf)), y0 = max(0, floor(cy - rad - sf)), y1 = min(H - 1, floor(cy + rad + sf));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, v = a * cl((rad + sf * 0.5 - sqrt(dx * dx + dy * dy)) / sf, 0, 1);
        if (v > 0.004) over(y * W + x, pal[c], pal[c + 1], pal[c + 2], v);
      }
    }
  };
  const ring = (cx, cy, rad, w, c, a) => {
    const ex = rad + w + 1, x0 = max(0, floor(cx - ex)), x1 = min(W - 1, floor(cx + ex)), y0 = max(0, floor(cy - ex)), y1 = min(H - 1, floor(cy + ex));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, v = a * cl((w * 0.5 + 0.6 - abs(sqrt(dx * dx + dy * dy) - rad)) / 1.2, 0, 1);
        if (v > 0.004) over(y * W + x, pal[c], pal[c + 1], pal[c + 2], v);
      }
    }
  };
  // a cable, drawn as a capsule of width w; gap dims its middle; halo is a faint skirt
  const seg = (x1, y1, x2, y2, w, r, g, b, a, gap, halo) => {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1, L = sqrt(L2), pad = w * 0.5 + 2.4;
    const x0 = max(0, floor(min(x1, x2) - pad)), xe = min(W - 1, floor(max(x1, x2) + pad)), y0 = max(0, floor(min(y1, y2) - pad)), ye = min(H - 1, floor(max(y1, y2) + pad));
    for (let y = y0; y <= ye; y++) {
      const py = y + 0.5 - y1;
      for (let x = x0; x <= xe; x++) {
        const px = x + 0.5 - x1, t = (px * dx + py * dy) / L2, tc = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - tc * dx, ey = py - tc * dy, dd = sqrt(ex * ex + ey * ey);
        let c = cl((w * 0.5 + 0.6 - dd) / 1.2, 0, 1) + halo * cl((w * 0.5 + 2.2 - dd) / 2.2, 0, 1);
        if (c <= 0.004) continue;
        if (gap > 0) {
          const u = (t - 0.5) * L;
          c *= 1 - gap * exp(-(u * u) / 14);
        }
        over(y * W + x, r, g, b, min(1, c) * a);
      }
    }
  };
  const mixc = (c1, c2, f, out) => {
    out[0] = pal[c1] + (pal[c2] - pal[c1]) * f;
    out[1] = pal[c1 + 1] + (pal[c2 + 1] - pal[c1 + 1]) * f;
    out[2] = pal[c1 + 2] + (pal[c2 + 2] - pal[c1 + 2]) * f;
  };
  const col = [0, 0, 0];

  // cables
  for (let l = 0; l < nl; l++) {
    const g = st.lg[l];
    if (g < 0.02) continue;
    const a = st.la[l], b = st.lb[l], x1 = st.x[a], y1 = st.y[a], x2 = st.x[b], y2 = st.y[b], pa = 2 * l, pb = pa + 1;
    if (!st.lu[l]) {
      seg(x1, y1, x2, y2, 3, pal[18], pal[19], pal[20], g * g, 0, 0);
      continue;
    }
    if (st.role[pa] === 3 || st.role[pb] === 3) {
      mixc(12, 0, 0.18, col);
      seg(x1, y1, x2, y2, 2, col[0], col[1], col[2], 0.62 * g, 0.88, 0);
      for (let e = 0; e < 2; e++) {
        const p = pa + e;
        if (st.role[p] !== 3) continue;
        const s = e ? b : a, o = e ? a : b, ux = (st.x[o] - st.x[s]) / st.len[l], uy = (st.y[o] - st.y[s]) / st.len[l];
        const cx = st.x[s] + ux * (RS + 2.6), cy = st.y[s] + uy * (RS + 2.6);
        seg(cx - uy * 2.8, cy + ux * 2.8, cx + uy * 2.8, cy - ux * 2.8, 2.2, pal[12], pal[13], pal[14], g, 0, 0);
      }
    } else {
      const lv = min(LEV[st.pst[pa]], LEV[st.pst[pb]]), hot = sstep(0.4, 0.9, st.ld[l]);
      mixc(0, 18, hot * 0.9, col);
      seg(x1, y1, x2, y2, 2.5 + hot, col[0] * lv, col[1] * lv, col[2] * lv, g, 0, 0.14 * lv);
    }
  }

  // BPDU pulses, with a short tail
  for (let i = 0; i < st.bn; i++) {
    const p = st.bp[i], s = st.po[p], o = st.po[p ^ 1], tt = st.bt[i];
    for (let q = 0; q < 3; q++) {
      const u = tt - q * 0.05;
      if (u < 0) break;
      disc(st.x[s] + (st.x[o] - st.x[s]) * u, st.y[s] + (st.y[o] - st.y[s]) * u, 1.3 - q * 0.15, 3, 0.95 - q * 0.33, 0.9);
    }
  }

  // frames
  for (let i = 0; i < st.fn; i++) {
    const u = st.ft[i];
    if (u < 0) continue;
    const p = st.fp[i], s = st.po[p], o = st.po[p ^ 1];
    disc(st.x[s] + (st.x[o] - st.x[s]) * u, st.y[s] + (st.y[o] - st.y[s]) * u, 1.65, 6, 1, 0.9);
  }

  // sparks
  for (let i = 0; i < st.kn; i++) {
    const f = cl(st.kl[i] / 0.7, 0, 1);
    disc(st.kx[i], st.ky[i], 1.1 + 0.6 * f, f > 0.5 ? 18 : 6, f, 0.9);
  }

  // switches
  for (let s = 0; s < n; s++) {
    const x = st.x[s], y = st.y[s];
    if (st.down[s]) {
      disc(x, y, RS + 1, 15, 0.55, 1);
      ring(x, y, RS - 0.5, 1.3, 12, 0.5 + 0.4 * sin(st.ph[s]));
      continue;
    }
    const hv = sstep(0.18, 1.0, st.heat[s]), rr = st.rp[s] < 0 ? sstep(1.4, 3.2, st.rage[s]) : 0;
    const rad = RS * (1 + 0.1 * hv * sin(st.ph[s]));
    if (hv > 0.04) disc(x, y, rad + 6.5, 9, 0.2 * hv, 6);
    disc(x, y, rad + 1.1, 15, 0.9, 1);
    mixc(15, 9, sstep(0.08, 0.4, hv), col);
    for (let o = 0; o < 3; o++) col[o] += (pal[21 + o] - col[o]) * rr * 0.7;
    {
      const x0 = max(0, floor(x - rad - 2)), x1 = min(W - 1, floor(x + rad + 2)), y0 = max(0, floor(y - rad - 2)), y1 = min(H - 1, floor(y + rad + 2));
      for (let yy = y0; yy <= y1; yy++)
        for (let xx = x0; xx <= x1; xx++) {
          const dx = xx + 0.5 - x, dy = yy + 0.5 - y, dd = sqrt(dx * dx + dy * dy), c = cl((rad + 0.4 - dd) / 0.9, 0, 1);
          if (c > 0.004) over(yy * W + xx, col[0], col[1], col[2], c);
        }
    }
    mixc(0, 18, hv, col);
    for (let o = 0; o < 3; o++) col[o] += (pal[21 + o] - col[o]) * rr;
    const x0 = max(0, floor(x - rad - 2)), x1 = min(W - 1, floor(x + rad + 2)), y0 = max(0, floor(y - rad - 2)), y1 = min(H - 1, floor(y + rad + 2));
    for (let yy = y0; yy <= y1; yy++)
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y, c = cl((1.0 - abs(sqrt(dx * dx + dy * dy) - (rad - 0.8))) / 0.9, 0, 1);
        if (c > 0.004) over(yy * W + xx, col[0], col[1], col[2], c);
      }
    if (rr > 0.01)
      for (let q = 0; q < 2; q++) {
        const u = frac(st.rph + q * 0.5);
        ring(x, y, RS + 1 + 11 * u, 2, 21, 0.95 * rr * (1 - u));
      }
    if (st.flash[s] > 0.01) ring(x, y, RS + 1 + 8 * (1 - st.flash[s]), 1.6, 3, 0.8 * st.flash[s]);
    if (st.off[s] > 0) ring(x, y, RS + 1.2, 1.6, 24, 0.9);
    else if (st.glow[s] > 0.01) ring(x, y, RS + 1 + 9 * (1 - st.glow[s]), 1.8, 24, 0.9 * st.glow[s]);
  }

  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
