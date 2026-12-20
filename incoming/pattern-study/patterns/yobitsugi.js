// ===== Patternflow pattern =====
// Title:   Yobitsugi
// Family:  pottery
// Idea:    A plate pieced together from the shards of other pots keeps cracking, every crack running only until it meets an older seam, and a little later a brush lays gold along it from end to end, while now and then a cluster of the smallest pieces is lifted out and one shard of another glaze is set in their place, so the cracking and the patching hold the mosaic at one grain and its colours never settle.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 631, after yobitsugi, the Japanese mending of broken ware with shards of other pots joined by urushi lacquer and gold
// Round:   631
// ===============================
// @matrix 64x128
// @knobs Craze=-1..1, Pots=0..4, Gilt=-1..1, Slant=-1..1
//
// Knob 1: Craze. How often the ware cracks and how the cracks run. At -1 a long straight crack
// comes every eight seconds or so and the plate stays a few big shards; in the middle a crack every
// three or four seconds, now and then forking; at 1 more than one a second, and they wander and
// fork, and the plate crazes into a fine mosaic.
// Knob 2: Pots. How many pots the shards come from: all celadon at 0; celadon and blue-and-white
// porcelain at 1; persimmon glaze too at 2; tenmoku at 3; and brushed buncheong at 4.
// Knob 3: Gilt. How the seams are finished. At -1 in bare black lacquer; in the middle in a gold
// line laid a couple of seconds after the crack; at 1 the brush follows the crack at once and lays
// the gold broad, over the shards' broken edges.
// Knob 4: Slant. Where the lamp stands. At -1 overhead, so the shards light evenly and the glints
// are soft and wide; at 1 low to one side, so every shard, set a little askew, takes its own light,
// and the glints are small and bright and jump from shard to shard.
//
// Every LED is glaze, an open crack, a finished seam or, for a moment, the cloth under a lifted
// piece. A glaze LED knows which piece it belongs to, and the piece knows its glaze, which way the
// decoration of its pot ran and how far it is tipped. A crack starts at a point inside one piece
// with two heads running apart, three LEDs a tick, each wandering a little and now and then
// forking, and a head stops on the first LED of an older seam, the cloth or the edge, so the
// crack always cuts its piece in two and the new half is tipped a little differently. A while
// later a brush runs along the crack, head by head, and turns its LEDs to finished seam; the
// gold dulls slowly afterwards. Every five seconds or so the most crowded of four spots is lifted
// out under an angular polygon a shard's size, the cloth shows for half a second, and a new shard is set
// in with a lacquered join round it that the brush then gilds. The shards are lit by a lamp that
// wanders; each piece's tip shifts its highlight, so the glints break at the seams.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NP = 256; // piece ids; 0 is none
const NJ = 6; // jobs at once: cracks, and one patch
const NH = 4; // heads a crack can have
const LMAX = 160; // the longest a head runs, LEDs
const PRE = 1800; // ticks run fast before the panel opens
const PRE2 = 240; // and then at the normal pace

// the knobs' anchors at -1, 0 and 1
const CIA = [480, 210, 50]; // ticks between cracks, on average
const FKA = [0, 8, 30]; // the chance a head forks at a step, of 1000
const WDA = [10, 36, 90]; // how far a head's heading wanders a step, of 4096
const GWA = [150, 120, 12]; // ticks from a crack's end to the brush
const GVA = [80, 100, 190]; // how far the brush goes a tick, Q8 LEDs
const SGA = [0, 70, 360]; // how much a piece's tip changes its light, of 256
const GMA = [24, 80, 260]; // how tight the glint is
const GSA = [80, 130, 210]; // how bright the glint is
const KTA = [2, 7, 16]; // how far a piece's tip moves its glint

// the glazes, in the order the Pots knob brings them in: the body and its decoration
const GZ = [
  92, 150, 126, 58, 112, 98, // celadon, and its incised lines
  200, 202, 194, 30, 58, 168, // blue-and-white porcelain
  132, 46, 20, 82, 26, 12, // persimmon, and where it pooled
  70, 44, 26, 160, 104, 52, // tenmoku, and its hare's fur
  122, 100, 80, 222, 212, 190, // buncheong clay, and its white slip
];
const GOLD = [222, 172, 52];
const GOLDHI = [255, 226, 130];
const URU = [16, 12, 12]; // black lacquer
const OPEN = [28, 9, 7]; // an open crack
const CLOTH = [7, 9, 24];

