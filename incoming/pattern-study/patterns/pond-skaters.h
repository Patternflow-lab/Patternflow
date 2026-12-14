// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pond Skaters
// Author:  patternflow-lab
// Lineage: the bright-rimmed shadows that water striders' leg dimples throw on the bottom of shallow water, each dimple bending the sunlight aside like a small diverging lens; the rowing stroke of the middle legs after Hu, Chan and Bush, The hydrodynamics of water strider locomotion (Nature, 2003); original code, pattern round 488.
// Twin:    incoming/pattern-study/patterns/pond-skaters.js (the JavaScript is the source of truth)
//
// The device's copy of Pond Skaters, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves at most 16 striders and 6 insects and ages
// 64 rings; a strider looks through the others and the insects only when it
// starts a stroke. A frame adds each live ring along the band of rows it
// crosses, six dimples of at most 17 by 17 LEDs, six leg lines and a body for
// each strider and five dimples for each insect into the curvature buffer. It
// sums five sines on a 33 by 65 grid, every other LED, and while it spreads
// them over each row it turns the curvature into light through one table. setup() builds
// the tables and allocates the curvature, the sand and the wave grid, 64 KB, once.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PondSkaters {
const char* NAME = "Pond Skaters";
const char* const KNOB_LABELS[4] = {"Skaters", "Dimple", "Chop", "Prey"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;     // microseconds a step, 60 a second
constexpr int32_t PRESTEPS = 900;   // steps run before the first frame
constexpr int32_t NS = 16;          // striders at most
constexpr int32_t NP = 6;           // fallen insects at most
constexpr int32_t NR = 64;          // rings at most
constexpr int32_t NW = 5;
constexpr int32_t RV = 45;          // a ring grows 45/8 sixteenths of an LED a step
constexpr int32_t RLIFE = 50;       // steps a ring lasts
constexpr int32_t RB = 40;          // a ring's packet reaches 40 sixteenths of an LED either side of its crest
constexpr int32_t DRAG = 236;       // speed kept a step, 256ths
constexpr int32_t LEGD = 170;       // a leg's shadow on the curvature, 256ths
constexpr int32_t NSQ = 2304;

float skatersK = 0.0f, dimpleK = 2.0f, chopK = 0.0f, preyK = 0.06f;  // where the Lab opens them

static const int32_t COUNTS[10] = {3, 4, 5, 7, 9, 11, 12, 14, 16, 16};
static const int32_t PRATE[10] = {0, 6, 14, 30, 60, 110, 190, 320, 520, 520};
static const int32_t WK[NW] = {2114, 2849, 3855, 5041, 1598};
static const int32_t WOM[NW] = {423, 475, 578, 672, 373};
static const int32_t WOFF[NW] = {-587, -228, 65, 358, 684};
static const int32_t WAMP[NW] = {62, 56, 50, 40, 46};
static const int32_t AMB[3] = {14, 24, 40};
static const int32_t SUN[3] = {256, 240, 200};
static const int32_t HOT[3] = {255, 236, 190};

static int16_t SIN[4096];
static int16_t EX[768];
static int16_t DSH[400];
static int16_t RP[2 * RB + 1];
static int16_t RA[RLIFE];
static int16_t SQ[NSQ + 1];
static int16_t RECIP[2048];
static int16_t LR[3][321];
static int16_t ADD[3][321];
static int16_t BODY[257];
static int16_t RT[512];   // one ring's push on the curvature, by squared distance in whole LEDs
constexpr int32_t GW = W / 2 + 1;  // the waves are summed at every second LED and filled in between
constexpr int32_t GH = H / 2 + 1;
static int32_t WT[GW];
static int32_t WROW[W];   // the waves' curvature along one row

static int32_t* LAP = nullptr;   // the surface's curvature this frame and the shade of bodies, 256ths
static int32_t* WG = nullptr;    // the waves' curvature at every second LED
static uint8_t* ALB = nullptr;   // the sand

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t t = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t cc = 0;
// striders
static int32_t son[NS], fade[NS], leave[NS], sx[NS], sy[NS], sa[NS], vx[NS], vy[NS], wdx[NS], wdy[NS];
static int32_t cool[NS], ph[NS], pw[NS], size_[NS], mx0[NS], my0[NS], mx1[NS], my1[NS], hold[NS], feed[NS];
// fallen insects
static int32_t ps[NP], px[NP], py[NP], life[NP], en[NP], rt[NP], who[NP];
static int32_t jx[NP * 4], jy[NP * 4];
// rings
static int32_t ra[NR], rx[NR], ry[NR], rh[NR];
// wind and waves
static int32_t wph[NW];
static int32_t gust = 0, gs = 0, gt = 0;

static bool ready() { return LAP && ALB && WG; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n;
  int32_t y = (x + 1) / 2;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2;
  }
  return x;
}

