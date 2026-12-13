// ===== Patternflow pattern =====
// Title:   Blanets
// Family:  blackhole
// Idea:    Dust circling a black hole sticks into planets that sweep dark lanes through the glittering disk and drift inward, and at the inner edge each is torn into a bright streamer that the hole swallows, so every meal flares the ring of light round the shadow and sends knots up and down the jets.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 450; blanets, the planets Keiichi Wada, Yusuke Tsukamoto and Eiichiro Kokubo proposed in 2019 could grow in the dusty disks round supermassive black holes
// Round:   450
// ===============================
// @matrix 64x128
// @knobs Clump=-1..1, Tilt=0..4, Hunger=-1..1, Spin=0..1
//
// Knob 1: Clump. How readily the dust sticks: at -1 it never does and the disk is one smooth glittering spiral; at 0 a few planets at a time; at 1 many small planets, each with its own narrow lane.
// Knob 2: Tilt. Where you see the disk from: at 0 face on, the lanes as rings round the shadow; at 2 tipped back, the far side lensed up over the shadow; at 4 edge on, a thin line under two arcs of light, the jets standing straight up and down.
// Knob 3: Hunger. How fast the planets drift in: at -1 they keep their orbits for minutes and their lanes stay open; at 0 one goes in every half minute or so; at 1 they spiral down in seconds and the jets keep firing.
// Knob 4: Spin. How fast the hole turns: at 0 the disk stops well short of the shadow and the jets only fire when it eats; at 1 the disk reaches in close, burns white and the jets stand as steady beams.

const W = 64;
const H = 128;
const NPIX = W * H;
const N = 1600; // grains of dust
const NP = 7; // planets at once, at most
const NK = 48; // jet knots in flight
const NF = 3; // tearing flashes
const TICK = 33333; // microseconds a step
const WARM = 1800; // steps run before the first frame: 60 s
const PH = 1048576; // a phase turn
const CX = 32 << 8; // the hole, in 256ths of an LED
const CY = 64 << 8;
const ROUT = 46 << 10; // the disk's outer edge, radius in 1024ths of an LED
const RSH = 1178; // the shadow's radius in 256ths of an LED, 4.6 LEDs
const RSH2 = RSH * RSH;
const RRING = 1357; // the photon ring, 5.3 LEDs

