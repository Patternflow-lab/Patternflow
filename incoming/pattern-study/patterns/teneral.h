// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Teneral
// Author:  patternflow-lab
// Lineage: the emergence of periodical cicadas (Magicicada), whose nymphs leave the soil after sunset and moult on the trunks around them by the thousand; original, pattern round 614
// Twin:    incoming/pattern-study/patterns/teneral.js (the JavaScript is the source of truth)
// Round:   614
//
// The device's copy of Teneral, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the tables (a Bhaskara sine, a
// tile of value noise, the soil's grain, the two templates) and takes 80 KB
// from the heap in one piece: the bark's level and slope, this frame's
// shadows and leaf light, and the frame itself in 16-bit channels. The
// statics come to about 16 KB. The night runs at 30 ticks a second, and a
// tick moves at most 40 cicadas and 96 shells. A frame marks the shadows of
// what sits on the bark, lights each LED of the bark, the sky and the soil
// once, and lays the holes, the shells and the cicadas over them from their
// templates. Moving the Bark knob rebuilds the bark's height map. The first
// update() runs the night for 9000 ticks before the panel opens. No libm call
// runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Teneral {
const char* NAME = "Teneral";
const char* const KNOB_LABELS[4] = {"Moon", "Brood", "Warmth", "Bark"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 9000;    // ticks the night runs before the panel opens: five minutes
constexpr int32_t GY = 118;      // the first row of soil
constexpr int32_t NB = 40;       // cicadas at most
constexpr int32_t NS = 96;       // shells at most
constexpr int32_t NO = 20;       // holes kept in the soil
constexpr uint32_t DC1 = 2214544u, DC2 = 1422627u;  // the clouds' two swings: a turn in 97 and in 151 seconds
constexpr uint32_t DW1 = 4473924u, DW2 = 2759441u;  // the leaves' sway: a turn in 48 and in 78 seconds
constexpr int32_t LAYB = 4 * N + 6 * N;              // bytes from the heap: four byte maps and the frame

// Moon
constexpr int32_t A_AM[3] = {72, 64, 76};    // the sky's light on everything
constexpr int32_t A_MO[3] = {0, 700, 1000};  // the moon's, before the clouds
constexpr int32_t A_SD[3] = {1, 2, 3};       // how far a shadow falls to the right, LEDs
// Warmth
constexpr int32_t A_WF[3] = {140, 256, 420};  // how fast everything goes, of 256
constexpr int32_t A_VC[3] = {14, 26, 40};     // how fast a nymph climbs, Q8 LEDs a tick
constexpr int32_t A_HI[3] = {30, 56, 80};     // how high above the soil it may go to moult, LEDs
// Bark
constexpr int32_t A_BC[3][3] = {{196, 198, 192}, {108, 94, 82}, {168, 146, 118}};

constexpr int32_t AMT[3] = {100, 120, 200};  // the sky's light, of 256 a channel
constexpr int32_t MOT[3] = {222, 230, 255};  // the moon's
constexpr int32_t SKT[3] = {30, 38, 66};     // the sky between the trees
constexpr int32_t SOC[3] = {122, 92, 66};    // the soil

constexpr int32_t NW = 9, NH = 13, AW = 9, AH = 17;
constexpr int32_t WR0 = 4;  // the first row the wings cover
// the templates, head up. Nymph and shell: 1 body, 2 its shaded side, 3 its lit side, 4 legs,
// 5 eyes, 6 the line the back splits along. Adult: 7 eyes, 8 head and thorax, 9 abdomen,
// a wing, b the wing's leading vein.
static const char* const TNS[NH] = {
    "...111...", "..51115..", "44.363.44", "..33622..", "..33622..", "4.33622.4", ".4331224.",
    "..33122..", "4.33122.4", ".4.312.4.", "...312...", "...312...", "....1....",
};
// the same nymph with its legs a step on
static const char* const TMS[NH] = {
    "...111...", "4.51115.4", ".4.363.4.", "..33622..", "4.33622.4", ".4336224.", "..33122..",
    "4.33122.4", ".4.312.4.", "...312...", "...312...", "...312...", "....1....",
};
static const char* const TAS[AH] = {
    "..88888..", ".7888887.", ".7888887.", "..88888..", ".b88888b.", "ba88888ab",
    "bab999bab", "bab999bab", "bab9c9bab", "bab9c9bab", "baabcbaab", "baabcbaab",
    ".baacaab.", ".baacaab.", "..ba.ab..", "..ba.ab..", "...b.b...",
};
// colours by part: a nymph, a shell, a new adult and a hard one
constexpr int32_t PN[7][3] = {{0, 0, 0}, {104, 66, 34}, {62, 40, 22}, {196, 146, 86}, {84, 54, 30}, {160, 44, 30}, {104, 66, 34}};
constexpr int32_t PS[7][3] = {{0, 0, 0}, {156, 104, 54}, {112, 76, 42}, {206, 156, 92}, {132, 92, 52}, {124, 92, 62}, {222, 204, 164}};
constexpr int32_t PT[5][3] = {{214, 44, 32}, {246, 240, 200}, {236, 236, 186}, {164, 222, 158}, {246, 246, 214}};
constexpr int32_t PH[5][3] = {{226, 36, 24}, {30, 28, 28}, {40, 34, 32}, {40, 40, 34}, {236, 124, 34}};
// how much of each part of a shell shows: it is empty, so the bark shows through its middle
constexpr int32_t SHA[7] = {0, 120, 100, 230, 190, 200, 256};
constexpr int32_t SOLID[7] = {256, 256, 256, 256, 256, 256, 256};
// an adult is round: lit on the moon's side, shaded on the other, by column of 256
constexpr int32_t RND[9] = {256, 252, 244, 232, 216, 198, 182, 168, 158};

static int16_t SIN[1024];   // Q14, 1024 steps a turn
static int32_t SS8[8];      // eased steps between lattice points
static uint8_t NT[4096];    // value noise for the bark and the leaves' light
static uint8_t SOT[W * (H - GY)];  // the soil's grain
static uint8_t PLH[256];    // the plates' own heights
static uint8_t LEN[4096];   // where the beech has a lenticel
static int16_t TL[GY], TR[GY];  // the trunk's edges at each row
static uint8_t FAR[W];      // the far trunks in the margins
static int8_t TN[NW * NH], TM[NW * NH], TA[AW * AH];
static uint8_t* LAY = nullptr;  // LV, SL, SM, LL and the frame
static bool tablesBuilt = false;

float moonK = 0.0f, broodK = 2.0f, warmthK = 0.0f, barkK = 0.06f;  // where the Lab opens them

static int32_t init = 0, accu = 0, tc = 0, dly = 0, wf = 256;
static uint32_t rs = 1, p1 = 0, p2 = 0, p3 = 0, p4 = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, k4g = 99999;
static int32_t BS[NB], BX[NB], BY[NB], BT[NB], BD[NB], BG[NB], BV[NB], BU[NB], BP[NB], BQ[NB];
static int32_t SX[NS], SY[NS], SA[NS], SF[NS], SV[NS];
static int32_t OX[NO], OY[NO], OA[NO];
static int32_t AR = 0, AG = 0, AB = 0, MR = 0, MG = 0, MB = 0;
static int32_t pay = 0, prw = 0, pwr = 0, pd = 0;
static int32_t PA[12][3];
static int32_t PB[7][3];

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t at3c(const int32_t T[3][3], int32_t c, int32_t v) {
  return v < 0 ? T[0][c] + (T[1][c] - T[0][c]) * (v + 256) / 256 : T[1][c] + (T[2][c] - T[1][c]) * v / 256;
}
static inline int32_t c8(int32_t v) { return v > 255 ? 255 : v < 0 ? 0 : v; }

static uint32_t trs = 0x2545f491u;
static uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

static int8_t code(char ch) { return ch == '.' ? 0 : ch == 'a' ? 10 : ch == 'b' ? 11 : ch == 'c' ? 12 : (int8_t)(ch - '0'); }

static void tables() {
  if (tablesBuilt) return;
  if (!LAY) LAY = (uint8_t*)PFMem::alloc(LAYB);
  for (int32_t i = 0; i < 512; i++) {
    const int32_t p = i * (512 - i);
    const int32_t v = (int32_t)((65536LL * p) / (327680 - p));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)-v;
  }
  for (int32_t i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
  trs = 0x2545f491u;
  {
    int32_t L[64];
    for (int32_t i = 0; i < 64; i++) L[i] = (int32_t)(trnd() & 255);
    for (int32_t y = 0; y < 64; y++)
      for (int32_t x = 0; x < 64; x++) {
        const int32_t cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
        const int32_t a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
        const int32_t c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
        const int32_t t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
        const int32_t v = 128 + (t + (((u - t) * fy) >> 8) - 128) * 2;
        NT[y * 64 + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
      }
  }
  for (int32_t i = 0; i < W * (H - GY); i++) {
    const int32_t a = (int32_t)(trnd() & 31);
    const int32_t b = (trnd() & 1) ? 0 : 18;
    SOT[i] = (uint8_t)(56 + a + b);
  }
  for (int32_t i = 0; i < 256; i++) PLH[i] = (uint8_t)(trnd() & 63);
  for (int32_t i = 0; i < 4096; i++) LEN[i] = (trnd() & 63) == 0 ? 1 : 0;
  for (int32_t y = 0; y < GY; y++) {
    const int32_t cx = 30 + ((y * 3) >> 7);
    int32_t hw = 21 + ((y * 2) >> 7);
    if (y > 100) hw += ((y - 100) * (y - 100)) / 40;
    TL[y] = (int16_t)(cx - hw < 0 ? 0 : cx - hw);
    TR[y] = (int16_t)(cx + hw > W ? W : cx + hw);
  }
  for (int32_t x = 0; x < W; x++) FAR[x] = ((x >= 2 && x <= 5) || (x >= 59 && x <= 61)) ? 1 : 0;
  for (int32_t y = 0; y < NH; y++)
    for (int32_t x = 0; x < NW; x++) {
      TN[y * NW + x] = code(TNS[y][x]);
      TM[y * NW + x] = code(TMS[y][x]);
    }
  for (int32_t y = 0; y < AH; y++)
    for (int32_t x = 0; x < AW; x++) TA[y * AW + x] = code(TAS[y][x]);
  for (int32_t b = 0; b < NB; b++) BS[b] = -1;
  for (int32_t j = 0; j < NS; j++) SA[j] = -1;
  for (int32_t j = 0; j < NO; j++) OA[j] = -1;
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// the bark's height at an LED, for this Bark: smooth beech, furrowed oak or plated hickory
static int32_t barkH(int32_t x, int32_t y, int32_t kb) {
  const int32_t nb = NT[((y >> 1) & 63) * 64 + ((x + 17) & 63)];
  int32_t hb = 150 + ((nb - 128) >> 2);
  if (LEN[(y & 63) * 64 + ((x >> 2) & 63)]) hb -= 56;
  const int32_t xs = x * 2 + ((NT[((y >> 1) & 63) * 64 + (x & 63)] - 128) >> 5);
  const int32_t no = NT[((y >> 2) & 63) * 64 + (xs & 63)];
  const int32_t d = no - 128;
  int32_t ho = (d < 0 ? -d : d) * 2 + 20;
  if (ho > 255) ho = 255;
  // pine-like plates: the fissures between them wander, each column of plates has its own
  // height, and the cracks across a column lean
  const int32_t xj = x + 72 + ((NT[((y >> 2) & 63) * 64 + ((x + 40) & 63)] - 128) >> 4);
  const int32_t cx = xj / 9, off = (cx * 37) % 23, ph = 15 + ((cx * 13) % 11), sl = ((cx * 7) % 3) - 1;
  const int32_t u = xj % 9, yv = y + off * 3 + 40 + ((u * sl) >> 1);
  const int32_t v = yv % ph, cy = yv / ph;
  int32_t hp = 110 + PLH[(cx * 31 + cy * 7) & 255];
  if (v > ph - 6) hp += (v - ph + 6) * 14;
  if (u == 0 || (v == 0 && u < 7)) hp = 18;
  else if (u == 1) hp -= 30;
  int32_t wb = 0, wo = 256, wp = 0;
  if (kb < 0) {
    wb = -kb;
    wo = 256 + kb;
  } else {
    wo = 256 - kb;
    wp = kb;
  }
  return c8((wb * hb + wo * ho + wp * hp) >> 8);
}
static void barks() {
  uint8_t* LV = LAY;
  uint8_t* SL = LAY + N;
  for (int32_t y = 0; y < GY; y++)
    for (int32_t x = 0; x < W; x++) LV[y * W + x] = (uint8_t)barkH(x, y, k4);
  for (int32_t y = 0; y < GY; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = y * W + x;
      const int32_t hl = LV[x > 0 ? i - 1 : i], hr = LV[x < W - 1 ? i + 1 : i];
      const int32_t hu = LV[y > 0 ? i - W : i], hd = LV[y < GY - 1 ? i + W : i];
      SL[i] = (uint8_t)c8(140 + (((hl - hr) * 3) >> 1) + ((hu - hd) >> 1));
    }
  for (int32_t i = 0; i < GY * W; i++) LV[i] = (uint8_t)(70 + ((LV[i] * 185) >> 8));
}

// is there room to moult here: no shell and no settled cicada this close
static bool room(int32_t x, int32_t y, int32_t me) {
  for (int32_t j = 0; j < NS; j++) {
    if (SA[j] < 0 || SF[j]) continue;
    const int32_t dx = SX[j] - x, dy = SY[j] - y;
    if (dx > -8 && dx < 8 && dy > -13 && dy < 13) return false;
  }
  for (int32_t j = 0; j < NB; j++) {
    if (j == me || BS[j] < 3 || BS[j] > 8) continue;
    const int32_t dx = (BX[j] >> 8) - x, dy = (BY[j] >> 8) - y;
    if (dx > -8 && dx < 8 && dy > -13 && dy < 13) return false;
  }
  return true;
}
static void shell(int32_t x, int32_t y) {
  int32_t j = -1, old = -1, oa = -1;
  for (int32_t k = 0; k < NS; k++) {
    if (SA[k] < 0) {
      j = k;
      break;
    }
    if (SA[k] > oa) {
      oa = SA[k];
      old = k;
    }
  }
  if (j < 0) j = old;
  SX[j] = x;
  SY[j] = y;
  SA[j] = 0;
  SF[j] = 0;
  SV[j] = 0;
}
static void emerge(int32_t b) {
  int32_t j = -1, old = -1, oa = -1;
  for (int32_t k = 0; k < NO; k++) {
    if (OA[k] < 0) {
      j = k;
      break;
    }
    if (OA[k] > oa) {
      oa = OA[k];
      old = k;
    }
  }
  if (j < 0) j = old;
  const int32_t l = TL[GY - 1] - 4, r = TR[GY - 1] + 4;
  const int32_t x = l + rndi(r - l);
  const int32_t y = GY + 3 + rndi(5);
  OX[j] = x;
  OY[j] = y;
  OA[j] = 0;
  BS[b] = 0;
  BX[b] = x * 256;
  BY[b] = y * 256;
  BT[b] = 0;
  BD[b] = 36;
  BP[b] = 0;
  BQ[b] = rndi(3) - 1;
}
static int32_t dur(int32_t base, int32_t spread) { return (base + rndi(spread + 1)) * 256 / wf; }

static void tick() {
  tc++;
  wf = at3(A_WF, k3);
  const int32_t vc = at3(A_VC, k3);
  const int32_t hi = at3(A_HI, k3);
  p1 += DC1;
  p2 += DC2;
  p3 += DW1;
  p4 += DW2;
  // nymphs come out while fewer than the brood are about
  int32_t act = 0;
  for (int32_t b = 0; b < NB; b++)
    if (BS[b] >= 0 && BS[b] <= 2) act++;
  const int32_t want = 1 + ((k2 * 2) >> 8);
  if (dly > 0) dly--;
  else if (act < want) {
    for (int32_t b = 0; b < NB; b++)
      if (BS[b] < 0) {
        emerge(b);
        break;
      }
    dly = (30 + rndi(120)) * 256 / wf;
  }
  for (int32_t b = 0; b < NB; b++) {
    const int32_t st = BS[b];
    if (st < 0) continue;
    BT[b]++;
    if (st == 0) {
      // out of the hole
      if (BT[b] >= BD[b]) {
        BS[b] = 1;
        BT[b] = 0;
        int32_t tx = BX[b] >> 8;
        if (tx < TL[GY - 1] + 6) tx = TL[GY - 1] + 6;
        if (tx > TR[GY - 1] - 7) tx = TR[GY - 1] - 7;
        BG[b] = tx;
      }
    } else if (st == 1) {
      // across the soil to the foot of the trunk
      const int32_t tx = BG[b] * 256, ty = (GY - 11) * 256;
      const int32_t dx = tx - BX[b], dy = ty - BY[b];
      const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
      const int32_t step = 24;
      if (ax <= step && ay <= step) {
        BX[b] = tx;
        BY[b] = ty;
        BS[b] = 2;
        BT[b] = 0;
        BG[b] = GY - 26 - rndi(hi);
      } else if (ax > ay) {
        BX[b] += dx > 0 ? step : -step;
        BY[b] += dy * step / ax;
      } else {
        BY[b] += dy > 0 ? step : -step;
        BX[b] += dx * step / ay;
      }
    } else if (st == 2) {
      // up the bark, pausing now and then, until there is room at its height
      if (BP[b] > 0) BP[b]--;
      else {
        BY[b] -= vc;
        if ((tc & 7) == 0) BX[b] += BQ[b] * 64;
        if (rndi(64) == 0) {
          BP[b] = 6 + rndi(24);
          BQ[b] = rndi(3) - 1;
        }
        const int32_t y = BY[b] >> 8;
        const int32_t yy = y < 0 ? 0 : y;
        const int32_t lo = TL[yy] + 6, hix = TR[yy] - 7;
        if (BX[b] < lo * 256) {
          BX[b] = lo * 256;
          BQ[b] = 1;
        }
        if (BX[b] > hix * 256) {
          BX[b] = hix * 256;
          BQ[b] = -1;
        }
        if (y <= BG[b]) {
          if (room(BX[b] >> 8, y, b)) {
            BS[b] = 3;
            BT[b] = 0;
            BD[b] = dur(60, 60);
          } else {
            BG[b] = y - 10;
            BQ[b] = rndi(2) ? 1 : -1;
          }
        }
        if (y < -14) BS[b] = -1;
      }
    } else if (st >= 3 && st <= 8) {
      if (BT[b] >= BD[b]) {
        BT[b] = 0;
        const int32_t n = st + 1;
        BS[b] = n;
        if (n == 4) BD[b] = dur(90, 30);
        else if (n == 5) {
          BD[b] = dur(180, 60);
          shell(BX[b] >> 8, BY[b] >> 8);
        } else if (n == 6) BD[b] = dur(420, 120);
        else if (n == 7) BD[b] = dur(840, 240);
        else if (n == 8) BD[b] = dur(60, 600);
        else if (n == 9) {
          const int32_t sg = rndi(2) ? 1 : -1;
          BV[b] = sg * (40 + rndi(80));
          BU[b] = -(20 + rndi(40));
          BY[b] -= 6 * 256;
        }
      }
    } else if (st == 9) {
      // away
      BX[b] += BV[b];
      BY[b] += BU[b];
      BU[b] -= 4;
      const int32_t x = BX[b] >> 8, y = BY[b] >> 8;
      if (y < -16 || x < -10 || x > W + 10) BS[b] = -1;
    }
  }
  for (int32_t j = 0; j < NS; j++) {
    if (SA[j] < 0) continue;
    SA[j]++;
    if (SF[j] == 0) {
      if (rndi(4500) == 0) SF[j] = 1;
    } else if (SF[j] == 1) {
      SV[j] += 12;
      SY[j] += SV[j] >> 8;
      if (SY[j] >= GY - 4) {
        SY[j] = GY - 4 + rndi(3);
        SF[j] = 2;
        SA[j] = 0;
      }
    } else if (SA[j] > 1800) SA[j] = -1;
  }
  for (int32_t j = 0; j < NO; j++)
    if (OA[j] >= 0 && ++OA[j] > 9000) OA[j] = -1;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &moonK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &broodK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &warmthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &barkK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !LAY) return;
  k1 = knob256(moonK, -256, 256);
  k2 = knob256(broodK, 0, 1024);
  k3 = knob256(warmthK, -256, 256);
  k4 = knob256(barkK, -256, 256);
  if (k4 != k4g) {
    k4g = k4;
    barks();
  }
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    p1 = rnd();
    p2 = rnd();
    p3 = rnd();
    p4 = rnd();
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// mark a template's shadow: 1 where it falls on the bark or the soil
static void shade(uint8_t* SM, const int8_t* T, int32_t tw, int32_t x0, int32_t y0, int32_t rows) {
  for (int32_t ty = 0; ty < rows; ty++) {
    const int32_t y = y0 + ty;
    if (y < 0 || y >= H) continue;
    for (int32_t tx = 0; tx < tw; tx++) {
      if (!T[ty * tw + tx]) continue;
      const int32_t x = x0 + tx;
      if (x < 0 || x >= W) continue;
      SM[y * W + x] = 1;
    }
  }
}
// lay a template over the frame: each part's colour lit by the light where it sits, at that part's alpha of 256
static void lay(int16_t* FB, const uint8_t* LL, const int8_t* T, int32_t tw, int32_t x0, int32_t y0, int32_t rows,
                const int32_t (*P)[3], const int32_t* A) {
  for (int32_t ty = 0; ty < rows; ty++) {
    const int32_t y = y0 + ty;
    if (y < 0 || y >= H) continue;
    for (int32_t tx = 0; tx < tw; tx++) {
      const int32_t m = T[ty * tw + tx];
      if (!m) continue;
      const int32_t x = x0 + tx;
      if (x < 0 || x >= W) continue;
      const int32_t i = y * W + x, l = LL[i];
      const int32_t r = (P[m][0] * (AR + ((MR * l) >> 8))) >> 8;
      const int32_t g = (P[m][1] * (AG + ((MG * l) >> 8))) >> 8;
      const int32_t b = (P[m][2] * (AB + ((MB * l) >> 8))) >> 8;
      const int32_t o = i * 3, a = A[m];
      if (a >= 256) {
        FB[o] = (int16_t)r;
        FB[o + 1] = (int16_t)g;
        FB[o + 2] = (int16_t)b;
      } else {
        FB[o] = (int16_t)(FB[o] + (((r - FB[o]) * a) >> 8));
        FB[o + 1] = (int16_t)(FB[o + 1] + (((g - FB[o + 1]) * a) >> 8));
        FB[o + 2] = (int16_t)(FB[o + 2] + (((b - FB[o + 2]) * a) >> 8));
      }
    }
  }
}

// an adult's colours, d of 256 of the way from new to hard
static void adultP(int32_t d) {
  for (int32_t k = 0; k < 5; k++)
    for (int32_t c = 0; c < 3; c++) PA[7 + k][c] = PT[k][c] + (((PH[k][c] - PT[k][c]) * d) >> 8);
}
// an adult's pose: its top row, the rows out of the shell, the rows its wings reach and how dark it is
static void pose(int32_t b) {
  const int32_t st = BS[b], y = BY[b] >> 8;
  int32_t e = 6, wl = AH - WR0, d = 0, rows = AH;
  if (st == 5) {
    e = BT[b] * 6 / BD[b];
    wl = 0;
    rows = 7 + e;
  } else if (st == 6) wl = BT[b] * (AH - WR0) / BD[b];
  else if (st == 7) {
    // it stays pale a long while, then darkens quickly
    const int32_t t = BT[b] * 256 / BD[b];
    d = (t * t) >> 8;
  } else d = 256;
  pay = st == 9 ? y : y - e;
  prw = rows;
  pwr = WR0 + wl;
  pd = d;
}
// an adult: head, eyes and thorax solid, the abdomen solid, and where the wings reach the vein
// solid and the membrane over the rest at alpha wa
static void adult(int16_t* FB, const uint8_t* LL, int32_t x, int32_t ay, int32_t rows, int32_t wr, int32_t wa) {
  for (int32_t ty = 0; ty < rows; ty++) {
    const int32_t yy = ay + ty;
    if (yy < 0 || yy >= H) continue;
    const bool wing = ty >= WR0 && ty < wr;
    for (int32_t tx = 0; tx < AW; tx++) {
      int32_t m = TA[ty * AW + tx];
      // where the two wings meet over the back; with no wings there it is the abdomen
      const bool seam = m == 12;
      if (seam) m = 9;
      if (!m || (m >= 10 && !wing)) continue;
      const int32_t xx = x - 4 + tx;
      if (xx < 0 || xx >= W) continue;
      const int32_t i = yy * W + xx, o = i * 3, l = LL[i];
      const int32_t fr = AR + ((MR * l) >> 8), fg = AG + ((MG * l) >> 8), fb = AB + ((MB * l) >> 8);
      if (m != 10) {
        FB[o] = (int16_t)((PA[m][0] * fr) >> 8);
        FB[o + 1] = (int16_t)((PA[m][1] * fg) >> 8);
        FB[o + 2] = (int16_t)((PA[m][2] * fb) >> 8);
      }
      if (wing && (m == 9 || m == 10)) {
        FB[o] = (int16_t)(FB[o] + (((((PA[10][0] * fr) >> 8) - FB[o]) * wa) >> 8));
        FB[o + 1] = (int16_t)(FB[o + 1] + (((((PA[10][1] * fg) >> 8) - FB[o + 1]) * wa) >> 8));
        FB[o + 2] = (int16_t)(FB[o + 2] + (((((PA[10][2] * fb) >> 8) - FB[o + 2]) * wa) >> 8));
      }
      const int32_t k = seam && wing ? (RND[tx] * 110) >> 8 : RND[tx];
      FB[o] = (int16_t)((FB[o] * k) >> 8);
      FB[o + 1] = (int16_t)((FB[o + 1] * k) >> 8);
      FB[o + 2] = (int16_t)((FB[o + 2] * k) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !LAY) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const uint8_t* LV = LAY;
  const uint8_t* SL = LAY + N;
  uint8_t* SM = LAY + 2 * N;
  uint8_t* LL = LAY + 3 * N;
  int16_t* FB = (int16_t*)(LAY + 4 * N);
  // the light this frame
  const int32_t cl = 176 + ((SIN[p1 >> 22] * 48) >> 14) + ((SIN[p2 >> 22] * 32) >> 14);
  const int32_t am = at3(A_AM, k1);
  const int32_t mo = (at3(A_MO, k1) * cl) >> 8;
  AR = (AMT[0] * am) >> 8;
  AG = (AMT[1] * am) >> 8;
  AB = (AMT[2] * am) >> 8;
  MR = (MOT[0] * mo) >> 8;
  MG = (MOT[1] * mo) >> 8;
  MB = (MOT[2] * mo) >> 8;
  const int32_t bcr = at3c(A_BC, 0, k4), bcg = at3c(A_BC, 1, k4), bcb = at3c(A_BC, 2, k4);
  const int32_t sd = at3(A_SD, k1);
  // the leaves' light drifts with their sway
  const int32_t ox1 = (tc >> 4) + ((SIN[p3 >> 22] * 6) >> 14);
  const int32_t oy1 = (tc >> 6) + ((SIN[p4 >> 22] * 4) >> 14);
  const int32_t ox2 = 40 - (tc >> 5) + ((SIN[p4 >> 22] * 10) >> 14);
  const int32_t oy2 = (tc >> 7) + ((SIN[p3 >> 22] * 6) >> 14);
  // shadows
  memset(SM, 0, N);
  for (int32_t j = 0; j < NS; j++)
    if (SA[j] >= 0 && SF[j] != 1) shade(SM, TN, NW, SX[j] - 4 + sd, SY[j] + 1, NH);
  for (int32_t b = 0; b < NB; b++) {
    const int32_t st = BS[b];
    if (st < 1 || st > 8) continue;
    const int32_t x = BX[b] >> 8, y = BY[b] >> 8;
    if (st <= 4) shade(SM, TN, NW, x - 4 + sd, y + 1, NH);
    else {
      pose(b);
      shade(SM, TA, AW, x - 4 + sd, pay + 1, prw);
    }
  }
  // the bark, the sky and the soil
  for (int32_t y = 0; y < H; y++) {
    const int32_t l0 = y < GY ? TL[y] : 0, r0 = y < GY ? TR[y] : 0;
    const int32_t ry1 = (((y + oy1) >> 1) & 63) * 64, ry2 = ((((y + oy2) >> 2) + 32) & 63) * 64;
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = y * W + x, o = i * 3;
      const int32_t n = NT[ry1 + (((x + ox1) >> 1) & 63)] + NT[ry2 + ((((x + ox2) >> 2) + 16) & 63)];
      const int32_t dap = 90 + ((c8((n - 196) * 2) * 166) >> 8);
      LL[i] = (uint8_t)dap;
      if (y >= GY) {
        const int32_t l = SM[i] ? 0 : (dap * 150) >> 8;
        const int32_t a = SOT[(y - GY) * W + x];
        FB[o] = (int16_t)((((a * SOC[0]) >> 8) * (AR + ((MR * l) >> 8))) >> 8);
        FB[o + 1] = (int16_t)((((a * SOC[1]) >> 8) * (AG + ((MG * l) >> 8))) >> 8);
        FB[o + 2] = (int16_t)((((a * SOC[2]) >> 8) * (AB + ((MB * l) >> 8))) >> 8);
      } else if (x >= l0 && x < r0) {
        const int32_t l = SM[i] ? 0 : (dap * SL[i]) >> 8;
        const int32_t v = LV[i];
        FB[o] = (int16_t)((((v * bcr) >> 8) * (AR + ((MR * l) >> 8))) >> 8);
        FB[o + 1] = (int16_t)((((v * bcg) >> 8) * (AG + ((MG * l) >> 8))) >> 8);
        FB[o + 2] = (int16_t)((((v * bcb) >> 8) * (AB + ((MB * l) >> 8))) >> 8);
      } else {
        const int32_t f = (256 - y) * (FAR[x] ? 90 : 256);
        const int32_t k = am + (mo >> 2);
        FB[o] = (int16_t)((((SKT[0] * k) >> 8) * f) >> 16);
        FB[o + 1] = (int16_t)((((SKT[1] * k) >> 8) * f) >> 16);
        FB[o + 2] = (int16_t)((((SKT[2] * k) >> 8) * f) >> 16);
      }
    }
  }
  // the holes
  for (int32_t j = 0; j < NO; j++) {
    if (OA[j] < 0) continue;
    const int32_t hx = OX[j], hy = OY[j];
    for (int32_t dy = -1; dy <= 1; dy++)
      for (int32_t dx = -2; dx <= 2; dx++) {
        const int32_t x = hx + dx, y = hy + dy;
        if (x < 0 || x >= W || y < GY || y >= H) continue;
        const int32_t o = (y * W + x) * 3;
        const int32_t ex = dx < 0 ? -dx : dx;
        if (dy == -1) {
          if (ex < 2) {
            FB[o] = (int16_t)(FB[o] + (FB[o] >> 1));
            FB[o + 1] = (int16_t)(FB[o + 1] + (FB[o + 1] >> 1));
            FB[o + 2] = (int16_t)(FB[o + 2] + (FB[o + 2] >> 1));
          }
        } else if (ex < 2 || dy == 0) {
          FB[o] = (int16_t)(FB[o] >> 3);
          FB[o + 1] = (int16_t)(FB[o + 1] >> 3);
          FB[o + 2] = (int16_t)(FB[o + 2] >> 3);
        }
      }
  }
  // the shells, then the cicadas
  for (int32_t j = 0; j < NS; j++)
    if (SA[j] >= 0) lay(FB, LL, TN, NW, SX[j] - 4, SY[j], NH, PS, SHA);
  for (int32_t b = 0; b < NB; b++) {
    const int32_t st = BS[b];
    if (st < 0) continue;
    const int32_t x = BX[b] >> 8, y = BY[b] >> 8;
    if (st == 0) {
      const int32_t r = 1 + BT[b] * (NH - 1) / BD[b];
      lay(FB, LL, TN, NW, x - 4, y - r + 1, r, PN, SOLID);
    } else if (st <= 2)
      lay(FB, LL, ((BT[b] >> 3) & 1) && BP[b] == 0 ? TM : TN, NW, x - 4, y, NH, PN, SOLID);
    else if (st == 3)
      lay(FB, LL, TN, NW, x - 4, y, NH, PN, SOLID);
    else if (st == 4) {
      // the back splits: the line pales from the top down
      const int32_t t = BT[b] * 256 / BD[b];
      for (int32_t k = 0; k < 7; k++)
        for (int32_t c = 0; c < 3; c++) PB[k][c] = PN[k][c];
      for (int32_t c = 0; c < 3; c++) PB[6][c] = PN[6][c] + (((PT[1][c] - PN[6][c]) * t) >> 8);
      lay(FB, LL, TN, NW, x - 4, y, NH, PB, SOLID);
    } else {
      pose(b);
      adultP(pd);
      adult(FB, LL, x, pay, prw, pwr, 230 - ((pd * 150) >> 8));
      if (st == 9) {
        // a blur of wings to each side
        for (int32_t ty = 3; ty < 12; ty++) {
          const int32_t yy = pay + ty;
          if (yy < 0 || yy >= H) continue;
          for (int32_t k = 5; k <= 8; k++)
            for (int32_t sg = -1; sg <= 1; sg += 2) {
              const int32_t xx = x + sg * k;
              if (xx < 0 || xx >= W) continue;
              const int32_t o = (yy * W + xx) * 3;
              FB[o] = (int16_t)(FB[o] + ((70 - FB[o]) >> 2));
              FB[o + 1] = (int16_t)(FB[o + 1] + ((66 - FB[o + 1]) >> 2));
              FB[o + 2] = (int16_t)(FB[o + 2] + ((60 - FB[o + 2]) >> 2));
            }
        }
      }
    }
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, (uint8_t)c8(FB[o]), (uint8_t)c8(FB[o + 1]), (uint8_t)c8(FB[o + 2]));
    }
  PFCanvas::present();
}

}  // namespace Teneral
