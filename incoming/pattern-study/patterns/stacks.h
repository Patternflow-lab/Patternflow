// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Stacks
// Author:  patternflow-lab
// Lineage: original, pattern round 589
// Twin:    incoming/pattern-study/patterns/stacks.js (the JavaScript is the source of truth)
//
// The device's copy of Stacks, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds half a sine of 4096 steps and
// takes the frame's R, G and B as bytes from PFMem, 24 KB. The first update
// makes 256 books, stocks the case and runs 1800 ticks, thirty seconds of the
// library, before the first frame. A tick, 60 a second, counts down to the
// next loan or return, steps the books in a hand, pushes each shelf from the
// left and finds the runs of touching books and the angle each run tips to.
// A return looks through every book on the shelves twice to find its slot,
// at most 256 each time, and that happens about once a second. A frame fills
// the back of the case a row at a time and draws each book: an upright one a
// column at a time, from the light of each of its rows and the roundness of
// each column worked out once per book, a leaning one inside its turned box,
// with one soft LED at the edge. A leaning book divides six times, not once a
// row: where its four sides cross each row steps down as a quotient and a
// remainder. The board estimate is 7.0 ms at the opening and 9.8 ms at the
// heaviest of eleven settings, Shelves at 4, where eight shelves hold about
// 200 books. Statics are 17.3 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Stacks {
const char* NAME = "Stacks";
const char* const KNOB_LABELS[4] = {"Order", "Shelves", "Room", "Loans"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int NBK = 256;
constexpr int MS = 32;
constexpr int NSMAX = 8;
constexpr int WARM = 1800;
constexpr int32_t XL = 256, XR = 63 * 256;
constexpr int32_t PULL = 24, INS = 30;
constexpr int32_t AMAX = 600;

// a spine across its width, sixteen steps: the lamps are up to the left, so it dims toward its right edge,
// and its first column is the dark crack against the book before it
constexpr int32_t RN[16] = {256, 256, 256, 256, 256, 256, 252, 248, 242, 236, 228, 220, 210, 198, 184, 168};
constexpr int32_t SEAM = 136;
// a leaning book shows its seam darker, or a run of one colour leaning together reads as one mass
constexpr int32_t SEAML = 72;
// the light across a spine at u (1/256 LED from its left side), the crack as deep as the share of the book's first LED in this one,
// so a book sliding by part of an LED moves its crack smoothly instead of flicking it from column to column
// n over d rounded down, for d above zero, the same in JavaScript and C
static inline int32_t fq(int32_t n, int32_t d) {
  const int32_t q = n / d;
  return n - q * d < 0 ? q - 1 : q;
}
static inline int32_t spine(int32_t u, int32_t ui, int32_t seam) {
  const int32_t r = RN[ui];
  if (u >= 384) return r;
  int32_t sw = u < 128 ? u + 128 : 384 - u;
  if (sw < 0) sw = 0;
  return r - (((r - seam) * sw) >> 8);
}
// a book every so many ticks, from a quiet desk to a busy one
constexpr int32_t EG[17] = {560, 420, 310, 230, 170, 126, 94, 70, 52, 40, 31, 25, 20, 17, 15, 13, 12};

// knobs, opening where the Lab opens them
float orderK = 0.0f;
float shelvesK = 2.0f;
float roomK = 0.0f;
float loansK = 0.06f;

static int16_t SN[2048];  // the first half of a sine of 4096 steps, 16384 at its peak; nothing reads the second half

static int16_t KEY[NBK];
static uint8_t CR[NBK], CG[NBK], CB[NBK];
static uint8_t HF[NBK], WF[NBK], STY[NBK], LBL[NBK];
static int16_t HT[NBK];
static int32_t WD[NBK];
static int32_t X[NBK], OCC[NBK];
static int8_t SHF[NBK];
static uint8_t STA[NBK], GO[NBK], PRI[NBK];
static int32_t TMR[NBK], TH[NBK], OM[NBK], TG[NBK];
static int8_t DR[NBK], LD[NBK];
static uint8_t BL[NSMAX * MS];
static int32_t CNT[NSMAX], BE[NSMAX], BT[NSMAX + 1], BASE[NSMAX];
static int16_t SHR[H];
static uint8_t BGR[H * 3];
static uint8_t ARR[NBK];
static uint8_t* FR = nullptr;  // the frame's red, from PFMem
static uint8_t* FG = nullptr;  // green, from PFMem
static uint8_t* FB = nullptr;  // blue, from PFMem

static int32_t init = 0;
static uint32_t rs = 1;
static int32_t acc = 0;
static int32_t ns = 0, maxh = 0, beh = 0;
static int32_t ov = 0, rv = 0, lv = 0, pm = 0, qf = 0;
static int32_t et = 60, eg = 60;
static int32_t ct = 600, cn = 0;
static uint32_t tc = 0;
static int32_t tt = 600, ts = -1, tp = 0, tx = 0, ti = 0, tk = 0;

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    SN[i] = (int16_t)((v * 65536) / (5242880 - v));
  }
}

