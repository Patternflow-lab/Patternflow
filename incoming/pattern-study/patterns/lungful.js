// ===== Patternflow pattern =====
// Title:   Lungful
// Family:  billow
// Idea:    A round play parachute lies on a lawn under passing clouds, held at its rim by hands that lift it and bring it down: lifted together it draws air under it and swells into a dome that rises past the hands, lifted one after another it runs a swell round its edge, and brought down fast to the grass it shuts the air in and stands as a dome that sinks as the air seeps out through the weave.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the play parachute, its swell and its "mushroom", where the cloth is brought down to the floor behind a lift and the trapped air holds it up; original code, pattern round 480.
// Round:   480
// ===============================
// @matrix 64x128
// @knobs Hands=-1..1, Lift=0..4, Slack=-1..1, Palette=-1..1
//
// Knob 1: Hands. How many hands hold the rim, two at -1, eight at the opening and fourteen at 1. The handles are sewn on at the seams, so there is a gore between each two hands: two hands hold a sheet of two halves, fourteen a striped wheel. Few hands hold it at points and the rim hangs in deep loops between them; many hold it nearly round.
// Knob 2: Lift. How high the hands lift: at 0 they barely leave the waist and the cloth only ripples; at the opening they reach over the head; at 4 they throw it as high as they can and the domes stand tall.
// Knob 3: Slack. How tightly the circle holds it. At -1 they lean back: the cloth is taut and at its full width, quick to ripple, and holds a low dome. At the opening the rim hangs a little between the hands. At 1 they stand in, the rim hangs down to the grass between the hands and the loose cloth holds a taller dome.
// Knob 4: Palette. The gores and the ground under them. At -1 ivory and coral silk on sand; at the opening eight play colours (red, blue, yellow, purple, green, pink, orange, teal) on a lawn; at 1 a wheel of hues on dry summer grass.
//
// What the picture is. A round cloth of coloured gores lies on a lawn in the sun, seen from above and in front, with the shadows of clouds drifting over both. Its rim is held by hands we do not see; only the cream loops they hold show, one at each seam. The hands keep doing something: they rest at the waist, lift together and bring it down, lift one after another so a swell runs round the rim, shake it into quick ripples, or walk round and turn the cloth, and all the while the circle shuffles slowly round one way, a turn in eight minutes. Now and then they lift it high and bring the rim down to the grass fast, and the air they shut under it holds a dome that sinks over a few seconds. The sun is low behind us, so the cloth throws its shadow back onto the lawn, and where the rim is lifted the lawn shows under it.
// The model. The cloth is a grid of 41 by 41 cells, the disc of radius 19.5 cells inside it, a membrane with tension, some stiffness against bending and weight, whose rim cells are set from the hands and hang between them. The air under it is one number, the mean height it fills, which flows in and out through the gap under the rim with some momentum, is drawn in behind a rising rim, and seeps out through the weave when it is pressed; where the cloth holds less than the air the air pushes every cell up, and where it holds more it pulls them down. A dome stands at most about three quarters of the cloth's radius above the rim, less taut and more slack, and air past that blows out under the rim. The cloth cannot stretch, so when the middle stands far above or below the rim the rim is drawn in. The picture is drawn a column at a time from the front of the cloth to the back, each sample lifted by its height, so the near parts hide the far ones. The clouds' shade is value noise in two layers, carried by a wind that wanders a little about its heading.
// What is not exact. The cloth stretches in the grid and only the rim is drawn in, so a dome is a paraboloid where a real cloth makes a rounder cap; there are no folds, the hands do not move in or out of their own accord, and the cloth's shadow falls straight back whatever the hour.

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
const HMAX = 78 << 10;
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
const INA = Int32Array.from(INS);
// the cells the picture reads a light from, row by row: within a cell and a half of the cloth's edge
const RLO = new Int32Array(N).fill(N);
const RHI = new Int32Array(N).fill(-1);
for (let j = 1; j < N - 1; j++) {
  for (let i = 1; i < N - 1; i++) {
    if ((i - C) * (i - C) + (j - C) * (j - C) > 441) continue;
    if (i < RLO[j]) RLO[j] = i;
    if (i > RHI[j]) RHI[j] = i;
  }
}
const NI = INA.length;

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

