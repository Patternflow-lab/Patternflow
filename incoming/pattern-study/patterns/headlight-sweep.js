// ===== Patternflow pattern =====
// Title:   Headlight Sweep
// Family:  windowsweep
// Idea:    Lying in bed at night under a street lamp that stands lower than the window, the ceiling holds the lamp's copy of the window with the shadows of a street tree tossing in it, and every car that passes throws a second, brighter copy that leans and sweeps across, slowly by the window wall and fast on the far side of the room, the tree's limbs sliding through it at their own pace and its tail lights dragging a faint red copy behind.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 515; central projection of the window from point lights outside onto the ceiling: a ceiling point at depth d in the room sees the wall at the fraction d / (d + D) of the way to a lamp D outside, so a car's copy slides d / D as fast as the car with the far edge leading, and a limb between lamp and window throws a shadow magnified by the ratio of the distances
// Round:   515
// ===============================
// @matrix 64x128
// @knobs Curtain=-1..1, Traffic=0..4, Storey=-1..1, Branches=-1..1
//
// Knob 1: Curtain. What hangs in the window. At -1 nothing, so every copy is three clean panes and a cross bar; at the opening two sheer curtains are drawn a third of the way in from either side, the draught from the open window pushes them in and out, and their folds come through as soft stripes; at 1 heavy drapes are nearly shut and every copy is a blade of light through the gap.
// Knob 2: Traffic. How busy the street is: a car a minute or so on either lane at 0, one every four seconds at the opening, and at 4 a stream both ways that bunches up behind the slow ones.
// Knob 3: Storey. How high the room is above the street. At -1 it is a raised ground floor: the street lamp stands above the window and lights only the floor, the ceiling is dark between cars, and each car's copy is thrown long across the whole ceiling and races. At the opening it is the second floor and the lamp's copy fills the ceiling. At 1 the fourth floor: every copy stays short by the window wall and creeps.
// Knob 4: Branches. The street tree between the lamp and the window. At -1 there is none; at the opening it is bare, and its limbs toss as long dark bars across the lamp's copy and slide through each car's; at 1 it is in leaf and the top of every copy goes dark under the leaves.
//
// The room. The panel is the ceiling seen from the bed, the window wall along its left edge and the street running up and down it; one LED is 7 cm. Cars on the near lane drive down the panel and their copies go up, cars on the far lane the other way. A shop across the road and a neighbour's lamp leave faint soft copies that come and go, gusts shake the tree, and now and then a car pulls in by the window, a taxi waiting or a van unloading with its hazards on, and stands lit for a while before it drives off. The panel opens two minutes into the night.

const W = 64;
const H = 128;
const P = 7; // cm a LED on the ceiling
const WY0 = 298; // the window along the wall, cm
const WW = 300;
const WC = WY0 + 150;
const WH = 150; // sill to head, cm
const M = 192; // margin of the window tables, cm
const NA = WW + 2 * M + 2;
const NB = WH + 2 * M + 2;
const DT = 220; // the tree stands this far out from the wall, cm
const TS = 4; // tree texels, cm
const TW = 256; // along the wall
const TH = 320; // up
const NC = 20; // cars at most
const FAR = 4500; // cars come and go this far up or down the road, cm
const NS = 40; // light sources a frame at most
const NK = 3300; // the falloff table, by squared distance in steps of 16384 cm^2
// the street lamp at the kerb below the window, cm out, along, up
const LD = 340;
const LY = WC + 90;
const LZ = 385;
// the wind's grid on the tree: GX nodes along the wall every 64 cm from
// 192, GY up it every 128 cm from 128
const GX = 10;
const GY = 5;
const NG = GX * GY;
const NW = NG + 4; // one at each node, the wind's push, either sheer, the folds' drift

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >>> 1;
  while (y < x) {
    x = y;
    y = (x + Math.floor(n / x)) >>> 1;
  }
  return x;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a random integer from 0 to n - 1
const rn = (n) => rnd() % n;
// floor division of integers, the same in C++
const fdiv = (a, b) => Math.floor(a / b);

