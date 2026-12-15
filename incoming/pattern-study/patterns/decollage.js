// ===== Patternflow pattern =====
// Title:   Decollage
// Family:  decollage
// Idea:    Printed sheets pasted one over another on a wall are torn away in strips by passing hands, so every tear rolls back a curl of white paper and opens a ragged window down through older sheets to the concrete, each older layer paler from the sun, and a bill poster brushes fresh wet sheets over the worst of the scars.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: decollage, the torn-poster pictures of Mimmo Rotella (from 1953) and of Raymond Hains and Jacques Villegle; original, pattern round 529
// Round:   529
// ===============================
// @matrix 64x128
// @knobs Rip=-1..1, Sheets=0..4, Paste=-1..1, Ink=-1..1
//
// Knob 1: Rip. How the hands tear. At -1 someone peels patiently, long narrow strips pulled slowly and straight, so the wall goes to ribbons; at the opening strips a few LEDs wide with ragged edges; at 1 a vandal's yank, short wide chunks ripped out fast with torn fringes.
// Knob 2: Sheets. How many sheets deep the wall goes: one over the concrete at 0, so every tear shows grey; three at the opening; five at 4, so a deep tear opens terraces of older and older paper.
// Knob 3: Paste. How hard the paste holds. At -1 it barely holds, so a tear takes the sheets under the top one along with it in stacked steps; at the opening a tear mostly takes one or two; at 1 it holds fast, so only the printed skin comes away and leaves islands of its white backing stuck to the sheet below.
// Knob 4: Ink. How long the inks hold in the sun. At -1 they hold, every layer as bright as the day it went up; at the opening the oldest sheets fade over a couple of minutes to pastel; at 1 they fade in under a minute, so only the freshest sheet keeps its ink.
//
// The wall. Sheets come in three widths, the panel's, three quarters and half of it, pasted on an eight-LED grid where the wall is most torn. The bill poster brushes each one down from the top; it goes on dark and wet, with the sheet under it showing through, and dries from its edges inward. Hands come by every few seconds, grab where the most paper is and pull a strip, and the strip rolls back in a white curl as it goes, tearing the top sheet over its full width and the sheets under it over narrower bands, so the scar is a stack of ragged terraces with white torn rims. A scrap left standing with nothing round it to hold it comes away. Every minute or two someone rips one long strip from the top of the wall to the bottom, and every few minutes the poster crew comes back and pastes two or three fresh rows across the wall.

const W = 64;
const H = 128;
const N = W * H;
const STEP = 20; // ms a step
const MAXT = 2; // tears at once
const CURL = 1024; // the rolled-back paper, Q8 LEDs behind the front
const DRY = 160; // steps a sheet takes to dry where it dries last

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// the inks: cream, white, black, red, pink, orange, yellow, cyan, blue, green, violet, kraft
const PR = [238, 244, 26, 226, 255, 255, 255, 0, 34, 0, 122, 186];
const PG = [228, 244, 26, 38, 70, 132, 214, 172, 66, 164, 62, 150];
const PB = [204, 238, 30, 34, 150, 26, 16, 226, 206, 104, 196, 104];
const LIGHT = [0, 1, 6, 4, 7, 5, 11];
const DARK = [2, 8, 3, 10, 9];
const STRONG = [2, 3, 8, 10, 9, 4, 5, 7];
const BRIGHT = [0, 1, 6, 4, 7, 5];
// the paper itself: what the sun bleaches toward, and the white of a torn edge or a backing
const SUNR = 240;
const SUNG = 230;
const SUNB = 206;
const BKR = 232;
const BKG = 226;
const BKB = 210;
// the curl's shading from the front back, sixteen steps over four LEDs
const CURLS = [176, 222, 250, 255, 246, 232, 218, 204, 192, 182, 172, 164, 156, 150, 144, 138];

// floor of the square root, for the rings
const SQ = new Uint8Array(20480);
for (let r = 0, i = 0; i < 20480; i++) {
  while ((r + 1) * (r + 1) <= i) r++;
  SQ[i] = r;
}

const h32 = (a) => {
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return (a ^ (a >>> 16)) >>> 0;
};

// the concrete under it all, fixed to the LED: a fine grain and broad stains
const TX = new Int8Array(N);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const g = (h32(i + 7919) % 17) - 8;
    const s = (noise2(0x5a17, x, y, 4) - 128) >> 4;
    TX[i] = g + s;
  }

// value noise along a line: s in Q8 LEDs, a lattice of 2^ls LEDs, 0..255
function noise1(seed, s, ls) {
  const i = s >> (8 + ls);
  const f = (s >> ls) & 255;
  const a = h32((seed + i) >>> 0) & 255;
  const b = h32((seed + i + 1) >>> 0) & 255;
  const u = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  return a + (((b - a) * u) >> 8);
}

