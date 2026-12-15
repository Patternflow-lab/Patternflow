// ===== Patternflow pattern =====
// Title:   Crosstalk
// Family:  photocell
// Idea:    Every lamp has a light sensor and switches itself on when the light reaching the sensor falls below its threshold and off when it climbs past a higher one, and the pools the lamps throw are the light the other sensors read, so a lit lamp keeps its neighbours dark, lamps that see their own glow put themselves out, and each one needs time to warm up from a red strike to full amber and to cool before it can strike again, which keeps the field relighting in waves.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 448; the photocell street-lamp controller, switching on below one light level and off above a higher one, and the cycling of a lamp whose cell sees its own light
// Round:   448
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Echo=0..4, Warmup=-1..1, Gap=0..1
//
// Knob 1: Reach. How far a lamp's light reaches, which is both the size of the pool you see and how far it darkens other lamps: at -1 small pools that reach only the nearest lamps, so most lamps burn and only close pairs hold each other dark; at 0 each pool covers its neighbours' sensors and the lit lamps space themselves out; at 1 one pool can hold a dozen lamps dark, so a few far-apart lamps light the whole panel.
// Knob 2: Echo. How much of its own light each sensor catches: at 0 none, and a lamp stays as it is until a neighbour or a sweep moves it; at 2 the lamps whose cells sit closest to their own glass see enough of themselves to switch off when they come up to full and strike again once cool, while the rest hold; at 4 every lamp blinks on and off by itself.
// Knob 3: Warmup. How long a lamp takes from strike to full light and to cool before it can strike again: at -1 under half a second, so the lamps snap white and the field flickers; at 0 about two seconds of red to amber; at 1 eight seconds, so most lamps are always somewhere between red and orange.
// Knob 4: Gap. The space between the light that switches a lamp on and the light that switches it off: at 0 a hair, so every change runs on through the field; at 1 wide, so a lamp that is on stays on and a lamp that is off stays off unless a sweep or a flare comes.

const W = 64;
const H = 128;
const N = W * H;
const LW = 32; // the light on the ground is reckoned in 2 by 2 LED cells
const LH = 64;
const LN = LW * LH;
const TICK = 33333; // microseconds a step
const WARM = 600; // steps run before the first frame: 20 s
const NLMAX = 88;
const MIND2 = 20736; // lamps stand at least 9 LEDs apart: (9 * 16)^2
const TOP = -224; // the field runs 14 LEDs past the panel at both ends, in sixteenths of an LED
const BOT = 2272;
const DRIFT = 69; // the field slides down 69/256 of a sixteenth a step, half an LED a second
const NPROF = 4096; // the pool profile, by squared distance in LEDs

// a lamp's colour as it warms, 17 stops of red, green, blue out of 255: sodium, then mercury
// prettier-ignore
const WCOL = [
  [255, 34, 52, 255, 45, 46, 255, 54, 40, 255, 62, 34, 255, 70, 28, 255, 77, 22, 255, 84, 16, 255, 91, 15, 255, 98, 17, 255, 105, 19, 255, 112, 22, 255, 118, 24, 255, 125, 26, 255, 131, 28, 255, 138, 30, 255, 144, 32, 255, 150, 34],
  [30, 60, 255, 32, 78, 250, 35, 95, 245, 38, 112, 240, 40, 130, 235, 48, 148, 230, 55, 165, 225, 62, 182, 220, 70, 200, 215, 90, 209, 221, 110, 218, 228, 130, 226, 234, 150, 235, 240, 160, 238, 244, 170, 240, 248, 180, 242, 251, 190, 245, 255],
];
// the ember of a lamp that has just gone out: deep red, out of 255
const EMB = [150, 16, 6];
// the strike: a short blue-white flash over eight steps, out of 256
const STRIKE = [0, 30, 70, 120, 170, 210, 240, 200, 120];
// how long a lamp takes to warm, in steps, across Warmup's range in eighths
const WT = [12, 18, 26, 38, 54, 78, 112, 162, 240];
// a photocell switches off only after it has read too much light for this many steps running, the delay real ones carry so that headlights and lightning do not put the street out
const OFFDLY = 10;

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

// light to the LED, 0..2047 to 0..255: straight at first, then bending over so a pile of pools does not clip
const TONE = new Uint8Array(2048);
for (let i = 0; i < 2048; i++) TONE[i] = Math.floor((i * 255 * 2648) / (2048 * (i + 600)));

