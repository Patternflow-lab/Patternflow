// ===== Patternflow pattern =====
// Title:   Stepped Leader
// Family:  discharge
// Idea:    A high-speed camera replays one lightning strike over a dark lake at a ten-thousandth of real speed: a faint leader creeps down out of the charged cloud in jerky bright steps, forking and probing, thin blue streamers rise from the masts on the far shore to meet it, and when the two touch the whole channel turns white in a return stroke that runs up from the ground, kicks twice more as dart leaders run down it, and burns down through pink to red while the cloud, the rain and the wet ground answer in light.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Stepped leaders, upward streamers and return strokes as the Boys camera first showed them (Schonland and Collens, 1930s, years from memory), grown here by a random walk that steers to a mast; original, pattern round 379
// Round:   381
// ===============================
// @matrix 64x128
// @knobs Fork=-1..1, Jag=0..4, Wind=-1..1, Tint=0..1
//
// Knob 1: Fork. How readily the leader splits. At -1 it is one bare channel with the odd twig; at 0, the opening, about one step in four throws a branch; at 1 the whole cloud base is probing downward with a bush of channels.
// Knob 2: Jag. How ragged the leader's steps are. At 0 it falls in long, nearly straight steps that go to the mast; at 2, the opening, the steps are about five LEDs and wander; at 4 they are short and frayed and the channel wanders far from a line.
// Knob 3: Wind. The slant of the storm. At -1 the rain and the cloud lean left and the leader is pushed that way; at 0 the rain falls straight; at 1 everything leans right.
// Knob 4: Tint. The colour of the discharge and the air it lights. At 0.06, the opening, violet-white over a blue-violet storm; turning it walks the whole storm once round the colour wheel.

const W = 64;
const H = 128;
const HZ = 96; // the horizon row; the lake is below it
const NS = 224; // segments of one strike
const NT = 40; // growing tips
const NM = 3; // masts
const MXQ = [176, 536, 848]; // mast x, Q4 LEDs
const MHQ = [200, 120, 248]; // mast height above the horizon, Q4
const LGW = 16; // light grid, cells of 4 by 4 LEDs
const LGH = 32;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// ---- tables ----
const ATN = new Int16Array(257); // heading (1024 a turn) of a slope between -2 and 2, in 1/64
const BRT = new Uint8Array(64); // a bolt's trunk by squared distance, 1/8 LED squared steps
const BRB = new Uint8Array(64); // a branch
const GKT = new Uint8Array(64); // glow kernel on the light grid by squared cell distance, 1/4 steps
const LDP = new Uint8Array(64); // a leader step's light by age, 32 ms steps
const STP = new Uint8Array(32); // a streamer's
const RSP = new Uint8Array(160); // the return stroke by age
const PLP = new Uint8Array(24); // a dart leader's kick by age
const RAMPH = new Uint8Array(768); // hot: white through pink to red
const RAMPB = new Uint8Array(768); // cold: the leader and the streamers
const RAMPA = new Uint8Array(768); // the air the strike lights
const RAMPC = new Uint8Array(768); // the same air a shade toward blue, that the sky leans to
const CLA = new Uint8Array(1024 * 56); // cloud, lower and ragged
const CLB = new Uint8Array(768 * 56); // cloud, high and broad
const RT = new Uint8Array(W * 128); // rain
const LRP = new Uint8Array(64 * 32); // water glints: short dashes across, one row high
const BB = new Uint16Array(W * H); // the bolt of this frame: light in the low byte, 256 when hot
const LG = new Uint16Array(LGW * LGH); // light the strike puts into the air, per coarse cell
const LG2 = new Uint16Array(LGW * LGH);
const LSX = new Int16Array(13); // light sources the lake mirrors: x in Q4 and strength
const LSA = new Int16Array(13);
const SKT = new Uint8Array(64); // a reflected streak across, 1 LED steps
const CBM = new Uint8Array(64); // a storm cell's downpour across, 2 LED steps
const RG = new Int16Array(64); // rain gain per column, from the cells
const NC = 7;
const CKX = [2165, 1266, 3532, 1637, 1001, 1561, 945, 2486, 754, 1814, 2918, 1137, 3948, 809]; // cell drift, 2^26 / period in ms
const CKY = [754, 1814, 2918, 1099, 1523, 2381, 1389];
const CKA = [1471, 2377, 1777, 1013, 2113, 1693, 2531];

// ---- the strike: segments and tips ----
const SX0 = new Int16Array(NS);
const SY0 = new Int16Array(NS);
const SX1 = new Int16Array(NS);
const SY1 = new Int16Array(NS);
const SPR = new Int16Array(NS); // parent segment, -1 for a root
const SKD = new Uint8Array(NS); // 0 trunk, 1 branch, 2 streamer
const SBT = new Int32Array(NS); // born, ms
const SDL = new Int32Array(NS); // return stroke delay, ms
const SPT = new Uint8Array(NS); // on the path the stroke takes
const TX = new Int16Array(NT);
const TY = new Int16Array(NT);
const TH = new Int16Array(NT); // heading, 0 straight down, 512 straight up
const TT = new Int32Array(NT); // next step, ms
const TL = new Int16Array(NT); // steps left
const TP = new Int16Array(NT); // the segment it grew last
const TK = new Uint8Array(NT); // 0 trunk, 1 branch, 2 streamer
const TM = new Uint8Array(NT); // a streamer's mast
const TD = new Uint8Array(NT); // depth of forking
const TA = new Uint8Array(NT); // alive

