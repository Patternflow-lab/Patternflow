// ===== Patternflow pattern =====
// Title:   Blowball
// Family:  anemochory
// Idea:    Dandelion clocks stand against a low sun and give their seeds to the breeze: a seed lets go when the pull on it beats its hold, so each head is eaten from its windward side in bites, the freed parachutes drift, tumble and glint as they go, and where a head has gone bare a bud rises on a new stalk and opens into another clock.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 481.
// Round:   481
// ===============================
// @matrix 64x128
// @knobs Ripe=-1..1, Clocks=0..4, Float=-1..1, Sway=-1..1
//
// Knob 1: Ripe. How firmly the seeds hold. At -1 green clocks that keep their seeds through all but the strongest gusts; at the opening ripe ones that give a few seeds to every breath and a bite to every gust; at 1 overripe clocks that pour their seeds downwind as a stream and stand bare within seconds.
// Knob 2: Clocks. How many clocks stand, one to six, four at the opening. One is large and fills the upper panel; six are small and stand at different heights.
// Knob 3: Float. How the parachutes ride. At -1 heavy seeds that drop in short arcs and lie glinting in the grass for a few seconds; at the opening a slow downward drift across the panel, each seed at its own pace, so a bite pulls out into a stream; at 1 light ones whose parachutes catch the sun, hovering, wavering and sailing up out of the top.
// Knob 4: Sway. How limber the stalks are. At -1 stiff stalks that hardly move; at the opening a little give; at 1 whippy stalks that bow far in a gust and spring back, flinging seeds off as they swing.
//
// What the picture is. A dusk sky runs from deep blue at the top to a rose haze over the grass, with the sun low behind the clocks. Each clock is a sphere of fluff on a few hundred seeds round a small receptacle. Lit from behind, the fluff glows most at the rim, where the eye looks through the most of it, so a full clock is a soft disc with a bright edge and faint spokes inside. Wind comes in gusts of every size from one side, and its side changes now and then. A seed goes when the pull on it, more on the windward face, more where the gust strikes and more as the stalk whips, beats its hold, so a clock loses seeds a few at a time to each breath and in bites to a gust, and its windward edge wears into the disc. Holds loosen as a clock ages. A freed seed hangs under its parachute and rides the air, drifting with the wind, sinking or rising, wavering, and catching the sun as it turns. A clock worn down to a fifth of its seeds lets the rest go at once and its stalk fades, and a new bud rises somewhere else and opens into a full clock. A clock just opened holds firmly for a while, so a big gust strips the old clocks and leaves the young ones standing.
// The model. Sixty steps a second, all in integers. The wind is a slow wander plus gusts that rise in a quarter second and die over two; a gust's size is the product of three uniform draws, so most are small and a few are large, and each gust strikes one band of the panel's height harder. Each clock is a damped spring at the top of its stalk, driven by the wind. Seeds are directions on the unit sphere in Q14, each with its own hold and the cell of an 8 by 8 grid over the disc that its tuft falls in. A hold is the seed's own share times how ripe the clock is, loosening with age at the clock's own pace. The fluff is drawn per LED out to a quarter past the rim as the light through a shell, read from a table by the distance from the centre, times how full the grid still is there, read bilinearly between the four nearest cells; where fluff lies over fluff the two are screened, not added. Seeds add a bilinear dot at the tuft and a faint point on the beak. Free seeds are at most 512, each with a position and velocity in 256ths of an LED that relax towards the wind, scaled by how much air that seed catches, and the fall the Float knob sets, with a wobble from a sine table.
// What is not exact. The seeds do not shade each other, the clock does not turn, the stalk is a quadratic curve, and the air is one wind for the whole panel plus a wobble per seed.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step
const MAXH = 12; // clocks, the ones asked for and the ones going bare
const MAXS = 360; // seeds a clock
const MAXF = 512; // free seeds, in the air or lying in the grass
const NG = 8; // a clock's fluff is counted on an 8 by 8 grid over its disc
const PRE = 360; // steps run before the first frame, 6 s
const GROUND = 120; // the grass line

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
// angles are 65536ths of a turn
const sinA = (a) => SIN[(a >> 4) & 4095];
const cosA = (a) => SIN[((a >> 4) + 1024) & 4095];

