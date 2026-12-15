// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sand Picture
// Author:  patternflow-lab
// Lineage: the moving sand picture, two panes of glass holding coloured sand, water and a little air that is turned over to make a new landscape; original, pattern round 527
// Twin:    incoming/pattern-study/patterns/sand-picture.js (the JavaScript is the source of truth)
//
// The device's copy of Sand Picture, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it
// with firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The sand is a byte an LED for its kind and
// two heights a column, one for the floor and one for the ceiling, so a
// grain that lands or a wall that gives way touches one column. A 20 ms step
// moves at most 640 grains, looks fourteen columns either side of each drip
// for the wall that gives way next and lets the floor slide twice across.
// A frame paints the sand from a table of each sand at each shade, lays the
// falling threads over it from a byte buffer and reads the mist back from a
// 17 x 33 grid, lerped down to the row once and across once an LED.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SandPicture {
const char* NAME = "Sand Picture";
const char* const KNOB_LABELS[4] = {"Grit", "Sands", "Lean", "Load"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int32_t HQ = H << 8;
constexpr int32_t STEP = 20;
constexpr int MAXP = 640;
constexpr int MAXD = 8;
constexpr int32_t PV = 64;
constexpr int32_t ROT = 60;
constexpr int REACH = 14;
static const int32_t ENDQ[4] = {2, 3, 5, 8};
constexpr int HW = 17;
constexpr int HH = 33;

// knobs, opening where the Lab opens them
float gritK = 0.0f;
float sandsK = 2.0f;
float leanK = 0.0f;
float loadK = 0.06f;

static const int32_t SR[6] = {0, 238, 40, 204, 104, 222};
static const int32_t SG[6] = {0, 226, 36, 96, 146, 168};
static const int32_t SB[6] = {0, 198, 42, 58, 200, 74};
static const int32_t SIZE[6] = {0, 1, 3, 2, 1, 2};
static const int32_t TW[4] = {150, 118, 84, 48};

static int16_t SIN[1024];
static uint8_t SCR[6 * 128], SCG[6 * 128], SCB[6 * 128];
static int32_t TCR[6], TCG[6], TCB[6];
static uint8_t LQR[H], LQG[H], LQB[H];
static int8_t TX[N];
static bool tabled = false;

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  // each sand's colour at every shade the drawing uses, 192 .. 319 of 256, and its threads at 220
  for (int k = 0; k < 6; k++) {
    for (int s = 0; s < 128; s++) {
      const int32_t r = (SR[k] * (s + 192)) >> 8;
      const int32_t g = (SG[k] * (s + 192)) >> 8;
      const int32_t b = (SB[k] * (s + 192)) >> 8;
      SCR[k * 128 + s] = (uint8_t)(r > 255 ? 255 : r);
      SCG[k * 128 + s] = (uint8_t)(g > 255 ? 255 : g);
      SCB[k * 128 + s] = (uint8_t)(b > 255 ? 255 : b);
    }
    TCR[k] = (SR[k] * 220) >> 8;
    TCG[k] = (SG[k] * 220) >> 8;
    TCB[k] = (SB[k] * 220) >> 8;
  }
  for (int y = 0; y < H; y++) {
    LQR[y] = (uint8_t)(30 - ((y * 18) >> 7));
    LQG[y] = (uint8_t)(72 - ((y * 38) >> 7));
    LQB[y] = (uint8_t)(96 - ((y * 40) >> 7));
  }
  for (int i = 0; i < N; i++) {
    uint32_t v = (uint32_t)(i + 1) * 2654435761u;
    v ^= v >> 15;
    v *= 2246822519u;
    v ^= v >> 13;
    TX[i] = (int8_t)((int32_t)(v % 25u) - 12);
  }
  tabled = true;
}

static uint32_t rs = 1;
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}

