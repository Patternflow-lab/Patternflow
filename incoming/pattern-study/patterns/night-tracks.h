// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Night Tracks
// Author:  patternflow-lab
// Lineage: original, pattern round 568; animal tracking, reading the gait of an animal from the grouping and spacing of its prints in snow
// Twin:    incoming/pattern-study/patterns/night-tracks.js (the JavaScript is the source of truth)
//
// The device's copy of Night Tracks, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The field runs 30 ticks a second. A print
// is pressed into a per-LED depth field once, when it lands, so a frame never
// walks the prints. The snow fills every print seven or eight times a second
// in one pass over the field and rounds them off twice a second. Lighting an
// LED takes its slope and a march of up to twelve steps toward the moon for
// the cast shadow, too much for 8192 LEDs every frame, so the lit colours are
// kept by 8 by 8 tile and a frame lights again only the tiles a print or the
// snow touched since the last one, with their neighbours as far as a shadow
// reaches. The whole field is lit again when the moon steps across the sky,
// about every two seconds, when Flurry or Moon turns, and when a new set of
// crystals comes in. The haze and up to 160 flakes go on as each LED goes
// out. On the board estimate a frame costs 3.4 ms at the opening and 4.5 ms
// with every knob at the top, as the median of a run; a frame that lights the
// whole field again costs about 9 ms, what every frame cost before the cache.
// No libm call runs after setup(), nothing is allocated after it, and the
// field-sized arrays come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace NightTracks {
const char* NAME = "Night Tracks";
const char* const KNOB_LABELS[4] = {"Hunt", "Animals", "Flurry", "Moon"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 5400;
constexpr int NA = 32;
constexpr int NWP = 16;
constexpr int NF = 160;
constexpr int PAD = 14;
constexpr int PW = W + 2 * PAD;
constexpr int PH = H + 2 * PAD;
constexpr int FOX = 0, HARE = 1, MOUSE = 2, DEER = 3, CROW = 4;

static const int32_t P2[33] = {64, 70, 76, 83, 91, 99, 108, 117, 128, 140, 152, 166, 181, 197, 215, 235, 256, 279, 304, 332, 362, 395, 431, 470, 512, 558, 609, 664, 724, 790, 861, 939, 1024};
static const int32_t SPD[5] = {84, 144, 44, 58, 0};
static const int32_t WAND[5] = {6, 4, 16, 3, 0};

float huntK = 0.0f;
float animalsK = 2.0f;
float flurryK = 0.0f;
float moonK = 0.06f;

static int32_t SIN[1024];
static int16_t ATN[257];
static int16_t PROF[256];
static uint16_t INVN[4096];
static bool tabled = false;

// the field: relief with a border, the relief with the prints in it, the depth pressed at each
// LED, and the light the flakes add this frame with the LEDs they touched
static int16_t* B = nullptr;
static int16_t* HB = nullptr;
static int16_t* D = nullptr;
static uint8_t* FL = nullptr;
static int16_t FLI[NF * 4];
// the lit frame kept between frames, and which 8 by 8 tiles of it the snow has moved in since
constexpr int TW = W / 8, TH = H / 8;
static uint8_t* LIT = nullptr;
static uint8_t TC[TW * TH];
static bool lit = false;
static int32_t litAz = 0, litEl = 0, litDf = 0;
static int nfl = 0;
// the crystals that catch the moon, one in about 170 LEDs, each facing its own way; they move
// whenever a good fall of new snow has covered the last ones
static uint16_t* SPK = nullptr;
static int32_t sgen = -1;

static int32_t UP[W], CU[W];
static uint8_t al[NA];
static int32_t spc[NA], ax[NA], ay[NA], hd[NA], tv[NA], vv[NA], ds[NA], sd[NA], st[NA], tm[NA], prey[NA];
static int32_t wi[NA], wn[NA], wd[NA], fw[NA], age[NA];
static int32_t wx[NA * NWP], wy[NA * NWP];
static int32_t fx[NF], fy[NF], fz[NF], fl[NF];
static int32_t init = 0, acc = 0, now = 0, spawnT = 0;
static uint32_t S = 0;
static int32_t fa = 0, rate = 64, squal = 256, sqT = 0, sqOn = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
// the same digits as the JavaScript's isqrt, taken without a branch on each
static inline int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    const int32_t t = r + b;
    const int32_t ge = -(int32_t)(n >= t);
    n -= t & ge;
    r = (r >> 1) + (b & ge);
    b >>= 2;
  }
  return r;
}
// 256 times two to the power x / 256, for x from -512 to 512
static inline int32_t pow2(int32_t x) {
  int32_t e = x + 512;
  e = e < 0 ? 0 : e > 1024 ? 1024 : e;
  const int32_t i = e >> 5, f = e & 31;
  return i >= 32 ? P2[32] : P2[i] + (((P2[i + 1] - P2[i]) * f) >> 5);
}
// angle of (x, y) in 1024ths of a turn
static int32_t atan2i(int32_t y, int32_t x) {
  const int32_t axx = x < 0 ? -x : x, ayy = y < 0 ? -y : y;
  if (axx == 0 && ayy == 0) return 0;
  int32_t a;
  if (axx >= ayy) a = ATN[(ayy * 256) / axx];
  else a = 256 - ATN[(axx * 256) / ayy];
  if (x < 0) a = 512 - a;
  if (y < 0) a = -a;
  return a & 1023;
}
static inline uint32_t hash32(uint32_t x) {
  uint32_t h = (x ^ 0x9e3779b9u) * 0x85ebca6bu;
  h ^= h >> 13;
  h *= 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int t = 0; t <= 256; t++) ATN[t] = (int16_t)((t * (32768 + ((11122 * (256 - t)) >> 8))) >> 16);
  for (int q = 0; q < 256; q++) {
    int32_t v = 0;
    if (q <= 35) v = 256;
    else if (q < 64) {
      const int32_t t = ((64 - q) * 256) / 29;
      v = (t * t * (768 - 2 * t)) >> 16;
    } else if (q < 108) {
      const int32_t t = ((q - 64) * 512) / 44, tri = t <= 256 ? t : 512 - t;
      v = -((56 * ((tri * tri * (768 - 2 * tri)) >> 16)) >> 8);
    }
    PROF[q] = (int16_t)v;
  }
  for (int m = 0; m < 4096; m++) INVN[m] = (uint16_t)(65536 / isqrt(65536 + m * 256));
  tabled = true;
}

