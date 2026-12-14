// ===== Patternflow pattern =====
// Title:   Pentimento
// Family:  flaking
// Idea:    A wall painted over many times flakes: the top coat crazes along cracks, each flake curls up at its rim and drops, and the coat below shows through, so the holes go down in terraces through every colour the wall has worn, until the painter rolls a fresh band over the worst of it and the old holes stay under the new paint as a ghost in relief.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 477; flakes are cells of a jittered Voronoi grid, one grid per coat, with their edges bent by two octaves of value noise.
// Round:   477
// ===============================
// @matrix 64x128
// @knobs Coats=-1..1, Craze=0..4, Damp=-1..1, Repair=-1..1
//
// Knob 1: Coats. How many coats the wall keeps over the plaster: two at -1, so a hole shows one older colour or the bare plaster, four at the opening, and six at 1, where holes go down in terraces through six colours.
// Knob 2: Craze. How big the flakes are: fine crazing of three- and four-LED chips at 0, flakes about a dozen LEDs across at the opening, and sheets twenty LEDs across that come away whole at 4.
// Knob 3: Damp. How wet the wall is and how high the wet climbs: at -1 the wall is dry and barely flakes, at the opening the bottom half is damp and flakes fastest, at 1 the whole wall flakes.
// Knob 4: Repair. How the painter mends the wall: at -1 by brushing patches over the holes in a colour that never quite matches, at the opening mostly with a roller in tall bands, and at 1 by waiting and then repainting the whole wall at once.

const W = 64;
const H = 128;
const N = W * H;
const SD = 8; // stack slots an LED keeps: the plaster and up to seven coats
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 7200; // steps run before the first frame, 120 s
const MAXF = 32; // flakes lifting at once
const MAXC = 48; // chips falling at once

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

// the paints, in the order the house's taste drifts round them
const PAL = [
  232, 100, 78, // coral
  226, 176, 52, // mustard
  166, 204, 72, // lime
  52, 168, 112, // sea green
  30, 150, 146, // teal
  84, 164, 226, // sky
  58, 96, 202, // cobalt
  148, 124, 214, // lavender
  222, 114, 162, // rose
  196, 64, 62, // brick
];
const NPAL = 10;
const NEUTRAL = [
  238, 220, 168, // cream
  226, 232, 224, // off-white
];
const PLASTER = [146, 142, 134];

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

