// ===== Patternflow pattern =====
// Title:   Vacancy Chain
// Family:  vacancychain
// Idea:    Hermit crabs in a rock pool outgrow their shells, and when an empty shell washes in that is too big for most of them they gather beside it in a line from biggest to smallest, each holding the shell ahead, until the biggest moves in and the whole line trades up in a rush, every crab into the shell the one ahead just left, so one new shell rehouses up to nine crabs and the smallest shell is left lying.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: vacancy chains in hermit crabs (Chase 1988; Lewis and Rotjan 2009, synchronous chains in Coenobita clypeatus), where the crabs queue by size beside a shell too big for the first to find it; original code, pattern round 500
// Round:   500
// ===============================
// @matrix 64x128
// @knobs Queue=-1..1, Crabs=0..4, Swell=-1..1, Tide=-1..1
//
// Knob 1: Queue. How the crabs keep together and share a new shell: at -1 each keeps to its own patch of the pool and one crab at a time walks over, moves in and leaves its old shell for the next to find, at the opening they keep loosely together and a handful wait in a short line, at 1 they live as one crowd and every crab that could trade up queues in one long line sorted by size, so the whole line moves in a rush.
// Knob 2: Crabs. How many crabs live in the pool: at 0 three, at the opening ten, at 4 fifteen.
// Knob 3: Swell. How much sea reaches the pool: at -1 glassy still water where a shell turns up every few minutes, at the opening a surge now and then that brings a shell, at 1 rough water clouded with sand and foam that rolls shells in and out all the time and shoves the crabs about.
// Knob 4: Tide. How far the water stands: at -1 low tide, a small pool in the middle of wet rock where the crabs crowd, at the opening most of the panel under water with rocks showing at the edges, at 1 the whole panel under water.
//
// What the picture is. A rock pool seen from above, lit from the upper left, light rippling over its sandy floor. Each crab carries a spiral shell, its claws and legs out of the front, and walks, pauses and grows. A shell that washes in is set beside the crabs that could use it; the crab that fits it best and the crabs that fit each next shell down line up behind it, each facing the shell ahead, and when the line is in place the first leaves its shell bare, pink and quick, for the new one, the next takes the shell it left, and so on down the line. Shells nobody wants roll out with the water. A crab that grows too big for any shell here walks off the edge and a small one walks in.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, sixty a second
const PRESTEPS = 660; // steps run before the first frame, 11 s
const NS = 48; // shells at most
const NC = 24; // crabs at most
const NL = 9; // the longest line
const HOLD = 300; // steps a line stands in place before the first moves, 5 s
const T = 48; // the shell table, T x T over the unit shell
const CW = 32; // the light on the floor, half size each way
const CH = 64;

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
const sn = (a) => SIN[a & 4095]; // a in 4096ths of a turn, 16384 at the top
const cs = (a) => SIN[(a + 1024) & 4095];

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

// the angle whose tangent is t/256, for t 0..256, in 4096ths of a turn
const ATN = new Int32Array(257);
{
  let j = 0;
  for (let t = 0; t <= 256; t++) {
    while (j < 512 && SIN[j + 1] * 256 <= t * SIN[1023 - j]) j++;
    ATN[t] = j;
  }
}
function atan2i(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a = ay <= ax ? ATN[((ay * 256) / ax) | 0] : 1024 - ATN[((ax * 256) / ay) | 0];
  if (x < 0) a = 2048 - a;
  if (y < 0) a = 4096 - a;
  return a & 4095;
}

// log2 of v in 256ths, v >= 1
function log2q(v) {
  let e = 0;
  while (v >> (e + 1)) e++;
  const m = e > 8 ? v >> (e - 8) : v << (8 - e);
  return e * 256 + m - 256;
}

// a smooth noise that wraps at 64 x 128, two octaves
const NZ = new Uint8Array(N);
{
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let o = 0; o < 2; o++) {
        const c = o === 0 ? 8 : 4; // LEDs a cell
        const cw = W / c;
        const ch = H / c;
        const gx = (x / c) | 0;
        const gy = (y / c) | 0;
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

// the pool: how deep each LED lies, its floor under water and its rock above it
const DEP = new Uint8Array(N);
const BGW = new Uint8Array(N * 3);
const BGD = new Uint8Array(N * 3);
{
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const ex = ((x * 2 + 1 - W) * 256) / 76 | 0; // 256 at 38 LEDs from the middle
      const ey = ((y * 2 + 1 - 140) * 256) / 150 | 0; // the basin sits a little low
      const r2 = (ex * ex + ey * ey) >> 8;
      const big = nzAt(x * 64 + 2048, y * 64 + 9000) - 128; // rock shelves, a quarter size
      let d = 236 - ((r2 * 190) >> 8) + ((big * 150) >> 8);
      d = d < 1 ? 1 : d > 255 ? 255 : d;
      DEP[i] = d;
      // the floor: sand with pebbles, bluer and darker where it is deep
      const n = NZ[i];
      const p = hash(x >> 1, (y >> 1) + 900) & 255;
      const peb = NZ[((y + 37) & 127) * W + ((x * 3 + 11) & 63)];
      let r = 150 + (((n - 128) * 40) >> 8);
      let g = 136 + (((n - 128) * 36) >> 8);
      let b = 104 + (((n - 128) * 28) >> 8);
      if (peb > 200) {
        const k = p & 3;
        const pr = [118, 170, 96, 142][k];
        const pg = [110, 160, 100, 120][k];
        const pb = [104, 140, 96, 98][k];
        r = pr;
        g = pg;
        b = pb;
      } else if (peb > 188) {
        r = (r * 170) >> 8;
        g = (g * 170) >> 8;
        b = (b * 170) >> 8;
      }
      const deep = d; // 0..255
      const wr = 34;
      const wg = 96;
      const wb = 104;
      const mix = 70 + ((deep * 120) >> 8);
      BGW[i * 3] = (((r + (((wr - r) * mix) >> 8)) * 205) >> 8);
      BGW[i * 3 + 1] = (((g + (((wg - g) * mix) >> 8)) * 210) >> 8);
      BGW[i * 3 + 2] = (((b + (((wb - b) * mix) >> 8)) * 215) >> 8);
      // rock: grey and warm, rough
      const rn = NZ[((y * 2 + 17) & 127) * W + ((x * 2 + 5) & 63)];
      let k = 130 + (((rn - 128) * 70) >> 8) + (((n - 128) * 30) >> 8);
      k = k < 40 ? 40 : k;
      BGD[i * 3] = (k * 150) >> 8;
      BGD[i * 3 + 1] = (k * 136) >> 8;
      BGD[i * 3 + 2] = (k * 118) >> 8;
    }
}

