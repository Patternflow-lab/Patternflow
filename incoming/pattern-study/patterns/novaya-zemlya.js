// ===== Patternflow pattern =====
// Title:   Novaya Zemlya
// Family:  mirage
// Idea:    The midnight Sun sits on a polar horizon seen through three layers of cold and warm air that stretch it into a vase, stack it into slices or lift it back up from below the sea, while the pack ice and its bergs on the horizon are pulled into towers and turned upside down, and the colours of every edge split because blue light bends more than red.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 371; the Novaya Zemlya effect, named for the Sun that Willem Barentsz's crew saw two weeks too early there in 1597, where a duct of cold air bends light round the curve of the sea; the view rows are mapped to source rows by three smooth lenses of air and each colour takes its own lens strength, so the upper rim of the Sun goes blue-green
// Round:   373
// ===============================
// @matrix 64x128
// @knobs Layers=-1..1, Sun=0..4, Ice=-1..1, Hue=0..1
//
// Knob 1: Layers. How much the air layers the picture. At -1 the air is nearly even: the Sun is a round disc and the horizon is straight. At 0, the opening, one layer sits on the horizon and two above it, strong enough now and then to stretch what is behind them into a wall. At 1 a lens as wide as the sky pulls the warm band out over the whole picture, a row of copies stacks the Sun in slices, and the bergs stand up as towers, some of them upside down.
// Knob 2: Sun. How high the Sun rides, and how much of the sky it takes with it. At 0 it is below the horizon most of the time, the sky is deep indigo and only the layers lift its upper edge into view; at 2, the opening, it hangs on the horizon and sinks into it and rises again every half minute or so; at 4 it stands 40 rows up, round and white over a gold sky, and the glitter road widens.
// Knob 3: Ice. How much ice there is. At -1 the sea is open; at 0, the opening, a few bergs on the horizon and a scatter of floes on the water beside it; at 1 a crowded line of tall tabular bergs, and slabs of floating ice that cover the sea to the bottom of the picture.
// Knob 4: Hue. Where the colours of the sky and the ice sit on the wheel. At 0.06, the opening, the sky runs from indigo to rose to gold; the Sun's colour follows.
//
// The view. A telephoto of the horizon: the panel's rows are the elevation of what the eye sees, and the horizon of a flat world would be row 70. Each row of the panel looks at a row of the real scene, and in plain air the two are the same. Three smooth lenses of air, each a bump u*exp(-u*u) of its own height, thickness and strength, push the row looked at up or down, so where a lens is strong the rows look at the same scene row (it stretches into a wall) or look at it the wrong way round (it turns over). A fourth lens is 36 rows thick, and a sine of copies runs under it; the Layers knob brings both in. The lenses wander over tens of seconds and each strength rises and falls at its own times, mostly weak and now and then at its full size.
//
// The colours. Blue light is bent harder than red, so the red, green and blue of an LED each look at their own scene row: where the lens is strong the three differ by a row or two and the Sun and the sky take a coloured fringe, blue-green above the Sun and red below it. The clouds, the sea and the ice read their place from the green row alone, so a berg keeps one clean edge.
//
// The scene. A low Sun with a limb-darkened disc and a glow 20 LEDs wide, four cloud streaks lit from the Sun's side, the sea with a gold glitter road under the Sun, and two rings of ice on the horizon, tall far bergs hazed with violet and low near floes in black, each with a lit rim. The ice slides along the horizon at its own pace and the boat turns the Sun from side to side.
//
// The device twin, novaya-zemlya.h, draws the same frames: every clock is a 32-bit integer, the world steps in fixed 33 ms steps in integers, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const STEP_US = 33333;
const HS = 70; // the horizon row of the scene
const HSQ = HS << 8;
const R2MAX = 400; // the Sun's glow reaches 20 LEDs

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const EASE = new Int32Array(257); // 0 to 16384, a half cosine
for (let i = 0; i <= 256; i++) EASE[i] = (16384 - SIN[(2 * i + 256) & 1023]) >> 1;

