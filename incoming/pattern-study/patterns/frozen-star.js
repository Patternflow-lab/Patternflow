// ===== Patternflow pattern =====
// Title:   Frozen Star
// Family:  redshift
// Idea:    Clumps of a cold cloud rain into a spinning black hole seen straight down its axis, and none of them is ever seen to arrive: each one brightens as it falls, then slows at the edge of the lensed horizon, reddens and fades there while the spinning space drags its last light round, and a few seconds later the thin photon ring outside gives back a dim echo of it on the far side.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the frozen star, how matter falling into a black hole looks to a far observer, slowing and reddening at the horizon and never crossing it (J. Robert Oppenheimer and Hartland Snyder, 1939; William Ames and Kip Thorne, 1968); geodesics of the Kerr metric, its horizon's surface gravity and turning (Roy Kerr, 1963; James Bardeen, William Press and Saul Teukolsky, 1972); the inner shadow, the lensed image of the horizon that equatorial gas shows (Andrew Chael, Michael Johnson and Alexandru Lupsasca, 2021); photon ring echoes (Shahar Hadar, Michael Johnson, Alexandru Lupsasca and George Wong, 2021); Andrei Beloborodov's approximation for light bending (2002). All from memory, not checked. Original code, pattern round 464.
// Round:   464
// ===============================
// @matrix 64x128
// @knobs Spin=-1..1, Swirl=0..4, Stream=-1..1, Rain=-1..1
//
// Knob 1: Spin. How fast the hole turns, a = 0.49 (1 + K): 0 at -1, 0.49 at the opening and 0.98 at 1. The faster it turns, the smaller the dark core and the harder the falling gas is dragged round in the hole's own sense. At 0 a stream's last light reddens out in about two seconds near where it stopped; at 0.98 it lasts three times as long and is wound round the core as it goes.
// Knob 2: Swirl. 0 to 4, opening at 2. How much the gas circles as it falls, as a share of the most it can have and still be caught: 0.2 at 0, where the streams run nearly straight into the core, about 0.7 at the opening, where each one curls in on a long bent path, and 0.95 at 4, where they wind round close to the core before they plunge and the gas turning against the hole is swung back the other way.
// Knob 3: Stream. -1 to 1, opening at 0. How the cloud lets its gas go. At -1 short streams of about 80 grains fall from every side, half of them turning each way. At 0 streams of about 170 come from a part of the sky a twelfth of a turn wide that wanders slowly round, three in four turning with the hole. At 1 streams of about 250 come from one place, all turning with the hole, and lie along one another as one bundle.
// Knob 4: Rain. -1 to 1, opening at 0.06. How often a stream is let go: one of the opening's length every 12 s at -1, so the hole often waits with one stream or none, every 1.5 s at the opening, and twice a second at 1, a storm that keeps the rim and the echo ring lit. The wait after a stream is in proportion to its light, so a short one is followed sooner and a big one later.
//
// What the picture is. A black hole at the middle of the black panel, seen from above its pole, 3.5 LEDs to the gravitational radius M. Nothing is drawn but the light of falling gas. Streams of a cold cloud come in from beyond the panel's edges, each let go grain by grain over a few seconds so that its grains follow one another down one path, and spiral inward. The cloud is lumpy: a stream's light rises and falls every 12 to 20 grains, and the knots can be seen running down it and drawing out as they speed up. Far out a stream is faint and orange; it brightens toward pale gold as it falls through 15 to 5 M; then, inside about 3 M, it slows, reddens and fades, and its image stops at the rim of a dark core about 19 LEDs across, the lensed horizon. With the hole turning the last light is dragged round the rim before it goes. Outside, a thin ring about 36 LEDs across, the photon ring, lights up three seconds later on the far side with an arc of light, the echo of the light that skimmed the photon sphere. One stream in eight is big, two and a half times as long and brighter, and the hole and its ring flare as it arrives. Each grain is a box two LEDs wide placed to an eighth of an LED. An LED that would come out below the first step the panel shows is raised to that step when it has at least half of it and left dark when it has less, so the edges the Lab draws are the edges the panel draws.
// The model. Every grain falls on a Kerr geodesic in the equatorial plane from rest far away (energy 1), with its stream's angular momentum L, a share of the largest that is still caught, L = 2 -+ a + 2 sqrt(1 -+ a). Its distance from the horizon r - r+ is kept as a base-2 logarithm s, so that the last approach, where r - r+ falls by half every few M, steps evenly. Tables built from the Kerr equations give, at 105 values of s, how fast s and the angle change per step of the far observer's time u = t - r*: d(r - r+)/du over (r - r+) = -(r - r-) sqrt(R) / (T + (r^2 + a^2) sqrt(R)) and dphi/du = Phi / (T + (r^2 + a^2) sqrt(R)), with R = P^2 - Delta (r^2 + (L - a)^2), P = r^2 + a^2 - a L, T = a (L - a) Delta + (r^2 + a^2) P and Phi = (L - a) Delta + a P. Near the horizon the first tends to minus the surface gravity, (r+ - r-) / (2 (r+^2 + a^2)), which is why a stream freezes, and the second to the horizon's own turning, which is why its last light runs round. The light reaches us straight down the axis, so each grain shows at the radius Beloborodov's approximation gives for light leaving square to the line of sight, b = sqrt(r^2 + 2 r), at the grain's own angle; at r+ that is the edge of the inner shadow. The light's frequency is shifted by g = r^2 Delta / (T + (2 / r) (r^2 + a^2) sqrt(R)), the clock of the far observer against the grain's, its fall away from the light and the light's climb out of the well together; it goes to 0 as Delta does. Each grain gives light growing as (6 / r)^(3/2) as it is squeezed, up to six times its light at 6 M, and its warmth goes as (6 / r)^(3/4); we see both times g. Every four steps the grains inside 8 M, and fewer of them out to 12 M, feed the photon ring: their light is put on the far side of the hole, turned up to 55 degrees further the faster it spins, spread over about fifty degrees of the ring, and shown 3.2 s later, about the time light takes half a turn round the photon sphere.
// What is not exact. 1 M of time is run in 0.2 s, about a hundredth of the real time for the hole at the middle of the Milky Way, so that a fall from 30 M takes about fifteen seconds and the last light lasts two to six. The true dimming of a grain's light goes as g^4, which would leave the rim black well before the streams reach it; g is used so that the reddening and the slowing can be seen. The echo is about a twentieth of the direct light in the real thing and is shown far brighter. The bending of the image ignores the spin; the photon ring's radius, the echo's delay and its extra turn are simple fits in a. The time u counts the climb of light that leaves straight outward. The squeezing, the warmth, the streams, the cloud and its big streams are for the picture.

