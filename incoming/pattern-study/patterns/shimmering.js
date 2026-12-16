// ===== Patternflow pattern =====
// Title:   Shimmering
// Family:  shimmering
// Idea:    A curtain of giant honeybees hangs from a branch over its open comb, and wherever a hornet comes close the bees nearest it flip their abdomens up and their neighbours follow, so a ring of gold races out across the curtain from under the hornet, and the hornet that meets a ring backs away while one that comes down between rings can snatch a bee.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the defensive shimmering of the giant honeybee Apis dorsata against hornets, described by Kastberger and others (2008); each bee is a cell of an excitable medium that rises when its neighbours rise and then rests; original, pattern round 534
// Round:   534
// ===============================
// @matrix 64x128
// @knobs Nerve=-1..1, Hornets=0..4, Reach=-1..1, Cover=-1..1
//
// Knob 1: Nerve. How readily a bee rises when its neighbours rise, how far out the bees see a hornet coming, and above the middle how often a bee startles on its own. At -1 only the bees right under a hornet flinch and the flinch dies within a bee or two; at the opening a ring runs out from under each hornet and fades as it goes; at 1 one bee is enough to raise the next, every ring crosses the whole curtain and broken rings curl round on themselves.
// Knob 2: Hornets. How many hornets hunt in front of the comb, from none (the curtain only twitches where a bee startles) to four, when three of them start out hovering low and their rings run into each other.
// Knob 3: Reach. How far and how hard a rising bee stirs the bees around it. At -1 only the bees touching it, and gently, so a flinch stays a patch under the hornet; at 1 bees a few bodies off, and hard, so every ring crosses the curtain as a broad band.
// Knob 4: Cover. How many bees cover the comb. At -1 the curtain is thin and torn, the pale wax cells show through it and rings break on the holes; at 1 the curtain is thick and hangs below the comb in a beard.
//
// What the picture is. A thick branch crosses the top of the panel in the shade of the forest, and from it hangs a giant honeybee nest: one comb, wider at the top, covered by a curtain of some seven hundred bees, every bee head up, a dark head and thorax over a gold abdomen whose folded wings catch the light. Leaf light drifts over the curtain, and five sunflecks wander across it on paths that never line up. Hornets hover in front of it, each with its shadow on the bees. One that hovers low keeps the bees under it flinching, so a ring runs out from it every second or so, and every few seconds one darts in. The bees under it flip their abdomens up toward it, each a flash of gold underside and spread wings over the shadow it leaves, and every bee rises a moment after its neighbours rise, so a ring runs out across the curtain and dies away while the bees it has passed rest for most of a second. A hornet that meets a raised patch backs off. One that comes down where the bees are still resting from the last ring takes a bee and carries it off, and the hole fills again a few seconds later. Each bee tires a little every time it rises and recovers over a few seconds, so a hornet that keeps worrying one spot gets smaller rings there. When no hornet hunts, a bee startles now and then and raises a small ring of its own, and every minute or two the shadow of a bird crosses the nest and the whole curtain rises along its edge.
// The model. Everything is integers. The bees sit on a jittered hexagonal lattice three LEDs apart, and each knows its nearest twelve neighbours. Every 10 ms each bee that is rising counts on through a lift table, and on its fourth step pushes a stimulus to as many neighbours as Reach lets it watch; a resting bee whose stimulus, decaying by a quarter each step, passes its threshold rises. A hornet nearer the comb than the bees can see (130 out at the opening, 90 to 170 by Nerve) adds to the stimulus of the bees under it every step, by the square of how much nearer it is. The threshold is Nerve's level plus the bee's own share plus its tiredness, kept in sixteenths so it wears off to nothing. Every LED knows in advance which bee covers it and which of eleven places on that bee's body it is, so drawing is a table read: that place's colour at the bee's step of the lift, its light, raised toward full as the bee tilts up, and the leaf light and sunflecks, worked out for each pair of rows at every fourth LED.

const W = 64;
const H = 128;
const STEP = 10; // ms a step
const NBMAX = 1100; // bees at most
const NN = 12; // neighbours each bee knows
const CY = 12; // the comb's top row, under the branch
const CH = 112; // the comb's height
const CW = 31; // the comb's half width at the top
const GX = 8; // the bucket grid, cells of 8 LEDs
const GY = 16;
const PH_ACT = 40; // steps a bee is up
const PH_END = 112; // and then resting until this step
const FIRE = 4; // the step a rising bee pushes its neighbours
const NHMAX = 4; // hornets at most

// sine in Q14, 1024 steps a turn (Bhaskara's rational approximation in integers)
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// integer square root
const isqrt = (n) => {
  let x = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= x + b) {
      n -= x + b;
      x = (x >> 1) + b;
    } else x >>= 1;
    b >>= 2;
  }
  return x;
};

