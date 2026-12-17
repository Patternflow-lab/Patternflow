// ===== Patternflow pattern =====
// Title:   Snapweed
// Family:  seedburst
// Idea:    A bumblebee works a stand of balsam flower by flower, and its weight on each flower shakes the stalk, so the ripe seed pods on that stalk burst and fling their seeds behind it: the stand is sown along the bee's round, and a pod on a stalk it never visits waits until it splits on its own.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 583; after Himalayan balsam (Impatiens glandulifera), whose ripe capsules split at a touch, and the bumblebees that work its flowers
// Round:   583
// ===============================
// @matrix 64x128
// @knobs Season=-1..1, Stalks=0..4, Fling=-1..1, Touch=-1..1
//
// Knob 1: Season. Where the summer is. At -1 early, the sun still high behind the bed, three bees, and pods that ripen slowly, so the stalks hang full of green pods waiting for a bee. At the opening midsummer, the sun a third of the way down and two bees. At 1 late, the sun low and red behind the stalks, the leaves yellowing, one bee, and pods that ripen twice as fast, so a quarter of them split on their own before it comes.
// Knob 2: Stalks. How many stalks stand in the bed: 1, 2, 3 at the opening, 5 or 7, on three rows from near to far. With one stalk every landing shakes the same stalk; with seven the bees spread over the bed and come back to a stalk only now and then.
// Knob 3: Fling. Which balsam it is, and so how hard the valves throw. At -1 a short bushy plant with small round pods that drop their seeds within a few LEDs. At 1 a tall one with long stiff pods that shoot them across the panel.
// Knob 4: Touch. How ripe a pod must be before a bee's weight sets it off, and how the air moves. At -1 still air, and no bee sets a pod off: each one splits on its own when it is overripe, one at a time. At the opening a breeze from one side, and a pod three quarters ripe goes off when a bee lands on its stalk. At 1 a gusty wind bends the stalks over and a pod half ripe goes as soon as a bee touches down, so a stalk empties the moment it is visited.
//
// The pods. A stalk carries ten nodes. Each node opens a flower, the flower drops and a
// pod grows in its place and ripens over twenty seconds or so. A ripe pod is a spring: its five
// valves are held straight by the pressure inside, and a shake of its stalk above the Touch
// threshold, or no shake at all once it is overripe, lets them go. They curl back from the tip in
// a third of a second and throw the five to ten seeds out in every direction. A seed flies until
// it reaches the ground of its row or leaves the panel, glancing off any stalk in its way. A seed
// does not set off the pods it hits, and neither does a burst set off its neighbours: only the bees
// do. After a burst the empty valves hang for a few seconds and fall, and later the node flowers
// again.
//
// The bees. A bumblebee flies to the nearest open flower that no bee has worked in the last half
// minute, give or take a few LEDs, clings to its lip for one to two and a half seconds and lets go.
// It lands with a jolt, shifts its weight as it works and pushes off as it leaves, and each of
// those shakes the stalk. The shaken stalk sets off its ripe pods, the riper the likelier. With no
// flower open a bee drifts about the bed and looks. Season decides how many bees there are; one
// that the season no longer has room for leaves by the nearer side.
//
// The weather. A breeze sways the stalks, the sum of two waves of 6.8 and 2.8 seconds. Every half
// minute to a minute and a half a gust crosses the bed from one side in two to five seconds and
// bends each stalk as it passes, some gusts hard, some barely. The wind does not set pods off.
//
// The light. Evening, the sun low behind the bed, so everything is lit from behind: the stalks
// are dark red and glow where the sky is bright, the pods are translucent green and their seeds
// show through them as they ripen, the flowers glow magenta, the bees are dark with a band of fur
// the sun shines through, and the seeds are dark specks on the sky. The sun wanders slowly behind
// the stalks. Far rows sit in the haze of the sky behind them.
//
// The device twin, snapweed.h, draws the same frames: every number is an integer, the sine and
// glow tables are built from integers, the clock counts 60 ticks a second and the one random
// generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 3600; // ticks run before the first frame
const NS = 7; // stalks at most
const NN = 10; // nodes on a stalk
const NP = NS * NN;
const NL = 6; // leaves on a stalk
const MS = 192; // seeds in the air at most
const NC = 5; // clouds
const NB = 3; // bumblebees at most
const BVM = 100; // a bee's top speed on each axis, 1/256 LED a tick
const COUNTS = [1, 2, 3, 5, 7];
const SLOT = [2, 1, 0, 1, 0, 2, 0]; // the row of each stalk, 2 the nearest
const LS = [176, 256, 352]; // each row's scale, 1/256
const VS = [256, 256, 256, 216, 172]; // a bigger stand is seen from further back
const GY = [110, 119, 131]; // each row's ground; the near row stands below the panel's edge
const HZ = [150, 70, 0]; // how much of the sky shows through a far row, 1/256
const G = 9; // gravity, 1/256 LED a tick squared
const RP = 1 << 20; // a pod is ripe at this
const THR = [RP * 4, (RP * 15) >> 4, (RP * 12) >> 4, (RP * 10) >> 4, (RP * 8) >> 4]; // Touch at each quarter
const VMIN = [26, 46, 80]; // seed speeds, LEDs a second, at Fling -1, 0 and 1
const VSPAN = [22, 44, 60];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinF = (a) => SN[(a >> 4) & 4095];
const cosF = (a) => SN[((a >> 4) + 1024) & 4095];

