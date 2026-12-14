// ===== Patternflow pattern =====
// Title:   Lungful
// Family:  billow
// Idea:    A round cloth is held at its rim by hands that lift it and bring it down: lifted together it draws air under it and swells into a dome that rises past the hands, lifted one after another it runs a swell round its edge, and brought down fast to the floor it shuts the air in and stands as a dome that sinks slowly as the air seeps out through the weave.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the play parachute, its swell and its "mushroom", where the cloth is brought down to the floor behind a lift and the trapped air holds it up; original code, pattern round 480.
// Round:   480
// ===============================
// @matrix 64x128
// @knobs Hands=-1..1, Lift=0..4, Slack=-1..1, Palette=-1..1
//
// Knob 1: Hands. How many hands hold the rim, three at -1, eight at the opening and thirteen at 1. Few hands hold it at points, and the rim hangs in deep loops between them; many hold it nearly round.
// Knob 2: Lift. How high the hands lift: at 0 they barely leave the waist and the cloth only ripples; at the opening they reach over the head; at 4 they throw it as high as they can and the domes stand tall.
// Knob 3: Slack. How loose the cloth is. At -1 taut as a drum, shallow and quick to ripple; at the opening it sags to the floor between lifts; at 1 slack and heavy, slow billows and a middle that lies on the floor.
// Knob 4: Palette. The cloth's eight gores. At -1 ivory and coral silk; at the opening red, yellow, blue and green; at 1 eight hues round the wheel.
//
// What the picture is. A round cloth of eight gores lies on a dark floor, seen from above and in front. Its rim is held by hands we do not see; only the white loops they hold show. The hands keep doing something: they rest at the waist, lift together and bring it down, lift one after another so a swell runs round the rim, shake it into quick ripples, or walk round and turn the cloth. Now and then they lift it high and bring the rim down to the floor fast, and the air they shut under it holds a dome that sinks over ten seconds or so. Where the rim is lifted the floor under the cloth shows, lit in the colours of the gores the light comes through.
// The model. The cloth is a grid of 41 by 41 cells, the disc of radius 19.5 cells inside it, a membrane with tension and weight whose rim cells are set from the hands. The air under it is one number, the volume it holds, which flows in and out through the gap under the rim with some momentum and seeps out through the weave when the rim is down; where the cloth holds less than the air the air pushes every cell up, and where it holds more it pulls them down. The cloth cannot stretch, so when the middle stands far above or below the rim the rim is drawn in. The picture is drawn a column at a time from the front of the cloth to the back, each sample lifted by its height, so the near parts hide the far ones.
// What is not exact. The cloth stretches in the grid and only the rim is drawn in; there are no folds, the hands do not move in or out of their own accord, and the light is a single key from the upper left.

const W = 64;
const H = 128;
const N = 41; // the cloth's grid
const C = 20; // its middle
const NN = N * N;
const RG2 = 380; // the cloth's radius squared, cells (19.5)
const RIM2 = 332; // past this radius squared a cell is rim (18.2)
const RGQ = 19968; // the radius, 1024ths of a cell
const TICK = 16667; // microseconds a step, 60 a second
const H0 = 6 << 10; // the waist, 1024ths of a cell
const HMAX = 46 << 10;
const PRE = 240; // steps settled before the first frame
const NM = 81; // the gore map, half cells
const G = 8; // gores
const S8 = 407; // LEDs a cell, 256ths
const SINE = 169; // the view's elevation, sine and cosine, 256ths
const COSE = 192;
const CY8 = 100 << 8; // the row the cloth's middle stands on, 256ths
const KY = (S8 * COSE) >> 8; // LEDs up for a cell of height, 256ths
const KZ = (S8 * SINE) >> 8; // LEDs down for a cell toward us, 256ths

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
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the arctangent of t/256 for t in 0..256, in 4096ths of a turn
const ATN = new Int32Array(257);
{
  let k = 0;
  for (let t = 0; t <= 256; t++) {
    // tan(k) = SIN[k] / SIN[1024 - k]; the first k whose tangent reaches t/256
    while (k < 512 && SIN[k] * 256 < t * SIN[1024 - k]) k++;
    ATN[t] = k;
  }
}
// the angle of (x, z) in 65536ths of a turn, counted from +x toward +z
function iatan2(z, x) {
  const ax = x < 0 ? -x : x;
  const az = z < 0 ? -z : z;
  if (ax === 0 && az === 0) return 0;
  let a;
  if (ax >= az) a = ATN[Math.trunc((az * 256) / ax)] << 4;
  else a = 16384 - (ATN[Math.trunc((ax * 256) / az)] << 4);
  if (x < 0) a = 32768 - a;
  if (z < 0) a = -a;
  return a & 65535;
}