static uint32_t hash2(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

// value noise, 0..255, cells of s LEDs
static int32_t vnoise(int32_t x, int32_t y, int32_t s, int32_t salt) {
  const int32_t ix = x / s;
  const int32_t iy = y / s;
  int32_t fx = ((x - ix * s) * 256) / s;
  int32_t fy = ((y - iy * s) * 256) / s;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int32_t a = (int32_t)(hash2(ix + salt, iy) >> 24);
  const int32_t b = (int32_t)(hash2(ix + 1 + salt, iy) >> 24);
  const int32_t c = (int32_t)(hash2(ix + salt, iy + 1) >> 24);
  const int32_t d = (int32_t)(hash2(ix + 1 + salt, iy + 1) >> 24);
  const int32_t top = a + (((b - a) * fx) >> 8);
  const int32_t bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// the sand: mottled, faintly rippled, strewn with pebbles
static void makeFloor() {
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t m = (vnoise(x, y, 19, 11) * 5 + vnoise(x, y, 7, 57) * 3) >> 3;
      int32_t tt = 206 + ((m * 56) >> 8);
      const int32_t rip = SIN[(x * 90 + y * 300 + m * 6) & 4095];
      tt += rip >> 11;
      const int32_t cx = x / 10;
      const int32_t cy = y / 10;
      for (int32_t j = -1; j <= 1; j++)
        for (int32_t i = -1; i <= 1; i++) {
          const uint32_t h = hash2(cx + i + 301, cy + j + 77);
          if ((h & 255) > 56) continue;
          const int32_t qx = (cx + i) * 160 + (int32_t)((h >> 8) & 127) + 16;
          const int32_t qy = (cy + j) * 160 + (int32_t)((h >> 15) & 127) + 16;
          const int32_t pr = 26 + (int32_t)((h >> 22) & 31);
          const int32_t dx = x * 16 + 8 - qx;
          const int32_t dy = y * 16 + 8 - qy;
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 >= pr * pr) continue;
          const int32_t e = 256 - (d2 * 256) / (pr * pr);
          const int32_t tone = (h >> 27) & 1 ? 222 : 284;
          const int32_t k = e > 96 ? 256 : (e * 256) / 96;
          tt = (tt * (256 - ((k * (256 - tone)) >> 8))) >> 8;
        }
      const int32_t k = (y * W + x) * 3;
      ALB[k] = (uint8_t)imin(255, (170 * tt) >> 8);
      ALB[k + 1] = (uint8_t)imin(255, (146 * tt) >> 8);
      ALB[k + 2] = (uint8_t)imin(255, (108 * tt) >> 8);
    }
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(skatersK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(dimpleK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(chopK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(preyK * 4096.0f)));
}

static inline int32_t countOf() { return COUNTS[((k1V + 4096) * 9) >> 13]; }
static inline int32_t sigOf() { return 11 + ((k2V * 35) >> 13); }
static inline int32_t ampOf() { return 60 + ((k2V * 2300) >> 13); }
static inline int32_t chopOf() {
  const int32_t q = (k3V + 4096) >> 4;
  return 16 + ((q * q * 3) >> 11);
}
static int32_t preyRate() {
  const int32_t q = k4V + 4096;
  const int32_t i = q >> 10;
  return PRATE[i] + (((PRATE[i + 1] - PRATE[i]) * (q & 1023)) >> 10);
}
static inline int32_t windOf() {
  return (1024 + ((SIN[((t * 7) >> 4) & 4095] * 340) >> 14) + ((SIN[((t * 11) >> 5) & 4095] * 220) >> 14)) & 4095;
}

static void ring(int32_t x, int32_t y, int32_t h) {
  int32_t k = -1;
  for (int32_t i = 0; i < NR; i++)
    if (ra[i] < 0) {
      k = i;
      break;
    }
  if (k < 0) {
    k = 0;
    for (int32_t i = 1; i < NR; i++)
      if (ra[i] > ra[k]) k = i;
  }
  ra[k] = 0;
  rx[k] = x;
  ry[k] = y;
  rh[k] = h;
}

// a point on a strider's body, f forward and l to its left in 16ths of an LED at size 256
static int32_t FX = 0, FY = 0;
static void onBody(int32_t i, int32_t f, int32_t l) {
  const int32_t c = SIN[(sa[i] + 1024) & 4095];
  const int32_t s = SIN[sa[i]];
  const int32_t fs = (f * size_[i]) >> 8;
  const int32_t ls = (l * size_[i]) >> 8;
  FX = sx[i] + ((fs * c - ls * s) >> 10);
  FY = sy[i] + ((fs * s + ls * c) >> 10);
}

static void land(int32_t i) {
  son[i] = 1;
  fade[i] = 0;
  leave[i] = 0;
  sx[i] = 2048 + rndInt(12288);
  sy[i] = 2560 + rndInt(27648);
  sa[i] = rndInt(4096);
  vx[i] = 0;
  vy[i] = 0;
  wdx[i] = SIN[(sa[i] + 1024) & 4095] >> 6;
  wdy[i] = SIN[sa[i]] >> 6;
  cool[i] = 10 + rndInt(60);
  ph[i] = 0;
  pw[i] = 0;
  size_[i] = 216 + rndInt(64);
  hold[i] = -1;
  feed[i] = 0;
}

static void stroke(int32_t i) {
  const int32_t x = sx[i];
  const int32_t y = sy[i];
  const int32_t wa = (sa[i] + rndInt(1121) - 560) & 4095;
  int32_t dx = SIN[(wa + 1024) & 4095] >> 6;
  int32_t dy = SIN[wa] >> 6;
  int32_t cl = 40 + rndInt(50);
  int32_t pow_ = 150 + rndInt(60);
  if (x < 3584) dx += (3584 - x) >> 4;
  if (x > 12800) dx -= (x - 12800) >> 4;
  if (y < 4096) dy += (4096 - y) >> 4;
  if (y > 28672) dy -= (y - 28672) >> 4;
  // it rows away from the nearest strider within 20 LEDs
  int32_t nb = -1;
  int32_t nd = 26214400;
  for (int32_t j = 0; j < NS; j++) {
    if (j == i || !son[j] || leave[j]) continue;
    const int32_t ex = sx[j] - x;
    const int32_t ey = sy[j] - y;
    const int32_t d2 = ex * ex + ey * ey;
    if (d2 < nd) {
      nd = d2;
      nb = j;
    }
  }
  if (nb >= 0) {
    const int32_t len = imax(1, isqrt(nd));
    const int32_t ux = ((sx[nb] - x) * 256) / len;
    const int32_t uy = ((sy[nb] - y) * 256) / len;
    const int32_t w = (5120 - len) >> 3;
    dx -= (ux * w) >> 8;
    dy -= (uy * w) >> 8;
    cl = 14 + rndInt(12);
    pow_ += 40;
  }
  // toward the nearest struggling insect within 64 LEDs, all the way only for the strider nearest
  // it, the others keeping 14 LEDs off and circling; one another holds draws those within 30
  int32_t nk = -1;
  int32_t nh = -1;
  nd = 268435456;
  int32_t hd = 58982400;
  for (int32_t k = 0; k < NP; k++) {
    if (!ps[k] || who[k] == i) continue;
    const int32_t ex = px[k] - x;
    const int32_t ey = py[k] - y;
    const int32_t d2 = ex * ex + ey * ey;
    if (ps[k] == 1 && d2 < nd) {
      nd = d2;
      nk = k;
    } else if (ps[k] == 2 && d2 < hd) {
      hd = d2;
      nh = k;
    }
  }
  if (nk >= 0) {
    bool first = true;
    for (int32_t j = 0; j < NS && first; j++) {
      if (j == i || !son[j] || leave[j] || hold[j] >= 0) continue;
      const int32_t ex = px[nk] - sx[j];
      const int32_t ey = py[nk] - sy[j];
      if (ex * ex + ey * ey < nd) first = false;
    }
    const int32_t len = imax(1, isqrt(nd));
    const int32_t ux = ((px[nk] - x) * 256) / len;
    const int32_t uy = ((py[nk] - y) * 256) / len;
    if (first) {
      dx += ux * 3;
      dy += uy * 3;
    } else if (len < 3584) {
      dx += (uy - ux) >> 1;
      dy -= (ux + uy) >> 1;
    } else {
      dx += ux;
      dy += uy;
    }
    cl = 18 + rndInt(14);
  } else if (nh >= 0) {
    const int32_t len = imax(1, isqrt(hd));
    const int32_t ux = ((px[nh] - x) * 256) / len;
    const int32_t uy = ((py[nh] - y) * 256) / len;
    if (len < 3072) {
      dx += (uy - ux) >> 1;
      dy -= (ux + uy) >> 1;
    } else {
      dx += ux;
      dy += uy;
    }
  }
  const int32_t len = imax(1, isqrt(dx * dx + dy * dy));
  wdx[i] = (dx * 256) / len;
  wdy[i] = (dy * 256) / len;
  cool[i] = cl;
  ph[i] = 1;
  pw[i] = (((pow_ * size_[i]) >> 8) * 43) >> 8;
  onBody(i, 8, 152);
  mx0[i] = FX;
  my0[i] = FY;
  onBody(i, 8, -152);
  mx1[i] = FX;
  my1[i] = FY;
  const int32_t h = ((120 + (pow_ >> 1)) * (64 + ((k2V * 3) >> 6))) >> 8;  // a foot pressed deeper throws a bigger wave
  ring(mx0[i], my0[i], h);
  ring(mx1[i], my1[i], h);
}

static void stepStrider(int32_t i, int32_t drx, int32_t dry) {
  if (leave[i]) {
    fade[i] -= 6;
    if (fade[i] <= 0) {
      son[i] = 0;
      leave[i] = 0;
      fade[i] = 0;
      return;
    }
  } else if (fade[i] < 256)
    fade[i] = imin(256, fade[i] + 6);
  int32_t a = sa[i];
  const int32_t c = SIN[(a + 1024) & 4095];
  const int32_t s = SIN[a];
  if (hold[i] >= 0) {
    a += (hold[i] & 1) * 2 - 1;
    feed[i]--;
    if (feed[i] <= 0) {
      const int32_t k = hold[i];
      ring(px[k], py[k], 60);
      ps[k] = 0;
      hold[i] = -1;
      cool[i] = 20 + rndInt(30);
    }
  } else {
    const int32_t cr = (c * wdy[i] - s * wdx[i]) >> 14;
    const int32_t dt = (c * wdx[i] + s * wdy[i]) >> 14;
    const int32_t rate = ph[i] >= 1 && ph[i] <= 6 ? 48 : 10;
    if (dt < 0 || cr > 24 || cr < -24) a += cr >= 0 ? rate : -rate;
  }
  sa[i] = a & 4095;
  // speeds round toward zero both ways, or every strider would creep up and to the left
  if (ph[i] >= 1 && ph[i] <= 6) {
    vx[i] += (c * pw[i]) / 16384;
    vy[i] += (s * pw[i]) / 16384;
  }
  if (ph[i] > 0) {
    ph[i]++;
    if (ph[i] > 18) ph[i] = 0;
  }
  sx[i] += vx[i] + drx;
  sy[i] += vy[i] + dry;
  vx[i] = (vx[i] * DRAG) / 256;
  vy[i] = (vy[i] * DRAG) / 256;
  if (sx[i] < 768) {
    sx[i] = 768;
    vx[i] = 0;
  } else if (sx[i] > 15616) {
    sx[i] = 15616;
    vx[i] = 0;
  }
  if (sy[i] < 768) {
    sy[i] = 768;
    vy[i] = 0;
  } else if (sy[i] > 32000) {
    sy[i] = 32000;
    vy[i] = 0;
  }
  if (hold[i] >= 0) {
    onBody(i, 104, 0);
    px[hold[i]] = FX;
    py[hold[i]] = FY;
    return;
  }
  if (leave[i] || fade[i] < 256) return;
  onBody(i, 96, 0);
  for (int32_t k = 0; k < NP; k++) {
    if (ps[k] != 1) continue;
    const int32_t ex = px[k] - FX;
    const int32_t ey = py[k] - FY;
    if (ex * ex + ey * ey < 1638400) {
      ps[k] = 2;
      who[k] = i;
      hold[i] = k;
      feed[i] = 360 + rndInt(360);
      vx[i] /= 2;
      vy[i] /= 2;
      return;
    }
  }
  if (ph[i] == 0) {
    cool[i]--;
    // one that glides within 10 LEDs of another darts off in a step or three
    if (cool[i] > 3)
      for (int32_t j = 0; j < NS; j++) {
        if (j == i || !son[j] || leave[j]) continue;
        const int32_t ex = sx[j] - sx[i];
        const int32_t ey = sy[j] - sy[i];
        if (ex * ex + ey * ey < 6553600) {
          cool[i] = 1 + rndInt(3);
          break;
        }
      }
    if (cool[i] <= 0) stroke(i);
  }
}

static void step() {
  t = (t + 1) & 16777215;
  if (gs == 0) {
    gt--;
    if (gt <= 0) gs = 1;
  } else if (gs == 1) {
    gust += 5;
    if (gust >= 256) {
      gust = 256;
      gs = 2;
      gt = 180 + rndInt(240);
    }
  } else if (gs == 2) {
    gt--;
    if (gt <= 0) gs = 3;
  } else {
    gust -= 2;
    if (gust <= 0) {
      gust = 0;
      gs = 0;
      gt = 2400 + rndInt(3600);
    }
  }
  const int32_t wa = windOf();
  const int32_t drx = (SIN[(wa + 1024) & 4095] * (gust >> 4)) / 16384;
  const int32_t dry = (SIN[wa] * (gust >> 4)) / 16384;
  const int32_t sp = 256 + (gust >> 1);
  for (int32_t w = 0; w < NW; w++) wph[w] = (wph[w] + ((WOM[w] * sp) >> 8)) & 65535;
  if (cc > 0)
    cc--;
  else {
    int32_t present = 0;
    for (int32_t i = 0; i < NS; i++)
      if (son[i] && !leave[i]) present++;
    const int32_t want = countOf();
    if (present < want) {
      for (int32_t i = 0; i < NS; i++)
        if (!son[i]) {
          land(i);
          ring(sx[i], sy[i], 120);
          break;
        }
      cc = 8;
    } else if (present > want) {
      for (int32_t i = NS - 1; i >= 0; i--)
        if (son[i] && !leave[i]) {
          leave[i] = 1;
          if (hold[i] >= 0) {
            ps[hold[i]] = 1;
            who[hold[i]] = -1;
            hold[i] = -1;
          }
          ring(sx[i], sy[i], 100);
          break;
        }
      cc = 8;
    }
  }
  for (int32_t i = 0; i < NS; i++)
    if (son[i]) stepStrider(i, drx, dry);
  if ((int32_t)(nextR() >> 16) < preyRate())
    for (int32_t k = 0; k < NP; k++)
      if (!ps[k]) {
        ps[k] = 1;
        px[k] = 2560 + rndInt(11264);
        py[k] = 3072 + rndInt(26624);
        life[k] = 900 + rndInt(600);
        en[k] = 256;
        rt[k] = 4;
        who[k] = -1;
        ring(px[k], py[k], 320);
        break;
      }
  for (int32_t k = 0; k < NP; k++) {
    if (!ps[k]) continue;
    if ((t & 3) == 0) {
      for (int32_t j = 0; j < 4; j++) {
        jx[k * 4 + j] = rndInt(97) - 48;
        jy[k * 4 + j] = rndInt(97) - 48;
      }
      if (en[k] > 30) en[k]--;
    }
    if (ps[k] == 1) {
      life[k]--;
      if (life[k] <= 0) {
        ps[k] = 0;
        ring(px[k], py[k], 40);
        continue;
      }
    }
    rt[k]--;
    if (rt[k] <= 0) {
      ring(px[k] + jx[k * 4], py[k] + jy[k * 4], 80 + ((en[k] * 220) >> 8));
      rt[k] = 4 + rndInt(6) + ((256 - en[k]) >> 5);
    }
  }
  for (int32_t r = 0; r < NR; r++)
    if (ra[r] >= 0) {
      ra[r]++;
      if (ra[r] >= RLIFE) ra[r] = -1;
    }
}

static void begin() {
  seed = rnd32() | 1u;
  for (int32_t r = 0; r < NR; r++) ra[r] = -1;
  for (int32_t k = 0; k < NP; k++) {
    ps[k] = 0;
    who[k] = -1;
  }
  for (int32_t i = 0; i < NS; i++) {
    son[i] = 0;
    hold[i] = -1;
  }
  for (int32_t w = 0; w < NW; w++) wph[w] = rndInt(65536);
  gt = 600 + rndInt(1800);
  const int32_t n = countOf();
  for (int32_t i = 0; i < n; i++) {
    land(i);
    fade[i] = 256;
  }
  for (int32_t s = 0; s < PRESTEPS; s++) step();
}

// -------- drawing --------

static int32_t KX[NW], KY[NW], AM[NW], PH[NW];

// a dimple's hollow: the Laplacian of a Gaussian, sig in 16ths of an LED
static void dimple(int32_t fx, int32_t fy, int32_t sig, int32_t amp) {
  if (amp <= 0) return;
  const int32_t inv = 4194304 / (sig * sig);
  const int32_t r = ((sig * 5) >> 5) + 1;  // 2.5 sigma, where the rim has faded out
  const int32_t cx = fx >> 8;
  const int32_t cy = fy >> 8;
  const int32_t x0 = imax(0, cx - r);
  const int32_t x1 = imin(W - 1, cx + r);
  const int32_t y0 = imax(0, cy - r);
  const int32_t y1 = imin(H - 1, cy + r);
  const int32_t f4x = fx >> 4;
  const int32_t f4y = fy >> 4;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 16 + 8 - f4y;
    const int32_t dy2 = dy * dy;
    if ((dy2 * inv) >> 16 >= 400) continue;
    int32_t* row = LAP + y * W;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x * 16 + 8 - f4x;
      const int32_t u = ((dx * dx + dy2) * inv) >> 16;
      if (u >= 400) continue;
      row[x] += (amp * DSH[u]) >> 12;
    }
  }
}