// value noise over the wall: x, y in LEDs, a lattice of 2^ls LEDs, 0..255
function noise2(seed, x, y, ls) {
  const ix = x >> ls;
  const iy = y >> ls;
  const m = (1 << ls) - 1;
  const fx = (x & m) << (8 - ls);
  const fy = (y & m) << (8 - ls);
  const hx0 = Math.imul(ix, 0x9e3779b1);
  const hx1 = Math.imul(ix + 1, 0x9e3779b1);
  const hy0 = Math.imul(iy, 0x85ebca77);
  const hy1 = Math.imul(iy + 1, 0x85ebca77);
  const a = h32((seed ^ hx0 ^ hy0) >>> 0) & 255;
  const b = h32((seed ^ hx1 ^ hy0) >>> 0) & 255;
  const c = h32((seed ^ hx0 ^ hy1) >>> 0) & 255;
  const d = h32((seed ^ hx1 ^ hy1) >>> 0) & 255;
  const top = a + (((b - a) * fx) >> 8);
  const bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rndi = (n) => rnd() % n;
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    cap: 3,
    total: 0,
    stk: new Uint32Array(N), // up to four sheet ids an LED, the top one in the low byte
    stk5: new Uint8Array(N), // and a fifth under them
    cnt: new Uint8Array(N), // how many sheets an LED holds
    bk: new Uint8Array(N), // white backing left stuck over the top sheet, 0..255
    rm: new Uint8Array(N), // the white torn rim along the top sheet's edge, 0..255
    cb: new Uint8Array(N), // this frame's curls: 1 a curl's shadow, 2..255 the curl's shade
    pk: new Uint8Array(N), // which of its top sheet's inks covers an LED, worked out when the sheet goes on top
    sh: new Uint8Array(N), // the shadow a neighbour's sheet standing over it casts on an LED
    // the sheets, by id 1..255
    ref: new Int32Array(256),
    sx0: new Int32Array(256),
    sy0: new Int32Array(256),
    sx1: new Int32Array(256),
    sy1: new Int32Array(256),
    sg: new Int32Array(256),
    sc2: new Int32Array(256),
    sc3: new Int32Array(256),
    sm: new Int32Array(256),
    sby0: new Int32Array(256),
    sby1: new Int32Array(256),
    scx: new Int32Array(256),
    scy: new Int32Array(256),
    sr2: new Int32Array(256),
    sr2b: new Int32Array(256),
    sux: new Int32Array(256),
    suy: new Int32Array(256),
    svx: new Int32Array(256),
    svy: new Int32Array(256),
    soff: new Int32Array(256),
    sinv: new Int32Array(256),
    sborn: new Int32Array(256),
    lastId: 0,
    // each sheet's three inks as the sun has left them, refreshed every frame
    fr: new Uint8Array(768),
    fg: new Uint8Array(768),
    fb: new Uint8Array(768),
    // the tears under way
    ta: new Uint8Array(MAXT),
    tox: new Int32Array(MAXT),
    toy: new Int32Array(MAXT),
    tux: new Int32Array(MAXT),
    tuy: new Int32Array(MAXT),
    tlen: new Int32Array(MAXT),
    tw: new Int32Array(MAXT),
    trag: new Int32Array(MAXT),
    tdeep: new Int32Array(MAXT),
    tshr: new Int32Array(MAXT),
    tbk: new Int32Array(MAXT),
    trw: new Int32Array(MAXT),
    tfront: new Int32Array(MAXT),
    tspd: new Int32Array(MAXT),
    tseed: new Uint32Array(MAXT),
    // the sheet being brushed on
    pa: 0,
    pid: 0,
    pfront: 0,
    // the poster crew's rows still to paste
    qn: 0,
    qi: 0,
    qy0: new Int32Array(6),
    qh: new Int32Array(6),
    tearT: 0,
    pasteT: 0,
    bigT: 0,
    crewT: 0,
  };
}

// ---- the stack an LED holds ---------------------------------------------------

const inRect = (st, id, x, y) => x >= st.sx0[id] && x < st.sx1[id] && y >= st.sy0[id] && y < st.sy1[id];

function idAt(st, i, k) {
  return k < 4 ? (st.stk[i] >>> (8 * k)) & 255 : st.stk5[i];
}

function push(st, i, id) {
  const s = st.stk[i];
  const s5 = st.stk5[i]; // the fifth sheet, sixth now, which only a full stack drops
  st.stk5[i] = s >>> 24;
  st.stk[i] = ((s << 8) | id) >>> 0;
  st.ref[id]++;
  let c = st.cnt[i] + 1;
  st.total++;
  while (c > st.cap) {
    c--;
    st.ref[c === 5 ? s5 : idAt(st, i, c)]--;
    st.total--;
  }
  st.cnt[i] = c;
  st.bk[i] = 0;
  st.rm[i] = 0;
  st.pk[i] = part(st, id, i & 63, i >> 6);
  touched(st, i);
}

