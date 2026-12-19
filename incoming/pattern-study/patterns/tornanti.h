// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tornanti
// Author:  patternflow-lab
// Lineage: the stacked hairpin bends, tornanti, of the Alpine pass roads, watched at night from across the valley; original, pattern round 617
// Twin:    incoming/pattern-study/patterns/tornanti.js (the JavaScript is the source of truth)
// Round:   617
//
// The device's copy of Tornanti, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the tables (a Bhaskara sine, a
// tile of value noise, a beam's falloff along and across it) and takes about
// 160 KB from the heap in one piece: what each LED is made of and what kind
// of thing it is, the halogen and the LED light this frame in 16 bits each,
// and the frame itself in 32-bit channels. The statics come to about 22 KB,
// most of it the road's nodes. Turning Bends lays the road again: the slope,
// 1,400 spruces, the road, its parapets and posts and the houses are painted
// once and kept. The road runs at 30 ticks a second; a tick moves at most 16
// vehicles, each looking for the one ahead of it and for one coming the other
// way. A frame lights each car's cone LED by LED inside the cone's box and
// each yard lamp's oval, then lays the sky, the slope and the road under the
// dusk and the lamps, and the windows and the cars over them.
// The first update() runs the road for 1,800 ticks before the panel opens. No
// libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Tornanti {
const char* NAME = "Tornanti";
const char* const KNOB_LABELS[4] = {"Hour", "Bends", "Convoy", "Highbeam"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;   // 30 ticks a second
constexpr int32_t PRE = 1800;     // ticks the road runs before the panel opens: a minute
constexpr int32_t NN = 720;       // nodes on the road at most, one an LED apart
constexpr int32_t NCAR = 16;      // vehicles on the road at most
constexpr int32_t NWIN = 16;      // windows at most
constexpr int32_t NYD = 8;        // yard lamps at most
constexpr int32_t YTOP = 20;      // the row the road leaves at, over the shoulder
constexpr int32_t YBOT = 124;     // the row it comes in at, from the valley
constexpr uint32_t DPW = 1476935u;  // the traffic's swell: a turn in 97 seconds

// Hour
static const int32_t A_AMR[3] = {150, 84, 7}, A_AMG[3] = {132, 96, 9}, A_AMB[3] = {150, 156, 22};  // the light on the slope
static const int32_t A_STR[3] = {70, 16, 3}, A_STG[3] = {80, 24, 5}, A_STB[3] = {160, 72, 18};    // the sky at the top
static const int32_t A_SHR[3] = {255, 104, 18}, A_SHG[3] = {150, 72, 22}, A_SHB[3] = {90, 124, 50};  // and over the ridge
static const int32_t A_BOD[3] = {256, 90, 20};  // how much of a car's paint shows
// Convoy
static const int32_t A_TRK[3] = {0, 26, 86};          // lorries, of 256 vehicles
static const int32_t A_GAP[3] = {4096, 2816, 1792};   // the gap a driver keeps, Q8 LEDs
static const int32_t A_SPB[3] = {120, 70, 34}, A_SPV[3] = {220, 190, 100};  // ticks between vehicles coming on
// Highbeam
static const int32_t A_RH[3] = {10, 30, 56};      // a high beam's reach, LEDs
static const int32_t A_SPR[3] = {60, 100, 150};   // how wide it opens, of 256 a LED out
static const int32_t A_BI[3] = {640, 820, 1000};  // and its light
constexpr int32_t RLO = 10;                       // a dipped beam's reach
static const int32_t BC[3] = {255, 214, 150};     // a halogen lamp's light
static const int32_t BL[3] = {206, 226, 255};     // and an LED lamp's
constexpr int32_t LEDS = 96;                      // LED lamps, of 256 cars
// the colours a car can be
static const uint8_t PAINT[6][3] = {{150, 26, 22}, {210, 206, 196}, {36, 62, 140}, {120, 124, 130}, {30, 30, 34}, {190, 150, 40}};

static int16_t SIN[1024];               // Q14, 1024 steps a turn
static int32_t SS8[8];                  // eased steps between lattice points
static uint8_t NT[4096];                // a 64 by 64 tile of value noise
static int16_t FALL[257], EDGE[257];    // a beam's light along it and across it
static uint8_t* ALB = nullptr;          // what each LED is made of
static uint8_t* KIND = nullptr;         // 0 the slope, 1 the road, 2 a reflector post, 3 the sky
static uint16_t* LB = nullptr;          // the halogen light this frame
static uint16_t* LC = nullptr;          // and the LED light
static int32_t* FB = nullptr;           // the frame
static bool tablesBuilt = false;

float hourK = 0.0f, bendsK = 2.0f, convoyK = 0.0f, highbeamK = 0.06f;  // where the Lab opens them

static int32_t init = 0, acc = 0, tc = 0, legs = 0, nn = 0, nw = 0;
static uint32_t rs = 1, dp = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
// the road: where each node is (Q8), the way it runs and the outside of it (of 256), and how
// sharp the bend is there or ahead (of 256)
static int32_t PX[NN], PY[NN];
static int16_t UX[NN], UY[NN], OX[NN], OY[NN], BN[NN];
// the vehicles: on the road, which way (0 up, 1 down), where (Q8 nodes), speed and the speed the
// driver wants (Q8 nodes a tick), a lorry, its paint, the brake lamps and the dip (of 256)
static int32_t CA[NCAR], CL[NCAR], CS[NCAR], CV[NCAR], CW[NCAR], CT[NCAR], CP[NCAR], CB[NCAR], CD[NCAR];
static int32_t CK[NCAR];  // and the lamps: 0 halogen, 1 LED
static int32_t SP[2];  // the count to the next vehicle up and down, Q8 ticks
// the windows: where, lit or not, how lit (of 256)
static int32_t WX[NWIN], WY[NWIN], WT[NWIN], WL[NWIN];
// the yard lamps beside the houses: where, on or not, how lit (of 256)
static int32_t YX[NYD], YY[NYD], YT[NYD], YL[NYD], ny = 0;
static int32_t RG[W];  // the ridge: the first row of the slope in each column

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t c8(int32_t v) { return v > 255 ? 255 : v < 0 ? 0 : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

// a fixed generator for the textures, the same as the JavaScript's
static uint32_t trs = 0x2545f491u;
static uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

static void tables() {
  if (tablesBuilt) return;
  if (!ALB) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)N * 3 + N + (size_t)N * 2 * 2 + (size_t)N * 3 * 4);
    if (!m) return;
    ALB = m;
    KIND = ALB + N * 3;
    LB = (uint16_t*)(KIND + N);
    LC = LB + N;
    FB = (int32_t*)(LC + N);
  }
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
    for (int32_t i = 0; i < 64; i++) L[i] = (int32_t)(trnd() & 255u);
    for (int32_t y = 0; y < 64; y++)
      for (int32_t x = 0; x < 64; x++) {
        const int32_t cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
        const int32_t a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
        const int32_t c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
        const int32_t t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
        NT[y * 64 + x] = (uint8_t)(t + (((u - t) * fy) >> 8));
      }
  }
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t u = 256 - i;
    FALL[i] = (int16_t)(i < 24 ? 96 + i * 6 : ((u * u) >> 8) > 240 ? 240 : ((u * u) >> 8));
    EDGE[i] = (int16_t)(256 - ((i * i) >> 8));
  }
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

