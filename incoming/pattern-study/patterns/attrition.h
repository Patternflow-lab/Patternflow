// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Attrition
// Author:  patternflow-lab
// Lineage: original, pattern round 445; corners knocked off one chip at a time as in Smoothing a rock by chipping (P. L. Krapivsky and S. Redner, 2007), and stones that get smaller and rounder downstream (Sternberg's law, 1875)
// Twin:    incoming/pattern-study/patterns/attrition.js (the JavaScript is the source of truth)
//
// The device's copy of Attrition, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A stone is 64 radii; the radii of the 40 stones the river can hold
// and a table of their reciprocals are 20 KB, the dome a stone is shaded as
// is two tables of 65 by 65 bytes, and the frame is 24 KB, all allocated
// once in setup(). A step moves each stone with a few multiplies, grinds its
// 64 radii every eighth step, and for each pair close enough to touch reads
// both stones' 64 radii against a cosine to find how far each reaches toward
// the other; a knock cuts up to five chips, each one more pass over 64 radii.
// A split, a few a minute, clips the stone's 64-sided outline and casts 64
// rays against the half it keeps. A frame paints every other row, the even
// rows on one frame and the odd on the next, since a stone moves about a
// twentieth of an LED a frame: the water bed with two multiplies an LED from
// a sine and a cosine of each row and column, then for each LED under a
// stone an arctangent from a table, one radius between two, the dome's light
// from its table and the stone's bands. The flakes are drawn over that every
// frame, and the LEDs they covered are put back before the next one. The
// first frame runs the river for 3600 steps first, a minute of it, so the
// panel opens on stones already worn on the way down. setup() builds the
// sine, square-root, dome and highlight tables; no libm call runs after it,
// and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Attrition {
const char* NAME = "Attrition";
const char* const KNOB_LABELS[4] = {"Chips", "Stone", "Breaks", "Crowd"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int K = 64;            // radii a stone, one every 1024 65536ths of a turn
constexpr int MAXS = 40;
constexpr int MAXF = 64;
constexpr int32_t PRE = 3600;  // steps the river runs before the first frame
constexpr int32_t MINR = 160;  // the smallest radius a chip leaves, 256ths of an LED
constexpr int32_t E = 70;      // what is left of the closing speed after a knock, out of 256
constexpr int32_t RUN = 1600;  // distance between grinds, 4096ths of an LED: eight steps at the top of the stream

// the arctangent, 65536ths of a turn, of i/256 for i 0..256
static const int16_t ATN[257] = {0, 41, 81, 122, 163, 204, 244, 285, 326, 367, 407, 448, 489, 529, 570, 610, 651, 692, 732, 773, 813, 854, 894, 935, 975, 1015, 1056, 1096, 1136, 1177, 1217, 1257, 1297, 1337, 1377, 1417, 1457, 1497, 1537, 1577, 1617, 1656, 1696, 1736, 1775, 1815, 1854, 1894, 1933, 1973, 2012, 2051, 2090, 2129, 2168, 2207, 2246, 2285, 2324, 2363, 2401, 2440, 2478, 2517, 2555, 2594, 2632, 2670, 2708, 2746, 2784, 2822, 2860, 2897, 2935, 2973, 3010, 3047, 3085, 3122, 3159, 3196, 3233, 3270, 3307, 3344, 3380, 3417, 3453, 3490, 3526, 3562, 3599, 3635, 3670, 3706, 3742, 3778, 3813, 3849, 3884, 3920, 3955, 3990, 4025, 4060, 4095, 4129, 4164, 4199, 4233, 4267, 4302, 4336, 4370, 4404, 4438, 4471, 4505, 4539, 4572, 4605, 4639, 4672, 4705, 4738, 4771, 4803, 4836, 4869, 4901, 4933, 4966, 4998, 5030, 5062, 5094, 5125, 5157, 5188, 5220, 5251, 5282, 5313, 5344, 5375, 5406, 5437, 5467, 5498, 5528, 5559, 5589, 5619, 5649, 5679, 5708, 5738, 5768, 5797, 5826, 5856, 5885, 5914, 5943, 5972, 6000, 6029, 6058, 6086, 6114, 6142, 6171, 6199, 6227, 6254, 6282, 6310, 6337, 6365, 6392, 6419, 6446, 6473, 6500, 6527, 6554, 6580, 6607, 6633, 6660, 6686, 6712, 6738, 6764, 6790, 6815, 6841, 6867, 6892, 6917, 6943, 6968, 6993, 7018, 7043, 7068, 7092, 7117, 7141, 7166, 7190, 7214, 7238, 7262, 7286, 7310, 7334, 7358, 7381, 7405, 7428, 7451, 7475, 7498, 7521, 7544, 7566, 7589, 7612, 7635, 7657, 7679, 7702, 7724, 7746, 7768, 7790, 7812, 7834, 7856, 7877, 7899, 7920, 7942, 7963, 7984, 8005, 8026, 8047, 8068, 8089, 8110, 8131, 8151, 8172, 8192};

// chip depth in 256ths of an LED at nine places on Chips
static const int32_t CHIP[9] = {420, 330, 260, 200, 150, 112, 84, 60, 42};

// the agates, five of them: deep, middle, light, and the milky line between rings
static const int32_t AGATE[60] = {
    150, 34, 18, 232, 92, 36, 255, 196, 140, 255, 238, 220,
    30, 58, 150, 84, 136, 236, 196, 220, 255, 236, 244, 255,
    26, 96, 64, 96, 186, 110, 206, 244, 196, 232, 250, 232,
    84, 32, 140, 164, 92, 220, 232, 200, 255, 246, 234, 255,
    150, 80, 14, 236, 164, 48, 255, 226, 150, 255, 246, 216,
};
// layered stone, four beds each
static const int32_t STRATA[60] = {
    236, 176, 112, 196, 86, 52, 246, 226, 186, 150, 104, 70,
    212, 150, 70, 244, 220, 170, 176, 74, 58, 120, 140, 96,
    246, 214, 160, 184, 112, 82, 232, 180, 120, 116, 84, 70,
    200, 120, 90, 240, 200, 150, 160, 160, 110, 230, 150, 70,
    250, 232, 196, 210, 140, 92, 140, 96, 76, 236, 170, 120,
};
// veined stone: the stone, a second stone it is mottled with, and its vein
static const int32_t VEIN[45] = {
    70, 84, 112, 100, 112, 140, 250, 244, 230,
    64, 104, 90, 92, 130, 110, 246, 250, 236,
    120, 70, 62, 150, 96, 80, 255, 236, 220,
    80, 78, 92, 110, 104, 120, 236, 240, 255,
    52, 76, 104, 84, 112, 136, 255, 246, 210,
};

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more
static int16_t SQ[1026];   // the square root of i LED squared, 16ths of an LED
static int32_t INV[1025];  // 2^20 / m
static int16_t SQ1M[257];  // sqrt(1 - i/256), Q8
static int16_t SPEC[257];  // a polished highlight, up to 200
static uint8_t BEDC[77 * 3];  // the bed's colour at each brightness of its lines of light
static int16_t WOB[5 * K];  // how far an agate's rings wander from round, for each palette at each of a stone's 64 directions

// the stones' radii and the shading's reciprocals of them, allocated in setup()
static int32_t* R = nullptr;
static int32_t* IR = nullptr;
static uint8_t* LIT = nullptr;  // a stone's dome: its light less 150, at 65 by 65 places from rim to rim
static uint8_t* SHN = nullptr;  // and its highlight
static uint8_t* OUT = nullptr;

static int32_t used[MAXS];
static int32_t sx_[MAXS], sy_[MAXS];  // 4096ths of an LED
static int32_t vx[MAXS], vy[MAXS];    // 4096ths of an LED a step
static int32_t ang[MAXS];             // 65536ths of a turn
static int32_t spin[MAXS];            // 16ths of that a step
static int32_t rmax[MAXS], mean[MAXS], mass[MAXS], dirty[MAXS], pal[MAXS];
static int32_t thin[MAXS];            // the narrowest it is across, 256ths of an LED
static int32_t box[MAXS], boy[MAXS];  // the rings' centre, 16ths of an LED in the stone's frame
static int32_t bf[MAXS];              // bands an LED, 256ths
static int32_t ba[MAXS];              // the beds' and veins' direction
static int32_t vo[MAXS * 2];          // the veins' offsets, 16ths of an LED
static int32_t crk[MAXS];             // steps until a crack splits the stone
static int32_t cka[MAXS];             // the crack's normal, in the stone's frame
static int32_t cko[MAXS];             // the crack's offset, 256ths of an LED
static int32_t fresh[MAXS];           // the glow of a new break face
static int32_t run_[MAXS];            // how far the stone has ridden since the bed last ground it
static int32_t fx[MAXF], fy[MAXF], fvx[MAXF], fvy[MAXF], fl[MAXF], fr[MAXF], fg[MAXF], fb[MAXF];
// working polygons for a split
static int32_t px[K + 8], py[K + 8], qx[K + 8], qy[K + 8];
static int32_t rimC[3];
// the bed's column sines and cosines
static int32_t SX1[W], CX1[W], SX2[W], CX2[W];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t tick = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 0;
static int32_t nch = 1, sand = 0;
static int32_t cool = 0, surge = 0, surgeT = 0, flow = 0;
static int32_t half = 0;
// what the flakes cover, put back before the next frame
static int32_t uq[MAXF], ur[MAXF], ug[MAXF], ub[MAXF];
static int32_t nund = 0;

float chipsK = 0.0f, stoneK = 2.0f, breaksK = 0.0f, crowdK = 0.06f;  // where the Lab opens them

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
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t minI(int32_t a, int32_t b) { return a < b ? a : b; }

// the sine of a in 65536ths of a turn, Q15, read between table steps
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static int32_t isqrtI(int32_t n) {
  if (n <= 0) return 0;
  int32_t r = 0;
  int32_t bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

// the direction of (x, y), 65536ths of a turn; |x| and |y| up to 1024
static inline int32_t atanQ(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a;
  if (ax >= ay) {
    int32_t q = (ay * INV[ax]) >> 12;
    if (q > 256) q = 256;
    a = ATN[q];
  } else {
    int32_t q = (ax * INV[ay]) >> 12;
    if (q > 256) q = 256;
    a = 16384 - ATN[q];
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}
// the same for any size, with a division
static int32_t atanD(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ax >= ay ? ATN[(ay * 256) / ax] : 16384 - ATN[(ax * 256) / ay];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  for (int32_t i = 0; i <= 1025; i++) SQ[i] = (int16_t)isqrtI(i * 256);
  INV[0] = 0;
  for (int32_t m = 1; m <= 1024; m++) INV[m] = 1048576 / m;
  for (int32_t i = 0; i <= 256; i++) SQ1M[i] = (int16_t)isqrtI((256 - i) * 256);
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t v2 = (i * i) >> 8;
    const int32_t v4 = (v2 * v2) >> 8;
    const int32_t v8 = (v4 * v4) >> 8;
    const int32_t v16 = (v8 * v8) >> 8;
    const int32_t v32 = (v16 * v16) >> 8;
    SPEC[i] = (int16_t)((((v32 * v16) >> 8) * 200) >> 8);
  }
  for (int32_t p = 0; p < 5; p++)
    for (int32_t k = 0; k < K; k++) WOB[p * K + k] = (int16_t)((sinQ(k * 3072 + p * 9000) * 10 + sinQ(k * 5120 + p * 4000) * 6) >> 15);
  if (!R) {
    R = (int32_t*)PFMem::alloc(MAXS * K * 4);
    IR = (int32_t*)PFMem::alloc(MAXS * K * 4);
    LIT = (uint8_t*)PFMem::alloc(65 * 65);
    SHN = (uint8_t*)PFMem::alloc(65 * 65);
    OUT = (uint8_t*)PFMem::alloc(N * 3);
  }
  // a stone is shaded as a dome over its outline: its light and highlight at each place, by how far across from the centre to the rim the LED sits each way, in 32nds
  for (int32_t j = 0; j <= 64; j++) {
    for (int32_t i = 0; i <= 64; i++) {
      const int32_t ux = i * 8 - 256;
      const int32_t uy = j * 8 - 256;
      int32_t u2 = (ux * ux + uy * uy) >> 4;
      if (u2 > 4095) u2 = 4095;
      const int32_t nz = SQ1M[u2 >> 4];
      int32_t lam = (-108 * ux - 141 * uy + 184 * nz) >> 8;
      if (lam < 0) lam = 0;
      if (lam > 256) lam = 256;
      int32_t sd = (-61 * ux - 80 * uy + 235 * nz) >> 8;
      if (sd < 0) sd = 0;
      if (sd > 256) sd = 256;
      LIT[j * 65 + i] = (uint8_t)((lam * 106) >> 8);
      SHN[j * 65 + i] = (uint8_t)SPEC[sd];
    }
  }
  for (int32_t c = 0; c <= 76; c++) {
    BEDC[c * 3] = (uint8_t)(3 + ((c * 3) >> 3));
    BEDC[c * 3 + 1] = (uint8_t)(8 + ((c * 6) >> 3));
    BEDC[c * 3 + 2] = (uint8_t)(14 + c);
  }
  for (int i = 0; i < MAXS * K; i++) {
    R[i] = 0;
    IR[i] = 0;
  }
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  for (int s = 0; s < MAXS; s++) {
    used[s] = 0;
    sx_[s] = sy_[s] = vx[s] = vy[s] = ang[s] = spin[s] = 0;
    rmax[s] = mean[s] = mass[s] = dirty[s] = pal[s] = thin[s] = 0;
    box[s] = boy[s] = bf[s] = ba[s] = crk[s] = cka[s] = cko[s] = fresh[s] = run_[s] = 0;
    vo[s * 2] = vo[s * 2 + 1] = 0;
  }
  for (int f = 0; f < MAXF; f++) fx[f] = fy[f] = fvx[f] = fvy[f] = fl[f] = fr[f] = fg[f] = fb[f] = 0;
  inited = false;
  tacc = 0;
  tick = 0;
  nch = 1;
  sand = 0;
  cool = 0;
  surge = 0;
  surgeT = 0;
  flow = 0;
  half = 0;
  nund = 0;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(chipsK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(stoneK * 4096.0f), 0, 8192);
  k3V = clampI(PFMath::ifloor(breaksK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(crowdK * 4096.0f), -4096, 4096);
}

// how far stone s reaches in direction th, 256ths of an LED
static int32_t support(int s, int32_t th) {
  const int o = s * K;
  const int32_t rel = ang[s] - th;
  int32_t best = -1;
  for (int k = 0; k < K; k++) {
    const int32_t v = R[o + k] * cosQ(k * 1024 + rel);
    if (v > best) best = v;
  }
  return best >> 15;
}

static void measureStone(int s) {
  const int o = s * K;
  int32_t mx = 0, sum = 0, sq = 0;
  int32_t th = 1 << 30;
  for (int k = 0; k < K; k++) {
    const int32_t r = R[o + k];
    if (r > mx) mx = r;
    sum += r;
    sq += (r * r) >> 8;
    if (k < K / 2 && r + R[o + k + K / 2] < th) th = r + R[o + k + K / 2];
  }
  thin[s] = th;
  rmax[s] = mx;
  mean[s] = sum >> 6;
  mass[s] = (sq >> 6) + 1;
  dirty[s] = 1;
}

// a flat chip off stone s at its furthest point in direction th, depth deep below that point
static void chip(int s, int32_t th, int32_t deep) {
  const int32_t h = support(s, th);
  int32_t c = h - deep;
  if (c < MINR) c = MINR;
  if (c >= h) return;
  const int o = s * K;
  const int32_t rel = ang[s] - th;
  for (int k = 0; k < K; k++) {
    const int32_t cs = cosQ(k * 1024 + rel);
    if (cs > 600) {
      const int32_t lim = (c * 32768) / cs;
      if (R[o + k] > lim) R[o + k] = lim;
    }
  }
  measureStone(s);
}

// what a knock takes: one slice when the chips are deep, a few thin ones round the contact when they are thin
static void knock(int s, int32_t th, int32_t deep) {
  const int32_t n = nch;
  for (int32_t j = 0; j < n; j++) chip(s, th + (2 * j - (n - 1)) * 1400, deep);
}

static void flake(int32_t x, int32_t y, int32_t fvx0, int32_t fvy0, int32_t r, int32_t g, int32_t b) {
  for (int f = 0; f < MAXF; f++) {
    if (fl[f] > 0) continue;
    fx[f] = x;
    fy[f] = y;
    fvx[f] = fvx0;
    fvy[f] = fvy0;
    fl[f] = 255;
    fr[f] = r;
    fg[f] = g;
    fb[f] = b;
    return;
  }
}

// the colour a stone shows near its rim, for the flakes a chip throws
static void rimColour(int s) {
  const int32_t p = pal[s];
  const int32_t type = k2V >> 12;
  if (type >= 2) {
    rimC[0] = AGATE[p * 12 + 6];
    rimC[1] = AGATE[p * 12 + 7];
    rimC[2] = AGATE[p * 12 + 8];
  } else if (type == 1) {
    rimC[0] = STRATA[p * 12];
    rimC[1] = STRATA[p * 12 + 1];
    rimC[2] = STRATA[p * 12 + 2];
  } else {
    rimC[0] = VEIN[p * 9 + 3];
    rimC[1] = VEIN[p * 9 + 4];
    rimC[2] = VEIN[p * 9 + 5];
  }
}

static void chipFlakes(int s, int32_t th, int32_t h) {
  const int32_t nx = cosQ(th);
  const int32_t ny = sinQ(th);
  const int32_t cx = sx_[s] + ((h * nx) >> 11);
  const int32_t cy = sy_[s] + ((h * ny) >> 11);
  rimColour(s);
  const int32_t n = 2 + rndInt(2);
  for (int32_t i = 0; i < n; i++) {
    const int32_t side = rndInt(2) ? 1 : -1;
    const int32_t sp = 60 + rndInt(120);
    flake(cx, cy, vx[s] + side * ((-ny * sp) >> 15) + ((nx * sp) >> 16), vy[s] + side * ((nx * sp) >> 15) + ((ny * sp) >> 16), rimC[0], rimC[1], rimC[2]);
  }
}

static int freeSlot() {
  for (int s = 0; s < MAXS; s++)
    if (!used[s]) return s;
  return -1;
}

// a new block of rock: a disc broken by a few deep cuts
static bool spawn() {
  const int s = freeSlot();
  if (s < 0) return false;
  const int32_t big = k4V > 2048 ? 8 : 10;
  const int32_t r0 = big * 256 + rndInt(5 * 256);
  const int32_t y = -((r0 >> 8) + 2) * 4096;
  // three tries for a clear place across the top
  int32_t x = -1;
  for (int tries = 0; tries < 3 && x < 0; tries++) {
    const int32_t cx = (12 + rndInt(40)) * 4096;
    bool clear = true;
    for (int q = 0; q < MAXS && clear; q++) {
      if (!used[q]) continue;
      const int32_t dx = (sx_[q] - cx) >> 8;
      const int32_t dy = (sy_[q] - y) >> 8;
      const int32_t lim = (rmax[q] + (r0 >> 1)) >> 4;
      if (dx * dx + dy * dy < lim * lim) clear = false;
    }
    if (clear) x = cx;
  }
  if (x < 0) return false;
  used[s] = 1;
  sx_[s] = x;
  sy_[s] = y;
  vx[s] = 0;
  vy[s] = flow;
  ang[s] = 0;
  spin[s] = rndInt(161) - 80;
  const int o = s * K;
  for (int k = 0; k < K; k++) R[o + k] = r0;
  measureStone(s);
  ba[s] = rndInt(65536);
  // what the rock is decides the block: layered rock comes off its bed as a thin slab, veined rock and agate as blocks
  const int32_t kind = (k2V + 2048) >> 12;
  if (kind == 1) {
    chip(s, ba[s], (r0 * (110 + rndInt(40))) >> 8);
    chip(s, ba[s] + 32768, (r0 * (110 + rndInt(40))) >> 8);
    const int32_t cuts = 2 + rndInt(3);
    for (int32_t i = 0; i < cuts; i++) {
      const int32_t th = rndInt(65536);
      chip(s, th, (r0 * (30 + rndInt(70))) >> 8);
    }
  } else {
    const int32_t th0 = rndInt(65536);
    chip(s, th0, (r0 * (40 + rndInt(80))) >> 8);
    chip(s, th0 + 32768, (r0 * (40 + rndInt(80))) >> 8);
    const int32_t cuts = 3 + rndInt(4);
    for (int32_t i = 0; i < cuts; i++) {
      const int32_t th = rndInt(65536);
      chip(s, th, (r0 * (30 + rndInt(90))) >> 8);
    }
  }
  ang[s] = rndInt(65536);
  pal[s] = rndInt(5);
  if (kind == 2) {
    // an agate block is a piece broken out of a nodule, so its rings centre off to one side and cross it as arcs
    const int32_t ra = rndInt(65536);
    const int32_t rd = ((r0 >> 4) * (128 + rndInt(160))) >> 8;
    box[s] = (rd * cosQ(ra)) >> 15;
    boy[s] = (rd * sinQ(ra)) >> 15;
  } else {
    const int32_t third = (r0 >> 4) / 3;
    box[s] = rndInt(third * 2 + 1) - third;
    boy[s] = rndInt(third * 2 + 1) - third;
  }
  bf[s] = 44 + rndInt(24);
  vo[s * 2] = rndInt(r0 >> 4) - (r0 >> 5);
  vo[s * 2 + 1] = rndInt(r0 >> 4) - (r0 >> 5);
  crk[s] = 0;
  fresh[s] = 0;
  run_[s] = 0;
  return true;
}

// split stone s along its crack into two stones
static void split(int s) {
  const int o = s * K;
  for (int k = 0; k < K; k++) {
    px[k] = (R[o + k] * cosQ(k * 1024)) >> 15;
    py[k] = (R[o + k] * sinQ(k * 1024)) >> 15;
  }
  const int32_t nx = cosQ(cka[s]);
  const int32_t ny = sinQ(cka[s]);
  const int32_t off = cko[s];
  const int32_t pa = ang[s];
  const int32_t ca = cosQ(pa);
  const int32_t sa = sinQ(pa);
  const int32_t ox = sx_[s];
  const int32_t oy = sy_[s];
  const int32_t ovx = vx[s];
  const int32_t ovy = vy[s];
  const int32_t ow = spin[s];
  const int32_t opal = pal[s];
  const int32_t obox = box[s];
  const int32_t oboy = boy[s];
  const int32_t obf = bf[s];
  const int32_t oba = ba[s];
  const int32_t ov0 = vo[s * 2];
  const int32_t ov1 = vo[s * 2 + 1];
  used[s] = 0;
  for (int32_t side = 1; side >= -1; side -= 2) {
    // clip the polygon to one side of the crack
    int m = 0;
    for (int i = 0; i < K; i++) {
      const int j = (i + 1) & (K - 1);
      const int32_t dp = side * (((px[i] * nx + py[i] * ny) >> 15) - off);
      const int32_t dq = side * (((px[j] * nx + py[j] * ny) >> 15) - off);
      if (dp >= 0) {
        qx[m] = px[i];
        qy[m] = py[i];
        m++;
      }
      if ((dp >= 0) != (dq >= 0)) {
        qx[m] = px[i] + ((px[j] - px[i]) * dp) / (dp - dq);
        qy[m] = py[i] + ((py[j] - py[i]) * dp) / (dp - dq);
        m++;
      }
    }
    if (m < 3) continue;
    // its centre
    int64_t a2 = 0, sxs = 0, sys = 0;
    for (int i = 0; i < m; i++) {
      const int j = i + 1 < m ? i + 1 : 0;
      const int64_t cr = (int64_t)qx[i] * qy[j] - (int64_t)qx[j] * qy[i];
      a2 += cr;
      sxs += (int64_t)(qx[i] + qx[j]) * cr;
      sys += (int64_t)(qy[i] + qy[j]) * cr;
    }
    if (a2 < 0) {
      a2 = -a2;
      sxs = -sxs;
      sys = -sys;
    }
    if (a2 < 2 * 65536 * 2) continue;  // under two LEDs square
    const int32_t cx = (int32_t)(sxs / (3 * a2));
    const int32_t cy = (int32_t)(sys / (3 * a2));
    const int t = freeSlot();
    if (t < 0) break;
    // its radii from the new centre
    const int to = t * K;
    int32_t last = 256;
    for (int k = 0; k < K; k++) {
      const int32_t ux = cosQ(k * 1024);
      const int32_t uy = sinQ(k * 1024);
      int32_t hit = -1;
      for (int i = 0; i < m && hit < 0; i++) {
        const int j = i + 1 < m ? i + 1 : 0;
        const int32_t ex = qx[j] - qx[i];
        const int32_t ey = qy[j] - qy[i];
        const int32_t den = ux * ey - uy * ex;
        if (den == 0) continue;
        const int32_t wx = qx[i] - cx;
        const int32_t wy = qy[i] - cy;
        const int32_t tn = wx * ey - wy * ex;
        const int32_t sn = wx * uy - wy * ux;
        if (den > 0 ? (tn > 0 && sn >= 0 && sn <= den) : (tn < 0 && sn <= 0 && sn >= den)) hit = (int32_t)(((int64_t)tn * 32768) / den);
      }
      if (hit < MINR) hit = hit < 0 ? last : MINR;
      R[to + k] = hit;
      last = hit;
    }
    used[t] = 1;
    sx_[t] = ox + ((cx * ca - cy * sa) >> 11);
    sy_[t] = oy + ((cx * sa + cy * ca) >> 11);
    const int32_t wnx = (nx * ca - ny * sa) >> 15;
    const int32_t wny = (nx * sa + ny * ca) >> 15;
    vx[t] = ovx + ((side * wnx * 90) >> 15);
    vy[t] = ovy + ((side * wny * 90) >> 15);
    ang[t] = pa;
    spin[t] = ow + side * 120;
    pal[t] = opal;
    box[t] = obox - (cx >> 4);
    boy[t] = oboy - (cy >> 4);
    bf[t] = obf;
    ba[t] = oba;
    // the veins keep their place in the stone: shift their offsets by the new centre
    const int32_t bc = cosQ(oba);
    const int32_t bs = sinQ(oba);
    vo[t * 2] = ov0 - (((cx >> 4) * bc + (cy >> 4) * bs) >> 15);
    vo[t * 2 + 1] = ov1 - (((cx >> 4) * -bs + (cy >> 4) * bc) >> 15);
    crk[t] = 0;
    fresh[t] = 255;
    run_[t] = 0;
    measureStone(t);
  }
}

static void step() {
  // every use of the step count goes through a sine of 65536 steps a turn, so it wraps there
  tick = (tick + 1) & 65535;
  const int32_t t = tick;
  // the current: a slow swell, a slower one, and now and then a surge
  if (surgeT > 0) surgeT--;
  else if (rndInt(5400) == 0) surgeT = 300 + rndInt(240);
  surge += ((surgeT > 0 ? 256 : 0) - surge) >> 5;
  flow = 190 + ((sinQ(t * 23) * 30) >> 15) + ((sinQ(t * 9 + 20000) * 22) >> 15) + ((surge * 150) >> 8);
  const int32_t ki = k1V + 4096;
  const int32_t ci = ki >> 10;
  const int32_t chipDeep = ci >= 8 ? CHIP[8] : CHIP[ci] + (((CHIP[ci + 1] - CHIP[ci]) * (ki & 1023)) >> 10);
  nch = 1 + (((k1V + 4096) * 4) >> 13);
  const int32_t u = (k1V + 4096) >> 8;
  sand = (u * u) >> 6;
  const int32_t want = 8 + (((k4V + 4096) * 18) >> 13);
  const int32_t breakP = k3V <= -4096 ? 0 : ((k3V + 4096) * 200) >> 13;  // out of 256 a hard knock
  for (int s = 0; s < MAXS; s++) {
    if (!used[s]) continue;
    // smaller stones ride faster, and the stream slows downstream and drops what it carries
    const int32_t ly = sy_[s] >> 12;
    const int32_t fac = 256 + ((2560 - mean[s]) >> 5);
    const int32_t lc = ly < 0 ? 0 : ly > H - 1 ? H - 1 : ly;
    const int32_t tvy = (((flow * fac) >> 8) * (256 - ((lc * 112) >> 7))) >> 8;
    const int32_t tvx = (sinQ(ly * 700 + t * 31 + s * 9000) * 40 + sinQ(ly * 1900 - t * 17) * 22) >> 15;
    vx[s] += (tvx - vx[s]) >> 6;
    vy[s] += (tvy - vy[s]) >> 6;
    sx_[s] += vx[s];
    sy_[s] += vy[s];
    ang[s] = (ang[s] + (spin[s] >> 4)) & 65535;
    spin[s] -= spin[s] >> 7;
    if (fresh[s] > 0) fresh[s] -= 4;
    if (fresh[s] < 0) fresh[s] = 0;
    // an eddy throws the stone sideways or holds it back
    if (rndInt(100) == 0) {
      vx[s] += rndInt(321) - 160;
      vy[s] += rndInt(241) - 120;
    }
    // gravel under the stone knocks a small chip off a corner now and then
    if (rndInt(160) == 0) {
      const int32_t th = rndInt(65536);
      chip(s, th, chipDeep >> 1);
    }
    // the bed grinds a little off all round, and thin chips, many of them, wear most where the stone curves most;
    // wear goes by the distance ridden, as Sternberg had it, so a stone in slow water does not wear faster
    run_[s] += vy[s] > 0 ? vy[s] : -vy[s];
    if (run_[s] >= RUN) {
      run_[s] -= RUN;
      if (run_[s] > RUN) run_[s] = RUN;
      const int o = s * K;
      const int32_t g = sand;
      const int32_t first = R[o];
      int32_t prev = R[o + K - 1];
      for (int k = 0; k < K; k++) {
        const int32_t c = R[o + k];
        const int32_t nx = k + 1 < K ? R[o + k + 1] : first;
        if (c > MINR) {
          const int32_t v = 2 * c - prev - nx;
          int32_t r = c - 2;
          if (v > 0) r -= (v * g) >> 9;
          R[o + k] = r < MINR ? MINR : r;
        }
        prev = c;
      }
      measureStone(s);
    }
    // the banks
    const int32_t xs = sx_[s] >> 4;
    if (xs + rmax[s] > W * 256) {
      const int32_t h = support(s, 0);
      if (xs + h > W * 256) {
        sx_[s] -= (xs + h - W * 256) << 4;
        if (vx[s] > 0) {
          if (vx[s] > 30) knock(s, 0, (chipDeep * minI(vx[s], 120)) >> 7);
          vx[s] = -((vx[s] * E) >> 8);
        }
      }
    }
    if (xs - rmax[s] < 0) {
      const int32_t h = support(s, 32768);
      if (xs - h < 0) {
        sx_[s] += (h - xs) << 4;
        if (vx[s] < 0) {
          if (vx[s] < -30) knock(s, 32768, (chipDeep * minI(-vx[s], 120)) >> 7);
          vx[s] = -((vx[s] * E) >> 8);
        }
      }
    }
    // a crack runs, then the stone parts
    if (crk[s] > 0) {
      crk[s]--;
      if (crk[s] == 0) split(s);
    }
  }
  // knocks
  for (int i = 0; i < MAXS; i++) {
    if (!used[i]) continue;
    for (int j = i + 1; j < MAXS; j++) {
      if (!used[j] || !used[i]) continue;
      const int32_t dx = (sx_[j] - sx_[i]) >> 4;
      const int32_t dy = (sy_[j] - sy_[i]) >> 4;
      const int32_t lim = rmax[i] + rmax[j];
      if (dx >= lim || dx <= -lim || dy >= lim || dy <= -lim) continue;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= lim * lim) continue;
      const int32_t d = isqrtI(d2);
      const int32_t th = atanD(dy, dx);
      const int32_t ha = support(i, th);
      const int32_t hb = support(j, th + 32768);
      const int32_t ov = ha + hb - d;
      if (ov <= 0) continue;
      const int32_t nx = cosQ(th);
      const int32_t ny = sinQ(th);
      const int32_t mi = mass[i];
      const int32_t mj = mass[j];
      const int32_t wi = (mj * 256) / (mi + mj);
      const int32_t wj = 256 - wi;
      const int32_t pi = (ov * wi) >> 8;
      const int32_t pj = ov - pi;
      sx_[i] -= (pi * nx) >> 11;
      sy_[i] -= (pi * ny) >> 11;
      sx_[j] += (pj * nx) >> 11;
      sy_[j] += (pj * ny) >> 11;
      const int32_t rvx = vx[j] - vx[i];
      const int32_t rvy = vy[j] - vy[i];
      const int32_t rv = (rvx * nx + rvy * ny) >> 15;
      if (rv >= 0) continue;
      const int32_t dv = (rv * (256 + E)) >> 8;
      vx[i] += (((dv * wi) >> 8) * nx) >> 15;
      vy[i] += (((dv * wi) >> 8) * ny) >> 15;
      vx[j] -= (((dv * wj) >> 8) * nx) >> 15;
      vy[j] -= (((dv * wj) >> 8) * ny) >> 15;
      const int32_t tv = (-rvx * ny + rvy * nx) >> 15;
      spin[i] -= (tv * wi) >> 5;
      spin[j] -= (tv * wj) >> 5;
      const int32_t hit = -rv;
      if (hit > 24) {
        const int32_t deep = (chipDeep * minI(hit, 100)) / 100;
        knock(i, th, deep);
        knock(j, th + 32768, deep);
        chipFlakes(i, th, ha);
        // a hard knock may crack the bigger stone
        const int b = mean[i] >= mean[j] ? i : j;
        if (hit > 50 && crk[b] == 0 && mean[b] > 5 * 256 && rndInt(256) < breakP) {
          // layered rock parts along a bed, veined rock along its vein, agate across the blow;
          // a slab already under six LEDs thick snaps across its beds instead
          const int32_t kind = (k2V + 2048) >> 12;
          crk[b] = 30;
          cka[b] = kind == 2 ? (th + 16384 - ang[b]) & 65535 : kind == 1 && thin[b] < 1536 ? (ba[b] + 16384) & 65535 : ba[b];
          cko[b] = kind == 0 ? vo[b * 2] * 16 : rndInt(257) - 128;
        }
      }
    }
  }
  // stones that left at the bottom or wore to grit; a sliver under two and a quarter LEDs across crumbles too
  for (int s = 0; s < MAXS; s++) {
    if (!used[s]) continue;
    const bool grit = mean[s] < 300 || thin[s] < 576;
    if ((sy_[s] >> 4) - rmax[s] > H * 256 || grit) {
      if (grit) {
        rimColour(s);
        for (int q = 0; q < 3; q++) {
          const int32_t fvx0 = vx[s] + rndInt(81) - 40;
          const int32_t fvy0 = vy[s] + rndInt(81) - 40;
          flake(sx_[s], sy_[s], fvx0, fvy0, rimC[0], rimC[1], rimC[2]);
        }
      }
      used[s] = 0;
    }
  }
  if (cool > 0) cool--;
  // the river carries so much rock: a new block falls in while the stones in it cover less than that
  int32_t area = 0;
  int32_t live = 0;
  for (int s = 0; s < MAXS; s++) {
    if (!used[s]) continue;
    area += mass[s];
    live++;
  }
  if (area < want * 9000 && live < MAXS - 2 && cool == 0) {
    if (spawn()) cool = 20 + rndInt(30);
  }
  // flakes drift and fade
  for (int f = 0; f < MAXF; f++) {
    if (fl[f] <= 0) continue;
    fvx[f] -= fvx[f] >> 4;
    fvy[f] += (flow - fvy[f]) >> 4;
    fx[f] += fvx[f];
    fy[f] += fvy[f];
    fl[f] -= 9;
  }
}

static void paint(int32_t odd);

static void initWorld() {
  seed = rnd32() | 1u;
  flow = 190;
  for (int32_t i = 0; i < PRE; i++) step();
  paint(0);
  paint(1);
}

// the colour of stone s at a point of its frame, by what it is made of
static void stoneColour(int s, int32_t type, int32_t lx, int32_t ly, int32_t th, int32_t* out) {
  const int32_t p = pal[s];
  if (type == 2) {
    // agate: rings round the old nodule's centre
    const int32_t bx = lx - box[s];
    const int32_t by = ly - boy[s];
    const int32_t d2 = bx * bx + by * by;
    int32_t i = d2 >> 8;
    if (i > 1024) i = 1024;
    const int32_t bd = SQ[i] + (((SQ[i + 1] - SQ[i]) * (d2 & 255)) >> 8);
    const int32_t wob = WOB[p * K + (th >> 10)];
    const int32_t v = ((bd + wob) * bf[s]) >> 4;
    const int32_t band = v >> 8;
    const int32_t f = v & 255;
    const int32_t o = p * 12;
    const int32_t lo = (band & 1) ? 0 : 3;
    // each ring runs from its deep outer edge to its light inner one, with a milky line between rings
    int32_t r = AGATE[o + lo] + (((AGATE[o + 6] - AGATE[o + lo]) * (255 - f)) >> 8);
    int32_t g = AGATE[o + lo + 1] + (((AGATE[o + 7] - AGATE[o + lo + 1]) * (255 - f)) >> 8);
    int32_t b = AGATE[o + lo + 2] + (((AGATE[o + 8] - AGATE[o + lo + 2]) * (255 - f)) >> 8);
    if (f < 48) {
      const int32_t m = 48 - f;
      r += ((AGATE[o + 9] - r) * m) >> 6;
      g += ((AGATE[o + 10] - g) * m) >> 6;
      b += ((AGATE[o + 11] - b) * m) >> 6;
    }
    out[0] = r;
    out[1] = g;
    out[2] = b;
  } else if (type == 1) {
    // beds across the stone, gently waved
    const int32_t c = cosQ(ba[s]);
    const int32_t sn = sinQ(ba[s]);
    const int32_t u = (lx * c + ly * sn) >> 15;
    const int32_t vv = (ly * c - lx * sn) >> 15;
    const int32_t v = (((u + ((sinQ(vv * 300 + p * 7000) * 12) >> 15)) * bf[s]) >> 4) + 4096;
    const int32_t band = (v >> 8) + p;
    const int32_t f = v & 255;
    const int32_t o = p * 12;
    const int32_t b0 = (band * 7 + (band >> 2)) & 3;
    const int32_t b1 = ((band + 1) * 7 + ((band + 1) >> 2)) & 3;
    int32_t r = STRATA[o + b0 * 3];
    int32_t g = STRATA[o + b0 * 3 + 1];
    int32_t b = STRATA[o + b0 * 3 + 2];
    if (f > 200) {
      const int32_t m = f - 200;
      r += ((STRATA[o + b1 * 3] - r) * m) / 56;
      g += ((STRATA[o + b1 * 3 + 1] - g) * m) / 56;
      b += ((STRATA[o + b1 * 3 + 2] - b) * m) / 56;
    }
    out[0] = r;
    out[1] = g;
    out[2] = b;
  } else {
    // dark stone, mottled, with two white veins across it
    const int32_t o = p * 9;
    const int32_t m = (sinQ(lx * 180 + ly * 70 + p * 5000) + sinQ(ly * 230 - lx * 110)) >> 9;  // -128..128
    const int32_t mm = m < 0 ? 0 : m > 128 ? 128 : m;
    int32_t r = VEIN[o] + (((VEIN[o + 3] - VEIN[o]) * mm) >> 7);
    int32_t g = VEIN[o + 1] + (((VEIN[o + 4] - VEIN[o + 1]) * mm) >> 7);
    int32_t b = VEIN[o + 2] + (((VEIN[o + 5] - VEIN[o + 2]) * mm) >> 7);
    const int32_t c = cosQ(ba[s]);
    const int32_t sn = sinQ(ba[s]);
    const int32_t u1 = ((lx * c + ly * sn) >> 15) - vo[s * 2];
    const int32_t u2 = ((ly * c - lx * sn) >> 15) - vo[s * 2 + 1];
    const int32_t a1 = u1 < 0 ? -u1 : u1;
    const int32_t a2 = (u2 < 0 ? -u2 : u2) + 6;
    const int32_t a = a1 < a2 ? a1 : a2;
    if (a < 20) {
      const int32_t k = 20 - a > 12 ? 256 : (20 - a) * 21;
      r += ((VEIN[o + 6] - r) * k) >> 8;
      g += ((VEIN[o + 7] - g) * k) >> 8;
      b += ((VEIN[o + 8] - b) * k) >> 8;
    }
    out[0] = r;
    out[1] = g;
    out[2] = b;
  }
}

// the bed: dark water under two families of wavy lines of light; each is the sine of a column's angle plus a row's, made from a sine and a cosine of each
static void bedRows(int32_t y0) {
  const int32_t t = tick;
  for (int32_t x = 0; x < W; x++) {
    const int32_t a1 = x * 820 + (sinQ(x * 530 + t * 11) >> 3);
    SX1[x] = sinQ(a1) >> 1;
    CX1[x] = cosQ(a1) >> 1;
    SX2[x] = sinQ(x * -760) >> 1;
    CX2[x] = cosQ(x * -760) >> 1;
  }
  for (int32_t y = y0; y < H; y += 2) {
    const int32_t b1 = y * 260 + t * 37 + (sinQ(y * 610 - t * 13) >> 3);
    const int32_t b2 = y * -310 + t * 23 + (sinQ(y * 450 + t * 19 + 9000) >> 3);
    const int32_t sr1 = sinQ(b1) >> 1;
    const int32_t cr1 = cosQ(b1) >> 1;
    const int32_t sr2 = sinQ(b2) >> 1;
    const int32_t cr2 = cosQ(b2) >> 1;
    for (int32_t x = 0; x < W; x++) {
      int32_t s1 = (SX1[x] * cr1 + CX1[x] * sr1) >> 13;
      int32_t s2 = (SX2[x] * cr2 + CX2[x] * sr2) >> 13;
      if (s1 < 0) s1 = -s1;
      if (s2 < 0) s2 = -s2;
      int32_t c1 = 9000 - s1;
      int32_t c2 = 9000 - s2;
      c1 = c1 > 0 ? (c1 * c1) >> 21 : 0;  // 0..38
      c2 = c2 > 0 ? (c2 * c2) >> 21 : 0;
      const int32_t c = (c1 + c2) * 3;
      const int q = (y * W + x) * 3;
      OUT[q] = BEDC[c];
      OUT[q + 1] = BEDC[c + 1];
      OUT[q + 2] = BEDC[c + 2];
    }
  }
}

// the bed and the stones over it, on every other row from row odd
static void paint(int32_t odd) {
  bedRows(odd);
  const int32_t type = k2V >> 12;
  const int32_t tf = k2V & 4095;
  int32_t ca2[3] = {0, 0, 0};
  int32_t cb2[3] = {0, 0, 0};
  for (int s = 0; s < MAXS; s++) {
    if (!used[s]) continue;
    const int o = s * K;
    if (dirty[s]) {
      for (int k = 0; k < K; k++) {
        int32_t rq = R[o + k] >> 4;
        if (rq < 16) rq = 16;
        IR[o + k] = 65536 / rq;
      }
      dirty[s] = 0;
    }
    const int32_t cx = sx_[s] >> 8;
    const int32_t cy = sy_[s] >> 8;
    const int32_t rm = (rmax[s] >> 4) + 16;
    const int32_t rm2 = rm * rm;
    int32_t x0 = (cx - rm) >> 4;
    int32_t x1 = (cx + rm) >> 4;
    int32_t y0 = (cy - rm) >> 4;
    int32_t y1 = (cy + rm) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t ca = cosQ(ang[s]);
    const int32_t sa = sinQ(ang[s]);
    const int32_t crack = crk[s];
    const int32_t cnx = cosQ(cka[s]);
    const int32_t cny = sinQ(cka[s]);
    const int32_t coff = cko[s] >> 4;
    const int32_t fr0 = fresh[s];
    for (int32_t y = y0 + ((y0 - odd) & 1); y <= y1; y += 2) {
      const int32_t dy = y * 16 + 8 - cy;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = x * 16 + 8 - cx;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 > rm2) continue;
        const int32_t lx = (dx * ca + dy * sa) >> 15;
        const int32_t ly = (dy * ca - dx * sa) >> 15;
        const int32_t th = atanQ(ly, lx);
        const int32_t k = th >> 10;
        const int32_t kn = (k + 1) & (K - 1);
        const int32_t Rr = R[o + k] + (((R[o + kn] - R[o + k]) * (th & 1023)) >> 10);
        const int32_t rq = Rr >> 4;
        const int32_t e = rq * rq - d2;
        const int32_t ed = (e * IR[o + k]) >> 17;  // 16ths of an LED inside the rim
        int32_t cov = ed * 16 + 128;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        int32_t nxs = (dx * IR[o + k]) >> 8;
        int32_t nys = (dy * IR[o + k]) >> 8;
        nxs = nxs < -256 ? -256 : nxs > 256 ? 256 : nxs;
        nys = nys < -256 ? -256 : nys > 256 ? 256 : nys;
        const int32_t si = ((nys + 260) >> 3) * 65 + ((nxs + 260) >> 3);
        const int32_t light = 150 + LIT[si];
        const int32_t sp = SHN[si];
        stoneColour(s, type, lx, ly, th, ca2);
        int32_t r = ca2[0];
        int32_t g = ca2[1];
        int32_t b = ca2[2];
        if (tf > 0) {
          stoneColour(s, type + 1, lx, ly, th, cb2);
          r += ((cb2[0] - r) * tf) >> 12;
          g += ((cb2[1] - g) * tf) >> 12;
          b += ((cb2[2] - b) * tf) >> 12;
        }
        r = ((r * light) >> 8) + sp;
        g = ((g * light) >> 8) + sp;
        b = ((b * light) >> 8) + sp;
        if (crack > 0) {
          // the crack opens from one side across the stone
          int32_t dc = ((lx * cnx + ly * cny) >> 15) - coff;
          if (dc < 0) dc = -dc;
          const int32_t along = (ly * cnx - lx * cny) >> 15;
          const int32_t reach = ((30 - crack) * rm) / 15 - rm;
          if (dc < 14 && along < reach) {
            const int32_t kc = (14 - dc) * 18;
            r += kc;
            g += (kc * 220) >> 8;
            b += (kc * 150) >> 8;
          }
        }
        if (fr0 > 0) {
          r += fr0 >> 2;
          g += fr0 >> 2;
          b += fr0 >> 2;
        }
        const int q = (y * W + x) * 3;
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        if (cov == 256) {
          OUT[q] = (uint8_t)r;
          OUT[q + 1] = (uint8_t)g;
          OUT[q + 2] = (uint8_t)b;
        } else {
          const int32_t br = OUT[q];
          const int32_t bg = OUT[q + 1];
          const int32_t bb = OUT[q + 2];
          OUT[q] = (uint8_t)(br + (((r - br) * cov) >> 8));
          OUT[q + 1] = (uint8_t)(bg + (((g - bg) * cov) >> 8));
          OUT[q + 2] = (uint8_t)(bb + (((b - bb) * cov) >> 8));
        }
      }
    }
  }
}

