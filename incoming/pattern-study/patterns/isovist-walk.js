// ===== Patternflow pattern =====
// Title:   Isovist Walk
// Family:  isovist
// Idea:    Up to four unseen walkers wander a floor plan seen from above, each lighting exactly the polygon of floor it can see, so light fans through doorways and stops dead at corners while the floor already seen glows on as a fading ghost.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Isovist and visibility polygon (Michael Benedikt, 1979), pattern round 293
// Round:   293
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.2..4, Sight=-1..1, Walkers=-2..1
//
// Knob 1: Hue. Turns every lit colour, the ghost included, round the wheel. At 0 the walkers are amber, cyan, magenta and violet; at 0.5 blue, red, green and chartreuse. Each also wanders about 0.1 of the wheel (amber 0.03) on beats of 61 to 233 s. The plan stays blue grey.
// Knob 2: Pace. Walking speed, 3 LED a second per unit: 0.6 LED/s at 0.2, 6 LED/s at the opening value 2, 12 LED/s at 4. Doors, regrowing walls and colour beats keep their own clocks.
// Knob 3: Sight. At -1 a walker is a dim glow reaching 12 LED, its ghost half gone in 28 s. At the opening value 0 it sees 63 LED, a corridor's length, and the ghost lasts 90 s. At 1 sight is unlimited. The polygon is always the full 360 degrees, with no narrower field of view. Each reach also breathes by a quarter on beats of 41 to 67 s.
// Knob 4: Walkers. How many walkers are alive: 1 at -2, 3 at the opening value 0, 4 at 1. One between two counts fades in or out over about a second as it keeps walking.