// the deepest LED each cell of the light is read for: a cell lit for no LED under water is skipped
const DMX = new Uint8Array(CW * CH);
for (let cy = 0; cy < CH; cy++)
  for (let cx = 0; cx < CW; cx++) {
    let m = 0;
    for (let y = cy * 2 - 1; y <= cy * 2 + 1; y++)
      for (let x = cx * 2 - 1; x <= cx * 2 + 1; x++)
        if (x >= 0 && x < W && y >= 0 && y < H && DEP[y * W + x] > m) m = DEP[y * W + x];
    DMX[cy * CW + cx] = m;
  }

// the unit shell, seen from above, apex toward -a, mouth toward +a, across b:
// its height, its whorl (log of the distance from the apex, 256ths), the angle
// round the apex, its slope, and its mouth
const SZ = new Uint8Array(T * T);
const SLG = new Uint16Array(T * T);
const STH = new Uint8Array(T * T);
const SNA = new Int8Array(T * T);
const SNB = new Int8Array(T * T);
const SMO = new Uint8Array(T * T);
{
  for (let j = 0; j < T; j++)
    for (let i = 0; i < T; i++) {
      const k = j * T + i;
      const an = (((i * 2 + 1 - T) * 256) / T) | 0;
      const bn = (((j * 2 + 1 - T) * 256) / T) | 0;
      const wf = 205 + ((51 * an) >> 8);
      const bp = ((bn * 256) / wf) | 0;
      const rr = an * an + bp * bp;
      if (rr >= 65536) continue;
      const z = isqrt(65536 - rr);
      SZ[k] = z < 1 ? 1 : z > 255 ? 255 : z;
      SNA[k] = an >> 1;
      SNB[k] = bp >> 1;
      const dx = an + 110;
      const dy = bp;
      const d = isqrt(dx * dx + dy * dy) + 6;
      SLG[k] = log2q(d) - 640;
      STH[k] = atan2i(dy, dx) >> 4;
      SMO[k] = an > 150 && bp < 120 && bp > -120 ? 1 : 0;
    }
}

// five kinds of shell: length against width (256ths), whorls, bands a whorl, two colours
const KLEN = [266, 236, 340, 292, 420];
const KWH = [150, 104, 196, 168, 330];
const KNB = [2, 4, 3, 1, 2];
const KCOL = [
  150, 156, 172, 78, 84, 104, // turban, slate with dark bands
  226, 206, 160, 104, 88, 70, // nerite, cream with dark bands
  244, 234, 212, 214, 160, 116, // whelk, white with tan
  176, 168, 156, 112, 104, 96, // periwinkle, warm grey
  240, 232, 216, 176, 120, 88, // auger, white with brown
];

// -------- knobs --------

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

const AINT = [6000, 4800, 3800, 3000, 2400, 1900, 1500, 1200, 950, 750, 600]; // steps between new shells, by Swell
const ELIFE = [9000, 7600, 6400, 5400, 4500, 3800, 3100, 2500, 2000, 1600, 1300]; // how long an unwanted shell lies
const SINT = [9000, 7000, 5400, 4200, 3300, 2600, 2000, 1500, 1100, 800, 600]; // steps between surges
const SSTR = [10, 14, 18, 22, 26, 30, 36, 44, 52, 60, 70]; // how far a surge lifts the water
const TURB = [0, 0, 0, 0, 8, 16, 28, 44, 60, 76, 92]; // sand in the water, 256ths
const CAUS = [40, 60, 80, 100, 115, 128, 140, 150, 150, 140, 120]; // the ripple light
const DRIFT = [2, 3, 4, 5, 6, 8, 10, 13, 16, 20, 24]; // how fast the ripples move
const FOAMK = [0, 0, 0, 0, 0, 0, 30, 70, 110, 150, 190];
const LAP = [1, 2, 3, 4, 6, 8, 10, 13, 16, 20, 24]; // the water's lapping
const EMPT = [0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 3]; // shells lying empty at the start, by Swell
const LEVEL = [215, 195, 175, 155, 135, 115, 95, 75, 55, 30, 0]; // the waterline, by Tide
const CRABS = [3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15]; // crabs in the pool, by Crabs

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
    now: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    level: 109, // the waterline now, 0..255 of depth
    aT: 0, // steps to the next shell
    sgT: 0, // steps to the next surge
    sgP: -1, // steps into a surge, -1 between
    sgD: 1024, // which way it pushes
    sgS: 0, // how hard, 0..256
    ox1: 0, // ripple offsets, 256ths of an LED
    oy1: 0,
    ox2: 0,
    oy2: 0,
    spawnT: 0,
    drawn: 0, // frames drawn: the light is worked out over every other row of cells a frame
    // shells
    sa: new Int32Array(NS), // 0 none, 1 lying or carried, 2 rolling in, 3 rolling out
    sx: new Int32Array(NS), // 256ths of an LED
    sy: new Int32Array(NS),
    svx: new Int32Array(NS),
    svy: new Int32Array(NS),
    sr: new Int32Array(NS), // half its width, 256ths
    sk: new Int32Array(NS), // kind
    sang: new Int32Array(NS), // which way the mouth faces
    socc: new Int32Array(NS), // the crab in it, -1 empty, -2 held for a crab on its way
    sage: new Int32Array(NS), // steps since it came empty
    // crabs
    ca: new Int32Array(NC), // 0 none, else alive
    cs: new Int32Array(NC), // its shell
    cc: new Int32Array(NC), // the shell radius it needs, 256ths
    cgr: new Int32Array(NC), // growth carried
    cm: new Int32Array(NC), // 0 about, 1 to its place in line, 2 bare, 3 settling, 4 after a shell, 5 coming in, 6 going out, 7 waiting in line
    ch: new Int32Array(NC), // heading
    cw: new Int32Array(NC), // steps left walking (+) or resting (-)
    cg: new Int32Array(NC), // gait
    ct: new Int32Array(NC), // a timer
    cbx: new Int32Array(NC), // a bare crab's place
    cby: new Int32Array(NC),
    ctg: new Int32Array(NC), // the shell it is after
    // the line
    lnA: 0, // 0 none, 1 gathering, 2 trading
    lnE: -1, // the new shell
    lnN: 0,
    lnC: new Int32Array(NL), // crabs, biggest first
    lnS: new Int32Array(NL), // the shell each leaves
    lnX: new Int32Array(NL), // each one's place
    lnY: new Int32Array(NL),
    lnF: new Int32Array(NL), // which way it faces there
    lnT: 0,
    lnI: 0,
    lnW: 0, // steps the whole line has stood in place
  };
}

// -------- the pool --------

const depthAt = (x8, y8) => {
  let x = x8 >> 8;
  let y = y8 >> 8;
  x = x < 0 ? 0 : x > W - 1 ? W - 1 : x;
  y = y < 0 ? 0 : y > H - 1 ? H - 1 : y;
  return DEP[y * W + x];
};
const lenOf = (st, s) => (st.sr[s] * KLEN[st.sk[s]]) >> 8; // half its length