// the state
static bool built = false;
static bool filled = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static uint8_t* grid = nullptr;
static uint8_t* AL = nullptr;
static uint8_t* AK = nullptr;
static int32_t* px = nullptr;
static int32_t* py = nullptr;
static int32_t* vx = nullptr;
static int32_t* vy = nullptr;
static int32_t* pv = nullptr;
static uint8_t* pk = nullptr;
static uint8_t* pf = nullptr;
static int32_t hf[W];  // the floor's sand, Q8 from the bottom
static int32_t hc[W];  // the ceiling's sand, Q8 from the top
static int np = 0;
static int nCoarse = 0;
static int32_t dx[MAXD], dacc[MAXD], dc[MAXD];
static uint8_t dk[MAXD];  // the sand each drip is running
static int dn = 0;
static int cap = 3;  // how many drips this turn runs out through
static int32_t endQ = 8;  // the frame is turned once all but 1/endQ of the sand has run out
static int phase = 0;
static int32_t since = 0;
static int32_t full = 1;
static int32_t timer = 0;
static int32_t rot = 0;
static int32_t way = 1;  // which way the hands turn the frame
static int32_t spare = 0;
static uint8_t smap[6];
static int32_t HZ[HW * HH];
static int32_t MZ[HW];  // the mist grid read down to the row being drawn
static int32_t FT[W], FA[W], CB[W], CA[W];

static inline bool ready() { return built && grid && AL && AK && px && py && vx && vy && pv && pk && pf; }

// ---- the sand in its columns ----------------------------------------------

static void addFloor(int x, int32_t v, uint8_t k) {
  const int32_t old = hf[x];
  const int32_t nw = old + v;
  for (int32_t j = (old + 255) >> 8; j < ((nw + 255) >> 8); j++) grid[(H - 1 - j) * W + x] = k;
  hf[x] = nw;
}

static uint8_t takeFloor(int x, int32_t v) {
  const int32_t old = hf[x];
  int32_t nw = old - v;
  if (nw < 0) nw = 0;
  const uint8_t k = grid[(H - 1 - ((old - 1) >> 8)) * W + x];
  for (int32_t j = (nw + 255) >> 8; j < ((old + 255) >> 8); j++) grid[(H - 1 - j) * W + x] = 0;
  hf[x] = nw;
  return k;
}

static uint8_t takeCeil(int x, int32_t v) {
  const int32_t old = hc[x];
  int32_t nw = old - v;
  if (nw < 0) nw = 0;
  const uint8_t k = grid[((old - 1) >> 8) * W + x];
  for (int32_t r = (nw + 255) >> 8; r < ((old + 255) >> 8); r++) grid[r * W + x] = 0;
  hc[x] = nw;
  return k;
}

// sand that lands where the floor already meets the ceiling waits for the next turn-over
static void land(int x, int32_t v, uint8_t k) {
  int32_t room = HQ - 512 - hf[x] - hc[x];
  if (room < 0) room = 0;
  if (v > room) {
    spare += v - room;
    v = room;
  }
  if (v > 0) addFloor(x, v, k);
}

// ---- grains ----------------------------------------------------------------

static void emit(int c, int t, int32_t v, uint8_t fine) {
  if (np >= MAXP) return;
  if (hc[c] < v) v = hc[c];
  if (v <= 0) return;
  uint8_t k = takeCeil(c, v);
  if (!k) k = 1;
  const int i = np++;
  px[i] = (t << 8) + 96 + (int32_t)(rnd() % 65u);
  py[i] = hc[t];
  vx[i] = 0;
  vy[i] = 0;
  pv[i] = v;
  pk[i] = k;
  pf[i] = fine;
  if (!fine) nCoarse++;
}

