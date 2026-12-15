// ===== Patternflow pattern =====
// Title:   Oyamel
// Family:  monarchroost
// Idea:    Monarch butterflies wintering on the boughs of a mountain fir hang there in grey bunches with their wings shut, and wherever a break in the cloud lets the sun through the canopy, the bunches it falls on warm past the heat a monarch can fly at, open into orange and pour out into the light, wheel there, and settle back on the boughs as soon as the cloud closes and the shade cools them.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the overwintering colonies of the monarch butterfly (Danaus plexippus) on oyamel firs (Abies religiosa) in the mountains of Michoacán, where a monarch cannot fly below about 13 °C, so a colony takes to the air where the sun reaches it and settles where it does not (Brower and Calvert 1985; Masters, Malcolm and Brower 1988); original code, pattern round 502
// Round:   502
// ===============================
// @matrix 64x128
// @knobs Sun=-1..1, Boughs=0..4, Spring=-1..1, Thirst=-1..1
//
// Knob 1: Sun. How much of the sky is clear: at -1 an overcast day, the bunches hang grey, only pale shafts come through where the cloud thins, and only a few butterflies warmed in a thin gleam take off, at the opening broken cloud, so the sun comes and goes and each break sends a shaft full of orange up from the boughs it lights, at 1 a clear day with broad shafts and the air full of butterflies.
// Knob 2: Boughs. How many boughs of the fir cross the panel: three at 0, six at the opening, nine at 4. A new bough comes in bare and the butterflies take it over; those on a bough that goes fly off.
// Knob 3: Spring. How far the winter has gone: at -1 deep winter, the bunches are tight, take off only in the warmest sun and come back fast, at the opening late winter, when now and then a male catches a female in the air and the two tumble down together, at 1 spring, when the bunches loosen, the flights run long and the air is full of tumbling pairs that rest on the ground and rise again joined.
// Knob 4: Thirst. How much they go down to drink: at -1 never, and the boughs fill the panel to the bottom, at the opening a strip of wet ground and a trickle of water along the bottom where a few come down to drink, at 1 a wide wet bank carpeted with drinking butterflies and a stream of them going down and up.
//
// What the picture is. Boughs of a fir reach in from the sides, one under another, each a dark spray of needles with butterflies hanging under it in bunches, wings shut, so each bunch is a beard of grey-brown scales, one scale a butterfly. Shafts of sun slant down from the upper left through gaps in the canopy, and clouds sweep across them; under a thin cloud a shaft still comes through pale, and the cloud's shadow darkens the boughs as it passes. The boughs bob in the gusts. Where the sun lands on a bunch the butterflies on its surface open their wings and the bunch glints orange; when the bunch warms past the heat a monarch flies at, butterflies drop from it and flap away, orange with black veins, gliding between flaps, drawn toward the lit air. In the shade a flyer cools, and once it is cold it makes for the nearest bunch, preferring big ones, and joins it. The more a bough carries the more it bows. A bunch that grows too heavy now and then tears loose, falls and bursts into flight. In late winter and spring a male catches a female in the air and the pair tumbles down; on the wet ground it rests, then flies up joined. Thirsty butterflies go down to the wet ground by the stream and sit there drinking.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, sixty a second
const PRESTEPS = 600; // steps run before the first frame, 10 s
const LW = 16; // the light, a quarter size each way
const LH = 32;
const MAXB = 9; // boughs at most
const MAXS = 12; // slots under a bough at most
const NS = MAXB * MAXS;
const NA = 256; // butterflies off the boughs at most
const CAPN = 96; // butterflies in one bunch at most
const PER = 20; // butterflies a slot holds on average
const NBEAM = 5;
const BASE = 70; // the warmth a butterfly settles to in the shade, of 255
const TH_OPEN = 112; // warm enough to open the wings
const TH_LAND = 122; // a flyer colder than this makes for a bunch

// -------- tables --------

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

