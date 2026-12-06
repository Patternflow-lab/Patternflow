// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Spring Tide
// Author:  patternflow-lab
// Lineage: tidal creek networks and the lag of a flood wave up a channel (Allen, Pye, Coastal Saltmarshes, 1992, from memory); spring and neap tides; the drawing original, pattern round 368
// Twin:    incoming/pattern-study/patterns/spring-tide.js (the JavaScript is the source of truth)
//
// The device's copy of Spring Tide, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() draws the flat once: a tree of creeks grown from one 32-bit
// random draw and splatted into a cut map and a flood-lag map, a chamfer pass
// that spreads the lag over the flats, a tide table, two palettes and a
// ripple tile, all integers, about 50 ms. After setup() a LED reads three
// bytes (cut, lag, the flat's noise), one tide table entry and its neighbour,
// and one palette entry, then does a handful of shifts: no libm call runs,
// nothing is allocated, and the statics come to about 28 KB. The clocks are
// 32-bit integers in microseconds that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SpringTide {
const char* NAME = "Spring Tide";
const char* const KNOB_LABELS[4] = {"Incision", "Range", "Sun", "Wind"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = FRAME_W * FRAME_H;
constexpr int LM = 52;          // the middle water level, in bed units
constexpr int LAGPH = 82;       // Q16 of the tide's phase in 0.1 s: 80 s a cycle
constexpr int DAMPLAG = 4100;   // how long ago the damp sheen looks back, about 6 s

// knobs, opening where the Lab opens them
float incision = 0.0f;
float range = 2.0f;
float sunK = 0.0f;
float windK = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint8_t SQ[512];       // quarter LEDs from a squared distance
uint8_t BANK[65];      // a bank's profile
uint8_t cut[N];        // how deep the creeks are cut
uint8_t lag[N];        // how long the flood takes to get here, 0.1 s
int8_t FN[(FRAME_W / 2) * (FRAME_H / 2)];
int16_t RAMP[FRAME_H];
int16_t TIDE[1024];    // one tide cycle, Q8
uint8_t WAT[256 * 3];
uint8_t DRY[256 * 3];
uint8_t RIP[32 * 32];
uint8_t SKR[FRAME_H * 3];
// the tide as each flood-lag value sees it, this frame
int16_t LV[256];
int16_t LIM[256];
int16_t PL[256];

static const int HALFQ[5] = {0, 6, 4, 3, 2};
static const int BANKQ[5] = {0, 18, 12, 10, 8};
static const int DEPTH0[5] = {0, 150, 120, 96, 78};
static const int DECAY[5] = {0, 40, 60, 70, 80};
static const int LEN[5] = {0, 400, 66, 40, 22};
static const int PROB[5] = {0, 13, 22, 18, 0};

static const int SKY[3][3][3] = {
  {{255, 96, 56}, {168, 44, 104}, {34, 20, 90}},
  {{255, 188, 72}, {255, 118, 70}, {140, 60, 150}},
  {{255, 244, 226}, {120, 196, 255}, {40, 120, 245}},
};

struct Creek {
  int32_t x, y;
  int16_t ph, h, left, s;
  uint8_t o;
};
Creek queue[100];

uint32_t tideClk = 0x1e000000u, aA = 0x40000000u, aB = 0x10000000u, cA = 0x20000000u, cB = 0xb0000000u;
uint32_t r1 = 0u, r2 = 0x55555555u, r3 = 0xaaaaaaaau, sk = 0x70000000u, dm = 0u;
int inc = 256, raBase = 70, sun = 0, wind = 64;
bool built = false;

inline uint32_t hash2(uint32_t x, uint32_t y, uint32_t s) {
  uint32_t h = (x * 0x27d4eb2du) ^ (y * 0x165667b1u) ^ s;
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  return h ^ (h >> 15);
}

inline int vnoise(int x, int y, int cell, int wrap, uint32_t s) {
  const int ix = x / cell, iy = y / cell;
  const int fx = ((x % cell) * 256) / cell, fy = ((y % cell) * 256) / cell;
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  auto at = [&](int a, int b) -> int {
    if (wrap) { a %= wrap; b %= wrap; }
    return (int)(hash2((uint32_t)a, (uint32_t)b, s) >> 24) - 128;
  };
  const int v00 = at(ix, iy), v10 = at(ix + 1, iy), v01 = at(ix, iy + 1), v11 = at(ix + 1, iy + 1);
  const int top = v00 + (((v10 - v00) * sx) >> 8), bot = v01 + (((v11 - v01) * sx) >> 8);
  return (top + (((bot - top) * sy) >> 8)) * 2;
}

inline int lerp(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

// fill a 256-entry palette from stops {index, r, g, b}
void ramp(uint8_t* table, const int (*stops)[4], int n) {
  for (int k = 0; k < n - 1; k++) {
    const int* a = stops[k];
    const int* b = stops[k + 1];
    for (int i = a[0]; i <= b[0]; i++) {
      const int t = ((i - a[0]) * 256) / (b[0] - a[0]);
      for (int c = 0; c < 3; c++) table[i * 3 + c] = (uint8_t)lerp(a[1 + c], b[1 + c], t);
    }
  }
}

uint32_t rs = 1;
inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

inline void splat(int cx, int cy, int s, int o) {
  const int hq = HALFQ[o], bq = BANKQ[o];
  int dloc = DEPTH0[o] - ((s * DECAY[o]) >> 8);
  if (dloc < 24) dloc = 24;
  const int R = 9;
  for (int y = cy - R; y <= cy + R; y++) {
    if (y < 0 || y >= FRAME_H) continue;
    for (int x = cx - R; x <= cx + R; x++) {
      if (x < 0 || x >= FRAME_W) continue;
      const int d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d2 > 2 * R * R) continue;
      const int rq = SQ[d2];
      const int i = y * FRAME_W + x;
      const int u = rq - hq;
      if (u < bq) {
        const int f = u <= 0 ? 255 : BANK[(u * 64) / bq];
        const int c = (dloc * f) >> 8;
        if (c > cut[i]) cut[i] = (uint8_t)c;
      }
      int lg = ((s * 8) / 10) + ((rq * 3) >> 2);
      if (lg > 255) lg = 255;
      if (lg < lag[i]) lag[i] = (uint8_t)lg;
    }
  }
}

inline void relax(int i, int j, int c) {
  const int v = lag[j] + c;
  if (v < lag[i]) lag[i] = (uint8_t)(v > 255 ? 255 : v);
}

void build(uint32_t seed) {
  // the flat's noise
  for (int y = 0; y < FRAME_H / 2; y++)
    for (int x = 0; x < FRAME_W / 2; x++) {
      const int n = vnoise(x, y, 8, 0, seed ^ 0x51edu) * 14 + vnoise(x, y, 3, 0, seed ^ 0x9d2cu) * 5;
      FN[y * (FRAME_W / 2) + x] = (int8_t)(n >> 8);
    }
  for (int y = 0; y < FRAME_H; y++) {
    int r = y <= 112 ? 40 + (((127 - y) * 243) >> 8) : (127 - y) * 3;
    if (y < 26) r += (((26 - y) * (26 - y)) >> 4);
    RAMP[y] = (int16_t)r;
  }
  // ripples and grain
  for (int y = 0; y < 32; y++)
    for (int x = 0; x < 32; x++) {
      const int v = (vnoise(x, y, 8, 4, 0x7a3bu) >> 1) + 128 + (vnoise(x, y, 4, 8, 0x3c91u) >> 3);
      RIP[y * 32 + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  // the water by depth, and the mud by height
  static const int WSTOPS[6][4] = {{0, 214, 156, 84}, {12, 150, 112, 74}, {36, 58, 78, 92}, {80, 20, 42, 80}, {150, 8, 24, 64}, {255, 4, 14, 48}};
  static const int DSTOPS[6][4] = {{0, 44, 32, 30}, {50, 58, 42, 34}, {100, 72, 52, 36}, {140, 60, 54, 32}, {175, 40, 52, 28}, {255, 22, 44, 26}};
  ramp(WAT, WSTOPS, 6);
  ramp(DRY, DSTOPS, 6);
  // the tide: a jump that rings, a round top and a long ebb
  const int FI = 276;
  for (int i = 0; i < 1024; i++) {
    int s;
    if (i < FI) {
      const int u = (i * 256) / FI;
      const int inv = 256 - u;
      const int cube = (inv * inv * inv) >> 16;
      s = 256 - 2 * cube;
      const int wig = ((SIN[(u * 16) & 1023] * ((inv * inv) >> 8)) >> 14) * 28;
      s += wig >> 8;
    } else {
      int v = (((i - FI) * 256) / (1024 - FI)) - 20;
      v = (v * 371) >> 8;
      v = v < 0 ? 0 : v > 256 ? 256 : v;
      s = SIN[(2 * v + 256) & 1023] >> 6;
    }
    TIDE[i] = (int16_t)s;
  }
  // the creeks: grown again from the generator's next draws until the tree is neither bare nor a thicket
  rs = seed ? seed : 1u;
  int reach = 0;
  for (int attempt = 0; attempt < 8; attempt++) {
    memset(cut, 0, sizeof(cut));
    memset(lag, 255, sizeof(lag));
    reach = 0;
    int qn = 0, qi = 0;
    const int x0 = 22 + (int)(rnd() % 20u);
    {
      Creek& c = queue[qn++];
      c.ph = (int16_t)(rnd() & 1023u);
      c.x = x0 * 256; c.y = 132 * 256; c.h = 768; c.o = 1; c.left = (int16_t)LEN[1]; c.s = 0;
    }
    int creeks = 0;
    while (qi < qn && creeks < 60) {
      const Creek c = queue[qi++];
      creeks++;
      int x = c.x, y = c.y, h = c.h, o = c.o, left = c.left, s = c.s;
      const int h0 = h;
      int turn = 0, steps = 0;
      int8_t trx[14], try_[14];
      int tn = 0, tp = 0;
      while (left > 0) {
        int gh;
        if (o == 1) {
          gh = 768 + ((SIN[(((y >> 8) * 11) + c.ph) & 1023] * 90) >> 14);
          int pull = (32 * 256 - x) >> 8;
          pull = pull < -50 ? -50 : pull > 50 ? 50 : pull;
          gh += pull;
        } else {
          const int up = ((768 - h0 + 512) & 1023) - 512;
          const int k = steps > 40 ? 40 : steps;
          gh = h0 + ((up * k) >> 6) + ((SIN[((steps * 21) + c.ph) & 1023] * 36) >> 14);
          int pull = (32 * 256 - x) >> 9;
          pull = pull < -30 ? -30 : pull > 30 ? 30 : pull;
          gh += pull;
        }
        turn += (int)(rnd() % 9u) - 4;
        turn -= turn >> 3;
        h += ((((gh - h) + 512) & 1023) - 512) >> 3;
        h += turn >> 3;
        h &= 1023;
        x += SIN[(h + 256) & 1023] >> 6;
        y += SIN[h] >> 6;
        s++; left--; steps++;
        const int px = x >> 8, py = y >> 8;
        if (px < -2 || px > FRAME_W + 1 || py < -4) break;
        if (py < FRAME_H + 4) {
          if (steps > 10 && px >= 0 && px < FRAME_W && py >= 0 && py < FRAME_H) {
            const int ax = (x + (SIN[(h + 256) & 1023] >> 6) * 3) >> 8, ay = (y + (SIN[h] >> 6) * 3) >> 8;
            if (ax >= 0 && ax < FRAME_W && ay >= 0 && ay < FRAME_H && cut[ay * FRAME_W + ax] > 60) {
              bool mine = false;
              for (int t = 0; t < tn; t++) {
                const int dx = trx[t] - ax, dy = try_[t] - ay;
                if (dx * dx + dy * dy < 30) { mine = true; break; }
              }
              if (!mine) { splat(px, py, s, o); reach++; break; }
            }
          }
          splat(px, py, s, o);
          reach++;
          trx[tp] = (int8_t)px; try_[tp] = (int8_t)py;
          tp = (tp + 1) % 14;
          if (tn < 14) tn++;
        }
        if (o < 4 && steps > 6 && (int)(rnd() % (uint32_t)PROB[o]) == 0 && qn < 100) {
          const int side = (rnd() & 1u) ? 1 : -1;
          const int off = o == 1 ? 110 + (int)(rnd() % 90u) : 80 + (int)(rnd() % 60u);
          Creek& nc = queue[qn++];
          nc.ph = (int16_t)(rnd() & 1023u);
          nc.x = x; nc.y = y; nc.h = (int16_t)((h + side * off) & 1023); nc.o = (uint8_t)(o + 1);
          nc.left = (int16_t)(LEN[o + 1] - (int)(rnd() % 12u)); nc.s = (int16_t)s;
        }
      }
    }
    if (reach >= 750 && reach <= 1400) break;
  }
  // the flood spreads over the flats from the creeks, 0.3 s a LED across, 0.4 on the diagonal
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int i = y * FRAME_W + x;
      if (x > 0) relax(i, i - 1, 3);
      if (y > 0) {
        relax(i, i - FRAME_W, 3);
        if (x > 0) relax(i, i - FRAME_W - 1, 4);
        if (x < FRAME_W - 1) relax(i, i - FRAME_W + 1, 4);
      }
    }
  for (int y = FRAME_H - 1; y >= 0; y--)
    for (int x = FRAME_W - 1; x >= 0; x--) {
      const int i = y * FRAME_W + x;
      if (x < FRAME_W - 1) relax(i, i + 1, 3);
      if (y < FRAME_H - 1) {
        relax(i, i + FRAME_W, 3);
        if (x < FRAME_W - 1) relax(i, i + FRAME_W + 1, 4);
        if (x > 0) relax(i, i + FRAME_W - 1, 4);
      }
    }
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int n = 0; n < 512; n++) {
    int k = 0;
    while ((k + 1) * (k + 1) <= 16 * n) k++;
    if (16 * n - k * k > k) k++;
    SQ[n] = (uint8_t)(k > 255 ? 255 : k);
  }
  for (int i = 0; i <= 64; i++) BANK[i] = (uint8_t)(255 - ((i * i * (192 - 2 * i) * 255) / 262144));
  build(esp_random());
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &incision, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &range, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &windK, 0.0f, 1.0f, 1.0f / 48.0f);
  inc = (int)(256.0f + incision * 166.0f);
  raBase = (int)(30.0f + (range - 1.0f) * 75.0f);
  sun = PFMath::ifloor(sunK * 256.0f);
  wind = (int)(80.0f + windK * 176.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tideClk += us * 54u;
  aA += us * 11u;
  aB += us * 17u;
  cA += us * 50u;
  cB -= us * 31u;
  r1 += us * 1311u;
  r2 -= us * 977u;
  r3 += us * 733u;
  sk += us * 25u;
  dm += us * 7u;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int ph = (int)(tideClk >> 16);
  const int amp = wind - 80;  // 0 on a mirror, 176 at the top of the knob
  const int thr = 41000 - amp * 60;
  // this frame's range: two slow clocks
  const int A = 150 + ((70 * SIN[aA >> 22]) >> 14) + ((36 * SIN[aB >> 22]) >> 14);
  const int ra = (raBase * A) >> 8;
  const int cAi = (int)(cA >> 22), cBi = (int)(cB >> 22);
  const int pw1 = (int)(r1 >> 22), pw2 = (int)(r2 >> 22), pw3 = (int)(r3 >> 22);
  // the sun drifts about the knob's place on a clock of its own, 172 s a swing
  int sunE = sun + ((SIN[sk >> 22] * 64) >> 14);
  sunE = sunE < -256 ? -256 : sunE > 256 ? 256 : sunE;
  const int light = sunE < 0 ? 170 + (((sunE + 256) * 86) >> 8) : 256 + ((sunE * 60) >> 8);

  // the sky by row
  {
    const int lo = sunE < 0 ? 0 : 1;
    const int t = sunE < 0 ? sunE + 256 : sunE;
    for (int y = 0; y < FRAME_H; y++) {
      const bool up = y < 48;
      const int stop = up ? 2 : 1;
      const int stop2 = up ? 1 : 0;
      const int f = up ? (y * 256) / 48 : ((y - 48) * 256) / 80;
      const int fc = f > 255 ? 255 : f;
      for (int c = 0; c < 3; c++) {
        const int a0 = SKY[lo][stop][c], a1 = SKY[lo][stop2][c];
        const int b0 = SKY[lo + 1][stop][c], b1 = SKY[lo + 1][stop2][c];
        const int va = lerp(a0, a1, fc), vb = lerp(b0, b1, fc);
        SKR[y * 3 + c] = (uint8_t)lerp(va, vb, t);
      }
    }
  }

  // the water's datum rides up and down 20 units on a clock of 613 s, a surge that outlasts three tides
  const int dat = (20 * SIN[dm >> 22]) >> 14;
  // the tide at each of the 256 lags, once, so a LED reads three numbers and does no interpolating
  for (int l = 0; l < 256; l++) {
    const int phx = (ph - l * LAGPH) & 0xffff;
    const int ti = phx >> 6, fr = phx & 63;
    const int s0 = TIDE[ti], s1 = TIDE[(ti + 1) & 1023];
    LV[l] = (int16_t)(LM + dat + ((ra * (s0 + (((s1 - s0) * fr) >> 6))) >> 8));
    LIM[l] = (int16_t)(s1 > s0 ? ((s1 - s0) * ra) >> 4 : 0);
    const int pp = (phx - DAMPLAG) & 0xffff;
    const int pi = pp >> 6, pf = pp & 63;
    const int q0 = TIDE[pi], q1 = TIDE[(pi + 1) & 1023];
    PL[l] = (int16_t)(LM + dat + ((ra * (q0 + (((q1 - q0) * pf) >> 6))) >> 8));
  }

  for (int y = 0; y < FRAME_H; y++) {
    const int sr = SKR[y * 3], sg = SKR[y * 3 + 1], sb = SKR[y * 3 + 2];
    const int ramp0 = RAMP[y];
    const int wx1 = (y * 110 + pw1) & 1023, wx2 = (y * 82 + pw2) & 1023, wx3 = (y * -68 + pw3) & 1023;
    const int fnRow = (y >> 1) * (FRAME_W / 2);
    // glare of the low sun spreads up from the foot
    const int glare = 255 - ((127 - y) * 2 > 255 ? 255 : (127 - y) * 2);
    const int gl0 = (glare * glare) >> 8;
    const int gaRow = gl0 > 0 ? (gl0 * (256 - ((sunE + 256) >> 2))) >> 9 : 0;
    for (int x = 0; x < FRAME_W; x++) {
      const int i = y * FRAME_W + x;
      int b = ramp0 + FN[fnRow + (x >> 1)] - ((cut[i] * inc) >> 8);
      b = b < 0 ? 0 : b > 255 ? 255 : b;
      const int lg = lag[i];
      const int d = LV[lg] - b;

      // cloud shadow
      const int pc = (SIN[(x * 14 + y * 8 + cAi) & 1023] * SIN[(x * -11 + y * 10 + cBi) & 1023]) >> 14;
      const int shade = 256 - (pc >> 7);

      int r, g, bl;
      if (d > 0) {
        const int dd = d > 255 ? 255 : d;
        const int wi = dd * 3;
        const int refl = 235 - ((amp * 5) >> 3);
        r = WAT[wi]; g = WAT[wi + 1]; bl = WAT[wi + 2];
        // the sky in the water: the row's colour, with streaks of cloud lit gold and left violet
        const int cx = x + (cAi >> 3), cf = (cx & 3) * 64;
        const int k0 = RIP[(((y + 13) & 31) << 5) + ((cx >> 2) & 31)], k1 = RIP[(((y + 13) & 31) << 5) + (((cx >> 2) + 1) & 31)];
        const int ck = (k0 + (((k1 - k0) * cf) >> 8)) - 128;
        // ripples: three waves travelling at different angles, bent by the cloud noise, break the reflection up as the wind comes on
        const int wb = ck << 2;
        const int sum = SIN[(wx1 + x * 23 + wb) & 1023] + SIN[(wx2 - x * 31 + wb) & 1023] + SIN[(wx3 + x * 14 - wb) & 1023];
        int sr0, sg0, sb0;
        if (ck > 0) {
          const int c2 = ck > 80 ? 255 : (ck * 255) / 80;
          sr0 = sr + (((255 - sr) * c2) >> 9); sg0 = sg + (((190 - sg) * c2) >> 9); sb0 = sb + (((110 - sb) * c2) >> 9);
        } else {
          const int c2 = -ck > 80 ? 255 : (-ck * 255) / 80;
          sr0 = sr - ((sr * c2) >> 10); sg0 = sg - ((sg * c2) >> 9); sb0 = sb - ((sb * c2) >> 10);
        }
        const int kd = 256 - (((dd > 200 ? 200 : dd) * 5) >> 3);
        int kk = ((shade * kd) >> 8) + (((sum >> 7) * amp) >> 8);
        kk = kk < 90 ? 90 : kk;
        sr0 = (sr0 * kk) >> 8; sg0 = (sg0 * kk) >> 8; sb0 = (sb0 * kk) >> 8;
        // shallow water shows the mud through it, deep water holds the sky
        const int rf = (refl * (dd > 14 ? 14 : dd) * 73) >> 10;
        r += ((sr0 - r) * rf) >> 8;
        g += ((sg0 - g) * rf) >> 8;
        bl += ((sb0 - bl) * rf) >> 8;
        // a gold glare where the low sun is, on the water at the foot
        if (gaRow > 0) {
          r += ((255 - r) * gaRow) >> 9; g += ((200 - g) * gaRow) >> 9; bl += ((120 - bl) * gaRow) >> 9;
        }
        // foam where the front has just come in: the time since it arrived is the depth over the rate of rise
        const int lim = LIM[lg];
        if (dd < lim) {
          const int f = ((lim - dd) * 255) / lim;
          r += ((255 - r) * f) >> 8; g += ((236 - g) * f) >> 8; bl += ((200 - bl) * f) >> 8;
        }
        // glints: where the three waves crest together
        if (sum > thr) {
          const int gl = ((sum - thr) * ((wind >> 1) + 96) * glare) >> 21;
          const int g2 = gl > 255 ? 255 : gl;
          r += ((255 - r) * g2) >> 8; g += ((240 - g) * g2) >> 8; bl += ((210 - bl) * g2) >> 8;
        }
      } else {
        const int bi = b * 3;
        const int tex = RIP[((y + 7) & 31) * 32 + ((x + 5) & 31)] - 128;
        const int k = (light * shade) >> 8;
        r = (DRY[bi] * k) >> 8; g = (DRY[bi + 1] * k) >> 8; bl = (DRY[bi + 2] * k) >> 8;
        const int m = 256 + (tex >> 2) + (SIN[(b * 19) & 1023] >> 9);
        r = (r * m) >> 8; g = (g * m) >> 8; bl = (bl * m) >> 8;
        // damp sheen: at the water's edge, and where the water stood a few seconds ago
        const int dry = -d;
        const int past = PL[lg] - b;
        int sh = 0;
        if (dry < 16) {
          sh = ((16 - dry) * 255) / 16;
          sh = (sh * sh) >> 8;
        }
        if (past > -20) {
          int wet = ((past + 20) * 255) / 56;
          wet = wet > 255 ? 255 : wet;
          wet = (wet * 190) >> 8;
          if (wet > sh) sh = wet;
        }
        if (sh > 0) {
          const int sr0 = (sr * shade) >> 9, sg0 = (sg * shade) >> 9, sb0 = (sb * shade) >> 9;
          r += ((sr0 - r) * sh) >> 8; g += ((sg0 - g) * sh) >> 8; bl += ((sb0 - bl) * sh) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
  PFCanvas::present();
}
}  // namespace SpringTide