// a sharper shade over a round spot, r in 16ths of an LED, depth added to the curvature
static void spot(int32_t fx, int32_t fy, int32_t r, int32_t depth) {
  const int32_t rr = (r >> 4) + 1;
  const int32_t cx = fx >> 8;
  const int32_t cy = fy >> 8;
  const int32_t f4x = fx >> 4;
  const int32_t f4y = fy >> 4;
  const int32_t r2 = r * r;
  for (int32_t y = imax(0, cy - rr); y <= imin(H - 1, cy + rr); y++) {
    const int32_t dy = y * 16 + 8 - f4y;
    for (int32_t x = imax(0, cx - rr); x <= imin(W - 1, cx + rr); x++) {
      const int32_t dx = x * 16 + 8 - f4x;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const int32_t e = (d2 * 256) / r2;
      LAP[y * W + x] += ((256 - e) * depth) >> 8;
    }
  }
}

// a ring about the LED nearest where it started: its push on the curvature by squared distance into
// a table, then the rows it crosses, each from its inner edge to its outer on both sides
static void drawRing(int32_t r) {
  const int32_t age = ra[r];
  const int32_t h = (rh[r] * RA[age]) >> 12;
  if (h < 10) return;
  const int32_t r4 = 24 + ((age * RV) >> 3);
  const int32_t cx = rx[r] >> 8;
  const int32_t cy = ry[r] >> 8;
  const int32_t lo = r4 - RB;
  const int32_t hi = r4 + RB;
  const int32_t s0 = lo > 0 ? (lo * lo) >> 8 : 0;
  const int32_t s1 = imin(NSQ - 1, (hi * hi) >> 8);
  for (int32_t q = s0; q <= s1; q++) {
    const int32_t d = SQ[q] - r4;
    RT[q - s0] = (int16_t)(d <= -RB || d >= RB ? 0 : (h * RP[d + RB]) >> 11);
  }
  const int32_t R = (hi >> 4) + 1;
  const int32_t y1 = imin(H - 1, cy + R);
  for (int32_t y = imax(0, cy - R); y <= y1; y++) {
    const int32_t dy2 = (y - cy) * (y - cy);
    if (dy2 > s1) continue;
    const int32_t xo = SQ[s1 - dy2] >> 4;
    int32_t xi = 0;
    if (s0 > dy2) {
      const int32_t m = s0 - dy2;
      xi = SQ[m] >> 4;
      if (xi * xi < m) xi++;
    }
    int32_t* row = LAP + y * W;
    const int16_t* rt = RT + (dy2 - s0);
    int32_t xa = imax(0, cx + xi);
    int32_t xb = imin(W - 1, cx + xo);
    for (int32_t x = xa; x <= xb; x++) row[x] += rt[(x - cx) * (x - cx)];
    xa = imax(0, cx - xo);
    xb = imin(W - 1, cx - (xi > 0 ? xi : 1));
    for (int32_t x = xa; x <= xb; x++) row[x] += rt[(x - cx) * (x - cx)];
  }
}