function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the light through the shell of fluff, by the distance from the centre squared over the radius
// squared in 256ths, up to 400: the path through a shell whose inside is at 0.80 of the radius, a
// little light scattered into the middle, and a glow outside it to 1.25 radii
const SHELL = new Int32Array(401);
for (let i = 0; i <= 400; i++) {
  if (i <= 256) SHELL[i] = isqrt(65536 - 256 * i) - isqrt(i < 164 ? 41984 - 256 * i : 0) + (((256 - i) * 25) >> 8);
  else SHELL[i] = ((400 - i) * (400 - i) * 20) >> 14;
}
// the sky by row: deep blue above, rose low down, warm near the grass where the sun is
const SKY = new Int32Array(H * 3);
for (let y = 0; y < H; y++) {
  const g = y << 1; // 0..254 down the panel
  const g2 = (g * g) >> 8;
  const g4 = (g2 * g2) >> 8;
  SKY[y * 3] = 3 + ((g2 * 22) >> 8) + ((g4 * 30) >> 8);
  SKY[y * 3 + 1] = 5 + ((g2 * 4) >> 8) + ((g4 * 14) >> 8);
  SKY[y * 3 + 2] = 20 + ((g * 16) >> 8) + ((g4 * 6) >> 8);
}

// state laid out flat so the C++ copy can mirror it
const SDX = new Int16Array(MAXH * MAXS);
const SDY = new Int16Array(MAXH * MAXS);
const SDZ = new Int16Array(MAXH * MAXS);
const SHO = new Int16Array(MAXH * MAXS); // hold
const SGC = new Uint8Array(MAXH * MAXS); // the grid cell a seed's tuft falls in
const SON = new Uint8Array(MAXH * MAXS);
const CNT = new Int16Array(MAXH * NG * NG); // seeds left by cell
const CNT0 = new Int16Array(MAXH * NG * NG); // and at the start
const FULL = new Int32Array((NG + 2) * (NG + 2));
const CDX = new Int32Array(W); // a clock's columns: offset from its middle in 8ths, grid cells and the blend between
const CFX = new Int32Array(W);
const CC0 = new Int32Array(W);
const CC1 = new Int32Array(W); // a clock's cells, 256ths full, padded by one, while it is drawn
const FX = new Int32Array(MAXF);
const FY = new Int32Array(MAXF);
const FVX = new Int32Array(MAXF);
const FVY = new Int32Array(MAXF);
const FPH = new Int32Array(MAXF);
const FON = new Uint8Array(MAXF);
const AR = new Int16Array(W * H);
const AG = new Int16Array(W * H);
const AB = new Int16Array(W * H);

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
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    wph1: 0,
    wph2: 0,
    side: 1,
    gust: 0,
    gtar: 0,
    gfy: 0, // the height on the panel a gust strikes hardest, 256ths of an LED
    gap: 0, // steps until another bud may rise
    base: 0,
    w: 0,
    stage: new Int32Array(MAXH),
    timer: new Int32Array(MAXH),
    bx: new Int32Array(MAXH),
    cx: new Int32Array(MAXH),
    cy: new Int32Array(MAXH),
    rad: new Int32Array(MAXH),
    ox: new Int32Array(MAXH),
    ov: new Int32Array(MAXH),
    ns: new Int32Array(MAXH),
    vig: new Int32Array(MAXH), // how fast its holds loosen, 64ths
    left: new Int32Array(MAXH),
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const nClocks = (st) => 1 + ((st.k2 * 5 + 4096) >> 13); // one to six, four at the opening
const RLO = [0, 17, 14, 12, 10, 9, 8];
const RHI = [0, 21, 17, 14, 13, 11, 10];