// the sun's glow by squared distance in LEDs over 4: a tight bright core and a wide soft halo
const GL = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const d2 = i * 4;
  GL[i] = ((150 * 40) / (40 + d2) | 0) + ((110 * 700) / (700 + d2) | 0);
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a cloud: a long thin streak at some height, drifting with the high wind
function cloud(s, c, anywhere) {
  s.CL[c] = 14 + rndi(s, 25);
  s.CT[c] = 2 + rndi(s, 3);
  s.CY[c] = 6 + rndi(s, 64);
  s.CV[c] = s.wd * (3 + rndi(s, 6));
  const off = (s.CL[c] + 2) << 8;
  s.CX[c] = anywhere ? rndi(s, W) << 8 : s.wd > 0 ? -off : (W << 8) + off;
}

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1, n: 3,
    thr: THR[2], lwd: 640, s4: 256, vmin: 0, vspan: 0, rate: 1, plen: 256, pw: 300, wa: 256, hs: 256,
    // stalks
    SX: new Int32Array(NS), SB: new Int32Array(NS), SH: new Int32Array(NS), SL: new Int32Array(NS),
    SF: new Int32Array(NS), SW: new Int32Array(NS), SV: new Int32Array(NS), SK: new Int32Array(NS), SH0: new Int32Array(NS),
    SR: new Int32Array(NS), ORD: new Int32Array(NS), LV: new Int32Array(3),
    LF: new Int32Array(NS * NL), LA: new Int32Array(NS * NL), LL: new Int32Array(NS * NL),
    // nodes
    NF: new Int32Array(NP), ND: new Int32Array(NP), NA: new Int32Array(NP), ST: new Int32Array(NP),
    AG: new Int32Array(NP), DU: new Int32Array(NP), RI: new Int32Array(NP), NR: new Int32Array(NP),
    AX: new Int32Array(NP), AY: new Int32Array(NP), DX: new Int32Array(NP), DY: new Int32Array(NP),
    PX: new Int32Array(NP), PY: new Int32Array(NP), PL: new Int32Array(NP), EX: new Int32Array(NP), EY: new Int32Array(NP),
    // seeds
    QX: new Int32Array(MS), QY: new Int32Array(MS), QU: new Int32Array(MS), QV: new Int32Array(MS),
    QA: new Int32Array(MS), QR: new Int32Array(MS), QL: new Int32Array(MS), QOX: new Int32Array(MS), QOY: new Int32Array(MS),
    nq: 0,
    // bees, and when each flower was last worked
    BX: new Int32Array(NB), BY: new Int32Array(NB), BU: new Int32Array(NB), BV: new Int32Array(NB),
    BM: new Int32Array(NB), BT: new Int32Array(NB), BH: new Int32Array(NB), BR: new Int32Array(NB),
    BTX: new Int32Array(NB), BTY: new Int32Array(NB), NV: new Int32Array(NP), nb: 2,
    // weather
    w1: 0, w2: 0, w3: 0, w4: 0, wd: 1, gt: 0, gnext: 0, gamp: 0, gx: 0, gd: 0, gs: 0,
    CX: new Int32Array(NC), CY: new Int32Array(NC), CL: new Int32Array(NC), CT: new Int32Array(NC), CV: new Int32Array(NC),
    FB: new Uint8Array(W * H * 3), BL: new Uint8Array(W * H),
    SKY: new Uint8Array(W * H * 3), SBL: new Uint8Array(W * H), KK: new Int32Array(4 + NC * 2).fill(-9999),
  };
}

// set the stalks down: spread across the bed, each on its row, and every node empty
function lay(s) {
  const n = s.n;
  for (let i = 0; i < n; i++) s.SR[i] = SLOT[i];
  for (let i = n - 1; i > 0; i--) {
    const u = rndi(s, i + 1);
    const r = s.SR[i];
    s.SR[i] = s.SR[u];
    s.SR[u] = r;
  }
  for (let t = 0; t < n; t++) {
    const row = s.SR[t];
    const sc = s.LV[row];
    const span = (W << 8) / n | 0;
    s.SX[t] = ((span * (2 * t + 1)) >> 1) + rndi(s, (span >> 1) + 1) - (span >> 2);
    s.SB[t] = GY[row] << 8;
    s.SH0[t] = (84 + rndi(s, 25)) * sc;
    s.SH[t] = (s.SH0[t] * s.hs) >> 8;
    // a stalk leans a little, and one near an edge leans in toward the middle
    s.SL[t] = (rndi(s, 13) - 6) * sc;
    if (s.SX[t] < 16 << 8) s.SL[t] = rndi(s, 7) * sc;
    if (s.SX[t] > 48 << 8) s.SL[t] = -rndi(s, 7) * sc;
    s.SF[t] = 200 + rndi(s, 113);
    s.SW[t] = 0;
    s.SV[t] = 0;
    s.SK[t] = 0;
    for (let k = 0; k < NL; k++) {
      const j = t * NL + k;
      s.LF[j] = 24 + k * 18 + rndi(s, 11);
      s.LA[j] = ((k + t) & 1 ? 1 : -1) * (9000 + rndi(s, 4500));
      s.LL[j] = (10 + rndi(s, 6)) * sc; // scaled by the stalks' height when drawn
    }
    for (let k = 0; k < NN; k++) {
      const j = t * NN + k;
      s.NF[j] = 92 + k * 17 + rndi(s, 7) - 3;
      s.ND[j] = (k + t) & 1 ? 1 : -1;
      s.NA[j] = 5500 + rndi(s, 4500);
      // each node starts somewhere in its life, so a bed just laid already has pods
      const u = rndi(s, 8);
      s.ST[j] = u < 2 ? 0 : u < 3 ? 1 : 2;
      s.AG[j] = 0;
      s.DU[j] = u < 2 ? rndi(s, 900) : 300 + rndi(s, 301);
      s.RI[j] = u < 3 ? 0 : rndi(s, 1 << 16) * 13;
      s.NR[j] = 150 + rndi(s, 221);
      s.PL[j] = 0;
    }
  }
  // the bees lose the flowers they were making for
  for (let j = 0; j < NP; j++) s.NV[j] = -100000;
  for (let b = 0; b < NB; b++) {
    s.BT[b] = -1;
    if (s.BM[b] < 2) {
      s.BM[b] = 2;
      s.BTX[b] = s.BX[b];
      s.BTY[b] = s.BY[b];
    }
  }
  // draw far rows first
  let m = 0;
  for (let row = 0; row < 3; row++) for (let t = 0; t < n; t++) if (s.SR[t] === row) s.ORD[m++] = t;
  s.nq = 0;
}

function burst(s, t, k) {
  const j = t * NN + k;
  s.ST[j] = 3;
  s.AG[j] = 0;
  const row = s.SR[t], sc = s.LV[row];
  // the seeds leave from the middle of the pod
  const cx = s.PX[j] + ((s.EX[j] * s.PL[j]) >> 15), cy = s.PY[j] + ((s.EY[j] * s.PL[j]) >> 15);
  const k2 = 5 + rndi(s, 6);
  for (let i = 0; i < k2 && s.nq < MS; i++) {
    const q = s.nq++;
    const a = rndi(s, 65536);
    const v = (((s.vmin + rndi(s, s.vspan + 1)) * sc) >> 8) * 1092 >> 8; // 1/256 LED a tick
    s.QX[q] = cx;
    s.QY[q] = cy;
    s.QOX[q] = cx;
    s.QOY[q] = cy;
    s.QU[q] = (sinF(a) * v) >> 14;
    s.QV[q] = ((-cosF(a) * v) >> 14) - 40;
    s.QA[q] = 0;
    s.QR[q] = row;
    s.QL[q] = -1;
  }
  // the stalk swings back
  s.SV[t] += (s.ND[j] * -180 * sc) >> 8;
}