const W = 64;
const H = 128;
const CX8 = 8064; // the hole, at LED 31.5, 63.5, in 256ths of an LED
const CY8 = 16256;
const SC = 896; // LEDs to the gravitational radius M, 3.5, as Q8
const Q = 16384; // the Kerr tables work in Q14 of M
const TICK = 16667; // microseconds a step, 60 steps a second; a step is 1/12 M of the far observer's time
const PRE = 1800; // steps run before the first frame, 30 s
const NP = 4096; // grains
const NF = 12; // shares of the largest angular momentum that is still caught
const NT = 2 * NF; // tables: each share, turning with the hole and against it
const NS = 105; // the table runs over log2(r - r+) from -8 to +5 in eighths
const S0 = -8 * 65536; // its start, in Q16 of an octave
const SEND = -393216; // a grain is gone at 2^(-6) M from the horizon, when its light is a hundredth of the most
const SLOT = 4; // steps to a slot of the echo's history
const VFAR = 819200; // s - S0 at 2^4.5 M from the horizon: a grain beyond it is off the panel at any spin
const VECHO = 753664; // and at 2^3.5 M, beyond 12 M: it adds nothing to the echo
const NA = 128; // the echo ring's angles
const NH = 64; // slots of history, 4.3 s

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
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of the square root, exact for n below 2^52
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