// The snowfield's own relief: wind-laid swells and a fine ripple, in 256ths of an LED
static void terrain() {
  for (int py = 0; py < PH; py++)
    for (int px = 0; px < PW; px++) {
      const int32_t x = px - PAD, y = py - PAD;
      int32_t h = (sinq(x * 27 + y * 14) * 80) >> 14;
      h += (sinq(y * 20 - x * 12 + 300) * 52) >> 14;
      h += (sinq(x * 55 + y * 30 + 700) * 16) >> 14;
      h += (sinq(y * 90 - x * 40) * 8) >> 14;
      h += (int32_t)(hash32((uint32_t)(x * 7919 + y * 104729)) & 7) - 4;
      B[py * PW + px] = (int16_t)h;
      HB[py * PW + px] = (int16_t)h;
    }
}

// One lobe of a print, pressed into the snow where it lands. A deeper press wins over a shallower
// one, and a rim only rises where nothing is pressed.
static void lobe(int32_t cx, int32_t cy, int32_t a, int32_t b, int32_t ang, int32_t depth) {
  const int32_t ia = (64 << 16) / (a * a), ib = (64 << 16) / (b * b);
  const int32_t vm = (a * 13) >> 3, um = (b * 13) >> 3;
  const int32_t c = cosq(ang), n = sinq(ang);
  const int32_t ac = c < 0 ? -c : c, an = n < 0 ? -n : n;
  const int32_t hx = ((um * ac + vm * an) >> 14) + 1, hy = ((um * an + vm * ac) >> 14) + 1;
  int32_t x0 = (cx - hx) >> 4, x1 = (cx + hx) >> 4, y0 = (cy - hy) >> 4, y1 = (cy + hy) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (int32_t v = y0 >> 3; v <= (y1 >> 3); v++)
    for (int32_t u = x0 >> 3; u <= (x1 >> 3); u++) TC[v * TW + u] = 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 16 + 8 - cy;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x * 16 + 8 - cx;
      const int32_t du = (dx * c + dy * n) >> 14, dv = (dy * c - dx * n) >> 14;
      if (du > um || du < -um || dv > vm || dv < -vm) continue;
      const int32_t q = (du * du * ib + dv * dv * ia) >> 16;
      if (q >= 256) continue;
      const int32_t val = (PROF[q] * depth * 3) >> 9;
      const int32_t p = y * W + x, o = D[p];
      if (val > 0) {
        if (val > o) D[p] = (int16_t)val;
      } else if (o <= 0 && val < o) D[p] = (int16_t)val;
    }
  }
}

