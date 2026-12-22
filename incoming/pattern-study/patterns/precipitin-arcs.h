// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Precipitin Arcs
// Author:  patternflow-lab
// Lineage: Ouchterlony double immunodiffusion (Orjan Ouchterlony, 1948, from memory), with its patterns of identity, partial identity and non-identity; the inverse-square field inside a spreading front and the drawing original, pattern round 336
// Twin:    incoming/pattern-study/patterns/precipitin-arcs.js (the JavaScript is the source of truth)
//
// The device's copy of Precipitin Arcs, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds ten small tables (reciprocals, the agar, its meniscus and
// how far a plate's own tone reaches into the dish wall, the well's hole and
// rim, two line profiles, the front and its slope) and
// takes 48 KB from PFMem: the plates' maps of nearest wells (8 KB), the
// lines' cover (8 KB) and the gel's colour with the lamp's share (32 KB).
// A frame works out each system's load for every well once per plate. Then a
// sixth of the rows are redone: the gel, the nearest well's hole and rim and,
// inside the antiserum's front, three line tests per band, each a field of
// load / r^2 from two to four wells against the antiserum's, a slope and a
// profile read. Every other LED reads what was kept and adds the lamp, a few
// multiplies. That comes to about 8 ms on the board at the opening and 15 ms
// with four bands and the kinship in the middle, by the study's ratio. A
// punch fills a plate's map in 4096 x n distance tests; that happens once
// every 40 to 70 s, and for both plates when Wells turns, when the frame
// after it also redoes every row. Statics come to about 11 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PrecipitinArcs {
const char* NAME = "Precipitin Arcs";
const char* const KNOB_LABELS[4] = {"Kinship", "Ratio", "Wells", "Bands"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int32_t RIM2 = 961 << 8;   // beyond 31 LED from a dish's centre is bench
constexpr int32_t PH0 = 700;         // the phase offset of the diffusion clock, of 4096 a run
constexpr int32_t KB = 52;           // the reagents' front: radius^2 in 1/256 LED^2 a phase step
const int32_t BOFF[4] = {0, 36, -30, -62};   // each system's load against the antiserum, log2 in 1/16
const int32_t BSTR[4] = {256, 220, 200, 190};
constexpr int32_t FADE_US = 1500000;
constexpr int32_t BLEND_US = 1200000;
constexpr int32_t LAMP1 = 40000, LAMP2 = 18300;  // us per 1/1024 turn of the lamp, and of its sway
const int32_t E16[16] = {65536, 68438, 71468, 74632, 77936, 81386, 84990, 88752,
                         92682, 96785, 101070, 105545, 110218, 115098, 120194, 125515};
constexpr int32_t REACH = 20;
constexpr int32_t SM = 430;           // the shared antigen's pull at full kinship
const int32_t IVORY[3] = {255, 246, 222};
const int32_t HZ[3] = {7, 8, 7};
const int32_t HT[4][3] = {{3, 6, 7}, {16, 10, 0}, {14, 2, 7}, {7, 4, 16}};
const int32_t TINT[4][3] = {{9, 12, 15}, {32, 25, 9}, {32, 15, 22}, {22, 17, 34}};

// knobs, opening where the Lab opens them
float kinship = 0.0f;
float ratio = 2.0f;
float wells = 0.0f;
float bands = 0.06f;

int32_t RCP[256];
uint8_t AG[962 * 3];
uint16_t MEN[962];
uint16_t GW[962];  // how much of a plate's own agar tone a LED takes, Q8: all of it inside the dish wall
uint8_t HOLE[128];
uint8_t RIMW[128];
uint8_t PE[256];
uint8_t PL[256];
uint8_t FR[129];
int32_t FD[129];

struct Plate {
  int32_t t, T, n, lean;
  int32_t rw, h0, gb, gh, cx, cy, ocx, ocy;
  int32_t wx[8], wy[8], off[8], jit[32];
  uint8_t has[32], tint[8];
  int32_t so[8];
  int32_t inv2sp;
  uint8_t* sect;  // 64 x 64, nearest outer well | second nearest << 4
  int32_t on;
  int32_t owx[8], owy[8];
  uint8_t otint[8];
  int32_t blend;
};
Plate pl[2];
uint8_t* sectMem = nullptr;  // from PFMem: both plates' maps (8 KB), the lines' cache (8 KB), the gel's (32 KB)
uint8_t* accMem = nullptr;
uint8_t* baseMem = nullptr;
int32_t stN = 0, kin = 0, rat = 2048, bandsQ = 0;
uint32_t lt1 = 0, lt2 = 0;
int32_t fcount = 0, fullPass = 1;

int32_t AL[32], KV[8], KQ[8], KS[8];
int32_t BW[4];
int32_t oshell[3];
// per frame for lines(): the reagents' front, the lines' weights, the junction rule, the lines' maturity
int32_t gL2B = 1, gMBB = 0, gwS = 0, gwP = 0, gmg = 0, greach = 0, gmat = 0;
int32_t UI[3], UJ[3], UH[3], UK[3];
int32_t GI[2], GJ[2], GH[2], GK[2];

inline uint32_t rnd32() { return esp_random(); }

inline int32_t isqrt(int32_t n) {
  int32_t r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}
inline int32_t ss8(int32_t t) { return (t * t * (768 - 2 * t)) >> 16; }

// 2^28 / v from the leading eight bits of v, v held to 1024 and up (2 LED) so no product overflows
inline int32_t inv28(int32_t v) {
  v = v < 1024 ? 1024 : v;
  const int e = 31 - __builtin_clz((uint32_t)v);
  const int32_t m = e >= 8 ? (v >> (e - 8)) & 255 : (v << (8 - e)) & 255;
  return e >= 12 ? RCP[m] >> (e - 12) : RCP[m] << (12 - e);
}
// 256 * 2^(k/16), k held to -96..64
inline int32_t exp2q8(int32_t k) {
  k = k < -96 ? -96 : k > 64 ? 64 : k;
  const int32_t e = k >> 4, f = k & 15;
  return e >= 0 ? (E16[f] << e) >> 8 : (E16[f] >> -e) >> 8;
}
// sine of a/1024 of a turn in Q14 (Bhaskara's rational form, integer)
inline int32_t isin(int32_t a) {
  a &= 1023;
  const int32_t h = a & 511;
  const int32_t p = h * (512 - h);
  const int32_t v = (int32_t)(((int64_t)p * 262144) / (1310720 - 4 * p));
  return a >= 512 ? -v : v;
}

// Punch a plate: new samples, a new rosette, new agar, a new run, `start`
// of 1024 of it already gone. `other` is the other plate's time left in us
// (or -1); this run's end is kept 16 s from it.
void punch(Plate& P, int32_t other, int32_t start) {
  int32_t T = 40000000 + (int32_t)(rnd32() >> 16) * 458;
  const int32_t rot = (int32_t)(rnd32() >> 22);
  P.lean = (((int32_t)(rnd32() >> 24) * 25) >> 8) - 12;  // this plate's samples against the knob, log2 in 1/16
  P.rw = 224 + (((int32_t)(rnd32() >> 24) * 129) >> 8);  // the rosette's radius, 14 to 22 LED in 1/16
  const uint32_t gt = rnd32();
  P.h0 = 300 + (((int32_t)(gt >> 24) * 600) >> 8);  // how far the reagents have spread when the plate is set down
  // the agar, poured for this plate: a shade lighter or darker, warmer or cooler
  P.gb = (((int32_t)(gt & 255u) * 23) >> 8) - 11;
  P.gh = (((int32_t)((gt >> 8) & 255u) * 15) >> 8) - 7;
  // the punch lands up to 8 LED off the dish's centre, less for a wide rosette, so no well reaches the meniscus
  const uint32_t c = rnd32();
  const int32_t cm = P.rw > 240 ? 368 - P.rw : 128;
  const int32_t cd = ((int32_t)(c & 255u) * cm) >> 8, ca = (int32_t)((c >> 8) & 1023u);
  P.cx = 512 + ((cd * isin(ca + 256) + 8192) >> 14);
  P.cy = 512 + ((cd * isin(ca) + 8192) >> 14);
  for (int k = 0; k < 8; k++) {
    const uint32_t a = rnd32();
    const uint32_t b = rnd32();
    P.off[k] = (((int32_t)(a & 255u) * 41) >> 8) - 20;
    for (int q = 0; q < 4; q++) P.jit[k * 4 + q] = ((((int32_t)((a >> (8 + 6 * q)) & 63u)) * 7) >> 6) - 3;
    P.tint[k] = (uint8_t)(b & 3u);
    P.has[k * 4] = 1;
    for (int q = 1; q < 4; q++) P.has[k * 4 + q] = ((b >> (2 * q)) & 3u) != 0 ? 1 : 0;
    P.so[k] = (int32_t)((b >> 8) & 255u) - 128;
  }
  if (other >= 0 && start > 0) {
    const int32_t rem = T - (T >> 10) * start;
    if (rem > other - 16000000 && rem < other + 16000000) T = ((other + 16000000) / (1024 - start)) << 10;
  } else if (other >= 0 && T > other - 16000000 && T < other + 16000000) {
    // too close: the end moves anywhere else in 40..70 s that is 16 s clear of the other's
    const int32_t a = other > 56000000 ? other - 56000000 : 0, b = other < 54000000 ? 54000000 - other : 0;
    const int32_t x = ((((T - 40000000) >> 10) * ((a + b) >> 10)) / 29297) << 10;
    T = a + b == 0 ? other + 16000000 : x < a ? 40000000 + x : other + 16000000 + x - a;
  }
  P.T = T;
  P.t = (T >> 10) * start;
  P.n = stN;
  const int n = stN;
  for (int k = 0; k < n; k++) {
    const int32_t a = rot + (k * 1024) / n;
    P.wx[k] = P.cx + ((P.rw * isin(a + 256) + 8192) >> 14);
    P.wy[k] = P.cy + ((P.rw * isin(a) + 8192) >> 14);
  }
  const int32_t ddx = P.wx[1] - P.wx[0], ddy = P.wy[1] - P.wy[0];
  P.inv2sp = 262144 / (2 * isqrt(ddx * ddx + ddy * ddy));
  // the nearest and second nearest outer well of every LED
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) {
      const int32_t px = x * 16 + 8, py = y * 16 + 8;
      int32_t b1 = 0x7fffffff, b2 = 0x7fffffff;
      int i1 = 0, i2 = 0;
      for (int k = 0; k < n; k++) {
        const int32_t dx = px - P.wx[k], dy = py - P.wy[k];
        const int32_t d = dx * dx + dy * dy;
        if (d < b1) {
          b2 = b1;
          i2 = i1;
          b1 = d;
          i1 = k;
        } else if (d < b2) {
          b2 = d;
          i2 = k;
        }
      }
      P.sect[y * 64 + x] = (uint8_t)(i1 | (i2 << 4));
    }
}

