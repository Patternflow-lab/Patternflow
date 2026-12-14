// ===== Patternflow pattern =====
// Title:   Lapse
// Family:  phenology
// Idea:    A mountain range seen from straight above lives a year in seventy-five seconds, and every patch of it keeps the calendar its height, the way its slope faces and the weather give it, so spring climbs the slopes as a green wave, autumn colour and snow come down them, and a warm spell or a cold snap moves the snowline up or down the whole range at once.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Hopkins' bioclimatic law (A. D. Hopkins, 1918: spring comes about four days later for every hundred and twenty metres of height) and the lapse rate of the air, 6.5 degrees a kilometre; the plants keep a growing-degree count for leaf-out and an autumn threshold, the snow a degree-day melt. Original code, pattern round 495
// Round:   495
// ===============================
// @matrix 64x128
// @knobs Climate=-1..1, Relief=0..4, Conifers=-1..1, Inversion=-1..1
//
// Knob 1: Climate. How warm the whole range is: at -1 a cold land where the forest keeps to the valley floors and ice lies on every ridge, at the opening a temperate range whose summits rise above the trees, at 1 a warm one where broadleaf forest climbs to the tops and snow comes only for a few weeks.
// Knob 2: Relief. How high the mountains stand: at 0 a lowland where every patch keeps nearly the same calendar, at the opening a range of about eighteen hundred metres, at 4 one of three and a half thousand with cliffs, long shadows and glaciers.
// Knob 3: Conifers. How much of the forest is evergreen: at -1 none, so autumn is all colour and winter all grey twigs and snow, at the opening the conifers gather near the treeline, at 1 the whole forest is dark spruce that only holds the snow.
// Knob 4: Inversion. How the cold air of a calm night settles: at -1 it mixes, at the opening a little pools in the valley floors, at 1 the valleys turn colder than the slopes above them, keep their snow longer and fill with fog in autumn and winter.
//
// What the picture is. A range of mountains seen from straight above, lit by a sun from the top left that stands high in summer and low in winter, so the ridges throw long shadows across the snow in January. The view drifts slowly over the range. The year turns once every seventy-five seconds. In spring the valley floors go pale green first and the green climbs the slopes over a couple of weeks, behind a snowline that retreats upward, the sun-facing slopes ahead of the shaded ones. In summer the meadows above the trees green up last. In autumn the colour starts high, at the larches and the heath above the treeline, and comes down through the beech, maple, birch and oak to the valley floor, while the first snow dusts the summits and follows it down. Weather is a temperature that wanders a few degrees over days and a storm every week or so: a storm in October whitens the upper slopes and the next warm days take it back, a cold year keeps the valleys white into April.
// The model. Everything is integers, four steps a day. The map is a torus of 128 by 192 texels with a height each, made from ridged value noise; each texel also keeps how far the sun-side horizon rises above it, how far it sits below the land around it, which kind of plant it holds and a little warmth of its own. The temperature at a texel is the valley's temperature less the lapse rate times its height, warmer where it faces the sun, colder in a hollow when the Inversion knob is up. That warmth falls into one of 256 levels of a twentieth of a degree... a sixth of a degree each, and the year is lived once for each level: its snow pack, the fresh snow on its branches and the phase of its broadleaf trees, its larches and its meadow grass. Each frame paints a table of colours by level and plant, and each texel looks up its colour, lights it with the slope, its cast shadow and the clouds' shadows, and the LEDs blend the texels the drifting view falls between.

const W = 64;
const H = 128;
const MW = 128; // the map, a torus of texels
const MH = 192;
const MN = MW * MH;
const NL = 256; // warmth levels
const TICK = 51370; // microseconds a step on average: four steps a day, a year of 1460 steps in 75 s
const TSWING = 20000; // how much shorter a step is at midwinter and midsummer, longer at the equinoxes
const YEAR = 1460;
const PREYEARS = 2; // years lived before the first frame
const OPEN = 990; // the step of the year of the first frame: late September
const AMP = 90; // half the year's swing of temperature, tenths of a degree
const SUN0 = 330; // the sun's height at noon over the year, 4096ths of a turn: 13 degrees at midwinter, 45 at midsummer
const SUN1 = 182;