const W = 64, H = 128, N = W * H, T = 3, MAXE = 1400, NBK = 512;
const { floor, abs, min, max, sqrt, exp, sin, cos, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hsv = (h, s, v, o) => {
  h -= floor(h);
  for (let k = 0; k < 3; k++) {
    const q = (h * 6 + [5, 3, 1][k]) % 6;
    o[k] = v * (1 - s * cl(min(q, 4 - q), 0, 1));
  }
};
const HUE0 = [0.1, 0.52, 0.88, 0.72], DS = [0.25, 0.85, 0.9, 0.9];
const DRIFT = [[83, 197], [127, 61], [71, 149], [101, 233]], BR = [23, 31, 37, 19], BS = [53, 41, 67, 47];
const WL = [64, 97, 53], WT = [47, 61, 83], WA = [0.5, 2.3, 4.1], WM = [0.28, 0.22, 0.17];
const FLOOR = [6, 7, 13], CORE = [28, 33, 46], RIM = [44, 51, 70];
const overlap = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
const fill = (occ, x0, y0, x1, y1, v) => {
  for (let y = max(0, y0); y < min(H, y1); y++) for (let x = max(0, x0); x < min(W, x1); x++) occ[y * W + x] = v;
};

// ------------------------------------------------------------ the plan
// A node is a floor rect; splitting puts a 3-LED wall with one doorway across it.
const mk = (x0, y0, x1, y1, depth) => ({ x0, y0, x1, y1, depth, kids: null, pieces: [], door: null, room: null });
const subtree = (nd, all, out = []) => {
  if (nd.kids) {
    if (all) out.push(nd);
    subtree(nd.kids[0], all, out), subtree(nd.kids[1], all, out);
  } else if (!all) out.push(nd);
  return out;
};
const inSub = (root, nd) => root === nd || (root.kids && (inSub(root.kids[0], nd) || inSub(root.kids[1], nd)));
function mkDoor(hz, t0, t1, g0, g1, slab, node, timer) {
  return { hz, t0, t1, g0, g1, gm: (g0 + g1) / 2, a: null, b: null, slab, claims: 0, node, timer };
}
function split(S, nd, anim) {
  const w = nd.x1 - nd.x0, h = nd.y1 - nd.y0;
  let hz = h > w * 1.1 ? true : w > h * 1.1 ? false : random() < 0.5;
  if ((hz ? h : w) < 29 && (hz ? w : h) >= 29) hz = !hz;
  const len = hz ? h : w;
  const leaf = () => (nd.room = { x0: nd.x0, y0: nd.y0, x1: nd.x1, y1: nd.y1, doors: [], seen: S.t - 60 - random() * 30 });
  if ((nd.depth > 0 && max(w, h) < 34 && random() < 0.45) || len < 24 || nd.depth >= 5) return leaf();
  // Doors in the walls around the node must not end up behind a new wall.
  const lo = hz ? nd.y0 : nd.x0;
  const blocks = S.doors.filter((d) => d.hz !== hz && (hz ? (d.t1 === nd.x0 || d.t0 === nd.x1) && d.g0 >= nd.y0 && d.g1 <= nd.y1 : (d.t1 === nd.y0 || d.t0 === nd.y1) && d.g0 >= nd.x0 && d.g1 <= nd.x1));
  let c = -1;
  for (let tries = 0; tries < 24 && c < 0; tries++) {
    const nar = 8 + floor(random() * 3);
    const a = random() < 0.3 ? (random() < 0.5 ? nar : len - T - nar) : 13 + floor(random() * (len - T - 25));
    if (a < 8 || len - T - a < 8) continue;
    if (!blocks.some((d) => overlap(d.g0, d.g1, lo + a - 2, lo + a + T + 2))) c = lo + a;
  }
  if (c < 0) return leaf();
  const a0 = hz ? nd.x0 : nd.y0, a1 = hz ? nd.x1 : nd.y1, dw = random() < 0.5 ? 5 : 6;
  const g0 = a0 + 2 + floor(random() * (a1 - a0 - 4 - dw + 1)), g1 = g0 + dw;
  const pc = hz ? [[nd.x0, c, g0, c + T, 0, 0], [g1, c, nd.x1, c + T, 0, 1]] : [[c, nd.y0, c + T, g0, 1, 0], [c, g1, c + T, nd.y1, 1, 1]];
  nd.pieces = pc.map(([x0, y0, x1, y1, dir, anchor]) => ({ x0, y0, x1, y1, dir, anchor, node: nd }));
  const delay = anim ? (nd.depth - S.rg.base) * 5.5 + random() * 0.8 : 0;
  for (const p of nd.pieces) anim ? addSlab(S, p, "grow", 0, 1, 1 / (4 + random() * 2), delay) : fill(S.occ, p.x0, p.y0, p.x1, p.y1, 1);
  // One doorway in four has a slab that slides it shut and open.
  const gap = hz ? { x0: g0, x1: g1, y0: c, y1: c + T, dir: 0 } : { x0: c, x1: c + T, y0: g0, y1: g1, dir: 1 };
  gap.anchor = random() < 0.5 ? 0 : 1;
  const sl = random() < 0.25, shut = sl && !anim && random() < 0.5 ? 1 : 0;
  nd.door = mkDoor(hz, c, c + T, g0, g1, sl ? addSlab(S, gap, "door", shut, shut, 1 / (6 + random() * 4), 0) : null, nd, 8 + random() * 25);
  S.doors.push(nd.door);
  nd.kids = hz ? [mk(nd.x0, nd.y0, nd.x1, c, nd.depth + 1), mk(nd.x0, c + T, nd.x1, nd.y1, nd.depth + 1)] : [mk(nd.x0, nd.y0, c, nd.y1, nd.depth + 1), mk(c + T, nd.y0, nd.x1, nd.y1, nd.depth + 1)];
  split(S, nd.kids[0], anim), split(S, nd.kids[1], anim);
}
// A slab is a wall that moves: a rect growing from one end, eased.
function addSlab(S, p, kind, u, tgt, rate, delay) {
  const s = { x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, dir: p.dir, anchor: p.anchor, u, tgt, rate, delay, kind, vx0: 0, vy0: 0, vx1: 0, vy1: 0 };
  S.slabs.push(s);
  vis(s);
  return s;
}
function vis(s) {
  const e = s.u * s.u * (3 - 2 * s.u), l = (s.dir === 0 ? s.x1 - s.x0 : s.y1 - s.y0) * e;
  s.vx0 = s.x0, s.vx1 = s.x1, s.vy0 = s.y0, s.vy1 = s.y1;
  if (s.dir === 0) s.anchor === 0 ? (s.vx1 = s.x0 + l) : (s.vx0 = s.x1 - l);
  else s.anchor === 0 ? (s.vy1 = s.y0 + l) : (s.vy0 = s.y1 - l);
}
const roomAt = (S, x, y) => S.rooms.find((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1) || null;
// Approach, middle and exit points of a door.
const doorPts = (d) => {
  const m = (d.t0 + d.t1) / 2, A = 4.5;
  return d.hz ? { a: [d.gm, d.t0 - A], m: [d.gm, m], b: [d.gm, d.t1 + A] } : { a: [d.t0 - A, d.gm], m: [m, d.gm], b: [d.t1 + A, d.gm] };
};
function rebuildNav(S) {
  S.rooms = subtree(S.root, false).filter((n) => n.room && !(S.rg && inSub(S.rg.node, n))).map((n) => n.room);
  for (const r of S.rooms) r.doors = [];
  for (const d of S.doors) {
    const p = doorPts(d);
    d.a = roomAt(S, p.a[0], p.a[1]), d.b = roomAt(S, p.b[0], p.b[1]);
    if (d.a && d.b) d.a.doors.push(d), d.b.doors.push(d);
  }
}
// Lattice corners of the standing walls, where a visibility polygon can bend.
function rebuildCorners(S) {
  const o = S.occ, c = S.cor, sd = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 1 : o[y * W + x]);
  let n = 0;
  for (let y = 1; y < H; y++)
    for (let x = 1; x < W; x++) {
      const a = sd(x - 1, y - 1), b = sd(x, y - 1), cc = sd(x - 1, y), d = sd(x, y), k = a + b + cc + d;
      if (k === 1 || k === 3 || (k === 2 && a === d)) c[2 * n] = x, c[2 * n + 1] = y, n++;
    }
  S.cn0 = n;
  S.dirty = false;
}
export function setup(params) {
  const f32 = (n) => new Float32Array(n), f64 = (n) => new Float64Array(n);
  const S = {
    occ: new Uint8Array(N), cor: f32(4700), cn0: 0, cn: 0, dirty: true, slabs: [], doors: [], rooms: [], root: null, rg: null, pend: null,
    rgT: 6 + random() * 8, wph: random() * 6.2832, wf: f32(N), edge: new Uint8Array(N), s: [f32(N), f32(N), f32(N)], m: [f32(N), f32(N), f32(N)],
    out: new Uint8Array(N * 3), walkers: [], t: 0, t0: 0, gm: 1, E: f64(6 * MAXE), F: f64(6 * MAXE), ord: new Uint16Array(MAXE),
    bk: new Int16Array(NBK + 1), col: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], wv: f32(2 * 3 * (W + H)),
  };
  fill(S.occ, 0, 0, W, 2, 1), fill(S.occ, 0, H - 2, W, H, 1), fill(S.occ, 0, 0, 2, H, 1), fill(S.occ, W - 2, 0, W, H, 1);
  S.root = mk(2, 2, W - 2, H - 2, 0);
  split(S, S.root, false);
  rebuildNav(S);
  rebuildCorners(S);
  params.s = S;
  for (let i = 0; i < 4; i++) S.walkers.push(mkWalker(S, i, S.rooms[floor(random() * S.rooms.length)]));
  // Start with 35 s of walking done, so the ghost is there from the first frame.
  for (const w of S.walkers) w.wt = w.i < 3 ? 1 : 0;
  for (let i = 0; i < 70; i++) tick(S, 0.5, [0, 2, 0, 0.06]);
  S.t0 = S.t;
}

