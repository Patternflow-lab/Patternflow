// ===== Patternflow pattern =====
// Title:   Impulse Sprinkler
// Family:  sprinkler
// Idea:    Three impulse sprinklers stand on a dawn lawn seen from straight above, each ratcheting round in short ticks while its jet throws droplets on a ballistic arc out to a ring on the grass, and every landing wets the turf, so the sweeps overlap into a patchy wetness map that dries in the sun and is wetted again.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 350
// Round:   350
// ===============================
// @matrix 64x128
// @knobs Elevation=24..66, Ratchet=0.2..60, Arc=180..360, Breakup=0..1
//
// Knob 1: Elevation. The nozzle angle in degrees, 24 when it opens, 66 at the top. A jet of fixed speed lands at v squared times sin(2 theta) over g, so the ring is at its widest, 33 to 38 LED depending on the head, at 45 degrees and some 27 LED at both ends: 24 degrees is a flat fast streak that lands after 0.5 s, 66 a slow high lob of separate dots that glint at the top of their flight and land after 1.2 s. Turning it moves the wet rings in and out.
// Knob 2: Ratchet. The degrees a head turns at each tick, 0.2 at the bottom, 2 when it opens, 60 at the top. A fraction of a degree and the head hardly turns, so a short wet comet trails it; a few degrees sweep a smooth wet fan; large steps leave separate spokes of wet turf with dry grass between them, a comb of rays (at 60 degrees and a full circle, six spokes a head).
// Knob 3: Arc. The angle each head sweeps before it whips back, 180 degrees when it opens, 360 at the top. A part circle wets a wedge and the return throws no water; from 357 degrees up a head never turns back and wets a full ring. Each head's wedge, or its comb of spokes, wanders round on two slow clocks of its own, so wedges from different heads cross and overlap.
// Knob 4: Breakup. How far the jet breaks into droplets, 0.06 when it opens. At 0 the jet is whole and every droplet lands at full range, one tight ring; at 1 the speeds spread so droplets land all along the radius, filling the disc round the head, and the head throws nearly twice as many, each wetting a little less.
//
// The picture. A lawn from above, 64 by 128 LED, with the heads at (24, 26), (41, 64) and (25, 102), each reaching a different share of the range so the rings do not match. Dry grass is pale straw-gold with faint diagonal mowing stripes and a warm glow that follows the sun across it, wet grass is deep emerald, and very wet turf, where a fresh landing or two sweeps overlap, goes mint with a highlight that drifts slowly over it. A droplet in flight is white-cyan with a short streak and shows its height as brightness; where it lands it leaves a quick splash and wets a patch two to three LED in radius. Each head is a dark disc with a light arm that points where the jet goes.
//
// The model. Heads tick every 0.19, 0.23 and 0.29 s (each tick a little early or late), each head's centre of sweep drifts on two slow clocks of its own (98 and 41 s, 67 and 116 s, 81 and 61 s), and a shared wind on clocks of 84 and 91 s carries every droplet sideways while it flies. A droplet flies on a straight path seen from above, in whole numbers, and lands after 2 v sin(theta) / g; its height is the parabola over that time. The wetness is one byte a LED. A landing raises it toward 255 with a soft kernel; every 0.26 s it falls by one, so a full wetness lasts 67 s, and by one more now and then near the sun, which wanders over the lawn on clocks of 105 and 72 s. Drying is straight down rather than a slow exponential, so wet edges stay sharp and a spoke dries from its thin end. The opening has 60 s of history: the first update runs 3664 model steps of 1/61 s with no drawing, at the knobs in force.
//
// Device twin: impulse-sprinkler.h draws the same frames, to the LED. Everything is whole numbers on a 1024 step sine (carried as a quarter table of numbers so the twin and this file agree), one 8 KB wetness field, one 24 KB frame and a pool of 160 droplets; each droplet costs two 32-bit random draws, each tick one.

