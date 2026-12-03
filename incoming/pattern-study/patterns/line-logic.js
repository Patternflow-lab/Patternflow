// ===== Patternflow pattern =====
// Title:   Line Logic
// Family:  nonogram
// Idea:    A hidden blobby picture is known only by the lengths of the runs of filled cells in each of its rows and columns, and a solver sweeps the lines one at a time, fixing every cell that all the ways of placing a line's runs agree on, so bars of certainty cross and weave through the fog of unknown cells, and where it stalls it guesses one cell and follows the guess, then takes it back in a red flash if the guess breaks a line.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the nonogram, also Picross and Paint by Numbers (Non Ishida, 1987, and Tetsuya Nishio, 1988, years from memory); line solving by overlap and by a dynamic programme over one line, with guess and take back where it stalls; the hidden pictures (integer value noise cut at a threshold), the drawing and the sweep original, pattern round 335
// Round:   335
// ===============================
// @matrix 64x128
// @knobs Fuzz=-1..1, Fill=1..3, Logic=-1..1, Grid=-1..1
//
// Knob 1: Fuzz. How rough the hidden picture is. At -1 it is a few big soft blobs (about 44 LED across, long runs, which the solver cracks in a few sweeps, about 5 s); at 0, the opening, about 18 LED with a finer layer of 9 LED laid over it, which takes the solver about 15 s and a few guesses; at 1 about 14 LED with finer layers of 7 and 3 LED, so the runs are short, the lines stop agreeing with one another and the solver guesses all the time and gives up after 40 s. Turning it starts a new puzzle at once.
// Knob 2: Fill. The share of cells that are filled in the hidden picture: a quarter at 1, a half at 2 (the opening) and three quarters at 3. A quarter leaves long empty stretches and many one-cell runs, three quarters leaves a few thin holes in a filled field. Turning it starts a new puzzle at once.
// Knob 3: Logic. How much the solver can see in one line, in four steps of a quarter turn: at -1 only the overlap of the runs on the part of the line not yet ruled out, at -0.5 that and the glue to an edge or to a cell already filled, at 0 (the opening) the leftmost and rightmost place each run can still take, and at 0.5 and above every way of placing the line's runs, so any cell they all agree on is fixed. The change shows at the next line the solver reads, in the puzzle being solved: weak logic stalls early and guesses and takes back often, strong logic runs through.
// Knob 4: Grid. The size of a cell: 8 LED below -0.4 (8 by 16 cells), 4 LED from there to 0.4, the opening at 0.06 (16 by 32 cells), 2 LED above 0.4 (32 by 64 cells). It snaps, and turning it starts a new puzzle at once. A line holds at most 64 cells. The 8 and the 4 LED cells are set apart by a dark LED between them.
//
// The picture. A cell is one of three things. Unknown, a dim violet-grey fog with a faint diagonal weave that breathes, a drifting cloud of brighter and darker patches, and a lean in colour of its own for every puzzle. Filled, coral where a row's logic fixed it and teal where a column's did, so the picture shows where the two lines of reasoning parted. Empty, deep navy, a little warmer where a row fixed it and cooler where a column did. The line being read is a bright band that fades behind it. A cell fixed by a guess that was refuted is amber. Cells fixed under a guess that has not been decided yet are pale gold on a violet ground, and when the guess breaks a line they flash red and go back to fog. No clue is drawn, only what the clues let the solver fix.
//
// The solver. One line takes 40 to 80 ms, whatever the knobs, and the sweep goes down the rows and then across the columns, skipping lines that have not changed since they were last read. When nothing is left to read and cells are unknown it takes the unknown cell with the most known neighbours, assumes it filled or empty, and reads on under that assumption (pale cells). A line that no placement can satisfy is a contradiction: the pale cells flash red, go back to fog, and the cell takes the other value for good. Where the guess is only inconclusive it is taken back too, and after five of those in a row the solver keeps the guess, because a picture with more than one answer can be settled no other way. From the third step of Logic a guess may carry a second guess inside it. A puzzle that has made no sure progress in 40 s, or that is still open after 100 s, shows its hidden picture as it is and goes on. A solved picture stays for 3 s, then the next puzzle starts under it and the picture breaks into that puzzle's fog, cell by cell, over 1.8 s; the next hidden picture is drawn from another place in the noise.
//
// The device twin, line-logic.h, draws the same frames: the line solver, the noise and the clocks are integer arithmetic, every random number is one 32-bit draw (a seed and an angle for each picture, two for each guess), and a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const MAX_CELLS = 2048;
const SHOW_US = 3000000;
const DISSOLVE_US = 1800000;
const FLASH_US = 420000;
const QUIET_US = 240000;
const STALL_US = 40000000;
const LIFE_US = 100000000;
const PREROLL_US = 4000000;
const AGE_US = 31250;
const GUESS_AFTER = 5;
const SOLVE = 0, FLASH = 1, SHOW = 2;
const BY_ROW = 1, BY_COL = 2, BY_GUESS = 3, BY_REVEAL = 4;

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// how a new cell's flash and a scanned line's band fade, 32 steps of 31.25 ms
const FLASHT = new Uint8Array(32);
const BANDT = new Uint8Array(32);
for (let i = 0; i < 32; i++) {
  FLASHT[i] = ((32 - i) * (32 - i) * 255) >> 10;
  BANDT[i] = i < 12 ? ((12 - i) * (12 - i) * 255) / 144 | 0 : 0;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash32(x) {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}
const lattice = (ix, iy, seed) => hash32((Math.imul(ix, 0x9e3779b1) + Math.imul(iy, 0x85ebca77) + seed) | 0) >>> 16;

// value noise, 16 bits out, lattice units in Q8
function vnoise(X, Y, seed) {
  const ix = X >> 8, iy = Y >> 8, fx = X & 255, fy = Y & 255;
  const sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = lattice(ix, iy, seed), b = lattice(ix + 1, iy, seed), c = lattice(ix, iy + 1, seed), d = lattice(ix + 1, iy + 1, seed);
  const top = a + (((b - a) * sx) >> 8), bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

// ---------------------------------------------------------------------------
// one line. KN holds what the grid knows (0 unknown, 1 filled, 2 empty), CL the
// runs, OUT what the solver fixed that was unknown. The line is at most 64 cells
// and at most 32 runs.
const KN = new Uint8Array(64);
const OUT = new Uint8Array(64);
const CL = new Uint8Array(32);
const PF = new Int16Array(66); // filled cells in [0, i)
const PE = new Int16Array(66); // empty cells in [0, i)
const LF = new Int16Array(66); // just after the last filled cell in [0, i)
const FF = new Int16Array(66); // first filled cell at or after i
const DIFF = new Int16Array(66);
const LEFT = new Int16Array(32);
const RIGHT = new Int16Array(32);
const GG = new Uint8Array(33 * 66); // runs 0..j-1 fit in [0, i)
const HH = new Uint8Array(33 * 66); // runs j.. fit in [i, n)
let conflict = 0;
let changes = 0;

function fix(i, v) {
  const o = KN[i];
  if (o === 0) {
    KN[i] = v;
    OUT[i] = v;
    changes++;
  } else if (o !== v) conflict = 1;
}

// the least that needs no look at neighbours: counts, and the overlap of the runs on the part of the line not ruled out
function rulesBasic(n, k) {
  let sum = 0, filled = 0, open = 0;
  for (let j = 0; j < k; j++) sum += CL[j];
  for (let i = 0; i < n; i++) {
    if (KN[i] === 1) filled++;
    else if (KN[i] === 0) open++;
  }
  if (filled > sum || filled + open < sum) {
    conflict = 1;
    return;
  }
  if (filled === sum) {
    for (let i = 0; i < n; i++) if (KN[i] === 0) fix(i, 2);
    return;
  }
  if (filled + open === sum) {
    for (let i = 0; i < n; i++) if (KN[i] === 0) fix(i, 1);
    return;
  }
  let a = 0, b = n - 1;
  while (a < n && KN[a] === 2) a++;
  while (b >= 0 && KN[b] === 2) b--;
  const need = sum + k - 1, len = b - a + 1;
  if (len < need) {
    conflict = 1;
    return;
  }
  const slack = len - need;
  let pos = a;
  for (let j = 0; j < k; j++) {
    const L = CL[j];
    for (let i = pos + slack; i < pos + L; i++) fix(i, 1);
    if (slack === 0 && j < k - 1) fix(pos + L, 2);
    pos += L + 1;
  }
}

// glue to the ends, runs that are complete, gaps too short for any run
function rulesGlue(n, k) {
  if (k === 0) return;
  let a = 0, b = n - 1;
  while (a < n && KN[a] === 2) a++;
  while (b >= 0 && KN[b] === 2) b--;
  if (a > b) return;
  // the first filled cell inside the first run's reach belongs to it
  let p = a;
  while (p <= b && KN[p] !== 1) p++;
  if (p <= b && p < a + CL[0]) {
    if (a + CL[0] > n) conflict = 1;
    else {
      for (let i = p; i < a + CL[0]; i++) fix(i, 1);
      if (p === a && a + CL[0] < n) fix(a + CL[0], 2);
    }
  }
  const last = CL[k - 1];
  p = b;
  while (p >= a && KN[p] !== 1) p--;
  if (p >= a && p > b - last) {
    if (b - last + 1 < 0) conflict = 1;
    else {
      for (let i = b - last + 1; i <= p; i++) fix(i, 1);
      if (p === b && b - last >= 0) fix(b - last, 2);
    }
  }
  let big = 0, small = 99;
  for (let j = 0; j < k; j++) {
    if (CL[j] > big) big = CL[j];
    if (CL[j] < small) small = CL[j];
  }
  // a run of filled cells as long as the longest run is that run
  for (let i = 0; i < n; ) {
    if (KN[i] !== 1) {
      i++;
      continue;
    }
    let e = i;
    while (e < n && KN[e] === 1) e++;
    if (e - i > big) conflict = 1;
    else if (e - i === big) {
      if (i > 0) fix(i - 1, 2);
      if (e < n) fix(e, 2);
    }
    i = e;
  }
  // a stretch of cells not ruled out that is shorter than the shortest run is empty
  for (let i = 0; i < n; ) {
    if (KN[i] === 2) {
      i++;
      continue;
    }
    let e = i;
    while (e < n && KN[e] !== 2) e++;
    if (e - i < small) for (let c = i; c < e; c++) fix(c, 2);
    i = e;
  }
}

function fitsAt(L, s, n) {
  return s >= 0 && s + L <= n && PE[s + L] - PE[s] === 0 && (s === 0 || KN[s - 1] !== 1) && (s + L === n || KN[s + L] !== 1);
}

// the leftmost and the rightmost place each run can take given the empty cells, and the overlap between the two
function rulesGreedy(n, k) {
  if (k === 0) return;
  PE[0] = 0;
  for (let i = 0; i < n; i++) PE[i + 1] = PE[i] + (KN[i] === 2 ? 1 : 0);
  let pos = 0;
  for (let j = 0; j < k; j++) {
    const L = CL[j];
    let s = pos;
    while (s + L <= n && !fitsAt(L, s, n)) s++;
    if (s + L > n) {
      conflict = 1;
      return;
    }
    LEFT[j] = s;
    pos = s + L + 1;
  }
  let end = n;
  for (let j = k - 1; j >= 0; j--) {
    const L = CL[j];
    let s = end - L;
    while (s >= 0 && !fitsAt(L, s, n)) s--;
    if (s < 0) {
      conflict = 1;
      return;
    }
    RIGHT[j] = s;
    end = s - 1;
  }
  for (let i = 0; i <= n; i++) DIFF[i] = 0;
  for (let j = 0; j < k; j++) {
    const L = CL[j];
    if (LEFT[j] > RIGHT[j]) {
      conflict = 1;
      return;
    }
    for (let i = RIGHT[j]; i < LEFT[j] + L; i++) fix(i, 1);
    DIFF[LEFT[j]]++;
    DIFF[RIGHT[j] + L]--;
  }
  let run = 0;
  for (let i = 0; i < n; i++) {
    run += DIFF[i];
    if (run === 0) fix(i, 2);
  }
}

// every way of placing the runs: forward and backward tables of what fits, then what all the placements agree on
function rulesWhole(n, k) {
  PF[0] = 0;
  PE[0] = 0;
  LF[0] = 0;
  for (let i = 0; i < n; i++) {
    PF[i + 1] = PF[i] + (KN[i] === 1 ? 1 : 0);
    PE[i + 1] = PE[i] + (KN[i] === 2 ? 1 : 0);
    LF[i + 1] = KN[i] === 1 ? i + 1 : LF[i];
  }
  FF[n] = n;
  for (let i = n - 1; i >= 0; i--) FF[i] = KN[i] === 1 ? i : FF[i + 1];
  const S = n + 1;
  for (let i = 0; i <= n; i++) GG[i] = PF[i] === 0 ? 1 : 0;
  for (let j = 0; j < k; j++) {
    const L = CL[j];
    let emax = -1;
    for (let i = 0; i <= n; i++) {
      const s = i - L;
      if (s >= 0 && fitsAt(L, s, n) && (j === 0 ? PF[s] === 0 : s >= 1 && GG[j * S + s - 1] === 1)) emax = i;
      GG[(j + 1) * S + i] = emax >= 0 && emax >= LF[i] ? 1 : 0;
    }
  }
  if (GG[k * S + n] === 0) {
    conflict = 1;
    return;
  }
  for (let i = 0; i <= n; i++) HH[k * S + i] = PF[n] - PF[i] === 0 ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const L = CL[j];
    let smin = n + 1;
    for (let i = n; i >= 0; i--) {
      if (i + L <= n && fitsAt(L, i, n) && (j === k - 1 ? PF[n] - PF[i + L] === 0 : i + L + 1 <= n && HH[(j + 1) * S + i + L + 1] === 1)) smin = i;
      HH[j * S + i] = smin <= n && smin <= FF[i] ? 1 : 0;
    }
  }
  for (let i = 0; i <= n; i++) DIFF[i] = 0;
  for (let j = 0; j < k; j++) {
    const L = CL[j];
    for (let s = 0; s + L <= n; s++) {
      if (!fitsAt(L, s, n)) continue;
      if (!(j === 0 ? PF[s] === 0 : s >= 1 && GG[j * S + s - 1] === 1)) continue;
      if (!(j === k - 1 ? PF[n] - PF[s + L] === 0 : s + L + 1 <= n && HH[(j + 1) * S + s + L + 1] === 1)) continue;
      DIFF[s]++;
      DIFF[s + L]--;
    }
  }
  let run = 0;
  for (let i = 0; i < n; i++) {
    run += DIFF[i];
    if (KN[i] !== 0) continue;
    if (run === 0) {
      fix(i, 2);
      continue;
    }
    let canEmpty = 0;
    for (let j = 0; j <= k && !canEmpty; j++) if (GG[j * S + i] === 1 && HH[j * S + i + 1] === 1) canEmpty = 1;
    if (!canEmpty) fix(i, 1);
  }
}

// fixes what the tier can in one line; returns 1 if the line cannot be satisfied
function solveLine(n, k, tier) {
  for (let i = 0; i < n; i++) OUT[i] = 0;
  conflict = 0;
  if (tier >= 3) {
    rulesWhole(n, k);
    return conflict;
  }
  for (let iter = 0; iter < 8; iter++) {
    changes = 0;
    rulesBasic(n, k);
    if (!conflict && tier >= 1) rulesGlue(n, k);
    if (!conflict && tier >= 2) rulesGreedy(n, k);
    if (conflict || changes === 0) break;
  }
  return conflict;
}

// ---------------------------------------------------------------------------
function newState() {
  return {
    sh: 3, logC: 3, C: 8, R: 16, N: 128,
    gridKey: -1, fuzzQ: -1, fillQ: -1, tier: -1, first: 1,
    // bits 0-1 what the cell is (0 unknown, 1 filled, 2 empty), 2-4 who fixed it, 5-6 how deep a guess it was fixed under, 7 the hidden picture
    cell: new Uint8Array(MAX_CELLS),
    tried: new Uint8Array(MAX_CELLS),
    age: new Uint8Array(MAX_CELLS),
    // the noise while a picture is drawn, then the cells fixed under a guess
    scratch: new Uint16Array(MAX_CELLS),
    clueData: new Uint8Array(MAX_CELLS),
    clueOff: new Uint16Array(96), clueLen: new Uint8Array(96),
    dirty: new Uint8Array(96), scan: new Uint8Array(96),
    cur: -1, unk: 0, depth: 0, logLen: 0,
    mark: new Int32Array(3), tc: new Int32Array(3), tv: new Int32Array(3),
    fruit: 0, try2: 0, triedStale: 0, quiet: 0,
    mode: SOLVE, hold: 0, acc: 0, lineUs: 60000, steps: 0, noProg: 0, life: 0, ageAcc: 0, flashLine: -1, seed: 0,
    // the picture that is breaking into fog while the next puzzle already runs under it
    ghost: new Uint8Array(MAX_CELLS), ghostHold: 0, ghostSeed: 0,
    // this puzzle's fog: two waves of its own, and a tint
    fa1: 70, fb1: 40, fp1: 0, fa2: 70, fb2: 40, fp2: 0, ftr: 0, ftb: 0, fbr: 0, puzzleNo: -1, fogSeed: 0,
    // 32-bit clocks
    oF1: 0x2545f491, oF2: 0x4f6cdd1d, oH: 0, oD: 0x1b873593, oB: 0,
  };
}

function nextLineUs(st) {
  st.steps = (st.steps + 1) | 0;
  return 40000 + ((hash32(Math.imul(st.steps, 0x9e3779b1) + st.seed) >>> 8) % 40001);
}

function lineBase(st, L) {
  return L < st.R ? L * st.C : L - st.R;
}
const lineStride = (st, L) => (L < st.R ? 1 : st.C);
const lineLen = (st, L) => (L < st.R ? st.C : st.R);

// who: BY_ROW, BY_COL, BY_GUESS or BY_REVEAL; level 0 is fixed for good, 1 and 2 under a guess
function setCell(st, idx, v, by, level, from) {
  st.cell[idx] = (st.cell[idx] & 0x80) | v | (by << 2) | (level << 5);
  st.age[idx] = 0;
  st.unk--;
  if (level) st.scratch[st.logLen++] = idx;
  else {
    st.noProg = 0;
    st.triedStale = 1;
  }
  const row = idx >> st.logC, col = idx & (st.C - 1);
  if (row !== from) st.dirty[row] = 1;
  if (st.R + col !== from) st.dirty[st.R + col] = 1;
}

// the fog of a puzzle: where its two waves of brightness run, and how it leans in colour
// the colour it leans in and its brightness walk a low-discrepancy sequence of the puzzle's number, so no two puzzles near one another share a fog
function setFog(st, seed, no) {
  st.fogSeed = seed;
  const h1 = hash32(seed), h2 = hash32(seed ^ 0x9e3779b9);
  st.fa1 = 56 + (h1 & 63);
  st.fb1 = (24 + ((h1 >>> 6) & 63)) * (h1 & 0x1000 ? -1 : 1);
  st.fp1 = (h1 >>> 13) & 1023;
  st.fa2 = 56 + (h2 & 63);
  st.fb2 = (24 + ((h2 >>> 6) & 63)) * (h2 & 0x1000 ? -1 : 1);
  st.fp2 = (h2 >>> 13) & 1023;
  st.ftr = (((32768 + Math.imul(no, 51685)) & 0xffff) * 56 >> 16) - 28;
  st.ftb = (((32768 + Math.imul(no, 32579)) & 0xffff) * 56 >> 16) - 28;
  st.fbr = (((32768 + Math.imul(no, 42367)) & 0xffff) * 96 >> 16) - 48;
}

function newPuzzle(st) {
  const sh = st.sh, C = 64 >> sh, R = 128 >> sh, N = C * R;
  st.C = C;
  st.R = R;
  st.N = N;
  st.logC = 6 - sh;
  const seed = rnd32();
  const ang = rnd32() & 1023;
  st.seed = seed;
  st.puzzleNo++;
  setFog(st, seed, st.puzzleNo);
  // where this picture is drawn from: the noise is rotated, scaled by Fuzz, and read from a place that drifts
  const fq = st.fuzzQ + ((st.fuzzQ * (48 - st.fuzzQ)) / 96 | 0);
  const dq = 48 - fq;
  const feature = 14 + ((30 * dq * dq) / 2304 | 0);
  const recip = ((256 * 4096) / feature) | 0;
  const w2 = (fq * 96) / 48 | 0;
  const w3 = fq > 24 ? ((fq - 24) * 48) / 24 | 0 : 0;
  const w1 = 256 - w2 - w3;
  const ca = SIN[(ang + 256) & 1023], sa = SIN[ang];
  const dx = st.oD >>> 14, dy = (st.oD >>> 3) & 0x3ffff;
  const half = 1 << (sh - 1);
  for (let cy = 0; cy < R; cy++) {
    for (let cx = 0; cx < C; cx++) {
      const px = (cx << sh) + half - 32, py = (cy << sh) + half - 64;
      const u = (px * ca + py * sa) >> 14, v = (py * ca - px * sa) >> 14;
      const X = ((u * recip) >> 12) + dx, Y = ((v * recip * 5) >> 14) + dy;
      let n = vnoise(X, Y, seed) * w1;
      if (w2) n += vnoise(2 * X + 0x3d00, 2 * Y + 0x1b00, seed ^ 0x5bd1e995) * w2;
      if (w3) n += vnoise(4 * X + 0x7a00, 4 * Y + 0x4c00, seed ^ 0x1b873593) * w3;
      st.scratch[cy * C + cx] = n >> 8;
    }
  }
  // the threshold that fills the share asked for
  const want = ((N * (24 + st.fillQ)) / 96) | 0;
  let lo = 0, hi = 65535;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    let count = 0;
    for (let i = 0; i < N; i++) if (st.scratch[i] >= mid) count++;
    if (count >= want) lo = mid;
    else hi = mid - 1;
  }
  for (let i = 0; i < N; i++) {
    st.cell[i] = st.scratch[i] >= lo ? 0x80 : 0;
    st.tried[i] = 0;
    st.age[i] = 255;
  }
  // the runs of every row, then of every column
  let off = 0;
  for (let L = 0; L < R + C; L++) {
    const n = lineLen(st, L), base = lineBase(st, L), stride = lineStride(st, L);
    st.clueOff[L] = off;
    let run = 0, count = 0;
    for (let p = 0; p < n; p++) {
      if (st.cell[base + p * stride] & 0x80) run++;
      else if (run) {
        st.clueData[off + count++] = run;
        run = 0;
      }
    }
    if (run) st.clueData[off + count++] = run;
    st.clueLen[L] = count;
    off += count;
    st.dirty[L] = 1;
    st.scan[L] = 255;
  }
  st.cur = -1;
  st.unk = N;
  st.depth = 0;
  st.logLen = 0;
  st.fruit = 0;
  st.try2 = 0;
  st.triedStale = 0;
  st.mode = SOLVE;
  st.hold = 0;
  st.acc = 0;
  st.noProg = 0;
  st.life = 0;
  st.flashLine = -1;
  st.quiet = 0;
}