function freeShell(st) {
  for (let s = 0; s < NS; s++) if (!st.sa[s]) return s;
  return -1;
}
function freeCrab(st) {
  for (let c = 0; c < NC; c++) if (!st.ca[c]) return c;
  return -1;
}

// a spot under water away from the edges, tried a few times
function wetSpot(st, out) {
  let bx = 32 * 256;
  let by = 64 * 256;
  let bd = -1;
  for (let k = 0; k < 6; k++) {
    const x = (6 + rndInt(st, 52)) * 256 + rndInt(st, 256);
    const y = (8 + rndInt(st, 112)) * 256 + rndInt(st, 256);
    const d = depthAt(x, y);
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
    if (d > st.level + 25) break;
  }
  out[0] = bx;
  out[1] = by;
}

const SPOT = [0, 0];

function addShell(st, x, y, r, kind, ang) {
  const s = freeShell(st);
  if (s < 0) return -1;
  st.sa[s] = 1;
  st.sx[s] = x;
  st.sy[s] = y;
  st.svx[s] = 0;
  st.svy[s] = 0;
  st.sr[s] = r;
  st.sk[s] = kind;
  st.sang[s] = ang & 4095;
  st.socc[s] = -1;
  st.sage[s] = 0;
  return s;
}

function addCrab(st, s, need) {
  const c = freeCrab(st);
  if (c < 0) return -1;
  st.ca[c] = 1;
  st.cs[c] = s;
  st.cc[c] = need;
  st.cgr[c] = rndInt(st, 256);
  st.cm[c] = 0;
  st.ch[c] = st.sang[s];
  st.cw[c] = rndInt(st, 200) - 100;
  st.cg[c] = rndInt(st, 4096);
  st.ct[c] = 0;
  st.ctg[c] = -1;
  st.socc[s] = c;
  return c;
}

const kindOf = (st) => {
  const r = rndInt(st, 100);
  return r < 22 ? 0 : r < 40 ? 1 : r < 70 ? 2 : r < 88 ? 3 : 4;
};

// does crab c fit shell s, and is it a better one than its own
function fits(st, c, s) {
  const r = st.sr[s];
  const n = st.cc[c];
  return r >= n + 20 && r <= (n * 440) >> 8;
}
function wants(st, c, s) {
  return fits(st, c, s) && st.sr[s] >= (st.sr[st.cs[c]] * 266) >> 8;
}

// a crab walks in from a side with a small shell
function spawnCrab(st) {
  const left = rndInt(st, 2);
  const need = 660 + rndInt(st, 240);
  const r = (need * (276 + rndInt(st, 60))) >> 8;
  const y = (20 + rndInt(st, 88)) * 256;
  const x = left ? -6 * 256 : (W + 6) * 256;
  const s = addShell(st, x, y, r, kindOf(st), left ? 0 : 2048);
  if (s < 0) return;
  const c = addCrab(st, s, need);
  if (c < 0) {
    st.sa[s] = 0;
    return;
  }
  st.cm[c] = 5;
  st.ct[c] = 150 + rndInt(st, 120);
  st.ch[c] = (left ? 0 : 2048) + rndInt(st, 400) - 200;
}

// a new shell rolls in, sized for a crab here, now and then the biggest
function arrive(st, fromTop) {
  let pick = -1;
  let big = -1;
  let n = 0;
  for (let c = 0; c < NC; c++)
    if (st.ca[c] && st.cm[c] !== 6) {
      n++;
      if (big < 0 || st.cc[c] > st.cc[big]) big = c;
    }
  if (n) {
    if (rndInt(st, 3) === 0) pick = big;
    else {
      let k = rndInt(st, n);
      for (let c = 0; c < NC; c++)
        if (st.ca[c] && st.cm[c] !== 6) {
          if (k === 0) {
            pick = c;
            break;
          }
          k--;
        }
    }
  }
  let r = pick >= 0 ? (st.cc[pick] * (300 + rndInt(st, 120))) >> 8 : 1210 + rndInt(st, 770);
  r = r < 770 ? 770 : r > 2090 ? 2090 : r;
  wetSpot(st, SPOT);
  let x;
  let y;
  const side = fromTop ? 0 : rndInt(st, 3);
  if (side === 0) {
    x = SPOT[0];
    y = -8 * 256;
  } else if (side === 1) {
    x = -8 * 256;
    y = SPOT[1];
  } else {
    x = (W + 8) * 256;
    y = SPOT[1];
  }
  const s = addShell(st, x, y, r, kindOf(st), rndInt(st, 4096));
  if (s < 0) return;
  st.sa[s] = 2;
  // slide toward the spot, slowing
  st.svx[s] = ((SPOT[0] - x) * 144) >> 8;
  st.svy[s] = ((SPOT[1] - y) * 144) >> 8;
  st.sage[s] = 0;
}

// the shell nobody holds that a line could form at: the biggest that has lain a moment
function vacancy(st) {
  let best = -1;
  for (let s = 0; s < NS; s++)
    if (st.sa[s] === 1 && st.socc[s] === -1 && st.sage[s] > 60 && (best < 0 || st.sr[s] > st.sr[best])) best = s;
  return best;
}

const free = (st, c) => st.ca[c] && (st.cm[c] === 0 || st.cm[c] === 4);

// the places of a line of n out from shell e, setting off at angle a and bending
// one way; where a place would fall off the pool, on rock or on the line itself the
// line turns further until it fits. Returns how many places did not fit.
function layLine(st, e, a, bend, n) {
  let px = st.sx[e];
  let py = st.sy[e];
  let gap = lenOf(st, e) + 370;
  let bad = 0;
  for (let j = 0; j < n; j++) {
    const L = lenOf(st, st.lnS[j]);
    const reach = (gap + L) >> 4;
    let got = -1;
    for (let t = 0; t < 13 && got < 0; t++) {
      const aa = t === 0 ? a : t < 9 ? (a + bend * 2 * t) & 4095 : (a - bend * 2 * (t - 8)) & 4095;
      const qx = px + ((cs(aa) * reach) >> 10);
      const qy = py + ((sn(aa) * reach) >> 10);
      if (qx < 5 * 256 || qx > 59 * 256 || qy < 6 * 256 || qy > 122 * 256) continue;
      if (depthAt(qx, qy) <= st.level) continue;
      let clear = true;
      const m0 = (st.sr[st.lnS[j]] + st.sr[e]) >> 4;
      const ex = (qx - st.sx[e]) >> 4;
      const ey = (qy - st.sy[e]) >> 4;
      if (ex * ex + ey * ey < m0 * m0) clear = false;
      for (let k = 0; k + 1 < j && clear; k++) {
        const m = (st.sr[st.lnS[j]] + st.sr[st.lnS[k]]) >> 4;
        const dx = (qx - st.lnX[k]) >> 4;
        const dy = (qy - st.lnY[k]) >> 4;
        if (dx * dx + dy * dy < m * m) clear = false;
      }
      if (clear) got = aa;
    }
    if (got < 0) {
      got = a;
      bad++;
    }
    px += (cs(got) * reach) >> 10;
    py += (sn(got) * reach) >> 10;
    st.lnX[j] = px;
    st.lnY[j] = py;
    st.lnF[j] = (got + 2048) & 4095;
    gap = L + 280;
    a = (got + bend) & 4095;
  }
  return bad;
}