// a bee's lift over the steps it is up, Q8: quick up, a short hold, a slow settle
const LIFT = new Int32Array(PH_END + 1);
for (let p = 1; p <= PH_ACT; p++) {
  if (p <= 5) LIFT[p] = (p * 256) / 5;
  else if (p <= 16) LIFT[p] = 256;
  else {
    const u = PH_ACT + 1 - p; // 24 down to 1
    LIFT[p] = (u * u * 111) >> 8;
  }
}

// the eleven places on a bee: head, thorax, abdomen and wings, folded and raised
const CDX = [0, -1, 0, 1, -1, 0, 1, -1, 0, 1, 0];
const CDY = [-2, -1, -1, -1, 0, 0, 0, 1, 1, 1, 2];
const REST = [
  [50, 32, 14],
  [92, 60, 24],
  [106, 70, 28],
  [92, 60, 24],
  [134, 92, 32],
  [124, 94, 50],
  [134, 92, 32],
  [98, 64, 22],
  [106, 70, 24],
  [98, 64, 22],
  [120, 82, 28],
];
const RAISE = [
  [236, 184, 92],
  [250, 204, 108],
  [255, 228, 148],
  [250, 204, 108],
  [255, 226, 150],
  [255, 222, 136],
  [255, 226, 150],
  [64, 42, 16],
  [58, 38, 14],
  [64, 42, 16],
  [58, 38, 14],
];
// each place's colour at every step of the lift, worked out once
const COL = new Int32Array((PH_ACT + 1) * 11 * 3);
for (let p = 0; p <= PH_ACT; p++)
  for (let c = 0; c < 11; c++)
    for (let ch = 0; ch < 3; ch++) COL[(p * 11 + c) * 3 + ch] = REST[c][ch] + (((RAISE[c][ch] - REST[c][ch]) * LIFT[p]) >> 8);

// the hornet seen from above, heading right, eight LEDs long against the bee's five: dx, dy, colour
// (0 head, 1 thorax, 2 orange band, 3 dark band); the wings, spread and mid-beat, are dx, dy pairs
const HBODY = [
  -4, 0, 3, -3, 0, 2, -2, 0, 3, -1, 0, 2, 0, 0, 1, 1, 0, 1, 2, 0, 0, 3, 0, 0,
  -3, 1, 2, -2, 1, 3, -1, 1, 2, 0, 1, 1, 1, 1, 1, 2, 1, 0,
];
const HWA = [-3, -1, -2, -1, -1, -1, 0, -1, -2, -2, -1, -2, -3, 2, -2, 2, -1, 2, 0, 2, -2, 3, -1, 3];
const HWB = [-2, -1, -1, -1, 0, -1, -2, 2, -1, 2, 0, 2];
const HCOL = [
  [255, 196, 52],
  [16, 9, 3],
  [255, 138, 24],
  [12, 6, 2],
];

// the branch's middle row at each column: it sags a little and rises to the right
const BR = new Int8Array(W);
for (let x = 0; x < W; x++) BR[x] = 9 - ((x * 3) >> 6) + (((x - 20) * (x - 20)) >> 9);

// the wax under the bees: cells three wide and two high in brick courses
const WAX = new Uint8Array(24);
{
  const rows = ["#...", "#...", "####", "..#.", "..#.", "####"];
  for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) WAX[y * 4 + x] = rows[y][x] === "#" ? 1 : 0;
}

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rin = (a, b) => a + (rnd() % (b - a + 1));

// the comb's half width at a row, Q8 LED, 0 outside
const halfWidth = (y) => {
  const u = y - CY;
  if (u < 0 || u >= CH) return 0;
  return Math.floor((isqrt((CH * CH - u * u) << 16) * CW) / CH);
};

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    acc: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    nb: 0,
    bx: new Int16Array(NBMAX),
    by: new Int16Array(NBMAX),
    rank: new Uint8Array(NBMAX),
    tj: new Int16Array(NBMAX),
    vb: new Int16Array(NBMAX),
    ph: new Int16Array(NBMAX),
    fat: new Int32Array(NBMAX),
    stim: new Int32Array(NBMAX),
    gone: new Int32Array(NBMAX),
    vis: new Int16Array(NBMAX),
    nbr: new Int16Array(NBMAX * NN),
    nnb: new Uint8Array(NBMAX),
    cstart: new Int16Array(GX * GY + 1),
    clist: new Int16Array(NBMAX),
    own: new Int16Array(W * H),
    cel: new Uint8Array(W * H),
    kind: new Uint8Array(W * H), // 0 shade, 1 wax, 2 branch
    lt: new Uint8Array(W * H), // light on the curtain, Q8
    bgr: new Int32Array(H * 3), // the shade behind, a row at a time
    bas: new Uint8Array(W * H * 3), // what each LED shows where no bee covers it
    lv: new Uint8Array(W * H), // the light on the bee that covers each LED, Q8
    // hornets: state, timer, x, y (Q8 LED), z (0 at the curtain to 255 far), velocity, aim
    hs: new Int32Array(NHMAX),
    ht: new Int32Array(NHMAX),
    hx: new Int32Array(NHMAX),
    hy: new Int32Array(NHMAX),
    hz: new Int32Array(NHMAX),
    hvx: new Int32Array(NHMAX),
    hvy: new Int32Array(NHMAX),
    hax: new Int32Array(NHMAX),
    hay: new Int32Array(NHMAX),
    hzt: new Int32Array(NHMAX),
    hph: new Int32Array(NHMAX),
    hcar: new Int32Array(NHMAX),
    p1: 0, // the leaf light's two drifts, Q16 of a turn
    p2: 0,
    q: new Int32Array(10), // the five sunflecks' drifts across and down, Q16 of a turn
    bird: 0, // steps to the next bird, and the bird's shadow when it crosses
    bon: 0,
    bxq: 0,
    byq: 0,
    bvx: 0,
    bvy: 0,
  };
}