// New snow settles into every print: it fills each one by the same amount from below, lowers the
// rims by as much, and rounds the walls off as it slides in.
static void settle(int32_t kd) {
  const int32_t f = fa >> 8;
  fa &= 255;
  if (kd == 0) {
    if (f == 0) return;
    for (int p = 0; p < NPX; p++) {
      const int32_t d = D[p];
      if (d == 0) continue;
      D[p] = (int16_t)(d > 0 ? (d > f ? d - f : 0) : (d < -f ? d + f : 0));
      TC[((p >> 9) << 3) + ((p & 63) >> 3)] = 1;
    }
    return;
  }
  for (int x = 0; x < W; x++) UP[x] = D[x];
  for (int y = 0; y < H; y++) {
    const int r = y * W;
    for (int x = 0; x < W; x++) CU[x] = D[r + x];
    const int dn = y < H - 1 ? r + W : r;
    for (int x = 0; x < W; x++) {
      const int32_t c = CU[x];
      const int32_t l = x > 0 ? CU[x - 1] : c, rr = x < W - 1 ? CU[x + 1] : c;
      int32_t d = c + (((UP[x] + D[dn + x] + l + rr - 4 * c) * kd) >> 8);
      if (d > 0) d = d > f ? d - f : 0;
      else if (d < 0) d = d < -f ? d + f : 0;
      if (d != c) {
        D[r + x] = (int16_t)d;
        TC[((y >> 3) << 3) + (x >> 3)] = 1;
      }
    }
    for (int x = 0; x < W; x++) UP[x] = CU[x];
  }
}

// a lobe placed u along and v across a heading from a point in 256ths of an LED
static void lobeAt(int32_t x, int32_t y, int32_t h, int32_t u, int32_t v, int32_t a16, int32_t b16, int32_t ang, int32_t depth) {
  const int32_t c = cosq(h), n = sinq(h);
  const int32_t px = x + ((u * c - v * n) >> 14), py = y + ((u * n + v * c) >> 14);
  lobe(px >> 4, py >> 4, a16, b16, ang, depth);
}

static void wingFan(int32_t x, int32_t y, int32_t h, int32_t span, int32_t depth) {
  // two wings of primaries swept back and out, and a short tail
  for (int side = -1; side <= 1; side += 2) {
    for (int f = 0; f < 6; f++) {
      const int32_t ang = (h + side * (150 + f * 26)) & 1023;
      const int32_t len = ((span * (196 + f * 12)) >> 8) + rndi(64);
      const int32_t c = cosq(ang), n = sinq(ang);
      const int32_t mx = x + ((((len >> 1) + 130) * c) >> 14) + ((side * 165 * cosq(h + 256)) >> 14);
      const int32_t my = y + ((((len >> 1) + 130) * n) >> 14) + ((side * 165 * sinq(h + 256)) >> 14);
      lobe(mx >> 4, my >> 4, 7, (len >> 5) + 2, ang, depth - f * 6);
    }
  }
  for (int f = -2; f <= 2; f++) lobeAt(x, y, h, -360, f * 80, 8, 30, h + 512 + f * 22, depth - 20);
}

static void birdPair(int32_t x, int32_t y, int32_t h, int32_t depth) {
  for (int side = -1; side <= 1; side += 2) {
    const int32_t c = cosq(h + 256), n = sinq(h + 256);
    const int32_t bx = x + ((side * 165 * c) >> 14), by = y + ((side * 165 * n) >> 14);
    for (int t = -1; t <= 1; t++) lobeAt(bx, by, h + t * 70, 205, 0, 4, 15, h + t * 70, depth);
    lobeAt(bx, by, h + 512, 150, 0, 4, 11, h + 512, depth - 10);
  }
}

static void spawn(int k, int32_t sp, bool edge) {
  al[k] = 1; spc[k] = sp; tv[k] = 0; ds[k] = 0; sd[k] = 1; st[k] = 0;
  prey[k] = -1; wi[k] = 0; wn[k] = 0; wd[k] = 0; fw[k] = 0; age[k] = 0;
  if (edge) {
    const int32_t p = rndi(384);
    int32_t x, y, h;
    if (p < 64) { x = p; y = -4; h = 256; }
    else if (p < 128) { x = p - 64; y = H + 4; h = 768; }
    else if (p < 256) { x = -4; y = p - 128; h = 0; }
    else { x = W + 4; y = p - 256; h = 512; }
    ax[k] = x * 256; ay[k] = y * 256;
    hd[k] = (h + rndi(320) - 160) & 1023;
  } else {
    ax[k] = (6 + rndi(W - 12)) << 8; ay[k] = (10 + rndi(H - 20)) << 8;
    hd[k] = rndi(1024);
  }
  vv[k] = SPD[sp] + rndi(16);
  tm[k] = 0;
  if (sp == CROW) {
    tm[k] = 14 + rndi(20);  // hops before it leaves
    wingFan(ax[k], ay[k], hd[k] + 512, 1900 + rndi(550), 90);
  }
  if (sp == MOUSE && !edge) lobe(ax[k] >> 4, ay[k] >> 4, 18, 19, 0, 520);
  if (sp == MOUSE) tm[k] = 450 + rndi(900);  // ticks before it dives
}

