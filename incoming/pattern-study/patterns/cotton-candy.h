// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cotton Candy
// Author:  patternflow-lab
// Lineage: original, pattern round 548; the cotton candy machine (William Morrison and John C. Wharton, patented 1899), in which a heated head spinning thousands of times a minute throws molten sugar through fine holes and the jets stretch and set into glassy fibres before they reach the bowl
// Twin:    incoming/pattern-study/patterns/cotton-candy.js (the JavaScript is the source of truth)
//
// The device's copy of Cotton Candy, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones: three 64 x 64 noise tiles blurred from a
// hash, the rim's angle for each column, a cube-root table. The stall runs 60
// ticks a second: 64 bins of floss on the bowl's wall, one cone, one cloud
// held up, the queue and a dozen wisps. A frame lays the wall's floss into
// two density maps column by column, the threads into a third, and blends
// them over the painted stall in the 35 rows they can reach; the other rows
// are the stall as setup() painted it. The rail and its bags are drawn again
// only on a frame where a bag has been hung or bought, and copied back the
// rest of the time. Then each cloud is filled LED by LED inside its box: four tile reads,
// a dozen multiplies and a blend. No libm call runs after setup(), nothing is
// allocated after it, and the frame and the maps come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CottonCandy {
const char* NAME = "Cotton Candy";
const char* const KNOB_LABELS[4] = {"Floss", "Bags", "Cone", "Damp"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int NB = 64;
constexpr int NL = 12;
constexpr int NR = 4;
constexpr int NFW = 12;
constexpr int NQ = 4;
constexpr int BX = 32, BY = 98, RX = 29, RY = 8;
constexpr int HY = 96;
constexpr int FY0 = 88, FY1 = 108;
constexpr int32_t TARGET = 400000;
constexpr int CLIP = 106;

static const int32_t SLOT[4] = {31, 12, 51, 22};
static const int32_t HRc[6] = {40, 14, 128, 150, 30, 172}, HGc[6] = {26, 12, 96, 30, 50, 164}, HBc[6] = {18, 14, 44, 30, 120, 156};
static const int32_t CRc[5] = {26, 24, 52, 36, 60}, CGc[5] = {30, 40, 22, 36, 46}, CBc[5] = {48, 30, 28, 40, 24};
// the sugars: pink, blue, vanilla, lavender, lemon, mint
static const int32_t SR[6] = {255, 95, 246, 186, 250, 104}, SG[6] = {112, 166, 240, 126, 222, 230}, SB[6] = {186, 255, 232, 255, 86, 170};

// knobs, opening where the Lab opens them
float flossK = 0.0f;
float bagsK = 2.0f;
float coneK = 0.0f;
float dampK = 0.06f;

static int32_t SIN[1024];
static uint8_t NFt[4096], NCt[4096], NXt[4096];
static int16_t LN[4096];  // the part of a cloud's light that comes from its tiles alone
static int32_t RA[W], RH[W];
static int32_t CB3[257];
static bool tabled = false;

static uint8_t* BG = nullptr;   // the painted stall, cart and bowl
static uint8_t* FMA = nullptr;  // the bowl's front, drawn over everything
static uint8_t* FMC = nullptr;
static uint8_t* DBk = nullptr;  // the wall's floss behind the head, and its sugar
static uint8_t* CBk = nullptr;
static uint8_t* DFr = nullptr;  // and in front of it
static uint8_t* CFr = nullptr;
static uint8_t* TI = nullptr;   // the threads
static uint8_t* FB = nullptr;   // the frame
constexpr int RY0 = 14, RY1 = 45;  // the rows the rail and its bags cover
static uint8_t* RAILC = nullptr;   // those rows as last drawn: they change only when a bag does
static int32_t rackVer = 1, railVer = 0, railK4 = -1000;
// the rows the wall's floss and the threads can reach
constexpr int ZY0 = 72, ZY1 = 107;

static int init = 0;
static int32_t acc = 0, tk = 0;
static uint32_t rng = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t head = 0, ringRot = 0;
static int32_t f[NB];
static uint8_t fc[NB];
static int32_t tr = 0, tg = 0, tb = 0;
static int32_t pal[6], np = 3, cur = 0, scoopT = 0, pi = 0;
static int32_t ph = 0, pt = 0, al = 0, m = 0, tgt = TARGET, ox = 0, orb = 8, sh = 0, sw = 1000, hx = 32, hy = 56, psh = 0, phx = 32, phy = 56;
static int32_t cx = 0, cy = 0, lift = 0, seedX = 0, seedY = 0;
static uint8_t hist[NL];
static int32_t nh = 0;
static int32_t pon = 0, pgo = 0, pt2 = 0, px = 0, py = 0, pR = 0, pspin = 0, pnh = 1, psx = 0, psy = 0;
static uint8_t phist[NL];
static uint8_t rk[NR * NL];
static int32_t rn[NR], rs[NR], pslot = 0, pbag = 0, qw = 0;
static int32_t qn = 0, qx[NQ + 1], qr[NQ + 1], qh[NQ + 1], qc[NQ + 1], qk[NQ + 1], lv = 0;
static int32_t wx[NFW], wy[NFW], wv[NFW], wl[NFW];
static uint8_t wc[NFW];
static int32_t AR[6], AG[6], AB[6], opq = 256;  // the sugars as the air leaves them

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t hash32(uint32_t x) {
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  return x ^ (x >> 16);
}

// the stall's own generator: xorshift32
static inline uint32_t xr() {
  uint32_t x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return x;
}
static inline int32_t xri(int32_t n) { return (int32_t)(((xr() >> 16) * (uint32_t)n) >> 16); }

// a 64 x 64 noise tile that wraps, blurred from a hash and stretched to 0..255
static void tile(uint8_t* out, uint32_t seed, int passes, int32_t* a, int32_t* b) {
  for (int i = 0; i < 4096; i++) a[i] = (int32_t)(hash32((uint32_t)i * 0x9e3779b1u + seed) >> 24);
  for (int p = 0; p < passes; p++) {
    for (int y = 0; y < 64; y++)
      for (int x = 0; x < 64; x++) {
        int32_t s = 0;
        for (int j = -1; j <= 1; j++)
          for (int i = -1; i <= 1; i++) s += a[((y + j) & 63) * 64 + ((x + i) & 63)];
        b[y * 64 + x] = s / 9;
      }
    int32_t* t = a;
    a = b;
    b = t;
  }
  int32_t lo = 255, hi = 0;
  for (int i = 0; i < 4096; i++) {
    if (a[i] < lo) lo = a[i];
    if (a[i] > hi) hi = a[i];
  }
  for (int i = 0; i < 4096; i++) out[i] = (uint8_t)((a[i] - lo) * 255 / (hi > lo ? hi - lo : 1));
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  int32_t* a = (int32_t*)PFMem::alloc(4096 * 4);
  int32_t* b = (int32_t*)PFMem::alloc(4096 * 4);
  if (!a || !b) return;
  tile(NFt, 17, 1, a, b);
  tile(NCt, 91, 5, a, b);
  tile(NXt, 53, 18, a, b);
  for (int ty = 0; ty < 64; ty++)
    for (int tx = 0; tx < 64; tx++) {
      const int i = ty * 64 + tx;
      const int32_t nx = NXt[i] - 128, nc = NCt[i] - 128;
      const int32_t gx = NXt[ty * 64 + ((tx + 3) & 63)] - NXt[ty * 64 + ((tx - 3) & 63)];
      const int32_t gy = NXt[((ty + 3) & 63) * 64 + tx] - NXt[((ty - 3) & 63) * 64 + tx];
      LN[i] = (int16_t)(((nc * 16) >> 7) + ((nx * 30) >> 7) - ((gx + gy) >> 1));
    }
  // where each column meets the rim: its angle on the front half, and the rim's height there in Q4
  for (int x = 0; x < W; x++) {
    const int32_t want = (2 * x + 1 - 2 * BX) * 8192 / RX;
    int32_t best = 0, bd = 1 << 30;
    for (int32_t an = 0; an <= 512; an++) {
      const int32_t d = cosq(an) - want, ad = d < 0 ? -d : d;
      if (ad < bd) {
        bd = ad;
        best = an;
      }
    }
    RA[x] = want > 16384 || want < -16384 ? -1 : best;
    RH[x] = (RY * sinq(best)) >> 10;
  }
  // the cube root of i / 256, Q8
  for (int i = 0; i <= 256; i++) {
    int32_t r = 0;
    while ((r + 1) * (r + 1) * (r + 1) <= i * 65536) r++;
    CB3[i] = r;
  }
  tabled = true;
}

// the painted stall, the cart and the bowl, which never change
static void buildStatic() {
  static const int32_t BK[36] = {8, 34, 6, 60, 26, 18, 53, 26, 7, 18, 34, 58, 41, 54, 5, 46, 18, 50, 13, 66, 5, 16, 40, 30, 57, 60, 6, 52, 36, 12, 27, 44, 4, 26, 26, 56};
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      int32_t r = 6 + (y >> 4), g = 4 + (y >> 5), b = 16 + y / 10;
      for (int k = 0; k < 36; k += 6) {
        const int32_t dx = x - BK[k], dy = y - BK[k + 1], rr = BK[k + 2] * BK[k + 2], d2 = dx * dx + dy * dy;
        if (d2 < rr) {
          const int32_t a = (rr - d2) * 256 / rr;
          r += (BK[k + 3] * a) >> 8;
          g += (BK[k + 4] * a) >> 8;
          b += (BK[k + 5] * a) >> 8;
        }
      }
      // the awning: red and cream stripes ending in scallops, lit from below
      const int32_t sx = 2 * (x & 7) - 7, edge = 8 + (49 - sx * sx) / 14;
      if (y < edge) {
        const bool red = ((x >> 3) & 1) == 0;
        const int32_t s = 120 + y * 12;
        r = red ? (150 * s) >> 8 : (196 * s) >> 8;
        g = red ? (26 * s) >> 8 : (172 * s) >> 8;
        b = red ? (36 * s) >> 8 : (140 * s) >> 8;
      } else if (y == edge) {
        r >>= 1;
        g >>= 1;
        b >>= 1;
      }
      // the cart: a counter and a striped front
      if (y >= 106) {
        if (y < 108) {
          r = 150;
          g = 146;
          b = 150;
        } else {
          const bool red = ((x + 2) / 6) % 2 == 0;
          const int32_t s = 256 - (y - 108) * 5;
          r = red ? (170 * s) >> 8 : (200 * s) >> 8;
          g = red ? (28 * s) >> 8 : (188 * s) >> 8;
          b = red ? (40 * s) >> 8 : (170 * s) >> 8;
        }
      }
      // inside the bowl: steel, the far wall lit, a warm glow round the head
      const int32_t ex = 2 * x + 1 - 2 * BX, ey = 2 * y + 1 - 2 * BY;
      const int32_t e = ex * ex * 4096 / (4 * RX * RX) + ey * ey * 4096 / (4 * RY * RY);
      if (e < 4096) {
        const int32_t back = ey < 0 ? (-ey * 40) / (2 * RY) : 0;
        r = 20 + back;
        g = 21 + back;
        b = 26 + back;
        const int32_t hx0 = x - BX, hy0 = (y - HY) * 3, hd = hx0 * hx0 + hy0 * hy0;
        if (hd < 200) {
          const int32_t a = (200 - hd) * 256 / 200;
          r += (50 * a) >> 8;
          g += (16 * a) >> 8;
        }
      }
      if (e >= 3500 && e < 4700 && ey < 0) {
        r = 120;
        g = 124;
        b = 134;
      }
      BG[p] = (uint8_t)(r > 255 ? 255 : r);
      BG[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      BG[p + 2] = (uint8_t)(b > 255 ? 255 : b);
      // the bowl's front: its rim and the steel wall under it, drawn over everything
      if (y >= FY0 && y < FY1) {
        const int q = (y - FY0) * W + x;
        int32_t a = 0, cr = 0, cg = 0, cb = 0;
        if (e >= 3500 && e < 4700 && ey >= 0) {
          a = 255;
          cr = 200;
          cg = 204;
          cb = 214;
        } else if (ey >= 0 && e >= 4700) {
          const int32_t half = 29 - (((y - BY) * 3) >> 3);
          const int32_t dx = x - BX;
          if (dx >= -half && dx < half && y < 106) {
            const int32_t hl = dx + 9, s = 150 - (hl < 0 ? -hl : hl) * 5;
            const int32_t v = s < 50 ? 50 : s;
            a = 255;
            cr = v;
            cg = v + 4;
            cb = v + 12;
          }
        }
        FMA[q] = (uint8_t)a;
        FMC[q * 3] = (uint8_t)cr;
        FMC[q * 3 + 1] = (uint8_t)cg;
        FMC[q * 3 + 2] = (uint8_t)cb;
      }
    }
}

// a new palette for the next cloud: one to five sugars in a random order
static void newPalette() {
  const int32_t n = 1 + xri(5);
  for (int i = 0; i < 6; i++) pal[i] = i;
  for (int i = 5; i > 0; i--) {
    const int32_t j = xri(i + 1);
    const int32_t t = pal[i];
    pal[i] = pal[j];
    pal[j] = t;
  }
  np = n > 5 ? 5 : n;
  pi = 0;
  cur = pal[0];
  scoopT = 150 + xri(150);
}

static void newCloud() {
  ph = 0;
  pt = 0;
  m = 0;
  nh = 0;
  lift = 0;
  al = xri(1024) << 8;
  seedX = xri(64);
  seedY = xri(64);
  tgt = TARGET - xri((TARGET * 9) >> 5);
  // each order a little different: where round the bowl, how far out, what shape, how fast, where it is shown
  ox = xri(13) - 6;
  orb = 6 + xri(7);
  sh = xri(101) - 50;
  sw = 800 + xri(400);
  hx = 22 + xri(21);
  hy = 52 + xri(9);
  newPalette();
}

// the cloud just made goes into its bag in the gap on the rail
static void fillBag() {
  const int r = pslot;
  rn[r] = pnh;
  rs[r] = (psx << 6) | psy;
  for (int i = 0; i < NL; i++) rk[r * NL + i] = phist[i];
  pon = 0;
  rackVer++;
}
// the one at the front takes what is held out and walks off; the rest move up
static void handOver() {
  const int L = NQ;
  qx[L] = qx[0];
  qr[L] = qr[0];
  qh[L] = qh[0];
  qc[L] = qc[0];
  qk[L] = qk[0];
  lv = qx[0] < (BX << 8) ? -1 : 1;
  for (int i = 0; i < NQ - 1; i++) {
    qx[i] = qx[i + 1];
    qr[i] = qr[i + 1];
    qh[i] = qh[i + 1];
    qc[i] = qc[i + 1];
    qk[i] = qk[i + 1];
  }
  qn--;
  pgo = 2;
  pt2 = 0;
}
static inline int32_t bagX(int32_t r) { return 8 + r * 16; }

static inline int32_t rimY(int32_t a) { return (BY << 8) + ((RY * sinq(a >> 8)) >> 6); }

// the cloud's radius, Q8: it grows with what it has gathered, fluffier for
// finer floss, smaller in damp air
static int32_t cloudR() {
  const int32_t loft = 256 + ((k1 * 80) >> 8) - (k4 > 0 ? (k4 * 60) >> 8 : 0);
  int32_t i = (m * 16) / (TARGET >> 4);
  i = i > 256 ? 256 : i;
  return (((6144 * CB3[i]) >> 8) * loft) >> 8;
}

static void tick() {
  tk++;
  // the head turns; the threads come off it in the current sugar
  head = (head + 9) & 0x3ffff;
  ringRot = (ringRot + 546) & 0x3ffff;
  const int32_t c = cur;
  tr += ((SR[c] << 8) - tr) >> 5;
  tg += ((SG[c] << 8) - tg) >> 5;
  tb += ((SB[c] << 8) - tb) >> 5;
  // a new scoop of sugar every few seconds
  if (--scoopT <= 0) {
    pi = np > 1 ? (pi + 1 + xri(np - 1)) % np : 0;
    cur = pal[pi];
    scoopT = 150 + xri(200);
  }
  // floss settles on the wall all round, unevenly where the head's wind drifts it
  for (int b = 0; b < NB; b++) {
    const int32_t w = 3 + ((sinq((b << 4) * 3 + (tk >> 2)) + 16384) >> 13);
    const int32_t fv = f[b] + w;
    if (w > 0 && fv > 0) fc[b] = xri(fv) < w * 4 ? (uint8_t)c : fc[b];
    f[b] = fv > 4800 ? 4800 : fv;
  }
  // the cone
  pt++;
  const int32_t R = cloudR();
  if (ph == 0) {
    // a bare cone comes down to the rim
    const int32_t tx = ((BX + ox) << 8) + ((orb * cosq(al >> 8)) >> 6), ty = rimY(al) - 1024;
    cx += (tx - cx) >> 3;
    cy += (ty - cy) >> 3;
    if (pt > 60) {
      ph = 1;
      pt = 0;
    }
  } else if (ph == 1) {
    // swept round the rim, it gathers the floss it passes
    const int32_t sweep = sw + ((k3 * 600) >> 8);
    al = (al - sweep - ((sinq((pt * 5) & 1023) * 500) >> 14)) & 0x3ffff;
    const int32_t bi = ((((al >> 8) - (ringRot >> 8)) & 1023) >> 4);
    for (int j = -3; j <= 3; j++) {
      const int k = (bi + j) & 63;
      const int32_t take = (f[k] * (j == 0 ? 24 : 12)) >> 8;
      f[k] -= take;
      m += take;
      // each twelfth of a cloud keeps the sugar it was made of
      const int32_t n = ((m >> 4) * NL) / (tgt >> 4);
      while (nh < NL && nh <= n) hist[nh++] = fc[k];
    }
    if (k3 > 0) lift = ((m >> 12) * k3) >> 8;
    const int32_t tx = ((BX + ox) << 8) + ((orb * cosq(al >> 8)) >> 6);
    const int32_t ty = rimY(al) - R - (lift << 4);
    cx += (tx - cx) >> 3;
    cy += (ty - cy) >> 3;
    if (m >= tgt || pt > 2400) {
      // done: it is held up to be seen, and the next cone goes down
      if (pon) {
        if (pgo == 1) fillBag();
        else pon = 0;
      }
      pon = 1;
      pt2 = 0;
      pgo = 0;
      pbag = 0;
      px = cx;
      py = cy;
      pR = R;
      pspin = 0;
      pnh = nh < 1 ? 1 : nh;
      psx = seedX;
      psy = seedY;
      psh = sh;
      phx = hx;
      phy = hy;
      for (int i = 0; i < NL; i++) phist[i] = hist[i];
      newCloud();
      cx = ((BX + ox) << 8) + ((orb * cosq(al >> 8)) >> 6);
      cy = -4096;
    }
  }
  // bags on the rail, and the most the seller keeps there
  int32_t bags = 0, gap = -1;
  for (int r = NR - 1; r >= 0; r--) {
    if (rn[r]) bags++;
    else gap = r;
  }
  const int32_t keep = k2 >> 8;
  // the cloud just made: turned in the light over the bowl until the next is
  // more than half made, then handed over and carried off, bagged and hung in
  // a gap on the rail, or put down behind the counter
  if (pon) {
    pt2++;
    if (pgo == 0) {
      px += ((phx << 8) - px) >> 4;
      py += ((phy << 8) - py) >> 4;
      pspin += 6;
      if (pt2 > 150 && m * 20 > tgt * 12) {
        if (qn > 0 && (bags >= keep || xri(2) > 0)) {
          handOver();
        } else if (bags < keep) {
          pgo = 1;
          pt2 = 0;
          pslot = gap;
        } else {
          pgo = 3;
          pt2 = 0;
        }
      }
    } else if (pgo == 1) {
      px += ((bagX(pslot) << 8) - px) >> 3;
      py += ((31 << 8) - py) >> 3;
      pR += (1984 - pR) >> 3;
      if (pt2 >= 70) fillBag();
    } else if (pgo == 3) {
      py += 40 + pt2 * 4;
      if (py > (CLIP + 40) << 8) pon = 0;
    } else {
      // carried off over the head of the one who bought it
      qx[NQ] += lv * (90 + pt2 * 2);
      px += (qx[NQ] - px) >> 3;
      py += (((qh[NQ] - 26) << 8) - py) >> 3;
      if (qx[NQ] < -(40 << 8) || qx[NQ] > (W + 40) << 8) {
        pon = 0;
        lv = 0;
      }
    }
  }
  // people come up to the cart now and then and wait their turn
  if (qn < NQ && xri(10000) < 12) {
    const int i = qn++;
    qx[i] = xri(2) ? -(12 << 8) : (W + 12) << 8;
    qr[i] = 5 + xri(4);
    qh[i] = 104 + xri(12);
    qc[i] = xri(6);
    qk[i] = xri(5);
  }
  for (int i = 0; i < qn; i++) qx[i] += ((SLOT[i] << 8) - qx[i]) >> 5;
  // one who has waited a while with nothing held out buys a bag off the rail
  if (!pon && qn > 0 && bags > 0 && qx[0] > ((SLOT[0] - 2) << 8) && qx[0] < ((SLOT[0] + 2) << 8)) {
    if (++qw > 360) {
      int r = xri(NR);
      while (!rn[r]) r = (r + 1) & (NR - 1);
      pon = 1;
      pbag = 1;
      pspin = 0;
      pR = 1984;
      px = bagX(r) << 8;
      py = 31 << 8;
      pnh = rn[r];
      psx = rs[r] >> 6;
      psy = rs[r] & 63;
      for (int i = 0; i < NL; i++) phist[i] = rk[r * NL + i];
      rn[r] = 0;
      rackVer++;
      qw = 0;
      handOver();
    }
  } else {
    qw = 0;
  }
  // flyaways: dry floss lifts off the rim and floats up
  const int32_t dry = 40 - ((k4 * 40) >> 8);
  if (xri(1000) < dry) {
    for (int k = 0; k < NFW; k++)
      if (wl[k] <= 0) {
        const int32_t a = xri(512) + 512;
        wx[k] = (BX << 8) + ((RX * cosq(a)) >> 6);
        wy[k] = (BY << 8) + ((RY * sinq(a)) >> 6) - 1024;
        wv[k] = 40 + xri(60);
        wl[k] = 200 + xri(200);
        wc[k] = fc[xri(64)];
        break;
      }
  }
  for (int k = 0; k < NFW; k++)
    if (wl[k] > 0) {
      wl[k]--;
      wy[k] -= wv[k];
      wx[k] += sinq(((wl[k] * 7) + k * 100) & 1023) >> 9;
    }
}

void setup() {
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!FMA) FMA = (uint8_t*)PFMem::alloc(W * (FY1 - FY0));
  if (!FMC) FMC = (uint8_t*)PFMem::alloc(W * (FY1 - FY0) * 3);
  if (!DBk) DBk = (uint8_t*)PFMem::alloc(NPX);
  if (!CBk) CBk = (uint8_t*)PFMem::alloc(NPX);
  if (!DFr) DFr = (uint8_t*)PFMem::alloc(NPX);
  if (!CFr) CFr = (uint8_t*)PFMem::alloc(NPX);
  if (!TI) TI = (uint8_t*)PFMem::alloc(NPX);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!RAILC) RAILC = (uint8_t*)PFMem::alloc(W * (RY1 - RY0) * 3);
  if (!tabled) tables();
}