// along a knob, -4096..4096 over 10 spans
const TMEAN = [-30, -6, 16, 36, 58, 80, 102, 124, 146, 170, 196]; // mean temperature on the valley floor, tenths, by Climate
const RELM = [10, 22, 38, 56, 76, 98, 122, 148, 176, 206, 238]; // how much colder the highest summit is, tenths, by Relief
const RSC = [1, 3, 5, 8, 11, 14, 18, 22, 26, 31, 36]; // the slope the light sees, by Relief
const CONB = [-220, -170, -120, -80, -40, 0, 40, 90, 150, 210, 280]; // the evergreens' share, by Conifers
const POOL = [-20, -14, -8, -3, 2, 8, 16, 26, 38, 52, 68]; // cold pooled in the deepest hollow, tenths, by Inversion
const FOGK = [0, 0, 0, 0, 0, 12, 50, 100, 150, 200, 256]; // how much fog a calm cold spell brings, by Inversion

// a 4096-step sine in 16384ths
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

function isqrt(v) {
  let r = 0;
  let bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

// 1 / sqrt(1 + s), s in 256ths, in 4096ths
const RSQ = new Int32Array(2048);
for (let i = 0; i < 2048; i++) RSQ[i] = Math.floor(16777216 / isqrt((256 + i) * 65536));

// the warmth of each level against the valley floor, tenths
const WV = new Int32Array(NL);
for (let l = 0; l < NL; l++) WV[l] = Math.floor((l * 8) / 5) - 320;

// the map
const HM = new Uint16Array(MN); // height, 0..4095
const HZ = new Uint8Array(MN); // the steepest rise toward the sun, height a diagonal step
const VA = new Int8Array(MN); // how far below the land around it, eighths of height
const SPJ = new Uint8Array(MN); // plant rank (high 4 bits) and own warmth (low 4)
// the year, lived once per level
const SN = new Int32Array(NL); // snow pack, tenths of a millimetre of water
const FR = new Int32Array(NL); // fresh snow on the branches, 0..256
const PP = new Int32Array(3 * NL); // the phase of broadleaf, larch and meadow, 0..1023
const FF = new Int32Array(3 * NL); // the warmth they have gathered toward leaf-out
// the frame
const LUT = new Uint8Array(16 * NL * 3); // colour by plant rank and level
const ROWA = new Int32Array(65 * 3);
const ROWB = new Int32Array(65 * 3);
const CLG = new Int32Array(17 * 34); // the clouds' shadow, every fourth texel

function hash3(a, b, c, s) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, -2048144777) + s) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return h >>> 0;
}

// value noise on the map's torus at a cell of 1 << cs texels, x and y in 256ths of a texel and not negative; 0..65280
function tnoise(x, y, cs, o, s) {
  x %= MW * 256;
  y %= MH * 256;
  const nx = MW >> cs;
  const ny = MH >> cs;
  const ix = x >> (cs + 8);
  const iy = y >> (cs + 8);
  let fx = (x >> cs) & 255;
  let fy = (y >> cs) & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const x1 = (ix + 1) % nx;
  const y1 = (iy + 1) % ny;
  const a = hash3(ix, iy, o, s) & 255;
  const b = hash3(x1, iy, o, s) & 255;
  const c = hash3(ix, y1, o, s) & 255;
  const d = hash3(x1, y1, o, s) & 255;
  const top = a * 256 + (b - a) * fx;
  const bot = c * 256 + (d - c) * fx;
  return top + (((bot - top) * fy) >> 8);
}