static int nearest(int k, int32_t want, int32_t range) {
  int best = -1;
  int32_t bd = range * range;
  for (int j = 0; j < NA; j++) {
    if (!al[j] || j == k || (want >= 0 && spc[j] != want)) continue;
    const int32_t dx = (ax[j] - ax[k]) >> 8, dy = (ay[j] - ay[k]) >> 8;
    const int32_t d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = j; }
  }
  return best;
}

static void kill(int k) {
  al[k] = 0;
  for (int j = 0; j < NA; j++)
    if (prey[j] == k) prey[j] = -1;
}

static void step(int k) {
  const int32_t sp = spc[k];
  const int32_t hunt = k1 + 256;  // 0 to 512
  age[k]++;
  // wander: a turn that drifts and relaxes
  const int32_t w = WAND[sp];
  tv[k] += rndi(2 * w + 1) - w;
  tv[k] -= tv[k] >> 3;
  int32_t turn = tv[k] >> 2;
  int32_t v = vv[k];
  // predators and prey
  if (sp == FOX && hunt > 40) {
    if (prey[k] < 0 && (age[k] & 15) == 0 && rndi(512) < hunt) {
      const int j = nearest(k, -1, 70);
      if (j >= 0 && (spc[j] == MOUSE || spc[j] == HARE)) { prey[k] = j; fw[k] = 0; }
    }
    const int j = prey[k];
    if (j >= 0) {
      // follow the prey's trail: its oldest remembered waypoint not yet reached
      int32_t tx = ax[j], ty = ay[j];
      if (fw[k] < wn[j]) {
        const int o = (wi[j] - wn[j] + fw[k] + NWP) % NWP;
        tx = wx[j * NWP + o]; ty = wy[j * NWP + o];
      }
      const int32_t dx = (tx - ax[k]) >> 8, dy = (ty - ay[k]) >> 8;
      if (dx * dx + dy * dy < 16 && fw[k] < wn[j]) fw[k]++;
      const int32_t want = atan2i(dy, dx);
      const int32_t e = ((want - hd[k] + 512) & 1023) - 512;
      turn = e > 24 ? 24 : e < -24 ? -24 : e;
      v = vv[k] + (vv[k] >> 2);
      const int32_t qx = (ax[j] - ax[k]) >> 8, qy = (ay[j] - ay[k]) >> 8;
      if (spc[j] == MOUSE && qx * qx + qy * qy < 25) {
        // the pounce: a crater, the forefeet beyond it
        lobe(ax[j] >> 4, ay[j] >> 4, 30, 37, hd[k], 760);
        lobeAt(ax[j], ay[j], hd[k], 770, -125, 16, 19, hd[k], 360);
        lobeAt(ax[j], ay[j], hd[k], 770, 125, 16, 19, hd[k], 360);
        kill(j);
        prey[k] = -1;
      } else if (age[k] % 240 == 0 && rndi(4) == 0) prey[k] = -1;
    }
  }
  if (sp == HARE) {
    const int j = hunt > 40 ? nearest(k, FOX, 45) : -1;
    st[k] = j >= 0 ? 1 : 0;
    if (j >= 0) {
      const int32_t away = atan2i((ay[k] - ay[j]) >> 8, (ax[k] - ax[j]) >> 8);
      const int32_t e = ((away - hd[k] + 512) & 1023) - 512;
      turn = e > 40 ? 40 : e < -40 ? -40 : e;
      v = vv[k] + (vv[k] >> 1) + (vv[k] >> 2);
    }
  }
  if (sp == MOUSE) {
    tm[k]--;
    if (tm[k] <= 0) {
      // under the snow: a hole where it went
      lobeAt(ax[k], ay[k], hd[k], 250, 0, 18, 21, hd[k], 560);
      kill(k);
      return;
    }
    if (hunt > 40 && (rnd32() >> 12) < (uint32_t)((hunt * hunt) >> 7)) {
      // an owl takes it: the wings and tail pressed in round the strike
      lobe(ax[k] >> 4, ay[k] >> 4, 27, 36, hd[k], 520);
      // the JavaScript draws the angle before the span
      const int32_t wa = (hd[k] + rndi(256) - 128) & 1023;
      const int32_t wsp = 3600 + rndi(800);
      wingFan(ax[k], ay[k], wa, wsp, 150);
      kill(k);
      return;
    }
  }
  if (sp == CROW) {
    // hops in place of steps; a fox close by puts it up at once
    const int j = nearest(k, FOX, 30);
    ds[k] += 1;
    if (ds[k] >= 9) {
      ds[k] = 0;
      hd[k] = (hd[k] + rndi(220) - 110) & 1023;
      const int32_t c = cosq(hd[k]), n = sinq(hd[k]);
      ax[k] += (c * 4 * 256) >> 14;
      ay[k] += (n * 4 * 256) >> 14;
      birdPair(ax[k], ay[k], hd[k], 92);
      tm[k]--;
    }
    if (tm[k] <= 0 || j >= 0) {
      wingFan(ax[k], ay[k], hd[k], 1900 + rndi(550), 96);
      kill(k);
    }
    return;
  }
  hd[k] = (hd[k] + turn) & 1023;
  {
    const int32_t c = cosq(hd[k]), n = sinq(hd[k]);
    ax[k] += (v * c) >> 14;
    ay[k] += (v * n) >> 14;
  }
  // remember where it has been, for whatever follows
  wd[k] += v;
  if (wd[k] >= 7 << 8) {
    wd[k] = 0;
    wx[k * NWP + wi[k]] = ax[k];
    wy[k * NWP + wi[k]] = ay[k];
    wi[k] = (wi[k] + 1) % NWP;
    if (wn[k] < NWP) wn[k]++;
    else
      for (int j = 0; j < NA; j++)
        if (prey[j] == k && fw[j] > 0) fw[j]--;
  }
  // gait: prints when the stride comes round
  ds[k] += v;
  const int32_t x = ax[k], y = ay[k], h = hd[k];
  if (sp == FOX) {
    if (ds[k] >= 15 << 8) {
      ds[k] -= 15 << 8;
      sd[k] = -sd[k];
      lobeAt(x, y, h, 0, sd[k] * 110, 18, 22, h, 300);
    }
  } else if (sp == HARE) {
    const int32_t leap = st[k] ? 90 << 8 : 55 << 8;
    if (ds[k] >= leap) {
      ds[k] = 0;
      lobeAt(x, y, h, 0, 125, 14, 15, h, 280);
      lobeAt(x, y, h, 770, -110, 14, 15, h, 280);
      lobeAt(x, y, h, 2530, -450, 16, 44, h, 330);
      lobeAt(x, y, h, 2530, 450, 16, 44, h, 330);
    }
  } else if (sp == MOUSE) {
    if (ds[k] >= 4 << 8) {
      ds[k] -= 4 << 8;
      lobeAt(x, y, h, 0, -160, 8, 8, h, 90);
      lobeAt(x, y, h, 0, 160, 8, 8, h, 90);
      lobeAt(x, y, h, 410, -145, 7, 7, h, 80);
      lobeAt(x, y, h, 410, 145, 7, 7, h, 80);
      lobeAt(x, y, h, -520, 0, 4, 33, h, 50);
    }
  } else if (sp == DEER) {
    if (ds[k] >= 22 << 8) {
      ds[k] -= 22 << 8;
      sd[k] = -sd[k];
      const int32_t lv = sd[k] * 200;
      lobeAt(x, y, h, 110, lv - 150, 10, 25, h, 760);
      lobeAt(x, y, h, 110, lv + 150, 10, 25, h, 760);
      // the hoof dragged through the snow on its way in
      lobeAt(x, y, h, -1500, lv, 7, 165, h, 240);
    }
  }
  // gone off the field
  const int32_t gx = x >> 8, gy = y >> 8;
  if (gx < -14 || gx > W + 14 || gy < -14 || gy > H + 14) kill(k);
}