static void grains(int32_t vtBase, int32_t drift) {
  constexpr int32_t XM = W << 8;
  for (int i = 0; i < np;) {
    const int32_t sz = SIZE[smap[pk[i]]];
    const uint8_t fine = pf[i];
    int32_t v = vy[i];
    if (fine) {
      v += 2;
      const int32_t vt = 10 + 3 * sz;
      if (v > vt) v = vt;
    } else {
      v += 22;
      const int32_t vt = vtBase + 40 * sz;
      if (v > vt) v = vt;
    }
    vy[i] = v;
    int32_t u = vx[i];
    if (fine)
      u += (int32_t)(rnd() % 13u) - 6 + ((drift - u) >> 4);
    else
      u += (int32_t)(rnd() % 5u) - 2 + ((drift - u) >> 2);
    int32_t x = px[i] + u;
    const int32_t y = py[i] + v;
    if (x < 0) {
      x = -x;
      u = -u;
    } else if (x >= XM) {
      x = 2 * XM - 1 - x;
      u = -u;
    }
    int cx = x >> 8;
    if (y < hc[cx]) {
      // it drifted under sand that hangs lower: back the way it came
      x = px[i];
      u = -(u >> 1);
      cx = x >> 8;
    }
    if (y >= HQ - hf[cx]) {
      const int32_t p = pv[i];
      const uint8_t k = pk[i];
      if (fine) {
        // dust settles as a film over five columns
        const int32_t q = p >> 3;
        const int32_t rest = p - 8 * q;
        for (int d = -2; d <= 2; d++) {
          int c = cx + d;
          if (c < 0) c = 0;
          if (c > W - 1) c = W - 1;
          const int32_t w = (d == -2 || d == 2) ? q : 2 * q;
          land(c, w + (d == 0 ? rest : 0), k);
        }
      } else {
        const int32_t a = (p * 3) >> 2;
        land(cx, a, k);
        int c = (rnd() & 1u) ? cx - 1 : cx + 1;
        if (c < 0) c = 1;
        if (c > W - 1) c = W - 2;
        land(c, p - a, k);
        nCoarse--;
      }
      const int last = --np;
      px[i] = px[last];
      py[i] = py[last];
      vx[i] = vx[last];
      vy[i] = vy[last];
      pv[i] = pv[last];
      pk[i] = pk[last];
      pf[i] = pf[last];
      continue;
    }
    px[i] = x;
    py[i] = y;
    vx[i] = u;
    i++;
  }
}

// ---- the floor slides, the ceiling calves -----------------------------------

static void slide(int32_t repR, int32_t repL) {
  for (int pass = 0; pass < 2; pass++) {
    for (int s = 0; s < W - 1; s++) {
      const int x = pass == 0 ? s : W - 2 - s;
      const int32_t d = hf[x] - hf[x + 1];
      if (d > repR) {
        const int32_t m = (d - repR) >> 2;
        if (m > 0 && HQ - 512 - hf[x + 1] - hc[x + 1] >= m) addFloor(x + 1, m, takeFloor(x, m));
      } else if (-d > repL) {
        const int32_t m = (-d - repL) >> 2;
        if (m > 0 && HQ - 512 - hf[x] - hc[x] >= m) addFloor(x, m, takeFloor(x + 1, m));
      }
    }
  }
}

static void calve(int32_t repC) {
  for (int x = now & 1; x < W - 1; x += 2) {
    const int32_t d = hc[x] - hc[x + 1];
    if (d > repC) {
      int32_t m = (d - repC) >> 3;
      if (m > PV) m = PV;
      if (m >= 16) emit(x, x, m, 0);
    } else if (-d > repC) {
      int32_t m = (-d - repC) >> 3;
      if (m > PV) m = PV;
      if (m >= 16) emit(x + 1, x + 1, m, 0);
    }
  }
}

// ---- drips -------------------------------------------------------------------

static bool dripNear(int x, int gap) {
  for (int d = 0; d < dn; d++) {
    const int32_t e = dx[d] - x;
    if (e < gap && e > -gap) return true;
  }
  return false;
}

static void addDrip(int x, int32_t delay) {
  if (dn >= MAXD) return;
  dx[dn] = x;
  dc[dn] = x;
  dk[dn] = 0;
  dacc[dn] = -delay;
  dn++;
}

static void dropDrip(int d) {
  dn--;
  dx[d] = dx[dn];
  dc[d] = dc[dn];
  dk[d] = dk[dn];
  dacc[d] = dacc[dn];
}

