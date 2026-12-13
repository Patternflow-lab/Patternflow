// ===== Patternflow pattern =====
// Title:   Latent
// Family:  latent
// Idea:    Breath fogs cold glass everywhere except where a finger once left a film of grease, so every breath shows, for as long as the fog lasts, each line drawn on the glass before, thinner the older it is, while a finger drawing through the fog adds one more line to the hidden record.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 449; the breath test for latent fingermarks, where condensation shows grease that is invisible on dry glass
// Round:   449
// ===============================
// @matrix 64x128
// @knobs Hand=-1..1, Breath=0..4, Dry=-1..1, Memory=0..1
//
// Knob 1: Hand. What the finger draws: at -1 tight hatching, back and forth across a short path; at about -0.3 long waves; at about 0.3 a run of loops; at 1 spirals that open from where the finger lands.
// Knob 2: Breath. How big each breath is: at 0 small puffs that come often and show a scrap of a line or two; at 2 breaths about half the width of the glass; at 4 big slow breaths that each show most of the record at once.
// Knob 3: Dry. How fast the fog dries: at -1 it lingers about ten seconds and patches pile on each other; at 0 about four seconds; at 1 it flashes and is gone in about a second.
// Knob 4: Memory. How old a line can be and still keep the fog off: at 0 only the last quarter minute of drawing shows; at the opening about forty seconds; at 1 three and a half minutes, so the fog comes up full of lines.

const W = 64;
const H = 128;
const FW = 32; // the fog is kept in 2 by 2 LED cells
const FH = 64;
const FN = FW * FH;
const TICK = 33333; // microseconds a step
const WARM = 1500; // steps run before the first frame: 50 s
const AGEP = 26; // every this many steps the grease on the glass wears down one level
const NBR = 8; // breaths growing at once, at most
const NFI = 2; // fingers drawing at once
const NLI = 3; // lamps behind the glass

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
// a phase is 2^20 to a turn
const sinP = (p) => SIN[(p >> 10) & 1023];
const cosP = (p) => SIN[((p >> 10) + 256) & 1023];
// a triangle wave in Q14 with the sine's phase
function triP(p) {
  const u = (p >> 4) & 65535; // 0..65535 a turn
  if (u < 16384) return u;
  if (u < 49152) return 32768 - u;
  return u - 65536;
}

// light to the LED, 0..2047 to 0..255: straight at first, then bending over so a bright bloom does not clip
const TONE = new Uint8Array(2048);
for (let i = 0; i < 2048; i++) TONE[i] = Math.floor((i * 255 * 2648) / (2048 * (i + 600)));