// an integer hash of a seed and a grid cell
function hash3(sd, i, j) {
  let h = (sd ^ Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// every LED: its stack of coats (slot 0 the plaster), how many, the top one, and the flake lifting it
const STK = new Uint8Array(N * SD);
const NN = new Uint8Array(N);
const TOP = new Uint8Array(N);
const FL = new Uint8Array(N);
const DS = new Uint8Array(N); // inside a lifting flake: LEDs to its edge
const COL = new Int32Array(W); // the coats in each column, summed

// every coat's colour, and the seed of its cracks and its grain
const CR = new Int32Array(256);
const CG = new Int32Array(256);
const CB = new Int32Array(256);
const CSEED = new Uint32Array(256);
// the step it went on, and with what
const CBIRTH = new Int32Array(256);
const CKIND = new Uint8Array(256); // 0 plaster, 1 rolled, 2 brushed
const CUSE = new Int32Array(256); // the LEDs that hold it

// the flakes
const FCOAT = new Int32Array(MAXF);
const FX0 = new Int32Array(MAXF);
const FY0 = new Int32Array(MAXF);
const FX1 = new Int32Array(MAXF);
const FY1 = new Int32Array(MAXF);
const FT = new Int32Array(MAXF); // steps since it started; -1 free
const FCRK = new Int32Array(MAXF); // steps of cracking
const FLFT = new Int32Array(MAXF); // steps of lifting
const FCNT = new Int32Array(MAXF);
const FMD = new Int32Array(MAXF); // its deepest LED from the edge
const FSX = new Int32Array(MAXF);
const FSY = new Int32Array(MAXF);

// the chips falling: place and speed in 256ths of an LED, colour, spin
const KX = new Int32Array(MAXC);
const KY = new Int32Array(MAXC);
const KVX = new Int32Array(MAXC);
const KVY = new Int32Array(MAXC);
const KR = new Int32Array(MAXC);
const KG = new Int32Array(MAXC);
const KB = new Int32Array(MAXC);
const KPH = new Int32Array(MAXC);
const KSP = new Int32Array(MAXC);
const KSZ = new Int32Array(MAXC); // 0 free

const FB = new Uint8Array(N * 3);

function newState() {
  return { init: false, seed: 1, t: 0, tacc: 0, k1: 0, k2: 4096, k3: 0, k4: 245, wear: 0, era: 0, cnext: 1, mode: 0, pend: 0, rest: 0, px0: 0, px1: 0, py: 0, py0: 0, py1: 0, pcoat: 0, pspeed: 0, prow: 0 };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const capOf = (k1) => 2 + (((k1 + 4096) * 4 + 4096) >> 13); // coats over the plaster, 2 to 6
const spacingOf = (k2) => 4 + ((k2 * 18 + 4096) >> 13); // the crack grid, 4 to 22 LEDs

// -------- coats --------

function newCoat(st, r, g, b, kind) {
  let c = st.cnext;
  for (let k = 0; k < 255; k++) {
    if (CUSE[c] === 0) break;
    c = c === 255 ? 1 : c + 1;
  }
  st.cnext = c === 255 ? 1 : c + 1;
  CR[c] = r;
  CG[c] = g;
  CB[c] = b;
  CSEED[c] = next(st);
  CBIRTH[c] = st.t;
  CKIND[c] = kind;
  return c;
}

// a colour off the house's drifting taste, clear of the colour it goes over
function eraColour(st, under) {
  for (let tries = 0; tries < 4; tries++) {
    st.era = (st.era + 256 + rndInt(st, 512)) % (NPAL * 256);
    let r;
    let g;
    let b;
    if (rndInt(st, 10) === 0) {
      const n = rndInt(st, 2) * 3;
      r = NEUTRAL[n];
      g = NEUTRAL[n + 1];
      b = NEUTRAL[n + 2];
    } else {
      const a = (st.era >> 8) * 3;
      const z = (((st.era >> 8) + 1) % NPAL) * 3;
      const f = st.era & 255;
      r = (PAL[a] * (256 - f) + PAL[z] * f) >> 8;
      g = (PAL[a + 1] * (256 - f) + PAL[z + 1] * f) >> 8;
      b = (PAL[a + 2] * (256 - f) + PAL[z + 2] * f) >> 8;
    }
    if (Math.abs(r - CR[under]) + Math.abs(g - CG[under]) + Math.abs(b - CB[under]) >= 150) return [r, g, b];
  }
  return [255 - CR[under], 255 - CG[under], 255 - CB[under]];
}

function push(st, i, c) {
  const base = i * SD;
  while (NN[i] - 1 >= st.cap) {
    // the oldest coats over the plaster are lost under the others, as many as it takes to keep to Coats
    const lost = STK[base + 1];
    for (let k = 1; k < NN[i] - 1; k++) STK[base + k] = STK[base + k + 1];
    NN[i]--;
    CUSE[lost]--;
    COL[i & 63]--;
  }
  STK[base + NN[i]] = c;
  NN[i]++;
  TOP[i] = c;
  CUSE[c]++;
  COL[i & 63]++;
}

function pop(i) {
  CUSE[TOP[i]]--;
  NN[i]--;
  TOP[i] = STK[i * SD + NN[i] - 1];
  COL[i & 63]--;
}

// -------- flakes --------

// which crack cell of coat sd the LED at x, y falls in, as gx * 4096 + gy
function cellOf(sd, x, y, s) {
  // two octaves of value noise bend the cell edges
  let wx = x << 8;
  let wy = y << 8;
  for (let o = 0; o < 2; o++) {
    const sh = o === 0 ? 3 : 2;
    const m = (1 << sh) - 1;
    const cx = x >> sh;
    const cy = y >> sh;
    const fx = x & m;
    const fy = y & m;
    const gx = m + 1 - fx;
    const gy = m + 1 - fy;
    const s0 = (sd ^ (o === 0 ? 0x9e3779b9 : 0x7f4a7c15)) >>> 0;
    const h00 = hash3(s0, cx, cy);
    const h10 = hash3(s0, cx + 1, cy);
    const h01 = hash3(s0, cx, cy + 1);
    const h11 = hash3(s0, cx + 1, cy + 1);
    const ax = ((h00 & 255) - 128) * gx * gy + ((h10 & 255) - 128) * fx * gy + ((h01 & 255) - 128) * gx * fy + ((h11 & 255) - 128) * fx * fy;
    const ay = (((h00 >>> 8) & 255) - 128) * gx * gy + (((h10 >>> 8) & 255) - 128) * fx * gy + (((h01 >>> 8) & 255) - 128) * gx * fy + (((h11 >>> 8) & 255) - 128) * fx * fy;
    // ax / (2^sh)^2 is -128..127; the first octave moves an edge by up to s/3, the second by s/6
    const amp = o === 0 ? Math.trunc((s << 8) / 3) : Math.trunc((s << 8) / 6);
    wx += Math.trunc((Math.trunc(ax / (1 << (2 * sh))) * amp) / 128);
    wy += Math.trunc((Math.trunc(ay / (1 << (2 * sh))) * amp) / 128);
  }
  const S8 = s << 8;
  const gx = Math.floor(wx / S8);
  const gy = Math.floor(wy / S8);
  let best = 0x7fffffff;
  let key = 0;
  for (let j = gy - 1; j <= gy + 1; j++) {
    for (let i = gx - 1; i <= gx + 1; i++) {
      const h = hash3(sd, i, j);
      const sx = i * S8 + (h & 255) * s;
      const sy = j * S8 + ((h >>> 8) & 255) * s;
      const dx = (wx - sx) >> 2;
      const dy = (wy - sy) >> 2;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        key = (i + 2048) * 4096 + (j + 2048);
      }
    }
  }
  return key;
}

function freeFlake(f) {
  const id = f + 1;
  for (let y = FY0[f]; y <= FY1[f]; y++) {
    for (let x = FX0[f]; x <= FX1[f]; x++) {
      const i = y * W + x;
      if (FL[i] === id) {
        FL[i] = 0;
        DS[i] = 0;
      }
    }
  }
  FT[f] = -1;
}

function startFlake(st, x0, y0) {
  let f = -1;
  for (let k = 0; k < MAXF; k++) {
    if (FT[k] < 0) {
      f = k;
      break;
    }
  }
  if (f < 0) return;
  const i0 = y0 * W + x0;
  const c = TOP[i0];
  const n0 = NN[i0];
  const sd = CSEED[c];
  const s = spacingOf(st.k2);
  const target = cellOf(sd, x0, y0, s);
  // now and then a whole sheet comes away: the cell and its four neighbours
  const sheet = rndInt(st, 40) === 0;
  const R = sheet ? 3 * s : 2 * s;
  const xa = Math.max(0, x0 - R);
  const xb = Math.min(W - 1, x0 + R);
  const ya = Math.max(0, y0 - R);
  const yb = Math.min(H - 1, y0 + R);
  const id = f + 1;
  const tgx = (target >> 12) | 0;
  const tgy = target & 4095;
  let cnt = 0;
  let mx0 = W;
  let my0 = H;
  let mx1 = -1;
  let my1 = -1;
  let sx = 0;
  let sy = 0;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const i = y * W + x;
      if (FL[i] !== 0 || TOP[i] !== c || NN[i] !== n0) continue;
      const k = cellOf(sd, x, y, s);
      if (k !== target) {
        if (!sheet) continue;
        const dgx = Math.abs(((k >> 12) | 0) - tgx);
        const dgy = Math.abs((k & 4095) - tgy);
        if (dgx + dgy > 1) continue;
      }
      FL[i] = id;
      cnt++;
      sx += x;
      sy += y;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
    }
  }
  FX0[f] = mx0;
  FY0[f] = my0;
  FX1[f] = mx1;
  FY1[f] = my1;
  if (cnt < 3) {
    if (cnt > 0) freeFlake(f);
    FT[f] = -1;
    return;
  }
  // how far each LED of the flake lies from its edge, two chamfer passes
  let md = 0;
  for (let y = my0; y <= my1; y++) {
    for (let x = mx0; x <= mx1; x++) {
      const i = y * W + x;
      if (FL[i] !== id) continue;
      let d = 31;
      if (x === 0 || FL[i - 1] !== id || x === W - 1 || FL[i + 1] !== id || y === 0 || FL[i - W] !== id || y === H - 1 || FL[i + W] !== id) d = 0;
      else {
        if (DS[i - 1] + 1 < d) d = DS[i - 1] + 1;
        if (DS[i - W] + 1 < d) d = DS[i - W] + 1;
      }
      DS[i] = d;
    }
  }
  for (let y = my1; y >= my0; y--) {
    for (let x = mx1; x >= mx0; x--) {
      const i = y * W + x;
      if (FL[i] !== id) continue;
      let d = DS[i];
      if (x < W - 1 && FL[i + 1] === id && DS[i + 1] + 1 < d) d = DS[i + 1] + 1;
      if (y < H - 1 && FL[i + W] === id && DS[i + W] + 1 < d) d = DS[i + W] + 1;
      DS[i] = d;
      if (d > md) md = d;
    }
  }
  FCOAT[f] = c;
  FT[f] = 0;
  FCRK[f] = 30 + rndInt(st, 60);
  FLFT[f] = (sheet ? 150 : 60) + rndInt(st, 120);
  FCNT[f] = cnt;
  FMD[f] = md;
  FSX[f] = sx;
  FSY[f] = sy;
}

