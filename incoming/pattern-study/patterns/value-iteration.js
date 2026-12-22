// ===== Patternflow pattern =====
// Title:   Value Iteration
// Family:  reinforcement
// Idea:    A 16 by 32 grid of lit tiles is laid out as rooms, doorways and thin walls, two tiles hold a prize, and every tile is coloured by what it is worth, found by Bellman sweeps run over and over, so the gold of a prize spreads one tile a sweep along the corridors, bends round the walls, and drains and forms again across the whole map each time a prize jumps to a far room, while soft lights roll downhill on that value and burst white when they arrive.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dynamic programming (Richard Bellman, 1957, from memory), the value-iteration backup V(s) <- max_a sum_s' P(s'|s,a) [r + gamma V(s')] and the slipping grid world as taught in Sutton and Barto's Reinforcement Learning (1998, from memory), original drawing, pattern round 289
// Round:   289
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Reach=0.5..4, Slip=-1..1, Sweeps=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put); on top of that the palette leans up to 0.07 of a turn either way, slowly, over a minute or two. At 0 a tile's worth runs from deep indigo (nothing) through blue, teal and green to orange gold (a prize), the walls are near black with a lit edge and the lights are ivory.
// Knob 2: Reach. 0.5 to 4, opening at 2. The discount gamma, set by how many steps the future counts for, 1 / (1 - gamma) = 5 x 40 ^ ((K2 - 0.5) / 3.5): gamma 0.80 at 0.5, 0.959 at the opening, 0.995 at 4. Low, only the tiles round a prize are lit and the rest sit in indigo. High, the whole map is warm and the far corridors are still green.
// Knob 3: Slip. -1 to 1, opening at 0. The chance that a move does not go where it was aimed, 0.18 x 3.5 ^ K3: 0.05 at -1, 0.18 at the opening, 0.63 at 1. The rest of a slip goes to the two sides, half each, and a move into a wall means staying put. A high slip sinks the worth of the tiles beside walls and cliffs and makes the lights stumble sideways.
// Knob 4: Sweeps. -1 to 1, opening at 0.06. How many Bellman sweeps run a second, 10 x 5 ^ K4: 2 at -1, 11 at the opening, 50 at 1. One sweep moves a front one tile, so at 2 a prize's gold takes half a minute to cross the map and at 50 the map is mended in a second or two. A tile that a sweep has just raised flashes, so a front shows as a ring.
//
// The model. The map is 16 by 32 tiles, 4 LED to a tile (a 3 by 3 LED tile and a 1 LED seam), each open or wall. An open tile has four moves. A move goes where it was aimed with chance 1 - p, to either side with p / 2 each, and into a wall or off the map it leaves you where you are (p is the slip, K3).
// Two tiles are prizes and a few are cliffs, and these hold their value: R for a prize and -0.6 for a cliff. Prize A wanders between 0.68 and 1.0 and prize B between 0.51 and 0.85, each a sum of two slow sines (periods 73 and 119 s, 57 and 96 s). Every other open tile takes the Bellman backup, all at once (a Jacobi sweep, so a front moves exactly one tile a sweep):
// V(s) <- gamma max_a [ (1 - p) V(s + a) + p / 2 V(s + a left) + p / 2 V(s + a right) ], gamma from K2. Holding the prize's value instead of paying it once on entry gives gamma times the usual V, with the same bracket for every move, so the greedy policy is the same. The lights walk it: the move with the best bracket, read off the V on the map at that moment, finished or not.
// Check. On a 5 by 5 grid with one prize of 1 in the corner, p = 0, gamma 0.9 and then 0.5, 40 sweeps from V = 0 gave V = gamma ^ d on every tile, d being the breadth-first distance to the prize. The largest gap was 3e-8 for 0.9 and 0 for 0.5 (float32 rounding). With a wall across the middle and one door (d up to 12) the same held. With p = 0.18 on a 9 by 9 grid with a wall, V sat 2 to 22 percent below gamma ^ d, a tile beside a cliff was 11 percent lower than without it (0.505 and 0.569), and one more sweep on the converged map changed nothing.
// The sweeps need about d + 1 turns to settle, so the map is swept 700 times before the first frame and the lights are walked for 15 s: it opens finished, and a second later prize A jumps, so the first thing seen is the map being mended.
//
// What is drawn for the eye is my own choice. The rooms come from recursive division: a wall line is cut across a block at least 3 tiles from its edges, a door or two is left in it where no later wall can cross, and each half is divided again until a coin says stop. The maker redraws until the wall is 16 to 23 percent and all open tiles are joined (checked again after every change).
// Prize A jumps to a far room every 16 to 40 s and prize B every 9 to 19 s, and the old tile slides back into the map. Every 40 to 95 s a doorway closes and a thin wall opens where it saves at least 10 steps, and every 70 to 150 s a cliff strip of 2 or 3 tiles is lifted and set down in another room, so the best route changes under the lights.
// A pixel's colour is the worth of the open tiles round it, blended with bilinear weights that skip walls, so value never leaks through a wall. The ramp runs wine at -0.6, indigo at 0, blue, teal, green, olive, orange and gold at 1, on V ^ 0.65 (the exponent stretches to 1.85 as gamma goes to 0.995, so a map of high values keeps a gradient) and the exponent breathes by up to 30 percent over a minute or two. Seams are at half the tile's colour and tile corners a little dim.
// A wall is near black and takes a lit edge from the open map beside it. A prize has a soft breathing glow, a ring when it arrives and a flare when a light reaches it. The 10 lights are soft discs about 2 LED in radius with a tail 2 to 3 LED wide that fades over 0.7 s (not arrows). A light bursts white at a prize and crimson at a cliff and is born again far from the prizes. One with no better move, on a hill the sweeps have not flattened, is let go after 2 s.

