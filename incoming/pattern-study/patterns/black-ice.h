// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Black Ice
// Author:  patternflow-lab
// Lineage: original, pattern round 512; floating lake ice contracts as it cools (about 5e-5 per kelvin) and cracks run from the weakest places at a large fraction of the speed of sound in ice, the open water in a crack freezes again within minutes, and a hole in the sheet gathers the stress so cracks start at its rim
// Twin:    incoming/pattern-study/patterns/black-ice.js (the JavaScript is the source of truth)
//
// The device's copy of Black Ice, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A crack is not drawn as a line each frame. As a tip runs it stamps
// the LEDs it crosses with the step it passed and how much of it lies there,
// and from then on a LED reads its crack from that record: one age, one or
// two table reads for how far it has healed, one multiply. The ice, the
// moon's glint and the crack's light are packed ten bits a colour into one
// word and added at once; the glint is laid on the ice two rows a step, so a
// frame reads it back as one word and one byte. The blown snow is baked in
// setup() into two tables, 64 by 256 and 64 by 128, and a LED reads two rows
// of each, four bytes. The gust fronts are read once a row. The holes stay
// put, so the distance of every LED in their boxes is worked out in setup().
// The physics steps 16 ms at a time over at most 40 crack tips, each running
// six LEDs a step and stamping nine. The buffers in draw() are held in
// locals, so the canvas's byte stores do not make the loop reload them. The
// buffers come from PFMem, about 134 KB; the statics come to about 17 KB. No
// libm call runs after setup(), and setup() itself uses none.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BlackIce {
const char* NAME = "Black Ice";
const char* const KNOB_LABELS[4] = {"Snap", "Holes", "Strain", "Powder"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 16;
constexpr int GW = 16;
constexpr int GH = 32;
constexpr int MT = 40;
constexpr int NH = 4;
constexpr int MAXAGE = 3840;
constexpr int OPEN = 1600;
constexpr int PREFILL = 3750;
static const int32_t PULL[10] = {64, 91, 128, 181, 256, 362, 512, 724, 1024, 1024};

// knobs, opening where the Lab opens them
float snap = 0.0f;
float holes = 2.0f;
float strain = 0.0f;
float powder = 0.06f;

int32_t SIN[1024];
uint8_t WT[160];
uint8_t TA[256];
uint8_t TB[64];
int32_t CP[256];
uint8_t GL[1024];
int32_t GLP[1024];

uint16_t* BIRTH = nullptr; // the step a crack passed each LED
uint8_t* WGT = nullptr;    // how much of that crack lies on the LED
uint8_t* IDM = nullptr;    // which crack it was
int32_t* BASEP = nullptr;  // the ice itself, worked out once, ten bits a colour
int32_t* BG = nullptr;     // the ice with the moon's glint on it, a few rows brought up to date each step
uint8_t* GLV = nullptr;    // how bright the glint is on each LED
uint8_t* NZ = nullptr;     // smooth noise that tiles, 64 by 64
uint8_t* SA = nullptr;     // the snow's streamers, slanted, tiling every 256 rows
uint8_t* SB = nullptr;     // its finer drift, tiling every 128 rows
uint8_t* GF = nullptr;     // the gust fronts: how much snow is up, row by row, over 2048 rows

static int32_t REL[GW * GH];
static int32_t TX[MT], TY[MT], TAN[MT], TL[MT], TWD[MT], TID[MT], TT[MT], TBR[MT];
static int32_t HX[NH], HY[NH], HR[NH], HS[NH], HT[NH];
static int32_t HB[NH * 4];
static int32_t HD[NH * 169];
static int32_t HAB[6];

static uint32_t rs = 1;
static bool built = false, first = true, filled = false;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 0;
static int32_t na = 0, nth = 65536;
static int32_t nt = 0;
static int32_t cid = 1;
static int32_t sweep = 0, gsweep = 0;
static int32_t br = 0, bth = 65536;
static int32_t pc1 = 0, pc2 = 0, pg1 = 0, pg2 = 0, pw1 = 0;
static int32_t axisA = 0;
static int32_t offA = 0, offB = 0, offG = 0;

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}

