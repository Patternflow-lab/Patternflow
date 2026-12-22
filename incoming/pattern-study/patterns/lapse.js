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
// Knob 4: Inversion. How the cold air of calm weather settles: at -1 the wind mixes it and the valleys are the warmest ground, at the opening a little pools in the deepest hollows, at 1 a lake of cold air fills the valleys up to a level line. Under that line the land grows colder going down, not warmer, so the valley floors turn and whiten before the slopes above them, and in calm autumn and winter weather fog fills the lake with the ridges standing out of it.
//
// What the picture is. A range of mountains seen from straight above, lit by a sun from the top left that stands high in summer and low in winter, so the ridges throw long shadows across the snow in January. The view drifts slowly over the range. The year turns once every seventy-five seconds. In spring the valley floors go pale green first and the green climbs the slopes over a couple of weeks, behind a snowline that retreats upward, the sun-facing slopes ahead of the shaded ones. In summer the meadows above the trees green up last. In autumn the colour starts high, at the larches and the heath above the treeline, and comes down through the beech, maple, birch and oak to the valley floor, while the first snow dusts the summits and follows it down. The fallen leaves lie copper under the bare twigs and go grey by late winter. Weather is a temperature that wanders a few degrees over days and a storm every week or so: a storm in October whitens the upper slopes and the next warm days take it back, a cold year keeps the valleys white into April. Each summer has its own clouds, whose shadows drift over the green, and its own dryness, which browns the late leaves and the meadows in a dry year.
// The model. Everything is integers, four steps a day. Steps come in beats of about a tenth of a second, a few to a beat, more at midwinter and midsummer and fewer at the equinoxes, so the year lingers over spring and autumn. The map is a torus of 128 by 192 texels with a height each, made from ridged value noise; each texel also keeps how far the sun-side horizon rises above it, how far it sits below the land around it, which kind of plant it holds and a little warmth of its own. The temperature at a texel is the valley's temperature less the lapse rate times its height, warmer where it faces the sun, colder in a hollow and under the top of the cold lake when the Inversion knob is up. That warmth falls into one of 256 levels of a sixth of a degree each, and the year is lived once for each level: its snow pack, the fresh snow on its branches and the phase of its broadleaf trees, its larches and its meadow grass. Leaf-out waits for a sum of warm days. Autumn comes when a level's smoothed warmth falls under a mark that rises as the days shorten, so the cold heights turn first. Each new step paints a table of colours by level and plant. Each texel looks up its colour and is lit with the slope, its cast shadow and the clouds' shadows into a cache that a beat repaints over three frames, and an LED row moves to the new view only once both texel rows it blends between are repainted.

