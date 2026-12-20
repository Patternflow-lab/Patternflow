// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Talus
// Author:  patternflow-lab
// Lineage: talus fall sorting (Kirkby and Statham 1975), pattern round 625
// Twin:    incoming/pattern-study/patterns/talus.js (the JavaScript is the source of truth)
// Round:   625
//
// The device's copy of Talus, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine and the stones'
// colours, and takes 80 KB from the heap in one piece: the cliff as it is
// drawn, the kind of rock at each LED, the scree and how fresh it is, where
// snow lies, and the frame. The cliff is drawn again only when Strata,
// Jointing or the snow moves. A tick moves at most 48 stones and 160 specks
// of dust, and every sixteenth tick weathers the scree by one step. A frame
// works out the cloud shadows on a grid four LEDs apart, copies the scree over
// the cliff under them, and stamps the stones, the scars and the dust on top.
// The first update() lays the old scree and runs 900 ticks before the panel
// opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Talus {
const char* NAME = "Talus";
const char* const KNOB_LABELS[4] = {"Jointing", "Strata", "Bounce", "Thaw"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 900;     // ticks the cliff has been shedding before the panel opens: fifteen seconds
constexpr int32_t NR = 48;       // stones moving at once, at most
constexpr int32_t NDU = 160;     // specks of dust
constexpr int32_t NSC = 16;      // fresh scars on the cliff
constexpr int32_t AY = 62;       // the gully mouth, the fan's apex
constexpr int32_t G = 112;       // gravity, Q12 LEDs a tick a tick
constexpr int32_t GS = 18;       // gravity along the fan
constexpr int32_t VMAX = 4600;   // the fastest a stone comes down the slot, Q12 LEDs a tick
constexpr int32_t VSTOP = 320;   // slower than this a stone on the fan has stopped
constexpr int32_t CVX = 5, CVY = 1;  // the clouds' drift, Q8 LEDs a tick: a LED a second, from the left
constexpr int32_t CT = 24;       // how much of the noise is cloud

// the knobs' anchors at -1, 0 and 1
static const int32_t JSA[3] = {11, 6, 3};       // LEDs between joints
static const int32_t JMA[3] = {150, 256, 460};  // how many stones come down, Q8 of the middle
static const int32_t WTA[5][3] = {{2, 8, 22}, {2, 7, 7}, {3, 5, 2}, {5, 3, 1}, {4, 1, 0}};  // how often each size falls
static const int32_t BMA[3] = {110, 256, 540};   // how far a stone runs, Q8 of the middle
static const int32_t SWA[3] = {170, 256, 370};   // how wide the fan spreads, Q8 of the middle
static const int32_t RPA[3] = {16, 70, 300};     // stones a minute
static const int32_t BTA[3] = {5400, 2700, 900}; // ticks between barrages, at least
static const int32_t SNA[3] = {196, 40, 0};      // how much of the ground the snow still holds, of 256
static const int32_t SNB[3] = {222, 228, 238};   // snow
static const int32_t DR[6] = {430, 150, 80, 50, 34, 24};  // the fan's friction on a stone by its radius

// rock: red sandstone, limestone, grey shale, basalt, ochre; the order the cliff takes them in
static const int32_t PAL[15] = {170, 72, 48, 204, 192, 164, 100, 106, 116, 76, 66, 74, 198, 138, 58};
static const int32_t ORDER[5] = {1, 0, 2, 4, 3};
static const int32_t THK[5] = {256, 330, 180, 280, 230};  // how thick each kind lies, Q8
static const int32_t LICHEN[3] = {118, 122, 104};
static const int32_t SHM[4] = {116, 178, 236, 286};  // shadow, shade, lit and highlight, Q8
static const int32_t LR[5] = {6, 14, 26, 42, 58};    // how far the old scree ran, by radius

float jointK = 0.0f, strataK = 2.0f, bounceK = 0.0f, thawK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t LUT[5 * 4 * 16];
static int32_t SNL[4];  // snow lying over old stones, by their shade, packed
static bool tablesBuilt = false;

static uint8_t* BG = nullptr;   // the cliff, sky and meadow
static uint8_t* SN = nullptr;   // where snow lies below the cliff
static uint8_t* TM = nullptr;   // the kind of rock at each LED of the cliff, +8 on a ledge; 255 off it
static uint8_t* DEP = nullptr;  // the scree: kind + 1, shade << 3, size << 5; 0 for none
static uint8_t* FR = nullptr;   // how fresh it is
static uint8_t* FB = nullptr;   // the frame

static int32_t CR[W], BA[W], DO[W];  // the crest, the cliff's foot, the beds' offset by column
static int32_t GX[H], GW[H];         // the gully's middle and half width, Q8
static int32_t BST[64], BTH[64], BTY[64];  // each bed's top, thickness and kind
static int32_t BI[192];              // the bed at each bed row, from -24
static int32_t RX[NR], RY[NR], VX[NR], VY[NR], RR[NR], RC[NR], RP[NR];  // stones
static int32_t DX[NDU], DY[NDU], DVX[NDU], DVY[NDU], DL[NDU];          // dust
static int32_t SX[NSC], SY[NSC], SR[NSC], SL[NSC];                     // scars
static int32_t dk = 0, sk = 0;

static int32_t init = 0, acc = 0, tk = 0, salt = 0, bgk = -1;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t lb = 0, zy = 0, wd = 0, bt = 0, bn = 0, bx = 0, by = 0, bb = 0, ax = 31;
static int32_t cx = 0, cy = 0;  // the clouds' offset, Q8 LEDs
static int32_t L1[24], L2[60];  // cloud noise at 32-LED and 16-LED cells
static int32_t CI1[17], CF1[17], CI2[17], CF2[17];  // the grid's columns in the cloud cells
static int32_t CD[17 * 33], CRW[17];  // how much shadow at each grid point, and along this row

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
static int32_t hsh(int32_t i, int32_t j, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h = h ^ (h >> 15);
  return (int32_t)(h % 255u) - 127;
}
// value noise over the plane, cells of 1 << sh, -127..127
static int32_t vn2(int32_t x, int32_t y, int32_t sh, int32_t sl) {
  const int32_t i = x >> sh, j = y >> sh, m = (1 << sh) - 1, fx = x & m, fy = y & m;
  const int32_t a = hsh(i, j, sl), b = hsh(i + 1, j, sl), c = hsh(i, j + 1, sl), d = hsh(i + 1, j + 1, sl);
  const int32_t u = a + (((b - a) * fx) >> sh), v = c + (((d - c) * fx) >> sh);
  return u + (((v - u) * fy) >> sh);
}
// value noise along a line, cells of 1 << sh, -127..127
static int32_t vn(int32_t x, int32_t sh, int32_t sl) {
  const int32_t i = x >> sh, f = x & ((1 << sh) - 1);
  const int32_t a = hsh(i, 0, sl), b = hsh(i + 1, 0, sl);
  return a + (((b - a) * f) >> sh);
}

static void tables() {
  if (tablesBuilt) return;
  if (!BG) {
    const size_t sz = (size_t)N * 3 * 2 + (size_t)N * 4;
    uint8_t* m = (uint8_t*)PFMem::alloc(sz);
    if (!m) return;
    BG = m;
    FB = BG + N * 3;
    TM = FB + N * 3;
    DEP = TM + N;
    FR = DEP + N;
    SN = FR + N;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // snow lying over old stones, by their shade, packed
  for (int32_t sh = 0; sh < 4; sh++) {
    int32_t v = 0;
    for (int32_t ch = 0; ch < 3; ch++) {
      int32_t o = ((SNB[ch] * SHM[sh]) >> 8) + (sh == 3 ? 10 : 0);
      o = o > 255 ? 255 : o;
      v = (v << 8) | o;
    }
    SNL[sh] = v;
  }
  // a stone's colour by kind, shade and freshness (sixteen steps), packed
  for (int32_t c = 0; c < 5; c++)
    for (int32_t sh = 0; sh < 4; sh++)
      for (int32_t f = 0; f < 16; f++) {
        int32_t v = 0;
        for (int32_t ch = 0; ch < 3; ch++) {
          const int32_t base = PAL[c * 3 + ch];
          int32_t fr = (base * SHM[sh]) >> 8;
          if (sh == 3) fr += 18;
          const int32_t wb = (base + LICHEN[ch]) >> 1;
          const int32_t wv = (wb * SHM[sh] * 232) >> 16;
          int32_t o = wv + (fr - wv) * f / 15;
          o = o < 0 ? 0 : o > 255 ? 255 : o;
          v = (v << 8) | o;
        }
        LUT[(c * 4 + sh) * 16 + f] = v;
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

// the crest, the foot and the gully: these stay for the life of the panel
static void ground() {
  for (int32_t x = 0; x < W; x++) {
    int32_t c = 9 + (vn(x * 16, 7, salt + 1) >> 5) + (vn(x * 16, 5, salt + 2) >> 6);
    const int32_t dx = iabs(x - 31);
    if (dx < 15) c += (15 - dx) * (15 - dx) * 7 / 225;  // the saddle at the head of the gully
    CR[x] = c < 3 ? 3 : c;
    BA[x] = AY + (dx >> 3) + (vn(x * 16, 6, salt + 3) >> 6);
    DO[x] = (x - 32) * (hsh(0, 0, salt + 4) >> 2) / 256 + (SIN[(x * 48 + (salt & 4095)) & 4095] >> 13);
  }
  for (int32_t y = 0; y < H; y++) {
    GX[y] = 31 * 256 + (SIN[(y * 40 + (salt & 1023)) & 4095] >> 6) + (SIN[(y * 97 + 300) & 4095] >> 7);
    int32_t hw = 0;
    if (y <= AY) {
      if (y < 30) {
        int32_t t = (y - 4) * 256 / 26;
        t = t < 0 ? 0 : t > 256 ? 256 : t;
        hw = 768 + ((2816 * (256 - t) * (256 - t)) >> 16);
      } else hw = 768 + (y - 30) * 16;
    }
    GW[y] = hw;
  }
  ax = GX[AY] >> 8;
}

// the beds and the cliff, again whenever Strata, Jointing or the snow moves; sn is how much of the
// ground the snow holds, of 256
static void cliff(int32_t ns, int32_t jsp, int32_t sn) {
  int32_t v = -24, t = (hsh(0, 2, salt) + 127) % ns, nb = 0;
  while (v < 168 && nb < 64) {
    if (ns > 1) t = (t + 1 + ((hsh(nb, 2, salt) + 127) % (ns - 1))) % ns;
    const int32_t ty = ORDER[t];
    int32_t th = ((4 + (((hsh(nb, 1, salt) + 127) * 8) >> 8)) * THK[ty]) >> 8;
    if (th < 3) th = 3;
    BST[nb] = v;
    BTH[nb] = th;
    BTY[nb] = ty;
    for (int32_t k = 0; k < th; k++)
      if (v + k < 168) BI[v + k + 24] = nb;
    v += th;
    nb++;
  }
  const int32_t pp = jsp <= 4 ? 2 : 0;  // partings within a bed, in shaly rock
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, o = p * 3;
      const int32_t cr = CR[x], ba = BA[x];
      int32_t r, g, b;
      if (y < cr) {
        r = 30 + y * 4;
        g = 60 + y * 5;
        b = 112 + y * 5;
        TM[p] = 255;
        SN[p] = 0;
      } else if (y < ba) {
        int32_t bv = y + DO[x] + (hsh(x >> 1, y, salt + 15) > 96 ? 1 : 0);  // the beds' edges are ragged
        bv = bv < -24 ? -24 : bv > 167 ? 167 : bv;
        const int32_t bi = BI[bv + 24], ty = BTY[bi], rel = bv - BST[bi], th = BTH[bi];
        int32_t lum = 256;
        const int32_t lh = hsh(x, bi, salt + 16);
        if (rel == 0) lum += lh > -40 ? 56 : 16;
        else if (rel == th - 1) lum -= lh > -70 ? 96 : 40;
        // joints: about one column in jsp, never two side by side, running down through a few beds and
        // jogging a LED at some bed faces, not staggered bed by bed the way brick courses are
        const int32_t jt = 127 - 255 / jsp, xj = x - (hsh(bi, 5, salt) & 1);
        if (hsh(xj, 0, salt + 3) > jt && hsh(xj - 1, 0, salt + 3) <= jt && (hsh(xj, bi >> 1, salt + 13) & 3) != 0)
          lum = (lum * 140) >> 8;
        if (pp && rel % pp == pp - 1 && rel != th - 1) lum = (lum * 205) >> 8;
        lum += hsh(x, y, salt + 5) >> 3;
        // rain streaks down the face
        const int32_t sv = hsh(x, 0, salt + 14);
        if (sv > 80 && y > cr + (sv & 15)) lum -= (sv - 80) >> 1;
        const int32_t dg = x * 256 - GX[y], hw = GW[y];
        if (hw > 0 && iabs(dg) < hw) {
          lum = (lum * 128) >> 8;
          if (dg > 0) lum = (lum * (256 - dg * 110 / hw)) >> 8;
          if ((hsh(x, y, salt + 7) & 7) == 0) lum += 34;
        } else if (hw > 0 && iabs(dg) < hw + 256)
          lum += dg < 0 ? 36 : -50;
        if (y == cr) lum += 50;
        if (y >= ba - 3) lum -= (4 - (ba - y)) * 14;
        lum = lum < 0 ? 0 : lum > 420 ? 420 : lum;
        // snow left in runs along the ledges and the crest, and in drifts in the shade of the gully's bowl
        bool snowy = false;
        if (sn > 0) {
          if (y <= cr + 1) snowy = vn(x * 32, 7, salt + 34) + 127 < sn;
          else if (rel == 0 || (rel == 1 && sn > 120)) snowy = vn(x * 32 + bi * 997, 7, salt + 30) + 127 < sn;
          else if (hw > 0 && iabs(dg) < hw && y < 34) snowy = vn2(x, y, 2, salt + 33) + 127 < sn + 60;
        }
        if (snowy) {
          r = (226 * lum) >> 8;
          g = (232 * lum) >> 8;
          b = (242 * lum) >> 8;
        } else {
          r = (PAL[ty * 3] * lum) >> 8;
          g = (PAL[ty * 3 + 1] * lum) >> 8;
          b = (PAL[ty * 3 + 2] * lum) >> 8;
        }
        TM[p] = (uint8_t)(ty + (rel == 0 ? 8 : 0));
        SN[p] = 0;
      } else {
        const int32_t n = (vn(x * 32 + y * 7, 7, salt + 8) >> 3) + (hsh(x, y, salt + 9) >> 4);
        // snow in patches over the meadow and the old scree
        const bool snowy = sn > 0 && vn2(x, y, 3, salt + 31) + 127 + (hsh(x, y, salt + 32) >> 4) < sn - 16;
        if (snowy) {
          r = 206 + (n >> 2);
          g = 214 + (n >> 2);
          b = 226 + (n >> 2);
        } else {
          r = 36 + (n >> 1);
          g = 70 + n;
          b = 32 + (n >> 1);
        }
        SN[p] = snowy ? 1 : 0;
        if (y < ba + 2) {
          r = (r * 170) >> 8;
          g = (g * 170) >> 8;
          b = (b * 170) >> 8;
        }
        TM[p] = 255;
      }
      BG[o] = (uint8_t)(r < 0 ? 0 : r > 255 ? 255 : r);
      BG[o + 1] = (uint8_t)(g < 0 ? 0 : g > 255 ? 255 : g);
      BG[o + 2] = (uint8_t)(b < 0 ? 0 : b > 255 ? 255 : b);
    }
}

// a stone at rest, stamped into the scree with the light from the upper left
static void stamp(int32_t cx, int32_t cy, int32_t r, int32_t c, int32_t f, int32_t sh0) {
  const int32_t rr = r * r + r;
  for (int32_t j = -r; j <= r; j++) {
    const int32_t y = cy + j;
    if (y < 0 || y >= H) continue;
    for (int32_t i = -r; i <= r; i++) {
      const int32_t x = cx + i;
      if (x < 0 || x >= W || i * i + j * j > rr) continue;
      const int32_t p = y * W + x;
      if (r < 2 && (DEP[p] >> 5) > r + 1) continue;  // a chip lands in the gap beside a block
      const int32_t l = -(i + j);
      const int32_t sh = r == 0 ? sh0 : l * 2 > r ? 3 : l >= 0 ? 2 : l > -r ? 1 : 0;
      DEP[p] = (uint8_t)(c + 1 + (sh << 3) + (r << 5));
      FR[p] = (uint8_t)f;
    }
  }
  if (r < 1) return;
  // and its shadow on the stones below and right of it
  for (int32_t j = 1 - r; j <= r + 1; j++) {
    const int32_t y = cy + j;
    if (y < 0 || y >= H) continue;
    for (int32_t i = 1 - r; i <= r + 1; i++) {
      const int32_t x = cx + i;
      if (x < 0 || x >= W) continue;
      if (i * i + j * j <= rr || (i - 1) * (i - 1) + (j - 1) * (j - 1) > rr) continue;
      const int32_t p = y * W + x;
      if (DEP[p]) DEP[p] &= 0xe7;
    }
  }
}

// how big a stone comes off the cliff
static int32_t stoneSize() {
  int32_t tot = 0;
  for (int32_t r = 0; r < 5; r++) tot += at3(WTA[r], k1);
  int32_t u = rndi(tot), r = 0;
  while (r < 4 && u >= at3(WTA[r], k1)) {
    u -= at3(WTA[r], k1);
    r++;
  }
  return r;
}

static void puff(int32_t x, int32_t y, int32_t n, int32_t sp, int32_t life) {
  for (int32_t k = 0; k < n; k++) {
    const int32_t d = dk;
    dk = (dk + 1) % NDU;
    DX[d] = x + rndi(4097) - 2048;
    DY[d] = y + rndi(4097) - 2048;
    DVX[d] = rndi(2 * sp + 1) - sp;
    DVY[d] = -rndi(sp + 1);
    DL[d] = life - rndi(48);
  }
}

static void scar(int32_t x, int32_t y, int32_t r) {
  const int32_t k = sk;
  sk = (sk + 1) % NSC;
  SX[k] = x;
  SY[k] = y;
  SR[k] = r;
  SL[k] = 255;
}

// a stone comes loose: in the gully near (x, y), or anywhere on the face when face is set
static void loose(int32_t x, int32_t y, int32_t r, int32_t face) {
  int32_t k = 0;
  while (k < NR && RP[k] >= 0) k++;
  if (k == NR) return;
  if (x < 0) x = 0;
  if (x > W - 1) x = W - 1;
  const int32_t t = TM[y * W + x];
  if (t == 255) return;
  RX[k] = x << 12;
  RY[k] = y << 12;
  VX[k] = 0;
  VY[k] = 0;
  RR[k] = r;
  RC[k] = t & 7;
  RP[k] = face ? 1 : 0;
  scar(x, y, r < 1 ? 1 : r > 2 ? 2 : r);
}

static void gullyStone(int32_t r) {
  int32_t y = (zy >> 8) + rndi(17) - 8;
  const int32_t lo = CR[ax] + 2;
  y = y < lo ? lo : y > AY - 6 ? AY - 6 : y;
  const int32_t hw = (GW[y] >> 8) - 1;
  const int32_t x = (GX[y] >> 8) + rndi(2 * hw + 1) - hw;
  loose(x, y, r, 0);
}

static void faceStone(int32_t r) {
  int32_t x = rndi(W);
  if (iabs(x * 256 - GX[40]) < GW[40] + 1024) x = (x + 32) & 63;
  const int32_t top = CR[x] + 2, bot = BA[x] - 6;
  if (bot <= top) return;
  loose(x, top + rndi(bot - top), r, 1);
}

static void settle(int32_t k) {
  const int32_t r = RR[k];
  const int32_t sh = 1 + rndi(3);
  stamp((RX[k] + 2048) >> 12, (RY[k] + 2048) >> 12, r, RC[k], 255, sh);
  if (r >= 2) puff(RX[k], RY[k], r, 160, 150);
  RP[k] = -1;
}

static void move(int32_t k, int32_t bm, int32_t sw) {
  const int32_t r = RR[k];
  int32_t x = RX[k], y = RY[k], vx = VX[k], vy = VY[k];
  const int32_t ph = RP[k];
  if (ph == 0) {
    // down the slot, off the walls and the bed
    vy += G;
    if (vy > VMAX) vy = VMAX;
    x += vx;
    y += vy;
    int32_t py = y >> 12;
    if (py > AY) py = AY;
    const int32_t gx = GX[py] << 4;
    int32_t lim = (GW[py] << 4) - (r << 12) - 2048;
    if (lim < 0) lim = 0;
    if (x - gx > lim) {
      x = gx + lim;
      vx = -((vx * 150) >> 8) - rndi(400);
      puff(x + 2048, y, 1 + (r >> 1), 120, 120);
    } else if (gx - x > lim) {
      x = gx - lim;
      vx = -((vx * 150) >> 8) + rndi(400);
      puff(x - 2048, y, 1 + (r >> 1), 120, 120);
    }
    if (rndi(14) == 0) {
      vy = (vy * 150) >> 8;
      vx += rndi(1601) - 800;
      puff(x, y, 1 + (r >> 1), 140, 130);
    }
    if ((y >> 12) >= AY) {
      // out of the mouth and onto the fan
      const int32_t sp = (((vy * 140) >> 8) * sw) >> 8;
      vx = (vx >> 1) + lb + rndi(2 * sp + 1) - sp;
      RP[k] = 2;
      puff(x, y, 2 + r, 200, 170);
    }
  } else if (ph == 1) {
    // straight down the open face, knocked out from a ledge now and then
    vy += G;
    x += vx;
    y += vy;
    vx = (vx * 250) >> 8;
    const int32_t px = (x + 2048) >> 12, py = y >> 12;
    if (px < 0 || px >= W) {
      RP[k] = -1;
      return;
    }
    if (py >= BA[px]) {
      vy = (vy * 90) >> 8;
      vx = rndi(1601) - 800;
      RP[k] = 2;
      puff(x, y, 2 + r, 180, 160);
    } else if (py >= 0 && (TM[py * W + px] & 8) && rndi(3) == 0) {
      vy = (vy * 100) >> 8;
      vx = rndi(2401) - 1200;
      puff(x, y, 1 + (r >> 1), 120, 120);
    }
  } else {
    // rolling out over the scree: friction by size, a hop now and then, a gap for the small ones
    vy += GS;
    const int32_t sp = isqrt(vx * vx + vy * vy);
    const int32_t d = DR[r] * 256 / bm;
    if (sp <= d + VSTOP) {
      RX[k] = x;
      RY[k] = y;
      settle(k);
      return;
    }
    vx -= vx * d / sp;
    vy -= vy * d / sp;
    if (r > 0 && rndi(12) == 0) {
      const int32_t kk = 900 / (r + 1);
      vx += rndi(2 * kk + 1) - kk;
      vx = (vx * 232) >> 8;
      vy = (vy * 232) >> 8;
      puff(x, y, 1 + (r >> 1), 110, 110);
    }
    x += vx;
    y += vy;
    const int32_t px = (x + 2048) >> 12, py = (y + 2048) >> 12;
    if (py >= H + r || px < -r - 1 || px > W + r) {
      RP[k] = -1;
      return;
    }
    if (r < 3 && py >= 0 && py < H && px >= 0 && px < W) {
      const int32_t z = DEP[py * W + px] >> 5;
      if (z >= r + 2 && rndi(16) < 5) {
        RX[k] = x;
        RY[k] = y;
        settle(k);
        return;
      }
    }
  }
  RX[k] = x;
  RY[k] = y;
  VX[k] = vx;
  VY[k] = vy;
}

static void tick(int32_t boost) {
  tk++;
  const int32_t bm = at3(BMA, k3), sw = at3(SWA, k3);
  // frost lets go
  const int32_t p16 = at3(RPA, k4) * at3(JMA, k1) * 64 / 900 * boost;
  if ((int32_t)(rnd() & 65535) < p16) {
    const int32_t r = stoneSize();
    if (rndi(4) == 0) faceStone(r);
    else gullyStone(r);
  }
  // a barrage
  if (--bt <= 0) {
    const int32_t b = at3(BTA, k4);
    bt = b + rndi(b);
    bn = 8 + rndi(14);
    int32_t y = (zy >> 8) + rndi(9) - 4;
    const int32_t lo = CR[ax] + 2;
    y = y < lo ? lo : y > AY - 8 ? AY - 8 : y;
    by = y;
    bx = GX[y] >> 8;
    puff(bx << 12, y << 12, 28, 260, 255);
    scar(bx, y, 2);
  }
  if (bn > 0 && rndi(4) == 0) {
    bn--;
    const int32_t r = stoneSize();
    const int32_t x = bx + rndi(5) - 2;
    const int32_t y = by + rndi(5) - 2;
    loose(x, y, r, 0);
  }
  // a block the size of a car
  if (--bb <= 0) {
    bb = 3600 + rndi(7200);
    if (rndi(3) == 0) faceStone(5);
    else gullyStone(5);
  }
  // the mouth swings, the frost line wanders, the wind turns
  if ((tk & 31) == 0) {
    lb += rndi(401) - 200;
    lb = lb < -1400 ? -1400 : lb > 1400 ? 1400 : lb;
    zy += rndi(129) - 64;
    const int32_t lo = (CR[ax] + 3) << 8, hi = (AY - 10) << 8;
    zy = zy < lo ? lo : zy > hi ? hi : zy;
    wd += rndi(9) - 4;
    wd = wd < -20 ? -20 : wd > 20 ? 20 : wd;
  }
  cx += CVX;
  cy += CVY;
  for (int32_t k = 0; k < NR; k++)
    if (RP[k] >= 0) move(k, bm, sw);
  for (int32_t d = 0; d < NDU; d++) {
    if (DL[d] <= 0) continue;
    DX[d] += DVX[d];
    DY[d] += DVY[d];
    DVX[d] = ((DVX[d] * 244) >> 8) + wd;
    DVY[d] = ((DVY[d] * 244) >> 8) - 4;
    DL[d] -= 3;
  }
  // the scree weathers, and so do the scars
  if ((tk & 15) == 0)
    for (int32_t p = 0; p < N; p++)
      if (FR[p] > 0) FR[p]--;
  if ((tk & 7) == 0)
    for (int32_t k = 0; k < NSC; k++)
      if (SL[k] > 0) SL[k]--;
}

// the old scree the panel opens on: a sorted cone under the gully and an apron along the foot
static void oldScree() {
  const int32_t bm = at3(BMA, k3), ns = 1 + ((k2 + 128) >> 8), spr = (150 * at3(SWA, k3)) >> 8;
  int32_t lf = (60 * bm) >> 8;
  if (lf > 80) lf = 80;
  for (int32_t y = AY; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x - ax, dy = y - AY;
      const int32_t e = lf + (hsh(x >> 1, y >> 1, salt + 11) >> 5);
      if (iabs(dx) * 256 > dy * spr + 256 || ((dx * dx * 3) >> 2) + dy * dy > e * e) continue;
      const int32_t p = y * W + x;
      const int32_t c = ORDER[rndi(ns)];
      DEP[p] = (uint8_t)(c + 1 + ((1 + rndi(3)) << 3));
      FR[p] = (uint8_t)rndi(24);
    }
  for (int32_t n = 0; n < 640; n++) {
    const int32_t r = stoneSize();
    int32_t l = (LR[r] * bm) >> 8;
    l = (l * (128 + rndi(256))) >> 8;
    const int32_t lat = ((rndi(257) - 128) * l * spr) >> 15;
    const int32_t c = ORDER[rndi(ns)];
    const int32_t f = rndi(40);
    const int32_t sh = 1 + rndi(3);
    stamp(ax + lat, AY + 1 + l, r, c, f, sh);
  }
  for (int32_t n = 0; n < 260; n++) {
    int32_t r = stoneSize();
    if (r > 2) r = 2;
    const int32_t x = rndi(W);
    const int32_t y = BA[x] + rndi(2 + r * 3);
    const int32_t c = ORDER[rndi(ns)];
    const int32_t f = rndi(40);
    const int32_t sh = 1 + rndi(3);
    stamp(x, y, r, c, f, sh);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &jointK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &strataK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bounceK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &thawK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !BG) return;
  k1 = knob256(jointK, -256, 256);
  k2 = knob256(strataK, 0, 1024);
  k3 = knob256(bounceK, -256, 256);
  k4 = knob256(thawK, -256, 256);
  const int32_t ns = 1 + ((k2 + 128) >> 8), jsp = at3(JSA, k1), sq = at3(SNA, k4) >> 4;
  const int32_t key = (ns * 16 + jsp) * 16 + sq;
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    salt = rndi(65536);
    cx = (salt & 4095) << 8;
    cy = ((salt >> 4) & 4095) << 8;
    ground();
    cliff(ns, jsp, sq << 4);
    bgk = key;
    for (int32_t k = 0; k < NR; k++) RP[k] = -1;
    for (int32_t p = 0; p < N; p++) {
      DEP[p] = 0;
      FR[p] = 0;
    }
    zy = (AY - 24 + rndi(16)) << 8;
    lb = rndi(1601) - 800;
    bt = 600 + rndi(1800);
    bb = 1800 + rndi(3600);
    oldScree();
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick(3);
  }
  if (key != bgk) {
    cliff(ns, jsp, sq << 4);
    bgk = key;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick(1);
  }
}

// a moving stone, in the colour of fresh rock
static void rock(int32_t cx, int32_t cy, int32_t r, int32_t c) {
  const int32_t rr = r * r + r;
  for (int32_t j = 1 - r; j <= r + 1; j++) {
    const int32_t y = cy + j;
    if (y < 0 || y >= H) continue;
    for (int32_t i = 1 - r; i <= r + 1; i++) {
      const int32_t x = cx + i;
      if (x < 0 || x >= W) continue;
      if (i * i + j * j <= rr || (i - 1) * (i - 1) + (j - 1) * (j - 1) > rr) continue;
      const int32_t o = (y * W + x) * 3;
      FB[o] = (uint8_t)((FB[o] * 120) >> 8);
      FB[o + 1] = (uint8_t)((FB[o + 1] * 120) >> 8);
      FB[o + 2] = (uint8_t)((FB[o + 2] * 120) >> 8);
    }
  }
  for (int32_t j = -r; j <= r; j++) {
    const int32_t y = cy + j;
    if (y < 0 || y >= H) continue;
    for (int32_t i = -r; i <= r; i++) {
      const int32_t x = cx + i;
      if (x < 0 || x >= W || i * i + j * j > rr) continue;
      const int32_t l = -(i + j);
      const int32_t sh = r == 0 ? 3 : l * 2 > r ? 3 : l >= 0 ? 2 : l > -r ? 1 : 0;
      const int32_t v = LUT[(c * 4 + sh) * 16 + 15];
      const int32_t o = (y * W + x) * 3;
      const int32_t cr = (v >> 16) & 255, cg = (v >> 8) & 255, cb = v & 255;
      const int32_t er = cr + (cr >> 3), eg = cg + (cg >> 3), eb = cb + (cb >> 3);
      FB[o] = (uint8_t)(er > 255 ? 255 : er);
      FB[o + 1] = (uint8_t)(eg > 255 ? 255 : eg);
      FB[o + 2] = (uint8_t)(eb > 255 ? 255 : eb);
    }
  }
}

static inline int32_t sm(int32_t f) { return (f * f * (768 - 2 * f)) >> 16; }

// cloud shadows drifting over the mountain: value noise at 32-LED and 16-LED cells, worked out on a
// grid four LEDs apart; the frame is shaded between the grid points in straight lines
static void clouds() {
  const int32_t ox = cx, oy = cy;
  const int32_t i1 = ox >> 13, j1 = oy >> 13, i2 = ox >> 12, j2 = oy >> 12;
  for (int32_t j = 0; j < 6; j++)
    for (int32_t i = 0; i < 4; i++) L1[j * 4 + i] = hsh(i1 + i, j1 + j, salt + 20);
  for (int32_t j = 0; j < 10; j++)
    for (int32_t i = 0; i < 6; i++) L2[j * 6 + i] = hsh(i2 + i, j2 + j, salt + 21);
  for (int32_t n = 0; n < 17; n++) {
    const int32_t X = n * 1024 + ox;
    CI1[n] = (X >> 13) - i1;
    CF1[n] = sm((X >> 5) & 255);
    CI2[n] = (X >> 12) - i2;
    CF2[n] = sm((X >> 4) & 255);
  }
  for (int32_t m = 0; m < 33; m++) {
    const int32_t Y = m * 1024 + oy;
    const int32_t ja = ((Y >> 13) - j1) * 4, fy = sm((Y >> 5) & 255), jb = ((Y >> 12) - j2) * 6, gy = sm((Y >> 4) & 255);
    for (int32_t n = 0; n < 17; n++) {
      const int32_t ia = ja + CI1[n], fx = CF1[n];
      const int32_t a0 = L1[ia] + (((L1[ia + 1] - L1[ia]) * fx) >> 8);
      const int32_t a1 = L1[ia + 4] + (((L1[ia + 5] - L1[ia + 4]) * fx) >> 8);
      const int32_t v1 = a0 + (((a1 - a0) * fy) >> 8);
      const int32_t ib = jb + CI2[n], gx = CF2[n];
      const int32_t b0 = L2[ib] + (((L2[ib + 1] - L2[ib]) * gx) >> 8);
      const int32_t b1 = L2[ib + 6] + (((L2[ib + 7] - L2[ib + 6]) * gx) >> 8);
      const int32_t v2 = b0 + (((b1 - b0) * gy) >> 8);
      CD[m * 17 + n] = ((v1 + (v2 >> 1) - CT) * 3) >> 1;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !BG) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  clouds();
  // the scree over the cliff and the meadow, under the clouds' shadows
  for (int32_t y = 0; y < H; y++) {
    const int32_t m = y >> 2, fy = y & 3;
    int32_t any = 0;
    for (int32_t n = 0; n < 17; n++) {
      CRW[n] = CD[m * 17 + n] * (4 - fy) + CD[m * 17 + 17 + n] * fy;
      if (CRW[n] > 0) any = 1;
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, o = p * 3, d = DEP[p];
      int32_t r, g, b;
      if (d) {
        const int32_t v = SN[p] && FR[p] < 64 ? SNL[(d >> 3) & 3] : LUT[(((d & 7) - 1) * 4 + ((d >> 3) & 3)) * 16 + (FR[p] >> 4)];
        r = (v >> 16) & 255;
        g = (v >> 8) & 255;
        b = v & 255;
      } else {
        r = BG[o];
        g = BG[o + 1];
        b = BG[o + 2];
      }
      if (any) {
        const int32_t n = x >> 2, fx = x & 3;
        int32_t dk = (CRW[n] * (4 - fx) + CRW[n + 1] * fx) >> 4;
        if (dk > 0 && y >= CR[x]) {
          if (dk > 100) dk = 100;
          const int32_t k = 256 - dk;
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          b = (b * k) >> 8;
        }
      }
      FB[o] = (uint8_t)r;
      FB[o + 1] = (uint8_t)g;
      FB[o + 2] = (uint8_t)b;
    }
  }
  // fresh scars on the cliff, a ragged patch a shade paler where the stone came away
  for (int32_t k = 0; k < NSC; k++) {
    const int32_t l = SL[k];
    if (l <= 0) continue;
    const int32_t r = SR[k], rr = r * r + r;
    for (int32_t j = -r; j <= r; j++) {
      const int32_t y = SY[k] + j;
      if (y < 0 || y >= H) continue;
      for (int32_t i = -r; i <= r; i++) {
        const int32_t x = SX[k] + i;
        if (x < 0 || x >= W || i * i + j * j > rr) continue;
        const int32_t p = y * W + x;
        if (TM[p] == 255 || DEP[p] || (hsh(x, y, k + 40) & 3) == 0) continue;
        const int32_t o = p * 3;
        for (int32_t c = 0; c < 3; c++) {
          const int32_t f = FB[o + c];
          int32_t t = f + (f >> 3) + 14;
          if (t > 255) t = 255;
          FB[o + c] = (uint8_t)(f + (((t - f) * l) >> 8));
        }
      }
    }
  }
  for (int32_t k = 0; k < NR; k++)
    if (RP[k] >= 0) rock((RX[k] + 2048) >> 12, (RY[k] + 2048) >> 12, RR[k], RC[k]);
  // dust, settling toward the colour of dry rock
  for (int32_t d = 0; d < NDU; d++) {
    const int32_t l = DL[d];
    if (l <= 0) continue;
    const int32_t x = (DX[d] + 2048) >> 12, y = (DY[d] + 2048) >> 12;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int32_t a = (l > 200 ? 200 : l) >> 1;
    const int32_t o = (y * W + x) * 3;
    FB[o] = (uint8_t)(FB[o] + (((186 - FB[o]) * a) >> 8));
    FB[o + 1] = (uint8_t)(FB[o + 1] + (((172 - FB[o + 1]) * a) >> 8));
    FB[o + 2] = (uint8_t)(FB[o + 2] + (((150 - FB[o + 2]) * a) >> 8));
    if (l > 150 && x + 1 < W) {
      FB[o + 3] = (uint8_t)(FB[o + 3] + (((186 - FB[o + 3]) * a) >> 9));
      FB[o + 4] = (uint8_t)(FB[o + 4] + (((172 - FB[o + 4]) * a) >> 9));
      FB[o + 5] = (uint8_t)(FB[o + 5] + (((150 - FB[o + 5]) * a) >> 9));
    }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  PFCanvas::present();
}
}  // namespace Talus