// ---------------------------------------------------------- walkers
function mkWalker(S, i, room) {
  const x = room.x0 + 4 + random() * (room.x1 - room.x0 - 8), y = room.y0 + 4 + random() * (room.y1 - room.y0 - 8), a = random() * 6.2832;
  const w = { i, x, y, room, planRoom: room, wp: [{ x: x - 4 * cos(a), y: y - 4 * sin(a), tag: null }, { x, y, tag: null }], seg: null, wt: 0, ph: random() * 6.2832, planRooms: [] };
  ensure(S, w);
  segFor(w);
  return w;
}
const doorOpen = (d) => !d.slab || (d.slab.tgt === 0 && d.slab.u < 0.03);
function interior(r, m) {
  const mx = min(m, (r.x1 - r.x0) / 2 - 1), my = min(m, (r.y1 - r.y0) / 2 - 1);
  return [r.x0 + mx + random() * (r.x1 - r.x0 - 2 * mx), r.y0 + my + random() * (r.y1 - r.y0 - 2 * my)];
}
// The next door starts the shortest chain of open doors to the room longest without a walker. A region waiting to be
// rebuilt is left by the walkers inside it and not entered by the rest.
function nextDoor(S, w, room) {
  const pr = S.pend ? S.pend.rooms : null, first = new Map([[room, null]]), dist = new Map([[room, 0]]), q = [room];
  let best = null, bs = -1e9;
  for (let h = 0; h < q.length; h++) {
    const r = q[h];
    for (const d of r.doors) {
      const o = d.a === r ? d.b : d.a;
      if (!doorOpen(d) || first.has(o) || (pr && pr.has(o) && !pr.has(room))) continue;
      first.set(o, r === room ? d : first.get(r)), dist.set(o, dist.get(r) + 1), q.push(o);
      let sc = S.t - o.seen + random() * 55 - 4 * dist.get(o) + (pr && pr.has(room) && !pr.has(o) ? 200 : 0);
      for (const w2 of S.walkers) if (w2 !== w && (w2.room === o || w2.planRoom === o)) sc -= 40;
      if (sc > bs) bs = sc, best = o;
    }
  }
  return best && first.get(best);
}
function appendRoute(S, w) {
  const wp = w.wp, lp = wp[wp.length - 1], pp = wp[wp.length - 2], room = w.planRoom, d = nextDoor(S, w, room);
  const ix = lp.x - pp.x, iy = lp.y - pp.y, li = sqrt(ix * ix + iy * iy) || 1;
  if (random() < 0.8 || !d)
    for (let k = 0; k < 8; k++) {
      const c = interior(room, 3.5), dx = c[0] - lp.x, dy = c[1] - lp.y, dl = sqrt(dx * dx + dy * dy);
      if (dl < 7 && k < 7) continue;
      const q = { x: c[0], y: c[1], tag: null };
      if ((dx * ix + dy * iy) / (dl * li) > -0.3 || k === 7) {
        wp.push(q);
        break;
      }
    }
  if (!d) return;
  const p = doorPts(d), fwd = d.a === room, other = fwd ? d.b : d.a, A = fwd ? p.a : p.b, E = fwd ? p.b : p.a;
  d.claims++;
  w.planRooms.push(other);
  wp.push({ x: A[0], y: A[1], tag: null }, { x: p.m[0], y: p.m[1], tag: { enter: other } }, { x: E[0], y: E[1], tag: { leave: d } });
  w.planRoom = other;
}
function ensure(S, w) {
  for (let g = 0; w.wp.length < 5 && g < 6; g++) appendRoute(S, w);
  for (const q = w.wp[w.wp.length - 1]; w.wp.length < 4; ) w.wp.push({ x: q.x + 1, y: q.y, tag: null });
}
// One Hermite segment from wp[1] to wp[2], sampled for arc length.
function segFor(w) {
  const [p0, p1, p2] = w.wp, p3 = w.wp[3] || p2;
  const dl = sqrt((p2.x - p1.x) ** 2 + (p2.y - p1.y) ** 2), n = 14;
  const tan = (a, b) => {
    const x = b.x - a.x, y = b.y - a.y, l = sqrt(x * x + y * y) || 1;
    return [(x / l) * dl, (y / l) * dl];
  };
  const t1 = tan(p0, p2), t2 = tan(p1, p3), xs = new Float32Array(n + 1), ys = new Float32Array(n + 1), cum = new Float32Array(n + 1);
  for (let k = 0; k <= n; k++) {
    const t = k / n, u = t * t, v = u * t, a = 2 * v - 3 * u + 1, b = v - 2 * u + t, c = 3 * u - 2 * v, d = v - u;
    xs[k] = a * p1.x + b * t1[0] + c * p2.x + d * t2[0];
    ys[k] = a * p1.y + b * t1[1] + c * p2.y + d * t2[1];
    if (k) cum[k] = cum[k - 1] + sqrt((xs[k] - xs[k - 1]) ** 2 + (ys[k] - ys[k - 1]) ** 2);
  }
  w.seg = { xs, ys, cum, s: 0, len: cum[n], n };
}
function walk(S, w, dist) {
  for (let guard = 0; dist > 0 && guard < 20; guard++) {
    const g = w.seg, rem = g.len - g.s;
    if (dist < rem) {
      g.s += dist;
      break;
    }
    dist -= rem;
    const reached = w.wp.shift() && w.wp[1], tg = reached.tag;
    if (tg && tg.enter) {
      w.room = tg.enter;
      const i = w.planRooms.indexOf(tg.enter);
      if (i >= 0) w.planRooms.splice(i, 1);
    }
    if (tg && tg.leave) tg.leave.claims = max(0, tg.leave.claims - 1);
    ensure(S, w);
    segFor(w);
  }
  const g = w.seg;
  let k = 0;
  while (k < g.n - 1 && g.cum[k + 1] < g.s) k++;
  const f = (g.s - g.cum[k]) / max(1e-6, g.cum[k + 1] - g.cum[k]);
  w.x = g.xs[k] + (g.xs[k + 1] - g.xs[k]) * f;
  w.y = g.ys[k] + (g.ys[k + 1] - g.ys[k]) * f;
}