function pop(st, i) {
  const s = st.stk[i];
  st.ref[s & 255]--;
  st.stk[i] = ((s >>> 8) | (st.stk5[i] << 24)) >>> 0;
  st.stk5[i] = 0;
  const c = --st.cnt[i];
  st.total--;
  st.rm[i] = 0;
  if (c) st.pk[i] = part(st, st.stk[i] & 255, i & 63, i >> 6);
  touched(st, i);
}

// the shadow over an LED where its left, right or upper neighbour holds more sheets
// and a different top: lighter if that sheet's rectangle reaches over the LED
function reshade(st, i) {
  const { cnt, stk } = st;
  const c = cnt[i];
  let s = 0;
  if (c) {
    const x = i & 63;
    const y = i >> 6;
    const id = stk[i] & 255;
    if (x > 0 && cnt[i - 1] > c && (stk[i - 1] & 255) !== id) s = inRect(st, stk[i - 1] & 255, x, y) ? 36 : 72;
    if (x < W - 1 && cnt[i + 1] > c && (stk[i + 1] & 255) !== id) s = inRect(st, stk[i + 1] & 255, x, y) ? 36 : 72;
    if (y > 0 && cnt[i - W] > c && (stk[i - W] & 255) !== id) s = inRect(st, stk[i - W] & 255, x, y) ? 36 : 72;
  }
  st.sh[i] = s;
}

// an LED's stack changed: its shadow and those of the three LEDs it can shade
function touched(st, i) {
  const x = i & 63;
  reshade(st, i);
  if (x > 0) reshade(st, i - 1);
  if (x < W - 1) reshade(st, i + 1);
  if (i + W < N) reshade(st, i + W);
}

// ---- sheets -----------------------------------------------------------------

function pick(list, not1, not2) {
  let k = list[rndi(list.length)];
  for (let n = 0; n < 4 && (k === not1 || k === not2); n++) k = list[rndi(list.length)];
  if (k === not1 || k === not2) for (let j = 0; j < list.length; j++) if (list[j] !== not1 && list[j] !== not2) return list[j];
  return k;
}

// a fresh design for a sheet over x0..x1, y0..y1
function design(st, id, x0, y0, x1, y1) {
  st.sx0[id] = x0;
  st.sy0[id] = y0;
  st.sx1[id] = x1;
  st.sy1[id] = y1;
  const dark = rndi(100) < 34;
  const g = dark ? pick(DARK, -1, -1) : pick(LIGHT, -1, -1);
  const c2 = dark ? pick(BRIGHT, g, -1) : pick(STRONG, g, -1);
  const c3 = dark ? pick(BRIGHT, g, c2) : pick(STRONG, g, c2);
  st.sg[id] = g;
  st.sc2[id] = c2;
  st.sc3[id] = c3;
  const w = x1 - x0;
  const h = y1 - y0;
  const m = rndi(6);
  st.sm[id] = m;
  // a band across the top or the bottom, the way a bill carries its heading
  st.sby0[id] = 0;
  st.sby1[id] = 0;
  if (rndi(100) < 70) {
    const bh = 6 + rndi(9);
    const top = rndi(2) === 0;
    const inset = 4 + rndi(6);
    st.sby0[id] = top ? y0 + inset : y1 - inset - bh;
    st.sby1[id] = st.sby0[id] + bh;
  }
  // a centre somewhere on the sheet and on the panel
  let cx = x0 + 6 + rndi(w > 12 ? w - 12 : 1);
  let cy = y0 + 8 + rndi(h > 16 ? h - 16 : 1);
  cx = cx < 0 ? 0 : cx > W - 1 ? W - 1 : cx;
  cy = cy < 0 ? 0 : cy > H - 1 ? H - 1 : cy;
  st.scx[id] = cx;
  st.scy[id] = cy;
  const a = rndi(8) * 64 + 32 * rndi(2);
  st.sux[id] = SIN[(a + 256) & 1023] >> 6; // Q8
  st.suy[id] = SIN[a & 1023] >> 6;
  const b = (a + 256 + 128 + rndi(256)) & 1023;
  st.svx[id] = SIN[(b + 256) & 1023] >> 6;
  st.svy[id] = SIN[b & 1023] >> 6;
  const short = w < h ? w : h;
  if (m === 0) {
    // a disc, sometimes with a disc of the third ink inside
    const r = 10 + rndi((short >> 1) > 12 ? (short >> 1) - 2 : 11);
    st.sr2[id] = r * r;
    const rb = rndi(3) === 0 ? r >> 1 : 0;
    st.sr2b[id] = rb * rb;
  } else if (m === 1) {
    // stripes, 6 to 13 LEDs a pair
    const p = 3 + rndi(4);
    st.sinv[id] = (65536 / p) | 0;
    st.soff[id] = 65536 + rndi(4096);
  } else if (m === 2) {
    // rings, 4 to 7 LEDs a band
    const p = 4 + rndi(4);
    st.sinv[id] = (65536 / p) | 0;
  } else if (m === 3) {
    // dots on an eight-LED screen that grow along the sheet into solid ink
    st.soff[id] = rndi(8) | (rndi(8) << 3);
    const span = (w * Math.abs(st.sux[id]) + h * Math.abs(st.suy[id])) >> 8;
    st.sinv[id] = (65536 / (span > 8 ? span : 8)) | 0;
  } else if (m === 4) {
    // the sheet split in two along a line through the centre
  } else {
    // a wedge between two lines through the centre
  }
  st.sborn[id] = st.now;
}