// light on the ceiling falls as the cube of the distance to the lamp (the
// square, and the cosine of the slant it comes in at); by squared distance
const ATT = new Int32Array(NK + 1);
for (let k = 0; k <= NK; k++) {
  const d = isqrt(k * 16384);
  let a = d < 1 ? 1 << 20 : Math.floor(Math.floor(Math.floor(884736000000 / d) / d) / d);
  if (a > 1 << 20) a = 1 << 20;
  ATT[k] = a;
}
// 1 / (2w + 1), Q16, for the box blur of the window's edges
const INV = new Int32Array(M);
for (let w = 0; w < M; w++) INV[w] = Math.floor(65536 / (2 * w + 1));
// the eye's curve, from the summed light to a LED
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const x = i * 4;
  const v = Math.floor((262 * x) / (x + 1400));
  TM[i] = v > 230 ? 230 : v;
}
// lamp colours, Q8: halogen, white LED, old yellow, tail red, brake red, amber,
// the street lamp, the shop's warm light, a neighbour's lamp, xenon blue white
const COL = [255, 214, 168, 200, 222, 255, 255, 188, 112, 255, 18, 8, 255, 30, 14, 255, 120, 0, 255, 170, 88, 255, 196, 120, 255, 214, 160, 176, 196, 255];
// floor height above the street at Storey -1, -0.5 ... 1, cm
const FLOOR = [60, 170, 330, 560, 900];
// mean ms between cars on one lane at Traffic 0, 1 ... 4
const GAP = [45000, 12000, 3600, 1600, 800];
// how far the tree's limbs toss at each height of the wind's grid, and lean
const AMP = [3, 15, 30, 50, 78];
const LEAN = [0, 4, 9, 15, 24];

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    // cars
    on: new Uint8Array(NC),
    lane: new Uint8Array(NC), // 0 near, driving down the panel; 1 far, up
    yq: new Int32Array(NC), // along the road, 1/256 cm
    v: new Int32Array(NC), // cm/s
    vt: new Int32Array(NC), // the speed it wants
    hz: new Int32Array(NC), // lamp height, cm
    hc: new Uint8Array(NC), // headlamp colour
    hi: new Int32Array(NC), // headlamp strength, Q8
    two: new Uint8Array(NC), // two lamps or one
    mode: new Uint8Array(NC), // 0 driving, 1 pulling in, 2 standing lit, 3 standing dark, 4 about to leave
    mt: new Int32Array(NC), // ms in this mode
    stopAt: new Int32Array(NC), // where a pulling-in car stops, cm
    lit: new Int32Array(NC), // lamps, Q8, fading on and off
    brake: new Int32Array(NC), // Q8
    gp: new Int32Array(NC), // how close it follows, cm
    dl: new Int32Array(NC), // where in its lane it drives, cm out from the lane's middle
    dd: new Int32Array(NC), // Q4 cm toward the kerb, pulling in and out
    stay: new Int32Array(NC), // ms it stands lit, then ms dark
    stayDark: new Int32Array(NC),
    haz: new Uint8Array(NC), // hazard lamps while it stands
    nextCar: new Int32Array(2), // ms to the next car on each lane
    parkIn: 0, // ms to the next car that pulls in
    parkAt: 0, // and where along the road
    // the shop's light and a neighbour's lamp across the road
    bon: new Int32Array(2), // Q8 now
    bgo: new Uint8Array(2), // on or off
    bt: new Int32Array(2), // ms to the next switch
    // wind
    gust: 0, // Q12
    gustT: 0,
    gustTo: 0,
    // slow wanderers, Q12 from -4096 to 4096: one at each node of the wind's
    // grid, the wind's steady push, either sheer curtain, the folds' drift
    nz: new Int32Array(NW),
    nzTo: new Int32Array(NW),
    nzT: new Int32Array(NW),
    dsp: new Int32Array(NG), // how far each node has moved along the wall, Q4 cm
    drapeQ: 0, // the folds' phase, Q8 of 1024 a turn
    // window tables
    EA: new Int32Array(WW + 1),
    SA: new Int32Array(NA + 1),
    SB: new Int32Array(NB + 1),
    TL: new Int32Array(9), // light each tree level lets through, Q8
    TLp: new Int32Array(9), // the levels the light texture was last made with
    tree: new Uint8Array(TW * TH),
    TT: new Uint8Array(TW * TH), // the light each texel of the tree lets through, 0..255
    colD: new Int32Array(GX),
    // sources this frame
    ns: 0,
    sD: new Int32Array(NS),
    sY: new Int32Array(NS),
    sZ: new Int32Array(NS),
    sI: new Int32Array(NS),
    sC: new Uint8Array(NS),
    sL: new Int32Array(NS),
    R: new Int32Array(W * H),
    G: new Int32Array(W * H),
    B: new Int32Array(W * H),
  };
}

// paint one branch into the tree texture as a capsule; a texel keeps the
// lowest level that covers it
function capsule(st, ax, ay, bx, by, r, lev) {
  const x0 = ((ax < bx ? ax : bx) - r) >> 2;
  const x1 = ((ax > bx ? ax : bx) + r) >> 2;
  const y0 = ((ay < by ? ay : by) - r) >> 2;
  const y1 = ((ay > by ? ay : by) + r) >> 2;
  const ex = bx - ax;
  const ey = by - ay;
  const ll = ex * ex + ey * ey;
  const rr = r * r;
  for (let ty = y0 < 0 ? 0 : y0; ty <= y1 && ty < TH; ty++) {
    const py = ty * TS + 2 - ay;
    for (let tx = x0 < 0 ? 0 : x0; tx <= x1 && tx < TW; tx++) {
      const px = tx * TS + 2 - ax;
      const t = ll > 0 ? px * ex + py * ey : 0;
      let dx = px;
      let dy = py;
      if (t > 0) {
        if (t >= ll) {
          dx = px - ex;
          dy = py - ey;
        } else {
          dx = px - fdiv(ex * t, ll);
          dy = py - fdiv(ey * t, ll);
        }
      }
      if (dx * dx + dy * dy <= rr) {
        const p = ty * TW + tx;
        if (st.tree[p] === 0 || st.tree[p] > lev) st.tree[p] = lev;
      }
    }
  }
}