// where a bee holds on to a flower: the lip at its open end
function lipX(s, j) {
  const sc = s.LV[s.SR[(j / NN) | 0]];
  return s.PX[j] + ((sinF(32768 - s.ND[j] * 6000) * ((520 * sc) >> 8)) >> 14);
}
function lipY(s, j) {
  const sc = s.LV[s.SR[(j / NN) | 0]];
  return s.PY[j] + ((-cosF(32768 - s.ND[j] * 6000) * ((520 * sc) >> 8)) >> 14);
}

// the next flower for a bee: the nearest open one nobody has worked lately, give or take
function pick(s, b) {
  const x = s.BX[b] >> 8, y = s.BY[b] >> 8;
  let best = -1, bs = 1 << 30;
  for (let t = 0; t < s.n; t++) {
    const near = s.SR[t] === s.BR[b] ? 0 : 10;
    for (let k = 0; k < NN; k++) {
      const j = t * NN + k;
      if (s.ST[j] !== 1 || s.AG[j] > s.DU[j] - 90 || s.T - s.NV[j] < 1800) continue;
      let taken = 0;
      for (let c = 0; c < NB; c++) if (c !== b && s.BT[c] === j) taken = 1;
      if (taken) continue;
      let dx = (s.PX[j] >> 8) - x, dy = (s.PY[j] >> 8) - y;
      if (dx < 0) dx = -dx;
      if (dy < 0) dy = -dy;
      const sc = dx + dy + near + rndi(s, 24);
      if (sc < bs) {
        bs = sc;
        best = j;
      }
    }
  }
  return best;
}

// one tick of a bumblebee: it flies to a flower, clings to it a second or two while its weight
// works the stalk, lets go and makes for the next; with no flower open it drifts and looks
function bee(s, b) {
  let m = s.BM[b];
  if (m === 3) {
    // away; it comes back in from one side now and then if the season has room for it
    if (b < s.nb && rndi(s, 256) < 2) {
      s.BX[b] = rndi(s, 2) ? (W + 6) << 8 : -(6 << 8);
      s.BY[b] = (24 + rndi(s, 60)) << 8;
      s.BU[b] = 0;
      s.BV[b] = 0;
      s.BM[b] = 2;
      s.BT[b] = -1;
      s.BTX[b] = s.BX[b];
      s.BTY[b] = s.BY[b];
    }
    return;
  }
  if (b >= s.nb && m !== 4) {
    // too late in the summer for this one: it leaves by the nearer side
    s.BM[b] = m = 4;
    s.BT[b] = -1;
    s.BTX[b] = s.BX[b] < W << 7 ? -(10 << 8) : (W + 10) << 8;
    s.BTY[b] = s.BY[b] - (20 << 8);
  }
  if (m === 1) {
    const j = s.BT[b], t = (j / NN) | 0;
    if (s.ST[j] === 1 && --s.BH[b] > 0) {
      s.BX[b] = lipX(s, j);
      s.BY[b] = lipY(s, j);
      if ((s.BH[b] & 15) === 0) s.SK[t] += 14;
      return;
    }
    // off again, with a push as it lets go
    s.SK[t] += 30;
    s.BV[b] = -60;
    s.BM[b] = m = 2;
    s.BT[b] = -1;
    s.BTX[b] = s.BX[b];
    s.BTY[b] = s.BY[b];
  }
  if (m === 0 && s.ST[s.BT[b]] !== 1) {
    s.BM[b] = m = 2;
    s.BT[b] = -1;
    s.BTX[b] = s.BX[b];
    s.BTY[b] = s.BY[b];
  }
  if (m === 2) {
    const ex = s.BTX[b] - s.BX[b], ey = s.BTY[b] - s.BY[b];
    const there = ex < 512 && ex > -512 && ey < 512 && ey > -512;
    if (there || (s.T & 31) === b * 8) {
      const j = pick(s, b);
      if (j >= 0) {
        s.BM[b] = m = 0;
        s.BT[b] = j;
        s.BR[b] = s.SR[(j / NN) | 0];
      } else if (there) {
        s.BTX[b] = (6 + rndi(s, 52)) << 8;
        s.BTY[b] = (16 + rndi(s, 70)) << 8;
      }
    }
  }
  let tx = s.BTX[b], ty = s.BTY[b];
  if (m === 0) {
    tx = lipX(s, s.BT[b]);
    ty = lipY(s, s.BT[b]);
  }
  const dx = tx - s.BX[b], dy = ty - s.BY[b];
  let u = s.BU[b] + (dx >> 6) - (s.BU[b] >> 3), v = s.BV[b] + (dy >> 6) - (s.BV[b] >> 3);
  u = u > BVM ? BVM : u < -BVM ? -BVM : u;
  v = v > BVM ? BVM : v < -BVM ? -BVM : v;
  s.BU[b] = u;
  s.BV[b] = v;
  s.BX[b] += u;
  s.BY[b] += v;
  if (m === 0 && dx < 160 && dx > -160 && dy < 160 && dy > -160) {
    // it lands, and the stalk takes its weight
    const j = s.BT[b];
    s.BM[b] = 1;
    s.BH[b] = 50 + rndi(s, 100);
    s.NV[j] = s.T;
    s.SK[(j / NN) | 0] += 70;
    s.BU[b] = 0;
    s.BV[b] = 0;
  } else if (m === 4 && (s.BX[b] < -(8 << 8) || s.BX[b] > (W + 8) << 8)) s.BM[b] = 3;
}

