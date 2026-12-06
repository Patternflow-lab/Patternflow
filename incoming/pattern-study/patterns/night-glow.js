// ===== Patternflow pattern =====
// Title:   Night Glow
// Family:  balloonglow
// Idea:    A field of hot-air balloons at night, each envelope a lantern of striped cloth that the burner lights from inside in short roaring pulses, so the colours flare, the whole sky lights up in a sweep now and then, and a new balloon is filled on the ground and lifts off.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 371; the night glow of a balloon fiesta; each envelope a pear shape turned on a vertical axis, its panels laid by arcsine so they bunch at the edge, lit by a burner under the mouth whose light is a short attack and a long decay
// Round:   371
// ===============================
// @matrix 64x128
// @knobs Gores=-1..1, Burn=0..4, Fleet=-1..1, Hue=0..1
//
// Knob 1: Gores. How many cloth panels run up the envelope, and so how it is cut: a few broad panels make a round pumpkin, many thin ones a tall pear. At -1 there are three broad ones; at 0, the opening, eleven; at 1 nineteen thin ones, fewer on the smallest balloons.
// Knob 2: Burn. How often the burners fire. At 0 they almost never do and the balloons hang as dark shapes against the glow of the field; at 2, the opening, each one fires every dozen seconds or so; at 4 the sky is on fire, with a burner firing every few seconds and a sweep of fire crossing the field every half minute.
// Knob 3: Fleet. How many balloons are up and how big. At -1 one huge balloon fills the panel; at 0, the opening, seven of three sizes; at 1 sixteen small ones crowd the sky.
// Knob 4: Hue. Where the colours of the cloth start on the wheel. Each balloon has its own two colours, cream and a dark panel, and the knob turns them all together; the colours of each balloon also roll slowly round the wheel on their own, whatever the knob says.
//
// The balloons. Each envelope is a pear: round on top, tapering to a narrow mouth. The panels are laid by arcsine across the width, so they crowd toward the two edges as they would on a ball turning slowly on its axis, and each balloon turns at its own rate, one turn in 25 to 110 seconds. A balloon draws two colours of the wheel, cream, and a dark panel, in one of four orders. Far balloons are small, dim and low near the ridge; near ones are large and can be cut by the top of the panel. Each envelope has a dark rim, so one in front reads against the one behind. The three layers drift at their own speeds, and a balloon that reaches the edge of the panel turns back seven times in ten and leaves the other three. Between burns the idle glow of each balloon breathes on its own clock, a breath in 45 to 94 seconds, and a balloon rises and sinks a few LEDs over a minute or two.
//
// The burners. A burner fires for half a second to a second and a half and the cloth over it goes bright in about a tenth of a second and fades over a second; the glow is brightest above the mouth and a little warm white at the core. The heat lifts the balloon a few LEDs and it sinks back. Every minute or so one balloon calls the others and the burners fire in a sweep, from one side, from the top or from the bottom of the panel, so a wave of light crosses the sky.
//
// The rare things. When the sky holds fewer balloons than the Fleet knob asks for, a new one is sometimes filled on the ground at the foot of the panel: it swells over a quarter of a minute while the burner keeps roaring, and then lifts off. Others drift in from the side with fewer balloons, and the three sizes are kept in their share of the sky. When the knob asks for fewer, the smallest and oldest fade out upward. A few dozen lights glimmer along the ground and the stars are faint, each two LEDs wide.
//
// The device twin, night-glow.h, draws the same frames: every clock is a 32-bit integer in microseconds, the balloons step in fixed 20 ms steps in integers, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const STEP_US = 20000;
const NB = 18; // most balloons the sky holds
const RY = 104; // the ridge row

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  let r = 0, b = 1 << 30;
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

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (n) => (rnd() >>> 8) % n;