const W = 64;
const H = 128;
const STEP_US = 16384; // one model step, 1/61 s
const MAXSTEP = 6;
const PRE_STEPS = 3664; // 60 s
const NH = 3;
const POOL = 160;
const NFL = 32; // splashes
const HX = [24, 41, 25];
const HY = [26, 64, 102];
const HREACH = [256, 236, 272]; // each head's reach, Q8 of the full range
const PERIOD = [190000, 230000, 290000]; // µs between ticks
const BASE = [8192, 32768, 57344]; // wedge centre, in 65536 a turn, y down: lower right, left, upper right
const RMAX8 = 36 * 256; // range at 45 degrees, Q8 LED
const T45 = 58 * 256; // flight time at 45 degrees and full speed, Q8 steps
const RET_US = 122880; // the snap back
const TICK_US = 49152; // a tick's move
const DRY_STEPS = 16; // the wetness falls by one every 16 steps
const SPLASH = 6; // steps a splash lives

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 1024 steps a turn, built from a quarter table so the twin can carry the same numbers
const QS = new Int32Array(257);
for (let i = 0; i <= 256; i++) QS[i] = Math.round(Math.sin((i * Math.PI) / 512) * 16384);
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8, j = i & 255;
  SIN[i] = q === 0 ? QS[j] : q === 1 ? QS[256 - j] : q === 2 ? -QS[j] : -QS[256 - j];
}
const COSI = (i) => SIN[(i + 256) & 1023];

// a smoothstep of w between a and b, 0..256
function smooth(w, a, b) {
  if (w <= a) return 0;
  if (w >= b) return 256;
  const t = (((w - a) * 256) / (b - a)) | 0;
  return (t * t * (768 - 2 * t)) >> 16;
}
// colour by wetness: dry straw, damp, emerald, deep emerald, a mint sheen on the wettest
const COL = new Uint8Array(256 * 3);
{
  const D = [230, 210, 154], E1 = [6, 114, 60], E2 = [0, 74, 46], SH = [170, 255, 215];
  for (let w = 0; w < 256; w++) {
    const t1 = smooth(w, 6, 120), t2 = smooth(w, 120, 215), t3 = smooth(w, 175, 250);
    for (let c = 0; c < 3; c++) {
      let v = D[c] + (((E1[c] - D[c]) * t1) >> 8);
      v += ((E2[c] - v) * t2) >> 8;
      v += ((SH[c] - v) * t3 * 7) >> 13;
      COL[w * 3 + c] = v;
    }
  }
}
// mowing stripes: 16 steps of a triangle, 243 to 264 of 256
const MOW = new Int32Array(16);
for (let j = 0; j < 16; j++) MOW[j] = 243 + 3 * (j < 8 ? j : 15 - j);
// the sheen's drifting highlight, 32 steps
const GLINT = new Int32Array(32);
for (let j = 0; j < 32; j++) GLINT[j] = 96 + 10 * (j < 16 ? j : 31 - j);

function newState() {
  return {
    ready: false, acc: 0,
    wet: new Uint8Array(W * H), fb: new Uint8Array(W * H * 3),
    // the knobs, as whole numbers
    elev: 68, rq: 364, arc: 32768, bk: 15, rate: 0, amp: 0,
    // heads
    tick: [0, 0, 0], pos: [0, 0, 0], from: [0, 0, 0], to: [0, 0, 0], animT: [0, 0, 0], animD: [1, 1, 1],
    ret: [false, false, false], sacc: [0, 0, 0],
    // droplets
    np: 0,
    px: new Int32Array(POOL), py: new Int32Array(POOL), vx: new Int32Array(POOL), vy: new Int32Array(POOL),
    age: new Int32Array(POOL), dT: new Int32Array(POOL), hs: new Int32Array(POOL), rs: new Int32Array(POOL),
    nf: 0, fx: new Int32Array(NFL), fy: new Int32Array(NFL), fa: new Int32Array(NFL),
    // clocks
    cw1: 0x1d872b41, cw2: 0x7a3c90e5, cs1: 0x35c1f2a8, cs2: 0x6b09d41c, cg: 0,
    ch: [0x10203040, 0x5060a0b0, 0xc0d01020, 0x70809030, 0x1a2b3c4d, 0x9e8d7c6b],
    dryN: 0, dryC: 0, sunx: new Int32Array(128), gx: new Int32Array(W), gy: new Int32Array(H),
  };
}

// the sun's reach over the 8 by 16 cells of 8 LED
function sunUpdate(st) {
  const sx = 32 + ((SIN[st.cs1 >>> 22] * 50) >> 14);
  const sy = 64 + ((SIN[st.cs2 >>> 22] * 90) >> 14);
  for (let cy = 0; cy < 16; cy++)
    for (let cx = 0; cx < 8; cx++) {
      const dx = cx * 8 + 4 - sx, dy = cy * 8 + 4 - sy;
      st.sunx[cy * 8 + cx] = ((150 * 1600) / (1600 + dx * dx + dy * dy)) | 0;
    }
}

