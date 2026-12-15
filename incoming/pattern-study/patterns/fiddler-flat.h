// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fiddler Flat
// Author:  patternflow-lab
// Lineage: the waving display of fiddler crabs (Uca), whose males wave the enlarged claw in bouts that neighbours fall into time with (Backwell, Jennions, Passmore and Christy 1998, synchronous waving in a fiddler crab), and their feeding pellets, the sifted mud rolled into balls and left round the burrow; original, pattern round 517; each male is a phase oscillator pulled toward the males near it, each crab feeds, waves, flees and hides on its own clock, and the marks it leaves live in a layer of the mud that the tide washes
// Twin:    incoming/pattern-study/patterns/fiddler-flat.js (the JavaScript is the source of truth)
//
// The device's copy of Fiddler Flat, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The crabs, the gulls and the tide move in integer steps of 20 ms.
// Every other step each waving male reads the phase of the waving males
// within thirty LEDs; every step each crab walks toward its spot and each
// gull toward its own, and every eighth step the marks under the water wash.
// A frame goes over the mud once, row by row: the cloud noise from 40 corners
// hashed per frame, five of them blended down for the row and one step across
// for each LED, then the sky film, the pellet or its shadow and the
// footprint. The burrows, the crabs from short pixel lists, the water and the
// gulls in their 27 x 27 boxes go on top. No libm call runs after setup();
// setup() takes 48 KB from PFMem for the mud and the frame and 32 KB more for
// the sky film, its glints, the pellets and the footprints.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace FiddlerFlat {
const char* NAME = "Fiddler Flat";
const char* const KNOB_LABELS[4] = {"Claws", "Crabs", "Tide", "Gulls"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NC = 64;
constexpr uint32_t STEP = 20000u;

static const int CN[5] = {8, 20, 32, 48, 64};
static const int WV[3] = {30, 170, 250};
static const int KC[3] = {0, 160, 400};
static const int TLO[3] = {140, 128, 120};
static const int THI[3] = {140, 96, 34};
static const int GT[3] = {0, 1500, 300};

static const int8_t MALE[] = {
    -2, -1, 0, -1, -1, 1, 0, -1, 1, 1, -1, 1, 2, -1, 0,
    -2, 0, 0, -1, 0, 1, 0, 0, 1, 1, 0, 1, 2, 0, 0,
    -1, 1, 0, 0, 1, 0, 1, 1, 0,
    -1, -2, 2, 1, -2, 2,
    -3, -1, 3, -3, 0, 3, -3, 1, 3, 3, 0, 3, 3, 1, 3,
    -2, -2, 4,
};
static const int8_t FEMALE[] = {
    -2, -1, 0, -1, -1, 1, 0, -1, 1, 1, -1, 0,
    -2, 0, 0, -1, 0, 1, 0, 0, 1, 1, 0, 0,
    -1, 1, 0, 0, 1, 0,
    -1, -2, 2, 0, -2, 2,
    -3, 0, 3, -3, 1, 3, 2, 0, 3, 2, 1, 3,
    -2, -2, 4, 1, -2, 4,
};
static const int8_t CLAW_DOWN[] = {3, -1, 5, 4, -1, 5, 3, -2, 5, 4, -2, 6};
static const int8_t CLAW_MID[] = {3, -1, 5, 4, -1, 5, 4, -2, 5, 5, -2, 5, 6, -2, 6, 6, -3, 6};
static const int8_t CLAW_UP[] = {3, -1, 5, 3, -2, 5, 4, -2, 5, 4, -3, 5, 5, -3, 5, 4, -4, 6, 5, -4, 6, 5, -5, 6};
static const uint8_t MCOL[21] = {38, 104, 168, 96, 172, 220, 30, 24, 22, 118, 66, 56, 214, 132, 70, 236, 148, 62, 252, 240, 222};
static const uint8_t FCOL[21] = {112, 86, 70, 150, 120, 96, 30, 24, 22, 118, 66, 56, 196, 120, 64, 236, 148, 62, 252, 240, 222};
static const uint8_t GCOL[12] = {240, 240, 234, 150, 158, 170, 34, 34, 40, 230, 190, 48};

// knobs, opening where the Lab opens them
float claws = 0.0f;
float crabs = 2.0f;
float tide = 0.0f;
float gulls = 0.06f;

int16_t SIN[1024];

uint8_t* BG = nullptr; // the mud, 64 x 128 x 3, from PFMem
uint8_t* FB = nullptr; // the frame
uint8_t* PW = nullptr; // how much sky the standing film shows, 64 x 128
uint8_t* LT = nullptr; // pellets, lighter
uint8_t* DK = nullptr; // footprints, darker
uint8_t* SP = nullptr; // glints in the standing film

uint32_t rs = 1u;
bool built = false, filled = false;
uint32_t tr = 0u;
uint32_t n = 0u;
int t1 = 0, t2 = 8192, t3 = 0, t4 = 245;

int32_t bx[NC], by[NC];
uint8_t cs[NC], male[NC], side[NC], face[NC];
int32_t cx[NC], cy[NC], gx[NC], gy[NC], ct[NC], ph[NC], om[NC], dph[NC];
int32_t fa[NC], fr[NC], fm[NC]; // the ray it feeds along, how far out, how far this trip
uint8_t fo[NC]; // going out (1) or home (0)
int32_t tl = 140 * 256, tp = 0, tv = 18, ta = 200;
int32_t gs[2], gpx[2], gpy[2], gtx[2], gty[2], ga[2], gtm[2], gst[2], gh[2], gfp[2];
uint8_t gft[2];
int32_t gnext = 800;
int32_t WT[W];
int32_t CC[40], CV[5], CF[W], CG[W], WL[W];

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hash(int a, int b) {
  uint32_t h = ((uint32_t)a * 73856093u) ^ ((uint32_t)b * 19349663u);
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

// value noise, 0..255, on a grid of cells LEDs
static int vnoise(int x, int y, int cell, int salt) {
  const int gx_ = x / cell;
  const int gy_ = y / cell;
  const int fx = ((x - gx_ * cell) * 256) / cell;
  const int fy = ((y - gy_ * cell) * 256) / cell;
  const int a = (int)(hash(gx_ + salt, gy_) & 255u);
  const int b = (int)(hash(gx_ + 1 + salt, gy_) & 255u);
  const int c = (int)(hash(gx_ + salt, gy_ + 1) & 255u);
  const int d = (int)(hash(gx_ + 1 + salt, gy_ + 1) & 255u);
  const int t = a + (((b - a) * fx) >> 8);
  const int u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
}

static int interp(const int* tab, int q, int segs) {
  int seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  const int f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

// the water's line at column x, LEDs Q8
static int waterAt(int x) {
  return tl + ((SIN[((uint32_t)x * 24u + n * 3u) & 1023u] * 3) >> 6);
}

void setup() {
  if (!BG) BG = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!PW) PW = (uint8_t*)PFMem::alloc((size_t)W * H * 4);
  if (!BG || !FB || !PW) return;
  LT = PW + W * H;
  DK = LT + W * H;
  SP = DK + W * H;
  buildTables();
  memset(PW, 0, (size_t)W * H * 4);
  for (int i = 0; i < NC; i++) {
    bx[i] = by[i] = 0;
    cs[i] = male[i] = side[i] = face[i] = 0;
    cx[i] = cy[i] = gx[i] = gy[i] = ct[i] = ph[i] = om[i] = dph[i] = 0;
    fa[i] = fr[i] = fm[i] = 0;
    fo[i] = 0;
  }
  for (int k = 0; k < 2; k++) {
    gs[k] = gpx[k] = gpy[k] = gtx[k] = gty[k] = ga[k] = gtm[k] = gst[k] = gh[k] = gfp[k] = 0;
    gft[k] = 0;
  }
  tl = 140 * 256;
  tp = 0;
  tv = 18;
  ta = 200;
  gnext = 800;
  n = 0u;
  tr = 0u;
  t1 = 0;
  t2 = 8192;
  t3 = 0;
  t4 = 245;
  filled = false;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      // higher mud is paler and drier, lower mud darker and wet
      const int nn = (vnoise(x, y, 24, 0) * 3 + vnoise(x, y, 9, 40)) >> 2;
      const int grit = (int)(hash(x + 500, y) & 7u) - 3;
      const int r = 70 + ((58 * nn) >> 8) + grit;
      const int g = 61 + ((50 * nn) >> 8) + grit;
      const int b = 50 + ((38 * nn) >> 8) + grit;
      // where it lies lowest a film of water holds the sky
      const int s = vnoise(x, y, 28, 90) - 160;
      PW[y * W + x] = (uint8_t)(s > 0 ? (s * 4 > 210 ? 210 : s * 4) : 0);
      SP[y * W + x] = (uint8_t)((hash(x, y + 900) & 31u) == 0u ? 30 : 0);
      BG[p] = (uint8_t)r;
      BG[p + 1] = (uint8_t)g;
      BG[p + 2] = (uint8_t)b;
    }
  // burrows, no two closer than eight LEDs
  for (int i = 0; i < NC; i++) {
    int x = 0;
    int y = 0;
    for (int t = 0; t < 40; t++) {
      x = 5 + (int)(rnd() % (uint32_t)(W - 10));
      y = 6 + (int)(rnd() % (uint32_t)(H - 12));
      bool ok = true;
      for (int j = 0; j < i; j++) {
        const int dx = x - bx[j];
        const int dy = y - by[j];
        if (dx * dx + dy * dy < 64) {
          ok = false;
          break;
        }
      }
      if (ok) break;
    }
    bx[i] = x;
    by[i] = y;
    male[i] = (rnd() & 3u) != 0u ? 1 : 0;
    side[i] = (uint8_t)(rnd() & 1u);
    face[i] = (uint8_t)(rnd() & 1u);
    om[i] = 780 + (int)(rnd() % 60u);
    ph[i] = (int)(rnd() & 65535u);
    fa[i] = (int)(rnd() & 1023u);
    cs[i] = 0;
    ct[i] = (int)(rnd() % 200u);
    cx[i] = x * 256;
    cy[i] = y * 256;
  }
  for (int x = 0; x < W; x++) WT[x] = H * 256;
  built = true;
}

static void moveBurrow(int i) {
  int x = bx[i] + (int)(rnd() % 25u) - 12;
  int y = by[i] + (int)(rnd() % 25u) - 12;
  if (x < 5) x = 5;
  if (x > W - 6) x = W - 6;
  if (y < 6) y = 6;
  if (y > H - 7) y = H - 7;
  for (int j = 0; j < NC; j++) {
    if (j == i) continue;
    const int dx = x - bx[j];
    const int dy = y - by[j];
    if (dx * dx + dy * dy < 64) return;
  }
  // the old hole slumps to a dark smudge that the flat takes back
  for (int dy = 0; dy <= 1; dy++)
    for (int dx = 0; dx <= 1; dx++) DK[(by[i] + dy) * W + bx[i] + dx] = 120;
  bx[i] = x;
  by[i] = y;
}

// a feeding crab goes back to its door first, then out along a new ray
static void homeFirst(int i) {
  gx[i] = bx[i] * 256;
  gy[i] = by[i] * 256;
  fo[i] = 0;
}

static bool towards(int i, int sp) {
  const int dx = gx[i] - cx[i];
  const int dy = gy[i] - cy[i];
  const int ax = dx < 0 ? -dx : dx;
  const int ay = dy < 0 ? -dy : dy;
  const int m = ax > ay ? ax : ay;
  if (m <= sp) {
    cx[i] = gx[i];
    cy[i] = gy[i];
    return true;
  }
  cx[i] += (dx * sp) / m;
  cy[i] += (dy * sp) / m;
  return false;
}

static bool threatened(int i) {
  const int x = cx[i] >> 8;
  const int y = cy[i] >> 8;
  for (int k = 0; k < 2; k++) {
    if (gs[k] == 0) continue;
    const int dx = x - (gpx[k] >> 8);
    const int dy = y - (gpy[k] >> 8);
    if (dx * dx + dy * dy < 576) return true;
  }
  return false;
}

static void stepCrabs() {
  const int count = interp(CN, t2, 4);
  const int q1 = t1 + 4096;
  const int wv = interp(WV, q1, 2);
  const int kc = interp(KC, q1, 2);
  // neighbours pull each waving male's phase toward theirs
  if ((n & 1u) == 0u && kc > 0) {
    for (int i = 0; i < count; i++) {
      dph[i] = 0;
      if (cs[i] != 2) continue;
      int s = 0;
      int m = 0;
      for (int j = 0; j < count; j++) {
        if (j == i || cs[j] != 2) continue;
        const int dx = bx[j] - bx[i];
        const int dy = by[j] - by[i];
        if (dx * dx + dy * dy > 900) continue;
        s += SIN[((ph[j] - ph[i]) >> 6) & 1023];
        m++;
      }
      if (m > 0) dph[i] = ((s / m) * kc) >> 10;
    }
    for (int i = 0; i < count; i++)
      if (cs[i] == 2) ph[i] = (ph[i] + dph[i]) & 65535;
  }
  for (int i = 0; i < NC; i++) {
    const bool wet = (by[i] * 256) > waterAt(bx[i]) - 256;
    if (i >= count) {
      // a crab no longer counted goes home and stays
      if (cs[i] != 0) {
        cs[i] = 3;
        gx[i] = bx[i] * 256;
        gy[i] = by[i] * 256;
        if (towards(i, 160)) cs[i] = 0;
      }
      continue;
    }
    const int s = cs[i];
    if (s == 0) {
      if (ct[i] > 0)
        ct[i]--;
      else if (!wet && !threatened(i)) {
        cs[i] = 1;
        cx[i] = bx[i] * 256;
        cy[i] = by[i] * 256;
        // now and then it leaves this hole to fall in and digs another a little way off
        if ((rnd() & 3u) == 0u) moveBurrow(i);
        homeFirst(i);
        ct[i] = 100 + (int)(rnd() % 300u);
      }
      continue;
    }
    if (s != 3 && (wet || threatened(i))) {
      cs[i] = 3;
      gx[i] = bx[i] * 256;
      gy[i] = by[i] * 256;
    }
    if (cs[i] == 3) {
      if (towards(i, 160)) {
        cs[i] = 0;
        ct[i] = 100 + (int)(rnd() % 250u);
      }
      continue;
    }
    ct[i]--;
    if (cs[i] == 1) {
      if (fo[i]) {
        // out along its ray, sifting the mud and dropping a ball every two LEDs
        const int r0 = fr[i];
        const int r = r0 + 20;
        fr[i] = r;
        const int a = fa[i];
        int x = bx[i] * 256 + ((SIN[(a + 256) & 1023] * r) >> 14);
        int y = by[i] * 256 + ((SIN[a] * r) >> 14);
        if (x < 256) x = 256;
        if (x > (W - 2) * 256) x = (W - 2) * 256;
        if (y < 256) y = 256;
        if (y > (H - 2) * 256) y = (H - 2) * 256;
        cx[i] = x;
        cy[i] = y;
        if ((r >> 9) != (r0 >> 9) && r > 640) LT[(y >> 8) * W + (x >> 8)] = 255;
        if (r >= fm[i]) homeFirst(i);
      } else if (towards(i, 80)) {
        // at its door: the next ray, a little round from the last
        fa[i] = (fa[i] + 60 + (int)(rnd() % 100u)) & 1023;
        fr[i] = 256;
        fm[i] = 1024 + (int)(rnd() % 1536u);
        fo[i] = 1;
      }
      if (ct[i] <= 0) {
        if (male[i] && (int)(rnd() & 255u) < wv) {
          cs[i] = 2;
          gx[i] = bx[i] * 256 + 256;
          gy[i] = by[i] * 256;
          ct[i] = 300 + (int)(rnd() % 500u);
        } else
          ct[i] = 100 + (int)(rnd() % 300u);
      }
    } else {
      towards(i, 60);
      ph[i] = (ph[i] + om[i]) & 65535;
      if (ct[i] <= 0) {
        cs[i] = 1;
        homeFirst(i);
        ct[i] = 100 + (int)(rnd() % 300u);
      }
    }
  }
}

// the heading of (dx, dy) in 1024 steps, from a walk over 32 angles
static int heading(int dx, int dy) {
  int best = 0;
  int bd = -(1 << 30);
  for (int a = 0; a < 1024; a += 32) {
    const int d = ((SIN[(a + 256) & 1023] * (dx >> 4)) >> 14) + ((SIN[a] * (dy >> 4)) >> 14);
    if (d > bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}

static void stepGulls() {
  const int q4 = t4 + 4096;
  const int base = interp(GT, q4, 2);
  if (base > 0) {
    gnext--;
    if (gnext <= 0) {
      const bool two = q4 > 6144;
      for (int k = 0; k < (two ? 2 : 1); k++) {
        if (gs[k] != 0) continue;
        // it comes in high from beyond an edge and glides down to a spot on the flat
        const int e = (int)(rnd() & 3u);
        const int along = (int)(rnd() % 256u);
        gpx[k] = e == 0 ? -5120 : e == 1 ? (W + 20) * 256 : ((along * W) >> 8) * 256;
        gpy[k] = e == 2 ? -5120 : e == 3 ? (H + 20) * 256 : ((along * H) >> 8) * 256;
        gtx[k] = (10 + (int)(rnd() % (uint32_t)(W - 20))) * 256;
        gty[k] = (12 + (int)(rnd() % (uint32_t)(H - 24))) * 256;
        gs[k] = 4;
        gh[k] = 256;
        ga[k] = heading(gtx[k] - gpx[k], gty[k] - gpy[k]);
        gtm[k] = 600 + (int)(rnd() % 900u);
        gst[k] = 0;
      }
      gnext = (base >> 1) + (int)(rnd() % (uint32_t)base);
    }
  }
  for (int k = 0; k < 2; k++) {
    const int s = gs[k];
    if (s == 0) continue;
    gtm[k]--;
    if (s == 2) {
      if ((rnd() & 63u) == 0u) gs[k] = 1;
      continue;
    }
    const int dx = gtx[k] - gpx[k];
    const int dy = gty[k] - gpy[k];
    const int ax = dx < 0 ? -dx : dx;
    const int ay = dy < 0 ? -dy : dy;
    const int m = ax > ay ? ax : ay;
    int sp = 70;
    if (s == 4) {
      // lower and slower as it nears the spot; it beats its wings while high and glides the last stretch
      int h = m >> 5;
      if (h > 256) h = 256;
      gh[k] = h;
      sp = 90 + (m >> 5);
      if (sp > 260) sp = 260;
      if (h > 160) gfp[k] = (gfp[k] + 60) & 1023;
    } else if (s == 3) {
      gh[k] = gh[k] + 4 > 256 ? 256 : gh[k] + 4;
      sp = 70 + gh[k];
      gfp[k] = (gfp[k] + 60) & 1023;
    }
    if (m <= sp) {
      gpx[k] = gtx[k];
      gpy[k] = gty[k];
      if (s == 3) {
        gs[k] = 0;
        continue;
      }
      gh[k] = 0;
      if (gtm[k] <= 0) {
        // it takes off and flies out past the nearest side
        gs[k] = 3;
        gtx[k] = gpx[k] < W * 128 ? -6144 : (W + 24) * 256;
        gty[k] = gpy[k] + (int)(rnd() % 16384u) - 8192;
      } else {
        gs[k] = (rnd() & 1u) == 0u ? 2 : 1;
        gtx[k] = gpx[k] + (int)(rnd() % 8192u) - 4096;
        gty[k] = gpy[k] + (int)(rnd() % 8192u) - 4096;
        if (gtx[k] < 1536) gtx[k] = 1536;
        if (gtx[k] > (W - 6) * 256) gtx[k] = (W - 6) * 256;
        if (gty[k] < 1536) gty[k] = 1536;
        if (gty[k] > (H - 6) * 256) gty[k] = (H - 6) * 256;
      }
      continue;
    }
    gpx[k] += (dx * sp) / m;
    gpy[k] += (dy * sp) / m;
    // its heading, turned a little at a time toward where it goes
    const int want = heading(dx, dy);
    const int turn = s == 1 ? 24 : 48;
    const int da = ((want - ga[k] + 512) & 1023) - 512;
    ga[k] = (ga[k] + (da > turn ? turn : da < -turn ? -turn : da)) & 1023;
    if (s != 1) continue;
    // footprints, one foot then the other
    gst[k]--;
    if (gst[k] <= 0) {
      gst[k] = 12;
      gft[k] ^= 1;
      const int a = ga[k];
      const int ca = SIN[(a + 256) & 1023];
      const int sa = SIN[a];
      const int off = gft[k] ? 512 : -512;
      const int fx = gpx[k] - ((sa * off) >> 14);
      const int fy = gpy[k] + ((ca * off) >> 14);
      for (int t = 0; t < 3; t++) {
        const int ux = t == 0 ? -256 : 256;
        const int vx = t == 0 ? 0 : t == 1 ? -320 : 320;
        const int px = (fx + ((ca * ux) >> 14) - ((sa * vx) >> 14)) >> 8;
        const int py = (fy + ((sa * ux) >> 14) + ((ca * vx) >> 14)) >> 8;
        if (px >= 0 && px < W && py >= 0 && py < H) {
          const int q = py * W + px;
          DK[q] = 110;
          LT[q] = 0;
        }
      }
    }
  }
}

static void stepTide() {
  const int q3 = t3 + 4096;
  const int lo = interp(TLO, q3, 2) * 256;
  const int hi = interp(THI, q3, 2) * 256;
  // it swells in and draws back, each time to its own height and at its own pace
  const int before = tp;
  tp = (tp + tv) & 65535;
  if ((before ^ tp) & 32768) {
    tv = 12 + (int)(rnd() % 14u);
    ta = 150 + (int)(rnd() % 107u);
  }
  const int c = SIN[((tp >> 6) + 256) & 1023];
  const int top = lo - (((lo - hi) * ta) >> 8);
  tl = ((lo + top) >> 1) + ((((lo - top) >> 1) * c) >> 14);
  // on the dry flat the marks wear down slowly
  if ((n & 63u) == 0u)
    for (int q = (int)((n >> 6) & 3u); q < W * H; q += 4) {
      if (LT[q] > 0) LT[q] = LT[q] > 24 ? LT[q] - 24 : 0;
      if (DK[q] > 0) DK[q] = DK[q] > 3 ? DK[q] - 3 : 0;
    }
  // under water they wash out
  if ((n & 7u) == 0u)
    for (int x = 0; x < W; x++) {
      int y0 = waterAt(x) >> 8;
      if (y0 < 0) y0 = 0;
      for (int y = y0; y < H; y++) {
        const int q = y * W + x;
        if (LT[q] > 0) LT[q] = LT[q] > 24 ? LT[q] - 24 : 0;
        if (DK[q] > 0) DK[q] = DK[q] > 24 ? DK[q] - 24 : 0;
      }
    }
  // the wet it leaves behind dries from the top down
  for (int x = 0; x < W; x++) {
    const int w = waterAt(x);
    if (w < WT[x])
      WT[x] = w;
    else if (WT[x] < w)
      WT[x] += 5;
  }
}

static void step() {
  n++;
  stepTide();
  stepGulls();
  stepCrabs();
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = claws < -1.0f ? -1.0f : claws > 1.0f ? 1.0f : claws;
  const float k2 = crabs < 0.0f ? 0.0f : crabs > 4.0f ? 4.0f : crabs;
  const float k3 = tide < -1.0f ? -1.0f : tide > 1.0f ? 1.0f : tide;
  const float k4 = gulls < -1.0f ? -1.0f : gulls > 1.0f ? 1.0f : gulls;
  t1 = PFMath::ifloor(k1 * 4096.0f);
  t2 = PFMath::ifloor(k2 * 4096.0f);
  t3 = PFMath::ifloor(k3 * 4096.0f);
  t4 = PFMath::ifloor(k4 * 4096.0f);
  // the flat as it stood when the panel came on: two minutes into the low tide
  if (!filled) {
    for (int k = 0; k < 6000; k++) step();
    filled = true;
  }
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  int k = 0;
  while (tr >= STEP && k < 8) {
    tr -= STEP;
    step();
    k++;
  }
  if (tr >= STEP) tr = 0u;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &claws, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crabs, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tide, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gulls, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static inline void blend(int p, int r, int g, int b, int a) {
  FB[p] = (uint8_t)((FB[p] * (256 - a) + r * a) >> 8);
  FB[p + 1] = (uint8_t)((FB[p + 1] * (256 - a) + g * a) >> 8);
  FB[p + 2] = (uint8_t)((FB[p + 2] * (256 - a) + b * a) >> 8);
}

static inline void shade(int p, int m) {
  FB[p] = (uint8_t)((FB[p] * m) >> 8);
  FB[p + 1] = (uint8_t)((FB[p + 1] * m) >> 8);
  FB[p + 2] = (uint8_t)((FB[p + 2] * m) >> 8);
}

static void sprite(const int8_t* list, int len, const uint8_t* cols, int x0, int y0, int fx, int fy) {
  for (int k = 0; k < len; k += 3) {
    const int x = x0 + list[k] * fx;
    const int y = y0 + list[k + 1] * fy;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int c = list[k + 2] * 3;
    const int p = (y * W + x) * 3;
    FB[p] = cols[c];
    FB[p + 1] = cols[c + 1];
    FB[p + 2] = cols[c + 2];
  }
}

// what a gull is at (u, v), Q8 LEDs along and across its heading: 0 nothing,
// 1 white, 2 grey wing, 3 black wingtip, 4 bill
static int gullAt(int u, int v, bool fly, int span, int hc) {
  const int av = v < 0 ? -v : v;
  if (fly && av < span && u < 512 - (av >> 3) && u > -384 - (av >> 2)) return av * 10 > span * 7 ? 3 : 2;
  if ((u - hc) * (u - hc) + v * v < 160000) return 1;
  if (u > hc + 320 && u < hc + 800 && av < 128) return 4;
  if (u > -1408 && u < 1408 && av < 704) {
    const int uu = u >> 3;
    const int vv = v >> 3;
    const int ea = fly ? 144 : 160;
    const int eb = fly ? 58 : 77;
    if (uu * uu * eb * eb + vv * vv * ea * ea < ea * ea * eb * eb) return !fly && u < 640 && av < 512 ? 2 : 1;
  }
  if (!fly && u < -1024 && u > -2048 && av < 256 + ((u + 2048) >> 3)) return 3;
  return 0;
}

static void drawGulls() {
  for (int k = 0; k < 2; k++) {
    if (gs[k] == 0) continue;
    const int a = ga[k];
    const int ca = SIN[(a + 256) & 1023];
    const int sa = SIN[a];
    const int h = gh[k];
    const bool fly = h > 24;
    const int span = 1536 + h * 4 + ((SIN[gfp[k]] * 640) >> 14);
    const int hc = gs[k] == 2 ? 1408 : 1152;
    // its shadow lies further off and paler the higher it flies
    const int ox = 384 + h * 10;
    const int oy = 640 + h * 16;
    const int dark = 150 + (h >> 3);
    for (int pass = 0; pass < 2; pass++) {
      const int sx = pass == 0 ? gpx[k] + ox : gpx[k];
      const int sy = pass == 0 ? gpy[k] + oy : gpy[k];
      const int x0 = (sx >> 8) - 13;
      const int y0 = (sy >> 8) - 13;
      for (int y = y0; y <= y0 + 26; y++) {
        if (y < 0 || y >= H) continue;
        for (int x = x0; x <= x0 + 26; x++) {
          if (x < 0 || x >= W) continue;
          const int dx = x * 256 + 128 - sx;
          const int dy = y * 256 + 128 - sy;
          const int u = (dx * ca + dy * sa) >> 14;
          const int v = (dy * ca - dx * sa) >> 14;
          const int c = gullAt(u, v, fly, span, hc);
          if (c == 0) continue;
          const int p = (y * W + x) * 3;
          if (pass == 0)
            shade(p, dark);
          else {
            const int o = (c - 1) * 3;
            FB[p] = GCOL[o];
            FB[p + 1] = GCOL[o + 1];
            FB[p + 2] = GCOL[o + 2];
          }
        }
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !BG || !FB || !PW) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  // the clouds are value noise on 24-LED cells: the corners once, down the
  // corners for each row, then across
  const int cx0 = 4096 + (int)(n >> 5);
  const int cy0 = 4096 + (int)(n >> 6);
  const int g0 = cx0 / 24;
  const int h0 = cy0 / 24;
  for (int j = 0; j < 8; j++)
    for (int i = 0; i < 5; i++) CC[j * 5 + i] = (int)(hash(g0 + i + 300, h0 + j) & 255u);
  for (int x = 0; x < W; x++) {
    const int X = x + cx0;
    const int gx_ = X / 24;
    CF[x] = ((X - gx_ * 24) * 256) / 24;
    CG[x] = gx_ - g0;
  }
  for (int x = 0; x < W; x++) WL[x] = waterAt(x);
  for (int y = 0; y < H; y++) {
    const int Y = y + cy0;
    const int gy_ = Y / 24;
    const int fy = ((Y - gy_ * 24) * 256) / 24;
    const int o = (gy_ - h0) * 5;
    for (int i = 0; i < 5; i++) CV[i] = CC[o + i] + (((CC[o + i + 5] - CC[o + i]) * fy) >> 8);
    for (int x = 0; x < W; x++) {
      const int q = y * W + x;
      const int p = q * 3;
      const int gi = CG[x];
      int k = (CV[gi] + (((CV[gi + 1] - CV[gi]) * CF[x]) >> 8) - 80) * 2;
      if (k < 0) k = 0;
      if (k > 256) k = 256;
      // under a cloud the mud goes a little duller
      const int m = 256 - ((k * 70) >> 8);
      int r = (BG[p] * m) >> 8;
      int g = (BG[p + 1] * m) >> 8;
      int b = (BG[p + 2] * m) >> 8;
      // the sky in the films of water, and in the wet the tide left
      int a = PW[q];
      const int dw = y * 256 - WT[x];
      if (dw > 0 && y * 256 < WL[x]) {
        const int c = dw >> 3 > 170 ? 170 : dw >> 3;
        if (c > a) a = c;
      }
      if (a > 0) {
        const int sh = SP[q];
        r = (r * (256 - a) + (84 + ((142 * k) >> 8) + sh) * a) >> 8;
        g = (g * (256 - a) + (124 + ((106 * k) >> 8) + sh) * a) >> 8;
        b = (b * (256 - a) + (176 + ((58 * k) >> 8) + sh) * a) >> 8;
      }
      // the pellets, each with its shadow down and to the right, and the footprints
      const int l = LT[q];
      if (l > 0) {
        r = (r * (256 - l) + 196 * l) >> 8;
        g = (g * (256 - l) + 182 * l) >> 8;
        b = (b * (256 - l) + 152 * l) >> 8;
      } else if (q > W && LT[q - W - 1] > 0) {
        const int s = 256 - (LT[q - W - 1] >> 3);
        r = (r * s) >> 8;
        g = (g * s) >> 8;
        b = (b * s) >> 8;
      }
      const int d = DK[q];
      if (d > 0) {
        r = (r * (256 - d)) >> 8;
        g = (g * (256 - d)) >> 8;
        b = (b * (256 - d)) >> 8;
      }
      FB[p] = (uint8_t)r;
      FB[p + 1] = (uint8_t)g;
      FB[p + 2] = (uint8_t)b;
    }
  }
  const int count = interp(CN, t2, 4);
  // the burrows
  for (int i = 0; i < count; i++) {
    const int x = bx[i];
    const int y = by[i];
    for (int dy = -1; dy <= 1; dy++)
      for (int dx = -1; dx <= 1; dx++) {
        const int px = x + dx;
        const int py = y + dy;
        if (px < 0 || px >= W || py < 0 || py >= H) continue;
        const int p = (py * W + px) * 3;
        if (dx >= 0 && dy >= 0) {
          FB[p] = 22;
          FB[p + 1] = 18;
          FB[p + 2] = 16;
        } else
          blend(p, 140, 126, 104, 90);
      }
  }
  // the crabs
  for (int i = 0; i < NC; i++) {
    if (cs[i] == 0) continue;
    const int x = (cx[i] + 128) >> 8;
    const int y = (cy[i] + 128) >> 8;
    const int fx = side[i] ? 1 : -1;
    const int fy = face[i] ? 1 : -1;
    if (male[i]) {
      sprite(MALE, (int)sizeof(MALE), MCOL, x, y, fx, fy);
      // the wave: out to the side, up high, out again, and folded down
      const int w = cs[i] == 2 ? ph[i] : 65535;
      if (w < 7000 || (w >= 27000 && w < 34000))
        sprite(CLAW_MID, (int)sizeof(CLAW_MID), MCOL, x, y, fx, fy);
      else if (w < 27000)
        sprite(CLAW_UP, (int)sizeof(CLAW_UP), MCOL, x, y, fx, fy);
      else
        sprite(CLAW_DOWN, (int)sizeof(CLAW_DOWN), MCOL, x, y, fx, fy);
    } else
      sprite(FEMALE, (int)sizeof(FEMALE), FCOL, x, y, fx, fy);
  }
  // the water, clear at its edge and darker as it deepens, with the clouds in it
  int wtop = H * 256;
  for (int x = 0; x < W; x++)
    if (WL[x] < wtop) wtop = WL[x];
  int ys = wtop >> 8;
  if (ys < 0) ys = 0;
  for (int y = ys; y < H; y++) {
    const int Y = y + cy0;
    const int gy_ = Y / 24;
    const int fy = ((Y - gy_ * 24) * 256) / 24;
    const int o = (gy_ - h0) * 5;
    for (int i = 0; i < 5; i++) CV[i] = CC[o + i] + (((CC[o + i + 5] - CC[o + i]) * fy) >> 8);
    for (int x = 0; x < W; x++) {
      const int wl = WL[x];
      if (y < wl >> 8) continue;
      const int p = (y * W + x) * 3;
      const int dep = y * 256 - wl;
      const int gi = CG[x];
      int k = (CV[gi] + (((CV[gi + 1] - CV[gi]) * CF[x]) >> 8) - 80) * 2;
      if (k < 0) k = 0;
      if (k > 256) k = 256;
      int a = 80 + (dep >> 5);
      if (a > 215) a = 215;
      blend(p, 30 + ((70 * k) >> 8), 78 + ((80 * k) >> 8), 92 + ((84 * k) >> 8), a);
      if (dep < 384)
        blend(p, 214, 226, 228, 150 - (dep >> 2) > 0 ? 150 - (dep >> 2) : 0);
      else if ((hash(x >> 1, (y + (int)(n >> 3)) >> 1) & 63u) == 0u)
        blend(p, 170, 196, 206, 120);
    }
  }
  drawGulls();
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int p = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
  PFCanvas::present();
}
}  // namespace FiddlerFlat