function spawnChip(st, x, y, r, g, b, big) {
  let k = -1;
  for (let j = 0; j < MAXC; j++) {
    if (KSZ[j] === 0) {
      k = j;
      break;
    }
  }
  if (k < 0) return;
  KX[k] = x << 8;
  KY[k] = y << 8;
  KVX[k] = rndInt(st, 96) - 48;
  KVY[k] = rndInt(st, 64);
  KR[k] = r;
  KG[k] = g;
  KB[k] = b;
  KPH[k] = rndInt(st, 65536);
  KSP[k] = 900 + rndInt(st, 2200);
  KSZ[k] = big ? 3 : 2;
}

function dropFlake(st, f) {
  const id = f + 1;
  const c = FCOAT[f];
  for (let y = FY0[f]; y <= FY1[f]; y++) {
    for (let x = FX0[f]; x <= FX1[f]; x++) {
      const i = y * W + x;
      if (FL[i] !== id) continue;
      pop(i);
      FL[i] = 0;
      DS[i] = 0;
    }
  }
  st.wear += FCNT[f];
  // the flake breaks as it falls
  const n = Math.min(4, 1 + ((FCNT[f] / 40) | 0));
  const cx = (FSX[f] / FCNT[f]) | 0;
  const cy = (FSY[f] / FCNT[f]) | 0;
  for (let k = 0; k < n; k++) {
    const x = Math.max(0, Math.min(W - 1, cx + rndInt(st, 7) - 3));
    const y = Math.max(0, Math.min(H - 1, cy + rndInt(st, 7) - 3));
    spawnChip(st, x, y, CR[c], CG[c], CB[c], FCNT[f] > 60);
  }
  FT[f] = -1;
}