// which of a sheet's three inks covers (x, y): 0 its ground, 1 its figure, 2 its band
function part(st, id, x, y) {
  if (y >= st.sby0[id] && y < st.sby1[id]) return 2;
  const m = st.sm[id];
  const dx = x - st.scx[id];
  const dy = y - st.scy[id];
  if (m === 0) {
    const d2 = dx * dx + dy * dy;
    if (d2 < st.sr2b[id]) return 2;
    return d2 < st.sr2[id] ? 1 : 0;
  }
  if (m === 1) {
    const u = x * st.sux[id] + y * st.suy[id] + st.soff[id];
    return (((u >> 4) * st.sinv[id]) >> 20) & 1;
  }
  if (m === 2) {
    let d2 = dx * dx + dy * dy;
    if (d2 > 20479) d2 = 20479;
    return ((SQ[d2] * st.sinv[id]) >> 16) & 1;
  }
  if (m === 3) {
    const o = st.soff[id];
    const lx = ((x + (o & 7)) & 7) * 2 - 7;
    const ly = ((y + (o >> 3)) & 7) * 2 - 7;
    let t = (((dx * st.sux[id] + dy * st.suy[id]) * st.sinv[id]) >> 16) + 128;
    t = t < 0 ? 0 : t > 255 ? 255 : t;
    return lx * lx + ly * ly < (t * 132) >> 8 ? 1 : 0;
  }
  const v = dx * st.sux[id] + dy * st.suy[id];
  if (m === 4) return v > 0 ? 1 : 0;
  return v > 0 && dx * st.svx[id] + dy * st.svy[id] > 0 ? 1 : 0;
}

function freeId(st) {
  let id = st.lastId;
  for (let n = 0; n < 255; n++) {
    id = id >= 255 ? 1 : id + 1;
    if (st.ref[id] === 0) {
      st.lastId = id;
      return id;
    }
  }
  return 0;
}

// how many of the panel's LEDs hold their full stack, Q8
const coverage = (st) => ((st.total * 256) / (N * st.cap)) | 0;

// ---- pasting ------------------------------------------------------------------

function beginPaste(st, x0, y0, x1, y1) {
  const id = freeId(st);
  if (!id) return;
  design(st, id, x0, y0, x1, y1);
  st.ref[id]++; // held while it goes up
  st.pa = 1;
  st.pid = id;
  st.pfront = (y0 < 0 ? 0 : y0) << 8;
}

// the bill poster's choice: of six sheets, the one over the worst-torn wall
function choosePaste(st) {
  let best = -1;
  let bx0 = 0;
  let by0 = 0;
  let bw = 64;
  let bh = 64;
  for (let c = 0; c < 6; c++) {
    const r = rndi(8);
    const w = r < 3 ? 64 : r < 6 ? 32 : 48;
    const x0 = w === 64 ? (rndi(3) - 1) * 8 : rndi(10) * 8 - 16;
    const h = 40 + 8 * rndi(12);
    const y0 = rndi(18) * 8 - 16;
    const ax0 = x0 < 0 ? 0 : x0;
    const ax1 = x0 + w > W ? W : x0 + w;
    const ay0 = y0 < 0 ? 0 : y0;
    const ay1 = y0 + h > H ? H : y0 + h;
    if (ax1 - ax0 < 24 || ay1 - ay0 < 24) continue;
    let sum = 0;
    let n = 0;
    for (let y = ay0 + 3; y < ay1; y += 8)
      for (let x = ax0 + 3; x < ax1; x += 8) {
        const i = y * W + x;
        sum += (st.cap - st.cnt[i]) * 4 + (st.bk[i] ? 2 : 0);
        n++;
      }
    const score = ((sum * 256) / n | 0) + (n >> 2) + rndi(40);
    if (score > best) {
      best = score;
      bx0 = x0;
      by0 = y0;
      bw = w;
      bh = h;
    }
  }
  if (best >= 0) beginPaste(st, bx0, by0, bx0 + bw, by0 + bh);
}