function build(st) {
  // the bees, row by row from the top, on a jittered lattice; those past the comb's edge are its beard
  let n = 0;
  for (let j = 0; j < 38; j++) {
    const y0 = CY + 1 + 3 * j;
    for (let i = 0; i < 22; i++) {
      let x = 1 + 3 * i + (j & 1 ? 2 : 0);
      let y = y0;
      const r = rnd();
      if ((r & 3) === 0) x += 1;
      else if ((r & 3) === 1) x -= 1;
      if (((r >> 2) & 7) === 0) y += 1;
      if (x < 0 || x >= W || y >= H) continue;
      const hw = halfWidth(y);
      const off = Math.abs((x << 8) + 128 - 32 * 256) - hw; // Q8 LED past the comb's edge
      if (off > 5 * 256 || (hw === 0 && y < CY + CH)) continue;
      if (y >= CY + CH + 3) continue;
      let rk;
      if (off <= 0 && y < CY + CH) rk = rnd() % 150;
      else {
        const o = off > 0 ? off : 0;
        rk = 150 + ((o * 80) >> 10) + (rnd() % 24);
        if (rk > 255) rk = 255;
        if (rk < 150) rk = 150;
      }
      st.bx[n] = x;
      st.by[n] = y;
      st.rank[n] = rk;
      st.tj[n] = rnd() % 112;
      st.vb[n] = 212 + (rnd() % 45);
      n++;
      if (n >= NBMAX) break;
    }
    if (n >= NBMAX) break;
  }
  st.nb = n;
  // buckets
  const cnt = new Int16Array(GX * GY);
  for (let b = 0; b < n; b++) cnt[(st.by[b] >> 3) * GX + (st.bx[b] >> 3)]++;
  st.cstart[0] = 0;
  for (let c = 0; c < GX * GY; c++) st.cstart[c + 1] = st.cstart[c] + cnt[c];
  const fill = new Int16Array(GX * GY);
  for (let b = 0; b < n; b++) {
    const c = (st.by[b] >> 3) * GX + (st.bx[b] >> 3);
    st.clist[st.cstart[c] + fill[c]] = b;
    fill[c]++;
  }
  // each bee's nearest twelve within seven LEDs, nearest first
  const dd = new Int32Array(NN);
  for (let b = 0; b < n; b++) {
    let k = 0;
    const cx = st.bx[b] >> 3;
    const cy = st.by[b] >> 3;
    for (let gy = cy - 1; gy <= cy + 1; gy++) {
      if (gy < 0 || gy >= GY) continue;
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        if (gx < 0 || gx >= GX) continue;
        const c = gy * GX + gx;
        for (let q = st.cstart[c]; q < st.cstart[c + 1]; q++) {
          const o = st.clist[q];
          if (o === b) continue;
          const dx = st.bx[o] - st.bx[b];
          const dy = st.by[o] - st.by[b];
          const d = dx * dx + dy * dy;
          if (d > 49) continue;
          if (k === NN && d >= dd[NN - 1]) continue;
          let at = k < NN ? k : NN - 1;
          while (at > 0 && dd[at - 1] > d) {
            dd[at] = dd[at - 1];
            st.nbr[b * NN + at] = st.nbr[b * NN + at - 1];
            at--;
          }
          dd[at] = d;
          st.nbr[b * NN + at] = o;
          if (k < NN) k++;
        }
      }
    }
    st.nnb[b] = k;
  }
  // which bee covers each LED, and where on it; lower bees lie over the ones above
  st.own.fill(-1);
  for (let b = 0; b < n; b++) {
    for (let c = 0; c < 11; c++) {
      const x = st.bx[b] + CDX[c];
      const y = st.by[b] + CDY[c];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      st.own[y * W + x] = b;
      st.cel[y * W + x] = c;
    }
  }
  // the ground: shade, wax, the branch, and the light on the curtain
  for (let y = 0; y < H; y++) {
    const hw = halfWidth(y);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const xq = (x << 8) + 128 - 32 * 256;
      const by = BR[x];
      let k = 0;
      if (y >= by - 2 && y <= by + 2) k = 2;
      else if (hw > 0 && Math.abs(xq) < hw) k = 1;
      st.kind[i] = k;
      // light from the upper left, falling off toward the comb's rim and its foot
      let rim = 0;
      if (hw > 256) {
        const r = Math.floor((Math.abs(xq) << 8) / hw);
        rim = r > 256 ? 256 : r;
      } else rim = 256;
      let l = 250 - ((x * 40) >> 6) - (((y - CY) * 50) >> 7) - ((rim * rim * 70) >> 16);
      if (l < 90) l = 90;
      if (l > 255) l = 255;
      st.lt[i] = l;
    }
    // the shade behind: deep teal, a little lighter toward the top
    const t = (y * 256) / H;
    st.bgr[3 * y] = 22 - ((t * 10) >> 8);
    st.bgr[3 * y + 1] = 60 - ((t * 22) >> 8);
    st.bgr[3 * y + 2] = 62 - ((t * 18) >> 8);
  }
  // what each LED shows where no bee covers it, worked out once
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const k = st.kind[i];
      let r;
      let g;
      let b;
      if (k === 2) {
        // the branch: bark, lit along its top
        const d = y - BR[x]; // -2..2
        const t = ((x * 5 + y * 3) % 7) === 0 ? 20 : 0;
        const v = (d === -2 ? 118 : 84 - d * 14) - t;
        r = (v * 92) >> 7;
        g = (v * 64) >> 7;
        b = (v * 42) >> 7;
      } else if (k === 1) {
        // bare wax: empty cells, a few capped ones
        const w = WAX[(y % 6) * 4 + (x & 3)];
        const cap = ((x >> 2) * 7 + Math.floor(y / 3) * 13) % 5 === 0;
        r = w ? 150 : cap ? 178 : 70;
        g = w ? 116 : cap ? 140 : 46;
        b = w ? 50 : cap ? 64 : 18;
      } else {
        r = st.bgr[3 * y];
        g = st.bgr[3 * y + 1];
        b = st.bgr[3 * y + 2];
      }
      st.bas[3 * i] = r;
      st.bas[3 * i + 1] = g;
      st.bas[3 * i + 2] = b;
      st.lv[i] = st.own[i] >= 0 ? (st.lt[i] * st.vb[st.own[i]]) >> 8 : st.lt[i];
      // no bee shows over the branch
      if (k === 2) st.own[i] = -1;
    }
  }
}