// value noise on the open plane, for the clouds; 0..65280
function fnoise(x, y, cs, o, s) {
  const ix = x >> (cs + 8);
  const iy = y >> (cs + 8);
  let fx = (x >> cs) & 255;
  let fy = (y >> cs) & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = hash3(ix, iy, o, s) & 255;
  const b = hash3(ix + 1, iy, o, s) & 255;
  const c = hash3(ix, iy + 1, o, s) & 255;
  const d = hash3(ix + 1, iy + 1, o, s) & 255;
  const top = a * 256 + (b - a) * fx;
  const bot = c * 256 + (d - c) * fx;
  return top + (((bot - top) * fy) >> 8);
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
const between = (st, lo, hi) => lo + rndInt(st, hi - lo + 1);

function newState() {
  return {
    init: false,
    seed: 1,
    salt: 0,
    tacc: 0,
    tick: TICK, // microseconds this step lasts
    k1: 0,
    k2: 0,
    k3: 0,
    k4: 246,
    tmean: 70,
    relm: 98,
    rs: 11,
    conb: 0,
    pool: 8,
    fogk: 12,
    yt: 0, // the step of the year, 0 the coldest day
    an: 0, // the weather: how far from the season's temperature, tenths
    at: 0, // and where it is heading
    atm: 0, // steps until it heads somewhere else
    ya: 0, // this year's lean, warm or cold
    storm: 0, // steps of storm left
    calm: 10, // steps until the next storm
    prec: 0, // snow a storm step brings
    tsea: 0, // the valley floor's temperature, tenths
    tsm: 0, // and the same over about a week, sixteenths of a tenth
    melt: 8, // how hard the sun melts snow
    cx: 0, // the view on the map, 4096ths of a texel, not wrapped
    cy: 0,
    wob: 0,
    wx: 0, // the clouds' drift, 256ths of a texel
    wy: 0,
    fog: 0, // 0..256
    cloud: 0, // 0..256
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(-4096, Math.min(4096, Math.floor(kv[1] * 2048) - 4096));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

function lerpK(tab, k) {
  const q = (k + 4096) * 10;
  const i = q >> 13;
  const f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

function applyKnobs(st) {
  st.tmean = lerpK(TMEAN, st.k1);
  st.relm = lerpK(RELM, st.k2);
  st.rs = lerpK(RSC, st.k2);
  st.conb = lerpK(CONB, st.k3);
  st.pool = lerpK(POOL, st.k4);
  st.fogk = lerpK(FOGK, st.k4);
}

// -------- the map --------

const HIST = new Int32Array(256);
const BINS = new Int32Array(256);
const BM = new Int32Array((MW >> 3) * (MH >> 3)); // the mean height of each 8 by 8 block

// ranks 0..n-1 of equal share for a field of 0..65535 values
function rankBins(n) {
  let acc = 0;
  for (let b = 0; b < 256; b++) {
    const c = HIST[b];
    BINS[b] = Math.min(n - 1, Math.floor(((acc + (c >> 1)) * n) / MN));
    acc += c;
  }
}

// the land before it is scaled: a warped plane of big masses and ridges
function rawHeight(x, y, s) {
  const X = x * 256;
  const Y = y * 256;
  const X2 = X + ((tnoise(X, Y, 5, 1, s) - 32640) >> 3) + MW * 256;
  const Y2 = Y + ((tnoise(X, Y, 5, 2, s) - 32640) >> 3) + MH * 256;
  const big = tnoise(X2, Y2, 5, 3, s);
  const r16 = tnoise(X2, Y2, 4, 4, s);
  const r8 = tnoise(X2, Y2, 3, 5, s);
  const n4 = tnoise(X2, Y2, 2, 6, s);
  const rg16 = 65280 - Math.abs(2 * r16 - 65280);
  const rg8 = 65280 - Math.abs(2 * r8 - 65280);
  return big * 7 + Math.floor((((rg16 * 5 + rg8) >> 8) * ((big >> 8) + 64)) / 320) + (n4 >> 1);
}

// a field of groves a few texels across, on a plane warped by salt o
function grove(x, y, cs, o, s) {
  const X = x * 256 + ((tnoise(x * 256, y * 256, 4, o, s) - 32640) >> 4) + MW * 256;
  const Y = y * 256 + ((tnoise(x * 256, y * 256, 4, o + 1, s) - 32640) >> 4) + MH * 256;
  return (tnoise(X, Y, cs, o + 2, s) * 3 + tnoise(X, Y, cs - 1, o + 3, s)) >> 2;
}

function makeMap(st) {
  const s = st.salt;
  let lo = 1 << 30;
  let hi = -1;
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) {
      const v = rawHeight(x, y, s);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) {
      let h = Math.floor(((rawHeight(x, y, s) - lo) * 4095) / (hi - lo));
      // broad valley floors, steep tops
      h = Math.floor((Math.floor((h * h) / 4095) * 3 + h) / 4);
      HM[y * MW + x] = h;
    }
  // the horizon toward the sun, up and to the left
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) {
      const h0 = HM[y * MW + x];
      let best = 0;
      for (let k = 1; k <= 40; k++) {
        const xx = (x - k + MW) & (MW - 1);
        const yy = (y - k + MH) % MH;
        const d = HM[yy * MW + xx] - h0;
        if (d > best * k) best = Math.floor(d / k);
      }
      HZ[y * MW + x] = Math.min(255, best);
    }
  // how far each texel sits below the land around it: against the block means, blended
  const BW = MW >> 3;
  const BH = MH >> 3;
  for (let by = 0; by < BH; by++)
    for (let bx = 0; bx < BW; bx++) {
      let acc = 0;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) acc += HM[(by * 8 + y) * MW + bx * 8 + x];
      BM[by * BW + bx] = acc >> 6;
    }
  for (let y = 0; y < MH; y++) {
    const py = 2 * y - 7 + 2 * MH; // half texels from the first block's centre
    const b0 = (py >> 4) % BH;
    const b1 = (b0 + 1) % BH;
    const fy = (py & 15) << 4;
    for (let x = 0; x < MW; x++) {
      const px = 2 * x - 7 + 2 * MW;
      const a0 = (px >> 4) % BW;
      const a1 = (a0 + 1) % BW;
      const fx = (px & 15) << 4;
      const top = BM[b0 * BW + a0] * (256 - fx) + BM[b0 * BW + a1] * fx;
      const bot = BM[b1 * BW + a0] * (256 - fx) + BM[b1 * BW + a1] * fx;
      const b = (top * (256 - fy) + bot * fy) >> 16;
      const v = (b - HM[y * MW + x]) >> 3;
      VA[y * MW + x] = Math.max(-127, Math.min(127, v));
    }
  }
  // which plant each texel holds, in groves, ranked so each rank holds an equal share
  HIST.fill(0);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) HIST[grove(x, y, 3, 7, s) >> 8]++;
  rankBins(15);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) SPJ[y * MW + x] = BINS[grove(x, y, 3, 7, s) >> 8] << 4;
  // and a warmth of its own, in sixteen ranks
  HIST.fill(0);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) HIST[grove(x, y, 4, 13, s) >> 8]++;
  rankBins(16);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) SPJ[y * MW + x] |= BINS[grove(x, y, 4, 13, s) >> 8];
}