const W = 64;
const H = 128;
const MW = 128; // the map, a torus of texels
const MH = 192;
const MN = MW * MH;
const NL = 256; // warmth levels
const TICK = 51370; // microseconds a step on average: four steps a day, a year of 1460 steps in 75 s
const TSWING = 28000; // how much shorter a step is at midwinter and midsummer, longer at the equinoxes
const BEAT = 2 * TICK; // the picture changes once a beat, about ten times a second, and holds still between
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
const POOL = [-48, -36, -24, -12, -2, 8, 16, 26, 38, 52, 68]; // cold pooled in the deepest hollow, tenths, by Inversion
const INVH = [0, 0, 0, 0, 0, 60, 300, 560, 820, 1080, 1350]; // the top of the lake of cold air, in map height, by Inversion
const FOGK = [0, 0, 0, 0, 0, 12, 50, 100, 140, 180, 220]; // how much fog a calm cold spell brings, by Inversion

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
const ROWA = new Int32Array(64 * 3); // a texel row blended across, the last and this
const ROWB = new Int32Array(64 * 3);
const CR = 130; // the texel cache, in map rows and columns taken round these counts
const CC = 66;
const TEX = new Uint8Array(CR * CC * 3);
const RTAG = new Int32Array(CR); // which map row each cache row holds
const CTAG = new Int32Array(CC); // and which column each cache column
const DONE = new Uint8Array(H + 1); // rows painted this frame
const RST = new Int32Array(CR); // when each cache row was last painted
const LKV = new Int32Array(H); // and what each LED row was last blended from: the view's version
const LKA = new Int32Array(H); // and its two texel rows' paint stamps
const LKB = new Int32Array(H);
const OUT = new Uint8Array(W * H * 3); // the LEDs
const CLG = new Int32Array(17 * 34); // the clouds' shadow, every fourth texel
const CLR = new Int32Array(17); // and down one texel row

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
    sacc: 0, // steps owed, 256ths
    stamp: 0, // paint stamps given out
    dirty: true, // the colour table wants painting
    fresh: true, // a step has run since the last frame
    row: 0, // the next texel row to paint
    first: true, // no view shown yet
    k1: 0,
    k2: 0,
    k3: 0,
    k4: 246,
    tmean: 70,
    relm: 98,
    rs: 11,
    conb: 0,
    pool: 8,
    invh: 60,
    fogk: 12,
    yt: 0, // the step of the year, 0 the coldest day
    an: 0, // the weather: how far from the season's temperature, tenths
    at: 0, // and where it is heading
    atm: 0, // steps until it heads somewhere else
    ya: 0, // this year's lean, warm or cold
    scl: 140, // and how cloudy its summer is
    dry: 60, // and how dry, 0..200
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
  const t = lerpK(TMEAN, st.k1);
  const c = lerpK(CONB, st.k3);
  if (t !== st.tmean || c !== st.conb) st.dirty = true;
  st.tmean = t;
  st.conb = c;
  st.relm = lerpK(RELM, st.k2);
  st.rs = lerpK(RSC, st.k2);
  st.pool = lerpK(POOL, st.k4);
  st.fogk = lerpK(FOGK, st.k4);
  st.invh = lerpK(INVH, st.k4);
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
  rankBins(7);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) SPJ[y * MW + x] = BINS[grove(x, y, 3, 7, s) >> 8] << 4;
  // and a second kind of grove that splits the ground in half, so two broadleaf species meet without a third between them
  HIST.fill(0);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) HIST[grove(x, y, 3, 17, s) >> 8]++;
  rankBins(2);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) SPJ[y * MW + x] += (BINS[grove(x, y, 3, 17, s) >> 8] * 7) << 4;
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
const TCK = [110, 90, 80]; // below it the autumn colour goes quicker
const TTURN = [76, 70, 66]; // the warmth that turns them at the end of summer; it rises as the days shorten

function step(st) {
  st.dirty = true;
  st.yt++;
  if (st.yt >= YEAR) {
    st.yt = 0;
    st.ya = between(st, -20, 20);
    st.scl = between(st, 60, 180);
    st.dry = between(st, 0, 200);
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
        // after a short summer, autumn comes when the warmth falls under a mark that rises as the days shorten, so the cold heights turn first
        if ((st.yt >= 640 && p >= 300 && TS < TTURN[k] + ((st.yt - 820) >> 3)) || T < -20) p = 512;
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
  const fogGoal = st.storm > 0 ? 0 : !rising || st.yt < 200 ? st.fogk : st.fogk >> 2;
  st.fog += (fogGoal - st.fog) >> 3;
  // fair-weather clouds in summer, a clear sky in winter, cloud in a storm
  const cloudGoal = st.storm > 0 ? 200 : (st.scl * (16384 - cs)) >> 15;
  st.cloud += (cloudGoal - st.cloud) >> 2;
}

// a step's length by the day of the year: short at midwinter and midsummer
const stepUs = (yt) => TICK - ((TSWING * SIN[(Math.floor((yt * 8192) / YEAR) + 1024) & 4095]) >> 14);

// a beat: as many steps as the season's pace owes, and the view and the clouds drift on at their own pace
function beat(st) {
  st.sacc += Math.floor((512 * TICK) / stepUs(st.yt));
  while (st.sacc >= 256) {
    st.sacc -= 256;
    step(st);
  }
  st.wob = (st.wob + 6) & 4095;
  st.cx += 80 + ((48 * SIN[st.wob]) >> 14);
  st.cy -= 136;
  if (st.cy < 0) st.cy += MH * 4096 * 64;
  st.wx += 44;
  st.wy += 18;
  st.fresh = true;
}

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
  RTAG.fill(-1);
  CTAG.fill(-1);
  RST.fill(0);
  LKV.fill(-1);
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
  while (st.tacc >= BEAT) {
    st.tacc -= BEAT;
    beat(st);
  }
}