function hash(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
const smooth = (f) => (f * f * (768 - 2 * f)) >> 16; // f 0..256, smoothstep

// a smooth noise that wraps at 64 x 128, two octaves
const NZ = new Uint8Array(N);
{
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let o = 0; o < 2; o++) {
        const c = o === 0 ? 8 : 4;
        const cw = W / c;
        const ch = H / c;
        const gx = Math.floor(x / c);
        const gy = Math.floor(y / c);
        const fx = smooth(((x - gx * c) * 256 + 128) / c | 0);
        const fy = smooth(((y - gy * c) * 256 + 128) / c | 0);
        const a = hash(gx + o * 101, gy + o * 211) & 255;
        const b = hash(((gx + 1) % cw) + o * 101, gy + o * 211) & 255;
        const cc = hash(gx + o * 101, ((gy + 1) % ch) + o * 211) & 255;
        const d = hash(((gx + 1) % cw) + o * 101, ((gy + 1) % ch) + o * 211) & 255;
        const top = a + (((b - a) * fx) >> 8);
        const bot = cc + (((d - cc) * fx) >> 8);
        v += (top + (((bot - top) * fy) >> 8)) * (o === 0 ? 2 : 1);
      }
      v = ((v / 3 | 0) - 128) * 2 + 128;
      NZ[y * W + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
}

function nzAt(x8, y8) {
  const x = x8 >> 8;
  const y = y8 >> 8;
  const fx = x8 & 255;
  const fy = y8 & 255;
  const a = NZ[(y & 127) * W + (x & 63)];
  const b = NZ[(y & 127) * W + ((x + 1) & 63)];
  const c = NZ[((y + 1) & 127) * W + (x & 63)];
  const d = NZ[((y + 1) & 127) * W + ((x + 1) & 63)];
  const t = a + (((b - a) * fx) >> 8);
  const u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

// the far forest behind the boughs: blue-green dark, trunks, a paler gap at the top
const BG = new Uint8Array(N * 3);
{
  const TX = [6, 19, 33, 46, 57];
  const TWD = [3, 2, 4, 2, 3];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const n = NZ[i];
      const m = NZ[((y * 3) & 127) * W + ((x * 2 + 17) & 63)];
      let r = 7 + ((n * 6) >> 8);
      let g = 20 + ((n * 14) >> 8) + ((m * 6) >> 8);
      let b = 26 + ((n * 12) >> 8);
      const top = y < 40 ? 40 - y : 0; // the canopy thins toward the top
      r += (top * 9) >> 5;
      g += (top * 14) >> 5;
      b += (top * 18) >> 5;
      for (let k = 0; k < 5; k++) {
        const wob = (SIN[(y * 23 + k * 700) & 4095] * 3) >> 15;
        const d = x - TX[k] - wob;
        if (d >= 0 && d < TWD[k]) {
          r = (r * 120) >> 8;
          g = (g * 110) >> 8;
          b = (b * 120) >> 8;
        }
      }
      BG[i * 3] = (r * 208) >> 8; // in the canopy's shade, whatever the cloud does
      BG[i * 3 + 1] = (g * 208) >> 8;
      BG[i * 3 + 2] = (b * 208) >> 8;
    }
}

// a bunch's length below its bough by how many it holds, 256ths of an LED
const BLT = new Int32Array(CAPN + 1);
for (let n = 0; n <= CAPN; n++) BLT[n] = (isqrt(n * 65536) * 563) >> 8; // 2.2 sqrt(n)

// colours
const WING = [255, 116, 10]; // the open wing
const WINGD = [196, 70, 6]; // its darker hind part
const VEIN = [14, 8, 6]; // body and veins
const SCALE = [150, 116, 82]; // a shut wing, the pale underside
const SCALED = [76, 58, 44];
const NEEDLE = [26, 58, 40];
const NEEDLEL = [70, 120, 54];
const SUNC = [255, 226, 168]; // the sunlight's colour, as it lights the haze

// -------- state --------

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
    init: false,
    seed: 1,
    tacc: 0,
    steps: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    nb: 0, // boughs laid out
    yg: H, // where the wet ground starts
    lk2: -1, // the knobs the layout was built for
    lyg: -1,
    drift: 0, // the knobs' pull on a flight, read once a step
    roam: 0,
    thirst: 0,
    woo: 0,
    // the weather
    w1: 0,
    w2: 0,
    w3: 0,
    wou: 0, // a slow random walk on top of three slow waves
    wx: 0, // the cloud threshold, 0..255 << 8
    cox: 0,
    coy: 0,
    fox: 0,
    // shafts
    bp: new Int32Array(NBEAM), // across the shaft, 256ths of an LED
    bw: new Int32Array(NBEAM), // half width
    bs: new Int32Array(NBEAM), // strength 0..256
    bv: new Int32Array(NBEAM),
    bph: new Int32Array(NBEAM),
    sung: new Int32Array(LW * LH), // sun reaching a surface, 0..256
    hzg: new Int32Array(LW * LH), // sun lighting the air
    clg: new Int32Array(LW * LH), // the sky's light through the cloud
    // boughs
    side: new Int32Array(MAXB),
    yr: new Int32Array(MAXB), // the root, 256ths
    blen: new Int32Array(MAXB), // LEDs it reaches
    droop: new Int32Array(MAXB), // 256ths
    sag: new Int32Array(MAXB), // more droop from its load
    bj: new Int32Array(MAXB), // its own jitter
    swy: new Int32Array(MAXB), // how far the wind has it bobbing, 256ths
    swv: new Int32Array(MAXB),
    gust: 0, // the wind in the canopy
    nsl: new Int32Array(MAXB),
    cnt: new Int32Array(NS),
    warm: new Int32Array(NS), // 0..255 << 8
    // butterflies in the air or on the ground
    as: new Int32Array(NA), // 0 none, 1 flying, 2 making for a bunch, 3 going to drink, 4 drinking, 5 a pair falling, 6 a pair resting, 7 a pair rising, 8 leaving, 9 a falling clump
    ax: new Int32Array(NA),
    ay: new Int32Array(NA),
    avx: new Int32Array(NA),
    avy: new Int32Array(NA),
    ah: new Int32Array(NA), // heading, 4096ths of a turn
    aw: new Int32Array(NA), // warmth 0..255 << 8
    aph: new Int32Array(NA), // wing phase
    agl: new Int32Array(NA), // steps of glide left
    at: new Int32Array(NA), // a timer
    atg: new Int32Array(NA), // the slot it makes for
    atx: new Int32Array(NA), // or where on the ground
    aty: new Int32Array(NA),
    au: new Int32Array(NA), // how many butterflies it is
    atn: new Int32Array(NA), // its own tone and pace
    ground: new Uint8Array(N), // 0 mud, 1 water, 2 stone
    wyc: new Int32Array(W), // the water's line, 256ths
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a value along a knob from -4096..4096, in 10 spans
function lerpK(tab, k) {
  const q = (k + 4096) * 10;
  const i = q >> 13;
  const f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

const CLOUDT = [236, 224, 206, 184, 158, 132, 104, 78, 56, 38, 24]; // the cloud threshold by Sun
const BEAMS = [80, 110, 140, 170, 200, 226, 240, 250, 256, 256, 256]; // how strong the shafts are
const BWID = [520, 640, 760, 900, 1050, 1200, 1400, 1650, 1950, 2300, 2700]; // their half width, 256ths
const FLYT = [184, 176, 168, 160, 152, 144, 136, 128, 122, 116, 110]; // the take-off warmth, by Spring
const ROAM = [40, 60, 80, 110, 150, 200, 260, 330, 400, 480, 560]; // how long a flight lasts, by Spring
const WOO = [0, 0, 0, 2, 5, 9, 16, 26, 40, 58, 80]; // how often a male courts, by Spring
const DRIFT = [0, 0, 0, 0, 0, 0, 4, 9, 14, 20, 26]; // the pull to the north-east in spring
const GROUNDH = [0, 0, 3, 6, 8, 10, 13, 16, 19, 22, 24]; // the wet ground's height, by Thirst
const REST = [0, 0, 1, 1, 2, 3, 5, 8, 12, 17, 24]; // how often one lets go in the shade, by Spring
const THIRST = [0, 0, 4, 8, 12, 18, 30, 46, 66, 90, 120]; // how often one goes down to drink

const SINB = 6918; // the sun's slant: 25 degrees from straight down, Q14
const COSB = 14849;

// -------- layout --------

function ycAt(st, j, u) {
  // the bough's middle line u LEDs from its root, 256ths
  const L = st.blen[j];
  const q = ((u * u) << 8) / (L * L) | 0;
  return st.yr[j] + (((st.droop[j] + st.sag[j]) * q) >> 8) + ((st.swy[j] * q) >> 8);
}

function slotU(s) {
  return 8 + s * 6;
}

function slotX(st, j, s) {
  const u = slotU(s);
  return st.side[j] ? W - 1 - u : u;
}

function freeAgent(st) {
  for (let k = 0; k < 6; k++) {
    const i = rndInt(st, NA);
    if (!st.as[i]) return i;
  }
  for (let i = 0; i < NA; i++) if (!st.as[i]) return i;
  return -1;
}

function layout(st) {
  const nb = 3 + ((st.k2 * 6 + 4096) >> 13);
  const gh = lerpK(GROUNDH, st.k4);
  const yg = H - gh;
  if (nb === st.lk2 && yg === st.lyg) return;
  // boughs that go send their butterflies off
  for (let j = nb; j < st.nb; j++) {
    for (let s = 0; s < st.nsl[j]; s++) {
      const c = j * MAXS + s;
      while (st.cnt[c] > 0) {
        const a = freeAgent(st);
        if (a < 0) break;
        launch(st, a, slotX(st, j, s) * 256 + 128, ycAt(st, j, slotU(s)) + 512 + rndInt(st, 1024), 200 << 8);
        st.cnt[c]--;
      }
      st.cnt[c] = 0;
      st.warm[c] = BASE << 8;
    }
  }
  st.nb = nb;
  st.yg = yg;
  st.lk2 = nb;
  st.lyg = yg;
  const top = 5;
  const bot = (gh ? yg - 14 : H - 18);
  for (let j = 0; j < nb; j++) {
    st.yr[j] = (top << 8) + ((((j * 2 + 1) * (bot - top)) << 8) / (2 * nb) | 0) + ((st.bj[j] * (bot - top)) / (nb * 8) | 0);
    st.nsl[j] = Math.min(MAXS, ((st.blen[j] - 12) / 6 | 0) + 1);
  }
  // the wet ground: mud, a winding trickle, stones
  if (gh) {
    for (let x = 0; x < W; x++) {
      const w = (yg << 8) + ((gh * 150) | 0) + ((SIN[(x * 53 + 700) & 4095] * gh * 40) >> 14) + ((SIN[(x * 131 + 1900) & 4095] * gh * 14) >> 14);
      st.wyc[x] = w;
    }
    for (let y = yg; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const d = (y << 8) + 128 - st.wyc[x];
        const hw = 192 + ((gh * 26) | 0);
        if (d > -hw && d < hw) st.ground[i] = 1;
        else if (NZ[((y * 2) & 127) * W + ((x * 2 + 9) & 63)] > 200) st.ground[i] = 2;
        else st.ground[i] = 0;
      }
  }
}

// -------- the light --------

function light(st, sb, part) {
  const G = st.sung;
  const Z = st.hzg;
  const C = st.clg;
  for (let cy = part * 8; cy < part * 8 + 8; cy++)
    for (let cx = 0; cx < LW; cx++) {
      const X8 = cx * 1024 + 384;
      const Y8 = cy * 1024 + 384;
      const p = (X8 * COSB - Y8 * SINB) >> 14; // across the shafts
      const q = (X8 * SINB + Y8 * COSB) >> 14; // down them
      let beam = 0;
      for (let b = 0; b < NBEAM; b++) {
        const w = st.bw[b];
        let d = p - st.bp[b];
        if (d < 0) d = -d;
        if (d >= w) continue;
        const f = (d << 8) / w | 0;
        const k = (st.bs[b] * (224 + ((SIN[st.bph[b]] * 32) >> 14))) >> 8; // the canopy sways
        const f2 = (f * f) >> 8;
        beam += (k * (256 - ((f2 * f2) >> 8))) >> 8; // flat across, falling off at the edges
      }
      if (beam > 256) beam = 256;
      const c = nzAt((X8 >> 2) + st.cox, (Y8 >> 2) + st.coy);
      let cl = (c * 256 - st.wx) >> 6; // through the cloud
      cl = cl < 0 ? 0 : cl > 256 ? 256 : cl;
      const hz = (((beam * (cl < 80 ? 80 : cl)) >> 8) * sb) >> 8; // a thin cloud still lets a pale shaft through
      const n = nzAt(p + p + st.fox, (q >> 1) + 4000);
      let fl = 120 + ((n * 180) >> 8); // the canopy breaks a shaft into flecks
      if (fl > 256) fl = 256;
      const sv = (hz * fl) >> 7;
      G[cy * LW + cx] = sv > 256 ? 256 : sv;
      Z[cy * LW + cx] = hz;
      C[cy * LW + cx] = (cl + c) >> 1; // thicker and thinner cloud, even when it covers the sun
    }
}

function sunAt(G, x8, y8) {
  let fx = (x8 - 384) >> 2;
  let fy = (y8 - 384) >> 2;
  if (fx < 0) fx = 0;
  if (fx > (LW - 1) * 256 - 1) fx = (LW - 1) * 256 - 1;
  if (fy < 0) fy = 0;
  if (fy > (LH - 1) * 256 - 1) fy = (LH - 1) * 256 - 1;
  const cx = fx >> 8;
  const cy = fy >> 8;
  const ux = fx & 255;
  const uy = fy & 255;
  const i = cy * LW + cx;
  const a = G[i];
  const b = G[i + 1];
  const c = G[i + LW];
  const d = G[i + LW + 1];
  const t = a + (((b - a) * ux) >> 8);
  const u = c + (((d - c) * ux) >> 8);
  return t + (((u - t) * uy) >> 8);
}

function newBeam(st, b, from) {
  st.bw[b] = (lerpK(BWID, st.k1) * (160 + rndInt(st, 192))) >> 8;
  st.bs[b] = 150 + rndInt(st, 107);
  st.bv[b] = 1 + rndInt(st, 3);
  st.bph[b] = rndInt(st, 4096);
  st.bp[b] = from;
}

// -------- butterflies --------

function launch(st, a, x8, y8, warm) {
  st.as[a] = 1;
  st.ax[a] = x8;
  st.ay[a] = y8;
  st.avx[a] = rndInt(st, 81) - 40;
  st.avy[a] = 40 + rndInt(st, 40); // they drop before the first flap
  st.ah[a] = rndInt(st, 4096);
  st.aw[a] = warm;
  st.aph[a] = rndInt(st, 4096);
  st.agl[a] = 0;
  st.at[a] = 0;
  st.atg[a] = -1;
  st.au[a] = 1;
  st.atn[a] = rndInt(st, 256);
}

function pickSlot(st, a) {
  let best = -1;
  let bs = 1 << 30;
  const x = st.ax[a] >> 8;
  const y = st.ay[a] >> 8;
  for (let k = 0; k < 8; k++) {
    const j = rndInt(st, st.nb);
    const s = rndInt(st, st.nsl[j]);
    const c = j * MAXS + s;
    if (st.cnt[c] + st.au[a] > CAPN) continue;
    const dx = slotX(st, j, s) - x;
    const dy = (ycAt(st, j, slotU(s)) >> 8) - y;
    const score = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) - (st.cnt[c] >> 2);
    if (score < bs) {
      bs = score;
      best = c;
    }
  }
  st.atg[a] = best;
}

// steer toward a point at a pace, keeping some wander
function steer(st, a, tx, ty, pace) {
  const dx = tx - st.ax[a];
  const dy = ty - st.ay[a];
  const dd = isqrt(((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) | 0) << 4;
  if (dd < 64) return dd;
  const vx = ((dx * pace) / dd) | 0;
  const vy = ((dy * pace) / dd) | 0;
  st.avx[a] += (vx - st.avx[a]) >> 3;
  st.avy[a] += (vy - st.avy[a]) >> 3;
  return dd;
}

function flap(st, a, sunny) {
  if (st.agl[a] > 0) {
    st.agl[a]--;
    st.aph[a] = 0;
    return;
  }
  const old = st.aph[a];
  st.aph[a] = (old + 330 + (st.atn[a] & 63)) & 4095;
  if (st.aph[a] < old && rndInt(st, 256) < 70 + (sunny >> 1)) st.agl[a] = 12 + rndInt(st, 30);
}

function stepAgent(st, a) {
  const s = st.as[a];
  const G = st.sung;
  const yg8 = st.yg << 8;
  if (s === 9) {
    // a clump torn from a bough turns as it falls, then bursts
    st.avy[a] += 3;
    st.ax[a] += st.avx[a];
    st.ay[a] += st.avy[a];
    st.aph[a] = (st.aph[a] + 40) & 4095;
    st.at[a]--;
    if (st.at[a] <= 0 || st.ay[a] > yg8 - 512) {
      const x8 = st.ax[a];
      const y8 = st.ay[a];
      let m = st.au[a];
      st.as[a] = 0;
      while (m > 0) {
        const b = freeAgent(st);
        if (b < 0) break;
        launch(st, b, x8 + rndInt(st, 1536) - 768, y8 + rndInt(st, 1024) - 512, 230 << 8);
        st.avy[b] = -40 - rndInt(st, 60);
        m--;
      }
    }
    return;
  }
  const sun = sunAt(G, st.ax[a], st.ay[a]);
  const tw = (BASE + ((sun * (255 - BASE)) >> 8)) << 8;
  st.aw[a] += (tw - st.aw[a]) >> 8;
  if (s === 4 || s === 6) {
    // sitting on the wet ground
    st.at[a]--;
    if (s === 4 && st.agl[a] > 0) st.agl[a]--;
    else if (s === 4 && rndInt(st, 512) < 3 + (sun >> 5)) st.agl[a] = 20 + rndInt(st, 60); // a moment with the wings open
    if (st.at[a] <= 0 || st.yg >= H) {
      if (s === 6) {
        st.as[a] = 7;
        st.aw[a] = 200 << 8;
        pickSlot(st, a);
        st.avy[a] = -30;
      } else {
        st.as[a] = 1;
        st.aw[a] = 190 << 8;
        st.avy[a] = -60;
        st.ah[a] = 3072 + rndInt(st, 512) - 256;
      }
    }
    return;
  }
  if (s === 5) {
    // a courting pair tumbling down
    st.aph[a] = (st.aph[a] + 90) & 4095;
    st.ax[a] += (SIN[st.aph[a]] * 3) >> 12;
    st.ay[a] += 70;
    if (st.yg < H && st.ay[a] >= st.aty[a]) {
      st.as[a] = 6;
      st.at[a] = 360 + rndInt(st, 600);
      st.ay[a] = st.aty[a];
    } else if (st.ay[a] > (H - 3) << 8) {
      st.as[a] = 7;
      pickSlot(st, a);
    }
    if (st.ax[a] < 512) st.ax[a] = 512;
    if (st.ax[a] > (W - 3) << 8) st.ax[a] = (W - 3) << 8;
    return;
  }
  flap(st, a, sun);
  if (s === 1) {
    // flying: wander, drawn to the lit air, pulled north-east in spring
    let h = st.ah[a] + rndInt(st, 49) - 24;
    const ch = SIN[(h + 1024) & 4095];
    const sh = SIN[h & 4095];
    const l = sunAt(G, st.ax[a] + ((SIN[(h + 1324) & 4095] * 6) >> 6), st.ay[a] + ((SIN[(h + 300) & 4095] * 6) >> 6));
    const r = sunAt(G, st.ax[a] + ((SIN[(h + 724) & 4095] * 6) >> 6), st.ay[a] + ((SIN[(h - 300) & 4095] * 6) >> 6));
    if (l > r + 8) h += 14;
    else if (r > l + 8) h -= 14;
    const x = st.ax[a];
    const y = st.ay[a];
    // keep off the edges and out of the ground
    if (x < 1536 && ch < 0) h += sh > 0 ? -48 : 48;
    if (x > (W - 6) << 8 && ch > 0) h += sh > 0 ? 48 : -48;
    if (y < 1024 && sh < 0) h += ch > 0 ? 40 : -40;
    if (y > yg8 - 1536 && sh > 0) h += ch > 0 ? -40 : 40;
    const dr = st.drift;
    if (dr) {
      // north-east is heading 3584
      const e = ((3584 - h + 2048) & 4095) - 2048;
      h += (e * dr) >> 11;
    }
    st.ah[a] = h & 4095;
    const pace = 40 + (st.atn[a] >> 3) + (st.agl[a] > 0 ? 14 : 0);
    const vx = (SIN[(st.ah[a] + 1024) & 4095] * pace) >> 14;
    const vy = (SIN[st.ah[a]] * pace) >> 14;
    st.avx[a] += (vx - st.avx[a]) >> 3;
    st.avy[a] += (vy - st.avy[a]) >> 3;
    // the flight runs out when the air has cooled it
    st.at[a]++;
    if (st.aw[a] < TH_LAND << 8 && st.at[a] > st.roam) {
      st.as[a] = 2;
      pickSlot(st, a);
    } else if (st.yg < H && rndInt(st, 65536) < st.thirst) {
      st.as[a] = 3;
      const gx = 3 + rndInt(st, W - 6);
      st.atx[a] = gx << 8;
      const side = rndInt(st, 2) ? 1 : -1;
      let gy = st.wyc[gx] + side * (384 + rndInt(st, 512) + ((H - st.yg) << 3));
      if (gy < (st.yg << 8) + 384) gy = (st.yg << 8) + 384;
      if (gy > (H - 2) << 8) gy = (H - 2) << 8;
      st.aty[a] = gy;
    } else if (rndInt(st, 65536) < st.woo) {
      // a male catches a female close by
      for (let k = 0; k < 6; k++) {
        const b = rndInt(st, NA);
        if (b === a || st.as[b] !== 1) continue;
        const dx = st.ax[b] - x;
        const dy = st.ay[b] - y;
        if (dx > -1536 && dx < 1536 && dy > -1536 && dy < 1536) {
          st.as[b] = 0;
          st.as[a] = 5;
          st.au[a] = 2;
          st.aph[a] = rndInt(st, 4096);
          const gy = st.yg < H ? (st.yg << 8) + 512 + rndInt(st, Math.max(1, ((H - st.yg - 3) << 8) + 1)) : H << 8;
          st.aty[a] = gy;
          break;
        }
      }
    }
  } else if (s === 2 || s === 7) {
    // making for a bunch; a pair flies slower
    if (st.aw[a] > (TH_LAND + 40) << 8 && s === 2) {
      st.as[a] = 1;
      st.at[a] = 0;
    } else {
      const c = st.atg[a];
      const j = (c / MAXS) | 0;
      const sl = c - j * MAXS;
      if (c < 0 || j >= st.nb || st.cnt[c] + st.au[a] > CAPN) {
        pickSlot(st, a);
      } else {
        // it weaves a little on the way in
        st.ah[a] = (st.ah[a] + rndInt(st, 49) - 24) & 4095;
        const tx = (slotX(st, j, sl) << 8) + 128 + ((SIN[(st.ah[a] + 1024) & 4095] * 640) >> 14);
        const ty = ycAt(st, j, slotU(sl)) + 640 + BLT[st.cnt[c]] + ((SIN[st.ah[a]] * 384) >> 14);
        const d = steer(st, a, tx, ty, s === 7 ? 34 : 48);
        if (d < 640) {
          st.cnt[c] += st.au[a];
          st.as[a] = 0;
          return;
        }
      }
    }
  } else if (s === 3) {
    if (st.yg >= H) {
      st.as[a] = 1;
    } else {
      const d = steer(st, a, st.atx[a], st.aty[a], 52);
      if (d < 300) {
        st.as[a] = 4;
        st.ax[a] = st.atx[a];
        st.ay[a] = st.aty[a];
        st.avx[a] = 0;
        st.avy[a] = 0;
        st.at[a] = 300 + rndInt(st, 1200);
        st.agl[a] = 0;
        return;
      }
    }
  } else if (s === 8) {
    // leaving the roost by the nearest side
    steer(st, a, st.ax[a] < 32 << 8 ? -2048 : (W + 8) << 8, st.ay[a] - 2048, 56);
    if (st.ax[a] < -1024 || st.ax[a] > (W + 4) << 8) {
      st.as[a] = 0;
      return;
    }
  }
  // the beat of the wings lifts and drops it a little
  const bob = (SIN[st.aph[a]] * 10) >> 14;
  st.ax[a] += st.avx[a];
  st.ay[a] += st.avy[a] - bob;
  if (s !== 8) {
    if (st.ax[a] < 512) st.ax[a] = 512;
    if (st.ax[a] > (W - 3) << 8) st.ax[a] = (W - 3) << 8;
  }
  if (st.ay[a] < 256) st.ay[a] = 256;
  if (st.ay[a] > (H - 2) << 8) st.ay[a] = (H - 2) << 8;
}

// -------- a step --------

function step(st) {
  st.steps++;
  // weather: three slow waves that never line up, and a walk
  st.w1 = (st.w1 + 419) & 0xfffff; // 42 s
  st.w2 = (st.w2 + 263) & 0xfffff; // 66 s
  st.w3 = (st.w3 + 643) & 0xfffff; // 27 s
  st.wou += rndInt(st, 2773) - 1386 - (st.wou >> 11);
  const wave = (SIN[st.w1 >> 8] * 34 + SIN[st.w2 >> 8] * 22 + SIN[st.w3 >> 8] * 18) >> 14;
  let wx = lerpK(CLOUDT, st.k1) + wave + (st.wou >> 10);
  st.wx = (wx < 8 ? 8 : wx > 250 ? 250 : wx) << 8;
  st.cox = (st.cox + 7) & 16383; // the noise wraps at 64 x 128 LEDs
  st.coy = (st.coy + 2) & 32767;
  st.fox = (st.fox + 3) & 16383;
  // the shafts creep as the sun moves, and sway with the canopy
  const sb = lerpK(BEAMS, st.k1);
  for (let b = 0; b < NBEAM; b++) {
    st.bp[b] -= st.bv[b];
    st.bph[b] = (st.bph[b] + 7 + b) & 4095;
    if (st.bp[b] < -15360) newBeam(st, b, 17920);
  }
  light(st, sb, st.steps & 3); // a quarter of the grid each step
  // the wind gusts through the canopy and the boughs bob, the tips most
  st.gust += rndInt(st, 129) - 64 - (st.gust >> 8);
  for (let j = 0; j < st.nb; j++) {
    st.swv[j] += ((st.gust - st.swy[j]) >> 5) - (st.swv[j] >> 4) + rndInt(st, 33) - 16;
    st.swy[j] += st.swv[j] >> 2;
  }
  // boughs bow under their load
  if ((st.steps & 7) === 0)
    for (let j = 0; j < st.nb; j++) {
      let load = 0;
      for (let s = 0; s < st.nsl[j]; s++) load += st.cnt[j * MAXS + s];
      const t = (load * 256) / 72 | 0;
      st.sag[j] += (t - st.sag[j]) >> 4;
    }
  // bunches warm in the sun and send off butterflies
  const fly = lerpK(FLYT, st.k3);
  const rest = lerpK(REST, st.k3);
  const G = st.sung;
  for (let j = 0; j < st.nb; j++)
    for (let s = 0; s < st.nsl[j]; s++) {
      const c = j * MAXS + s;
      const x8 = slotX(st, j, s) * 256 + 128;
      const y8 = ycAt(st, j, slotU(s)) + 640 + (BLT[st.cnt[c]] >> 1);
      const sun = sunAt(G, x8, y8);
      const tw = (BASE + ((sun * (255 - BASE)) >> 8)) << 8;
      st.warm[c] += (tw - st.warm[c]) >> 8;
      const over = (st.warm[c] >> 8) - fly;
      if (st.cnt[c] > 0 && rndInt(st, 65536) < (over > 0 ? over * 22 : 0) + st.cnt[c] * rest) {
        const a = freeAgent(st);
        if (a >= 0) {
          st.cnt[c]--;
          launch(st, a, x8 + rndInt(st, 1024) - 512, y8 + rndInt(st, BLT[st.cnt[c]] + 256), st.warm[c] + (10 << 8));
        }
      }
    }
  // now and then a heavy bunch tears loose
  if (st.nb && rndInt(st, 4096) < 6) {
    const j = rndInt(st, st.nb);
    const s = rndInt(st, st.nsl[j]);
    const c = j * MAXS + s;
    if (st.cnt[c] > 44) {
      const a = freeAgent(st);
      if (a >= 0) {
        const m = (st.cnt[c] * (90 + rndInt(st, 80))) >> 8;
        st.cnt[c] -= m;
        st.as[a] = 9;
        st.au[a] = m;
        st.ax[a] = slotX(st, j, s) * 256 + 128;
        st.ay[a] = ycAt(st, j, slotU(s)) + 640 + BLT[st.cnt[c]];
        st.avx[a] = rndInt(st, 41) - 20;
        st.avy[a] = 0;
        st.at[a] = 40 + rndInt(st, 40);
        st.aph[a] = rndInt(st, 4096);
      }
    }
  }
  st.drift = lerpK(DRIFT, st.k3);
  st.roam = lerpK(ROAM, st.k3);
  st.thirst = lerpK(THIRST, st.k4);
  st.woo = lerpK(WOO, st.k3);
  for (let a = 0; a < NA; a++) if (st.as[a]) stepAgent(st, a);
  // the roost keeps its numbers: newcomers fly in, the extra fly out
  if (st.steps % 30 === 0) {
    let slots = 0;
    let u = 0;
    for (let j = 0; j < st.nb; j++) {
      slots += st.nsl[j];
      for (let s = 0; s < st.nsl[j]; s++) u += st.cnt[j * MAXS + s];
    }
    for (let a = 0; a < NA; a++) if (st.as[a] && st.as[a] !== 8) u += st.au[a];
    const target = slots * PER;
    if (u < target - 4) {
      let n = (target - u) >> 5;
      if (n < 1) n = 1;
      if (n > 6) n = 6;
      while (n-- > 0) {
        const a = freeAgent(st);
        if (a < 0) break;
        const fromSide = rndInt(st, 2);
        launch(st, a, fromSide ? (rndInt(st, 2) ? -512 : (W + 1) << 8) : rndInt(st, W) << 8, fromSide ? (8 + rndInt(st, 40)) << 8 : -512, (TH_LAND + 20) << 8);
        st.ah[a] = 1024 + rndInt(st, 1024) - 512;
      }
    } else if (u > target + 4) {
      for (let k = 0; k < 4; k++) {
        const a = rndInt(st, NA);
        if (st.as[a] === 1) {
          st.as[a] = 8;
          break;
        }
      }
    }
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  for (let j = 0; j < MAXB; j++) {
    st.side[j] = (j + 1) & 1;
    st.blen[j] = 44 + rndInt(st, 16);
    st.droop[j] = (2 << 8) + rndInt(st, 3 << 8);
    st.bj[j] = rndInt(st, 9) - 4;
    st.sag[j] = 0;
  }
  st.w1 = rndInt(st, 4096) << 8;
  st.w2 = rndInt(st, 4096) << 8;
  st.w3 = rndInt(st, 4096) << 8;
  st.wou = -40 << 10; // the day opens with the sun out
  st.cox = rndInt(st, 16384);
  st.coy = rndInt(st, 32768);
  for (let b = 0; b < NBEAM; b++) newBeam(st, b, -13000 + b * 6600 + rndInt(st, 2000));
  layout(st);
  for (let j = 0; j < st.nb; j++)
    for (let s = 0; s < st.nsl[j]; s++) {
      const c = j * MAXS + s;
      st.cnt[c] = PER - 12 + rndInt(st, 25);
      st.warm[c] = BASE << 8;
    }
  for (let k = 0; k < PRESTEPS; k++) step(st);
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
  }
  layout(st);
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

const FB = new Uint8Array(N * 3);
const SR = new Int32Array(W); // one row of the sun on surfaces
const ZR = new Int32Array(W); // and in the air
const CR = new Int32Array(W); // and the sky through the cloud
const XA = new Int32Array(W);
const XW = new Int32Array(W);
const YA = new Int32Array(H);
const YW = new Int32Array(H);
for (let x = 0; x < W; x++) {
  const fx = x * 64 + 32 - 128;
  XA[x] = fx < 0 ? 0 : Math.min(LW - 2, fx >> 8);
  XW[x] = fx < 0 ? 0 : (fx >> 8) >= LW - 1 ? 256 : fx & 255;
}
for (let y = 0; y < H; y++) {
  const fy = y * 64 + 32 - 128;
  YA[y] = fy < 0 ? 0 : Math.min(LH - 2, fy >> 8);
  YW[y] = fy < 0 ? 0 : (fy >> 8) >= LH - 1 ? 256 : fy & 255;
}
const SUNY = new Int32Array((H * W) >> 1); // the sun on surfaces, a pair of LEDs to a value, for this frame
const AMB = new Int32Array((H * W) >> 1); // the sky's light, the same way, 160..256
const BL = new Int32Array(W); // the bunches' length under one bough, 256ths
const BS = new Int32Array(W); // which slot each column hangs from

function put(x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  FB[o] = r > 255 ? 255 : r;
  FB[o + 1] = g > 255 ? 255 : g;
  FB[o + 2] = b > 255 ? 255 : b;
}

// a butterfly: open, half open or shut by its wing phase, lit by the sun where it is
function butterfly(x, y, ph, glide, tone, lit) {
  const k = 150 + ((lit * 106) >> 8) + (tone & 31) - 16;
  const wr = (WING[0] * k) >> 8;
  const wg = ((WING[1] + ((tone >> 5) & 7) * 3 - 10) * k) >> 8;
  const wb = (WING[2] * k) >> 8;
  const dr = (WINGD[0] * k) >> 8;
  const dg = (WINGD[1] * k) >> 8;
  const db = (WINGD[2] * k) >> 8;
  const open = glide ? 32768 : SIN[(ph + 1024) & 4095] + 16384; // 0..32768
  if (open > 21000) {
    // wings spread: two forewings, two hindwings, the body
    put(x - 2, y - 1, wr, wg, wb);
    put(x - 1, y - 1, wr, wg, wb);
    put(x + 1, y - 1, wr, wg, wb);
    put(x + 2, y - 1, wr, wg, wb);
    put(x - 2, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x - 1, y, dr, dg, db);
    put(x, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x + 1, y, dr, dg, db);
    put(x + 2, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x - 1, y + 1, dr >> 1, dg >> 1, db >> 1);
    put(x + 1, y + 1, dr >> 1, dg >> 1, db >> 1);
  } else if (open > 9000) {
    put(x - 1, y - 1, wr, wg, wb);
    put(x + 1, y - 1, wr, wg, wb);
    put(x - 1, y, dr, dg, db);
    put(x, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x + 1, y, dr, dg, db);
  } else {
    // wings closed over the back: the pale underside, edge on
    const sr = (SCALE[0] * k) >> 8;
    const sg = (SCALE[1] * k) >> 8;
    const sb = (SCALE[2] * k) >> 8;
    put(x, y - 1, sr, sg, sb);
    put(x + 1, y - 1, sr >> 1, sg >> 1, sb >> 1);
    put(x, y, VEIN[0] + 20, VEIN[1] + 14, VEIN[2] + 10);
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  const G = st.sung;
  const Z = st.hzg;
  const C = st.clg;
  const yg = st.yg;
  // the far forest and the shafts in the air
  for (let y = 0; y < H; y++) {
    const ya = YA[y];
    const yw = YW[y];
    for (let cx = 0; cx < LW; cx++) {
      const a = G[ya * LW + cx];
      SR[cx] = a + (((G[(ya + 1) * LW + cx] - a) * yw) >> 8);
      const z = Z[ya * LW + cx];
      ZR[cx] = z + (((Z[(ya + 1) * LW + cx] - z) * yw) >> 8);
      const q = C[ya * LW + cx];
      CR[cx] = q + (((C[(ya + 1) * LW + cx] - q) * yw) >> 8);
    }
    const ground = y >= yg;
    for (let x = 0; x < W; x += 2) {
      // the light changes slowly across, so two LEDs share it
      const s0 = SR[XA[x]];
      const sun = s0 + (((SR[XA[x] + 1] - s0) * XW[x]) >> 8);
      const z0 = ZR[XA[x]];
      const hz = z0 + (((ZR[XA[x] + 1] - z0) * XW[x]) >> 8);
      const q0 = CR[XA[x]];
      const amb = 160 + (((q0 + (((CR[XA[x] + 1] - q0) * XW[x]) >> 8)) * 3) >> 3); // cloud shadows sweep over the roost
      const p = (y * W + x) >> 1;
      SUNY[p] = sun;
      AMB[p] = amb;
      if (!ground) {
        // the far forest, and the shafts lighting the air; none of these passes 255
        const hr = (SUNC[0] * hz) >> 9;
        const hg = (SUNC[1] * hz) >> 9;
        const hb = (SUNC[2] * hz) >> 9;
        for (let o = p * 6; o < p * 6 + 6; o += 3) {
          FB[o] = BG[o] + hr;
          FB[o + 1] = BG[o + 1] + hg;
          FB[o + 2] = BG[o + 2] + hb;
        }
        continue;
      }
      const m = 120 + ((sun * 300) >> 8);
      for (let xx = x; xx < x + 2; xx++) {
        const i = y * W + xx;
        const o = i * 3;
        const t = st.ground[i];
        let r;
        let g;
        let b;
        if (t === 1) {
          // water: the sky in it, the sun glinting
          r = (28 * amb) >> 8;
          g = (52 * amb) >> 8;
          b = (64 * amb) >> 8;
          if (sun > 60 && (hash(xx * 7 + (st.steps >> 4), y) & 255) < (sun >> 2)) {
            r += 150;
            g += 140;
            b += 110;
          } else {
            r += (sun * 40) >> 8;
            g += (sun * 44) >> 8;
            b += (sun * 40) >> 8;
          }
        } else if (t === 2) {
          r = (70 * m) >> 8;
          g = (64 * m) >> 8;
          b = (58 * m) >> 8;
        } else {
          const n = NZ[i];
          r = ((34 + (n >> 4)) * m) >> 8;
          g = ((24 + (n >> 5)) * m) >> 8;
          b = ((18 + (n >> 5)) * m) >> 8;
        }
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = b;
      }
    }
  }
  // the boughs, top to bottom, each with its bunches hanging under it
  const open0 = TH_OPEN << 8;
  const stp = st.steps & 4095;
  for (let j = 0; j < st.nb; j++) {
    const side = st.side[j];
    const L = st.blen[j];
    // the bunches' length along the bough
    for (let x = 0; x < W; x++) {
      BL[x] = 0;
      BS[x] = -1;
    }
    for (let s = 0; s < st.nsl[j]; s++) {
      const c = j * MAXS + s;
      const n = st.cnt[c];
      if (!n) continue;
      const len = BLT[n];
      const sx = slotX(st, j, s);
      const hw0 = 320 + (len >> 3); // half its width at the top, 256ths
      const hw = (hw0 + 255) >> 8;
      for (let dx = -hw; dx <= hw; dx++) {
        const x = sx + dx;
        if (x < 0 || x >= W) continue;
        const e = hw0 - (dx < 0 ? -dx : dx) * 256;
        if (e <= 0) continue;
        // it narrows as it hangs, so the side columns stop short
        let v = ((((e * len) / hw0) | 0) * 5) / 3 | 0;
        if (v > len) v = len;
        if (v > BL[x]) {
          BL[x] = v;
          BS[x] = c;
        }
      }
    }
    for (let u = 0; u <= L; u++) {
      const x = side ? W - 1 - u : u;
      if (x < 0 || x >= W) continue;
      const yc = ycAt(st, j, u);
      const yi = yc >> 8;
      const th = u < L - 8 ? 3 : 2; // the spray thins at its tip
      // needles
      for (let dy = -th; dy <= th - 1; dy++) {
        const y = yi + dy;
        if (y < 0 || y >= H) continue;
        const i = y * W + x;
        if ((dy === -th || dy === th - 1) && NZ[((y * 5 + j * 13) & 127) * W + ((x * 3 + j * 7) & 63)] < 110) continue; // ragged edges
        const sun = SUNY[i >> 1];
        const lit = ((160 + ((sun * 200) >> 8) + (dy < 0 ? 36 : 0)) * AMB[i >> 1]) >> 8;
        const tip = NZ[((x * 3 + dy * 7 + j * 11) & 127) * W + ((x * 5 + dy * 3 + j * 13) & 63)] > 150 ? 1 : 0; // new growth, here and there
        const o = i * 3;
        let r = ((tip ? NEEDLEL[0] : NEEDLE[0]) * lit) >> 8;
        let g = ((tip ? NEEDLEL[1] : NEEDLE[1]) * lit) >> 8;
        let b = ((tip ? NEEDLEL[2] : NEEDLE[2]) * lit) >> 8;
        if (u < 2) {
          r = (r * 3) >> 2;
          g = (g * 3) >> 2;
          b = (b * 3) >> 2;
        }
        FB[o] = r; // the brightest tip stays under 190
        FB[o + 1] = g;
        FB[o + 2] = b;
      }
      // the bunch hanging here: scales, one a butterfly, staggered
      const bl = BL[x];
      if (bl <= 0) continue;
      const c = BS[x];
      const warm = st.warm[c];
      const wo = warm > open0 ? (warm - open0) >> 8 : 0; // a warm bunch shows its wings even out of the sun
      const bot = yi + 1 + (bl >> 8) + ((hash(x, j) & 255) < (bl & 255) ? 1 : 0);
      const xx = x + 17 * j + 64;
      const col = (xx / 3) | 0;
      const lx = xx - col * 3;
      let hrow = -1;
      let hb = 0;
      let opn = false;
      let tone = 0;
      let red = 0;
      for (let y = yi + 1; y <= bot; y++) {
        if (y < 0 || y >= H) continue;
        const rr = y - yi + (col & 1) + 2;
        const row = (rr / 3) | 0;
        const ly = rr - row * 3;
        if (row !== hrow) {
          // one scale, one butterfly: its threshold, its wingbeat, its tone
          hrow = row;
          const h = hash(col, row + j * 64);
          hb = h & 255;
          opn = SIN[(((h >> 8) & 4095) + ((stp * (3 + ((h >> 20) & 7))) & 4095)) & 4095] > 2000;
          tone = 200 + ((h >> 12) & 63) - 32;
          red = ((h >> 24) & 15) > 11 ? 18 : 0;
        }
        const i = y * W + x;
        const o = i * 3;
        const sun = SUNY[i >> 1];
        const lit = ((196 + ((sun * 200) >> 8)) * AMB[i >> 1]) >> 8;
        let r;
        let g;
        let b;
        let bask = sun > 32 ? ((sun - 32) * 3) >> 1 : 0; // where a shaft lands they open to it
        bask += wo;
        if (opn && hb < (bask > 230 ? 230 : bask)) {
          // basking: the wings open to the sun
          if (ly === 2 && lx !== 1) {
            r = VEIN[0];
            g = VEIN[1];
            b = VEIN[2];
          } else if (lx === 1 && ly === 1) {
            r = VEIN[0];
            g = VEIN[1];
            b = VEIN[2];
          } else {
            r = (WING[0] * lit) >> 8;
            g = (WING[1] * lit) >> 8;
            b = (WING[2] * lit) >> 8;
          }
        } else {
          let k = ly === 0 ? 256 : ly === 1 ? 200 : 120;
          if (lx === 2) k -= 40;
          k = (k * tone) >> 8;
          r = ((SCALE[0] * k) >> 8) + red;
          g = (SCALE[1] * k) >> 8;
          b = (SCALE[2] * k) >> 8;
          if (y >= bot - 1) {
            r = (r + SCALED[0]) >> 1;
            g = (g + SCALED[1]) >> 1;
            b = (b + SCALED[2]) >> 1;
          }
          r = (r * lit) >> 8;
          g = (g * lit) >> 8;
          b = (b * lit) >> 8;
        }
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g > 255 ? 255 : g;
        FB[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // butterflies on the ground, then falling clumps, then the flyers
  for (let a = 0; a < NA; a++) {
    const s = st.as[a];
    if (s !== 4 && s !== 6) continue;
    const x = st.ax[a] >> 8;
    const y = st.ay[a] >> 8;
    const lit = SUNY[((y < 0 ? 0 : y > H - 1 ? H - 1 : y) * W + (x < 0 ? 0 : x > W - 1 ? W - 1 : x)) >> 1];
    if (s === 6) {
      butterfly(x - 1, y, 2048, 0, st.atn[a], lit >> 1);
      butterfly(x + 1, y, 2048, 0, st.atn[a] ^ 77, lit >> 1);
    } else butterfly(x, y, st.agl[a] > 0 ? 0 : 2048, st.agl[a] > 0 ? 1 : 0, st.atn[a], lit);
  }
  for (let a = 0; a < NA; a++) {
    if (st.as[a] !== 9) continue;
    const x = st.ax[a] >> 8;
    const y = st.ay[a] >> 8;
    const rr = 2 + (BLT[st.au[a] > CAPN ? CAPN : st.au[a]] >> 9);
    for (let dy = -rr; dy <= rr; dy++)
      for (let dx = -rr; dx <= rr; dx++) {
        if (dx * dx + dy * dy > rr * rr) continue;
        const h = hash(dx + (st.aph[a] >> 9), dy + a);
        const k = 110 + (h & 127);
        put(x + dx, y + dy, (SCALE[0] * k) >> 8, (SCALE[1] * k) >> 8, (SCALE[2] * k) >> 8);
      }
  }
  for (let a = 0; a < NA; a++) {
    const s = st.as[a];
    if (!s || s === 4 || s === 6 || s === 9) continue;
    const x = st.ax[a] >> 8;
    const y = st.ay[a] >> 8;
    const lit = SUNY[((y < 0 ? 0 : y > H - 1 ? H - 1 : y) * W + (x < 0 ? 0 : x > W - 1 ? W - 1 : x)) >> 1];
    if (s === 5) {
      // a pair tumbling: two butterflies turning round each other
      const ox = (SIN[(st.aph[a] + 1024) & 4095] * 2) >> 14;
      const oy = (SIN[st.aph[a]] * 1) >> 14;
      butterfly(x + ox, y + oy, st.aph[a] * 3, 0, st.atn[a], lit);
      butterfly(x - ox, y - oy + 1, st.aph[a] * 3 + 1500, 0, st.atn[a] ^ 91, lit);
    } else if (s === 7) {
      // a pair rising joined, the female hanging under the male
      butterfly(x, y, st.aph[a], st.agl[a] > 0 ? 1 : 0, st.atn[a], lit);
      butterfly(x, y + 2, 2048, 0, st.atn[a] ^ 91, lit >> 1);
    } else butterfly(x, y, st.aph[a], st.agl[a] > 0 ? 1 : 0, st.atn[a], lit);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