const tdiv = (a, b) => Math.trunc(a / b);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// the decoration of each glaze, half an LED a step: how much of the second colour shows
const DT = new Uint8Array(5 * 256);
const BWR = new Uint8Array(256); // where the blue-and-white bands hold their scrolls, 1 and 2
const GLT = new Uint8Array(256); // the glint's falloff
for (let i = 0; i < 256; i++) {
  const t = i >> 1; // LEDs across the period of 128
  const w = (a, b) => (t >= a && t < b ? 1 : 0);
  // celadon: pairs of incised lines
  DT[i] = (w(8, 10) + w(13, 15) + w(70, 72)) * 150;
  // blue-and-white: two bands that hold a scroll, two lines each side of each, and a line between
  DT[256 + i] = (w(6, 8) + w(10, 11) + w(30, 31) + w(33, 35) + w(52, 54) + w(70, 72) + w(74, 75) + w(94, 95) + w(97, 99) + w(116, 118)) * 255;
  BWR[i] = w(12, 29) + 2 * w(76, 93);
  // persimmon: a slow swell where the glaze pooled
  const s = SIN[(i * 16) & 4095];
  DT[512 + i] = s > 0 ? (s * 150) >> 14 : 0;
  // tenmoku: fine streaks, about five LEDs apart
  const f = SIN[(i * 400) & 4095];
  DT[768 + i] = f > 4000 ? tdiv((f - 4000) * 230, 12384) : 0;
  // buncheong: broad brushed bands with soft edges
  const b = SIN[(i * 48) & 4095] + (SIN[(i * 112 + 700) & 4095] >> 1);
  DT[1024 + i] = b > 7000 ? 255 : b > 3000 ? ((b - 3000) * 255) >> 12 : 0;
  // the glint
  const g = 255 - i;
  GLT[i] = (g * g) >> 8;
}

