// ===== Patternflow pattern =====
// Title:   Dropout
// Family:  mood
// Idea:    A dark wall striped by light through the blinds, a red lamp throbbing like a heartbeat and a pale line of light, sent through a video codec that keeps losing its keyframes: each frame's motion drags square blocks of the old picture across the panel, every beat throws them out from the lamp, and the heart beats faster the longer the stream goes without a clean frame, until a keyframe wipes the picture clean and the pulse drops back.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Datamoshing, the glitch made by dropping the intra frames of a motion-compensated video stream so its motion vectors move stale pixels (Takeshi Murata, Monster Movie, 2005, and Paul B. Davis's datamosh music videos, years from memory); the codec here is a toy one, original, a mood study
// Round:   382
// ===============================
// @matrix 64x128
// @knobs Keyframes=-1..1, Blocks=0..4, Drift=-1..1, Pulse=0..1
//
// Knob 1: Keyframes. How often the stream heals. At -1 almost never: the blinds break into a field of blocks that only drifts, and the heart climbs to 94 a minute and stays there; at 0, the opening, a clean frame comes every nine seconds or so and some blocks are mended between; at 1 one comes every two or three seconds and the picture only tears in passing.
// Knob 2: Blocks. The size of the codec's blocks: 4 LEDs a side up to about 1.3, 8 at the opening, 16 from about 2.7.
// Knob 3: Drift. How the motion vectors move. At 0 they swirl in slow shearing currents; toward -1 every block slides down and the picture melts; toward 1 each block is thrown its own way and the picture shatters.
// Knob 4: Pulse. How hard each heartbeat hits the stream. At 0 it only brightens the lamp and nudges the blocks; at 0.06, the opening, every lub throws the picture a few LEDs out from the lamp; toward 1 each beat bursts it outward and splits its red from its blue.

const W = 64;
const H = 128;
const N = W * H;
const MAXB = (W / 4) * (H / 4); // blocks at the smallest size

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

// ---- buffers and tables ----
let CUR = new Uint8Array(N * 3); // the picture the decoder holds
let NXT = new Uint8Array(N * 3);
const SRC = new Uint8Array(N * 3); // what the camera sees this frame
const LAMP = new Uint8Array(1024); // the lamp's light by squared distance, 1/2 LED squared steps
const LINE = new Uint8Array(16); // the line's light by rows off it, Q2
const BEAT = new Uint8Array(1024); // a heartbeat over one turn: lub, dub, rest
const SLAT = new Uint8Array(32); // light through the blinds across one slat
const AX = new Int16Array(MAXB); // each block's motion still owed, Q4
const AY = new Int16Array(MAXB);
const AC = new Int16Array(MAXB); // and its colour slip
const JX = new Int8Array(MAXB); // a thrown block's own way, Q4 a frame
const JY = new Int8Array(MAXB);
const CK = new Int8Array(MAXB); // which way a block's colour channels slip on the beat
const SUMS = new Int32Array(6);

function build(seed) {
  rs = (seed >>> 0) || 1;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i < 1024; i++) {
    // a bright core 9 LEDs across that falls off to a glow reaching most of the wall
    const d2 = i * 2;
    const core = d2 < 81 ? 255 - ((d2 * 60) / 81 | 0) : 0;
    const glow = Math.floor((210 * 500) / (500 + d2 * 4));
    const v = core > glow ? core : glow;
    LAMP[i] = v > 255 ? 255 : v;
  }
  for (let i = 0; i < 16; i++) LINE[i] = i < 4 ? 255 - i * 30 : Math.floor((135 * 16) / (16 + (i - 4) * (i - 4) * 6));
  for (let i = 0; i < 32; i++) {
    // one slat of light through the blinds: 12 of 32 steps lit, soft edges 4 steps wide
    const t = i < 16 ? i : 31 - i;
    SLAT[i] = t >= 10 ? 255 : t >= 6 ? (t - 5) * 51 : 0;
  }
  for (let i = 0; i < 1024; i++) {
    // lub at 0.10 of the beat, dub at 0.30, each a raised bump, the rest a low ember
    let v = 70;
    const a = i - 102, b = i - 307;
    if (a > -60 && a < 60) v += Math.floor(((3600 - a * a) * 185) / 3600);
    if (b > -50 && b < 50) v += Math.floor(((2500 - b * b) * 120) / 2500);
    BEAT[i] = v > 255 ? 255 : v;
  }
  for (let b = 0; b < MAXB; b++) {
    CK[b] = (rnd() % 41) - 20;
    JX[b] = 0;
    JY[b] = 0;
  }
}