// ------------------------------------------------------- ray casting
// Standing walls by grid walk, moving slabs by box test. HA, HC: axis and coordinate of the face hit.
let HT = 0, HA = 0, HC = 0;
function castGrid(occ, ox, oy, dx, dy) {
  let ix = floor(ox), iy = floor(oy);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, tdx = dx !== 0 ? abs(1 / dx) : 1e30, tdy = dy !== 0 ? abs(1 / dy) : 1e30;
  let tx = dx > 0 ? (ix + 1 - ox) * tdx : dx < 0 ? (ox - ix) * tdx : 1e30, ty = dy > 0 ? (iy + 1 - oy) * tdy : dy < 0 ? (oy - iy) * tdy : 1e30;
  for (;;) {
    let t, ax;
    if (tx < ty) ix += sx, t = tx, tx += tdx, ax = 0;
    else iy += sy, t = ty, ty += tdy, ax = 1;
    if (ix < 0 || iy < 0 || ix >= W || iy >= H || occ[iy * W + ix]) {
      HT = t, HA = ax, HC = ax === 0 ? (sx > 0 ? ix : ix + 1) : sy > 0 ? iy : iy + 1;
      return;
    }
  }
}
function castSlabs(slabs, ox, oy, dx, dy) {
  for (const s of slabs) {
    if (s.vx1 - s.vx0 < 0.02 || s.vy1 - s.vy0 < 0.02) continue;
    let tn = -1e30, tf = 1e30, ax = 0;
    if (dx !== 0) {
      const a = (s.vx0 - ox) / dx, b = (s.vx1 - ox) / dx;
      tn = min(a, b), tf = max(a, b);
    } else if (ox < s.vx0 || ox > s.vx1) continue;
    if (dy !== 0) {
      const a = (s.vy0 - oy) / dy, b = (s.vy1 - oy) / dy, lo = min(a, b);
      if (lo > tn) tn = lo, ax = 1;
      tf = min(tf, max(a, b));
    } else if (oy < s.vy0 || oy > s.vy1) continue;
    if (tn <= tf && tn > 0 && tn < HT) HT = tn, HA = ax, HC = ax === 0 ? (dx > 0 ? s.vx0 : s.vx1) : dy > 0 ? s.vy0 : s.vy1;
  }
}