// the warm-up curve: how much light a lamp gives at each sixteenth of its warm phase, out of 4096, from the strike's dim glow
const WLV = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const s = Math.floor((i * i * (768 - 2 * i)) / 256); // smoothstep, 0..65536
  WLV[i] = 410 + Math.floor((s * 3686) / 65536);
}

// a flare's light on the ground, 4096 at its middle and gone 40 LEDs out, by squared distance in LEDs
const FRAD2 = 1600;
const FLT = new Int32Array(FRAD2);
for (let d = 0; d < FRAD2; d++) {
  const q = Math.floor(((FRAD2 - d) * 4096) / FRAD2);
  FLT[d] = (q * q) >> 12;
}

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
    nl: NLMAX,
    al: new Int32Array(NLMAX),
    dacc: 0,
    lx: new Int32Array(NLMAX),
    ly: new Int32Array(NLMAX),
    kind: new Int32Array(NLMAX),
    th: new Int32Array(NLMAX),
    sf: new Int32Array(NLMAX),
    pw: new Int32Array(NLMAX),
    on: new Int32Array(NLMAX),
    w: new Int32Array(NLMAX),
    lv: new Int32Array(NLMAX),
    heat: new Int32Array(NLMAX),
    sc: new Int32Array(NLMAX),
    sense: new Int32Array(NLMAX),
    dl: new Int32Array(NLMAX),
    C: new Int32Array(NLMAX * NLMAX),
    prof: new Int32Array(NPROF),
    pv: new Int32Array(NPROF),
    rq: -1,
    LR: new Int32Array(LN),
    LG: new Int32Array(LN),
    LB: new Int32Array(LN),
    p1: 0,
    p2: 0,
    p3: 0,
    sky: 0,
    beam: 0,
    bang: 0,
    bpos: 0,
    bend: 0,
    bwait: 0,
    flash: 0,
    fx: 0,
    fy: 0,
    fwait: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

// a lamp in slot n at (x, y), with its own threshold, echo, strength and colour, dark and cold
function place(st, n, x, y) {
  st.al[n] = 1;
  st.lx[n] = x;
  st.ly[n] = y;
  st.kind[n] = rndInt(st, 100) < 26 ? 1 : 0;
  st.th[n] = 3480 + rndInt(st, 1232); // switches on below 0.85..1.15 of a unit
  st.sf[n] = 128 + rndInt(st, 256); // sees 0.5..1.5 of the Echo
  st.pw[n] = 210 + rndInt(st, 92); // gives 0.82..1.18 of a lamp's light
  st.on[n] = 0;
  st.w[n] = 0;
  st.lv[n] = 0;
  st.heat[n] = 0;
  st.sc[n] = 0;
  st.dl[n] = 0;
}

// no lamp nearer than 9 LEDs to (x, y)
function clear(st, x, y) {
  for (let j = 0; j < NLMAX; j++) {
    if (!st.al[j]) continue;
    const dx = x - st.lx[j];
    const dy = y - st.ly[j];
    if (dx * dx + dy * dy < MIND2) return false;
  }
  return true;
}

function init(st) {
  st.seed = rnd32() | 1;
  // lamps scattered at random over the whole field, none nearer than 9 LEDs to another
  let n = 0;
  for (let t = 0; t < 5000 && n < NLMAX; t++) {
    const x = 48 + rndInt(st, 928);
    const y = TOP + rndInt(st, BOT - TOP);
    if (!clear(st, x, y)) continue;
    place(st, n, x, y);
    st.on[n] = rndInt(st, 2);
    st.w[n] = rndInt(st, 4096);
    st.lv[n] = st.on[n] ? WLV[st.w[n] >> 4] : 0;
    n++;
  }
  st.p1 = rndInt(st, 1024) << 8;
  st.p2 = rndInt(st, 1024) << 8;
  st.p3 = rndInt(st, 1024) << 8;
  st.bwait = 90 + rndInt(st, 300);
  st.fwait = 1500 + rndInt(st, 1800);
}

// how much of lamp j's light reaches lamp i's sensor, both ways, for one lamp
function couple(st, i) {
  const P = st.prof;
  for (let j = 0; j < NLMAX; j++) {
    let c = 0;
    if (j !== i && st.al[i] && st.al[j]) {
      const dx = st.lx[i] - st.lx[j];
      const dy = st.ly[i] - st.ly[j];
      let d = (dx * dx + dy * dy) >> 8;
      if (d >= NPROF) d = NPROF - 1;
      c = P[d];
    }
    st.C[i * NLMAX + j] = c;
    st.C[j * NLMAX + i] = c;
  }
}