// -------- the year --------

const BASE = [50, 30, 20]; // broadleaf, larch, meadow: the warmth their spring counts above, tenths
const FREQ = [1600, 1200, 700]; // and how much of it they need
const GROW = [3, 4, 4]; // how fast they leaf out
const TCK = [110, 90, 80]; // the temperature that turns them in autumn

function step(st) {
  st.yt++;
  if (st.yt >= YEAR) {
    st.yt = 0;
    st.ya = between(st, -20, 20);
  }
  st.atm--;
  if (st.atm <= 0) {
    st.at = st.ya + between(st, -30, 30);
    st.atm = between(st, 10, 40);
  }
  st.an += ((st.at - st.an) * 16) >> 8;
  if (st.storm > 0) {
    st.storm--;
    if (st.storm === 0) st.calm = between(st, 8, 44);
  } else {
    st.calm--;
    if (st.calm <= 0) {
      st.storm = between(st, 3, 11);
      st.prec = between(st, 16, 48);
    }
  }
  const a = Math.floor((st.yt * 4096) / YEAR);
  const cs = SIN[(a + 1024) & 4095];
  st.tsea = st.tmean + st.an - ((AMP * cs) >> 14);
  st.tsm += (st.tsea * 16 - st.tsm) >> 5;
  const el = SUN0 - ((SUN1 * cs) >> 14);
  st.melt = 6 + (SIN[el & 4095] >> 11);
  const rising = st.yt < YEAR / 2;
  const tpk = st.tmean + AMP;
  const tsm = st.tsm >> 4;
  for (let l = 0; l < NL; l++) {
    const wv = WV[l];
    const T = st.tsea + wv;
    const TS = tsm + wv;
    let s = SN[l];
    if (st.storm > 0 && T < 12) {
      s += st.prec;
      FR[l] = 256;
    }
    if (T > 0) s -= (T * st.melt) >> 3;
    if (s < 0) s = 0;
    if (s > 60000) s = 60000;
    SN[l] = s;
    if (FR[l] > 0) FR[l] = Math.max(0, FR[l] - (T > 0 ? 16 + (T >> 2) : 3));
    for (let k = 0; k < 3; k++) {
      const o = k * NL + l;
      let p = PP[o];
      if (p === 0) {
        if (rising && TS > BASE[k] && (k !== 2 || s < 40)) {
          FF[o] += TS - BASE[k];
          if (FF[o] >= FREQ[k]) {
            p = 1;
            FF[o] = 0;
          }
        } else if (!rising) FF[o] = 0;
      } else if (p < 256) {
        p += GROW[k] + Math.max(0, Math.min(3, (T - BASE[k]) >> 5));
        if (p > 256) p = 256;
      } else if (p < 512) {
        if (p < 500) p += 1;
        // autumn waits for the shortening days, then for the cold
        if ((st.yt >= 780 && p >= 360 && TS < TCK[k]) || T < -20) p = 512;
      } else if (p < 768) {
        p += 2 + Math.max(0, Math.min(4, (TCK[k] - T) >> 5));
        if (T < -30) p += 4;
      } else {
        p += 4;
        if (p >= 1024) {
          p = 0;
          FF[o] = 0;
        }
      }
      PP[o] = p;
    }
  }
  // the view drifts, and the clouds
  st.wob = (st.wob + 3) & 4095;
  st.cx += 40 + ((24 * SIN[st.wob]) >> 14);
  st.cy -= 68;
  if (st.cy < 0) st.cy += MH * 4096 * 64;
  st.wx += 22;
  st.wy += 9;
  const fogGoal = st.storm > 0 ? 0 : !rising || st.yt < 200 ? st.fogk : st.fogk >> 2;
  st.fog += (fogGoal - st.fog) >> 3;
  // fair-weather clouds in summer, a clear sky in winter, cloud in a storm
  const cloudGoal = st.storm > 0 ? 200 : 70 - ((70 * cs) >> 14);
  st.cloud += (cloudGoal - st.cloud) >> 2;
}