function hornetPatrol(st, h) {
  st.hs[h] = 1;
  st.ht[h] = rin(400, 1200);
  st.hax[h] = rin(6, 58) << 8;
  st.hay[h] = rin(22, 104) << 8;
  st.hzt[h] = rin(100, 200);
}

function hornetEnter(st, h) {
  const left = rnd() & 1;
  st.hx[h] = left ? -6 << 8 : (W + 6) << 8;
  st.hy[h] = rin(24, 100) << 8;
  st.hz[h] = 200;
  st.hvx[h] = 0;
  st.hvy[h] = 0;
  st.hcar[h] = 0;
  hornetPatrol(st, h);
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  build(st);
  for (let h = 0; h < NHMAX; h++) {
    hornetEnter(st, h);
    st.hph[h] = rnd() & 1023;
  }
  // the first hornet is already darting in at the middle of the curtain
  st.hx[0] = 40 << 8;
  st.hy[0] = 54 << 8;
  st.hz[0] = 76;
  st.hs[0] = 2;
  st.hax[0] = 34 << 8;
  st.hay[0] = 58 << 8;
  // and the second drops to hover low over the lower left, where the bees flinch at it again and again
  st.hx[1] = 14 << 8;
  st.hy[1] = 92 << 8;
  st.hz[1] = 150;
  st.hzt[1] = 64;
  st.hax[1] = 20 << 8;
  st.hay[1] = 94 << 8;
  st.ht[1] = 320;
  // the third and fourth hover low as well, and leave at once unless Hornets keeps them
  for (let h = 2; h < 4; h++) {
    st.hx[h] = (h === 2 ? 50 : 12) << 8;
    st.hy[h] = (h === 2 ? 30 : 60) << 8;
    st.hax[h] = st.hx[h];
    st.hay[h] = st.hy[h];
    st.hz[h] = 90;
    st.hzt[h] = 70;
    st.ht[h] = 300;
  }
  st.bird = rin(3000, 7000);
  st.p1 = rnd() & 0xffff;
  st.p2 = rnd() & 0xffff;
  for (let k = 0; k < 10; k++) st.q[k] = rnd() & 0xffff;
  st.built = true;
}