static void tick(bool warm) {
  now++;
  // snowfall: Flurry sets the rate, and now and then a squall triples it for a while
  const int32_t e = k3 * 2;
  rate = (5 * pow2(e) * pow2(e)) >> 14;
  if (sqT > 0) sqT--;
  else if (sqOn) { sqOn = 0; sqT = 3600 + rndi(3600); }
  else { sqOn = 1; sqT = 600 + rndi(600); }
  const int32_t target = sqOn ? 768 : 256;
  squal += (target - squal) >> 6;
  const int32_t inc = ((rate * squal) >> 8) + 1;
  S += (uint32_t)inc;
  fa += inc;
  // animals
  int n = 0;
  for (int k = 0; k < NA; k++)
    if (al[k]) n++;
  const int32_t want = (k2 * (k2 * 3 + 1024) * 8) >> 20;
  if (spawnT > 0) spawnT--;
  else if (n < want) {
    int k = 0;
    while (k < NA && al[k]) k++;
    if (k < NA) {
      // Hunt brings the fox and the deer in and sends the crows and most of the mice away
      const int32_t hunt = k1 + 256;
      int32_t WT[5];
      WT[FOX] = (hunt * 45) >> 9;
      WT[HARE] = 10 + ((hunt * 20) >> 9);
      WT[MOUSE] = 50 - ((hunt * 35) >> 9);
      WT[DEER] = (hunt * 25) >> 9;
      WT[CROW] = 40 - ((hunt * 40) >> 9);
      int32_t r = rndi(WT[0] + WT[1] + WT[2] + WT[3] + WT[4]);
      int32_t sp = 0;
      while (r >= WT[sp]) { r -= WT[sp]; sp++; }
      const bool edge = sp == CROW ? false : sp == MOUSE ? rndi(3) != 0 : true;
      spawn(k, sp, edge);
    }
    spawnT = 2 + rndi(12);
  }
  for (int k = 0; k < NA; k++)
    if (al[k]) step(k);
  // the snow fills the prints seven times a second and rounds them off twice a second; while the
  // field warms up it does both once a second, rounding twice as hard
  if (warm) {
    if ((now & 31) == 0) {
      const int32_t kd = 2 + (((rate * squal) >> 8) >> 5);
      settle(kd > 32 ? 32 : kd);
    }
  } else if ((now & 15) == 0) {
    const int32_t kd = 1 + (((rate * squal) >> 8) >> 6);
    settle(kd > 32 ? 32 : kd);
  } else if ((now & 3) == 0) settle(0);
  // flakes fall past the eye toward the snow
  for (int f = 0; f < NF; f++) {
    if (fl[f] <= 0) {
      fx[f] = rndi(W << 8); fy[f] = rndi(H << 8); fz[f] = 64 + rndi(192); fl[f] = 40 + rndi(80);
    }
    fl[f]--;
    fx[f] += 12 + (fz[f] >> 3);
    fy[f] += 30 + (fz[f] >> 2);
  }
}