let CR = 0, CG = 0, CB = 0;
function hsvTo(h, s, v) {
  h = ((h % 1536) + 1536) % 1536;
  const sec = (h >> 8) % 6;
  const f = h & 255;
  const p = (v * (255 - s)) >> 8;
  const q = (v * (255 - ((s * f) >> 8))) >> 8;
  const t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec === 0) { CR = v; CG = t; CB = p; }
  else if (sec === 1) { CR = q; CG = v; CB = p; }
  else if (sec === 2) { CR = p; CG = v; CB = t; }
  else if (sec === 3) { CR = p; CG = q; CB = v; }
  else if (sec === 4) { CR = t; CG = p; CB = v; }
  else { CR = v; CG = p; CB = q; }
}
const dh = (deg) => Math.floor((deg * 1092) / 256); // degrees to Q8 sixths

// piecewise linear through keys [x, a, b, c], x falling
function lerpKeys(keys, x) {
  if (x >= keys[0][0]) return [keys[0][1], keys[0][2], keys[0][3]];
  for (let i = 1; i < keys.length; i++) {
    if (x >= keys[i][0]) {
      const k0 = keys[i - 1], k1 = keys[i];
      const f = Math.floor(((k0[0] - x) * 256) / (k0[0] - k1[0]));
      return [
        k0[1] + (((k1[1] - k0[1]) * f) >> 8),
        k0[2] + (((k1[2] - k0[2]) * f) >> 8),
        k0[3] + (((k1[3] - k0[3]) * f) >> 8),
      ];
    }
  }
  const k = keys[keys.length - 1];
  return [k[1], k[2], k[3]];
}

// hue is in degrees; the tint knob adds to it
const HOTK = [
  [255, 255, 40, 255],
  [215, 262, 70, 255],
  [160, 306, 120, 250],
  [110, 338, 180, 225],
  [70, 352, 215, 170],
  [30, 360, 235, 85],
  [0, 362, 240, 0],
];
const COLDK = [
  [255, 236, 60, 255],
  [150, 238, 130, 210],
  [70, 240, 175, 130],
  [0, 242, 190, 0],
];
const AIRK = [
  [255, 262, 40, 255],
  [150, 258, 90, 170],
  [60, 252, 150, 85],
  [0, 248, 180, 0],
];
function setPalette(st) {
  const sh = Math.floor(st.hue * 6) >> 0; // the shift in 1/6 of Q8 units: hue 0..256 to 0..1536
  for (let i = 0; i < 256; i++) {
    let k = lerpKeys(HOTK, i);
    hsvTo(dh(k[0]) + sh * 1, k[1], k[2]);
    RAMPH[i * 3] = CR; RAMPH[i * 3 + 1] = CG; RAMPH[i * 3 + 2] = CB;
    k = lerpKeys(COLDK, i);
    hsvTo(dh(k[0]) + sh, k[1], k[2]);
    RAMPB[i * 3] = CR; RAMPB[i * 3 + 1] = CG; RAMPB[i * 3 + 2] = CB;
    k = lerpKeys(AIRK, i);
    hsvTo(dh(k[0]) + sh, k[1], k[2]);
    RAMPA[i * 3] = CR; RAMPA[i * 3 + 1] = CG; RAMPA[i * 3 + 2] = CB;
    hsvTo(dh(k[0] - 30) + sh, k[1], k[2]);
    RAMPC[i * 3] = CR; RAMPC[i * 3 + 1] = CG; RAMPC[i * 3 + 2] = CB;
  }
  st.pal = st.hue;
}

// ---- value noise for the clouds, in integers ----
function lat(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h >>> 24) & 255;
}
function vnoise(px, py, k, cw, s) {
  // cell size 1 << k, the tile wrapping every cw cells across
  const gx = px >> k, gy = py >> k;
  const m = (1 << k) - 1;
  const fx = ((px & m) << 8) >> k, fy = ((py & m) << 8) >> k;
  const sx = (fx * fx * (768 - 2 * fx)) >> 16;
  const sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const x1 = (gx + 1) % cw;
  const a = lat(gx, gy, s), b = lat(x1, gy, s), c = lat(gx, gy + 1, s), d = lat(x1, gy + 1, s);
  const top = a * (256 - sx) + b * sx;
  const bot = c * (256 - sx) + d * sx;
  return (top * (256 - sy) + bot * sy) >> 16;
}
function fbm(px, py, tw, s) {
  let v = 0;
  v += vnoise(px, py, 6, tw >> 6, s) * 8;
  v += vnoise(px, py, 5, tw >> 5, s + 1) * 4;
  v += vnoise(px, py, 4, tw >> 4, s + 2) * 2;
  v += vnoise(px, py, 3, tw >> 3, s + 3);
  return (v * 17) >> 8; // 0..255
}