// how likely the LED at i is to start a flake this try, in 65536ths
function hazard(st, i, x, y) {
  const c = TOP[i];
  const n = NN[i];
  // the damp climbs from the floor; above its line the wall flakes a quarter as often
  const line = H - (((st.k3 + 4096) * H) >> 13);
  let h = y >= line ? 2400 : 600;
  // fresh paint holds; it takes about a minute to grow brittle
  const age = st.t - CBIRTH[c];
  h = (h * (512 + Math.min(3584, age))) >> 12;
  // an edge already lifting or a hole next to it makes the coat let go far more easily
  let edge = false;
  if ((x > 1 && NN[i - 2] < n) || (x < W - 2 && NN[i + 2] < n) || (y > 1 && NN[i - 2 * W] < n) || (y < H - 2 && NN[i + 2 * W] < n)) edge = true;
  if ((x > 0 && NN[i - 1] < n) || (x < W - 1 && NN[i + 1] < n) || (y > 0 && NN[i - W] < n) || (y < H - 1 && NN[i + W] < n)) edge = true;
  if (edge) h *= 6;
  // the coat at the bottom of a hole lets go along the hole's wall, so holes go down in terraces
  else if ((x > 0 && NN[i - 1] > n) || (x < W - 1 && NN[i + 1] > n) || (y > 0 && NN[i - W] > n) || (y < H - 1 && NN[i + W] > n)) h *= 3;
  return h;
}