const ASQ = new Int32Array(257); // arcsine of a/256 in 1/1024 turns
const PROF = new Int32Array(256); // half the envelope's width by how far down it is, Q8
const LV = new Int32Array(256); // how much of the burner's light the cloth shows, by height
const CV = new Int32Array(256); // the white-hot core, by height
const LE = new Int32Array(256); // the same by how far from the middle, Q8
const HUE = new Int32Array(768); // the wheel
const SKYR = new Int32Array(H), SKYG = new Int32Array(H), SKYB = new Int32Array(H);
const GRR = new Int32Array(H), GRG = new Int32Array(H), GRB = new Int32Array(H); // the field below the ridge
const RIDGE = new Int32Array(W);
const RH = [6, 9, 13]; // halo radius by size class
const HAL = [new Int32Array(14), new Int32Array(14), new Int32Array(14)];
const FLM = new Int32Array(256 * 3); // flame colour by how far down
const SEQ = [0, 3, 0, 3, 0, 3, 0, 3, 0, 3, 2, 3, 0, 3, 2, 3, 1, 3, 0, 3, 1, 3, 0, 3, 0, 1, 3, 1, 0, 1, 3, 1];
const CB = [190, 220, 256]; // how bright the cloth is by size class
const WSH = [1, 2, 4];
const WAMP = [4, 8, 10]; // how far a balloon wanders up and down over minutes, LEDs
const FB = new Uint8Array(W * H * 3);
const STX = new Int32Array(20), STY = new Int32Array(20), STB = new Int32Array(20), STP = new Int32Array(20);
const GLX = new Int32Array(24), GLY = new Int32Array(24), GLB = new Int32Array(24), GLP = new Int32Array(24);

// balloons
const BA = new Int32Array(NB); // 0 free, 1 filling on the ground, 2 flying, 3 leaving
const BCLS = new Int32Array(NB), BW = new Int32Array(NB);
const BX = new Int32Array(NB), BY = new Int32Array(NB), BVX = new Int32Array(NB), BYT = new Int32Array(NB), BVT = new Int32Array(NB), BDEC = new Int32Array(NB);
const BSC = new Int32Array(NB); // swell, Q16 of full size
const BHUE = new Int32Array(NB), BOFF1 = new Int32Array(NB), BOFF2 = new Int32Array(NB), BPT = new Int32Array(NB);
const BPH = new Int32Array(NB), BTH = new Int32Array(NB), BSPD = new Int32Array(NB);
const BG = new Int32Array(NB), BHL = new Int32Array(NB); // glow and its slow echo, Q16
const BBT = new Int32Array(NB), BBD = new Int32Array(NB), BCH = new Int32Array(NB), BAGE = new Int32Array(NB);
const BFADE = new Int32Array(NB);
const COLR = new Int32Array(4), COLG = new Int32Array(4), COLB = new Int32Array(4);

let S = null;

