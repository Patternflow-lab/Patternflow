// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Mud Pot
// Author:  patternflow-lab
// Lineage: mud pots of the Yellowstone and Rotorua geothermal fields; the Worthington jet of a collapsing cavity (A. M. Worthington, 1908, year from memory); height-field shading with a warm key light and a cool fill, a standard rendering technique; the drawing original, pattern round 339
// Twin:    incoming/pattern-study/patterns/mud-pot.js (the JavaScript is the source of truth)
//
// The device's copy of Mud Pot, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs anywhere: the sine, both square roots and every
// profile are counted out in integers in setup(), with the noise the crust,
// the tint and the swell are cut from. A frame starts from a 64 by 128 height
// field in 64ths of an LED (the crust threshold on two drifting textures, the
// damp, the swell and the grain), adds the live events into the small boxes
// they cover, copies the edge into a one-LED border, and takes each LED's
// slope across two neighbours to a lighting table of 48 by 48 entries and its
// tint and dryness to an albedo table. The damp is read in steps of eight, and
// while the textures, the threshold and the knobs stand still, an LED whose
// damp has not moved a step keeps its height, tint and albedo index from the
// last frame (a four-LED word with no damp at all is passed in one compare),
// so most frames work again only the LEDs a bubble or a clot has just wetted
// or dried. A frame where a texture steps one LED works all of them. Never
// more than 24 events are live (14 bubbles and 10 clots, at most 14 of the
// bubbles big), a box is at most 41 LED across, a ring walks only the annulus
// its train covers, and a profile's squared radius is divided once a stamp,
// not once a LED. Each open vent takes 12/256 off the radius of a bubble and
// off the wait between small ones, so the boil of Vents 8 is many small boxes
// and not eight large ones. The damp is laid down every second frame by
// bubbles and clots and every fourth by the vents. Worst case is Vents 8, Body
// 1, Crust 1, about 10 ms on the board; the opening is about 7.5 ms.
// Buffers from PFMem in setup(), 11 of them and 137 KB: the height field (a
// 32 KB block, 17 KB of it the field), the damp, the crust, the albedo index
// and the damp step each frame was last painted at (8 KB each), the field's
// base kept between frames (17 KB), the crust texture (16 KB), the drift
// texture, the tint and the grain (8 KB each) and the swell (16 KB). While the
// tables are cut, the height field is the sum buffer and the damp, the crust
// and the grain are the first textures' scratch. Statics come to 24 KB. Every
// clock is a 32-bit integer in microseconds, and the first update plays eight
// seconds of the vents so the panel opens mature, which costs that one frame
// about 0.1 to 0.2 s.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MudPot {
const char* NAME = "Mud Pot";
const char* const KNOB_LABELS[4] = {"Body", "Vents", "Crust", "Spatter"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int CN = FRAME_W * FRAME_H;
constexpr int HW = FRAME_W + 2;  // the height field carries a one-LED border on every side
constexpr int HH = FRAME_H + 2;
constexpr int STEP_US = 33333;
constexpr int NB = 14;  // bubbles
constexpr int ND = 10;  // clots
constexpr int VSHR = 12;  // each extra open vent takes 12/256 off a vent bubble's radius
constexpr int SIMV = 12;  // and 12/256 off the wait between small bubbles
constexpr int BIGMAX = 14;  // vent bubbles swelling or breaking at once
constexpr int BASE0 = 85;
constexpr int DM0 = (BASE0 * 255) >> 8;  // and the same with no damp on it
constexpr int EDGE_GAIN = 7;

static const int VX[8] = {20, 44, 46, 16, 30, 11, 53, 32};
static const int VY[8] = {38, 90, 24, 102, 64, 68, 56, 120};

// knobs, opening where the Lab opens them
float kBody = 0.0f;
float kVents = 2.0f;
float kCrust = 0.0f;
float kSpatter = 0.06f;

int16_t SIN[1024];
uint8_t ISQ[1024];
uint16_t RT[1024];
int16_t DOME[256], CRAT[256], JETP[256], ENV[256];
uint8_t THR[256];
uint32_t LT[48 * 48];
uint8_t ALB[256 * 3];
uint8_t SW[256];
int32_t cntB[256], cumB[256];
uint8_t lat[512];

// from PFMem
int16_t* HF = nullptr;   // HW * HH int16, in a 32 KB block the noise sums fit
uint8_t* Wt = nullptr;   // CN
uint8_t* CR = nullptr;   // CN
uint8_t* Wl = nullptr;   // CN, the damp (in eights) each LED was last painted with
int16_t* HB = nullptr;   // HW * HH, the base height each LED was last painted with
uint8_t* AI = nullptr;   // CN
uint16_t* N1 = nullptr;  // low byte crust texture, high byte crack line
uint8_t* N2 = nullptr;
uint8_t* TN = nullptr;
uint8_t* RN = nullptr;
int16_t* RLF = nullptr;  // low byte coarse swell, high byte fine ripple, both signed

struct Bub {
  int on, mini, x, y, age, Ts, end, R, kx, ky, A, Dc, Tcol, Tfill, R0, L, Tr, lamK, lw, Ar, Hj, rj, Tj0, Tju, g;
};
struct Drp {
  int on, x0, y0, x1, y1, age, Tf, rd, Tdf, Trd;
};
Bub bub[NB];
Drp drp[ND];
int ux[64], uy[64];
int16_t prof[256];  // the profile times the amplitude, for the stamp in hand
int16_t RWt[256];   // the ring's waves by distance behind the front, times the amplitude
int lastKey[10];
bool primed = false;
int ready = 0, hc = 0, ac = 0, af = 0, bq = 32, nv = 2, c8 = 85, sp = 19;
int vWait[8];
int simWait = 0, stepAcc = 0, steps = 0;
uint32_t c1x = 0, c1y = 0x3c6ef372u, c2x = 0x510e527fu, c2y = 0x9b05688cu, c3x = 0x1f83d9abu, c3y = 0x5be0cd19u;

// The JavaScript's Math.random() draws, in the same order, as 32-bit draws.
inline uint32_t rnd32() { return esp_random(); }

inline int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

inline uint32_t hash3(int a, int b, int c) {
  uint32_t h = ((uint32_t)a * 0x27d4eb2du) ^ ((uint32_t)b * 0x165667b1u) ^ ((uint32_t)c * 0x9e3779b1u);
  h ^= h >> 15;
  h *= 0x85ebca6bu;
  h ^= h >> 13;
  h *= 0xc2b2ae35u;
  h ^= h >> 16;
  return h;
}
inline int smooth(int t) { return (t * t * (768 - 2 * t)) >> 16; }
inline int smoothstep(int m) { return (m * m * (768 - 2 * m)) >> 16; }
inline int lerpQ(int a, int b, int q) { return a + (((b - a) * q) >> 6); }

// knots every C LED, tileable on the panel
void octave(int32_t* acc, int C, int seed, int wt) {
  const int cols = FRAME_W / C;
  const int rows = FRAME_H / C;
  for (int gy = 0; gy < rows; gy++)
    for (int gx = 0; gx < cols; gx++) lat[gy * cols + gx] = (uint8_t)(hash3(gx, gy, seed) & 255);
  const int stp = 256 / C;
  for (int y = 0; y < FRAME_H; y++) {
    const int gy = y / C;
    const int sy = smooth((y % C) * stp);
    const int r0 = gy * cols;
    const int r1 = ((gy + 1) % rows) * cols;
    for (int x = 0; x < FRAME_W; x++) {
      const int gx = x / C;
      const int sx = smooth((x % C) * stp);
      const int gx1 = (gx + 1) % cols;
      const int a = lat[r0 + gx] + (((lat[r0 + gx1] - lat[r0 + gx]) * sx) >> 8);
      const int b = lat[r1 + gx] + (((lat[r1 + gx1] - lat[r1 + gx]) * sx) >> 8);
      acc[y * FRAME_W + x] += (a + (((b - a) * sy) >> 8)) * wt;
    }
  }
}

// spread the values evenly over 0..255
void equalize(uint8_t* out, const int32_t* acc) {
  for (int i = 0; i < 256; i++) cntB[i] = 0;
  for (int i = 0; i < CN; i++) cntB[acc[i] >> 8]++;
  int run = 0;
  for (int v = 0; v < 256; v++) {
    cumB[v] = ((run + (cntB[v] >> 1)) * 256) / CN;
    run += cntB[v];
  }
  for (int i = 0; i < CN; i++) {
    const int c = cumB[acc[i] >> 8];
    out[i] = (uint8_t)(c > 255 ? 255 : c);
  }
}

void buildTables() {
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8;
    const int f = i & 255;
    const int t = ((q & 1) ? 256 - f : f) << 6;
    const int t2 = (t * t) >> 14;
    int s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
    if (s > 16384) s = 16384;
    SIN[i] = (int16_t)(q >= 2 ? -s : s);
  }
  for (int n = 0; n < 1024; n++) {
    ISQ[n] = (uint8_t)isqrt(n);
    RT[n] = (uint16_t)isqrt(n << 8);
  }
  for (int i = 0; i < 256; i++) {
    const int v = 256 - i;
    DOME[i] = (int16_t)((v * isqrt(v << 8)) >> 4);
    JETP[i] = (int16_t)((v * v * v) >> 12);
    const int rho = isqrt(i << 8);
    int c = 0;
    if (rho < 179) {
      const int t = (rho * 256) / 179;
      const int w = 256 - ((t * t) >> 8);
      c = -((w * w) >> 4);
    }
    const int dd = rho - 215;
    if (dd > -51 && dd < 51) {
      const int q = 256 - ((dd * dd * 256) / 2601);
      c += (((q * q) >> 8) * 72) >> 4;
    }
    CRAT[i] = (int16_t)c;
    const int a = (v * v) >> 8;
    const int r = i < 30 ? (i * 256) / 30 : 256;
    ENV[i] = (int16_t)((r * a) >> 4);
  }

  // the noise: the height field is the sum buffer, and the damp, the crust and the grain hold the first textures
  int32_t* acc = (int32_t*)HF;
  uint8_t* n1 = RN;
  uint8_t* ka = Wt;
  uint8_t* kb = CR;
  for (int i = 0; i < CN; i++) acc[i] = 0;
  octave(acc, 32, 11, 128);
  octave(acc, 16, 12, 85);
  octave(acc, 8, 13, 43);
  equalize(n1, acc);
  for (int i = 0; i < CN; i++) acc[i] = 0;
  octave(acc, 16, 51, 190);
  octave(acc, 8, 52, 66);
  equalize(ka, acc);
  for (int i = 0; i < CN; i++) acc[i] = 0;
  octave(acc, 16, 53, 190);
  octave(acc, 8, 54, 66);
  equalize(kb, acc);
  for (int i = 0; i < CN; i++) {
    const int da = ka[i] > 128 ? ka[i] - 128 : 128 - ka[i];
    const int db = kb[i] > 128 ? kb[i] - 128 : 128 - kb[i];
    const int d = da < db ? da : db;
    int c = 255 - d * 14;
    c = c < 0 ? 0 : c;
    N1[i] = (uint16_t)(n1[i] | (c << 8));
  }
  for (int i = 0; i < CN; i++) acc[i] = 0;
  octave(acc, 16, 21, 130);
  octave(acc, 8, 22, 90);
  octave(acc, 4, 23, 36);
  equalize(N2, acc);
  for (int i = 0; i < CN; i++) acc[i] = 0;
  octave(acc, 32, 31, 150);
  octave(acc, 16, 32, 106);
  equalize(TN, acc);
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) RN[y * FRAME_W + x] = (uint8_t)(hash3(x, y, 77) & 255);
  // the mud's own slow undulation, centred on 0
  int8_t* coarse = (int8_t*)Wt;
  for (int i = 0; i < CN; i++) acc[i] = 0;
  octave(acc, 32, 41, 140);
  octave(acc, 16, 42, 116);
  for (int i = 0; i < CN; i++) coarse[i] = (int8_t)((acc[i] >> 8) - 128);
  for (int i = 0; i < CN; i++) acc[i] = 0;
  octave(acc, 8, 43, 170);
  octave(acc, 16, 44, 86);
  for (int i = 0; i < CN; i++) RLF[i] = (int16_t)((int)((uint8_t)coarse[i]) | (((acc[i] >> 8) - 128) * 256));
  // tint of each LED: 0 to 9 over most of the panel, sulfur and rust stains in the top fifth
  for (int i = 0; i < CN; i++) {
    const int v = TN[i];
    const int t = v < 225 ? (v * 10) / 225 : 10 + (((v - 225) * 6) / 31);
    TN[i] = (uint8_t)((t > 15 ? 15 : t) << 4);
  }

  // where the crust begins for each share asked for
  for (int i = 0; i < 256; i++) cntB[i] = 0;
  for (int i = 0; i < CN; i++) cntB[(3 * (N1[i] & 255) + N2[i]) >> 2]++;
  {
    int run = 0;
    for (int t = 255; t >= 0; t--) {
      cumB[t] = run;
      run += cntB[t];
    }
  }
  for (int c = 0; c < 256; c++) {
    const int want = (CN * c) / 255;
    int t = 255;
    while (t > 0 && cumB[t - 1] <= want) t--;
    THR[c] = (uint8_t)t;
  }

  // lighting: the slope to light and glint
  {
    static const int AMB[3] = {30, 30, 34}, KW[3] = {150, 132, 106}, FC[3] = {26, 32, 40};
    for (int gy = 0; gy < 48; gy++)
      for (int gx = 0; gx < 48; gx++) {
        const int px = (gx - 24) * 4;
        const int py = (gy - 24) * 4;
        const int nrm = isqrt(65536 + px * px + py * py);
        int key = (((187 * px + 130 * py + 256 * 115) / nrm + 40) * 256) / 296;
        if (key < 0) key = 0;
        int fill = (((-154 * px - 128 * py + 256 * 159) / nrm + 40) * 256) / 296;
        if (fill < 0) fill = 0;
        int d = (80 * px + 57 * py + 256 * 236) / nrm;
        d = d < 0 ? 0 : d > 256 ? 256 : d;
        const int d2 = (d * d) >> 8;
        const int d4 = (d2 * d2) >> 8;
        const int d8 = (d4 * d4) >> 8;
        const int d16 = (d8 * d8) >> 8;
        const int d32 = (d16 * d16) >> 8;
        int spec = (((d32 * d32) >> 8) * 110) >> 8;
        spec = spec > 255 ? 255 : spec;
        uint32_t L = 0;
        for (int c = 0; c < 3; c++) {
          int s = AMB[c] + ((key * KW[c]) >> 8) + ((fill * FC[c]) >> 8);
          s = s > 255 ? 255 : s;
          L |= (uint32_t)s << (8 * c);
        }
        LT[gy * 48 + gx] = L | ((uint32_t)spec << 24);
      }
  }

  // albedo: tint (16 steps) by dryness (16 steps), and the glint each dryness keeps
  {
    static const int WET[5][3] = {{94, 97, 100}, {104, 101, 96}, {112, 104, 88}, {108, 90, 74}, {98, 76, 66}};
    static const int DRY[5][3] = {{204, 206, 206}, {212, 208, 200}, {214, 208, 190}, {198, 176, 152}, {172, 140, 124}};
    static const int AT[5] = {0, 5, 9, 12, 15};
    for (int t = 0; t < 16; t++) {
      int seg = 0;
      while (seg < 3 && t >= AT[seg + 1]) seg++;
      const int f = ((t - AT[seg]) * 256) / (AT[seg + 1] - AT[seg]);
      for (int q = 0; q < 16; q++) {
        const int d = q < 5 ? 0 : ((q - 5) * (q - 5) * 255) / 100;
        const int k = q < 5 ? 140 + (((256 - 140) * q) / 5) : 256;
        for (int c = 0; c < 3; c++) {
          const int wet = WET[seg][c] + (((WET[seg + 1][c] - WET[seg][c]) * f) >> 8);
          const int dry = DRY[seg][c] + (((DRY[seg + 1][c] - DRY[seg][c]) * f) >> 8);
          ALB[(t * 16 + q) * 3 + c] = (uint8_t)(((wet + (((dry - wet) * d) >> 8)) * k) >> 8);
        }
      }
    }
    for (int a = 0; a < 256; a++) {
      const int q = a & 15;
      SW[a] = (uint8_t)(q < 5 ? 230 - q * 6 : 200 - ((q - 5) * 18));
    }
  }
}