function isqrt(n) {
  let r = 0,
    b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// exp(-x) with x in Q12, in Q14: (1 / (1 + x/64)) ^ 64 by six squarings
function expneg(xq) {
  const a = xq >> 6;
  let v = Math.floor((4096 * 65536) / (4096 + a));
  for (let i = 0; i < 6; i++) v = Math.floor((v * v) / 65536);
  return v >> 2;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (n) => (rnd() >>> 8) % n;

const GU = new Int32Array(256); // u*exp(-u*u) in Q14 at u = i/64
const COV = new Uint8Array(R2MAX); // the Sun's disc, how much of an LED it covers, by squared radius
const DISC = [new Uint8Array(R2MAX), new Uint8Array(R2MAX), new Uint8Array(R2MAX)]; // its colour, limb darkened
const GLOW = [new Uint8Array(R2MAX), new Uint8Array(R2MAX), new Uint8Array(R2MAX)]; // its glow, added
const GRAD = [new Uint8Array(H), new Uint8Array(H), new Uint8Array(H)]; // sky and sea by scene row
const CLB = new Int32Array(16); // a cloud streak's profile
const NZC = new Int32Array(256); // soft noise along a cloud
const NZ2 = new Uint8Array(64 * 128); // glitter
const HXT = new Int32Array(R2MAX + 1); // half the width of the glow at a row, in Q4 LEDs, by what is left of the squared radius
const LITX = new Int32Array(64); // how much the sun lights the cloud, by distance across
const PATH = new Int32Array(64); // the glitter road's glow across
const HBF = new Int32Array(128); // far bergs, full height Q8
const RKF = new Int32Array(128);
const HBN = new Int32Array(128); // near floes
const RKN = new Int32Array(128);
const HFE = new Int32Array(128); // what the Ice knob lets stand
const HNE = new Int32Array(128);

// what wanders: init, low, high, shortest and longest stay in steps
const WI = [
  [0, -8 * 256, 8 * 256, 500, 1300], // 0 the Sun's height around the knob's, rows
  [32 * 16, 26 * 16, 38 * 16, 400, 1100], // 1 the Sun's place across, Q4 LEDs
  [(HS - 3) * 256, (HS - 7) * 256, (HS + 1) * 256, 400, 1000], // 2 lens 0 height, rows
  [(HS - 13) * 256, (HS - 21) * 256, (HS - 7) * 256, 450, 1100], // 3 lens 1
  [(HS - 30) * 256, (HS - 44) * 256, (HS - 18) * 256, 500, 1200], // 4 lens 2
  [1280, 1024, 2304, 400, 1000], // 5 lens 0 thickness, rows
  [1792, 1280, 2816, 450, 1100], // 6 lens 1
  [2560, 1792, 3584, 500, 1200], // 7 lens 2
  [230, 0, 256, 350, 1100], // 8 lens 0 strength
  [170, 0, 256, 350, 1100], // 9 lens 1
  [120, 0, 256, 350, 1100], // 10 lens 2
  [256, 128, 384, 600, 1500], // 11 the drift of the ice and the clouds
  [(HS - 6) * 256, (HS - 16) * 256, (HS + 2) * 256, 500, 1200], // 12 where the stack stands, rows
  [22 * 256, 16 * 256, 30 * 256, 450, 1100], // 13 the stack's period, rows
  [180, 60, 256, 400, 1100], // 14 the stack's strength
];
const NW = WI.length;
const AMAX = [14 * 256, 22 * 256, 26 * 256]; // the strongest lens, rows

let S = null;
const SR = [new Int32Array(H), new Int32Array(H), new Int32Array(H)]; // the scene row each colour of each row looks at
const SHX = new Int32Array(H);
const DD = new Int32Array(H);

function hrot(r, g, b, a) {
  // rotate a colour about the grey axis by a / 1024 of a turn, in YIQ
  const y = (77 * r + 150 * g + 29 * b) >> 8;
  const i = (153 * r - 70 * g - 82 * b) >> 8;
  const q = (54 * r - 134 * g + 80 * b) >> 8;
  const c = SIN[(a + 256) & 1023];
  const s = SIN[a & 1023];
  const i2 = (i * c - q * s) >> 14;
  const q2 = (i * s + q * c) >> 14;
  let R = y + ((245 * i2 + 159 * q2) >> 8);
  let G = y + ((-70 * i2 - 166 * q2) >> 8);
  let B = y + ((-283 * i2 + 436 * q2) >> 8);
  R = R < 0 ? 0 : R > 255 ? 255 : R;
  G = G < 0 ? 0 : G > 255 ? 255 : G;
  B = B < 0 ? 0 : B > 255 ? 255 : B;
  return [R, G, B];
}

const SKYA = [
  [0, 12, 10, 50],
  [22, 56, 24, 92],
  [44, 150, 50, 108],
  [58, 238, 100, 72],
  [69, 255, 166, 62],
  [70, 112, 60, 76],
  [78, 44, 38, 84],
  [96, 12, 26, 64],
  [127, 5, 12, 36],
];

function buildPalette(hk) {
  const a = ((hk - 15) * 4) & 1023;
  const rot = SKYA.map((k) => [k[0], ...hrot(k[1], k[2], k[3], a)]);
  for (let y = 0; y < H; y++) {
    let j = 0;
    while (j < rot.length - 2 && y >= rot[j + 1][0]) j++;
    const k0 = rot[j],
      k1 = rot[j + 1];
    const span = k1[0] - k0[0];
    const t = span ? ((y - k0[0]) * 256) / span : 0;
    for (let c = 0; c < 3; c++) GRAD[c][y] = k0[1 + c] + (((k1[1 + c] - k0[1 + c]) * Math.floor(t)) >> 8);
  }
  S.far = hrot(74, 54, 108, a);
  S.near = hrot(20, 18, 48, a);
  S.rim = hrot(255, 196, 120, a);
  const CD = [
    [92, 44, 84],
    [70, 34, 96],
    [50, 28, 100],
    [34, 22, 84],
  ];
  const CL = [
    [255, 130, 70],
    [236, 110, 110],
    [200, 90, 150],
    [150, 70, 170],
  ];
  for (let b = 0; b < 4; b++) {
    S.cd[b] = hrot(CD[b][0], CD[b][1], CD[b][2], a);
    S.cl[b] = hrot(CL[b][0], CL[b][1], CL[b][2], a);
  }
  S.sea = hrot(190, 90, 70, a);
  S.glit = hrot(255, 200, 110, a);
}

function build() {
  for (let i = 0; i < 256; i++) GU[i] = (i * expneg(i * i)) >> 6;
  // the Sun: a disc of radius 8 and a glow
  const RD = 9;
  const cen = [255, 250, 222],
    limb = [255, 176, 70];
  for (let r2 = 0; r2 < R2MAX; r2++) {
    const rq = isqrt(r2 << 8);
    let cv = (RD * 16 + 8 - rq) * 16;
    COV[r2] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
    let p = Math.floor((r2 * 256) / (RD * RD));
    if (p > 256) p = 256;
    p = (p * p) >> 8;
    for (let c = 0; c < 3; c++) DISC[c][r2] = cen[c] + (((limb[c] - cen[c]) * p) >> 8);
    // a glow that falls by the square of the radius, and a broad one
    let g = Math.floor((96 * 256) / (256 + ((r2 * 256) >> 5)));
    g += Math.floor((40 * 256) / (256 + ((r2 * 256) >> 8)));
    g = Math.floor((g * (R2MAX - r2) * 3) / (R2MAX * 2));
    for (let c = 0; c < 3; c++) GLOW[c][r2] = g > 255 ? 255 : g;
  }
  for (let k = 0; k <= R2MAX; k++) HXT[k] = isqrt(k << 8);
  // a cloud streak, 11 rows, a half sine
  for (let k = 0; k < 16; k++) CLB[k] = k <= 10 ? SIN[Math.floor((k * 512) / 10)] >> 6 : 0;
  // soft noise: random then three boxes
  const raw = new Int32Array(256);
  for (let i = 0; i < 256; i++) raw[i] = rr(256);
  for (let pass = 0; pass < 3; pass++) {
    const tmp = new Int32Array(256);
    for (let i = 0; i < 256; i++) tmp[i] = (raw[(i + 255) & 255] + raw[i] * 2 + raw[(i + 1) & 255]) >> 2;
    raw.set(tmp);
  }
  let lo = 255,
    hi = 0;
  for (let i = 0; i < 256; i++) {
    if (raw[i] < lo) lo = raw[i];
    if (raw[i] > hi) hi = raw[i];
  }
  for (let i = 0; i < 256; i++) {
    const nn = Math.floor(((raw[i] - lo) * 256) / (hi - lo + 1));
    const t = Math.floor(((nn - 70) * 256) / 130);
    NZC[i] = t < 0 ? 0 : t > 256 ? 256 : t;
  }
  for (let i = 0; i < 64 * 128; i++) NZ2[i] = rr(256);
  for (let i = 0; i < 64; i++) {
    LITX[i] = Math.floor((256 * 256) / (256 + i * i * 2));
    PATH[i] = Math.floor((200 * 64) / (64 + i * i));
  }
  buildWaves();
  // ice: a far shelf with bergs, and near floes, on rings of 128
  HBF.fill(0);
  RKF.fill(255);
  let x = 0;
  // the shelf: a ragged low cliff all the way round
  let hh0 = 3 * 256;
  for (let i = 0; i < 128; i++) {
    hh0 += (rr(5) - 2) * 90;
    hh0 = hh0 < 1 * 256 ? 256 : hh0 > 7 * 256 ? 7 * 256 : hh0;
    HBF[i] = hh0;
    RKF[i] = 10 + (i % 3) * 8;
  }
  x = rr(8);
  while (x < 128) {
    const w = 5 + rr(12);
    const h = (9 + rr(15)) * 256;
    const kind = rr(3); // 0 tabular, 1 pinnacle, 2 notched
    const rk = 30 + rr(190);
    for (let i = 0; i < w; i++) {
      let hh = h;
      if (kind === 1) hh = Math.floor((h * (w - Math.abs(2 * i - w + 1))) / w);
      else if (kind === 2 && i >= (w >> 1) - 1 && i <= (w >> 1) + 1) hh = h >> 1;
      else hh = h - ((i & 1) * 128);
      if (hh > HBF[(x + i) & 127]) {
        HBF[(x + i) & 127] = hh;
        RKF[(x + i) & 127] = rk;
      }
    }
    x += w + 2 + rr(12);
  }
  HBN.fill(0);
  RKN.fill(255);
  x = rr(6);
  while (x < 128) {
    const w = 3 + rr(8);
    const h = (2 + rr(5)) * 256;
    const rk = rr(200);
    for (let i = 0; i < w; i++) {
      const hh = i === 0 || i === w - 1 ? h >> 1 : h - ((rr(3) - 1) * 80);
      HBN[(x + i) & 127] = hh;
      RKN[(x + i) & 127] = rk;
    }
    x += w + 1 + rr(7);
  }
}

function newState() {
  const w = [];
  for (let i = 0; i < NW; i++) w.push({ f: WI[i][0], t: WI[i][0], k: 0, d: 400 });
  return {
    built: false,
    acc: 0,
    age: 0,
    w,
    hk: 15,
    lsc: 143,
    lay: 64,
    sk: 0,
    gw: 0,
    fdm: 0,
    fth: 256,
    mean: 2304,
    icek: 128,
    of1: 0,
    of2: 0,
    ofc: 0,
    far: [0, 0, 0],
    near: [0, 0, 0],
    rim: [0, 0, 0],
    cd: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
    cl: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
    sea: [0, 0, 0],
    glit: [0, 0, 0],
    gcol: [0, 0, 0],
    tc: [256, 256, 256],
    gs: 256,
    ysq: 0,
    xsq: 0,
    palHk: -1,
  };
}

function pickEnv() {
  const r = rr(100);
  if (r < 50) return 10 + rr(50);
  if (r < 85) return 90 + rr(90);
  return 190 + rr(66);
}

function wander() {
  const st = S;
  for (let i = 0; i < NW; i++) {
    const w = st.w[i];
    w.k++;
    if (w.k >= w.d) {
      w.f = w.t;
      w.t = i >= 8 && i <= 10 ? pickEnv() : WI[i][1] + rr(WI[i][2] - WI[i][1]);
      w.k = 0;
      w.d = WI[i][3] + rr(WI[i][4] - WI[i][3]);
    }
  }
}

function wv(i) {
  const w = S.w[i];
  const e = EASE[Math.floor((w.k * 256) / w.d)];
  return w.f + (((w.t - w.f) * e) >> 14);
}

function setKnobs(st, kv) {
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const q1 = Math.floor((k1 + 1) * 128);
  st.lsc = 30 + ((q1 * 226) >> 8);
  st.lay = (q1 * q1) >> 8;
  st.mean = k2 <= 2 ? Math.floor(k2 * 1920) - 1536 : 2304 + Math.floor((k2 - 2) * 3968);
  st.icek = Math.floor((k3 + 1) * 128);
  st.hk = Math.floor(k4 * 256) & 255;
}

export function setup(params) {
  params.st = newState();
  S = params.st;
  const seed = rnd32();
  rs = seed | 1;
  build();
  setKnobs(S, [0, 2, 0, 0.06]);
  buildPalette(S.hk);
  S.palHk = S.hk;
  S.built = true;
  iceStep();
  pickOffsets();
  for (let i = 0; i < 90; i++) step();
}

function step() {
  const st = S;
  st.age++;
  wander();
  // the Sun
  const sunRow = HSQ - (st.mean + wv(0)); // scene row Q8 of its centre
  st.ysq = sunRow;
  st.xsq = wv(1);
  const elev = (HSQ - sunRow) >> 4; // Q4 rows above the horizon
  let wsun = elev + 32; // 0 at -2 rows, 256 at 14 rows
  wsun = wsun < 0 ? 0 : wsun > 256 ? 256 : wsun;
  st.tc[0] = 256;
  st.tc[1] = 150 + ((wsun * 106) >> 8);
  st.tc[2] = 70 + ((wsun * 170) >> 8);
  st.sk = ((elev - 144) * 12) >> 8; // the sky's warm band follows the Sun up and down
  const g2 = elev < 0 ? 0 : elev > 640 ? 640 : elev;
  st.gw = (g2 * 12) >> 9; // a higher Sun lays a wider road
  st.gs = elev + 80;
  st.gs = st.gs < 0 ? 0 : st.gs > 256 ? 256 : st.gs;
  st.gcol[0] = (256 * st.tc[0]) >> 8;
  st.gcol[1] = (150 * st.tc[1]) >> 8;
  st.gcol[2] = (60 * st.tc[2]) >> 8;
  // the lenses
  const eye = (SIN[(st.age * 5) & 1023] * 90) >> 14; // the boat's heave, Q8 rows
  const dk = 22 + ((st.lsc * 30) >> 8);
  const disp = [256 - dk, 256, 256 + dk];
  for (let y = 0; y < H; y++) DD[y] = 0;
  for (let j = 0; j < 3; j++) {
    const a = wv(2 + j);
    const w = wv(5 + j);
    const env = wv(8 + j);
    const amp = (((AMAX[j] * st.lsc) >> 8) * env) >> 8;
    const inv = Math.floor(4194304 / w);
    for (let y = 0; y < H; y++) {
      const ud = y * 256 + 128 - a;
      const au = ud < 0 ? -ud : ud;
      let idx = (au * inv) >> 16;
      if (idx > 255) idx = 255;
      const d = (amp * GU[idx]) >> 14;
      DD[y] += ud < 0 ? d : -d;
    }
  }
  // the stack: erect and inverted copies one above another, which the Layers knob brings in
  {
    const c4 = wv(12);
    const per = wv(13);
    const amp4 = (((12 * 256 * st.lay) >> 8) * wv(14)) >> 8;
    const kp = Math.floor(67108864 / per);
    const iw = Math.floor(4194304 / 11264);
    for (let y = 0; y < H; y++) {
      const ud = y * 256 + 128 - c4;
      const au = ud < 0 ? -ud : ud;
      let wi = (au * iw) >> 14;
      if (wi > 256) wi = 256;
      const d = (amp4 * SIN[((ud * kp) >> 16) & 1023]) >> 14;
      DD[y] += (d * (16384 - EASE[wi])) >> 14;
    }
    // and one lens as wide as the sky, which pulls the warm band out over the whole picture
    const ampG = (((33 * 256 * st.lay) >> 8) * (128 + (wv(14) >> 1))) >> 8;
    const invG = Math.floor(4194304 / 9216);
    for (let y = 0; y < H; y++) {
      const ud = y * 256 + 128 - c4;
      const au = ud < 0 ? -ud : ud;
      let idx = (au * invG) >> 16;
      if (idx > 255) idx = 255;
      const d = (ampG * GU[idx]) >> 14;
      DD[y] += ud < 0 ? d : -d;
    }
  }
  const shamp = 1 + ((st.lsc * 3) >> 8);
  for (let y = 0; y < H; y++) {
    const base = y * 256 + 128 + eye;
    for (let c = 0; c < 3; c++) {
      let s = base + ((DD[y] * disp[c]) >> 8);
      s = s < 0 ? 0 : s > H * 256 - 1 ? H * 256 - 1 : s;
      SR[c][y] = s;
    }
    const near = y > HS ? y - HS : HS - y;
    const env = near > 40 ? 0 : 40 - near;
    const sh = SIN[(y * 97 + st.age * 71) & 1023] + SIN[(y * 61 + 1024 - ((st.age * 53) & 1023)) & 1023];
    SHX[y] = (sh * ((shamp * env) >> 3)) >> 18;
  }
  iceStep();
  const dr = wv(11);
  st.of1 = (st.of1 + ((dr * 3) >> 7)) & 0x7fff;
  st.of2 = (st.of2 + ((dr * 8) >> 7)) & 0x7fff;
  st.ofc = (st.ofc + dr) & 0x3ffffff;
}

function iceStep() {
  const st = S;
  st.fdm = st.icek > 90 ? ((st.icek - 90) * 90) >> 8 : 0; // how far down the sea the floes reach
  st.fth = st.icek > 40 ? 256 - (((st.icek - 40) * 225) >> 8) : 256; // and how much of it they take
  for (let i = 0; i < 128; i++) {
    let v = st.icek - RKF[i];
    v = v < 0 ? 0 : v > 63 ? 63 : v;
    HFE[i] = (HBF[i] * v) >> 6;
    v = st.icek - RKN[i];
    v = v < 0 ? 0 : v > 63 ? 63 : v;
    HNE[i] = (HBN[i] * v) >> 6;
  }
}

// where the rings stand at the opening: a gap in the far ice under the Sun
function pickOffsets() {
  let best = 1 << 30,
    bo = 0;
  for (let o = 0; o < 128; o++) {
    let sum = 0;
    for (let x = 20; x <= 44; x++) sum += HFE[(x + o) & 127];
    if (sum < best) {
      best = sum;
      bo = o;
    }
  }
  S.of1 = bo << 8;
  best = 1 << 30;
  bo = 0;
  for (let o = 0; o < 128; o++) {
    let sum = 0;
    for (let x = 24; x <= 40; x++) sum += HNE[(x + o) & 127];
    if (sum < best) {
      best = sum;
      bo = o;
    }
  }
  S.of2 = bo << 8;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  S = params.st;
  const st = S;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(st, kv);
  if (st.palHk !== st.hk) {
    buildPalette(st.hk);
    st.palHk = st.hk;
  }
  const us = Math.round(dt * 1e6);
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step();
    st.acc -= STEP_US;
  }
}

const CT = [HS - 19, HS - 33, HS - 50, HS - 63]; // top row of each cloud streak, eleven rows each
const CAL = [210, 190, 170, 130]; // how thick each streak is
const CSP = [24, 17, 11, 7]; // how fast each drifts, by the common drift
const CPH = [31, 77, 140, 203];
const WAVP = new Int32Array(H); // sea ripples: where each row's pattern starts
function buildWaves() {
  for (let i = 0; i < H; i++) WAVP[i] = rr(256);
}

// what the three colours of a row share: the green's row decides where the clouds, the ripples, the glitter and the floes are,
// so only the Sun, the ice and the sky's own colours are told apart by colour
const LX = new Int32Array(W); // how much the Sun lights each LED, by distance across
const CA = new Int32Array(W); // the cloud streak's alpha
const HFV = new Int32Array(W); // the far ice and the near ice standing at each LED
const HNV = new Int32Array(W);
const RPT = new Int32Array(W); // sea ripples
const GLV = new Int32Array(W); // the glitter road
const FA = new Int32Array(W); // floes
let pSea = false,
  pBi = -1,
  pIce = false,
  pRip = false,
  pGlo = 0,
  pGhi = 0,
  pFlo = false;

function rowPrep(y) {
  const st = S;
  const sea = SR[1][y] >= HSQ;
  let si = SR[1][y] >> 8;
  if (sea) {
    if (si < HS) si = HS;
  } else if (si >= HS) si = HS - 1;
  pSea = sea;
  const sh = SHX[y];
  const xsi = st.xsq >> 4;
  pBi = -1;
  pIce = false;
  pRip = false;
  pGlo = 0;
  pGhi = 0;
  pFlo = false;
  if (!sea) {
    for (let b = 0; b < 4; b++) if (si >= CT[b] && si < CT[b] + 11) pBi = b;
    if (pBi >= 0) {
      const rowBand = (CLB[si - CT[pBi]] * CAL[pBi]) >> 8;
      const cof = ((st.ofc * CSP[pBi]) >> 18) + CPH[pBi];
      for (let x = 0; x < W; x++) {
        const xx = x + sh;
        const ad = xx > xsi ? xx - xsi : xsi - xx;
        LX[x] = LITX[ad > 63 ? 63 : ad];
        CA[x] = (NZC[((xx >> 1) + cof) & 255] * rowBand) >> 8;
      }
    }
    const lim = HSQ - 24 * 256;
    if (SR[0][y] > lim || SR[1][y] > lim || SR[2][y] > lim) {
      pIce = true;
      const o1 = st.of1 >> 8;
      const o2 = st.of2 >> 8;
      for (let x = 0; x < W; x++) HFV[x] = HFE[(x + sh + o1) & 127];
      if (SR[0][y] > HSQ - 7 * 256 || SR[1][y] > HSQ - 7 * 256 || SR[2][y] > HSQ - 7 * 256)
        for (let x = 0; x < W; x++) HNV[x] = HNE[(x + sh + o2) & 127];
    }
    return;
  }
  const sdepth = si - HS;
  const seaw = sdepth < 26 ? (26 - sdepth) * 9 : 0;
  const wph = WAVP[si];
  pRip = seaw > 0;
  pFlo = sdepth < st.fdm;
  const pw = 3 + (sdepth >> 2) + st.gw;
  const fth = st.fth;
  const kx = 768 - sdepth * 8;
  const fyi = ((si >> 1) * 37) & 255;
  const fofs = st.of2 >> 8;
  const rowN = ((si + (st.age >> 1)) & 127) << 6;
  const ph = st.age >> 3;
  const ag = st.age >> 4;
  if (st.gs > 0) {
    pGlo = xsi - sh - pw;
    pGhi = xsi - sh + pw + 1;
    if (pGlo < 0) pGlo = 0;
    if (pGhi > W) pGhi = W;
  }
  for (let x = 0; x < W; x++) {
    const xx = x + sh;
    const ad = xx > xsi ? xx - xsi : xsi - xx;
    const lit = LITX[ad > 63 ? 63 : ad];
    LX[x] = lit;
    if (pRip) RPT[x] = ((NZC[(xx * 3 + wph + ph) & 255] * seaw) >> 8) * lit;
    if (x >= pGlo && x < pGhi) {
      if (ad < pw) {
        const nz = NZ2[rowN | (((xx >> 1) + ag) & 63)];
        const pg = (PATH[ad * 2 > 63 ? 63 : ad * 2] * st.gs) >> 8;
        const thr = 170 + ad * 7 - st.gw;
        GLV[x] = (pg << 4) + (nz > thr ? (nz - thr) * st.gs : 0);
      } else GLV[x] = 0;
    }
    if (pFlo) {
      const a = NZC[((((xx + fofs) * kx) >> 8) + fyi) & 255] - fth;
      FA[x] = a <= 0 ? 0 : a > 64 ? 256 : a * 4;
    }
  }
}

const Rbase = new Int32Array(3); // each colour's sky colour, Sun offset and flags for the row in hand
const Rdy = new Int32Array(3);
const Rfs = new Int32Array(3);
const Rfo = new Int32Array(3);
const RVS = [RV0(), RV0(), RV0()];
function RV0() {
  return new Int32Array(W);
}

function rowDraw(display, y) {
  const st = S;
  rowPrep(y);
  const sea = pSea;
  const sh = SHX[y];
  let busy = sea || pBi >= 0;
  for (let c = 0; c < 3; c++) {
    const s = SR[c][y];
    let si = s >> 8;
    if (sea) {
      if (si < HS) si = HS;
    } else if (si >= HS) si = HS - 1;
    let gi = si;
    if (!sea) {
      gi += st.sk;
      gi = gi < 0 ? 0 : gi > HS - 1 ? HS - 1 : gi;
    }
    Rbase[c] = GRAD[c][gi];
    const dy4 = (s - st.ysq) >> 4;
    Rdy[c] = dy4;
    Rfs[c] = !sea && dy4 < 448 && dy4 > -448 ? 1 : 0;
    Rfo[c] = !sea && SR[1][y] > HSQ - 24 * 256 ? 1 : 0;
    if (Rfs[c] || Rfo[c]) busy = true;
  }
  if (!busy) {
    const r = Rbase[0],
      g = Rbase[1],
      b = Rbase[2];
    if (r > 19 || g > 19 || b > 19) for (let x = 0; x < W; x++) display.setPixel(x, y, r, g, b);
    return;
  }
  for (let c = 0; c < 3; c++) RVS[c].fill(Rbase[c]);
  for (let c = 0; c < 3; c++) {
    if (!Rfs[c]) continue;
    const RV = RVS[c];
    const base = Rbase[c];
    const dy4 = Rdy[c];
    const xs4 = st.xsq;
    const tcc = st.tc[c];
    const gcc = st.gcol[c];
    const rem = R2MAX - ((dy4 * dy4) >> 8);
    if (rem > 0) {
      const half = HXT[rem];
      let lo = ((xs4 - half - 8) >> 4) - sh - 1;
      let hi = ((xs4 + half - 8) >> 4) - sh + 2;
      if (lo < 0) lo = 0;
      if (hi > W) hi = W;
      for (let x = lo; x < hi; x++) {
        const dx4 = (x + sh) * 16 + 8 - xs4;
        const r2 = (dx4 * dx4 + dy4 * dy4) >> 8;
        if (r2 < R2MAX) {
          let v = base + ((GLOW[c][r2] * gcc) >> 8);
          const disc = (DISC[c][r2] * tcc) >> 8;
          v += ((disc - v) * COV[r2]) >> 8;
          RV[x] = v;
        }
      }
    }
  }
  const A = RVS[0],
    B = RVS[1],
    C = RVS[2];
  if (pBi >= 0) {
    const d0 = st.cd[pBi][0],
      d1 = st.cd[pBi][1],
      d2 = st.cd[pBi][2];
    const t0 = st.cl[pBi][0] - d0,
      t1 = st.cl[pBi][1] - d1,
      t2 = st.cl[pBi][2] - d2;
    for (let x = 0; x < W; x++) {
      const al = CA[x];
      if (al > 0) {
        const lit = LX[x];
        A[x] += ((d0 + ((t0 * lit) >> 8) - A[x]) * al) >> 8;
        B[x] += ((d1 + ((t1 * lit) >> 8) - B[x]) * al) >> 8;
        C[x] += ((d2 + ((t2 * lit) >> 8) - C[x]) * al) >> 8;
      }
    }
  }
  for (let c = 0; c < 3; c++) {
    if (!Rfo[c]) continue;
    const RV = RVS[c];
    const s = SR[1][y];
    const farc = st.far[c],
      nearc = st.near[c],
      rimc = st.rim[c];
    for (let x = 0; x < W; x++) {
      let v = RV[x];
      const hf = HFV[x];
      if (hf > 0) {
        const d = s - (HSQ - hf);
        if (d > 0) {
          const cv = d > 256 ? 256 : d;
          let col = farc;
          if (d < 400) col += ((400 - d) * rimc) >> 9;
          v += (((col > 255 ? 255 : col) - v) * cv) >> 8;
        }
      }
      RV[x] = v;
    }
    if (s > HSQ - 7 * 256)
      for (let x = 0; x < W; x++) {
        const hn = HNV[x];
        if (hn > 0) {
          const d = s - (HSQ - hn);
          if (d > 0) {
            const cv = d > 256 ? 256 : d;
            let col = nearc;
            if (d < 340) col += ((340 - d) * rimc) >> 10;
            RV[x] += (((col > 255 ? 255 : col) - RV[x]) * cv) >> 8;
          }
        }
      }
  }
  if (sea) {
    const s0 = st.sea[0],
      s1 = st.sea[1],
      s2 = st.sea[2];
    const g0 = st.glit[0],
      g1 = st.glit[1],
      g2 = st.glit[2];
    if (pRip)
      for (let x = 0; x < W; x++) {
        const t = RPT[x];
        A[x] += (t * s0) >> 17;
        B[x] += (t * s1) >> 17;
        C[x] += (t * s2) >> 17;
      }
    for (let x = pGlo; x < pGhi; x++) {
      const g = GLV[x];
      A[x] += (g * g0) >> 14;
      B[x] += (g * g1) >> 14;
      C[x] += (g * g2) >> 14;
    }
    if (pFlo) {
      const f0 = st.far[0],
        f1 = st.far[1],
        f2 = st.far[2];
      const m0 = st.rim[0],
        m1 = st.rim[1],
        m2 = st.rim[2];
      for (let x = 0; x < W; x++) {
        const a = FA[x];
        if (a > 0) {
          const lit = LX[x];
          A[x] += ((f0 + ((m0 * lit) >> 9) - A[x]) * a) >> 8;
          B[x] += ((f1 + ((m1 * lit) >> 9) - B[x]) * a) >> 8;
          C[x] += ((f2 + ((m2 * lit) >> 9) - C[x]) * a) >> 8;
        }
      }
    }
  }
  for (let x = 0; x < W; x++) {
    const r = A[x] < 0 ? 0 : A[x] > 255 ? 255 : A[x];
    const g = B[x] < 0 ? 0 : B[x] > 255 ? 255 : B[x];
    const b = C[x] < 0 ? 0 : C[x] > 255 ? 255 : C[x];
    if (r > 19 || g > 19 || b > 19) display.setPixel(x, y, r, g, b);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  S = params.st;
  for (let y = 0; y < H; y++) rowDraw(display, y);
}