// the sun: low, behind us and well to the left; diffuse and sheen by the slope across and toward us, 64 x 64 at 1/8 of a cell a cell, Q10 vectors
const SHD = new Uint8Array(4096);
const SHS = new Uint8Array(4096);
const TS = 343; // how far back a cell of height throws its shadow, 256ths (the sun's depth over its height)
{
  const LX = -563;
  const LY = 512;
  const LZ = 686;
  const HX = -294;
  const HY = 621;
  const HZ = 760;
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

// the ground in sun and in full shade: sand under the silk, a lawn under the play colours, dry summer grass under the wheel
const GND_SAND = [100, 88, 60, 34, 34, 40];
const GND_LAWN = [42, 70, 28, 12, 22, 22];
const GND_DRY = [76, 70, 30, 24, 26, 22];
const GD = new Int32Array(6);
const LAWN = new Int32Array(64 * 3); // this frame's ground from full sun to full shade, by the shade in quarters

// the clouds' shadows: two layers of value noise drifting with the wind, read at the corners of 8 x 8 LED blocks
const CW = 9;
const CHT = 17;
const CG = new Int32Array(CW * CHT);
const CS = new Int32Array(CHT); // this column's shade at the blocks' rows, 64ths
const ZF = new Int32Array(H); // how far back each row's patch of lawn lies, 1024ths of a cell
function hsh(i, j, sd) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + sd) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 255;
}
// value noise at (u, v), 256ths of an LED, on a lattice 2^sh apart, 0 to 255
function vnoise(u, v, sh, sd) {
  const i = u >> sh;
  const j = v >> sh;
  const fu = SMO[(u >> (sh - 8)) & 255];
  const fv = SMO[(v >> (sh - 8)) & 255];
  const h00 = hsh(i & 1023, j & 1023, sd);
  const h10 = hsh((i + 1) & 1023, j & 1023, sd);
  const h01 = hsh(i & 1023, (j + 1) & 1023, sd);
  const h11 = hsh((i + 1) & 1023, (j + 1) & 1023, sd);
  const a = (h00 << 8) + (h10 - h00) * fu;
  const b = (h01 << 8) + (h11 - h01) * fu;
  return ((a << 8) + (b - a) * fv) >> 16;
}

// the gores' colours: silk, the classic four, and the wheel
const PAL_SILK = [214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112];
const PAL_PLAY = [226, 48, 40, 36, 92, 224, 240, 190, 36, 128, 58, 196, 44, 168, 70, 236, 92, 150, 244, 124, 30, 30, 168, 178];
const PAL_WHEEL = [232, 46, 52, 240, 128, 30, 232, 214, 40, 70, 196, 60, 30, 186, 172, 40, 96, 230, 132, 60, 222, 220, 50, 164];
const GC = new Int32Array(G * 3);

// the cloth
let HT = new Int32Array(NN); // height, 1024ths of a cell
let HN = new Int32Array(NN); // and the next half step's
let VL = new Int32Array(NN); // speed, 1024ths of a cell a step
let VN = new Int32Array(NN); // and the next half step's
const SH = new Int32Array(NN); // this frame's diffuse
const SP = new Int32Array(NN); // and sheen
const TOP = new Int32Array(W); // the highest row each column has drawn
const HC = new Int32Array(N); // this column's heights down the cloth's rows
const DC = new Int32Array(N); // its light, 1024ths
const PC = new Int32Array(N); // and its sheen
const QC = new Int32Array(H); // the clouds' shade down this column, 0 sun to 255 shade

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
    wdir: 1, // which way the circle walks round
    pf: 0, // and how far toward its next 65536th, 256ths
    air: 0, // the air under the cloth, mean height, 1024ths of a cell
    vin: 0, // the inside cells' heights, summed
    flow: 0,
    prm: -1, // the rim's mean height a step ago
    sig: 256, // how far the rim is drawn in, 256ths
    move: 0,
    mstep: 0,
    mlen: 0,
    mpar: 0,
    mdir: 1,
    lastMush: -100000,
    clock: 0,
    wd: 0, // the wind's heading, 65536ths of a turn
    oaU: 0, // the two cloud layers' drift, 16ths of 256ths of an LED
    oaV: 0,
    obU: 0,
    obV: 0,
    cs: 0, // the clouds' seed
    cgAt: -1, // the step count, in fours, the clouds' corners were last worked out at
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