// sine in Q14, 1024 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(1024);
{
  const ONE = 16777216;
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353590) / 256);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / ONE) + 512) / 1024);
  }
  for (let j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
  for (let j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
}
const sinP = (p) => SIN[(p >> 10) & 1023];
const cosP = (p) => SIN[((p >> 10) + 256) & 1023];

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// Kepler: phase a step by radius in quarter LEDs; 28 s a turn at 40 LEDs
const OM = new Int32Array(256);
for (let k = 0; k < 256; k++) {
  const r8 = k * 64 + 32;
  OM[k] = Math.min(90000, Math.floor(1290000000 / (r8 * isqrt(r8))));
}
// how fast the disk turns towards you at each radius, Q8, for the beaming
const BETA = new Int32Array(64);
for (let k = 0; k < 64; k++) BETA[k] = Math.min(150, Math.floor((150 * isqrt(6 * 65536)) / isqrt(Math.max(1, k) * 65536)));
// beaming, Q8, by the Doppler factor less 96 in 256ths: about its cube, held between a fifth and two and a half
const BEAM = new Int32Array(320);
for (let q = 0; q < 320; q++) {
  const g = q + 96;
  const g3 = (((g * g) >> 8) * g) >> 8;
  BEAM[q] = Math.max(52, Math.min(640, g3));
}
// the dust's own colour and brightness by radius in LEDs: white inside, gold, orange, then crimson at the rim
const COLR = new Int32Array(64);
const COLG = new Int32Array(64);
const COLB = new Int32Array(64);
const RADW = new Int32Array(64);
{
  const stops = [
    [0, 235, 240, 255],
    [7, 255, 236, 200],
    [12, 255, 196, 110],
    [19, 255, 140, 52],
    [28, 255, 84, 40],
    [38, 240, 46, 66],
    [63, 220, 36, 80],
  ];
  for (let k = 0; k < 64; k++) {
    let s = 0;
    while (stops[s + 1][0] < k) s++;
    const a = stops[s];
    const b = stops[s + 1];
    const t = Math.floor(((k - a[0]) * 256) / (b[0] - a[0]));
    COLR[k] = a[1] + (((b[1] - a[1]) * t) >> 8);
    COLG[k] = a[2] + (((b[2] - a[2]) * t) >> 8);
    COLB[k] = a[3] + (((b[3] - a[3]) * t) >> 8);
    // dimmer outwards, and from 26 LEDs out fading to nothing 44 LEDs out, so the thin outer dust is a soft edge and not loose specks
    RADW[k] = (Math.max(150, 256 - Math.floor((k * 110) / 44)) * (k < 26 ? 256 : Math.floor((Math.max(0, 44 - k) * Math.max(0, 44 - k) * 256) / 324))) >> 8;
  }
}
// a planet's light by squared distance in 64ths of an LED squared: a flat core an LED across falling to nothing 1.6 LEDs out, and a soft glow 5 LEDs out
const PSPR = new Int32Array(1600);
const PGLO = new Int32Array(1600);
for (let d = 0; d < 1600; d++) {
  PSPR[d] = d < 64 ? 1024 : d < 160 ? 1024 - Math.floor(((d - 64) * 1024) / 96) : 0;
  const q = 1600 - d;
  PGLO[d] = (((q * q) >> 10) * q) >> 12;
}
// a jet knot by squared distance over its squared radius, in 256ths
const KSPR = new Int32Array(257);
for (let q = 0; q <= 256; q++) {
  const u = 256 - q;
  KSPR[q] = (u * u) >> 8;
}
// the photon ring by distance from the hole in 32nds of an LED, from the shadow's edge outward
const RINGP = new Int32Array(160);
for (let i = 0; i < 160; i++) {
  const d = i - 22; // 32nds from the ring at 5.3 LEDs
  const a = Math.abs(d);
  let v = 0;
  if (a < 24) v = 256 - Math.floor((a * a * 256) / 576);
  if (i > 22) v = Math.max(v, Math.floor((140 * 32) / (i + 10)) - 30);
  RINGP[i] = Math.max(0, v);
}
// the photon ring's table index for each LED of the 24 by 22 box round the hole, -1 outside it
const RINGI = new Int16Array(24 * 22);
for (let y = 0; y < 22; y++) {
  for (let x = 0; x < 24; x++) {
    const dx = (x + 20) * 256 + 128 - CX;
    const dy = (y + 53) * 256 + 128 - CY;
    const i = (isqrt(dx * dx + dy * dy) >> 3) - (RSH >> 3);
    RINGI[y * 24 + x] = i < 0 || i >= 160 ? -1 : i;
  }
}
// light to the LED, 0..4095 to 0..255, straight at first and bending over so a flare does not clip
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((i * 255 * 4696) / (4096 * (i + 600)));
// 2^(x/16) planet drift a step, in 65536ths of an LED
const MIGT = new Int32Array(81);
{
  let m = 124 * 256;
  for (let x = 0; x <= 80; x++) {
    MIGT[x] = m >> 8;
    m = Math.floor((m * 68438) / 65536);
  }
}
// a planet's reach in 1024ths of an LED by how much dust it holds: a cube root
const HILL = new Int32Array(256);
for (let m = 0; m < 256; m++) {
  let c = 0;
  while ((c + 1) * (c + 1) * (c + 1) <= m * 4096) c++;
  HILL[m] = 600 + Math.floor((c * 220) / 16);
}
// how far along its orbit a planet draws the dust of its lane a step, by radius in LEDs
const PULLT = new Int32Array(64);
for (let k = 0; k < 64; k++) PULLT[k] = Math.floor(14000 / Math.max(4, k));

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
    pr: new Int32Array(N), // radius, 1024ths of an LED
    pp: new Int32Array(N), // phase
    ps: new Uint8Array(N), // 0 dust, 1 streamer, 2+j held by planet j
    pw: new Int32Array(N), // its own brightness
    pd: new Int32Array(N), // how fast it drifts in a step
    // planets: on, radius in 65536ths of an LED, phase, dust held, steps since born
    lon: new Int32Array(NP),
    lr: new Int32Array(NP),
    lp: new Int32Array(NP),
    lm: new Int32Array(NP),
    la: new Int32Array(NP),
    // jet knots: distance up the jet in 256ths of an LED, speed, brightness, which way, phase of its swing
    ks: new Int32Array(NK),
    kv: new Int32Array(NK),
    kb: new Int32Array(NK),
    kd: new Int32Array(NK),
    kw: new Int32Array(NK),
    // flashes where a planet tore: radius, phase, brightness, steps
    fr: new Int32Array(NF),
    fp: new Int32Array(NF),
    fb: new Int32Array(NF),
    fa: new Int32Array(NF),
    feed: 0,
    stepn: 0,
    emit: 0,
    fwait: 0,
    prec: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    rin: 6144,
    tacc: 0,
    init: false,
  };
}