static void node(int32_t x, int32_t y, int32_t ux, int32_t uy, int32_t ox, int32_t oy, int32_t b) {
  const int32_t i = nn;
  if (i >= NN) return;
  PX[i] = x;
  PY[i] = y;
  UX[i] = (int16_t)ux;
  UY[i] = (int16_t)uy;
  OX[i] = (int16_t)ox;
  OY[i] = (int16_t)oy;
  BN[i] = (int16_t)b;
  nn = i + 1;
}

// the road: legs that climb across the slope, joined by half turns at the sides
static void road(int32_t L) {
  nn = 0;
  const int32_t dq = (YBOT - YTOP) * 256 / L;
  const int32_t rq = (dq * 92) >> 8, gq = dq - 2 * rq;
  const int32_t xl = rq + 3 * 256, xr = 60 * 256 - rq;
  int32_t y = YBOT * 256;
  for (int32_t leg = 0; leg < L; leg++) {
    const bool right = (leg & 1) == 0, last = leg == L - 1;
    const int32_t x0 = leg == 0 ? -2 * 256 : right ? xl : xr;
    const int32_t x1 = last ? (right ? 66 * 256 : -2 * 256) : right ? xr : xl;
    const int32_t y1 = last ? YTOP * 256 : y - gq;
    const int32_t dx = x1 - x0, dy = y1 - y;
    const int32_t len = isqrt(dx * dx + dy * dy);
    const int32_t m = (len + 255) >> 8;
    const int32_t ux = dx * 256 / len, uy = dy * 256 / len;
    int32_t ox = -uy, oy = ux;
    if (oy < 0) {
      ox = -ox;
      oy = -oy;
    }
    for (int32_t k = 0; k < m; k++) node(x0 + dx * k / m, y + dy * k / m, ux, uy, ox, oy, 0);
    if (last) break;
    const int32_t cx = x1, cy = y1 - rq;
    const int32_t st = ((rq * 804) >> 16) + 1;
    for (int32_t k = 0; k < st; k++) {
      const int32_t a = k * 512 / st;
      const int32_t sa = SIN[a], ca = SIN[(a + 256) & 1023];
      if (right)
        node(cx + ((rq * sa) >> 14), cy + ((rq * ca) >> 14), ca >> 6, -(sa >> 6), sa >> 6, ca >> 6, sa >> 6);
      else
        node(cx - ((rq * sa) >> 14), cy + ((rq * ca) >> 14), -(ca >> 6), -(sa >> 6), -(sa >> 6), ca >> 6, sa >> 6);
    }
    y = y1 - 2 * rq;
  }
  // drivers slow for a bend from 28 LEDs before it
  const int32_t n = nn;
  for (int32_t i = 1; i < n; i++)
    if (BN[i - 1] - 9 > BN[i]) BN[i] = (int16_t)(BN[i - 1] - 9);
  for (int32_t i = n - 2; i >= 0; i--)
    if (BN[i + 1] - 9 > BN[i]) BN[i] = (int16_t)(BN[i + 1] - 9);
}