const handsOf = (st) => 2 + (((st.k1 + 4096) * 12 + 4096) >> 13);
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
    st.mdir = st.wdir;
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
    const hold = st.mpar === 3 ? 150 : 50; // the first lift is held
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
  }
  st.spin += (want - st.spin) >> 4;
  // and all the while the circle shuffles round one way, a turn in eight minutes
  st.pf += 582;
  st.phi = (st.phi + st.spin + st.wdir * (st.pf >> 8)) & 65535;
  st.pf &= 255;
  // the wind, wandering a little about its heading, carries the clouds over
  const wd = st.wd + ((SIN[st.clock & 4095] * 6000) >> 14);
  st.oaU = (st.oaU + ((cosA(wd) * 240) >> 14)) & 0x7ffffff;
  st.oaV = (st.oaV + ((sinA(wd) * 240) >> 14)) & 0x7ffffff;
  st.obU = (st.obU + ((cosA(wd + 12000) * 300) >> 14)) & 0x7ffffff;
  st.obV = (st.obV + ((sinA(wd + 12000) * 300) >> 14)) & 0x7ffffff;
  // the rim from the hands, hanging between them
  const slack = st.k3 + 4096; // 0 to 8192
  // a slack circle lets the cloth hang between the hands, down to the grass at the end of the knob
  const droop = Math.trunc((15006 * (2 + ((((slack * slack) >> 13) * 80) >> 13))) / (n * n)); // 1024ths of a cell at mid span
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
    HN[k] = y;
    VL[k] = 0;
    rimSum += y;
  }
  const rimMean = Math.trunc(rimSum / RIMS.length);
  // the air: through the gap under the rim with some momentum, and slowly through the weave
  const vol = rimSum + st.vin;
  const mean = Math.trunc(vol / NIN);
  // the gap under the rim lets air through, more the higher the rim, and none once the rim is on the grass
  const gap = rimMean > 8192 ? 8192 : rimMean;
  const open = (gap * 700) >> 12; // 65536ths a step
  // a rim going up draws air in behind it, more than the room it makes
  const rise = st.prm < 0 ? 0 : rimMean - st.prm;
  st.prm = rimMean;
  st.flow = ((((st.flow * 208) >> 8) * (gap >> 1)) >> 12) + (((mean - st.air) * open) >> 16) + (rise > 0 ? (rise * 90) >> 8 : 0);
  st.air += st.flow;
  let press = ((st.air - mean) * 110) >> 10;
  if (press < -40) press = -40;
  if (press > 240) press = 240;
  // pressed air seeps out through the weave
  if (press > 0) st.air -= press >> 1;
  if (st.air < 0) st.air = 0;
  // the cloth holds a dome about three quarters of its radius above the rim, less held taut and more let slack,
  // and the air past that blows out under the rim
  const am = rimMean + 5120 + ((slack * 6144) >> 13);
  if (st.air > am) st.air = am;
  // the cloth, two half steps a step
  const c2 = 77 - ((slack * 46) >> 13);
  const fall = ((9 + ((slack * 6) >> 13)) >> 1) - (press >> 1);
  for (let sub = 0; sub < 2; sub++) {
    let vin = 0;
    for (let q = 0; q < NI; q++) {
      const k = INA[q];
      const hk = HT[k];
      const vk = VL[k];
      const lap = HT[k - 1] + HT[k + 1] + HT[k - N] + HT[k + N] - 4 * hk;
      // the cloth's stiffness against bending: neighbouring speeds share, so rings closing on the middle do not spike it
      const sp = VL[k - 1] + VL[k + 1] + VL[k - N] + VL[k + N] - 4 * vk;
      let v = vk + ((lap * c2) >> 8) - fall;
      v = ((v * 252) >> 8) + ((sp * 22) >> 8);
      let h = hk + v;
      if (h < 0) {
        h = 0;
        v = 0;
      } else if (h > HMAX) {
        h = HMAX;
        v = 0;
      }
      VN[k] = v;
      HN[k] = h;
      vin += h;
    }
    st.vin = vin;
    const tv = VL;
    VL = VN;
    VN = tv;
    const th = HT;
    HT = HN;
    HN = th;
  }
  // the cloth does not stretch: the farther the middle stands from the rim, the more the rim is drawn in
  let b = HT[C * N + C] - rimMean;
  if (b < 0) b = -b;
  let q = Math.trunc((b * 256) / RGQ);
  if (q > 210) q = 210;
  const sg = isqrt(65536 - q * q);
  // and the slacker the circle, the further in toward the middle the hands stand
  const sm = 256 - ((slack * 40) >> 13);
  st.sig += ((sg < sm ? sg : sm) - st.sig) >> 3;
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.phi = next(st) & 65535;
  st.wd = next(st) & 65535;
  st.oaU = next(st) & 0x7ffffff;
  st.oaV = next(st) & 0x7ffffff;
  st.obU = next(st) & 0x7ffffff;
  st.obV = next(st) & 0x7ffffff;
  st.cs = next(st) | 0;
  st.wdir = next(st) & 1 ? 1 : -1;
  HT.fill(H0 - 2048);
  HN.fill(H0 - 2048);
  SH.fill(SHD[2080]);
  SP.fill(SHS[2080]);
  VL.fill(0);
  VN.fill(0);
  st.vin = NI * (H0 - 2048);
  st.air = H0 - 2048;
  st.flow = 0;
  st.prm = -1;
  st.cgAt = -1;
  setHands(st);
  choose(st, REST);
  st.mlen = PRE + 20;
  for (let k = 0; k < PRE; k++) step(st);
  choose(st, SWELL);
  st.mpar = 3;
  st.mstep = -50;
  st.mlen = 300;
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
  for (let i = 0; i < 6; i++) GD[i] = p < 0 ? GND_SAND[i] + (((GND_LAWN[i] - GND_SAND[i]) * (p + 4096)) >> 12) : GND_LAWN[i] + (((GND_DRY[i] - GND_LAWN[i]) * p) >> 12);
  for (let i = 0; i < 64; i++) for (let c = 0; c < 3; c++) LAWN[i * 3 + c] = GD[c] + (((GD[3 + c] - GD[c]) * i) >> 6);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  palette(st);
  // outside the cloth, each cell copies the nearest rim cell, for the light and the edge
  for (const k of OUTS) HT[k] = HT[NEAR[k]];
  const sig = st.sig;
  const invSig = Math.trunc(65536 / sig); // 256ths
  const ss = (S8 * sig) >> 8; // LEDs a cell across, 256ths
  const kz = (ss * SINE) >> 8; // LEDs down a cell toward us, 256ths
  // the light on every cell from its slope, the slope widened by the drawn-in rim
  for (let j = 1; j < N - 1; j++) {
    for (let i = RLO[j]; i <= RHI[j]; i++) {
      const k = j * N + i;
      let gx = ((((HT[k + 1] - HT[k - 1]) >> 1) * invSig) >> 8 >> 7) + 32;
      let gz = ((((HT[k + N] - HT[k - N]) >> 1) * invSig) >> 8 >> 7) + 32;
      if (gx < 0) gx = 0;
      if (gx > 63) gx = 63;
      if (gz < 0) gz = 0;
      if (gz > 63) gz = 63;
      SH[k] = SHD[gz * 64 + gx];
      SP[k] = SHS[gz * 64 + gx];
    }
  }
  // the clouds' shade at the corners of the blocks, every fourth step, then on every LED
  let gy0 = 0;
  if (st.clock >> 2 !== st.cgAt) st.cgAt = st.clock >> 2;
  else gy0 = CHT;
  for (let gy = gy0; gy < CHT; gy++) {
    const v = gy * 3102; // eight rows of lawn, stretched back by the view
    for (let gx = 0; gx < CW; gx++) {
      const u = gx << 11;
      const na = vnoise((u + (st.oaU >> 4)) & 0x7fffff, (v + (st.oaV >> 4)) & 0x7fffff, 13, st.cs);
      const nb = vnoise((u + (st.obU >> 4)) & 0x7fffff, (v + (st.obV >> 4)) & 0x7fffff, 12, st.cs ^ 0x5bd1e995);
      let c = (((na * 170 + nb * 86) >> 8) - 124) * 6;
      if (c < 0) c = 0;
      if (c > 255) c = 255;
      CG[gy * CW + gx] = c;
    }
  }
  for (let y = 0; y < H; y++) ZF[y] = Math.trunc((((y << 8) + 128 - CY8) << 10) / kz);
  const phiG = st.phi;
  const ng = st.nh; // a gore between each two hands: the handles are sewn on at the seams
  for (let x = 0; x < W; x++) {
    const xo = ((x << 1) + 1 - W) << 9; // 1024ths of an LED from the middle
    const xm = Math.trunc((xo * 256) / ss); // 1024ths of a cell on the cloth
    // the clouds' shade down this column, 0 sun to 255 shade, at the blocks' rows
    const bx = x >> 3;
    const px = x & 7;
    for (let gy = 0; gy < CHT; gy++) CS[gy] = (CG[gy * CW + bx] << 3) + (CG[gy * CW + bx + 1] - CG[gy * CW + bx]) * px;
    for (let b = 0; b < 16; b++) {
      const d = CS[b + 1] - CS[b];
      let s = CS[b] << 3;
      for (let y = b << 3; y < (b << 3) + 8; y++, s += d) QC[y] = s >> 6;
    }
    let top = H;
    let zs0 = 1 << 30; // the cloth's shadow on the lawn behind it, from zs0 to zs1
    let zs1 = -(1 << 30);
    let under = H; // the first row below the cloth, where the lawn under its front rim shows
    if (xm > -RGQ && xm < RGQ) {
      const zr = isqrt(RGQ * RGQ - xm * xm);
      const gx = xm + (C << 10);
      const i0 = gx >> 10;
      const fx = gx & 1023;
      const mi = gx >> 9;
      const jlo = ((C << 10) - zr) >> 10;
      const jhi = (((C << 10) + zr) >> 10) + 1;
      for (let j = jlo; j <= jhi; j++) {
        const k = j * N + i0;
        HC[j] = (HT[k] * (1024 - fx) + HT[k + 1] * fx) >> 10;
        DC[j] = SH[k] * (1024 - fx) + SH[k + 1] * fx;
        PC[j] = SP[k] * (1024 - fx) + SP[k + 1] * fx;
      }
      let first = true;
      for (let zm = zr; zm >= -zr; zm -= 768) {
        const gz = zm + (C << 10);
        const j0 = gz >> 10;
        const fz = gz & 1023;
        const h = (HC[j0] * (1024 - fz) + HC[j0 + 1] * fz) >> 10;
        const zs = zm - ((h * TS) >> 8);
        if (zs < zs0) zs0 = zs;
        if (zs > zs1) zs1 = zs;
        const sy = (CY8 + ((zm * kz) >> 10) - ((h * KY) >> 10)) >> 8;
        if (!first && sy >= top) continue;
        const dif = (DC[j0] * (1024 - fz) + DC[j0 + 1] * fz) >> 20;
        let spc = (PC[j0] * (1024 - fz) + PC[j0 + 1] * fz) >> 20;
        const pm = (gz >> 9) * NM + mi;
        const rq = RAD[pm];
        const yc = sy < 0 ? 0 : sy >= H ? H - 1 : sy;
        const cl = QC[yc];
        let cr;
        let cg;
        let cb;
        if (rq < 9) {
          // the vent in the middle, the shaded lawn through it
          cr = GD[3];
          cg = GD[4];
          cb = GD[5];
        } else {
          const u = (((ANG[pm] - phiG) & 65535) * ng) >>> 0;
          const g = (u >>> 16) & 7;
          const fr = u & 65535;
          const th = (SEAMT[rq] * ng) >> 3;
          let lum = 130 + ((dif * 220) >> 8);
          if (fr < th || fr > 65535 - th) lum = (lum * 150) >> 8;
          if (rq >= 150) lum = (lum * 218) >> 8;
          lum = (lum * (256 - ((cl * 150) >> 8))) >> 8;
          spc = (spc * (256 - cl)) >> 8;
          cr = ((GC[g * 3] * lum) >> 8) + ((spc * 170) >> 8);
          cg = ((GC[g * 3 + 1] * lum) >> 8) + ((spc * 170) >> 8);
          cb = ((GC[g * 3 + 2] * lum) >> 8) + ((spc * 176) >> 8);
          if (cr > 255) cr = 255;
          if (cg > 255) cg = 255;
          if (cb > 255) cb = 255;
        }
        if (first) {
          first = false;
          if (sy >= 0 && sy < H) display.setPixel(x, sy, cr, cg, cb);
          top = sy;
          under = sy + 1;
          continue;
        }
        for (let y = sy < 0 ? 0 : sy; y < top && y < H; y++) display.setPixel(x, y, cr, cg, cb);
        top = sy;
      }
    } else top = H;
    TOP[x] = top;
    // the lawn round the cloth and under its lifted rim, in the clouds' shade and the cloth's own shadow
    const ta = top < 0 ? 0 : top > H ? H : top;
    const ua = under < 0 ? 0 : under > H ? H : under;
    for (let r = 0; r < 2; r++) {
      const y1 = r ? H : ta;
      for (let y = r ? ua : 0; y < y1; y++) {
        let q = QC[y];
        const z = ZF[y];
        if (z <= zs1) {
          const e = z - zs0 + 2048; // a soft edge two cells wide at its far end
          if (e > 0) {
            const t = e >= 2048 ? 255 : e >> 3;
            if (t > q) q = t;
          }
        }
        q >>= 2;
        display.setPixel(x, y, LAWN[q * 3], LAWN[q * 3 + 1], LAWN[q * 3 + 2]);
      }
    }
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