// a new clock at a free place, its seeds laid on the sphere
function spawn(st, h) {
  const n = nClocks(st);
  const r = RLO[n] + rndInt(st, RHI[n] - RLO[n] + 1);
  let best = 0;
  let bx = 0;
  let by = 0;
  for (let k = 0; k < 4; k++) {
    const x = r - 4 + rndInt(st, W + 8 - 2 * r);
    const y = r + 6 + rndInt(st, 96 - r);
    let d = 1 << 30;
    for (let j = 0; j < MAXH; j++) {
      if (j === h || st.stage[j] < 0) continue;
      const dx = x - (st.cx[j] >> 8);
      const dy = y - (st.cy[j] >> 8);
      const q = dx * dx + dy * dy - (r + st.rad[j]) * (r + st.rad[j]);
      if (q < d) d = q;
    }
    if (k === 0 || d > best) {
      best = d;
      bx = x;
      by = y;
    }
  }
  st.cx[h] = bx << 8;
  st.cy[h] = by << 8;
  st.bx[h] = (bx + rndInt(st, 9) - 4) << 8;
  st.rad[h] = r;
  st.ox[h] = 0;
  st.ov[h] = 0;
  const ns = Math.min(MAXS, (r * r * 3) >> 1);
  st.ns[h] = ns;
  st.left[h] = ns;
  const base = h * MAXS;
  for (let c = 0; c < NG * NG; c++) CNT[h * NG * NG + c] = 0;
  for (let i = 0; i < ns; i++) {
    const z = rndInt(st, 32769) - 16384;
    const a = next(st) & 65535;
    const s = isqrt(268435456 - z * z);
    const dx = (s * cosA(a)) >> 14;
    const dy = (s * sinA(a)) >> 14;
    SDX[base + i] = dx;
    SDY[base + i] = dy;
    SDZ[base + i] = z;
    SHO[base + i] = 2400 + rndInt(st, 1600);
    const gx = (dx + 16384) >> 12 > 7 ? 7 : (dx + 16384) >> 12;
    const gy = (dy + 16384) >> 12 > 7 ? 7 : (dy + 16384) >> 12;
    SGC[base + i] = gy * NG + gx;
    CNT[h * NG * NG + gy * NG + gx]++;
    SON[base + i] = 1;
  }
  for (let c = 0; c < NG * NG; c++) CNT0[h * NG * NG + c] = CNT[h * NG * NG + c];
  st.vig[h] = 128 + rndInt(st, 161);
  st.stage[h] = 0;
  st.timer[h] = 0;
}

function launch(st, x, y, vx, vy) {
  const ph = next(st) & 65535; // drawn first, so a full sky does not change what the clocks do
  for (let k = 0; k < MAXF; k++) {
    if (!FON[k]) {
      FON[k] = 1;
      FX[k] = x;
      FY[k] = y;
      FVX[k] = vx;
      FVY[k] = vy;
      FPH[k] = ph;
      return;
    }
  }
}