// the line: who trades up into the new shell, then into each shell left
function startLine(st, e) {
  const most = 1 + (((st.k1 + 4096) * 8) >> 13);
  let n = 0;
  let shell = e;
  let prev = 1 << 30;
  while (n < most && n < NL) {
    let best = -1;
    for (let c = 0; c < NC; c++) {
      if (!free(st, c) || st.cc[c] >= prev) continue;
      let used = false;
      for (let j = 0; j < n; j++) if (st.lnC[j] === c) used = true;
      if (used || !wants(st, c, shell)) continue;
      if (best < 0 || st.cc[c] > st.cc[best]) best = c;
    }
    if (best < 0) break;
    st.lnC[n] = best;
    st.lnS[n] = st.cs[best];
    prev = st.cc[best];
    shell = st.cs[best];
    n++;
  }
  if (!n) {
    st.sage[e] = -600; // nobody wants it for now
    return;
  }
  // where they stand: a line out from the shell toward where they are, bending a little
  let mx = 0;
  let my = 0;
  for (let j = 0; j < n; j++) {
    mx += (st.sx[st.lnS[j]] - st.sx[e]) >> 4;
    my += (st.sy[st.lnS[j]] - st.sy[e]) >> 4;
  }
  const pref = atan2i(my, mx);
  const bend = rndInt(st, 2) ? 60 : -60;
  // try sixteen ways out and keep the one whose places lie most inside the pool
  let bestA = pref;
  let bestBad = 1 << 30;
  for (let t = 0; t < 16; t++) {
    const off = ((t + 1) >> 1) * 256 * (t & 1 ? 1 : -1);
    const a0 = (pref + off) & 4095;
    let bad = layLine(st, e, a0, bend, n) * 64 + ((t + 1) >> 1);
    if (bad < bestBad) {
      bestBad = bad;
      bestA = a0;
    }
  }
  layLine(st, e, bestA, bend, n);
  for (let j = 0; j < n; j++) {
    const c = st.lnC[j];
    st.lnX[j] = st.lnX[j] < 5 * 256 ? 5 * 256 : st.lnX[j] > 59 * 256 ? 59 * 256 : st.lnX[j];
    st.lnY[j] = st.lnY[j] < 6 * 256 ? 6 * 256 : st.lnY[j] > 122 * 256 ? 122 * 256 : st.lnY[j];
    st.cm[c] = 1;
    st.ctg[c] = -1;
  }
  st.socc[e] = -2;
  st.lnA = 1;
  st.lnE = e;
  st.lnN = n;
  st.lnT = 0;
  st.lnI = 0;
  st.lnW = 0;
}

// turn a heading toward another by at most m
function turnTo(h, want, m) {
  const d = ((want - h + 6144) & 4095) - 2048;
  if (d > m) return (h + m) & 4095;
  if (d < -m) return (h - m + 4096) & 4095;
  return want & 4095;
}

// a crab leaves its shell bare for shell t
function goBare(st, c, t) {
  const s = st.cs[c];
  const L = lenOf(st, s);
  st.cbx[c] = st.sx[s] + ((cs(st.sang[s]) * (L >> 4)) >> 10);
  st.cby[c] = st.sy[s] + ((sn(st.sang[s]) * (L >> 4)) >> 10);
  st.ch[c] = st.sang[s];
  st.cm[c] = 2;
  st.ctg[c] = t;
  st.socc[t] = -2;
}