static void books() {
  for (int i = 0; i < NBK; i++) {
    if (rndi(100) < 9) {
      const int32_t t = rndi(3);
      const int32_t c0 = t == 0 ? 64 : t == 1 ? 136 : 222;
      const int32_t c1 = t == 0 ? 60 : t == 1 ? 132 : 210;
      const int32_t c2 = t == 0 ? 66 : t == 1 ? 126 : 182;
      CR[i] = (uint8_t)c0;
      CG[i] = (uint8_t)c1;
      CB[i] = (uint8_t)c2;
      KEY[i] = (int16_t)(1600 + t * 16 + rndi(16));
    } else {
      const int32_t h = rndi(1536);
      const int32_t sa = 70 + rndi(130);
      const int32_t v = 130 + rndi(116);
      const int32_t f = h & 255;
      const int32_t p = (v * (255 - sa)) / 255;
      const int32_t qq = (v * (255 - (sa * f) / 255)) / 255;
      const int32_t t = (v * (255 - (sa * (255 - f)) / 255)) / 255;
      const int32_t sec = h >> 8;
      int32_t r, g, b;
      if (sec == 0) {
        r = v; g = t; b = p;
      } else if (sec == 1) {
        r = qq; g = v; b = p;
      } else if (sec == 2) {
        r = p; g = v; b = t;
      } else if (sec == 3) {
        r = p; g = qq; b = v;
      } else if (sec == 4) {
        r = t; g = p; b = v;
      } else {
        r = v; g = p; b = qq;
      }
      CR[i] = (uint8_t)r;
      CG[i] = (uint8_t)g;
      CB[i] = (uint8_t)b;
      KEY[i] = (int16_t)h;
    }
    HF[i] = (uint8_t)rndi(256);
    WF[i] = (uint8_t)rndi(256);
    STY[i] = (uint8_t)rndi(3);
    LBL[i] = rndi(10) < 7 ? 1 : 0;
    STA[i] = 4;
    SHF[i] = -1;
  }
}

// the case for ns shelves: where each bay starts, where each board is, and how big the books come out
static void geometry() {
  for (int32_t k = 0; k <= ns; k++) BT[k] = (k * H) / ns;
  for (int32_t k = 0; k < ns; k++) BASE[k] = BT[k + 1] - 2;
  maxh = H / ns - 4;
  beh = (maxh * 140) >> 8;
  for (int i = 0; i < NBK; i++) {
    HT[i] = (int16_t)((maxh * (150 + ((HF[i] * 106) >> 8))) >> 8);
    int32_t w = (maxh * (30 + ((WF[i] * 32) >> 8)) + 128) >> 8;
    if (w < 2) w = 2;
    WD[i] = w << 8;
  }
  // the back of each bay darkens toward the board above it, which shades it from the lamps
  for (int32_t k = 0; k < ns; k++) {
    const int32_t top = BT[k], bh = BASE[k] - top;
    for (int32_t y = top; y < BASE[k]; y++) {
      const int32_t r = y - top;
      const int32_t lim = (bh * 90) >> 8;
      SHR[y] = (int16_t)(r >= lim ? 256 : 150 + (r * 106) / lim);
      const int32_t v = (SHR[y] * 44) >> 8;
      BGR[y * 3] = (uint8_t)v;
      BGR[y * 3 + 1] = (uint8_t)((v * 168) >> 8);
      BGR[y * 3 + 2] = (uint8_t)((v * 108) >> 8);
    }
    const int32_t b = BASE[k];
    SHR[b] = 256;
    SHR[b + 1] = 256;
    BGR[b * 3] = 176;
    BGR[b * 3 + 1] = 124;
    BGR[b * 3 + 2] = 76;
    BGR[b * 3 + 3] = 112;
    BGR[b * 3 + 4] = 74;
    BGR[b * 3 + 5] = 44;
  }
  BGR[0] = 96;
  BGR[1] = 64;
  BGR[2] = 38;
}

static inline int32_t fillOf(int32_t v) { return v < 0 ? 216 - ((v * 20) >> 8) : 216 - ((v * 66) >> 8); }
static inline int32_t loanOf(int32_t v) { return v < 0 ? 20 + ((v * 18) >> 8) : 20 + ((v * 44) >> 8); }
static inline int32_t misOf(int32_t v) {
  const int32_t m = (256 - v) >> 1;
  return (m * m * m) >> 16;
}
// the stock the case holds, on the shelves and out on loan, in LEDs of shelf
static int32_t wantPx() {
  const int32_t shelfPx = (ns * 62 * fillOf(rv)) >> 8;
  return (shelfPx * 256) / (256 - qf);
}
static int32_t heldPx() {
  int32_t t = 0;
  for (int i = 0; i < NBK; i++)
    if (STA[i] != 4) t += WD[i] >> 8;
  return t;
}

static void removeAt(int32_t k, int32_t idx) {
  const int32_t o = k * MS;
  for (int32_t i = idx; i < CNT[k] - 1; i++) BL[o + i] = BL[o + i + 1];
  CNT[k]--;
  if (k == ts && idx < ti) ti--;
}
static void insertAt(int32_t k, int32_t idx, int32_t b) {
  const int32_t o = k * MS;
  for (int32_t i = CNT[k]; i > idx; i--) BL[o + i] = BL[o + i - 1];
  BL[o + idx] = (uint8_t)b;
  CNT[k]++;
  if (k == ts && idx <= ti) {
    ts = -1;
    tt = 240;
  }
}
static inline int32_t edge(int32_t b) { return X[b] + OCC[b]; }

// lay the books of ARR[0..n) into the shelves, each shelf about an equal share, packed from the left
static void distribute(int32_t n) {
  int32_t total = 0;
  for (int32_t i = 0; i < n; i++) total += WD[ARR[i]];
  for (int k = 0; k < NSMAX; k++) {
    CNT[k] = 0;
    BE[k] = -1;
  }
  int32_t k = 0, x = XL, sum = 0;
  for (int32_t i = 0; i < n; i++) {
    const int32_t b = ARR[i];
    const int32_t w = WD[b];
    const int32_t share = (total / ns) * (k + 1);
    if (k < ns - 1 && (sum + (w >> 1) > share || x + w > XR)) {
      k++;
      x = XL;
    }
    if (x + w > XR || CNT[k] >= MS) {
      STA[b] = 1;
      SHF[b] = -1;
      PRI[b] = 1;
      continue;
    }
    BL[k * MS + CNT[k]] = (uint8_t)b;
    CNT[k]++;
    X[b] = x;
    OCC[b] = w;
    SHF[b] = (int8_t)k;
    STA[b] = 0;
    TH[b] = 0;
    OM[b] = 0;
    DR[b] = 0;
    x += w;
    sum += w;
  }
}
static void bookends() {
  for (int32_t k = 0; k < ns; k++) {
    const int32_t n = CNT[k];
    const int32_t e = n > 0 ? edge(BL[k * MS + n - 1]) : XL;
    BE[k] = XR - e >= 768 ? e : -1;
  }
}

