// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Line Logic
// Author:  patternflow-lab
// Lineage: the nonogram, also Picross and Paint by Numbers (Non Ishida, 1987, and Tetsuya Nishio, 1988, years from memory); line solving by overlap and by a dynamic programme over one line, with guess and take back where it stalls; the hidden pictures (integer value noise cut at a threshold), the drawing and the sweep original, pattern round 335
// Twin:    incoming/pattern-study/patterns/line-logic.js (the JavaScript is the source of truth)
//
// The device's copy of Line Logic, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The solver is integer arithmetic on bytes. One line is read at most
// every 40 ms and a read is at most about 4000 steps (the dynamic programme
// over 32 runs of a 64-cell line), so a frame reads one line, two at the most,
// and sweeps nothing else. The hidden picture is drawn once a puzzle, from
// integer value noise, 2048 cells at the finest grid. A frame turns the cells
// into colours (2048 at most, a few table reads each) and then writes the 8192
// LED from them, one cell read and no multiply for most. No libm call runs
// after setup(), nothing is allocated, and the statics come to about 31 KB:
// the cells, the picture that is breaking up, the clues, the line tables and
// a 1024-step sine built in setup().
// The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LineLogic {
const char* NAME = "Line Logic";
const char* const KNOB_LABELS[4] = {"Fuzz", "Fill", "Logic", "Grid"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int MAX_CELLS = 2048;
constexpr int32_t SHOW_US = 3000000;
constexpr int32_t DISSOLVE_US = 1800000;
constexpr int32_t FLASH_US = 420000;
constexpr int32_t QUIET_US = 240000;
constexpr int32_t STALL_US = 40000000;
constexpr int32_t LIFE_US = 100000000;
constexpr int32_t PREROLL_US = 4000000;
constexpr int32_t AGE_US = 31250;
constexpr int GUESS_AFTER = 5;
constexpr int SOLVE = 0, FLASH = 1, SHOW = 2;
constexpr int BY_ROW = 1, BY_COL = 2, BY_GUESS = 3, BY_REVEAL = 4;

// knobs, opening where the Lab opens them
float fuzz = 0.0f;
float fill = 2.0f;
float logic = 0.0f;
float grid = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t FLASHT[32];
uint8_t BANDT[32];

inline uint32_t hash32(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
inline int lattice(int ix, int iy, uint32_t seed) {
  return (int)(hash32((uint32_t)ix * 0x9e3779b1u + (uint32_t)iy * 0x85ebca77u + seed) >> 16);
}

// value noise, 16 bits out, lattice units in Q8
int vnoise(int X, int Y, uint32_t seed) {
  const int ix = X >> 8, iy = Y >> 8, fx = X & 255, fy = Y & 255;
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int a = lattice(ix, iy, seed), b = lattice(ix + 1, iy, seed), c = lattice(ix, iy + 1, seed), d = lattice(ix + 1, iy + 1, seed);
  const int top = a + (((b - a) * sx) >> 8), bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

// ---------------------------------------------------------------------------
// one line. KN holds what the grid knows (0 unknown, 1 filled, 2 empty), CL the
// runs, OUT what the solver fixed that was unknown. A line is at most 64 cells
// and at most 32 runs.
uint8_t KN[64];
uint8_t OUT[64];
uint8_t CL[32];
int16_t PF[66];  // filled cells in [0, i)
int16_t PE[66];  // empty cells in [0, i)
int16_t LF[66];  // just after the last filled cell in [0, i)
int16_t FF[66];  // first filled cell at or after i
int16_t DIFF[66];
int16_t LPOS[32];
int16_t RPOS[32];
uint8_t GG[33 * 66];  // runs 0..j-1 fit in [0, i)
uint8_t HH[33 * 66];  // runs j.. fit in [i, n)
int conflict = 0;
int changes = 0;

inline void fix(int i, int v) {
  const int o = KN[i];
  if (o == 0) {
    KN[i] = (uint8_t)v;
    OUT[i] = (uint8_t)v;
    changes++;
  } else if (o != v) {
    conflict = 1;
  }
}

// the least that needs no look at neighbours: counts, and the overlap of the runs on the part of the line not ruled out
void rulesBasic(int n, int k) {
  int sum = 0, filled = 0, open = 0;
  for (int j = 0; j < k; j++) sum += CL[j];
  for (int i = 0; i < n; i++) {
    if (KN[i] == 1) filled++;
    else if (KN[i] == 0) open++;
  }
  if (filled > sum || filled + open < sum) {
    conflict = 1;
    return;
  }
  if (filled == sum) {
    for (int i = 0; i < n; i++)
      if (KN[i] == 0) fix(i, 2);
    return;
  }
  if (filled + open == sum) {
    for (int i = 0; i < n; i++)
      if (KN[i] == 0) fix(i, 1);
    return;
  }
  int a = 0, b = n - 1;
  while (a < n && KN[a] == 2) a++;
  while (b >= 0 && KN[b] == 2) b--;
  const int need = sum + k - 1, len = b - a + 1;
  if (len < need) {
    conflict = 1;
    return;
  }
  const int slack = len - need;
  int pos = a;
  for (int j = 0; j < k; j++) {
    const int L = CL[j];
    for (int i = pos + slack; i < pos + L; i++) fix(i, 1);
    if (slack == 0 && j < k - 1) fix(pos + L, 2);
    pos += L + 1;
  }
}

// glue to the ends, runs that are complete, gaps too short for any run
void rulesGlue(int n, int k) {
  if (k == 0) return;
  int a = 0, b = n - 1;
  while (a < n && KN[a] == 2) a++;
  while (b >= 0 && KN[b] == 2) b--;
  if (a > b) return;
  // the first filled cell inside the first run's reach belongs to it
  int p = a;
  while (p <= b && KN[p] != 1) p++;
  if (p <= b && p < a + CL[0]) {
    if (a + CL[0] > n) {
      conflict = 1;
    } else {
      for (int i = p; i < a + CL[0]; i++) fix(i, 1);
      if (p == a && a + CL[0] < n) fix(a + CL[0], 2);
    }
  }
  const int last = CL[k - 1];
  p = b;
  while (p >= a && KN[p] != 1) p--;
  if (p >= a && p > b - last) {
    if (b - last + 1 < 0) {
      conflict = 1;
    } else {
      for (int i = b - last + 1; i <= p; i++) fix(i, 1);
      if (p == b && b - last >= 0) fix(b - last, 2);
    }
  }
  int big = 0, small = 99;
  for (int j = 0; j < k; j++) {
    if (CL[j] > big) big = CL[j];
    if (CL[j] < small) small = CL[j];
  }
  // a run of filled cells as long as the longest run is that run
  for (int i = 0; i < n;) {
    if (KN[i] != 1) {
      i++;
      continue;
    }
    int e = i;
    while (e < n && KN[e] == 1) e++;
    if (e - i > big) {
      conflict = 1;
    } else if (e - i == big) {
      if (i > 0) fix(i - 1, 2);
      if (e < n) fix(e, 2);
    }
    i = e;
  }
  // a stretch of cells not ruled out that is shorter than the shortest run is empty
  for (int i = 0; i < n;) {
    if (KN[i] == 2) {
      i++;
      continue;
    }
    int e = i;
    while (e < n && KN[e] != 2) e++;
    if (e - i < small)
      for (int c = i; c < e; c++) fix(c, 2);
    i = e;
  }
}

inline bool fitsAt(int L, int s, int n) {
  return s >= 0 && s + L <= n && PE[s + L] - PE[s] == 0 && (s == 0 || KN[s - 1] != 1) && (s + L == n || KN[s + L] != 1);
}

// the leftmost and the rightmost place each run can take given the empty cells, and the overlap between the two
void rulesGreedy(int n, int k) {
  if (k == 0) return;
  PE[0] = 0;
  for (int i = 0; i < n; i++) PE[i + 1] = PE[i] + (KN[i] == 2 ? 1 : 0);
  int pos = 0;
  for (int j = 0; j < k; j++) {
    const int L = CL[j];
    int s = pos;
    while (s + L <= n && !fitsAt(L, s, n)) s++;
    if (s + L > n) {
      conflict = 1;
      return;
    }
    LPOS[j] = (int16_t)s;
    pos = s + L + 1;
  }
  int end = n;
  for (int j = k - 1; j >= 0; j--) {
    const int L = CL[j];
    int s = end - L;
    while (s >= 0 && !fitsAt(L, s, n)) s--;
    if (s < 0) {
      conflict = 1;
      return;
    }
    RPOS[j] = (int16_t)s;
    end = s - 1;
  }
  for (int i = 0; i <= n; i++) DIFF[i] = 0;
  for (int j = 0; j < k; j++) {
    const int L = CL[j];
    if (LPOS[j] > RPOS[j]) {
      conflict = 1;
      return;
    }
    for (int i = RPOS[j]; i < LPOS[j] + L; i++) fix(i, 1);
    DIFF[LPOS[j]]++;
    DIFF[RPOS[j] + L]--;
  }
  int run = 0;
  for (int i = 0; i < n; i++) {
    run += DIFF[i];
    if (run == 0) fix(i, 2);
  }
}

// every way of placing the runs: forward and backward tables of what fits, then what all the placements agree on
void rulesWhole(int n, int k) {
  PF[0] = 0;
  PE[0] = 0;
  LF[0] = 0;
  for (int i = 0; i < n; i++) {
    PF[i + 1] = PF[i] + (KN[i] == 1 ? 1 : 0);
    PE[i + 1] = PE[i] + (KN[i] == 2 ? 1 : 0);
    LF[i + 1] = KN[i] == 1 ? (int16_t)(i + 1) : LF[i];
  }
  FF[n] = (int16_t)n;
  for (int i = n - 1; i >= 0; i--) FF[i] = KN[i] == 1 ? (int16_t)i : FF[i + 1];
  const int S = n + 1;
  for (int i = 0; i <= n; i++) GG[i] = PF[i] == 0 ? 1 : 0;
  for (int j = 0; j < k; j++) {
    const int L = CL[j];
    int emax = -1;
    for (int i = 0; i <= n; i++) {
      const int s = i - L;
      if (s >= 0 && fitsAt(L, s, n) && (j == 0 ? PF[s] == 0 : (s >= 1 && GG[j * S + s - 1] == 1))) emax = i;
      GG[(j + 1) * S + i] = (emax >= 0 && emax >= LF[i]) ? 1 : 0;
    }
  }
  if (GG[k * S + n] == 0) {
    conflict = 1;
    return;
  }
  for (int i = 0; i <= n; i++) HH[k * S + i] = PF[n] - PF[i] == 0 ? 1 : 0;
  for (int j = k - 1; j >= 0; j--) {
    const int L = CL[j];
    int smin = n + 1;
    for (int i = n; i >= 0; i--) {
      if (i + L <= n && fitsAt(L, i, n) && (j == k - 1 ? PF[n] - PF[i + L] == 0 : (i + L + 1 <= n && HH[(j + 1) * S + i + L + 1] == 1))) smin = i;
      HH[j * S + i] = (smin <= n && smin <= FF[i]) ? 1 : 0;
    }
  }
  for (int i = 0; i <= n; i++) DIFF[i] = 0;
  for (int j = 0; j < k; j++) {
    const int L = CL[j];
    for (int s = 0; s + L <= n; s++) {
      if (!fitsAt(L, s, n)) continue;
      if (!(j == 0 ? PF[s] == 0 : (s >= 1 && GG[j * S + s - 1] == 1))) continue;
      if (!(j == k - 1 ? PF[n] - PF[s + L] == 0 : (s + L + 1 <= n && HH[(j + 1) * S + s + L + 1] == 1))) continue;
      DIFF[s]++;
      DIFF[s + L]--;
    }
  }
  int run = 0;
  for (int i = 0; i < n; i++) {
    run += DIFF[i];
    if (KN[i] != 0) continue;
    if (run == 0) {
      fix(i, 2);
      continue;
    }
    bool canEmpty = false;
    for (int j = 0; j <= k && !canEmpty; j++)
      if (GG[j * S + i] == 1 && HH[j * S + i + 1] == 1) canEmpty = true;
    if (!canEmpty) fix(i, 1);
  }
}

// fixes what the tier can in one line; returns 1 if the line cannot be satisfied
int solveLine(int n, int k, int tier) {
  for (int i = 0; i < n; i++) OUT[i] = 0;
  conflict = 0;
  if (tier >= 3) {
    rulesWhole(n, k);
    return conflict;
  }
  for (int iter = 0; iter < 8; iter++) {
    changes = 0;
    rulesBasic(n, k);
    if (!conflict && tier >= 1) rulesGlue(n, k);
    if (!conflict && tier >= 2) rulesGreedy(n, k);
    if (conflict || changes == 0) break;
  }
  return conflict;
}

// ---------------------------------------------------------------------------
int sh = 3, logC = 3, C = 8, R = 16, N = 128;
int fuzzQ = -1, fillQ = -1, tier = -1;
bool opened = false;
// bits 0-1 what the cell is (0 unknown, 1 filled, 2 empty), 2-4 who fixed it, 5-6 how deep a guess it was fixed under, 7 the hidden picture
uint8_t cell[MAX_CELLS];
uint8_t tried[MAX_CELLS];
uint8_t age[MAX_CELLS];
// the noise while a picture is drawn, then the cells fixed under a guess
uint16_t scratch[MAX_CELLS];
uint8_t clueData[MAX_CELLS];
uint16_t clueOff[96];
uint8_t clueLen[96];
uint8_t dirty[96];
uint8_t scanAge[96];
uint8_t cr[MAX_CELLS], cg[MAX_CELLS], cb[MAX_CELLS], cfx[MAX_CELLS];
int cur = -1, unk = 0, depth = 0, logLen = 0;
int mark[3], tc[3], tv[3];
int fruit = 0, try2 = 0;
bool triedStale = false, quiet = false;
int mode = SOLVE;
int32_t hold = 0, acc = 0, lineUs = 60000, noProg = 0, life = 0, ageAcc = 0;
int32_t steps = 0;
int flashLine = -1;
uint32_t seed = 0;
// the picture that is breaking into fog while the next puzzle already runs under it
uint8_t ghost[MAX_CELLS];
int32_t ghostHold = 0;
uint32_t ghostSeed = 0;
// this puzzle's fog: two waves of its own, and a tint
int fa1 = 70, fb1 = 40, fp1 = 0, fa2 = 70, fb2 = 40, fp2 = 0, ftr = 0, ftb = 0, fbr = 0, puzzleNo = -1;
uint32_t fogSeed = 0;
// 32-bit clocks
uint32_t oF1 = 0x2545f491u, oF2 = 0x4f6cdd1du, oH = 0, oD = 0x1b873593u, oB = 0;

inline int32_t nextLineUs() {
  steps++;
  return 40000 + (int32_t)((hash32((uint32_t)steps * 0x9e3779b1u + seed) >> 8) % 40001u);
}

inline int lineBase(int L) { return L < R ? L * C : L - R; }
inline int lineStride(int L) { return L < R ? 1 : C; }
inline int lineLen(int L) { return L < R ? C : R; }

// who: BY_ROW, BY_COL, BY_GUESS or BY_REVEAL; level 0 is fixed for good, 1 and 2 under a guess
void setCell(int idx, int v, int by, int level, int from) {
  cell[idx] = (uint8_t)((cell[idx] & 0x80) | v | (by << 2) | (level << 5));
  age[idx] = 0;
  unk--;
  if (level) {
    scratch[logLen++] = (uint16_t)idx;
  } else {
    noProg = 0;
    triedStale = true;
  }
  const int row = idx >> logC, col = idx & (C - 1);
  if (row != from) dirty[row] = 1;
  if (R + col != from) dirty[R + col] = 1;
}

// the fog of a puzzle: where its two waves of brightness run, and how it leans in colour
// the colour it leans in and its brightness walk a low-discrepancy sequence of the puzzle's number, so no two puzzles near one another share a fog
void setFog(uint32_t sd, int no) {
  fogSeed = sd;
  const uint32_t h1 = hash32(sd), h2 = hash32(sd ^ 0x9e3779b9u);
  fa1 = 56 + (int)(h1 & 63u);
  fb1 = (24 + (int)((h1 >> 6) & 63u)) * (h1 & 0x1000u ? -1 : 1);
  fp1 = (int)((h1 >> 13) & 1023u);
  fa2 = 56 + (int)(h2 & 63u);
  fb2 = (24 + (int)((h2 >> 6) & 63u)) * (h2 & 0x1000u ? -1 : 1);
  fp2 = (int)((h2 >> 13) & 1023u);
  ftr = (int)((((uint32_t)no * 51685u + 32768u) & 0xffffu) * 56u >> 16) - 28;
  ftb = (int)((((uint32_t)no * 32579u + 32768u) & 0xffffu) * 56u >> 16) - 28;
  fbr = (int)((((uint32_t)no * 42367u + 32768u) & 0xffffu) * 96u >> 16) - 48;
}

void newPuzzle() {
  C = 64 >> sh;
  R = 128 >> sh;
  N = C * R;
  logC = 6 - sh;
  const uint32_t sd = esp_random();
  const int ang = (int)(esp_random() & 1023u);
  seed = sd;
  puzzleNo++;
  setFog(sd, puzzleNo);
  // where this picture is drawn from: the noise is rotated, scaled by Fuzz, and read from a place that drifts
  const int fq = fuzzQ + (fuzzQ * (48 - fuzzQ)) / 96;
  const int dq = 48 - fq;
  const int feature = 14 + (30 * dq * dq) / 2304;
  const int recip = (256 * 4096) / feature;
  const int w2 = (fq * 96) / 48;
  const int w3 = fq > 24 ? ((fq - 24) * 48) / 24 : 0;
  const int w1 = 256 - w2 - w3;
  const int ca = SIN[(ang + 256) & 1023], sa = SIN[ang];
  const int dx = (int)(oD >> 14), dy = (int)((oD >> 3) & 0x3ffffu);
  const int half = 1 << (sh - 1);
  for (int cy = 0; cy < R; cy++) {
    for (int cx = 0; cx < C; cx++) {
      const int px = (cx << sh) + half - 32, py = (cy << sh) + half - 64;
      const int u = (px * ca + py * sa) >> 14, v = (py * ca - px * sa) >> 14;
      const int X = ((u * recip) >> 12) + dx, Y = ((v * recip * 5) >> 14) + dy;
      int n = vnoise(X, Y, sd) * w1;
      if (w2) n += vnoise(2 * X + 0x3d00, 2 * Y + 0x1b00, sd ^ 0x5bd1e995u) * w2;
      if (w3) n += vnoise(4 * X + 0x7a00, 4 * Y + 0x4c00, sd ^ 0x1b873593u) * w3;
      scratch[cy * C + cx] = (uint16_t)(n >> 8);
    }
  }
  // the threshold that fills the share asked for
  const int want = (N * (24 + fillQ)) / 96;
  int lo = 0, hi = 65535;
  while (lo < hi) {
    const int mid = (lo + hi + 1) >> 1;
    int count = 0;
    for (int i = 0; i < N; i++)
      if (scratch[i] >= mid) count++;
    if (count >= want) lo = mid;
    else hi = mid - 1;
  }
  for (int i = 0; i < N; i++) {
    cell[i] = scratch[i] >= lo ? 0x80 : 0;
    tried[i] = 0;
    age[i] = 255;
  }
  // the runs of every row, then of every column
  int off = 0;
  for (int L = 0; L < R + C; L++) {
    const int n = lineLen(L), base = lineBase(L), stride = lineStride(L);
    clueOff[L] = (uint16_t)off;
    int run = 0, count = 0;
    for (int p = 0; p < n; p++) {
      if (cell[base + p * stride] & 0x80) {
        run++;
      } else if (run) {
        clueData[off + count++] = (uint8_t)run;
        run = 0;
      }
    }
    if (run) clueData[off + count++] = (uint8_t)run;
    clueLen[L] = (uint8_t)count;
    off += count;
    dirty[L] = 1;
    scanAge[L] = 255;
  }
  cur = -1;
  unk = N;
  depth = 0;
  logLen = 0;
  fruit = 0;
  try2 = 0;
  triedStale = false;
  mode = SOLVE;
  hold = 0;
  acc = 0;
  noProg = 0;
  life = 0;
  flashLine = -1;
  quiet = false;
}

// ---------------------------------------------------------------------------
// the guess
int pickCandidate(bool useTried) {
  const int start = (int)(((uint64_t)esp_random() * (uint32_t)N) >> 32);
  const int bit = (int)(esp_random() >> 31);
  int best = -1, bestScore = -1;
  for (int i = 0; i < N; i++) {
    int c = start + i;
    if (c >= N) c -= N;
    if ((cell[c] & 3) != 0) continue;
    int v = bit + 1;
    if (useTried) {
      if (tried[c] & v) v = 3 - v;
      if (tried[c] & v) continue;
    }
    const int cx = c & (C - 1), cy = c >> logC;
    int score = 0;
    if (cx > 0 && (cell[c - 1] & 3)) score++;
    if (cx < C - 1 && (cell[c + 1] & 3)) score++;
    if (cy > 0 && (cell[c - C] & 3)) score++;
    if (cy < R - 1 && (cell[c + C] & 3)) score++;
    if (score > bestScore) {
      bestScore = score;
      best = c * 4 + v;
    }
  }
  return best;
}

void startTrial(int d, int c, int v) {
  depth = d;
  mark[d] = logLen;
  tc[d] = c;
  tv[d] = v;
  setCell(c, v, BY_GUESS, d, -1);
}

void rollback(int d) {
  for (int i = logLen - 1; i >= mark[d]; i--) {
    const int idx = scratch[i];
    cell[idx] &= 0x80;
    age[idx] = 0;
    unk++;
  }
  logLen = mark[d];
}

void clearDirty() {
  for (int L = 0; L < R + C; L++) dirty[L] = 0;
}

bool verify() {
  for (int L = 0; L < R + C; L++) {
    const int n = lineLen(L), base = lineBase(L), stride = lineStride(L), off = clueOff[L], k = clueLen[L];
    int run = 0, count = 0;
    for (int p = 0; p <= n; p++) {
      if (p < n && (cell[base + p * stride] & 3) == 1) {
        run++;
      } else if (run) {
        if (count >= k || clueData[off + count] != run) return false;
        count++;
        run = 0;
      }
    }
    if (count != k) return false;
  }
  return true;
}

void reveal() {
  if (logLen) {
    if (depth < 1) depth = 1;
    rollback(1);
  }
  depth = 0;
  for (int c = 0; c < N; c++)
    if ((cell[c] & 3) == 0) {
      cell[c] = (uint8_t)((cell[c] & 0x80) | ((cell[c] & 0x80) ? 1 : 2) | (BY_REVEAL << 2));
      age[c] = 0;
    }
  unk = 0;
  mode = SHOW;
  hold = SHOW_US;
}

void contradict(int L) {
  if (depth == 0) {
    reveal();
    return;
  }
  mode = FLASH;
  hold = FLASH_US;
  flashLine = L;
}

void finish() {
  if (verify()) {
    for (int i = 0; i < logLen; i++) {
      cell[scratch[i]] &= 0x9f;
      age[scratch[i]] = 0;
    }
    logLen = 0;
    depth = 0;
    mode = SHOW;
    hold = SHOW_US;
  } else {
    contradict(-1);
  }
}

// what becomes of a guess that decided nothing
void settle() {
  if (depth == 2) {
    rollback(2);
    depth = 1;
    return;
  }
  fruit++;
  if (fruit >= GUESS_AFTER) {
    for (int i = 0; i < logLen; i++) {
      cell[scratch[i]] &= 0x9f;
      age[scratch[i]] = 0;
    }
    logLen = 0;
    depth = 0;
    fruit = 0;
    triedStale = true;
    return;
  }
  tried[tc[1]] |= (uint8_t)tv[1];
  rollback(1);
  depth = 0;
}

// the flash is over: take the guess back and keep what its failure proves
void afterFlash() {
  if (quiet) {
    quiet = false;
    mode = SOLVE;
    settle();
    return;
  }
  const int d = depth;
  const int c = tc[d], v = 3 - tv[d];
  rollback(d);
  depth = d - 1;
  clearDirty();
  flashLine = -1;
  mode = SOLVE;
  if (d == 1) {
    fruit = 0;
    try2 = 0;
    setCell(c, v, BY_GUESS, 0, -1);
  } else {
    setCell(c, v, BY_GUESS, 1, -1);
  }
}

void stalled() {
  const int d = depth;
  if (d == 0) {
    if (triedStale) {
      for (int i = 0; i < N; i++) tried[i] = 0;
      triedStale = false;
    }
    int pick = pickCandidate(true);
    if (pick < 0) {
      for (int i = 0; i < N; i++) tried[i] = 0;
      pick = pickCandidate(true);
      if (pick < 0) return;
    }
    try2 = 0;
    startTrial(1, pick >> 2, pick & 3);
    return;
  }
  if (d == 1 && tier >= 2 && try2 < 2) {
    const int pick = pickCandidate(false);
    if (pick >= 0) {
      try2++;
      startTrial(2, pick >> 2, pick & 3);
      return;
    }
  }
  // the guess has gone as far as the lines take it and broken nothing: it stays on show a moment
  quiet = true;
  mode = FLASH;
  hold = QUIET_US;
  flashLine = -1;
}

int nextDirty() {
  const int T = R + C;
  for (int i = 1; i <= T; i++) {
    const int L = (cur + i + T) % T;
    if (dirty[L]) return L;
  }
  return -1;
}

// one line's worth of the solver
void step() {
  const int L = nextDirty();
  if (L >= 0) {
    dirty[L] = 0;
    cur = L;
    scanAge[L] = 0;
    const int n = lineLen(L), base = lineBase(L), stride = lineStride(L), k = clueLen[L], off = clueOff[L];
    for (int p = 0; p < n; p++) KN[p] = cell[base + p * stride] & 3;
    for (int j = 0; j < k; j++) CL[j] = clueData[off + j];
    if (solveLine(n, k, tier)) {
      contradict(L);
      return;
    }
    const int by = L < R ? BY_ROW : BY_COL;
    for (int p = 0; p < n; p++)
      if (OUT[p]) setCell(base + p * stride, OUT[p], by, depth, L);
    if (unk == 0) finish();
    return;
  }
  if (unk == 0) finish();
  else stalled();
}

// time passes: the solver, or the picture's holds
void tick(int32_t us) {
  if (ghostHold > 0) ghostHold -= us;
  ageAcc += us;
  if (ageAcc >= AGE_US) {
    const int n = ageAcc / AGE_US;
    ageAcc -= n * AGE_US;
    for (int i = 0; i < N; i++) age[i] = age[i] + n > 255 ? 255 : (uint8_t)(age[i] + n);
    for (int L = 0; L < R + C; L++) scanAge[L] = scanAge[L] + n > 255 ? 255 : (uint8_t)(scanAge[L] + n);
  }
  if (mode == SOLVE) {
    noProg += us;
    life += us;
    acc += us;
    int lines = 0;
    while (acc >= lineUs && lines < 2 && mode == SOLVE) {
      acc -= lineUs;
      lineUs = nextLineUs();
      step();
      lines++;
    }
    if (acc > lineUs) acc = lineUs;
    if (mode == SOLVE && (noProg > STALL_US || life > LIFE_US)) reveal();
  } else if (mode == FLASH) {
    noProg += us;
    life += us;
    hold -= us;
    if (hold <= 0) afterFlash();
  } else {
    hold -= us;
    if (hold <= 0) {
      // the picture breaks into fog over the next puzzle, which starts under it
      for (int i = 0; i < N; i++) ghost[i] = (uint8_t)(cell[i] & 0x1f);
      ghostSeed = seed;
      newPuzzle();
      ghostHold = DISSOLVE_US;
    }
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 32; i++) {
    FLASHT[i] = (uint8_t)(((32 - i) * (32 - i) * 255) >> 10);
    BANDT[i] = (uint8_t)(i < 12 ? ((12 - i) * (12 - i) * 255) / 144 : 0);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fuzz, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fill, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &logic, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &grid, -1.0f, 1.0f, 2.0f / 48.0f);
  const int fzq = PFMath::ifloor((fuzz + 1.0f) * 24.0f + 0.5f);
  const int flq = PFMath::ifloor((fill - 1.0f) * 24.0f + 0.5f);
  const int g = grid < -0.4f ? 3 : grid > 0.4f ? 1 : 2;
  int t = PFMath::ifloor((logic + 1.0f) * 2.0f + 0.001f);
  t = t > 3 ? 3 : t < 0 ? 0 : t;
  const bool first = !opened;
  if (t != tier) {
    tier = t;
    for (int L = 0; L < R + C; L++) dirty[L] = 1;
    fruit = 0;
  }
  if (first || g != sh || fzq != fuzzQ || flq != fillQ) {
    sh = g;
    fuzzQ = fzq;
    fillQ = flq;
    opened = true;
    ghostHold = 0;
    newPuzzle();
    // the first picture opens part way through, so the sweeps are already woven
    if (first)
      for (int32_t u = 0; u < PREROLL_US; u += 20000) tick(20000);
  }

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  oF1 += us * 29u;
  oF2 += us * 19u;
  oB += us * 613u;
  oH += us * 5u;
  oD += us * 3u;
  tick((int32_t)us);
}

// ---------------------------------------------------------------------------
inline int c8(int v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

// colours: fog, then filled and empty by who fixed the cell
static const int FOGC[3] = {80, 72, 108};
static const int FILLC[5][3] = {{0, 0, 0}, {255, 100, 78}, {0, 206, 188}, {255, 190, 40}, {214, 204, 255}};
static const int EMPTYC[5][3] = {{0, 0, 0}, {26, 8, 52}, {6, 22, 60}, {30, 16, 44}, {14, 12, 58}};
static const int TENT_FILL[3] = {255, 226, 150};
static const int TENT_EMPTY[3] = {58, 34, 124};
static const int REDC[3] = {255, 34, 54};
static const int BANDC[3] = {64, 58, 84};
static const int HATCH[4] = {-1, 0, 1, 0};

// how red the guess's cells are while the flash holds: two quick pulses
inline int hashFlash(int32_t h) {
  const int t = FLASH_US - h;
  const int ph = (t * 1024 / 210000) & 1023;
  return (SIN[(ph + 768) & 1023] + 16384) >> 7;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int m = (1 << sh) - 1;
  const bool gap = sh >= 2;
  const int f1 = (int)(oF1 >> 22), f2 = (int)(oF2 >> 22), f3 = (int)(oD >> 22), f4 = (int)(oB >> 22);
  const int hp = (int)(oH >> 24);
  const bool showing = mode == SHOW;
  const bool flashing = mode == FLASH && !quiet;
  const bool gh = ghostHold > 0;
  const int elapsed = DISSOLVE_US - ghostHold;
  const int pulse = (SIN[(f3 * 4) & 1023] + 16384) >> 8;  // 0..128

  for (int cy = 0; cy < R; cy++) {
    const int rb = BANDT[scanAge[cy] > 31 ? 31 : scanAge[cy]];
    for (int cx = 0; cx < C; cx++) {
      const int c = cy * C + cx;
      const int e = cell[c];
      const int state = e & 3, by = (e >> 2) & 7, lv = (e >> 5) & 3;
      const int ag = age[c];
      const int cbn = BANDT[scanAge[R + cx] > 31 ? 31 : scanAge[R + cx]];
      int band = rb > cbn ? rb + (cbn >> 1) : cbn + (rb >> 1);
      if (band > 255) band = 255;
      // fog, breathing: a slow drifting cloud and a phase of each cell's own
      const int breath = SIN[(c * 37 + f4) & 1023];
      const int cloud = (SIN[(cx * fa1 + cy * fb1 + f1 + fp1) & 1023] + SIN[(cy * fa2 + cx * fb2 + f2 + fp2) & 1023]) >> 9;
      const int mottle = (int)(hash32((uint32_t)c * 0x9e3779b1u + fogSeed) >> 27) * 2 - 31;
      const int fm = 190 + fbr + cloud + mottle + (breath >> 11);
      const int fgr = ((FOGC[0] * fm) >> 8) + ftr, fgg = (FOGC[1] * fm) >> 8, fgb = ((FOGC[2] * fm) >> 8) + ftb;
      int r, g, b, amp = 0;
      if (state == 0) {
        r = fgr;
        g = fgg;
        b = fgb;
        amp = (breath + 16384) >> 11;
        amp = amp > 15 ? 15 : amp;
      } else if (lv) {
        const int* base = state == 1 ? TENT_FILL : TENT_EMPTY;
        const int breathe = 192 + (pulse >> 1);
        r = (base[0] * breathe) >> 8;
        g = (base[1] * breathe) >> 8;
        b = (base[2] * breathe) >> 8;
        if (by == BY_GUESS && c == tc[lv]) {
          r = 255;
          g = 255;
          b = 255;
        }
        if (flashing) {
          const int q = (hashFlash(hold) * 3) >> 2;
          r += ((REDC[0] - r) * q) >> 8;
          g += ((REDC[1] - g) * q) >> 8;
          b += ((REDC[2] - b) * q) >> 8;
        }
      } else {
        const int* base = state == 1 ? FILLC[by] : EMPTYC[by];
        r = base[0];
        g = base[1];
        b = base[2];
        const int f = ag < 32 ? FLASHT[ag] : 0;
        if (f) {
          const int k = state == 1 ? 190 : 90;
          r += ((255 - r) * f * k) >> 16;
          g += ((255 - g) * f * k) >> 16;
          b += ((255 - b) * f * k) >> 16;
        }
        if (showing && state == 1) {
          const int w = (SIN[(cx * 41 + cy * 23 + f3 * 3) & 1023] + 16384) >> 10;  // 0..32
          r += ((255 - r) * w) >> 7;
          g += ((255 - g) * w) >> 7;
          b += ((255 - b) * w) >> 7;
        }
      }
      int bandMix = band;
      if (gh) {
        // the picture that just ended breaks into what the next puzzle looks like so far, cell by cell
        const int ge = ghost[c];
        const int delay = (int)(((hash32((uint32_t)c + ghostSeed) >> 22) * 1080000u) >> 10);
        int p = ((elapsed - delay) * 255) / 720000;
        p = p < 0 ? 0 : p > 255 ? 255 : p;
        if (p < 255) {
          const int gs = ge & 3, gb = (ge >> 2) & 7;
          int gr, gg, gbl;
          if (gs == 1) {
            const int w = (SIN[(cx * 41 + cy * 23 + f3 * 3) & 1023] + 16384) >> 10;
            gr = FILLC[gb][0] + (((255 - FILLC[gb][0]) * w) >> 7);
            gg = FILLC[gb][1] + (((255 - FILLC[gb][1]) * w) >> 7);
            gbl = FILLC[gb][2] + (((255 - FILLC[gb][2]) * w) >> 7);
          } else {
            gr = EMPTYC[gb][0];
            gg = EMPTYC[gb][1];
            gbl = EMPTYC[gb][2];
          }
          r = gr + (((r - gr) * p) >> 8);
          g = gg + (((g - gg) * p) >> 8);
          b = gbl + (((b - gbl) * p) >> 8);
          bandMix = (bandMix * p) >> 8;
          const int tri = (p < 128 ? p : 255 - p) >> 3;
          if (tri > amp) amp = tri > 15 ? 15 : tri;
        }
      }
      if (mode == FLASH && flashLine >= 0 && (cy == flashLine || cx == flashLine - R)) {
        r += ((REDC[0] - r) * 160) >> 8;
        g += ((REDC[1] - g) * 160) >> 8;
        b += ((REDC[2] - b) * 160) >> 8;
        bandMix = 0;
      }
      if (showing) bandMix = 0;
      r = c8(r + ((BANDC[0] * bandMix) >> 8));
      g = c8(g + ((BANDC[1] * bandMix) >> 8));
      b = c8(b + ((BANDC[2] * bandMix) >> 8));
      cr[c] = (uint8_t)r;
      cg[c] = (uint8_t)g;
      cb[c] = (uint8_t)b;
      cfx[c] = (uint8_t)(amp | ((bandMix >> 4) << 4));
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    const int cy = y >> sh, ly = y & m;
    for (int x = 0; x < FRAME_W; x++) {
      const int c = (cy << logC) + (x >> sh);
      const int fx = cfx[c];
      if (gap && ((x & m) == m || ly == m)) {
        const int bn = fx >> 4;
        PFCanvas::setPixel(x, y, (uint8_t)c8(3 + ((BANDC[0] * bn) >> 7)), (uint8_t)c8(4 + ((BANDC[1] * bn) >> 7)), (uint8_t)c8(14 + ((BANDC[2] * bn) >> 7)));
        continue;
      }
      int r = cr[c], g = cg[c], b = cb[c];
      const int amp = fx & 15;
      if (amp) {
        const int t = HATCH[((x + y + hp) >> 1) & 3] * amp;
        r += (t * (r >> 3)) >> 4;
        g += (t * (g >> 3)) >> 4;
        b += (t * (b >> 3)) >> 4;
      }
      PFCanvas::setPixel(x, y, (uint8_t)c8(r), (uint8_t)c8(g), (uint8_t)c8(b));
    }
  }
  PFCanvas::present();
}
}  // namespace LineLogic