// a finished plate for a fresh one; its old wells stay for the cross-fade
void swapPlate(int p) {
  Plate& P = pl[p];
  Plate& O = pl[1 - p];
  P.on = P.n;
  for (int k = 0; k < 8; k++) {
    P.owx[k] = P.wx[k];
    P.owy[k] = P.wy[k];
    P.otint[k] = P.tint[k];
  }
  P.ocx = P.cx;
  P.ocy = P.cy;
  P.blend = BLEND_US;
  punch(P, O.T - O.t, 0);
}

// both plates afresh and out of step: the top one 58% through its run, the bottom one 41%
void repunch() {
  fullPass = 1;
  pl[0].blend = 0;
  pl[1].blend = 0;
  punch(pl[0], -1, 594);
  punch(pl[1], pl[0].T - pl[0].t, 420);
}

void setup() {
  for (int m = 0; m < 256; m++) RCP[m] = 16777216 / (256 + m);
  for (int i = 0; i < 962; i++) {
    const int32_t r = isqrt(i * 256);
    int32_t c0 = 26 + (r * 8) / 480, c1 = 37 + (r * 10) / 480, c2 = 41 + (r * 10) / 480;
    int32_t d = r - 452;
    d = d < 0 ? -d : d;
    const int32_t m = ss8(d >= 28 ? 0 : 256 - (d * 256) / 28);
    MEN[i] = (uint16_t)m;
    c0 += (44 * m) >> 8;
    c1 += (50 * m) >> 8;
    c2 += (48 * m) >> 8;
    GW[i] = 256;
    if (r > 474) {
      int32_t t = ((r - 474) * 256) / 22;
      t = t > 256 ? 256 : t;
      GW[i] = (uint16_t)(256 - t);
      c0 += ((6 - c0) * t) >> 8;
      c1 += ((6 - c1) * t) >> 8;
      c2 += ((8 - c2) * t) >> 8;
    }
    AG[i * 3] = (uint8_t)c0;
    AG[i * 3 + 1] = (uint8_t)c1;
    AG[i * 3 + 2] = (uint8_t)c2;
  }
  for (int i = 0; i < 128; i++) {
    const int32_t r = isqrt(i * 64);
    HOLE[i] = (uint8_t)(r <= 50 ? 255 : r >= 58 ? 0 : 255 - ((r - 50) * 255) / 8);
    int32_t d = r - 61;
    d = d < 0 ? -d : d;
    RIMW[i] = (uint8_t)(d >= 12 ? 0 : (190 * ss8(256 - (d * 256) / 12)) >> 8);
  }
  for (int i = 0; i < 256; i++) {
    const int32_t d = isqrt(i * 4);
    PE[i] = (uint8_t)((190 * ss8(256 - (d * 256) / 32)) >> 8);
    int32_t v = 0;
    if (d <= 9) v = 255;
    else if (d <= 20) v = 40 + ((215 * ss8(256 - ((d - 9) * 256) / 11)) >> 8);
    else if (d <= 30) v = (40 * ss8(256 - ((d - 20) * 256) / 10)) >> 8;
    PL[i] = (uint8_t)v;
  }
  for (int i = 0; i <= 128; i++) {
    if (i <= 51) {
      FR[i] = 255;
      FD[i] = 0;
      continue;
    }
    const int32_t t = 256 - ((i - 51) * 256) / 77;
    FR[i] = (uint8_t)((ss8(t) * 255) >> 8);
    FD[i] = (((1530 * t * (256 - t)) >> 16) * 128) / 77;
  }
  if (!sectMem) sectMem = (uint8_t*)PFMem::alloc(2 * 4096 + 8192 + 8192 * 4);
  accMem = sectMem ? sectMem + 2 * 4096 : nullptr;
  baseMem = sectMem ? accMem + 8192 : nullptr;
  if (sectMem)
    for (int i = 0; i < 2 * 4096 + 8192 + 8192 * 4; i++) sectMem[i] = 0;
  for (int p = 0; p < 2; p++) {
    Plate& P = pl[p];
    P.t = 0;
    P.T = 50000000;
    P.n = 0;
    P.lean = 0;
    P.rw = 288;
    P.h0 = P.gb = P.gh = 0;
    P.cx = P.cy = P.ocx = P.ocy = 512;
    for (int k = 0; k < 8; k++) {
      P.wx[k] = P.wy[k] = P.off[k] = P.so[k] = 0;
      P.tint[k] = 0;
      P.owx[k] = P.owy[k] = 0;
      P.otint[k] = 0;
    }
    for (int k = 0; k < 32; k++) {
      P.jit[k] = 0;
      P.has[k] = 0;
    }
    P.inv2sp = 0;
    P.sect = sectMem ? sectMem + p * 4096 : nullptr;
    P.on = 0;
    P.blend = 0;
  }
  stN = 0;
  kin = 0;
  rat = 2048;
  bandsQ = 0;
  lt1 = 0;
  lt2 = 0;
  fcount = 0;
  fullPass = 1;
}