function rinOf(st) {
  return 7680 - ((st.k4 * 2560) >> 12);
}

function respawn(st, i) {
  st.pr[i] = ROUT - rndInt(st, 5120);
  st.pp[i] = rndInt(st, 1024) << 10;
  st.pw[i] = 140 + rndInt(st, 116);
  st.pd[i] = 6 + rndInt(st, 6);
  st.ps[i] = 0;
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  const rin = rinOf(st);
  for (let i = 0; i < N; i++) {
    respawn(st, i);
    st.pr[i] = rin + rndInt(st, ROUT - rin);
  }
  st.fwait = 30 + rndInt(st, 60);
  st.prec = rndInt(st, 1024) << 10;
}

function clumpMax(st) {
  if (st.k1 < -3600) return 0;
  return Math.min(NP, 1 + (((st.k1 + 4096) * 7) >> 13));
}
const massMax = (st) => 220 - (((st.k1 + 4096) * 150) >> 13);
const waitOf = (st) => 360 - (((st.k1 + 4096) * 315) >> 13);

// a new planet where a grain of dust is, away from the others
function bear(st) {
  let slot = -1;
  let count = 0;
  for (let j = 0; j < NP; j++) {
    if (st.lon[j]) count++;
    else if (slot < 0) slot = j;
  }
  if (slot < 0 || count >= clumpMax(st)) return;
  for (let tries = 0; tries < 8; tries++) {
    const i = rndInt(st, N);
    if (st.ps[i] !== 0) continue;
    const r = st.pr[i];
    if (r < st.rin + 8192 || r > 40 << 10) continue;
    let clear = true;
    for (let j = 0; j < NP; j++) {
      if (!st.lon[j]) continue;
      const dr = Math.abs((st.lr[j] >> 6) - r);
      if (dr < HILL[Math.min(255, st.lm[j])] * 4) clear = false;
    }
    if (!clear) continue;
    st.lon[slot] = 1;
    st.lr[slot] = r << 6;
    st.lp[slot] = st.pp[i];
    st.lm[slot] = 1;
    st.la[slot] = 0;
    st.ps[i] = 2 + slot;
    return;
  }
}

// a planet past the inner edge is torn into a streamer along its orbit
function tear(st, j) {
  const r = st.lr[j] >> 6;
  const p = st.lp[j];
  for (let i = 0; i < N; i++) {
    if (st.ps[i] !== 2 + j) continue;
    st.ps[i] = 1;
    st.pr[i] = r - 1536 + rndInt(st, 3072);
    st.pp[i] = (p - 8192 + (rndInt(st, 1024) << 4)) & (PH - 1);
    st.pd[i] = 40 + rndInt(st, 40);
  }
  let f = 0;
  for (let k = 1; k < NF; k++) if (st.fb[k] < st.fb[f]) f = k;
  st.fr[f] = r;
  st.fp[f] = p;
  st.fb[f] = 1000;
  st.fa[f] = 0;
  st.feed += 24;
  st.lon[j] = 0;
}

// which planets' lanes reach each quarter LED of radius, one bit a planet
const ZONE = new Uint8Array(256);