// ---------------------------------------------------------------------------
// the guess
function pickCandidate(st, useTried) {
  const N = st.N, C = st.C, logC = st.logC;
  const start = Math.floor((rnd32() * N) / 4294967296);
  const bit = rnd32() >>> 31;
  let best = -1, bestScore = -1;
  for (let i = 0; i < N; i++) {
    let c = start + i;
    if (c >= N) c -= N;
    if ((st.cell[c] & 3) !== 0) continue;
    let v = bit + 1;
    if (useTried) {
      if (st.tried[c] & v) v = 3 - v;
      if (st.tried[c] & v) continue;
    }
    const cx = c & (C - 1), cy = c >> logC;
    let score = 0;
    if (cx > 0 && (st.cell[c - 1] & 3)) score++;
    if (cx < C - 1 && (st.cell[c + 1] & 3)) score++;
    if (cy > 0 && (st.cell[c - C] & 3)) score++;
    if (cy < st.R - 1 && (st.cell[c + C] & 3)) score++;
    if (score > bestScore) {
      bestScore = score;
      best = c * 4 + v;
    }
  }
  return best;
}

function startTrial(st, depth, c, v) {
  st.depth = depth;
  st.mark[depth] = st.logLen;
  st.tc[depth] = c;
  st.tv[depth] = v;
  setCell(st, c, v, BY_GUESS, depth, -1);
}