// the light a lamp throws, 4096 at its foot and gone at the reach: (1 - d^2 / r^2)^2, which is what the sensors read
function setReach(st) {
  // 10..16..28 LEDs in sixteenths: even the shortest reach still meets the nearest neighbour, nine LEDs off
  const rq = st.k1 < 0 ? 256 + ((st.k1 * 96) >> 12) : 256 + ((st.k1 * 192) >> 12);
  if (rq === st.rq) return;
  st.rq = rq;
  const R2 = (rq * rq) >> 8;
  const P = st.prof;
  for (let d = 0; d < NPROF; d++) {
    if (d >= R2) {
      P[d] = 0;
      continue;
    }
    const q = Math.floor(((R2 - d) * 4096) / R2);
    P[d] = (q * q) >> 12;
  }
  // the eye sees only the bright middle of that light: the cube of it
  for (let d = 0; d < NPROF; d++) { const q = (P[d] * P[d]) >> 12; st.pv[d] = (q * P[d]) >> 12; }
  for (let i = 0; i < NLMAX; i++) couple(st, i);
}

// a sweep of pale light: how much falls on a point at signed distance d (sixteenths of an LED) from its middle line, out of 4096
function band(d) {
  if (d < 0) d = -d;
  if (d >= 160) return 0;
  const u = 160 - d;
  return Math.floor((u * u * 4) / 25);
}