// ---- events ----

// a bubble starts to swell at (x, y): a big one at a vent or a small one that simmers beside it
int launch(int mini, int x, int y) {
  int slot = -1;
  for (int i = 0; i < NB; i++)
    if (!bub[i].on) {
      slot = i;
      break;
    }
  if (slot < 0) return -1;
  Bub& b = bub[slot];
  const uint32_t rA = rnd32();
  const uint32_t rB = rnd32();
  b.mini = mini;
  b.x = x;
  b.y = y;
  const int fT = 205 + (int)(((rB >> 24) * 112u) >> 8);
  const int an = (int)((rB >> 16) & 255u) - 128;
  int R, lam;
  if (mini) {
    const int fR = 180 + (int)(((rA >> 24) * 152u) >> 8);
    R = (lerpQ(44, 76, bq) * fR) >> 8;
    b.Ts = (lerpQ(380000, 850000, bq) * fT) >> 8;
    b.Tcol = lerpQ(70000, 180000, bq);
    b.Tfill = lerpQ(700000, 1500000, bq);
    b.L = lerpQ(64, 88, bq);
    b.Tr = lerpQ(800000, 1500000, bq);
    lam = lerpQ(40, 64, bq);
    b.lw = (lam * lerpQ(400, 256, bq)) >> 8;
    b.Hj = 0;
    b.rj = 16;
    b.Tj0 = 0;
    b.Tju = 100000;
  } else {
    const int fR = 205 + (int)(((rA >> 24) * 102u) >> 8);
    R = (lerpQ(96, 232, bq) * fR) >> 8;
    if (R > 252) R = 252;
    R = (R * (256 - (nv - 1) * VSHR)) >> 8;  // more vents, smaller bubbles
    b.Ts = (lerpQ(900000, 3000000, bq) * fT) >> 8;
    b.Tcol = lerpQ(130000, 520000, bq);
    b.Tfill = lerpQ(1500000, 3600000, bq);
    b.L = lerpQ(180, 200, bq);
    b.Tr = lerpQ(1700000, 3300000, bq);
    lam = lerpQ(72, 136, bq);
    b.lw = (lam * lerpQ(600, 270, bq)) >> 8;
    b.Hj = lerpQ(220, 110, bq);
    b.rj = lerpQ(30, 62, bq);
    b.Tj0 = (b.Tcol * 3) >> 2;
    b.Tju = lerpQ(170000, 330000, bq);
  }
  b.R = R;
  b.kx = 256 + ((an * 38) >> 7);
  b.ky = 512 - b.kx;
  b.A = (R * 280) >> 8;
  b.Dc = (R * 225) >> 8;
  b.R0 = (R * 205) >> 8;
  b.lamK = (1024 << 12) / lam;
  b.Ar = (lam * 49) >> 8;
  int tail = b.Tcol + b.Tfill;
  if (b.Tr > tail) tail = b.Tr;
  if (b.Hj > 0 && b.Tj0 + 2 * b.Tju > tail) tail = b.Tj0 + 2 * b.Tju;
  b.end = b.Ts + tail;
  b.g = (int)(rB & 0xffffu);
  b.age = 0;
  b.on = 1;
  return slot;
}

void startVent(int v) {
  if (CR[VY[v] * FRAME_W + VX[v]] >= 150) {
    vWait[v] = 250000;
    return;
  }
  int big = 0;
  for (int i = 0; i < NB; i++)
    if (bub[i].on && !bub[i].mini) big++;
  if (big >= BIGMAX) {
    vWait[v] = 150000;
    return;
  }
  const uint32_t r = rnd32();
  const int slot = launch(0, VX[v] + (int)(((r >> 8) & 255u) % 5u) - 2, VY[v] + (int)(((r >> 16) & 255u) % 5u) - 2);
  if (slot < 0) {
    vWait[v] = 100000;
    return;
  }
  vWait[v] = bub[slot].Ts + 300000 + bub[slot].g * 14;
}

// a small bubble somewhere round an open vent
void simmer() {
  const uint32_t r = rnd32();
  const int v = (int)((r >> 29) % (uint32_t)nv);
  const int x = VX[v] + (int)((((r >> 8) & 255u) * 41u) >> 8) - 20;
  const int y = VY[v] + (int)((((r >> 16) & 255u) * 41u) >> 8) - 20;
  simWait = ((lerpQ(110000, 360000, bq) + (int)(r & 255u) * 1000) * (256 - (nv - 1) * SIMV)) >> 8;
  if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) return;
  if (CR[y * FRAME_W + x] >= 120) return;
  launch(1, x, y);
}

// the bubble has burst: throw its clots
void burst(const Bub& b) {
  const int nd = b.mini ? 0 : (sp * lerpQ(10, 6, bq) + 32) >> 6;
  for (int k = 0; k < nd; k++) {
    const uint32_t r1 = rnd32();
    const uint32_t r2 = rnd32();
    int slot = -1;
    for (int i = 0; i < ND; i++)
      if (!drp[i].on) {
        slot = i;
        break;
      }
    if (slot < 0) continue;
    Drp& d = drp[slot];
    const int ang = (int)(r1 >> 22);
    const int frac = (int)((r1 >> 8) & 255u);
    const int dmax = ((96 + ((sp * 384) >> 6)) * lerpQ(256, 205, bq)) >> 8;
    const int D = (dmax * (115 + ((frac * 141) >> 8))) >> 8;
    d.x0 = b.x * 16;
    d.y0 = b.y * 16;
    d.x1 = b.x * 16 + ((SIN[(ang + 256) & 1023] * D) >> 14);
    d.y1 = b.y * 16 + ((SIN[ang] * D) >> 14);
    d.Tf = 260000 + D * 1000;
    d.rd = (lerpQ(34, 58, bq) * (205 + (int)(((r2 >> 24) * 102u) >> 8))) >> 8;
    d.Tdf = lerpQ(900000, 2200000, bq);
    d.Trd = lerpQ(800000, 1500000, bq);
    d.age = 0;
    d.on = 1;
  }
}

// the events move on by us microseconds
void step(int us) {
  for (int v = 0; v < 8; v++) {
    if (v >= nv) continue;
    vWait[v] -= us;
    if (vWait[v] <= 0) startVent(v);
  }
  simWait -= us;
  if (simWait <= 0) simmer();
  for (int i = 0; i < NB; i++) {
    Bub& b = bub[i];
    if (!b.on) continue;
    const int prev = b.age;
    b.age += us;
    if (prev < b.Ts && b.age >= b.Ts) burst(b);
    if (b.age >= b.end) b.on = 0;
  }
  for (int i = 0; i < ND; i++) {
    Drp& d = drp[i];
    if (!d.on) continue;
    d.age += us;
    const int end = d.Tdf > d.Trd ? d.Tdf : d.Trd;
    if (d.age >= d.Tf + end) d.on = 0;
  }
}

// ---- drawing ----

// the squared edge distance over the radius, Q8, along one axis: entry k+K is LED k from the centre; kk/rsq is taken once, in Q12
void fillAxis(int* arr, int K, int frac, int rsq, int kk) {
  const int m = (kk << 12) / rsq;
  for (int k = -K; k <= K; k++) {
    const int d = k * 16 - frac;
    arr[k + K] = (d * d * m) >> 12;
  }
}

// add amp times a profile into the field, over the box of half-width K round (cx, cy), gated by the crust
void stamp(int cx, int cy, int K, const int16_t* tab, int amp) {
  if (amp > -2 && amp < 2) return;
  const int y0 = cy - K < 0 ? 0 : cy - K;
  const int y1 = cy + K > FRAME_H - 1 ? FRAME_H - 1 : cy + K;
  const int x0 = cx - K < 0 ? 0 : cx - K;
  const int x1 = cx + K > FRAME_W - 1 ? FRAME_W - 1 : cx + K;
  for (int u = 0; u < 256; u++) prof[u] = (int16_t)((amp * tab[u]) >> 12);
  for (int y = y0; y <= y1; y++) {
    const int v = uy[y - cy + K];
    if (v >= 256) continue;
    const int row = y * FRAME_W;
    const int hrow = (y + 1) * HW + 1;
    for (int x = x0; x <= x1; x++) {
      const int u = ux[x - cx + K] + v;
      if (u >= 256) continue;
      int h = prof[u];
      h = (h * (256 - CR[row + x])) >> 8;
      HF[hrow + x] = (int16_t)(HF[hrow + x] + h);
    }
  }
}

// a ring whose front is at rf (16ths of an LED) and whose train of waves trails lw behind it
void stampRing(int cx, int cy, int rf, int lw, int lamK, int amp) {
  int ro = (rf >> 4) + 1;
  if (ro > 30) ro = 30;
  int ri = ((rf - lw) >> 4) - 1;
  if (ri < 0) ri = 0;
  const int ro2 = ro * ro;
  const int ri2 = ri * ri;
  const int ilw = (256 << 12) / lw;
  for (int d = 0; d < lw; d++) RWt[d] = (int16_t)((((SIN[((d * lamK) >> 12) & 1023] * ENV[(d * ilw) >> 12]) >> 14) * amp) >> 12);
  for (int dy = -ro; dy <= ro; dy++) {
    const int y = cy + dy;
    if (y < 0 || y >= FRAME_H) continue;
    const int dy2 = dy * dy;
    const int xo = ISQ[ro2 - dy2];
    const int xi = ri2 > dy2 ? ISQ[ri2 - dy2] : -1;
    const int row = y * FRAME_W;
    const int hrow = (y + 1) * HW + 1;
    for (int dx = -xo; dx <= xo; dx++) {
      if (dx >= -xi && dx <= xi) {
        dx = xi;
        continue;
      }
      const int x = cx + dx;
      if (x < 0 || x >= FRAME_W) continue;
      const int d = rf - RT[dx * dx + dy2];
      if (d < 0 || d >= lw) continue;
      int h = RWt[d];
      h = (h * (256 - CR[row + x])) >> 8;
      HF[hrow + x] = (int16_t)(HF[hrow + x] + h);
    }
  }
}

// wet patch: the clay is dark and glossy where the damp is high; the smooth noise roughens its edge
void stampWet(int cx, int cy, int rw, int val, int sub) {
  const int K = (rw >> 4) + 4;
  const int K2 = K * K;
  const int y0 = cy - K < 0 ? 0 : cy - K;
  const int y1 = cy + K > FRAME_H - 1 ? FRAME_H - 1 : cy + K;
  for (int y = y0; y <= y1; y++) {
    const int dy = y - cy;
    const int xo = ISQ[K2 - dy * dy];
    const int x0 = cx - xo < 0 ? 0 : cx - xo;
    const int x1 = cx + xo > FRAME_W - 1 ? FRAME_W - 1 : cx + xo;
    for (int x = x0; x <= x1; x++) {
      const int dx = x - cx;
      const int r2 = dx * dx + dy * dy;
      const int i = y * FRAME_W + x;
      int w = ((rw - RT[r2] + ((N2[i] - 128) >> 1)) * val) >> 6;
      if (w > val) w = val;
      w -= sub;
      if (w <= 0) continue;
      if (Wt[i] < w) Wt[i] = (uint8_t)w;
    }
  }
}

void wetBubbles(int sub) {
  for (int i = 0; i < NB; i++) {
    const Bub& b = bub[i];
    if (!b.on) continue;
    int rw;
    if (b.age < b.Ts) {
      const int s = (b.age * 256) / b.Ts;
      const int e = (s * s) >> 8;
      rw = (b.R * (77 + ((179 * e) >> 8))) >> 8;
    } else if (b.age < b.Ts + 1000000) {
      rw = (b.R * 320) >> 8;
    } else {
      continue;
    }
    stampWet(b.x, b.y, rw, 190, sub);
  }
  for (int i = 0; i < ND; i++) {
    const Drp& d = drp[i];
    if (!d.on || d.age < d.Tf || d.age >= d.Tf + 300000) continue;
    stampWet((d.x1 + 8) >> 4, (d.y1 + 8) >> 4, ((d.rd * 384) >> 8) + 130, 255, sub);
  }
}

// the vents that are open are holes in the crust, and a burst breaks the crust round it
// hc counts frames: the vents are laid down every fourth, the bubbles and clots every second, and the damp loses a step a frame between. sub is how many steps old the damp laid down is already
void wetAll(int hc, int sub) {
  if (hc == 0)
    for (int v = 0; v < nv; v++) stampWet(VX[v], VY[v], 160, 196, sub);
  if ((hc & 1) == 0) wetBubbles(sub);
}

void addBubble(const Bub& b) {
  const int R = b.R;
  const int Ka = ((R * 290) >> 12) + 1;
  const int rsq = R * R;
  if (b.age < b.Ts) {
    const int s = (b.age * 256) / b.Ts;
    const int e = (s * s) >> 8;
    fillAxis(ux, Ka, 0, rsq, b.kx);
    fillAxis(uy, Ka, 0, rsq, b.ky);
    stamp(b.x, b.y, Ka, DOME, (b.A * e) >> 8);
    if (s > 170) {
      int d = (s - 170) * 3;
      if (d > 256) d = 256;
      const int dd = (d * d) >> 8;
      const int rq = (R * 128) >> 8;
      const int Kd = (rq >> 4) + 1;
      fillAxis(ux, Kd, 0, rq * rq, 256);
      fillAxis(uy, Kd, 0, rq * rq, 256);
      stamp(b.x, b.y, Kd, DOME, -((((b.A * 56) >> 8) * dd) >> 8));
    }
    return;
  }
  const int ta = b.age - b.Ts;
  int mm = 256;
  if (ta < b.Tcol) mm = smoothstep((ta * 256) / b.Tcol);
  if (mm < 256) {
    fillAxis(ux, Ka, 0, rsq, b.kx);
    fillAxis(uy, Ka, 0, rsq, b.ky);
    stamp(b.x, b.y, Ka, DOME, (b.A * (256 - mm)) >> 8);
  }
  int ff = 256;
  if (ta >= b.Tcol) {
    const int fr = ta - b.Tcol;
    if (fr < b.Tfill) {
      const int g = 256 - ((fr * 256) / b.Tfill);
      ff = (g * g) >> 8;
    } else {
      ff = 0;
    }
  }
  if (ff > 0) {
    const int Kc = (R >> 4) + 1;
    fillAxis(ux, Kc, 0, rsq, 256);
    fillAxis(uy, Kc, 0, rsq, 256);
    stamp(b.x, b.y, Kc, CRAT, (((b.Dc * mm) >> 8) * ff) >> 8);
  }
  const int tj = ta - b.Tj0;
  if (b.Hj > 0 && tj >= 0 && tj < 2 * b.Tju) {
    const int s = (tj * 256) / (2 * b.Tju);
    const int jp = (s * (256 - s)) >> 6;
    const int rq = b.rj;
    const int Kj = (rq >> 4) + 2;
    fillAxis(ux, Kj, 0, rq * rq, 256);
    fillAxis(uy, Kj, 0, rq * rq, 256);
    stamp(b.x, b.y, Kj, JETP, (b.Hj * jp) >> 8);
  }
  if (ta < b.Tr) {
    const int s = (ta * 256) / b.Tr;
    const int se = 256 - (((256 - s) * (256 - s)) >> 8);
    const int rf = b.R0 + ((b.L * se) >> 8);
    const int fade = ((256 - s) * (256 - s)) >> 8;
    const int ramp = s < 24 ? (s * 256) / 24 : 256;
    const int amp = (b.Ar * ((fade * ramp) >> 8)) >> 8;
    if (amp >= 2) stampRing(b.x, b.y, rf, b.lw, b.lamK, amp);
  }
}

void addDrop(const Drp& d) {
  if (d.age < d.Tf) {
    const int s = (d.age * 256) / d.Tf;
    const int cx16 = d.x0 + (((d.x1 - d.x0) * s) >> 8);
    const int cy16 = d.y0 + (((d.y1 - d.y0) * s) >> 8);
    const int arc = (s * (256 - s)) >> 6;
    const int rb = (d.rd * (256 + (arc >> 1))) >> 8;
    const int cx = (cx16 + 8) >> 4;
    const int cy = (cy16 + 8) >> 4;
    const int fx = cx16 - cx * 16;
    const int fy = cy16 - cy * 16;
    const int K = (rb >> 4) + 2;
    fillAxis(ux, K, fx, rb * rb, 256);
    fillAxis(uy, K, fy, rb * rb, 256);
    stamp(cx, cy, K, DOME, (d.rd * 512) >> 8);
    return;
  }
  const int tl = d.age - d.Tf;
  const int cx = (d.x1 + 8) >> 4;
  const int cy = (d.y1 + 8) >> 4;
  const int rc = (d.rd * 384) >> 8;
  if (tl < d.Tdf) {
    const int g = 256 - ((tl * 256) / d.Tdf);
    const int ff = (g * g) >> 8;
    const int K = (rc >> 4) + 1;
    fillAxis(ux, K, 0, rc * rc, 256);
    fillAxis(uy, K, 0, rc * rc, 256);
    stamp(cx, cy, K, CRAT, (((rc * 260) >> 8) * ff) >> 8);
  }
  if (tl < d.Trd) {
    const int s = (tl * 256) / d.Trd;
    const int se = 256 - (((256 - s) * (256 - s)) >> 8);
    const int rf = ((rc * 205) >> 8) + ((100 * se) >> 8);
    const int fade = ((256 - s) * (256 - s)) >> 8;
    const int ramp = s < 24 ? (s * 256) / 24 : 256;
    const int amp = (24 * ((fade * ramp) >> 8)) >> 8;
    if (amp >= 2) stampRing(cx, cy, rf, 72, 26214, amp);
  }
}

void setup() {
  if (!HF) {
    HF = (int16_t*)PFMem::alloc(sizeof(int32_t) * CN);  // the field takes 17 KB of it, the noise sums the rest of the 32
    Wt = (uint8_t*)PFMem::alloc(CN);
    CR = (uint8_t*)PFMem::alloc(CN);
    AI = (uint8_t*)PFMem::alloc(CN);
    Wl = (uint8_t*)PFMem::alloc(CN);
    HB = (int16_t*)PFMem::alloc(sizeof(int16_t) * HW * HH);
    N1 = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * CN);
    N2 = (uint8_t*)PFMem::alloc(CN);
    TN = (uint8_t*)PFMem::alloc(CN);
    RN = (uint8_t*)PFMem::alloc(CN);
    RLF = (int16_t*)PFMem::alloc(sizeof(int16_t) * CN);
  }
  if (!HF || !Wt || !CR || !AI || !Wl || !HB || !N1 || !N2 || !TN || !RN || !RLF) {
    HF = nullptr;
    return;
  }
  buildTables();
  for (int i = 0; i < HW * HH; i++) {
    HF[i] = 0;
    HB[i] = 0;
  }
  primed = false;
  for (int i = 0; i < CN; i++) {
    Wt[i] = 0;
    CR[i] = 0;
    AI[i] = 0;
    Wl[i] = 0;
  }
  for (int i = 0; i < NB; i++) bub[i].on = 0;
  for (int i = 0; i < ND; i++) drp[i].on = 0;
  ready = 0;
  hc = 0;
  ac = 0;
  af = 0;
  bq = 32;
  nv = 2;
  c8 = 85;
  sp = 19;
  stepAcc = 0;
  steps = 0;
  c1x = 0;
  c1y = 0x3c6ef372u;
  c2x = 0x510e527fu;
  c2y = 0x9b05688cu;
  c3x = 0x1f83d9abu;
  c3y = 0x5be0cd19u;
  for (int v = 0; v < 8; v++) vWait[v] = 100000 + (int)((rnd32() >> 12) % 1000000u);
  simWait = 200000;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kBody, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kVents, 1.0f, 8.0f, 7.0f / 48.0f);
  PFParams::apply(input, 2, &kCrust, -0.5f, 1.0f, 1.5f / 48.0f);
  PFParams::apply(input, 3, &kSpatter, 0.0f, 0.2f, 0.2f / 48.0f);
  if (!HF) return;
  int q = PFMath::ifloor((kBody + 1.0f) * 32.0f + 0.5f);
  bq = q < 0 ? 0 : q > 64 ? 64 : q;
  q = PFMath::ifloor(kVents + 0.5f);
  nv = q < 1 ? 1 : q > 8 ? 8 : q;
  q = PFMath::ifloor((kCrust + 0.5f) * 170.0f + 0.5f);
  c8 = q < 0 ? 0 : q > 255 ? 255 : q;
  q = PFMath::ifloor(kSpatter * 320.0f + 0.5f);
  sp = q < 0 ? 0 : q > 64 ? 64 : q;
  ac = lerpQ(40, 700, bq);
  af = lerpQ(260, 0, bq);

  if (!ready) {
    ready = 1;
    // eight seconds of the vents already going, with the patches they left
    // (the damp laid down at step i has lost 240 - i steps by the end, so it goes in already that much paler)
    for (int i = 0; i < 240; i++) {
      step(STEP_US);
      if ((i & 3) == 0) wetAll(0, 240 - i);
    }
  }

  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  c1x += (uint32_t)us * 30u;
  c1y += (uint32_t)us * 20u;
  c2x -= (uint32_t)us * 15u;
  c2y += (uint32_t)us * 9u;
  c3x -= (uint32_t)us * 22u;
  c3y += (uint32_t)us * 12u;
  stepAcc += us;
  while (stepAcc >= STEP_US) {
    stepAcc -= STEP_US;
    steps++;
  }
  step(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!HF || !ready) {
    PFCanvas::present();
    return;
  }
  hc = (hc + 1) & 3;
  wetAll(hc, 0);

  // the crust and the dryness: two textures drifting past each other against a threshold
  const int o1x = (int)(c1x >> 26);
  const int o1y = (int)(c1y >> 25);
  const int o2x = (int)(c2x >> 26);
  const int o2y = (int)(c2y >> 25);
  const int o3x = (int)(c3x >> 26);
  const int o3y = (int)(c3y >> 25);
  const int thr = THR[c8];
  const int nsteps = steps;
  steps = 0;
  const int bl = lerpQ(0, 100, bq);
  // an LED is painted again only when its damp moved into another step of eight or the textures moved;
  // the base height is kept in HB and each frame starts as a copy of it
  const int key[10] = {o1x, o1y, o2x, o2y, o3x, o3y, thr, ac, af, bl};
  bool same = primed;
  for (int k = 0; k < 10; k++)
    if (key[k] != lastKey[k]) {
      lastKey[k] = key[k];
      same = false;
    }
  primed = true;
  for (int y = 0; y < FRAME_H; y++) {
    const int r1 = ((y + o1y) & 127) * FRAME_W;
    const int r2 = ((y + o2y) & 127) * FRAME_W;
    const int r3 = ((y + o3y) & 127) * FRAME_W;
    const int hrow = (y + 1) * HW + 1;
    for (int xw = 0; xw < FRAME_W; xw += 4) {
      const int i0 = y * FRAME_W + xw;
      if (same) {
        uint32_t a, b;
        memcpy(&a, Wt + i0, 4);
        memcpy(&b, Wl + i0, 4);
        if ((a | b) == 0) continue;
        if ((a & 0xF8F8F8F8u) == b && nsteps < 2) {
          if (nsteps == 1) {
            a -= ((((a & 0x7F7F7F7Fu) + 0x7F7F7F7Fu) | a) & 0x80808080u) >> 7;
            memcpy(Wt + i0, &a, 4);
          }
          continue;
        }
      }
      for (int x = xw; x < xw + 4; x++) {
        const int i = y * FRAME_W + x;
        const int w = Wt[i];
        if (w != 0) Wt[i] = (uint8_t)(w > nsteps ? w - nsteps : 0);
        const int wq = w & 248;
        if (same && wq == Wl[i]) continue;
        Wl[i] = (uint8_t)wq;
        const int p1 = N1[r1 + ((x + o1x) & 63)];
        const int n2 = N2[r2 + ((x + o2x) & 63)];
        const int n = (3 * (p1 & 255) + n2) >> 2;
        const int rv = RLF[r3 + ((x + o3x) & 63)];
        if (n <= thr && wq == 0) {
          // open, dry-as-ever mud: no crust and no damp
          CR[i] = 0;
          const int rn0 = RN[i] - 128;
          int q0 = DM0 + (((n2 - 128) * bl) >> 8) + (rn0 >> 5);
          q0 = q0 < 0 ? 0 : q0 > 255 ? 255 : q0;
          AI[i] = (uint8_t)(TN[i] | (q0 >> 4));
          HB[hrow + x] = (int16_t)(((((int)(int8_t)(rv & 255)) * ac + (rv >> 8) * af) >> 8));
          continue;
        }
        int cc = n > thr ? (n - thr) * EDGE_GAIN : 0;
        cc = cc > 255 ? 255 : cc;
        const int ccp = (cc * (255 - wq)) >> 8;
        CR[i] = (uint8_t)ccp;
        const int cm = ((p1 >> 8) * ccp) >> 8;
        const int dm = (BASE0 * (255 - wq)) >> 8;
        int dry = dm + (((255 - dm) * ccp) >> 8);
        dry -= (dry * cm * 3) >> 10;
        dry += ((n2 - 128) * bl) >> 8;
        const int rn = RN[i] - 128;
        int qd = dry + (rn >> 5);
        qd = qd < 0 ? 0 : qd > 255 ? 255 : qd;
        AI[i] = (uint8_t)(TN[i] | (qd >> 4));
        const int rl = (((((int)(int8_t)(rv & 255)) * ac + (rv >> 8) * af) >> 8) * (256 - ccp)) >> 8;
        HB[hrow + x] = (int16_t)(((rn * ccp) >> 12) + ((ccp * 40) >> 8) - ((cm * 16) >> 8) + rl);
      }
    }
  }
  memcpy(HF, HB, sizeof(int16_t) * HW * HH);

  // the events
  for (int i = 0; i < NB; i++)
    if (bub[i].on) addBubble(bub[i]);
  for (int i = 0; i < ND; i++)
    if (drp[i].on) addDrop(drp[i]);

  // replicate the edge into the border
  for (int y = 0; y < FRAME_H; y++) {
    const int r = (y + 1) * HW;
    HF[r] = HF[r + 1];
    HF[r + HW - 1] = HF[r + HW - 2];
  }
  for (int x = 0; x < HW; x++) {
    HF[x] = HF[HW + x];
    HF[(HH - 1) * HW + x] = HF[(HH - 2) * HW + x];
  }

  // light it
  for (int y = 0; y < FRAME_H; y++) {
    const int hrow = (y + 1) * HW + 1;
    for (int x = 0; x < FRAME_W; x++) {
      int gx = HF[hrow + x + 1] - HF[hrow + x - 1];
      int gy = HF[hrow + x + HW] - HF[hrow + x - HW];
      gx = (gx >> 1) + 24;
      gy = (gy >> 1) + 24;
      gx = gx < 0 ? 0 : gx > 47 ? 47 : gx;
      gy = gy < 0 ? 0 : gy > 47 ? 47 : gy;
      const uint32_t L = LT[gy * 48 + gx];
      const int a = AI[y * FRAME_W + x];
      const int spc = (int)(((L >> 24) * SW[a]) >> 8);
      int r = ((ALB[a * 3] * (int)(L & 255u)) >> 7) + spc;
      int g = ((ALB[a * 3 + 1] * (int)((L >> 8) & 255u)) >> 7) + spc;
      int b = ((ALB[a * 3 + 2] * (int)((L >> 16) & 255u)) >> 7) + spc;
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace MudPot