// the sand showing at the underside of a hanging column, as it looks
static inline uint8_t under(int x) {
  const int32_t h = hc[x];
  return h < PV ? 0 : smap[grid[((h - 1) >> 8) * W + x]];
}

static void drips(int32_t rate, int32_t fineQ, int32_t domeS) {
  for (int d = 0; d < dn; d++) {
    const int x = dx[d];
    // the dome over a drip gives way where its wall hangs below a cone of slope domeS,
    // and it keeps taking the sand it is on while that sand still shows near the top of the list
    const uint8_t kd = dk[d];
    int c = x;
    int32_t best = hc[x];
    int ck = (kd && under(x) == kd) ? x : -1;
    int32_t bk = ck < 0 ? -HQ : best;
    int32_t lim = domeS;
    for (int e = 1; e <= REACH; e++, lim += domeS) {
      for (int s = -1; s <= 1; s += 2) {
        const int y = x + s * e;
        if (y < 0 || y >= W) continue;
        const int32_t v = hc[y] - lim;
        if (v > best) {
          best = v;
          c = y;
        }
        if (kd && v > bk && under(y) == kd) {
          bk = v;
          ck = y;
        }
      }
    }
    if (ck >= 0 && bk > best - 3 * domeS) c = ck;
    dk[d] = under(c);
    dc[d] = c;
    if (hc[c] < PV) {
      // the dome is spent
      dropDrip(d);
      d--;
      continue;
    }
    // now and then a drip clogs
    if ((rnd() & 4095u) == 0 && dn > 1) {
      dropDrip(d);
      d--;
      continue;
    }
    // the pile below has grown up to it
    if (hf[x] + hc[x] > HQ - 1024) continue;
    dacc[d] += rate;
    while (dacc[d] >= 256) {
      dacc[d] -= 256;
      if ((int32_t)(rnd() & 255u) < fineQ)
        emit(c, x, 3 * PV, 1);
      else
        emit(c, x, PV, 0);
    }
  }
}

// pendant points of the ceiling: where it hangs lowest, at least 7 columns apart.
// Each turn runs out through its own number of drips, one heavy thread to four light ones.
static void seedDrips() {
  dn = 0;
  cap = 1 + (int)(rnd() % 4u);
  endQ = ENDQ[rnd() & 3u];
  for (int n = 0; n < cap; n++) {
    int best = -1;
    int32_t bv = 768;
    for (int x = 0; x < W; x++) {
      if (hc[x] <= bv || dripNear(x, 7)) continue;
      bool top = true;
      for (int e = -3; e <= 3 && top; e++) {
        const int c = x + e;
        if (c >= 0 && c < W && hc[c] > hc[x]) top = false;
      }
      if (top) {
        best = x;
        bv = hc[x];
      }
    }
    if (best < 0) break;
    addDrip(best, (int32_t)(rnd() % 18000u));
  }
  if (dn == 0) {
    int best = 0;
    for (int x = 1; x < W; x++)
      if (hc[x] > hc[best]) best = x;
    if (hc[best] >= PV) addDrip(best, 0);
  }
}

// ---- the knobs ---------------------------------------------------------------

static void sandMap() {
  int32_t nk = 1 + ((k2s + 512) >> 10);
  if (nk < 1) nk = 1;
  if (nk > 5) nk = 5;
  for (int k = 1; k <= 5; k++) smap[k] = (uint8_t)(1 + ((k - 1) % nk));
}

// the sand the frame should hold, Q8 of an LED
static inline int32_t loadOf(int32_t k) { return N * (56 + (((k + 4096) * 67) >> 13)); }