function build(seed) {
  rs = (seed | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i <= 256; i++) ATN[i] = Math.floor((Math.atan((i - 128) / 64) * 1024) / (2 * Math.PI) + (i >= 128 ? 0.5 : -0.5));
  for (let i = 0; i < 64; i++) {
    const d2 = (i + 0.5) / 8; // squared LEDs
    let f = 1 - d2 / 4.0;
    BRT[i] = f > 0 ? Math.floor(255 * f * f + 0.5) : 0;
    f = 1 - d2 / 2.4;
    BRB[i] = f > 0 ? Math.floor(255 * f * f + 0.5) : 0;
  }
  for (let i = 0; i < 64; i++) {
    const d2 = (i + 0.5) / 4; // squared cells
    const f = 1 - d2 / 9;
    GKT[i] = f > 0 ? Math.floor(255 * f * f + 0.5) : 0;
  }
  for (let i = 0; i < 64; i++) {
    const f = 1 - i / 14;
    SKT[i] = f > 0 ? Math.floor(255 * f * f + 0.5) : 0;
    CBM[i] = Math.floor(255 * Math.exp(-((i * i) / 32)) + 0.5);
  }
  for (let i = 0; i < 64; i++) LDP[i] = Math.floor(84 + 171 * Math.exp(-(i * 32) / 90) + 0.5);
  for (let i = 0; i < 32; i++) STP[i] = Math.floor(150 * Math.exp(-(i * 32) / 110) + 0.5);
  for (let i = 0; i < 160; i++) {
    const a = i * 32;
    const v = a < 100 ? 255 - a / 6 : 255 * (0.55 * Math.exp(-(a - 100) / 190) + 0.45 * Math.exp(-(a - 100) / 900));
    RSP[i] = Math.max(0, Math.min(255, Math.floor(v + 0.5)));
  }
  for (let i = 0; i < 24; i++) PLP[i] = Math.floor(255 * Math.exp(-(i * 32) / 80) + 0.5);
  // clouds
  for (let y = 0; y < 56; y++) {
    const ta = 10 + ((y * 21) >> 3);
    for (let x = 0; x < 1024; x++) {
      const v = fbm(x, y * 2, 1024, 11);
      let d = ((v - ta) * 12) >> 3;
      CLA[y * 1024 + x] = d < 0 ? 0 : d > 255 ? 255 : d;
    }
    const tb = 40 + ((y * 17) >> 3);
    for (let x = 0; x < 768; x++) {
      const v = fbm(x, y * 3, 768, 29);
      let d = ((v - tb) * 10) >> 3;
      CLB[y * 768 + x] = d < 0 ? 0 : d > 255 ? 255 : d;
    }
  }
  // rain: thin streaks, one LED wide
  RT.fill(0);
  for (let n = 0; n < 190; n++) {
    const x = rnd() & 63;
    const y0 = rnd() & 127;
    const len = 6 + (rnd() % 8);
    const v = 110 + (rnd() % 146);
    for (let j = 0; j < len; j++) {
      const k = ((y0 + j) & 127) * W + x;
      const f = j < 2 ? (j + 1) * 90 : len - j < 3 ? (len - j) * 100 : 256;
      const w = (v * (f > 256 ? 256 : f)) >> 8;
      if (w > RT[k]) RT[k] = w;
    }
  }
  // glints on the lake
  LRP.fill(0);
  for (let n = 0; n < 120; n++) {
    const x0 = rnd() & 63;
    const row = rnd() & 31;
    const len = 3 + (rnd() % 7);
    const a = 110 + (rnd() % 146);
    for (let j = 0; j < len; j++) {
      const k = row * 64 + ((x0 + j) & 63);
      const w = (a * (j === 0 || j === len - 1 ? 150 : 256)) >> 8;
      if (w > LRP[k]) LRP[k] = w;
    }
  }
}

function clampi(v, a, b) { return v < a ? a : v > b ? b : v; }

function newState() {
  return {
    built: 0, pre: 0, pal: -1, hue: 15, fork: 128, jag: 128, wind: 0,
    tr: 0, tms: 0, fc: 0,
    ox1: 0, ox2: 0, rya: 0, ryb: 0, // cloud and rain offsets, Q8
    phase: 0, next: 0, ns: 0, nt: 0,
    pocket: 0, tgm: 0, tgx: 0, tgy: 0, y0: 0, tc: 0, rk: [0, 0, 0], ra: [0, 0, 0], nr: 0,
    inten: 128, lead: 0, stream: [0, 0, 0],
    icT0: [-9999, -9999, -9999], icX: [0, 0, 0], icY: [0, 0, 0], icA: [0, 0, 0], icD: [200, 200, 200], icNext: 900,
  };
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  const st = params.st;
  st.ox1 = rnd() & 0xffffff;
  st.ox2 = rnd() & 0xffffff;
  st.built = 1;
}

// ---- the strike ----
function addSeg(st, x0, y0, x1, y1, par, kind, now) {
  if (st.ns >= NS) return -1;
  const i = st.ns++;
  SX0[i] = x0; SY0[i] = y0; SX1[i] = x1; SY1[i] = y1;
  SPR[i] = par; SKD[i] = kind; SBT[i] = now; SDL[i] = 0; SPT[i] = 0;
  return i;
}
function addTip(st, x, y, th, at, life, par, kind, mast, depth) {
  for (let i = 0; i < NT; i++) {
    if (!TA[i]) {
      TX[i] = x; TY[i] = y; TH[i] = th; TT[i] = at; TL[i] = life; TP[i] = par; TK[i] = kind; TM[i] = mast; TD[i] = depth; TA[i] = 1;
      st.nt++;
      return i;
    }
  }
  return -1;
}
function pocketXY(st, p, t) {
  const bx = [200, 520, 840][p];
  const bpy = [440, 520, 400][p];
  const x = bx + ((SIN[(Math.imul(t, 61 + p * 17) >>> 16) & 1023] * 60) >> 14);
  const y = bpy + ((SIN[(Math.imul(t, 83 + p * 29) >>> 16) & 1023] * 40) >> 14);
  return [x, y];
}