// the run of touching books that holds position idx on shelf k
static void runAt(int32_t k, int32_t idx, int32_t& a, int32_t& e) {
  const int32_t o = k * MS;
  a = idx;
  e = idx;
  while (a > 0 && X[BL[o + a]] - edge(BL[o + a - 1]) < 64) a--;
  while (e < CNT[k] - 1 && X[BL[o + e + 1]] - edge(BL[o + e]) < 64) e++;
}
// a book has come off shelf k at idx: one of the two runs beside the gap is free to tip into it
static void tipInto(int32_t k, int32_t idx) {
  const int32_t o = k * MS;
  const int32_t n = CNT[k];
  const bool right = idx < n, left = idx > 0;
  if (!right && !left) return;
  const int32_t side = right && left ? rndi(2) : right ? 0 : 1;
  int32_t a, e;
  if (side == 0) {
    runAt(k, idx, a, e);
    for (int32_t i = a; i <= e; i++) DR[BL[o + i]] = -1;
  } else {
    runAt(k, idx - 1, a, e);
    for (int32_t i = a; i <= e; i++) DR[BL[o + i]] = 1;
  }
}

static void build(int32_t n, bool gaps) {
  distribute(n);
  bookends();
  if (gaps) {
    // the books out on loan leave their slots empty
    for (int32_t k = 0; k < ns; k++) {
      for (int32_t i = CNT[k] - 1; i >= 0; i--) {
        const int32_t b = BL[k * MS + i];
        if (rndi(256) < qf) {
          removeAt(k, i);
          STA[b] = 1;
          SHF[b] = -1;
          tipInto(k, i);
        }
      }
    }
  }
}

static int32_t stock() {
  // the case is stocked from the start of the collection until it holds what Room and Loans ask
  const int32_t want = wantPx();
  int32_t t = 0, n = 0;
  for (int32_t i = 0; i < NBK && t < want; i++) {
    ARR[n++] = (uint8_t)i;
    t += WD[i] >> 8;
  }
  // in order of colour, light to dark within a hue band, with the neutrals at the end
  for (int32_t a = 1; a < n; a++) {
    const uint8_t v = ARR[a];
    int32_t b = a - 1;
    while (b >= 0 && KEY[ARR[b]] > KEY[v]) {
      ARR[b + 1] = ARR[b];
      b--;
    }
    ARR[b + 1] = v;
  }
  // and as many out of place as Order lets the desk put back anywhere
  for (int32_t a = 0; a < n; a++) {
    if (rndi(512) < pm) {
      const int32_t j = rndi(n);
      const uint8_t t2 = ARR[a];
      ARR[a] = ARR[j];
      ARR[j] = t2;
    }
  }
  return n;
}

// where a book goes back: its own place by colour, or wherever there is a gap that takes it
static bool place(int32_t b, bool mis) {
  const int32_t w = WD[b];
  int32_t k = -1, idx = 0;
  if (!mis) {
    // its own place: the slot that leaves the fewest books on the wrong side of it, so one stray does not pull the returns after it
    const int32_t kb = KEY[b] * 256 + b;
    int32_t lt = 0;
    for (int32_t kk = 0; kk < ns; kk++) {
      for (int32_t i = 0; i < CNT[kk]; i++) {
        const int32_t c = BL[kk * MS + i];
        if (KEY[c] * 256 + c < kb) lt++;
      }
    }
    int32_t gb = 0, lb = 0, best = 1 << 20, room = 0;
    for (int32_t kk = 0; kk < ns; kk++) {
      const int32_t o = kk * MS, n = CNT[kk];
      for (int32_t i = 0; i <= n; i++) {
        const int32_t cost = gb + lt - lb;
        if (cost < best || (cost == best && !room)) {
          best = cost;
          k = kk;
          idx = i;
          const int32_t e = i > 0 ? edge(BL[o + i - 1]) : XL;
          room = i < n || XR - e >= w ? 1 : 0;
        }
        if (i < n) {
          const int32_t c = BL[o + i];
          if (KEY[c] * 256 + c > kb)
            gb++;
          else
            lb++;
        }
      }
    }
  } else {
    k = rndi(ns);
    const int32_t o = k * MS, n = CNT[k];
    int32_t best = -1;
    idx = rndi(n + 1);
    for (int32_t i = 0; i <= n; i++) {
      const int32_t l = i > 0 ? edge(BL[o + i - 1]) : XL;
      const int32_t r = i < n ? X[BL[o + i]] : BE[k] >= 0 ? BE[k] : XR;
      if (r - l >= w && r - l > best) {
        best = r - l;
        idx = i;
      }
    }
  }
  if (k == ts || CNT[k] >= MS) return false;
  const int32_t o = k * MS;
  X[b] = idx > 0 ? edge(BL[o + idx - 1]) : XL;
  insertAt(k, idx, b);
  SHF[b] = (int8_t)k;
  STA[b] = 3;
  TMR[b] = 0;
  OCC[b] = 0;
  TH[b] = 0;
  OM[b] = 0;
  DR[b] = 0;
  PRI[b] = 0;
  return true;
}