// fill the top of a fresh frame with horizontal bands of sand
static void fresh() {
  for (int i = 0; i < N; i++) grid[i] = 0;
  for (int x = 0; x < W; x++) hf[x] = 0;
  const int32_t total = loadOf(k4s);
  const int32_t base = total / W;
  const int32_t a1 = 256 + (int32_t)(rnd() % 1024u);
  const int32_t a2 = 256 + (int32_t)(rnd() % 768u);
  const int32_t f1 = 2 + (int32_t)(rnd() % 3u);
  const int32_t f2 = 5 + (int32_t)(rnd() % 4u);
  const int32_t o1 = (int32_t)(rnd() & 1023u);
  const int32_t o2 = (int32_t)(rnd() & 1023u);
  for (int x = 0; x < W; x++) {
    const int32_t s1 = SIN[(o1 + ((x * f1 * 1024) >> 6)) & 1023];
    const int32_t s2 = SIN[(o2 + ((x * f2 * 1024) >> 6)) & 1023];
    hc[x] = base + ((s1 * a1) >> 14) + ((s2 * a2) >> 14);
  }
  int row = 0;
  int32_t k = 1 + (int32_t)(rnd() % 5u);
  while (row < H) {
    const int th = 4 + (int)(rnd() % 8u);
    for (int r = row; r < row + th && r < H; r++)
      for (int x = 0; x < W; x++)
        if (r < ((hc[x] + 255) >> 8)) grid[r * W + x] = (uint8_t)k;
    row += th;
    k = 1 + ((k + (int32_t)(rnd() % 4u)) % 5);
  }
  spare = 0;
}

// half a turn of the frame: the floor hangs as the ceiling, the dregs of the ceiling lie on the floor
static void turnOver() {
  for (int i = 0, j = N - 1; i < j; i++, j--) {
    const uint8_t t = grid[i];
    grid[i] = grid[j];
    grid[j] = t;
  }
  for (int x = 0, y = W - 1; x <= y; x++, y--) {
    const int32_t a = hf[x];
    const int32_t b = hf[y];
    const int32_t c = hc[x];
    const int32_t d = hc[y];
    hc[x] = b;
    hc[y] = a;
    hf[x] = d;
    hf[y] = c;
  }
  for (int i = 0; i < np; i++) {
    px[i] = (W << 8) - 1 - px[i];
    py[i] = HQ - 1 - py[i];
    vx[i] = -vx[i];
    vy[i] = 0;
  }
  // the Load knob: whole rows of new sand go in at the top, or come out of it
  int32_t have = spare;
  for (int x = 0; x < W; x++) have += hf[x] + hc[x];
  for (int i = 0; i < np; i++) have += pv[i];
  const int32_t rows = (loadOf(k4s) - have) / (W * 256);
  spare = 0;
  if (rows > 0) {
    const uint8_t kk = (uint8_t)(1 + rnd() % 5u);
    for (int x = 0; x < W; x++) {
      int32_t n = rows;
      const int32_t room = (HQ - 1024 - hf[x] - hc[x]) >> 8;
      if (n > room) n = room;
      if (n <= 0) continue;
      const int32_t top = (hc[x] + 255) >> 8;
      for (int32_t r = top - 1; r >= 0; r--) grid[(r + n) * W + x] = grid[r * W + x];
      for (int32_t r = 0; r < n; r++) grid[r * W + x] = kk;
      hc[x] += n << 8;
    }
  } else if (rows < 0) {
    for (int x = 0; x < W; x++) {
      int32_t n = -rows;
      const int32_t top = hc[x] >> 8;
      if (n > top) n = top;
      if (n <= 0) continue;
      const int32_t end = (hc[x] + 255) >> 8;
      for (int32_t r = 0; r < end - n; r++) grid[r * W + x] = grid[(r + n) * W + x];
      for (int32_t r = end - n; r < end; r++) grid[r * W + x] = 0;
      hc[x] -= n << 8;
    }
  }
  full = 0;
  for (int x = 0; x < W; x++) full += hc[x];
  seedDrips();
}

// ---- a step ------------------------------------------------------------------