// a leg's faint shadow from (x0, y0) to (x1, y1) in 256ths of an LED, one LED a step along its
// longer side, shared between the two LEDs it passes across the other
static void leg(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t depth) {
  x0 -= 128;
  y0 -= 128;
  x1 -= 128;
  y1 -= 128;
  const int32_t dx = x1 - x0;
  const int32_t dy = y1 - y0;
  if ((dx < 0 ? -dx : dx) >= (dy < 0 ? -dy : dy)) {
    if (dx == 0) return;
    if (dx < 0) {
      leg(x1 + 128, y1 + 128, x0 + 128, y0 + 128, depth);
      return;
    }
    const int32_t xa = imax(0, (x0 + 255) >> 8);
    const int32_t xb = imin(W - 1, x1 >> 8);
    const int32_t sl = (dy * 256) / dx;
    int32_t y = y0 + (((xa << 8) - x0) * dy) / dx;
    for (int32_t x = xa; x <= xb; x++, y += sl) {
      const int32_t iy = y >> 8;
      const int32_t fy = y & 255;
      if (iy >= 0 && iy < H) LAP[iy * W + x] += (depth * (256 - fy)) >> 8;
      if (iy + 1 >= 0 && iy + 1 < H) LAP[(iy + 1) * W + x] += (depth * fy) >> 8;
    }
  } else {
    if (dy < 0) {
      leg(x1 + 128, y1 + 128, x0 + 128, y0 + 128, depth);
      return;
    }
    const int32_t ya = imax(0, (y0 + 255) >> 8);
    const int32_t yb = imin(H - 1, y1 >> 8);
    const int32_t sl = (dx * 256) / dy;
    int32_t x = x0 + (((ya << 8) - y0) * dx) / dy;
    for (int32_t y = ya; y <= yb; y++, x += sl) {
      const int32_t ix = x >> 8;
      const int32_t fx = x & 255;
      if (ix >= 0 && ix < W) LAP[y * W + ix] += (depth * (256 - fx)) >> 8;
      if (ix + 1 >= 0 && ix + 1 < W) LAP[y * W + ix + 1] += (depth * fx) >> 8;
    }
  }
}