function step(st) {
  const nl = st.nl;
  // the field slides down; a lamp past the bottom is gone, and a new one is tried in the strip above the top
  st.dacc += DRIFT;
  while (st.dacc >= 256) {
    st.dacc -= 256;
    for (let i = 0; i < NLMAX; i++) {
      if (!st.al[i]) continue;
      st.ly[i]++;
      if (st.ly[i] > BOT) {
        st.al[i] = 0;
        st.on[i] = 0;
        st.lv[i] = 0;
        st.heat[i] = 0;
        st.sc[i] = 0;
        st.dl[i] = 0;
        couple(st, i);
      }
    }
  }
  for (let i = 0; i < NLMAX; i++) {
    if (st.al[i]) continue;
    for (let t = 0; t < 3; t++) {
      const x = 48 + rndInt(st, 928);
      const y = TOP + rndInt(st, 160);
      if (!clear(st, x, y)) continue;
      place(st, i, x, y);
      couple(st, i);
      break;
    }
    break;
  }
  // the sky: three slow swells that never line up
  st.p1 = (st.p1 + 157) & 262143;
  st.p2 = (st.p2 + 61) & 262143;
  st.p3 = (st.p3 + 23) & 262143;
  st.sky = 1100 + ((SIN[st.p1 >> 8] * 300 + SIN[st.p2 >> 8] * 420 + SIN[st.p3 >> 8] * 260) >> 14);
  // now and then a sweep of light crosses the field
  if (st.beam) {
    st.bpos += 14;
    if (st.bpos > st.bend) {
      st.beam = 0;
      st.bwait = 240 + rndInt(st, 540);
    }
  } else if (--st.bwait <= 0) {
    st.beam = 1;
    st.bang = rndInt(st, 1024);
    const c = SIN[(st.bang + 256) & 1023];
    const s = SIN[st.bang];
    // the extent of the panel along the sweep's direction, in sixteenths of an LED
    const a = (c * 1024) >> 14;
    const b = (s * 2048) >> 14;
    const lo = Math.min(0, a) + Math.min(0, b);
    const hi = Math.max(0, a) + Math.max(0, b);
    st.bpos = lo - 200;
    st.bend = hi + 200;
  }
  if (st.flash > 0) st.flash = (st.flash * 218) >> 8;
  // and more rarely a flare bursts somewhere over the field
  if (--st.fwait <= 0) {
    st.flash = 4096;
    st.fx = 48 + rndInt(st, 928);
    st.fy = rndInt(st, 2048);
    st.fwait = 1500 + rndInt(st, 2100);
  }
  // Echo bends upward early, so the middle of the knob already has lamps putting themselves out
  const k2 = st.k2 + ((st.k2 * (16384 - st.k2)) >> 14);
  const gap = 120 + ((st.k4 * 3900) >> 12);
  // Warmup in eighths of its range, between two stops
  const wq = st.k3 + 4096;
  const wi = wq >> 10;
  const wf = wq & 1023;
  const wt = wi >= 8 ? WT[8] : WT[wi] + (((WT[wi + 1] - WT[wi]) * wf) >> 10);
  const wr = Math.floor(4096 / wt); // warm phase a step
  const cr = Math.floor(4096 / (8 + ((wt * 5) >> 3))); // cooling a step
  const bc = SIN[(st.bang + 256) & 1023];
  const bs = SIN[st.bang];
  // what every sensor reads, from the light as it stands
  for (let i = 0; i < nl; i++) {
    if (!st.al[i]) continue;
    let s = 0;
    const row = i * NLMAX;
    for (let j = 0; j < nl; j++) s += st.C[row + j] * st.lv[j];
    s = (s >> 10) + st.sky;
    s += (((st.lv[i] * st.sf[i]) >> 8) * k2) >> 14;
    if (st.beam) {
      const d = ((st.lx[i] * bc + st.ly[i] * bs) >> 14) - st.bpos;
      s += band(d) << 1;
    }
    if (st.flash > 0) {
      const dx = st.lx[i] - st.fx;
      const dy = st.ly[i] - st.fy;
      const d = (dx * dx + dy * dy) >> 8;
      if (d < FRAD2) s += ((st.flash * FLT[d]) >> 12) << 1;
    }
    st.sense[i] = s;
  }
  for (let i = 0; i < nl; i++) {
    if (!st.al[i]) continue;
    const s = st.sense[i];
    if (st.on[i]) {
      if (s > st.th[i] + gap) st.dl[i]++;
      else st.dl[i] = 0;
      if (st.dl[i] >= OFFDLY) {
        st.on[i] = 0;
        st.sc[i] = 0;
        st.dl[i] = 0;
        st.heat[i] = 2048 + (st.w[i] >> 1);
      } else {
        if (st.w[i] < 4096) st.w[i] = Math.min(4096, st.w[i] + wr);
        st.lv[i] = WLV[st.w[i] >> 4];
        if (st.sc[i] > 0) st.sc[i]--;
      }
    } else {
      if (st.heat[i] > 0) st.heat[i] = Math.max(0, st.heat[i] - ((cr * (192 + (st.pw[i] >> 2))) >> 8));
      if (s < st.th[i] && st.heat[i] === 0) {
        st.on[i] = 1;
        st.w[i] = 0;
        st.sc[i] = 8;
        st.lv[i] = WLV[0];
      } else {
        st.lv[i] -= (st.lv[i] * 90) >> 8;
      }
    }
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
    setReach(st);
    for (let k = 0; k < WARM; k++) step(st);
  }
  setReach(st);
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

function lampColour(st, i, out) {
  const tab = WCOL[st.kind[i]];
  const w = st.w[i];
  const k = w >> 8;
  const f = w & 255;
  const a = k * 3;
  const b = k >= 16 ? a : a + 3;
  out[0] = tab[a] + (((tab[b] - tab[a]) * f) >> 8);
  out[1] = tab[a + 1] + (((tab[b + 1] - tab[a + 1]) * f) >> 8);
  out[2] = tab[a + 2] + (((tab[b + 2] - tab[a + 2]) * f) >> 8);
}

const COL = [0, 0, 0];
// the cores to draw this frame, and one row of light
const CR = new Int32Array(NLMAX);
const CG = new Int32Array(NLMAX);
const CB = new Int32Array(NLMAX);
const CX = new Int32Array(NLMAX);
const CY = new Int32Array(NLMAX);
const RR = new Int32Array(W);
const RG = new Int32Array(W);
const RB = new Int32Array(W);

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const nl = st.nl;
  const P = st.pv;
  const LR = st.LR;
  const LG = st.LG;
  const LB = st.LB;
  LR.fill(0);
  LG.fill(0);
  LB.fill(0);
  const rq = st.rq;
  const rb = ((rq * 26) >> 10) + 1; // the box a pool is drawn in, in cells: 0.8 of the reach, where the square has fallen to a thirtieth
  // the pools, cell by cell
  for (let i = 0; i < nl; i++) {
    const lv = st.lv[i];
    if (lv < 16) continue;
    lampColour(st, i, COL);
    const e = (lv * st.pw[i]) >> 8;
    const er = (e * COL[0]) >> 8;
    const eg = (e * COL[1]) >> 8;
    const eb = (e * COL[2]) >> 8;
    const cx = st.lx[i] >> 5;
    const cy = st.ly[i] >> 5;
    const x0 = Math.max(0, cx - rb);
    const x1 = Math.min(LW - 1, cx + rb);
    const y0 = Math.max(0, cy - rb);
    const y1 = Math.min(LH - 1, cy + rb);
    for (let y = y0; y <= y1; y++) {
      const dy = y * 32 + 16 - st.ly[i];
      const dy2 = dy * dy;
      const row = y * LW;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 32 + 16 - st.lx[i];
        let d = (dx * dx + dy2) >> 8;
        if (d >= NPROF) continue;
        const p = P[d];
        LR[row + x] += (er * p) >> 12;
        LG[row + x] += (eg * p) >> 12;
        LB[row + x] += (eb * p) >> 12;
      }
    }
  }
  // the sweep and the flare, pale and cool
  if (st.beam || st.flash > 0) {
    const bc = SIN[(st.bang + 256) & 1023];
    const bs = SIN[st.bang];
    const fl = st.flash >> 1;
    for (let y = 0; y < LH; y++) {
      const row = y * LW;
      const fdy = y * 32 + 16 - st.fy;
      for (let x = 0; x < LW; x++) {
        let v = 0;
        if (fl > 0) {
          const fdx = x * 32 + 16 - st.fx;
          const d = (fdx * fdx + fdy * fdy) >> 8;
          if (d < FRAD2) v = (fl * FLT[d]) >> 12;
        }
        if (st.beam) v += band((((x * 32 + 16) * bc + (y * 32 + 16) * bs) >> 14) - st.bpos) >> 2;
        if (v === 0) continue;
        LR[row + x] += (v * 150) >> 8;
        LG[row + x] += (v * 180) >> 8;
        LB[row + x] += (v * 255) >> 8;
      }
    }
  }
  // the lamps themselves: a small hot core, the strike's flash, the ember of one that has gone out
  let nc = 0;
  for (let i = 0; i < nl; i++) {
    const lv = st.lv[i];
    const heat = st.on[i] ? 0 : st.heat[i];
    if (lv < 16 && heat === 0) continue;
    lampColour(st, i, COL);
    const e = (lv * st.pw[i]) >> 8;
    const fl = STRIKE[st.sc[i]];
    CR[nc] = ((e * (COL[0] + 255)) >> 9) + ((fl * 900) >> 8) + ((heat * EMB[0]) >> 9);
    CG[nc] = ((e * (COL[1] + 200)) >> 9) + ((fl * 1000) >> 8) + ((heat * EMB[1]) >> 9);
    CB[nc] = ((e * (COL[2] + 150)) >> 9) + ((fl * 1200) >> 8) + ((heat * EMB[2]) >> 9);
    CX[nc] = st.lx[i];
    CY[nc] = st.ly[i];
    nc++;
  }
  // up to LEDs, a row at a time: each LED is 3/4 of its own cell and 1/4 of the next nearest, both ways
  for (let y = 0; y < H; y++) {
    const cy = y >> 1;
    const ny = y & 1 ? Math.min(LH - 1, cy + 1) : Math.max(0, cy - 1);
    const r0 = cy * LW;
    const r1 = ny * LW;
    for (let x = 0; x < W; x++) {
      const cx = x >> 1;
      const nx = x & 1 ? Math.min(LW - 1, cx + 1) : Math.max(0, cx - 1);
      const a = r0 + cx;
      const b = r0 + nx;
      const c = r1 + cx;
      const d = r1 + nx;
      RR[x] = (LR[a] * 9 + LR[b] * 3 + LR[c] * 3 + LR[d]) >> 4;
      RG[x] = (LG[a] * 9 + LG[b] * 3 + LG[c] * 3 + LG[d]) >> 4;
      RB[x] = (LB[a] * 9 + LB[b] * 3 + LB[c] * 3 + LB[d]) >> 4;
    }
    const yc = y * 16 + 8;
    for (let k = 0; k < nc; k++) {
      const dy = yc - CY[k];
      if (dy > 40 || dy < -40) continue;
      const px = CX[k];
      const x0 = Math.max(0, (px >> 4) - 2);
      const x1 = Math.min(W - 1, (px >> 4) + 2);
      const dy2 = dy * dy;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - px;
        const dd = (dx * dx + dy2) >> 4; // sixteenths of an LED squared
        if (dd >= 160) continue;
        const kk = ((160 - dd) * (160 - dd)) >> 7; // 0..200
        RR[x] += (CR[k] * kk) >> 5;
        RG[x] += (CG[k] * kk) >> 5;
        RB[x] += (CB[k] * kk) >> 5;
      }
    }
    for (let x = 0; x < W; x++) {
      let r = RR[x] >> 3;
      let g = RG[x] >> 3;
      let b = RB[x] >> 3;
      if (r > 2047) r = 2047;
      if (g > 2047) g = 2047;
      if (b > 2047) b = 2047;
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
