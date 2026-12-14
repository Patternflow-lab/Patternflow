// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: S-Stars
// Author:  patternflow-lab
// Lineage: original, pattern round 471; the S-stars round Sagittarius A*, their Kepler orbits and the Schwarzschild precession of S2 (Reinhard Genzel's group with the VLT and GRAVITY, Andrea Ghez's group with Keck, 1992-2020), the gas cloud G2 (Stefan Gillessen and others, 2012) and the hot spot seen to orbit the hole (GRAVITY, 2018), all from memory
// Twin:    incoming/pattern-study/patterns/s-stars.js (the JavaScript is the source of truth)
//
// The device's copy of S-Stars, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, first lets every lit LED of the trail planes lose
// its share (two 64-bit multiplies), then moves the 24 stars: Kepler's equation
// by four Newton steps from the last step's E, each two reads of the sine table
// between entries and one of a table of 2^28 over (1 - e cos E); the orbit's
// axes from four sine reads; and the path since the last step cut into pieces
// at most 0.3 LEDs long, each placed with two sine reads and two table reads for
// its speed along the line of sight and its depth in the well, and laid into
// the light and light-times-colour planes as a box over nine LEDs. Up to twelve
// clouds of 64 grains take one Newton step a grain and are placed the same way,
// and half the grains lay a box into the trail planes each step. A frame adds
// each head and grain as a box into a second pair of planes, then reads every
// LED: the two pairs summed, one division for its colour, the tone table, the
// ramp and the least step that colour needs to show. The four planes (128 KB)
// and the grains (24 KB) are allocated once in setup(), which also builds the
// sine, tone, ramp, box and trail tables.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SStars {
const char* NAME = "S-Stars";
const char* const KNOB_LABELS[4] = {"Plunge", "Trail", "Disk", "Infall"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t CX8 = 8064;  // the hole, at LED 31.5, 63.5, in 256ths of an LED
constexpr int32_t CY8 = 16256;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 600;     // steps run before the first frame, 10 s
constexpr int NS = 24;           // stars
constexpr int NC = 12;           // clouds at once, at most
constexpr int NG = 64;           // grains in a cloud
constexpr int32_t Q20 = 1048576;  // E and M in 2^20 of a turn
constexpr int32_t M20 = Q20 - 1;

float plungeK = 0.0f, trailK = 2.0f, diskK = 0.0f, infallK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RB[256];
static uint8_t FL[256];
static int32_t KW[64 * 9];
static int32_t DK[65];
static int32_t RD[2049];
static uint8_t GR[800];

// the stars: semi-major axis, eccentricity at Plunge 0 and the most it takes, mean anomaly and its step, E, the
// argument of the closest pass, tilt and node at random and in the disk, light, sqrt(20 / a)
static int32_t sa[NS], sb[NS], sx[NS];
static uint32_t sM[NS], sdM[NS];
static int32_t sE[NS];
static uint32_t sw[NS];
static int32_t si0[NS], sn0[NS], sid[NS], snd[NS], sl[NS], sf[NS];
// what the knobs set, kept from the last step: eccentricity, sqrt(1 - e^2) and the turn of the orbit a pass
static int32_t se[NS], ss[NS], sp[NS];
// the head as the last step left it
static int32_t hx[NS], hy[NS], hc[NS], hl[NS];
// the clouds
static uint8_t cOn[NC];
static int32_t ca[NC], ce[NC], cs[NC], ci[NC], cn[NC];
static uint32_t cw[NC], cp[NC], cd[NC];
static int32_t cm[NC];
// the grains
static int32_t* ga = nullptr;
static uint32_t* gM = nullptr;
static uint32_t* gdM = nullptr;
static int32_t* gE = nullptr;
static int32_t* gx = nullptr;
static int32_t* gy = nullptr;
static int32_t* gc = nullptr;
static int32_t* gl = nullptr;
// the trail planes and this frame's planes
static int32_t* TL = nullptr;
static int32_t* TC = nullptr;
static int32_t* HL = nullptr;
static int32_t* HC = nullptr;

static int32_t BA[6];
static int32_t PO[3];

static uint32_t seed = 1;
static int32_t cwait = 0, fl = 0, fwait = 0;
static int32_t nStep = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;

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
// a draw near a bell curve, standard deviation 4096
static inline int32_t gauss() {
  int32_t g = (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g -= 8190;
  return (g * 1773) >> 10;
}
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t COSI(int32_t a) { return SIN[(a + 1024) & 4095]; }
// division rounding down, as the JavaScript's Math.floor does for a negative share
static inline int32_t fdiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}
static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t lo = 0;
  int64_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}