const W = 64, H = 128;
const GW = 16, GH = 32, NC = GW * GH;
const { floor, exp, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

const NAG = 10;
const RCLIFF = -0.6;
const MINR = 3;
const WALLC = [0.07, 0.08, 0.13];
const SEAMK = 0.5;
const WFADE = 1.5;     // seconds a wall takes to grow or dissolve

// ---- the grid and the Bellman sweep (pure, sizes passed in)
function buildNb(wall, gw, gh, nb) {
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const c = y * gw + x;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        nb[c * 4 + d] = nx < 0 || ny < 0 || nx >= gw || ny >= gh || wall[ny * gw + nx] ? c : ny * gw + nx;
      }
    }
}

// one synchronous sweep from V into V2; terminal tiles hold their value; fl keeps the largest rise
function sweep(V, V2, fl, nb, wall, term, tv, n, gamma, slip) {
  const pm = 1 - slip, ps = 0.5 * slip;
  for (let c = 0; c < n; c++) {
    if (wall[c]) { V2[c] = 0; continue; }
    if (term[c]) { V2[c] = tv[c]; continue; }
    const o = c * 4, a = V[nb[o]], b = V[nb[o + 1]], d = V[nb[o + 2]], e = V[nb[o + 3]];
    let q = pm * a + ps * (b + e);
    const q1 = pm * b + ps * (d + a); if (q1 > q) q = q1;
    const q2 = pm * d + ps * (e + b); if (q2 > q) q = q2;
    const q3 = pm * e + ps * (a + d); if (q3 > q) q = q3;
    const nv = gamma * q, dv = nv - V[c];
    if (fl && dv > fl[c]) fl[c] = dv;
    V2[c] = nv;
  }
}

// ---- rooms by recursive division; doors never sit where a later wall could cross them
function divide(wall, R, depth) {
  const x0 = R.x0, y0 = R.y0, x1 = R.x1, y1 = R.y1, w = x1 - x0 + 1, h = y1 - y0 + 1;
  const okH = [], okV = [];
  for (let y = y0 + MINR; y <= y1 - MINR; y++) if (!R.lef.includes(y) && !R.rig.includes(y)) okH.push(y);
  for (let x = x0 + MINR; x <= x1 - MINR; x++) if (!R.top.includes(x) && !R.bot.includes(x)) okV.push(x);
  if (!okH.length && !okV.length) return;
  if (depth > 0 && w * h < 44 && Math.random() < 0.5) return;
  let horiz;
  if (okH.length && okV.length) horiz = h > w * 1.15 ? true : w > h * 1.15 ? false : Math.random() < 0.5;
  else horiz = okH.length > 0;
  const pick = (a) => a[floor(Math.random() * a.length)];
  if (horiz) {
    const wy = pick(okH);
    for (let x = x0; x <= x1; x++) wall[wy * GW + x] = 1;
    const doors = [x0 + floor(Math.random() * w)];
    if (w >= 9 && Math.random() < 0.55) { const d2 = x0 + floor(Math.random() * w); if (abs(d2 - doors[0]) >= 4) doors.push(d2); }
    for (const d of doors) wall[wy * GW + d] = 0;
    divide(wall, { x0, y0, x1, y1: wy - 1, top: R.top, bot: doors, lef: R.lef.filter((r) => r < wy), rig: R.rig.filter((r) => r < wy) }, depth + 1);
    divide(wall, { x0, y0: wy + 1, x1, y1, top: doors, bot: R.bot, lef: R.lef.filter((r) => r > wy), rig: R.rig.filter((r) => r > wy) }, depth + 1);
  } else {
    const wx = pick(okV);
    for (let y = y0; y <= y1; y++) wall[y * GW + wx] = 1;
    const doors = [y0 + floor(Math.random() * h)];
    if (h >= 9 && Math.random() < 0.55) { const d2 = y0 + floor(Math.random() * h); if (abs(d2 - doors[0]) >= 4) doors.push(d2); }
    for (const d of doors) wall[d * GW + wx] = 0;
    divide(wall, { x0, y0, x1: wx - 1, y1, top: R.top.filter((c) => c < wx), bot: R.bot.filter((c) => c < wx), lef: R.lef, rig: doors }, depth + 1);
    divide(wall, { x0: wx + 1, y0, x1, y1, top: R.top.filter((c) => c > wx), bot: R.bot.filter((c) => c > wx), lef: doors, rig: R.rig }, depth + 1);
  }
}