// Newton from a power of two at or above the root
static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = 1;
  while (x * x < n) x <<= 1;
  int32_t y = (x + n / x) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
}

// the noise between its cells, at a and c in sixteenths of a cell
static int32_t nzAt(int32_t a, int32_t c) {
  const int32_t ia = (a >> 4) & 63;
  const int32_t fa = (a & 15) << 2;
  const int32_t ic = (c >> 4) & 63;
  const int32_t fc = (c & 15) << 2;
  const int32_t ia1 = (ia + 1) & 63;
  const int32_t r0 = ic * 64;
  const int32_t r1 = ((ic + 1) & 63) * 64;
  const int32_t v0 = NZ[r0 + ia] * 64 + (NZ[r0 + ia1] - NZ[r0 + ia]) * fa;
  const int32_t v1 = NZ[r1 + ia] * 64 + (NZ[r1 + ia1] - NZ[r1 + ia]) * fa;
  return (v0 * 64 + (v1 - v0) * fc) >> 12;
}

static void tables() {
  // sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i < 160; i++) {
    const int32_t u = i < 144 ? 144 - i : 0;
    WT[i] = (uint8_t)((255 * u * u) / 20736);
  }
  for (int a = 0; a < 256; a++) {
    if (a < 8) TA[a] = 255;
    else if (a < 40) TA[a] = (uint8_t)(255 - (((a - 8) * 85) >> 5));
    else TA[a] = (uint8_t)(170 - (((a - 40) * 50) / 216));
  }
  for (int i = 0; i < 64; i++) {
    int32_t v;
    if (i < 8) v = 120 - ((i * 84) >> 3);
    else if (i < 20) v = 36 - (((i - 8) * 28) / 12);
    else if (i < 28) v = 8 - (i - 20);
    else v = 0;
    TB[i] = (uint8_t)(v < 0 ? 0 : v);
  }
  for (int c = 0; c < 256; c++) {
    const int32_t r = (c * (120 + ((c * 135) >> 8))) >> 8;
    const int32_t g = (c * (180 + ((c * 75) >> 8))) >> 8;
    const int32_t b = (c * (232 + ((c * 23) >> 8))) >> 8;
    CP[c] = r | (g << 10) | (b << 20);
  }
  for (int i = 0; i < 1024; i++) {
    const int32_t d = 900 + i * 8;
    const int32_t g = (255 * 810000) / (d * d);
    GL[i] = (uint8_t)(g > 255 ? 255 : g);
    GLP[i] = ((GL[i] * 14) >> 8) | (((GL[i] * 30) >> 8) << 10) | (((GL[i] * 44) >> 8) << 20);
  }
}