// ---------------------------------------------------------- the light
// The visibility polygon as wedges: two rays either side of every corner, sorted by angle, each holding the one wall face
// it sees. A pixel finds its wedge and asks which side of that face it is on; within half an LED of a wedge edge it blends
// with the neighbour, which keeps shadow edges straight and smooth.
function lightWalker(S, wk, R, A, d0, col, wt) {
  const ox = wk.x, oy = wk.y, cor = S.cor, E = S.E, F = S.F, ord = S.ord, bk = S.bk, lim = (R + 30) * (R + 30);
  let n = 0;
  for (let c = 0; c < S.cn && n < MAXE - 4; c++) {
    const dx = cor[2 * c] - ox, dy = cor[2 * c + 1] - oy, L2 = dx * dx + dy * dy;
    if (L2 < 0.16 || L2 > lim) continue;
    const L = sqrt(L2), ux = dx / L, uy = dy / L, base = n;
    let nh = 0;
    for (let s = -1; s <= 1; s += 2) {
      const vx = ux - s * 1e-4 * uy, vy = uy + s * 1e-4 * ux, p = vx / (abs(vx) + abs(vy));
      castGrid(S.occ, ox, oy, vx, vy);
      castSlabs(S.slabs, ox, oy, vx, vy);
      if (HT < L - 0.03) nh++;
      const e = 6 * n++;
      E[e] = vy < 0 ? 3 + p : 1 - p, E[e + 1] = HA, E[e + 2] = HC, E[e + 3] = (HA === 0 ? ox : oy) < HC ? 1 : -1, E[e + 4] = -vy, E[e + 5] = vx;
    }
    if (nh === 2) n = base;
  }
  if (n < 3) return;
  for (let i = 0; i < n; i++) ord[i] = i;
  ord.subarray(0, n).sort((a, b) => E[6 * a] - E[6 * b]);
  for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) F[6 * i + j] = E[6 * ord[i] + j];
  for (let b = 0, k = -1; b <= NBK; b++) {
    while (k + 1 < n && F[6 * (k + 1)] <= (b * 4) / NBK) k++;
    bk[b] = k;
  }
  const R2 = R * R, wf = S.wf, [sr, sg, sb] = S.s;
  const x0 = max(0, floor(ox - R)), x1 = min(W - 1, floor(ox + R)), y0 = max(0, floor(oy - R)), y1 = min(H - 1, floor(oy + R));
  const cr = col[0] * A * wt, cg = col[1] * A * wt, cb = col[2] * A * wt, fadeA = 0.65 * R, inv = 1 / (0.35 * R), id0 = 1 / d0;
  const covAt = (k, px, py) => {
    const q = 0.5 + F[6 * k + 3] * (F[6 * k + 2] - (F[6 * k + 1] === 0 ? px : py));
    return q < 0 ? 0 : q > 1 ? 1 : q;
  };
  const mix = (cov, t, k, px, py) => (t >= 0.5 ? cov : (t < 0 ? 0.5 : 0.5 + t) * cov + (t < 0 ? 0.5 : 0.5 - t) * covAt(k, px, py));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5, qy = py - oy;
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x, px = x + 0.5, qx = px - ox, d2 = qx * qx + qy * qy;
      if (wf[i] > 0.999 || d2 > R2) continue;
      const den = abs(qx) + abs(qy), p = qx / den, pa = den < 1e-6 ? 0 : qy < 0 ? 3 + p : 1 - p;
      let k = bk[(pa * (NBK / 4)) | 0];
      while (k + 1 < n && F[6 * (k + 1)] <= pa) k++;
      if (k < 0) k = n - 1;
      const k1 = k > 0 ? k - 1 : n - 1, k2 = k + 1 < n ? k + 1 : 0;
      let cov = covAt(k, px, py);
      cov = mix(cov, F[6 * k + 4] * qx + F[6 * k + 5] * qy, k1, px, py);
      cov = mix(cov, -(F[6 * k2 + 4] * qx + F[6 * k2 + 5] * qy), k2, px, py);
      if (cov < 0.003) continue;
      const d = sqrt(d2), q = d * id0;
      let I = cov / (1 + q * (1 + q * (0.5 + q * 0.17)));
      if (d > fadeA) I *= 1 - sm(0, 1, (d - fadeA) * inv);
      sr[i] += cr * I, sg[i] += cg * I, sb[i] += cb * I;
    }
  }
}

