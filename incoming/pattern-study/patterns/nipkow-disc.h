// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Nipkow Disc
// Author:  patternflow-lab
// Lineage: Nipkow disc, Paul Nipkow, 1884; the scene, the persistence and the drawing original, pattern round 332
// Twin:    incoming/pattern-study/patterns/nipkow-disc.js (the JavaScript is the source of truth)
//
// The device's copy of Nipkow Disc, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing is stamped dot by dot. Each LED keeps the time it was last
// scanned and the brightness it was given, and one pass over the LEDs does
// both jobs: a LED's distance from the disc centre (a table setup() builds)
// gives its scan line by one multiply, a compare against that hole's angle
// says whether the hole crossed it since the last frame (a few per cent of the
// LEDs, one in fifty at the opening), and a LED the hole did cross asks the
// hidden scene for its brightness: sixteen soft shapes, most of them rejected
// by one compare. The fade is not a pass over the frame: a LED's age indexes a
// 3072-entry table that is rebuilt only when Decay moves. After setup() no
// libm call runs, nothing is allocated, the statics come to about 16 KB, and
// four tables of 8192 LEDs (distance, angle, time, brightness) come from
// PFMem. The clocks are 32-bit integers that wrap by themselves. A LED's ring
// is read at its radius plus a shift that Slip sets from its angle and its
// distance from the middle ring, so Slip costs two multiplies a LED and the
// rings slant and fan. The first frame, and a turn of Holes or Aperture, refill
// the picture as the disc would have drawn it by now: a slice a frame, at most
// 2048 LEDs looked at and 160 scene reads, so the panel draws itself in from
// the top over about half a second and no frame is much longer than the
// rest. The board time is 5.7 to 6.7 ms at every end of every knob and the
// worst of the first twelve frames is under 10 ms.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NipkowDisc {
const char* NAME = "Nipkow Disc";
const char* const KNOB_LABELS[4] = {"Slip", "Holes", "Decay", "Aperture"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr float CX = -30.0f;
constexpr float CY = 62.0f;
constexpr int NP = 16;
constexpr int NLEV = 12;
constexpr int DECN = 3072;
constexpr int GN = 96;
constexpr uint32_t RATE = 2863u;
constexpr int REVQ = (int)((4294967296ull * 256ull) / ((uint64_t)RATE * 4096ull));

// knobs, opening where the Lab opens them
float slip = 0.0f;
float holes = 10.0f;
float decay = 0.0f;
float aperture = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint16_t EXPT[2048];   // 65535 * exp(-i / 256)
uint8_t GAUSS[GN];     // 255 * exp(-i / 16)
uint8_t RAMP[256 * 3];
int32_t BLUR16[NLEV];
int32_t DEC_S[49];
int32_t HEAD_S = 0;
uint16_t dec[DECN];

uint16_t* R16 = nullptr;   // each LED's distance from the disc centre, 1/16 LED
uint16_t* A16 = nullptr;   // and its angle, 1/65536 turn
uint16_t* stamp = nullptr; // when it was last scanned, 1/244 s
uint8_t* val = nullptr;    // and how bright it was made
int RLO16 = 1 << 30, RHI16 = 0, SPAN16 = 1, RMID16 = 0;
constexpr int FILLSCAN = 2048;   // LEDs a refill frame looks at
constexpr int FILLSC = 160;      // and scene reads it may make

// the hidden scene: sixteen soft shapes in the disc's own frame (angle round the centre, distance from it).
// Each glides to a new place chosen at random, 4 to 8 s a glide, and breathes on a clock of its own.
// distance LED and how far it ranges, radial width and width along the line (1/16 LED), gain Q8, breathing rate
const int PR0[NP] = {70, 95, 78, 58, 90, 64, 102, 84, 106, 72, 52, 80, 66, 98, 74, 92};
const int PRH[NP] = {28, 20, 32, 18, 26, 24, 16, 30, 14, 22, 16, 24, 20, 14, 26, 12};
const int PWA[NP] = {200, 160, 608, 72, 260, 120, 340, 720, 80, 180, 140, 220, 144, 96, 544, 56};
const int PWB[NP] = {220, 160, 90, 400, 280, 120, 140, 70, 440, 200, 180, 180, 144, 96, 56, 288};
const int PGN[NP] = {218, 333, 205, 205, 218, 358, 205, 230, 205, 243, 307, 230, 218, 358, 230, 205};
const uint32_t RATE_B[NP] = {313, 439, 271, 479, 353, 457, 293, 389, 331, 463, 251, 419, 367, 281, 431, 347};
const uint32_t RATE_G[NP] = {211, 349, 257, 389, 227, 331, 281, 359, 241, 373, 263, 317, 223, 397, 277, 337};

bool ready = false, needFill = true;
int fillNext = NPX;
int N = 0, L = -1, dIdx = -1, slipQ = 0;
uint32_t clk = 0, P = 0, roll = 0;
int lastTick = 0;
uint32_t ph[2 * NP + 8];
int fromA[NP], toA[NP], dA[NP], fromR[NP], toR[NP], dR[NP], tt[NP], dur[NP];
int pAng[NP], pR[NP], pIA[NP], pIB[NP], pG[NP];
int head[32], sweep[32], invT[32], dlt[32], lastHead[32];
uint8_t wt[64];

inline int isqrt(int n) {
  int x = 0;
  for (int b = 1 << 15; b > 0; b >>= 1) {
    const int t = x + b;
    if (t * t <= n) x = t;
  }
  return x;
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 2048; i++) EXPT[i] = (uint16_t)PFMath::ifloor(65535.0f * expf(-(float)i / 256.0f) + 0.5f);
  for (int i = 0; i < GN; i++) GAUSS[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-(float)i / 16.0f) + 0.5f);
  for (int i = 0; i <= 48; i++) DEC_S[i] = PFMath::ifloor(4096.0f / (0.22f * powf(8.2f, powf((float)i / 48.0f, 0.85f))) + 0.5f);
  HEAD_S = PFMath::ifloor(4096.0f / 0.045f + 0.5f);
  for (int l = 0; l < NLEV; l++) BLUR16[l] = l * 20;

  // from a lit level to a colour: hot pink, hot orange, near white
  static const int KEY[8][4] = {
      {0, 0, 0, 0}, {16, 95, 8, 48}, {40, 175, 24, 82}, {80, 240, 50, 88}, {120, 255, 92, 58}, {170, 255, 150, 60}, {215, 255, 205, 140}, {255, 255, 240, 225}};
  for (int s = 0; s + 1 < 8; s++) {
    const int i0 = KEY[s][0], r0 = KEY[s][1], g0 = KEY[s][2], b0 = KEY[s][3];
    const int i1 = KEY[s + 1][0], r1 = KEY[s + 1][1], g1 = KEY[s + 1][2], b1 = KEY[s + 1][3];
    for (int i = i0; i <= i1; i++) {
      const int f = ((i - i0) * 256) / (i1 - i0);
      RAMP[i * 3] = (uint8_t)(r0 + (((r1 - r0) * f) >> 8));
      RAMP[i * 3 + 1] = (uint8_t)(g0 + (((g1 - g0) * f) >> 8));
      RAMP[i * 3 + 2] = (uint8_t)(b0 + (((b1 - b0) * f) >> 8));
    }
  }

  R16 = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  A16 = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  stamp = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  val = (uint8_t*)PFMem::alloc(NPX);
  if (!R16 || !A16 || !stamp || !val) {
    R16 = nullptr;
    return;
  }
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const float dx = (float)x + 0.5f - CX;
      const float dy = (float)y + 0.5f - CY;
      const int r = PFMath::ifloor(16.0f * sqrtf(dx * dx + dy * dy) + 0.5f);
      const int a = PFMath::ifloor(atan2f(dy, dx) * (65536.0f / TWO_PI) + 0.5f) & 0xffff;
      R16[y * FRAME_W + x] = (uint16_t)r;
      A16[y * FRAME_W + x] = (uint16_t)a;
      if (r < RLO16) RLO16 = r;
      if (r > RHI16) RHI16 = r;
    }
  RHI16 += 1;
  SPAN16 = RHI16 - RLO16;
  RMID16 = RLO16 + (SPAN16 >> 1);
  for (int i = 0; i < NPX; i++) {
    stamp[i] = 0;
    val[i] = 0;
  }
}

