// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Kaye Leap
// Author:  patternflow-lab
// Lineage: original, pattern round 521; the Kaye effect, first described by Alan Kaye in 1963 for a stream of a shear-thinning liquid poured onto its own heap, and explained by Versluis, Blom, van der Meer, van der Weele and Lohse (2006) as a jet that slides out of a dimple on a thin layer of its own sheared liquid, steepens and dies when it meets the incoming stream; liquid rope coiling where the stream lands; a stream that thins as it falls by keeping its flow
// Twin:    incoming/pattern-study/patterns/kaye-leap.js (the JavaScript is the source of truth)
//
// The device's copy of Kaye Leap, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it
// with firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. A step moves up to seven threads of 128
// drops each and lays what lands into 64 heap columns. A frame draws each
// pair of falling drops of one kind as one capsule into a cover buffer (a
// thread steep enough is scanned only inside its band on each row), each
// coil as twelve pieces round its landing point, then lights the cover and
// the heaps row by row and mirrors them in the glass under the plate. Rows
// above every heap and the plate light only the threads. The 64 x 128 frame
// is turned onto the panel, and setFrame() clears it, so black LEDs are not
// written. Square roots go digit by digit, and a capsule takes its
// reciprocals from tables, so the divisions left are the heaps' colour mix
// and one for each coil. The board estimate is 7.3 ms at the opening and
// 9.1 ms with six pourers. No libm call runs after setup(); setup() takes
// 87 KB from PFMem in 15 buffers (the drops and the frame) and the statics
// come to 11 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace KayeLeap {
const char* NAME = "Kaye Leap";
const char* const KNOB_LABELS[4] = {"Slip", "Pourers", "Ramp", "Drop"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 20;
constexpr int MAXS = 7;
constexpr int NP = 128;
constexpr int32_t GQ = 34;
constexpr int32_t NZY = -24 * 256;
constexpr int32_t V0 = 300;
constexpr int PREFILL = 500;
constexpr int NTINT = 7;
constexpr int NB = 16;

// knobs, opening where the Lab opens them
float slipK = 0.0f;
float pourersK = 2.0f;
float rampK = 0.0f;
float dropK = 0.06f;

// the shampoos: gold, emerald, rose, violet, aqua, pearl, coral
static const int32_t TR[NTINT] = {255, 50, 255, 165, 40, 236, 255};
static const int32_t TG[NTINT] = {168, 228, 64, 92, 206, 226, 112};
static const int32_t TB[NTINT] = {36, 112, 150, 255, 255, 214, 70};

static int16_t SIN[1024];
static int16_t RAD[160];
static int16_t TUBE[256];
static int16_t SPEC[256];
static int32_t RCP[512], IUT[256], I2T[256];

// the heap, per column, Q8
static int32_t HP[W], HR[W], HG[W], HB[W], HT[W];
// threads
static int32_t on_[MAXS], tint[MAXS], nx[MAXS], nv[MAXS], tx[MAXS], life[MAXS], rest[MAXS], flow[MAXS], glug[MAXS];
static uint32_t seq[MAXS];
static int32_t head[MAXS], lx[MAXS], mode[MAXS], dir[MAXS], th[MAXS], om[MAXS], ref[MAXS], skip[MAXS], sx[MAXS], sq[MAXS];
static int32_t cph[MAXS], ca[MAXS], land[MAXS], rl[MAXS], hx[MAXS], bc[MAXS];
// each bottle's colour, a ring
static int32_t BR[NB], BG[NB], BB[NB];
// per column while drawing: the plate's row, the heap's first row and top, its light
static int32_t PLR[W], HY[W], TPc[W], SB[W], FL[W];
static int32_t bn = 0;
static int32_t cp = 32 << 8; // where along the plate the bottles are poured now, Q8
static int32_t ct = 32 << 8; // and where that is heading
// drops
int32_t* PX = nullptr; // drops: place and speed, Q8
int32_t* PY = nullptr;
int32_t* VX = nullptr;
int32_t* VY = nullptr;
int32_t* PZ = nullptr; // size
uint32_t* PS = nullptr; // sequence along its thread
uint8_t* PF = nullptr; // 0 gone, 1 falling, 2 leaping, 3 skipping, 4 a bead as the bottle runs dry
uint8_t* PC = nullptr; // bottle

uint8_t* CV = nullptr;  // how much thread covers this LED
uint8_t* CU = nullptr;  // where across the tube it is, lit edge 0
uint8_t* CI = nullptr;  // which shampoo
uint16_t* CD = nullptr; // how bright, 256 full
uint8_t* FR = nullptr;  // the finished frame, which the mirror reads
uint8_t* FG = nullptr;
uint8_t* FB = nullptr;

static uint32_t rs = 1;
static bool built = false, first = true, filled = false, tabled = false;
static uint32_t tr = 0;
static int32_t acc = 0;
static uint32_t now = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 246;

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  RCP[0] = 0;
  for (int i = 1; i < 512; i++) RCP[i] = (1 << 15) / i;
  for (int i = 0; i < 256; i++) {
    IUT[i] = (128 << 16) / ((i << 3) + 4);
    I2T[i] = (1 << 19) / ((i << 3) + 4);
  }
  for (int i = 0; i < 160; i++) {
    const int32_t v = (i << 4) + 8;
    int32_t r = (560 * isqrt((V0 << 16) / v)) >> 8;
    if (r > 620) r = 620;
    if (r < 200) r = 200;
    RAD[i] = (int16_t)r;
  }
  for (int i = 0; i < 256; i++) {
    const int32_t u = i - 128;
    const int32_t nz = isqrt(16384 - u * u);
    int32_t d = u * -70 + nz * 106;
    if (d < 0) d = 0;
    const int32_t rim = 128 - nz;
    TUBE[i] = (int16_t)(70 + ((d * 150) >> 14) + ((rim * 70) >> 7));
    int32_t hz = u * -42 + nz * 120;
    if (hz < 0) hz = 0;
    uint32_t p = (uint32_t)(hz * 4);
    if (p > 65535u) p = 65535u;
    for (int k = 0; k < 5; k++) p = (p * p) >> 16;
    SPEC[i] = (int16_t)((p * 255u) >> 16);
  }
  tabled = true;
}

