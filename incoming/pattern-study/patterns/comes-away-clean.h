// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Comes Away Clean
// Author:  patternflow-lab
// Lineage: soap scored in a grid and shaved off as cubes, the way soap-cutting videos do it, pattern round 666
// Twin:    incoming/pattern-study/patterns/comes-away-clean.js (the JavaScript is the source of truth)
// Round:   666
//
// The device's copy of Comes Away Clean, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 92 KB in one piece from the heap: the frame, and six layers of soap at a
// byte to a LED with the 256 colours of each. PFMem takes PSRAM first. A LED of the wall is one byte, one colour and
// one dimming. A piece in the air is a box looked at along one line to a LED: three planes stepped by an addition
// each, the nearest of them is the face that is seen, and its picture is read off the layer it came from. A new
// layer is painted two rows a tick, long before a blade uncovers it. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ComesAwayClean {
const char* NAME = "Comes Away Clean";
const char* const KNOB_LABELS[4] = {"Score", "Dice", "Blade", "Cling"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr uint32_t TICK = 16667;                      // 60 ticks a second
constexpr int32_t NL = 6, MC = 26, MR = 46, NP = 160;  // layers kept, most columns and rows of one, most pieces in the air
constexpr int32_t GAP = 92 * 256;                     // from one blade to the next
constexpr int32_t FLAT = 214;
static const uint32_t PALS[8][4] = {  // four soaps to a loaf
    {0xff2d78, 0xffd9c8, 0x00a8a0, 0x0c4a8c}, {0x1430c8, 0x00b4ff, 0xe6fbff, 0xff5a96}, {0xffb400, 0xff4614, 0xfff0c8, 0xc8145a},
    {0x7828dc, 0xffa0dc, 0xfff0e6, 0x28c8c8}, {0x00a050, 0xd2f03c, 0xffffe0, 0x007896}, {0xe61e28, 0xffe6dc, 0xff8ca0, 0x780a64},
    {0x2818a0, 0x7a64ff, 0xff78c8, 0xffe08c}, {0x00c8aa, 0xf0fff0, 0xff8c50, 0xe61e64}};
static const int32_t CELL[5] = {4096, 3264, 2432, 1984, 1600};  // how wide a die is, 256ths of a LED
static const uint32_t BRASS[4] = {0xffd878, 0xd89a30, 0xa86818, 0x40240c};

float scoreK = 0.0f, diceK = 2.0f, bladeK = 0.0f, clingK = 0.06f;  // where the Lab opens them

struct Layer {
  uint32_t ramp[256];
  uint8_t pic[N];
  int32_t made, kind, seed, u, v, w, ph, pv, nc, nr, e, sl;
  int32_t disc[28];
  int16_t XB[MC + 1], YB[MR + 1];
  uint8_t CI[W], CX[W], RI[H], CY[H], gone[MC];
};
struct Piece {
  int32_t x, y, z, vx, vy, vz, ax, ay, az, th, w, fuse;
  int32_t A[9];
  int16_t u0, v0, u1, v1;
  uint8_t on, l, cn, rn, hit;
};

static uint32_t* FB = nullptr;
static Layer* LS;
static int16_t SINE[1024];
static Piece P[NP];
static int16_t TP[3][W], EB[3][W];
static int32_t ST = 0, CT = 0, RT[9], CL[4];
static uint32_t rs = 1, acc = 0;
static int32_t t = 0, first = 0, pal = -1, pal2 = -1, kind = -1, k1 = 0, k2 = 512, k3 = 0, k4 = 15, cw = 0, ch = 0, dp = 0, tall = 0;
static bool started = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t sn(int32_t a) { return SINE[a & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[(a + 256) & 1023]; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t dim(uint32_t c, uint32_t k) { return ((((c & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * k) >> 8) & 0xff00u); }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static int32_t isqrt(uint32_t n) {
  uint32_t r = 0, b = 1u << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}
static inline uint32_t hash(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
// JavaScript shifts the hash as a signed number the first time
static inline uint32_t hashj(int32_t x, int32_t y) { return hash(x, y); }
static inline Layer& at(int32_t i) { return LS[(first + i) % NL]; }  // 0 is the front one, 3 the last that can be seen, 4 and 5 are only in the air

void setup() {
  if (FB) return;
  FB = (uint32_t*)PFMem::alloc(N * 4 + NL * sizeof(Layer));
  if (!FB) return;
  LS = (Layer*)(FB + N);
  memset(LS, 0, NL * sizeof(Layer));
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  ST = sn(76);  // the eye looks down on the wall by 27 degrees
  CT = cs(76);
}

// ---- a layer --------------------------------------------------------------------------------------------------------
static void design(Layer& L) {
  int32_t p;
  do p = rnd(8);
  while (p == pal || p == pal2);
  pal2 = pal;
  pal = p;
  const uint32_t* C = PALS[p];
  const int32_t o = rnd(4), way = rnd(2) ? 1 : 3;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t q = i * 3, a = o + way * (q >> 8);
    L.ramp[i] = mix(C[a & 3], C[(a + way) & 3], (uint32_t)clip(((q & 255) - 88) * 3, 0, 256));
  }
  do p = rnd(7);
  while (p == kind);
  kind = L.kind = p;
  L.seed = rnd(4096) * 8;
  L.w = rnd(4);
  L.u = 8 + rnd(48);
  L.v = 16 + rnd(96);
  for (int32_t i = 0; i < 28; i += 4) {
    L.disc[i] = rnd(64);
    L.disc[i + 1] = rnd(128);
    L.disc[i + 2] = 8 + rnd(14);
    L.disc[i + 3] = 85 + 85 * rnd(3);
  }
  L.ph = rnd(256);
  L.pv = rnd(256);
  L.made = 0;
}
static inline int32_t root(int32_t dx, int32_t dy) { return isqrt((uint32_t)(dx * dx + dy * dy) * 256u); }  // 16ths of a LED
static int32_t angle(int32_t x, int32_t y) {                                                                 // 1024 to the turn
  const int32_t a = iabs(x), b = iabs(y);
  if (!a && !b) return 0;
  const int32_t q = a > b ? b * 256 / a : a * 256 / b, e = (q * (201 - ((q * 73) >> 8))) >> 8;  // 128 to an eighth of it
  int32_t g = a > b ? e : 256 - e;
  if (x < 0) g = 512 - g;
  return y < 0 ? -g : g;
}
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static void paint(Layer& L, int32_t rows) {  // some more rows of its picture
  for (; rows > 0 && L.made < H; rows--, L.made++) {
    const int32_t y = L.made, iy = (y * 9) >> 8, fy = ease((y * 9) & 255);
    uint8_t* const row = L.pic + y * W;
    if (L.kind == 4) {
      for (int32_t x = 0; x < W; x++) {
        int32_t v = 0;
        for (int32_t i = 0; i < 28; i += 4) {
          const int32_t dx = x - L.disc[i], dy = y - L.disc[i + 1], r = L.disc[i + 2];
          if (dx * dx + dy * dy >= r * r) continue;
          const int32_t q = root(dx, dy) - r * 16;
          if (q < 0) v = q < -80 && q > -128 ? 0 : L.disc[i + 3];
        }
        row[x] = (uint8_t)v;
      }
      continue;
    }
    int32_t cell = -1, a0 = 0, a1 = 0, b0 = 0, b1 = 0;
    for (int32_t x = 0; x < W; x++) {
      const int32_t ix = (x * 9) >> 8, fx = ease((x * 9) & 255);  // smooth noise
      if (ix != cell) {
        cell = ix;
        a0 = hash(ix + L.seed, iy) & 255;
        a1 = hash(ix + 1 + L.seed, iy) & 255;
        b0 = hash(ix + L.seed, iy + 1) & 255;
        b1 = hash(ix + 1 + L.seed, iy + 1) & 255;
      }
      const int32_t n = ((a0 * (256 - fx) + a1 * fx) * (256 - fy) + (b0 * (256 - fx) + b1 * fx) * fy) >> 16;
      int32_t v;
      if (L.kind == 0) v = n * 3 + x * L.w + y * 2;
      else if (L.kind == 1) v = clip(y * 2 + n - 128, 0, 255);
      else if (L.kind == 2) v = (root(x - L.u, y - L.v) >> 1) + n;
      else if (L.kind == 3) v = ((L.w & 1 ? x : 64 - x) + y) * 7 + (n >> 1);
      else if (L.kind == 5) v = (root(x - L.u, y - L.v) * (190 + ((sn(angle(x - L.u, y - L.v) * (L.w + 4)) * 60) >> 14))) >> 8;
      else v = (iabs(((x + L.u) & (L.w & 1 ? 31 : 63)) - (L.w & 1 ? 16 : 32)) + (L.w & 2 ? y : 127 - y)) * 6 + (n >> 2);
      v &= 511;
      row[x] = (uint8_t)(v > 255 ? 511 - v : v);
    }
  }
}
static inline uint8_t cls(int32_t a, int32_t from, int32_t to) { return a == from ? 0 : a == from + 1 && to - from > 3 ? 1 : a == to - 1 && to - from > 5 ? 3 : 2; }
// where it is scored, on whole LEDs: the first LED of a cell is the groove
static void grid(Layer& L) {
  int32_t c = 0, a = 32 * 256 - ((L.ph * cw) >> 8);
  while (a > 0) a -= cw;
  for (; c <= MC; c++, a += cw) {
    L.XB[c] = (int16_t)(a >> 8);
    if (a >= W * 256) break;
  }
  L.nc = c;
  c = 0;
  a = 64 * 256 - ((L.pv * ch) >> 8);
  while (a > 0) a -= ch;
  for (; c <= MR; c++, a += ch) {
    L.YB[c] = (int16_t)(a >> 8);
    if (a >= H * 256) break;
  }
  L.nr = c;
  for (int32_t i = 0; i < L.nc; i++)
    for (int32_t x = imax(0, L.XB[i]); x < imin(W, L.XB[i + 1]); x++) {
      L.CI[x] = (uint8_t)i;
      L.CX[x] = cls(x, L.XB[i], L.XB[i + 1]);
    }
  for (int32_t i = 0; i < L.nr; i++)
    for (int32_t y = imax(0, L.YB[i]); y < imin(H, L.YB[i + 1]); y++) {
      L.RI[y] = (uint8_t)i;
      L.CY[y] = cls(y, L.YB[i], L.YB[i + 1]);
    }
}
static inline int32_t edge(const Layer& L, int32_t x) { return L.e + (x - 32) * L.sl; }  // how far down the blade behind it is at x
// which cells hold on to each other round this one: four by two, two by two, two by one, or none
static void clump(const Layer& L, int32_t c, int32_t r) {
  const int32_t two = ch < 3000 ? 1 : 0, k = k4 + 256;  // tall ones hold only sideways
  const uint32_t h = hash((c >> 2) + L.seed, r >> two);
  CL[0] = c;
  CL[1] = r;
  CL[2] = CL[3] = 1;
  if ((int32_t)(h & 511) < k - 230) {
    CL[0] = c & ~3;
    CL[1] = r & ~two;
    CL[2] = 4;
    CL[3] = 1 + two;
  } else if ((int32_t)((h >> (9 + (c & 2))) & 511) < k - 60) {
    CL[0] = c & ~1;
    CL[1] = r & ~two;
    CL[2] = 2;
    CL[3] = 1 + two;
  } else if ((int32_t)((h >> (14 + (c & 2) + (r & 1))) & 511) < k + 40 && k > 40) {
    CL[0] = c & ~1;
    CL[2] = 2;
  }
  CL[2] = imin(CL[2], L.nc - CL[0]);
  CL[3] = imin(CL[3], L.nr - CL[1]);
}
// is the clump in CL the top one of all its columns
static bool loose(const Layer& L) {
  for (int32_t c = CL[0]; c < CL[0] + CL[2]; c++)
    if (L.gone[c] != CL[1]) return false;
  return true;
}
static const int32_t A0[9] = {16384, 0, 0, 0, 16384, 0, 0, 0, 16384};
// a turned about an axis, into RT: the rows of a are the box's three axes in space, x to the right, y down the wall and z out of it
static void turn(const int32_t* a, int32_t ax, int32_t ay, int32_t az, int32_t th) {
  const int32_t c = cs(th), n = sn(th), ic = 16384 - c;
  for (int32_t i = 0; i < 9; i += 3) {
    const int32_t x = a[i], y = a[i + 1], z = a[i + 2], q = ((((ax * x + ay * y) >> 14) + ((az * z) >> 14)) * ic) >> 14;
    RT[i] = ((x * c) >> 14) + ((q * ax) >> 14) + ((((ay * z - az * y) >> 14) * n) >> 14);
    RT[i + 1] = ((y * c) >> 14) + ((q * ay) >> 14) + ((((az * x - ax * z) >> 14) * n) >> 14);
    RT[i + 2] = ((z * c) >> 14) + ((q * az) >> 14) + ((((ax * y - ay * x) >> 14) * n) >> 14);
  }
}
static inline int32_t lean(int32_t p) { return -((p * p * 56) >> 16); }                               // the blade pushes the top of it out
static inline int32_t foot(int32_t h, int32_t th) { return -(dp >> 1) - ((h * 128 * sn(th)) >> 14); }  // how far out its middle is: it turns about its foot
// how far the blade is behind the clump in CL, 0 to 256
static int32_t past(const Layer& L) {
  const int32_t v0 = L.YB[CL[1]], v1 = L.YB[CL[1] + CL[3]];
  return clip((edge(L, (L.XB[CL[0]] + L.XB[CL[0] + CL[2]]) >> 1) - v0 * 256) / (v1 - v0), 0, 256);
}
static Piece* spare() {
  for (int32_t i = 0; i < NP; i++)
    if (!P[i].on) return &P[i];
  return nullptr;
}
static void spin(Piece& f, int32_t w) {
  const int32_t b = rnd(220) - 110;
  f.ax = cs(b);
  f.ay = (sn(b) * 10) >> 4;
  f.az = (sn(b) * 12) >> 4;
  f.th = 0;
  f.w = w;
}
static void release(int32_t l, const Layer& L) {  // the clump in CL comes loose
  Piece* const g = spare();
  if (!g) return;
  Piece& f = *g;
  f.on = 1;
  f.l = (uint8_t)l;
  f.cn = (uint8_t)CL[2];
  f.rn = (uint8_t)CL[3];
  f.hit = 0;
  f.u0 = (int16_t)(L.XB[CL[0]] + 1);
  f.u1 = L.XB[CL[0] + CL[2]];
  f.v0 = (int16_t)(L.YB[CL[1]] + 1);
  f.v1 = L.YB[CL[1] + CL[3]];
  f.x = (f.u0 + f.u1) * 128;
  f.y = (f.v0 + f.v1) * 128;
  f.z = foot(f.v1 - f.v0, lean(256));
  f.vx = rnd(81) - 40 + (L.sl >> 3);
  f.vy = 10 + rnd(30);
  f.vz = 40 + rnd(90);
  turn(A0, 16384, 0, 0, lean(256));
  memcpy(f.A, RT, sizeof(RT));
  spin(f, 5 + rnd(9));
  f.w = -f.w;
  f.fuse = 14 + rnd(26) + ((k4 + 256) >> 3);
}
// a slab in the air snaps along a groove
static void snap(Piece& f) {
  Piece* const sp = spare();
  if (!sp) return;
  Piece& g = *sp;
  turn(f.A, f.ax, f.ay, f.az, f.th);
  memcpy(f.A, RT, sizeof(RT));
  g = f;
  const bool side = f.cn < f.rn;
  const int32_t n = side ? f.rn : f.cn, h = n >> 1, a = side ? f.v0 : f.u0, b = side ? f.v1 : f.u1, m = a + (b - a) * h / n;
  if (side) {
    f.rn = (uint8_t)h;
    g.rn = (uint8_t)(n - h);
    f.v1 = g.v0 = (int16_t)m;
  } else {
    f.cn = (uint8_t)h;
    g.cn = (uint8_t)(n - h);
    f.u1 = g.u0 = (int16_t)m;
  }
  // the middles of the halves, along that axis of the slab, and they part
  const int32_t* const R = RT + (side ? 3 : 0);
  const int32_t of = -(b - m) * 128, og = (m - a) * 128, px = R[0] >> 9, py = R[1] >> 9, pz = R[2] >> 9, w = f.w;
  f.x += (R[0] * of) >> 14;
  f.y += (R[1] * of) >> 14;
  f.z += (R[2] * of) >> 14;
  g.x += (R[0] * og) >> 14;
  g.y += (R[1] * og) >> 14;
  g.z += (R[2] * og) >> 14;
  f.vx -= px;
  f.vy -= py;
  f.vz -= pz;
  g.vx += px;
  g.vy += py;
  g.vz += pz;
  // the axis is drawn after the pace, as JavaScript does
  const int32_t wf = w + (w < 0 ? -1 : 1) * rnd(5);
  spin(f, wf);
  const int32_t wg = w + (w < 0 ? 1 : -1) * rnd(7);
  spin(g, wg);
  f.fuse = 6 + rnd(16);
  g.fuse = 6 + rnd(16);
}
static void ready(Layer& L, int32_t e) {
  design(L);
  grid(L);
  memset(L.gone, 0, sizeof(L.gone));
  L.e = e;
  L.sl = 0;
}
static void tick() {
  t++;
  const int32_t go = 70 + ((sn(t * 3) * 22) >> 14) + ((sn(t * 7) * 14) >> 14);  // the hands go down in pushes
  for (int32_t i = 0; i < 4; i++) {
    Layer& L = at(i);
    L.e += go;
    if (i > 2 || L.e < -40 * 256) continue;
    L.sl = ((k3 * 130) >> 8) + ((sn(t * 2 + L.seed) * 34) >> 14);  // and rock the blade
    for (int32_t c = 0; c < L.nc;) {
      if (L.gone[c] >= L.nr) {
        c++;
        continue;
      }
      clump(L, c, L.gone[c]);
      const int32_t end = CL[0] + CL[2], y = L.YB[CL[1] + CL[3]] * 256;
      if (c == CL[0] && edge(L, L.XB[c]) >= y && edge(L, L.XB[end]) >= y && loose(L)) {
        release((first + i) % NL, L);
        for (; c < end; c++) L.gone[c] = (uint8_t)(L.gone[c] + CL[3]);
      } else c++;
    }
  }
  if (at(0).e > (H + 40) * 256) {
    first = (first + 1) % NL;
    ready(at(3), at(2).e - GAP);
  }
  paint(at(3), 2);
  for (int32_t i = 0; i < NP; i++) {
    Piece& f = P[i];
    if (!f.on) continue;
    f.vy += 8;
    f.x += f.vx;
    f.y += f.vy;
    f.z += f.vz;
    f.th += f.w;
    if (f.y > (H + 30) * 256) {
      f.on = 0;
      continue;
    }
    const int32_t own = (f.l - first + NL) % NL;
    if (!f.hit && own < 4)
      for (int32_t j = own - 1; j >= 0; j--) {  // the ledge of a layer in front
        const Layer& L = at(j);
        const int32_t y = edge(L, f.x >> 8) - 4 * 256;
        if (f.y > y && f.y < y + 12 * 256) {
          f.hit = 1;
          if (f.z < dp * 2) {
            f.vy = -((f.vy * (80 + rnd(60))) >> 8);
            f.vz += 50 + rnd(40);
            f.vx += L.sl + rnd(61) - 30;
            f.w = -f.w;
            f.fuse = 0;
          }
        }
      }
    if (f.cn * f.rn > 1 && --f.fuse < 0) snap(f);
  }
}
static void regrip(Layer& L) {  // the pieces the blade has passed are gone, whatever they are now
  memset(L.gone, 0, sizeof(L.gone));
  for (int32_t c = 0; c < L.nc; c++) {
    const int32_t e = imin(edge(L, L.XB[c]), edge(L, L.XB[c + 1]));
    while (L.gone[c] < L.nr && L.YB[L.gone[c] + 1] * 256 <= e) L.gone[c]++;
  }
}
static void size() {  // of a cell, for the knobs
  const int32_t i = k2 >> 8, c = CELL[i] + (((CELL[imin(4, i + 1)] - CELL[i]) * (k2 & 255)) >> 8), g = 256 + ((iabs(k1) * 220) >> 8), low = (c * 230) >> 8;
  const int32_t w = k1 < 0 ? c * 256 / g : (c * g) >> 8, h = k1 < 0 ? (low * g) >> 8 : low * 256 / g;
  if (w == cw && h == ch) return;
  cw = w;
  ch = h;
  dp = (c * 240) >> 8;
  tall = clip((ch >> 8) + 9, 17, 26);  // the blade is taller than what is on it
  if (!started) return;
  for (int32_t j = 0; j < 4; j++) {
    grid(at(j));
    regrip(at(j));
  }
}

void update(float dt, const InputFrame& input) {
  if (!FB) return;
  PFParams::apply(input, 0, &scoreK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &diceK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bladeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &clingK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = clip(PFMath::ifloor(scoreK * 256.0f + 0.5f), -256, 256);
  k2 = clip(PFMath::ifloor(diceK * 256.0f + 0.5f), 0, 1024);
  k3 = clip(PFMath::ifloor(bladeK * 256.0f + 0.5f), -256, 256);
  k4 = clip(PFMath::ifloor(clingK * 256.0f + 0.5f), -256, 256);
  size();
  if (!started) {
    started = true;
    rs = esp_random() | 1u;
    for (int32_t i = 0; i < 4; i++) {
      ready(at(i), 40 * 256 - i * GAP);
      paint(at(i), H);
    }
    for (int32_t i = 0; i < 90; i++) tick();
  }
  acc += (uint32_t)clip((int32_t)(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// ---- the panel ------------------------------------------------------------------------------------------------------
static inline int32_t wear(int32_t c, int32_t r) { return ((c * 7 + r * 13) * 11) & 31; }  // no two dice quite as bright
// how bright the face is by the edges of its cell: the groove, the lit edge, the dark one
static inline int32_t shade(int32_t cx, int32_t cy, int32_t j) { return cx == 0 || cy == 0 ? 70 : cx == 1 || cy == 1 ? 256 : cx == 3 || cy == 3 ? 180 : FLAT + 10 - j; }
// a box on the panel: the layer it is of, its middle, its axes in RT, the LEDs of the face it was and how much nearer it is, or its shadow
static void box(const Layer& L, int32_t cx, int32_t cy, int32_t u0, int32_t v0, int32_t u1, int32_t v1, int32_t near, uint32_t dark) {
  const int32_t HF[3] = {((u1 - u0) * near) >> 1, (v1 - v0) * near * 32 / (CT >> 8), (dp * near) >> 9};
  int32_t ex = 128, ey = 128, V[9], nx[3], ny[3], n0[3], lu[3], sc[3];
  for (int32_t i = 0; i < 3; i++) {
    const int32_t a = RT[i * 3 + 1], b = RT[i * 3 + 2], x = RT[i * 3], y = (a * CT + b * ST) >> 14, z = (b * CT - a * ST) >> 14, g = z < 0 ? -1 : 1, mz = imax(z * g, 700);
    V[i * 3] = x;
    V[i * 3 + 1] = y;
    V[i * 3 + 2] = z;
    ex += (iabs(x) * HF[i]) >> 14;
    ey += (iabs(y) * HF[i]) >> 14;
    nx[i] = -x * g * 256 / mz;
    ny[i] = -y * g * 256 / mz;
    n0[i] = HF[i] * 16384 / mz;
    lu[i] = clip(110 + ((g * (z * 43 - y * 46 - x * 34)) >> 14), 40, 170);
  }
  const int32_t x0 = imax(0, (cx - ex) >> 8), x1 = imin(W - 1, (cx + ex) >> 8), y0 = imax(0, (cy - ey) >> 8), y1 = imin(H - 1, (cy + ey) >> 8);
  if (x0 > x1 || y0 > y1) return;
  for (int32_t i = 0; i < 3; i++) {
    const int32_t a = i == 0 ? 1 : 0, b = i == 2 ? 1 : 2, p = nx[a] - nx[b], q = ny[a] - ny[b];
    sc[i] = 65536 / imax(256, isqrt((uint32_t)(p * p + q * q)));
  }
  const bool front = V[8] >= 0;
  const int32_t um = (u0 + u1) * 128, vm = (v0 + v1) * 128, back = 65536 / near;
  const int32_t ulo = imax(u0, 0), uhi = imin(u1, W) - 1, vlo = imax(v0, 0), vhi = imin(v1, H) - 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - cy, dx0 = x0 * 256 + 128 - cx;
    int32_t q0 = nx[0] * dx0 + ny[0] * dy, q1 = nx[1] * dx0 + ny[1] * dy, q2 = nx[2] * dx0 + ny[2] * dy;
    bool in = false;
    uint32_t* o = FB + y * W + x0;
    for (int32_t x = x0; x <= x1; x++, o++, q0 += nx[0] * 256, q1 += nx[1] * 256, q2 += nx[2] * 256) {
      const int32_t p0 = q0 >> 8, p1 = q1 >> 8, p2 = q2 >> 8;
      int32_t a = p0 + n0[0], b = p0 - n0[0], m = 1 << 30, ni = 0, fi = 0, mi = 0;
      if (p1 + n0[1] < a) {
        m = a;
        a = p1 + n0[1];
        ni = 1;
      } else {
        m = p1 + n0[1];
        mi = 1;
      }
      if (p1 - n0[1] > b) {
        b = p1 - n0[1];
        fi = 1;
      }
      if (p2 + n0[2] < a) {
        m = a;
        mi = ni;
        a = p2 + n0[2];
        ni = 2;
      } else if (p2 + n0[2] < m) {
        m = p2 + n0[2];
        mi = 2;
      }
      if (p2 - n0[2] > b) {
        b = p2 - n0[2];
        fi = 2;
      }
      int32_t cov = 256;
      if (ni != fi) cov = imin((((a - b) * sc[3 - ni - fi]) >> 8) + 110, 256);
      if (cov <= 0) {
        if (in) break;
        continue;
      }
      in = true;
      if (dark) {
        *o = dim(*o, 256u - (((uint32_t)cov * dark) >> 8));
        continue;
      }
      const int32_t dx = x * 256 + 128 - cx, d = clip(a, -16383, 16383);
      const int32_t u = (V[0] * dx + V[1] * dy + V[2] * d) >> 14, v = (V[3] * dx + V[4] * dy + V[5] * d) >> 14;
      const int32_t tx = clip((um + ((u * back) >> 8)) >> 8, ulo, uhi), ty = clip((vm + ((((v * back) >> 8) * CT) >> 14)) >> 8, vlo, vhi);
      const int32_t k = imin(256, (lu[ni] * (ni == 2 && front ? shade(L.CX[tx], L.CY[ty], wear(L.CI[tx], L.RI[ty])) : FLAT)) >> 7);
      uint32_t c = dim(L.ramp[L.pic[ty * W + tx]], (uint32_t)k);
      const int32_t e = 230 - (((m - a) * sc[3 - ni - mi]) >> 8);
      if (e > 0) c = mix(c, 0xffffff, (uint32_t)(e >> 1));  // the edge where two of its faces meet
      *o = cov < 256 ? mix(*o, c, (uint32_t)cov) : c;
    }
  }
}
static inline uint32_t steel(int32_t x, int32_t d, int32_t up, int32_t e) {  // the blade, d LEDs down from its back and up from its edge
  if (up < 2) return 0xe8f4ff;
  const int32_t g = (x * 9 + d * 6 + (e >> 5)) & 255;
  uint32_t c = d < 2 ? 0x1c2234 : d < 3 ? 0xd2dcf0 : mix(0x46526e, 0xa0aeca, (uint32_t)(d * 9));
  if (g < 46) c = mix(c, 0xffffff, g < 8 || g > 38 ? 70 : 170);
  return c;
}
static void faces() {
  for (int32_t i = 0; i < 3; i++) {  // the first LED of each column that still stands and does not lean
    const Layer& L = at(i);
    for (int32_t c = 0; c < L.nc; c++) {
      int32_t r = L.gone[c];
      if (r < L.nr) {
        clump(L, c, r);
        if (past(L) && loose(L)) r += CL[3];
      }
      const int32_t y = r >= L.nr ? H : L.YB[r];
      for (int32_t x = imax(0, L.XB[c]); x < imin(W, L.XB[c + 1]); x++) TP[i][x] = (int16_t)y;
      if (r > L.gone[c] && L.XB[c] >= 0) TP[i][L.XB[c]] = L.YB[L.gone[c]];
    }
    for (int32_t x = 0; x < W; x++) EB[i][x] = (int16_t)((edge(L, x) + 128) >> 8);
  }
  for (int32_t y = 0; y < H; y++) {
    uint32_t* const o = FB + y * W;
    for (int32_t x = 0; x < W;) {
      // what is seen here: a layer, or the blade behind one
      int32_t i = 0;
      bool blade = false;
      for (; i < 3; i++) {
        if (y >= TP[i][x]) break;
        const int32_t e = EB[i][x] - y;
        if (e >= 0 && e < tall) {
          blade = true;
          break;
        }
      }
      if (blade) {
        const int32_t e = EB[i][x] - y;
        o[x] = steel(x, tall - 1 - e, e, at(i).e);
        x++;
        continue;
      }
      const Layer& L = at(i);
      const uint8_t* const pic = L.pic + y * W;
      const int32_t comb = i ? at(i - 1).e - 44 * 256 : 1 << 20;  // the face behind a blade is scored again once it has gone by
      // as far as the same layer goes on
      int32_t end = x + 1;
      const auto same = [&](int32_t q) __attribute__((always_inline)) {
        for (int32_t j = 0; j < i; j++) {
          if (y >= TP[j][q]) return false;
          const int32_t e = EB[j][q] - y;
          if (e >= 0 && e < tall) return false;
        }
        return i > 2 || y >= TP[i][q];
      };
      while (end < W && same(end)) end++;
      if (y * 256 >= comb) {
        for (; x < end; x++) o[x] = dim(L.ramp[pic[x]], FLAT + 10);
        continue;
      }
      const int32_t r = L.RI[y], cy = L.CY[y], a = (comb - 512 - L.YB[r] * 256) * W / ch, b = (comb - 512 - L.YB[r + 1] * 256) * W / ch;
      const bool up = r & 1;
      for (; x < end; x++) {
        const bool over = (up ? W - 1 - x : x) < a, under = (up ? x : W - 1 - x) < b;
        const int32_t q = cy < 2 ? (over ? cy : 2) : cy == 3 && !under ? 2 : cy;
        o[x] = dim(L.ramp[pic[x]], (uint32_t)shade(L.CX[x], q, under ? wear(L.CI[x], r) : 0));
      }
    }
  }
  for (int32_t i = 1; i < 4; i++) {  // the combs, and the wheel that goes to and fro behind each
    const Layer& L = at(i);
    const int32_t comb = at(i - 1).e - 44 * 256, cy = comb >> 8;
    if (cy < -4) continue;
    for (int32_t q = -3; q < 4; q++) {
      const int32_t y = cy + q;
      if (y < 0 || y >= H) continue;
      for (int32_t x = 0; x < W; x++) {
        if (q >= 0) FB[y * W + x] = BRASS[q];
        else if (L.CX[x] == 0) FB[y * W + x] = 0xf0f4ff;
      }
    }
    for (int32_t r = 0; r <= L.nr; r++) {
      const int32_t a = (comb - 512 - L.YB[r] * 256) * W / ch;
      if (a <= 0 || a >= W) continue;
      const int32_t wx = r & 1 ? W - 1 - a : a, wy = L.YB[r];
      for (int32_t y = imax(0, wy - 4); y <= imin(H - 1, wy + 4); y++)
        for (int32_t x = imax(0, wx - 4); x <= imin(W - 1, wx + 4); x++) {
          const int32_t q = (x - wx) * (x - wx) + (y - wy) * (y - wy);
          if (q <= 17) FB[y * W + x] = BRASS[q > 10 || q < 3 ? 3 : q < 6 ? 1 : 0];
        }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!FB) {
    PFCanvas::present();
    return;
  }
  faces();
  for (int32_t i = 2; i >= 0; i--) {  // what the blade is behind leans out
    const Layer& L = at(i);
    for (int32_t c = 0; c < L.nc; c++) {
      if (L.gone[c] >= L.nr) continue;
      clump(L, c, L.gone[c]);
      const int32_t p = past(L);
      if (!p || c != CL[0] || !loose(L)) continue;
      const int32_t u0 = L.XB[c] + 1, u1 = L.XB[c + CL[2]], v0 = L.YB[CL[1]] + 1, v1 = L.YB[CL[1] + CL[3]];
      if (v0 >= H) continue;
      const int32_t th = lean(p);
      turn(A0, 16384, 0, 0, th);
      box(L, (u0 + u1) * 128, (v0 + v1) * 128 + ((foot(v1 - v0, th) * ST) >> 14), u0, v0, u1, v1, 256, 0);
    }
  }
  for (int32_t i = 0; i < NP; i++) {
    const Piece& f = P[i];
    if (!f.on) continue;
    turn(f.A, f.ax, f.ay, f.az, f.th);
    box(LS[f.l], f.x + (f.z >> 1), f.y + (f.z >> 2) + 512, f.u0, f.v0, f.u1, f.v1, 256, 120);
  }
  for (int32_t i = 0; i < NP; i++) {
    const Piece& f = P[i];
    if (!f.on) continue;
    turn(f.A, f.ax, f.ay, f.az, f.th);
    box(LS[f.l], f.x, f.y + ((f.z * ST) >> 14), f.u0, f.v0, f.u1, f.v1, clip(256 + (f.z >> 7), 256, 360), 0);
  }
  const uint32_t* p = FB;
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++) {
      const uint32_t c = *p++;
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  PFCanvas::present();
}
}  // namespace ComesAwayClean