static void step(bool fast) {
  now++;
  sandMap();
  const int32_t g1 = k1s;
  const int32_t rep = 110 + (((g1 + 4096) * 190) >> 13);
  const int32_t lt = (k3s * 110) >> 12;
  int32_t repR = rep - lt;
  int32_t repL = rep + lt;
  if (repR < 20) repR = 20;
  if (repL < 20) repL = 20;
  const int32_t repC = 3 * rep + 200;
  const int32_t vtBase = 110 + ((g1 * 55) >> 12);
  const int32_t drift = (k3s * 46) >> 12;
  const int32_t rate = ((210 + (((4096 - g1) * 110) >> 13)) * 3) / cap;
  const int32_t fineQ = 4 + (((4096 - g1) * 40) >> 13);
  const int32_t domeS = rep + 150;
  if (phase == 0) {
    drips(rate, fineQ, domeS);
    calve(repC);
    // a new drip where the ceiling hangs lowest, away from the others
    if (dn < cap && (rnd() & 255u) < 3u) {
      int best = -1;
      int32_t bv = 512;
      for (int x = 0; x < W; x++) {
        if (hc[x] > bv && !dripNear(x, 8)) {
          best = x;
          bv = hc[x];
        }
      }
      if (best >= 0) addDrip(best, 0);
    }
    grains(vtBase, drift);
    slide(repR, repL);
    int32_t left = 0;
    int32_t most = 0;
    for (int x = 0; x < W; x++) {
      left += hc[x];
      if (hc[x] > most) most = hc[x];
    }
    if (dn == 0 && most >= PV && (rnd() & 63u) == 0) {
      int best = 0;
      for (int x = 1; x < W; x++)
        if (hc[x] > hc[best]) best = x;
      addDrip(best, 0);
    }
    since++;
    if (left * endQ < full || (dn == 0 && most < 2 * PV) || since > 9000) {
      phase = 1;
      timer = fast ? 0 : 150 + (int32_t)(rnd() % 150u);
      dn = 0;
    }
  } else if (phase == 1) {
    grains(vtBase, drift);
    slide(repR, repL);
    // the frame turns once the last grains of the run are down
    if (--timer <= 0 && nCoarse == 0) {
      phase = 2;
      rot = fast ? ROT : 0;
      way = (rnd() & 1u) ? 1 : -1;
    }
  } else {
    rot++;
    if (rot >= ROT) {
      turnOver();
      phase = 0;
      since = 0;
    }
  }
}

void setup() {
  if (!grid) grid = (uint8_t*)PFMem::alloc(N);
  if (!AL) AL = (uint8_t*)PFMem::alloc(N);
  if (!AK) AK = (uint8_t*)PFMem::alloc(N);
  if (!px) px = (int32_t*)PFMem::alloc(MAXP * sizeof(int32_t));
  if (!py) py = (int32_t*)PFMem::alloc(MAXP * sizeof(int32_t));
  if (!vx) vx = (int32_t*)PFMem::alloc(MAXP * sizeof(int32_t));
  if (!vy) vy = (int32_t*)PFMem::alloc(MAXP * sizeof(int32_t));
  if (!pv) pv = (int32_t*)PFMem::alloc(MAXP * sizeof(int32_t));
  if (!pk) pk = (uint8_t*)PFMem::alloc(MAXP);
  if (!pf) pf = (uint8_t*)PFMem::alloc(MAXP);
  if (!grid || !AL || !AK || !px || !py || !vx || !vy || !pv || !pk || !pf) return;
  if (!tabled) tables();
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = k2s = k3s = k4s = 0;
  for (int i = 0; i < N; i++) grid[i] = AL[i] = AK[i] = 0;
  for (int x = 0; x < W; x++) hf[x] = hc[x] = 0;
  for (int i = 0; i < MAXP; i++) {
    px[i] = py[i] = vx[i] = vy[i] = pv[i] = 0;
    pk[i] = pf[i] = 0;
  }
  np = 0;
  nCoarse = 0;
  for (int d = 0; d < MAXD; d++) {
    dx[d] = dacc[d] = dc[d] = 0;
    dk[d] = 0;
  }
  dn = 0;
  cap = 3;
  endQ = 8;
  phase = 0;
  since = 0;
  full = 1;
  timer = 0;
  rot = 0;
  way = 1;
  spare = 0;
  for (int k = 0; k < 6; k++) smap[k] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  built = true;
}