// one tick of the bed
function tick(s) {
  s.T++;
  // the breeze: two slow waves, and a gust now and then
  s.w1 = (s.w1 + 160) >>> 0; // 6.8 s a sway
  s.w2 = (s.w2 + 389) >>> 0; // 2.8 s
  s.w3 = (s.w3 + 3) >>> 0; // the sun wanders: six minutes across and back
  s.w4 = (s.w4 + 3) >>> 0;
  for (let c = 0; c < NC; c++) {
    s.CX[c] += s.CV[c];
    const off = (s.CL[c] + 2) << 8;
    if (s.CX[c] > (W << 8) + off || s.CX[c] < -off) cloud(s, c, 0);
  }
  // a steady push from one side and the sway on top of it, both as strong as Touch says
  // (past the opening's breeze the push grows faster still, so a gusty day lays the stalks over)
  const push = ((s.wa - 48) * (s.wa - 48)) >> 5;
  const wind = (((sinF(s.w1) * 3 + sinF(s.w2) * 2) >> 6) * s.wa >> 8) + s.wd * (s.wa > 268 ? push + ((push * (s.wa - 268)) >> 9) : push);
  // a gust is a front that crosses the bed from one side in two to five seconds
  if (s.gt > 0) {
    s.gt--;
    s.gx += s.gd;
  } else if (--s.gnext <= 0) {
    s.gamp = 120 + rndi(s, 181);
    s.gt = s.gamp;
    s.gd = (((W + 48) << 8) / s.gamp) | 0;
    s.gx = -(24 << 8);
    if (rndi(s, 2)) {
      s.gx = (W + 24) << 8;
      s.gd = -s.gd;
    }
    s.gs = 96 + rndi(s, 161);
    s.gnext = 1800 + rndi(s, 3601);
  }
  for (let t = 0; t < s.n; t++) {
    // each stalk is a damped spring leaning into the wind by its own give
    let wt = wind;
    if (s.gt > 0) {
      let d = (s.SX[t] - s.gx) >> 8;
      if (d < 0) d = -d;
      if (d < 20) {
        const e = ((((s.gs * (400 - d * d)) / 400) | 0) * s.wa) >> 8; // up to 256 at the opening
        wt += (s.gd > 0 ? 9 : -9) * e;
      }
    }
    const target = (wt * s.SF[t] * s.LV[s.SR[t]]) >> 16;
    s.SV[t] += (((target - s.SW[t]) * 12) >> 8) - ((s.SV[t] * 20) >> 8);
    s.SW[t] += s.SV[t] >> 2;
    s.SK[t] = (s.SK[t] * 220) >> 8;
  }
  for (let b = 0; b < NB; b++) bee(s, b);
  // the nodes: flower, pod, ripening, bursting, regrowing
  for (let t = 0; t < s.n; t++) {
    const sc = s.LV[s.SR[t]];
    const lean = s.SL[t] + s.SW[t];
    for (let k = 0; k < NN; k++) {
      const j = t * NN + k;
      const f = s.NF[j];
      const ax = s.SX[t] + ((lean * f * f) >> 16), ay = s.SB[t] - ((s.SH[t] * f) >> 8);
      const an = s.ND[j] * s.NA[j] + ((s.SW[t] * 3) >> 1);
      const dx = sinF(an), dy = -cosF(an);
      s.AX[j] = ax;
      s.AY[j] = ay;
      s.DX[j] = dx;
      s.DY[j] = dy;
      s.PX[j] = ax + ((dx * 3 * sc) >> 14);
      s.PY[j] = ay + ((dy * 3 * sc) >> 14);
      const pa = 32768 - s.ND[j] * (s.NA[j] >> 1) + s.SW[t] * 3;
      s.EX[j] = sinF(pa);
      s.EY[j] = -cosF(pa);
      const st = s.ST[j];
      s.AG[j]++;
      if (st === 0) {
        if (s.AG[j] >= s.DU[j]) {
          s.ST[j] = 1;
          s.AG[j] = 0;
          s.DU[j] = 300 + rndi(s, 301);
        }
      } else if (st === 1) {
        if (s.AG[j] >= s.DU[j]) {
          s.ST[j] = 2;
          s.AG[j] = 0;
          s.RI[j] = 0;
          s.NR[j] = 150 + rndi(s, 221);
        }
      } else if (st === 2) {
        s.RI[j] += (s.rate * s.NR[j]) >> 8;
        if (s.RI[j] > RP + (RP >> 2)) s.RI[j] = RP + (RP >> 2);
        const ri = s.RI[j];
        const grow = ri >= RP >> 1 ? 256 : 96 + ((ri >> 12) * 160 >> 7);
        s.PL[j] = (((s.plen * sc) >> 8) * grow) >> 8;
        if (ri >= RP && rndi(s, 65536) < 24) burst(s, t, k);
        else if (ri >= s.thr && s.SK[t] > 24) {
          // a stalk shaken by a bee sets off its ripe pods, the riper the likelier
          const span = (RP + (RP >> 2) - s.thr) >> 10;
          let w = (((ri - s.thr) >> 10) << 8) / (span > 0 ? span : 1) | 0;
          if (w > 256) w = 256;
          if (rndi(s, 256) < (((s.SK[t] - 24) * w) >> 8)) burst(s, t, k);
        }
      } else if (s.AG[j] >= 200) {
        s.ST[j] = 0;
        s.AG[j] = 0;
        s.DU[j] = 120 + ((s.s4 * 600) >> 9) + rndi(s, 901 + ((s.s4 * 900) >> 9));
      }
    }
  }
  // the seeds
  let q = 0;
  while (q < s.nq) {
    s.QOX[q] = s.QX[q];
    s.QOY[q] = s.QY[q];
    s.QV[q] += G;
    s.QU[q] -= s.QU[q] >> 7;
    s.QX[q] += s.QU[q];
    s.QY[q] += s.QV[q];
    s.QA[q]++;
    const row = s.QR[q];
    const dead = s.QX[q] < -512 || s.QX[q] > (W << 8) + 512 || s.QY[q] >= GY[row] << 8 || s.QY[q] < -(64 << 8);
    if (!dead && s.QA[q] > 4) {
      const x = s.QX[q], y = s.QY[q];
      for (let t = 0; t < s.n; t++) {
        if (s.SR[t] !== row) continue;
        const sc = s.LV[row];
        // the stalk
        const top = s.SB[t] - s.SH[t];
        if (s.QL[q] !== t && y > top && y < s.SB[t]) {
          const f = (((s.SB[t] - y) >> 4) << 8) / (s.SH[t] >> 4) | 0;
          const sxp = s.SX[t] + (((s.SL[t] + s.SW[t]) * f * f) >> 16);
          const dxs = x - sxp;
          if (dxs > -(sc << 1) && dxs < sc << 1) {
            s.QL[q] = t;
            s.QU[q] = -(s.QU[q] >> 1);
          }
        }
      }
    }
    if (dead) {
      const e = --s.nq;
      s.QX[q] = s.QX[e];
      s.QY[q] = s.QY[e];
      s.QU[q] = s.QU[e];
      s.QV[q] = s.QV[e];
      s.QA[q] = s.QA[e];
      s.QR[q] = s.QR[e];
      s.QL[q] = s.QL[e];
      s.QOX[q] = s.QOX[e];
      s.QOY[q] = s.QOY[e];
    } else q++;
  }
}