// the hole's footprint across a scan line, 1/8 LED steps out from the line's centre. Lines that would leave
// less than a LED and a half between them are drawn merged, so a fine raster is a soft one and not a hatch.
inline void buildHole() {
  const int half = SPAN16 / (4 * N);
  int rho = 8 + 4 * L;
  if (2 * half - 2 * rho < 13) rho = half + 4;
  for (int i = 0; i < 64; i++) {
    const int x = rho + 4 - i;
    int t = x < 0 ? 0 : x > 8 ? 8 : x;
    t = t * 32;
    wt[i] = (uint8_t)(t >= 256 ? 255 : (t * t * (768 - 2 * t)) >> 16);
  }
}

inline void buildDecay(int di) {
  const int s = DEC_S[di];
  for (int a = 0; a < DECN; a++) {
    const int j = (a * s) >> 12;
    const int m = j >= 2048 ? 0 : EXPT[j];
    const int jh = (a * HEAD_S) >> 12;
    const int h = EXPT[jh >= 2048 ? 2047 : jh];
    dec[a] = (uint16_t)((m * (383 + (h >> 10))) >> 16);
  }
}

// where shape i goes next: an angle within 0.3 turn of the window's middle (the window as the roll has
// left it), a distance within its range, and 4 to 8 s to get there
inline void pick(int i) {
  fromA[i] = toA[i];
  fromR[i] = toR[i];
  {
    const int r1 = (int)(esp_random() >> 16);
    const int r2 = (int)(esp_random() >> 16);
    toA[i] = ((int)(roll >> 16) + 270 + (((r1 + r2 - 65535) * 19661) >> 16)) & 0xffff;
  }
  toR[i] = PR0[i] * 16 + ((((int)(esp_random() >> 16) - 32768) * PRH[i] * 16) >> 15);
  dur[i] = 4000000 + (int)(esp_random() >> 16) * 61;
  dA[i] = (int)(int16_t)(toA[i] - fromA[i]);
  dR[i] = toR[i] - fromR[i];
  tt[i] = 0;
}