// smoothstep, 256ths in and out
const SMO = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMO[i] = (i * i * (768 - 2 * i)) >> 16;

// the cloth's cells: 0 outside, 1 inside, 2 rim; the rim's angles; the rim cell each outside cell copies
const MASK = new Uint8Array(NN);
const RIMANG = new Int32Array(NN);
const NEAR = new Int32Array(NN);
const RIMS = [];
const INS = [];
const OUTS = [];
for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const k = j * N + i;
    const dx = i - C;
    const dz = j - C;
    const r2 = dx * dx + dz * dz;
    if (r2 <= RG2) {
      MASK[k] = r2 > RIM2 ? 2 : 1;
      if (r2 > RIM2) RIMS.push(k);
      else INS.push(k);
      RIMANG[k] = iatan2(dz, dx);
    }
  }
}
for (let k = 0; k < NN; k++) {
  if (MASK[k]) continue;
  const i = k % N;
  const j = Math.floor(k / N);
  let best = RIMS[0];
  let bd = 1 << 30;
  for (const q of RIMS) {
    const di = (q % N) - i;
    const dj = Math.floor(q / N) - j;
    const d = di * di + dj * dj;
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  NEAR[k] = best;
  OUTS.push(k);
}
const NIN = INS.length + RIMS.length;

// the gore map at half cells: each point's angle, and its radius in eighths of a cell
const ANG = new Int32Array(NM * NM);
const RAD = new Uint8Array(NM * NM);
for (let j = 0; j < NM; j++) {
  for (let i = 0; i < NM; i++) {
    const x = (i << 1) + 1 - 80; // quarters of a cell from the middle, at the half cell's centre
    const z = (j << 1) + 1 - 80;
    ANG[j * NM + i] = iatan2(z, x);
    const r = isqrt((x * x + z * z) * 4); // eighths
    RAD[j * NM + i] = r > 255 ? 255 : r;
  }
}
// half the width of a seam, as a share of a gore in 65536ths, by the radius in eighths
const SEAMT = new Int32Array(256);
for (let r = 0; r < 256; r++) SEAMT[r] = r < 4 ? 65536 : Math.trunc((12517 * G) / r);

// the light: diffuse and sheen by the slope across and toward us, 64 x 64 at 1/8 of a cell a cell, Q10 vectors
const SHD = new Uint8Array(4096);
const SHS = new Uint8Array(4096);
{
  const LX = -430;
  const LY = 799;
  const LZ = 471;
  const HX = -225;
  const HY = 738;
  const HZ = 674;
  for (let b = 0; b < 64; b++) {
    for (let a = 0; a < 64; a++) {
      const gx = (a - 32) << 7;
      const gz = (b - 32) << 7;
      const len = isqrt(1048576 + gx * gx + gz * gz);
      const nx = Math.trunc((-gx * 1024) / len);
      const ny = Math.trunc(1048576 / len);
      const nz = Math.trunc((-gz * 1024) / len);
      let d = (nx * LX + ny * LY + nz * LZ) >> 10;
      if (d < 0) d = 0;
      if (d > 1024) d = 1024;
      SHD[b * 64 + a] = (d * 255) >> 10;
      let s = (nx * HX + ny * HY + nz * HZ) >> 10;
      if (s < 0) s = 0;
      if (s > 1024) s = 1024;
      for (let q = 0; q < 5; q++) s = (s * s) >> 10;
      SHS[b * 64 + a] = (s * 255) >> 10;
    }
  }
}

// the floor's distance from under the cloth's middle, in 16ths of an LED across, the rows stretched back by the view
const FD = new Int32Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const xq = (x << 4) + 8 - (W << 3);
    const zq = Math.trunc(((((y << 8) + 128 - CY8) >> 4) * 256) / SINE);
    FD[y * W + x] = isqrt(xq * xq + zq * zq);
  }
}