// a step's length by the day of the year: short at midwinter and midsummer
const stepUs = (yt) => TICK - ((TSWING * SIN[(Math.floor((yt * 8192) / YEAR) + 1024) & 4095]) >> 14);

function begin(st) {
  st.seed = rnd32() | 1;
  st.salt = next(st) | 0;
  makeMap(st);
  st.cx = (next(st) >>> 25) * 4096;
  st.cy = (next(st) >>> 24) * 4096 + 2000 * 4096;
  st.ya = between(st, -20, 20);
  st.atm = 0;
  st.yt = OPEN - 1;
  const a = Math.floor((OPEN * 4096) / YEAR);
  st.tsea = st.tmean - ((AMP * SIN[(a + 1024) & 4095]) >> 14);
  st.tsm = st.tsea * 16;
  SN.fill(0);
  FR.fill(0);
  PP.fill(0);
  FF.fill(0);
  const n0 = PREYEARS * YEAR;
  for (let n = 0; n < n0; n++) {
    // the half year before the first frame is an ordinary one, and its last fortnight dry
    if (n === n0 - 700) {
      st.ya = 0;
      st.at = 0;
    }
    if (n >= n0 - 70) {
      st.storm = 0;
      st.calm = 60;
    }
    step(st);
  }
  st.tick = stepUs(st.yt);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  applyKnobs(st);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= st.tick) {
    st.tacc -= st.tick;
    step(st);
    st.tick = stepUs(st.yt);
  }
}

// -------- colours --------