void setup() {
  if (!BIRTH) BIRTH = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!WGT) WGT = (uint8_t*)PFMem::alloc(W * H);
  if (!IDM) IDM = (uint8_t*)PFMem::alloc(W * H);
  if (!BASEP) BASEP = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!BG) BG = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!GLV) GLV = (uint8_t*)PFMem::alloc(W * H);
  if (!NZ) NZ = (uint8_t*)PFMem::alloc(64 * 64);
  if (!SA) SA = (uint8_t*)PFMem::alloc(64 * 256);
  if (!SB) SB = (uint8_t*)PFMem::alloc(64 * 128);
  if (!GF) GF = (uint8_t*)PFMem::alloc(2048);
  if (!BIRTH || !WGT || !IDM || !BASEP || !BG || !GLV || !NZ || !SA || !SB || !GF) return;
  tables();
  for (int i = 0; i < W * H; i++) {
    BIRTH[i] = 0;
    WGT[i] = 0;
    IDM[i] = 0;
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  // noise: an 8 by 8 lattice of random heights, smoothed, tiling at 64
  uint8_t L[64];
  for (int i = 0; i < 64; i++) L[i] = (uint8_t)(rnd() & 255u);
  for (int y = 0; y < 64; y++) {
    const int gy = y >> 3;
    const int fy = y & 7;
    const int32_t sy = (fy * fy * (24 - 2 * fy)) >> 3;
    for (int x = 0; x < 64; x++) {
      const int gx = x >> 3;
      const int fx = x & 7;
      const int32_t sx = (fx * fx * (24 - 2 * fx)) >> 3;
      const int32_t a = L[gy * 8 + gx];
      const int32_t b = L[gy * 8 + ((gx + 1) & 7)];
      const int32_t c = L[((gy + 1) & 7) * 8 + gx];
      const int32_t d = L[((gy + 1) & 7) * 8 + ((gx + 1) & 7)];
      const int32_t top = a * 64 + (b - a) * sx;
      const int32_t bot = c * 64 + (d - c) * sx;
      NZ[y * 64 + x] = (uint8_t)((top * 64 + (bot - top) * sy) >> 12);
    }
  }
  // the snow, read out of the noise once: long streamers slanting a third of a LED a row, then a finer drift
  for (int y = 0; y < 256; y++)
    for (int x = 0; x < 64; x++) SA[y * 64 + x] = (uint8_t)nzAt(4 * y - x, 12 * x + 4 * y);
  for (int y = 0; y < 128; y++)
    for (int x = 0; x < 64; x++) SB[y * 64 + x] = (uint8_t)nzAt(8 * y - 2 * x + 832, 24 * x + 8 * y + 496);
  for (int i = 0; i < 2048; i++) GF[i] = (uint8_t)nzAt(2 * i, (i >> 1) + 500);
  // the ice: dark water seen through it, a few milky patches of refrozen slush, some frozen bubbles
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int32_t n1 = nzAt(8 * x, 8 * y);
      const int32_t n2 = NZ[((y + 17) & 63) * 64 + ((x + 29) & 63)];
      const int32_t d = (n1 * 3 + n2) >> 2;
      int32_t r = 2 + ((d * 6) >> 8);
      int32_t g = 10 + ((d * 12) >> 8);
      int32_t b = 20 + ((d * 22) >> 8);
      const int32_t n3 = nzAt(4 * x + 176, 4 * y + 640);
      if (n3 > 196) {
        const int32_t m = (n3 - 196) * 4 > 200 ? 200 : (n3 - 196) * 4;
        r += (m * 30) >> 8;
        g += (m * 36) >> 8;
        b += (m * 40) >> 8;
      }
      BASEP[y * W + x] = r | (g << 10) | (b << 20);
    }
  }
  for (int k = 0; k < 11; k++) {
    int32_t bx = 4 + (int32_t)(rnd() % 56u);
    int32_t by = 4 + (int32_t)(rnd() % 120u);
    const int32_t n = 2 + (int32_t)(rnd() % 3u);
    for (int j = 0; j < n; j++) {
      const int32_t rr = 6 + (int32_t)(rnd() % 5u);
      const int32_t lift = 56 - j * 12;
      for (int dy = -2; dy <= 2; dy++)
        for (int dx = -2; dx <= 2; dx++) {
          const int32_t px = bx + dx;
          const int32_t py = by + dy;
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          const int32_t q = dx * dx * 16 + dy * dy * 16;
          if (q >= rr * rr) continue;
          const int o = py * W + px;
          const int32_t e = (lift * (rr * rr - q)) / (rr * rr);
          const int32_t P = BASEP[o];
          const int32_t r = (P & 1023) + e;
          const int32_t g = ((P >> 10) & 1023) + e + 6;
          const int32_t b = (P >> 20) + e + 12;
          BASEP[o] = (r > 255 ? 255 : r) | ((g > 255 ? 255 : g) << 10) | ((b > 255 ? 255 : b) << 20);
        }
      bx += (int32_t)(rnd() % 3u) - 1;
      by += 1 + (int32_t)(rnd() % 2u);
    }
  }
  for (int i = 0; i < GW * GH; i++) REL[i] = -(int32_t)(rnd() % 4000u);
  for (int i = 0; i < NH; i++) {
    HX[i] = (10 + (int32_t)(rnd() % 44u)) << 8;
    HY[i] = (14 + i * 28 + (int32_t)(rnd() % 16u)) << 8;
    HR[i] = 640 + (int32_t)(rnd() % 320u);
    HT[i] = 32768 + (int32_t)(rnd() & 65535u);
    HS[i] = (int32_t)(rnd() & 32767u);
  }
  // the holes stay where they are, so their LEDs' distances are worked out once
  for (int h = 0; h < NH; h++) {
    const int32_t ext = (HR[h] >> 8) + 3;
    HB[h * 4] = (HX[h] >> 8) - ext;
    HB[h * 4 + 1] = (HX[h] >> 8) + ext;
    HB[h * 4 + 2] = (HY[h] >> 8) - ext;
    HB[h * 4 + 3] = (HY[h] >> 8) + ext;
    for (int j = 0; j <= 2 * ext; j++)
      for (int i = 0; i <= 2 * ext; i++) {
        const int32_t dx = (((HB[h * 4] + i) << 8) + 128 - HX[h]) >> 4;
        const int32_t dy = (((HB[h * 4 + 2] + j) << 8) + 128 - HY[h]) >> 4;
        HD[h * 169 + j * 13 + i] = isqrt(dx * dx + dy * dy);
      }
  }
  pc1 = (int32_t)(rnd() & 65535u);
  pc2 = (int32_t)(rnd() & 65535u);
  pg1 = (int32_t)(rnd() & 65535u);
  pg2 = (int32_t)(rnd() & 65535u);
  pw1 = (int32_t)(rnd() & 65535u);
  axisA = (int32_t)(rnd() & 16383u);
  bth = 32768 + (int32_t)(rnd() & 65535u);
  nth = 32768 + (int32_t)(rnd() & 65535u);
  na = 0;
  br = 0;
  nt = 0;
  cid = 1;
  sweep = 0;
  gsweep = 0;
  now = 0;
  offA = 0;
  offB = 0;
  offG = 0;
  tr = 0;
  acc = 0;
  first = true;
  filled = false;
  built = true;
}