static void render() {
  // the flakes drawn on the last frame come off first, the newest first
  for (int32_t i = nund - 1; i >= 0; i--) {
    const int q = uq[i];
    OUT[q] = (uint8_t)ur[i];
    OUT[q + 1] = (uint8_t)ug[i];
    OUT[q + 2] = (uint8_t)ub[i];
  }
  nund = 0;
  // half the rows are painted each frame, the even ones on one frame and the odd ones on the next: a stone moves about a twentieth of an LED a frame
  half ^= 1;
  paint(half);
  // flakes over everything, each remembering what it covers
  for (int f = 0; f < MAXF; f++) {
    const int32_t l = fl[f];
    if (l <= 0) continue;
    const int32_t x = fx[f] >> 12;
    const int32_t y = fy[f] >> 12;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int q = (y * W + x) * 3;
    const int32_t n = nund++;
    uq[n] = q;
    ur[n] = OUT[q];
    ug[n] = OUT[q + 1];
    ub[n] = OUT[q + 2];
    const int32_t hot = l > 200 ? (l - 200) * 4 : 0;
    const int32_t r = OUT[q] + ((fr[f] * l) >> 8) + hot;
    const int32_t g = OUT[q + 1] + ((fg[f] * l) >> 8) + hot;
    const int32_t b = OUT[q + 2] + ((fb[f] * l) >> 8) + hot;
    OUT[q] = (uint8_t)(r > 255 ? 255 : r);
    OUT[q + 1] = (uint8_t)(g > 255 ? 255 : g);
    OUT[q + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &chipsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stoneK, 0.0f, 2.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &breaksK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &crowdK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
  render();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      PFCanvas::setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Attrition