// ----------------------------------------------- the plan's own clocks
function stepSlabs(S, d) {
  for (let i = S.slabs.length - 1; i >= 0; i--) {
    const s = S.slabs[i];
    if (s.delay > 0) {
      s.delay -= d;
      continue;
    }
    if (s.u !== s.tgt) {
      const dd = s.tgt - s.u, st = s.rate * d;
      s.u = abs(dd) <= st ? s.tgt : s.u + (dd > 0 ? st : -st);
      vis(s);
    }
    if (s.kind === "grow" && s.u >= 1) fill(S.occ, s.x0, s.y0, s.x1, s.y1, 1), S.slabs.splice(i, 1), (S.dirty = true);
    else if (s.kind !== "door" && s.kind !== "grow" && s.u <= 0) S.slabs.splice(i, 1);
  }
}
const claimed = (S, rooms) => S.walkers.some((w) => rooms.has(w.room) || w.planRooms.some((r) => rooms.has(r)));
// A big region is picked to rebuild; it waits, shooing walkers out, until none is in or heading for it.
function pickRegion(S) {
  const tot = (W - 4) * (H - 4);
  let best = null, bs = 0;
  for (const nd of subtree(S.root, true)) {
    const ar = (nd.x1 - nd.x0) * (nd.y1 - nd.y0), sc = random() * ar;
    if (nd !== S.root && ar < 0.6 * tot && ar > 0.1 * tot && sc > bs) bs = sc, best = nd;
  }
  if (best) S.pend = { nd: best, rooms: new Set(subtree(best, false).map((l) => l.room)), t: 40 };
  return !!best;
}
// Its walls retract into the walls around it, then new ones grow.
function beginRegen(S, nd) {
  const sub = subtree(nd, true);
  for (const q of sub)
    for (const p of q.pieces) fill(S.occ, p.x0, p.y0, p.x1, p.y1, 0), addSlab(S, p, "shrink", 1, 0, 1 / (4 + random() * 2.5), random() * 1.2);
  S.doors = S.doors.filter((d) => {
    const mine = d.node && inSub(nd, d.node);
    if (mine && d.slab) d.slab.tgt = 0, d.slab.kind = "gone", d.slab.delay = 0;
    return !mine;
  });
  S.rg = { node: nd, phase: 0, base: nd.depth };
  nd.kids = null, nd.pieces = [], nd.door = null, nd.room = null;
  S.dirty = true;
  rebuildNav(S);
}
function stepRegen(S, d) {
  S.rgT -= d;
  const pd = S.pend, rg = S.rg;
  if (!rg) {
    if (pd) {
      pd.t -= d;
      const nd = pd.nd, near = S.walkers.some((w) => w.x > nd.x0 - 5 && w.x < nd.x1 + 5 && w.y > nd.y0 - 5 && w.y < nd.y1 + 5);
      if (!claimed(S, pd.rooms) && !near) S.pend = null, beginRegen(S, nd);
      else if (pd.t < 0) S.pend = null, (S.rgT = 3);
    } else if (S.rgT <= 0 && !pickRegion(S)) S.rgT = 4;
  } else if (rg.phase === 0) {
    if (!S.slabs.some((s) => s.kind === "shrink" || s.kind === "gone")) rg.phase = 1, split(S, rg.node, true);
  } else if (!S.slabs.some((s) => s.kind === "grow")) S.rg = null, (S.rgT = 4 + random() * 14), rebuildNav(S), (S.dirty = true);
}
function stepDoors(S, d) {
  for (const q of S.doors) {
    if (!q.slab) continue;
    q.timer -= d;
    if (q.timer > 0 || q.slab.u !== q.slab.tgt) continue;
    const cx = q.hz ? q.gm : (q.t0 + q.t1) / 2, cy = q.hz ? (q.t0 + q.t1) / 2 : q.gm;
    // A door closes only with nobody heading through it or within 10 LED.
    if (q.slab.tgt === 0 && (q.claims > 0 || S.walkers.some((w) => (w.x - cx) ** 2 + (w.y - cy) ** 2 < 100))) q.timer = 2;
    else q.slab.tgt = 1 - q.slab.tgt, (q.timer = 18 + random() * 45);
  }
}