// the knobs read into the model, and us of time
void advance(int32_t us) {
  const float k1 = kinship < 0.0f ? 0.0f : kinship > 1.0f ? 1.0f : kinship;
  const float k2 = ratio < 0.0f ? 0.0f : ratio > 4.0f ? 4.0f : ratio;
  const float k3 = wells < -1.0f ? -1.0f : wells > 1.0f ? 1.0f : wells;
  const float k4 = bands < 0.0f ? 0.0f : bands > 1.0f ? 1.0f : bands;
  kin = PFMath::ifloor(k1 * 1024.0f + 0.5f);
  rat = PFMath::ifloor(k2 * 1024.0f + 0.5f);
  const int32_t wq = PFMath::ifloor(k3 * 1024.0f + 0.5f);
  const int32_t bq = PFMath::ifloor(k4 * 1024.0f + 0.5f);
  bandsQ = bq <= 80 ? 0 : ((bq - 80) * 3332) >> 10;
  const int32_t n = wq < 0 ? 6 - ((-wq * 3 + 512) >> 10) : 6 + ((wq * 2 + 512) >> 10);
  if (n != stN) {
    stN = n;
    repunch();
  }
  us = us > 100000 ? 100000 : us;
  lt1 = (lt1 + (uint32_t)us) % (uint32_t)(LAMP1 * 1024);
  lt2 = (lt2 + (uint32_t)us) % (uint32_t)(LAMP2 * 1024);
  for (int p = 0; p < 2; p++) {
    Plate& P = pl[p];
    P.blend = P.blend > us ? P.blend - us : 0;
    P.t += us;
    if (P.t >= P.T) swapPlate(p);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kinship, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &ratio, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &wells, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bands, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!sectMem) return;
  advance((int32_t)(dt * 1000000.0f + 0.5f));
}