function rollback(st, depth) {
  for (let i = st.logLen - 1; i >= st.mark[depth]; i--) {
    const idx = st.scratch[i];
    st.cell[idx] &= 0x80;
    st.age[idx] = 0;
    st.unk++;
  }
  st.logLen = st.mark[depth];
}

function clearDirty(st) {
  for (let L = 0; L < st.R + st.C; L++) st.dirty[L] = 0;
}

function verify(st) {
  for (let L = 0; L < st.R + st.C; L++) {
    const n = lineLen(st, L), base = lineBase(st, L), stride = lineStride(st, L), off = st.clueOff[L], k = st.clueLen[L];
    let run = 0, count = 0;
    for (let p = 0; p <= n; p++) {
      if (p < n && (st.cell[base + p * stride] & 3) === 1) run++;
      else if (run) {
        if (count >= k || st.clueData[off + count] !== run) return false;
        count++;
        run = 0;
      }
    }
    if (count !== k) return false;
  }
  return true;
}

function reveal(st) {
  if (st.logLen) {
    st.depth = Math.max(st.depth, 1);
    rollback(st, 1);
  }
  st.depth = 0;
  for (let c = 0; c < st.N; c++)
    if ((st.cell[c] & 3) === 0) {
      st.cell[c] = (st.cell[c] & 0x80) | ((st.cell[c] & 0x80) ? 1 : 2) | (BY_REVEAL << 2);
      st.age[c] = 0;
    }
  st.unk = 0;
  st.mode = SHOW;
  st.hold = SHOW_US;
}

