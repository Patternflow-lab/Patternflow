// ===== Patternflow pattern =====
// Title:   Spark Test
// Family:  sparktest
// Idea:    An angle grinder sweeps along a steel plate and throws its sparks in a long falling fan, and the steel decides what the sparks do: plain iron throws straw-yellow lines that run out and die, medium carbon forks them, tool steel bursts almost every one into a white star.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the metalworker's spark test for identifying steel by the sparks it throws on a grinding wheel (carbon bursts, forks and straw-coloured carrier lines); incandescent cooling after the black-body colours of heated iron; the picture original, pattern round 361
// Round:   363
// ===============================
// @matrix 64x128
// @knobs Steel=-1..1, Press=0..4, Throw=-1..1, Aim=-1..1
//
// Knob 1: Steel. What is being cut. At the bottom it is plain iron: a few long straw-yellow lines and no bursts.
//   In the middle it is medium carbon and many of the lines fork. At the top it is tool steel and almost every
//   spark ends in a white star.
// Knob 2: Press. How hard the wheel is pushed. At the bottom a light touch throws a thin trickle; turned up the
//   fan thickens into a torrent and heavy red chunks come with it.
// Knob 3: Throw. The wheel's speed at the rim. At the bottom the sparks leave slowly and fall in short heavy arcs;
//   turned up they fly out flat and far across the panel.
// Knob 4: Aim. Where the jet points. At the bottom the sparks drop straight down; turned up the fan lies over
//   toward the right edge.

const W = 64;
const H = 128;
const NP = 1800; // sparks alive at once
const STEP_US = 16667; // the sparks are moved sixty times a second whatever the frame rate is
const FLOORY = 118; // the floor row
const FLOORQ = FLOORY * 256;
const XMIN = 5 * 256;
const XMAX = 14 * 256;
const KY = 14; // the row of the first cut

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

// heat to colour: black, red, orange, yellow, white
const HK = [
  [0, 0, 0, 0],
  [22, 0, 0, 0],
  [34, 90, 4, 0],
  [60, 235, 35, 0],
  [90, 255, 95, 0],
  [130, 255, 170, 20],
  [170, 255, 215, 80],
  [210, 255, 240, 160],
  [245, 255, 250, 215],
  [255, 255, 255, 240],
];
const PAL = new Uint8Array(256 * 3);
for (let s = 0; s < HK.length - 1; s++) {
  const a = HK[s], b = HK[s + 1];
  for (let i = a[0]; i <= b[0]; i++) {
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    PAL[i * 3] = a[1] + (((b[1] - a[1]) * f) >> 8);
    PAL[i * 3 + 1] = a[2] + (((b[2] - a[2]) * f) >> 8);
    PAL[i * 3 + 2] = a[3] + (((b[3] - a[3]) * f) >> 8);
  }
}

// the glow the floor takes from the sparks, by rows below the floor line
const FLG = new Uint8Array(16);
for (let i = 0; i < 16; i++) FLG[i] = ((16 - i) * (16 - i) * 255) >> 8;

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    acc: 0,
    xs: 1,
    np: 0,
    PX: new Int32Array(NP), PY: new Int32Array(NP),
    VX: new Int16Array(NP), VY: new Int16Array(NP),
    PH: new Uint16Array(NP), PC: new Uint16Array(NP),
    PD: new Uint8Array(NP), PL: new Uint8Array(NP), PT: new Uint8Array(NP), PB: new Uint8Array(NP),
    HB: new Uint8Array(W * H),
    KBL: new Uint8Array(3 * W), // the glowing edge of the last three cuts
    KR: new Uint8Array([KY, 255, 255]),
    kl: 0, cut: KY, cutT: 1800, sy0: KY * 256, stp: 0, lifted: false,
    FG: new Uint8Array(W),
    GS: new Uint8Array(W), // the floor glow spread sideways, made each frame
    sx: 10 * 256, svx: 0, svt: 56, dirT: 360,
    ph0: 0x10000000, ph1: 0x66000000,
    m: new Uint32Array([0x00000000, 0x40000000, 0x80000000, 0xc0000000, 0x20000000, 0x90000000]),
    aOff: 0, vMul: 256, rMul: 256,
    sy: KY * 256,
    spawnAcc: 0,
    evt: 3000, eve: -1,
    // the knobs, this frame
    s: 128, pq: 128, wq: 128, aq: 135, dk: 64,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  st.xs = (rnd32() | 1) >>> 0;
}

function rnd(st) {
  let x = st.xs;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  st.xs = x;
  return x;
}