inline void init() {
  ready = true;
  P = esp_random();
  for (int i = 0; i < 2 * NP + 8; i++) ph[i] = esp_random();
  for (int i = 0; i < NP; i++) {
    toA[i] = (int)(esp_random() >> 16);
    toR[i] = PR0[i] * 16;
    pick(i);
    tt[i] = ((int)(esp_random() >> 16) * (dur[i] >> 10)) / 64;   // part way through the first glide
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &slip, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &holes, 10.0f, 32.0f, 22.0f / 48.0f);
  PFParams::apply(input, 2, &decay, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &aperture, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!R16) return;
  if (!ready) init();

  const float sl = PFMath::clamp(slip, -1.0f, 1.0f);
  int n = PFMath::ifloor(holes + 0.5f);
  n = n < 10 ? 10 : n > 32 ? 32 : n;
  const float dc = PFMath::clamp(decay, -1.0f, 1.0f);
  const float ap = PFMath::clamp(aperture, 0.0f, 1.0f);
  slipQ = PFMath::ifloor(sl * 4096.0f);
  const int di = PFMath::ifloor((dc + 1.0f) * 24.0f + 0.5f);
  int lv = PFMath::ifloor(ap * 12.0f);
  lv = lv > NLEV - 1 ? NLEV - 1 : lv;
  if (di != dIdx) {
    dIdx = di;
    buildDecay(di);
  }
  if (n != N || lv != L) {
    N = n;
    L = lv;
    needFill = true;
    buildHole();
  }

  uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  us = us > 250000u ? 250000u : us;
  clk += us;
  const int wow = ((SIN[ph[NP + 2] >> 22] * 60) >> 14) + ((SIN[ph[NP + 3] >> 22] * 35) >> 14);
  P += us * (uint32_t)((int)RATE + wow);
  for (int i = 0; i < NP; i++) ph[i] += us * RATE_B[i];
  ph[NP] += us * 53u;
  ph[NP + 1] += us * 79u;
  ph[NP + 2] += us * 103u;
  ph[NP + 3] += us * 187u;
  ph[NP + 4] += us * 139u;
  ph[NP + 5] += us * 61u;
  ph[NP + 6] += us * 97u;
  ph[2 * NP + 7] += us * 71u;
  for (int i = 0; i < NP; i++) ph[NP + 7 + i] += us * RATE_G[i];
  roll += (uint32_t)((((int32_t)us * slipQ) >> 12) * (645 + ((SIN[ph[NP + 4] >> 22] * 260) >> 14)));

  // the scene as it stands now, blurred by the aperture
  const int bl = BLUR16[L];
  for (int i = 0; i < NP; i++) {
    tt[i] += (int)us;
    if (tt[i] >= dur[i]) {
      tt[i] -= dur[i];
      pick(i);
    }
    const int s = ((tt[i] >> 10) << 12) / (dur[i] >> 10);
    const int e = (((s * s) >> 12) * (12288 - 2 * s)) >> 12;
    pAng[i] = (fromA[i] + ((dA[i] * e) >> 12)) & 0xffff;
    pR[i] = fromR[i] + ((dR[i] * e) >> 12);
    const int br = SIN[ph[i] >> 22];
    const int a16 = PWA[i] + ((PWA[i] * br) >> 16);
    const int b16 = PWB[i] + ((PWB[i] * br) >> 16);
    const int A2 = isqrt(a16 * a16 + bl * bl);
    const int B2 = isqrt(b16 * b16 + bl * bl);
    pIA[i] = 16384 / A2;
    pIB[i] = 16384 / B2;
    // blurring a shape spreads it and lowers its peak by the ratio of the areas; a quarter of that is given back
    const int q = (a16 * b16 * 1024) / (A2 * B2);
    const int q2 = isqrt(q * 1024);
    const int q4 = isqrt(q2 * 1024);
    const int gm = 192 + ((SIN[ph[NP + 7 + i] >> 22] * 64) >> 14);   // each shape also fades in and out
    pG[i] = ((((PGN[i] * ((q2 * q4) >> 10)) >> 10)) * gm) >> 8;
  }
}