function finish(st) {
  if (verify(st)) {
    for (let i = 0; i < st.logLen; i++) {
      st.cell[st.scratch[i]] &= 0x9f;
      st.age[st.scratch[i]] = 0;
    }
    st.logLen = 0;
    st.depth = 0;
    st.mode = SHOW;
    st.hold = SHOW_US;
  } else contradict(st, -1);
}

function contradict(st, L) {
  if (st.depth === 0) {
    reveal(st);
    return;
  }
  st.mode = FLASH;
  st.hold = FLASH_US;
  st.flashLine = L;
}

// the flash is over: take the guess back and keep what its failure proves
function afterFlash(st) {
  if (st.quiet) {
    st.quiet = 0;
    st.mode = SOLVE;
    settle(st);
    return;
  }
  const d = st.depth;
  const c = st.tc[d], v = 3 - st.tv[d];
  rollback(st, d);
  st.depth = d - 1;
  clearDirty(st);
  st.flashLine = -1;
  st.mode = SOLVE;
  if (d === 1) {
    st.fruit = 0;
    st.try2 = 0;
    setCell(st, c, v, BY_GUESS, 0, -1);
  } else setCell(st, c, v, BY_GUESS, 1, -1);
}

function stalled(st) {
  const d = st.depth;
  if (d === 0) {
    if (st.triedStale) {
      for (let i = 0; i < st.N; i++) st.tried[i] = 0;
      st.triedStale = 0;
    }
    let pick = pickCandidate(st, 1);
    if (pick < 0) {
      for (let i = 0; i < st.N; i++) st.tried[i] = 0;
      pick = pickCandidate(st, 1);
      if (pick < 0) return;
    }
    st.try2 = 0;
    startTrial(st, 1, pick >> 2, pick & 3);
    return;
  }
  if (d === 1 && st.tier >= 2 && st.try2 < 2) {
    const pick = pickCandidate(st, 0);
    if (pick >= 0) {
      st.try2++;
      startTrial(st, 2, pick >> 2, pick & 3);
      return;
    }
  }
  // the guess has gone as far as the lines take it and broken nothing: it stays on show a moment
  st.quiet = 1;
  st.mode = FLASH;
  st.hold = QUIET_US;
  st.flashLine = -1;
}