// how a plate's old wells (round cx, cy) shade a LED while they fade: the hole (Q8) and its tint, the rim (Q8)
inline void wellAt(int n, const int32_t* wx, const int32_t* wy, const uint8_t* tint, int32_t cx, int32_t cy,
                   int32_t px, int32_t py, int32_t* out) {
  int32_t hole = 0, rim = 0, tn = 0;
  for (int k = 0; k < n; k++) {
    const int32_t dx = px - wx[k], dy = py - wy[k];
    const int32_t d = dx * dx + dy * dy;
    if (d < 8192) {
      const int32_t wi = d >> 6;
      if (HOLE[wi] > hole) {
        hole = HOLE[wi];
        tn = tint[k];
      }
      if (RIMW[wi] > rim) rim = RIMW[wi];
    }
  }
  const int32_t dx = px - cx, dy = py - cy, rc2 = dx * dx + dy * dy;
  if (rc2 < 10700) {
    const int32_t wi = (rc2 * 49) >> 12;
    if (HOLE[wi] > hole) {
      hole = HOLE[wi];
      tn = 0;
    }
    if (RIMW[wi] > rim) rim = RIMW[wi];
  }
  out[0] = hole;
  out[1] = rim;
  out[2] = tn;
}

// The field a well of load 4096 puts at a LED, 1 / r^2 inside the front: out[0] the field, out[1]
// the unfronted field times the front's fall, out[2] the front's own level. A system's field is its
// load times this, so the four systems share one reckoning.
inline void unit(int32_t iv, int32_t r2, int32_t* out) {
  if (r2 >= gL2B) {
    out[0] = out[1] = out[2] = 0;
    return;
  }
  const int32_t fi = ((r2 >> 5) * gMBB) >> 16;
  out[0] = (iv * FR[fi]) >> 8;
  out[1] = (iv * FD[fi]) >> 8;
  out[2] = FR[fi];
}
// and its slope a LED: it falls as 2(p - w)/r^2, and again where its front thins
inline void slope(const int32_t* U, int32_t dx, int32_t dy, int32_t iv, int32_t* out) {
  out[0] = ((U[0] * ((dx * iv) >> 12)) >> 11) + ((U[1] * ((dx * gMBB) >> 12)) >> 11);
  out[1] = ((U[0] * ((dy * iv) >> 12)) >> 11) + ((U[1] * ((dy * gMBB) >> 12)) >> 11);
}