// ----------------------------------------------------------- the frame
export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s;
  const kn = input.knobValues || [0, 2, 0, 0.06];
  tick(S, cl(dt || 0, 0, 0.1), kn);
  compose(S, kn[0]);
}

function tick(S, d, kn) {
  S.t += d;
  const pace = cl(kn[1], 0.2, 4), u = cl((kn[2] + 1) / 2, 0, 1), nw = cl(kn[3] + 3, 1, 4);
  stepSlabs(S, d), stepDoors(S, d), stepRegen(S, d);
  if (S.dirty) rebuildCorners(S);
  // Moving slabs add corners and wall coverage.
  let cn = S.cn0;
  const wf = S.wf, cor = S.cor;
  for (let i = 0; i < N; i++) wf[i] = S.occ[i];
  for (const s of S.slabs) {
    if (s.vx1 - s.vx0 < 0.05 || s.vy1 - s.vy0 < 0.05) continue;
    for (const [x, y] of [[s.vx0, s.vy0], [s.vx1, s.vy0], [s.vx0, s.vy1], [s.vx1, s.vy1]]) cor[2 * cn] = x, cor[2 * cn + 1] = y, cn++;
    for (let y = floor(s.vy0); y < Math.ceil(s.vy1); y++)
      for (let x = floor(s.vx0); x < Math.ceil(s.vx1); x++) {
        const cv = (min(s.vx1, x + 1) - max(s.vx0, x)) * (min(s.vy1, y + 1) - max(s.vy0, y));
        if (x >= 0 && y >= 0 && x < W && y < H && cv > wf[y * W + x]) wf[y * W + x] = cv;
      }
  }
  S.cn = cn;
  for (const w of S.walkers) {
    w.ph += d * 0.7;
    if (w.wt > 0.3) w.room.seen = S.t;
    walk(S, w, 3 * pace * d * (0.9 + 0.1 * sin(w.ph)));
    w.wt += (sm(0, 1, cl(nw - w.i, 0, 1)) - w.wt) * (1 - exp(-d / 0.8));
  }
  // Each colour wanders on two beats that never meet.
  const th = S.t - S.t0;
  for (let i = 0; i < 4; i++) hsv(HUE0[i] + DS[i] * (0.12 * sin((6.2832 * th) / DRIFT[i][0]) + 0.06 * sin((6.2832 * th) / DRIFT[i][1])), 0.88, 1, S.col[i]);
  S.gm = 1 + 0.3 * sin((6.2832 * S.t) / 43 + 1) + 0.2 * sin((6.2832 * S.t) / 71 + 4);
  const [sr, sg, sb] = S.s;
  sr.fill(0), sg.fill(0), sb.fill(0);
  const R0 = u > 0.985 ? 1e4 : 12 * exp(3.33 * u), A = 1.25;
  for (const w of S.walkers) {
    const R = R0 * (1 + 0.25 * sin((6.2832 * S.t) / BS[w.i] + w.i));
    if (w.wt > 0.004) lightWalker(S, w, R, A * (1 + 0.45 * sin((6.2832 * S.t) / BR[w.i])), cl(0.2 * R, 4, 20) * (1 + 0.25 * sin((6.2832 * S.t) / BR[w.i] + 2 + w.i)), S.col[w.i], w.wt);
  }
  // A wall takes the light of the floor it faces.
  const edge = S.edge;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      edge[i] = 0;
      if (wf[i] <= 0.999) continue;
      let r = 0, g = 0, b = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j < 0 || wf[j] > 0.999) continue;
        edge[i] = 1, r = max(r, sr[j]), g = max(g, sg[j]), b = max(b, sb[j]);
      }
      sr[i] = r, sg[i] = g, sb[i] = b;
    }
  // The ghost keeps each pixel's best light in a paler tone and lets it go with a half-life of 30 s (low Sight) to 90 s.
  const dec = exp((-0.6931 * d) / (28 + 62 * sm(0, 0.5, u)));
  for (let i = 0; i < N; i++) {
    const m = max(sr[i], sg[i], sb[i]);
    for (let c = 0; c < 3; c++) S.m[c][i] = max(S.m[c][i] * dec, 0.25 * (0.3 * S.s[c][i] + [0.385, 0.546, 0.7][c] * m));
  }
}