function step(st) {
  // the wind: a wander, a side that turns now and then, and gusts
  st.wph1 = (st.wph1 + 23) & 65535;
  st.wph2 = (st.wph2 + 61) & 65535;
  st.base = 900 + ((sinA(st.wph1) * 350 + sinA(st.wph2) * 200) >> 14);
  if (rndInt(st, 2400) === 0) st.side = -st.side;
  if (rndInt(st, 170) === 0) {
    const a = rndInt(st, 4096);
    const b = rndInt(st, 4096);
    const c = rndInt(st, 4096);
    st.gtar = 300 + ((((a * b) >> 12) * c) >> 10);
    st.gfy = rndInt(st, 28160);
  }
  st.gust += (st.gtar - st.gust) >> 4;
  st.gtar -= st.gtar >> 7;
  st.w = st.side * (st.base + st.gust);
  // clocks
  const n = nClocks(st);
  const kk = 90 - (((st.k4 + 4096) * 70) >> 13); // stiffness
  const ff = 3 + ((st.k4 + 4096) >> 11); // drive
  const ripe = 7168 - (((st.k1 + 4096) * 6144) >> 13); // hold scale, 4096ths
  // as many full clocks as asked for: a bud starts when a clock is half bare, and a knob turned down
  // sends the newest away
  let fresh = 0;
  for (let h = 0; h < MAXH; h++) {
    const s = st.stage[h];
    if (s === 0 || s === 1 || (s === 2 && st.left[h] * 2 >= st.ns[h])) {
      fresh++;
      if (fresh > n) {
        st.stage[h] = s === 0 ? -1 : 3;
        st.timer[h] = 0;
      }
    }
  }
  // buds come up one at a time, a second or more apart
  if (st.gap > 0) st.gap--;
  if (fresh < n && st.gap <= 0) {
    for (let h = 0; h < MAXH; h++) {
      if (st.stage[h] < 0) {
        spawn(st, h);
        st.gap = 60 + rndInt(st, 120);
        break;
      }
    }
  }
  for (let h = 0; h < MAXH; h++) {
    if (st.stage[h] < 0) continue;
    st.timer[h]++;
    // the head on its spring
    const acc = ((-kk * st.ox[h]) >> 8) - (st.ov[h] >> 3) + ((st.w * ff) >> 8);
    st.ov[h] += acc;
    st.ox[h] += st.ov[h] >> 4;
    const stg = st.stage[h];
    if (stg === 0 && st.timer[h] >= 140) {
      st.stage[h] = 1;
      st.timer[h] = 0;
    } else if (stg === 1 && st.timer[h] >= 120) {
      st.stage[h] = 2;
      st.timer[h] = 0;
    } else if (stg === 2) {
      if (st.left[h] * 5 < st.ns[h]) {
        st.stage[h] = 3;
        st.timer[h] = 0;
      }
    } else if (stg === 3 && st.timer[h] >= 180) {
      st.stage[h] = -1;
      continue;
    }
    if (st.stage[h] !== 2 && st.stage[h] !== 3) continue;
    // seeds let go
    const age = st.stage[h] === 2 && st.timer[h] < 4000 ? st.timer[h] : 4000;
    const lt = (age * st.vig[h]) >> 6;
    const loose = 4096 - (lt > 3800 ? 3800 : lt);
    // a clock just opened holds firmly, four times at the opening ripeness, easing over 13 seconds
    const firm = age < 768 ? 4096 + ((((768 - age) << 4) * ripe) >> 12) : 4096;
    const hs = (((ripe * loose) >> 12) * firm) >> 12;
    const whip = (st.ov[h] < 0 ? -st.ov[h] : st.ov[h]) * 3;
    // nothing can go while the strongest pull falls short of the weakest hold
    const most = ((st.base * 5632) >> 12) + (((st.gust * 5632) >> 12) * 4096 >> 12) + whip;
    if (st.stage[h] === 2 && most <= (2400 * hs) >> 12) continue;
    const r = st.rad[h];
    const hx = st.cx[h] + st.ox[h];
    const hy = st.cy[h];
    const base = h * MAXS;
    for (let i = 0; i < st.ns[h]; i++) {
      if (!SON[base + i]) continue;
      const e = st.side > 0 ? -SDX[base + i] : SDX[base + i];
      const ex = 1536 + (e > 0 ? e >> 2 : 0);
      // a gust strikes one band of the panel hardest
      let df = hy + ((SDY[base + i] * r) >> 6) - st.gfy;
      if (df < 0) df = -df;
      const foc = df >= 3072 ? 1024 : 4096 - df;
      const pull = ((st.base * ex) >> 12) + ((((st.gust * ex) >> 12) * foc) >> 12) + whip;
      const hold = st.stage[h] === 3 ? 0 : (SHO[base + i] * hs) >> 12; // the last few all go
      if (pull > hold && (next(st) & 7) === 0) {
        SON[base + i] = 0;
        st.left[h]--;
        CNT[h * NG * NG + SGC[base + i]]--;
        const tx = hx + ((SDX[base + i] * r) >> 6);
        const ty = hy + ((SDY[base + i] * r) >> 6);
        launch(st, tx, ty, (SDX[base + i] >> 9) + ((st.w * 60) >> 12), (SDY[base + i] >> 9) - 8);
      }
    }
  }
  // free seeds
  // heavy seeds drop fast and straight; light ones hang on the air, lift a little and waver
  const fall = 24 - ((st.k3 * (st.k3 < 0 ? 44 : 32)) >> 12);
  const tvx0 = (st.w * 70) >> 12;
  const wob = st.k3 + 8192;
  for (let k = 0; k < MAXF; k++) {
    if (!FON[k]) continue;
    if (FON[k] === 2) {
      // lying in the grass; FVY counts down
      if (--FVY[k] <= 0) FON[k] = 0;
      continue;
    }
    FPH[k] = (FPH[k] + 300 + (k & 63)) & 65535;
    // each parachute catches the air its own amount, so a bite pulls out into a stream
    const cat = 160 + ((k * 37) & 191);
    const tvx = ((tvx0 * cat) >> 8) + ((sinA(FPH[k]) * wob) >> 23);
    const tvy = ((fall * (448 - cat)) >> 8) + ((sinA((FPH[k] * 3 + 9000) & 65535) * wob) >> 23);
    FVX[k] += (tvx - FVX[k]) >> 5;
    FVY[k] += (tvy - FVY[k]) >> 5;
    FX[k] += FVX[k];
    FY[k] += FVY[k];
    if (FX[k] < -1536 || FX[k] > (W << 8) + 1536 || FY[k] < -1536) FON[k] = 0;
    else if (FY[k] >= GROUND << 8) {
      FON[k] = 2;
      FY[k] = (GROUND << 8) + (((k * 5) & 3) << 8) + 128;
      FVY[k] = 300;
    }
  }
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.wph1 = next(st) & 65535;
  st.wph2 = next(st) & 65535;
  st.side = next(st) & 1 ? 1 : -1;
  for (let h = 0; h < MAXH; h++) st.stage[h] = -1;
  const n = nClocks(st);
  for (let h = 0; h < n; h++) {
    spawn(st, h);
    st.stage[h] = 2;
    st.timer[h] = h * 150 + rndInt(st, 150); // young clocks of different ages
  }
  for (let i = 0; i < MAXF; i++) FON[i] = 0;
  for (let k = 0; k < PRE; k++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

// add a dot at (x, y) in 256ths of an LED, split bilinearly over four LEDs
function dot(x, y, r, g, b) {
  const xi = x >> 8;
  const yi = y >> 8;
  const fx = x & 255;
  const fy = y & 255;
  const w00 = ((256 - fx) * (256 - fy)) >> 8;
  const w10 = (fx * (256 - fy)) >> 8;
  const w01 = ((256 - fx) * fy) >> 8;
  const w11 = (fx * fy) >> 8;
  if (yi >= 0 && yi < H) {
    if (xi >= 0 && xi < W) {
      const i = yi * W + xi;
      AR[i] += (r * w00) >> 8;
      AG[i] += (g * w00) >> 8;
      AB[i] += (b * w00) >> 8;
    }
    if (xi + 1 >= 0 && xi + 1 < W) {
      const i = yi * W + xi + 1;
      AR[i] += (r * w10) >> 8;
      AG[i] += (g * w10) >> 8;
      AB[i] += (b * w10) >> 8;
    }
  }
  if (yi + 1 >= 0 && yi + 1 < H) {
    if (xi >= 0 && xi < W) {
      const i = (yi + 1) * W + xi;
      AR[i] += (r * w01) >> 8;
      AG[i] += (g * w01) >> 8;
      AB[i] += (b * w01) >> 8;
    }
    if (xi + 1 >= 0 && xi + 1 < W) {
      const i = (yi + 1) * W + xi + 1;
      AR[i] += (r * w11) >> 8;
      AG[i] += (g * w11) >> 8;
      AB[i] += (b * w11) >> 8;
    }
  }
}

function put(x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = y * W + x;
  AR[i] += r;
  AG[i] += g;
  AB[i] += b;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  for (let y = 0; y < H; y++) {
    const ground = y >= GROUND;
    const r0 = ground ? 5 : SKY[y * 3];
    const g0 = ground ? 8 : SKY[y * 3 + 1];
    const b0 = ground ? 6 : SKY[y * 3 + 2];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      AR[i] = r0;
      AG[i] = g0;
      AB[i] = b0;
    }
  }
  for (let h = 0; h < MAXH; h++) {
    const stg = st.stage[h];
    if (stg < 0) continue;
    const tm = st.timer[h];
    // how far the stalk has risen and the clock opened, 256ths
    const rise = stg === 0 ? ((tm * 256) / 140) | 0 : 256;
    const open = stg === 0 ? 0 : stg === 1 ? ((tm * 256) / 120) | 0 : 256;
    const fade = stg === 3 ? 256 - (((tm * 256) / 180) | 0) : 256;
    const top = st.cy[h] >> 8;
    const ty = GROUND - (((GROUND - top) * rise) >> 8);
    const hx = st.cx[h] + st.ox[h];
    const bx = st.bx[h];
    // the stalk, bending most near the head
    const span = GROUND - ty;
    for (let y = ty; y < GROUND; y++) {
      const u = span > 0 ? (((GROUND - y) << 8) / span) | 0 : 256; // 0 at the ground, 256 at the head
      const u2 = (u * u) >> 8;
      const sx = bx + (((st.cx[h] - bx) * u) >> 8) + ((st.ox[h] * u2) >> 8);
      const xi = sx >> 8;
      put(xi, y, (26 * fade) >> 8, (36 * fade) >> 8, (22 * fade) >> 8);
      put(xi + 1, y, (10 * fade) >> 8, (14 * fade) >> 8, (9 * fade) >> 8);
    }
    const hy = (ty << 8) + 128;
    const r = st.rad[h];
    if (stg <= 1) {
      // a closed bud, giving way to the clock as it opens
      const bw = 256 - open;
      const bxi = hx >> 8;
      for (let k = -3; k < 3; k++) put(bxi, ty + k, (30 * bw) >> 8, (46 * bw) >> 8, (24 * bw) >> 8);
      put(bxi, ty - 3, (70 * bw) >> 8, (70 * bw) >> 8, (60 * bw) >> 8);
      if (stg === 0) continue;
    }
    // how full each cell of the disc still is; a corner cell with no seeds takes the clock's whole
    // fullness, and the border copies the cell inside it so the glow goes where the seeds went
    const frac = ((st.left[h] << 8) / st.ns[h]) | 0;
    const hb = h * NG * NG;
    const NP = NG + 2;
    for (let gy = 0; gy < NG; gy++) {
      for (let gx = 0; gx < NG; gx++) {
        const c0 = CNT0[hb + gy * NG + gx];
        FULL[(gy + 1) * NP + gx + 1] = c0 > 0 ? ((CNT[hb + gy * NG + gx] << 8) / c0) | 0 : frac;
      }
      FULL[(gy + 1) * NP] = FULL[(gy + 1) * NP + 1];
      FULL[(gy + 1) * NP + NG + 1] = FULL[(gy + 1) * NP + NG];
    }
    for (let gx = 0; gx < NP; gx++) {
      FULL[gx] = FULL[NP + gx];
      FULL[(NG + 1) * NP + gx] = FULL[NG * NP + gx];
    }
    const rr = (r * open) >> 8; // radius now, LEDs
    const rq = (r * open) >> 2; // and in 64ths
    const rt = (rq * 236) >> 8; // where the tufts sit, a little inside the fluff's edge
    if (rr > 0) {
      const lit = (open * fade) >> 8;
      const R = (rr * 5) >> 2; // the glow reaches 1.25 radii
      const R2 = R * R * 64;
      const r2 = rr * rr * 64; // 8ths of an LED, squared
      const kg = (128 << 12) / rr | 0; // grid 256ths of a cell per 8th of an LED, 4096ths
      const kr = (16777216 / r2) | 0; // so that (d2 * kr) >> 16 is d2 over r2 in 256ths, with no division per LED
      const cxi = hx >> 8;
      const cyi = hy >> 8;
      const fxo = (hx >> 5) & 7;
      const fyo = (hy >> 5) & 7;
      const x0 = cxi - R < 0 ? 0 : cxi - R;
      const x1 = cxi + R > W - 1 ? W - 1 : cxi + R;
      const y0 = cyi - R < 0 ? 0 : cyi - R;
      const y1 = cyi + R > H - 1 ? H - 1 : cyi + R;
      // each column's offset and grid cells, once for the clock
      for (let x = x0; x <= x1; x++) {
        const dx8 = ((x - cxi) << 3) + 4 - fxo;
        const uq = (((dx8 + rr * 8) * kg) >> 12) - 128;
        const ux = uq >> 8;
        CDX[x] = dx8;
        CFX[x] = uq & 255;
        CC0[x] = ux < -1 ? 0 : ux > NG - 1 ? NG : ux + 1;
        CC1[x] = ux + 1 < -1 ? 0 : ux + 1 > NG - 1 ? NG : ux + 2;
      }
      for (let y = y0; y <= y1; y++) {
        const dy8 = ((y - cyi) << 3) + 4 - fyo;
        const dy2 = dy8 * dy8;
        const vq = (((dy8 + rr * 8) * kg) >> 12) - 128;
        const vy = vq >> 8;
        const fy = vq & 255;
        const row = (vy < -1 ? 0 : vy > NG - 1 ? NG : vy + 1) * (NG + 2);
        const row2 = (vy + 1 < -1 ? 0 : vy + 1 > NG - 1 ? NG : vy + 2) * (NG + 2);
        for (let x = x0; x <= x1; x++) {
          const dx8 = CDX[x];
          const d2 = dx8 * dx8 + dy2;
          if (d2 >= R2) continue;
          const i = y * W + x;
          // the shell and its glow, as full as the cells round it
          const si = (d2 * kr) >> 16;
          let cr = 0;
          let cg = 0;
          let cb = 0;
          if (si <= 400) {
            const fx = CFX[x];
            const c0 = CC0[x];
            const c1 = CC1[x];
            const a0 = FULL[row + c0];
            const top = a0 + (((FULL[row + c1] - a0) * fx) >> 8);
            const b0 = FULL[row2 + c0];
            const bot = b0 + (((FULL[row2 + c1] - b0) * fx) >> 8);
            const fu = top + (((bot - top) * fy) >> 8);
            const v = (((SHELL[si] * fu) >> 8) * lit) >> 8;
            cr += (v * 310) >> 8;
            cg += (v * 287) >> 8;
            cb += (v * 252) >> 8;
          }
          // fluff over fluff lets light through rather than adding to it
          const ar = AR[i];
          const ag = AG[i];
          const ab = AB[i];
          AR[i] = ar >= 256 ? ar : ar + cr - ((ar * cr) >> 8);
          AG[i] = ag >= 256 ? ag : ag + cg - ((ag * cg) >> 8);
          AB[i] = ab >= 256 ? ab : ab + cb - ((ab * cb) >> 8);
        }
      }
    }
    // seeds, faint while the clock is still opening and they are crowded at its middle
    const op2 = (open * open) >> 8;
    const base = h * MAXS;
    for (let i = 0; i < st.ns[h]; i++) {
      if (!SON[base + i]) continue;
      const dz = SDZ[base + i] < 0 ? -SDZ[base + i] : SDZ[base + i];
      const e = 256 - (dz >> 6);
      const b = (((((30 + ((e * e * 90) >> 16)) * fade) >> 8) * op2) >> 8);
      const dx = SDX[base + i];
      const dy = SDY[base + i];
      const tx = (dx * rt) >> 12;
      const ty2 = (dy * rt) >> 12;
      dot(hx + tx, hy + ty2, b, (b * 236) >> 8, (b * 206) >> 8);
      // a point on its beak, somewhere between a quarter and three quarters of the way out
      const f = 64 + ((i * 37) & 127);
      const sb = (b * 3) >> 4;
      put((hx + ((tx * f) >> 8)) >> 8, (hy + ((ty2 * f) >> 8)) >> 8, sb, sb, (sb * 7) >> 3);
    }
    // the receptacle
    const cb = (((fade * 50) >> 8) * op2) >> 8;
    dot(hx - 128, hy - 128, cb, (cb * 3) >> 2, cb >> 1);
  }
  // free seeds: the pappus, as wide as the seed is light, with the seed hanging under it
  const pap = ((st.k3 + 4096) * (st.k3 + 4096)) >> 19;
  for (let k = 0; k < MAXF; k++) {
    if (!FON[k]) continue;
    const tw = 150 + ((sinA((FPH[k] * 5) & 65535) * 90) >> 14);
    if (FON[k] === 2) {
      const g = ((tw * FVY[k]) / 400) | 0;
      dot(FX[k], FY[k], g, (g * 236) >> 8, (g * 206) >> 8);
      continue;
    }
    dot(FX[k], FY[k], tw, (tw * 236) >> 8, (tw * 206) >> 8);
    const pw = (tw * pap) >> 8;
    if (pw > 0) {
      // its hairs, one LED out to each side and above
      const px = (FX[k] + 128) >> 8;
      const py = (FY[k] + 128) >> 8;
      const pg = (pw * 236) >> 8;
      const pb = (pw * 206) >> 8;
      put(px - 1, py - 1, pw, pg, pb);
      put(px + 1, py - 1, pw, pg, pb);
      put(px, py - 1, (pw * 3) >> 2, (pg * 3) >> 2, (pb * 3) >> 2);
    }
    put(FX[k] >> 8, (FY[k] >> 8) + 2, 26, 18, 10);
  }
  for (let i = 0; i < W * H; i++) {
    const r = AR[i] > 255 ? 255 : AR[i];
    const g = AG[i] > 255 ? 255 : AG[i];
    const b = AB[i] > 255 ? 255 : AB[i];
    display.setPixel(i & 63, i >> 6, r, g, b);
  }
}