static bool pullOne(uint8_t go) {
  for (int t = 0; t < 8; t++) {
    const int32_t b = rndi(NBK);
    if (STA[b] == 0 && SHF[b] != ts) {
      STA[b] = 2;
      TMR[b] = 0;
      GO[b] = go;
      return true;
    }
  }
  return false;
}
static bool returnOne() {
  int32_t b = -1;
  const int32_t st = rndi(NBK);
  for (int32_t t = 0; t < NBK && b < 0; t++) {
    const int32_t c = (st + t) & (NBK - 1);
    if (STA[c] == 1 && PRI[c]) b = c;
  }
  for (int32_t t = 0; t < NBK && b < 0; t++) {
    const int32_t c = (st + t) & (NBK - 1);
    if (STA[c] == 1) b = c;
  }
  if (b < 0) return false;
  return place(b, !PRI[b] && rndi(256) < pm);
}

static void event() {
  int32_t out = 0, held = 0;
  for (int i = 0; i < NBK; i++) {
    if (STA[i] == 1) out++;
    if (STA[i] != 4) held++;
  }
  const int32_t want = (held * qf) >> 8;
  const bool borrow = out < want ? rndi(4) != 0 : rndi(4) == 0;
  if (borrow) {
    if (!pullOne(1)) returnOne();
  } else if (!returnOne())
    pullOne(1);
}

// keep the stock at what Room, Loans and Shelves ask: new books arrive through the desk, old ones are withdrawn
static void adjust() {
  const int32_t want = wantPx(), have = heldPx();
  const int32_t half = (maxh * 23) >> 8;
  if (have < want - half) {
    for (int32_t i = 0; i < NBK; i++) {
      if (STA[i] == 4) {
        STA[i] = 1;
        if (!place(i, rndi(256) < pm)) STA[i] = 4;
        return;
      }
    }
  } else if (have > want + half) {
    for (int32_t i = NBK - 1; i >= 0; i--) {
      if (STA[i] == 1) {
        STA[i] = 4;
        return;
      }
      if (STA[i] == 0 && SHF[i] != ts) {
        STA[i] = 2;
        TMR[i] = 0;
        GO[i] = 4;
        return;
      }
    }
  }
}

static int32_t occOf(int32_t k) {
  int32_t t = 0;
  for (int32_t i = 0; i < CNT[k]; i++) t += WD[BL[k * MS + i]];
  return t;
}
static void startTidy() {
  ts = rndi(ns);
  tp = XL;
  tx = XL;
  ti = 0;
  const int32_t k = ts - 1;
  tk = k >= 0 && CNT[k] > 0 ? KEY[BL[k * MS + CNT[k] - 1]] : -1;
}
// a hand runs along one shelf: closes the gaps, stands the leaning runs up, takes out what is out of order and sets the bookend
static void tidyStep() {
  const int32_t k = ts, o = k * MS;
  tp += 160;
  for (int guard = 0; guard < 4; guard++) {
    if (ti >= CNT[k]) {
      // at the end of the shelf the hand evens it with the shelf below: a book comes up, or one goes down
      const int32_t k2 = k + 1;
      if (k2 < ns && tp > tx + 256) {
        const int32_t a = occOf(k), c = occOf(k2);
        if (CNT[k2] > 0 && CNT[k] < MS) {
          const int32_t b2 = BL[k2 * MS];
          const int32_t w = WD[b2];
          if (STA[b2] == 0 && XR - tx >= w && c - a > w) {
            removeAt(k2, 0);
            BL[k * MS + CNT[k]] = (uint8_t)b2;
            CNT[k]++;
            X[b2] = tx;
            OCC[b2] = 0;
            STA[b2] = 3;
            TMR[b2] = 0;
            SHF[b2] = (int8_t)k;
            TH[b2] = 0;
            OM[b2] = 0;
            DR[b2] = 0;
            tx += w;
            ti = CNT[k];
            tp = tx - 2048;
            tipInto(k2, 0);
            return;
          }
        }
        if (CNT[k] > 0 && CNT[k2] < MS) {
          const int32_t bl = BL[k * MS + CNT[k] - 1];
          const int32_t w = WD[bl];
          if (STA[bl] == 0 && a - c > w) {
            removeAt(k, CNT[k] - 1);
            insertAt(k2, 0, bl);
            tx = X[bl];
            X[bl] = XL;
            OCC[bl] = 0;
            STA[bl] = 3;
            TMR[bl] = 0;
            SHF[bl] = (int8_t)k2;
            TH[bl] = 0;
            OM[bl] = 0;
            DR[bl] = 0;
            ti = CNT[k];
            tp = tx - 2048;
            return;
          }
        }
      }
      if (tp > tx + 1024) {
        BE[k] = XR - tx >= 768 ? tx : -1;
        ts = -1;
        tt = 900 + rndi(1200);
      }
      return;
    }
    const int32_t b = BL[o + ti];
    if (X[b] > tp || STA[b] != 0) return;
    // out of place: a book that breaks the order its two neighbours keep
    const int32_t nk = ti + 1 < CNT[k] ? KEY[BL[o + ti + 1]] : k + 1 < ns && CNT[k + 1] > 0 ? KEY[BL[o + MS]] : 4096;
    const int32_t kb = KEY[b];
    const bool mis = pm < 224 && tk <= nk && (kb < tk || kb > nk);
    if (mis) {
      STA[b] = 2;
      TMR[b] = 0;
      GO[b] = 1;
      PRI[b] = 1;
      ti++;
      continue;
    }
    if (X[b] > tx) {
      const int32_t d = X[b] - tx;
      X[b] -= d > 128 ? 128 : d;
      return;
    }
    DR[b] = 0;
    tk = kb;
    tx = edge(b);
    ti++;
  }
}