static inline void paint(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t p = y * W + x;
  if (KIND[p] == 3) return;
  ALB[p * 3] = (uint8_t)r;
  ALB[p * 3 + 1] = (uint8_t)g;
  ALB[p * 3 + 2] = (uint8_t)b;
  KIND[p] = (uint8_t)k;
}

// the slope, the road on it and the houses, for this many legs
static void scene(int32_t L) {
  trs = 0x6c8e9cf5u;
  const bool exitRight = ((L - 1) & 1) == 0;
  for (int32_t x = 0; x < W; x++) {
    int32_t r = 8 + ((NT[3 * 64 + x] * 7) >> 8) + ((NT[40 * 64 + ((x * 2) & 63)] * 3) >> 8);
    const int32_t d = exitRight ? 63 - x : x;
    if (d < 18) r += ((18 - d) * 5) >> 4;
    RG[x] = r;
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, o = p * 3;
      if (y < RG[x]) {
        KIND[p] = 3;
        ALB[o] = ALB[o + 1] = ALB[o + 2] = 0;
        continue;
      }
      KIND[p] = 0;
      const int32_t n = NT[(y & 63) * 64 + x], f = NT[((y * 2) & 63) * 64 + ((x * 2 + 17) & 63)];
      // meadow and scree high up, forest floor lower down
      const int32_t alt = y - RG[x];
      int32_t r, g, b;
      if (alt < 3) {
        r = 70;
        g = 66;
        b = 60;
      } else if (n + 160 - alt * 3 > 220 && f > 150) {
        const int32_t k = 190 + ((f - 128) >> 1);
        r = (120 * k) >> 8;
        g = (114 * k) >> 8;
        b = (106 * k) >> 8;
      } else if (n + 120 - alt * 2 > 150) {
        const int32_t k = 180 + ((f - 128) >> 1);
        r = (80 * k) >> 8;
        g = (94 * k) >> 8;
        b = (48 * k) >> 8;
      } else {
        const int32_t k = 170 + ((f - 128) >> 2);
        r = (22 * k) >> 8;
        g = (34 * k) >> 8;
        b = (22 * k) >> 8;
      }
      ALB[o] = (uint8_t)c8(r);
      ALB[o + 1] = (uint8_t)c8(g);
      ALB[o + 2] = (uint8_t)c8(b);
    }
  // spruces, thicker lower down: a narrow triangle, lit on the left
  for (int32_t t = 0; t < 1400; t++) {
    const int32_t x = (int32_t)(trnd() % (uint32_t)W);
    const int32_t y = (int32_t)(trnd() % (uint32_t)(H - 6)) + 4;
    const int32_t h = 3 + (int32_t)(trnd() & 1u);
    const int32_t q = (int32_t)(trnd() & 255u);
    if (y < RG[x] + 2) continue;
    const int32_t alt = y - RG[x];
    if (q > alt * 6 - 30) continue;
    for (int32_t r = 0; r < h; r++) {
      const int32_t hw = (r + 1) >> 1;
      for (int32_t dx = -hw; dx <= hw; dx++) {
        if (dx < 0)
          paint(x + dx, y + r - h, 72, 116, 60, 0);
        else if (dx == 0)
          paint(x, y + r - h, 46, 84, 44, 0);
        else
          paint(x + dx, y + r - h, 28, 52, 30, 0);
      }
    }
  }
  road(L);
  const int32_t n = nn;
  // the asphalt, a dashed middle line, the parapets and the posts
  for (int32_t i = 0; i < n; i++) {
    const int32_t px = PX[i], py = PY[i], nx = -UY[i], ny = UX[i];
    for (int32_t o = -384; o <= 384; o += 128)
      paint((px + ((nx * o) >> 8) + 128) >> 8, (py + ((ny * o) >> 8) + 128) >> 8, 120, 118, 114, 1);
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t px = PX[i], py = PY[i];
    if ((i & 7) < 3) paint((px + 128) >> 8, (py + 128) >> 8, 176, 168, 140, 1);
    const int32_t ox = OX[i], oy = OY[i];
    const bool bend = BN[i] > 200;
    if (bend) paint((px + ox * 3 + 128) >> 8, (py + oy * 3 + 128) >> 8, 132, 128, 120, 1);
    if (bend ? (i & 3) == 0 : (i & 7) == 0)
      paint((px + ((ox * 13) >> 2) + 128) >> 8, (py + ((oy * 13) >> 2) + 128) >> 8, 250, 246, 236, 2);
  }
  // a house below each leg but the last, two windows and a lamp in the yard
  nw = 0;
  ny = 0;
  for (int32_t leg = 1; leg < L - 1; leg++) {
    // the node in the middle of the leg
    int32_t i = 0, seen = 0;
    for (; i < n; i++) {
      if (BN[i] == 0 && (i == 0 || BN[i - 1] > 0)) seen++;
      if (seen == leg + 1) break;
    }
    i += 4 + (int32_t)(trnd() % 20u);
    const int32_t side = (int32_t)(trnd() & 1u);
    if (i >= n) break;
    const int32_t hx = (PX[i] >> 8) - 3, hy = (PY[i] >> 8) + 5;
    if (hx < 1 || hx > W - 8 || hy > H - 6) continue;
    for (int32_t yy = 0; yy < 5; yy++)
      for (int32_t xx = 0; xx < 6; xx++) {
        if (yy == 0 && (xx == 0 || xx == 5)) continue;
        const bool roof = yy < 2;
        paint(hx + xx, hy + yy, roof ? 92 : 150, roof ? 46 : 140, roof ? 34 : 120, 0);
      }
    for (int32_t w = 0; w < 2 && nw < NWIN; w++) {
      WX[nw] = hx + 1 + w * 3;
      WY[nw] = hy + 3;
      nw++;
    }
    if (ny < NYD) {
      YX[ny] = side ? hx - 2 : hx + 7;
      YY[ny] = hy + 2;
      ny++;
    }
  }
}