// 2^(j/8) in Q20 for j = 0..7, by square roots of square roots
const P2 = new Int32Array(8);
{
  const Q20 = 1048576;
  const r2 = isqrt(2 * Q20 * Q20); // 2^(1/2)
  const r4 = isqrt(r2 * Q20); // 2^(1/4)
  const r8 = isqrt(r4 * Q20); // 2^(1/8)
  P2[0] = Q20;
  for (let j = 1; j < 8; j++) P2[j] = Math.floor((P2[j - 1] * r8) / Q20);
}
// r - r+ at each entry of the table, in Q20 of M: 2^(-8) to 2^5
const D20 = new Int32Array(NS);
for (let i = 0; i < NS; i++) {
  const o = (i >> 3) - 8;
  D20[i] = o >= 0 ? P2[i & 7] << o : P2[i & 7] >> -o;
}

// each table's share of the largest angular momentum that is still caught: 0.97 sqrt((2 j + 1) / 24), Q14
const FR = new Int32Array(NF);
for (let j = 0; j < NF; j++) FR[j] = Math.floor((isqrt(Math.floor(((2 * j + 1) * Q * Q) / 24)) * 97) / 100);

// the tone a summed light gives, a soft knee, and the ramp of warmth: deep red through orange and gold to a
// warm white and a cool one where the gas is hottest. Each stop is at full strength; how bright an LED is comes
// from its light alone, and the brightest is held at 210 so the white does not burn out
const TONE = new Uint8Array(4096);
for (let k = 0; k < 4096; k++) TONE[k] = Math.floor((220 * isqrt(Math.floor((65536 * k) / (k + 400)))) / 256);
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const ST = [
    [0, 100, 5, 2],
    [40, 170, 16, 4],
    [80, 228, 52, 8],
    [120, 255, 100, 20],
    [160, 255, 150, 40],
    [200, 255, 198, 84],
    [232, 255, 230, 150],
    [255, 250, 246, 225],
  ];
  for (let k = 0; k < ST.length - 1; k++) {
    const [a, ar, ag, ab] = ST[k];
    const [b, br, bg, bb] = ST[k + 1];
    for (let i = a; i <= b; i++) {
      RR[i] = ar + Math.floor(((br - ar) * (i - a)) / (b - a));
      RG[i] = ag + Math.floor(((bg - ag) * (i - a)) / (b - a));
      RB[i] = ab + Math.floor(((bb - ab) * (i - a)) / (b - a));
    }
  }
}
// the panel shows nothing below 20 on the brightest channel: the least light each colour needs to reach that
const FL = new Uint8Array(256);
for (let c = 0; c < 256; c++) FL[c] = Math.floor((5120 + RR[c] - 1) / RR[c]);

// a grain is a box two LEDs wide centred on it: its share of each of the nine LEDs round it, for its place in
// eighths of an LED, 144 in all
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++) {
  for (let fx = 0; fx < 8; fx++) {
    // the nine LEDs start one LED before the one the grain is on and cover [8 i, 8 i + 8) eighths; the box covers
    // [f, f + 16)
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }
    }
  }
}

// each LED near the hole: its distance from the middle in 256ths of an LED and its angle in 128ths of a turn,
// the nearest of 128 directions
const RING_R = 22; // LEDs
const RLED = [];
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = x * 256 + 128 - CX8;
    const dy = y * 256 + 128 - CY8;
    if (dx * dx + dy * dy > RING_R * RING_R * 65536) continue;
    let best = 0;
    let bd = -Infinity;
    for (let k = 0; k < NA; k++) {
      const d = dx * COS(k * 32) + dy * SIN[k * 32];
      if (d > bd) {
        bd = d;
        best = k;
      }
    }
    RLED.push(y * W + x, isqrt(dx * dx + dy * dy), best);
  }
}
const NRL = RLED.length / 3;
const RB2 = new Int32Array(NA); // one slot of the echo while it is spread
const RL = new Int32Array(RLED);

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
// a draw near a bell curve, standard deviation 4096
function gauss(st) {
  const g = (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) - 8190;
  return (g * 1773) >> 10;
}