// the gores' colours: silk, the classic four, and the wheel
const PAL_SILK = [214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112];
const PAL_PLAY = [226, 48, 40, 240, 190, 36, 36, 92, 224, 44, 168, 70, 226, 48, 40, 240, 190, 36, 36, 92, 224, 44, 168, 70];
const PAL_WHEEL = [232, 46, 52, 240, 128, 30, 232, 214, 40, 70, 196, 60, 30, 186, 172, 40, 96, 230, 132, 60, 222, 220, 50, 164];
const GC = new Int32Array(G * 3);

// the cloth
const HT = new Int32Array(NN); // height, 1024ths of a cell
const VL = new Int32Array(NN); // speed, 1024ths of a cell a step
const SH = new Int32Array(NN); // this frame's diffuse
const SP = new Int32Array(NN); // and sheen
const TV = new Int32Array(NN); // the speeds' spread
const TOP = new Int32Array(W); // the highest row each column has drawn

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
    nh: 0,
    hy: new Int32Array(16), // the hands' heights
    hv: new Int32Array(16),
    lag: new Int32Array(16), // how many steps each hand runs behind
    ph: new Int32Array(16), // each hand's own phase
    phi: 0, // how far the cloth has turned, 65536ths
    spin: 0, // and how fast, 65536ths a step
    air: 0, // the air under the cloth, mean height, 1024ths of a cell
    flow: 0,
    sig: 256, // how far the rim is drawn in, 256ths
    move: 0,
    mstep: 0,
    mlen: 0,
    mpar: 0,
    mdir: 1,
    lastMush: -100000,
    clock: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const handsOf = (st) => 3 + (((st.k1 + 4096) * 10 + 4096) >> 13);
const liftOf = (st) => 2048 + st.k2 * 3; // 1024ths of a cell

function setHands(st) {
  const n = handsOf(st);
  if (n === st.nh) return;
  // the new hands take the rim's height where they stand
  const old = st.nh;
  const ys = new Int32Array(16);
  for (let a = 0; a < n; a++) {
    if (old === 0) ys[a] = H0;
    else {
      const u = Math.trunc((a * old * 65536) / n);
      const a0 = u >> 16;
      const f = u & 65535;
      ys[a] = st.hy[a0] + (((st.hy[(a0 + 1) % old] - st.hy[a0]) * (f >> 4)) >> 12);
    }
  }
  for (let a = 0; a < 16; a++) {
    st.hy[a] = a < n ? ys[a] : 0;
    st.hv[a] = 0;
  }
  st.nh = n;
}

// the next thing the hands do
const REST = 0;
const SWELL = 1;
const WAVE = 2;
const MUSH = 3;
const CHOP = 4;
const TURN = 5;
function choose(st, forced) {
  let m = forced;
  if (m < 0) {
    const r = rndInt(st, 100);
    m = r < 18 ? REST : r < 50 ? SWELL : r < 66 ? WAVE : r < 80 ? MUSH : r < 90 ? CHOP : TURN;
    if (m === MUSH && st.clock - st.lastMush < 1800) m = SWELL;
    if (m === st.move && m !== SWELL) m = SWELL;
  }
  st.move = m;
  st.mstep = 0;
  if (m === REST) st.mlen = 90 + rndInt(st, 150);
  else if (m === SWELL) {
    st.mpar = rndInt(st, 3); // 0 slow down, 1 even, 2 fast down
    st.mlen = 160 + rndInt(st, 60);
  } else if (m === WAVE) {
    st.mpar = 2 + rndInt(st, 2);
    st.mdir = rndInt(st, 2) ? 1 : -1;
    st.mlen = 360 + rndInt(st, 180);
  } else if (m === MUSH) {
    st.mlen = 86 + 480 + rndInt(st, 360) + 90;
    st.mpar = st.mlen - 90;
    st.lastMush = st.clock;
  } else if (m === CHOP) st.mlen = 120 + rndInt(st, 120);
  else {
    st.mlen = 240 + rndInt(st, 240);
    st.mdir = rndInt(st, 2) ? 1 : -1;
  }
  for (let a = 0; a < 16; a++) {
    st.lag[a] = rndInt(st, m === WAVE ? 4 : 12);
    st.ph[a] = rndInt(st, 4096);
  }
}