// a branch and the ones it carries; angle 1024 a turn, 0 along the wall and
// 256 straight up
function branch(st, x, y, a, len, r, lev) {
  const bx = x + ((len * SIN[(a + 256) & 1023]) >> 14);
  const by = y + ((len * SIN[a & 1023]) >> 14);
  capsule(st, x, y, bx, by, r, lev);
  if (lev >= 4 && lev < 6) {
    // leaves along the smaller boughs as well, in close
    const ca = rnd() & 1023;
    const cr = 8 + rn(8);
    const cx = bx + ((10 * SIN[(ca + 256) & 1023]) >> 14);
    const cy = by + ((10 * SIN[ca]) >> 14);
    capsule(st, cx, cy, cx, cy, cr, 8);
  }
  if (lev >= 6) {
    // leaves: a few clumps round the twig's end
    const n = 4 + rn(4);
    for (let k = 0; k < n; k++) {
      const ca = rnd() & 1023;
      const cd = 6 + rn(18);
      const cr = 7 + rn(8);
      const cx = bx + ((cd * SIN[(ca + 256) & 1023]) >> 14);
      const cy = by + ((cd * SIN[ca]) >> 14);
      capsule(st, cx, cy, cx, cy, cr, 7 + (k & 1));
    }
    return;
  }
  const n = lev < 2 ? 3 : 2 + rn(2);
  for (let k = 0; k < n; k++) {
    const spread = 70 + rn(90);
    let na = a + (k === 0 ? -spread : spread);
    if (k >= 2) na = a + rn(60) - 30;
    na += rn(41) - 20;
    const nl = (len * (150 + rn(60))) >> 8;
    let nr = (r * 176) >> 8;
    if (nr < 1) nr = 1;
    branch(st, bx, by, na, nl, nr, lev + 1);
  }
}

function buildTree(st) {
  st.tree.fill(0);
  // a street tree in front of the window's left half, forking low
  branch(st, 400, 0, 256 - 10, 190, 18, 1);
}