// what becomes of a guess that decided nothing
function settle(st) {
  if (st.depth === 2) {
    rollback(st, 2);
    st.depth = 1;
    return;
  }
  st.fruit++;
  if (st.fruit >= GUESS_AFTER) {
    for (let i = 0; i < st.logLen; i++) {
      st.cell[st.scratch[i]] &= 0x9f;
      st.age[st.scratch[i]] = 0;
    }
    st.logLen = 0;
    st.depth = 0;
    st.fruit = 0;
    st.triedStale = 1;
    return;
  }
  st.tried[st.tc[1]] |= st.tv[1];
  rollback(st, 1);
  st.depth = 0;
}

function nextDirty(st) {
  const T = st.R + st.C;
  for (let i = 1; i <= T; i++) {
    const L = (st.cur + i + T) % T;
    if (st.dirty[L]) return L;
  }
  return -1;
}

// one line's worth of the solver
function step(st) {
  const L = nextDirty(st);
  if (L >= 0) {
    st.dirty[L] = 0;
    st.cur = L;
    st.scan[L] = 0;
    const n = lineLen(st, L), base = lineBase(st, L), stride = lineStride(st, L), k = st.clueLen[L], off = st.clueOff[L];
    for (let p = 0; p < n; p++) KN[p] = st.cell[base + p * stride] & 3;
    for (let j = 0; j < k; j++) CL[j] = st.clueData[off + j];
    if (solveLine(n, k, st.tier)) {
      contradict(st, L);
      return;
    }
    const by = L < st.R ? BY_ROW : BY_COL;
    for (let p = 0; p < n; p++) if (OUT[p]) setCell(st, base + p * stride, OUT[p], by, st.depth, L);
    if (st.unk === 0) finish(st);
    return;
  }
  if (st.unk === 0) finish(st);
  else stalled(st);
}