static int32_t asinA(int32_t g, int32_t h) {
  if (g >= h) return 1024;
  int32_t lo = 0, hi = 1024;
  while (lo < hi) {
    const int32_t m = (lo + hi) >> 1;
    if (SN[m] * (h >> 4) >= (g >> 4) * 16384)
      hi = m;
    else
      lo = m + 1;
  }
  return lo;
}
static int32_t atanA(int32_t g, int32_t hn) {
  int32_t lo = 0, hi = 1024;
  while (lo < hi) {
    const int32_t m = (lo + hi) >> 1;
    if (SN[m] * (hn >> 4) >= (g >> 4) * SN[m + 1024])
      hi = m;
    else
      lo = m + 1;
  }
  return lo;
}
static int32_t contact(int32_t g, int32_t h, int32_t hn) {
  const int32_t a1 = asinA(g, h), a2 = atanA(g, hn);
  const int32_t a = a1 < a2 ? a1 : a2;
  return (a > AMAX ? AMAX : a) << 4;
}

// how each run of touching books stands: upright, or tipped into the gap on the side it was left free on
static void lean(int32_t k) {
  const int32_t o = k * MS, n = CNT[k];
  const int32_t wall = (maxh + 8) << 8;
  int32_t prevEnd = XL, prevH = wall, prevRight = 0;
  int32_t j = 0;
  while (j < n) {
    int32_t e = j;
    while (e + 1 < n && X[BL[o + e + 1]] - edge(BL[o + e]) < 64) e++;
    const int32_t gl = X[BL[o + j]] - prevEnd;
    int32_t nextStart, nextH;
    if (e + 1 < n) {
      nextStart = X[BL[o + e + 1]];
      nextH = HT[BL[o + e + 1]] << 8;
    } else if (BE[k] >= 0) {
      nextStart = BE[k];
      nextH = beh << 8;
    } else {
      nextStart = XR;
      nextH = wall;
    }
    const int32_t gr = nextStart - edge(BL[o + e]);
    int32_t hasL = 0, hasR = 0, busy = 0;
    for (int32_t i = j; i <= e; i++) {
      const int32_t b = BL[o + i];
      if (DR[b] < 0) hasL = 1;
      if (DR[b] > 0) hasR = 1;
      if (STA[b] == 3) busy = 1;
    }
    int32_t d = 0, a = 0;
    if (!busy) {
      if (hasL && gl >= 64 && !prevRight)
        d = -1;
      else if (hasR && gr >= 64)
        d = 1;
    }
    if (d < 0)
      a = contact(gl, HT[BL[o + j]] << 8, prevH);
    else if (d > 0)
      a = contact(gr, HT[BL[o + e]] << 8, nextH);
    for (int32_t i = j; i <= e; i++) {
      const int32_t b = BL[o + i];
      if (DR[b] < 0 && gl < 64) DR[b] = 0;
      if (DR[b] > 0 && gr < 64) DR[b] = 0;
      TG[b] = a;
      if (d != 0) LD[b] = (int8_t)d;
    }
    prevRight = d > 0 ? 1 : 0;
    prevEnd = edge(BL[o + e]);
    prevH = HT[BL[o + e]] << 8;
    j = e + 1;
  }
  // tipping under gravity, a little bounce where a run lands on its neighbour, and pushed back up at once
  for (int32_t i = 0; i < n; i++) {
    const int32_t b = BL[o + i];
    const int32_t t = TG[b];
    int32_t th = TH[b];
    if (th < t) {
      OM[b] += 2 + ((SN[th >> 4] * 3000) >> 14) / HT[b];
      th += OM[b];
      if (th >= t) {
        th = t;
        OM[b] = -(OM[b] >> 2);
        if (OM[b] > -8) OM[b] = 0;
      }
    } else if (th > t) {
      const int32_t d = 48 + ((th - t) >> 4);
      th = th - d < t ? t : th - d;
      OM[b] = 0;
    }
    if (th < 0) th = 0;
    TH[b] = th;
    if (th == 0) LD[b] = 0;
  }
}

// a push from the left moves every book it reaches; what will not fit is handed down to the next shelf
static void push(int32_t k) {
  const int32_t o = k * MS;
  int32_t x = XL;
  for (int32_t i = 0; i < CNT[k]; i++) {
    const int32_t b = BL[o + i];
    if (X[b] < x) X[b] = x;
    x = edge(BL[o + i]);
  }
  while (CNT[k] > 0 && x > XR) {
    const int32_t n = CNT[k];
    const int32_t b = BL[o + n - 1];
    removeAt(k, n - 1);
    if (k + 1 < ns && CNT[k + 1] < MS && k + 1 != ts) {
      insertAt(k + 1, 0, b);
      X[b] = XL;
      OCC[b] = 0;
      STA[b] = 3;
      TMR[b] = 0;
      SHF[b] = (int8_t)(k + 1);
    } else {
      // no shelf below to take it: it goes on the cart with the loans
      STA[b] = 1;
      SHF[b] = -1;
    }
    TH[b] = 0;
    OM[b] = 0;
    DR[b] = 0;
    x = CNT[k] > 0 ? edge(BL[o + CNT[k] - 1]) : XL;
  }
  if (BE[k] >= 0) {
    if (BE[k] < x) BE[k] = x;
    if (BE[k] > XR - 256) BE[k] = -1;
  }
}