static inline int32_t plateC() { return (54 << 8) + (((k4s + 4096) * 56 * 256) >> 13); }
static inline int32_t tilt() { return (k3s * 100) >> 12; }
static inline int32_t plateY(int32_t pc, int32_t tl, int32_t x) { return pc + (x - 32) * tl; }

static int32_t farFrom(int s) {
  int32_t best = 32 << 8;
  int32_t bd = -1;
  for (int k = 0; k < 6; k++) {
    int32_t c = cp + (((int32_t)(rnd() % 31u) - 15) << 8);
    if (c < (10 << 8)) c = 10 << 8;
    if (c > (54 << 8)) c = 54 << 8;
    int32_t d = 1 << 20;
    for (int o = 0; o < MAXS; o++) {
      if (o == s || !on_[o]) continue;
      const int32_t e = c - tx[o] < 0 ? tx[o] - c : c - tx[o];
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

static void start(int s) {
  on_[s] = 1;
  int32_t t = (int32_t)(rnd() % (uint32_t)NTINT);
  for (int k = 0; k < 4; k++) {
    bool used = false;
    for (int o = 0; o < MAXS; o++)
      if (o != s && on_[o] && tint[o] == t) used = true;
    if (!used) break;
    t = (int32_t)(rnd() % (uint32_t)NTINT);
  }
  tint[s] = t;
  const int32_t u = (int32_t)(rnd() % (uint32_t)NTINT);
  const int32_t m = (int32_t)(rnd() % 110u);
  const int32_t e = bn;
  bn = (bn + 1) & (NB - 1);
  BR[e] = TR[t] + (((TR[u] - TR[t]) * m) >> 8);
  BG[e] = TG[t] + (((TG[u] - TG[t]) * m) >> 8);
  BB[e] = TB[t] + (((TB[u] - TB[t]) * m) >> 8);
  bc[s] = e;
  const int32_t x = farFrom(s);
  nx[s] = x;
  hx[s] = x << 4;
  tx[s] = x;
  nv[s] = 0;
  lx[s] = x;
  life[s] = 600 + (int32_t)(rnd() % 800u);
  flow[s] = 200 + (int32_t)(rnd() % 110u);
  glug[s] = 14;
  mode[s] = 0;
  ref[s] = 50;
  sx[s] = -1;
  ca[s] = 0;
  land[s] = 99;
  seq[s] += 2u;
}

static void lay(int32_t x, int32_t amt, int32_t t) {
  for (int d = -1; d <= 1; d++) {
    const int32_t c = x + d;
    if (c < 0 || c >= W) continue;
    const int32_t a = d == 0 ? amt >> 1 : amt >> 2;
    HP[c] += a;
    int32_t w = (a << 12) / (HP[c] + 64);
    if (w > 256) w = 256;
    HR[c] += (((BR[t] << 8) - HR[c]) * w) >> 8;
    HG[c] += (((BG[t] << 8) - HG[c]) * w) >> 8;
    HB[c] += (((BB[t] << 8) - HB[c]) * w) >> 8;
  }
}

static inline int32_t coilR(int32_t r) { return r * 2 + 128; }

static void step() {
  now += 1u;
  // the pouring moves along the plate over half a minute or so
  if (rnd() % 1500u == 0u) ct = (18 + (int32_t)(rnd() % 29u)) << 8;
  cp += (ct - cp) >> 9;
  const int32_t slip = k1s;
  int32_t n = 1 + ((k2s * 2 + 512) >> 10);
  if (n > MAXS - 1) n = MAXS - 1;
  const int32_t pc = plateC();
  const int32_t tl = tilt();
  const int32_t rampA = (k3s * 3880) >> 12;
  const int32_t fall = (pc - NZY) >> 8;
  const int32_t yld = 330 - ((slip * 110) >> 12);
  for (int x = 0; x < W; x++) HT[x] = HP[x];
  for (int x = 0; x < W - 1; x++) {
    const int32_t a = HT[x];
    const int32_t b = HT[x + 1];
    const int32_t sum = a + b;
    const int32_t d = a - b + ((tl * sum) >> 9);
    int32_t f = 0;
    if (d > yld) f = ((d - yld) * 80) >> 8;
    else if (d < -yld) f = ((d + yld) * 80) >> 8;
    if (f > 0 && f > a >> 2) f = a >> 2;
    if (f < 0 && -f > b >> 2) f = -(b >> 2);
    HP[x] -= f;
    HP[x + 1] += f;
    if (f != 0) {
      const int src = f > 0 ? x : x + 1;
      const int dst = f > 0 ? x + 1 : x;
      const int32_t af = f > 0 ? f : -f;
      int32_t w = (af << 8) / (HP[dst] + 64);
      if (w > 128) w = 128;
      HR[dst] += ((HR[src] - HR[dst]) * w) >> 8;
      HG[dst] += ((HG[src] - HG[dst]) * w) >> 8;
      HB[dst] += ((HB[src] - HB[dst]) * w) >> 8;
    }
  }
  if ((now & 15u) == 0u) {
    for (int x = 0; x < W; x++) {
      int32_t h = HP[x];
      h -= ((h * 3) >> 8) + 1;
      if (h < 0) h = 0;
      HP[x] = h;
    }
  }
  HP[0] = (HP[0] * 200) >> 8;
  HP[W - 1] = (HP[W - 1] * 200) >> 8;

  int32_t act = 0;
  for (int s = 0; s < MAXS; s++)
    if (on_[s] == 1) act++;
  for (int s = 0; s < MAXS; s++) {
    if (on_[s] == 0) {
      if (rest[s] > 0) rest[s]--;
      else if (act < n) {
        start(s);
        act++;
      }
    } else if (on_[s] == 1) {
      if (--life[s] <= 0 || act > n) {
        on_[s] = 2;
        act--;
      }
    }
    if (on_[s] == 2) {
      flow[s] -= 2;
      if (flow[s] <= 70) {
        on_[s] = 0;
        rest[s] = 25 + (int32_t)(rnd() % 75u);
        mode[s] = 0;
      }
    }
    if (on_[s]) {
      if (rnd() % 300u == 0u) tx[s] = farFrom(s);
      else if (rnd() % 60u == 0u) {
        // of three spots near it, the one with the most room from the other hands
        int32_t bd = -1;
        for (int k = 0; k < 3; k++) {
          int32_t t = nx[s] + ((int32_t)(rnd() % 49u) - 24) * 256;
          if (t < 8 << 8) t = 8 << 8;
          if (t > 56 << 8) t = 56 << 8;
          int32_t d = 1 << 20;
          for (int o = 0; o < MAXS; o++) {
            if (o == s || !on_[o]) continue;
            const int32_t e = t - tx[o] < 0 ? tx[o] - t : t - tx[o];
            if (e < d) d = e;
          }
          if (d > bd) {
            bd = d;
            tx[s] = t;
          }
        }
      }
    }
    // two hands closer than four LEDs step apart, six LEDs each way
    if (on_[s] == 1) {
      for (int o = 0; o < MAXS; o++) {
        if (o == s || on_[o] != 1) continue;
        const int32_t d = nx[s] - nx[o];
        if (d <= -1024 || d >= 1024) continue;
        const bool up = d > 0 || (d == 0 && s > o);
        if (up ? tx[s] >= nx[s] + 1024 : tx[s] <= nx[s] - 1024) break;
        int32_t t = nx[s] + (up ? 1536 : -1536);
        if (t < 8 << 8) t = 8 << 8;
        if (t > 56 << 8) t = 56 << 8;
        tx[s] = t;
        break;
      }
    }
    int32_t want = ((tx[s] << 4) - hx[s]) >> 7;
    if (want > 768) want = 768;
    if (want < -768) want = -768;
    nv[s] += (want - nv[s]) >> 3;
    hx[s] += nv[s];
    nx[s] = hx[s] >> 4;
    if (glug[s] > 0) glug[s]--;
    else if (on_[s] == 1 && rnd() % 900u == 0u) glug[s] = 6 + (int32_t)(rnd() % 6u);
    const int base = s * NP;
    // a steady thread; as the bottle runs dry it necks into beads on a thin string, then the string breaks
    if (on_[s]) {
      const bool neck = on_[s] == 2 && flow[s] < 190;
      const bool loose = neck && flow[s] < 110;
      const bool bead = neck && (now & 3u) == 0u;
      if (!loose || bead) {
        const int p = base + head[s];
        head[s] = (head[s] + 1) % NP;
        PX[p] = nx[s];
        PY[p] = NZY;
        VX[p] = nv[s] >> 4;
        VY[p] = V0;
        PF[p] = bead ? 4 : 1;
        PS[p] = seq[s];
        seq[s] += 1u;
        PC[p] = (uint8_t)bc[s];
        int32_t z = flow[s];
        if (glug[s] > 0) z += 90;
        // a bead keeps its size as it falls, so its size is its radius
        if (neck) z = bead ? flow[s] + 210 : 48;
        PZ[p] = z;
        if (loose) seq[s] += 3u;
      }
    }
    const int32_t li = lx[s] >> 8;
    const int32_t lc = li < 0 ? 0 : li > W - 1 ? W - 1 : li;
    if (ref[s] > 0) ref[s]--;
    const int32_t down = tl > 0 ? 1 : tl < 0 ? -1 : 0;
    if (mode[s] == 0) {
      int32_t rate = ((slip + 2900) * 450) >> 12;
      if (rate < 0) rate = 0;
      if (on_[s] == 1 && ref[s] == 0 && HP[lc] > 380 && (int32_t)(rnd() % 10000u) < rate) {
        mode[s] = 1;
        int32_t d = (rnd() & 1u) ? 1 : -1;
        const int32_t toward = tl < 0 ? -tl : tl;
        if (down != 0 && (int32_t)(rnd() % 256u) < 128 + toward) d = down;
        dir[s] = d;
        th[s] = 9800 + (int32_t)(rnd() % 3400u);
        om[s] = 80 - ((slip * 30) >> 12) + (int32_t)(rnd() % 40u);
        int32_t sp = ((slip + 4096) * 150) >> 13;
        sp += ((rampA < 0 ? -rampA : rampA) * 40) >> 8;
        skip[s] = (int32_t)(rnd() % 256u) < sp ? 1 : 0;
        sx[s] = -1;
        sq[s] = 0;
      }
    } else {
      th[s] -= om[s];
      if (th[s] < 1500) th[s] = 1500;
      const int32_t eff = th[s] + dir[s] * rampA;
      if (eff < 2600 || on_[s] != 1 || rnd() % 10000u < 22u) {
        mode[s] = 0;
        ref[s] = 10 + (int32_t)(rnd() % 20u);
      }
    }
    if (sx[s] >= 0 && ++sq[s] > 30) sx[s] = -1;
    if (land[s] < 99) land[s]++;
    const int32_t cmax = mode[s] == 0 && on_[s] == 1 && land[s] < 4 ? 256 : 0;
    ca[s] += (cmax - ca[s]) >> 3;
    cph[s] = (cph[s] + 2200 + fall * 14 - ((slip * 600) >> 12)) & 65535;
    const int32_t e = 107 + (((slip + 4096) * 52) >> 13);
    for (int k = 0; k < NP; k++) {
      const int p = base + k;
      const uint8_t f = PF[p];
      if (f == 0) continue;
      VY[p] += GQ;
      PX[p] += VX[p];
      PY[p] += VY[p];
      const int32_t x = PX[p] >> 8;
      if (x < -6 || x > W + 5 || PY[p] > (H + 10) << 8) {
        PF[p] = 0;
        continue;
      }
      if (x < 0 || x > W - 1) continue;
      const int32_t surf = plateY(pc, tl, x) - HP[x];
      if (PY[p] < surf || VY[p] <= 0) continue;
      const int32_t vin = VY[p] + ((VX[p] < 0 ? -VX[p] : VX[p]) >> 1);
      if (f == 1 || f == 4) {
        lx[s] = PX[p];
        land[s] = 0;
        int32_t kv = vin >> 4;
        if (kv > 159) kv = 159;
        rl[s] = (RAD[kv] * PZ[p]) >> 8;
        if (mode[s] == 1) {
          const int32_t a = th[s] + dir[s] * rampA;
          const int32_t v = (vin * e) >> 8;
          VX[p] = ((dir[s] * sinA(a) * v) >> 14) + (VX[p] >> 2);
          VY[p] = -((cosA(a) * v) >> 14);
          PX[p] += dir[s] * 160;
          PY[p] = surf - 96;
          PF[p] = 2;
          continue;
        }
        const int32_t off = ((((ca[s] * coilR(rl[s])) >> 8) * sinA(cph[s])) >> 14) >> 8;
        int32_t lxx = x + off;
        if (lxx < 0) lxx = 0;
        if (lxx > W - 1) lxx = W - 1;
        lay(lxx, 30, PC[p]);
        PF[p] = 0;
        continue;
      }
      if (f == 2 && skip[s]) {
        if (sx[s] < 0) sx[s] = PX[p];
        const int32_t dx = PX[p] - sx[s];
        if (dx > -420 && dx < 420) {
          sq[s] = 0;
          const int32_t a = th[s] + 1400 + dir[s] * rampA;
          const int32_t v = (vin * (e - 30)) >> 8;
          VX[p] = ((dir[s] * sinA(a) * v) >> 14) + (VX[p] >> 2);
          VY[p] = -((cosA(a) * v) >> 14);
          PY[p] = surf - 96;
          PF[p] = 3;
          continue;
        }
      }
      lay(x, 30, PC[p]);
      PF[p] = 0;
    }
  }
}

static bool ready() { return CV && CU && CI && CD && FR && FG && FB && PX && PY && VX && VY && PZ && PS && PF && PC && built; }

static void prefill() {
  for (int i = 0; i < PREFILL; i++) step();
  filled = true;
}

void setup() {
  if (!CV) CV = (uint8_t*)PFMem::alloc(W * H);
  if (!CU) CU = (uint8_t*)PFMem::alloc(W * H);
  if (!CI) CI = (uint8_t*)PFMem::alloc(W * H);
  if (!CD) CD = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!FR) FR = (uint8_t*)PFMem::alloc(W * H);
  if (!FG) FG = (uint8_t*)PFMem::alloc(W * H);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H);
  if (!PX) PX = (int32_t*)PFMem::alloc(MAXS * NP * sizeof(int32_t));
  if (!PY) PY = (int32_t*)PFMem::alloc(MAXS * NP * sizeof(int32_t));
  if (!VX) VX = (int32_t*)PFMem::alloc(MAXS * NP * sizeof(int32_t));
  if (!VY) VY = (int32_t*)PFMem::alloc(MAXS * NP * sizeof(int32_t));
  if (!PZ) PZ = (int32_t*)PFMem::alloc(MAXS * NP * sizeof(int32_t));
  if (!PS) PS = (uint32_t*)PFMem::alloc(MAXS * NP * sizeof(uint32_t));
  if (!PF) PF = (uint8_t*)PFMem::alloc(MAXS * NP);
  if (!PC) PC = (uint8_t*)PFMem::alloc(MAXS * NP);
  if (!CV || !CU || !CI || !CD || !FR || !FG || !FB) return;
  if (!PX || !PY || !VX || !VY || !PZ || !PS || !PF || !PC) return;
  if (!tabled) tables();
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 246;
  for (int i = 0; i < W * H; i++) {
    CV[i] = CU[i] = CI[i] = 0;
    CD[i] = 0;
    FR[i] = FG[i] = FB[i] = 0;
  }
  for (int i = 0; i < MAXS * NP; i++) {
    PX[i] = PY[i] = VX[i] = VY[i] = PZ[i] = 0;
    PS[i] = 0;
    PF[i] = PC[i] = 0;
  }
  bn = 0;
  cp = 32 << 8;
  ct = 32 << 8;
  for (int e = 0; e < NB; e++) BR[e] = BG[e] = BB[e] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int x = 0; x < W; x++) {
    HP[x] = 0;
    HT[x] = 0;
    HR[x] = 120 << 8;
    HG[x] = 120 << 8;
    HB[x] = 130 << 8;
  }
  for (int s = 0; s < MAXS; s++) {
    on_[s] = tint[s] = nx[s] = nv[s] = tx[s] = life[s] = rest[s] = flow[s] = glug[s] = 0;
    head[s] = lx[s] = mode[s] = dir[s] = th[s] = om[s] = ref[s] = skip[s] = sx[s] = sq[s] = 0;
    ca[s] = land[s] = rl[s] = hx[s] = bc[s] = 0;
    seq[s] = 0;
    cph[s] = (int32_t)(rnd() & 65535u);
  }
  built = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = slipK < -1.0f ? -1.0f : slipK > 1.0f ? 1.0f : slipK;
  const float k2 = pourersK < 0.0f ? 0.0f : pourersK > 4.0f ? 4.0f : pourersK;
  const float k3 = rampK < -1.0f ? -1.0f : rampK > 1.0f ? 1.0f : rampK;
  const float k4 = dropK < -1.0f ? -1.0f : dropK > 1.0f ? 1.0f : dropK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &slipK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pourersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dropK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// one piece of thread as a glossy capsule into the cover buffer
static void piece(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t r0, int32_t r1, int32_t c, int32_t lv) {
  const int32_t dx = (x1 - x0) >> 4;
  const int32_t dy = (y1 - y0) >> 4;
  const int32_t len2 = dx * dx + dy * dy;
  const int32_t rm = r0 > r1 ? r0 : r1;
  int32_t bx0 = ((x0 < x1 ? x0 : x1) - rm - 128) >> 8;
  int32_t bx1 = ((x0 > x1 ? x0 : x1) + rm + 128) >> 8;
  int32_t by0 = ((y0 < y1 ? y0 : y1) - rm - 128) >> 8;
  int32_t by1 = ((y0 > y1 ? y0 : y1) + rm + 128) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  if (bx0 > bx1 || by0 > by1) return;
  int32_t len = isqrt(len2);
  if (len > 511) len = 511;
  int32_t nxs = 256;
  int32_t nys = 0;
  const int32_t rl = RCP[len];
  if (len > 0) {
    nxs = (-dy * rl) >> 7;
    nys = (dx * rl) >> 7;
  }
  if (nxs + nys > 0) {
    nxs = -nxs;
    nys = -nys;
  }
  const int32_t inv = (rl * rl) >> 6;
  const int32_t ra = (r0 + r1) >> 1;
  const int32_t iu = IUT[(ra >> 3) & 255];
  const int32_t i0 = I2T[(r0 >> 3) & 255];
  const int32_t i1 = I2T[(r1 >> 3) & 255];
  // the buffers as locals: a byte store may alias any global, and the loop below would reload them
  uint8_t* const cv = CV;
  uint8_t* const cu = CU;
  uint8_t* const ci = CI;
  uint16_t* const cd = CD;
  const int32_t ady = dy < 0 ? -dy : dy;
  const int32_t adx = dx < 0 ? -dx : dx;
  const bool band = ady > 0 && ady * 2 >= adx;
  int32_t sl = 0;
  int32_t hw = 0;
  if (band) {
    sl = (dx * RCP[ady]) >> 7;
    if (dy < 0) sl = -sl;
    hw = ((rm + 128) * ((len * RCP[ady]) >> 7)) >> 8;
  }
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t ey = ((y << 8) + 128 - y0) >> 4;
    int32_t xa = bx0;
    int32_t xb = bx1;
    if (band) {
      const int32_t cx = x0 + ((((y << 8) + 128 - y0) * sl) >> 8);
      const int32_t lo = ((cx - hw - 128) >> 8) + 1;
      const int32_t hi = (cx + hw - 129) >> 8;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
    }
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t ex = ((x << 8) + 128 - x0) >> 4;
      const int32_t dot = ex * dx + ey * dy;
      const int32_t s = (ex * nxs + ey * nys) >> 4;
      int32_t a;
      if (dot <= 0 || dot >= len2) {
        const int32_t fx = dot <= 0 ? ex : ex - dx;
        const int32_t fy = dot <= 0 ? ey : ey - dy;
        const int32_t d2 = fx * fx + fy * fy;
        const int32_t r = dot <= 0 ? r0 : r1;
        const int32_t m = r * r - (d2 << 8);
        if (m <= -(r << 8)) continue;
        a = (((m >> 4) * (dot <= 0 ? i0 : i1)) >> 16) + 128;
      } else {
        int32_t t = (dot * inv) >> 16;
        if (t > 256) t = 256;
        const int32_t r = r0 + (((r1 - r0) * t) >> 8);
        a = r + 128 - (s < 0 ? -s : s);
      }
      if (a <= 0) continue;
      if (a > 255) a = 255;
      a = (a * lv) >> 8;
      const int i = (y << 6) | x;
      if (a <= cv[i]) continue;
      int32_t u = 128 - ((s * iu) >> 16);
      if (u < 0) u = 0;
      if (u > 255) u = 255;
      cv[i] = (uint8_t)a;
      cu[i] = (uint8_t)u;
      ci[i] = (uint8_t)c;
      cd[i] = (uint16_t)lv;
    }
  }
}