function newState() {
  return {
    seed: 1,
    // the grains: log2(r - r+) in Q16, angle in 2^32 of a turn, table, light (0-255), -1 when gone
    gs: new Int32Array(NP),
    gp: new Uint32Array(NP),
    gt: new Uint8Array(NP),
    gw: new Int16Array(NP).fill(-1),
    gd: new Uint16Array(NP), // steps before the grain is let go
    gnx: 0,
    // the tables, and the spin each was built for
    ds: new Int32Array(NT * NS), // change of s a step, Q16 of an octave
    dp: new Int32Array(NT * NS), // turn a step, 2^32 of a turn
    bb: new Int32Array(NT * NS), // radius of the image, 256ths of an LED
    lb: new Int32Array(NT * NS), // light, Q14
    l1: new Int32Array(NT * NS), // the share of it that skims the photon sphere, Q14
    ct: new Int32Array(NT * NS), // warmth as seen, 0-255
    built: new Int32Array(NT).fill(-1),
    nxb: 0,
    spin: -1, // the spin the rest is set for, Q14
    ringR: 0, // the photon ring's radius, 256ths of an LED
    delay: 0, // the echo's delay, slots
    drag: 0, // and its extra turn, in 128ths
    // the echo's history: light and light times warmth by slot and angle
    he: new Int32Array(NH * NA),
    ht: new Int32Array(NH * NA),
    // the cloud: the way it lies in 2^32 of a turn and how fast that wanders
    cdir: 0,
    cvel: 0,
    wait: 0, // steps to the next clump
    n: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}
// the spin in Q14, in 64 steps from 0 to 0.98
const spinOf = (st) => ((st.k1 + 4096) >> 7) * 251;

// one table: the hole's spin a, the share j of the largest angular momentum, turning with it (sense 1) or against
function buildTable(st, t, a) {
  const sense = t < NF ? 1 : -1;
  const j = t % NF;
  const a2 = Math.floor((a * a) / Q);
  const sq = isqrt(Q * Q - a * a);
  const rp = Q + sq;
  const rm = Q - sq;
  const lmb = 2 * Q - sense * a + 2 * isqrt(Q * (Q - sense * a));
  const L = sense * Math.floor((FR[j] * lmb) / Q);
  const la = L - a;
  const o = t * NS;
  for (let i = 0; i < NS; i++) {
    const d = D20[i];
    const r = rp + (d >> 6);
    const r2 = Math.floor((r * r) / Q);
    const ra = r2 + a2;
    const dl = Math.floor(((d >> 6) * (r - rm)) / Q); // Delta = (r - r+)(r - r-)
    const P = ra - Math.floor((a * L) / Q);
    let R = Math.floor((P * P) / Q) - Math.floor((dl * (r2 + Math.floor((la * la) / Q))) / Q);
    if (R < 0) R = 0;
    const sR = isqrt(R * Q);
    const T = Math.floor((Math.floor((a * la) / Q) * dl) / Q) + Math.floor((ra * P) / Q);
    const Ph = Math.floor((la * dl) / Q) + Math.floor((a * P) / Q);
    const den = Math.max(1, T + Math.floor((ra * sR) / Q));
    const num = Math.floor(((r - rm) * sR) / Q);
    const rs = Math.floor((num * Q) / den); // -(d(r - r+)/du) / (r - r+), Q14 per M
    const rph = Math.floor((Ph * Q) / den); // dphi/du, Q14 radians per M
    st.ds[o + i] = -Math.floor((rs * 7879) / Q); // octaves a step, Q16: 1/12 M over ln 2
    st.dp[o + i] = Math.floor((rph * 55636) / 16); // 2^32 / (2 pi 12) of a turn per Q14
    const bm = isqrt((r2 + 2 * r) * Q);
    st.bb[o + i] = Math.floor((bm * SC) / Q);
    const den2 = Math.max(1, T + Math.floor((Math.floor((2 * ra * Q) / r) * sR) / Q));
    const q1 = Math.floor((Math.floor((r2 * (r - rm)) / Q) * Q) / den2);
    let g = Math.floor((q1 * d) / 1048576);
    if (g > 24576) g = 24576;
    const x = Math.floor((6 * Q * Q) / r); // 6 / r
    const s1 = isqrt(x * Q); // (6 / r)^(1/2)
    const e = Math.min(6 * Q, Math.floor((x * s1) / Q)); // (6 / r)^(3/2), at most 6
    const lt = Math.floor((e * g) / Q);
    st.lb[o + i] = lt;
    // the photon sphere is skimmed by the light of the gas inside about 10 M
    st.l1[o + i] = r < 8 * Q ? lt : r < 12 * Q ? Math.floor((lt * (12 * Q - r)) / (4 * Q)) : 0;
    const s2 = isqrt(s1 * Q); // (6 / r)^(1/4)
    const tw = Math.floor((s1 * s2) / Q); // (6 / r)^(3/4)
    const c = Math.floor((Math.floor((tw * g) / Q) * 370) / Q);
    st.ct[o + i] = c > 255 ? 255 : c;
  }
  st.built[t] = a;
}

// what the spin sets at once: the photon ring and its echo
function setSpin(st, a) {
  st.spin = a;
  const a2 = Math.floor((a * a) / Q);
  const bc = 85133 - Math.floor((6029 * a2) / Q); // 5.196 M less 0.368 a^2, Q14
  st.ringR = Math.floor((bc * SC) / Q);
  st.delay = Math.floor((bc * 3 * 3217) / (Q * 1024)); // pi b over 1/3 M a slot
  st.drag = Math.floor((a * 20) / Q);
}

// a clump is let go as a thin stream from one place over a few seconds, so its grains follow one another down
// the same path; it returns the stream's light, in grains of the usual weight
function spawnClump(st, dir, sense, big) {
  const coh = st.k3 + 4096; // 0 to 8192
  let j = (Math.floor((st.k2 * 11) / 64) + rndInt(st, 256)) >> 8;
  if (j > NF - 1) j = NF - 1;
  const tb = sense > 0 ? j : NF + j;
  let n = 60 + rndInt(st, 40) + Math.floor((coh * 22) / 1024);
  if (big) n = Math.floor((n * 5) / 2);
  const gap = 3;
  const s0 = 294912 + rndInt(st, 32768); // log2 of 22.6 to 32 M, off the panel at any spin
  const peak = big ? 64 : 36 + rndInt(st, 16);
  // the cloud is lumpy: knots every 12 to 20 grains, so the fall can be seen running down a stream
  const ph = rndInt(st, 4096);
  const kp = Math.floor(4096 / (12 + rndInt(st, 9)));
  let m = 0;
  for (let k = 0; k < n; k++) {
    // the next free grain; when there is none the rest of the stream is not let go
    let i = -1;
    for (let q = 0; q < NP && i < 0; q++) {
      if (st.gw[st.gnx] < 0) i = st.gnx;
      st.gnx = (st.gnx + 1) % NP;
    }
    if (i < 0) break;
    m++;
    st.gs[i] = s0 + rndInt(st, 2000) - 1000;
    st.gp[i] = (dir + (rndInt(st, 4096) + rndInt(st, 4096) - 4096) * 3700) >>> 0;
    st.gd[i] = k * gap + rndInt(st, gap);
    // one grain in four takes the next share, so the stream frays as it winds
    st.gt[i] = (next(st) & 3) === 0 && j < NF - 1 ? tb + 1 : tb;
    const taper = Math.min(k + 1, n - k, 24);
    const wv = 4096 + Math.floor((SIN[(ph + k * kp) & 4095] * 9 + SIN[(ph * 3 + Math.floor((k * kp * 5) / 8)) & 4095] * 6) / 100);
    st.gw[i] = Math.floor((peak * taper * wv) / (24 * 4096));
  }
  return Math.floor((m * peak) / 44);
}

function step(st) {
  // the tables follow the spin a table a step
  const a = spinOf(st);
  if (a !== st.spin) setSpin(st, a);
  for (let k = 0; k < NT; k++) {
    const t = (st.nxb + k) % NT;
    if (st.built[t] !== a) {
      buildTable(st, t, a);
      st.nxb = (t + 1) % NT;
      break;
    }
  }
  // the cloud wanders
  st.cvel = (st.cvel - (st.cvel >> 9) + gauss(st) * 13) | 0;
  st.cdir = (st.cdir + st.cvel) >>> 0;
  // rain: the wait after a clump is in proportion to its light, so the hole's light keeps an even mean
  if (--st.wait <= 0) {
    const coh = st.k3 + 4096;
    // the spread of ways the clumps come from: a third of a turn at Stream -1, a twelfth at 0, under a degree at 1
    const u = 8192 - coh;
    const dir = (st.cdir + gauss(st) * (4194 + Math.floor((u * u) / 192))) >>> 0;
    // the share turning with the hole: half at -1, three in four at 0, all at 1
    const sense = rndInt(st, 65536) < 32768 + coh * 4 ? 1 : -1;
    // one clump in eight is big: two and a half times as long and brighter
    const big = rndInt(st, 8) === 0;
    const n = spawnClump(st, dir, sense, big);
    // a stream of the opening's length every 1.5 s at the opening, 12 s at -1 and 0.5 s at 1; the wait goes with its light
    const k4 = st.k4;
    let base;
    if (k4 > 0) base = Math.floor((85 * 4096) / (4096 + Math.floor((k4 * 9) / 4)));
    else base = 85 + Math.floor((-k4 * 500) / 4096);
    st.wait = Math.max(4, Math.floor((base * Math.max(n, 40) * (40 + rndInt(st, 48))) / (140 * 64)));
  }
  // the grains fall
  for (let i = 0; i < NP; i++) {
    if (st.gw[i] < 0) continue;
    if (st.gd[i] > 0) {
      st.gd[i]--;
      continue;
    }
    const s = st.gs[i];
    if (s < SEND) {
      st.gw[i] = -1;
      continue;
    }
    let v = s - S0;
    if (v >= (NS - 1) * 8192) v = (NS - 1) * 8192 - 1;
    const ix = v >> 13;
    const f = v & 8191;
    const o = st.gt[i] * NS + ix;
    const d0 = st.ds[o];
    const p0 = st.dp[o];
    st.gs[i] = s + d0 + Math.floor(((st.ds[o + 1] - d0) * f) / 8192);
    st.gp[i] = (st.gp[i] + p0 + Math.floor(((st.dp[o + 1] - p0) * f) / 8192)) >>> 0;
  }
  // the echo is fed every four steps with the light of the grains near the photon sphere, on the far side
  if (st.n % SLOT === 0) {
    const slot = Math.floor(st.n / SLOT) % NH;
    const he = st.he;
    const ht = st.ht;
    const b0 = slot * NA;
    for (let k = 0; k < NA; k++) {
      he[b0 + k] = 0;
      ht[b0 + k] = 0;
    }
    const off = 64 + st.drag;
    for (let i = 0; i < NP; i++) {
      if (st.gw[i] < 0 || st.gd[i] > 0) continue;
      const v = st.gs[i] - S0;
      if (v < 0 || v >= VECHO) continue;
      const ix = v >> 13;
      const f = v & 8191;
      const o = st.gt[i] * NS + ix;
      const l0 = st.l1[o];
      const l = l0 + Math.floor(((st.l1[o + 1] - l0) * f) / 8192);
      if (l <= 0) continue;
      const e = Math.min(255, (l * st.gw[i]) >> 12);
      if (e <= 0) continue;
      const k = b0 + (((st.gp[i] >>> 25) + off) & 127);
      he[k] += e;
      ht[k] += e * st.ct[o];
    }
    // the ring shears each image along itself into an arc: two passes of a box nine angles wide, about 28 degrees
    // each side in all
    for (let pass = 0; pass < 4; pass++) {
      const src = pass & 1 ? RB2 : pass < 2 ? he : ht;
      const dst = pass & 1 ? (pass < 2 ? he : ht) : RB2;
      const so = pass & 1 ? 0 : b0;
      const dO = pass & 1 ? b0 : 0;
      let sum = 0;
      for (let d = -4; d <= 4; d++) sum += src[so + ((d + 128) & 127)];
      for (let k = 0; k < NA; k++) {
        dst[dO + k] = Math.floor(sum / 9);
        sum += src[so + ((k + 5) & 127)] - src[so + ((k + 124) & 127)];
      }
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    const a = spinOf(st);
    setSpin(st, a);
    for (let t = 0; t < NT; t++) buildTable(st, t, a);
    st.cdir = next(st);
    st.wait = 30;
    for (let k = 0; k < PRE; k++) {
      step(st);
      st.n = (st.n + 1) % 262144;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
    st.n = (st.n + 1) % 262144;
  }
}

const LL = new Int32Array(W * H); // light
const LT = new Int32Array(W * H); // light times warmth

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LL.fill(0);
  LT.fill(0);
  // the grains, each a box two LEDs wide at its image
  for (let i = 0; i < NP; i++) {
    const w = st.gw[i];
    if (w < 0 || st.gd[i] > 0) continue;
    const v = st.gs[i] - S0;
    if (v < 0 || v >= VFAR) continue;
    const ix = v >> 13;
    const f = v & 8191;
    const o = st.gt[i] * NS + ix;
    const b0 = st.bb[o];
    const b = b0 + Math.floor(((st.bb[o + 1] - b0) * f) / 8192);
    const ang = st.gp[i] >>> 20;
    const X = CX8 + ((b * COS(ang)) >> 14);
    const Y = CY8 + ((b * SIN[ang]) >> 14);
    const cx = (X >> 8) - 1;
    const cy = (Y >> 8) - 1;
    if (cx < -2 || cx > W || cy < -2 || cy > H) continue;
    const l0 = st.lb[o];
    const l = ((l0 + Math.floor(((st.lb[o + 1] - l0) * f) / 8192)) * w) >> 8;
    if (l <= 0) continue;
    const c0 = st.ct[o];
    const c = c0 + Math.floor(((st.ct[o + 1] - c0) * f) / 8192);
    const kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 9;
    for (let jy = 0; jy < 3; jy++) {
      const y = cy + jy;
      if (y < 0 || y >= H) continue;
      for (let jx = 0; jx < 3; jx++) {
        const x = cx + jx;
        if (x < 0 || x >= W) continue;
        const e = (l * KW[kb + jy * 3 + jx]) >> 8;
        if (e === 0) continue;
        LL[y * W + x] += e;
        LT[y * W + x] += e * c;
      }
    }
  }
  // the photon ring: the light that skimmed the photon sphere a few seconds ago, given back on the far side, from
  // two slots of the history running into each other
  const sl = Math.floor(st.n / SLOT) - st.delay + NH * 64;
  const f1 = st.n % SLOT;
  const ba = (sl % NH) * NA;
  const bz = ((sl + 1) % NH) * NA;
  const rr = st.ringR;
  for (let k = 0; k < NRL; k++) {
    const dr = RL[k * 3 + 1] - rr;
    if (dr <= -320 || dr >= 320) continue;
    const ia = RL[k * 3 + 2];
    const e = st.he[ba + ia] * (SLOT - f1) + st.he[bz + ia] * f1;
    if (e <= 0) continue;
    const wgt = 320 - (dr < 0 ? -dr : dr); // a tent 2.5 LEDs wide
    const l = Math.floor((e * wgt) / 512);
    if (l <= 0) continue;
    const p = RL[k * 3];
    // light and warmth are blurred apart, each rounded down, so where an arc thins out the warmth can run past
    // what its light could carry
    const c = Math.min(255, Math.floor((st.ht[ba + ia] * (SLOT - f1) + st.ht[bz + ia] * f1) / e));
    LL[p] += l;
    LT[p] += l * c;
  }
  for (let p = 0; p < W * H; p++) {
    const v = LL[p];
    if (v <= 0) continue;
    const t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 10) continue;
    const c = Math.floor(LT[p] / v);
    // an LED the panel would round to off: the brighter half of them comes up to the first step it shows, the
    // rest go dark, so the edge the Lab draws is the edge the panel draws
    const fl = FL[c];
    if (t0 < fl >> 1) continue;
    const t = t0 < fl ? fl : t0;
    display.setPixel(p & 63, p >> 6, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
  }
}