// breadth-first distance from src through tiles that are not wall (and not blocked); -1 where unreached
const _q = new Int16Array(NC);
function bfs(wall, blocked, src, out, skip) {
  out.fill(-1);
  let qh = 0, qt = 0;
  out[src] = 0; _q[qt++] = src;
  while (qh < qt) {
    const c = _q[qh++], x = c % GW, y = (c / GW) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const m = ny * GW + nx;
      if (out[m] >= 0 || wall[m] || m === skip || (blocked && blocked[m])) continue;
      out[m] = out[c] + 1; _q[qt++] = m;
    }
  }
  return qt;
}
const _d = new Int16Array(NC);
// are all the tiles that are neither wall nor blocked one piece?
function connected(wall, blocked) {
  let n = 0, first = -1;
  for (let c = 0; c < NC; c++) if (!wall[c] && !(blocked && blocked[c])) { n++; if (first < 0) first = c; }
  return first < 0 || bfs(wall, blocked, first, _d, -1) === n;
}

function makeMap(wall) {
  for (let tries = 0; tries < 80; tries++) {
    wall.fill(0);
    divide(wall, { x0: 0, y0: 0, x1: GW - 1, y1: GH - 1, top: [], bot: [], lef: [], rig: [] }, 0);
    let n = 0;
    for (let i = 0; i < NC; i++) n += wall[i];
    const f = n / NC;
    if (f >= 0.16 && f <= 0.23 && connected(wall, null)) return;
  }
}

// ---- colour
const RAMP = [
  [-0.6, 0.2, 0.03, 0.17],
  [0.0, 0.2, 0.1, 0.42],
  [0.07, 0.16, 0.16, 0.54],
  [0.18, 0.1, 0.28, 0.62],
  [0.32, 0.06, 0.42, 0.62],
  [0.48, 0.08, 0.54, 0.54],
  [0.66, 0.2, 0.6, 0.36],
  [0.8, 0.4, 0.52, 0.17],
  [0.91, 0.78, 0.44, 0.1],
  [1.0, 1.0, 0.52, 0.1],
];
function ramp(v, o) {
  v = cl(v, RAMP[0][0], 1);
  let j = 1;
  while (j < RAMP.length - 1 && v > RAMP[j][0]) j++;
  const a = RAMP[j - 1], b = RAMP[j], f = (v - a[0]) / (b[0] - a[0]);
  o[0] = mx(a[1], b[1], f); o[1] = mx(a[2], b[2], f); o[2] = mx(a[3], b[3], f);
}
const _c = [0, 0, 0];

// the tile's 3 by 3 bevel: corners a little darker
const BEV = [0.8, 0.93, 0.8, 0.93, 1.0, 0.93, 0.8, 0.93, 0.8];

export function setup(params) {
  const S = {
    t: 0, first: true, k: null, acc: 0, sacc: 0,
    gamma: 0.959, slip: 0.18, sps: 11,
    wall: new Uint8Array(NC), wg: new Uint8Array(NC), wt: new Float32Array(NC), wdel: new Float32Array(NC),
    term: new Uint8Array(NC), tv: new Float32Array(NC), nb: new Int16Array(NC * 4),
    V: new Float32Array(NC), V2: new Float32Array(NC), vd: new Float32Array(NC), fl: new Float32Array(NC),
    goals: [], ghosts: [], cliffs: [], bursts: [], agents: [], recent: [],
    F: new Float32Array(W * H), col: new Float32Array(NC * 3), buf: new Float32Array(W * H * 3),
    tBig: 0, tSmall: 0, tWall: 0, tCliff: 0,
  };
  makeMap(S.wall);
  S.wg.set(S.wall); S.wt.set(S.wall);
  buildNb(S.wall, GW, GH, S.nb);
  params.s = S;
}

// ---- placing things
function openCell(S, c) { return !S.wall[c] && !S.wg[c] && !S.term[c]; }
function cheb(a, b) { return max(abs((a % GW) - (b % GW)), abs(((a / GW) | 0) - ((b / GW) | 0))); }
function eu(a, b) { const dx = (a % GW) - (b % GW), dy = ((a / GW) | 0) - ((b / GW) | 0); return sqrt(dx * dx + dy * dy); }
const cx = (c) => (c % GW) * 4 + 1.5, cy = (c) => ((c / GW) | 0) * 4 + 1.5;