// the frame as it is a minute into its second filling
static void prefill() {
  sandMap();
  fresh();
  full = 0;
  for (int x = 0; x < W; x++) full += hc[x];
  seedDrips();
  for (int i = 0; i < 20000 && phase != 2; i++) step(true);
  while (phase != 0 || rot < ROT) {
    step(true);
    if (phase == 0) break;
  }
  int32_t f = 0;
  for (int x = 0; x < W; x++) f += hc[x];
  for (int i = 0; i < 6000; i++) {
    step(false);
    int32_t left = 0;
    for (int x = 0; x < W; x++) left += hc[x];
    if (left * 3 < f * 2) break;
  }
  filled = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = gritK < -1.0f ? -1.0f : gritK > 1.0f ? 1.0f : gritK;
  const float k2 = sandsK < 0.0f ? 0.0f : sandsK > 4.0f ? 4.0f : sandsK;
  const float k3 = leanK < -1.0f ? -1.0f : leanK > 1.0f ? 1.0f : leanK;
  const float k4 = loadK < -1.0f ? -1.0f : loadK > 1.0f ? 1.0f : loadK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s = t2;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step(false);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gritK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sandsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &loadK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// ---- drawing ----------------------------------------------------------------

// the falling grains: threads into AL/AK, dust onto the mist grid
static void splat() {
  {
    uint32_t* const a32 = (uint32_t*)AL;
    for (int i = 0; i < N / 4; i++) a32[i] = 0;
  }
  for (int i = 0; i < HW * HH; i++) HZ[i] = 0;
  for (int i = 0; i < np; i++) {
    const int32_t x = px[i];
    const int32_t y = py[i] >> 8;
    const int cx = x >> 8;
    const int32_t fx = x & 255;
    const uint8_t k = pk[i];
    if (pf[i]) {
      // bilinear onto the mist grid, cell centres on multiples of 4 LEDs
      const int32_t gx = (x >> 2) - 128;
      const int32_t gy = (py[i] >> 2) - 128;
      if (gx < 0 || gy < 0) continue;
      const int ix = gx >> 8;
      const int iy = gy >> 8;
      if (ix >= HW - 1 || iy >= HH - 1) continue;
      const int32_t ax = gx & 255;
      const int32_t ay = gy & 255;
      const int j = iy * HW + ix;
      HZ[j] += (256 - ax) * (256 - ay);
      HZ[j + 1] += ax * (256 - ay);
      HZ[j + HW] += (256 - ax) * ay;
      HZ[j + HW + 1] += ax * ay;
    } else {
      for (int t = 0; t < 4; t++) {
        const int32_t yy = y - t;
        if (yy < 0 || yy >= H) continue;
        const int32_t w = TW[t];
        int j = yy * W + cx;
        int32_t a = AL[j] + ((w * (256 - fx)) >> 8);
        AL[j] = (uint8_t)(a > 255 ? 255 : a);
        AK[j] = k;
        if (cx + 1 < W) {
          j++;
          a = AL[j] + ((w * fx) >> 8);
          AL[j] = (uint8_t)(a > 255 ? 255 : a);
          AK[j] = k;
        }
      }
    }
  }
}

// the frame turning over: each LED looks back through the turn to the cell it shows
static void drawTurn() {
  // eased half turn: slow away, slow in
  const int32_t t = (rot << 12) / ROT;
  const int32_t e = (((t * t) >> 12) * (12288 - 2 * t)) >> 12;
  const int32_t ang = (e * 512) >> 12;
  const int32_t cs = SIN[(ang + 256) & 1023];
  const int32_t sn = way * SIN[ang & 1023];
  for (int y = 0; y < H; y++) {
    const int32_t qy = (y << 8) + 128 - (H << 7);
    for (int x = 0; x < W; x++) {
      const int32_t qx = (x << 8) + 128 - (W << 7);
      const int32_t sx = ((cs * qx + sn * qy) >> 14) + (W << 7);
      const int32_t sy = ((cs * qy - sn * qx) >> 14) + (H << 7);
      int32_t r = 5;
      int32_t gg = 5;
      int32_t b = 7;
      if (sx >= 0 && sx < (W << 8) && sy >= 0 && sy < HQ) {
        const int cx = sx >> 8;
        const int cy = sy >> 8;
        const uint8_t k = grid[cy * W + cx];
        if (k) {
          const int kk = smap[k];
          const int32_t s = 256 + TX[cy * W + cx];
          r = (SR[kk] * s) >> 8;
          gg = (SG[kk] * s) >> 8;
          b = (SB[kk] * s) >> 8;
          if (r > 255) r = 255;
          if (gg > 255) gg = 255;
          if (b > 255) b = 255;
        } else {
          r = LQR[cy];
          gg = LQG[cy];
          b = LQB[cy];
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)gg, (uint8_t)b);
    }
  }
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  if (phase == 2) {
    drawTurn();
    PFCanvas::present();
    return;
  }
  splat();
  for (int x = 0; x < W; x++) {
    const int32_t f = hf[x];
    FT[x] = H - ((f + 255) >> 8);
    FA[x] = (f & 255) ? (f & 255) : 256;
    const int32_t c = hc[x];
    CB[x] = ((c + 255) >> 8) - 1;
    CA[x] = (c & 255) ? (c & 255) : 256;
  }
  for (int y = 0; y < H; y++) {
    const int32_t lr = LQR[y];
    const int32_t lg = LQG[y];
    const int32_t lb = LQB[y];
    // the mist grid read down to this row, once for the row
    const int32_t hy = (y << 6) + 32 - 128;
    bool mist = false;
    if (hy >= 0) {
      const int j = (hy >> 8) * HW;
      const int32_t ay = hy & 255;
      for (int c = 0; c < HW; c++) {
        const int32_t v = ((HZ[j + c] >> 8) * (256 - ay) + (HZ[j + HW + c] >> 8) * ay) >> 8;
        MZ[c] = v;
        if (v) mist = true;
      }
    }
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      int32_t r = lr;
      int32_t gg = lg;
      int32_t b = lb;
      const uint8_t k = grid[i];
      if (k) {
        int32_t s = 256 + TX[i];
        int32_t a = 256;
        if (y >= FT[x]) {
          if (y == FT[x]) {
            a = FA[x];
            s += 30;
          } else if (y == FT[x] + 1)
            s += 14;
        } else if (y <= CB[x]) {
          if (y == CB[x]) {
            a = CA[x];
            s -= 44;
          } else if (y == CB[x] - 1)
            s -= 18;
        }
        const int q = smap[k] * 128 + s - 192;
        if (a == 256) {
          r = SCR[q];
          gg = SCG[q];
          b = SCB[q];
        } else {
          r += ((SCR[q] - r) * a) >> 8;
          gg += ((SCG[q] - gg) * a) >> 8;
          b += ((SCB[q] - b) * a) >> 8;
        }
      }
      // the mist
      if (mist && x >= 2) {
        const int32_t hx = (x << 6) + 32 - 128;
        const int ix = hx >> 8;
        const int32_t ax = hx & 255;
        int32_t m = (MZ[ix] * (256 - ax) + MZ[ix + 1] * ax) >> 10;
        if (m > 0) {
          if (m > 200) m = 200;
          r += ((200 - r) * m) >> 8;
          gg += ((194 - gg) * m) >> 8;
          b += ((176 - b) * m) >> 8;
        }
      }
      const int32_t al = AL[i];
      if (al) {
        const int kk = smap[AK[i]];
        r += ((TCR[kk] - r) * al) >> 8;
        gg += ((TCG[kk] - gg) * al) >> 8;
        b += ((TCB[kk] - b) * al) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)gg, (uint8_t)b);
    }
  }
  PFCanvas::present();
}

}  // namespace SandPicture
