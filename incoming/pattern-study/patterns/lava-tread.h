// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lava Tread
// Author:  patternflow-lab
// Lineage: G. A. Macdonald, Pahoehoe, aa, and block lava, American Journal of Science 251 (1953); K. V. Cashman, C. Thornber and J. P. Kauahikaua, Cooling and crystallization of lava in open channels, and the transition of pāhoehoe lava to ʻaʻā, Bulletin of Volcanology 61 (1999); original, pattern round 613
// Twin:    incoming/pattern-study/patterns/lava-tread.js (the JavaScript is the source of truth)
//
// The device's copy of Lava Tread, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the tables (a Bhaskara sine,
// the lava's colour by heat, the ground's grain) and takes 60 KB from the
// heap in six pieces: the wisps, the rubble's cracks and its cells, the
// nearest outline to every LED and how far it is, and the frame. The statics
// come to about 27.5 KB, the steam's field of 18 by 34 cells among them. The
// flow runs at 30 ticks a second. A tick moves every block of each lobe's
// tread, every piece of clinker and every raindrop, and lifts the steam. Turning Lobes lays the lobes out
// again: the outline LEDs are placed along their outline by the nearest
// corner-to-corner segment, and two sweeps over the panel find the nearest
// outline LED to every other LED, which the frame then reads. A frame marks
// each outline's blocks, shades every LED once, draws the clinker, adds the
// steam on the rows that hold any and the rain. The first update() runs the
// flow for 900 ticks before the panel opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LavaTread {
const char* NAME = "Lava Tread";
const char* const KNOB_LABELS[4] = {"Clinker", "Lobes", "Flux", "Rain"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t GY = 122;      // the first row of the ground
constexpr int32_t PRE = 900;     // ticks the flow runs before the panel opens
constexpr int32_t NLM = 5;       // lobes at most
constexpr int32_t RC = 64;       // crust blocks a lobe's tread holds
constexpr int32_t LPM = 192;     // the longest outline, LEDs
constexpr int32_t SMX = 1024;    // outline LEDs at most
constexpr int32_t NP = 64;       // clinker in the air, riding a step or on the ground
constexpr int32_t NRD = 64;      // raindrops
constexpr int32_t FW = 18, FH = 34;  // the steam's field: cells four LEDs square, one spare each side
constexpr int32_t RISE = 70;     // how fast the steam rises, Q8 LEDs a tick
constexpr int32_t HLS[5] = {34, 28, 25, 22, 20};  // a lobe's height for one to five lobes
constexpr int32_t DXS[5] = {0, 14, 12, 10, 9};    // how far each nose stands back from the one below
constexpr int32_t XN = 50;       // the lowest nose's tip
constexpr int32_t G = 16;        // gravity, Q8 LEDs a tick a tick
constexpr uint32_t DS1 = 2346977u, DS2 = 1475934u;  // the flux's two swings: a turn in 61 and in 97 seconds
constexpr int32_t ROPE[6] = {24, 18, 8, 0, -10, -4};  // a pahoehoe rope across, lit on its leading side

constexpr int32_t A_V[3] = {7, 26, 52};        // the tread's speed, Q8 LEDs a tick
constexpr int32_t A_FL[3] = {18, 32, 54};      // the flank's heat far behind the nose
constexpr int32_t A_NH[3] = {52, 72, 88};      // and how fast it rises toward the nose
constexpr int32_t A_F[3] = {300, 400, 560};    // how far the crust stretches round the nose, Q8
constexpr int32_t A_CRUMB[3] = {2, 6, 14};    // the chance a tick of a crumb off the nose's face
constexpr int32_t A_SC[3] = {120, 300, 196};   // the rubble's scale on the flank
constexpr int32_t A_CW[3] = {2, 5, 9};         // how wide its cracks open, Q4 LEDs either side
constexpr int32_t A_BL0[3] = {8, 2, 6}, A_BLR[3] = {7, 5, 6};  // a block's length
constexpr int32_t A_TH0[3] = {1, 2, 4}, A_THR[3] = {0, 3, 3};  // its thickness
constexpr int32_t A_LF[3] = {0, 2, 3};         // how far it stands proud, at most
constexpr int32_t A_GP0[3] = {1, 1, 1}, A_GPR[3] = {0, 1, 2};  // the gap behind it
constexpr int32_t A_DET[3] = {24, 150, 230};   // the chance it tips off the nose, of 256
constexpr int32_t A_RAIN[3] = {0, 20, 64};     // raindrops falling
constexpr int32_t A_FUME[3] = {40, 90, 200};   // the steam a nose gives off a tick
constexpr int32_t A_HISS[3] = {0, 900, 1400};  // and a drop landing on the lava
constexpr int32_t PALK[8][4] = {{0, 0, 0, 0},         {40, 46, 2, 0},        {80, 120, 12, 0},
                                {120, 196, 38, 3},    {160, 250, 88, 8},     {200, 255, 152, 30},
                                {230, 255, 206, 92},  {255, 255, 240, 186}};

static int16_t SIN[1024];                    // Q14, 1024 steps a turn
static uint8_t PR_[256], PG_[256], PB_[256];  // lava by its heat
static int32_t SS8[8];                       // eased steps between lattice points
static uint8_t GN[6 * 128];                  // the ground's grain
static uint8_t* NT = nullptr;                // 4096, the steam's wisps and the flank's dark gaps
static uint8_t* CED = nullptr;               // 4096, how far to the rubble's crack, Q4 LEDs
static uint8_t* CID = nullptr;               // 4096, and the cell's grey
static int16_t* SID = nullptr;               // N, the nearest outline LED
static int8_t* D = nullptr;                  // N, and how far: inside up from 0, outside down from -1
static uint8_t* FB = nullptr;                // N*3, the frame
static bool tablesBuilt = false;

float clinkerK = 0.0f, lobesK = 2.0f, fluxK = 0.0f, rainK = 0.06f;  // where the Lab opens them

static int32_t init = 0, accu = 0, tcount = 0;
static uint32_t rs = 1, p1 = 0, p2 = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nl = 3, k1lay = 0;
static int32_t fm = 256, wx = 0, wacc = 0, gph = 0;
// the lobes
static int32_t LT[NLM], LB[NLM], LX[NLM], LYT[NLM], SA8[NLM], SB8[NLM], LP8[NLM], ST8[NLM];
static int32_t FQ[NLM], MF8[NLM], VI[NLM], LV[NLM], BRK[NLM], BTM[NLM], RH[NLM], RN[NLM], NG[NLM],
    LPX[NLM];
// rows
static int8_t LR[H];
static int16_t FX[H], VF[H];
static int32_t RPH[H], SFR[H];
static uint8_t BOF[H], BVO[H];
static int8_t BW[H];
// columns
static int16_t SU[W], SUL[W];
// the outlines' LEDs
static uint8_t SXs[SMX], SYs[SMX], SEX[SMX];
static int16_t SSs[SMX];
static int8_t SLs[SMX];
static int32_t ns = 0;
// the treads' blocks
static int32_t BM[NLM * RC];
static uint8_t BL[NLM * RC], BT[NLM * RC], BLF[NLM * RC], BC[NLM * RC], BF[NLM * RC];
static int16_t CBI[NLM * LPM];
static uint8_t CBO[NLM * LPM];
// clinker
static int32_t PX[NP], PY[NP], PVX[NP], PVY[NP], PR[NP], PA[NP], PW[NP], PH[NP], PS[NP], PL[NP],
    PC[NP];
// rain
static int32_t RX[NRD], RY[NRD], RV[NRD];
// steam: how thick in each cell, and where the field stands, Q8 LEDs up and across within a cell;
// how far it has risen in all
static int32_t SF[FW * FH], SF2[FW * FH];
static int32_t sy = 0, sx = 0, ry = 0;
static int32_t AV[40];
static int32_t RMX[FH];  // the thickest steam in each row of the field
static int32_t CV[FW];   // and a row of the field eased down to an LED's row

static uint32_t isqrt(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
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

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + ((T[1] - T[0]) * (v + 256)) / 256 : T[1] + ((T[2] - T[1]) * v) / 256;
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

static void tables() {
  if (tablesBuilt) return;
  if (!NT) NT = (uint8_t*)PFMem::alloc(4096);
  if (!CED) CED = (uint8_t*)PFMem::alloc(4096);
  if (!CID) CID = (uint8_t*)PFMem::alloc(4096);
  if (!SID) SID = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!D) D = (int8_t*)PFMem::alloc(N);
  if (!FB) FB = (uint8_t*)PFMem::alloc(N * 3);
  if (!NT || !CED || !CID || !SID || !D || !FB) return;
  for (int32_t i = 0; i < 512; i++) {
    const int32_t p = i * (512 - i);
    const int32_t v = (int32_t)((65536LL * p) / (327680 - p));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)-v;
  }
  for (int32_t i = 0, k = 0; i < 256; i++) {
    while (i > PALK[k + 1][0]) k++;
    const int32_t* a = PALK[k];
    const int32_t* b = PALK[k + 1];
    const int32_t f = ((i - a[0]) * 256) / (b[0] - a[0]);
    PR_[i] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
    PG_[i] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
    PB_[i] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
  }
  trs = 0x2545f491u;
  for (int32_t i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
  {
    int32_t L[64];
    for (int32_t i = 0; i < 64; i++) L[i] = (int32_t)(trnd() & 255u);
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
  {
    int32_t PXv[64], PYv[64];
    for (int32_t i = 0; i < 64; i++) {
      PXv[i] = (i & 7) * 8 + 1 + (int32_t)(trnd() % 6u);
      PYv[i] = (i >> 3) * 8 + 1 + (int32_t)(trnd() % 6u);
    }
    for (int32_t y = 0; y < 64; y++)
      for (int32_t x = 0; x < 64; x++) {
        const int32_t cx = x >> 3, cy = y >> 3;
        int32_t d1 = 1 << 30, d2 = 1 << 30, i1 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0;
        for (int32_t j = -1; j <= 1; j++)
          for (int32_t k = -1; k <= 1; k++) {
            const int32_t gx = cx + k, gy = cy + j;
            const int32_t id = ((gy & 7) << 3) | (gx & 7);
            const int32_t px = PXv[id] + (gx < 0 ? -64 : gx > 7 ? 64 : 0);
            const int32_t py = PYv[id] + (gy < 0 ? -64 : gy > 7 ? 64 : 0);
            const int32_t ex = 2 * x + 1 - 2 * px, ey = 2 * y + 1 - 2 * py;
            const int32_t dd = ex * ex + ey * ey;
            if (dd < d1) {
              d2 = d1;
              x2 = x1;
              y2 = y1;
              d1 = dd;
              i1 = id;
              x1 = px;
              y1 = py;
            } else if (dd < d2) {
              d2 = dd;
              x2 = px;
              y2 = py;
            }
          }
        const int32_t l = (int32_t)isqrt((uint32_t)((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1)));
        const int32_t e = ((d2 - d1) * 2) / (l > 0 ? l : 1);
        CED[y * 64 + x] = (uint8_t)(e > 255 ? 255 : e);
        CID[y * 64 + x] = (uint8_t)((i1 * 37) & 255);
      }
  }
  for (int32_t i = 0; i < 6 * 128; i++) GN[i] = (uint8_t)(trnd() & 255u);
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

// Q8 along the crust to Q8 along the outline: the nose stretches it
static inline int32_t m2s(int32_t i, int32_t m) {
  if (m < SA8[i]) return m;
  const int32_t e = m - SA8[i];
  if (e < MF8[i]) return SA8[i] + ((e * FQ[i]) >> 8);
  return SB8[i] + e - MF8[i];
}
static inline int32_t mEnd(int32_t i) { return SA8[i] + MF8[i] + LP8[i] - SB8[i]; }

// which lobe an LED is in, -1 none
static inline int32_t memb(int32_t x, int32_t y) {
  if (y >= GY) return -1;
  const int32_t L = LR[y];
  return L >= 0 && x <= FX[y] ? L : -1;
}

// the outline's corners: along the top, down the nose a row at a time, back under the foot
static inline int32_t vx(int32_t i, int32_t k) {
  const int32_t hl = LB[i] - LT[i];
  return k == 0 || k == hl + 1 ? 0 : FX[LT[i] + k - 1];
}
static inline int32_t vy(int32_t i, int32_t k) {
  const int32_t hl = LB[i] - LT[i];
  return k == 0 ? LT[i] : k == hl + 1 ? LB[i] - 1 : LT[i] + k - 1;
}

static int16_t* DD = nullptr;  // the squared distances while laying out, in the frame's memory

static inline void consider(int32_t p, int32_t x, int32_t y, int32_t q, int32_t m) {
  const int32_t c = SID[q];
  if (c < 0) return;
  if (m >= 0 && SLs[c] != m) return;
  const int32_t ex = x - SXs[c], ey = y - SYs[c];
  const int32_t d2 = ex * ex + ey * ey;
  if (SID[p] < 0 || d2 < DD[p]) {
    SID[p] = (int16_t)c;
    DD[p] = (int16_t)d2;
  }
}

static void pushBlock(int32_t i, int32_t head) {
  const int32_t len = at3(A_BL0, k1) + rndi(at3(A_BLR, k1) + 1);
  const int32_t th = at3(A_TH0, k1) + rndi(at3(A_THR, k1) + 1);
  const int32_t lf = rndi(at3(A_LF, k1) + 1);
  const int32_t sh = (int32_t)(rnd() & 255u);
  const int32_t gap = at3(A_GP0, k1) + rndi(at3(A_GPR, k1) + 1);
  RH[i] = (RH[i] + 1) & (RC - 1);
  if (RN[i] < RC) RN[i]++;
  const int32_t b = i * RC + RH[i];
  BM[b] = head;
  BL[b] = (uint8_t)len;
  BT[b] = (uint8_t)th;
  BLF[b] = (uint8_t)lf;
  BC[b] = (uint8_t)sh;
  BF[b] = 1;
  NG[i] = gap;
}

// a lobe's tread laid all the way round, some of it fallen off the nose already
static void relay(int32_t i) {
  RN[i] = 0;
  RH[i] = RC - 1;
  const int32_t pd = at3(A_DET, k1);
  int32_t head = mEnd(i) + rndi(1024);
  for (;;) {
    pushBlock(i, head);
    const int32_t b = i * RC + RH[i];
    if (m2s(i, head) >= ST8[i]) BF[b] = rndi(256) < pd ? 2 : 3;
    head = BM[b] - BL[b] * 256 - NG[i] * 256;
    if (head < 0 || RN[i] >= RC) break;
  }
}

// lay the lobes out: their noses, their outlines and the nearest outline to every LED
static void layout() {
  const int32_t hl = HLS[nl - 1], dx = DXS[nl - 1];
  DD = (int16_t*)FB;
  for (int32_t y = 0; y < H; y++) {
    LR[y] = -1;
    FX[y] = -1;
  }
  for (int32_t i = 0; i < nl; i++) {
    const int32_t t = GY - (nl - i) * hl;
    LT[i] = t;
    LB[i] = t + hl;
    const int32_t tip = XN - (nl - 1 - i) * dx;
    int32_t best = -1, by = t, jit = 0;
    for (int32_t r = 0; r < hl; r++) {
      const int32_t y = t + r;
      const int32_t u8 = ((2 * r + 1) * 128) / hl;
      int32_t e = ((u8 - 102) * 256) / 169;
      e = e < -256 ? -256 : e > 256 ? 256 : e;
      const int32_t r8 = (hl * 102 * (256 - (int32_t)isqrt((uint32_t)(65536 - e * e)))) >> 8;
      // a rubbly face, a row at a time
      jit += rndi(3) - 1;
      jit = jit < -1 ? -1 : jit > 1 ? 1 : jit;
      FX[y] = (int16_t)(tip - ((r8 + 128) >> 8) + (r > 0 && r < hl - 1 ? jit : 0));
      LR[y] = (int8_t)i;
      if (FX[y] > best) {
        best = FX[y];
        by = y;
      }
    }
    LX[i] = best;
    LYT[i] = by;
    LV[i] = rndi(61) - 30;
    // the flank in layers three to six rows deep, each running at the core's speed at its middle
    for (int32_t r = 0; r < hl;) {
      int32_t n = 3 + rndi(4);
      if (r + n > hl - 2) n = hl - r;
      const int32_t vf = ((hl - 1 - (2 * r + n - 1)) * 256) / (hl - 1);
      const int32_t bo = rndi(256), bv = rndi(64);
      for (int32_t k = 0; k < n; k++) {
        VF[t + r + k] = (int16_t)vf;
        BOF[t + r + k] = (uint8_t)bo;
        BVO[t + r + k] = (uint8_t)bv;
        // a fold across the layer bows the way it runs, most in the middle
        const int32_t m = 2 * k - n + 1, bw = ((n * n - m * m) * 3) >> 4;
        BW[t + r + k] = (int8_t)(vf < 0 ? -bw : bw);
        RPH[t + r + k] = 0;
      }
      r += n;
    }
  }
  // the columns' first lava from the top
  for (int32_t x = 0; x < W; x++) {
    SU[x] = GY;
    SUL[x] = -1;
    for (int32_t y = 0; y < GY; y++)
      if (memb(x, y) >= 0) {
        SU[x] = (int16_t)y;
        SUL[x] = LR[y];
        break;
      }
  }
  // the outlines: each LED of a lobe with a side not in the lobe, placed along the outline by the
  // nearest point of it
  for (int32_t p = 0; p < N; p++) SID[p] = -1;
  ns = 0;
  for (int32_t i = 0; i < nl; i++) {
    const int32_t t = LT[i], b = LB[i];
    AV[0] = 0;
    for (int32_t k = 1; k <= hl + 1; k++) {
      const int32_t ex = vx(i, k) - vx(i, k - 1), ey = vy(i, k) - vy(i, k - 1);
      AV[k] = AV[k - 1] + (int32_t)isqrt((uint32_t)((ex * ex + ey * ey) << 16));
    }
    for (int32_t r = 0; r < hl; r++) SFR[t + r] = AV[1 + r];
    SA8[i] = AV[1];
    SB8[i] = AV[hl];
    LP8[i] = AV[hl + 1];
    ST8[i] = SFR[LYT[i]];
    LPX[i] = (AV[hl + 1] >> 8) + 1;
    for (int32_t y = t; y < b; y++)
      for (int32_t x = 0; x <= FX[y]; x++) {
        const bool edge = x == FX[y] || y == t || y == b - 1 || x > FX[y - 1] || x > FX[y + 1];
        if (!edge || ns >= SMX) continue;
        int32_t bd = 1 << 30, bs = 0;
        for (int32_t k = 0; k <= hl; k++) {
          const int32_t x0 = vx(i, k), y0 = vy(i, k);
          const int32_t ddx = vx(i, k + 1) - x0, ddy = vy(i, k + 1) - y0;
          const int32_t l2 = ddx * ddx + ddy * ddy;
          const int32_t wx_ = x - x0, wy_ = y - y0;
          int32_t t8 = 0;
          if (l2 > 0) {
            t8 = ((wx_ * ddx + wy_ * ddy) * 256) / l2;
            t8 = t8 < 0 ? 0 : t8 > 256 ? 256 : t8;
          }
          const int32_t ex = wx_ * 256 - ddx * t8, ey = wy_ * 256 - ddy * t8;
          const int32_t d2 = ex * ex + ey * ey;
          if (d2 < bd) {
            bd = d2;
            bs = AV[k] + (((AV[k + 1] - AV[k]) * t8) >> 8);
          }
        }
        const int32_t c = ns++;
        SXs[c] = (uint8_t)x;
        SYs[c] = (uint8_t)y;
        SSs[c] = (int16_t)((bs + 128) >> 8);
        SLs[c] = (int8_t)i;
        SEX[c] = ((y > 0 && x > FX[y - 1]) || (x == FX[y]) || (y + 1 < GY && x > FX[y + 1])) ? 1 : 0;
        SID[y * W + x] = (int16_t)c;
        DD[y * W + x] = 0;
      }
  }
  // the nearest outline LED to every LED, in two sweeps; an LED of a lobe takes only its own lobe's
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, m = memb(x, y);
      if (x > 0) consider(p, x, y, p - 1, m);
      if (y > 0) {
        if (x > 0) consider(p, x, y, p - W - 1, m);
        consider(p, x, y, p - W, m);
        if (x < W - 1) consider(p, x, y, p - W + 1, m);
      }
    }
    for (int32_t x = W - 2; x >= 0; x--) consider(y * W + x, x, y, y * W + x + 1, memb(x, y));
  }
  for (int32_t y = H - 1; y >= 0; y--) {
    for (int32_t x = W - 1; x >= 0; x--) {
      const int32_t p = y * W + x, m = memb(x, y);
      if (x < W - 1) consider(p, x, y, p + 1, m);
      if (y < H - 1) {
        if (x < W - 1) consider(p, x, y, p + W + 1, m);
        consider(p, x, y, p + W, m);
        if (x > 0) consider(p, x, y, p + W - 1, m);
      }
    }
    for (int32_t x = 1; x < W; x++) consider(y * W + x, x, y, y * W + x - 1, memb(x, y));
  }
  for (int32_t p = 0; p < N; p++) {
    if (SID[p] < 0) {
      D[p] = -127;
      continue;
    }
    int32_t d = (int32_t)isqrt((uint32_t)DD[p]);
    d = d > 127 ? 127 : d;
    D[p] = (int8_t)(memb(p & 63, p >> 6) >= 0 ? d : d == 0 ? -1 : -d);
  }
  for (int32_t i = 0; i < nl; i++) {
    FQ[i] = at3(A_F, k3);
    MF8[i] = ((SB8[i] - SA8[i]) * 256) / FQ[i];
    relay(i);
  }
  for (int32_t j = 0; j < NP; j++) PS[j] = 0;
}

// clinker into the air off the face of lobe i at (x, y), half r across, Q8
static void spawnP(int32_t i, int32_t r, int32_t sh, int32_t x, int32_t y) {
  int32_t j = 0;
  while (j < NP && PS[j]) j++;
  if (j >= NP) return;
  PR[j] = r;
  PX[j] = x * 256 + 128 + r;
  PY[j] = y * 256 + 128 - (r >> 1);
  PVX[j] = VI[i] + rndi(16);
  PVY[j] = rndi(32);
  PA[j] = rndi(1024);
  PW[j] = rndi(25) - 12;
  PH[j] = 140 + rndi(100);
  PS[j] = 1;
  PL[j] = i;
  PC[j] = sh;
}
// a block off the tread
static void spawnB(int32_t i, int32_t b, int32_t x, int32_t y) {
  const int32_t r = (BL[b] + BT[b]) * 80;
  spawnP(i, r < 300 ? 300 : r > 1200 ? 1200 : r, BC[b], x, y);
}

// a breakout: the nose sheds every block on it at once
static void gush(int32_t i) {
  for (int32_t k = 0; k < RN[i]; k++) {
    const int32_t b = i * RC + ((RH[i] - k) & (RC - 1));
    if (!(BF[b] & 1)) continue;
    const int32_t q = m2s(i, BM[b]);
    if (q < SA8[i] || q >= SB8[i]) continue;
    BF[b] = 2;
    int32_t y = LT[i];
    while (y + 1 < LB[i] && SFR[y + 1] <= q) y++;
    spawnB(i, b, FX[y], y);
  }
}

// steam into the field at (x, y)
static void hiss(int32_t x, int32_t y, int32_t amt) {
  const int32_t c = (x - (sx >> 8) + 4) >> 2, r = (y + (sy >> 8)) >> 2;
  if (c < 0 || c >= FW || r < 0 || r >= FH) return;
  const int32_t v = SF[r * FW + c] + amt;
  SF[r * FW + c] = v > 16383 ? 16383 : v;
}

static void tread(int32_t i, int32_t pd) {
  const int32_t base = i * RC, sp = VI[i];
  int32_t n = RN[i];
  for (int32_t k = 0; k < n; k++) {
    const int32_t b = base + ((RH[i] - k) & (RC - 1));
    BM[b] += sp;
    if ((BF[b] & 3) == 1 && m2s(i, BM[b]) >= ST8[i]) {
      BF[b] |= 2;
      if (rndi(256) < pd) {
        BF[b] = 2;
        spawnB(i, b, LX[i], LYT[i]);
      }
    }
  }
  // the oldest go under the lobe at the left edge
  const int32_t me = mEnd(i);
  while (n > 0) {
    const int32_t b = base + ((RH[i] - n + 1) & (RC - 1));
    if (BM[b] - BL[b] * 256 >= me)
      n--;
    else
      break;
  }
  RN[i] = n;
  // and new crust comes in from it
  if (n > 0) {
    const int32_t b = base + RH[i];
    const int32_t tail = BM[b] - BL[b] * 256;
    if (tail >= NG[i] * 256) pushBlock(i, tail - NG[i] * 256);
  } else
    pushBlock(i, 0);
}

static void clinker() {
  for (int32_t j = 0; j < NP; j++) {
    const int32_t st = PS[j];
    if (!st) continue;
    const int32_t r = PR[j];
    if (st == 1) {
      PVY[j] += G;
      PX[j] += PVX[j];
      PY[j] += PVY[j];
      PA[j] = (PA[j] + PW[j]) & 1023;
      const int32_t cx = PX[j] >> 8;
      if (cx >= W + 4 || PY[j] > H * 256) {
        PS[j] = 0;
        continue;
      }
      const int32_t sy = cx >= W ? GY : SU[cx];
      if (PY[j] + r >= sy * 256) {
        PY[j] = sy * 256 - r;
        if (PVY[j] > 150) {
          PVY[j] = -((PVY[j] * 3) >> 3);
          PVX[j] = ((PVX[j] * 3) >> 2) + rndi(16);
          PW[j] = rndi(41) - 20;
          if (PH[j] < 215) PH[j] += 40;
        } else {
          PVY[j] = 0;
          PW[j] = 0;
          const int32_t L = cx >= W ? -1 : SUL[cx];
          PS[j] = L >= 0 ? 2 : 3;
          PL[j] = L;
        }
      }
    } else if (st == 2) {
      const int32_t L = PL[j];
      PX[j] += VI[L];
      const int32_t cx = PX[j] >> 8;
      if (cx > LX[L]) {
        PS[j] = 1;
        PVX[j] = VI[L] + rndi(16);
        PVY[j] = 0;
        PW[j] = rndi(25) - 12;
      } else {
        PY[j] = SU[cx] * 256 - r;
        if (SU[cx] > LT[L]) PA[j] = (PA[j] + 5) & 1023;
      }
    } else {
      PX[j] -= VI[nl - 1];
      if (PX[j] + r < (FX[GY - 1] + 1) * 256) {
        PS[j] = 0;
        continue;
      }
      PY[j] = GY * 256 - r;
    }
    if (PH[j] > 0) {
      PH[j] -= 1 + (PH[j] >> 6);
      if (PH[j] < 0) PH[j] = 0;
    }
  }
}

static void rain() {
  const int32_t na = at3(A_RAIN, k4), pp = at3(A_HISS, k4);
  for (int32_t k = 0; k < na; k++) {
    RX[k] += wx * 3;
    RY[k] += RV[k];
    const int32_t hx = RX[k] >> 8, hy = RY[k] >> 8;
    int32_t hit = 0;
    if (hy >= GY)
      hit = 2;
    else if (hy >= 0 && hx >= 0 && hx < W && memb(hx, hy) >= 0)
      hit = 1;
    if (hx < -12 || hx > W + 12) hit = 3;
    if (!hit) continue;
    if (hit == 1) {
      const int32_t df = FX[hy] - hx;
      hiss(hx, hy - 1, pp + (df < 28 ? (28 - df) * 40 : 0));
    }
    RY[k] = -(rndi(40) + 2) * 256;
    RX[k] = (rndi(W + 24) - 12) * 256 + 128;
    RV[k] = 620 + rndi(140);
  }
}

static void steam() {
  const int32_t amb = at3(A_FUME, k4);
  // off the rock, mostly near the noses
  for (int32_t i = 0; i < nl; i++) {
    int32_t x = LX[i] - rndi(20);
    x = x < 0 ? 0 : x;
    hiss(x, SU[x] - 1, amb);
  }
  // rising: a row of cells at a time, spreading and thinning as it goes
  ry += RISE;
  sy += RISE;
  if (sy >= 1024) {
    sy -= 1024;
    for (int32_t r = 0; r < FH; r++)
      for (int32_t c = 0; c < FW; c++) {
        const int32_t rr = r + 1 < FH ? r + 1 : r;
        const int32_t v = SF[rr * FW + c] * 4 + (rr + 1 < FH ? SF[(rr + 1) * FW + c] : 0) + SF[r * FW + c] +
                          (c > 0 ? SF[rr * FW + c - 1] : 0) + (c + 1 < FW ? SF[rr * FW + c + 1] : 0);
        SF2[r * FW + c] = r + 1 < FH ? (v * 7) >> 6 : 0;
      }
    for (int32_t k = 0; k < FW * FH; k++) SF[k] = SF2[k];
  }
  // and blown along by the wind
  sx += wx >> 1;
  if (sx >= 1024 || sx < 0) {
    const bool right = sx >= 1024;
    sx += right ? -1024 : 1024;
    for (int32_t r = 0; r < FH; r++) {
      const int32_t o = r * FW;
      if (right) {
        for (int32_t c = FW - 1; c > 0; c--) SF[o + c] = SF[o + c - 1];
        SF[o] = 0;
      } else {
        for (int32_t c = 0; c < FW - 1; c++) SF[o + c] = SF[o + c + 1];
        SF[o + FW - 1] = 0;
      }
    }
  }
}

static void tick() {
  tcount++;
  p1 += DS1;
  p2 += DS2;
  fm = 256 + ((SIN[p1 >> 22] * 36 + SIN[p2 >> 22] * 28) >> 14);
  wx += rndi(5) - 2;
  wx -= wx / 64;
  wx = wx < -48 ? -48 : wx > 48 ? 48 : wx;
  wacc += wx;
  const int32_t v0 = at3(A_V, k3), fT = at3(A_F, k3);
  const int32_t pd0 = at3(A_DET, k1) + (k3 >> 3), crumb = at3(A_CRUMB, k3);
  for (int32_t i = 0; i < nl; i++) {
    VI[i] = (((v0 * fm) >> 8) * (256 + LV[i])) >> 8;
    FQ[i] += (fT - FQ[i]) >> 3;
    MF8[i] = ((SB8[i] - SA8[i]) * 256) / FQ[i];
    if (BRK[i] > 0) BRK[i]--;
    if (--BTM[i] <= 0) {
      BTM[i] = 1500 + rndi(2700);
      BRK[i] = 256;
      gush(i);
    }
    tread(i, pd0 + BRK[i]);
    // crumbs off the face below the tip
    if (rndi(256) < crumb + (BRK[i] >> 3)) {
      const int32_t y = LYT[i] + rndi(LB[i] - LYT[i]);
      const int32_t r = 250 + rndi(200);
      spawnP(i, r, (int32_t)(rnd() & 255u), FX[y], y);
    }
  }
  for (int32_t y = LT[0]; y < GY; y++) RPH[y] = (RPH[y] + ((VI[LR[y]] * VF[y]) >> 8)) & 65535;
  gph = (gph + VI[nl - 1]) & 32767;
  clinker();
  rain();
  steam();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &clinkerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lobesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fluxK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rainK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(clinkerK, -256, 256);
  k2 = knob256(lobesK, 0, 1024);
  k3 = knob256(fluxK, -256, 256);
  k4 = knob256(rainK, -256, 256);
  int32_t n = 1 + ((k2 + 128) >> 8);
  n = n < 1 ? 1 : n > NLM ? NLM : n;
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    p1 = rnd();
    p2 = rnd();
    nl = n;
    k1lay = k1;
    for (int32_t i = 0; i < NLM; i++) BTM[i] = 300 + rndi(2400);
    for (int32_t k = 0; k < NRD; k++) {
      RX[k] = (rndi(W + 24) - 12) * 256 + 128;
      RY[k] = rndi(H) * 256;
      RV[k] = 620 + rndi(140);
    }
    layout();
    for (int32_t t = 0; t < PRE; t++) tick();
  } else if (n != nl) {
    nl = n;
    k1lay = k1;
    layout();
  } else if (k1 - k1lay > 24 || k1lay - k1 > 24) {
    k1lay = k1;
    for (int32_t i = 0; i < nl; i++) relay(i);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // each outline's blocks this frame
  for (int32_t i = 0; i < nl; i++) {
    const int32_t o = i * LPM, lp = LPX[i];
    for (int32_t q = 0; q < lp; q++) CBI[o + q] = -1;
    for (int32_t k = 0; k < RN[i]; k++) {
      const int32_t b = i * RC + ((RH[i] - k) & (RC - 1));
      if (!(BF[b] & 1)) continue;
      const int32_t h = m2s(i, BM[b]) >> 8, len = BL[b];
      for (int32_t u = 0; u < len; u++) {
        const int32_t q = h - 1 - u;
        if (q < 0) break;
        if (q >= lp) continue;
        CBI[o + q] = (int16_t)b;
        CBO[o + q] = (uint8_t)(len - 1 - u);
      }
    }
  }
  const int32_t fmd = fm - 256;
  const int32_t fl0 = at3(A_FL, k3) + (fmd >> 1), nhk = at3(A_NH, k3);
  const int32_t sc = at3(A_SC, k1), cws = at3(A_CW, k1) * sc;
  const int32_t silver = k1 < 0 ? -k1 : 0;
  const int32_t wet = k4 + 256;  // 0..512
  for (int32_t y = 0; y < H; y++) {
    const int32_t L = y < GY ? LR[y] : -1;
    const int32_t trow = ((((y + BVO[y]) * sc) >> 8) & 63) * 64, ush = BOF[y] - (RPH[y] >> 8);
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      int32_t r = 0, g = 0, b = 0;
      const int32_t d = D[p];
      if (y >= GY) {
        // the ground sliding back under the front, wet in the rain
        const int32_t gy = y - GY, gx = (x + (gph >> 8)) & 127;
        const int32_t v = 16 + ((GN[gy * 128 + gx] * 10) >> 8);
        r = v + 4;
        g = v;
        b = v - 2;
        const int32_t dist = -d;
        int32_t lit = 200 - dist * 12;
        if (lit > 0) {
          r += (lit * 110) >> 8;
          g += (lit * 36) >> 8;
          b += (lit * 10) >> 8;
        }
        if (wet > 128 && NT[((gy * 5) & 63) * 64 + (gx & 63)] > 236 - (wet >> 4)) {
          lit = 255 - dist * 4;
          if (lit > 0) {
            r += (lit * 170) >> 8;
            g += (lit * 64) >> 8;
            b += (lit * 26) >> 8;
          }
          b += 8;
        }
      } else if (L >= 0 && x <= FX[y]) {
        // lava: hotter toward the nose, under the tread's crust or the flank's rubble
        const int32_t c = SID[p], q = SSs[c];
        const int32_t bi = SEX[c] ? CBI[L * LPM + q] : -2;
        const int32_t df = FX[y] - x;
        int32_t h = fl0;
        if (df < 28) h += ((28 - df) * (nhk + (BRK[L] >> 2))) >> 4;
        int32_t crust = 0;
        if (bi >= 0) {
          const int32_t o = CBO[L * LPM + q], len = BL[bi];
          const int32_t edge = len >= 3 && (o == 0 || o == len - 1) ? 1 : 0;
          if (d < BT[bi] - edge) {
            crust = 1;
            const int32_t gv = 38 + ((BC[bi] * 20) >> 8);
            r = gv + 6;
            g = gv;
            b = gv - 3;
            if (d == 0 && BLF[bi] == 0) {
              r += 8;
              g += 6;
              b += 5;
            }
            if (silver) {
              r += (silver * 10) >> 8;
              g += (silver * 14) >> 8;
              b += (silver * 22) >> 8;
              if (silver > 64 && (o & 1)) {
                r -= 6;
                g -= 6;
                b -= 5;
              }
            }
            if (o == 0 || o == len - 1) {
              const int32_t e = h > 60 ? h - 30 : 30;
              r += (e * 90) >> 8;
              g += (e * 22) >> 8;
            }
          }
        }
        if (!crust) {
          int32_t T = -1;
          if (bi == -1 && d < 2)
            T = h + 70;
          else {
            // the flank's rubble, its layer slid along
            const int32_t tq = trow + ((((x + ush) * sc) >> 8) & 63);
            const int32_t ew = cws + (h >> 3) * sc - CED[tq] * 256;
            if (ew > 0) {
              // far from the nose most gaps have gone dark; the hotter, the more of them glow
              if (NT[tq] <= h + 60) T = h + 16 + (h >> 2);
              else {
                r = 14;
                g = 10;
                b = 8;
              }
            } else {
              const int32_t gv = 26 + ((CID[tq] * 16) >> 8), warm = h > 80 ? h - 80 : 0;
              r = gv + 5 + ((warm * 3) >> 2);
              g = gv + (warm >> 3);
              b = gv - 3;
              if (silver) {
                // pahoehoe: a glassy skin in ropes, bowed the way its layer runs, puffed up mid-toe
                const int32_t e = CED[tq] > 48 ? 48 : CED[tq];
                const int32_t sh = ((ROPE[(((x + ush - BW[y]) % 6) + 6) % 6] + (e >> 2)) * silver) >> 8;
                r += ((silver * 10) >> 8) + sh;
                g += ((silver * 14) >> 8) + sh;
                b += ((silver * 22) >> 8) + sh + (sh >> 2);
              }
            }
          }
          if (T >= 0) {
            T = T > 255 ? 255 : T;
            r = PR_[T];
            g = PG_[T];
            b = PB_[T];
          }
        }
      } else {
        // the night, warmed near the lava, and crust standing proud of an outline
        int32_t done = 0;
        if (d >= -3) {
          const int32_t c = SID[p], i2 = SLs[c], q = SSs[c];
          const int32_t bi = SEX[c] ? CBI[i2 * LPM + q] : -1;
          if (bi >= 0) {
            const int32_t o = CBO[i2 * LPM + q], len = BL[bi];
            const int32_t edge = len >= 3 && (o == 0 || o == len - 1) ? 1 : 0;
            // a clinker's top is spiny: a column in two stands one lower, by the block's own pattern
            const int32_t lf = BLF[bi] - edge - ((BC[bi] >> (o & 7)) & 1);
            if (-d <= lf) {
              const int32_t gv = 38 + ((BC[bi] * 20) >> 8);
              r = gv + 6 + (-d == lf ? 8 : 0);
              g = gv + (-d == lf ? 6 : 0);
              b = gv - 3;
              if (edge || o == 0 || o == len - 1) {
                r += 14;
                g += 3;
              }
              done = 1;
            }
          }
        }
        if (!done) {
          const int32_t lit = 56 + d * 12;
          if (lit > 0) {
            r = lit;
            g = (lit * 28) >> 8;
            b = (lit * 10) >> 8;
          }
        }
      }
      FB[p * 3] = (uint8_t)c8(r);
      FB[p * 3 + 1] = (uint8_t)c8(g);
      FB[p * 3 + 2] = (uint8_t)c8(b);
    }
  }
  // clinker in the air and riding the steps
  for (int32_t j = 0; j < NP; j++) {
    const int32_t st = PS[j];
    if (!st) continue;
    const int32_t r = PR[j], R = (r >> 8) + 1;
    const int32_t cx = PX[j] >> 8, cy = PY[j] >> 8;
    const int32_t C = SIN[(PA[j] + 256) & 1023], S = SIN[PA[j]];
    const int32_t gv = 36 + ((PC[j] * 18) >> 8), h = PH[j];
    for (int32_t py = cy - R; py <= cy + R; py++) {
      if (py < 0 || py >= H) continue;
      for (int32_t px = cx - R; px <= cx + R; px++) {
        if (px < 0 || px >= W) continue;
        if (st == 3 && memb(px, py) >= 0) continue;
        const int32_t ex = px * 256 + 128 - PX[j], ey = py * 256 + 128 - PY[j];
        const int32_t lx = (ex * C + ey * S) >> 14, ly = (ey * C - ex * S) >> 14;
        const int32_t ax = lx < 0 ? -lx : lx, ay = ly < 0 ? -ly : ly;
        const int32_t e = ax > ay ? ax : ay;
        if (e > r) continue;
        int32_t cr = gv + 6, cg = gv, cb = gv - 3;
        if (ey > 0) {
          cr += 10;
          cg += 3;
        }
        if (e > r - 200) {
          cr += 8 + ((h * 130) >> 8);
          cg += 4 + ((h * 34) >> 8);
        } else {
          cr += (h * 90) >> 8;
          cg += (h * 22) >> 8;
        }
        const int32_t o = (py * W + px) * 3;
        FB[o] = (uint8_t)c8(cr);
        FB[o + 1] = (uint8_t)c8(cg);
        FB[o + 2] = (uint8_t)c8(cb);
      }
    }
  }
  // steam, frayed by the wisps rising through it, where there is any
  for (int32_t r = 0; r < FH; r++) {
    int32_t m = 0;
    for (int32_t c = 0; c < FW; c++)
      if (SF[r * FW + c] > m) m = SF[r * FW + c];
    RMX[r] = m;
  }
  const int32_t syo = sy >> 8, sxo = sx >> 8, noy = (ry >> 8) & 63, nox = (wacc >> 9) & 63;
  for (int32_t y = 0; y < H; y++) {
    const int32_t fy = y + syo, r0 = fy >> 2, wy = fy & 3;
    if (r0 + 1 >= FH || (RMX[r0] < 16 && RMX[r0 + 1] < 16)) continue;
    for (int32_t c = 0, o = r0 * FW; c < FW; c++, o++) CV[c] = SF[o] * (4 - wy) + SF[o + FW] * wy;
    for (int32_t x = 0; x < W; x++) {
      const int32_t fx = x - sxo + 4, c0 = fx >> 2, wxx = fx & 3;
      const int32_t v = (CV[c0] * (4 - wxx) + CV[c0 + 1] * wxx) >> 4;
      if (v < 16) continue;
      const int32_t n = NT[(((y + noy) >> 1) & 63) * 64 + ((x - nox) & 63)];
      int32_t a = (v * (32 + n)) >> 11;
      a = a > 230 ? 230 : a;
      if (!a) continue;
      const int32_t p = y * W + x;
      const int32_t dist = D[p] >= 0 ? 0 : -D[p];
      int32_t lit = 256 - dist * 6;
      lit = lit < 0 ? 0 : lit;
      const int32_t sr = 96 + ((lit * 159) >> 8), sg = 96 + ((lit * 64) >> 8), sb = 108 - ((lit * 8) >> 8);
      const int32_t q = p * 3;
      FB[q] = (uint8_t)(FB[q] + (((sr - FB[q]) * a) >> 8));
      FB[q + 1] = (uint8_t)(FB[q + 1] + (((sg - FB[q + 1]) * a) >> 8));
      FB[q + 2] = (uint8_t)(FB[q + 2] + (((sb - FB[q + 2]) * a) >> 8));
    }
  }
  // rain, lit orange where it passes the lava
  const int32_t na = at3(A_RAIN, k4);
  for (int32_t k = 0; k < na; k++) {
    const int32_t hx = RX[k] >> 8, hy = RY[k] >> 8;
    for (int32_t u = 0; u < 3; u++) {
      const int32_t y = hy - u, x = hx - (wx * 3 * u) / RV[k];
      if (y < 0 || y >= H || x < 0 || x >= W) continue;
      const int32_t p = y * W + x;
      const int32_t dist = D[p] >= 0 ? 0 : -D[p];
      int32_t lit = 256 - dist * 5;
      lit = lit < 0 ? 0 : lit;
      const int32_t a = u == 0 ? 200 : u == 1 ? 120 : 60;
      const int32_t cr = 34 + ((lit * 170) >> 8), cg = 38 + ((lit * 70) >> 8), cb = 50 + ((lit * 20) >> 8);
      const int32_t o = p * 3;
      FB[o] = (uint8_t)(FB[o] + (((cr - FB[o]) * a) >> 8));
      FB[o + 1] = (uint8_t)(FB[o + 1] + (((cg - FB[o + 1]) * a) >> 8));
      FB[o + 2] = (uint8_t)(FB[o + 2] + (((cb - FB[o + 2]) * a) >> 8));
    }
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  PFCanvas::present();
}

}  // namespace LavaTread