// -------- colours --------

const SNOWC = [222, 230, 242];
const ICE = [168, 206, 236];
const ROCK = [134, 126, 118];
const SCREE = [164, 154, 136];
const CONS = [24, 76, 50]; // spruce in summer
const CONW = [20, 62, 46]; // and in winter
const KRUM = [34, 86, 52]; // dwarf pine at the treeline
// each plant: bare, fresh, summer, late summer
const LAR = [112, 94, 82, 166, 200, 128, 112, 160, 90, 106, 146, 82];
const MEA = [144, 128, 102, 136, 176, 104, 108, 152, 84, 124, 146, 86];
const DECS = [
  [96, 82, 76, 156, 196, 104, 76, 132, 64, 70, 118, 58], // beech
  [98, 80, 74, 150, 186, 112, 70, 122, 70, 66, 110, 64], // maple
  [122, 112, 104, 172, 204, 120, 104, 150, 76, 98, 140, 70], // birch, pale trunks
  [92, 80, 66, 134, 170, 96, 64, 110, 58, 62, 100, 54], // oak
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
const LITTER = [168, 116, 68];
const DRYD = [122, 120, 62]; // broadleaf at the end of a dry summer
const DRYM = [180, 162, 96]; // and grass

const TC = new Int32Array(3);
function mix(a, ia, b, ib, t) {
  TC[0] = a[ia] + (((b[ib] - a[ia]) * t) >> 8);
  TC[1] = a[ia + 1] + (((b[ib + 1] - a[ia + 1]) * t) >> 8);
  TC[2] = a[ia + 2] + (((b[ib + 2] - a[ia + 2]) * t) >> 8);
}

const BC = new Int32Array(3);
const LT = new Int32Array(3);
const DL = new Int32Array(3);
// a plant's colour at phase p: bare, leafing out, summer, turning, falling;
// bare shows the fallen leaves under the twigs until bt greys them, 0 to 256
function phase(p, base, aut, bt, dc, dry) {
  // each plant's litter keeps a little of its late autumn colour
  LT[0] = LITTER[0] + ((aut[3] - LITTER[0]) >> 2);
  LT[1] = LITTER[1] + ((aut[4] - LITTER[1]) >> 2);
  LT[2] = LITTER[2] + ((aut[5] - LITTER[2]) >> 2);
  BC[0] = LT[0] + (((base[0] - LT[0]) * bt) >> 8);
  BC[1] = LT[1] + (((base[1] - LT[1]) * bt) >> 8);
  BC[2] = LT[2] + (((base[2] - LT[2]) * bt) >> 8);
  // a dry summer browns the late leaves toward dc
  DL[0] = base[9] + (((dc[0] - base[9]) * dry) >> 8);
  DL[1] = base[10] + (((dc[1] - base[10]) * dry) >> 8);
  DL[2] = base[11] + (((dc[2] - base[11]) * dry) >> 8);
  if (p === 0) mix(BC, 0, BC, 0, 0);
  else if (p < 256) mix(base, 0, base, 3, p);
  else if (p < 512) {
    const q = p - 256;
    if (q < 128) mix(base, 3, base, 6, q * 2);
    else mix(base, 6, DL, 0, (q - 128) * 2);
  } else if (p < 768) {
    const q = p - 512;
    if (q < 128) mix(DL, 0, aut, 0, q * 2);
    else mix(aut, 0, aut, 3, (q - 128) * 2);
  } else {
    const q = p - 768;
    if (q < 128) mix(aut, 3, LT, 0, q * 2);
    else mix(LT, 0, BC, 0, (q - 128) * 2);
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
  // the leaf litter is fresh after the fall and grey by late winter
  const bt = st.yt < 760 ? 256 : st.yt < 900 ? 0 : Math.min(256, ((st.yt - 900) * 256) >> 9);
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
      phase(pd, DECS[sp], DAUT[sp], bt, DRYD, st.dry);
      put(sp);
    }
    phase(pl, LAR, LAUT, bt, DRYD, 0);
    put(4);
    phase(pm, MEA, MAUT[0], 256, DRYM, st.dry);
    put(5);
    phase(pm, MEA, MAUT[1], 256, DRYM, st.dry >> 1);
    put(6);
    mix(CONS, 0, CONW, 0, winter);
    put(7);
    const leafy = pd > 160 && pd < 768;
    const lleafy = pl > 160 && pl < 768;
    const pc = Math.max(0, Math.min(256, st.conb + (150 - tj) * 3));
    for (let r = 0; r < 16; r++) {
      let cr;
      let cg;
      let cb;
      let sm;
      // r is a rank of seven, a for the spruce, the larch and the grass, and a half b for the broadleaf
      const a = r < 7 ? r : r - 7;
      const b = r < 7 ? 0 : 1;
      const tj2 = tj + (a - 3) * 6;
      if (r === 15) {
        // a cliff: snow does not stay on it
        cr = ROCK[0];
        cg = ROCK[1];
        cb = ROCK[2];
        sm = ((cov * 110) >> 8) + ((fr * 50) >> 8);
      } else if (tj2 >= 100) {
        if (a * 40 < pc) {
          cr = KC[21];
          cg = KC[22];
          cb = KC[23];
          sm = Math.max((cov * 40) >> 8, (fr * 140) >> 8);
        } else {
          const sp = (a >= 4 ? 1 : 0) + b * 2;
          cr = KC[sp * 3];
          cg = KC[sp * 3 + 1];
          cb = KC[sp * 3 + 2];
          sm = leafy ? (cov * 60) >> 8 : (cov * 130) >> 8;
        }
      } else if (tj2 >= 78) {
        if (a < 4) {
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
        const sl = a < 4 ? 5 : 6;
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
const FOGA = [130, 138, 162]; // the sky's light on the fog, bluish
const AMBC = [84, 94, 120]; // the sky's light in the shadows, bluish
const DIRC = [240, 232, 212]; // the sun's, warm, in 256ths

// texels tx0..tx1-1 of row ty into the cache: slope, level and plant, lit by the sun, the sky, the cast shadow and the clouds
function paintSpan(st, F, ty, tx0, tx1) {
  const uy = F.iy + ty;
  const my = uy % MH;
  const ro = my * MW;
  const ru = ((my + MH - 1) % MH) * MW;
  const rd = ((my + 1) % MH) * MW;
  const rs = F.rs;
  const relm = F.relm;
  const pool = F.pool;
  const cosE = F.cosE;
  const s4 = F.s4;
  const tanE = F.tanE;
  const difn = F.difn;
  const dflat = F.dflat;
  const fogOn = F.fogOn;
  const invh = F.invh;
  const fog = F.fog;
  const ck = (uy % CR) * CC;
  st.stamp++;
  RST[uy % CR] = st.stamp;
  // the clouds down this row, every fourth texel across
  const gyy = ty >> 2;
  const fyy = (ty & 3) * 64;
  for (let g = 0; g < 17; g++) {
    const a = CLG[gyy * 17 + g];
    CLR[g] = a + (((CLG[(gyy + 1) * 17 + g] - a) * fyy) >> 8);
  }
  for (let tx = tx0; tx < tx1; tx++) {
    const ux = F.ix + tx;
    const mx = ux & (MW - 1);
    const i = ro + mx;
    const h = HM[i];
    const gx = HM[ro + ((mx + 1) & (MW - 1))] - HM[ro + ((mx + MW - 1) & (MW - 1))];
    const gy = HM[rd + mx] - HM[ru + mx];
    const sx = (gx * rs) >> 1;
    const sy = (gy * rs) >> 1;
    const s2 = (sx * sx + sy * sy) >> 12;
    let dot = ((((((sx + sy) * 2896) >> 12) * cosE) >> 14) + s4) * RSQ[s2 < 32767 ? s2 >> 4 : 2047];
    dot >>= 12;
    if (dot < 0) dot = 0;
    let asp = ((sx + sy) * 15) >> 12;
    if (asp > 30) asp = 30;
    if (asp < -30) asp = -30;
    const pj = SPJ[i];
    const va = VA[i];
    // under the top of the cold lake it grows colder downhill, not warmer
    const he = h < invh ? invh + (((invh - h) * 3) >> 2) : h;
    const w = -((he * relm) >> 12) + asp + (pj & 15) - 7 - ((va * pool) >> 7);
    let l = ((w + 320) * 5) >> 3;
    if (l < 0) l = 0;
    if (l > 255) l = 255;
    const o = ((s2 > 3300 ? 15 : pj >> 4) * NL + l) * 3;
    let d = (dot * difn) >> 12;
    const hs = (HZ[i] * rs * 2896) >> 12;
    const sf = hs > tanE ? 256 - Math.min(230, (hs - tanE) >> 2) : 256;
    d = (d * sf) >> 8;
    const g = tx >> 2;
    const c0 = CLR[g];
    const cv = c0 + (((CLR[g < 16 ? g + 1 : 16] - c0) * ((tx & 3) * 64)) >> 8);
    d = (d * cv) >> 8;
    let R = (LUT[o] * (AMBC[0] + ((d * DIRC[0]) >> 8))) >> 8;
    let G = (LUT[o + 1] * (AMBC[1] + ((d * DIRC[1]) >> 8))) >> 8;
    let B = (LUT[o + 2] * (AMBC[2] + ((d * DIRC[2]) >> 8))) >> 8;
    // the fog fills the cold lake to a level top, lit like flat ground and shaded by the ridges and the clouds
    if (fogOn && h < invh) {
      const f0 = (invh - h) * 2;
      const f = ((f0 < 256 ? f0 : 256) * fog) >> 8;
      const hf = hs - (((invh - h) * rs) >> 4);
      const sg = hf > tanE ? 256 - Math.min(230, (hf - tanE) >> 2) : 256;
      const df = (((dflat * sg) >> 8) * cv) >> 8;
      R += ((((FOGC[0] * (FOGA[0] + ((df * DIRC[0]) >> 8))) >> 8) - R) * f) >> 8;
      G += ((((FOGC[1] * (FOGA[1] + ((df * DIRC[1]) >> 8))) >> 8) - G) * f) >> 8;
      B += ((((FOGC[2] * (FOGA[2] + ((df * DIRC[2]) >> 8))) >> 8) - B) * f) >> 8;
    }
    const k = (ck + (ux % CC)) * 3;
    TEX[k] = R > 255 ? 255 : R;
    TEX[k + 1] = G > 255 ? 255 : G;
    TEX[k + 2] = B > 255 ? 255 : B;
  }
}

// texel row ty of the cache blended across at the view (ix, fx), into out
function across(out, ix, iy, fx, ty) {
  const rk = ((iy + ty) % CR) * CC;
  let k0 = (rk + (ix % CC)) * 3;
  for (let x = 0; x < W; x++) {
    const k1 = (rk + ((ix + x + 1) % CC)) * 3;
    out[x * 3] = TEX[k0] + (((TEX[k1] - TEX[k0]) * fx) >> 8);
    out[x * 3 + 1] = TEX[k0 + 1] + (((TEX[k1 + 1] - TEX[k0 + 1]) * fx) >> 8);
    out[x * 3 + 2] = TEX[k0 + 2] + (((TEX[k1 + 2] - TEX[k0 + 2]) * fx) >> 8);
    k0 = k1;
  }
}

// LED rows y0..y1-1 into OUT from the texel cache at view v, only those whose texels or view changed
function blendRows(v, y0, y1) {
  let a = ROWA;
  let b = ROWB;
  let have = -1; // the texel row b holds
  for (let y = y0; y < y1; y++) {
    const sa = (v.iy + y) % CR;
    const sb = (v.iy + y + 1) % CR;
    if (LKV[y] === v.ver && LKA[y] === RST[sa] && LKB[y] === RST[sb]) continue;
    if (have === y) {
      const t = a;
      a = b;
      b = t;
    } else across(a, v.ix, v.iy, v.fx, y);
    across(b, v.ix, v.iy, v.fx, y + 1);
    have = y + 1;
    const fy = v.fy;
    const o = y * W * 3;
    for (let k = 0; k < W * 3; k++) OUT[o + k] = a[k] + (((b[k] - a[k]) * fy) >> 8);
    LKV[y] = v.ver;
    LKA[y] = RST[sa];
    LKB[y] = RST[sb];
  }
}

// the view the LEDs show, which follows the painted rows
const SV = { ix: 0, iy: 0, fx: 0, fy: 0, ver: 0 };

// this frame's sun, knobs and view, shared by every texel
const F = { ix: 0, iy: 0, fx: 0, fy: 0, ver: 0, rs: 0, relm: 0, pool: 0, invh: 0, fog: 0, cosE: 0, s4: 0, tanE: 0, difn: 0, dflat: 0, fogOn: false };
const ROWS = 43; // texel rows painted a frame: the 129 in three frames

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  if (st.fresh) {
    // a new day: the colour table, the sun, the view and the clouds, held until the next
    st.fresh = false;
    if (st.row > H) st.row = 0; // a round not finished goes on with the new day
    if (st.dirty) {
      buildLut(st);
      st.dirty = false;
    }
    const a = Math.floor((st.yt * 4096) / YEAR);
    const el = SUN0 - ((SUN1 * SIN[(a + 1024) & 4095]) >> 14);
    const sinE = SIN[el & 4095];
    F.cosE = SIN[(el + 1024) & 4095];
    F.tanE = Math.floor((sinE * 4096) / F.cosE);
    F.s4 = sinE >> 2;
    F.difn = Math.floor((180 * 4096) / Math.max(F.s4, 1500));
    F.dflat = (((F.s4 * RSQ[0]) >> 12) * F.difn) >> 12;
    F.rs = st.rs;
    F.relm = st.relm;
    F.pool = (st.pool * Math.min(st.rs, 16)) >> 4; // cold pools only where there is relief to pool in
    F.invh = st.invh;
    F.fog = st.fog;
    F.fogOn = st.fog > 4 && st.invh > 0;
    F.ix = st.cx >> 12;
    F.iy = st.cy >> 12;
    F.fx = (st.cx >> 4) & 255;
    F.fy = (st.cy >> 4) & 255;
    F.ver++;
    if (st.first) {
      st.first = false;
      SV.ix = F.ix;
      SV.iy = F.iy;
      SV.fx = F.fx;
      SV.fy = F.fy;
      SV.ver = F.ver;
    }
    for (let gy = 0; gy < 34; gy++)
      for (let gx = 0; gx < 17; gx++) {
        const X = (F.ix + gx * 4) * 256 - st.wx;
        const Y = (F.iy + gy * 4) * 256 - st.wy;
        const n = (fnoise(X, Y, 5, 21, st.salt) * 3 + fnoise(X, Y, 4, 22, st.salt)) >> 10;
        const c = Math.max(0, Math.min(256, (n - 200 + (st.cloud >> 1)) * 4));
        CLG[gy * 17 + gx] = 256 - ((c * 200) >> 8);
      }
  }
  const ix = F.ix;
  const iy = F.iy;
  const fx = F.fx;
  const fy = F.fy;
  // a third of the rows each frame, and any row or column the view has just come to
  const r0 = st.row;
  const r1 = Math.min(H + 1, r0 + ROWS);
  st.row = r1;
  for (let ty = 0; ty <= H; ty++) {
    const uy = iy + ty;
    const slot = uy % CR;
    DONE[ty] = 0;
    if (RTAG[slot] !== uy || (ty >= r0 && ty < r1)) {
      paintSpan(st, F, ty, 0, W + 1);
      RTAG[slot] = uy;
      DONE[ty] = 1;
    }
  }
  for (let tx = 0; tx <= W; tx++) {
    const ux = ix + tx;
    const slot = ux % CC;
    if (CTAG[slot] !== ux) {
      for (let ty = 0; ty <= H; ty++) if (!DONE[ty]) paintSpan(st, F, ty, tx, tx + 1);
      CTAG[slot] = ux;
    }
  }
  // each LED blends the four texels it falls between. An LED row moves to the new view only when
  // both its texel rows are painted for it; until then it keeps the view it had
  const yb = r1 > H ? H : Math.max(0, r1 - 1);
  if (r1 > H) {
    SV.ix = ix;
    SV.iy = iy;
    SV.fx = fx;
    SV.fy = fy;
  }
  if (r1 > H) SV.ver = F.ver;
  blendRows(F, 0, yb);
  blendRows(SV, yb, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 3;
      display.setPixel(x, y, OUT[k], OUT[k + 1], OUT[k + 2]);
    }
}