function startLeader(st, now) {
  st.ns = 0;
  st.nt = 0;
  TA.fill(0);
  st.phase = 1;
  st.lead = now;
  st.pocket = rnd() % 3;
  const m = rnd() % NM;
  st.tgm = m;
  st.tgx = MXQ[m];
  st.tgy = HZ * 16 - MHQ[m];
  const p = pocketXY(st, st.pocket, now);
  st.y0 = p[1];
  const i = addTip(st, p[0], p[1], 0, now + 120, 60, -1, 0, 0, 0);
  void i;
}

function lenQ(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  return ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
}

function stepLeaderTip(st, i, now) {
  const jagK = st.jag >> 2; // 0..64
  const L0 = 120 - ((80 * jagK) >> 6);
  const J = 10 + ((90 * jagK) >> 6);
  let th = TH[i];
  const x = TX[i], y = TY[i];
  if (TK[i] === 0) {
    const dxT = st.tgx - x, dyT = st.tgy - y;
    if (dyT > 24) {
      let r = ((dxT << 6) / dyT) | 0;
      r = clampi(r, -128, 128);
      const phi = ATN[r + 128];
      let f = ((y - st.y0) << 8) / (st.tgy - st.y0 + 1);
      f = clampi(f | 0, 0, 256);
      const wA = 44 + ((f * 150) >> 8);
      th += ((phi - th) * wA) >> 8;
    }
  } else {
    th += (0 - th) >> 4;
  }
  th += (rnd() % (2 * J + 1)) - J;
  th += (st.wind * 20) >> 7;
  th = clampi(th, -230, 230);
  const ls = (L0 * (192 + (rnd() & 127))) >> 8;
  const nx = x + ((SIN[(th + 1024) & 1023] * ls) >> 14);
  const ny = y + ((SIN[(th + 1280) & 1023] * ls) >> 14);
  const s = addSeg(st, x, y, nx, ny, TP[i], TK[i], now);
  if (s < 0) { TA[i] = 0; st.nt--; return; }
  TX[i] = nx; TY[i] = ny; TH[i] = th; TP[i] = s;
  TL[i]--;
  TT[i] = now + 260 + L0 * 4 + (rnd() % 160);
  // a branch
  if (TD[i] < 3 && st.ns < NS - 30) {
    const pb = 6 + ((st.fork * 130) >> 8) + (st.inten >> 5) - (TD[i] * 28);
    if (pb > 0 && (rnd() & 255) < pb) {
      const sg = (rnd() & 1) ? 1 : -1;
      const bh = clampi(th + sg * (70 + (rnd() % 110)), -330, 330);
      addTip(st, nx, ny, bh, now + 150 + (rnd() % 160), 3 + (rnd() % 7), s, 1, 0, TD[i] + 1);
    }
  }
  // the trunk is left standing when it lands, for the ground check below
  if (TL[i] <= 0 || (ny >= HZ * 16 - 4 && TK[i] !== 0)) {
    TA[i] = 0;
    st.nt--;
  }
}

function stepStreamerTip(st, i, now) {
  let th = TH[i];
  th += (512 - th) >> 3;
  th += (rnd() % 81) - 40;
  th = clampi(th, 512 - 230, 512 + 230);
  const ls = 22 + (rnd() % 14);
  const x = TX[i], y = TY[i];
  const nx = x + ((SIN[(th + 1024) & 1023] * ls) >> 14);
  const ny = y + ((SIN[(th + 1280) & 1023] * ls) >> 14);
  const s = addSeg(st, x, y, nx, ny, TP[i], 2, now);
  if (s < 0) { TA[i] = 0; st.nt--; return; }
  TX[i] = nx; TY[i] = ny; TH[i] = th; TP[i] = s;
  TL[i]--;
  TT[i] = now + 70 + (rnd() % 60);
  if (TD[i] < 2 && (rnd() & 255) < 28 && st.ns < NS - 12) {
    const sg = (rnd() & 1) ? 1 : -1;
    addTip(st, nx, ny, clampi(th + sg * (90 + (rnd() % 80)), 512 - 330, 512 + 330), now + 80, 2 + (rnd() % 3), s, 2, TM[i], TD[i] + 1);
  }
  if (TL[i] <= 0) { TA[i] = 0; st.nt--; }
}