const SNOWC = [222, 230, 242];
const ICE = [168, 206, 236];
const ROCK = [118, 112, 108];
const SCREE = [146, 138, 126];
const CONS = [36, 84, 58]; // spruce in summer
const CONW = [30, 68, 54]; // and in winter
const KRUM = [46, 90, 60]; // dwarf pine at the treeline
// each plant: bare, fresh, summer, late summer
const LAR = [108, 98, 96, 166, 200, 128, 112, 160, 90, 106, 146, 82];
const MEA = [144, 128, 102, 136, 176, 104, 108, 152, 84, 124, 146, 86];
const DECS = [
  [94, 86, 90, 156, 196, 104, 76, 132, 64, 70, 118, 58], // beech
  [98, 84, 86, 150, 186, 112, 70, 122, 70, 66, 110, 64], // maple
  [118, 110, 112, 172, 204, 120, 104, 150, 76, 98, 140, 70], // birch, pale trunks
  [96, 88, 80, 134, 170, 96, 64, 110, 58, 62, 100, 54], // oak
];
// autumn: turning, then late
const DAUT = [
  [214, 168, 56, 200, 104, 40], // beech
  [226, 120, 44, 204, 56, 40], // maple
  [226, 206, 70, 226, 170, 50], // birch
  [178, 156, 62, 172, 104, 50], // oak
];
const LAUT = [232, 200, 70, 226, 150, 50];
const MAUT = [
  [188, 160, 86, 168, 124, 76], // grass
  [204, 96, 66, 164, 62, 60], // heath
];
const LITTER = [132, 96, 70];

const TC = new Int32Array(3);
function mix(a, ia, b, ib, t) {
  TC[0] = a[ia] + (((b[ib] - a[ia]) * t) >> 8);
  TC[1] = a[ia + 1] + (((b[ib + 1] - a[ia + 1]) * t) >> 8);
  TC[2] = a[ia + 2] + (((b[ib + 2] - a[ia + 2]) * t) >> 8);
}

// a plant's colour at phase p: bare, leafing out, summer, turning, falling
function phase(p, base, aut) {
  if (p === 0) mix(base, 0, base, 0, 0);
  else if (p < 256) mix(base, 0, base, 3, p);
  else if (p < 512) {
    const q = p - 256;
    if (q < 128) mix(base, 3, base, 6, q * 2);
    else mix(base, 6, base, 9, (q - 128) * 2);
  } else if (p < 768) {
    const q = p - 512;
    if (q < 128) mix(base, 9, aut, 0, q * 2);
    else mix(aut, 0, aut, 3, (q - 128) * 2);
  } else {
    const q = p - 768;
    if (q < 128) mix(aut, 3, LITTER, 0, q * 2);
    else mix(LITTER, 0, base, 0, (q - 128) * 2);
  }
}

const KC = new Int32Array(8 * 3); // this level's plants: four broadleaf, larch, grass, heath, spruce
function put(slot) {
  KC[slot * 3] = TC[0];
  KC[slot * 3 + 1] = TC[1];
  KC[slot * 3 + 2] = TC[2];
}
const SC = new Int32Array(3);