// where a vehicle is and which way it faces, Q8
static void place(int32_t c, int32_t* out) {
  const int32_t n = nn;
  int32_t i = CS[c] >> 8, f = CS[c] & 255;
  if (i >= n - 1) {
    i = n - 2;
    f = 256;
  }
  int32_t x = PX[i] + (((PX[i + 1] - PX[i]) * f) >> 8);
  int32_t y = PY[i] + (((PY[i + 1] - PY[i]) * f) >> 8);
  int32_t ux = UX[i] + (((UX[i + 1] - UX[i]) * f) >> 8);
  int32_t uy = UY[i] + (((UY[i + 1] - UY[i]) * f) >> 8);
  if (CL[c]) {
    ux = -ux;
    uy = -uy;
  }
  // keep to the right
  x -= uy;
  y += ux;
  out[0] = x;
  out[1] = y;
  out[2] = ux;
  out[3] = uy;
}

static void spawn(int32_t lane) {
  int32_t c = 0;
  while (c < NCAR && CA[c]) c++;
  if (c >= NCAR) return;
  const bool lorry = rndi(256) < at3(A_TRK, k3);
  const int32_t want = lorry ? 46 + rndi(16) : 96 + rndi(70);
  CA[c] = 1;
  CL[c] = lane;
  CS[c] = lane ? (nn - 1) * 256 : 0;
  CW[c] = want;
  CV[c] = want;
  CT[c] = lorry ? 1 : 0;
  CP[c] = rndi(6);
  const bool led = rndi(256) < LEDS;
  CK[c] = lorry ? 0 : led ? 1 : 0;
  CB[c] = 0;
  CD[c] = 0;
}