function connect(st, li, sj, now) {
  // ground to mast tip to streamer to bridge to leader to cloud
  const order = [];
  let m = 0;
  let acc = 0;
  if (sj >= 0) {
    m = TM[sj];
    const chain = [];
    for (let s = TP[sj]; s >= 0; s = SPR[s]) chain.push(s);
    acc = MHQ[m] >> 3;
    // the stroke runs up through the streamer, so it stops being one
    for (let k = chain.length - 1; k >= 0; k--) { SKD[chain[k]] = 0; order.push(chain[k]); }
    const br = addSeg(st, TX[li], TY[li], TX[sj], TY[sj], TP[li], 0, now);
    if (br >= 0) order.push(br);
  } else {
    // straight to the ground
    acc = 0;
  }
  for (let s = TP[li]; s >= 0; s = SPR[s]) order.push(s);
  for (let k = 0; k < st.ns; k++) SPT[k] = 0;
  for (let k = 0; k < order.length; k++) {
    const s = order[k];
    acc += lenQ(SX1[s] - SX0[s], SY1[s] - SY0[s]) >> 3;
    SDL[s] = acc;
    SPT[s] = 1;
  }
  for (let s = 0; s < st.ns; s++) {
    if (SPT[s] || SKD[s] === 2) continue;
    const p = SPR[s];
    SDL[s] = (p >= 0 ? SDL[p] : 0) + (lenQ(SX1[s] - SX0[s], SY1[s] - SY0[s]) >> 3);
  }
  st.phase = 2;
  st.tc = now;
  const n = 2 + (rnd() & 1);
  st.nr = n;
  st.rk[0] = 210 + (rnd() % 90); st.ra[0] = 235;
  st.rk[1] = 470 + (rnd() % 140); st.ra[1] = 200;
  st.rk[2] = 800 + (rnd() % 200); st.ra[2] = 165;
  for (let i = 0; i < NT; i++) if (TA[i]) { TA[i] = 0; }
  st.nt = 0;
}