static void drawStrider(int32_t i, int32_t sig, int32_t amp) {
  const int32_t f = fade[i];
  const int32_t sz = size_[i];
  const int32_t p = ph[i];
  const int32_t big = (sig * sz) >> 8;
  const int32_t small = (big * 180) >> 8;
  const int32_t a0 = (((amp * sz) >> 8) * f) >> 8;
  const int32_t ld = (LEGD * f) >> 8;
  for (int32_t side = 0; side < 2; side++) {
    const int32_t l = side ? -1 : 1;
    onBody(i, 80, 42 * l);
    const int32_t fx = FX;
    const int32_t fy = FY;
    dimple(fx, fy, small, a0 >> 1);
    onBody(i, 56, 10 * l);
    leg(FX, FY, fx, fy, ld);
  }
  int32_t am = a0;
  if (p >= 1 && p <= 6)
    am = (a0 * 384) >> 8;
  else if (p >= 7)
    am = (a0 * 160) >> 8;
  for (int32_t side = 0; side < 2; side++) {
    onBody(i, 8, side ? -152 : 152);
    int32_t mx = FX;
    int32_t my = FY;
    if (p >= 1) {
      const int32_t hx = side ? mx1[i] : mx0[i];
      const int32_t hy = side ? my1[i] : my0[i];
      if (p <= 6) {
        mx = hx;
        my = hy;
      } else {
        const int32_t u = ((p - 6) * 256) / 12;
        mx = hx + (((mx - hx) * u) >> 8);
        my = hy + (((my - hy) * u) >> 8);
      }
    }
    dimple(mx, my, big, am);
    onBody(i, 8, side ? -10 : 10);
    leg(FX, FY, mx, my, ld);
  }
  for (int32_t side = 0; side < 2; side++) {
    const int32_t l = side ? -1 : 1;
    onBody(i, -136, 96 * l);
    const int32_t fx = FX;
    const int32_t fy = FY;
    dimple(fx, fy, (big * 230) >> 8, (a0 * 230) >> 8);
    onBody(i, -8, 8 * l);
    leg(FX, FY, fx, fy, ld);
  }
  onBody(i, -24, 0);
  const int32_t c = SIN[(sa[i] + 1024) & 4095];
  const int32_t s = SIN[sa[i]];
  const int32_t hl = (112 * sz) >> 8;
  const int32_t invl = 16777216 / (hl * hl);
  const int32_t cx = FX >> 8;
  const int32_t cy = FY >> 8;
  const int32_t f4x = FX >> 4;
  const int32_t f4y = FY >> 4;
  const int32_t bx = ((((hl * (c < 0 ? -c : c)) >> 14) + 18) >> 4) + 1;  // the tilted spindle's box
  const int32_t by = ((((hl * (s < 0 ? -s : s)) >> 14) + 18) >> 4) + 1;
  for (int32_t y = imax(0, cy - by); y <= imin(H - 1, cy + by); y++) {
    const int32_t dy = y * 16 + 8 - f4y;
    for (int32_t x = imax(0, cx - bx); x <= imin(W - 1, cx + bx); x++) {
      const int32_t dx = x * 16 + 8 - f4x;
      const int32_t al = (dx * c + dy * s) >> 14;
      const int32_t ac = (dy * c - dx * s) >> 14;
      if (al >= hl || al <= -hl || ac >= 18 || ac <= -18) continue;
      const int32_t e = ((al * al * invl) >> 16) + ((ac * ac * 51781) >> 16);
      if (e >= 256) continue;
      LAP[y * W + x] += (BODY[e] * f) >> 8;
    }
  }
}