function step(st) {
  st.now++;
  const k3 = st.k3;
  // the water
  let lvl = lerpK(LEVEL, st.k4);
  const lap = lerpK(LAP, k3);
  lvl += (sn(st.now * 7) * lap + sn(st.now * 4 + 900) * ((lap * 2) / 3 | 0)) >> 14;
  if (st.sgP >= 0) {
    const p = st.sgP;
    const env = p < 50 ? (p * 256) / 50 | 0 : 256 - (((p - 50) * 256) / 250 | 0);
    st.sgS = env;
    lvl -= (lerpK(SSTR, k3) * env) >> 8;
    st.sgP++;
    if (st.sgP >= 300) {
      st.sgP = -1;
      st.sgS = 0;
    }
  }
  st.level = lvl < 0 ? 0 : lvl > 255 ? 255 : lvl;
  if (--st.sgT <= 0) {
    const si = lerpK(SINT, k3);
    st.sgT = (si >> 1) + rndInt(st, si);
    st.sgP = 0;
    st.sgD = 1024 + rndInt(st, 600) - 300;
    if (st.aT < lerpK(AINT, k3) >> 1) {
      st.aT = lerpK(AINT, k3);
      arrive(st, 1);
    }
  }
  if (--st.aT <= 0) {
    const ai = lerpK(AINT, k3);
    st.aT = (ai >> 1) + rndInt(st, ai);
    arrive(st, 0);
  }
  const drift = lerpK(DRIFT, k3) + ((st.sgS * 12) >> 8);
  st.ox1 = (st.ox1 + drift) & 16383;
  st.oy1 = (st.oy1 + ((drift * 3) >> 2)) & 32767;
  st.ox2 = (st.ox2 - ((drift * 2) / 3 | 0)) & 16383;
  st.oy2 = (st.oy2 + drift) & 32767;

  // crabs come and go toward the number the knob asks for
  const want = lerpK(CRABS, st.k2 - 4096);
  let have = 0;
  for (let c = 0; c < NC; c++) if (st.ca[c] && st.cm[c] !== 6) have++;
  if (st.spawnT > 0) st.spawnT--;
  if (have < want && st.spawnT === 0) {
    spawnCrab(st);
    st.spawnT = 40;
  } else if (have > want && st.spawnT === 0) {
    for (let c = NC - 1; c >= 0; c--)
      if (free(st, c)) {
        st.cm[c] = 6;
        break;
      }
    st.spawnT = 40;
  }

  // the line
  if (!st.lnA) {
    const e = vacancy(st);
    if (e >= 0) startLine(st, e);
  } else if (st.lnA === 1) {
    st.lnT++;
    let ready = true;
    for (let j = 0; j < st.lnN; j++) if (st.cm[st.lnC[j]] === 1) ready = false;
    if (ready) st.lnW++;
    if (st.lnW > HOLD || st.lnT > HOLD + 1500) {
      st.lnA = 2;
      st.lnT = 0;
      st.lnI = 0;
    }
  } else {
    st.lnT++;
    if (st.lnI < st.lnN && st.lnT >= 18) {
      st.lnT = 0;
      const j = st.lnI;
      const c = st.lnC[j];
      const t = j === 0 ? st.lnE : st.lnS[j - 1];
      goBare(st, c, t);
      if (j < st.lnN - 1) st.socc[st.lnS[j]] = -2;
      else {
        st.socc[st.lnS[j]] = -1;
        st.sage[st.lnS[j]] = 0;
      }
      st.lnI++;
    }
    if (st.lnI >= st.lnN) {
      let busy = false;
      for (let j = 0; j < st.lnN; j++) if (st.cm[st.lnC[j]] === 2) busy = true;
      if (!busy) st.lnA = 0;
    }
  }

  // crabs; where the crowd is, for Queue
  let gx = 0;
  let gy = 0;
  let gn = 0;
  for (let c = 0; c < NC; c++)
    if (st.ca[c] && st.cm[c] !== 5 && st.cm[c] !== 6) {
      gx += st.sx[st.cs[c]] >> 4;
      gy += st.sy[st.cs[c]] >> 4;
      gn++;
    }
  if (gn) {
    gx = ((gx / gn) | 0) << 4;
    gy = ((gy / gn) | 0) << 4;
  }
  const pull = (st.k1 * 200) >> 12; // + toward the crowd, - away from the nearest crab
  for (let c = 0; c < NC; c++) {
    if (!st.ca[c]) continue;
    const m = st.cm[c];
    const s = st.cs[c];
    // growing
    st.cgr[c] += 5;
    if (st.cgr[c] >= 256) {
      st.cgr[c] -= 256;
      if (m !== 2) st.cc[c]++;
    }
    if (m === 2) {
      // bare, quick to the shell it is after
      const t = st.ctg[c];
      const dx = st.sx[t] - st.cbx[c];
      const dy = st.sy[t] - st.cby[c];
      const a = atan2i(dy >> 4, dx >> 4);
      st.ch[c] = turnTo(st.ch[c], a, 300);
      const d = isqrt(((dx >> 4) * (dx >> 4)) + ((dy >> 4) * (dy >> 4))) << 4;
      if (d < 200) {
        st.cs[c] = t;
        st.socc[t] = c;
        st.cm[c] = 3;
        st.ct[c] = 50;
      } else {
        const v = d < 48 ? d : 48;
        st.cbx[c] += (cs(a) * v) >> 14;
        st.cby[c] += (sn(a) * v) >> 14;
        st.cg[c] = (st.cg[c] + 220) & 4095;
      }
      continue;
    }
    let walk = 0;
    let speed = 0;
    if (m === 3) {
      // turning the new shell over
      st.sang[s] = (st.sang[s] + ((sn(st.ct[c] * 90) * 60) >> 14)) & 4095;
      st.ch[c] = st.sang[s];
      if (--st.ct[c] <= 0) {
        st.cm[c] = 0;
        st.cw[c] = 60 + rndInt(st, 120);
        st.ch[c] = (st.ch[c] + rndInt(st, 1400) - 700) & 4095;
      }
    } else if (m === 1) {
      // to its place in the line, then face the shell ahead
      const j = lineIndex(st, c);
      const dx = st.lnX[j] - st.sx[s];
      const dy = st.lnY[j] - st.sy[s];
      const d = isqrt(((dx >> 4) * (dx >> 4)) + ((dy >> 4) * (dy >> 4))) << 4;
      if (d > 140) {
        const a = atan2i(dy >> 4, dx >> 4);
        st.ch[c] = turnTo(st.ch[c], a, 90);
        walk = 1;
        speed = d < 26 ? d : 26;
      } else {
        st.ch[c] = turnTo(st.ch[c], st.lnF[j], 40);
        if (st.ch[c] === st.lnF[j]) st.cm[c] = 7;
      }
    } else if (m === 7) {
      // waiting in line, holding on
      const j = lineIndex(st, c);
      st.ch[c] = st.lnF[j];
      st.cg[c] = (st.cg[c] + 30) & 4095;
    } else if (m === 5 || m === 6) {
      // coming in from a side, or going out
      if (m === 5 && --st.ct[c] <= 0) st.cm[c] = 0;
      if (m === 6) {
        const out = st.sx[s] < 32 * 256 ? 2048 : 0;
        st.ch[c] = turnTo(st.ch[c], out, 40);
        if (st.sx[s] < -9 * 256 || st.sx[s] > (W + 9) * 256) {
          st.ca[c] = 0;
          st.sa[s] = 0;
          continue;
        }
      }
      st.ch[c] = (st.ch[c] + rndInt(st, 25) - 12) & 4095;
      walk = 1;
      speed = 14;
    } else {
      // about: walk, rest, keep wet, keep off the edges, look for a better shell when tight
      if (st.cc[c] >= st.sr[s] - 10 && m === 0) {
        let best = -1;
        let bd = 1 << 30;
        for (let t = 0; t < NS; t++) {
          if (st.sa[t] !== 1 || st.socc[t] !== -1 || !wants(st, c, t)) continue;
          const dx = (st.sx[t] - st.sx[s]) >> 4;
          const dy = (st.sy[t] - st.sy[s]) >> 4;
          const dd = dx * dx + dy * dy;
          if (dd < bd) {
            bd = dd;
            best = t;
          }
        }
        if (best >= 0) {
          st.cm[c] = 4;
          st.ctg[c] = best;
        } else if (st.cc[c] > st.sr[s] + 60) st.cm[c] = 6; // too big for this pool
      }
      if (st.cm[c] === 4) {
        const t = st.ctg[c];
        if (st.sa[t] !== 1 || st.socc[t] !== -1) st.cm[c] = 0;
        else {
          const dx = st.sx[t] - st.sx[s];
          const dy = st.sy[t] - st.sy[s];
          const d = isqrt(((dx >> 4) * (dx >> 4)) + ((dy >> 4) * (dy >> 4))) << 4;
          if (d < lenOf(st, t) + lenOf(st, s) + 260) {
            goBare(st, c, t);
            st.socc[s] = -1;
            st.sage[s] = 0;
            continue;
          }
          st.ch[c] = turnTo(st.ch[c], atan2i(dy >> 4, dx >> 4), 60);
          walk = 1;
          speed = 18;
        }
      } else {
        if (st.cw[c] > 0) {
          if (--st.cw[c] === 0) st.cw[c] = -(40 + rndInt(st, 300));
          st.ch[c] = (st.ch[c] + rndInt(st, 41) - 20) & 4095;
          walk = 1;
          speed = 9 + (st.cc[c] >> 8);
        } else if (++st.cw[c] >= 0) {
          st.cw[c] = 60 + rndInt(st, 240);
          st.ch[c] = (st.ch[c] + rndInt(st, 1200) - 600) & 4095;
        }
        const x = st.sx[s];
        const y = st.sy[s];
        if (walk && pull > 0) {
          // a crab that queues keeps near the others
          const dx = (gx - x) >> 4;
          const dy = (gy - y) >> 4;
          if (dx * dx + dy * dy > 128 * 128) st.ch[c] = turnTo(st.ch[c], atan2i(dy, dx), pull);
        } else if (walk && pull < 0) {
          // a crab that does not keeps away from the nearest one
          let nd = 1 << 30;
          let nx = 0;
          let ny = 0;
          for (let o = 0; o < NC; o++) {
            if (o === c || !st.ca[o]) continue;
            const dx = (st.sx[st.cs[o]] - x) >> 4;
            const dy = (st.sy[st.cs[o]] - y) >> 4;
            const dd = dx * dx + dy * dy;
            if (dd < nd) {
              nd = dd;
              nx = dx;
              ny = dy;
            }
          }
          if (nd < 480 * 480) st.ch[c] = turnTo(st.ch[c], (atan2i(ny, nx) + 2048) & 4095, -pull);
        }
        if (depthAt(x, y) <= st.level) {
          // on the rock: back to the water
          const gx = depthAt(x + 512, y) - depthAt(x - 512, y);
          const gy = depthAt(x, y + 512) - depthAt(x, y - 512);
          if (gx || gy) st.ch[c] = turnTo(st.ch[c], atan2i(gy, gx), 60);
          walk = 1;
          speed = 12;
          if (st.cw[c] < 0) st.cw[c] = 30;
        }
        if (x < 5 * 256) st.ch[c] = turnTo(st.ch[c], 0, 50);
        else if (x > 59 * 256) st.ch[c] = turnTo(st.ch[c], 2048, 50);
        if (y < 6 * 256) st.ch[c] = turnTo(st.ch[c], 1024, 50);
        else if (y > 122 * 256) st.ch[c] = turnTo(st.ch[c], 3072, 50);
      }
    }
    if (walk) {
      st.sx[s] += (cs(st.ch[c]) * speed) >> 14;
      st.sy[s] += (sn(st.ch[c]) * speed) >> 14;
      st.cg[c] = (st.cg[c] + speed * 9) & 4095;
    }
    if (st.cm[c] !== 3) st.sang[s] = turnTo(st.sang[s], st.ch[c], 80);
  }

  // shells: roll in, roll out, lie, get shoved by the surge and by each other
  const push = st.sgS ? (lerpK(SSTR, k3) * st.sgS) >> 9 : 0;
  const life = lerpK(ELIFE, k3);
  for (let s = 0; s < NS; s++) {
    const a = st.sa[s];
    if (!a) continue;
    if (a === 2) {
      st.sx[s] += st.svx[s] >> 4;
      st.sy[s] += st.svy[s] >> 4;
      st.svx[s] = (st.svx[s] * 247) >> 8;
      st.svy[s] = (st.svy[s] * 247) >> 8;
      st.sang[s] = (st.sang[s] + (st.svx[s] >> 3) + (st.svy[s] >> 4)) & 4095;
      if (Math.abs(st.svx[s]) + Math.abs(st.svy[s]) < 40) st.sa[s] = 1;
      continue;
    }
    if (a === 3) {
      st.sx[s] += st.svx[s] >> 4;
      st.sy[s] += st.svy[s] >> 4;
      st.sang[s] = (st.sang[s] + 23) & 4095;
      if (st.sx[s] < -10 * 256 || st.sx[s] > (W + 10) * 256 || st.sy[s] < -10 * 256 || st.sy[s] > (H + 10) * 256) st.sa[s] = 0;
      continue;
    }
    if (st.socc[s] === -1) {
      st.sage[s]++;
      if (st.sage[s] > life && st.lnE !== s) {
        // the water takes it
        st.sa[s] = 3;
        const out = st.sx[s] < 32 * 256 ? -1 : 1;
        st.svx[s] = out * 240;
        st.svy[s] = 60;
        continue;
      }
    }
    const oc = st.socc[s];
    if (oc < 0 || (st.cm[oc] !== 5 && st.cm[oc] !== 6)) {
      st.sx[s] = st.sx[s] < 512 ? 512 : st.sx[s] > (W - 2) * 256 ? (W - 2) * 256 : st.sx[s];
      st.sy[s] = st.sy[s] < 512 ? 512 : st.sy[s] > (H - 2) * 256 ? (H - 2) * 256 : st.sy[s];
    }
    if (push && depthAt(st.sx[s], st.sy[s]) > st.level) {
      const held = st.socc[s] >= 0 ? 2 : 1;
      st.sx[s] += ((cs(st.sgD) * push) >> 14) / held | 0;
      st.sy[s] += ((sn(st.sgD) * push) >> 14) / held | 0;
    }
  }
  for (let i = 0; i < NS; i++) {
    if (st.sa[i] !== 1) continue;
    for (let j = i + 1; j < NS; j++) {
      if (st.sa[j] !== 1) continue;
      const dx = (st.sx[j] - st.sx[i]) >> 4;
      const dy = (st.sy[j] - st.sy[i]) >> 4;
      const m = (st.sr[i] + st.sr[j] + 64) >> 4;
      if (dx > m || dx < -m || dy > m || dy < -m) continue;
      const dd = dx * dx + dy * dy;
      if (dd >= m * m) continue;
      const d = isqrt(dd) + 1;
      const p = ((m - d) * 64) / d | 0; // half the overlap, over the distance, 256ths
      const fi = st.socc[i] >= 0 ? 1 : 2; // a carried shell gives less
      const fj = st.socc[j] >= 0 ? 1 : 2;
      st.sx[i] -= (dx * p * fi) >> 7;
      st.sy[i] -= (dy * p * fi) >> 7;
      st.sx[j] += (dx * p * fj) >> 7;
      st.sy[j] += (dy * p * fj) >> 7;
    }
  }
}