static bool ready() { return tabled && BG && FMA && FMC && DBk && CBk && DFr && CFr && TI && FB && RAILC; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &flossK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bagsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &coneK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(flossK, -256, 256);
  k2 = knob256(bagsK, 0, 1024);
  k3 = knob256(coneK, -256, 256);
  k4 = knob256(dampK, -256, 256);
  if (!init) {
    init = 1;
    rng = rnd32() | 1u;
    buildStatic();
    head = xri(0x3ffff);
    for (int r = 0; r < NR; r++) {
      newPalette();
      rn[r] = r < (k2 >> 8) ? NL : 0;
      rs[r] = xri(4096);
      for (int i = 0; i < NL; i++) rk[r * NL + i] = (uint8_t)pal[(i * np) / NL];
    }
    newCloud();
    qn = 2;
    for (int i = 0; i < 2; i++) {
      qx[i] = SLOT[i] << 8;
      qr[i] = 5 + xri(4);
      qh[i] = 104 + xri(12);
      qc[i] = xri(6);
      qk[i] = xri(5);
    }
    for (int b = 0; b < NB; b++) {
      f[b] = 600 + xri(1400);
      fc[b] = (uint8_t)pal[xri(np)];
    }
    // a cloud half made when the panel opens
    ph = 1;
    m = (TARGET >> 1) + xri(TARGET >> 2);
    for (nh = 0; nh < (m * NL) / TARGET + 1 && nh < NL; nh++) hist[nh] = (uint8_t)pal[(nh * np) / NL];
    cx = ((BX + ox) << 8) + ((orb * cosq(al >> 8)) >> 6);
    cy = (BY << 8) - cloudR();
    tr = SR[cur] << 8;
    tg = SG[cur] << 8;
    tb = SB[cur] << 8;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// one cloud of floss: centre (cx, cy) Q8, half-width and half-height Q8,
// its layers' sugars, lumps from the coarse tile at its own offset
static void cloud(int32_t ccx, int32_t ccy, int32_t rx, int32_t ry, const uint8_t* hs, int32_t n, int32_t tox, int32_t toy, int32_t lump, int32_t tw, int32_t spin, int32_t gloss) {
  if (rx < 512 || ry < 512) return;
  int32_t x0 = ((ccx - rx) >> 8) - 3, x1 = ((ccx + rx) >> 8) + 3, y0 = ((ccy - ry) >> 8) - 3, y1 = ((ccy + ry) >> 8) + 3;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > CLIP - 1) y1 = CLIP - 1;
  const int32_t iu = (4096 * 4096) / rx, iv = (4096 * 4096) / ry;
  const int32_t soft = (8192 * 700) / (rx < ry ? rx : ry);
  const int32_t cxi = ccx >> 8, cyi = ccy >> 8;
  // the sugar at each layer index, the index taken from -64 so the modulo is done once here
  uint8_t LQ[256];
  {
    int32_t r = ((-64 % n) + n) % n;
    for (int j = 0; j < 256; j++) {
      LQ[j] = hs[n - 1 - r];
      if (++r == n) r = 0;
    }
  }
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t v = ((y * 256 + 128 - ccy) * iv) >> 12;
    const int32_t vv = (v * v) >> 12;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t u = ((x * 256 + 128 - ccx) * iu) >> 12;
      const int32_t tx = (x - cxi + tox) & 63, ty = (y - cyi + toy) & 63;
      const int32_t nx = NXt[ty * 64 + tx] - 128, nc = NCt[ty * 64 + tx] - 128, nf = NFt[ty * 64 + ((tx + (spin >> 4)) & 63)] - 128;
      const int32_t e = ((u * u) >> 12) + vv - ((nx * lump) >> 7) - nc * 2 - nf * 4;
      if (e >= 4096) continue;
      int32_t a = (4096 - e) * 256 / soft;
      a = ((a > 255 ? 255 : a) * opq) >> 8;
      // which layer shows here: the oldest at the bottom, twisted round, in soft patches
      const int32_t pq = (((v + 4096) * n) >> 5) + ((u * tw) >> 12) + nc * 4 + nf + spin;
      const int32_t li = pq >> 8, fr = pq & 255;
      const int32_t q0 = LQ[(li + 64) & 255];
      const int32_t w1 = fr > 160 ? (fr - 160) * 8 / 3 : 0;
      const int32_t q1 = w1 ? LQ[(li + 65) & 255] : q0;
      // each lump lit from the upper left, darker in the folds between
      int32_t lit = 190 - ((u * 36) >> 12) - ((v * 50) >> 12) + ((nf * 30) >> 7) + LN[ty * 64 + tx];
      // fibres wound round by the cone: long sideways, thin up and down
      lit += ((NFt[((ty * 3) & 63) * 64 + (((tx >> 2) + (spin >> 5)) & 63)] - 128) * 70) >> 7;
      if (gloss > 0) {
        const int32_t gu = u + 1400, gv = v + 1800, g2 = ((gu * gu) >> 12) + ((gv * gv) >> 12);
        if (g2 < 160) lit += ((160 - g2) * gloss) >> 9;
      }
      lit = lit < 40 ? 40 : lit > 300 ? 300 : lit;
      int32_t cr = AR[q0], cg = AG[q0], cb = AB[q0];
      if (w1) {
        cr += ((AR[q1] - cr) * w1) >> 8;
        cg += ((AG[q1] - cg) * w1) >> 8;
        cb += ((AB[q1] - cb) * w1) >> 8;
      }
      // where it is lit hardest the floss goes white
      const int32_t wt = lit > 236 ? (lit - 236) * 2 : 0;
      int32_t r = ((cr * lit) >> 8) + (((255 - cr) * wt) >> 8), g = ((cg * lit) >> 8) + (((255 - cg) * wt) >> 8), b = ((cb * lit) >> 8) + (((255 - cb) * wt) >> 8);
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      uint8_t* o = FB + (y * W + x) * 3;
      o[0] = (uint8_t)(o[0] + (((r - o[0]) * a) >> 8));
      o[1] = (uint8_t)(o[1] + (((g - o[1]) * a) >> 8));
      o[2] = (uint8_t)(o[2] + (((b - o[2]) * a) >> 8));
    }
  }
}

