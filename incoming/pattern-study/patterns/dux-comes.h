// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dux and Comes
// Author:  patternflow-lab
// Lineage: original, pattern round 471; the canon of Western music, where a leading voice (dux) is imitated by following voices (comes) at a fixed delay, sometimes inverted or in diminution
// Twin:    incoming/pattern-study/patterns/dux-comes.js (the JavaScript is the source of truth)
//
// The device's copy of Dux and Comes, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, first lets every lit LED of the three light
// planes lose its share (three 64-bit multiplies), then moves the leader with
// two sine reads and keeps its place in a ring of 2048, then reads each voice
// from the ring between two entries, shrinks it and turns it with two sine
// reads, and lays its path since the last step into the planes as pieces of at
// most half an LED, each a box over nine LEDs and a glow over 25. A frame adds
// the heads, reads every LED through the tone table once a channel, and takes
// the heads away again. The three planes (96 KB) and the ring (16 KB) are
// allocated once in setup(), which also builds the sine, tone, box and glow
// tables; the first update() runs the first 30 s.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DuxComes {
const char* NAME = "Dux and Comes";
const char* const KNOB_LABELS[4] = {"Answer", "Voices", "Entry", "Diminish"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t CX8 = 8064;  // the middle, at LED 31.5, 63.5, in 256ths of an LED
constexpr int32_t CY8 = 16256;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 1800;    // steps run before the first frame, 30 s
constexpr int NV = 9;            // the leader and eight voices
constexpr int NH = 2048;         // the leader's places kept
constexpr int32_t HM = NH - 1;
constexpr int32_t LUM = 2800;  // light a voice lays down for each LED of path
constexpr int32_t HLUM = 900;  // light of a voice's head
constexpr int32_t GLOW = 96;   // the glow round a line, 256ths of the line's own light

float answerK = 0.0f, voicesK = 2.0f, entryK = 0.0f, diminishK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint8_t TONE[4096];
static int32_t KW[64 * 9];
static int32_t KH[64 * 25];
// each voice's colour, 256ths of each channel: the leader warm white, then amber, rose, violet, azure, teal, lime,
// gold and pink
static const int32_t VC[NV * 3] = {
    255, 232, 205,  //
    255, 150, 40,   //
    255, 70,  100,  //
    180, 70,  255,  //
    60,  130, 255,  //
    30,  210, 200,  //
    140, 230, 60,   //
    255, 205, 40,   //
    255, 100, 170,
};

// the light planes, one a channel, and the leader's places
static int32_t* PR = nullptr;
static int32_t* PG = nullptr;
static int32_t* PB = nullptr;
static int32_t* HX = nullptr;
static int32_t* HY = nullptr;

static uint32_t seed = 1;
// the leader
static int32_t lx = CX8, ly = CY8, hd = 0, sp = 0, tr = 0, tt = 0, ts = 80, ph = 0;
static int32_t rest = 0, rw = 0, cad = 0, cw = 0, mood = 2048, mt = 2048, mw = 0;
static int32_t headI = 0;
// the key: the point the voices turn about, its two phases and where it is
static int32_t pa = 0, pb = 0, qx = CX8, qy = CY8;
// the knobs as the voices have them, eased, and the size each voice is drawn at
static int32_t ang = 1024, lag8 = 48 * 256, dim = 0;
static int32_t sc[NV];
// each voice's head as the last step left it
static int32_t vx[NV], vy[NV];
static uint8_t von[NV];
static int32_t nvNow = 3;
static int32_t k1V = 0, k2V = 2, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static int32_t VP[2];

static bool ready() { return PR && PG && PB && HX && HY; }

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
  // the tone a channel's summed light gives, a soft knee held at 230
  for (int32_t k = 0; k < 4096; k++) TONE[k] = (uint8_t)((230 * isqrt(((int64_t)65536 * k) / (k + 160))) / 256);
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
  // the same for a glow four LEDs wide round it, over 25 LEDs, with the same light in all
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 5; j++)
        for (int i = 0; i < 5; i++) {
          const int32_t ox = imax(0, imin(fx + 32, i * 8 + 8) - imax(fx, i * 8));
          const int32_t oy = imax(0, imin(fy + 32, j * 8 + 8) - imax(fy, j * 8));
          KH[(fy * 8 + fx) * 25 + j * 5 + i] = (ox * oy * 9) >> 6;
        }
  if (!PR) {
    PR = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    PG = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    PB = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    HX = (int32_t*)PFMem::alloc(NH * sizeof(int32_t));
    HY = (int32_t*)PFMem::alloc(NH * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int p = 0; p < NPIX; p++) {
    PR[p] = 0;
    PG[p] = 0;
    PB[p] = 0;
  }
  for (int k = 0; k < NV; k++) {
    vx[k] = 0;
    vy[k] = 0;
    von[k] = 0;
  }
  nvNow = 3;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(answerK * 4096.0f)));
  k2V = imax(1, imin(8, PFMath::ifloor(voicesK + 0.5f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(entryK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(diminishK * 4096.0f)));
}

// the turn between voices, 4096ths of a turn: none at -1, a quarter at 0, a half at 1
static inline int32_t angTarget() { return (k1V + 4096) >> 2; }
// the lag in 256ths of a step: 48 steps times 4 to the power Entry, 12 to 192
static int32_t lagTarget() {
  // 4^x = 2^(2x): a whole power of two, and the fraction of an octave left read off 1 + 0.6565 t + 0.3435 t^2
  const int32_t y = k3V * 2;
  const int32_t e = y >> 12;
  const int32_t f = y - (e << 12);
  const int32_t fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const int32_t b = 48 * 256 * fr;
  return e >= 0 ? (b >> 12) << e : b >> (12 - e);
}

static void box(int32_t X, int32_t Y, int32_t l, int k, int32_t sg) {
  const int32_t cx = (X >> 8) - 1;
  const int32_t cy = (Y >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const int32_t kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 9;
  const int32_t cr = VC[k * 3];
  const int32_t cg = VC[k * 3 + 1];
  const int32_t cb = VC[k * 3 + 2];
  for (int jy = 0; jy < 3; jy++) {
    const int32_t y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (int jx = 0; jx < 3; jx++) {
      const int32_t x = cx + jx;
      if (x < 0 || x >= W) continue;
      const int32_t e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e == 0) continue;
      const int32_t p = y * W + x;
      PR[p] += sg * ((e * cr) >> 8);
      PG[p] += sg * ((e * cg) >> 8);
      PB[p] += sg * ((e * cb) >> 8);
    }
  }
}

static void glow(int32_t X, int32_t Y, int32_t l, int k) {
  const int32_t cx = (X >> 8) - 2;
  const int32_t cy = (Y >> 8) - 2;
  if (cx < -4 || cx > W || cy < -4 || cy > H) return;
  const int32_t kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 25;
  const int32_t cr = VC[k * 3];
  const int32_t cg = VC[k * 3 + 1];
  const int32_t cb = VC[k * 3 + 2];
  for (int jy = 0; jy < 5; jy++) {
    const int32_t y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (int jx = 0; jx < 5; jx++) {
      const int32_t x = cx + jx;
      if (x < 0 || x >= W) continue;
      const int32_t e = (l * KH[kb + jy * 5 + jx]) >> 8;
      if (e == 0) continue;
      const int32_t p = y * W + x;
      PR[p] += (e * cr) >> 8;
      PG[p] += (e * cg) >> 8;
      PB[p] += (e * cb) >> 8;
    }
  }
}

// where voice k is now: the leader's place k lags back, shrunk and turned
static void voicePlace(int k) {
  const int32_t off = k * lag8;
  const int32_t i = off >> 8;
  const int32_t f = off & 255;
  const int32_t a = (headI - i) & HM;
  const int32_t b = (a - 1) & HM;
  const int32_t x = HX[a] + (((HX[b] - HX[a]) * f) >> 8);
  const int32_t y = HY[a] + (((HY[b] - HY[a]) * f) >> 8);
  // about the key, in a square frame: half the panel's width and half its height are each 16384
  int32_t u = (x - qx) * 2;
  const int32_t v = y - qy;
  int32_t v2 = v;
  u = (u * sc[k]) >> 12;
  v2 = (v * sc[k]) >> 12;
  const int32_t an = (k * ang) & 4095;
  const int32_t c = COSI(an);
  const int32_t s = SIN[an];
  const int32_t ru = (u * c - v2 * s) >> 14;
  const int32_t rv = (u * s + v2 * c) >> 14;
  VP[0] = qx + (ru >> 1);
  VP[1] = qy + rv;
}

static void stepLeader() {
  // the key moves round once in 47 s across and once in 78 s up and down
  pa = (pa + 23) & 65535;
  pb = (pb + 14) & 65535;
  qx = CX8 + ((SIN[pa >> 4] * 1536) >> 14);
  qy = CY8 + ((SIN[pb >> 4] * 3072) >> 14);
  // the mood wanders: a new target every ten to thirty seconds
  if (--mw <= 0) {
    mt = rndInt(4097);
    mw = 600 + rndInt(1200);
  }
  mood += (mt - mood) >> 8;
  // a phrase: a new rate of turn and a new speed
  if (--ph <= 0) {
    ph = 30 + rndInt(150);
    const int32_t g = gauss();
    tt = (g * (40 + ((mood * 420) >> 12))) >> 12;
    ts = 50 + rndInt(64);
  }
  // now and then a rest, and every half minute or so a dive through the middle
  if (rest > 0) rest--;
  else if (--rw <= 0) {
    rest = 30 + rndInt(90);
    rw = 900 + rndInt(1800);
  }
  if (cad > 0) cad--;
  else if (--cw <= 0) {
    cad = 150;
    cw = 1500 + rndInt(2400);
  }
  tr += (tt - tr) >> 5;
  // turn back toward the key outside an ellipse 0.62 of the way to the edges, or always in a dive
  const int32_t du = (lx - qx) * 2;
  const int32_t dv = ly - qy;
  const int32_t r2 = du * du + dv * dv;
  const int32_t lim = 103185000;
  const int32_t hi = hd >> 4;
  const int32_t c = COSI(hi);
  const int32_t s = SIN[hi & 4095];
  if (r2 > lim || cad > 0) {
    const int32_t tx = qx - lx;
    const int32_t ty = qy - ly;
    const int32_t z = c * ty - s * tx;
    const int32_t g = cad > 0 ? 260 : imin(700, (r2 - lim) / 262144);
    hd += z > 0 ? g : -g;
  }
  hd = (hd + tr) & 65535;
  const int32_t tsx = rest > 0 ? 0 : ts;
  sp += (tsx - sp) >> 4;
  const int32_t h2 = hd >> 4;
  lx += (COSI(h2) * sp) >> 14;
  ly += (SIN[h2 & 4095] * sp) >> 14;
  if (lx < 768) lx = 768;
  else if (lx > 15360) lx = 15360;
  if (ly < 768) ly = 768;
  else if (ly > 31744) ly = 31744;
  headI = (headI + 1) & HM;
  HX[headI] = lx;
  HY[headI] = ly;
}

static void step() {
  // the knobs ease in, so a voice never jumps
  const int32_t at = angTarget();
  if (ang < at) ang = imin(at, ang + 6);
  else if (ang > at) ang = imax(at, ang - 6);
  const int32_t lt = lagTarget();
  if (lag8 < lt) lag8 = imin(lt, lag8 + 96);
  else if (lag8 > lt) lag8 = imax(lt, lag8 - 96);
  if (dim < k4V) dim = imin(k4V, dim + 24);
  else if (dim > k4V) dim = imax(k4V, dim - 24);
  // each voice is drawn smaller than the one before by up to a third, about the key; turned the
  // other way the last voice is drawn full size and each one before it a third smaller, the leader least
  const int32_t nv = k2V + 1;
  const int32_t ad = dim < 0 ? -dim : dim;
  const int32_t ratio = 4096 - ((ad * 1400) >> 12);
  int32_t z = 4096;
  if (dim >= 0)
    for (int k = 0; k < NV; k++) {
      sc[k] = z;
      z = (z * ratio) >> 12;
    }
  else
    for (int k = nv - 1; k >= 0; k--) {
      sc[k] = z;
      z = (z * ratio) >> 12;
    }
  // the light fades with a half-life of 0.9 s and the whole lag
  const int32_t hl = 54 + (lag8 >> 8);
  const int32_t dk = 65536 - 45426 / hl;
  for (int p = 0; p < NPIX; p++) {
    if (PR[p] == 0 && PG[p] == 0 && PB[p] == 0) continue;
    PR[p] = (int32_t)(((int64_t)PR[p] * dk) >> 16);
    PG[p] = (int32_t)(((int64_t)PG[p] * dk) >> 16);
    PB[p] = (int32_t)(((int64_t)PB[p] * dk) >> 16);
  }
  stepLeader();
  for (int k = 0; k < NV; k++) {
    if (k >= nv) {
      von[k] = 0;
      continue;
    }
    voicePlace(k);
    const int32_t X = VP[0];
    const int32_t Y = VP[1];
    if (von[k]) {
      const int32_t dx = X - vx[k];
      const int32_t dy = Y - vy[k];
      const int32_t ax = iabs(dx);
      const int32_t ay = iabs(dy);
      const int32_t len = ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
      // a jump of more than four LEDs is not drawn
      if (len > 0 && len <= 1024) {
        const int32_t ns = 1 + (len >> 7);
        const int32_t l = ((LUM * len) / ns) >> 8;
        const int32_t lg = (l * GLOW) >> 8;
        for (int32_t j = 1; j <= ns; j++) {
          const int32_t px = vx[k] + fdiv(dx * j, ns);
          const int32_t py = vy[k] + fdiv(dy * j, ns);
          box(px, py, l, k, 1);
          glow(px, py, lg, k);
        }
      }
    }
    vx[k] = X;
    vy[k] = Y;
    von[k] = 1;
  }
  nvNow = nv;
}

static void begin() {
  seed = rnd32() | 1u;
  lx = CX8 + rndInt(4096) - 2048;
  ly = CY8 + rndInt(8192) - 4096;
  hd = rndInt(65536);
  mood = rndInt(4097);
  mt = mood;
  pa = (int32_t)(seed & 65535u);
  pb = (int32_t)((seed >> 16) & 65535u);
  mw = 600 + rndInt(1200);
  rw = 600 + rndInt(1200);
  cw = 900 + rndInt(1800);
  ang = angTarget();
  lag8 = lagTarget();
  dim = k4V;
  for (int p = 0; p < NPIX; p++) {
    PR[p] = 0;
    PG[p] = 0;
    PB[p] = 0;
  }
  for (int i = 0; i < NH; i++) {
    HX[i] = lx;
    HY[i] = ly;
  }
  for (int32_t k = 0; k < PRE; k++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &answerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &voicesK, 1.0f, 8.0f, 7.0f / 48.0f);
  PFParams::apply(input, 2, &entryK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &diminishK, -1.0f, 1.0f, 2.0f / 48.0f);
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
  for (int k = 0; k < nvNow; k++)
    if (von[k]) box(vx[k], vy[k], HLUM, k, 1);
  for (int p = 0; p < NPIX; p++) {
    const int32_t r = PR[p];
    const int32_t g = PG[p];
    const int32_t b = PB[p];
    if (r <= 0 && g <= 0 && b <= 0) continue;
    const int32_t tr2 = r <= 0 ? 0 : TONE[r >= 8190 ? 4095 : r >> 1];
    const int32_t tg = g <= 0 ? 0 : TONE[g >= 8190 ? 4095 : g >> 1];
    const int32_t tb = b <= 0 ? 0 : TONE[b >= 8190 ? 4095 : b >> 1];
    if (tr2 < 6 && tg < 6 && tb < 6) continue;
    PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)tr2, (uint8_t)tg, (uint8_t)tb);
  }
  for (int k = 0; k < nvNow; k++)
    if (von[k]) box(vx[k], vy[k], HLUM, k, -1);
  PFCanvas::present();
}
}  // namespace DuxComes