function lineIndex(st, c) {
  for (let j = 0; j < st.lnN; j++) if (st.lnC[j] === c) return j;
  return 0;
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.level = lerpK(LEVEL, st.k4);
  st.aT = lerpK(AINT, st.k3);
  st.sgT = 300 + rndInt(st, lerpK(SINT, st.k3));
  st.ox1 = rndInt(st, 16384);
  st.oy1 = rndInt(st, 32768);
  st.ox2 = rndInt(st, 16384);
  st.oy2 = rndInt(st, 32768);
  const want = lerpK(CRABS, st.k2 - 4096);
  // where the crowd lives, for crabs that queue; crabs that do not each take the most open of a few spots
  wetSpot(st, SPOT);
  const cx0 = SPOT[0];
  const cy0 = SPOT[1];
  const gather = st.k1 > 0 ? (st.k1 * 220) >> 12 : 0;
  const tries = st.k1 < 0 ? 1 + ((-st.k1 * 4) >> 12) : 1;
  let big = 0;
  for (let k = 0; k < want; k++) {
    let bx = 0;
    let by = 0;
    let bd = -1;
    for (let t = 0; t < tries; t++) {
      wetSpot(st, SPOT);
      let nd = 1 << 30;
      for (let s = 0; s < NS; s++)
        if (st.sa[s]) {
          const dx = (st.sx[s] - SPOT[0]) >> 4;
          const dy = (st.sy[s] - SPOT[1]) >> 4;
          if (dx * dx + dy * dy < nd) nd = dx * dx + dy * dy;
        }
      if (nd > bd) {
        bd = nd;
        bx = SPOT[0];
        by = SPOT[1];
      }
    }
    SPOT[0] = bx + (((cx0 - bx) * gather) >> 8);
    SPOT[1] = by + (((cy0 - by) * gather) >> 8);
    const need = 700 + rndInt(st, 770);
    const r = (need * (262 + rndInt(st, 50))) >> 8;
    const s = addShell(st, SPOT[0], SPOT[1], r, kindOf(st), rndInt(st, 4096));
    if (s < 0) break;
    addCrab(st, s, need);
    if (need > big) big = need;
  }
  // a few shells lying empty, more where the sea brings more
  const empties = lerpK(EMPT, st.k3);
  for (let k = 0; k < empties; k++) {
    wetSpot(st, SPOT);
    const s = addShell(st, SPOT[0], SPOT[1], 770 + rndInt(st, 880), kindOf(st), rndInt(st, 4096));
    if (s >= 0) st.sage[s] = -rndInt(st, 600);
  }
  // and the big one that washed in a while ago, with its line already standing
  const s = addShell(st, (22 + rndInt(st, 20)) * 256, (50 + rndInt(st, 30)) * 256, ((big * 360) >> 8) > 2090 ? 2090 : (big * 360) >> 8, 2, rndInt(st, 4096));
  if (s >= 0) {
    st.sage[s] = 61;
    startLine(st, s);
    if (st.lnA) {
      for (let j = 0; j < st.lnN; j++) {
        const c = st.lnC[j];
        const t = st.lnS[j];
        st.sx[t] = st.lnX[j];
        st.sy[t] = st.lnY[j];
        st.sang[t] = st.lnF[j];
        st.ch[c] = st.lnF[j];
        st.cm[c] = 7;
      }
      st.lnW = HOLD - PRESTEPS - 240; // the first moves four seconds after the pool is seen
    }
  }
  // shells settle apart before anyone moves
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
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

const FB = new Uint8Array(N * 3);
const CF = new Int32Array(CW * CH); // the ripple light, half size
const FO = new Int32Array(CW * CH); // the sand and foam in the water, half size
const CR = new Int32Array(CW + 1); // one row of each, the last cell twice
const FR = new Int32Array(CW + 1);
const LT = new Uint8Array(N); // the light each LED got, 0..208, for the shells on it

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  const k3 = st.k3;
  const caus = lerpK(CAUS, k3) + ((st.sgS * 60) >> 8);
  const turb = lerpK(TURB, k3) + ((st.sgS * lerpK(FOAMK, k3)) >> 9);
  const foam = lerpK(FOAMK, k3);
  const lvl = st.level;
  const half = st.drawn++ ? 2 : 1;
  for (let cy = st.drawn & 1; cy < CH; cy += half)
    for (let cx = 0; cx < CW; cx++) {
      if (DMX[cy * CW + cx] <= lvl) continue;
      const n1 = nzAt(cx * 512 + st.ox1, cy * 512 + st.oy1);
      // the second layer runs along axes turned 37 degrees, so the two cross in curves, not tiles
      const n2 = nzAt(cx * 307 - cy * 230 + st.ox2, cx * 230 + cy * 307 + st.oy2);
      let v = 255 - Math.abs(n1 + n2 - 255) * 3;
      if (v < 0) v = 0;
      CF[cy * CW + cx] = (v * v) >> 8;
      if (foam) {
        // where the foam lies the water is paler still
        const f = nzAt(cx * 256 + (st.ox2 >> 1), cy * 256 + st.oy1) - 150;
        const tb = turb + (f > 0 ? (f * foam) >> 6 : 0);
        FO[cy * CW + cx] = tb > 200 ? 200 : tb;
      }
    }
  // with no foam the sand in the water is the same everywhere
  const tb0 = turb > 200 ? 200 : turb;
  for (let y = 0; y < H; y++) {
    const ya = (y >> 1) * CW;
    const yb = (y >> 1) + 1 < CH ? ya + CW : ya;
    for (let cx = 0; cx < CW; cx++) {
      const a = CF[ya + cx];
      CR[cx] = y & 1 ? a + ((CF[yb + cx] - a) >> 1) : a;
      if (foam) {
        const fa = FO[ya + cx];
        FR[cx] = y & 1 ? fa + ((FO[yb + cx] - fa) >> 1) : fa;
      }
    }
    CR[CW] = CR[CW - 1];
    FR[CW] = FR[CW - 1];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = i * 3;
      const d = DEP[i];
      let r;
      let g;
      let b;
      if (d > lvl) {
        const xa = x >> 1;
        const c0 = x & 1 ? CR[xa] + ((CR[xa + 1] - CR[xa]) >> 1) : CR[xa];
        const lt = (c0 * caus) >> 8;
        LT[i] = lt;
        let m = 176 + ((lt * 3) >> 1);
        // shallow water at the edge is bright
        const sh = d - lvl;
        if (sh < 10) m += (10 - sh) * 6;
        // sand and foam in the water take the floor toward a pale green
        const tb = !foam ? tb0 : x & 1 ? FR[xa] + ((FR[xa + 1] - FR[xa]) >> 1) : FR[xa];
        const m2 = (m * (256 - tb)) >> 8;
        r = ((BGW[o] * m2) >> 8) + (tb >> 1);
        g = ((BGW[o + 1] * m2) >> 8) + ((tb * 150) >> 8);
        b = ((BGW[o + 2] * m2) >> 8) + ((tb * 120) >> 8);
      } else {
        LT[i] = 0;
        r = BGD[o];
        g = BGD[o + 1];
        b = BGD[o + 2];
        const up = lvl - d;
        if (up < 14) {
          // wet rock just above the water, dark with a glint at the line
          const k = up < 2 ? 300 : 170 + up * 5;
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          b = (b * k) >> 8;
        }
      }
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }
  // shadows, then empty shells, then the carried ones and their crabs, then the bare crabs
  for (let s = 0; s < NS; s++) if (st.sa[s]) shell(st, s, 1);
  for (let s = 0; s < NS; s++) if (st.sa[s] && st.socc[s] < 0) shell(st, s, 0);
  for (let s = 0; s < NS; s++) if (st.sa[s] && st.socc[s] >= 0) shell(st, s, 0);
  for (let c = 0; c < NC; c++) if (st.ca[c] && st.cm[c] === 2) bare(st, c);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}