// ---- the knobs ----

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  // Touch: the ripeness a knock needs, at each quarter of the knob
  const tv = cl(kv[3], -256, 256) + 256;
  const ti = tv >> 7, tf = tv & 127;
  s.thr = ti >= 4 ? THR[4] : THR[ti] + ((((THR[ti + 1] - THR[ti]) >> 7) * tf));
  // and how hard the air touches the stand: still at -1, gusty at 1
  s.wa = 48 + ((tv * 208) >> 8);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const n = COUNTS[ni];
  for (let row = 0; row < 3; row++) s.LV[row] = (LS[row] * VS[ni]) >> 8;
  // Fling: the seed speeds and the pods' length
  const fv = cl(kv[2], -256, 256);
  if (fv < 0) {
    s.vmin = VMIN[1] + (((VMIN[1] - VMIN[0]) * fv) >> 8);
    s.vspan = VSPAN[1] + (((VSPAN[1] - VSPAN[0]) * fv) >> 8);
  } else {
    s.vmin = VMIN[1] + (((VMIN[2] - VMIN[1]) * fv) >> 8);
    s.vspan = VSPAN[1] + (((VSPAN[2] - VSPAN[1]) * fv) >> 8);
  }
  s.plen = 1408 + fv * 2; // pod length in 1/256 LED on the near row: 3.5 to 7.5 LEDs
  s.pw = 340 - ((fv * 60) >> 8); // and its half width: soft round pods to slim stiff ones
  s.lwd = 640 + ((fv * 140) >> 8); // narrow leaves on the bushy plant, broad ones on the tall
  // and the plants: short and bushy at -1, tall at 1
  const hs = 256 + ((fv * 128) >> 8);
  if (hs !== s.hs) {
    s.hs = hs;
    for (let t = 0; t < NS; t++) s.SH[t] = (s.SH0[t] * hs) >> 8;
  }
  // Season: where the sun stands and how fast the pods ripen
  s.s4 = cl(kv[0], -256, 256) + 256;
  s.rate = (RP / (1700 - ((s.s4 * 900) >> 9))) | 0;
  // and how many bumblebees there are: three while the stand is all flowers, one at the end
  s.nb = s.s4 < 171 ? 3 : s.s4 < 342 ? 2 : 1;
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.w1 = rnd(s);
    s.w2 = rnd(s);
    s.w3 = rnd(s);
    s.w4 = rnd(s);
    s.wd = rndi(s, 2) ? 1 : -1;
    for (let c = 0; c < NC; c++) cloud(s, c, 1);
    s.gnext = 1800 + rndi(s, 3601);
    for (let b = 0; b < NB; b++) {
      s.BX[b] = (8 + rndi(s, 48)) << 8;
      s.BY[b] = (20 + rndi(s, 60)) << 8;
      s.BM[b] = b < s.nb ? 2 : 3;
      s.BT[b] = -1;
      s.BR[b] = 2;
      s.BTX[b] = s.BX[b];
      s.BTY[b] = s.BY[b];
    }
    s.n = n;
    lay(s);
    for (let i = 0; i < WARM; i++) tick(s);
    // the first gust comes a few seconds after the bed is shown
    s.gt = 0;
    s.gnext = 300 + rndi(s, 301);
  }
  if (n !== s.n) {
    s.n = n;
    lay(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

// the evening sky behind the bed, and how bright it is at each LED
function sky(s) {
  const FB = s.SKY, BL = s.SBL;
  const s4 = s.s4;
  const sx = 32 + ((sinF(s.w3) * 18) >> 14);
  const sy = 44 + ((s4 * 56) >> 9) + ((sinF(s.w4) * 6) >> 14);
  // the sky's colour high up and at the sun's height, early and late in the season
  const tr = 70 - ((s4 * 14) >> 9), tg = 92 - ((s4 * 44) >> 9), tb = 150 - ((s4 * 30) >> 9);
  const hr = 250, hg = 186 - ((s4 * 70) >> 9), hb = 96 - ((s4 * 10) >> 9);
  // a cloud across the sun dims its glow
  let cover = 0;
  for (let c = 0; c < NC; c++) {
    const dx = ((s.CX[c] >> 8) - sx) * 256 / (s.CL[c] + 6) | 0, dy = (s.CY[c] - sy) * 256 / (s.CT[c] + 6) | 0;
    let u = 256 - ((dx * dx) >> 8);
    let v = 256 - ((dy * dy) >> 8);
    if (u > 0 && v > 0) cover += (u * v) >> 8;
  }
  if (cover > 256) cover = 256;
  const gk = 256 - ((cover * 150) >> 8);
  // the sky is painted again only when the sun or a cloud has moved by an LED
  const kk = s.KK;
  let same = kk[0] === sx && kk[1] === sy && kk[2] === gk && kk[3] === s4;
  for (let c = 0; c < NC; c++)
    same = same && kk[4 + c * 2] === s.CX[c] >> 8 && kk[5 + c * 2] === s.CY[c] * 4096 + s.CL[c] * 16 + s.CT[c];
  if (same) {
    s.FB.set(FB);
    s.BL.set(BL);
    return;
  }
  kk[0] = sx;
  kk[1] = sy;
  kk[2] = gk;
  kk[3] = s4;
  for (let c = 0; c < NC; c++) {
    kk[4 + c * 2] = s.CX[c] >> 8;
    kk[5 + c * 2] = s.CY[c] * 4096 + s.CL[c] * 16 + s.CT[c];
  }
  for (let y = 0; y < H; y++) {
    let u = ((y * 256) / (sy + 16)) | 0;
    if (u > 256) u = 256;
    let r = tr + (((hr - tr) * u) >> 8), g = tg + (((hg - tg) * u) >> 8), b = tb + (((hb - tb) * u) >> 8);
    if (y > sy + 16) {
      // below the sun the light thins toward the ground
      let d = (y - sy - 16) * 3;
      if (d > 160) d = 160;
      r = (r * (256 - d)) >> 8;
      g = (g * (256 - d)) >> 8;
      b = (b * (256 - d)) >> 8;
    }
    const dy = y - sy;
    for (let x = 0; x < W; x++) {
      const dx = x - sx;
      let d2 = (dx * dx + dy * dy) >> 2;
      if (d2 > 1023) d2 = 1023;
      const gl = (GL[d2] * gk) >> 8;
      let rr = r + gl, gg = g + ((gl * 220) >> 8), bb = b + ((gl * 150) >> 8);
      rr = rr > 255 ? 255 : rr;
      gg = gg > 255 ? 255 : gg;
      bb = bb > 255 ? 255 : bb;
      const o = (y * W + x) * 3;
      FB[o] = rr;
      FB[o + 1] = gg;
      FB[o + 2] = bb;
      BL[y * W + x] = (rr * 77 + gg * 150 + bb * 29) >> 8;
    }
  }
  // the clouds: dark streaks on the sky, their undersides lit by the sun below them
  for (let c = 0; c < NC; c++) {
    const cx = s.CX[c] >> 8, cy = s.CY[c], cl = s.CL[c], ct = s.CT[c];
    const iu = (65536 / cl) | 0, iv = (65536 / (ct + 1)) | 0;
    for (let y = cy - ct - 1; y <= cy + ct + 1; y++) {
      if (y < 0 || y >= H) continue;
      // thicker in the middle of its length, a little lower in the middle too
      const dy = y - cy;
      for (let x = cx - cl; x <= cx + cl; x++) {
        if (x < 0 || x >= W) continue;
        const du = ((x - cx) * iu) >> 8;
        const u = 256 - ((du * du) >> 8);
        if (u <= 0) continue;
        const th = ((ct + 1) * (128 + (u >> 1))) >> 8;
        const ad = dy < 0 ? -dy : dy;
        if (ad > th) continue;
        const dv = (ad * iv) >> 8;
        let d = (u * (256 - ((dv * dv) >> 8))) >> 8;
        if (d <= 0) continue;
        const o = (y * W + x) * 3;
        // the lit underside: the lower half takes the sun's warmth by how near the sun it is
        const ddx = x - sx, ddy = y - sy;
        let d2 = (ddx * ddx + ddy * ddy) >> 2;
        if (d2 > 1023) d2 = 1023;
        const lit = dy > 0 ? (GL[d2] * gk) >> 8 : (GL[d2] * gk) >> 10;
        let r = 60 + ((lit * 200) >> 8), g = 40 + ((lit * 110) >> 8), b = 64 + ((lit * 60) >> 8);
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        d = (d * 200) >> 8;
        FB[o] += ((r - FB[o]) * d) >> 8;
        FB[o + 1] += ((g - FB[o + 1]) * d) >> 8;
        FB[o + 2] += ((b - FB[o + 2]) * d) >> 8;
        BL[y * W + x] = (FB[o] * 77 + FB[o + 1] * 150 + FB[o + 2] * 29) >> 8;
      }
    }
  }
  // the far banks of earth stand in front of the sky and behind every stalk but the far row's
  ground(s, FB, 0);
  ground(s, FB, 1);
  s.FB.set(FB);
  s.BL.set(BL);
}

// blend a colour into one LED by a coverage of 0 to 256
function put(s, x, y, r, g, b, c) {
  if (x < 0 || x >= W || y < 0 || y >= H || c <= 0) return;
  const o = (y * W + x) * 3, FB = s.FB;
  if (c >= 256) {
    FB[o] = r;
    FB[o + 1] = g;
    FB[o + 2] = b;
  } else {
    FB[o] = FB[o] + (((r - FB[o]) * c) >> 8);
    FB[o + 1] = FB[o + 1] + (((g - FB[o + 1]) * c) >> 8);
    FB[o + 2] = FB[o + 2] + (((b - FB[o + 2]) * c) >> 8);
  }
}

// a stalk, row by row from its foot to its tip, dark red and glowing where the sky behind is bright
function stalk(s, t) {
  const row = s.SR[t], sc = s.LV[row], hz = HZ[row];
  const sb = s.SB[t], sh = s.SH[t], lean = s.SL[t] + s.SW[t];
  const y0 = (sb - sh) >> 8, y1 = sb >> 8;
  const wb = (340 * sc) >> 8, wt = (190 * sc) >> 8; // half widths at the foot and the tip, 1/256 LED
  const ih = (4194304 / (sh >> 4)) | 0;
  for (let y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    let f = (((sb - (y << 8) - 128) >> 4) * ih) >> 14;
    if (f < 0) f = 0;
    if (f > 256) f = 256;
    const xc = s.SX[t] + ((lean * f * f) >> 16);
    const hw = wb - (((wb - wt) * f) >> 8);
    const xa = (xc - hw) >> 8, xb = (xc + hw) >> 8;
    for (let x = xa; x <= xb; x++) {
      const d = xc - (x << 8) - 128;
      const ad = d < 0 ? -d : d;
      let c = hw - ad + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      if (x < 0 || x >= W) continue;
      const l = s.BL[y * W + x];
      let r = 34 + ((l * 120) >> 8), g = 8 + ((l * 26) >> 8), b = 14 + ((l * 30) >> 8);
      if (hz) {
        const o = (y * W + x) * 3;
        r += ((s.FB[o] - r) * hz) >> 8;
        g += ((s.FB[o + 1] - g) * hz) >> 8;
        b += ((s.FB[o + 2] - b) * hz) >> 8;
      }
      put(s, x, y, r, g, b, c);
    }
  }
}

// a capsule from (x0, y0) along the unit (dx, dy) in Q14 for len, radius r0 at the start and r1 at
// the end, all in 1/256 LED; mode picks the colour: 0 pedicel, 1 pod, 2 flower, 3 valve
function capsule(s, row, x0, y0, dx, dy, len, r0, r1, mode, ripe) {
  const rm = r0 > r1 ? r0 : r1;
  const x1 = x0 + ((dx * len) >> 14), y1 = y0 + ((dy * len) >> 14);
  let bx0 = ((x0 < x1 ? x0 : x1) - rm) >> 8, bx1 = ((x0 > x1 ? x0 : x1) + rm) >> 8;
  let by0 = ((y0 < y1 ? y0 : y1) - rm) >> 8, by1 = ((y0 > y1 ? y0 : y1) + rm) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  const hz = HZ[row];
  const kr = len > 0 ? (((r1 - r0) << 8) / len) | 0 : 0;
  const iv = (65536 / (rm > 64 ? rm : 64)) | 0;
  // the round ends' coverage scale, as a multiply
  const q0 = (8388608 / (r0 > 64 ? r0 : 64)) | 0, q1 = (8388608 / (r1 > 64 ? r1 : 64)) | 0;
  // each row only between the places the capsule can reach on it
  // (where along the axis a row starts and ends, in 1/16384 of it, stepped from row to row)
  const R = rm + 256, ex0 = x1 - x0, ey0 = y1 - y0;
  const slant = ey0 > 64 || ey0 < -64;
  const py0 = (by0 << 8) + 128 - y0;
  let t1 = slant ? (((py0 - R) * 16384) / ey0) | 0 : 0, t2 = slant ? (((py0 + R) * 16384) / ey0) | 0 : 0;
  const kt = slant ? (4194304 / ey0) | 0 : 0;
  // and between the two lines its sides can reach, in 1/65536 LED, stepped from row to row
  const steep = dy >= 2048 || dy <= -2048, KS = (rm + 192) * 16384;
  let u1 = steep ? (((py0 * dx - KS) / dy) | 0) * 256 : 0, u2 = steep ? (((py0 * dx + KS) / dy) | 0) * 256 : 0;
  const ku = steep ? ((dx * 65536) / dy) | 0 : 0;
  for (let y = by0; y <= by1; y++, t1 += kt, t2 += kt, u1 += ku, u2 += ku) {
    const py = (y << 8) + 128 - y0;
    let xa = bx0, xb = bx1;
    if (steep) {
      const ua = u1 < u2 ? u1 : u2, ub = u1 < u2 ? u2 : u1;
      const lo = ((ua >> 8) + x0 - 128) >> 8, hi = ((ub >> 8) + x0 - 128 + 256) >> 8;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
      if (xa > xb) continue;
    }
    if (slant) {
      let ta = t1 < t2 ? t1 : t2, tb = t1 < t2 ? t2 : t1;
      if (ta < 0) ta = 0;
      if (tb > 16384) tb = 16384;
      if (ta > tb) continue;
      const xa0 = x0 + ((ex0 * ta) >> 14), xb0 = x0 + ((ex0 * tb) >> 14);
      const lo = ((xa0 < xb0 ? xa0 : xb0) - R) >> 8, hi = ((xa0 > xb0 ? xa0 : xb0) + R) >> 8;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
    }
    // the place along and across, as running sums along the row
    const px0 = (xa << 8) + 128 - x0;
    let A = px0 * dx + py * dy, C = py * dx - px0 * dy;
    const sA = dx << 8, sC = -(dy << 8);
    for (let x = xa; x <= xb; x++, A += sA, C += sC) {
      const px = (x << 8) + 128 - x0;
      const a = A >> 14;
      const c = C >> 14;
      let cov, u;
      if (a < 0 || a > len) {
        const ex = a < 0 ? px : px - ((dx * len) >> 14), ey = a < 0 ? py : py - ((dy * len) >> 14);
        const rr = a < 0 ? r0 : r1;
        const d2 = (ex * ex + ey * ey) >> 8;
        const r2 = (rr * rr) >> 8;
        if (d2 >= r2 + rr) continue;
        cov = ((r2 + rr - d2) * (a < 0 ? q0 : q1)) >> 16;
        u = c;
      } else {
        const r = r0 + ((kr * a) >> 8);
        const ac = c < 0 ? -c : c;
        cov = r - ac + 128;
        u = c;
      }
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      let au = (u < 0 ? -u : u) * iv >> 8; // 0 at the middle line, 256 at the edge
      if (au > 256) au = 256;
      const l = s.BL[y * W + x];
      let r, g, b;
      if (mode === 0) {
        r = 30 + ((l * 70) >> 8);
        g = 14 + ((l * 40) >> 8);
        b = 10 + ((l * 16) >> 8);
      } else if (mode === 1) {
        // translucent green, paler and yellower as it ripens, brighter at the rim
        const rp = ripe > 256 ? 256 : ripe;
        const rim = (au * au) >> 8;
        const k = 150 + ((rim * 106) >> 8);
        r = 24 + ((l * (90 + ((rp * 120) >> 8)) * k) >> 16);
        g = 40 + ((l * 250 * k) >> 16);
        b = 10 + ((l * 40 * k) >> 16);
        // the seeds show through a ripening pod as dark beads along its middle
        if (rp > 100 && au < 150) {
          const ph = (a * 3 * 256 / (len > 256 ? len : 256)) | 0;
          const bead = (ph & 255) - 128;
          if (bead > -60 && bead < 60) {
            const dk = 256 - ((rp - 100) * 120 >> 8);
            r = (r * dk) >> 8;
            g = (g * dk) >> 8;
            b = (b * dk) >> 8;
          }
        }
      } else if (mode === 2) {
        const k = 150 + (((256 - au) * 106) >> 8);
        r = 40 + ((l * (230 * k >> 8)) >> 8);
        g = 8 + ((l * (60 * k >> 8)) >> 8);
        b = 30 + ((l * (150 * k >> 8)) >> 8);
      } else if (mode === 3) {
        // a coiled valve: a ring, pale at its rim
        const k = 90 + ((au * 166) >> 8);
        r = 16 + ((l * 110 * k) >> 16);
        g = 24 + ((l * 200 * k) >> 16);
        b = 8 + ((l * 40 * k) >> 16);
      } else if (mode === 5) {
        // a bumblebee: dark, with a band of yellow fur that the sun shines through at its rim
        const k = 110 + ((au * 146) >> 8);
        if (a > (len * 3) >> 3 && a < (len * 5) >> 3) {
          r = 50 + ((l * 210 * k) >> 16);
          g = 34 + ((l * 150 * k) >> 16);
          b = 6 + ((l * 30 * k) >> 16);
        } else {
          r = 16 + ((l * 64 * k) >> 16);
          g = 11 + ((l * 42 * k) >> 16);
          b = 8 + ((l * 26 * k) >> 16);
        }
      } else {
        // a leaf: dark translucent green with a darker midrib, yellowing late in the season
        const k = au < 50 ? 120 : 200 + ((au * 56) >> 8);
        const yl = ripe;
        r = 8 + ((l * (40 + ((yl * 90) >> 9)) * k) >> 16);
        g = 14 + ((l * (120 - ((yl * 20) >> 9)) * k) >> 16);
        b = 6 + ((l * 22 * k) >> 16);
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      if (hz) {
        const o = (y * W + x) * 3;
        r += ((s.FB[o] - r) * hz) >> 8;
        g += ((s.FB[o + 1] - g) * hz) >> 8;
        b += ((s.FB[o + 2] - b) * hz) >> 8;
      }
      const o = (y * W + x) * 3, FB = s.FB;
      if (cov >= 256) {
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = b;
      } else {
        FB[o] += ((r - FB[o]) * cov) >> 8;
        FB[o + 1] += ((g - FB[o + 1]) * cov) >> 8;
        FB[o + 2] += ((b - FB[o + 2]) * cov) >> 8;
      }
    }
  }
}

function nodes(s, t) {
  const row = s.SR[t], sc = s.LV[row];
  for (let k = 0; k < NN; k++) {
    const j = t * NN + k;
    const st = s.ST[j];
    if (st === 0) continue;
    const ax = s.AX[j], ay = s.AY[j], dx = s.DX[j], dy = s.DY[j];
    capsule(s, row, ax, ay, dx, dy, 3 * sc, (110 * sc) >> 8, (110 * sc) >> 8, 0, 0);
    const px = s.PX[j], py = s.PY[j];
    if (st === 1) {
      // a flower hangs from the pedicel: a hood and a lip
      const ag = s.AG[j];
      const op = ag < 40 ? (ag * 256) / 40 | 0 : ag > s.DU[j] - 40 ? ((s.DU[j] - ag) * 256) / 40 | 0 : 256;
      const r = (((820 * sc) >> 8) * (128 + (op >> 1))) >> 8;
      const fa = 32768 - s.ND[j] * 6000;
      capsule(s, row, px, py, sinF(fa), -cosF(fa), (520 * sc) >> 8, (r * 3) >> 2, r, 2, 0);
    } else if (st === 2) {
      // a pod hangs from the pedicel: a spindle, fattening as it ripens
      const ri = s.RI[j] >> 12; // 0 to 320
      const ex = s.EX[j], ey = s.EY[j], L = s.PL[j];
      const rm = ((s.pw + (((ri > 256 ? 256 : ri) * 90) >> 8)) * sc) >> 8;
      const l1 = (L * 3) >> 3;
      capsule(s, row, px, py, ex, ey, l1, (rm * 110) >> 8, rm, 1, ri);
      capsule(s, row, px + ((ex * l1) >> 14), py + ((ey * l1) >> 14), ex, ey, L - l1, rm, (rm * 90) >> 8, 1, ri);
    } else {
      // the five valves fling back and roll up, then hang as coils and drop
      const ag = s.AG[j];
      const an0 = 32768 - s.ND[j] * (s.NA[j] >> 1) + s.SW[t] * 3;
      if (ag < 20) {
        const c = (ag * 256) / 20 | 0;
        const L = (s.PL[j] * (256 - ((c * 190) >> 8))) >> 8;
        for (let v = 0; v < 5; v++) {
          const an = an0 + (v - 2) * (1200 + c * 12);
          capsule(s, row, px, py, sinF(an), -cosF(an), L, (110 * sc) >> 8, ((110 + ((c * 90) >> 8)) * sc) >> 8, 3, 0);
        }
      } else {
        const fall = ag > 120 ? ((ag - 120) * (ag - 120) * G) >> 1 : 0;
        const gy = GY[row] << 8;
        for (let v = 0; v < 3; v++) {
          const an = an0 + (v - 1) * 3000;
          const rr = (400 * sc) >> 8;
          const cx = px + ((sinF(an) * rr) >> 14);
          const cy = py + ((-cosF(an) * rr) >> 14) + fall;
          if (cy > gy) continue;
          const rc = ((150 + v * 20) * sc) >> 8;
          capsule(s, row, cx, cy, 0, 16384, 0, rc, rc, 3, 0);
        }
      }
    }
  }
}

// the bees of a row: a dark body with its band, and the blur of the wings above it
function bees(s, row) {
  const sc = s.LV[row];
  for (let b = 0; b < NB; b++) {
    if (s.BM[b] === 3 || s.BR[b] !== row) continue;
    const on = s.BM[b] === 1;
    const x = s.BX[b], y = s.BY[b] + (on ? 0 : (sinF((s.T * 2900 + b * 21000) & 65535) * 90) >> 14);
    // it faces into the flower it holds, or the way it flies
    const dir = on ? -s.ND[s.BT[b]] : s.BU[b] >= 0 ? 1 : -1;
    // a bee is drawn nearer its true size than the row's scale, or the far ones would vanish
    const bs = 128 + (sc >> 1);
    const len = (420 * bs) >> 8, rad = (150 * bs) >> 8;
    const hx = dir * 15900, hy = on ? 4000 : -2500;
    capsule(s, row, x - ((hx * (len >> 1)) >> 14), y - ((hy * (len >> 1)) >> 14), hx, hy, len, rad, (rad * 3) >> 2, 5, 0);
    const wc = s.T & 1 ? 170 : 100;
    const wx = x >> 8, wy = (y - rad - 64) >> 8;
    put(s, wx, wy, 225, 228, 240, wc);
    put(s, wx - dir, wy, 225, 228, 240, wc >> 1);
    if (bs > 280) put(s, wx - dir, wy - 1, 225, 228, 240, wc >> 1);
  }
}

// the leaves of a stalk, drooping from its lower half
function leaves(s, t) {
  const row = s.SR[t], sc = s.LV[row];
  const lean = s.SL[t] + s.SW[t];
  for (let k = 0; k < NL; k++) {
    const j = t * NL + k;
    const f = s.LF[j];
    const ax = s.SX[t] + ((lean * f * f) >> 16), ay = s.SB[t] - ((s.SH[t] * f) >> 8);
    // a leaf streams downwind and flutters by how hard the air is moving
    const an = s.LA[j] + s.SW[t] + s.wd * (s.wa - 48) * 16 + ((sinF(s.w2 * 3 + j * 9000) * s.wa) >> 11);
    const dx = sinF(an), dy = -cosF(an);
    const L = (s.LL[j] * s.hs) >> 8;
    const l1 = (L * 110) >> 8;
    const mx = ax + ((dx * l1) >> 14), my = ay + ((dy * l1) >> 14);
    const wd = (s.lwd * sc) >> 8;
    capsule(s, row, ax, ay, dx, dy, l1, (60 * sc) >> 8, wd, 4, s.s4);
    // the tip half bends down a little further
    const an2 = an + (s.LA[j] > 0 ? 1800 : -1800);
    capsule(s, row, mx, my, sinF(an2), -cosF(an2), L - l1, wd, (50 * sc) >> 8, 4, s.s4);
  }
}

// the seeds: dark specks with a short streak back along their flight
function seeds(s) {
  for (let q = 0; q < s.nq; q++) {
    const row = s.QR[q];
    const x1 = s.QX[q], y1 = s.QY[q], x0 = s.QOX[q], y0 = s.QOY[q];
    const dx = x1 - x0, dy = y1 - y0;
    const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
    let n = ((adx > ady ? adx : ady) >> 8) + 1;
    if (n > 6) n = 6;
    const dk = row === 2 ? 240 : row === 1 ? 200 : 130;
    for (let i = 0; i <= n; i++) {
      const x = (x0 + ((dx * i) / n | 0)) >> 8, y = (y0 + ((dy * i) / n | 0)) >> 8;
      const c = i === n ? dk : (dk * (i + 1)) / (n + 2) | 0;
      put(s, x, y, 26, 14, 10, c);
      if (row > 0 && i === n) {
        // a near seed is a dark bead two LEDs across
        const c2 = row === 2 ? c : c >> 1;
        put(s, x + 1, y, 26, 14, 10, c2);
        put(s, x, y + 1, 26, 14, 10, c2);
        put(s, x + 1, y + 1, 26, 14, 10, c2 >> 1);
      }
    }
  }
}

// the ground of a row: a dark band from its foot down, in the haze of its distance
function ground(s, FB, row) {
  const hz = HZ[row];
  for (let y = GY[row]; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      // dark earth, the top LED of each bank catching the sky
      const top = y === GY[row];
      let r = top ? 70 : 38, g = top ? 40 : 22, b = top ? 34 : 20;
      if (hz) {
        r += ((FB[o] - r) * hz) >> 8;
        g += ((FB[o + 1] - g) * hz) >> 8;
        b += ((FB[o + 2] - b) * hz) >> 8;
      }
      FB[o] = r;
      FB[o + 1] = g;
      FB[o + 2] = b;
    }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  sky(s);
  let m = 0;
  for (let row = 0; row < 3; row++) {
    while (m < s.n && s.SR[s.ORD[m]] === row) {
      const t = s.ORD[m++];
      stalk(s, t);
      leaves(s, t);
      nodes(s, t);
    }
    bees(s, row);
  }
  seeds(s);
  const FB = s.FB;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