static void tick() {
  // the returns cart: every so often three to five books come back one after another
  if (--ct <= 0) {
    if (cn > 0) {
      returnOne();
      cn--;
      ct = cn > 0 ? 18 : eg * 14 + rndi(eg * 7);
    } else {
      cn = 3 + rndi(3);
      ct = 1;
    }
  }
  if (--et <= 0) {
    event();
    const int32_t g = eg;
    et = g - (g >> 2) + rndi(g >> 1);
  }
  if ((++tc & 7) == 0) adjust();
  if (ts < 0 && --tt <= 0) startTidy();
  if (ts >= 0) tidyStep();
  for (int32_t b = 0; b < NBK; b++) {
    const uint8_t st = STA[b];
    if (st == 2) {
      if (++TMR[b] >= PULL) {
        const int32_t k = SHF[b], o = k * MS;
        int32_t idx = 0;
        while (BL[o + idx] != b) idx++;
        removeAt(k, idx);
        STA[b] = GO[b];
        SHF[b] = -1;
        TH[b] = 0;
        OM[b] = 0;
        DR[b] = 0;
        tipInto(k, idx);
      }
    } else if (st == 3) {
      const int32_t t = ++TMR[b];
      OCC[b] = t >= INS ? WD[b] : (WD[b] * t) / INS;
      if (t >= INS) STA[b] = 0;
    }
  }
  for (int32_t k = 0; k < ns; k++) push(k);
  for (int32_t k = 0; k < ns; k++) lean(k);
}