function stepPaste(st) {
  if (!st.pa) return;
  const id = st.pid;
  const f0 = st.pfront;
  const f1 = f0 + 384;
  st.pfront = f1;
  const x0 = st.sx0[id] < 0 ? 0 : st.sx0[id];
  const x1 = st.sx1[id] > W ? W : st.sx1[id];
  const yEnd = st.sy1[id] > H ? H : st.sy1[id];
  const ya = (f0 + 255) >> 8;
  let yb = (f1 + 255) >> 8;
  if (yb > yEnd) yb = yEnd;
  for (let y = ya; y < yb; y++) for (let x = x0; x < x1; x++) push(st, y * W + x, id);
  if (yb >= yEnd) {
    st.pa = 0;
    st.ref[id]--;
  }
}

// ---- tearing ------------------------------------------------------------------

// the strip's half width at s along it, Q8
function widthAt(st, t, s) {
  const si = s >> 8;
  let e = 256;
  if (si < 10) e = 96 + ((s * 160) / 2560 | 0);
  const rem = st.tlen[t] - si;
  if (rem < 16) e = rem <= 0 ? 0 : (e * rem) >> 4;
  const n = noise1(st.tseed[t], s, 3);
  return (((st.tw[t] * e) >> 8) * (160 + ((n * st.trag[t]) >> 8))) >> 8;
}

function launch(st, t, x, y, a, len, w, rag, deep, shr, bk, spd) {
  st.ta[t] = 1;
  st.tox[t] = (x << 8) + 128;
  st.toy[t] = (y << 8) + 128;
  st.tux[t] = SIN[(a + 256) & 1023];
  st.tuy[t] = SIN[a & 1023];
  st.tlen[t] = len;
  st.tw[t] = w;
  st.trag[t] = rag;
  st.tdeep[t] = deep;
  st.tshr[t] = shr;
  st.tbk[t] = bk;
  st.trw[t] = w < 1536 ? 320 + ((w * 400) >> 11) : 620;
  st.tfront[t] = 0;
  st.tspd[t] = spd;
  st.tseed[t] = rnd();
}

// the paste's hold, from the knob: how deep a tear goes, how much narrower each
// sheet under the top tears, and how much white backing stays behind
function hold(st) {
  const p = st.k3s; // -4096 .. 4096
  const dmax = ((4096 - p) * (st.cap - 1)) >> 13;
  const deep = 1 + rndi(dmax + 1) + (p < -2048 && st.cap > 1 ? 1 : 0);
  const shr = 30 + (((p + 4096) * 80) >> 13);
  const bk = p < -1024 ? 0 : ((p + 1024) * 150) / 5120 | 0;
  return [deep > st.cap ? st.cap : deep, shr, bk];
}

// a hand comes by: of four grips, the one with the most paper ahead of it
function chooseTear(st, t) {
  const r = st.k1s; // -4096 .. 4096
  const wq = r < 0 ? 1536 + ((r * 896) >> 12) : 1536 + ((r * 2304) >> 12);
  const lenLo = r < 0 ? 30 - ((r * 20) >> 12) : 30 - ((r * 12) >> 12);
  const lenSpan = r < 0 ? 60 - ((r * 10) >> 12) : 60 - ((r * 28) >> 12);
  const rag = 110 + ((r * (r < 0 ? 70 : 80)) >> 12);
  const spd = r < 0 ? 320 + ((r * 120) >> 12) : 320 + ((r * 320) >> 12);
  // a patient hand pulls straight down, a hurried one any which way
  const spread = r < 0 ? 400 + ((r * 300) >> 12) : 400;
  const sideP = r < 0 ? 20 + ((r * 20) >> 12) : 20;
  let best = -1;
  let bx = 0;
  let by = 0;
  let ba = 256;
  let blen = 40;
  for (let c = 0; c < 4; c++) {
    const x = rndi(W);
    const y = rndi(H - 24);
    const side = rndi(100) < sideP;
    const a = side ? (rndi(2) ? 0 : 512) + rndi(200) - 100 : 256 + rndi(spread) - (spread >> 1);
    const len = lenLo + rndi(lenSpan);
    const ux = SIN[(a + 256) & 1023];
    const uy = SIN[a & 1023];
    let sum = 0;
    for (let s = 0; s < len; s += 4) {
      const px = x + ((s * ux) >> 14);
      const py = y + ((s * uy) >> 14);
      if (px < 0 || px >= W || py < 0 || py >= H) break;
      sum += st.cnt[py * W + px];
    }
    const score = sum * 8 + rndi(16);
    if (score > best) {
      best = score;
      bx = x;
      by = y;
      ba = a & 1023;
      blen = len;
    }
  }
  const [deep, shr, bk] = hold(st);
  const w = (wq * (180 + rndi(152))) >> 8;
  const extra = st.k3s > 0 ? (st.k3s * 40) >> 12 : 0;
  launch(st, t, bx, by, ba, blen, w, rag + extra, deep, shr, bk, spd);
}