// The precipitin lines at a LED inside the antiserum's front, between its nearest outer well i and
// the next nearest j: their cover, 0..255. Each system draws i's private arc, j's private arc where
// it runs on past the junction, and the shared antigen's line through i, j and their other
// neighbours h and k. A line lights a LED by its distance to it, the miss over the slope.
int32_t lines(const Plate& P, int32_t px, int32_t py, int32_t dxc, int32_t dyc, int32_t rc2, int i, int j) {
  const int n = P.n;
  const int32_t fic = ((rc2 >> 5) * gMBB) >> 16, fc = FR[fic], ivc = inv28(rc2);
  const int32_t B = ((ivc >> 4) * fc) >> 8, BD = ((ivc >> 4) * FD[fic]) >> 8;
  const int ip = i + 1 == n ? 0 : i + 1, im = i == 0 ? n - 1 : i - 1;
  const bool up = j == ip;
  const int h = up ? im : ip;
  const int k = up ? (j + 1 == n ? 0 : j + 1) : j == 0 ? n - 1 : j - 1;
  const int32_t dxi = px - P.wx[i], dyi = py - P.wy[i], ri2 = dxi * dxi + dyi * dyi, ivi = inv28(ri2);
  const int32_t dxj = px - P.wx[j], dyj = py - P.wy[j], rj2 = dxj * dxj + dyj * dyj, ivj = inv28(rj2);
  unit(ivi, ri2, UI);
  unit(ivj, rj2, UJ);
  const int32_t dxh = px - P.wx[h], dyh = py - P.wy[h], dxk = px - P.wx[k], dyk = py - P.wy[k];
  int32_t ivh = 0, ivk = 0;
  if (gwS > 0) {
    const int32_t rh2 = dxh * dxh + dyh * dyh, rk2 = dxk * dxk + dyk * dyk;
    ivh = inv28(rh2);
    ivk = inv28(rk2);
    unit(ivh, rh2, UH);
    unit(ivk, rk2, UK);
  }
  const int32_t qi = KQ[i], qj = KQ[j], s0 = KS[i], s1 = KS[j], s2 = KS[h], s3 = KS[k];
  // j's private arc runs on past the bisector into i's side, then fades
  int32_t ext = 256 - ((((rj2 - ri2) * P.inv2sp) >> 18) - greach) * 8;
  ext = ext > 256 ? 256 : ext < 0 ? 0 : ext;
  int32_t arm = (KV[i] - KV[j] + gmg) * 4;
  arm = arm > 256 ? 256 : arm < 0 ? 0 : arm;
  ext = (ext * arm) >> 8;
  int32_t acc = 0, gcx = 0, gcy = 0;
  bool ready = false;
  for (int b = 0; b < 4; b++) {
    const int32_t wb = BW[b];
    if (wb == 0) continue;
    const int32_t ai = AL[i * 4 + b], aj = AL[j * 4 + b], ah = gwS > 0 ? AL[h * 4 + b] : 0, ak = gwS > 0 ? AL[k * 4 + b] : 0;
    const int32_t fi = (ai * UI[0]) >> 12, fj = (aj * UJ[0]) >> 12, fh = (ah * UH[0]) >> 12, fk = (ak * UK[0]) >> 12;
    for (int line = 0; line < 3; line++) {
      int32_t F, wl, fs;
      if (line == 0) {
        if (gwP == 0) continue;
        F = (qi * fi) >> 8;
        wl = gwP;
        fs = UI[2];
      } else if (line == 1) {
        if (gwP == 0 || ext == 0) continue;
        F = (qj * fj) >> 8;
        wl = (gwP * ext) >> 8;
        fs = UJ[2];
      } else {
        if (gwS == 0) continue;
        F = (s0 * fi + s1 * fj + s2 * fh + s3 * fk) >> 8;
        wl = gwS;
        fs = UI[2];
      }
      if (F == 0) continue;
      const int32_t D = F - B, aD = D < 0 ? -D : D;
      if (aD >= 5658 || aD * 4 >= 3 * (F + B)) continue;
      if (!ready) {
        ready = true;
        slope(UI, dxi, dyi, ivi, GI);
        slope(UJ, dxj, dyj, ivj, GJ);
        if (gwS > 0) {
          slope(UH, dxh, dyh, ivh, GH);
          slope(UK, dxk, dyk, ivk, GK);
        }
        gcx = ((B * ((dxc * ivc) >> 12)) >> 11) + ((BD * ((dxc * gMBB) >> 12)) >> 11);
        gcy = ((B * ((dyc * ivc) >> 12)) >> 11) + ((BD * ((dyc * gMBB) >> 12)) >> 11);
      }
      int32_t gx, gy;
      if (line == 0) {
        gx = (qi * ((ai * GI[0]) >> 12)) >> 8;
        gy = (qi * ((ai * GI[1]) >> 12)) >> 8;
      } else if (line == 1) {
        gx = (qj * ((aj * GJ[0]) >> 12)) >> 8;
        gy = (qj * ((aj * GJ[1]) >> 12)) >> 8;
      } else {
        gx = (s0 * ((ai * GI[0]) >> 12) + s1 * ((aj * GJ[0]) >> 12) + s2 * ((ah * GH[0]) >> 12) + s3 * ((ak * GK[0]) >> 12)) >> 8;
        gy = (s0 * ((ai * GI[1]) >> 12) + s1 * ((aj * GJ[1]) >> 12) + s2 * ((ah * GH[1]) >> 12) + s3 * ((ak * GK[1]) >> 12)) >> 8;
      }
      gx -= gcx;
      gy -= gcy;
      gx = gx > 2000 ? 2000 : gx < -2000 ? -2000 : gx;
      gy = gy > 2000 ? 2000 : gy < -2000 ? -2000 : gy;
      int32_t n2 = gx * gx + gy * gy;
      n2 = n2 < 64 ? 64 : n2;
      const int32_t D2 = D * D;
      if (D2 >= 4 * n2) continue;
      const int32_t idx = (D2 * 64) / n2;
      // its cross-section, young or mature, faded where the two fronts multiplied fall under a quarter
      int32_t I = (PE[idx] * (256 - gmat) + PL[idx] * gmat) >> 8;
      int32_t ff = (fc * fs * 4) >> 8;
      ff = ff > 256 ? 256 : ff;
      I = (I * ff) >> 8;
      I = (I * ((BSTR[b] * wb) >> 8)) >> 8;
      I = (I * wl) >> 8;
      acc = acc + I - ((acc * I) >> 8);
    }
  }
  return acc > 255 ? 255 : acc;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!sectMem) {
    PFCanvas::present();
    return;
  }
  if (stN == 0) advance(0);
  const int32_t kin8 = kin >> 2;
  const int32_t wK = (kin * (1024 - kin)) >> 8;
  gwS = kin8 >= 128 ? 256 : kin8 * 2;
  gwP = 256 - kin8;
  // a private arc runs on past a junction: an X at 0, a spur in the middle, not at all past it
  gmg = (128 - kin8) * 2;
  greach = REACH + ((wK * 40) >> 10);
  const int32_t lr16 = ((rat - 2048) * 19661) >> 20;
  // the lamp's bearing, from the upper left at the start: it goes round and sways
  const int32_t lamp = 640 + (int32_t)(lt1 / (uint32_t)LAMP1) + ((90 * isin((int32_t)(lt2 / (uint32_t)LAMP2))) >> 14);
  const int32_t lcx = isin(lamp + 256), lcy = isin(lamp);
  // the gel, the wells and the lines are worked out for a sixth of the rows a frame, all of them after both plates are punched afresh
  const int32_t full = fullPass, tick = fcount;
  fullPass = 0;
  fcount = tick == 5 ? 0 : tick + 1;
  BW[0] = 256;
  for (int b = 1; b < 4; b++) {
    const int32_t v = (bandsQ - (b - 1) * 1024) >> 2;
    BW[b] = v < 0 ? 0 : v > 256 ? 256 : v;
  }

  for (int p = 0; p < 2; p++) {
    Plate& P = pl[p];
    const int n = P.n;
    int32_t ph = P.t / (P.T >> 12);
    ph = ph > 4096 ? 4096 : ph;
    // the diffusion's clock, which had run h0 when the plate was set down
    ph = P.h0 + (((4096 - P.h0) * ph) >> 12);
    int32_t mat = ((ph - 150) * 256) / 1600;
    mat = ss8(mat < 0 ? 0 : mat > 256 ? 256 : mat);
    const int32_t rem = P.T - P.t;
    int32_t fo = rem < FADE_US ? rem / 5860 : 256;
    fo = fo < 0 ? 0 : fo;
    if (P.t < FADE_US) fo = (fo * (P.t / 5860)) >> 8;  // and fade in over the first 1.5 s
    const int32_t bright = (mat * fo) >> 8;
    const int32_t creep = -((ph * 20) >> 12);
    const int32_t L2B = KB * (ph + PH0);
    int32_t L2H = (KB * (ph + PH0)) >> 2;
    L2H = L2H < 3600 ? 3600 : L2H > 10816 ? 10816 : L2H;
    const int32_t MBH = 268435456 / L2H;
    const int32_t MBB = 268435456 / L2B;
    gL2B = L2B;
    gMBB = MBB;
    gmat = mat;
    for (int b = 0; b < 4; b++) {
      for (int k = 0; k < n; k++)
        AL[k * 4 + b] = P.has[k * 4 + b] && BW[b] > 0
                            ? exp2q8(lr16 + creep + P.lean + P.off[k] + P.jit[k * 4 + b] + BOFF[b])
                            : 0;
    }
    // each antigen meets its own antibody, matched to the knob: private and shared lines run together in the middle
    const int32_t g = kin8 <= 128 ? 0 : ss8((kin8 - 128) * 2);
    const int32_t sS = 132 + (((SM - 132) * g) >> 8);
    for (int k = 0; k < n; k++) {
      int32_t v = kin8 + ((P.so[k] * wK * 60) >> 17);
      v = v < 0 ? 0 : v > 256 ? 256 : v;
      KV[k] = v;
      const int32_t q = kin8 < 256 ? ((256 - v) << 8) / (256 - kin8) : 0;
      KQ[k] = q > 512 ? 512 : q;
      const int32_t s = kin8 > 0 ? (v * sS) / kin8 : 0;
      KS[k] = s > 1024 ? 1024 : s;
    }
    const int32_t blendW = P.blend > 0 ? P.blend / 4688 : 0;

    for (int ly = 0; ly < 64; ly++) {
      const int y = p * 64 + ly;
      const int32_t py = ly * 16 + 8;
      const int32_t dyd = py - 512, dyc = py - P.cy;  // from the dish's centre and from the centre well
      const bool fresh = full || (ly + tick) % 6 == 0;
      for (int x = 0; x < W; x++) {
        const int32_t px = x * 16 + 8;
        const int32_t dxd = px - 512, dxc = px - P.cx;
        const int32_t rd2 = dxd * dxd + dyd * dyd, rc2 = dxc * dxc + dyc * dyc;
        if (rd2 >= RIM2) {
          PFCanvas::setPixel(x, y, 6, 6, 8);
          continue;
        }
        const int o = y * 64 + x;
        // in this frame's sixth of the rows: the gel, the wells and the lines, kept with the share of the lamp's light the LED takes
        if (fresh) {
          const int32_t ai = (rd2 >> 8) * 3;
          const int32_t gw = GW[rd2 >> 8];
          int32_t cr = AG[ai] + (((P.gb + P.gh) * gw) >> 8), cg = AG[ai + 1] + ((P.gb * gw) >> 8),
                  cb = AG[ai + 2] + (((P.gb - P.gh) * gw) >> 8);
          if (rc2 < L2B) {
            const int32_t f = FR[((rc2 >> 5) * MBB) >> 16];
            cr += (HZ[0] * f) >> 8;
            cg += (HZ[1] * f) >> 8;
            cb += (HZ[2] * f) >> 8;
          }
          const int sec = P.sect[ly * 64 + x];
          const int i = sec & 15, j = sec >> 4;
          const int32_t dxi = px - P.wx[i], dyi = py - P.wy[i], ri2 = dxi * dxi + dyi * dyi;
          if (ri2 < L2H) {
            const int32_t f = FR[((ri2 >> 5) * MBH) >> 16];
            const int32_t* ht = HT[P.tint[i]];
            cr += (ht[0] * f) >> 8;
            cg += (ht[1] * f) >> 8;
            cb += (ht[2] * f) >> 8;
          }
          // the wells: only the nearest outer one and the centre one can reach a LED
          int32_t hole = 0, rim = 0, tn = 0;
          if (ri2 < 8192) {
            hole = HOLE[ri2 >> 6];
            rim = RIMW[ri2 >> 6];
            tn = P.tint[i];
          }
          if (rc2 < 10700) {
            const int32_t wi = (rc2 * 49) >> 12;
            if (HOLE[wi] > hole) {
              hole = HOLE[wi];
              tn = 0;
            }
            if (RIMW[wi] > rim) rim = RIMW[wi];
          }
          if (blendW > 0) {
            wellAt(P.on, P.owx, P.owy, P.otint, P.ocx, P.ocy, px, py, oshell);
            if (oshell[0] * blendW > hole * (256 - blendW)) tn = oshell[2];
            hole = (hole * (256 - blendW) + oshell[0] * blendW) >> 8;
            rim = (rim * (256 - blendW) + oshell[1] * blendW) >> 8;
          }
          if (rim > 0) {
            cr += ((122 - cr) * rim) >> 8;
            cg += ((140 - cg) * rim) >> 8;
            cb += ((142 - cb) * rim) >> 8;
          }
          if (hole > 0) {
            const int32_t* tc = TINT[tn];
            cr += ((tc[0] - cr) * hole) >> 8;
            cg += ((tc[1] - cg) * hole) >> 8;
            cb += ((tc[2] - cb) * hole) >> 8;
          }
          // precipitin lines, where the antiserum has reached
          const int32_t acc = bright > 0 && hole < 200 && rc2 < L2B ? lines(P, px, py, dxc, dyc, rc2, i, j) : 0;
          const int32_t lw = ((256 - rim) * (256 - hole)) >> 8;
          baseMem[o * 4] = (uint8_t)cr;
          baseMem[o * 4 + 1] = (uint8_t)cg;
          baseMem[o * 4 + 2] = (uint8_t)cb;
          baseMem[o * 4 + 3] = (uint8_t)(lw > 255 ? 255 : lw);
          accMem[o] = (uint8_t)((acc * (256 - hole)) >> 8);
        }
        // every frame, the lamp: a sheen across the gel and a glint along the meniscus on its side, a shade on the other
        const int32_t sh = (dxd * lcx + dyd * lcy) >> 14;
        const int32_t gl = (MEN[rd2 >> 8] * sh) >> 9;
        const int32_t lg = ((((sh * 6) >> 8) + (gl > 0 ? (gl * 40) >> 8 : (gl * 20) >> 8)) * baseMem[o * 4 + 3]) >> 8;
        int32_t vr = baseMem[o * 4] + lg, vg = baseMem[o * 4 + 1] + lg, vb = baseMem[o * 4 + 2] + lg;
        const int32_t acc = (accMem[o] * bright) >> 8;
        if (acc > 0) {
          vr += ((IVORY[0] - vr) * acc) >> 8;
          vg += ((IVORY[1] - vg) * acc) >> 8;
          vb += ((IVORY[2] - vb) * acc) >> 8;
        }
        PFCanvas::setPixel(x, y, (uint8_t)(vr < 0 ? 0 : vr), (uint8_t)(vg < 0 ? 0 : vg), (uint8_t)(vb < 0 ? 0 : vb));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace PrecipitinArcs
