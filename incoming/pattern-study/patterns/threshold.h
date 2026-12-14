// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Threshold
// Author:  patternflow-lab
// Lineage: original, pattern round 476. The strands are position-based dynamics chains (Müller, Heidelberger, Hennix and Ratcliff, 2007) on a Verlet step (Jakobsen, 2001), in whole numbers.
// Twin:    incoming/pattern-study/patterns/threshold.js (the JavaScript is the source of truth)
//
// The device's copy of Threshold, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Two steps a frame at 30 frames a second. A step moves up to 860
// beads, then twice over pulls each thread link to three LEDs from the
// squares of its length alone, two strands at a time so their beads stay in
// registers, pushes beads out of up to four outlines (a strand out of reach
// is passed over on two comparisons) and keeps beads on neighbouring strands
// apart, three pairs a bead. Drawing works out the cloud shadow on a grid
// every 8 LEDs, lays each bead on the 3 by 3 LEDs round it from three tables
// and fills the room behind in 2 by 2 blocks.
// Everything is integers, so this copy and the JavaScript draw the same LEDs.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Threshold {
const char* NAME = "Threshold";
const char* const KNOB_LABELS[4] = {"Visitor", "Strands", "Haste", "Weight"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int MAXS = 20;          // strands at most
constexpr int NB = 43;            // beads a strand, the first one on the rail
constexpr int MAXN = MAXS * NB;
constexpr int32_t TICK = 16667;   // microseconds a step, 60 steps a second
constexpr int32_t BKR = 92;       // the bare bamboo
constexpr int32_t BKG = 64;
constexpr int32_t BKB = 38;
constexpr int32_t PRE = 90;       // steps run before the first frame
constexpr int32_t U = 1024;       // places are 1024ths of an LED
constexpr int32_t SP = 3 * U;     // a thread link
constexpr int32_t BD = 2458;      // beads on neighbouring strands are held this far apart, 2.4 LEDs
constexpr int32_t BD2 = BD * BD;
constexpr int32_t BD2S = BD2 >> 10;
constexpr int32_t SP2 = (SP * SP) >> 10;
constexpr int32_t BR = 1200;      // how far a bead's middle keeps out of a visitor
constexpr int32_t GRAV = 104;     // 1024ths of an LED a step a step
constexpr int32_t VMAX = 3600;    // the most a bead moves in a step
constexpr int32_t TK = 8;         // a push turns a strand by the push times the bead's place down it over 2^TK
constexpr int32_t KT = 53;        // the thread's twist, 65536ths of the turn left a step a step
constexpr int32_t GRIP = 26;      // the thread's grip, 65536ths of a turn a step

float visitorK = 0.0f, strandsK = 2.0f, hasteK = 0.0f, weightK = 0.06f;  // where the Lab opens them

static int16_t QS[1025];
static uint8_t KC[64 * 9];
static uint8_t KS[64 * 9];
static uint8_t KG[64 * 9];
static uint8_t BGR[H], BGG[H], BGB[H], GLY[H];
static uint8_t GLX[W];
static int32_t PX[MAXN], PY[MAXN], OX[MAXN], OY[MAXN], FL[MAXN];
static uint8_t CR[MAXN], CG[MAXN], CB[MAXN];
static int32_t SA[MAXS], SV[MAXS], RX[MAXS], LO[MAXS], HI[MAXS];
static int32_t VX0[2], VX1[2], VHY[2], VHR[2], VTOP[2], VBR[2];
static int32_t CX[4], CY[4], CRAD[4], CTOP[4];
static int32_t LG[9 * 17];
static int32_t DS[MAXS], DK[NB];
static uint8_t* FR = nullptr;
static uint8_t* FG = nullptr;
static uint8_t* FB = nullptr;

static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 2048, k3V = 0, k4V = 245;
static int32_t ns = 0;
static int32_t waitS = 0, vt = 0, vin = 0, vhold = 0, vout = 0, vhand = 0, vback = 0, nv = 0, hands = 0, pace = 4096;
static int32_t d1 = 0, d2 = 0;
static int32_t c1x = 0, c1y = 0, c2x = 0, c2y = 0, wa = 0, wt = 0, ww = 0;
static int32_t gbS = 180 << 8, gxS = 32 << 8, ghS = 0, gtb = 180 << 8, gtx = 32 << 8, gth = 0, gw = 0;
static uint32_t steps = 0;
static int32_t tacc = 0;
static bool inited = false;

static bool ready() { return FR && FG && FB; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }

static inline int32_t sn(int32_t a) {
  a &= 65535;
  const int32_t q = a >> 14;
  const int32_t i = (a & 16383) >> 4;
  if (q == 0) return QS[i];
  if (q == 1) return QS[1024 - i];
  if (q == 2) return -QS[i];
  return -QS[1024 - i];
}
// the floor of the square root, for 0 <= n < 2^31
static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  uint32_t m = (uint32_t)n;
  uint32_t r = 0;
  uint32_t b = 1u << 30;
  while (b > m) b >>= 2;
  while (b != 0) {
    if (m >= r + b) {
      m -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}
// v / 2^n rounded toward zero, without a branch
static inline int32_t sr(int32_t v, int n) { return (v + ((v >> 31) & ((1 << n) - 1))) >> n; }
// 2 to the power y/4096 times b
static int32_t pow2(int32_t b, int32_t y) {
  const int32_t e = y >> 12;
  const int32_t f = y - (e << 12);
  const int32_t fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const int32_t v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}

// a value from 0 to 255 for a corner of the cloud lattice
static inline int32_t hv(int32_t ix, int32_t iy, uint32_t salt) {
  uint32_t h = (uint32_t)(ix & 255) * 374761393u + (uint32_t)(iy & 255) * 668265263u + salt;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int32_t)((h ^ (h >> 16)) & 255);
}
// smooth value noise at a place given in 256ths of a cell, 0 to 255
static int32_t vn(int32_t u, int32_t v, uint32_t salt) {
  const int32_t ix = u >> 8;
  const int32_t iy = v >> 8;
  const int32_t fx = u & 255;
  const int32_t fy = v & 255;
  const int32_t sx = (fx * fx * (768 - 2 * fx)) >> 16;
  const int32_t sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int32_t a = hv(ix, iy, salt);
  const int32_t b = hv(ix + 1, iy, salt);
  const int32_t c = hv(ix, iy + 1, salt);
  const int32_t d = hv(ix + 1, iy + 1, salt);
  const int32_t top = a + (((b - a) * sx) >> 8);
  const int32_t bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(visitorK * 4096.0f)));
  k2V = imax(0, imin(4096, PFMath::ifloor(strandsK * 1024.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(hasteK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(weightK * 4096.0f)));
}

// the picture printed on the beads, at a place given in LEDs
static void paint(int32_t x, int32_t y, int32_t* out) {
  int32_t r, g, b;
  if (y < 64) {
    r = 50 + ((126 * y) >> 6);
    g = 40 + ((14 * y) >> 6);
    b = 190 - ((60 * y) >> 6);
  } else {
    const int32_t w = y - 64;
    r = 176 + ((70 * w) >> 6);
    g = 54 + ((96 * w) >> 6);
    b = 130 - ((96 * w) >> 6);
  }
  const int32_t dx = (x - 32) * 2;
  const int32_t dy = (y - 83) * 2;
  const int32_t d = isqrt(dx * dx + dy * dy);
  int32_t disc = (42 - d) * 32;
  disc = disc < 0 ? 0 : disc > 256 ? 256 : disc;
  int32_t ring = 48 - (d > 54 ? d - 54 : 54 - d) * 12;
  ring = ring < 0 ? 0 : ring;
  r += (((250 - r) * disc) >> 8) + ((240 * ring) >> 8);
  g += (((206 - g) * disc) >> 8) + ((120 * ring) >> 8);
  b += (((130 - b) * disc) >> 8) + ((200 * ring) >> 8);
  out[0] = r > 255 ? 255 : r;
  out[1] = g > 255 ? 255 : g;
  out[2] = b > 255 ? 255 : b;
}

static void lay(int32_t n) {
  ns = n;
  int32_t c[3];
  for (int32_t s = 0; s < ns; s++) {
    RX[s] = ((2 * s + 1) * 64 * U) / (2 * ns);
    SA[s] = 0;
    SV[s] = 0;
    for (int32_t k = 0; k < NB; k++) {
      const int32_t i = s * NB + k;
      PX[i] = RX[s];
      PY[i] = U + k * SP;
      OX[i] = PX[i];
      OY[i] = PY[i];
      FL[i] = 0;
      paint(RX[s] >> 10, PY[i] >> 10, c);
      CR[i] = (uint8_t)c[0];
      CG[i] = (uint8_t)c[1];
      CB[i] = (uint8_t)c[2];
    }
  }
}

static void startVisit() {
  const int32_t u = k1V + rndInt(2400) - 1200;
  hands = 0;
  nv = 1;
  int32_t scale = 256;
  int32_t low = 0;
  if (u < -2600) low = 1;
  else if (u < -900) scale = 170;
  else if (u >= 3300) nv = 2;
  else if (u >= 1800) hands = 1;
  const int32_t cx = 14 * U + rndInt(36 * U);
  for (int32_t v = 0; v < nv; v++) {
    const int32_t off = nv == 2 ? (v == 0 ? -12 * U : 12 * U) : 0;
    VX0[v] = cx + off;
    VX1[v] = cx + off + rndInt(20 * U) - 10 * U;
    if (low) {
      VHR[v] = 0;
      VHY[v] = 0;
      VTOP[v] = 108 * U;
      VBR[v] = 8 * U;
    } else {
      const int32_t s = nv == 2 && v == 1 ? scale - 20 : scale;
      VHR[v] = (5 * U * s) >> 8;
      VHY[v] = 128 * U - ((98 * U * s) >> 8);
      VTOP[v] = VHY[v] + ((16 * U * s) >> 8);
      VBR[v] = (10 * U * s) >> 8;
    }
  }
  pace = pow2(4096, -k3V * 2);
  vin = 8 + ((36 * pace) >> 12);
  vhold = 6 + (((20 + rndInt(100)) * pace) >> 12);
  vout = 8 + ((36 * pace) >> 12);
  vhand = hands ? 10 + ((30 * pace) >> 12) : 0;
  vback = rndInt(10) == 0 ? 1 : 0;
  vt = 0;
}

static int32_t outlines() {
  if (waitS > 0) return 0;
  int32_t n = 0;
  const int32_t t = vt - vhand;
  const int32_t total = vin + vhold + vout;
  int32_t e;
  if (t < 0) e = 0;
  else if (vback) e = t < vin ? (t * 150) / vin : t < 2 * vin ? ((2 * vin - t) * 150) / vin : 0;
  else if (t < vin) e = (t * 256) / vin;
  else if (t < vin + vhold) e = 256;
  else if (t < total) e = ((total - t) * 256) / vout;
  else e = 0;
  const int32_t span = vhand + total;
  for (int32_t v = 0; v < nv; v++) {
    const int32_t x = VX0[v] + ((VX1[v] - VX0[v]) * vt) / span;
    if (e > 0) {
      CX[n] = x;
      CY[n] = 0;
      CTOP[n] = VTOP[v];
      CRAD[n] = (VBR[v] * e) >> 8;
      n++;
      if (VHR[v] > 0) {
        CX[n] = x;
        CY[n] = VHY[v];
        CTOP[n] = -1;
        CRAD[n] = (VHR[v] * e) >> 8;
        n++;
      }
    }
  }
  if (hands && vt < vhand + vin) {
    const int32_t h = vt < vhand ? 256 : 256 - ((vt - vhand) * 256) / vin;
    const int32_t spread = vt < vhand ? (vt * (VBR[0] + 6 * U)) / vhand : VBR[0] + 6 * U;
    const int32_t y = VTOP[0] + 14 * U;
    for (int32_t side = -1; side <= 1; side += 2) {
      CX[n] = VX0[0] + side * spread;
      CY[n] = y;
      CTOP[n] = -1;
      CRAD[n] = (3500 * h) >> 8;
      n++;
    }
  }
  return n;
}

// one thread link between beads a and b pulled back to SP; a is the rail's when k is 1 and does not move
static inline void link(int32_t& ax, int32_t& ay, int32_t& bx, int32_t& by, int32_t k) {
  int32_t dx = bx - ax;
  int32_t dy = by - ay;
  if (dx > 30000) dx = 30000;
  if (dx < -30000) dx = -30000;
  if (dy > 30000) dy = 30000;
  if (dy < -30000) dy = -30000;
  const int32_t dd = (dx * dx + dy * dy) >> 10;
  const int32_t m = ((dd - SP2) * 256) / ((dd + SP2) >> 4);
  if (k == 1) {
    bx -= sr(dx * m, 12);
    by -= sr(dy * m, 12);
  } else {
    const int32_t hx = sr(dx * m, 13);
    const int32_t hy = sr(dy * m, 13);
    ax += hx;
    ay += hy;
    bx -= hx;
    by -= hy;
  }
}

static void twist() {
  const int32_t tc = pow2(160, -k4V * 2);
  for (int32_t s = 0; s < ns; s++) {
    int32_t v = SV[s] - ((SA[s] * KT) >> 16);
    if (v > GRIP) v -= GRIP;
    else if (v < -GRIP) v += GRIP;
    else {
      v = 0;
      SA[s] -= sr(SA[s], 10);
    }
    v -= sr(v * tc, 12);
    if (v > 6000) v = 6000;
    if (v < -6000) v = -6000;
    SV[s] = v;
    SA[s] += v;
    if (SA[s] > 4194304) SA[s] = 4194304;
    if (SA[s] < -4194304) SA[s] = -4194304;
  }
}

static void step() {
  const int32_t want = 8 + ((k2V * 3) >> 10);
  if (want != ns) lay(want);
  steps++;
  if (waitS > 0) {
    if (--waitS == 0) startVisit();
  } else {
    vt++;
    const int32_t total = vhand + (vback ? 2 * vin : vin + vhold + vout);
    if (vt > total) waitS = 20 + (((40 + rndInt(240)) * pace) >> 12);
  }
  const int32_t nc = outlines();
  const int32_t keep = 4096 - pow2(40, -k4V * 2);
  d1 = (d1 + 23) & 65535;
  d2 = (d2 + 37) & 65535;
  if (--ww <= 0) {
    wt = wa + rndInt(24576) - 12288;
    ww = 360 + rndInt(540);
  }
  wa += sr(wt - wa, 8);
  c1x = (c1x + ((sn(wa + 16384) * 1300) >> 14)) & 536870911;
  c1y = (c1y + ((sn(wa) * 1300) >> 14)) & 536870911;
  c2x = (c2x + ((sn(wa + 22000) * 1900) >> 14)) & 268435455;
  c2y = (c2y + ((sn(wa + 5616) * 1900) >> 14)) & 268435455;
  if (--gw <= 0) {
    gtb = (64 + rndInt(192)) << 8;
    gtx = (14 + rndInt(37)) << 8;
    gth = rndInt(256) << 8;
    gw = 180 + rndInt(360);
  }
  gbS += sr(gtb - gbS, 8);
  gxS += sr(gtx - gxS, 8);
  ghS += sr(gth - ghS, 8);
  const uint32_t sd = steps * 9973u;
  for (int32_t s = 0; s < ns; s++) DS[s] = sn(d1 + s * 2300);
  for (int32_t k = 1; k < NB; k++) DK[k] = sn(d2 - k * 1300);
  for (int32_t s = 0; s < ns; s++) {
    int32_t lo = RX[s];
    int32_t hi = RX[s];
    for (int32_t k = 1; k < NB; k++) {
      const int32_t i = s * NB + k;
      int32_t vx = sr((PX[i] - OX[i]) * keep, 12);
      int32_t vy = sr((PY[i] - OY[i]) * keep, 12);
      const int32_t f = (DS[s] + DK[k]) * 4;
      vx += (f + (int32_t)(((uint32_t)i * 40503u + sd) & 65535u)) >> 16;
      vy += GRAV;
      if (vx > VMAX) vx = VMAX;
      if (vx < -VMAX) vx = -VMAX;
      if (vy > VMAX) vy = VMAX;
      if (vy < -VMAX) vy = -VMAX;
      OX[i] = PX[i];
      OY[i] = PY[i];
      PX[i] += vx;
      PY[i] += vy;
      if (PX[i] < lo) lo = PX[i];
      if (PX[i] > hi) hi = PX[i];
      if (FL[i] > 0) FL[i] = (FL[i] * 15) >> 4;
    }
    LO[s] = lo - 256;
    HI[s] = hi + 256;
  }
  for (int32_t it = 0; it < 2; it++) {
    // each thread link back to three LEDs, top down; two strands at once, each bead carried to the next
    // link in hand, which comes to the same as the JavaScript's one strand at a time
    int32_t s = 0;
    for (; s + 1 < ns; s += 2) {
      const int32_t b0 = s * NB;
      const int32_t b1 = b0 + NB;
      int32_t ax0 = PX[b0], ay0 = PY[b0];
      int32_t ax1 = PX[b1], ay1 = PY[b1];
      for (int32_t k = 1; k < NB; k++) {
        int32_t bx0 = PX[b0 + k], by0 = PY[b0 + k];
        int32_t bx1 = PX[b1 + k], by1 = PY[b1 + k];
        link(ax0, ay0, bx0, by0, k);
        link(ax1, ay1, bx1, by1, k);
        PX[b0 + k - 1] = ax0;
        PY[b0 + k - 1] = ay0;
        PX[b1 + k - 1] = ax1;
        PY[b1 + k - 1] = ay1;
        ax0 = bx0;
        ay0 = by0;
        ax1 = bx1;
        ay1 = by1;
      }
      PX[b1 + NB - 1] = ax1;
      PY[b1 + NB - 1] = ay1;
      PX[b0 + NB - 1] = ax0;
      PY[b0 + NB - 1] = ay0;
    }
    if (s < ns) {
      const int32_t b0 = s * NB;
      int32_t ax0 = PX[b0], ay0 = PY[b0];
      for (int32_t k = 1; k < NB; k++) {
        int32_t bx0 = PX[b0 + k], by0 = PY[b0 + k];
        link(ax0, ay0, bx0, by0, k);
        PX[b0 + k - 1] = ax0;
        PY[b0 + k - 1] = ay0;
        ax0 = bx0;
        ay0 = by0;
      }
      PX[b0 + NB - 1] = ax0;
      PY[b0 + NB - 1] = ay0;
    }
    for (int32_t c = 0; c < nc; c++) {
      if (CRAD[c] < 256) continue;
      const int32_t rr = CRAD[c] + BR;
      const int32_t cx = CX[c];
      for (int32_t s = 0; s < ns; s++) {
        if (HI[s] <= cx - rr || LO[s] >= cx + rr) continue;
        const int32_t base = s * NB;
        for (int32_t k = 1; k < NB; k++) {
          const int32_t i = base + k;
          const int32_t dx = PX[i] - cx;
          if (dx >= rr || dx <= -rr) continue;
          int32_t cy = CY[c];
          if (CTOP[c] >= 0) cy = PY[i] < CTOP[c] ? CTOP[c] : PY[i];
          const int32_t dy = PY[i] - cy;
          if (dy >= rr || dy <= -rr) continue;
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          if (d2 == 0) {
            PX[i] += (i & 1) == 0 ? rr : -rr;
            continue;
          }
          const int32_t dd = d2 >> 10;
          const int32_t r2 = (rr * rr) >> 10;
          const int32_t m = ((r2 - dd) * 256) / ((r2 + dd) >> 4);
          const int32_t mx = sr(dx * m, 12);
          PX[i] += mx;
          PY[i] += sr(dy * m, 12);
          SV[s] += (mx * k) >> TK;
        }
      }
    }
    for (int32_t s = 0; s + 1 < ns; s++) {
      if (LO[s + 1] - HI[s] >= BD) continue;
      const int32_t base = s * NB;
      const int32_t nb = base + NB;
      for (int32_t k = 1; k < NB; k++) {
        const int32_t a = base + k;
        const int32_t q0 = k > 1 ? k - 1 : 1;
        const int32_t q1 = k < NB - 1 ? k + 1 : NB - 1;
        for (int32_t q = q0; q <= q1; q++) {
          const int32_t b = nb + q;
          const int32_t dx = PX[b] - PX[a];
          if (dx >= BD || dx <= -BD) continue;
          const int32_t dy = PY[b] - PY[a];
          if (dy >= BD || dy <= -BD) continue;
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 >= BD2) continue;
          if (d2 == 0) {
            PX[a] -= 512;
            PX[b] += 512;
            continue;
          }
          if (it == 0) {
            const int32_t rv = ((PX[a] - OX[a] - PX[b] + OX[b]) * dx + (PY[a] - OY[a] - PY[b] + OY[b]) * dy) / BD;
            if (rv > 120) {
              const int32_t f = rv * 6 > 4096 ? 4096 : rv * 6;
              if (f > FL[a]) FL[a] = f;
              if (f > FL[b]) FL[b] = f;
            }
          }
          const int32_t dd = d2 >> 10;
          const int32_t m = ((BD2S - dd) * 128) / ((BD2S + dd) >> 4);
          const int32_t hx = sr(dx * m, 12);
          const int32_t hy = sr(dy * m, 12);
          PX[a] -= hx;
          PY[a] -= hy;
          PX[b] += hx;
          PY[b] += hy;
        }
      }
    }
  }
  twist();
}

static void begin() {
  seed = rnd32() | 1;
  d1 = rndInt(65536);
  d2 = rndInt(65536);
  c1x = (int32_t)(nextR() & 536870911u);
  c1y = (int32_t)(nextR() & 536870911u);
  c2x = (int32_t)(nextR() & 268435455u);
  c2y = (int32_t)(nextR() & 268435455u);
  wa = rndInt(65536);
  wt = wa;
  ww = 0;
  gbS = 180 << 8;
  gxS = 32 << 8;
  ghS = 0;
  gtb = 180 << 8;
  gtx = 32 << 8;
  gth = 0;
  gw = 0;
  ns = 0;
  vt = vin = vhold = vout = vhand = vback = nv = hands = 0;
  pace = 4096;
  steps = 0;
  waitS = PRE - 15;
  for (int32_t k = 0; k < PRE; k++) step();
}

void setup() {
  // a quarter of a sine wave in 1024 steps, 16384ths, from a series in whole numbers
  for (int32_t t = 0; t <= 1024; t++) {
    const int64_t z = (int64_t)t * 64;
    const int64_t z2 = (z * z) / 65536;
    int64_t p = 11;
    p = 307 - (p * z2) / 65536;
    p = 5223 - (p * z2) / 65536;
    p = 42334 - (p * z2) / 65536;
    p = 102944 - (p * z2) / 65536;
    const int64_t v = ((((p * z) / 65536) * 16384) + 32768) / 65536;
    QS[t] = (int16_t)(v < 16384 ? v : 16384);
  }
  // one bead on the 3 by 3 LEDs round the one its middle is in: cover, face and glint
  for (int32_t qy = 0; qy < 8; qy++) {
    for (int32_t qx = 0; qx < 8; qx++) {
      for (int32_t j = 0; j < 9; j++) {
        const int32_t dx = ((j % 3) - 1) * 256 + 128 - qx * 32 - 16;
        const int32_t dy = (j / 3 - 1) * 256 + 128 - qy * 32 - 16;
        // a bamboo tube two LEDs across and three long, lit from the left
        const int32_t ey = (dy * 2) / 3;
        const int32_t r = isqrt(dx * dx + ey * ey);
        int32_t c = (256 - r) * 8;
        c = c < 0 ? 0 : c > 255 ? 255 : c;
        const int32_t sx = dx + 70;
        int32_t s = 255 - (sx * sx * 3) / 2048 - (dy * dy) / 2048;
        s = s < 70 ? 70 : s;
        const int32_t gx = dx + 70;
        const int32_t gy = dy + 150;
        const int32_t rg = isqrt(gx * gx + gy * gy);
        int32_t g = 150 - rg;
        g = g < 0 ? 0 : g;
        g = (g * g) / 88;
        g = g > 255 ? 255 : g;
        const int32_t k = (qy * 8 + qx) * 9 + j;
        KC[k] = (uint8_t)c;
        KS[k] = (uint8_t)s;
        KG[k] = (uint8_t)g;
      }
    }
  }
  for (int32_t y = 0; y < H; y++) {
    BGR[y] = (uint8_t)(2 + ((y * 3) >> 7));
    BGG[y] = (uint8_t)(4 + ((y * 4) >> 7));
    BGB[y] = (uint8_t)(7 + ((y * 3) >> 7));
    const int32_t d = y > 92 ? y - 92 : 92 - y;
    GLY[y] = (uint8_t)(d >= 80 ? 0 : ((80 - d) * (80 - d)) / 26);
  }
  for (int32_t d = 0; d < W; d++) GLX[d] = (uint8_t)(d < 32 ? 255 - ((d * d * 255) >> 10) : 0);
  if (!FR) {
    FR = (uint8_t*)PFMem::alloc(NPIX);
    FG = (uint8_t*)PFMem::alloc(NPIX);
    FB = (uint8_t*)PFMem::alloc(NPIX);
  }
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &visitorK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &strandsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hasteK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &weightK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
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
  // the room behind, its light between cool and warm
  const int32_t gb = gbS >> 8;
  const int32_t gh = ghS >> 8;
  const int32_t gr = ((20 + ((70 * gh) >> 8)) * gb) >> 8;
  const int32_t gg = ((72 - ((18 * gh) >> 8)) * gb) >> 8;
  const int32_t gbl = ((84 - ((64 * gh) >> 8)) * gb) >> 8;
  const int32_t gc = gxS >> 8;
  for (int32_t y = 0; y < H; y += 2) {
    const int32_t gy = GLY[y];
    const int32_t row = y * W;
    for (int32_t x = 0; x < W; x += 2) {
      const int32_t gl = gy * GLX[x > gc ? x - gc : gc - x];
      const uint8_t r = (uint8_t)(BGR[y] + ((gr * gl) >> 16));
      const uint8_t g = (uint8_t)(BGG[y] + ((gg * gl) >> 16));
      const uint8_t b = (uint8_t)(BGB[y] + ((gbl * gl) >> 16));
      const int32_t p = row + x;
      FR[p] = r;
      FR[p + 1] = r;
      FR[p + W] = r;
      FR[p + W + 1] = r;
      FG[p] = g;
      FG[p + 1] = g;
      FG[p + W] = g;
      FG[p + W + 1] = g;
      FB[p] = b;
      FB[p + 1] = b;
      FB[p + W] = b;
      FB[p + W + 1] = b;
    }
  }
  // the rail and its rings
  for (int32_t x = 0; x < W; x++) {
    FR[x] = 70;
    FG[x] = 52;
    FB[x] = 34;
    FR[W + x] = 30;
    FG[W + x] = 22;
    FB[W + x] = 16;
  }
  for (int32_t s = 0; s < ns; s++) {
    const int32_t x = RX[s] >> 10;
    FR[W + x] = 150;
    FG[W + x] = 120;
    FB[W + x] = 80;
  }
  // sun from a window to the side, under the shadows of the clouds, at every eighth LED
  const int32_t o1x = c1x >> 8;
  const int32_t o1y = c1y >> 8;
  const int32_t o2x = c2x >> 8;
  const int32_t o2y = c2y >> 8;
  for (int32_t gy = 0; gy < 17; gy++) {
    for (int32_t gx = 0; gx < 9; gx++) {
      const int32_t bx = gx * 2048;
      const int32_t by = gy * 2048;
      const int32_t n = (vn((bx + o1x) >> 5, (by + o1y) >> 5, 0) * 5 + vn((bx + o2x) >> 4, (by + o2y) >> 4, 77777u) * 3) >> 3;
      const int32_t l = (n - 110) * 4;
      LG[gy * 9 + gx] = 136 + (l < 0 ? 0 : l > 120 ? 120 : l);
    }
  }
  for (int32_t s = 0; s < ns; s++) {
    for (int32_t k = 1; k < NB; k++) {
      const int32_t i = s * NB + k;
      const int32_t cx = PX[i];
      const int32_t cy = PY[i];
      int32_t u = cx >> 7;
      int32_t v = cy >> 7;
      u = u < 0 ? 0 : u > 511 ? 511 : u;
      v = v < 0 ? 0 : v > 1023 ? 1023 : v;
      const int32_t gi = (v >> 6) * 9 + (u >> 6);
      const int32_t fu = u & 63;
      const int32_t fv = v & 63;
      const int32_t top = LG[gi] + (((LG[gi + 1] - LG[gi]) * fu) >> 6);
      const int32_t bot = LG[gi + 9] + (((LG[gi + 10] - LG[gi + 9]) * fu) >> 6);
      const int32_t L = top + (((bot - top) * fv) >> 6);
      // the printed front, or the bare bamboo of the back
      const int32_t f = (16384 + sn((SA[s] * k) / (NB - 1) + 16384)) >> 7;
      const int32_t br = ((BKR + (((CR[i] - BKR) * f) >> 8)) * L) >> 8;
      const int32_t bg = ((BKG + (((CG[i] - BKG) * f) >> 8)) * L) >> 8;
      const int32_t bb = ((BKB + (((CB[i] - BKB) * f) >> 8)) * L) >> 8;
      int32_t gs = 110 + (FL[i] >> 4);
      gs = (gs * L) >> 8;
      const int32_t x0 = (cx >> 10) - 1;
      const int32_t y0 = (cy >> 10) - 1;
      const int32_t q = (((cy & 1023) >> 7) * 8 + ((cx & 1023) >> 7)) * 9;
      for (int32_t j = 0; j < 9; j++) {
        const int32_t x = x0 + (j % 3);
        const int32_t y = y0 + j / 3;
        if (x < 0 || x >= W || y < 2 || y >= H) continue;
        const int32_t c = KC[q + j];
        if (c == 0) continue;
        const int32_t sh = KS[q + j];
        const int32_t gl = (KG[q + j] * gs) >> 8;
        int32_t r = ((br * sh) >> 8) + gl;
        int32_t g = ((bg * sh) >> 8) + gl;
        int32_t b = ((bb * sh) >> 8) + gl;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
        const int32_t p = y * W + x;
        FR[p] = (uint8_t)(FR[p] + (((r - FR[p]) * c) >> 8));
        FG[p] = (uint8_t)(FG[p] + (((g - FG[p]) * c) >> 8));
        FB[p] = (uint8_t)(FB[p] + (((b - FB[p]) * c) >> 8));
      }
    }
  }
  for (int32_t p = 0; p < NPIX; p++) PFCanvas::setPixel(p & 63, p >> 6, FR[p], FG[p], FB[p]);
  PFCanvas::present();
}
}  // namespace Threshold