function build() {
  // arcsine
  let t = 0;
  for (let a = 0; a <= 256; a++) {
    while (t < 256 && (SIN[t] >> 6) < a) t++;
    ASQ[a] = t;
  }
  // the pear: a round top down to the widest point, then a taper to the mouth
  for (let v = 0; v < 256; v++) {
    if (v <= 100) {
      const d = Math.floor(((100 - v) * 256) / 100);
      PROF[v] = isqrt(65536 - d * d);
    } else {
      const tq = Math.floor(((v - 100) * 256) / 155);
      PROF[v] = 77 + ((179 * (65536 - tq * tq)) >> 16);
    }
    LV[v] = 120 + ((136 * v) >> 8);
    const c = v < 110 ? 0 : v - 110;
    CV[v] = Math.floor((c * c * 255) / 21025);
    LE[v] = 256 - ((v * v) >> 9);
    if (v > 231) LE[v] = (LE[v] * (256 - (v - 231) * 8)) >> 8; // a dark rim, so a balloon in front reads against the one behind
  }
  // the wheel
  for (let h = 0; h < 256; h++) {
    const s = h * 6, seg = s >> 8, f = s & 255;
    let r = 0, g = 0, b = 0;
    if (seg === 0) { r = 255; g = f; }
    else if (seg === 1) { r = 255 - f; g = 255; }
    else if (seg === 2) { g = 255; b = f; }
    else if (seg === 3) { g = 255 - f; b = 255; }
    else if (seg === 4) { r = f; b = 255; }
    else { r = 255; b = 255 - f; }
    HUE[h * 3] = r;
    HUE[h * 3 + 1] = g;
    HUE[h * 3 + 2] = b;
  }
  // halo by distance from the cloth
  for (let c = 0; c < 3; c++) {
    const R = RH[c];
    for (let d = 0; d < 14; d++) {
      const q = d < R ? Math.floor(((R - d) * (R - d) * 255) / (R * R)) : 0;
      HAL[c][d] = q;
    }
  }
  // flame: white at the mouth through yellow to a red tip
  for (let k = 0; k < 256; k++) {
    FLM[k * 3] = 255;
    FLM[k * 3 + 1] = k < 240 ? 240 - k : 0;
    FLM[k * 3 + 2] = k < 67 ? 200 - 3 * k : 0;
  }
  // sky: deep blue overhead to a warm glow at the ridge; the field is dark with a glow along its edge
  const stops = [[0, 2, 3, 10], [50, 4, 6, 18], [86, 14, 10, 22], [100, 50, 28, 18], [104, 92, 50, 22]];
  for (let y = 0; y < H; y++) {
    let s = 0;
    while (s < stops.length - 2 && y > stops[s + 1][0]) s++;
    const a = stops[s], b = stops[s + 1];
    let f = Math.floor(((y - a[0]) * 256) / (b[0] - a[0]));
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    SKYR[y] = a[1] + (((b[1] - a[1]) * f) >> 8);
    SKYG[y] = a[2] + (((b[2] - a[2]) * f) >> 8);
    SKYB[y] = a[3] + (((b[3] - a[3]) * f) >> 8);
    const gy = y - RY;
    const gf = gy < 0 ? 256 : gy > 16 ? 0 : 256 - gy * 16;
    GRR[y] = 4 + ((40 * gf) >> 8);
    GRG[y] = 3 + ((20 * gf) >> 8);
    GRB[y] = 4 + ((8 * gf) >> 8);
  }
  // the ridge, from points eight LEDs apart
  const pts = [];
  for (let k = 0; k <= 8; k++) pts.push(100 + rr(7));
  for (let x = 0; x < W; x++) {
    const k = x >> 3, f = (x & 7) * 32;
    RIDGE[x] = (pts[k] * (256 - f) + pts[k + 1] * f) >> 8;
  }
  for (let i = 0; i < 20; i++) {
    STX[i] = rr(W);
    STY[i] = rr(88);
    STB[i] = 40 + rr(70);
    STP[i] = rr(1024);
  }
  for (let i = 0; i < 24; i++) {
    GLX[i] = rr(W);
    GLY[i] = 109 + rr(17);
    GLB[i] = 50 + rr(60);
    GLP[i] = rr(1024);
  }
}

function newState() {
  return { built: false, acc: 0, age: 0, G: 11, dq: 128, k3q: 128, m3: 256, target: 7, hk: 15, amb: 18, sp: 60, kl: 0, chain: 3000 };
}

function setKnobs(st, kv) {
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.G = 3 + Math.floor((k1 + 1) * 8);
  st.dq = Math.floor(k2 * 64);
  st.k3q = Math.floor((k3 + 1) * 128);
  st.hk = Math.floor(k4 * 256) & 255;
  st.amb = 40 + ((st.dq * 110) >> 8);
  if (st.k3q <= 128) {
    st.m3 = 400 - ((st.k3q * 144) >> 7);
    st.target = 1 + ((st.k3q * 6) >> 7);
  } else {
    st.m3 = 256 - (((st.k3q - 128) * 97) >> 7);
    st.target = 7 + (((st.k3q - 128) * 9) >> 7);
  }
}