function newState() {
  return {
    built: 0, key: 128, bs: 8, lbs: 0, drift: 0, pw: 75,
    tr: 0, tms: 0, beat: 0, ta: 0, tb: 0, tl: 0, tc: 0, ts: 0, tw: 0, tv: 0, tl2: 0, tc2: 0, tg: 0, tt: 0, lx: 32, ly: 58,
    kfOn: 0, kf0: 0, kfNext: 0, kfEnd: 0,
  };
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  const st = params.st;
  st.beat = rnd();
  st.ta = rnd();
  st.tb = rnd();
  st.tl = rnd();
  st.tc = rnd();
  st.ts = rnd();
  st.tw = rnd();
  st.tv = rnd();
  st.tl2 = rnd();
  st.tc2 = rnd();
  st.tg = rnd();
  st.tt = rnd();
  // the panel joins the stream between keyframes: the picture builds out of black from motion and corrections alone, and the first keyframe comes 4 to 8 s in
  st.kfNext = 4000 + (rnd() & 4095);
  CUR.fill(0);
  NXT.fill(0);
  st.built = 1;
}

// what the camera sees: a dark wall striped by light through the blinds, the lamp and the line
function camera(st) {
  const be = BEAT[st.beat >>> 22];
  // the line wanders the height of the panel and the lamp sways, each on two slow turns that never line up
  const ly = 64 + ((SIN[st.tl >>> 22] * 30 + SIN[st.tl2 >>> 22] * 16) >> 14);
  const lx = 32 + ((SIN[st.tc >>> 22] * 10 + SIN[st.tc2 >>> 22] * 6) >> 14);
  const lyy = 58 + ((SIN[((st.tc >>> 22) + 256) & 1023] * 14 + SIN[((st.tc2 >>> 22) + 256) & 1023] * 18) >> 14);
  const lt = (SIN[st.tt >>> 22] * 20) >> 14; // the line tilts, rows across half the width
  st.lx = lx;
  st.ly = lyy;
  const sp = 64 + ((SIN[st.ts >>> 22] * 24) >> 14); // the slats sway as the blind moves
  const kx = 32 + ((SIN[st.tw >>> 22] * 20) >> 14); // and tilt, Q4 steps a column
  const day = 155 + ((SIN[st.tv >>> 22] * 40) >> 14); // the light outside comes and goes
  const gx = (SIN[st.tg >>> 22] * 90) >> 14; // and falls brighter on one side of the wall, a side that turns
  const gy = (SIN[((st.tg >>> 22) + 256) & 1023] * 90) >> 14;
  // the wall and the light through the blinds
  for (let y = 0; y < H; y++) {
    const sly = day - (((y - 64) * gy) >> 7);
    const uy = y * 16;
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const sl = sly - (((x - 32) * gx) >> 6);
      const s = (SLAT[(((x * kx + uy) >> 4) + sp) & 31] * sl) >> 8;
      SRC[o] = 3 + ((s * 40) >> 8);
      SRC[o + 1] = 5 + ((s * 110) >> 8);
      SRC[o + 2] = 12 + ((s * 150) >> 8);
      o += 3;
    }
  }
  // the lamp, over the rows it reaches; every light adds, and a channel stops at 255
  const y0 = lyy - 45 < 0 ? 0 : lyy - 45, y1 = lyy + 45 > H - 1 ? H - 1 : lyy + 45;
  for (let y = y0; y <= y1; y++) {
    const dy2 = (y - lyy) * (y - lyy);
    let o = y * W * 3;
    for (let x = 0; x < W; x++, o += 3) {
      const dx = x - lx;
      const d = (dx * dx + dy2) >> 1;
      if (d >= 1024) continue;
      const l = (LAMP[d] * be) >> 8;
      const r = SRC[o] + l, g = SRC[o + 1] + (l > 200 ? (l - 200) * 2 : 0), b = SRC[o + 2] + (l >> 4);
      SRC[o] = r > 255 ? 255 : r;
      SRC[o + 1] = g > 255 ? 255 : g;
      SRC[o + 2] = b > 255 ? 255 : b;
    }
  }
  // the line, down each column within 15 rows of it
  for (let x = 0; x < W; x++) {
    const c = ly + (((x - 32) * lt) >> 5);
    const ya = c - 15 < 0 ? 0 : c - 15, yb = c + 15 > H - 1 ? H - 1 : c + 15;
    for (let y = ya; y <= yb; y++) {
      const adl = y < c ? c - y : y - c;
      const ln = adl < 4 ? LINE[adl * 4] : LINE[adl] >> 1;
      const o = (y * W + x) * 3;
      const r = SRC[o] + ((ln * 150) >> 8), g = SRC[o + 1] + ((ln * 220) >> 8), b = SRC[o + 2] + ln;
      SRC[o] = r > 255 ? 255 : r;
      SRC[o + 1] = g > 255 ? 255 : g;
      SRC[o + 2] = b > 255 ? 255 : b;
    }
  }
  return be;
}