// -------- the painter --------

function startRepair(st, mode) {
  st.mode = mode;
  if (mode === 1) {
    // a roller band over the most worn stretch of wall
    const w = 12 + rndInt(st, 12);
    let best = 0x7fffffff;
    let bx = 0;
    for (let x = 0; x + w <= W; x += 2) {
      let s = 0;
      for (let xx = x; xx < x + w; xx++) s += COL[xx];
      s = Math.floor((s * 64) / w) + rndInt(st, 192);
      if (s < best) {
        best = s;
        bx = x;
      }
    }
    st.px0 = bx;
    st.px1 = bx + w - 1;
    // the painter mostly rolls the full height, and now and then only from a little above the damp down to the floor
    const line = H - (((st.k3 + 4096) * H) >> 13);
    st.py0 = line > H - 24 || rndInt(st, 3) !== 0 ? 0 : Math.max(0, line - 8 - rndInt(st, 24));
    st.py1 = H - 1;
    const u = TOP[64 * W + bx + (w >> 1)];
    const rgb = eraColour(st, u);
    st.pcoat = newCoat(st, rgb[0], rgb[1], rgb[2], 1);
    st.pspeed = 176;
  } else if (mode === 2) {
    // a brushed patch over the most worn of a dozen spots, close to the colour around it
    let bi = rndInt(st, N);
    for (let k = 0; k < 11; k++) {
      const i = rndInt(st, N);
      if (NN[i] < NN[bi]) bi = i;
    }
    const cx = bi & 63;
    const cy = bi >> 6;
    const w = 12 + rndInt(st, 14);
    const h = 12 + rndInt(st, 20);
    st.px0 = Math.max(0, cx - (w >> 1));
    st.px1 = Math.min(W - 1, cx + (w >> 1));
    st.py0 = Math.max(0, cy - (h >> 1));
    st.py1 = Math.min(H - 1, cy + (h >> 1));
    // match the coat at the patch's least worn corner, and miss a little
    let best = st.py0 * W + st.px0;
    if (NN[st.py0 * W + st.px1] > NN[best]) best = st.py0 * W + st.px1;
    if (NN[st.py1 * W + st.px0] > NN[best]) best = st.py1 * W + st.px0;
    if (NN[st.py1 * W + st.px1] > NN[best]) best = st.py1 * W + st.px1;
    const u = TOP[best];
    const m = 220 + rndInt(st, 72);
    let r = (CR[u] * m) >> 8;
    let g = (CG[u] * m) >> 8;
    let b = (CB[u] * m) >> 8;
    if (u === 0) {
      const rgb = eraColour(st, 0);
      r = rgb[0];
      g = rgb[1];
      b = rgb[2];
    }
    st.pcoat = newCoat(st, Math.min(255, r), Math.min(255, g), Math.min(255, b), 2);
    st.pspeed = 96;
  } else {
    // the whole wall
    st.px0 = 0;
    st.px1 = W - 1;
    st.py0 = 0;
    st.py1 = H - 1;
    const rgb = eraColour(st, TOP[64 * W + 32]);
    st.pcoat = newCoat(st, rgb[0], rgb[1], rgb[2], 1);
    st.pspeed = 112;
  }
  st.py = st.py0 << 8;
  st.prow = st.py0;
}