static void stamp(int32_t tx, int32_t ty, int32_t w, int32_t id) {
  const int32_t cx = tx >> 8;
  const int32_t cy = ty >> 8;
  const int32_t now16 = now & 0xffff;
  for (int dy = -1; dy <= 1; dy++) {
    const int32_t py = cy + dy;
    if (py < 0 || py >= H) continue;
    const int32_t fy = (py << 8) + 128 - ty;
    for (int dx = -1; dx <= 1; dx++) {
      const int32_t px = cx + dx;
      if (px < 0 || px >= W) continue;
      const int32_t fx = (px << 8) + 128 - tx;
      const int32_t q = (fx * fx + fy * fy) >> 10;
      if (q >= 144) continue;
      const int32_t n = (WT[q] * w) >> 8;
      if (n == 0) continue;
      const int o = py * W + px;
      const int32_t ow = WGT[o];
      if (ow) {
        const int32_t age = (now16 - BIRTH[o]) & 0xffff;
        const int32_t I = age < 256 ? TA[age] : age < MAXAGE ? TB[(age - 256) >> 7] : 0;
        if (n <= ((I * ow) >> 8)) continue;
      }
      BIRTH[o] = (uint16_t)now16;
      WGT[o] = (uint8_t)n;
      IDM[o] = (uint8_t)id;
    }
  }
}

static void addTip(int32_t x, int32_t y, int32_t a, int32_t len, int32_t w, int32_t id, int32_t tt, int32_t tb) {
  if (nt >= MT) return;
  const int i = nt++;
  TX[i] = x;
  TY[i] = y;
  TAN[i] = a & 16383;
  TL[i] = len;
  TWD[i] = w;
  TID[i] = id;
  TT[i] = tt;
  TBR[i] = tb;
}

static int32_t nextId() {
  cid = (cid + 1) & 255;
  if (cid == 0) cid = 1;
  return cid;
}