// one frame of the broken stream
function step(st, ms) {
  st.tms = (st.tms + ms) >>> 0;
  // the heart beats at 54 a minute after a keyframe and a beat faster for every half second the stream goes without one, up to 94
  const since = (st.tms - st.kfEnd) >>> 9;
  const tempo = 54 + (since < 40 ? since : 40) + ((SIN[st.tb >>> 22] * 3) >> 14);
  st.beat = (st.beat + Math.imul(tempo * 71583, ms)) >>> 0;
  st.ta = (st.ta + Math.imul(44739, ms)) >>> 0; // 96 s
  st.tb = (st.tb + Math.imul(28634, ms)) >>> 0; // 150 s
  st.tl = (st.tl + Math.imul(186737, ms)) >>> 0; // 23 s
  st.tc = (st.tc + Math.imul(116508, ms)) >>> 0; // 36.9 s
  st.ts = (st.ts + Math.imul(62138, ms)) >>> 0; // 69 s
  st.tw = (st.tw + Math.imul(32786, ms)) >>> 0; // 131 s
  st.tv = (st.tv + Math.imul(51747, ms)) >>> 0; // 83 s
  st.tl2 = (st.tl2 + Math.imul(72796, ms)) >>> 0; // 59 s
  st.tc2 = (st.tc2 + Math.imul(44278, ms)) >>> 0; // 97 s
  st.tg = (st.tg + Math.imul(38008, ms)) >>> 0; // 113 s
  st.tt = (st.tt + Math.imul(55778, ms)) >>> 0; // 77 s
  const be = camera(st);
  const key = st.key;
  // a keyframe: a clean band sweeps down the panel in half a second
  if (!st.kfOn && ((st.tms - st.kfNext) | 0) >= 0) { st.kfOn = 1; st.kf0 = st.tms; }
  let sweep = -1;
  if (st.kfOn) {
    const a = (st.tms - st.kf0) | 0;
    if (a > 520) {
      st.kfOn = 0;
      st.kfEnd = st.tms;
      // mean wait 60 s at -1, 9 s at the opening, 2.5 s at 1
      const mean = key < 128 ? 60000 - ((51000 * key) >> 7) : 9000 - ((6500 * (key - 128)) >> 7);
      st.kfNext = (st.tms + (mean >> 1) + (rnd() % mean)) >>> 0;
    } else sweep = (a * H) / 480 | 0;
  }
  const B = st.bs;
  const sh = B === 4 ? 2 : B === 8 ? 3 : 4;
  const nbx = W >> sh, nby = H >> sh;
  if (st.lbs !== B) { AX.fill(0); AY.fill(0); AC.fill(0); st.lbs = B; }
  const pRef = key < 128 ? (key * 3) >> 7 : 3 + ((21 * (key - 128)) >> 7); // of 1024, a block a frame
  const pRes = key < 128 ? 3 + ((key * 9) >> 7) : 12 + (((key - 128) * 60) >> 7); // of 256, a block a frame that gets its residual
  const dr = st.drift;
  const adr = dr < 0 ? -dr : dr;
  const pulse = be - 70; // each beat throws the blocks out from the lamp
  const pw = st.pw;
  const lx = st.lx, lyy = st.ly;
  for (let by = 0; by < nby; by++) {
    const py = (by << sh) + (B >> 1);
    const inSweep = sweep >= 0 && py < sweep && py >= sweep - 40;
    for (let bx = 0; bx < nbx; bx++) {
      const b = by * nbx + bx;
      const px = (bx << sh) + (B >> 1);
      const r = rnd();
      // the vectors: a shear flow that swirls, a melt, or a throw
      const sx = (SIN[(py * 7 + (st.ta >>> 22)) & 1023] * 6) >> 14;
      const sy = (SIN[(px * 9 + (st.tb >>> 22)) & 1023] * 6) >> 14;
      if ((r & 0xfc00) === 0) { JX[b] = ((r >>> 16) % 49) - 24; JY[b] = ((r >>> 24) % 49) - 24; }
      let vx, vy;
      if (dr < 0) { vx = (sx * (128 - adr)) >> 7; vy = (sy * (128 - adr) + 18 * adr) >> 7; }
      else { vx = (sx * (128 - adr) + JX[b] * adr) >> 7; vy = (sy * (128 - adr) + JY[b] * adr) >> 7; }
      vx += ((px - lx) * pulse * pw) >> 15;
      vy += ((py - lyy) * pulse * pw) >> 15;
      // and the channels slip apart, a little all the time and far on the beat
      const ax = AX[b] + vx, ay = AY[b] + vy, ac = AC[b] + ((CK[b] * (16 + pulse) * pw) >> 16);
      const mx = ax >> 4, my = ay >> 4, mc = ac >> 4;
      AX[b] = ax - (mx << 4); AY[b] = ay - (my << 4); AC[b] = ac - (mc << 4);
      // most blocks are skipped, some carry a coarse residual, a rare one is sent whole
      const refresh = inSweep || (r & 1023) < pRef;
      const coded = !refresh && ((r >>> 20) & 255) < pRes;
      if (refresh) {
        // sent whole: the camera's picture, nothing predicted
        for (let yy = 0; yy < B; yy++) {
          const o = (((by << sh) + yy) * W + (bx << sh)) * 3;
          for (let i = 0; i < B * 3; i++) NXT[o + i] = SRC[o + i];
        }
        continue;
      }
      // predict: copy the block from where its motion says it came from, the channels from slipped places
      SUMS.fill(0);
      for (let yy = 0; yy < B; yy++) {
        const y = (by << sh) + yy;
        const sy0 = ((y - my) & (H - 1)) * W;
        const sy1 = ((y - my + mc) & (H - 1)) * W;
        for (let xx = 0; xx < B; xx++) {
          const x = (bx << sh) + xx;
          const o = (y * W + x) * 3;
          const sxg = (x - mx) & (W - 1);
          NXT[o] = CUR[(sy0 + ((sxg - mc) & (W - 1))) * 3];
          NXT[o + 1] = CUR[(sy0 + sxg) * 3 + 1];
          NXT[o + 2] = CUR[(sy1 + sxg) * 3 + 2];
          SUMS[0] += SRC[o]; SUMS[1] += SRC[o + 1]; SUMS[2] += SRC[o + 2];
          SUMS[3] += NXT[o]; SUMS[4] += NXT[o + 1]; SUMS[5] += NXT[o + 2];
        }
      }
      // correct: the block's mean colour in coarse steps, and in a coded block each LED's error in steps of 32
      const s2 = sh * 2;
      const d0 = (((SUMS[0] - SUMS[3]) >> s2) * 40 >> 8 >> 3) << 3;
      const d1 = (((SUMS[1] - SUMS[4]) >> s2) * 40 >> 8 >> 3) << 3;
      const d2 = (((SUMS[2] - SUMS[5]) >> s2) * 40 >> 8 >> 3) << 3;
      if (!coded && d0 === 0 && d1 === 0 && d2 === 0) continue; // skipped: the prediction stands
      for (let yy = 0; yy < B; yy++) {
        const y = (by << sh) + yy;
        for (let xx = 0; xx < B; xx++) {
          const o = (y * W + (bx << sh) + xx) * 3;
          for (let c = 0; c < 3; c++) {
            let v = NXT[o + c] + (c === 0 ? d0 : c === 1 ? d1 : d2);
            if (coded) {
              const e = SRC[o + c] - v;
              v += e >= 0 ? (e >> 5) << 5 : -((-e >> 5) << 5);
            }
            NXT[o + c] = v < 0 ? 0 : v > 255 ? 255 : v;
          }
        }
      }
    }
  }
  const t = CUR; CUR = NXT; NXT = t;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.key = Math.floor((k1 + 1) * 128);
  const bk = Math.floor(k2 * 3);
  st.bs = bk < 4 ? 4 : bk < 8 ? 8 : 16;
  st.drift = Math.floor(k3 * 128);
  st.pw = 64 + Math.floor(k4 * 192);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  step(st, ms);
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.built) return;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, CUR[o], CUR[o + 1], CUR[o + 2]);
    }
  }
}