// one shell, or its shadow; the crab's claws and legs when it carries one
function shell(st, s, shadow) {
  const R = st.sr[s];
  const k = st.sk[s];
  const La = lenOf(st, s);
  const ang = st.sang[s];
  const C = cs(ang);
  const S = sn(ang);
  // the light from the upper left, turned into the shell's own frame
  const LA = (90 * C + 110 * S) >> 7;
  const LB = (110 * C - 90 * S) >> 7;
  const IA = ((T >> 1) << 16) / La | 0;
  const IB = ((T >> 1) << 16) / R | 0;
  // the box round the rectangle the table covers, turned
  const ex = ((Math.abs(La * C) + Math.abs(R * S)) >> 22) + 1;
  const ey = ((Math.abs(La * S) + Math.abs(R * C)) >> 22) + 1;
  const ox = shadow ? st.sx[s] + 448 : st.sx[s];
  const oy = shadow ? st.sy[s] + 640 : st.sy[s];
  const x0 = (ox >> 8) - ex;
  const y0 = (oy >> 8) - ey;
  const x1 = (ox >> 8) + ex;
  const y1 = (oy >> 8) + ey;
  const occ = st.socc[s];
  const wh = KWH[k];
  const nb = KNB[k];
  const c6 = k * 6;
  const xs = x0 < 0 ? 0 : x0;
  for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const dy = y * 256 + 128 - oy;
    const dx0 = xs * 256 + 128 - ox;
    let A = dx0 * C + dy * S; // along the shell and across it, 16384 times over
    let B = dy * C - dx0 * S;
    for (let x = xs; x <= x1 && x < W; x++, A += C << 8, B -= S << 8) {
      const a = A >> 14;
      const b = B >> 14;
      const ti = ((a * IA) >> 16) + (T >> 1);
      const tj = ((b * IB) >> 16) + (T >> 1);
      if (ti < 0 || ti >= T || tj < 0 || tj >= T) continue;
      const q = tj * T + ti;
      const z = SZ[q];
      if (!z) continue;
      const o = (y * W + x) * 3;
      if (shadow) {
        FB[o] = (FB[o] * 116) >> 8;
        FB[o + 1] = (FB[o + 1] * 116) >> 8;
        FB[o + 2] = (FB[o + 2] * 124) >> 8;
        continue;
      }
      const na = SNA[q];
      const nbv = SNB[q];
      const dot = (z * 150 - ((na * LA + nbv * LB) >> 7)) >> 8;
      let sh = 96 + dot;
      if (sh < 40) sh = 40;
      const ph = ((SLG[q] * wh) >> 8) + STH[q];
      const f = ph & 255;
      const band = ((f * nb) >> 8) & 1;
      let r = KCOL[c6 + band * 3];
      let g = KCOL[c6 + band * 3 + 1];
      let bb = KCOL[c6 + band * 3 + 2];
      if (f < 40) sh = (sh * (f < 20 ? 96 : 150)) >> 8; // the suture between whorls
      if (SMO[q]) {
        if (occ >= 0) {
          r = 168;
          g = 62;
          bb = 44;
        } else sh = (sh * 70) >> 8;
      }
      const lt = 220 + ((LT[y * W + x] * 80) >> 8);
      sh = (sh * lt) >> 8;
      r = (r * sh) >> 8;
      g = (g * sh) >> 8;
      bb = (bb * sh) >> 8;
      if (dot > 200) {
        const gl = (dot - 200) * 3;
        r += gl;
        g += gl;
        bb += gl;
      }
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = bb > 255 ? 255 : bb;
    }
  }
  if (shadow || occ < 0) return;
  limbs(st, occ, st.sx[s], st.sy[s], ang, La, R, 0);
}