export function setup(params) {
  params.st = newState();
  S = params.st;
  const seed = rnd32();
  rs = seed | 1;
  build();
  setKnobs(S, [0, 2, 0, 0.06]);
  BA.fill(0);
  for (let i = 0; i < S.target; i++) spawn(i, true);
  S.built = true;
  for (let i = 0; i < 300; i++) step();
}

function freeSlot() {
  for (let i = 0; i < NB; i++) if (!BA[i]) return i;
  return -1;
}

function spawn(i, initial) {
  const st = S;
  let cls;
  const r = rr(100);
  if (st.target <= 2) cls = 2;
  else {
    cls = r < 30 ? 0 : r < 75 ? 1 : 2;
    // keep the sky balanced: a size that already has its share gives way to the one furthest below its own
    let n0 = 0, n1 = 0, n2 = 0;
    for (let j = 0; j < NB; j++) {
      if (BA[j] === 1 || BA[j] === 2) {
        if (BCLS[j] === 0) n0++;
        else if (BCLS[j] === 1) n1++;
        else n2++;
      }
    }
    const t = st.target;
    const d0 = Math.floor((t * 30 + 50) / 100) - n0, d1 = Math.floor((t * 45 + 50) / 100) - n1, d2 = Math.floor((t * 25 + 50) / 100) - n2;
    if ((cls === 0 ? d0 : cls === 1 ? d1 : d2) <= 0) cls = d2 >= d1 && d2 >= d0 ? 2 : d1 >= d0 ? 1 : 0;
  }
  const fill = !initial && cls < 2 && rr(100) < 50 ? 1 : 0;
  BCLS[i] = cls;
  BW[i] = cls === 0 ? 5 + rr(3) : cls === 1 ? 9 + rr(4) : 15 + rr(6);
  BHUE[i] = rr(256);
  BPT[i] = rr(4);
  BOFF1[i] = 22 + (rr(90) >> 1);
  BOFF2[i] = 90 + rr(120);
  BPH[i] = rr(1024);
  BTH[i] = rr(65536);
  BSPD[i] = (rr(2) ? 1 : -1) * (12 + rr(40));
  BG[i] = initial ? rr(30000) : 0;
  BHL[i] = BG[i];
  BBT[i] = 20 + rr(400);
  BBD[i] = 0;
  BCH[i] = 0;
  BAGE[i] = 0;
  BFADE[i] = 255;
  const mag = cls === 0 ? 2 + rr(3) : cls === 1 ? 3 + rr(4) : 5 + rr(5);
  let dir = rr(2) ? 1 : -1;
  if (!initial) {
    // a new one comes in on the side with fewer balloons
    let nl = 0, nr = 0;
    for (let j = 0; j < NB; j++) if (BA[j] === 1 || BA[j] === 2) { if ((BX[j] >> 8) < 32) nl++; else nr++; }
    if (nl < nr) dir = 1;
    else if (nr < nl) dir = -1;
  }
  BVX[i] = dir * mag;
  BVT[i] = BVX[i];
  BDEC[i] = 0;
  BYT[i] = (cls === 0 ? 94 + rr(10) : cls === 1 ? 62 + rr(34) : 60 + rr(50)) << 8;
  if (fill) {
    BA[i] = 1;
    BSC[i] = 22000;
    BX[i] = (10 + rr(44)) << 8;
    BY[i] = (RY + 6) << 8;
    BVX[i] = (rr(2) ? 1 : -1) * (1 + rr(2));
    BVT[i] = BVX[i];
    BBT[i] = 5;
  } else {
    BA[i] = 2;
    BSC[i] = 65536;
    BY[i] = BYT[i];
    if (initial) {
      // lay the opening out so the big ones do not stack: take the column furthest from the balloons already up
      const wi = (BW[i] * st.m3) >> 8;
      const c0 = rr(8);
      let bx = 32, bs = -1000;
      for (let k = 0; k < 8; k++) {
        const c = 6 + ((c0 + k) & 7) * 7;
        let sc = 99;
        for (let j = 0; j < NB; j++) {
          if (BA[j] !== 2) continue;
          const dj = (BX[j] >> 8) - c;
          const e = (dj < 0 ? -dj : dj) - ((BW[j] * st.m3) >> 8) - wi;
          if (e < sc) sc = e;
        }
        if (sc > bs) { bs = sc; bx = c; }
      }
      BX[i] = (bx + rr(5) - 2) << 8;
    }
    else {
      const wm = ((BW[i] * st.m3) >> 8) + 3;
      BX[i] = dir > 0 ? -wm << 8 : (W + wm) << 8;
    }
  }
}