static void drawInsect(int32_t k) {
  const int32_t x = px[k];
  const int32_t y = py[k];
  dimple(x, y, 56, 1300);
  for (int32_t j = 0; j < 4; j++) {
    const int32_t ox = (j & 1 ? 640 : -640) + jx[k * 4 + j] * 4;
    const int32_t oy = (j & 2 ? 448 : -448) + jy[k * 4 + j] * 4;
    dimple(x + ox, y + oy, 14, 260 + (en[k] >> 1));
  }
  spot(x, y, 34, 420);
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  {
    int64_t e = 16777216;
    for (int i = 0; i < 768; i++) {
      EX[i] = (int16_t)(e >> 12);
      e = (e * 16517109) / 16777216;
    }
  }
  for (int u = 0; u < 400; u++) {
    int32_t v = ((64 - u) * (int32_t)EX[u]) >> 6;
    if (u > 324) v = (v * (400 - u)) / 76;
    DSH[u] = (int16_t)v;
  }
  for (int i = 0; i <= RB; i++) {
    const int32_t s = SIN[((i * 4096) / 72) & 4095];
    const int32_t g = EX[(i * i) >> 3];
    RP[RB + i] = (int16_t)((s * g) >> 14);
    RP[RB - i] = (int16_t)(-RP[RB + i]);
  }
  for (int a = 0; a < RLIFE; a++) {
    const int32_t r4 = 24 + ((a * RV) >> 3);
    const int32_t sp = isqrt(1610612736 / (96 + r4));
    int32_t v = (EX[(a * 8) / 5] * sp) >> 12;
    if (a > RLIFE - 16) v = (v * ((RLIFE - a) << 4)) >> 8;
    RA[a] = (int16_t)v;
  }
  for (int i = 0; i <= NSQ; i++) SQ[i] = (int16_t)isqrt(i * 256);
  for (int q = 0; q < 2048; q++) {
    const int32_t c = q - 512;
    int32_t b = c >= 46 ? 65536 / c : 65536 / (92 - c);
    if (b > 1280) b = 1280;
    RECIP[q] = (int16_t)b;
  }
  for (int b = 0; b <= 320; b++)
    for (int c = 0; c < 3; c++) {
      LR[c][b] = (int16_t)(AMB[c] + ((SUN[c] * b) >> 6));
      ADD[c][b] = (int16_t)(b > 96 ? ((b - 96) * HOT[c] * 140) >> 16 : 0);
    }
  for (int e = 0; e <= 256; e++) BODY[e] = (int16_t)(((256 - e) * 218) >> 8);
  if (!LAP) LAP = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
  if (!ALB) ALB = (uint8_t*)PFMem::alloc(N * 3);
  if (!WG) WG = (int32_t*)PFMem::alloc(GW * GH * sizeof(int32_t));
  if (!ready()) return;
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &skatersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dimpleK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &chopK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &preyK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    makeFloor();
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  memset(LAP, 0, N * sizeof(int32_t));
  for (int32_t r = 0; r < NR; r++)
    if (ra[r] >= 0) drawRing(r);
  for (int32_t k = 0; k < NP; k++)
    if (ps[k]) drawInsect(k);
  const int32_t sig = sigOf();
  const int32_t amp = ampOf();
  for (int32_t i = 0; i < NS; i++)
    if (son[i]) drawStrider(i, sig, amp);
  const int32_t wa = windOf();
  const int32_t chop = (chopOf() * (256 + ((gust * 230) >> 8))) >> 8;
  for (int32_t w = 0; w < NW; w++) {
    const int32_t ang = (wa + WOFF[w]) & 4095;
    KX[w] = (WK[w] * SIN[(ang + 1024) & 4095]) >> 13;  // a step of two LEDs
    KY[w] = (WK[w] * SIN[ang]) >> 13;
    AM[w] = (WAMP[w] * chop) >> 8;
  }
  for (int32_t gy = 0; gy < GH; gy++) {
    for (int32_t w = 0; w < NW; w++) PH[w] = wph[w] + KY[w] * gy;
    int32_t* g = WG + gy * GW;
    for (int32_t gx = 0; gx < GW; gx++) {
      int32_t acc = 0;
      for (int32_t w = 0; w < NW; w++) {
        acc += (AM[w] * SIN[(PH[w] >> 4) & 4095]) >> 14;
        PH[w] += KX[w];
      }
      g[gx] = acc;
    }
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t* g = WG + (y >> 1) * GW;
    if (y & 1)
      for (int32_t j = 0; j < GW; j++) WT[j] = (g[j] + g[j + GW]) >> 1;
    else
      for (int32_t j = 0; j < GW; j++) WT[j] = g[j];
    for (int32_t j = 0; j < GW - 1; j++) {
      WROW[2 * j] = WT[j];
      WROW[2 * j + 1] = (WT[j] + WT[j + 1]) >> 1;
    }
    const int32_t* row = LAP + y * W;
    const uint8_t* al = ALB + y * W * 3;
    for (int32_t x = 0; x < W; x++, al += 3) {
      int32_t q = 768 + row[x] - WROW[x];
      if (q < 0)
        q = 0;
      else if (q > 2047)
        q = 2047;
      const int32_t b = RECIP[q] >> 2;
      int32_t r = ((al[0] * LR[0][b]) >> 8) + ADD[0][b];
      int32_t g = ((al[1] * LR[1][b]) >> 8) + ADD[1][b];
      int32_t bl = ((al[2] * LR[2][b]) >> 8) + ADD[2][b];
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)bl);
    }
  }
  PFCanvas::present();
}

}  // namespace PondSkaters