function newState() {
  return {
    KD: new Uint8Array(N), // 0 glaze, 1 open crack, 2 finished seam, 3 cloth
    PID: new Uint8Array(N), // the piece a glaze LED belongs to
    AU: new Uint8Array(N), // how bright the gold of a finished seam still is
    CK: new Uint8Array(N), // the crack that is writing an LED, while it runs
    STK: new Int32Array(N), // the flood fill's stack
    // the pieces
    PA: new Int32Array(NP), // which way the pot's decoration runs, 4096 to the turn
    PO: new Int32Array(NP), // and where it sits, Q4 LEDs
    PV: new Int32Array(NP),
    PG: new Int32Array(NP), // which pot, of 256
    TX: new Int32Array(NP), // how far it is tipped, -64..64
    TY: new Int32Array(NP),
    CNT: new Int32Array(NP), // its glaze LEDs
    // the jobs
    JT: new Int32Array(NJ), // 0 free, 1 crack, 2 patch
    JP: new Int32Array(NJ), // its phase
    JW: new Int32Array(NJ), // ticks left in it
    JN: new Int32Array(NJ), // a crack's heads
    JA: new Int32Array(NJ), // which of them still run, a bit each
    JC: new Int32Array(NJ), // the piece it cuts
    JG: new Int32Array(NJ), // how far the brush has gone, Q8
    JL: new Int32Array(NJ), // how far it has to go, LEDs
    JV: new Int32Array(NJ * 16), // a patch's corners, x and y, Q4
    HX: new Int32Array(NJ * NH), // a head's place, Q8
    HY: new Int32Array(NJ * NH),
    HH: new Int32Array(NJ * NH), // and heading, 4096 to the turn
    HL: new Int32Array(NJ * NH), // how many LEDs it has run
    PI: new Int16Array(NJ * NH * LMAX), // each step's two-by-two block, by its top left LED
    // per frame
    GI: new Int32Array(NP),
    OX: new Int32Array(NP),
    OY: new Int32Array(NP),
    CA: new Int16Array(NP), // which way its decoration runs
    SA: new Int16Array(NP),
    PC: new Int16Array(NP * 6), // its glaze in this light, and how far the decoration moves it
    F: new Uint8Array(N * 3),
    init: 0,
    acc: 0,
    rs: 1,
    tk: 0,
    fast: 0,
    ct: 40,
    pt: 200,
    st: 1500,
    wc: 0,
    pa: 0, // the patch job, or -1
    p1: 0, // the lamp's wander, Q8 of 4096 to the turn
    p2: 0,
    p3: 0,
    cur: 1,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// a free piece id, or 0
function freeId(s) {
  for (let i = 0; i < NP - 1; i++) {
    const c = 1 + ((s.cur + i) % (NP - 1));
    if (s.CNT[c] === 0) {
      s.cur = c;
      return c;
    }
  }
  return 0;
}

// a new pot's shard
function newPiece(s, c) {
  s.PA[c] = rndi(s, 4096);
  s.PO[c] = rndi(s, 2048);
  s.PV[c] = rndi(s, 2048);
  s.PG[c] = rndi(s, 256);
  s.TX[c] = rndi(s, 97) - 48;
  s.TY[c] = rndi(s, 97) - 48;
}

function freeJob(s) {
  for (let j = 0; j < NJ; j++) if (s.JT[j] === 0) return j;
  return -1;
}

// a crack with nh heads from a point inside a piece
function startCrack(s, nh) {
  const j = freeJob(s);
  if (j < 0) return 0;
  let p = -1;
  for (let t = 0; t < 8 && p < 0; t++) {
    const x = rndi(s, W);
    const y = rndi(s, H);
    if (s.KD[y * W + x] === 0) p = y * W + x;
  }
  if (p < 0) return 0;
  const h0 = rndi(s, 4096);
  for (let h = 0; h < nh; h++) {
    let jt = 0;
    if (nh > 2) jt = rndi(s, 401) - 200;
    const e = j * NH + h;
    s.HX[e] = ((p & 63) << 8) + 128;
    s.HY[e] = ((p >> 6) << 8) + 128;
    s.HH[e] = (h0 + tdiv(h * 4096, nh) + jt) & 4095;
    s.HL[e] = 0;
  }
  s.JT[j] = 1;
  s.JP[j] = 0;
  s.JN[j] = nh;
  s.JA[j] = (1 << nh) - 1;
  s.JC[j] = s.PID[p];
  s.JG[j] = p; // where it started, while the heads run
  s.CNT[s.PID[p]]--;
  s.KD[p] = 1;
  s.AU[p] = 0;
  s.CK[p] = j + 1;
  return 1;
}

// one LED's step of head e of crack j; 1 when the head stops
function headStep(s, j, e) {
  const me = j + 1;
  let h = s.HH[e];
  const wd = at3(WDA, s.k1);
  h = (h + rndi(s, 2 * wd + 1) - wd) & 4095;
  s.HH[e] = h;
  const nx = s.HX[e] + (COS(h) >> 6), ny = s.HY[e] + (SIN[h] >> 6);
  if (nx < 0 || nx >= W << 8 || ny < 0 || ny >= H << 8) return 1;
  const ox = s.HX[e] >> 8, oy = s.HY[e] >> 8, cx = nx >> 8, cy = ny >> 8;
  s.HX[e] = nx;
  s.HY[e] = ny;
  if (cx === ox && cy === oy) return 0; // still in the same LED
  const q = cy * W + cx;
  let hit = s.KD[q] !== 0 && s.CK[q] !== me ? 1 : 0;
  if (cx !== ox && cy !== oy) {
    // a diagonal step: an older seam may pass between the two corners, and the crack turns
    // through one of them so that it stays a line of LEDs that touch side to side
    const a = oy * W + cx, b = cy * W + ox;
    if (s.KD[a] !== 0 && s.CK[a] !== me) hit = 1;
    if (s.KD[b] !== 0 && s.CK[b] !== me) hit = 1;
    if (s.KD[a] === 0) {
      s.CNT[s.PID[a]]--;
      s.KD[a] = 1;
      s.AU[a] = 0;
      s.CK[a] = me;
    }
    s.PI[e * LMAX + s.HL[e]] = a;
    s.HL[e]++;
  }
  if (s.KD[q] === 0) {
    s.CNT[s.PID[q]]--;
    s.KD[q] = 1;
    s.AU[q] = 0;
    s.CK[q] = me;
  }
  s.PI[e * LMAX + s.HL[e]] = q;
  s.HL[e]++;
  if (hit || s.HL[e] >= LMAX - 1) return 1;
  // now and then a fork, sharing the crack's mark
  const fk = at3(FKA, s.k1);
  const roll = rndi(s, 1000);
  if (roll < fk && s.HL[e] > 5 && s.JN[j] < NH) {
    const f = j * NH + s.JN[j];
    const turn = 500 + rndi(s, 500);
    const side = rndi(s, 2);
    s.HX[f] = nx;
    s.HY[f] = ny;
    s.HH[f] = (h + (side ? turn : -turn)) & 4095;
    s.HL[f] = 0;
    s.JA[j] |= 1 << s.JN[j];
    s.JN[j]++;
  }
  return 0;
}

// the crack has stopped: its LEDs lose the mark, and the half on one side of it becomes a piece of its own
function crackDone(s, j) {
  const me = j + 1;
  for (let h = 0; h < s.JN[j]; h++) {
    const e = j * NH + h;
    for (let k = 0; k < s.HL[e]; k++) {
      const q = s.PI[e * LMAX + k];
      if (s.CK[q] === me) s.CK[q] = 0;
    }
  }
  if (s.CK[s.JG[j]] === me) s.CK[s.JG[j]] = 0;
  const c = s.JC[j];
  if (s.CNT[c] <= 0) return;
  // a seed beside the first head's path, two LEDs off to its left
  const e = j * NH;
  let seed = -1;
  for (let k = 1; k < s.HL[e] && seed < 0; k++) {
    const q = s.PI[e * LMAX + k];
    const h = s.HH[e];
    const x = (q & 63) + ((SIN[h] * -2) >> 14), y = (q >> 6) + ((COS(h) * 2) >> 14);
    if (x >= 0 && x < W && y >= 0 && y < H) {
      const r = y * W + x;
      if (s.KD[r] === 0 && s.PID[r] === c) seed = r;
    }
  }
  if (seed < 0) return;
  const nid = freeId(s);
  if (nid === 0) return;
  s.PA[nid] = s.PA[c];
  s.PO[nid] = s.PO[c];
  s.PV[nid] = s.PV[c];
  s.PG[nid] = s.PG[c];
  const tx = s.TX[c] + rndi(s, 41) - 20;
  const ty = s.TY[c] + rndi(s, 41) - 20;
  s.TX[nid] = tx < -64 ? -64 : tx > 64 ? 64 : tx;
  s.TY[nid] = ty < -64 ? -64 : ty > 64 ? 64 : ty;
  let sp = 0, n = 0;
  s.PID[seed] = nid;
  s.STK[sp++] = seed;
  while (sp > 0) {
    const r = s.STK[--sp];
    n++;
    const x = r & 63, y = r >> 6;
    if (x > 0 && s.KD[r - 1] === 0 && s.PID[r - 1] === c) {
      s.PID[r - 1] = nid;
      s.STK[sp++] = r - 1;
    }
    if (x < W - 1 && s.KD[r + 1] === 0 && s.PID[r + 1] === c) {
      s.PID[r + 1] = nid;
      s.STK[sp++] = r + 1;
    }
    if (y > 0 && s.KD[r - W] === 0 && s.PID[r - W] === c) {
      s.PID[r - W] = nid;
      s.STK[sp++] = r - W;
    }
    if (y < H - 1 && s.KD[r + W] === 0 && s.PID[r + W] === c) {
      s.PID[r + W] = nid;
      s.STK[sp++] = r + W;
    }
  }
  s.CNT[c] -= n;
  s.CNT[nid] = n;
}

// the brush at one spot: open cracks within reach become finished seam
function gildAt(s, x, y, rad) {
  const x0 = x - rad < 0 ? 0 : x - rad, x1 = x + rad > W - 1 ? W - 1 : x + rad;
  const y0 = y - rad < 0 ? 0 : y - rad, y1 = y + rad > H - 1 ? H - 1 : y + rad;
  for (let yy = y0; yy <= y1; yy++)
    for (let xx = x0; xx <= x1; xx++) {
      const r = yy * W + xx;
      if (s.KD[r] === 1) {
        s.KD[r] = 2;
        s.AU[r] = 255;
      }
    }
}

// where the brush is, LED i along crack j: the second head backwards to the start, then the first
// head, then any forks
function crackPoint(s, j, i) {
  const n = s.JN[j];
  const order = [1, 0, 2, 3];
  for (let o = 0; o < 4; o++) {
    const h = n === 1 ? (o === 0 ? 0 : 9) : order[o];
    if (h >= n) continue;
    const e = j * NH + h, l = s.HL[e];
    if (i < l) return s.PI[e * LMAX + (o === 0 && n > 1 ? l - 1 - i : i)];
    i -= l;
  }
  return -1;
}

// where the brush is, LED i round patch j's corners: x and y, Q0, packed
function patchPoint(s, j, i) {
  const nv = s.JN[j];
  for (let v = 0; v < nv; v++) {
    const ax = s.JV[j * 16 + v * 2], ay = s.JV[j * 16 + v * 2 + 1];
    const w = (v + 1) % nv;
    const bx = s.JV[j * 16 + w * 2], by = s.JV[j * 16 + w * 2 + 1];
    const dx = bx - ax, dy = by - ay;
    const l = isqrt(dx * dx + dy * dy) >> 4;
    if (i <= l || v === nv - 1) {
      const t = l > 0 ? tdiv(i * 256, l) : 0;
      const t2 = t > 256 ? 256 : t;
      const x = (ax + ((dx * t2) >> 8)) >> 4, y = (ay + ((dy * t2) >> 8)) >> 4;
      return y * W + x;
    }
    i -= l + 1;
  }
  return -1;
}

function patchLength(s, j) {
  const nv = s.JN[j];
  let t = 0;
  for (let v = 0; v < nv; v++) {
    const w = (v + 1) % nv;
    const dx = s.JV[j * 16 + w * 2] - s.JV[j * 16 + v * 2], dy = s.JV[j * 16 + w * 2 + 1] - s.JV[j * 16 + v * 2 + 1];
    t += (isqrt(dx * dx + dy * dy) >> 4) + 1;
  }
  return t;
}

// is LED x, y (its middle) inside patch j's polygon: an even-odd count of crossings, Q4
function inside(s, j, x, y) {
  const px = (x << 4) + 8, py = (y << 4) + 8;
  const nv = s.JN[j];
  let c = 0;
  for (let v = 0, w = nv - 1; v < nv; w = v++) {
    const vx = s.JV[j * 16 + v * 2], vy = s.JV[j * 16 + v * 2 + 1];
    const wx = s.JV[j * 16 + w * 2], wy = s.JV[j * 16 + w * 2 + 1];
    if (vy > py !== wy > py) {
      const xc = vx + tdiv((wx - vx) * (py - vy), wy - vy);
      if (px < xc) c ^= 1;
    }
  }
  return c;
}

// lift out the most crowded of four spots under a polygon
function startPatch(s) {
  const j = freeJob(s);
  if (j < 0) return 0;
  let bx = 32, by = 64, best = -1;
  for (let t = 0; t < 4; t++) {
    const x = 6 + rndi(s, 52);
    const y = 6 + rndi(s, 116);
    let n = 0;
    for (let yy = y - 7; yy <= y + 7; yy++) {
      if (yy < 0 || yy >= H) continue;
      for (let xx = x - 7; xx <= x + 7; xx++) if (xx >= 0 && xx < W && s.KD[yy * W + xx] !== 0) n++;
    }
    if (n > best) {
      best = n;
      bx = x;
      by = y;
    }
  }
  const nv = 4 + rndi(s, 4);
  const a0 = rndi(s, 4096);
  const rad = 16 + rndi(s, 12);
  for (let v = 0; v < nv; v++) {
    const a = (a0 + tdiv(v * 4096, nv) + rndi(s, 401) - 200) & 4095;
    const r = (rad * (128 + rndi(s, 129))) >> 4; // Q4, from half the radius to all of it
    s.JV[j * 16 + v * 2] = (bx << 4) + ((COS(a) * r) >> 14);
    s.JV[j * 16 + v * 2 + 1] = (by << 4) + ((SIN[a] * r) >> 14);
  }
  s.JT[j] = 2;
  s.JP[j] = 0;
  s.JN[j] = nv;
  s.JC[j] = (bx << 8) | by;
  s.JW[j] = s.fast ? 2 : 30;
  // the pieces come away and show the cloth
  const r2 = rad + 2;
  for (let y = by - r2; y <= by + r2; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = bx - r2; x <= bx + r2; x++) {
      if (x < 0 || x >= W || !inside(s, j, x, y)) continue;
      const r = y * W + x;
      if (s.KD[r] === 0) s.CNT[s.PID[r]]--;
      s.KD[r] = 3;
      s.CK[r] = 0;
    }
  }
  return 1;
}

// set the new shard in, with a lacquered join round it
function setPatch(s, j) {
  const bx = s.JC[j] >> 8, by = s.JC[j] & 255;
  const nid = freeId(s);
  const r2 = 24;
  const x0 = bx - r2 < 0 ? 0 : bx - r2, x1 = bx + r2 > W - 1 ? W - 1 : bx + r2;
  const y0 = by - r2 < 0 ? 0 : by - r2, y1 = by + r2 > H - 1 ? H - 1 : by + r2;
  if (nid) newPiece(s, nid);
  let n = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const r = y * W + x;
      if (s.KD[r] !== 3) continue;
      // a join where the cloth touches the edge of the hole, even at a corner
      let edge = 0;
      for (let dy = -1; dy <= 1 && !edge; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < W && s.KD[yy * W + xx] < 3) {
            edge = 1;
            break;
          }
        }
      }
      if (edge || nid === 0) {
        s.KD[r] = 4; // a join for now, so the rest of the hole still reads as hole
      } else {
        s.KD[r] = 5;
        s.PID[r] = nid;
        n++;
      }
    }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const r = y * W + x;
      if (s.KD[r] === 4) {
        s.KD[r] = 1;
        s.AU[r] = 0;
      } else if (s.KD[r] === 5) s.KD[r] = 0;
    }
  if (nid) s.CNT[nid] = n;
}

function runJob(s, j) {
  const t = s.JT[j];
  if (t === 1) {
    if (s.JP[j] === 0) {
      // the heads run three LEDs a tick
      for (let step = 0; step < 3; step++)
        for (let h = 0; h < s.JN[j]; h++) {
          if (!(s.JA[j] & (1 << h))) continue;
          if (headStep(s, j, j * NH + h)) s.JA[j] &= ~(1 << h);
        }
      if (s.JA[j] === 0) {
        crackDone(s, j);
        s.JP[j] = 1;
        s.JW[j] = s.fast ? 4 : at3(GWA, s.k3);
      }
    } else if (s.JP[j] === 1) {
      if (--s.JW[j] <= 0) {
        let l = 0;
        for (let h = 0; h < s.JN[j]; h++) l += s.HL[j * NH + h];
        s.JL[j] = l;
        s.JG[j] = 0;
        s.JP[j] = 2;
      }
    } else {
      const a = s.JG[j] >> 8;
      s.JG[j] += s.fast ? 1024 : at3(GVA, s.k3);
      let b = s.JG[j] >> 8;
      if (b > s.JL[j]) b = s.JL[j];
      for (let i = a; i < b; i++) {
        const q = crackPoint(s, j, i);
        if (q >= 0) gildAt(s, q & 63, q >> 6, 1);
      }
      if (b >= s.JL[j]) s.JT[j] = 0;
    }
  } else if (t === 2) {
    if (s.JP[j] === 0) {
      if (--s.JW[j] <= 0) {
        setPatch(s, j);
        s.JP[j] = 1;
        s.JW[j] = s.fast ? 4 : at3(GWA, s.k3);
      }
    } else if (s.JP[j] === 1) {
      if (--s.JW[j] <= 0) {
        s.JL[j] = patchLength(s, j);
        s.JG[j] = 0;
        s.JP[j] = 2;
      }
    } else {
      const a = s.JG[j] >> 8;
      s.JG[j] += s.fast ? 1024 : at3(GVA, s.k3);
      let b = s.JG[j] >> 8;
      if (b > s.JL[j]) b = s.JL[j];
      for (let i = a; i < b; i++) {
        const q = patchPoint(s, j, i);
        if (q >= 0) gildAt(s, q & 63, q >> 6, 2);
      }
      if (b >= s.JL[j]) {
        s.JT[j] = 0;
        s.pa = -1;
      }
    }
  }
}