// how much a cell of fog scatters, 0..256, by its thickness in sixteenths of 4096: thin fog is faint, past 3200 it is milk
const FOGV = new Int32Array(512);
for (let i = 0; i < 512; i++) {
  const s = Math.min(256, Math.floor((i * 16 * 256) / 3200));
  FOGV[i] = (s * (512 - s)) >> 8;
}
// a breath's dome, 0..1024, by the squared distance from its middle over its squared radius in 1024ths
const DOME = new Int32Array(1025);
for (let q = 0; q <= 1024; q++) DOME[q] = 1024 - q;
// the grease a fingertip leaves, by squared distance in sixteenths of an LED: a flat middle 2 LEDs across and a steep half-LED shoulder
const GREASE = new Int32Array(576);
for (let d = 0; d < 576; d++) {
  let g = 0;
  if (d < 256) g = 255;
  else if (d < 576) g = 255 - Math.floor(((d - 256) * 255) / 320);
  GREASE[d] = g;
}
// a lamp's light scattered by fog, by squared distance in 512ths of a sixteenth squared, 4096 in the middle and gone 40 LEDs out
const BR2 = 409600;
const BLOOM = new Int32Array(800);
for (let i = 0; i < 800; i++) {
  const q = 4096 - Math.floor((i * 4096) / 800);
  BLOOM[i] = Math.floor((((q * q) >> 12) * q) >> 12);
}
// a lamp seen sharp through clear glass, 4096 in the middle and gone 2.4 LEDs out
const CR2 = 1474;
const CORE = new Int32Array(369);
for (let i = 0; i < 369; i++) {
  const q = 4096 - Math.floor((i * 4096) / 369);
  CORE[i] = (q * q) >> 12;
}
// the lamps: the ring of colours each one drifts round out of 255, where each wanders and how far, and how fast, in phase per step
// prettier-ignore
const PAL = [255, 150, 52, 255, 70, 120, 170, 80, 255, 60, 120, 255, 40, 200, 200, 255, 210, 150];
const LCX = [21, 42, 30];
const LCY = [24, 66, 106];
const LAX = [20, 19, 22];
const LAY = [30, 38, 28];
const LRX = [431, 337, 509];
const LRY = [283, 397, 223];
const LRI = [613, 787, 457];
const LRC = [149, 113, 181];
// the fog's own colour where no lamp reaches it, and the dark of clear glass, in 0..2047
const AMB = [118, 134, 172];
const BASE = [6, 8, 18];
// the hand's four ways of moving, at Hand -1, -1/3, 1/3 and 1: speed along the path, the swing along and across it in sixteenths of an LED,
// how fast the swing turns, in phase per step, how much of a triangle the cross swing is, out of 256, and how much the swing grows a turn
// prettier-ignore
const HAND = [
  [16, 0, 150, 48000, 256, 0],
  [58, 0, 82, 37500, 0, 0],
  [29, 80, 80, 52000, 0, 0],
  [0, 26, 26, 31000, 0, 48],
];
// how fast the fog dries, out of 4096 of thickness a step, over Dry in eighths
const DRY = [14, 18, 24, 31, 40, 52, 70, 98, 140];
// the oldest grease that still keeps the fog off, over Memory in sixteenths
const THR = [236, 205, 180, 160, 142, 126, 112, 99, 87, 76, 66, 56, 46, 37, 28, 18, 8];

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
    F: new Int32Array(FN), // fog thickness, 4096 is full
    G: new Uint8Array(W * H), // grease, 255 fresh
    TEX: new Int32Array(FN), // the glass's own unevenness, 200..256
    // breaths: middle and radius in sixteenths of an LED, steps left to grow, thickness laid a step
    bx: new Int32Array(NBR),
    by: new Int32Array(NBR),
    br: new Int32Array(NBR),
    bt: new Int32Array(NBR),
    ba: new Int32Array(NBR),
    // fingers: path point in 256ths of an LED, heading and swing phase, steps left, steps drawn, the last touch
    fon: new Int32Array(NFI),
    fx: new Int32Array(NFI),
    fy: new Int32Array(NFI),
    fh: new Int32Array(NFI),
    fp: new Int32Array(NFI),
    fl: new Int32Array(NFI),
    fn: new Int32Array(NFI),
    fd: new Int32Array(NFI),
    fox: new Int32Array(NFI),
    foy: new Int32Array(NFI),
    // lamps: where they are now in sixteenths of an LED and how bright, out of 256
    lx: new Int32Array(NLI),
    ly: new Int32Array(NLI),
    li: new Int32Array(NLI),
    lp: new Int32Array(NLI * 4),
    lc: new Int32Array(NLI * 3),
    age: 0,
    bwait: 0,
    swait: 0,
    wwait: 0,
    cp1: 0,
    cp2: 0,
    cp3: 0,
    cov: 0,
    wx: 0,
    wy: 0,
    wdx: 0,
    wdy: 0,
    wt: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  for (let i = 0; i < FN; i++) st.TEX[i] = 200 + rndInt(st, 57);
  for (let l = 0; l < NLI * 4; l++) st.lp[l] = rndInt(st, 1024) << 10;
  st.bwait = 10 + rndInt(st, 40);
  st.swait = 600 + rndInt(st, 1500);
  st.wwait = 1200 + rndInt(st, 2400);
  st.cp1 = rndInt(st, 1024) << 10;
  st.cp2 = rndInt(st, 1024) << 10;
  st.cp3 = rndInt(st, 1024) << 10;
}