// someone rips a long strip from the top of the wall to the bottom
function bigRip(st, t) {
  const x = 8 + rndi(W - 16);
  const a = 256 + rndi(120) - 60;
  const [, shr, bk] = hold(st);
  launch(st, t, x, rndi(6), a, 124 + rndi(16), 2560 + rndi(1536), 170, st.cap, shr >> 1, bk, 560);
}

function stepTear(st, t) {
  const f0 = st.tfront[t];
  const f1 = f0 + st.tspd[t];
  st.tfront[t] = f1;
  const lenq = st.tlen[t] << 8;
  const ox = st.tox[t];
  const oy = st.toy[t];
  const ux = st.tux[t];
  const uy = st.tuy[t];
  const sb = f1 > lenq ? lenq : f1;
  if (sb > f0) {
    // the box round this slice of the strip, from its four corners
    const dm = ((st.tw[t] * (160 + st.trag[t])) >> 8) + 1280;
    let xa = 9999;
    let xb = -9999;
    let ya = 9999;
    let yb = -9999;
    for (let c = 0; c < 4; c++) {
      const s = c & 1 ? sb : f0;
      const d = c & 2 ? dm : -dm;
      const px = (ox + ((s * ux - d * uy) >> 14)) >> 8;
      const py = (oy + ((s * uy + d * ux) >> 14)) >> 8;
      if (px < xa) xa = px;
      if (px > xb) xb = px;
      if (py < ya) ya = py;
      if (py > yb) yb = py;
    }
    xa = xa < 0 ? 0 : xa;
    ya = ya < 0 ? 0 : ya;
    xb = xb > W - 1 ? W - 1 : xb;
    yb = yb > H - 1 ? H - 1 : yb;
    const seed = st.tseed[t];
    const deep = st.tdeep[t];
    const shr = st.tshr[t];
    const bkp = st.tbk[t];
    // each sheet down the stack tears at least 2.7 LEDs narrower a side than the one over it
    const sw = (st.tw[t] * shr) >> 8;
    const stp = sw > 700 ? sw : 700;
    for (let y = ya; y <= yb; y++) {
      const dy = (y << 8) + 128 - oy;
      for (let x = xa; x <= xb; x++) {
        const dx = (x << 8) + 128 - ox;
        const s = (dx * ux + dy * uy) >> 14;
        if (s < f0 || s >= sb) continue;
        let d = (dy * ux - dx * uy) >> 14;
        if (d < 0) d = -d;
        const w = widthAt(st, t, s) + (((noise2(seed, x, y, 2) - 128) * 3) >> 1);
        const rw = 96 + ((noise1(seed ^ 0x1d3f, s, 3) * st.trw[t]) >> 8);
        if (d >= w + rw) continue;
        const i = y * W + x;
        // the edge of each sheet down the stack, narrower the deeper it is
        let pops = 0;
        let edge = w;
        for (let j = 0; j < deep; j++) {
          const wj = j === 0 ? w : w - j * stp - (noise1(seed + 977 * j, s, 2) << 1);
          if (d < wj) pops++;
          else {
            edge = wj;
            break;
          }
        }
        let gone = 0;
        while (gone < pops && st.cnt[i] > 0) {
          pop(st, i);
          gone++;
        }
        if (gone) st.bk[i] = noise2(seed ^ 0x2c1b, x, y, 2) < bkp ? 216 : 0;
        // the sheet left on top here shows a white torn rim if the tear passed close,
        // half as wide on the steps down inside the tear
        if (pops < deep && st.cnt[i] > 0 && d < edge + (pops ? rw >> 1 : rw) && !st.bk[i]) st.rm[i] = 184 + (noise2(seed ^ 0x51e7, x, y, 1) >> 2);
      }
    }
  }
  if (f1 >= lenq + CURL) st.ta[t] = 0;
}

// a scrap of paper standing over three or four lower neighbours has nothing left to
// hold it and comes away; four rows a step, the whole wall every 32 steps
function scraps(st) {
  const cnt = st.cnt;
  const y0 = (st.now * 4) & (H - 1);
  for (let y = y0; y < y0 + 4; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const c = cnt[i];
      if (!c) continue;
      let low = 0;
      if (x > 0 && cnt[i - 1] < c) low++;
      if (x < W - 1 && cnt[i + 1] < c) low++;
      if (y > 0 && cnt[i - W] < c) low++;
      if (y < H - 1 && cnt[i + W] < c) low++;
      if (low >= 3) {
        pop(st, i);
        st.bk[i] = 0;
      }
    }
}

// ---- the street's rhythm ------------------------------------------------------