function buildLut(st) {
  const tpk = st.tmean + AMP;
  const winter = st.yt < 300 || st.yt > 1200 ? 256 : 0;
  for (let l = 0; l < NL; l++) {
    const tj = tpk + WV[l];
    const s = SN[l];
    const cov = s >= 400 ? 256 : Math.floor((s * 16) / 25);
    const fr = FR[l];
    // snow, or firn and ice where it has lain for years
    if (s > 6000 && fr < 80) {
      const t = Math.min(256, (s - 6000) >> 5);
      SC[0] = SNOWC[0] + (((ICE[0] - SNOWC[0]) * t) >> 8);
      SC[1] = SNOWC[1] + (((ICE[1] - SNOWC[1]) * t) >> 8);
      SC[2] = SNOWC[2] + (((ICE[2] - SNOWC[2]) * t) >> 8);
    } else {
      SC[0] = SNOWC[0];
      SC[1] = SNOWC[1];
      SC[2] = SNOWC[2];
    }
    const pd = PP[l];
    const pl = PP[NL + l];
    const pm = PP[2 * NL + l];
    for (let sp = 0; sp < 4; sp++) {
      phase(pd, DECS[sp], DAUT[sp]);
      put(sp);
    }
    phase(pl, LAR, LAUT);
    put(4);
    phase(pm, MEA, MAUT[0]);
    put(5);
    phase(pm, MEA, MAUT[1]);
    put(6);
    mix(CONS, 0, CONW, 0, winter);
    put(7);
    const leafy = pd > 160 && pd < 900;
    const lleafy = pl > 160 && pl < 900;
    const pc = Math.max(0, Math.min(256, st.conb + (150 - tj) * 3));
    for (let r = 0; r < 16; r++) {
      let cr;
      let cg;
      let cb;
      let sm;
      const tj2 = tj + (r - 7) * 3;
      if (r === 15) {
        // a cliff: snow does not stay on it
        cr = ROCK[0];
        cg = ROCK[1];
        cb = ROCK[2];
        sm = ((cov * 110) >> 8) + ((fr * 50) >> 8);
      } else if (tj2 >= 100) {
        if (r * 18 < pc) {
          cr = KC[21];
          cg = KC[22];
          cb = KC[23];
          sm = Math.max((cov * 40) >> 8, (fr * 140) >> 8);
        } else {
          const sp = (r >> 2) & 3;
          cr = KC[sp * 3];
          cg = KC[sp * 3 + 1];
          cb = KC[sp * 3 + 2];
          sm = leafy ? (cov * 60) >> 8 : (cov * 130) >> 8;
        }
      } else if (tj2 >= 78) {
        if (r < 8) {
          cr = KC[12];
          cg = KC[13];
          cb = KC[14];
          sm = lleafy ? (cov * 80) >> 8 : (cov * 200) >> 8;
        } else {
          cr = KRUM[0];
          cg = KRUM[1];
          cb = KRUM[2];
          sm = Math.max((cov * 110) >> 8, (fr * 160) >> 8);
        }
      } else if (tj2 >= 22) {
        const sl = r < 8 ? 5 : 6;
        cr = KC[sl * 3];
        cg = KC[sl * 3 + 1];
        cb = KC[sl * 3 + 2];
        sm = (cov * 250) >> 8;
      } else {
        cr = SCREE[0];
        cg = SCREE[1];
        cb = SCREE[2];
        sm = (cov * 236) >> 8;
      }
      cr += ((SC[0] - cr) * sm) >> 8;
      cg += ((SC[1] - cg) * sm) >> 8;
      cb += ((SC[2] - cb) * sm) >> 8;
      const o = (r * NL + l) * 3;
      LUT[o] = cr;
      LUT[o + 1] = cg;
      LUT[o + 2] = cb;
    }
  }
}