static void tick() {
  tc++;
  dp += DPW;
  const int32_t end = (nn - 1) * 256;
  int32_t live = 0;
  for (int32_t c = 0; c < NCAR; c++) live += CA[c];
  // traffic comes in swells, and never stops
  const int32_t flow = 256 + (SIN[dp >> 22] >> 7) + (live < 5 ? 512 : 0);
  for (int32_t lane = 0; lane < 2; lane++) {
    SP[lane] -= flow;
    if (SP[lane] > 0) continue;
    const int32_t at = lane ? end : 0;
    int32_t clear = 1;
    for (int32_t c = 0; c < NCAR; c++)
      if (CA[c] && CL[c] == lane && iabs(CS[c] - at) < 12 * 256) clear = 0;
    if (!clear) continue;
    spawn(lane);
    SP[lane] = (at3(A_SPB, k3) + rndi(at3(A_SPV, k3))) * 256;
  }
  // each driver wants their speed, less in a bend, and no closer than their gap to the one ahead
  const int32_t gap = at3(A_GAP, k3);
  for (int32_t c = 0; c < NCAR; c++) {
    if (!CA[c]) continue;
    const int32_t lane = CL[c], sc = CS[c];
    int32_t ahead = 1 << 30;
    for (int32_t o = 0; o < NCAR; o++) {
      if (o == c || !CA[o] || CL[o] != lane) continue;
      const int32_t d = lane ? sc - CS[o] : CS[o] - sc;
      if (d > 0 && d < ahead) ahead = d;
    }
    const int32_t i = sc >> 8;
    int32_t want = (CW[c] * (256 - ((BN[i < nn ? i : nn - 1] * 150) >> 8))) >> 8;
    if (ahead < (1 << 29)) {
      const int32_t room = ((ahead - gap) * 22) >> 8;
      if (room < want) want = room;
    }
    if (want < 0) want = 0;
    int32_t dv = want - CV[c];
    if (dv < -9) dv = -9;
    if (dv > 3) dv = 3;
    CV[c] += dv;
    CB[c] = dv < -1 ? 256 : (CB[c] * 200) >> 8;
    CS[c] += lane ? -CV[c] : CV[c];
    if (CS[c] < 0 || CS[c] > end) CA[c] = 0;
  }
  // a driver on high beams dips them for a car coming the other way and near
  int32_t P[4], Q[4];
  for (int32_t c = 0; c < NCAR; c++) {
    if (!CA[c]) continue;
    place(c, P);
    int32_t dip = 0;
    for (int32_t o = 0; o < NCAR && !dip; o++) {
      if (!CA[o] || CL[o] == CL[c]) continue;
      place(o, Q);
      const int32_t dx = (Q[0] - P[0]) >> 4, dy = (Q[1] - P[1]) >> 4;
      if (dx * dx + dy * dy < 30 * 30 * 256 && dx * P[2] + dy * P[3] > 0) dip = 1;
    }
    const int32_t d = CD[c] + (dip ? 64 : -32);
    CD[c] = d < 0 ? 0 : d > 256 ? 256 : d;
  }
  // the windows go on and off
  if (nw && rndi(256) < 2) {
    const int32_t w = rndi(nw);
    WT[w] ^= 1;
  }
  for (int32_t w = 0; w < nw; w++) {
    const int32_t t = WT[w] ? 256 : 0;
    WL[w] += t > WL[w] ? 16 : t < WL[w] ? -16 : 0;
  }
  // and so do the yard lamps, slowly
  if (ny && rndi(256) < 3) {
    const int32_t j = rndi(ny);
    YT[j] ^= 1;
  }
  for (int32_t j = 0; j < ny; j++) {
    const int32_t t = YT[j] ? 256 : 0;
    YL[j] += t > YL[j] ? 8 : t < YL[j] ? -8 : 0;
  }
}