static bool ready() { return B && HB && D && FL && SPK && LIT; }

static void reset() {
  for (int i = 0; i < PW * PH; i++) { B[i] = 0; HB[i] = 0; }
  for (int i = 0; i < NPX; i++) D[i] = 0;
  for (int i = 0; i < NPX; i++) FL[i] = 0;
  nfl = 0;
  for (int i = 0; i < NPX * 3; i++) LIT[i] = 0;
  for (int q = 0; q < TW * TH; q++) TC[q] = 0;
  lit = false;
  litAz = 0;
  litEl = 0;
  litDf = 0;
  for (int i = 0; i < NPX; i++) SPK[i] = 0;
  sgen = -1;
  for (int k = 0; k < NA; k++) {
    al[k] = 0; spc[k] = 0; ax[k] = 0; ay[k] = 0; hd[k] = 0; tv[k] = 0; vv[k] = 0; ds[k] = 0;
    sd[k] = 0; st[k] = 0; tm[k] = 0; prey[k] = 0; wi[k] = 0; wn[k] = 0; wd[k] = 0; fw[k] = 0; age[k] = 0;
  }
  for (int i = 0; i < NA * NWP; i++) { wx[i] = 0; wy[i] = 0; }
  for (int f = 0; f < NF; f++) { fx[f] = 0; fy[f] = 0; fz[f] = 0; fl[f] = 0; }
  for (int x = 0; x < W; x++) { UP[x] = 0; CU[x] = 0; }
  init = 0; acc = 0; now = 0; spawnT = 0;
  S = 0; fa = 0; rate = 64; squal = 256; sqT = 0; sqOn = 0;
}

static void* grab(size_t bytes) { return PFMem::alloc(bytes); }