// what Snap asks of a new crack: wander, fork chance, length, width, spread about the lean
static void habit() {
  const int32_t k = k1s;
  if (k < 0) {
    const int32_t m = -k;
    HAB[0] = 300 + ((m * 100) >> 12);
    HAB[1] = 700 + ((m * 1900) >> 12);
    HAB[2] = 40 - ((m * 28) >> 12);
    HAB[3] = 70 - ((m * 46) >> 12);
    HAB[4] = 220 - ((m * 50) >> 12);
    HAB[5] = 2276 + ((m * 5916) >> 12);
  } else {
    HAB[0] = 300 - ((k * 240) >> 12);
    HAB[1] = 700 - ((k * 550) >> 12);
    HAB[2] = 40 + ((k * 70) >> 12);
    HAB[3] = 70 + ((k * 60) >> 12);
    HAB[4] = 220 + ((k * 35) >> 12);
    HAB[5] = 2276 - ((k * 1593) >> 12);
  }
}

static bool holeAt(int32_t x, int32_t y, int nh) {
  for (int i = 0; i < nh; i++) {
    const int32_t dx = (x - HX[i]) >> 4;
    const int32_t dy = (y - HY[i]) >> 4;
    const int32_t r = HR[i] >> 4;
    if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

static void runTips(int nh) {
  const int32_t now16 = now & 0xffff;
  int i = 0;
  while (i < nt) {
    bool alive = true;
    for (int s = 0; s < 6 && alive; s++) {
      const int32_t turn = (((int32_t)(rnd() & 255u) - 128) * TT[i]) >> 7;
      TAN[i] = (TAN[i] + turn) & 16383;
      const int32_t ai = TAN[i] >> 4;
      const int32_t nx = TX[i] + (SIN[(ai + 256) & 1023] >> 6);
      const int32_t ny = TY[i] + (SIN[ai] >> 6);
      if (nx < -512 || ny < -512 || nx >= (W + 2) << 8 || ny >= (H + 2) << 8 || TL[i] <= 0) {
        alive = false;
        break;
      }
      const int32_t cx = nx >> 8;
      const int32_t cy = ny >> 8;
      if (cx >= 0 && cy >= 0 && cx < W && cy < H) {
        const int o = cy * W + cx;
        if (IDM[o] != TID[i] && WGT[o] >= 120) {
          const int32_t age = (now16 - BIRTH[o]) & 0xffff;
          if (age < OPEN || (int32_t)(rnd() & 255u) < 24) {
            stamp(nx, ny, TWD[i], TID[i]);
            alive = false;
            break;
          }
        }
        if (nh > 0 && holeAt(nx, ny, nh)) {
          alive = false;
          break;
        }
        REL[(cy >> 2) * GW + (cx >> 2)] = now;
      }
      TX[i] = nx;
      TY[i] = ny;
      TL[i]--;
      stamp(nx, ny, TWD[i], TID[i]);
      if ((int32_t)(rnd() & 65535u) < TBR[i] && TL[i] > 6 && nt < MT) {
        const int32_t side = (rnd() & 1u) ? 1 : -1;
        const int32_t da = 900 + (int32_t)(rnd() % 1100u);
        const int32_t len = (TL[i] * (96 + (int32_t)(rnd() & 127u))) >> 8;
        addTip(nx, ny, TAN[i] + side * da, len, (TWD[i] * 3) >> 2, TID[i], TT[i], TBR[i]);
      }
    }
    if (!alive) {
      nt--;
      TX[i] = TX[nt];
      TY[i] = TY[nt];
      TAN[i] = TAN[nt];
      TL[i] = TL[nt];
      TWD[i] = TWD[nt];
      TID[i] = TID[nt];
      TT[i] = TT[nt];
      TBR[i] = TBR[nt];
    } else
      i++;
  }
}

static void step() {
  now++;
  const int nh = ((k2s + 512) >> 10) > NH ? NH : ((k2s + 512) >> 10);
  // the cold comes and goes on two slow swells, with mild spells between
  pc1 = (pc1 + 31) & 65535;
  pc2 = (pc2 + 13) & 65535;
  int32_t cold = 4096 + ((SIN[pc1 >> 6] * 5) >> 4) + ((SIN[pc2 >> 6] * 3) >> 4);
  if (cold < 1400) cold = 1400;
  // Strain sets the pull
  const int32_t kq = k3s + 4096;
  const int32_t pi = kq >> 10;
  const int32_t pf = kq & 1023;
  const int32_t pull = PULL[pi] + (((PULL[pi + 1] - PULL[pi]) * pf) >> 10);
  const int32_t lam = (((472 * pull) >> 8) * cold) >> 12;
  habit();
  // a crack starts where none has run for longest, two tips running opposite ways
  na += lam;
  if (na > 262144) na = 262144;
  if (na >= nth && nt < MT - 4) {
    na -= nth;
    nth = 32768 + (int32_t)(rnd() & 65535u);
    int32_t best = 0;
    int32_t bc = 0;
    for (int k = 0; k < 16; k++) {
      const int32_t c = (int32_t)(rnd() & (uint32_t)(GW * GH - 1));
      const int32_t age = now - REL[c];
      if (age > best) {
        best = age;
        bc = c;
      }
    }
    REL[bc] = now;
    const int32_t x = (((bc & 15) << 2) << 8) + (int32_t)(rnd() & 1023u);
    const int32_t y = (((bc >> 4) << 2) << 8) + (int32_t)(rnd() & 1023u);
    if (!(nh > 0 && holeAt(x, y, nh))) {
      const int32_t a = axisA + ((((int32_t)(rnd() & 65535u)) * HAB[5] * 2) >> 16) - HAB[5] + 4096;
      const int32_t id = nextId();
      const int32_t len = HAB[2] + (int32_t)(rnd() % (uint32_t)HAB[3]);
      addTip(x, y, a, len, HAB[4], id, HAB[0], HAB[1]);
      addTip(x, y, a + 8192, len, HAB[4], id, HAB[0], HAB[1]);
    }
  }
  // the holes gather stress at their rims and crack out like spokes
  for (int h = 0; h < nh; h++) {
    HS[h] += (lam * 3) >> 3;
    if (HS[h] > 262144) HS[h] = 262144;
    if (HS[h] < HT[h] || nt >= MT - 2) continue;
    HS[h] -= HT[h];
    HT[h] = 32768 + (int32_t)(rnd() & 65535u);
    const int32_t a = (int32_t)(rnd() & 16383u);
    const int32_t ai = a >> 4;
    const int32_t r = HR[h] + 160;
    const int32_t x = HX[h] + ((SIN[(ai + 256) & 1023] * (r >> 4)) >> 10);
    const int32_t y = HY[h] + ((SIN[ai] * (r >> 4)) >> 10);
    const int32_t len = HAB[2] + (int32_t)(rnd() % (uint32_t)HAB[3]);
    addTip(x, y, a, len, HAB[4], nextId(), HAB[0], HAB[1]);
  }
  // now and then the long boom: one crack the length of the panel
  br += lam >> 5;
  if (br > 262144) br = 262144;
  if (br >= bth && nt < MT - 2) {
    br -= bth;
    bth = 32768 + (int32_t)(rnd() & 65535u);
    const int32_t top = (int32_t)(rnd() & 1u);
    const int32_t x = (8 + (int32_t)(rnd() % 48u)) << 8;
    const int32_t lean = (int32_t)(rnd() & 2047u) - 1024 + (((axisA & 4095) - 2048) >> 2);
    const int32_t a = (top ? 4096 : 12288) + lean;
    addTip(x, top ? -256 : (H << 8) + 255, a, 220, 255, nextId(), 50 + (HAB[0] >> 2), 500);
  }
  runTips(nh);
  // the lean of the long cracks swings slowly
  axisA = (axisA + 1 + (now & 1)) & 16383;
  // healed seams fade out of the record, two rows a step
  const int32_t now16 = now & 0xffff;
  for (int r = 0; r < 2; r++) {
    const int row = sweep;
    sweep = (sweep + 1) & (H - 1);
    for (int x = 0; x < W; x++) {
      const int o = row * W + x;
      if (WGT[o] && ((now16 - BIRTH[o]) & 0xffff) >= MAXAGE) {
        WGT[o] = 0;
        IDM[o] = 0;
      }
    }
  }
  // the moon's glint wanders slowly over the sheet; two rows of it are brought up to date a step
  pg1 = (pg1 + 2) & 65535;
  pg2 = (pg2 + 3) & 65535;
  const int32_t gx = 32 + ((SIN[pg1 >> 6] * 26) >> 14);
  const int32_t gy = 60 + ((SIN[pg2 >> 6] * 52) >> 14);
  for (int r = 0; r < 2; r++) {
    const int y = gsweep;
    gsweep = (gsweep + 1) & (H - 1);
    const int32_t dy2 = (y - gy) * (y - gy);
    for (int x = 0; x < W; x++) {
      const int o = y * W + x;
      int32_t gi = ((x - gx) * (x - gx) + dy2) >> 3;
      if (gi > 1023) gi = 1023;
      GLV[o] = GL[gi];
      BG[o] = BASEP[o] + GLP[gi];
    }
  }
  // wind drift
  pw1 = (pw1 + 11) & 65535;
  const int32_t gust = 40 + ((SIN[pw1 >> 6] + 16384) >> 9);
  offA = (offA + gust) & 65535;
  offB = (offB + gust + (gust >> 1)) & 32767;
  offG = (offG + ((gust * 3) >> 3)) & 524287;
}

static void prefill() {
  for (int i = 0; i < PREFILL; i++) step();
  // the first frame has a crack about to run
  na = nth;
  filled = true;
}

static void advance(float dt) {
  if (!built || !BIRTH || !WGT || !IDM || !BASEP || !BG || !GLV || !NZ || !SA || !SB || !GF) return;
  const float k1 = snap < -1.0f ? -1.0f : snap > 1.0f ? 1.0f : snap;
  const float k2 = holes < 0.0f ? 0.0f : holes > 4.0f ? 4.0f : holes;
  const float k3 = strain < -1.0f ? -1.0f : strain > 1.0f ? 1.0f : strain;
  const float k4 = powder < -1.0f ? -1.0f : powder > 1.0f ? 1.0f : powder;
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
  PFParams::apply(input, 0, &snap, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &holes, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &strain, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &powder, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !BIRTH || !WGT || !IDM || !BASEP || !BG || !GLV || !NZ || !SA || !SB || !GF) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int32_t now16 = now & 0xffff;
  const int nh = ((k2s + 512) >> 10) > NH ? NH : ((k2s + 512) >> 10);
  // the buffers in locals, so the canvas's byte stores do not make the loop reload them
  const int32_t* const bg = BG;
  const uint8_t* const glv = GLV;
  const uint8_t* const wgt = WGT;
  const uint16_t* const birth = BIRTH;
  const uint8_t* const sa = SA;
  const uint8_t* const sb = SB;
  const uint8_t* const nz = NZ;
  // the snow blows down the sheet: each layer is read between two of its rows
  const int32_t ia = offA >> 8;
  const int32_t fa3 = (offA & 255) * 3;
  const int32_t ga3 = 768 - fa3;
  const int32_t ib = offB >> 8;
  const int32_t fb = offB & 255;
  const int32_t gb = 256 - fb;
  // Powder: where the snow starts, how quickly it thickens, how much catches in seams
  const int32_t k4 = k4s;
  const int32_t thr = 160 - ((k4 * 140) >> 12);
  const int32_t catchG = (k4 + 4096) >> 5;
  // the holes: black water with a rim of slush, drawn over the LEDs of their boxes
  const int32_t ig = offG >> 8;
  for (int y = 0; y < H; y++) {
    // a gust front lifts more snow off the ice than the lull behind it
    const int32_t thrY = thr - (((GF[(y - ig) & 2047] - 128) * 96) >> 8);
    const uint8_t* const A0 = sa + ((y - ia - 1) & 255) * 64;
    const uint8_t* const A1 = sa + ((y - ia) & 255) * 64;
    const uint8_t* const B0 = sb + ((y - ib - 1) & 127) * 64;
    const uint8_t* const B1 = sb + ((y - ib) & 127) * 64;
    int hm = 0;
    for (int h = 0; h < nh; h++)
      if (y >= HB[h * 4 + 2] && y <= HB[h * 4 + 3]) hm |= 1 << h;
    for (int x = 0; x < W; x++) {
      const int o = y * W + x;
      const int32_t gl = glv[o];
      // the crack record
      int32_t c = 0;
      int32_t seam = 0;
      const int32_t w = wgt[o];
      if (w) {
        const int32_t age = (now16 - birth[o]) & 0xffff;
        const int32_t I = age < 256 ? TA[age] : age < MAXAGE ? TB[(age - 256) >> 7] : 0;
        c = (I * w) >> 8;
        if (age >= 256) seam = c;
        c = (c * (300 + gl)) >> 8;
        if (c > 255) c = 255;
      }
      // the ice, the glint and the crack's light, ten bits a colour in one word
      const int32_t P = bg[o] + CP[c];
      int32_t r = P & 1023;
      int32_t g = (P >> 10) & 1023;
      int32_t b = P >> 20;
      // the snow blown over it: three parts streamer, one part finer drift
      const int32_t sn = (A0[x] * fa3 + A1[x] * ga3 + B0[x] * fb + B1[x] * gb) >> 10;
      int32_t a = (sn - thrY) * 2 + ((seam * catchG) >> 8);
      if (a > 0) {
        if (a > 255) a = 255;
        const int32_t keep = 255 - a;
        const int32_t lift = 64 + ((sn * 56) >> 8) + (gl >> 2);
        // a fresh crack under the snow is water wicking up, a dark line
        int32_t wet = 0;
        if (c > seam) wet = c - seam;
        r = (r * keep + (lift - ((wet * 150) >> 8)) * a) >> 8;
        g = (g * keep + (lift + 10 - ((wet * 140) >> 8)) * a) >> 8;
        b = (b * keep + (lift + 24 - ((wet * 110) >> 8)) * a) >> 8;
        if (r < 0) r = 0;
        if (g < 0) g = 0;
        if (b < 0) b = 0;
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      if (hm) {
        for (int h = 0; h < nh; h++) {
          if (!((hm >> h) & 1) || x < HB[h * 4] || x > HB[h * 4 + 1]) continue;
          const int32_t d = HD[h * 169 + (y - HB[h * 4 + 2]) * 13 + (x - HB[h * 4])];
          const int32_t e = d - (HR[h] >> 4);
          if (e > 24) continue;
          int32_t wc = (8 - e) * 16;
          if (wc < 0) wc = 0;
          if (wc > 256) wc = 256;
          int32_t rk = 256 - (e - 4 < 0 ? 4 - e : e - 4) * 14;
          if (rk < 0) rk = 0;
          rk = (rk * 200) >> 8;
          if (wc > 0) {
            const int32_t ph = (((d * d) >> 6) * 3 - now * 5) >> 2;
            const int32_t rip = (SIN[ph & 1023] + 16384) >> 11;
            const int32_t iw = 256 - wc;
            r = (r * iw) >> 8;
            g = (g * iw + (4 + (rip >> 1)) * wc) >> 8;
            b = (b * iw + (10 + rip) * wc) >> 8;
          }
          if (rk > 0) {
            const int32_t sl = 64 + (nz[((y + h * 9) & 63) * 64 + ((x * 3) & 63)] >> 2);
            const int32_t ir = 256 - rk;
            r = (r * ir + sl * rk) >> 8;
            g = (g * ir + (sl + 10) * rk) >> 8;
            b = (b * ir + (sl + 22) * rk) >> 8;
          }
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace BlackIce