// one anti-aliased dab of heat, a quarter-LED accurate
function dab(HB, X, Y, h) {
  const ix = X >> 8, iy = Y >> 8;
  if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return;
  const fx = X & 255, fy = Y & 255;
  const i = iy * W + ix;
  const gx = 256 - fx, gy = 256 - fy;
  let v = (h * ((gx * gy) >> 8)) >> 8;
  if (v > HB[i]) HB[i] = v;
  v = (h * ((fx * gy) >> 8)) >> 8;
  if (v > HB[i + 1]) HB[i + 1] = v;
  v = (h * ((gx * fy) >> 8)) >> 8;
  if (v > HB[i + W]) HB[i + W] = v;
  v = (h * ((fx * fy) >> 8)) >> 8;
  if (v > HB[i + W + 1]) HB[i + W + 1] = v;
}

function seg(HB, x0, y0, x1, y1, h) {
  const dx = x1 - x0, dy = y1 - y0;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  let n = (ax > ay ? ax : ay) >> 7; // a dab every half LED
  if (n < 1) n = 1;
  if (n > 40) n = 40;
  const sx = Math.trunc(dx / n), sy = Math.trunc(dy / n);
  let x = x0, y = y0;
  for (let k = 0; k <= n; k++) {
    dab(HB, x, y, h);
    x += sx;
    y += sy;
  }
}

function spawnSpark(st, kind) {
  if (st.np >= NP) return;
  const i = st.np++;
  const r1 = rnd(st), r2 = rnd(st), r3 = rnd(st);
  const tri = (r1 & 0xffff) + (r1 >>> 16) - 65535;
  const spread = 260 + ((st.pq * 80) >> 8);
  const a = st.a0 + st.aOff + ((tri * spread) >> 16);
  let sp = (((st.vb * st.vMul) >> 8) * (200 + (r2 & 127))) >> 8;
  if (kind === 1) sp = (sp * (130 + ((r2 >>> 8) & 63))) >> 8;
  if (st.eve >= 0) sp = (sp * 288) >> 8;
  st.VX[i] = ((sp * SIN[a & 4095]) >> 14) + st.svx;
  st.VY[i] = (sp * SIN[(a + 1024) & 4095]) >> 14;
  st.PX[i] = st.sx + (((r2 >>> 16) & 255) - 128);
  st.PY[i] = st.sy + (((r2 >>> 24) & 255) - 128);
  let life, h0;
  if (kind === 1) {
    life = 130 + (r3 & 31);
    h0 = 170 + ((r3 >>> 5) & 31);
    st.PD[i] = 5;
    st.PB[i] = 0;
  } else {
    life = st.life + ((r3 >>> 5) & 15);
    h0 = st.h0 - ((r3 >>> 9) & 31);
    st.PD[i] = 12 + ((r3 >>> 13) & 15);
    st.PB[i] = (((r3 >>> 17) & 255) < st.pb) ? 14 + ((r3 >>> 25) % (life - 30)) : 0;
  }
  st.PL[i] = life;
  st.PH[i] = h0 << 4;
  st.PC[i] = Math.floor(((h0 - (kind === 1 ? 70 : 150)) << 4) / life);
  st.PT[i] = kind;
}

function burst(st, i) {
  const x = st.PX[i], y = st.PY[i], vx = st.VX[i] >> 1, vy = st.VY[i] >> 1;
  dab(st.HB, x, y, 255);
  const n = st.nf + (rnd(st) & 3);
  for (let k = 0; k < n; k++) {
    if (st.np >= NP) break;
    const j = st.np++;
    const r1 = rnd(st), r2 = rnd(st);
    const a = r1 & 4095;
    const sp = 250 + (r1 >>> 12 & 127) + ((r1 >>> 19 & 127));
    st.VX[j] = vx + ((sp * SIN[a]) >> 14);
    st.VY[j] = vy + ((sp * SIN[(a + 1024) & 4095]) >> 14);
    st.PX[j] = x;
    st.PY[j] = y;
    const life = 14 + (r2 & 7) + ((r2 >>> 3) & 7);
    st.PL[j] = life;
    st.PH[j] = 255 << 4;
    st.PC[j] = Math.floor((195 << 4) / life);
    st.PD[j] = 24;
    st.PT[j] = 2;
    st.PB[j] = 0;
  }
}

function kill(st, i) {
  const l = --st.np;
  if (i !== l) {
    st.PX[i] = st.PX[l]; st.PY[i] = st.PY[l]; st.VX[i] = st.VX[l]; st.VY[i] = st.VY[l];
    st.PH[i] = st.PH[l]; st.PC[i] = st.PC[l]; st.PD[i] = st.PD[l]; st.PL[i] = st.PL[l];
    st.PT[i] = st.PT[l]; st.PB[i] = st.PB[l];
  }
}