// a breath: three lobes round (x, y) in sixteenths of an LED, radius r, laying thickness a over n steps
function breathe(st, x, y, r, a, n) {
  for (let k = 0; k < 3; k++) {
    let s = -1;
    for (let j = 0; j < NBR; j++)
      if (st.bt[j] <= 0) {
        s = j;
        break;
      }
    if (s < 0) return;
    const rr = (r * (176 + rndInt(st, 80))) >> 8;
    st.bx[s] = x + (((rndInt(st, 512) - 256) * r) >> 9);
    st.by[s] = y + (((rndInt(st, 512) - 256) * r) >> 9);
    st.br[s] = rr;
    st.bt[s] = n;
    st.ba[s] = Math.floor(a / n);
  }
}

// one more step of each breath that is still growing
function grow(st) {
  for (let j = 0; j < NBR; j++) {
    if (st.bt[j] <= 0) continue;
    st.bt[j]--;
    const r = st.br[j];
    const r2 = r * r;
    const inv = Math.floor(1073741824 / r2);
    const a = st.ba[j];
    const cx0 = Math.max(0, (st.bx[j] - r) >> 5);
    const cx1 = Math.min(FW - 1, (st.bx[j] + r) >> 5);
    const cy0 = Math.max(0, (st.by[j] - r) >> 5);
    const cy1 = Math.min(FH - 1, (st.by[j] + r) >> 5);
    for (let cy = cy0; cy <= cy1; cy++) {
      const dy = cy * 32 + 16 - st.by[j];
      const dy2 = dy * dy;
      if (dy2 >= r2) continue;
      for (let cx = cx0; cx <= cx1; cx++) {
        const dx = cx * 32 + 16 - st.bx[j];
        const d2 = dx * dx + dy2;
        if (d2 >= r2) continue;
        const q = (d2 * inv) >> 20;
        const i = cy * FW + cx;
        const f = st.F[i] + ((a * DOME[q]) >> 10);
        st.F[i] = f > 8191 ? 8191 : f;
      }
    }
  }
}

// a finger lands at (x, y), in sixteenths of an LED
function touch(st, x, y) {
  for (let f = 0; f < NFI; f++) {
    if (st.fon[f]) continue;
    st.fon[f] = 1;
    st.fx[f] = x << 8;
    st.fy[f] = y << 8;
    st.fh[f] = rndInt(st, 1024) << 10;
    st.fp[f] = 0;
    st.fl[f] = 45 + rndInt(st, 60);
    st.fn[f] = 0;
    st.fd[f] = 0;
    return;
  }
}

// the hand's way of moving now, between the two of the four that Hand sits between
const HP = new Int32Array(6);
function handParams(st) {
  const u = (st.k1 + 4096) * 3; // 0..24576, 8192 a stretch
  let k = u >> 13;
  if (k > 2) k = 2;
  const t = u - (k << 13);
  const a = HAND[k];
  const b = HAND[k + 1];
  for (let i = 0; i < 6; i++) HP[i] = a[i] + (((b[i] - a[i]) * t) >> 13);
}

// where the finger touches, in 256ths of an LED, at its path point plus the swing
function fingerAt(st, f, out) {
  const p = st.fp[f];
  const grow = (HP[5] * (p >> 10)) >> 10; // sixteenths of an LED added by the turns so far
  const a = HP[1] + grow;
  const b = HP[2] + grow;
  const c = cosP(p);
  const s = sinP(p) + (((triP(p) - sinP(p)) * HP[4]) >> 8);
  const along = (a * c) >> 10; // 256ths of an LED
  const across = (b * s) >> 10;
  const hc = cosP(st.fh[f]);
  const hs = sinP(st.fh[f]);
  out[0] = st.fx[f] + ((along * hc - across * hs) >> 14);
  out[1] = st.fy[f] + ((along * hs + across * hc) >> 14);
}