// a thread: one LED wide, kept where it is brightest
static void line(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t a) {
  const int32_t dx = x1 - x0, dy = y1 - y0;
  const int32_t adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  const int32_t n = (adx > ady ? adx : ady) >> 7;
  const int32_t steps = n < 1 ? 1 : n;
  for (int32_t i = 0; i <= steps; i++) {
    const int32_t x = (x0 + (dx * i) / steps) >> 8, y = (y0 + (dy * i) / steps) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int p = y * W + x;
    if (a > TI[p]) TI[p] = (uint8_t)a;
  }
}

// someone from behind: a head and shoulders, the hair's top edge lit
static void person(int32_t pcx, int32_t phy0, int32_t r, int32_t hc, int32_t cc) {
  const int32_t r2 = r * r;
  for (int32_t y = phy0 - r; y < H; y++) {
    if (y < 0) continue;
    const int32_t dy = y - phy0;
    const int32_t s = dy > r - 2 ? r + 3 + ((dy - r + 2) >> 1) : 0;
    const int32_t hw = s > r * 2 + 2 ? r * 2 + 2 : s;
    for (int32_t x = pcx - hw - r; x <= pcx + hw + r; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x - pcx, d2 = dx * dx + dy * dy;
      uint8_t* o = FB + (y * W + x) * 3;
      if (d2 <= r2) {
        const int32_t rim = dy < 0 && d2 > r2 - 2 * r ? 80 : 0;
        const int32_t r0 = HRc[hc] + rim, g0 = HGc[hc] + ((rim * 3) >> 2), b0 = HBc[hc] + (rim >> 1);
        o[0] = (uint8_t)(r0 > 255 ? 255 : r0);
        o[1] = (uint8_t)(g0 > 255 ? 255 : g0);
        o[2] = (uint8_t)(b0 > 255 ? 255 : b0);
      } else if (s > 0 && dx >= -hw && dx <= hw) {
        const int32_t rim = (dx == -hw || dx == hw) ? 24 : 0;
        o[0] = (uint8_t)(CRc[cc] + rim);
        o[1] = (uint8_t)(CGc[cc] + rim);
        o[2] = (uint8_t)(CBc[cc] + rim);
      }
    }
  }
}

