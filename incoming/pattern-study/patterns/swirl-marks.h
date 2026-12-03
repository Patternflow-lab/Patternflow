// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Swirl Marks
// Author:  patternflow-lab
// Lineage: The glint rule of scratch holograms, a scratch shines where its tangent is square to the eye and the lamp (William J. Beaty, hand-drawn holograms, 1995, year from memory); the surface, the marks, the pad and the drawing original, pattern round 337
// Twin:    incoming/pattern-study/patterns/swirl-marks.js (the JavaScript is the source of truth)
//
// The device's copy of Swirl Marks, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds the tables: a 1024-step sine from an integer polynomial, an
// arctangent over one octant made from it, 511 reciprocals, the octant's
// secant with square roots counted out, the glint profile and its width by
// distance, a depth curve, the flake bump, the flake cells (2048 tilts and
// levels from an integer hash) and the rainbow of a buffer arc. It takes six
// 8 KB byte planes from PFMem: the newest mark on each LED (direction, depth
// it fades to, depth shown), the mark under it (direction, depth) and a flag
// byte that also holds the wax. A LED of the picture costs one
// reciprocal read and multiply for the octant ratio, an arctangent read and
// three folds for the angle to the highlight, a secant read and multiply for
// the distance, one read of a record that holds everything that goes by
// distance, and for each of its two marks a subtraction and a compare against
// the angle where the profile ends; only a mark that lies near square pays a
// multiply and two more reads, and a LED under wax one multiply more. The
// flake is worked out once for each 2 by 2 cell, on its top left LED. Five
// 368-entry distance tables are remade only when the lamp height changes,
// which at the breathing's pace is up to nine times a second (1840 integer
// divisions each time); the 368 records are refilled each frame with
// multiplies only. The surface steps 30 times a second: new marks are 2 LED
// wide strokes stamped in half-LED steps and go on a list of at most 2048 LEDs
// that fade in, the pad wipes a disc of at most 25 by 25 LED, a wax oval of at
// most 37 by 37 LED is stamped every sixth step while it spreads, and a pass
// over the 8192 LEDs fades the depths only on the steps where a whole unit of
// depth is due, about one in five. At the start 45 s of steps, 1350, run at
// once without the fading, each mark laid down already faded to its age.
// Statics come to about 27 KB.
// The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SwirlMarks {
const char* NAME = "Swirl Marks";
const char* const KNOB_LABELS[4] = {"Finish", "Wear", "Lamp", "Pad"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = FRAME_W * FRAME_H;
constexpr int32_t STEP_US = 33333;
constexpr int PRIME = 1350;      // steps laid down at the start, 45 s
constexpr int32_t DEC16 = 12371; // depth lost a step, Q16: 255 in 45 s
constexpr int FADE = 20;         // depth gained a step while a new mark fades in
constexpr int32_t PAD_SPEED = 5461;
constexpr int PAD_WOB = 1365;
constexpr int NR = 368;          // distance tables, half LED (the farthest LED is under 362)
constexpr int FMAX = 2048;       // LEDs fading in at once, at most

// knobs, opening where the Lab opens them
float finish = 0.0f;
float wear = 2.0f;
float lamp = 0.0f;
float pad = 0.06f;

int16_t SIN[1024];
int16_t ATAN[257];
int32_t RECIP[512];
int16_t SEC[257];
uint8_t PROF[128];
uint8_t KR[NR];
uint8_t SC[256];
uint8_t KL[NR], EM[NR];  // the profile's width for this lamp height, and the angle from square past which it is zero
uint16_t FP[129];
uint8_t FO[2048];
int8_t FS[2048];
uint8_t HT[768];
int16_t ENV[NR], FEN[NR], HIL[NR], SHE[NR];
int lastL = -1;
// what a LED needs at one distance, in one place
struct RT {
  int32_t pr, pg, pb;
  int16_t env, fen;
  uint8_t kr, em;
};
RT RTAB[NR];
int FV[32];
// midnight blue, black cherry, bottle green, aubergine
const int PAL[12] = {14, 28, 92, 90, 10, 36, 10, 72, 46, 58, 18, 84};
const uint32_t HK[8] = {23, 17, 19, 29, 13, 31, 26, 15};  // the buffer centres' clocks
constexpr int32_t SX = 129024, SY = 204800;               // the turned finish's centre, (31.5, 50) in Q12

// the planes, from PFMem
uint8_t* dirB = nullptr;
uint8_t* tgtB = nullptr;
uint8_t* strB = nullptr;
uint8_t* dir1B = nullptr;
uint8_t* str1B = nullptr;
uint8_t* flB = nullptr;  // bit 0 the newest is a buffer arc, bit 1 the one under it is, bit 2 fading in, bits 3..7 the wax haze
uint16_t fadeL[FMAX];
int nfade = 0;

bool primed = false;
int fq = 0, wq = 512, lq = 0, pq = 15;
int32_t cov = 0, acc = 0, burst = 0, dacc = 0;
int fast = 0;
int32_t sacc = 0;
int padOn = 0, padWait = 0, padB = 0, padW = 0, padC = 0, padN = 0, padR8 = 768;
int32_t padX = 0, padY = 0;
int grain = 0;
int32_t hcx[4] = {0, 0, 0, 0}, hcy[4] = {0, 0, 0, 0};
uint32_t oG = 0x2c000000u, oGw = 0x5a3c0000u;
uint32_t hc[8] = {0x0u, 0x40000000u, 0x9e000000u, 0x31000000u, 0x5d000000u, 0xc7000000u, 0xe2000000u, 0x77000000u};
uint32_t oPx1 = 0x18000000u, oPx2 = 0x7a000000u, oPy1 = 0x00000000u, oPy2 = 0xb3000000u, oPx3 = 0x50000000u, oPy3 = 0xe0000000u;
uint32_t oLh = 0, oC = 0, oGr = 0x6e000000u, oGa = 0x9c000000u;
uint32_t oT = 0, oV = 0x88000000u, oZx = 0x40000000u, oZy = 0xa0000000u, oX = 0x30000000u;
int32_t zx = 0, zy = 0;
int split = 5461;
int wxK = 0, wxWait = 0, wxT = 0, wxA = 0, wxC = 0, wxS = 0;
int32_t wxX = 0, wxY = 0, wxIA = 0, wxIB = 0;
int hzc = 0;
int GR = 226, GG = 234, GB = 255;

inline uint32_t rnd32() { return esp_random(); }

// the angle of (dx, dy) in 4096 steps a turn, |dx| and |dy| under 512
inline int ang(int dx, int dy) {
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const int mx = ax >= ay ? ax : ay, mn = ax >= ay ? ay : ax;
  int a = ATAN[(mn * RECIP[mx]) >> 8];
  if (ay > ax) a = 1024 - a;
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = -a;
  return a & 4095;
}

// one dab of a mark at (X, Y) in Q12: two LEDs across the stroke
inline void put(int32_t X, int32_t Y, int d8, int s, int holo, bool inst) {
  const bool flat = d8 < 64 || d8 >= 192;
  const int x0 = flat ? (int)(X >> 12) : (int)((X - 2048) >> 12);
  const int y0 = flat ? (int)((Y - 2048) >> 12) : (int)(Y >> 12);
  for (int j = 0; j < 2; j++) {
    const int x = flat ? x0 : x0 + j, y = flat ? y0 + j : y0;
    if (y < 0 || y >= FRAME_H || x < 0 || x >= FRAME_W) continue;
    const int p = y * FRAME_W + x;
    const int e = ((dirB[p] - d8 + 128) & 255) - 128;
    if (e > 10 || e < -10) {
      // a crossing: the mark that was on top goes under, the one under it is lost
      if (tgtB[p]) {
        dir1B[p] = dirB[p];
        str1B[p] = strB[p];
        flB[p] = (uint8_t)((flB[p] & 0xfd) | ((flB[p] & 1) << 1));
      }
      strB[p] = 0;
    }
    dirB[p] = (uint8_t)d8;
    tgtB[p] = (uint8_t)s;
    flB[p] = (uint8_t)((flB[p] & 0xfe) | holo);
    if (inst || strB[p] > s) {
      strB[p] = (uint8_t)s;
    } else if (strB[p] < s && !(flB[p] & 4)) {
      // fading in: on the list until it gets there
      if (nfade < FMAX) {
        fadeL[nfade++] = (uint16_t)p;
        flB[p] |= 4;
      } else {
        strB[p] = (uint8_t)s;
      }
    }
  }
}

// a stroke of n half-LED steps from (X, Y), heading h (65536 a turn) turning dh a step
inline void stroke(int32_t X, int32_t Y, int h, int dh, int n, int s, int holo, bool inst) {
  for (int k = 0; k < n; k++) {
    const int a = h >> 6;
    put(X, Y, (h & 32767) >> 7, s, holo, inst);
    X += SIN[(a + 256) & 1023] >> 3;
    Y += SIN[a] >> 3;
    h = (h + dh) & 65535;
  }
}

// an arc about (cx, cy) of radius rho8 (Q8 LED), starting at angle al, at most a full turn
inline int arc(int32_t cx, int32_t cy, int rho8, int al, int n, int s, int holo, bool inst) {
  const int dh = (5215 * 256 + (rho8 >> 1)) / rho8;
  const int most = 65536 / dh;
  if (n > most) n = most;
  const int a = al >> 6;
  stroke(cx + ((SIN[(a + 256) & 1023] * rho8) >> 10), cy + ((SIN[a] * rho8) >> 10), (al + 16384) & 65535, dh, n, s, holo, inst);
  return n;
}

// a new mark of the finish the knob asks for; age is how many steps ago it was made. Returns its half-LED steps.
inline int addMark(int age) {
  const uint32_t rm = rnd32();
  const uint32_t rs = rnd32();
  const uint32_t ra = rnd32();
  const uint32_t rb = rnd32();
  const uint32_t rc = rnd32();
  const uint32_t rd = rnd32();
  int mode = fq >> 8;
  const int frac = fq & 255;
  if (frac && (int)(rm >> 24) < frac) mode++;
  int s = 150 + (((int)(rs >> 24) * 105) >> 8);
  const bool inst = age > 0;
  if (inst) {
    s -= (int)((DEC16 * age) >> 16);
    if (s < 0) s = 0;
  }
  // a quarter of the marks fall in the patch being worked, which wanders
  const bool inZ = (rm & 255) < 64;
  const int32_t rx = inZ ? zx + ((((int32_t)(ra >> 16) - 32768) * 28) >> 4) : (((int32_t)(ra >> 16) * 72) >> 4) - 16384;
  const int32_t ry = inZ ? zy + ((((int32_t)(rb >> 16) - 32768) * 40) >> 4) : (((int32_t)(rb >> 16) * 136) >> 4) - 16384;
  if (mode == 0) {
    // wash: a short line, a little bent, any way at all
    const int n = 16 + (((int)(rd >> 24) * 32) >> 8);
    stroke(rx, ry, (int)(rc >> 16), (int)((rd >> 16) & 255) - 128, n, s, 0, inst);
    return n;
  }
  if (mode == 1) {
    // buffer: an arc about one of four drifting centres, a little off it
    const int k = (int)(ra >> 30);
    const int32_t cx = hcx[k] + (((int)((ra >> 16) & 255) - 128) << 4);
    const int32_t cy = hcy[k] + (((int)((ra >> 8) & 255) - 128) << 4);
    const int rho8 = 1536 + (int)(((rb >> 16) * 7680u) >> 16);
    return arc(cx, cy, rho8, (int)(rc >> 16), 24 + (((int)(rd >> 24) * 56) >> 8), s, 1, inst);
  }
  if (mode == 2) {
    // turned: an arc about the one fixed centre, radii spread evenly over the area
    const uint32_t u = (ra >> 16) > (rb >> 16) ? (ra >> 16) : (rb >> 16);
    const int rho8 = 512 + (int)((u * 18944u) >> 16);
    return arc(SX, SY, rho8, (int)(rc >> 16), 20 + (((int)(rd >> 24) * 60) >> 8), s, 0, inst);
  }
  // brushed: long lines along the grain; crosshatch: shorter lines at 30 degrees either side of it
  int h = grain + (((int)((rc >> 16) & 255) - 128) << 1);
  int n;
  if (mode == 3) {
    n = 40 + (((int)(rd >> 24) * 100) >> 8);
  } else {
    h += (rc >> 31) ? split : -split;
    n = 16 + (((int)(rd >> 24) * 40) >> 8);
  }
  h &= 65535;
  const int a = h >> 6;
  stroke(rx - ((SIN[(a + 256) & 1023] * n) >> 4), ry - ((SIN[a] * n) >> 4), h, 0, n, s, 0, inst);
  return n;
}

inline int padWaitSteps() {
  const int q = 256 - pq;
  const int tw = ((900 * q * q) >> 16) + 45;
  return (tw * (128 + (int)(rnd32() >> 24))) >> 8;
}

inline void padStart() {
  const uint32_t ra = rnd32();
  const uint32_t rb = rnd32();
  const uint32_t rc = rnd32();
  padR8 = 768 + ((2304 * pq) >> 8);
  const int32_t m = (padR8 << 4) + 4096;
  const int side = (int)(ra >> 30);
  const int32_t along = (int32_t)(ra & 65535);
  int32_t x, y;
  if (side < 2) {
    x = side ? (FRAME_W << 12) + m : -m;
    y = (along * FRAME_H) >> 4;
  } else {
    y = side == 3 ? (FRAME_H << 12) + m : -m;
    x = (along * FRAME_W) >> 4;
  }
  const int tx = 8 + (int)(((rb >> 16) * 48u) >> 16), ty = 16 + (int)(((rb & 65535) * 96u) >> 16);
  padB = ang(tx - (int)(x >> 12), ty - (int)(y >> 12)) << 4;
  padC = ((int)(rc >> 24) - 128) >> 1;
  padW = (int)(rc & 65535);
  padX = x;
  padY = y;
  padN = 0;
  padOn = 1;
}

// the pad wipes a soft disc: full in the inner half of its area, fading to nothing at the rim
inline void wipe() {
  const int32_t R8 = padR8, X8 = padX >> 4, Y8 = padY >> 4, RR = R8 * R8, R2s = RR >> 4;
  int x0 = (int)((X8 - R8) >> 8) - 1, x1 = (int)((X8 + R8) >> 8) + 1;
  int y0 = (int)((Y8 - R8) >> 8) - 1, y1 = (int)((Y8 + R8) >> 8) + 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  for (int y = y0; y <= y1; y++) {
    const int32_t dy = (y << 8) + 128 - Y8;
    for (int x = x0; x <= x1; x++) {
      const int32_t dx = (x << 8) + 128 - X8, d2 = dx * dx + dy * dy;
      if (d2 >= RR) continue;
      const int q = (int)(((d2 >> 4) << 8) / R2s);
      if (q >= 256) continue;
      const int c = q < 100 ? 256 : ((256 - q) * 256) / 156;
      const int p = y * FRAME_W + x;
      tgtB[p] = (uint8_t)((tgtB[p] * (256 - c)) >> 8);
      strB[p] = (uint8_t)((strB[p] * (256 - c)) >> 8);
      str1B[p] = (uint8_t)((str1B[p] * (256 - c)) >> 8);
      flB[p] = (uint8_t)((flB[p] & 7) | ((((flB[p] >> 3) * (256 - c)) >> 8) << 3));
    }
  }
}

// wax: a soft oval of haze spreads over 3 s every 6 to 24 s, and stays till the pad buffs it off or it dries in 35 s
inline void waxStep() {
  if (!wxK) {
    if (--wxWait > 0) return;
    const uint32_t ra = rnd32();
    const uint32_t rb = rnd32();
    wxX = 1536 + (int32_t)(((ra >> 16) * 13312u) >> 16);
    wxY = 2560 + (int32_t)(((ra & 65535) * 27648u) >> 16);
    const int o = (int)(rb >> 24) << 2, A = 8 + (((int)((rb >> 16) & 255) * 10) >> 8), B = 5 + (((int)((rb >> 8) & 255) * 6) >> 8);
    wxC = SIN[(o + 256) & 1023];
    wxS = SIN[o];
    wxA = A;
    wxIA = 65536 / (A * A);
    wxIB = 65536 / (B * B);
    wxK = 16;
    wxT = 0;
  }
  if (++wxT < 6) return;
  wxT = 0;
  const int k = 17 - wxK;
  const int32_t X8 = wxX, Y8 = wxY;
  int x0 = (int)(X8 >> 8) - wxA - 1, x1 = (int)(X8 >> 8) + wxA + 1, y0 = (int)(Y8 >> 8) - wxA - 1, y1 = (int)(Y8 >> 8) + wxA + 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  for (int y = y0; y <= y1; y++) {
    const int32_t dy = (y << 8) + 128 - Y8;
    for (int x = x0; x <= x1; x++) {
      const int32_t dx = (x << 8) + 128 - X8;
      const int32_t u = (dx * wxC + dy * wxS) >> 14, v = (dy * wxC - dx * wxS) >> 14;
      const int32_t q = ((((u * u) >> 8) * wxIA) >> 16) + ((((v * v) >> 8) * wxIB) >> 16);
      if (q >= 256) continue;
      const int h = (((31 * (256 - q) * (256 - q)) >> 16) * k) >> 4, p = y * FRAME_W + x;
      if (h > (flB[p] >> 3)) flB[p] = (uint8_t)((flB[p] & 7) | (h << 3));
    }
  }
  if (--wxK == 0) wxWait = 180 + (((int)(rnd32() >> 24) * 540) >> 8);
}

inline void padStep() {
  if (!padOn) {
    padWait--;
    if (padWait <= 0) padStart();
    return;
  }
  wipe();
  padW = (padW + PAD_WOB) & 65535;
  padB = (padB + padC) & 65535;
  const int h = (padB + ((SIN[padW >> 6] * 2000) >> 14)) & 65535;
  const int a = h >> 6;
  padX += (SIN[(a + 256) & 1023] * PAD_SPEED) >> 14;
  padY += (SIN[a] * PAD_SPEED) >> 14;
  padN++;
  const int32_t m = (padR8 << 4) + 8192;
  const bool out = padX < -m || padX > (FRAME_W << 12) + m || padY < -m || padY > (FRAME_H << 12) + m;
  if ((out && padN > 10) || padN > 400) {
    padOn = 0;
    padWait = padWaitSteps();
  }
}

// the clocks the marks read: the grain and the buffer centres
inline void tickMarks(uint32_t us) {
  oG += us * 4u;
  oGw += us * 50u;
  for (int k = 0; k < 8; k++) hc[k] += us * HK[k];
  grain = ((int)(oG >> 16) + ((SIN[oGw >> 22] * 4000) >> 14)) & 65535;
  oZx += us * 27u;
  oX += us * 71u;
  split = 5461 + ((SIN[oX >> 22] * 1820) >> 14);
  oZy += us * 39u;
  zx = 131072 + SIN[oZx >> 22] * 6;
  zy = 262144 + SIN[oZy >> 22] * 13;
  for (int k = 0; k < 4; k++) {
    hcx[k] = 131072 + ((SIN[hc[2 * k] >> 22] * 22) >> 2);
    hcy[k] = 262144 + ((SIN[hc[2 * k + 1] >> 22] * 46) >> 2);
  }
}

inline void step(int age) {
  acc += cov;
  if (burst > 0) {
    int32_t b = (burst >> 4) + 65536;
    if (b > burst) b = burst;
    acc += b;
    burst -= b;
  }
  while (acc > 0) acc -= addMark(age) << 15;
  padStep();
  waxStep();
}

// new marks fade in; on the steps where a whole unit of depth is due (about one in five) depth fades, and on one in seven of those the wax dries a little
inline void settle() {
  int w = 0;
  for (int i = 0; i < nfade; i++) {
    const int p = fadeL[i], t = tgtB[p], s = strB[p] + FADE;
    if (s >= t) {
      strB[p] = (uint8_t)t;
      flB[p] &= 0xfb;
    } else {
      strB[p] = (uint8_t)s;
      fadeL[w++] = (uint16_t)p;
    }
  }
  nfade = w;
  dacc += fast > 0 ? DEC16 * 4 : DEC16;
  if (fast > 0) fast--;
  const int d = dacc >> 16;
  dacc &= 65535;
  if (!d) return;
  const bool dry = ++hzc >= 7;
  if (dry) hzc = 0;
  for (int p = 0; p < N; p++) {
    int t = tgtB[p] - d;
    if (t < 0) t = 0;
    tgtB[p] = (uint8_t)t;
    if (strB[p] > t) strB[p] = (uint8_t)t;
    const int u = str1B[p] - d;
    str1B[p] = (uint8_t)(u < 0 ? 0 : u);
    if (dry && flB[p] >= 8) flB[p] -= 8;
  }
}

// 45 s of marks and passes laid down at once, each mark as faded as its age
inline void prime() {
  const uint32_t back = (uint32_t)PRIME * (uint32_t)STEP_US;
  oG -= back * 4u;
  oGw -= back * 50u;
  for (int k = 0; k < 8; k++) hc[k] -= back * HK[k];
  oZx -= back * 27u;
  oX -= back * 71u;
  oZy -= back * 39u;
  const int w = padWaitSteps();
  padWait = (w * (int)(rnd32() >> 24)) >> 8;
  for (int k = 0; k < PRIME; k++) {
    tickMarks((uint32_t)STEP_US);
    step(PRIME - k);
  }
}

// coverage a step in Q16 LED: 20 x 3^Wear LED a second
inline int32_t coverage(int w) {
  int32_t c = 5120;
  for (int j = 0; j < (w >> 6); j++) c = (c * 1348) >> 10;
  c += ((((c * 1348) >> 10) - c) * (w & 63)) >> 6;
  return (c << 8) / 30;
}

void setup() {
  // sine in Q14 from an integer Taylor polynomial on the first quarter
  for (int i = 0; i <= 256; i++) {
    const int x = (i * 25736) >> 8;
    const int x2 = (x * x) >> 14;
    int t = x, s = x;
    for (int k = 2; k <= 8; k += 2) {
      t = -(((t * x2) >> 14) / (k * (k + 1)));
      s += t;
    }
    s = s > 16384 ? 16384 : s < 0 ? 0 : s;
    SIN[i] = (int16_t)s;
    SIN[512 - i] = (int16_t)s;
    SIN[(512 + i) & 1023] = (int16_t)-s;
    SIN[(1024 - i) & 1023] = (int16_t)-s;
  }
  // arctangent of t/256 in 4096 steps a turn, from the tangent of the sine table
  {
    int32_t TQ[129];
    for (int a = 0; a <= 128; a++) TQ[a] = (SIN[a] * 65536) / SIN[256 - a];
    int a = 0;
    for (int t = 0; t <= 256; t++) {
      const int32_t v = t << 8;
      while (a < 127 && TQ[a + 1] <= v) a++;
      const int32_t span = TQ[a + 1] - TQ[a];
      ATAN[t] = (int16_t)(a * 4 + ((v - TQ[a]) * 8 + span) / (2 * span));
    }
  }
  RECIP[0] = 0;
  for (int m = 1; m < 512; m++) RECIP[m] = 65536 / m;
  {
    int32_t r = 4096;
    for (int t = 0; t <= 256; t++) {
      const int32_t n = (65536 + t * t) * 256;
      while ((r + 1) * (r + 1) <= n) r++;
      SEC[t] = (int16_t)r;
    }
  }
  for (int u = 0; u < 128; u++) {
    const int c = (16384 - u * u) >> 6;
    PROF[u] = (uint8_t)((c * c * 255) >> 16);
  }
  for (int r = 0; r < NR; r++) {
    const int k = (2048 * r + 163) / 326;
    KR[r] = (uint8_t)(k < 51 ? 51 : k > 102 ? 102 : k);
  }
  for (int v = 0; v < 256; v++) SC[v] = (uint8_t)(255 - (((255 - v) * (255 - v)) >> 8));
  for (int a = 0; a <= 128; a++) {
    const int c = a >= 22 ? 0 : ((484 - a * a) * 256) / 484;
    FP[a] = (uint16_t)((c * c) >> 8);
  }
  for (int b = 0; b < 2048; b++) {
    uint32_t h = (uint32_t)(b + 1) * 0x9e3779b1u;
    h ^= h >> 15;
    h *= 0x85ebca77u;
    h ^= h >> 13;
    FO[b] = (uint8_t)(h & 255);
    FS[b] = (int8_t)(((((h >> 8) & 255) * 45) >> 8) - 22);
  }
  for (int k = 0; k < 256; k++) {
    const int p = (k * 1280) >> 8;
    const int seg = p >> 8, f = p & 255;
    int r, g, b;
    if (seg == 0) { r = 255; g = f; b = 0; }
    else if (seg == 1) { r = 255 - f; g = 255; b = 0; }
    else if (seg == 2) { r = 0; g = 255; b = f; }
    else if (seg == 3) { r = 0; g = 255 - f; b = 255; }
    else { r = f >> 1; g = 0; b = 255; }
    HT[k * 3] = (uint8_t)((765 + r) >> 2);
    HT[k * 3 + 1] = (uint8_t)((765 + g) >> 2);
    HT[k * 3 + 2] = (uint8_t)((765 + b) >> 2);
  }
  dirB = (uint8_t*)PFMem::alloc(N);
  tgtB = (uint8_t*)PFMem::alloc(N);
  strB = (uint8_t*)PFMem::alloc(N);
  dir1B = (uint8_t*)PFMem::alloc(N);
  str1B = (uint8_t*)PFMem::alloc(N);
  flB = (uint8_t*)PFMem::alloc(N);
  for (int p = 0; p < N; p++) {
    dirB[p] = 0;
    tgtB[p] = 0;
    strB[p] = 0;
    dir1B[p] = 0;
    str1B[p] = 0;
    flB[p] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &finish, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &wear, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lamp, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &pad, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!dirB) return;
  const float fi = finish < 0.0f ? 0.0f : finish > 4.0f ? 4.0f : finish;
  const float we = wear < 0.0f ? 0.0f : wear > 4.0f ? 4.0f : wear;
  const float la = lamp < 0.0f ? 0.0f : lamp > 1.0f ? 1.0f : lamp;
  const float pa = pad < 0.0f ? 0.0f : pad > 1.0f ? 1.0f : pad;
  const int nfq = (int)(fi * 256.0f), nwq = (int)(we * 256.0f), npq = (int)(pa * 256.0f);
  lq = (int)(la * 256.0f);
  const int32_t ncov = coverage(nwq);
  if (primed) {
    // a turned knob: a burst of the new marks, the old ones fading four times as fast for 5 s
    if (nfq != fq || nwq > wq) {
      burst = ncov * 240;
      fast = 150;
    }
    if (npq > pq && !padOn) padWait = 1;
  }
  fq = nfq;
  wq = nwq;
  pq = npq;
  cov = ncov;
  if (!primed) {
    primed = true;
    prime();
  }

  int32_t usi = (int32_t)(dt * 1000000.0f + 0.5f);
  usi = usi < 0 ? 0 : usi > 100000 ? 100000 : usi;
  const uint32_t us = (uint32_t)usi;
  tickMarks(us);
  oPx1 += us * 116u;
  oPx2 += us * 313u;
  oPy1 += us * 81u;
  oPy2 += us * 223u;
  oPx3 += us * 20u;
  oPy3 += us * 17u;
  oLh += us * 60u;
  oC += us * 14u;
  oGr += us * 53u;
  oGa += us * 37u;
  oT += us * 43u;
  oV += us * 38u;
  sacc += usi;
  while (sacc >= STEP_US) {
    sacc -= STEP_US;
    step(0);
    settle();
  }
}

// one mark's glint added to the colour: the profile across the angle from square, the depth curve, the falloff
inline void glint(int32_t& R, int32_t& G, int32_t& B, int e, int s, int kr, int env, bool holo) {
  const int u = ((e < 0 ? -e : e) * kr) >> 4;
  const int32_t g = (((PROF[u] * SC[s]) >> 8) * env) >> 6;
  if (holo) {
    const int k = (((e * kr) >> 4) + 128) * 3;
    R += HT[k] * g;
    G += HT[k + 1] * g;
    B += HT[k + 2] * g;
  } else {
    R += GR * g;
    G += GG * g;
    B += GB * g;
  }
}

// one row of the picture; on even rows the flake cells take their light from their top left LED
template <bool EVEN>
inline void row(int y, int px, int py, int gx, int gy, int pr, int pg, int pb, int LR, int LG, int LB) {
  const int dy = (y << 2) + 2 - py, ay = dy < 0 ? -dy : dy;
  const int rowShade = 150 + (((y - 64) * gy - 32 * gx) >> 6);
  const int rowp = y * FRAME_W;
  const int brow = (y >> 1) << 5;
  for (int x = 0; x < FRAME_W; x++) {
    const int dx = (x << 2) + 2 - px, ax = dx < 0 ? -dx : dx;
    const int mx = ax >= ay ? ax : ay, mn = ax >= ay ? ay : ax;
    const int t = (mn * RECIP[mx]) >> 8;
    int a = ATAN[t];
    if (ay > ax) a = 1024 - a;
    if (dx < 0) a = 2048 - a;
    if (dy < 0) a = -a;
    const int phi = (a & 2047) >> 3;
    const RT& q = RTAB[(mx * SEC[t]) >> 13];

    if (EVEN && !(x & 1)) {
      const int b = brow + (x >> 1);
      const int ef = ((phi - FO[b] + 128) & 255) - 128;
      FV[x >> 1] = FS[b] + ((FP[ef < 0 ? -ef : ef] * q.fen) >> 8);
    }
    const int shade = rowShade + ((x * gx) >> 6) + FV[x >> 1];
    int32_t R = pr * shade + q.pr, G = pg * shade + q.pg, B = pb * shade + q.pb;
    const int p = rowp + x, fp = flB[p];
    if (fp >= 8) {
      // the wax, lit like the flake
      const int hz = ((fp >> 3) * (q.fen - 24)) >> 6;
      R += LR * hz;
      G += LG * hz;
      B += LB * hz;
    }

    // each of the two marks glints by how near square it lies to the line from the highlight
    // (em is where the profile runs out, so a mark past it is skipped before any multiply)
    const int em = q.em;
    const int s0 = strB[p];
    if (s0) {
      const int e = ((phi - dirB[p]) & 255) - 128;
      if (e < em && e > -em) glint(R, G, B, e, s0, q.kr, q.env, fp & 1);
    }
    const int s1 = str1B[p];
    if (s1) {
      const int e = ((phi - dir1B[p]) & 255) - 128;
      if (e < em && e > -em) glint(R, G, B, e, s1, q.kr, q.env, fp & 2);
    }
    R >>= 8;
    G >>= 8;
    B >>= 8;
    PFCanvas::setPixel(x, y, (uint8_t)(R > 255 ? 255 : R), (uint8_t)(G > 255 ? 255 : G), (uint8_t)(B > 255 ? 255 : B));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    PFCanvas::present();
    return;
  }

  // the paint, always drifting from one colour to the next
  const int ci = (int)(oC >> 30), cn = (ci + 1) & 3;
  const int f = (int)((oC >> 22) & 255);
  const int V = 256 + ((SIN[oV >> 22] * 100) >> 14);
  const int pr = ((PAL[ci * 3] + (((PAL[cn * 3] - PAL[ci * 3]) * f) >> 8)) * V) >> 8;
  const int pg = ((PAL[ci * 3 + 1] + (((PAL[cn * 3 + 1] - PAL[ci * 3 + 1]) * f) >> 8)) * V) >> 8;
  const int pb = ((PAL[ci * 3 + 2] + (((PAL[cn * 3 + 2] - PAL[ci * 3 + 2]) * f) >> 8)) * V) >> 8;
  // the lamp's colour, tungsten to daylight, and the glints a little cooler than it
  const int tq = SIN[oT >> 22] >> 6;
  const int LR = tq >= 0 ? 246 + ((9 * tq) >> 8) : 246 + ((46 * tq) >> 8);
  const int LG = tq >= 0 ? 242 - ((28 * tq) >> 8) : 242 + ((20 * tq) >> 8);
  const int LB = tq >= 0 ? 236 - ((70 * tq) >> 8) : 236 - ((19 * tq) >> 8);
  GR = LR - 20;
  GG = LG - 8;
  GB = LB + 19 > 255 ? 255 : LB + 19;
  const int ga = (int)(oGr >> 22);
  const int gA = 28 + ((SIN[oGa >> 22] * 14) >> 14);
  const int gx = (SIN[(ga + 256) & 1023] * gA) >> 14, gy = (SIN[ga] * gA) >> 14;

  // the lamp's reflection in quarter LED, and its height 0..256 breathing a little
  const int px = 128 + ((SIN[oPx1 >> 22] * 60 + SIN[oPx2 >> 22] * 20 + SIN[oPx3 >> 22] * 36) >> 14);
  const int py = 256 + ((SIN[oPy1 >> 22] * 130 + SIN[oPy2 >> 22] * 40 + SIN[oPy3 >> 22] * 60) >> 14);
  int L = lq + ((SIN[oLh >> 22] * (36 + ((lq * 64) >> 8))) >> 14);
  L = L < 0 ? 0 : L > 256 ? 512 - L : L;
  // by distance: the glint falloff, the flake falloff, the highlight and the sheen, remade when the height moves
  if (L != lastL) {
    lastL = L;
    const int32_t Rh = 40 + ((140 * L) >> 8), Rh2 = Rh * Rh;
    const int32_t sg = 6 + ((44 * L) >> 8), sg2 = sg * sg;
    const int32_t Rs = 44 + ((76 * L) >> 8), Rs2 = Rs * Rs;
    const int32_t Rf = 28 + ((40 * L) >> 8), Rf2 = Rf * Rf;
    const int32_t peak = 236 - ((120 * L) >> 8), eg = 256 - ((56 * L) >> 8), kw = 256 - ((64 * L) >> 8);
    for (int r = 0; r < NR; r++) {
      const int32_t r2 = r * r;
      ENV[r] = (int16_t)((((Rh2 << 8) / (Rh2 + r2)) * eg) >> 8);
      KL[r] = (uint8_t)((KR[r] * kw) >> 8);
      EM[r] = (uint8_t)((2048 + KL[r] - 1) / KL[r]);
      const int32_t l = (sg2 << 8) / (sg2 + r2);
      HIL[r] = (int16_t)((peak * l * l) >> 16);
      SHE[r] = (int16_t)((110 * ((Rs2 << 8) / (Rs2 + r2))) >> 8);
      FEN[r] = (int16_t)(40 + ((130 * ((Rf2 << 8) / (Rf2 + r2))) >> 8));
    }
  }
  // the sheen in the paint and the highlight in the lamp's warm white, gathered with the rest by distance
  for (int r = 0; r < NR; r++) {
    RT& q = RTAB[r];
    q.pr = pr * SHE[r] + LR * HIL[r];
    q.pg = pg * SHE[r] + LG * HIL[r];
    q.pb = pb * SHE[r] + LB * HIL[r];
    q.env = ENV[r];
    q.fen = FEN[r];
    q.kr = KL[r];
    q.em = EM[r];
  }

  for (int y = 0; y < FRAME_H; y++) {
    if (y & 1) row<false>(y, px, py, gx, gy, pr, pg, pb, LR, LG, LB);
    else row<true>(y, px, py, gx, gy, pr, pg, pb, LR, LG, LB);
  }
  PFCanvas::present();
}
}  // namespace SwirlMarks