function pickGoalCell(S, other, old) {
  let best = -1, bs = -1;
  for (let i = 0; i < 28; i++) {
    const c = floor(Math.random() * NC);
    if (!openCell(S, c) || S.cliffs.some((g) => g.some((q) => cheb(q, c) <= 1))) continue;
    let s = 99;
    for (const r of S.recent) s = min(s, eu(r, c));
    if (other >= 0) s = min(s, eu(other, c) * 0.8);
    if (old >= 0) s = min(s, eu(old, c));
    if (s > bs) { bs = s; best = c; }
  }
  for (let c = 0; best < 0 && c < NC; c++) if (openCell(S, c)) best = c;
  return best;
}

function setGoal(S, g, c, quiet) {
  if (g.c >= 0) {
    S.term[g.c] = 0;
    S.ghosts.push({ c: g.c, amp: g.amp * 0.9, rgb: g.rgb });
    S.recent.push(g.c); if (S.recent.length > 30) S.recent.shift();
  }
  g.c = c; g.amp = quiet ? 1 : 0;
  S.term[c] = 1; S.tv[c] = g.R; S.V[c] = g.R;
  if (!quiet) S.bursts.push({ x: cx(c), y: cy(c), age: 0, life: 1.3, kind: 2, rgb: g.rgb });
}

function placeStrip(S) {
  for (let tries = 0; tries < 40; tries++) {
    const len = 2 + floor(Math.random() * 2), horiz = Math.random() < 0.5;
    const c0 = floor(Math.random() * NC), x0 = c0 % GW, y0 = (c0 / GW) | 0;
    const cells = [];
    let ok = true;
    for (let i = 0; i < len && ok; i++) {
      const x = x0 + (horiz ? i : 0), y = y0 + (horiz ? 0 : i);
      if (x >= GW || y >= GH) { ok = false; break; }
      cells.push(y * GW + x);
    }
    if (!ok) continue;
    let walls = 0;
    for (const c of cells) {
      if (!openCell(S, c)) { ok = false; break; }
      const x = c % GW, y = (c / GW) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || S.wg[ny * GW + nx]) walls++;
      }
      for (const g of S.goals) if (cheb(g.c, c) <= 3) ok = false;
      for (const g of S.cliffs) for (const q of g) if (cheb(q, c) <= 2) ok = false;
    }
    if (!ok || walls > 5 + len) continue;
    // the rest of the map must stay in one piece without these tiles
    const block = new Uint8Array(NC);
    for (const g of S.cliffs) for (const q of g) block[q] = 1;
    for (const c of cells) block[c] = 1;
    if (!connected(S.wg, block)) continue;
    for (const c of cells) { S.term[c] = 1; S.tv[c] = RCLIFF; S.V[c] = RCLIFF; }
    S.cliffs.push(cells);
    return;
  }
}

function liftStrip(S) {
  if (!S.cliffs.length) return;
  const g = S.cliffs.splice(floor(Math.random() * S.cliffs.length), 1)[0];
  for (const c of g) S.term[c] = 0;
  placeStrip(S);
}

// a doorway closes and a thin wall opens
function wallEvent(S) {
  const wg = S.wg;
  const isOpen = (x, y) => x >= 0 && y >= 0 && x < GW && y < GH && !wg[y * GW + x];
  let n = 0;
  for (let c = 0; c < NC; c++) n += wg[c];
  const frac = n / NC;
  const nearGoal = (c) => S.goals.some((g) => cheb(g.c, c) <= 2) || S.cliffs.some((g) => g.some((q) => cheb(q, c) <= 1));
  // opener: a wall tile with open tiles on two opposite sides, the one that saves the most steps
  let oc = -1, ob = 9;
  if (frac > 0.17) {
    for (let i = 0; i < 40; i++) {
      const c = floor(Math.random() * NC);
      if (!wg[c] || S.wdel[c] > 0) continue;
      const x = c % GW, y = (c / GW) | 0;
      let a = -1, b = -1;
      if (isOpen(x, y - 1) && isOpen(x, y + 1) && !isOpen(x - 1, y) && !isOpen(x + 1, y)) { a = (y - 1) * GW + x; b = (y + 1) * GW + x; }
      else if (isOpen(x - 1, y) && isOpen(x + 1, y) && !isOpen(x, y - 1) && !isOpen(x, y + 1)) { a = y * GW + x - 1; b = y * GW + x + 1; }
      if (a < 0) continue;
      bfs(wg, null, a, _d, c);
      const dd = _d[b] < 0 ? 99 : _d[b];
      if (dd > ob) { ob = dd; oc = c; }
    }
  }
  // closer: a doorway tile whose loss leaves the map in one piece
  let cc = -1;
  if (frac < 0.235) {
    for (let i = 0; i < 40 && cc < 0; i++) {
      const c = floor(Math.random() * NC);
      if (wg[c] || S.term[c] || S.wdel[c] > 0 || nearGoal(c) || c === oc) continue;
      const x = c % GW, y = (c / GW) | 0;
      const door = (!isOpen(x, y - 1) && !isOpen(x, y + 1) && isOpen(x - 1, y) && isOpen(x + 1, y)) || (!isOpen(x - 1, y) && !isOpen(x + 1, y) && isOpen(x, y - 1) && isOpen(x, y + 1));
      if (!door) continue;
      wg[c] = 1;
      const ok = connected(wg, null);
      wg[c] = 0;
      if (ok) cc = c;
    }
  }
  if (oc >= 0) { wg[oc] = 0; S.wdel[oc] = 1e-3; }
  if (cc >= 0) { wg[cc] = 1; S.wdel[cc] = 1e-3; }
}

