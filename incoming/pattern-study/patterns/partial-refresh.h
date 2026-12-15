// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Partial Refresh
// Author:  patternflow-lab
// Lineage: electrophoretic ink in microcapsules (Joseph Jacobson and Barrett Comiskey, MIT Media Lab, 1997, year from memory) and the A2, DU, GC16 and GL16 waveform modes of E Ink controllers; the pages, the pigment model and the drawing original, pattern round 338
// Twin:    incoming/pattern-study/patterns/partial-refresh.js (the JavaScript is the source of truth)
//
// The device's copy of Partial Refresh, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call and no float runs after setup(); the sine is an integer
// polynomial, square roots are counted out in integers and the noise is an
// integer hash. The 2048 capsules (2 x 2 LED each) live in 40 KB from PFMem:
// the settled lightness and red, the target and ink of the last page, the
// drive flag, the per-capsule reach and tone, the line of the sweep each
// capsule is on, and six levels each of lightness and red, where every capsule
// stands at the end of each phase of the waveform under way. A new page (every
// 1.5 to 4 s) paints eight shapes over the ground for each capsule and walks
// the waveform's phases once, so that frame costs a few ms more. Any other
// frame does, per line of the sweep (at most 79), a search of at most five
// phase starts and one division for the curve, then per capsule two level
// reads, a multiply and clamps, and per LED one palette read (three more
// multiplies where red pigment shows). Statics come to about 10 KB. The clocks
// are microsecond integers.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PartialRefresh {
const char* NAME = "Partial Refresh";
const char* const KNOB_LABELS[4] = {"Waveform", "Partials", "Cold", "Drift"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int CW = 32;
constexpr int CH = 64;
constexpr int NC = CW * CH;
constexpr int NS = 8;
constexpr int32_t PRIME_STEP = 100000;
constexpr int SWEEP_MS = 16;  // the waveform crosses the panel a capsule line every 16 ms when warm, 48 when cold

// knobs, opening where the Lab opens them
float waveform = 0.0f;
float partials = 2.0f;
float cold = 0.0f;
float drift = 0.06f;

// phase kinds and curves
constexpr int NEGOLD = 0, DARK = 1, LIGHT = 2, TARGET = 3, RED = 4, SHAKE = 5;
constexpr int EASE = 0, BUMPS = 1, SHIMMY = 2, FLICK = 3;

// waveforms: kind, curve, ms when warm, reach in 1/256
const int16_t FULL[16] = {NEGOLD, EASE, 110, 240, DARK, EASE, 90, 244, LIGHT, EASE, 90, 244, TARGET, EASE, 260, 240};
const int16_t FULL_RED[20] = {NEGOLD, EASE, 130, 240, DARK, EASE, 110, 244, LIGHT, EASE, 110, 244, TARGET, EASE, 360, 236, RED, SHIMMY, 1000, 224};
const int16_t PART0[4] = {TARGET, EASE, 110, 140};
const int16_t PART1[4] = {TARGET, EASE, 240, 208};
const int16_t PART2[8] = {SHAKE, FLICK, 260, 216, TARGET, EASE, 300, 216};
const int16_t PART3[4] = {TARGET, EASE, 380, 178};
const int16_t PART4[12] = {SHAKE, BUMPS, 540, 120, TARGET, EASE, 420, 220, RED, SHIMMY, 1000, 220};
const int16_t* const PART[5] = {PART0, PART1, PART2, PART3, PART4};
const int PART_N[5] = {1, 1, 2, 1, 3};

const uint8_t BAYER[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
const int SUB[4] = {3, -2, -2, -8};
const int REDINK[3] = {176, 42, 38};

// Each slot keeps a role, painted in this order: a light grey field, a middle
// grey shape, a darker grey shape, three dark shapes, a small accent and a
// white cut. Kinds: 0 disc, 1 band, 2 half ring, 3 blob, 4 ruled patch.
const uint8_t ROLE_TYPES[32] = {0, 3, 1, 3, 0, 1, 4, 3, 3, 0, 1, 0, 0, 3, 1, 0, 2, 4, 1, 2, 0, 2, 3, 1, 0, 2, 3, 0, 0, 1, 2, 4};
const int ROLE_TONE[8] = {166, 108, 72, 14, 14, 14, 66, 236};
const int ROLE_SPAN[8] = {40, 40, 40, 26, 26, 26, 34, 19};

int32_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t SMOOTH[256];
int16_t CURVE[4 * 257];
uint8_t COL[320 * 3];

// the capsules, from PFMem
uint8_t* ca_ = nullptr;   // settled lightness
uint8_t* car = nullptr;   // settled red
uint8_t* lv = nullptr;    // lightness at the start and end of each phase, 6 x NC
uint8_t* rv = nullptr;    // red, the same
uint8_t* tgt = nullptr;
uint8_t* ink = nullptr;
uint8_t* drv = nullptr;   // 1 where the waveform under way drives the capsule
uint8_t* jit = nullptr;   // each capsule's own reach, 214..255
int8_t* tex = nullptr;    // each capsule's tone offset
uint8_t* lin = nullptr;   // the line of the sweep each capsule is on

bool primed = false;
int mode = -1, cls = 0, parts = 2, cold8 = 0, drift8 = 15;
int durMul = 256, effMul = 256, effFlash = 256;
bool forceFull = false;

int sType[NS], sTone[NS], sX[NS], sY[NS], sVX[NS], sVY[NS], sR[NS], sW[NS], sA[NS], sVA[NS], sLife[NS], sSeed[NS], sFlag[NS];
int bgA = 0, bgVA = 0, bgLo = 0, bgHi = 0, bgOff = 0, bgVO = 0, bgNX = 0, bgNY = 0, bgVX = 0, bgVY = 0, bgSeed = 0, bgAmp = 0, bgLife = 0;

bool wave = false;
int nph = 0;
int32_t pStart[5], pDur[5];
int pCurve[5], pKind[5], pE[5], pEF[5];
int32_t waveT = 0, total = 0, sweep = 0, pageT = 0, idle = 0, interval = 0;
int nl = 64;
int32_t LOA[80];
int LCV[80], LSH[80];
int sinceFull = 0, pages = 0;
uint32_t cA = 0x2545f491u, cB = 0x9e3779b9u;

// one 32-bit draw, where the JavaScript calls Math.random()
inline uint32_t rnd32() { return esp_random(); }
inline int rndN(int n) { return (int)(((uint64_t)esp_random() * (uint32_t)n) >> 32); }

inline int hash3(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)s;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int)((h ^ (h >> 16)) & 255u);
}

// value noise, cells of 8 capsules (128 in Q4), 0..255
inline int vnoise(int x, int y, int s) {
  const int gx = x >> 7, gy = y >> 7;
  const int fx = SMOOTH[(x & 127) << 1], fy = SMOOTH[(y & 127) << 1];
  const int a = hash3(gx, gy, s), b = hash3(gx + 1, gy, s), c = hash3(gx, gy + 1, s), d = hash3(gx + 1, gy + 1, s);
  const int t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

inline int isqrt(int n) {
  int r = 0, b = 1 << 30;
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

inline int clamp255(int v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

void rebirth(int i) {
  const int k = rndN(4);
  const int type = ROLE_TYPES[i * 4 + k];
  sType[i] = type;
  sTone[i] = ROLE_TONE[i] + rndN(ROLE_SPAN[i]);
  sX[i] = 32 + rndN(448);
  sY[i] = 64 + rndN(896);
  sVX[i] = rndN(65) - 32;
  sVY[i] = rndN(65) - 32;
  sA[i] = rndN(1024);
  sVA[i] = rndN(41) - 20;
  const int r = rndN(256);
  const int w = rndN(256);
  sSeed[i] = (int)(rnd32() & 0xffffffu);
  sLife[i] = 5 + rndN(11);
  sFlag[i] = (int)(rnd32() >> 31);
  const bool dark = i >= 3 && i <= 5;
  switch (type) {
    case 0: sR[i] = i >= 5 ? 80 + ((r * 96) >> 8) : 112 + ((r * 192) >> 8); break;
    case 1:
      sR[i] = dark ? 28 + ((r * 44) >> 8) : 48 + ((r * 80) >> 8);
      sW[i] = 96 + ((w * 128) >> 8);
      break;
    case 2:
      sR[i] = 224 + ((r * 544) >> 8);
      sW[i] = 20 + ((w * 24) >> 8);
      break;
    case 3: sR[i] = i >= 5 ? 96 + ((r * 80) >> 8) : 128 + ((r * 112) >> 8); break;
    default:
      sR[i] = 96 + ((r * 128) >> 8);
      sW[i] = 64 + ((w * 48) >> 8);
      break;
  }
}

void rebirthBg() {
  bgA = rndN(1024);
  bgVA = rndN(33) - 16;
  bgLo = 88 + rndN(80);
  bgHi = 230 + rndN(26);
  bgOff = rndN(513) - 256;
  bgVO = rndN(41) - 20;
  bgNX = rndN(4096);
  bgNY = rndN(4096);
  bgVX = rndN(41) - 20;
  bgVY = rndN(41) - 20;
  bgSeed = (int)(rnd32() & 0xffffffu);
  bgAmp = 64 + rndN(96);
  bgLife = 8 + rndN(14);
}

// the composition moves on one page
void stepComposition() {
  const int M = 768 + drift8 * 10;
  const int reb16 = drift8 * drift8;
  for (int i = 0; i < NS; i++) {
    sLife[i]--;
    const int dice = (int)(rnd32() >> 16);
    if (sLife[i] <= 0 || dice < reb16) {
      rebirth(i);
      continue;
    }
    sX[i] += (sVX[i] * M) >> 8;
    sY[i] += (sVY[i] * M) >> 8;
    if ((sX[i] < 32 && sVX[i] < 0) || (sX[i] > 480 && sVX[i] > 0)) sVX[i] = -sVX[i];
    if ((sY[i] < 64 && sVY[i] < 0) || (sY[i] > 960 && sVY[i] > 0)) sVY[i] = -sVY[i];
    sA[i] = (sA[i] + ((sVA[i] * M) >> 8)) & 1023;
  }
  bgLife--;
  const int dice = (int)(rnd32() >> 16);
  if (bgLife <= 0 || dice < reb16) {
    rebirthBg();
  } else {
    bgA = (bgA + ((bgVA * M) >> 8)) & 1023;
    bgOff += (bgVO * M) >> 8;
    if ((bgOff < -320 && bgVO < 0) || (bgOff > 320 && bgVO > 0)) bgVO = -bgVO;
    bgNX += (bgVX * M) >> 8;
    bgNY += (bgVY * M) >> 8;
  }
}

// one capsule's grey on the page; cls is the ink of the topmost shape covering it more than half
int pageTone(int cx, int cy) {
  cls = 0;
  const int X = cx * 16 + 8, Y = cy * 16 + 8;
  const int ca = SIN[(bgA + 256) & 1023], sa = SIN[bgA];
  const int n0 = vnoise((X + bgNX) >> 1, (Y + bgNY) >> 1, bgSeed) - 128;
  const int proj = (((X - 256) * ca + (Y - 512) * sa) >> 14) - bgOff + ((n0 * bgAmp) >> 8);
  int g = 128 + proj;
  g = g < 0 ? 0 : g > 255 ? 255 : g;
  int T = bgLo + (((bgHi - bgLo) * g) >> 8);
  if (T < 100) cls = 1;
  for (int i = 0; i < NS; i++) {
    const int dx = X - sX[i], dy = Y - sY[i];
    int al;
    switch (sType[i]) {
      case 0: al = (sR[i] - isqrt(dx * dx + dy * dy)) * 8; break;
      case 1: {
        const int a = sA[i];
        int s = (dx * SIN[(a + 256) & 1023] + dy * SIN[a]) >> 14;
        s = s < 0 ? -s : s;
        if (sFlag[i]) {
          s -= sW[i];
          s = s < 0 ? -s : s;
        }
        al = (sR[i] - s) * 8;
        break;
      }
      case 2: {
        int s = isqrt(dx * dx + dy * dy) - sR[i];
        s = s < 0 ? -s : s;
        al = (sW[i] - s) * 10;
        if (al > 0) {
          const int a = sA[i];
          int h = 256 + (((dx * SIN[(a + 256) & 1023] + dy * SIN[a]) >> 14) * 4);
          h = h < 0 ? 0 : h > 256 ? 256 : h;
          al = ((al > 256 ? 256 : al) * h) >> 8;
        }
        break;
      }
      case 3: {
        const int n = vnoise((dx + 4096) >> 1, (dy + 4096) >> 1, sSeed[i]);
        al = (sR[i] + (((n - 128) * sR[i]) >> 9) - isqrt(dx * dx + dy * dy)) * 6;
        break;
      }
      default: {
        const int a = sA[i], c = SIN[(a + 256) & 1023], sn = SIN[a];
        int s = (dx * c + dy * sn) >> 14, t = (dy * c - dx * sn) >> 14;
        const int sp = sW[i];
        int q = ((s + 8192) % sp) - (sp >> 1);
        q = q < 0 ? -q : q;
        al = (14 - q) * 14;
        if (al > 0) {
          s = s < 0 ? -s : s;
          t = t < 0 ? -t : t;
          int wa = (sR[i] - s) * 8, wb = (2 * sR[i] - t) * 8;
          wa = wa < wb ? wa : wb;
          wa = wa < 0 ? 0 : wa > 256 ? 256 : wa;
          al = ((al > 256 ? 256 : al) * wa) >> 8;
        }
        break;
      }
    }
    if (al <= 0) continue;
    if (al > 256) al = 256;
    T += ((sTone[i] - T) * al) >> 8;
    if (al >= 128) cls = sTone[i] < 64 ? 1 : sTone[i] < 150 ? 2 : 3;
  }
  return clamp255(T);
}

void newPage() {
  const int u = (SIN[cA >> 22] + SIN[cB >> 22] + 32768) >> 8;
  interval = 1500000 + u * 9765;
  pageT = 0;
  stepComposition();
  const bool full = forceFull || sinceFull >= parts;
  forceFull = false;
  sinceFull = full ? 0 : sinceFull + 1;
  const int m = mode;
  for (int cy = 0; cy < CH; cy++)
    for (int cx = 0; cx < CW; cx++) {
      const int c = cy * CW + cx;
      const int T = pageTone(cx, cy);
      int tq, iq = 0;
      if (m == 0) tq = T > 45 + BAYER[((cy & 3) << 2) | (cx & 3)] * 10 ? 255 : 0;
      else if (m == 1) tq = T >= 150 ? 255 : 0;
      else if (m < 4) tq = (T >> 4) * 17;
      else {
        tq = cls == 1 ? 0 : 255;
        iq = cls == 2 ? 255 : 0;
      }
      drv[c] = (full || tq != tgt[c] || iq != ink[c]) ? 1 : 0;
      tgt[c] = (uint8_t)tq;
      ink[c] = (uint8_t)iq;
    }
  // the waveform's phases
  const int16_t* seq = full ? (m == 4 ? FULL_RED : FULL) : PART[m];
  const int n = full ? (m == 4 ? 5 : 4) : PART_N[m];
  int32_t t = 0;
  for (int j = 0; j < n; j++) {
    pKind[j] = seq[j * 4];
    pCurve[j] = seq[j * 4 + 1];
    pDur[j] = (pKind[j] < TARGET ? seq[j * 4 + 2] : (seq[j * 4 + 2] * durMul) >> 8) * 1000;
    pStart[j] = t;
    pE[j] = (seq[j * 4 + 3] * (pKind[j] < TARGET ? effFlash : effMul)) >> 8;
    pEF[j] = (seq[j * 4 + 3] * effFlash) >> 8;
    t += pDur[j];
  }
  nph = n;
  total = t;
  sweep = ((SWEEP_MS * durMul) >> 8) * 1000;
  // the waveform crosses the panel a line at a time, from one of eight sides and corners
  const int dir = (int)(((cA >> 16) ^ (cB >> 18)) & 7u);
  nl = dir < 2 ? 64 : dir < 4 ? 63 : 79;
  for (int c = 0; c < NC; c++) {
    const int x = c & 31, y = c >> 5, xr = 31 - x, yr = 63 - y;
    int l;
    switch (dir) {
      case 0: l = y; break;
      case 1: l = yr; break;
      case 2: l = x * 2; break;
      case 3: l = xr * 2; break;
      case 4: l = (x + 2 * y) >> 1; break;
      case 5: l = (xr + 2 * y) >> 1; break;
      case 6: l = (x + 2 * yr) >> 1; break;
      default: l = (xr + 2 * yr) >> 1; break;
    }
    lin[c] = (uint8_t)l;
  }
  // where every capsule stands at the end of each phase; cold pigment stalls in
  // clouds four capsules across that wander from page to page
  const int coldM = (cold8 * 120) >> 8, mx = (int)(cA >> 22), my = (int)(cB >> 22);
  for (int c = 0; c < NC; c++) {
    int v = ca_[c], r = car[c];
    lv[c] = (uint8_t)v;
    rv[c] = (uint8_t)r;
    const int dc = drv[c];
    const int jc = coldM ? jit[c] - ((vnoise(((c & 31) << 5) + mx, ((c >> 5) << 5) + my, 0x5bd1e9) * coldM) >> 8) : jit[c];
    // crosstalk: a capsule left alone takes a sixteenth of each driven neighbour's swing
    int xt = 0;
    if (!dc) {
      const int x = c & 31, y = c >> 5;
      if (x > 0 && drv[c - 1]) xt += tgt[c - 1] - ca_[c - 1];
      if (x < 31 && drv[c + 1]) xt += tgt[c + 1] - ca_[c + 1];
      if (y > 0 && drv[c - 32]) xt += tgt[c - 32] - ca_[c - 32];
      if (y < 63 && drv[c + 32]) xt += tgt[c + 32] - ca_[c + 32];
      xt >>= 4;
    }
    for (int j = 0; j < n; j++) {
      if (dc) {
        // after a full flash the capsules land as well as the flash went; a partial drive feels the cold
        const int ec = ((full && pKind[j] == TARGET ? pEF[j] : pE[j]) * jc) >> 8;
        int d = 0, dr = -r;
        switch (pKind[j]) {
          case NEGOLD: d = 255 - 2 * v; break;
          case DARK: d = -v; break;
          case LIGHT: d = 255 - v; break;
          case TARGET:
            d = tgt[c] - v;
            if (ink[c]) dr = 0;
            break;
          case RED: dr = ink[c] - r; break;
          default: dr = 0; break;  // a shake comes back where it started
        }
        if (pKind[j] != SHAKE) v = clamp255(v + ((d * ec) >> 8));
        r = clamp255(r + ((dr * ec) >> 8));
      } else if (xt && pKind[j] == TARGET) {
        v = clamp255(v + xt);
      }
      lv[(j + 1) * NC + c] = (uint8_t)v;
      rv[(j + 1) * NC + c] = (uint8_t)r;
    }
  }
  wave = true;
  waveT = 0;
  pages++;
}

void advance(int32_t us) {
  cA += (uint32_t)us * 181u;
  cB += (uint32_t)us * 113u;
  pageT += us;
  if (wave) {
    waveT += us;
    if (waveT >= total + (nl - 1) * sweep) {
      // the last line has finished: the capsules keep where they ended
      const uint8_t* el = lv + nph * NC;
      const uint8_t* er = rv + nph * NC;
      for (int c = 0; c < NC; c++) {
        ca_[c] = el[c];
        car[c] = er[c];
      }
      wave = false;
      idle = interval - pageT;
      if (idle < 250000) idle = 250000;
    }
  } else {
    idle -= us;
    if (idle <= 0) newPage();
  }
}

void readKnobs() {
  int m = PFMath::ifloor(waveform + 0.5f);
  m = (m < -2 ? -2 : m > 2 ? 2 : m) + 2;
  const int p = PFMath::ifloor(partials + 0.5f);
  parts = p < 0 ? 0 : p > 8 ? 8 : p;
  const int c = PFMath::ifloor(cold * 256.0f + 0.5f);
  cold8 = c < 0 ? 0 : c > 256 ? 256 : c;
  const int d = PFMath::ifloor(drift * 256.0f + 0.5f);
  drift8 = d < 0 ? 0 : d > 256 ? 256 : d;
  durMul = 256 + 2 * cold8;
  effMul = 256 - ((cold8 * 112) >> 8);
  effFlash = 256 - ((cold8 * 24) >> 8);
  if (m != mode) {
    if (mode >= 0) {
      forceFull = true;
      if (!wave && idle > 100000) idle = 100000;
    }
    mode = m;
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int q = i & 255, quad = i >> 8;
    const int xq = (quad & 1 ? 256 - q : q) << 6;
    const int x2 = (xq * xq) >> 14;
    int t = (1176 * x2) >> 14;
    t = ((t - 10520) * x2) >> 14;
    t = ((25728 + t) * xq) >> 14;
    SIN[i] = quad & 2 ? -t : t;
  }
  for (int i = 0; i < 256; i++) SMOOTH[i] = (uint8_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i <= 256; i++) {
    CURVE[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
    const int b = SIN[(i * 6) & 1023];
    CURVE[257 + i] = (int16_t)((b * b) >> 20);
    CURVE[514 + i] = (int16_t)(CURVE[i] + ((SIN[(i * 12) & 1023] * ((150 * (256 - i)) >> 8)) >> 14));
    const int f = SIN[(i * 2) & 1023];
    CURVE[771 + i] = (int16_t)((f * f) >> 20);
  }
  static const int PAPER[3] = {198, 196, 184}, INK[3] = {26, 26, 30};
  for (int i = 0; i < 320; i++) {
    int v = i < 32 ? 0 : i > 287 ? 255 : i - 32;
    v += (v * (255 - v)) >> 9;
    for (int c = 0; c < 3; c++) COL[i * 3 + c] = (uint8_t)(INK[c] + ((PAPER[c] - INK[c]) * v) / 255);
  }
  ca_ = (uint8_t*)PFMem::alloc(NC);
  car = (uint8_t*)PFMem::alloc(NC);
  lv = (uint8_t*)PFMem::alloc(6 * NC);
  rv = (uint8_t*)PFMem::alloc(6 * NC);
  tgt = (uint8_t*)PFMem::alloc(NC);
  ink = (uint8_t*)PFMem::alloc(NC);
  drv = (uint8_t*)PFMem::alloc(NC);
  jit = (uint8_t*)PFMem::alloc(NC);
  tex = (int8_t*)PFMem::alloc(NC);
  lin = (uint8_t*)PFMem::alloc(NC);
  for (int c = 0; c < NC; c++) {
    ca_[c] = 255;
    car[c] = 0;
    tgt[c] = 255;
    ink[c] = 0;
    drv[c] = 0;
    jit[c] = (uint8_t)(214 + ((hash3(c, 7, 99) * 42) >> 8));
    tex[c] = (int8_t)((hash3(c, 3, 41) >> 4) - 8);
  }
  for (int c = 0; c < 6 * NC; c++) {
    lv[c] = 255;
    rv[c] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &waveform, -2.0f, 2.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &partials, 0.0f, 8.0f, 8.0f / 48.0f);
  PFParams::apply(input, 2, &cold, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &drift, 0.0f, 1.0f, 1.0f / 48.0f);
  readKnobs();
  if (!primed) {
    primed = true;
    for (int i = 0; i < NS; i++) rebirth(i);
    rebirthBg();
    forceFull = true;
    // run the panel ahead until eight pages have come and the last one has settled
    for (int n = 0; n < 1000 && (pages < 8 || wave); n++) advance(PRIME_STEP);
    // the settled page holds 1.6 s before the next one comes
    idle = 1600000;
  }
  advance((int32_t)(uint32_t)(dt * 1000000.0f + 0.5f));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    PFCanvas::present();
    return;
  }
  // which phase each line of the sweep is in, and how far through it
  if (wave) {
    for (int l = 0; l < nl; l++) {
      const int32_t tau = waveT - l * sweep;
      int j = 0, cv = 0, sh = -1;
      if (tau >= total) {
        j = nph;
      } else if (tau > 0) {
        while (j < nph - 1 && tau >= pStart[j + 1]) j++;
        int p = (int)(((int64_t)(tau - pStart[j]) * 256) / pDur[j]);
        p = p > 256 ? 256 : p;
        cv = CURVE[pCurve[j] * 257 + p];
        if (pKind[j] == SHAKE) sh = pE[j];
      }
      LOA[l] = j * NC;
      LCV[l] = j < nph ? cv : 0;
      LSH[l] = sh;
    }
  }
  for (int c = 0; c < NC; c++) {
    int v, r;
    if (!wave) {
      v = ca_[c];
      r = car[c];
    } else {
      const int l = lin[c], cv = LCV[l];
      const int32_t oa = LOA[l] + c;
      const int s0 = lv[oa];
      if (LSH[l] >= 0 && drv[c]) {
        v = s0 + (((((255 - 2 * s0) * ((LSH[l] * jit[c]) >> 8)) >> 8) * cv) >> 8);
        r = rv[oa];
      } else if (cv) {
        v = s0 + (((lv[oa + NC] - s0) * cv) >> 8);
        const int r0 = rv[oa];
        r = r0 + (((rv[oa + NC] - r0) * cv) >> 8);
      } else {
        v = s0;
        r = rv[oa];
      }
      v = clamp255(v);
      r = clamp255(r);
    }
    const int base = v + tex[c] + 32;
    const int x0 = (c & 31) * 2, y0 = (c >> 5) * 2;
    for (int k = 0; k < 4; k++) {
      const uint8_t* col = COL + (base + SUB[k]) * 3;
      int R = col[0], G = col[1], Bc = col[2];
      if (r) {
        R += ((REDINK[0] - R) * r) >> 8;
        G += ((REDINK[1] - G) * r) >> 8;
        Bc += ((REDINK[2] - Bc) * r) >> 8;
      }
      PFCanvas::setPixel(x0 + (k & 1), y0 + (k >> 1), (uint8_t)R, (uint8_t)G, (uint8_t)Bc);
    }
  }
  PFCanvas::present();
}
}  // namespace PartialRefresh
