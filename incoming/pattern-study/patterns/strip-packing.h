// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Strip Packing
// Author:  patternflow-lab
// Lineage: two-dimensional strip packing, the shelf algorithms next-fit and first-fit decreasing height (Edward Coffman, Michael Garey, David Johnson and Robert Tarjan, 1980, year from memory) and skyline bottom-left packing as surveyed in "A Thousand Ways to Pack the Bin" (Jukka Jylanki, 2010, year from memory); the stream, the batches, the sides that alternate and the drawing original, pattern round 332
// Twin:    incoming/pattern-study/patterns/strip-packing.js (the JavaScript is the source of truth)
//
// The device's copy of Strip Packing, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The packing is a list of at most 320 rectangles, a list of at most 96
// shelves or a skyline of at most 72 segments, and a byte picture of 64 by 128
// that the frame is painted into. Placing a rectangle on a skyline tries its
// left side on every segment's left end and its right side on every right end,
// both turns if it may, a few thousand integer steps at the most with a dozen
// segments, and a shelf does a few dozen. A frame places none or one, about one
// in eight at 30 fps, except while the stack is made again. Drawing is a clear
// of 8 KB, one memset a row for every rectangle on the panel (their areas add
// up to about one panel) and one palette read and one setPixel a LED. No libm
// call runs after setup(), nothing is allocated, and the statics come to about
// 17 KB. When a knob has stayed at a new setting for 0.15 s the stack is made
// again by running the stream at about 250 rectangles a second until the panel
// is full, which is 8 rectangles in a 30 fps frame and 4 at 60 fps, for about
// a quarter of a second, so no frame pays for the whole packing. setup() builds one
// table, the powers of two the rectangle sizes are drawn from, by repeated
// integer multiplication. The clocks are 32-bit integers in microseconds.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace StripPacking {
const char* NAME = "Strip Packing";
const char* const KNOB_LABELS[4] = {"Method", "Spread", "Presort", "Turn"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int SW = 65;  // strip width in cells: 64 LED and the seam of the last block
constexpr int NB = 48;  // a batch
constexpr int MAXR = 320;
constexpr int MAXS = 96;
constexpr int MAXK = 72;
constexpr uint32_t SLIDE_US = 250000;
constexpr int SLIDE_D = 22;
constexpr int CATCH_US = 4000;
constexpr int TAU_US = 350000;
constexpr int DEBOUNCE_US = 150000;
constexpr int INT_BASE_US = 50000;
constexpr int INT_AREA_US = 1800;
constexpr int INT_MAX_US = 500000;
constexpr int OVER = 12;  // rows of the skyline's top that stand above the panel's top edge
constexpr int SHELF_ROWS = 8;  // rows of the top shelf the panel shows

// knobs, opening where the Lab opens them
float method = 0.0f;
float spread = 2.0f;
float presort = 0.0f;
float turn = 0.06f;

int32_t EXP[385];  // 2^((i - 192) / 64) in Q16

// colour classes by area (six: five cool ones and a coral for the biggest), and the palette: ground first, then sea green to violet to coral
static const int CLS[5] = {52, 78, 108, 150, 210};
// the side a rectangle starts from, in sixteenths of a LED, and how far it ranges above that in 64ths of an octave, for each Spread step
static const int D_LO[9] = {150, 152, 132, 120, 112, 100, 88, 80, 70};
static const int D_SPAN[9] = {28, 36, 53, 58, 62, 75, 84, 90, 92};
// the chance that a rectangle is a huge one, out of 65536, for each Spread step
static const int HUGE_P[9] = {0, 700, 1600, 2600, 3300, 3900, 4500, 5000, 5400};
static const uint8_t PAL[21] = {
  3, 4, 8,
  40, 205, 120,
  0, 185, 190,
  50, 150, 255,
  105, 115, 255,
  165, 80, 245,
  255, 95, 85,
};

// the stack
bool ready = false;
int curMethod = -1, curSpread = 0, curSort = 0, curTurn = 0;  // the four settings in force
int want = -1, pendKey = -1, pend = 0;
int huge16 = 0, dLo = 0, dSpan = 0, aq = 0, sort16 = 0, turn16 = 0;
uint32_t tnow = 0;
int hold = 0, catchAcc = 0;
bool filling = true;
int scrollQ = 0, top = 0, spawned = 0;

int nr = 0;
uint8_t rx[MAXR];
int32_t ry[MAXR];
uint8_t rw[MAXR], rh[MAXR], rc[MAXR];
uint32_t rt[MAXR];

int nb = 0;
uint8_t bw[NB], bh[NB], bt[NB];

int ns = 0;
int32_t sf[MAXS];
uint8_t sH[MAXS], su[MAXS], sd[MAXS];

int nk = 0;
int32_t kx[MAXK], ky[MAXK], kw[MAXK];
int32_t tx[MAXK * 2], ty[MAXK * 2], tw[MAXK * 2];

int serial = 0, pd = 0, lean = 0, batchNo = 0;
int px = 0, py = 0, pw = 0, ph = 0;
uint8_t img[FRAME_W * FRAME_H];

// ---- the stream of rectangles

// the batch slot k gets a new rectangle: two draws
inline void genRect(int k) {
  const uint32_t d1 = esp_random();
  const uint32_t d2 = esp_random();
  const int cls = (int)(d1 >> 16);
  const int ai = (int)((d1 >> 12) & 15);
  const int sz = (int)(d2 >> 16);
  // the geometric mean side in sixteenths of a LED
  int dq;
  if (cls < huge16) dq = 224 + (((40 * curSpread) * sz) >> 16);
  else dq = (dLo * EXP[192 + ((dSpan * sz) >> 16)]) >> 16;
  const int e = 20 + (((ai * 2 - 15) * aq) / 15);
  int w = (dq * EXP[192 + e] + 524288) >> 20;
  int h = (dq * EXP[192 - e] + 524288) >> 20;
  w = w < 4 ? 4 : w > 50 ? 50 : w;
  h = h < 4 ? 4 : h > 50 ? 50 : h;
  bw[k] = (uint8_t)w;
  bh[k] = (uint8_t)h;
  bt[k] = (int)(d2 & 0xffff) < turn16 ? 1 : 0;
}

// the next arrival from the batch: the tallest with the chance Presort sets, else any
inline int pick() {
  if (nb == 0) {
    const int cnt = 24 + (int)(((esp_random() >> 16) * 25u) >> 16);
    for (int k = 0; k < cnt; k++) genRect(k);
    nb = cnt;
    lean = batchNo++ & 1;  // the skyline leans left in one batch and right in the next
  }
  const uint32_t r = esp_random();
  int k = 0;
  if ((int)(r >> 16) < sort16) {
    for (int i = 1; i < nb; i++)
      if (bh[i] > bh[k]) k = i;
  } else {
    k = (int)(((r & 0xffffu) * (uint32_t)nb) >> 16);
  }
  pw = bw[k];
  ph = bh[k];
  const int can = bt[k];
  nb--;
  bw[k] = bw[nb];
  bh[k] = bh[nb];
  bt[k] = bt[nb];
  return can;
}

// ---- shelves

inline void newShelf(int w, int h, int can) {
  const int floorY = scrollQ >> 8;
  int o = 0;
  if (can && w != h && w < h) o = 1;  // lie flat: the lower roof
  const int ow = o ? h : w;
  const int oh = o ? w : h;
  int f = floorY;
  if (ns > 0) {
    const int t = sf[ns - 1] + sH[ns - 1];
    if (t > f) f = t;
  }
  if (ns == MAXS) {
    for (int k = 1; k < MAXS; k++) {
      sf[k - 1] = sf[k];
      sH[k - 1] = sH[k];
      su[k - 1] = su[k];
      sd[k - 1] = sd[k];
    }
    ns--;
  }
  const int k = ns++;
  const int dir = serial++ & 1;
  sf[k] = f;
  sH[k] = (uint8_t)oh;
  su[k] = (uint8_t)ow;
  sd[k] = (uint8_t)dir;
  pd = dir;
  px = dir ? SW - ow : 0;
  py = f;
  pw = ow;
  ph = oh;
}

// put the rectangle on shelf k in orientation o
inline void onShelf(int k, int o, int w, int h) {
  const int ow = o ? h : w;
  const int oh = o ? w : h;
  pd = sd[k];
  px = pd ? SW - su[k] - ow : su[k];
  py = sf[k];
  pw = ow;
  ph = oh;
  su[k] = (uint8_t)(su[k] + ow);
  if (oh > sH[k]) sH[k] = (uint8_t)oh;
}

inline void placeNextFit(int w, int h, int can) {
  const int nor = can && w != h ? 2 : 1;
  const int k = ns - 1;
  int bo = -1;
  int binc = 1 << 30;
  if (k >= 0)
    for (int o = 0; o < nor; o++) {
      const int ow = o ? h : w;
      const int oh = o ? w : h;
      if (su[k] + ow <= SW) {
        const int inc = oh > sH[k] ? oh - sH[k] : 0;
        if (inc < binc) {
          binc = inc;
          bo = o;
        }
      }
    }
  if (bo >= 0) onShelf(k, bo, w, h);
  else newShelf(w, h, can);
}

inline void placeFirstFit(int w, int h, int can) {
  const int nor = can && w != h ? 2 : 1;
  const int floorY = scrollQ >> 8;
  for (int k = 0; k < ns; k++) {
    if (sf[k] < floorY) continue;
    int bo = -1;
    int bs = 1 << 30;
    for (int o = 0; o < nor; o++) {
      const int ow = o ? h : w;
      const int oh = o ? w : h;
      if (su[k] + ow <= SW && oh <= sH[k] && sH[k] - oh < bs) {
        bs = sH[k] - oh;
        bo = o;
      }
    }
    if (bo >= 0) {
      onShelf(k, bo, w, h);
      return;
    }
  }
  newShelf(w, h, can);
}

// ---- the skyline

inline void skyMerge() {
  int n = 0;
  for (int i = 0; i < nk; i++) {
    if (n > 0 && ky[n - 1] == ky[i]) {
      kw[n - 1] += kw[i];
    } else {
      kx[n] = kx[i];
      ky[n] = ky[i];
      kw[n] = kw[i];
      n++;
    }
  }
  nk = n;
}

// the rectangle's cell lands on [x, x + ow) with its top at ytop
inline void skyInsert(int x, int ow, int ytop) {
  const int e = x + ow;
  int n = 0;
  bool done = false;
  for (int i = 0; i < nk; i++) {
    const int sx = kx[i];
    const int ex = sx + kw[i];
    if (ex <= x) {
      tx[n] = sx; ty[n] = ky[i]; tw[n++] = kw[i];
    } else if (sx >= e) {
      if (!done) { tx[n] = x; ty[n] = ytop; tw[n++] = ow; done = true; }
      tx[n] = sx; ty[n] = ky[i]; tw[n++] = kw[i];
    } else {
      if (sx < x) { tx[n] = sx; ty[n] = ky[i]; tw[n++] = x - sx; }
      if (!done) { tx[n] = x; ty[n] = ytop; tw[n++] = ow; done = true; }
      if (ex > e) { tx[n] = e; ty[n] = ky[i]; tw[n++] = ex - e; }
    }
  }
  if (!done) { tx[n] = x; ty[n] = ytop; tw[n++] = ow; }
  for (int i = 0; i < n; i++) {
    kx[i] = tx[i];
    ky[i] = ty[i];
    kw[i] = tw[i];
  }
  nk = n;
  skyMerge();
}

inline void placeSkyline(int w, int h, int can, bool minWaste) {
  const int nor = can && w != h ? 2 : 1;
  const int floorY = scrollQ >> 8;
  bool raised = false;
  for (int i = 0; i < nk; i++)
    if (ky[i] < floorY) {
      ky[i] = floorY;
      raised = true;
    }
  if (raised) skyMerge();
  int bx = -1, by = 0, bo = 0, k1 = 0, k2 = 0, k3 = 0;
  for (int o = 0; o < nor; o++) {
    const int ow = o ? h : w;
    const int oh = o ? w : h;
    for (int i = 0; i < nk; i++)
      for (int side = 0; side < 2; side++) {
        // the cell's left side on the segment's left end, or its right side on the segment's right end
        const int x = side ? kx[i] + kw[i] - ow : kx[i];
        if (x < 0 || x + ow > SW || (side && x == kx[i])) continue;
        const int e = x + ow;
        int j0 = 0;
        while (kx[j0] + kw[j0] <= x) j0++;
        int y = ky[j0];
        int j = j0;
        while (kx[j] + kw[j] < e) {
          j++;
          if (ky[j] > y) y = ky[j];
        }
        const int tp = y + oh;
        int a, b;
        if (minWaste) {
          int waste = 0;
          for (int q = j0; q <= j; q++) {
            const int lo = kx[q] > x ? kx[q] : x;
            const int hi = kx[q] + kw[q] < e ? kx[q] + kw[q] : e;
            waste += (y - ky[q]) * (hi - lo);
          }
          a = tp > top ? 1000000 + tp : waste;
          b = tp;
        } else {
          a = tp;
          b = y;
        }
        const int c = lean ? -x : x;
        if (bx < 0 || a < k1 || (a == k1 && (b < k2 || (b == k2 && c < k3)))) {
          bx = x; by = y; bo = o; k1 = a; k2 = b; k3 = c;
        }
      }
  }
  const int ow = bo ? h : w;
  const int oh = bo ? w : h;
  px = bx;
  py = by;
  pw = ow;
  ph = oh;
  skyInsert(bx, ow, by + oh);
}

// ---- the stack

inline void spawn() {
  const int can = pick();
  const int w = pw;
  const int h = ph;
  pd = 0;
  if (curMethod < 2) placeSkyline(w, h, can, curMethod == 1);
  else if (curMethod == 2) placeFirstFit(w, h, can);
  else placeNextFit(w, h, can);
  if (nr == MAXR) {
    for (int i = 1; i < MAXR; i++) {
      rx[i - 1] = rx[i]; ry[i - 1] = ry[i]; rw[i - 1] = rw[i];
      rh[i - 1] = rh[i]; rc[i - 1] = rc[i]; rt[i - 1] = rt[i];
    }
    nr--;
  }
  const int i = nr++;
  const int area = pw * ph;
  int c = 0;
  while (c < 5 && area >= CLS[c]) c++;
  rx[i] = (uint8_t)px;
  ry[i] = py;
  rw[i] = (uint8_t)pw;
  rh[i] = (uint8_t)ph;
  rc[i] = (uint8_t)((c + 1) | (pd << 7));
  rt[i] = tnow;
  if (py + ph > top) top = py + ph;
  spawned++;
  int gap = INT_BASE_US + w * h * INT_AREA_US;
  if (gap > INT_MAX_US) gap = INT_MAX_US;
  hold += gap;
}

// has the packing filled the panel: the top of the shelves, or the mean height of the skyline
inline bool full() {
  if (spawned >= 400 || top >= 180) return true;
  if (curMethod >= 2) return ns > 0 && sf[ns - 1] >= 104;
  int area = 0;
  for (int i = 0; i < nk; i++) area += ky[i] * kw[i];
  return area >= 118 * SW;
}

// forget the stack and start it again at the knobs' settings
inline void rebuild() {
  nr = 0;
  nb = 0;
  ns = 0;
  serial = 0;
  batchNo = 0;
  lean = 0;
  nk = 1;
  kx[0] = 0;
  ky[0] = 0;
  kw[0] = SW;
  scrollQ = 0;
  top = 0;
  spawned = 0;
  filling = true;
  catchAcc = 0;
  hold = 0;
  curMethod = want >> 13;
  curSpread = (want >> 9) & 15;
  curSort = (want >> 5) & 15;
  curTurn = want & 31;
  // the sizes the spread asks for
  const int L = curSpread;
  huge16 = HUGE_P[L];
  dLo = D_LO[L];
  dSpan = D_SPAN[L];
  aq = 4 + ((44 * L) >> 3);
  sort16 = curSort * 8192;
}

inline void retire() {
  const int sc = scrollQ >> 8;
  int n = 0;
  for (int i = 0; i < nr; i++)
    if (ry[i] + rh[i] > sc) {
      if (n != i) {
        rx[n] = rx[i]; ry[n] = ry[i]; rw[n] = rw[i];
        rh[n] = rh[i]; rc[n] = rc[i]; rt[n] = rt[i];
      }
      n++;
    }
  nr = n;
  n = 0;
  for (int k = 0; k < ns; k++)
    if (sf[k] + sH[k] > sc) {
      if (n != k) {
        sf[n] = sf[k]; sH[n] = sH[k]; su[n] = su[k]; sd[n] = sd[k];
      }
      n++;
    }
  ns = n;
  // long runs: bring the heights back down
  if (sc >= 3072) {
    for (int i = 0; i < nr; i++) ry[i] -= 2048;
    for (int k = 0; k < ns; k++) sf[k] -= 2048;
    for (int i = 0; i < nk; i++) ky[i] -= 2048;
    top -= 2048;
    scrollQ -= 2048 * 256;
  }
}

void setup() {
  EXP[0] = 8192;
  for (int i = 1; i < 385; i++) EXP[i] = (int32_t)(((uint64_t)EXP[i - 1] * 66250u + 32768u) >> 16);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &method, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &spread, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &presort, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &turn, 0.0f, 1.0f, 1.0f / 48.0f);
  const int w = (PFMath::ifloor(method + 0.5f) << 13) | (PFMath::ifloor(spread * 2.0f + 0.5f) << 9) |
                (PFMath::ifloor(presort * 8.0f + 0.5f) << 5) | PFMath::ifloor(turn * 16.0f + 0.5f);
  const int us = (int)(dt * 1000000.0f + 0.5f);

  if (w != pendKey) {
    pendKey = w;
    pend = 0;
  } else if (w != want) {
    pend += us;
  }
  if (w != want || !ready) {
    if (!ready || pend >= DEBOUNCE_US) {
      want = w;
      turn16 = (w & 31) << 12;
      ready = true;
      rebuild();
    }
  }
  tnow += (uint32_t)us;

  int guard = 0;
  if (filling) {
    catchAcc += us;
    while (catchAcc >= CATCH_US && filling && guard++ < 48) {
      catchAcc -= CATCH_US;
      spawn();
      if (full()) {
        filling = false;
        hold = 120000;
      }
    }
  } else {
    hold -= us;
    while (hold <= 0 && guard++ < 48) spawn();
  }

  // follow the stack's top once the panel is full
  if (!filling) {
    int target = curMethod >= 2 ? (ns > 0 ? sf[ns - 1] + SHELF_ROWS - FRAME_H : 0) : top - FRAME_H - OVER;
    if (target < 0) target = 0;
    const int diff = target * 256 - scrollQ;
    if (diff > 0) scrollQ += (int)(((int64_t)diff * (us < 50000 ? us : 50000)) / TAU_US);
  }
  retire();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  memset(img, 0, sizeof(img));
  const int sc = scrollQ >> 8;
  const bool slideDown = curMethod < 2;
  for (int i = 0; i < nr; i++) {
    const uint32_t age = tnow - rt[i];
    int off = 0;
    if (age < SLIDE_US) {
      const int q = 256 - (int)((age * 256u) / SLIDE_US);
      off = (SLIDE_D * q * q * q) >> 24;
    }
    const int cc = rc[i];
    const int x0 = rx[i] + (slideDown ? 0 : (cc >> 7) ? -off : off);
    const int y0 = ry[i] + (slideDown ? off : 0);
    int xa = x0;
    int xb = x0 + rw[i] - 1;  // the seam is the cell's last column
    xa = xa < 0 ? 0 : xa;
    xb = xb > FRAME_W ? FRAME_W : xb;
    if (xb <= xa) continue;
    // world rows y0 .. y0 + h - 2 are lit; row 127 of the panel is world row sc
    int ra = 127 - (y0 + rh[i] - 2 - sc);
    int rb = 127 - (y0 - sc) + 1;
    ra = ra < 0 ? 0 : ra;
    rb = rb > FRAME_H ? FRAME_H : rb;
    const uint8_t c = (uint8_t)(cc & 15);
    for (int r = ra; r < rb; r++) memset(img + r * FRAME_W + xa, c, (size_t)(xb - xa));
  }
  const uint8_t* p = img;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int k = *p++ * 3;
      PFCanvas::setPixel(x, y, PAL[k], PAL[k + 1], PAL[k + 2]);
    }
  PFCanvas::present();
}
}  // namespace StripPacking