// sine of an angle in 2^20 of a turn, read between the table's entries
static inline int32_t sin20(int32_t a) {
  const int32_t i = (a >> 8) & 4095;
  const int32_t s0 = SIN[i];
  return s0 + (((SIN[(i + 1) & 4095] - s0) * (a & 255)) >> 8);
}
static inline int32_t cos20(int32_t a) { return sin20(a + 262144); }

// the angle in 65536ths of a turn, 0 to a half turn, whose cosine is c (Q14)
static int32_t acos16(int32_t c) {
  int32_t lo = 0;
  int32_t hi = 2048;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) >> 1;
    if (COSI(m) > c) lo = m;
    else hi = m;
  }
  return hi << 4;
}

// Newton's method on Kepler's equation from the guess E, for M and E in 2^20 of a turn and e in Q14
static int32_t kepler(int32_t M, int32_t e, int32_t E, int n) {
  for (int k = 0; k < n; k++) {
    int32_t f = E - (int32_t)(((int64_t)e * sin20(E) * 41722) >> 26) - M;
    f = ((f + 524288) & M20) - 524288;
    if (f > 131071) f = 131071;
    else if (f < -131071) f = -131071;
    const int32_t D = 16384 - ((e * cos20(E)) >> 14);
    E -= (int32_t)(((int64_t)f * RD[D >> 4]) >> 14);
  }
  return E & M20;
}
// Danby's first guess
static inline int32_t guess(int32_t M, int32_t e) {
  const int32_t d = (e * 8865) >> 10;
  return (M + (sin20(M) >= 0 ? d : -d)) & M20;
}

// a step of mean anomaly, 2^32 of a turn, for a semi-major axis of a8 256ths of an LED: 12 s a turn at 20 LEDs
static uint32_t meanStep(int32_t a8) {
  const int64_t t = ((int64_t)5120 * 16384) / a8;
  const int64_t t15 = (t * isqrt(t * 16384)) / 16384;
  return (uint32_t)((5965232 * t15) / 16384);
}

static bool ready() { return ga && gM && gdM && gE && gx && gy && gc && gl && TL && TC && HL && HC; }

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int32_t k = 0; k < 4096; k++) TONE[k] = (uint8_t)((200 * isqrt(((int64_t)65536 * k) / (k + 240))) / 256);
  {
    static const int16_t ST[7][4] = {
        {0, 60, 100, 255},    {60, 110, 152, 255},  {118, 178, 205, 255}, {150, 232, 234, 246},
        {180, 255, 214, 158}, {215, 255, 142, 66},  {255, 232, 52, 24},
    };
    for (int k = 0; k < 6; k++) {
      const int32_t a = ST[k][0], b = ST[k + 1][0];
      for (int32_t i = a; i <= b; i++) {
        RR[i] = (uint8_t)(ST[k][1] + fdiv((ST[k + 1][1] - ST[k][1]) * (i - a), b - a));
        RG[i] = (uint8_t)(ST[k][2] + fdiv((ST[k + 1][2] - ST[k][2]) * (i - a), b - a));
        RB[i] = (uint8_t)(ST[k][3] + fdiv((ST[k + 1][3] - ST[k][3]) * (i - a), b - a));
      }
    }
  }
  // 2^28 over D taken in sixteenths, for the speed along the line of sight and the squeeze
  for (int32_t j = 0; j <= 2048; j++) RD[j] = 268435456 / (j * 16 + 8);
  // how far the light is shifted for its depth in the well, by its distance from the hole in eighths of an LED
  for (int32_t j = 0; j < 800; j++) {
    const int32_t r = j * 32 + 16;
    GR[j] = (uint8_t)(r < 270 ? 96 : imin(96, 26214400 / (r * r)));
  }
  // the panel shows nothing below 20 on the brightest channel: the least tone each colour needs to reach that
  for (int c = 0; c < 256; c++) {
    const int32_t m = imax(RR[c], imax(RG[c], RB[c]));
    FL[c] = (uint8_t)((5120 + m - 1) / m);
  }
  // a light is a box two LEDs wide centred on it: its share of each of the nine LEDs round it, for its place in
  // eighths of an LED
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) {
          const int32_t ox = imax(0, imin(fx + 16, i * 8 + 8) - imax(fx, i * 8));
          const int32_t oy = imax(0, imin(fy + 16, j * 8 + 8) - imax(fy, j * 8));
          KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
        }
  {
    // how much of a trail is kept each step: a half-life of 0.1 s times 3^(4 j / 64)
    int64_t h = (int64_t)100 * 65536;
    for (int j = 0; j <= 64; j++) {
      DK[j] = 65536 - (int32_t)(((int64_t)757100 * 65536) / h);
      h = (h * 70193) / 65536;
    }
  }
  if (!ga) {
    ga = (int32_t*)PFMem::alloc(NC * NG * sizeof(int32_t));
    gM = (uint32_t*)PFMem::alloc(NC * NG * sizeof(uint32_t));
    gdM = (uint32_t*)PFMem::alloc(NC * NG * sizeof(uint32_t));
    gE = (int32_t*)PFMem::alloc(NC * NG * sizeof(int32_t));
    gx = (int32_t*)PFMem::alloc(NC * NG * sizeof(int32_t));
    gy = (int32_t*)PFMem::alloc(NC * NG * sizeof(int32_t));
    gc = (int32_t*)PFMem::alloc(NC * NG * sizeof(int32_t));
    gl = (int32_t*)PFMem::alloc(NC * NG * sizeof(int32_t));
    TL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    TC = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    HL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    HC = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int p = 0; p < NPIX; p++) {
    TL[p] = 0;
    TC[p] = 0;
    HL[p] = 0;
    HC[p] = 0;
  }
  for (int g = 0; g < NC * NG; g++) {
    ga[g] = 0;
    gM[g] = 0;
    gdM[g] = 0;
    gE[g] = 0;
    gx[g] = 0;
    gy[g] = 0;
    gc[g] = 0;
    gl[g] = 0;
  }
  for (int c = 0; c < NC; c++) cOn[c] = 0;
  for (int i = 0; i < NS; i++) se[i] = -1;
  cwait = 0;
  fl = 0;
  fwait = 0;
  nStep = 0;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(plungeK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(trailK * 4096.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(diskK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(infallK * 4096.0f)));
}