static inline int32_t radiusOf(int p) {
  if (PF[p] == 4) return PZ[p];
  const int32_t ay = VY[p] < 0 ? -VY[p] : VY[p];
  const int32_t ax = VX[p] < 0 ? -VX[p] : VX[p];
  const int32_t v = ay > ax ? ay + (ax >> 1) : ax + (ay >> 1);
  int32_t k = v >> 4;
  if (k > 159) k = 159;
  return (RAD[k] * PZ[p]) >> 8;
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it: black needs no write
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  {
    uint32_t* const c32 = (uint32_t*)CV;
    for (int i = 0; i < (W * H) >> 2; i++) c32[i] = 0u;
  }
  const int32_t pc = plateC();
  const int32_t tl = tilt();
  for (int s = 0; s < MAXS; s++) {
    const int base = s * NP;
    const int32_t lxi = lx[s] >> 8;
    const int32_t lc = lxi < 0 ? 0 : lxi > W - 1 ? W - 1 : lxi;
    const int32_t top = plateY(pc, tl, lc) - HP[lc];
    const int32_t cas = ca[s];
    const int32_t rls = rl[s];
    const int32_t hc = (((5 << 8) - ((k1s * 2) >> 4)) * cas) >> 8;
    const int32_t yct = top - hc;
    const bool coil = hc > 64;
    for (int k = 0; k < NP; k++) {
      const int p = base + k;
      if (PF[p] == 0) continue;
      const int q1 = base + ((k + 1) % NP);
      int q = q1;
      const uint8_t fk = PF[p];
      if (PF[q] == fk && PS[q] == PS[p] + 1u) {
        if ((PS[p] & 1u) == 0u) {
          const int q2 = base + ((k + 2) % NP);
          if (PF[q2] == fk && PS[q2] == PS[p] + 2u) q = q2;
        } else {
          const int o = base + ((k + NP - 1) % NP);
          if (PF[o] == fk && PS[o] == PS[p] - 1u) continue;
        }
      }
      int32_t x0 = PX[p];
      int32_t y0 = PY[p];
      const int32_t r0 = radiusOf(p);
      // a bead is a ball on the string, the string runs through it at its own width
      if (fk == 4) piece(x0, y0, x0, y0, r0, r0, PC[p], 256);
      if (PF[q] != 0 && (PS[q] == PS[p] + 1u || q != q1)) {
        int32_t x1 = PX[q];
        int32_t y1 = PY[q];
        const int32_t ddx = x1 - x0;
        const int32_t ddy = y1 - y0;
        const int32_t lim = q != q1 ? 5120 : 2560;
        if (ddx > -lim && ddx < lim && ddy > -lim && ddy < lim) {
          if (coil && PF[p] == 1 && PF[q] == 1) {
            if (y0 >= yct && y1 >= yct) continue;
            if (y0 > yct) {
              x0 = lx[s];
              y0 = yct;
            }
            if (y1 > yct) {
              x1 = lx[s];
              y1 = yct;
            }
          }
          int32_t ra = r0;
          int32_t rb = radiusOf(q);
          if (fk == 4) ra = rb;
          else if (PF[q] == 4) rb = ra;
          piece(x0, y0, x1, y1, ra, rb, PC[p], 256);
          continue;
        }
      }
      if (fk == 4 || (coil && PF[p] == 1 && y0 >= yct)) continue;
      piece(x0, y0, x0, y0, r0, r0, PC[p], 256);
    }
    if (coil) {
      const int32_t R = (coilR(rls) * cas) >> 8;
      int32_t pitch = (rls * 21) >> 3;
      if (pitch < 64) pitch = 64;
      const int32_t span = (hc << 8) / pitch;
      const int M = 12;
      int32_t px = lx[s];
      int32_t py = yct;
      int32_t pa = cph[s];
      for (int j = 1; j <= M; j++) {
        const int32_t t = (j << 8) / M;
        const int32_t ang = (cph[s] - ((span * t) & 0xffffff)) & 65535;
        const int32_t rr = t < 64 ? (R * t) >> 6 : R;
        const int32_t x = lx[s] + ((rr * sinA(ang)) >> 14);
        const int32_t y = yct + ((hc * t) >> 8);
        const int32_t mid = (pa - (((pa - ang) & 65535) >> 1)) & 65535;
        const bool front = cosA(mid) > 0;
        piece(px, py, x, y, rls, rls, bc[s], front ? 256 : 150);
        px = x;
        py = y;
        pa = ang;
      }
    }
  }
  for (int x = 0; x < W; x++) {
    const int32_t pl = plateY(pc, tl, x);
    const int32_t hp = HP[x];
    const int32_t tp = pl - hp;
    PLR[x] = pl >> 8;
    HY[x] = hp > 40 ? tp >> 8 : PLR[x];
    TPc[x] = tp;
    const int32_t hl = x > 0 ? HP[x - 1] : hp;
    const int32_t hr = x < W - 1 ? HP[x + 1] : hp;
    int32_t sl = (hr - hl) >> 1;
    if (sl > 512) sl = 512;
    if (sl < -512) sl = -512;
    SB[x] = 150 + ((sl * 70) >> 8);
    FL[x] = sl + 160;
  }
  int32_t top = H;
  for (int x = 0; x < W; x++) {
    if (HY[x] < top) top = HY[x];
    if (PLR[x] < top) top = PLR[x];
  }
  for (int32_t y = 0; y < top; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      const int32_t a = CV[i];
      int32_t r = 0, g = 0, b = 0;
      if (a) {
        const int c = CI[i];
        const int u = CU[i];
        const int32_t lv = CD[i];
        const int32_t sh = (TUBE[u] * lv) >> 8;
        const int32_t sp = (SPEC[u] * lv) >> 8;
        r = ((((BR[c] * sh) >> 8) + sp) * a) >> 8;
        g = ((((BG[c] * sh) >> 8) + sp) * a) >> 8;
        b = ((((BB[c] * sh) >> 8) + sp) * a) >> 8;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
      }
      FR[i] = (uint8_t)r;
      FG[i] = (uint8_t)g;
      FB[i] = (uint8_t)b;
      if (a) PFCanvas::setPixel(x, (int)y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  for (int y = top < 0 ? 0 : top; y < H; y++) {
    for (int x = 0; x < W; x++) {
      if (y >= PLR[x]) continue;
      const int i = (y << 6) | x;
      int32_t r = 0, g = 0, b = 0;
      if (y >= HY[x]) {
        const int32_t yc = (y << 8) + 128;
        int32_t cover = yc + 128 - TPc[x];
        if (cover > 256) cover = 256;
        const int32_t depth = (yc - TPc[x]) >> 8;
        int32_t sh = SB[x] - depth * 9;
        if (sh < 60) sh = 60;
        int32_t hi = 0;
        if (depth <= 1) {
          const int32_t fl = FL[x];
          hi = fl > 0 ? (fl * (depth == 0 ? 130 : 50)) >> 8 : 0;
          if (hi > 170) hi = 170;
        }
        r = (((((HR[x] >> 8) * sh) >> 8) + hi) * cover) >> 8;
        g = (((((HG[x] >> 8) * sh) >> 8) + hi) * cover) >> 8;
        b = (((((HB[x] >> 8) * sh) >> 8) + hi) * cover) >> 8;
      }
      const int32_t a = CV[i];
      if (a) {
        const int c = CI[i];
        const int u = CU[i];
        const int32_t lv = CD[i];
        const int32_t sh = (TUBE[u] * lv) >> 8;
        const int32_t sp = (SPEC[u] * lv) >> 8;
        const int32_t cr = ((BR[c] * sh) >> 8) + sp;
        const int32_t cg = ((BG[c] * sh) >> 8) + sp;
        const int32_t cb = ((BB[c] * sh) >> 8) + sp;
        r += ((cr - r) * a) >> 8;
        g += ((cg - g) * a) >> 8;
        b += ((cb - b) * a) >> 8;
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      FR[i] = (uint8_t)r;
      FG[i] = (uint8_t)g;
      FB[i] = (uint8_t)b;
      if (r | g | b) PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  for (int x = 0; x < W; x++) {
    const int32_t plr = PLR[x];
    const int32_t fr = (TPc[x] + HP[x]) & 255;
    for (int32_t y = plr < 0 ? 0 : plr; y < H; y++) {
      const int32_t my = 2 * plr - y - 1;
      int32_t r = 0, g = 0, b = 0;
      if (my >= 0 && my < plr) {
        const int j = (my << 6) | x;
        const int32_t fade = 92 - ((y - plr) * 2);
        const int32_t k = fade > 30 ? fade : 30;
        r = (FR[j] * k) >> 8;
        g = (FG[j] * k) >> 8;
        b = ((FB[j] * k) >> 8) + 2;
      }
      if (y == plr) {
        const int32_t e = 70 - (x >> 1) - ((fr * 30) >> 8);
        r += e;
        g += e;
        b += e + 8;
      } else if (y == plr + 1) {
        const int32_t e = 24 - (x >> 2);
        r += e;
        g += e;
        b += e + 4;
      }
      PFCanvas::setPixel(x, (int)y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace KayeLeap