// ---- the lights
function spawn(S, a, first) {
  let best = -1, bv = 9;
  for (let i = 0; i < 5; i++) {
    const c = floor(Math.random() * NC);
    if (!openCell(S, c) || S.cliffs.some((g) => g.some((q) => cheb(q, c) <= 1))) continue;
    if (S.goals.some((g) => cheb(g.c, c) < 5)) continue;
    const v = S.V[c];
    if (v < bv) { bv = v; best = c; }
  }
  if (best < 0) best = floor(Math.random() * NC);
  a.c = a.n = best; a.u = 1; a.x = cx(best); a.y = cy(best);
  a.head = floor(Math.random() * 4); a.age = 0; a.stuck = 0; a.dead = 0; a.out = false; a.jump = true;
  a.sd = rnd(0.25, 0.34); a.zig = Math.random() < 0.4; a.vis = first ? 1 : 0;
}

function decide(S, a) {
  const c = a.c, nb = S.nb, V = S.V, o = c * 4, pm = 1 - S.slip, ps = 0.5 * S.slip;
  const v = [V[nb[o]], V[nb[o + 1]], V[nb[o + 2]], V[nb[o + 3]]];
  let ba = a.head, bq = -9, top = -9;
  for (let d = 0; d < 4; d++) {
    const q = pm * v[d] + ps * (v[(d + 1) & 3] + v[(d + 3) & 3]);
    if (q > top) top = q;
    const s = q + abs(q) * ((d === a.head ? (a.zig ? -0.0007 : 0.0016) : 0) + Math.random() * 1e-4);
    if (s > bq) { bq = s; ba = d; }
  }
  // a tile with no better move than staying (but not one with nothing at all to climb)
  if (V[c] > 2e-3 && top <= V[c] * 1.0005) a.stuck += a.sd; else a.stuck = 0;
  a.head = ba;
  const r = Math.random();
  const dir = r < S.slip * 0.5 ? (ba + 1) & 3 : r < S.slip ? (ba + 3) & 3 : ba;
  a.n = nb[o + dir];
}

function stepAgent(S, a, dt) {
  if (a.dead > 0) { a.dead -= dt; if (a.dead <= 0) spawn(S, a, false); return; }
  a.age += dt;
  a.vis = a.out ? a.vis - dt / 0.5 : min(1, a.vis + dt / 0.45);
  if (a.out && a.vis <= 0) { spawn(S, a, false); return; }
  if (!a.out && (a.stuck > 2 || a.age > 45)) a.out = true;
  a.u += dt / a.sd;
  while (a.u >= 1) {
    a.u -= 1;
    a.c = a.n;
    if (S.term[a.c]) {
      const big = S.tv[a.c] > 0;
      S.bursts.push({ x: cx(a.c), y: cy(a.c), age: 0, life: big ? 0.9 : 0.7, kind: big ? 0 : 1, rgb: null });
      if (big) { const g = S.goals.find((q) => q.c === a.c); if (g) g.kick = 1; }
      a.dead = rnd(0.4, 1.4); a.vis = 0;
      return;
    }
    decide(S, a);
  }
  if (S.wall[a.n] || S.wall[a.c]) { a.out = true; }
  const rx = mx(cx(a.c), cx(a.n), a.u), ry = mx(cy(a.c), cy(a.n), a.u);
  if (a.jump) { a.x = rx; a.y = ry; a.jump = false; return; }
  const al = 1 - exp(-dt / 0.09), nx = a.x + (rx - a.x) * al, ny = a.y + (ry - a.y) * al;
  // lay the tail: a soft 2 to 3 LED wide line from the last place to this one
  const dx = nx - a.x, dy = ny - a.y, len = sqrt(dx * dx + dy * dy), steps = max(1, Math.ceil(len / 0.6)), F = S.F;
  const amp = 0.95 * sm(0, 1, a.vis);
  for (let s = 1; s <= steps; s++) {
    const px = a.x + (dx * s) / steps, py = a.y + (dy * s) / steps;
    const ix = floor(px), iy = floor(py);
    for (let yy = iy - 3; yy <= iy + 3; yy++) {
      if (yy < 0 || yy >= H) continue;
      for (let xx = ix - 3; xx <= ix + 3; xx++) {
        if (xx < 0 || xx >= W) continue;
        const ex = xx + 0.5 - px, ey = yy + 0.5 - py, v = amp * exp(-(ex * ex + ey * ey) / 2.6);
        const o = yy * W + xx;
        if (v > F[o]) F[o] = v;
      }
    }
  }
  a.x = nx; a.y = ny;
}

function stepSim(S, d, events) {
  S.t += d;
  const g = S.goals;
  // the prizes wander in size, slowly and out of step, and the sweeps carry the change out over the map
  const tt = S.t;
  g[0].R = 0.84 + 0.16 * (0.6 * sin(tt / 11.7 + 0.4) + 0.4 * sin(tt / 18.9 + 2));
  g[1].R = 0.68 + 0.17 * (0.6 * sin(tt / 9.1 + 2.2) + 0.4 * sin(tt / 15.3 + 0.5));
  for (const q of g) if (q.c >= 0) S.tv[q.c] = q.R;
  if (events) {
    S.tBig -= d; S.tSmall -= d; S.tWall -= d; S.tCliff -= d;
    if (S.tBig <= 0) { setGoal(S, g[0], pickGoalCell(S, g[1].c, g[0].c), false); S.tBig = rnd(16, 40); }
    if (S.tSmall <= 0) { setGoal(S, g[1], pickGoalCell(S, g[0].c, g[1].c), false); S.tSmall = rnd(9, 19); }
    if (S.tWall <= 0) { wallEvent(S); S.tWall = rnd(40, 95); }
    if (S.tCliff <= 0) { liftStrip(S); S.tCliff = rnd(70, 150); }
  }
  // walls grow and dissolve; the move rules follow when a wall is half there
  let flip = false;
  for (let c = 0; c < NC; c++) {
    if (S.wdel[c] > 0) { S.wdel[c] += d; if (S.wdel[c] < 0.4) continue; S.wdel[c] = 0.4; }
    const tgt = S.wg[c], w0 = S.wt[c];
    if (w0 === tgt) continue;
    const w1 = tgt > w0 ? min(tgt, w0 + d / WFADE) : max(tgt, w0 - d / WFADE);
    S.wt[c] = w1;
    if (S.wall[c] !== tgt && (tgt ? w1 >= 0.5 : w1 <= 0.5)) {
      S.wall[c] = tgt; flip = true;
      if (!tgt) {
        let m = 0;
        for (let q = 0; q < 4; q++) m = max(m, S.V[S.nb[c * 4 + q]]);
        S.V[c] = S.gamma * m;
      }
    }
    if (w1 === tgt) S.wdel[c] = 0;
  }
  if (flip) buildNb(S.wall, GW, GH, S.nb);
  S.sacc += S.sps * d;
  let n = 0;
  while (S.sacc >= 1 && n < 40) { sweep(S.V, S.V2, S.fl, S.nb, S.wall, S.term, S.tv, NC, S.gamma, S.slip); const t = S.V; S.V = S.V2; S.V2 = t; S.sacc -= 1; n++; }
  if (S.sacc > 2) S.sacc = 0;
  const ra = 1 - exp(-d * max(9, S.sps * 1.3)), fd = exp(-d / 0.22);
  for (let c = 0; c < NC; c++) {
    S.vd[c] += (S.V[c] - S.vd[c]) * ra;
    S.fl[c] *= fd;
  }
  for (const q of g) { q.amp = min(1, q.amp + d / 1.3); q.kick = max(0, (q.kick || 0) - d / 0.7); }
  for (let i = S.ghosts.length - 1; i >= 0; i--) { const q = S.ghosts[i]; q.amp -= d / 1.2; if (q.amp <= 0) S.ghosts.splice(i, 1); }
  // the lights
  const F = S.F, fd2 = exp(-d / 0.5);
  for (let i = 0; i < F.length; i++) F[i] *= fd2;
  for (const a of S.agents) stepAgent(S, a, d);
  for (let i = S.bursts.length - 1; i >= 0; i--) { const b = S.bursts[i]; b.age += d; if (b.age >= b.life) S.bursts.splice(i, 1); }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.45);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  const K = S.k;
  S.gamma = 1 - 1 / (5 * pow(40, (cl(K[1], 0.5, 4) - 0.5) / 3.5));
  S.slip = 0.18 * pow(3.5, cl(K[2], -1, 1));
  S.sps = 10 * pow(5, cl(K[3], -1, 1));
  if (S.first) {
    S.first = false;
    S.goals = [{ c: -1, R: 1, amp: 1, rgb: [1, 0.56, 0.24], kick: 0 }, { c: -1, R: 0.8, amp: 1, rgb: [0.5, 0.95, 0.78], kick: 0 }];
    setGoal(S, S.goals[0], pickGoalCell(S, -1, -1), true);
    setGoal(S, S.goals[1], pickGoalCell(S, S.goals[0].c, -1), true);
    S.recent.length = 0;
    placeStrip(S); placeStrip(S); placeStrip(S);
    for (let n = 0; n < 700; n++) { sweep(S.V, S.V2, null, S.nb, S.wall, S.term, S.tv, NC, S.gamma, S.slip); const t = S.V; S.V = S.V2; S.V2 = t; }
    S.vd.set(S.V); S.fl.fill(0);
    for (let i = 0; i < NAG; i++) { const a = { c: 0, n: 0, u: 1, x: 0, y: 0, head: 0, age: 0, stuck: 0, dead: 0, out: false, jump: true, sd: 0.3, zig: false, vis: 1 }; spawn(S, a, true); S.agents.push(a); a.age = rnd(0, 20); }
    for (let n = 0; n < 450; n++) stepSim(S, 1 / 30, false);
    S.bursts.length = 0; S.t = 0;
    S.tBig = 1; S.tSmall = rnd(5, 12); S.tWall = rnd(30, 70); S.tCliff = rnd(60, 120);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= 1 / 30) { stepSim(S, 1 / 30, true); S.acc -= 1 / 30; }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, K = S.k, col = S.col, buf = S.buf, wt = S.wt, F = S.F;
  // a colour for every tile; when gamma is high every value is near 1, so the ramp is stretched there
  const vp = (0.65 + 1.2 * sm(0.96, 0.995, S.gamma)) * pow(1.3, 0.6 * sin(t / 15.9 + 0.3) + 0.4 * sin(t / 24.3 + 1.7));
  for (let c = 0; c < NC; c++) {
    ramp(S.vd[c] > 0 ? pow(S.vd[c], vp) : S.vd[c], _c);
    const f = S.fl[c] * 1.1, f2 = cl(f, 0, 1) * 0.34;
    let br = 1;
    if (S.term[c] && S.tv[c] < 0) br = 0.88 + 0.12 * sin(0.7 * t + c * 1.7);
    col[c * 3] = _c[0] * br + f2; col[c * 3 + 1] = _c[1] * br + f2; col[c * 3 + 2] = _c[2] * br + f2 * 0.9;
  }
  for (let y = 0; y < H; y++) {
    const cyy = y >> 2, ly = y & 3, vy = (y + 0.5) * 0.25 - 0.5, y0 = floor(vy), fy = vy - y0;
    const ya = y0 < 0 ? 0 : y0, yb = y0 + 1 >= GH ? GH - 1 : y0 + 1;
    for (let x = 0; x < W; x++) {
      const cxx = x >> 2, lx = x & 3, c = cyy * GW + cxx, vx = (x + 0.5) * 0.25 - 0.5, x0 = floor(vx), fx = vx - x0;
      const xa = x0 < 0 ? 0 : x0, xb = x0 + 1 >= GW ? GW - 1 : x0 + 1;
      // the colour of the map here: the open tiles round it, blended, so value never leaks through a wall
      const m00 = ya * GW + xa, m10 = ya * GW + xb, m01 = yb * GW + xa, m11 = yb * GW + xb;
      const w00 = (1 - fx) * (1 - fy) * (1 - wt[m00]), w10 = fx * (1 - fy) * (1 - wt[m10]), w01 = (1 - fx) * fy * (1 - wt[m01]), w11 = fx * fy * (1 - wt[m11]);
      const ws = w00 + w10 + w01 + w11;
      let r, g, b;
      if (ws > 1e-4) {
        const iw = 1 / ws;
        r = (w00 * col[m00 * 3] + w10 * col[m10 * 3] + w01 * col[m01 * 3] + w11 * col[m11 * 3]) * iw;
        g = (w00 * col[m00 * 3 + 1] + w10 * col[m10 * 3 + 1] + w01 * col[m01 * 3 + 1] + w11 * col[m11 * 3 + 1]) * iw;
        b = (w00 * col[m00 * 3 + 2] + w10 * col[m10 * 3 + 2] + w01 * col[m01 * 3 + 2] + w11 * col[m11 * 3 + 2]) * iw;
      } else { r = col[c * 3]; g = col[c * 3 + 1]; b = col[c * 3 + 2]; }
      let ww, fac;
      if (lx < 3 && ly < 3) { ww = wt[c]; fac = BEV[ly * 3 + lx]; }
      else {
        const c1 = lx === 3 && cxx + 1 < GW ? c + 1 : c, c2 = ly === 3 && cyy + 1 < GH ? c + GW : c;
        ww = lx === 3 && ly === 3 ? 0.25 * (wt[c] + wt[c1] + wt[c2] + wt[c2 + c1 - c]) : lx === 3 ? 0.5 * (wt[c] + wt[c1]) : 0.5 * (wt[c] + wt[c2]);
        fac = SEAMK * ((lx === 3 && cxx === GW - 1) || (ly === 3 && cyy === GH - 1) ? 1.7 : 1);
      }
      r *= fac; g *= fac; b *= fac;
      if (ww > 0.002) {
        let wr = WALLC[0], wg2 = WALLC[1], wb = WALLC[2];
        // a wall catches the light of the open tiles beside it: the more open map is near, the more
        if (ws > 1e-4) { const k = pow(ws, 1.3) * 1.15 / fac; wr += r * k; wg2 += g * k; wb += b * k; }
        r = mx(r, wr, ww); g = mx(g, wg2, ww); b = mx(b, wb, ww);
      }
      const o = (y * W + x) * 3;
      buf[o] = r; buf[o + 1] = g; buf[o + 2] = b;
    }
  }
  const glow = (px, py, amp, rgb) => {
    if (amp <= 0.002) return;
    const x0 = max(0, floor(px - 26)), x1 = min(W - 1, floor(px + 26)), y0 = max(0, floor(py - 26)), y1 = min(H - 1, floor(py + 26));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ex = x + 0.5 - px, ey = y + 0.5 - py, r2 = ex * ex + ey * ey;
      const v = amp * (0.42 * exp(-r2 / 18) + 0.24 * exp(-r2 / 90));
      const o = (y * W + x) * 3;
      buf[o] += v * rgb[0]; buf[o + 1] += v * rgb[1]; buf[o + 2] += v * rgb[2];
    }
  };
  for (let i = 0; i < S.goals.length; i++) {
    const q = S.goals[i], br = 0.88 + 0.12 * sin(1.3 * t + i * 2.1) + 0.5 * (q.kick || 0);
    glow(cx(q.c), cy(q.c), sm(0, 1, q.amp) * br * pow(q.R, 1.3), q.rgb);
  }
  for (const q of S.ghosts) glow(cx(q.c), cy(q.c), sm(0, 1, q.amp) * 0.8, q.rgb);
  for (const b of S.bursts) {
    const u = b.age / b.life, e = 1 - pow(1 - u, 2.2);
    const k = b.kind, rad = 1.5 + (k === 2 ? 15 : k === 0 ? 9 : 6) * e, amp = (k === 2 ? 0.5 : k === 0 ? 0.75 : 0.6) * (1 - u) * (1 - u);
    const w2 = k === 2 ? 5 : k === 0 ? 4.5 : 3.6, rgb = k === 2 ? b.rgb : k === 0 ? [1, 0.98, 0.92] : [1, 0.28, 0.4];
    const R = rad + 5, x0 = max(0, floor(b.x - R)), x1 = min(W - 1, floor(b.x + R)), y0 = max(0, floor(b.y - R)), y1 = min(H - 1, floor(b.y + R));
    const core = b.kind === 2 ? 0 : (1 - sm(0, 0.3, u)) * 0.9;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ex = x + 0.5 - b.x, ey = y + 0.5 - b.y, r = sqrt(ex * ex + ey * ey), dr = r - rad;
      const v = amp * exp(-dr * dr / w2) + core * exp(-r * r / 7);
      const o = (y * W + x) * 3;
      buf[o] += v * rgb[0]; buf[o + 1] += v * rgb[1]; buf[o + 2] += v * rgb[2];
    }
  }
  const ang = (K[0] + 0.04 * sin(t / 13.3 + 0.7) + 0.03 * sin(t / 20.9 + 2.1)) * TAU, c0 = cos(ang), s0 = sin(ang), kk = (1 - c0) / 3, hh = s0 / sqrt(3);
  const m00 = c0 + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  for (const a of S.agents) {
    if (a.dead > 0 || a.vis <= 0.01) continue;
    const v = sm(0, 1, a.vis), x0 = max(0, floor(a.x - 5)), x1 = min(W - 1, floor(a.x + 5)), y0 = max(0, floor(a.y - 5)), y1 = min(H - 1, floor(a.y + 5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ex = x + 0.5 - a.x, ey = y + 0.5 - a.y, r = sqrt(ex * ex + ey * ey);
      const o = (y * W + x) * 3;
      const h = 0.16 * v * exp(-r * r / 9);
      buf[o] += h; buf[o + 1] += h * 0.97; buf[o + 2] += h * 0.9;
      const d = v * sm(2.6, 1.4, r);
      if (d > 0) { const m = d * 0.96; buf[o] = mx(buf[o], 1, m); buf[o + 1] = mx(buf[o + 1], 0.96, m); buf[o + 2] = mx(buf[o + 2], 0.88, m); }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      let r = buf[o], g = buf[o + 1], b = buf[o + 2];
      const f = F[p];
      if (f > 0.01) { const m = min(1, f) * 0.85; r = mx(r, 1, m); g = mx(g, 0.96, m); b = mx(b, 0.88, m); }
      let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
      R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
      display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
    }
  }
}