static inline void box(int32_t* L, int32_t* C, int32_t X, int32_t Y, int32_t l, int32_t c) {
  const int32_t cx = (X >> 8) - 1;
  const int32_t cy = (Y >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const int kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 9;
  if (cx >= 0 && cy >= 0 && cx + 2 < W && cy + 2 < H) {
    // inside the panel: no edge to check
    const int32_t* kw = KW + kb;
    int32_t* ll = L + cy * W + cx;
    int32_t* lc = C + cy * W + cx;
    for (int32_t jy = 0; jy < 3; jy++) {
      for (int32_t jx = 0; jx < 3; jx++) {
        const int32_t e = (l * kw[jx]) >> 8;
        ll[jx] += e;
        lc[jx] += e * c;
      }
      kw += 3;
      ll += W;
      lc += W;
    }
    return;
  }
  for (int32_t jy = 0; jy < 3; jy++) {
    const int32_t y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (int32_t jx = 0; jx < 3; jx++) {
      const int32_t x = cx + jx;
      if (x < 0 || x >= W) continue;
      const int32_t e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e == 0) continue;
      L[y * W + x] += e;
      C[y * W + x] += e * c;
    }
  }
}

// the eccentricity Plunge gives star i
static int32_t eccOf(int i) {
  const int32_t P = k1V;
  const int32_t b = sb[i];
  const int32_t em = sx[i];
  int32_t e = P >= 0 ? b + (((em - b) * P) >> 12) : (b * (4096 + P)) >> 12;
  if (e < 400) e = 400;
  // the closest pass is 1.6 LEDs out
  const int32_t lim = 16384 - (410 * 16384) / sa[i];
  if (e > lim) e = lim;
  if (e > em) e = em;
  return e;
}

// the orbit's two axes on the sky and in depth (Q14): A along the closest pass, B a quarter turn on
static void basis(int32_t inc, int32_t node, uint32_t w32) {
  const int32_t cI = COSI(inc >> 4);
  const int32_t sI = SIN[(inc >> 4) & 4095];
  const int32_t cN = COSI(node >> 4);
  const int32_t sN = SIN[(node >> 4) & 4095];
  const int32_t px = cN;
  const int32_t py = sN;
  const int32_t qx = (-sN * cI) >> 14;
  const int32_t qy = (cN * cI) >> 14;
  const int32_t qz = sI;
  const int32_t wa = (int32_t)(w32 >> 20);
  const int32_t cW = COSI(wa);
  const int32_t sW = SIN[wa];
  BA[0] = (px * cW + qx * sW) >> 14;
  BA[1] = (py * cW + qy * sW) >> 14;
  BA[2] = (qz * sW) >> 14;
  BA[3] = (qx * cW - px * sW) >> 14;
  BA[4] = (qy * cW - py * sW) >> 14;
  BA[5] = (qz * cW) >> 14;
}