function stepSim(st) {
  const { HB, KBL, KR, FG } = st;
  st.stp++;
  // every minute or so the wheel slides down the plate to a new line, and the edge it leaves glows
  st.cutT--;
  if (st.cutT <= 0) {
    st.cutT = 1500 + (rnd(st) % 2400);
    st.cut = 10 + ((st.cut - 10 + 8 + (rnd(st) % 14)) % 26);
    st.kl = (st.kl + 1) % 3;
    KR[st.kl] = st.cut;
    KBL.fill(0, st.kl * W, st.kl * W + W);
  }
  const ty = st.cut * 256;
  st.sy0 += (ty - st.sy0) >> 5;
  st.lifted = Math.abs(ty - st.sy0) > 384;
  // the wheel moves along the plate
  st.dirT--;
  if (st.dirT <= 0) {
    st.dirT = 360 + (rnd(st) % 480);
    st.svt = -st.svt;
  }
  if (st.sx < XMIN && st.svt < 0) st.svt = -st.svt;
  if (st.sx > XMAX && st.svt > 0) st.svt = -st.svt;
  st.svx += (st.svt - st.svx) >> 4;
  st.sx += st.svx;
  st.ph0 = (st.ph0 + 9000000) >>> 0;
  st.ph1 = (st.ph1 + 21000000) >>> 0;
  st.sy = st.sy0 + ((SIN[st.ph0 >>> 20] * 300) >> 14) + ((SIN[st.ph1 >>> 20] * 120) >> 14);
  // the hand: six slow motions that never line up, so the jet is never quite where it was
  const m = st.m;
  m[0] = (m[0] + 2309000) >>> 0;
  m[1] = (m[1] + 1352000) >>> 0;
  m[2] = (m[2] + 1747000) >>> 0;
  m[3] = (m[3] + 980000) >>> 0;
  m[4] = (m[4] + 2650000) >>> 0;
  m[5] = (m[5] + 1180000) >>> 0;
  st.aOff = (SIN[m[0] >>> 20] * 40 + SIN[m[1] >>> 20] * 24) >> 14;
  st.vMul = 256 + ((SIN[m[2] >>> 20] * 40 + SIN[m[3] >>> 20] * 20) >> 14);
  st.rMul = 256 + ((SIN[m[4] >>> 20] * 28 + SIN[m[5] >>> 20] * 16) >> 14);

  // now and then the wheel bites and the jet thickens
  st.evt--;
  if (st.eve < 0 && st.evt <= 0) {
    st.eve = 72;
    st.evt = 2700 + (rnd(st) % 4200);
  }
  let surge = 256;
  if (st.eve >= 0) {
    surge = 640;
    if (--st.eve < 0) st.eve = -1;
  }

  // everything cools a little
  const dk = st.dk;
  for (let i = 0; i < W * H; i++) {
    const v = HB[i];
    if (v) HB[i] = v - ((v * dk) >> 8) - 1;
  }
  for (let x = 0; x < W; x++) {
    const f = FG[x];
    if (f) FG[x] = f - (f >> 4) - 1;
  }
  if ((st.stp & 1) === 0) {
    for (let i = 0; i < 3 * W; i++) {
      const k = KBL[i];
      if (k) KBL[i] = k - (k >> 6) - 1;
    }
  }
  // the cut itself
  if (!st.lifted) {
    const cx = st.sx >> 8;
    for (let d = -1; d <= 1; d++) {
      const x = cx + d;
      if (x >= 0 && x < W) KBL[st.kl * W + x] = 130 - ((d < 0 ? -d : d) * 20);
    }
  }
  {
    const fr = rnd(st);
    const ch = 200 + (fr & 55);
    dab(HB, st.sx, st.sy, ch);
    dab(HB, st.sx + 128, st.sy, ch >> 1);
    dab(HB, st.sx - 128, st.sy, ch >> 1);
    dab(HB, st.sx, st.sy + 128, ch >> 1);
    dab(HB, st.sx, st.sy - 128, ch >> 1);
  }

  // new sparks
  st.spawnAcc += (((st.rate * st.rMul) >> 8) * surge) >> 8;
  while (st.spawnAcc >= 256) {
    st.spawnAcc -= 256;
    const r = rnd(st);
    spawnSpark(st, (r & 255) < ((st.chunkP * (surge > 256 ? 3 : 1))) ? 1 : 0);
  }

  // the sparks fly
  const { PX, PY, VX, VY, PH, PC, PD, PL, PT, PB } = st;
  let i = 0;
  while (i < st.np) {
    const x0 = PX[i], y0 = PY[i];
    let vx = VX[i], vy = VY[i];
    const t = PT[i];
    let x1 = x0, y1 = y0;
    if (t !== 3) {
      vy += 12;
      const d = PD[i];
      vx -= (vx * d) >> 12;
      vy -= (vy * d) >> 12;
      VX[i] = vx;
      VY[i] = vy;
      x1 = x0 + vx;
      y1 = y0 + vy;
    }
    let hq = PH[i];
    const dc = PC[i];
    hq = hq > dc ? hq - dc : 0;
    PH[i] = hq;
    const pl = PL[i] - 1;
    PL[i] = pl;
    if (pl <= 0 || hq < (28 << 4) || x1 < 0 || x1 > W * 256 - 256 || y1 < 0) {
      kill(st, i);
      continue;
    }
    if (t === 0 && PB[i] > 0 && --PB[i] === 0) {
      PX[i] = x1; PY[i] = y1;
      burst(st, i);
      kill(st, i);
      continue;
    }
    if (y1 >= FLOORQ && t !== 3) {
      // lands on the floor
      const fx = x1 >> 8;
      const fgv = FG[fx] + 80;
      FG[fx] = fgv > 255 ? 255 : fgv;
      const r = rnd(st);
      if (t === 2 || (r & 3) !== 0 || -vy < 0) {
        dab(HB, x1, FLOORQ, hq >> 4);
        kill(st, i);
        continue;
      }
      vy = -((vy * (50 + ((r >>> 4) & 63))) >> 8);
      vx = ((vx * 190) >> 8) + (((r >>> 12) & 127) - 64);
      VX[i] = vx; VY[i] = vy;
      y1 = FLOORQ - 1;
      PH[i] = (hq * 3) >> 2;
      if (-vy < 90) {
        PT[i] = 3;
        VX[i] = 0; VY[i] = 0;
        PL[i] = 50 + ((r >>> 20) & 127);
        PC[i] = 6;
      }
    }
    PX[i] = x1; PY[i] = y1;
    if (t === 3) dab(HB, x1, y1, hq >> 4);
    else seg(HB, x0, y0, x1, y1, hq >> 4);
    i++;
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const s = Math.floor((v0 + 1) * 128 + 0.5); // steel, 0..256
  const pq = Math.floor(v1 * 64 + 0.5); // press, 0..256
  const wq = Math.floor((v2 + 1) * 128 + 0.5); // throw, 0..256
  const aq = Math.floor((v3 + 1) * 128 + 0.5); // aim, 0..256
  st.s = s; st.pq = pq; st.wq = wq; st.aq = aq;
  st.a0 = (aq * 800) >> 8;
  st.vb = 400 + ((wq * 300) >> 8);
  st.rate = (260 + ((pq * 800) >> 8)) * (180 + ((s * 100) >> 8)) >> 8;
  st.pb = s <= 40 ? 0 : Math.min(230, ((s - 40) * 328) >> 8);
  st.nf = 3 + ((s * 5) >> 8);
  st.h0 = 238 + ((s * 17) >> 8);
  st.life = 95 - ((s * 40) >> 8);
  st.chunkP = 14 + ((256 - wq) >> 3);
  st.dk = 40 + (((s < 128 ? s : 128) * 24) >> 7); // plain iron keeps its trails hot a little longer

  const us = Math.round(dt * 1e6);
  st.acc += us;
  let steps = 0;
  if (!st.init) {
    st.init = true;
    steps = 150; // the jet is already running when the panel wakes
    st.acc = 0;
  }
  while (st.acc >= STEP_US && steps < 6) {
    st.acc -= STEP_US;
    steps++;
  }
  if (st.acc > STEP_US * 4) st.acc = 0;
  for (let k = 0; k < steps; k++) stepSim(st);
}

// ---------------------------------------------------------------- draw
export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const { HB, KBL, KR, FG, GS } = st;
  for (let x = 0; x < W; x++) {
    const a = FG[x < 2 ? 0 : x - 2], b = FG[x < 1 ? 0 : x - 1], c = FG[x], d = FG[x > W - 2 ? W - 1 : x + 1], e = FG[x > W - 3 ? W - 1 : x + 2];
    GS[x] = ((a + 2 * b + 3 * c + 2 * d + e) * 57) >> 9;
  }
  for (let y = 0; y < H; y++) {
    const yo = y * W;
    const fd = y - FLOORY;
    let kl = -1, kerf = 0;
    for (let l = 0; l < 3; l++) {
      if (y === KR[l]) { kl = l; kerf = 256; } else if (y === KR[l] + 1) { kl = l; kerf = 140; }
    }
    for (let x = 0; x < W; x++) {
      let h = HB[yo + x];
      if (kl >= 0) {
        const kk = (KBL[kl * W + x] * kerf) >> 8;
        if (kk > h) h = kk;
      }
      let r = PAL[h * 3], g = PAL[h * 3 + 1], b = PAL[h * 3 + 2];
      if (fd >= 0 && fd < 10) {
        const gl = (GS[x] * FLG[fd]) >> 8;
        r += (gl * 255) >> 8; g += (gl * 110) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