// the wetness falls by one a pass, by two now and then where the sun is
function dry(st) {
  sunUpdate(st);
  const wet = st.wet, n = st.dryN++;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const w = wet[i];
      if (w === 0) continue;
      const cell = (y >> 3) * 8 + (x >> 3);
      const loss = 1 + (st.sunx[cell] > ((n * 37 + cell * 91) & 255) ? 1 : 0);
      wet[i] = w > loss ? w - loss : 0;
    }
  }
}

// a landing at (x16, y16), Q16 LED, with a splat of radius rs8 (Q8 LED) and strength amp
function splat(st, x16, y16, rs8, amp) {
  const cx = x16 >> 8, cy = y16 >> 8;
  const x0 = Math.max(0, (cx - rs8) >> 8), x1 = Math.min(W - 1, (cx + rs8) >> 8);
  const y0 = Math.max(0, (cy - rs8) >> 8), y1 = Math.min(H - 1, (cy + rs8) >> 8);
  const r2 = (rs8 * rs8) >> 8;
  const wet = st.wet;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx;
      const d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const u = (((r2 - d2) * 256) / r2) | 0;
      const aq = (((u * u) >> 8) * amp) >> 8;
      const i = y * W + x;
      wet[i] += ((255 - wet[i]) * aq) >> 8;
    }
  }
}

// where head h points, in 65536 a turn, and whether it throws
function heading(st, h) {
  const full = st.arc >= 65000;
  let s = 0;
  if (st.animT[h] >= st.animD[h]) s = 256;
  else {
    const tt = ((st.animT[h] * 256) / st.animD[h]) | 0;
    s = (tt * tt * (768 - 2 * tt)) >> 16;
  }
  const disp = st.from[h] + (((st.to[h] - st.from[h]) * s) >> 8);
  const k = h * 2;
  const centre = BASE[h] + ((SIN[st.ch[k] >>> 22] * 9000) >> 14) + ((SIN[st.ch[k + 1] >>> 22] * 5000) >> 14);
  return centre + disp - (full ? 0 : st.arc >> 1);
}

function launch(st, h, phi, wx, wy) {
  const a = rnd32();
  const b = rnd32();
  if (st.np >= POOL) return;
  const m4 = Math.max(a & 255, (a >>> 8) & 255, (a >>> 16) & 255, a >>> 24);
  let s = 256 - ((st.bk * (255 - m4)) >> 8) - (((b & 255) * 14) >> 8);
  s = clampi(s, 40, 256);
  const ph = (phi + ((((b >>> 8) & 255) - 128) * 2)) & 65535;
  const idx = (ph >> 6) & 1023;
  const sth = SIN[st.elev];
  const s2 = SIN[(2 * st.elev) & 1023];
  let r8 = (((RMAX8 * HREACH[h]) >> 8) * s2) >> 14;
  r8 = (((r8 * s) >> 8) * s) >> 8;
  const tq = (((T45 * sth) / 11585) | 0) * s >> 8;
  const T = Math.max(3, (tq + 128) >> 8);
  const vh = ((r8 << 8) / T) | 0;
  const k = st.np++;
  st.px[k] = HX[h] * 65536 + 32768;
  st.py[k] = HY[h] * 65536 + 32768;
  st.vx[k] = ((vh * COSI(idx)) >> 14) + wx;
  st.vy[k] = ((vh * SIN[idx]) >> 14) + wy;
  st.age[k] = 0;
  st.dT[k] = T;
  st.hs[k] = sth >> 6;
  st.rs[k] = 512 + ((b >>> 16) & 255) * 3;
}