function step(st) {
  const rin = (st.rin = rinOf(st));
  const mig = MIGT[((st.k3 + 4096) * 80) >> 13];
  const mmax = massMax(st);
  // planets: round at their own Kepler rate, drift in, tear at the inner edge
  for (let j = 0; j < NP; j++) {
    if (!st.lon[j]) continue;
    const r = st.lr[j] >> 6;
    st.lp[j] = (st.lp[j] + OM[Math.min(255, r >> 8)]) & (PH - 1);
    st.lr[j] -= mig;
    st.la[j]++;
    if ((st.lr[j] >> 6) < rin + 5120) tear(st, j);
  }
  if (--st.fwait <= 0) {
    bear(st);
    st.fwait = waitOf(st) + rndInt(st, waitOf(st));
  }
  // the reach of each planet, its lane, and how hard it pushes
  const hr = [0, 0, 0, 0, 0, 0, 0];
  const pr = [0, 0, 0, 0, 0, 0, 0];
  const pu = [0, 0, 0, 0, 0, 0, 0];
  ZONE.fill(0);
  for (let j = 0; j < NP; j++) {
    if (!st.lon[j]) continue;
    hr[j] = HILL[Math.min(255, st.lm[j])];
    pr[j] = st.lr[j] >> 6;
    pu[j] = 6 + (st.lm[j] >> 4);
    // the quarter LEDs of radius its lane reaches, and two more either side for the pushes on the way
    const b0 = Math.max(0, ((pr[j] - 3 * hr[j]) >> 8) - 2);
    const b1 = Math.min(255, ((pr[j] + 3 * hr[j]) >> 8) + 2);
    for (let b = b0; b <= b1; b++) ZONE[b] |= 1 << j;
  }
  let eaten = 0;
  for (let i = 0; i < N; i++) {
    const s = st.ps[i];
    if (s > 1) continue;
    let r = st.pr[i];
    let p = (st.pp[i] + OM[Math.min(255, r >> 8)]) & (PH - 1);
    r -= st.pd[i];
    // each grain meets the planets every other step, half the grains on each, and moves twice as far
    const zone = s === 0 && ((i ^ st.stepn) & 1) === 0 ? ZONE[Math.min(255, r >> 8)] : 0;
    if (zone) {
      for (let j = 0; j < NP; j++) {
        if (!((zone >> j) & 1)) continue;
        const dr = r - pr[j];
        const h = hr[j];
        if (dr > 3 * h || dr < -3 * h) continue;
        const adr = dr < 0 ? -dr : dr;
        if (st.lm[j] < mmax && adr < (3 * h) >> 1) {
          // a growing planet draws in its lane: along the orbit, then onto it
          const dp = ((p - st.lp[j] + (PH >> 1)) & (PH - 1)) - (PH >> 1);
          const ad = dp < 0 ? -dp : dp;
          const arc = ad < PH >> 3 ? ((((ad >> 4) * (pr[j] >> 6)) >> 7) * 804) >> 10 : 1 << 20;
          if (adr < h && arc < h) {
            st.ps[i] = 2 + j;
            st.lm[j]++;
            r = -1;
            break;
          }
          const pull = PULLT[Math.min(63, r >> 10)] * 2;
          if (ad <= pull) p = st.lp[j];
          else p = (p + (dp > 0 ? -pull : pull)) & (PH - 1);
          if (arc < 3 * h) r -= adr < 48 ? dr : dr > 0 ? 48 : -48;
        } else r += dr >= 0 ? pu[j] * 2 : -pu[j] * 2;
      }
      if (r < 0) continue;
    }
    if (r < rin) {
      eaten += s === 1 ? 3 : 1;
      respawn(st, i);
      continue;
    }
    if (r > ROUT + 3072) r = ROUT + 3072;
    st.pr[i] = r;
    st.pp[i] = p;
  }
  // what the hole eats lights the ring and fires the jets
  st.feed = st.feed - (st.feed >> 5) + eaten;
  st.emit += st.feed * (24 + ((st.k4 * 48) >> 12));
  while (st.emit >= 6000) {
    st.emit -= 6000;
    for (let d = 0; d < 2; d++) {
      let k = 0;
      for (let q = 1; q < NK; q++) if (st.kb[q] < st.kb[k]) k = q;
      st.ks[k] = RSH;
      st.kv[k] = 150 + rndInt(st, 130);
      st.kb[k] = 360 + Math.min(st.feed, 160) * 4;
      st.kd[k] = d;
      st.kw[k] = rndInt(st, 1024) << 10;
    }
  }
  for (let k = 0; k < NK; k++) {
    if (st.kb[k] <= 0) continue;
    st.ks[k] += st.kv[k];
    st.kb[k] -= (st.kb[k] >> 6) + 1;
    if (st.ks[k] > 80 << 8) st.kb[k] = 0;
  }
  for (let f = 0; f < NF; f++) {
    if (st.fb[f] <= 0) continue;
    st.fp[f] = (st.fp[f] + OM[Math.min(255, st.fr[f] >> 8)]) & (PH - 1);
    st.fb[f] -= (st.fb[f] >> 4) + 1;
    st.fa[f]++;
  }
  st.prec = (st.prec + 1311) & (PH - 1);
  st.stepn = (st.stepn + 1) & 1;
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
    // the first frame opens two seconds after the innermost planet tore
    let jn = -1;
    for (let j = 0; j < NP; j++) if (st.lon[j] && (jn < 0 || st.lr[j] < st.lr[jn])) jn = j;
    if (jn >= 0) tear(st, jn);
    for (let k = 0; k < 60; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const LR = new Uint16Array(NPIX);
const LG = new Uint16Array(NPIX);
const LB = new Uint16Array(NPIX);

// add light c (r, g, b, about 0..1000) at (x, y) in 256ths of an LED, shared by the four LEDs round it
function splat(x, y, cr, cg, cb) {
  const u = x - 128;
  const v = y - 128;
  const ix = u >> 8;
  const iy = v >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const fx = u & 255;
  const fy = v & 255;
  const w00 = ((256 - fx) * (256 - fy)) >> 8;
  const w10 = (fx * (256 - fy)) >> 8;
  const w01 = ((256 - fx) * fy) >> 8;
  const w11 = (fx * fy) >> 8;
  if (iy >= 0) {
    const o = iy * W + ix;
    if (ix >= 0) {
      LR[o] += (cr * w00) >> 8;
      LG[o] += (cg * w00) >> 8;
      LB[o] += (cb * w00) >> 8;
    }
    if (ix + 1 < W) {
      LR[o + 1] += (cr * w10) >> 8;
      LG[o + 1] += (cg * w10) >> 8;
      LB[o + 1] += (cb * w10) >> 8;
    }
  }
  if (iy + 1 < H) {
    const o = (iy + 1) * W + ix;
    if (ix >= 0) {
      LR[o] += (cr * w01) >> 8;
      LG[o] += (cg * w01) >> 8;
      LB[o] += (cb * w01) >> 8;
    }
    if (ix + 1 < W) {
      LR[o + 1] += (cr * w11) >> 8;
      LG[o + 1] += (cg * w11) >> 8;
      LB[o + 1] += (cb * w11) >> 8;
    }
  }
}

// a round glow from a profile table indexed by squared distance in 64ths of an LED squared, times sz/256: past 256 the glow is smaller
function sprite(T, x, y, rad, b, cr, cg, cb, sz) {
  const x0 = Math.max(0, (x - rad) >> 8);
  const x1 = Math.min(W - 1, (x + rad) >> 8);
  const y0 = Math.max(0, (y - rad) >> 8);
  const y1 = Math.min(H - 1, (y + rad) >> 8);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = (yy * 256 + 128 - y) >> 5;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = (xx * 256 + 128 - x) >> 5;
      const d = ((dx * dx + dy * dy) * sz) >> 8;
      if (d >= 1600) continue;
      const v = (T[d] * b) >> 10;
      const o = yy * W + xx;
      LR[o] += (cr * v) >> 8;
      LG[o] += (cg * v) >> 8;
      LB[o] += (cb * v) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LR.fill(0);
  LG.fill(0);
  LB.fill(0);
  // the view: tipped by Tilt, face on at 0, 58 degrees at 2 and 88 at 4
  const ip = st.k2 < 8192 ? Math.floor((st.k2 * 168950) / 8192) : 168950 + Math.floor(((st.k2 - 8192) * 87381) / 8192);
  const SI = sinP(ip);
  const CI = cosP(ip);
  const lensK = 14 + ((SI * 48) >> 14); // how far the lensed far side spreads past the ring
  const lensW = 60 + ((SI * 160) >> 14); // and how bright it is
  const rin = st.rin;
  const spin = st.k4;
  const hot = 256 + (spin >> 4); // the inner disk burns brighter as the hole spins faster
  // dust and streamers, each once where it is and once lensed round the shadow
  for (let i = 0; i < N; i++) {
    const s = st.ps[i];
    if (s > 1) continue;
    const p = st.pp[i];
    let r = st.pr[i];
    if (s === 0) {
      // each grain's orbit is a little oval, a different one for each grain, so a swept ring is a band of glitter and not a drawn line
      const h = Math.imul(i, 0x9e3779b1) >>> 0;
      const amp = (r * ((h >>> 8) & 255)) >> 11;
      r += (amp * cosP(p - ((h >>> 16) << 4))) >> 14;
    }
    const c = cosP(p);
    const sn = sinP(p);
    const rk = Math.min(63, r >> 10);
    if (RADW[rk] === 0) continue;
    let w = (st.pw[i] * RADW[rk]) >> 8;
    if (rk < 12) w = (w * hot) >> 8;
    let cr = COLR[rk];
    let cg = COLG[rk];
    let cb = COLB[rk];
    if (s === 1) {
      w = (w * 400) >> 8;
      cr = 210;
      cg = 228;
      cb = 255;
    }
    // Doppler: the side coming towards you is brighter and whiter, the side going away dimmer and redder
    const dop = (-c * SI) >> 14;
    const g = 256 + ((dop * BETA[rk]) >> 14);
    const bm = BEAM[g - 96];
    if (g > 256) {
      const t = Math.min(256, (g - 256) * 2);
      cr += ((200 - cr) * t) >> 8;
      cg += ((220 - cg) * t) >> 8;
      cb += ((255 - cb) * t) >> 8;
    } else {
      const t = Math.min(256, ((256 - g) * 3) >> 1);
      cg -= (cg * t) >> 9;
      cb -= (cb * t) >> 9;
    }
    const lw = (w * bm * 33) >> 11;
    const R = (cr * lw) >> 8;
    const G = (cg * lw) >> 8;
    const B = (cb * lw) >> 8;
    const xq = CX + ((r * c) >> 16);
    const yd = (r * sn) >> 16;
    const yq = CY - ((yd * CI) >> 14);
    let hidden = false;
    if (sn > 0) {
      const dx = xq - CX;
      const dy = yq - CY;
      if (dx * dx + dy * dy < RSH2) hidden = true;
    }
    if (!hidden) splat(xq, yq, R, G, B);
    // lensed: the far side bent up over the shadow, the near side's underside a thinner arc below; packed close, so one LED each
    const rho = RRING + ((((r - rin) >> 2) * lensK) >> 8);
    const x2 = CX + ((rho * c) >> 14);
    const y2 = CY - ((rho * sn) >> 14);
    const k = sn > 0 ? lensW : (lensW * 110) >> 8;
    const lx = x2 >> 8;
    const ly = y2 >> 8;
    if (lx >= 0 && lx < W && ly >= 0 && ly < H) {
      const o = ly * W + lx;
      LR[o] += (R * k) >> 8;
      LG[o] += (G * k) >> 8;
      LB[o] += (B * k) >> 8;
    }
  }
  // planets: a hard bright core in a soft glow, brighter as they gather dust
  for (let j = 0; j < NP; j++) {
    if (!st.lon[j]) continue;
    const r = st.lr[j] >> 6;
    const p = st.lp[j];
    const c = cosP(p);
    const sn = sinP(p);
    const xq = CX + ((r * c) >> 16);
    const yq = CY - ((((r * sn) >> 16) * CI) >> 14);
    const m = Math.min(255, st.lm[j]);
    // small and dim when born, a white core in a wide gold glow once it has swept its lane
    const b = 900 + m * 8;
    const sz = 600 - Math.floor((Math.min(m, 220) * 330) / 220);
    let hidden = false;
    if (sn > 0) {
      const dx = xq - CX;
      const dy = yq - CY;
      if (dx * dx + dy * dy < RSH2) hidden = true;
    }
    const halo = 400 + m * 4;
    if (!hidden) {
      sprite(PGLO, xq, yq, 1280, halo, 255, 136, 40, sz);
      sprite(PSPR, xq, yq, 512, b, 255, 248, 232, sz);
    }
    const rho = RRING + ((((r - rin) >> 2) * lensK) >> 8);
    const k = sn > 0 ? lensW : (lensW * 110) >> 8;
    sprite(PSPR, CX + ((rho * c) >> 14), CY - ((rho * sn) >> 14), 512, (b * k) >> 9, 255, 222, 160, sz + 256);
  }
  // where a planet tore, a flash that swells and fades as it goes round
  for (let f = 0; f < NF; f++) {
    if (st.fb[f] <= 0) continue;
    const r = st.fr[f];
    const p = st.fp[f];
    const c = cosP(p);
    const sn = sinP(p);
    const xq = CX + ((r * c) >> 16);
    const yq = CY - ((((r * sn) >> 16) * CI) >> 14);
    sprite(PGLO, xq, yq, 1280, st.fb[f], 150, 190, 255, 256);
    sprite(PSPR, xq, yq, 512, st.fb[f], 240, 246, 255, 256);
  }
  // the jets: knots flying up and down the spin axis, swinging slowly round it
  for (let k = 0; k < NK; k++) {
    if (st.kb[k] <= 0) continue;
    const s = st.ks[k];
    // a knot lights up over its first twelve LEDs, as it climbs clear of the disk
    const b = (st.kb[k] * Math.min(256, ((s - RSH) * 21) >> 8)) >> 8;
    if (b <= 0) continue;
    const sp = (s * SI) >> 14;
    if (sp < RSH) continue;
    const y = st.kd[k] ? CY + sp : CY - sp;
    const sw = (sinP(st.prec + s * 40) * (s >> 5)) >> 14;
    const x = CX + sw;
    const rad = 300 + (s >> 6);
    const rr = (rad * rad) >> 8;
    const len = (rad * 5) >> 1;
    const x0 = Math.max(0, (x - rad) >> 8);
    const x1 = Math.min(W - 1, (x + rad) >> 8);
    const y0 = Math.max(0, (y - len) >> 8);
    const y1 = Math.min(H - 1, (y + len) >> 8);
    const wt = Math.min(256, b >> 2);
    const cr = 110 + ((145 * wt) >> 8);
    const cg = 120 + ((135 * wt) >> 8);
    const cb = 255;
    for (let yy = y0; yy <= y1; yy++) {
      const dy = Math.trunc(((yy * 256 + 128 - y) * 2) / 5); // truncated like the twin's division
      const dy2 = (dy * dy) >> 8;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx * 256 + 128 - x;
        const d2 = dy2 + ((dx * dx) >> 8);
        if (d2 >= rr) continue;
        const q = Math.floor((d2 * 256) / rr);
        const vv = (KSPR[q] * b) >> 8;
        const o = yy * W + xx;
        LR[o] += (cr * vv) >> 8;
        LG[o] += (cg * vv) >> 8;
        LB[o] += (cb * vv) >> 8;
      }
    }
  }
  // the ring of light round the shadow, flaring when the hole eats; and with spin, a steady beam up each jet
  const rb = 70 + Math.min(700, st.feed * 3);
  const beam = ((((spin * spin) >> 12) * 160) >> 12) + Math.min(240, st.feed * 2);
  const rlen = (66 * SI) >> 14;
  for (let y = 0; y < H; y++) {
    const dy = y * 256 + 128 - CY;
    const ady = dy < 0 ? -dy : dy;
    const o = y * W;
    if (y >= 53 && y < 75) {
      const ro = (y - 53) * 24 - 20;
      for (let x = 20; x < 44; x++) {
        const i = RINGI[ro + x];
        if (i < 0) continue;
        const vv = (RINGP[i] * rb) >> 8;
        LR[o + x] += (255 * vv) >> 8;
        LG[o + x] += (226 * vv) >> 8;
        LB[o + x] += (196 * vv) >> 8;
      }
    }
    if (beam > 0 && ady > RSH && (ady >> 8) < rlen) {
      // fading out towards the jet's end, and in over the ten LEDs above the shadow where the disk lies
      const fall = (Math.min(256, ((ady - RSH) * 26) >> 8) * (256 - Math.floor(((ady >> 8) * 256) / Math.max(1, rlen)))) >> 8;
      const s = Math.floor((ady * 16384) / Math.max(1, SI));
      const sw = (sinP(st.prec + s * 40) * (s >> 5)) >> 14;
      const xc = CX + sw;
      const ix = (xc - 128) >> 8;
      const fx = (xc - 128) & 255;
      const bv = (beam * fall) >> 8;
      for (let d = -2; d <= 3; d++) {
        const xx = ix + d;
        if (xx < 0 || xx >= W) continue;
        const dd = d * 256 - fx;
        const a = dd < 0 ? -dd : dd;
        if (a >= 640) continue;
        const vv = (bv * Math.min(256, 640 - a)) >> 8;
        LR[o + xx] += (150 * vv) >> 8;
        LG[o + xx] += (150 * vv) >> 8;
        LB[o + xx] += (255 * vv) >> 8;
      }
    }
  }
  // most of the panel is black sky, already clear, so only lit LEDs are written
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      if ((LR[o + x] | LG[o + x] | LB[o + x]) === 0) continue;
      const r = Math.min(4095, LR[o + x]);
      const g = Math.min(4095, LG[o + x]);
      const b = Math.min(4095, LB[o + x]);
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
