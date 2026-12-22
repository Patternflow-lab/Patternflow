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
// Cost. The picture is integer throughout. setup() takes 144 KB in one piece from the heap: the frame, and six layers
// of soap at two bytes to a LED, its colour and how bright the scored face is there. PFMem takes PSRAM first. The wall is
// drawn down the columns, a layer or a blade at a time, so no LED of it asks what it is. A piece in the air is a box
// looked at along one line to a LED. Its outline and its ridges are straight lines, so a row of it is a few runs, and
// along a run its picture is read off the layer it came from by two additions a LED. Where a row begins and ends is
// guessed in float and settled in integers, a LED at a time. A new layer is painted two rows a tick, long before a blade
// uncovers it. No libm call runs after setup().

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
constexpr int32_t GAP = 104 * 256;                     // from one blade to the next
constexpr int32_t FLAT = 214;
static const uint32_t PALS[8][4] = {  // four soaps to a loaf
    {0xff2d78, 0xffd9c8, 0x00a8a0, 0x0c4a8c}, {0x1430c8, 0x00b4ff, 0xe6fbff, 0xff5a96}, {0xffb400, 0xff4614, 0xfff0c8, 0xc8145a},
    {0x7828dc, 0xffa0dc, 0xfff0e6, 0x28c8c8}, {0x00a050, 0xd2f03c, 0xffffe0, 0x007896}, {0xe61e28, 0xffe6dc, 0xff8ca0, 0x780a64},
    {0x2818a0, 0x7a64ff, 0xff78c8, 0xffe08c}, {0x00c8aa, 0xf0fff0, 0xff8c50, 0xe61e64}};
static const int32_t CELL[5] = {4096, 3392, 2752, 2176, 1600};  // how wide a die is, 256ths of a LED
static const uint32_t BRASS[4] = {0xffd878, 0xd89a30, 0xa86818, 0x40240c};

float scoreK = 0.0f, diceK = 2.0f, bladeK = 0.0f, clingK = 0.06f;  // where the Lab opens them

struct Layer {
  uint32_t ramp[256], bare[256];  // its colours, and as they are before it is scored
  uint8_t pic[N], SH[N];  // the picture, and how bright the scored face is
  int32_t made, kind, seed, u, v, w, on, ph, pv, nc, nr, e, sl;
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
static uint8_t OR[NP];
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
static inline Layer& at(int32_t i) { return LS[(first + i) % NL]; }  // 0 is the front one, 3 the last that can be seen, 4 and 5 are only in the air

static void grind();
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
  grind();
}