static inline void plot(int32_t x, int32_t y, uint8_t r, uint8_t g, uint8_t b) {
  uint8_t* o = FB + (y * W + x) * 3;
  o[0] = r;
  o[1] = g;
  o[2] = b;
}

// the rail and the bags on it, each a small cloud in a clear sleeve
static void drawRail() {
  for (int x = 0; x < W; x++) plot(x, 14, 90, 84, 80);
  for (int r = 0; r < NR; r++) {
    if (rn[r] == 0) continue;
    const int32_t bx = bagX(r);
    cloud(bx << 8, 31 << 8, 1792, 3072, rk + r * NL, rn[r], rs[r] >> 6, rs[r] & 63, 900, 400, 0, 0);
    // the bag: a clear sleeve with a shine down one side, a printed card and a tie
    for (int32_t y = 19; y <= 44; y++)
      for (int32_t x = bx - 7; x <= bx + 7; x++) {
        const bool edge = x == bx - 7 || x == bx + 7 || y == 44;
        const bool shine = x == bx - 5 && y > 22 && y < 38;
        uint8_t* o = FB + (y * W + x) * 3;
        const int32_t a = edge ? 70 : shine ? 60 : 20;
        o[0] = (uint8_t)(o[0] + (((205 - o[0]) * a) >> 8));
        o[1] = (uint8_t)(o[1] + (((215 - o[1]) * a) >> 8));
        o[2] = (uint8_t)(o[2] + (((235 - o[2]) * a) >> 8));
      }
    for (int32_t y = 15; y <= 18; y++)
      for (int32_t x = bx - 4; x <= bx + 4; x++) {
        const bool st = y == 16;
        plot(x, y, st ? 236 : 196, st ? 226 : 40, st ? 200 : 54);
      }
    for (int32_t x = bx - 1; x <= bx + 1; x++) plot(x, 19, 222, 180, 60);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  memset(DBk + ZY0 * W, 0, (ZY1 - ZY0) * W);
  memset(DFr + ZY0 * W, 0, (ZY1 - ZY0) * W);
  memset(TI + ZY0 * W, 0, (ZY1 - ZY0) * W);
  // the air: dry floss stays fine and scatters the light pale; damp floss
  // takes up water, collapses into deeper colour and lets the light through
  {
    const int32_t pale = k4 < 0 ? (-k4 * 150) >> 8 : 0, deep = k4 > 0 ? (k4 * 140) >> 8 : 0;
    opq = 256 - (k4 > 0 ? (k4 * 90) >> 8 : 0);
    for (int c = 0; c < 6; c++) {
      const int32_t r = SR[c], g = SG[c], b = SB[c], grey = ((r + g + b) * 85) >> 8;
      const int32_t r2 = r + (((255 - r) * pale) >> 8) + (((r - grey) * deep) >> 8);
      const int32_t g2 = g + (((255 - g) * pale) >> 8) + (((g - grey) * deep) >> 8);
      const int32_t b2 = b + (((255 - b) * pale) >> 8) + (((b - grey) * deep) >> 8);
      AR[c] = r2 < 0 ? 0 : r2 > 255 ? 255 : r2;
      AG[c] = g2 < 0 ? 0 : g2 > 255 ? 255 : g2;
      AB[c] = b2 < 0 ? 0 : b2 > 255 ? 255 : b2;
    }
  }
  // the floss on the wall: a soft bank along the back rim and another along
  // the front, as high as the floss on the ring there, kept where it is densest
  const int32_t loft = 256 + ((k1 * 90) >> 8) - ((k4 * 70) >> 8);
  const int32_t rot = ringRot >> 8;
  for (int x = 0; x < W; x++) {
    const int32_t a0 = RA[x];
    if (a0 < 0) continue;
    for (int side = 0; side < 2; side++) {
      const int32_t an = side == 0 ? (1024 - a0) & 1023 : a0;
      const int32_t rel = (an - rot) & 1023, b0 = rel >> 4, b1 = (b0 + 1) & 63, fr = rel & 15;
      const int32_t fv = f[b0] + (((f[b1] - f[b0]) * fr) >> 4);
      int32_t h = ((fv >> 3) * loft) >> 8;  // Q4 LEDs
      h = h > 240 ? 240 : h;
      uint8_t* D = side ? DFr : DBk;
      uint8_t* C = side ? CFr : CBk;
      const int32_t yb = side ? (BY * 16 + RH[x]) >> 4 : (BY * 16 - RH[x]) >> 4;
      const int32_t top = yb - (h >> 4) - 2;
      for (int32_t y = top < 0 ? 0 : top; y <= yb; y++) {
        const int32_t up = (yb - y) * 16;
        const int32_t w = up >= h + 32 ? 0 : 255 - (up * 255) / (h + 32);
        const int p = y * W + x;
        if (w > D[p]) {
          D[p] = (uint8_t)w;
          C[p] = fc[fr < 8 ? b0 : b1];
        }
      }
    }
  }
  // the threads: spiral arms from the head to the wall, thin and bright
  const int32_t na = 3 + (((k1 + 256) * 6) >> 9);
  const int32_t step = (1024 * 256) / na;
  for (int32_t k = 0; k < na; k++) {
    const int32_t base = (head >> 8) + ((k * step) >> 8);
    int32_t lx = BX * 256, ly = HY * 256;
    for (int32_t j = 1; j <= 8; j++) {
      const int32_t ang = (base - j * 38) & 1023;
      const int32_t rho = 1024 + j * 800;
      const int32_t qx0 = BX * 256 + ((rho * cosq(ang)) >> 14), qy0 = HY * 256 + (((rho * sinq(ang)) >> 14) * RY) / RX;
      const int32_t a = 190 - j * 16 - ((k1 + 256) >> 3);
      if (j < 4 || (int32_t)(hash32((uint32_t)((k << 8) + j + (tk >> 2))) & 255) > ((k1 + 256) >> 2)) line(lx, ly, qx0, qy0, a);
      lx = qx0;
      ly = qy0;
    }
  }
  // the wall's floss behind, the threads, the floss in front, over the painted stall
  const int32_t t2 = tk >> 2, t3 = tk >> 3;
  memcpy(FB, BG, ZY0 * W * 3);
  memcpy(FB + ZY1 * W * 3, BG + ZY1 * W * 3, (H - ZY1) * W * 3);
  for (int y = ZY0; y < ZY1; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x, q = p * 3;
      int32_t r = BG[q], g = BG[q + 1], b = BG[q + 2];
      int32_t d = DBk[p];
      if (d) {
        const int32_t k = CBk[p], n = NCt[((y + t2) & 63) * 64 + (x & 63)] + (NFt[(y & 63) * 64 + ((x + t3) & 63)] >> 2);
        int32_t a = (d * (n * 2 - 140)) >> 9;
        a = a < 0 ? 0 : a > 220 ? 220 : a;
        r += ((((AR[k] * 220) >> 8) - r) * a) >> 8;
        g += ((((AG[k] * 220) >> 8) - g) * a) >> 8;
        b += ((((AB[k] * 220) >> 8) - b) * a) >> 8;
      }
      const int32_t t = TI[p];
      if (t) {
        r += (((tr >> 9) + 128) * t) >> 8;
        g += (((tg >> 9) + 128) * t) >> 8;
        b += (((tb >> 9) + 128) * t) >> 8;
      }
      d = DFr[p];
      if (d) {
        const int32_t k = CFr[p], n = NCt[((y + t2) & 63) * 64 + ((x + 21) & 63)] + (NFt[(y & 63) * 64 + ((x + 7 + t3) & 63)] >> 2);
        int32_t a = (d * (n * 2 - 160)) >> 9;
        a = a < 0 ? 0 : a > 200 ? 200 : a;
        r += ((((AR[k] * 240) >> 8) - r) * a) >> 8;
        g += ((((AG[k] * 240) >> 8) - g) * a) >> 8;
        b += ((((AB[k] * 240) >> 8) - b) * a) >> 8;
      }
      FB[q] = (uint8_t)(r > 255 ? 255 : r);
      FB[q + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[q + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the head: a turning drum with its heater glowing through the slots
  for (int y = HY - 4; y <= HY + 1; y++)
    for (int x = BX - 4; x <= BX + 4; x++) {
      if (y == HY - 4) {
        plot(x, y, 180, 184, 192);
        continue;
      }
      const int32_t slot = ((x * 64 + (head >> 6)) >> 6) & 3;
      const int32_t glow = slot == 0 ? 255 : 120;
      plot(x, y, (uint8_t)glow, (uint8_t)((glow * 90) >> 8), (uint8_t)((glow * 20) >> 8));
    }
  // the bags on the rail, drawn again only when one has been hung or bought or the air has changed
  if (rackVer != railVer || k4 != railK4) {
    railVer = rackVer;
    railK4 = k4;
    drawRail();
    memcpy(RAILC, FB + RY0 * W * 3, (RY1 - RY0) * W * 3);
  } else {
    memcpy(FB + RY0 * W * 3, RAILC, (RY1 - RY0) * W * 3);
  }
  // the cone, then its cloud over it
  {
    const int32_t R = cloudR();
    const int32_t tall = 256 + (k3 > 0 ? (k3 * 150) >> 8 : (k3 * 60) >> 8) + sh;
    const int32_t wide = 256 - (k3 > 0 ? (k3 * 60) >> 8 : (k3 * 70) >> 8) - (sh >> 1);
    const int32_t ptall = tall - sh + psh, pwide = wide + (sh >> 1) - (psh >> 1);
    const int32_t rx = (R * wide) >> 8, ry = (R * tall) >> 8;
    const int32_t tipY = (cy >> 8) + ((ry * 3) >> 10), topY = tipY - 48;
    for (int32_t y = topY < 0 ? 0 : topY; y <= tipY && y < CLIP; y++) {
      const int32_t x = (cx >> 8) + ((tipY - y) >> 3);
      const int32_t wdt = (tipY - y) > 20 ? 1 : 0;
      for (int32_t dx = 0; dx <= wdt; dx++) {
        const int32_t xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        plot(xx, y, 232, 226, 210);
      }
    }
    const int32_t lump = 700 - (((k3 < 0 ? k3 : 0) * 500) >> 8) - ((k4 * 300) >> 8);
    cloud(cx, cy, rx, ry, hist, nh < 1 ? 1 : nh, seedX, seedY, lump, 900 + k3 * 4, 0, k4 > 0 ? k4 : 0);
    // the cloud just made, held the right way up on its cone, or a bag
    if (pon) {
      const bool bagged = pgo == 1 || pbag;
      const int32_t prx = bagged ? (pR * 232) >> 8 : (pR * pwide) >> 8, pry = bagged ? (pR * 396) >> 8 : (pR * ptall) >> 8;
      const int32_t pxi = px >> 8, y0 = (py + ((pry * 3) >> 2)) >> 8;
      if (!bagged)
        for (int32_t y = y0; y < y0 + 14 && y < CLIP; y++)
          for (int32_t dx = 0; dx < 2; dx++) {
            const int32_t x = pxi + dx;
            if (x < 0 || x >= W || y < 0) continue;
            plot(x, y, 232, 226, 210);
          }
      cloud(px, py, prx, pry, phist, pnh, psx, psy, lump, 900 + k3 * 4, pspin, k4 > 0 ? k4 : 0);
    }
  }
  // flyaways
  for (int k = 0; k < NFW; k++)
    if (wl[k] > 0) {
      const int32_t x = wx[k] >> 8, y = wy[k] >> 8, c = wc[k];
      const int32_t a = wl[k] > 128 ? 160 : (wl[k] * 160) >> 7;
      for (int32_t dy = 0; dy < 3; dy++) {
        const int32_t yy = y + dy, xx = x + (dy == 1 ? 1 : 0);
        if (xx < 0 || xx >= W || yy < 0 || yy >= CLIP) continue;
        uint8_t* o = FB + (yy * W + xx) * 3;
        const int32_t aa = dy == 0 ? a : a >> 1;
        o[0] = (uint8_t)(o[0] + (((AR[c] - o[0]) * aa) >> 8));
        o[1] = (uint8_t)(o[1] + (((AG[c] - o[1]) * aa) >> 8));
        o[2] = (uint8_t)(o[2] + (((AB[c] - o[2]) * aa) >> 8));
      }
    }
  // the bowl's front over everything
  for (int y = FY0; y < FY1; y++)
    for (int x = 0; x < W; x++) {
      const int i = (y - FY0) * W + x;
      if (!FMA[i]) continue;
      plot(x, y, FMC[i * 3], FMC[i * 3 + 1], FMC[i * 3 + 2]);
    }
  // the people waiting, and the one walking off: dark backs against the cart, hair lit from the stall
  for (int i = 0; i <= NQ; i++) {
    if (i < NQ ? i >= qn : lv == 0) continue;
    person(qx[i] >> 8, qh[i], qr[i], qc[i], qk[i]);
  }
  for (int y = 0; y < H; y++) {
    const uint8_t* o = FB + y * W * 3;
    for (int x = 0; x < W; x++, o += 3) PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
  }
  PFCanvas::present();
}
}  // namespace CottonCandy