// the window's bars along its height: frame, sill and a transom, Q8 light
function buildSill(st) {
  st.SB[0] = 0;
  for (let i = 0; i < NB; i++) {
    const b = i - M;
    let t = 0;
    if (b >= 6 && b <= WH - 6 && (b < 102 || b > 106)) t = 256;
    st.SB[i + 1] = st.SB[i] + t;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTree(st);
  buildSill(st);
  st.nextCar[0] = 1000 + rn(4000);
  st.nextCar[1] = 3000 + rn(6000);
  st.parkIn = 8000 + rn(20000);
  st.parkAt = WC - 1300 + rn(2600);
  for (let i = 0; i < 2; i++) {
    st.bgo[i] = rnd() & 1;
    st.bon[i] = st.bgo[i] ? 256 : 0;
    st.bt[i] = 20000 + rn(60000);
  }
  st.gustT = 4000;
  for (let k = 0; k < NW; k++) st.nzT[k] = rn(1000);
  st.built = true;
}

function interp(tab, q, segs) {
  // q from 0 to segs << 12
  let seg = q >> 12;
  if (seg >= segs) seg = segs - 1;
  if (seg < 0) seg = 0;
  const f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

function spawn(st, lane) {
  let i = -1;
  for (let k = 0; k < NC; k++)
    if (!st.on[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  // the entry must be clear
  const y0 = lane === 0 ? -FAR : FAR + H * P;
  for (let k = 0; k < NC; k++) {
    if (!st.on[k] || st.lane[k] !== lane) continue;
    const d = (st.yq[k] >> 8) - y0;
    if (d > -1500 && d < 1500) {
      st.nextCar[lane] = 800;
      return;
    }
  }
  st.on[i] = 1;
  st.lane[i] = lane;
  st.yq[i] = y0 * 256;
  st.vt[i] = 520 + rn(480);
  st.v[i] = st.vt[i];
  const kind = rn(100);
  st.two[i] = 1;
  st.hz[i] = 62 + rn(20);
  st.hi[i] = 256;
  if (kind < 12) {
    // a van
    st.hz[i] = 92 + rn(16);
    st.hi[i] = 290;
  } else if (kind < 16) {
    // a motorbike, one lamp
    st.two[i] = 0;
    st.hz[i] = 95;
    st.hi[i] = 200;
  } else if (kind < 18) {
    // a bus
    st.hz[i] = 115;
    st.hi[i] = 330;
    st.vt[i] = 450 + rn(200);
    st.v[i] = st.vt[i];
  }
  // no two cars' lamps are alike: old and dim, new and bright, now and
  // then one on full beam
  st.hi[i] = (st.hi[i] * (150 + rn(220))) >> 8;
  if (rn(100) < 5) st.hi[i] = (st.hi[i] * 440) >> 8;
  const c = rn(20);
  st.hc[i] = c < 9 ? 0 : c < 15 ? 1 : c < 17 ? 2 : 9;
  st.mode[i] = 0;
  st.mt[i] = 0;
  st.lit[i] = 256;
  st.brake[i] = 0;
  st.gp[i] = 480 + rn(320);
  st.dl[i] = rn(71) - 35;
  st.dd[i] = 0;
}

function step(st, ms) {
  const k2 = st.k2s;
  // the cars
  const gap = interp(GAP, k2, 4);
  for (let lane = 0; lane < 2; lane++) {
    st.nextCar[lane] -= ms;
    if (st.nextCar[lane] <= 0) {
      st.nextCar[lane] = ((gap * (40 + rn(140))) / 100) | 0;
      spawn(st, lane);
    }
  }
  st.parkIn -= ms;
  for (let i = 0; i < NC; i++) {
    if (!st.on[i]) continue;
    const dir = st.lane[i] === 0 ? 1 : -1;
    const y = st.yq[i] >> 8;
    st.mt[i] += ms;
    // now and then a car pulls in somewhere along the kerb by the window:
    // a taxi waiting, someone dropped off, a van unloading with its hazards on
    if (st.mode[i] === 0 && st.parkIn <= 0) {
      const ahead = (st.parkAt - y) * dir;
      if (ahead > 1100 && ahead < 2600) {
        st.mode[i] = 1;
        st.mt[i] = 0;
        st.stopAt[i] = st.parkAt;
        st.stay[i] = 5000 + rn(14000);
        st.stayDark[i] = (rnd() & 1) === 0 ? 0 : 8000 + rn(30000);
        st.haz[i] = rn(3) === 0 ? 1 : 0;
        st.parkIn = 22000 + rn(50000);
        st.parkAt = WC - 1300 + rn(2600);
      }
    }
    let want = st.vt[i];
    if (st.mode[i] === 1) {
      // brake to stop at stopAt
      const left = (st.stopAt[i] - y) * dir;
      if (left <= 4) {
        want = 0;
        st.v[i] = 0;
        st.mode[i] = 2;
        st.mt[i] = 0;
      } else {
        const vs = isqrt(left * 260);
        if (vs < want) want = vs < 40 ? 40 : vs;
      }
    } else if (st.mode[i] === 2) {
      want = 0;
      if (st.mt[i] > st.stay[i]) {
        st.mode[i] = st.stayDark[i] > 0 ? 3 : 4;
        st.mt[i] = 0;
      }
    } else if (st.mode[i] === 3) {
      want = 0;
      if (st.mt[i] > st.stayDark[i]) {
        st.mode[i] = 4;
        st.mt[i] = 0;
      }
    } else if (st.mode[i] === 4) {
      want = st.mt[i] > 2500 ? st.vt[i] : 0;
      if (st.mt[i] > 2500) st.mode[i] = 0;
    }
    // over to the kerb while pulling in and standing, back out to drive
    const m = st.mode[i];
    const kerb = m === 1 || m === 2 || m === 3 || (m === 4 && st.mt[i] < 2500) ? (st.lane[i] === 0 ? -1600 : 1900) : 0;
    st.dd[i] += (((kerb - st.dd[i]) * ms) / 900) | 0;
    // keep a gap to the car ahead
    for (let k = 0; k < NC; k++) {
      // a car standing at the kerb is out of the way
      if (k === i || !st.on[k] || st.lane[k] !== st.lane[i] || st.mode[k] >= 2) continue;
      const ahead = ((st.yq[k] >> 8) - y) * dir;
      const g = st.gp[i];
      if (ahead > 0 && ahead < 2 * g + 400) {
        // follow a moving car, close up behind a stopped one, and from a
        // standstill wait until the one ahead has rolled a little way
        let lim = ahead < g ? 0 : ((st.v[k] * (ahead - g)) / g) | 0;
        const cl = ahead > g + 60 ? isqrt((ahead - g - 60) * 260) : 0;
        if (cl > lim) lim = cl;
        if (ahead <= g + 60 && st.v[k] === 0) {
          lim = 0;
          st.v[i] = 0;
        }
        if (st.v[i] === 0 && ahead < g + 60 + (g >> 1)) lim = 0;
        if (lim < want) want = lim;
      }
    }
    // speed eases toward what it wants; braking shows in the tail lamps
    let bt = 0;
    if (st.v[i] > want) {
      st.v[i] -= ((ms * 600) / 1000) | 0;
      if (st.v[i] < want) st.v[i] = want;
      bt = 256;
    } else if (st.v[i] < want) {
      st.v[i] += ((ms * 300) / 1000) | 0;
      if (st.v[i] > want) st.v[i] = want;
    }
    if (st.mode[i] === 2) bt = 256;
    st.brake[i] += (((bt - st.brake[i]) * ms) / 150) | 0;
    if (st.brake[i] < 0) st.brake[i] = 0;
    // lamps fade off when standing dark and on again before leaving
    const lt = st.mode[i] === 3 ? 0 : 256;
    if (lt > st.lit[i]) st.lit[i] += ((ms * 256) / 400) | 0;
    else if (lt < st.lit[i]) st.lit[i] -= ((ms * 256) / 600) | 0;
    if (st.lit[i] < 0) st.lit[i] = 0;
    if (st.lit[i] > 256) st.lit[i] = 256;
    st.yq[i] += dir * (((st.v[i] * ms * 256) / 1000) | 0);
    const y2 = st.yq[i] >> 8;
    if (y2 < -FAR - 200 || y2 > FAR + H * P + 200) st.on[i] = 0;
  }
  // the shop's light and the neighbour's lamp switch now and then
  for (let k = 0; k < 2; k++) {
    st.bt[k] -= ms;
    if (st.bt[k] <= 0) {
      st.bgo[k] ^= 1;
      st.bt[k] = 20000 + rn(70000);
    }
    const to = st.bgo[k] ? 256 : 0;
    if (to > st.bon[k]) st.bon[k] += ((ms * 256) / 1500) | 0;
    else if (to < st.bon[k]) st.bon[k] -= ((ms * 256) / 2500) | 0;
    if (st.bon[k] < 0) st.bon[k] = 0;
    if (st.bon[k] > 256) st.bon[k] = 256;
  }
  // gusts: the wind eases toward a new strength every few seconds
  st.gustT -= ms;
  if (st.gustT <= 0) {
    st.gustTo = rn(4096);
    if ((rnd() & 3) === 0) st.gustTo = 4096 + rn(4096);
    st.gustT = 2500 + rn(7000);
  }
  st.gust += (((st.gustTo - st.gust) * ms) / 1800) | 0;
  // the wanderers: each limb's own toss, then the slower ones
  for (let k = 0; k < NW; k++) {
    st.nzT[k] -= ms;
    if (st.nzT[k] <= 0) {
      st.nzTo[k] = rn(8193) - 4096;
      st.nzT[k] = k < NG ? 700 + rn(1400) : k === NG ? 6000 + rn(9000) : k === NW - 1 ? 5000 + rn(5000) : 2600 + rn(2600);
    }
    const ease = k < NG ? 460 : k === NG ? 3500 : k === NW - 1 ? 2600 : 1900;
    st.nz[k] += (((st.nzTo[k] - st.nz[k]) * ms) / ease) | 0;
  }
  // the crown tosses along the wall with the gusts, more the higher up, and
  // leans with the wind's push; a limb that bobs up and down only slides its
  // shadow along itself on the ceiling, so that is left out
  const g = st.gust + 700;
  const lean = (g * (st.nz[NG] + 4096)) >> 13;
  for (let r = 0; r < GY; r++)
    for (let c = 0; c < GX; c++) {
      const n = r * GX + c;
      st.dsp[n] = (((st.nz[n] * g) >> 12) * AMP[r] + lean * LEAN[r]) >> 9;
    }
  // the folds drift one way and back in the draught
  st.drapeQ = (st.drapeQ + ((ms * st.nz[NW - 1]) >> 9)) & 262143;
}

function prefill(st) {
  for (let k = 0; k < 1200; k++) step(st, 100);
  // the panel opens as a car comes down the near lane toward the window
  let i = -1;
  for (let k = 0; k < NC; k++)
    if (!st.on[k]) {
      i = k;
      break;
    }
  if (i >= 0) {
    st.nextCar[0] = 0;
    spawn(st, 0);
    if (st.on[i]) {
      st.yq[i] = (WC - 1100) * 256;
      st.vt[i] = 700;
      st.v[i] = 700;
      st.two[i] = 1;
      st.hz[i] = 70;
      st.hi[i] = 256;
      st.hc[i] = 0;
      st.nextCar[0] = 5000;
    }
  }
  st.filled = true;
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
  if (ms > 100) ms = 100;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  if (ms > 0) step(st, ms);
}

// the window's light along its width: frame, two mullions, the curtains
function buildPanes(st) {
  const k1 = st.k1s;
  // sheer from each side, cm; heavy drapes from each side, cm
  let sheer = k1 <= 0 ? ((k1 + 4096) * 100) >> 12 : 100;
  if (sheer < 0) sheer = 0;
  const heavy = k1 > 0 ? (k1 * 143) >> 12 : 0;
  // the draught pushes either sheer in and out, the drapes less
  let shL = 0;
  let shR = 0;
  if (sheer > 0) {
    shL = sheer + ((st.nz[NG + 1] * 46) >> 12);
    shR = sheer + ((st.nz[NG + 2] * 46) >> 12);
    if (shL < 0) shL = 0;
    if (shR < 0) shR = 0;
  }
  let hvL = heavy;
  let hvR = heavy;
  if (heavy > 0) {
    hvL = heavy + ((st.nz[NG + 1] * 5) >> 12);
    hvR = heavy + ((st.nz[NG + 2] * 5) >> 12);
  }
  const ph = st.drapeQ >> 8;
  for (let a = 0; a <= WW; a++) {
    let t = 0;
    if (a >= 6 && a <= WW - 6 && (a < 97 || a > 103) && (a < 197 || a > 203)) t = 256;
    if (t > 0) {
      const fromL = a;
      const fromR = WW - a;
      if (fromL < hvL || fromR < hvR) t = 9;
      else if (fromL < shL || fromR < shR) {
        const left = fromL < shL;
        const s = left ? fromL : fromR;
        const fold = SIN[(((s * 1024) / 26) | 0) + (left ? ph : 400 - ph) & 1023];
        // spread thin it lets more through, bunched up less
        const ext = left ? shL : shR;
        t = 30 + (((ext * 88) / (sheer + 1)) | 0) + ((fold * 52) >> 14);
        if (t > 200) t = 200;
        // the hem is thicker
        if (ext - s < 4) t = 70;
      }
    }
    st.EA[a] = t;
  }
  st.SA[0] = 0;
  for (let i = 0; i < NA; i++) {
    const a = i - M;
    st.SA[i + 1] = st.SA[i] + (a >= 0 && a <= WW ? st.EA[a] : 0);
  }
}

// how much light each tree level lets through at this Branches
function buildLevels(st) {
  // Branches -1 .. 0 .. 1 to a level 0 .. 6.3 .. 8.6, Q12
  const k4 = st.k4s;
  const reach = k4 <= 0 ? (((k4 + 4096) * 63) / 10) | 0 : 25805 + (((k4 * 23) / 10) | 0);
  st.TL[0] = 256;
  for (let l = 1; l <= 8; l++) {
    let f = reach - l * 4096 + 4096; // 0 .. 4096 as the level grows in
    if (f < 0) f = 0;
    if (f > 4096) f = 4096;
    const dark = l <= 2 ? 256 : l <= 4 ? 236 : l <= 6 ? 210 : 215;
    st.TL[l] = 256 - ((dark * f) >> 12);
  }
  // the tree's light texture is made again only when the levels change
  let same = true;
  for (let l = 0; l <= 8; l++) if (st.TL[l] !== st.TLp[l]) same = false;
  if (same) return;
  const TL = st.TL;
  const tree = st.tree;
  const TT = st.TT;
  for (let i = 0; i < TW * TH; i++) {
    const v = TL[tree[i]];
    TT[i] = v > 255 ? 255 : v;
  }
  for (let l = 0; l <= 8; l++) st.TLp[l] = st.TL[l];
}

// the falloff at a squared distance, by the table
function fall(d2) {
  let kk = d2 >> 14;
  if (kk >= NK) return 0;
  if (kk < 8) kk = 8;
  return ATT[kk] + (((ATT[kk + 1] - ATT[kk]) * (d2 & 16383)) >> 14);
}

function addSource(st, D, y, z, I, c, L) {
  if (I < 3 || st.ns >= NS) return;
  const k = st.ns++;
  st.sD[k] = D;
  st.sY[k] = y;
  st.sZ[k] = z;
  st.sI[k] = I;
  st.sC[k] = c;
  st.sL[k] = L;
}

// every lamp that reaches the window this frame
function gather(st) {
  st.ns = 0;
  // the street lamp, always on
  addSource(st, LD, LY, LZ, 110, 6, 8);
  // the street's other lights, broad and far
  if (st.bon[0] > 0) addSource(st, 1320, 330, 150, (st.bon[0] * 120) >> 8, 7, 150);
  if (st.bon[1] > 0) addSource(st, 1380, 760, 230, (st.bon[1] * 90) >> 8, 8, 110);
  for (let i = 0; i < NC; i++) {
    if (!st.on[i] || st.lit[i] === 0) continue;
    const dir = st.lane[i] === 0 ? 1 : -1;
    const D = (st.lane[i] === 0 ? 430 : 780) + st.dl[i] + (st.dd[i] >> 4);
    const y = st.yq[i] >> 8;
    const z = st.hz[i];
    // the angle off the car's axis to the window
    const ey = WC - y;
    const ez = 480 - z;
    const r = isqrt(ey * ey + D * D + ez * ez);
    const c = fdiv(dir * ey * 256, r + 1); // Q8 cosine
    const lit = st.lit[i];
    if (c > -60) {
      const cc = c > 0 ? c : 0;
      const I = (((st.hi[i] * (70 + ((186 * ((cc * cc) >> 8)) >> 8))) >> 8) * lit) >> 8;
      // a car's two lamps, 150 cm apart across it, throw one copy with an
      // edge as soft as the two side by side
      if (st.two[i]) addSource(st, D, y, z, I * 2, st.hc[i], 34);
      else addSource(st, D, y, z, I, st.hc[i], 16);
    }
    if (c < 60) {
      const cc = c < 0 ? -c : 0;
      const I = (((32 + ((st.brake[i] * 70) >> 8)) * (60 + cc)) >> 8) * lit >> 8;
      const tc = st.brake[i] > 128 ? 4 : 3;
      if (st.two[i]) addSource(st, D, y, z + 10, I * 2, tc, 30);
      else addSource(st, D, y, z + 10, I, tc, 12);
    }
    // a car pulling in blinks amber toward the kerb, and one with its
    // hazards on blinks at all four corners while it stands
    const hz4 = st.haz[i] && st.mode[i] === 2;
    if (st.mode[i] === 1 || (st.mode[i] === 2 && st.mt[i] < 2500) || hz4) {
      const ph = st.mt[i] % 760;
      let a = ph < 60 ? ((ph * 256) / 60) | 0 : ph < 340 ? 256 : ph < 400 ? (((400 - ph) * 256) / 60) | 0 : 0;
      a = (a * lit) >> 8;
      if (a > 0) {
        const kd = st.lane[i] === 0 ? -85 : 85;
        addSource(st, D + kd, y + dir * 160, z + 5, (a * 60) >> 8, 5, 10);
        addSource(st, D + kd, y - dir * 250, z + 12, (a * 50) >> 8, 5, 10);
        if (hz4) {
          addSource(st, D - kd, y + dir * 160, z + 5, (a * 60) >> 8, 5, 10);
          addSource(st, D - kd, y - dir * 250, z + 12, (a * 50) >> 8, 5, 10);
        }
      }
    }
  }
}

// one lamp's copy of the window on the ceiling
function project(st, s, ZB, ZC) {
  const D = st.sD[s];
  const sy = st.sY[s];
  const sz = st.sZ[s];
  const I = st.sI[s];
  const ci = st.sC[s] * 3;
  const cr = COL[ci];
  const cg = COL[ci + 1];
  const cb = COL[ci + 2];
  const L = st.sL[s];
  const hz = ZC - sz;
  if (hz < 40) return; // a lamp at the ceiling's height or above lights the floor
  // a broad light, and the faint tail lamps and blinkers, are worked out
  // once for each 2 x 2 LEDs, and the broad lights throw no sharp shadow of
  // the limbs; the faint ones' shadows would not show
  const kind = st.sC[s];
  const sr = L >= 60 || kind === 3 || kind === 4 || kind === 5 ? 2 : 1;
  const treeOn = D > DT + 40 && sr === 1;
  const off = sr === 1 ? P >> 1 : P;
  // past the squared distance d2max this lamp stays under 4 of the eye's
  // 1023 steps wherever it falls
  const emax = (I * (hz >> 2)) >> 8;
  if (((ATT[8] * emax) >> 6) < 16) return;
  let lo8 = 8;
  let hi8 = NK;
  while (lo8 < hi8) {
    const mid = (lo8 + hi8) >> 1;
    if (((ATT[mid] * emax) >> 6) < 16) hi8 = mid;
    else lo8 = mid + 1;
  }
  const d2max = lo8 << 14;
  const R = st.R;
  const G = st.G;
  const B = st.B;
  const SA = st.SA;
  const SB = st.SB;
  const TT = st.TT;
  const dsp = st.dsp;
  const colD = st.colD;
  for (let x = 0; x < W; x += sr) {
    const dx = x * P + off;
    const u = ((dx * 65536) / (dx + D)) | 0; // Q16
    // where the ray meets the wall's plane, up from the sill, cm
    const b = ZC - ((u * hz) >> 16) - ZB;
    let w = (L * u) >> 16; // half the soft edge, cm of window
    if (w > (M >> 1) - 2) w = (M >> 1) - 2;
    if (b < -w - 1 || b > WH + w + 1) continue;
    const bi = b + M;
    const fb = ((SB[bi + w + 1] - SB[bi - w]) * INV[w]) >> 16;
    if (fb <= 0) continue;
    // the rows whose rays pass inside the window's width
    const nu = 65536 - u;
    const lo = WY0 - w - 1;
    const hi = WY0 + WW + w + 1;
    // cy (1 - u) + u sy = wy
    let ylo = fdiv(lo * 65536 - u * sy - off * nu, P * nu);
    let yhi = fdiv(hi * 65536 - u * sy - off * nu, P * nu) + 1;
    if (ylo < 0) ylo = 0;
    if (yhi > H - 1) yhi = H - 1;
    if (sr === 2) ylo -= ylo & 1;
    if (ylo > yhi) continue;
    // falloff: the column's share of the squared distance
    const ex = dx + D;
    const cxz = ex * ex + hz * hz;
    const e = (((I * fb) >> 8) * (hz >> 2)) >> 8;
    // a column whose brightest row stays under 4 of the eye's 1023 steps is
    // left out: the row nearest the lamp is the brightest
    const cy0 = ylo * P + off;
    const cy1 = yhi * P + off;
    const en = sy < cy0 ? cy0 - sy : sy > cy1 ? sy - cy1 : 0;
    if (((fall(cxz + en * en) * e) >> 6) < 16) continue;
    // the tree's plane: the height the rays cross it at, the tree's row
    // there, and how far the wind has moved each node at that height
    let tu = 0;
    let row = -1;
    let fz = 0;
    if (treeOn) {
      tu = (((dx + DT) * 65536) / (dx + D)) | 0;
      const tz = ZC - ((tu * hz) >> 16);
      const qz = tz * 16 - 32;
      if (qz >= 0 && qz < (TH - 1) << 6) {
        row = (qz >> 6) * TW;
        fz = qz & 63;
        const zi = tz - 128;
        let ri = zi >> 7;
        if (ri < 0) ri = 0;
        if (ri > GY - 2) ri = GY - 2;
        let f = zi - (ri << 7);
        if (f < 0) f = 0;
        if (f > 128) f = 128;
        for (let c = 0; c < GX; c++) {
          const a = dsp[ri * GX + c];
          colD[c] = a + (((dsp[(ri + 1) * GX + c] - a) * f) >> 7);
        }
      }
    }
    const cy = ylo * P + off;
    let wy = cy * nu + u * sy; // Q16
    const wstep = P * sr * nu;
    let ty = cy * (65536 - tu) + tu * sy;
    const tstep = P * sr * (65536 - tu);
    let ey = cy - sy;
    const ps = P * sr;
    // the falloff is worked out every eighth row and stepped between
    let at = 0;
    let ats = 0;
    let k8 = 0;
    // so is the wind's push along the wall, Q16 of Q4 cm: the rows read the
    // tree along a straight line, and between two nodes of the wind's grid
    // the push grows by the same step every row
    let dq = 0;
    let ddq = 0;
    let jb = -2147483648;
    for (let y = ylo; y <= yhi; y += sr, wy += wstep, ty += tstep, ey += ps, at += ats, k8--, dq += ddq) {
      if (k8 === 0) {
        at = fall(cxz + ey * ey);
        const e8 = ey + 8 * ps;
        ats = (fall(cxz + e8 * e8) - at) >> 3;
        k8 = 8;
      }
      if (cxz + ey * ey > d2max) continue;
      const a = (wy >> 16) - WY0;
      if (a < -w || a > WW + w) continue;
      const ai = a + M;
      let t = ((SA[ai + w + 1] - SA[ai - w]) * INV[w]) >> 16;
      if (t <= 0) continue;
      if (row >= 0) {
        // the limbs here have moved along the wall by the wind's grid
        const jq = ty - 12582912; // along the grid from its first node, Q16 cm
        if (jq >= jb) {
          const jj = jq >> 22;
          if (jj < 0) {
            dq = colD[0] * 65536;
            ddq = 0;
            jb = 0;
          } else if (jj > GX - 2) {
            dq = colD[GX - 1] * 65536;
            ddq = 0;
            jb = 2147483647;
          } else {
            const df = colD[jj + 1] - colD[jj];
            dq = colD[jj] * 65536 + df * ((jq - jj * 4194304) >> 6);
            ddq = df * (tstep >> 6);
            jb = (jj + 1) * 4194304;
          }
        }
        const q = (ty >> 12) - (dq >> 16) - 32;
        if (q >= 0 && q < (TW - 1) << 6) {
          const fx = q & 63;
          const p0 = row + (q >> 6);
          const top = TT[p0] * (64 - fx) + TT[p0 + 1] * fx;
          const bot = TT[p0 + TW] * (64 - fx) + TT[p0 + TW + 1] * fx;
          t = (t * ((top * (64 - fz) + bot * fz) >> 12)) >> 8;
          if (t <= 0) continue;
        }
      }
      const v = (((at * e) >> 6) * t) >> 8;
      const vr = (v * cr) >> 8;
      const vg = (v * cg) >> 8;
      const vb = (v * cb) >> 8;
      const p = y * W + x;
      R[p] += vr;
      G[p] += vg;
      B[p] += vb;
      if (sr === 2) {
        R[p + 1] += vr;
        G[p + 1] += vg;
        B[p + 1] += vb;
        R[p + W] += vr;
        G[p + W] += vg;
        B[p + W] += vb;
        R[p + W + 1] += vr;
        G[p + W + 1] += vg;
        B[p + W + 1] += vb;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const fh = interp(FLOOR, (st.k3s + 4096) * 2, 4);
  const ZB = fh + 90;
  const ZC = fh + 270;
  buildPanes(st);
  buildLevels(st);
  gather(st);
  st.R.fill(0);
  st.G.fill(0);
  st.B.fill(0);
  for (let s = 0; s < st.ns; s++) project(st, s, ZB, ZC);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r = st.R[p] >> 2;
      let g = st.G[p] >> 2;
      let b = st.B[p] >> 2;
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
}