function crewRows(st, all) {
  // fresh rows down the wall, 32 to 56 LEDs tall; all of it, or two or three rows
  const rows = all ? 6 : 2 + rndi(2);
  let y = all ? 0 : rndi(8) * 8;
  let n = 0;
  while (y < H && n < rows) {
    let h = 32 + 8 * rndi(4);
    if (H - y < 40) h = H - y;
    st.qy0[n] = y;
    st.qh[n] = h;
    y += h;
    n++;
  }
  st.qn = n;
  st.qi = 0;
}

function step(st) {
  st.now++;
  st.cap = 1 + ((st.k2s + 512) >> 10);
  // the paste and the crew
  if (st.pa) stepPaste(st);
  else if (st.qi < st.qn) {
    const k = st.qi++;
    beginPaste(st, 0, st.qy0[k], W, st.qy0[k] + st.qh[k]);
  } else if (--st.pasteT <= 0) {
    choosePaste(st);
    const c = coverage(st);
    st.pasteT = 150 + ((c * c) >> 6) + rndi(120);
  }
  if (--st.crewT <= 0) {
    crewRows(st, false);
    st.crewT = 7000 + rndi(7000);
  }
  // the hands
  let busy = 0;
  for (let t = 0; t < MAXT; t++) if (st.ta[t]) busy++;
  if (--st.bigT <= 0 && busy < MAXT) {
    for (let t = 0; t < MAXT; t++)
      if (!st.ta[t]) {
        bigRip(st, t);
        break;
      }
    st.bigT = 2500 + rndi(3500);
  } else if (--st.tearT <= 0 && busy < MAXT) {
    for (let t = 0; t < MAXT; t++)
      if (!st.ta[t]) {
        chooseTear(st, t);
        break;
      }
    const r = st.k1s;
    const c = coverage(st);
    const kf = r < 0 ? 256 + ((r * 100) >> 12) : 256 + ((r * 200) >> 12);
    const gap = 25 + (((((256 - c) * (256 - c)) >> 7) * kf) >> 8);
    st.tearT = gap + rndi(gap >> 1);
  }
  for (let t = 0; t < MAXT; t++) if (st.ta[t]) stepTear(st, t);
  scraps(st);
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.built = true;
}