function tick(s) {
  const f = s.fast ? 4 : 1;
  s.ct -= f;
  if (s.ct <= 0) {
    if (startCrack(s, 2)) {
      const m = at3(CIA, s.k1);
      s.ct = (m >> 1) + rndi(s, m + 1);
    } else s.ct = 6;
  }
  s.pt -= f * 2 - 1;
  if (s.pt <= 0) {
    if (s.pa < 0) {
      const j = freeJob(s);
      if (j >= 0 && startPatch(s)) s.pa = j;
    }
    s.pt = 180 + rndi(s, 240);
  }
  s.st -= f;
  if (s.st <= 0) {
    // a knock: a star of cracks from one point
    startCrack(s, 3 + rndi(s, 2));
    s.st = 2400 + rndi(s, 2400);
  }
  for (let j = 0; j < NJ; j++) if (s.JT[j]) runJob(s, j);
  // the gold dulls: a slice of the panel a tick, a step every half minute or so
  const w0 = (s.wc & 63) * 128;
  if ((s.wc >> 6) % 28 === 0)
    for (let r = w0; r < w0 + 128; r++) if (s.KD[r] === 2 && s.AU[r] > 120) s.AU[r]--;
  s.wc++;
  s.p1 = (s.p1 + 437) & 1048575;
  s.p2 = (s.p2 + 301) & 1048575;
  s.p3 = (s.p3 + 211) & 1048575;
  s.tk++;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    // one plain shard to start from
    newPiece(s, 1);
    s.PID.fill(1);
    s.CNT[1] = N;
    s.pa = -1;
    s.p1 = rndi(s, 4096) << 8;
    s.p2 = rndi(s, 4096) << 8;
    s.p3 = rndi(s, 4096) << 8;
    s.fast = 1;
    s.pt = 0;
    for (let t = 0; t < PRE; t++) tick(s);
    s.fast = 0;
    for (let t = 0; t < PRE2; t++) tick(s);
    s.ct = 20;
    s.init = 1;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const F = s.F;
  const np = 1 + ((s.k2 + 128) >> 8);
  const sg = at3(SGA, s.k4), gm = at3(GMA, s.k4), gs = at3(GSA, s.k4), kt = at3(KTA, s.k4);
  // the lamp wanders; its highlight on the plate, and which way its light comes from
  const hx = 32 + ((SIN[s.p1 >> 8] * 22) >> 14), hy = 64 + ((SIN[s.p2 >> 8] * 50) >> 14);
  const la = s.p3 >> 8, lx = COS(la) >> 7, ly = SIN[la] >> 7; // Q7
  for (let c = 1; c < NP; c++) {
    if (s.CNT[c] <= 0) continue;
    const gi = (s.PG[c] * np) >> 8, z = gi * 6, sh = 256 + ((((s.TX[c] * lx + s.TY[c] * ly) >> 6) * sg) >> 8);
    s.GI[c] = gi;
    s.OX[c] = (s.TX[c] * kt) >> 4;
    s.OY[c] = (s.TY[c] * kt) >> 4;
    s.CA[c] = COS(s.PA[c]);
    s.SA[c] = SIN[s.PA[c]];
    for (let i = 0; i < 3; i++) {
      const a = (GZ[z + i] * sh) >> 8, d = (GZ[z + 3 + i] * sh) >> 8;
      s.PC[c * 6 + i] = a;
      s.PC[c * 6 + 3 + i] = d - a;
    }
  }
  // the gold's finish: lacquer to gold over the low half of Gilt, broad over the high half
  const gf = s.k3 < 0 ? s.k3 + 256 : 256;
  const thick = s.k3 > 0 ? s.k3 : 0;
  // a lamp lower than a quarter of the way down: the seams stand a little proud, catch the light on
  // one flank and throw a shadow on the glaze beside the other
  const ss = s.k4 > 64 ? ((s.k4 - 64) * 213) >> 8 : 0;
  const sx = lx > 48 ? 1 : lx < -48 ? -1 : 0, sy = ly > 48 ? 1 : ly < -48 ? -1 : 0;
  const shade = ss > 0 && (sx !== 0 || sy !== 0);
  for (let y = 0; y < H; y++) {
    const dy0 = y - hy;
    // where the row stands in the last piece's decoration, Q10, and that piece
    let lc = 0, lx = -2, uq = 0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      const k = s.KD[p];
      let r, g, b;
      if (k === 0) {
        const c = s.PID[p], gi = s.GI[c];
        // one LED on in the same piece moves its decoration by the cosine; elsewhere work it out
        if (c === lc && x === lx + 1) uq += s.CA[c];
        else uq = x * s.CA[c] + y * s.SA[c] + (s.PO[c] << 10);
        lc = c;
        lx = x;
        const u = uq >> 10;
        const ui = (u >> 3) & 255;
        let m = DT[gi * 256 + ui];
        if (gi === 1 && BWR[ui]) {
          // the scroll in the porcelain's band
          const v = ((y * s.CA[c] - x * s.SA[c]) >> 10) + s.PV[c];
          const wv = (SIN[(v * 21) & 4095] * 64) >> 14;
          const d = (u & 2047) - (BWR[ui] === 1 ? 328 : 1352) - wv; // Q4 off the middle of the band, 20.5 or 84.5 LEDs down
          const ad = d < 0 ? -d : d;
          if (ad < 26) m = 255;
        }
        const pc = c * 6;
        r = s.PC[pc];
        g = s.PC[pc + 1];
        b = s.PC[pc + 2];
        if (m) {
          r += (s.PC[pc + 3] * m) >> 8;
          g += (s.PC[pc + 4] * m) >> 8;
          b += (s.PC[pc + 5] * m) >> 8;
        }
        if (shade) {
          const xn = x + sx, yn = y + sy;
          if (xn >= 0 && xn < W && yn >= 0 && yn < H && (s.KD[yn * W + xn] === 1 || s.KD[yn * W + xn] === 2)) {
            r = (r * (256 - ss)) >> 8;
            g = (g * (256 - ss)) >> 8;
            b = (b * (256 - ss)) >> 8;
          }
        }
        // the glint, moved by the piece's tip
        const dx = x - hx + s.OX[c], dy = dy0 + s.OY[c];
        const gi2 = ((dx * dx + dy * dy) * gm) >> 8;
        if (gi2 < 256) {
          const e = (GLT[gi2] * gs) >> 8;
          r += (e * 250) >> 8;
          g += (e * 246) >> 8;
          b += (e * 232) >> 8;
        }
        // broad gold spills over the broken edge
        if (thick > 0) {
          let near = 0;
          if (x > 0 && s.KD[p - 1] === 2) near = 1;
          else if (x < W - 1 && s.KD[p + 1] === 2) near = 1;
          else if (y > 0 && s.KD[p - W] === 2) near = 1;
          else if (y < H - 1 && s.KD[p + W] === 2) near = 1;
          if (near) {
            const a = (thick * gf) >> 8;
            r += (((GOLD[0] - r) * a) >> 8);
            g += (((GOLD[1] - g) * a) >> 8);
            b += (((GOLD[2] - b) * a) >> 8);
          }
        }
      } else if (k === 2) {
        const au = s.AU[p];
        const dx = x - hx;
        const gi2 = ((dx * dx + dy0 * dy0) * gm) >> 10;
        const e = gi2 < 256 ? GLT[gi2] : 0;
        const gr = (GOLD[0] * au) >> 8, gg = (GOLD[1] * au) >> 8, gb = (GOLD[2] * au) >> 8;
        const hr = gr + (((GOLDHI[0] - gr) * e) >> 8), hg = gg + (((GOLDHI[1] - gg) * e) >> 8), hb = gb + (((GOLDHI[2] - gb) * e) >> 8);
        if (gf === 256) {
          r = hr;
          g = hg;
          b = hb;
        } else {
          const ur = URU[0] + ((e * 60) >> 8), ug = URU[1] + ((e * 58) >> 8), ub = URU[2] + ((e * 62) >> 8);
          r = ur + (((hr - ur) * gf) >> 8);
          g = ug + (((hg - ug) * gf) >> 8);
          b = ub + (((hb - ub) * gf) >> 8);
        }
        if (shade) {
          // the seam stands proud: its flank toward the lamp catches the light, the far one is in shade
          const xa = x + sx, ya = y + sy, xb = x - sx, yb = y - sy;
          if (xa >= 0 && xa < W && ya >= 0 && ya < H && s.KD[ya * W + xa] === 0) {
            r += ((GOLDHI[0] - r) * ss) >> 8;
            g += ((GOLDHI[1] - g) * ss) >> 8;
            b += ((GOLDHI[2] - b) * ss) >> 8;
          } else if (xb >= 0 && xb < W && yb >= 0 && yb < H && s.KD[yb * W + xb] === 0) {
            r = (r * (256 - ss)) >> 8;
            g = (g * (256 - ss)) >> 8;
            b = (b * (256 - ss)) >> 8;
          }
        }
      } else if (k === 1) {
        r = OPEN[0];
        g = OPEN[1];
        b = OPEN[2];
      } else {
        r = CLOTH[0];
        g = CLOTH[1];
        b = CLOTH[2];
      }
      F[o] = r > 255 ? 255 : r < 0 ? 0 : r;
      F[o + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
      F[o + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
    }
  }
  // the brush's tip, a warm spark where it lays the gold
  for (let j = 0; j < NJ; j++) {
    if (!s.JT[j] || s.JP[j] !== 2) continue;
    const i = s.JG[j] >> 8;
    if (i >= s.JL[j]) continue;
    const q = s.JT[j] === 1 ? crackPoint(s, j, i) : patchPoint(s, j, i);
    if (q < 0) continue;
    const cx = q & 63, cy = q >> 6;
    for (let y = cy - 3; y <= cy + 3; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - 3; x <= cx + 3; x++) {
        if (x < 0 || x >= W) continue;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 > 10) continue;
        const a = ((10 - d2) * gf * 22) >> 8;
        const o = (y * W + x) * 3;
        const r = F[o] + a, g = F[o + 1] + ((a * 200) >> 8), b = F[o + 2] + ((a * 90) >> 8);
        F[o] = r > 255 ? 255 : r;
        F[o + 1] = g > 255 ? 255 : g;
        F[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