// where hand a aims, 1024ths of a cell
function target(st, a) {
  const L = liftOf(st);
  const p = st.mstep - st.lag[a];
  const m = st.move;
  if (m === SWELL) {
    const up = 40;
    const hold = 50;
    const down = st.mpar === 0 ? 70 : st.mpar === 1 ? 44 : 22;
    if (p < 0) return H0;
    if (p < up) return H0 + ((L * SMO[Math.trunc((p * 256) / up)]) >> 8);
    if (p < up + hold) return H0 + L;
    if (p < up + hold + down) return H0 + ((L * (256 - SMO[Math.trunc(((p - up - hold) * 256) / down)])) >> 8);
    return H0;
  }
  if (m === WAVE) {
    const ph = Math.trunc((st.mstep * st.mpar * 4096) / st.mlen) * st.mdir - Math.trunc((a * 4096) / st.nh);
    const c = (SIN[(ph + 1024) & 4095] + 16384) >> 1; // Q14, 0 to 1
    let env = 256;
    if (st.mstep < 50) env = SMO[Math.trunc((st.mstep * 256) / 50)];
    else if (st.mstep > st.mlen - 50) env = SMO[Math.trunc(((st.mlen - st.mstep) * 256) / 50)];
    return H0 + ((((L * 3) >> 2) * ((c * env) >> 8)) >> 14);
  }
  if (m === MUSH) {
    const up = 44;
    const hold = 20;
    const down = 22;
    const Lm = (L * 5) >> 2;
    if (p < 0) return H0;
    if (p < up) return H0 + ((Lm * SMO[Math.trunc((p * 256) / up)]) >> 8);
    if (p < up + hold) return H0 + Lm;
    const pd = p - up - hold;
    if (pd < down) return H0 + Lm - (((H0 + Lm - 64) * SMO[Math.trunc((pd * 256) / down)]) >> 8);
    if (st.mstep < st.mpar) return 64;
    return 64 + (((H0 - 64) * SMO[Math.trunc(((st.mstep - st.mpar) * 256) / 90)]) >> 8);
  }
  if (m === CHOP) {
    let env = 256;
    if (st.mstep < 30) env = SMO[Math.trunc((st.mstep * 256) / 30)];
    else if (st.mstep > st.mlen - 30) env = SMO[Math.trunc(((st.mlen - st.mstep) * 256) / 30)];
    const s = SIN[(st.mstep * 171 + st.ph[a]) & 4095];
    return H0 + 512 + ((((s * 1800) >> 14) * env) >> 8);
  }
  if (m === TURN) {
    let env = 256;
    if (st.mstep < 60) env = SMO[Math.trunc((st.mstep * 256) / 60)];
    else if (st.mstep > st.mlen - 60) env = SMO[Math.trunc(((st.mlen - st.mstep) * 256) / 60)];
    const s = SIN[(st.mstep * 140 + st.ph[a]) & 4095];
    return H0 + ((((L >> 2) + ((s * 420) >> 14)) * env) >> 8);
  }
  // rest: breathing a little
  return H0 + ((SIN[(st.clock * 23 + st.ph[a]) & 4095] * 260) >> 14);
}