function compose(S, hue) {
  const [sr, sg, sb] = S.s, [mr, mg, mb] = S.m, wf = S.wf, edge = S.edge, out = S.out, wv = S.wv;
  for (const w of S.walkers) {
    if (w.wt < 0.01) continue;
    const c = S.col[w.i];
    for (let y = max(0, floor(w.y) - 2); y <= min(H - 1, floor(w.y) + 2); y++)
      for (let x = max(0, floor(w.x) - 2); x <= min(W - 1, floor(w.x) + 2); x++) {
        const dx = x + 0.5 - w.x, dy = y + 0.5 - w.y, g = exp(-(dx * dx + dy * dy) / 1.1) * w.wt * 2.6, i = y * W + x;
        sr[i] += (0.4 * c[0] + 0.6) * g, sg[i] += (0.4 * c[1] + 0.6) * g, sb[i] += (0.4 * c[2] + 0.6) * g;
      }
  }
  // Three slow plane waves, 53 to 97 LED long, drift across the ghost: sin(kx + ky + phase) from column and row tables.
  for (let k = 0; k < 3; k++) {
    const kk = 6.2832 / WL[k], ph = (6.2832 * S.t) / WT[k] + S.wph * (k + 1), cx = kk * cos(WA[k]), cy = kk * sin(WA[k]), o = 2 * k * (W + H);
    for (let x = 0; x < W; x++) wv[o + 2 * x] = sin(cx * x + ph), wv[o + 2 * x + 1] = cos(cx * x + ph);
    for (let y = 0; y < H; y++) wv[o + 2 * W + 2 * y] = cos(cy * y), wv[o + 2 * W + 2 * y + 1] = sin(cy * y);
  }
  // Hue turns every lit colour, the ghost too, about the grey axis of RGB.
  const th = 6.2832 * hue, cc = cos(th), sn = sin(th) / 1.732, oo = (1 - cc) / 3, h0 = cc + oo, h1 = oo - sn, h2 = oo + sn;
  for (let i = 0; i < N; i++) {
    const a = wf[i], x = i % W, y = (i / W) | 0, la = 1 - 0.55 * a, wc = edge[i] ? RIM : CORE;
    let g2 = S.gm;
    for (let k = 0; k < 3; k++) {
      const o = 2 * k * (W + H);
      g2 += WM[k] * (wv[o + 2 * x] * wv[o + 2 * W + 2 * y] + wv[o + 2 * x + 1] * wv[o + 2 * W + 2 * y + 1]);
    }
    g2 = max(0.15, g2);
    const bm = max(0.35, 1 + 1.1 * (g2 - S.gm) + 0.3 * (S.gm - 1));
    const r0 = sr[i] + mr[i] * g2, r1 = sg[i] + mg[i] * g2, r2 = sb[i] + mb[i] * g2;
    const e = [max(0, h0 * r0 + h1 * r1 + h2 * r2), max(0, h2 * r0 + h0 * r1 + h1 * r2), max(0, h1 * r0 + h2 * r1 + h0 * r2)], m = max(e[0], e[1], e[2]);
    // Tone map that keeps the hue; the brightest light bleeds to white.
    const tm = 1 - exp(-m), k = m > 0.002 ? tm / m : 0, wh = m > 0.002 ? max(0, tm - 0.65) * 1.2 : 0;
    for (let c = 0; c < 3; c++) out[3 * i + c] = cl(bm * (FLOOR[c] + (wc[c] - FLOOR[c]) * a) + (e[c] * k + wh * (1 - e[c] * k)) * la * 255, 0, 255);
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const o = S.out;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = 3 * (y * W + x);
      display.setPixel(x, y, o[i] | 0, o[i + 1] | 0, o[i + 2] | 0);
    }
}