// ---- a layer --------------------------------------------------------------------------------------------------------
static inline bool pale(uint32_t c) { return (c >> 16) + ((c >> 8) & 255) + (c & 255) > 600; }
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
  for (int32_t i = 0; i < 256; i++) L.bare[i] = dim(L.ramp[i], FLAT + 10);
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
    L.disc[i + 3] = 1 + rnd(3);
  }
  L.on = 0;  // discs lie on a soap that is not the pale one, or pale dice fall on a pale wall
  while (pale(C[(o + way * L.on) & 3])) L.on++;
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
        int32_t v = L.on * 85;
        for (int32_t i = 0; i < 28; i += 4) {
          const int32_t dx = x - L.disc[i], dy = y - L.disc[i + 1], r = L.disc[i + 2];
          if (dx * dx + dy * dy >= r * r) continue;
          const int32_t q = root(dx, dy) - r * 16;
          if (q < 0) v = ((L.on + (q < -80 && q > -128 ? 0 : L.disc[i + 3])) & 3) * 85;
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
static inline int32_t wear(int32_t c, int32_t r) { return ((c * 7 + r * 13) * 11) & 31; }  // no two dice quite as bright
// how bright the face is by the edges of its cell: the groove, the lit edge, the dark one
static inline int32_t shade(int32_t cx, int32_t cy, int32_t j) { return cx == 0 || cy == 0 ? 70 : cx == 1 || cy == 1 ? 256 : cx == 3 || cy == 3 ? 180 : FLAT + 10 - j; }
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
  for (int32_t y = 0; y < H; y++) {
    uint8_t* const o = L.SH + y * W;
    for (int32_t x = 0; x < W; x++) o[x] = (uint8_t)(shade(L.CX[x], L.CY[y], wear(L.CI[x], L.RI[y])) - 1);
  }
}
static inline int32_t edge(const Layer& L, int32_t x) { return L.e + (x - 32) * L.sl; }  // how far down the blade behind it is at x
// which cells hold on to each other round this one: four by four, four by two, two by two, two by one, or none
static bool hold(const Layer& L, int32_t c, int32_t r, int32_t w, int32_t h) {  // a block of them, if nothing of it has gone yet
  CL[0] = c & ~(w - 1);
  CL[1] = r & ~(h - 1);
  CL[2] = imin(w, L.nc - CL[0]);
  CL[3] = imin(h, L.nr - CL[1]);
  for (int32_t i = CL[0]; i < CL[0] + CL[2]; i++)
    if (L.gone[i] > CL[1]) return false;
  return true;
}
static void clump(const Layer& L, int32_t c, int32_t r) {
  const int32_t two = ch < 3000 ? 2 : 1, k = k4 + 256;  // tall ones hold only sideways
  const uint32_t h = hash((c >> 2) + L.seed, r >> (two - 1));
  if (k > 330 && (int32_t)(hash((c >> 2) + L.seed, (r >> two) + 99) & 511) < (k - 330) * 3 && hold(L, c, r, 4, two * 2)) return;
  if ((int32_t)(h & 511) < k - 230 && hold(L, c, r, 4, two)) return;
  if ((int32_t)((h >> (9 + (c & 2))) & 511) < k - 60 && hold(L, c, r, 2, two)) return;
  if ((int32_t)((h >> (14 + (c & 2) + (r & 1))) & 511) < k + 40 && k > 40 && hold(L, c, r, 2, 1)) return;
  hold(L, c, r, 1, 1);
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
  const int32_t wild = clip(-k4, 0, 256);  // with nothing to hold on to they jump
  f.vx = ((rnd(81) - 40) * (128 + wild)) >> 7;
  f.vx += L.sl >> 3;
  const int32_t fall = 10 + rnd(30);
  f.vy = fall - ((rnd(420) * wild) >> 8);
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
    L.sl = ((k3 * 200) >> 8) + ((sn(t * 2 + L.seed) * 34) >> 14);  // and rock the blade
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
    f.vy += 9;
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
      ready(at(i), -12 * 256 - i * GAP);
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
// A box on the panel: the layer it is of, its middle, its axes in RT, the LEDs of the face it was, how much nearer it is, and where its shadow falls.
// The eye looks along z, so a face of the box is a plane z = nx x + ny y + n0 over the panel. The nearest of the three that turn this way is the one that is seen, and
// what is left of the panel by the three pairs of them is the box. Every pair is a distance in LEDs, so the same three numbers give the outline, the ridges and the soft edge.
struct Box {
  int32_t P[3], Q[3], B[3], C[3], S[3], DU[3], EU[3], BU[3], DV[3], EV[3], BV[3], lu[3];
  int32_t ulo, uhi, vlo, vhi;
  int32_t front;
};
static Box X;
struct Span { int16_t a, b, i, j; };  // of a row of it: the LEDs it touches, and the ones it covers
static Span SP[256];
static inline int32_t cover(int32_t l0, int32_t l1, int32_t l2) { return imin(256, imin(imin(X.S[0] - iabs(l0), X.S[1] - iabs(l1)), X.S[2] - iabs(l2)) >> 8); }
static inline int32_t up32(float v) { return 1024 - (int32_t)(1024.0f - v); }
static inline int32_t dn32(float v) { return (int32_t)(v + 1024.0f) - 1024; }
static void box(const Layer& L, int32_t cx, int32_t cy, int32_t u0, int32_t v0, int32_t u1, int32_t v1, int32_t near, int32_t sx, int32_t sy, uint32_t dark) {
  const int32_t HF[3] = {((u1 - u0) * near) >> 1, (v1 - v0) * near * 32 / (CT >> 8), (dp * near) >> 9};
  const int32_t fx = 128 - cx, fy = 128 - cy, bu = 65536 / near, bv = (bu * CT) >> 14;
  int32_t ex = 128, ey = 128, V[9], nx[3], ny[3], n0[3];
  bool eo[3];
  for (int32_t i = 0; i < 3; i++) {
    const int32_t a = RT[i * 3 + 1], b = RT[i * 3 + 2], x = RT[i * 3], y = (a * CT + b * ST) >> 14, z = (b * CT - a * ST) >> 14, g = z < 0 ? -1 : 1, mz = imax(z * g, 256);
    eo[i] = z * g < 256;
    V[i * 3] = x;
    V[i * 3 + 1] = y;
    V[i * 3 + 2] = z;
    ex += (iabs(x) * HF[i]) >> 14;
    ey += (iabs(y) * HF[i]) >> 14;
    nx[i] = -x * g * 16384 / mz;
    ny[i] = -y * g * 16384 / mz;
    n0[i] = HF[i] * 65536 / mz;
    X.lu[i] = clip(110 + ((g * (z * 43 - y * 46 - x * 34)) >> 14), 40, 170);
  }
  const int32_t x0 = (cx - ex) >> 8, x1 = (cx + ex) >> 8;
  int32_t y0 = (cy - ey) >> 8, y1 = (cy + ey) >> 8;
  if (dark) {  // the rows that show, of it or of its shadow
    y0 = imax(y0, imin(0, -sy));
    y1 = imin(y1, imax(H - 1, H - 1 - sy));
    if (x0 >= W && x0 + sx >= W) return;
    if (x1 < 0 && x1 + sx < 0) return;
  } else {
    y0 = imax(y0, 0);
    y1 = imin(y1, H - 1);
    if (x0 >= W || x1 < 0) return;
  }
  y1 = imin(y1, y0 + 255);
  if (y0 > y1) return;
  float mid[3], ho[3], hi[3];
  bool flat[3];
  const int32_t hw = (x1 - x0 + 2) >> 1, xm = x0 + hw;
  for (int32_t k = 0; k < 3; k++) {  // a side that is edge on is never the one that is seen, and is an outline by itself
    const int32_t i = k == 0 ? 1 : 0, j = k == 2 ? 1 : 2, a = eo[j] && !eo[i] ? 0 : 1, b = eo[i] ? 0 : 1, p = nx[i] * a - nx[j] * b, q = ny[i] * a - ny[j] * b;
    const int32_t n = imax(256, isqrt((uint32_t)((p >> 6) * (p >> 6)) + (uint32_t)((q >> 6) * (q >> 6))));
    X.P[k] = p * 512 / n * 2;
    X.Q[k] = q * 512 / n * 2;
    X.B[k] = (int32_t)(((int64_t)X.P[k] * fx + (int64_t)X.Q[k] * fy) >> 8);
    X.C[k] = eo[i] ? 1 << 28 : eo[j] ? -(1 << 28) : (n0[i] - n0[j]) * 128 / n * 128;
    X.S[k] = (n0[i] * a + n0[j] * b) * 128 / n * 128 + 32896;  // half a LED more, and it covers whole LEDs whole
    flat[k] = iabs(X.P[k]) < 3000;
    if (!flat[k]) {  // where a row leaves it, near enough: the LEDs there are looked at one by one
      const float inv = 1.0f / (float)X.P[k], w = inv < 0 ? -inv : inv;
      mid[k] = -inv;
      ho[k] = (float)(X.S[k] - 256) * w + 0.001f;
      hi[k] = (float)(X.S[k] - 65536) * w - 0.001f;
    }
  }
  for (int32_t y = y0; y <= y1; y++) {
    float a = (float)x0, b = (float)x1, i = a, j = b;
    for (int32_t k = 0; k < 3; k++) {
      if (flat[k]) {
        const int32_t l = iabs(X.B[k] + X.P[k] * xm + X.Q[k] * y), w = iabs(X.P[k]) * hw;
        if (l - w >= X.S[k]) b = a - 1.0f;
        if (l + w >= X.S[k] - 65536) j = i - 1.0f;
        continue;
      }
      const float m = (float)(X.B[k] + X.Q[k] * y) * mid[k];
      if (m - ho[k] > a) a = m - ho[k];
      if (m + ho[k] < b) b = m + ho[k];
      if (m - hi[k] > i) i = m - hi[k];
      if (m + hi[k] < j) j = m + hi[k];
    }
    Span& s = SP[y - y0];
    if (a > b) {
      s.a = s.i = 1;
      s.b = s.j = 0;
      continue;
    }
    s.a = (int16_t)up32(a);
    s.b = (int16_t)dn32(b);
    if (i > j) {
      s.i = (int16_t)(s.b + 1);
      s.j = s.b;
    } else {
      s.i = (int16_t)up32(i);
      s.j = (int16_t)dn32(j);
      if (s.i > s.j) {
        s.i = (int16_t)(s.b + 1);
        s.j = s.b;
      }
    }
  }
  if (dark)
    for (int32_t y = imax(y0, -sy); y <= imin(y1, H - 1 - sy); y++) {
      const Span& s = SP[y - y0];
      const int32_t a = imax(s.a, -sx), b = imin(s.b, W - 1 - sx);
      if (a > b) continue;
      int32_t ha = 1 << 20, hb = 1 << 20;  // what the box itself is going to cover
      if (y + sy >= y0 && y + sy <= y1) {
        const Span& h = SP[y + sy - y0];
        if (h.i <= h.j) {
          ha = h.i - sx;
          hb = h.j - sx;
        }
      }
      uint32_t* const o = FB + (y + sy) * W + sx;
      const int32_t l0 = X.B[0] + X.Q[0] * y, l1 = X.B[1] + X.Q[1] * y, l2 = X.B[2] + X.Q[2] * y;
      for (int32_t x = a; x <= b; x++) {
        if (x >= ha && x <= hb) x = hb;
        else if (x >= s.i && x <= s.j) {
          for (const int32_t end = imin(b, ha > x ? imin(s.j, ha - 1) : s.j); x <= end; x++) o[x] = dim(o[x], 256u - dark);
          x--;
        } else {
          const int32_t c = cover(l0 + X.P[0] * x, l1 + X.P[1] * x, l2 + X.P[2] * x);
          if (c > 0) o[x] = dim(o[x], 256u - (((uint32_t)c * dark) >> 8));
        }
      }
    }
  // the grooves show on the front while they run along the LEDs, and fade as it turns: across them they would be a row of broken dots
  X.front = V[8] < 9000 ? 0 : clip((4700 - imax(iabs(V[1]), iabs(V[3]))) >> 4, 0, 256);
  X.ulo = clip(u0, 0, W - 1);
  X.uhi = clip(u1 - 1, 0, W - 1);
  X.vlo = clip(v0, 0, H - 1);
  X.vhi = clip(v1 - 1, 0, H - 1);
  for (int32_t i = 0; i < 3; i++) {  // where on the picture a LED of each face is
    X.DU[i] = ((V[0] + (int32_t)(((int64_t)V[2] * nx[i]) >> 14)) * bu) >> 6;
    X.EU[i] = ((V[1] + (int32_t)(((int64_t)V[2] * ny[i]) >> 14)) * bu) >> 6;
    X.DV[i] = ((V[3] + (int32_t)(((int64_t)V[5] * nx[i]) >> 14)) * bv) >> 6;
    X.EV[i] = ((V[4] + (int32_t)(((int64_t)V[5] * ny[i]) >> 14)) * bv) >> 6;
    X.BU[i] = (int32_t)((int64_t)(u0 + u1) * 32768 + (((int64_t)(int32_t)(((int64_t)V[2] * n0[i]) >> 14) * bu) >> 2) + (((int64_t)X.DU[i] * fx + (int64_t)X.EU[i] * fy) >> 8));
    X.BV[i] = (int32_t)((int64_t)(v0 + v1) * 32768 + (((int64_t)(int32_t)(((int64_t)V[5] * n0[i]) >> 14) * bv) >> 2) + (((int64_t)X.DV[i] * fx + (int64_t)X.EV[i] * fy) >> 8));
  }
  constexpr int32_t RIDGE = 230 * 256;
  const uint8_t* const pic = L.pic;
  const uint8_t* const sh = L.SH;
  const uint32_t* const ramp = L.ramp;
  const int32_t P0 = X.P[0], P1 = X.P[1], P2 = X.P[2], C0 = X.C[0], C1 = X.C[1], C2 = X.C[2], ulo = X.ulo, uhi = X.uhi, vlo = X.vlo, vhi = X.vhi;
  for (int32_t y = imax(y0, 0); y <= imin(y1, H - 1); y++) {
    const Span s = SP[y - y0];
    const int32_t b = imin(s.b, W - 1), si = s.i, last = imin(s.j, b);
    int32_t x = imax(s.a, 0);
    if (x > b) continue;
    uint32_t* const o = FB + y * W;
    const int32_t l0 = X.B[0] + X.Q[0] * y, l1 = X.B[1] + X.Q[1] * y, l2 = X.B[2] + X.Q[2] * y;
    while (x <= b) {
      // the face that is seen here, and how far it is to the two ridges round it
      int32_t i = 2, d = l0 + P0 * x + C0, e = l1 + P1 * x + C1, pd = P0, pe = P1;
      const int32_t g2 = l2 + P2 * x + C2;
      if (e <= 0 && g2 <= 0) {
        i = 0;
        d = -e;
        e = -g2;
        pd = -P1;
        pe = -P2;
      } else if (d <= 0) {
        i = 1;
        d = -d;
        e = g2;
        pd = -P0;
        pe = P2;
      }
      const uint32_t du = (uint32_t)X.DU[i], dv = (uint32_t)X.DV[i];
      uint32_t U = (uint32_t)X.BU[i] + du * (uint32_t)x + (uint32_t)X.EU[i] * (uint32_t)y, T = (uint32_t)X.BV[i] + dv * (uint32_t)x + (uint32_t)X.EV[i] * (uint32_t)y;
      const int32_t lu = X.lu[i];
      const uint32_t k = (uint32_t)imin(256, (lu * FLAT) >> 7);  // a side has the colours of the rim of the picture
      const bool lit = i == 2 && X.front > 0;
      const int32_t kg = lu * X.front, kb = lu * FLAT * (256 - X.front) + kg;  // SH holds one less
      do {
        const bool solid = x >= si && x <= last;
        if (solid && d >= RIDGE && e >= RIDGE) {  // away from the ridges and the outline: straight along the picture
          int32_t n = last - x + 1;
          if (pd < 0) n = imin(n, (d - RIDGE) / -pd + 1);
          if (pe < 0) n = imin(n, (e - RIDGE) / -pe + 1);
          const int32_t ua = (int32_t)U >> 16, ta = (int32_t)T >> 16, ub = (int32_t)(U + du * (uint32_t)(n - 1)) >> 16, tb = (int32_t)(T + dv * (uint32_t)(n - 1)) >> 16;
          uint32_t *w = o + x, *const end = w + n;
          x += n;
          d += pd * n;
          e += pe * n;
          if (imin(ua, ub) < ulo || imax(ua, ub) > uhi || imin(ta, tb) < vlo || imax(ta, tb) > vhi) {
            for (; w < end; w++, U += du, T += dv) {
              const int32_t q = clip((int32_t)T >> 16, vlo, vhi) * W + clip((int32_t)U >> 16, ulo, uhi);
              *w = dim(ramp[pic[q]], lit ? (uint32_t)imin(256, (kb + kg * sh[q]) >> 15) : k);
            }
          } else if (lit) {
            for (; w < end; w++, U += du, T += dv) {
              const uint32_t q = ((T >> 16) << 6) + (U >> 16);
              *w = dim(ramp[pic[q]], (uint32_t)imin(256, (kb + kg * sh[q]) >> 15));
            }
          } else
            for (; w < end; w++, U += du, T += dv) *w = dim(ramp[pic[((T >> 16) << 6) + (U >> 16)]], k);
          continue;
        }
        const int32_t q = clip((int32_t)T >> 16, vlo, vhi) * W + clip((int32_t)U >> 16, ulo, uhi);
        const uint32_t own = ramp[pic[q]], kk = lit ? (uint32_t)imin(256, (kb + kg * sh[q]) >> 15) : k;
        const int32_t cov = solid ? 256 : cover(l0 + P0 * x, l1 + P1 * x, l2 + P2 * x);
        if (cov > 255) {  // the edge where two of its faces meet
          const int32_t w = 230 - (imin(d, e) >> 8);
          const uint32_t c = dim(own, kk), f = (uint32_t)clip(w, 0, 230) >> 1, m = c & 0xff00ffu, g = c & 0xff00u;
          o[x] = (m + ((((0xff00ffu - m) * f) >> 8) & 0xff00ffu)) | (g + ((((0xff00u - g) * f) >> 8) & 0xff00u));
        } else if (cov > 0) o[x] = dim(o[x], (uint32_t)(256 - cov)) + dim(own, (kk * (uint32_t)cov) >> 8);
        x++;
        U += du;
        T += dv;
        d += pd;
        e += pe;
      } while (x <= b && d > 0 && e > 0);
    }
  }
}
static uint32_t BL[28];  // the blade, by how many LEDs down from its back
static void grind() {
  for (int32_t d = 0; d < 28; d++) BL[d] = d < 2 ? 0x1c2234 : d < 3 ? 0xd2dcf0 : mix(0x46526e, 0xa0aeca, (uint32_t)(d * 9));
}
static inline uint32_t steel(int32_t x, int32_t d, int32_t up, int32_t e) {  // and up from its edge, with a glint that runs along it
  if (up < 2) return 0xe8f4ff;
  const int32_t g = (x * 9 + d * 6 + e) & 255;
  return g < 46 ? mix(BL[d], 0xffffff, g < 8 || g > 38 ? 70 : 170) : BL[d];
}
static int32_t SC[4], DN[4], RA[4][MR + 1];  // down to where each layer is scored, down to where the wheel has done with it, and how far along it is
static void face(int32_t i, int32_t x, int32_t lo, int32_t hi) {  // a run of a layer, down a column
  const Layer& L = at(i);
  const uint8_t* pic = L.pic + lo * W + x;
  uint32_t* o = FB + lo * W + x;
  int32_t y = lo;
  for (const uint8_t* sh = L.SH + lo * W + x; y < imin(hi, DN[i]); y++, pic += W, sh += W, o += W) *o = dim(L.ramp[*pic], *sh + 1u);
  const int32_t to = imin(hi, SC[i]);
  const uint32_t bare = (uint32_t)shade(L.CX[x], 2, 0);
  while (y < to) {  // the last two rows, where the wheel is
    const int32_t r = L.RI[y], end = imin(to, L.YB[r + 1]), up = r & 1;
    if ((up ? x : W - 1 - x) < RA[i][r + 1]) {
      const uint8_t* sh = L.SH + y * W + x;
      for (; y < end; y++, pic += W, sh += W, o += W) *o = dim(L.ramp[*pic], *sh + 1u);
      continue;
    }
    if ((up ? W - 1 - x : x) < RA[i][r])
      for (; y < end && L.CY[y] < 2; y++, pic += W, o += W) *o = dim(L.ramp[*pic], (uint32_t)shade(L.CX[x], L.CY[y], 0));
    for (; y < end; y++, pic += W, o += W) *o = dim(L.ramp[*pic], bare);
  }
  for (; y < hi; y++, pic += W, o += W) *o = L.bare[*pic];
}
// down a column from a layer on: where that one still stands it is all there is, over it is the blade, and round the blade the layers behind
static void column(int32_t i, int32_t x, int32_t lo, int32_t hi) {
  if (lo >= hi) return;
  const int32_t top = i < 3 ? imax(TP[i][x], lo) : lo;
  if (top < hi) {
    face(i, x, top, hi);
    hi = top;
  }
  if (lo >= hi) return;
  const int32_t e = EB[i][x], a = clip(e - tall + 1, lo, hi), b = clip(e + 1, lo, hi), g = at(i).e >> 5;
  for (int32_t y = a; y < b; y++) FB[y * W + x] = steel(x, tall - 1 - e + y, e - y, g);
  column(i + 1, x, lo, a);
  column(i + 1, x, b, hi);
}
static inline int32_t rake(int32_t i) { return at(i - 1).e - 44 * 256 - iabs(k3) * 9; }  // how far down the comb on a layer is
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
  for (int32_t i = 0; i < 4; i++) {
    const Layer& L = at(i);
    const int32_t comb = i ? rake(i) : 1 << 20;  // the face behind a blade is scored again once it has gone by
    SC[i] = clip((comb + 255) >> 8, 0, H);
    int32_t r = 0;
    while (r < L.nr && L.YB[r + 1] * 256 <= comb - 512 - ch) r++;
    DN[i] = clip(L.YB[r], 0, H);
    for (; r <= L.nr && L.YB[r] < SC[i]; r++) RA[i][r] = (comb - 512 - L.YB[r] * 256) * W / ch;
    if (r <= L.nr) RA[i][r] = (comb - 512 - L.YB[r] * 256) * W / ch;
  }
  for (int32_t x = 0; x < W; x++) column(0, x, 0, H);
  for (int32_t i = 1; i < 4; i++) {  // the combs, and the wheel that goes to and fro behind each
    const Layer& L = at(i);
    const int32_t comb = rake(i), cy = comb >> 8;
    if (cy < -4) continue;
    for (int32_t q = -3; q < 4; q++) {
      const int32_t y = cy + q;
      if (y < 0 || y >= H) continue;
      for (int32_t x = 0; x < W; x++) {
        if (q >= 0) FB[y * W + x] = BRASS[q];
        else if (L.CX[x] == 0) FB[y * W + x] = 0xf0f4ff;
      }
    }
    for (int32_t r = L.nr, a = 0; r >= 0 && a <= 0; r--) {  // the lowest row it has begun
      a = imin(W - 1, (comb - 512 - L.YB[r] * 256) * W / ch);
      if (a <= 0 || (r == L.nr && a == W - 1)) continue;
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
      box(L, (u0 + u1) * 128, (v0 + v1) * 128 + ((foot(v1 - v0, th) * ST) >> 14), u0, v0, u1, v1, 256, 0, 0, 0);
    }
  }
  int32_t n = 0;  // the pieces, the nearest last
  for (int32_t i = 0; i < NP; i++) {
    if (!P[i].on) continue;
    int32_t j = n++;
    for (; j > 0 && P[OR[j - 1]].z > P[i].z; j--) OR[j] = OR[j - 1];
    OR[j] = (uint8_t)i;
  }
  for (int32_t i = 0; i < n; i++) {
    const Piece& f = P[OR[i]];
    const int32_t up = (f.z * ST) >> 14;
    turn(f.A, f.ax, f.ay, f.az, f.th);
    box(LS[f.l], f.x, f.y + up, f.u0, f.v0, f.u1, f.v1, clip(256 + (f.z >> 7), 256, 360), (f.z + 256) >> 9, ((f.z >> 2) + 640 - up) >> 8, 96);
  }
  for (int32_t x = 0; x < W; x++) {  // in the order the panel keeps its LEDs, which is this frame on its side
    const uint32_t* p = FB + (H - 1) * W + x;
    for (int32_t y = H - 1; y >= 0; y--, p -= W) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  }
  PFCanvas::present();
}
}  // namespace ComesAwayClean