// where E puts a body on the current basis, and the colour of its light
static void place(int32_t E, int32_t a8, int32_t e, int32_t s, int32_t fa, int32_t c0) {
  const int32_t c = cos20(E);
  const int32_t sn = sin20(E);
  const int32_t x = (a8 * (c - e)) >> 14;
  const int32_t y = (((a8 * s) >> 14) * sn) >> 14;
  PO[0] = CX8 + ((BA[0] * x + BA[3] * y) >> 14);
  PO[1] = CY8 + ((BA[1] * x + BA[4] * y) >> 14);
  // the speed along the line of sight over the mean speed, Q14
  const int32_t D = 16384 - ((e * c) >> 14);
  const int32_t w = (-BA[2] * sn + BA[5] * ((s * c) >> 14)) >> 14;
  int32_t v = (int32_t)(((int64_t)w * RD[D >> 4]) >> 14);
  if (v > 90000) v = 90000;
  else if (v < -90000) v = -90000;
  v = (v * fa) >> 14;
  // and the distance from the hole, for the climb out of the well
  const int32_t r8 = (a8 * D) >> 14;
  const int32_t g = GR[r8 >> 5];
  int32_t k = c0 + ((v * 36) >> 14) + g;
  if (k < 0) k = 0;
  else if (k > 255) k = 255;
  PO[2] = k;
}

static void initStars() {
  // semi-major axes spaced evenly in log from 12 to 46 LEDs and shuffled, each moved a little
  int32_t as[NS];
  int64_t a = (int64_t)3072 * 65536;
  for (int i = 0; i < NS; i++) {
    as[i] = (int32_t)(a / 65536);
    a = (a * 69478) / 65536;
  }
  for (int i = NS - 1; i > 0; i--) {
    const int32_t j = rndInt(i + 1);
    const int32_t t = as[i];
    as[i] = as[j];
    as[j] = t;
  }
  for (int i = 0; i < NS; i++) {
    const int32_t a8 = as[i] + fdiv(as[i] * (rndInt(2048) - 1024), 32768);
    sa[i] = a8;
    sb[i] = (int32_t)isqrt((int64_t)rndInt(65536) << 12);  // a thermal spread: e^2 even
    sx[i] = 15900 - rndInt(512);
    sM[i] = nextR();
    sdM[i] = meanStep(a8);
    sw[i] = nextR();
    si0[i] = acos16(16384 - rndInt(32768));
    sn0[i] = rndInt(65536);
    sid[i] = 12743 + ((gauss() * 728) >> 12);
    snd[i] = (16384 + ((gauss() * 1092) >> 12)) & 65535;
    const int32_t r1 = rndInt(256);
    const int32_t r2 = rndInt(256);
    sl[i] = 90 + ((r1 * r2 * 165) >> 16);
    sf[i] = (int32_t)isqrt(((int64_t)5120 * 16384 * 16384) / a8);
    sE[i] = -1;
  }
}

// a cloud falls in from beyond the panel; lead is the share of a turn it starts before the closest pass
static void spawnCloud(uint32_t lead) {
  int k = -1;
  for (int c = 0; c < NC && k < 0; c++)
    if (!cOn[c]) k = c;
  if (k < 0) return;
  const int32_t a8 = 5120 + rndInt(2560);
  const int32_t e = 15000 + rndInt(600);
  cOn[k] = 1;
  ca[k] = a8;
  ce[k] = e;
  cs[k] = (int32_t)isqrt((int64_t)16384 * 16384 - (int64_t)e * e);
  ci[k] = acos16(16384 - rndInt(32768));
  cn[k] = rndInt(65536);
  cw[k] = nextR();
  const uint32_t M0 = 0u - lead;
  cp[k] = 1631000000u - lead;
  cd[k] = meanStep(a8);
  // the more gas falls in the bigger the clouds: at Infall 1 twice the light, spread 2.5 times as wide across the
  // orbit and twice as far along it
  const int32_t sz = 4096 + ((k4V * 6144) >> 12);
  const int32_t sm = (15729 * (4096 + k4V)) >> 12;
  cm[k] = 1000 + ((1000 * k4V) >> 12);
  for (int j = 0; j < NG; j++) {
    const int g = k * NG + j;
    const int32_t gg = a8 + ((fdiv(gauss() * a8, 102400) * sz) >> 12);
    ga[g] = gg;
    gM[g] = M0 + (uint32_t)(gauss() * sm);
    gdM[g] = meanStep(gg);
    const int32_t M = (int32_t)(gM[g] >> 12);
    gE[g] = kepler(M, e, guess(M, e), 8);
    gl[g] = 0;
  }
}