// brightness 0..255 of the hidden scene at distance r (1/16 LED) and angle a
inline int scene(int r, int a) {
  int acc = 0;
  for (int i = 0; i < NP; i++) {
    const int u = ((r - pR[i]) * pIA[i]) >> 10;
    if (u * u >= GN * 16) continue;
    const int da = (int)(int16_t)(a - pAng[i]);
    const int s = (((r * da) >> 6) * 402) >> 16;
    const int v = (s * pIB[i]) >> 10;
    const int idx = (u * u + v * v) >> 4;
    if (idx >= GN) continue;
    acc += (pG[i] * GAUSS[idx]) >> 8;
  }
  acc = ((acc - 22) * 350) >> 8;
  acc = acc < 0 ? 16 : acc + 16;
  return acc > 255 ? 255 : acc;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!R16 || !ready) {
    PFCanvas::present();
    return;
  }
  const int nowTick = (int)((clk >> 12) & 0xffffu);
  const bool fill = needFill;
  if (fill) {
    needFill = false;
    fillNext = 0;
  }
  const int dTick = fill ? 0 : (nowTick - lastTick) & 0xffff;
  const uint32_t step = (uint32_t)(4294967296ull / (uint64_t)N);
  const int M = (N * 16777216) / SPAN16;
  const int P16q = (SPAN16 * 256) / N;
  const int rollT = (int)((roll >> 16) & 0xffffu);
  const int wob = ((SIN[ph[NP] >> 22] + SIN[ph[NP + 1] >> 22]) * 3277) >> 14;
  const int sq = slipQ;
  // Slip also winds the holes' rings into a spiral and fans them: a LED's ring is read at the radius it has
  // plus a shift that grows with its angle round the window (tilt) and with its distance from the middle ring
  // (fan), so the lines slant, bunch and spread. Both are zero at Slip 0.
  const int fq = (sq * (992 + ((SIN[ph[2 * NP + 7] >> 22] * 432) >> 14))) >> 12;
  const int tc = (P16q * fq) >> 16;
  const int fc = (sq * 1420) >> 12;
  const int NU = N << 8;
  for (int k = 0; k < N; k++) {
    const uint32_t off = (uint32_t)k * step;
    // each hole sits a little off its place, and wanders: a hand-cut disc
    const int j = ((SIN[(ph[NP + 5] + (uint32_t)k * 0x9e3779b9u) >> 22] * 1300) >> 14) + ((SIN[(ph[NP + 6] + (uint32_t)k * 0x7f4a7c15u) >> 22] * 800) >> 14);
    const int now16 = (int)(((P + off) >> 16) + (uint32_t)j) & 0xffff;
    const int sw = fill ? 0 : (now16 - lastHead[k]) & 0xffff;
    lastHead[k] = now16;
    head[k] = now16;
    sweep[k] = sw;
    invT[k] = sw ? ((dTick << 16) / sw) : 0;
    const int shear = ((2 * k + 1 - N) * 9830) / N;
    dlt[k] = (rollT + ((sq * shear) >> 12) + ((sq * wob) >> 12)) & 0xffff;
  }
  lastTick = nowTick;

  if (fillNext < NPX) {
    // the picture as the disc would have drawn it by now: every LED, at the age its hole last crossed it
    // (all at once on the first frame, a slice a frame after Holes or Aperture moves)
    const int end = fillNext + FILLSCAN < NPX ? fillNext + FILLSCAN : NPX;
    int reads = 0;
    int i = fillNext;
    for (; i < end && reads < FILLSC; i++) {
      val[i] = 0;
      stamp[i] = 0;
      const int r = R16[i];
      const int a = A16[i];
      const int sa = (int)(int16_t)a;
      int d = r + ((sa * tc) >> 16) + ((((sa * (r - RMID16)) >> 8) * fc) >> 18) - RLO16;
      int u = (d * M) >> 16;
      u = u < 0 ? u + NU : u >= NU ? u - NU : u;
      const int k = u >> 8;
      const int f = (u & 255) - 128;
      const int af = f < 0 ? -f : f;
      const int w = wt[(af * P16q) >> 17];
      if (!w) continue;
      const int dl = (head[k] - a) & 0xffff;
      const int ageT = ((dl >> 4) * REVQ) >> 20;
      val[i] = (uint8_t)((scene(r, (a + dlt[k]) & 0xffff) * w) >> 8);
      stamp[i] = (uint16_t)((nowTick - ageT) & 0xffff);
      reads++;
    }
    fillNext = i;
  }

  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int i = y * FRAME_W + x;
      const int r = R16[i];
      const int a = A16[i];
      const int sa = (int)(int16_t)a;
      int d = r + ((sa * tc) >> 16) + ((((sa * (r - RMID16)) >> 8) * fc) >> 18) - RLO16;
      int u = (d * M) >> 16;
      u = u < 0 ? u + NU : u >= NU ? u - NU : u;
      const int k = u >> 8;
      int age = (nowTick - (int)stamp[i]) & 0xffff;
      int cur = age < DECN ? ((int)val[i] * dec[age]) >> 8 : 0;
      const int dl = (head[k] - a) & 0xffff;
      if (dl < sweep[k]) {
        const int f = (u & 255) - 128;
        const int af = f < 0 ? -f : f;
        const int w = wt[(af * P16q) >> 17];
        if (w) {
          const int v = (scene(r, (a + dlt[k]) & 0xffff) * w) >> 8;
          const int ageT = (dl * invT[k]) >> 16;
          const int now = (v * dec[ageT]) >> 8;
          val[i] = (uint8_t)v;
          stamp[i] = (uint16_t)((nowTick - ageT) & 0xffff);
          age = ageT;
          cur = now;
        }
      }
      if (age >= DECN) val[i] = 0;
      const int lv = cur > 255 ? 255 : cur;
      PFCanvas::setPixel(x, y, RAMP[lv * 3], RAMP[lv * 3 + 1], RAMP[lv * 3 + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace NipkowDisc