function step(st) {
  // clocks
  st.cw1 = (st.cw1 + Math.imul(STEP_US, 51)) >>> 0;
  st.cw2 = (st.cw2 + Math.imul(STEP_US, 47)) >>> 0;
  st.cs1 = (st.cs1 + Math.imul(STEP_US, 41)) >>> 0;
  st.cs2 = (st.cs2 + Math.imul(STEP_US, 60)) >>> 0;
  st.cg = (st.cg + Math.imul(STEP_US, 400)) >>> 0;
  const CK = [44, 104, 64, 37, 53, 71];
  for (let i = 0; i < 6; i++) st.ch[i] = (st.ch[i] + Math.imul(STEP_US, CK[i])) >>> 0;
  const wx = (SIN[st.cw1 >>> 22] * 5400) >> 14;
  const wy = (SIN[st.cw2 >>> 22] * 4400) >> 14;

  for (let h = 0; h < NH; h++) {
    if (st.animT[h] < st.animD[h]) st.animT[h] += STEP_US;
    if (st.ret[h] && st.animT[h] >= st.animD[h]) st.ret[h] = false;
    st.tick[h] -= STEP_US;
    if (st.tick[h] <= 0) {
      const r = rnd32();
      st.tick[h] += (PERIOD[h] >> 8) * (230 + (((r >>> 24) * 52) >> 8));
      const full = st.arc >= 65000;
      // the head stands at `to`; a tick moves it on from there
      st.from[h] = st.to[h];
      if (full) {
        st.to[h] = st.from[h] + st.rq;
        if (st.to[h] >= 65536) {
          st.to[h] -= 65536;
          st.from[h] -= 65536;
        }
        st.animD[h] = TICK_US;
        st.animT[h] = 0;
      } else if (st.to[h] + st.rq > st.arc) {
        st.to[h] = 0;
        st.animD[h] = RET_US;
        st.animT[h] = 0;
        st.ret[h] = true;
      } else {
        st.to[h] = st.from[h] + st.rq;
        st.animD[h] = TICK_US;
        st.animT[h] = 0;
      }
    }
    if (!st.ret[h]) {
      st.sacc[h] += st.rate;
      while (st.sacc[h] >= 65536) {
        st.sacc[h] -= 65536;
        launch(st, h, heading(st, h), wx, wy);
      }
    }
  }

  // droplets
  for (let k = 0; k < st.np; ) {
    st.px[k] += st.vx[k];
    st.py[k] += st.vy[k];
    st.age[k]++;
    if (st.age[k] >= st.dT[k]) {
      splat(st, st.px[k], st.py[k], st.rs[k], st.amp);
      if (st.nf < NFL) {
        st.fx[st.nf] = st.px[k];
        st.fy[st.nf] = st.py[k];
        st.fa[st.nf] = 0;
        st.nf++;
      }
      const l = --st.np;
      st.px[k] = st.px[l]; st.py[k] = st.py[l]; st.vx[k] = st.vx[l]; st.vy[k] = st.vy[l];
      st.age[k] = st.age[l]; st.dT[k] = st.dT[l]; st.hs[k] = st.hs[l]; st.rs[k] = st.rs[l];
    } else k++;
  }
  for (let f = 0; f < st.nf; ) {
    if (++st.fa[f] >= SPLASH) {
      const l = --st.nf;
      st.fx[f] = st.fx[l]; st.fy[f] = st.fy[l]; st.fa[f] = st.fa[l];
    } else f++;
  }

  if (++st.dryC >= DRY_STEPS) {
    st.dryC = 0;
    dry(st);
  }
}