function world(st, ms) {
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  // the storm swells and ebbs
  st.inten = 128 + ((SIN[(Math.imul(t, 447) >>> 16) & 1023] * 70) >> 14) + ((SIN[(Math.imul(t, 289) >>> 16) & 1023] * 45) >> 14);
  if (t >= st.icNext) {
    const e = st.icT0[0] + st.icD[0] <= t ? 0 : st.icT0[1] + st.icD[1] <= t ? 1 : st.icT0[2] + st.icD[2] <= t ? 2 : -1;
    if (e >= 0) {
      st.icT0[e] = t;
      st.icX[e] = rnd() & 1023;
      st.icY[e] = 100 + (rnd() % 460);
      st.icA[e] = 150 + (rnd() % 170);
      st.icD[e] = 400 + (rnd() % 1000);
    }
    st.icNext = t + 200 + ((255 - st.inten) * 2) + (rnd() % 600);
  }
  if (st.phase === 0) {
    if (t >= st.next) startLeader(st, t);
  } else if (st.phase === 1) {
    for (let i = 0; i < NT; i++) {
      if (!TA[i] || TT[i] > t) continue;
      if (TK[i] === 2) stepStreamerTip(st, i, t);
      else stepLeaderTip(st, i, t);
    }
    // streamers rise from a mast when a leader tip comes near it
    for (let m = 0; m < NM; m++) {
      let has = 0;
      for (let i = 0; i < NT; i++) if (TA[i] && TK[i] === 2 && TM[i] === m) has = 1;
      if (has || ((t - st.stream[m]) | 0) < 0 || st.ns > NS - 64) continue;
      const mx = MXQ[m], my = HZ * 16 - MHQ[m];
      for (let i = 0; i < NT; i++) {
        if (!TA[i] || TK[i] === 2) continue;
        const dx = TX[i] - mx, dy = TY[i] - my;
        if (dy > -720 && dy < 0 || (dy >= 0)) {
          if (dx * dx + dy * dy < 720 * 720) {
            addTip(st, mx, my, 512, t + 40, 12, -1, 2, m, 0);
            st.stream[m] = (t + 1500) >>> 0; // the next one waits for this one to burn out
            break;
          }
        }
      }
    }
    // a leader tip meets a streamer tip, or reaches the ground
    let li = -1, sj = -1;
    for (let i = 0; i < NT && li < 0; i++) {
      if (!TA[i] || TK[i] === 2) continue;
      for (let j = 0; j < NT; j++) {
        if (!TA[j] || TK[j] !== 2) continue;
        const dx = TX[i] - TX[j], dy = TY[i] - TY[j];
        if (dx * dx + dy * dy < 112 * 112) { li = i; sj = j; break; }
      }
    }
    if (li < 0) {
      for (let i = 0; i < NT; i++) {
        if (TA[i] && TK[i] === 0 && TY[i] >= HZ * 16 - 8) { li = i; break; }
      }
    }
    if (li >= 0) connect(st, li, sj, t);
    // the leader gave out before it found anything
    let alive = 0;
    for (let i = 0; i < NT; i++) if (TA[i] && TK[i] !== 2) alive = 1;
    if (!alive && st.phase === 1) {
      st.phase = 3;
      st.tc = t;
    }
  } else if (st.phase === 2 || st.phase === 3) {
    if (((t - st.tc) >>> 0) > 4400) {
      st.phase = 0;
      st.ns = 0;
      st.nt = 0;
      TA.fill(0);
      st.stream[0] = st.stream[1] = st.stream[2] = (t - 5000) >>> 0;
      st.next = t + 2400 + (((255 - st.inten) * 14) | 0) + (rnd() % 2600);
    }
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.fork = Math.floor((k1 + 1) * 128);
  st.jag = Math.floor(k2 * 64);
  st.wind = Math.floor(k3 * 128);
  st.hue = Math.floor(k4 * 256);
  if (st.pal !== st.hue) setPalette(st);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  if (!st.pre) {
    st.pre = 1;
    startLeader(st, st.tms);
    for (let i = 0; i < 40; i++) world(st, 33);
  }
  // the clouds and the rain drift with the wind
  const vc = 770 + st.wind * 4; // Q8 LEDs a second
  st.ox1 += (vc * ms) / 1000 | 0;
  st.ox2 -= ((vc * 5 / 8 | 0) * ms) / 1000 | 0;
  if (st.ox2 < 1572864) st.ox2 += 12582912; // keeps the high cloud's column positive: a multiple of its 768 LEDs
  st.rya += (9000 * ms) / 1000 | 0;
  st.ryb += (4600 * ms) / 1000 | 0;
  world(st, ms);
  st.fc = (st.fc + 1) & 65535;
}

// the light of a segment now, and whether it is hot
let HOT = 0;
function segB(st, i, t) {
  const b = segB0(st, i, t);
  return SKD[i] === 1 ? (b * 11) >> 4 : b;
}
function segB0(st, i, t) {
  const k = SKD[i];
  if (k === 2) {
    HOT = 0;
    let a = (t - SBT[i]) >> 5;
    if (a < 0) a = 0;
    return a < 32 ? STP[a] : 0;
  }
  if (st.phase < 2) {
    HOT = 0;
    let a = (t - SBT[i]) >> 5;
    if (a < 0) a = 0;
    return LDP[a > 63 ? 63 : a];
  }
  const ti = st.tc + SDL[i];
  const ag = t - ti;
  if (ag < 0) {
    HOT = 0;
    let a = (t - SBT[i]) >> 5;
    if (a < 0) a = 0;
    return LDP[a > 63 ? 63 : a];
  }
  HOT = 1;
  let b = RSP[(ag >> 5) > 159 ? 159 : ag >> 5];
  if (SPT[i]) {
    for (let r = 0; r < st.nr; r++) {
      const a2 = t - (st.tc + st.rk[r] + SDL[i]);
      if (a2 >= 0 && (a2 >> 5) < 24) {
        const p = (st.ra[r] * PLP[a2 >> 5]) >> 8;
        if (p > b) b = p;
      }
    }
  }
  return b;
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.built) return;
  const t = st.tms;
  BB.fill(0);
  LG.fill(0);
  // light from the strike
  let gl = 0; // what the hot channel gives the whole sky
  for (let i = 0; i < st.ns; i++) {
    const b = segB(st, i, t);
    if (b < 6) continue;
    const hot = HOT;
    if (hot) gl += b;
    const x0 = SX0[i], y0 = SY0[i], x1 = SX1[i], y1 = SY1[i];
    // the light it gives the air
    const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
    const gx = mx >> 6, gy = my >> 6;
    const wgt = hot ? 2 : SKD[i] === 0 ? 4 : SKD[i] === 1 ? 3 : 1;
    for (let cy = gy - 1; cy <= gy + 1; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (let cx = gx - 1; cx <= gx + 1; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const o = cy * LGW + cx;
        const v = LG[o] + ((b * wgt * (cx === gx && cy === gy ? 4 : 3)) >> 4);
        LG[o] = v > 65535 ? 65535 : v;
      }
    }
    // the bolt itself
    const len = lenQ(x1 - x0, y1 - y0);
    const n = (len / 24 | 0) + 1;
    const tbl = SKD[i] === 0 ? BRT : BRB;
    const bl = SKD[i] === 2 ? b : b;
    for (let s = 0; s <= n; s++) {
      const px = x0 + (((x1 - x0) * s) / n | 0);
      const py = y0 + (((y1 - y0) * s) / n | 0);
      const ix = px >> 4, iy = py >> 4;
      for (let yy = iy - 2; yy <= iy + 2; yy++) {
        if (yy < 0 || yy >= H) continue;
        const dyq = py - (yy * 16 + 8);
        for (let xx = ix - 2; xx <= ix + 2; xx++) {
          if (xx < 0 || xx >= W) continue;
          const dxq = px - (xx * 16 + 8);
          const k = (dxq * dxq + dyq * dyq) >> 5;
          if (k >= 64) continue;
          const v = (tbl[k] * bl) >> 8;
          const o = yy * W + xx;
          if (v > (BB[o] & 255)) BB[o] = v | (hot ? 256 : 0);
        }
      }
    }
  }
  // the pockets of charge in the cloud and the flickers inside it
  for (let p = 0; p < 3; p++) {
    const q = pocketXY(st, p, t);
    const a = 50 + (st.inten >> 2) + ((SIN[(Math.imul(t, 301 + p * 53) >>> 16) & 1023] * 10) >> 14);
    LSX[p] = q[0];
    LSA[p] = a;
    const gx = q[0] >> 6, gy = q[1] >> 6;
    for (let cy = gy - 2; cy <= gy + 2; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (let cx = gx - 2; cx <= gx + 2; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const dd = (cx - gx) * (cx - gx) + (cy - gy) * (cy - gy);
        const o = cy * LGW + cx;
        LG[o] += (a * GKT[dd * 4 > 63 ? 63 : dd * 4]) >> 4;
      }
    }
  }
  // storm cells: slow wandering glows in the cloud, each with a downpour under it
  for (let x = 0; x < 64; x++) RG[x] = 40;
  for (let c = 0; c < NC; c++) {
    const cxq = 512 + ((SIN[(Math.imul(t, CKX[c]) >>> 16) & 1023] * 300) >> 14) + ((SIN[(Math.imul(t, CKX[c + NC]) >>> 16) & 1023] * 200) >> 14);
    const cyq = 220 + ((SIN[(Math.imul(t, CKY[c]) >>> 16) & 1023] * 150) >> 14);
    const ca = 48 + (st.inten >> 4) + ((SIN[(Math.imul(t, CKA[c]) >>> 16) & 1023] * 45) >> 14);
    LSX[6 + c] = cxq;
    LSA[6 + c] = ca;
    const gx = cxq >> 6, gy = cyq >> 6;
    for (let cy = gy - 4; cy <= gy + 4; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (let cx = gx - 4; cx <= gx + 4; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const dd = (cx - gx) * (cx - gx) + (cy - gy) * (cy - gy);
        if (dd > 24) continue;
        LG[cy * LGW + cx] += (ca * GKT[(dd * 5) >> 1]) >> 5;
      }
    }
    for (let x = 0; x < 64; x++) {
      const k = (x * 16 + 8 - cxq) >> 5;
      const kk = k < 0 ? -k : k;
      if (kk < 40) RG[x] += (CBM[kk] * ca * 3) >> 7;
    }
  }
  // flickers inside the cloud
  for (let e = 0; e < 3; e++) {
    const age = t - st.icT0[e];
    LSA[3 + e] = 0;
    if (age < 0 || age >= st.icD[e]) continue;
    const a = (st.icA[e] * SIN[(age * 512 / st.icD[e]) | 0]) >> 14;
    if (a < 4) continue;
    LSX[3 + e] = st.icX[e];
    LSA[3 + e] = a;
    const gx = st.icX[e] >> 6, gy = st.icY[e] >> 6;
    for (let cy = gy - 1; cy <= gy + 1; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (let cx = gx - 3; cx <= gx + 3; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const dd = (cx - gx) * (cx - gx) + 4 * (cy - gy) * (cy - gy); // a flash inside the cloud runs sideways
        LG[cy * LGW + cx] += (a * GKT[dd * 4 > 63 ? 63 : dd * 4]) >> 4;
      }
    }
  }
  // blur the light grid once
  for (let cy = 0; cy < LGH; cy++) {
    for (let cx = 0; cx < LGW; cx++) {
      const o = cy * LGW + cx;
      let s = LG[o] * 4;
      s += cx > 0 ? LG[o - 1] * 2 : LG[o] * 2;
      s += cx < LGW - 1 ? LG[o + 1] * 2 : LG[o] * 2;
      s += cy > 0 ? LG[o - LGW] * 2 : LG[o] * 2;
      s += cy < LGH - 1 ? LG[o + LGW] * 2 : LG[o] * 2;
      LG2[o] = s >> 4;
    }
  }
  // the masts: lit poles, and a glow at the tip that grows as the leader comes
  for (let m = 0; m < NM; m++) {
    const mx = MXQ[m] >> 4;
    const topY = HZ - (MHQ[m] >> 4);
    const lm = (LG2[((HZ - 4) >> 2) * LGW + (mx >> 2)] * 64) >> 8;
    const pb = lm > 255 ? 255 : lm;
    for (let y = topY; y < HZ; y++) { // the pole is always there to see, brighter when the sky lights it
      const o = y * W + mx;
      const v = pb > 93 ? (pb * 3) >> 2 : 70;
      if (v > (BB[o] & 255)) BB[o] = v;
    }
    const cb = 100 + (st.inten >> 3) + ((SIN[(Math.imul(t, 521 + m * 67) >>> 16) & 1023] * 18) >> 14) + (st.phase === 1 ? 50 : 0);
    const px = MXQ[m] + 8, py = (topY << 4) + 8;
    for (let yy = topY - 2; yy <= topY + 2; yy++) {
      for (let xx = mx - 2; xx <= mx + 2; xx++) {
        if (xx < 0 || xx >= W || yy < 0) continue;
        const dxq = px - (xx * 16 + 8), dyq = py - (yy * 16 + 8);
        const k = (dxq * dxq + dyq * dyq) >> 5;
        if (k >= 64) continue;
        const v = (BRT[k] * cb) >> 8;
        const o = yy * W + xx;
        if (v > (BB[o] & 255)) BB[o] = v;
      }
    }
  }
  const glob = gl >> 8 > 90 ? 90 : gl >> 8;
  const wm = 128 + ((SIN[(Math.imul(t, 1099) >>> 16) & 1023] * 120) >> 14); // the sky leans violet or blue over a minute
  const lx = t >> 10;
  const o1 = st.ox1 >> 8, o2 = st.ox2 >> 8;
  const rya = st.rya >> 8, ryb = st.ryb >> 8;
  const slant = (st.wind * 40) >> 7; // 1/256 LED across per row
  for (let y = 0; y < H; y++) {
    const gyq = y * 16 + 8 - 32;
    let gy0 = gyq >> 6;
    let fy = gyq & 63;
    if (gy0 < 0) { gy0 = 0; fy = 0; }
    if (gy0 >= LGH - 1) { gy0 = LGH - 2; fy = 63; }
    const r0 = gy0 * LGW, r1 = r0 + LGW;
    // the cloud shears and rolls: each row slides by its own slow wave
    const lrow = ((y - HZ + (t >> 9)) & 31) * 64;
    const sw1 = 1024 + ((SIN[((y * 29) + (t >> 5)) & 1023] * 10) >> 14);
    const sw2 = 768 + ((SIN[((y * 43) + 300 - (t >> 6)) & 1023] * 8) >> 14);
    for (let x = 0; x < W; x++) {
      const gxq = x * 16 + 8 - 32;
      let gx0 = gxq >> 6;
      let fx = gxq & 63;
      if (gx0 < 0) { gx0 = 0; fx = 0; }
      if (gx0 >= LGW - 1) { gx0 = LGW - 2; fx = 63; }
      const lg = (((LG2[r0 + gx0] * (64 - fx) + LG2[r0 + gx0 + 1] * fx) * (64 - fy) + (LG2[r1 + gx0] * (64 - fx) + LG2[r1 + gx0 + 1] * fx) * fy) >> 12);
      let lit = ((lg * 64) >> 8) + glob;
      if (lit > 255) lit = 255;
      let r = 0, g = 0, bl = 0;
      if (y < HZ) {
        // cloud
        let v = 0;
        if (y < 56) {
          const a = CLA[y * 1024 + ((x + o1 + sw1) & 1023)];
          const b = CLB[y * 768 + ((x + o2 + sw2) % 768)];
          v = a > b ? a : (b * 3) >> 2;
        }
        // rain
        const rx = (x + ((y * slant) >> 8)) & 63;
        const rn = RT[((y + rya) & 127) * W + rx];
        const rf = RT[((y * 3 + ryb + 37) & 127) * W + ((rx + 23) & 63)];
        const cu = CLB[(((y >> 2) + 8) & 31) * 768 + (((x >> 1) + (st.ox2 >> 11) + 200) % 768)];
        let air = (((rn * 3 + rf * 2) >> 3) * (64 + (cu >> 1))) >> 8;
        air = (air * RG[x]) >> 7;
        if (air > 255) air = 255;
        // material times light
        const cloud = (v * (190 + (lit >> 1))) >> 8;
        const rain = (air * (90 + lit + (lit >> 1))) >> 8;
        let m = cloud + rain + (lit >> 2);
        if (m > 255) m = 255;
        r = RAMPA[m * 3]; g = RAMPA[m * 3 + 1]; bl = RAMPA[m * 3 + 2];
        r += ((RAMPC[m * 3] - r) * wm) >> 8; g += ((RAMPC[m * 3 + 1] - g) * wm) >> 8; bl += ((RAMPC[m * 3 + 2] - bl) * wm) >> 8;
      } else {
        // the lake: it takes the light and mirrors the bolt
        let m = 6 + (lit >> 1);
        if (y < HZ + 3) m += lit >> 1;
        const rp = 40 + ((LRP[lrow + ((x + lx) & 63)] * 5) >> 2); // the glints drift
        let sk = 0;
        for (let q = 0; q < 13; q++) {
          if (LSA[q] < 8) continue;
          const dxq = (x * 16 + 8 - LSX[q]) >> 3;
          const k = (dxq < 0 ? -dxq : dxq) >> 1;
          if (k < 40) sk += (LSA[q] * SKT[k]) >> (q < 3 ? 9 : q < 6 ? 8 : 10);
        }
        m += (sk * rp) >> 8;
        if (m > 255) m = 255;
        r = RAMPA[m * 3]; g = RAMPA[m * 3 + 1]; bl = RAMPA[m * 3 + 2];
        r += ((RAMPC[m * 3] - r) * wm) >> 8; g += ((RAMPC[m * 3 + 1] - g) * wm) >> 8; bl += ((RAMPC[m * 3 + 2] - bl) * wm) >> 8;
        const yr = 2 * HZ - y;
        if (yr > 0) {
          const rip = (SIN[((y * 37) + (t >> 4)) & 1023] * 2) >> 14;
          let xr = x + rip;
          xr = xr < 0 ? 0 : xr > 63 ? 63 : xr;
          const bv = BB[yr * W + xr];
          const bb = bv & 255;
          if (bb > 8) {
            const fade = 150 - ((y - HZ) * 3);
            const w = (bb * fade) >> 8;
            const hot = bv & 256;
            const c = hot ? RAMPH : RAMPB;
            r += (c[w * 3] * 200) >> 8; g += (c[w * 3 + 1] * 200) >> 8; bl += (c[w * 3 + 2] * 200) >> 8;
          }
        }
      }
      const bv = BB[y * W + x];
      const bb = bv & 255;
      if (bb > 4) {
        const c = (bv & 256) ? RAMPH : RAMPB;
        r += c[bb * 3]; g += c[bb * 3 + 1]; bl += c[bb * 3 + 2];
      }
      const m0 = r > g ? (r > bl ? r : bl) : g > bl ? g : bl;
      if (m0 < 8) continue;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      display.setPixel(x, y, r, g, bl);
    }
  }
}