void setup() {
  tables();
  if (!FR) FR = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!FG) FG = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &orderK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &shelvesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &roomK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &loansK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FR || !FG || !FB) return;
  ov = knob256(orderK, -256, 256);
  int32_t nk = 4 + ((knob256(shelvesK, 0, 1024) + 128) >> 8);
  if (nk > 8) nk = 8;
  rv = knob256(roomK, -256, 256);
  lv = knob256(loansK, -256, 256);
  pm = misOf(ov);
  qf = loanOf(lv);
  {
    const int32_t u = lv + 256;
    const int32_t i = u >> 5, f = u & 31;
    eg = i >= 16 ? EG[16] : EG[i] + (((EG[i + 1] - EG[i]) * f) >> 5);
  }
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    tc = 0;
    books();
    ns = nk;
    geometry();
    build(stock(), true);
    tt = 300 + rndi(900);
    ct = eg * 7 + rndi(eg * 7);
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nk != ns) {
    // a new case: the books on the shelves are laid into it in the order they stood
    int32_t n = 0;
    for (int32_t k = 0; k < ns; k++) {
      for (int32_t i = 0; i < CNT[k]; i++) {
        const int32_t b = BL[k * MS + i];
        if (STA[b] == 2) {
          STA[b] = GO[b];
          SHF[b] = -1;
        } else
          ARR[n++] = (uint8_t)b;
      }
    }
    ns = nk;
    ts = -1;
    geometry();
    build(n, false);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static int32_t RM[32];   // the light of each row of the book being drawn
static uint8_t DEC[32];  // which of its rows carry the label (1) and the cover's mark (2)

// one LED of a leaning book
static int32_t pbR, pbG, pbB, pbMR, pbMG, pbMB, pbW, pbIW, pbSty, pbBoost;
static bool pbWide;
static inline void px1(int32_t p, int32_t vi, int32_t u, int32_t cov) {
  const int32_t w = pbW;
  const uint8_t dec = DEC[vi];
  int32_t r = pbR, g = pbG, bl = pbB;
  if (dec != 0) {
    if ((dec & 1) && u >= 96 && w - u >= 96) {
      r = 226;
      g = 214;
      bl = 186;
    } else if ((dec & 2) && (pbSty != 0 || (pbWide && u >= 128 && w - u >= 128))) {
      r = pbMR;
      g = pbMG;
      bl = pbMB;
    }
  }
  int32_t ui = (u * pbIW) >> 16;
  ui = ui < 0 ? 0 : ui > 15 ? 15 : ui;
  const int32_t m = (RM[vi] * ((spine(u, ui, SEAML) * pbBoost) >> 8)) >> 8;
  r = (r * m) >> 8;
  g = (g * m) >> 8;
  bl = (bl * m) >> 8;
  if (r > 255) r = 255;
  if (g > 255) g = 255;
  if (bl > 255) bl = 255;
  if (cov >= 256) {
    FR[p] = (uint8_t)r;
    FG[p] = (uint8_t)g;
    FB[p] = (uint8_t)bl;
  } else {
    FR[p] = (uint8_t)((r * cov + FR[p] * (256 - cov)) >> 8);
    FG[p] = (uint8_t)((g * cov + FG[p] * (256 - cov)) >> 8);
    FB[p] = (uint8_t)((bl * cov + FB[p] * (256 - cov)) >> 8);
  }
}

// one book into the frame: upright books by columns, leaning ones by their box, with a soft edge one LED wide
static void book(int32_t b, int32_t k, int32_t lift, int32_t boost, int32_t cx) {
  const int32_t h = HT[b], w = WD[b];
  const int32_t base = BASE[k] - lift;
  const int32_t x = cx;
  const int32_t a = TH[b] >> 4;
  const int32_t cr = CR[b], cg = CG[b], cbl = CB[b];
  const int32_t sty = STY[b], lbl = LBL[b];
  // each row's light, brighter down the spine and darker in the shadow of the board above,
  // and which rows carry the call-number label (1) and the cover's own mark (2)
  const int32_t lb = (h * 10) >> 7;
  const int32_t t0 = (h * 158) >> 8, t1 = (h * 205) >> 8;
  const int32_t g1 = h - 3, g2 = (h * 52) >> 8;
  const int32_t pb = h - ((h * 42) >> 8);
  const int32_t ih = (41 << 16) / h;
  for (int32_t vi = 0; vi < h; vi++) {
    RM[vi] = ((215 + ((vi * ih) >> 16)) * SHR[BASE[k] - 1 - vi]) >> 8;
    uint8_t d = lbl && (vi == lb || vi == lb + 1) ? 1 : 0;
    if (sty == 0 ? vi >= t0 && vi < t1 : sty == 1 ? vi == g1 || vi == g2 : vi >= pb) d |= 2;
    DEC[vi] = d;
  }
  // the mark: a title block lighter on a dark cloth and darker on a light one, gilt bands, a paperback's pale top
  int32_t mr, mg, mb;
  if (sty == 0) {
    if (cr + cg + cbl < 300) {
      mr = cr + ((255 - cr) >> 2);
      mg = cg + ((255 - cg) >> 2);
      mb = cbl + ((255 - cbl) >> 2);
    } else {
      mr = (cr * 150) >> 8;
      mg = (cg * 150) >> 8;
      mb = (cbl * 150) >> 8;
    }
  } else if (sty == 1) {
    // gilt bands, or on a pale cloth where gold barely shows, dark leather ones
    const bool pale = cr + cg + cbl > 560;
    mr = pale ? 92 : 214;
    mg = pale ? 58 : 170;
    mb = pale ? 38 : 80;
  } else if (cr + cg + cbl > 560) {
    // a pale paperback carries its publisher's band in colour instead, or its top would vanish into it
    const int32_t pc = b % 3;
    mr = pc == 0 ? 178 : pc == 1 ? 52 : 212;
    mg = pc == 0 ? 58 : pc == 1 ? 92 : 128;
    mb = pc == 0 ? 46 : pc == 1 ? 150 : 40;
  } else {
    mr = 232;
    mg = 228;
    mb = 214;
  }
  const bool wide = w >= 768;
  // sixteenths of the width by a multiply instead of a division
  const int32_t iw = 1048576 / w;
  if (a == 0) {
    int32_t c0 = x >> 8, c1 = (x + w - 1) >> 8;
    if (c0 < 0) c0 = 0;
    if (c1 > W - 1) c1 = W - 1;
    for (int32_t c = c0; c <= c1; c++) {
      const int32_t l = c << 8;
      const int32_t lo = l > x ? l : x, hi = l + 256 < x + w ? l + 256 : x + w;
      const int32_t cov = hi - lo;
      if (cov <= 0) continue;
      const int32_t u = l + 128 - x;
      const bool inL = u >= 96 && w - u >= 96;
      const bool inM = sty != 0 || (wide && u >= 128 && w - u >= 128);
      int32_t ui = (u * iw) >> 16;
      ui = ui < 0 ? 0 : ui > 15 ? 15 : ui;
      const int32_t cm = (spine(u, ui, SEAM) * boost) >> 8;
      int32_t vi = 0, p = (base - 1) * W + c;
      for (; vi < h && p >= 0; vi++, p -= W) {
        const uint8_t dec = DEC[vi];
        int32_t r = cr, g = cg, bl = cbl;
        if ((dec & 1) && inL) {
          r = 226;
          g = 214;
          bl = 186;
        } else if ((dec & 2) && inM) {
          r = mr;
          g = mg;
          bl = mb;
        }
        const int32_t m = (RM[vi] * cm) >> 8;
        r = (r * m) >> 8;
        g = (g * m) >> 8;
        bl = (bl * m) >> 8;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (bl > 255) bl = 255;
        if (cov >= 256) {
          FR[p] = (uint8_t)r;
          FG[p] = (uint8_t)g;
          FB[p] = (uint8_t)bl;
        } else {
          FR[p] = (uint8_t)((r * cov + FR[p] * (256 - cov)) >> 8);
          FG[p] = (uint8_t)((g * cov + FG[p] * (256 - cov)) >> 8);
          FB[p] = (uint8_t)((bl * cov + FB[p] * (256 - cov)) >> 8);
        }
      }
    }
    return;
  }
  pbR = cr;
  pbG = cg;
  pbB = cbl;
  pbMR = mr;
  pbMG = mg;
  pbMB = mb;
  pbW = w;
  pbIW = iw;
  pbSty = sty;
  pbBoost = boost;
  pbWide = wide;
  const int32_t d = LD[b];
  const int32_t sn = SN[a], cs = SN[a + 1024];
  const int32_t hq = h << 8;
  const int32_t px = d < 0 ? x : x + w;
  const int32_t by = base << 8;
  const int32_t reach = ((hq * sn) >> 14) + 256;
  const int32_t span = ((w * cs) >> 14) + 256;
  int32_t c0, c1;
  if (d < 0) {
    c0 = (px - reach) >> 8;
    c1 = (px + span) >> 8;
  } else {
    c0 = (px - span) >> 8;
    c1 = (px + reach) >> 8;
  }
  const int32_t top = (((w * sn) >> 14) + ((hq * cs) >> 14) + 256) >> 8;
  if (c0 < 0) c0 = 0;
  if (c1 > W - 1) c1 = W - 1;
  int32_t r0 = base - 1 - top;
  if (r0 < 0) r0 = 0;
  // the columns a row can touch are the centres between where the turned box's four sides cross it;
  // each crossing steps from row to row as a quotient and a remainder instead of being divided again
  const int32_t dy0 = by - (r0 << 8) - 128;
  const int32_t n1 = -65536 * 64 - dy0 * sn, n2 = (w + 256) * 16384 - dy0 * sn;
  const int32_t n3 = dy0 * cs - (hq + 128) * 16384, n4 = 128 * 16384 + dy0 * cs;
  int32_t q1 = fq(n1, cs), q2 = fq(n2, cs), q3 = fq(n3, sn), q4 = fq(n4, sn);
  int32_t e1 = n1 - q1 * cs, e2 = n2 - q2 * cs, e3 = n3 - q3 * sn, e4 = n4 - q4 * sn;
  const int32_t ss = 256 * sn, sc = -256 * cs;
  const int32_t qa = fq(ss, cs), ea = ss - qa * cs, qb = fq(sc, sn), eb = sc - qb * sn;
  for (int32_t y = r0; y < base; y++) {
    const int32_t dy = by - (y << 8) - 128;
    const int32_t lo = q1 > q3 ? q1 : q3;
    const int32_t hi = q2 < q4 ? q2 : q4;
    q1 += qa;
    e1 += ea;
    if (e1 >= cs) {
      e1 -= cs;
      q1++;
    }
    q2 += qa;
    e2 += ea;
    if (e2 >= cs) {
      e2 -= cs;
      q2++;
    }
    q3 += qb;
    e3 += eb;
    if (e3 >= sn) {
      e3 -= sn;
      q3++;
    }
    q4 += qb;
    e4 += eb;
    if (e4 >= sn) {
      e4 -= sn;
      q4++;
    }
    int32_t a0, a1;
    if (d < 0) {
      a0 = (lo + px - 128 + 255) >> 8;
      a1 = (hi + px - 128) >> 8;
    } else {
      a0 = (px - 128 - hi + 255) >> 8;
      a1 = (px - 128 - lo) >> 8;
    }
    if (a0 < c0) a0 = c0;
    if (a1 > c1) a1 = c1;
    // the turned coordinates step by a fixed amount from one column to the next
    const int32_t dx0 = d < 0 ? (a0 << 8) + 128 - px : px - (a0 << 8) - 128;
    const int32_t st = d < 0 ? 256 : -256;
    int32_t au = dx0 * cs + dy * sn, av = dy * cs - dx0 * sn;
    const int32_t su = st * cs, sv = -st * sn;
    for (int32_t c = a0; c <= a1; c++, au += su, av += sv) {
      const int32_t uu = au >> 14;
      const int32_t v = av >> 14;
      // the sides reach half an LED past the spine, so two books leaning together close up instead of showing the dark back between them
      int32_t m = uu;
      if (w - uu < m) m = w - uu;
      m += 128;
      if (v < m) m = v;
      if (hq - v < m) m = hq - v;
      m += 128;
      if (m <= 0) continue;
      const int32_t u = d < 0 ? uu : w - uu;
      int32_t vi = v >> 8;
      if (vi < 0) vi = 0;
      if (vi > h - 1) vi = h - 1;
      px1(y * W + c, vi, u, m > 256 ? 256 : m);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FR || !FG || !FB) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the back of the case, the boards and the two sides
  for (int32_t y = 0; y < H; y++) {
    const uint8_t r = BGR[y * 3], g = BGR[y * 3 + 1], b = BGR[y * 3 + 2];
    const bool side = y == 0 || r > 100;
    uint8_t* pr = FR + y * W;
    uint8_t* pg = FG + y * W;
    uint8_t* pb = FB + y * W;
    for (int32_t x = 0; x < W; x++) {
      pr[x] = r;
      pg[x] = g;
      pb[x] = b;
    }
    if (!side) {
      pr[0] = 74;
      pg[0] = 48;
      pb[0] = 30;
      pr[W - 1] = 62;
      pg[W - 1] = 40;
      pb[W - 1] = 24;
    }
  }
  for (int32_t k = 0; k < ns; k++) {
    const int32_t o = k * MS;
    for (int32_t i = 0; i < CNT[k]; i++) {
      const int32_t b = BL[o + i];
      if (STA[b] == 0) book(b, k, 0, 256, X[b]);
    }
    if (BE[k] >= 0) {
      const int32_t x = BE[k], c = x >> 8, f = x & 255;
      for (int32_t y = BASE[k] - beh; y < BASE[k]; y++) {
        const int32_t p = y * W + c;
        const int32_t v = y == BASE[k] - beh ? 196 : 132;
        const int32_t cov0 = 256 - f;
        FR[p] = (uint8_t)((v * cov0 + FR[p] * f) >> 8);
        FG[p] = (uint8_t)((((v * 250) >> 8) * cov0 + FG[p] * f) >> 8);
        FB[p] = (uint8_t)((((v * 270) >> 8) * cov0 + FB[p] * f) >> 8);
        if (f > 0 && c + 1 < W) {
          FR[p + 1] = (uint8_t)((v * f + FR[p + 1] * cov0) >> 8);
          FG[p + 1] = (uint8_t)((((v * 250) >> 8) * f + FG[p + 1] * cov0) >> 8);
          FB[p + 1] = (uint8_t)((((v * 270) >> 8) * f + FB[p + 1] * cov0) >> 8);
        }
      }
    }
  }
  // the books in a hand go over the rest: one coming out lifts and brightens, one going in wedges its slot open
  for (int32_t k = 0; k < ns; k++) {
    const int32_t o = k * MS;
    for (int32_t i = 0; i < CNT[k]; i++) {
      const int32_t b = BL[o + i];
      const uint8_t st = STA[b];
      if (st == 2) {
        const int32_t t = TMR[b];
        book(b, k, (t * 3) / PULL, 256 + (t * 96) / PULL, X[b]);
      } else if (st == 3) {
        const int32_t t = TMR[b];
        book(b, k, 0, 256 + ((INS - t) * 96) / INS, X[b] + ((OCC[b] - WD[b]) >> 1));
      }
    }
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      PFCanvas::setPixel(x, y, FR[p], FG[p], FB[p]);
    }
  PFCanvas::present();
}

}  // namespace Stacks