// the bee nearest a point (Q8 LED) within r LEDs, or -1
function nearestBee(st, px, py, r, cthr) {
  const x = px >> 8;
  const y = py >> 8;
  let best = -1;
  let bd = r * r + 1;
  for (let gy = (y >> 3) - 1; gy <= (y >> 3) + 1; gy++) {
    if (gy < 0 || gy >= GY) continue;
    for (let gx = (x >> 3) - 1; gx <= (x >> 3) + 1; gx++) {
      if (gx < 0 || gx >= GX) continue;
      const c = gy * GX + gx;
      for (let q = st.cstart[c]; q < st.cstart[c + 1]; q++) {
        const o = st.clist[q];
        if (st.gone[o] || st.rank[o] >= cthr) continue;
        const dx = st.bx[o] - x;
        const dy = st.by[o] - y;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
    }
  }
  return best;
}

function hornetStep(st, h, nh, cthr, sight) {
  const s = st.hs[h];
  if (s === 0) {
    if (h < nh && --st.ht[h] <= 0) hornetEnter(st, h);
    return;
  }
  if (h >= nh && s !== 4) {
    // sent away by the knob: it flies off the nearer side
    st.hs[h] = 4;
    st.hcar[h] = 0;
  }
  st.hph[h] = (st.hph[h] + 37) & 1023;
  let ax = 0;
  let ay = 0;
  if (s === 1) {
    // hovering in front of the comb, drifting toward a spot, now and then a jink
    ax = (st.hax[h] - st.hx[h]) >> 9;
    ay = (st.hay[h] - st.hy[h]) >> 9;
    st.hz[h] += (st.hzt[h] - st.hz[h]) >> 4;
    if ((rnd() & 63) === 0) {
      st.hvx[h] += (rnd() % 161) - 80;
      st.hvy[h] += (rnd() % 121) - 60;
    }
    if (--st.ht[h] <= 0) {
      // dart in at a bee
      const b = nearestBee(st, st.hx[h], st.hy[h], 14, cthr);
      if (b >= 0) {
        st.hs[h] = 2;
        st.hax[h] = (st.bx[b] << 8) + 128;
        st.hay[h] = (st.by[b] << 8) + 128;
      } else hornetPatrol(st, h);
    }
  } else if (s === 2) {
    ax = (st.hax[h] - st.hx[h]) >> 7;
    ay = (st.hay[h] - st.hy[h]) >> 7;
    st.hz[h] -= 2;
    const b = nearestBee(st, st.hx[h], st.hy[h], 3, cthr);
    if (b >= 0 && st.ph[b] > 0 && LIFT[st.ph[b]] > 120 && st.hz[h] < 90) {
      // it meets raised bees: back off
      st.hs[h] = 3;
      st.hvx[h] += (rnd() % 241) - 120;
      st.hvy[h] -= rnd() % 60;
    } else if (st.hz[h] <= 10) {
      if (b >= 0 && (st.ph[b] > PH_ACT || (st.ph[b] === 0 && (rnd() & 3) === 0))) {
        // between rings, where the bees are still resting from the last one, or a bee too slow: it takes one
        st.gone[b] = rin(500, 1400);
        st.ph[b] = 0;
        st.hcar[h] = 1;
        st.hs[h] = 4;
      } else st.hs[h] = 3;
    }
  } else if (s === 3) {
    st.hz[h] += 5;
    if (st.hz[h] >= 190) hornetPatrol(st, h);
  } else {
    // flying off the nearer side
    st.hz[h] += st.hz[h] < 230 ? 4 : 0;
    ax = st.hx[h] < 32 << 8 ? -24 : 24;
    ay = -6;
    if (st.hx[h] < -10 << 8 || st.hx[h] > (W + 10) << 8) {
      st.hs[h] = 0;
      st.ht[h] = rin(300, 1000);
      st.hcar[h] = 0;
    }
  }
  st.hvx[h] = st.hvx[h] + ax - (st.hvx[h] >> 3);
  st.hvy[h] = st.hvy[h] + ay - (st.hvy[h] >> 3);
  st.hx[h] += st.hvx[h] >> 2;
  st.hy[h] += st.hvy[h] >> 2;
  if (st.hy[h] < 18 << 8) st.hy[h] = 18 << 8;
  if (st.hy[h] > 124 << 8) st.hy[h] = 124 << 8;
  if (st.hz[h] < 0) st.hz[h] = 0;
  if (st.hz[h] > 255) st.hz[h] = 255;
  // the bees under it see it, and flinch harder the closer it comes
  if (st.hz[h] < sight && s !== 4) {
    const u = sight - st.hz[h];
    const amt = (u * u) >> 5;
    const rr = 3 + (u >> 4);
    const x = st.hx[h] >> 8;
    const y = st.hy[h] >> 8;
    for (let gy = (y >> 3) - 1; gy <= (y >> 3) + 1; gy++) {
      if (gy < 0 || gy >= GY) continue;
      for (let gx = (x >> 3) - 1; gx <= (x >> 3) + 1; gx++) {
        if (gx < 0 || gx >= GX) continue;
        const c = gy * GX + gx;
        for (let q = st.cstart[c]; q < st.cstart[c + 1]; q++) {
          const o = st.clist[q];
          const dx = st.bx[o] - x;
          const dy = st.by[o] - y;
          if (dx * dx + dy * dy <= rr * rr) st.stim[o] += amt;
        }
      }
    }
  }
}

function step(st) {
  const nb = st.nb;
  const cthr = 56 + ((((st.k4s + 4096) * 200) >> 13) | 0);
  const thr0 = 200 - ((st.k1s * 180) >> 12);
  const nuse = 6 + (((st.k3s + 4096) * 6) >> 13);
  const push = 110 + (((st.k3s + 4096) * 230) >> 13);
  const pfar = (push * 3) >> 2;
  const nh = (st.k2s + 512) >> 10;
  // hornets
  // how far out the bees see a hornet coming
  const sight = 130 + ((st.k1s * 40) >> 12);
  for (let h = 0; h < NHMAX; h++) hornetStep(st, h, nh, cthr, sight);
  // a bee startles now and then, more often the more nervous the colony
  if ((rnd() & 16383) < 1 + (((st.k1s + 4096) * 12) >> 13) + ((st.k1s > 0 ? st.k1s * 30 : 0) >> 12)) {
    const b = rnd() % nb;
    st.stim[b] += 900;
  }
  // a bird's shadow crosses every minute or two
  if (st.bon) {
    st.bxq += st.bvx;
    st.byq += st.bvy;
    if (st.bxq < -24 << 8 || st.bxq > (W + 24) << 8) {
      st.bon = 0;
      st.bird = rin(4500, 11000);
    }
  } else if (--st.bird <= 0) {
    st.bon = 1;
    const left = rnd() & 1;
    st.bxq = left ? -20 << 8 : (W + 20) << 8;
    st.byq = rin(10, 60) << 8;
    st.bvx = left ? 300 : -300;
    st.bvy = 40 + (rnd() % 80);
  }
  // bees that are up count on and push their neighbours; tiredness wears off
  for (let b = 0; b < nb; b++) {
    if (st.gone[b]) {
      st.gone[b]--;
      st.stim[b] = 0;
      continue;
    }
    const p = st.ph[b];
    if (p > 0) {
      if (p === FIRE && st.rank[b] < cthr) {
        const base = b * NN;
        const m = st.nnb[b] < nuse ? st.nnb[b] : nuse;
        for (let k = 0; k < m; k++) st.stim[st.nbr[base + k]] += k < 6 ? push : pfar;
      }
      st.ph[b] = p + 1 >= PH_END ? 0 : p + 1;
    }
    st.fat[b] -= st.fat[b] >> 8;
  }
  if (st.bon) {
    const bx = st.bxq >> 8;
    const by = st.byq >> 8;
    for (let b = 0; b < nb; b++) {
      const dx = st.bx[b] - bx;
      const dy = (st.by[b] - by) * 2;
      if (dx * dx + dy * dy < 196) st.stim[b] += 700;
    }
  }
  // resting bees whose stimulus passes their threshold rise
  for (let b = 0; b < nb; b++) {
    if (st.ph[b] === 0 && !st.gone[b] && st.rank[b] < cthr && st.stim[b] > thr0 + st.tj[b] + (st.fat[b] >> 4)) {
      st.ph[b] = 1;
      st.fat[b] += 960;
    }
    st.stim[b] = (st.stim[b] * 3) >> 2;
  }
  // the leaf light drifts
  st.p1 = (st.p1 + 7) & 0xffff;
  st.p2 = (st.p2 + 5) & 0xffff;
  // the sunflecks wander back and forth on ten periods that never line up, 19 to 109 seconds
  st.q[0] = (st.q[0] + 14) & 0xffff;
  st.q[1] = (st.q[1] + 10) & 0xffff;
  st.q[2] = (st.q[2] + 22) & 0xffff;
  st.q[3] = (st.q[3] + 6) & 0xffff;
  st.q[4] = (st.q[4] + 18) & 0xffff;
  st.q[5] = (st.q[5] + 34) & 0xffff;
  st.q[6] = (st.q[6] + 9) & 0xffff;
  st.q[7] = (st.q[7] + 27) & 0xffff;
  st.q[8] = (st.q[8] + 25) & 0xffff;
  st.q[9] = (st.q[9] + 8) & 0xffff;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  if (ms > 250) ms = 250;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  st.k2s = t2;
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// ---- drawing ----------------------------------------------------------------

// per frame: the hornets' shadows on the curtain and the bird's
const shx = new Int32Array(NHMAX);
const shy = new Int32Array(NHMAX);
const shr = new Int32Array(NHMAX);
const shk = new Int32Array(NHMAX);
const shi = new Int32Array(NHMAX);
let fr = 0;
let fg = 0;
let fb = 0;

const act = new Int32Array(NHMAX);
let na = 0;
// the five sunflecks, each a soft bump across times a soft bump down, Q8
const sxa = new Int32Array(W);
const sya = new Int32Array(H);
const sxb = new Int32Array(W);
const syb = new Int32Array(H);
const sxc = new Int32Array(W);
const syc = new Int32Array(H);
const sxd = new Int32Array(W);
const syd = new Int32Array(H);
const sxe = new Int32Array(W);
const sye = new Int32Array(H);
const fx = [sxa, sxb, sxc, sxd, sxe];
const fcx = new Int32Array(5);
const FR = [22, 17, 13, 15, 11];
const sun = new Int32Array(W);
// the light for a pair of rows, worked out at every fourth LED: the leaf light times the sunflecks on
// the bees and the wax, the sunflecks alone on the branch, the leaf light alone on the shade behind
const lw = new Int32Array(W);
const lb = new Int32Array(W);
const ls = new Int32Array(W);
let ly = -1;

function tri(q) {
  return Math.abs((q >> 6) - 512) - 256;
}

function bump(tab, n, c, r) {
  for (let i = 0; i < n; i++) {
    const t = Math.floor(((i - c) * (i - c) * 256) / (r * r));
    tab[i] = t >= 256 ? 0 : ((256 - t) * (256 - t)) >> 8;
  }
}

// what one row shares: which hornet shadows cross it, and the light of its pair of rows
function rowPrep(st, y) {
  na = 0;
  for (let h = 0; h < NHMAX; h++) {
    if (!shk[h]) continue;
    const dy = (y << 4) + 8 - shy[h];
    if (dy < shr[h] && dy > -shr[h]) act[na++] = h;
  }
  const yy = y & ~1;
  if (yy === ly) return;
  ly = yy;
  sun.fill(0);
  const fy = [sya[yy], syb[yy], syc[yy], syd[yy], sye[yy]];
  for (let f = 0; f < 5; f++) {
    if (!fy[f]) continue;
    const x0 = Math.max(0, fcx[f] - FR[f] + 1);
    const x1 = Math.min(W, fcx[f] + FR[f]);
    for (let x = (x0 + 3) & ~3; x < x1; x += 4) sun[x] += (fx[f][x] * fy[f] * 3) >> 10;
  }
  const qa = yy * 16 + (st.p1 >> 6);
  const qb = yy * 30 + (st.p2 >> 6);
  for (let x = 0; x < W; x += 4) {
    const leaf = 224 + ((SIN[(x * 24 + qa) & 1023] + SIN[(qb - x * 20) & 1023]) >> 10);
    const s = 256 + sun[x];
    const v = (leaf * s) >> 8;
    for (let d = 0; d < 4; d++) {
      lw[x + d] = v;
      lb[x + d] = s;
      ls[x + d] = leaf;
    }
  }
}

// the colour of one LED, without the hornets themselves, after rowPrep for its row
function shade(st, x, y) {
  const i = y * W + x;
  const o = st.own[i];
  let r;
  let g;
  let b;
  let l;
  if (o >= 0 && st.vis[o] >= 0) {
    const p = st.vis[o];
    const j = (p * 11 + st.cel[i]) * 3;
    r = COL[j];
    g = COL[j + 1];
    b = COL[j + 2];
    // a raised bee tilts into the light, out of the comb's shade
    const v = st.lv[i];
    const L = LIFT[p];
    l = ((L ? v + (((256 - v) * L) >> 8) : v) * lw[x]) >> 8;
  } else {
    const k = st.kind[i];
    r = st.bas[3 * i];
    g = st.bas[3 * i + 1];
    b = st.bas[3 * i + 2];
    l = k === 1 ? (st.lt[i] * lw[x]) >> 8 : k === 2 ? lb[x] : ls[x];
  }
  // shadows
  for (let n = 0; n < na; n++) {
    const h = act[n];
    const dx = (x << 4) + 8 - shx[h];
    if (dx >= shr[h] || dx <= -shr[h]) continue;
    const dy = (y << 4) + 8 - shy[h];
    const r2 = shr[h] * shr[h];
    const d2 = dx * dx + dy * dy;
    if (d2 < r2) l = (l * (256 - (((((r2 - d2) * shi[h]) >> 12) * shk[h]) >> 12))) >> 8;
  }
  r = (r * l) >> 8;
  g = (g * l) >> 8;
  b = (b * l) >> 8;
  // too bright for the LED: scale all three down by the brightest so gold stays gold
  if (l > 256) {
    const m = r > g ? (r > b ? r : b) : g > b ? g : b;
    if (m > 255) {
      r = Math.floor((r * 255) / m);
      g = Math.floor((g * 255) / m);
      b = Math.floor((b * 255) / m);
    }
  }
  fr = r;
  fg = g;
  fb = b;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const cthr = 56 + ((((st.k4s + 4096) * 200) >> 13) | 0);
  // each bee's step of the lift this frame, or -1 where it is away or not part of this curtain
  for (let b = 0; b < st.nb; b++) st.vis[b] = st.gone[b] || st.rank[b] >= cthr ? -1 : st.ph[b] <= PH_ACT ? st.ph[b] : 0;
  // shadows: each hornet's falls down and right of it, wider and fainter the farther out it hovers
  for (let h = 0; h < NHMAX; h++) {
    shk[h] = 0;
    if (st.hs[h] === 0) continue;
    const z = st.hz[h];
    shx[h] = (st.hx[h] >> 4) + ((z * 160) >> 8);
    shy[h] = (st.hy[h] >> 4) + ((z * 220) >> 8);
    shr[h] = 56 + (z >> 2);
    shk[h] = 150 - (z >> 1);
    shi[h] = Math.floor(16777216 / (shr[h] * shr[h]));
  }
  // five sunflecks through the leaves
  fcx[0] = 32 + ((tri(st.q[0]) * 26) >> 8);
  fcx[1] = 32 + ((tri(st.q[2]) * 24) >> 8);
  fcx[2] = 32 + ((tri(st.q[4]) * 22) >> 8);
  bump(sxa, W, fcx[0], FR[0]);
  bump(sya, H, 64 + ((tri(st.q[1]) * 46) >> 8), FR[0]);
  bump(sxb, W, fcx[1], FR[1]);
  bump(syb, H, 64 + ((tri(st.q[3]) * 50) >> 8), FR[1]);
  bump(sxc, W, fcx[2], FR[2]);
  bump(syc, H, 64 + ((tri(st.q[5]) * 48) >> 8), FR[2]);
  fcx[3] = 32 + ((tri(st.q[6]) * 24) >> 8);
  fcx[4] = 32 + ((tri(st.q[8]) * 24) >> 8);
  bump(sxd, W, fcx[3], FR[3]);
  bump(syd, H, 64 + ((tri(st.q[7]) * 50) >> 8), FR[3]);
  bump(sxe, W, fcx[4], FR[4]);
  bump(sye, H, 64 + ((tri(st.q[9]) * 52) >> 8), FR[4]);
  ly = -1;
  for (let y = 0; y < H; y++) {
    rowPrep(st, y);
    for (let x = 0; x < W; x++) {
      shade(st, x, y);
      display.setPixel(x, y, fr, fg, fb);
    }
  }
  // the bird's shadow
  if (st.bon) {
    const cx = st.bxq >> 8;
    const cy = st.byq >> 8;
    for (let y = cy - 8; y <= cy + 8; y++) {
      if (y < 0 || y >= H) continue;
      rowPrep(st, y);
      for (let x = cx - 16; x <= cx + 16; x++) {
        if (x < 0 || x >= W) continue;
        const dx = x - cx;
        const dy = (y - cy) * 2;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 256) continue;
        shade(st, x, y);
        const k = 256 - (((256 - d2) * 120) >> 8);
        display.setPixel(x, y, (fr * k) >> 8, (fg * k) >> 8, (fb * k) >> 8);
      }
    }
  }
  // the hornets: wings over whatever is under them, then the body, then a bee if one is carried
  for (let h = 0; h < NHMAX; h++) {
    if (st.hs[h] === 0) continue;
    const face = st.hvx[h] < 0 ? -1 : 1;
    const cx = st.hx[h] >> 8;
    const cy = (st.hy[h] + (SIN[st.hph[h]] >> 6)) >> 8;
    const wing = (st.hph[h] >> 8) & 1 ? HWB : HWA;
    for (let q = 0; q < wing.length; q += 2) {
      const x = cx + wing[q] * face;
      const y = cy + wing[q + 1];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      rowPrep(st, y);
      shade(st, x, y);
      display.setPixel(x, y, (fr + 200) >> 1, (fg + 204) >> 1, (fb + 214) >> 1);
    }
    for (let q = 0; q < HBODY.length; q += 3) {
      const x = cx + HBODY[q] * face;
      const y = cy + HBODY[q + 1];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const col = HCOL[HBODY[q + 2]];
      display.setPixel(x, y, col[0], col[1], col[2]);
    }
    if (st.hcar[h]) {
      for (let d = 0; d < 2; d++) {
        const x = cx + d * face;
        const y = cy + 2;
        if (x >= 0 && x < W && y < H) display.setPixel(x, y, 190, 128, 36);
      }
    }
  }
}