void setup() {
  if (!B) B = (int16_t*)grab(PW * PH * sizeof(int16_t));
  if (!HB) HB = (int16_t*)grab(PW * PH * sizeof(int16_t));
  if (!D) D = (int16_t*)grab(NPX * sizeof(int16_t));
  if (!FL) FL = (uint8_t*)grab(NPX);
  if (!LIT) LIT = (uint8_t*)grab(NPX * 3);
  if (!SPK) SPK = (uint16_t*)grab(NPX * sizeof(uint16_t));
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float x, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(x * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &huntK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &animalsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &flurryK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &moonK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(huntK, -256, 256);
  k2 = knob256(animalsK, 0, 1024);
  k3 = knob256(flurryK, -256, 256);
  k4 = knob256(moonK, -256, 256);
  if (!init) {
    init = 1;
    terrain();
    sqT = 1800 + rndi(1800);
    for (int t = 0; t < WARM; t++) tick(true);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick(false);
  }
}

// Light the LEDs of one 8 by 8 tile from the relief and the moon, into the cache.
static void lightTile(int tx, int ty, const int32_t* OFF, const int32_t* RISE, int steps, bool deepOnly, int32_t df, int32_t Lx,
                      int32_t Ly, int32_t Lz, int32_t expo, int32_t mr, int32_t mg, int32_t mb, int32_t az) {
  for (int y = ty * 8; y < ty * 8 + 8; y++) {
    const int r = (y + PAD) * PW + PAD;
    for (int x = tx * 8; x < tx * 8 + 8; x++) {
      const int i = r + x;
      const int p = y * W + x;
      const int32_t h = HB[i];
      const int32_t sx = HB[i + 1] - HB[i - 1], sy = HB[i + PW] - HB[i - PW];
      int32_t m = (sx * sx + sy * sy) >> 10;
      if (m > 4095) m = 4095;
      int32_t lam = ((((-sx * Lx - sy * Ly) >> 9) + Lz) * (int32_t)INVN[m]) >> 8;
      if (lam < 0) lam = 0;
      lam += ((Lz - lam) * df) >> 8;
      // cast shadow: anything toward the moon standing higher than the moon's line
      const int32_t dd = D[p];
      int32_t sh = 0;
      if (dd != 0 || !deepOnly) {
        int32_t ex = 0;
        for (int k = 0; k < steps && ex < 64; k++) {
          const int32_t e2 = HB[i + OFF[k]] - h - RISE[k];
          if (e2 > ex) ex = e2;
        }
        sh = ex * 2;
        if (sh > 256) sh = 256;
        sh = (sh * (256 - df)) >> 8;
      }
      // a wall turned full to the moon would burn white: ease it in over a soft knee
      // and the moon is a disc, not a point, so a shadow keeps a quarter of it: enough that the far
      // wall of a print still shows inside its own shadow
      int32_t mo = (lam * expo) >> 8;
      if (mo > 176) mo = 176 + ((mo - 176) >> 2);
      mo = (mo * (256 - ((sh * 3) >> 2))) >> 8;
      // the sky fills what the moon does not reach, less of it deep in a print, and in a shadow the
      // moonlit snow round about throws some back, which is why the shadows on snow are blue
      const int32_t sky = 256 - (dd > 0 ? (dd > 480 ? 96 : dd / 5) : 0);
      int32_t R = (15 * sky + mr * mo + 13 * sh) >> 8, G = (33 * sky + mg * mo + 27 * sh) >> 8, Bc = (77 * sky + mb * mo + 50 * sh) >> 8;
      // a crystal now and then catches the moon
      const int32_t sk = SPK[p];
      if (sk != 0 && sh < 64 && dd < 40 && ((sk - 1 - az) & 1023) < 80) { R += 70; G += 70; Bc += 60; }
      uint8_t* o = LIT + p * 3;
      o[0] = (uint8_t)(R > 255 ? 255 : R);
      o[1] = (uint8_t)(G > 255 ? 255 : G);
      o[2] = (uint8_t)(Bc > 255 ? 255 : Bc);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the moon: Moon sets how high, and it wanders slowly round in azimuth, a step every two seconds
  const int32_t el = k4 <= 0 ? 63 + ((k4 * 51) >> 8) : 63 + ((k4 * 113) >> 8);
  const int32_t t = now & ~63;
  const int32_t az = (640 + ((sinq((t * 3) >> 6) * 56) >> 14) + ((sinq((t * 7) >> 7) * 22) >> 14)) & 1023;
  const int32_t ce = cosq(el), se = sinq(el);
  const int32_t Lx = (((ce * cosq(az)) >> 14) * 256) >> 14, Ly = (((ce * sinq(az)) >> 14) * 256) >> 14, Lz = (se * 256) >> 14;
  const int32_t tanE = (se * 256) / (ce > 64 ? ce : 64);  // rise per LED toward the moon, 256ths of an LED
  // low moon is warm and dim on the flat; high moon is silver
  const int32_t warmth = el < 120 ? 120 - el : 0;
  const int32_t mr = 190 + (warmth * 65) / 100, mg = 212 - (warmth * 12) / 100, mb = 226 - (warmth * 76) / 100;
  const int32_t flat = 104 + ((el * 64) >> 8);
  const int32_t expo = (flat * 256) / (Lz > 24 ? Lz : 24);
  // shadow march toward the moon, up to twelve LEDs
  int32_t OFF[12], RISE[12];
  for (int k = 0; k < 12; k++) {
    const int32_t ox = ((k + 1) * cosq(az) + 8192) >> 14, oy = ((k + 1) * sinq(az) + 8192) >> 14;
    OFF[k] = oy * PW + ox;
    RISE[k] = (k + 1) * tanE;
  }
  const int32_t gen = (int32_t)S >> 20;
  // the cloud that brings the snow spreads the moon's light: the harder it snows, the softer the
  // shadows and the flatter the relief, until on a full Flurry little but the prints is left
  const int32_t df = k3 <= 0 ? 0 : (k3 * 200) >> 8;
  bool all = !lit || az != litAz || el != litEl || df != litDf;
  if (gen != sgen) {
    sgen = gen;
    all = true;
    const uint32_t gm = (uint32_t)gen * 0x9e3779b1u;
    for (int y = 0, p = 0; y < H; y++)
      for (int x = 0; x < W; x++, p++) {
        const uint32_t hv = hash32((uint32_t)(x * 131 + y * 7919) ^ gm);
        SPK[p] = (uint16_t)((hv & 511) < 3 ? 1 + ((hv >> 9) & 1023) : 0);
      }
  }
  // with the moon high, the snow's own swells are too gentle to throw a shadow: only the prints and
  // the rims round them can, and no print is so wide that its shadow runs more than four LEDs
  const bool deepOnly = tanE > 96;
  const int steps = deepOnly ? 4 : 12;
  // The frame is kept from the last one, lit, and only the tiles a change can reach are lit again:
  // the tiles round the one where the snow moved, since a slope reads one LED either side and a
  // shadow falls up to four LEDs, or twelve with the moon low, down and to the right of what
  // throws it. A step of the moon, a turn of Flurry or new crystals light the whole field. The
  // relief is brought up to date first where the snow moved.
  const int reach = deepOnly ? 1 : 2;
  for (int ty = 0; ty < TH; ty++)
    for (int tx = 0; tx < TW; tx++) {
      if (!all && !TC[ty * TW + tx]) continue;
      for (int y = ty * 8; y < ty * 8 + 8; y++) {
        const int r = (y + PAD) * PW + PAD;
        for (int x = tx * 8; x < tx * 8 + 8; x++) HB[r + x] = (int16_t)(B[r + x] - D[y * W + x]);
      }
    }
  for (int ty = 0; ty < TH; ty++)
    for (int tx = 0; tx < TW; tx++) {
      bool go = all;
      for (int v = ty - reach; v <= ty + 1 && !go; v++)
        for (int u = tx - reach; u <= tx + 1 && !go; u++)
          if (v >= 0 && v < TH && u >= 0 && u < TW && TC[v * TW + u]) go = true;
      if (go) lightTile(tx, ty, OFF, RISE, steps, deepOnly, df, Lx, Ly, Lz, expo, mr, mg, mb, az);
    }
  for (int q = 0; q < TW * TH; q++) TC[q] = 0;
  lit = true;
  litAz = az;
  litEl = el;
  litDf = df;
  // Snow falling hard hangs between the eye and the field like a haze the colour of lit snow, and
  // the flakes nearest the eye go past in front of it as soft two-LED specks lit by the moon. The
  // flakes are gathered first and added as each LED goes out, which comes to the JavaScript's
  // numbers.
  const int32_t fall = (rate * squal) >> 8;
  const int32_t vl = fall > 240 ? 120 : fall >> 1;
  const int32_t m0 = (Lz * expo) >> 8;
  const int32_t HR = ((15 + ((mr * m0) >> 8)) * 7) >> 3, HG = ((33 + ((mg * m0) >> 8)) * 7) >> 3, HBl = ((77 + ((mb * m0) >> 8)) * 7) >> 3;
  for (int q = 0; q < nfl; q++) FL[FLI[q]] = 0;
  nfl = 0;
  int32_t nv = ((((k3 + 256) * (k3 + 256)) >> 9) * NF * squal) >> 17;
  if (nv > NF) nv = NF;
  const int32_t fm = m0;
  for (int f = 0; f < nv; f++) {
    const int32_t px = fx[f] % (W << 8), py = fy[f] % (H << 8);
    const int32_t life = fl[f], env = life > 16 ? 256 : life * 16;
    const int32_t a = (((fz[f] * fm) >> 8) * env) >> 8;
    const int32_t x0 = px >> 8, y0 = py >> 8, ux = px & 255, uy = py & 255;
    for (int j = 0; j < 2; j++)
      for (int i = 0; i < 2; i++) {
        const int32_t x = (x0 + i) % W, y = (y0 + j) % H;
        const int32_t wgt = ((i ? ux : 256 - ux) * (j ? uy : 256 - uy)) >> 8;
        const int32_t v = (a * wgt) >> 8;
        const int p = y * W + x;
        const int32_t sum = FL[p] + v;
        if (FL[p] == 0 && v > 0) FLI[nfl++] = (int16_t)p;
        FL[p] = (uint8_t)(sum > 255 ? 255 : sum);
      }
  }
  for (int y = 0, p = 0; y < H; y++)
    for (int x = 0; x < W; x++, p++) {
      const uint8_t* o = LIT + p * 3;
      int32_t R = o[0], G = o[1], Bc = o[2];
      if (vl > 0) {
        R += ((HR - R) * vl) >> 8;
        G += ((HG - G) * vl) >> 8;
        Bc += ((HBl - Bc) * vl) >> 8;
      }
      const int32_t fv = FL[p];
      if (fv) {
        R += fv; G += fv; Bc += fv;
        if (R > 255) R = 255;
        if (G > 255) G = 255;
        if (Bc > 255) Bc = 255;
      }
      PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)G, (uint8_t)Bc);
    }
  PFCanvas::present();
}

}  // namespace NightTracks