const FOGC = [204, 210, 222];
const AMBC = [84, 94, 120]; // the sky's light in the shadows, bluish
const DIRC = [240, 232, 212]; // the sun's, warm, in 256ths

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  buildLut(st);
  const a = Math.floor((st.yt * 4096) / YEAR);
  const el = SUN0 - ((SUN1 * SIN[(a + 1024) & 4095]) >> 14);
  const sinE = SIN[el & 4095];
  const cosE = SIN[(el + 1024) & 4095];
  const tanE = Math.floor((sinE * 4096) / cosE);
  const s4 = sinE >> 2;
  const difn = Math.floor((180 * 4096) / Math.max(s4, 2400));
  const rs = st.rs;
  const relm = st.relm;
  const pool = (st.pool * Math.min(rs, 16)) >> 4; // cold pools only where there is relief to pool in
  const ix = st.cx >> 12;
  const iy = st.cy >> 12;
  const fx = (st.cx >> 4) & 255;
  const fy = (st.cy >> 4) & 255;
  // the clouds' shadow on a coarse grid
  for (let gy = 0; gy < 34; gy++)
    for (let gx = 0; gx < 17; gx++) {
      const X = (ix + gx * 4) * 256 - st.wx;
      const Y = (iy + gy * 4) * 256 - st.wy;
      const n = (fnoise(X, Y, 5, 21, st.salt) * 3 + fnoise(X, Y, 4, 22, st.salt)) >> 10;
      const c = Math.max(0, Math.min(256, (n - 200 + (st.cloud >> 1)) * 4));
      CLG[gy * 17 + gx] = 256 - ((c * 90) >> 8);
    }
  const fogTop = 50 - ((st.fog * 30) >> 8);
  const fogOn = st.fog > 4;
  let prev = ROWA;
  let cur = ROWB;
  for (let ty = 0; ty <= H; ty++) {
    const my = (iy + ty) % MH;
    const mu = (my + MH - 1) % MH;
    const md = (my + 1) % MH;
    const gyy = ty >> 2;
    const fyy = (ty & 3) * 64;
    for (let tx = 0; tx <= W; tx++) {
      const mx = (ix + tx) & (MW - 1);
      const i = my * MW + mx;
      const h = HM[i];
      const gx = HM[my * MW + ((mx + 1) & (MW - 1))] - HM[my * MW + ((mx + MW - 1) & (MW - 1))];
      const gy = HM[md * MW + mx] - HM[mu * MW + mx];
      const sx = (gx * rs) >> 1;
      const sy = (gy * rs) >> 1;
      const s2 = (sx * sx + sy * sy) >> 12;
      let dot = ((((((sx + sy) * 2896) >> 12) * cosE) >> 14) + s4) * RSQ[Math.min(2047, s2 >> 4)];
      dot >>= 12;
      if (dot < 0) dot = 0;
      let asp = ((sx + sy) * 15) >> 12;
      if (asp > 30) asp = 30;
      if (asp < -30) asp = -30;
      const pj = SPJ[i];
      let r = pj >> 4;
      const w = -((h * relm) >> 12) + asp + (pj & 15) * 2 - 15 - ((VA[i] * pool) >> 7);
      let l = ((w + 320) * 5) >> 3;
      if (l < 0) l = 0;
      if (l > 255) l = 255;
      if (s2 > 3300) r = 15;
      const o = (r * NL + l) * 3;
      let d = (dot * difn) >> 12;
      const hs = (HZ[i] * rs * 2896) >> 12;
      if (hs > tanE) d = (d * (256 - Math.min(230, (hs - tanE) >> 2))) >> 8;
      const gxx = tx >> 2;
      const fxx = (tx & 3) * 64;
      const gx1 = gxx < 16 ? gxx + 1 : 16;
      const c0 = CLG[gyy * 17 + gxx];
      const c1 = CLG[gyy * 17 + gx1];
      const c2 = CLG[(gyy + 1) * 17 + gxx];
      const c3 = CLG[(gyy + 1) * 17 + gx1];
      const ct = c0 + (((c1 - c0) * fxx) >> 8);
      const cb = c2 + (((c3 - c2) * fxx) >> 8);
      const cl = ct + (((cb - ct) * fyy) >> 8);
      d = (d * cl) >> 8;
      let R = (LUT[o] * (AMBC[0] + ((d * DIRC[0]) >> 8))) >> 8;
      let G = (LUT[o + 1] * (AMBC[1] + ((d * DIRC[1]) >> 8))) >> 8;
      let B = (LUT[o + 2] * (AMBC[2] + ((d * DIRC[2]) >> 8))) >> 8;
      if (fogOn) {
        const f0 = (VA[i] - fogTop) * 24;
        if (f0 > 0) {
          const f = ((f0 < 256 ? f0 : 256) * st.fog) >> 8;
          R += ((FOGC[0] - R) * f) >> 8;
          G += ((FOGC[1] - G) * f) >> 8;
          B += ((FOGC[2] - B) * f) >> 8;
        }
      }
      cur[tx * 3] = R;
      cur[tx * 3 + 1] = G;
      cur[tx * 3 + 2] = B;
    }
    if (ty > 0) {
      const y = ty - 1;
      for (let x = 0; x < W; x++) {
        const k = x * 3;
        const t0 = prev[k] + (((prev[k + 3] - prev[k]) * fx) >> 8);
        const b0 = cur[k] + (((cur[k + 3] - cur[k]) * fx) >> 8);
        const t1 = prev[k + 1] + (((prev[k + 4] - prev[k + 1]) * fx) >> 8);
        const b1 = cur[k + 1] + (((cur[k + 4] - cur[k + 1]) * fx) >> 8);
        const t2 = prev[k + 2] + (((prev[k + 5] - prev[k + 2]) * fx) >> 8);
        const b2 = cur[k + 2] + (((cur[k + 5] - cur[k + 2]) * fx) >> 8);
        const vr = t0 + (((b0 - t0) * fy) >> 8);
        const vg = t1 + (((b1 - t1) * fy) >> 8);
        const vb = t2 + (((b2 - t2) * fy) >> 8);
        display.setPixel(x, y, vr > 255 ? 255 : vr, vg > 255 ? 255 : vg, vb > 255 ? 255 : vb);
      }
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
}