// grease from one touch at (x, y) in 256ths of an LED
function stamp(st, x, y) {
  const x0 = Math.max(0, (x >> 8) - 2);
  const x1 = Math.min(W - 1, (x >> 8) + 2);
  const y0 = Math.max(0, (y >> 8) - 2);
  const y1 = Math.min(H - 1, (y >> 8) + 2);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = ((yy << 8) + 128 - y) >> 4;
    const dy2 = dy * dy;
    if (dy2 >= 576) continue;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = ((xx << 8) + 128 - x) >> 4;
      const d2 = dx * dx + dy2;
      if (d2 >= 576) continue;
      const g = GREASE[d2];
      const i = yy * W + xx;
      if (st.G[i] < g) st.G[i] = g;
    }
  }
}

const PT = [0, 0];
function drawFingers(st) {
  for (let f = 0; f < NFI; f++) {
    if (!st.fon[f]) continue;
    for (let sub = 0; sub < 4; sub++) {
      // the path point drifts on and its heading wanders, and turns back off the edges of the glass
      st.fh[f] = (st.fh[f] + ((rndInt(st, 2049) - 1024) << 2)) & 1048575;
      const hc = cosP(st.fh[f]);
      const hs = sinP(st.fh[f]);
      st.fx[f] += (HP[0] * hc) >> 14;
      st.fy[f] += (HP[0] * hs) >> 14;
      if ((st.fx[f] < 2560 && hc < 0) || (st.fx[f] > 13824 && hc > 0)) st.fh[f] = (524288 - st.fh[f]) & 1048575;
      if ((st.fy[f] < 2560 && hs < 0) || (st.fy[f] > 30208 && hs > 0)) st.fh[f] = (1048576 - st.fh[f]) & 1048575;
      st.fp[f] += HP[3] >> 2;
      fingerAt(st, f, PT);
      let x = PT[0];
      let y = PT[1];
      if (x < 256) x = 256;
      if (x > 16127) x = 16127;
      if (y < 256) y = 256;
      if (y > 32511) y = 32511;
      if (st.fd[f]) {
        // fill the gap from the last touch in quarter-LED steps
        const dx = x - st.fox[f];
        const dy = y - st.foy[f];
        const ax = dx < 0 ? -dx : dx;
        const ay = dy < 0 ? -dy : dy;
        const n = ((ax > ay ? ax : ay) >> 6) + 1;
        for (let k = 1; k <= n; k++) stamp(st, st.fox[f] + Math.trunc((dx * k) / n), st.foy[f] + Math.trunc((dy * k) / n));
      } else stamp(st, x, y);
      st.fox[f] = x;
      st.foy[f] = y;
      st.fd[f] = 1;
    }
    st.fn[f]++;
    if (st.fn[f] >= st.fl[f]) st.fon[f] = 0;
  }
}

function step(st) {
  st.age++;
  handParams(st);
  // breaths: small ones often, big ones seldom
  const bq = st.k2 >> 2; // 0..4096
  // when little of the glass is fogged the next breath comes sooner
  st.bwait -= st.cov < FN >> 2 ? 3 : 1;
  if (st.bwait <= 0) {
    const r = 128 + ((bq * 512) >> 12); // 8..40 LEDs
    // of three places, the breath lands on the one with the least fog
    let x = 0;
    let y = 0;
    let best = 1 << 30;
    for (let c = 0; c < 3; c++) {
      const cx = 64 + rndInt(st, 896);
      const cy = 96 + rndInt(st, 1856);
      const f = st.F[(cy >> 5) * FW + (cx >> 5)];
      if (f < best) {
        best = f;
        x = cx;
        y = cy;
      }
    }
    breathe(st, x, y, r, 5600, 12);
    if (rndInt(st, 4) < 3) touch(st, (x + (((rndInt(st, 512) - 256) * r) >> 9)) >> 4, (y + (((rndInt(st, 512) - 256) * r) >> 9)) >> 4);
    const mean = 28 + ((bq * 70) >> 12);
    st.bwait = mean + rndInt(st, mean);
  }
  // now and then a long sigh fogs most of the glass at once
  if (--st.swait <= 0) {
    breathe(st, 512, 1024, 1040 + rndInt(st, 240), 7200, 18);
    touch(st, 16 + rndInt(st, 32), 24 + rndInt(st, 80));
    st.swait = 1200 + rndInt(st, 1800);
  }
  // and now and then a sleeve wipes a broad band clean, grease and all
  if (st.wt > 0) {
    st.wt--;
    st.wx += st.wdx;
    st.wy += st.wdy;
    const cx = st.wx >> 4;
    const cy = st.wy >> 4;
    for (let y = Math.max(0, cy - 10); y <= Math.min(H - 1, cy + 10); y++)
      for (let x = Math.max(0, cx - 10); x <= Math.min(W - 1, cx + 10); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > 100) continue;
        st.G[y * W + x] >>= 3;
        st.F[(y >> 1) * FW + (x >> 1)] >>= 1;
      }
  } else if (--st.wwait <= 0) {
    const fromLeft = rndInt(st, 2);
    st.wx = fromLeft ? -160 : 1184;
    st.wy = 160 + rndInt(st, 1728);
    st.wdx = fromLeft ? 70 : -70;
    st.wdy = rndInt(st, 41) - 20;
    st.wt = 20;
    st.wwait = 1800 + rndInt(st, 2400);
  }
  grow(st);
  drawFingers(st);
  // the cold bottom edge of the glass holds a band of fog that rises and falls, lower the faster the glass dries
  st.cp1 = (st.cp1 + 361) & 1048575;
  st.cp2 = (st.cp2 + 853) & 1048575;
  st.cp3 = (st.cp3 + 227) & 1048575;
  const hb = 288 + ((224 * sinP(st.cp1)) >> 14) + ((128 * sinP(st.cp2)) >> 14) - ((st.k3 * 160) >> 12);
  if (hb > 0)
    for (let cx = 0; cx < FW; cx++) {
      // its top, in sixteenths of an LED, waves along the glass
      const e = (H << 4) - hb + ((64 * sinP(st.cp3 + cx * 24576)) >> 14) + ((32 * sinP(cx * 57344 - st.cp2)) >> 14);
      for (let cy = FH - 1; cy >= 0; cy--) {
        const d = cy * 32 + 16 - e;
        if (d <= -64) break;
        const fl = Math.min(4800, (d + 64) * 30);
        const i = cy * FW + cx;
        if (st.F[i] < fl) st.F[i] = fl;
      }
    }
  // the fog dries
  const u = (st.k3 + 4096) >> 10; // 0..8
  const fr = (st.k3 + 4096) & 1023;
  const dry = u >= 8 ? DRY[8] : DRY[u] + (((DRY[u + 1] - DRY[u]) * fr) >> 10);
  let cov = 0;
  for (let i = 0; i < FN; i++) {
    const f = st.F[i] - dry;
    st.F[i] = f > 0 ? f : 0;
    if (f > 1024) cov++;
  }
  st.cov = cov;
  // the grease wears
  if (st.age % AGEP === 0) for (let i = 0; i < W * H; i++) if (st.G[i]) st.G[i]--;
  // the lamps behind the glass wander
  for (let l = 0; l < NLI; l++) {
    st.lp[l * 4] = (st.lp[l * 4] + LRX[l]) & 1048575;
    st.lp[l * 4 + 1] = (st.lp[l * 4 + 1] + LRY[l]) & 1048575;
    st.lp[l * 4 + 2] = (st.lp[l * 4 + 2] + LRI[l]) & 1048575;
    st.lp[l * 4 + 3] = (st.lp[l * 4 + 3] + LRC[l]) & 1048575;
  }
}

function placeLamps(st) {
  for (let l = 0; l < NLI; l++) {
    st.lx[l] = (LCX[l] << 4) + ((LAX[l] * sinP(st.lp[l * 4])) >> 10);
    st.ly[l] = (LCY[l] << 4) + ((LAY[l] * sinP(st.lp[l * 4 + 1])) >> 10);
    st.li[l] = 200 + ((56 * sinP(st.lp[l * 4 + 2])) >> 14);
    // its colour, between two of the six round the ring
    const c = st.lp[l * 4 + 3] * 6;
    const k = c >> 20;
    const t = (c >> 12) & 255;
    const a = k * 3;
    const b = k >= 5 ? 0 : a + 3;
    for (let ch = 0; ch < 3; ch++) st.lc[l * 3 + ch] = PAL[a + ch] + (((PAL[b + ch] - PAL[a + ch]) * t) >> 8);
  }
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
    // the first frame opens on a breath
    breathe(st, 512, 960, 448, 6400, 10);
    touch(st, 32, 60);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// one frame's fog and lamp glow by cell, the grease seen by level, and one row of each
const CFV = new Int32Array(FN);
const CB = new Int32Array(FN * 3);
const VIS = new Int32Array(256);
const VF = new Int32Array(FW);
const V0 = new Int32Array(FW);
const V1 = new Int32Array(FW);
const V2 = new Int32Array(FW);
const RC0 = new Int32Array(W);
const RC1 = new Int32Array(W);
const RC2 = new Int32Array(W);
const LC = new Int32Array(NLI * 3);

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  placeLamps(st);
  for (let i = 0; i < FN; i++) {
    const f = st.F[i];
    CFV[i] = (FOGV[f >> 4] * st.TEX[i]) >> 8;
  }
  // the grease that keeps the fog off: none at the threshold, rising so that a line keeps the fog off fully for its first 60% and then fades
  const u = st.k4 >> 8;
  const thr = u >= 16 ? THR[16] : THR[u] + (((THR[u + 1] - THR[u]) * (st.k4 & 255)) >> 8);
  for (let g = 0; g < 256; g++) {
    const d = g - thr;
    VIS[g] = d <= 0 ? 0 : Math.min(256, Math.floor((d * 410) / (255 - thr)));
  }
  // each lamp's glow, wide and soft, reckoned by cell
  CB.fill(0);
  for (let l = 0; l < NLI; l++) {
    const li = st.li[l];
    const cr = (st.lc[l * 3] * li) >> 8;
    const cg = (st.lc[l * 3 + 1] * li) >> 8;
    const cb = (st.lc[l * 3 + 2] * li) >> 8;
    LC[l * 3] = cr;
    LC[l * 3 + 1] = cg;
    LC[l * 3 + 2] = cb;
    const lx = st.lx[l];
    const ly = st.ly[l];
    const cy0 = Math.max(0, (ly - 640) >> 5);
    const cy1 = Math.min(FH - 1, (ly + 640) >> 5);
    const cx0 = Math.max(0, (lx - 640) >> 5);
    const cx1 = Math.min(FW - 1, (lx + 640) >> 5);
    for (let cy = cy0; cy <= cy1; cy++) {
      const dy = cy * 32 + 16 - ly;
      const dy2 = dy * dy;
      if (dy2 >= BR2) continue;
      for (let cx = cx0; cx <= cx1; cx++) {
        const dx = cx * 32 + 16 - lx;
        const d2 = dx * dx + dy2;
        if (d2 >= BR2) continue;
        const bl = BLOOM[d2 >> 9];
        const i = (cy * FW + cx) * 3;
        CB[i] += (bl * cr) >> 11;
        CB[i + 1] += (bl * cg) >> 11;
        CB[i + 2] += (bl * cb) >> 11;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    // the four cells round each LED, 3/4 of its own and 1/4 of the next nearest both ways: first down the column, then along the row
    const cy = y >> 1;
    const ny = y & 1 ? Math.min(FH - 1, cy + 1) : Math.max(0, cy - 1);
    const r0 = cy * FW;
    const r1 = ny * FW;
    for (let c = 0; c < FW; c++) {
      VF[c] = CFV[r0 + c] * 3 + CFV[r1 + c];
      const a = (r0 + c) * 3;
      const b = (r1 + c) * 3;
      V0[c] = CB[a] * 3 + CB[b];
      V1[c] = CB[a + 1] * 3 + CB[b + 1];
      V2[c] = CB[a + 2] * 3 + CB[b + 2];
    }
    // the lamps' sharp cores, on the few rows they reach
    const yc = y * 16 + 8;
    let cores = 0;
    for (let l = 0; l < NLI; l++) {
      const dy = yc - st.ly[l];
      const dy2 = dy * dy;
      if (dy2 >= CR2) continue;
      if (!cores) {
        RC0.fill(0);
        RC1.fill(0);
        RC2.fill(0);
        cores = 1;
      }
      const lx = st.lx[l];
      const x0 = Math.max(0, (lx - 39) >> 4);
      const x1 = Math.min(W - 1, (lx + 39) >> 4);
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - lx;
        const d2 = dx * dx + dy2;
        if (d2 >= CR2) continue;
        const co = CORE[d2 >> 2];
        RC0[x] += (co * LC[l * 3]) >> 9;
        RC1[x] += (co * LC[l * 3 + 1]) >> 9;
        RC2[x] += (co * LC[l * 3 + 2]) >> 9;
      }
    }
    const gr = y * W;
    for (let x = 0; x < W; x++) {
      const cx = x >> 1;
      const nx = x & 1 ? Math.min(FW - 1, cx + 1) : Math.max(0, cx - 1);
      const fc = (VF[cx] * 3 + VF[nx]) >> 4;
      const b0 = (V0[cx] * 3 + V0[nx]) >> 4;
      const b1 = (V1[cx] * 3 + V1[nx]) >> 4;
      const b2 = (V2[cx] * 3 + V2[nx]) >> 4;
      // clear glass: the dark, each lamp's sharp core and a faint glow; fog: its own pale light and the lamps' glow spread wide
      let r = BASE[0] + (b0 >> 3);
      let g = BASE[1] + (b1 >> 3);
      let b = BASE[2] + (b2 >> 3);
      if (cores) {
        r += RC0[x];
        g += RC1[x];
        b += RC2[x];
      }
      if (fc > 0) {
        const v = VIS[st.G[gr + x]];
        const f0 = AMB[0] + b0;
        const f1 = AMB[1] + b1;
        const f2 = AMB[2] + b2;
        if (v === 0) {
          // no grease here: the fog lies whole
          r += ((f0 - r) * fc) >> 8;
          g += ((f1 - g) * fc) >> 8;
          b += ((f2 - b) * fc) >> 8;
        } else if (v < 256) {
          const fv = (fc * (256 - v)) >> 8;
          const rim = (fc * ((v * (256 - v)) >> 8)) >> 8;
          r += (((f0 - r) * fv) >> 8) + ((f0 * rim) >> 7);
          g += (((f1 - g) * fv) >> 8) + ((f1 * rim) >> 7);
          b += (((f2 - b) * fv) >> 8) + ((f2 * rim) >> 7);
        }
      }
      if (r > 2047) r = 2047;
      if (g > 2047) g = 2047;
      if (b > 2047) b = 2047;
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