// the wall as it is a couple of minutes into a day's posting and tearing
function prefill(st) {
  st.cap = 1 + ((st.k2s + 512) >> 10);
  for (let k = 0; k < 3; k++) {
    crewRows(st, true);
    while (st.qi < st.qn) {
      const q = st.qi++;
      beginPaste(st, 0, st.qy0[q], W, st.qy0[q] + st.qh[q]);
      while (st.pa) stepPaste(st);
    }
    st.now += 400;
  }
  st.qn = 0;
  st.qi = 0;
  st.tearT = 20;
  st.pasteT = 300;
  st.bigT = 1500 + rndi(3000);
  st.crewT = 6000 + rndi(6000);
  for (let i = 0; i < 6000; i++) step(st);
  // open on a hand halfway along a strip
  for (let i = 0; i < 3000; i++) {
    let mid = false;
    for (let t = 0; t < MAXT; t++) if (st.ta[t] && st.tfront[t] * 5 > st.tlen[t] << 9 && st.tfront[t] < st.tlen[t] << 8) mid = true;
    if (mid) break;
    step(st);
  }
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s = t2;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// ---- drawing ----------------------------------------------------------------

// each live sheet's inks, bleached by how long the sun has had them
function inks(st) {
  const k4 = st.k4s;
  const rate = k4 < 0 ? ((k4 + 4096) * 961) >> 12 : 961 + ((k4 * 7000) >> 12);
  for (let id = 1; id < 256; id++) {
    if (st.ref[id] <= 0) continue;
    let age = st.now - st.sborn[id];
    if (age > 200000) age = 200000;
    let f = (age * rate) >> 16;
    if (f > 208) f = 208;
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? st.sg[id] : k === 1 ? st.sc2[id] : st.sc3[id];
      const j = id * 3 + k;
      st.fr[j] = PR[p] + (((SUNR - PR[p]) * f) >> 8);
      st.fg[j] = PG[p] + (((SUNG - PG[p]) * f) >> 8);
      st.fb[j] = PB[p] + (((SUNB - PB[p]) * f) >> 8);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  inks(st);
  const { stk, cnt, bk, cb, pk, sh, fr, fg, fb, sborn } = st;
  cb.fill(0);
  for (let t = 0; t < MAXT; t++) if (st.ta[t]) curl(st, t);
  const now = st.now;
  // the brush's wet band, rows above the paste front
  const pa = st.pa;
  const pid = st.pid;
  const pf = st.pfront >> 8;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const c = cnt[i];
      let r;
      let g;
      let b;
      if (c === 0) {
        const tx = TX[i];
        r = 118 + tx;
        g = 113 + tx;
        b = 104 + tx;
      } else {
        const id = stk[i] & 255;
        const k = id * 3 + pk[i];
        r = fr[k];
        g = fg[k];
        b = fb[k];
        const age = now - sborn[id];
        if (age < DRY + 120) {
          // wet: darker, and the sheet under it shows through
          const del = (noise2(0x77d1, x, y, 3) * 120) >> 8;
          let wv = 256 - (((age - del) * 102) >> 6);
          if (wv > 256) wv = 256;
          if (wv > 0) {
            let ur;
            let ug;
            let ub;
            if (c > 1) {
              const u = (stk[i] >>> 8) & 255;
              const ku = u * 3 + part(st, u, x, y);
              ur = fr[ku];
              ug = fg[ku];
              ub = fb[ku];
            } else {
              ur = 118 + TX[i];
              ug = 113 + TX[i];
              ub = 104 + TX[i];
            }
            const dk = 256 - ((wv * 56) >> 8);
            const m = (wv * 60) >> 8;
            r = (r * dk) >> 8;
            g = (g * dk) >> 8;
            b = (b * dk) >> 8;
            r += ((ur - r) * m) >> 8;
            g += ((ug - g) * m) >> 8;
            b += ((ub - b) * m) >> 8;
          }
        }
        // a shadow where a neighbour's sheet stands over this one
        const shade = sh[i];
        const e = st.rm[i];
        if (e) {
          r += ((BKR - r) * e) >> 8;
          g += ((BKG - g) * e) >> 8;
          b += ((BKB - b) * e) >> 8;
        } else if (shade) {
          r = (r * (256 - shade)) >> 8;
          g = (g * (256 - shade)) >> 8;
          b = (b * (256 - shade)) >> 8;
        }
        if (pa && id === pid && y < pf && y >= pf - 3) {
          r += ((255 - r) * 70) >> 8;
          g += ((255 - g) * 70) >> 8;
          b += ((255 - b) * 70) >> 8;
        }
      }
      const a = bk[i];
      if (a) {
        r += ((BKR - r) * a) >> 8;
        g += ((BKG - g) * a) >> 8;
        b += ((BKB - b) * a) >> 8;
      }
      const q = cb[i];
      if (q === 1) {
        r = (r * 150) >> 8;
        g = (g * 150) >> 8;
        b = (b * 150) >> 8;
      } else if (q) {
        r = (BKR * q) >> 8;
        g = (BKG * q) >> 8;
        b = (BKB * q) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}

// the curl of paper rolling back at a tear's front, and its shadow on the paper ahead
function curl(st, t) {
  const front = st.tfront[t];
  const lenq = st.tlen[t] << 8;
  const ox = st.tox[t];
  const oy = st.toy[t];
  const ux = st.tux[t];
  const uy = st.tuy[t];
  const s0 = front - CURL < 0 ? 0 : front - CURL;
  const s1 = front + 512 > lenq ? lenq : front + 512;
  if (s1 <= s0) return;
  const dm = ((st.tw[t] * (160 + st.trag[t])) >> 8) + 512;
  let xa = 9999;
  let xb = -9999;
  let ya = 9999;
  let yb = -9999;
  for (let c = 0; c < 4; c++) {
    const s = c & 1 ? s1 : s0;
    const d = c & 2 ? dm : -dm;
    const px = (ox + ((s * ux - d * uy) >> 14)) >> 8;
    const py = (oy + ((s * uy + d * ux) >> 14)) >> 8;
    if (px < xa) xa = px;
    if (px > xb) xb = px;
    if (py < ya) ya = py;
    if (py > yb) yb = py;
  }
  xa = xa < 0 ? 0 : xa;
  ya = ya < 0 ? 0 : ya;
  xb = xb > W - 1 ? W - 1 : xb;
  yb = yb > H - 1 ? H - 1 : yb;
  const seed = st.tseed[t];
  for (let y = ya; y <= yb; y++) {
    const dy = (y << 8) + 128 - oy;
    for (let x = xa; x <= xb; x++) {
      const dx = (x << 8) + 128 - ox;
      const s = (dx * ux + dy * uy) >> 14;
      if (s < s0 || s >= s1) continue;
      let d = (dy * ux - dx * uy) >> 14;
      if (d < 0) d = -d;
      const w = widthAt(st, t, s) + (((noise2(seed, x, y, 2) - 128) * 3) >> 1);
      if (d >= w) continue;
      const i = y * W + x;
      if (s >= front) {
        if (!st.cb[i]) st.cb[i] = 1;
        continue;
      }
      const q = (front - s) >> 6;
      let sh = CURLS[q > 15 ? 15 : q];
      if (d > w - 256) sh = (sh * 200) >> 8;
      st.cb[i] = sh;
    }
  }
}