function retune(st, kv) {
  const el = clampi(kv[0], 24, 66);
  const ra = clampi(kv[1], 0.2, 60);
  const ar = clampi(kv[2], 180, 360);
  const bk = clampi(kv[3], 0, 1);
  st.elev = Math.floor((el * 1024) / 360);
  st.rq = Math.floor(ra * 182.0444 + 0.5);
  st.arc = Math.floor(ar * 182.0444 + 0.5);
  st.bk = Math.floor(bk * 256);
  st.rate = (((26 << 8) + 24 * st.bk) * 1074) >> 8;
  st.amp = 100 - ((45 * st.bk) >> 8);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [24, 2, 180, 0.06];
  retune(st, kv);
  if (!st.ready) {
    st.ready = true;
    for (let h = 0; h < NH; h++) {
      st.tick[h] = (PERIOD[h] * (h + 1)) >> 2;
      st.animT[h] = st.animD[h] = TICK_US;
    }
    for (let i = 0; i < PRE_STEPS; i++) step(st);
    sunUpdate(st);
  }
  st.acc += Math.round(dt * 1e6);
  let n = 0;
  while (st.acc >= STEP_US && n < MAXSTEP) {
    st.acc -= STEP_US;
    step(st);
    n++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
}

// ---- the picture ----

// additive soft disc: centre (cx8, cy8) and radius r8 in Q8 LED, colour, strength amt of 256
function glow(fb, cx8, cy8, r8, cr, cg, cb, amt) {
  const r2 = (r8 * r8) >> 8;
  const iv = ((1 << 24) / r2) | 0;
  const x0 = Math.max(0, (cx8 - r8) >> 8), x1 = Math.min(W - 1, (cx8 + r8) >> 8);
  const y0 = Math.max(0, (cy8 - r8) >> 8), y1 = Math.min(H - 1, (cy8 + r8) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy8;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx8;
      const d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const u = 256 - ((d2 * iv) >> 16);
      const a = (((u * u) >> 8) * amt) >> 8;
      const p = (y * W + x) * 3;
      const r = fb[p] + ((cr * a) >> 8), g = fb[p + 1] + ((cg * a) >> 8), b = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }
}

// opaque-ish soft disc, blended over what is there
function over(fb, cx8, cy8, r8, cr, cg, cb, amt, hard) {
  const r2 = (r8 * r8) >> 8;
  const iv = ((1 << 24) / r2) | 0;
  const x0 = Math.max(0, (cx8 - r8) >> 8), x1 = Math.min(W - 1, (cx8 + r8) >> 8);
  const y0 = Math.max(0, (cy8 - r8) >> 8), y1 = Math.min(H - 1, (cy8 + r8) >> 8);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy8;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx8;
      const d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const u = 256 - ((d2 * iv) >> 16);
      const a = (clampi(u * hard, 0, 256) * amt) >> 8;
      const p = (y * W + x) * 3;
      fb[p] += ((cr - fb[p]) * a) >> 8;
      fb[p + 1] += ((cg - fb[p + 1]) * a) >> 8;
      fb[p + 2] += ((cb - fb[p + 2]) * a) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb, wet = st.wet;
  const gph = st.cg >>> 22; // 0..1023 slow drift of the sheen
  const frac = Math.min(255, (st.acc * 256) / STEP_US) | 0;

  // the sun's glow, a product of two bumps that follows the sun over the lawn
  const sx = 32 + ((SIN[st.cs1 >>> 22] * 50) >> 14);
  const sy = 64 + ((SIN[st.cs2 >>> 22] * 90) >> 14);
  for (let x = 0; x < W; x++) st.gx[x] = ((256 * 1600) / (1600 + (x - sx) * (x - sx))) | 0;
  for (let y = 0; y < H; y++) st.gy[y] = ((256 * 1600) / (1600 + (y - sy) * (y - sy))) | 0;

  // the lawn
  let p = 0;
  for (let y = 0; y < H; y++) {
    const gyv = st.gy[y];
    for (let x = 0; x < W; x++, p += 3) {
      const w = wet[y * W + x];
      const m = (MOW[((x + 2 * y) >> 1) & 15] * (256 + ((st.gx[x] * gyv) >> 11))) >> 8;
      const c = w * 3;
      let r = (COL[c] * m) >> 8, g = (COL[c + 1] * m) >> 8, b = (COL[c + 2] * m) >> 8;
      if (w >= 185) {
        const sh = (GLINT[((x * 3 + y * 2 + (gph >> 2)) >> 3) & 31] * (w - 180)) >> 7;
        r += sh; g += sh; b += sh;
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      fb[p] = r; fb[p + 1] = g; fb[p + 2] = b;
    }
  }

  // splashes
  for (let f = 0; f < st.nf; f++) {
    const a = (SPLASH - st.fa[f]) * 38;
    glow(fb, st.fx[f] >> 8, st.fy[f] >> 8, 440 + st.fa[f] * 70, 190, 240, 255, a);
  }

  // droplets with a streak, brighter the higher they are
  for (let k = 0; k < st.np; k++) {
    const T256 = st.dT[k] * 256;
    const aq = st.age[k] * 256 + frac;
    const hn = ((((aq * (T256 - aq)) >> 8) * 1024) / ((T256 * T256) >> 8)) | 0;
    const hh = (hn * st.hs[k]) >> 8;
    const b = 110 + ((145 * hh) >> 8);
    const wh = (hh * 90) >> 8;
    const cr = 90 + wh * 2, cg = 226 + (wh >> 2), cb = 255;
    const hx = st.px[k] + ((st.vx[k] * frac) >> 8), hy = st.py[k] + ((st.vy[k] * frac) >> 8);
    for (let t = 2; t >= 0; t--) {
      const back = Math.min(t * 640, aq);
      const ox = hx - ((st.vx[k] * back) >> 8), oy = hy - ((st.vy[k] * back) >> 8);
      over(fb, ox >> 8, oy >> 8, t === 0 ? 300 : 260, cr, cg, cb, (b * (t === 0 ? 256 : t === 1 ? 150 : 70)) >> 8, 2);
    }
  }

  // the heads
  for (let h = 0; h < NH; h++) {
    const idx = (heading(st, h) >> 6) & 1023;
    const cx = HX[h] * 256 + 128, cy = HY[h] * 256 + 128;
    const ca = COSI(idx), sa = SIN[idx];
    over(fb, cx, cy, 700, 52, 62, 78, 256, 3);
    for (let j = 1; j <= 3; j++) over(fb, cx + ((ca * j * 480) >> 14), cy + ((sa * j * 480) >> 14), 330, 226, 236, 246, 256, 3);
    over(fb, cx, cy, 380, 226, 236, 246, 256, 3);
  }

  p = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
}