static void rebuild(int32_t L) {
  const int32_t old = nn;
  scene(L);
  legs = L;
  if (old > 1)
    for (int32_t c = 0; c < NCAR; c++)
      if (CA[c]) CS[c] = CS[c] * (nn - 1) / (old - 1);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hourK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bendsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &convoyK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &highbeamK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !ALB) return;
  k1 = knob256(hourK, -256, 256);
  k2 = knob256(bendsK, 0, 1024);
  k3 = knob256(convoyK, -256, 256);
  k4 = knob256(highbeamK, -256, 256);
  const int32_t L = 3 + ((k2 + 128) >> 8);
  if (L != legs) rebuild(L);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    dp = rnd();
    for (int32_t w = 0; w < nw; w++) {
      WT[w] = rndi(3) ? 1 : 0;
      WL[w] = WT[w] * 256;
    }
    for (int32_t j = 0; j < ny; j++) {
      YT[j] = rndi(2);
      YL[j] = YT[j] * 256;
    }
    SP[0] = rndi(60) * 256;
    SP[1] = rndi(60) * 256;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  FB[o] += r;
  FB[o + 1] += g;
  FB[o + 2] += b;
}
static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  FB[o] = r;
  FB[o + 1] = g;
  FB[o + 2] = b;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !ALB) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t amr = at3(A_AMR, k1), amg = at3(A_AMG, k1), amb = at3(A_AMB, k1);
  const int32_t str = at3(A_STR, k1), stg = at3(A_STG, k1), stb = at3(A_STB, k1);
  const int32_t shr = at3(A_SHR, k1), shg = at3(A_SHG, k1), shb = at3(A_SHB, k1);
  const int32_t rh = at3(A_RH, k4), spr = at3(A_SPR, k4), bi = at3(A_BI, k4);
  for (int32_t i = 0; i < N; i++) LB[i] = LC[i] = 0;
  int32_t P[4];
  // each car's cone of light
  for (int32_t c = 0; c < NCAR; c++) {
    if (!CA[c]) continue;
    place(c, P);
    const int32_t ux = P[2], uy = P[3];
    const int32_t ox = P[0] + ux, oy = P[1] + uy;
    const int32_t R = rh + (((RLO - rh) * CD[c]) >> 8);
    const int32_t RQ = R * 256;
    const int32_t I = CT[c] ? (bi * 3) >> 2 : bi;
    uint16_t* LT = CK[c] ? LC : LB;
    const int32_t wq = ((RQ * spr) >> 8) + 256;
    const int32_t ex = ox + ux * R, ey = oy + uy * R;
    const int32_t nx = (-uy * wq) >> 8, ny = (ux * wq) >> 8;
    int32_t x0 = ox, x1 = ox, y0 = oy, y1 = oy;
    const int32_t cx[2] = {ex + nx, ex - nx}, cy[2] = {ey + ny, ey - ny};
    for (int32_t k = 0; k < 2; k++) {
      if (cx[k] < x0) x0 = cx[k];
      if (cx[k] > x1) x1 = cx[k];
      if (cy[k] < y0) y0 = cy[k];
      if (cy[k] > y1) y1 = cy[k];
    }
    x0 >>= 8;
    y0 >>= 8;
    x1 = (x1 >> 8) + 1;
    y1 = (y1 >> 8) + 1;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t vy = y * 256 + 128 - oy;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t vx = x * 256 + 128 - ox;
        const int32_t al = (vx * ux + vy * uy) >> 8;
        if (al <= 0 || al >= RQ) continue;
        const int32_t pe = iabs(vx * uy - vy * ux) >> 8;
        const int32_t wd = ((al * spr) >> 8) + 192;
        if (pe >= wd) continue;
        LT[y * W + x] = (uint16_t)(LT[y * W + x] + ((I * FALL[al * 256 / RQ] * EDGE[pe * 256 / wd]) >> 16));
      }
    }
  }
  // the yard lamps' pools: an oval on the ground below the lamp, seen across the valley, and a
  // little light on the wall above it
  for (int32_t j = 0; j < ny; j++) {
    const int32_t v = YL[j];
    if (v <= 0) continue;
    const int32_t lx = YX[j], ly = YY[j];
    for (int32_t dy = -2; dy <= 5; dy++) {
      const int32_t y = ly + dy;
      if (y < 0 || y >= H) continue;
      for (int32_t dx = -9; dx <= 9; dx++) {
        const int32_t x = lx + dx, q = 20 * dx * dx + 64 * (dy - 1) * (dy - 1);
        if (x < 0 || x >= W || q >= 1620) continue;
        const int32_t e = ((1620 - q) * v) >> 10;
        LB[y * W + x] = (uint16_t)(LB[y * W + x] + (dy < 0 ? e >> 2 : e));
      }
    }
  }
  // the sky, the slope and the road under the dusk and the lamps
  for (int32_t y = 0; y < H; y++) {
    const int32_t shade = 256 - ((y * 96) >> 7);
    const int32_t ar = (amr * shade) >> 8, ag = (amg * shade) >> 8, ab = (amb * shade) >> 8;
    const int32_t t = y > 20 ? 256 : (y * 256) / 20;
    const int32_t sr = str + (((shr - str) * t) >> 8), sg = stg + (((shg - stg) * t) >> 8), sb = stb + (((shb - stb) * t) >> 8);
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, o = p * 3;
      const int32_t k = KIND[p];
      if (k == 3) {
        FB[o] = sr;
        FB[o + 1] = sg;
        FB[o + 2] = sb;
        continue;
      }
      int32_t l = LB[p], m = LC[p];
      if (k == 2) {
        l *= 3;
        m *= 3;
      }
      // the asphalt gives back more of the sky than the trees do
      const int32_t sk = k == 1 ? 3 : 2;
      FB[o] = (ALB[o] * (((ar * sk) >> 1) + ((l * BC[0] + m * BL[0]) >> 8))) >> 8;
      FB[o + 1] = (ALB[o + 1] * (((ag * sk) >> 1) + ((l * BC[1] + m * BL[1]) >> 8))) >> 8;
      FB[o + 2] = (ALB[o + 2] * (((ab * sk) >> 1) + ((l * BC[2] + m * BL[2]) >> 8))) >> 8;
    }
  }
  // the yard lamps themselves, and lit windows
  for (int32_t j = 0; j < ny; j++) {
    const int32_t v = YL[j];
    if (v > 0) add(YX[j], YY[j], (255 * v) >> 8, (206 * v) >> 8, (130 * v) >> 8);
  }
  for (int32_t w = 0; w < nw; w++) {
    const int32_t v = WL[w];
    if (v <= 0) continue;
    add(WX[w], WY[w], (250 * v) >> 8, (176 * v) >> 8, (84 * v) >> 8);
  }
  // the vehicles: paint, head lamps and a glow ahead, tail lamps that brighten on the brake
  const int32_t bod = at3(A_BOD, k1);
  for (int32_t c = 0; c < NCAR; c++) {
    if (!CA[c]) continue;
    place(c, P);
    const int32_t x = P[0], y = P[1], ux = P[2], uy = P[3];
    const int32_t lorry = CT[c];
    const uint8_t* C = PAINT[CP[c]];
    const int32_t hx = (x + ux + 128) >> 8, hy = (y + uy + 128) >> 8;
    const int32_t len = lorry ? 3 : 1;
    for (int32_t k = 0; k <= len; k++) {
      const int32_t bx = (x - ((ux * k * 5) >> 2) + 128) >> 8, by = (y - ((uy * k * 5) >> 2) + 128) >> 8;
      const int32_t amb2 = ((amr + amg + amb) * bod) >> 10;
      if (lorry)
        put(bx, by, (60 * amb2) >> 8, (64 * amb2) >> 8, (60 * amb2) >> 8);
      else
        put(bx, by, (C[0] * amb2) >> 8, (C[1] * amb2) >> 8, (C[2] * amb2) >> 8);
    }
    if (lorry) {
      const int32_t mx = (x - ((ux * 5) >> 2) + 128) >> 8, my = (y - ((uy * 5) >> 2) + 128) >> 8;
      add(mx, my, 230, 120, 10);
    }
    const int32_t tq = ((len + 1) * 5) >> 2;
    const int32_t tx = (x - ux * tq + 128) >> 8, ty = (y - uy * tq + 128) >> 8;
    const int32_t br = CB[c];
    put(tx, ty, 120 + ((135 * br) >> 8), 6 + ((20 * br) >> 8), 4);
    if (br > 128) {
      add(tx + 1, ty, 40, 0, 0);
      add(tx - 1, ty, 40, 0, 0);
      add(tx, ty + 1, 40, 0, 0);
      add(tx, ty - 1, 40, 0, 0);
    }
    const int32_t* K = CK[c] ? BL : BC;
    put(hx, hy, 255, 240 + CK[c] * 8, 200 + CK[c] * 55);
    const int32_t g = 60 + ((rh * 2 * (256 - CD[c])) >> 8);
    const int32_t gr = (g * K[0]) >> 8, gg = (g * K[1]) >> 8, gb = (g * K[2]) >> 8;
    add(hx + 1, hy, gr, gg, gb);
    add(hx - 1, hy, gr, gg, gb);
    add(hx, hy + 1, gr, gg, gb);
    add(hx, hy - 1, gr, gg, gb);
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, (uint8_t)c8(FB[o]), (uint8_t)c8(FB[o + 1]), (uint8_t)c8(FB[o + 2]));
    }
  PFCanvas::present();
}
}  // namespace Tornanti
