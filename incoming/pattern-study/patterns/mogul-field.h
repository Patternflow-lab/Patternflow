// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Mogul Field
// Author:  patternflow-lab
// Lineage: Mogul formation as self-organisation of a ski slope by its skiers (studied by physicists since the 1990s, among them Edward Hellen, from memory); the skier model, the lighting and the drawing original, pattern round 336
// Twin:    incoming/pattern-study/patterns/mogul-field.js (the JavaScript is the source of truth)
//
// The device's copy of Mogul Field, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds six small tables (a 1024-step sine from an integer
// polynomial, 2033 inverse lengths of a normal with the square roots counted
// out, the sky light by the same index, the soft stamps of radius 2 to 5 at
// sixteen quarter-LED offsets, a colour table of 8 depths by 128 lights) and
// takes the snow and the slope beneath it, two 16 KB int16 fields, from PFMem.
// The slope runs in steps of 1/60 s: a step moves each skier (two reads of
// the snow to steer it, two to weigh the scrape, a stamp of at most 10 x 10
// to dig and one of at most 12 x 12 to drop the snow, wrapping round the
// sides) and pulls an eighth of the rows, 1024 LED, back
// toward the slope with one multiply each. A minute and a half of steps,
// 5400, runs ahead in the first six updates, 900 each, so the opening is a
// field already skied without one frame carrying it all. A LED of the picture
// slides a Sobel gradient along its row (three reads of the snow), then two
// squares, three multiplies, an inverse-length and a sky read for the light,
// one read of the slope for the depth and one colour read. The skiers and
// their shadows are redrawn over it, at most 24 of 6 LED each. Statics come
// to about 18 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MogulField {
const char* NAME = "Mogul Field";
const char* const KNOB_LABELS[4] = {"Carve", "Traffic", "Snowfall", "Sun"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = FRAME_W * FRAME_H;
constexpr int32_t STEP = 16666;  // us of slope a step
constexpr int PRIME = 5400;      // steps run ahead at the start, a minute and a half
constexpr int PRIME_STEP = 900;  // of them in each of the first six updates
constexpr int CAP = 24;          // skiers at most
constexpr int KZ = 128;          // flat ground, in steps of the gradient (a 45 degree slope is 128)
constexpr int SPAWN = 3277;      // chance in 65536 a step that a free place takes a new skier
constexpr int HMAX = 30000;
constexpr int XMASK = FRAME_W * 256 - 1;  // a skier's place across, Q8, wraps round
constexpr int STEER = 6;         // how hard rising snow ahead hurries a turn, slowing snow lets it run
constexpr int P0 = 0;            // edge pressure through the swing
constexpr int P1 = 40;           // and more at the apex

// knobs, opening where the Lab opens them
float carve = 0.0f;
float traffic = 2.0f;
float snowfall = 0.0f;
float sun = 0.06f;

int16_t SIN[1024];         // Q14, 1024 steps a turn
uint16_t INV[2033];        // 1/|n| in 2^-20, by (qx^2 + qy^2) / 64
uint8_t SKY[2033];         // the light from the sky by the same index
int KOFF[6];
int KSUM[6];
uint8_t KER[5504];         // stamps of radius 2..5 at 4 x 4 quarter-LED offsets
uint8_t COL[8 * 128 * 3];  // snow colour by depth and light
const uint8_t JACKET[4][3] = {{236, 36, 44}, {252, 204, 24}, {40, 160, 255}, {24, 200, 84}};

int16_t* hf = nullptr;  // the snow, from PFMem
int16_t* bf = nullptr;  // the slope beneath it, from PFMem

bool primed = false;
int ahead = PRIME;
int32_t acc = 0;
int n = 0;
uint8_t on[CAP];
int32_t sx[CAP], sy[CAP], xc[CAP];
uint32_t ph[CAP];
int32_t fs[CAP], fa[CAP], fo[CAP];
uint8_t hue[CAP];
int8_t sg[CAP];
int count = 0;
int target = 8, lamQ8 = 5632, ampQ8 = 1792, vyQ8 = 94, rad = 3, r8 = 88, az = -1, lx = 0, ly = 0;

inline uint32_t rnd32() { return esp_random(); }

// the snow at a LED; the slope wraps round from side to side, and stops at the top and the bottom
inline int hAt(int x, int y) {
  x &= FRAME_W - 1;
  y = y < 0 ? 0 : y > FRAME_H - 1 ? FRAME_H - 1 : y;
  return hf[y * FRAME_W + x];
}
inline int dAt(int x, int y) {
  x &= FRAME_W - 1;
  y = y < 0 ? 0 : y > FRAME_H - 1 ? FRAME_H - 1 : y;
  return hf[y * FRAME_W + x] - bf[y * FRAME_W + x];
}

// press a stamp of radius R centred at (x, y) in Q8 into the snow, amt in snow units at the peak (negative digs)
void stamp(int x, int y, int R, int amt) {
  const int KS = 2 * R + 2;
  const int xi = x >> 8, yi = y >> 8, fx = (x >> 6) & 3, fy = (y >> 6) & 3;
  const uint8_t* k = KER + KOFF[R] + (fy * 4 + fx) * KS * KS;
  const int x0 = xi - R, y0 = yi - R;
  for (int j = 0; j < KS; j++) {
    const int yy = y0 + j;
    if (yy < 0 || yy >= FRAME_H) continue;
    for (int i = 0; i < KS; i++) {
      const int xx = (x0 + i) & (FRAME_W - 1);
      const int w = k[j * KS + i];
      if (!w) continue;
      int v = hf[yy * FRAME_W + xx] + ((amt * w) >> 8);
      v = v > HMAX ? HMAX : v < -HMAX ? -HMAX : v;
      hf[yy * FRAME_W + xx] = (int16_t)v;
    }
  }
}

void spawn() {
  int i = 0;
  while (on[i]) i++;
  on[i] = 1;
  count++;
  xc[i] = (int32_t)(rnd32() >> 18);
  ph[i] = rnd32();
  fs[i] = 205 + (int32_t)(((rnd32() >> 16) * 102u) >> 16);
  hue[i] = (uint8_t)(rnd32() >> 30);
  fa[i] = 205 + (int32_t)(((rnd32() >> 16) * 102u) >> 16);
  fo[i] = 218 + (int32_t)(((rnd32() >> 16) * 76u) >> 16);
  sy[i] = -6 * 256;
  sg[i] = SIN[ph[i] >> 22] >= 0 ? 1 : -1;
  sx[i] = (xc[i] + ((((ampQ8 * fa[i]) >> 8) * SIN[ph[i] >> 22]) >> 14)) & XMASK;
}

void step() {
  n = (n + 1) & 0xffff;
  if (count < target && (int)(rnd32() >> 16) < SPAWN) spawn();

  const int R = rad;
  for (int i = 0; i < CAP; i++) {
    if (!on[i]) continue;
    const int pi = (int)(ph[i] >> 22);
    const int s = SIN[pi], c = SIN[(pi + 256) & 1023];
    const int amp = (ampQ8 * fa[i]) >> 8;
    const int vy = (vyQ8 * fs[i]) >> 8;
    const uint32_t om = (uint32_t)(((uint64_t)(uint32_t)(vy * fo[i]) << 24) / (uint32_t)lamQ8);
    int x = sx[i];
    const int y = sy[i];
    const int xi = x >> 8, yi = y >> 8;

    // turn sooner where the snow rises ahead in the direction of travel, run on where it falls
    int k = 0;
    if ((s >= 0) == (c >= 0)) {
      const int dir = c >= 0 ? 1 : -1;
      k = (hAt(xi + dir * (R + 2), yi + 3) - hAt(xi, yi + 3)) * STEER;
      k = k < -128 ? -128 : k > 384 ? 384 : k;
    }
    const int32_t oe = (int32_t)om + (int32_t)(om >> 8) * k;
    ph[i] += (uint32_t)oe;
    const int32_t ls = (int32_t)(((int64_t)amp * (int64_t)oe * 1608) >> 40);
    // sideways at the pace of the swing, held near the skier's own line
    const int cx = xc[i];
    x = (x + ((ls * c + 8192) >> 14) + ((((cx - x + 8192) & XMASK) - 8192) >> 6)) & XMASK;
    sx[i] = x;
    sy[i] = y + vy;

    // crossing the line: the next turn a little wider or narrower, quicker or slower, and the line nudged
    const int8_t g = SIN[ph[i] >> 22] >= 0 ? 1 : -1;
    if (g != sg[i]) {
      sg[i] = g;
      fa[i] = 205 + (int32_t)(((rnd32() >> 16) * 102u) >> 16);
      fo[i] = 218 + (int32_t)(((rnd32() >> 16) * 76u) >> 16);
      xc[i] = (xc[i] + ((int)(rnd32() >> 24) - 128) * 2) & XMASK;
    }

    // the edges scrape the snow, harder at the apex, and throw it downhill on the outside
    const int s2 = (s * s) >> 14;
    const int p = P0 + ((P1 * ((s2 * s2) >> 14)) >> 14);
    const int dd = dAt(xi, yi);
    int fd = 256 + (dd >> 2);
    fd = fd < 0 ? 0 : fd > 256 ? 256 : fd;
    const int cut = (p * fd) >> 8;
    if (cut > 0) {
      stamp(x, y, R, -cut);
      const int out = s >= 0 ? 1 : -1;
      const int dx = x + out * (R + 1) * 256, dy = y + (R + 2) * 256;
      const int du = dAt(dx >> 8, dy >> 8);
      int fu = 256 - (du >> 2);
      fu = fu < 0 ? 0 : fu > 256 ? 256 : fu;
      const int put = (((cut * 7) >> 3) * KSUM[R]) / KSUM[R + 1];
      stamp(dx, dy, R + 1, (put * fu) >> 8);
    }

    if (y + vy > (FRAME_H + 6) * 256) {
      on[i] = 0;
      count--;
    }
  }

  // fresh snow: an eighth of the rows each step move a little of the way back to the slope beneath
  const uint32_t nd = ((uint32_t)n * 9973u) & 0xffffu;
  for (int y = n & 7; y < FRAME_H; y += 8) {
    const int row = y * FRAME_W;
    for (int x = 0; x < FRAME_W; x++) {
      const int i = row + x;
      const int dith = (int)(((uint32_t)i * 40503u + nd) & 0xffffu);
      hf[i] = (int16_t)(hf[i] + (((bf[i] - hf[i]) * r8 + dith) >> 16));
    }
  }
}

// the colour of the snow for a Sobel gradient (gx, gy) and a depth dd below the slope beneath: Lambert under
// the sun 26 degrees up plus light from the sky, the light lowered by drop (for a shadow)
inline int shade(int gx, int gy, int dd, int drop) {
  int qx = (gx * 3) >> 4, qy = (gy * 3) >> 4;
  qx = qx < -255 ? -255 : qx > 255 ? 255 : qx;
  qy = qy < -255 ? -255 : qy > 255 ? 255 : qy;
  const int j = (qx * qx + qy * qy) >> 6;
  const int lam = ((KZ * 112 - qx * lx - qy * ly) * (int)INV[j]) >> 20;
  int v = SKY[j] + (lam > 0 ? (lam * 228) >> 8 : 0) - drop;
  v = v < 0 ? 0 : v > 255 ? 255 : v;
  int d = dd >> 6;
  d = d < 0 ? 0 : d > 7 ? 7 : d;
  return (d * 128 + (v >> 1)) * 3;
}

// the same for one LED, read on its own (under a skier's shadow)
inline int snowAt(int x, int y, int drop) {
  const int16_t* h = hf;
  const int ru = (y > 0 ? y - 1 : 0) * FRAME_W, rc = y * FRAME_W, rd = (y < FRAME_H - 1 ? y + 1 : FRAME_H - 1) * FRAME_W;
  const int xl = (x - 1) & (FRAME_W - 1), xr = (x + 1) & (FRAME_W - 1);
  const int gx = h[ru + xr] - h[ru + xl] + 2 * (h[rc + xr] - h[rc + xl]) + h[rd + xr] - h[rd + xl];
  int gy = h[rd + xl] - h[ru + xl] + 2 * (h[rd + x] - h[ru + x]) + h[rd + xr] - h[ru + xr];
  if (y == 0 || y == FRAME_H - 1) gy <<= 1;
  return shade(gx, gy, bf[rc + x] - h[rc + x], drop);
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
  // inverse lengths of a normal, square roots counted out in sixteenths
  {
    int r = 0;
    for (int i = 0; i <= 2032; i++) {
      const int nn = (64 * i + 32 + KZ * KZ) << 8;
      while ((r + 1) * (r + 1) <= nn) r++;
      INV[i] = (uint16_t)(16777216 / r);
    }
  }
  // the light from the sky by the same index: 44 on flat snow, less as the snow tilts away from straight up
  for (int i = 0; i <= 2032; i++) SKY[i] = (uint8_t)((44 * ((KZ * (int)INV[i]) >> 12)) >> 8);
  // soft round stamps
  {
    int total = 0;
    for (int R = 2; R <= 5; R++) {
      KOFF[R] = total;
      total += 16 * (2 * R + 2) * (2 * R + 2);
      KSUM[R] = 0;
    }
    for (int R = 2; R <= 5; R++) {
      const int KS = 2 * R + 2, re = 4 * R + 3, re2 = re * re, re4 = re2 * re2;
      for (int fy = 0; fy < 4; fy++)
        for (int fx = 0; fx < 4; fx++) {
          const int base = KOFF[R] + (fy * 4 + fx) * KS * KS;
          for (int j = 0; j < KS; j++)
            for (int i = 0; i < KS; i++) {
              const int dx = 4 * (i - R) - fx, dy = 4 * (j - R) - fy, d2 = dx * dx + dy * dy;
              const int w = d2 >= re2 ? 0 : ((re2 - d2) * (re2 - d2) * 255) / re4;
              KER[base + j * KS + i] = (uint8_t)w;
              if (fx == 0 && fy == 0) KSUM[R] += w;
            }
        }
    }
  }
  // snow colour by depth and light: blue-violet shadow, pale snow, warm white
  {
    static const int AT[5] = {0, 60, 124, 192, 255};
    static const int K[5][3] = {{72, 76, 138}, {100, 106, 166}, {184, 186, 214}, {226, 224, 226}, {242, 236, 222}};
    for (int d = 0; d < 8; d++)
      for (int l = 0; l < 128; l++) {
        const int v = l * 2 + 1;
        int a = 0;
        while (a < 3 && v >= AT[a + 1]) a++;
        const int u = ((v - AT[a]) * 256) / (AT[a + 1] - AT[a]);
        for (int c = 0; c < 3; c++) {
          int x = K[a][c] + (((K[a + 1][c] - K[a][c]) * u) >> 8);
          x = (x * (256 - d * (c == 2 ? 9 : 16))) >> 8;
          COL[(d * 128 + l) * 3 + c] = (uint8_t)x;
        }
      }
  }
  hf = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  bf = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &carve, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &traffic, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &snowfall, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &sun, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!hf || !bf) return;

  const float ck = carve < -1.0f ? -1.0f : carve > 1.0f ? 1.0f : carve;
  const float tk = traffic < 0.0f ? 0.0f : traffic > 4.0f ? 4.0f : traffic;
  const float sk = snowfall < 0.0f ? 0.0f : snowfall > 1.0f ? 1.0f : snowfall;
  const float uk = sun < 0.0f ? 0.0f : sun > 1.0f ? 1.0f : sun;

  const int u = PFMath::ifloor((ck + 1.0f) * 32768.0f);
  if (u <= 32768) {
    lamQ8 = 2560 + ((3072 * u) >> 15);
    ampQ8 = 768 + ((1024 * u) >> 15);
    vyQ8 = 60 + ((34 * u) >> 15);
  } else {
    lamQ8 = 5632 + ((9728 * (u - 32768)) >> 15);
    ampQ8 = 1792 + ((3328 * (u - 32768)) >> 15);
    vyQ8 = 94 + ((51 * (u - 32768)) >> 15);
  }
  rad = u < 21845 ? 2 : u < 43691 ? 3 : 4;
  const int t12 = PFMath::ifloor(tk * 4096.0f);
  target = ((t12 * t12) >> 25) + ((3 * t12) >> 12);
  // fresh snow a step, Q16, 11 at 0 to 600 at 1 on an exponential (each 1/32 of the knob x1.133)
  const int sq = PFMath::ifloor(sk * 8192.0f);
  int r = 11 << 10;
  for (int j = 0; j < (sq >> 8); j++) r = (r * 1160) >> 10;
  r += ((((r * 1160) >> 10) - r) * (sq & 255)) >> 8;
  r8 = (r >> 10) * 8;
  // the sun's azimuth, 1024 a turn in panel coordinates: upper left at 0, round the left side to straight below at 1
  az = (640 - ((PFMath::ifloor(uk * 65536.0f) * 384) >> 16)) & 1023;
  lx = (SIN[(az + 256) & 1023] * 230) >> 14;
  ly = (SIN[az] * 230) >> 14;

  if (!primed) {
    primed = true;
    // the slope beneath: two long gentle rolls at random phases
    const int pa = (int)(rnd32() >> 22), pb = (int)(rnd32() >> 22);
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) {
        const int v = (240 * SIN[(x * 13 + y * 11 + pa) & 1023] + 200 * SIN[(y * 19 - x * 9 + pb) & 1023]) >> 14;
        bf[y * FRAME_W + x] = (int16_t)v;
        hf[y * FRAME_W + x] = (int16_t)v;
      }
  }
  // the minute and a half run ahead, a sixth in each of the first six updates, so no one frame carries it all
  if (ahead > 0) {
    const int k = ahead < PRIME_STEP ? ahead : PRIME_STEP;
    for (int j = 0; j < k; j++) step();
    ahead -= k;
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us > 200000 ? 200000 : us;
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    PFCanvas::present();
    return;
  }
  const int16_t* h = hf;
  // the snow, a row at a time, the Sobel sums of three columns slid along (round from the last column to the first;
  // the top and bottom rows repeat their LED)
  for (int y = 0; y < FRAME_H; y++) {
    const int ru = (y > 0 ? y - 1 : 0) * FRAME_W, rc = y * FRAME_W, rd = (y < FRAME_H - 1 ? y + 1 : FRAME_H - 1) * FRAME_W;
    const int ey = y == 0 || y == FRAME_H - 1 ? 1 : 0;
    int cA = h[ru + FRAME_W - 1] + 2 * h[rc + FRAME_W - 1] + h[rd + FRAME_W - 1], dA = h[rd + FRAME_W - 1] - h[ru + FRAME_W - 1];
    int cB = h[ru] + 2 * h[rc] + h[rd], dB = h[rd] - h[ru];
    for (int x = 0; x < FRAME_W; x++) {
      const int xr = (x + 1) & (FRAME_W - 1);
      const int cC = h[ru + xr] + 2 * h[rc + xr] + h[rd + xr], dC = h[rd + xr] - h[ru + xr];
      const int gx = cC - cA;
      const int gy = (dA + 2 * dB + dC) << ey;
      const int k = shade(gx, gy, bf[rc + x] - h[rc + x], 0);
      PFCanvas::setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      cA = cB;
      dA = dB;
      cB = cC;
      dB = dC;
    }
  }

  // skiers: a short shadow away from the sun, then a 2 x 2 jacket with a darker row behind
  const int ox = -((SIN[(az + 256) & 1023] * 3 + 8192) >> 14), oy = -((SIN[az] * 3 + 8192) >> 14);
  for (int i = 0; i < CAP; i++) {
    if (!on[i]) continue;
    const int px = ((sx[i] + 128) >> 8) - 1, py = (sy[i] >> 8) - 1;
    for (int j = -1; j < 2; j++)
      for (int a = 0; a < 2; a++) {
        const int x = (px + a + ox) & (FRAME_W - 1), y = py + j + oy;
        if (y < 0 || y >= FRAME_H) continue;
        const int k = snowAt(x, y, 90);
        PFCanvas::setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      }
  }
  for (int i = 0; i < CAP; i++) {
    if (!on[i]) continue;
    const int px = ((sx[i] + 128) >> 8) - 1, py = (sy[i] >> 8) - 1;
    const uint8_t* J = JACKET[hue[i]];
    for (int j = -1; j < 2; j++)
      for (int a = 0; a < 2; a++) {
        const int x = (px + a) & (FRAME_W - 1), y = py + j;
        if (y < 0 || y >= FRAME_H) continue;
        if (j < 0) PFCanvas::setPixel(x, y, J[0] >> 1, J[1] >> 1, J[2] >> 1);
        else PFCanvas::setPixel(x, y, J[0], J[1], J[2]);
      }
  }
  PFCanvas::present();
}
}  // namespace MogulField