function paintRow(st, y) {
  const c = st.pcoat;
  const sd = CSEED[c];
  // a hand-rolled edge wanders by an LED
  let xa = st.px0;
  let xb = st.px1;
  if (st.mode !== 3) {
    const h = hash3(sd, y >> 2, 77);
    if (xa > 0) xa += (h & 3) === 0 ? -1 : (h & 3) === 3 ? 1 : 0;
    if (xb < W - 1) xb += ((h >>> 2) & 3) === 0 ? -1 : ((h >>> 2) & 3) === 3 ? 1 : 0;
  }
  for (let x = xa; x <= xb; x++) {
    const i = y * W + x;
    if (FL[i] !== 0) freeFlake(FL[i] - 1);
    push(st, i, c);
  }
  st.wear -= xb - xa + 1;
}

function painter(st) {
  if (st.mode === 0) {
    if (st.rest > 0) {
      st.rest--;
      return;
    }
    if (st.pend === 0) {
      if (st.wear < 1100) return;
      // which way the painter mends this time
      const k4 = st.k4;
      const pp = k4 <= 0 ? 600 + ((-k4 * 3300) >> 12) : Math.max(0, 600 - ((k4 * 600) >> 12));
      // the whole wall only when the knob asks for it: it grows with the square of the turn
      const pf = k4 > 0 ? (((k4 * k4) >> 12) * 3000) >> 12 : 0;
      const u = rndInt(st, 4096);
      st.pend = u < pp ? 2 : u < pp + pf ? 3 : 1;
    }
    if (st.pend === 3 && st.wear < 2600) return;
    startRepair(st, st.pend);
    st.pend = 0;
    return;
  }
  st.py += st.pspeed;
  while (st.prow <= st.py1 && st.prow <= st.py >> 8) {
    paintRow(st, st.prow);
    st.prow++;
  }
  if (st.prow > st.py1) {
    const brush = st.mode === 2;
    st.mode = 0;
    if (st.wear < 0) st.wear = 0;
    // the painter rests between jobs, longer after a bigger one, so a wet wall can get ahead of the rolling;
    // with a brush in hand there is hardly a pause between patches
    st.rest = brush ? 30 + rndInt(st, 90) : 120 + Math.min(480, ((st.px1 - st.px0 + 1) * (st.py1 - st.py0 + 1)) >> 4) + rndInt(st, 240);
  }
}

// -------- a step --------