// steps between clouds: 40 s at the opening, 2 s at Infall 1
static inline int32_t cloudWait() {
  const int32_t u = 4096 - k4V;
  return 120 + (2520 * ((u * u) >> 12)) / 4096;
}

static void step() {
  const int64_t dk = DK[k2V >> 8];
  for (int p = 0; p < NPIX; p++) {
    if (TL[p] == 0) continue;
    TL[p] = (int32_t)(((int64_t)TL[p] * dk) >> 16);
    // the colour goes with the last of the light, so a new light is not tinted by an old one
    TC[p] = TL[p] == 0 ? 0 : (int32_t)(((int64_t)TC[p] * dk) >> 16);
  }
  const int32_t k3 = k3V;
  for (int i = 0; i < NS; i++) {
    const int32_t a8 = sa[i];
    const int32_t e = eccOf(i);
    if (e != se[i]) {
      se[i] = e;
      ss[i] = (int32_t)isqrt((int64_t)16384 * 16384 - (int64_t)e * e);
      // the orbit turns forward 0.48 / p of a turn a pass, p the semi-latus rectum in LEDs, at most 0.12
      const int32_t lr = (int32_t)(((int64_t)a8 * (268435456 - e * e)) / 268435456);
      sp[i] = imin(7864, 8010240 / imax(1, lr));
    }
    const int32_t s = ss[i];
    const int32_t inc = si0[i] + (((sid[i] - si0[i]) * k3) >> 12);
    const int32_t dn = ((snd[i] - sn0[i] + 32768) & 65535) - 32768;
    const int32_t node = (sn0[i] + ((dn * k3) >> 12)) & 65535;
    const uint32_t dM = sdM[i];
    sw[i] += (uint32_t)(((uint64_t)dM * (uint32_t)sp[i]) >> 16);
    basis(inc, node, sw[i]);
    sM[i] += dM;
    const int32_t M = (int32_t)(sM[i] >> 12);
    const int32_t E0 = sE[i];
    int32_t E;
    if (E0 < 0) {
      E = kepler(M, e, guess(M, e), 8);
    } else {
      const int32_t D0 = 16384 - ((e * cos20(E0)) >> 14);
      E = kepler(M, e, (E0 + ((int32_t)(dM >> 12) * 16384) / D0) & M20, 4);
    }
    sE[i] = E;
    const int32_t fa = sf[i];
    const int32_t lum = sl[i];
    // the path since the last step, in pieces of at most 0.3 LEDs along the ellipse
    if (E0 >= 0) {
      const int32_t dE = (E - E0) & M20;
      if (dE < 262144) {
        int32_t ns = 1 + (int32_t)(((int64_t)dE * a8 * 42) >> 29);
        if (ns > 80) ns = 80;
        place(E0, a8, e, s, fa, 118);
        int32_t px = PO[0];
        int32_t py = PO[1];
        for (int32_t k = 1; k <= ns; k++) {
          place((E0 + (dE * k) / ns) & M20, a8, e, s, fa, 118);
          const int32_t dx = iabs(PO[0] - px);
          const int32_t dy = iabs(PO[1] - py);
          const int32_t len = dx > dy ? dx + (dy >> 1) : dy + (dx >> 1);
          px = PO[0];
          py = PO[1];
          const int32_t l = (lum * len * 3) >> 4;
          if (l > 0) box(TL, TC, px, py, l, PO[2]);
        }
      }
    }
    place(E, a8, e, s, fa, 118);
    hx[i] = PO[0];
    hy[i] = PO[1];
    hc[i] = PO[2];
    hl[i] = lum * 24;
  }
  // the clouds
  for (int c = 0; c < NC; c++) {
    if (!cOn[c]) continue;
    cp[c] += cd[c];
    const uint32_t prog = cp[c];
    // in over the first 6% of the way, out from 80% to 95%
    if (prog >= 4080218931u) {
      cOn[c] = 0;
      for (int j = 0; j < NG; j++) gl[c * NG + j] = 0;
      continue;
    }
    int32_t fade = 4096;
    if (prog < 257698038u) fade = (int32_t)(prog / 62915u);
    else if (prog > 3435973836u) fade = (int32_t)((4080218931u - prog) / 157286u);
    const int32_t e = ce[c];
    const int32_t s = cs[c];
    basis(ci[c], cn[c], cw[c]);
    for (int j = 0; j < NG; j++) {
      const int g = c * NG + j;
      const int32_t gg = ga[g];
      const uint32_t dM = gdM[g];
      gM[g] += dM;
      const int32_t E0 = gE[g];
      const int32_t D0 = 16384 - ((e * cos20(E0)) >> 14);
      const int32_t E = kepler((int32_t)(gM[g] >> 12), e, (E0 + (int32_t)(((int64_t)(dM >> 12) * RD[D0 >> 4]) >> 14)) & M20, 1);
      gE[g] = E;
      place(E, gg, e, s, 4096, 150);
      // squeezed near the hole the gas shines up to three times brighter
      const int32_t D = 16384 - ((e * cos20(E)) >> 14);
      const int32_t hq = imin(49152, RD[D >> 4]);
      const int32_t gln = (((cm[c] * fade) >> 12) * hq) >> 14;
      // and leaves its light along the way it went, as the stars do, half the grains on one step and half on the next
      if (gl[g] > 0 && ((j ^ nStep) & 1) == 0) {
        const int32_t dx = iabs(PO[0] - gx[g]);
        const int32_t dy = iabs(PO[1] - gy[g]);
        int32_t len = dx > dy ? dx + (dy >> 1) : dy + (dx >> 1);
        if (len > 1536) len = 1536;
        const int32_t l = (gln * len) >> 8;
        if (l > 0) box(TL, TC, PO[0], PO[1], l, PO[2]);
      }
      gx[g] = PO[0];
      gy[g] = PO[1];
      gc[g] = PO[2];
      gl[g] = gln;
    }
  }
  if (k4V > 0 && --cwait <= 0) {
    spawnCloud(1631000000u);
    cwait = (cloudWait() * (2458 + rndInt(3277))) / 4096;
  }
  // the hole flares now and then
  if (fl > 0) fl--;
  else if (--fwait <= 0) {
    fl = 240;
    fwait = 1500 + rndInt(2100);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &plungeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &trailK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &diskK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &infallK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    initStars();
    for (int p = 0; p < NPIX; p++) {
      TL[p] = 0;
      TC[p] = 0;
    }
    cwait = cloudWait() >> 1;
    fwait = PRE + 300;
    for (int32_t k = 0; k < PRE; k++) {
      step();
      nStep++;
    }
    // the first cloud is a few seconds from the hole when the picture opens
    if (k4V > 0) spawnCloud(380000000u);
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
    nStep = (nStep + 1) % 262144;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < NS; i++) box(HL, HC, hx[i], hy[i], hl[i], hc[i]);
  for (int g = 0; g < NC * NG; g++)
    if (gl[g] > 0) box(HL, HC, gx[g], gy[g], gl[g], gc[g]);
  // a flare: the hole's own glow and a hot spot circling 1.75 LEDs out once in 1.4 s
  if (fl > 0) {
    const int32_t env = SIN[(fl * 2048) / 240];
    const int32_t e2 = (env * env) >> 14;
    const int32_t ph = (nStep * 49) & 4095;
    const int32_t c = COSI(ph);
    box(HL, HC, CX8 + ((448 * c) >> 14), CY8 + ((390 * SIN[ph]) >> 14), (2600 * e2) >> 14, 150 - ((c * 40) >> 14));
    box(HL, HC, CX8, CY8, (900 * e2) >> 14, 170);
  }
  for (int p = 0; p < NPIX; p++) {
    const int32_t v = TL[p] + HL[p];
    const int32_t cs2 = TC[p] + HC[p];
    HL[p] = 0;
    HC[p] = 0;
    if (v <= 0) continue;
    const int32_t t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 8) continue;
    const int32_t c = imin(255, cs2 / v);
    const int32_t f = FL[c];
    if (t0 < (f >> 1)) continue;
    const int32_t t = t0 < f ? f : t0;
    PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)((RR[c] * t) >> 8), (uint8_t)((RG[c] * t) >> 8), (uint8_t)((RB[c] * t) >> 8));
  }
  PFCanvas::present();
}
}  // namespace SStars