function step() {
  const st = S;
  st.age = (st.age + 1) | 0;
  const age = st.age;
  const wind = (SIN[(Math.imul(age, 7) >>> 6) & 1023] + SIN[(Math.imul(age, 11) >>> 6) & 1023]) >> 1;
  let nact = 0;
  for (let i = 0; i < NB; i++) {
    const a = BA[i];
    if (!a) continue;
    BAGE[i]++;
    // the burner
    if (BBD[i] > 0) {
      BBD[i]--;
      BG[i] += (65535 - BG[i]) >> 3;
    } else {
      BG[i] -= BG[i] >> 5;
      BBT[i]--;
      if (BBT[i] <= 0) {
        BBD[i] = 18 + rr(40) + (st.dq >> 3) + (BCH[i] ? 30 : 0);
        BCH[i] = 0;
        const base = Math.floor(230400 / (64 + 2 * st.dq));
        BBT[i] = (base >> 1) + rr(base);
        if (rr(100) < 25) BBT[i] = 25 + rr(25);
      }
    }
    if (a === 1 && BBT[i] > 60) BBT[i] = 20 + rr(40);
    BHL[i] += (BG[i] - BHL[i]) >> 7;
    BTH[i] = (BTH[i] + BSPD[i]) & 65535;
    // the wind
    const cls = BCLS[i];
    BX[i] += BVX[i] + ((wind * WSH[cls]) >> 14);
    if (a === 1) {
      BSC[i] += 65;
      if (BSC[i] >= 65536) {
        BSC[i] = 65536;
        BA[i] = 2;
      }
    } else if (a === 2) {
      const bob = (SIN[((((age * 3) >> 4) + BPH[i]) & 1023)] * 768) >> 14;
      const wander = (SIN[((((age * 5) >> 6) + BPH[i] * 3) & 1023)] * WAMP[cls]) >> 6;
      const tgt = BYT[i] + bob + wander - ((BHL[i] * 1024) >> 16);
      let dy = (tgt - BY[i]) >> 6;
      dy = dy > 8 ? 8 : dy < -8 ? -8 : dy;
      BY[i] += dy;
    } else {
      BY[i] -= 6;
      BFADE[i] -= 4;
      if (BFADE[i] <= 0) {
        BA[i] = 0;
        continue;
      }
    }
    // the drift eases to its target; at the edge of the panel a balloon more often turns back than leaves
    if ((age & 15) === 0) {
      if (BVX[i] < BVT[i]) BVX[i]++;
      else if (BVX[i] > BVT[i]) BVX[i]--;
    }
    const x = BX[i] >> 8;
    if (!BDEC[i]) {
      if ((x < 0 && BVT[i] < 0) || (x > W - 1 && BVT[i] > 0)) {
        BDEC[i] = 1;
        if (rr(100) < 70) BVT[i] = -BVT[i];
      }
    } else if (x > 8 && x < W - 9) BDEC[i] = 0;
    const wm = ((BW[i] * st.m3) >> 8) + 4;
    if ((x < -wm && BVX[i] < 0) || (x > W + wm && BVX[i] > 0)) {
      BA[i] = 0;
      continue;
    }
    if (BA[i] !== 3) nact++;
  }
  // the sweep of fire
  st.chain--;
  if (st.chain <= 0) {
    if (st.dq >= 24) {
      const d = rr(4);
      for (let i = 0; i < NB; i++) {
        if (BA[i] !== 1 && BA[i] !== 2) continue;
        const x = BX[i] >> 8, y = BY[i] >> 8;
        const px = x < 0 ? 0 : x > 63 ? 63 : x;
        const py = (y < 0 ? 0 : y > 127 ? 127 : y) >> 1;
        const proj = d === 0 ? px : d === 1 ? 63 - px : d === 2 ? py : 63 - py;
        BBT[i] = 1 + proj * 3;
        BBD[i] = 0;
        BCH[i] = 1;
      }
    }
    st.chain = Math.floor(((3000 + rr(1200)) * 128) / (st.dq + 32));
  }
  // coming and going
  if (nact < st.target) {
    st.sp--;
    if (st.sp <= 0) {
      const f = freeSlot();
      if (f >= 0) spawn(f, false);
      st.sp = 120 + rr(300);
    }
  } else if (nact > st.target) {
    st.kl--;
    if (st.kl <= 0) {
      let best = -1, bs = 1 << 30;
      for (let i = 0; i < NB; i++) {
        if (BA[i] !== 2) continue;
        const sc = BCLS[i] * 100000 - BAGE[i];
        if (sc < bs) {
          bs = sc;
          best = i;
        }
      }
      if (best >= 0) BA[best] = 3;
      st.kl = 60;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  S = params.st;
  const st = S;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(st, kv);
  const us = Math.round(dt * 1e6);
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step();
    st.acc -= STEP_US;
  }
}

function addPx(x, y, r, g, b) {
  const o = (y * W + x) * 3;
  let v = FB[o] + r;
  FB[o] = v > 255 ? 255 : v;
  v = FB[o + 1] + g;
  FB[o + 1] = v > 255 ? 255 : v;
  v = FB[o + 2] + b;
  FB[o + 2] = v > 255 ? 255 : v;
}

function drawBalloon(i) {
  const st = S;
  const cls = BCLS[i];
  const gl = BG[i] >> 8;
  const fade = BFADE[i];
  const bsf = (CB[cls] * fade) >> 8;
  const Wb = (BW[i] * st.m3 * (BSC[i] >> 8)) >> 16;
  if (Wb < 2) return;
  const Hh = (Wb * (240 + st.G * 7)) >> 7;
  const cx = (BX[i] + 128) >> 8;
  const ym = (BY[i] + 128) >> 8;
  const top = ym - Hh;
  // colours of the four panels
  // the colours roll slowly round the wheel, each balloon at its own rate and way, a turn in a minute to two
  const hd = ((st.age * (64 + (BPH[i] & 63))) >> 10) * (BSPD[i] < 0 ? -1 : 1);
  const h0 = (BHUE[i] + st.hk + hd) & 255;
  const h1 = (h0 + BOFF1[i]) & 255, h2 = (h0 + ((BOFF2[i] - 90) >> 3) - 6) & 255;
  COLR[0] = HUE[h0 * 3]; COLG[0] = HUE[h0 * 3 + 1]; COLB[0] = HUE[h0 * 3 + 2];
  COLR[1] = HUE[h1 * 3]; COLG[1] = HUE[h1 * 3 + 1]; COLB[1] = HUE[h1 * 3 + 2];
  COLR[2] = 255; COLG[2] = 214; COLB[2] = 150;
  COLR[3] = (HUE[h2 * 3] * 82) >> 8; COLG[3] = (HUE[h2 * 3 + 1] * 82) >> 8; COLB[3] = (HUE[h2 * 3 + 2] * 82) >> 8;
  // each balloon breathes on its own clock, 45 to 94 seconds a breath
  const br = 256 + ((SIN[(((st.age * (14 + (BHUE[i] & 15))) >> 6) + BPH[i] * 5) & 1023] * 80) >> 14);
  // halo
  {
    const R = RH[cls];
    const ha = ((((st.amb * br * 5) >> 11) + (gl >> 1)) * bsf) >> 8;
    const ar = (COLR[0] + COLR[1] + 255) / 3 | 0, ag = (COLG[0] + COLG[1] + 190) / 3 | 0, ab = (COLB[0] + COLB[1] + 120) / 3 | 0;
    const hr = (ar * ha) >> 8, hg = (ag * ha) >> 8, hb = (ab * ha) >> 8;
    const hal = HAL[cls];
    const y0 = top - R < 0 ? 0 : top - R, y1 = ym + R > H - 1 ? H - 1 : ym + R;
    const wEnd = (PROF[255] * Wb) >> 8;
    for (let y = y0; y <= y1; y++) {
      let wy, dyy;
      if (y < top) { wy = 0; dyy = top - y; }
      else if (y > ym) { wy = wEnd; dyy = y - ym; }
      else { wy = (PROF[Math.floor(((y - top) * 255) / Hh)] * Wb) >> 8; dyy = 0; }
      if (dyy >= R) continue;
      // the widest step out from the cloth whose distance is still under R, then one pass per step, left and right together
      const dh = dyy >> 1;
      const dxm = dyy + dh < R ? R - 1 - dh : 2 * (R - 1 - dyy) + 1;
      if (dyy > 0) {
        const a = hal[dyy];
        const pr = (hr * a) >> 8, pg = (hg * a) >> 8, pb = (hb * a) >> 8;
        const xs = cx - wy < 0 ? 0 : cx - wy, xe = cx + wy > W - 1 ? W - 1 : cx + wy;
        for (let x = xs; x <= xe; x++) addPx(x, y, pr, pg, pb);
      }
      for (let dx = 1; dx <= dxm; dx++) {
        const a = hal[dx > dyy ? dx + dh : dyy + (dx >> 1)];
        const pr = (hr * a) >> 8, pg = (hg * a) >> 8, pb = (hb * a) >> 8;
        const xl = cx - wy - dx, xr = cx + wy + dx;
        if (xl >= 0 && xl < W) addPx(xl, y, pr, pg, pb);
        if (xr >= 0 && xr < W) addPx(xr, y, pr, pg, pb);
      }
    }
  }
  // cloth
  const gcap = ((Wb * 3) >> 2) + 3;
  const G = st.G > gcap ? gcap : st.G, pt = BPT[i] * 8, th = BTH[i] >> 6, amb = ((st.amb + (st.amb >> 1) + (st.amb >> 2)) * br) >> 8;
  const ya = top < 0 ? 0 : top, yb = ym > H - 1 ? H - 1 : ym;
  for (let y = ya; y <= yb; y++) {
    const v = Math.floor(((y - top) * 255) / Hh);
    let wy = (PROF[v] * Wb) >> 8;
    if (wy < 1) wy = 1;
    const iw = Math.floor(65536 / wy);
    const lrow = ((amb + ((gl * LV[v]) >> 8)) * bsf) >> 8;
    const crow = ((((gl * gl) >> 8) * CV[v]) >> 8) * bsf >> 8;
    const xa = cx - wy < 0 ? 0 : cx - wy, xb = cx + wy > W - 1 ? W - 1 : cx + wy;
    const o0 = y * W * 3;
    for (let x = xa; x <= xb; x++) {
      const u = ((x - cx) * iw) >> 8;
      let au = u < 0 ? -u : u;
      if (au > 255) au = 255;
      const phi = u < 0 ? -ASQ[au] : ASQ[au];
      const tt = ((phi + th) & 1023) * G;
      const idx = tt >> 10;
      let fq = tt & 1023;
      if (fq > 512) fq = 1024 - fq;
      const seam = fq < 128 ? 256 - (((128 - fq) * 3) >> 1) : 256;
      const slot = SEQ[pt + (idx & 7)];
      const lum = (((lrow * LE[au]) >> 8) * seam) >> 8;
      const core = (crow * (256 - au)) >> 8;
      let r = ((COLR[slot] * lum) >> 8) + ((core * 255) >> 8);
      let g = ((COLG[slot] * lum) >> 8) + ((core * 200) >> 8);
      let b = ((COLB[slot] * lum) >> 8) + ((core * 120) >> 8);
      const o = o0 + x * 3;
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }
  // flame under the mouth
  if (gl > 20) {
    const fh = 2 + ((Wb * gl) >> 9);
    const fw = 1 + (Wb >> 3);
    const fr = (SIN[(S.age * 53 + BPH[i]) & 1023] * 2) >> 14;
    for (let k = 0; k < fh; k++) {
      const y = ym + 1 + k;
      if (y >= H) break;
      const t8 = Math.floor((k * 255) / fh);
      const hw = (fw * (256 - t8)) >> 8;
      const sway = (fr * k) >> 3;
      const inten = ((255 - t8) * gl >> 8) * fade >> 8;
      for (let dx = -hw; dx <= hw; dx++) {
        const x = cx + dx + sway;
        if (x < 0 || x >= W) continue;
        const e = dx < 0 ? -dx : dx;
        const ii = hw === 0 ? inten : (inten * (hw + 1 - e)) / (hw + 1) | 0;
        addPx(x, y, (FLM[t8 * 3] * ii) >> 8, (FLM[t8 * 3 + 1] * ii) >> 8, (FLM[t8 * 3 + 2] * ii) >> 8);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  S = params.st;
  const st = S;
  // the sky and the field
  for (let y = 0; y < H; y++) {
    const o0 = y * W * 3;
    for (let x = 0; x < W; x++) {
      const o = o0 + x * 3;
      if (y >= RIDGE[x]) {
        FB[o] = GRR[y];
        FB[o + 1] = GRG[y];
        FB[o + 2] = GRB[y];
      } else {
        FB[o] = SKYR[y];
        FB[o + 1] = SKYG[y];
        FB[o + 2] = SKYB[y];
      }
    }
  }
  // stars and the lights of the field
  const a8 = st.age;
  for (let i = 0; i < 20; i++) {
    const b = (STB[i] * (192 + ((SIN[((a8 * 3 >> 1) + STP[i]) & 1023] * 64) >> 14))) >> 8;
    addPx(STX[i], STY[i], b >> 1, b >> 1, b);
    if (STX[i] + 1 < W) addPx(STX[i] + 1, STY[i], b >> 2, b >> 2, b >> 1); // two LEDs wide, so it is a dash and not a lone dot
  }
  for (let i = 0; i < 24; i++) {
    const b = (GLB[i] * (200 + ((SIN[((a8 * 7 >> 1) + GLP[i]) & 1023] * 56) >> 14))) >> 8;
    addPx(GLX[i], GLY[i], b, (b * 150) >> 8, (b * 60) >> 8);
    if (GLX[i] + 1 < W) addPx(GLX[i] + 1, GLY[i], (b * 180) >> 8, (b * 90) >> 8, (b * 30) >> 8);
  }
  // the balloons, far to near
  for (let c = 0; c < 3; c++) for (let i = 0; i < NB; i++) if (BA[i] && BCLS[i] === c) drawBalloon(i);
  // out to the panel
  for (let y = 0; y < H; y++) {
    const o0 = y * W * 3;
    for (let x = 0; x < W; x++) {
      const o = o0 + x * 3;
      const r = FB[o], g = FB[o + 1], b = FB[o + 2];
      if (r > 19 || g > 19 || b > 19) display.setPixel(x, y, r, g, b);
    }
  }
}