function step(st) {
  st.t++;
  st.cap = capOf(st.k1);
  // tries at starting a flake
  const tries = 2 + ((st.k3 + 4096) >> 11);
  const scale = st.k3 < -2048 ? 1 : 2;
  for (let q = 0; q < tries; q++) {
    const i = rndInt(st, N);
    const r = rndInt(st, 65536);
    if (FL[i] !== 0 || NN[i] <= 1) continue;
    const x = i & 63;
    const y = i >> 6;
    if (r * scale < hazard(st, i, x, y)) startFlake(st, x, y);
  }
  for (let f = 0; f < MAXF; f++) {
    if (FT[f] < 0) continue;
    FT[f]++;
    if (FT[f] >= FCRK[f] + FLFT[f]) dropFlake(st, f);
  }
  for (let k = 0; k < MAXC; k++) {
    if (KSZ[k] === 0) continue;
    KVY[k] += 3;
    KVY[k] -= KVY[k] >> 5;
    KX[k] += KVX[k] + (sinA(KPH[k] >> 1) >> 9);
    KY[k] += KVY[k];
    KPH[k] = (KPH[k] + KSP[k]) & 65535;
    if (KY[k] >= (H + 3) << 8 || KX[k] < -(4 << 8) || KX[k] >= (W + 4) << 8) KSZ[k] = 0;
  }
  painter(st);
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.t = 0;
  st.wear = 0;
  st.mode = 0;
  st.pend = 0;
  st.rest = 0;
  st.cnext = 1;
  st.era = rndInt(st, NPAL * 256);
  st.cap = capOf(st.k1);
  CUSE.fill(0);
  CR[0] = PLASTER[0];
  CG[0] = PLASTER[1];
  CB[0] = PLASTER[2];
  CSEED[0] = next(st);
  CBIRTH[0] = 0;
  CKIND[0] = 0;
  COL.fill(0);
  for (let i = 0; i < N; i++) {
    STK[i * SD] = 0;
    NN[i] = 1;
    TOP[i] = 0;
    FL[i] = 0;
    DS[i] = 0;
    COL[i & 63]++;
  }
  CUSE[0] = N;
  FT.fill(-1);
  KSZ.fill(0);
  // the wall as it was painted, coat after whole coat, long ago
  for (let k = 0; k < st.cap; k++) {
    const rgb = eraColour(st, TOP[0]);
    const c = newCoat(st, rgb[0], rgb[1], rgb[2], 1);
    CBIRTH[c] = -20000;
    for (let i = 0; i < N; i++) push(st, i, c);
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
    begin(st);
    for (let k = 0; k < PRE; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const c = TOP[i];
      const n = NN[i];
      let r = CR[c];
      let g = CG[c];
      let b = CB[c];
      // the paint's own grain: a roller's stipple, a brush's streaks, the plaster's sand
      const kind = CKIND[c];
      const th = kind === 1 ? hash3(CSEED[c], x, y >> 1) : kind === 2 ? hash3(CSEED[c], x >> 2, y) : hash3(CSEED[c], x, y);
      let m = 256 + ((th >>> 27) - 16) * (kind === 0 ? 3 : 1);
      // light from the upper left: a raised edge catches it, the step below a coat lies in its shadow
      const nu = x > 0 && y > 0 ? NN[i - W - 1] : n;
      const nu2 = x > 1 && y > 1 ? NN[i - 2 * W - 2] : nu;
      if (nu > n) m = (m * 128) >> 8;
      else if (nu2 > n) m = (m * 196) >> 8;
      else if (n > nu) m = (m * 330) >> 8;
      // and the wall dims a little away from it
      m = (m * (276 - ((x + y) >> 2))) >> 8;
      const fl = FL[i];
      if (fl !== 0) {
        const f = fl - 1;
        const t = FT[f];
        const d = DS[i];
        if (t < FCRK[f]) {
          // the crack opens round the flake, a few LEDs at a time
          if (d === 0 && ((hash3(CSEED[c], x, y) & 255) * FCRK[f]) >> 8 < t) m = (m * 100) >> 8;
        } else {
          // the rim rolls up from the edge inward: behind the roll the coat below shows, in the roll's shadow next to it,
          // and the roll shows the pale back of the paint, caught by the light
          const u = Math.floor(((t - FCRK[f]) * 4096) / FLFT[f]);
          const roll = (u * (FMD[f] + 1)) >> 12;
          if (d < roll) {
            const uc = STK[i * SD + n - 2];
            r = CR[uc];
            g = CG[uc];
            b = CB[uc];
            m = d === roll - 1 ? (m * 120) >> 8 : (m * 236) >> 8;
          } else if (d === roll) {
            r = 214;
            g = 204;
            b = 186;
            m = (m * 300) >> 8;
          }
        }
      }
      let rr = (r * m) >> 8;
      let gg = (g * m) >> 8;
      let bb = (b * m) >> 8;
      const j = i * 3;
      FB[j] = rr > 255 ? 255 : rr;
      FB[j + 1] = gg > 255 ? 255 : gg;
      FB[j + 2] = bb > 255 ? 255 : bb;
    }
  }
  // the chips, tumbling: the painted face, then the pale back, edge on between
  for (let k = 0; k < MAXC; k++) {
    const sz = KSZ[k];
    if (sz === 0) continue;
    const s = sinA(KPH[k]);
    const a = s < 0 ? -s : s;
    const lum = 70 + ((a * 186) >> 14);
    let r;
    let g;
    let b;
    if (s >= 0) {
      r = (KR[k] * lum) >> 8;
      g = (KG[k] * lum) >> 8;
      b = (KB[k] * lum) >> 8;
    } else {
      r = (214 * lum) >> 8;
      g = (204 * lum) >> 8;
      b = (186 * lum) >> 8;
    }
    const x0 = KX[k] >> 8;
    const y0 = KY[k] >> 8;
    // edge on, the chip is one LED tall
    const hgt = a < 5000 ? 1 : sz;
    for (let dy = 0; dy < hgt; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const j = (y * W + x) * 3;
        FB[j] = r;
        FB[j + 1] = g;
        FB[j + 2] = b;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