// time passes: the solver, or the picture's holds
function tick(st, us) {
  if (st.ghostHold > 0) st.ghostHold -= us;
  st.ageAcc += us;
  if (st.ageAcc >= AGE_US) {
    const n = (st.ageAcc / AGE_US) | 0;
    st.ageAcc -= n * AGE_US;
    for (let i = 0; i < st.N; i++) st.age[i] = st.age[i] + n > 255 ? 255 : st.age[i] + n;
    for (let L = 0; L < st.R + st.C; L++) st.scan[L] = st.scan[L] + n > 255 ? 255 : st.scan[L] + n;
  }
  if (st.mode === SOLVE) {
    st.noProg += us;
    st.life += us;
    st.acc += us;
    let lines = 0;
    while (st.acc >= st.lineUs && lines < 2 && st.mode === SOLVE) {
      st.acc -= st.lineUs;
      st.lineUs = nextLineUs(st);
      step(st);
      lines++;
    }
    if (st.acc > st.lineUs) st.acc = st.lineUs;
    if (st.mode === SOLVE && (st.noProg > STALL_US || st.life > LIFE_US)) reveal(st);
  } else if (st.mode === FLASH) {
    st.noProg += us;
    st.life += us;
    st.hold -= us;
    if (st.hold <= 0) afterFlash(st);
  } else {
    st.hold -= us;
    if (st.hold <= 0) {
      // the picture breaks into fog over the next puzzle, which starts under it
      for (let i = 0; i < st.N; i++) st.ghost[i] = st.cell[i] & 0x1f;
      st.ghostSeed = st.seed;
      newPuzzle(st);
      st.ghostHold = DISSOLVE_US;
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const fuzz = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const fill = kv[1] < 1 ? 1 : kv[1] > 3 ? 3 : kv[1];
  const logic = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const grid = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const fuzzQ = Math.floor((fuzz + 1) * 24 + 0.5);
  const fillQ = Math.floor((fill - 1) * 24 + 0.5);
  const sh = grid < -0.4 ? 3 : grid > 0.4 ? 1 : 2;
  let tier = Math.floor((logic + 1) * 2 + 0.001);
  tier = tier > 3 ? 3 : tier < 0 ? 0 : tier;
  const first = st.first;
  if (tier !== st.tier) {
    st.tier = tier;
    for (let L = 0; L < st.R + st.C; L++) st.dirty[L] = 1;
    st.fruit = 0;
  }
  if (first || sh !== st.sh || fuzzQ !== st.fuzzQ || fillQ !== st.fillQ) {
    st.sh = sh;
    st.fuzzQ = fuzzQ;
    st.fillQ = fillQ;
    st.first = 0;
    st.ghostHold = 0;
    newPuzzle(st);
    // the first picture opens part way through, so the sweeps are already woven
    if (first) for (let t = 0; t < PREROLL_US; t += 20000) tick(st, 20000);
  }

  const us = Math.round(dt * 1e6);
  st.oF1 = (st.oF1 + Math.imul(us, 29)) >>> 0;
  st.oF2 = (st.oF2 + Math.imul(us, 19)) >>> 0;
  st.oB = (st.oB + Math.imul(us, 613)) >>> 0;
  st.oH = (st.oH + Math.imul(us, 5)) >>> 0;
  st.oD = (st.oD + Math.imul(us, 3)) >>> 0;
  tick(st, us);
}

// ---------------------------------------------------------------------------
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// colours: fog, then filled and empty by who fixed the cell
const FOG = [80, 72, 108];
const FILL = [[0, 0, 0], [255, 100, 78], [0, 206, 188], [255, 190, 40], [214, 204, 255]];
const EMPTY = [[0, 0, 0], [26, 8, 52], [6, 22, 60], [30, 16, 44], [14, 12, 58]];
const TENT_FILL = [255, 226, 150];
const TENT_EMPTY = [58, 34, 124];
const RED = [255, 34, 54];
const BAND = [64, 58, 84];
const HATCH = [-1, 0, 1, 0];

export function draw(display, params) {
  if (!params.st || !params.st.cell) update(0, null, params);
  const st = params.st;
  const sh = st.sh, C = st.C, R = st.R, N = st.N, m = (1 << sh) - 1, logC = st.logC;
  const gap = sh >= 2;
  const f1 = st.oF1 >>> 22, f2 = st.oF2 >>> 22, f3 = st.oD >>> 22, f4 = st.oB >>> 22;
  const hp = st.oH >>> 24;
  const showing = st.mode === SHOW;
  const flashing = st.mode === FLASH && !st.quiet;
  const gh = st.ghostHold > 0;
  const elapsed = DISSOLVE_US - st.ghostHold;
  const cr = st.cr || (st.cr = new Uint8Array(MAX_CELLS)), cg = st.cg || (st.cg = new Uint8Array(MAX_CELLS)), cb = st.cb || (st.cb = new Uint8Array(MAX_CELLS));
  const cfx = st.cfx || (st.cfx = new Uint8Array(MAX_CELLS));
  const pulse = (SIN[(f3 * 4) & 1023] + 16384) >> 8; // 0..128

  for (let cy = 0; cy < R; cy++) {
    const rb = BANDT[st.scan[cy] > 31 ? 31 : st.scan[cy]];
    for (let cx = 0; cx < C; cx++) {
      const c = cy * C + cx;
      const e = st.cell[c];
      const state = e & 3, by = (e >> 2) & 7, lv = (e >> 5) & 3;
      const age = st.age[c];
      let cbn = BANDT[st.scan[R + cx] > 31 ? 31 : st.scan[R + cx]];
      let band = rb > cbn ? rb + (cbn >> 1) : cbn + (rb >> 1);
      if (band > 255) band = 255;
      // fog, breathing: a slow drifting cloud and a phase of each cell's own
      const breath = SIN[(c * 37 + f4) & 1023];
      const cloud = (SIN[(cx * st.fa1 + cy * st.fb1 + f1 + st.fp1) & 1023] + SIN[(cy * st.fa2 + cx * st.fb2 + f2 + st.fp2) & 1023]) >> 9;
      const mottle = (hash32(Math.imul(c, 0x9e3779b1) + st.fogSeed) >>> 27) * 2 - 31;
      const fm = 190 + st.fbr + cloud + mottle + (breath >> 11);
      const fgr = ((FOG[0] * fm) >> 8) + st.ftr, fgg = (FOG[1] * fm) >> 8, fgb = ((FOG[2] * fm) >> 8) + st.ftb;
      let r, g, b, amp = 0;
      if (state === 0) {
        r = fgr;
        g = fgg;
        b = fgb;
        amp = (breath + 16384) >> 11;
        amp = amp > 15 ? 15 : amp;
      } else if (lv) {
        const base = state === 1 ? TENT_FILL : TENT_EMPTY;
        const breathe = 192 + (pulse >> 1);
        r = (base[0] * breathe) >> 8;
        g = (base[1] * breathe) >> 8;
        b = (base[2] * breathe) >> 8;
        if (by === BY_GUESS && c === st.tc[lv]) {
          r = 255;
          g = 255;
          b = 255;
        }
        if (flashing) {
          const q = (hashFlash(st.hold) * 3) >> 2;
          r += ((RED[0] - r) * q) >> 8;
          g += ((RED[1] - g) * q) >> 8;
          b += ((RED[2] - b) * q) >> 8;
        }
      } else {
        const base = state === 1 ? FILL[by] : EMPTY[by];
        r = base[0];
        g = base[1];
        b = base[2];
        const f = age < 32 ? FLASHT[age] : 0;
        if (f) {
          const k = state === 1 ? 190 : 90;
          r += ((255 - r) * f * k) >> 16;
          g += ((255 - g) * f * k) >> 16;
          b += ((255 - b) * f * k) >> 16;
        }
        if (showing && state === 1) {
          const w = (SIN[(cx * 41 + cy * 23 + f3 * 3) & 1023] + 16384) >> 10; // 0..32
          r += ((255 - r) * w) >> 7;
          g += ((255 - g) * w) >> 7;
          b += ((255 - b) * w) >> 7;
        }
      }
      let bandMix = band;
      if (gh) {
        // the picture that just ended breaks into what the next puzzle looks like so far, cell by cell
        const ge = st.ghost[c];
        const delay = ((hash32(c + st.ghostSeed) >>> 22) * 1080000) >> 10;
        let p = ((elapsed - delay) * 255) / 720000 | 0;
        p = p < 0 ? 0 : p > 255 ? 255 : p;
        if (p < 255) {
          const gs = ge & 3, gb = (ge >> 2) & 7;
          let gr, gg, gbl;
          if (gs === 1) {
            const w = (SIN[(cx * 41 + cy * 23 + f3 * 3) & 1023] + 16384) >> 10;
            gr = FILL[gb][0] + (((255 - FILL[gb][0]) * w) >> 7);
            gg = FILL[gb][1] + (((255 - FILL[gb][1]) * w) >> 7);
            gbl = FILL[gb][2] + (((255 - FILL[gb][2]) * w) >> 7);
          } else {
            gr = EMPTY[gb][0];
            gg = EMPTY[gb][1];
            gbl = EMPTY[gb][2];
          }
          r = gr + (((r - gr) * p) >> 8);
          g = gg + (((g - gg) * p) >> 8);
          b = gbl + (((b - gbl) * p) >> 8);
          bandMix = (bandMix * p) >> 8;
          const tri = (p < 128 ? p : 255 - p) >> 3;
          if (tri > amp) amp = tri > 15 ? 15 : tri;
        }
      }
      if (st.mode === FLASH && st.flashLine >= 0 && (cy === st.flashLine || cx === st.flashLine - R)) {
        r += ((RED[0] - r) * 160) >> 8;
        g += ((RED[1] - g) * 160) >> 8;
        b += ((RED[2] - b) * 160) >> 8;
        bandMix = 0;
      }
      if (showing) bandMix = 0;
      r = c8(r + ((BAND[0] * bandMix) >> 8));
      g = c8(g + ((BAND[1] * bandMix) >> 8));
      b = c8(b + ((BAND[2] * bandMix) >> 8));
      cr[c] = r;
      cg[c] = g;
      cb[c] = b;
      cfx[c] = amp | ((bandMix >> 4) << 4);
    }
  }

  for (let y = 0; y < H; y++) {
    const cy = y >> sh, ly = y & m;
    for (let x = 0; x < W; x++) {
      const c = (cy << logC) + (x >> sh);
      const fx = cfx[c];
      if (gap && ((x & m) === m || ly === m)) {
        const bn = fx >> 4;
        display.setPixel(x, y, c8(3 + ((BAND[0] * bn) >> 7)), c8(4 + ((BAND[1] * bn) >> 7)), c8(14 + ((BAND[2] * bn) >> 7)));
        continue;
      }
      let r = cr[c], g = cg[c], b = cb[c];
      const amp = fx & 15;
      if (amp) {
        const t = HATCH[((x + y + hp) >> 1) & 3] * amp;
        r += (t * (r >> 3)) >> 4;
        g += (t * (g >> 3)) >> 4;
        b += (t * (b >> 3)) >> 4;
      }
      display.setPixel(x, y, c8(r), c8(g), c8(b));
    }
  }
}

// how red the guess's cells are while the flash holds: two quick pulses
function hashFlash(hold) {
  const t = FLASH_US - hold;
  const ph = (t * 1024 / 210000 | 0) & 1023;
  return (SIN[(ph + 768) & 1023] + 16384) >> 7;
}