function step(st) {
  st.clock++;
  st.mstep++;
  if (st.mstep >= st.mlen) choose(st, -1);
  setHands(st);
  const n = st.nh;
  // the hands
  for (let a = 0; a < n; a++) {
    const tg = target(st, a);
    st.hv[a] += ((tg - st.hy[a]) * 14 - st.hv[a] * 112) >> 8;
    st.hy[a] += st.hv[a];
    if (st.hy[a] < 0) st.hy[a] = 0;
  }
  // the turn: walking round, or a slow shuffle
  let want = 0;
  if (st.move === TURN) {
    let env = 256;
    if (st.mstep < 60) env = SMO[Math.trunc((st.mstep * 256) / 60)];
    else if (st.mstep > st.mlen - 60) env = SMO[Math.trunc(((st.mlen - st.mstep) * 256) / 60)];
    want = (st.mdir * 40 * env) >> 8;
  } else want = (SIN[(st.clock * 3) & 4095] * 5) >> 14;
  st.spin += (want - st.spin) >> 4;
  st.phi = (st.phi + st.spin) & 65535;
  // the rim from the hands, hanging between them
  const slack = st.k3 + 4096; // 0 to 8192
  const droop = Math.trunc((15006 * (4 + ((slack * 5) >> 13))) / (n * n)); // 1024ths of a cell at mid span
  let rimSum = 0;
  for (const k of RIMS) {
    const u = (((RIMANG[k] - st.phi) & 65535) * n) >>> 0;
    const a0 = u >>> 16;
    const f = u & 65535;
    const a1 = a0 + 1 >= n ? 0 : a0 + 1;
    let y = st.hy[a0] + (((st.hy[a1] - st.hy[a0]) * (f >> 4)) >> 12);
    y -= (droop * SIN[f >> 5]) >> 14;
    if (y < 0) y = 0;
    HT[k] = y;
    VL[k] = 0;
    rimSum += y;
  }
  const rimMean = Math.trunc(rimSum / RIMS.length);
  // the air: through the gap under the rim with some momentum, and slowly through the weave
  let vol = rimSum;
  for (const k of INS) vol += HT[k];
  const mean = Math.trunc(vol / NIN);
  const gap = rimMean > 3072 ? 3072 : rimMean;
  const open = (gap * 3800) >> 12; // 65536ths a step
  st.flow = ((st.flow * 236) >> 8) + (((mean - st.air) * open) >> 16);
  st.air += st.flow;
  // pressed air seeps out through the weave
  if (st.air > mean) st.air -= (st.air - mean) >> 9;
  if (st.air < 0) st.air = 0;
  let press = ((st.air - mean) * 90) >> 10;
  if (press < -40) press = -40;
  if (press > 60) press = 60;
  // the cloth, two half steps a step
  const c2 = 77 - ((slack * 46) >> 13);
  const fall = ((9 + ((slack * 6) >> 13)) >> 1) - (press >> 1);
  for (let sub = 0; sub < 2; sub++) {
    for (const k of INS) {
      const lap = HT[k - 1] + HT[k + 1] + HT[k - N] + HT[k + N] - 4 * HT[k];
      const v = VL[k] + ((lap * c2) >> 8) - fall;
      VL[k] = (v * 252) >> 8;
    }
    // the cloth's stiffness against bending: neighbouring speeds share, so rings closing on the middle do not spike it
    for (const k of INS) TV[k] = VL[k - 1] + VL[k + 1] + VL[k - N] + VL[k + N] - 4 * VL[k];
    for (const k of INS) VL[k] += (TV[k] * 22) >> 8;
    for (const k of INS) {
      let h = HT[k] + VL[k];
      if (h < 0) {
        h = 0;
        VL[k] = 0;
      } else if (h > HMAX) {
        h = HMAX;
        VL[k] = 0;
      }
      HT[k] = h;
    }
  }
  for (const k of OUTS) HT[k] = HT[NEAR[k]];
  // the cloth does not stretch: the farther the middle stands from the rim, the more the rim is drawn in
  let b = HT[C * N + C] - rimMean;
  if (b < 0) b = -b;
  let q = Math.trunc((b * 256) / RGQ);
  if (q > 210) q = 210;
  const sg = isqrt(65536 - q * q);
  st.sig += (sg - st.sig) >> 3;
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.phi = next(st) & 65535;
  HT.fill(H0 - 2048);
  VL.fill(0);
  st.air = H0 - 2048;
  st.flow = 0;
  setHands(st);
  choose(st, REST);
  st.mlen = PRE + 20;
  for (let k = 0; k < PRE; k++) step(st);
  choose(st, SWELL);
  st.mpar = 2;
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

function palette(st) {
  const p = st.k4;
  for (let i = 0; i < G * 3; i++) {
    let c;
    if (p < 0) {
      const w = p + 4096; // 0 silk .. 4096 play
      c = PAL_SILK[i] + (((PAL_PLAY[i] - PAL_SILK[i]) * w) >> 12);
    } else c = PAL_PLAY[i] + (((PAL_WHEEL[i] - PAL_PLAY[i]) * p) >> 12);
    GC[i] = c;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  palette(st);
  const sig = st.sig;
  const invSig = Math.trunc(65536 / sig); // 256ths
  const ss = (S8 * sig) >> 8; // LEDs a cell across, 256ths
  const kz = (ss * SINE) >> 8; // LEDs down a cell toward us, 256ths
  // the light on every cell from its slope, the slope widened by the drawn-in rim
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const xl = i > 0 ? HT[k - 1] : HT[k];
      const xr = i < N - 1 ? HT[k + 1] : HT[k];
      const zu = j > 0 ? HT[k - N] : HT[k];
      const zd = j < N - 1 ? HT[k + N] : HT[k];
      let gx = ((((xr - xl) >> 1) * invSig) >> 8 >> 7) + 32;
      let gz = ((((zd - zu) >> 1) * invSig) >> 8 >> 7) + 32;
      if (gx < 0) gx = 0;
      if (gx > 63) gx = 63;
      if (gz < 0) gz = 0;
      if (gz > 63) gz = 63;
      SH[k] = SHD[gz * 64 + gx];
      SP[k] = SHS[gz * 64 + gx];
    }
  }
  const phiG = st.phi;
  const rim4 = (RGQ * ss) >> 14; // the rim's distance across, 16ths of an LED
  for (let x = 0; x < W; x++) {
    const xo = ((x << 1) + 1 - W) << 9; // 1024ths of an LED from the middle
    const xm = Math.trunc((xo * 256) / ss); // 1024ths of a cell on the cloth
    let top = H;
    if (xm > -RGQ && xm < RGQ) {
      const zr = isqrt(RGQ * RGQ - xm * xm);
      const gx = xm + (C << 10);
      const i0 = gx >> 10;
      const fx = gx & 1023;
      const mi = gx >> 9;
      let first = true;
      for (let zm = zr; zm >= -zr; zm -= 256) {
        const gz = zm + (C << 10);
        const j0 = gz >> 10;
        const fz = gz & 1023;
        const k = j0 * N + i0;
        const r0 = (HT[k] * (1024 - fx) + HT[k + 1] * fx) >> 10;
        const r1 = (HT[k + N] * (1024 - fx) + HT[k + N + 1] * fx) >> 10;
        const h = (r0 * (1024 - fz) + r1 * fz) >> 10;
        const d0 = SH[k] * (1024 - fx) + SH[k + 1] * fx;
        const d1 = SH[k + N] * (1024 - fx) + SH[k + N + 1] * fx;
        const dif = (d0 * (1024 - fz) + d1 * fz) >> 20;
        const s0 = SP[k] * (1024 - fx) + SP[k + 1] * fx;
        const s1 = SP[k + N] * (1024 - fx) + SP[k + N + 1] * fx;
        const spc = (s0 * (1024 - fz) + s1 * fz) >> 20;
        const sy = (CY8 + ((zm * kz) >> 10) - ((h * KY) >> 10)) >> 8;
        const pm = (gz >> 9) * NM + mi;
        const rq = RAD[pm];
        let cr;
        let cg;
        let cb;
        if (rq < 9) {
          // the vent in the middle
          cr = 10;
          cg = 10;
          cb = 14;
        } else {
          const u = (((ANG[pm] - phiG) & 65535) * G) >>> 0;
          const g = (u >>> 16) % G;
          const fr = u & 65535;
          const th = SEAMT[rq];
          let lum = 92 + ((dif * 186) >> 8);
          if (fr < th || fr > 65535 - th) lum = (lum * 150) >> 8;
          if (rq >= 150) lum = (lum * 218) >> 8;
          cr = ((GC[g * 3] * lum) >> 8) + ((spc * 170) >> 8);
          cg = ((GC[g * 3 + 1] * lum) >> 8) + ((spc * 170) >> 8);
          cb = ((GC[g * 3 + 2] * lum) >> 8) + ((spc * 176) >> 8);
          if (cr > 255) cr = 255;
          if (cg > 255) cg = 255;
          if (cb > 255) cb = 255;
        }
        if (first) {
          first = false;
          // under the front rim: the floor, lit through the cloth
          const yg = (CY8 + ((zm * kz) >> 10)) >> 8;
          for (let y = sy + 1 < 0 ? 0 : sy + 1; y <= yg && y < H; y++) {
            const zf = Math.trunc((((y << 8) + 128 - CY8) << 10) / kz); // 1024ths of a cell on the cloth
            const gzf = zf + (C << 10);
            let rr = 10;
            let gg = 11;
            let bb = 16;
            if (gzf > 0 && gzf < (N - 1) << 10) {
              const pf = (gzf >> 9) * NM + mi;
              if (RAD[pf] >= 9 && RAD[pf] < 156) {
                const uf = (((ANG[pf] - phiG) & 65535) * G) >>> 0;
                const gf = (uf >>> 16) % G;
                rr += (GC[gf * 3] * 46) >> 8;
                gg += (GC[gf * 3 + 1] * 46) >> 8;
                bb += (GC[gf * 3 + 2] * 46) >> 8;
              }
            }
            display.setPixel(x, y, rr, gg, bb);
          }
          if (sy >= 0 && sy < H) display.setPixel(x, sy, cr, cg, cb);
          top = sy;
          continue;
        }
        if (sy < top) {
          for (let y = sy < 0 ? 0 : sy; y < top && y < H; y++) display.setPixel(x, y, cr, cg, cb);
          top = sy;
        }
      }
      // the floor in front of the cloth
      const yf = ((CY8 + ((zr * kz) >> 10)) >> 8) + 1;
      for (let y = yf; y < H; y++) floor(display, x, y, rim4);
    } else {
      for (let y = top; y < H; y++) floor(display, x, y, rim4);
    }
    TOP[x] = top;
    // behind the cloth
    for (let y = 0; y < top && y < H; y++) floor(display, x, y, rim4);
  }
  // the loops the hands hold
  const n = st.nh;
  for (let a = 0; a < n; a++) {
    const ang = (st.phi + Math.trunc((a * 65536) / n)) & 65535;
    const xw = (cosA(ang) * ((RGQ * ss) >> 10)) >> 14; // 256ths of an LED
    const zw = (sinA(ang) * RGQ) >> 14; // 1024ths of a cell
    const hx = ((W << 7) + xw) >> 8;
    const hy = (CY8 + ((zw * kz) >> 10) - ((st.hy[a] * KY) >> 10)) >> 8;
    for (let dy = -1; dy <= 0; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        const px = hx + dx;
        const py = hy + dy;
        if (px < 0 || px >= W || py < 0 || py >= H) continue;
        if (zw < 0 && py > TOP[px]) continue;
        display.setPixel(px, py, 236, 230, 214);
      }
    }
  }
}

// the floor: dark, a little lighter round the cloth and darker just outside its rim
function floor(display, x, y, rim4) {
  const d = FD[y * W + x];
  let l = 0;
  if (d < rim4 * 2) l = 26 - Math.trunc((d * 13) / rim4);
  const near = d - rim4;
  if (near > 0 && near < 64) l -= 8 - (near >> 3);
  if (l < 0) l = 0;
  display.setPixel(x, y, 10 + l, 11 + l, 16 + l);
}