// claws out of the front, legs along the sides, stepping with the gait
function limbs(st, c, px, py, ang, La, R, bareBody) {
  const C = cs(ang);
  const S = sn(ang);
  const g = st.cg[c];
  const at = (a, b, rad, r, gg, bb) => {
    const x = px + ((a * C - b * S) >> 14);
    const y = py + ((a * S + b * C) >> 14);
    blob(x, y, rad, r, gg, bb);
  };
  if (bareBody) {
    // the soft body curls back and to one side, about as long as the shell it left
    at(-((R * 290) >> 8), (R * 90) >> 8, (R * 120) >> 8, 224, 150, 134);
    at(-((R * 130) >> 8), (R * 20) >> 8, (R * 170) >> 8, 238, 172, 152);
    at(0, 0, (R * 110) >> 8, 214, 104, 74);
  }
  const claw = (st.cc[c] * 46) >> 8;
  for (let side = -1; side <= 1; side += 2)
    for (let l = 0; l < 2; l++) {
      const swing = (sn(g + l * 2048 + (side > 0 ? 1024 : 0)) * 110) >> 14;
      const a = ((La * (l ? 40 : 170)) >> 8) + swing;
      const b = side * (((R * 200) >> 8) + 100);
      at(a, b, 90, 96, 44, 36);
    }
  at(La + 40, -((R * 96) >> 8), (claw * 2) / 3 | 0, 132, 60, 42); // the small claw
  at(La + 80, (R * 90) >> 8, claw, 226, 92, 50); // the big claw
}

function bare(st, c) {
  const n = st.cc[c];
  limbs(st, c, st.cbx[c], st.cby[c], st.ch[c], (n * 120) >> 8, (n * 150) >> 8, 1);
}

// a round splat with a soft edge, radius in 256ths of an LED
function blob(x8, y8, rad, r, g, b) {
  const ex = (rad >> 8) + 1;
  const cx = x8 >> 8;
  const cy = y8 >> 8;
  const r2 = (rad >> 4) * (rad >> 4);
  const e2 = ((rad + 160) >> 4) * ((rad + 160) >> 4);
  for (let y = cy - ex; y <= cy + ex; y++) {
    if (y < 0 || y >= H) continue;
    const dy = (y * 256 + 128 - y8) >> 4;
    for (let x = cx - ex; x <= cx + ex; x++) {
      if (x < 0 || x >= W) continue;
      const dx = (x * 256 + 128 - x8) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= e2) continue;
      const o = (y * W + x) * 3;
      if (d2 < r2) {
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = b;
      } else {
        FB[o] = (FB[o] + r) >> 1;
        FB[o + 1] = (FB[o + 1] + g) >> 1;
        FB[o + 2] = (FB[o + 2] + b) >> 1;
      }
    }
  }
}
